import {workCsvText} from './csv-document';
import {csvDate,csvMember,csvNumber} from './csv-import-values';
import {csvImportSignature,csvImportUuid} from './csv-import-plan';
import {timeCsvInputSchema,parseTimeCsv,inferTimeCsvMapping} from './time-csv-schema';
import {maxTrackedMinutes,parseTrackedMinutes} from './time-tracking';
import type {CsvIssue} from './csv-import-schema';
import type {Member} from './work-types';
export type JournalCsvEntry={id:string;task:string;member:string;project:string|null;day:string;milliseconds:number;description:string;source:'manual'|'stopwatch';deleted:boolean;version:number;createdBy:string};
export type JournalCsvAggregate=JournalCsvEntry&{importId:string;originalAuthor:string};
export type TimeCsvContext={members:Member[];tasks:{id:string;title:string}[];taskMap:Record<string,string>;existing:JournalCsvEntry[];reservedIds?:string[];markers:Record<string,{fingerprint:string;id:string}>;aggregates:JournalCsvAggregate[];fieldVersion:number;fieldSignature:string};
export type TimeCsvRow={row:number;id:string;key:string;fingerprint:string;sourceId:string;task:string;member:string;project:string|null;day:string;milliseconds:number;description:string;source:'manual'|'stopwatch';status:'add'|'existing'|'skip'|'error'};
export type TimeCsvPlan={rows:TimeCsvRow[];remove:JournalCsvAggregate[];issues:CsvIssue[];hash:string};
export const timeCsvKey=(namespace:string,sourceId:string,task:string)=>'time-csv-source:'+csvImportSignature({namespace,sourceId,task},'journal');
export function buildTimeCsvPlan(raw:unknown,context:TimeCsvContext,author:string,role:string):TimeCsvPlan{
 const input=timeCsvInputSchema.parse(raw),doc=parseTimeCsv(input.csv,input.separator),work=doc.headers.includes('Work Time CSV'),selected=new Map<string,number>(),issues:CsvIssue[]=[],rows:TimeCsvRow[]=[],remove:JournalCsvAggregate[]=[];
 const issue=(row:number,column:number|null,message:string,level:CsvIssue['level']='error')=>issues.push({row,column,message,level});
 for(const m of input.mapping)if(m.target!=='ignore'){if(m.column>=doc.headers.length)issue(1,m.column,'Колонка отсутствует.');if(selected.has(m.target))issue(1,m.column,'Тип выбран для нескольких колонок.');selected.set(m.target,m.column);}
 for(const target of ['member','day'])if(!selected.has(target))issue(1,null,'Выберите колонку: '+(target==='member'?'сотрудник':'дата'));
 if(!selected.has('taskId')&&!selected.has('taskName'))issue(1,null,'Выберите колонку задачи.');if(!selected.has('duration')&&!selected.has('milliseconds'))issue(1,null,'Выберите колонку длительности.');
 const get=(row:string[],key:string)=>workCsvText(row[selected.get(key)??-1]||'',work),fileId=csvImportSignature({csv:input.csv},'journal-file'),seen=new Map<string,string>(),existing=new Map(context.existing.map(e=>[e.id,e])),reserved=new Set(context.reservedIds),tasks=new Map(context.tasks.map(t=>[t.id,t])),names=new Map<string,string[]>();for(const t of context.tasks){const list=names.get(t.title)||[];list.push(t.id);names.set(t.title,list);}
 for(const [i,cells] of doc.rows.entries()){
  const row=i+2,start=issues.length,sourceId=get(cells,'entryId').trim()||'file-'+fileId+':'+i,t:TimeCsvRow={row,id:'',key:'',fingerprint:'',sourceId,task:'',member:'',project:null,day:'',milliseconds:0,description:get(cells,'description'),source:'manual',status:'add'};
  const rawTask=get(cells,'taskId').trim()||get(cells,'taskName').trim(),rawMember=get(cells,'member').trim(),rawProject=get(cells,'project').trim();
  const task=Object.hasOwn(input.tasks,rawTask)?input.tasks[rawTask]:context.taskMap[rawTask]||tasks.get(rawTask)?.id||(names.get(rawTask)?.length===1?names.get(rawTask)![0]:undefined);
  const member=rawMember?csvMember(rawMember,context.members,input.members):undefined;
  if(task===null||member===null){t.status='skip';issue(row,null,'Строка явно пропущена при сопоставлении.','warning');rows.push(t);continue;}
  if(!task||!tasks.has(task))issue(row,selected.get('taskId')??selected.get('taskName')??null,'Задача «'+rawTask+'» не найдена однозначно в этом проекте.');else t.task=task;
  if(!member||!context.members.some(m=>m.id===member))issue(row,selected.get('member')??null,'Сотрудник «'+rawMember+'» не найден. Выберите соответствие.');else t.member=member;
  const project=Object.hasOwn(input.projects,rawProject)?input.projects[rawProject]:rawProject?rawProject: null;
  if(project!==null&&project!==input.project)issue(row,selected.get('project')??null,'Проект «'+rawProject+'» нужно сопоставить этому проекту или оставить запись без проекта.');else t.project=project;
  try{t.day=csvDate(get(cells,'day'),input.dateOrder);}catch{issue(row,selected.get('day')??null,'Укажите настоящую дату записи.');}
  try{const exact=get(cells,'milliseconds').trim(),duration=get(cells,'duration').trim();if(!exact&&!duration)throw Error('Пустая длительность.');const ms=exact?csvNumber(exact):parseTrackedMinutes(duration)*60000;if(!Number.isSafeInteger(ms)||ms<0||ms>maxTrackedMinutes*60000)throw Error('Некорректная длительность.');if(exact&&duration&&parseTrackedMinutes(duration)!==Math.floor(ms/60000))throw Error('Длительности в колонках противоречат друг другу.');t.milliseconds=ms;}catch(e){issue(row,selected.get('milliseconds')??selected.get('duration')??null,e instanceof Error?e.message:'Проверьте длительность.');}
  const source=get(cells,'source').trim();if(source&&!['manual','stopwatch'].includes(source))issue(row,selected.get('source')??null,'Источник: manual или stopwatch.');else t.source=source==='stopwatch'?'stopwatch':'manual';
  if(t.description.length>3000)issue(row,selected.get('description')??null,'Описание длиннее3000 символов.');if(sourceId.length>1000)issue(row,selected.get('entryId')??null,'Слишком длинный ID записи.');
  t.key=timeCsvKey(input.namespace,sourceId,t.task);t.id=csvImportUuid(t.key);const values={task:t.task,member:t.member,project:t.project,day:t.day,milliseconds:t.milliseconds,description:t.description,source:t.source};t.fingerprint=csvImportSignature(values,'journal-entry');
  const marker=context.markers[t.key],native=existing.get(sourceId);
  if(marker){if(marker.fingerprint!==t.fingerprint)issue(row,null,'Эта исходная запись уже импортирована с другими значениями. История не перезаписывается.');else {t.status='existing';t.id=marker.id;const current=existing.get(marker.id);if(!current||current.deleted)issue(row,null,'Ранее импортированная запись удалена. Повтор не восстанавливает её.','warning');else if(current.member!==t.member||current.project!==t.project||current.day!==t.day||current.milliseconds!==t.milliseconds||current.description!==t.description||current.source!==t.source)issue(row,null,'Ранее импортированная запись изменена вручную. Сохранены текущие значения.','warning');}}
  else if(native?.task===t.task){const same=native.member===t.member&&native.project===t.project&&native.day===t.day&&native.milliseconds===t.milliseconds&&native.description===t.description&&native.source===t.source;if(!same)issue(row,null,'Запись с этим ID уже существует и отличается. Импорт её не изменяет.');else {t.status='existing';t.id=native.id;if(native.deleted)issue(row,null,'Исходная запись удалена. Повтор не восстанавливает её.','warning');}}
  else if(existing.has(t.id)||reserved.has(t.id))issue(row,null,'Идентификатор новой записи занят, в том числе секундомером.');
  if(seen.has(t.key)){if(seen.get(t.key)!==t.fingerprint)issue(row,null,'Один ID записи встречается с разными значениями.');else {t.status='skip';issue(row,null,'Повтор той же записи внутри файла пропущен.','warning');}}else seen.set(t.key,t.fingerprint);
  if(issues.slice(start).some(e=>e.level==='error'))t.status='error';rows.push(t);
 }
 if(!selected.has('entryId')||doc.rows.some(r=>!get(r,'entryId').trim()))issue(1,null,'У части строк нет ID. Повтор точно того же файла защищён от дублей; изменённый файл считается новым источником. Для последующих изменений сохраняйте исходные ID.','warning');
 const included=new Map<string,number>();for(const r of rows)if(['add','existing'].includes(r.status))included.set(r.task,(included.get(r.task)||0)+r.milliseconds);
 for(const a of context.aggregates)if(included.has(a.task)&&!a.deleted){
  if(!input.replaceAggregates){issue(1,null,'В задаче уже есть суммарное время из CSV. Включите замену суммы подробным журналом.');continue;}
  if(a.importId!==input.taskImportId){issue(1,null,'Для замены суммы выберите исходный импорт задач.');continue;}
  if(a.version!==1||a.createdBy!==a.originalAuthor||a.project!==null||a.source!=='manual'||a.description!=='Суммарное время из CSV задач'){issue(1,null,'Суммарная запись уже изменялась. Импорт не будет её удалять.');continue;}
  if(role!=='admin'&&a.createdBy!==author&&a.member!==author){issue(1,null,'Недостаточно прав для замены суммарной записи.');continue;}
  if(included.get(a.task)!==a.milliseconds){issue(1,null,'Подробный журнал не совпадает с суммой задачи. Для замены нужен полный журнал с той же длительностью.');continue;}remove.push(a);
 }
 const result={rows,remove,issues};return {...result,hash:csvImportSignature({input,context,result,role},author)};
}
export function normalizedTimeCsv(input:unknown){if(!input||typeof input!=='object'||Array.isArray(input))return timeCsvInputSchema.parse(input);const {mapping,...rest}=input as Record<string,unknown>;if(mapping!==undefined)return timeCsvInputSchema.parse(input);const base=timeCsvInputSchema.omit({mapping:true}).parse(rest),doc=parseTimeCsv(base.csv,base.separator);return timeCsvInputSchema.parse({...base,mapping:inferTimeCsvMapping(doc.headers)});}
