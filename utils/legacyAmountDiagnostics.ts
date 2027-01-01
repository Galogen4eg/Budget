/** Imported/stored transaction contract is positive magnitude + explicit type.
 * Flag ambiguous legacy data without rewriting or interpreting its direction. */
export function hasLegacyAmountIssue(raw:{amount?:unknown}):boolean{
 const n=Number(raw?.amount);
 return !Number.isFinite(n)||n<=0||Math.abs(n*100-Math.round(n*100))>0.000001;
}
