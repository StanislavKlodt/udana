import {numericField} from './field-formula';
import type {Task,WorkData,Project} from './work-types';
import {dateOffset,type ViewSettings,type FilterRule} from './view-settings';
import {isTaskOverdue,instantDay} from './task-schedule';
import {availableFields,customLabel,customValue,customValues,matchesCustomRule} from './custom-field-values';

export function taskDate(t:Task,field:string,data:WorkData){if(['created','updated','completed'].includes(field))return instantDay(field==='completed'?data.taskDetails?.[t.id]?.completedAt:t[field as 'created'|'updated'],data.scheduleContext?.timeZone);return (field==='start'?data.taskDetails?.[t.id]?.start:field==='completed'?data.taskDetails?.[t.id]?.completedAt:field==='created'?t.created:field==='updated'?t.updated:t.due)?.slice(0,10)||'';}
export function matchesRule(t:Task,data:WorkData,r:FilterRule,today:string){
 if(r.field.startsWith('custom:')){const field=availableFields(data).find(f=>f.id===r.field.slice(7));return !!field&&matchesCustomRule(customValue(data,t,field.id),field,r.operator,r.value,r.to,data);}
 if(['author','kind','tag','collaborator'].includes(r.field)){
  const values=r.field==='author'?[t.author]:r.field==='kind'?[data.taskDetails?.[t.id]?.kind||'default_task']:r.field==='tag'?t.tags.split(',').map(v=>v.trim()).filter(Boolean):data.taskDetails?.[t.id]?.collaborators||[];
  if(r.operator==='empty')return !values.length;if(r.operator==='not-empty')return !!values.length;
  return r.operator==='not'?!values.includes(r.value):!r.value||values.includes(r.value);
 }
 const day=taskDate(t,r.field,data);
 if(r.operator==='empty')return !day;if(r.operator==='not-empty')return !!day;
 if(!r.value||r.value==='specific')return true;
 const weekEnd=dateOffset(today,6-((new Date(today+'T12:00:00Z').getUTCDay()+6)%7));
 const range:Record<string,[string,string]>={overdue:['0000-01-01',dateOffset(today,-1)],today:[today,today],tomorrow:[dateOffset(today,1),dateOffset(today,1)],week:[dateOffset(weekEnd,-6),weekEnd],'next-week':[dateOffset(weekEnd,1),dateOffset(weekEnd,7)],'next-14':[today,dateOffset(today,14)]};
 if(r.field==='due'&&r.value==='overdue'&&['is','not'].includes(r.operator)){const late=isTaskOverdue(t,data,today,true);return r.operator==='not'?!late:late;}
 const [from,to]=range[r.value]||[r.value,r.to||r.value];
 if(r.operator==='not')return !day||day<from||day>to;
 if(r.operator==='not-between')return !day||day<r.value||day>(r.to||r.value);
 if(!day)return false;
 if(r.operator==='before')return day<from;if(r.operator==='after')return day>to;
 if(r.operator==='between')return day>=r.value&&day<=(r.to||r.value);
 return day>=from&&day<=to;
}

