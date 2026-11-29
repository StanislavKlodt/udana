import type {CustomField} from './work-types';
import {trackedTimeLabel,maxTrackedMinutes} from './time-tracking';
export const timeFieldIds={estimated:'work-estimated-time',actual:'work-actual-time'} as const;
export function standardTimeFields(author:string):CustomField[]{return [
 {id:timeFieldIds.estimated,name:'Оценочное время',type:'number',timeKind:'estimated',options:[],readOnly:false,library:true,creator:author,version:1},
 {id:timeFieldIds.actual,name:'Фактическое время',type:'number',timeKind:'actual',options:[],readOnly:true,library:true,creator:author,version:1},
];}
export function validTimeField(field:CustomField){return !field.timeKind||field.id===timeFieldIds[field.timeKind]&&field.type==='number'&&field.readOnly===(field.timeKind==='actual')&&field.library===true&&!field.formula&&!field.numberFormat&&field.options.length===0;}
export function timeFieldLabel(minutes:number){return trackedTimeLabel(Math.round(minutes*60000));}
export const validEstimateValue=(value:unknown)=>value===null||typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=maxTrackedMinutes;
export function timeEntryDayLabel(day:string,today:string){
 if(day===today)return 'Сегодня';
 const yesterday=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10);if(day===yesterday)return 'Вчера';
 return new Date(day+'T12:00:00Z').toLocaleDateString('ru-RU',{day:'numeric',month:'short',...(day.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{}),timeZone:'UTC'});
}
