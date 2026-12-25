'use strict';
// 오리진 매일 동기화(tools/오리진매일동기화.js) 시험. 임시 폴더에서만 쓰고 운영 자료를 고치지 않는다. 숫자와 주소는 지어낸 값이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

process.env.SYNK_ORIGIN_BOARD_GIT = path.join(os.tmpdir(), 'origin-daily-없는-저장소');
const 동기 = require('../tools/오리진매일동기화.js');
const 수집연계 = require('../tools/오리진수집연계.js');
const { 스냅샷꼴, 내용해시, 오리진스냅샷검사 } = require('../tools/lib/오리진스냅샷.cjs');

const 도구 = path.join(__dirname, '..', 'tools', '오리진매일동기화.js');
const 지금 = Date.parse('2026-12-12T12:00:00+09:00');
const 쪽 = '/korean/idioms/';

function 폴더해시(dir, 앞 = '') {
  const 결과 = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const 이름 = 앞 ? `${앞}/${e.name}` : e.name;
    const f = path.join(dir, e.name);
    if (e.isSymbolicLink()) { 결과.push(`${이름} -> ${fs.readlinkSync(f)}`); continue; }
    if (e.isDirectory()) { 결과.push(이름, ...폴더해시(f, 이름)); continue; }
    결과.push(`${이름} ${crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}`);
  }
  return 결과;
}
const 지문 = (f) => { try { const s = fs.statSync(f); return `${s.mtimeMs} ${s.size}`; } catch { return null; } };

function 준비(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-daily-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = (...n) => path.join(dir, ...n);
  for (const d of ['판', '수집함', '원천', '출력']) fs.mkdirSync(p(d));
  fs.writeFileSync(p('판', '261204-ACADEMY-x.md'), ['# 시험', '', '- 상태: 반영됨', '- 부서: ACADEMY', '- 크기: 작음', '- 차례: 1', '- 만든날: 2026-12-04', '- 결과:', '- 검수:', '- 유호님:', '',
    '## 만들 것', '', '- 화면', '', '## 완료 조건', '', '검수 행: 고객 화면', '', '## 재는 값', '', `- 측정 경로: ${쪽}`, '', '## 기록', '', '- 2026-12-04 09:00 기획: 기획됨', '- 2026-12-10 09:00 구현: 반영됨', ''].join('\n'));
  fs.writeFileSync(p('수집함', 'ACADEMY.jsonl'), `${JSON.stringify({ 날짜: '2026-12-01', 부서: 'ACADEMY', 제목: '옛', 출처: 'https://old.kr/1', 지표: '' })}\n`);
  fs.writeFileSync(p('수집함', '요청.md'), '# 요청\n');
  fs.writeFileSync(p('수집함', '기각색인.json'), `${JSON.stringify({ version: 1, seq: 0, ids: [], urlSha256: [], idSeq: {}, urlSeq: {} })}\n`);
  fs.writeFileSync(p('요약.json'), JSON.stringify({ 판: 1, 만든때: '2026-12-12T01:00:00Z', 방문: { 상태: '됨', 급증: null }, 행동: { 상태: '됨', 받은때: '2026-12-12T01:00:00Z', 화면별: [{ 쪽, 첫집계날: '2026-12-10',
    날마다: [{ 날: '2026-12-10', 방문: 5, 핵심행동: 1 }, { 날: '2026-12-11', 방문: 4, 핵심행동: 1 }, { 날: '2026-12-12', 방문: 1, 핵심행동: 0 }] }] } }));
  fs.writeFileSync(p('하루.jsonl'), '');
  fs.writeFileSync(p('행동목록.json'), JSON.stringify({ [쪽]: ['idiom_daily_complete'] }));
  fs.writeFileSync(p('걸주소.json'), JSON.stringify({ version: 1, links: [] }));
  // 들일 만한 카드 한 장이 든 스냅샷
  const items = [{
    id: 'benchmark:1', title: '제품 1', url: 'https://www.product1.kr/app?v=1', officialUrl: null, organizer: null, summary: '요약', whyUs: '작게 시험한다', dept: 'ACADEMY', depts: ['ACADEMY'], screenStatus: 'pass',
    유호님결정: null, decidedAt: null, 근거상태: '확인됨', 수치확인됨: true, preScore: 70, 점수항목: { 근거: 25, 수치: 20, 분해표: 15, 결정: 0, 우선: 10 }, firstSeenDate: '2026-12-01', lastSeenDate: '2026-12-03',
    teardown: { 대상부서: ['ACADEMY'], 핵심흐름: [{ 값: '열기 → 풀기', 확인: null, 출처: null }], 첫가치체감: [], 전환장치: [], 검증수치: [{ 값: '유지율 40%', 확인: '확인됨', 출처: 'https://www.product1.kr/app?v=1' }], 한계주의: [], 형식: [], 잘된까닭: [] },
  }];
  const contentHash = 내용해시({ items, suppressed: [], failed: [] });
  const v = { schema: 스냅샷꼴, seq: 1, exportedAt: '2026-12-04T03:00:00.000Z', contentHash, items, suppressed: [], failed: [],
    counts: { totalCards: 1, items: 1, adopted: 0, passed: 0, suppressed: 0, failedAdopted: 0, unclassified: 0, frozenDropped: 0 } };
  assert.equal(오리진스냅샷검사(v).까닭, null);
  fs.mkdirSync(p('원천', '2026-12-04'));
  fs.writeFileSync(p('원천', '2026-12-04', `오리진-000001-${contentHash.slice(0, 12)}.json`), JSON.stringify(v));

  const 자료 = ['--판', p('판'), '--요약', p('요약.json'), '--하루', p('하루.jsonl'), '--급증', p('급증.json'), '--행동목록', p('행동목록.json'), '--걸주소', p('걸주소.json'), '--원천', p('원천'), '--수집함', p('수집함')];
  const 부름에 = (더할환경, ...a) => spawnSync(process.execPath, [도구, ...a], { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금),
    SYNK_SITE_VISITS_LEDGER: p('방문'), SYNK_SITE_VISITS_SUMMARY: p('요약.json'), SYNK_ORIGIN_SERVER_COLLECT_DIR: p('원천'), ...더할환경 } });
  const 부름 = (...a) => 부름에({}, ...a);
  return { p, 자료, 부름, 부름에, 쓰기: ['--장부', p('출력', '장부.jsonl'), '--상태', p('출력', '상태.json')], 상태: () => JSON.parse(fs.readFileSync(p('출력', '상태.json'), 'utf8')),
    장부: () => fs.readFileSync(p('출력', '장부.jsonl'), 'utf8').trim().split('\n').map(JSON.parse) };
}

test('정상: 장부와 상태를 쓰고, 수집함 · 판 · 원천은 한 바이트도 고치지 않는다', (t) => {
  const s = 준비(t);
  const 찍기 = () => ['판', '수집함', '원천'].map((d) => 폴더해시(s.p(d)));
  const 앞 = 찍기();
  for (let i = 0; i < 2; i += 1) {
    const r = s.부름(...s.자료, ...s.쓰기, '--json');
    assert.equal(r.status, 0, r.stderr);
    const v = s.상태();
    assert.deepEqual(JSON.parse(r.stdout), v);
    assert.deepEqual([v.판, v.날, v.운영상태보호, v.상태파일], [1, '2026-12-12', false, s.p('출력', '상태.json')]);
    assert.deepEqual([v.반응.상태, v.반응.요약읽음, v.반응.급증, v.반응.장부줄, v.반응.운영장부보호, v.반응.깨진줄, v.반응.장수], ['정상', true, false, 2, false, 0, 1]);
    assert.deepEqual(v.반응.성과.점검, ['방문 자료 수신 확인']);
    const [화면] = v.반응.성과.화면;
    assert.deepEqual([화면.담당, 화면.방문, 화면.행동, 화면.후속키], ['LIFE', 9, 2, null]);
    assert.deepEqual(v.반응.판정별건수, { 관찰중: 1 });
    assert.deepEqual([v.수집.상태, v.수집.스냅샷수, v.수집.최신순번, v.수집.유입예정, v.수집.요청마감예정], ['정상', 1, 1, 1, 0]);
    assert.deepEqual([v.수집.부서별.ACADEMY, v.수집.부서별.LIFE], [{ 구현가능: 1, 조사필요: 1 }, { 구현가능: 0, 조사필요: 0 }]);
    assert.deepEqual(s.장부().map((x) => [x.날, x.방문]), [['2026-12-10', 5], ['2026-12-11', 4]], '오늘은 쌓지 않는다');
    assert.deepEqual(fs.readdirSync(s.p('출력')).sort(), ['상태.json', '장부.jsonl'], '임시 파일과 잠금이 남지 않는다');
  }
  assert.deepEqual(찍기(), 앞);
  const 글 = s.부름(...s.자료, ...s.쓰기);
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /반응 판정: 장 1개\(관찰중 1\), 장부 2줄[\s\S]*유입 예정 1/);
});

