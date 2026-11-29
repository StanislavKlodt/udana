import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {createDatabase,postgresQuery,type Query} from '../lib/postgres-adapter';

const pg=new PGlite();
await pg.exec(readFileSync('supabase/001-work-schema.sql','utf8'));
const query: Query=async(sql,values)=>{const r=await pg.query<Record<string,unknown>>(sql,values);return {rows:r.rows,rowCount:r.affectedRows??r.rows.length};};
const db=createDatabase(query,async run=>pg.transaction(async tx=>run(async(sql,values)=>{const r=await tx.query<Record<string,unknown>>(sql,values);return {rows:r.rows,rowCount:r.affectedRows??r.rows.length};})));
let readCalls=0;
const readDb=createDatabase(async(sql,values)=>{readCalls++;return query(sql,values);},async run=>run(query));
const batched=await readDb.readBatch([
 readDb.prepare("SELECT ?::text AS label, '?' AS literal").bind('first'),
 readDb.prepare('SELECT ?::bigint AS expires, ?::text AS label').bind('1780000000000','second'),
 readDb.prepare('SELECT id FROM tasks WHERE id=?').bind('missing'),
 readDb.prepare('SELECT n FROM (VALUES (3),(1),(2)) source(n) ORDER BY n'),
]);
assert.equal(readCalls,1,'All workspace reads must use one network trip');
assert.deepEqual(batched.map(r=>r.results),[[{label:'first',literal:'?'}],[{expires:1780000000000,label:'second'}],[],[{n:1},{n:2},{n:3}]]);
await assert.rejects(readDb.readBatch([readDb.prepare('DELETE FROM tasks')]),/only single SELECT/);
await assert.rejects(readDb.readBatch([readDb.prepare('SELECT 1; SELECT 2')]),/only single SELECT/);
assert.deepEqual(await readDb.readBatch([]),[]);
assert.equal(postgresQuery("SELECT '?' AS literal FROM tasks WHERE id=?"),"SELECT '?' AS literal FROM work.tasks WHERE id=$1");
await db.prepare('INSERT INTO members(id,name,email,created) VALUES(?,?,?,?)').bind('owner','Owner','a@example.test','2026-09-27').run();
await assert.rejects(db.batch([
 db.prepare('INSERT INTO projects(id,name,color,created) VALUES(?,?,?,?)').bind('rollback','Rollback','#ffffff','2026-09-27'),
 db.prepare('INSERT INTO sections(id,project_id,name) VALUES(?,?,?)').bind('bad','missing','Invalid'),
]));
assert.equal(await db.prepare('SELECT id FROM projects WHERE id=?').bind('rollback').first(),null);
await db.prepare('INSERT INTO tasks(id,title,author,created,updated) VALUES(?,?,?,?,?)').bind('task','First','owner','2026-09-27','2026-09-27').run();
assert.equal((await db.prepare('UPDATE tasks SET title=?,version=version+1 WHERE id=? AND version=?').bind('Second','task',1).run()).meta.changes,1);
assert.equal((await db.prepare('UPDATE tasks SET title=?,version=version+1 WHERE id=? AND version=?').bind('Stale','task',1).run()).meta.changes,0);
assert.equal((await db.prepare('SELECT count(*) AS n FROM tasks').first<{n:number}>())?.n,1);
const limitSql='INSERT INTO login_limits(key,count,until) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN login_limits.until<? THEN 1 ELSE login_limits.count+1 END,until=CASE WHEN login_limits.until<? THEN excluded.until ELSE login_limits.until END RETURNING count';
const now=Date.now();
assert.equal((await db.prepare(limitSql).bind('key',now+900000,now,now).first<{count:number}>())?.count,1);
assert.equal((await db.prepare(limitSql).bind('key',now+900000,now,now).first<{count:number}>())?.count,2);
await db.prepare('UPDATE login_limits SET until=? WHERE key=?').bind(1,'key').run();
assert.equal((await db.prepare(limitSql).bind('key',now+900000,now,now).first<{count:number}>())?.count,1);
await db.prepare('INSERT INTO accounts(id,username,password_hash,role) VALUES(?,?,?,?)').bind('owner','owner','hash','admin').run();
await db.prepare('INSERT INTO auth_sessions(token_hash,user_id,expires,version) VALUES(?,?,?,?)').bind('hash','owner',now+604800000,1).run();
assert.equal((await db.prepare('SELECT expires FROM auth_sessions').first<{expires:number}>())?.expires,now+604800000);
const rls=await pg.query<{relrowsecurity:boolean}>("SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='work' AND c.relkind='r'");
assert(rls.rows.length>=17&&rls.rows.every(r=>r.relrowsecurity));
await pg.close();
console.log('PASS: PostgreSQL schema, atomic rollback, bound parameters, task conflicts, numeric counts, throttling, 64-bit session expiry, RLS.');
