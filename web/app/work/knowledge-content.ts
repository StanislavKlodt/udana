export const knowledgeTemplates=[
 {id:'scratch',name:'Мои заметки',html:'<h1>Мои заметки</h1><h2>Идеи</h2><p>Запишите идеи, к которым хотите вернуться.</p><h2>Нужно сделать</h2><ul><li>Первый шаг</li></ul><h2>Полезные ссылки</h2><p>Ссылки и материалы.</p>'},
 {id:'week',name:'Недельный план',html:'<h1>Недельный план</h1><h2>Приоритеты недели</h2><ul><li>Главный результат</li></ul><h2>План работы</h2><table><tbody><tr><th>Задача</th><th>Ответственный</th><th>Срок</th></tr><tr><td>Первый шаг</td><td>Участник</td><td>Дата</td></tr></tbody></table><h2>Итоги недели</h2><p>Что получилось и что перенести дальше.</p>'},
 {id:'meeting',name:'Заметки встречи',html:'<h1>Заметки встречи</h1><p>Дата и участники:</p><h2>Повестка</h2><ul><li>Что обсудить</li></ul><h2>Решения</h2><p>О чём договорились.</p><h2>Следующие шаги</h2><table><tbody><tr><th>Действие</th><th>Ответственный</th><th>Срок</th></tr><tr><td>Первый шаг</td><td>Участник</td><td>Дата</td></tr></tbody></table>'},
 {id:'resources',name:'Основные ресурсы',html:'<h1>Основные ресурсы</h1><h2>Начало работы</h2><p>Что нужно знать новому участнику команды.</p><h2>Инструкции</h2><ul><li>Название инструкции и ссылка</li></ul><h2>Файлы и инструменты</h2><p>Прикрепите материалы в разделе вложений ниже.</p><h2>Контакты</h2><p>К кому обращаться по вопросам.</p>'},
] as const;

// Search rendered text across formatting boundaries, without rewriting the saved HTML.
export function pageTextMatches(root:HTMLElement,query:string,limit=2000):Range[]{
 if(!query.trim())return [];
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),parts:{node:Text;start:number;end:number}[]=[];
 let text='',node:Node|null,previousBlock:Element|null=null;
 while((node=walker.nextNode())){const block=node.parentElement?.closest('p,div,h1,h2,h3,li,blockquote,pre,td,th')||null;if(parts.length&&block!==previousBlock)text+='\n';const value=node.textContent||'';parts.push({node:node as Text,start:text.length,end:text.length+value.length});text+=value;previousBlock=block;}
 const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu'),ranges:Range[]=[];
 let match:RegExpExecArray|null;
 while(ranges.length<limit&&(match=pattern.exec(text))){
  const index=match.index,end=index+match[0].length,first=parts.find(p=>p.end>index),last=parts.find(p=>p.start<end&&p.end>=end);
  if(first&&last){const range=document.createRange();range.setStart(first.node,index-first.start);range.setEnd(last.node,end-last.start);ranges.push(range);}
 }
 return ranges;
}
