'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {extract}=require('../src/office-mail-files.cjs');
const {originals}=require('../src/office-mail-original.cjs');
const {briefPlan,buildReport}=require('../src/office-mail-brief.cjs');
const at=+new Date(2026,11,16,12);
const plan=briefPlan('',at);
test('원문 수집에서 첨부는 허용한 수신만, 내용 저장 없이 기한과 답변을 구분한다',async()=>{
  const message=(id,folder)=>({id,threadId:'cab',internalDate:String(at-(folder==='sent'?100:0)),labelIds:[folder.toUpperCase()]});
  const pair=[message('abc','inbox'),message('cde','sent')];
  const blob=Buffer.from('fixture.pdf');
  const file={mimeType:'application/pdf',filename:'invoice.pdf',body:{size:blob.length,attachmentId:'fixture'}};
  const logs=[];
  let limited=false,cooldowns=0;
  const fetch=async url=>{
    if(url.pathname.includes('/attachments/')){
      logs.push(url.pathname);
      if(limited)return Response.json({error:{code:429}},{status:429});
      return Response.json({data:blob.toString('base64url'),size:blob.length});
    }
    if(url.pathname.includes('/threads/'))return Response.json({id:'cab',messages:pair});
    const m=pair.find(p=>url.pathname.endsWith('/'+p.id));
    const b=Buffer.from(m===pair[0]?'파일을 첨부합니다.':'Best regards,');
    return Response.json({...m,payload:{mimeType:'multipart/mixed',parts:[
      {mimeType:'text/plain',body:{size:b.length,data:b.toString('base64url')}},file
    ]}});
  };
  const read=async(files,extract,recheck)=>{
    const groups=pair.map(m=>({provider:'gmail',folder:m.labelIds[0].toLowerCase(),items:[{
      id:m.id,provider:'gmail',folder:m.labelIds[0].toLowerCase(),sourceId:m.id,thread:'cab',subject:'안내',date:new Date(+m.internalDate).toISOString()
    }]}));
    await originals({groups,provider:'gmail',access:'dummy',fetch,check(){},plan,files,extract,recheck,waitForQuota:async()=>{cooldowns++;}});
    return buildReport(plan,groups,at,new Map());
  };
  assert.equal((await read(false)).attachments,undefined);assert.equal(logs.length,0);
  const report=await read(true,async b=>{
    assert.deepEqual(b,blob);
    return {text:'12월 22일까지 견적서를 보내주세요. CONFIDENTIAL-35',review:false};
  });
  assert.deepEqual(logs,['/gmail/v1/users/me/messages/abc/attachments/fixture']);
  assert.equal(report.items[0].status,'답장 필요');assert.match(report.items[0].deadline,/22/);
  assert.doesNotMatch(JSON.stringify(report),/CONFIDENTIAL|invoice.pdf/);
  const unable=await read(true,async()=>{throw Error('encrypted');});
  assert.equal(unable.items[0].attachmentReview,true);
  assert.equal(unable.attachments.review,1);
  assert.equal(unable.originals.read,2);
  logs.length=0;
  await assert.rejects(read(true,async()=>assert.fail(),async()=>{throw Object.assign(Error('revoked'),{code:'NOT_ALLOWED'});}),{code:'NOT_ALLOWED'});
  assert.equal(logs.length,0);
  limited=true;logs.length=0;
  const throttled=await read(true,async()=>assert.fail());
  assert.equal(cooldowns,1);
  assert.equal(logs.length,2);
  assert.equal(throttled.attachments.review,1);
});
test('취소, 손상, 위장과 과다 크기는 추출 또는 실행 전에 멈춘다',async()=>{
  const mime='application/pdf';
  for(const b of [Buffer.from('not pdf from remote'),Buffer.from('%PDF-invalid'),Buffer.alloc(5*1024*1024)])
    assert.deepEqual(await extract(b,{mime}),{text:'',review:true});
  for(const type of ['image/jpeg','image/png','image/svg+xml'])
    assert.deepEqual(await extract(Buffer.from('%PDF-invalid %%EOF'),{mime:type}),{text:'',review:true});
  assert.deepEqual(await extract(Buffer.from('%PDF-invalid %%EOF'),{mime,signal:AbortSignal.abort()}),{text:'',review:true});
});
test('이름이 있는 인라인 PDF는 읽고 서명 그림은 제외한다',()=>{
  const {parts}=require('../src/office-mail-attachments.cjs');
  const inline={filename:'document.pdf',mimeType:'application/pdf',headers:[{name:'content-disposition',value:'inline'}]};
  assert.equal(parts(inline).length,1);
  assert.equal(parts({...inline,mimeType:'image/png'}).length,0);
});
test('유효한 PDF 머리와 끝이 있어도 크기 초과 및 취소는 프로세스를 만들지 않는다',async t=>{
  if(!['linux','win32'].includes(process.platform))return;
  const path=require.resolve('../src/office-mail-files.cjs'),saved=require.cache[path];
  const spawn=t.mock.method(require('node:child_process'),'spawn',()=>{throw Error('blocked test execution');});
  delete require.cache[path];
  const run=require(path).extract;
  require.cache[path]=saved;
  const mime='application/pdf',small=Buffer.from('%PDF-1.7\n%%EOF'),large=Buffer.alloc(4*1024*1024+1);
  large.write('%PDF-1.7');large.write('%%EOF',large.length-5);
  await run(large,{mime});
  await run(small,{mime,signal:AbortSignal.abort()});
  assert.equal(spawn.mock.callCount(),0);
  await Promise.all([run(small,{mime}),run(small,{mime})]);
  assert.equal(spawn.mock.callCount(),2);
});
test('PDF 문자층은 OCR로 밀리지 않으며 늦은 쪽 실패 시 앞쪽을 남긴다',async()=>{
  const {readPages}=require('../src/office-mail-files.cjs');
  const controller=new AbortController(),content=['가'.repeat(4600),'나'.repeat(1900)+' 12월 22일까지 회신 바랍니다.','3/3'];
  const result=await readPages(3,controller.signal,async p=>content[Number(p[1])-1],async p=>{
    if(p[1]==='3')return '추가 요청 사항 확인';
    return content[Number(p[1])-1].split('').join(' ');
  });
  assert.ok(result.text.length<8000);
  assert.match(result.text,/22일까지/);
  assert.match(result.text,/추가 요청/);
  const partial=await readPages(3,controller.signal,async p=>{
    if(p[1]==='1')return '1쪽 요청';
    throw Error('broken page');
  },async()=>{controller.abort();throw Error('late');});
  assert.equal(partial.text,'1쪽 요청');
  assert.equal(partial.review,true);
});
