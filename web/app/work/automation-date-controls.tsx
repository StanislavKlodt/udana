'use client';
import {useEffect,useState} from 'react';
import {CalendarDays,X} from 'lucide-react';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {defaultAutomationDate,automationDateSummary,type AutomationDateDraft} from '@/lib/automation-date-types';
import {variableChoices,variableLabel} from '@/lib/automation-variable-options';
import type {AutomationReference} from '@/lib/automation-variable-types';
import type {DraftAction} from '@/lib/automation-catalog';
import type {AutomationControlsContext} from './automation-controls';
import type {AutomationVariableSetup} from './automation-variable-controls';
import {AutomationCalendarField,AutomationClockField} from './automation-calendar-controls';

type DateAction=Extract<DraftAction,{type:'date'}>;
type CreateAction=Extract<DraftAction,{type:'create-task'}>;
const referenceKey=(r:AutomationReference)=>'reference:'+JSON.stringify({...r,style:'default'});
function boundDate(a:DraftAction,key:'date'|'due'|'start',time:string|null|undefined):AutomationDateDraft|undefined{
 const parts=a.bindings?.[key]?.parts;
 return parts?.length===1&&'reference' in parts[0]?{source:'reference',reference:parts[0].reference,...(time!==undefined?{time}:{})}:undefined;
}
function creationDate(a:CreateAction,key:'due'|'start'){
 const spec=a[key==='due'?'dueSpec':'startSpec'];if(spec!==undefined)return spec;
 const time=a[key==='due'?'dueTime':'startTime'],bound=boundDate(a,key,time);if(bound)return bound;
 if(a[key]===null)return null;
 return a[key]?{source:'fixed' as const,date:a[key]!,...(time!==undefined?{time}:{})}:undefined;
}
export function legacyAutomationDateRange(a:DateAction){
 if(a.dates)return a.dates;
 if(!a.field)return {};
 const bound=boundDate(a,'date',a.time);
 const value=bound|| (a.date===null?null:a.basis?{source:a.basis==='today'?'trigger' as const:'target' as const,...(a.basis!=='today'?{target:a.basis}:{}),shift:{amount:Math.abs(a.offset??0),unit:'day' as const,relation:(a.offset||0)<0?'before' as const:'after' as const},...(a.time!==undefined?{time:a.time}:{})}:a.date?{source:'fixed' as const,date:a.date,...(a.time!==undefined?{time:a.time}:{})}:undefined);
 return value!==undefined?{[a.field]:value}:{};
}
export function AutomationDateActionControls({action:a,change,ctx,setup}:{action:DateAction;change:(a:DraftAction)=>void;ctx:AutomationControlsContext;setup?:AutomationVariableSetup}){
 const range=legacyAutomationDateRange(a);
 return <>{(['due','start'] as const).map(key=><AutomationDateField key={key} label={key==='due'?'Срок выполнения':'Дата начала'} value={range[key]} targetTask ctx={ctx} setup={setup} change={value=>{
  const next={...range,[key]:value};if(value===undefined)delete next[key];
  change({id:a.id,type:'date',scope:a.scope,outputName:a.outputName,dates:next});
 }}/>)}</>;
}
export function AutomationCreationDateControls({action:a,change,ctx,setup}:{action:CreateAction;change:(a:DraftAction)=>void;ctx:AutomationControlsContext;setup?:AutomationVariableSetup}){
 return <>{(['due','start'] as const).map(key=><AutomationDateField key={key} label={key==='due'?'Срок новой задачи':'Начало новой задачи'} value={creationDate(a,key)} targetTask={a.scope?.type!=='project'} ctx={ctx} setup={setup} change={value=>{
  const bindings={...a.bindings};delete bindings[key];
  change({...a,[key]:undefined,[key+'Time']:undefined,[key+'Spec']:value,bindings:Object.keys(bindings).length?bindings:undefined});
 }}/>)}</>;
}

