'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quote,parse,line}=require('../src/solio-practice.cjs');
const J=require('../src/solio-journey.cjs');
const {parseSheet}=require('../src/solio-rate-sheet.cjs');
const base={op:'quote',brand:'보람',industry:'광고 영상',product:'홍보 영상',price:350000,qty:null,unit:'편',tone:'plain',terms:'',inquiry:'홍보 영상 2편 원본과 자막도 포함인가요?'};
const total=(inquiry,patch={})=>quote({...base,inquiry,...patch}).total;
test('recognize prior payments and billing issues even with quantity and rate',()=>{
  for(const msg of ['카드에서 두 번 빠져나갔어요','결제가 두 번 됐어요','지난번 선금 넣었어요','대금 이체했는데요','계약금 보냈습니다','중복 청구된 것 같아요','두 번 결제됐습니다','돈 보냈어요','송금한 거 확인되세요?']){
    const r=quote({...base,inquiry:'영상 3편 '+msg});
    assert.equal(r.total,null,msg);assert(!r.ready&&!r.intro);
  }
  assert.equal(total('홍보 영상 2편 카드 결제 가능한가요?'),700000);
});
test('one unambiguous product and repeat, including the total limit and an exact override',()=>{
  const request='매월 홍보 영상 2편씩 6개월';
  assert.equal(total(request),4200000);
  assert.equal(total(request,{qty:2}),null);
  assert.equal(total('제품 4종을 각각 6장씩 촬영',{unit:'장',product:'제품 사진',price:10000}),240000);
  assert.equal(total('도시락 25인분씩 40일간',{unit:'인분',product:'도시락',price:10000}),10000000);
  assert.equal(total('기념일 케이크 4개씩 3주',{unit:'개',product:'기념일 케이크',price:10000}),120000);
  for(const s of ['영상 250편씩 5개월','영상 2편씩 2개월~4개월','사진만 3편','쇼츠 편집만 2편','매주 영상 2편씩 3일','영상 2편씩 5월 6일','격주 영상 1편씩 2개월','영상 2편씩 3일 이내','홍보 영상 대신 사진 2편','매달 영상 2편씩 4주'])
    assert.equal(total(s),null,s);
  assert.equal(total('가족 사진 5장',{product:'제품 사진',unit:'장'}),null);
  assert.equal(total('쿠키 2개',{product:'기념일 케이크',unit:'개'}),null);
});
test('do not mark unverified questions as included or repeat a private inquiry',()=>{
  const d=quote({...base,terms:'자막은 별도',inquiry:base.inquiry+' 견과류 제외. 연락처 010-0000-0000'});
  assert(d.ready);
  assert.match(d.reply,/자막은 별도/);assert.match(d.reply,/원본/);assert.doesNotMatch(d.reply,/010-/);
  assert.equal(parse({op:'parse',text:'상품: 홍보 영상\n단위: 편'}).unit,'편');
  assert(!parse({op:'parse',text:'단위: 장\n단위: 편'}).unit);
});
test('the rate table is atomic, exact and bounded',()=>{
  const header='품목,단가,단위\n',row='홍보 영상,"350,000",편';
  assert.deepEqual(parseSheet(header+row),[{product:base.product,unit:base.unit,price:base.price}]);
  for(const tail of [row+'\n홍보영상,350000,편','사진,100,','사진,1.2,장','=SUM(A1),1,건','사본,1000000001,개','영화,3,편,4',Array.from({length:101},(_,k)=>'작업'+k+',100,장').join('\n')])
    assert.throws(()=>parseSheet(header+tail),{code:'VALUE'},tail);
});
function fixture(){
  const o={ref:'R',tasks:[]};let id=1;
  const ctx={owner:'A',today:'2026-12-18',basis:'X',clean:line,key:()=>String(id++)};
  const run=c=>J.apply(o,{orderRef:'order',rev:'v',...c},ctx);
  return {o,ctx,run};
}
const facts={promised:'2027-01-06',payBy:'2027-01-10',revisions:0,stage:'working'};
const code={alias:'First',code:'Order1'};
const cmd={op:'planCase',mode:'new',...code,fee:200,discount:100,paid:400,due:'2026-12-22',facts,quote:{...base,inquiry:'홍보 영상 2편 2027-01-04 희망, 수정 2회'}};
test('multi-product catalog requires an explicit current match and keeps old deals',()=>{
  const {run,o,ctx}=fixture();
  const rates=[{product:base.product,price:base.price,unit:'편'},{product:'로고 영상',price:123,unit:'편'}];
  assert.throws(()=>run({op:'catalogCase',rates,consent:false}),{code:'CONSENT'});
  run({op:'catalogCase',rates,consent:true});
  for(const inquiry of ['3편','로고 영상 2편','영상 1편','홍보 영상과 로고 영상 2편','홍보 영상 말고 로고 영상 1편']){
    assert.equal(run({...cmd,quote:{...base,inquiry}}).total,null,inquiry);
  }
  const plan=run(cmd);assert(plan.canSave);assert.equal(plan.total,700100);
  const save={...cmd,op:'saveCase',ticket:plan.ticket,consent:true};
  assert.throws(()=>run({...save,facts:{...facts,revisions:2}}),{code:'STALE'});
  run(save);run({op:'catalogCase',rates:rates.map(r=>({...r,price:17})),consent:true});
  assert.equal(run({...cmd,code:'Order2'}).total,null);
  const snap=J.report(o,ctx.today);
  assert.equal(snap.book[0].price,350000);assert.equal(snap.book[0].facts.revisions,0);
  assert.equal(snap.book[0].facts.wish,'2027-01-04');
  assert.equal(snap.book[0].facts.requested,2);
  assert.throws(()=>run({op:'postponeCase',...code,confirm:true,due:ctx.today}));
  run({op:'postponeCase',...code,confirm:true,due:'2026-12-29'});
  J.validate(o,line);assert.equal(o.tasks.length,1);assert.equal(o.tasks[0].due,'2026-12-29');
  assert(J.report(o,'2027-01-11').attention[0].reasons.length>=3);
  const backup=run({op:'exportCase',...code,confirm:true});
  const other=fixture(),restore={op:'restoreCase',confirm:true,...backup,due:cmd.due};
  other.ctx.owner='B';assert.throws(()=>other.run(restore));
  other.ctx.owner='A';other.run(restore);
  const r=J.report(other.o,ctx.today).book[0];assert.equal(r.paid,null);assert.equal(r.facts.stage,'open');assert.equal(r.facts.revisions,0);
  const doc=run({op:'pdfCase',...code,logo:false,confirm:true});
  for(const k of ['alias','code','mark','owner','inquiry','due','stage','taskId'])assert(!Object.hasOwn(doc,k)&&!Object.hasOwn(doc.facts,k));
});
// 12-19 저장한 가격표를 통째로 비운다. 빈 목록은 실수로 온 것이라 여전히 받지 않고, 비우기는 null로만 온다.
// 장부에는 빈 목록을 남기지 않고 칸째 지운다. 빈 목록이 남으면 앞 판 앱과 지금 검사가 장부를 손상된 것으로 본다
test('emptying the saved rate list needs consent, removes the field and keeps every saved deal',()=>{
  const {run,o,ctx}=fixture();
  const rates=[{product:base.product,price:base.price,unit:'편'},{product:'로고 영상',price:123,unit:'편'}];
  const empty=consent=>run({op:'catalogCase',rates:null,consent});
  assert.throws(()=>empty(true),{code:'MISSING'});
  run({op:'catalogCase',rates,consent:true});
  const plan=run(cmd);run({...cmd,op:'saveCase',ticket:plan.ticket,consent:true});
  // 조건을 한 번 바꾸고 결과를 적어, 되돌리기 기록과 표시가 있는 거래로 본다
  const edit={...cmd,mode:'edit',quote:{...base,qty:3,inquiry:'홍보 영상 3편으로 변경'}},next=run(edit);
  run({...edit,op:'saveCase',ticket:next.ticket,consent:true});run({op:'markCase',...code,mark:'held'});
  const before=structuredClone(o);
  assert.equal(before.journey.book[0].previous.data.qty,2);
  assert.throws(()=>empty(false),{code:'CONSENT'});
  for(const bad of [[],undefined,'',0,{}])assert.throws(()=>run({op:'catalogCase',rates:bad,consent:true}),{code:'VALUE'});
  assert.deepEqual(o,before);
  assert.equal(empty(true),undefined);
  assert(!Object.hasOwn(o.journey,'rates'));J.validate(o,line);
  assert.deepEqual(J.report(o,ctx.today).rates,[]);
  assert.deepEqual([o.journey.book,o.tasks,o.journey.days],[before.journey.book,before.tasks,before.journey.days]);
  assert.throws(()=>empty(true),{code:'MISSING'});
  run({op:'undoCase',...code,confirm:true});assert.equal(o.journey.book[0].data.qty,2);
  // 비운 뒤에는 견적칸에 적은 단가로 계산하고, 같은 표를 다시 저장하면 앞처럼 품목과 단가를 대조한다
  const free={...cmd,code:'Order2',paid:0,quote:{...base,price:17,inquiry:'홍보 영상 2편'}};
  assert.equal(run(free).total,17*2+200-100);
  assert.throws(()=>run({op:'rateQuoteCase',quote:{...base,inquiry:'홍보 영상 2편'}}),{code:'VALUE'});
  run({op:'catalogCase',rates,consent:true});
  assert.deepEqual(J.report(o,ctx.today).rates,rates);
  assert.equal(run(free).total,null);
});
// 12-19 내가 다시 볼 날짜는 화면과 본체 글 어디서나 「내부 확인일」 한 이름으로 부른다
test('the date I check again has one name in the summary and in the reasons',()=>{
  const {run,o,ctx}=fixture();
  const plan=run(cmd);
  assert.match(plan.quote,/내부 확인일 2026-12-22/);
  run({...cmd,op:'saveCase',ticket:plan.ticket,consent:true});
  const [due]=J.report({...o,tasks:o.tasks},'2026-12-22').attention;
  assert.deepEqual(due.reasons,['내부 확인일(2026-12-22)이 되었습니다.']);
  assert.doesNotMatch(JSON.stringify([plan,due,require('../src/solio-offer-text.cjs'),require('../src/solio-journey-text.cjs')]),/후속 (?:기한|확인일)/);
});
test('cadence cannot be mixed with duration and pre-sale payments are distinct',()=>{
  for(const prefix of ['주에','한 주에','일주일에','평일에','주말에','주마다','매주']){
    assert.equal(total(prefix+' 홍보 영상 2편씩 3개월 부탁드립니다'),null,prefix);
  }
  for(const msg of ['수정 2번 후 결제할게요','두 번에 나눠 결제할게요']){
    assert.equal(total('홍보 영상 2편, '+msg),700000,msg);
  }
  const {run}=fixture();
  const rates=[{product:'영상',price:1000,unit:'편'},{product:base.product,price:base.price,unit:'편'}];
  run({op:'catalogCase',rates,consent:true});
  const plan=run(cmd);assert.equal(plan.total,700100);
  assert.equal(run({...cmd,quote:{...base,inquiry:'홍보 영상 및 영상 2편'}}).total,null);
  run({...cmd,op:'saveCase',consent:true,ticket:plan.ticket});
  const change=qty=>run({...cmd,mode:'edit',quote:{...base,inquiry:'2편 말고 3편으로 변경',qty}});
  assert.equal(change(3).total,1050100);assert.equal(change(2).total,null);
});
test('reject hidden or calculated Excel rows even if the cached value looks valid',()=>{
  const {newZip}=require('../src/office-ooxml.cjs');
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const s=v=>'<c t="inlineStr"><is><t>'+v+'</t></is></c>';
  const sheet=(attrs='',formula='')=>Buffer.from(newZip([
    ['xl/workbook.xml','<workbook xmlns:r="'+rel+'"><sheets><sheet name="A" sheetId="1" r:id="r1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="r1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml','<worksheet><sheetData><row>'+s('상품')+s('단위')+s('단가')+'</row><row '+attrs+'>'+s('가방')+s('개')+'<c>'+formula+'<v>35000</v></c></row></sheetData></worksheet>']
  ]));
  assert.equal(parseSheet(sheet(),'xlsx')[0].price,35000);
  for(const doc of [sheet('hidden="1"'),sheet('','<f>1+1</f>')])assert.throws(()=>parseSheet(doc,'xlsx'),{code:'VALUE'});
});
test('the native picker waits outside the lock and rechecks the same deal at write time',async t=>{
  const {output}=require('../src/solio-offer-document.cjs');
  const {html}=require('../src/solio-offer-sheet.cjs');
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'offer-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const {run}=fixture();
  run({...cmd,op:'saveCase',consent:true,ticket:run(cmd).ticket});
  const pdf={op:'pdfCase',...code,logo:false,confirm:true};
  const first=run(pdf);
  assert(!html({...first,brand:'<b>test</b>',terms:'<img onerror=x>'}).includes('<img onerror=x>'));
  const filePath=path.join(dir,'quote.pdf'),dialog={showSaveDialog:async()=>({filePath,canceled:false})};
  let changed=true;
  const inspect=async commit=>commit?commit(changed?{...first,price:1}:first):first;
  const print=()=>output({cmd:pdf,inspect,first,dialog,render:async()=>Buffer.from('%PDF-1.7\n%%EOF\n')});
  await assert.rejects(print(),{code:'STALE'});assert(!fs.existsSync(filePath));
  changed=false;assert.deepEqual(await print(),{saved:true});
  await assert.rejects(print(),{code:'EXISTS'});
  dialog.showSaveDialog=async()=>({canceled:true});
  await assert.rejects(print(),{code:'CANCELLED'});
});
test('payment mixed with a change or balance does not reveal or recalculate unconfirmed amounts',()=>{
  const {run}=fixture();
  const a=run(cmd);run({...cmd,op:'saveCase',ticket:a.ticket,consent:true});
  for(const mode of ['read','edit'])for(const inquiry of ['홍보 영상 3편으로 수량 변경할게요. 결제가 두 번 됐어요','계약금 넣었어요. 잔금 알려주세요']){
    const input={...cmd,mode,quote:{...base,inquiry,qty:3}};
    if(mode==='read')delete input.facts;
    const q=run(input);
    assert(!q.canSave&&!q.ticket&&!q.previous&&q.total===null&&q.left===null&&!q.quote);
    assert(!q.reply.includes('원입니다'));
  }
  const changed={...cmd,mode:'edit',quote:{...base,qty:2,inquiry:'납기를 2027-02-10으로 변경하고 수정 4회 요청합니다.'}};
  const q=run(changed);assert(q.canSave);assert.match(q.quote,/2027-02-10/);assert.match(q.quote,/2027-01-06/);
  run({...changed,op:'saveCase',ticket:q.ticket,consent:true});
  const doc=run({op:'pdfCase',...code,confirm:true,logo:false});assert.equal(doc.facts.requested,4);assert.equal(doc.facts.wish,'2027-02-10');
  assert.equal(doc.facts.promised,facts.promised);assert.equal(doc.facts.revisions,0);
  assert(!run({...changed,quote:{...base,qty:2,inquiry:'납기 2027-02-30으로 변경'}}).canSave);
});
test('clear adult-only service and exclusions, nonempty fallback when a required field is missing',()=>{
  const r=quote({...base,product:'',terms:'자막은 별도',inquiry:'영상 2편 자막도 포함인가요?'});
  assert(!r.ready&&r.reply&&r.questions.length);
  assert.equal(total('기념일 케이크 1개 견과류 제외하고 부탁드립니다',{industry:'제과점',product:'기념일 케이크',unit:'개'}),350000);
  assert.equal(total('원데이 클래스 성인 2명, 아이 1명은 제외하고 성인만 신청합니다',{industry:'공방',product:'원데이 클래스',unit:'명'}),700000);
  assert.equal(total('자전거 정비 10대 견적 요청',{industry:'정비',product:'자전거 정비',unit:'대'}),3500000);
  assert.equal(total('10대 학생 자전거 정비 견적 요청',{industry:'정비',product:'자전거 정비',unit:'대'}),null);
});
test('frequency boundaries, words adjacent to numbers and completed installments',()=>{
  for(const q of ['홍보 영상 주 2편씩 3개월','홍보 영상 주 2편씩 3개월 견적','한 주 2편씩 3개월','홍보 영상 주에 2편씩 3개월',
    '주중에 홍보 영상 2편씩 3개월 부탁드립니다','격일로 홍보 영상 2편씩 3개월 부탁드립니다','홍보 영상 2편씩 3개월 격월로 부탁드립니다'])assert.equal(total(q),null,q);
  assert.equal(total('매월 홍보 영상 2편씩 3개월 부탁드립니다. 가능한 일정 알려주세요'),2100000);
  assert.equal(total('네일 관리 2회씩 3개월',{product:'네일 관리',unit:'회'}),2100000);
  const {run}=fixture();run({...cmd,op:'saveCase',ticket:run(cmd).ticket,consent:true});
  for(const mode of ['read','edit'])for(const part of ['두 번에 나눠 결제했어요','결제를 두 번으로 나눠 했어요','2번에 나눠 결제 완료했습니다',
    '두 번에 나눠 결제했습니다. 잔금 알려주세요','결제는 두 번에 나눠 했습니다. 잔금 남았나요?','2번으로 분할 결제 완료했습니다']){
    const c={...cmd,mode,quote:{...base,inquiry:'홍보 영상 3편 수량 변경 '+part,qty:3}};
    if(mode==='read')delete c.facts;
    const v=run(c);assert(!v.ticket&&!v.canSave&&!v.previous&&v.total===null&&v.left===null);
  }
  const tryEdit=inquiry=>run({...cmd,mode:'edit',quote:{...base,inquiry,qty:2}});
  assert(tryEdit('납기 변경 부탁드려요. 납기 수정 2027-01-15로 해주세요').canSave);
  assert(!tryEdit('납기 변경, 수정 2~3회 요청합니다').canSave);
});
test('a second count or an exception overrides the repeat estimate',()=>{
  const start='매월 홍보 영상 2편씩 3개월 부탁드립니다. ';
  for(const part of ['한 편은 빼 주세요','두 편을 더 부탁드려요','한 달은 쉬고 진행할게요','두 개월은 쉬어 주세요','여섯 편은 빼 주세요','마지막 달은 빼 주세요','열 편으로 변경','추가 요청입니다']){
    assert.equal(total(start+part),null,part);
  }
  for(const part of ['가능한 일정 알려 주세요','네일 홍보용입니다','세일 일정 알려주세요'])assert.equal(total(start+part),2100000,part);
  assert.equal(total('매월 세일 홍보 영상 2편씩 3개월 부탁드립니다'),2100000);
  const host={product:'행사 사회',industry:'방송 진행',unit:'시간'};
  assert.equal(total('행사 사회 2시간씩 3일간 부탁합니다.',host),2100000);
  assert.equal(total('행사 사회 2시간씩 3일간 한 시간은 빼주세요.',host),null);
  assert.equal(total('행사 사회 한 시간을 포함해 2시간씩 3일간 부탁합니다.',host),null);
  for(const part of ['네일만 부탁드립니다','네일도 가능한가요','네일에 맞춰 부탁드립니다']){
    assert.equal(total('네일 관리 2회씩 3개월 '+part,{product:'네일 관리',unit:'회'}),2100000,part);
  }
});
test('a future installment never hides another billing signal',()=>{
  const {run}=fixture();run({...cmd,op:'saveCase',ticket:run(cmd).ticket,consent:true});
  const intro='홍보 영상 2편 견적 부탁드려요. ';
  const edit=inquiry=>run({...cmd,mode:'edit',quote:{...base,inquiry,qty:3}});
  for(const q of ['결제는 두 번에 나눠서 할 수 있나요?','두 번에 나눠 결제해도 되나요?','두 번에 나누어서 결제할 예정입니다']){
    assert.equal(total(intro+q),700000,q);
    assert(edit('홍보 영상 3편으로 변경, '+q).canSave,q);
    assert.equal(total(intro+q+' 선금 보냈어요'),null,q);
  }
  for(const q of ['선금은 냈고 잔금은 두 번에 나눠 낼 수 있나요?','두 번에 나눠 결제하려 했는데 전액이 나갔어요','수정은 두 번 청구됐어요','두 번에 나눠 결제했어요','두 번에 나눠 결제할 수 있었는데 안 됐어요']){
    assert.equal(total(intro+q),null,q);assert(!edit('홍보 영상 3편으로 변경, '+q).canSave,q);
  }
});

