import {Temporal} from '@js-temporal/polyfill';
import {z} from 'zod';

const weekday=z.number().int().min(0).max(6);
const monthPattern=z.discriminatedUnion('type',[
 z.object({type:z.literal('day'),day:z.union([z.number().int().min(1).max(28),z.literal('last')])}).strict(),
 z.object({type:z.literal('weekday'),weekday,ordinal:z.union([z.number().int().min(1).max(4),z.literal('last')])}).strict(),
]);
// The draft preserves unfinished controls. A published schedule must pass the
// complete schema below; unrelated settings cannot silently change recurrence.
export const automationScheduleDraftSchema=z.object({
 mode:z.enum(['daily','weekly','monthly','custom']).optional(),
 time:z.string().max(5).optional(),interval:z.number().int().min(1).max(26).optional(),
 unit:z.enum(['week','month']).optional(),weekDays:z.array(weekday).max(7).optional(),month:monthPattern.optional(),
}).strict();
export const automationScheduleSchema=automationScheduleDraftSchema.required({mode:true,time:true}).superRefine((s,c)=>{
 const problem=(message:string,path:string)=>c.addIssue({code:'custom',message,path:[path]});
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time))problem('Укажите время в формате ЧЧ:ММ.','time');
 if(s.mode==='custom'&&(!s.unit||!s.interval))problem('Выберите период и интервал повторения.','unit');
 if(s.mode!=='custom'&&(s.unit!==undefined||s.interval!==undefined))problem('Произвольный интервал доступен в режиме «Другое».','interval');
 const unit=s.mode==='custom'?s.unit:s.mode==='weekly'?'week':s.mode==='monthly'?'month':null;
 if(unit==='week'&&(!s.weekDays?.length||new Set(s.weekDays).size!==s.weekDays.length))problem('Выберите разные дни недели.','weekDays');
 if(unit!=='week'&&s.weekDays!==undefined)problem('Дни недели не относятся к этому расписанию.','weekDays');
 if(unit==='month'&&!s.month)problem('Выберите день месяца.','month');
 if(s.mode==='custom'&&s.month?.type==='weekday')problem('В произвольном месячном режиме выберите число или последний день месяца.','month');
 if(unit!=='month'&&s.month!==undefined)problem('День месяца не относится к этому расписанию.','month');
});
export type AutomationScheduleDraft=z.infer<typeof automationScheduleDraftSchema>;
export type AutomationSchedule=z.infer<typeof automationScheduleSchema>;
export const scheduleWeekdays=['Вс.','Пн.','Вт.','Ср.','Чт.','Пт.','Сб.'];
const compare=Temporal.Instant.compare;

function instant(date:Temporal.PlainDate,time:string,zone:string){
 // A skipped spring clock moves forward; a repeated autumn clock runs once at
 // the earlier occurrence. A persisted UTC cursor prevents a second firing.
 return date.toPlainDateTime(Temporal.PlainTime.from(time)).toZonedDateTime(zone,{disambiguation:'compatible'}).toInstant();
}
function monthlyDate(year:number,month:number,pattern:NonNullable<AutomationSchedule['month']>){
 const first=Temporal.PlainDate.from({year,month,day:1});
 if(pattern.type==='day')return first.with({day:pattern.day==='last'?first.daysInMonth:pattern.day});
 const offset=(pattern.weekday-first.dayOfWeek%7+7)%7;
 const day=pattern.ordinal==='last'?first.daysInMonth-(first.daysInMonth-1-offset)%7:1+offset+(pattern.ordinal-1)*7;
 return first.with({day});
}
export function nextAutomationSchedule(raw:AutomationScheduleDraft,timeZone:string,activatedAt:string,after:string):string|null{
 const s=automationScheduleSchema.parse(raw),activation=Temporal.Instant.from(activatedAt),cursor=Temporal.Instant.from(after);
 const lower=compare(activation,cursor)>0?activation:cursor;
 const anchor=activation.toZonedDateTimeISO(timeZone).toPlainDate(),start=lower.toZonedDateTimeISO(timeZone).toPlainDate();
 const unit=s.mode==='custom'?s.unit:s.mode==='weekly'?'week':s.mode==='monthly'?'month':null,interval=s.interval||1;
 function next(date:Temporal.PlainDate){if(date.year>9999)return null;const at=instant(date,s.time,timeZone);return compare(at,lower)>0?at.toString():null;}
 if(!unit)return next(start)||next(start.add({days:1}));
 if(unit==='week'){
  const anchorWeek=anchor.subtract({days:anchor.dayOfWeek%7});
  const passed=Math.floor(anchorWeek.until(start,{largestUnit:'days'}).days/7);
  const firstWeek=anchorWeek.add({weeks:Math.floor(passed/interval)*interval});
  for(let i=0;i<2;i++)for(const day of [...s.weekDays!].sort((a,b)=>a-b)){
   const at=next(firstWeek.add({weeks:i*interval,days:day}));if(at)return at;
  }
  return null;
 }
 const anchorMonth=anchor.with({day:1}),passed=(start.year-anchor.year)*12+start.month-anchor.month;
 const firstMonth=anchorMonth.add({months:Math.floor(passed/interval)*interval});
 // Supported monthly choices always exist: days 1..28, month end and ordinal
 // weekdays. Inspect the current anchored period and the immediately next one.
 for(let i=0;i<2;i++){
  const month=firstMonth.add({months:i*interval});if(month.year>9999)return null;
  const date=monthlyDate(month.year,month.month,s.month!);if(date){const at=next(date);if(at)return at;}
 }
 return null;
}
export function defaultAutomationSchedule(mode:AutomationSchedule['mode'],now=new Date(),timeZone='Europe/Moscow'):AutomationSchedule{
 const date=Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(timeZone).toPlainDate();
 return {mode,time:'09:00',...(mode==='weekly'?{weekDays:[date.dayOfWeek%7]}:mode==='monthly'?{month:{type:'day' as const,day:date.day<=28?date.day:'last' as const}}:mode==='custom'?{interval:1,unit:'week' as const,weekDays:[date.dayOfWeek%7]}:{})};
}
export function automationScheduleSummary(raw:AutomationScheduleDraft){
 const parsed=automationScheduleSchema.safeParse(raw);if(!parsed.success)return 'Завершите настройку расписания';
 const s=parsed.data,unit=s.mode==='custom'?s.unit:s.mode==='weekly'?'week':s.mode==='monthly'?'month':null,n=s.interval||1;
 const period=!unit?'Ежедневно':unit==='week'?(n===1?'Еженедельно':`Каждые ${n} нед.`):(n===1?'Ежемесячно':`Каждые ${n} мес.`);
 const day=unit==='week'?s.weekDays!.map(d=>scheduleWeekdays[d]).join(', '):unit==='month'?(s.month!.type==='day'?(s.month!.day==='last'?'Последний день месяца':`${s.month!.day}-го числа`):`${s.month!.ordinal==='last'?'Последний':s.month!.ordinal+'-й'} ${scheduleWeekdays[s.month!.weekday]}`):'';
 return `${period}${day?' · '+day:''} · ${s.time}`;
}
