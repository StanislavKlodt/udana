import type {TaskTimerReply} from './task-timer-client';
export class TimerRequestError extends Error{constructor(message:string,readonly status:number){super(message);}}
export async function readTaskTimerReply(response:Response):Promise<TaskTimerReply>{
 let body:TaskTimerReply&{error?:string};
 try{body=await response.json();}catch{throw Error('Связь с сервером прервалась. Повторите действие.');}
 if(!response.ok)throw new TimerRequestError(body.error||'Таймер недоступен.',response.status);
 return body;
}
