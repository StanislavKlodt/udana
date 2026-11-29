import {z} from 'zod';
import {database,WorkError} from './database';
import {completeOrder,moveBefore,orderSchema} from './task-order';
import importedOrder from '../app/work/project-task-order.json';
import {subtaskOrderCommand} from './subtask-order-server';
const id=z.string().min(1).max(200);
const commandSchema=z.object({scope:id,id,before:id.nullable(),version:z.number().int().nonnegative(),section_id:id.optional()});
export async function orderCommand(action:string,p:Record<string,unknown>,user:string){
 if(action!=='task.order'&&action!=='section.order')return undefined;
 if(action==='task.order'&&typeof p.scope==='string'&&p.scope.startsWith('subtasks:'))return subtaskOrderCommand(p);
 const v=commandSchema.parse(p),db=database();
 return db.transaction(async q=>{
  const project=await q('SELECT id FROM work.projects WHERE id=$1 FOR UPDATE',[v.scope]);
  const isProject=project.rows.length>0;
  if(!isProject&&action==='section.order')throw new WorkError('Проект не найден.',404);
  let assignee=user;
  if(!isProject){
   if(v.scope!=='mine'&&!v.scope.startsWith('person-tasks:'))throw new WorkError('Этот список не поддерживает ручной порядок.');
   if(v.scope.startsWith('person-tasks:'))assignee=v.scope.slice(13);
   const lock=await q('SELECT id FROM work.members WHERE id=$1 FOR UPDATE',[user]);
   const person=await q('SELECT id FROM work.members WHERE id=$1',[assignee]);
   if(!lock.rows.length||!person.rows.length)throw new WorkError('Участник не найден.',404);
  }
  const section=action==='section.order';
  const key=section?'section-order:project:'+v.scope:isProject?'task-order:project:'+v.scope:'task-order:user:'+user+':'+v.scope;
  const rows=await q('SELECT value FROM work.auth_settings WHERE key=$1',[key]);
  let stored={version:0,ids:[] as string[]};if(rows.rows.length)stored=orderSchema.parse(JSON.parse(String(rows.rows[0].value)));
  if(stored.version!==v.version)throw new WorkError('Порядок уже изменён коллегой. Список обновлён; повторите перемещение.',409);
  const result=section?await q('SELECT id FROM work.sections WHERE project_id=$1 ORDER BY position,id',[v.scope]):isProject?await q('SELECT t.id FROM work.tasks t JOIN work.task_projects l ON l.task_id=t.id WHERE l.project_id=$1 AND t.deleted=0 ORDER BY t.created DESC,t.id',[v.scope]):await q('SELECT id FROM work.tasks WHERE assignee=$1 AND deleted=0 ORDER BY created DESC,id',[assignee]);
  const valid=result.rows.map(r=>String(r.id));
  if(!valid.includes(v.id)||v.before!==null&&!valid.includes(v.before))throw new WorkError('Задача или позиция больше не входит в этот список.',409);
  if(v.section_id){
   if(!isProject||section)throw new WorkError('Раздел доступен только для задач проекта.');
   if(!(await q('SELECT id FROM work.sections WHERE id=$1 AND project_id=$2',[v.section_id,v.scope])).rows.length)throw new WorkError('Раздел не принадлежит проекту.');
   await q('UPDATE work.task_projects SET section_id=$1 WHERE task_id=$2 AND project_id=$3',[v.section_id,v.id,v.scope]);
  }
  const fallback=isProject&&!section?(importedOrder as Record<string,string[]>)[v.scope]||[]:[];
  const next={version:stored.version+1,ids:moveBefore(completeOrder(stored.ids,valid,fallback),v.id,v.before)};
  if(section)for(const [position,sid] of next.ids.entries())await q('UPDATE work.sections SET position=$1 WHERE id=$2 AND project_id=$3',[position,sid,v.scope]);
  await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(next)]);
  return next;
 });
}
