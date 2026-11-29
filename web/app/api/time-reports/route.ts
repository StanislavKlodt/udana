import {z} from 'zod';
import {member,sameOrigin,failure} from '@/lib/work-server';
import {timeReportRead} from '@/lib/time-report-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export async function POST(request:Request){try{
 sameOrigin(request);const user=await member(),expected=request.headers.get('x-work-account');
 if(expected&&expected!==user.userId)return Response.json({error:'Учётная запись изменилась. Войдите заново.',code:'account_changed'},{status:409,headers});
 const raw=await request.text();if(raw.length>5_000_000)return Response.json({error:'Выберите меньше задач для отчёта.'},{status:413,headers});
 return Response.json({...await timeReportRead(JSON.parse(raw)),accountId:user.userId},{headers});
 }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)return Response.json({error:'Проверьте задачи, сотрудников и период отчёта.'},{status:400,headers});const response=failure(e);for(const [name,value] of Object.entries(headers))response.headers.set(name,value);return response;}
}
