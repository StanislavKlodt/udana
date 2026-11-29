import {z} from 'zod';
import {createHash,randomUUID} from 'node:crypto';
import type {Query} from './postgres-adapter';
import {database,WorkError} from './work-server';
import {automationDefinitionSchema} from './automation-types';
import {readAutomationSnapshot} from './automation-snapshots';

const input=z.object({id:z.string().uuid(),requestId:z.string().uuid(),task:z.string().min(1).max(200)}).strict();
type RunResult={eventId:string;ruleId:string;taskId:string;queued:true};
export async function runManualAutomation(p:Record<string,unknown>,actor:string){return database().transaction(q=>runManualAutomationInTransaction(q,p,actor));}
export async function runManualAutomationInTransaction(q:Query,p:Record<string,unknown>,actor:string):Promise<RunResult>{
 const v=input.parse(p),fingerprint=createHash('sha256').update(JSON.stringify({action:'rule.run',payload:v})).digest('hex');
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['automation-request:'+actor+':'+v.requestId]);
 const previous=(await q('SELECT fingerprint,result FROM work.automation_mutations WHERE actor=$1 AND request_id=$2',[actor,v.requestId])).rows[0];
 if(previous){if(previous.fingerprint!==fingerprint)throw new WorkError('Этот запрос уже использован для другого изменения.',409);return previous.result as RunResult;}
 if(!(await q('SELECT id FROM work.accounts WHERE id=$1 AND active=1',[actor])).rows.length)throw new WorkError('Войдите в рабочий аккаунт.',401);
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
 const row=(await q('SELECT r.* FROM work.project_rules r JOIN work.projects p ON p.id=r.project_id JOIN work.accounts a ON a.id=r.owner WHERE r.id=$1 AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND p.archived=0 AND a.active=1 FOR SHARE OF r',[v.id])).rows[0];
 if(!row)throw new WorkError('Правило выключено или недоступно.',409);
 const rule=automationDefinitionSchema.parse(row.published);if(!rule.triggers.some(t=>t.type==='manual'))throw new WorkError('У правила нет команды ручного запуска.');
 const snapshot=await readAutomationSnapshot(q,v.task,String(row.project_id));
 if(!snapshot||snapshot.deleted||!snapshot.values.section)throw new WorkError('Задача недоступна в проекте правила.',404);
 if(rule.source==='tasks'&&snapshot.parent||rule.source==='subtasks'&&!snapshot.parent)throw new WorkError('Правило не применяется к этому типу задач.');
 const captured=(await q('SELECT work.automation_context($1) AS context',[v.task])).rows[0]?.context;
 if(!captured)throw new WorkError('Не удалось получить задачу.',409);
 const event=(await q("INSERT INTO work.automation_events(task_id,entity,operation,project_ids,after_row,actor,context,root_id,request_key) VALUES($1,'manual','MANUAL',$2::text[],$3::jsonb,$4,$5::jsonb,$6,$7) RETURNING id",[v.task,[row.project_id],JSON.stringify({ruleId:v.id,ruleVersion:Number(row.published_version)}),actor,JSON.stringify(captured),randomUUID(),actor+':'+v.requestId])).rows[0];
 const result:RunResult={eventId:String(event.id),ruleId:v.id,taskId:v.task,queued:true};
 await q('INSERT INTO work.automation_mutations(actor,request_id,fingerprint,result) VALUES($1,$2,$3,$4::jsonb)',[actor,v.requestId,fingerprint,JSON.stringify(result)]);
 return result;
}
