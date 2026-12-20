import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import 반응 from '../tools/오리진반응판정.js';
import 예약 from '../tools/클로드예약/lib/공통.js';
import 판 from '../tools/오리진판.js';
import { 검수집계 } from '../tools/lib/오리진성과.cjs';
import { 비교하기 } from '../tools/lib/성과비교.mjs';
import { 담당표, 보고하기, 글로 } from '../tools/오리진성과보고.mjs';
import { buildFeed, reactionRows } from '../tools/오리진자율공급.mjs';
import { D14_MS, planD14Followup, planSelfOptimize, sanitizeMetrics } from '../tools/오리진자율엔진.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const 표 = 담당표();
test('구현 예약과 판이 같은 줄기로 아카데미를 안내한다', () => {
  assert.match(예약.trackGuideLines({ track: 'shift' })[0], /ACADEMY/);
  assert.doesNotMatch(예약.trackGuideLines({ track: 'enter' })[0], /ACADEMY/);
});
test('현행 행동 목록과 본질의 책임자가 일치하고 이중 경로는 거부한다', () => {
  const 목록 = JSON.parse(fs.readFileSync(new URL('../tools/사이트방문/핵심행동목록.json', import.meta.url)));
  for (const p of Object.keys(목록)) assert.ok(표.has(p), p);
  for (const [p, owner] of [['/korean/idioms/', 'LIFE'], ['/korean/topik-mock/', 'LIFE'], ['/studio/fit/', 'PULSE'], ['/diagnosis/', '오리진'], ['/korean/name/', '오리진'], ['/solio/shortform/', 'PRODUCTS'], ['/shift/motif/', 'LABS'], ['/shift/ai-one-task/', 'ACADEMY']]) assert.equal(표.get(p).담당, owner);
  const 원문 = fs.readFileSync(new URL('../docs/오리진/본질.md', import.meta.url), 'utf8');
  assert.throws(() => 담당표(원문.replace('/studio/fit/', '/diagnosis/')));
  assert.throws(() => 담당표(원문.replace('| LIFE | LIFE |', '| LOST | LIFE |')));
});

const id='261110-LIFE-example',쪽='/korean/idioms/', 날짜='2026-11-20';
const 장=판.장풀기(['# 모의', '', '- 상태: 반영됨','- 부서: LIFE', '- 크기: 작음', '- 차례: 1','- 만든날: 2026-11-10','- 결과:', '- 검수:', '- 유호님:', '','## 만들 것','','- 화면','','## 완료 조건','','검수 행: 고객 화면','','## 재는 값','','- 측정 경로: '+쪽,'- 14일 목표: 방문 20회 이상, 전환율 20% 이상','','## 기록','','- 2026-11-10 09:00 기획: 기획됨','- '+날짜+' 09:00 구현: 반영됨'].join('\n'),id+'.md')
const now= Date.parse('2026-12-06T12:00:00+09:00');
const 받은때 = new Date(now - 3600000).toISOString();
function 표본(linkDays, vis, act, n = 14, spike = false) {
  const 일별=Array.from({length:n},(_,i)=>({쪽,날:new Date(Date.parse(날짜)+86400000*i).toISOString().slice(0,10),방문: Math.floor(vis/n)+(i<vis%n),핵심행동: Math.floor(act/n)+(i<act%n),한도초과:0,첫집계날:날짜,확정:true,집계때:'2026-12-05T15:00:00Z'}));
  const a=반응.카드반응판정(장,{일별,지금ms:now,행동목록:{[쪽]:['idiom_daily_complete']},걸주소:{version:1,links:[{url:'https://synk.im'+쪽,active:linkDays>0,expiresOn:null}]},급증:spike,같은경로장:()=>[id],켜진날수:()=>linkDays});
  return { 날: '2026-12-06', 방문수신: 받은때, 행동수신: 받은때, 급증: spike, 깨진줄: 0, 검수: 검수집계([], now),
    결과: [{ ...a, 측정대상: true, 반영시각ms: 반응.마지막반영(장).e.ms }] };
}
for (const [조건, 판정, 후속] of [
  [[6, 60, 2], '수정', 'D14_FIX'], [[7, 60, 2], '폐기', 'D14_DEPRECATE'], [[0, 60, 2], '수정', 'D14_FIX'],
  [[7, 60, 2, 7], '수동확인필요', null], [[7, 60, 2, 14, true], '수동확인필요', null],
  [[7, 30, 1], '표본부족대기', null], [[7, 60, 12], '확장', 'D14_EXPAND'], [[7, 60, 3], '수정', 'D14_FIX'],
  [[7, 59, 2], '표본부족대기', null], [[7, 60, 2, 10], '폐기', 'D14_DEPRECATE'], [[7, 60, 2, 9], '수동확인필요', null],
]) test('웹과 엔진과 일일 보고가 같은 결론을 낸다 ' + 조건.join('/'), () => {
  const r = 표본(...조건);
  assert.equal(r.결과[0].판정, 판정);
  const reactions = reactionRows(r, 표, now);
  assert.ok(!JSON.stringify(reactions).includes(id));
  const [안] = planD14Followup({ reactions, now });
  assert.equal(안?.action ?? null, 후속);
  const v = 보고하기(r, now);
  assert.equal(v.후속수, 후속 ? 1 : 0);
  assert.equal(v.화면[0].후속키, 안?.key ?? null);
  assert.ok(!글로(v).includes('undefined'));
});

