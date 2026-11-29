import type {Task,WorkData,TaskDetails} from './work-types';

export function addPendingTask(data:WorkData,payload:Record<string,unknown>):WorkData {
 const now=new Date().toISOString();
 const text=(key:string,fallback='')=>typeof payload[key]==='string'?payload[key] as string:fallback;
 const task:Task={id:text('id'),title:text('title'),description:text('description'),
  assignee:text('assignee')||null,due:text('due')||null,completed:0,priority:text('priority','normal'),
  parent_id:text('parent_id')||null,tags:text('tags'),author:data.me.id,created:now,updated:now,version:1,deleted:0};
 const section=data.sections.find(s=>s.project_id===payload.project_id&&s.id===payload.section_id)
  ||data.sections.filter(s=>s.project_id===payload.project_id).sort((a,b)=>a.position-b.position)[0];
 const details:TaskDetails={start:text('start')||null,kind:text('kind','default_task'),collaborators:[],completedAt:null,attachments:[],
  ...(payload.customValues?{customValues:payload.customValues as TaskDetails['customValues']}:{}),
  ...(Array.isArray(payload.collaborators)?{collaborators:payload.collaborators as string[]}:{}),
  dueTime:text('dueTime')||null,startTime:text('startTime')||null,timeZone:text('timeZone')||null};
 return {...data,tasks:[task,...data.tasks.filter(t=>t.id!==task.id)],
  links:section?[...data.links,{task_id:task.id,project_id:section.project_id,section_id:section.id}]:data.links,
  taskDetails:{...data.taskDetails,[task.id]:details}};
}

export function retainPendingTasks(server:WorkData,current:WorkData|null,ids:Set<string>):WorkData {
 if(!current||server.me.id!==current.me.id||!ids.size)return server;
 const missing=new Set([...ids].filter(id=>!server.tasks.some(t=>t.id===id)));
 return {...server,tasks:[...current.tasks.filter(t=>missing.has(t.id)),...server.tasks],
  links:[...server.links,...current.links.filter(l=>missing.has(l.task_id))],
  taskDetails:{...server.taskDetails,...Object.fromEntries(Object.entries(current.taskDetails||{}).filter(([id])=>missing.has(id)))}};
}
