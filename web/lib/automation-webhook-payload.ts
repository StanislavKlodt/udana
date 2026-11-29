import {WorkError} from './database';
export type WebhookJson=string|number|boolean|null|WebhookJson[]|{[key:string]:WebhookJson};
export type WebhookPayload={data:{resource:string;action_data:Record<string,WebhookJson>}};
// Incoming data is inert JSON. Never evaluate keys or merge it into prototypes.
export function webhookPayload(raw:unknown):WebhookPayload{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>k!=='data'))throw new WorkError('Нужен объект data с resource и action_data.');
 const d=(raw as {data?:unknown}).data;
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['resource','action_data'].includes(k)))throw new WorkError('Проверьте объект data.');
 const data=d as Record<string,unknown>;
 if(typeof data.resource!=='string'||!data.resource.length||data.resource.length>200)throw new WorkError('Укажите ID задачи в data.resource.');
 const actionData=data.action_data===undefined?{}:data.action_data;
 if(!actionData||typeof actionData!=='object'||Array.isArray(actionData))throw new WorkError('action_data должен быть объектом.');
 let pairs=0;
 function walk(v:unknown,depth:number):void{
  if(v===null||typeof v==='string'||typeof v==='boolean')return;
  if(typeof v==='number'&&Number.isFinite(v))return;
  if(!v||typeof v!=='object')throw new WorkError('В запросе допустимы только значения JSON.');
  if(depth>10)throw new WorkError('В action_data не более 10 уровней вложенности.');
  if(Array.isArray(v)){for(const item of v)walk(item,depth+1);}
  else for(const value of Object.values(v)){if(++pairs>100)throw new WorkError('В action_data не более 100 пар ключ — значение.');walk(value,depth+1);}
 }
 walk(actionData,1);
 const result={data:{resource:data.resource,action_data:actionData as Record<string,WebhookJson>}};
 if(Buffer.byteLength(JSON.stringify(raw),'utf8')>256*1024)throw new WorkError('Запрос не может превышать 256 КБ.',413);
 return result;
}
export function webhookFingerprint(trigger:string,p:WebhookPayload){
 const sorted=(v:WebhookJson):WebhookJson=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
 return JSON.stringify([trigger,p.data.resource,sorted(p.data.action_data)]);
}
