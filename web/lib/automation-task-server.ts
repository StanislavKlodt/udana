import {z} from 'zod';
import {database,WorkError} from './database';
import {automationDefinitionSchema} from './automation-types';
export type TaskAutomationCommand={id:string;projectId:string;projectName:string;name:string;label:string};
const taskKey=z.string().min(1).max(200);
export async function readTaskAutomationCommands(task:string){
 taskKey.parse(task);
 return database().transaction(async q=>{
  const t=(await q('SELECT id,parent_id FROM work.tasks WHERE id=$1 AND deleted=0',[task])).rows[0];if(!t)throw new WorkError('Задача недоступна.',404);
  const rows=(await q('SELECT r.id,r.project_id,r.published,p.name AS project_name FROM work.project_rules r JOIN work.task_projects tp ON tp.project_id=r.project_id JOIN work.projects p ON p.id=r.project_id JOIN work.accounts a ON a.id=r.owner WHERE tp.task_id=$1 AND p.archived=0 AND a.active=1 AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL ORDER BY p.name,r.id',[task])).rows;
  const commands:TaskAutomationCommand[]=[];
  for(const row of rows){const rule=automationDefinitionSchema.parse(row.published),trigger=rule.triggers.find(t=>t.type==='manual');if(!trigger||rule.source==='tasks'&&t.parent_id||rule.source==='subtasks'&&!t.parent_id)continue;commands.push({id:String(row.id),projectId:String(row.project_id),projectName:String(row.project_name),name:rule.name,label:trigger.label!});}
  return {commands};
 });
}
export async function readTaskAutomationRun(event:string,rule:string,task:string){
 z.string().regex(/^[1-9]\d{0,18}$/).refine(s=>BigInt(s)<=BigInt('9223372036854775807')).parse(event);z.string().uuid().parse(rule);taskKey.parse(task);
 return database().transaction(async q=>{
  const run=(await q("SELECT COALESCE(r.status,CASE WHEN e.error IS NOT NULL THEN 'error' WHEN e.processed_at IS NULL THEN 'queued' ELSE 'skipped' END) status,COALESCE(r.error,e.error) error,e.processed_at FROM work.automation_events e LEFT JOIN work.automation_runs r ON r.event_id=e.id AND r.rule_id=$2 WHERE e.id=$1 AND e.task_id=$3 AND e.operation='MANUAL' AND e.after_row->>'ruleId'=$2",[event,rule,task])).rows[0];
  if(!run)throw new WorkError('Запуск не найден.',404);
  return {status:run.status as 'success'|'error'|'queued'|'skipped',error:run.error as string|null,finished:!!run.processed_at};
 });
}
