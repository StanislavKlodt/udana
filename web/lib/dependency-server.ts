import {z} from 'zod';
import {database,WorkError,recordActivity} from './work-server';
import {dependencyTypes,dependencyLabel,type DependencyType} from './dependency-types';
const id=z.string().min(1).max(200);
const input=z.object({task_id:id,depends_on:id,type:z.enum(dependencyTypes).optional(),version:z.number().int().positive().optional(),remove:z.boolean().default(false),reverse:z.boolean().default(false)}).refine(v=>!v.remove||!v.reverse,'Нельзя одновременно удалить связь и изменить направление.');
export async function dependencyCommand(payload:Record<string,unknown>,author:string){
 const v=input.parse(payload);if(v.task_id===v.depends_on)throw new WorkError('Задача не может зависеть от себя.');
 await database().transaction(async q=>{
  // Date plans, copy/merge and dependency mutations share this graph lock.
  await q('SELECT pg_advisory_xact_lock(73526503)',[]);
  await q('SELECT pg_advisory_xact_lock(73526502)',[]);
  const existing=(await q('SELECT type,version FROM work.task_dependencies WHERE task_id=$1 AND depends_on=$2 FOR UPDATE',[v.task_id,v.depends_on])).rows[0] as {type:DependencyType;version:number}|undefined;
  const nextVersion=async()=>Number((await q("INSERT INTO work.auth_settings(key,value) VALUES('dependency-version','2') ON CONFLICT(key) DO UPDATE SET value=(work.auth_settings.value::integer+1)::text RETURNING value",[])).rows[0].value);
  if(v.version&&(!existing||existing.version!==v.version))throw new WorkError('Связь уже изменена коллегой. Проверьте новое направление и тип зависимости.',409);
  if(v.remove){if(existing){await q('DELETE FROM work.task_dependencies WHERE task_id=$1 AND depends_on=$2',[v.task_id,v.depends_on]);await recordActivity(q,v.task_id,author,'Удалена зависимость');}return;}
  const valid=(await q('SELECT id FROM work.tasks WHERE id=ANY($1::text[]) AND deleted=0',[[v.task_id,v.depends_on]])).rows;
  if(valid.length!==2)throw new WorkError('Задача не найдена.');
  if(v.reverse){
   if(!existing)throw new WorkError('Связь больше не существует. Обновите данные.',409);
   if(!v.version)throw new WorkError('Обновите связь перед сменой направления.',409);
   if((await q('SELECT 1 FROM work.task_dependencies WHERE task_id=$1 AND depends_on=$2',[v.depends_on,v.task_id])).rows.length)throw new WorkError('Обратная связь уже существует. Проверьте новый граф задач.',409);
   // Test the replacement graph, excluding the old direct edge. Deleting first
   // would be safe transactionally but must never conceal an alternate path.
   const cycle=(await q('WITH RECURSIVE chain AS (SELECT depends_on FROM work.task_dependencies WHERE task_id=$1 AND depends_on<>$2 UNION SELECT d.depends_on FROM work.task_dependencies d JOIN chain c ON d.task_id=c.depends_on WHERE NOT(d.task_id=$1 AND d.depends_on=$2)) SELECT depends_on FROM chain WHERE depends_on=$2',[v.task_id,v.depends_on])).rows;
   if(cycle.length)throw new WorkError('Это направление создаёт замкнутую зависимость. Старая связь сохранена.');
   const type=v.type||existing.type;
   await q('DELETE FROM work.task_dependencies WHERE task_id=$1 AND depends_on=$2',[v.task_id,v.depends_on]);
   await q('INSERT INTO work.task_dependencies(task_id,depends_on,type,version) VALUES($1,$2,$3,$4)',[v.depends_on,v.task_id,type,await nextVersion()]);
   await recordActivity(q,v.task_id,author,'Направление зависимости изменено: задача теперь блокирует связанную задачу · '+dependencyLabel(type));
   await recordActivity(q,v.depends_on,author,'Направление зависимости изменено: задача теперь заблокирована связанной задачей · '+dependencyLabel(type));
   return;
  }
  if(existing){
   if(!v.type||v.type===existing.type)return;
   if(!v.version)throw new WorkError('Связь уже существует. Обновите её перед сменой типа.',409);
   await q('UPDATE work.task_dependencies SET type=$3,version=$4 WHERE task_id=$1 AND depends_on=$2',[v.task_id,v.depends_on,v.type,await nextVersion()]);
   await recordActivity(q,v.task_id,author,'Тип зависимости изменён: '+dependencyLabel(existing.type)+' → '+dependencyLabel(v.type));return;
  }
  const cycle=(await q('WITH RECURSIVE chain AS (SELECT depends_on FROM work.task_dependencies WHERE task_id=$1 UNION SELECT d.depends_on FROM work.task_dependencies d JOIN chain c ON d.task_id=c.depends_on) SELECT depends_on FROM chain WHERE depends_on=$2',[v.depends_on,v.task_id])).rows;
  if(cycle.length)throw new WorkError('Эта связь создаёт замкнутую зависимость.');
  await q('INSERT INTO work.task_dependencies(task_id,depends_on,type,version) VALUES($1,$2,$3,$4)',[v.task_id,v.depends_on,v.type||'FS',await nextVersion()]);
  await recordActivity(q,v.task_id,author,'Добавлена зависимость: '+dependencyLabel(v.type));
 });return {ok:true};
}
