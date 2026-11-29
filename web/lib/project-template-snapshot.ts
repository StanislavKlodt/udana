import type {Query} from './postgres-adapter';
import type {Task,Section,Project} from './work-types';
import {readTaskMetadata} from './task-metadata-server';
import {readProjectDetails} from './project-details';
import {readProjectFields} from './custom-fields';
import {visibleProjectViews} from './project-views';
import {completeOrder,orderSchema} from './task-order';
import importedOrder from '../app/work/project-task-order.json';
import {templateSnapshotSchema,type TemplateSnapshot} from './project-template-types';
import {WorkError} from './database';
import {cleanRichText} from './rich-text';
import {readCopiedEstimates,copiedTimeValues} from './time-copy';

export async function captureProjectTemplate(q:Query,projectId:string):Promise<TemplateSnapshot>{
 const project=(await q('SELECT * FROM work.projects WHERE id=$1',[projectId])).rows[0] as unknown as Project;
 if(!project)throw new WorkError('Исходный проект не найден.',404);
 const sections=(await q('SELECT * FROM work.sections WHERE project_id=$1 ORDER BY position,id',[projectId])).rows as unknown as Section[];
 const tasks=(await q('WITH RECURSIVE tree AS (SELECT t.id FROM work.tasks t JOIN work.task_projects l ON l.task_id=t.id WHERE l.project_id=$1 AND t.deleted=0 UNION SELECT t.id FROM work.tasks t JOIN tree p ON t.parent_id=p.id WHERE t.deleted=0) SELECT t.* FROM work.tasks t JOIN tree ON t.id=tree.id LIMIT 201',[projectId])).rows as unknown as Task[];
 if(tasks.length>200||sections.length>100)throw new WorkError('В шаблоне поддерживается до 200 задач и 100 разделов.');
 const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project' AND object_id=$1",[projectId])).rows as {object_id:string;payload:string}[];
 const settings=(await q("SELECT key,value FROM work.auth_settings WHERE key=ANY($1::text[]) OR key LIKE 'field-definition:%' OR key=ANY($2::text[])",[[`project:${projectId}`,`project-fields:${projectId}`,`section-order:project:${projectId}`,`task-order:project:${projectId}`],tasks.map(t=>'task-order:subtasks:'+t.id)])).rows as {key:string;value:string}[];
 const members=(await q('SELECT source_id,member_id FROM work.asana_member_map',[])).rows as {source_id:string;member_id:string}[];
 const details=readProjectDetails(sources,settings,members).projectDetails[projectId],metadata=await readTaskMetadata(q,tasks),ids=tasks.map(t=>t.id),known=new Set(ids);
 const estimates=await readCopiedEstimates(q,ids);
 const links=(await q('SELECT task_id,section_id FROM work.task_projects WHERE project_id=$1',[projectId])).rows;
 const order=(key:string,valid:string[],fallback:string[])=>{const row=settings.find(s=>s.key===key);const parsed=row?orderSchema.safeParse(JSON.parse(row.value)):null;return completeOrder(parsed?.success?parsed.data.ids:[],valid,fallback);};
 const sectionOrder=order('section-order:project:'+projectId,sections.map(s=>s.id),sections.map(s=>s.id));
 const taskOrder=order('task-order:project:'+projectId,ids,(importedOrder as Record<string,string[]>)[projectId]||tasks.slice().sort((a,b)=>b.created.localeCompare(a.created)).map(t=>t.id));
 const childOrders:Record<string,string[]>={};for(const t of tasks){if(!t.parent_id)continue;const parent=t.parent_id;if(!childOrders[parent]){const children=tasks.filter(x=>x.parent_id===parent).sort((a,b)=>a.created.localeCompare(b.created)).map(x=>x.id);childOrders[parent]=order('task-order:subtasks:'+parent,children,children);}}
 const rank=new Map(taskOrder.map((id,i)=>[id,i]));tasks.sort((a,b)=>(rank.get(a.id)||0)-(rank.get(b.id)||0));
 const deps=(await q('SELECT task_id,depends_on,type FROM work.task_dependencies WHERE task_id=ANY($1::text[]) AND depends_on=ANY($1::text[])',[ids])).rows;
 const snapshot={description:project.description,color:project.color,views:visibleProjectViews(details),resources:details?.resources||[],workingDays:details?.workingDays||[1,2,3,4,5],workingDayMode:details?.workingDayMode,workHours:details?.workHours,sections:sections.length?sectionOrder.map(id=>({id,name:sections.find(s=>s.id===id)!.name})):[{id:'blank',name:'Раздел без названия'}],tasks:tasks.filter(t=>t.title.trim()).map(t=>{const m=metadata.get(t.id);return {id:t.id,title:t.title,description:t.description,descriptionHtml:m?.descriptionHtml?cleanRichText(m.descriptionHtml):null,section:String(links.find(l=>l.task_id===t.id)?.section_id||'')||null,parent:t.parent_id&&known.has(t.parent_id)?t.parent_id:null,assignee:t.assignee,due:t.due,start:m?.start||null,dueTime:m?.dueTime||null,startTime:m?.startTime||null,timeZone:m?.timeZone||null,kind:m?.kind==='milestone'?'milestone':m?.kind==='approval'?'approval':'task',priority:t.priority,tags:t.tags,customValues:copiedTimeValues(m?.customValues,estimates!==null)||{},...(estimates?.has(t.id)?{estimatedMinutes:estimates.get(t.id)}:{})};}),fields:readProjectFields(sources,settings)[projectId]||[],subtaskOrders:childOrders,dependencies:deps.map(d=>({task:String(d.task_id),predecessor:String(d.depends_on),type:d.type||'FS'}))};
 // Ignore untitled drafts and their dependent links; a template never captures a half-entered row.
 const captured=new Set(snapshot.tasks.map(t=>t.id));snapshot.dependencies=snapshot.dependencies.filter(d=>captured.has(d.task)&&captured.has(d.predecessor));
 snapshot.subtaskOrders=Object.fromEntries(Object.entries(snapshot.subtaskOrders).filter(([parent])=>captured.has(parent)).map(([parent,ids])=>[parent,ids.filter(id=>captured.has(id))]));
 snapshot.tasks=snapshot.tasks.map(t=>({...t,parent:t.parent&&captured.has(t.parent)?t.parent:null}));
 const result=templateSnapshotSchema.parse(snapshot);
 if(Buffer.byteLength(JSON.stringify(result),'utf8')>2*1024*1024)throw new WorkError('Содержимое шаблона превышает 2 МБ.');
 return result;
}
