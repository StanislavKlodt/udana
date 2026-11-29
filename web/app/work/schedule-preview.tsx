'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import type {SchedulePreview,ScheduleDateEdit} from '@/lib/dependency-schedule';
import {ScheduleCancelled} from '@/lib/work-command-error';
import {confirmationRange,confirmationDelta} from '@/lib/schedule-confirmation';
import {localDay} from './ui';
import './work-schedule.css';

type AcceptedPlan={plan:SchedulePreview;edits:ScheduleDateEdit[];keepDependentDates:boolean};
type Session={resolve:(value:AcceptedPlan|null)=>void;recalculate:(edits:ScheduleDateEdit[])=>Promise<SchedulePreview>};
export function useSchedulePreview(){
 const [plan,setPlan]=useState<SchedulePreview|null>(null),[edits,setEdits]=useState<ScheduleDateEdit[]>([]),[loading,setLoading]=useState(false),[dirty,setDirty]=useState(false),[error,setError]=useState('');
 const [absolute,setAbsolute]=useState(true),[today,setToday]=useState(localDay);
 const dirtyNow=useRef(false);
 const markDirty=useCallback((value:boolean)=>{dirtyNow.current=value;setDirty(value);},[]);
 const pending=useRef<Session|null>(null),current=useRef<ScheduleDateEdit[]>([]),generation=useRef(0);
 const finish=useCallback((result:AcceptedPlan|null)=>{const session=pending.current;pending.current=null;generation.current++;setPlan(null);setLoading(false);session?.resolve(result);},[]);
 useEffect(()=>()=>{pending.current?.resolve(null);pending.current=null;generation.current++;},[]);
 const confirm=useCallback(async(value:SchedulePreview,recalculate:Session['recalculate'])=>{
  pending.current?.resolve(null);generation.current++;current.current=[];setEdits([]);markDirty(false);setLoading(false);setError('');setToday(localDay());setPlan(value);
  const accepted=await new Promise<AcceptedPlan|null>(resolve=>{pending.current={resolve,recalculate};});
  if(!accepted)throw new ScheduleCancelled();return accepted;
 },[markDirty]);
 const refresh=async(next=current.current)=>{
  const session=pending.current;if(!session)return;
  const n=++generation.current;setLoading(true);setError('');
  try{const result=await session.recalculate(next);if(pending.current===session&&generation.current===n){setPlan(result);markDirty(false);}}
  catch(e){if(pending.current===session&&generation.current===n){setError(e instanceof Error?e.message:'Не удалось проверить даты.');markDirty(true);}}
  finally{if(pending.current===session&&generation.current===n)setLoading(false);}
 };
 const edit=(row:SchedulePreview['changes'][number],field:'start'|'due',value:string)=>{
  const old=current.current.find(e=>e.id===row.id);if(value===((old?old[field]:row.after[field])||''))return;generation.current++;const date={id:row.id,version:row.version,due:old?.due??row.after.due??'',start:old?old.start:row.after.start,[field]:value||null};
  const next=[...current.current.filter(e=>e.id!==row.id),{...date,due:date.due||''}];current.current=next;setEdits(next);markDirty(true);setLoading(false);setError('');
 };
 const blur=(row:SchedulePreview['changes'][number],field:'start'|'due',value:string)=>{edit(row,field,value);if(dirtyNow.current)void refresh();};
 const accept=(keepDependentDates:boolean)=>{if(!plan||dirtyNow.current||loading)return;finish({plan,edits:current.current,keepDependentDates});};
 const reset=()=>{current.current=[];setEdits([]);markDirty(true);void refresh([]);};
 const dialog=<Dialog open={!!plan} onOpenChange={open=>{if(!open)finish(null);}}><DialogContent className="schedule-preview-dialog" overlayClassName="schedule-preview-overlay"><DialogHeader><DialogTitle>Подтвердить изменения дат</DialogTitle><DialogDescription>Проверьте сроки. Даты можно изменить перед сохранением; связанные задачи пересчитаются после выхода из поля.</DialogDescription></DialogHeader>{plan&&<>
  <label className="schedule-absolute-toggle"><input type="checkbox" role="switch" aria-label="Показывать точные календарные даты" checked={absolute} onChange={e=>setAbsolute(e.target.checked)}/><span>Показывать точные календарные даты<small>Отключите, чтобы видеть «сегодня», «завтра» и дни недели.</small></span></label>
  <p className="muted">{plan.mode==='maintain'?'Сохраняются промежутки между задачами.':'Сдвигаются задачи, у которых возник конфликт.'} {plan.workingDays.length===7?'Рабочие дни: каждый день.':plan.workingDays.join(',')==='1,2,3,4,5'?'Рабочие дни: понедельник–пятница.':'Учитывается рабочий график проекта.'}</p>
  <div className="schedule-preview-scroll"><table className="schedule-preview-table"><thead><tr><th>Задача</th><th>Сейчас</th><th>Новые даты</th><th>Изменение</th></tr></thead><tbody>{plan.changes.map((row,index)=>{const manual=edits.find(e=>e.id===row.id),dates=manual||row.after;return <tr key={row.id}><th scope="row">{row.title||'Задача без названия'}{index===0&&<small>Выбранная задача</small>}{manual&&<small>Изменено вручную</small>}{(row.dueTime||row.startTime)&&<small>{row.startTime&&'Начало '+row.startTime+' · '}{row.dueTime&&'Окончание '+row.dueTime+' · '}{row.timeZone}</small>}</th><td>{confirmationRange(row.before,absolute,today)}</td><td><output className="schedule-new-date">{confirmationRange(dates,absolute,today)}</output><div className="schedule-preview-inputs"><label>Начало<input type="date" aria-label={'Новое начало: '+row.title} value={dates.start||''} disabled={loading} onInput={e=>edit(row,'start',e.currentTarget.value)} onChange={e=>edit(row,'start',e.target.value)} onBlur={e=>blur(row,'start',e.currentTarget.value)}/></label><label>Срок выполнения<input type="date" required aria-label={'Новый срок: '+row.title} value={dates.due||''} disabled={loading} onInput={e=>edit(row,'due',e.currentTarget.value)} onChange={e=>edit(row,'due',e.target.value)} onBlur={e=>blur(row,'due',e.currentTarget.value)}/></label></div></td><td>{confirmationDelta(row.before.due,dates.due)}</td></tr>;})}</tbody></table></div>
  {!!plan.warnings?.length&&!dirty&&<div className="schedule-preview-warning" role="status">{plan.warnings.map((text,i)=><p key={i}>{text}</p>)}</div>}
  {error&&<p className="schedule-preview-error" role="alert">{error}</p>}
  <p className="muted">Зависимых задач с новыми датами: {Math.max(0,plan.changes.length-1)}.</p>
  <div className="schedule-preview-actions">{!!edits.length&&<button type="button" className="outline-button" disabled={loading} onClick={reset}>Сбросить ручные правки</button>}<button type="button" className="outline-button" onClick={()=>finish(null)}>Отмена</button>{dirty&&!loading&&<button type="button" className="outline-button" onClick={()=>void refresh()}>Проверить даты</button>}<button type="button" className="outline-button" disabled={dirty||loading} onClick={()=>accept(true)}>Не сдвигать зависимые задачи</button><button type="button" className="primary" disabled={dirty||loading} onClick={()=>accept(false)}>{loading?'Пересчитываем…':'Сохранить изменения'}</button></div>
 </>}</DialogContent></Dialog>;
 return {confirm,dialog};
}
