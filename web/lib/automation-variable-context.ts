import type {Query} from './postgres-adapter';
import type {Task,Member,Project,Section,Link} from './work-types';
import type {AutomationVariableContext,AutomationVariableTask} from './automation-variables';
import type {AutomationQueueItem} from './automation-outbox';
import {automationProjectFields} from './automation-validation';
import {metadataFromAutomationContext} from './automation-snapshots';
import {readTaskMetadata} from './task-metadata-server';
import {automationTaskSnapshot} from './automation-task-snapshot';
import {automationFormulaMetadata} from './automation-formula-values';
import {readTimeValues,timeCustomValues} from './time-tracking-values';

export async function readAutomationVariableTask(q:Query,id:string,project:string):Promise<AutomationVariableTask>{
 const task=(await q('SELECT * FROM work.tasks WHERE id=$1 AND deleted=0',[id])).rows[0] as Task|undefined;
 if(!task)throw Error('Созданная задача переменной не найдена.');
 const meta=(await readTaskMetadata(q,[task])).get(id)||{},links=(await q('SELECT * FROM work.task_projects WHERE task_id=$1',[id])).rows as Link[];
 const time=(await readTimeValues(q,[id])).get(id),snapshot=automationTaskSnapshot(task,time?{...meta,customValues:{...meta.customValues,...timeCustomValues(time)}}:meta,links,project);
 return {id,title:task.title,description:task.description,created:task.created,values:snapshot.values,schedule:snapshot.schedule};
}
export async function automationVariableContext(q:Query,event:AutomationQueueItem,projectId:string,timeZone:string):Promise<AutomationVariableContext>{
 const project=(await q('SELECT * FROM work.projects WHERE id=$1',[projectId])).rows[0] as Project|undefined;
 if(!project)throw Error('Исходный проект переменных не найден.');
 const members=(await q('SELECT id,name,email FROM work.members ORDER BY id',[])).rows as Member[];
 const fields=await automationProjectFields(q,projectId),at=new Date(event.occurred_at).toISOString();
 const result:AutomationVariableContext={project:{id:project.id,name:project.name},members,fields,actor:event.actor,at,timeZone,origin:process.env.WORK_APP_ORIGIN,outputs:new Map()};
 if(event.operation==='WEBHOOK')result.request=(event.context?.request as {actionData?:unknown}|undefined)?.actionData;
 if(event.task_id===null)return result;
 const latest=(await q("SELECT context FROM work.automation_events WHERE root_id=$1 AND task_id=$2 AND trace=$3::jsonb AND context IS NOT NULL AND (entity=$4 OR $4 NOT IN ('task_unblocked','subtasks_status') AND entity NOT IN ('task_unblocked','subtasks_status')) ORDER BY id DESC LIMIT 1",[event.root_id,event.task_id,JSON.stringify(event.trace),event.entity])).rows[0]?.context as Record<string,unknown>|undefined;
 const capture=latest||event.context;
 const captured=capture?.task as Task|undefined,links=capture?.links as Link[]|undefined;
 if(!captured||captured.id!==event.task_id||!links)throw Error('У переменных отсутствует сохранённая исходная задача.');
 let meta=metadataFromAutomationContext(capture!);
 meta=await automationFormulaMetadata(q,captured,meta,links,projectId,fields,at,true);
 const sectionId=links.find(l=>l.project_id===projectId)?.section_id;
 const section=sectionId?(await q('SELECT id,name FROM work.sections WHERE id=$1 AND project_id=$2',[sectionId,projectId])).rows[0] as Section|undefined:undefined;
 if(section)result.section={id:section.id,name:section.name};
 const snapshot=automationTaskSnapshot(captured,meta,links,projectId);
 result.task={id:captured.id,title:captured.title,description:captured.description,created:captured.created,values:snapshot.values,schedule:snapshot.schedule,formulaErrors:meta.formulaErrors};
 return result;
}
