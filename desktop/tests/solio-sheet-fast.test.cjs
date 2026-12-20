'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {sheetIndex}=require('../src/solio-sheet.cjs');
const {tags,readZip,writeZip}=require('../src/office-ooxml.cjs');
const {readBook}=require('../src/solio-ops-book.cjs');
const {workbook}=require('../src/solio-ops-pack-excel.cjs');

function mode(t) {
  const old=process.env.SYNK_DESKTOP_NATIVE;
  t.after(()=>{if(old===undefined)delete process.env.SYNK_DESKTOP_NATIVE;else process.env.SYNK_DESKTOP_NATIVE=old;});
  process.env.SYNK_DESKTOP_NATIVE='require';
}

test('worksheet offsets match JS for quotes, UTF-16 and empty tags',t=>{
  mode(t);
  const xml='<?xml version="1.0"?><worksheet><row a=">"><c x=\'/>\'>가😀&amp;</c><c/></row></worksheet>';
  assert.deepEqual([...sheetIndex(xml)()],[...tags(xml)]);
  for(const s of ['<a></b/></a>','<a/x="1"></a>','<a></b>','<a>','<a/> <!--comment-->','<a><p:b/></a>','<a x=">'])assert.equal(sheetIndex(s),null);
});

test('spreadsheet fast path preserves values and rejection reasons',t=>{
  mode(t);
  const cols=['번호','금액','표시'];
  const bytes=workbook([['내역',[20,20,20],[cols,...Array.from({length:1000},(_,i)=>['00123',i+0.25,'🌱 & 가나다'])]]]);
  const zip=readZip(bytes), key='xl/worksheets/sheet1.xml';
  const xml=zip.text(key);
  process.env.SYNK_DESKTOP_NATIVE='auto';
  assert.equal(sheetIndex('<a/>'),null);
  assert.ok(xml.length>=65536);
  assert.ok(sheetIndex(xml),'the generated sheet must exercise the Rust path');
  assert.deepEqual([...sheetIndex(xml)()],[...tags(xml)]);
  function check(data,error){
    const results=['off','require','auto'].map(m=>{
      process.env.SYNK_DESKTOP_NATIVE=m;
      try{return readBook(data,{내역:cols});}catch(e){return {error:e.message,code:e.code};}
    });
    assert.deepEqual(results[1],results[0]);
    assert.deepEqual(results[2],results[0]);
    if(error) {
      assert.equal(results[0].code,'TABLE');
      assert.match(results[0].error,error);
    } else {
      assert.equal(results[0].내역.length,1000);
      for(const [i,row] of results[0].내역.entries()){
        assert.deepEqual({...row},{번호:'00123',금액:String(i+0.25),표시:'🌱 & 가나다'});
      }
    }
  }
  check(bytes);
  const alternate='<?><mergeCell/>?>'+xml;
  assert.deepEqual([...sheetIndex(alternate)()],[...tags(alternate)]);
  check(writeZip(zip,new Map([[key,Buffer.from(alternate)]])));
  for(const [bad,reason] of [
    [xml.replace('<v>','<f>1+1</f><v>'),/수식/],
    [xml.replace('</row>','</c>'),/손상된 시트/],
    [xml.replace('</worksheet>','<mergeCell/></worksheet>'),/셀 병합/],
    [xml.replace('<v>0.25','<v>1000000000000000'),/표시 형식/],
  ]) check(writeZip(zip,new Map([[key,Buffer.from(bad)]])),reason);
});
