'use strict';
const fs=require('node:fs'),path=require('node:path'),url=require('node:url');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const C=require('./core.js');
const {dated,undated,page}=require('./dated.cjs');
dated();

const file=process.env.ACADEMY_OFFLINE||path.join(__dirname,'index.html');
const out=process.env.ACADEMY_SHOTS;
const key='synk.academy.c1.v1';
test('운영자 전용 1기 수업 관리',async t=>{
  let browser;
  try{browser=await chromium.launch({channel:'chrome'});}
  catch{try{browser=await chromium.launch();}catch(e){
    if(/not found|doesn.t exist|not installed/i.test(e.message))return t.skip('Chromium이 필요합니다.');
    throw e;
  }}
  t.after(()=>browser.close());
  if(out)fs.mkdirSync(out,{recursive:true});
  async function visit(t,width=1440,initial=null,open=true){
    const p=await browser.newPage({viewport:{width,height:width<=480?844:960},locale:'ko-KR',timezoneId:'Asia/Seoul',serviceWorkers:'block'});
    const errors=[];
    p.setDefaultTimeout(6600);
    t.after(async()=>{await p.close();assert.deepEqual(errors,[])});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,150))});
    await p.route(/^https?:/,rt=>{errors.push(rt.request().url().slice(0,80));return rt.abort()});
    await p.clock.setFixedTime(new Date('2027-05-15T13:00:00+09:00'));
    if(open)await page(p);
    if(initial!==null)await p.addInitScript(([k,v])=>localStorage.setItem(k,v),[key,initial]);
    await p.goto(url.pathToFileURL(file).href);
    await p.evaluate(()=>document.fonts.ready);
    return p;
  }
  async function stored(p){return C.load(await p.evaluate(k=>localStorage.getItem(k),key));}
  async function snap(p,part){
    const w=p.viewportSize().width;
    const data=await p.evaluate(()=>({
      width:document.documentElement.scrollWidth,
      overflow:[...document.querySelectorAll('button,input,select,textarea,h1,h2')].filter(e=>{
        const r=e.getBoundingClientRect();
        return r.width>4 && r.left>=0 && r.left<innerWidth && r.right>innerWidth+1;
      }).map(e=>[e.id,e.tagName])
    }));
    assert.ok(data.width<=w+1,part+' 너비 '+data.width);
    assert.deepEqual(data.overflow,[]);
    if(out&&[1440,390].includes(w))await p.screenshot({path:path.join(out,w+'-'+part+'.png'),animations:'disabled'});
  }
  function item(kind='맞춤 출강'){
    const r=C.empty(kind);
    Object.assign(r,{id:'B024',date:'2027-02-21',shop:'카페',primary:'견적서',state:'확정',extra:['하루 결산'],accepted:true,verified:true,staff:'대표'});
    return r;
  }
  async function pick(p,id='B024'){
    await p.locator('.record-item').filter({hasText:id}).first().click();
  }
  async function raw(p){return p.evaluate(k=>localStorage.getItem(k),key);}
  async function print(p,btn){
    await p.evaluate(()=>{window.print=()=>{window.printed=document.querySelector('#print-sheet').textContent}});
    await p.click(btn);
    return p.evaluate(()=>window.printed);
  }
  async function restore(p,text,answer){
    if(answer!==undefined)p.once('dialog',d=>answer?d.accept():d.dismiss());
    await p.setInputFiles('#file-import-backup',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(text)});
    await p.waitForFunction(()=>document.querySelector('#file-import-backup').files.length===0);
  }
  await t.test('신청 구분과 기능, 저장과 재실행, 교안과 정답 분리',async t=>{
    const p=await visit(t);
    await snap(p,'first');
    await p.click('#btn-new-record');
    await p.fill('#parse-input','[사장님 출강 신청]\n희망일 2027-02-21\n먼저 배울 기능 견적서\n함께 배우고 싶은 기능 하루 결산\n고객 문의 내용');
    await p.click('#btn-parse');
    assert.equal(await raw(p),null);
    await p.fill('#parse-input','[사장님 출강 신청]\n희망일 2027-02-21\n먼저 배울 기능 견적서\n함께 배우고 싶은 기능 하루 결산');
    await p.click('#btn-parse');
    assert.equal(await p.inputValue('#field-kind'),'맞춤 출강');
    await p.fill('#field-id','B024');
    for(const [id,v] of [['shop','카페'],['staff','대표'],['state','확정']])await p.selectOption('#field-'+id,v);
    await p.click('#btn-save-record');
    assert.equal(await raw(p),null);
    await p.check('#field-accepted');await p.check('#field-verified');
    await p.click('#btn-save-record');
    assert.deepEqual(await stored(p),[{...item(),dates:['2027-02-21']}]);
    await p.reload();await pick(p);
    await snap(p,'apply');
    await p.click('#tab-material');
    await p.click('#btn-show-lesson');
    await snap(p,'lesson');
    assert.match(await print(p,'#btn-print-lesson'),/진행자만 보는 검산 기준/);
    await p.click('#btn-show-worksheet');
    const student=await print(p,'#btn-print-worksheet');
    assert.match(student,/카페/);assert.match(student,/견적서/);
    assert.doesNotMatch(student,/진행자만 보는|B024|검산 답/);
    const dl=p.waitForEvent('download');await p.click('#btn-export-backup');
    assert.equal(fs.readFileSync(await (await dl).path(),'utf8').replace(/^\uFEFF/,''),await raw(p));
  });
  await t.test('실제 번호나 답변 없이 3회반 등록과 대기 및 취소 후 해제',async t=>{
    const p=await visit(t);
    await p.click('#btn-new-record');
    await p.fill('#parse-input','[사장님3회 사전 신청]\n가능일 2027-02-10,2027-02-16\n업종 미용실\n대기 희망');
    await p.click('#btn-parse');await p.fill('#field-id','A021');
    await p.selectOption('#field-state','대기');
    await p.click('#btn-save-record');
    assert.equal((await stored(p))[0].state,'대기');
    await p.selectOption('#field-state','취소');
    await p.click('#btn-save-record');
    assert.equal((await stored(p))[0].state,'취소');
  });
  for(const width of [1440,390,320])await t.test('성과 입력과 인쇄, 미응답으로 복원 '+width,async t=>{
    const p=await visit(t,width,C.dump([item()]));
    await snap(p,'list');
    await pick(p);await snap(p,'detail');
    await p.click('#tab-material');await snap(p,'material');
    await p.click('#tab-outcome');
    await p.locator('#outcome-slot-list button').first().click();
    await p.selectOption('#obs-mode','직접');
    for(const [id,num] of [['count','3'],['before','12'],['after','5']])await p.fill('#obs-'+id,num);
    await p.click('#btn-save-obs');
    assert.equal(JSON.parse(await raw(p)).rows[0].observations.length,1);
    await snap(p,'outcomes');
    const report=await print(p,'#btn-print-report');
    assert.match(report,/21분 절약/);assert.match(report,/미응답/);
    assert.doesNotMatch(report,/B024|강사 전용/);
    p.once('dialog',d=>d.accept());await p.click('#btn-remove-obs');
    assert.equal((await stored(p))[0].observations.length,0);
  });
  await t.test('잘못된 파일, 취소, 다른 창 변경은 복원 전 원본 보호',async t=>{
    const first=C.dump([item()]),next=C.dump([{...item(),id:'B025'}]);
    const p=await visit(t,1440,first);
    await restore(p,'{"version":1,"rows":[{}]}');
    assert.equal(await raw(p),first);
    await restore(p,next,false);
    assert.equal(await raw(p),first);
    await restore(p,next,true);
    assert.equal(await raw(p),next);
    await p.evaluate(([k,text])=>localStorage.setItem(k,text),[key,first]);
    await restore(p,C.dump([]),true);
    assert.equal(await raw(p),first);
  });
  await t.test('손상된 저장소 보호와 정상 백업 복구',async t=>{
    const p=await visit(t,1440,'{');
    assert.ok(await p.isVisible('#recovery-banner'));
    const next=C.dump([item()]);
    await restore(p,next,true);
    assert.equal(await raw(p),next);
  });
  await t.test('강사1기 개강일과 2월 참여 여부, 취소 후 재신청',async t=>{
    const p=await visit(t);
    await p.click('#btn-new-record');
    await p.fill('#parse-input','[강사1기 사전 신청]\n가능일 2027-02-09(조율필요),2027-02-10(조율필요)\n업종 기타\n대기 미희망');
    await p.click('#btn-parse');
    assert.equal(await p.inputValue('#field-f9'),'조율필요');
    await p.fill('#field-id','A018');
    await p.selectOption('#field-state','확정');
    await p.check('#field-accepted');await p.check('#field-verified');
    await p.click('#btn-save-record');
    assert.equal(await raw(p),null);
    await p.selectOption('#field-f9','불가');
    await p.selectOption('#field-f10','가능');
    await p.click('#btn-save-record');
    await p.reload();await pick(p,'A018');
    assert.equal(await p.inputValue('#field-f10'),'가능');
    assert.equal((await stored(p))[0].f9,'불가');
    assert.ok(await p.isDisabled('#field-kind'));
    await p.selectOption('#field-state','취소');await p.click('#btn-save-record');
    await p.selectOption('#field-kind','맞춤 출강');
    assert.equal(await p.isChecked('#field-verified'),false);
    assert.ok(await p.isHidden('#field-f10'));
    p.once('dialog',d=>d.accept());await p.click('#btn-save-record');
    const [r]=await stored(p);
    assert.equal(r.id,'A018');assert.equal(r.kind,'맞춤 출강');
    assert.equal(r.f9,'');assert.equal(r.state,'접수');
  });
  for(const kind of ['사장님3회','사장님1회'])await t.test(kind+' 동시 변경 전에 영향받는 번호와 새 배정 확인',async t=>{
    const alt=kind==='사장님3회';
    const data=['A018','A019','A020'].map(id=>({...C.empty(kind),id,dates:C.options(kind),date:C.options(kind)[0],
      staff:alt?'대표':'후보 A',state:'확정',accepted:true,verified:true}));
    const p=await visit(t,1440,C.dump(data));
    await pick(p,'A019');
    const target=alt?'2027-02-10':'후보 B';
    const key=alt?'date':'staff';
    await p.selectOption(alt?'#field-date-select':'#field-staff',target);
    let msg='';
    p.once('dialog',d=>{msg=d.message();return d.dismiss()});
    await p.click('#btn-save-record');
    assert.ok(msg.includes('A018')&&msg.includes('A020')&&msg.includes(target),msg);
    assert.deepEqual(await stored(p),data);
    p.once('dialog',d=>d.accept());await p.click('#btn-save-record');
    assert.ok((await stored(p)).every(x=>x[key]===target));
  });
  for(const width of [1440,390])await t.test('날짜를 비운 동안에는 날짜 없이 접수와 대기로만 저장한다 '+width,async t=>{
    undated(t);
    const p=await visit(t,width,null,false);
    for(const [i,kind] of ['강사1기','사장님3회','사장님1회'].entries()){
      await p.click('#btn-new-record');
      await p.fill('#parse-input','['+kind+' 사전 신청]\n가능일 일정 확정 전\n업종 '+(i?'카페':'기타')+'\n대기 희망');
      await p.click('#btn-parse');
      await p.fill('#field-id','A03'+i);
      assert.equal(await p.locator('#dates-group input:visible, #field-date-select:visible, #field-date-input:visible, #field-f9:visible, #field-f10:visible').count(),0);
      assert.match(await p.locator('body').innerText(),/1기 날짜가 아직 정해지지 않았습니다/);
      if(!i)await snap(p,'undated');
      await p.click('#btn-save-record');
    }
    const rows=await stored(p);
    assert.deepEqual(rows.map(r=>[r.kind,r.state,r.dates.length,r.date]),['강사1기','사장님3회','사장님1회'].map(k=>[k,'접수',0,'']));
    await p.reload();await pick(p,'A031');
    await p.selectOption('#field-state','대기');await p.click('#btn-save-record');
    assert.equal((await stored(p)).find(r=>r.id==='A031').state,'대기');
    // 날짜가 없으므로 확정은 저장되지 않는다.
    await p.selectOption('#field-staff','대표');await p.selectOption('#field-state','확정');
    await p.check('#field-accepted');await p.check('#field-verified');await p.click('#btn-save-record');
    assert.equal((await stored(p)).find(r=>r.id==='A031').state,'대기');
    // 맞춤 출강은 날짜를 그대로 고른다. 저장하지 못한 확정은 버리겠다고 답한다.
    p.once('dialog',d=>d.accept());await p.click('#btn-new-record');await p.selectOption('#field-kind','맞춤 출강');
    assert.ok(await p.isVisible('#field-date-input'));
  });
});
