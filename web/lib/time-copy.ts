import type {Query} from './postgres-adapter';
import type {CustomValue} from './work-types';
import {timeFieldIds} from './time-fields';
import {WorkError} from './database';
import {maxTrackedMinutes} from './time-tracking';

// Call inside the existing copy transaction. Its graph lock serializes with
// journal mutations; never acquire the journal mutex after that graph lock.
// Template capture uses its existing repeatable-read snapshot instead.
export async function readCopiedEstimates(q:Query,ids:string[]):Promise<Map<string,number|null>|null>{
 if(!(await q("SELECT to_regclass('work.time_estimates') ready",[])).rows[0].ready)return null;
 const values=new Map<string,number|null>();if(!ids.length)return values;
 for(const r of (await q('SELECT task_id,minutes FROM work.time_estimates WHERE task_id=ANY($1::text[])',[ids])).rows)values.set(String(r.task_id),r.minutes===null?null:Number(r.minutes));
 return values;
}
export function copiedTimeValues(values:Record<string,CustomValue>|undefined,ready:boolean){
 if(!ready||!values)return values;
 return Object.fromEntries(Object.entries(values).filter(([id])=>id!==timeFieldIds.estimated&&id!==timeFieldIds.actual));
}
export async function insertCopiedEstimate(q:Query,task:string,minutes:number|null|undefined){
 if(minutes===undefined)return;
 if(minutes!==null&&(!Number.isSafeInteger(minutes)||minutes<0||minutes>maxTrackedMinutes))throw new WorkError('В копируемой оценке времени неверная длительность.',409);
 await q('INSERT INTO work.time_estimates(task_id,minutes,version) VALUES($1,$2,1)',[task,minutes]);
}
