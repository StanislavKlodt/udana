'use client';
import type {Task,WorkData,CustomValue} from '@/lib/work-types';
import {useTaskTimers} from './task-timer-context';
import {CustomFieldEditor} from './custom-field-editor';
export function RetainedTaskFields({task,data,save}:{task:Task;data:WorkData;save:(patch:Record<string,unknown>)=>Promise<unknown>}){
 const {snapshot}=useTaskTimers();
 const attached=new Set(data.links.filter(l=>l.task_id===task.id).flatMap(l=>(data.projectFields?.[l.project_id]||[]).map(f=>f.id)));
 const values=data.taskDetails?.[task.id]?.customValues||{};
 const populated=(value:CustomValue|undefined)=>value!==undefined&&value!==null&&value!==''&&(!Array.isArray(value)||value.length>0);
 const fields=(data.fieldDefinitions||[]).filter(f=>!attached.has(f.id)&&(f.type==='timer'?snapshot.records.some(r=>r.task===task.id&&r.field===f.id):populated(values[f.id])));
 if(!fields.length)return null;
 return <section className="retained-task-fields"><h3>Сохранённые поля</h3><p className="muted">Поля убраны из проекта; значения этой задачи сохранены.</p>{fields.map(field=><CustomFieldEditor key={field.id} data={data} field={field} taskId={task.id} value={values[field.id]} formulaError={data.taskDetails?.[task.id]?.formulaErrors?.[field.id]} save={value=>save({customValues:{[field.id]:value}})}/>)}</section>;
}
