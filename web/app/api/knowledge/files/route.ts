import {z} from 'zod';
import {database,member,failure,WorkError} from '@/lib/work-server';
import {appOrigin} from '@/lib/database';
import {lockedPage,knowledgeAccessSql} from '@/lib/knowledge-server';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
 const u=await member(),id=new URL(request.url).searchParams.get('id');
 const f=await database().transaction(async q=>(await q(`SELECT f.name,f.data,f.url FROM work.knowledge_files f JOIN work.knowledge_pages p ON p.id=f.page_id WHERE f.id=$2 AND f.deleted=0 AND p.deleted=0 AND ${knowledgeAccessSql}`,[u.userId,id])).rows[0]);
 if(!f)throw new WorkError('Файл не найден или недоступен.',404);
 if(f.url)return Response.redirect(String(f.url),302);
 return new Response(Uint8Array.from(f.data as Buffer),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(String(f.name))}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}});
 }catch(e){return failure(e);}}
export async function POST(request:Request){try{
 if(request.headers.get('origin')!==appOrigin(request))throw new WorkError('Запрос отклонён.',403);
 const u=await member();if(Number(request.headers.get('content-length')||0)>11*1024*1024)throw new WorkError('Размер файла — не больше 10 МБ.',413);
 const form=await request.formData(),pageId=z.string().min(1).max(200).parse(form.get('page_id')),file=form.get('file'),url=form.get('url');
 let name:string,data:Buffer|null=null,link:string|null=null,size=0;
 if(file instanceof File){if(file.size>10*1024*1024)throw new WorkError('Размер файла — не больше 10 МБ.',413);name=z.string().trim().min(1).max(250).parse(file.name);data=Buffer.from(await file.arrayBuffer());size=data.length;}
 else {link=z.string().url().max(3000).refine(s=>new URL(s).protocol==='https:').parse(url);name=z.string().trim().min(1).max(250).parse(form.get('name'));}
 const id=crypto.randomUUID();await database().transaction(async q=>{await q('SELECT pg_advisory_xact_lock(73526505)',[]);await lockedPage(q,pageId,u.userId);const total=Number((await q('SELECT COALESCE(SUM(size),0) AS n FROM work.knowledge_files',[])).rows[0].n);if(total+size>200*1024*1024)throw new WorkError('Хранилище базы знаний заполнено. Используйте ссылку на файл.');await q('INSERT INTO work.knowledge_files(id,page_id,author,name,data,url,size,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,pageId,u.userId,name,data,link,size,new Date().toISOString()]);});
 return Response.json({id});
 }catch(e){if(e instanceof z.ZodError)return Response.json({error:'Выберите файл или укажите HTTPS-ссылку и название.'},{status:400});return failure(e);}}
