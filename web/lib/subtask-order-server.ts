import {z} from 'zod';
import {database,WorkError} from './database';
import {completeOrder,moveBefore,orderSchema} from './task-order';
import {importedSubtaskOrder} from './subtask-order';
export async function subtaskOrderCommand(p:Record<string,unknown>){
 const id=z.string().min(1).max(200);
 const v=z.object({scope:z.string().startsWith('subtasks:').max(200),id,before:id.nullable(),version:z.number().int().nonnegative()}).parse(p),parent=v.scope.slice(9);
 return database().transaction(async q=>{
  await q('SELECT pg_advisory_xact_lock(73526503)',[]);
  if(!(await q('SELECT id FROM work.tasks WHERE id=$1 AND deleted=0 FOR UPDATE',[parent])).rows.length)throw new WorkError('Родительская задача не найдена.',404);
  const key='task-order:'+v.scope,raw=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];
  const stored=raw?orderSchema.parse(JSON.parse(String(raw.value))):{version:0,ids:[] as string[]};
  if(stored.version!==v.version)throw new WorkError('Порядок подзадач изменён коллегой. Повторите перемещение в обновлённом списке.',409);
  const valid=(await q('SELECT id FROM work.tasks WHERE parent_id=$1 AND deleted=0 ORDER BY created,id',[parent])).rows.map(t=>String(t.id));
  if(!valid.includes(v.id)||v.before!==null&&!valid.includes(v.before))throw new WorkError('Подзадача или позиция больше не входит в этот список.',409);
  const source=(await q("SELECT payload FROM work.asana_sources WHERE object_id=$1 AND kind='task'",[parent])).rows[0];
  let fallback:string[]=[];if(source){try{fallback=importedSubtaskOrder(JSON.parse(String(source.payload)),valid);}catch{}}
  const next={version:stored.version+1,ids:moveBefore(completeOrder(stored.ids,valid,fallback),v.id,v.before)};
  await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(next)]);
  return next;
 });
}
