'use client';
import {useRef,type ReactNode} from 'react';
export function ColumnHeader({label,width,preview,save,children}:{label:string;width?:number;preview?:(n:number)=>void;save?:(n:number)=>void;children?:ReactNode}){
 const start=useRef<{x:number;width:number;current:number}|null>(null);
 const clamp=(n:number)=>Math.round(Math.max(80,Math.min(1600,n)));
 return <th>{children||<span>{label}</span>}{save&&<span className="column-resize-handle" role="separator" tabIndex={0} aria-label={'Ширина столбца '+label} aria-orientation="vertical" aria-valuemin={80} aria-valuemax={1600} aria-valuenow={width}
 onPointerDown={e=>{e.preventDefault();const w=width||e.currentTarget.parentElement!.getBoundingClientRect().width;start.current={x:e.clientX,width:w,current:w};e.currentTarget.setPointerCapture(e.pointerId);}}
 onPointerMove={e=>{if(start.current){start.current.current=clamp(start.current.width+e.clientX-start.current.x);preview?.(start.current.current);}}}
 onPointerUp={e=>{if(start.current){save(start.current.current);start.current=null;e.currentTarget.releasePointerCapture(e.pointerId);}}}
 onPointerCancel={()=>{if(start.current){preview?.(start.current.width);start.current=null;}}}
 onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();save(clamp((width||e.currentTarget.parentElement!.getBoundingClientRect().width)+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?50:10)));}}}/>}</th>;
}
