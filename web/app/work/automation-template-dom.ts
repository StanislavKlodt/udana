import {automationReferenceSchema,type AutomationReference,type AutomationTemplate,type AutomationTextFormat} from '@/lib/automation-variable-types';
import {escapeTemplateText,normalizeTemplate,templateRichHtml} from '@/lib/automation-template-rich';
type Tokens=Map<string,AutomationReference>;
export function templateTokenHtml(id:string,reference:AutomationReference,label:string){
 return `<span contenteditable="false" tabindex="0" role="button" data-variable-id="${escapeTemplateText(id)}" data-variable-style="${reference.style}" class="automation-inline-variable" aria-label="Переменная: ${escapeTemplateText(label)}">${escapeTemplateText(label)}</span><span data-variable-caret="true">&#8203;</span>`;
}
export function templateEditorHtml(template:AutomationTemplate,tokens:Tokens,label:(r:AutomationReference)=>string){
 const rendered=template.parts.map(p=>{
  if('literal' in p)return escapeTemplateText(p.literal);
  const id=crypto.randomUUID();tokens.set(id,p.reference);return templateTokenHtml(id,p.reference,label(p.reference));
 });
 return templateRichHtml(template.parts,rendered);
}
export function readTemplateDom(root:Node,tokens:Tokens):AutomationTemplate{
 const parts:AutomationTemplate['parts']=[];
 function literal(text:string,format?:AutomationTextFormat){if(text)parts.push({literal:text,...(format&&Object.keys(format).length?{format}: {})});}
 function walk(node:Node,inherited:AutomationTextFormat={}){
  if(node.nodeType===Node.TEXT_NODE){let value=node.textContent||'';if(node.parentElement?.closest('[data-variable-caret]'))value=value.replaceAll('\u200b','');literal(value,inherited);return;}
  if(node.nodeType!==Node.ELEMENT_NODE&&node.nodeType!==Node.DOCUMENT_FRAGMENT_NODE)return;
  const element=node.nodeType===Node.ELEMENT_NODE?node as HTMLElement:null,tag=element?.tagName||'';
  if(['SCRIPT','STYLE','IFRAME','OBJECT','SVG','IMG','INPUT','BUTTON'].includes(tag))return;
  const own=element?.dataset.variableId&&tokens.get(element.dataset.variableId);
  if(own){const reference=automationReferenceSchema.parse({...own,style:element!.dataset.variableStyle||own.style});parts.push({reference,...(Object.keys(inherited).length?{format:{...inherited,href:undefined}}:{})});return;}
  if(tag==='BR'){literal('\n',inherited);return;}
  const format={...inherited},mark=({B:'bold',STRONG:'bold',I:'italic',EM:'italic',U:'underline',S:'strike',STRIKE:'strike',DEL:'strike',CODE:'code'} as Record<string,NonNullable<AutomationTextFormat['marks']>[number]>)[tag];
  if(mark)format.marks=[...new Set([...(format.marks||[]),mark])];
  if(tag==='A')try{const url=new URL(element!.getAttribute('href')||'');if(['http:','https:','mailto:'].includes(url.protocol)&&!url.username&&!url.password)format.href=url.href;}catch{/* Invalid clipboard links become plain text. */}
  if(tag==='LI')format.block=element?.parentElement?.tagName==='OL'?'number':'bullet';
  if(tag==='BLOCKQUOTE')format.block='quote';
  if(tag==='PRE')format.block='pre';
  if(['H1','H2','H3'].includes(tag))format.block=tag.toLowerCase() as 'h1'|'h2'|'h3';
  for(const child of node.childNodes)walk(child,format);
  if(['DIV','P','LI','BLOCKQUOTE','PRE','H1','H2','H3','TR'].includes(tag)){const last=parts.at(-1);if(!last||!('literal' in last)||!last.literal.endsWith('\n'))literal('\n',format);}
 }
 // The wrapper itself isn't a paragraph; its children encode document blocks.
 for(const child of root.childNodes)walk(child);
 const last=parts.at(-1);if(last&&'literal' in last&&last.literal.endsWith('\n')){last.literal=last.literal.slice(0,-1);if(!last.literal)parts.pop();}
 return normalizeTemplate(parts);
}
export function templateHasFormatting(template:AutomationTemplate){return template.parts.some(p=>p.format&&Object.values(p.format).some(v=>v!==undefined));}
