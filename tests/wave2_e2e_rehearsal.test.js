'use strict';
// SYNK 2.0 Wave 2A 끝에서 끝까지 예행연습(2026-12-07). 임시 폴더에서만 쓰고 바깥 웹을 열지 않는다. 주소와 사례는 지어낸 값이다.
//  1. 부서정의.동결판정: 장기 하드웨어는 frozen_drop, 휴대폰 · PC 음성 대화 소프트웨어는 통과
//  2. 수집 서버 연계(오리진연계.mjs): 동결 카드를 막고(frozenDropped), MARKETING · ACADEMY · SHIFT 카드를 v3 스냅샷으로 낸다
//  3. PC 받기(v1 · v2 · v3) → 오리진수집연계 동기화 → 오리진RSI 사전채점
//  4. 공유 원자 선점(오리진선점.cjs): 두 프로세스 · 두 워크트리가 같은 장을 함께 집지 못하고, --줄기 shift · enter가 겹치지 않고, ALL 25% 상한이 선다
//  5. 새 키 장(MARKETING · SHIFT)이 새로 → 기획됨 → 만드는중(원자 선점) → 검수중 → 반영됨 --미리까지 간다
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 뿌리 = path.resolve(__dirname, '..');
const 부서정의 = require('../tools/lib/부서정의.cjs');
const 스냅샷 = require('../tools/lib/오리진스냅샷.cjs');
const 선점 = require('../tools/lib/오리진선점.cjs');
const 연계 = require('../tools/오리진수집연계.js');
const RSI = require('../tools/lib/오리진RSI.js');
const { 오리진검사 } = require('../tools/수집서버/받기.cjs');
const 판도구 = path.join(뿌리, 'tools', '오리진판.js');
const 선점모듈 = path.join(뿌리, 'tools', 'lib', '오리진선점.cjs');
const 한국시각 = (s) => Date.parse(`${s}+09:00`);

