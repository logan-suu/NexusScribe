import {test, expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const title = '海风里的灯';
const draft = '天色未亮，守灯人把旧钥匙藏进空茶罐。';
const source = 'http://127.0.0.1:4173';
const destination = 'http://127.0.0.1:4174';

async function createStory(page) {
  await page.getByRole('button', {name:'新建故事'}).click();
  await page.getByLabel(/你的故事灵感/).fill('守灯人收到一封没有寄件人的信。');
  await page.getByLabel(/给故事起个名字/).fill(title);
  await page.getByRole('button', {name:'聊聊这个故事'}).click();
  await expect(page.getByText('第 1 / 2 问 · 可以留空')).toBeFocused();
  await expect(page.getByLabel(/谁来经历/)).toHaveCount(0);
  const tone = page.getByRole('button', {name:'温暖又怅然'});
  await tone.click();
  await page.getByRole('button', {name:'下一问'}).click();
  await expect(page.getByText('第 2 / 2 问 · 可以留空')).toBeFocused();
  await expect(tone).toHaveCount(0);
  await page.getByRole('button', {name:'上一问'}).click();
  await expect(tone).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button', {name:'下一问'}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.getByRole('button', {name:'查看故事约定'}).click();
  const proposalTone = page.locator('label').filter({has:page.getByLabel('情绪方向')});
  await expect(proposalTone).toContainText('你的设定');
  await expect(page.getByLabel('情绪方向')).toHaveValue('温暖又怅然');
  await page.getByRole('button', {name:'确认约定，开始创作'}).click();
}

test('compiled app recovers pending manuscript text from an exported backup on a fresh origin', async ({page, context}) => {
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if ([source, destination].includes(url.origin)) return route.continue();
    external.push(url.origin);
    return route.abort();
  });

  await page.goto('/');
  const status = await page.evaluate(async () => {
    const response = await fetch('/api/status');
    if (!response.ok) throw new Error('Compiled gateway status unavailable');
    return response.json();
  });
  expect(status.liveEnabled).toBe(false);
  await createStory(page);

  const editor = page.getByLabel('章节正文');
  await editor.fill(draft);
  await page.reload();
  await expect(editor).toHaveValue(draft);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', {name:'导出项目备份'}).click();
  const download = await downloading;
  const raw = await readFile(await download.path());
  const backup = JSON.parse(raw.toString('utf8'));
  expect(backup.state.title).toBe(title);
  expect(Object.values(backup.editing)).toContain(draft);

  await page.goto(destination);
  await expect(page).toHaveTitle('NexusScribe · 雾港来信');
  await expect(editor).not.toHaveValue(draft);

  const upload = buffer => page.getByLabel('导入备份', {exact:true}).setInputFiles({
    name:'fictional-recovery.json',mimeType:'application/json',buffer,
  });
  await upload(Buffer.from('{"format":99}'));
  await expect(page.getByRole('alert')).toContainText('不兼容');
  await page.getByRole('button', {name:'关闭导入错误'}).click();
  await upload(raw);
  await expect(page.getByRole('dialog', {name:'备份导入预览'})).toBeVisible();
  await page.getByRole('button', {name:'确认作为新项目导入'}).click();
  await expect(editor).toHaveValue(draft);
  await page.reload();
  await expect(editor).toHaveValue(draft);

  await page.goto(source);
  await expect(editor).toHaveValue(draft);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('compiled app preserves accepted author text and uses it for the next chapter after cross-origin restore', async ({page, context}) => {
  const key = 'nexusscribe.demo.v1';
  const manuscript = '她把信放回窗台。\n\n整个夜晚，她都没有拆开信封。';
  const next = '次日清晨，守灯人带着未拆的信走到码头。';
  const errors = [];
  const unexpected = [];
  const calls = [];
  const state = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).state, key);
  const click = name => page.getByRole('button', {name,exact:true}).click();
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if ([source,destination].includes(url.origin) && !url.pathname.startsWith('/api/')) return route.continue();
    unexpected.push(url.href);
    return route.abort();
  });

  await page.goto('/');
  await createStory(page);
  const editor = page.getByLabel('章节正文');
  await editor.fill(manuscript);
  await click('作者分类保存 · 不调用模型');
  await click('仅局部表达，不更新设定');
  await click('确认并提交状态');
  await click('准备手写稿 · 不提取记忆');
  await click('审查候选稿');
  await click('接受此版本');
  await click('确认接受正文与所选记忆');
  const accepted = await state();
  expect(accepted.chapters[0]).toMatchObject({status:'ACCEPTED',text:manuscript});
  expect(accepted.events).toEqual([]);
  await page.reload();
  await expect(editor).toHaveValue(manuscript);

  const [download] = await Promise.all([page.waitForEvent('download'), click('导出项目备份')]);
  const raw = await readFile(await download.path());
  expect(JSON.parse(raw.toString('utf8')).state).toEqual(accepted);
  await page.goto(destination);
  await expect(editor).not.toHaveValue(manuscript);
  await page.getByLabel('导入备份', {exact:true}).setInputFiles({name:'fictional-accepted.json',mimeType:'application/json',buffer:raw});
  await expect(page.getByRole('dialog', {name:'备份导入预览'})).toBeVisible();
  await click('确认作为新项目导入');
  await expect(editor).toHaveValue(manuscript);
  await page.reload();
  await expect(editor).toHaveValue(manuscript);
  const imported = await state();
  expect(imported.projectId).not.toBe(accepted.projectId);
  expect(imported.importOrigin.original.state).toEqual(accepted);
  expect(imported.chapters[0].revisions).toEqual(accepted.chapters[0].revisions);

  await page.route(destination + '/api/status', route => route.fulfill({json:{configured:true,liveEnabled:true,model:'fictional',callsUsed:0,maxCalls:1}}));
  await page.route(destination + '/api/agent', route => {
    const call = route.request().postDataJSON();
    calls.push(call);
    return route.fulfill({json:{output:{text:next,chapterId:'ch2',provider:{id:'compiled-recovery-mock',isLive:true}}}});
  });
  await click('模型运行方式');
  await click('检查服务连接');
  await click('使用真实模型');
  await page.getByRole('navigation', {name:'章节'}).getByRole('button').nth(1).click();
  await click('生成当前章');
  await expect(page.locator('article.draft .draft-prose')).toHaveText(next);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({action:'generateProse',input:{chapterIndex:1,context:{events:[]}}});
  expect(calls[0].input.context.sources).toContainEqual(expect.objectContaining({chapterId:'ch1',text:manuscript,role:'accepted_manuscript'}));
  expect(errors).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('compiled recovery retains explicitly committed canon but does not promote an unconfirmed patch', async ({page, context}) => {
  const approved = '守灯人从未打开过蓝色信封。';
  const unapproved = '这把钥匙属于码头管理员。';
  const next = '清晨，她把蓝色信封放回抽屉。';
  const key = 'nexusscribe.demo.v1';
  const workspace = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const click = name => page.getByRole('button', {name, exact:true}).click();
  const unexpected = [], requests = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if ([source,destination].includes(url.origin) && !url.pathname.startsWith('/api/')) return route.continue();
    unexpected.push(url.href);
    return route.abort();
  });
  const stageFact = async fact => {
    await click('作者分类保存 · 不调用模型');
    await page.getByLabel(/确认的设定/).fill(fact);
    await click('按这条设定准备补丁');
  };

  await page.goto('/');
  await createStory(page);
  // Chapter 2 generation requires an accepted Chapter 1.
  await page.getByLabel('章节正文').fill('守灯人来到码头。');
  await click('作者分类保存 · 不调用模型');
  await click('仅局部表达，不更新设定');
  await click('确认并提交状态');
  await click('准备手写稿 · 不提取记忆');
  await click('审查候选稿');
  await click('接受此版本');
  await click('确认接受正文与所选记忆');
  expect((await workspace()).state.chapters[0].status).toBe('ACCEPTED');
  await page.getByRole('navigation', {name:'章节'}).getByRole('button').nth(1).click();
  await page.getByLabel('章节正文').fill(approved + '\n' + unapproved);
  await stageFact(approved);
  expect((await workspace()).state.facts).toEqual([]);
  await click('确认并提交状态');
  const original = (await workspace()).state;
  expect(original.facts.map(fact => fact.label)).toEqual([approved]);

  await stageFact(unapproved);
  const beforeExport = await workspace();
  expect(JSON.stringify(beforeExport.patch)).toContain(unapproved);
  expect(beforeExport.state.facts.map(fact => fact.label)).toEqual([approved]);
  const [download] = await Promise.all([page.waitForEvent('download'), click('导出项目备份')]);
  const raw = await readFile(await download.path());
  const backup = JSON.parse(raw.toString('utf8'));
  expect(backup.patch).toEqual(beforeExport.patch);
  expect(backup.state.facts).toEqual(original.facts);

  await page.goto(destination);
  await page.getByLabel('导入备份', {exact:true}).setInputFiles({name:'fictional-canon.json',mimeType:'application/json',buffer:raw});
  await expect(page.getByRole('dialog', {name:'备份导入预览'})).toBeVisible();
  await click('确认作为新项目导入');
  await page.reload();
  const imported = await workspace();
  expect(imported.state.projectId).not.toBe(original.projectId);
  expect(imported.state.importOrigin.original.patch).toEqual(backup.patch);
  expect(imported.patch).toBeNull();
  expect(imported.state.pendingPatches).toEqual([]);
  expect(imported.state.facts.map(fact => fact.label)).toEqual([approved]);

  await page.route(destination + '/api/status', route => route.fulfill({json:{configured:true,liveEnabled:true,model:'fictional',callsUsed:0,maxCalls:1}}));
  await page.route(destination + '/api/agent', route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{output:{text:next,chapterId:'ch2',provider:{id:'compiled-recovery-mock',isLive:true}}}});
  });
  await click('模型运行方式');
  await click('检查服务连接');
  await click('使用真实模型');
  await page.getByRole('navigation',{name:'章节'}).getByRole('button').nth(1).click();
  await click('生成当前章');
  await expect(page.locator('article.draft .draft-prose')).toHaveText(next);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({action:'generateProse',input:{chapterIndex:1,context:{facts:imported.state.facts,events:[]}}});
  expect(JSON.stringify(requests[0].input.context.facts)).not.toContain(unapproved);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test('compiled app exports a near-limit workspace without whitespace breaking import preview', async ({page,context}) => {
  const key='nexusscribe.demo.v1', limit=2*1024*1024;
  const blocked=[];
  await context.route('**/*', route => {
    const url=new URL(route.request().url());
    if ([source,destination].includes(url.origin) && !url.pathname.startsWith('/api/')) return route.continue();
    blocked.push(url.href);
    return route.abort();
  });
  await page.goto('/');
  await createStory(page);
  const saved=await page.evaluate(([key,limit])=>{
    const workspace=JSON.parse(localStorage.getItem(key));
    const original=JSON.stringify(workspace);
    const count=Math.floor((limit-new TextEncoder().encode(original).length-256)/3);
    workspace.editing.ch1='潮'.repeat(count);
    const compact=JSON.stringify(workspace);
    localStorage.setItem(key,compact);
    return {count,prettyBytes:new TextEncoder().encode(JSON.stringify(workspace,null,2)).length};
  },[key,limit]);
  expect(saved.prettyBytes).toBeGreaterThan(limit);
  await page.reload();
  const editor=page.getByLabel('章节正文');
  expect((await editor.inputValue()).length).toBe(saved.count);
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'导出项目备份',exact:true}).click(),
  ]);
  const raw=await readFile(await download.path());
  expect(raw.length).toBeLessThanOrEqual(limit);
  expect(JSON.parse(raw).editing.ch1.length).toBe(saved.count);

  await page.goto(destination);
  await page.getByLabel('导入备份',{exact:true}).setInputFiles({name:'large-fictional.json',mimeType:'application/json',buffer:raw});
  await expect(page.getByRole('dialog',{name:'备份导入预览'})).toContainText(title);
  // A valid file can still be too large after attaching provenance. This test
  // checks the file boundary, not a successful import at this workspace size.
  await page.getByRole('button',{name:'取消导入'}).click();
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBeNull();
  expect(blocked).toEqual([]);
});

