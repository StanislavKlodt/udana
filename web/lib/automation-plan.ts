import {Temporal} from '@js-temporal/polyfill';
import {matchAutomationNumber} from './automation-number-types';
import {subtaskTriggerMatches,subtaskTriggerStillMatches} from './automation-subtask-status';
import type {AutomationAction,AutomationCondition,AutomationDefinition,AutomationEvent,AutomationSnapshot,AutomationTrigger,AutomationValue} from './automation-types';
const canonical=(v:AutomationValue|undefined):string=>Array.isArray(v)?JSON.stringify([...new Set(v)].sort()):JSON.stringify(v??null);
const empty=(v:AutomationValue|undefined)=>v===undefined||v===null||v===''||Array.isArray(v)&&v.length===0;
const includes=(v:AutomationValue|undefined,wanted:AutomationValue|undefined):boolean=>Array.isArray(wanted)?wanted.every(w=>includes(v,w)):Array.isArray(v)?v.includes(String(wanted)):typeof v==='string'&&typeof wanted==='string'?v.toLocaleLowerCase('ru').includes(wanted.toLocaleLowerCase('ru')):false;
export function automationConditionMatches(c:AutomationCondition,snapshot:AutomationSnapshot){
 if(c.field==='number')return matchAutomationNumber(c,snapshot);
 if(c.field.startsWith('custom:')&&snapshot.formulaErrors?.[c.field.slice(7)])throw Error('Не удалось вычислить поле условия.');
 const v=snapshot.values[c.field];
 if(c.field==='form')return c.operator==='is'&&typeof c.value==='string'&&Array.isArray(v)&&v.includes(c.value);
 if(c.operator==='empty')return empty(v);
 if(c.operator==='not-empty')return !empty(v);
 if(c.operator==='is')return canonical(v)===canonical(c.value);
 if(c.operator==='not')return canonical(v)!==canonical(c.value);
 if(c.operator==='one-of'||c.operator==='none-of'){
  const matches=Array.isArray(c.value)&&c.value.some(item=>c.field==='projects'&&Array.isArray(v)?v.includes(String(item)):canonical(v)===canonical(item));
  return c.operator==='one-of'?matches:!matches;
 }
 if(c.operator==='contains')return includes(v,c.value);
 if(c.operator==='not-contains')return !includes(v,c.value);
 if(empty(v)||empty(c.value))return false;
 if(['greater','less','greater-equal','less-equal'].includes(c.operator))return typeof v==='number'&&typeof c.value==='number'&&(c.operator==='greater'?v>c.value:c.operator==='less'?v<c.value:c.operator==='greater-equal'?v>=c.value:v<=c.value);
 if(c.operator==='between')return typeof v==='number'&&typeof c.value==='number'&&typeof c.to==='number'?v>=c.value&&v<=c.to:typeof v==='string'&&typeof c.value==='string'&&typeof c.to==='string'?v>=c.value&&v<=c.to:false;
 return typeof v==='string'&&typeof c.value==='string'&&(c.operator==='before'?v<c.value:v>c.value);
}
export function automationConditionsMatch(conditions:AutomationCondition[],mode:'all'|'any',snapshot:AutomationSnapshot){return !conditions.length||(mode==='all'?conditions.every(c=>automationConditionMatches(c,snapshot)):conditions.some(c=>automationConditionMatches(c,snapshot)));}
const changed=(e:AutomationEvent,field:keyof AutomationSnapshot['values'])=>!!e.before&&(canonical(e.before.values[field])!==canonical(e.after.values[field])||['due','start'].includes(field)&&(e.before.schedule?.[field==='due'?'dueAt':'startAt']??null)!==(e.after.schedule?.[field==='due'?'dueAt':'startAt']??null));
export function automationDateBoundary(t:AutomationTrigger,e:AutomationEvent,timeZone:string){
 const field=t.type.startsWith('due')||t.type==='overdue'?'due':'start',v=e.after.values[field];
 if(typeof v!=='string'||!t.unit||t.offset===undefined)return null;
 try{
  const after=t.type==='overdue'||t.type==='start-passed';
  // Date-only events use local midnight; precise timestamp values retain their time.
  const precise=t.unit==='minute'||t.unit==='hour'?e.after.schedule?.[field==='due'?'dueAt':'startAt']:null,value=precise||v;
  let at=value.includes('T')?Temporal.Instant.from(value).toZonedDateTimeISO(timeZone):Temporal.PlainDate.from(value).toZonedDateTime(timeZone);
  const amount=t.offset*(after?1:-1);
  if(t.unit==='day'||t.unit==='week'){
   at=at.toPlainDate().toZonedDateTime(timeZone).add({days:amount*(t.unit==='week'?7:1)});
  }else {
   if(field==='due'&&!value.includes('T'))at=at.add({days:1});
   at=at.add(t.unit==='hour'?{hours:amount}:{minutes:amount});
  }
  return at.epochMilliseconds;
 }catch{return null;}
}
export function automationTriggerMatches(t:AutomationTrigger,e:AutomationEvent,timeZone:string){
 if(t.type==='timer-expired')return e.kind==='timer-expired'&&e.after.timer?.state==='expired'&&t.field==='custom:'+e.after.timer.field;
 if(['manual','scheduled','webhook'].includes(t.type))return e.kind===t.type;
 if(['due-approaching','overdue','start-approaching','start-passed'].includes(t.type)){
  if(e.kind!=='clock'||e.after.values.completed===true||e.after.values.completed===1||!e.previousAt)return false;
  const boundary=automationDateBoundary(t,e,timeZone);return boundary!==null&&Date.parse(e.previousAt)<boundary&&boundary<=Date.parse(e.at);
 }
 if(t.type==='added')return e.kind==='added';
 if(t.type==='subtasks-completed')return subtaskTriggerMatches(t,e);
 if(['comment-added','attachment-added','unblocked'].includes(t.type))return e.kind===t.type;
 if(e.kind!=='changed'||!e.before)return false;
 if(t.type==='collaborator-added'){
  const before=e.before.values.collaborators,after=e.after.values.collaborators;
  return Array.isArray(after)&&after.some(id=>(!Array.isArray(before)||!before.includes(id))&&(t.value===undefined||id===t.value));
 }
 const field=t.type==='field-changed'?t.field:({'section-changed':'section','assignee-changed':'assignee','title-changed':'title','description-changed':'description','due-changed':'due','start-changed':'start','kind-changed':'kind','approval-changed':'approval','completion-changed':'completed'} as const)[t.type as 'section-changed'];
 return !!field&&changed(e,field)&&(t.value===undefined||canonical(e.after.values[field])===canonical(t.value));
}
export type AutomationPlan={branch:string;trigger:string;actions:AutomationAction[];trace:string[]};
export function planAutomation(ruleId:string,rule:AutomationDefinition,e:AutomationEvent,current:AutomationSnapshot=e.after):AutomationPlan|null{
 if(current.deleted||e.after.deleted||current.id!==e.after.id||e.trace.includes(ruleId)||e.trace.length>=50||e.trace.length>0&&!rule.triggerViaRules)return null;
 if(e.ruleId&&e.ruleId!==ruleId)return null;
 if(rule.source==='tasks'&&e.after.parent||rule.source==='subtasks'&&!e.after.parent)return null;
 const trigger=rule.triggers.find(t=>(!e.clockTriggerId||t.id===e.clockTriggerId)&&(!e.webhookTriggerId||t.id===e.webhookTriggerId)&&automationTriggerMatches(t,e,rule.timeZone));if(!trigger)return null;
 if(e.kind==='unblocked'&&current.relations?.blocked!==false)return null;
 if(e.kind==='timer-expired'&&(!current.timer||current.timer.state!=='expired'||current.timer.field!==e.after.timer?.field||current.timer.generation!==e.after.timer?.generation||current.timer.deadline!==e.after.timer?.deadline))return null;
 if(e.kind==='subtasks-completed'&&!subtaskTriggerStillMatches(trigger,e,current))return null;
 if(e.kind==='clock'&&(current.values.completed===true||current.values.completed===1||!trigger||automationDateBoundary(trigger,{...e,after:current},rule.timeZone)!==automationDateBoundary(trigger,e,rule.timeZone)))return null;
 if(!automationConditionsMatch(rule.conditions,rule.conditionMode,current))return null;
 const branch=rule.branches.find(b=>b.otherwise||automationConditionsMatch(b.conditions,b.conditionMode,current));
 return branch?{branch:branch.id,trigger:trigger.id,actions:branch.actions,trace:[...e.trace,ruleId]}:null;
}
export function resolveAutomationDate(a:Extract<AutomationAction,{type:'date'}>,snapshot:AutomationSnapshot,at:string,timeZone:string){
 if(a.date!==undefined)return a.date;
 if(a.offset===undefined||!a.basis)throw Error('Дата правила не настроена.');
 const value=a.basis==='today'?Temporal.Instant.from(at).toZonedDateTimeISO(timeZone).toPlainDate():snapshot.values[a.basis];
 if(!value)throw Error('У задачи нет опорной даты для правила.');
 const result=Temporal.PlainDate.from(String(value).slice(0,10)).add({days:a.offset}).toString();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(result))throw Error('Полученная дата выходит за поддерживаемый диапазон.');
 return result;
}
