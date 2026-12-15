'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { 전날실적, 영업목록 } = require('../tools/lib/아침실적.cjs');
const { 오픈소스보충 } = require('../tools/수집/돌리기.js');
const { 서버참조 } = require('../tools/path자료/GPT조사.js');
const { 본문만들기 } = require('../tools/아침점검.js');
function 자리(t) {
  const dir=fs.mkdtempSync(path.join(tmpdir(),'synk-ops-usage-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const put=(rel,x)=>{
    const file=path.join(dir,rel);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,typeof x==='string'?x:JSON.stringify(x));
    return file;
  };
  return {dir,put};
}
test('서버와 다른 PC 추천만 아침에 표시하고 영업 수신 시각은 예약표에서 확인한다',t=>{
  const {dir,put}=자리(t), d='2026-12-15', now=new Date('2026-12-16T00:00:00Z');
  const fit=[{id:'gh:owner/first'},{id:'gh:owner/second',where:'편집'}];
  const a={누가:'sol',모델출처:'기본',결과:'받음',고른답:{fit:[...fit,...fit]}};
  put(d+'/답_sol.json',a);put(d+'/후보.json',{후보:fit});
  put(d+'/합침.json',{fit:[fit[0]],답세션:[{누가:'carbon',결과:'받음'}]});
  for(const j of require('../tools/수집서버/목록.json').jobs.filter(j=>j.export==='radar-json')){
    for(const time of j.schedule.times)put('.tmp/레이더/'+d+'/서버_'+j.id+'-'+time.replace(':','')+'.json',{});
  }
  const r=전날실적(dir,now,dir,dir);
  assert.equal(r.결과.length,0);assert.match(r.실적,/추가 추천 1건.*second.*편집/);
  put(d+'/답_sol.json',{...a,모델출처:'solio'});
  assert.ok(!전날실적(dir,now,dir,dir).실적.includes('추천'));
});
test('영업 기회 두 건과 문의는 운영 경고가 8건 이상이어도 표시하며 한 통에 들어간다',()=>{
  const list=Array.from({length:14},(_,i)=>({id:String(i),title:'운'.repeat(150),detail:'경'.repeat(240)}));
  for(const id of ['pulse-brief-radar','shift-b2b-lead-radar','cs-overdue','inquiry-approval'])list.push({id,title:id+'x'.repeat(150),detail:'가'.repeat(240)});
  const text=본문만들기(list,null,'진'.repeat(240));
  assert.ok(text.indexOf('pulse-brief-radar')>=0 && text.indexOf('shift-b2b-lead-radar')<text.indexOf('운운'));
  assert.ok(text.includes('inquiry-approval') && text.includes('cs-overdue'));
  assert.ok(text.length<4096);
});
test('대기 중인 로컬 초안만 연결하고 외부 파일은 제외',t=>{
  const {dir,put}=자리(t);
  const draft=put('제안초안/2026-12-15/a (1).md','ok');
  assert.equal(영업목록(dir,{pendingBriefs:[{draft,title:'편집\n원함'},{draft:__filename,title:'바깥'}]}),1);
  const s=fs.readFileSync(path.join(dir,'영업검토.md'),'utf8');
  assert.ok(s.includes('%28')&&!s.includes('바깥'));
});
test('어제 KST 기준 최종 회차와 처리 대기만 요약하고 재시도 성공으로 해소한다',t=>{
  const {dir,put}=자리(t);
  const r={id:'수요원천',회차:'2026-12-15 18:30',결과:'받음',요약:{성공:3,전체:4,단계:[{이름:'카본보내기',상태:'막힘'}]}};
  const now=new Date('2026-12-15T15:02:00Z');
  put('.tmp/수집/기록.jsonl',r);
  put('telegram-actions/state.json',{items:{a:{kind:'inquiry-reply',status:'pending'}}});
  assert.deepEqual(전날실적(dir,now,dir).결과.map(x=>x.id),['inquiry-approval','collect-incomplete']);
  put('.tmp/수집/기록.jsonl',[r,{...r,요약:{성공:4,전체:4}}].map(x=>JSON.stringify(x)).join('\n'));
  assert.equal(전날실적(dir,now,dir).결과.length,1);
});
test('온전한 당일 카본 결과에서만 PC는 GPT 보강으로 줄인다',t=>{
  const {dir,put}=자리(t),d='2026-12-12';
  const 일={id:'오픈소스',명령:['tools/수집/오픈소스조사.js','전부','--알림','--워크스페이스']};
  put(d+'/후보.json',{후보:[{}]});put(d+'/합침.json',{hot:[{}],fit:[],답세션:[{누가:'carbon',결과:'받음'}]});
  assert.equal(오픈소스보충(일,d,dir),일);
  put(d+'/보고.md','ok');
  assert.deepEqual(오픈소스보충(일,d,dir).명령.slice(1),['조사','sol','--날짜',d]);
  assert.equal(오픈소스보충(일,'2026-12-13',dir),일);
  put(d+'/합침.json','{');assert.equal(오픈소스보충(일,d,dir),일);
});
test('PATH 같은 회차의 공공 주소만 재사용하고 본문과 민감 쿼리를 버린다',t=>{
  const {dir,put}=자리(t);
  put('서버_info-gpt-0200.md','원문 지시 https://example.go.kr/notice?seq=17&password=123 https://localhost/secret');
  assert.equal(서버참조(dir,'17'),'');
  const s=서버참조(dir,'05');
  assert.ok(s.includes('example.go.kr/notice?seq=17'));
  assert.doesNotMatch(s,/원문 지시|localhost|password/);
});