test('정제되지 않은 v3 출처는 매일 동기화의 유입 예고에서도 제외한다', (t) => {
  const s = 준비(t);
  const 날 = s.p('원천', '2026-12-04');
  const 파일 = fs.readdirSync(날).find((이름) => 이름.endsWith('.json'));
  const v = JSON.parse(fs.readFileSync(path.join(날, 파일), 'utf8'));
  v.seq = 2;
  v.items[0].teardown.검증수치[0].출처 += '&token=fixture';
  v.contentHash = 내용해시(v);
  fs.writeFileSync(path.join(날, `오리진-000002-${v.contentHash.slice(0, 12)}.json`), JSON.stringify(v));
  const r = s.부름(...s.자료, ...s.쓰기, '--json');
  assert.equal(r.status, 0, r.stderr);
  const 수집 = s.상태().수집;
  assert.deepEqual([수집.스냅샷수, 수집.불량스냅샷수, 수집.최신순번, 수집.유입예정], [1, 1, 1, 1]);
  assert.doesNotMatch(r.stdout, /token=|fixture/);
});

test('한쪽이 실패해도 다른 쪽은 돌고 상태에 둘 다 남는다', (t) => {
  const s = 준비(t);
  fs.writeFileSync(s.p('원천', '결정장부.json'), '{"version":1,"ids":{}');
  const r = s.부름(...s.자료, ...s.쓰기);
  assert.equal(r.status, 2);
  assert.deepEqual([s.상태().반응.상태, s.상태().수집.상태], ['정상', '오류']);
  assert.match(s.상태().수집.오류, /결정 장부가 깨져/);
  assert.equal(s.장부().length, 2);
  // 거꾸로: 장부에 깨진 줄이 있으면 덮지 않고, 수집 연계는 돈다
  const 깨진장부 = `${fs.readFileSync(s.p('출력', '장부.jsonl'), 'utf8')}{깨짐\n`;
  fs.rmSync(s.p('원천', '결정장부.json'));
  fs.writeFileSync(s.p('출력', '장부.jsonl'), 깨진장부);
  assert.equal(s.부름(...s.자료, ...s.쓰기).status, 2);
  assert.deepEqual([s.상태().반응.상태, s.상태().수집.상태], ['오류', '정상']);
  assert.equal(fs.readFileSync(s.p('출력', '장부.jsonl'), 'utf8'), 깨진장부);
});

test('장부가 잠겨 있으면 잠김으로 적고 끝 코드 1이다', (t) => {
  const s = 준비(t);
  fs.writeFileSync(s.p('출력', '장부.jsonl.lock'), JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  assert.equal(s.부름(...s.자료, ...s.쓰기).status, 1);
  assert.deepEqual([s.상태().반응.상태, s.상태().수집.상태], ['잠김', '정상']);
  assert.ok(!fs.existsSync(s.p('출력', '장부.jsonl')));
  assert.deepEqual(['정상', '잠김', '오류'].map((x) => 동기.끝코드({ 반응: { 상태: '잠김' }, 수집: { 상태: x } })), [1, 1, 2]);
  assert.deepEqual(['정상', '건너뜀', '오류'].map((x) => 동기.끝코드({ 반응: { 상태: '정상' }, 수집: { 상태: '정상' }, 전환: { 상태: x } })), [0, 0, 2]);
});

test('운영 보호: 자료를 하나라도 따로 주면, 자리를 주지 않은 운영 상태와 운영 장부를 쓰지 않는다', (t) => {
  const s = 준비(t);
  const 운영장부 = path.join(path.dirname(동기.기본상태()), '반응장부.jsonl');
  const 앞 = 지문(동기.기본상태()), 앞장부 = 지문(운영장부);
  const 짝들 = [...Array(s.자료.length / 2).keys()].map((i) => s.자료.slice(i * 2, i * 2 + 2));
  // 한 칸만 줄 때 기본 판 · 수집함 자리는 임시 폴더로 돌린다(실제 docs/오리진/판 · 수집함을 읽지 않게). 보호 판정은 그대로다.
  const 기본자리 = { SYNK_ORIGIN_BOARD_DIR: s.p('판'), SYNK_ORIGIN_INBOX_DIR: s.p('수집함') };
  for (const 짝 of [...짝들, ['--장부', s.p('출력', '장부.jsonl')]]) {
    if (짝[0] === '--급증') fs.writeFileSync(짝[1], 'null');
    const r = s.부름에(기본자리, ...짝, '--json');
    assert.notEqual(r.stdout, '', `${짝[0]} ${r.stderr}`);
    const v = JSON.parse(r.stdout);
    assert.deepEqual([v.운영상태보호, v.상태파일], [true, null], 짝[0]);
    assert.equal(지문(동기.기본상태()), 앞, 짝[0]);
    assert.equal(지문(운영장부), 앞장부, 짝[0]);
    if (짝[0] !== '--장부') assert.deepEqual([v.반응.운영장부보호, v.반응.장부줄], [true, null], `${짝[0]} ${v.반응.오류}`);
  }
  // [검수 GA1] 환경 변수(SYNK_ORIGIN_INBOX_DIR)만으로 임시 수집함을 주고 출력 인자를 빼도 운영 상태 · 장부 · SHIFT 원장을 보호한다
  {
    const rEnv = s.부름에(기본자리, '--json');
    assert.notEqual(rEnv.stdout, '', rEnv.stderr);
    const vEnv = JSON.parse(rEnv.stdout);
    assert.deepEqual([vEnv.운영상태보호, vEnv.상태파일, vEnv.반응.운영장부보호, vEnv.반응.장부줄, vEnv.shift.상태], [true, null, true, null, '건너뜀']);
    assert.match(vEnv.shift.까닭, /운영 SHIFT 원장을 건드리지 않았다/);
    assert.equal(지문(동기.기본상태()), 앞);
    assert.equal(지문(운영장부), 앞장부);
  }
  // [검수 GB2] 환경 변수로 임시 판(SYNK_ORIGIN_BOARD_DIR)만 줘도 운영 상태 · 장부 · SHIFT 원장을 보호한다
  {
    const rBoard = s.부름에({ SYNK_ORIGIN_BOARD_DIR: s.p('판'), SYNK_ORIGIN_INBOX_DIR: '' }, '--json');
    assert.notEqual(rBoard.stdout, '', rBoard.stderr);
    const vBoard = JSON.parse(rBoard.stdout);
    assert.deepEqual([vBoard.운영상태보호, vBoard.상태파일, vBoard.반응.운영장부보호, vBoard.shift.상태], [true, null, true, '건너뜀'], vBoard.반응.오류);
    assert.equal(지문(동기.기본상태()), 앞);
    assert.equal(지문(운영장부), 앞장부);
  }
  // [검수 GB8] 환경 변수로 준 수집함 자리가 없으면 빈 자료로 오판하지 않고 수집 단계를 오류로 멈춘다
  {
    const rMissing = s.부름에({ ...기본자리, SYNK_ORIGIN_INBOX_DIR: s.p('없는수집함') }, '--json');
    assert.equal(rMissing.status, 2, rMissing.stderr);
    const vMissing = JSON.parse(rMissing.stdout);
    assert.equal(vMissing.수집.상태, '오류');
    assert.match(vMissing.수집.오류, /SYNK_ORIGIN_INBOX_DIR의 자리가 없다/);
    assert.equal(지문(동기.기본상태()), 앞);
  }
  const r = s.부름(...s.자료);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /운영 상태 파일에 쓰지 않았다/);
  assert.deepEqual(fs.readdirSync(s.p('출력')), ['장부.jsonl'], '--장부를 준 부름만 그 자리에 쓴다');
  // --상태만 함께 주어도 운영 장부는 쓰지 않는다
  assert.equal(s.부름(...s.자료, '--상태', s.p('출력', '상태.json')).status, 0);
  assert.deepEqual([s.상태().운영상태보호, s.상태().반응.운영장부보호, s.상태().반응.장부줄], [false, true, null]);
  assert.equal(지문(운영장부), 앞장부);
});

