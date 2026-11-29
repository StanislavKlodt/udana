'use client';
const tags=new Set(['p','br','strong','b','em','i','u','s','del','ul','ol','li','blockquote','pre','code','h1','h2','h3','hr','a','mark','table','tbody','thead','tr','th','td']);
const discard=new Set(['script','style','iframe','object','embed','svg','math','template']);
/** Restore local rich text through an inert template, never live HTML. */
export function safeDraftHtml(html:string){
 if(typeof document==='undefined')return '';
 const root=document.createElement('template');root.innerHTML=html;
 function visit(parent:Pick<Node,'childNodes'>){
  for(const child of Array.from(parent.childNodes)){
   if(!(child instanceof Element))continue;
   const name=child.tagName.toLowerCase();if(discard.has(name)){child.remove();continue;}
   visit(child);
   if(!tags.has(name)&&name!=='div'){child.replaceWith(...Array.from(child.childNodes));continue;}
   const clean=document.createElement(name==='div'?'p':name);
   if(name==='a'){
    const href=child.getAttribute('href')?.trim(),title=child.getAttribute('title');
    if(href&&!href.startsWith('//')){try{const url=new URL(href,location.origin);if(['http:','https:','mailto:'].includes(url.protocol))clean.setAttribute('href',href);}catch{}}
    if(title)clean.setAttribute('title',title);clean.setAttribute('target','_blank');clean.setAttribute('rel','noopener noreferrer');
   }
   if(['th','td'].includes(name)){const span=child.getAttribute('colspan');if(span&&/^\d{1,3}$/.test(span))clean.setAttribute('colspan',span);}
   for(const node of Array.from(child.childNodes))clean.appendChild(node);child.replaceWith(clean);
  }
 }
 visit(root.content);return root.innerHTML;
}
