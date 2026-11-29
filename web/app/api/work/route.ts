import {readTaskIds,applyTaskIds} from '@/lib/task-id-values';
import {timeTrackingProjection,applyTimeProjection} from '@/lib/time-tracking-projection';
import {readTimerRecords} from '@/lib/task-timer-server';
import {mergeScheduleMetadata} from '@/lib/task-schedule';
import {attachTaskHistory} from '@/lib/task-history';
import {attachCommentHistory} from '@/lib/comment-history';
import {orderCommand} from '@/lib/task-order-server';
import {readOrders} from '@/lib/task-order';
import {projectCommand} from '@/lib/project-server';
import {readProjectDetails} from '@/lib/project-details';
import {readFieldState} from '@/lib/custom-fields';
import {fieldCommand} from '@/lib/field-server';
import {taskCardCommand} from '@/lib/task-card-server';
import {workResponse} from '@/lib/work-response';
import {taskDetails} from '@/lib/task-details';
import type {Task,Event,WorkData} from '@/lib/work-types';
import {applyFormulaValues} from '@/lib/field-formula';
import {z} from 'zod';
import {database,member,failure,sameOrigin,WorkError,recordActivity} from '@/lib/work-server';
export const dynamic='force-dynamic';
const id=z.string().min(1).max(200), name=z.string().trim().min(1).max(300);
async function exists(table:'projects'|'tasks'|'members'|'sections'|'portfolios',value:string){if(!await database().prepare(`SELECT id FROM ${table} WHERE id=?`).bind(value).first())throw new WorkError('Связанный объект не найден.',404);}
export async function GET(request:Request){try{
 const u=await member(),db=database();
 const queries=['SELECT * FROM members ORDER BY created','SELECT * FROM projects ORDER BY created','SELECT * FROM sections ORDER BY position','SELECT * FROM tasks ORDER BY created DESC','SELECT * FROM task_projects','SELECT c.*,f.html,COALESCE(s.version,1) AS version,s.updated FROM comments c LEFT JOIN comment_formats f ON f.comment_id=c.id LEFT JOIN comment_states s ON s.comment_id=c.id WHERE COALESCE(s.deleted,0)=0 ORDER BY c.created','SELECT * FROM events ORDER BY created DESC','SELECT * FROM portfolios','SELECT * FROM portfolio_projects',"SELECT object_id,payload FROM asana_sources WHERE kind='task'",'SELECT source_id,member_id FROM asana_member_map','SELECT parent_id,name,url FROM asana_attachments','SELECT task_id,payload FROM task_extras','SELECT * FROM task_dependencies','SELECT * FROM task_reactions','SELECT id,task_id,name,url,size,deleted FROM task_files',"SELECT object_id,payload FROM asana_sources WHERE kind='project'","SELECT key,value FROM auth_settings WHERE key LIKE 'project:%' OR key LIKE 'project-fields:%' OR key LIKE 'field-definition:%' OR key LIKE 'project-field-version:%' OR key LIKE 'project-message:%' OR key LIKE 'task-order:%' OR key LIKE 'section-order:%' OR key LIKE 'task-change:%' OR key LIKE 'comment-history-event:%' OR key LIKE 'task-timer:%'"];
 const all=await db.readBatch([...queries.map(q=>db.prepare(q)),db.prepare('SELECT e.*,i.seen,i.archived,i.saved FROM inbox i JOIN events e ON e.id=i.event_id WHERE i.user_id=? ORDER BY e.created DESC LIMIT 300').bind(u.userId),db.prepare("SELECT id,project_id AS \"projectId\",COALESCE(published,definition)->>'name' AS name,deleted FROM work.project_forms ORDER BY updated DESC,id"),db.prepare('SELECT task_id,form_id FROM work.form_submissions ORDER BY task_id,form_id')]);
 const details=taskDetails(all[3].results as Task[],all[9].results as {object_id:string;payload:string}[],all[10].results as {source_id:string;member_id:string}[],all[6].results as Event[],all[11].results as {parent_id:string;name:string;url:string|null}[]);
 for(const row of all[12].results){const r=row as {task_id:string;payload:string};if(details[r.task_id]){try{const native=JSON.parse(r.payload);const customValues={...details[r.task_id].customValues,...native.customValues};Object.assign(details[r.task_id],mergeScheduleMetadata(details[r.task_id],native),{customValues});}catch{}}}
 for(const row of all[15].results){const f=row as {task_id:string;id:string;name:string;url:string|null;size:number;deleted:number};if(details[f.task_id])details[f.task_id].attachments.push({id:f.id,name:f.name,url:f.url||'/api/work/files?id='+encodeURIComponent(f.id),size:f.size,deleted:f.deleted});}
 const taskFormSources:Record<string,string[]>={};for(const row of all[20].results){const r=row as {task_id:string;form_id:string};(taskFormSources[r.task_id]??=[]).push(r.form_id);}
 const timeTracking=await database().transaction(q=>timeTrackingProjection(q,u.userId));applyTimeProjection(all[3].results as Task[],details,timeTracking);
 const taskIds=await db.transaction(q=>readTaskIds(q,(all[3].results as Task[]).map(t=>t.id)));
 if(taskIds.fields.length)for(const [id,detail] of Object.entries(details))detail.customValues=applyTaskIds(detail.customValues,taskIds.fields,taskIds.values.get(id));
 const notices=all[18];
 const extra=readProjectDetails(all[16].results as {object_id:string;payload:string}[],all[17].results as {key:string;value:string}[],all[10].results as {source_id:string;member_id:string}[]);
 return workResponse(applyFormulaValues({timeTracking,...readOrders(all[17].results as {key:string;value:string}[],u.userId),...extra,...readFieldState(all[16].results as {object_id:string;payload:string}[],all[17].results as {key:string;value:string}[]),taskTimers:readTimerRecords(all[17].results as {key:string;value:string}[]).filter(r=>(all[3].results as Task[]).some(t=>t.id===r.task&&!t.deleted)),automationForms:all[19].results,taskFormSources,taskDetails:details,dependencies:all[13].results,reactions:all[14].results,me:{...(all[0].results.find(m=>(m as {id:string}).id===u.userId) as Record<string,unknown>),role:u.role,username:u.username},members:all[0].results,projects:all[1].results,sections:all[2].results,tasks:all[3].results,links:all[4].results,comments:all[5].results,events:attachCommentHistory(attachTaskHistory(all[6].results as Event[],all[17].results as {key:string;value:string}[]),all[17].results as {key:string;value:string}[]),portfolios:all[7].results,portfolioLinks:all[8].results,inbox:notices.results} as unknown as WorkData),request);
}catch(e){return failure(e);}}
export async function POST(request:Request){try{const input=await request.json();sameOrigin(request);const u=await member(),db=database();const {action,payload:p}=z.object({action:z.string(),payload:z.record(z.unknown())}).parse(input);const now=new Date().toISOString();let result:unknown={ok:true};
const fields=await fieldCommand(action,p,u.userId,u.role);
const ordered=fields===undefined?await orderCommand(action,p,u.userId):fields;
const projectResult=ordered===undefined?await projectCommand(action,p,u.userId,u.role):ordered;
const cardResult=projectResult===undefined?await taskCardCommand(action,p,u.userId):projectResult;
if(cardResult!==undefined)result=cardResult;
else if(action==='project.update'){const v=z.object({id,name,description:z.string().max(10000),archived:z.number().int().min(0).max(1),color:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional()}).parse(p);await exists('projects',v.id);await db.prepare('UPDATE projects SET name=?,description=?,archived=? WHERE id=?').bind(v.name,v.description,v.archived,v.id).run();if(v.color)await db.prepare('UPDATE projects SET color=? WHERE id=?').bind(v.color,v.id).run();}
else if(action==='section.create'){const v=z.object({project_id:id,name}).parse(p);await exists('projects',v.project_id);await db.prepare('INSERT INTO sections (id,project_id,name,position) VALUES (?,?,?,(SELECT COALESCE(MAX(position),0)+1 FROM sections WHERE project_id=?))').bind(crypto.randomUUID(),v.project_id,v.name,v.project_id).run();}
else if(action==='task.link'){const v=z.object({task_id:id,project_id:id,section_id:id}).parse(p);await db.transaction(async q=>{await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);if(!(await q('SELECT id FROM work.tasks WHERE id=$1',[v.task_id])).rows.length)throw new WorkError('Связанный объект не найден.',404);if(!(await q('SELECT id FROM work.sections WHERE id=$1 AND project_id=$2',[v.section_id,v.project_id])).rows.length)throw new WorkError('Раздел не принадлежит проекту.');await q('INSERT INTO work.task_projects(task_id,project_id,section_id) VALUES($1,$2,$3) ON CONFLICT(task_id,project_id) DO UPDATE SET section_id=excluded.section_id',[v.task_id,v.project_id,v.section_id]);await recordActivity(q,v.task_id,u.userId,'Изменён проект или раздел');});}
else if(action==='inbox.update'){const v=z.object({id,seen:z.number().int().min(0).max(1),archived:z.number().int().min(0).max(1),saved:z.number().int().min(0).max(1)}).parse(p);await db.prepare('UPDATE inbox SET seen=?,archived=?,saved=? WHERE event_id=? AND user_id=?').bind(v.seen,v.archived,v.saved,v.id,u.userId).run();}
else if(action==='profile.update'){const v=z.object({name}).parse(p);await db.prepare('UPDATE members SET name=? WHERE id=?').bind(v.name,u.userId).run();}
else if(action==='portfolio.create'){const v=z.object({name,projects:z.array(id).max(200)}).parse(p);for(const pid of v.projects)await exists('projects',pid);const pid=crypto.randomUUID();await db.batch([db.prepare('INSERT INTO portfolios (id,name) VALUES (?,?)').bind(pid,v.name),...Array.from(new Set(v.projects)).map(x=>db.prepare('INSERT INTO portfolio_projects (portfolio_id,project_id) VALUES (?,?)').bind(pid,x))]);}
else throw new WorkError('Неизвестное действие.');return Response.json(result);}catch(e){if(e instanceof z.ZodError)return Response.json({error:'Проверьте заполненные поля: '+e.issues[0]?.path.join('.')},{status:400});return failure(e);}}
