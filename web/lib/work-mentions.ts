import type {WorkData} from './work-types';
import {taskIdentifierIndex} from './task-identifiers';

export type WorkMention={kind:'person'|'task'|'project';id:string;name:string;detail:string;href:string};
export function mentionCandidates(data:WorkData,query:string,limit=12):WorkMention[]{
 const text=query.trim().replace(/^@/,'').toLocaleLowerCase(),matches=(s:string)=>s.toLocaleLowerCase().includes(text),identities=taskIdentifierIndex(data);
 const people:WorkMention[]=data.members.filter(m=>matches(m.name+' '+m.email)).slice(0,limit).map(m=>({kind:'person',id:m.id,name:m.name,detail:m.email,href:'/?screen='+encodeURIComponent('person:'+m.id)}));
 const projects:WorkMention[]=data.projects.filter(p=>!p.archived&&matches(p.name)).slice(0,limit).map(p=>({kind:'project',id:p.id,name:p.name,detail:'Проект',href:'/?screen='+encodeURIComponent(p.id)}));
 const tasks:WorkMention[]=data.tasks.filter(t=>!t.deleted).flatMap(t=>{
  const ids=identities.get(t.id)||[],identity=ids.join(' ');if(!matches(t.title+' '+identity))return [];
  return [{kind:'task' as const,id:t.id,name:t.title,detail:ids.join(' · '),href:'/?task='+encodeURIComponent(t.id)}];
 });
 // A full ID is more precise than a title or a person's name containing it.
 const exact=(id:string)=>(identities.get(id)||[]).some(value=>value.toLocaleLowerCase()===text);
 tasks.sort((a,b)=>Number(exact(b.id))-Number(exact(a.id)));
 return [...(text&&tasks.some(t=>exact(t.id))?[...tasks,...people,...projects]:[...people,...tasks,...projects])].slice(0,limit);
}
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function mentionInsertion(mention:WorkMention){
 const text=(mention.kind==='person'?'@':'')+mention.name;
 return {text:text+' ',html:'<a href="'+escape(mention.href)+'" title="'+escape(mention.detail||mention.name)+'">'+escape(text)+'</a>&nbsp;'};
}
export function mentionQueryBeforeCaret(text:string){
 const match=/(?:^|[\s(])@([^@\n]{0,80})$/.exec(text);
 return match?{query:match[1],offset:text.length-match[1].length-1}:null;
}
