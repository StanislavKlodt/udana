import {numericField,dateField} from './field-formula';
import type {Task,WorkData} from './work-types';
import type {ViewSettings} from './view-settings';
import {availableFields,customLabel,customValue} from './custom-field-values';

export const taskSortOptions:[ViewSettings['sort'],string][]=[
 ['manual','Порядок проекта'],['start','Дата начала'],['due','Срок выполнения'],['author','Кем создано'],
 ['created','Создано'],['updated','Последнее изменение'],['completed','Выполнено'],['likes','Отметки «Нравится»'],
 ['title','По алфавиту'],['project','Проект'],['assignee','Исполнитель'],['priority','Приоритет'],
];
export function sortTasks(tasks:Task[],data:WorkData,s:ViewSettings,rank:(t:Task)=>number=()=>0){
 const names=new Map(data.members.map(m=>[m.id,m.name]));
 const field=availableFields(data).find(f=>f.id===s.customSortField);
 const value=(t:Task):string|number|null=>{
  if(s.sort==='start')return data.taskDetails?.[t.id]?.start?(data.taskDetails[t.id].start+'T'+(data.taskDetails[t.id].startTime||'23:59')):null;
  if(s.sort==='due')return t.due?t.due+'T'+(data.taskDetails?.[t.id]?.dueTime||'23:59'):null;
  if(s.sort==='completed')return data.taskDetails?.[t.id]?.completedAt||null;
  if(s.sort==='author'||s.sort==='assignee')return names.get(s.sort==='author'?t.author:t.assignee||'')||null;
  if(s.sort==='project')return data.projects.filter(p=>data.links.some(l=>l.task_id===t.id&&l.project_id===p.id)).map(p=>p.name).sort((a,b)=>a.localeCompare(b,'ru')).join(', ')||null;
  if(s.sort==='likes')return (data.reactions||[]).filter(r=>r.target_id===t.id&&r.emoji==='👍').length;
  if(s.sort==='priority')return ['high','normal','low'].indexOf(t.priority);
  if(s.sort==='custom'&&field){const v=customValue(data,t,field.id);return v===null||v===''||Array.isArray(v)&&!v.length?null:numericField(field)||field.type==='timer'?Number(v):dateField(field)?String(v):customLabel(field,v,data);}
  if(s.sort==='title')return t.title;
  if(s.sort==='updated')return t.updated;
  return t.created;
 };
 const direction=s.sortDirection==='desc'?-1:1;
 return [...tasks].sort((a,b)=>{
  if(s.sort==='manual')return rank(a)-rank(b);
  const av=value(a),bv=value(b);
  // Empty dates, assignees, projects and fields remain last in both directions.
  if(av===null||bv===null)return av===bv?rank(a)-rank(b):av===null?1:-1;
  const comparison=typeof av==='number'&&typeof bv==='number'?av-bv:String(av).localeCompare(String(bv),'ru',{numeric:true});
  return direction*comparison||rank(a)-rank(b);
 });
}