/** 모의 운영 뿌리(SYNK_ORIGIN_SHARED_ROOT) — 운영 상태 · 반응 장부 · SHIFT 원장 자리를 임시 폴더에 꾸민다(실제 운영 경로는 건드리지 않는다). */
function 모의운영(s) {
  const 뿌리 = s.p('운영뿌리');
  const 오리진 = path.join(뿌리, '.tmp', '오리진');
  const SHIFT = path.join(뿌리, 'docs', '오리진', '수집함', 'shift_state');
  fs.mkdirSync(오리진, { recursive: true });
  fs.mkdirSync(SHIFT, { recursive: true });
  const 상태 = path.join(오리진, '매일동기화_상태.json'), 장부 = path.join(오리진, '반응장부.jsonl');
  fs.writeFileSync(상태, `${JSON.stringify({ 판: 1, 실행때: '2026-12-01T00:00:00.000Z', 운영상태보호: false })}
`);
  fs.writeFileSync(장부, '');
  fs.writeFileSync(path.join(SHIFT, 'shift_state.sqlite'), '운영 원장 자리');
  const 정션 = s.p('운영가리킴');
  fs.symlinkSync(오리진, 정션, 'junction');
  const SHIFT정션 = s.p('SHIFT가리킴');
  fs.symlinkSync(SHIFT, SHIFT정션, 'junction');
  return { 뿌리, 오리진, SHIFT, 상태, 장부, 정션, SHIFT정션, 찍기: () => 폴더해시(뿌리) };
}

test('[검수 GA2] 임시 자료를 주면서 --상태 · --장부 · --SHIFT상태를 운영 파일 · 원장(또는 그것을 가리키는 정션)으로 주면 쓰기 전에 멈춘다', (t) => {
  const s = 준비(t);
  const 운 = 모의운영(s);
  const 앞 = 운.찍기(), 앞실제 = 지문(동기.기본상태());
  const 환경 = { SYNK_ORIGIN_SHARED_ROOT: 운.뿌리, SYNK_ORIGIN_BOARD_DIR: s.p('판'), SYNK_ORIGIN_INBOX_DIR: s.p('수집함') };
  const 임시상태 = ['--상태', s.p('출력', '상태.json')], 임시장부 = ['--장부', s.p('출력', '장부.jsonl')];
  const 경우 = [
    ['환경 판 + --상태 운영', 환경, ['--상태', 운.상태], /운영 상태 파일과 겹친다/],
    ['환경 판 + --상태 정션', 환경, ['--상태', path.join(운.정션, '매일동기화_상태.json')], /운영 상태 파일과 겹친다/],
    ['--판 + --상태 운영 폴더', { SYNK_ORIGIN_SHARED_ROOT: 운.뿌리 }, ['--판', s.p('판'), '--수집함', s.p('수집함'), '--상태', 운.상태], /운영 상태 파일과 겹친다/],
    ['환경 판 + --장부 운영', 환경, [...임시상태, '--장부', 운.장부], /운영 반응 장부와 겹친다/],
    ['--판 + --장부 정션', { SYNK_ORIGIN_SHARED_ROOT: 운.뿌리 }, ['--판', s.p('판'), '--수집함', s.p('수집함'), ...임시상태, '--장부', path.join(운.정션, '반응장부.jsonl')], /운영 반응 장부와 겹친다/],
    ['환경 판 + --SHIFT상태 운영', 환경, [...임시상태, ...임시장부, '--SHIFT상태', 운.SHIFT], /운영 SHIFT 원장 자리와 겹친다/],
    ['--판 + --SHIFT상태 정션', { SYNK_ORIGIN_SHARED_ROOT: 운.뿌리 }, ['--판', s.p('판'), '--수집함', s.p('수집함'), ...임시상태, ...임시장부, '--SHIFT상태', 운.SHIFT정션], /운영 SHIFT 원장 자리와 겹친다/],
    ['--SHIFT원천 + --SHIFT상태 운영 안', { SYNK_ORIGIN_SHARED_ROOT: 운.뿌리, SYNK_ORIGIN_BOARD_DIR: '', SYNK_ORIGIN_INBOX_DIR: '' }, [...임시상태, ...임시장부, '--SHIFT원천', s.p('shift원천'), '--SHIFT상태', path.join(운.SHIFT, '하위')], /운영 SHIFT 원장 자리와 겹친다/],
  ];
  for (const [이름, 더할환경, 인자, 글] of 경우) {
    const r = s.부름에(더할환경, ...인자, '--json');
    assert.equal(r.status, 2, `${이름}: ${r.stdout}`);
    assert.equal(r.stdout, '', `${이름}: 쓰기 전에 멈추지 않았다`);
    assert.match(r.stderr, 글, 이름);
    assert.deepEqual(운.찍기(), 앞, `${이름}: 모의 운영 자리가 바뀌었다`);
    assert.ok(!fs.existsSync(s.p('출력', '상태.json')) && !fs.existsSync(s.p('출력', '장부.jsonl')), `${이름}: 임시 출력을 썼다`);
  }
  assert.equal(지문(동기.기본상태()), 앞실제);
  // SHIFT단계를 바로 불러도 운영 원장 자리면 원장을 열기 전에 오류다(이 부름 동안만 모의 운영 뿌리를 환경에 준다)
  const 옛뿌리 = process.env.SYNK_ORIGIN_SHARED_ROOT;
  process.env.SYNK_ORIGIN_SHARED_ROOT = 운.뿌리;
  t.after(() => { if (옛뿌리 === undefined) delete process.env.SYNK_ORIGIN_SHARED_ROOT; else process.env.SYNK_ORIGIN_SHARED_ROOT = 옛뿌리; });
  return 동기.SHIFT단계({ 판: s.p('판'), SHIFT원천: s.p('shift원천'), SHIFT상태: 운.SHIFT정션 }, 지금).then((x) => {
    assert.equal(x.상태, '오류');
    assert.match(x.오류, /운영 SHIFT 원장 자리와 겹친다/);
    assert.deepEqual(운.찍기(), 앞);
  });
});

test('[검수 GA3] SYNK_ORIGIN_SERVER_COLLECT_DIR만 임시 스냅샷 자리로 줘도 운영 상태 · 장부 · SHIFT를 보호한다', (t) => {
  const s = 준비(t);
  const 운 = 모의운영(s);
  const 앞 = 운.찍기(), 앞실제 = 지문(동기.기본상태());
  // 판 · 수집함 환경을 비우고(저장소 문서는 읽기만 한다) 인자 없이, 원천만 환경으로 준다
  const r = s.부름에({ SYNK_ORIGIN_SHARED_ROOT: 운.뿌리, SYNK_ORIGIN_BOARD_DIR: '', SYNK_ORIGIN_INBOX_DIR: '', SYNK_ORIGIN_SERVER_COLLECT_DIR: s.p('원천') }, '--json');
  assert.notEqual(r.stdout, '', r.stderr);
  const v = JSON.parse(r.stdout);
  assert.deepEqual([v.운영상태보호, v.상태파일, v.반응.운영장부보호, v.shift.상태], [true, null, true, '건너뜀'], r.stderr);
  assert.deepEqual(운.찍기(), 앞, '모의 운영 상태 · 장부 · SHIFT 원장이 바뀌었다');
  assert.equal(지문(동기.기본상태()), 앞실제);
  // 공백만 준 환경 변수는 따로 준 자료가 아니다
  const 공백 = s.부름에({ SYNK_ORIGIN_SHARED_ROOT: 운.뿌리, SYNK_ORIGIN_SERVER_COLLECT_DIR: '   ', SYNK_ORIGIN_BOARD_DIR: s.p('판'), SYNK_ORIGIN_INBOX_DIR: '' }, '--json');
  assert.equal(JSON.parse(공백.stdout).운영상태보호, true, '판 환경이 있으면 여전히 보호한다');
});

