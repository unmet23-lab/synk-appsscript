// node desktop/solio-sheet/bench.mjs [--baseline <original desktop/src>]
import {createRequire} from 'node:module';
import path from 'node:path';
import {compare} from '../../tools/bench-native-compare.mjs';
const require=createRequire(import.meta.url);
const {workbook}=require('../src/solio-ops-pack-excel.cjs');
const {readBook}=require('../src/solio-ops-book.cjs');

const base=process.argv.indexOf('--baseline');
const beforeBook=base<0?readBook:require(path.resolve(process.argv[base+1],'solio-ops-book.cjs')).readBook;
const cols=Array.from({length:10},(_,i)=>'Column'+i);
for(const n of [100,1000,5000]){
  const rows=Array.from({length:n},(_,i)=>cols.map((_,j)=>j%2?'test'+(i+j):i+j));
  const file=workbook([['Demo',cols.map(()=>15),[cols,...rows]]]);
  const after=()=>{process.env.SYNK_DESKTOP_NATIVE='auto';return readBook(file,{Demo:cols});};
  compare('XLSX '+n,()=>beforeBook(file,{Demo:cols}),after);
}
