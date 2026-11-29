import {Temporal} from '@js-temporal/polyfill';
import type {AutomationAction,AutomationSnapshot} from './automation-types';
import {automationActionSchema} from './automation-types';
import type {AutomationReference,AutomationTemplate,AutomationBindingTarget} from './automation-variable-types';
import {automationReferenceStyles} from './automation-variable-types';
import type {CustomField,Member} from './work-types';
import {templateRichHtml} from './automation-template-rich';
import {timeFieldLabel} from './time-fields';
export type AutomationVariableTask={id:string;title:string;description:string;created:string;values:AutomationSnapshot['values'];schedule?:AutomationSnapshot['schedule'];formulaErrors?:Record<string,string>};
export type AutomationStepOutput={task?:AutomationVariableTask;comment?:{id:string;text:string};text?:string};
export type AutomationVariableContext={task?:AutomationVariableTask;project:{id:string;name:string};section?:{id:string;name:string};members:Member[];fields:CustomField[];actor:string|null;at:string;timeZone:string;origin?:string;request?:unknown;outputs:Map<string,AutomationStepOutput>};
type Resolved={raw:unknown;text:string;html:string};
export const escapeAutomationText=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const simple=(raw:unknown):Resolved=>{const text=raw===null?'':typeof raw==='string'?raw:typeof raw==='number'||typeof raw==='boolean'?String(raw):Array.isArray(raw)?raw.map(v=>simple(v).text).join(', '):JSON.stringify(raw);return {raw,text,html:escapeAutomationText(text)};};
const link=(raw:string,name:string,params:Record<string,string>)=>({raw,text:name,html:'<a href="/?'+escapeAutomationText(new URLSearchParams(params).toString())+'">'+escapeAutomationText(name)+'</a>'});
function entity(id:string,name:string,description:string|undefined,r:AutomationReference,params:Record<string,string>,ctx:AutomationVariableContext):Resolved{
 if(['id','raw'].includes(r.style))return simple(id);
 if(r.style==='description')return simple(description||'');
 if(r.style==='name')return {...simple(name),raw:id};
 if(r.style==='url'){
  let url:URL;try{url=new URL('/?'+new URLSearchParams(params),ctx.origin);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error();}catch{throw Error('Для переменной URL не задан безопасный адрес Udana.');}
  const text=url.href;return {raw:text,text,html:`<a href="${escapeAutomationText(text)}">${escapeAutomationText(text)}</a>`};
 }
 return link(id,name,params);
}
function person(id:unknown,r:AutomationReference,ctx:AutomationVariableContext):Resolved{
 if(id===null)return simple(null);
 if(typeof id!=='string')throw Error('Переменная участника содержит неверный ID.');
 const member=ctx.members.find(m=>m.id===id);if(!member)throw Error('Участник переменной больше не доступен.');
 if(r.style==='email'){if(!member.email)throw Error('У участника переменной не указан email.');return simple(member.email);}
 return entity(id,member.name,undefined,r,{screen:'person:'+id},ctx);
}
function date(value:unknown,ctx:AutomationVariableContext):Resolved{
 if(value===null)return simple(null);
 if(typeof value!=='string')throw Error('Переменная даты содержит неверное значение.');
 try{const day=/^\d{4}-\d{2}-\d{2}$/.test(value)?Temporal.PlainDate.from(value).toString():Temporal.Instant.from(value).toZonedDateTimeISO(ctx.timeZone).toPlainDate().toString();return simple(day);}catch{throw Error('Переменная даты содержит некорректную дату.');}
}
export function readAutomationReference(r:AutomationReference,ctx:AutomationVariableContext):Resolved{
 if(r.source==='request'){
  let value=ctx.request;
  for(const key of r.path){
   if(value===null||typeof value!=='object'||Array.isArray(value)&&typeof key!=='number'||!Array.isArray(value)&&typeof key!=='string'||!Object.hasOwn(value,key))throw Error('Поле входящего запроса отсутствует.');
   value=(value as Record<string|number,unknown>)[key];
  }
  if(value===undefined)throw Error('Данные входящего запроса отсутствуют.');
  return r.style==='json'?simple(JSON.stringify(value)):simple(value);
 }
 if(r.source==='run')return r.property==='actor'?person(ctx.actor,r,ctx):date(ctx.at,ctx);
 if(r.source==='project'){
  if(r.property==='section'){if(!ctx.section)throw Error('У исходной задачи отсутствует раздел.');return simple(ctx.section.name);}
  return entity(ctx.project.id,ctx.project.name,undefined,r,{screen:ctx.project.id},ctx);
 }
 if(r.source==='step'){
  const previous=ctx.outputs.get(r.step);if(!previous)throw Error('Результат предыдущего шага отсутствует.');
  if(r.property==='text'){if(previous.text===undefined)throw Error('У предыдущего шага нет текстового результата.');return simple(previous.text);}
  if(r.property==='comment'){if(!previous.comment)throw Error('У предыдущего шага нет комментария.');return {...simple(previous.comment.text),raw:previous.comment.id};}
  if(!previous.task)throw Error('У предыдущего шага нет созданной задачи.');
  if(['start','due','created'].includes(r.property))return readAutomationReference({source:'task',property:r.property as 'start'|'due'|'created',style:r.style},{...ctx,task:previous.task});
  return entity(previous.task.id,previous.task.title,previous.task.description,r,{task:previous.task.id},ctx);
 }
 const task=ctx.task;if(!task)throw Error('У запуска нет исходной задачи.');
 if(r.property==='task')return entity(task.id,task.title,task.description,r,{task:task.id},ctx);
 if(r.property==='created')return date(task.created,ctx);
 if(['author','assignee'].includes(r.property))return person(task.values[r.property as 'author'|'assignee']??null,r,ctx);
 if(['due','start'].includes(r.property))return date((task.schedule?.[r.property==='due'?'dueAt':'startAt']||task.values[r.property as 'due'|'start'])??null,ctx);
 const field=ctx.fields.find(f=>f.id===r.field);if(!field)throw Error('Настраиваемое поле переменной больше не доступно.');
 if(task.formulaErrors?.[field.id])throw Error('Не удалось вычислить поле переменной: '+task.formulaErrors[field.id]);
 const value=task.values['custom:'+field.id]??null;
 if(r.style==='raw')return simple(value);
 if(field.timeKind&&typeof value==='number')return {...simple(timeFieldLabel(value)),raw:value};
 if(field.type==='date'||field.type==='formula'&&field.formula?.resultType==='date')return date(value,ctx);
 if(field.type==='people'){
  if(value===null)return simple(null);if(!Array.isArray(value))throw Error('Поле участников содержит неверное значение.');
  const people=value.map(id=>person(id,{source:'run',property:'actor',style:'default'},ctx));
  return {raw:value,text:people.map(p=>p.text).join(', '),html:people.map(p=>p.html).join(', ')};
 }
 if(['enum','multi_enum'].includes(field.type)&&value!==null){
  const ids=Array.isArray(value)?value:[value],names=ids.map(id=>{const o=field.options.find(o=>o.id===id);if(!o)throw Error('Вариант поля переменной больше не доступен.');return o.name;});
  return {...simple(names.join(', ')),raw:value};
 }
 return simple(value);
}
export function resolveAutomationTemplate(template:AutomationTemplate,target:AutomationBindingTarget,ctx:AutomationVariableContext,textTarget=true,plainLinks=false):Resolved{
 const parts=template.parts.map(p=>{
  if('literal' in p)return simple(p.literal);
  const r=p.reference,asUrl=plainLinks&&r.style==='default'&&['url'].some(s=>automationReferenceStyles(r).includes(s));
  return readAutomationReference(asUrl?{...r,style:'url'}:r,ctx);
 });
 if(!textTarget){if(parts.length!==1||!('reference' in template.parts[0]))throw Error('Для типизированного значения нужна одна переменная.');return parts[0];}
 const text=parts.map(p=>p.text).join(''),html=templateRichHtml(template.parts,parts.map(p=>p.html));
 const max=target==='title'?300:target==='text'?30000:30000;
 if(text.length>max)throw Error('Результат подстановки переменных слишком длинный.');
 return {raw:text,text,html};
}
export function resolveAutomationAction(a:AutomationAction,ctx:AutomationVariableContext,targetFields=ctx.fields):{action:AutomationAction;rich:Partial<Record<'text'|'description',string>>}{
 const raw:Record<string,unknown>={...a},rich:Partial<Record<'text'|'description',string>>={};
 for(const [target,template] of Object.entries(a.bindings||{})){
  const fieldType=a.type==='field'&&a.field.startsWith('custom:')?targetFields.find(f=>f.id===a.field.slice(7))?.type:undefined;
  const textTarget=['text','title','description'].includes(target)||target==='value'&&fieldType==='text';
  const plainLinks=target==='title'||target==='text'&&['title','project-title'].includes(a.type)||target==='value'&&fieldType==='text';
  const resolved=resolveAutomationTemplate(template,target as AutomationBindingTarget,ctx,textTarget,plainLinks);
  raw[target]=resolved.raw;
  if(target==='text'&&['comment','description'].includes(a.type)||target==='description')rich[target as 'text'|'description']=resolved.html.replaceAll('\n','<br>');
 }
 delete raw.bindings;
 const parsed=automationActionSchema.safeParse(raw);if(!parsed.success)throw Error('Значение переменной не соответствует полю действия: '+parsed.error.issues[0].path.join('.'));
 const action=parsed.data;
 if(['title','comment','project-title'].includes(action.type)&&'text' in action&&!action.text.trim()||action.type==='create-task'&&!action.title.trim())throw Error('Результат переменной не может быть пустым.');
 return {action,rich};
}
