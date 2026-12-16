'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { 일별자료, 새로읽기, 저장 } = require('../tools/사이트방문/솔리오.js');
const { 마감판독, 화면별행동 } = require('../tools/사이트방문/방문셈.js');
const 목록 = require('../tools/사이트방문/핵심행동목록.json');
const 설정 = require('../tools/사이트방문/설정.json');
const 한 = '/shift/solio/', 영 = '/en/shift/';
const 범위 = { version: 1, measured: ['/', 한, 영], excluded: [], retiredMeasured: [] };
const 머리 = ['타임스탬프', '기록', '빼기'];
const 오늘 = '2026-12-14T00:05:00+09:00', 지금 = new Date('2026-12-14T03:00:00+09:00');
const 행사 = (이름, 쪽 = 한, 시각 = 오늘, 추가 = {}) => [시각, JSON.stringify({ 판:'action-v1', 쪽, 행동:'solio_' + 이름, ...추가 })];
const 방문 = [오늘, JSON.stringify({ 판:'visit-v1', 기록:'들어옴', 쪽:한, '쪽 언어':'한국어 쪽', '들어온 곳':'직접', 기기:'휴대폰' })];
const 예 = [머리, 방문, 방문, 행사('view'), 행사('download'), 행사('file'), 행사('consult'), 행사('task'),
  행사('setup'), 행사('company'), 행사('form'), 행사('contact'), 행사('view', 영), 행사('view', 영)];

test('기존 방문 횟수, 순브라우저, 버튼, 설치 파일과 여러 상담 선택을 구분한다', () => {
  const {asOf, pages:[한글, 영어]} = 일별자료(예, 범위, 지금);
  assert.equal(asOf, '2026-12-14 03:00');
  assert.equal(한글.days.length, 7);
  assert.equal(한글.days[0].visits, 2);
  assert.deepEqual(한글.days[0].counts, { view:1, download:1, file:1, consult:1, task:1, setup:1, marketing:0, company:1, form:1, contact:1, cake_try:null, cake_finish:null, cake_consult:null, cake_contact:null });
  assert.equal(영어.days[0].counts.view, 2);
  assert.equal(영어.days[0].counts.contact, 0);
  for (const 쪽 of [한글, 영어]) {
    assert.equal(쪽.days[5].visits, 0, '12월 9일에 공개된 뒤 방문이 없는 날');
    assert.equal(쪽.days[6].visits, null, '현재 페이지를 공개하기 전');
  }
  const 칸 = 마감판독(예, 설정.방문기록, 범위.measured, +지금);
  const [국문] = 화면별행동(칸, 범위, [], 지금, new Map(), {});
  assert.equal(국문.날마다.at(-1).핵심행동, 1);
  assert.equal(국문.날마다.at(-1).전환율, null);
  assert.deepEqual(목록[한], [...목록[영], 'solio_cake_try', 'solio_cake_finish', 'solio_cake_consult', 'solio_cake_contact']);
});

test('측정 전과 0, 한국 자정과 수집 마감, 제외 표시, 초과, 잘못된 필드', () => {
  const 어제 = '2026-12-13T14:59:59Z';
  const 자료 = 일별자료([머리, 방문, 행사('view', 한, 어제), 행사('view', 한, '2026-12-13T15:00:00Z'),
    행사('view', 한, 지금.toISOString()), 행사('view', 한, 오늘, { id:'do-not-store' }),
    행사('view', 한+'?x=1'), [...행사('file'), '테스트'], 행사('made_up'), 행사('contact', '/'),
    ...Array.from({length:31}, () => 행사('download'))], 범위, 지금);
  const [a,b,c] = 자료.pages[0].days;
  assert.equal(a.counts.view, 1);
  assert.equal(a.counts.file, 0);
  assert.equal(a.counts.download, 30);
  assert.equal(a.limited, true);
  assert.equal(b.counts.view, 1);
  assert.ok(b.first && !a.first);
  assert.equal(c.counts, null);
  assert.equal(자료.pages[1].days[0].counts, null);
  assert(!JSON.stringify(자료).includes('do-not-store'));
});