test('ordinary Korean nouns, revision counts and payment questions keep their own context',()=>{
  for(const text of ['세부 견적 알려주세요','가능한 시간 알려주세요','궁금한 부분은 연락 주세요','가능한 일정 주세요','이 부분은 알려주세요']){
    assert.equal(total('매월 홍보 영상 2편씩 3개월 부탁드립니다. '+text),2100000,text);
  }
  for(const text of ['사장님, ','이번에 ','구매 문의드립니다. '])assert.equal(total(text+'매월 홍보 영상 2편씩 3개월 부탁드립니다.'),2100000,text);
  const {run}=fixture();run({...cmd,op:'saveCase',ticket:run(cmd).ticket,consent:true});
  for(const q of ['결제는 두 번에 할 수 있나요?','분할 결제 두 번 가능한가요?','수정 2번 가능한가요? 결제는 카드로 할게요','수정은 두 번 포함인가요? 결제는 계좌이체 되나요?','정기결제 가능한가요?','내부 승인 완료되어']){
    assert.equal(total('홍보 영상 2편 견적 부탁드려요. '+q),700000,q);
    const v=run({...cmd,mode:'edit',quote:{...base,inquiry:'홍보 영상 3편으로 변경, '+q,qty:3}});
    assert(v.canSave,q);
  }
  assert.equal(total('내부 승인 완료되어 홍보 영상 2편 견적 부탁드립니다'),700000);
  assert.equal(total('홍보 영상 2편 카드 승인 완료'),null);
});

