import {authFailure} from '@/lib/auth';
import {database,WorkError} from '@/lib/database';
import {bearerToken,verifyAccessToken} from '@/lib/access-tokens';
import {formRequestBody} from '@/lib/form-request-body';
import {acceptAutomationWebhook} from '@/lib/automation-webhooks';
export const dynamic='force-dynamic';
export async function POST(request:Request,{params}:{params:Promise<{trigger:string}>}){try{
 const token=bearerToken(request);await database().transaction(q=>verifyAccessToken(q,token));
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))throw new WorkError('Нужен формат application/json.',415);
 const {trigger}=await params,body=await formRequestBody(request,256*1024);
 return Response.json(await acceptAutomationWebhook(trigger,body,token,request.headers.get('idempotency-key')||undefined),{headers:{'Cache-Control':'private, no-store'}});
}catch(e){return authFailure(e);}}
