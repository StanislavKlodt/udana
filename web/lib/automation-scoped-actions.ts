import {lockTimeTracking} from './time-tracking-lock';
import type {Query} from './postgres-adapter';
import type {AutomationAction,AutomationSnapshot} from './automation-types';
import {automationConditionSchema,automationScopeSchema} from './automation-types';
import {executeAutomationActions,type AutomationActionContext,type AutomationActionResult} from './automation-actions';
import {executeAutomationProjectAction} from './automation-project-actions';
import {automationConditionsMatch} from './automation-plan';
import {snapshotFromAutomationContext} from './automation-snapshots';
import {WorkError} from './work-server';
import {randomUUID} from 'node:crypto';
import {resolveAutomationAction,type AutomationStepOutput} from './automation-variables';
import {readAutomationVariableTask} from './automation-variable-context';
import {automationProjectFields} from './automation-validation';
import {applyAutomationTaskFacts} from './automation-task-facts';
import {applyAutomationFormulaConditions} from './automation-formula-values';
import {lockTaskTimers} from './task-timer-server';

// Resolve all fan-out sets before writing: exceeding the supported batch cannot
// result in a silently truncated or half-applied rule. Caller owns the savepoint.
export async function executeScopedAutomationActions(q:Query,actions:AutomationAction[],context:AutomationActionContext){
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 await lockTaskTimers(q);await lockTimeTracking(q);
 await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
 const targets=new Map<string,AutomationSnapshot[]>(),cache=new Map<string,AutomationSnapshot[]>();
 for(const a of actions){
  if(a.scope?.type!=='tasks')continue;
  const scope=automationScopeSchema.parse(a.scope),key=JSON.stringify(scope);
  if(cache.has(key)){targets.set(a.id,cache.get(key)!);continue;}
  const conditions=scope.selection==='filtered'?(scope.conditions||[]).map(c=>automationConditionSchema.parse(c)):[];
  // A cursor holds one statement snapshot across batches. The limit applies to
  // matches, not project size; never skip tasks after an arbitrary scan cutoff.
  const cursor='automation_scope_'+randomUUID().replaceAll('-',''),matched:AutomationSnapshot[]=[];
  await q(`DECLARE ${cursor} NO SCROLL CURSOR FOR SELECT work.automation_context(t.id) context
   FROM work.tasks t JOIN work.task_projects tp ON tp.task_id=t.id
   WHERE tp.project_id=$1 AND t.deleted=0 ORDER BY t.id FOR SHARE OF t`,[scope.project]);
  try{
   for(;;){
    const rows=(await q(`FETCH FORWARD 200 FROM ${cursor}`,[])).rows;
    const facts=await applyAutomationTaskFacts(q,rows.map(r=>snapshotFromAutomationContext(r.context as Record<string,unknown>,scope.project)),conditions);
    const snapshots=await applyAutomationFormulaConditions(q,facts,conditions,scope.project,context.at);
    for(const s of snapshots){
     if(automationConditionsMatch(conditions,scope.conditionMode||'all',s))matched.push(s);
     if(matched.length>150)throw new WorkError('По фильтрам подходит больше 150 задач. Массовое действие не выполнено: уточните фильтры.',409);
    }
    if(rows.length<200)break;
   }
  }finally{await q(`CLOSE ${cursor}`,[]);}
  targets.set(a.id,matched);cache.set(key,matched);
 }
 const results:AutomationActionResult[]=[];
 for(const original of actions){
  if(original.bindings&&!context.variables)throw new WorkError('Отсутствует контекст переменных запуска.');
  const targetFields=original.bindings?.value&&original.scope?.type==='tasks'?await automationProjectFields(q,original.scope.project!):context.variables?.fields;
  const resolved=original.bindings?resolveAutomationAction(original,context.variables!,targetFields):{action:original,rich:undefined},a=resolved.action,ctx={...context,sourceProject:context.sourceProject||context.project,rich:resolved.rich},step:AutomationActionResult[]=[];
  if(a.scope?.type==='project')step.push(await executeAutomationProjectAction(q,a,ctx,a.scope.project!));
  else if(a.scope?.type==='tasks')for(const t of targets.get(a.id)||[])step.push(...(await executeAutomationActions(q,[a],{...ctx,project:a.scope.project!,task:t.id})).map(result=>({...result,task:result.task||t.id})));
  else step.push(...await executeAutomationActions(q,[a],ctx));
  if(context.variables){
   const output:AutomationStepOutput={};
   if('text' in a)output.text=a.text;
   if(step.length===1&&a.scope?.type!=='tasks'){
    if(a.type==='create-task'&&step[0].task)output.task=await readAutomationVariableTask(q,step[0].task,a.project);
    if(a.type==='comment'&&step[0].comment){const saved=(await q('SELECT body FROM work.comments WHERE id=$1',[step[0].comment])).rows[0];output.comment={id:step[0].comment,text:String(saved.body)};output.text=String(saved.body);}
   }
   context.variables.outputs.set(a.id,output);
  }
  results.push(...step);
 }
 return results;
}
