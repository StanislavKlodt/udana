import {z} from 'zod';
import {member,sameOrigin,failure} from '@/lib/work-server';
import {previewCsvImport,importCsv,csvImportStatus} from '@/lib/csv-import-server';
import {CsvError} from '@/lib/csv-document';
import {enqueueCsv,queuedCsvStatus,cancelQueuedCsv} from '@/lib/csv-jobs-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
const schema=z.discriminatedUnion('mode',[z.object({mode:z.literal('preview'),input:z.unknown()}).strict(),z.object({mode:z.literal('commit'),input:z.unknown(),hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),z.object({mode:z.literal('enqueue'),input:z.unknown(),hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),z.object({mode:z.literal('cancel'),id:z.string().uuid()}).strict()]);
export async function GET(request:Request){try{const user=await member(),id=z.string().uuid().parse(new URL(request.url).searchParams.get('id'));return Response.json(await queuedCsvStatus(id,user.userId)??await csvImportStatus(id,user.userId),{headers});}catch(e){if(e instanceof z.ZodError)return Response.json({error:'Проверьте номер импорта.'},{status:400,headers});const r=failure(e);for(const [k,v] of Object.entries(headers))r.headers.set(k,v);return r;}}
export async function POST(request:Request){try{
 sameOrigin(request);const user=await member(),expected=request.headers.get('x-work-account');if(expected&&expected!==user.userId)return Response.json({error:'Учётная запись изменилась. Войдите заново.'},{status:409,headers});
 const raw=await request.text();if(raw.length>10_000_000)return Response.json({error:'Выберите CSV меньшего размера.'},{status:413,headers});
 const input=schema.parse(JSON.parse(raw));if(input.mode==='enqueue'){const result=await enqueueCsv(input.input,input.hash,user.userId);return Response.json(result,{status:result.done?200:202,headers});}if(input.mode==='cancel')return Response.json(await cancelQueuedCsv(input.id,user.userId),{headers});return Response.json(input.mode==='preview'?await previewCsvImport(input.input,user.userId):{...await importCsv(input.input,input.hash,user.userId),accountId:user.userId},{headers});
 }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError||e instanceof CsvError)return Response.json({error:e instanceof CsvError?e.message:'Проверьте CSV и сопоставление колонок.'},{status:400,headers});const r=failure(e);for(const [k,v] of Object.entries(headers))r.headers.set(k,v);return r;}
}
