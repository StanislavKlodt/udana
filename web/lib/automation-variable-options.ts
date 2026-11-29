import type {AutomationReference,AutomationBindingTarget} from './automation-variable-types';
import {automationReferenceStyles} from './automation-variable-types';
import type {CustomField} from './work-types';
import type {DraftAction} from './automation-catalog';
export type AutomationVariableChoice={label:string;reference:AutomationReference};
export type AutomationVariableGroup={id:string;label:string;choices:AutomationVariableChoice[];more?:boolean};
const taskLabels={task:'Задача',author:'Создатель задачи',assignee:'Исполнитель',start:'Дата начала',due:'Срок выполнения',created:'Дата создания'};
export const automationStyleLabels:Record<string,string>={default:'По умолчанию',url:'URL',raw:'Исходное значение',name:'Имя / название',id:'ID',email:'Email',description:'Описание',json:'JSON'};
export function variableChoices({scheduled,webhook,fields,previous,sample,target,requestLimit=50,sourceName}:{scheduled:boolean;webhook:boolean;fields:CustomField[];previous:DraftAction[];sample:unknown;target:AutomationBindingTarget;requestLimit?:number;sourceName?:string}):AutomationVariableGroup[]{
 const person=['member','assignee'].includes(target),date=['date','due','start'].includes(target),typed=person||date;
 const groups:AutomationVariableGroup[]=[];
 if(!scheduled){
  const task=(Object.entries(taskLabels) as [keyof typeof taskLabels,string][]).filter(([key])=>!typed||person&&['author','assignee'].includes(key)||date&&['start','due','created'].includes(key)).map(([property,label])=>({label,reference:{source:'task',property,style:'default'} as AutomationReference}));
  task.push(...fields.filter(f=>!typed||person&&f.type==='people'||date&&(f.type==='date'||f.type==='formula'&&f.formula?.resultType==='date')).map(f=>({label:f.name,reference:{source:'task',property:'custom',field:f.id,style:'default'} as AutomationReference})));
  if(!typed)task.push({label:'Проект',reference:{source:'project',property:'project',style:'default'}},{label:'Раздел',reference:{source:'project',property:'section',style:'default'}});
  groups.push({id:'source',label:sourceName||'Задача',choices:task});
 }else if(!typed)groups.push({id:'source',label:sourceName||'Проект',choices:[{label:'Проект',reference:{source:'project',property:'project',style:'default'}}]});
 groups.push({id:'run',label:'Сведения о запуске',choices:[...(!date?[{label:'Инициатор запуска',reference:{source:'run',property:'actor',style:'default'} as AutomationReference}]:[]),...(!person?[{label:'Дата запуска',reference:{source:'run',property:'date',style:'default'} as AutomationReference}]:[])]});
 if(webhook){
  const choices:AutomationVariableChoice[]=[];
  const walk=(value:unknown,path:(string|number)[])=>{
   if(path.length>10||choices.length>requestLimit)return;
   if(path.length)choices.push({label:path.map(p=>typeof p==='number'?'['+p+']':p).join('.'),reference:{source:'request',path,style:'raw'}});
   if(value!==null&&typeof value==='object')for(const [key,child] of Object.entries(value)){walk(child,[...path,Array.isArray(value)?Number(key):key]);if(choices.length>requestLimit)break;}
  };walk(sample,[]);groups.push({id:'request',label:'Входящий запрос',choices:choices.slice(0,requestLimit),more:choices.length>requestLimit});
 }
 const stepChoices:AutomationVariableChoice[]=[];
 for(const a of previous){
  if(a.scope?.type==='tasks')continue;const label=a.outputName||'Шаг '+(previous.indexOf(a)+1);
  if(a.type==='create-task'&&!person)for(const property of (date?['start','due','created']:['task','start','due','created']) as ('task'|'start'|'due'|'created')[])stepChoices.push({label:label+' · '+taskLabels[property],reference:{source:'step',step:a.id,property,style:'default'}});
  if(a.type==='comment'&&!typed)stepChoices.push({label:label+' · Текст',reference:{source:'step',step:a.id,property:'text',style:'default'}});
 }
 if(stepChoices.length)groups.push({id:'steps',label:'Результаты шагов',choices:stepChoices});
 return groups;
}
export function variableLabel(r:AutomationReference,fields:CustomField[],previous:DraftAction[]){
 if(r.source==='task')return r.property==='custom'?fields.find(f=>f.id===r.field)?.name||'Удалённое поле':taskLabels[r.property];
 if(r.source==='project')return r.property==='project'?'Проект':'Раздел';
 if(r.source==='run')return r.property==='actor'?'Инициатор запуска':'Дата запуска';
 if(r.source==='request')return 'Запрос: '+r.path.map(p=>typeof p==='number'?'['+p+']':p).join('.');
 const index=previous.findIndex(a=>a.id===r.step);
 return (previous[index]?.outputName||(index<0?'Удалённый шаг':'Шаг '+(index+1)))+' · '+({task:'Задача',comment:'Комментарий',text:'Текст',start:'Дата начала',due:'Срок выполнения',created:'Дата создания'}[r.property]);
}
export function variableStyles(r:AutomationReference,target:AutomationBindingTarget){return automationReferenceStyles(r).filter(style=>!['member','assignee','date','due','start'].includes(target)||['default','raw','id'].includes(style));}
