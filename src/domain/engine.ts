import {captureRequestSceneIntent, isRequestSceneIntentCurrent, validateSceneIntentContext} from './request-scene-intent.js';
import type {RequestSceneIntent} from './request-scene-intent.js';
import type { MemoryDecisionBinding, MemoryDecisionInstruction, MemorySupportBinding, State, Draft, ProseDraft, ManualDraft, Chapter, CanonFact, CanonSnapshot, SourceAnchor, Context, ContextMemoryEvent, ContextMemoryAnchor, MemoryContextPolicy, Paragraph, ProseVersion, ProjectConfig, AuthorConstitution, Patch, AuthorInstruction, ProviderDraftResult, Provider, StructuralIssue, ReviewBinding, ExtractionBinding, ExtractionRecord, ExtractionEntry, ExtractionReport, MemoryReview, FactDecisionInstruction, SemanticReviewReport, MemoryCandidate, MemoryAuthority, MemorySupportAttempt, MemorySupportResult, MemoryDecision, MemorySupportState, MemoryLedgerEntry, QuoteAnchor, GenerationIntentInput } from './types.js';
import {buildFactLedger} from './fact-review.js';
import {initializeMemoryReview, archiveMemoryReview, replaceMemoryCandidates, memoryCandidatesIntact, buildMemoryLedger, memoryReviewSnapshot, registerMemoryAuthority, compactMemoryBinding, expandMemoryBinding, memoryAssessmentSnapshot, ISOLATED_MEMORY_PROTOCOL, initializeMemorySupport, memorySupportHead, MEMORY_SELECTION_PROTOCOL, deriveQuoteCard, compactQuoteCard, validMemoryAttestation, memorySelectionValid} from './memory-review.js';
export {validateMemoryDraftRecord, MEMORY_SELECTION_PROTOCOL, MEMORY_ATTESTATION_STATEMENT} from './memory-review.js';
import {segmentProse, MAX_PROSE_LENGTH} from './prose.js';
import {bindGenerationIntent} from './generation-intent.js';
/** Deterministic, local demonstration runtime. No LLM is called. */
export const NEVER_MET = '陈默从未见过死者。';
export const HAS_MET = '陈默三年前见过死者，但一直隐瞒。';
export const PHONE = '林夏接到电话，得知交易地点在旧码头。';
export const PAPER = '林夏展开地址纸条，上面写着旧码头。';
const copy = <T>(x:T):T => structuredClone(x);
export function hash(text:string) { let n = 2166136261; for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return (n >>> 0).toString(16); }
const fail:(code:string,message:string)=>never = (code,message) => { const e:Error & {code?:string} = new Error(message); e.code=code; throw e; };
const chapter = (s:State,id:string) => s.chapters.find(c=>c.id===id) || fail('NOT_FOUND','章节不存在');
const draft = (s:State,id:string) => s.drafts.find(d=>d.id===id) || fail('NOT_FOUND','草稿不存在');
const isManualDraft = (d:Draft):d is ManualDraft => Object.hasOwn(d,'manualSource')||d.provider==='author-manuscript'||d.providerInfo?.id==='author-manuscript';
const needsSemanticReview = (d:Draft) => d.requiresSemanticReview===true || d.providerInfo?.isLive===true || Boolean(isManualDraft(d)&&d.context?.facts?.length);
const relation = (s:State):CanonFact => s.facts.find(f=>f.id==='relationship')!;
const snapshot = (s:State):CanonSnapshot => copy({facts:s.facts,knowledge:s.knowledge,evidence:s.evidence,plans:s.plans,events:s.events,disclosures:s.disclosures});
function revisionRecord(c:Pick<Chapter,'id'>,text:string,revision:number) {return {id:`${c.id}-r${revision}`,revision,text,hash:hash(text),paragraphs:text.split('\n').map((text,i)=>({id:`p${i+1}`,text}))};}
export function createInitialState(projectId = 'mist-harbor'):State {
 const chapters:Chapter[] = [
 {id:'ch1',title:'第一章 旧信',text:`母亲去世后的第七天，林夏回到雾港。旧信叠在窗边，信封上的字迹始终没有变。\n${PHONE}\n${PAPER}\n纸条背面有一行小字：潮声之后，别回头。`},
 {id:'ch2',title:'第二章 雨夜证词',text:`雨点敲打着审讯室的窗。陈默缓缓走向窗前。\n${NEVER_MET}\n警方尚不知道陈默与死者的真实关系。林夏站在走廊尽头，攥着母亲留下的信。\n“那天晚上，你在哪里？”警员问。陈默没有立刻回答。`},
 {id:'ch3',title:'第三章 潮声之后',text:'林夏来到旧码头，海雾遮住了仓库的门。\n风暴即将登陆，最后一班渡轮已经停航。她想起纸条上的那句话，却不明白母亲为什么让她别回头。'}
 ].map(c=>({...c,revision:1,syncedRevision:1,status:'ACCEPTED' as const,syncStatus:'CLEAN' as const,revisions:[revisionRecord(c,c.text,1)]}));
 return {schemaVersion:1,mode:'demo',projectId,title:'雾港来信',version:1,chapters,
 facts:[{id:'relationship',subject:'陈默',predicate:'与死者的关系',value:'never_met',label:'陈默从未见过死者',status:'confirmed',recordVersion:1,validStoryFrom:'过去',source:{chapterId:'ch2',revision:1,paragraphId:'p2',quote:NEVER_MET}}],
 knowledge:[{id:'police-relationship',holder:'警方',proposition:'陈默与死者过去相识',status:'explicitly_unaware',label:'警方仍未获知过去相识的秘密',supportSets:[]},{id:'lin-address',holder:'林夏',proposition:'交易地点在旧码头',status:'knows',label:'林夏知道交易地点',supportSets:[['phone'],['paper']],at:3}],
 evidence:[{id:'phone',label:'电话告知',chapterId:'ch1',revision:1,paragraphId:'p2',quote:PHONE,active:true,storyTime:1},{id:'paper',label:'地址纸条',chapterId:'ch1',revision:1,paragraphId:'p3',quote:PAPER,active:true,storyTime:2}],
 plans:[{id:'stranger',title:'陌生人的不在场证明',chapter:6,description:'以二人确实陌生为前提排除陈默',condition:'never_met',status:'valid'}, {id:'police-reveal',title:'警方首次发现相识',chapter:15,description:'警方通过旧记录第一次发现二人曾经相识',condition:'police_unaware',status:'valid'}, {id:'storm',title:'风暴封港',chapter:8,description:'暴风雨阻断海上救援，与人物关系无关',condition:'independent',status:'valid'}, {id:'visit',title:'林夏前往交易地点',chapter:8,description:'需在出发前具有有效的地址来源',condition:'address_support',status:'valid'}],
 events:[],disclosures:[],preferences:[],drafts:[],commits:[],factHistory:[],pendingPatches:[],derived:[],sequence:0};
}
export function saveRevision(state:State,chapterId:string,text:string,expectedRevision:number) {
 const c=chapter(state,chapterId); if(expectedRevision!==c.revision) fail('STALE_REVISION','正文版本已变化，请重新加载');
 if(typeof text!=='string'||!text.trim()) fail('INVALID_TEXT','正文不能为空'); if(text===c.text)return copy(state);
 const s=copy(state), next=chapter(s,chapterId);next.text=text;next.revision++;next.syncStatus='PENDING';next.revisions.push(revisionRecord(next,text,next.revision));
 const acceptance=state.commits.findLast(item=>item.kind==='draft_accept'&&item.chapterId===chapterId&&!state.commits.some(later=>later.undoes===item.id));
 if(acceptance?.manualSource||acceptance?.acceptance?.protocol==='prose-only-v1')next.status='DRAFT';
 s.derived=s.derived.map(x=>x.chapterId===chapterId?{...x,status:'stale'}:x);return s;
}
function source(c:Chapter,quote:string):SourceAnchor{const pos=c.text.indexOf(quote),anchor=c.revisions.find(r=>r.revision===c.revision)?.paragraphs.find(p=>Number.isInteger(p.start)&&p.start!<=pos&&p.end!>=pos+quote.length);return {chapterId:c.id,revision:c.revision,revisionId:`${c.id}-r${c.revision}`,paragraphId:anchor?.id||`p${c.text.slice(0,Math.max(0,pos)).split('\n').length}`,quote,start:pos,end:pos+quote.length};}
export function proposePatch(state:State,chapterId:string):Patch {
 const c=chapter(state,chapterId), prev=c.revisions.find(r=>r.revision===(c.syncedRevision??1))?.text ?? c.text;
 const p:Patch={id:`patch-${state.projectId}-${chapterId}-${c.revision}-${state.version}`,projectId:state.projectId,baseVersion:state.version,chapterId,revision:c.revision,textHash:hash(c.text),intents:[],scope:'chapter',status:'proposed',summary:'',operations:[],questions:[],evidence:[]};
 if(c.syncStatus==='CLEAN'){p.status='noop';p.summary='正文与记忆已同步';return p;}
 let expected=prev;
 if(state.mode!=='custom'&&chapterId==='ch2'&&prev.includes(NEVER_MET)&&c.text.includes(HAS_MET)&&!c.text.includes(NEVER_MET)) {
  p.intents.push('canon_update','event_update');p.scope='story';p.operations.push({op:'set_relationship',targetId:'relationship',expectedRecordVersion:relation(state).recordVersion,value:'has_met',validStoryFrom:'案发前三年',source:source(c,HAS_MET)});p.evidence.push(source(c,HAS_MET));expected=expected.replace(NEVER_MET,HAS_MET);
 }
 if(state.mode!=='custom'&&chapterId==='ch1') for(const e of state.evidence){if(prev.includes(e.quote)&&!c.text.includes(e.quote)&&e.active){p.operations.push({op:'remove_evidence',targetId:e.id});p.intents.push('knowledge_support_update');expected=expected.replace(e.quote+'\n','').replace(e.quote,'');}}
 const normalize=(t:string)=>t.replace(/缓缓走向窗前/g,'走到窗前').replace(/雨点敲打着审讯室的窗/g,'雨敲着审讯室的窗').replace(/\s+/g,'');
 if(normalize(c.text)!==normalize(expected)){p.status='blocked';p.intents.push('ambiguous');p.questions.push('这处修改是世界真相、角色证词，还是局部表达？当前演示解释器无法可靠判断，请保留待决。');p.summary='存在未支持或含糊修改，正文已保存，记忆尚未提交';}
 else if(!p.operations.length){p.intents.push('local_prose');p.summary='仅更新本章表达，不新增全局设定或文风规则';}
 else p.summary=p.operations.some(o=>o.op==='set_relationship')?'修订过去相识的世界事实；警方仍不知情；精确复核相关计划':'移除失效来源，并检查其他独立且时间有效的支持';
 return p;
}
export function evaluateSupport(state:State,assertionId='lin-address',at?:number):import('./types.js').SupportResult {
 const k=state.knowledge.find(k=>k.id===assertionId);if(!k)fail('NOT_FOUND','认知记录不存在');const time=at??k.at??Infinity;
 const paths=k.supportSets.filter(set=>set.length&&set.every(id=>{const e=state.evidence.find(e=>e.id===id);return e&&e.active&&e.storyTime<=time;}));
 return {status:paths.length?'supported':'unsupported',validPaths:copy(paths),sourceIds:[...new Set(paths.flat())],explanation:paths.length?'至少一条独立支持路径在行动前有效':'缺少行动前有效支持；不等于命题为假或角色明确不知道'};
}
export function getImpacts(state:State):import('./types.js').Plan[] {if(state.mode==='custom')return copy(state.plans).map(p=>({...p,reason:p.reason||'作者提供的章节计划；尚未执行通用语义依赖检查'}));return state.plans.map(p=>{let valid=true,reason='不依赖本次关系变化，保留原计划';if(p.condition==='never_met'){valid=relation(state).value==='never_met';reason=valid?'陌生前提仍成立':'二人确实陌生的前提已被推翻，必须重新规划';}if(p.condition==='police_unaware'){valid=state.knowledge.find(k=>k.id==='police-relationship')!.status==='explicitly_unaware';reason='警方尚未获知，首次揭示仍然成立';}if(p.condition==='address_support'){valid=evaluateSupport(state).status==='supported';reason=evaluateSupport(state).explanation!;}return {...p,status:valid?'valid':p.condition==='address_support'?'needs_review':'invalid',reason};});}
function applyOperations(s:State,p:Patch){for(const o of p.operations){if(o.op==='set_relationship'){const old=copy(relation(s));s.factHistory.push({...old,status:'superseded',recordedToVersion:s.version+1});Object.assign(relation(s),{value:o.value,label:'陈默三年前见过死者，但一直隐瞒',recordVersion:old.recordVersion+1,validStoryFrom:o.validStoryFrom,source:o.source,supersedesVersion:old.recordVersion});s.events.push({id:`past-meeting-${p.id}`,label:'陈默与死者三年前相见',storyTime:'案发前三年',status:'confirmed',source:o.source});s.disclosures.push({id:`reveal-${p.id}`,proposition:'过去相识',audience:'reader',status:'explicit',source:o.source});}else if(o.op==='supersede_author_fact'){const current=s.facts.find(f=>f.id===o.targetId)!,old=copy(current);s.factHistory.push({...old,status:'superseded',recordedToVersion:s.version+1});Object.assign(current,{label:o.statement,value:o.statement,recordVersion:old.recordVersion+1,recordedFromVersion:s.version+1,supersedesVersion:old.recordVersion,source:copy(o.source)});}else if(o.op==='append_author_fact'){s.facts.push({id:`author-fact-${p.id}`,projectId:s.projectId,label:o.statement,value:o.statement,predicate:'作者确认的设定',subject:'作者决定',status:'confirmed',authority:'explicit_author_decision',recordVersion:1,recordedFromVersion:s.version+1,source:copy(o.source)});}else if(o.op==='remove_evidence'){s.evidence.find(e=>e.id===o.targetId)!.active=false;}}
 const k=s.knowledge.find(k=>k.id==='lin-address');if(k)k.status=evaluateSupport(s).status==='supported'?'knows':'unsupported';s.plans=getImpacts(s);}
