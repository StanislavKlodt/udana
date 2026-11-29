import {z} from 'zod';
import {commentDraftEditSchema,commentDraftPendingValueSchema,commentDraftSaveSchema} from './comment-draft-types';
import type {DraftContent,LocalCommentDraft} from './comment-draft-client';

// A local recovery buffer must retain text the server would reject, so the user
// can shorten or copy it. Storage quota failures are reported by the caller.
const localPending=commentDraftPendingValueSchema;
const localContent=z.object({html:z.string(),editing:commentDraftEditSchema,pending:localPending});
const localRequest=commentDraftSaveSchema.omit({html:true,pending:true}).extend({html:z.string(),pending:localPending});
export const localCommentDraftSchema=z.object({content:localContent,baseVersion:z.number().int().nonnegative().nullable(),request:localRequest.nullable(),updated:z.string().datetime()});
const envelopeSchema=z.object({userId:z.string(),taskId:z.string(),clientId:z.string(),local:localCommentDraftSchema});
export type LocalDraftEnvelope=z.infer<typeof envelopeSchema>;
export type LegacyDraftTransfer={local:LocalCommentDraft;snapshot:[string,string|null][];complete:boolean};
export type DraftStorageReader=Pick<Storage,'getItem'>;
export function cleanDraftContent<T extends DraftContent>(value:T,clean:(html:string)=>string):T{return {...value,html:clean(value.html),pending:value.pending?{...value.pending,html:clean(value.pending.html)}:null};}
export function parseLocalDraft(raw:string|null,clean:(html:string)=>string):LocalDraftEnvelope|null{
 if(!raw)return null;
 try{const value=envelopeSchema.parse(JSON.parse(raw));value.local.content=cleanDraftContent(value.local.content,clean);if(value.local.request)value.local.request=cleanDraftContent(value.local.request,clean);return value;}catch{return null;}
}
export function readLegacyDraft(storage:DraftStorageReader,user:string,task:string,clean:(html:string)=>string):LegacyDraftTransfer|null{
 const key='work-comment:'+user+':'+task;
 const snapshot:[string,string|null][]=['',':edit',':request',':request-v2'].map(suffix=>[key+suffix,storage.getItem(key+suffix)]);
 const html=snapshot[0][1]||'';
 let malformed=false;
 const read=(index:number)=>{const raw=snapshot[index][1];if(!raw)return null;try{return JSON.parse(raw);}catch{malformed=true;return null;}};
 const editingRaw=read(1),old=read(2),request=read(3);
 const editing=commentDraftEditSchema.safeParse(editingRaw);
 const pending=localPending.safeParse(request||(old&&typeof old==='object'?{...old,action:'comment.create'}:null));
 if(!html&&(!pending.success||!pending.data))return null;
 return {local:{content:cleanDraftContent({html,editing:editing.success?editing.data:null,pending:pending.success?pending.data:null},clean),baseVersion:null,request:null,updated:new Date().toISOString()},snapshot,complete:!malformed&&editing.success&&pending.success};
}
export function legacyDraftUnchanged(storage:DraftStorageReader,transfer:LegacyDraftTransfer){return transfer.complete&&transfer.snapshot.every(([key,value])=>storage.getItem(key)===value);}
