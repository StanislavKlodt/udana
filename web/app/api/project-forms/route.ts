import {z} from 'zod';
import {member,sameOrigin,failure} from '@/lib/work-server';
import {formRequestBody} from '@/lib/form-request-body';
import {readProjectForms,projectFormCommand} from '@/lib/project-form-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){try{await member();const u=new URL(request.url);return Response.json(await readProjectForms(u.searchParams.get('project')||'',u.searchParams.get('id')||undefined),{headers});}catch(e){return failure(e);}}
export async function POST(request:Request){try{sameOrigin(request);const u=await member();const v=z.object({action:z.string(),payload:z.record(z.unknown())}).parse(await formRequestBody(request,200000));return Response.json(await projectFormCommand(v.action,v.payload,u.userId,u.role),{headers});}catch(e){if(e instanceof z.ZodError)return Response.json({error:e.issues[0]?.message||'Проверьте вопросы формы.'},{status:400,headers});return failure(e);}}
