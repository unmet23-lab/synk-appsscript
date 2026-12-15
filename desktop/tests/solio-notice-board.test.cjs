'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {createSolioCanon}=require('../src/solio-canon.cjs');
const {createSource,LIST,detail}=require('../src/solio-notice-source.cjs');
const {memberRoot,memberSubjectHash}=require('../src/solio-design-common.cjs');

const id='PBLN_000000000128381';
const plan={identity:{industry:'제조'},essence:{products:'기밀상품 로봇'}};
const row=(last='2026-12-21')=>'<tbody><tr><td>1</td><td>제조</td><td><a href="/sii/siia/selectSIIA200Detail.do?hash=&amp;pblancId='+id+'">로봇 &amp; 교육</a></td><td>2026-12-12 ~ '+last+'</td><td>기관</td><td>부처</td><td>날짜</td><td>123</td></tr></tbody>';
const item={id:'',title:'발표',text:'업종: 제조\n\n제출서류: 계획서',checked:['documents@3'],sourceId:id,remind:true,deadline:'2026-12-21'};
const clock=()=>Date.parse('2026-12-17T14:59:59Z');

async function setup(t,custom={}) {
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'solio-board-'));
  t.after(()=>fs.rmSync(userData,{force:true,recursive:true,maxRetries:3}));
  const state={signedIn:true,account:{synk_user_id:'demo-aaaaaaa'},sessionGeneration:1};
  const ctx={state,time:clock(),notifications:0,urls:[]};
  ctx.start=()=>createSolioCanon({userData,getAuthState:()=>state,now:()=>ctx.time,
    openNotice:url=>ctx.urls.push(url),notifyDeadline:()=>{ctx.notifications++;return true;},...custom});
  ctx.service=ctx.start();
  const {sessionStamp}=await ctx.service.snapshot();
  assert.equal((await ctx.service.save({sessionStamp,expectedVersion:0,canon:plan})).ok,true);
  ctx.args={sessionStamp,expectedVersion:1};
  ctx.file=path.join(memberRoot(ctx.service.root,memberSubjectHash(state.account.synk_user_id)),'notice-board.json');
  ctx.call=(op,more={})=>ctx.service.noticeBoard({...ctx.args,op,...more});
  ctx.put=(revision=0,x={})=>ctx.call('put',{revision,item:{...item,...x}});
  return ctx;
}
test('공개 목록만 조회하고 동시 요청을 합친다. 자정 이후 캐시의 지난 마감은 버린다',async()=>{
  let time=clock();
  const requests=[];
  const source=createSource({now:()=>time,fetcher:{async read(...args){
    requests.push(args);return {status:'ok',finalUrl:args[0],text:row('2026-12-17')};
  }}});
  const ask=()=>source({industry:'제조',products:'로봇 기밀상품'});
  const [a,b]=await Promise.all([ask(),source({industry:'제빵',products:'다른회원'})]);
  assert.deepEqual(requests,[[LIST]]);
  assert.deepEqual(a.candidates[0].matched,['제조','로봇']);
  assert.equal(a.candidates[0].title,'로봇 & 교육');
  assert.deepEqual(b.candidates,[]);
  time+=1000;
  assert.deepEqual((await ask()).candidates,[]);
  assert.equal(requests.length,1);
  time+=300000;
  await ask();
  assert.equal(requests.length,2);
});
test('구조 변경과 일부 행 누락, 다른 주소와 통신 실패를 무관한 결과로 감추지 않는다',async()=>{
  for(const text of ['없음',row().replace('</tbody>','<tr><td>오류</td></tr></tbody>'),row().replace(id,'bad')]){
    const source=createSource({fetcher:{read:async()=>({status:'ok',finalUrl:LIST,text})}});
    assert.equal((await source({})).code,'FORMAT');
  }
  for(const read of [async()=>{throw Error()},async()=>({status:'ok',finalUrl:'https://example.org',text:row()})]){
    assert.equal((await createSource({fetcher:{read}})({})).code,'SOURCE');
  }
});
test('명시적으로 저장한 원문과 진도는 재시작 뒤 회원별로 복원되고 삭제된다',async t=>{
  const c=await setup(t);
  assert.deepEqual((await c.call('list')).items,[]);
  assert.equal(fs.existsSync(c.file),false);
  const saved=await c.put();
  assert.equal(saved.ok,true,JSON.stringify(saved));
  const arg={id:saved.savedId,checked:['condition@1']};
  const next=await c.put(1,arg);
  assert.equal(next.ok,true);
  c.state.sessionGeneration++;
  c.service=c.start();
  assert.equal((await c.call('list')).code,'AUTH_CHANGED');
  c.args.sessionStamp=(await c.service.snapshot()).sessionStamp;
  assert.deepEqual((await c.call('list')).items,next.items);
  c.state.account={synk_user_id:'demo-bbbbbbb'};
  const other=await c.service.snapshot();
  assert.deepEqual((await c.call('list',{expectedVersion:0,sessionStamp:other.sessionStamp})).items,[]);
  c.state.account={synk_user_id:'demo-aaaaaaa'};
  assert.equal((await c.call('remove',{id:arg.id,revision:1})).code,'BOARD_CONFLICT');
  assert.deepEqual((await c.call('remove',{id:arg.id,revision:2})).items,[]);
  assert.deepEqual((await c.call('list')).items,[]);
});
test('두 창, 정본 변경, 원문 교체, 잘못된 항목과 비밀값',async t=>{
  const c=await setup(t);
  for (const bad of [{deadline:'2026-02-31'},{checked:['documents@1']},{checked:['documents@3','documents@3']},{deadline:''},{sourceId:'https://example.org'},{text:'행\n'.repeat(300)},{title:' '},{unknown:1}]){
    assert.equal((await c.put(0,bad)).code,'VALUE');
  }
  assert.equal((await c.put(0,{title:'sk-ant-api03-'+'a'.repeat(42)})).code,'SECRET_DETECTED');
  const r=await Promise.all([c.put(),c.put()]);
  assert.equal(r.filter(x=>x.code==='BOARD_CONFLICT').length,1);
  const key=r.find(x=>x.ok).savedId;
  assert.equal((await c.put(1,{id:key,text:item.text+' 수정'})).code,'VALUE');
  assert.equal((await c.put(1,{id:key,sourceId:''})).code,'VALUE');
  assert.equal((await c.service.save({...c.args,canon:{identity:{industry:'교육'}}})).ok,true);
  assert.equal((await c.put(1,{id:key})).code,'VERSION_CONFLICT');
  c.args.expectedVersion++;
  assert.equal((await c.call('list')).items[0].planVersion,1);
  assert.deepEqual((await c.put(1,{id:key})).items[0].checked,item.checked);
});
test('한국 날짜 D-3부터 당일, 앱 재실행과 알림 해제, 로그아웃, 지난 마감',async t=>{
  const c=await setup(t);
  const saved=await c.put();
  assert.equal(c.notifications,0);
  c.time+=1000;
  await Promise.all([c.service.checkNoticeDeadlines(),c.start().checkNoticeDeadlines()]);
  assert.equal(c.notifications,1);
  c.time+=86400000;
  c.state.signedIn=false;
  await c.service.checkNoticeDeadlines();
  assert.equal(c.notifications,1);
  c.state.signedIn=true;
  assert.equal((await c.put(1,{id:saved.savedId,remind:false})).ok,true);
  await c.service.checkNoticeDeadlines();
  assert.equal(c.notifications,1);
  c.time+=2*86400000;
  assert.equal((await c.put(2,{id:saved.savedId})).ok,true);
  assert.equal(c.notifications,2);
  c.time+=86400000;
  await c.service.checkNoticeDeadlines();
  assert.equal(c.notifications,2);
});
test('알림 미지원, 손상한 파일은 덮어쓰지 않는다',async t=>{
  const c=await setup(t,{notifyDeadline:()=>false});
  c.time+=1000;
  assert.equal((await c.put()).ok,true);
  assert.equal(JSON.parse(fs.readFileSync(c.file)).items[0].notifiedOn,'');
  for(const text of ['{','null','{"items":[]}','{"items":[{}],"revision":1,"schema":1}']){
    fs.writeFileSync(c.file,text);
    assert.equal((await c.call('list')).code,'CORRUPT');
    assert.equal((await c.put()).code,'CORRUPT');
    assert.equal(fs.readFileSync(c.file,'utf8'),text);
  }
});
test('등록된 출처 외 주소를 열지 않고 조회 도중 세션이나 정본이 바뀌면 결과 폐기',async t=>{
  let update;
  const c=await setup(t,{noticeSource:async()=>{await update();return {ok:true,candidates:['공고']};}});
  assert.equal((await c.call('open',{sourceId:id})).ok,true);
  assert.equal((await c.call('open',{sourceId:id+'&x=1'})).code,'VALUE');
  assert.deepEqual(c.urls,[detail(id)]);
  update=async()=>{c.state.sessionGeneration++};
  assert.equal((await c.call('recommend')).code,'AUTH_CHANGED');
  c.args.sessionStamp=(await c.service.snapshot()).sessionStamp;
  update=()=>c.service.save({...c.args,canon:{identity:{industry:'창업'}}});
  assert.equal((await c.call('recommend')).code,'VERSION_CONFLICT');
});