function AutomationDateField({label,value,change,ctx,setup,targetTask}:{label:string;value:AutomationDateDraft|null|undefined;change:(v:AutomationDateDraft|null|undefined)=>void;ctx:AutomationControlsContext;setup?:AutomationVariableSetup;targetTask?:boolean}){
 const [open,setOpen]=useState(false),[sample,setSample]=useState<unknown>(),[limit,setLimit]=useState(50),[error,setError]=useState('');
 useEffect(()=>{
  if(!open||!setup?.webhookId)return;const controller=new AbortController();
  fetch('/api/project-automations/webhooks?trigger='+encodeURIComponent(setup.webhookId),{signal:controller.signal}).then(async r=>{const data=await r.json() as {error?:string;sample?:unknown};if(!r.ok)throw Error(data.error||'Не удалось загрузить пример запроса.');setSample(data.sample);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Не удалось загрузить пример запроса.');});
  return()=>controller.abort();
 },[open,setup?.webhookId]);
 const spec=value||defaultAutomationDate(),groups=variableChoices({scheduled:setup?.scheduled||false,webhook:!!setup?.webhookId,fields:ctx.fields,previous:setup?.previous||[],sample,target:'date',sourceName:setup?.sourceName,requestLimit:limit});
 const references=groups.flatMap(g=>g.choices.map(choice=>({...choice,key:referenceKey(choice.reference),label:g.label+' › '+choice.label}))),selected=spec.source==='target'?'target:'+spec.target:spec.source==='reference'&&spec.reference?referenceKey(spec.reference):spec.source;
 const sourceLabel=spec.source==='fixed'?spec.date||'Выберите дату':spec.source==='reference'&&spec.reference?variableLabel(spec.reference,ctx.fields,setup?.previous||[]):'дата запуска';
 const summary=automationDateSummary(value,sourceLabel);
 const edit=(patch:Partial<AutomationDateDraft>)=>change({...spec,...patch});
 return <div className="automation-date-field"><span className="automation-variable-label">{label}</span><div className="automation-date-field-heading"><Popover open={open} onOpenChange={next=>{setOpen(next);setError('');if(next&&value===undefined)change(defaultAutomationDate());}}><PopoverTrigger asChild><button type="button" aria-label={label+': '+summary}><CalendarDays size={18}/>{summary}</button></PopoverTrigger><PopoverContent align="start" className="automation-date-menu"><strong>{label}</strong><label>Опорная дата<select aria-label={label+' · опорная дата'} value={selected} onChange={e=>{
  const source=e.target.value;if(source==='trigger'||source==='fixed')edit({source,date:source==='fixed'?spec.date:undefined,reference:undefined,target:undefined});
  else if(source.startsWith('target:'))edit({source:'target',target:source.slice(7) as 'due'|'start'|'created',date:undefined,reference:undefined});
  else{const ref=references.find(r=>r.key===source)?.reference;if(ref)edit({source:'reference',reference:ref,date:undefined,target:undefined});}
 }}><option value="trigger">Дата запуска</option><option value="fixed">Конкретная дата</option>{targetTask&&<><option value="target:due">Выбранная задача › Срок выполнения</option><option value="target:start">Выбранная задача › Дата начала</option><option value="target:created">Выбранная задача › Дата создания</option></>}{spec.reference&&!references.some(r=>r.key===selected)&&<option value={selected}>{sourceLabel}</option>}{references.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
 {groups.some(g=>g.more)&&<button type="button" onClick={()=>setLimit(n=>n+50)}>Показать ещё поля запроса</button>}{error&&<p role="alert">{error}</p>}
 {spec.source==='fixed'&&<AutomationCalendarField label={label+' · конкретная дата'} value={spec.date} change={date=>edit({date:date||undefined})}/>}
 <label className="automation-checkbox"><input type="checkbox" checked={!!spec.shift&&value!==null} onChange={e=>edit({shift:e.target.checked?{amount:2,unit:'day',relation:'after'}:undefined})}/>Относительная дата</label>
 {spec.shift&&value!==null&&<div className="automation-date-shift"><label>Сдвиг<input type="number" aria-label={label+' · сдвиг'} min={0} max={36500} value={spec.shift.amount??''} onInput={e=>edit({shift:{...spec.shift,amount:e.currentTarget.value===''?undefined:Number(e.currentTarget.value)}})} onChange={e=>edit({shift:{...spec.shift,amount:e.target.value===''?undefined:Number(e.target.value)}})}/></label><label>Единица<select aria-label={label+' · единица'} value={spec.shift.unit} onChange={e=>edit({shift:{...spec.shift,unit:e.target.value as 'day'|'week'|'month'|'work-day'}})}><option value="day">дней</option><option value="week">недель</option><option value="month">месяцев</option><option value="work-day">рабочих дней</option></select></label><label>Направление<select aria-label={label+' · направление'} value={spec.shift.relation} onChange={e=>edit({shift:{...spec.shift,relation:e.target.value as 'before'|'after'}})}><option value="after">после</option><option value="before">до</option></select></label></div>}
 <label className="automation-checkbox"><input type="checkbox" checked={!!spec.workDayAdjustment&&value!==null} onChange={e=>edit({workDayAdjustment:e.target.checked?'next':undefined})}/>Использовать рабочие дни проекта</label>
 {spec.workDayAdjustment&&value!==null&&<><label>Коррекция рабочего дня<select aria-label={label+' · рабочий день'} value={spec.workDayAdjustment} onChange={e=>edit({workDayAdjustment:e.target.value as 'next'|'previous'})}><option value="next">Следующий рабочий день</option><option value="previous">Предыдущий рабочий день</option></select></label><small>Рабочие дни проекта: {ctx.project.name}</small></>}
 {value!==null&&<AutomationClockField label={label+' · время'} timeZone={ctx.timeZone||'Europe/Moscow'} value={spec.time} change={time=>edit({time})}/>}
 <p className="automation-date-summary">{summary}</p><label className="automation-checkbox"><input type="checkbox" checked={value===null} onChange={e=>change(e.target.checked?null:defaultAutomationDate())}/>Очистить</label>
 </PopoverContent></Popover>{value!==undefined&&<button type="button" aria-label={'Убрать настройку · '+label} onClick={()=>change(undefined)}><X size={15}/></button>}</div></div>;
}
