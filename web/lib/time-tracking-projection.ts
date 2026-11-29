import type {Query} from './postgres-adapter';
import type {Task,TaskDetails} from './work-types';
import {timeFieldIds} from './time-fields';
import {rollupTrackedTime,type TimeEstimate} from './time-tracking';
export type TimeProjection={estimates:TimeEstimate[];actual:Record<string,number>;activeSession?:boolean;present?:{estimated:string[];actual:string[]};totals?:Record<string,{estimatedMinutes:number;actualMilliseconds:number}>};
export async function timeTrackingProjection(q:Query,account?:string,taskIds?:string[]):Promise<TimeProjection|undefined>{
 if(!(await q("SELECT to_regclass('work.time_estimates') ready",[])).rows[0].ready)return;
 const values=taskIds===undefined?[]:[taskIds],scope=taskIds===undefined?'':'task_id=ANY($1::text[])';
 const estimates=(await q('SELECT task_id,minutes,version FROM work.time_estimates'+(scope?' WHERE '+scope:''),values)).rows.map(r=>({task:String(r.task_id),minutes:r.minutes===null?null:Number(r.minutes),version:Number(r.version)}));
 const actual=Object.fromEntries((await q('SELECT task_id,sum(duration_ms) milliseconds FROM work.time_entries WHERE NOT deleted'+(scope?' AND '+scope:'')+' GROUP BY task_id',values)).rows.map(r=>[String(r.task_id),Number(r.milliseconds)]));
 const activeSession=account?!!(await q("SELECT EXISTS(SELECT 1 FROM work.time_sessions WHERE member_id=$1 AND state='running') running",[account])).rows[0].running:false;return {estimates,actual,activeSession};
}
export function applyTimeProjection(tasks:Task[],details:Record<string,TaskDetails>,projection?:TimeProjection){
 if(!projection)return;
 projection.totals=Object.fromEntries(rollupTrackedTime(tasks,projection.estimates,Object.entries(projection.actual).map(([task,durationMilliseconds])=>({task,durationMilliseconds,deleted:false}))).totals);
 const parents=new Map(tasks.filter(t=>!t.deleted).map(t=>[t.id,t.parent_id]));
 const ancestors=(ids:string[])=>{const result=new Set<string>();for(const id of ids){let next:string|null=id;const seen=new Set<string>();while(next&&parents.has(next)&&!seen.has(next)){seen.add(next);result.add(next);next=parents.get(next)||null;}}return [...result];};
 projection.present={estimated:ancestors(projection.estimates.filter(e=>e.minutes!==null).map(e=>e.task)),actual:ancestors(Object.keys(projection.actual))};
 const estimates=new Map(projection.estimates.map(e=>[e.task,e.minutes]));
 for(const task of tasks)if(details[task.id]){
  const values={...details[task.id].customValues};delete values[timeFieldIds.estimated];delete values[timeFieldIds.actual];
  if(estimates.has(task.id))values[timeFieldIds.estimated]=estimates.get(task.id)??null;
  if(Object.hasOwn(projection.actual,task.id))values[timeFieldIds.actual]=projection.actual[task.id]/60000;
  details[task.id].customValues=values;
 }
}
