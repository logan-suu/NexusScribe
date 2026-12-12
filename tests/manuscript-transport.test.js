import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {Readable} from 'node:stream';
import * as engine from '../src/domain/engine.js';
import {segmentProse} from '../src/domain/prose.js';
import {createServerProvider} from '../src/adapters/provider.js';
import {boundManuscriptInput,MANUSCRIPT_PROJECTION} from '../src/adapters/manuscript-transport.js';
import {createHandler,createServer} from '../server/index.js';
import {MAX_BODY_BYTES} from '../server/provider.js';

const bodyBytes = (action,input) => Buffer.byteLength(JSON.stringify({action,input}));
const output = (content,finish_reason='stop') =>
 new Response(JSON.stringify({choices:[{finish_reason,message:{content}}]}));
const structured = data => output(JSON.stringify(data));
const candidate = '守灯人取出旧船牌。\n\n台风停了。🪔';
const factSentence = '北码头早已关闭。';
function fixture() {
 let state = engine.createProjectFromConfig({projectId:'bounded-fiction',idea:'一段航线故事',chapters:[{text:factSentence}]});
 state = engine.commitPatch(state,engine.proposeCustomPatch(state,'ch1',{intent:'author_fact',statement:factSentence}));
 const sample = state.chapters[0];
 state.chapters = [...state.chapters.slice(0,1),...Array.from({length:29},(_,i)=>{
  const id = `ch${i+2}`;
  const text = `开头${id}:${'潮'.repeat(1612)}🪔${'汐'.repeat(1598)}结${i}。`;
  return {...structuredClone(sample),id,text,status:i===21?'PLANNED':i===22?'DRAFT':'ACCEPTED'};
 })];
 const c = state.chapters[26];
 c.status='PLANNED';
 const project = {...state.config,outline:state.chapters.map(ch=>({id:ch.id,title:ch.title,goal:'核对船牌',exitState:'确认渡口状态'}))};
 state.config.outline=project.outline;
 return {state, chapterId:c.id, input:{project,chapterIndex:26,context:engine.getContext(state)}};
}
async function loopback(t, responder) {
 const upstream=[], envelopes=[], statuses=[];
 const server=createServer({
  env:{NEXUS_LIVE_ENABLED:'true',NEXUS_OVERAGE_CONFIRMED_OFF:'true',NEXUS_API_BASE_URL:'https://offline.invalid/v1',NEXUS_API_MODEL:'fake',NEXUS_API_KEY:'stub-only'},
  fetchImpl:async(url,options)=>{
   assert.equal(url,'https://offline.invalid/v1/chat/completions');
   const bundle=JSON.parse(options.body);
   const sent=JSON.parse(bundle.messages[1].content);
   upstream.push({bundle,sent});
   return responder(sent);
  }
 });
 t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
 const port=await new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
 const fetchImpl=(path,init)=>new Promise((resolve,reject)=>{
  envelopes.push(JSON.parse(init.body));
  const req=http.request({
   host:'127.0.0.1',port,path,method:init.method,signal:init.signal,
   headers:{host:'127.0.0.1:8787','content-type':'application/json','content-length':Buffer.byteLength(init.body)}
  },res=>{
   let json='';res.setEncoding('utf8');res.on('data',part=>{json+=part;});
   res.on('end',()=>{statuses.push(res.statusCode);resolve(new Response(json,{status:res.statusCode}));});
   res.on('error',reject);
  });
  req.setTimeout(5000,()=>req.destroy(Error('loopback HTTP timeout')));
  req.on('error',reject);req.end(init.body);
 });
 return {provider:createServerProvider({fetchImpl}),upstream,envelopes,statuses};
}
function expectedCoverage(original,projected,chapterId) {
 assert.equal(projected.manuscriptProjection,MANUSCRIPT_PROJECTION);
 assert.deepEqual(projected.facts,original.facts);
 assert.deepEqual(projected.knowledge,original.knowledge);
 assert.deepEqual(projected.forbiddenReveals,original.forbiddenReveals);
 assert.deepEqual(projected.sources.map(({chapterId,chapterIndex,revision,revisionId})=>({chapterId,chapterIndex,revision,revisionId})),
  original.sources.map(({chapterId,chapterIndex,revision,revisionId})=>({chapterId,chapterIndex,revision,revisionId})));
 assert.equal(projected.sources.find(s=>s.chapterId===chapterId).text,'');
 for(const id of ['ch2','ch23','ch24','ch29','ch30']) {
  const found=projected.sources.find(s=>s.chapterId===id);
  assert.equal(found.text,'');
  assert.equal(found.transportText,'omitted');
 }
 for (const id of ['ch25','ch26','ch28']) {
  const found=projected.sources.find(s=>s.chapterId===id), raw=original.sources.find(s=>s.chapterId===id);
  assert.equal(found.transportText,'excerpt');
  assert.equal(found.text,raw.text.slice(found.transportStart,found.transportStart+found.text.length));
  assert.ok(found.text.length<=1600);
  assert.doesNotMatch(found.text,/[\uD800-\uDFFF]/u); // Valid paired emoji are not lone surrogates.
 }
}
test('large app envelope passes real local HTTP; only the remote projection loses raw bodies',async t=>{
 const {state,chapterId,input}=fixture(),context=input.context;
 const {provider,upstream,envelopes,statuses}=await loopback(t,({action,input:supplied})=>{
  if(action==='generateProse'||action==='reviseProse')return output(candidate);
  if(action==='extractMemory')return structured({staging:[{label:'海况有所变化',sourceParagraphIndex:1}],reviewNotes:[]});
  if(action==='interpretRevision')return structured({summary:'变更仅为局部表达',intents:['local_prose'],questions:[],suggestedFacts:[]});
  if(action==='reviewChapter')return structured({summary:'离线测试判断',issues:[],checks:[],factChecks:supplied.context.facts.map(f=>({
   factId:f.id,recordVersion:f.recordVersion,status:'not_applicable',explanation:'本段不涉及此设定',sourceQuote:''
  }))});
  return structured({status:'supported',explanation:'离线测试判断'});
 });
 assert.ok(bodyBytes('generateProse',input)>MAX_BODY_BYTES);
 // A bounded stream proves the actual gateway guard without depending on socket
 // shutdown behavior after an oversized body. The successful paths below use HTTP.
 const raw = Readable.from([Buffer.from(JSON.stringify({action:'generateProse',input}))]);
 Object.assign(raw,{method:'POST',url:'/api/agent',headers:{host:'127.0.0.1:8787','content-type':'application/json'}});
 let rawStatus,rawBody;
 await createHandler({run(){assert.fail('oversized envelope reached the model service');}})(raw,{
  on(){},removeListener(){},writeHead(code){rawStatus=code;},end(body){rawBody=JSON.parse(body);}
 });
 assert.equal(rawStatus,413);
 assert.equal(rawBody.error.code,'BODY_TOO_LARGE');
 assert.equal(upstream.length,0);

 const generated=await provider.generateProse(input);
 assert.equal(generated.text,candidate);
 assert.equal(generated.chapterId,chapterId);
 const outbound=upstream.at(-1);
 assert.equal(outbound.sent.input.project.outline[26].goal,'核对船牌');
 assert.equal(Object.hasOwn(outbound.sent.input.project,'chapters'),false);
 assert.equal(input.project.chapters[0].text,factSentence);
 assert.match(outbound.bundle.messages[0].content,/manuscript source list is partial/);
 expectedCoverage(context,outbound.sent.input.context,chapterId);
 t.diagnostic(`Generation UTF-8 envelope: ${bodyBytes('generateProse',input)} → ${bodyBytes('generateProse',envelopes.at(-1).input)} bytes`);
 assert.deepEqual(input.context,engine.getContext(state));
 // A change to the exact source outside the projected excerpts still invalidates staging.
 const changed=engine.saveRevision(state,'ch2','已修改的不相关旧章。',state.chapters[1].revision);
 const synced=engine.commitPatch(changed,engine.proposeCustomPatch(changed,'ch2',{intent:'local_prose'}));
 assert.throws(()=>engine.stageProseDraft(synced,{...generated,context},chapterId),{code:'STALE_STATE'});

 let draftState=engine.stageProseDraft(state,{...generated,context},chapterId);
 const id=draftState.drafts.at(-1).id;
 assert.deepEqual(draftState.drafts.at(-1).context,context);
 draftState=engine.beginMemoryExtraction(draftState,id);
 const extract=engine.createExtractionInput(draftState,id);
 const extracted=await provider.extractMemory(extract);
 assert.deepEqual(upstream.at(-1).sent.input.paragraphs,segmentProse(candidate));
 assert.ok(upstream.at(-1).sent.input.context.sources.every(s=>s.transportText==='omitted'&&!s.text));
 assert.deepEqual(extracted.staging.map(({sourceQuote,sourceStart,sourceEnd})=>({
  sourceQuote,sourceStart,sourceEnd
 })),segmentProse(candidate).slice(1).map(({text,start,end})=>({sourceQuote:text,sourceStart:start,sourceEnd:end})));
 const proposal=await provider.auditMemoryCandidate({label:extracted.staging[0].label,sourceQuote:extracted.staging[0].sourceQuote});
 assert.equal(proposal.status,'supported');
 assert.deepEqual(Object.keys(upstream.at(-1).sent).sort(),['label','sourceQuote']);

 draftState=engine.beginSemanticReview(engine.reviewDraft(engine.skipMemoryExtraction(draftState,id),id),id);
 const review=engine.createSemanticReviewRequest(draftState,id);
 const report=await provider.reviewChapter(review.input);
 assert.ok(bodyBytes('reviewChapter',review.input)>MAX_BODY_BYTES);
 t.diagnostic(`Review UTF-8 envelope: ${bodyBytes('reviewChapter',review.input)} → ${bodyBytes('reviewChapter',envelopes.at(-1).input)} bytes`);
 expectedCoverage(context,upstream.at(-1).sent.input.context,chapterId);
 assert.deepEqual(upstream.at(-1).sent.input.sceneIntent,review.sceneIntent);
 assert.equal(upstream.at(-1).sent.input.text,candidate);
 assert.equal(review.expected.contextSnapshot.sources[1].text,context.sources[1].text);
 assert.equal(draftState.drafts.at(-1).modelReview,null);
 assert.throws(()=>engine.attachSemanticReview(engine.editDraft(draftState,id,'改过的候选。'),id,report,review.expected,review.sceneIntent),{code:'STALE_SEMANTIC_REVIEW'});
 const reviewed=engine.attachSemanticReview(draftState,id,report,review.expected,review.sceneIntent);
 assert.equal(engine.acceptDraft(reviewed,id).chapters[26].text,candidate);
 assert.deepEqual(reviewed.facts,state.facts);

 const revise={...review.input,instruction:'保留船牌动作'};
 await provider.reviseProse(revise);
 assert.equal(upstream.at(-1).sent.input.text,candidate);
 assert.equal(upstream.at(-1).sent.input.instruction,revise.instruction);
 assert.deepEqual(upstream.at(-1).sent.input.sceneIntent,review.sceneIntent);
 const interpret={beforeText:'舵手站在门口。',afterText:context.sources[26].text,chapterId,context};
 await provider.interpretRevision(interpret);
 const interpreted=upstream.at(-1).sent.input;
 assert.equal(interpreted.beforeText,interpret.beforeText);
 assert.equal(interpreted.afterText,interpret.afterText);
 assert.equal(interpreted.context.sources[26].text,interpret.afterText);
 assert.deepEqual(statuses,[200,200,200,200,200,200]);
});
test('long-form review still blocks on missing judgments and length stops',async t=>{
 const {state,chapterId,input}=fixture();
 let draftState=engine.stageProseDraft(state,{text:candidate,context:input.context,provider:{id:'stub',isLive:true}},chapterId);
 const id=draftState.drafts.at(-1).id;
 draftState=engine.beginSemanticReview(engine.reviewDraft(engine.skipMemoryExtraction(draftState,id),id),id);
 const {provider,statuses,upstream}=await loopback(t,()=>{
  const review={summary:'离线：缺评估或长度截断',issues:[],checks:[],factChecks:[]};
  return upstream.length===1?output(JSON.stringify(review),'length'):structured(review);
 });
 const review=engine.createSemanticReviewRequest(draftState,id);
 await assert.rejects(provider.reviewChapter(review.input),/输出达到长度上限/);
 assert.equal(upstream[0].bundle.max_tokens,1200); // No extra request, token or cost allowance.
 assert.throws(()=>engine.acceptDraft(draftState,id),{code:'SEMANTIC_REVIEW_REQUIRED'});
 const partial=await provider.reviewChapter(review.input);
 const reviewed=engine.attachSemanticReview(draftState,id,partial,review.expected,review.sceneIntent);
 const gate=engine.getFactReviewGate(reviewed,id)[0];
 assert.equal(gate.status,'unknown');assert.equal(gate.assessmentOrigin,'missing');assert.equal(gate.blocking,true);
 assert.throws(()=>engine.acceptDraft(reviewed,id),{code:'FACT_DECISION_REQUIRED'});
 assert.deepEqual(statuses,[502,200]);assert.equal(upstream.length,2);
});
test('essential long inputs fail before transport, and short legacy input stays unchanged',async()=>{
 const {input,chapterId}=fixture(),context=input.context;
 const legacy={project:{projectId:'legacy',idea:'小说',outline:[{id:'ch1'}]},chapterIndex:0,context:{projectId:'legacy',version:1,sources:[]}};
 assert.strictEqual(boundManuscriptInput('generateProse',legacy),legacy);
 let count=0;
 const provider=createServerProvider({fetchImpl:async()=>{count++;throw Error('unexpected transport');}});
 const text='潮'.repeat(30000);
 await assert.rejects(provider.interpretRevision({
  beforeText:text,afterText:text,chapterId,context:{...context,sources:context.sources.map(s=>s.chapterId===chapterId?{...s,text}:s)}
 }),{code:'BODY_TOO_LARGE'});
 assert.equal(count,0);
});
