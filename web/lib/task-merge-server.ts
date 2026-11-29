import {z} from 'zod';
import {database,WorkError} from './work-server';
import type {Task} from './work-types';
import {readTaskMetadata,writeTaskMetadata} from './task-metadata-server';
import {recordTaskUpdate} from './task-history';
import {mergeDependencyPlan,mergeTags,type Dependency} from './task-merge-plan';
const input=z.object({id:z.string().min(1).max(200),target_id:z.string().min(1).max(200),version:z.number().int().positive(),targetVersion:z.number().int().positive(),operationId:z.string().uuid()});
export async function mergeTask(payload:Record<string,unknown>,author:string){
 const v=input.parse(payload);if(v.id===v.target_id)throw new WorkError('Нельзя объединить задачу с самой собой.');
 return database().transaction(async q=>{
  // Same order as completion/copy; protects hierarchy and all dependency mutations.
  await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
  const key='task-merge:'+v.operationId,signature=JSON.stringify({...v,author});
  const previous=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];
  if(previous){if(previous.value!==signature)throw new WorkError('Этот запрос объединения уже использован.',409);return {id:v.target_id,sourceId:v.id};}
  const tasks=(await q('SELECT * FROM work.tasks WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[v.id,v.target_id]])).rows as unknown as Task[];
  const source=tasks.find(t=>t.id===v.id),target=tasks.find(t=>t.id===v.target_id);
  if(!source||!target||source.deleted||target.deleted)throw new WorkError('Задача не найдена или удалена.',404);
  if(source.version!==v.version||target.version!==v.targetVersion)throw new WorkError('Одна из задач уже изменена коллегой. Проверьте новые данные перед объединением.',409);
  const metadata=await readTaskMetadata(q,tasks),beforeSource=metadata.get(source.id)||{},beforeTarget=metadata.get(target.id)||{};
  if(beforeSource.mergedInto||beforeTarget.mergedInto)throw new WorkError('Эта задача уже закрыта как дубликат. Выберите основную задачу.',409);
  const tags=mergeTags(source.tags,target.tags);if(tags.length>500)throw new WorkError('Общие теги превышают допустимую длину. Сократите теги перед объединением.');
  const collaborators=[...new Set([...(beforeTarget.collaborators||[]),...(beforeSource.collaborators||[])])];
  if(collaborators.length>100)throw new WorkError('В объединённой задаче слишком много участников.');
  const edges=(await q('SELECT * FROM work.task_dependencies',[])).rows as unknown as Dependency[];
  let plan:Dependency[];try{plan=mergeDependencyPlan(edges,source.id,target.id);}catch(e){throw new WorkError(e instanceof Error?e.message:'Не удалось объединить зависимости.');}
  await q('DELETE FROM work.task_dependencies WHERE task_id=$1 OR depends_on=$1',[source.id]);
  for(const edge of plan.filter(e=>e.task_id===target.id||e.depends_on===target.id))await q('INSERT INTO work.task_dependencies(task_id,depends_on,type) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[edge.task_id,edge.depends_on,edge.type||'FS']);
  await q("INSERT INTO work.task_reactions(task_id,target_id,member_id,emoji) SELECT $2,$2,member_id,emoji FROM work.task_reactions WHERE task_id=$1 AND target_id=$1 AND emoji='👍' ON CONFLICT DO NOTHING",[source.id,target.id]);
  const afterSource={...beforeSource,mergedInto:target.id},afterTarget={...beforeTarget,collaborators,mergedFrom:[...new Set([...(beforeTarget.mergedFrom||[]),source.id])]};
  await writeTaskMetadata(q,source.id,afterSource);await writeTaskMetadata(q,target.id,afterTarget);
  const now=new Date().toISOString();
  await q('UPDATE work.tasks SET completed=1,version=version+1,updated=$2 WHERE id=$1',[source.id,now]);
  await q('UPDATE work.tasks SET tags=$2,version=version+1,updated=$3 WHERE id=$1',[target.id,tags,now]);
  // Does not trigger recurring completion or move descriptions, subtasks, files, comments/projects.
  await recordTaskUpdate(q,source,{completed:1,mergedInto:target.id},beforeSource,afterSource,author,'Задача закрыта как дубликат');
  await recordTaskUpdate(q,target,{tags,collaborators,mergedFrom:afterTarget.mergedFrom},beforeTarget,afterTarget,author,'Добавлены данные из объединённой задачи');
  await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[key,signature]);
  return {id:target.id,sourceId:source.id};
 });
}
