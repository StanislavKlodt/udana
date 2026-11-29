import {z} from 'zod';
import {createHash} from 'node:crypto';
import {database,WorkError} from './work-server';
import type {Query} from './postgres-adapter';
import {automationDraftSchema,type ProjectAutomation} from './automation-draft';
import {automationDefinitionSchema} from './automation-types';
import {automationProjectFields,validateAutomationDefinition} from './automation-validation';

const key=z.string().min(1).max(200),uuid=z.string().uuid();
const actions=z.enum(['rule.save','rule.publish','rule.pause','rule.resume','rule.delete','rule.restore']);
const commandSchema=z.object({id:uuid,requestId:uuid,projectId:key.optional(),version:z.number().int().positive().optional(),definition:automationDraftSchema.optional()}).strict();
const cursor=z.string().regex(/^[1-9]\d{0,18}$/).refine(s=>BigInt(s)<=BigInt('9223372036854775807'));
export type AutomationHistoryRun={eventId:string;ruleVersion:number;status:'success'|'error'|'skipped'|'queued';branchId:string|null;actions:unknown[];error:string|null;taskId:string|null;operation:string;created:string;occurredAt:string;attempts:number;processedAt:string|null;availableAt:string};
function iso(v:unknown){return v instanceof Date?v.toISOString():String(v);}
export function decodeAutomation(row:Record<string,unknown>):ProjectAutomation{
 return {id:String(row.id),projectId:String(row.project_id),owner:String(row.owner),version:Number(row.version),definition:automationDraftSchema.parse(row.definition),published:row.published===null?null:automationDefinitionSchema.parse(row.published),publishedVersion:row.published_version===null?null:Number(row.published_version),enabled:!!row.enabled,deleted:!!row.deleted,activatedAt:row.activated_at?iso(row.activated_at):null,updated:iso(row.updated)};
}
async function requireProject(q:Query,project:string){if(!(await q('SELECT id FROM work.projects WHERE id=$1 AND archived=0',[project])).rows.length)throw new WorkError('Проект недоступен или находится в архиве.',409);}
export async function readProjectAutomations(project:string,id?:string,history=false,before?:string,deleted=false){
 key.parse(project);if(id)uuid.parse(id);if(before)cursor.parse(before);
 return database().transaction(q=>readProjectAutomationsInTransaction(q,project,id,history,before,deleted));
}
export async function readProjectAutomationsInTransaction(q:Query,project:string,id?:string,history=false,before?:string,deleted=false){
 if(!(await q('SELECT id FROM work.projects WHERE id=$1',[project])).rows.length)throw new WorkError('Проект не найден.',404);
 if(id){const row=(await q('SELECT * FROM work.project_rules WHERE id=$1 AND project_id=$2',[id,project])).rows[0];if(!row)throw new WorkError('Правило не найдено.',404);
  if(!history)return {rule:decodeAutomation(row)};
  const runs=(await q("SELECT e.id AS event_id,COALESCE(r.rule_version,(e.after_row->>'ruleVersion')::integer,0) AS rule_version,COALESCE(r.status,CASE WHEN e.error IS NOT NULL THEN 'error' WHEN e.processed_at IS NULL THEN 'queued' ELSE 'skipped' END) AS status,r.branch_id,COALESCE(r.actions,'[]'::jsonb) AS actions,COALESCE(r.error,e.error) AS error,COALESCE(r.created,e.occurred_at) AS created,e.task_id,e.operation,e.occurred_at,e.attempts,e.processed_at,e.available_at FROM work.automation_events e LEFT JOIN work.automation_runs r ON r.event_id=e.id AND r.rule_id=$1 WHERE (r.rule_id IS NOT NULL OR (e.operation IN ('MANUAL','CLOCK','SCHEDULE','WEBHOOK') AND e.after_row->>'ruleId'=$1)) AND ($2::bigint IS NULL OR e.id<$2) ORDER BY e.id DESC LIMIT 51",[id,before||null])).rows;
  const decoded:AutomationHistoryRun[]=runs.slice(0,50).map(r=>({eventId:String(r.event_id),ruleVersion:Number(r.rule_version),status:r.status as AutomationHistoryRun['status'],branchId:r.branch_id?String(r.branch_id):null,actions:r.actions as unknown[],error:r.error?String(r.error):null,taskId:r.task_id===null?null:String(r.task_id),operation:String(r.operation),created:iso(r.created),occurredAt:iso(r.occurred_at),attempts:Number(r.attempts),processedAt:r.processed_at?iso(r.processed_at):null,availableAt:iso(r.available_at)}));
  return {runs:decoded,next:runs.length>50?String(runs[49].event_id):null};
 }
 if(history||before)throw new WorkError('Для журнала укажите правило.');
 const rules=(await q('SELECT * FROM work.project_rules WHERE project_id=$1 AND deleted=$2 ORDER BY updated DESC,id',[project,deleted])).rows;
 const fields=await automationProjectFields(q,project),sections=(await q('SELECT id,name FROM work.sections WHERE project_id=$1 ORDER BY position,id',[project])).rows;
 return {rules:rules.map(decodeAutomation),fields,sections};
}
export async function projectAutomationCommand(action:string,p:Record<string,unknown>,actor:string,role:string){return database().transaction(q=>projectAutomationInTransaction(q,action,p,actor,role));}
export async function projectAutomationInTransaction(q:Query,rawAction:string,p:Record<string,unknown>,actor:string,role:string){
 const action=actions.parse(rawAction),v=commandSchema.parse(p);
 if(action!=='rule.save'&&v.definition!==undefined)throw new WorkError('Сначала сохраните черновик отдельным действием.');
 const fingerprint=createHash('sha256').update(JSON.stringify({action,payload:v})).digest('hex');
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['automation-request:'+actor+':'+v.requestId]);
 const replay=(await q('SELECT fingerprint,result FROM work.automation_mutations WHERE actor=$1 AND request_id=$2',[actor,v.requestId])).rows[0];
 if(replay){if(replay.fingerprint!==fingerprint)throw new WorkError('Этот запрос уже использован для другого изменения.',409);return replay.result as {rule:ProjectAutomation};}
 const existing=(await q('SELECT project_id FROM work.project_rules WHERE id=$1',[v.id])).rows[0];
 if(action==='rule.publish'||action==='rule.resume')await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 const project=existing?String(existing.project_id):v.projectId;if(!project)throw new WorkError('Укажите проект нового правила.');
 // The project lock protects the 50-rule limit, including simultaneous creates/restores.
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['project-rules:'+project]);
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['project-rule:'+v.id]);
 const row=(await q('SELECT * FROM work.project_rules WHERE id=$1 FOR UPDATE',[v.id])).rows[0];
 if(row&&String(row.project_id)!==project)throw new WorkError('Этот идентификатор уже занят другим проектом.',409);
 if(v.projectId&&v.projectId!==project)throw new WorkError('Правило нельзя перенести в другой проект.',409);
 async function limit(){if(Number((await q('SELECT count(*) AS n FROM work.project_rules WHERE project_id=$1 AND NOT deleted',[project])).rows[0].n)>=50)throw new WorkError('В проекте не более 50 правил.',409);}
 if(!row){
  if(action!=='rule.save')throw new WorkError('Правило не найдено.',404);
  if(!v.definition||v.version!==undefined)throw new WorkError('Укажите черновик нового правила.');
  if((await q('SELECT trigger_id FROM work.automation_webhooks WHERE rule_id=$1 AND (owner<>$2 OR project_id<>$3)',[v.id,actor,project])).rows.length)throw new WorkError('Идентификатор уже занят другим источником.',409);
  await requireProject(q,project);await limit();
  await q('INSERT INTO work.project_rules(id,project_id,owner,definition) VALUES($1,$2,$3,$4::jsonb)',[v.id,project,actor,JSON.stringify(v.definition)]);
 }else{
  const rule=decodeAutomation(row);
  if(rule.owner!==actor&&[...rule.definition.triggers,...(rule.published?.triggers||[])].some(t=>t.type==='webhook'))throw new WorkError('Правило с внешним источником изменяет его владелец.',403);
  if(rule.owner!==actor&&role!=='admin')throw new WorkError('Правило изменяет его владелец или администратор.',403);
  if(v.version!==rule.version)throw new WorkError('Правило уже изменено. Откройте актуальную версию; ваш черновик можно сохранить отдельно.',409);
  if(rule.deleted&&action!=='rule.restore')throw new WorkError('Правило находится в корзине.',409);
  if(action==='rule.save'){
   if(!v.definition)throw new WorkError('Укажите содержание черновика.');await requireProject(q,project);
   await q('UPDATE work.project_rules SET definition=$2::jsonb,version=version+1,updated=clock_timestamp() WHERE id=$1',[v.id,JSON.stringify(v.definition)]);
  }else if(action==='rule.publish'){
   const parsed=automationDefinitionSchema.safeParse(rule.definition);if(!parsed.success)throw new WorkError(parsed.error.issues[0]?.message||'Завершите настройку правила.');
   await validateAutomationDefinition(q,parsed.data,project,rule.owner);
   await q('UPDATE work.project_rules SET published=$2::jsonb,published_version=version+1,version=version+1,enabled=true,activated_at=clock_timestamp(),updated=clock_timestamp() WHERE id=$1',[v.id,JSON.stringify(parsed.data)]);
  }else if(action==='rule.resume'){
   if(!rule.published)throw new WorkError('Сначала опубликуйте правило.',409);
   await validateAutomationDefinition(q,rule.published,project,rule.owner);
   await q('UPDATE work.project_rules SET enabled=true,version=version+1,activated_at=clock_timestamp(),updated=clock_timestamp() WHERE id=$1',[v.id]);
  }else if(action==='rule.pause'||action==='rule.delete')await q('UPDATE work.project_rules SET enabled=false,deleted=$2,version=version+1,updated=clock_timestamp() WHERE id=$1',[v.id,action==='rule.delete']);
  else if(action==='rule.restore'){
   if(!rule.deleted)throw new WorkError('Правило уже восстановлено.',409);await requireProject(q,project);await limit();
   await q('UPDATE work.project_rules SET deleted=false,enabled=false,version=version+1,updated=clock_timestamp() WHERE id=$1',[v.id]);
  }
 }
 if(action==='rule.save')await q('UPDATE work.automation_webhooks SET pending=false WHERE rule_id=$1',[v.id]);
 if(action==='rule.delete')await q('UPDATE work.automation_webhooks SET sample=NULL,sample_task=NULL,received_at=NULL,pending=false WHERE rule_id=$1',[v.id]);
 const result={rule:decodeAutomation((await q('SELECT * FROM work.project_rules WHERE id=$1',[v.id])).rows[0])};
 await q('INSERT INTO work.automation_mutations(actor,request_id,fingerprint,result) VALUES($1,$2,$3,$4::jsonb)',[actor,v.requestId,fingerprint,JSON.stringify(result)]);
 return result;
}
