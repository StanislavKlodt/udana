'use client';
import {InlineTaskRow} from './inline-task-row';
import {taskCreateContext} from '@/lib/task-create-context';
import {Fragment,useState,type DragEvent} from 'react';
import {TaskOrderHandle,taskDragType} from './task-order-handle';
import {ChevronDown,ChevronRight,Plus} from 'lucide-react';
import {localDay} from './ui';
import {groupTasks} from '@/lib/task-view';
import {taskListChildren,taskListRows} from '@/lib/task-list-tree';
import type {WorkData,Task,Project,Command} from '@/lib/work-types';
import type {ViewSettings} from '@/lib/view-settings';
import {availableFields} from '@/lib/custom-field-values';
import {columnLabel,defaultColumnWidth} from '@/lib/task-columns';
import {ColumnHeader} from './column-header';
import {standardTimeFields} from '@/lib/time-fields';
import {FieldManager} from './field-manager';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogFooter,DialogTitle,DialogTrigger} from '@/components/ui/dialog';
import {Input} from '@/components/ui/input';

function SectionRename({id,name,command}:{id:string;name:string;command:Command}){
 const [open,setOpen]=useState(false);
 const [saving,setSaving]=useState(false);
 const [draft,setDraft]=useState(name);
 const nextName=draft.trim();

 return <Dialog open={open} onOpenChange={value=>{
  if(saving)return;
  if(value)setDraft(name);
  setOpen(value);
 }}>
  <DialogTrigger asChild>
   <button type="button" className="section-rename" aria-label={'Переименовать раздел '+name}>···</button>
  </DialogTrigger>
  <DialogContent showCloseButton={false} aria-describedby={undefined}>
   <DialogTitle>Переименовать раздел</DialogTitle>
   <form className="grid gap-4" onSubmit={async event=>{
    event.preventDefault();
    if(saving||!nextName||nextName===name)return;
    setSaving(true);
    try{
     await command('section.update',{id,name:nextName});
     setOpen(false);
    }catch{
     // The workspace displays the error. Keep the entered name available for retry.
    }finally{
     setSaving(false);
    }
   }}>
    <Input aria-label="Название раздела" value={draft} maxLength={300} required disabled={saving}
     onChange={event=>setDraft(event.target.value)} onFocus={event=>event.currentTarget.select()}/>
    <DialogFooter>
     <Button type="button" variant="outline" disabled={saving} onClick={()=>setOpen(false)}>Отмена</Button>
     <Button type="submit" disabled={saving||!nextName||nextName===name}>{saving?'Сохраняем…':'Сохранить'}</Button>
    </DialogFooter>
   </form>
  </DialogContent>
 </Dialog>;
}

