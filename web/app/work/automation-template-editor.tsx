'use client';
import {forwardRef,useEffect,useImperativeHandle,useRef,useState,type ClipboardEvent} from 'react';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {automationTemplateSchema,type AutomationReference,type AutomationTemplate,type AutomationBindingTarget} from '@/lib/automation-variable-types';
import {automationStyleLabels,variableStyles} from '@/lib/automation-variable-options';
import {escapeTemplateText} from '@/lib/automation-template-rich';
import {readTemplateDom,templateEditorHtml,templateTokenHtml} from './automation-template-dom';
export type AutomationTemplateEditorHandle={remember:()=>void;insert:(r:AutomationReference)=>void};
export const AutomationTemplateEditor=forwardRef<AutomationTemplateEditorHandle,{template:AutomationTemplate;change:(template:AutomationTemplate)=>void;label:string;describe:(r:AutomationReference)=>string;target:AutomationBindingTarget;rich:boolean;maxLength:number}>(function AutomationTemplateEditor({template,change,label,describe,target,rich,maxLength},ref){
 const root=useRef<HTMLDivElement>(null),selection=useRef<Range|null>(null),tokens=useRef(new Map<string,AutomationReference>()),echo=useRef(''),composing=useRef(false);
 const [error,setError]=useState(''),[selected,setSelected]=useState<string|null>(null),[href,setHref]=useState(''),[linkOpen,setLinkOpen]=useState(false);
 const remember=()=>{const s=window.getSelection();if(s?.rangeCount&&root.current?.contains(s.getRangeAt(0).commonAncestorContainer))selection.current=s.getRangeAt(0).cloneRange();};
 const restore=()=>{
  const area=root.current;if(!area)return;area.focus();const s=window.getSelection(),saved=selection.current,range=saved&&area.contains(saved.commonAncestorContainer)?saved.cloneRange():document.createRange();
  if(!saved||!area.contains(saved.commonAncestorContainer)){range.selectNodeContents(area);range.collapse(false);}
  if(range.collapsed&&range.startContainer.nodeType===Node.ELEMENT_NODE&&range.startOffset>0){
   let last=range.startContainer.childNodes[range.startOffset-1];while(last.lastChild&&!(last instanceof HTMLElement&&last.contentEditable==='false'))last=last.lastChild;
   if(last.nodeType===Node.TEXT_NODE){range.setStart(last,last.textContent?.length||0);range.collapse(true);}
  }
  s?.removeAllRanges();s?.addRange(range);if(range.collapsed)s?.collapse(range.startContainer,range.startOffset);
 };
 function emit(){
  if(composing.current||!root.current)return;
  // Chromium can retain an empty wrapper before a pasted block. Real blank lines contain a BR.
  while(root.current.childNodes.length>1&&root.current.firstChild instanceof HTMLParagraphElement&&!root.current.firstChild.childNodes.length)root.current.firstChild.remove();
  try{const value=readTemplateDom(root.current,tokens.current);echo.current=JSON.stringify(value);change(value);remember();if(!automationTemplateSchema.safeParse(value).success)throw Error('Слишком много элементов или некорректное форматирование.');if(value.parts.reduce((n,p)=>n+('literal' in p?p.literal.length:0),0)>maxLength)throw Error('Текст слишком длинный.');setError('');}catch(e){setError(e instanceof Error?e.message:'Не удалось прочитать текст.');}
 }
 const apply=(command:string,value?:string)=>{restore();const area=root.current;if(command==='insertHTML'&&area&&!area.textContent?.replaceAll('\u200b','')&&!area.querySelector('[data-variable-id]')){const range=document.createRange();range.selectNodeContents(area);const s=window.getSelection();s?.removeAllRanges();s?.addRange(range);}document.execCommand(command,false,value);emit();};
 const pasteTemplate=(value:AutomationTemplate)=>{let html=templateEditorHtml(value,tokens.current,describe);if(html.startsWith('<p>')&&html.endsWith('</p>')&&(html.match(/<p>/g)||[]).length===1)html=html.slice(3,-4);apply('insertHTML',html);};
 function copySelection(e:ClipboardEvent<HTMLDivElement>,cut=false){
  const s=window.getSelection();if(!s?.rangeCount||s.isCollapsed||!root.current?.contains(s.getRangeAt(0).commonAncestorContainer))return;
  const range=s.getRangeAt(0),parsed=readTemplateDom(range.cloneContents(),tokens.current);e.preventDefault();
  e.clipboardData.setData('application/x-work-automation-template',JSON.stringify(parsed));e.clipboardData.setData('text/plain',parsed.parts.map(p=>'literal' in p?p.literal:describe(p.reference)).join(''));
  if(cut){selection.current=range.cloneRange();apply('delete');}
 }
 useEffect(()=>{
  if(!root.current||composing.current)return;const serialized=JSON.stringify(template);
  if(echo.current!==serialized){root.current.innerHTML=templateEditorHtml(template,tokens.current,describe);echo.current=serialized;selection.current=null;}
  for(const element of root.current.querySelectorAll<HTMLElement>('[data-variable-id]')){const reference=tokens.current.get(element.dataset.variableId!);if(reference){const text=describe(reference)+(element.dataset.variableStyle!=='default'?' · '+automationStyleLabels[element.dataset.variableStyle!]:'');if(element.textContent!==text)element.textContent=text;element.setAttribute('aria-label','Переменная: '+text);}}
 },[template,describe]);
 useImperativeHandle(ref,()=>({remember,insert:r=>{
  restore();const s=window.getSelection(),range=s?.rangeCount?s.getRangeAt(0):null;
  if(range?.collapsed){const marker=document.createElement('span');marker.dataset.variableCaret='true';marker.textContent='\u200b';range.insertNode(marker);range.setStart(marker.firstChild!,0);range.collapse(true);s?.removeAllRanges();s?.addRange(range);}
  const id=crypto.randomUUID();tokens.current.set(id,r);document.execCommand('insertHTML',false,templateTokenHtml(id,r,describe(r)));emit();
 }}));
 const chosen=selected?tokens.current.get(selected):undefined;
 function edit(style:AutomationReference['style']|null){
  const element=root.current?.querySelector<HTMLElement>('[data-variable-id="'+selected+'"]');if(!element||!chosen)return;
  const range=document.createRange();range.selectNode(element);if(element.nextElementSibling?.hasAttribute('data-variable-caret'))range.setEndAfter(element.nextElementSibling);selection.current=range;restore();document.execCommand('insertHTML',false,style?templateTokenHtml(selected!,{...chosen,style},describe(chosen)+' · '+automationStyleLabels[style]):'');emit();setSelected(null);
 }
 return <div className="automation-template-container"><div className="automation-template-editor" ref={root} role="textbox" aria-label={label} aria-multiline="true" aria-invalid={!!error} contentEditable suppressContentEditableWarning onInput={emit} onKeyUp={remember} onMouseUp={remember} onBlur={remember} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;emit();}}
 onClick={e=>{const element=(e.target as HTMLElement).closest<HTMLElement>('[data-variable-id]');if(element&&root.current?.contains(element)){remember();setSelected(element.dataset.variableId!);}}}
 onKeyDown={e=>{const element=(e.target as HTMLElement).closest<HTMLElement>('[data-variable-id]');if(element&&(e.key==='Enter'||e.key===' ')){e.preventDefault();setSelected(element.dataset.variableId!);}if(e.key==='Escape')setSelected(null);}}
 onPaste={e=>{e.preventDefault();remember();try{
  const custom=e.clipboardData.getData('application/x-work-automation-template'),html=e.clipboardData.getData('text/html'),text=e.clipboardData.getData('text/plain');
  if(custom){const parsed=automationTemplateSchema.parse(JSON.parse(custom));if(!rich)parsed.parts=parsed.parts.map(p=>'literal' in p?{literal:p.literal}:{reference:p.reference});pasteTemplate(parsed);}
  else if(rich&&html){if(html.length>150000)throw Error('Вставленный текст слишком длинный.');const doc=new DOMParser().parseFromString(html,'text/html'),parsed=readTemplateDom(doc.body,new Map());automationTemplateSchema.parse(parsed);pasteTemplate(parsed);}
  else{if(text.length>maxLength)throw Error('Вставленный текст слишком длинный.');apply('insertHTML',text.split('\n').map(escapeTemplateText).join('<br>'));}
 }catch(err){setError(err instanceof Error?err.message:'Не удалось вставить текст.');}}}
 onCopy={e=>copySelection(e)} onCut={e=>copySelection(e,true)}
 />
 <div className="automation-template-toolbar" onMouseDown={e=>e.preventDefault()}><button type="button" aria-label={'Отменить ввод · '+label} onClick={()=>apply('undo')}>↶</button><button type="button" aria-label={'Вернуть ввод · '+label} onClick={()=>apply('redo')}>↷</button>{rich&&<>{[['bold','Полужирный','B'],['italic','Курсив','I'],['underline','Подчёркнутый','U'],['strikeThrough','Зачёркнутый','S'],['insertUnorderedList','Маркированный список','•'],['insertOrderedList','Нумерованный список','1.']].map(([command,name,symbol])=><button key={command} type="button" aria-label={name+' · '+label} title={name} onClick={()=>apply(command)}>{symbol}</button>)}<button type="button" onClick={()=>apply('formatBlock','blockquote')}>Цитата</button><button type="button" onClick={()=>apply('formatBlock','pre')}>Код</button><select aria-label={'Стиль абзаца · '+label} defaultValue="p" onChange={e=>apply('formatBlock',e.target.value)}><option value="p">Обычный текст</option><option value="h1">Заголовок 1</option><option value="h2">Заголовок 2</option><option value="h3">Заголовок 3</option></select><Popover open={linkOpen} onOpenChange={v=>{remember();setLinkOpen(v);}}><PopoverTrigger type="button">Ссылка</PopoverTrigger><PopoverContent className="automation-variable-menu"><label>Адрес ссылки<input aria-label={'Адрес ссылки · '+label} value={href} onChange={e=>setHref(e.target.value)}/></label><button type="button" onClick={()=>{try{const url=new URL(href);if(!['https:','http:','mailto:'].includes(url.protocol)||url.username||url.password)throw Error();apply('createLink',url.href);setLinkOpen(false);setHref('');}catch{setError('Укажите безопасную ссылку.');}}}>Добавить ссылку</button></PopoverContent></Popover></>}</div>
 {error&&<p role="alert">{error}</p>}
 <Popover open={!!chosen} onOpenChange={open=>!open&&setSelected(null)}><PopoverTrigger asChild><button type="button" hidden={!chosen} className="automation-variable-format-anchor">Отображение переменной</button></PopoverTrigger><PopoverContent className="automation-variable-menu">{chosen&&<><strong>{describe(chosen)}</strong>{variableStyles(chosen,target).map(style=><button type="button" key={style} onClick={()=>edit(style as AutomationReference['style'])}>{automationStyleLabels[style]}</button>)}<button type="button" onClick={()=>edit(null)}>Убрать переменную</button></>}</PopoverContent></Popover>
 </div>;
});
