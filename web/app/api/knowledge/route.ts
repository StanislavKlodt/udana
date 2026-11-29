import {z} from 'zod';
import {database,member,failure,sameOrigin,WorkError} from '@/lib/work-server';
import {knowledgeAccessSql,knowledgeCommand} from '@/lib/knowledge-server';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
 const u=await member(),url=new URL(request.url),pageId=url.searchParams.get('id'),db=database();
 if(pageId){
  const result=await db.transaction(async q=>{
   const page=(await q(`SELECT p.*,EXISTS(SELECT 1 FROM work.knowledge_stars s WHERE s.page_id=p.id AND s.member_id=$1) AS starred FROM work.knowledge_pages p WHERE p.id=$2 AND ${knowledgeAccessSql} FOR SHARE OF p`,[u.userId,pageId])).rows[0];
   if(!page)throw new WorkError('Страница не найдена или недоступна.',404);
   if(url.searchParams.get('history')==='1'){
    const rawBefore=url.searchParams.get('before'),before=rawBefore===null?2147483647:Number(rawBefore);
    if(!Number.isInteger(before)||before<1||before>2147483647)throw new WorkError('Неверный номер версии.');
    const rows=(await q('SELECT version,title,html,editor,created FROM work.knowledge_revisions WHERE page_id=$1 AND version<$2 ORDER BY version DESC LIMIT 101',[pageId,before])).rows;
    return {revisions:rows.slice(0,100),nextBefore:rows.length>100?rows[99].version:null};
   }
   return {page,files:(await q('SELECT id,page_id,author,name,url,size,created FROM work.knowledge_files WHERE page_id=$1 AND deleted=0 ORDER BY created',[pageId])).rows,comments:(await q('SELECT * FROM work.knowledge_comments WHERE page_id=$1 AND deleted=0 ORDER BY created',[pageId])).rows};
  });
  return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }
 if(url.searchParams.has('q')){
  const term=(url.searchParams.get('q')||'').slice(0,1000).replace(/[\\%_]/g,'\\$&');
  const pages=await db.transaction(async q=>(await q(`SELECT p.id,p.title,p.author,p.updated FROM work.knowledge_pages p WHERE p.deleted=$3 AND ${knowledgeAccessSql} AND (p.title ILIKE $2 ESCAPE '\\' OR p.body ILIKE $2 ESCAPE '\\') ORDER BY p.updated DESC LIMIT 500`,[u.userId,'%'+term+'%',url.searchParams.get('deleted')==='1'?1:0])).rows);
  return Response.json({pages},{headers:{'Cache-Control':'private, no-store'}});
 }
 const result=await db.transaction(async q=>({pages:(await q(`SELECT p.id,p.title,p.author,p.editor,p.access,p.participants,p.projects,p.folder_id,p.version,p.deleted,p.created,p.updated,EXISTS(SELECT 1 FROM work.knowledge_stars s WHERE s.page_id=p.id AND s.member_id=$1) AS starred FROM work.knowledge_pages p WHERE ${knowledgeAccessSql} ORDER BY p.updated DESC`,[u.userId])).rows,folders:(await q('SELECT * FROM work.knowledge_folders ORDER BY name',[])).rows,files:(await q(`SELECT f.id,f.page_id,f.author,f.name,f.url,f.size,f.created,p.title AS page_title FROM work.knowledge_files f JOIN work.knowledge_pages p ON p.id=f.page_id WHERE f.deleted=0 AND p.deleted=0 AND ${knowledgeAccessSql} ORDER BY f.created DESC`,[u.userId])).rows}));
 return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return failure(e);}}
export async function POST(request:Request){try{
 sameOrigin(request);const u=await member(),raw=await request.text();if(raw.length>130000)throw new WorkError('Слишком большая страница.',413);
 const v=z.object({action:z.string(),payload:z.unknown()}).parse(JSON.parse(raw));return Response.json(await knowledgeCommand(v.action,v.payload,u.userId));
 }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)return Response.json({error:'Проверьте заполненные поля.'},{status:400});return failure(e);}}
