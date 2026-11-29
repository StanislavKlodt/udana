'use client';
import {useEffect,useMemo,useState,useRef,useSyncExternalStore} from 'react';
import {toast} from 'sonner';
import type {Comment,Command} from '@/lib/work-types';
import {CommandError} from '@/lib/work-command-error';
import {emptyDraftSnapshot,hasDraftText,knownDraftRejection,type DraftContent} from '@/lib/comment-draft-client';
import type {CommentDraftPending} from '@/lib/comment-draft-types';
import {plainHtml} from './rich-editor';
import {commentDraftClient} from './comment-draft-storage';
export const hasCommentText=hasDraftText;
export function useCommentEditor(user:string,task:string,comments:Comment[],command:Command){
 const client=useMemo(()=>commentDraftClient(user,task),[user,task]);
 const state=useSyncExternalStore(client.subscribe,client.snapshot,()=>emptyDraftSnapshot);
 const {html:draft,editing,pending}=state.content;
 const [sending,setSending]=useState(false),[conflict,setConflict]=useState(false),busy=useRef(false);
 useEffect(()=>{
  void client.load();
  const refresh=()=>{if(document.visibilityState==='visible')void client.load();};
  const timer=setInterval(refresh,15000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[client]);
 const current=editing?comments.find(c=>c.id===editing.id):undefined;
 const retryKnown=!!pending&&pending.action==='comment.update'&&pending.id===editing?.id&&pending.version===editing.version;
 const stale=!!editing&&(conflict||(!retryKnown&&(!current||current.version!==editing.version)));
 const setDraft=(html:string)=>client.change({html});
 const change=(patch:Partial<DraftContent>)=>{setConflict(false);client.change(patch);};
 function start(comment:Comment){if(hasCommentText(draft)||pending){toast.info('Сначала отправьте или сохраните текущий черновик');return;}change({editing:{id:comment.id,version:comment.version},pending:null,html:comment.html||plainHtml(comment.body)});}
 function cancel(){if(busy.current)return;change({editing:null,pending:null,html:''});}
 function asNew(){change({editing:null,pending:null});}
 function acceptCurrent(){if(current)change({editing:{id:current.id,version:current.version},pending:null});}
 async function send(){
  if(busy.current||stale||(!hasCommentText(draft)&&!pending)||!state.ready)return;
  if(state.status==='conflict'&&!pending)return;
  busy.current=true;setSending(true);
  const saved=pending&&(pending.action==='comment.create'&&!editing||retryKnown)?pending:null;
  const requested:NonNullable<CommentDraftPending>=saved||(editing?{action:'comment.update',id:editing.id,version:editing.version,mutationId:crypto.randomUUID(),html:draft}:{action:'comment.create',id:crypto.randomUUID(),html:draft});
  try{
   const prepared=saved?client.retrySubmission():await client.prepare(requested),submitted=prepared.pending||requested;
   const result=await command(submitted.action,{task_id:task,id:submitted.id,html:submitted.html,draftVersion:prepared.draftVersion,draftUserId:user,...(submitted.action==='comment.update'?{version:submitted.version,mutationId:submitted.mutationId}:{})});
   setConflict(false);await client.posted(submitted,result);
  }catch(error){
   const conflict=error instanceof CommandError&&error.status===409;client.failed(conflict||knownDraftRejection(error));if(conflict)setConflict(true);
   if(!(error instanceof CommandError))toast.error(error instanceof Error?error.message:'Не удалось синхронизировать черновик.');
  }finally{busy.current=false;setSending(false);}
 }
 return {draft,setDraft,editing,current,stale,sending,start,cancel,asNew,acceptCurrent,send,draftState:state,viewRevision:state.viewRevision,retry:()=>client.flush().catch(()=>{}),resolveDraft:(choice:'mine'|'other')=>client.resolve(choice).catch(()=>{})};
}
