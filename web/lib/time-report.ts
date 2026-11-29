import type {Task,WorkData} from './work-types';
import {availableFields,customLabel,customValue,customValues} from './custom-field-values';
import type {TimeChart,TimeReportFact,TimeReportBucket} from './time-report-schema';
export * from './time-report-schema';

export function reportCountLabel(count:number,kind:'entries'|'tasks'){
 const forms=kind==='entries'?['запись времени','записи времени','записей времени']:['задача с оценкой','задачи с оценкой','задач с оценкой'];
 const ending=count%100>=11&&count%100<=14?2:count%10===1?0:count%10>=2&&count%10<=4?1:2;
 return count+' '+forms[ending];
}

export function reportTaskIds(roots:Task[],data:WorkData,includeSubtasks:boolean){
 const children=new Map<string,string[]>();for(const t of data.tasks)if(!t.deleted&&t.parent_id){const ids=children.get(t.parent_id)||[];ids.push(t.id);children.set(t.parent_id,ids);}
 const ids=new Set<string>(),pending=roots.filter(t=>!t.deleted).map(t=>t.id);
 while(pending.length){const id=pending.pop()!;if(ids.has(id))continue;ids.add(id);if(includeSubtasks)pending.push(...children.get(id)||[]);}
 return [...ids].sort();
}

export function timeReportBuckets(chart:TimeChart,roots:Task[],data:WorkData,facts:TimeReportFact[],projectId?:string){
 const ids=new Set(reportTaskIds(roots,data,chart.includeSubtasks)),tasks=new Map(data.tasks.map(t=>[t.id,t])),members=new Map(data.members.map(m=>[m.id,m.name])),projects=new Map(data.projects.map(p=>[p.id,p.name]));
 const links=new Map<string,typeof data.links>();for(const l of data.links){const list=links.get(l.task_id)||[];list.push(l);links.set(l.task_id,list);}
 const fields=new Map(availableFields(data).map(f=>[f.id,f])),sections=new Map(data.sections.map(s=>[s.id,s]));
 const groupLinks=(task:Task)=>{let next:Task|undefined=task;const seen=new Set<string>();while(next&&!seen.has(next.id)){seen.add(next.id);const own=(links.get(next.id)||[]).filter(l=>!projectId||l.project_id===projectId);if(own.length)return own;next=next.parent_id?tasks.get(next.parent_id):undefined;}return [];};
 const group=(task:Task,f:TimeReportFact):{id:string;label:string;member?:string}[]=>{
  if(chart.group==='member'||chart.group==='assignee'){const id=chart.group==='member'?f.member:task.assignee;return [{id:id||'none',label:id?members.get(id)||'Недоступный участник':'Без исполнителя',member:id||undefined}];}
  if(chart.group==='date')return [{id:f.day||'none',label:f.day?new Date(f.day+'T12:00:00Z').toLocaleDateString('ru',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}):'Без срока'}];
  if(chart.group==='project'){const projectIds=chart.measure==='actual'?[f.project]:(links.get(task.id)||[]).map(l=>l.project_id);return [...new Set(projectIds.length?projectIds:[null])].map(id=>({id:id||'none',label:id?projects.get(id)||'Недоступный проект':'Без проекта'}));}
  if(chart.group==='section'){const entries=groupLinks(task);return [...new Map(entries.map(l=>[l.section_id,{id:l.section_id,label:sections.get(l.section_id)?.name||'Без раздела'}])).values()].concat(entries.length?[]:[{id:'none',label:'Без раздела'}]);}
  const field=fields.get(chart.group.slice(7));if(!field)return [{id:'none',label:'Поле недоступно'}];
  const value=customValue(data,task,field.id),values=customValues(value);return values.length?values.map(v=>({id:v,label:customLabel(field,Array.isArray(value)?[v]:value,data)})):[{id:'none',label:'Без значения'}];
 };
 const selected:TimeReportFact[]=chart.measure==='actual'?facts.filter(f=>ids.has(f.task)):data.timeTracking?.estimates.filter(e=>ids.has(e.task)&&e.minutes!==null).map(e=>({task:e.task,member:tasks.get(e.task)?.assignee||'',project:null,day:tasks.get(e.task)?.due||'',milliseconds:e.minutes!*60000,entries:0}))||[];
 const buckets=new Map<string,TimeReportBucket>(),bucketTasks=new Map<string,Set<string>>(),included=new Set<string>(),includedFacts:TimeReportFact[]=[];let total=0,entryCount=0;
 for(const fact of selected){const task=tasks.get(fact.task);if(!task||task.deleted)continue;
  if(chart.from&&(!fact.day||fact.day<chart.from)||chart.to&&(!fact.day||fact.day>chart.to))continue;
  const employee=chart.measure==='actual'?fact.member:task.assignee;if(chart.members.length&&!chart.members.includes(employee||''))continue;
  if(chart.project!=='all'&&(chart.measure==='actual'?(chart.project==='none'?fact.project!==null:fact.project!==chart.project):(chart.project==='none'?(links.get(task.id)||[]).length>0:!(links.get(task.id)||[]).some(l=>l.project_id===chart.project))))continue;
  total+=fact.milliseconds;entryCount+=fact.entries;included.add(fact.task);includedFacts.push(fact);
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(entryCount))throw Error('Итог слишком велик. Выберите меньший период.');
  for(const g of group(task,fact)){const bucket=buckets.get(g.id)||{...g,milliseconds:0,entries:0,tasks:[],facts:[]},taskSet=bucketTasks.get(g.id)||new Set<string>();bucket.milliseconds+=fact.milliseconds;bucket.entries+=fact.entries;bucket.facts.push(fact);if(!taskSet.has(fact.task))bucket.tasks.push(fact.task);taskSet.add(fact.task);bucketTasks.set(g.id,taskSet);buckets.set(g.id,bucket);}
 }
 const rows=[...buckets.values()].sort((a,b)=>chart.group==='date'?a.id.localeCompare(b.id):b.milliseconds-a.milliseconds||a.label.localeCompare(b.label,'ru'));
 return {rows,total,entryCount,tasks:[...included],facts:includedFacts,overlap:rows.reduce((s,r)=>s+r.milliseconds,0)>total};
}
