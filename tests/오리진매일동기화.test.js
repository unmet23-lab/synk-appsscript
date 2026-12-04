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
  fs.writeFileSync(p('판', '261204-LAB-x.md'), ['# 시험', '', '- 상태: 반영됨', '- 부서: LAB', '- 크기: 작음', '- 차례: 1', '- 만든날: 2026-12-04', '- 결과:', '- 검수:', '- 유호님:', '',
    '## 만들 것', '', '- 화면', '', '## 완료 조건', '', '검수 행: 고객 화면', '', '## 재는 값', '', `- 측정 경로: ${쪽}`, '', '## 기록', '', '- 2026-12-04 09:00 기획: 기획됨', '- 2026-12-10 09:00 구현: 반영됨', ''].join('\n'));
  fs.writeFileSync(p('수집함', 'LAB.jsonl'), `${JSON.stringify({ 날짜: '2026-12-01', 부서: 'LAB', 제목: '옛', 출처: 'https://old.kr/1', 지표: '' })}\n`);
  fs.writeFileSync(p('수집함', '요청.md'), '# 요청\n');
  fs.writeFileSync(p('수집함', '기각색인.json'), `${JSON.stringify({ version: 1, seq: 0, ids: [], urlSha256: [], idSeq: {}, urlSeq: {} })}\n`);
  fs.writeFileSync(p('요약.json'), JSON.stringify({ 판: 1, 만든때: '2026-12-12T01:00:00Z', 방문: { 상태: '됨', 급증: null }, 행동: { 상태: '됨', 받은때: '2026-12-12T01:00:00Z', 화면별: [{ 쪽, 첫집계날: '2026-12-10',
    날마다: [{ 날: '2026-12-10', 방문: 5, 핵심행동: 1 }, { 날: '2026-12-11', 방문: 4, 핵심행동: 1 }, { 날: '2026-12-12', 방문: 1, 핵심행동: 0 }] }] } }));
  fs.writeFileSync(p('하루.jsonl'), '');
  fs.writeFileSync(p('행동목록.json'), JSON.stringify({ [쪽]: ['idiom_daily_complete'] }));
  fs.writeFileSync(p('걸주소.json'), JSON.stringify({ version: 1, links: [] }));
  // 들일 만한 카드 한 장이 든 스냅샷
  const items = [{
    id: 'benchmark:1', title: '제품 1', url: 'https://www.product1.kr/app?v=1', officialUrl: null, organizer: null, summary: '요약', whyUs: '작게 시험한다', dept: 'LAB', depts: ['LAB'], screenStatus: 'pass',
    유호님결정: null, decidedAt: null, 근거상태: '확인됨', 수치확인됨: true, preScore: 70, 점수항목: { 근거: 25, 수치: 20, 분해표: 15, 결정: 0, 우선: 10 }, firstSeenDate: '2026-12-01', lastSeenDate: '2026-12-03',
    teardown: { 대상부서: ['LAB'], 핵심흐름: [{ 값: '열기 → 풀기', 확인: null }], 첫가치체감: [], 전환장치: [], 검증수치: [{ 값: '유지율 40%', 확인: '확인됨' }], 한계주의: [], 형식: [], 잘된까닭: [] },
  }];
  const contentHash = 내용해시({ items, suppressed: [], failed: [] });
  const v = { schema: 스냅샷꼴, seq: 1, exportedAt: '2026-12-04T03:00:00.000Z', contentHash, items, suppressed: [], failed: [],
    counts: { totalCards: 1, items: 1, adopted: 0, passed: 0, suppressed: 0, failedAdopted: 0, unclassified: 0 } };
  assert.equal(오리진스냅샷검사(v).까닭, null);
  fs.mkdirSync(p('원천', '2026-12-04'));
  fs.writeFileSync(p('원천', '2026-12-04', `오리진-000001-${contentHash.slice(0, 12)}.json`), JSON.stringify(v));

  const 자료 = ['--판', p('판'), '--요약', p('요약.json'), '--하루', p('하루.jsonl'), '--급증', p('급증.json'), '--행동목록', p('행동목록.json'), '--걸주소', p('걸주소.json'), '--원천', p('원천'), '--수집함', p('수집함')];
  const 부름 = (...a) => spawnSync(process.execPath, [도구, ...a], { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금),
    SYNK_SITE_VISITS_LEDGER: p('방문'), SYNK_SITE_VISITS_SUMMARY: p('요약.json'), SYNK_ORIGIN_SERVER_COLLECT_DIR: p('원천') } });
  return { p, 자료, 부름, 쓰기: ['--장부', p('출력', '장부.jsonl'), '--상태', p('출력', '상태.json')], 상태: () => JSON.parse(fs.readFileSync(p('출력', '상태.json'), 'utf8')),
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
    assert.deepEqual(v.반응.판정별건수, { 관찰중: 1 });
    assert.deepEqual([v.수집.상태, v.수집.스냅샷수, v.수집.최신순번, v.수집.유입예정, v.수집.요청마감예정], ['정상', 1, 1, 1, 0]);
    assert.deepEqual([v.수집.부서별.LAB, v.수집.부서별.PATH], [{ 구현가능: 1, 조사필요: 1 }, { 구현가능: 0, 조사필요: 0 }]);
    assert.deepEqual(s.장부().map((x) => [x.날, x.방문]), [['2026-12-10', 5], ['2026-12-11', 4]], '오늘은 쌓지 않는다');
    assert.deepEqual(fs.readdirSync(s.p('출력')).sort(), ['상태.json', '장부.jsonl'], '임시 파일과 잠금이 남지 않는다');
  }
  assert.deepEqual(찍기(), 앞);
  const 글 = s.부름(...s.자료, ...s.쓰기);
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /반응 판정: 장 1개\(관찰중 1\), 장부 2줄[\s\S]*유입 예정 1/);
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
});

