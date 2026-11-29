'use client';
import type {AutomationDraft} from '@/lib/automation-draft';
import {automationProjectActionTypes} from '@/lib/automation-types';
import type {DraftAction} from '@/lib/automation-catalog';
import {ConditionEditor,type AutomationControlsContext} from './automation-controls';
import {automationConditionSchema} from '@/lib/automation-types';
import {automationScopeSnapshots} from '@/lib/automation-task-snapshot';
import {automationConditionsMatch} from '@/lib/automation-plan';
import {useMemo} from 'react';

export function AutomationScopeControls({action,ctx,change,required=false}:{action:DraftAction;ctx:AutomationControlsContext;change:(a:DraftAction)=>void;required?:boolean}){
 const projectAction=(automationProjectActionTypes as readonly string[]).includes(action.type),scope=action.scope;
 const type=scope?.type||'tasks',project=ctx.data.projects.find(p=>p.id===scope?.project)||ctx.project;
 function choose(type:'project'|'tasks',id=project.id){
  const next={type,project:id,...(type==='tasks'?{selection:'all' as const,conditions:[],conditionMode:'all' as const}:{})};
  change({...action,scope:next,...(action.type==='create-task'&&type==='project'?{project:id,section:ctx.data.sections.find(s=>s.project_id===id)?.id,subtask:false}:{})});
 }
 const targetCtx={...ctx,project,fields:ctx.data.projectFields?.[project.id]|| (project.id===ctx.project.id?ctx.fields:[]),subject:undefined};
 const snapshots=useMemo(()=>automationScopeSnapshots(ctx.data,project.id),[ctx.data,project.id]);
 let count:number|null=snapshots.length,countError='';
 if(scope?.selection==='filtered'){
  const parsed=(scope.conditions||[]).map(c=>automationConditionSchema.safeParse(c));
  try{count=!parsed.length||parsed.some(c=>!c.success)?null:snapshots.filter(s=>automationConditionsMatch(parsed.flatMap(c=>c.success?[c.data]:[]),scope.conditionMode||'all',s)).length;}catch(error){count=null;countError=error instanceof Error?error.message:'Не удалось вычислить условия.';}
 }
 return <fieldset className="automation-scope-controls"><legend>Область действия</legend>
 {!required&&!projectAction&&<label className="automation-checkbox"><input type="checkbox" checked={!!scope} onChange={e=>e.target.checked?choose('tasks'):change({...action,scope:undefined})}/>Выбрать отдельную область</label>}
 {(scope||required||projectAction)&&<><label>Проект области<select aria-label="Проект области" value={scope?.project||''} onChange={e=>{if(e.target.value)choose(type,e.target.value);}}><option value="">Выберите проект…</option>{ctx.data.projects.filter(p=>!p.archived).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <div className="automation-scope-switch"><button type="button" aria-pressed={type==='project'} disabled={!projectAction&&action.type!=='create-task'} onClick={()=>choose('project')}>Этот проект</button><button type="button" aria-pressed={type==='tasks'} disabled={projectAction} onClick={()=>choose('tasks')}>Задачи проекта</button></div>
 {type==='tasks'&&scope&&<><label>К каким задачам применить<select aria-label="Выбор задач области" value={scope.selection||'all'} onChange={e=>change({...action,scope:{...scope,selection:e.target.value as 'all'|'filtered'}})}><option value="all">Все задачи</option><option value="filtered">Только задачи по фильтрам</option></select></label>{scope.selection==='filtered'&&<ConditionEditor ctx={targetCtx} conditions={(scope.conditions||[]) as AutomationDraft['conditions']} mode={scope.conditionMode||'all'} change={(conditions,conditionMode)=>change({...action,scope:{...scope,conditions,conditionMode}})}/>}<p className="automation-note" aria-live="polite">{count===null?'Завершите настройку фильтров для подсчёта задач.':`Сейчас подходит задач: ${count}.`}</p>{countError&&<p role="alert">{countError}</p>}<p className="automation-note">Если подходит больше 150 задач, массовое действие не запускается. Уточните фильтры.</p></>}
 </>}
 </fieldset>;
}
