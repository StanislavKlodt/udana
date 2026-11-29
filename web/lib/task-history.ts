import type {Query} from './postgres-adapter';
import type {Task,TaskChange,Event} from './work-types';
import type {TaskMetadata} from './task-metadata-server';
import {recordActivity} from './work-server';
const metaKeys=new Set(['start','dueTime','startTime','timeZone','repeat','repeatRule','kind','approval','collaborators','descriptionHtml','customValues','mergedInto','mergedFrom']);
export async function recordTaskUpdate(q:Query,task:Task,patch:Record<string,unknown>,before:TaskMetadata,after:TaskMetadata,author:string,body:string,recipients?:string[]){
 const changes:TaskChange[]=[];
 for(const key of Object.keys(patch)){if(key==='description'&&'descriptionHtml' in patch)continue;const old=metaKeys.has(key)?before[key as keyof TaskMetadata]:task[key as keyof Task],next=metaKeys.has(key)?after[key as keyof TaskMetadata]:patch[key];if(JSON.stringify(old??null)!==JSON.stringify(next??null))changes.push({field:key,before:old??null,after:next??null});}
 const eventId=await recordActivity(q,task.id,author,body,recipients);
 if(changes.length)await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',['task-change:'+eventId,JSON.stringify(changes)]);
 return eventId;
}
export function attachTaskHistory(events:Event[],rows:{key:string;value:string}[]){
 const history=new Map(rows.filter(r=>r.key.startsWith('task-change:')).map(r=>[r.key.slice(12),r.value]));
 return events.map(e=>{const value=history.get(e.id);if(!value)return e;try{const changes=JSON.parse(value);return Array.isArray(changes)?{...e,changes}:e;}catch{return e;}});
}
