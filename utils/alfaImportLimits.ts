export const ALFA_MAX_FILE_BYTES=25*1024*1024;
export const ALFA_MAX_SHEET_ROWS=100_000;
export const ALFA_MAX_SHEET_COLUMNS=128;
export const ALFA_MAX_TOTAL_CELLS=2_000_000;
export const ALFA_MAX_SHEETS=32;
export const IMPORT_PAGE_SIZE=100;
export function assertAlfaFileSize(bytes:number){
 if(!Number.isSafeInteger(bytes)||bytes<=0)throw new Error('Выписка пуста');
 if(bytes>ALFA_MAX_FILE_BYTES)throw new Error('Файл превышает 25 МБ. Разделите выписку на непересекающиеся периоды.');
}
export function assertAlfaSheetRange(rows:number,columns:number,usedCells:number){
 const cells=rows*columns;
 if(!Number.isSafeInteger(rows)||!Number.isSafeInteger(columns)||rows<1||columns<1||rows>ALFA_MAX_SHEET_ROWS||columns>ALFA_MAX_SHEET_COLUMNS||usedCells+cells>ALFA_MAX_TOTAL_CELLS)throw new Error('Слишком большой диапазон выписки. Разделите её на непересекающиеся периоды.');
 return usedCells+cells;
}
export function importPageWindow(total:number,requested:number){
 const pages=Math.max(1,Math.ceil(total/IMPORT_PAGE_SIZE));
 const page=Math.min(pages-1,Math.max(0,Math.trunc(requested)||0));
 const start=page*IMPORT_PAGE_SIZE;
 return {page,pages,start,end:Math.min(start+IMPORT_PAGE_SIZE,total)};
}
