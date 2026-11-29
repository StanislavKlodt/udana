import {z} from 'zod';
import {authFailure} from '@/lib/auth';
import {member,sameOrigin,database} from '@/lib/work-server';
import {appOrigin} from '@/lib/database';
import {formRequestBody} from '@/lib/form-request-body';
import {registerAutomationWebhook,readAutomationWebhook} from '@/lib/automation-webhooks';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){try{const actor=await member(),trigger=new URL(request.url).searchParams.get('trigger')||'';
 const result=await database().transaction(q=>readAutomationWebhook(q,trigger,actor.userId));return Response.json({...result,url:appOrigin(request)+'/api/rule-triggers/'+trigger+'/run'},{headers});
}catch(e){return authFailure(e);}}
export async function POST(request:Request){try{sameOrigin(request);const actor=await member(),p=z.record(z.unknown()).parse(await formRequestBody(request,2000));
 const result=await database().transaction(q=>registerAutomationWebhook(q,p,actor.userId));return Response.json({...result,url:appOrigin(request)+'/api/rule-triggers/'+result.triggerId+'/run'},{headers});
}catch(e){return authFailure(e);}}
