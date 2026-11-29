import {requireAccount,authFailure} from '@/lib/auth';
import {database,WorkError} from '@/lib/database';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
 await requireAccount();const id=new URL(request.url).searchParams.get('task');
 if(!id||!/^asana-\d+$/.test(id))throw new WorkError('Задача не найдена.',404);
 const db=database();const source=await db.prepare('SELECT payload FROM asana_sources WHERE object_id=? AND kind=?').bind(id,'task').first<{payload:string}>();
 const files=await db.prepare('SELECT id,name,url,host,storage_key,size FROM asana_attachments WHERE parent_id=?').bind(id).all();
 const events=await db.prepare('SELECT * FROM events WHERE task_id=? ORDER BY created').bind(id).all();
 return Response.json({source:source?JSON.parse(source.payload):null,attachments:files.results,events:events.results},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return authFailure(e);}}
