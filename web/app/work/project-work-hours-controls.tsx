'use client';
import {useMemo,useState} from 'react';
import {X} from 'lucide-react';
import {editWorkInterval,projectDayMode,projectWorkHours,type ProjectScheduleSettings,type ProjectWorkHours,type WorkHoursInterval} from '@/lib/project-work-hours';

function ClockInput({label,value,commit}:{label:string;value:string;commit:(v:string)=>void}){
 const [text,setText]=useState(value),[invalid,setInvalid]=useState(false);
 const save=()=>{if(text&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)){setInvalid(true);return;}setInvalid(false);if(text!==value)commit(text);};
 return <span className="project-work-clock"><input type="text" inputMode="numeric" role="combobox" aria-controls="project-working-clock-options" aria-expanded="false" aria-label={label} aria-invalid={invalid} placeholder="ЧЧ:ММ" value={text} maxLength={5} onChange={e=>setText(e.target.value)} onBlur={save} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();save();}else if(e.key==='Escape'){setText(value);setInvalid(false);}}} list="project-working-clock-options"/>{value&&<button type="button" aria-label={'Убрать '+label.toLowerCase()} onPointerDown={e=>e.preventDefault()} onClick={()=>commit('')}><X size={14}/></button>}{invalid&&<small role="alert">Время в формате ЧЧ:ММ</small>}</span>;
}
function ZoneInput({value,commit}:{value:string;commit:(v:string)=>void}){
 const [search,setSearch]=useState(''),[open,setOpen]=useState(false);
 const zones=useMemo(()=>[...new Set(['UTC',value,...Intl.supportedValuesOf('timeZone')])].sort(),[value]);
 return <div className="project-work-zone"><label>Часовой пояс<input role="combobox" aria-expanded={open} aria-controls="project-work-zones" aria-autocomplete="list" aria-label="Часовой пояс рабочего графика" value={open?search:value.replaceAll('_',' ')} onFocus={()=>{setSearch('');setOpen(true);}} onChange={e=>{setSearch(e.target.value);setOpen(true);}} onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}} onBlur={e=>{if(!e.currentTarget.parentElement?.parentElement?.contains(e.relatedTarget))setOpen(false);}}/></label>{open&&<div id="project-work-zones" role="listbox" aria-label="Часовые пояса">{zones.filter(z=>z.toLowerCase().replaceAll('_',' ').includes(search.toLowerCase())).map(z=><button type="button" role="option" aria-selected={z===value} key={z} onClick={()=>{commit(z);setOpen(false);}}>{z.replaceAll('_',' ')}</button>)}</div>}</div>;
}
export function ProjectWorkHoursControls({settings,zone,save}:{settings:ProjectScheduleSettings;zone:string;save:(hours:ProjectWorkHours)=>void}){
 const hours=projectWorkHours(settings,zone),custom=projectDayMode(settings)==='custom',days=settings.workingDays||[1,2,3,4,5];
 const change=(day:number,field:'start'|'end',value:string)=>{const interval=editWorkInterval(hours.intervals[day],field,value);save({...hours,intervals:custom?{...hours.intervals,[day]:interval}:Object.fromEntries(days.map(d=>[d,interval]))});};
 const names=['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
 return <><label className="project-work-hours-switch"><input type="checkbox" role="switch" aria-label="Выбрать рабочие часы" checked={hours.enabled} onChange={e=>save({...hours,enabled:e.target.checked})}/>Выбрать рабочие часы</label>{hours.enabled&&<><ZoneInput key={hours.timeZone} value={hours.timeZone} commit={timeZone=>save({...hours,timeZone})}/><datalist id="project-working-clock-options">{Array.from({length:48},(_,i)=><option key={i} value={String(Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00')}/>)}</datalist><div className="project-work-hours-rows">{(custom?[...days].sort((a,b)=>a-b):[days[0]]).map(d=>{const interval:WorkHoursInterval|null=hours.intervals[d]||null,label=custom?names[d]:'Рабочие часы';return <div className="project-work-hours-row" key={d}><span>{label}</span><ClockInput key={'start'+interval?.start} label={label+' · начало'} value={interval?.start||''} commit={v=>change(d,'start',v)}/><span>—</span><ClockInput key={'end'+interval?.end} label={label+' · окончание'} value={interval?.end||''} commit={v=>change(d,'end',v)}/></div>;})}</div></>}</>;
}
