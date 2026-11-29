import {z} from 'zod';
import {database,WorkError,recordActivity} from './work-server';
import {cleanRichText,richTextPlain} from './rich-text';
import type {Query} from './postgres-adapter';
import {consumeCommentDraft} from './comment-draft-server';
import {commentDraftHtmlLimit} from './comment-draft-types';
const id=z.string().min(1).max(200);
async function revision(q:Query,cid:string,version:number,action:string,body:string,html:string,editor:string,created:string,mutationId:string|null=null,baseVersion:number|null=null){
 await q('INSERT INTO work.comment_revisions(comment_id,version,action,body,html,editor,created,mutation_id,base_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(comment_id,version) DO NOTHING',[cid,version,action,body,html,editor,created,mutationId,baseVersion]);
}
export async function commentCommand(action:string,p:Record<string,unknown>,author:string){
 if(!['comment.create','comment.update','comment.delete'].includes(action))return undefined;
 return database().transaction(q=>commentInTransaction(q,action,p,author));
}
export async function commentInTransaction(q:Query,action:string,p:Record<string,unknown>,author:string){
 if(!['comment.create','comment.update','comment.delete'].includes(action))return undefined;
 const v=z.object({task_id:id,id:id.optional(),body:z.string().max(15000).default(''),html:z.string().max(commentDraftHtmlLimit).optional(),version:z.number().int().positive().optional(),mutationId:z.string().uuid().optional(),draftVersion:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-1).optional(),draftUserId:id.optional()}).parse(p);
 if(v.draftUserId!==undefined&&v.draftUserId!==author)throw new WorkError('Учётная запись изменилась. Ваш черновик остался у прежнего пользователя.',409);
 const html=v.html?cleanRichText(v.html):'',body=html?richTextPlain(html):v.body.trim();
 if(action!=='comment.delete'&&!body)throw new WorkError('Введите комментарий.');
 if(body.length>15000)throw new WorkError('Комментарий слишком длинный.');
 const cid=action==='comment.create'?(v.id?z.string().uuid().parse(v.id):crypto.randomUUID()):v.id;
 if(!cid)throw new WorkError('Комментарий не найден.');
  if(!(await q('SELECT id FROM work.tasks WHERE id=$1 AND deleted=0 FOR UPDATE',[v.task_id])).rows.length)throw new WorkError('Задача не найдена.');
  const now=new Date().toISOString();
  const finish=async<T extends Record<string,unknown>>(result:T):Promise<T&{draftCleared?:boolean}>=>v.draftVersion===undefined||action==='comment.delete'?result:{...result,draftCleared:await consumeCommentDraft(q,author,v.task_id,v.draftVersion,html,cid,action==='comment.update')};
  if(action==='comment.create'){
   const inserted=await q('INSERT INTO work.comments(id,task_id,author,body,created) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING RETURNING id',[cid,v.task_id,author,body,now]);
   if(!inserted.rows.length){
    const previous=(await q('SELECT c.task_id,c.author,c.body,f.html,COALESCE(s.version,1) AS version FROM work.comments c LEFT JOIN work.comment_formats f ON f.comment_id=c.id LEFT JOIN work.comment_states s ON s.comment_id=c.id WHERE c.id=$1',[cid])).rows[0];
    if(previous?.task_id!==v.task_id||previous?.author!==author)throw new WorkError('Этот идентификатор комментария уже занят.',409);
    const original=(await q('SELECT body,html FROM work.comment_revisions WHERE comment_id=$1 AND version=1',[cid])).rows[0]||previous;
    if(original.body!==body||(original.html||'')!==html)throw new WorkError('Комментарий уже сохранён с другим текстом. Обновите задачу перед новой отправкой.',409);
    return finish({id:cid,version:Number(previous.version)});
   }
   await q('INSERT INTO work.comment_states(comment_id) VALUES($1)',[cid]);
   await q('INSERT INTO work.comment_formats(comment_id,html) VALUES($1,$2)',[cid,html]);
   await revision(q,cid,1,'created',body,html,author,now);
   await recordActivity(q,v.task_id,author,'Добавлен комментарий: '+body.slice(0,400));
   return finish({id:cid,version:1});
  }
  const existing=(await q('SELECT c.* FROM work.comments c WHERE c.id=$1 AND c.task_id=$2 FOR UPDATE',[cid,v.task_id])).rows[0];
  if(!existing)throw new WorkError('Комментарий не найден.',404);
  if(existing.author!==author)throw new WorkError('Можно изменять и удалять только свой комментарий.',403);
  if(!v.version||!v.mutationId)throw new WorkError('Обновите страницу перед изменением комментария. Черновик сохранён.',409);
  await q('INSERT INTO work.comment_states(comment_id) VALUES($1) ON CONFLICT DO NOTHING',[cid]);
  const state=(await q('SELECT version,deleted FROM work.comment_states WHERE comment_id=$1 FOR UPDATE',[cid])).rows[0];
  const currentVersion=Number(state.version),currentHtml=String((await q('SELECT html FROM work.comment_formats WHERE comment_id=$1',[cid])).rows[0]?.html||'');
  const kind=action==='comment.delete'?'deleted':'edited';
  await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[v.mutationId]);
  const previous=(await q('SELECT comment_id,version,action,body,html,editor,base_version FROM work.comment_revisions WHERE mutation_id=$1',[v.mutationId])).rows[0];
  if(previous){
   if(previous.comment_id!==cid||previous.editor!==author||previous.action!==kind||Number(previous.base_version)!==v.version||(kind==='edited'&&(previous.body!==body||previous.html!==html)))throw new WorkError('Этот запрос уже использован для другой правки.',409);
   return finish({id:cid,version:Number(previous.version),deleted:kind==='deleted',replayed:true});
  }
  if(state.deleted)throw new WorkError('Комментарий уже удалён. Ваш черновик сохранён; его можно отправить отдельно.',409);
  if(currentVersion!==v.version)throw new WorkError('Комментарий уже изменён в другой вкладке. Ваш черновик сохранён; сравните его с новой версией.',409);
  await revision(q,cid,currentVersion,'baseline',String(existing.body),currentHtml,author,now);
  const next=currentVersion+1;
  if(kind==='deleted')await q('DELETE FROM work.task_reactions WHERE target_id=$1',[cid]);
  else{
   await q('UPDATE work.comments SET body=$1 WHERE id=$2',[body,cid]);
   await q('INSERT INTO work.comment_formats(comment_id,html) VALUES($1,$2) ON CONFLICT(comment_id) DO UPDATE SET html=excluded.html',[cid,html]);
  }
  await q('UPDATE work.comment_states SET version=$1,updated=$2,deleted=$3 WHERE comment_id=$4',[next,now,kind==='deleted'?1:0,cid]);
  await revision(q,cid,next,kind,kind==='deleted'?String(existing.body):body,kind==='deleted'?currentHtml:html,author,now,v.mutationId,v.version);
  const event=await recordActivity(q,v.task_id,author,kind==='deleted'?'Комментарий удалён':'Изменён комментарий: '+body.slice(0,400));
  await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',['comment-history-event:'+event,cid]);
  return finish({id:cid,version:next,deleted:kind==='deleted'});
}