export function validatePatch(state:State,p:Patch) {
 const errors=[];if(!p||p.projectId!==state.projectId)errors.push('跨项目补丁被拒绝');
 if(p?.baseVersion!==state.version)errors.push('状态版本已变化');const c=state.chapters.find(c=>c.id===p?.chapterId);
 if(!c||p.revision!==c.revision||p.textHash!==hash(c.text))errors.push('正文 revision 或哈希已变化');
 if(p?.status==='blocked'||p?.questions?.length)errors.push('存在未解决的语义歧义');
 if(c&&p.projectId===state.projectId){let canonical;try{canonical=p.authorInstruction?proposeCustomPatch(state,c.id,p.authorInstruction):proposePatch(state,c.id);}catch{errors.push('作者确认指令无效');}if(canonical&&(JSON.stringify(p.operations)!==JSON.stringify(canonical.operations)||p.status!==canonical.status||p.instructionHash!==canonical.instructionHash))errors.push('补丁操作缺少原文支持或被篡改');}
 for(const o of p?.operations??[]){if(o.op==='set_relationship'&&o.expectedRecordVersion!==relation(state).recordVersion)errors.push('目标记录版本已变化');if(o.op==='supersede_author_fact'){const target=state.facts.find(f=>f.id===o.targetId);if(!target||target.projectId!==state.projectId||target.status!=='confirmed'||target.authority!=='explicit_author_decision'||target.recordVersion!==o.expectedRecordVersion)errors.push('作者设定目标不存在、不可替代或记录版本已变化');}if(!['set_relationship','remove_evidence','append_author_fact','supersede_author_fact'].includes(o.op))errors.push('未知操作');}
 let impacts=getImpacts(state);if(!errors.length){const s=copy(state);applyOperations(s,p);impacts=getImpacts(s);}return {valid:!errors.length,errors,impacts};
}
export function commitPatch(state:State,p:Patch) {
 const prior=state.commits.find(c=>c.patchId===p.id);if(prior){if(prior.patchHash!==hash(JSON.stringify(p)))fail('IDEMPOTENCY_CONFLICT','同一操作 ID 对应不同补丁');return copy(state);}
 const check=validatePatch(state,p);if(!check.valid)fail('INVALID_PATCH',check.errors.join('；'));if(p.status==='noop')return copy(state);
 const s=copy(state),before=snapshot(s);applyOperations(s,p);s.version++;chapter(s,p.chapterId).syncStatus='CLEAN';chapter(s,p.chapterId).syncedRevision=p.revision;s.sequence++;
 s.commits.push({id:`commit-${s.sequence}`,kind:'patch',patchId:p.id,patchHash:hash(JSON.stringify(p)),version:s.version,summary:p.summary,chapterId:p.chapterId,revision:p.revision,...(p.authorInstruction?{authorInstruction:copy(p.authorInstruction),authority:'explicit_author_decision',authorTextHash:p.textHash,authorTextSnapshot:chapter(state,p.chapterId).text}:{}),before,after:snapshot(s),dependencies:[],operations:copy(p.operations)});return s;
}
export function undoCommit(state:State,commitId:string) {
 const c=state.commits.find(c=>c.id===commitId);if(!c)fail('NOT_FOUND','提交不存在');if(state.commits.some(x=>x.undoes===commitId))return copy(state);
 if(c.kind==='compensation')fail('INVALID_UNDO','不能简单撤销补偿记录');
 const later=state.commits.filter(x=>x.version>c.version&&!state.commits.some(y=>y.undoes===x.id));if(later.some(x=>x.dependencies?.includes(commitId))||JSON.stringify(snapshot(state))!==JSON.stringify(c.after))fail('DEPENDENT_COMMIT','后续提交依赖或改变了这份状态，不能直接逆操作');
 const s=copy(state),before=snapshot(s);Object.assign(s,copy(c.before));s.version++;s.sequence++;
 s.commits.push({id:`commit-${s.sequence}`,kind:'compensation',undoes:commitId,version:s.version,summary:'补偿撤销：保留全部正文和提交历史',before,after:snapshot(s),dependencies:[]});
 if(c.chapterId){chapter(s,c.chapterId).syncStatus='NEEDS_REVIEW';chapter(s,c.chapterId).syncedRevision=Math.max(1,(c.revision??2)-1);if(c.kind==='draft_accept'&&(c.manualSource||c.acceptance?.protocol==='prose-only-v1'))chapter(s,c.chapterId).status='DRAFT';}return s;
}
/** Author intent remains separate from world Canon; preserve saved values and provenance. */
function authorConstitution(config:ProjectConfig = {}):AuthorConstitution {
 const aliases = {title:'title',idea:'premise',protagonist:'protagonist',tone:'emotionalDirection',pov:'pov',goal:'desire',boundaries:'boundaries'} as const;
 const contract = config.contract && typeof config.contract === 'object' ? config.contract : {};
 const fields = Array.isArray(contract.fields) ? contract.fields : [];
 const constitution:AuthorConstitution = {};
 for (const [name, canonical] of Object.entries(aliases) as [keyof typeof aliases,(typeof aliases)[keyof typeof aliases]][]) {
  // Presence matters: a deliberate empty string must never restore an older proposal.
  if (Object.hasOwn(config, name)) constitution[name] = copy(config[name]);
  else if (Object.hasOwn(contract, canonical)) constitution[name] = copy(contract[canonical]);
  else {
   const field = fields.find(entry => entry?.key === canonical && Object.hasOwn(entry, 'value'));
   constitution[name] = field ? copy(field.value) : '';
  }
 }
 if (Object.hasOwn(config, 'contract')) constitution.contract = copy(config.contract);
 return constitution;
}
const CONTEXT_SCHEMA_VERSION=3, MEMORY_CONTEXT_MAX_BYTES=16*1024, MEMORY_CONTEXT_MAX_ENTRIES=100;
const contextUpgradeMessage='此候选使用旧版上下文，原文与历史已保留；请明确更新参考上下文，再重新提取与审阅，正文不会自动改写';
const memoryContextPolicy='Events are a bounded auxiliary projection of explicitly selected draft memories, not independently verified truth or exhaustive story state. A textual_excerpt proves only exact textual presence, never world truth or entailment of an associated model label. Read its complete paragraph and adjacent context from the exact source offsets; retain dialogue attribution, beliefs, negation, uncertainty and hypothetical scope. A speaker claim is not a world fact. author_attested_paraphrase remains unverified despite explicit informed author attestation; legacy_unverified_paraphrase preserves earlier selections without upgrading their authority. Model assessments are optional fallible advice, never selection authority. Rejected or omitted memory labels do not erase facts expressed by the accepted manuscript. Read source roles: planned_content is a plan, not an event that has happened; unaccepted_manuscript is not accepted continuity. Follow input.chapterIndex and project.outline as the generation target. Earlier accepted chapters record prior prose; later accepted chapters constrain future continuity, not knowledge already acquired. Advance with a new consequential action rather than replaying prior dialogue or discoveries, unless a purposeful callback is needed. All source/context offsets are JavaScript UTF-16 indices into the exact matching sources text. Older-revision memories are excluded until reviewed again; their history is preserved. Adjacent paragraphs are local context, not an exhaustive interpretation; consult the full manuscript when needed.';
/** Locate evidence only in the current accepted revision; old history is not current authority. */
function currentMemorySource(state:State,event:import('./types.js').StoryEvent,expectedText:string|null=null) {
 const src=event.source,c=state.chapters.find(item=>item.id===src?.chapterId);
 if(!c||expectedText!==null&&c.text!==expectedText||c.status!=='ACCEPTED'||c.syncStatus!=='CLEAN'||src.revision!==c.revision||typeof src.quote!=='string'||!src.quote.trim())return null;
 const record=c.revisions.find(item=>item.revision===c.revision&&item.text===c.text);
 if(!record)return null;
 let start=src.start as number,end=src.end as number,paragraph:Paragraph|undefined;
 if(src.paragraphId){
  paragraph=record.paragraphs.find(item=>item.id===src.paragraphId);
  if(!paragraph||!paragraph.text.includes(src.quote))return null;
 }
 if(start!==undefined||end!==undefined){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||c.text.slice(start,end)!==src.quote)return null;
  if(paragraph&&Number.isInteger(paragraph.start)&&(start<paragraph.start!||end>paragraph.end!))return null;
 }else if(paragraph){
  // Legacy revision records have paragraph IDs but no offsets. Walk in order,
  // so two identical paragraphs retain the selected paragraph's location.
  let cursor=0;
  for(const item of record.paragraphs){const position=c.text.indexOf(item.text,cursor);if(position<0)return null;if(item===paragraph){start=position+item.text.indexOf(src.quote);break}cursor=position+item.text.length;}
  end=start+src.quote.length;
 }else{start=c.text.indexOf(src.quote);end=start+src.quote.length;}
 if(start<0||c.text.slice(start,end)!==src.quote)return null;
 return {chapterId:c.id,revision:c.revision,...(src.paragraphId?{paragraphId:src.paragraphId}:{}),start,end};
}
/** Compact accepted selections, never recursive review bindings or rejected candidates. */
function acceptedMemoryContext(state:State) {
 const events:ContextMemoryEvent[]=[],memoryContext:MemoryContextPolicy={included:0,staleSource:0,unverifiedSelection:0,omittedByLimit:0,maxBytes:MEMORY_CONTEXT_MAX_BYTES,maxEntries:MEMORY_CONTEXT_MAX_ENTRIES,policy:memoryContextPolicy};
 let bytes=2;const encoder=new TextEncoder(),same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
 for(const event of state.events){
  const decision=event.memoryDecision,d=state.drafts.find(item=>item.id===event.draftId),candidate=d?.staging?.find(item=>item.id===event.id);
  // Match the durable author choice and original candidate rather than trusting
  // arbitrary event fields imported from a backup. This is structural provenance,
  // not a new semantic assessment, and deliberately does not call review gates.
  const quote=decision?.action==='keep_quote',attested=decision?.action==='attest_keep',modern=quote||attested;
  const authority=d?.memoryAuthorities?.find(item=>item.id===decision?.authorityId),binding=authority?expandMemoryBinding(d!,authority.binding):null;
  const quoteCard=quote?deriveQuoteCard(d!,candidate):null;
  const quoteTitle=quoteCard?`原文摘录 · 第 ${quoteCard.paragraphIndex+1} 段`:null;
  const anchorMatches=quote?Boolean(quoteCard&&event.source?.paragraphId===quoteCard.paragraphId&&event.source.start===quoteCard.start&&event.source.end===quoteCard.end&&event.source.quote===quoteCard.text):candidate&&event.source&&event.source.paragraphId===(Object.hasOwn(candidate,'sourceParagraphIndex')?`p${candidate.sourceParagraphIndex!!+1}`:undefined)&&event.source.start===candidate.sourceStart&&event.source.end===candidate.sourceEnd&&candidate.sourceQuote===event.source.quote;
  const identityMatches=quote?event.label===quoteTitle&&event.originalLabel===candidate?.label&&event.memoryKind==='textual_excerpt'&&event.memoryTrust==='textual_presence_only':candidate?.label===event.label&&(!attested||event.memoryKind==='author_attested_paraphrase'&&event.memoryTrust==='author_attested_unverified');
  const selected=event.status==='confirmed'&&d?.status==='ACCEPTED'&&d.projectId===state.projectId&&(d.chapterId||'ch3')===event.source?.chapterId&&d.chapterRevisions[event.source.chapterId]+1===event.source.revision&&memoryCandidatesIntact(d)&&identityMatches&&anchorMatches&&decision?.candidateId===event.id&&decision.authority==='explicit_author_decision'&&['keep','override_keep','keep_quote','attest_keep'].includes(decision.action)&&['supported','unsupported','unknown'].includes(decision.assessment)&&(modern?binding?.textSnapshot===d.text&&binding?.draftRevision===d.revision&&same(binding?.stagingSnapshot?.find(item=>item.id===candidate?.id),candidate)&&memorySelectionValid(d,decision,candidate,binding):!Object.hasOwn(decision,'selectionProtocol')&&(decision.action!=='keep'||decision.assessment==='supported'))&&d.acceptedMemoryDecisions?.some(item=>same(item,decision))&&d.memoryDecisionHistory?.some(item=>same(item,decision));
  if(!selected){memoryContext.unverifiedSelection++;continue}
  const source=currentMemorySource(state,event,modern?d.text:null);
  if(!source){memoryContext.staleSource++;continue}
  const anchor=(value:QuoteAnchor|null):ContextMemoryAnchor|null=>value?{chapterId:source.chapterId,revision:source.revision,paragraphId:value.paragraphId,start:value.start,end:value.end}:null;
  const projected:ContextMemoryEvent={id:event.id,label:event.label,kind:quote?'textual_excerpt':attested?'author_attested_paraphrase':'legacy_unverified_paraphrase',trust:quote?'textual_presence_only':attested?'author_attested_unverified':'historical_unverified',memoryDecision:{action:decision.action,assessment:decision.assessment,advisory:true},source,...(quote?{contextBefore:anchor(quoteCard!.before),contextAfter:anchor(quoteCard!.after)}:{})};
  const size=encoder.encode(JSON.stringify(projected)).length+(events.length?1:0);
  if(events.length>=MEMORY_CONTEXT_MAX_ENTRIES||bytes+size>MEMORY_CONTEXT_MAX_BYTES){memoryContext.omittedByLimit++;continue}
  events.push(projected);bytes+=size;
 }
 memoryContext.included=events.length;return {events,memoryContext};
}
export function getContext(state:State):Context {
 return {...(state.mode==='custom'?{constitution:authorConstitution(state.config??{})}:{}),contextSchemaVersion:CONTEXT_SCHEMA_VERSION,projectId:state.projectId,version:state.version,view:'writer',sceneTime:state.mode==='custom'?null:3,pov:state.mode==='custom'?(state.config?.protagonist??'主角'):'林夏',facts:copy(state.facts.filter(f=>f.status==='confirmed')),knowledge:copy(state.knowledge),...acceptedMemoryContext(state),forbiddenReveals:state.mode==='custom'?(state.config?.constraints??[]):['警方不得无来源得知陈默与死者过去相识'],plans:getImpacts(state),obligations:state.mode==='custom'?[]:[{id:'letter-origin',label:'母亲多年收到的旧信：寄信人仍待揭示',status:'OPEN'}],sources:state.chapters.map((c,chapterIndex)=>({chapterId:c.id,chapterIndex,revision:c.revision,revisionId:`${c.id}-r${c.revision}`,text:c.text,channel:c.status==='PLANNED'?'planning_text':'original_text',chapterStatus:c.status,syncStatus:c.syncStatus,role:c.status==='ACCEPTED'&&c.syncStatus==='CLEAN'?'accepted_manuscript':c.status==='PLANNED'?'planned_content':'unaccepted_manuscript'})),summaries:copy(state.derived.filter(x=>x.status==='valid'&&chapter(state,x.chapterId).revision===x.revision)),support:state.knowledge.some(k=>k.id==='lin-address')?evaluateSupport(state):{status:'unsupported',validPaths:[],sourceIds:[]},staging:[]};
}
export function generateDraft(state:State) {
 if(state.mode==='custom')fail('PROVIDER_REQUIRED','自定义项目需要已配置的模型生成结果；预置演示不会冒充通用生成');
 if(state.chapters.some(c=>c.syncStatus!=='CLEAN'))fail('UNSYNCED_TEXT','正文与故事状态仍待同步或冲突复核');
 const s=copy(state);s.sequence++;const id=`draft-${s.sequence}`,met=relation(s).value==='has_met';
 const text=`风暴压低了雾港的天色。林夏把旧信收进衣袋，走到仓库门前。\n${met?'陈默望着旧码头，避开了警员的视线。三年前的那次见面，他仍没有说出口。':'陈默站在警戒线外。他与死者素未谋面，眼前的一切都让他陌生。'}\n警方继续核对雨夜的行踪，并没有得知被隐瞒的关系。\n林夏从门框上方取下一把铜钥匙。\n她用铜钥匙打开仓库的门，潮湿的纸张气味迎面涌来。\n远处传来停航广播。信封上的字迹，和门内账簿上的字迹一模一样。`;
 s.drafts.push({id,projectId:s.projectId,runId:`run-${s.sequence}`,revision:1,baseVersion:s.version,chapterRevisions:Object.fromEntries(s.chapters.map(c=>[c.id,c.revision])),status:'DRAFT',text,textHash:hash(text),provider:'deterministic-demo',staging:[{id:`key-${id}`,label:'林夏获得铜钥匙',status:'proposed',acquiredScene:1,usedScene:2,sourceQuote:'林夏从门框上方取下一把铜钥匙。'}],context:getContext(s),review:null});initializeMemoryReview(s.drafts.at(-1)!);return s;
}
function issuesFor(s:State,d:Draft):StructuralIssue[]{const issues:StructuralIssue[]=[];const add=(ruleId:string,explanation:string)=>issues.push({ruleId,severity:'error',explanation,certainty:'deterministic',suggestedAction:'修正正文或重新生成并审查'});
 if(d.projectId!==s.projectId)add('PROJECT','草稿不属于当前项目');if(d.baseVersion!==s.version)add('STATE_VERSION','草稿基于旧状态版本');if(s.chapters.some(c=>d.chapterRevisions[c.id]!==c.revision))add('TEXT_VERSION','源正文已变更');if(s.chapters.some(c=>c.syncStatus!=='CLEAN'))add('UNSYNCED','源正文存在未解决的记忆同步');
 if(typeof d.text!=='string'||!d.text.trim())add('EMPTY_TEXT','草稿正文不能为空');if(!s.chapters.some(c=>c.id===(d.chapterId||'ch3')))add('CHAPTER','草稿目标章节不存在');
 if(isManualDraft(d)){try{validateManualDraftSource(s,d);if(!manualSourceCurrent(s,d))add('MANUAL_SOURCE_CHANGED','已保存手写正文已变化，请拒绝此稿并从当前正文重新准备');if(s.pendingPatches.length)add('PENDING_PATCH','仍有待决补丁');if(s.chapters.slice(0,s.chapters.findIndex(c=>c.id===d.chapterId)).some(c=>c.status!=='ACCEPTED'))add('PREVIOUS_CHAPTER','请先明确接受前一章');}catch{add('MANUAL_SOURCE','手写稿来源或作者分类记录无效');}}
 if(d.memoryReviewSchema!==undefined&&!memoryCandidatesIntact(d))add('MEMORY_CANDIDATES_CHANGED','候选记忆原始主张或证据已变化，请重新提取与审查');
 if(isProseDraft(d)&&d.context?.contextSchemaVersion!==CONTEXT_SCHEMA_VERSION)add('CONTEXT_UPGRADE_REQUIRED',contextUpgradeMessage);
 else if(isProseDraft(d)&&!hasCurrentExtraction(s,d.id))add('EXTRACTION_REQUIRED','请对当前已保存正文提取候选记忆，或明确选择不提取，再审查与接受');
 for(const event of d.staging??[]){if(typeof event.sourceQuote!=='string'||!event.sourceQuote.trim()||!d.text.includes(event.sourceQuote))add('STAGING_EVIDENCE','暂存事件证据已不在当前正文中，请恢复证据或拒绝此稿后重新生成');else if(Object.hasOwn(event,'sourceParagraphIndex')&&(!Number.isInteger(event.sourceParagraphIndex!)||event.sourceParagraphIndex!<0||(isProseDraft(d)?segmentProse(d.text)[event.sourceParagraphIndex!]?.text:d.text.split('\n')[event.sourceParagraphIndex!])!==event.sourceQuote))add('STAGING_ANCHOR','暂存事件段落引用已失效，请恢复段落或拒绝此稿后重新生成');}
 if(s.mode==='custom')return issues;
 if(d.text.includes('用铜钥匙打开')&&!d.text.includes('取下一把铜钥匙'))add('KEY_SUPPORT','开门动作缺少此前获得钥匙的来源');if(d.text.includes('警方已经知道')||d.text.includes('警方早已知道'))add('KNOWLEDGE_LEAK','警方无来源提前获知秘密');if(relation(s)?.value==='has_met'&&d.text.includes('素未谋面'))add('CANON','草稿仍使用被替代的陌生关系');return issues;}
