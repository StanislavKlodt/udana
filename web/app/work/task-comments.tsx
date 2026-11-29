'use client';
import {useEffect,useState,useRef} from 'react';
import {Plus,ArrowUp,ChevronDown,Pencil,Link2,Trash2,History} from 'lucide-react';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import type {Task,Comment,WorkData,Command} from '@/lib/work-types';
import {Avatar} from './ui';
import {TaskChangeList} from './task-change-list';
import {visibleTaskEvents} from '@/lib/task-activity';
import {RichEditor,InsertMenu,reactionEmojis} from './rich-editor';
import {useCommentEditor,hasCommentText} from './use-comment-editor';
import {CommentHistoryDialog} from './comment-history-dialog';
import {CommentDraftSync} from './comment-draft-sync';
import './comment-history.css';
export function TaskComments({task,data,command,onDraftChange,children}:{task:Task;data:WorkData;command:Command;onDraftChange:(dirty:boolean)=>void;children:React.ReactNode}){
 const comments=data.comments.filter(c=>c.task_id===task.id),editor=useCommentEditor(data.me.id,task.id,comments,command);
 const [deleting,setDeleting]=useState<Comment|null>(null),[deleteBusy,setDeleteBusy]=useState(false),[history,setHistory]=useState<string|null>(null);
 const deleteRequest=useRef<{id:string;version:number;mutationId:string}|null>(null);
 const [tab,setTab]=useState('all'),[descending,setDescending]=useState(false),[insertion,setInsertion]=useState<{text:string;html?:string;key:number;revision:number}>();
 const dirty=editor.sending||!!editor.draftState.content.pending||(hasCommentText(editor.draft)&&editor.draftState.status!=='saved');
 useEffect(()=>{onDraftChange(dirty);},[dirty,onDraftChange]);
 const events=visibleTaskEvents(data.events,task.id);
 const feed=[...comments.map(c=>({...c,type:'comment' as const})),...(tab==='all'?events.map(e=>({...e,type:'event' as const})):[])].sort((a,b)=>(descending?-1:1)*a.created.localeCompare(b.created));
 async function remove(){
  if(!deleting||deleteBusy)return;
  deleteRequest.current||={id:deleting.id,version:deleting.version,mutationId:crypto.randomUUID()};
  setDeleteBusy(true);
  try{await command('comment.delete',{task_id:task.id,...deleteRequest.current});if(editor.editing?.id===deleting.id)editor.cancel();setDeleting(null);deleteRequest.current=null;}catch{}finally{setDeleteBusy(false);}
 }
 return <>
  <div className="task-panel-scroll">{children}<section className="task-section task-feed">
   <div className="task-feed-toolbar"><label>Фильтр<select aria-label="Фильтр комментариев" value={tab} onChange={e=>setTab(e.target.value)}><option value="comments">Комментарии</option><option value="all">Все действия</option></select></label><button type="button" onClick={()=>setDescending(v=>!v)}>{descending?'Сначала новые':'Сначала старые'}<ChevronDown size={14}/></button></div>
   {feed.map(item=>item.type==='event'?<article className="task-event" key={item.id}><Avatar member={data.members.find(m=>m.id===item.author)}/><div><strong>{data.members.find(m=>m.id===item.author)?.name}</strong> {item.body}{item.changes?.length?<TaskChangeList changes={item.changes} data={data}/>:null}<time>{new Date(item.created).toLocaleString('ru')}</time>{item.commentId&&<button type="button" className="comment-history-link" onClick={()=>setHistory(item.commentId!)}><History size={13}/>История комментария</button>}</div></article>:<article className="comment" key={item.id}><Avatar member={data.members.find(m=>m.id===item.author)}/><div>
    <strong>{data.members.find(m=>m.id===item.author)?.name}</strong><small>{new Date(item.created).toLocaleString('ru')}</small>{item.updated&&<small title={new Date(item.updated).toLocaleString('ru')}>изменён</small>}
    {item.html?<div className="rich-display" dangerouslySetInnerHTML={{__html:item.html}}/>:<p>{item.body}</p>}
    <div className="comment-reactions">{reactionEmojis.map(emoji=>{const reactions=(data.reactions||[]).filter(r=>r.target_id===item.id&&r.emoji===emoji),mine=reactions.some(r=>r.member_id===data.me.id);return <button type="button" key={emoji} aria-label={'Реакция '+emoji} aria-pressed={mine} className={mine?'active':''} title={reactions.map(r=>data.members.find(m=>m.id===r.member_id)?.name).join(', ')||emoji} onClick={()=>void command('task.reaction',{task_id:task.id,target_id:item.id,emoji,active:!mine}).catch(()=>{})}>{emoji}{reactions.length>0&&<span>{reactions.length}</span>}</button>;})}
     <button type="button" aria-label="История комментария" onClick={()=>setHistory(item.id)}><History size={14}/></button>
     {item.author===data.me.id&&<><button type="button" aria-label="Редактировать комментарий" disabled={editor.sending} onClick={()=>editor.start(item)}><Pencil size={14}/></button><button type="button" aria-label="Удалить комментарий" disabled={deleteBusy} onClick={()=>{deleteRequest.current=null;setDeleting(item);}}><Trash2 size={14}/></button></>}
    </div></div></article>)}
   {!feed.length&&<p className="muted">Пока нет комментариев.</p>}
  </section></div>
  <form className="comment-form task-comment-composer" onSubmit={e=>{e.preventDefault();void editor.send();}}>
   {editor.editing&&<div className="comment-edit-label">Редактирование комментария<button type="button" disabled={editor.sending} onClick={editor.cancel}>Отмена</button></div>}
   {editor.stale&&<div className="comment-conflict" role="alert"><strong>{editor.current?'Комментарий изменён в другой вкладке':'Комментарий удалён'}. Ваш черновик сохранён.</strong>{editor.current&&<><p>Текущий текст:</p><p className="comment-current-text">{editor.current.body}</p><button type="button" onClick={editor.acceptCurrent}>Применить мой текст к новой версии</button></>}<button type="button" onClick={editor.asNew}>Отправить отдельным комментарием</button></div>}
   <CommentDraftSync state={editor.draftState} retry={()=>void editor.retry()} resolve={choice=>void editor.resolveDraft(choice)} disabled={editor.sending}/>
   <RichEditor data={data} key={editor.viewRevision} compact value={editor.draft} onChange={editor.setDraft} label="Комментарий" placeholder="Добавить комментарий или @упомянуть коллегу" insertion={insertion?.revision===editor.viewRevision?insertion:undefined}/>
   <footer><div className="comment-inserts"><Popover><PopoverTrigger asChild><button type="button" aria-label="Добавить содержимое"><Plus size={20}/></button></PopoverTrigger><PopoverContent className="task-picker-menu"><button type="button" onClick={()=>document.getElementById('task-attachments')?.scrollIntoView({behavior:'smooth'})}><Link2 size={16}/>Добавить вложение</button><p>Выделите текст для форматирования. Списки, таблица, цитаты и ссылки доступны в панели редактора.</p></PopoverContent></Popover><InsertMenu data={data} insert={text=>setInsertion({text,key:Date.now(),revision:editor.viewRevision})}/><InsertMenu kind="mention" data={data} insert={text=>setInsertion({text,key:Date.now(),revision:editor.viewRevision})} insertHtml={value=>setInsertion({...value,key:Date.now(),revision:editor.viewRevision})}/><InsertMenu kind="appreciation" data={data} insert={text=>setInsertion({text,key:Date.now(),revision:editor.viewRevision})}/></div><button className="comment-send" aria-label={editor.draftState.content.pending?'Повторить отправку комментария':editor.editing?'Сохранить комментарий':'Комментировать'} disabled={editor.sending||editor.stale||!editor.draftState.ready||(editor.draftState.status==='conflict'&&!editor.draftState.content.pending)||(!hasCommentText(editor.draft)&&!editor.draftState.content.pending)||!!task.deleted}><ArrowUp size={21}/></button></footer>
  </form>
  <Dialog open={!!deleting} onOpenChange={v=>{if(!v&&!deleteBusy){setDeleting(null);deleteRequest.current=null;}}}><DialogContent><DialogHeader><DialogTitle>Удалить комментарий?</DialogTitle><DialogDescription>Комментарий и реакции исчезнут из обсуждения. Сохранённый текст останется в истории действий.</DialogDescription></DialogHeader>{deleting&&!comments.some(c=>c.id===deleting.id&&c.version===deleting.version)&&<p role="alert">Комментарий изменён или удалён. Закройте окно и проверьте текущую версию.</p>}<button disabled={deleteBusy} onClick={()=>{setDeleting(null);deleteRequest.current=null;}}>Отмена</button><button className="primary" disabled={deleteBusy} onClick={()=>void remove()}>{deleteBusy?'Удаляем…':'Удалить'}</button></DialogContent></Dialog>
  <CommentHistoryDialog id={history} data={data} close={()=>setHistory(null)}/>
 </>;
}