test('실제 정본의 두 칸으로 세 쪽을 읽고 중복 공고는 한 번만 센다',async t=>{
  const args=[];
  const fetcher={read:async(...a)=>{
    const i=args.length;
    args.push(a);
    const rows=Array.from({length:15},(_,n)=>row().slice(7,-8).replace(id,'PBLN_'+String(14*i+n).padStart(15,'0')));
    return {status:'ok',finalUrl:a[0],text:'<tbody>'+rows.join('')+'</tbody>'};
  }};
  const c=await setup(t,{noticeSource:createSource({now:clock,fetcher})});
  const res=await c.call('recommend');
  assert.deepEqual(args,[[LIST],[LIST+'&cpage=2'],[LIST+'&cpage=3']]);
  assert.equal(res.scanned,43);
  assert.equal(res.candidates.length,10);
  assert.deepEqual(res.candidates[0].matched,['제조','로봇']);
  assert.equal(res.candidates[0].text.includes('기밀상품'),false);
});
test('알림 이후 기록이 실패해도 같은 프로세스에서 알림을 반복하지 않는다',async t=>{
  const c=await setup(t);
  await c.put();
  c.time+=1000;
  const C=require('../src/solio-design-common.cjs');
  const saved=C.writeJson;
  try{
    C.writeJson=async()=>{throw Error('disk full')};
    assert.equal((await c.service.checkNoticeDeadlines()).code,'STORAGE');
    await c.service.checkNoticeDeadlines();
    assert.equal(c.notifications,1);
  }finally{C.writeJson=saved;}
  await c.service.checkNoticeDeadlines();
  await c.start().checkNoticeDeadlines();
  assert.equal(c.notifications,1);
});

