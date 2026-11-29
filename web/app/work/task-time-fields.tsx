'use client';
import type {Task,WorkData} from '@/lib/work-types';
import {WorkTimeFieldEditor} from './work-time-field-editor';
export function TaskTimeFields({task,data}:{task:Task;data:WorkData}){
 const projects=data.links.filter(l=>l.task_id===task.id).map(l=>l.project_id),fields=[...new Map(projects.flatMap(id=>(data.projectFields?.[id]||[]).filter(f=>f.timeKind)).map(f=>[f.id,f])).values()];
 if(!fields.length)return null;
 return <section className="task-time-fields" aria-label="Учёт времени задачи">{fields.map(field=><WorkTimeFieldEditor key={field.id} field={field} data={data} task={task.id} project={projects.find(id=>data.projectFields?.[id]?.some(f=>f.id===field.id))}/>)}</section>;
}
