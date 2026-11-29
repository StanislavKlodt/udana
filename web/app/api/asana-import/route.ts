import {z} from 'zod';
import {requireAdmin,authFailure} from '@/lib/auth';
import {database,sameOrigin,WorkError} from '@/lib/database';
import {importOrder,importRows,type ImportKind} from '@/lib/asana-import';
export const dynamic='force-dynamic';
export async function GET(){try{
 await requireAdmin();const db=database();const counts:Record<string,number>={};
 for(const kind of importOrder){
  const clause=kind==='members'?'SELECT count(*) AS n FROM asana_member_map':kind==='task_projects'?"SELECT count(*) AS n FROM task_projects WHERE task_id LIKE 'asana-%'":kind==='portfolio_projects'?"SELECT count(*) AS n FROM portfolio_projects WHERE portfolio_id LIKE 'asana-%'":kind==='asana_sources'||kind==='asana_attachments'?`SELECT count(*) AS n FROM ${kind}`:`SELECT count(*) AS n FROM ${kind} WHERE id LIKE 'asana-%'`;
  counts[kind]=(await db.prepare(clause).first<{n:number}>())?.n||0;
 }
 return Response.json({counts},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return authFailure(e);}}
export async function POST(request:Request){try{
 sameOrigin(request);await requireAdmin();
 if(Number(request.headers.get('content-length')||0)>2000000)throw new WorkError('Слишком большая порция данных.',413);
 const text=await request.text();if(text.length>2000000)throw new WorkError('Слишком большая порция данных.',413);
 const body=z.object({kind:z.enum(importOrder as [ImportKind,...ImportKind[]]),rows:z.array(z.unknown()).min(1).max(20)}).parse(JSON.parse(text));
 return Response.json(await importRows(body.kind,body.rows));
 }catch(e){return authFailure(e);}}
