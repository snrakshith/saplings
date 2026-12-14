// Spreadsheet-safe UTF-8 CSV: quote all cells, neutralize formula prefixes.
export function csvCell(value:unknown):string {
 const text=String(value??'');
 const safe=/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)?"'"+text:text;
 return '"'+safe.replaceAll('"','""')+'"';
}
export function csvRows(rows:unknown[][]):string {return rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';}