function 임시(t, 이름 = 'synk-wave2-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 이름));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/* ── 1. 동결 판정 ──────────────────────────────────────────── */

test('동결판정: 장기 하드웨어는 frozen_drop으로 막고, 휴대폰 · PC 음성 대화 소프트웨어는 막지 않는다', () => {
  for (const 글 of ['거실에 두는 AI 집사 기기 시제품', 'AI 작업 책상과 높이가 바뀌는 AI 의자', 'AI 가구 라인업', '탁상 AI 로봇이 아이와 대화한다', '스마트 책상 크라우드펀딩', 'desk robot for kids', '하드웨어 제작 일정']) {
    const r = 부서정의.동결판정(글);
    assert.equal(r.동결, true, 글);
    assert.equal(r.범주, 'long_term_hardware', 글);
    assert.ok(r.근거 && 글.normalize('NFKC').includes(r.근거.split(' ')[0]), 글);
  }
  for (const 글 of ['휴대폰 음성 대화 소프트웨어로 일정을 잡는다', 'PC voice chat software', '음성 입력과 STT · TTS로 답하는 앱', 'SYNK 모티프 음성 창', '모티프 음성으로 말하는 AI 집사 같은 앱',
    '탁상 AI 기기 대신 휴대폰 음성 대화 앱으로 같은 경험을 준다', 'voice interface for desktop', '', null]) {
    assert.deepEqual(부서정의.동결판정(글), { 동결: false, frozen: false, 범주: null, 근거: null }, String(글));
  }
});

test('부서 정본: 6영문 키 · 내부키 ALL · 줄기 · 정규화 · 동적 정규식', () => {
  assert.deepEqual([...부서정의.부서들], ['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT']);
  assert.deepEqual([...부서정의.판부서목록], [...부서정의.부서들, 'ALL']);
  assert.deepEqual([...부서정의.옛부서들], ['LAB', 'SHIFT', 'PULSE', 'PATH']);
  assert.deepEqual([...부서정의.줄기목록.shift, ...부서정의.줄기목록.enter].sort(), [...부서정의.판부서목록].sort(), '두 줄기가 판의 모든 부서를 겹치지 않게 나눈다');
  assert.equal(부서정의.줄기목록.shift.filter((d) => 부서정의.줄기목록.enter.includes(d)).length, 0);
  assert.deepEqual(['전체', ' marketing ', 'All', 'LAB', '', null].map(부서정의.부서정규화), ['ALL', 'MARKETING', 'ALL', null, null, null]);
  assert.deepEqual(['LAB', 'PATH', 'SHIFT', 'PULSE', 'ACADEMY'].map(부서정의.옛부서정규화), ['ACADEMY', 'LIFE', 'SHIFT', null, 'ACADEMY']);
  assert.equal(부서정의.한글이름.MARKETING, '마케팅');
  const 식 = 부서정의.부서아이디정규식();
  for (const d of 부서정의.판부서목록) assert.ok(식.test(d), d);
  assert.equal(new RegExp(`^${식.source}$`).test('LAB'), false);
  assert.equal(new RegExp(`^${부서정의.부서아이디정규식({ 옛키: true }).source}$`).test('전체'), true);
});

/* ── 2 · 3. 수집 서버 → PC → 수집함 → 사전채점 ────────────────── */

const 사실 = (name, value, check = null, 덧 = {}) => ({ name, value, sourceUrl: 'https://proof.synk-qa.kr/p', quote: '원문 인용은 서버 밖으로 나가지 않는다 exactly this sentence', check, ...덧 });
const 카드 = (n, 덧 = {}) => {
  const url = `https://product${n}.synk-qa.kr/app`;
  const 카드사실 = (name, value, check = null) => 사실(name, value, check, { sourceUrl: url, checkedUrl: check === '확인됨' ? url : null });
  return {
    id: `benchmark:${String(n).padStart(24, '0')}`, section: 'benchmark', title: `제품 ${n}`, url, officialUrl: null, organizer: '가상회사', round: null,
    summary: '요약', whyUs: '작게 시험한다',
    facts: [카드사실('핵심 흐름', '열기 → 고르기 → 받기'), 카드사실('첫 가치 체감', '1분 안 첫 결과', '확인됨'), 카드사실('전환·재방문 장치', '다음 날 알림', '확인됨'), 카드사실('한계·주의', '강제 로그인 없음'), 카드사실('검증 수치', '전환율 12%', '확인됨')],
    firstSeenAt: '2026-12-06T01:00:00.000Z', lastSeenAt: '2026-12-07T01:00:00.000Z', screen: { status: 'pass', reason: '[우선:상] 좋다' }, decision: null, ...덧,
  };
};
const 부서카드 = (n, 부서, 제목, 덧 = {}) => 카드(n, { title: 제목, facts: [사실('대상 부서', 부서), ...카드(n).facts], ...덧 });

test('E2E: 서버가 동결 카드를 막고 v3로 내보낸 스냅샷을 PC가 받아(v1 · v2 · v3 리드) 수집함에 잇고 사전채점까지 간다', async (t) => {
  const dir = 임시(t);
  const 서버 = path.join(dir, 'server'), 원천 = path.join(dir, '원천'), 수집함 = path.join(dir, 'repo', 'docs', '오리진', '수집함'), 판폴더 = path.join(dir, 'repo', 'docs', '오리진', '판');
  for (const d of [서버, 원천, 수집함, 판폴더]) fs.mkdirSync(d, { recursive: true });
  const 연계서버 = await import(pathToFileURL(path.join(뿌리, 'tools', '수집서버', 'lib', '오리진연계.mjs')).href);
  const 지금 = 한국시각('2026-12-08T12:00:00');
  const cards = Object.fromEntries([
    부서카드(1, 'MARKETING', 'GEO와 프로그래매틱 SEO로 AI 검색 노출을 늘린 1인 SaaS'),
    카드(2, { title: '리드 마그넷 뒤 이메일 온보딩 자동화 퍼널', summary: '무료 진단서로 들어온 사람에게 후속 제안을 보낸다' }),
    카드(3, { title: '직장인 AI 실무 교육 워크숍', summary: '현업 보고서 자동화 심화 과정' }),
    부서카드(4, 'SHIFT', 'SYNK 모티프 같은 PC 음성 대화 소프트웨어', { summary: '휴대폰과 PC에서 STT · TTS로 말을 주고받는다' }),
    카드(5, { title: '거실용 AI 집사 기기', summary: '탁상 AI 로봇이 집안일을 돕는다' }),
    부서카드(6, 'SHIFT', 'AI 작업 책상과 AI 의자 세트', { decision: { status: '써 볼 것', note: '유호님만 보는 메모', decidedAt: '2026-12-07T00:00:00.000Z' } }),
    카드(7, { title: 'AI 집사 기기 두 번째', decision: { status: '안 씀', note: '메모', decidedAt: '2026-12-07T00:00:00.000Z' } }),
  ].map((c) => [c.id, c]));

  // 서버: 동결 차단 → v3 스냅샷
  const 낸 = 연계서버.오리진벤치마크내보내기(서버, cards, 지금);
  assert.equal(낸.내보냄, true);
  assert.equal(낸.counts.frozenDropped, 2, 'AI 집사 기기와 「써 볼 것」인 AI 작업 책상 · 의자도 동결이 앞선다');
  assert.equal(낸.counts.suppressed, 1, '「안 씀」인 하드웨어 카드는 suppressed에 남는다');
  const 몸 = fs.readFileSync(path.join(서버, 'exports', 낸.relJson));
  const v = JSON.parse(몸.toString('utf8'));
  assert.equal(v.schema, 'synk-origin-benchmark/v3');
  assert.deepEqual(v.items.map((x) => [Number(x.id.slice(-2)), x.dept]).sort((a, b) => a[0] - b[0]), [[1, 'MARKETING'], [2, 'MARKETING'], [3, 'ACADEMY'], [4, 'SHIFT']]);
  assert.doesNotMatch(몸.toString('utf8') + fs.readFileSync(path.join(서버, 'exports', 낸.relMd), 'utf8'), /유호님만 보는 메모|exactly this sentence|"quote"|"note"/);
  assert.match(fs.readFileSync(path.join(서버, 'exports', 낸.relMd), 'utf8'), /동결 차단 2/);

  // PC 받기: 받기.cjs와 같은 검사기(v3), 그리고 같은 항목을 2칸 분해표로 적은 v2 · 옛 4키 v1도 받는다(v1 · v2 · v3 리드)
  const [, 순번, 해시12] = /오리진-(\d{6})-([0-9a-f]{12})\.json$/.exec(낸.relJson);
  assert.equal(오리진검사(몸, 해시12, 순번), null, 'v3 스냅샷을 받는다');
  const 옛분해표 = (t) => ({ 대상부서: t.대상부서, ...Object.fromEntries(스냅샷.분해칸.map((k) => [k, t[k].map(({ 값, 확인 }) => ({ 값, 확인 }))])) });
  const v2항목 = v.items.map((x) => ({ ...x, teardown: 옛분해표(x.teardown) }));
  const v2 = { ...v, schema: 스냅샷.v2스냅샷꼴, items: v2항목, contentHash: 스냅샷.내용해시({ items: v2항목, suppressed: v.suppressed, failed: v.failed, schema: 스냅샷.v2스냅샷꼴, counts: v.counts }) };
  assert.equal(오리진검사(Buffer.from(JSON.stringify(v2)), v2.contentHash.slice(0, 12), String(v2.seq)), null, 'PC에서 v2 스냅샷을 받는다');
  const 옛항목 = v2항목.filter((x) => x.dept !== 'MARKETING').map((x) => ({ ...x, dept: x.dept === 'ACADEMY' ? 'LAB' : x.dept, depts: x.depts.map((d) => (d === 'ACADEMY' ? 'LAB' : d)) }));
  const { frozenDropped, ...옛셈 } = v.counts;
  const v1 = { ...v, schema: 스냅샷.구스냅샷꼴, items: 옛항목, counts: { ...옛셈, items: 옛항목.length }, contentHash: 스냅샷.내용해시({ items: 옛항목, suppressed: v.suppressed, failed: v.failed, schema: 스냅샷.구스냅샷꼴 }) };
  assert.equal(frozenDropped, 2);
  assert.equal(오리진검사(Buffer.from(JSON.stringify(v1)), v1.contentHash.slice(0, 12), String(v1.seq)), null, 'PC에서 v1 스냅샷을 받는다');
  assert.equal(스냅샷.오리진스냅샷검사(Buffer.from(JSON.stringify({ ...v1, schema: 'synk-origin-benchmark/v4' }))).까닭, 'SCHEMA');
  fs.mkdirSync(path.join(원천, '2026-12-08'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-12-08', path.basename(낸.relJson)), 몸);

  // 동기화 → 6키 수집함
  const r = await 연계.동기화({ 원천, 수집함, 판: 판폴더, 지금, 실행: true });
  assert.deepEqual(r.유입.map((x) => x.부서).sort(), ['ACADEMY', 'MARKETING', 'MARKETING', 'SHIFT']);
  const 줄들 = (d) => (fs.existsSync(path.join(수집함, `${d}.jsonl`)) ? fs.readFileSync(path.join(수집함, `${d}.jsonl`), 'utf8').trim().split('\n').map(JSON.parse) : []);
  assert.deepEqual([줄들('MARKETING').length, 줄들('ACADEMY').length, 줄들('SHIFT').length], [2, 1, 1]);
  assert.ok(줄들('MARKETING').every((o) => o.부서 === 'MARKETING' && !/메모|exactly this/.test(JSON.stringify(o))));
  for (const k of ['LAB', 'PATH', 'PULSE']) assert.equal(fs.existsSync(path.join(수집함, `${k}.jsonl`)), false, k);

  // 사전채점: 6키 후보로 줄 세운다(자산은 실제 6장 시트를 읽기만 한다)
  const 채점 = RSI.후보사전채점({ 원천, 수집함, 판: 판폴더, 자산: path.join(뿌리, 'docs', '오리진', '자산') });
  assert.equal(채점.불량스냅샷, 0);
  const 후보부서 = [...채점.구현가능, ...채점.조사필요].map((x) => x.부서);
  assert.deepEqual([...new Set(후보부서)].sort(), ['ACADEMY', 'MARKETING', 'SHIFT']);
  assert.ok(후보부서.every((d) => 부서정의.부서들.includes(d)));
  const CLI = spawnSync(process.execPath, [path.join(뿌리, 'tools', '오리진RSI.js'), '사전채점', '--원천', 원천, '--수집함', 수집함, '--판', 판폴더, '--json'], { encoding: 'utf8' });
  assert.equal(CLI.status, 0, CLI.stderr);
  assert.equal(JSON.parse(CLI.stdout).전체.구현가능 + JSON.parse(CLI.stdout).전체.조사필요, 후보부서.length);
});

/* ── 4 · 5. 판: 줄기 · 선점 · ALL 상한 · 끝까지 ────────────────── */

function 판환경(t, 지금) {
  const dir = 임시(t);
  const 원장 = path.join(dir, '선점.sqlite');
  const 판 = (이름 = '판') => { const p = path.join(dir, 이름); fs.mkdirSync(p, { recursive: true }); return p; };
  const env = (폴더) => ({ ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금), SYNK_ORIGIN_BOARD_DIR: 폴더, SYNK_ORIGIN_LEASE_DB: 원장, SYNK_ORIGIN_BOARD_GIT: path.join(dir, '없는-저장소') });
  const 실행 = (폴더, ...a) => spawnSync(process.execPath, [판도구, ...a], { encoding: 'utf8', env: env(폴더) });
  const 따로 = (폴더, ...a) => new Promise((풀림) => {
    const c = spawn(process.execPath, [판도구, ...a], { env: env(폴더) });
    let out = '', err = '';
    c.stdout.on('data', (b) => { out += b; });
    c.stderr.on('data', (b) => { err += b; });
    c.on('close', (status) => 풀림({ status, stdout: out, stderr: err }));
  });
  return { dir, 원장, 판, 실행, 따로 };
}

/** 점검과 RSI 관문을 지나는 장 본문. 근거는 등록 도메인이 다른 출처 둘(30일 안 확인)과 격차 줄이다. */
function 본문({ 부서, 검수행 = '콘텐츠', 확인일 = '2026-12-07' }) {
  const 격차 = 부서 === 'ALL' ? [] : [`- 격차: ${부서} 약점 ③ 사례는 들어온 사람에게 다음 걸음을 바로 이어 주는데 우리는 그 자리가 비었다`];
  return [
    '## 한 문장', '', '들어온 사람이 다음 걸음을 바로 받는다.', '',
    '## 근거', '',
    `- https://www.casebook-alpha.com/funnel 리드 마그넷 뒤 이메일 온보딩으로 유료 전환 12% (${확인일} 확인)`,
    `- https://growth-beta.org/report AI 검색 노출 유입 30% 증가 (${확인일} 확인)`,
    ...(부서 === 'ALL' ? ['- tools/오리진판.js 다음이 쓰는 자리, 커밋 a1b2c3d4e5 뒤 측정 3건'] : []),
    ...격차, '',
    '## 참고할 최고 사례', '', '- https://www.casebook-alpha.com/funnel 첫 메일에 결과 요약을 붙인다', '',
    '## 만들 것', '', '- 후속 안내 세 통 원고', '',
    '## 하지 않을 것', '', '- 유료 광고 집행', '',
    '## 완료 조건', '', '- [ ] 후속 안내 세 통', '- [ ] 열람 기록 남김', '- [ ] 예행연습 시험 통과', '', `검수 행: ${검수행}.`, '',
    '## 재는 값', '', '- 14일 목표: 열람률 30% 이상', '',
  ];
}
/** 판 파일 하나를 바로 쓴다(새로를 거치지 않는 배경 장). */
function 장쓰기(폴더, id, { 상태 = '기획됨', 차례 = 5, 기록 = null, 날 = `20${id.slice(0, 2)}-${id.slice(2, 4)}-${id.slice(4, 6)}`, 검수행 } = {}) {
  const 부서 = id.split('-')[1];
  const 줄 = [`# ${id}`, '', `- 상태: ${상태}`, `- 부서: ${부서}`, '- 크기: 작음', `- 차례: ${차례}`, `- 만든날: ${날}`, '- 결과:', '- 검수:', '- 유호님:', '',
    ...본문({ 부서, 검수행 }), '## 기록', '', ...(기록 || [`- ${날} 09:00 기획: ${상태} — 새로 만듦`]), ''];
  fs.writeFileSync(path.join(폴더, `${id}.md`), 줄.join('\n'));
}

test('E2E 선점: 같은 장을 두 프로세스가 동시에 집으면 하나만 되고, 두 워크트리의 「상태 … 만드는중」도 하나만 된다', async (t) => {
  const 지금 = 한국시각('2026-12-08T12:00:00');
  const p = 판환경(t, 지금);
  // ① 라이브러리: 같은 시각에 깨어나는 두 프로세스
  const 출발 = Date.now() + 400;
  const 자식 = (owner) => new Promise((풀림) => {
    const 글 = `const L=require(${JSON.stringify(선점모듈)});while(Date.now()<${출발}){}process.stdout.write(JSON.stringify(L.선점하기({dbPath:${JSON.stringify(p.원장)},cardId:'261208-SHIFT-race',owner:${JSON.stringify(owner)},track:'shift',nowMs:${지금}})));`;
    const c = spawn(process.execPath, ['-e', 글]);
    let out = '';
    c.stdout.on('data', (b) => { out += b; });
    c.on('close', () => 풀림(JSON.parse(out)));
  });
  const 둘 = await Promise.all([자식('워크트리 A'), 자식('워크트리 B')]);
  assert.deepEqual(둘.map((x) => x.ok).sort(), [false, true]);
  const 이긴 = 둘.find((x) => x.ok), 진 = 둘.find((x) => !x.ok);
  assert.equal(진.holder.owner, 이긴.owner);
  assert.equal(이긴.lease_version, 1);
  // 만료 전에는 남이 못 집고, 만료되면 lease_version + 1로 승계한다
  assert.equal(선점.선점하기({ dbPath: p.원장, cardId: '261208-SHIFT-race', owner: 진.holder.owner === '워크트리 A' ? '워크트리 B' : '워크트리 A', nowMs: 지금 + 60000 }).ok, false);
  const 승계 = 선점.선점하기({ dbPath: p.원장, cardId: '261208-SHIFT-race', owner: '세 번째 회차', nowMs: 지금 + 선점.기본만료ms + 1 });
  assert.deepEqual([승계.ok, 승계.lease_version, 승계.승계], [true, 2, true]);
  assert.equal(선점.체크포인트({ dbPath: p.원장, cardId: '261208-SHIFT-race', owner: '세 번째 회차', checkpoint: '절반', nowMs: 지금 + 선점.기본만료ms + 2 }).ok, true);
  assert.equal(선점.체크포인트({ dbPath: p.원장, cardId: '261208-SHIFT-race', owner: '남', checkpoint: 'x', nowMs: 지금 }).ok, false);
  assert.equal(선점.선점목록({ dbPath: p.원장, nowMs: 지금 + 선점.기본만료ms + 3 })[0].checkpoint, '절반');
  const 늦게 = 지금 + 선점.기본만료ms + 4;
  const 남풀기 = 선점.해제하기({ dbPath: p.원장, cardId: '261208-SHIFT-race', owner: '남', nowMs: 늦게 });
  assert.deepEqual([남풀기.지움, 남풀기.released, 남풀기.reason, 남풀기.holder.owner], [false, false, 'OWNER_MISMATCH', '세 번째 회차'], '남의 선점은 owner로 풀지 못한다');
  assert.equal(선점.해제하기({ dbPath: p.원장, cardId: '261208-SHIFT-race', nowMs: 늦게 }).reason, 'OWNER_MISMATCH', '주인을 밝히지 않으면 살아 있는 선점을 풀지 않는다');
  assert.equal(선점.해제하기({ dbPath: p.원장, cardId: '261208-SHIFT-race', leaseId: 'not-the-lease', nowMs: 늦게 }).released, false);
  assert.equal(선점.해제하기({ dbPath: p.원장, cardId: '261208-SHIFT-race', leaseId: 승계.lease_id, nowMs: 늦게 }).지움, true, 'lease_id가 맞으면 푼다');

  // ② 판 명령: 같은 장을 가진 두 워크트리(판 폴더 둘)가 같은 원장으로 동시에 집는다
  const A = p.판('wtA'), B = p.판('wtB');
  for (const 폴더 of [A, B]) 장쓰기(폴더, '261203-SHIFT-race', { 검수행: '내부 도구' });
  const [a, b] = await Promise.all([p.따로(A, '상태', '261203-SHIFT-race', '만드는중', '--누가', '구현 A'), p.따로(B, '상태', '261203-SHIFT-race', '만드는중', '--누가', '구현 B')]);
  assert.deepEqual([a.status, b.status].sort(), [0, 2], `${a.stderr}\n${b.stderr}`);
  const 진판 = a.status === 2 ? a : b;
  assert.match(진판.stderr, /다른 회차가 이 장을 공유 선점으로 쥐고 있다\(구현 [AB], 선점 1판, /);
  const 진폴더 = a.status === 2 ? A : B;
  assert.match(fs.readFileSync(path.join(진폴더, '261203-SHIFT-race.md'), 'utf8'), /- 상태: 기획됨/, '거절된 쪽은 장을 쓰지 않는다');
  // 진 쪽 워크트리의 다음은 그 장을 후보에서 빼고, 쥔 회차가 --누가로 물으면 남긴다
  const 다음진 = JSON.parse(p.실행(진폴더, '다음', '--json').stdout);
  assert.deepEqual([다음진.장.length, 다음진.선점중.map((x) => x.id)], [0, ['261203-SHIFT-race']]);
  const 주인 = a.status === 0 ? '구현 A' : '구현 B';
  assert.deepEqual(JSON.parse(p.실행(진폴더, '다음', '--누가', 주인, '--json').stdout).장.map((x) => x.id), ['261203-SHIFT-race']);
  // 이긴 쪽이 놓으면 선점이 풀리고 진 쪽이 집을 수 있다
  const 이긴폴더 = 진폴더 === A ? B : A;
  assert.equal(p.실행(이긴폴더, '적기', '261203-SHIFT-race', '--놓음', '--글', '못 끝냄', '--누가', 주인).status, 0);
  assert.deepEqual(선점.선점목록({ dbPath: p.원장, nowMs: 지금 }), []);
  const 다시 = p.실행(진폴더, '상태', '261203-SHIFT-race', '만드는중', '--누가', '구현 C');
  assert.equal(다시.status, 0, 다시.stderr);
  assert.equal(선점.선점목록({ dbPath: p.원장, nowMs: 지금 })[0].owner, '구현 C');
});

test('E2E 줄기 · 상한: --줄기 shift는 SHIFT · ALL만, enter는 엔터 다섯 부서만 집어 서로 겹치지 않고, ALL 25% 상한이 부서 장을 앞세운다', (t) => {
  const 지금 = 한국시각('2026-12-10T12:00:00');
  const p = 판환경(t, 지금);
  const 폴더 = p.판();
  // 기획됨: 줄기마다 둘 이상. RSI 시행날(12-04) 앞 장이라 근거 관문 없이 점검만 본다.
  const 기획 = ['261203-ALL-tool-a', '261203-SHIFT-solio-a', '261203-MARKETING-geo-a', '261203-ACADEMY-ai-a', '261203-ARTIST-idol-a', '261203-CONTENTS-drama-a', '261203-LIFE-trip-a', '261203-ALL-tool-b'];
  기획.forEach((id, i) => 장쓰기(폴더, id, { 차례: id === '261203-ALL-tool-b' ? 1 : i + 2 }));
  // 개편(12-07) 뒤 반영된 ALL 장 둘과 그 앞의 오래된 부서 장 하나
  for (const id of ['261203-ALL-done-1', '261203-ALL-done-2']) 장쓰기(폴더, id, { 상태: '반영됨', 기록: ['- 2026-12-03 09:00 기획: 기획됨', '- 2026-12-08 09:00 구현: 만드는중', '- 2026-12-09 09:00 검수: 반영됨'] });
  장쓰기(폴더, '261203-LIFE-old', { 상태: '반영됨', 기록: ['- 2026-12-03 09:00 기획: 기획됨', '- 2026-12-05 09:00 구현: 만드는중', '- 2026-12-06 09:00 검수: 반영됨'] });
  assert.equal(p.실행(폴더, '점검').status, 0, p.실행(폴더, '점검').stdout);

  const 다음 = (...a) => { const r = p.실행(폴더, '다음', '--수', '20', '--json', ...a); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const 시프트 = 다음('--줄기', 'shift'), 엔터 = 다음('--줄기', 'enter'), 전부 = 다음();
  const ids = (r) => r.장.map((x) => x.id);
  assert.ok(시프트.장.every((x) => 부서정의.줄기목록.shift.includes(x.부서)), ids(시프트).join());
  assert.ok(시프트.장.some((x) => x.부서 === 'ACADEMY'), 'ACADEMY(AI 교육)는 2026-12-12부터 SHIFT 줄기다');
  assert.ok(엔터.장.every((x) => 부서정의.줄기목록.enter.includes(x.부서)), ids(엔터).join());
  assert.deepEqual(ids(시프트).filter((id) => ids(엔터).includes(id)), [], '두 줄기가 겹치지 않는다');
  assert.deepEqual([...ids(시프트), ...ids(엔터)].sort(), [...ids(전부)].sort());
  assert.deepEqual([시프트.줄기, 엔터.줄기, 전부.줄기], ['shift', 'enter', null]);
  assert.equal(p.실행(폴더, '다음', '--줄기', 'lab').status, 2);
  // ALL 25% 상한: 개편 뒤 ALL 2 / 2 → 하나 더 집으면 넘는다. 차례 1인 ALL 하나만 맨 앞에 두고 나머지 ALL은 부서 장 뒤로 간다
  assert.equal(전부.배분.allQuotaExceeded, true);
  assert.deepEqual([전부.배분.최근ALL수, 전부.배분.최근총수], [2, 2], '개편일 앞의 LIFE 반영은 세지 않는다');
  assert.equal(전부.장[0].id, '261203-ALL-tool-b');
  assert.equal(전부.장.at(-1).id, '261203-ALL-tool-a');
  assert.ok(전부.장.slice(1, -1).every((x) => x.부서 !== 'ALL'));
  const 강제 = 다음('--강제상한');
  assert.deepEqual([ids(강제).filter((id) => id.includes('-ALL-')), 강제.배분.뺀ALL], [['261203-ALL-tool-b'], ['261203-ALL-tool-a']]);
  // 살아 있는 선점도 표본에 든다: 다른 워크트리가 SHIFT 장을 쥐면 그 장은 빠지고 총수가 는다
  선점.선점하기({ dbPath: p.원장, cardId: '261203-SHIFT-solio-a', owner: '다른 워크트리', nowMs: 지금 });
  const 선점뒤 = 다음('--줄기', 'shift');
  assert.ok(!ids(선점뒤).includes('261203-SHIFT-solio-a'));
  assert.deepEqual([선점뒤.선점중.map((x) => x.id), 선점뒤.배분.최근총수], [['261203-SHIFT-solio-a'], 3]);
  // 「전체」는 ALL로 받는다
  const 보기 = JSON.parse(p.실행(폴더, '보기', '--부서', '전체', '--json').stdout);
  assert.ok(보기.장.length >= 2 && 보기.장.every((x) => x.부서 === 'ALL'));
});

test('E2E 끝까지: MARKETING · SHIFT 장이 새로 → 기획됨 → 만드는중(원자 선점) → 검수중 → 반영됨 --미리를 지나고, 반영되면 선점이 풀린다', (t) => {
  const 지금 = 한국시각('2026-12-08T12:00:00');
  const p = 판환경(t, 지금);
  const 폴더 = p.판();
  const 된다 = (r, 말) => { assert.equal(r.status, 0, `${말}\n${r.stdout}\n${r.stderr}`); return r; };
  for (const [부서, slug, 검수행, 검수값, 검수자] of [['MARKETING', 'geo-funnel', '콘텐츠', '첫 검수 통과', 'GPT 6.2'], ['SHIFT', 'motif-voice', '내부 도구', '검수 없음(내부 도구)', null]]) {
    const id = `261208-${부서}-${slug}`;
    된다(p.실행(폴더, '새로', 부서.toLowerCase(), slug, '--제목', `${부서} 예행연습`, '--상태', '설계중', '--누가', '기획'), '새로');
    const 파일 = path.join(폴더, `${id}.md`);
    const 글 = fs.readFileSync(파일, 'utf8');
    const 머리 = 글.slice(0, 글.indexOf('## 한 문장'));
    fs.writeFileSync(파일, `${머리}${본문({ 부서, 검수행 }).join('\n')}${글.slice(글.indexOf('## 기록'))}`);
    된다(p.실행(폴더, '점검', id), '점검');
    // SHIFT 장은 기획됨에 오를 근거가 있어야 한다(0일 신호 직행 차단). 이 예행연습은 내부 도구라 직접 사유를 적는다.
    if (부서 === 'SHIFT') assert.equal(p.실행(폴더, '상태', id, '기획됨', '--누가', '기획').status, 2, '근거 없는 SHIFT 장은 기획됨에 못 오른다');
    된다(p.실행(폴더, '상태', id, '기획됨', '--누가', '기획', ...(부서 === 'SHIFT' ? ['--직접사유', '내부 도구 예행연습'] : [])), '기획됨');
    const 줄기 = 부서 === 'SHIFT' ? 'shift' : 'enter';
    assert.ok(JSON.parse(p.실행(폴더, '다음', '--줄기', 줄기, '--json').stdout).장.some((x) => x.id === id), `${줄기} 줄기의 다음에 나온다`);
    assert.ok(!JSON.parse(p.실행(폴더, '다음', '--줄기', 줄기 === 'shift' ? 'enter' : 'shift', '--json').stdout).장.some((x) => x.id === id), '다른 줄기에는 나오지 않는다');
    된다(p.실행(폴더, '상태', id, '만드는중', '--누가', `구현 ${부서}`), '만드는중');
    const 쥔 = 선점.선점목록({ dbPath: p.원장, nowMs: 지금 }).find((x) => x.card_id === id);
    assert.deepEqual([쥔.owner, 쥔.track, 쥔.lease_version], [`구현 ${부서}`, 줄기, 1]);
    assert.notEqual(p.실행(폴더, '상태', id, '만드는중', '--누가', '다른 회차').status, 0, '이미 만드는중인 장을 남이 다시 집지 못한다');
    assert.equal(선점.선점하기({ dbPath: p.원장, cardId: id, owner: '다른 회차', nowMs: 지금 }).ok, false, '살아 있는 남의 선점은 원장에서도 거절한다');
    된다(p.실행(폴더, '적기', id, '--글', '절반 만듦', '--누가', `구현 ${부서}`), '적기');
    assert.equal(선점.선점목록({ dbPath: p.원장, nowMs: 지금 }).find((x) => x.card_id === id).checkpoint, '절반 만듦');
    된다(p.실행(폴더, '상태', id, '검수중', '--누가', `구현 ${부서}`), '검수중');
    const 반영 = ['상태', id, '반영됨', '--누가', '검수', '--검수', 검수값, ...(검수자 ? ['--검수자', 검수자] : [])];
    const 미리 = 된다(p.실행(폴더, ...반영, '--미리'), '반영됨 --미리');
    assert.match(미리.stdout, new RegExp(`${id}: 반영할 수 있다\\(검수중 → 반영됨, 아무것도 쓰지 않았다\\)`));
    assert.match(fs.readFileSync(파일, 'utf8'), /- 상태: 검수중/, '--미리는 쓰지 않는다');
    된다(p.실행(폴더, ...반영), '반영됨');
    assert.equal(선점.선점목록({ dbPath: p.원장, nowMs: 지금 }).some((x) => x.card_id === id), false, '반영되면 선점이 풀린다');
  }
  const 점검 = 된다(p.실행(폴더, '점검'), '점검');
  assert.match(점검.stdout, /장 2개 모두 통과/);
});

test('[검수 P1-8 · P2-4 · P3-5] 동결판정: 음성 앱이 하드웨어를 비교 · 연동 대상으로만 말하면 통과하고, 하드웨어 자체 제작 · 출시는 동결한다. no는 낱말 경계로만 본다', () => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  for (const 글 of ['탁상형 스피커와 연동하는 PC 음성 대화 앱', '탁상 스피커처럼 쓰는 PC 음성 대화 앱', '휴대폰과 PC 음성 대화 소프트웨어', '스피커 없이 쓰는 음성 비서 앱',
    '데스크 로봇 대신 쓰는 모바일 앱', 'no desk robot needed', '스마트 책상과 호환되는 웹 서비스']) {
    const r = 부서정의.동결판정(글);
    assert.equal(r.frozen, false, 글);
    assert.equal(r.동결, false, 글);
  }
  for (const 글 of ['AI 집사 기기', 'AI 작업 책상과 의자', '탁상형 AI 전용 스피커 하드웨어 출시', '스마트 책상 하드웨어 제작', 'piano desk robot', '탁상 스피커와 연동하는 앱과 전용 기기 제작']) {
    const r = 부서정의.동결판정(글);
    assert.equal(r.frozen, true, 글);
    assert.equal(r.범주, 'long_term_hardware', 글);
  }
  assert.equal(부서정의.동결판정('AI 집사', '기기 시제품').frozen, true, '여러 칸을 이어 본다');
  assert.ok(부서정의.음성소프트웨어식.test('PC 음성 대화 앱'));
});

test('[검수 P1-4 · P2-1] 선점 소유권: lease_id를 내고, 남의 살아 있는 선점은 상태 옮김 · 놓음이 풀지 못하며(종료 2, 장도 그대로), 검수중에서 풀고 --다시로 다시 집는다', (t) => {
  const 지금 = 한국시각('2026-12-08T12:00:00');
  const p = 판환경(t, 지금);
  const 폴더 = p.판();
  const id = '261203-SHIFT-owner';
  장쓰기(폴더, id, { 검수행: '내부 도구' });
  const 된다 = (r, 말) => { assert.equal(r.status, 0, `${말}\n${r.stdout}\n${r.stderr}`); return r; };
  된다(p.실행(폴더, '상태', id, '만드는중', '--누가', '구현 A'), '만드는중');
  const 쥔 = 선점.선점목록({ dbPath: p.원장, nowMs: 지금 })[0];
  assert.match(쥔.lease_id, /^[0-9a-f-]{36}$/);
  const 파일 = path.join(폴더, `${id}.md`);
  const 앞글 = fs.readFileSync(파일, 'utf8');
  for (const [말, ...a] of [['설계중', '상태', id, '설계중', '--글', '되돌림', '--누가', '기획 B'], ['보류', '상태', id, '보류', '--글', '잠시 멈춤', '--누가', '기획 B'], ['검수중', '상태', id, '검수중', '--누가', '남'], ['놓음', '적기', id, '--놓음', '--글', '내가 놓음', '--누가', '남']]) {
    const r = p.실행(폴더, ...a);
    assert.equal(r.status, 2, `${말}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /OWNER_MISMATCH/, 말);
    assert.equal(fs.readFileSync(파일, 'utf8'), 앞글, `${말}: 카드 파일을 덮어쓰지 않는다`);
    assert.equal(선점.선점목록({ dbPath: p.원장, nowMs: 지금 })[0].owner, '구현 A', `${말}: 남의 선점이 그대로다`);
  }
  // 주인은 검수중으로 넘기며 선점을 푼다
  된다(p.실행(폴더, '상태', id, '검수중', '--누가', '구현 A'), '검수중');
  assert.deepEqual(선점.선점목록({ dbPath: p.원장, nowMs: 지금 }), [], '검수중이면 선점이 풀린다');
  // --다시로 만드는중에 돌아오면 새 lease_id로 다시 집는다
  된다(p.실행(폴더, '상태', id, '만드는중', '--다시', '--글', '지적 반영', '--누가', '구현 C'), '다시 만드는중');
  const 다시 = 선점.선점목록({ dbPath: p.원장, nowMs: 지금 })[0];
  assert.equal(다시.owner, '구현 C');
  assert.notEqual(다시.lease_id, 쥔.lease_id);
  // 만료된 선점은 누구든 풀 수 있다(정리)
  assert.equal(선점.해제하기({ dbPath: p.원장, cardId: id, owner: '아무개', nowMs: 지금 + 선점.기본만료ms + 1 }).released, true);
});

test('[검수 P1-4] 선점 롤백 · 옛 원장: 카드 쓰기가 실패하면 방금 잡은 lease_id만 되돌리고, lease_id 칸이 없는 옛 원장도 그대로 연다', (t) => {
  const 지금 = 한국시각('2026-12-08T12:00:00');
  const p = 판환경(t, 지금);
  const 폴더 = p.판();
  const 판 = require(판도구);
  // 옛 원장(lease_id 칸 없음)에 남의 만료된 선점 하나
  const { DatabaseSync } = require('node:sqlite');
  const 옛 = new DatabaseSync(p.원장);
  옛.exec('CREATE TABLE leases (card_id TEXT PRIMARY KEY, owner TEXT NOT NULL, track TEXT, lease_version INTEGER NOT NULL, acquired_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, checkpoint TEXT)');
  옛.prepare('INSERT INTO leases VALUES (?, ?, NULL, 1, ?, ?, NULL)').run('261203-ALL-old', '옛 회차', 지금 - 10, 지금 + 60000);
  옛.close();
  const 목록 = 선점.선점목록({ dbPath: p.원장, nowMs: 지금 });
  assert.deepEqual([목록[0].card_id, 목록[0].lease_id], ['261203-ALL-old', null]);
  assert.equal(선점.해제하기({ dbPath: p.원장, cardId: '261203-ALL-old', owner: '옛 회차', nowMs: 지금 }).released, true, '옛 원장의 선점도 주인이면 푼다');
  // 쓰기 실패 롤백(만드는중 · 이어받음)
  for (const [id, 준비, 부르기] of [
    ['261203-SHIFT-fail', () => {}, () => 판.상태옮기기({ 폴더, id: '261203-SHIFT-fail', 새상태: '만드는중', 누가: '구현 R', 현재ms: 지금, 선점원장: p.원장 })],
    ['261203-SHIFT-take', () => {
      판.상태옮기기({ 폴더, id: '261203-SHIFT-take', 새상태: '만드는중', 누가: '구현 X', 현재ms: 지금 - 4 * 3600000, 선점원장: p.원장, 선점안함: true });
    }, () => 판.적기({ 폴더, id: '261203-SHIFT-take', 이어받음: true, 글: '이어받음', 누가: '구현 R', 현재ms: 지금, 선점원장: p.원장 })],
  ]) {
    장쓰기(폴더, id, { 검수행: '내부 도구' });
    준비();
    const 파일 = path.join(폴더, `${id}.md`);
    const 진짜 = fs.renameSync;
    fs.renameSync = (a, b) => { if (String(b) === 파일) throw Object.assign(new Error('디스크 꽉 참'), { code: 'ENOSPC' }); return 진짜(a, b); };
    const 진짜쓰기 = fs.writeFileSync;
    fs.writeFileSync = (f, ...r) => { if (String(f) === 파일) throw Object.assign(new Error('디스크 꽉 참'), { code: 'ENOSPC' }); return 진짜쓰기(f, ...r); };
    try {
      assert.throws(부르기, /디스크 꽉 참|ENOSPC/);
    } finally {
      fs.renameSync = 진짜; fs.writeFileSync = 진짜쓰기;
    }
    assert.equal(선점.선점목록({ dbPath: p.원장, nowMs: 지금 }).some((x) => x.card_id === id), false, `${id}: 실패한 쓰기의 선점은 되돌린다`);
  }
});

test('[검수 P2-2] ALL 25% 강제 상한은 --줄기 shift에 SHIFT 장이 0개여도 지킨다: ALL만 남으면 집을 장 없음, 뺀 장에 상한 초과 까닭', (t) => {
  const 지금 = 한국시각('2026-12-10T12:00:00');
  const p = 판환경(t, 지금);
  const 폴더 = p.판();
  for (const id of ['261203-ALL-tool-a', '261203-ALL-tool-b']) 장쓰기(폴더, id);
  장쓰기(폴더, '261203-MARKETING-geo-a');
  for (const id of ['261203-ALL-done-1', '261203-ALL-done-2']) 장쓰기(폴더, id, { 상태: '반영됨', 기록: ['- 2026-12-03 09:00 기획: 기획됨', '- 2026-12-08 09:00 구현: 만드는중', '- 2026-12-09 09:00 검수: 반영됨'] });
  const 다음 = (...a) => { const r = p.실행(폴더, '다음', '--수', '20', '--json', ...a); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const 시프트 = 다음('--줄기', 'shift', '--강제상한');
  assert.equal(시프트.배분.allQuotaExceeded, true, '표본은 줄기로 거르기 전 판 전체다');
  assert.deepEqual(시프트.장, [], 'ALL뿐이면 집을 장이 없다');
  assert.deepEqual([...시프트.배분.뺀ALL].sort(), ['261203-ALL-tool-a', '261203-ALL-tool-b']);
  assert.ok(시프트.뺀것.filter((x) => x.부서 === 'ALL').every((x) => /ALL 25% 상한 초과/.test(x.까닭.join(' '))));
  const 글 = p.실행(폴더, '다음', '--줄기', 'shift', '--강제상한');
  assert.match(글.stdout, /집을 장 없음/);
  // 강제 상한 없이는 예전처럼 차례대로 낸다(기존 기대값 유지)
  assert.equal(다음('--줄기', 'shift').장.length, 2);
  // 차례 1인 긴급 ALL 하나는 남는다
  const RSI = require('../tools/lib/오리진RSI.js');
  const 것 = (n, 차례 = 5) => ({ 장: { id: `ALL-${n}`, 머리: { 부서: 'ALL', 상태: '기획됨', 차례: String(차례) }, 기록: [] } });
  const r = RSI.슬롯배분정렬([것(1), 것(2, 1)], [], { 지금ms: 지금, 개편일: '2026-11-01', 강제상한: true });
  assert.deepEqual([r.목록.map((x) => x.장.id), r.배분.뺀ALL], [['ALL-2'], ['ALL-1']]);
});

test('[GPT r2 P2-2] 동결판정: 기기 이름(AI 집사 기기)과 제작 · 출시 뜻을 나눠, 기기와 연동 · 호환 · 비교하는 음성 앱은 통과하고 기기 자체 · 제작 · 출시는 동결한다', () => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  for (const 글 of ['AI 집사 기기와 연동하는 PC 음성 대화 앱', 'AI 집사 기기처럼 쓰는 휴대폰 음성 앱', 'AI 집사 기기와 호환되는 앱 개발', 'AI 집사 기기 같은 소프트웨어 음성 비서 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
  for (const 글 of ['AI 집사 기기', 'AI 집사 기기 제작', 'AI 작업 책상과 의자', 'AI 집사 기기 출시', 'AI 집사 기기와 연동하는 앱과 기기도 양산', '탁상형 스피커 판매 앱', 'AI 집사 기기를 개발하는 PC 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, true, 글);
  }
  // 「앱 개발」 「소프트웨어 개발」은 제작 뜻이 아니다(기기 이름 뒤에 붙은 말만 본다).
  assert.equal(부서정의.명시제작식.test('AI 집사 기기와 연동하는 앱 개발'), false);
  assert.equal(부서정의.명시제작식.test('AI 집사 기기 개발'), true);
});

test('[GPT r3 P2-2] 동결판정: 절마다 하드웨어 제작 뜻을 본다 — 전용 스피커와 연동하는 앱 개발은 통과, 뒤 절에서 기기도 함께 만들면 동결', () => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  for (const 글 of ['전용 스피커와 연동하는 PC 음성 대화 앱 개발', 'AI 집사 기기와 연동하는 PC 음성 앱을 만들고 소프트웨어만 판다', '전용 기기와 호환되는 모바일 앱 개발',
    'AI 집사 기기처럼 쓰는 음성 앱을 만들고, 기기는 만들지 않는다', '탁상형 스피커와 연동하는 PC 음성 대화 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
  for (const 글 of ['AI 집사 기기와 연동하는 PC 음성 앱을 만들고 기기도 함께 만든다', '음성 앱을 만들며 하드웨어도 직접 제작한다', 'PC 앱 개발 및 전용 기기 출시',
    '연동 앱을 만들면서 스피커도 함께 만든다', '전용 스피커 출시', '탁상 스피커와 연동하는 앱과 전용 기기 제작']) {
    const r = 부서정의.동결판정(글);
    assert.equal(r.frozen, true, 글);
    assert.equal(r.범주, 'long_term_hardware', 글);
  }
  assert.equal(부서정의.절제작말('기기도 함께 만든다'), '기기도 함께 만든');
  assert.equal(부서정의.절제작말('음성 앱을 만들'), null, '앱을 만드는 것은 소프트웨어 제작이다');
});

test('[GPT r3 P2-1] 인용지우기: 15자 이상 원문의 2~4어절 부분 구절(「손이 너무 많이」)을 따옴표 없이 요약에 옮겨도 지우고, 수치 · 한 낱말 이름은 남긴다', () => {
  const { 인용지우기 } = require('../tools/lib/오리진스냅샷.cjs');
  const 인용 = ['영상 하나 편집하는 데 손이 너무 많이 가서 결국 캡컷으로 돌아갔다'];
  const 남은 = 인용지우기('사장님들은 손이 너무 많이 간다고 해서 자동 편집을 찾는다', 인용);
  assert.ok(!남은.includes('손이 너무 많이'), 남은);
  assert.match(남은, /자동 편집을 찾는다/);
  assert.equal(인용지우기('캡컷 대비 편집 시간 30% 감소', 인용), '캡컷 대비 편집 시간 30% 감소', '한 낱말 제품 이름 · 수치만 겹치면 남긴다');
  assert.ok(!인용지우기('결국 캡컷으로 돌아갔다는 평이 많다', 인용).includes('결국 캡컷으로 돌아갔다'));
  assert.equal(인용지우기('손이 너무 많이 가서', 인용, { 이름: true }), '손이 너무 많이 가서', '이름 칸(제목)에는 부분 구절을 걸지 않는다');
});

test('[W2 Fable P1-1] 동결판정: 「별도 기기 없이」 같은 하드웨어 말 뒤 맨 부정은 그 말에만 걸고, 제목 · 요약은 줄로 이어 한 절로 합치지 않는다', () => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  for (const 글 of ['별도 기기 없이 작동하는 탁상형 AI 스피커 출시', '스마트폰이나 별도 단말 없이 쓰는 AI 집사 로봇 양산', '추가 하드웨어 없이 설치하는 AI 작업 책상 출시',
    '스피커를 만들지 않는다. 대신 로봇을 출시한다', '앱 없이 작동하는 탁상형 AI 스피커 출시', '충전하지 않고 쓰는 AI 집사 기기 출시', 'A tabletop AI speaker that does not need a smartphone']) {
    const r = 부서정의.동결판정(글);
    assert.equal(r.frozen, true, 글);
    assert.equal(r.범주, 'long_term_hardware', 글);
  }
  assert.equal(부서정의.동결판정('탁상형 AI 스피커 출시', '경쟁사는 로봇을 만들지 않는다').frozen, true, '요약의 부정이 제목의 출시를 덮었다');
  assert.equal(부서정의.항목동결({ title: 'AI 집사 로봇 양산', summary: '스마트폰이나 별도 단말 없이 쓴다' }), true);
  for (const 글 of ['We do not build a robot, we ship a voice app', '하드웨어 양산은 하지 않는다', 'We never build a robot', '로봇 시제품 제작하지 않고 앱만 만든다',
    'AI 집사 로봇 제작은 제외', '하드웨어 제작 없이 음성 앱만 만든다', '스피커 없이 쓰는 음성 앱', '별도 기기 없이 쓰는 PC 음성 대화 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
});

test('[Astra r2 P1 #3 · Fable r2 P2-1] 동결판정: 「출시하지만」은 제작 부정이 아니고, 기기 앞에 붙은 연동 · 줄 너머 연결은 비교 · 연동 예외가 아니다', () => {
  const 동결글 = [
    ['탁상형 AI 스피커를 출시하지만 앱은 개발하지 않는다'],
    ['휴대폰 앱과 연동하는 AI 집사 로봇'],
    ['탁상형 AI 로봇', '휴대폰 앱과 연결해 쓴다'],
    ['앱 연동 탁상형 AI 스피커', '1인 가구용 제품을 크라우드펀딩으로 내놓는다'],
  ];
  for (const 글 of 동결글) assert.equal(부서정의.동결판정(...글).frozen, true, 글.join(' / '));
  for (const 글 of ['스피커와 연동하는 음성 대화 앱', '탁상형 스피커처럼 쓰는 PC 음성 앱', '하드웨어 양산은 하지 않는다', '로봇 시제품 제작하지 않고 앱만 만든다']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
});

test('[Astra r3 P1-1] 동결판정: 명사 앞 「X 없는 · X 아닌」은 기기를 꾸밀 뿐 부정이 아니라 동결하고, 기기 뒤 부정(없이 · 필요 없 · 말고)과 영어 전치 부정만 통과시킨다', () => {
  for (const 글 of ['앱이 필요 없는 탁상형 AI 스피커를 크라우드펀딩으로 출시한다', '화면 없는 AI 집사 기기', '장난감이 아닌 AI 집사 로봇 출시']) {
    assert.equal(부서정의.동결판정(글).frozen, true, 글);
  }
  for (const 글 of ['스피커 없이 쓰는 음성 앱', '별도 기기 필요 없는 PC 음성 앱', 'voice app without a desk robot', 'AI 집사 기기 말고 음성 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
});

test('[Astra r4 P1-2 · Fable r3 P2] 동결판정: 기기 뒤 영어 without은 기기를 부정하지 않고, 한국어 명사 바로 뒤 「없는」은 앞 기기를 부정하며, 영어 연동 · 비교 앞말은 관사 · 긴 전치사구까지 본다', () => {
  const 판정 = (글) => require('../tools/lib/부서정의.cjs').동결판정(글);
  for (const 글 of [
    'We are launching a tabletop AI speaker without a screen',
    '앱이 필요 없는 탁상형 AI 스피커를 크라우드펀딩으로 출시한다',
    '화면 없는 탁상형 AI 스피커 출시',
    '탁상형 AI 스피커 없는 AI 집사 로봇 출시',
  ]) assert.equal(판정(글).frozen, true, 글);
  for (const 글 of [
    'AI 집사 기기 없는 음성 앱',
    'An app compatible with desktop speakers',
    'A mobile app like a companion robot',
    'voice app without a desk robot',
  ]) assert.equal(판정(글).frozen, false, 글);
});

test('[Astra r5 P1-4 · P1-5] 동결판정: 영어 「X instead of Y」는 Y만 부정하고(기기 앞 instead of만 기기 부정), 연동 · 비교 앞말 뒤 짧은 수식어를 허용하며, 동결 제목은 새로 SHIFT가 종료 2로 막는다', (t) => {
  for (const 글 of [
    'We are launching a tabletop AI speaker instead of an app',
    'We build a desktop robot compatible with mobile apps',
  ]) assert.equal(부서정의.동결판정(글).frozen, true, 글);
  for (const 글 of [
    'We are building a voice app instead of a tabletop AI speaker',
    'An app compatible with existing desktop speakers',
    'A mobile app compatible with third-party tabletop speakers',
    'A voice app like a smart companion robot',
  ]) assert.equal(부서정의.동결판정(글).frozen, false, 글);
  const p = 판환경(t, 한국시각('2026-12-08T12:00:00'));
  const 폴더 = p.판();
  const 막힘 = p.실행(폴더, '새로', 'shift', 'tabletop-instead', '--제목', 'We are launching a tabletop AI speaker instead of an app', '--누가', '기획');
  assert.equal(막힘.status, 2, `${막힘.stdout}${막힘.stderr}`);
  assert.match(`${막힘.stdout}${막힘.stderr}`, /FROZEN_HARDWARE_BLOCKED/);
  const 됨 = p.실행(폴더, '새로', 'shift', 'voice-instead', '--제목', 'We are building a voice app instead of a tabletop AI speaker', '--누가', '기획');
  assert.equal(됨.status, 0, `${됨.stdout}${됨.stderr}`);
});

test('[Astra r6 P1-3 · P1-4] 동결판정: 「instead of a new …」 · 「do not design …」은 통과, 「would like to design …」은 동결이고 새로 SHIFT가 종료 2로 막는다', (t) => {
  for (const 글 of [
    'We are building a voice app instead of a new tabletop AI speaker',
    'We do not design a tabletop AI speaker, we build a mobile app',
  ]) assert.equal(부서정의.동결판정(글).frozen, false, 글);
  const 의향 = 'We would like to design a tabletop AI speaker and a companion app';
  assert.equal(부서정의.동결판정(의향).frozen, true);
  assert.equal(부서정의.비교연동앞식.test('We would like to design a '), false, 'like to 의향 표현을 비교로 봤다');
  const p = 판환경(t, 한국시각('2026-12-08T12:00:00'));
  const 폴더 = p.판();
  const 막힘 = p.실행(폴더, '새로', 'shift', 'like-to-design', '--제목', 의향, '--누가', '기획');
  assert.equal(막힘.status, 2, `${막힘.stdout}${막힘.stderr}`);
  assert.match(`${막힘.stdout}${막힘.stderr}`, /FROZEN_HARDWARE_BLOCKED/);
  const 됨 = p.실행(폴더, '새로', 'shift', 'voice-instead-new', '--제목', 'We are building a voice app instead of a new tabletop AI speaker', '--누가', '기획');
  assert.equal(됨.status, 0, `${됨.stdout}${됨.stderr}`);
});

test('[Astra r7 P1-2 · P2] 동결판정: 수식어 없는 영문 speaker · desk 소프트웨어 글과 「instead of building …」은 통과, 하드웨어 수식어가 붙은 기기 제작은 동결이고 새로 SHIFT가 종료 2로 막는다', (t) => {
  for (const 글 of [
    'We build speaker diarization software',
    'We build desk booking apps',
    'We build help desk software',
    'We are building a voice app instead of building a tabletop AI speaker',
    'We build desk apps',
    'We do not design a tabletop AI speaker, we build a mobile app',
  ]) assert.equal(부서정의.동결판정(글).frozen, false, 글);
  for (const 글 of [
    'We would like to design a tabletop AI speaker and a companion app',
    'We are launching a tabletop AI speaker instead of an app',
    'We build a smart desk',
    'We build a robot',
  ]) assert.equal(부서정의.동결판정(글).frozen, true, 글);
  const p = 판환경(t, 한국시각('2026-12-08T12:00:00'));
  const 폴더 = p.판();
  for (const [슬러그, 제목] of [['speaker-diarization', 'We build speaker diarization software'], ['desk-booking', 'We build desk booking apps'], ['voice-instead-building', 'We are building a voice app instead of building a tabletop AI speaker']]) {
    const 됨 = p.실행(폴더, '새로', 'shift', 슬러그, '--제목', 제목, '--누가', '기획');
    assert.equal(됨.status, 0, `${제목}: ${됨.stdout}${됨.stderr}`);
  }
  const 막힘 = p.실행(폴더, '새로', 'shift', 'smart-desk', '--제목', 'We build a smart desk', '--누가', '기획');
  assert.equal(막힘.status, 2, `${막힘.stdout}${막힘.stderr}`);
  assert.match(`${막힘.stdout}${막힘.stderr}`, /FROZEN_HARDWARE_BLOCKED/);
});