test('an old deal can be edited without silently assigning a stage',()=>{
  const {run,o,ctx}=fixture();
  const blank={promised:'',payBy:'',revisions:null,stage:''};
  const legacy={...cmd,quote:{...base,inquiry:'홍보 영상 2편 견적 부탁드립니다'}};
  delete legacy.facts;
  assert.throws(()=>run({...legacy,facts:blank}));
  run({...legacy,op:'saveCase',ticket:run(legacy).ticket,consent:true});
  assert(!J.report(o,ctx.today).book[0].facts);
  const update={...legacy,mode:'edit',facts:blank,quote:{...base,inquiry:'홍보 영상 3편으로 변경',qty:3}};
  assert(!run({...update,quote:{...base,inquiry:'홍보 영상 2편으로 변경',qty:2}}).canSave);
  const preview=run(update);assert(preview.canSave);
  run({...update,op:'saveCase',ticket:preview.ticket,consent:true});
  J.validate(o,line);assert(!J.report(o,ctx.today).book[0].facts?.stage);
  const printed=run({op:'pdfCase',...code,logo:false,confirm:true});
  assert.equal(printed.before,700100);assert.equal(printed.total,1050100);
  assert.equal(J.report(o,ctx.today).book[0].previousTotal,printed.before);
  const withDue={...update,facts:{...blank,promised:'2027-01-09'}};
  run({...withDue,op:'saveCase',ticket:run(withDue).ticket,consent:true});
  J.validate(o,line);assert.equal(J.report(o,ctx.today).book[0].facts.stage,'');
  assert.equal(J.report(o,ctx.today).book[0].previousTotal,1050100);
  const setStage={...update,facts};run({...setStage,op:'saveCase',ticket:run(setStage).ticket,consent:true});
  assert.throws(()=>run(update));
});

test('boundaries for noun phrases, separate requests and completed payments',()=>{
  const repeated='매월 홍보 영상 2편씩 3개월 부탁드립니다. ';
  for(const q of ['깔끔한 편집 부탁드려요','가능한 주차 공간 있나요?','가능한 장소 알려주세요','항목 구분해서 알려주세요','일부 자막 포함인가요?','가능한 일정 주세요']){
    assert.equal(total(repeated+q),2100000,q);
  }
  for(const q of ['이건','이쪽으로','이달부터','유한회사 솔리오입니다.'])assert.equal(total(q+' '+repeated),2100000,q);
  const {payment}=require('../src/solio-offer.cjs');
  for(const q of ['정기 결제 가능한가요?','분기 결제 가능한가요?','카드 수기 결제 되나요?','납기, 결제는 카드로 할게요','결제는 두 번으로 가능한가요?','분할 결제는 두 번으로 가능한가요?','결제는 두 번에 나눠서 할 예정이고 취소 규정도 알려주세요','두 번에 나눠서 결제할 수 있다고 들었는데 가능한가요?','두 번에 나눠서 결제가 가능한가요?','두 번으로 분할해서 결제할 수 있나요?','수정 2번 가능한가요? 카드 결제 원합니다','카드 결제 가능한가요? 수정은 두 번 부탁드려요','수정 2번 가능하고 카드 결제 되나요?']){
    assert(!payment(q),q);
    assert.equal(total('홍보 영상 2편 견적 부탁드려요. '+q),700000,q);
  }
  for(const q of ['기결제 내역 부탁해요','기 결제 확인됩니다','카드 승인됐어요','수정 2번 청구됐는데요','두 번에 나눠서 결제하려 했는데 전액이 나갔습니다'])assert(payment(q),q);
});

test('compound counts and card approval evidence survive ordinary noun and installment handling',()=>{
  for(const phrase of ['총 열두 편이에요','열한 번','열다섯 편','한두 편','두세 편','서너 편','스물두 편을 요청해요']){
    assert.equal(total('매월 홍보 영상 2편씩 3개월 부탁드립니다. '+phrase),null,phrase);
  }
  for(const q of ['두 번에 나눠 결제할 예정이었는데 한 번에 다 빠졌어요','두 번에 나눠서 결제할 수 있다고 했는데 한 번에 다 나갔어요','카드 결제가 승인됐어요','카드가 승인됐어요','카드로 승인 완료됐어요']){
    assert.equal(total('홍보 영상 2편 '+q),null,q);
  }
});


