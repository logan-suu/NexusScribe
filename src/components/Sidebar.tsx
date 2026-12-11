import {useRef,useState,type FormEvent} from 'react';
import type {LucideIcon} from 'lucide-react';
import type {State} from '../domain/types.js';
export type WorkspaceTab = 'write' | 'memory' | 'history';
interface SidebarProps {
 state: State;
 mode?: 'template' | 'server';
 tab: WorkspaceTab;
 setTab: (tab: WorkspaceTab) => void;
 selected?: string;
 onSelect: (id: string) => void;
 onExport: () => void;
 projects?: {state: State}[];
 onSwitch: (id: string) => void;
 onAppend?: (entry: {title:string;goal:string}) => string;
 appendDisabled?: boolean;
}
import {Feather, BookOpen, History, FileText, Download, Plus} from 'lucide-react';
export default function Sidebar({state,mode='template',tab,setTab,selected,onSelect,onExport,projects=[],onSwitch,onAppend,appendDisabled}: SidebarProps){
 const dialog=useRef<HTMLDialogElement>(null),form=useRef<HTMLFormElement>(null);
 const [error,setError]=useState('');
 const openedProject=useRef<string|null>(null);
 function startAppend(){
  openedProject.current=state.projectId;
  form.current?.reset();
  setError('');
  dialog.current?.showModal();
 }
 function submitAppend(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(openedProject.current!==state.projectId){setError('项目已切换，请关闭窗口并重新添加');return;}
  const data=new FormData(event.currentTarget);
  const message=onAppend?.({title:String(data.get('title')??''),goal:String(data.get('goal')??'')});
  if(message){setError(message);return;}
  dialog.current?.close();
 }
 return <aside className="sidebar">
 <div className="brand">NexusScribe<span>写作，从此有迹可循</span></div>
 <div className="project-label">项目</div><h2 className="project-title">{state.title}<span>中文悬疑 · 单作者</span></h2>
 {projects.length>0&&<select className="project-switch" aria-label="切换项目" value={state.projectId} onChange={e=>onSwitch(e.target.value)}><option value={state.projectId}>{state.title}</option>{projects.map(p=><option key={p.state.projectId} value={p.state.projectId}>{p.state.title}</option>)}</select>}<nav aria-label="主导航">{([['write',Feather,'写作工作台'],['memory',BookOpen,'故事记忆'],['history',History,'版本记录']] satisfies [WorkspaceTab, LucideIcon, string][]).map(([id,Icon,label])=><button key={id} className={tab===id?'nav active':'nav'} onClick={()=>setTab(id)}><Icon/>{label}</button>)}</nav>
 <div className="chapter-label">章节 <span>{String(state.chapters.length).padStart(2,'0')}</span></div><nav aria-label="章节">{state.chapters.map((c,i)=><button key={c.id} onClick={()=>onSelect(c.id)} className={selected===c.id&&tab==='write'?'chapter active':'chapter'}><FileText/><span><small>第{['一','二','三'][i]??i+1}章</small>{c.title.replace(/^第(?:[一二三四五六七八九十百零]+|\d+)章[ ·　]*/u, '')}</span>{c.syncStatus!=='CLEAN'&&<i className="dot"/>}</button>)}</nav>
 {onAppend&&<>
  <button className="text-button append-chapter" onClick={startAppend} disabled={appendDisabled} title={appendDisabled?'本版最多 30 章；添加前请先接受现有章节正文':undefined}><Plus/>添加下一章</button>
  <dialog ref={dialog} className="modal append-dialog" aria-label="添加章节">
   <form ref={form} onSubmit={submitAppend}>
    <h2>添加第 {state.chapters.length+1} 章</h2>
    <p>为接下来的一章定个目标，不改动已定稿的前文。</p>
    <label htmlFor="append-title">新章节标题</label>
    <input id="append-title" name="title" required maxLength={80} autoFocus/>
    <label htmlFor="append-goal">新章节目标</label>
    <textarea id="append-goal" name="goal" required maxLength={500} rows={3}/>
    {error&&<p role="alert">{error}</p>}
    <div className="append-actions"><button type="button" onClick={()=>dialog.current?.close()}>取消</button><button className="primary" type="submit">保存新章节</button></div>
   </form>
  </dialog>
 </>}
 <div className="side-bottom"><button className="text-button" onClick={onExport}><Download/>导出项目备份</button><p>{mode==='server'?'服务端模型 · 作者审阅':state.mode==='custom'?'自建项目 · 模板模式':'预置故事 · 确定性演示'}<br/>{mode==='server'?'本地保存 · 已启用外部模型':'本地浏览器保存，无模型调用'}</p></div>
 </aside>}
