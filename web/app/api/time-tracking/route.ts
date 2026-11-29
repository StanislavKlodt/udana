import {z} from 'zod';
import {member,sameOrigin,failure} from '@/lib/work-server';
import {timeTrackingCommand,timeTrackingRead} from '@/lib/time-tracking-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
function error(e:unknown){if(e instanceof z.ZodError||e instanceof SyntaxError)return Response.json({error:'Проверьте параметры учёта времени.'},{status:400,headers});return failure(e);}
export async function GET(request:Request){try{
 const user=await member(),params=new URL(request.url).searchParams;
 return Response.json({...await timeTrackingRead(params.get('task'),user.userId,params.get('after'),params.has('limit')?Number(params.get('limit')):50),accountId:user.userId},{headers});
}catch(e){return error(e);}}
export async function POST(request:Request){try{
 sameOrigin(request);const user=await member(),expected=request.headers.get('x-work-account');if(expected&&expected!==user.userId)return Response.json({error:'Вход в аккаунт изменился. Откройте Udana заново.',code:'account_changed'},{status:409,headers});
 const result=await timeTrackingCommand(await request.json(),user.userId,user.role);
 return Response.json({...result,now:new Date().toISOString(),accountId:user.userId},{headers});
}catch(e){return error(e);}}
