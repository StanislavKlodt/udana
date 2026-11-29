import type {CustomField,CustomValue} from './work-types';
export const supportsFieldNotifications=(field:Pick<CustomField,'type'>)=>['enum','multi_enum'].includes(field.type);
export function normalizeFieldNotifications(field:CustomField):CustomField{return {...field,notifyChanges:supportsFieldNotifications(field)&&!!field.notifyChanges};}
export function shouldNotifyField(field:CustomField|undefined,before:CustomValue|undefined,after:CustomValue){
 if(!field||!supportsFieldNotifications(field)||!field.notifyChanges)return false;
 const values=(value:CustomValue|undefined)=>value==null||value===''?[]:Array.isArray(value)?value:[String(value)];
 const old=new Set(values(before)),next=new Set(values(after));
 return old.size!==next.size||[...old].some(v=>!next.has(v));
}
