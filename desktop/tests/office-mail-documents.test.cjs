'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {makeHwp}=require('./fixtures/bizplan-hwp.cjs');
const {newZip}=require('../src/office-ooxml.cjs');
const {parse,kindOf}=require('../src/office-mail-documents.cjs');
const {extract}=require('../src/office-mail-files.cjs');
const {reader}=require('../src/office-mail-attachments.cjs');
const wanted='시제품 10개 견적 부탁드립니다.';
const doc='<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>'+wanted+'</w:t></w:r></w:p></w:body></w:document>';
const samples={
  hwp:makeHwp({paragraphs:[wanted]}),
  hwpx:newZip([['mimetype','application/hwp+zip'],['Contents/section0.xml','<hs:sec xmlns:hs="s" xmlns:hp="p"><hp:p><hp:run><hp:t>'+wanted+'</hp:t></hp:run></hp:p></hs:sec>']]),
  docx:newZip([['word/document.xml',doc]]),
  xlsx:newZip([['xl/workbook.xml','<workbook><sheets><sheet name="의뢰" r:id="r1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/externalLinks/externalLink1.xml','<externalLink><externalBook>NEVER_IMPORT</externalBook></externalLink>'],
    ['xl/externalLinks/_rels/externalLink1.xml.rels','<Relationships><Relationship Id="r2" TargetMode="External" Target="https://remote.invalid/table"/></Relationships>'],
    ['xl/worksheets/sheet1.xml','<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>'+wanted+'</t></is></c><c r="B1"><f>UNTRUSTED()</f><v>2</v></c></row></sheetData></worksheet>']])
};
for(const [kind,buf] of Object.entries(samples))test(kind+' 일반 본문과 격리된 읽기',async()=>{
  assert.equal(kindOf('application/octet-stream','원문.'+kind),kind);
  const val=parse(buf,kind);
  assert.ok(val.text.includes(wanted));
  assert.doesNotMatch(val.text,/UNTRUSTED|NEVER_IMPORT|remote\.invalid/);
  assert.equal(val.review,true);
  const r=await extract(buf,{kind});
  assert.deepEqual(r,val);
});
test('MIME 어긋남, 매크로, 바깥 경로, 압축 상한, 암호화, 엔터티 및 중첩 문서는 열지 않는다',async()=>{
  assert.equal(kindOf('application/msword','보고.xls'),'');
  assert.equal(kindOf('application/zip','a.docm'),'');
  const bad=[['word/vbaProject.bin','macro'],['../foo','bad'],['foo.zip','bad'],['xl/worksheets/s1.xml','<!DOCTYPE x><s/>'],['item',Buffer.alloc(4194305)]];
  for(const b of bad)assert.throws(()=>parse(newZip([['word/document.xml',doc],b]),'docx'));
  const crypt=Buffer.from(samples.docx);crypt.writeUInt16LE(1,crypt.indexOf(Buffer.from('504b0102','hex'))+8);
  assert.throws(()=>parse(crypt,'docx'));
  assert.deepEqual(await extract(crypt,{kind:'docx'}),{text:'',review:true});
  assert.deepEqual(await extract(samples.hwpx,{kind:'hwpx',signal:AbortSignal.abort()}),{text:'',review:true});
});
test('정상, 손상 문서 혼합시 다른 첨부 확인을 계속하고 수동 검토로 표시한다',async()=>{
  const read=reader({check(){},recheck(){}});
  const file=(buf,filename)=>({mimeType:'application/octet-stream',filename,body:{size:buf.length,data:buf.toString('base64url')}});
  const r=await read({sourceId:'1'},{mimeType:'multipart/mixed',parts:[
    file(Buffer.alloc(20),'broken.docx'),file(samples.hwp,'brief.hwp'),file(samples.xlsx,'quote.xlsx')]});
  assert.equal(r.total,3);assert.equal(r.read,2);assert.equal(r.review,3);
  assert.ok(r.texts.every(s=>s.includes(wanted)));
});

