import {z} from 'zod';
import {database,WorkError} from './database';
import {defaultViewSettings} from './view-settings';
import {projectViewsSchema} from './project-views';
import {projectCreateSchema} from './project-create-schema';
import type {Query} from './postgres-adapter';

export function projectInitialSections(id:string,structure:'blank'|'kanban'){
 return (structure==='blank'?['Раздел без названия']:['К выполнению','В работе','Готово']).map((name,position)=>({id:'section-'+id+'-'+position,name,position}));
}
export async function createProjectInTransaction(q:Query,payload:Record<string,unknown>,author:string){
 const input=projectCreateSchema.parse(payload),v={...input,id:input.id||crypto.randomUUID()},signature=JSON.stringify({...v,author});
  // Serialize retries for the same request, without locking unrelated project creation.
  await q('SELECT pg_advisory_xact_lock(73526508,hashtext($1))',[v.id]);
  const key='project-create:'+v.id,prior=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];
  if(prior){const saved=JSON.parse(String(prior.value));if(saved.signature!==signature)throw new WorkError('Этот запрос уже создал проект с другими параметрами.',409);return saved.result;}
  if((await q('SELECT id FROM work.projects WHERE id=$1',[v.id])).rows.length)throw new WorkError('Этот идентификатор проекта уже занят.',409);
  if(!(await q('SELECT id FROM work.members WHERE id=$1',[author])).rows.length)throw new WorkError('Участник не найден.',404);
  const now=new Date().toISOString();
  await q('INSERT INTO work.projects(id,name,description,color,created) VALUES($1,$2,$3,$4,$5)',[v.id,v.name,v.description,v.color,now]);
  for(const s of projectInitialSections(v.id,v.structure))await q('INSERT INTO work.sections(id,project_id,name,position) VALUES($1,$2,$3,$4)',[s.id,v.id,s.name,s.position]);
  const result={id:v.id};
  for(const [setting,value] of [
   ['project:'+v.id,{owner:author,members:[author],enabledViews:v.enabledViews,viewsVersion:1}],
   ['view:'+author+':'+v.id,{...defaultViewSettings(v.id),showEmptyGroups:true}],
   [key,{signature,result}],
  ] as [string,unknown][])await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[setting,JSON.stringify(value)]);
  return result;
}
export async function createProject(payload:Record<string,unknown>,author:string){return database().transaction(q=>createProjectInTransaction(q,payload,author));}
export async function updateProjectViews(payload:Record<string,unknown>){
 const v=z.object({id:z.string().min(1).max(200),enabledViews:projectViewsSchema,version:z.number().int().min(0)}).strict().parse(payload);
 return database().transaction(async q=>{
  if(!(await q('SELECT id FROM work.projects WHERE id=$1 FOR UPDATE',[v.id])).rows.length)throw new WorkError('Проект не найден.',404);
  const row=(await q('SELECT value FROM work.auth_settings WHERE key=$1',['project:'+v.id])).rows[0];
  const current=row?JSON.parse(String(row.value)):{};
  const version=current.viewsVersion||0;
  if(version!==v.version)throw new WorkError('Коллега уже изменил вкладки проекта. Обновите настройки и повторите выбор.',409);
  const next={...current,enabledViews:v.enabledViews,viewsVersion:version+1};
  await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['project:'+v.id,JSON.stringify(next)]);
  return {ok:true,version:next.viewsVersion};
 });
}