test('author appends a fourth chapter, keeps accepted sources, and restores the finished story offline', async ({page,context}) => {
  test.setTimeout(75000);
  const key='nexusscribe.demo.v1';
  const blocked=[], errors=[];
  const prior=['她把灯放到窗边。','第二天，她发现柜门上多了一条划痕。','她把蓝封面登记簿留在第三格抽屉里。'];
  const goal='到档案室核对另一份值班表';
  const chapterTitle='抽屉里的回声';
  const current=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const chapter=n=>page.getByRole('navigation',{name:'章节'}).getByRole('button').nth(n-1);
  const editor=page.getByLabel('章节正文');
  const append=page.getByRole('button',{name:'添加下一章',exact:true});
  page.on('pageerror', error=>errors.push(error.message));
  await context.route('**/*', route=>{
    const url=new URL(route.request().url());
    if([source,destination].includes(url.origin)&&!url.pathname.startsWith('/api/'))return route.continue();
    blocked.push(url.href);
    return route.abort();
  });

  await page.goto('/');
  await createStory(page);
  await expect(append).toBeDisabled();
  for(const [index,body] of prior.entries()){
    await chapter(index+1).click();
    await editor.fill(body);
    await click('作者分类保存 · 不调用模型');
    await click('仅局部表达，不更新设定');
    await click('确认并提交状态');
    await click('准备手写稿 · 不提取记忆');
    await click('审查候选稿');
    await click('接受此版本');
    await click('确认接受正文与所选记忆');
  }

  const accepted=(await current());
  expect(accepted.state.chapters.map(c=>c.status)).toEqual(['ACCEPTED','ACCEPTED','ACCEPTED']);
  await append.click();
  const dialog=page.getByRole('dialog',{name:'添加章节'});
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('新章节标题').fill(chapterTitle);
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  expect(await current()).toEqual(accepted);

  await append.click();
  await dialog.getByLabel('新章节标题').fill(chapterTitle);
  await dialog.getByLabel('新章节目标').fill(goal);
  await dialog.getByRole('button',{name:'保存新章节'}).click();
  await expect(page.getByRole('heading',{name:'第4章 '+chapterTitle,exact:true})).toBeVisible();
  await expect(page.getByLabel('章节目标 · goal')).toHaveText(goal);
  const added=await current();
  expect(added.serial).toBe(accepted.serial+1);
  expect(added.state.chapters.slice(0,3)).toEqual(accepted.state.chapters);
  expect(added.state.config.contract).toEqual(accepted.state.config.contract);
  expect(added.state.events).toEqual(accepted.state.events);
  expect(added.state.commits).toEqual(accepted.state.commits);

  await chapter(3).click();
  await editor.fill('这是一条尚未接受的临时改写。');
  await chapter(4).click();
  await click('生成当前章');
  await expect(page.getByRole('status').filter({hasText:'请先保存并分析'})).toBeVisible();
  expect((await current()).state.drafts).toEqual(added.state.drafts);
  await chapter(3).click();
  await editor.fill(prior[2]);
  await chapter(4).click();
  await click('生成当前章');
  const candidatePane=page.locator('article.draft .draft-prose');
  await expect(candidatePane).toContainText(goal);
  const candidate=(await current()).state.drafts.at(-1);
  expect(candidate).toMatchObject({chapterId:'ch4',status:'DRAFT',provider:'deterministic-template'});
  expect(candidate.context.sources[2]).toMatchObject({chapterId:'ch3',role:'accepted_manuscript',text:prior[2]});
  expect(candidate.generationIntent).toMatchObject({chapterIndex:3,goal:{status:'present',value:goal}});
  expect((await current()).state.chapters[3].status).toBe('PLANNED');
  await click('审查候选稿');
  await click('接受此版本');
  await click('确认接受正文与所选记忆');
  const finished=(await current()).state;
  expect(finished.chapters[3]).toMatchObject({status:'ACCEPTED',text:candidate.text});
  expect(finished.chapters.slice(0,3)).toEqual(accepted.state.chapters);
  expect(finished.events).toEqual([]);

  await page.reload();
  await expect(editor).toHaveValue(candidate.text);
  const [download]=await Promise.all([page.waitForEvent('download'),click('导出项目备份')]);
  const raw=await readFile(await download.path());
  await page.goto(destination);
  await page.getByLabel('导入备份',{exact:true}).setInputFiles({name:'four-chapters.json',mimeType:'application/json',buffer:raw});
  await expect(page.getByRole('dialog',{name:'备份导入预览'})).toContainText('4 章');
  await click('确认作为新项目导入');
  await page.reload();
  await chapter(4).click();
  await expect(editor).toHaveValue(candidate.text);
  const restored=(await current()).state;
  expect(restored.chapters).toEqual(finished.chapters);
  expect(restored.projectId).not.toBe(finished.projectId);
  expect(restored.config.outline[3].goal).toBe(goal);
  expect(blocked).toEqual([]);
  expect(errors).toEqual([]);
});

