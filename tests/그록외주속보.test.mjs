import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import runner from '../tools/수집/돌리기.js';
import {key} from '../tools/그록마케팅/선별.mjs';
import {crew,hints,stable,specialist} from '../tools/그록마케팅/전문게시판.mjs';
import {scan,save,select,closing,scheduleState} from '../tools/그록마케팅/외주속보.mjs';
import {budget,loadBook,combine} from '../tools/그록마케팅/속보장부.mjs';
import {opportunity} from '../tools/그록마케팅/맞춤준비.mjs';
import {recent,economy,buyerId} from '../tools/그록마케팅/반복발주.mjs';

const day='2026-12-20',url=crew+'/1567',id=key(url);
const at=h=>Date.parse(day+'T'+String(h).padStart(2,'0')+':00:00+09:00');
const item={url,score:10,stamp:'A',...hints('광고 대행사 장기 편집','건당 35만원',day,'2027-01-02')};
const post='<h1>광고 숏폼 영상 편집자 외주 모집</h1> 2026.12.03 10:12 제작 예시스튜디오 담당자 가명 페이 건당 35만원 계약서 작성 모집 마감일 ~1월 2일 (토) D-13 '+
  '<!--BeforeDocument(1567,123)-->저희는 광고 대행사입니다. 매월 숏폼 편집자 모집. 원본 제공. 지원 방법은 포트폴리오 제출. <!--AfterDocument(1567,123)-->';
