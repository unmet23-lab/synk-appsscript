'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createSolioStarter}=require('../src/solio-starter.cjs');
const {createSolioCanon}=require('../src/solio-canon.cjs');
const {quote,parse}=require('../src/solio-practice.cjs');
function draft(inquiry,patch={}){
  return quote({op:'quote',brand:'사월',product:'인터뷰 영상',industry:'광고 영상',price:350000,unit:'',qty:null,terms:'',tone:'polite',inquiry,...patch});
}
test('extract only explicit fields from pasted text, mixed punctuation and quoted price list',()=>{
  const read=text=>parse({op:'parse',text});
  const a=read('상호: 사월 / 업종: 영어 학원 / 상품: 수업 / 가격: 10만원 / 고객: 직장인');
  assert.deepEqual(a.profile,{brand:'사월',industry:'영어 학원',product:'수업',price:100000,target:'직장인'});
  const b=read('회사명,상품,단가,대상\n"사월","영어","43,000원",기업\n사월,수학,35000원,기업');
  assert.equal(b.profile.price,null);assert.equal(b.profile.product,'');
  assert.deepEqual(b.conflicts.sort(),['price','product']);
  for(const p of ['34,00','12000원 ~ 18000원','50000원부터','1.2만','0','협의','-3원','1,200,000,000원'])
    assert.equal(read('가격: '+p).profile.price,null);
  assert.equal(read('연락처: 010 0000 0000').missing.length,5);
});
test('the date, length, days to deliver and edits are separate from what is billed',()=>{
  for(const q of ['영상 2편, 수정 3회, 2027년 1월 15일까지 가능할까요?',
    '1분 영상 2편에 3회 수정. 2027-01-15 가능할까요?', '영상 2편 마감 2027/1/15, 수정은 3회입니다.']){
    const d=draft(q);assert.equal(d.total,700000,q);assert.equal(d.revisions,3);assert.equal(d.date,'2027-01-15');
    assert(d.reply.includes('2편'));assert(d.reply.includes('3회'));assert(!d.reply.includes('배송'));
  }
  const d=draft('영어 회화 수업 4회',{product:'영어 회화',industry:'영어 학원',price:50000});
  assert.equal(d.total,200000);assert.match(d.quote,/4회/);assert.doesNotMatch(d.reply,/4개|배송비/);
  assert.equal(draft('상담 3시간',{product:'창업 상담',industry:'컨설팅'}).total,1050000);
  assert.equal(draft('그림책 5권',{product:'그림책',industry:'출판업'}).total,1750000);
});
test('price conflicts, changed units, malformed quantities, unknown business and ambiguous or invalid dates ask for confirmation',()=>{
  for(const s of ['영상 2~4편','영상 2편 또는 4편','영상 2편에 100만원','영상 2개','영상 3.5편','영상 3편 2027-02-30','영상 2편 또는 3편','영상 -2편','1001편','영상 5편에서 6편','수정 2회만','영상 2편 수정 무제한']){
    const d=draft(s);assert(!d.ready,s);assert.equal(d.total,null);assert(d.flags.length);assert(!d.reply.includes('350,000원'));
  }
  assert(!draft('영상 2편',{qty:4}).ready);
  assert(!draft('두 건',{industry:'기타',product:'미정',qty:2}).ready);
  assert.equal(draft('치마 2벌',{industry:'옷 수선',product:'치마',unit:'벌'}).total,700000);
  assert.throws(()=>draft('내용',{tone:'override'}));
  assert.throws(()=>draft('내용',{unit:'???'}));
});
async function fixture(t){
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'solio-desk-'));
  t.after(()=>fs.rmSync(userData,{recursive:true,force:true,maxRetries:3}));
  const auth={signedIn:true,sessionGeneration:1,account:{synk_user_id:randomUUID()}};
  const getAuthState=()=>auth,canon=createSolioCanon({userData,getAuthState});
  const orderRef='d'.repeat(64);
  const server={ok:true,phase:'paid',test:true,price:490000,orderRef,days:[0,7,30].map(day=>({day,date:'2026-12-16',due:true,done:false}))};
  const f={server,userData,auth,orderRef,canon,clock:Date.parse('2026-12-16T02:00Z'),calls:0,drop:0};
  const {
    run
  }=createSolioStarter({userData,getAuthState,canon,now:()=>f.clock,getAccessToken:async()=>'test',
    fetcher:async (url,opts)=>{
      f.calls++;assert.equal(new URL(url).pathname,'/api/native/solio/starter/state');
      assert.deepEqual(JSON.parse(opts.body),{account:auth.account.synk_user_id});
      if(f.drop>0){f.drop--;throw Error('offline')}
      if(f.late)f.late();
      return new Response(JSON.stringify(server));
    }});
  const stamp=(await canon.snapshot()).sessionStamp;
  f.run=cmd=>run({action:'desk',version:f.version,stamp,payload:JSON.stringify(cmd)});
  f.version=0;
  const profile={brand:'사월',industry:'영어 학원',product:'영어 회화',price:50000,target:'직장인'};
  const configured=await run({action:'setup',stamp,version:0,profile});
  assert(configured.ok);f.version=1;
  f.send=async cmd=>{const r=await f.run({...cmd,orderRef});assert(r.ok,r.code);return r.desk};
  f.list=()=>f.send({op:'list'});
  f.eraseTicket=async()=>({op:'erase',confirm:true,scope:'allCases',...(await f.run({op:'planErase'})).desk});
  return f;
}
test('only explicit business rules and task fields persist, no text of the inquiry. Undo, refusal and conflicts',async t=>{
  const f=await fixture(t);const calls=f.calls;
  assert((await f.run({op:'parse',text:'상호: 사업자 소개 원문 정보'})).ok);
  assert.equal(f.calls,calls);
  const {rev}=await f.list(),learn={op:'learn',rev,unit:'회',tone:'warm',price:67000,terms:'교재 별도'};
  assert.equal((await f.run({...learn,orderRef:f.orderRef,consent:false})).code,'CONSENT');
  const a=await f.send({...learn,consent:true});
  assert.equal(a.preference.price,67000);
  assert.equal((await f.run({...learn,consent:true,orderRef:f.orderRef})).code,'STALE');
  assert.equal((await f.send({op:'forget',rev:a.rev})).preference,null);
  assert.equal((await f.run({op:'erase',confirm:false})).ok,false);
  const file=fs.readdirSync(path.join(f.userData,'SolioCanon'),{recursive:true}).find(p=>p.endsWith('practice-v1.json'));
  const abs=path.join(f.userData,'SolioCanon',file);
  assert.doesNotMatch(fs.readFileSync(abs,'utf8'),/소개 원문|교재 별도/);
  fs.writeFileSync(abs,'{"damaged":true}');
  assert.equal((await f.run({op:'list',orderRef:f.orderRef})).code,'CORRUPT');
  assert.equal(fs.readFileSync(abs,'utf8'),'{"damaged":true}');
  assert.equal((await f.run({op:'erase',confirm:true})).code,'CORRUPT');
  assert((await f.run(await f.eraseTicket())).desk.erased);
});
test('deadlines cross Korean midnight. Report counts measured minutes, including negative values, exactly once',async t=>{
  const f=await fixture(t);let a=await f.list();
  for(let i=0;i<2;i++)a=await f.send({op:'add',rev:a.rev,title:'회신',kind:'quote',due:a.today});
  f.clock=Date.parse('2026-12-16T15:00Z');a=await f.list();assert.equal(a.tasks[0].stage,'overdue');
  const id=a.tasks[0].id;
  a=await f.send({op:'finish',rev:a.rev,id,before:4,after:9});
  a=await f.send({op:'finish',rev:a.rev,id:a.tasks[0].id,before:null,after:null});
  assert.deepEqual([a.samples,a.completed,a.savedMinutes],[1,2,-5]);
  f.clock=Date.parse('2026-12-31T15:00Z');assert.equal((await f.list()).completed,0);
});
test('temporary reads self-heal, sustained failure stays unknown. A refund including a held or partial order blocks reads and writes; explicit erase remains independent',async t=>{
  const f=await fixture(t);f.drop=1;const {rev}=await f.list();
  const q={op:'list',orderRef:f.orderRef};
  f.drop=2;assert.equal((await f.run(q)).code,'UNAVAILABLE');
  for(const patch of [{phase:'hold'},{phase:'cancelled'},{phase:'paid',orderRef:'e'.repeat(64)},{phase:'paid',orderRef:f.orderRef,refundReceipt:'b'.repeat(24),refundStatus:'partial'}]){
    Object.assign(f.server,patch);
    assert.equal((await f.run(q)).ok,false);assert.equal((await f.run({...q,op:'forget',rev})).ok,false);
  }
  assert.equal((await f.run({op:'erase',confirm:true})).desk.erased,true);
  f.auth.sessionGeneration++;assert.equal((await f.run(q)).code,'ACCOUNT_CHANGED');
  assert.equal((await f.run({op:'erase',confirm:true})).code,'ACCOUNT_CHANGED');
});
test('a late session change prevents returning a previous user’s board',async t=>{
  const f=await fixture(t);let count=0;
  f.late=()=>{if(++count===2)f.auth.sessionGeneration++};
  const a=await f.run({op:'list',orderRef:f.orderRef});assert.equal(a.code,'ACCOUNT_CHANGED');assert(!a.desk);
});

