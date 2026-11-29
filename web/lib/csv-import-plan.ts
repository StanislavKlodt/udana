import {createHash} from 'node:crypto';
import {parseCsv,workCsvText} from './csv-document';
import {csvDate,csvNumber,csvMember,csvEstimated} from './csv-import-values';
import {csvImportInputSchema,type CsvIssue} from './csv-import-schema';
import {maxTrackedMinutes} from './time-tracking';
import {standardTimeFields,validTimeField} from './time-fields';
import type {CustomField,CustomValue,Member} from './work-types';
export type CsvImportContext={members:Member[];fields:CustomField[];projectFields:CustomField[];fieldVersion:number;timeAvailable?:boolean;sections?:{id:string;name:string;position:number}[]};
export type CsvPlannedTask={id:string;row:number;title:string;description:string;section:string|null;assignee:string|null;collaborators:string[];due:string|null;start:string|null;completedAt:string|null;completed:boolean;kind:'default_task'|'milestone'|'approval';tags:string;priority:'low'|'normal'|'high';parentIndex:number|null;sourceId:string|null;customValues:Record<string,CustomValue>;estimate?:number|null;actualMilliseconds?:number};
export type CsvImportPlan={tasks:CsvPlannedTask[];fields:CustomField[];attachments:string[];dependencies:{task:number;predecessor:number;type:'FS'|'SS'|'FF'|'SF'}[];issues:CsvIssue[];hash:string};
export function csvImportUuid(seed:string){const s=createHash('sha256').update(seed).digest('hex');return s.slice(0,8)+'-'+s.slice(8,12)+'-4'+s.slice(13,16)+'-8'+s.slice(17,20)+'-'+s.slice(20,32);}
function stable(value:unknown):unknown{return Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)])):value;}
export function csvImportSignature(input:unknown,author:string){return createHash('sha256').update(JSON.stringify(stable({input,author}))).digest('hex');}
const normalizeError=(e:unknown)=>e instanceof Error?e.message:'Проверьте значение ячейки.';
export function buildCsvImportPlan(raw:unknown,context:CsvImportContext,author:string):CsvImportPlan{
 const input=csvImportInputSchema.parse(raw),document=parseCsv(input.csv,input.separator),work=document.headers.includes('Work Parent ID'),mapping=input.mapping.slice().sort((a,b)=>a.column-b.column),issues:CsvIssue[]=[],tasks:CsvPlannedTask[]=[],fields:CustomField[]=[],attachments:string[]=[];
 const issue=(row:number,column:number|null,message:string,level:'error'|'warning'='error')=>issues.push({row,column,message,level});
 if(input.newProject&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.project))issue(1,null,'Для нового проекта нужен корректный идентификатор. Откройте мастер заново.');
 const selected=new Map<string,number>(),all=new Map(context.fields.map(f=>[f.id,f])),custom=new Map<number,CustomField>();
 for(const m of mapping){if(m.column>=document.headers.length){issue(1,m.column,'Колонка отсутствует в файле.');continue;}if(m.target==='ignore')continue;
  if(m.target!=='custom'){if(selected.has(m.target))issue(1,m.column,'Этот тип уже выбран для другой колонки.');selected.set(m.target,m.column);continue;}
  let field:CustomField|undefined;
  if(m.fieldId){field=all.get(m.fieldId);if(!field)issue(1,m.column,'Поле больше не существует.');else if(field.readOnly||field.timeKind||field.type==='timer')issue(1,m.column,'Это поле нельзя заполнять импортом. Выберите вычисление времени, новое поле или пропуск.');else if(!context.projectFields.some(f=>f.id===field!.id)){if(!field.library)issue(1,m.column,'Локальное поле другого проекта нельзя подключить.');else attachments.push(field.id);}}
  else if(m.newField){const id='csv-'+csvImportUuid(input.importId+':field:'+m.column),values=[...new Set(document.rows.flatMap(row=>workCsvText(row[m.column],work).split(m.newField!.type==='multi_enum'?',':'\0')).map(v=>v.trim()).filter(Boolean))];
   field={id,...m.newField,readOnly:false,library:false,creator:author,version:1,options:['enum','multi_enum'].includes(m.newField.type)?values.map((name,index)=>({id:csvImportUuid(id+':option:'+index),name})):[]};
   if(all.has(id))issue(1,m.column,'Идентификатор нового поля уже использован. Повторите импорт с новым номером.');
   if(field.options.length>1000||field.options.some(o=>o.name.length>300))issue(1,m.column,'В поле слишком много вариантов или длинные названия.');fields.push(field);
  }
  if(field){if([...custom.values()].some(f=>f.id===field!.id))issue(1,m.column,'Одно поле сопоставлено двум колонкам.');custom.set(m.column,field);}
 }
 if(!selected.has('title'))issue(1,null,'Выберите колонку с названиями задач.');
 const get=(row:string[],key:string)=>{const col=selected.get(key);return col===undefined?'':workCsvText(row[col]||'',work);};
 const member=(value:string,row:number,column:number|null)=>{const id=csvMember(value,context.members,input.members);if(id===undefined)issue(row,column,'Участник «'+value+'» не найден однозначно; задача останется без него.','warning');else if(id!==null&&!context.members.some(m=>m.id===id)){issue(row,column,'Выбранный участник больше не существует.');return null;}return id||null;};
 const sourceIds=new Map<string,number>(),previousNames=new Map<string,number>();
 for(const [index,row] of document.rows.entries()){
  const number=index+2,t:CsvPlannedTask={id:csvImportUuid(input.importId+':task:'+index),row:number,title:get(row,'title').trim(),description:get(row,'description'),section:get(row,'section').trim()||null,assignee:null,collaborators:[],due:null,start:null,completedAt:null,completed:false,kind:'default_task',tags:get(row,'tags'),priority:'normal',parentIndex:null,sourceId:get(row,'sourceId').trim()||null,customValues:{}};
  if(!t.title||t.title.length>300)issue(number,selected.get('title')??null,'Название задачи должно содержать от1до300символов.');if(t.description.length>30000)issue(number,selected.get('description')??null,'Описание длиннее30 000символов.');if(t.tags.length>500)issue(number,selected.get('tags')??null,'Теги длиннее500символов.');if(t.section&&t.section.length>300)issue(number,selected.get('section')??null,'Название раздела длиннее300символов.');
  if(get(row,'assignee').trim())t.assignee=member(get(row,'assignee'),number,selected.get('assignee')!);
  if(get(row,'collaborators').trim())t.collaborators=[...new Set(get(row,'collaborators').split(',').map(v=>member(v.trim(),number,selected.get('collaborators')!)).filter((v):v is string=>!!v))];if(t.collaborators.length>100)issue(number,selected.get('collaborators')??null,'У задачи больше100участников.');
  for(const key of ['start','due'] as const)if(get(row,key).trim())try{t[key]=csvDate(get(row,key),input.dateOrder);}catch(e){issue(number,selected.get(key)!,normalizeError(e));}
  if(t.start&&t.due&&t.start>t.due)issue(number,selected.get('start')!,'Начало задачи позже срока выполнения.');
  const completed=get(row,'completed').trim();if(completed&&!['no','false','нет','0','incomplete'].includes(completed.toLowerCase())){
   if(['yes','true','да','1','complete','completed','done'].includes(completed.toLowerCase()))t.completed=true;
   else try{const day=/^\d{4}-\d{2}-\d{2}T/.test(completed)?csvDate(completed.slice(0,10)):csvDate(completed,input.dateOrder);if(completed.includes('T')&&!Number.isFinite(Date.parse(completed)))throw Error('Некорректная дата завершения.');t.completed=true;t.completedAt=completed.includes('T')?new Date(completed).toISOString():day+'T00:00:00.000Z';}catch(e){issue(number,selected.get('completed')!,normalizeError(e));}
  }
  const kind=get(row,'kind').trim().toLowerCase();if(kind){const known:Record<string,CsvPlannedTask['kind']>={task:'default_task',default_task:'default_task',задача:'default_task',milestone:'milestone',веха:'milestone',approval:'approval',согласование:'approval'};if(!known[kind])issue(number,selected.get('kind')!,'Неизвестный тип задачи.');else t.kind=known[kind];}
  const priority=get(row,'priority').trim().toLowerCase();if(priority){const known:Record<string,CsvPlannedTask['priority']>={low:'low',низкий:'low',normal:'normal',обычный:'normal',high:'high',высокий:'high'};if(!known[priority])issue(number,selected.get('priority')!,'Неизвестный приоритет.');else t.priority=known[priority];}
  if(t.sourceId){if(sourceIds.has(t.sourceId))issue(number,selected.get('sourceId')!,'Идентификатор источника повторяется.');else sourceIds.set(t.sourceId,index);}
  const parentId=get(row,'parentId').trim(),parent=get(row,'parent').trim();if(parentId||parent){const p=parentId?sourceIds.get(parentId):previousNames.get(parent);if(p===undefined||p>=index)issue(number,selected.get(parentId?'parentId':'parent')!,'Родитель должен находиться выше среди строк этого файла.');else t.parentIndex=p;}
  const state=get(row,'estimateState').trim();if(state&&!['unset','cleared','set'].includes(state))issue(number,selected.get('estimateState')!,'Некорректное состояние оценки.');
  if(['unset','cleared'].includes(state)&&get(row,'estimate').trim())issue(number,selected.get('estimateState')!,'Состояние пустой оценки противоречит длительности.');
  if(state==='set'&&!selected.has('estimate'))issue(number,selected.get('estimateState')!,'Для установленной оценки выберите колонку длительности.');
  if(selected.has('estimate')&&state!=='unset'){try{t.estimate=state==='cleared'?null:csvEstimated(get(row,'estimate'));if(state==='set'&&t.estimate===null)throw Error('Для установленной оценки отсутствует длительность.');}catch(e){issue(number,selected.get('estimate')!,normalizeError(e));}}
  if(state==='cleared')t.estimate=null;
  if(get(row,'actualMs').trim()){try{const ms=csvNumber(get(row,'actualMs'));if(!Number.isSafeInteger(ms)||ms<0||ms>maxTrackedMinutes*60000)throw Error('Некорректная длительность в миллисекундах.');t.actualMilliseconds=ms;}catch(e){issue(number,selected.get('actualMs')!,normalizeError(e));}}
  else if(get(row,'actual').trim())try{t.actualMilliseconds=csvEstimated(get(row,'actual'))!*60000;}catch(e){issue(number,selected.get('actual')!,normalizeError(e));}
  if(get(row,'actualMs').trim()&&get(row,'actual').trim()&&t.actualMilliseconds!==undefined)try{if(Math.floor(t.actualMilliseconds/60000)!==csvEstimated(get(row,'actual')))throw Error('Фактическое время противоречит точной длительности.');}catch(e){issue(number,selected.get('actual')!,normalizeError(e));}
  for(const [column,f] of custom){const value=workCsvText(row[column]||'',work);if(!value.trim())continue;try{
   if(f.type==='number')t.customValues[f.id]=csvNumber(value);else if(f.type==='date')t.customValues[f.id]=csvDate(value,input.dateOrder);
   else if(f.type==='people'){const people=value.split(',').map(v=>member(v.trim(),number,column)).filter((v):v is string=>!!v);if(people.length>20)throw Error('В поле больше20участников.');t.customValues[f.id]=[...new Set(people)];}
   else if(f.type==='enum'||f.type==='multi_enum'){const names=f.type==='enum'?[value.trim()]:value.split(',').map(s=>s.trim()),options=names.map(name=>f.options.find(o=>o.name===name&&o.enabled!==false)?.id);if(options.some(v=>!v)){issue(number,column,'Вариант поля не совпадает с существующими значениями. Исправьте колонку или выберите новое поле.','warning');continue;}t.customValues[f.id]=f.type==='enum'?options[0]!:[...new Set(options as string[])];}
   else {if(f.type!=='text')throw Error('Этот тип поля пока нельзя заполнять CSV.');if(value.length>3000)throw Error('Текст поля длиннее3000символов.');t.customValues[f.id]=value;}
  }catch(e){issue(number,column,normalizeError(e));}}
  tasks.push(t);previousNames.set(t.title,index);
 }
 const dependencies:CsvImportPlan['dependencies']=[],edgeKeys=new Map<string,string>();
 const edge=(task:number,predecessor:number,type:'FS'|'SS'|'FF'|'SF',column:number)=>{if(task===predecessor){issue(task+2,column,'Задача не может зависеть от себя.');return;}const key=task+':'+predecessor;if(edgeKeys.has(key)){if(edgeKeys.get(key)!==type)issue(task+2,column,'Для одной зависимости указаны разные типы.');return;}edgeKeys.set(key,type);dependencies.push({task,predecessor,type});};
 const names=new Map<string,number>();
 for(const [index,t] of tasks.entries()){
  const row=document.rows[index],json=get(row,'dependencyIds').trim(),text=get(row,'dependencies').trim();
  if(json)try{const values=JSON.parse(json);if(!Array.isArray(values)||values.length>1000)throw Error('Некорректный список зависимостей.');for(const v of values){if(!v||typeof v.task!=='string'||!['FS','SS','FF','SF'].includes(v.type)||Object.keys(v).some(k=>!['task','type'].includes(k)))throw Error('Некорректная зависимость.');const predecessor=sourceIds.get(v.task);if(predecessor===undefined)throw Error('Зависимость ссылается на задачу вне файла.');edge(index,predecessor,v.type,selected.get('dependencyIds')!);}}catch(e){issue(t.row,selected.get('dependencyIds')!,normalizeError(e));}
  else if(text){const parts=names.has(text)||sourceIds.has(text)?[text]:text.split(',').map(s=>s.trim());for(const part of parts){const p=names.get(part)??sourceIds.get(part);if(p===undefined||p>=index)issue(t.row,selected.get('dependencies')!,'Блокирующая задача «'+part+'» должна находиться выше в файле.');else edge(index,p,'FS',selected.get('dependencies')!);}}
  names.set(t.title,index);
 }
 const indegree=new Map(tasks.map((_,i)=>[i,0])),children=new Map<number,number[]>();for(const e of dependencies){indegree.set(e.task,indegree.get(e.task)!+1);children.set(e.predecessor,[...(children.get(e.predecessor)||[]),e.task]);}
 const queue=[...indegree].filter(([,n])=>!n).map(([i])=>i);let visited=0;while(queue.length){const i=queue.pop()!;visited++;for(const next of children.get(i)||[]){indegree.set(next,indegree.get(next)!-1);if(!indegree.get(next))queue.push(next);}}if(visited!==tasks.length)issue(1,null,'В файле замкнутый цикл зависимостей.');if(dependencies.length>100000)issue(1,null,'В файле больше100 000зависимостей.');
 if(tasks.some(t=>t.actualMilliseconds!==undefined)&&!input.aggregateTime)issue(1,null,'Выберите сотрудника и дату для суммарного фактического времени. CSV задач не содержит исходных сотрудников и дат журнала.');
 if(input.aggregateTime&&!context.members.some(m=>m.id===input.aggregateTime!.member))issue(1,null,'Выбранный сотрудник фактического времени больше не существует.');
 if(tasks.some(t=>t.estimate!==undefined||t.actualMilliseconds!==undefined)){
  if(context.timeAvailable===false)issue(1,null,'Сначала подключите модуль учёта времени.');
  for(const f of standardTimeFields(author)){const existing=all.get(f.id);if(existing&&(!validTimeField(existing)||existing.timeKind!==f.timeKind))issue(1,null,'Стандартное поле времени повреждено.');
   if(!existing)fields.push(f);else if(!context.projectFields.some(p=>p.id===f.id))attachments.push(f.id);
  }
 }
 if(context.projectFields.length+fields.length+new Set(attachments).size>150)issue(1,null,'В проекте может быть до150 полей. Уберите лишние колонки.');
 const result={tasks,fields,attachments:[...new Set(attachments)],dependencies,issues};return {...result,hash:csvImportSignature({input,context:{...context,members:context.members.slice().sort((a,b)=>a.id.localeCompare(b.id)),fields:context.fields.slice().sort((a,b)=>a.id.localeCompare(b.id)),projectFields:context.projectFields.slice().sort((a,b)=>a.id.localeCompare(b.id))},result},author)};
}
