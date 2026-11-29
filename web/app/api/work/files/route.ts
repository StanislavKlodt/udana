import {z} from 'zod';
import {database,member,failure,sameOrigin,WorkError,recordActivity} from '@/lib/work-server';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
 await member();const fid=new URL(request.url).searchParams.get('id');
 const file=await database().prepare('SELECT name,data FROM task_files WHERE id=? AND deleted=0').bind(fid).first<{name:string;data:string}>();
 if(!file?.data)throw new WorkError('Вложение не найдено.',404);
 return new Response(Buffer.from(file.data,'base64'),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'"}});
}catch(e){return failure(e);}}
export async function POST(request:Request){try{
 sameOrigin(request);const u=await member();if(Number(request.headers.get('content-length')||0)>2900000)throw new WorkError('Размер файла — не больше 2 МБ.',413);
 const raw=await request.text();if(raw.length>2900000)throw new WorkError('Размер файла — не больше 2 МБ.',413);
 const v=z.object({task_id:z.string().min(1).max(200),name:z.string().trim().min(1).max(200),data:z.string().max(2796204).regex(/^[A-Za-z0-9+/]*={0,2}$/).optional(),url:z.string().url().max(3000).refine(s=>new URL(s).protocol==='https:').optional()}).parse(JSON.parse(raw));
 if(!v.data&&!v.url)throw new WorkError('Выберите файл или укажите HTTPS-ссылку.');
 const db=database();
 const size=v.data?Buffer.from(v.data,'base64').length:0;if(size>2097152)throw new WorkError('Размер файла — не больше 2 МБ.',413);
 const fid=crypto.randomUUID();await db.transaction(async q=>{await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526504)',[]);if(!(await q('SELECT id FROM work.tasks WHERE id=$1 AND deleted=0',[v.task_id])).rows.length)throw new WorkError('Задача не найдена.');const total=Number((await q('SELECT COALESCE(SUM(size),0) AS n FROM work.task_files',[])).rows[0].n);if(total+size>100*1024*1024)throw new WorkError('Хранилище вложений заполнено. Используйте ссылку на файл.');await q('INSERT INTO work.task_files(id,task_id,author,name,data,url,size,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[fid,v.task_id,u.userId,v.name,v.data||null,v.url||null,size,new Date().toISOString()]);await recordActivity(q,v.task_id,u.userId,'Добавлено вложение');});return Response.json({id:fid});
}catch(e){if(e instanceof z.ZodError)return Response.json({error:'Проверьте файл и ссылку.'},{status:400});return failure(e);}}