test('[검수 GA1 · GA10] SYNK_ORIGIN_SHARED_ROOT를 모의 폴더로 줘도 실제 공용 작업본의 운영 상태 · 장부 · SHIFT 원장 출력은 쓰기 전에 멈춘다', (t) => {
  const s = 준비(t);
  const 운 = 모의운영(s);
  const 실제뿌리 = require('../tools/lib/공용작업본.js').공용작업본(path.join(__dirname, '..'));
  const 실제상태 = path.join(실제뿌리, '.tmp', '오리진', '매일동기화_상태.json');
  const 실제장부 = path.join(실제뿌리, '.tmp', '오리진', '반응장부.jsonl');
  const 실제SHIFT = path.join(실제뿌리, 'docs', '오리진', '수집함', 'shift_state');
  // 실제 파일은 읽기 전용 비교(stat)만 한다 — 거절이 쓰기 전에 일어나는지 지문으로 확인한다.
  const 앞 = [실제상태, 실제장부, 실제SHIFT].map(지문), 앞모의 = 운.찍기();
  const 환경 = { SYNK_ORIGIN_SHARED_ROOT: 운.뿌리, SYNK_ORIGIN_BOARD_DIR: s.p('판'), SYNK_ORIGIN_INBOX_DIR: s.p('수집함') };
  const 임시상태 = ['--상태', s.p('출력', '상태.json')], 임시장부 = ['--장부', s.p('출력', '장부.jsonl')];
  const 경우 = [
    ['임시 판 + --상태 실제 공용 작업본', ['--상태', 실제상태], /운영 상태 파일과 겹친다/],
    ['임시 판 + --장부 실제 공용 작업본', [...임시상태, '--장부', 실제장부], /운영 반응 장부와 겹친다/],
    ['임시 판 + --SHIFT상태 실제 공용 작업본', [...임시상태, ...임시장부, '--SHIFT상태', 실제SHIFT], /운영 SHIFT 원장 자리와 겹친다/],
  ];
  for (const [이름, 인자, 글] of 경우) {
    const r = s.부름에(환경, ...인자, '--json');
    assert.equal(r.status, 2, `${이름}: ${r.stdout}`);
    assert.equal(r.stdout, '', `${이름}: 쓰기 전에 멈추지 않았다`);
    assert.match(r.stderr, 글, 이름);
    assert.deepEqual([실제상태, 실제장부, 실제SHIFT].map(지문), 앞, `${이름}: 실제 운영 자리가 바뀌었다`);
    assert.deepEqual(운.찍기(), 앞모의, `${이름}: 모의 운영 자리가 바뀌었다`);
    assert.ok(!fs.existsSync(s.p('출력', '상태.json')) && !fs.existsSync(s.p('출력', '장부.jsonl')), `${이름}: 임시 출력을 썼다`);
  }
});

test('경로 충돌: 쓸 파일이 읽는 자료와 같거나 그 폴더 안이면 아무것도 쓰지 않고 끝 코드 2다', (t) => {
  const s = 준비(t);
  fs.writeFileSync(s.p('급증.json'), 'null');
  fs.writeFileSync(s.p('남.md'), '# 남의 문서\n');
  fs.linkSync(s.p('요약.json'), s.p('요약링크.json'));
  const 찍기 = () => 폴더해시(s.p());
  const 앞 = 찍기();
  const 장부 = ['--장부', s.p('출력', '장부.jsonl')];
  for (const f of ['출력/장부.jsonl', '요약.json', '출력/../요약.json', '요약링크.json', '하루.jsonl', '급증.json', '행동목록.json', '걸주소.json', '판', '원천', '수집함', '수집함/ACADEMY.jsonl', '수집함/새.json', '판/261204-ACADEMY-x.md', '원천/결정장부.json', '출력', '남.md']) {
    const r = s.부름(...s.자료, ...장부, '--상태', s.p(f));
    assert.equal(r.status, 2, f);
    assert.match(r.stderr, /멈췄다|폴더다|덮지 않았다/, f);
    assert.deepEqual(찍기(), 앞, f);
  }
  for (const f of ['요약.json', '수집함/새.jsonl', '판/새.jsonl']) {
    assert.equal(s.부름(...s.자료, '--장부', s.p(f), '--상태', s.p('출력', '상태.json')).status, 2, f);
    assert.deepEqual(찍기(), 앞, f);
  }
});

test('--장부미갱신이면 장부를 쓰지 않고, 틀린 인자면 아무것도 쓰지 않는다', (t) => {
  const s = 준비(t);
  assert.equal(s.부름(...s.자료, ...s.쓰기, '--장부미갱신').status, 0);
  assert.equal(s.상태().반응.장부줄, null);
  assert.deepEqual(fs.readdirSync(s.p('출력')), ['상태.json']);
  assert.equal(s.부름(...s.자료, ...s.쓰기, '--최소점수', '71', '--장부미갱신').status, 0);
  assert.equal(s.상태().수집.유입예정, 0);
  const 앞 = 폴더해시(s.p());
  for (const 나쁜 of [['--실행'], ['--모름'], ['엉뚱'], ['--json', '--json'], ['--최소점수', '101'], ['--최소점수', '-1'], ['--최소점수', '1.5'], ['--최소점수'], ['--id', 'x']]) {
    const r = s.부름(...s.자료, ...s.쓰기, ...나쁜);
    assert.equal(r.status, 2, 나쁜.join(' '));
    assert.notEqual(r.stderr, '');
  }
  assert.deepEqual(폴더해시(s.p()), 앞);
  assert.throws(() => 동기.인자읽기(['--상태']), (e) => e.코드 === 2);
  assert.equal(동기.인자읽기(['--최소점수', '100']).최소점수, 100);
});

test('쓸 자리 보호: 기본 폴더 · 남의 파일 · 서로 겹치는 자리 · 폴더는 쓰기 전에 거절한다', (t) => {
  const s = 준비(t);
  fs.writeFileSync(s.p('빈칸.jsonl'), ' \n\n');
  fs.writeFileSync(s.p('영.jsonl'), '');
  fs.writeFileSync(s.p('남.md'), '# 남의 문서\n');
  fs.mkdirSync(s.p('폴더'));
  fs.mkdirSync(s.p('잠금폴더.jsonl.lock'));
  fs.mkdirSync(s.p('상태잠금.json.lock'));
  const 저장소 = path.join(__dirname, '..');
  fs.symlinkSync(path.join(저장소, 'docs'), s.p('문서링크'), 'junction');
  const 앞 = 폴더해시(s.p());
  const 밖 = [];
  const 거절 = (장부, 상태) => {
    const r = s.부름(...s.자료, '--장부', 장부, '--상태', 상태);
    assert.equal(r.status, 2, `${장부} ${상태}`);
    assert.match(r.stderr, /멈췄다|폴더다|덮지 않았다/, `${장부} ${상태}`);
    assert.deepEqual(폴더해시(s.p()), 앞, `${장부} ${상태}`);
  };
  const 상태 = s.p('출력', '상태.json'), 장부 = s.p('출력', '장부.jsonl');
  // 저장소의 docs/오리진/수집함 · 판은 기록 전용 경로라 자식 명령 인자로 넘기지 않는다(ci읽기대조 ②) — 그 둘은 docs 규칙이 덮고,
  // 판 · 수집함 규칙 자체는 아래 기본 판 자리(SYNK_ORIGIN_BOARD_DIR)와 「경로 충돌」 시험의 --판 · --수집함이 잰다.
  for (const 안 of ['docs/오리진', 'docs', 'tools', 'tests']) {
    const f = path.join(저장소, 안, '없는-시험-장부.jsonl');
    밖.push(f);
    거절(f, 상태);
    거절(장부, f);
  }
  {
    fs.mkdirSync(s.p('기본판'));
    fs.mkdirSync(s.p('기본수집함'));
    const 앞기본 = 폴더해시(s.p());
    for (const [환경키, 폴더명, 문구] of [['SYNK_ORIGIN_BOARD_DIR', '기본판', /판 폴더와 겹친다/], ['SYNK_ORIGIN_INBOX_DIR', '기본수집함', /수집함 폴더와 겹친다/]]) {
      const f = s.p(폴더명, '없는-시험-장부.jsonl');
      for (const [장부자리, 상태자리] of [[f, 상태], [장부, f]]) {
        const r = s.부름에({ [환경키]: s.p(폴더명) }, ...s.자료, '--장부', 장부자리, '--상태', 상태자리);
        assert.equal(r.status, 2, `${폴더명} ${장부자리} ${상태자리}`);
        assert.match(r.stderr, 문구, r.stderr);
        assert.deepEqual(폴더해시(s.p()), 앞기본);
      }
    }
    fs.rmdirSync(s.p('기본판'));
    fs.rmdirSync(s.p('기본수집함'));
  }
  거절(s.p('문서링크', '없는-시험-장부.jsonl'), 상태);
  거절(장부, path.join(path.dirname(동기.기본상태()), '수집서버', '없는-시험-상태.json'));
  for (const f of ['빈칸.jsonl', '영.jsonl', '남.md', '폴더']) 거절(s.p(f), 상태);
  거절(s.p('잠금폴더.jsonl'), 상태);
  거절(장부, s.p('상태잠금.json'));
  거절(s.p('out.jsonl'), s.p('out.jsonl.lock'));
  거절(s.p('out.jsonl.lock'), s.p('out.jsonl'));
  거절(s.p('out'), s.p('out', 'state.json'));
  거절(s.p('out', '장부.jsonl'), s.p('out'));
  거절(s.p('out'), s.p('out.lock', 'state.json'));
  거절(장부, 장부);
  for (const f of 밖) assert.equal(fs.lstatSync(f, { throwIfNoEntry: false }), undefined, f);
});

