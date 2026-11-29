import type {AutomationTextFormat,AutomationTemplate} from './automation-variable-types';
export const escapeTemplateText=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function templateInlineHtml(html:string,format?:AutomationTextFormat){
 for(const mark of format?.marks||[]){const tag={bold:'strong',italic:'em',underline:'u',strike:'s',code:'code'}[mark];html=`<${tag}>${html}</${tag}>`;}
 if(format?.href&&!html.includes('<a '))html=`<a href="${escapeTemplateText(format.href)}">${html}</a>`;
 return html;
}
export function templateRichHtml(parts:AutomationTemplate['parts'],resolved:string[]){
 const lines:{kind:NonNullable<AutomationTextFormat['block']>;html:string}[]=[],current:string[]=[];let kind:NonNullable<AutomationTextFormat['block']>='paragraph';
 const flush=()=>{lines.push({kind,html:current.join('')});current.length=0;kind='paragraph';};
 parts.forEach((part,index)=>{
  const chunks='literal' in part?part.literal.split('\n'):null;
  if(chunks)chunks.forEach((chunk,n)=>{if(!current.length)kind=part.format?.block||'paragraph';if(chunk)current.push(templateInlineHtml(escapeTemplateText(chunk),part.format));if(n<chunks.length-1)flush();});
  else{if(!current.length)kind=part.format?.block||'paragraph';current.push(templateInlineHtml(resolved[index].replaceAll('\n','<br>'),part.format));}
 });
 if(current.length||!lines.length)flush();
 let html='',group='',count=0;
 for(const line of lines){
  const next=line.kind==='bullet'?'ul':line.kind==='number'?'ol':line.kind==='quote'?'blockquote':line.kind==='pre'?'pre':'';
  if(group!==next){if(group)html+='</'+group+'>';if(next)html+='<'+next+'>';group=next;count=0;}
  if(next==='pre')html+=(count?'\n':'')+line.html;
  else{const tag=next==='ul'||next==='ol'?'li':line.kind.startsWith('h')?line.kind:'p';html+=`<${tag}>${line.html||'<br>'}</${tag}>`;}
  count++;
 }
 return html+(group?'</'+group+'>':'');
}
export function normalizeTemplate(parts:AutomationTemplate['parts']):AutomationTemplate{
 const result:AutomationTemplate['parts']=[];
 for(const part of parts){const previous=result.at(-1);if('literal' in part&&previous&&'literal' in previous&&JSON.stringify(previous.format)===JSON.stringify(part.format))previous.literal+=part.literal;else result.push(structuredClone(part));}
 return {parts:result.length?result:[{literal:''}]};
}
