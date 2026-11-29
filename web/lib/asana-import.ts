import {z} from 'zod';
import {database,WorkError} from './database';
const id=z.string().regex(/^asana-\d+$/), str=z.string().max(100000), optionalId=id.nullable();
const bit=z.number().int().min(0).max(1), date=z.string().datetime({offset:true});
export const importSchemas={
 members:z.object({id,name:z.string().min(1).max(300),email:z.string().max(300),created:date}),
 projects:z.object({id,name:z.string().min(1).max(300),description:str,color:z.string().regex(/^#[\da-fA-F]{6}$/),archived:bit,created:date}),
 sections:z.object({id,project_id:id,name:z.string().min(1).max(300),position:z.number().int().nonnegative()}),
 tasks:z.object({id,title:z.string().min(1).max(1000),description:str,assignee:optionalId,due:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),completed:bit,priority:z.enum(['normal','high','low']),parent_id:optionalId,tags:z.string().max(2000),author:id,created:date,updated:date}),
 task_projects:z.object({task_id:id,project_id:id,section_id:id}),
 comments:z.object({id,task_id:id,author:id,body:str,created:date}),
 events:z.object({id,task_id:optionalId,author:id,body:str,created:date}),
 portfolios:z.object({id,name:z.string().min(1).max(300)}),
 portfolio_projects:z.object({portfolio_id:id,project_id:id}),
 asana_sources:z.object({id:z.string().regex(/^(task|project|user|portfolio|workspace):\d+$/),kind:z.enum(['task','project','user','portfolio','workspace']),object_id:id,payload:z.string().max(700000).refine(s=>{try{JSON.parse(s);return true;}catch{return false;}})}),
 asana_attachments:z.object({id,parent_id:id,name:z.string().min(1).max(1000),url:z.string().url().refine(s=>s.startsWith('https://')).nullable(),host:z.string().max(100),created:date.nullable()})
};
export type ImportKind=keyof typeof importSchemas;
export const importOrder=Object.keys(importSchemas) as ImportKind[];
export async function importRows(kind:ImportKind,raw:unknown[]){
 const rows=raw.map(r=>importSchemas[kind].parse(r)) as Record<string,unknown>[];
 const db=database();
 if(kind==='members'){
  let added=0;
  for(const r of rows){
   const existing=r.email?await db.prepare('SELECT id FROM members WHERE lower(email)=lower(?) LIMIT 1').bind(r.email).first<{id:string}>():null;
   const target=existing?.id||String(r.id);
   const result=await db.batch([
    db.prepare('INSERT INTO members(id,name,email,created) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(target,r.name,r.email,r.created),
    db.prepare('INSERT INTO asana_member_map(source_id,member_id) VALUES(?,?) ON CONFLICT(source_id) DO NOTHING').bind(r.id,target)
   ]);added+=result[0].meta.changes;
  }
  return {added,processed:rows.length};
 }
 const mapping=await db.prepare('SELECT source_id,member_id FROM asana_member_map').all<{source_id:string;member_id:string}>();
 const members=new Map(mapping.results.map(r=>[r.source_id,r.member_id]));
 const statements=rows.map(row=>{
  const r={...row};
  for(const column of ['author','assignee'])if(r[column]){const target=members.get(String(r[column]));if(!target)throw new WorkError('Сначала импортируйте участников.',409);r[column]=target;}
  const columns=Object.keys(r);
  // Table names, columns and reference fields come exclusively from the schemas above.
  const key=kind==='task_projects'?'task_id,project_id':kind==='portfolio_projects'?'portfolio_id,project_id':'id';
  return db.prepare(`INSERT INTO ${kind} (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')}) ON CONFLICT(${key}) DO NOTHING`).bind(...columns.map(c=>r[c]));
 });
 const results=await db.batch(statements);
 return {added:results.reduce((n,r)=>n+r.meta.changes,0),processed:rows.length};
}
