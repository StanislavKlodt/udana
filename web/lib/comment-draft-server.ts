import {commentDraftKey,commentDraftPrefix,commentDraftSchema,commentDraftSaveSchema,commentDraftTaskId,type CommentDraft,type CommentDraftListItem} from './comment-draft-types';
import {WorkError} from './database';
import {cleanRichText,richTextPlain} from './rich-text';
import type {Query} from './postgres-adapter';

function parse(value:unknown):CommentDraft|null{
 if(typeof value!=='string')return null;
 try{return commentDraftSchema.parse(JSON.parse(value));}catch{throw new WorkError('Сохранённый черновик не удалось прочитать. Обратитесь к администратору.',500);}
}
export async function readCommentDraft(q:Query,userId:string,taskId:string){
 commentDraftTaskId.parse(taskId);
 const row=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[commentDraftKey(userId,taskId)])).rows[0];
 return row?parse(row.value):null;
}
export async function listCommentDrafts(q:Query,userId:string):Promise<CommentDraftListItem[]>{
 const prefix=commentDraftPrefix(userId);
 const rows=(await q('SELECT value FROM work.auth_settings WHERE substr(key,1,$1)=$2',[prefix.length,prefix])).rows;
 const drafts=rows.map(r=>parse(r.value)).filter((d):d is CommentDraft=>!!d&&(!!richTextPlain(d.html)||!!d.pending));
 if(!drafts.length)return [];
 const tasks=(await q('SELECT id,title,deleted FROM work.tasks WHERE id=ANY($1::text[])',[drafts.map(d=>d.taskId)])).rows;
 const index=new Map(tasks.map(t=>[t.id,t]));
 return drafts.map(d=>({...d,title:String(index.get(d.taskId)?.title||'Задача без названия'),taskDeleted:!index.has(d.taskId)||!!index.get(d.taskId)?.deleted})).sort((a,b)=>b.updated.localeCompare(a.updated)||a.taskId.localeCompare(b.taskId));
}
export async function saveCommentDraft(q:Query,userId:string,input:unknown):Promise<CommentDraft>{
 const v=commentDraftSaveSchema.parse(input);
 if(v.userId!==userId)throw new WorkError('Учётная запись изменилась. Обновите страницу.',409);
 const html=cleanRichText(v.html),body=richTextPlain(html);
 if(body.length>15000)throw new WorkError('Комментарий слишком длинный.');
 // Match the comment writer's lock order: task, then private draft.
 const task=(await q('SELECT id,deleted FROM work.tasks WHERE id=$1 FOR UPDATE',[v.taskId])).rows[0];
 if(!task)throw new WorkError('Задача не найдена.',404);
 if(task.deleted&&body)throw new WorkError('Задача удалена. Черновик можно скопировать или удалить.',409);
 const key=commentDraftKey(userId,v.taskId);
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
 const before=await readCommentDraft(q,userId,v.taskId);
 const pending=v.pending?{...v.pending,html:cleanRichText(v.pending.html)}:null;
 if(pending&&richTextPlain(pending.html).length>15000)throw new WorkError('Комментарий слишком длинный.');
 const editing=body||pending?v.editing:null,content=body?html:'';
 if(pending?.action==='comment.update'&&(pending.id!==editing?.id||pending.version!==editing.version))throw new WorkError('Запрос правки не соответствует черновику.');
 if(pending?.action==='comment.create'&&editing)throw new WorkError('Запрос нового комментария не соответствует правке.');
 if(editing){
  const comment=(await q('SELECT author,task_id FROM work.comments WHERE id=$1',[editing.id])).rows[0];
  if(!comment||comment.author!==userId||comment.task_id!==v.taskId)throw new WorkError('Можно сохранять правку только своего комментария в этой задаче.',403);
 }
 if(before?.mutationId===v.mutationId){
  if(before.baseVersion===v.version&&before.html===content&&JSON.stringify(before.editing)===JSON.stringify(editing)&&JSON.stringify(before.pending)===JSON.stringify(pending))return before;
  throw new WorkError('Этот запрос уже использован для другого черновика.',409);
 }
 if((before?.version||0)!==v.version)throw new WorkError('Черновик изменён в другой вкладке или на другом устройстве. Ваш текст сохранён локально; сравните версии.',409);
 const next:CommentDraft={taskId:v.taskId,version:v.version+1,baseVersion:v.version,mutationId:v.mutationId,html:content,editing,pending,updated:new Date().toISOString()};
 await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(next)]);
 return next;
}
export async function consumeCommentDraft(q:Query,userId:string,taskId:string,version:number|undefined,html:string,commentId:string,editing:boolean){
 if(version===undefined)return false;
 const key=commentDraftKey(userId,taskId);
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
 const before=await readCommentDraft(q,userId,taskId);
 const pendingMatches=before?.html===''&&before.pending?.id===commentId&&before.pending.html===html&&before.pending.action===(editing?'comment.update':'comment.create');
 if(!before||before.version!==version||before.html!==html&&!pendingMatches||(editing?before.editing?.id!==commentId:before.editing!==null))return false;
 // Keep a versioned tombstone: an old tab must not recreate a sent draft.
 const next:CommentDraft={...before,html:'',editing:null,pending:null,version:before.version+1,baseVersion:before.version,mutationId:crypto.randomUUID(),updated:new Date().toISOString()};
 await q('UPDATE work.auth_settings SET value=$1 WHERE key=$2',[JSON.stringify(next),key]);
 return true;
}
