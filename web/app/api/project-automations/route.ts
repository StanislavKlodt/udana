import {z} from 'zod';
import {member,sameOrigin,failure} from '@/lib/work-server';
import {formRequestBody} from '@/lib/form-request-body';
import {readProjectAutomations,projectAutomationCommand} from '@/lib/project-automation-server';
import {runManualAutomation} from '@/lib/automation-manual';
import {readTaskAutomationCommands,readTaskAutomationRun} from '@/lib/automation-task-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){try{await member();const u=new URL(request.url),task=u.searchParams.get('task');const result=task?u.searchParams.has('run')?await readTaskAutomationRun(u.searchParams.get('run')||'',u.searchParams.get('rule')||'',task):await readTaskAutomationCommands(task):await readProjectAutomations(u.searchParams.get('project')||'',u.searchParams.get('id')||undefined,u.searchParams.get('history')==='1',u.searchParams.get('before')||undefined,u.searchParams.get('deleted')==='1');return Response.json(result,{headers});}catch(e){if(e instanceof z.ZodError)return Response.json({error:'Проверьте параметры списка правил.'},{status:400,headers});return failure(e);}}
export async function POST(request:Request){try{sameOrigin(request);const u=await member();const v=z.object({action:z.string(),payload:z.record(z.unknown())}).strict().parse(await formRequestBody(request,1000000));return Response.json(v.action==='rule.run'?await runManualAutomation(v.payload,u.userId):await projectAutomationCommand(v.action,v.payload,u.userId,u.role),{headers});}catch(e){if(e instanceof z.ZodError)return Response.json({error:e.issues[0]?.message||'Проверьте настройку правила.'},{status:400,headers});return failure(e);}}
