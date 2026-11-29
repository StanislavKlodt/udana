import {z} from 'zod';
import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import type {KnowledgePage} from './knowledge-types';
import {cleanRichText,richTextPlain} from './rich-text';
const id=z.string().min(1).max(200), title=z.string().trim().min(1).max(300);
export const knowledgeAccessSql="(p.author=$1 OR p.access='team' OR (p.access='selected' AND $1=ANY(p.participants)))";
export function canReadPage(p:Pick<KnowledgePage,'author'|'access'|'participants'>,user:string){return p.author===user||p.access==='team'||p.access==='selected'&&p.participants.includes(user);}
export async function lockedPage(q:Query,pageId:string,user:string,allowDeleted=false){
 const p=(await q('SELECT * FROM work.knowledge_pages WHERE id=$1 FOR UPDATE',[pageId])).rows[0] as unknown as KnowledgePage|undefined;
 if(!p||!canReadPage(p,user)||p.deleted&&!allowDeleted)throw new WorkError('Страница не найдена или недоступна.',404);
 return p;
}
function expectedVersion(p:KnowledgePage,version:number){if(p.version!==version)throw new WorkError('Страница изменена коллегой. Сохраните свой текст и загрузите актуальную версию.',409);}
async function references(q:Query,v:{projects:string[];participants:string[];folder_id:string|null}){
 const projects=(await q('SELECT id FROM work.projects WHERE id=ANY($1::text[])',[v.projects])).rows;
 const members=(await q('SELECT id FROM work.members WHERE id=ANY($1::text[])',[v.participants])).rows;
 if(projects.length!==v.projects.length||members.length!==v.participants.length)throw new WorkError('Проект или участник не найден.');
 if(v.folder_id&&!(await q('SELECT id FROM work.knowledge_folders WHERE id=$1',[v.folder_id])).rows.length)throw new WorkError('Папка не найдена.');
}
const pageFields=z.object({title,html:z.string().max(100000).default(''),access:z.enum(['team','private','selected']).default('team'),participants:z.array(id).max(100).default([]),projects:z.array(id).max(100).default([]),folder_id:id.nullable().default(null)});
const fields=pageFields.transform(v=>({...v,participants:[...new Set(v.participants)],projects:[...new Set(v.projects)]}));
async function revision(q:Query,p:KnowledgePage,user:string,now:string){await q('INSERT INTO work.knowledge_revisions(page_id,version,title,html,editor,created) VALUES($1,$2,$3,$4,$5,$6)',[p.id,p.version,p.title,p.html||'',user,now]);}
export async function knowledgeCommand(action:string,payload:unknown,user:string){
 const now=new Date().toISOString(),db=database();
 if(action==='page.create'){
  const v=fields.parse(payload),html=cleanRichText(v.html),pageId=crypto.randomUUID();
  return db.transaction(async q=>{await references(q,v);await q('INSERT INTO work.knowledge_pages(id,title,html,body,author,editor,access,participants,projects,folder_id,created,updated) VALUES($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$10)',[pageId,v.title,html,richTextPlain(html),user,v.access,v.participants,v.projects,v.folder_id,now]);await revision(q,{id:pageId,title:v.title,html,version:1} as KnowledgePage,user,now);return {id:pageId};});
 }
 if(action==='page.update'){
  const v=z.object({id,version:z.number().int().positive(),...pageFields.shape}).parse(payload);
  const normalized={...v,participants:[...new Set(v.participants)],projects:[...new Set(v.projects)]},html=cleanRichText(v.html);
  return db.transaction(async q=>{const p=await lockedPage(q,v.id,user);expectedVersion(p,v.version);if(p.author!==user&&(p.access!==v.access||JSON.stringify(p.participants)!==JSON.stringify(normalized.participants)))throw new WorkError('Доступ меняет только автор страницы.',403);await references(q,normalized);const version=p.version+1;await q('UPDATE work.knowledge_pages SET title=$1,html=$2,body=$3,editor=$4,access=$5,participants=$6,projects=$7,folder_id=$8,version=$9,updated=$10 WHERE id=$11',[v.title,html,richTextPlain(html),user,v.access,normalized.participants,normalized.projects,v.folder_id,version,now,v.id]);await revision(q,{...p,title:v.title,html,version},user,now);return {version};});
 }
 if(action==='page.delete'||action==='page.restore'){
  const v=z.object({id,version:z.number().int().positive()}).parse(payload);
  return db.transaction(async q=>{const p=await lockedPage(q,v.id,user,true);if(p.author!==user)throw new WorkError('Удаляет и восстанавливает страницу её автор.',403);expectedVersion(p,v.version);const version=p.version+1;await q('UPDATE work.knowledge_pages SET deleted=$1,version=$2,editor=$3,updated=$4 WHERE id=$5',[action==='page.delete'?1:0,version,user,now,v.id]);await revision(q,{...p,version},user,now);return {version};});
 }
 if(action==='page.star'){
  const v=z.object({id,starred:z.boolean()}).parse(payload);
  return db.transaction(async q=>{await lockedPage(q,v.id,user);if(v.starred)await q('INSERT INTO work.knowledge_stars(page_id,member_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[v.id,user]);else await q('DELETE FROM work.knowledge_stars WHERE page_id=$1 AND member_id=$2',[v.id,user]);return {ok:true};});
 }
 if(action==='folder.create'){
  const v=z.object({name:title}).parse(payload),folderId=crypto.randomUUID();await db.transaction(q=>q('INSERT INTO work.knowledge_folders(id,name,author,created) VALUES($1,$2,$3,$4)',[folderId,v.name,user,now]));return {id:folderId};
 }
 if(action==='folder.rename'){
  const v=z.object({id,name:title}).parse(payload);await db.transaction(async q=>{const r=await q('UPDATE work.knowledge_folders SET name=$1 WHERE id=$2 AND author=$3',[v.name,v.id,user]);if(!r.rowCount)throw new WorkError('Папку переименовывает её автор.',403);});return {ok:true};
 }
 if(action==='comment.create'){
  const v=z.object({page_id:id,body:z.string().trim().min(1).max(10000)}).parse(payload),commentId=crypto.randomUUID();return db.transaction(async q=>{await lockedPage(q,v.page_id,user);await q('INSERT INTO work.knowledge_comments(id,page_id,author,body,created,updated) VALUES($1,$2,$3,$4,$5,$5)',[commentId,v.page_id,user,v.body,now]);return {id:commentId};});
 }
 if(action==='comment.update'||action==='comment.delete'){
  const v=z.object({id,version:z.number().int().positive(),body:z.string().trim().min(1).max(10000).optional()}).parse(payload);
  if(action==='comment.update'&&!v.body)throw new WorkError('Введите комментарий.');
  return db.transaction(async q=>{const c=(await q('SELECT * FROM work.knowledge_comments WHERE id=$1 FOR UPDATE',[v.id])).rows[0];if(!c||c.author!==user||c.deleted)throw new WorkError('Комментарий не найден.',404);await lockedPage(q,String(c.page_id),user);if(c.version!==v.version)throw new WorkError('Комментарий уже изменён.',409);await q('UPDATE work.knowledge_comments SET body=$1,deleted=$2,version=version+1,updated=$3 WHERE id=$4',[v.body||c.body,action==='comment.delete'?1:0,now,v.id]);return {ok:true};});
 }
 if(action==='file.remove'){
  const v=z.object({id}).parse(payload);return db.transaction(async q=>{const f=(await q('SELECT page_id,author FROM work.knowledge_files WHERE id=$1',[v.id])).rows[0];if(!f)throw new WorkError('Файл не найден.',404);const p=await lockedPage(q,String(f.page_id),user);if(p.author!==user&&f.author!==user)throw new WorkError('Вложение удаляет автор файла или страницы.',403);await q('UPDATE work.knowledge_files SET deleted=1 WHERE id=$1',[v.id]);return {ok:true};});
 }
 throw new WorkError('Неизвестное действие.');
}
