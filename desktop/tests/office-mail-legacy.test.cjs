'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {makeHwp}=require('./fixtures/bizplan-hwp.cjs');
const {legacy}=require('../src/office-mail-legacy.cjs');
const {extract}=require('../src/office-mail-files.cjs');
const entry=([name,data])=>({name,type:2,data,parent:0});
const compound=(...files)=>makeHwp({streamName:'Unused',append:files.map(entry)});
const wanted='신규 견적 12개';
function word(flags=0,sprm=0){
  const doc=Buffer.alloc(4096),clx=Buffer.alloc(sprm?33:21);
  doc.writeUInt16LE(0xa5ec);doc.writeUInt16LE(0xc1,2);doc.writeUInt16LE(flags,10);
  doc.writeUInt32LE(wanted.length,76);doc.writeUInt32LE(21,422);doc.write(wanted,1024,'utf16le');
  clx[0]=2;clx.writeUInt32LE(16,1);clx.writeUInt32LE(wanted.length,9);clx.writeUInt32LE(1024,15);
  if(sprm){
    doc.writeUInt32LE(21,250);doc.writeUInt32LE(12,254);clx.writeUInt32LE(4,29);
    doc[2048+511]=1;doc[2048+8]=5;const props=Array.isArray(sprm)?Buffer.from(sprm):Buffer.of(sprm&255,sprm>>8,1);
    doc[2058]=props.length;props.copy(doc,2059);
  }
  return compound(['WordDocument',doc],['0Table',clx]);
}
function record(type,value=[]){
  const d=Buffer.from(value),h=Buffer.alloc(4);h.writeUInt16LE(type);h.writeUInt16LE(d.length,2);return Buffer.concat([h,d]);
}
function workbook(unsafe=0,extra='',split=false,sheet=16){
  const text=Buffer.from(wanted,'utf16le');
  const sst=Buffer.concat([Buffer.from([1,0,0,0,1,0,0,0,wanted.length,0,1]),text]);
  const b=Buffer.concat([record(0x809,[0,6,5,0]),...(unsafe?[record(unsafe,[1,0])]:[]),...(split?[record(0xfc,sst.subarray(0,13)),record(0x3c,Buffer.concat([Buffer.of(1),sst.subarray(13)]))]:[record(0xfc,sst)]),record(10),record(0x809,[0,6,sheet,0]),
    record(0xfd,Buffer.alloc(10)),record(0x27e,[0,0,1,0,0,0,50,0,0,0]),record(6,Buffer.alloc(14)),record(10)]);
  return compound(['Workbook',b],...(extra?[[extra,Buffer.from([1])]]:[]));
}
for(const [kind,data] of [['doc',word()],['xls',workbook()]])test(kind+' 실제 CFB 본문만 해석하고 확인 표시를 유지한다',async()=>{
  const result=legacy(data,kind);
  assert.match(result.text,/신규 견적 12개/);
  assert.doesNotMatch(result.text,/한국어 사업계획서/);
  assert.equal(result.review,true);
  assert.deepEqual(await extract(data,{kind}),result);
});
test('매크로, 암호, 잘못된 CFB 및 다른 형식 거부',()=>{
  assert.throws(()=>legacy(word(0x100),'doc'));
  assert.throws(()=>legacy(workbook(0x2f),'xls'));
  assert.throws(()=>legacy(workbook(),'doc'));
  assert.throws(()=>legacy(word().subarray(0,900),'doc'));
  for(const key of ['Macros','ObjectPool','_VBA_PROJECT_CUR'])assert.throws(()=>legacy(workbook(0,key),'xls'));
  assert.throws(()=>legacy(workbook(0xd3),'xls'));
  assert.throws(()=>legacy(workbook(0,'',false,0x40),'xls'));
});
test('엑셀 공유 문자열은 레코드 경계를 넘어 읽고 수식은 원본 확인으로 표시한다',()=>{
  const r=legacy(workbook(0,'',true),'xls');
  assert.match(r.text,/신규 견적 12개/);
  assert.match(r.text,/수식 결과 원본 확인/);
});
test('깨진 필드와 삭제 글자가 있는 Word 문서를 처리하지 않는다',()=>{
  const doc=word();
  const at=doc.indexOf(Buffer.from(wanted,'utf16le'))-1024;
  assert.ok(at>0);doc.writeUInt16LE(0x13,at+1024);
  assert.throws(()=>legacy(doc,'doc'));
  assert.throws(()=>legacy(word(0,0x0800),'doc'));
  assert.throws(()=>legacy(word(0,0x083c),'doc'));
  assert.match(legacy(word(0,0x0801),'doc').text,/신규 견적/);
});

test('Word 서식 안의 바이트는 삭제나 숨김으로 보지 않고 다음 실제 속성부터 대조한다',()=>{
  for(const attrs of [[0x70,0x68,0,8,1,0],[0x70,0x68,0x3c,8,1,0],[0x09,0xca,4,0,8,1,0],[0x35,8,0,0x08,0x08,1]]){
    assert.match(legacy(word(0,attrs),'doc').text,/신규 견적/);
    assert.throws(()=>legacy(word(0,[...attrs,0x3c,8,1]),'doc'));
    assert.throws(()=>legacy(word(0,[...attrs,0,8,1]),'doc'));
    assert.throws(()=>legacy(word(0,attrs.slice(0,-1)),'doc'));
  }
});
