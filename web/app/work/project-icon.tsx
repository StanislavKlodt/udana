import type {Project} from '@/lib/work-types';
import {FolderClosed} from 'lucide-react';
import logos from './project-logos.json';
export function ProjectIcon({project,small=false}:{project:Project;small?:boolean}){
 const image=(logos as Record<string,string>)[project.id];
 return <span className={'project-icon'+(small?' small':'')} style={{background:image?'transparent':project.color}}>{image?<img src={image} alt=""/>:<FolderClosed size={small?14:22}/>}</span>;
}
