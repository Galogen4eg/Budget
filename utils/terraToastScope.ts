// Only plain, passive success messages may be retired by navigation.
 // Unknown/interactive React content, errors, warnings and actions are preserved.
type ToastEntry={
 id:string|number;
 type?:string;
 title?:unknown;
 description?:unknown;
 action?:unknown;
 cancel?:unknown;
 jsx?:unknown;
 closeButton?:boolean;
 dismissible?:boolean;
 delete?:boolean;
};
export function passiveSuccessIds(toasts:readonly ToastEntry[]):Array<string|number>{
 return toasts.filter(t=>t.type==='success'&&!t.delete&&!t.action&&!t.cancel&&!t.jsx&&!t.closeButton&&t.dismissible!==false&&typeof t.title==='string'&&(t.description==null||typeof t.description==='string')).map(t=>t.id);
}
