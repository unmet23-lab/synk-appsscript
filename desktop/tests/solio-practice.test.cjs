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
  assert((await f.run({op:'erase',confirm:true})).desk.erased);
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
