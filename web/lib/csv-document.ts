export class CsvError extends Error{}
export type CsvDocument={headers:string[];rows:string[][];delimiter:string};
const maxColumns=200,maxCells=1_000_000;
function readRows(text:string,delimiter:string,maxRows:number){
 const result:string[][]=[];let row:string[]=[],value='',quoted=false,closed=false,started=false;
 const cell=()=>{row.push(value);value='';closed=false;started=false;if(row.length>maxColumns)throw new CsvError('В CSV больше200 колонок.');};
 const record=()=>{cell();if(row.some(v=>v!==''))result.push(row);row=[];if(result.length>maxRows+1)throw new CsvError('В одном CSV можно импортировать до '+maxRows+' строк данных.');};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else {quoted=false;closed=true;}}else value+=c;}
  else if(c===delimiter)cell();else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;record();}
  else if(c==='"'&&!started&&!value){quoted=true;started=true;}
  else {if(closed)throw new CsvError('После закрывающей кавычки ожидается разделитель или новая строка.');if(c==='"')throw new CsvError('Кавычка внутри ячейки должна быть удвоена.');value+=c;started=true;}
  if(value.length>30000)throw new CsvError('В одной ячейке больше30 000 символов.');
 }
 if(quoted)throw new CsvError('В CSV не закрыта кавычка.');if(value||row.length||closed)record();return result;
}
export function parseCsv(text:string,separator:'auto'|','|';'|'\t'='auto',limits={rows:20000,characters:5_000_000}):CsvDocument{
 if(text.length>limits.characters)throw new CsvError('CSV превышает допустимый размер: '+limits.characters+' символов.');if(text.includes('\0'))throw new CsvError('Файл содержит нулевые символы. Выберите текстовый CSV и правильную кодировку.');
 text=text.replace(/^\ufeff/,'');
 let delimiter:string=separator;
 if(separator==='auto'){
  // Count only the first record's separators outside quoted cells.
  const counts=new Map([[',',0],[';',0],['\t',0]]);let quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"')i++;else quoted=!quoted;}if(!quoted){if(c==='\r'||c==='\n')break;if(counts.has(c))counts.set(c,counts.get(c)!+1);}}
  delimiter=[...counts].sort((a,b)=>b[1]-a[1])[0][0];
 }
 const records=readRows(text,delimiter,limits.rows);if(!records.length)throw new CsvError('CSV пуст.');
 const headers=records[0].map((h,i)=>h.trim()||'Колонка '+(i+1)),rows=records.slice(1);if(!rows.length)throw new CsvError('В CSV есть только заголовки.');
 if(headers.length*(rows.length+1)>maxCells)throw new CsvError('В CSV больше1млн ячеек.');
 for(const [index,row] of rows.entries()){if(row.length>headers.length)throw new CsvError('В строке'+(index+2)+' больше ячеек, чем в заголовке.');while(row.length<headers.length)row.push('');}
 return {headers:headers.some(h=>['Work Parent ID','Work Time CSV'].includes(h))?headers.map(h=>workCsvText(h,true)):headers,rows,delimiter};
}
// Udana CSV protects spreadsheet formulas and literal apostrophes. Decode only
// when the file is identified as a Udana export; arbitrary CSV text is untouched.
export function workCsvText(text:string,work:boolean){return work&&text.startsWith("'")&&(text[1]==="'"||/^[\s]*[=+@-]/.test(text.slice(1)))?text.slice(1):text;}
