import {z} from 'zod';
import {database,member,sameOrigin,failure,WorkError} from '@/lib/work-server';
import {formRequestBody} from '@/lib/form-request-body';
import {listCommentDrafts,readCommentDraft,saveCommentDraft} from '@/lib/comment-draft-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
function failed(e:unknown){
 const response=e instanceof z.ZodError?Response.json({error:'Проверьте параметры черновика.'},{status:400}):failure(e);
 for(const [name,value] of Object.entries(headers))response.headers.set(name,value);
 return response;
}
export async function GET(request:Request){try{
 const u=await member(),url=new URL(request.url),expected=url.searchParams.get('userId');
 if(expected!==u.userId)throw new WorkError('Учётная запись изменилась. Обновите страницу.',409);
 const taskId=url.searchParams.get('taskId');
 if(taskId)return Response.json({draft:await database().transaction(q=>readCommentDraft(q,u.userId,taskId))},{headers});
 return Response.json({drafts:await database().transaction(q=>listCommentDrafts(q,u.userId))},{headers});
}catch(e){return failed(e);}}
export async function PUT(request:Request){try{
 sameOrigin(request);const u=await member();
 const body=await formRequestBody(request,6500000);
 const draft=await database().transaction(q=>saveCommentDraft(q,u.userId,body));
 return Response.json({draft},{headers});
}catch(e){return failed(e);}}
