import {cookies} from 'next/headers';
import {hash,compare} from 'bcryptjs';
import {z} from 'zod';
import {timingSafeEqual} from 'node:crypto';
import {database,WorkError,appOrigin} from './database';
export const cookieName='work_session';
const ownerEmail='admin@example.invalid';
const duration=7*24*60*60*1000;
export const usernameSchema=z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,39}$/,'Логин: 3–40 латинских букв, цифр, точек, дефисов или подчёркиваний.');
export const passwordSchema=z.string().min(12,'Пароль должен содержать от 12 символов.').refine(v=>new TextEncoder().encode(v).length<=72,'Пароль слишком длинный (максимум 72 байта).');
export type Account={id:string;username:string;password_hash:string;role:'admin'|'member';active:number;must_change:number;version:number;name:string;email:string};
export async function digest(value:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
export async function passwordHash(value:string){return hash(passwordSchema.parse(value),12);}
export async function verifyPassword(value:string,encoded:string){return compare(value,encoded);}
export async function currentAccount():Promise<Account|null>{const jar=await cookies();const token=jar.get(cookieName)?.value;if(!token||!/^[a-f0-9]{64}$/.test(token))return null;return database().prepare('SELECT a.*,m.name,m.email FROM auth_sessions s JOIN accounts a ON a.id=s.user_id JOIN members m ON m.id=a.id WHERE s.token_hash=? AND s.expires>? AND s.version=a.version AND a.active=1').bind(await digest(token),Date.now()).first<Account>();}
export async function requireAccount(allowPasswordChange=false){const a=await currentAccount();if(!a)throw new WorkError('Войдите в аккаунт.',401);if(a.must_change&&!allowPasswordChange)throw new WorkError('Сначала смените временный пароль.',403);return a;}
export async function requireAdmin(){const a=await requireAccount();if(a.role!=='admin')throw new WorkError('Управление пользователями доступно только администратору.',403);return a;}
export async function setupOwner(token=''){
 const expected=process.env.WORK_SETUP_TOKEN;
 if(!expected||expected.length<32||!timingSafeEqual(Buffer.from(await digest(token)),Buffer.from(await digest(expected))))throw new WorkError('Первичную настройку выполняет владелец сайта.',403);
 if(await database().prepare('SELECT value FROM auth_settings WHERE key=?').bind('owner_initialized').first())throw new WorkError('Администратор уже настроен. Войдите по логину и паролю.',409);
 return {userId:process.env.WORK_OWNER_ID||'work-owner',email:process.env.WORK_OWNER_EMAIL||ownerEmail};
}
export async function beginSession(a:{id:string;version:number},request:Request){const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const now=Date.now();await database().batch([database().prepare('DELETE FROM auth_sessions WHERE expires<?').bind(now),database().prepare('INSERT INTO auth_sessions(token_hash,user_id,expires,version) VALUES(?,?,?,?)').bind(await digest(token),a.id,now+duration,a.version)]);return sessionCookie(token,request,duration/1000);}
export function sessionCookie(token:string,request:Request,maxAge=0){return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${appOrigin(request).startsWith('https:')?'; Secure':''}`;}
export async function endSession(){const token=(await cookies()).get(cookieName)?.value;if(token)await database().prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await digest(token)).run();}
export async function throttle(key:string,max:number){const now=Date.now();const row=await database().prepare('INSERT INTO login_limits(key,count,until) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN login_limits.until<? THEN 1 ELSE login_limits.count+1 END,until=CASE WHEN login_limits.until<? THEN excluded.until ELSE login_limits.until END RETURNING count').bind(await digest(key),now+900000,now,now).first<{count:number}>();if(!row||row.count>max)throw new WorkError('Слишком много попыток. Попробуйте через 15 минут.',429);}
export function authFailure(e:unknown){if(e instanceof WorkError)return Response.json({error:e.message},{status:e.status,headers:{'Cache-Control':'no-store'}});if(e instanceof z.ZodError)return Response.json({error:e.issues[0]?.message||'Проверьте поля.'},{status:400});console.error('Auth operation failed',e instanceof Error?e.name:'unknown');return Response.json({error:'Не удалось выполнить действие. Попробуйте ещё раз.'},{status:500});}
