import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {board} from '../tools/그록마케팅/수주목록.mjs';
import {key,DAY} from '../tools/그록마케팅/선별.mjs';
import {classifyRoute,inspectRoutes,sourceLinks,closingDate} from '../tools/그록마케팅/발주경로.mjs';
import {cleanHints} from '../tools/그록마케팅/대행사추적.mjs';
import {followSales} from '../tools/그록마케팅/영업후속.mjs';
const day='2026-12-22',org={name:'예시',alias:'agency',host:'example.org'},home='https://example.org/',url=home+'partner/edit';
const body='예시광고는 광고대행사입니다. 매월 고정 4편의 브랜드 영상 편집 외주 파트너를 모집합니다. 건당 50만원, 원본 제공, 수정 2회. 지원 방법은 아래 접수하기 버튼을 누르세요.';
const save=(p,v)=>fs.writeFileSync(p,v);
const load=(dir,name)=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agency38-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,repo:dir,root:path.join(dir,'web')};
}
const now=Date.parse(day+'T12:49:00+09:00');
async function scan(paths,html,hour=13,scanDay=day){
  const found=cleanHints(Object.keys(html).map(u=>({url:u,signal:'편집 재외주'})),[org]);
  const read=async u=>({됨:true,형식:'text/html',끝주소:u,글:html[u]??body});
  return inspectRoutes({...paths,day:scanDay,hour,save,data:{companies:[org],groups:[{found}]},seeds:[],history:[],read});
}
test('공식 공고가 단가, 반복 편수와 함께 실제 수주 검토까지 연결된다',async t=>{
  const paths=setup(t);
  assert.equal((await scan(paths,{[url]:body})).leads,1);
  const [r]=board(paths,[],now).rows;
  assert.equal(r.step,'외주 조건 확인');assert.equal(r.estimate.monthly.count,4);
  assert.equal(r.estimate.low,500000);assert.equal(r.estimate.grade,'우선 검토');
  assert.ok(fs.existsSync(path.join(paths.dir,'수주자료',key(url),'파트너.md')));
  const file=path.join(paths.dir,'제출.pdf');save(file,'%PDF-sample');
  const args=['후속',key(url),'협업지원',day+'T12:49:00+09:00',file];
  const late=setup(t);await scan(late,{[url]:body});
  assert.deepEqual(board(late,args,now+DAY).summary.follow,[now+2*DAY]);
  const closed=setup(t);
  await scan(closed,{[url]:body});
  await scan(closed,{[url]:'[마감] '+body+' 접수 마감: 2026년 12월 22일'},9,'2026-12-23');
  assert.equal(load(closed.dir,'발주경로').rows[0].state,'마감');
  assert.throws(()=>board(closed,[...args.slice(0,3),'2026-12-23T09:05:00+09:00',file],now+DAY));
  assert.deepEqual(board(closed,args,now+DAY).summary.follow,[now+2*DAY]);
  assert.deepEqual(board(paths,args,now).summary.follow,[now+2*DAY]);
  assert.throws(()=>board(paths,args,now));
});
test('회사 실적, 판매글, 종결, 정규직, 인재풀과 저단가를 구분한다',()=>{
  const state=t=>classifyRoute(url,t,org,day).state;
  assert.equal(state('광고대행사입니다. 영상 편집 외주 파트너와 협업해 완성한 캠페인 수상. 서비스 문의'),'회사 소식');
  assert.equal(state('숏폼 영상 제작해 드립니다. 영상 외주 모집 대행. 지원 방법 안내'),'회사 소식');
  assert.equal(state(body+' 외주 관리 정규직 채용'),'제한 확인');
  assert.equal(state('[섭외완료] '+body),'마감');
  assert.equal(state(body+' 조기에 모집 마감될 수 있습니다.'),'대행사 조건 확인');
  assert.equal(state('협력사 모집 공고 (마감) '+body+' 접수 마감: 2026년 12월 31일'),'마감');
  assert.equal(state(body+' 모집 마감 : 협력사 3팀이 선정되었습니다. 접수 마감: 2026년 12월 31일'),'마감');
  assert.equal(state(body+' 모집마감일 2026년 12월 31일'),'대행사 조건 확인');
  assert.equal(state('모집 마감: 2026년 12월 15일 '+body),'마감');
  assert.equal(state('접수 기간 2026.12.11 ~ 2026.12.20 '+body),'마감');
  assert.equal(state('채용 '+body.replace('예시광고는 광고대행사입니다.','')),'대행사 조건 확인');
  for(const period of ['접수 기간: 2026.12.01 ~ 12.31','모집 기간 2026.12.01(화) ~ 2026.12.31(목)']){
    assert.equal(closingDate(period),'2026-12-31');assert.equal(state(body+' '+period),'대행사 조건 확인');
  }
  assert.equal(closingDate('모집기간 2026.12.31까지'),'2026-12-31');
  assert.equal(state('접수기간 ~ 2026.12.10 '+body),'마감');
  assert.equal(closingDate('모집 기간 2026.12.21 ~ 01.04'),'2027-01-04');
  assert.equal(closingDate('모집 기간 2026.12.01 ~ 상시'),null);
  assert.equal(state(body+' 무료 테스트 필수'),'제한 확인');
  assert.equal(state(body+' 인재풀 사전 등록'),'인재풀');
  assert.equal(state(body.replace('50만원','1만원')),'손익 보류');
  assert.equal(state(body.replace('예시광고는 광고대행사입니다.','광고대행사를 찾습니다.')),'발주 주체 확인');
});
test('공식 사이트에서 게시물 번호가 있는 외주 공고를 다음 회차에 열되 로그인과 외부 폼은 제외',async t=>{
  const paths=setup(t),u=home+'news',detail=home+'boards/view?id=123';
  const s='<a href="/login">외주 모집</a><a href="https://forms.example.com/write">외주 모집</a><a href="/boards/view?id=123">영상 편집 외주 공고</a>';
  assert.deepEqual(sourceLinks(s,home,org),[detail]);
  await scan(paths,{[u]:'광고 수주 소식 '.repeat(12)+s});
  assert.equal((await scan(paths,{[u]:body},14)).leads,1);
  assert.equal(board(paths,[],now).rows[0].url,detail);
});
test('X, Threads와 아이보스에서 본문을 대조한다. 로그인, 추천 글과 과거 글은 보류한다',async t=>{
  const p=setup(t),link='https://www.threads.com/t/clip',boss='https://www.i-boss.co.kr/ab-1958-8888';
  const article='<article><time datetime="2026-12-21T05:00:00Z"></time>'+body+'</article>';
  const h={'https://x.com/i/status/111':article,[link]:article,[boss]:'<h1>편집 외주 모집</h1> 2026-12-21 15:50 예산 협의 마감 2026.12.29 '+body,
    [link+'old']:article.replace('12-21','09-12'),[link+'login']:'로그인 후 열람 '+body,
    [link+'more']:'<article>마케팅 캠페인 완료</article>'+article};
  assert.equal((await scan(p,h)).leads,3);
  assert.equal(board(p,[],now).rows.length,3);
  const rows=load(p.dir,'발주경로').rows;
  assert.equal(rows.find(r=>r.url===boss).deadline,'2026-12-29');
  assert.equal(rows.find(r=>r.url===link+'old').state,'원문 보류');
  assert.equal(rows.find(r=>r.url===link+'login').state,'미확인');
  assert.equal(cleanHints([{url:'https://www.threads.com/@user/post/id',signal:'편집 재외주'}],[]).length,0);
});
test('실제 발송 시각 기준 48시간, 7일, 회신과 유료 테스트 전환 및 중복 방지',t=>{
  const p=setup(t),id=key(url);
  save(path.join(p.dir,day+'.발주관찰.json'),JSON.stringify({day,records:[{url,status:'협업 후보',deadline:'2026-12-28'}]}));
  const run=(days,args=[])=>board(p,args,now+days*DAY);
  const log=(days,stage)=>{
    const f=path.join(p.dir,stage+days+'.pdf');
    save(f,'%PDF-test'+days+stage);
    return run(days,['후속',id,stage,'2026-12-'+(22+days)+'T12:49:00+09:00',f]);
  };
  const sent=log(0,'협업지원');
  assert.deepEqual(sent.summary.follow,[now+2*DAY]);assert.deepEqual(sent.summary.week,[now+7*DAY]);
  assert.equal(run(2).rows[0].step,'48시간 경과');
  assert.equal(log(2,'회신점검').summary.follow.length,0);
  assert.equal(run(7).rows[0].step,'7일 경과');
  assert.equal(log(7,'회신점검').rows[0].step,'점검 완료');
  assert.equal(run(7).summary.funnel.회신,0);
  const positive=log(7,'견적요청');
  assert.equal(positive.rows[0].n,0);assert.equal(positive.summary.week.length,0);
  assert.match(fs.readFileSync(path.join(p.dir,'수주자료',id,'파트너.md'),'utf8'),/첫 유료 1편/);
  assert.equal(log(8,'유료테스트').summary.funnel.유료테스트,1);
  assert.equal(run(8).summary.funnel.계약,0);
});
test('주간 영업 목록에서도 점검 기록이 있으면 그 시점의 알림만 해제한다',()=>{
  const id=key(url),flow={sources:new Map([[id,{id,lane:'국내수주',date:day}]])};
  const events=[{id,stage:'협업지원',at:day,time:new Date(now).toISOString()}];
  const check=(days)=>followSales(flow,events,'2026-12-29',now+days*DAY).rows[0].due;
  assert.equal(check(2),true);
  events.push({id,stage:'회신점검',at:'2026-12-24',receipt:'x',time:new Date(now+2*DAY).toISOString()});
  assert.equal(check(3),false);assert.equal(check(7),true);
});
