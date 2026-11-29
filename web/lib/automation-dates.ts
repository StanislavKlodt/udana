import {Temporal} from '@js-temporal/polyfill';
import type {Query} from './postgres-adapter';
import type {AutomationVariableContext,AutomationVariableTask} from './automation-variables';
import {readAutomationReference} from './automation-variables';
import {automationDateSchema,type AutomationDateInput,type AutomationDateRange} from './automation-date-types';
import {workingOffset,workDays} from './work-schedule';
import {instantParts} from './task-schedule';
import type {TaskDetails} from './work-types';

export function resolveAutomationDateInput(input:AutomationDateInput|null,context:Pick<AutomationVariableContext,'at'|'timeZone'> & Partial<AutomationVariableContext> & {target?:AutomationVariableTask},days?:readonly number[]){
 if(input===null)return {date:null,time:null};
 const spec=automationDateSchema.parse(input);
 if(spec.source==='target'&&!context.target)throw Error('У действия нет выбранной задачи для опорной даты.');
 const raw=spec.source==='fixed'?spec.date:spec.source==='trigger'?context.at:spec.source==='target'?readAutomationReference({source:'task',property:spec.target!,style:'default'},{...context,task:context.target} as AutomationVariableContext).raw:readAutomationReference(spec.reference!,context as AutomationVariableContext).raw;
 if(raw===null||raw===undefined)throw Error('У исходной задачи или запроса нет опорной даты.');
 if(typeof raw!=='string')throw Error('Опорная переменная содержит не дату.');
 let date:Temporal.PlainDate;
 try{date=/^\d{4}-\d{2}-\d{2}$/.test(raw)?Temporal.PlainDate.from(raw):Temporal.Instant.from(raw).toZonedDateTimeISO(context.timeZone).toPlainDate();}catch{throw Error('Опорная переменная содержит некорректную дату.');}
 if(spec.shift){
  const count=spec.shift.amount!*(spec.shift.relation==='before'?-1:1);
  if(spec.shift.unit==='work-day'&&count)date=Temporal.PlainDate.from(workingOffset(date.toString(),count,days));
  else date=date.add(spec.shift.unit==='month'?{months:count}:{days:count*(spec.shift.unit==='week'?7:1)},{overflow:'constrain'});
 }
 if(spec.workDayAdjustment){
  const configured=workDays(days),direction=spec.workDayAdjustment==='previous'?-1:1;
  while(!configured.includes(date.dayOfWeek%7))date=date.add({days:direction});
 }
 const result=date.toString();if(!/^\d{4}-\d{2}-\d{2}$/.test(result))throw Error('Полученная дата выходит за поддерживаемый диапазон.');
 return {date:result,...(spec.time!==undefined?{time:spec.time}:{})};
}

export async function readAutomationWorkDays(q:Query,project:string,inputs:(AutomationDateInput|null|undefined)[]){
 if(!inputs.some(v=>v&&(v.workDayAdjustment||v.shift?.unit==='work-day')))return undefined;
 const row=(await q('SELECT value FROM work.auth_settings WHERE key=$1',['project:'+project])).rows[0];
 let configured:unknown;try{configured=row?JSON.parse(String(row.value)).workingDays:undefined;}catch{throw Error('Не удалось прочитать рабочие дни проекта.');}
 if(configured!==undefined&&(!Array.isArray(configured)||!configured.length||configured.some(v=>typeof v!=='number')))throw Error('В проекте задан некорректный рабочий график.');
 return workDays(configured as number[]|undefined);
}

// Compute both endpoints from one causal context, then apply them in one card update.
export async function automationDateRangePatch(q:Query,range:AutomationDateRange,context:Pick<AutomationVariableContext,'at'|'timeZone'> & Partial<AutomationVariableContext> & {target?:AutomationVariableTask},project:string,meta:Partial<TaskDetails>){
 const days=await readAutomationWorkDays(q,project,[range.due,range.start]),patch:Record<string,unknown>={};
 const due=range.due!==undefined?resolveAutomationDateInput(range.due,context,days):undefined;
 const start=range.start!==undefined?resolveAutomationDateInput(range.start,context,days):undefined;
 if(due){patch.due=due.date;if(due.time!==undefined)patch.dueTime=due.time;}
 if(start){patch.start=start.date;if(start.time!==undefined)patch.startTime=start.time;}
 if(due?.date===null){
  if(start?.date)throw Error('Нельзя одновременно убрать срок и задать начало задачи.');
  Object.assign(patch,{start:null,startTime:null,dueTime:null});
 }
 if(start?.date===null)patch.startTime=null;
 if(due?.time||start?.time){
  patch.timeZone=context.timeZone;
  if(meta.timeZone!==context.timeZone){
   // A date edit without an explicit clock retains that endpoint's previous clock intention.
   // An untouched endpoint retains its exact instant while the shared zone changes.
   if(!due&&meta.dueAt){const p=instantParts(meta.dueAt,context.timeZone);Object.assign(patch,{due:p.date,dueTime:p.time});}
   if(!start&&meta.startAt){const p=instantParts(meta.startAt,context.timeZone);Object.assign(patch,{start:p.date,startTime:p.time});}
   if(due?.date&&due.time===undefined&&meta.dueAt)patch.dueTime=instantParts(meta.dueAt,context.timeZone).time;
   if(start?.date&&start.time===undefined&&meta.startAt)patch.startTime=instantParts(meta.startAt,context.timeZone).time;
  }
 }
 return patch;
}