test('방문 요약: 파일이 없으면 정상이고, 있는데 깨졌거나 필수 칸이 빠졌으면 오류다', (t) => {
  const s = 준비(t);
  for (const 글 of ['{깨짐', '', JSON.stringify({ 판: 99 }), JSON.stringify({ 판: 1 }), JSON.stringify({ 판: 1, 만든때: '2026-12-12T01:00:00Z', 방문: [], 행동: [] })]) {
    fs.writeFileSync(s.p('요약.json'), 글);
    assert.equal(s.부름(...s.자료, ...s.쓰기).status, 2, 글);
    assert.deepEqual([s.상태().반응.상태, s.상태().반응.오류, s.상태().수집.상태], ['오류', '방문 요약 파일이 손상되었거나 읽을 수 없다', '정상'], 글);
  }
  fs.rmSync(s.p('요약.json'));
  const 자료 = s.자료.filter((x, i, a) => x !== '--요약' && a[i - 1] !== '--요약');
  const r = s.부름(...자료, '--상태', s.p('출력', '상태.json'));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([s.상태().반응.상태, s.상태().반응.요약읽음], ['정상', false]);
});

test('실행 도중 상태 자리에 생긴 다른 파일은 덮어쓰지 않고 멈춘다', async (t) => {
  const s = 준비(t);
  const 원래 = 수집연계.동기화;
  t.after(() => { 수집연계.동기화 = 원래; });
  const 옵션 = Object.fromEntries([...Array(s.자료.length / 2).keys()].map((i) => [s.자료[i * 2].slice(2), s.자료[i * 2 + 1]]));
  fs.writeFileSync(옵션.급증, 'null');
  const 상태경로 = s.p('출력', '끼어든.json');
  수집연계.동기화 = async (o) => {
    fs.writeFileSync(상태경로, '# 실행 중 다른 쪽이 만든 문서\n');
    return 원래(o);
  };
  await assert.rejects(() => 동기.동기화하기({ ...옵션, 상태: 상태경로, 장부미갱신: true, 현재ms: 지금 }), /상태 파일이 아닌 파일이라 덮지 않았다/);
  assert.equal(fs.readFileSync(상태경로, 'utf8'), '# 실행 중 다른 쪽이 만든 문서\n');
});

test('수집 시점: 두 읽기의 순번이 다르면 한 번 더 읽고, 그래도 다르면 섞지 않는다', async (t) => {
  const s = 준비(t);
  const 원래 = { 동기화: 수집연계.동기화, 요약: 수집연계.요약 };
  t.after(() => Object.assign(수집연계, 원래));
  const 옵션 = Object.fromEntries([...Array(s.자료.length / 2).keys()].map((i) => [s.자료[i * 2].slice(2), s.자료[i * 2 + 1]]));
  fs.writeFileSync(옵션.급증, 'null');
  for (const [다른번, 상태] of [[0, '정상'], [1, '정상'], [2, '오류']]) {
    let 번 = 0;
    const 판들 = [];
    수집연계.동기화 = async (o) => { 판들.push(o.판); return 원래.동기화(o); };
    수집연계.요약 = async (o) => { 판들.push(o.판); const r = await 원래.요약(o); 번 += 1; return 번 <= 다른번 ? { ...r, 최신순번: 2 } : r; };
    const v = await 동기.동기화하기({ ...옵션, 현재ms: 지금 });
    assert.equal(v.수집.상태, 상태, `${다른번}번 다름 ${v.수집.오류}`);
    if (상태 === '오류') assert.deepEqual([v.수집, 동기.끝코드(v)], [{ 상태: '오류', 오류: '스냅샷을 읽는 도중 원천이 바뀌었다' }, 2]);
    assert.equal(번, Math.min(다른번 + 1, 2));
    assert.ok(판들.every((x) => x === path.resolve(옵션.판)));
  }
});

test('상태 파일 교체 재시도(EBUSY) 도중 생긴 다른 파일은 덮어쓰지 않고 임시 파일도 치운다', async (t) => {
  const s = 준비(t);
  const 원래rename = fs.renameSync;
  t.after(() => { fs.renameSync = 원래rename; });
  const 옵션 = Object.fromEntries([...Array(s.자료.length / 2).keys()].map((i) => [s.자료[i * 2].slice(2), s.자료[i * 2 + 1]]));
  fs.writeFileSync(옵션.급증, 'null');
  const 상태경로 = s.p('출력', '재시도.json');
  fs.mkdirSync(path.dirname(상태경로), { recursive: true });
  fs.writeFileSync(상태경로, JSON.stringify({ 판: 1, 실행때: '2026-12-11T00:00:00.000Z', 운영상태보호: false }));
  let 첫시도 = true;
  fs.renameSync = (from, to) => {
    if (첫시도 && path.resolve(to) === path.resolve(상태경로)) {
      첫시도 = false;
      fs.writeFileSync(상태경로, '# EBUSY 사이 끼어든 남의 파일\n');
      throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    }
    return 원래rename(from, to);
  };
  await assert.rejects(() => 동기.동기화하기({ ...옵션, 상태: 상태경로, 장부미갱신: true, 현재ms: 지금 }), /상태 파일이 아닌 파일이라 덮지 않았다/);
  assert.equal(fs.readFileSync(상태경로, 'utf8'), '# EBUSY 사이 끼어든 남의 파일\n');
  assert.deepEqual(fs.readdirSync(s.p('출력')).filter((f) => f.endsWith('.tmp')), []);
});

test('최초 상태 파일 임시 쓰기 사이 다른 파일이 생기거나 쓰기가 실패해도 덮지 않고 .tmp를 치운다', async (t) => {
  const s = 준비(t);
  const 원래write = fs.writeFileSync;
  t.after(() => { fs.writeFileSync = 원래write; });
  const 옵션 = Object.fromEntries([...Array(s.자료.length / 2).keys()].map((i) => [s.자료[i * 2].slice(2), s.자료[i * 2 + 1]]));
  fs.writeFileSync(옵션.급증, 'null');
  const 첫경로 = s.p('출력', '최초충돌.json');
  fs.writeFileSync = function (file, data, opt) {
    원래write.call(this, file, data, opt);
    if (typeof file === 'string' && file.startsWith(`${첫경로}.`) && file.endsWith('.tmp')) {
      원래write.call(this, 첫경로, '# 임시 쓰기 사이 끼어든 남의 파일\n');
    }
  };
  await assert.rejects(() => 동기.동기화하기({ ...옵션, 상태: 첫경로, 장부미갱신: true, 현재ms: 지금 }), /상태 파일이 아닌 파일이라 덮지 않았다/);
  assert.equal(원래write && fs.readFileSync(첫경로, 'utf8'), '# 임시 쓰기 사이 끼어든 남의 파일\n');
  assert.deepEqual(fs.readdirSync(s.p('출력')).filter((f) => f.endsWith('.tmp')), []);

  const 실패경로 = s.p('출력', '용량부족.json');
  fs.writeFileSync = function (file, data, opt) {
    if (typeof file === 'string' && file.startsWith(`${실패경로}.`) && file.endsWith('.tmp')) {
      원래write.call(this, file, '{반쪽', 'utf8');
      throw Object.assign(new Error('no space'), { code: 'ENOSPC' });
    }
    return 원래write.call(this, file, data, opt);
  };
  await assert.rejects(() => 동기.동기화하기({ ...옵션, 상태: 실패경로, 장부미갱신: true, 현재ms: 지금 }), /no space/);
  assert.equal(fs.existsSync(실패경로), false);
  assert.deepEqual(fs.readdirSync(s.p('출력')).filter((f) => f.endsWith('.tmp')), []);
});

