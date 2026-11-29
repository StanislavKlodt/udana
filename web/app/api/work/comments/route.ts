import {z} from 'zod';
import {member,database,failure,WorkError} from '@/lib/work-server';
import {cleanRichText} from '@/lib/rich-text';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export async function GET(request:Request){try{
 await member();
 const url=new URL(request.url);
 const id=z.string().min(1).max(200).parse(url.searchParams.get('id'));
 const before=url.searchParams.has('before')?z.coerce.number().int().positive().parse(url.searchParams.get('before')):2147483647;
 const db=database();
 const comment=await db.prepare('SELECT c.id,c.task_id,c.author,COALESCE(s.version,1) AS version,COALESCE(s.deleted,0) AS deleted FROM comments c LEFT JOIN comment_states s ON s.comment_id=c.id JOIN tasks t ON t.id=c.task_id WHERE c.id=?').bind(id).first();
 if(!comment)throw new WorkError('Комментарий не найден.',404);
 const rows=await db.prepare('SELECT version,action,body,html,editor,created FROM comment_revisions WHERE comment_id=? AND version<? ORDER BY version DESC LIMIT 51').bind(id,before).all<{version:number;action:string;body:string;html:string;editor:string;created:string}>();
 const revisions=rows.results.slice(0,50).map(r=>({...r,html:cleanRichText(r.html)}));
 return Response.json({comment,revisions,nextBefore:rows.results.length>50?revisions.at(-1)?.version:null},{headers});
}catch(e){if(e instanceof z.ZodError)return Response.json({error:'Проверьте ссылку на комментарий.'},{status:400,headers});return failure(e);}}
