export type ExportCell=string|number|boolean|null;
export type ExportTable={headers:string[];rows:ExportCell[][]};
export function tableCsv(table:ExportTable){
 const quote=(value:ExportCell)=>{let s=value===null?'':String(value);if(typeof value==='string'&&(/^'/.test(s)||/^[\s]*[=+@-]/.test(s)))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return '\ufeff'+[table.headers,...table.rows].map(row=>row.map(quote).join(',')).join('\r\n');
}
export async function tableXlsx(table:ExportTable){
 const {default:ExcelJS}=await import('exceljs');const workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet('Tasks');
 sheet.addRow(table.headers);for(const row of table.rows)sheet.addRow(row);
 sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];
 sheet.columns.forEach((column,i)=>{column.width=Math.min(60,Math.max(18,table.headers[i].length+2));});
 if(table.headers.length)sheet.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,table.rows.length+1),column:table.headers.length}};
 return new Uint8Array(await workbook.xlsx.writeBuffer());
}