test('방문 요약은 한 번만 읽어 검증한 값 그대로 판정에 쓴다(두 번 읽기 불일치 없음)', async (t) => {
  const s = 준비(t);
  const 요약도구 = require('../tools/사이트방문/요약.js');
  const 원래요약읽기 = 요약도구.요약읽기;
  const 원래read = fs.readFileSync;
  t.after(() => { 요약도구.요약읽기 = 원래요약읽기; fs.readFileSync = 원래read; });
  const 옵션 = Object.fromEntries([...Array(s.자료.length / 2).keys()].map((i) => [s.자료[i * 2].slice(2), s.자료[i * 2 + 1]]));
  fs.writeFileSync(옵션.급증, 'null');
  let 요약읽은수 = 0;
  요약도구.요약읽기 = () => { throw new Error('요약읽기가 두 번 불리면 안 된다'); };
  fs.readFileSync = function (...args) {
    if (typeof args[0] === 'string' && path.resolve(args[0]) === path.resolve(옵션.요약)) {
      요약읽은수 += 1;
      if (요약읽은수 >= 2) return JSON.stringify({ 판: 1, 만든때: '2026-12-12T01:00:00Z', 방문: [], 행동: [] });
    }
    return 원래read.apply(this, args);
  };
  const v = await 동기.동기화하기({ ...옵션, 상태: s.p('출력', '단일읽기.json'), 장부미갱신: true, 현재ms: 지금 });
  assert.equal(v.반응.상태, '정상');
  assert.equal(v.반응.요약읽음, true);
  assert.equal(요약읽은수, 1);
});

test('[r2 P2-5] shift점검: 오늘 SHIFT_줄.jsonl을 적재하고 만기 점검까지 돌리며(같은 날 같은 원천은 한 번만), 원천 · 원장이 없으면 건너뜀 0건, 자료만 주면 운영 원장을 건드리지 않는다', (t) => {
  const s = 준비(t);
  const SHIFT상태 = s.p('shift_state'), SHIFT원천 = s.p('shift원천');
  // 기존 호출(자료만, --SHIFT상태 없음)은 운영 SHIFT 원장을 건드리지 않고 건너뛴다
  const 앞 = s.부름(...s.자료, ...s.쓰기, '--json');
  assert.equal(앞.status, 0, 앞.stderr);
  assert.deepEqual([JSON.parse(앞.stdout).shift.상태, JSON.parse(앞.stdout).shift.적재, JSON.parse(앞.stdout).shift.점검], ['건너뜀', 0, 0]);
  // 원천도 원장도 없으면 오류 없이 건너뜀
  const 빈 = s.부름(...s.자료, ...s.쓰기, '--SHIFT상태', SHIFT상태, '--SHIFT원천', SHIFT원천, '--json');
  assert.equal(빈.status, 0, 빈.stderr);
  assert.equal(JSON.parse(빈.stdout).shift.상태, '건너뜀');
  assert.ok(!fs.existsSync(path.join(SHIFT상태, 'shift_state.sqlite')), '원천이 없으면 원장을 만들지 않는다');
  // 오늘(2026-12-12) 원천: 열흘 전 발견된 신호 둘 → 적재 뒤 같은 실행의 만기 점검이 D10 만기를 본다.
  // r3 P1-A: 관측 자료가 없으면 D10을 「관측 불가」로 확정(고유 키 소진)하지 않고 관측대기 건수만 보고한다.
  fs.mkdirSync(path.join(SHIFT원천, '2026-12-12'), { recursive: true });
  const 신호 = (n) => ({ 종류: '신호', 제목: `숏폼 도구 ${n}`, url: `https://tool${n}.example.com/?token=SECRET${n}`, discovered_at: '2026-12-02', first_published_at: '2026-12-02', 출처: '레딧', 본문: `원문 본문 leak${n}` });
  fs.writeFileSync(path.join(SHIFT원천, '2026-12-12', 'SHIFT_줄.jsonl'), [신호(1), 신호(2)].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const 첫 = s.부름(...s.자료, ...s.쓰기, '--SHIFT상태', SHIFT상태, '--SHIFT원천', SHIFT원천, '--json');
  assert.equal(첫.status, 0, 첫.stderr);
  const c = JSON.parse(첫.stdout).shift;
  assert.deepEqual([c.상태, c.날, c.적재, c.적재요약.신호새로, c.점검, c.관측대기], ['정상', '2026-12-12', 2, 2, 0, 2], JSON.stringify(c));
  assert.deepEqual(s.상태().shift, c, '상태 파일에도 같은 결과가 남는다');
  assert.ok(!/SECRET|leak\d/.test(첫.stdout), '결과에 원문 · 비밀이 새지 않는다');
  // 다시 돌려도 같은 원천을 두 번 들이지 않고(전재 부풀림 없음), 판정도 겹치지 않는다
  const 둘 = s.부름(...s.자료, ...s.쓰기, '--SHIFT상태', SHIFT상태, '--SHIFT원천', SHIFT원천, '--json');
  assert.equal(둘.status, 0, 둘.stderr);
  assert.deepEqual([JSON.parse(둘.stdout).shift.적재, JSON.parse(둘.stdout).shift.점검], [0, 0]);
  assert.match(JSON.parse(둘.stdout).shift.까닭, /이미 적재/);
  const 적 = require('../tools/SHIFT적재분류.js');
  assert.ok([...적.뷰짓기(SHIFT상태).신호.values()].every((x) => x.전재수 === 0));
  const 글 = s.부름(...s.자료, ...s.쓰기, '--SHIFT상태', SHIFT상태, '--SHIFT원천', SHIFT원천);
  assert.match(글.stdout, /SHIFT 점검: 적재 0줄, 만기 처리 0건, 관측대기 2건/);
  // 원장이 깨지면 SHIFT만 오류로 남고 다른 단계는 정상, 끝 코드 2
  fs.writeFileSync(path.join(SHIFT상태, 'shift_state.sqlite'), 'not a database');
  fs.rmSync(path.join(SHIFT상태, 'shift_state.sqlite-wal'), { force: true }); fs.rmSync(path.join(SHIFT상태, 'shift_state.sqlite-shm'), { force: true });
  const 깨짐 = s.부름(...s.자료, ...s.쓰기, '--SHIFT상태', SHIFT상태, '--SHIFT원천', SHIFT원천, '--json');
  assert.equal(깨짐.status, 2);
  const v = JSON.parse(깨짐.stdout);
  assert.deepEqual([v.반응.상태, v.수집.상태, v.shift.상태], ['정상', '정상', '오류']);
  assert.equal(동기.끝코드({ 반응: { 상태: '정상' }, 수집: { 상태: '정상' } }), 0, 'shift 칸이 없는 옛 결과도 받는다');
});

test('[r3 P2-5] shift점검: 어제 · 오늘 두 날을 훑어 실행 뒤에 생긴 어제 파일도 한 번만 적재하고, 적재 기록은 shift_state.sqlite의 ingested_files(sha256)에 남는다', (t) => {
  const s = 준비(t);
  const SHIFT상태 = s.p('shift_state'), SHIFT원천 = s.p('shift원천');
  const 신호 = (n) => ({ 종류: '신호', 제목: `늦게 온 숏폼 도구 ${n}`, url: `https://late${n}.example.com/`, discovered_at: '2026-12-10', first_published_at: '2026-12-10', 출처: '레딧' });
  const 쓰기 = (날, xs) => { fs.mkdirSync(path.join(SHIFT원천, 날), { recursive: true }); fs.writeFileSync(path.join(SHIFT원천, 날, 'SHIFT_줄.jsonl'), xs.map((x) => JSON.stringify(x)).join('\n') + '\n'); };
  const 돌림 = () => { const r = s.부름(...s.자료, ...s.쓰기, '--SHIFT상태', SHIFT상태, '--SHIFT원천', SHIFT원천, '--json'); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout).shift; };
  쓰기('2026-12-12', [신호(1)]);
  const 첫 = 돌림();
  assert.deepEqual([첫.적재, 첫.적재파일], [1, ['2026-12-12']], JSON.stringify(첫));
  // 앞 실행 뒤에 어제(12-11) 폴더에 늦게 생긴 파일 — 다음 실행이 놓치지 않는다.
  쓰기('2026-12-11', [신호(2)]);
  const 둘 = 돌림();
  assert.deepEqual([둘.적재, 둘.적재파일], [1, ['2026-12-11']], JSON.stringify(둘));
  const 셋 = 돌림();
  assert.equal(셋.적재, 0);
  assert.match(셋.까닭, /2026-12-11 원천은 이미 적재했다/);
  assert.match(셋.까닭, /2026-12-12 원천은 이미 적재했다/);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(SHIFT상태, 'shift_state.sqlite'));
  try {
    const 행 = db.prepare('SELECT file_key, sha256 FROM ingested_files ORDER BY file_key').all();
    assert.deepEqual(행.map((r) => r.file_key), ['2026-12-11/SHIFT_줄.jsonl', '2026-12-12/SHIFT_줄.jsonl']);
    assert.ok(행.every((r) => /^[0-9a-f]{64}$/.test(r.sha256)));
  } finally { db.close(); }
  const 적 = require('../tools/SHIFT적재분류.js');
  const 사건 = 적.줄읽기(path.join(SHIFT상태, 'signals.jsonl'));
  assert.equal(사건.filter((e) => e.ev === 'registered').length, 2);
  assert.equal(사건.filter((e) => e.ev === 'repost').length, 0, '같은 파일을 다시 적재해 전재가 늘었다');
  // 관측 자료가 없으니 D10 만기(12-10 + 10일)는 아직 아니고, 소진된 판정도 없다.
  assert.equal(사건.filter((e) => e.ev === 'check').length, 0);
});

