'use client';
import {useEffect,useRef,useState} from 'react';
import {Popover,PopoverTrigger,PopoverContent} from '@/components/ui/popover';
import {automationBindingTargets,automationReferenceStyles,type AutomationReference,type AutomationTemplate,type AutomationBindingTarget} from '@/lib/automation-variable-types';
import {variableChoices,variableLabel,variableStyles,automationStyleLabels} from '@/lib/automation-variable-options';
import type {DraftAction} from '@/lib/automation-catalog';
import type {AutomationControlsContext} from './automation-controls';
import {AutomationTemplateEditor,type AutomationTemplateEditorHandle} from './automation-template-editor';
import {templateHasFormatting} from './automation-template-dom';
export type AutomationVariableSetup={scheduled:boolean;webhookId?:string;previous:DraftAction[];sourceName?:string};
const labels:Record<AutomationBindingTarget,string>={text:'Текст',title:'Название новой задачи',description:'Описание новой задачи',member:'Исполнитель',assignee:'Исполнитель новой задачи',date:'Дата',due:'Срок новой задачи',start:'Начало новой задачи',value:'Значение поля'};
export function AutomationVariableControls({action,change,ctx,setup,targets,outputs=true}:{action:DraftAction;change:(a:DraftAction)=>void;ctx:AutomationControlsContext;setup:AutomationVariableSetup;targets?:AutomationBindingTarget[];outputs?:boolean}){
 return <>{(targets||automationBindingTargets[action.type]||[]).map(target=><VariableField key={target} action={action} target={target} change={change} ctx={ctx} setup={setup}/>)}{outputs&&['create-task','comment'].includes(action.type)&&<label>Имя результата шага<input maxLength={100} value={action.outputName||''} placeholder="Название результата" onChange={e=>change({...action,outputName:e.target.value.trim()?e.target.value:undefined})}/></label>}</>;
}
function VariableField({action:a,target,change,ctx,setup}:{action:DraftAction;target:AutomationBindingTarget;change:(a:DraftAction)=>void;ctx:AutomationControlsContext;setup:AutomationVariableSetup}){
 const [open,setOpen]=useState(false),[group,setGroup]=useState(''),[sample,setSample]=useState<unknown>(),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const revision=useRef(0);
 const [requestLimit,setRequestLimit]=useState(50),[choosing,setChoosing]=useState<AutomationReference|null>(null);
 const editor=useRef<AutomationTemplateEditorHandle>(null);
 const [pending,setPending]=useState<AutomationReference|null>(null);
 useEffect(()=>{if(!pending)return;const frame=requestAnimationFrame(()=>{editor.current?.insert(pending);setPending(null);});return()=>cancelAnimationFrame(frame);},[pending]);
 const template=a.bindings?.[target],targetFields=ctx.data.projectFields?.[a.scope?.project||ctx.project.id]||ctx.fields,text=['text','title','description'].includes(target)||target==='value'&&a.type==='field'&&targetFields.find(f=>'custom:'+f.id===a.field)?.type==='text';
 const choices=variableChoices({scheduled:setup.scheduled,webhook:!!setup.webhookId,fields:ctx.fields,previous:setup.previous,sample,target,requestLimit,sourceName:setup.sourceName});
 const selected=choices.find(g=>g.id===group);
 function replace(next:AutomationTemplate|undefined){
  const bindings={...a.bindings,[target]:next};if(!next)delete bindings[target];
  const raw={...a,bindings:Object.keys(bindings).length?bindings:undefined};
  if(target==='date'){Object.assign(raw,{date:undefined,offset:undefined,basis:undefined});}
  if(next&&['due','start'].includes(target))Object.assign(raw,{[target]:undefined});
  if(next&&['member','assignee','value'].includes(target))Object.assign(raw,{[target]:null});
  if(next&&text)Object.assign(raw,{[target]:''});
  change(raw as DraftAction);
 }
 function add(reference:AutomationReference){
  const plain=target==='title'||target==='text'&&['title','project-title'].includes(a.type)||target==='value'&&text;
  if(plain&&reference.style==='default'&&automationReferenceStyles(reference).includes('url'))reference={...reference,style:'url'};
  if(text){setPending(reference);setOpen(false);setGroup('');return;}
  const current=template?.parts||[],literal=target in a?String((a as unknown as Record<string,unknown>)[target]||''):'';
  const parts=text?[...(current.length?current:literal?[{literal}]:[]),{reference},{literal:''}]:[{reference}];replace({parts});setOpen(false);setGroup('');
 }
 function editText(value:AutomationTemplate){
  if(value.parts.some(p=>'reference' in p)||templateHasFormatting(value)){replace(value);return;}
  const bindings={...a.bindings};delete bindings[target];
  change({...a,[target]:value.parts.map(p=>'literal' in p?p.literal:'').join(''),bindings:Object.keys(bindings).length?bindings:undefined} as DraftAction);
 }
 async function show(value:boolean){const request=++revision.current;setOpen(value);if(value!==open){setGroup('');setChoosing(null);}if(!value||!setup.webhookId){setLoading(false);return;}setLoading(true);try{
  const response=await fetch('/api/project-automations/webhooks?trigger='+setup.webhookId),data=await response.json() as {sample?:unknown;error?:string};
  if(!response.ok)throw Error(data.error||'Не удалось получить поля запроса.');if(request===revision.current){setSample(data.sample);setError('');}
 }catch(e){if(request===revision.current)setError(e instanceof Error?e.message:'Нет соединения.');}finally{if(request===revision.current)setLoading(false);}}
 return <div className="automation-variable-field">
 {text?<><span className="automation-variable-label">{target==='text'?a.type==='comment'?'Комментарий':a.type==='description'?'Описание задачи':a.type==='project-title'?'Название проекта':'Название задачи':labels[target]}</span><AutomationTemplateEditor ref={editor} template={template||{parts:[{literal:String((a as unknown as Record<string,unknown>)[target]??'')}]}} change={editText} label={labels[target]} target={target} rich={target==='description'||target==='text'&&['comment','description'].includes(a.type)} maxLength={target==='title'||target==='text'&&['title','project-title'].includes(a.type)?300:target==='text'&&a.type==='comment'?15000:target==='value'?3000:30000} describe={r=>variableLabel(r,ctx.fields,setup.previous)}/></>:template&&<><span className="automation-variable-label">{labels[target]}</span><div className="automation-template">{template.parts.map((part,index)=>'reference' in part?<div className="automation-variable-chip" key={index}><span>{variableLabel(part.reference,ctx.fields,setup.previous)}</span><select aria-label="Отображение переменной" value={part.reference.style} onChange={e=>replace({parts:template.parts.map((p,i)=>i===index?{...p,reference:{...part.reference,style:e.target.value as AutomationReference['style']}}:p)})}>{variableStyles(part.reference,target).map(style=><option key={style} value={style}>{automationStyleLabels[style]}</option>)}</select><button type="button" aria-label={'Убрать переменную '+variableLabel(part.reference,ctx.fields,setup.previous)} onClick={()=>replace(undefined)}>×</button></div>:null)}</div></>}
 <Popover open={open} onOpenChange={v=>void show(v)}><PopoverTrigger type="button" onMouseDown={e=>{editor.current?.remember();if(text)e.preventDefault();}} className="automation-add-variable" disabled={a.type==='assign'&&a.mode==='round-robin'||(template?.parts.length||0)>=98}>+ Добавить переменную · {labels[target]}</PopoverTrigger><PopoverContent align="start" className="automation-variable-menu">{choosing?<><button type="button" onClick={()=>setChoosing(null)}>‹ Назад</button><strong>{variableLabel(choosing,ctx.fields,setup.previous)}</strong>{variableStyles(choosing,target).map(style=><button type="button" key={style} onClick={()=>add({...choosing,style:style as AutomationReference['style']})}>{automationStyleLabels[style]}</button>)}</>:group?<><button type="button" onClick={()=>setGroup('')}>‹ Все переменные</button><strong>{selected?.label}</strong>{selected?.choices.map(choice=><button type="button" key={JSON.stringify(choice.reference)} onClick={()=>{if(text&&variableStyles(choice.reference,target).length>2)setChoosing(choice.reference);else add(choice.reference);}}>{choice.label}</button>)}{selected?.more&&<button type="button" onClick={()=>setRequestLimit(v=>v+50)}>Показать ещё поля</button>}{group==='request'&&<><button type="button" disabled={loading} onClick={()=>void show(true)}>{loading?'Загрузка…':'Обновить поля запроса'}</button>{error&&<p role="alert">{error}</p>}{!selected?.choices.length&&<p>Отправьте пример запроса в адрес webhook, чтобы выбрать его поля.</p>}</>}</>:choices.map(g=><button type="button" key={g.id} onClick={()=>setGroup(g.id)}>{g.label} ›</button>)}</PopoverContent></Popover>
 </div>;
}