test('같은 배포의 키는 고정이다. 14일 이전, 충돌, 가짜 0, 잘못된 유입 일수, 명시 판정 누락은 통과하지 못한다', () => {
  const [기준] = reactionRows(표본(7, 60, 2), 표, now);
  const 시각 = 기준.deployedAtMs + D14_MS;
  const 계획 = (t, ...덧) => planD14Followup({ now: t, reactions: 덧.map(x => ({ ...기준, ...x })) });
  assert.equal(계획(시각, {})[0].key, 계획(시각 + 86400000, {})[0].key);
  assert.equal(계획(시각 - 1, {}).length, 0);
  assert.equal(계획(시각, {}, { verdict: '확장' }).length, 0);
  for (const d of [{ activeDays: 6 }, { activeDays: '7' }, { measuredDays: 9 }, { measuredDays: 15 }, { visits: 59 },
    { conversions: 3 }, { verdict: undefined }, { verdict: '수동확인필요' }, { deployedAtMs: 0 }, { verdict: '확장' },
    ...[null, '0', 0.9, -1, Infinity, NaN, undefined].map(conversions => ({ conversions }))]) assert.deepEqual(계획(시각, d), []);
});

test('오래된 수신, 깨진 장부, 중복, 인계, 미측정, PC 전용, 한도 초과를 구별한다', () => {
  const r = 표본(7, 60, 2), [원] = r.결과;
  const 보고 = (...덧) => 보고하기({ ...r, 결과: 덧.map(d => ({ ...원, ...d })) }, now);
  for (const d of [{ 급증: true }, { 깨진줄: 1 }, { 행동수신: null }, { 방문수신: '2026-11-01' }, { 행동수신: '2999-01-01' }]) {
    assert.equal(보고하기({ ...r, ...d }, now).후속수, 0);
  }
  for (const d of [{ 활성주소: false }, { 한도초과합: 1 }, { 상태: '닫음' }, { 경과일: 13 }, { 판정: '측정전' }, { 쪽: '/unknown/' }]) assert.equal(보고(d).후속수, 0);
  assert.equal(보고({}, { id: 'old', 판정: '인계됨' }).후속수, 1);
  const 우선 = 보고({}, { id: '다른화면', 쪽: '/unknown/' });
  assert.equal(우선.화면[0].쪽, 쪽);
  assert.ok(우선.화면[0].후속키);
  assert.equal(보고({}, { id: 'old', 상태: '닫음' }).후속수, 1);
  assert.equal(보고({ 상태: '닫음' }).화면.length, 0);
  const 둘 = 보고({}, { id: 'other' });
  assert.deepEqual([둘.화면.length, 둘.후속수, 둘.화면[0].행동], [1, 0, null]);
  const pc = 보고({ 쪽: '/solio/shortform/', 측정대상: false }).화면[0];
  assert.deepEqual([pc.상태, pc.방문, pc.행동], ['PC 전용', null, null]);
  const 전 = 보고({ 판정: '측정전', 측정일수: 0, 방문만: { 방문: 0, 일수: 2 } }).화면[0];
  assert.deepEqual([전.방문, 전.행동], [0, null]);
});

