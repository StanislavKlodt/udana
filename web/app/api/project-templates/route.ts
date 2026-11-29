import {member,failure} from '@/lib/work-server';
import {projectTemplates} from '@/lib/project-template-server';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{await member();const id=new URL(request.url).searchParams.get('id')||undefined;if(id&&id.length>200)return Response.json({error:'Неверный идентификатор.'},{status:400});return Response.json(await projectTemplates(id),{headers:{'Cache-Control':'private, no-store'}});}catch(e){return failure(e);}}
