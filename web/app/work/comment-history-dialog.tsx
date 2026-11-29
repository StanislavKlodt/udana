'use client';
import {useEffect,useRef,useState} from 'react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import type {CommentRevision,WorkData} from '@/lib/work-types';
const actions={baseline:'Сохранённый исходный текст',created:'Добавлен',edited:'Изменён',deleted:'Удалён'};
export function CommentHistoryDialog({id,data,close}:{id:string|null;data:WorkData;close:()=>void}){
 return id?<HistoryContent key={id} id={id} data={data} close={close}/>:null;
}
function HistoryContent({id,data,close}:{id:string;data:WorkData;close:()=>void}){
 const [rows,setRows]=useState<CommentRevision[]>([]),[next,setNext]=useState<number|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const generation=useRef(0);
 async function load(commentId:string,before?:number){
  const n=++generation.current;setBusy(true);setError('');
  try{
   const r=await fetch('/api/work/comments?id='+encodeURIComponent(commentId)+(before?'&before='+before:''),{cache:'no-store'});
   const body=await r.json() as {error?:string;revisions:CommentRevision[];nextBefore:number|null};if(!r.ok)throw new Error(body.error||'Не удалось открыть историю');
   if(n===generation.current){setRows(previous=>before?[...previous,...body.revisions]:body.revisions);setNext(body.nextBefore);}
  }catch(e){if(n===generation.current)setError(e instanceof Error?e.message:'Не удалось открыть историю');}
  finally{if(n===generation.current)setBusy(false);}
 }
 useEffect(()=>{
  const controller=new AbortController();
  void fetch('/api/work/comments?id='+encodeURIComponent(id),{cache:'no-store',signal:controller.signal}).then(async r=>{
   const body=await r.json() as {error?:string;revisions:CommentRevision[];nextBefore:number|null};
   if(!r.ok)throw new Error(body.error||'Не удалось открыть историю');
   if(!controller.signal.aborted){setRows(body.revisions);setNext(body.nextBefore);}
  }).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Не удалось открыть историю');}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return()=>controller.abort();
 },[id]);
 return <Dialog open={!!id} onOpenChange={open=>{if(!open)close();}}><DialogContent className="comment-history-dialog"><DialogHeader><DialogTitle>История комментария</DialogTitle><DialogDescription>Текст каждой сохранённой редакции. Изменения до появления истории восстановить невозможно.</DialogDescription></DialogHeader><div className="comment-history-list">{rows.map(row=><article key={row.version}><header><strong>{actions[row.action]} · версия {row.version}</strong><time>{new Date(row.created).toLocaleString('ru')}</time></header><small>{data.members.find(m=>m.id===row.editor)?.name||'Участник'}</small>{row.html?<div className="rich-display" dangerouslySetInnerHTML={{__html:row.html}}/>:<p>{row.body}</p>}</article>)}{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Загружаем историю…</p>}{!busy&&error&&id&&<button type="button" onClick={()=>void load(id,rows.length?next||undefined:undefined)}>Повторить загрузку</button>}{!busy&&next&&id&&!error&&<button type="button" onClick={()=>void load(id,next)}>Показать предыдущие редакции</button>}{!busy&&!error&&!rows.length&&<p>Сохранённых редакций пока нет.</p>}</div></DialogContent></Dialog>;
}
