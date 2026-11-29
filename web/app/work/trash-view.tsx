'use client';
import {useState} from 'react';
import {RotateCcw,Search} from 'lucide-react';
import type {Command,WorkData} from '@/lib/work-types';
import type {ViewSettings} from '@/lib/view-settings';
import {Empty,Pick,Avatar} from './ui';
import {ProjectIcon} from './project-icon';
export function TrashView({data,command,open,settings:s,update}:{data:WorkData;command:Command;open:(id:string)=>void;settings:ViewSettings;update:(p:Partial<ViewSettings>)=>void}){
 const [query,setQuery]=useState('');const tasks=data.tasks.filter(t=>t.deleted&&t.title.toLowerCase().includes(query.toLowerCase())&&(s.owner==='all'||t.assignee===s.owner)&&(s.projectFilter==='all'||data.links.some(l=>l.task_id===t.id&&l.project_id===s.projectFilter)));
 return <div className="page-body"><div className="browser-controls"><div className="browser-search"><Search size={16}/><input aria-label="Поиск в корзине" placeholder="Найти удалённую задачу" value={query} onChange={e=>setQuery(e.target.value)}/></div><Pick label="Исполнитель удалённой задачи" value={s.owner} onChange={owner=>update({owner})} items={[["all","Все исполнители"],...data.members.map(m=>[m.id,m.name] as [string,string])]}/><Pick label="Проект удалённой задачи" value={s.projectFilter} onChange={projectFilter=>update({projectFilter})} items={[["all","Все проекты"],...data.projects.map(p=>[p.id,p.name] as [string,string])]}/></div>{tasks.map(t=><article className="trash-task" key={t.id}><button className="task-title" onClick={()=>open(t.id)}>{t.title||'Задача без названия'}</button><Avatar member={data.members.find(m=>m.id===t.assignee)}/>{data.projects.filter(p=>data.links.some(l=>l.task_id===t.id&&l.project_id===p.id)).map(p=><span className="project-chip" key={p.id}><ProjectIcon project={p} small/>{p.name}</span>)}<button className="outline-button" onClick={()=>void command('task.update',{id:t.id,version:t.version,deleted:0}).catch(()=>{})}><RotateCcw size={14}/>Восстановить</button></article>)}{!tasks.length&&<Empty title="Корзина пуста" detail="Удалённые задачи можно восстановить вместе с комментариями, проектами и вложениями."/>}</div>;
}