test('pasted profile punctuation, emoji, abbreviated budget and a partial deadline are not lost',()=>{
  const {profile}=parse({op:'parse',text:'상호: 봄날\n상품: 인터뷰·광고 제작\n고객: 카페 사장님·학생\n가격: 35만원'});
  assert.equal(profile.product,'인터뷰·광고 제작');
  assert.equal(profile.target,'카페 사장님·학생');
  assert.equal(profile.industry,'');
  for(const s of ['영상 2편 50만에 될까요?','영상 2편 1월 15일까지','영상 2편 1/15 마감','영상 2편 2박3일 촬영 1월 4일']){
    assert.equal(draft(s).total,null,s);
  }
  for(const s of ['영상 2편 부탁합니다 🙇‍♀️','영상 2편 연락처 010-1234-5678','2박3일 간 영상 2편 촬영 문의']){
    assert.equal(draft(s).total,700000,s);
  }
  assert.equal(draft('주 2회 4주 수업',{industry:'영어 학원',product:'회화'}).total,null);
  assert.doesNotMatch(draft('영상 2편',{brand:''}).reply,/저희입니다/);
});
test('a completed item frees its slot and discards title while keeping this month totals',async t=>{
  const f=await fixture(t);let a=await f.list();
  a=await f.send({op:'add',rev:a.rev,title:'어제의 회신',kind:'quote',due:a.today});
  const done=await f.send({op:'finish',rev:a.rev,id:a.tasks[0].id,before:22,after:9});
  assert.deepEqual([done.tasks.length,done.completed,done.savedMinutes],[0,1,13]);
  assert.equal((await f.list()).completed,1);
  const folder=path.join(f.userData,'SolioCanon');
  const file=fs.readdirSync(folder,{recursive:true}).find(p=>p.endsWith('practice-v1.json'));
  assert.doesNotMatch(fs.readFileSync(path.join(folder,file),'utf8'),/어제의 회신/);
});

