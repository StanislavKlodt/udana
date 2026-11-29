import {z} from 'zod';
import {member,sameOrigin,failure} from '@/lib/work-server';
import {projectExportSchema} from '@/lib/project-export-schema';
import {projectExportRead} from '@/lib/project-export-server';
import {tableCsv,tableXlsx} from '@/lib/export-table';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
export async function POST(request:Request){try{
 sameOrigin(request);const user=await member(),expected=request.headers.get('x-work-account');
 if(expected&&expected!==user.userId)return Response.json({error:'Учётная запись изменилась. Войдите заново.'},{status:409,headers});
 const raw=await request.text();if(raw.length>10000)return Response.json({error:'Слишком большой запрос экспорта.'},{status:413,headers});
 const v=projectExportSchema.parse(JSON.parse(raw)),table=await projectExportRead(v,user.userId),xlsx=v.format==='xlsx';
 return new Response(xlsx?await tableXlsx(table):tableCsv(table),{headers:{...headers,'Content-Type':xlsx?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv;charset=utf-8','Content-Disposition':'attachment; filename="work-'+v.kind+'.'+v.format+'"','X-Work-Account':user.userId}});
 }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)return Response.json({error:'Проверьте формат, проект и период экспорта.'},{status:400,headers});const r=failure(e);for(const [k,v] of Object.entries(headers))r.headers.set(k,v);return r;}
}
