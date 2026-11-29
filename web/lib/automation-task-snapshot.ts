import type {Task,TaskDetails,Link,WorkData} from './work-types';
import type {AutomationSnapshot} from './automation-types';

export function automationTaskSnapshot(t:Task,meta:Partial<TaskDetails>,links:Link[],project:string):AutomationSnapshot{
 const values:AutomationSnapshot['values']={title:t.title,description:t.description,assignee:t.assignee,due:t.due,start:meta.start||null,completed:Boolean(t.completed),priority:t.priority,kind:meta.kind||'default_task',approval:meta.approval||'pending',collaborators:meta.collaborators||[],author:t.author,section:links.find(l=>l.project_id===project)?.section_id||null,tags:t.tags.split(',').map(s=>s.trim()).filter(Boolean)};
 for(const [id,value] of Object.entries(meta.customValues||{}))values['custom:'+id]=value;
 values.projects=[...new Set(links.filter(link=>link.task_id===t.id).map(link=>link.project_id))];
 return {id:t.id,parent:t.parent_id,deleted:Boolean(t.deleted),values,formulaErrors:meta.formulaErrors,schedule:{dueAt:meta.dueAt||null,startAt:meta.startAt||null}};
}

export function automationScopeSnapshots(data:WorkData,project:string){
 const links=new Map<string,Link[]>();
 for(const link of data.links){const list=links.get(link.task_id)||[];list.push(link);links.set(link.task_id,list);}
 const tasks=new Map(data.tasks.map(t=>[t.id,t])),comments=new Set(data.comments.map(c=>c.task_id)),children=new Map<string,Task[]>();
 for(const t of data.tasks)if(t.parent_id&&!t.deleted){const list=children.get(t.parent_id)||[];list.push(t);children.set(t.parent_id,list);}
 return data.tasks.filter(t=>!t.deleted&&links.get(t.id)?.some(link=>link.project_id===project)).map(t=>{
  const s=automationTaskSnapshot(t,data.taskDetails?.[t.id]||{},links.get(t.id)!,project);
  s.values['has-comments']=comments.has(t.id);
  s.values['has-attachments']=!!data.taskDetails?.[t.id]?.attachments.some(a=>!a.deleted);
  s.values.unblocked=!(data.dependencies||[]).some(d=>d.task_id===t.id&&tasks.has(d.depends_on)&&!tasks.get(d.depends_on)!.deleted&&!tasks.get(d.depends_on)!.completed);
  const own=children.get(t.id)||[];s.values['subtasks-completed']=!own.length?null:own.every(t=>t.completed===1)?true:own.every(t=>t.completed===0)?false:null;
  s.values.form=data.taskFormSources?.[t.id]||[];
  return s;
 });
}
