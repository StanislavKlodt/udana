import type {Query} from './postgres-adapter';
import {readTimeValues,type TrackingValues} from './time-tracking-values';
type Capture={time:TrackingValues;context:Record<string,unknown>};

export async function captureTimeCsv(q:Query,tasks:string[]){
 const result=new Map<string,Capture>();if(!tasks.length||!(await q("SELECT to_regclass('work.project_rules') ready",[])).rows[0].ready)return result;
 const eligible=(await q(`SELECT DISTINCT l.task_id id FROM work.task_projects l JOIN work.project_rules r ON r.project_id=l.project_id JOIN work.projects p ON p.id=l.project_id
 WHERE l.task_id=ANY($1::text[]) AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND p.archived=0 ORDER BY l.task_id`,[tasks])).rows.map(r=>String(r.id));
 if(!eligible.length)return result;const times=await readTimeValues(q,eligible);
 for(let offset=0;offset<eligible.length;offset+=500){const rows=(await q('SELECT id,work.automation_context(id) context FROM unnest($1::text[]) AS x(id)',[eligible.slice(offset,offset+500)])).rows;
  for(const row of rows){const id=String(row.id),time=times.get(id);if(time&&row.context)result.set(id,{time,context:{...row.context as Record<string,unknown>,time}});}
 }
 return result;
}
export async function finishTimeCsv(q:Query,tasks:string[],before:Map<string,Capture>,author:string,now:string){
 // Same per-task activity as the ordinary path, without thousands of round trips.
 for(let offset=0;offset<tasks.length;offset+=500){const entries=tasks.slice(offset,offset+500).map(task=>({id:crypto.randomUUID(),task}));
  await q(`INSERT INTO work.events(id,task_id,author,body,created) SELECT x.id,x.task,$2,'Импортирован подробный журнал времени',$3 FROM jsonb_to_recordset($1::jsonb) AS x(id text,task text)`,[JSON.stringify(entries),author,now]);
 }
 if(!before.size)return;const after=await captureTimeCsv(q,[...before.keys()]),events=[];
 for(const [task,previous] of before){const next=after.get(task);if(next&&JSON.stringify(previous.time)!==JSON.stringify(next.time))events.push({task,before:{time:previous.time},after:{time:next.time},context:next.context});}
 if(!events.length)return;await q("SELECT set_config('work.actor',$1,true)",[author]);
 for(let offset=0;offset<events.length;offset+=500)await q(`INSERT INTO work.automation_events(task_id,entity,operation,project_ids,before_row,after_row,root_id,trace,actor,context)
 SELECT x.task,'task_time','UPDATE',l.projects,x.before,x.after,
 COALESCE(NULLIF(current_setting('work.automation_root',true),'')::uuid,gen_random_uuid()),COALESCE(NULLIF(current_setting('work.automation_trace',true),'')::jsonb,'[]'::jsonb),$2,x.context
 FROM jsonb_to_recordset($1::jsonb) AS x(task text,before jsonb,after jsonb,context jsonb)
 JOIN LATERAL (SELECT array_agg(project_id) projects FROM work.task_projects WHERE task_id=x.task HAVING count(*)>0) l ON true`,[JSON.stringify(events.slice(offset,offset+500)),author]);
}
