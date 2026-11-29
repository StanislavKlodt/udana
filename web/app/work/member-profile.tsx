'use client';
import {isTaskOverdue} from '@/lib/task-schedule';
import {useState} from 'react';
import {Mail,CheckCircle2,ChevronDown,Users} from 'lucide-react';
import type {WorkData,Member,Task} from '@/lib/work-types';
import {memberTasks,memberProjects,type MemberTaskTab} from '@/lib/member-tasks';
import {Avatar,Empty,Tick,dueLabel,localDay} from './ui';
import {ProjectIcon} from './project-icon';
import {AssigneePicker,DuePicker} from './task-pickers';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';

export function MemberProfile({data,member,go,open,assign,change}:{data:WorkData;member:Member;go:(screen:string)=>void;open:(id:string)=>void;assign:()=>void;change:(task:Task,patch:Record<string,unknown>)=>void}){
 const [tab,setTab]=useState<MemberTaskTab>('all'),[expanded,setExpanded]=useState(false),[allProjects,setAllProjects]=useState(false);
 const tasks=memberTasks(data,member.id,tab),all=memberTasks(data,member.id,'all',true),projects=memberProjects(data,member.id);
 const today=localDay(),openCount=all.filter(t=>!t.completed).length,late=all.filter(t=>isTaskOverdue(t,data,today)).length;
 const tabs:[MemberTaskTab,string][]=[['all','Все'],['assigned','Назначенные мной'],['collaborating','Совместные со мной']];
 return <div className="member-profile">
  <header className="member-profile-header"><Avatar member={member} size={120}/><div><h1>{member.name}</h1><div className="member-contact">{member.email&&<a href={'mailto:'+member.email}><Mail size={17}/>{member.email}</a>}</div><span className="tag member-role"><Users size={13}/>Участник</span></div></header>
  <div className="member-profile-actions"><div className="assign-split"><button className="outline-button" onClick={assign}><CheckCircle2 size={17}/>Назначить задачу</button><Popover><PopoverTrigger asChild><button className="outline-button" aria-label="Другие действия с задачами сотрудника"><ChevronDown size={15}/></button></PopoverTrigger><PopoverContent className="task-picker-menu" align="start"><button onClick={()=>go('person-tasks:'+member.id)}>Посмотреть все задачи</button></PopoverContent></Popover></div></div>
  <div className="member-profile-grid"><div className="member-profile-main"><section className="widget member-tasks-card"><div className="widget-head"><h2>Задачи</h2><button className="outline-button" onClick={()=>go('person-tasks:'+member.id)}>Посмотреть все задачи</button></div>
   <div className="member-task-tabs" role="tablist" aria-label="Задачи сотрудника">{tabs.map(([id,title])=><button key={id} role="tab" id={'member-tab-'+id} aria-selected={tab===id} aria-controls="member-task-list" className={tab===id?'active':''} onClick={()=>{setTab(id);setExpanded(false);}}>{title}</button>)}</div>
   <div id="member-task-list" role="tabpanel" aria-labelledby={'member-tab-'+tab}>{tasks.slice(0,expanded?undefined:8).map(t=>{const linked=data.projects.filter(p=>data.links.some(l=>l.task_id===t.id&&l.project_id===p.id));return <div className="member-task-row" key={t.id}><Tick checked={!!t.completed} label={t.completed?'Вернуть в работу':'Завершить задачу'} onChange={()=>change(t,{completed:1-t.completed})}/><button className="task-title" onClick={()=>open(t.id)} title={t.title}>{t.title}</button><div className="member-task-projects">{linked.map(p=><button className="project-chip" key={p.id} onClick={()=>go(p.id)} title={p.name}><ProjectIcon project={p} small/><span>{p.name}</span></button>)}</div><span className={isTaskOverdue(t,data,today)?'overdue':''}><DuePicker compact value={t.due} details={data.taskDetails?.[t.id]} onChange={patch=>change(t,patch)}/></span><AssigneePicker compact value={t.assignee} data={data} onChange={assignee=>change(t,{assignee})}/></div>;})}{tasks.length===0&&<Empty title="Нет незавершённых задач" detail={tab==='all'?'Все задачи доступны в полном списке.':'В этой вкладке пока нет задач.'}/>}</div>
   {tasks.length>8&&!expanded&&<button className="show-more" onClick={()=>setExpanded(true)}>Показать больше</button>}
  </section><section className="widget member-projects-card"><h2>Проекты</h2><p className="muted">Проекты с задачами {member.name}</p><div className="member-project-cards">{projects.slice(0,allProjects?undefined:6).map(p=><button key={p.id} onClick={()=>go(p.id)}><ProjectIcon project={p}/><span>{p.name}</span></button>)}</div>{projects.length>6&&!allProjects&&<button className="show-more" onClick={()=>setAllProjects(true)}>Показать больше проектов</button>}{!projects.length&&<p className="muted">Пока нет задач в проектах.</p>}</section></div>
   <aside className="widget member-summary"><h2>Сводка задач</h2><dl><div><dt>Незавершённые</dt><dd>{openCount}</dd></div><div><dt>Просроченные</dt><dd>{late}</dd></div><div><dt>Завершённые</dt><dd>{all.length-openCount}</dd></div></dl><button className="outline-button" onClick={()=>go('person-tasks:'+member.id)}>Открыть список задач</button></aside>
  </div>
 </div>;
}