test('compiled app generates, reviews and accepts Chapter 30 with bounded requests and full local sources', async ({page, context}) => {
  const key = 'nexusscribe.demo.v1';
  const generated = '她把船牌交回值班室。\n\n守灯人关上门，等天亮。';
  const oldest = '第一章的原始记录。' + '潮'.repeat(1590);
  const requests = [], violations = [];
  const click = name => page.getByRole('button',{name,exact:true}).click();
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== source) {violations.push(url.origin);return route.abort();}
    if (url.pathname === '/api/status') return route.fulfill({json:{configured:true,model:'fictional'}});
    if (url.pathname !== '/api/agent') return route.continue();
    const call = route.request().postDataJSON();
    requests.push({call,bytes:Buffer.byteLength(route.request().postData())});
    if (call.action==='generateProse') return route.fulfill({json:{output:{chapterId:'ch30',text:generated,provider:{id:'offline-fixture',isLive:true}}}});
    if (call.action==='extractMemory') return route.fulfill({json:{output:{staging:[],reviewNotes:[],provider:{id:'offline-fixture',isLive:true}}}});
    if (call.action==='reviewChapter') return route.fulfill({json:{output:{summary:'离线审阅夹具',issues:[],checks:[],provider:{id:'offline-fixture',isLive:true}}}});
    violations.push(call.action);return route.abort();
  });
  await page.goto('/');
  await createStory(page);
  // Seed only the history to make the input large. All chapter 30 decisions
  // still go through the compiled app, and every model response is fictional.
  await page.evaluate(({key,oldest})=>{
    const ws=JSON.parse(localStorage.getItem(key)),s=ws.state,prototype=s.chapters[0];
    s.chapters=Array.from({length:30},(_,i)=>{
      const id=`ch${i+1}`;
      const text=i===0?oldest:i===29?'计划中的最后一章。':`第${i+1}章。夏夜的灯。`+'汐'.repeat(1700);
      return {...prototype,id,title:`第${i+1}章`,revision:1,syncedRevision:1,status:i===29?'PLANNED':'ACCEPTED',syncStatus:'CLEAN',
        text,revisions:[{revision:1,text,paragraphs:[{id:'p1',text}]}]};
    });
    s.config.outline=s.chapters.map(ch=>({id:ch.id,title:ch.title,goal:'留下船牌记录',exitState:'等天亮'}));
    localStorage.setItem(key,JSON.stringify(ws));
  },{key,oldest});
  await page.reload();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await click('模型运行方式');
  await click('检查服务连接');
  await click('使用真实模型');
  await page.getByRole('navigation',{name:'章节'}).getByRole('button').nth(29).click();
  await click('生成当前章');
  await expect(page.locator('article.draft .draft-prose')).toHaveText(generated);
  await click('提取候选记忆');
  await expect(page.getByLabel('候选记忆提取状态')).toContainText('候选记忆已提取');
  await click('审查候选稿');
  await expect(page.getByText('离线审阅夹具')).toBeVisible();
  await click('接受此版本');
  expect((await read()).state.chapters[29].status).not.toBe('ACCEPTED');
  await click('确认接受正文与所选记忆');
  await page.reload();
  const saved=(await read()).state;
  expect(saved.chapters[29]).toMatchObject({status:'ACCEPTED',text:generated});
  expect(saved.chapters[0].text).toBe(oldest);
  expect(saved.drafts.at(-1).context.sources[0].text).toBe(oldest);
  expect(saved.drafts.at(-1).context.manuscriptProjection).toBeUndefined();
  expect(requests.map(({call})=>call.action)).toEqual(['generateProse','extractMemory','reviewChapter']);
  for(const {call,bytes} of requests){
    expect(bytes).toBeLessThan(128*1024);
    expect(call.input.context.manuscriptProjection).toBe('bounded-manuscript-v1');
    expect(call.input.context.sources[0]).toMatchObject({chapterId:'ch1',text:'',transportText:'omitted'});
  }
  expect(requests[0].call.input.context.sources[28]).toMatchObject({chapterId:'ch29',transportText:'excerpt'});
  expect(requests[1].call.input.text).toBe(generated);
  expect(requests[2].call.input.sceneIntent.goal).toEqual({status:'present',value:'留下船牌记录'});
  expect(violations).toEqual([]);
});

