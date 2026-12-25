'use strict';
// 장 261211-ALL-origin-board-shows-ledger-gap: 보기 · 다음이 원장 어긋남과 검수 자취를 읽기만 해서 알린다.
// 임시 판 · 임시 원장(--선점원장 · SYNK_ORIGIN_LEASE_DB) · 임시 검수 폴더(SYNK_REVIEW_HOME)만 쓴다. 실제 공유 원장은 건드리지 않는다.
// 「고치기 전」은 이 장을 만들기 직전 커밋(022ecd6710)의 tools/오리진판.js를 임시 폴더에 꺼내 같은 판 · 원장으로 돌려 댄다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 뿌리 = path.resolve(__dirname, '..');
const 선점 = require('../tools/lib/오리진선점.cjs');
const 새도구 = path.join(뿌리, 'tools', '오리진판.js');
const 고치기전커밋 = '022ecd6710';
const 한국시각 = (s) => Date.parse(`${s}+09:00`);
const 지금 = 한국시각('2026-12-11T12:00:00');
const 못읽음글 = '원장을 읽지 못해 판 밖 자취를 보지 않았다';

function 임시(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-board-trace-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** 고치기 전 도구: 그 커밋의 오리진판.js를 꺼내고 lib는 지금 것(함수 하나만 더해졌다)을 이어 붙인다. 꺼낼 수 없으면 null. */
function 옛도구(dir) {
  const r = spawnSync('git', ['-C', 뿌리, 'show', `${고치기전커밋}:tools/오리진판.js`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout) return null;
  const 자리 = path.join(dir, '옛', 'tools');
  fs.mkdirSync(자리, { recursive: true });
  fs.writeFileSync(path.join(자리, '오리진판.js'), r.stdout);
  fs.symlinkSync(path.join(뿌리, 'tools', 'lib'), path.join(자리, 'lib'), 'junction');
  return path.join(자리, '오리진판.js');
}

function 본문(부서) {
  return [
    '## 한 문장', '', '들어온 사람이 다음 걸음을 바로 받는다.', '',
    '## 근거', '',
    '- https://www.casebook-alpha.com/funnel 리드 마그넷 뒤 이메일 온보딩으로 유료 전환 12% (2026-12-07 확인)',
    '- https://growth-beta.org/report AI 검색 노출 유입 30% 증가 (2026-12-07 확인)',
    `- 격차: ${부서} 약점 ③ 사례는 들어온 사람에게 다음 걸음을 바로 이어 주는데 우리는 그 자리가 비었다`, '',
    '## 참고할 최고 사례', '', '- https://www.casebook-alpha.com/funnel 첫 메일에 결과 요약을 붙인다', '',
    '## 만들 것', '', '- 후속 안내 세 통 원고', '',
    '## 하지 않을 것', '', '- 유료 광고 집행', '',
    '## 완료 조건', '', '- [ ] 후속 안내 세 통', '- [ ] 열람 기록 남김', '- [ ] 예행연습 시험 통과', '', '검수 행: 콘텐츠.', '',
    '## 재는 값', '', '- 14일 목표: 열람률 30% 이상', '',
  ];
}

/** 기록을 []로 주면 기록 줄이 없는 장이 된다. */
function 장쓰기(폴더, id, { 상태 = '기획됨', 차례 = 5, 기록 } = {}) {
  const 부서 = id.split('-')[1];
  const 줄들 = 기록 ?? [`- 2026-12-10 09:00 기획: ${상태} — 새로 만듦`];
  const 줄 = [`# ${id}`, '', `- 상태: ${상태}`, `- 부서: ${부서}`, '- 크기: 작음', `- 차례: ${차례}`, '- 만든날: 2026-12-03', '- 결과:', '- 검수:', '- 유호님:', '',
    ...본문(부서), '## 기록', '', ...줄들, ''];
  fs.writeFileSync(path.join(폴더, `${id}.md`), 줄.join('\n'));
}

/** 검수 기록 폴더 하나. 이름은 검수 도구가 받는 꼴(소문자)이다. */
function 기록폴더(검수, 이름, 때) {
  const p = path.join(검수, 이름);
  fs.mkdirSync(p, { recursive: true });
  const s = 한국시각(때) / 1000;
  fs.utimesSync(p, s, s);
}

const 긴주인 = `판밖 세션 · 한글 이름 ${'아주긴이름'.repeat(40)}`;

/** 시험 판: 어긋남 · 만료 선점 · 자취(늦음 · 이름 · 만드는중 · 검수중 · 기록 없음)를 한 판에 둔다. */
function 판짓기(t) {
  const dir = 임시(t);
  const 폴더 = path.join(dir, '판');
  const 검수 = path.join(dir, '검수');
  const 원장 = path.join(dir, '선점.sqlite');
  fs.mkdirSync(폴더);
  fs.mkdirSync(검수);
  장쓰기(폴더, '261203-ACADEMY-gap', { 상태: '설계중' }); // 원장 만드는중 · 만료 선점
  장쓰기(폴더, '261203-ACADEMY-live', { 상태: '설계중' }); // 원장 만드는중 · 살아 있는 선점(긴 한글 주인)
  장쓰기(폴더, '261203-MARKETING-same', { 차례: 2 }); // 원장도 기획됨: 알림 없음
  장쓰기(폴더, '261203-ACADEMY-trace', { 차례: 3 }); // 마지막 기록 줄보다 늦은 검수: 자취
  장쓰기(폴더, '261203-ACADEMY-trace-extra', { 차례: 7 }); // id가 trace-로 이어지는 다른 장: 그 장의 검수는 trace의 자취가 아니다(검수 GA3)
  장쓰기(폴더, '261203-ACADEMY-early', { 차례: 4 }); // 마지막 기록 줄보다 이른 검수: 없음
  장쓰기(폴더, '261203-LIFE-norecord', { 차례: 6, 기록: [] }); // 기록 줄이 없는 장의 검수: 자취
  장쓰기(폴더, '261203-MARKETING-build', { 상태: '만드는중', 기록: ['- 2026-12-10 09:00 기획: 기획됨', '- 2026-12-11 11:00 구현: 만드는중'] });
  장쓰기(폴더, '261203-MARKETING-review', { 상태: '검수중', 기록: ['- 2026-12-10 09:00 기획: 기획됨', '- 2026-12-11 11:30 구현: 검수중'] });
  장쓰기(폴더, '261203-ARTIST-done', { 상태: '반영됨', 기록: ['- 2026-12-10 09:00 기획: 기획됨', '- 2026-12-10 10:00 검수: 반영됨'] });
  // 원장: 판 밖 사본이 만드는중으로 올린 장 둘, 판과 같은 장 하나, 판 파일이 같은 만드는중 장 하나, 닫힌 장의 어긋남(열린 장이 아니라 보지 않음)
  선점.선점하기({ dbPath: 원장, cardId: '261203-ACADEMY-gap', owner: '판밖 세션', ttlMs: 3 * 3600e3, nowMs: 한국시각('2026-12-10T18:20:00'), 앞상태: '기획됨' });
  선점.선점하기({ dbPath: 원장, cardId: '261203-ACADEMY-live', owner: 긴주인, ttlMs: 3 * 3600e3, nowMs: 한국시각('2026-12-11T11:00:00'), 앞상태: '기획됨' });
  선점.카드상태기록({ dbPath: 원장, cardId: '261203-MARKETING-same', status: '기획됨', owner: '기획', nowMs: 한국시각('2026-12-10T09:00:00') });
  선점.카드상태기록({ dbPath: 원장, cardId: '261203-MARKETING-build', status: '만드는중', owner: '구현', nowMs: 한국시각('2026-12-11T11:00:00') });
  선점.카드상태기록({ dbPath: 원장, cardId: '261203-ARTIST-done', status: '만드는중', owner: '옛 회차', nowMs: 한국시각('2026-12-10T09:30:00') });
  기록폴더(검수, 'origin-261203-academy-trace-a', '2026-12-10T10:00:00');
  기록폴더(검수, 'origin-261203-academy-trace-b', '2026-12-10T20:00:00');
  기록폴더(검수, 'origin-261203-academy-early-a', '2026-12-10T08:00:00');
  기록폴더(검수, 'origin-261203-life-norecord-a', '2026-12-09T08:00:00');
  기록폴더(검수, 'origin-261203-marketing-build-a', '2026-12-11T11:40:00');
  기록폴더(검수, 'origin-261203-marketing-review-a', '2026-12-11T11:50:00');
  기록폴더(검수, 'origin-261203-academy-trace-extra-a', '2026-12-10T22:00:00'); // trace-b보다 늦지만 trace-extra의 검수
  기록폴더(검수, 'origin-261203-academy-tracex-a', '2026-12-11T09:00:00'); // 이름이 같은 앞머리로 시작하지만 다른 장(origin-<id>- 꼴이 아님)
  fs.writeFileSync(path.join(검수, 'origin-261203-marketing-same-a'), '폴더가 아닌 파일은 검수 기록이 아니다');
  const env = (덮음 = {}) => ({ ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금), SYNK_ORIGIN_BOARD_DIR: 폴더, SYNK_ORIGIN_LEASE_DB: '', SYNK_REVIEW_HOME: 검수, SYNK_ORIGIN_BOARD_GIT: path.join(dir, '없는-저장소'), ...덮음 });
  const 실행 = (도구, args, 덮음) => spawnSync(process.execPath, [도구, ...args], { encoding: 'utf8', env: env(덮음) });
  return { dir, 폴더, 검수, 원장, 실행 };
}

const 해시 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
/** 다음 --json에서 집는 판정만: 목록(차례 그대로), 뺀 장, 선점 중. */
const 집기 = (j) => ({ 장: j.장.map((x) => [x.id, x.이어받기]), 뺀것: j.뺀것.map((x) => [x.id, x.까닭]), 선점중: j.선점중, 배분: j.배분 });
/** 새 글 출력에서 판 밖 자취 줄과 맨 끝 한 줄을 걷어 내면 옛 출력과 같아야 한다. */
function 자취걷기(글) {
  const 줄 = 글.split('\n');
  const 머리 = 줄.findIndex((x) => x.startsWith('판 밖 자취가 보이는 장 '));
  const 앞 = 머리 === -1 ? 줄 : [...줄.slice(0, 머리), ''];
  return 앞.filter((x) => !/^\s+(원장 어긋남|검수 자취): /.test(x) && x !== 못읽음글).join('\n');
}

test('원장전부읽기: card_states · leases 모든 행(만료 포함)을 읽기만 하고, 쓰는 SQL이 없으며, 없는 파일을 만들지 않는다', (t) => {
  const p = 판짓기(t);
  const 앞 = 해시(p.원장);
  const r = 선점.원장전부읽기({ dbPath: p.원장 });
  assert.deepEqual(r.leases.map((x) => x.card_id), ['261203-ACADEMY-gap', '261203-ACADEMY-live']);
  assert.ok(r.leases.find((x) => x.card_id === '261203-ACADEMY-gap').expires_at < 지금, '만료된 선점도 돌려준다');
  assert.deepEqual(r.card_states.map((x) => [x.card_id, x.status]).sort(), [
    ['261203-ACADEMY-gap', '만드는중'], ['261203-ACADEMY-live', '만드는중'], ['261203-ARTIST-done', '만드는중'], ['261203-MARKETING-build', '만드는중'], ['261203-MARKETING-same', '기획됨'],
  ]);
  assert.equal(해시(p.원장), 앞, '원장 파일이 그대로다');
  const 글 = 선점.원장전부읽기.toString();
  assert.doesNotMatch(글, /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\b/i);
  assert.match(글, /readOnly: true/);
  const 없음 = path.join(p.dir, '없는', '원장.sqlite');
  assert.throws(() => 선점.원장전부읽기({ dbPath: 없음 }), /ENOENT/);
  assert.equal(fs.existsSync(path.dirname(없음)), false, '없는 원장의 폴더도 만들지 않는다');
  const 빈 = path.join(p.dir, '빈.sqlite');
  fs.writeFileSync(빈, '');
  assert.deepEqual(선점.원장전부읽기({ dbPath: 빈 }), { card_states: [], leases: [] }, '표가 없는 빈 원장은 빈 목록');
  assert.equal(fs.statSync(빈).size, 0);
  const 깨짐 = path.join(p.dir, '깨짐.sqlite');
  fs.writeFileSync(깨짐, 'SQLite가 아닌 글 '.repeat(200));
  assert.throws(() => 선점.원장전부읽기({ dbPath: 깨짐 }));
});

test('[완료 1 · 2 · 5] 보기: 어긋난 장에만 원장 어긋남 줄(상태 · 주인 · 만료), 기록보다 늦은 검수에만 검수 자취 줄, --json 두 칸', (t) => {
  const p = 판짓기(t);
  const 앞 = 해시(p.원장);
  const r = p.실행(새도구, ['보기', '--선점원장', p.원장]);
  assert.equal(r.status, 0, r.stderr);
  const 줄 = r.stdout.split('\n');
  const 아래 = (id) => { const i = 줄.findIndex((x) => x.includes(`  ${id}  `)); assert.ok(i >= 0, id); const 끝 = 줄.findIndex((x, k) => k > i && !/^\s{6}\S/.test(x)); return 줄.slice(i + 1, 끝); };
  assert.deepEqual(아래('261203-ACADEMY-gap'), ['      원장 어긋남: 공유 원장은 만드는중(1판, 판밖 세션, 2026-12-10 18:20), 선점 만료 2026-12-10 21:20. master에 올리지 않은 사본이 쥐고 있을 수 있다. 이 장은 집거나 고치지 않고 작업 장부에 적는다']);
  assert.deepEqual(아래('261203-ACADEMY-live'), [`      원장 어긋남: 공유 원장은 만드는중(1판, ${긴주인}, 2026-12-11 11:00), 선점 살아 있음. master에 올리지 않은 사본이 쥐고 있을 수 있다. 이 장은 집거나 고치지 않고 작업 장부에 적는다`]);
  assert.deepEqual(아래('261203-ACADEMY-trace'), ['      검수 자취: origin-261203-academy-trace-b(2026-12-10 20:00). 판에 적지 않고 만드는 손이 있을 수 있다'], '가장 늦은 검수 하나만');
  assert.deepEqual(아래('261203-LIFE-norecord'), ['      검수 자취: origin-261203-life-norecord-a(2026-12-09 08:00). 판에 적지 않고 만드는 손이 있을 수 있다'], '기록 줄이 없는 장은 어느 검수든 늦다');
  for (const id of ['261203-MARKETING-same', '261203-ACADEMY-early', '261203-MARKETING-build', '261203-MARKETING-review']) assert.deepEqual(아래(id), [], id);
  assert.equal(r.stdout.match(/원장 어긋남: /g).length, 2);
  assert.deepEqual(아래('261203-ACADEMY-trace-extra'), ['      검수 자취: origin-261203-academy-trace-extra-a(2026-12-10 22:00). 판에 적지 않고 만드는 손이 있을 수 있다'], '더 긴 id의 검수는 그 장의 것');
  assert.equal(r.stdout.match(/검수 자취: /g).length, 3);
  assert.ok(!r.stdout.includes(못읽음글));
  // --json: 장마다 두 칸(없으면 null)
  const j = JSON.parse(p.실행(새도구, ['보기', '--선점원장', p.원장, '--json']).stdout);
  for (const x of j.장) assert.ok('원장어긋남' in x && '검수자취' in x, x.id);
  const 칸 = Object.fromEntries(j.장.map((x) => [x.id, x]));
  assert.deepEqual([칸['261203-ACADEMY-gap'].원장어긋남.상태, 칸['261203-ACADEMY-gap'].원장어긋남.주인, 칸['261203-ACADEMY-gap'].원장어긋남.선점, 칸['261203-ACADEMY-gap'].원장어긋남.선점만료], ['만드는중', '판밖 세션', '만료', '2026-12-10 21:20']);
  assert.equal(칸['261203-ACADEMY-trace'].검수자취.이름, 'origin-261203-academy-trace-b');
  assert.deepEqual([칸['261203-MARKETING-same'].원장어긋남, 칸['261203-MARKETING-same'].검수자취, 칸['261203-MARKETING-build'].검수자취], [null, null, null]);
  assert.equal(j.판밖자취못읽음, false);
  // 닫힌 장(반영됨)은 열린 장이 아니라 보지 않는다
  const 전부 = JSON.parse(p.실행(새도구, ['보기', '--상태', '전부', '--선점원장', p.원장, '--json']).stdout);
  assert.equal(전부.장.find((x) => x.id === '261203-ARTIST-done').원장어긋남, null);
  // --원격이어도(원격을 못 읽어 이 사본으로 봐도) 원장과 검수 폴더는 이 PC의 것을 본다
  const 원격 = p.실행(새도구, ['보기', '--원격', '--선점원장', p.원장]);
  assert.equal(원격.status, 0, 원격.stderr);
  assert.equal(원격.stdout.match(/원장 어긋남: /g).length, 2);
  assert.equal(해시(p.원장), 앞, '보기는 원장에 쓰지 않는다');
});

test('[완료 1 · 2 · 4 · 5] 다음: 같은 판 · 원장으로 고치기 전과 집을 장 · 차례 · 뺀 장 · 종료 코드가 같고, 알림 줄만 더해진다', (t) => {
  const p = 판짓기(t);
  const 옛 = 옛도구(p.dir);
  // 고치기 전 커밋을 꺼낼 수 없는 얕은 클론에서도 아래의 새 동작 검사는 돈다(검수 GA6). 전후 대조만 건너뛴다.
  if (!옛) t.diagnostic(`고치기 전 커밋 ${고치기전커밋}을 꺼내지 못해(얕은 클론) 전후 대조는 건너뛴다`);
  for (const 덧 of 옛 ?  [[], ['--수', '20'], ['--줄기', 'enter', '--수', '20'], ['--누가', '판밖 세션', '--수', '20']] : []) {
    const 전j = p.실행(옛, ['다음', '--선점원장', p.원장, '--json', ...덧]);
    const 후j = p.실행(새도구, ['다음', '--선점원장', p.원장, '--json', ...덧]);
    assert.equal(후j.status, 전j.status, 덧.join(' '));
    assert.deepEqual(집기(JSON.parse(후j.stdout)), 집기(JSON.parse(전j.stdout)), 덧.join(' '));
    const 전 = p.실행(옛, ['다음', '--선점원장', p.원장, ...덧]);
    const 후 = p.실행(새도구, ['다음', '--선점원장', p.원장, ...덧]);
    assert.equal(후.status, 전.status);
    assert.equal(자취걷기(후.stdout), 전.stdout, 덧.join(' '));
  }
  const r = p.실행(새도구, ['다음', '--선점원장', p.원장, '--수', '20']);
  assert.match(r.stdout, /판 밖 자취가 보이는 장 \d+개\(집을 장과 차례는 그대로\)/);
  assert.match(r.stdout, /\n {2}261203-ACADEMY-gap\(설계중\)\n {4}원장 어긋남: 공유 원장은 만드는중\(1판, 판밖 세션, 2026-12-10 18:20\), 선점 만료 2026-12-10 21:20\. /);
  assert.ok(r.stdout.includes('검수 자취: origin-261203-academy-trace-b(2026-12-10 20:00). 판에 적지 않고 만드는 손이 있을 수 있다'));
  assert.ok(r.stdout.includes('검수 자취: origin-261203-academy-trace-extra-a(2026-12-10 22:00).'), 'trace-extra의 검수는 trace-extra에');
  for (const id of ['261203-MARKETING-same', '261203-ACADEMY-early', '261203-MARKETING-build', '261203-MARKETING-review']) {
    assert.doesNotMatch(r.stdout, new RegExp(`${id}\\(.+\\)\\n {4}(원장 어긋남|검수 자취)`), id);
  }
  const j = JSON.parse(p.실행(새도구, ['다음', '--선점원장', p.원장, '--수', '20', '--json']).stdout);
  for (const x of [...j.장, ...j.뺀것]) assert.ok('원장어긋남' in x && '검수자취' in x, x.id);
  assert.deepEqual(j.판밖자취.map((x) => x.id).sort(), ['261203-ACADEMY-gap', '261203-ACADEMY-live', '261203-ACADEMY-trace', '261203-ACADEMY-trace-extra', '261203-LIFE-norecord']);
  const 칸 = Object.fromEntries(j.판밖자취.map((x) => [x.id, x]));
  assert.equal(칸['261203-ACADEMY-trace'].검수자취.이름, 'origin-261203-academy-trace-b', '더 긴 id의 검수를 앞머리가 같은 장에 붙이지 않는다');
  assert.equal(칸['261203-ACADEMY-trace-extra'].검수자취.이름, 'origin-261203-academy-trace-extra-a');
});

test('[완료 3] 원장 파일 없음 · 깨진 원장 · 검수 폴더 없음 · 읽지 못하는 검수 폴더: 종료 코드와 집히는 장이 같고, 못 읽은 때만 맨 끝 한 줄', (t) => {
  const p = 판짓기(t);
  const 옛 = 옛도구(p.dir);
  const 깨짐 = path.join(p.dir, '깨짐.sqlite');
  fs.writeFileSync(깨짐, 'SQLite가 아닌 글 '.repeat(200));
  const 빈 = path.join(p.dir, '빈.sqlite');
  fs.writeFileSync(빈, '');
  const 파일검수 = path.join(p.dir, '검수가-파일');
  fs.writeFileSync(파일검수, 'x');
  const 경우 = [
    // 원장 파일이 아직 없으면 볼 자취가 없는 빈 원장으로 본다(다음은 고치기 전부터 선점목록이 원장을 만든다). 깨진 원장 · 열 수 없는 폴더만 못 읽음이다.
    { 이름: '원장 없음', 원장: () => path.join(p.dir, `없음-${Math.random()}`, '원장.sqlite'), 보기못읽음: false, 다음못읽음: false },
    { 이름: '깨진 원장', 원장: () => 깨짐, 보기못읽음: true, 다음못읽음: null },
    { 이름: '빈 원장', 원장: () => 빈, 보기못읽음: false, 다음못읽음: false },
    { 이름: '검수 폴더 없음', 원장: () => p.원장, 덮음: { SYNK_REVIEW_HOME: path.join(p.dir, '없는-검수') }, 보기못읽음: false, 다음못읽음: false },
    { 이름: '검수 자리가 파일', 원장: () => p.원장, 덮음: { SYNK_REVIEW_HOME: 파일검수 }, 보기못읽음: true, 다음못읽음: true },
  ];
  for (const c of 경우) {
    // 보기
    const 보원장 = c.원장();
    const 보 = p.실행(새도구, ['보기', '--선점원장', 보원장], c.덮음);
    if (c.이름 === '원장 없음') assert.equal(fs.existsSync(path.dirname(보원장)), false, '보기는 없는 원장을 만들지 않는다');
    assert.equal(보.status, 0, `${c.이름}: ${보.stderr}`);
    assert.equal(보.stdout.trimEnd().split('\n').at(-1) === 못읽음글, c.보기못읽음, c.이름);
    assert.equal(보.stdout.split(못읽음글).length - 1, c.보기못읽음 ? 1 : 0, c.이름);
    if (c.보기못읽음 || c.이름 === '원장 없음') assert.doesNotMatch(보.stdout, /원장 어긋남: /, c.이름);
    if (c.보기못읽음) assert.doesNotMatch(보.stdout, /검수 자취: /, `${c.이름}: 못 읽으면 알림을 하나도 내지 않는다`);
    const 보j = p.실행(새도구, ['보기', '--선점원장', c.원장(), '--json'], c.덮음);
    assert.equal(보j.status, 0);
    assert.equal(JSON.parse(보j.stdout).판밖자취못읽음, c.보기못읽음, c.이름);
    if (!옛) continue;
    const 옛보 = p.실행(옛, ['보기'], c.덮음);
    assert.equal(보.status, 옛보.status);
    assert.equal(자취걷기(보.stdout), 옛보.stdout, `${c.이름}: 보기 목록이 고치기 전과 같다`);
    // 다음: 원장 없음은 두 쪽 모두 각자 새 자리로(선점목록이 원장을 만드는 것은 고치기 전부터의 동작이다)
    const 전 = p.실행(옛, ['다음', '--수', '20', '--선점원장', c.원장(), '--json'], c.덮음);
    const 후 = p.실행(새도구, ['다음', '--수', '20', '--선점원장', c.원장(), '--json'], c.덮음);
    assert.equal(후.status, 전.status, `${c.이름}: 다음 종료 코드`);
    if (전.status === 0) {
      assert.deepEqual(집기(JSON.parse(후.stdout)), 집기(JSON.parse(전.stdout)), c.이름);
      assert.equal(JSON.parse(후.stdout).판밖자취못읽음, c.다음못읽음, c.이름);
      const 전글 = p.실행(옛, ['다음', '--수', '20', '--선점원장', c.원장()], c.덮음);
      const 후글 = p.실행(새도구, ['다음', '--수', '20', '--선점원장', c.원장()], c.덮음);
      assert.equal(자취걷기(후글.stdout), 전글.stdout, c.이름);
      assert.equal(후글.stdout.trimEnd().split('\n').at(-1) === 못읽음글, c.다음못읽음, c.이름);
    } else {
      assert.equal(후.stdout, 전.stdout, `${c.이름}: 고치기 전에도 죽던 경우는 출력까지 같다`);
    }
  }
});

test('[완료 6] STALE_CARD_STATE 안내 끝에 따라가도 같을 때 볼 곳(보기의 원장 어긋남 줄)이 붙는다: 상태와 적기 --이어받음', (t) => {
  const p = 판짓기(t);
  const 끝 = '따라간 뒤에도 같으면 master에 올리지 않은 사본이 쥔 것이다. `보기`의 원장 어긋남 줄을 본다';
  // 상태 → 만드는중: 공유는 검수중인데 이 판은 기획됨
  선점.카드상태기록({ dbPath: p.원장, cardId: '261203-ACADEMY-early', status: '검수중', owner: '다른 사본', nowMs: 지금 - 60e3 });
  const 집기r = p.실행(새도구, ['상태', '261203-ACADEMY-early', '만드는중', '--누가', '구현', '--선점원장', p.원장]);
  assert.equal(집기r.status, 2, 집기r.stderr);
  assert.match(집기r.stderr, /^STALE_CARD_STATE: /);
  assert.ok(집기r.stderr.trimEnd().endsWith(끝), 집기r.stderr);
  // 상태 → 설계중(카드상태전환): 공유는 만드는중인데 이 판은 기획됨
  const 되돌림 = p.실행(새도구, ['상태', '261203-ACADEMY-trace', '보류', '--누가', '구현', '--글', '시험', '--선점원장', p.원장], {});
  assert.equal(되돌림.status, 0, '어긋남이 없으면 막지 않는다');
  선점.카드상태기록({ dbPath: p.원장, cardId: '261203-MARKETING-same', status: '만드는중', owner: '다른 사본', nowMs: 지금 - 60e3 });
  const 옮김 = p.실행(새도구, ['상태', '261203-MARKETING-same', '설계중', '--누가', '구현', '--글', '시험', '--선점원장', p.원장]);
  assert.equal(옮김.status, 2, 옮김.stderr);
  assert.ok(옮김.stderr.trimEnd().endsWith(끝), 옮김.stderr);
  // 적기 --이어받음: 판은 만드는중(3시간 넘게 끊김)인데 공유는 설계중
  장쓰기(p.폴더, '261203-MARKETING-stale', { 상태: '만드는중', 기록: ['- 2026-12-10 09:00 기획: 기획됨', '- 2026-12-10 10:00 구현: 만드는중 — 근거 「통과 2026-12-10」'] });
  장쓰기(p.폴더, '261203-MARKETING-stalereview', { 상태: '검수중', 기록: ['- 2026-12-10 09:00 기획: 기획됨', '- 2026-12-10 09:30 구현: 만드는중 — 근거 「통과 2026-12-10」', '- 2026-12-10 10:00 구현: 검수중'] });
  선점.카드상태기록({ dbPath: p.원장, cardId: '261203-MARKETING-stale', status: '설계중', owner: '총괄', nowMs: 지금 - 60e3 });
  const 이어 = p.실행(새도구, ['적기', '261203-MARKETING-stale', '--이어받음', '--글', '잇는다', '--누가', '구현 B', '--선점원장', p.원장]);
  assert.equal(이어.status, 2, 이어.stderr);
  assert.ok(이어.stderr.trimEnd().endsWith(끝), 이어.stderr);
  // 적기 --이어받음(검수중 장): 공유는 보류
  선점.카드상태기록({ dbPath: p.원장, cardId: '261203-MARKETING-stalereview', status: '보류', owner: '총괄', nowMs: 지금 - 60e3 });
  const 검수이어 = p.실행(새도구, ['적기', '261203-MARKETING-stalereview', '--이어받음', '--글', '잇는다', '--누가', '구현 B', '--선점원장', p.원장]);
  assert.equal(검수이어.status, 2, 검수이어.stderr);
  assert.ok(검수이어.stderr.trimEnd().endsWith(끝), 검수이어.stderr);
});
