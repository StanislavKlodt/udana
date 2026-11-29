import type {Notice} from './work-types';
import {dateOffset} from './view-settings';
/** Match the day of the displayed timestamp, not the UTC prefix stored in the database. */
export function groupInboxDays(notices:Notice[],now=new Date(),timeZone?:string){
 const options=timeZone?{timeZone}:{};
 const formatter=new Intl.DateTimeFormat('en-CA',{...options,year:'numeric',month:'2-digit',day:'2-digit'});
 const day=(date:Date)=>{if(!Number.isFinite(date.getTime()))return '';const p=formatter.formatToParts(date);return ['year','month','day'].map(k=>p.find(v=>v.type===k)?.value).join('-');};
 const today=day(now),yesterday=dateOffset(today,-1);
 const groups=new Map<string,{key:string;label:string;notices:Notice[]}>();
 for(const notice of notices){
  const date=new Date(notice.created),key=day(date);
  const label=!key?'Без даты':key===today?'Сегодня':key===yesterday?'Вчера':new Intl.DateTimeFormat('ru',{...options,day:'numeric',month:'long',...(key.slice(0,4)!==today.slice(0,4)?{year:'numeric' as const}:{})}).format(date);
  let group=groups.get(key);if(!group){group={key,label,notices:[]};groups.set(key,group);}group.notices.push(notice);
 }
 return [...groups.values()];
}
