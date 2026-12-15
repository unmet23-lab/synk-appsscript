'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {originals}=require('../src/office-mail-original.cjs');
const {briefPlan,buildReport}=require('../src/office-mail-brief.cjs');
const at=+new Date(2026,11,16,12);
async function fixture({allowed=true,fail=false,text='안내입니다.',bad=false,aligned=true,many=false,to="",auth,code}={}){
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
      ...Array(many&&name==='a0'?10:1).fill({mimeType:'application/pdf',filename:'inside.pdf',body:{size:bad?5000000:10,attachmentId:'part'}})]}});
  };
  await originals({groups,provider:'gmail',access:'test',fetch,plan,files:allowed,check(){},extract:async()=>{
    if(fail)throw Error('unreadable');
    return {text:'긴급! 오늘까지 결과를 회신해 주세요. secret_test',review:true};
  }});
  const captured=new Map(),report=buildReport(plan,groups,at,captured);
  return {visits,report,rows,urgent:[...captured.values()].flat().filter(t=>t.urgent)};
}
test('빠른 검사에서 본문을 모두 받은 뒤 신착 첨부만 읽고, 파일 단독의 긴급 요구를 식별한다',async()=>{
  const {visits,report,rows,urgent}=await fixture();
  assert.equal(visits.at(-1),'part');
  assert.equal(visits.filter(x=>x==='part').length,1);
  assert.equal(rows[1].files,undefined);
  assert.equal(rows[0].aligned,true);
  assert.equal(rows[0].messageRef,'<id@example.test>');
  assert.ok(urgent.some(t=>t.row===rows[0]));
  assert.doesNotMatch(JSON.stringify(report),/secret_test|inside.pdf|<id@example/);
});
test('파일을 못 읽어도 본문 긴급을 유지하고 미동의와 과대 파일의 경우 다운로드하지 않는다',async()=>{
  for(const opt of [{allowed:false},{bad:true},{fail:true}]){
    const {visits,rows,urgent}=await fixture({...opt,aligned:false,text:'긴급! 지금 회신해 주세요.'});
    assert.equal(rows[0].aligned,false);
    assert.equal(visits.includes('part'),!!opt.fail);
    assert.ok(urgent.some(t=>t.row===rows[0]));
  }
});

test('첫 메일이 첨부 열 개여도 두 번째 메일의 긴급 파일을 검사하며 수신자가 둘인 헤더는 제외한다',async()=>{
  const {visits,rows,urgent}=await fixture({many:true,to:'A <a@example.test>, B <b@example.test>'});
  assert.equal(visits.filter(x=>x==='part').length,4);
  assert.equal(rows[0].singleTo,false);
  assert.equal(rows[0].files.total,10);assert.equal(rows[0].files.read,3);assert.ok(rows[0].files.review>=7);
  assert.equal((await fixture({to:'A <a@example.test>'})).rows[0].singleTo,true);
  assert.ok(urgent.some(t=>t.row===rows[1]));
});

test('발신자 확인은 구글의 단일 최상위 일치 결과만 받아들인다',async()=>{
  for(const auth of ['mx.google.com; spf=pass smtp.mailfrom="dmarc=pass header.from=example.test "; dmarc=fail header.from=example.test',
    'mx.google.com; spf=pass (text; dmarc=pass header.from=example.test ;)',
    'mx.google.com; dmarc=pass header.from=example.test; dmarc=fail header.from=example.test']){
    assert.equal((await fixture({auth})).rows[0].aligned,false);
  }
  assert.equal((await fixture({auth:'mx.google.com; spf=pass; dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=example.test'})).rows[0].aligned,true);
});
test('상한으로 건너뛴 경우도 확인 필요로 남기고 파일 조회의 권한 만료와 한도를 준수한다',async()=>{
  assert.equal((await fixture({bad:true})).rows[0].files.review,1);
  const {rows,visits}=await fixture({many:true,code:429});
  assert.equal(visits.filter(v=>v==='part').length,1);
  assert.ok(rows.every(r=>r.files.review===r.files.total));
  await assert.rejects(fixture({code:401}),e=>e.code==='MAIL_RECONNECT');
});
