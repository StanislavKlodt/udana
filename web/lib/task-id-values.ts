import type {Query} from './postgres-adapter';
import type {CustomValue} from './work-types';

export type TaskIdProjection={fields:string[];values:Map<string,Record<string,CustomValue>>};
export function applyTaskIds(values:Record<string,CustomValue>|undefined,fields:Iterable<string>,assigned:Record<string,CustomValue>={}){
 const result={...values};for(const id of fields)delete result[id];return {...result,...assigned};
}
export async function readTaskIds(q:Query,tasks:string[]):Promise<TaskIdProjection>{
 const result:TaskIdProjection={fields:[],values:new Map()};
 if(!(await q("SELECT to_regclass('work.task_id_fields') ready",[])).rows[0].ready)return result;
 result.fields=(await q('SELECT field_id FROM work.task_id_fields',[])).rows.map(r=>String(r.field_id));
 if(!tasks.length||!result.fields.length)return result;
 for(const row of (await q('SELECT task_id,field_id,value FROM work.task_id_values WHERE task_id=ANY($1::text[])',[tasks])).rows){
  const task=String(row.task_id),values=result.values.get(task)||{};values[String(row.field_id)]=String(row.value);result.values.set(task,values);
 }
 return result;
}
