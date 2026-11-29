import {z} from 'zod';
import {member,database,sameOrigin,failure,WorkError} from '@/lib/work-server';
import {viewSettingsSchema} from '@/lib/view-settings';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
export async function GET(){try{
 const u=await member(),prefix='view:'+u.userId+':';
 const rows=await database().prepare('SELECT key,value FROM auth_settings WHERE substr(key,1,?)=?').bind(prefix.length,prefix).all<{key:string;value:string}>();
 const settings:Record<string,unknown>={};
 for(const row of rows.results){try{settings[row.key.slice(prefix.length)]=viewSettingsSchema.parse(JSON.parse(row.value));}catch{}}
 return Response.json({settings},{headers});
}catch(e){return failure(e);}}
export async function PUT(request:Request){try{
 sameOrigin(request);const u=await member();
 const body=z.object({userId:z.string().max(200),screen:z.string().min(1).max(200),settings:viewSettingsSchema}).parse(await request.json());
 if(body.userId!==u.userId)throw new WorkError('Учётная запись изменилась. Обновите страницу.',409);
 await database().prepare('INSERT INTO auth_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('view:'+u.userId+':'+body.screen,JSON.stringify(body.settings)).run();
 return Response.json({ok:true},{headers});
}catch(e){if(e instanceof z.ZodError)return Response.json({error:'Проверьте настройки представления.'},{status:400,headers});return failure(e);}}
