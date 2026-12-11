import test from 'node:test';
import assert from 'node:assert/strict';
import {appendAuthorChapter,createProjectFromConfig,createInitialState,getContext,MAX_OUTLINED_CHAPTERS} from '../src/domain/engine.js';
import {createDeterministicProvider,createProjectConfig} from '../src/authoring/index.js';
import {parseBackup} from '../src/storage.js';

const fixture = () => {
  const state=createProjectFromConfig(createProjectConfig({title:'退潮',idea:'守灯人要找到信的来处',projectId:'author-continuation'}));
  state.chapters.forEach(ch=>{ch.status='ACCEPTED';});
  return state;
};
const plan={title:'空柜之后',goal:'从档案室借登记簿'};
const providerFor=next=>({
  ...next.config, outline:next.config.outline.map((entry,i)=>({...entry,id:next.chapters[i].id})),
});

test('append leaves the original story, prose and Canon untouched',()=>{
  const original=fixture(), snapshot=structuredClone(original);
  const next=appendAuthorChapter(original,plan);
  assert.deepEqual(original,snapshot);
  assert.deepEqual(next.chapters.slice(0,3),original.chapters);
  assert.deepEqual(next.config.outline.slice(0,3),original.config.outline);
  for(const key of ['facts','events','commits','plans'])assert.deepEqual(next[key],original[key]);
  assert.deepEqual(next.config.contract,original.config.contract);
  assert.equal(next.version,original.version+1);
  assert.deepEqual(next.config.outline.at(-1),{...plan,id:'ch4',number:4,status:'planned',provenance:'author-append'});
  assert.equal(next.chapters.at(-1).status,'PLANNED');
  assert.equal(next.chapters.at(-1).title,'第4章 空柜之后');
  assert.match(next.chapters.at(-1).revisions[0].text,/创作规划/);
  assert.equal(parseBackup(JSON.stringify({format:1,serial:1,state:next,editing:{},patch:null})).state.chapters.at(-1).id,'ch4');
});

test('append refuses unfinished, pending, ambiguous or out-of-envelope requests',()=>{
  const state=fixture();
  assert.throws(()=>appendAuthorChapter(createInitialState(),plan),{code:'PROJECT_MODE'});
  assert.throws(()=>appendAuthorChapter(state,{...plan,goal:'   '}),{code:'CHAPTER_PLAN'});
  assert.throws(()=>appendAuthorChapter({...state,pendingPatches:[{}]},plan),{code:'PENDING_DRAFT'});
  const broken=structuredClone(state);
  broken.chapters.at(-1).syncStatus='PENDING';
  assert.throws(()=>appendAuthorChapter(broken,plan),{code:'PREVIOUS_CHAPTER'});
  broken.chapters.at(-1).syncStatus='CLEAN';
  broken.config.outline.push({title:'旧计划'});
  assert.throws(()=>appendAuthorChapter(broken,plan),{code:'CHAPTER_PLAN_EXISTS'});
  assert.throws(()=>appendAuthorChapter({...state,chapters:Array(MAX_OUTLINED_CHAPTERS).fill(state.chapters[0])},plan),{code:'CHAPTER_LIMIT'});
});

test('extend a sparse legacy outline without renumbering old chapters or conflicting IDs',()=>{
  const previous=fixture();
  previous.config.outline.length=1;
  previous.chapters[2].id='ch4';
  const next=appendAuthorChapter(previous,plan);
  assert.deepEqual(next.chapters.slice(0,3),previous.chapters);
  assert.equal(next.chapters.at(-1).id,'ch5');
  assert.equal(next.config.outline[0].id,previous.config.outline[0].id);
  assert.deepEqual(next.config.outline.slice(1).map(item=>item.id),['ch2','ch4','ch5']);
});

test('extended offline template requires the target outline and an accepted prior source',async()=>{
  const previous=fixture(),next=appendAuthorChapter(previous,plan);
  const provider=createDeterministicProvider(),project=providerFor(next),context=getContext(next);
  const input={project,chapterIndex:3,context};
  const result=await provider.generateChapter(input);
  assert.equal(result.chapterId,'ch4');
  assert.equal(result.provider.isLive,false);
  assert.deepEqual(result.staging,[]);
  assert.deepEqual(result.contextUsed.sourceIds,['ch3']);
  assert.match(result.text,/从档案室借登记簿/);
  assert.doesNotMatch(result.text,/undefined|终于明白，继续追问/);
  await assert.rejects(provider.generateChapter({...input,context:{sources:[]}}),/接受前一章/);
  await assert.rejects(provider.generateChapter({...input,project:{...project,outline:project.outline.slice(0,3)}}),/标题与目标/);
  await assert.rejects(provider.generateChapter({...input,context:{...context,sources:context.sources.map((source,i)=>i===2?{...source,role:'unaccepted_manuscript'}:source)}}),/接受前一章/);
});
