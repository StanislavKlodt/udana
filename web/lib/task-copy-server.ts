import {configureSchedule,emptySchedule} from './task-schedule';
import type {Query} from './postgres-adapter';
import type {Task} from './work-types';
import type {CopyOptions} from './task-copy-options';
import {readTaskMetadata,writeTaskMetadata,type TaskMetadata} from './task-metadata-server';
import {WorkError,recordActivity} from './work-server';
import {readCopiedEstimates,copiedTimeValues,insertCopiedEstimate} from './time-copy';
export async function copyTaskTree(q:Query,sourceId:string,targetId:string,author:string,options:CopyOptions,root?:{title?:string;due?:string;meta?:TaskMetadata;recurring?:boolean}){
 // Field definitions precede graph locks, including recursive copies and repeats.
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 // The hierarchy lock is taken before row locks by every hierarchy-changing command.
 await q('SELECT pg_advisory_xact_lock(73526503)',[]);
 await q('SELECT pg_advisory_xact_lock(73526502)',[]);
 const found=(await q(options.subtasks?'WITH RECURSIVE tree AS (SELECT * FROM work.tasks WHERE id=$1 AND deleted=0 UNION SELECT t.* FROM work.tasks t JOIN tree p ON t.parent_id=p.id WHERE t.deleted=0) SELECT id FROM tree LIMIT 1001':'SELECT id FROM work.tasks WHERE id=$1 AND deleted=0',[sourceId])).rows.map(r=>String(r.id));
 if(!found.length)throw new WorkError('Задача не найдена.',404);
 if(found.length>1000)throw new WorkError('В одной операции можно скопировать до 1000 задач.');
 const rows=(await q('SELECT * FROM work.tasks WHERE id=ANY($1::text[]) AND deleted=0 ORDER BY id FOR UPDATE',[found])).rows as unknown as Task[],source=rows.find(t=>t.id===sourceId);
 if(!source)throw new WorkError('Задача не найдена.',404);
 const ordered:Task[]=[source],visited=new Set([sourceId]);
 for(let i=0;i<ordered.length;i++)for(const t of rows)if(t.parent_id===ordered[i].id&&!visited.has(t.id)){ordered.push(t);visited.add(t.id);}
 if(visited.size!==rows.length)throw new WorkError('В структуре подзадач обнаружена замкнутая связь.');
 const mapping=new Map(ordered.map(t=>[t.id,t.id===sourceId?targetId:crypto.randomUUID()])),metadata=await readTaskMetadata(q,ordered),now=new Date().toISOString();
 const estimates=await readCopiedEstimates(q,found);
 const links=(await q('SELECT * FROM work.task_projects WHERE task_id=ANY($1::text[])',[found])).rows;
 const files=options.attachments?(await q('SELECT * FROM work.task_files WHERE task_id=ANY($1::text[]) AND deleted=0',[found])).rows:[];
 const imported=options.attachments?(await q('SELECT * FROM work.asana_attachments WHERE parent_id=ANY($1::text[])',[found])).rows:[];
 if(files.length){await q('SELECT pg_advisory_xact_lock(73526504)',[]);const total=Number((await q('SELECT COALESCE(SUM(size),0) AS n FROM work.task_files',[])).rows[0].n),extra=files.reduce((n,f)=>n+Number(f.size||0),0);if(total+extra>100*1024*1024)throw new WorkError('Для копии вложений недостаточно места. Снимите выбор «Вложения».');}
 for(const t of ordered){
  const nextId=mapping.get(t.id)!,isRoot=t.id===sourceId,meta:TaskMetadata={...metadata.get(t.id),...(isRoot?root?.meta:{})};
  meta.customValues=copiedTimeValues(meta.customValues,estimates!==null);
  delete meta.repeatNextId;delete meta.repeatOccurrence;
  delete meta.mergedInto;delete meta.mergedFrom;
  if(!root?.recurring){meta.repeat='none';delete meta.repeatRule;}
  if(root?.recurring&&isRoot)meta.repeatOccurrence=(root.meta?.repeatOccurrence||1)+1;
  if(!options.description)meta.descriptionHtml=null;
  if(!options.collaborators)meta.collaborators=[];
  if(!options.dates)Object.assign(meta,emptySchedule);
  if(isRoot&&root?.due&&meta.start&&t.due){const shift=Date.parse(root.due)-Date.parse(t.due);meta.start=new Date(Date.parse(meta.start)+shift).toISOString().slice(0,10);}
  const nextDue=isRoot&&root?.due?root.due:options.dates?t.due:null;
  if(isRoot&&root?.recurring)configureSchedule(meta,nextDue,{due:nextDue,start:meta.start},true);
  const title=isRoot?(root?.title??('Дубликат задачи «'+t.title+'»').slice(0,300)):t.title;
  await q('INSERT INTO work.tasks(id,title,description,assignee,due,priority,tags,parent_id,author,created,updated) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)',[nextId,title,options.description?t.description:'',options.assignee?t.assignee:null,nextDue,t.priority,options.tags?t.tags:'',isRoot?(options.parent?t.parent_id:null):mapping.get(t.parent_id!),author,now]);
  if(estimates)await insertCopiedEstimate(q,nextId,estimates.get(t.id));
  await writeTaskMetadata(q,nextId,meta);
  if(options.projects)for(const l of links.filter(l=>l.task_id===t.id))await q('INSERT INTO work.task_projects(task_id,project_id,section_id) VALUES($1,$2,$3)',[nextId,l.project_id,l.section_id]);
  await recordActivity(q,nextId,author,root?.recurring&&isRoot?'Создана следующая повторяющаяся задача':'Создана копия задачи');
 }
 for(const f of files)await q('INSERT INTO work.task_files(id,task_id,author,name,data,url,size,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[crypto.randomUUID(),mapping.get(String(f.task_id)),author,f.name,f.data,f.url,f.size,now]);
 // Retain imported attachment references, including unavailable links, without claiming to copy inaccessible bytes.
 for(const f of imported)await q('INSERT INTO work.asana_attachments(id,parent_id,name,url,host,created,storage_key,content_type,size) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[crypto.randomUUID(),mapping.get(String(f.parent_id)),f.name,f.url,f.host,f.created,f.storage_key,f.content_type,f.size]);
 if(options.dependencies){const edges=(await q('SELECT d.* FROM work.task_dependencies d JOIN work.tasks t ON t.id=d.depends_on AND t.deleted=0 WHERE d.task_id=ANY($1::text[])',[found])).rows;for(const d of edges)await q('INSERT INTO work.task_dependencies(task_id,depends_on,type) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[mapping.get(String(d.task_id)),mapping.get(String(d.depends_on))||d.depends_on,d.type||'FS']);}
 return {id:targetId,copied:ordered.length};
}
