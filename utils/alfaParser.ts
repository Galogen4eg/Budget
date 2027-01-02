
import * as XLSX from 'xlsx';
import { Transaction, AppSettings, LearnedRule, Category } from '../types';
import { getSmartCategory, cleanMerchantName } from './categorizer';
import { classifyAlfaDirection } from './alfaDirection';
import { findAlfaHeaderRow, normalizeAlfaHeader, findAlfaTypeColumn } from './alfaHeaders';
import { alfaOperationId } from './alfaIdentity';
import { planAlfaDuplicates } from './alfaDuplicates';
import {assertNoAlfaFormatConflicts} from './alfaFormatConflicts';
import {assertAlfaFileSize,assertAlfaSheetRange,ALFA_MAX_SHEETS} from './alfaImportLimits';
import { analyzeTransaction, matchMerchantBrand } from './analyzerHelper';
import { isCategoryForType } from './categoryCatalog';
import { isEligibleForImport } from './importSafety';
import {isAlfaOwnAccountText,isExactAlfaOwnTransfer,matchesAlfaMainStatement,assertAlfaStatementSource,type AlfaSavingsContext} from './alfaSavingsRule';
import { newAlfaReport, AlfaStatementRowsError, parseAlfaDate, parseAlfaAmount, rowIsBlank, isAlfaServiceRow, isVerifiedEmptyAlfaSheets, type AlfaParseReport } from './alfaRowValidation';

