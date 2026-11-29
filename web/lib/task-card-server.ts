import {z} from 'zod';
import {database,WorkError,activity,recordActivity} from './work-server';
import {cleanRichText,richTextPlain} from './rich-text';
import type {Task,CustomField} from './work-types';
import {validateCustomValues} from './custom-field-validation';
import {shouldNotifyField} from './custom-field-notifications';
import {commentCommand} from './comment-server';
import {repeatRuleSchema,resolveRepeatRule,nextOccurrence} from './recurrence';
import {readTaskMetadata,writeTaskMetadata,type TaskMetadata} from './task-metadata-server';
import {copyOptionsSchema} from './task-copy-options';
import {copyTaskTree} from './task-copy-server';
import {recordTaskUpdate} from './task-history';
import {mergeTask} from './task-merge-server';
import {configureSchedule,ScheduleError,validTimeZone} from './task-schedule';
import {planDependentDates,applyDependentDates} from './dependency-schedule-server';
import {dependencyCommand} from './dependency-server';
const id=z.string().min(1).max(200);
export const taskDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s).nullable();
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional();
const extras=z.object({start:taskDate.optional(),startTime:clock,timeZone:z.string().max(100).refine(validTimeZone).nullable().optional(),dueTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),repeat:z.enum(['none','daily','weekly','monthly','yearly','periodic','custom']).optional(),repeatRule:repeatRuleSchema.nullable().optional(),kind:z.enum(['default_task','milestone','approval']).optional(),approval:z.enum(['pending','approved','changes','rejected']).optional(),collaborators:z.array(id).max(100).optional(),descriptionHtml:z.string().max(60000).nullable().optional(),customValues:z.record(z.union([z.string().max(3000),z.number().finite(),z.array(id).max(100),z.null()])).refine(v=>Object.keys(v).length<=100).optional()});
function configureRepeat(meta:TaskMetadata,due:string|null,patch:TaskMetadata){
 if(!meta.repeat||meta.repeat==='none'){meta.repeatRule=null;return;}
 if(!due)throw new WorkError('Для повторения укажите срок выполнения.');
 if(patch.repeat&&patch.repeatRule===undefined)meta.repeatRule=null;
 if(meta.repeat==='custom'&&!meta.repeatRule)throw new WorkError('Настройте период повторения.');
 meta.repeatRule=resolveRepeatRule(meta.repeat,due,meta.repeatRule);
 if(meta.repeatRule?.until&&meta.repeatRule.until<due)throw new WorkError('Повторение не может закончиться раньше текущего срока.');
}
function schedule(meta:TaskMetadata,due:string|null,patch:Record<string,unknown>){try{configureSchedule(meta,due,patch);}catch(e){if(e instanceof ScheduleError)throw new WorkError(e.message);throw e;}}
const fields=z.object({title:z.string().trim().max(300),description:z.string().max(30000),assignee:id.nullable(),due:taskDate,completed:z.number().int().min(0).max(1),priority:z.enum(['low','normal','high']),tags:z.string().max(500),parent_id:id.nullable(),deleted:z.number().int().min(0).max(1)}).partial().merge(extras);
export const taskCreateInputSchema=fields.omit({completed:true,deleted:true}).extend({title:z.string().trim().max(300),draft:z.boolean().optional(),id:z.string().uuid().optional(),project_id:id.nullable().optional(),section_id:id.nullable().optional()});
export function prepareNewTask(v:z.infer<typeof taskCreateInputSchema>,meta:TaskMetadata=extras.parse(v)){
 if(!v.title&&!v.draft)throw new WorkError('Введите название задачи.');
 configureRepeat(meta,v.due||null,meta);schedule(meta,v.due||null,v);
 if(meta.descriptionHtml){meta.descriptionHtml=cleanRichText(meta.descriptionHtml);v.description=richTextPlain(meta.descriptionHtml);}
 if(v.description&&v.description.length>30000)throw new WorkError('Описание слишком длинное.');
 return meta;
}
export async function taskCreate(p:Record<string,unknown>,author:string){return database().transaction(q=>taskCreateInTransaction(q,p,author));}
export async function taskCreateInTransaction(q:import('./postgres-adapter').Query,p:Record<string,unknown>,author:string){
 const v=taskCreateInputSchema.parse(p);
 if(!v.title&&!v.draft)throw new WorkError('Введите название задачи.');
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 const tid=v.id||crypto.randomUUID(),now=new Date().toISOString();
 const result=await (async()=>{
  const existing=(await q('SELECT id,author FROM work.tasks WHERE id=$1',[tid])).rows[0];
  if(existing){if(existing.author!==author)throw new WorkError('Этот идентификатор уже занят.',409);return false;}
  if(v.parent_id)await q('SELECT pg_advisory_xact_lock(73526503)',[]);
  if(v.parent_id&&!((await q('SELECT id FROM work.tasks WHERE id=$1 AND deleted=0',[v.parent_id])).rows.length))throw new WorkError('Родительская задача не найдена.');
  if(v.assignee&&!((await q('SELECT id FROM work.members WHERE id=$1',[v.assignee])).rows.length))throw new WorkError('Исполнитель не найден.');
  let section=v.section_id;
  if(v.project_id){const rows=(await q('SELECT id FROM work.sections WHERE project_id=$1 AND ($2::text IS NULL OR id=$2) ORDER BY position LIMIT 1',[v.project_id,section||null])).rows;if(!rows.length)throw new WorkError('Раздел не принадлежит проекту.');section=String(rows[0].id);}
  const meta=extras.parse(v);if(meta.collaborators){const valid=(await q('SELECT id FROM work.members WHERE id=ANY($1::text[])',[meta.collaborators])).rows;if(valid.length!==new Set(meta.collaborators).size)throw new WorkError('Участник не найден.');meta.collaborators=[...new Set(meta.collaborators)];}
  if(meta.customValues)await validateCustomValues(q,meta.customValues);
  prepareNewTask(v,meta);
  const inserted=await q('INSERT INTO work.tasks (id,title,description,assignee,due,priority,tags,parent_id,author,created,updated) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) ON CONFLICT(id) DO NOTHING RETURNING id',[tid,v.title,v.description||'',v.assignee||null,v.due||null,v.priority||'normal',v.tags||'',v.parent_id||null,author,now]);
  if(!inserted.rows.length)return false;
  if(v.project_id)await q('INSERT INTO work.task_projects(task_id,project_id,section_id) VALUES($1,$2,$3)',[tid,v.project_id,section]);
  if(Object.keys(meta).length)await q('INSERT INTO work.task_extras(task_id,payload) VALUES($1,$2)',[tid,JSON.stringify(meta)]);
  await recordActivity(q,tid,author,'Создана задача');return true;
 })();
 return {id:tid,created:result};
}
export async function taskUpdate(p:Record<string,unknown>,author:string,preview=false){
 return database().transaction(q=>taskUpdateInTransaction(q,p,author,preview));
}
export async function taskUpdateInTransaction(q:import('./postgres-adapter').Query,p:Record<string,unknown>,author:string,preview=false){
 const dateEdits=z.array(z.object({id,version:z.number().int().positive(),due:taskDate.refine(v=>v!==null) as z.ZodType<string>,start:taskDate}).strict()).max(1000).refine(v=>new Set(v.map(e=>e.id)).size===v.length,'Задача повторяется в ручном плане.');
 const v=fields.extend({id,version:z.number().int().positive(),dependencyProject:id.optional(),dependencyPreview:z.string().regex(/^[a-f0-9]{64}$/).optional(),dependencyEdits:dateEdits.optional(),keepDependentDates:z.boolean().optional(),scheduleVersions:z.record(z.number().int().positive()).refine(v=>Object.keys(v).length<=10000).optional()}).parse(p);
 const {id:tid,version,dependencyProject,dependencyPreview,dependencyEdits,keepDependentDates,scheduleVersions,...patch}=v;
 if(keepDependentDates&&(!dependencyPreview||preview))throw new WorkError('Сначала проверьте план перед сохранением только выбранной задачи.');
 if(dependencyEdits?.length&&!preview&&!dependencyPreview)throw new WorkError('Сначала проверьте ручной план переноса.');
 const rootEdit=dependencyEdits?.find(e=>e.id===tid);if(rootEdit){patch.due=rootEdit.due;patch.start=rootEdit.start;if(!rootEdit.start)patch.startTime=null;}
 if(!Object.keys(patch).length)throw new WorkError('Нет изменений.');
 if(preview&&v.due===undefined&&v.start===undefined)throw new WorkError('Укажите изменение срока или начала задачи.');
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 const now=new Date().toISOString();
  if(v.parent_id!==undefined||v.completed!==undefined||v.deleted!==undefined)await q('SELECT pg_advisory_xact_lock(73526503)',[]);
  if(v.completed!==undefined||v.due!==undefined||v.start!==undefined||v.deleted!==undefined)await q('SELECT pg_advisory_xact_lock(73526502)',[]);
  const t=(await q('SELECT * FROM work.tasks WHERE id=$1 FOR UPDATE',[tid])).rows[0] as unknown as Task;
  if(!t)throw new WorkError('Задача не найдена.',404);if(t.version!==version)throw new WorkError('Задача уже изменена коллегой. Ваш текст сохранён; проверьте изменения перед повторным сохранением.',409);
  if(v.assignee&&!((await q('SELECT id FROM work.members WHERE id=$1',[v.assignee])).rows.length))throw new WorkError('Исполнитель не найден.');
  const metadata=(await readTaskMetadata(q,[t])).get(tid)||{};
  const metaPatch=extras.parse(patch),meta:TaskMetadata={...metadata,...metaPatch};
  let valueFields:Map<string,CustomField>|undefined;
  if(metaPatch.customValues){
   valueFields=await validateCustomValues(q,metaPatch.customValues,metadata.customValues);
   meta.customValues={...metadata.customValues,...metaPatch.customValues};
  }
  if(meta.collaborators){const valid=(await q('SELECT id FROM work.members WHERE id=ANY($1::text[])',[meta.collaborators])).rows;if(valid.length!==new Set(meta.collaborators).size)throw new WorkError('Участник не найден.');meta.collaborators=[...new Set(meta.collaborators)];}
  const effectiveDue=patch.due===undefined?t.due:patch.due;
  configureRepeat(meta,effectiveDue,metaPatch);
  schedule(meta,effectiveDue,patch);
  if(v.parent_id){
   await q('SELECT pg_advisory_xact_lock(73526503)',[]);
   const ancestry=await q('WITH RECURSIVE parents AS (SELECT id,parent_id FROM work.tasks WHERE id=$1 UNION SELECT t.id,t.parent_id FROM work.tasks t JOIN parents p ON t.id=p.parent_id) SELECT id FROM parents WHERE id=$2',[v.parent_id,tid]);
   if(ancestry.rows.length)throw new WorkError('Задача не может стать собственной подзадачей.');
   if(!(await q('SELECT id FROM work.tasks WHERE id=$1 AND deleted=0',[v.parent_id])).rows.length)throw new WorkError('Родительская задача не найдена.');
  }
  if(v.descriptionHtml!==undefined){meta.descriptionHtml=v.descriptionHtml===null?null:cleanRichText(v.descriptionHtml);patch.description=richTextPlain(meta.descriptionHtml||'');}
  else if(v.description!==undefined){meta.descriptionHtml=null;metaPatch.descriptionHtml=null;}
  if(typeof patch.description==='string'&&patch.description.length>30000)throw new WorkError('Описание слишком длинное.');
  const plan=v.due!==undefined||v.start!==undefined?await planDependentDates(q,t,effectiveDue,meta,patch,dependencyProject,scheduleVersions,dependencyEdits):null;
  if(dependencyEdits?.length&&!plan)throw new WorkError('Ручной план должен содержать изменение срока.');
  if(preview)return plan!.preview;
  if(dependencyPreview&&plan?.preview.signature!==dependencyPreview)throw new WorkError('План переноса уже изменился. Проверьте новый список сроков перед сохранением.',409);
  const shifted=plan&&!keepDependentDates?await applyDependentDates(q,plan,author):[];
  const base=Object.entries(patch).filter(([k])=>!Object.keys(extras.shape).includes(k));
  const updated=(await q(`UPDATE work.tasks SET ${base.map(([k],i)=>k+'=$'+(i+3)).join(',')}${base.length?',':''}version=version+1,updated=$2 WHERE id=$1 RETURNING version`,[tid,now,...base.map(([,value])=>value)])).rows[0];
  await writeTaskMetadata(q,tid,meta);
  let repeatedId:string|undefined;
  if(v.completed===1&&!t.completed&&!(v.deleted??t.deleted)&&!meta.mergedInto&&!meta.repeatNextId&&meta.repeatRule&&effectiveDue){
   const nextDue=nextOccurrence(meta.repeatRule,effectiveDue,now,meta.repeatOccurrence||1);
   if(nextDue){repeatedId=crypto.randomUUID();await copyTaskTree(q,tid,repeatedId,author,copyOptionsSchema.parse({assignee:true,collaborators:true,dates:true}),{title:v.title??t.title,due:nextDue,meta,recurring:true});meta.repeatNextId=repeatedId;await writeTaskMetadata(q,tid,meta);}
  }
  const onlyCustom=Object.keys(patch).every(key=>key==='customValues');
  const notifyCustom=Object.entries(metaPatch.customValues||{}).some(([key,value])=>shouldNotifyField(valueFields?.get(key),metadata.customValues?.[key],value));
  const recipients=onlyCustom?(notifyCustom?[...(t.assignee?[t.assignee]:[]),...(meta.collaborators||[])]:[]):undefined;
  await recordTaskUpdate(q,t,patch,metadata,meta,author,v.deleted===1?'Задача перемещена в корзину':v.deleted===0?'Задача восстановлена':v.completed===1?'Задача завершена':v.completed===0?'Задача возвращена в работу':v.assignee!==undefined?'Изменён исполнитель':v.collaborators!==undefined?'Изменены участники':'Задача обновлена',recipients);
  return {ok:true,version:updated.version,repeatedId,shifted};
}
export async function taskCardCommand(action:string,p:Record<string,unknown>,author:string):Promise<unknown|undefined>{
 const db=database();
 if(action.startsWith('comment.'))return commentCommand(action,p,author);
 if(action==='task.merge')return mergeTask(p,author);
 if(action==='task.create')return taskCreate(p,author);
 if(action==='task.update')return taskUpdate(p,author);
 if(action==='task.schedule-preview')return taskUpdate(p,author,true);
 if(action==='task.touch'){const v=z.object({id}).parse(p);if(!await db.prepare('SELECT id FROM tasks WHERE id=?').bind(v.id).first())throw new WorkError('Задача не найдена.',404);return {ok:true};}
 if(action==='task.file'){const v=z.object({id,deleted:z.number().int().min(0).max(1)}).parse(p);const f=await db.prepare('SELECT task_id FROM task_files WHERE id=?').bind(v.id).first<{task_id:string}>();if(!f)throw new WorkError('Вложение не найдено.',404);await db.prepare('UPDATE task_files SET deleted=? WHERE id=?').bind(v.deleted,v.id).run();await activity(f.task_id,author,v.deleted?'Вложение убрано':'Вложение восстановлено');return {ok:true};}
 if(action==='task.dependency')return dependencyCommand(p,author);
 if(action==='task.unlink'){const v=z.object({task_id:id,project_id:id}).parse(p);await db.prepare('DELETE FROM task_projects WHERE task_id=? AND project_id=?').bind(v.task_id,v.project_id).run();await activity(v.task_id,author,'Задача убрана из проекта');return {ok:true};}
 if(action==='task.reaction'){
  const v=z.object({task_id:id,target_id:id,emoji:z.enum(['👍','👀','🙌','❤️','🎉','🚀','⭐']),active:z.boolean()}).parse(p);
  return db.transaction(async q=>{
   if(!(await q('SELECT id FROM work.tasks WHERE id=$1 AND deleted=0 FOR UPDATE',[v.task_id])).rows.length)throw new WorkError('Задача не найдена.');
   if(v.target_id!==v.task_id&&!(await q('SELECT c.id FROM work.comments c LEFT JOIN work.comment_states s ON s.comment_id=c.id WHERE c.id=$1 AND c.task_id=$2 AND COALESCE(s.deleted,0)=0',[v.target_id,v.task_id])).rows.length)throw new WorkError('Комментарий не найден.');
   await q(v.active?'INSERT INTO work.task_reactions(task_id,target_id,member_id,emoji) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING':'DELETE FROM work.task_reactions WHERE task_id=$1 AND target_id=$2 AND member_id=$3 AND emoji=$4',[v.task_id,v.target_id,author,v.emoji]);return {ok:true};
  });
 }
 if(action==='task.duplicate'){
  const v=z.object({id,newId:z.string().uuid().optional(),title:z.string().trim().min(1).max(300).optional(),options:copyOptionsSchema.optional()}).parse(p),tid=v.newId||crypto.randomUUID();
  return db.transaction(async q=>{await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);await q('SELECT pg_advisory_xact_lock(73526503)',[]);const key='task-copy:'+tid,signature=JSON.stringify({source:v.id,author,title:v.title,options:v.options});const previous=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];if(previous){if(previous.value!==signature)throw new WorkError('Параметры копии уже изменились.',409);return {id:tid};}if((await q('SELECT id FROM work.tasks WHERE id=$1',[tid])).rows.length)throw new WorkError('Этот идентификатор уже занят.',409);const result=await copyTaskTree(q,v.id,tid,author,v.options||copyOptionsSchema.parse({assignee:true,collaborators:true,dates:true}),{title:v.title});await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[key,signature]);return result;});
 }
 return undefined;
}