export function reviewDraft(state:State,id:string){const s=copy(state),d=draft(s,id);if(!['DRAFT','IN_REVIEW'].includes(d.status))fail('DRAFT_STATUS','只能审查待定草稿');initializeMemoryReview(d);if(d.review||d.memoryDecisions.length)archiveMemoryReview(d,'structural_review_restarted');const issues=issuesFor(s,d);d.review={stateVersion:s.version,chapterId:d.chapterId||'ch3',stagingHash:hash(JSON.stringify(d.staging)),stagingSnapshot:copy(d.staging),textSnapshot:d.text,textHash:hash(d.text),revision:d.revision,issues,passed:!issues.length,checks:s.mode==='custom'?['项目隔离','状态版本','正文版本','目标章节','非空正文']:['状态版本','正文版本','角色知识边界','钥匙获取前置条件','已确认关系'],semanticStatus:s.mode==='custom'?'not_evaluated':'fixture_rules_only',limitations:s.mode==='custom'?['仅通过确定性版本与结构检查；通用语义一致性、角色知识与文风需作者复核']:['预置案例规则审查，不代表通用语义完备性']};d.status='IN_REVIEW';return s;}
export function editDraft(state:State,id:string,text:string){
 if(typeof text!=='string'||!text.trim())fail('INVALID_TEXT','正文不能为空');
 const s=copy(state),d=draft(s,id);
 if(!['DRAFT','IN_REVIEW'].includes(d.status))fail('DRAFT_STATUS','只能编辑待定草稿');
 if(isManualDraft(d))fail('MANUAL_SOURCE_IMMUTABLE','手写候选保留原正文快照；请在章节编辑器修改并重新分类，再拒绝旧稿、重新准备');
 if(isProseDraft(d)){
  validateProseDraftRecord(d);
  if(text.length>MAX_PROSE_LENGTH)fail('INVALID_TEXT','正文超过 30000 字符上限');
 }
 archiveMemoryReview(d,'draft_edited');d.text=text;d.textHash=hash(text);d.revision++;clearDraftReviews(d);
 if(isProseDraft(d)){
  d.proseVersions.push(proseVersion(text,d.revision));
  replaceMemoryCandidates(d,[]);
  d.extraction={status:'pending',attempt:d.extraction!.attempt+1,binding:null};
 }
 return s;
}
export function acceptDraft(state:State,id:string){const original=draft(state,id);if(original.status==='ACCEPTED')return copy(state);if(original.status==='REJECTED')fail('DRAFT_STATUS','拒绝的草稿不能接受');if(!currentStructuralReview(state,original)||!original.review?.passed||original.review.chapterId!==(original.chapterId||'ch3')||original.review.stagingHash!==hash(JSON.stringify(original.staging))||original.review.textHash!==hash(original.text)||original.review.stateVersion!==state.version||original.review.revision!==original.revision||issuesFor(state,original).length)fail('REVIEW_REQUIRED','请对当前正文与当前状态重新审查');
 if(needsSemanticReview(original)&&!currentSemanticReview(state,original))fail('SEMANTIC_REVIEW_REQUIRED','此候选需要当前版本的模型审查建议；手写稿也须保留已确认设定门禁，模型审查不是独立真实性证明');
 if((needsSemanticReview(original)||original.modelReview)&&getFactReviewGate(state,id).some(x=>x.blocking&&!x.resolved))fail('FACT_DECISION_REQUIRED','已确认设定存在冲突或未完成的判断；请修正重审或逐条明确决定');
 if((needsSemanticReview(original)||original.modelReview)&&original.modelReview?.issues.some(i=>i.severity==='error'))fail('SEMANTIC_REVIEW_ERRORS','模型审查发现阻塞问题，请修改并重新审查');
 if(isManualDraft(original))validateManualDraftSource(state,original);
 const memoryGate=getMemoryReviewGate(state,id);
 if(memoryGate.some(item=>!item.resolved))fail('MEMORY_DECISION_REQUIRED','每条候选记忆都需要当前审查下的原文摘录选择、拒绝或明确知情的未验证转述确认');
 const selectedIds=new Set(memoryGate.filter(item=>(['keep_quote','attest_keep'] as readonly unknown[]).includes(item.decision?.action)).map(item=>item.candidateId));
 const s=copy(state),d=draft(s,id),before=snapshot(s);d.status='ACCEPTED';d.acceptedMemoryDecisions=copy(d.memoryDecisions??[]);const c=chapter(s,d.chapterId||'ch3');c.text=d.text;c.revision++;c.revisions.push(isProseDraft(d)?{...revisionRecord(c,c.text,c.revision),paragraphs:segmentProse(c.text)}:revisionRecord(c,c.text,c.revision));c.status='ACCEPTED';c.syncStatus='CLEAN';c.syncedRevision=c.revision;s.version++;s.sequence++;
 for(const e of d.staging.filter(candidate=>selectedIds.has(candidate.id))){
  const {sourceQuote,...event}=e,decision=d.memoryDecisions!.find(item=>item.candidateId===e.id)!,card=decision.action==='keep_quote'?deriveQuoteCard(d,e):null;
  s.events.push({...event,...(card?{label:`原文摘录 · 第 ${card.paragraphIndex+1} 段`,originalLabel:e.label,memoryKind:'textual_excerpt',memoryTrust:'textual_presence_only'}:{memoryKind:'author_attested_paraphrase',memoryTrust:'author_attested_unverified'}),status:'confirmed',draftId:id,memoryDecision:copy(decision),source:{chapterId:c.id,revision:c.revision,...(card?{paragraphId:card.paragraphId,start:card.start,end:card.end,quote:card.text}:{...(Object.hasOwn(e,'sourceParagraphIndex')?{paragraphId:`p${e.sourceParagraphIndex!+1}`} : {}),...(isProseDraft(d)?{start:e.sourceStart,end:e.sourceEnd}:{}),quote:e.sourceQuote})}});
 }

 s.commits.push({id:`commit-${s.sequence}`,kind:'draft_accept',draftId:id,version:s.version,summary:d.manualSource?'作者明确接受手写稿 · 未证明语义正确':d.extraction?.status==='skipped'?'作者仅接受模型来源正文 · 0 条新记忆':'接受经当前版本审查的候选稿',...(d.manualSource?{manualSource:copy(d.manualSource),acceptance:{protocol:'manual-chapter-v1',authority:'explicit_author_decision',draftRevision:d.revision,textHash:hash(d.text),textSnapshot:d.text,sourceRevision:d.manualSource!.revision,memoryExtraction:d.extraction!.status,semanticStatus:d.modelReview?'model_reviewed_unverified':'not_evaluated'}}:{}),...(isProseDraft(d)&&!d.manualSource&&d.extraction!.status==='skipped'?{acceptance:{protocol:'prose-only-v1',authority:'explicit_author_decision',draftRevision:d.revision,textHash:hash(d.text),textSnapshot:d.text,memoryExtraction:'skipped',extractionAttempt:d.extraction!.attempt,semanticStatus:d.modelReview?'model_reviewed_unverified':'not_evaluated'}}:{}),factDecisions:copy(d.factDecisions??[]),memoryDecisions:copy(d.memoryDecisions??[]),memoryCandidateIds:d.staging.map(candidate=>candidate.id),memoryAuthorityIds:[...new Set((d.memoryDecisions??[]).map(decision=>decision.authorityId))],before,after:snapshot(s),dependencies:s.commits.filter(x=>x.kind==='patch'&&!s.commits.some(y=>y.undoes===x.id)).map(x=>x.id),chapterId:c.id,revision:c.revision});return s;}
