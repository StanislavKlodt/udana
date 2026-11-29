import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
const input=z.object({name:z.string().trim().min(1).max(100),requestId:z.string().uuid(),days:z.union([z.literal(30),z.literal(90),z.literal(365),z.null()]).default(90)}).strict();
export const tokenDigest=(token:string)=>createHash('sha256').update(token).digest('hex');
export function bearerToken(request:Request){const value=request.headers.get('authorization')||'';const match=/^Bearer (work_pat_[A-Za-z0-9_-]{43})$/i.exec(value);if(!match)throw new WorkError('Нужен действующий токен доступа.',401);return match[1];}
export async function verifyAccessToken(q:Query,token:string){
 if(!/^work_pat_[A-Za-z0-9_-]{43}$/.test(token))throw new WorkError('Нужен действующий токен доступа.',401);
 const row=(await q(`SELECT t.id token_id,a.id actor FROM work.access_tokens t JOIN work.accounts a ON a.id=t.actor
 WHERE t.token_hash=$1 AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>clock_timestamp())
 AND t.account_version=a.version AND a.active=1 AND a.must_change=0 FOR SHARE OF t,a`,[tokenDigest(token)])).rows[0];
 if(!row)throw new WorkError('Нужен действующий токен доступа.',401);
 return {actor:String(row.actor),tokenId:String(row.token_id)};
}
export async function accessTokens(actor:string){return database().transaction(q=>listAccessTokens(q,actor));}
export async function listAccessTokens(q:Query,actor:string){return {tokens:(await q('SELECT t.id,t.name,t.prefix,t.created,t.expires_at,t.revoked_at,(t.account_version<>a.version OR a.active=0 OR a.must_change=1) invalidated FROM work.access_tokens t JOIN work.accounts a ON a.id=t.actor WHERE t.actor=$1 ORDER BY t.created DESC,t.id',[actor])).rows};}
export async function createAccessToken(q:Query,p:Record<string,unknown>,actor:string){
 const v=input.parse(p);await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['access-tokens:'+actor]);
 const account=(await q('SELECT version FROM work.accounts WHERE id=$1 AND active=1 AND must_change=0 FOR SHARE',[actor])).rows[0];if(!account)throw new WorkError('Сначала войдите и смените временный пароль.',403);
 const fingerprint=tokenDigest(JSON.stringify([v.name,v.days]));
 const previous=(await q('SELECT id,request_fingerprint FROM work.access_tokens WHERE actor=$1 AND request_id=$2',[actor,v.requestId])).rows[0];
 if(previous){if(previous.request_fingerprint!==fingerprint)throw new WorkError('Этот запрос уже использован для другого токена.',409);return {id:String(previous.id),token:null,replay:true};}
 const id=randomUUID(),token='work_pat_'+randomBytes(32).toString('base64url');
 await q(`INSERT INTO work.access_tokens(id,actor,name,prefix,token_hash,account_version,request_id,request_fingerprint,expires_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,CASE WHEN $9::integer IS NULL THEN NULL ELSE clock_timestamp()+make_interval(days=>$9) END)`,[id,actor,v.name,token.slice(0,14),tokenDigest(token),account.version,v.requestId,fingerprint,v.days]);
 return {id,token,replay:false};
}
export async function revokeAccessToken(q:Query,id:string,actor:string){
 z.string().uuid().parse(id);
 const r=await q('UPDATE work.access_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=$1 AND actor=$2 RETURNING id',[id,actor]);if(!r.rows.length)throw new WorkError('Токен не найден.',404);return {revoked:true};
}
