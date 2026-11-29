import type {Task,Event,TaskDetails} from './work-types';
import {importedCustomValues} from './custom-fields';
import {asanaMembers} from './asana-members';
import {importedSchedule} from './task-schedule';
import {importedSubtaskOrder} from './subtask-order';
type ImportedTask=Parameters<typeof importedCustomValues>[0]&Parameters<typeof importedSchedule>[0]&{resource_subtype?:string;approval_status?:'pending'|'approved'|'rejected'|'changes_requested';followers?:{gid:string}[];assignee_section?:{gid:string;name:string};completed_at?:string|null};
type ImportedSource=Record<string,unknown>&ImportedTask&{task?:ImportedTask;stories?:{resource_subtype:string;created_by?:{gid:string}}[]};
export function taskDetails(tasks:Task[],sources:{object_id:string;payload:string}[],mapping:{source_id:string;member_id:string}[],events:Event[],files:{parent_id:string;name:string;url:string|null}[]){
 const member=asanaMembers(mapping),raw=new Map<string,ImportedSource>();
 for(const s of sources){try{raw.set(s.object_id,JSON.parse(s.payload));}catch{}}
 const children=new Map<string,Task[]>(),completion=new Map<string,string>(),assigned=new Map<string,string[]>(),created=new Set<string>(),attachments=new Map<string,TaskDetails['attachments']>();
 for(const t of tasks)if(t.parent_id&&!t.deleted){const group=children.get(t.parent_id)||[];group.push(t);children.set(t.parent_id,group);}
 for(const group of children.values())group.sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
 for(const e of events)if(e.task_id){
  if(['Задача завершена','Задача закрыта как дубликат'].includes(e.body)&&!completion.has(e.task_id))completion.set(e.task_id,e.created);
  if(e.body==='Изменён исполнитель'){const group=assigned.get(e.task_id)||[];group.push(e.author);assigned.set(e.task_id,group);}
  if(e.body==='Создана задача')created.add(e.task_id);
 }
 for(const f of files){const group=attachments.get(f.parent_id)||[];group.push({name:f.name,url:f.url});attachments.set(f.parent_id,group);}
 const details:Record<string,TaskDetails>={};
 for(const t of tasks){
  const source=raw.get(t.id)||{},s=source.task||source,schedule=importedSchedule(s,t.due);
  const subtaskOrder=importedSubtaskOrder(source,(children.get(t.id)||[]).map(child=>child.id));
  const assignedBy=[...(source.stories||[]).filter((e:{resource_subtype:string})=>e.resource_subtype==='assigned').map((e:{created_by?:{gid:string}})=>member(e.created_by?.gid)),...assigned.get(t.id)||[]];
  if(t.assignee&&created.has(t.id))assignedBy.push(t.author);
  const approval=s.approval_status?({pending:'pending',approved:'approved',rejected:'rejected',changes_requested:'changes'} as const)[s.approval_status]:undefined;
  details[t.id]={subtaskOrder,customValues:importedCustomValues(s,member),...schedule,start:schedule.start||null,kind:s.resource_subtype||'default_task',collaborators:(s.followers||[]).map((f:{gid:string})=>member(f.gid)).filter((value):value is string=>!!value),assignedBy:[...new Set(assignedBy.filter(Boolean))] as string[],assigneeSection:s.assignee_section?.gid&&s.assignee_section?.name?{id:s.assignee_section.gid,name:s.assignee_section.name}:undefined,completedAt:t.completed?(completion.get(t.id)||s.completed_at||null):null,attachments:attachments.get(t.id)||[]};
  if(approval)details[t.id].approval=approval;
 }
 return details;
}
