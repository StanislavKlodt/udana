import {taskTimerSchema,type TaskTimer} from './task-timer';
export type ClientTimerRecord={task:string;field:string;project:string;timer:TaskTimer;observedAt?:string;receivedAt?:number;view:{state:TaskTimer['state'];remaining:number;deadline:string|null;outsideWorkHours:boolean}};
export type TimerClientSnapshot={records:ClientTimerRecord[];serverNow:string|null;receivedAt:number;loading:boolean;error:string};
export type TaskTimerReply={records?:ClientTimerRecord[];now?:string;accountId:string;record?:ClientTimerRecord};
type Transport=(input?:Record<string,unknown>)=>Promise<TaskTimerReply>;
export class TaskTimerClient{
 private snapshot:TimerClientSnapshot={records:[],serverNow:null,receivedAt:0,loading:true,error:''};
 private listeners=new Set<()=>void>();private revision=0;private flight:Promise<void>|null=null;private disposed=false;
 constructor(readonly account:string,private transport:Transport){}
 subscribe=(listen:()=>void)=>{this.listeners.add(listen);return()=>{this.listeners.delete(listen);};};
 getSnapshot=()=>this.snapshot;
 private publish(next:TimerClientSnapshot){if(this.disposed)return;this.snapshot=next;this.listeners.forEach(l=>l());}
 async refresh(){
  if(this.flight)return this.flight;const revision=this.revision;
  this.flight=(async()=>{try{
   const reply=await this.transport();if(reply.accountId!==this.account)throw Error('Вход в аккаунт изменился. Откройте Udana заново.');
   if(!Array.isArray(reply.records)||!reply.now||!Number.isFinite(Date.parse(reply.now)))throw Error('Не удалось прочитать таймеры.');
   for(const record of reply.records)taskTimerSchema.parse(record.timer);
   if(revision!==this.revision||this.disposed)return;
   const receivedAt=Date.now();this.publish({records:reply.records.map(r=>({...r,observedAt:reply.now,receivedAt})),serverNow:reply.now,receivedAt,loading:false,error:''});
  }catch(e){if(revision===this.revision)this.publish({...this.snapshot,loading:false,error:e instanceof Error?e.message:'Таймеры недоступны.'});}finally{this.flight=null;}})();
  return this.flight;
 }
 async execute(input:Record<string,unknown>){
  this.revision++;try{
   const reply=await this.transport(input);if(reply.accountId!==this.account)throw Error('Вход в аккаунт изменился. Откройте Udana заново.');
   if(!reply.record||!reply.now||!reply.record.view)throw Error('Не удалось подтвердить действие таймера.');taskTimerSchema.parse(reply.record.timer);
   const observed={...reply.record,observedAt:reply.now,receivedAt:Date.now()};
   this.revision++;const records=this.snapshot.records.filter(r=>r.task!==reply.record!.task||r.field!==reply.record!.field);
   // A receipt may replay an older successful command. Always fetch present state,
   // rather than replacing a colleague's newer revision with the old receipt.
   const current=this.snapshot.records.find(r=>r.task===reply.record!.task&&r.field===reply.record!.field);
   this.publish({...this.snapshot,records:[...records,current&&current.timer.version>reply.record.timer.version?current:observed],error:''});
   if(this.flight)await this.flight;await this.refresh();return reply.record;
  }catch(e){if(this.flight)await this.flight;await this.refresh();throw e;}
 }
 dispose(){this.disposed=true;this.revision++;this.listeners.clear();}
}
