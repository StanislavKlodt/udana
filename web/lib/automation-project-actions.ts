import {automationCreatedSchedule} from './automation-created-schedule';
import type {Query} from './postgres-adapter';
import type {Project,ProjectDetails} from './work-types';
import type {AutomationAction,AutomationSnapshot} from './automation-types';
import {automationObjectId,type AutomationActionContext,type AutomationActionResult} from './automation-actions';
import {readProjectDetails} from './project-details';
import {emptyProjectDetails} from './workspace-views';
import {resolveAutomationDate} from './automation-plan';
import {taskCreateInTransaction} from './task-card-server';
import {WorkError} from './work-server';

export async function automationProjectSnapshot(q:Query,id:string){
 const row=(await q('SELECT * FROM work.projects WHERE id=$1 FOR SHARE',[id])).rows[0] as Project|undefined;
 if(!row)return null;
 const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project' AND object_id=$1",[id])).rows as {object_id:string;payload:string}[];
 const settings=(await q('SELECT key,value FROM work.auth_settings WHERE key=$1',['project:'+id])).rows as {key:string;value:string}[];
 const map=(await q('SELECT source_id,member_id FROM work.asana_member_map',[])).rows as {source_id:string;member_id:string}[];
 const details=readProjectDetails(sources,settings,map).projectDetails[id]||emptyProjectDetails;
 const snapshot:AutomationSnapshot={id,parent:null,deleted:!!row.archived,values:{title:row.name,description:row.description,assignee:details.owner,due:details.due,completed:details.status==='complete',collaborators:details.members}};
 return {row,details,snapshot};
}
export async function executeAutomationProjectAction(q:Query,a:AutomationAction,context:AutomationActionContext,project:string):Promise<AutomationActionResult>{
 if(!(await q('SELECT id FROM work.projects WHERE id=$1 FOR UPDATE',[project])).rows.length)throw new WorkError('Проект действия не найден.',404);
 const current=await automationProjectSnapshot(q,project);if(!current||current.row.archived)throw new WorkError('Проект действия находится в архиве.',409);
 const result:AutomationActionResult={id:a.id,type:a.type,changed:false,project};
 let patch:Partial<ProjectDetails>|undefined;
 switch(a.type){
  case 'project-title':if(current.row.name!==a.text){await q('UPDATE work.projects SET name=$2 WHERE id=$1',[project,a.text]);result.changed=true;}break;
  case 'project-owner':if(a.member&&!(await q('SELECT id FROM work.members WHERE id=$1',[a.member])).rows.length)throw new WorkError('Владелец проекта переменной не найден.');if(current.details.owner!==a.member)patch={owner:a.member};break;
  case 'project-complete':if((current.details.status==='complete')!==a.completed)patch={status:a.completed?'complete':'none'};break;
  case 'project-archive':if(Boolean(current.row.archived)!==a.archived){await q('UPDATE work.projects SET archived=$2 WHERE id=$1',[project,a.archived?1:0]);result.changed=true;}break;
  case 'project-members':{
   const members=a.mode==='add'?[...new Set([...current.details.members,...a.members])]:current.details.members.filter(id=>!a.members.includes(id));
   if(JSON.stringify([...members].sort())!==JSON.stringify([...current.details.members].sort()))patch={members};break;
  }
  case 'project-date':{
   const date=resolveAutomationDate({id:a.id,type:'date',field:'due',...(a.date!==undefined?{date:a.date}:{basis:a.basis,offset:a.offset})},current.snapshot,context.at,context.timeZone);
   if(current.details.due!==date)patch={due:date};break;
  }
  case 'project-portfolio':{
   if(!(await q('SELECT id FROM work.portfolios WHERE id=$1 FOR SHARE',[a.portfolio])).rows.length)throw new WorkError('Портфель действия недоступен.',409);
   if(a.mode==='move'){const removed=await q('DELETE FROM work.portfolio_projects WHERE project_id=$1 AND portfolio_id<>$2',[project,a.portfolio]);result.changed=!!removed.rowCount;}
   const added=await q('INSERT INTO work.portfolio_projects(portfolio_id,project_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[a.portfolio,project]);result.changed=result.changed||!!added.rowCount;break;
  }
  case 'create-task':{
   if(a.subtask||a.project!==project)throw new WorkError('У проектного запуска нет исходной задачи для создания подзадачи.');
   const made=await taskCreateInTransaction(q,{id:automationObjectId({...context,task:'project:'+project},a.id),title:a.title,description:a.description,...(context.rich?.description?{descriptionHtml:context.rich.description}:{}),assignee:a.assignee,...await automationCreatedSchedule(q,a,context),kind:a.kind,...(a.kind==='approval'?{approval:'pending'}:{}),project_id:project,section_id:a.section},context.owner);
   result.changed=made.created;result.task=made.id;break;
  }
  default:throw new WorkError('Это действие не поддерживает проектную область.');
 }
 if(patch){await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['project:'+project,JSON.stringify({...current.details,...patch})]);result.changed=true;}
 return result;
}
