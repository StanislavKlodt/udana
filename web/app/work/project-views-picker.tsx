'use client';
import {useState} from 'react';
import {List,Columns3,CalendarDays,ChartNoAxesCombined,GanttChart,FileText,MessageSquare,Info,Check} from 'lucide-react';
import {projectViewDefinitions,visibleProjectViews,type ProjectView} from '@/lib/project-views';
import type {Command,ProjectDetails} from '@/lib/work-types';

const icons={overview:Info,list:List,board:Columns3,timeline:GanttChart,dashboard:ChartNoAxesCombined,gantt:GanttChart,calendar:CalendarDays,files:FileText,messages:MessageSquare};
export function ProjectViewsPicker({value,onChange,disabled=false}:{value:ProjectView[];onChange:(value:ProjectView[])=>void;disabled?:boolean}){
 return <div className="project-view-picker">{([['recommended','Рекомендуемые'],['popular','Популярные'],['other','Другие']] as const).map(([group,title])=><fieldset key={group} disabled={disabled}><legend>{title}</legend><div className="project-view-choices">{projectViewDefinitions.filter(v=>v.group===group).map(v=>{const Icon=icons[v.id],checked=value.includes(v.id);return <label key={v.id} className={'project-view-choice'+(checked?' selected':'')}><input type="checkbox" aria-label={v.name} checked={checked} disabled={disabled||v.id==='list'} onChange={e=>onChange(e.target.checked?[...value,v.id]:value.filter(id=>id!==v.id))}/><span className="project-view-check">{checked&&<Check size={12}/>}</span><Icon size={21}/><span><strong>{v.name}{v.id==='list'&&<small> (обязательно)</small>}</strong><span>{v.description}</span></span></label>;})}</div></fieldset>)}</div>;
}
export function ProjectViewsEditor({id,details,command,busy,done}:{id:string;details?:ProjectDetails;command:Command;busy:boolean;done:()=>void}){
 const [value,setValue]=useState(()=>visibleProjectViews(details)),[version,setVersion]=useState(details?.viewsVersion||0),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const changedElsewhere=(details?.viewsVersion||0)!==version;
 return <form className="project-views-editor" onSubmit={async e=>{e.preventDefault();if(saving||busy||changedElsewhere)return;setSaving(true);setError('');try{await command('project.views',{id,enabledViews:value,version});done();}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить вкладки.');}finally{setSaving(false);}}}><p className="muted">Вкладки видны всем участникам проекта. Фильтры и ваши дополнительные виды сохраняются отдельно в вашей учётной записи.</p><ProjectViewsPicker value={value} onChange={setValue} disabled={saving||busy||changedElsewhere}/>{error&&<p role="alert">{error}</p>}{changedElsewhere?<p role="alert">Настройки проекта изменились. <button type="button" className="outline-button" onClick={()=>{setValue(visibleProjectViews(details));setVersion(details?.viewsVersion||0);setError('');}}>Обновить настройки</button></p>:<button className="primary" disabled={saving||busy}>{saving?'Сохраняем…':'Сохранить вкладки'}</button>}</form>;
}
