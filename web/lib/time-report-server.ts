import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import {timeReportRequestSchema,type TimeReportFact} from './time-report-schema';
export async function readTimeReport(q:Query,input:unknown){
 const request=timeReportRequestSchema.parse(input);
 if(!(await q("SELECT to_regclass('work.time_entries') ready",[])).rows[0].ready)return {available:false,facts:[]};
 if(!request.taskIds.length)return {available:true,facts:[]};
 const clauses=['NOT e.deleted','t.deleted=0','e.task_id=ANY($1::text[])'],values:unknown[]=[request.taskIds];
 const add=(clause:string,value:string)=>{values.push(value);clauses.push(clause.replace('?',String(values.length)));};
 if(request.from)add('e.entered_on >= $?::date',request.from);if(request.to)add('e.entered_on <= $?::date',request.to);
 if(request.member)add('e.member_id=$?',request.member);if(request.project)add('e.project_id=$?',request.project);
 const result=await q(`SELECT e.task_id,e.member_id,e.project_id,e.entered_on::text entry_day,sum(e.duration_ms) milliseconds,count(*) n
 FROM work.time_entries e JOIN work.tasks t ON t.id=e.task_id WHERE ${clauses.join(' AND ')}
 GROUP BY e.task_id,e.member_id,e.project_id,e.entered_on ORDER BY e.entered_on,e.task_id,e.member_id,e.project_id LIMIT 50001`,values);
 if(result.rows.length>50000)throw new WorkError('В отчёте слишком много данных. Выберите меньший период или список задач.',413);
 const facts:TimeReportFact[]=result.rows.map(r=>{const milliseconds=Number(r.milliseconds),entries=Number(r.n);if(!Number.isSafeInteger(milliseconds)||!Number.isSafeInteger(entries))throw new WorkError('Для такого объёма времени нужен меньший период.',413);return {task:String(r.task_id),member:String(r.member_id),project:r.project_id===null?null:String(r.project_id),day:String(r.entry_day),milliseconds,entries};});
 return {available:true,facts};
}
export async function timeReportRead(input:unknown){return database().transaction(q=>readTimeReport(q,input));}
