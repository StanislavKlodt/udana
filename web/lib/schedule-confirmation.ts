import {dayDistance} from './dependency-schedule';
import {dateOffset} from './view-settings';
export function confirmationDate(value:string|null,absolute:boolean,today:string){
 if(!value)return 'Без срока';
 if(absolute)return value.slice(8)+'/'+value.slice(5,7)+'/'+value.slice(2,4);
 if(value===today)return 'сегодня';
 if(value===dateOffset(today,1))return 'завтра';
 if(value===dateOffset(today,-1))return 'вчера';
 const gap=dayDistance(value,today);
 if(gap>1&&gap<7)return new Date(value+'T12:00:00Z').toLocaleDateString('ru',{weekday:'long',timeZone:'UTC'}).replace(/^./,s=>s.toUpperCase());
 return new Date(value+'T12:00:00Z').toLocaleDateString('ru',{day:'numeric',month:'short',...(value.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{}),timeZone:'UTC'});
}
export function confirmationRange(value:{start:string|null;due:string|null},absolute:boolean,today:string){
 const end=confirmationDate(value.due,absolute,today);
 return value.start&&value.start!==value.due?confirmationDate(value.start,absolute,today)+' — '+end:end;
}
export function confirmationDelta(before:string|null,after:string|null){
 if(!before||!after)return '—';
 const n=dayDistance(after,before),abs=Math.abs(n),word=abs%10===1&&abs%100!==11?'день':abs%10>=2&&abs%10<=4&&!(abs%100>=12&&abs%100<=14)?'дня':'дней';
 return (n>0?'+':'')+n+' '+word;
}