test('운영 보호: 자료를 하나라도 따로 주면, 자리를 주지 않은 운영 상태와 운영 장부를 쓰지 않는다', (t) => {
  const s = 준비(t);
  const 운영장부 = path.join(path.dirname(동기.기본상태()), '반응장부.jsonl');
  const 앞 = 지문(동기.기본상태()), 앞장부 = 지문(운영장부);
  const 짝들 = [...Array(s.자료.length / 2).keys()].map((i) => s.자료.slice(i * 2, i * 2 + 2));
  for (const 짝 of [...짝들, ['--장부', s.p('출력', '장부.jsonl')]]) {
    if (짝[0] === '--급증') fs.writeFileSync(짝[1], 'null');
    const r = s.부름(...짝, '--json');
    assert.notEqual(r.stdout, '', `${짝[0]} ${r.stderr}`);
    const v = JSON.parse(r.stdout);
    assert.deepEqual([v.운영상태보호, v.상태파일], [true, null], 짝[0]);
    assert.equal(지문(동기.기본상태()), 앞, 짝[0]);
    assert.equal(지문(운영장부), 앞장부, 짝[0]);
    if (짝[0] !== '--장부') assert.deepEqual([v.반응.운영장부보호, v.반응.장부줄], [true, null], `${짝[0]} ${v.반응.오류}`);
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

test('경로 충돌: 쓸 파일이 읽는 자료와 같거나 그 폴더 안이면 아무것도 쓰지 않고 끝 코드 2다', (t) => {
  const s = 준비(t);
  fs.writeFileSync(s.p('급증.json'), 'null');
  fs.writeFileSync(s.p('남.md'), '# 남의 문서\n');
  fs.linkSync(s.p('요약.json'), s.p('요약링크.json'));
  const 찍기 = () => 폴더해시(s.p());
  const 앞 = 찍기();
  const 장부 = ['--장부', s.p('출력', '장부.jsonl')];
  for (const f of ['출력/장부.jsonl', '요약.json', '출력/../요약.json', '요약링크.json', '하루.jsonl', '급증.json', '행동목록.json', '걸주소.json', '판', '원천', '수집함', '수집함/LAB.jsonl', '수집함/새.json', '판/261204-LAB-x.md', '원천/결정장부.json', '출력', '남.md']) {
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
  for (const 안 of ['docs/오리진/수집함', 'docs/오리진/판', 'docs', 'tools', 'tests']) {
    const f = path.join(저장소, 안, '없는-시험-장부.jsonl');
    밖.push(f);
    거절(f, 상태);
    거절(장부, f);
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
  for (const f of 밖) assert.ok(!fs.existsSync(f), f);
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