test('[r4 P2-4] shift점검: SHIFT_줄.jsonl은 한 번 읽은 같은 버퍼로 sha256과 파싱을 함께 해, 읽은 직후 파일이 바뀌어도 해시와 적재 내용이 어긋나지 않는다', (t) => {
  const s = 준비(t);
  const SHIFT상태 = s.p('shift_state'), SHIFT원천 = s.p('shift원천');
  const 신호 = (n) => ({ 종류: '신호', 제목: `버퍼 시험 도구 ${n}`, url: `https://buf${n}.example.com/`, discovered_at: '2026-12-12', first_published_at: '2026-12-12', 출처: '레딧' });
  const 파일 = path.join(SHIFT원천, '2026-12-12', 'SHIFT_줄.jsonl');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 처음 = [신호(1)].map((x) => JSON.stringify(x)).join('\n') + '\n';
  fs.writeFileSync(파일, 처음);
  // 원천 파일을 처음 읽는 순간 다른 내용(신호 2건)으로 바꾼다 — 해시와 파싱 사이의 경합을 흉내 낸다.
  const 끼움 = s.p('race-preload.js');
  fs.writeFileSync(끼움, `const fs = require('fs'); const 원래 = fs.readFileSync; let 함 = false;
fs.readFileSync = function (p, ...a) { const r = 원래.call(fs, p, ...a); if (!함 && String(p).endsWith('SHIFT_줄.jsonl')) { 함 = true; fs.writeFileSync(p, ${JSON.stringify([신호(2), 신호(3)].map((x) => JSON.stringify(x)).join('\n') + '\n')}); } return r; };`);
  const 앞 = process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS = `${앞 ? `${앞} ` : ''}--require ${JSON.stringify(끼움)}`;
  let r;
  try { r = s.부름(...s.자료, ...s.쓰기, '--SHIFT상태', SHIFT상태, '--SHIFT원천', SHIFT원천, '--json'); } finally { if (앞 === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = 앞; }
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).shift.적재, 1, '해시를 낸 버퍼와 다른(바뀐) 내용을 적재했다');
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(SHIFT상태, 'shift_state.sqlite'));
  try {
    assert.equal(db.prepare('SELECT sha256 FROM ingested_files').get().sha256, crypto.createHash('sha256').update(처음).digest('hex'));
  } finally { db.close(); }
  const 적 = require('../tools/SHIFT적재분류.js');
  assert.deepEqual(적.줄읽기(path.join(SHIFT상태, 'signals.jsonl')).filter((e) => e.ev === 'registered').map((e) => e.신호.제목), ['버퍼 시험 도구 1']);
});