test('접수 예정 공고와 시각이 있는 기간, 예산 소진 시까지인 공고도 포함한다',async()=>{
  for(const [period,deadline] of [['2026-12-22 ~ 2027-01-05','2027-01-05'],['2026-12-20 09:00 ~ 2026-12-30 18:00','2026-12-30'],['2026-12-22 ~ 예산 소진시까지','']]){
    const text=row().replace('2026-12-12 ~ 2026-12-21',period);
    const source=createSource({now:clock,fetcher:{read:async()=>({finalUrl:LIST,status:'ok',text})}});
    const r=await source({industry:'제조',products:''});
    assert.equal(r.candidates[0].deadline,deadline);
    assert.equal(r.candidates[0].period,'접수 예정 '+period);
  }
});
test('마지막 쪽에 목록 끝이 명시되면 앞 쪽 결과를 유지한다',async()=>{
  const text='<tbody>'+row().slice(7,-8).repeat(15)+'</tbody>';
  const source=createSource({now:clock,fetcher:{read:async url=>({finalUrl:url,status:'ok',text:url===LIST?text:'<tbody><tr><td colspan="8">검색 결과가 없습니다.</td></tr></tbody>'})}});
  assert.equal((await source({industry:'제조',products:''})).scanned,1);
});

test('공고일이나 미정 시작일부터 날짜까지의 접수는 마감으로 읽고 지난 날짜를 거른다',async()=>{
  for(const period of ['공고일 ~ 2026-12-20','공고 게시일부터 ∼ 2026-12-20 18:00','~ 2026-12-20','2026-12-20까지']){
    let time=clock();
    const text=row().replace('2026-12-12 ~ 2026-12-21',period);
    const source=createSource({now:()=>time,fetcher:{read:async()=>({finalUrl:LIST,status:'ok',text})}});
    const read=()=>source({industry:'제조',products:''});
    const r=await read();
    assert.equal(r.candidates[0].deadline,'2026-12-20');
    assert.equal(r.candidates[0].period,period);
    time+=5*86400000;
    assert.equal((await read()).candidates.length,0);
  }
});
test('날짜의 위치와 주변 말로 접수 시작과 마감, 미정을 구별한다',()=>{
  const {applicationPeriod}=require('../src/solio-notice-source.cjs');
  const day='2026-12-20';
  for(const text of ['공고일부터 2026-12-20까지','공고일로부터 2026-12-20까지','공고 게시일부터 2026-12-20 18:00까지','2026-12-20(일) 오후 6시 마감','공고일부터 2026-12-20 18:00 이내','접수 마감일: 2026.12.20','공고일~2026-12-20']) {
    assert.deepEqual(applicationPeriod(text),{kind:'deadline',start:'',deadline:day},text);
  }
  for(const text of ['2026-12-20부터 예산 소진시까지','2026-12-20 09:00 ~ 상시','신청 시작일: 2026-12-20']) {
    assert.deepEqual(applicationPeriod(text),{kind:'start',start:day,deadline:''},text);
  }
  for(const text of ['2026-12-20','상시 모집','공고일로부터 한 달','2026-12-20과 2026-12-21','상시 ~ 2026-12-20 ~ 상시','2026-12-20까지 (발표 2026-12-28)','2026-12-20 09:00 ~ 17:00','~2026-12-20 1차','공고일~2026-12-20 예산 소진시까지']) {
    assert.deepEqual(applicationPeriod(text),{kind:'unknown',start:'',deadline:''},text);
  }
  assert.deepEqual(applicationPeriod('2026-12-20부터 2027-1-1까지'),{kind:'range',start:day,deadline:'2027-01-01'});
  assert.equal(applicationPeriod('2026-02-29까지').kind,'unknown');
});

test('잘못된 달력 날짜는 해당 행의 원문 기간을 남기되 마감으로 넣지 않는다',()=>{
  const {parseList}=require('../src/solio-notice-source.cjs');
  const [r]=parseList(row('2026-02-31'));
  assert.equal(r.kind,'unknown');
  assert.equal(r.deadline,'');
  assert.equal(r.period,'2026-12-12 ~ 2026-02-31');
});
