import {z} from 'zod';
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s);
export const repeatRuleSchema=z.object({frequency:z.enum(['day','week','month','year']),interval:z.number().int().min(1).max(999).default(1),basis:z.enum(['due','completion']).default('due'),weekdays:z.array(z.number().int().min(0).max(6)).max(7).transform(v=>[...new Set(v)]).default([]),monthMode:z.enum(['day','weekday']).default('day'),monthDay:z.number().int().min(1).max(31).optional(),monthOrdinal:z.union([z.literal(-1),z.number().int().min(1).max(5)]).default(1),monthWeekday:z.number().int().min(0).max(6).default(1),anchor:day.optional(),until:day.nullable().default(null),count:z.number().int().min(1).max(10000).nullable().default(null),timeZone:z.string().max(100).refine(s=>{try{new Intl.DateTimeFormat('en',{timeZone:s});return true;}catch{return false;}}).default('UTC')});
export type RepeatRule=z.infer<typeof repeatRuleSchema>;
export type RepeatKind='none'|'daily'|'weekly'|'monthly'|'yearly'|'periodic'|'custom';
const iso=(d:Date)=>Number.isFinite(d.getTime())&&d.getUTCFullYear()>=1&&d.getUTCFullYear()<=9999?d.toISOString().slice(0,10):'',parse=(s:string)=>new Date(s+'T12:00:00Z');
function monthDate(year:number,month:number,day:number){const d=new Date('2000-01-01T12:00:00Z');d.setUTCFullYear(year,month,day);return d;}
function shift(s:string,n:number){const d=parse(s);d.setUTCDate(d.getUTCDate()+n);return iso(d);}
export function completionDay(now:string,zone:string){const parts=new Intl.DateTimeFormat('en',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));return ['year','month','day'].map(k=>parts.find(p=>p.type===k)!.value).join('-');}
export function resolveRepeatRule(kind:RepeatKind,due:string,raw?:unknown):RepeatRule|null{
 if(kind==='none')return null;
 const frequencies={daily:'day',weekly:'week',monthly:'month',yearly:'year',periodic:'day',custom:'day'} as const;
 const base=repeatRuleSchema.parse(raw||{frequency:frequencies[kind],basis:kind==='periodic'?'completion':'due'});
 const date=parse(due);return {...base,anchor:base.anchor||due,monthDay:base.monthDay||date.getUTCDate(),weekdays:base.weekdays.length?base.weekdays:[date.getUTCDay()]};
}
export function nextOccurrence(rule:RepeatRule,due:string,now:string,occurrence=1):string|null{
 if(rule.count!==null&&occurrence>=rule.count)return null;
 const base=rule.basis==='completion'?completionDay(now,rule.timeZone):due;
 const current=parse(base),anchor=parse(rule.basis==='completion'?base:rule.anchor||due);
 let next='';
 if(rule.frequency==='day')next=shift(base,rule.interval);
 if(rule.frequency==='week'){
  const monday=(s:string)=>{const d=parse(s);return shift(s,-((d.getUTCDay()+6)%7));};
  const anchorMonday=monday(iso(anchor));
  for(let n=1;n<=rule.interval*7+7;n++){const candidate=shift(base,n),d=parse(candidate);const weeks=Math.round((Date.parse(monday(candidate))-Date.parse(anchorMonday))/604800000);if(weeks>=0&&weeks%rule.interval===0&&rule.weekdays.includes(d.getUTCDay())){next=candidate;break;}}
 }
 if(rule.frequency==='month'||rule.frequency==='year'){
  const step=rule.interval*(rule.frequency==='year'?12:1);
  for(let n=1;n<=4800;n++){
   const d=monthDate(current.getUTCFullYear(),current.getUTCMonth()+step*n,1);if(!iso(d))return null;const last=monthDate(d.getUTCFullYear(),d.getUTCMonth()+1,0).getUTCDate();
   let target=Math.min(last,rule.monthDay||anchor.getUTCDate());
   if(rule.frequency==='month'&&rule.monthMode==='weekday'){
    if(rule.monthOrdinal===-1){d.setUTCDate(last);target=last-((d.getUTCDay()-rule.monthWeekday+7)%7);}
    else target=1+((rule.monthWeekday-d.getUTCDay()+7)%7)+(rule.monthOrdinal-1)*7;
    if(target>last)continue;
   }
   d.setUTCDate(target);next=iso(d);break;
  }
 }
 if(!next||rule.until&&next>rule.until)return null;return next;
}