export function rejectDraft(state:State,id:string){const s=copy(state),d=draft(s,id);if(d.status==='ACCEPTED')fail('DRAFT_STATUS','已接受草稿需要补偿撤销');archiveMemoryReview(d,'draft_rejected');clearDraftReviews(d);d.status='REJECTED';replaceMemoryCandidates(d,[]);if(isProseDraft(d))d.extraction={status:'cancelled',attempt:d.extraction!.attempt+1,binding:null};return s;}

/** Generic projects contain only user-supplied configuration, never demo Canon. */
export function createProjectFromConfig(config:ProjectConfig = {}):State {
 const s=createInitialState(config.projectId || `project-${hash(JSON.stringify(config))}`);
 s.mode='custom';s.title=config.title||'未命名小说';s.config=copy(config);
 s.facts=[];s.knowledge=[];s.evidence=[];s.plans=(Array.isArray(config.outline)?config.outline:[]).map((p,i)=>({id:`outline-${i+1}`,title:typeof p==='string'?p:p.title||`第${i+1}章`,chapter:i+1,description:typeof p==='string'?p:p.description||p.goal||'',status:'ready',condition:'author_outline'}));s.events=[];s.disclosures=[];
 const premise=config.premise||config.idea||'尚未填写故事灵感';
 s.chapters=[1,2,3].map((n)=>{const c:Omit<Chapter,'revisions'>={id:`ch${n}`,title:config.chapters?.[n-1]?.title||`第${n}章 待创作`,text:config.chapters?.[n-1]?.text||`【创作规划，尚非生成正文】\n${premise}\n本章正文等待作者或已配置的模型提供。`,revision:1,syncedRevision:1,status:'PLANNED',syncStatus:'CLEAN'};return {...c,revisions:[revisionRecord(c,c.text,1)]};});return s;
}

// Keep the authoring UI within the current server index envelope. The request
// byte and local storage limits are independent and may apply sooner.
export const MAX_OUTLINED_CHAPTERS = 30;
export function appendAuthorChapter(state:State,entry:{title:string;goal:string}):State {
 if(state.mode!=='custom')fail('PROJECT_MODE','只能在自建故事里添加章节');
 if(state.chapters.length>=MAX_OUTLINED_CHAPTERS)fail('CHAPTER_LIMIT','当前版本最多支持 30 章');
 if(state.chapters.some(ch=>ch.status!=='ACCEPTED'||ch.syncStatus!=='CLEAN'))fail('PREVIOUS_CHAPTER','请先接受现有章节的正文并完成同步');
 if(state.pendingPatches.length||state.drafts.some(d=>!['ACCEPTED','REJECTED'].includes(d.status)))fail('PENDING_DRAFT','请先处理待定候选和补丁');
 const title=entry.title.trim(),goal=entry.goal.trim();
 if(!title||title.length>80||!goal||goal.length>500)fail('CHAPTER_PLAN','请填写章节标题（最多 80 字符）和目标（最多 500 字符）');
 const n=state.chapters.length+1;
 const outline=state.config?.outline??[];
 if(outline.length>=n)fail('CHAPTER_PLAN_EXISTS','已有尚未编入章节的大纲条目，未覆盖');
 const ids=new Set([...state.chapters.map(ch=>ch.id),...outline.flatMap(p=>typeof p==='string'?[]:p.id?[p.id]:[])]);
 let idNumber=n;
 while(ids.has(`ch${idNumber}`))idNumber++;
 if(!Number.isSafeInteger(state.version+1))fail('STATE_VERSION','故事版本无法继续递增');
 const id=`ch${idNumber}`,text=`【创作规划，尚非生成正文】\n${goal}\n本章正文等待作者或已配置的模型提供。`;
 const ch:Chapter={id,title:`第${n}章 ${title}`,text,revision:1,syncedRevision:1,status:'PLANNED',syncStatus:'CLEAN',revisions:[revisionRecord({id},text,1)]};
 const next=copy(state);
 // Legacy projects may have fewer outline entries than chapters. Fill only the
 // missing slots to keep positional binding; do not rewrite any saved entry.
 const previous=next.config?.outline??[];
 const completed=next.chapters.map((existing,index)=>previous[index]??{id:existing.id,title:existing.title});
 next.config={...next.config,outline:[...completed,{id,title,goal,number:n,status:'planned',provenance:'author-append'}]};
 next.chapters.push(ch);
 next.version++;
 return next;
}

/** Call only for an explicit author classification, not provider-inferred instructions. */
export function proposeCustomPatch(state:State,chapterId:string,instruction:AuthorInstruction):Patch {
 if(state.mode!=='custom')fail('PROJECT_MODE','作者分类接口仅用于自定义项目');
 if(!instruction||!['local_prose','author_fact'].includes(instruction.intent))fail('AUTHOR_INSTRUCTION','需要作者明确选择局部表达或确认设定');
 const c=chapter(state,chapterId),statement=typeof instruction.statement==='string'?instruction.statement.trim():'';
 if(instruction.intent==='author_fact'&&(!statement||!c.text.includes(statement)))fail('AUTHOR_EVIDENCE','确认的设定必须是当前正文中的完整原文片段');
 let target;
 if(instruction.targetFactId!==undefined){if(instruction.intent!=='author_fact'||typeof instruction.targetFactId!=='string'||!instruction.targetFactId)fail('AUTHOR_TARGET','只有明确设定修改可以选择替代目标');target=state.facts.find(f=>f.id===instruction.targetFactId);if(!target||target.projectId!==state.projectId||target.status!=='confirmed'||target.authority!=='explicit_author_decision')fail('AUTHOR_TARGET','替代目标必须是同一项目中已确认的作者设定');}
 const authorInstruction:AuthorInstruction={intent:instruction.intent,...(instruction.intent==='author_fact'?{statement}:{}),...(target?{targetFactId:target.id}:{})};
 const instructionHash=hash(JSON.stringify({projectId:state.projectId,revision:c.revision,textHash:hash(c.text),authorInstruction}));
 const evidence=source(c,instruction.intent==='author_fact'?statement:c.text);
 return {id:`author-patch-${state.projectId}-${chapterId}-${c.revision}-${state.version}-${instructionHash}`,projectId:state.projectId,baseVersion:state.version,chapterId,revision:c.revision,textHash:hash(c.text),intents:[instruction.intent],scope:instruction.intent==='author_fact'?'story':'chapter',status:'proposed',summary:instruction.intent==='author_fact'?(target?'替代作者明确选择的现有设定，保留原记录与出处':'记录作者明确确认的设定，不进行额外语义推断'):'按作者分类保存局部表达，不提升为长期设定',operations:instruction.intent==='author_fact'?[target?{op:'supersede_author_fact',targetId:target.id,expectedRecordVersion:target.recordVersion,statement,source:evidence}:{op:'append_author_fact',statement,source:evidence}]:[],questions:[],evidence:[evidence],authorInstruction,instructionHash};
}
/** Stage a provider result against the exact context snapshot it consumed. */
/** External payloads are untrusted; the implementation retains its field-by-field runtime validation. */
export function stageProviderDraft(state:State,payload:unknown,chapterId:string,generationIntent?:GenerationIntentInput) {
 const result=payload as Partial<ProviderDraftResult>|null|undefined;
 chapter(state,chapterId);
 if(state.chapters.some(c=>c.syncStatus!=='CLEAN'))fail('UNSYNCED_TEXT','先处理未同步的作者修改，再保存生成候选');
 if(!result||typeof result.text!=='string'||!result.text.trim())fail('INVALID_TEXT','模型结果缺少有效正文');
 const context=result.context;
 if(!context||context.projectId!==state.projectId)fail('PROJECT_MISMATCH','模型结果缺少同项目的上下文快照');
 if(context.version!==state.version)fail('STALE_STATE','模型结果基于过时的故事状态');
 if(!Array.isArray(context.sources)||state.chapters.some(c=>!context.sources.some(x=>x.chapterId===c.id&&x.revision===c.revision&&x.text===c.text)))fail('STALE_REVISION','模型结果基于过时或缺失的正文快照');
 if(result.staging!==undefined&&!Array.isArray(result.staging))fail('INVALID_STAGING','草稿暂存变化必须是数组');
 const staging:MemoryCandidate[]=(result.staging??[]).map((e,i)=>{if(!e||typeof e.label!=='string'||!e.label.trim()||typeof e.sourceQuote!=='string'||!e.sourceQuote.trim()||!result.text!.includes(e.sourceQuote))fail('INVALID_STAGING','草稿事件需要当前候选正文中的原文证据');if(Object.hasOwn(e,'sourceParagraphIndex')&&(!Number.isInteger(e.sourceParagraphIndex!)||e.sourceParagraphIndex!<0||result.text!.split('\n')[e.sourceParagraphIndex!]!==e.sourceQuote))fail('INVALID_STAGING','草稿事件段落引用必须对应当前正文原文');return {id:`staged-${state.sequence+1}-${i+1}`,label:e.label,sourceQuote:e.sourceQuote,...(Object.hasOwn(e,'sourceParagraphIndex')?{sourceParagraphIndex:e.sourceParagraphIndex!}:{}),status:'proposed'};});
 const s=copy(state);s.sequence++;const id=`draft-${s.sequence}`;
 s.drafts.push({id,projectId:s.projectId,chapterId,runId:`run-${s.sequence}`,revision:1,baseVersion:s.version,chapterRevisions:Object.fromEntries(s.chapters.map(c=>[c.id,c.revision])),status:'DRAFT',text:result.text,textHash:hash(result.text),provider:typeof result.provider==='string'?result.provider:(result.provider?.id||'external-provider'),providerInfo:typeof result.provider==='object'&&result.provider?copy(result.provider):null,requiresSemanticReview:Boolean((result.provider as import('./types.js').ProviderInfo|undefined)?.isLive),modelReview:null,staging,context:copy(context),review:null});
 // Only the local caller can supply request provenance; provider fields are ignored.
 const generated=s.drafts.at(-1)!;if(generationIntent!==undefined)generated.generationIntent=bindGenerationIntent(s,generated,generationIntent);
 initializeMemoryReview(generated);return s;
}

