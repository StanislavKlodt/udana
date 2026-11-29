import type {Query} from './postgres-adapter';
import {timeFieldIds} from './time-fields';
export type TrackingValues={estimated:number|null;actual:number|null};
export function timeCustomValues(time:TrackingValues){return {[timeFieldIds.estimated]:time.estimated,[timeFieldIds.actual]:time.actual};}
export async function readTimeValues(q:Query,ids:string[]){
 const result=new Map<string,TrackingValues>();if(!ids.length||!(await q("SELECT to_regclass('work.time_estimates') ready",[])).rows[0].ready)return result;
 const rows=(await q(`SELECT t.id,e.minutes estimated,a.actual FROM work.tasks t
 LEFT JOIN work.time_estimates e ON e.task_id=t.id
 LEFT JOIN (SELECT task_id,sum(duration_ms)::numeric/60000 actual FROM work.time_entries WHERE task_id=ANY($1::text[]) AND NOT deleted GROUP BY task_id) a ON a.task_id=t.id
 WHERE t.id=ANY($1::text[])`,[ids])).rows;
 for(const r of rows)result.set(String(r.id),{estimated:r.estimated===null?null:Number(r.estimated),actual:r.actual===null?null:Number(r.actual)});return result;
}
