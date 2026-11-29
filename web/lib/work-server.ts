import {database,WorkError} from './database';
import {requireAccount} from './auth';
import type {Query} from './postgres-adapter';
export {database,WorkError,sameOrigin} from './database';
export async function identity(){const a=await requireAccount();return {userId:a.id,email:a.email,fullName:a.name,role:a.role,username:a.username};}
export async function member(){return identity();}
export function failure(e:unknown){if(e instanceof WorkError)return Response.json({error:e.message,...(e.code?{code:e.code}:{})},{status:e.status});console.error('Udana request failed',e);return Response.json({error:'Не удалось сохранить или загрузить данные. Введённый текст не потерян.'},{status:500});}
export async function recordActivity(query:Query,taskId:string,author:string,body:string,recipients?:string[]){
 const id=crypto.randomUUID(),now=new Date().toISOString();
 await query('INSERT INTO work.events(id,task_id,author,body,created) VALUES($1,$2,$3,$4,$5)',[id,taskId,author,body,now]);
 if(recipients===undefined)await query('INSERT INTO work.inbox(event_id,user_id) SELECT $1,id FROM work.members WHERE id<>$2',[id,author]);
 else if(recipients.length)await query('INSERT INTO work.inbox(event_id,user_id) SELECT $1,id FROM work.members WHERE id<>$2 AND id=ANY($3::text[])',[id,author,[...new Set(recipients)]]);
 return id;
}
export async function activity(taskId:string,author:string,body:string){return database().transaction(q=>recordActivity(q,taskId,author,body));}
