'use client';
import type {WorkMention} from '@/lib/work-mentions';
import './work-mentions.css';
export function MentionOptions({items,selected=-1,choose,idPrefix}:{items:WorkMention[];selected?:number;choose:(item:WorkMention)=>void;idPrefix?:string}){
 return <>{items.map((item,index)=><button type="button" id={idPrefix?idPrefix+'-'+index:undefined} role="option" tabIndex={-1} aria-selected={index===selected} key={item.kind+':'+item.id} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(item)}><span className="mention-kind" aria-hidden>{item.kind==='person'?'@':item.kind==='task'?'✓':'▱'}</span><span><strong>{item.name}</strong><small>{item.kind==='task'?'Задача':item.kind==='person'?'Сотрудник':'Проект'}{item.detail?' · '+item.detail:''}</small></span></button>)}{!items.length&&<p>Ничего не найдено</p>}</>;
}
