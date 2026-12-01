import test from 'node:test';
import assert from 'node:assert/strict';
import {passiveSuccessIds} from '../utils/terraToastScope.ts';

test('scope transition retires only plain passive success messages',()=>{
 const base={type:'success',title:'Saved'};
 assert.deepEqual(passiveSuccessIds([
  {...base,id:1},
  {...base,id:'text',description:'Confirmed'},
  {...base,id:2,action:{label:'Undo'}},
  {...base,id:3,cancel:{label:'Cancel'}},
  {...base,id:4,closeButton:true},
  {...base,id:5,dismissible:false},
  {...base,id:6,jsx:{}},
  {...base,id:7,title:{}},
  {...base,id:8,description:{}},
  {...base,id:9,delete:true},
  {...base,id:10,type:'error'},
  {...base,id:11,type:'warning'},
  {...base,id:12,type:'loading'},
  {...base,id:13,type:'info'},
  {id:14}
 ]),[1,'text']);
});
