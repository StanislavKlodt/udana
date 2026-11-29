import type {CommentDraft,CommentDraftEdit,CommentDraftPending,CommentDraftSave} from './comment-draft-types';
import {commentDraftHtmlLimit} from './comment-draft-types';

export type DraftContent={html:string;editing:CommentDraftEdit;pending:CommentDraftPending};
export type LocalCommentDraft={content:DraftContent;baseVersion:number|null;request:CommentDraftSave|null;updated:string};
export type DraftSnapshot={content:DraftContent;ready:boolean;dirty:boolean;status:'loading'|'saved'|'pending'|'saving'|'error'|'conflict';error:string;localWarning:boolean;other:CommentDraft|null;viewRevision:number};
export interface DraftClientIO{
 read:()=>LocalCommentDraft|null;write:(value:LocalCommentDraft|null)=>void;
 get:()=>Promise<CommentDraft|null>;put:(request:CommentDraftSave)=>Promise<CommentDraft>;
}
export class DraftClientError extends Error{constructor(message:string,public status=0){super(message);}}
export function knownDraftRejection(error:unknown){return error instanceof Error&&'status' in error&&[400,401,403,404,410,413,415,422].includes(Number(error.status));}
export const emptyDraftContent:DraftContent={html:'',editing:null,pending:null};
export const emptyDraftSnapshot:DraftSnapshot={content:emptyDraftContent,ready:false,dirty:false,status:'loading',error:'',localWarning:false,other:null,viewRevision:0};
export function hasDraftText(html:string){return !!html.replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/g,'').trim();}
const content=(draft:CommentDraft):DraftContent=>({html:draft.html,editing:draft.editing,pending:draft.pending});
export function sameDraftContent(a:DraftContent,b:DraftContent){
 const edits=a.editing===b.editing||!!a.editing&&!!b.editing&&a.editing.id===b.editing.id&&a.editing.version===b.editing.version;
 const pending=a.pending===b.pending||!!a.pending&&!!b.pending&&a.pending.id===b.pending.id&&a.pending.action===b.pending.action&&a.pending.html===b.pending.html&&a.pending.version===b.pending.version&&a.pending.mutationId===b.pending.mutationId;
 return a.html===b.html&&edits&&pending;
}
const equal=sameDraftContent;

