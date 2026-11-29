import {Pool} from 'pg';
import {createDatabase, type Query} from './postgres-adapter';
export class WorkError extends Error{constructor(message:string,public status=400,public code?:string){super(message);}}
let pool: Pool | undefined;
let adapter: ReturnType<typeof createDatabase> | undefined;
export function database(){
 if(adapter)return adapter;
 const connectionString=process.env.DATABASE_URL;
 if(!connectionString)throw new WorkError('Хранилище временно недоступно.',503);
 const local=['localhost','127.0.0.1','::1','[::1]'].includes(new URL(connectionString).hostname);
 const max=local?6:2;
 pool=new Pool({connectionString,max,idleTimeoutMillis:60000,connectionTimeoutMillis:10000,
  ssl:local?false:{rejectUnauthorized:true,...(process.env.DATABASE_CA_CERT?{ca:process.env.DATABASE_CA_CERT}: {})}});
 pool.on('error',()=>console.error('Database connection interrupted'));
 const selected=pool;
 const query:Query=async(sql,values)=>selected.query(sql,values);
 adapter=createDatabase(query,async run=>{
  const client=await selected.connect();
  try{await client.query('BEGIN');const result=await run(async(sql,values)=>client.query(sql,values));await client.query('COMMIT');return result;}
  catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
 });
 return adapter;
}
export function appOrigin(request:Request){return process.env.WORK_APP_ORIGIN?new URL(process.env.WORK_APP_ORIGIN).origin:new URL(request.url).origin;}
export function sameOrigin(request:Request){const origin=request.headers.get('origin');if(!origin||origin!==appOrigin(request))throw new WorkError('Запрос отклонён.',403);if(!request.headers.get('content-type')?.startsWith('application/json'))throw new WorkError('Нужен формат JSON.',415);}
