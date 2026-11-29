'use client';
import {useRef,useState} from 'react';
import type {Command,ProjectDetails} from '@/lib/work-types';
import {businessDays} from '@/lib/work-schedule';
import {changeWorkDays,projectDayMode,projectWorkHours,type ProjectScheduleSettings} from '@/lib/project-work-hours';
import {deviceTimeZone} from '@/lib/task-schedule';
import {ProjectWorkHoursControls} from './project-work-hours-controls';
import {Pick} from './ui';
import './work-schedule.css';

type Props={id:string;details?:ProjectDetails;command:Command;busy?:boolean;part:'days'|'dependencies'};
export function ProjectScheduleSettings({id,details,command,busy=false,part}:Props){
 const [saving,setSaving]=useState(false),[error,setError]=useState('');
 const savingNow=useRef(false);
 const days=details?.workingDays||businessDays,mode=details?.dependencyShift||'none';
 const week=projectDayMode(details||{});
 const save=async(patch:Record<string,unknown>)=>{if(savingNow.current||busy)return;savingNow.current=true;setSaving(true);setError('');try{await command('project.metadata',{id,...patch,scheduleVersion:details?.scheduleVersion||0});}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить рабочий график.');}finally{savingNow.current=false;setSaving(false);}};
 if(part==='dependencies')return <fieldset className="project-schedule-settings" disabled={busy||saving}><legend>Сдвиг зависимых дат</legend><p className="muted">Выберите, как изменения срока повлияют на связанные задачи.</p>{[
  ['maintain','Сохранять промежутки','Сохранять время между зависимыми задачами при переносе.'],
  ['consume','Сдвигать при конфликте','Использовать свободный промежуток и сдвигать сроки при пересечении.'],
  ['none','Не сдвигать','Оставлять сроки связанных задач без изменений.'],
 ].map(([value,title,description])=><label key={value} className="project-schedule-radio"><input type="radio" name={'dependency-mode-'+id} checked={mode===value} onChange={()=>void save({dependencyShift:value})}/><span>{title}<small>{description}</small></span></label>)}{mode!=='none'&&<label>Связанные задачи<Pick label="Направление сдвига зависимостей" value={details?.dependencyDirection||'all'} items={[["all","Вся цепочка"],["downstream","Только последующие"]]} onChange={v=>void save({dependencyDirection:v})}/></label>}<p className="muted">Настройка общая для проекта. Перенос учитывает его рабочие дни.</p>{error&&<p className="schedule-preview-error" role="alert">{error}</p>}</fieldset>;
 const settings:ProjectScheduleSettings={...details,workingDays:days,workHours:projectWorkHours(details||{},deviceTimeZone())};
 return <fieldset className="project-schedule-settings" disabled={busy||saving}><legend>Рабочий график</legend><p className="muted">Задайте рабочие дни, чтобы автоматический перенос зависимых задач учитывал выходные.</p><label>Рабочие дни<Pick label="Рабочие дни проекта" value={week} items={[["business","Понедельник–пятница"],["every","Каждый день"],["custom","Свой график"]]} onChange={v=>{void save(changeWorkDays(settings,v as 'business'|'every'|'custom'));}}/></label>{week==='custom'&&<div className="project-working-days">{[0,1,2,3,4,5,6].map(d=><label key={d}><input aria-label={['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'][d]} type="checkbox" checked={days.includes(d)} disabled={days.length===1&&days.includes(d)} onChange={e=>void save(changeWorkDays(settings,'custom',e.target.checked?[...days,d].sort():days.filter(day=>day!==d)))}/>{['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][d]}</label>)}</div>}<ProjectWorkHoursControls settings={settings} zone={deviceTimeZone()} save={workHours=>void save({workHours})}/>{error&&<p className="schedule-preview-error" role="alert">{error}</p>}<p className="muted">Настройка сохраняется для всех участников проекта.</p></fieldset>;
}