test('compiled preview refuses an inflated backup without writes and preserves a passing preview after quota failure', async ({page,context})=>{
  const key='nexusscribe.demo.v1';
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const workspace=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const outside=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if([source,destination].includes(url.origin)&&!url.pathname.startsWith('/api/'))return route.continue();
    outside.push(url.href);return route.abort();
  });
  await page.goto(source);
  await createStory(page);
  const original=await workspace();
  await page.goto(destination);
  // New origin: record attempted writes, not merely final localStorage contents.
  await page.evaluate(key=>{
    const set=Storage.prototype.setItem;
    window.importWrites=[];window.failImport=false;
    Storage.prototype.setItem=function(keyToWrite,value){
      window.importWrites.push(keyToWrite);
      if(window.failImport&&keyToWrite===key)throw new DOMException('测试：浏览器存储空间不足','QuotaExceededError');
      return set.call(this,keyToWrite,value);
    };
  },key);
  const preview=page.getByRole('dialog',{name:'备份导入预览'});
  const confirm=preview.getByRole('button',{name:'确认作为新项目导入'});
  const upload=async count=>{
    const backup={...original,editing:{ch1:'原稿开始。'+'潮'.repeat(count)+'原稿结束。'}};
    const buffer=Buffer.from(JSON.stringify(backup));
    expect(buffer.byteLength).toBeLessThan(2*1024*1024);
    await page.getByLabel('导入备份',{exact:true}).setInputFiles({name:'fictional-capacity.json',mimeType:'application/json',buffer});
    await expect(preview).toBeVisible();
    return backup;
  };
  await upload(370000);
  await expect(preview.getByRole('alert')).toContainText('工作区将超过 2 MiB');
  await expect(confirm).toBeDisabled();
  expect(await workspace()).toBeNull();
  expect(await page.evaluate(()=>window.importWrites)).toEqual([]);
  await click('取消导入');

  const smaller=await upload(340000);
  await expect(confirm).toBeEnabled();
  expect(await page.evaluate(()=>window.importWrites)).toEqual([]);
  await page.evaluate(()=>{window.failImport=true;});
  await confirm.click();
  await expect(preview.getByRole('alert')).toContainText('未导入：测试：浏览器存储空间不足');
  expect(await workspace()).toBeNull();
  expect(await page.evaluate(()=>window.importWrites)).toEqual([key]);
  await page.evaluate(()=>{window.failImport=false;});
  await confirm.click();
  await expect(preview).toBeHidden();
  const saved=await workspace();
  expect(saved.state.projectId).not.toBe(smaller.state.projectId);
  expect(saved.editing.ch1).toBe(smaller.editing.ch1);
  expect(saved.state.importOrigin.original.editing.ch1).toBe(smaller.editing.ch1);
  expect(await page.evaluate(()=>window.importWrites)).toEqual([key,key]);
  expect(outside).toEqual([]);
});

