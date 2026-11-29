export class CommandError extends Error {
 constructor(message:string,public status:number,public code?:string){super(message);}
}
export class ScheduleCancelled extends Error {constructor(){super('Перенос отменён.');}}
