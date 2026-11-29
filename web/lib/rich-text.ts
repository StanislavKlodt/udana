import sanitizeHtml from 'sanitize-html';
export function cleanRichText(html:string){
 return sanitizeHtml(html,{allowedTags:['p','br','strong','b','em','i','u','s','del','ul','ol','li','blockquote','pre','code','h1','h2','h3','hr','a','mark','table','tbody','thead','tr','th','td'],allowedAttributes:{a:['href','title'],th:['colspan'],td:['colspan']},allowedSchemes:['http','https','mailto'],allowProtocolRelative:false,transformTags:{div:'p',a:sanitizeHtml.simpleTransform('a',{target:'_blank',rel:'noopener noreferrer'})}});
}
export function richTextPlain(html:string){return sanitizeHtml(html.replace(/(<p\b[^>]*>)\s*<br\s*\/?>\s*(<\/p>)/gi,'$1$2').replace(/<\/(p|li|h[123]|blockquote|tr)>/gi,'\n').replace(/<br\s*\/?>/gi,'\n'),{allowedTags:[],allowedAttributes:{}}).replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&').trim();}