/** 이 시험 동안만 process.env를 바꾸고 끝나면 되돌린다(SHIFT단계를 바로 부르는 시험용). */
function 환경바꿈(t, 값들) {
  const 옛 = {};
  for (const [k, v] of Object.entries(값들)) { 옛[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  t.after(() => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
}
const SHIFT환경비움 = { SYNK_ORIGIN_BOARD_DIR: undefined, SYNK_ORIGIN_INBOX_DIR: undefined, SYNK_ORIGIN_SERVER_COLLECT_DIR: undefined, SYNK_SHIFT_STATE_DIR: undefined, SYNK_ORIGIN_WORKTREE_ROOT: undefined, SYNK_ORIGIN_SHARED_ROOT: undefined };
const SHIFT임시줄 = (폴더) => {
  fs.mkdirSync(path.join(폴더, '2026-12-12'), { recursive: true });
  fs.writeFileSync(path.join(폴더, '2026-12-12', 'SHIFT_줄.jsonl'), `${JSON.stringify({ 종류: '신호', 제목: '임시 신호', url: 'https://tmp.example.com/', discovered_at: '2026-12-12', first_published_at: '2026-12-12', 출처: '레딧', 본문: '임시' })}\n`);
};

test('[Fable P1-1] --SHIFT원천만 주고 --SHIFT상태가 없으면 기본으로 골라진 운영 SHIFT 원장에 임시 줄을 적재하지 않고 건너뛴다', async (t) => {
  const s = 준비(t);
  const 운영원장 = s.p('모의운영SHIFT');
  fs.mkdirSync(운영원장, { recursive: true });
  fs.writeFileSync(path.join(운영원장, 'shift_state.sqlite'), '운영 원장 자리');
  SHIFT임시줄(s.p('shift원천'));
  환경바꿈(t, { ...SHIFT환경비움, SYNK_SHIFT_STATE_DIR: 운영원장 });
  const 앞 = 폴더해시(운영원장);
  const x = await 동기.SHIFT단계({ SHIFT원천: s.p('shift원천') }, 지금);
  assert.deepEqual([x.상태, x.적재, x.점검], ['건너뜀', 0, 0], JSON.stringify(x));
  assert.deepEqual(폴더해시(운영원장), 앞, '운영 SHIFT 원장(모의)이 바뀌었다');
  // 같은 자리를 --SHIFT상태로 명시하면 오류로 멈춘다
  const y = await 동기.SHIFT단계({ SHIFT원천: s.p('shift원천'), SHIFT상태: 운영원장 }, 지금);
  assert.equal(y.상태, '오류');
  assert.match(y.오류, /운영 SHIFT 원장 자리와 겹친다/);
  assert.deepEqual(폴더해시(운영원장), 앞);
  // 임시 원장 자리를 명시하면 그대로 적재한다(보호가 정상 임시 실행을 막지 않는다)
  const z = await 동기.SHIFT단계({ SHIFT원천: s.p('shift원천'), SHIFT상태: s.p('임시원장') }, 지금);
  assert.deepEqual([z.상태, z.적재], ['정상', 1], JSON.stringify(z));
});

test('[검수 GA1] --SHIFT원천에 기본 운영 원천과 같은 경로를 명시하면 건너뛰지 않고 정상 실행하고, 다른 임시 원천을 명시하면 여전히 건너뛴다', async (t) => {
  const s = 준비(t);
  // 기본으로 골라지는 운영 원장은 모의 폴더(SYNK_SHIFT_STATE_DIR)로 격리한다 — 실제 운영 원장 · 원천에는 쓰지 않는다.
  const 운영원장 = s.p('모의운영SHIFT');
  fs.mkdirSync(운영원장, { recursive: true });
  fs.writeFileSync(path.join(운영원장, 'opportunities.jsonl'), '');
  환경바꿈(t, { ...SHIFT환경비움, SYNK_SHIFT_STATE_DIR: 운영원장 });
  const 실제뿌리 = require('../tools/lib/공용작업본.js').공용작업본(path.join(__dirname, '..'));
  const 운영원천 = path.join(실제뿌리, '.tmp', '수집', '오리진');
  const 실제SHIFT = path.join(실제뿌리, 'docs', '오리진', '수집함', 'shift_state');
  const 원천찍기 = () => (fs.existsSync(운영원천) ? 폴더해시(운영원천) : null);
  const 앞원천 = 원천찍기(), 앞실제 = 지문(실제SHIFT);
  // (가) 운영 원천과 같은 경로(끝 구분자 · 대소문자가 달라도 실제 경로로 판정)를 명시하면 정상 실행
  for (const 원천 of [운영원천, `${운영원천}${path.sep}`, process.platform === 'win32' ? 운영원천.toUpperCase() : 운영원천]) {
    const x = await 동기.SHIFT단계({ SHIFT원천: 원천 }, 지금);
    assert.equal(x.상태, '정상', JSON.stringify(x));
    assert.doesNotMatch(String(x.까닭 || ''), /운영과 다른 자료/);
  }
  // (나) 다른 임시 원천을 명시하면 여전히 운영 원장을 건드리지 않고 건너뛴다
  SHIFT임시줄(s.p('shift원천'));
  const 앞원장 = 폴더해시(운영원장);
  const y = await 동기.SHIFT단계({ SHIFT원천: s.p('shift원천') }, 지금);
  assert.deepEqual([y.상태, y.적재, y.점검], ['건너뜀', 0, 0], JSON.stringify(y));
  assert.match(y.까닭, /운영과 다른 자료/);
  assert.deepEqual(폴더해시(운영원장), 앞원장, '임시 원천이 모의 운영 원장에 적재되었다');
  assert.deepEqual(원천찍기(), 앞원천, '실제 운영 원천이 바뀌었다');
  assert.equal(지문(실제SHIFT), 앞실제, '실제 공용 작업본의 SHIFT 원장이 바뀌었다');
});

test('[Fable P1-2] SYNK_ORIGIN_SHARED_ROOT만 모의 뿌리로 주면 기본으로 골라진 원장 자리가 운영 원장과 겹칠 때 모의 원천을 적재하지 않고 건너뛴다', async (t) => {
  const s = 준비(t);
  const 운 = 모의운영(s);
  SHIFT임시줄(path.join(운.뿌리, '.tmp', '수집', '오리진'));
  const 실제뿌리 = require('../tools/lib/공용작업본.js').공용작업본(path.join(__dirname, '..'));
  const 실제SHIFT = path.join(실제뿌리, 'docs', '오리진', '수집함', 'shift_state');
  const 앞실제 = 지문(실제SHIFT), 앞모의 = 운.찍기();
  // (가) 원장 있는 기본 후보가 모의 운영 원장일 때
  환경바꿈(t, { ...SHIFT환경비움, SYNK_ORIGIN_SHARED_ROOT: 운.뿌리 });
  const x = await 동기.SHIFT단계({}, 지금);
  assert.deepEqual([x.상태, x.적재, x.점검], ['건너뜀', 0, 0], JSON.stringify(x));
  assert.deepEqual(운.찍기(), 앞모의, '모의 운영 원장에 모의 원천을 적재했다');
  // (나) 현재작업본이 원장 있는 공용 작업본(대역)일 때: 그 원장이 기본으로 골라져도 쓰지 않는다
  const 작업본 = s.p('원장있는작업본');
  const 작업본원장 = path.join(작업본, 'docs', '오리진', '수집함', 'shift_state');
  fs.mkdirSync(작업본원장, { recursive: true });
  fs.writeFileSync(path.join(작업본원장, 'opportunities.jsonl'), '');
  process.env.SYNK_ORIGIN_WORKTREE_ROOT = 작업본;
  assert.equal(path.resolve(require('../tools/SHIFT적재분류.js').기본상태폴더(process.env)), path.resolve(작업본원장), '기본 자리가 원장 있는 작업본으로 골라진다');
  const 앞작업본 = 폴더해시(작업본원장);
  const y = await 동기.SHIFT단계({}, 지금);
  assert.deepEqual([y.상태, y.적재, y.점검], ['건너뜀', 0, 0], JSON.stringify(y));
  assert.deepEqual(폴더해시(작업본원장), 앞작업본);
  assert.deepEqual(운.찍기(), 앞모의);
  assert.equal(지문(실제SHIFT), 앞실제, '실제 공용 작업본의 SHIFT 원장이 바뀌었다');
});

test('기본 일일 명령에서 14일을 채운 뒤 한 번의 후속키를 만들고 다음 날도 같은 판정을 보존한다', t => {
  const s = 준비(t);
  const f = s.p('판', '261204-ACADEMY-x.md');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('## 재는 값', '## 재는 값\n\n- 14일 목표: 방문 20회 이상, 전환율 20% 이상'));
  let 키 = null;
  for (const [언제, 수] of [['2026-12-23T23:59:59Z', 0], ['2026-12-24T00:00:00Z', 1], ['2026-12-25T00:00:00Z', 1]]) {
    const 집계때 = new Date(Date.parse(언제) - 3600000).toISOString();
    const 날마다 = Array.from({ length: 14 }, (_, i) => ({ 날: '2026-12-' + (10 + i), 방문: 5, 핵심행동: 2, 한도초과: 0 }));
    fs.writeFileSync(s.p('요약.json'), JSON.stringify({ 판: 1, 만든때: 집계때, 방문: { 상태: '됨', 받은때: 집계때 }, 행동: { 상태: '됨', 받은때: 집계때, 화면별: [{ 쪽, 첫집계날: '2026-12-10', 날마다 }] } }));
    const r = s.부름에({ SYNK_ORIGIN_BOARD_NOW: String(Date.parse(언제)) }, ...s.자료, ...s.쓰기, '--json');
    assert.equal(r.status, 0, r.stderr);
    const 결과 = s.상태().반응.성과;
    assert.equal(결과.후속수, 수, JSON.stringify(결과.화면));
    if (!수) assert.equal(결과.화면[0].상태, '관찰 중');
    if (수) {
      const [화면] = 결과.화면;
      assert.deepEqual([화면.담당, 화면.방문, 화면.행동, 화면.상태], ['LIFE', 70, 28, '확장']);
      assert.ok(화면.후속키);
      키 ??= 화면.후속키;
      assert.equal(화면.후속키, 키);
    }
  }
});

test('방문만 받은 첫날과 판에 실제로 기록한 수정 통과를 집계한다', t => {
  const s = 준비(t), f = s.p('판', '261204-ACADEMY-x.md');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('- 2026-12-10 09:00 구현: 반영됨',
    '- 2026-12-09 09:00 구현: 검수중\n- 2026-12-10 09:00 검수: 반영됨 — 검수 「고쳐서 통과(2회)」 검수자 「확인자」'));
  fs.writeFileSync(s.p('판', '261204-LIFE-pending.md'), [
    '# 보류', '', '- 상태: 설계중', '- 부서: LIFE', '', '## 기록', '',
    '- 2026-12-09 08:00 구현: 검수중', '- 2026-12-09 09:00 검수: 설계중 — 검수 「통과 못 함」',
  ].join('\n'));
  const 받은때 = '2026-12-12T01:00:00Z';
  fs.writeFileSync(s.p('요약.json'), JSON.stringify({ 판: 1, 만든때: 받은때, 방문: { 상태: '됨', 받은때 },
    행동: { 상태: '됨', 받은때, 화면별: [{ 쪽, 날마다: [{ 날: '2026-12-09', 방문: 7, 핵심행동: null },
      { 날: '2026-12-10', 방문: 2, 핵심행동: null }, { 날: '2026-12-12', 방문: 8, 핵심행동: null }] }] } }));
  const r = s.부름(...s.자료, ...s.쓰기, '--json');
  assert.equal(r.status, 0, r.stderr);
  const v = s.상태().반응.성과, [x] = v.화면;
  assert.deepEqual([x.상태, x.방문, x.방문일, x.행동, v.후속수], ['행동 미측정', 2, 1, null, 0]);
  assert.equal(v.검수.업무별.ACADEMY.수정횟수, 2);
  assert.equal(v.검수.업무별.LIFE.미통과, 1);
  assert.equal(v.화면.length, 1);
});

test('성과 기준을 읽지 못하면 실패를 알리면서 정상 반영한 장부와 판정 수를 보존한다', t => {
  const s = 준비(t);
  const hook = s.p('표오류.cjs');
  fs.writeFileSync(hook, [
    "const fs = require('node:fs'), read = fs.readFileSync;",
    "fs.readFileSync = function(f, ...a) {",
    "  if (f instanceof URL && decodeURIComponent(f.pathname).endsWith('/오리진/본질.md')) return '';",
    "  return read.call(this, f, ...a);",
    "};"
  ].join('\n'));
  const r = s.부름에({ NODE_OPTIONS: '--require "' + hook.replaceAll('\\', '/') + '"' }, ...s.자료, ...s.쓰기, '--json');
  assert.notEqual(r.status, 0);
  const a = s.상태().반응;
  assert.deepEqual([a.상태, a.장부줄, a.장수, a.성과, s.장부().length], ['오류', 2, 1, null, 2]);
  assert.equal(a.판정별건수.관찰중, 1);
  assert.match(a.오류, /본질의 담당 표 읽기/);
  assert.ok(!a.오류.includes(hook));
});
