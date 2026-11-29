'use client';
import {z} from 'zod';
import {commentDraftSchema,type CommentDraftListItem} from '@/lib/comment-draft-types';
import {CommentDraftClient,DraftClientError,sameDraftContent,type DraftContent} from '@/lib/comment-draft-client';
import {safeDraftHtml} from './comment-draft-html';
import {parseLocalDraft,readLegacyDraft,legacyDraftUnchanged,type LegacyDraftTransfer,type LocalDraftEnvelope} from '@/lib/comment-draft-local';
type Envelope=LocalDraftEnvelope;
const controllers=new Map<string,CommentDraftClient>();
let clientId='',previousId='';
function identity(){if(!clientId){clientId=crypto.randomUUID();try{previousId=sessionStorage.getItem('work-comment-client:v1')||'';sessionStorage.setItem('work-comment-client:v1',clientId);}catch{}}return clientId;}
const prefix=(user:string)=>'work-comment-buffer:v1:'+encodeURIComponent(user)+':';
const localKey=(user:string,task:string,client:string)=>prefix(user)+encodeURIComponent(task)+':'+client;
const sessionKey=(user:string,task:string)=>'work-comment-session:v1:'+encodeURIComponent(user)+':'+encodeURIComponent(task);
const parse=(raw:string|null)=>parseLocalDraft(raw,safeDraftHtml);
function announce(user:string,synced=false){window.dispatchEvent(new CustomEvent('work-comment-drafts',{detail:{user,synced}}));}
async function response(request:Promise<Response>){
 const r=await request;let value:Record<string,unknown>;
 try{value=await r.json();}catch{throw new DraftClientError('Не удалось прочитать ответ. Текст сохранён на этом устройстве.',r.status);}
 if(!r.ok)throw new DraftClientError(String(value.error||'Черновик не синхронизирован. Ваш текст сохранён на этом устройстве.'),r.status);return value;
}
export async function fetchDraftList(user:string){const value=await response(fetch('/api/comment-drafts?userId='+encodeURIComponent(user),{cache:'no-store'}));return z.array(commentDraftSchema.extend({title:z.string(),taskDeleted:z.boolean()})).parse(value.drafts) as CommentDraftListItem[];}
export function localDrafts(user:string):{key:string;value:Envelope}[]{
 const result:{key:string;value:Envelope}[]=[];
 try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith(prefix(user)))continue;const value=parse(localStorage.getItem(key));if(value?.userId===user&&key===localKey(user,value.taskId,value.clientId))result.push({key,value});}}catch{}
 return result.sort((a,b)=>b.value.local.updated.localeCompare(a.value.local.updated));
}
export function removeLocalDraft(user:string,key:string,expected?:string){const item=localDrafts(user).find(item=>item.key===key);if(!item)throw Error('Локальный черновик не найден.');if(expected&&JSON.stringify(item.value.local)!==expected)throw Error('Черновик изменился. Откройте его перед удалением.');localStorage.removeItem(item.key);announce(user);}
export async function discardCloudDraft(user:string,draft:CommentDraftListItem){await response(fetch('/api/comment-drafts',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user,taskId:draft.taskId,version:draft.version,mutationId:crypto.randomUUID(),html:'',editing:null,pending:null})}));announce(user,true);}
export function commentDraftClient(user:string,task:string){
 const mapKey=JSON.stringify([user,task]);
 if(typeof window==='undefined')return new CommentDraftClient(user,task,{read:()=>null,write:()=>{},get:async()=>null,put:async()=>{throw Error('Client only');}});
 const cached=controllers.get(mapKey);if(cached)return cached;
 const own=localKey(user,task,identity()),session=sessionKey(user,task),oldKey=previousId?localKey(user,task,previousId):'';
 let migratedRaw:string|null=null,legacyTransfer:LegacyDraftTransfer|null=null;
 const controller=new CommentDraftClient(user,task,{
  read:()=>{
   let ownRaw:string|null=null,sessionRaw:string|null=null;
   try{ownRaw=localStorage.getItem(own);if(oldKey)migratedRaw=localStorage.getItem(oldKey);}catch{}
   try{sessionRaw=sessionStorage.getItem(session);}catch{}
   const saved=parse(ownRaw||sessionRaw);if(saved?.userId===user&&saved.taskId===task){const prior=parse(migratedRaw);if(!prior||prior.local.baseVersion!==saved.local.baseVersion||prior.local.request?.mutationId!==saved.local.request?.mutationId||!sameDraftContent(prior.local.content,saved.local.content))migratedRaw=null;return saved.local;}
   if(oldKey){const old=parse(migratedRaw);if(old?.userId===user&&old.taskId===task)return old.local;}
   legacyTransfer=readLegacyDraft(sessionStorage,user,task,safeDraftHtml);return legacyTransfer?.local||null;
  },
  write:(local)=>{
   if(local){const raw=JSON.stringify({userId:user,taskId:task,clientId:identity(),local});try{sessionStorage.setItem(session,raw);}catch{}localStorage.setItem(own,raw);}
   else{
    sessionStorage.removeItem(session);localStorage.removeItem(own);
    if(oldKey&&migratedRaw&&localStorage.getItem(oldKey)===migratedRaw)localStorage.removeItem(oldKey);
    if(legacyTransfer&&legacyDraftUnchanged(sessionStorage,legacyTransfer))for(const [key] of legacyTransfer.snapshot)sessionStorage.removeItem(key);
   }
   announce(user,!local);
  },
  get:async()=>{const value=await response(fetch('/api/comment-drafts?userId='+encodeURIComponent(user)+'&taskId='+encodeURIComponent(task),{cache:'no-store'}));return value.draft===null?null:commentDraftSchema.parse(value.draft);},
  put:async(body)=>{const value=await response(fetch('/api/comment-drafts',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));return commentDraftSchema.parse(value.draft);},
 });controllers.set(mapKey,controller);return controller;
}
export function recoverLocalDraft(user:string,key:string){const item=localDrafts(user).find(item=>item.key===key);if(!item)throw Error('Локальный черновик не найден.');commentDraftClient(user,item.value.taskId).recover(item.value.local.content as DraftContent);return item.value.taskId;}
