import type {Query} from './postgres-adapter';
import {readTimeValues,type TrackingValues} from './time-tracking-values';
type Capture={time:TrackingValues;context:Record<string,unknown>};
export async function captureTimeBefore(q:Query,task:string):Promise<Capture|null>{
 if(!(await q("SELECT to_regclass('work.project_rules') ready",[])).rows[0].ready)return null;
 if(!(await q('SELECT r.id FROM work.project_rules r JOIN work.projects p ON p.id=r.project_id JOIN work.task_projects l ON l.project_id=r.project_id WHERE l.task_id=$1 AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND p.archived=0 LIMIT 1',[task])).rows.length)return null;
 const context=(await q('SELECT work.automation_context($1) context',[task])).rows[0].context as Record<string,unknown>,time=(await readTimeValues(q,[task])).get(task);
 return context&&time?{time,context:{...context,time}}:null;
}
export async function enqueueTimeChange(q:Query,task:string,before:Capture|null,actor:string){
 if(!before)return;const after=await captureTimeBefore(q,task);if(!after||JSON.stringify(before.time)===JSON.stringify(after.time))return;
 await q("SELECT set_config('work.actor',$1,true)",[actor]);
 await q(`INSERT INTO work.automation_events(task_id,entity,operation,project_ids,before_row,after_row,root_id,trace,actor,context)
 SELECT $1,'task_time','UPDATE',array_agg(project_id),$2::jsonb,$3::jsonb,
 COALESCE(NULLIF(current_setting('work.automation_root',true),'')::uuid,gen_random_uuid()),COALESCE(NULLIF(current_setting('work.automation_trace',true),'')::jsonb,'[]'::jsonb),$4,$5::jsonb
 FROM work.task_projects WHERE task_id=$1 HAVING count(*)>0`,[task,JSON.stringify({time:before.time}),JSON.stringify({time:after.time}),actor,JSON.stringify(after.context)]);
}
