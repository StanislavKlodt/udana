import {dateOffset} from './view-settings';
export const businessDays=[1,2,3,4,5];
export const everyDay=[0,1,2,3,4,5,6];
export function workDays(raw?:readonly number[]):readonly number[]{
 if(!raw?.length)return businessDays;
 if(raw.some(d=>!Number.isInteger(d)||d<0||d>6)||new Set(raw).size!==raw.length)throw Error('Выберите рабочие дни недели.');
 return raw;
}
const isWorkDay=(day:string,days:readonly number[])=>days.includes(new Date(day+'T12:00:00Z').getUTCDay());
export function workingDistance(to:string,from:string,raw?:readonly number[]){
 const days=workDays(raw),direction=to>=from?1:-1,weeks=Math.floor(Math.abs(Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/604800000);let day=dateOffset(from,weeks*7*direction),count=weeks*days.length*direction;
 while(direction>0?day<to:day>to){day=dateOffset(day,direction);if(isWorkDay(day,days))count+=direction;}
 return count;
}
export function workingOffset(from:string,count:number,raw?:readonly number[]){
 const days=workDays(raw),direction=count<0?-1:1;let day=from,left=Math.abs(count);
 if(left){do{day=dateOffset(day,direction);}while(!isWorkDay(day,days));left--;const weeks=Math.floor(left/days.length);day=dateOffset(day,weeks*7*direction);left-=weeks*days.length;}
 while(left){day=dateOffset(day,direction);if(isWorkDay(day,days))left--;}
 // Automatically moved dates land on a working day, including old weekend dates.
 while(!isWorkDay(day,days))day=dateOffset(day,direction);
 return day;
}
export function nextWorkingDay(from:string,direction:1|-1,raw?:readonly number[]){return workingOffset(from,direction,raw);}