test('실제 파일 종류와 한글의 기본 스크립트 항목은 구분한다',()=>{
  for(const [kind,mime] of [['doc','msword'],['xls','vnd.ms-excel'],['hwpx','vnd.hancom.hwpx'],['hwp','x-hwp'],['hwpx','haansofthwpx'],['hwpx','hwp+zip'],
      ['docx','vnd.openxmlformats-officedocument.wordprocessingml.document'],['xlsx','vnd.openxmlformats-officedocument.spreadsheetml.sheet']]){
    assert.equal(kindOf('application/'+mime,'가상.'+kind),kind);
  }
  const section=['Contents/section0.xml','<p><t>'+wanted+'</t></p>'];
  assert.equal(parse(newZip([section,['Scripts/headerScripts','no'],['Scripts/sourceScripts','not exposed']]),'hwpx').text,wanted);
  assert.throws(()=>parse(newZip([section,['Scripts/unsafe','danger']]),'hwpx'));
  assert.match(parse(newZip([['word/document.xml',doc.replace(wanted,'vbaProject macroEnabled')]]),'docx').text,/vbaProject/);
  assert.equal(parse(newZip([['Contents/section0.xml','<s>'+'<p><t>글</t></p>'.repeat(31000)+'</s>']]),'hwpx').text.length,7999);
});
const {originals}=require('../src/office-mail-original.cjs');
const {briefPlan,buildReport}=require('../src/office-mail-brief.cjs');
const at=+new Date(2026,11,16,12);
async function fixture(){
  const allowed=true,fail=false,text="안내",bad=false,aligned=true,many=false,to="",auth="",code=0;
  const rows=[1000,many?2000:800000].map((age,index)=>({id:'row'+index,sourceId:'a'+index,thread:'de',provider:'gmail',folder:'inbox',to,
    from:'sender@example.test',subject:'문서',date:new Date(at-age).toISOString()}));
  const groups=[{provider:'gmail',folder:'inbox',items:rows},{provider:'gmail',folder:'sent',items:[]}];
  const parts=new Map(rows.map(r=>[r.sourceId,{id:r.sourceId,threadId:r.thread,labelIds:['INBOX'],internalDate:String(+new Date(r.date))}]));
  const plan={...briefPlan('오늘',at),mode:'urgent',since:at-5000,asOf:new Date(at).toISOString()};
  const visits=[];
  const fetch=async(url,req)=>{
    assert.equal(req.method,'GET');
    const name=url.pathname.split('/').at(-1);visits.push(name);
    if(name==='de')return Response.json({id:'de',messages:[...parts.values()]});
    if(name==='part'&&code)return Response.json({error:{message:'fixture'}},{status:code});
    if(name==='part')return Response.json({size:10,data:Buffer.alloc(10).toString('base64url')});
    const data=Buffer.from(text);
    const headers=[{name:'To',value:to},{name:'From',value:'sender@example.test'},{name:'Message-ID',value:'<id@example.test>'},
      {name:'Authentication-Results',value:auth||'mx.google.com; dmarc='+(aligned?'pass':'fail')+' header.from=example.test'}];
    return Response.json({...parts.get(name),payload:{mimeType:'multipart/mixed',headers,parts:[
      {mimeType:'text/plain',body:{size:data.length,data:data.toString('base64url')}},
      ...Array(many&&name==='a0'?10:1).fill({mimeType:'application/octet-stream',filename:'장문'.repeat(300)+'.docx',headers:[{name:'Content-Disposition',value:'inline'}],body:{size:bad?5000000:10,attachmentId:'part'}})]}});
  };
  await originals({groups,provider:'gmail',access:'test',fetch,plan,files:allowed,check(){},extract:async(bytes,{kind})=>{
    if(kind!=="docx")throw Error("not a docx");
    if(fail)throw Error('unreadable');
    return {text:'긴급! 오늘까지 결과를 회신해 주세요. secret_test',review:true};
  }});
  const captured=new Map(),report=buildReport(plan,groups,at,captured);
  return {visits,report,rows,urgent:[...captured.values()].flat().filter(t=>t.urgent)};
}

test('긴급 메일의 긴 이름과 inline 위치에서도 확장자로 문서를 확인한다',async()=>{
  const {visits,rows,urgent}=await fixture();
  assert.ok(visits.includes('part'));
  assert.equal(rows[0].files?.read,1);
  assert.ok(urgent.some(t=>t.row===rows[0]));
});
