'use client';
import {useState} from 'react';
import type {ProjectTemplate} from '@/lib/project-template-types';
import type {Member} from '@/lib/work-types';
import {CheckCircle2} from 'lucide-react';
import {Avatar} from './ui';
export type TemplatePreviewView='list'|'board'|'timeline'|'calendar';
export function ProjectTemplatePreview({template:t,view,members}:{template:ProjectTemplate;view:TemplatePreviewView;members:Member[]}){
 const [calendarPage,setCalendarPage]=useState(0);
 const tasks=t.snapshot.tasks.filter(t=>!t.parent),anchor=tasks.flatMap(t=>[t.start,t.due]).filter((d):d is string=>!!d).sort()[0];
 const offset=(d:string|null)=>d&&anchor?Math.round((Date.parse(d)-Date.parse(anchor))/86400000):null;
 const period=(task:typeof tasks[number])=>{const start=offset(task.start),due=offset(task.due);return due===null?'Без срока':start===null?'День '+(due+1):'День '+(start+1)+' — '+(due+1);};
 return <section className={'template-preview template-preview-'+view} aria-label={'Предпросмотр: '+t.name}><header><span style={{background:t.snapshot.color}}/ ><h2>{t.name}</h2></header>
 {view==='board'?<div className="template-preview-board">{t.snapshot.sections.map(s=><section key={s.id}><h3>{s.name}</h3>{tasks.filter(task=>task.section===s.id).map(task=><article key={task.id}><span><CheckCircle2 size={15}/>{task.title}</span><small>{period(task)}</small></article>)}</section>)}</div>:
 view==='timeline'?<div className="template-preview-timeline"><div className="template-timeline-scale">{['Начало','Этапы проекта','Результат'].map(x=><span key={x}>{x}</span>)}</div>{tasks.map(task=>{const start=offset(task.start)||0,due=offset(task.due)||start+1,max=Math.max(1,...tasks.map(t=>offset(t.due)||0));return <div key={task.id}><span>{task.title}</span><div><span style={{marginLeft:Math.min(90,start/max*90)+'%',width:Math.max(6,(due-start+1)/max*90)+'%',background:t.snapshot.color}}>{period(task)}</span></div></div>;})}</div>:
 view==='calendar'?<><div className="template-calendar-navigation"><button disabled={calendarPage===0} onClick={()=>setCalendarPage(p=>p-1)}>Назад</button><span>Дни {calendarPage*28+1}–{calendarPage*28+28}</span><button disabled={calendarPage*28+28>Math.max(0,...tasks.map(t=>offset(t.due)||0))} onClick={()=>setCalendarPage(p=>p+1)}>Далее</button></div><div className="template-preview-calendar">{Array.from({length:28},(_,i)=><section key={i}><small>{calendarPage*28+i+1}</small>{tasks.filter(task=>offset(task.due)===calendarPage*28+i).map(task=><article key={task.id} style={{borderColor:t.snapshot.color}}>{task.title}</article>)}</section>)}</div></>:
 <div className="template-preview-list"><div className="template-preview-columns"><span>Имя</span><span>Исполнитель</span><span>Срок выполнения</span></div>{t.snapshot.sections.map(s=><section key={s.id}><h3>{s.name}</h3>{tasks.filter(task=>(task.section||t.snapshot.sections[0].id)===s.id).map(task=><div className="template-preview-row" key={task.id}><span><CheckCircle2 size={15}/>{task.title}</span><span>{task.assignee?<Avatar member={members.find(m=>m.id===task.assignee)}/>:null}{members.find(m=>m.id===task.assignee)?.name||'—'}</span><small>{period(task)}</small></div>)}</section>)}</div>}
 </section>;
}
