import test from 'node:test';
import assert from 'node:assert/strict';
import {businessClock,businessDeadline,businessElapsed} from '../lib/business-time';
import type {ProjectScheduleSettings} from '../lib/project-work-hours';

const hour=3600000;
const settings=(timeZone='Europe/Moscow',days=[1,2,3,4,5],start='09:00',end='17:00'):ProjectScheduleSettings=>({workingDays:days,workingDayMode:'custom',workHours:{enabled:true,timeZone,intervals:Object.fromEntries(days.map(d=>[d,{start,end}]))}});
test('SLA working windows exclude evenings, nights and weekends and preserve seconds',()=>{
 const clock=businessClock(settings());
 assert.equal(businessElapsed('2026-10-16T13:59:30Z','2026-10-19T06:00:30Z',clock),60000);
 assert.equal(businessDeadline('2026-10-16T13:59:30Z',60000,clock),'2026-10-19T06:00:30Z');
 assert.equal(businessDeadline('2026-10-16T14:00:00Z',hour,clock),'2026-10-19T07:00:00Z');
 assert.equal(businessElapsed('2026-10-17T12:00:00Z','2026-10-18T12:00:00Z',clock),0);
});
test('disabled hours retain working days but count their whole local calendar day',()=>{
 const clock=businessClock({...settings(),workHours:{...settings().workHours!,enabled:false}});
 assert.equal(businessDeadline('2026-10-16T20:30:00Z',hour,clock),'2026-10-18T21:30:00Z');
 assert.equal(businessElapsed('2026-10-16T20:30:00Z','2026-10-18T21:30:00Z',clock),hour);
});
test('individual intervals and empty working days are honoured; no schedule refuses an infinite search',()=>{
 const s=settings('UTC',[2,4]);s.workHours!.intervals[2]=null;s.workHours!.intervals[4]={start:'11:15',end:'12:30'};
 const clock=businessClock(s);assert.equal(businessDeadline('2026-10-12T00:00:00Z',90*60000,clock),'2026-10-22T11:30:00Z');
 assert.equal(businessElapsed('2026-10-12T00:00:00Z','2026-10-22T11:30:00Z',clock),90*60000);
 s.workHours!.intervals[4]=null;const empty=businessClock(s);assert.equal(businessElapsed('2026-10-12T00:00:00Z','2026-10-22T11:30:00Z',empty),0);assert.throws(()=>businessDeadline('2026-10-12T00:00:00Z',1,empty),/нет интервалов/);
});
test('DST windows use real elapsed time, including repeated and skipped hours',()=>{
 const clock=businessClock(settings('America/New_York',[0],'01:00','04:00'));
 assert.equal(businessElapsed('2026-03-08T05:00:00Z','2026-03-08T09:00:00Z',clock),2*hour);
 assert.equal(businessDeadline('2026-03-08T05:00:00Z',2*hour,clock),'2026-03-08T08:00:00Z');
 assert.equal(businessElapsed('2026-11-01T04:00:00Z','2026-11-01T10:00:00Z',clock),4*hour);
 assert.equal(businessDeadline('2026-11-01T04:00:00Z',4*hour,clock),'2026-11-01T09:00:00Z');
 const full=businessClock({workingDays:[0],workHours:{...settings('America/New_York',[0]).workHours!,enabled:false}});
 assert.equal(businessElapsed('2026-03-08T05:00:00Z','2026-03-09T04:00:00Z',full),23*hour);
 assert.equal(businessElapsed('2026-11-01T04:00:00Z','2026-11-02T05:00:00Z',full),25*hour);
});
test('forward deadline and elapsed are inverse over zones, custom days and DST weekends',()=>{
 for(const zone of ['UTC','Europe/Moscow','America/New_York','Australia/Lord_Howe','Asia/Kathmandu']){
  for(const days of [[1,2,3,4,5],[0],[2,4,6]]){
   const clock=businessClock(settings(zone,days,'08:15','17:45'));
   for(const start of ['2026-03-07T12:34:56Z','2026-10-24T23:57:41Z','2026-11-01T05:30:00Z']){
    for(const duration of [1,60001,hour+1234,27*hour])assert.equal(businessElapsed(start,businessDeadline(start,duration,clock),clock),duration);
   }
  }
 }
});
test('invalid durations, reversed intervals and pathological horizons reject explicitly',()=>{
 const clock=businessClock(settings('UTC'));
 assert.throws(()=>businessDeadline('2026-10-14T00:00:00Z',-1,clock));assert.throws(()=>businessDeadline('2026-10-14T00:00:00Z',1.5,clock));
 assert.throws(()=>businessElapsed('2026-10-15T00:00:00Z','2026-10-14T00:00:00Z',clock));
 assert.throws(()=>businessElapsed('1900-01-01T00:00:00Z','2026-10-14T00:00:00Z',clock),/период/);
});
