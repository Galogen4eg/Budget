type SavedAlfaOwner={memberId?:unknown};
export function assertAlfaSavedOwner(saved:SavedAlfaOwner,expectedMemberId:string):void{
 if(!expectedMemberId||saved.memberId!==expectedMemberId)throw new Error('Владелец сохранённой банковской операции не совпадает с владельцем выписки.');
}
/** A document ID alone does not establish that the current member's file was imported. */
export async function verifyAlfaSavedRows(ids:readonly string[],memberId:string,read:(chunk:readonly string[])=>Promise<readonly (SavedAlfaOwner|undefined)[]>):Promise<boolean>{
 if(!memberId||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!/^alfa_[a-f0-9]{40}$/.test(id)))return false;
 for(let i=0;i<ids.length;i+=12){
  const chunk=ids.slice(i,i+12);
  const rows=await read(chunk);
  if(rows.length!==chunk.length||rows.some(row=>!row||row.memberId!==memberId))return false;
 }
 return true;
}
