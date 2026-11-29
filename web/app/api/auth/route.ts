import {z} from 'zod';
import {database,sameOrigin,WorkError} from '@/lib/database';
import {requireAccount,setupOwner,usernameSchema,passwordSchema,passwordHash,verifyPassword,beginSession,endSession,sessionCookie,throttle,authFailure,type Account} from '@/lib/auth';
export const dynamic='force-dynamic';
export async function POST(request:Request){try{
 const text=await request.text();sameOrigin(request);if(text.length>12000)throw new WorkError('Слишком большой запрос.',413);
 const body=z.object({action:z.enum(['login','logout','setup','change']),username:z.string().max(100).optional(),password:z.string().max(200).optional(),newPassword:z.string().max(200).optional(),setupToken:z.string().max(200).optional(),name:z.string().trim().min(1).max(100).optional()}).parse(JSON.parse(text));
 const db=database();
 if(body.action==='logout'){await endSession();return Response.json({ok:true},{headers:{'Set-Cookie':sessionCookie('',request),'Cache-Control':'no-store'}});}
 if(body.action==='setup'){
  const owner=await setupOwner(body.setupToken);const username=usernameSchema.parse(body.username);const encoded=await passwordHash(passwordSchema.parse(body.password));
  // The unique initialization key makes competing setup requests atomic.
  await db.batch([db.prepare('INSERT INTO auth_settings(key,value) VALUES(?,?)').bind('owner_initialized',owner.userId),db.prepare('INSERT INTO members(id,name,email,created) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name').bind(owner.userId,body.name||'Администратор',owner.email,new Date().toISOString()),db.prepare('INSERT INTO accounts(id,username,password_hash,role,must_change) VALUES(?,?,?,?,0)').bind(owner.userId,username,encoded,'admin')]);
  return Response.json({ok:true},{headers:{'Set-Cookie':await beginSession({id:owner.userId,version:1},request),'Cache-Control':'no-store'}});
 }
 if(body.action==='change'){
  const a=await requireAccount(true);await throttle('change:'+a.id,15);
  if(!body.password||!await verifyPassword(body.password,a.password_hash))throw new WorkError('Текущий пароль не подходит.',400);
  const next=passwordSchema.parse(body.newPassword);if(next===body.password)throw new WorkError('Новый пароль должен отличаться от временного.');
  const encoded=await passwordHash(next);
  const changed=await db.prepare('UPDATE accounts SET password_hash=?,must_change=0,version=version+1 WHERE id=? AND version=? AND active=1 RETURNING version').bind(encoded,a.id,a.version).first<{version:number}>();
  if(!changed)throw new WorkError('Учётная запись была изменена. Войдите заново.',409);
  await db.prepare('DELETE FROM auth_sessions WHERE user_id=?').bind(a.id).run();
  return Response.json({ok:true},{headers:{'Set-Cookie':await beginSession({id:a.id,version:changed.version},request),'Cache-Control':'no-store'}});
 }
 const username=(body.username||'').trim().toLowerCase();
 await throttle('ip:'+((process.env.SITE_ID?request.headers.get('x-nf-client-connection-ip'):null)||'unknown'),100);
 await throttle('login:'+username,20);
 const a=await db.prepare('SELECT a.*,m.name,m.email FROM accounts a JOIN members m ON m.id=a.id WHERE username=?').bind(username).first<Account>();
 if(!a){await passwordHash('dummy-password-for-timing');throw new WorkError('Неверный логин или пароль.',401);}
 const good=await verifyPassword(body.password||'',a.password_hash);
 if(!good||!a.active)throw new WorkError('Неверный логин или пароль.',401);
 return Response.json({ok:true,mustChange:!!a.must_change},{headers:{'Set-Cookie':await beginSession(a,request),'Cache-Control':'no-store'}});
}catch(e){return authFailure(e);}}
