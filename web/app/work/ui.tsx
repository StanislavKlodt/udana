'use client';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from '@/components/ui/select';
import {Check} from 'lucide-react';
import type {Member} from '@/lib/work-types';
export function Pick({value,onChange,items,label}:{value:string;onChange:(v:string)=>void;items:[string,string][];label:string}){return <Select value={value||'none'} onValueChange={onChange}><SelectTrigger aria-label={label} className="pick"><SelectValue/></SelectTrigger><SelectContent>{items.map(([v,l])=><SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>;}
export function Tick({checked,onChange,label}:{checked:boolean;onChange:()=>void;label:string}){return <button type="button" role="checkbox" className="task-check" aria-checked={checked} data-state={checked?'checked':'unchecked'} onClick={onChange} aria-label={label}><Check aria-hidden="true" size={11}/></button>;}
export function Avatar({member,size}:{member?:Member;size?:number}){
 return <span className="avatar" title={member?.name||'Не назначено'} style={{flex:'0 0 auto',...(size?{width:size,height:size,fontSize:size*.38}:{})}}>{member?.name.trim().slice(0,2)||'—'}</span>;
}
export function localDay(date=new Date()){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
export function dueLabel(date:string|null){if(!date)return '';if(date===localDay())return 'сегодня';const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);if(date===localDay(tomorrow))return 'завтра';return new Date(date+'T12:00:00').toLocaleDateString('ru',{day:'numeric',month:'short'}).replace('сент.','сен').replace(/\.$/,'');}
export function Empty({title,detail,children}:{title:string;detail?:string;children?:React.ReactNode}){return <div className="empty-state"><span className="empty-mark">✓</span><h3>{title}</h3>{detail&&<p>{detail}</p>}{children}</div>;}
