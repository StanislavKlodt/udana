import {mergeScheduleMetadata} from './task-schedule';
import type {Query} from './postgres-adapter';
import type {Task,TaskDetails} from './work-types';
import {taskDetails} from './task-details';
import {cleanRichText} from './rich-text';
import {readTaskIds,applyTaskIds} from './task-id-values';
export type TaskMetadata=Partial<TaskDetails>&{repeatNextId?:string|null;repeatOccurrence?:number};
export async function readImportedTaskMetadata(q:Query,tasks:Task[]):Promise<Map<string,TaskMetadata>>{
 const ids=tasks.map(t=>t.id);
 const source=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='task' AND object_id=ANY($1::text[])",[ids])).rows as {object_id:string;payload:string}[];
 const members=(await q('SELECT source_id,member_id FROM work.asana_member_map',[])).rows as {source_id:string;member_id:string}[];
 const imported=taskDetails(tasks,source,members,[],[]),result=new Map<string,TaskMetadata>();
 for(const t of tasks){const detail=imported[t.id];let html:string|null=null;const row=source.find(s=>s.object_id===t.id);if(row){const envelope=JSON.parse(row.payload),raw=envelope.task||envelope;html=typeof raw.html_notes==='string'?cleanRichText(raw.html_notes):null;}result.set(t.id,{start:detail.start,dueTime:detail.dueTime,startTime:detail.startTime,dueAt:detail.dueAt,startAt:detail.startAt,timeZone:detail.timeZone,kind:detail.kind,approval:detail.approval,collaborators:detail.collaborators,customValues:detail.customValues,descriptionHtml:html});}
 return result;
}
export function mergeTaskMetadata(previous:TaskMetadata,native:TaskMetadata):TaskMetadata{return {...mergeScheduleMetadata(previous,native),customValues:{...previous.customValues,...native.customValues}};}
export async function readTaskMetadata(q:Query,tasks:Task[]):Promise<Map<string,TaskMetadata>>{
 const result=await readImportedTaskMetadata(q,tasks);
 for(const r of (await q('SELECT task_id,payload FROM work.task_extras WHERE task_id=ANY($1::text[])',[tasks.map(t=>t.id)])).rows){result.set(String(r.task_id),mergeTaskMetadata(result.get(String(r.task_id))||{},JSON.parse(String(r.payload))));}
 const ids=await readTaskIds(q,tasks.map(t=>t.id));
 if(ids.fields.length)for(const [id,meta] of result)meta.customValues=applyTaskIds(meta.customValues,ids.fields,ids.values.get(id));
 return result;
}
export async function writeTaskMetadata(q:Query,id:string,meta:TaskMetadata){await q('INSERT INTO work.task_extras(task_id,payload) VALUES($1,$2) ON CONFLICT(task_id) DO UPDATE SET payload=excluded.payload',[id,JSON.stringify(meta)]);}
