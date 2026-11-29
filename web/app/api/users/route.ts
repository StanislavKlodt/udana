import {z} from 'zod';
import {database,sameOrigin,WorkError} from '@/lib/database';
import {requireAdmin,passwordHash,passwordSchema,usernameSchema,authFailure} from '@/lib/auth';
export const dynamic='force-dynamic';
export async function GET(){try{await requireAdmin();const rows=await database().prepare('SELECT a.id,a.username,a.role,a.active,a.must_change,m.name FROM accounts a JOIN members m ON m.id=a.id ORDER BY m.created').all();const unlinked=await database().prepare('SELECT m.id,m.name,m.email FROM members m JOIN asana_member_map a ON a.member_id=m.id LEFT JOIN accounts u ON u.id=m.id WHERE u.id IS NULL AND length(m.id)>7').all();return Response.json({users:rows.results,unlinked:unlinked.results},{headers:{'Cache-Control':'no-store'}});}catch(e){return authFailure(e);}}
export async function POST(request:Request){try{
 const raw=await request.text();sameOrigin(request);const admin=await requireAdmin(),db=database();if(raw.length>12000)throw new WorkError('Слишком большой запрос.',413);
 const p=z.object({action:z.enum(['create','reset','active']),id:z.string().max(200).optional(),username:usernameSchema.optional(),name:z.string().trim().min(1).max(100).optional(),password:passwordSchema.optional(),active:z.boolean().optional()}).parse(JSON.parse(raw));
 if(p.action==='create'){
  if(!p.username||!p.name||!p.password)throw new WorkError('Заполните имя, логин и временный пароль.');
  if(await db.prepare('SELECT id FROM accounts WHERE username=?').bind(p.username).first())throw new WorkError('Такой логин уже занят.',409);
  const id=p.id||crypto.randomUUID(),encoded=await passwordHash(p.password);
  if(p.id&&(!p.id.startsWith('asana-')||!await db.prepare('SELECT id FROM members WHERE id=?').bind(p.id).first()||await db.prepare('SELECT id FROM accounts WHERE id=?').bind(p.id).first()))throw new WorkError('Участник уже подключён или не найден.',409);
  try{await db.batch([db.prepare('INSERT INTO members(id,name,email,created) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name').bind(id,p.name,'',new Date().toISOString()),db.prepare('INSERT INTO accounts(id,username,password_hash,role) VALUES(?,?,?,?)').bind(id,p.username,encoded,'member')]);}catch(e){if(String(e).includes('UNIQUE')||(e as {code?:string}).code==='23505')throw new WorkError('Такой логин уже занят.',409);throw e;}
  return Response.json({ok:true,id});
 }
 if(!p.id)throw new WorkError('Не выбран пользователь.');
 const target=await db.prepare('SELECT id,role FROM accounts WHERE id=?').bind(p.id).first<{id:string;role:string}>();if(!target)throw new WorkError('Пользователь не найден.',404);
 if(target.id===admin.id||target.role==='admin')throw new WorkError('Свой пароль меняйте в профиле. Отключить администратора нельзя.',403);
 if(p.action==='reset'){
  if(!p.password)throw new WorkError('Укажите новый временный пароль.');
  await db.batch([db.prepare('UPDATE accounts SET password_hash=?,must_change=1,version=version+1 WHERE id=?').bind(await passwordHash(p.password),target.id),db.prepare('DELETE FROM auth_sessions WHERE user_id=?').bind(target.id)]);
 }else{
  if(typeof p.active!=='boolean')throw new WorkError('Не указан статус.');
  await db.batch([db.prepare('UPDATE accounts SET active=?,version=version+1 WHERE id=?').bind(p.active?1:0,target.id),db.prepare('DELETE FROM auth_sessions WHERE user_id=?').bind(target.id)]);
 }
 return Response.json({ok:true});
}catch(e){return authFailure(e);}}