test('검수에서 확인된 결과만 집계한다. 당일 미래 시각과 오래된 결과는 제외한다', () => {
  const 줄 = (검수, 상태 = '반영됨', ms = now, 날 = '2026-12-06') => ({ 이전: '검수중', 상태, 덧말: { 검수 }, ms, 날 });
  const 집계 = 검수집계([{ 머리: { 부서: 'LIFE' }, 기록: [줄('첫 검수 통과'), 줄('고쳐서 통과(3회)'), 줄('통과 못 함', '설계중'), 줄('생략(한도 없음)'), 줄('첫 검수 통과', '반영됨', now + 1), 줄('첫 검수 통과', '반영됨', now - D14_MS, '2026-11-22')] }], now);
  assert.deepEqual(집계.업무별.LIFE, { 검수: 3, 첫통과: 1, 수정통과: 1, 수정횟수: 3, 미통과: 1, 제외: 1 });
  const feed = buildFeed({ repo: root, now });
  assert.deepEqual(feed.reactions, []);
  const metrics = sanitizeMetrics(feed.metrics);
  assert.equal(metrics.dropped.length, 0);
  assert.deepEqual(planSelfOptimize({ metrics: { internal: [{ sample_count: 45, task_signature: 'board_review' }] } }), []);
});

test('가상 카페 20잔의 75,600원 답장. 약속과 비용, 직원 복구와 실제 재사용을 따로 본다', () => {
  const 기존 = { 시도: 4, 실사용: 4, 고객초: 300, 직원초: 60, 수정초: 120, 복구초: 0, 총비용원: 400 };
  const 새방식 = { ...기존, 고객초: 100, 수정초: 60 };
  const 값 = { 종류: '답장', 기존, 새방식, 승리: 2, 가림평가: 4, 금액오류: 0, 미확인약속: 0, 수업참여: 3, '7일확인': 2, '7일사용': 2, '30일확인': 1, '30일반복': 1 };
  assert.equal(비교하기(값).다음, '재현 후보로 검토');
  assert.equal(비교하기(값).새한건.사람초, 55);
  for (const d of [{ 승리: 1 }, { 금액오류: 1 }, { 미확인약속: 1 }, { '30일반복': 0 }, { 새방식: { ...새방식, 복구초: 300 } }, { 새방식: { ...새방식, 실사용: 2 } }]) {
    assert.notEqual(비교하기({ ...값, ...d }).다음, '재현 후보로 검토');
  }
  assert.throws(() => 비교하기({ ...값, 원문: '내부' }));
});

test('이름 한 글자를 새 단어에서 찾는 문제와 다음 연습 선택은 별도다', () => {
  const x = { 종류: '한글', 참여: 4, 새단어정답: 3, 다음선택: 2 };
  assert.deepEqual([비교하기(x).전이율, 비교하기(x).다음선택률], [0.75, 0.5]);
  assert.equal(비교하기({ 종류: '한글', 참여: 0, 새단어정답: 0, 다음선택: 0 }).전이율, null);
  assert.throws(() => 비교하기({ ...x, 다음선택: 5 }));
  const cli = spawnSync(process.execPath, ['tools/오리진성과보고.mjs', '--비교', 'tools/사이트방문/핵심행동목록.json'], { cwd: root, encoding: 'utf8' });
  assert.deepEqual([cli.status, cli.stdout], [2, '']);
  for (const args of [['--json', '--비교', '시험.json'], ['--비교', '시험.json', '--json'], ['--비교'], ['--json', '여분']]) {
    const 실행 = spawnSync(process.execPath, ['tools/오리진성과보고.mjs', ...args], { cwd: root, encoding: 'utf8' });
    assert.deepEqual([실행.status, 실행.stdout], [2, '']);
  }
});

test('같은 날의 TOPIK 안내와 본체는 대표 결과 한 번만 보고하고, 다른 충돌은 유보한다', () => {
  const r = 표본(7, 60, 12);
  const make = suffix => ({ ...r.결과[0], 쪽: '/korean/topik-mock/', id: '261210-ACADEMY-topik-mock-' + suffix });
  for (const pair of [['open', 'doors'], ['doors', 'open']]) {
    const report = 보고하기({ ...r, 결과: pair.map(make) }, now, 표);
    assert.equal(report.화면.length, 1);
    assert.equal(report.화면[0].대표, make('open').id);
    assert.match(글로(report), /시험 본체 한 번만 집계/);
    assert.equal(report.화면[0].행동, 12);
    assert.equal(report.후속수, 0);
  }
  const 변경 = [{ 총핵심행동: 11 }, { 측정대상: false }, { 시작일: '2026-12-03' }, { 창끝: '2026-12-10' }, { 총방문: 20 },
    { 방문만: { 방문: 2 } }];
  for (const other of [make('other'), ...변경.map(data => ({ ...make('doors'), ...data }))]) {
    const report = 보고하기({ ...r, 결과: [make('open'), other] }, now, 표);
    assert.equal(report.화면[0].상태, '측정 겹침');
    assert.equal(report.화면[0].행동, null);
  }
});