export function filterTasks(tasks:Task[],data:WorkData,s:ViewSettings,today:string){
 const weekEnd=dateOffset(today,7-((new Date(today+'T12:00:00Z').getUTCDay()+6)%7)-1);
 return tasks.filter(t=>{
  if(s.status==='open'&&t.completed||s.status==='done'&&!t.completed||s.status==='overdue'&&!isTaskOverdue(t,data,today))return false;
  if(s.owner!=='all'&&(s.owner==='none'?!!t.assignee:t.assignee!==s.owner))return false;
  if(s.priorityFilter!=='all'&&t.priority!==s.priorityFilter)return false;
  if(s.taskType==='tasks'&&t.parent_id||s.taskType==='subtasks'&&!t.parent_id)return false;
  if((s.rules||[]).some(r=>!matchesRule(t,data,r,today)))return false;
  const links=data.links.filter(l=>l.task_id===t.id);
  if(s.projectFilter!=='all'&&(s.projectFilter==='none'?links.length>0:!links.some(l=>l.project_id===s.projectFilter)))return false;
  if(s.dueFilter==='all')return true;
  if(s.dueFilter==='none')return !t.due;
  if(!t.due)return false;
  if(s.dueFilter==='overdue')return isTaskOverdue(t,data,today,true);
  if(s.dueFilter==='today')return t.due===today;
  if(s.dueFilter==='tomorrow')return t.due===dateOffset(today,1);
  if(s.dueFilter==='week')return t.due>=dateOffset(weekEnd,-6)&&t.due<=weekEnd;
  if(s.dueFilter==='next-week')return t.due>weekEnd&&t.due<=dateOffset(weekEnd,7);
  if(s.dueFilter==='next-14')return t.due>=today&&t.due<=dateOffset(today,14);
  return (!s.dueFrom||t.due>=s.dueFrom)&&(!s.dueTo||t.due<=s.dueTo);
 });
}
export type TaskGroup={id:string;name:string;tasks:Task[];depth?:number;headingOnly?:boolean};
type GroupOptions=Pick<ViewSettings,'subgroup'|'groupDirection'|'subgroupDirection'|'showEmptyGroups'>;
export function groupTasks(tasks:Task[],data:WorkData,group:string,today:string,project?:Project,options?:GroupOptions):TaskGroup[]{
 let groups=baseGroups(tasks,data,group,today,project,!!options?.showEmptyGroups);
 if(options?.groupDirection==='desc')groups=[...groups].reverse();
 if(!options||options.subgroup==='none'||options.subgroup===group||group==='none')return groups;
 return groups.flatMap(g=>{
  let children=baseGroups(g.tasks,data,options.subgroup,today,project,options.showEmptyGroups);
  if(options.subgroupDirection==='desc')children=[...children].reverse();
  return [{...g,headingOnly:true,depth:0},...children.map(c=>({...c,id:g.id+'/'+c.id,depth:1}))];
 });
}
function baseGroups(tasks:Task[],data:WorkData,group:string,today:string,project?:Project,showEmpty=false):TaskGroup[]{
 const collect=(id:string,name:string,test:(t:Task)=>boolean)=>({id,name,tasks:tasks.filter(test)});
 const visible=(groups:TaskGroup[])=>showEmpty?groups:groups.filter(g=>g.tasks.length);
 if(group.startsWith('custom:')){
  const field=availableFields(data,project?.id).find(f=>f.id===group.slice(7));if(!field)return [{id:'all',name:'Поле недоступно',tasks}];
  const values=new Set(tasks.flatMap(t=>customValues(customValue(data,t,field.id))));
  const personKeys=new Set(field.type==='people'?tasks.flatMap(t=>{const value=customValue(data,t,field.id);return Array.isArray(value)?value.map(String):[];}):[]);
  const label=(key:string)=>customLabel(field,numericField(field)?Number(key):personKeys.has(key)?[key]:key,data);
  const keys=field.options.length?field.options.map(o=>o.id).concat([...values].filter(v=>!field.options.some(o=>o.id===v))):[...values].sort((a,b)=>numericField(field)?Number(a)-Number(b):(field.type==='people'?label(a).localeCompare(label(b),'ru'):a.localeCompare(b,'ru',{numeric:true})));
  return visible([...keys.map(key=>collect('cf:'+encodeURIComponent(field.id)+':'+encodeURIComponent(key),label(key),t=>customValues(customValue(data,t,field.id)).includes(key))),collect('cf:'+encodeURIComponent(field.id)+':','Без значения',t=>!customValues(customValue(data,t,field.id)).length)]);
 }
 if(['due','start','created','updated','completed'].includes(group)){
  const yesterday=dateOffset(today,-1),lastWeek=dateOffset(today,-7),tomorrow=dateOffset(today,1),nextWeek=dateOffset(today,7);
  const day=(t:Task)=>taskDate(t,group,data);
  return visible([collect('earlier','Ранее',t=>!!day(t)&&day(t)<lastWeek),collect('last-seven','Последние 7 дней',t=>!!day(t)&&day(t)>=lastWeek&&day(t)<yesterday),collect('yesterday','Вчера',t=>day(t)===yesterday),collect('today','Сегодня',t=>day(t)===today),collect('tomorrow','Завтра',t=>day(t)===tomorrow),collect('next-seven','Следующие 7 дней',t=>!!day(t)&&day(t)>tomorrow&&day(t)<=nextWeek),collect('later','Позже',t=>!!day(t)&&day(t)>nextWeek),collect('no-due',group==='due'?'Без срока':group==='completed'?'Не завершено':group==='start'?'Без даты начала':'Без даты',t=>!day(t))]);
 }
 if(group==='author')return visible(data.members.map(m=>collect(m.id,m.name,t=>t.author===m.id)));
 if(group==='assignee')return visible([collect('none','Без исполнителя',t=>!t.assignee),...data.members.map(m=>collect(m.id,m.name,t=>t.assignee===m.id))]);
 if(group==='project')return visible([...data.projects.map(p=>collect(p.id,p.name,t=>data.links.some(l=>l.task_id===t.id&&l.project_id===p.id))),collect('no-project','Без проекта',t=>!data.links.some(l=>l.task_id===t.id))]);
 if(group==='priority')return visible([['high','Высокий приоритет'],['normal','Обычный приоритет'],['low','Низкий приоритет']].map(([id,name])=>collect(id,name,t=>t.priority===id)));
 if(group==='status')return visible([collect('open','Незавершённые',t=>!t.completed),collect('done','Выполненные',t=>!!t.completed)]);
 if(group==='sections'&&project)return visible(data.sections.filter(s=>s.project_id===project.id).map(s=>collect(s.id,s.name,t=>data.links.some(l=>l.task_id===t.id&&l.section_id===s.id))));
 if(group==='sections'){
  const sections=new Map(Object.values(data.taskDetails||{}).flatMap(d=>d.assigneeSection?[[d.assigneeSection.id,d.assigneeSection.name] as const]:[]));
  return visible([...sections].map(([id,name])=>collect(id,name,t=>data.taskDetails?.[t.id]?.assigneeSection?.id===id)).concat(collect('no-section','Без раздела',t=>!data.taskDetails?.[t.id]?.assigneeSection)));
 }
 return [{id:'all',name:'Задачи',tasks}];
}
