'use client';
import {CheckCircle2,CalendarDays,UserRound} from 'lucide-react';
export function ProjectCreationPreview({name}:{name:string}){
 return <div className="project-create-preview" aria-hidden="true"><header><span className="preview-project-icon"/>{name?<strong>{name}</strong>:<span className="preview-bar preview-title"/>}</header><nav>{[64,72,83,66].map(w=><span key={w} className="preview-bar" style={{width:w}}/>)}</nav>{[3,1,4].map((rows,i)=><section key={i}><span className="preview-bar preview-section" style={{width:70+i*22}}/>{Array.from({length:rows},(_,j)=><div className="preview-task" key={j}><span><CheckCircle2 size={15}/><span className="preview-bar" style={{width:140+j*25}}/></span><UserRound size={18}/><span><CalendarDays size={15}/><span className="preview-bar" style={{width:43}}/></span><span><i style={{background:['#da5353','#69a46a','#658af7'][j%3]}}/></span><span><i style={{background:'#c874ed'}}/></span></div>)}</section>)}</div>;
}
