import type {AutomationDefinition,AutomationAction} from './automation-types';
import {automationBindingTargets,automationReferenceStyles,type AutomationReference,type AutomationTemplate} from './automation-variable-types';
import type {CustomField} from './work-types';
const isPerson=(r:AutomationReference)=>r.source==='run'&&r.property==='actor'||r.source==='task'&&['author','assignee'].includes(r.property);
const isDate=(r:AutomationReference)=>r.source==='run'&&r.property==='date'||['task','step'].includes(r.source)&&'property' in r&&['due','start','created'].includes(r.property);
export function automationBindingIssues(d:AutomationDefinition,fields?:CustomField[]):string[]{
 const issues:string[]=[],scheduled=d.triggers.some(t=>t.type==='scheduled'),webhook=d.triggers.some(t=>t.type==='webhook');
 for(const branch of d.branches){
  const prior=new Map<string,AutomationAction>();
  for(const action of branch.actions){
   for(const [target,template] of Object.entries(action.bindings||{})){
    if(!automationBindingTargets[action.type]?.includes(target as never))issues.push('Для этого действия нет поля переменной «'+target+'».');
    if(action.type==='assign'&&action.mode==='round-robin')issues.push('Переменная исполнителя несовместима с распределением по очереди.');
    const targetFieldType=fields&&action.type==='field'?fields.find(f=>'custom:'+f.id===action.field)?.type:undefined;
    const typed=['member','assignee','date','due','start'].includes(target)||target==='value'&&!!targetFieldType&&targetFieldType!=='text';
    if(typed&&(template.parts.length!==1||!('reference' in template.parts[0])))issues.push('Для даты, участника или числа нужна одна переменная без дополнительного текста.');
    for(const part of (template as AutomationTemplate).parts){
     if(!('reference' in part))continue;const r=part.reference;
     if(!automationReferenceStyles(r).includes(r.style))issues.push('Этот способ отображения не подходит для переменной.');
     if(r.source==='task'){
      if(scheduled)issues.push('У запуска по расписанию нет исходной задачи.');
      if(r.property==='custom'&&!r.field||r.property!=='custom'&&r.field!==undefined)issues.push('Выберите корректное пользовательское поле переменной.');
      if(r.property==='custom'&&fields&&!fields.some(f=>f.id===r.field))issues.push('Поле переменной больше не доступно в исходном проекте.');
     }
     if(r.source==='project'&&r.property==='section'&&scheduled)issues.push('У проектного запуска нет исходного раздела задачи.');
     if(r.source==='request'&&!webhook)issues.push('Данные входящего запроса доступны только webhook.');
     if(r.source==='step'){
      const previous=prior.get(r.step);
      if(!previous)issues.push('Переменная может ссылаться только на предыдущий шаг этой ветви.');
      else if(['task','start','due','created'].includes(r.property)&&previous.type!=='create-task'||r.property==='comment'&&previous.type!=='comment'||r.property==='text'&&previous.type!=='comment')issues.push('У выбранного шага нет этого результата.');
      if(previous?.scope?.type==='tasks')issues.push('Результат массового действия содержит несколько объектов; выберите исходную переменную.');
     }
     if(['member','assignee'].includes(target)&&(!isPerson(r)&&r.source!=='request'&&!(r.source==='task'&&r.property==='custom')||!['default','raw','id'].includes(r.style)))issues.push('Для исполнителя нужна переменная человека или ID из запроса.');
     if(['date','due','start'].includes(target)&&(!isDate(r)&&r.source!=='request'&&!(r.source==='task'&&r.property==='custom')||!['default','raw'].includes(r.style)))issues.push('Для срока нужна переменная даты или дата из запроса.');
    }
   }
   prior.set(action.id,action);
  }
 }
 return [...new Set(issues)];
}
