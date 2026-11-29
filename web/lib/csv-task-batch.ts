import type {Query} from './postgres-adapter';
import {WorkError} from './database';
import type {CsvImportContext,CsvPlannedTask} from './csv-import-plan';
import {csvImportUuid} from './csv-import-plan';
import {taskCreateInputSchema,prepareNewTask} from './task-card-server';
import {validCustomValue} from './custom-field-validation';
import {readImportedTaskMetadata,mergeTaskMetadata} from './task-metadata-server';
import type {CustomField,Task} from './work-types';
// One transaction is still owned by the importer. Batching changes round trips,
// not atomicity, history, notifications or the final task-added rule snapshot.
export async function insertCsvTaskBatch(q:Query,tasks:CsvPlannedTask[],context:CsvImportContext,defs:Map<string,CustomField>,author:string,now:string,importId:string,aggregate?:{member:string;day:string},progress?:(processed:number,total:number)=>Promise<void>){
 const members=new Set(context.members.map(m=>m.id));
 const prepared=tasks.map((t,index)=>{
  const parent=t.parentIndex===null?null:tasks[t.parentIndex].id;
  const v=taskCreateInputSchema.parse({id:t.id,title:t.title,description:t.description,assignee:t.assignee,collaborators:t.collaborators,due:t.due,start:t.start,parent_id:parent,kind:t.kind,tags:t.tags,priority:t.priority});
  if(v.assignee&&!members.has(v.assignee)||v.collaborators?.some(id=>!members.has(id)))throw new WorkError('Участник больше не найден.',409);
  const meta=prepareNewTask(v);
  for(const [id,value] of Object.entries(t.customValues)){
   const field=defs.get(id);if(!field||!validCustomValue(field,value))throw new WorkError('Значение импортируемого поля больше не допустимо.',409);
   if(field.type==='people'&&Array.isArray(value)&&value.some(id=>!members.has(id)))throw new WorkError('Участник поля не найден.',409);
  }
  return {id:t.id,title:v.title,description:v.description||'',assignee:v.assignee||null,due:v.due||null,priority:v.priority||'normal',tags:v.tags||'',parent_id:parent,completed:t.completed?1:0,index,meta:{descriptionHtml:null,...meta,customValues:t.customValues,...(t.completed?{completedAt:t.completedAt||now}:{}),...(t.kind==='approval'?{approval:t.completed?'approved' as const:'pending' as const}:{})},event:crypto.randomUUID(),estimate:t.estimate,actual:t.actualMilliseconds};
 });
 // Preserve the ordinary creation path even for orphan imported source records.
 // Typical native IDs have no sources; avoid reading/merging metadata per task.
 const sourceIds=new Set((await q("SELECT object_id FROM work.asana_sources WHERE kind='task' AND object_id=ANY($1::text[])",[prepared.map(t=>t.id)])).rows.map(r=>String(r.object_id)));
 if(sourceIds.size){const imported=await readImportedTaskMetadata(q,prepared.filter(t=>sourceIds.has(t.id)).map(t=>({...t,author,created:now,updated:now,deleted:0,version:1}) as unknown as Task));for(const t of prepared)if(sourceIds.has(t.id)){const previous=imported.get(t.id)||{};t.meta={...mergeTaskMetadata(previous,{...t.meta,descriptionHtml:previous.descriptionHtml??null}),customValues:t.meta.customValues} as typeof t.meta;}}
 for(let offset=0;offset<prepared.length;offset+=500){const batch=prepared.slice(offset,offset+500);
  await q(`INSERT INTO work.tasks(id,title,description,assignee,due,priority,tags,parent_id,completed,author,created,updated)
   SELECT x.id,x.title,x.description,x.assignee,x.due,x.priority,x.tags,x.parent_id,x.completed,$2,$3,$3
   FROM jsonb_to_recordset($1::jsonb) AS x(id text,title text,description text,assignee text,due text,priority text,tags text,parent_id text,completed integer)`,[JSON.stringify(batch.map(t=>({id:t.id,title:t.title,description:t.description,assignee:t.assignee,due:t.due,priority:t.priority,tags:t.tags,parent_id:t.parent_id,completed:t.completed}))),author,now]);
  await q(`INSERT INTO work.task_extras(task_id,payload) SELECT x.id,x.payload FROM jsonb_to_recordset($1::jsonb) AS x(id text,payload text)`,[JSON.stringify(batch.map(t=>({id:t.id,payload:JSON.stringify(t.meta)})))]);
  await q(`INSERT INTO work.events(id,task_id,author,body,created) SELECT x.event,x.id,$2,'Создана задача',$3 FROM jsonb_to_recordset($1::jsonb) AS x(event text,id text)`,[JSON.stringify(batch.map(t=>({id:t.id,event:t.event}))),author,now]);
  await q(`INSERT INTO work.inbox(event_id,user_id) SELECT x.event,m.id FROM jsonb_to_recordset($1::jsonb) AS x(event text) CROSS JOIN work.members m WHERE m.id<>$2`,[JSON.stringify(batch.map(t=>({event:t.event}))),author]);
  const estimates=batch.filter(t=>t.estimate!==undefined);if(estimates.length)await q(`INSERT INTO work.time_estimates(task_id,minutes,version) SELECT x.id,x.minutes,1 FROM jsonb_to_recordset($1::jsonb) AS x(id text,minutes integer)`,[JSON.stringify(estimates.map(t=>({id:t.id,minutes:t.estimate})))]);
  const actual=batch.filter(t=>t.actual!==undefined);if(actual.length){if(!aggregate)throw new WorkError('Не выбрана атрибуция времени.');await q(`INSERT INTO work.time_entries(id,task_id,member_id,created_by,project_id,duration_ms,entered_on,description,source,version,created_at,updated_at)
   SELECT x.id,x.task,$2,$3,NULL,x.ms,$4::date,'Суммарное время из CSV задач','manual',1,$5::timestamptz,$5::timestamptz
   FROM jsonb_to_recordset($1::jsonb) AS x(id text,task text,ms bigint)`,[JSON.stringify(actual.map(t=>({id:csvImportUuid(importId+':time:'+t.index),task:t.id,ms:t.actual}))),aggregate.member,author,aggregate.day,now]);}
  await progress?.(Math.min(offset+500,prepared.length),prepared.length);
 }
}
