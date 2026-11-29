import {z} from 'zod';
import {member,sameOrigin,failure,WorkError} from '@/lib/work-server';
import {taskTimerCommand,taskTimersRead} from '@/lib/task-timer-server';
import {timerView} from '@/lib/task-timer';
export const dynamic='force-dynamic';
export async function GET(){try{const user=await member();return Response.json({...await taskTimersRead(),accountId:user.userId},{headers:{'Cache-Control':'private, no-store'}});}catch(e){return failure(e);}}
export async function POST(request:Request){try{
 sameOrigin(request);const user=await member(),input=await request.json();
 const expected=request.headers.get('x-work-account');if(expected&&expected!==user.userId)throw new WorkError('Вход в аккаунт изменился. Откройте Udana заново.',409);
 const result=await taskTimerCommand(input,user.userId),now=new Date().toISOString();
 return Response.json({record:{...result.record,view:timerView(result.record.timer,now)},now,accountId:user.userId},{headers:{'Cache-Control':'private, no-store'}});
}catch(e){if(e instanceof z.ZodError)return Response.json({error:'Проверьте параметры таймера.'},{status:400});return failure(e);}}