export function ProjectTaskTable({scope,tasks,data,project,open,command,create,newTaskId,group,settings,update,go,personView=false,allowCreate=true}:{allowCreate?:boolean;scope?:string;tasks:Task[];data:WorkData;project?:Project;open:(id:string)=>void;change:(t:Task,p:Record<string,unknown>)=>void;command:Command;create:(defaults?:Record<string,unknown>)=>Promise<string|undefined>;newTaskId?:string|null;group:string;settings?:ViewSettings;update?:(p:Partial<ViewSettings>)=>void;go?:(id:string)=>void;personView?:boolean}){
 const [collapsed,setCollapsed]=useState<Record<string,boolean>>({}),[sectionName,setSectionName]=useState('');
 const [fieldManager,setFieldManager]=useState<'create'|'project'|null>(null);
 const [draftWidths,setDraftWidths]=useState<Record<string,number>>({});
 const [ordering,setOrdering]=useState(false),orderScope=project?.id||scope;
 const canOrder=!!orderScope&&settings?.sort==='manual'&&settings.subgroup==='none'&&(group==='none'||group==='sections');
 const move=async(id:string,before:string|null,section_id?:string)=>{if(!canOrder||ordering)return;setOrdering(true);try{await command('task.order',{scope:orderScope,id,before,section_id,version:data.taskOrders?.[orderScope!]?.version||0});}catch{}finally{setOrdering(false);}};
 const drop=(e:DragEvent,before:string|null,section_id?:string)=>{if(!canOrder)return;try{const drag=JSON.parse(e.dataTransfer.getData(taskDragType));if(drag.scope!==orderScope||!tasks.some(t=>t.id===drag.id))return;e.preventDefault();void move(drag.id,before,section_id);}catch{}};
 const orderedSections=data.sections.filter(s=>s.project_id===project?.id);
 const moveSection=async(index:number,direction:number)=>{const target=index+direction;if(!project||ordering||target<0||target>=orderedSections.length)return;setOrdering(true);try{const before=direction<0?orderedSections[target].id:orderedSections[target+1]?.id||null;await command('section.order',{scope:project.id,id:orderedSections[index].id,before,version:data.sectionOrders?.[project.id]?.version||0});}catch{}finally{setOrdering(false);}};
 const fields=availableFields(data,project?.id),width=(id:string)=>draftWidths[id]??settings?.columnWidths?.[id]??defaultColumnWidth(id);
 const header=(id:string,label:string)=><ColumnHeader key={id} label={label} width={id==='name'?draftWidths.name??settings?.columnWidths?.name:width(id)} preview={n=>setDraftWidths(v=>({...v,[id]:n}))} save={update?n=>{update({columnWidths:{...settings?.columnWidths,[id]:n}});setDraftWidths(v=>{const next={...v};delete next[id];return next;});}:undefined}>{project&&id.startsWith('custom:')?<Popover><PopoverTrigger className="field-header-button" aria-label={'Параметры поля '+label}>{label}<ChevronDown size={13}/></PopoverTrigger><PopoverContent className="task-picker-menu"><button onClick={()=>setFieldManager('project')}>Управлять полями проекта</button><button onClick={()=>update?.({columns:settings?.columns.filter(c=>c!==id)})}>Скрыть столбец</button></PopoverContent></Popover>:undefined}</ColumnHeader>;
 const showProjects=!project&&(!settings||settings.columns.includes('projects')),showAssignee=!personView&&(!settings||settings.columns.includes('assignee')),showDue=!settings||settings.columns.includes('due');
 const displayColumns=(settings?.columns||['assignee','due','projects']).filter(c=>!(c==='assignee'&&personView)&&!(c==='projects'&&project)&&(!c.startsWith('custom:')||fields.some(f=>f.id===c.slice(7))));
 const projectById=new Map(data.projects.map(p=>[p.id,p]));
 const projectsByTask=new Map<string,Project[]>();
 for(const link of data.links){const linked=projectById.get(link.project_id);if(linked)projectsByTask.set(link.task_id,[...(projectsByTask.get(link.task_id)||[]),linked]);}
 const children=taskListChildren(data),expansion=settings||{listSubtasksExpanded:false,listSubtaskOverrides:{}};
 const toggleSubtasks=(id:string,expanded:boolean)=>update?.({listSubtaskOverrides:{...expansion.listSubtaskOverrides,[id]:!expanded}});
 const sections=groupTasks(tasks,data,group,localDay(),project,settings);
 const visible=sections.filter(s=>!s.depth||!collapsed[s.id.slice(0,s.id.indexOf('/'))]);
 const hasVisibleTaskGroup=visible.some(s=>!s.headingOnly&&(s.name!=='Раздел без названия'||settings?.showEmptyGroups));
 const totalWidth=(project?40:0)+width('name')+displayColumns.reduce((sum,c)=>sum+width(c),0),fixedName=draftWidths.name!==undefined||settings?.columnWidths?.name!==undefined;
 return <div className={'task-table'+(showProjects?' with-projects':'')}><div className="task-table-scroll"><table style={{minWidth:totalWidth,width:fixedName?totalWidth:'100%'}}>
  <colgroup><col className="name-column" style={{width:fixedName?width('name'):'auto'}}/>{displayColumns.map(c=><col key={c} className={c+'-column'} style={{width:width(c)}}/>)}{project&&<col style={{width:40}}/>}</colgroup>
  <thead><tr>{header('name',personView?'Название задачи':'Имя')}{displayColumns.map(c=>header(c,columnLabel(c,fields)))}{project&&<th className="add-field-header"><button aria-label="Добавить поле" onClick={()=>setFieldManager('create')}><Plus size={17}/></button></th>}</tr></thead>
  <tbody>{!tasks.length&&!hasVisibleTaskGroup&&<tr className="empty-tasks-row"><td colSpan={displayColumns.length+1+(project?1:0)}>Нет задач, соответствующих выбранным фильтрам.</td></tr>}{visible.map(s=>{const rows=[...s.tasks].sort((a,b)=>a.id===newTaskId?-1:b.id===newTaskId?1:0);const defaults=taskCreateContext(s.id,group,data,localDay(),project,settings);if(s.name==='Раздел без названия'&&!rows.length&&!settings?.showEmptyGroups)return null;return <Fragment key={s.id}>
   <tr className={'section-row'+(s.depth?' subgroup-row':'')}><td colSpan={displayColumns.length+1+(project?1:0)}><button aria-expanded={!collapsed[s.id]} onClick={()=>setCollapsed({...collapsed,[s.id]:!collapsed[s.id]})}>{collapsed[s.id]?<ChevronRight size={15}/>:<ChevronDown size={15}/>}<strong>{s.name}</strong><span>{rows.length}</span></button>{project&&group==='sections'&&settings?.subgroup==='none'&&settings.groupDirection==='asc'&&<span className="section-order-buttons"><button aria-label={'Переместить раздел выше: '+s.name} disabled={ordering||orderedSections.findIndex(v=>v.id===s.id)<=0} onClick={()=>void moveSection(orderedSections.findIndex(v=>v.id===s.id),-1)}>↑</button><button aria-label={'Переместить раздел ниже: '+s.name} disabled={ordering||orderedSections.findIndex(v=>v.id===s.id)===orderedSections.length-1} onClick={()=>void moveSection(orderedSections.findIndex(v=>v.id===s.id),1)}>↓</button></span>}{project&&group==='sections'&&!s.depth&&<SectionRename id={s.id} name={s.name} command={command}/>}</td></tr>
   {!collapsed[s.id]&&!s.headingOnly&&<>{taskListRows(rows,children,expansion).map(({task:t,depth,childCount,expanded,rootIndex})=><InlineTaskRow key={rootIndex+':'+depth+':'+t.id} depth={depth} childCount={childCount} expanded={expanded} toggleSubtasks={update?()=>toggleSubtasks(t.id,expanded):undefined} orderHandle={canOrder&&depth===0?<TaskOrderHandle scope={orderScope!} id={t.id} title={t.title||'Новая задача'} disabled={ordering} up={rows.indexOf(t)>0?()=>void move(t.id,rows[rows.indexOf(t)-1].id):undefined} down={rows.indexOf(t)<rows.length-1?()=>void move(t.id,rows[rows.indexOf(t)+2]?.id||null):undefined} sections={project?orderedSections:undefined} sectionId={data.links.find(l=>l.task_id===t.id&&l.project_id===project?.id)?.section_id} moveSection={project?sid=>void move(t.id,null,sid):undefined}/>:undefined} onOrderDrop={canOrder&&depth===0?e=>drop(e,t.id,project&&group==='sections'?s.id:undefined):undefined} endCell={!!project} task={t} data={data} linked={projectsByTask.get(t.id)||[]} showProjects={showProjects} showAssignee={showAssignee} showDue={showDue} go={go} columns={displayColumns} open={open} command={command} fresh={t.id===newTaskId} next={()=>create(defaults)}/>)}{allowCreate&&<tr className="new-task-row" onDragOver={canOrder?e=>{if(e.dataTransfer.types.includes(taskDragType))e.preventDefault();}:undefined} onDrop={canOrder?e=>drop(e,null,project&&group==='sections'?s.id:undefined):undefined}><td colSpan={displayColumns.length+1+(project?1:0)}><button onClick={()=>void create(defaults)}>Добавить задачу</button></td></tr>}</>}</Fragment>;})}</tbody>
 </table></div>{project&&<form className="add-section" onSubmit={async e=>{e.preventDefault();if(!sectionName.trim())return;try{await command('section.create',{name:sectionName,project_id:project.id});setSectionName('');}catch{}}}><Plus size={17}/><input aria-label="Название нового раздела" placeholder="Добавить раздел" value={sectionName} onChange={e=>setSectionName(e.target.value)}/>{sectionName&&<button>Добавить</button>}</form>}{project&&fieldManager&&<FieldManager key={project.id} project={project} data={data} command={command} initial={fieldManager} onClose={()=>setFieldManager(null)} onAdded={field=>{if(update){const base=settings?.columns||['assignee','due'],columns=(field.timeKind?standardTimeFields(data.me.id):[field]).map(f=>'custom:'+f.id);update({columns:[...base,...columns.filter(c=>!base.includes(c))]});}}}/>}</div>;
}
