'use strict';
const {check,exact,line,measure,one}=require('./solio-practice.cjs');
const normalized=s=>s.normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
function validateRates(rows,clean=line){
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=100);
  const seen=new Set();
  for(const row of rows){
    exact(row,['product','price','unit']);
    const {product,price,unit}=row;
    check(product&&clean(product,64)===product&&clean(unit,8)===unit&&measure(unit)&&one(price,1e9));
    check(!/(?:01[016789][- .]?\d{3,4}[- .]?\d{4}|\S+@\S+\.\S+|https?:\/\/)/iu.test(product));
    const key=normalized(product);
    check(key&&!/^[=+@-]/u.test(key)&&!seen.has(key));seen.add(key);
  }
  return rows;
}
function parseSheet(input,kind='text'){
  const {textRows,csvText,workbookRows}=require('./estimate-shop-import.cjs');
  const rows=[];let keys;
  const accept=(_line,cells,bad)=>{
    check(!bad);
    if(!cells.some(v=>v?.trim()))return;
    check(cells.length===3&&rows.length<100);
    const values=Array.from(cells,x=>line(x,64));
    if(!keys){
      const names=new Map([['상품','product'],['상품명','product'],['품목','product'],['품목명','product'],
        ['단가','price'],['단가(원)','price'],['가격','price'],['단위','unit']]);
      keys=values.map(v=>names.get(v));
      check(keys.every(Boolean)&&new Set(keys).size===3);
      return;
    }
    const row=Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
    check(/^(?:[1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3}){1,3})(?:\s*원)?$/u.test(row.price));
    row.price=Number(row.price.replace(/[,\s원]/gu,''));
    rows.push(row);
  };
  if(kind==='xlsx'){
    check(Buffer.isBuffer(input)&&input.length<=4194304);workbookRows(input,accept,true);
  }else{
    const text=kind==='csv'?csvText(input):input;
    check(typeof text==='string'&&Buffer.byteLength(text)<=262144);
    textRows(text,'csv',accept);
  }
  return validateRates(rows);
}
module.exports={parseSheet,validateRates,normalized};