/** One tab's revision-aware buffer. No account or browser globals live here. */
export class CommentDraftClient{
 private state:DraftSnapshot={...emptyDraftSnapshot};
 private base:CommentDraft|null=null;
 private baseVersion:number|null=null;
 private request:CommentDraftSave|null=null;
 private listeners=new Set<()=>void>();
 private loadFlight:Promise<void>|null=null;
 private saveFlight:Promise<CommentDraft|null>|null=null;
 private timer:ReturnType<typeof setTimeout>|null=null;
 private posting=false;
 private touched=false;
 constructor(readonly user:string,readonly task:string,private io:DraftClientIO){
  try{const local=io.read();if(local){this.state={...this.state,content:local.content,dirty:true};this.baseVersion=local.baseVersion;this.request=local.request;this.touched=true;}}catch{this.state.localWarning=true;}
 }
 snapshot=()=>this.state;
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
 private update(patch:Partial<DraftSnapshot>){this.state={...this.state,...patch};for(const listener of this.listeners)listener();}
 private persist(){
  try{this.io.write(this.state.dirty||this.request?{content:this.state.content,baseVersion:this.baseVersion,request:this.request,updated:new Date().toISOString()}:null);if(this.state.localWarning)this.update({localWarning:false});}
  catch{if(!this.state.localWarning)this.update({localWarning:true});}
 }
 private schedule(){
  if(this.timer)clearTimeout(this.timer);
  this.timer=setTimeout(()=>{this.timer=null;if(!this.posting)void this.flush().catch(()=>{});},600);
 }
 change(patch:Partial<DraftContent>){
  const next={...this.state.content,...patch};if(equal(next,this.state.content))return;
  this.touched=true;this.update({content:next,dirty:true,status:this.state.status==='conflict'?'conflict':'pending',error:this.state.status==='conflict'?this.state.error:''});
  this.persist();if(this.state.status!=='conflict')this.schedule();
 }
 private adopt(remote:CommentDraft|null){
  const next=remote?content(remote):emptyDraftContent,changed=!equal(next,this.state.content);
  this.base=remote;this.baseVersion=remote?.version||0;this.request=null;this.touched=false;
  this.update({content:next,ready:true,dirty:false,status:'saved',error:'',other:null,viewRevision:this.state.viewRevision+(changed?1:0)});this.persist();
 }
 private acknowledge(remote:CommentDraft,request:CommentDraftSave){
  const unchanged=equal(this.state.content,{html:request.html,editing:request.editing,pending:request.pending});
  this.base=remote;this.baseVersion=remote.version;this.request=null;
  this.touched=!unchanged;
  this.update({...(unchanged?{content:content(remote)}:{}),ready:true,dirty:!unchanged,status:unchanged?'saved':'pending',error:'',other:null});this.persist();
 }
 private conflict(remote:CommentDraft|null){
  this.update({ready:true,status:'conflict',other:remote,error:'Черновик изменён на другом устройстве. Выберите, какой текст продолжить.'});this.persist();
 }
 async load():Promise<void>{
  if(this.loadFlight)return this.loadFlight;if(this.saveFlight||this.posting)return;
  this.loadFlight=this.readRemote();
  try{await this.loadFlight;}finally{this.loadFlight=null;}
 }
 private async readRemote(){
  try{
   const remote=await this.io.get(),remoteVersion=remote?.version||0;
   if(this.request&&remote?.mutationId===this.request.mutationId){this.acknowledge(remote,this.request);if(this.state.dirty)this.schedule();return;}
   if(!this.request&&equal(this.state.content,remote?content(remote):emptyDraftContent)){this.adopt(remote);return;}
   if(!this.state.dirty&&!this.request&&!this.touched){this.adopt(remote);return;}
   if(this.baseVersion===null){
    if(!remote||(equal(this.state.content,content(remote))&&!this.request)){if(remote)this.adopt(remote);else{this.baseVersion=0;this.update({ready:true,status:'pending',error:''});this.schedule();}return;}
    this.conflict(remote);return;
   }
   if(remoteVersion!==this.baseVersion){this.conflict(remote);return;}
   this.base=remote;this.update({ready:true,status:this.state.dirty?'pending':'saved',error:'',other:null});if(this.state.dirty)this.schedule();
  }catch(e){this.update({status:'error',error:e instanceof Error?e.message:'Не удалось загрузить черновик.'});}
 }
 async flush():Promise<CommentDraft|null>{
  if(this.saveFlight)return this.saveFlight;
  if(!this.state.ready)await this.load();
  if(!this.state.ready||this.state.status==='conflict')throw new DraftClientError(this.state.error||'Черновик ещё не загружен.',this.state.status==='conflict'?409:0);
  this.saveFlight=this.writeRemote();
  try{return await this.saveFlight;}finally{this.saveFlight=null;}
 }
 private async writeRemote():Promise<CommentDraft|null>{
  try{
   while(this.state.dirty||this.request){
    if(this.request&&(this.request.html.length>commentDraftHtmlLimit||(this.request.pending?.html.length||0)>commentDraftHtmlLimit)){
     if(this.state.content.html.length<=commentDraftHtmlLimit&&(this.state.content.pending?.html.length||0)<=commentDraftHtmlLimit){this.request=null;this.persist();}
     else throw new DraftClientError('Комментарий слишком длинный для отправки. Полный текст остался в редакторе; сократите его или скопируйте.',400);
    }
    if(!this.request&&(this.state.content.html.length>commentDraftHtmlLimit||(this.state.content.pending?.html.length||0)>commentDraftHtmlLimit))throw new DraftClientError('Комментарий слишком длинный для отправки. Полный текст остался в редакторе; сократите его или скопируйте.',400);
    const request=this.request||{userId:this.user,taskId:this.task,version:this.baseVersion||0,mutationId:crypto.randomUUID(),...this.state.content};
    this.request=request;this.update({status:'saving',error:''});this.persist();
    const saved=await this.io.put(request);this.acknowledge(saved,request);
    if(this.posting)break;
   }
   return this.base;
  }catch(e){
   if(knownDraftRejection(e)){this.request=null;if(this.timer)clearTimeout(this.timer);this.timer=null;}
   if(e instanceof DraftClientError&&e.status===409){try{const remote=await this.io.get();if((remote?.version||0)!==(this.baseVersion||0))this.conflict(remote);else{this.request=null;this.update({status:'error',error:e.message});}}catch{this.request=null;this.update({status:'error',error:e.message});}}
   else this.update({status:'error',error:e instanceof Error?e.message:'Не удалось сохранить черновик.'});
   this.persist();throw e;
  }
 }
 async resolve(choice:'mine'|'other'){
  if(this.state.status!=='conflict')return;
  const remote=this.state.other;
  if(choice==='other'){this.adopt(remote);return;}
  this.base=remote;this.baseVersion=remote?.version||0;this.request=null;
  this.update({other:null,status:'pending',error:'',dirty:true});this.persist();await this.flush();
 }
 async prepare(pending:NonNullable<CommentDraftPending>){
  this.posting=true;this.change({pending});
  try{let saved=await this.flush();while(saved?.pending?.id!==pending.id){saved=await this.flush();}return {pending:saved.pending,draftVersion:saved.version};}
  catch(e){this.posting=false;if(this.state.content.pending?.id===pending.id){this.update({content:{...this.state.content,pending:null},dirty:true});this.persist();}throw e;}
 }
 /** A known pending request can be replayed even after the server cleared it. */
 retrySubmission(){this.posting=true;return {pending:this.state.content.pending,draftVersion:this.baseVersion||undefined};}
 async posted(submitted:NonNullable<CommentDraftPending>,result:{version:number;draftCleared?:boolean}){
  const remaining=this.state.content.html!==submitted.html;
  const desired:DraftContent={html:remaining?this.state.content.html:'',pending:null,editing:submitted.action==='comment.update'&&remaining?{id:submitted.id,version:result.version}:null};
  const expected=(this.baseVersion||0)+(result.draftCleared?1:0);
  this.request=null;this.update({content:desired,dirty:true,status:'pending',error:'',viewRevision:this.state.viewRevision+(remaining?0:1)});this.persist();
  try{
   const remote=await this.io.get();this.posting=false;
   if((remote?.version||0)===expected){if(equal(desired,remote?content(remote):emptyDraftContent))this.adopt(remote);else{this.base=remote;this.baseVersion=expected;this.update({ready:true,other:null});await this.flush();}}
   else if(!hasDraftText(desired.html)){this.adopt(remote);}
   else this.conflict(remote);
  }catch(e){this.posting=false;this.update({status:'error',error:e instanceof Error?e.message:'Комментарий отправлен, но черновик не синхронизирован.'});this.persist();}
 }
 failed(knownConflict=false){this.posting=false;if(knownConflict)this.change({pending:null});else if(this.state.dirty)this.schedule();}
 recover(value:DraftContent){this.change(value);void this.load();}
 dispose(){if(this.timer)clearTimeout(this.timer);this.timer=null;}
}
