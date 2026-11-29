'use client';
import {automationScheduleSummary,defaultAutomationSchedule,nextAutomationSchedule,scheduleWeekdays,type AutomationScheduleDraft} from '@/lib/automation-schedule';
import type {AutomationTrigger} from '@/lib/automation-types';

const modes=[['daily','Ежедневно'],['weekly','Еженедельно'],['monthly','Ежемесячно'],['custom','Другое']] as const;
export function AutomationScheduleControls({trigger,timeZone,change}:{trigger:AutomationTrigger;timeZone:string;change:(t:AutomationTrigger)=>void}){
 let validZone=true;try{new Intl.DateTimeFormat('ru',{timeZone});}catch{validZone=false;}
 const calendarZone=validZone?timeZone:'UTC';
 const s=trigger.schedule||defaultAutomationSchedule('daily'),unit=s.mode==='custom'?s.unit:s.mode==='weekly'?'week':s.mode==='monthly'?'month':undefined;
 function update(schedule:AutomationScheduleDraft){change({...trigger,schedule});}
 function choose(mode:NonNullable<AutomationScheduleDraft['mode']>){update({...defaultAutomationSchedule(mode,new Date(),calendarZone),time:s.time||'09:00'});}
 let next:string|null=null;
 try{const now=new Date().toISOString();next=nextAutomationSchedule(s,timeZone,now,now);}catch{}
 const month=s.month||{type:'day' as const,day:1};
 return <div className="automation-schedule-controls">
 <label>Повторить<select aria-label="Повторить" value={s.mode||'daily'} onChange={e=>choose(e.target.value as NonNullable<AutomationScheduleDraft['mode']>)}>{modes.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 {s.mode==='custom'&&<><label>Каждые<select aria-label="Интервал расписания" value={s.interval||1} onChange={e=>update({...s,interval:Number(e.target.value)})}>{Array.from({length:26},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><label>Период времени<select aria-label="Период расписания" value={unit||'week'} onChange={e=>{const selected=e.target.value as 'week'|'month',defaults=defaultAutomationSchedule(selected==='week'?'weekly':'monthly',new Date(),calendarZone);update({mode:'custom',time:s.time,interval:s.interval||1,unit:selected,...(selected==='week'?{weekDays:defaults.weekDays}:{month:defaults.month})});}}><option value="week">Неделя</option><option value="month">Месяц</option></select></label></>}
 {unit==='week'&&<fieldset className="automation-schedule-week"><legend>В эти дни</legend>{scheduleWeekdays.map((label,day)=><label key={day}><input type="checkbox" aria-label={label} checked={s.weekDays?.includes(day)||false} onChange={e=>update({...s,weekDays:e.target.checked?[...(s.weekDays||[]),day].sort((a,b)=>a-b):(s.weekDays||[]).filter(d=>d!==day)})}/><span>{label}</span></label>)}</fieldset>}
 {unit==='month'&&<>{s.mode==='monthly'&&<label>День месяца<select aria-label="Выбор дня месяца" value={month.type} onChange={e=>update({...s,month:e.target.value==='day'?{type:'day',day:1}:{type:'weekday',weekday:defaultAutomationSchedule('weekly',new Date(),calendarZone).weekDays![0],ordinal:1}})}><option value="day">Число месяца</option><option value="weekday">Порядковый день недели</option></select></label>}{month.type==='day'?<label>Число<select aria-label="Число месяца" value={month.day} onChange={e=>update({...s,month:{...month,day:e.target.value==='last'?'last':Number(e.target.value)}})}>{Array.from({length:28},(_,i)=><option key={i+1}>{i+1}</option>)}<option value="last">Последний день</option></select></label>:<><label>Порядок<select aria-label="Порядок дня недели" value={month.ordinal} onChange={e=>update({...s,month:{...month,ordinal:e.target.value==='last'?'last':Number(e.target.value)}})}>{['Первый','Второй','Третий','Четвёртый'].map((label,i)=><option key={i+1} value={i+1}>{label}</option>)}<option value="last">Последний</option></select></label><label>День недели<select aria-label="День недели месяца" value={month.weekday} onChange={e=>update({...s,month:{...month,weekday:Number(e.target.value)}})}>{scheduleWeekdays.map((label,i)=><option key={i} value={i}>{label}</option>)}</select></label></>}</>}
 <label>Время запуска<input aria-label="Время запуска" type="time" step={60} value={s.time||''} onChange={e=>update({...s,time:e.target.value})}/></label>
 {!validZone&&<p role="alert" className="automation-note">Укажите существующий часовой пояс в настройках правила. Расписание с неверным поясом нельзя опубликовать.</p>}
 <p className="automation-note">{automationScheduleSummary(s)} · {timeZone}</p>
 {next&&<p className="automation-note">Следующая дата при включении сейчас: {new Date(next).toLocaleString('ru',{timeZone})}</p>}
 {unit==='month'&&month.type==='day'&&month.day==='last'&&<p className="automation-note">Последний день учитывает длину месяца и високосный год.</p>}
 </div>;
}