/** The presence of pipeline metadata also gates malformed/forged draft flags. */
const isProseDraft = (d:Draft):d is ProseDraft => d.requiresExtraction===true || Object.hasOwn(d,'proseVersions') || Object.hasOwn(d,'extraction');
const plainObject = (x:unknown):x is Record<string,unknown> => x!==null && typeof x==='object' && !Array.isArray(x);
const exactKeys = (value:unknown,keys:readonly string[]):value is Record<string,unknown> => plainObject(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
const positiveInteger = (x:unknown):x is number => Number.isSafeInteger(x)&&(x as number)>0;
const revisionMapMatches = (actual:unknown,expected:unknown) => plainObject(actual)&&plainObject(expected)&&Object.keys(actual).length===Object.keys(expected).length&&Object.entries(expected).every(([id,revision])=>Object.hasOwn(actual,id)&&positiveInteger(revision)&&actual[id]===revision);
const proseVersion = (text:string,revision:number):ProseVersion => ({revision,text,textHash:hash(text),paragraphs:segmentProse(text)});
function clearDraftReviews(d:Draft){d.review=null;d.modelReview=null;d.factDecisions=[];d.memoryDecisions=[];d.status='DRAFT';}
const validProvider = (p:unknown):p is Provider => typeof p==='string'&&!!p.trim() || plainObject(p)&&typeof p.id==='string'&&!!p.id.trim();
const extractionBindingFields=['projectId','draftId','runId','chapterId','stateVersion','draftRevision','textHash','chapterRevisions','contextHash','attempt','requestId','textSnapshot'] as const;
function extractionBindingMatches(actual:ExtractionBinding|null|undefined,expected:ExtractionBinding|null|undefined){
 return exactKeys(actual,extractionBindingFields)&&exactKeys(expected,extractionBindingFields)&&extractionBindingFields.filter(k=>k!=='chapterRevisions').every(k=>actual[k]!==undefined&&actual[k]===expected[k])&&revisionMapMatches(actual.chapterRevisions,expected.chapterRevisions);
}
function extractionBindingFor(d:Draft,stateVersion:number,chapterRevisions:Record<string,number>,context:Context):ExtractionBinding{
 return {projectId:d.projectId,draftId:d.id,runId:d.runId,chapterId:d.chapterId!,stateVersion,draftRevision:d.revision,textHash:hash(d.text),chapterRevisions:copy(chapterRevisions),contextHash:hash(JSON.stringify(context)),attempt:d.extraction!.attempt,requestId:`${d.runId}-extraction-${d.extraction!.attempt}`,textSnapshot:d.text};
}
function extractionEventId(d:Draft,index:number){return `extracted-${d.runId}-r${d.revision}-a${d.extraction!.attempt}-${index+1}`;}
function canonicalExtractionStaging(d:Draft,entries:ExtractionEntry[]|undefined):MemoryCandidate[]{
 if(!Array.isArray(entries)||entries.length>30)fail('INVALID_EXTRACTION','候选记忆必须是至多 30 项的数组');
 const paragraphs=segmentProse(d.text);
 return entries.map((entry,index)=>{
  if(!plainObject(entry)||Object.keys(entry).some(key=>!['label','sourceParagraphIndex','sourceQuote','sourceStart','sourceEnd'].includes(key))||typeof entry.label!=='string'||!entry.label.trim()||entry.label.length>1000||!Number.isSafeInteger(entry.sourceParagraphIndex)||entry.sourceParagraphIndex<0)fail('INVALID_EXTRACTION','候选记忆必须包含合法说明和当前正文段落编号');
  const paragraph=paragraphs[entry.sourceParagraphIndex];
  if(!paragraph)fail('INVALID_EXTRACTION','候选记忆引用了不存在的正文段落');
  for(const [key,value] of Object.entries({sourceQuote:paragraph.text,sourceStart:paragraph.start,sourceEnd:paragraph.end}))if(Object.hasOwn(entry,key)&&entry[key]!==value)fail('INVALID_EXTRACTION','候选记忆原文与已保存正文段落不一致');
  return {id:extractionEventId(d,index),label:entry.label,sourceParagraphIndex:paragraph.index,sourceParagraphId:paragraph.id,sourceQuote:paragraph.text,sourceStart:paragraph.start,sourceEnd:paragraph.end,status:'proposed'};
 });
}

/** Validate persisted pipeline data even for historical drafts, without trusting it. */
export function validateProseDraftRecord(d:Draft){
 if(!isProseDraft(d))return true;
 const invalid=()=>fail('INVALID_PROSE_SNAPSHOT','已保存正文版本、提取绑定或原文定位无效');
 if(d.requiresExtraction!==true||typeof d.requiresSemanticReview!=='boolean'||d.requiresSemanticReview!==Boolean(d.providerInfo?.isLive||isManualDraft(d)&&d.context?.facts?.length)||(['id','projectId','runId','chapterId'] as const).some(k=>typeof d[k]!=='string'||!d[k].trim())||!positiveInteger(d.baseVersion)||!positiveInteger(d.revision)||typeof d.text!=='string'||!d.text.trim()||d.text.length>MAX_PROSE_LENGTH||d.textHash!==hash(d.text)||!Array.isArray(d.proseVersions)||d.proseVersions.length!==d.revision||!plainObject(d.context)||d.context.projectId!==d.projectId||d.context.version!==d.baseVersion||!Array.isArray(d.context.sources)||!plainObject(d.chapterRevisions)||!Array.isArray(d.staging)||!plainObject(d.extraction))invalid();
 if(!d.context.sources.some(c=>c.chapterId===d.chapterId)||d.context.sources.length!==Object.keys(d.chapterRevisions).length||new Set(d.context.sources.map(c=>c.chapterId)).size!==d.context.sources.length||d.context.sources.some(c=>!plainObject(c)||typeof c.chapterId!=='string'||typeof c.text!=='string'||!positiveInteger(c.revision)||d.chapterRevisions[c.chapterId]!==c.revision))invalid();
 for(const [index,version] of d.proseVersions.entries()){
  if(!exactKeys(version,['revision','text','textHash','paragraphs'])||version.revision!==index+1||typeof version.text!=='string'||!version.text.trim()||version.text.length>MAX_PROSE_LENGTH||version.textHash!==hash(version.text)||JSON.stringify(version.paragraphs)!==JSON.stringify(segmentProse(version.text)))invalid();
 }
 const latest=d.proseVersions.at(-1)!;
 if(latest.text!==d.text||latest.textHash!==d.textHash)invalid();
 const x=d.extraction;
 if(!['pending','complete','failed','cancelled','skipped'].includes(x.status)||!Number.isSafeInteger(x.attempt)||x.attempt<0||Object.keys(x).some(k=>!['status','attempt','binding','provider','reviewNotes','stagingHash','stagingSnapshot','error','authority'].includes(k)))invalid();
 if(x.binding!==null&&(!positiveInteger(x.attempt)||!extractionBindingMatches(x.binding,extractionBindingFor(d,d.baseVersion,d.chapterRevisions,d.context))))invalid();
 if(x.status==='skipped'){
  if(x.authority!=='explicit_author_decision'||!x.binding||d.staging.length||Object.keys(x).some(k=>!['status','attempt','binding','authority'].includes(k)))invalid();
 }else if(Object.hasOwn(x,'authority'))invalid();
 if(x.status==='complete'){
  if(!x.binding||!validProvider(x.provider)||!Array.isArray(x.reviewNotes)||x.reviewNotes.length>30||x.reviewNotes.some(n=>typeof n!=='string'||!n.trim()||n.length>2000)||x.stagingHash!==hash(JSON.stringify(d.staging))||(Object.hasOwn(x,'stagingSnapshot')&&JSON.stringify(x.stagingSnapshot)!==JSON.stringify(d.staging))||Object.hasOwn(x,'error'))invalid();
  let canonical;
  try{canonical=canonicalExtractionStaging(d,d.staging.map(e=>{if(!exactKeys(e,['id','label','sourceParagraphIndex','sourceParagraphId','sourceQuote','sourceStart','sourceEnd','status']))invalid();return {label:e.label,sourceParagraphIndex:e.sourceParagraphIndex!,sourceQuote:e.sourceQuote,sourceStart:e.sourceStart,sourceEnd:e.sourceEnd};}));}catch{invalid();}
  if(JSON.stringify(canonical)!==JSON.stringify(d.staging))invalid();
 }else if(d.staging.length||['provider','reviewNotes','stagingHash','stagingSnapshot'].some(k=>Object.hasOwn(x,k))||Object.hasOwn(x,'error')&&(typeof x.error!=='string'||!['候选记忆提取未完成；正文已保留，请重试','候选记忆提取已取消；正文已保留'].includes(x.error)))invalid();
 for(const archive of d.memoryArchives??[]){
  if(archive.reason!=='context_refreshed')continue;
  const binding=archive.contextBinding,prior=expandMemoryBinding(d,binding);
  if(!exactKeys(binding,['projectId','baseVersion','chapterRevisions','draftRevision','snapshotId'])||!prior||prior.projectId!==d.projectId||!positiveInteger(prior.baseVersion)||!positiveInteger(prior.draftRevision)||d.proseVersions[prior.draftRevision-1]?.text!==prior.textSnapshot||!plainObject(prior.contextSnapshot)||prior.contextSnapshot.projectId!==d.projectId||prior.contextSnapshot.version!==prior.baseVersion||!Array.isArray(prior.contextSnapshot.sources)||!revisionMapMatches(prior.chapterRevisions,Object.fromEntries(prior.contextSnapshot.sources.map(source=>[source.chapterId,source.revision]))))invalid();
 }
 return true;
}

/** Save prose first. A generation response cannot smuggle memory into staging. */
/** External payloads are untrusted; the implementation retains its field-by-field runtime validation. */
export function stageProseDraft(state:State,payload:unknown,chapterId:string,generationIntent?:GenerationIntentInput){
 const result=payload as Partial<ProviderDraftResult>|null|undefined;
 if(!result||typeof result.text!=='string'||!result.text.trim()||result.text.length>MAX_PROSE_LENGTH)fail('INVALID_TEXT','模型结果需要 1 至 30000 字符的非空正文');
 if(result.chapterId!==undefined&&result.chapterId!==chapterId)fail('CHAPTER_MISMATCH','模型正文的目标章节不一致');
 const s=stageProviderDraft(state,{...result,staging:[]},chapterId,generationIntent),d=s.drafts.at(-1)!;
 if(JSON.stringify(result.context)!==JSON.stringify(getContext(state)))fail('STALE_CONTEXT','模型结果的创作上下文已变化');
 d.requiresExtraction=true;
 d.proseVersions=[proseVersion(d.text,1)];
 d.extraction={status:'pending',attempt:0,binding:null};
 d.factDecisions=[];
 return s;
}

/** Validate an author-selected manuscript's immutable origin against retained revisions and audit. */
export function validateManualDraftSource(state:State,d:Draft){
 if(!isManualDraft(d))return true;
 const origin=d.manualSource,c=state.chapters.find(item=>item.id===d.chapterId);
 const invalid=()=>fail('INVALID_MANUAL_SOURCE','手写稿需要可追溯的已保存正文与作者分类提交');
 if(!exactKeys(origin,['protocol','authority','projectId','chapterId','revision','textHash','textSnapshot','patchId'])||origin.protocol!=='manual-chapter-v1'||origin.authority!=='explicit_author_selection'||origin.projectId!==state.projectId||origin.chapterId!==d.chapterId||!positiveInteger(origin.revision)||origin.textHash!==hash(origin.textSnapshot)||!c?.revisions.some(r=>r.revision===origin.revision&&r.text===origin.textSnapshot)||d.proseVersions?.[0]?.text!==origin.textSnapshot||d.text!==origin.textSnapshot||d.revision!==1||d.proseVersions?.length!==1||d.provider!=='author-manuscript'||d.providerInfo?.isLive!==false)invalid();
 const commit=state.commits.find(item=>item.patchId===origin.patchId&&item.kind==='patch'&&item.chapterId===origin.chapterId&&item.revision===origin.revision);
 if(!commit||commit.authority!=='explicit_author_decision'||!(['local_prose','author_fact'] as readonly unknown[]).includes(commit.authorInstruction?.intent)||commit.authorTextHash!==origin.textHash||commit.authorTextSnapshot!==origin.textSnapshot)invalid();
 return true;
}
function manualSourceCurrent(state:State,d:Draft){const c=chapter(state,d.chapterId!),commit=state.commits.find(item=>item.patchId===d.manualSource!.patchId);return Boolean(commit&&!state.commits.some(item=>item.undoes===commit.id)&&c.revision===d.manualSource!.revision&&c.text===d.manualSource!.textSnapshot);}
/** Explicitly stage the exact author-classified saved manuscript, with zero new memories. */
export function stageManualDraft(state:State,chapterId:string){
 if(state.mode!=='custom')fail('PROJECT_MODE','手写稿入口仅用于自定义项目');
 const c=chapter(state,chapterId);
 if(state.pendingPatches.length)fail('PENDING_PATCH','请先处理待决补丁');
 if(state.chapters.slice(0,state.chapters.findIndex(item=>item.id===chapterId)).some(item=>item.status!=='ACCEPTED'))fail('PREVIOUS_CHAPTER','请先明确接受前一章');
 if(state.chapters.some(item=>item.syncStatus!=='CLEAN'))fail('UNSYNCED_TEXT','请先保存并按作者分类提交所有正文修改');
 if(state.drafts.some(d=>d.chapterId===chapterId&&!['ACCEPTED','REJECTED'].includes(d.status)))fail('PENDING_DRAFT','本章已有待定候选，请先处理或拒绝；不能用新手写稿绕过旧审阅');
 const authorCommit=state.commits.findLast(item=>item.kind==='patch'&&item.chapterId===chapterId&&item.revision===c.revision&&item.authority==='explicit_author_decision'&&(['local_prose','author_fact'] as readonly unknown[]).includes(item.authorInstruction?.intent)&&item.authorTextHash===hash(c.text)&&item.authorTextSnapshot===c.text&&!state.commits.some(later=>later.undoes===item.id));
 if(!authorCommit)fail('AUTHOR_CLASSIFICATION_REQUIRED','请先按作者分类保存并提交当前正文版本，再准备手写稿');
 let s=stageProseDraft(state,{text:c.text,context:getContext(state),provider:{id:'author-manuscript',isLive:false}},chapterId);
 const d=s.drafts.at(-1)!;
 d.manualSource={protocol:'manual-chapter-v1',authority:'explicit_author_selection',projectId:s.projectId,chapterId,revision:c.revision,textHash:hash(c.text),textSnapshot:c.text,patchId:authorCommit.patchId!};
 d.requiresSemanticReview=Boolean(d.context.facts.length);
 return skipManualMemoryExtraction(s,d.id);
}
/** Zero-memory is an explicit author choice, never a forged successful extraction. */
export function skipManualMemoryExtraction(state:State,id:string){
 if(!draft(state,id).manualSource)fail('MANUAL_DRAFT_REQUIRED','只有作者明确准备的手写稿可使用手写稿入口');
 return skipMemoryExtraction(state,id);
}
/** An explicit, version-bound choice; never relabel model prose as author-origin. */
export function skipMemoryExtraction(state:State,id:string){
 const original=draft(state,id);
 if(!['DRAFT','IN_REVIEW'].includes(original.status))fail('DRAFT_STATUS','只能修改待定候选稿的记忆选择');
 if(!isProseDraft(original))fail('EXTRACTION_NOT_REQUIRED','此旧版候选稿不支持独立记忆提取选择');
 validateManualDraftSource(state,original);validateProseDraftRecord(original);
 if(original.manualSource&&!manualSourceCurrent(state,original))fail('MANUAL_SOURCE_CHANGED','已保存正文已变化，请拒绝旧手写稿并重新准备');
 if(original.context.contextSchemaVersion!==CONTEXT_SCHEMA_VERSION)fail('CONTEXT_UPGRADE_REQUIRED',contextUpgradeMessage);
 if(!extractionOriginCurrent(state,original))fail('STALE_EXTRACTION','请先更新候选稿的参考上下文，再明确选择不提取记忆');
 const s=copy(state),d=draft(s,id);
 archiveMemoryReview(d,d.manualSource?'manual_extraction_skipped':'prose_extraction_skipped');
 if(!d.manualSource)Object.assign(d.memoryArchives!.at(-1)!,{structuralReview:copy(d.review),factDecisions:copy(d.factDecisions??[])});
 clearDraftReviews(d);replaceMemoryCandidates(d,[]);
 d.extraction={status:'skipped',attempt:d.extraction!.attempt+1,binding:null,authority:'explicit_author_decision'};
 // Build the binding directly: the skipped record is validated once its binding exists.
 d.extraction.binding=extractionBindingFor(d,s.version,d.chapterRevisions,d.context);
 return s;
}

/** Pure request binding; call after beginMemoryExtraction has been saved. */
export function createExtractionBinding(state:State,draftId:string):ExtractionBinding{
 const d=draft(state,draftId);
 if(!isProseDraft(d))fail('EXTRACTION_NOT_REQUIRED','旧版候选稿没有独立记忆提取步骤');
 validateProseDraftRecord(d);
 return extractionBindingFor(d,state.version,Object.fromEntries(state.chapters.map(c=>[c.id,c.revision])),getContext(state));
}
function extractionOriginCurrent(state:State,d:Draft){
 return d.projectId===state.projectId&&d.baseVersion===state.version&&revisionMapMatches(d.chapterRevisions,Object.fromEntries(state.chapters.map(c=>[c.id,c.revision])))&&state.chapters.every(c=>c.syncStatus==='CLEAN')&&JSON.stringify(d.context)===JSON.stringify(getContext(state));
}
/** Read-only UI predicate; context refresh never runs implicitly while loading. */
export function isDraftContextCurrent(state:State,draftId:string){
 const d=draft(state,draftId);
 try{return isProseDraft(d)&&validateProseDraftRecord(d)&&extractionOriginCurrent(state,d);}catch{return false;}
}
/** Explicit author rebase: keep prose unchanged and revoke every earlier review authority. */
export function refreshDraftContext(state:State,draftId:string){
 const original=draft(state,draftId);
 if(!['DRAFT','IN_REVIEW'].includes(original.status))fail('DRAFT_STATUS','只能更新待定候选稿的参考上下文');
 if(!isProseDraft(original))fail('EXTRACTION_NOT_REQUIRED','此旧版候选稿不支持独立正文上下文更新');
 validateProseDraftRecord(original);
 if(original.projectId!==state.projectId)fail('PROJECT_MISMATCH','不能更新另一项目的候选稿');
 chapter(state,original.chapterId);
 if(original.manualSource&&!manualSourceCurrent(state,original))fail('MANUAL_SOURCE_CHANGED','已保存正文已变化，请拒绝旧手写稿并重新准备；更新参考上下文不会覆盖新正文');
 if(state.chapters.some(c=>c.syncStatus!=='CLEAN'))fail('UNSYNCED_TEXT','请先处理源正文与故事记忆的同步问题，再更新候选上下文');
 if(extractionOriginCurrent(state,original))return copy(state);
 const s=copy(state),d=draft(s,draftId);
 const contextBinding=compactMemoryBinding(d,{projectId:d.projectId,baseVersion:d.baseVersion,chapterRevisions:copy(d.chapterRevisions),draftRevision:d.revision,textSnapshot:d.text,stagingSnapshot:copy(d.staging),contextSnapshot:copy(d.context),extractionSnapshot:reviewExtractionSnapshot(d.extraction)});
 archiveMemoryReview(d,'extraction_restarted');
 Object.assign(d.memoryArchives!.at(-1)!,{reason:'context_refreshed',contextBinding});
 clearDraftReviews(d);replaceMemoryCandidates(d,[]);
 d.baseVersion=s.version;d.chapterRevisions=Object.fromEntries(s.chapters.map(c=>[c.id,c.revision]));d.context=getContext(s);
 if(d.manualSource)d.requiresSemanticReview=Boolean(d.context.facts.length);
 d.extraction={status:'pending',attempt:d.extraction!.attempt+1,binding:null};
 return s;
}
export function beginMemoryExtraction(state:State,draftId:string){
 const original=draft(state,draftId);
 if(!['DRAFT','IN_REVIEW'].includes(original.status))fail('DRAFT_STATUS','只能提取待定草稿');
 if(!isProseDraft(original))fail('EXTRACTION_NOT_REQUIRED','旧版候选稿没有独立记忆提取步骤');
 validateProseDraftRecord(original);
 if(original.context.contextSchemaVersion!==CONTEXT_SCHEMA_VERSION)fail('CONTEXT_UPGRADE_REQUIRED',contextUpgradeMessage);
 if(!extractionOriginCurrent(state,original))fail('STALE_EXTRACTION','草稿对应的项目、故事状态或源正文已变化');
 const s=copy(state),d=draft(s,draftId);
 archiveMemoryReview(d,'extraction_restarted');clearDraftReviews(d);replaceMemoryCandidates(d,[]);
 d.extraction={status:'pending',attempt:d.extraction!.attempt+1,binding:null};
 d.extraction.binding=createExtractionBinding(s,draftId);
 return s;
}
export function createExtractionInput(state:State,draftId:string){
 const d=draft(state,draftId);
 validateProseDraftRecord(d);
 if(!isProseDraft(d)||!extractionOriginCurrent(state,d))fail('STALE_EXTRACTION','只能提取当前已保存正文');
 return {text:d.text,chapterId:d.chapterId,context:copy(d.context)};
}
function pendingExtractionMatches(state:State,d:Draft,expected:ExtractionBinding){
 try{return ['DRAFT','IN_REVIEW'].includes(d.status)&&d.extraction?.status==='pending'&&positiveInteger(d.extraction!.attempt)&&extractionOriginCurrent(state,d)&&extractionBindingMatches(expected,d.extraction.binding)&&extractionBindingMatches(expected,createExtractionBinding(state,d.id));}catch{return false;}
}
/** External payloads are untrusted; the implementation retains its field-by-field runtime validation. */
export function attachMemoryExtraction(state:State,draftId:string,payload:unknown,expected:ExtractionBinding){
 const report=payload as Partial<ExtractionReport>|null|undefined;
 const original=draft(state,draftId);
 if(!pendingExtractionMatches(state,original,expected))fail('STALE_EXTRACTION','提取结果与当前已保存正文或请求批次不一致');
 if(!plainObject(report)||Object.keys(report).some(k=>!['staging','reviewNotes','provider'].includes(k))||!validProvider(report.provider)||!Array.isArray(report.reviewNotes)||report.reviewNotes.length>30||report.reviewNotes.some(n=>typeof n!=='string'||!n.trim()||n.length>2000))fail('INVALID_EXTRACTION','候选记忆提取报告格式不完整');
 const staging=canonicalExtractionStaging(original,report.staging);
 const s=copy(state),d=draft(s,draftId);
 archiveMemoryReview(d,'extraction_completed');clearDraftReviews(d);replaceMemoryCandidates(d,staging);
 d.extraction={status:'complete',attempt:d.extraction!.attempt,binding:copy(expected),provider:copy(report.provider),reviewNotes:copy(report.reviewNotes),stagingHash:hash(JSON.stringify(staging))};
 return s;
}
/** Failure/cancellation never stores provider errors or affects a newer attempt. */
export function markExtractionFailure(state:State,draftId:string,expected:ExtractionBinding,status:'failed'|'cancelled'='failed'){
 const original=draft(state,draftId);
 if(!pendingExtractionMatches(state,original,expected))return copy(state);
 if(!['failed','cancelled'].includes(status))fail('INVALID_EXTRACTION_STATUS','提取结束状态无效');
 const s=copy(state),d=draft(s,draftId);archiveMemoryReview(d,'extraction_'+status);clearDraftReviews(d);replaceMemoryCandidates(d,[]);
 d.extraction={status,attempt:d.extraction!.attempt,binding:copy(expected),error:status==='cancelled'?'候选记忆提取已取消；正文已保留':'候选记忆提取未完成；正文已保留，请重试'};
 return s;
}
export function hasCurrentExtraction(state:State,draftId:string){
 const d=draft(state,draftId);
 if(!isProseDraft(d))return true;
 try{return validateProseDraftRecord(d)&&['complete','skipped'].includes(d.extraction!.status)&&extractionOriginCurrent(state,d)&&extractionBindingMatches(d.extraction.binding,createExtractionBinding(state,draftId));}catch{return false;}
}

function reviewExtractionSnapshot(extraction:ExtractionRecord|undefined){const value=copy(extraction);if(value)delete value.stagingSnapshot;return value;}

/** Capture before the asynchronous request; never rebuild this from a response target. */
export function createReviewBinding(state:State,draftId:string):ReviewBinding {
 const d=draft(state,draftId);
 return {projectId:state.projectId,draftId:d.id,runId:d.runId,chapterId:d.chapterId||'ch3',stateVersion:state.version,draftRevision:d.revision,textHash:hash(d.text),stagingHash:hash(JSON.stringify(d.staging)),chapterRevisions:Object.fromEntries(state.chapters.map(c=>[c.id,c.revision])),contextHash:hash(JSON.stringify(getContext(state))),textSnapshot:d.text,stagingSnapshot:copy(d.staging),contextSnapshot:copy(getContext(state)),memoryReviewEpoch:d.memoryReviewEpoch??0,...(isProseDraft(d)?{extractionAttempt:d.extraction?.attempt,extractionHash:hash(JSON.stringify(d.extraction)),extractionSnapshot:reviewExtractionSnapshot(d.extraction)}:{})};
}
/** Capture the exact saved intent alongside the existing candidate/context binding. */
export function createSemanticReviewRequest(state:State,draftId:string) {
 const d=draft(state,draftId),expected=createReviewBinding(state,draftId),sceneIntent=captureRequestSceneIntent(state,d,expected.contextSnapshot);
 return {expected,sceneIntent,input:{text:expected.textSnapshot,chapterId:expected.chapterId,context:copy(expected.contextSnapshot),sceneIntent:copy(sceneIntent)}};
}
function reviewBindingMatches(actual:ReviewBinding|null|undefined,expected:ReviewBinding|null|undefined) {
 if(!actual||!expected)return false;
 const fields:(keyof ReviewBinding)[]=['projectId','draftId','runId','chapterId','stateVersion','draftRevision','textHash','stagingHash','contextHash',...(Object.hasOwn(expected,'extractionAttempt')?['extractionAttempt','extractionHash'] as const:[])];
 if(fields.some(key=>!Object.hasOwn(actual,key)||actual[key]===undefined||actual[key]!==expected[key]))return false;
 const snapshots:(keyof ReviewBinding)[]=['textSnapshot','stagingSnapshot','contextSnapshot','memoryReviewEpoch',...(Object.hasOwn(expected,'extractionAttempt')?['extractionSnapshot'] as const:[])];
 if(snapshots.some(key=>!Object.hasOwn(actual,key)||JSON.stringify(actual[key])!==JSON.stringify(expected[key])))return false;
 if(Object.keys(actual).length!==Object.keys(expected).length)return false;
 const revisions=actual.chapterRevisions,wanted=expected.chapterRevisions;
 return Boolean(revisions&&typeof revisions==='object'&&!Array.isArray(revisions)&&Object.keys(revisions).length===Object.keys(wanted).length&&Object.entries(wanted).every(([id,revision])=>Object.hasOwn(revisions,id)&&revisions[id]===revision));
}
function currentSemanticReview(state:State,d:Draft) {
 const r=d.modelReview;
 let ledgerCurrent=false;try{ledgerCurrent=JSON.stringify(r?.factLedger??[])===JSON.stringify(buildFactLedger(state,d,r?.factChecks))&&JSON.stringify(r?.memoryLedger??[])===JSON.stringify(memoryAssessmentSnapshot(buildMemoryLedger(d,r?.memoryChecks)));}catch{return false;}
 return Boolean(r&&(!Object.hasOwn(r,'sceneIntent')||isRequestSceneIntentCurrent(state,d,r.sceneIntent,getContext(state)))&&ledgerCurrent&&d.projectId===state.projectId&&reviewBindingMatches(expandMemoryBinding(d,r.binding),createReviewBinding(state,d.id))&&r.stateVersion===state.version&&r.draftRevision===d.revision&&r.textHash===hash(d.text)&&r.chapterId===(d.chapterId||'ch3')&&r.stagingHash===hash(JSON.stringify(d.staging))&&state.chapters.every(c=>r.chapterRevisions?.[c.id]===c.revision&&d.chapterRevisions?.[c.id]===c.revision)&&!issuesFor(state,d).length);
}
/** Attach a model's advisory, never a source of authoritative Canon changes. */
/** External payloads are untrusted; the implementation retains its field-by-field runtime validation. */
export function attachSemanticReview(state:State,draftId:string,payload:unknown,expected:ReviewBinding,sceneIntent?:RequestSceneIntent) {
 const report=payload as Partial<SemanticReviewReport>|null|undefined;
 const original=draft(state,draftId);
 if(!['DRAFT','IN_REVIEW'].includes(original.status))fail('DRAFT_STATUS','只能审查待定草稿');
 if(sceneIntent!==undefined&&!isRequestSceneIntentCurrent(state,original,sceneIntent,getContext(state)))fail('STALE_SEMANTIC_REVIEW','已保存创作意图或目标已变化，请重新审阅');
 if(!reviewBindingMatches(expected,createReviewBinding(state,draftId))||original.baseVersion!==state.version)fail('STALE_SEMANTIC_REVIEW','模型审查结果与当前状态或草稿版本不一致');
 if(original.projectId!==state.projectId||state.chapters.some(c=>original.chapterRevisions?.[c.id]!==c.revision||c.syncStatus!=='CLEAN'))fail('STALE_SEMANTIC_REVIEW','模型审查使用的项目或源正文已变化');
 if(isProseDraft(original)&&!hasCurrentExtraction(state,draftId))fail('EXTRACTION_REQUIRED','当前正文尚未完成候选记忆提取');
 if(!report||typeof report.summary!=='string'||!Array.isArray(report.issues)||!Array.isArray(report.checks)||report.checks.some(x=>typeof x!=='string')||!(typeof report.provider==='string'&&report.provider.trim()||report.provider&&typeof report.provider==='object'&&typeof report.provider.id==='string'&&report.provider.id.trim()))fail('INVALID_SEMANTIC_REVIEW','模型审查报告格式不完整');
 for(const issue of report.issues){
  if(!issue||typeof issue!=='object'||Array.isArray(issue)||Object.keys(issue).some(k=>!['severity','explanation','sourceQuote'].includes(k))||!['error','warning'].includes(issue.severity)||typeof issue.explanation!=='string'||!issue.explanation.trim()||typeof issue.sourceQuote!=='string'||!issue.sourceQuote.trim()||!original.text.includes(issue.sourceQuote))fail('INVALID_SEMANTIC_REVIEW','每项审查问题必须使用合法级别、说明和当前草稿中的精确原文证据');
 }
 const factLedger=buildFactLedger(state,original,report.factChecks),memoryLedger=buildMemoryLedger(original,report.memoryChecks);
 if(original.memoryReviewSchema!==undefined&&!memoryCandidatesIntact(original))fail('INVALID_MEMORY_REVIEW','原始候选已变化，不能把被改写的主张当作已提取候选');
 const s=copy(state),d=draft(s,draftId);archiveMemoryReview(d,'semantic_review_replaced');d.factDecisions=[];
 d.modelReview={...(sceneIntent?{sceneIntent:copy(sceneIntent)}:{}),binding:compactMemoryBinding(d,createReviewBinding(s,draftId)),memoryChecks:copy(report.memoryChecks??[]),memoryLedger:memoryAssessmentSnapshot(memoryLedger),factChecks:copy(report.factChecks??[]),factLedger,summary:report.summary,issues:copy(report.issues),checks:copy(report.checks),provider:copy(report.provider),stateVersion:s.version,draftRevision:d.revision,textHash:hash(d.text),chapterId:d.chapterId||'ch3',stagingHash:hash(JSON.stringify(d.staging)),chapterRevisions:copy(d.chapterRevisions),semanticStatus:'model_reviewed_unverified',advisory:true,limitations:['模型审查是候选判断，并非独立真实性或全面语义一致性证明；作者仍需核对来源与知识获取路径']};
 return s;
}

/** Explicit decisions waive this review item only; never change Canon. */
export function getFactReviewGate(state:State,id:string) {
 const d=draft(state,id);if(!d.modelReview)return [];
 const historical=['ACCEPTED','REJECTED'].includes(d.status),current=currentSemanticReview(state,d);
 const ledger=historical?copy(d.modelReview.factLedger??[]):current?buildFactLedger(state,d,d.modelReview.factChecks):buildFactLedger(state,d,[]).map(item=>({...item,explanation:'审查绑定已过期，请对当前候选与设定重新审查',stale:true}));
 return ledger.map(item=>({...item,resolved:(historical||current)&&Boolean(d.factDecisions?.some(decision=>decision.factId===item.factId&&decision.recordVersion===item.recordVersion&&decision.reviewHash===hash(JSON.stringify(d.modelReview))&&reviewBindingMatches(decision.binding,historical?expandMemoryBinding(d,d.modelReview!.binding):createReviewBinding(state,id))&&decision.action==='accept_exception'&&typeof decision.reason==='string'&&decision.reason.trim()))}));
}
export function resolveFactReview(state:State,id:string,instruction:FactDecisionInstruction,expected:ReviewBinding) {
 const original=draft(state,id);
 if(!['DRAFT','IN_REVIEW'].includes(original.status))fail('DRAFT_STATUS','只能决定待定草稿');
 if(!currentSemanticReview(state,original)||!reviewBindingMatches(expected,createReviewBinding(state,id))||instruction?.reviewHash!==hash(JSON.stringify(original.modelReview)))fail('STALE_FACT_DECISION','决定对应的草稿、设定或审查已变化，请重新查看');
 const item=getFactReviewGate(state,id).find(x=>x.factId===instruction?.factId&&x.recordVersion===instruction?.recordVersion);
 if(!item?.blocking||instruction.action!=='accept_exception'||typeof instruction.reason!=='string'||!instruction.reason.trim()||instruction.reason.length>2000)fail('FACT_DECISION_REQUIRED','请针对指定设定明确确认例外并填写理由');
 const s=copy(state),d=draft(s,id);
 d.factDecisions=[...(d.factDecisions??[]).filter(x=>x.factId!==item.factId),{factId:item.factId,recordVersion:item.recordVersion,action:'accept_exception',reason:instruction.reason.trim(),binding:copy(expected),reviewHash:instruction.reviewHash,factSource:copy(item.factSource),sourceQuote:item.sourceQuote,assessment:item.status,authority:'explicit_author_decision'}];
 return s;
}

/** Revoke the previous review at request start, including when the new request fails. */
export function beginSemanticReview(state:State,id:string) {
 const s=copy(state),d=draft(s,id);
 if(!['DRAFT','IN_REVIEW'].includes(d.status))fail('DRAFT_STATUS','只能审查待定草稿');
 if(!currentStructuralReview(s,d))fail('REVIEW_REQUIRED','先完成当前正文的结构审查');
 archiveMemoryReview(d,'semantic_review_started');
 d.modelReview=null;d.factDecisions=[];
 return s;
}
function currentStructuralReview(state:State,d:Draft) {
 const r=d.review;
 return Boolean(r?.passed&&r.stateVersion===state.version&&r.revision===d.revision&&r.chapterId===(d.chapterId||'ch3')&&r.textHash===hash(d.text)&&r.textSnapshot===d.text&&r.stagingHash===hash(JSON.stringify(d.staging))&&JSON.stringify(r.stagingSnapshot)===JSON.stringify(d.staging)&&!issuesFor(state,d).length);
}
/** The provider sees the original complete claim, never an edited or selected subset. */
export function createMemoryReviewInput(state:State,id:string) {
 const d=draft(state,id);
 if(d.memoryReviewSchema!==undefined&&!memoryCandidatesIntact(d))fail('INVALID_MEMORY_REVIEW','候选记忆的原始主张或证据已变化');
 return buildMemoryLedger(d).map(({candidateId,label,sourceQuote})=>({candidateId,label,sourceQuote}));
}
function memoryReviewFor(state:State,d:Draft) {
 const semantic=currentSemanticReview(state,d);
 return {semantic,review:semantic?d.modelReview:d.review};
}
function memoryAuthorityMatches(d:Draft,authority:MemoryAuthority|undefined,review:MemoryReview|null|undefined,binding:ReviewBinding|null|undefined,candidate:MemoryCandidate,historical=false) {
 const actual=authority?expandMemoryBinding(d!,authority.binding):null;
 return Boolean(authority&&actual&&review&&(historical||authority.reviewHash===hash(JSON.stringify(review)))&&JSON.stringify(authority.reviewSnapshot)===JSON.stringify(memoryReviewSnapshot(review))&&reviewBindingMatches(actual,binding)&&JSON.stringify(actual.stagingSnapshot.find(item=>item.id===candidate.id))===JSON.stringify(candidate));
}
function isolatedAttemptCurrent(state:State,d:Draft,candidate:MemoryCandidate,attempt:MemorySupportAttempt|null|undefined,review:MemoryReview|null|undefined,binding:ReviewBinding|null|undefined,historical=false) {
 const authority=d.memoryAuthorities?.find(item=>item.id===attempt?.authorityId);
 return Boolean(attempt&&attempt.candidateId===candidate.id&&attempt.protocol===ISOLATED_MEMORY_PROTOCOL&&memoryAuthorityMatches(d,authority,review,binding,candidate,historical));
}
function isolatedResultValid(attempt:MemorySupportAttempt|null|undefined):attempt is MemorySupportAttempt & {result:MemorySupportResult} {
 return Boolean(attempt?.state==='complete'&&attempt.result?.assessmentOrigin===ISOLATED_MEMORY_PROTOCOL&&['supported','unsupported','unknown'].includes(attempt.result!.status)&&typeof attempt.result!.explanation==='string'&&attempt.result!.explanation.trim()&&JSON.stringify(attempt.result)===JSON.stringify(attempt.resultSnapshot));
}
const supportBindingFields=['memoryCandidateId','memorySupportAttemptId','memorySupportState','memorySupportResult','memorySelectionProtocol','memoryQuoteSnapshot'] as const;
function memoryDecisionBindingMatches(actual:MemoryDecisionBinding|null|undefined,expected:MemoryDecisionBinding|null|undefined) {
 if(!actual||!expected||supportBindingFields.some(key=>!Object.hasOwn(actual,key)||JSON.stringify(actual[key])!==JSON.stringify(expected[key])))return false;
 const left=copy(actual),right=copy(expected);for(const key of supportBindingFields){delete left[key];delete right[key];}
 return reviewBindingMatches(left,right);
}
export function getMemoryReviewGate(state:State,id:string) {
 const d=draft(state,id),historical=['ACCEPTED','REJECTED'].includes(d.status);
 const structural=currentStructuralReview(state,d),{semantic,review:activeReview}=memoryReviewFor(state,d),intact=memoryCandidatesIntact(d);
 const review=historical?(d.modelReview??d.review):activeReview;
 const binding=historical?expandMemoryBinding(d,review?.binding??d.memoryAuthorities?.find(a=>a.id===d.memoryDecisions?.[0]?.authorityId)?.binding):createReviewBinding(state,id);
 const reviewHash=review?hash(JSON.stringify(review)):null;
 const canDecide=!historical&&structural&&intact;
 const canSelect=canDecide&&(!needsSemanticReview(d)||semantic);
 let legacy:MemoryLedgerEntry[]=[];try{legacy=buildMemoryLedger(d,d.modelReview?.memoryChecks);}catch{}
 return (d.staging??[]).map(candidate=>{
  const record=d.memoryDecisions?.find(decision=>decision.candidateId===candidate.id);
  const quoteCard=deriveQuoteCard(d,candidate),historicalUnverified=historical&&record?.selectionProtocol!==MEMORY_SELECTION_PROTOCOL;
  const historicalLegacy=historical&&record&&!Object.hasOwn(record,'supportAttemptId');
  const head=memorySupportHead(d,candidate.id);
  const attempt=historical&&record?.supportAttemptId?d.memorySupport?.attempts.find(item=>item.id===record.supportAttemptId):head;
  const attemptCurrent=isolatedAttemptCurrent(state,d,candidate,attempt,review,binding,historical);
  const completed=attemptCurrent&&isolatedResultValid(attempt);
  const previous=legacy.find(item=>item.candidateId===candidate.id);
  const legacyAssessment=previous?.assessmentOrigin==='model'?{status:previous.status,explanation:previous.explanation,assessmentOrigin:'legacy_combined_unverified',current:historical||semantic}:null;
  // Preserve recorded historical advice when no completed audit exists. UI copy
  // changes must not erase an accepted author's old decision or reason.
  const historicalRecordedAdvice=historical&&record&&!completed;
  const status=historicalRecordedAdvice?(record.assessment??previous?.status??'unknown'):completed?attempt.result.status:'unknown';
  const explanation=historicalRecordedAdvice?(record.explanation??previous?.explanation??'历史混合审查，未经本条引文单独核验'):completed?attempt.result.explanation:attemptCurrent&&attempt?.state==='pending'?'正在仅用本条标签和本条引文单独核验':attemptCurrent&&(['failed','cancelled'] as readonly unknown[]).includes(attempt?.state)?'本次单条模型建议未完成；旧结果不会恢复，模型结果不能授权保留转述':'尚无当前版本的单条模型建议；原文摘录不需要该建议，转述始终需要作者知情确认';
  const auditState:MemorySupportState=attempt?(attemptCurrent?attempt.state:'stale'):(d.memorySupport?.attempts.some(item=>item.candidateId===candidate.id)?'stale':'not_started');
  const supportAttemptId=attempt?.id??null;
  const supportResult=completed?copy(attempt.result):null;
  const decisionBinding:MemoryDecisionBinding|null=binding?{...copy(binding),memoryCandidateId:candidate.id,memorySupportAttemptId:supportAttemptId,memorySupportState:auditState,memorySupportResult:supportResult,memorySelectionProtocol:MEMORY_SELECTION_PROTOCOL,memoryQuoteSnapshot:compactQuoteCard(quoteCard)}:null;
  const authority=d.memoryAuthorities?.find(a=>a.id===record?.authorityId);
  const supportDecisionMatches=historicalLegacy||Boolean(record&&record.supportAttemptId===supportAttemptId&&record.supportState===auditState&&(record.supportResultHash??null)===(supportResult?hash(JSON.stringify(supportResult)):null));
  const selectionValid=historicalUnverified?(['keep','reject','override_keep'] as readonly unknown[]).includes(record?.action):memorySelectionValid(d,record,candidate,binding);
  const decisionValid=Boolean(record&&(historical||canDecide)&&record.authority==='explicit_author_decision'&&(historical||record.reviewHash===reviewHash)&&memoryAuthorityMatches(d,authority,review,binding,candidate,historical)&&d.memoryDecisionHistory?.some(history=>JSON.stringify(history)===JSON.stringify(record))&&supportDecisionMatches&&record.assessment===status&&record.explanation===explanation&&selectionValid&&(record.action==='reject'||historical||canSelect));
  return {candidateId:candidate.id,label:candidate.label,sourceQuote:candidate.sourceQuote,candidateSnapshot:copy(candidate),quoteCard,status:intact?status:'unknown',explanation:intact?explanation:'原始候选快照与当前候选不一致，请重新提取',assessmentOrigin:!intact?'invalid':historicalLegacy?'historic_combined_unverified':completed?ISOLATED_MEMORY_PROTOCOL:'not_audited',legacyAssessment,auditState,isolatedAssessmentId:completed?attempt.id:null,decision:decisionValid?copy(record):null,blocking:!decisionValid,canKeep:false,canOverride:false,canKeepQuote:canSelect&&Boolean(quoteCard),canAttest:canSelect,canAudit:canSelect,canDecide,resolved:decisionValid,historical,historicalUnverified,stale:Boolean(record&&!decisionValid),reviewHash,binding:decisionBinding};

 });
}
/** Author decisions are separate audit records; candidate claim/evidence never change. */
export function decideMemoryCandidate(state:State,id:string,instruction:MemoryDecisionInstruction,expected:MemoryDecisionBinding) {
 const original=draft(state,id);
 if(!['DRAFT','IN_REVIEW'].includes(original.status))fail('DRAFT_STATUS','只能决定待定草稿');
 if(!plainObject(instruction)||Object.keys(instruction).some(k=>!['candidateId','action','reason','reviewHash','attestation'].includes(k)))fail('MEMORY_DECISION_REQUIRED','候选记忆决定格式无效');
 const item=getMemoryReviewGate(state,id).find(row=>row.candidateId===instruction.candidateId);
 if(!item?.canDecide||!memoryDecisionBindingMatches(expected,item.binding)||instruction.reviewHash!==item.reviewHash)fail('STALE_MEMORY_DECISION','候选、提取或审查已变化，请重新查看后决定');
 if(!['keep_quote','reject','attest_keep'].includes(instruction.action)||instruction.action==='keep_quote'&&!item.canKeepQuote||instruction.action==='attest_keep'&&(!item.canAttest||typeof instruction.reason!=='string'||!instruction.reason.trim()||!validMemoryAttestation(instruction.attestation))||instruction.action!=='attest_keep'&&Object.hasOwn(instruction,'attestation')||instruction.reason!==undefined&&(typeof instruction.reason!=='string'||instruction.reason.length>2000))fail('MEMORY_DECISION_REQUIRED','原文摘录仅证明文字存在；未验证转述必须由作者明确知情确认并填写理由，模型判断不能授权');
 const s=copy(state),d=draft(s,id),review=currentSemanticReview(s,d)?d.modelReview:d.review;
 const authority=registerMemoryAuthority(d,createReviewBinding(s,id),review!,item.reviewHash!);
 const decision:MemoryDecision={selectionProtocol:MEMORY_SELECTION_PROTOCOL,...(instruction.action==='keep_quote'?{quoteSnapshot:compactQuoteCard(item.quoteCard)}:instruction.action==='attest_keep'?{attestation:copy(instruction.attestation)}:{}),decisionId:`${d.id}-memory-decision-${d.memoryDecisionHistory!.length+1}`,candidateId:item.candidateId,action:instruction.action,reason:instruction.reason?.trim()??'',authorityId:authority.id,reviewHash:item.reviewHash!,supportAttemptId:item.binding!.memorySupportAttemptId,supportState:item.binding!.memorySupportState,supportResultHash:item.binding!.memorySupportResult?hash(JSON.stringify(item.binding!.memorySupportResult)):null,assessment:item.status,explanation:item.explanation,authority:'explicit_author_decision'};
 d.memoryDecisions=[...d.memoryDecisions!.filter(entry=>entry.candidateId!==item.candidateId),decision];
 d.memoryDecisionHistory!.push(copy(decision));
 return s;
}

/** An explicit author action starts exactly one candidate's isolated support request. */
export function beginMemorySupportAssessment(state:State,id:string,candidateId:string) {
 const original=draft(state,id);
 if(!['DRAFT','IN_REVIEW'].includes(original.status))fail('DRAFT_STATUS','只能核验待定草稿的候选记忆');
 const row=getMemoryReviewGate(state,id).find(item=>item.candidateId===candidateId);
 if(!row?.canAudit)fail('MEMORY_SUPPORT_REQUIRED','请先完成当前正文的提取与审查，再核验指定候选');
 const s=copy(state),d=draft(s,id);initializeMemorySupport(d);
 const previous=memorySupportHead(d,candidateId);
 if(previous?.state==='pending'){previous.state='cancelled';previous.outcomeReason='superseded';}
 const invalidated=d.memoryDecisions!.filter(item=>item.candidateId===candidateId);
 d.memoryDecisions=d.memoryDecisions!.filter(item=>item.candidateId!==candidateId);
 const review=memoryReviewFor(s,d).review,authority=registerMemoryAuthority(d,createReviewBinding(s,id),review!,row.reviewHash!);
 d.memorySupport.sequence++;
 const attempt:MemorySupportAttempt={id:`${d.id}-support-${d.memorySupport.sequence}`,sequence:d.memorySupport.sequence,candidateId,authorityId:authority.id,protocol:ISOLATED_MEMORY_PROTOCOL,state:'pending',supersedesAttemptId:previous?.id??null,invalidatedDecisionIds:invalidated.map(item=>item.decisionId)};
 d.memorySupport.attempts.push(attempt);
 d.memorySupport.heads=[...d.memorySupport.heads.filter(item=>item.candidateId!==candidateId),{candidateId,attemptId:attempt.id}];
 return s;
}
export function createMemorySupportBinding(state:State,id:string,candidateId:string):MemorySupportBinding {
 const d=draft(state,id),candidate=d.staging.find(item=>item.id===candidateId),attempt=memorySupportHead(d,candidateId),{semantic,review}=memoryReviewFor(state,d),binding=createReviewBinding(state,id);
 if(!['DRAFT','IN_REVIEW'].includes(d.status)||!candidate||!currentStructuralReview(state,d)||!memoryCandidatesIntact(d)||(needsSemanticReview(d)&&!semantic)||attempt?.state!=='pending'||!isolatedAttemptCurrent(state,d,candidate,attempt,review,binding))fail('STALE_MEMORY_SUPPORT','单条引文核验请求与当前候选、提取或审查不一致');
 return {candidateId,attemptId:attempt.id,reviewAuthorityId:attempt.authorityId,reviewBinding:binding};
}
/** This is the entire network input: never send draft/context/siblings or local IDs. */
export function createMemorySupportInput(state:State,id:string,candidateId:string) {
 createMemorySupportBinding(state,id,candidateId);
 const candidate=draft(state,id).staging.find(item=>item.id===candidateId)!;
 return {label:candidate.label,sourceQuote:candidate.sourceQuote};
}
function pendingMemorySupportMatches(state:State,id:string,candidateId:string,expected:MemorySupportBinding) {
 try{const current=createMemorySupportBinding(state,id,candidateId);return exactKeys(expected,['candidateId','attemptId','reviewAuthorityId','reviewBinding'])&&expected.candidateId===current.candidateId&&expected.attemptId===current.attemptId&&expected.reviewAuthorityId===current.reviewAuthorityId&&reviewBindingMatches(expected.reviewBinding,current.reviewBinding);}catch{return false;}
}
/** External payloads are untrusted; the implementation retains its field-by-field runtime validation. */
export function attachMemorySupportAssessment(state:State,id:string,candidateId:string,payload:unknown,expected:MemorySupportBinding) {
 const report=payload as Partial<Omit<MemorySupportResult,'assessmentOrigin'>>|null|undefined;
 if(!pendingMemorySupportMatches(state,id,candidateId,expected))fail('STALE_MEMORY_SUPPORT','单条引文核验响应已过期或不属于当前请求');
 if(!exactKeys(report,['status','explanation','provider'])||!(['supported','unsupported','unknown'] as readonly unknown[]).includes(report.status)||typeof report.explanation!=='string'||!report.explanation.trim()||report.explanation.length>4000||!validProvider(report.provider))fail('INVALID_MEMORY_SUPPORT','单条引文核验只接受判断、说明和服务来源');
 const s=copy(state),d=draft(s,id),attempt=memorySupportHead(d,candidateId)!;
 attempt.state='complete';attempt.result={status:report.status!,explanation:report.explanation,provider:copy(report.provider),assessmentOrigin:ISOLATED_MEMORY_PROTOCOL};
 attempt.resultSnapshot=copy(attempt.result);
 d.memoryDecisions=d.memoryDecisions!.filter(item=>item.candidateId!==candidateId);
 return s;
}
export function markMemorySupportFailure(state:State,id:string,candidateId:string,expected:MemorySupportBinding,status:'failed'|'cancelled'='failed') {
 if(!['failed','cancelled'].includes(status))fail('INVALID_MEMORY_SUPPORT_STATUS','单条引文核验结束状态无效');
 if(!pendingMemorySupportMatches(state,id,candidateId,expected))return copy(state);
 const s=copy(state),d=draft(s,id),attempt=memorySupportHead(d,candidateId)!;
 attempt.state=status;attempt.outcomeReason=status;
 d.memoryDecisions=d.memoryDecisions!.filter(item=>item.candidateId!==candidateId);
 return s;
}

export function validateDraftReviewSceneIntents(draft:Draft) {
    // Optional provenance stays optional for legacy history. Validate saved shape and
    // original source identity, never compare archived goals with today's outline.
    for (const entry of [
      ...(draft.modelReview ? [{report:draft.modelReview,binding:expandMemoryBinding(draft,draft.modelReview.binding)}] : []),
      ...(draft.memoryAuthorities || []).map(a=>({report:a.reviewSnapshot,binding:expandMemoryBinding(draft,a.binding)})),
      ...(draft.memoryArchives || []).flatMap(a=>a.legacyModelReview?[{report:a.legacyModelReview,binding:expandMemoryBinding(draft,a.legacyModelReview.binding)}]:[]),
    ]) {
      if(!('sceneIntent' in entry.report))continue;
      try {
        const intent=entry.report.sceneIntent,b=entry.binding;
        validateSceneIntentContext(intent,b?.contextSnapshot,b?.chapterId);
        if(!b||intent.projectId!==b.projectId||intent.draftId!==b.draftId||intent.runId!==b.runId||intent.projectId!==draft.projectId||intent.draftId!==draft.id||intent.runId!==draft.runId||intent.draftRevision!==b.draftRevision||intent.stateVersion!==b.stateVersion)fail('INVALID_REQUEST_SCENE_INTENT','审阅创作意图来源身份无效');
      } catch {fail('INVALID_REQUEST_SCENE_INTENT','审阅创作意图来源记录无效');}
    }
 return true;
}