export const parseAlfaStatement = (
  file: File, 
  mapping: AppSettings['alfaMapping'],
  defaultMemberId: string,
  learnedRules: LearnedRule[] = [],
  categories: Category[],
  existingTransactions: Transaction[] = [],
  onReport?: (report:AlfaParseReport)=>void,
  allowVerifiedEmpty = false,
  autoSavings?:AlfaSavingsContext,
  sourceSettings:AlfaSavingsContext|undefined=autoSavings
): Promise<Transaction[]> => {
  return new Promise((resolve, reject) => {
    assertAlfaFileSize(file.size);

    const reader = new FileReader();
    
    reader.onload = async (e) => {
      try {
        const data = e.target?.result;
        if (!data) throw new Error("Не удалось прочитать файл");

        const workbook = XLSX.read(data, { 
          type: 'array', 
          cellDates: true, 
          dateNF: 'dd.mm.yyyy',
          cellText: false,
          cellNF: true
        });

        let allParsedTransactions: Transaction[] = [];
        const bankIdentities: Pick<Transaction,'id'|'date'|'amount'|'type'|'rawNote'|'memberId'>[]=[];
        const report=newAlfaReport();
        const issue=(sheet:string,row:number,reason:string)=>{report.errors.push({sheet,row,reason});};
        const occurrenceBySignature = new Map<string, number>();
        const statementAccounts=new Set<string>();
        const exactTransfers=new Set<string>(),ownTransferIds=new Set<string>();
        let invalidAccount=false;

        if(workbook.SheetNames.length>ALFA_MAX_SHEETS)throw new Error('Слишком много листов выписки. Разделите файл.');
        let usedCells=0;
        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName];
          const sheetOrigin=sheet['!ref']?XLSX.utils.decode_range(sheet['!ref']).s:{r:0,c:0};
          if(sheet['!ref']){
            const range=XLSX.utils.decode_range(sheet['!ref']);
            usedCells=assertAlfaSheetRange(range.e.r-range.s.r+1,range.e.c-range.s.c+1,usedCells);
          }
          const json: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });

          if (!json||json.every(rowIsBlank))continue;

          const keywords = {
            date: ['дата', 'date', 'операци', 'день', 'время'],
            time: ['время', 'time'],
            amount: ['сумма', 'amount', 'sum', 'приход', 'расход', 'rub', 'руб', 'платёж'],
            note: ['описание', 'note', 'назначение', 'детали', 'комментарий', 'место', 'merchant', 'получатель', 'основание'],
          };

          const headerRowIndex = findAlfaHeaderRow(json, mapping, keywords);

          // Without a reliable header we cannot safely identify all operation columns.
          if (headerRowIndex === -1){
            json.forEach((row,i)=>{if(!rowIsBlank(row)){report.operationRows++;issue(sheetName,i+1,'Не удалось определить заголовок и колонки');}else report.serviceRows++;});
            continue;
          }
          // Preamble and header are service rows, but a date+amount before the header is suspicious.
          for(let i=0;i<=headerRowIndex;i++){
            const row=json[i];
            if(i<headerRowIndex&&row.some(v=>parseAlfaDate(v))&&row.some(v=>parseAlfaAmount(v)!==null)){
              report.operationRows++;issue(sheetName,i+1,'Возможная операция перед заголовком');
            }else report.serviceRows++;
          }

          const headers = json[headerRowIndex].map(normalizeAlfaHeader);
          
          const findCol = (pref: string, keys: string[]) => {
            if (pref) {
              const idx = headers.findIndex(h => h === normalizeAlfaHeader(pref));
              if (idx !== -1) return idx;
            }
            return headers.findIndex(h => keys.some(k => h.includes(k)));
          };

          const colDate = findCol(mapping.date, keywords.date);
          const colTime = findCol(mapping.time, keywords.time);
          const colAmount = findCol(mapping.amount, keywords.amount);
          const colNote = findCol(mapping.note, keywords.note);
          const colType = findAlfaTypeColumn(headers);
          const colCard = headers.findIndex(h => h === 'номер карты');
          const colAccount = headers.findIndex(h => h === 'номер счета' || h === 'номер счёта');
          const colCurrency = headers.findIndex(h => h === 'валюта');
          const colMcc = headers.findIndex(h => h === 'mcc код' || h === 'mcc-код' || h === 'mcc');
          const colBankCategory = headers.findIndex(h => h === 'категория' || h === 'категория операции');

          // If note column not found, find the widest text column as fallback
          let effectiveColNote = colNote;
          if (effectiveColNote === -1 && json.length > headerRowIndex + 5) {
             let maxLen = 0;
             let bestCol = -1;
             for(let c = 0; c < headers.length; c++) {
                 if (c === colDate || c === colAmount) continue;
                 const avgLen = json.slice(headerRowIndex+1, headerRowIndex+6).reduce((sum, row) => sum + String(row[c]||'').length, 0);
                 if (avgLen > maxLen) {
                     maxLen = avgLen;
                     bestCol = c;
                 }
             }
             if (maxLen > 5) effectiveColNote = bestCol;
          }

          if(colDate===-1||colAmount===-1){
            for(let i=headerRowIndex+1;i<json.length;i++)if(!rowIsBlank(json[i])){report.operationRows++;issue(sheetName,i+1,'Не найдены колонки даты и суммы');}else report.serviceRows++;
            continue;
          }

          for (let i = headerRowIndex + 1; i < json.length; i++) {
            const row = json[i];
            if(!row||isAlfaServiceRow(row,colDate,colAmount,effectiveColNote)){report.serviceRows++;continue;}
            report.operationRows++;
            const dateObj=parseAlfaDate(row[colDate],colTime!==-1&&colTime!==colDate?row[colTime]:undefined);
            if(!dateObj){issue(sheetName,i+1,'Некорректная дата или время');continue;}
            const dateStr=dateObj.toISOString();
            const amount=parseAlfaAmount(row[colAmount]);
            if(amount===null){issue(sheetName,i+1,'Некорректная сумма или точность');continue;}

            const rawNote = effectiveColNote !== -1 ? String(row[effectiveColNote] || '').trim() : "Операция";
            
            const type = classifyAlfaDirection(
              colType >= 0 ? row[colType] : '',
              amount,
              headers[colAmount],
              colType >= 0
            );

            if(autoSavings||sourceSettings){
              const cell=colAccount<0?undefined:sheet[XLSX.utils.encode_cell({r:sheetOrigin.r+i,c:sheetOrigin.c+colAccount})];
              if(typeof cell?.v==='string'&&!cell.f&&!cell.F&&/^\d{20}$/.test(cell.v.trim()))statementAccounts.add(cell.v.trim());
              else invalidAccount=true;
            }
            const absAmount = Math.abs(amount);
            let note = cleanMerchantName(rawNote, learnedRules);
            // Alfa XLSX provides both bank category and MCC: use them before
            // falling back to the existing analyzer. Never accept its generic
            // "shopping" fallback as a confident automatic classification.
            const rawMcc = colMcc >= 0 ? String(row[colMcc] ?? '').trim() : '';
            const mcc = rawMcc.match(/(?:^|\D)(\d{4})(?:\D|$)/)?.[1];
            const bankCategory = colBankCategory >= 0 ? String(row[colBankCategory] ?? '').trim() : '';
            const suggestion = analyzeTransaction(rawNote, note, mcc, learnedRules, categories, type);
            const merchant = type === 'expense' ? matchMerchantBrand(rawNote, categories) : undefined;
            // Preserve an explicit user's chosen display name. Otherwise use
            // the canonical shop name so recognition is visible in the preview.
            if (merchant && suggestion.source !== 'learned_rule') {
              note = merchant.brandName;
            }
            // Explicit saved rules win. Known merchant chains then override
            // broad bank categories/MCC; otherwise retain existing classification.
            const ownAccountTransfer = /между своими счетами|перевод себе|на свой сч[её]т|между собственными счетами/i.test(rawNote);
            let categoryId = suggestion.source === 'learned_rule' ||
                (ownAccountTransfer && suggestion.suggestedCategoryId !== 'other')
              ? suggestion.suggestedCategoryId
              : (merchant?.categoryId ?? getSmartCategory(rawNote, learnedRules, categories, mcc, bankCategory));
            if (!isCategoryForType(categoryId, categories, type)) categoryId = 'other';
            if (categoryId === 'other' && suggestion.source !== 'fallback' &&
                suggestion.confidence >= 88 &&
                isCategoryForType(suggestion.suggestedCategoryId, categories, type)) {
              categoryId = suggestion.suggestedCategoryId;
            }

            // The bank labels own-account transfers generically. Never let a
            // learned merchant rule turn them into consumption or income.
            const ownTransfer=isAlfaOwnAccountText(rawNote)||isAlfaOwnAccountText(bankCategory);
            if(ownTransfer)categoryId='savings';
            const exactTransfer=effectiveColNote===colNote&&colNote>=0&&colBankCategory>=0&&colType>=0&&colCurrency>=0&&colCard>=0&&colMcc>=0&&isExactAlfaOwnTransfer({note:rawNote,bankCategory,bankType:row[colType],currency:row[colCurrency],card:row[colCard],mcc:rawMcc,type});
            const sourceFields = [
              dateStr, Number(absAmount.toFixed(2)), type, rawNote,
              colCard >= 0 ? String(row[colCard] ?? '') : '',
              colAccount >= 0 ? String(row[colAccount] ?? '') : '',
              colCurrency >= 0 ? String(row[colCurrency] ?? '') : ''
            ];
            const signature = JSON.stringify(sourceFields);
            const occurrence = (occurrenceBySignature.get(signature) || 0) + 1;
            occurrenceBySignature.set(signature, occurrence);
            const id = await alfaOperationId(sourceFields, occurrence);

            bankIdentities.push({id,date:dateStr,amount:absAmount,type,rawNote,memberId:defaultMemberId});
            const transaction:Transaction={
              id,
              amount: absAmount,
              type,
              category: categoryId,
              memberId: defaultMemberId,
              note,
              date: dateStr,
              rawNote: rawNote,
              // Preview-only metadata: stripped by ImportModal before persistence.
              ...(mcc ? { mcc } : {})
            };
            allParsedTransactions.push(transaction);
            if(exactTransfer)exactTransfers.add(id);
            if(ownTransfer)ownTransferIds.add(id);

          }
        }

        const {exact,legacy,ambiguous}=planAlfaDuplicates(allParsedTransactions,existingTransactions);
        report.duplicates=exact.size;
        if(legacy.size||ambiguous.size){
          report.legacyReview=allParsedTransactions.filter(r=>legacy.has(r.id)||ambiguous.has(r.id)).map(({id,amount,type,date,note,memberId})=>({id,amount,type,date,note,memberId,ambiguous:ambiguous.has(id)}));
        }
        allParsedTransactions=allParsedTransactions.filter(r=>!exact.has(r.id)&&!legacy.has(r.id)&&!ambiguous.has(r.id));
        for(const row of allParsedTransactions){
          if(!ownTransferIds.has(row.id)&&isEligibleForImport(row,categories))report.ready++;else report.needsReview++;
        }
        if(!report.errors.length)await assertAlfaStatementSource(statementAccounts,sourceSettings);
        if(!report.errors.length&&autoSavings&&await matchesAlfaMainStatement(statementAccounts,invalidAccount,autoSavings)){
          allParsedTransactions=allParsedTransactions.map(row=>{
            if(!exactTransfers.has(row.id))return row;
            report.ready++;report.needsReview--;
            return {...row,category:'transfer',savingsAccountScope:autoSavings.rule.scope};
          });
        }
        onReport?.(report);
        if(report.errors.length)throw new AlfaStatementRowsError(report);
        // Do not silently discard or write an unmatched cross-format bank ID.
        assertNoAlfaFormatConflicts(bankIdentities,existingTransactions);
        if (!allParsedTransactions.length && report.legacyReview?.length) {
          // A real, non-empty statement with held rows. Manual UI displays
          // their review, never the existing empty/duplicate-only ACK path.
          resolve([]);return;
        }
        if (allParsedTransactions.length === 0) {
          // A generic no-new-rows error is not proof of an empty statement.
          // For destructive cleanup, require a real XLSX container, no hidden
          // formula/error content, the recognized full bank header and zero data rows.
          const bytes = new Uint8Array(data as ArrayBuffer);
          if(allowVerifiedEmpty && report.operationRows===0 && report.duplicates===0 &&
             /\.xlsx$/i.test(file.name) && bytes.length>=4 && bytes[0]===0x50 && bytes[1]===0x4b && bytes[2]===3 && bytes[3]===4){
            const sheets=workbook.SheetNames.map(name=>workbook.Sheets[name]);
            const trustworthy=sheets.every(sheet=>Boolean(sheet)&&Object.entries(sheet).every(([address,cell])=>{
              if(address.startsWith('!'))return true;
              const c=cell as XLSX.CellObject;
              if(!c||typeof c!=='object'||c.f!==undefined||c.F!==undefined||c.t==='e'||c.l||c.c)return false;
              // Do not ignore populated cells outside the declared worksheet range.
              if(c.v===undefined||c.v===null||c.v==='')return true;
              if(!sheet['!ref'])return false;
              const pos=XLSX.utils.decode_cell(address),range=XLSX.utils.decode_range(sheet['!ref']);
              return pos.r>=range.s.r&&pos.r<=range.e.r&&pos.c>=range.s.c&&pos.c<=range.e.c;
            }));
            if(trustworthy&&isVerifiedEmptyAlfaSheets(sheets.map(sheet=>XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,raw:true,defval:''})))){
              resolve([]);return;
            }
          }
          throw new Error("Новых уникальных операций не найдено.");
        }

        resolve(allParsedTransactions);

      } catch (err) {
        reject(err instanceof Error ? err : new Error("Ошибка при чтении файла"));
      }
    };

    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsArrayBuffer(file);
  });
};