test('compiled import requires a new preview after another tab changes the workspace',async({page,context})=>{
  const key='nexusscribe.demo.v1',text='另一窗口保存的正文。';
  await page.goto(source);
  await createStory(page);
  const raw=await page.evaluate(key=>localStorage.getItem(key),key);
  await page.goto(destination);
  await page.getByLabel('导入备份',{exact:true}).setInputFiles({name:'fictional-before-edit.json',mimeType:'application/json',buffer:Buffer.from(raw)});
  const preview=page.getByRole('dialog',{name:'备份导入预览'});
  const confirm=preview.getByRole('button',{name:'确认作为新项目导入'});
  await expect(confirm).toBeEnabled();
  const other=await context.newPage();
  await other.goto(destination);
  await other.getByLabel('章节正文').fill(text);
  const saved=await other.evaluate(key=>localStorage.getItem(key),key);
  expect(Object.values(JSON.parse(saved).editing)).toContain(text);
  await expect(preview.getByRole('alert')).toContainText('预览后当前工作区已变化');
  await expect(confirm).toBeDisabled();
  await preview.getByRole('button',{name:'取消导入'}).click();
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(saved);
  expect(await page.evaluate(key=>localStorage.getItem(key+'.last-good'),key)).toBeNull();
  await other.close();
});