test('구판 요약의 방문 승인과 실제 재승인 경계를 구별한다', () => {
  const 받은때 = '2026-12-14T02:00:00+09:00';
  const 앞 = { 행동수집범위:{받은때, measured:[], retired:[], 하한:{}}, 범위 };
  assert.equal(일별자료(예, 범위, 지금, 앞).pages[0].days[0].counts.view, 1);
  앞.범위 = { measured: [영] };
  const [재개, 어제] = 일별자료([...예, ['2026-12-13T14:59:59Z', 방문[1]]], 범위, 지금, 앞).pages[0].days;
  assert.equal(재개.counts, null);
  assert.equal(재개.visits, 2);
  assert.equal(어제.visits, 1);
  assert.equal(일별자료(예, 범위, 지금, 앞).pages[1].days[0].counts.view, 2);
});

test('방문 시트를 읽기 전에 공개 범위를 확인한다. 조회 실패는 0으로 표시하지 않는다', async () => {
  let 읽음 = 0;
  const 읽기 = async () => { 읽음++; return 예; };
  const fetch기 = async () => ({ ok:true, json:async()=>범위 });
  const 입력 = { 지금, 이전:null, 읽기, fetch기 };
  await assert.rejects(새로읽기({...입력, fetch기:async()=>({ok:false})}), /방문 통계 적용 목록/);
  assert.equal(읽음, 0);
  await assert.rejects(새로읽기({...입력, 읽기:async()=>[]}));
  assert.deepEqual(await 새로읽기(입력), 일별자료(예, 범위, 지금));
  assert.equal(읽음, 1);
});

test('PC 보고서에는 합계와 글꼴만 포함하고 방문 원문이나 접속 정보는 넣지 않는다', t => {
  const 위치 = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-day-'));
  t.after(() => fs.rmSync(위치, {recursive:true,force:true}));
  const 자료 = 일별자료([...예, 행사('view', 영, 오늘, {name:'raw-do-not-store'})], 범위, 지금);
  const 결과 = 저장(자료, 위치);
  const html = fs.readFileSync(결과,'utf8');
  assert.match(html, /data:font\/woff2/);
  assert.ok(html.includes(JSON.stringify(자료)));
  assert.doesNotMatch(html,/raw-do-not-store|__SOLIO_DATA__|formResponse|private_key|<script[^>]*\bsrc=|<iframe/i);
  assert.deepEqual(fs.readdirSync(위치), [path.basename(결과)]);
});

test('공방 체험과 간편 상담 진입 및 메일이나 웹 양식 열기는 각자 집계한다', () => {
  const when='2026-12-17T12:00:00+09:00';
  const values=[머리, 행사('view', 한, when), 행사('cake_try', 한, when),
    행사('cake_consult', 한, when), 행사('cake_consult', 한, when),
    행사('cake_finish', 한, when), 행사('cake_finish', 영, when),
    행사('cake_finish', 한, when, {금액:27186}), 행사('cake_finish', 한, when, {선택:'askC'}),
    행사('cake_contact', 한, when), 행사('cake_contact', 한, when, {금액:20000}),
    행사('cake_try', 영, when), 행사('view', 영, when)];
  const [ko,en]=일별자료(values,범위,new Date('2026-12-17T13:15:00+09:00')).pages;
  const counts=ko.days[0].counts;
  assert.equal(counts.view,1);
  assert.equal(counts.cake_try,1);
  assert.equal(counts.cake_finish,1);
  assert.equal(en.days[0].counts.cake_finish,undefined);
  assert(!JSON.stringify(ko).includes('27186'));
  assert(!JSON.stringify(ko).includes('askC'));
  assert.equal(counts.cake_consult,2);
  assert.equal(counts.cake_contact,1);
  assert.equal(counts.contact,0,'공방 경로는 기존 공고 등 업무 상담 횟수와 구분');
  assert.equal(ko.days[0].visits,0);
  assert.equal(en.days[0].counts.cake_try,undefined);
  assert(!JSON.stringify(ko).includes('20000'));
});

test('체험 완료 공개 전날은 미측정, 공개 이후 미완료는 0회로 구분한다',()=>{
  const values=[머리, ...['15','16','17'].map(day=>행사('view',한,'2026-12-'+day+'T02:00:00+09:00'))];
  const days=일별자료(values,범위,new Date('2026-12-17T13:15:00+09:00')).pages[0].days;
  assert.deepEqual(days.slice(0,3).map(d=>[d.counts.cake_try,d.counts.cake_finish]),[[0,0],[0,0],[0,null]]);
});
