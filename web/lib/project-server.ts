import {z} from 'zod';
import {database,WorkError} from './database';
import {duplicateProject} from './project-copy-server';
import {createProject,updateProjectViews} from './project-create-server';
import {projectTemplateCommand} from './project-template-server';
import {mergeProjectSchedule,scheduleSettingKeys,workingDayModeSchema,workHoursSchema,type ProjectScheduleSettings} from './project-work-hours';
import {lockTaskTimers,projectTimerScheduleChanged} from './task-timer-server';
const id=z.string().min(1).max(200),name=z.string().trim().min(1).max(300);
const status=z.enum(['none','on_track','at_risk','off_track','on_hold','complete']);
async function exists(table:'projects'|'members'|'portfolios'|'sections',value:string){if(!await database().prepare(`SELECT id FROM ${table} WHERE id=?`).bind(value).first())throw new WorkError('Объект не найден.',404);}
export async function projectCommand(action:string,p:Record<string,unknown>,user:string,role='member'){const db=database();
 if(action.startsWith('template.'))return projectTemplateCommand(action,p,user,role);
 if(action==='project.create')return createProject(p,user);
 if(action==='project.views')return updateProjectViews(p);
 if(action==='project.duplicate')return duplicateProject(p,user);
 if(action==='project.metadata'){const v=z.object({id,owner:id.nullable().optional(),members:z.array(id).max(200).optional(),status:status.optional(),dependencyShift:z.enum(['none','maintain','consume']).optional(),dependencyDirection:z.enum(['all','downstream']).optional(),workingDays:z.array(z.number().int().min(0).max(6)).min(1).max(7).refine(days=>new Set(days).size===days.length).optional(),workingDayMode:workingDayModeSchema.optional(),workHours:workHoursSchema.optional(),scheduleVersion:z.number().int().min(0).optional(),due:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s).nullable().optional(),resources:z.array(z.object({name,url:z.string().url().regex(/^https?:\/\//i).max(2000)})).max(100).optional()}).parse(p);await exists('projects',v.id);if(v.owner)await exists('members',v.owner);for(const m of v.members||[])await exists('members',m);
  await db.transaction(async q=>{
   const changesClock=['workingDays','workingDayMode','workHours'].some(key=>Object.hasOwn(v,key));
   if(changesClock)await lockTaskTimers(q);
   await q('SELECT id FROM work.projects WHERE id=$1 FOR UPDATE',[v.id]);
   const rows=await q('SELECT value FROM work.auth_settings WHERE key=$1',['project:'+v.id]);let current:ProjectScheduleSettings={};try{current=JSON.parse(String(rows.rows[0]?.value||'{}'));}catch{}
   const {id:pid,scheduleVersion,...patch}=v;let schedule:ProjectScheduleSettings={};
   if(scheduleSettingKeys.some(k=>Object.hasOwn(patch,k)))try{schedule=mergeProjectSchedule(current,{...patch,scheduleVersion});}catch(e){throw new WorkError(e instanceof Error?e.message:'Проверьте рабочий график.',scheduleVersion!==undefined&&scheduleVersion!==(current.scheduleVersion||0)?409:400);}
   const next={...current,...patch,...schedule};
   if(changesClock)try{await projectTimerScheduleChanged(q,pid,next,new Date().toISOString());}catch(e){throw new WorkError(e instanceof Error?e.message:'Не удалось пересчитать таймеры.');}
   await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['project:'+pid,JSON.stringify(next)]);
  });return {ok:true};}
 if(action==='project.message'){const v=z.object({project_id:id,title:name,body:z.string().max(10000),type:z.enum(['message','status']).default('message'),status:status.optional()}).parse(p);await exists('projects',v.project_id);const mid=crypto.randomUUID(),created=new Date().toISOString();await db.transaction(async q=>{await q('SELECT id FROM work.projects WHERE id=$1 FOR UPDATE',[v.project_id]);await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',['project-message:'+mid,JSON.stringify({...v,id:mid,author:user,created})]);if(v.type==='status'&&v.status){const rows=await q('SELECT value FROM work.auth_settings WHERE key=$1',['project:'+v.project_id]);let current={};try{current=JSON.parse(String(rows.rows[0]?.value||'{}'));}catch{}await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['project:'+v.project_id,JSON.stringify({...current,status:v.status})]);}await q('INSERT INTO work.events(id,task_id,author,body,created) VALUES($1,NULL,$2,$3,$4)',[mid,user,'Сообщение проекта: '+v.title,created]);await q('INSERT INTO work.inbox(event_id,user_id) SELECT $1,id FROM work.members WHERE id<>$2',[mid,user]);});return {id:mid};}
 if(action==='inbox.batch'){const v=z.object({ids:z.array(id).min(1).max(300),field:z.enum(['seen','archived','saved']),value:z.number().int().min(0).max(1)}).parse(p);await db.transaction(q=>q('UPDATE work.inbox SET '+v.field+'=$1 WHERE user_id=$2 AND event_id=ANY($3::text[])',[v.value,user,v.ids]));return {ok:true};}
 if(action==='section.update'){const v=z.object({id,name,position:z.number().int().min(0).optional()}).parse(p);await exists('sections',v.id);await db.prepare('UPDATE sections SET name=? WHERE id=?').bind(v.name,v.id).run();if(v.position!==undefined)await db.prepare('UPDATE sections SET position=? WHERE id=?').bind(v.position,v.id).run();return {ok:true};}
 if(action==='portfolio.update'){const v=z.object({id,name,projects:z.array(id).max(200)}).parse(p);await exists('portfolios',v.id);for(const pid of v.projects)await exists('projects',pid);await db.batch([db.prepare('UPDATE portfolios SET name=? WHERE id=?').bind(v.name,v.id),db.prepare('DELETE FROM portfolio_projects WHERE portfolio_id=?').bind(v.id),...Array.from(new Set(v.projects)).map(pid=>db.prepare('INSERT INTO portfolio_projects(portfolio_id,project_id) VALUES(?,?)').bind(v.id,pid))]);return {ok:true};}
 return undefined;
}
