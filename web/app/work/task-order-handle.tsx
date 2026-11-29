'use client';
import {GripVertical,ArrowUp,ArrowDown} from 'lucide-react';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {Pick} from './ui';
import type {Section} from '@/lib/work-types';
export const taskDragType='application/x-work-task';
export function TaskOrderHandle({scope,id,title,up,down,disabled,sections,sectionId,moveSection}:{scope:string;id:string;title:string;up?:()=>void;down?:()=>void;disabled:boolean;sections?:Section[];sectionId?:string;moveSection?:(id:string)=>void}){
 return <Popover><PopoverTrigger aria-label={'Переместить задачу '+title} className="task-order-handle" draggable={!disabled} onDragStart={e=>{e.dataTransfer.setData(taskDragType,JSON.stringify({scope,id}));e.dataTransfer.effectAllowed='move';}} disabled={disabled}><GripVertical size={14}/></PopoverTrigger><PopoverContent align="start" className="task-order-popup"><strong>Переместить задачу</strong><button disabled={!up||disabled} onClick={up}><ArrowUp size={14}/>Выше</button><button disabled={!down||disabled} onClick={down}><ArrowDown size={14}/>Ниже</button>{!!sections?.length&&moveSection&&<label>Раздел<Pick label="Переместить в раздел" value={sectionId||''} items={sections.map(s=>[s.id,s.name])} onChange={moveSection}/></label>}</PopoverContent></Popover>;
}