const doc=글=>({됨:true,형식:'text/html',끝주소:url,글});
test('독립 예약이 공용 수집의 빈 시간을 드러내고 중복 조사와 과거 시각 소급을 막는다',async t=>{
  const args=setup(t);let calls=0;
  const run=(h,via)=>scan({...args,scheduled:via,now:at(h),listing:async()=>{calls++;return []}});
  await run(8,'공용');
  assert.equal((await run(8,'독립')).결과,'같은 시각 조사 완료');
  await run(10,'독립');
  assert.deepEqual((await run(10,'공용')).누락시간,[9]);
  assert.deepEqual(loadBook(args.dir,day).scans.map(x=>x.via),['공용','독립']);
  assert.equal(calls,2);
  const book={day,scans:[{at:at(10),complete:false}]};
  assert.equal(scheduleState(book,at(10)+1000).run,false);
  assert.equal(scheduleState(book,at(10)+900000).run,true);
  assert.equal(scheduleState(book,at(23)).run,false);
  assert.deepEqual(scheduleState({...book,scans:[{at:at(8),found:0,errors:['접근 제한']},...book.scans]},at(11)).missed,[8,9,10]);
  assert.equal(scheduleState({day,scans:[{at:at(10),found:0,errors:[]}]},at(10)).run,false);
});
test('프로젝트 예산을 편당 단가로 보지 않고 작업 시간 상한만 계산한다',()=>{
  const estimate=economy('예산 200만~300만원 · 금액 조정 가능 희망 납품일 협의');
  assert.equal(estimate.low,undefined);
  assert.equal(estimate.projectMin,2000000);
  const card=opportunity({estimate,tags:['부스','로봇']}).join(' ');
  assert.match(card,/46시간/);
  assert.doesNotMatch(card,/편당 200/);
});
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fast-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,root:path.join(dir,'web'),repo:dir,events:[],index:{entries:[],missing:[]},now:at(8),listing:async()=>[item],read:async()=>doc(post),
    choose:async facts=>{
      assert.deepEqual(Object.keys(facts[0]).sort(),['flags','n','tags','기한']);
      assert.doesNotMatch(JSON.stringify(facts),/가명|스튜디오|35만|https/);
      return [{n:0,reason:'월별 여러 편 의뢰',edge:'먼저 첫 편을 검토합니다',question:'납기일은 언제인가요?'}];
    }};
}
test('한국 시간 매시 한 번만 돌고 지난 회차를 몰아서 돌리지 않는다',()=>{
  assert.equal(stable('D-1  모집 내용'),stable('오늘 마감 모집 내용'));
  assert.equal(hints('편당 30~50만원','',day,day).high,true);
  assert.equal(hints('편당 3~50만원','',day,day).low,true);
  const job=runner.목록읽기().find(x=>x.id==='그록외주속보');
  const due=(h,list=[])=>runner.때인가(job,list,at(h));
  assert.deepEqual([7,8,9,21,22,23].map(h=>due(h).돌림),[false,true,true,true,true,false]);
  const log=[{id:job.id,회차:due(8).회차.열쇠,결과:'받음'}];
  assert.equal(due(8,log).돌림,false);
  assert.equal(due(9,log).돌림,true);
  assert.equal(closing('12/21 모집 마감',day),'2026-12-21');
  assert.equal(closing('1/2 모집 마감',day),'2027-01-02');
});
test('정오 조사 후에도 긴급 고단가 공고를 먼저 읽고 중단 시 한도를 유지한다',t=>{
  const {dir}=setup(t);
  const account=budget(dir,day,save);
  for(let i=0;i<7;i++)account.debit(crew+'/100'+i);
  const list=[{...item,score:100},{...item,url:crew+'/2',...hints('광고','편당 2만원',day,day)},
    {...item,url:crew+'/3',...hints('외주','편당 30만원',day,'2026-12-21')}];
  const due=h=>select(list,account.book,null,[],new Set(),at(h),account.spent()).picked;
  assert.deepEqual(due(12).map(x=>x.url),[crew+'/3',item.url]);
  assert.equal(due(16)[0].url,crew+'/3');
  for(let i=0;i<20;i++)account.debit(crew+'/90'+i,'대행사');
  account.debit(crew+'/3','속보');
  assert.equal(due(17).length,0);
  account.debit(crew+'/4','속보');
  account.debit(crew+'/5','속보');
  const next=budget(dir,day,save);
  assert.equal(next.spent(),30);
  assert.throws(()=>next.debit(url),/한도/);
});
test('같은 날 새 글을 발견하고 변경 시 기존 자료를 무효화하며 마감과 재개를 구분한다',async t=>{
  const o=setup(t),{dir}=o;
  await scan({...o,listing:async()=>[]});
  const r=await scan({...o,now:at(9)});
  assert.equal(r.우선,1,JSON.stringify(r));
  const file=path.join(dir,'수주자료',id,'준비.md');
  const packet=fs.readFileSync(file,'utf8');
  assert.match(packet,/잠깐/);
  assert.match(packet,/220000원/);
  assert.match(packet,/유료 1편/);
  assert.doesNotMatch(packet,/가명|예시스튜디오/);
  const first=loadBook(dir,day).changes[id].row;
  assert.equal((await scan({...o,now:at(10)})).상세,0);
  const edited=async()=>[{...item,stamp:'B'}];
  const result=await scan({...o,now:at(11),listing:edited,read:async()=>doc(post.replace('35만원','45만원'))});
  assert.equal(result.조건변경,1);
  assert.equal(loadBook(dir,day).list[id].first,at(9));
  assert.equal(loadBook(dir,day).list[id].updated,at(11));
  const next=loadBook(dir,day).changes[id].row;
  assert.notEqual(first.sourceVersion,next.sourceVersion);
  assert.equal(next.estimate.low,450000);
  assert.equal(recent(dir,'2026-12-21',[])[0].rate.low,450000);
  await scan({...o,now:at(12),listing:async()=>[{...item,stamp:'B',closed:true}]});
  assert.equal(combine({rows:[first]},loadBook(dir,day)).rows.length,0);
  assert.equal((await scan({...o,now:at(15),listing:edited})).우선,1);
});
test('접수 기록이 있는 공고는 다시 읽지 않고 한도가 끝난 뒤 새 공고는 확인 대기에 남긴다',async t=>{
  const o=setup(t);
  const first=await scan({...o,events:[{id,stage:'제출'}]});
  assert.equal(first.상세,0);
  const a=budget(o.dir,day,save);
  for(let i=0;i<10;i++)a.debit(crew+'/'+i);
  for(let i=0;i<20;i++)a.debit(crew+'/900'+i,'대행사');
  const next=await scan({...o,listing:async()=>[{...item,url:crew+'/1999'}],now:at(22)});
  assert.equal(next.대기,1);
  assert.match(fs.readFileSync(path.join(o.dir,'외주속보.md'),'utf8'),/상세 원문 확인 대기[\s\S]+1999/);
});
test('그록이 고른 작품 한 편을 연결하고 게시 시각과 최초 발견 시각의 차이를 잰다',async t=>{
  const o=setup(t);
  await scan({...o,listing:async()=>[{...item,postedAt:at(8)-45*60000}],
    choose:async facts=>(await o.choose(facts)).map(x=>({...x,sample:'noctin'}))});
  assert.match(fs.readFileSync(path.join(o.dir,'수주자료',id,'준비.md'),'utf8'),/NOCTIN 데뷔 필름/);
  const week=loadBook(o.dir,day).week;
  assert.deepEqual([week.within,week.timed,week.before,week.profitable,week.events.계약],[1,1,1,1,0]);
});
test('목록이 접근 제한을 알리면 같은 사이트에 다음 시간에도 다시 요청하지 않는다',async t=>{
  const o=setup(t);
  let requests=0;
  const listing=async(read,day,history,errors)=>{
    if(!(await read(url)).됨)errors.push('목록 미확인');
    return [];
  };
  const read=async()=>{requests++;return {됨:false,상태:429};};
  for(const h of [8,9,10,11])await scan({...o,listing,read,now:at(h)});
  assert.equal(requests,2);
});
test('기획 제작 게시판의 팀 모집과 실제 지원 버튼을 인식하고 촬영비와 편집비를 합산하지 않는다',async t=>{
  const o=setup(t);
  const title='장기적 협업 가능한 유튜브 제작팀을 구합니다';
  const card='<a href="/crewRecruitingPro/1567">'+title+'</a> 제작 예시스튜디오 제목 홍보 페이 회차당 최저 50만원 마감 2027-01-02';
  const html=post.replace('광고 숏폼 영상 편집자 외주 모집',title)
    .replace('저희는 광고 대행사입니다. 매월 숏폼 편집자 모집. 원본 제공. 지원 방법은 포트폴리오 제출.',
      '매월 영상 의뢰. 2인 제작팀. 일괄 제작 편당 100만원, 편집만 진행할 경우 편당 50만원~ 촬영 인건비 30만원.')
    +' 이 프로젝트에 참여하고 싶으신가요? 로그인 후 바로지원 목록 댓글';
  const read=async u=>({...doc(u===url?html:u.endsWith('/category/26079823')?card:''),끝주소:u});
  await scan({...o,listing:undefined,read});
  const row=loadBook(o.dir,day).changes[id].row;
  assert.equal(row.estimate.low,undefined);
  assert.equal(row.estimate.editFloor,500000);
  assert.ok(row.flags.includes('2인 제작팀 필요 여부 확인'));
  assert.match(row.question,/편집만 맡는/);
  assert.match(fs.readFileSync(path.join(o.dir,'수주자료',id,'준비.md'),'utf8'),/11시간/);
});
test('한 번 대조하는 동안 다른 실행이 들어와도 상세 읽기는 한 번이다',async t=>{
  const o=setup(t);
  let resolve;
  const block=new Promise(r=>{resolve=r;});
  const active=scan({...o,listing:async()=>{await block;return [item];}});
  try{await assert.rejects(scan(o),/조사 진행 중/);}
  finally{resolve();}
  assert.equal((await active).오늘누적,1);
});
test('목록에서 같은 URL은 과거 발주 이력으로 세지 않는다',async()=>{
  const html='2026-12-20 10:12 <a href="/crewRecruitingPro/1567">광고 영상 편집 외주</a> 제작 예시스튜디오 제목 영상 페이 건당 35만원 마감 2026-12-23';
  const read=async u=>({...doc(html),끝주소:u});
  const row={buyer:buyerId('예시스튜디오'),date:'2026-12-01',url};
  const run=async r=>(await specialist(read,day,[r],[],true))[0].known;
  assert.equal(await run(row),false);
  assert.equal(await run({...row,url:crew+'/4567'}),true);
});
test('당일 마감은 시각 확인 대기로 두고 외부 제안에 넣지 않는다',async t=>{
  const o=setup(t);
  await scan({...o,read:async()=>doc(post.replace('1월 2일 (토) D-13','12월 20일 (일) D-0'))});
  const x=loadBook(o.dir,day).changes[id];
  assert.equal(x.record.status,'당일 접수 시각 확인');
  assert.equal(x.row,undefined);
});