// 12-17 재개: 12-16 독립 검수가 남긴 반례 둘(보관함 검증결과_배포보류.md 「남은 문제」, 지적표 core6 CA1, CA2).
test('(가) a file handoff and a part missing from the last job are not a payment',()=>{
  const Offer=require('../src/solio-offer.cjs');
  const a='홍보 영상 2편 견적 부탁드려요. 파일은 한 번에 보내주세요. 지난번 영상은 자막이 빠졌어요';
  const b='영상은 두 편으로 나눠 주세요. 지난번 광고 나갔을 때 반응이 좋았어요';
  for(const q of [a,a.replace(/\. /gu,' '),b,b.replace(/\. /gu,' '),'광고가 두 번 나갔어요','지난번 영상은 자막이 두 번 빠졌어요',
    '파일은 한꺼번에 보내 주세요. 지난번엔 원본이 빠졌어요','사진은 두 번에 나눠 보내주세요 지난번엔 한 장이 빠져 있었어요','촬영은 두 번 찍혔어요',
    '지난번에도 그랬는데 또 자막이 빠졌어요','카드 결제 되나요? 자막이 빠졌어요'])
    assert(!Offer.payment(q),q);
  assert.equal(quote({...base,inquiry:'지난번에도 그랬는데 또 자막이 빠졌어요'}).kind,'issue');
  // 바라는 말은 누락이 아니라 새 견적이다
  for(const q of ['홍보 영상 2편 견적 부탁드려요. 자막은 빠져 있어도 돼요','홍보 영상 2편 견적 부탁드려요. 로고가 빠졌으면 좋겠어요'])
    assert.equal(total(q),700000,q);
  const n=quote({...base,inquiry:'홍보 영상 2편 견적 부탁드려요. 파일은 한 번에 보내주세요'});
  assert.equal(n.total,700000);assert(n.flags.includes(Offer.T.handoff)&&n.reply.includes(Offer.T.handoffReply));
  // 돈 낱말이 같은 문장에 있으면 그대로 결제 문의다
  for(const q of ['두 번에 나눠 결제할 예정이었는데 한 번에 다 빠졌어요','카드에서 두 번 빠져나갔어요','한 번에 결제했는데 금액이 두 번 나갔어요','카드가 두 번 찍혔어요'])
    assert(Offer.payment(q),q);
  // 12-17 재개 검수 CA2: 쉼표나 「…요」로 끝난 앞 물음을 건너 뒤 문장의 「빠졌어요」가 카드에 붙지 않는다
  for(const q of ['카드 결제 되나요, 지난번 자막이 빠졌어요','카드 결제 되나요 지난번 자막이 빠졌어요','계좌 이체도 되나요, 지난번 광고는 나갔어요',
    '카드 결제 되나요 지난번 자막이 두 번 빠졌어요','카드뉴스 10장 견적 부탁드려요. 지난번 카드뉴스는 자막이 빠졌어요','통장 사본 파일이 빠졌어요',
    '결제는 카드로 할게요, 지난번엔 로고도 빠졌어요'])
    assert(!Offer.payment(q),q);
  // 쉼표가 주어와 동사 사이에 있거나 주어가 없어도 돈이 나간 말은 그대로 결제 문의다
  for(const q of ['카드로 결제한 돈이, 두 번 빠졌어요','카드에서 두 번이나 빠졌어요','통장에서, 전액 빠져나갔어요','계좌에서 어제 빠졌어요',
    '카드 값이 두 번 빠졌어요','카드 값이 많이 빠졌어요','카드에서 많이 빠졌어요','카드로 했거든요 근데 또 빠졌어요','사장님 카드에서 두 번 찍혔어요',
    '제 카드는 두 번 빠졌어요','고객님이 카드에서 두 번 빠졌다고 하세요'])
    assert(Offer.payment(q),q);
  const r=quote({...base,inquiry:a});
  assert.equal(r.kind,'issue');assert.equal(r.total,null);assert(!r.ready);
  assert(!r.reply.includes(Offer.T.contract)&&!r.flags.includes(Offer.T.contract));
  assert(r.flags.includes(Offer.T.omission),'작업 누락을 따로 짚는다');
  assert(r.flags.includes(Offer.T.handoff),'파일 전달을 따로 짚는다');
  assert.match(r.reply,new RegExp(Offer.T.omissionReply));assert.match(r.reply,new RegExp(Offer.T.handoffReply));
  // 거래를 고른 조회에서도 결제 문의로 원장을 가리지 않는다
  const {run}=fixture();run({...cmd,op:'saveCase',ticket:run(cmd).ticket,consent:true});
  const c={...cmd,mode:'read',quote:{...base,inquiry:a}};delete c.facts;
  const v=run(c);assert(v.previous,'조회는 원래 거래를 보인다');assert(!v.reply.includes(Offer.T.contract));
  assert(v.flags.includes(Offer.T.omission)&&v.flags.includes(Offer.T.handoff));
});
test('(나) another count next to a repeat holds the amount and the save until the quantity is confirmed',()=>{
  const repeat='매월 2편씩 3개월, ';
  for(const phrase of ['총 네다섯 편','총 네다섯 편이에요','세네 편 정도요','네댓 편','총 대여섯 편이요','총 다섯 편','총 5편','합쳐서 다섯 편','전체 4편이요','모두 여섯 편'])
    assert.equal(total(repeat+phrase),null,phrase);
  const q=quote({...base,inquiry:'홍보 영상 매월 2편씩 3개월, 총 네다섯 편'});
  assert(!q.ready&&q.qty===null&&q.total===null);
  assert(q.questions.some(x=>/수량/u.test(x)),'수량을 묻는다');
  const {run}=fixture();
  const plan=run({...cmd,quote:{...base,inquiry:'홍보 영상 매월 2편씩 3개월, 총 네다섯 편'}});
  assert(!plan.canSave&&!plan.ticket&&plan.total===null);
  assert.throws(()=>run({...cmd,op:'saveCase',consent:true,ticket:plan.ticket,quote:{...base,inquiry:'홍보 영상 매월 2편씩 3개월, 총 네다섯 편'}}));
  // 다른 수량이 없으면 반복 계산은 그대로다
  assert.equal(total('매월 홍보 영상 2편씩 3개월 부탁드립니다'),2100000);
});
test('F3 the suggested PDF name never repeats in a day and keeps the internal codes out',async()=>{
  // 같은 날 두 번째 PDF가 같은 기본 이름에 막혀 몇 번을 다시 해도 실패하던 지적(12-16 F3). 고객에게 나가는 파일이라 별칭과 코드는 이름에 넣지 않는다.
  const {output}=require('../src/solio-offer-document.cjs');
  const names=[];
  const dialog={showSaveDialog:async o=>{names.push(o.defaultPath);return {canceled:true}}};
  const cmd={op:'pdfCase',alias:'guest01',code:'case2026a',logo:false,confirm:true};
  const print=(first,at)=>output({cmd,first,inspect:async()=>first,dialog,render:async()=>null,now:()=>Date.parse(at)});
  const first={date:'2026-12-17',before:null};
  await assert.rejects(print(first,'2026-12-17T01:00:00Z'),{code:'CANCELLED'});
  await assert.rejects(print(first,'2026-12-17T01:00:01Z'),{code:'CANCELLED'});
  await assert.rejects(print({...first,before:700000},'2026-12-17T01:00:02Z'),{code:'CANCELLED'});
  assert.equal(new Set(names).size,3,names.join(' '));
  for(const n of names){assert.match(n,/\.pdf$/);assert(!n.includes('guest01')&&!n.includes('case2026a'),n)}
  assert.equal(names[0],'견적서-2026-12-17-100000.pdf');
  assert.equal(names[2],'변경견적서-2026-12-17-100002.pdf');
});
// 12-17 재개 검수 CA6: 약속 칸이 생기기 전에 저장한 거래를 약속 칸 없이 고쳐도 「접수」 단계를 말없이 붙이지 않는다
test('editing a deal saved before deal terms existed does not quietly add a stage',()=>{
  const {o,ctx,run}=fixture();
  const legacy={...cmd,quote:{...base,inquiry:'홍보 영상 2편'}};delete legacy.facts;
  const p=run(legacy);run({...legacy,op:'saveCase',ticket:p.ticket,consent:true});
  assert.equal(J.report(o,ctx.today).book[0].facts,undefined);
  const e={...legacy,mode:'edit',quote:{...base,qty:2,inquiry:'납기를 2027-02-10으로 변경하고 수정 3회 요청합니다.'}};
  const q=run(e);assert(q.canSave);run({...e,op:'saveCase',ticket:q.ticket,consent:true});
  const f=J.report(o,ctx.today).book[0].facts;
  assert.deepEqual([f.stage,f.wish,f.requested],['','2027-02-10',3]);
});
// 12-17 재개 검수 CA3, CA4: 가짜 확인 함수 말고 시작 서비스와 책상 잠금을 그대로 거쳐 PDF를 쓴다
test('the PDF save goes through the starter and the desk lock',async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomUUID}=require('node:crypto');
  const {createSolioStarter}=require('../src/solio-starter.cjs'),{createSolioCanon}=require('../src/solio-canon.cjs');
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'offer-desk-')),out=fs.mkdtempSync(path.join(os.tmpdir(),'offer-pdf-'));
  t.after(()=>{for(const d of [userData,out])fs.rmSync(d,{recursive:true,force:true,maxRetries:3})});
  const auth={signedIn:true,sessionGeneration:1,account:{synk_user_id:randomUUID()}},getAuthState=()=>auth;
  const canon=createSolioCanon({userData,getAuthState}),orderRef='e'.repeat(64);
  const server={ok:true,phase:'paid',test:true,price:490000,orderRef,days:[0,7,30].map(day=>({day,date:'2026-12-16',due:true,done:false}))};
  let target=path.join(out,'견적서.pdf'),during=null,rendered=0;
  const offerDialog={showSaveDialog:async()=>{if(during)await during();return {canceled:false,filePath:target}}};
  const make=()=>createSolioStarter({userData,getAuthState,canon,now:()=>Date.parse('2026-12-16T02:00Z'),getAccessToken:async()=>'test',
    fetcher:async()=>new Response(JSON.stringify(server)),offerDialog,renderOffer:async()=>{rendered++;return Buffer.from('%PDF-1.7\n%%EOF\n')}});
  const first=make(),other=make();
  const stamp=(await canon.snapshot()).sessionStamp;
  assert((await first.run({action:'setup',stamp,version:0,profile:{brand:'보람',industry:'광고 영상',product:'홍보 영상',price:350000,target:'소상공인'}})).ok);
  const desk=(starter,c)=>starter.run({action:'desk',version:1,stamp,payload:JSON.stringify({...c,orderRef})});
  const s=(await desk(first,{op:'list'})).desk;
  const plan={op:'planCase',mode:'new',...code,rev:s.rev,quote:{...base,inquiry:'홍보 영상 2편'},fee:0,discount:0,paid:0,due:s.today,facts};
  const p=(await desk(first,plan)).desk;assert(p.canSave);
  const saved=await desk(first,{...plan,op:'saveCase',ticket:p.ticket,consent:true});assert(saved.ok,saved.code);
  const pdf=rev=>({op:'pdfCase',rev,...code,logo:false,confirm:true});
  let r=await desk(first,pdf(saved.desk.rev));
  assert(r.ok,r.code);assert.equal(r.desk.saved,true);assert.equal(fs.readFileSync(target,'latin1').slice(0,5),'%PDF-');
  // 저장 창에서 이미 있는 파일을 골라도 덮지 않고, 같은 이름이라는 까닭을 돌려준다
  r=await desk(first,pdf(saved.desk.rev));assert.deepEqual([r.ok,r.code],[false,'EXISTS']);
  // 저장 창이 열린 사이 다른 창에서 거래를 고치면 쓰지 않는다
  target=path.join(out,'둘째.pdf');
  during=async()=>{
    during=null;
    const e={...plan,mode:'edit',rev:saved.desk.rev,quote:{...base,qty:3,inquiry:'홍보 영상 3편으로 수량 변경할게요'}};
    const q=(await desk(other,e)).desk;assert(q.canSave);
    assert((await desk(other,{...e,op:'saveCase',ticket:q.ticket,consent:true})).ok);
  };
  const before=rendered;
  r=await desk(first,pdf(saved.desk.rev));
  assert.deepEqual([r.ok,r.code],[false,'STALE']);assert(!fs.existsSync(target));assert.equal(rendered,before);
  // 저장 창이 열린 사이 계정이 바뀌어도 쓰지 않는다
  const now=(await desk(first,{op:'list'})).desk;
  during=async()=>{during=null;auth.sessionGeneration=2};
  r=await desk(first,pdf(now.rev));
  assert.equal(r.ok,false);assert.equal(r.code,'ACCOUNT_CHANGED');assert(!fs.existsSync(target));
});

