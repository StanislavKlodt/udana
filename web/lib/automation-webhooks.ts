import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Query} from './postgres-adapter';
import {database,WorkError} from './database';
import {verifyAccessToken} from './access-tokens';
import {webhookPayload,webhookFingerprint,type WebhookPayload} from './automation-webhook-payload';
import {readAutomationSnapshot} from './automation-snapshots';
import {automationDraftSchema} from './automation-draft';
import {automationDefinitionSchema} from './automation-types';
const registration=z.object({ruleId:z.string().uuid(),triggerId:z.string().uuid(),projectId:z.string().min(1).max(200)}).strict();
const idSchema=z.string().uuid();
export async function registerAutomationWebhook(q:Query,p:Record<string,unknown>,actor:string){
 const v=registration.parse(p);
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['project-rule:'+v.ruleId]);
 const rule=(await q('SELECT owner,project_id,definition,deleted FROM work.project_rules WHERE id=$1',[v.ruleId])).rows[0];
 if(rule&&(rule.owner!==actor||rule.project_id!==v.projectId))throw new WorkError('Источник настраивает владелец правила.',403);
 if(rule?.deleted)throw new WorkError('Правило находится в корзине.',409);
 if(!(await q('SELECT id FROM work.projects WHERE id=$1 AND archived=0',[v.projectId])).rows.length)throw new WorkError('Проект недоступен.',404);
 await q('INSERT INTO work.automation_webhooks(trigger_id,rule_id,project_id,owner) VALUES($1,$2,$3,$4) ON CONFLICT(trigger_id) DO NOTHING',[v.triggerId,v.ruleId,v.projectId,actor]);
 const state=(await q('SELECT rule_id,project_id,owner FROM work.automation_webhooks WHERE trigger_id=$1',[v.triggerId])).rows[0];
 if(state.rule_id!==v.ruleId||state.project_id!==v.projectId||state.owner!==actor)throw new WorkError('Источник уже принадлежит другому правилу.',409);
 const pending=!rule||!automationDraftSchema.parse(rule.definition).triggers.some(t=>t.type==='webhook'&&t.id===v.triggerId);
 await q('UPDATE work.automation_webhooks SET pending=$2 WHERE trigger_id=$1',[v.triggerId,pending]);
 return readAutomationWebhook(q,v.triggerId,actor);
}
export async function readAutomationWebhook(q:Query,trigger:string,actor:string){
 idSchema.parse(trigger);const state=(await q('SELECT trigger_id,rule_id,project_id,owner,sample,sample_task,received_at FROM work.automation_webhooks WHERE trigger_id=$1',[trigger])).rows[0];
 if(!state)throw new WorkError('Источник не найден.',404);
 if(state.owner!==actor)throw new WorkError('Данные запроса доступны владельцу правила.',403);
 return {triggerId:trigger,ruleId:String(state.rule_id),projectId:String(state.project_id),sample:state.sample,taskId:state.sample_task,receivedAt:state.received_at};
}
export async function acceptAutomationWebhook(trigger:string,raw:unknown,token:string,key?:string){return database().transaction(q=>acceptAutomationWebhookInTransaction(q,trigger,raw,token,key));}
export async function acceptAutomationWebhookInTransaction(q:Query,trigger:string,raw:unknown,token:string,key?:string){
 if(!idSchema.safeParse(trigger).success)throw new WorkError('Источник не найден.',404);
 const identity=await verifyAccessToken(q,token),p:WebhookPayload=webhookPayload(raw);
 if(key!==undefined&&!/^[\x21-\x7e]{1,200}$/.test(key))throw new WorkError('Idempotency-Key: от 1 до 200 символов ASCII без пробелов.');
 // Serialize admissions by caller so the five-job limit and retry receipt are exact.
 await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['webhook-admission:'+identity.actor]);
 const fingerprint=createHash('sha256').update(webhookFingerprint(trigger,p)).digest('hex');
 if(key){const old=(await q('SELECT fingerprint,result FROM work.automation_webhook_requests WHERE actor=$1 AND request_key=$2',[identity.actor,key])).rows[0];if(old){if(old.fingerprint!==fingerprint)throw new WorkError('Ключ повтора уже использован для другого запроса.',409);return old.result as {data:{message:string;job_id:string|null}};}}
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
 const state=(await q(`SELECT w.* FROM work.automation_webhooks w JOIN work.projects p ON p.id=w.project_id
 JOIN work.accounts a ON a.id=w.owner WHERE w.trigger_id=$1 AND p.archived=0 AND a.active=1 AND a.must_change=0`,[trigger])).rows[0];
 if(!state)throw new WorkError('Источник не найден или недоступен.',404);
 const row=(await q('SELECT * FROM work.project_rules WHERE id=$1 FOR SHARE',[state.rule_id])).rows[0];
 if(row&&(row.owner!==state.owner||row.project_id!==state.project_id||row.deleted))throw new WorkError('Источник недоступен.',404);
 const draft=row?automationDraftSchema.parse(row.definition):null,published=row?.published?automationDefinitionSchema.parse(row.published):null;
 const matching=(d:typeof draft|typeof published)=>d?.triggers.some(t=>t.id===trigger&&t.type==='webhook');
 if(row&&!state.pending&&!matching(draft)&&!matching(published))throw new WorkError('Webhook удалён из правила.',404);
 const task=await readAutomationSnapshot(q,p.data.resource,String(state.project_id));
 if(!task||task.deleted)throw new WorkError('Задача не найдена.',404);
 if(!task.values.section)throw new WorkError('Задача должна находиться в проекте правила.');
 const enabled=!!row?.enabled&&!!matching(published);
 if(enabled&&Number((await q("SELECT count(*) n FROM work.automation_events WHERE operation='WEBHOOK' AND actor=$1 AND processed_at IS NULL",[identity.actor])).rows[0].n)>=5)throw new WorkError('У вас уже пять незавершённых запусков. Повторите запрос позже.',429);
 let job:string|null=null;
 if(enabled){
  const captured=(await q('SELECT work.automation_context($1) context',[p.data.resource])).rows[0].context;
  const context={...(captured as Record<string,unknown>),request:{actionData:p.data.action_data,actor:identity.actor}};
  const event=(await q(`INSERT INTO work.automation_events(task_id,entity,operation,project_ids,after_row,actor,context,root_id)
   VALUES($1,'web_request','WEBHOOK',$2::text[],$3::jsonb,$4,$5::jsonb,$6) RETURNING id`,[p.data.resource,[state.project_id],JSON.stringify({ruleId:state.rule_id,ruleVersion:row.published_version,webhookTriggerId:trigger}),identity.actor,JSON.stringify(context),randomUUID()])).rows[0];job=String(event.id);
 }
 await q('UPDATE work.automation_webhooks SET sample=$2::jsonb,sample_task=$3,received_at=clock_timestamp() WHERE trigger_id=$1',[trigger,JSON.stringify(p.data.action_data),p.data.resource]);
 const result={data:{message:job?'Данные сохранены, запуск поставлен в очередь.':'Данные сохранены. Правило ещё не опубликовано или приостановлено.',job_id:job}};
 if(key)await q('INSERT INTO work.automation_webhook_requests(actor,request_key,fingerprint,result) VALUES($1,$2,$3,$4::jsonb)',[identity.actor,key,fingerprint,JSON.stringify(result)]);
 return result;
}
