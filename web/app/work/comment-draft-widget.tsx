'use client';
import {useEffect,useState} from 'react';
import {Copy,Trash2,RefreshCw,MessageSquare} from 'lucide-react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import type {WorkData} from '@/lib/work-types';
import type {CommentDraftListItem} from '@/lib/comment-draft-types';
import {hasDraftText,sameDraftContent} from '@/lib/comment-draft-client';
import {commentDraftClient,fetchDraftList,localDrafts,recoverLocalDraft,removeLocalDraft,discardCloudDraft} from './comment-draft-storage';
import {Empty} from './ui';
import {ProjectIcon} from './project-icon';
import './comment-drafts.css';

function text(html:string){if(typeof document==='undefined')return html.replace(/<[^>]*>/g,'');const template=document.createElement('template');template.innerHTML=html;return template.content.textContent||'';}
type Row={id:string;taskId:string;html:string;updated:string;editing:boolean;pending:boolean;cloud?:CommentDraftListItem;local?:ReturnType<typeof localDrafts>[number]};
export function CommentDraftWidget({data,open}:{data:WorkData;open:(id:string)=>void}){
 const user=data.me.id,[cloud,setCloud]=useState<CommentDraftListItem[]>([]),[locals,setLocals]=useState<ReturnType<typeof localDrafts>>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[expanded,setExpanded]=useState(false),[deleting,setDeleting]=useState<Row|null>(null),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 useEffect(()=>{
  let active=true,inFlight=false;
  const refresh=async()=>{if(inFlight)return;inFlight=true;try{const drafts=await fetchDraftList(user);if(active){setCloud(drafts);setError('');}}catch(e){if(active)setError(e instanceof Error?e.message:'Не удалось загрузить черновики.');}finally{inFlight=false;if(active)setLoading(false);}};
  const local=()=>{if(active)setLocals(localDrafts(user));};
  const changed=(e:Event)=>{if(e instanceof CustomEvent&&e.detail.user!==user)return;local();if(e instanceof CustomEvent&&e.detail.synced)void refresh();};
  const focus=()=>{local();if(document.visibilityState==='visible')void refresh();};
  local();void refresh();const timer=setInterval(focus,15000);
  window.addEventListener('work-comment-drafts',changed);window.addEventListener('storage',changed);window.addEventListener('focus',focus);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('work-comment-drafts',changed);window.removeEventListener('storage',changed);window.removeEventListener('focus',focus);};
 },[user,reload]);
 const rows:Row[]=cloud.map(d=>({id:'cloud:'+d.taskId,taskId:d.taskId,html:d.html,updated:d.updated,editing:!!d.editing,pending:!!d.pending,cloud:d}));
 for(const item of locals){const d=item.value.local;if(!hasDraftText(d.content.html)&&!d.content.pending)continue;const same=rows.some(r=>r.taskId===item.value.taskId&&sameDraftContent(d.content,{html:r.html,editing:r.cloud?.editing||r.local?.value.local.content.editing||null,pending:r.cloud?.pending||r.local?.value.local.content.pending||null}));if(!same)rows.push({id:item.key,taskId:item.value.taskId,html:d.content.html,updated:d.updated,editing:!!d.content.editing,pending:!!d.content.pending,local:item});}
 rows.sort((a,b)=>b.updated.localeCompare(a.updated));
 function resume(row:Row){try{if(row.local)recoverLocalDraft(user,row.local.key);open(row.taskId);}catch(e){toast.error(e instanceof Error?e.message:'Не удалось открыть черновик.');}}
 async function discard(){if(!deleting||busy)return;setBusy(true);try{if(deleting.local)removeLocalDraft(user,deleting.local.key,JSON.stringify(deleting.local.value.local));else if(deleting.cloud){await discardCloudDraft(user,deleting.cloud);await commentDraftClient(user,deleting.taskId).load();}setDeleting(null);setReload(n=>n+1);}catch(e){toast.error(e instanceof Error?e.message:'Не удалось удалить черновик.');}finally{setBusy(false);}}
 return <div className="comment-draft-widget"><p className="muted">Видны только вам.</p>{error&&<p className="draft-error" role="alert">{error}<button onClick={()=>setReload(n=>n+1)}><RefreshCw size={14}/>Повторить</button></p>}
 {rows.slice(0,expanded?rows.length:6).map(row=>{const task=data.tasks.find(t=>t.id===row.taskId),projectIds=data.links.filter(l=>l.task_id===row.taskId).map(l=>l.project_id),deleted=!task||!!task.deleted||!!row.cloud?.taskDeleted;return <article className="comment-draft-row" key={row.id}><button className="comment-draft-open" onClick={()=>resume(row)}><MessageSquare size={18}/><span><strong>{task?.title||row.cloud?.title||'Задача без названия'}</strong><span className="draft-excerpt">{text(row.html)||'Ожидает подтверждения отправки'}</span><small>{row.local?'Сохранён на этом устройстве':row.editing?'Правка комментария':'Черновик комментария'}{row.pending?' · Отправка не подтверждена':''}{deleted?' · Задача удалена':''}</small><span className="draft-projects">{[...new Set(projectIds)].map(id=>{const p=data.projects.find(p=>p.id===id);return p?<span key={id}><ProjectIcon project={p} small/>{p.name}</span>:null;})}</span></span></button><div className="draft-row-actions"><button aria-label={'Скопировать черновик '+(task?.title||'задачи')} onClick={()=>void navigator.clipboard.writeText(text(row.html)).then(()=>toast.success('Текст скопирован')).catch(()=>toast.error('Не удалось скопировать текст.'))}><Copy size={15}/></button><button aria-label={'Удалить черновик '+(task?.title||'задачи')} onClick={()=>setDeleting(row)}><Trash2 size={15}/></button></div></article>;})}
 {!rows.length&&!loading&&!error&&<Empty title="Нет черновиков комментариев" detail="Здесь появятся комментарии, которые вы начали писать, но ещё не отправили."/>}{loading&&!rows.length&&<p role="status" className="muted">Загружаем черновики…</p>}{rows.length>6&&<button className="show-more" onClick={()=>setExpanded(!expanded)}>{expanded?'Показать меньше':'Показать больше'}</button>}
 <Dialog open={!!deleting} onOpenChange={v=>{if(!v&&!busy)setDeleting(null);}}><DialogContent><DialogTitle>Удалить черновик?</DialogTitle><DialogDescription>Неотправленный текст будет удалён. Опубликованные комментарии останутся в задаче.</DialogDescription><p className="draft-delete-preview">{text(deleting?.html||'')}</p><div className="draft-dialog-actions"><button className="outline-button" disabled={busy} onClick={()=>setDeleting(null)}>Отмена</button><button className="primary" disabled={busy} onClick={()=>void discard()}>{busy?'Удаляем…':'Удалить черновик'}</button></div></DialogContent></Dialog>
 </div>;
}