// 12-17 재개 검수 카본 A2: 반복 수량 뒤에 어림 수량이나 상품 단위가 붙은 다른 수량이 있으면 곱하지 않는다
test('a rough or differently counted total next to a repeat holds the amount',()=>{
  for(const q of ['매월 홍보 영상 2편씩 3개월, 네다섯 편인가요?','매월 홍보 영상 2편씩 3개월 네댓 편인데 가능할까요?','매월 홍보 영상 2편씩 3개월, 총 예닐곱 편인가요?',
    '매월 홍보 영상 2편씩 3개월, 다섯 편밖에 안 되나요'])
    assert.equal(total(q),null,q);
  const session={product:'코칭',industry:'컨설팅',unit:'세션',price:100000};
  assert.equal(total('매월 2세션씩 3개월',session),600000);
  for(const q of ['매월 2세션씩 3개월, 네다섯 세션','매월 2세션씩 3개월, 다섯 세션인가요'])assert.equal(total(q,session),null,q);
  assert.equal(total('매월 홍보 영상 2편씩 3개월 부탁드려요'),2100000);
});
// 12-17 재개 검수 카본 A3: 사람이 빠진 말은 인원 변경이지 지난 작업의 누락이 아니다
test('a person dropping out is not a missing part of the last job',()=>{
  const {asides}=require('../src/solio-offer.cjs');
  const klass={industry:'공방',product:'원데이 클래스',unit:'명',price:50000};
  assert.notEqual(quote({...base,...klass,inquiry:'일행 한 명이 빠졌어요. 원데이 클래스 2명 신청합니다'}).kind,'issue');
  for(const q of ['일행 한 명이 빠졌어요','친구가 빠졌어요','두 분이 빠졌어요','2명이 빠졌어요'])assert(!asides(q).omission,q);
  for(const q of ['자막이 빠졌어요','부분이 빠졌어요','영상 10분이 빠졌어요','설명이 빠졌어요'])assert(asides(q).omission,q);
});
// 12-17 재개 검수 카본 A4: 기준 품목 이름이 있어도 다른 품목을 수량과 함께 적었으면 금액을 내지 않는다
test('another product written next to the base product holds the amount',()=>{
  const cake={industry:'제과점',product:'기념일 케이크',unit:'개'};
  assert.equal(total('기념일 케이크와 쿠키 2개 견적 부탁드립니다',cake),null);
  assert.equal(total('홍보 영상과 릴스 2편 견적 부탁드립니다'),null);
  assert.equal(total('홍보 영상 2편과 릴스 3편 견적 부탁드립니다'),null);
  assert.equal(total('기념일 케이크 1개 견과류 제외하고 부탁드립니다',cake),350000);
  assert.equal(total('홍보 영상 2편 견적 부탁드립니다'),700000);
});
// 12-17 재개 검수 카본 A6: 마침표 없이 이어 쓴 금액 물음과 지난 작업 누락은 결제 문의가 아니다
test('a price question run together with a missing part is not a payment',()=>{
  const Offer=require('../src/solio-offer.cjs');
  for(const q of ['홍보 영상 2편 금액 문의드려요 파일은 한 번에 보내주세요 지난번 영상은 자막이 빠졌어요',
    '카드 결제 되나요, 파일은 한 번에 보내주시고 지난번 영상은 자막이 빠졌어요','지난번에도 그랬는데 또 자막이 빠졌고 카드 결제 되나요?'])
    assert(!Offer.payment(q),q);
});
// 12-17 재개 검수 카본 A7: 단계가 없던 옛 거래에 단계만 정해도 바뀐 것으로 보고 저장할 수 있다
test('setting only the stage of a deal saved without one can be saved',()=>{
  const {o,ctx,run}=fixture();
  const legacy={...cmd,quote:{...base,inquiry:'홍보 영상 2편'}};delete legacy.facts;
  const p=run(legacy);run({...legacy,op:'saveCase',ticket:p.ticket,consent:true});
  const e={...legacy,mode:'edit',quote:{...base,qty:2,inquiry:'홍보 영상 2편'},facts:{promised:'',revisions:null,payBy:'',stage:'open'}};
  const q=run(e);assert(q.canSave);run({...e,op:'saveCase',ticket:q.ticket,consent:true});
  assert.equal(J.report(o,ctx.today).book[0].facts.stage,'open');
  const same={...e,facts:{promised:'',revisions:null,payBy:'',stage:''}};
  const {o:o2,run:run2}=fixture();const p2=run2(legacy);run2({...legacy,op:'saveCase',ticket:p2.ticket,consent:true});
  // 12-17 재개 핵심 다시 검수(Fable CA5): 손님에게 보이는 것이 그대로면 변경 견적이 아니다
  assert.equal(J.report(o,ctx.today).book[0].previousTotal,null);
  assert(!run2(same).canSave,'아무것도 바꾸지 않은 옛 거래는 저장할 것이 없다');
  assert.equal(J.report(o2,ctx.today).book[0].facts,undefined);
});

