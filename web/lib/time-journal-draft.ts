import {formatTrackedTime,parseTrackedMinutes,type TimeEntry,type TimeEntryChange} from './time-tracking';
export type JournalDraft={id:string;original:TimeEntry|null;duration:string;day:string;member:string;project:string;description:string;removed:boolean};
export function journalDraft(entry:TimeEntry):JournalDraft{return {id:entry.id,original:entry,duration:formatTrackedTime(entry.durationMilliseconds),day:entry.enteredOn,member:entry.member,project:entry.project||'',description:entry.description,removed:false};}
export function journalChange(d:JournalDraft,task:string):TimeEntryChange|null{
 const e=d.original;if(d.removed)return e?{operation:'entry.delete',id:d.id,version:e.version}:null;
 const values={enteredOn:d.day,member:d.member,project:d.project||null,description:d.description.trim()};
 const durationChanged=!e||d.duration!==formatTrackedTime(e.durationMilliseconds),durationMinutes=durationChanged?parseTrackedMinutes(d.duration):undefined;
 if(durationChanged&&!durationMinutes)throw Error('Укажите длительность больше нуля.');
 if(!e)return {operation:'entry.create',id:d.id,task,...values,durationMinutes:durationMinutes!};
 if(!durationChanged&&values.enteredOn===e.enteredOn&&values.member===e.member&&values.project===e.project&&values.description===e.description)return null;
 return {operation:'entry.update',id:d.id,version:e.version,...values,...(durationChanged?{durationMinutes}:{} )};
}
export function journalDraftDelta(d:JournalDraft){
 const old=d.original?.durationMilliseconds||0;if(d.removed)return -old;
 if(d.original&&d.duration===formatTrackedTime(old))return 0;
 try{return parseTrackedMinutes(d.duration)*60000-old;}catch{return 0;}
}
