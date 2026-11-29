import type {CustomField,CustomValue,Task,WorkData} from './work-types';
import {numericField,dateField} from './field-formula';
import {timerView,timerLabel} from './task-timer';
import {timeFieldLabel} from './time-fields';
import {taskIdFields} from './task-identifiers';

export function availableFields(data:WorkData,projectId?:string):CustomField[]{
 const fields=projectId?data.projectFields?.[projectId]||[]:[...Object.values(data.projectFields||{}).flat(),...taskIdFields(data)];
 return [...new Map(fields.map(f=>[f.id,f])).values()];
}
export function customValue(data:WorkData,task:Task,id:string):CustomValue{
 const timer=data.taskTimers?.find(r=>r.task===task.id&&r.field===id);
 if(timer)return timerView(timer.timer,new Date(Math.max(data.scheduleContext?.now??0,Date.parse(timer.timer.anchor))).toISOString()).remaining/60000;
 return data.taskDetails?.[task.id]?.customValues?.[id]??null;
}
export function customValues(value:CustomValue):string[]{
 return value===null||value===''?[]:Array.isArray(value)?value.map(String):[String(value)];
}
export function customLabel(field:CustomField,value:CustomValue,data?:Pick<WorkData,'members'>){
 if(field.timeKind)return typeof value==='number'?timeFieldLabel(value):'';
 if(field.type==='timer')return typeof value==='number'?timerLabel(value*60000):'';
 if(field.type==='people')return typeof value==='string'?value:customValues(value).map(id=>data?.members.find(m=>m.id===id)?.name||'Недоступный участник').join(', ');
 if(field.type==='formula'&&dateField(field)&&typeof value==='string')return Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString('ru-RU',{timeZone:field.formula?.timeZone||'UTC'}):value;
 if(numericField(field)&&typeof value==='number'&&field.numberFormat){const f=field.numberFormat;if(f.style==='none')return String(value);const number=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:f.precision,maximumFractionDigits:f.precision,...(f.style==='currency'?{style:'currency',currency:f.currency||'USD'}:{})}).format(f.style==='percentage'?value*100:value);return f.style==='percentage'?number+'%':f.style==='custom'?(f.position==='prefix'?(f.label||'')+' '+number:number+' '+(f.label||'')).trim():number;}
 return customValues(value).map(v=>field.options.find(o=>o.id===v)?.name||v).join(', ');
}
export function fieldNumberValue(field:CustomField,draft:CustomValue){if(draft===''||draft===null)return null;return typeof draft==='string'&&field.numberFormat?.style==='percentage'?Number(draft)/100:Number(draft);}
export function fieldDateDay(field:CustomField,value:CustomValue){
 if(typeof value!=='string'||!value)return '';
 if(field.type!=='formula')return value.slice(0,10);
 if(!Number.isFinite(Date.parse(value)))return '';
 const parts=new Intl.DateTimeFormat('en',{timeZone:field.formula?.timeZone||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
 const part=(type:string)=>parts.find(p=>p.type===type)?.value||'';
 return part('year')+'-'+part('month')+'-'+part('day');
}
export function matchesCustomRule(value:CustomValue,field:CustomField,operator:string,from:string,to:string,data?:Pick<WorkData,'members'>){
 const values=customValues(value);
 if(operator==='empty')return !values.length;
 if(operator==='not-empty')return !!values.length;
 if(!from)return true;
 if(operator==='contains'||operator==='not-contains'){
  const contains=customLabel(field,value,data).toLocaleLowerCase('ru').includes(from.toLocaleLowerCase('ru'));
  return operator==='contains'?contains:!contains;
 }
 if(numericField(field)||field.type==='timer'){
  const n=typeof value==='number'?value:Number(value),min=Number(from),max=Number(to||from);
  if(!values.length||![n,min,max].every(Number.isFinite))return operator==='not'||operator==='not-between';
  if(operator==='before')return n<min;if(operator==='after')return n>min;
  if(operator==='between'||operator==='not-between'){const inside=n>=min&&n<=max;return operator==='between'?inside:!inside;}
  return operator==='not'?n!==min:n===min;
 }
 if(dateField(field)){
  const day=fieldDateDay(field,value);if(!day)return operator==='not'||operator==='not-between';
  if(operator==='before')return day<from;if(operator==='after')return day>from;
  if(operator==='between'||operator==='not-between'){const inside=day>=from&&day<=(to||from);return operator==='between'?inside:!inside;}
  return operator==='not'?day!==from:day===from;
 }
 const equal=values.some(v=>v.toLocaleLowerCase('ru')===from.toLocaleLowerCase('ru'));
 return operator==='not'?!equal:equal;
}