// 12-17 재개 핵심 검수(카본 A3, 총괄 전달): 계산에 쓴 수량 밖에서 상품 단위가 붙은 수가 하나라도 보이면 조사나 앞 글자와 상관없이 곱하지 않는다
test('any count with the product unit outside the repeat holds the amount',()=>{
  for(const q of ['매월 홍보 영상 2편씩 3개월, 총 네다섯 편이에요','매월 홍보 영상 2편씩 3개월, 다섯 편일까요?','매월 홍보 영상 2편씩 3개월, 다섯 편입니까?',
    '매월 홍보 영상 2편씩 3개월인데 몇 편이 되나요?','매월 홍보 영상 2편씩 3개월, 여러 편이면 할인되나요'])
    assert.equal(total(q),null,q);
  const session={product:'코칭',industry:'컨설팅',unit:'세션',price:100000};
  assert.equal(total('매월 2세션씩 3개월, 다섯 세션일까요?',session),null);
  assert.equal(total('매월 2세션씩 3개월',session),600000);
  // 12-17 재개 핵심 다시 검수(Fable CA2): 한 글자 어림 수 조각이 낱말 첫머리인 「대회」, 「서명」, 「대개」는 수가 아니다
  assert.equal(total('레슨 2회씩 4주 부탁드립니다. 대회 준비 중이에요',{product:'레슨',unit:'회'}),2800000);
  assert.equal(total('매월 홍보 영상 2편씩 3개월, 서너 편 더 될 수도 있어요'),null);
  assert.equal(total('매월 홍보 영상 2편씩 3개월, 대여섯 편일 수도 있어요'),null);
  // 12-17 재개 핵심 다시 검수(카본 A2, A7): 단위가 없거나 다른 단위, 「일까요」로 끝맺은 어림 수와 합계도 따로 센 수다
  for(const q of ['매월 홍보 영상 2편씩 3개월, 합쳐서 예닐곱이에요','매월 홍보 영상 2편씩 3개월, 네다섯 개일까요?','매월 홍보 영상 2편씩 3개월, 다섯 개일까요?','매월 홍보 영상 20편씩 4개월, 총 예순일까요?','매월 홍보 영상 2편씩 3개월, 예닐곱이에요'])
    assert.equal(total(q),null,q);
  // 앞이 다른 낱말인 「급한 편」은 수가 아니다
  assert.equal(total('매월 홍보 영상 2편씩 3개월 부탁드려요. 급한 편이라 일정 먼저 알려주세요'),2100000);
});
// 12-17 재개 핵심 검수 Fable CA1: 띄어 쓴 금액(「35만 원」)이 주어여도 돈이 빠져나간 말이다
test('a spaced amount as the subject is still money leaving the account',()=>{
  const Offer=require('../src/solio-offer.cjs');
  for(const q of ['통장에서 35만 원이 두 번 빠졌어요','카드에서 3만 원이 또 빠졌어요','35만 원이 두 번 빠져나갔어요'])assert(Offer.payment(q),q);
  assert(!Offer.payment('카드 결제 되나요, 지난번 자막이 빠졌어요'));
  // 12-17 재개 핵심 다시 검수(Fable CA8): 돈이 나간 자리(「카드에서」)를 앞에 적었거나 주어가 요금 낱말이면 돈이 나간 말이다
  for(const q of ['카드에서 이번 달 수강료가 두 번 빠졌어요','이번 달 수강료가 두 번 빠졌어요','통장에서 이번 주 레슨비가 두 번 나갔어요'])assert(Offer.payment(q),q);
  assert(!Offer.payment('지난번 영상에서 자막이 두 번 빠졌어요'));
  // 12-17 재개 핵심 다시 검수(Fable CA3): 「넣어둔」, 「넣어놓은」도 이미 낸 돈이고, 「넣어두고 기다리면 되나요」는 앞으로 할 일이다
  for(const q of ['예약금 넣어둔 거 확인 부탁드려요','계약금 넣어놓은 상태인데요','예약금 넣어놓고 기다리는 중입니다'])assert(Offer.payment(q),q);
  assert(!Offer.payment('예약금 넣어두고 기다리면 되나요?'));
  // 12-17 재개 핵심 다시 검수(카본 A4): 띄어쓰기를 지우면 「완료시작」이 되어도 끝난 입금이다. 「완료 시」, 「완료 전에」는 앞으로 할 일이다
  for(const q of ['홍보 영상 2편 입금 완료, 시작 부탁드려요','입금 완료 시간은 오후 2시입니다','입금 완료 전달드립니다','결제 완료 전화드렸어요','방금 입금 완료, 전액입니다'])assert(Offer.payment(q),q);
  for(const q of ['입금 완료 시 바로 진행되나요?','결제 완료 전에 시안 볼 수 있나요?','입금 완료 시에 알려주세요','입금 완료되면 제작 시작하나요?','입금 완료 후 진행되나요?','입금 완료시 연락 주세요'])assert(!Offer.payment(q),q);
});
// 12-17 재개 핵심 검수 Fable CA2: 「또한」, 「또는」은 다시 결제됐다는 말이 아니다
test('also and or are not a repeated charge',()=>{
  const Offer=require('../src/solio-offer.cjs');
  for(const q of ['홍보 영상 2편 견적 부탁드려요. 또한 결제는 카드로 가능한가요?','카드 또는 계좌이체로 결제 가능한가요?'])assert(!Offer.payment(q),q);
  assert.equal(total('홍보 영상 2편 견적 부탁드려요. 카드 또는 계좌이체로 결제 가능한가요?'),700000);
  for(const q of ['또 결제됐어요','또다시 결제됐어요','재차 청구됐어요','같은 금액이 또 청구됐어요'])assert(Offer.payment(q),q);
});
// 12-17 재개 핵심 검수 Fable CA4, 카본 A1: 기준 품목 바로 앞뒤에 「와 · 하고 · ,」로 다른 품목을 이어 쓰면 금액을 내지 않는다
test('another product joined to the base product holds the amount',()=>{
  const cake={industry:'제과점',product:'기념일 케이크',unit:'개'};
  for(const q of ['기념일 케이크와 초코 쿠키 2개 견적 부탁드립니다','기념일 케이크와 쿠키 각 2개 견적 부탁드립니다'])
    assert.equal(total(q,cake),null,q);
  for(const q of ['홍보 영상과 쇼츠 편집 2편 견적 부탁드립니다','홍보 영상과 로고 영상 2편 견적 부탁드립니다'])assert.equal(total(q),null,q);
  assert.equal(total('기념일 케이크 2개 견적 부탁드립니다',cake),700000);
  assert.equal(total('취소 규정과 기념일 케이크 2개 견적 부탁드립니다',cake),700000);
  assert.equal(total('홍보 영상 2편 견적 부탁드립니다'),700000);
  // 12-17 재개 핵심 다시 검수(Fable CA7): 다른 품목을 수량과 함께 앞에 쓰고 이음말로 기준 품목을 이으면 보류한다
  for(const q of ['쿠키 2개와 기념일 케이크 견적 부탁드립니다','쿠키와 기념일 케이크 2개 부탁드려요','초코 쿠키 2개랑 기념일 케이크 주세요'])assert.equal(total(q,cake),null,q);
  for(const q of ['쇼츠 2편과 홍보 영상 견적 부탁드립니다','홍보 영상과 함께 쇼츠 2편도 부탁드려요','홍보 영상과 다음 달 쇼츠 2편'])assert.equal(total(q),null,q);
  // 인사 뒤 쉼표, 물음 주제를 앞에 쓴 말, 품목 뒤에 붙인 일 낱말은 그대로 금액을 낸다
  for(const q of ['안녕하세요, 기념일 케이크 2개 부탁드려요','배송과 기념일 케이크 2개 문의드려요'])assert.equal(total(q,cake),700000,q);
  // 품목 이름 없이 다른 품목에 일 낱말을 붙이면 여전히 보류한다
  assert.equal(total('로고 제작 2편 견적 부탁드립니다'),null);
  // 12-17 재개 핵심 다시 검수(Fable CA1): 품목 뒤 딸림말은 한 품목이다
  for(const q of ['홍보 영상, 수량 2편 부탁드립니다','홍보 영상, 총 2편이요','품목: 홍보 영상, 수량: 2편','홍보 영상, 모두 2편 부탁드려요','지난번 홍보 영상과 같은 걸로 2편 부탁드립니다','홍보 영상 제작 2편, 수정 1회 부탁드립니다'])
    assert.equal(total(q),700000,q);
  // 동사 꼴로 이어 쓴 말은 다른 품목이 아니다(바탕 판과 같게 금액을 낸다)
  for(const q of ['홍보 영상하고 싶은데요 2편 견적이요','홍보 영상, 자막 포함해서 2편 부탁드려요','홍보 영상과 관련해서 2편 문의드립니다'])assert.equal(total(q),700000,q);
  // 12-17 재개 핵심 다시 검수(카본 A1): 동사 꼴 앞에 다른 품목을 쓰면 기준 품목이 없거나 이음말로 이어도 보류한다
  for(const q of ['쇼츠 편집해서 2편 견적 부탁드립니다','쇼츠편집해서 2편 견적 부탁드립니다','로고 영상 필요한데 2편 부탁드려요','릴스 제작하고 싶은데 2편 얼마인가요?','홍보 영상과 쇼츠 편집해서 2편 부탁드립니다'])assert.equal(total(q),null,q);
  for(const q of ['초코 쿠키 주문하고 싶은데 2개 부탁드립니다','답례품 쿠키 포함 20개 부탁드립니다','기념일 케이크와 초코 쿠키 포함 2개 견적 부탁드립니다','기념일 케이크하고 쿠키하고 2개 부탁드립니다'])assert.equal(total(q,cake),null,q);
  // 기준 품목을 적고 동사 꼴로 잇거나, 품목 이름 없이 일 낱말이나 딸린 사양만 동사 꼴로 쓰면 그대로 금액을 낸다
  for(const q of ['홍보 영상 제작해서 2편 부탁드립니다','홍보 영상이 필요한데 2편 부탁드려요','홍보 영상 자막 포함해서 2편 부탁드려요','홍보 영상 만들고 싶은데 2편 얼마인가요?','영상 제작해서 2편 부탁드려요','영상이 필요한데 2편 부탁드려요','급하게 필요한데 2편 가능할까요?','자막 포함해서 2편 부탁드려요','홍보 영상, 급하게 2편 부탁드려요'])assert.equal(total(q),700000,q);
  assert.equal(total('케이크 포함 2개 부탁드립니다',cake),700000);
  // 품목을 받지 않는 동사(「받고 싶은데」, 「픽업하고 싶은데」)나 토씨가 붙은 꾸밈말(「인스타용으로」), 일 낱말(「영상 제작 의뢰하고」)은 다른 품목이 아니다
  for(const q of ['견적 받고 싶은데 2편 얼마예요?','빨리 받고 싶은데 2편 가능할까요?','인스타용으로 제작해서 2편 부탁드려요','영상 제작 의뢰하고 싶은데 2편 가능할까요','저희 가게 홍보용으로 필요한데 2편 부탁드려요','촬영해서 2편 부탁드려요'])assert.equal(total(q),700000,q);
  for(const q of ['픽업하고 싶은데 2개 가능할까요?','케이크 예약하고 싶은데 2개요','주문하고 싶은데 2개 가능할까요?'])assert.equal(total(q,cake),700000,q);
  assert.equal(total('체험하고 싶은데 2회 가능할까요',{product:'레슨',unit:'회'}),700000);
  // 품목을 받는 동사의 목적어 자리에 다른 이름을 쓰면 보류한다
  for(const q of ['유튜브 영상 필요한데 2편 부탁드려요','브랜드 영상 만들고 싶은데 2편 견적 부탁드립니다'])assert.equal(total(q),null,q);
  assert.equal(total('생일 케이크 필요한데 2개 가능할까요?',cake),null);
});
// 12-18 재검수(solio-deal-1217-core3) Claude CA1, CA2, CA4: 다른 품목이 딸림말, 동사 꼴, 문장부호 없는 인사말 뒤에 숨어도 금액을 내지 않는다
test('another product hidden behind a side word, a verb or a greeting holds the amount',()=>{
  const cake={industry:'제과점',product:'기념일 케이크',unit:'개'};
  // 기준 품목 없이 다른 품목 뒤에 「모두, 전체, 대략, 이번달」을 쓰고 수량을 적으면 보류한다(CA1)
  for(const q of ['쇼츠 모두 2편 견적 부탁드립니다','로고 영상 전체 2편 부탁드려요','쇼츠 대략 2편 부탁드려요','쇼츠 이번달 2편 부탁드려요'])assert.equal(total(q),null,q);
  // 기준 품목 뒤 이음말 다음에 다른 품목을 동사 꼴로 잇거나 동사 꼴 뒤에 쓰면 보류한다(CA2)
  for(const q of ['홍보 영상과 로고 영상 필요한데 2편 부탁드려요','홍보 영상과 쇼츠 만들고 싶은데 2편','홍보 영상과 관련해서 쇼츠 2편 부탁드려요'])assert.equal(total(q),null,q);
  assert.equal(total('기념일 케이크와 초코 쿠키 필요한데 2개 부탁드려요',cake),null);
  // 문장부호 없는 인사말 뒤에 다른 품목을 쓰고 이음말로 기준 품목을 이으면 보류한다(CA4)
  for(const q of ['안녕하세요 쿠키 2개와 기념일 케이크 견적 부탁드립니다','안녕하세요 쿠키와 기념일 케이크 2개 부탁드려요','문의드립니다 쿠키 2개와 기념일 케이크'])assert.equal(total(q,cake),null,q);
  // 기준 품목만 적은 흔한 문의는 그대로 금액을 낸다
  for(const q of ['홍보 영상, 모두 2편 부탁드려요','홍보 영상과 관련해서 2편 문의드립니다','홍보 영상, 자막 포함해서 2편 부탁드려요','홍보 영상, 급하게 2편 부탁드려요','홍보 영상, 같은 걸로 2편 부탁드려요','2편 부탁드려요'])assert.equal(total(q),700000,q);
  for(const q of ['안녕하세요 기념일 케이크 2개 부탁드려요','안녕하세요, 기념일 케이크 2개 부탁드려요','취소 규정과 기념일 케이크 2개 견적 부탁드립니다'])assert.equal(total(q,cake),700000,q);
});
// 12-18 재검수(solio-deal-1217-core3) 카본 A1, A2: 다른 품목이 「관련해서, 제작 문의드리는데, 맞추고 싶은데」나 쉼표, 「함께」 뒤에 숨어도 금액을 내지 않는다
test('another product behind a work word, a comma or together holds the amount',()=>{
  const cake={industry:'제과점',product:'기념일 케이크',unit:'개'},lesson={industry:'공방',product:'원데이 클래스',unit:'명'};
  for(const q of ['홍보 영상과 쇼츠 관련해서 2편 문의드립니다','쇼츠 관련해서 2편 견적 부탁드립니다','쇼츠 제작 문의드리는데 2편 얼마인가요?','릴스 제작해 보고 싶은데 2편 얼마인가요?','쇼츠 2편과 함께 홍보 영상도 부탁드려요','쇼츠 2편과 다음 달 홍보 영상 견적 부탁드립니다','쇼츠와 함께 홍보 영상 2편도 부탁드려요'])assert.equal(total(q),null,q);
  for(const q of ['초코 쿠키 주문 문의드리는데 2개 부탁드립니다','초코 쿠키 맞추고 싶은데 2개 얼마인가요?','쿠키 2개, 기념일 케이크 견적 부탁드립니다','쿠키 2개, 그리고 기념일 케이크 견적 부탁드립니다'])assert.equal(total(q,cake),null,q);
  for(const q of ['제작 문의드리는데 2편 얼마인가요?','홍보 영상 제작 문의드리는데 2편 얼마인가요?','가격 관련해서 2편 문의드려요','홍보 영상 관련해서 2편 문의드려요','제작해 보고 싶은데 2편 가능할까요?','견적 받아 보고 싶은데 2편 가능할까요?','2편 홍보 영상 부탁드려요','급하게 2편 홍보 영상 부탁드려요','친구와 함께 홍보 영상 2편 보려고요','저희 팀과 함께 홍보 영상 2편 만들고 싶어요','다음 달 홍보 영상 2편 부탁드려요'])assert.equal(total(q),700000,q);
  for(const q of ['주문 문의드리는데 2개 가능할까요?','케이크 맞추고 싶은데 2개 가능할까요?','배송 관련해서 2개 문의드려요','2개 기념일 케이크 부탁드려요','엄마랑 같이 기념일 케이크 2개 주문하려고요','친구들이랑 같이 기념일 케이크 2개요','아이와 함께 먹을 기념일 케이크 2개요'])assert.equal(total(q,cake),700000,q);
  for(const q of ['예약 문의드리는데 2명 가능할까요?','가족과 함께 원데이 클래스 2명 신청합니다','친구랑 같이 원데이 클래스 2명이요'])assert.equal(total(q,lesson),700000,q);
});
// 12-17 재개 핵심 검수 Fable CA9: 「2주 간격」처럼 기간이 반복 기간이 아니라 간격이면 곱하지 않는다
test('an interval is not the length of a repeat',()=>{
  for(const q of ['홍보 영상 2편씩 2주 간격으로 부탁드려요','홍보 영상 2편씩 3일 간격으로 부탁드려요','홍보 영상 2편씩 2주 만에 부탁드려요','홍보 영상 2편씩 3주 내로 부탁드려요','홍보 영상 2편씩 2주 주기로 부탁드려요'])
    assert.equal(total(q),null,q);
  assert.equal(total('매월 홍보 영상 2편씩 3개월 부탁드립니다'),2100000);
  assert.equal(total('홍보 영상 2편씩 3개월간 부탁드려요'),2100000);
  assert.equal(total('네일 관리 2회씩 3개월',{product:'네일 관리',unit:'회'}),2100000);
});
// 12-17 재개 핵심 검수 Fable CA5: 손님에게 보이는 내용이 그대로면 변경 견적서가 아니다
test('a change the customer cannot see does not make a revised quote',()=>{
  const {o,ctx,run}=fixture();
  const first={...cmd,quote:{...base,inquiry:'홍보 영상 2편'}};
  const p=run(first);run({...first,op:'saveCase',ticket:p.ticket,consent:true});
  const stageOnly={...first,mode:'edit',quote:{...base,qty:2,inquiry:'홍보 영상 2편'},facts:{...facts,stage:'done'}};
  const q=run(stageOnly);assert(q.canSave);run({...stageOnly,op:'saveCase',ticket:q.ticket,consent:true});
  const pdf={op:'pdfCase',...code,logo:false,confirm:true};
  assert.equal(run(pdf).before,null);assert.equal(J.report(o,ctx.today).book[0].previousTotal,null);
  const more={...first,mode:'edit',quote:{...base,qty:3,inquiry:'홍보 영상 3편으로 수량 변경할게요'},facts:{...facts,stage:'done'}};
  const r=run(more);assert(r.canSave);run({...more,op:'saveCase',ticket:r.ticket,consent:true});
  assert.equal(run(pdf).before,2*350000+200-100);assert.equal(J.report(o,ctx.today).book[0].previousTotal,2*350000+200-100);
});
// 12-17 재개 핵심 검수 Fable CA6, 카본 A4: 잔금일 당일을 지난 날로 적지 않는다
test('the balance due date itself is not described as past',()=>{
  const F=require('../src/solio-commitments.cjs');
  const row=payBy=>({alias:'a',code:'c',mark:'',taskId:'',due:'2026-12-30',left:1000,facts:{...F.empty,stage:'open',payBy}});
  const today=F.attention([row('2026-12-18')],'2026-12-18')[0].reasons.join(' ');
  assert.match(today,/2026-12-18/);assert.doesNotMatch(today,/잔금일이 지났/);
  assert.match(F.attention([row('2026-12-17')],'2026-12-18')[0].reasons.join(' '),/지났/);
});
// 12-17 재개 핵심 검수 카본 A5: 파일로 고른 가격표에 비밀값이 있으면 그 까닭을 그대로 돌려준다
test('a price file with a secret reports the secret, not a generic failure',async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const {output}=require('../src/solio-offer-document.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'offer-rates-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'가격표.csv');
  fs.writeFileSync(file,'상품,단위,단가\nAQ.'+'x'.repeat(24)+',개,1000\n');
  const dialog={showOpenDialog:async()=>({canceled:false,filePaths:[file]})};
  await assert.rejects(output({cmd:{op:'sheetCase',text:null},first:null,inspect:async()=>{},dialog,render:null}),{code:'SECRET_DETECTED'});
  fs.writeFileSync(file,'상품,단위,단가\n가방,개,35000\n');
  assert.deepEqual((await output({cmd:{op:'sheetCase',text:null},first:null,inspect:async()=>{},dialog,render:null})).rates,[{product:'가방',unit:'개',price:35000}]);
});
// 12-17 재개 핵심 검수 Fable CA10: 시트가 여럿이거나 숨긴 열이 있는 엑셀은 받지 않고, 들여쓴 workbook.xml은 그대로 읽는다
test('one visible sheet only, and indented workbook XML still reads',()=>{
  const {newZip}=require('../src/office-ooxml.cjs');
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const c=v=>'<c t="inlineStr"><is><t>'+v+'</t></is></c>';
  const book=(sheets,cols='',indent=false)=>{
    const list=sheets.map((n,i)=>'<sheet name="'+n+'" sheetId="'+(i+1)+'" r:id="r'+(i+1)+'"/>');
    const workbook=indent?'<workbook xmlns:r="'+rel+'">\n  <sheets>\n    '+list.join('\n    ')+'\n  </sheets>\n</workbook>':'<workbook xmlns:r="'+rel+'"><sheets>'+list.join('')+'</sheets></workbook>';
    const rels='<Relationships>'+sheets.map((_,i)=>'<Relationship Id="r'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>';
    const data='<worksheet>'+cols+'<sheetData><row>'+c('상품')+c('단위')+c('단가')+'</row><row>'+c('가방')+c('개')+'<c><v>35000</v></c></row></sheetData></worksheet>';
    return Buffer.from(newZip([['xl/workbook.xml',workbook],['xl/_rels/workbook.xml.rels',rels],...sheets.map((_,i)=>['xl/worksheets/sheet'+(i+1)+'.xml',data])]));
  };
  assert.equal(parseSheet(book(['A'],'',true),'xlsx')[0].price,35000);
  assert.throws(()=>parseSheet(book(['A','B']),'xlsx'),{code:'VALUE'});
  for(const cols of ['<cols><col min="2" max="2" hidden="1"/></cols>','<cols><col min="3" max="3" width="0" customWidth="1"/></cols>'])
    assert.throws(()=>parseSheet(book(['A'],cols),'xlsx'),{code:'VALUE'},cols);
});

// 12-17 재개 핵심 검수 Fable CA3: 앞으로 할 결제를 묻는 말은 입금 증거가 아니다
test('asking how to pay is not proof of a payment',()=>{
  const Offer=require('../src/solio-offer.cjs');
  for(const q of ['예약금은 먼저 넣어야 하나요?','선금은 먼저 보내드리면 되나요?','입금 완료되면 제작 시작하나요?','결제 완료 후 진행되나요?','카드 승인 완료되면 알려주세요'])assert(!Offer.payment(q),q);
  for(const q of ['예약금 넣어 드렸어요','선금 보내드렸습니다','입금 완료했습니다','입금 완료요','잔금 넣었어요','카드 승인 완료됐어요'])assert(Offer.payment(q),q);
  assert.equal(total('홍보 영상 2편 견적 부탁드려요. 예약금은 먼저 넣어야 하나요?'),700000);
});
// 12-17 재개 핵심 검수 카본 A2: 거래 단위가 붙은 수만 조사와 함께 바꾼 말은 수량 변경이다
// 12-17 재개 핵심 다시 검수(Fable CA4): 조사 없는 꼴과 줄이는 방향도 수량 변경이고, 고친 뒤 총액이 새 수량대로 나온다
test('a swap of counts on an existing deal is a quantity change',()=>{
  for(const [from,to,text] of [[2,3,'2편 말고 3편으로 수량 변경할게요'],[2,3,'2편 말고 3편으로 늘려주세요'],[3,2,'3편 말고 2편으로 줄여주세요'],[2,3,'2편 아니라 3편으로 해주세요']]){
    const {run}=fixture();
    const first={...cmd,quote:{...base,inquiry:'홍보 영상 '+from+'편'}};
    const p=run(first);assert(p.canSave,text);run({...first,op:'saveCase',ticket:p.ticket,consent:true});
    const e=run({...first,mode:'edit',quote:{...base,qty:to,inquiry:text}});
    assert(e.canSave,text);assert.equal(e.total,to*350000+100,text);
  }
  assert.equal(quote({...base,inquiry:'홍보 영상 말고 로고 영상 2편'}).kind,'product');
});
test('a count swap with a particle on an existing deal is a quantity change',()=>{
  const {run}=fixture();
  const first={...cmd,quote:{...base,inquiry:'홍보 영상 2편'}};
  const p=run(first);run({...first,op:'saveCase',ticket:p.ticket,consent:true});
  for(const q of ['2편이 아니라 3편으로 해주세요','2편이 아니고 3편으로 수량 변경할게요','2편은 말고 3편으로 해주세요'])
    assert(run({...first,mode:'edit',quote:{...base,qty:3,inquiry:q}}).canSave,q);
  // 처음 수가 저장한 수와 다르면 고치지 않는다
  assert(!run({...first,mode:'edit',quote:{...base,qty:3,inquiry:'4편이 아니라 3편으로 해주세요'}}).canSave);
  // 단위가 다른 수(Fable CA8)와 품목을 바꾸는 말은 수량 변경이 아니다
  assert.notEqual(quote({...base,inquiry:'납기 10일 말고 15일로 해주세요'}).kind,'quantity');
  assert.equal(quote({...base,inquiry:'홍보 영상 말고 로고 영상 2편'}).kind,'product');
});