test('billing units do not come from ages, reviews, place names or partial dates',()=>{
  for(const [inquiry,unit] of [['20대 대학생 수리 문의','대'],['평점 5점 보고 문의','점'],['1장소 촬영 문의','장'],['15일에 대여','일'],['1.15 마감 영상 2편','편']])
    assert.equal(draft(inquiry,{unit}).total,null,inquiry);
  assert.equal(draft('보컬 녹음 2장',{industry:'보컬 스튜디오'}).ready,false);
  assert.equal(draft('수학 2회',{industry:'수학 학원',unit:'회'}).industry,'수학 학원');
  for(const msg of ['1분, 영상 2편','영상 2편 성수동 123-45','영상 2편 성수동 123-45로 방문 요청','14:00~16:00 영상 2편'])
    assert.equal(draft(msg).total,700000,msg);
  assert.throws(()=>draft('영상 2편',{terms:'010-1111-2222'}));
});
test('changing canon pricing retires only the old preference and not a task or report',async t=>{
  const f=await fixture(t);let a=await f.list();
  a=await f.send({op:'learn',consent:true,rev:a.rev,unit:'회',price:1000,terms:'  재료비 별도  ',tone:'warm'});
  assert.equal(a.preference.terms,'재료비 별도');
  for(let i=0;i<2;i++)a=await f.send({op:'add',kind:'quote',title:'확인',due:a.today,rev:a.rev});
  await f.send({op:'finish',id:a.tasks[0].id,rev:a.rev,before:15,after:5});
  const snap=await f.canon.snapshot();
  const r=await f.canon.save({canon:{essence:{pricing:'65,000원'}},expectedVersion:1,sessionStamp:snap.sessionStamp});
  assert(r.ok,r.code);f.version++;
  const b=await f.list();
  assert.deepEqual([b.changed,b.preference,b.completed,b.savedMinutes,b.tasks.length],[true,null,1,10,1]);
});
test('order, open task and total file limits preserve data',async t=>{
  const {createHash}=require('node:crypto'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const f=await fixture(t),a=await f.list(),orderRef=f.orderRef;
  const add={op:'add',title:'회신',due:a.today,kind:'quote'};
  const b=await f.send({...add,rev:a.rev});
  const folder=path.join(f.userData,'SolioCanon');
  const file=path.join(folder,fs.readdirSync(folder,{recursive:true}).find(p=>p.endsWith('practice-v1.json')));
  const {body}=JSON.parse(fs.readFileSync(file));const o=body.orders[0];
  async function full(){
    const bytes=JSON.stringify({body,checksum:digest(body)});
    assert(Buffer.byteLength(bytes)<2000000);
    fs.writeFileSync(file,bytes);
    assert.equal((await f.run({...add,orderRef,rev:b.rev})).code,'FULL');
    assert.equal(fs.readFileSync(file,'utf8'),bytes);
  }
  function tasks(n,count){
    return Array.from({length:count},(_,j)=>({...o.tasks[0],id:digest([n,j]).slice(0,32),title:'회'.repeat(64)}));
  }
  o.tasks=tasks(0,300);await full();
  o.tasks=o.tasks.slice(0,1);
  body.orders=Array.from({length:32},(_,i)=>({...o,ref:digest(i),tasks:[]}));await full();
  body.orders=[o,...Array.from({length:21},(_,i)=>({...o,ref:digest(i),tasks:tasks(i+1,300)}))];
  await full();
});
test('a second status refresh during board load does not suppress preferences',async t=>{
  const f=await fixture(t);
  const {run}=createSolioStarter({userData:f.userData,getAuthState:()=>f.auth,canon:f.canon,getAccessToken:async()=>'test',
    fetcher:async()=>{await new Promise(r=>setTimeout(r,30));return new Response(JSON.stringify(f.server))}});
  const stamp=(await f.canon.snapshot()).sessionStamp, query={stamp,version:1};
  const [state,list]=await Promise.all([run({...query,action:'state'}),run({...query,action:'desk',payload:JSON.stringify({op:'list',orderRef:f.orderRef})})]);
  assert(state.ok,state.code);assert(list.ok,list.code);
});

test('extract labels without cutting names, and handle ages, time limits, frequency and ranges independently',()=>{
  const p=parse({op:'parse',text:'상품: 케이크 / 쿠키 / 가격: 1만원\u2028고객: 학부모·학생 / 회사명: 예\u2060시'});
  assert.deepEqual(p.profile,{product:'케이크 / 쿠키',brand:'예시',price:10000,target:'학부모·학생',industry:''});
  for(const s of ['1/15','1월 15일에','하루 안에','7일 이내','3일 안에','2주간 제작']){
    const a=draft(s+' 영상 2편');assert.equal(a.qty,2,s);assert.equal(a.total,null,s);assert.equal(a.flags.length,1,s);
  }
  assert.equal(draft('영상 2편 2027. 1. 15.까지').date,'2027-01-15');
  assert.equal(draft('영상 2편, 추가로 3-4편').total,null);
  for(const s of ['주에','일주일에','매달','하루에'])assert.equal(draft(s+' 2회 수업',{unit:'회'}).total,null,s);
  for(const s of ['40대 주부','30대 부부','40대입니다'])assert.equal(draft(s+' 수리 문의',{unit:'대'}).total,null,s);
  assert.equal(draft('노트북 3대 고객 방문 수리',{unit:'대'}).qty,3);
});

test('a customer’s specific request takes precedence over the generic prompt without copying source details',()=>{
  const {types,topics}=require('../src/solio-practice-text.cjs');
  assert.equal(types.length,30);
  for(const type of types){
    const topic=topics[type.industry];
    const inquiry='원문에만 남는 정보 010-1234-5678 '+topic.tokens.split('|')[0].split('&').join(' / ')+' 문의';
    const r=draft(inquiry,{product:'맞춤 작업',industry:type.industry,unit:type.unit,qty:2});
    assert(r.reply.includes(topic.reply),type.industry);
    assert(!r.reply.includes(type.question),type.industry);
    assert.doesNotMatch(r.reply,/원문에만|010-1234/);
  }
  const a=draft('견과류 제외 가능할까요?',{product:'생일 케이크',industry:'제과점',qty:1});
  assert.match(a.reply,/견과류/);
  assert.doesNotMatch(a.reply,/가능합니다/);
});

test('industry alias, model numbers and a greeting do not override real quote units',()=>{
  for(const s of ['좋은 하루 보내세요!','하루 일정으로','신제품 발매일 전 홍보','평점 4.8 보고','배속 1.5 편집','2027-01-15만 촬영 가능합니다.','구독자 10만 대상','1분정도 편집'])
    assert.equal(draft(s+' 영상 2편').total,700000,s);
  const alias=draft('회화 4회 문의',{industry:'어학원',product:'회화'});
  assert.equal(alias.industry,'어학원');assert.equal(alias.unit,'회');assert(alias.ready);
  for(const product of ['스튜디오','학원','영어'])assert(!draft('진행 문의',{industry:'',product,qty:1}).ready);
  for(const s of ['USB 3.2 포트 불량','윈도우 8.1','구매일 지난'])assert(draft(s+' 노트북 1대 수리 문의',{industry:'컴퓨터 수리'}).ready,s);
  for(const [s,unit] of [['1장면 촬영 문의','장'],['20대인데 노트북 수리 문의','대'],['리뷰 5점 보고 문의','점'],['15일날 장비 대여 문의','일']])assert(!draft(s,{unit}).ready,s);
});

test('each number must have a role. A seller may type the confirmed total for ambiguous quantities',()=>{
  for(const [msg,unit] of [['케이크 2개나 3개','개'],['케이크 두 개랑 쿠키 3개','개'],['케이크 2판과 쿠키 3개','개'],
    ['리뷰 2편과 홍보 영상 3편','편'],['과외 주 2시간 4주','시간'],['50대 아버지 노트북 수리 문의','대'],
    ['회화 주 2회','회'],['주 2회 4주 과정','회'],['50대 아버지 컴퓨터 1대','대']]){
    const a=draft(msg,{unit});assert(!a.ready,msg);assert.doesNotMatch(a.reply,/주와 월/);
    assert.equal(draft(msg,{unit,qty:1}).total,350000,msg);
  }
  for(const [msg,unit,qty] of [['매일 쓰는 노트북 1대 수리','대',1],['15.6 인치 노트북 1대 수리','대',1],['1.5 배속 영상 2편','편',2],
    ['A4만 100장 출력 문의','장',100],['아이폰15만 1대 수리 문의','대',1],['도시락 20인분 성수동2가 123-45','인분',20],['1588-1234 영상 2편','편',2],['3분으로 영상 2편','편',2]]){
    for(const direct of [qty,null])assert.equal(draft(msg,{unit,qty:direct}).total,350000*qty,msg);
  }
  assert.equal(draft('가족 사진 3장',{industry:'',product:'가족 사진'}).unit,'장');
  assert.equal(draft('영어 회화 2회',{industry:'',product:'영어 회화'}).unit,'회');
  assert.equal(draft('영상 2편',{qty:9}).total,null);
});

test('regression examples for classifications and multiple billable units',()=>{
  for(const inquiry of ['평점은 4.8이고 영상 2편','버전 v1.2 영상 2편','HDMI 2.1 영상 2편','세로 버전 2편','테헤란로87길 12-3 영상 2편','구독자가 10만 채널 영상 2편','20대 대상 홍보 영상 2편']){
    assert.equal(draft(inquiry).total,700000,inquiry);
  }
  for(const inquiry of ['컴퓨터 10대이고 모니터 2대','40대 자영업자입니다 노트북 수리','노트북 1대랑 모니터 2대']){
    assert(!draft(inquiry,{unit:'대'}).ready,inquiry);
    assert(draft(inquiry,{unit:'대',qty:3}).ready,inquiry);
  }
});

test('dates need context. Frequency and possible ages need an explicit total',()=>{
  for(const s of ['예금주 확인 부탁드립니다. 영상 2편','화물 차주 대상 홍보 영상 2편','2027-01-15 납품, 예금주 확인. 영상 2편'])
    assert(draft(s).ready,s);
  for(const [s,unit,n] of [['매달 홍보 영상 2편 제작','편',6],['매주 수요일 회화 2회','회',4],['10대 학생 노트북 수리 문의','대',1],['노트북 10대 점검','대',10]]){
    assert(!draft(s,{unit}).ready,s);assert.equal(draft(s,{unit,qty:n}).qty,n,s);
  }
});

test('calendar days cannot consume prices, counts or partial periods. Extra quantities stay visible',()=>{
  for(const [q,unit] of [['2027년 1월 2편과 홍보 영상 3편 제작','편'],['2027년 1월 20만원에 영상 2편','편'],
    ['매주 영어 회화 2회 문의','회'],['월간 홍보 영상 2편','편'],['도시락 20인분 매일 배달 문의','인분'],
    ['선생님 3분과 학생 20인분 도시락','인분'],['성인 4분과 아이 2명 수강 문의','명'],
    ['노트북 20대 문의입니다. 출장 1회 견적','회'],['컴퓨터 20대 수리이고 출장 1회','회']]){
    const v=draft(q,{unit});assert(!v.ready,q);assert.equal(v.total,null,q);
    if(q.includes('만원'))assert.equal(draft(q,{unit,qty:2}).total,null,q);
    else assert.equal(draft(q,{unit,qty:2}).total,700000,q);
  }
});

test('month context leaves the exact date open. Frequency particles must not make a single installment the total',()=>{
  for(const q of ['격주로 홍보 영상 2편','월별로 영상 2편','주별로 2편','격주마다 2편','매주 화요일에 2편','2027년 1월 2편과 홍보 영상 3편']){
    assert.equal(draft(q).total,null,q);
    const approved=draft(q,{qty:5});assert.equal(approved.total,1750000,q);assert.equal(approved.date,'',q);
  }
  assert.equal(draft('2023년 5월 구매한 노트북 1대 수리 문의',{unit:'대',qty:1}).total,350000);
  assert.equal(draft('2027년 1월 2편 제작',{qty:2}).total,700000);
});

test('existing requests are never priced as new orders, including mixed and full-width forms',()=>{
  for(const [kind,text] of Object.entries({cancel:'취소해 주세요',refund:'환불할게요',status:'지금 어디까지 됐나요',
    quantity:'두고 하나 더 추가요',product:'필요 없고 마카롱 2개만 주세요',issue:'파손됐어요',
    receipt:'영수증 부탁드려요',balance:'남은 금액만 궁금해요',other:'취소하고 환불해 주세요'})){
    const r=quote({...orderInput(),inquiry:'강의 ２회 '+text});
    assert.equal(r.kind,kind);assert(!r.ready&&r.reply);assert.equal(r.total,null);assert.equal(r.intro,'');
  }
  for(const prefix of ['취소 규정과 ','지난번 건은 취소했고, 이번에 새로 ']){
    assert.equal(quote({...orderInput(),inquiry:prefix+'강의 2회 견적 부탁드려요'}).total,100000);
  }
});
function orderInput(){
  return {op:'quote',brand:'별빛',product:'강의',price:50000,industry:'학원',qty:null,unit:'회',tone:'plain',terms:'교재 별도',inquiry:'원문표식 강의 2회 부탁합니다.'};
}
function plan(s,change={}){
  return {op:'planCase',mode:'new',alias:'K3',code:'R3',rev:s.rev,quote:orderInput(),fee:1000,discount:5000,paid:23000,due:s.today,...change};
}
async function save(f,c){
  const result=await f.send(c);assert(result.canSave);
  return f.send({...c,op:'saveCase',ticket:result.ticket,consent:true});
}
test('versioned offer, explicit edits and rollback keep one follow-up and one previous price',async t=>{
  const f=await fixture(t),s=await f.list(),c=plan(s),p=await f.send(c);
  assert.deepEqual([p.total,p.left,s.book.length],[96000,73000,0]);
  const run=cmd=>f.run({...cmd,orderRef:f.orderRef});
  const make={...c,op:'saveCase',ticket:p.ticket,consent:true};
  assert.equal((await run({...make,consent:false})).code,'CONSENT');
  assert.equal((await run({...make,paid:0})).code,'STALE');
  const a=await f.send(make);
  assert.equal((await run(make)).code,'STALE');
  assert.equal((await run(plan(a))).code,'DUPLICATE');
  const q={...orderInput(),qty:3,inquiry:'수량 변경 부탁해요'};
  const edited=plan(a,{mode:'edit',quote:q,due:'2026-12-20',paid:null});
  const p2=await f.send(edited);assert.equal(p2.previous.left,73000);assert.equal(p2.left,null);
  const b=await save(f,edited);
  assert.equal(b.tasks.length,1);assert.equal(b.tasks[0].id,a.tasks[0].id);assert.equal(b.tasks[0].due,edited.due);
  assert.equal(b.book[0].total,146000);
  const key={alias:c.alias,code:c.code,confirm:true};
  const z=await f.send({...key,op:'undoCase',rev:b.rev});
  assert.deepEqual(z.book,a.book);assert.deepEqual(z.tasks,a.tasks);
  assert.equal((await run({...key,op:'deleteCase',rev:z.rev})).code,'CONSENT');
  assert.equal((await f.run({op:'erase',confirm:true})).code,'CONSENT');
  const read=await f.send(plan(z,{mode:'read',quote:{...q,inquiry:'잔금 알려주세요'}}));
  assert.equal(read.canSave,false);assert.equal(read.left,73000);assert.match(read.quote,/73,000/);
  for(const mode of ['edit','new']){
    const r=await f.send(plan(z,{mode,code:mode==='edit'?'R3':'R4',quote:{...q,inquiry:'취소 요청'}}));
    assert(!r.canSave);assert.equal(r.total,null);
  }
  const dir=path.join(f.userData,'SolioCanon');
  assert.doesNotMatch(fs.readFileSync(path.join(dir,fs.readdirSync(dir,{recursive:true}).find(x=>x.endsWith('practice-v1.json'))),'utf8'),/원문표식|수량 변경|잔금 알려/);
});
test('validated backup cannot leak across owners or orders, restore resets payment and resists duplicates',async t=>{
  const f=await fixture(t),f2=await fixture(t);
  const a=await save(f,plan(await f.list()));
  const key={alias:'K3',code:'R3',confirm:true};
  const data=await f.send({...key,op:'exportCase',rev:a.rev});
  const restore={op:'restoreCase',rev:a.rev,...data,due:'2026-12-24',confirm:true,orderRef:f.orderRef};
  assert.equal((await f.run(restore)).code,'DUPLICATE');
  assert.equal((await f2.run({...restore,rev:'0'})).code,'BACKUP');
  const h='e'.repeat(64);f.server.orderRef=h;
  assert.equal((await f.run({...restore,orderRef:h})).code,'BACKUP');
  f.server.orderRef=f.orderRef;
  const b=await f.send({op:'finish',rev:a.rev,id:a.tasks[0].id,before:2,after:3});
  const d=await f.send({op:'deleteCase',...key,rev:b.rev});assert.equal(d.book.length,0);
  restore.rev=d.rev;
  assert.equal((await f.run({...restore,key:'q'.repeat(43)})).code,'BACKUP');
  assert.equal((await f.run({...restore,packet:data.packet.slice(1)})).code,'BACKUP');
  const r=await f.send(restore);assert.equal(r.book[0].paid,null);assert.equal(r.book[0].left,null);
  assert.equal(r.book[0].total,96000);assert.equal(r.tasks[0].due,restore.due);
  assert.equal((await f.run(await f.eraseTicket())).desk.erased,true);
  assert.equal((await f.list()).book.length,0);
});
test('rolling usage has real denominators, signed time and daily expiration independent from monthly totals',async t=>{
  const f=await fixture(t),a=await save(f,plan(await f.list()));
  const cmd={op:'markCase',alias:'K3',code:'R3',mark:'help',rev:a.rev};
  const b=await f.send(cmd);assert.equal(b.week.help,1);
  assert.equal((await f.run({...cmd,rev:b.rev,orderRef:f.orderRef})).code,'DUPLICATE');
  const d=await f.send({op:'finish',rev:b.rev,id:b.tasks[0].id,before:2,after:3});
  assert.equal(d.week.minutes,-1);
  f.clock+=7*86400000;
  const r=await f.send({...cmd,rev:d.rev,mark:'reused'});
  assert.equal(r.week.help,0);assert.equal(r.month30.help,1);
  assert.equal(r.week.reused,1);assert.equal(r.month30.samples,1);
  f.clock+=23*86400000;
  const s=await f.list();assert.equal(s.month30.done,0);assert.equal(s.month30.reused,1);
});
test('amount limits and untrusted rows fail before saving',async t=>{
  const f=await fixture(t),s=await f.list();
  for(const patch of [{discount:101001},{paid:96001},{paid:-1},{fee:1e12+1},{discount:1.3},{alias:'A01001010101'},{code:'1'},{due:'2025-12-16'},{extra:true}]){
    assert.equal((await f.run({...plan(s,patch),orderRef:f.orderRef})).ok,false);
  }
  const q={...orderInput(),qty:1000,inquiry:'',price:1e9};
  const top=await f.send(plan(s,{quote:q,fee:1e12,discount:0,paid:2e12}));
  assert.equal(top.total,2e12);assert.equal(top.left,0);
  assert.equal((await f.list()).rev,s.rev);
});

// 12-19 가격표 비우기는 판 번호를 맞춰 한 번만 쓰고, 되돌리기는 같은 표를 다시 저장하는 일이다
test('emptying the rate list is one checked write that another window cannot repeat or overwrite',async t=>{
  const f=await fixture(t),rates=[{product:'영어 회화',price:50000,unit:'회'},{product:'영어 글쓰기',price:60000,unit:'회'}];
  const run=(rev,list)=>f.run({op:'catalogCase',orderRef:f.orderRef,rev,rates:list,consent:true});
  const fresh=await f.list();
  assert.equal((await run(fresh.rev,null)).code,'MISSING');
  const kept=await f.send({op:'catalogCase',rev:fresh.rev,rates,consent:true});
  assert.deepEqual(kept.rates,rates);
  assert.equal((await f.run({op:'erase',confirm:true})).code,'CONSENT');
  assert.equal((await run(fresh.rev,null)).code,'STALE');
  const emptied=await f.send({op:'catalogCase',rev:kept.rev,rates:null,consent:true});
  assert.deepEqual(emptied.rates,[]);assert.notEqual(emptied.rev,kept.rev);
  // 비울 것이 없으면 판 번호를 헛되이 바꾸지 않고, 파일에는 빈 목록을 남기지 않는다
  assert.equal((await run(emptied.rev,null)).code,'MISSING');
  assert.equal((await f.list()).rev,emptied.rev);
  const folder=path.join(f.userData,'SolioCanon');
  const file=path.join(folder,fs.readdirSync(folder,{recursive:true}).find(p=>p.endsWith('practice-v1.json')));
  assert(!Object.hasOwn(JSON.parse(fs.readFileSync(file,'utf8')).body.orders[0].journey,'rates'));
  // 다른 창이 그사이 새 표를 저장했으면 옛 판으로 온 되돌리기는 덮지 못한다
  const other=await f.send({op:'catalogCase',rev:emptied.rev,rates:[rates[1]],consent:true});
  assert.equal((await run(emptied.rev,rates)).code,'STALE');
  assert.deepEqual((await f.list()).rates,[rates[1]]);
  const again=await f.send({op:'catalogCase',rev:other.rev,rates:null,consent:true});
  assert.deepEqual((await f.send({op:'catalogCase',rev:again.rev,rates,consent:true})).rates,rates);
});
test('transactions 199 to 201 and follow-ups 299 to 301 cannot evict another row',async t=>{
  const {createHash}=require('node:crypto'),digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const f=await fixture(t),a=await save(f,plan(await f.list()));
  const folder=path.join(f.userData,'SolioCanon');
  const file=path.join(folder,fs.readdirSync(folder,{recursive:true}).find(p=>p.endsWith('practice-v1.json')));
  const {body}=JSON.parse(fs.readFileSync(file)),o=body.orders[0];
  const r=o.journey.book[0];
  for(let i=1;i<199;i++)o.journey.book.push({...r,code:'T'+i,taskId:''});
  for(let i=1;i<299;i++)o.tasks.push({...o.tasks[0],id:digest(i).slice(0,32),title:'일정'});
  fs.writeFileSync(file,JSON.stringify({body,checksum:digest(body)}));
  const b=await f.list();
  assert.deepEqual([b.book.length,b.tasks.length],[199,299]);
  const c=await save(f,plan(b,{code:'T199'}));
  assert.deepEqual([c.book.length,c.tasks.length],[200,300]);
  const bytes=fs.readFileSync(file,'utf8');
  const next=plan(c,{code:'T200'}),p=await f.send(next);
  assert.equal((await f.run({...next,op:'saveCase',ticket:p.ticket,consent:true,orderRef:f.orderRef})).code,'FULL');
  assert.equal((await f.run({op:'add',title:'추가',kind:'quote',rev:c.rev,orderRef:f.orderRef,due:c.today})).code,'FULL');
  assert.equal(fs.readFileSync(file,'utf8'),bytes);
  const d=await f.send({op:'deleteCase',rev:c.rev,alias:r.alias,code:'T1',confirm:true});
  assert.equal(d.book.length,199);assert.equal(d.tasks.length,300);
  const blocked=plan(d,{code:'T200'}),pp=await f.send(blocked);
  assert.equal((await f.run({...blocked,op:'saveCase',ticket:pp.ticket,consent:true,orderRef:f.orderRef})).code,'FULL');
  assert.deepEqual(await f.list(),d);
});
test('after-sale variants and mixed messages wait for review while a repair request may be priced',()=>{
  for(const text of ['배송됐나요','언제 받을 수 있죠','어제 주문한 거 하나 빼주세요','다른 걸로 교체해요',
    '배송이 늦어요','총액이 틀려요','주문이 빠졌어요','보냈는데 연락이 없어요','색상만 바꿀게요',
    '일정 옮기려고요','지난달 구매한 거 정산해 주세요','서비스에 문제가 있어요']){
    const d=draft('영상 2편 '+text);assert.equal(d.total,null,text);assert(!d.ready,text);
  }
  for(const s of ['고장났어요','충전 포트 불량'])assert(draft(s+' 노트북 1대 수리 문의',{industry:'컴퓨터 수리'}).ready);
  assert(!draft('1대 수리 받았는데 또 고장났어요 수리 문의',{industry:'컴퓨터 수리'}).ready);
});

test('old confirmations do not clear a concurrently saved or restored case',async t=>{
  const f=await fixture(t),old=await f.eraseTicket();
  const a=await save(f,plan(await f.list()));
  assert.equal((await f.run(old)).code,'STALE');
  const current=await f.eraseTicket();
  const next=await save(f,plan(a,{code:'B9'}));
  assert.equal((await f.run(current)).code,'STALE');
  assert.deepEqual(await f.list(),next);
  const last=await f.eraseTicket();
  assert((await f.run(last)).desk.erased);
  assert.equal((await f.run(last)).code,'STALE');
});
test('300 industry-specific quote requests, including cancellation policies and separate new orders',()=>{
  const {types}=require('../src/solio-practice-text.cjs');
  assert.equal(types.length,30);
  let offered=0,held=0;
  for(const {industry,unit} of types){
    const qty=industry==='청소'?24:2,item='기본 상품 '+qty+unit;
    for(const inquiry of [item+' 견적 부탁드립니다.',item+' 견적과 취소 규정도 같이 알려주세요.',
      '지난번 건은 취소했고, 이번에 새로 '+item+' 견적 부탁드려요.']){
      const d=draft(inquiry,{product:'기본 상품',industry,unit});
      assert.equal(d.total,350000*qty,industry);offered++;
    }
    for(const msg of ['취소해 주세요','이미 결제했는데 환불을 원해요','영수증만 다시 부탁드려요','어디까지 진행됐나요',
      '남은 금액만 알려주세요','하나 더 추가요','말고 다른 상품으로 바꾸려고 합니다']){
      const d=draft(item+' '+msg,{industry,unit});assert(!d.ready&&d.total===null);held++;
    }
  }
  assert.deepEqual([offered,held],[90,210]);
  for(const v of ['주문한','예약한','결제한','입금한','신청한'])assert(!draft(v+' 영상 2편 확인 부탁합니다').ready);
  assert(draft('영상 2편 견적 부탁드려요, 주말 추가 요금 있나요?').ready);
  assert.equal(draft('취소 규정이 어떻게 되나요?').kind,'policy');
  assert.equal(draft('환불 규정이나 정책을 알려 주세요').kind,'policy');
});
test('exact two million byte limit, malformed recovery and a new day after clock correction',async t=>{
  const f=await fixture(t),a=await save(f,plan(await f.list()));
  const folder=path.join(f.userData,'SolioCanon');
  const file=path.join(folder,fs.readdirSync(folder,{recursive:true}).find(p=>p.endsWith('practice-v1.json')));
  const bytes=fs.readFileSync(file);
  const full=Buffer.concat([bytes,Buffer.alloc(2000000-bytes.length,32)]);
  fs.writeFileSync(file,full);
  assert.deepEqual(await f.list(),a);
  fs.appendFileSync(file,' ');
  assert.equal((await f.run({op:'list',orderRef:f.orderRef})).code,'CORRUPT');
  assert.equal(fs.statSync(file).size,2000001);
  fs.writeFileSync(file,bytes);
  const today=f.clock;let s=a;
  const reuse=()=>f.send({op:'markCase',rev:s.rev,alias:'K3',code:'R3',mark:'reused'});
  for(let i=1;i<=30;i++){f.clock=today+i*86400000;s=await reuse()}
  f.clock=today;s=await reuse();
  assert.equal(s.month30.reused,1);
  assert.deepEqual(s.book,a.book);
});
test('a mixed status request, cancellation costs and conflicting edit quantities cannot issue offers',async t=>{
  const f=await fixture(t),a=await save(f,plan(await f.list()));
  assert.equal(draft('보내주신 강의 2회 견적 취소 위약금이 얼마인가요?').kind,'other');
  for(const inquiry of ['환불 규정대로 처리해 주세요','기존 강의 2회 견적 환불 규정대로 처리해 주세요'])
    assert.equal(draft(inquiry).kind,'refund');
  assert.equal(draft('취소 규정에 따라 진행해 주세요').kind,'cancel');
  for(const suffix of ['결제 한 번에 해도 되나요?', '예약 한 달 앞서 가능할까요?'])
    assert.equal(draft('영상 2편 견적 부탁드려요. '+suffix).kind,'new');
  assert.equal(draft('일정만 바꿀게요').kind,'change');
  assert.equal(draft('발송됐나요? 아직이면 강의 3회로 수량 변경할게요').kind,'other');
  for(const inquiry of ['발송됐나요? 강의 2회로 수량 변경할게요','강의 5회 부탁합니다','강의 5회로 변경','강의 3개월','2회나 3회 고민 중']){
    const q=await f.send(plan(a,{mode:'edit',quote:{...orderInput(),inquiry,qty:2}}));
    assert(!q.canSave&&q.total===null,inquiry);
  }
  for(const unit of ['',' 회 ']){
    const q=await f.send(plan(a,{mode:'edit',quote:{...orderInput(),industry:'영어 학원',unit,inquiry:'강의 3회로 변경',qty:3}}));
    assert(q.canSave&&q.total===146000);
  }
});
test('undo returns a completed case to the closed list with its previously recorded use',async t=>{
  const f=await fixture(t),a=await save(f,plan(await f.list()));
  const b=await f.send({op:'finish',rev:a.rev,id:a.tasks[0].id,before:15,after:9});
  const key={alias:'K3',code:'R3'};
  const c=await f.send({op:'markCase',rev:b.rev,...key,mark:'help'});
  const d=await save(f,plan(c,{mode:'edit',quote:{...orderInput(),inquiry:'수량 변경',qty:3}}));
  assert.equal(d.tasks.length,1);
  const e=await f.send({op:'undoCase',rev:d.rev,...key,confirm:true});
  assert.deepEqual(e.book,c.book);assert.deepEqual(e.tasks,[]);assert.deepEqual(e.week,c.week);
});
test('asking about self-service after delivery is distinct from changing an order',()=>{
  assert.equal(draft('영상 2편 작업 후에 문구를 직접 바꿀 수 있나요').total,700000);
  assert(!draft('영상 2편 문구를 지금 바꿀게요').ready);
});
test('policy and change together wait even in edit mode, ordinary quote pricing remains available',async t=>{
  const f=await fixture(t),a=await save(f,plan(await f.list()));
  for(const inquiry of ['취소 수수료가 있나요? 있으면 강의 3회로 수량 변경할게요',
    '보내주신 견적 취소 위약금이 얼마인가요? 위약금 있으면 강의 3회로 변경할게요',
    '견적 환불 규정과 배송 조회도 부탁드립니다']){
    const quoteInput={...orderInput(),qty:3,inquiry};
    assert.equal(quote(quoteInput).kind,'other');
    const preview=await f.send(plan(a,{quote:quoteInput,mode:'edit'}));
    assert(!preview.canSave&&preview.total===null);
  }
  const d=quote({...orderInput(),inquiry:'강의 2회 견적이 얼마인가요? 취소 규정도 같이 알려주세요.'});
  assert(d.ready&&d.total===100000);
});
test('policy questions, processing requests and confirmation of fees do not share an action',()=>{
  const variants={
    policy:['예약 한 주 전에 취소하면 수수료 있나요?', '환불 규정대로 처리되나요?', '취소 규정에 따라 진행되나요?', '규정 문의입니다. 환불 규정대로 처리 가능한가요?'],
    refund:['환불 규정대로 처리해 주실 수 있나요?', '환불 규정에 맞게 처리해 주세요','환불 규정대로 환불해 주세요','환불 규정대로 환불 처리해 주세요','취소 수수료 빼고 환불해 주세요','환불 규정에 따라 바로 처리 부탁합니다'],
    cancel:['취소 규정대로 취소해 주세요','취소 규정에 따라 바로 처리해 주세요','취소 규정에 맞춰 진행해 주세요'],
    quantity:['주문 한 개만 빼 주세요','주문 한 개 더 추가 부탁드립니다','주문 한 장 더 추가요','주문 한 편 더 주세요'],
    issue:['받은 상품 수량이 달라요','보내주신 금액이 다릅니다','견적 총액이 틀려요'],
    status:['이미 주문한 강의 2회 내역 확인','우리 예약한 건 확인해 주세요'],
    other:['취소 규정 알려 주시고 환불해 주세요','받은 금액이 다르면 어떡하죠?', '지난번 받은 견적의 환불 규정 알려 주세요','취소 수수료 확인하고 수량을 변경할게요','예약한 건 발송됐나요? 세 개로 수량 변경할게요'],
  };
  for(const [kind,examples] of Object.entries(variants)){
    for(const text of examples){
      const r=draft(text);assert.equal(r.kind,kind,text);assert(!r.ready&&r.total===null,text);
    }
  }
  for(const suffix of ['취소 위약금은 어떻게 되나요?', '수량이 달라지면 금액도 달라지나요?', '수량이 다르면 단가도 달라지나요?',
    '예약 한 주 전에 가능한가요?', '예약 한 분 더 가능한가요?', '결제 한 번에 가능한가요?']){
    const d=draft('영상 2편 견적 부탁드려요. '+suffix);assert.equal(d.kind,'new',suffix);
    if(!suffix.includes('한 분'))assert.equal(d.total,700000,suffix);
  }
});
test('polite cancellation requests and prospective price questions preserve their direction',()=>{
  for(const [text,kind] of [['예약 취소하면 안 될까요?','cancel'],['환불하면 안 되나요?','refund'],
    ['환불 규정 따라 처리해 주세요','refund'],['예약 취소 규정에 따라서 처리 부탁드려요','cancel'],
    ['환불 규정 따라 처리되나요?','policy'],['예약 취소하면 얼마를 내나요?','policy']]){
    const r=draft(text);assert.equal(r.kind,kind,text);assert(!r.ready);
  }
  for(const msg of ['인원이 늘면 금액이 달라질까요?', '수량이 달라질 수 있나요?', '총액이 달라지나요?',
    '종류에 따라 금액이 다를 수 있는지 궁금합니다.']){
    const r=draft('영상 2편 견적 부탁드려요. '+msg);assert.equal(r.kind,'new',msg);assert.equal(r.total,700000,msg);
  }
});
test('a reference to earlier terms takes precedence over a price hypothetical',()=>{
  for(const msg of ['보내주신 강의 2회 금액이 다르면 어떡하죠?', '기존 강의 2회 견적 총액이 틀리면 어떻게 하나요?',
    '지난번 발급한 견적 가격이 다르나요?', '이전에 주셨던 금액이 달라져도 괜찮나요?']){
    const d=draft(msg); assert.equal(d.kind,'other',msg);assert(!d.ready&&d.total===null);
  }
  for(const suffix of ['수량이 달라질 경우 금액도 달라지나요?', '수량이 달라져도 단가는 같나요?',
    '수량이 다르거나 가격이 다르나요?']){
    const d=draft('영상 2편 견적 부탁드려요. '+suffix);assert.equal(d.kind,'new',suffix);assert.equal(d.total,700000);
  }
  for(const msg of ['취소 수수료를 빼고 환불해 주세요','취소 수수료 빼고 결제 취소해 주세요','환불 규정 확인했고 환불 요청합니다',
    '환불 규정 적용해 처리해 주세요','취소 수수료를 적용해 환불 처리해 주세요']){
    const d=draft(msg);assert.equal(d.kind,'refund',msg); assert(!d.ready&&d.total===null);
  }
  assert.equal(draft('취소 수수료를 적용해 처리해 주세요').kind,'cancel');
});
test('reported discrepancies stay on the complaint path',()=>{
  for(const message of ['강의 2회 신청했는데 금액이 다르게 청구됐어요', '강의 2회 수량이 다르고 금액도 틀려요',
    '영상 2편 총액이 다르지 않나요?', '영상 2편 금액이 달라지게 결제되었습니다']){
    const d=draft(message);assert.equal(d.kind,'issue',message);assert(!d.ready&&d.total===null);
  }
});
test('price questions do not erase explicit requests or invent previous transactions',()=>{
  for(const [msg,kind] of [['기존 예약 취소해 주세요. 수량이 달라지면 다시 신청할게요.','cancel'],
    ['지난번 건 환불해 주세요. 금액이 달라지면 다시 결제할게요.','refund'],
    ['보내주신 상품이 다르게 왔어요','issue'],['기존 견적과 금액이 다르게 청구됐어요','issue'],
    ['받은 상품이 다르고 불량이에요','issue'],['보내주신 수량이 다르고 상품이 파손됐어요','issue']]){
    const d=draft(msg);assert.equal(d.kind,kind,msg);assert(!d.ready&&d.total===null);
  }
  for(const msg of ['촬영 이전에 내용이 달라지면 금액이 달라지나요?', '청구서 발행 가능한가요? 수량이 달라지면 금액이 달라지나요?']){
    const d=draft('영상 2편 견적 부탁드려요. '+msg);assert.equal(d.kind,'new',msg);assert.equal(d.total,700000);
  }
});
test('an open pricing question is not a discrepancy about an actual bill',()=>{
  for(const suffix of ['인원에 따라 금액이 다르게 책정되나요?', '인원이 늘면 금액이 달라지게 되나요?',
    '수량에 따라 가격이 다르게 적용되나요?', '단위에 따라 총액이 다르게 나오나요?',
    '인원이 늘면 금액이 달라집니까?', '수량이 다르면 금액이 달라지는 건가요?']){
    const d=draft('영상 2편 견적 부탁드려요. '+suffix);assert.equal(d.kind,'new',suffix);assert.equal(d.total,700000);
  }
  for(const msg of ['영상 2편 금액이 다르게 나왔나요?', '금액이 왜 다르게 청구되나요?',
    '왜 금액이 다르게 책정되나요?', '어째서 가격이 다르게 적용되나요?', '금액이 다르게 결제되나요?',
    '수량이 다르게 왔어요', '총액이 다르게 부과됐어요', '가격이 다르게 책정됐나요?']){
    const d=draft(msg);assert.equal(d.kind,'issue',msg);assert(!d.ready&&d.total===null);
  }
  const d=draft('보내주신 견적의 금액이 다르게 책정되나요?');assert.equal(d.kind,'other');assert(!d.ready&&d.total===null);
});
test('a past order modifier alone is not a request for tracking',()=>{
  for(const msg of ['결제한 강의 2회 금액이 다르면 어떡하죠?', '이미 주문한 상품 가격이 틀리면 어떻게 하나요?',
    '신청한 강의 금액이 다르면 어떡하죠?', '주문한 상품 수량이 다르면 어떡하죠?', '예약한 강의 총액이 달라질까요?']){
    const r=draft(msg);assert.equal(r.kind,'other',msg);assert(!r.ready&&r.total===null);
  }
  assert.equal(draft('주문한 상품이 언제 도착하나요?').kind,'status');
  assert.equal(draft('결제한 강의 환불 부탁드립니다. 금액이 달라지면 다시 신청할게요.').kind,'refund');
  assert.equal(draft('예약한 강의 취소 부탁드립니다. 금액이 달라지면 다시 신청할게요.').kind,'cancel');
});
test('a product bought elsewhere can be quoted for repair',()=>{
  const msg='구매한 노트북 수리 견적 부탁드려요. 부품에 따라 금액이 달라지나요?';
  const r=draft(msg,{product:'노트북 수리',qty:1,unit:'대'});assert.equal(r.kind,'new');assert(r.ready);
  const old=draft('구매한 강의 2회 금액이 달라지나요?');assert.equal(old.kind,'other');assert(!old.ready);
});
test('prospective question about the effect of headcount retains a quote',()=>{
  for(const ending of ['거예요?', '거죠?', '건가요?']){
    const d=draft('영상 2편 견적 부탁드려요. 인원이 늘면 금액이 달라지는 '+ending);
    assert.equal(d.kind,'new',ending);assert.equal(d.total,700000);
  }
});
