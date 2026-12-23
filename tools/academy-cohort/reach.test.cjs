'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('./reach.cjs');
const {dated,undated}=require('../../experiences/academy-cohort/dated.cjs');
dated();
const at='2026-12-17T01:00:00+09:00',now=Date.parse(at)+1,header=['타임스탬프','기록','빼기'];
const base={판:'visit-v1',쪽:'/ai/owners/first/',기록:'들어옴',꼬리표:'ac1-yt','쪽 언어':'한국어 쪽','들어온 곳':'직접',기기:'휴대폰'};
const row=(opt={},t=at,skip='')=>[t,JSON.stringify({...base,...opt}),skip];
test('경로별 방문과 체험 열기는 횟수다. 다른 페이지와 예약 전후, 시험은 제외',()=>{
  const list=[header,row(),row({'다시 연 쪽':'새로 고침'}),row({기록:'누름','누른 것':'체험 열기'}),
    row({기록:'누름','누른 것':'문의 양식'}),row({꼬리표:'qa'}),row({쪽:'/'}),row({},'2026-12-31T00:00:00+09:00'),
    row({},'2026-12-14T00:00:00+09:00'),row({},at,'시험'),row({꼬리표:'ac1-group'}),row({꼬리표:''}),row({꼬리표:'ac1-email'})];
  const v=R.count(list,now);
  assert.deepEqual(v.get('유튜브'),{arrivals:2,opens:1});
  assert.equal(v.get('창업 모임').arrivals,1);
  assert.equal(v.get('그 밖의 경로와 미선택').arrivals,2);
  const summary=[{byChannel:[{name:'유튜브',count:3,confirmed:1},{name:'검색',count:1,confirmed:0}]},{byChannel:[{name:'유튜브',count:1,confirmed:0}]}];
  const text=R.format(summary,v,now);
  assert.match(text,/유튜브 +방문 2회 +체험 열기 1회 +신청 4명 +등록 1명 +신청 후 등록 25.0%/);
  assert.match(text,/그 밖의 경로와 미선택 +방문 2회 +체험 열기 0회 +신청 1명/);
  assert.doesNotMatch(text,/ac1-email/);
});
test('시작 전과 조회 실패를 분리하고 조회된 0건에는 첫 수신 전 표시',async()=>{
  for(const v of [[],[['주소'],row()]]){
    assert.equal(R.count(v,now),null);
  }
  assert.equal(R.count([header],Date.parse('2026-12-14')),null);
  const empty=R.count([header,row({쪽:'/other/'}),row({},'2026-12-17T03:00:00+09:00')],now);
  assert.equal(empty.get('유튜브').arrivals,0);
  assert.match(R.format([],empty,now),/조회 성공.*0건.*첫 수신/);
  const x=await R.report([],now,async()=>{throw Error('개인정보')});
  assert.match(x,/방문 통계 미확인/);assert.doesNotMatch(x,/개인정보|방문 0회/);
});
test('날짜를 비운 동안에는 12월 30일 뒤의 방문도 세고 마감을 적지 않는다',t=>{
  undated(t);
  const late='2027-01-20T01:00:00+09:00',when=Date.parse(late)+1;
  const v=R.count([header,row(),row({},late)],when);
  assert.equal(v.get('유튜브').arrivals,2);
  const text=R.format([],v,when);
  assert.match(text,/방문은 12월 16일 통계 적용 후 사전 신청 페이지를 본 횟수/);assert.doesNotMatch(text,/마감|12월 30일/);
});
