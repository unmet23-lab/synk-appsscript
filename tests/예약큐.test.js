'use strict';
// 1일 1편 예약 큐(tools/예약큐.js)의 표·편 줄·서버 대조·알림을 본다 — 10-23 한 주 역할을 없앤 뒤의 동작(결정 10-23)과
// 10-26 매일 판 줄 · 비축 목표 4일 · 21시 비축 알림(결정 10-26, 맨 아래 절).
// 임시 폴더의 가짜 편 폴더만 읽고 docs/마케팅은 건드리지 않는다. 알림은 SYNK_HERMES_EXE=file:로 파일에만 적는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const tool = path.resolve(__dirname, '..', 'tools', '예약큐.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-'));
const 연말 = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-연말-'));
test.after(() => { for (const dir of [root, 연말]) fs.rmSync(dir, { recursive: true, force: true }); });

// 11-08부터 걸 판이 남은 편은 미학 맹검(⑱)을 통과해야 한다 — 시험 편은 「그대로 냄」 맹검 기록을 기본으로 둔다(⑱ 자체는 맨 아래 시험, 맹검 = null이면 기록 없음).
const 통과맹검 = { 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] };
function 편(name, prep, result, base = root, 맹검 = 통과맹검) {
  const dir = path.join(base, name, '게시');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '준비.json'), JSON.stringify(prep));
  if (result) fs.writeFileSync(path.join(dir, '게시결과.json'), JSON.stringify(result));
  if (맹검) fs.writeFileSync(path.join(dir, '미학맹검.json'), JSON.stringify(맹검));
}
// 11-12부터 ⑱ 기본은 권고(막지 않음, tools/lib/미학관문.js) — 옛 막음으로 「고칠 것」을 보는 시험만 SYNK_미학관문=막음을 켠다(도구 자식 프로세스가 물려받는다)
function 미학막음(t) {
  const 앞 = process.env.SYNK_미학관문;
  process.env.SYNK_미학관문 = '막음';
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_미학관문; else process.env.SYNK_미학관문 = 앞; });
}

function 돌리기(base, ...args) {
  return spawnSync(process.execPath, [tool, '--폴더', base, ...args], { encoding: 'utf8' });
}

function 큐(...args) {
  const r = 돌리기(root, ...args);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test('예약 큐는 옛 영상의 오디오 실측을 재검사로 표시하고 미달과 정상 파일을 구분한다', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-오디오-')), base = path.join(repo, 'docs', '마케팅');
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const [name, rate] of [['old', null], ['low', 308462], ['changed', 308462], ['good', 333421]]) {
    const nameOnDisk = name + '.mp4';
    fs.writeFileSync(path.join(repo, nameOnDisk), 'test');
    const stat = fs.statSync(path.join(repo, nameOnDisk));
    const file = { 경로: nameOnDisk, 바이트: name === 'changed' ? 1 : stat.size, 수정: new Date(stat.mtimeMs).toISOString(),
      ...(rate && { sha256: '1'.repeat(64), 오디오비트레이트: [{ channels: 2, actualBps: rate }] }) };
    편(name, { ...판('synkbrief', '2026-11-06'), 검사: { 결과: '확인할 것', 파일: [file] } }, null, base);
  }
  const result = 돌리기(base, '--오늘', '2026-11-05', '--json');
  assert.equal(result.status, 0, result.stderr);
  const fixes = JSON.parse(result.stdout).fix;
  assert.deepEqual(Object.fromEntries(fixes.map(f => [f.folder, f.check])), { old: '다시 검사', low: '고칠 것', changed: '다시 검사' });
});

test('수정 시각만 1ms 어긋난 같은 영상은 지문이 맞으면 「검사 뒤 영상 바뀜」이 아니다 — 지문이 다르거나 없으면 전처럼 다시 검사(11-16 「지마」 · 「붙다」)', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-지문-')), base = path.join(repo, 'docs', '마케팅');
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const real = require('node:crypto').createHash('sha256').update('test').digest('hex');
  for (const [name, sha256] of [['moved', real], ['moved-changed', '2'.repeat(64)], ['moved-legacy', null]]) {
    const nameOnDisk = name + '.mp4';
    fs.writeFileSync(path.join(repo, nameOnDisk), 'test');
    const stat = fs.statSync(path.join(repo, nameOnDisk));
    // 워크트리에서 검사하고 공용 작업본으로 옮긴 영상 — 내용과 크기는 같고 수정 시각만 1ms 다르다
    const file = { 경로: nameOnDisk, 바이트: stat.size, 수정: new Date(stat.mtimeMs + 1).toISOString(),
      ...(sha256 && { sha256, 오디오비트레이트: [{ channels: 2, actualBps: 333421 }] }) };
    편(name, { ...판('synkbrief', '2026-11-06'), 검사: { 결과: '확인할 것', 파일: [file] } }, null, base);
  }
  const result = 돌리기(base, '--오늘', '2026-11-05', '--json');
  assert.equal(result.status, 0, result.stderr);
  const fixes = JSON.parse(result.stdout).fix;
  assert.deepEqual(Object.fromEntries(fixes.map(f => [f.folder, f.check])), { 'moved-changed': '다시 검사', 'moved-legacy': '다시 검사' });
});

const 판 = (brand, slot, 역할) => ({ 브랜드: brand, 슬롯: slot, 성격: '상시', 역할, 제목: `${brand} ${slot}`,
  판: [{ 계정: `${brand.toLowerCase()}-youtube`, 시각: `${slot}T21:00+09:00` }] });
// 10-21~22에 만든 옛 편처럼 준비.json에 「역할」이 남아 있다 — 넷 안의 값 · 없음 · 넷 밖의 값. 10-23부터 세지 않고 편 줄에 보이기만 한다.
편('lab-a', 판('LAB', '2026-10-20', '권위'), { 판: [{ 계정: 'lab-youtube', 상태: '게시됨' }] });
편('lab-b', 판('LAB', '2026-10-21', '유입'));
편('lab-c', 판('LAB', '2026-10-22', '권위'));
편('lab-e', 판('LAB', '2026-10-23', '전환'), { 판: [{ 계정: 'lab-youtube', 상태: '보류' }] });
편('lab-d', 판('LAB', '2026-10-24'));
편('lab-g', 판('LAB', '2026-10-25', '유입편'));
// synkbrief 편은 SHIFT 블로그 판을 함께 품는다 — synkbrief 줄과 SHIFT 줄 둘로 나온다
편('brief-a', { ...판('synkbrief', '2026-10-21', '전환'), 판: [{ 계정: 'synkbrief-instagram' }, { 계정: 'shift-naverblog' }] });
// 연말: 한 날 두 편(하나는 판 하나만 예약된 「일부」), 해를 넘긴 슬롯, 슬롯 없는 편
편('a', { ...판('LAB', '2026-12-30', '유입'), 판: [{ 계정: 'lab-youtube' }, { 계정: 'lab-instagram' }] },
  { 판: [{ 계정: 'lab-youtube', 상태: '예약됨' }] }, 연말);
편('b', 판('LAB', '2026-12-30', '권위'), null, 연말);
편('c', 판('LAB', '2027-01-02', '전환'), null, 연말);
편('d', { 브랜드: 'LAB', 성격: '상시', 역할: '육성', 제목: '슬롯 없음', 판: [{ 계정: 'lab-youtube' }] }, null, 연말);

test('--json에 한 주 역할 칸(roleGoal·roles·roleIssues)이 없고, 옛 편 준비.json의 역할은 편마다 그대로 남는다', () => {
  const r = JSON.parse(큐('--오늘', '2026-10-21', '--json'));
  for (const key of ['roleGoal', 'roles', 'roleIssues']) assert.equal(Object.hasOwn(r, key), false, key);
  const roles = (brand) => Object.fromEntries(Object.values(r.brands[brand].byDay).flat().map((x) => [x.folder, x.role]));
  assert.deepEqual(roles('LAB'), { 'lab-b': '유입', 'lab-c': '권위', 'lab-e': '전환', 'lab-d': null, 'lab-g': '유입편' });
  assert.deepEqual([roles('synkbrief'), roles('SHIFT')], [{ 'brief-a': '전환' }, { 'brief-a': '전환' }]);
});

test('글 출력에 한 주 목표·이번 주·다음 주·빈 역할·역할 값 확인 줄이 없고, 편 줄은 준비.json의 역할을 그대로 보인다', () => {
  const out = 큐('--오늘', '2026-10-21');
  assert.doesNotMatch(out, /목표|이번 주|다음 주|빈 역할|역할 없음|역할 값 확인/);
  assert.match(out, /^브랜드 +10-21 {2}10-22 {2}10-23 {2}10-24 {2}10-25 {2}비축$/m);
  assert.match(out, /2026-10-21 LAB 승인 대기 · LAB 2026-10-21 · 상시 · 역할 유입 · lab-b/);
  assert.match(out, /2026-10-24 LAB 승인 대기 · LAB 2026-10-24 · 상시 · lab-d/);
  assert.match(out, /2026-10-25 LAB 승인 대기 · LAB 2026-10-25 · 상시 · 역할 유입편 · lab-g/);
});

test('해를 넘기는 날짜, 한 날 두 편(「일부」 하나), 슬롯 없는 편', () => {
  const r = 돌리기(연말, '--오늘', '2026-12-29', '--json');
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.range, ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(j.brands.LAB.byDay['2026-12-30'].map((x) => x.state).sort(), ['승인 대기', '일부']);
  assert.equal(j.brands.LAB.byDay['2027-01-02'].length, 1);
  assert.equal(j.brands.LAB.reserve, 0, '12-30은 「일부」라 채움이 아니다');
  assert.deepEqual(j.unslotted.map((x) => x.title), ['슬롯 없음']);
  assert.match(돌리기(연말, '--오늘', '2026-12-29').stdout, /^LAB {9}· {6}◐ {6}· {6}· {6}○ {6}0일$/m);
});

test('비축 일수는 그대로 내일부터 이어진 「채움」만 센다', () => {
  assert.equal(JSON.parse(큐('--오늘', '2026-10-19', '--json')).brands.LAB.reserve, 1);
});

test('--오늘 값이 실제 있는 날짜가 아니면 멈춘다', () => {
  for (const day of ['1026', '2026-13-45', '2026-02-29']) assert.equal(돌리기(root, '--오늘', day).status, 2, day);
});

// ── 서버 대조·계정별 칸·알림(10-21) ──
// 작업실 캐시(tools/lib/작업실읽기.cjs 모양)를 임시 파일로 넣어 대조를 본다. 텔레그램은 SYNK_HERMES_EXE=file:로 파일에 적는다.
const 대조 = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-대조-'));
test.after(() => fs.rmSync(대조, { recursive: true, force: true }));
fs.writeFileSync(path.join(대조, 'sns-계정.json'), JSON.stringify({ accounts: {
  'yuhobuilds-instagram': { platform: 'instagram', handle: '@yuhobuilds' }, 'yuhobuilds-youtube': { platform: 'youtube', handle: '@yuhobuilds' },
  'lab-youtube': { platform: 'youtube', handle: '@synkkorean', expectedChannelId: 'UClab' } } }));
const 서버 = { checkedAt: '2026-10-21T02:00:00Z', channels: [
  { id: 'ch-ig', platform: 'instagram', handle: 'yuhobuilds' }, { id: 'ch-yt', platform: 'youtube', handle: '@yuhobuilds' },
  { id: 'ch-lab', platform: 'youtube', handle: '@synkkorean', externalId: 'UClab' }],
jobs: [
  { id: 'job-ig', channelId: 'ch-ig', status: 'scheduled', reviewWaiting: true, scheduledAt: '2026-10-22T12:00:00Z' },
  { id: 'job-yt', channelId: 'ch-yt', status: 'scheduled', reviewWaiting: false, scheduledAt: '2026-10-22T12:00:00Z' }],
posts: [{ channelId: 'ch-lab', url: 'https://www.youtube.com/shorts/seen', publishedAt: '2026-10-19T12:05:00Z' }] };
const 캐시 = path.join(대조, '서버.json');
fs.writeFileSync(캐시, JSON.stringify(서버));
// 작업실로 건 편(인스타는 유호님 승인 전, 유튜브는 승인 뒤) · 서버에서 사라진 작업 · 크롬으로 건 편 둘(하나는 실제로 나갔고 하나는 안 나감) · 검사 「고칠 것」
편('yuho-server', { 브랜드: 'yuhobuilds', 슬롯: '2026-10-22', 성격: '상시', 역할: '권위', 제목: '작업실 편', 판: [
  { 계정: 'yuhobuilds-instagram', 시각: '2026-10-22T21:00+09:00' }, { 계정: 'yuhobuilds-youtube', 시각: '2026-10-22T21:00+09:00' }] },
{ 판: [{ 계정: 'yuhobuilds-instagram', 상태: '승인 대기', 방법: '작업실', 작업: 'job-ig' }, { 계정: 'yuhobuilds-youtube', 상태: '승인 대기', 방법: '작업실', 작업: 'job-yt' }] }, 대조);
편('yuho-gone', { 브랜드: 'yuhobuilds', 슬롯: '2026-10-23', 성격: '상시', 제목: '사라진 예약', 판: [{ 계정: 'yuhobuilds-youtube', 시각: '2026-10-23T21:00+09:00' }] },
  { 판: [{ 계정: 'yuhobuilds-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-없음' }] }, 대조);
편('lab-seen', { 브랜드: 'LAB', 슬롯: '2026-10-19', 성격: '상시', 제목: '나간 편', 판: [{ 계정: 'lab-youtube', 시각: '2026-10-19T21:00+09:00' }] },
  { 판: [{ 계정: 'lab-youtube', 상태: '예약됨' }] }, 대조);
편('lab-missing', { 브랜드: 'LAB', 슬롯: '2026-10-20', 성격: '상시', 제목: '안 나간 편', 판: [{ 계정: 'lab-youtube', 시각: '2026-10-20T21:00+09:00' }] },
  { 판: [{ 계정: 'lab-youtube', 상태: '예약됨' }] }, 대조);
편('lab-fix', { 브랜드: 'LAB', 슬롯: '2026-10-23', 성격: '상시', 제목: '고칠 편', 판: [{ 계정: 'lab-youtube', 시각: '2026-10-23T21:00+09:00' }], 검사: { 결과: '고칠 것', 파일: [] } }, null, 대조);

function 대조큐(...args) {
  const r = spawnSync(process.execPath, [tool, '--폴더', 대조, '--서버캐시', 캐시, '--오늘', '2026-10-21', ...args],
    { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(대조, '상태'), SYNK_HERMES_EXE: 'file:' + path.join(대조, '보낸글.txt') } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test('작업실 판은 서버 작업 상태로 — 유호님 승인 전은 채움이 아니고, 서버에서 사라진 예약은 경고', () => {
  const r = JSON.parse(대조큐('--json'));
  const day = r.brands.yuhobuilds.byDay['2026-10-22'][0];
  assert.deepEqual(day.plates.map((p) => [p.account, p.state]), [['yuhobuilds-instagram', '승인 대기'], ['yuhobuilds-youtube', '예약됨']]);
  assert.equal(day.state, '일부');
  assert.equal(r.brands.yuhobuilds.byDay['2026-10-23'][0].plates[0].state, '서버에 없음');
  assert.ok(r.warnings.some((w) => w.startsWith('예약됨인데 서버에 없음: yuhobuilds-youtube · yuho-gone')));
  assert.equal(r.server.checkedAt, '2026-10-21T02:00:00.000Z');
});

test('크롬으로 건 판은 슬롯 2시간 뒤 실제 공개 게시물로 대조한다 — 있으면 게시됨, 없으면 「슬롯이 지났는데 나가지 않음」', () => {
  const r = JSON.parse(대조큐('--json', '--일수', '3'));
  assert.ok(r.warnings.some((w) => w.startsWith('슬롯이 지났는데 나가지 않음: lab-youtube · 2026-10-20 · lab-missing')));
  assert.ok(!r.warnings.some((w) => w.includes('lab-seen')));
});

test('계정별 줄·검사 「고칠 것」 표시', () => {
  const r = JSON.parse(대조큐('--json'));
  const yt = r.accounts.find((a) => a.account === 'yuhobuilds-youtube');
  assert.deepEqual(yt.byDay['2026-10-22'].map((p) => p.state), ['예약됨']);
  assert.equal(yt.reserve, 1, '내일(10-22) 예약됨, 10-23은 서버에 없음');
  assert.equal(r.accounts.find((a) => a.account === 'yuhobuilds-instagram').reserve, 0);
  assert.deepEqual(r.fix.map((x) => x.folder), ['lab-fix']);
  const out = 대조큐();
  assert.match(out, /^LAB {9}· {6}· {6}✗/m, '10-23 LAB 칸이 ✗');
  assert.match(out, /^yuhobuilds-youtube +· +● +○ +· +· +1일$/m);
  assert.match(out, /lab-fix · 검사 고칠 것/);
  assert.match(out, /! 예약됨인데 서버에 없음/);
});

test('--알림은 대조 경고·검사 「고칠 것」을 비축 목표 없이 한 통으로(승인 대기 줄은 10-30부터 넣지 않음), 같은 날 같은 내용은 다시 보내지 않는다', () => {
  const sentFile = path.join(대조, '보낸글.txt');
  fs.rmSync(sentFile, { force: true });
  fs.rmSync(path.join(대조, '상태'), { recursive: true, force: true });
  const first = JSON.parse(대조큐('--json', '--알림'));
  assert.equal(first.alert.sent, true);
  const text = fs.readFileSync(sentFile, 'utf8');
  assert.match(text, /^\[게시 큐\] 2026-10-21\n/);
  assert.doesNotMatch(text, /비축|목표/);
  assert.doesNotMatch(text, /승인 대기|검토 링크/);
  assert.match(text, /^! 예약됨인데 서버에 없음: yuhobuilds-youtube · yuho-gone$/m);
  assert.match(text, /^! 슬롯이 지났는데 나가지 않음: lab-youtube · 2026-10-20 · lab-missing$/m);
  assert.match(text, /^검사 「고칠 것」 편: lab-fix$/m);
  const again = JSON.parse(대조큐('--json', '--알림'));
  assert.deepEqual(again.alert, { sent: false, reason: 'same-today' });
  assert.equal(fs.readFileSync(sentFile, 'utf8').split('---').length, 2, '한 통만');
});

test('12-07 헤르메스 소음 정리 — 3일 넘게 지난 「슬롯이 지났는데 나가지 않음」만 텔레그램에서 빠지고, warnings · 서버에 없음 경고는 그대로', () => {
  const { staleUnsent } = require('../tools/예약큐.js');
  assert.equal(staleUnsent('슬롯이 지났는데 나가지 않음: lab-youtube · 2026-10-20 · lab-missing', '2026-10-23'), false, '3일째는 알린다');
  assert.equal(staleUnsent('슬롯이 지났는데 나가지 않음: lab-youtube · 2026-10-20 · lab-missing', '2026-10-24'), true, '4일째부터 뺀다');
  assert.equal(staleUnsent('슬롯이 지났는데 나가지 않음: lab-mx-youtube · 2026-10-11(현지 날짜, 한국 10-12 04:00) · 편', '2026-10-21'), true);
  assert.equal(staleUnsent('예약됨인데 서버에 없음: yuhobuilds-youtube · yuho-gone', '2026-12-01'), false);
  assert.equal(staleUnsent('거둔 판(보류)인데 작업실 서버에는 예약됨: lab-youtube · 2026-10-01', '2026-12-01'), false);
  // GC11: 뉴욕(한국보다 늦은) 계정은 현지 날짜가 하루 앞으로 찍힌다 — 69시간 지난 경고는 숨지 않는다(72시간(3일) 넘게 지난 것만 뺀다)
  const 뉴욕 = '슬롯이 지났는데 나가지 않음: lab-us-youtube · 2026-10-20(현지 날짜, 한국 10-21 10:00) · 편'; // 10-20 21:00 EDT = 10-21 01:00Z
  const 뉴욕시각 = Date.parse('2026-10-20T21:00:00-04:00');
  assert.equal(staleUnsent(뉴욕, '2026-10-24'), false, '글만 있을 때도 한국 날짜(10-21)로 세어 3일 — 알린다');
  assert.equal(staleUnsent(뉴욕, '2026-10-24', { at: 뉴욕시각, now: 뉴욕시각 + 69 * 3600_000 }), false, '69시간은 알린다');
  assert.equal(staleUnsent(뉴욕, '2026-10-24', { at: 뉴욕시각, now: 뉴욕시각 + 73 * 3600_000 }), true, '72시간 넘으면 뺀다');
  assert.equal(staleUnsent(뉴욕, '2026-10-25'), true, '한국 날짜로 4일째부터 뺀다');
  assert.equal(staleUnsent('슬롯이 지났는데 나가지 않음: lab-youtube · 2026-10-20 · x', '2026-10-24', { at: Date.parse('2026-10-20T23:00:00+09:00'), now: Date.parse('2026-10-23T22:00:00+09:00') }), false, '실제 시각이 있으면 날짜 차이보다 먼저');
  const state = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-묵은슬롯-'));
  try {
    const sentFile = path.join(state, '보낸글.txt');
    const run = (today) => {
      const env = { ...process.env, SYNK_QUEUE_DIR: path.join(state, today), SYNK_HERMES_EXE: 'file:' + sentFile };
      delete env.SYNK_QUEUE_STOCK_ALERTS; // 부모 셸 환경이 「기본 꺼짐」 확인을 흔들지 않게(GB14)
      return spawnSync(process.execPath, [tool, '--폴더', 대조, '--서버캐시', 캐시, '--오늘', today, '--json', '--알림'], { encoding: 'utf8', env });
    };
    const r = run('2026-10-25');
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(r.stdout);
    assert.ok(j.warnings.some((w) => w.startsWith('슬롯이 지났는데 나가지 않음: lab-youtube · 2026-10-20 · lab-missing')), '--json warnings에는 남는다');
    const text = fs.existsSync(sentFile) ? fs.readFileSync(sentFile, 'utf8') : '';
    assert.doesNotMatch(text, /나가지 않음: lab-youtube · 2026-10-20/, '닷새 지난 슬롯은 텔레그램 밖');
    assert.match(text, /^! 예약됨인데 서버에 없음: yuhobuilds-youtube · yuho-gone$/m, '서버에 없음 경고는 그대로');
    // 비축 · 오늘 빈 계정 알림은 기본 꺼짐(SYNK_QUEUE_STOCK_ALERTS 없음)
    assert.deepEqual(j.reserveAlert, { sent: false, reason: 'stock-alerts-muted' });
    assert.deepEqual(j.todayAlert, { sent: false, reason: 'stock-alerts-muted' });
    assert.doesNotMatch(text, /\[비축\]|\[오늘 빈 계정\]/);
  } finally { fs.rmSync(state, { recursive: true, force: true }); }
});

// ── 비축 목표 없앰(10-23): 비축이 0일이어도 알릴 것이 없으면 보내지 않는다. 서버 캐시 없이(--폴더만) 돌린다. ──
const 조용 = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-조용-'));
test.after(() => fs.rmSync(조용, { recursive: true, force: true }));

function 알림만(base, today) {
  const sentFile = path.join(base, '보낸글.txt');
  const r = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', today, '--json', '--알림'],
    { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태'), SYNK_HERMES_EXE: 'file:' + sentFile } });
  assert.equal(r.status, 0, r.stderr);
  return { report: JSON.parse(r.stdout), sent: fs.existsSync(sentFile) ? fs.readFileSync(sentFile, 'utf8') : null };
}

test('--알림은 비축이 0일이어도 경고·승인 대기·고칠 것이 없으면 보내지 않고, 경고가 생기면 보낸다 — 보류 편은 검사가 「고칠 것」이어도 세지 않는다', () => {
  const base = path.join(조용, '비축0');
  // 슬롯이 아직 안 온 LAB 편(게시결과 없음, 옛 역할 칸 그대로) · 보류한 synkbrief 편(검사 「고칠 것」)
  편('quiet-lab', 판('LAB', '2026-10-20', '유입'), null, base);
  편('quiet-held', { ...판('synkbrief', '2026-10-21'), 검사: { 결과: '고칠 것', 파일: [] } }, { 판: [{ 계정: 'synkbrief-youtube', 상태: '보류' }] }, base);
  const quiet = 알림만(base, '2026-10-19');
  assert.deepEqual(['LAB', 'synkbrief', 'yuhobuilds'].map((b) => quiet.report.brands[b].reserve), [0, 0, 0]);
  assert.deepEqual([quiet.report.warnings, quiet.report.fix, quiet.report.alert], [[], [], { sent: false, reason: 'nothing' }]);
  assert.equal(quiet.sent, null, '보내지 않았다');
  // 이틀 뒤에는 10-20 슬롯이 지났는데 예약도 게시도 안 된 LAB 편이 경고가 된다(보류한 편은 경고도 고칠 것도 아니다)
  const late = 알림만(base, '2026-10-21');
  assert.equal(late.report.alert.sent, true);
  assert.equal(late.sent, '[게시 큐] 2026-10-21\n! 슬롯이 지났는데 예약도 게시도 안 됨: lab-youtube · 2026-10-20 · quiet-lab\n---\n');
});

test('--알림은 작업실 승인 대기만 있으면 보내지 않고(10-30 「텔레그램으로 검수승인 안해도 돼」), 검사 「고칠 것」 하나만 있어도 보낸다', () => {
  const wait = path.join(조용, '승인대기');
  편('wait', 판('yuhobuilds', '2026-10-22'), { 판: [{ 계정: 'yuhobuilds-youtube', 상태: '승인 대기', 방법: '작업실', 작업: 'job-1' }] }, wait);
  const w = 알림만(wait, '2026-10-21');
  assert.deepEqual([w.report.alert, w.sent], [{ sent: false, reason: 'nothing' }, null]);
  // 고칠 것 편이 SHIFT 블로그 판을 품으면 synkbrief 줄과 SHIFT 줄 둘로 잡히지만 알림에는 한 번만 적는다
  const fix = path.join(조용, '고칠것');
  편('fix', { ...판('synkbrief', '2026-10-22'), 판: [{ 계정: 'synkbrief-instagram' }, { 계정: 'shift-naverblog' }], 검사: { 결과: '고칠 것', 파일: [] } }, null, fix);
  const r = 알림만(fix, '2026-10-21');
  assert.deepEqual(r.report.fix.map((x) => x.brand).sort(), ['SHIFT', 'synkbrief']);
  assert.equal(r.sent, '[게시 큐] 2026-10-21\n검사 「고칠 것」 편: fix\n---\n');
});

test('--알림은 같은 날 내용이 A → A·B → A로 바뀌었다 돌아와도 A를 다시 보내지 않는다(10-23 GPT 검수)', () => {
  const base = path.join(조용, '되돌아옴');
  편('late-a', 판('LAB', '2026-10-20'), null, base);
  assert.equal(알림만(base, '2026-10-21').report.alert.sent, true, 'A 처음');
  편('late-b', 판('yuhobuilds', '2026-10-20'), null, base);
  assert.equal(알림만(base, '2026-10-21').report.alert.sent, true, 'A·B 처음');
  fs.rmSync(path.join(base, 'late-b'), { recursive: true, force: true });
  const back = 알림만(base, '2026-10-21');
  assert.deepEqual(back.report.alert, { sent: false, reason: 'same-today' }, 'A로 돌아온 같은 날');
  assert.equal(back.sent.split('\n---\n').filter(Boolean).length, 2, '보낸 글은 두 통');
  // 다음 날에는 같은 A도 새로 보낸다
  assert.equal(알림만(base, '2026-10-22').report.alert.sent, true, '다음 날 A');
});

// ── 매일 판 줄 · 비축 목표 4일(10-26 유호님 「하루에 모든 계정에 하나씩 … 며칠 전에 이미 예약으로 준비해 둬야 해」) ──
// sns-계정.json의 dailyLine · dailyBlocked · dailyOff로 줄 표를 내고, 21시 뒤 하루 한 번 비축이 4일보다 모자라면 알린다.
const 매일 = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-매일-'));
test.after(() => fs.rmSync(매일, { recursive: true, force: true }));
const 매일계정 = { accounts: {
  'lab-youtube': { brand: 'LAB', platform: 'youtube', dailyLine: 'LAB 영어' },
  'lab-instagram': { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골' },
  'lab-tiktok': { brand: 'LAB', platform: 'tiktok', dailyLine: 'LAB 몽골' },
  'synkbrief-youtube': { brand: 'SHIFT', platform: 'youtube', dailyLine: 'synkbrief' },
  'shift-naverblog': { brand: 'SHIFT', platform: 'naver-blog', dailyLine: 'synkbrief' },
  'yuhobuilds-x': { brand: 'SHIFT', platform: 'x', dailyLine: 'yuhobuilds', dailyBlocked: 'ego 로그아웃 — 유호님 로그인' },
  'lab-us-youtube': { brand: 'LAB', platform: 'youtube', dailyOff: '나라별 LAB — 유호님 답 전' } } };

function 매일판(name, files) {
  const base = path.join(매일, name);
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify(매일계정));
  for (const [folder, prep, result] of files) 편(folder, prep, result, base);
  return base;
}

function 매일큐(base, args, env = {}) {
  const r = spawnSync(process.execPath, [tool, '--폴더', base, '--json', ...args],
    { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태'), SYNK_HERMES_EXE: 'file:' + path.join(base, '보낸글.txt'), SYNK_QUEUE_STOCK_ALERTS: '1', ...env } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

const 한편 = (brand, slot, plates) => ({ 브랜드: brand, 슬롯: slot, 성격: '상시', 제목: `${brand} ${slot}`, 판: plates.map((계정) => ({ 계정, 시각: `${slot}T21:00+09:00` })) });
const 결과 = (rows) => ({ 판: rows.map(([계정, 상태]) => ({ 계정, 상태 })) });
const 기본편 = [
  // LAB 영어: 10-22·10-23 예약됨, 10-24 승인 대기 → 비축 2 · 만듦 3
  ['en-22', 한편('LAB', '2026-10-22', ['lab-youtube']), 결과([['lab-youtube', '예약됨']])],
  ['en-23', 한편('LAB', '2026-10-23', ['lab-youtube']), 결과([['lab-youtube', '예약됨']])],
  ['en-24', 한편('LAB', '2026-10-24', ['lab-youtube']), 결과([['lab-youtube', '승인 대기']])],
  // LAB 몽골: 10-22 두 계정 다 예약됨, 10-23 여러 장 편이라 인스타만 → 틱톡 칸이 비어 비축 1
  ['mn-22', 한편('LAB', '2026-10-22', ['lab-instagram', 'lab-tiktok']), 결과([['lab-instagram', '예약됨'], ['lab-tiktok', '예약됨']])],
  ['mn-23', 한편('LAB', '2026-10-23', ['lab-instagram']), 결과([['lab-instagram', '예약됨']])],
  // synkbrief: 블로그 판은 영상 판이 예약·게시면 채움 — 10-22는 ●, 10-23은 영상이 승인 대기라 ○
  ['brief-22', 한편('synkbrief', '2026-10-22', ['synkbrief-youtube', 'shift-naverblog']), 결과([['synkbrief-youtube', '예약됨']])],
  ['brief-23', 한편('synkbrief', '2026-10-23', ['synkbrief-youtube', 'shift-naverblog']), 결과([['synkbrief-youtube', '승인 대기']])],
];

test('매일 판 줄 표 — 줄 비축은 그 줄의 모든 계정이 예약·게시인 날, 블로그는 영상 판을 따르고, 막힌 계정은 셈에서 빠진다', () => {
  const r = 매일큐(매일판('줄', 기본편), ['--오늘', '2026-10-21']);
  assert.equal(r.lead, 4);
  assert.deepEqual(r.lines.map((l) => [l.line, l.reserve, l.made]), [['LAB 영어', 2, 3], ['LAB 몽골', 1, 1], ['synkbrief', 1, 2]]);
  const mn = r.lines.find((l) => l.line === 'LAB 몽골');
  assert.deepEqual([mn.byDay['2026-10-22'].mark, mn.byDay['2026-10-23'].mark, mn.byDay['2026-10-24'].mark], ['●', '◐', '·']);
  assert.deepEqual(mn.byDay['2026-10-23'].cells, { 'lab-instagram': '채움', 'lab-tiktok': '빔' });
  const brief = r.lines.find((l) => l.line === 'synkbrief');
  assert.deepEqual([brief.byDay['2026-10-22'].mark, brief.byDay['2026-10-23'].mark], ['●', '○']);
  assert.equal(r.reserve, 1, '맨 위 비축은 줄 비축의 최솟값');
  assert.deepEqual(r.blocked, [{ account: 'yuhobuilds-x', reason: 'ego 로그아웃 — 유호님 로그인', line: 'yuhobuilds' }]);
  assert.equal(r.lines.some((l) => l.line === 'yuhobuilds'), false, '막힌 계정만 있는 줄은 셈하지 않는다');
  // 매일 판 계정은 편이 없어도 계정별 줄이 있고, 매일 판 밖 계정은 편이 없으면 나오지 않는다
  const accounts = r.accounts.map((x) => x.account);
  assert.ok(accounts.includes('lab-tiktok') && !accounts.includes('lab-us-youtube') && !accounts.includes('yuhobuilds-x'));
  const out = spawnSync(process.execPath, [tool, '--폴더', path.join(매일, '줄'), '--오늘', '2026-10-21'], { encoding: 'utf8' }).stdout;
  assert.match(out, /^비축 1일 \/ 목표 4일\(LAB 줄 5일\) · 매일 판 줄/m);
  assert.match(out, /^ {2}LAB 몽골 빈 칸: 10-23 lab-tiktok 만든 편 없음 · 10-24 만든 편 없음 · 10-25 만든 편 없음$/m);
  assert.match(out, /^ {2}막혀 셈에서 뺀 계정: yuhobuilds-x\(ego 로그아웃 — 유호님 로그인\)$/m);
});

test('비축 알림은 21시 뒤 하루 한 번, 그 줄 목표(LAB 5일 · 그 밖 4일)보다 모자랄 때만 줄마다 빈 칸을 보낸다', () => {
  const base = 매일판('알림', 기본편);
  const sent = () => (fs.existsSync(path.join(base, '보낸글.txt')) ? fs.readFileSync(path.join(base, '보낸글.txt'), 'utf8') : '');
  assert.deepEqual(매일큐(base, ['--지금', '2026-10-21T20:59+09:00', '--알림']).reserveAlert, { sent: false, reason: 'before-hour' });
  const first = 매일큐(base, ['--지금', '2026-10-21T21:30+09:00', '--알림']).reserveAlert;
  assert.equal(first.sent, true);
  assert.equal(first.text, [
    '[비축] 2026-10-21 · 목표 4일(LAB 줄 5일) · 지금 1일',
    'LAB 영어 2일 — 10-24 승인·예약 전 · 10-25 만든 편 없음 · 10-26 만든 편 없음',
    'LAB 몽골 1일 — 10-23 lab-tiktok 만든 편 없음 · 10-24 만든 편 없음 · 10-25 만든 편 없음 · 10-26 만든 편 없음',
    'synkbrief 1일 — 10-23 승인·예약 전 · 10-24 만든 편 없음 · 10-25 만든 편 없음',
    '「만든 편 없음」은 19:30 후보에서 번호를 골라 주시면 07시가 만들고, 「승인·예약 전」은 작업실 자동 예약이나 14시 게시 회차가 채워요'].join('\n'));
  assert.ok(sent().includes('[비축] 2026-10-21'));
  assert.deepEqual(매일큐(base, ['--지금', '2026-10-21T23:00+09:00', '--알림']).reserveAlert, { sent: false, reason: 'same-today' });
  // 다음 날 21시 뒤에는 다시 본다
  assert.equal(매일큐(base, ['--지금', '2026-10-22T21:10+09:00', '--알림']).reserveAlert.sent, true);
  // 나흘이 찼으면 4일 목표 줄(synkbrief)은 조용하고, LAB 줄(11-10부터 5일 목표)만 닷새째 빈 칸을 보낸다
  const days = (list) => list.flatMap((d) => [
    [`en-${d}`, 한편('LAB', `2026-10-${d}`, ['lab-youtube']), 결과([['lab-youtube', '게시됨']])],
    [`mn-${d}`, 한편('LAB', `2026-10-${d}`, ['lab-instagram', 'lab-tiktok']), 결과([['lab-instagram', '예약됨'], ['lab-tiktok', '예약됨']])],
    [`brief-${d}`, 한편('synkbrief', `2026-10-${d}`, ['synkbrief-youtube', 'shift-naverblog']), 결과([['synkbrief-youtube', '예약됨']])]]);
  const four = 매일큐(매일판('나흘', days(['22', '23', '24', '25'])), ['--지금', '2026-10-21T21:30+09:00', '--알림']);
  assert.equal(four.reserve, 4);
  assert.equal(four.reserveAlert.sent, true);
  assert.equal(four.reserveAlert.text.split('\n').slice(0, 3).join('\n'), ['[비축] 2026-10-21 · 목표 4일(LAB 줄 5일) · 지금 4일', 'LAB 영어 4일 — 10-26 만든 편 없음', 'LAB 몽골 4일 — 10-26 만든 편 없음'].join('\n'));
  assert.equal(four.reserveAlert.text.includes('synkbrief'), false);
  // 닷새가 찼으면 보내지 않는다(--알림은 --일수를 안 줘도 오늘 + 5일을 본다)
  const r = 매일큐(매일판('가득', days(['22', '23', '24', '25', '26'])), ['--지금', '2026-10-21T21:30+09:00', '--알림']);
  assert.equal(r.reserve, 5);
  assert.equal(r.range.length, 6);
  assert.deepEqual(r.reserveAlert, { sent: false, reason: 'enough' });
});

test('보류 판(버린 편)의 옛 검사 「고칠 것」은 같은 날 다른 편 칸을 막지 않는다 — 10-30 B2 보류 + B15', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-보류칸-'));
  try {
    편('held', { ...판('synkbrief', '2026-10-30'), 검사: { 결과: '고칠 것', 파일: [] } }, { 판: [{ 계정: 'synkbrief-youtube', 상태: '보류' }] }, base);
    편('next', 판('synkbrief', '2026-10-30'), null, base);
    const r = 돌리기(base, '--오늘', '2026-10-30');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^synkbrief +○/m, '브랜드 줄은 승인 대기(○)');
    assert.match(r.stdout, /^synkbrief-youtube +○/m, '계정 줄도 ○');
    assert.doesNotMatch(r.stdout, /^synkbrief +✗/m);
    // 보류 판만 남으면 그날은 ×(새 편 칸)
    fs.rmSync(path.join(base, 'next'), { recursive: true, force: true });
    assert.match(돌리기(base, '--오늘', '2026-10-30').stdout, /^synkbrief +×/m);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('걸린 줄 뒤에 보류를 덧붙인 판(취소됨 → 예약됨 → 보류 — 11-09 「11월 14일까지 전부 삭제」)은 거둔 칸이다 — 채움(●)이 아니라 새 편 칸(11-11 Fable 5.2 검수 P1-2)', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-거둔칸-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  편('pulled', 판('synkbrief', '2026-11-11'), { 판: [
    { 계정: 'synkbrief-youtube', 상태: '취소됨', 작업: 'job-1' },
    { 계정: 'synkbrief-youtube', 상태: '예약됨', 시각: '2026-11-11T21:00+09:00' },
    { 계정: 'synkbrief-youtube', 상태: '보류', 보류: '예약을 거뒀다' }] }, base);
  const r = 돌리기(base, '--오늘', '2026-11-11');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^synkbrief-youtube +×/m, '거둔 칸은 새 편 칸 — 「예약됨」으로 읽으면 그날 새 편이 안 걸린다');
  assert.doesNotMatch(r.stdout, /^synkbrief-youtube +●/m);
});

test('⑱ 돌림 원본 — 씨앗 판이 나간 뒤 다시 검사해 기록에 판본 영상만 남아도, 씨앗 영상을 맹검한 기록은 「맹검 뒤 영상 바뀜」으로 헛막지 않는다(11-11 Fable 5.2 검수 P1-1 「화날때」)', (t) => {
  미학막음(t);
  // 저장소 꼴 임시 마당 — 검사 기록의 경로는 --폴더의 두 단계 위 기준이라(checkOf), docs/마케팅 아래에 편을 두고 실제 파일 값을 적는다.
  // 그러지 않으면 「다시 검사」로 빠져 ⑱ 까닭이 늘 비고, 이 시험이 옛 코드에서도 통과한다(11-11 Fable 5.2 다시 검수 P2-2).
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-돌림맹검-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true }); // 게시묶음.repoOf가 이 마당을 저장소 뿌리로 잡게
  const 맹검of = (영상) => ({ 만든때: new Date(Date.now() + 5000).toISOString(), 영상: [영상], 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  const 원본 = (name, 맹검영상) => {
    const dir = path.join(base, name, '게시');
    fs.mkdirSync(path.join(dir, 'seed'), { recursive: true });
    fs.mkdirSync(path.join(dir, '판본', 'MX'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'seed', 'video.mp4'), 'seed');
    const mx = path.join(dir, '판본', 'MX', 'video.mp4');
    fs.writeFileSync(mx, 'mx');
    const st = fs.statSync(mx);
    const prep = { 브랜드: 'LAB', 슬롯: '2026-11-12', 성격: '상시', 제목: name, AI표시: false,
      판: [{ 계정: 'lab-instagram', 시각: '2026-11-05T21:00+09:00', 파일: 'seed/video.mp4' },
        { 계정: 'lab-mx-youtube', 시각: '2026-11-12T13:00:00-06:00', 파일: '판본/MX/video.mp4', 돌림: true }],
      돌림: { 판본: { MX: { 파일: '게시/판본/MX/video.mp4' } } },
      // 돌림 판을 단 뒤 다시 검사한 기록 — 이미 나간 씨앗 판은 다시 재지 않아 판본 영상만 남는다(지금 파일과 맞는 값)
      검사: { 결과: '확인할 것', 파일: [{ 경로: `docs/마케팅/${name}/게시/판본/MX/video.mp4`, 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(),
        sha256: '1'.repeat(64), 오디오비트레이트: [{ channels: 2, actualBps: 333421 }] }] } };
    편(name, prep, { 판: [{ 계정: 'lab-instagram', 상태: '게시됨' }] }, base, 맹검of(맹검영상));
  };
  // 씨앗 영상으로 맹검받은 원본 — 막히면 안 된다
  원본('LAB_원본', { 이름: 'video.mp4', 파일: '게시/seed/video.mp4' });
  // 견줌: 이 편의 어느 판 영상도 아닌 영상으로 맹검받은 원본 — 이쪽은 막혀야 ⑱이 실제로 돈 것이다
  원본('LAB_다른영상', { 이름: 'other.mp4', 파일: '게시/other.mp4' });
  const r = 돌리기(base, '--오늘', '2026-11-11', '--일수', '7', '--json');
  assert.equal(r.status, 0, r.stderr);
  const fix = Object.fromEntries(JSON.parse(r.stdout).fix.map((x) => [x.folder, `${x.check}:${x.checkWhy}`]));
  assert.deepEqual(fix, { LAB_다른영상: '고칠 것:맹검 뒤 영상 바뀜' }, '씨앗 영상을 맹검한 원본은 안 막고, 다른 영상을 맹검한 편만 막는다');
});
test('오늘 빈 계정 — 오늘 칸이 예약·게시 전인 계정을 줄로 보이고, 알림은 17시 · 21시 뒤 한 번씩, 다 차면 보내지 않는다', () => {
  // 10-23: LAB 영어 예약됨(채움) · LAB 몽골 인스타만 예약됨(틱톡 빔) · synkbrief 영상 승인 대기(블로그도 영상을 따라 승인·예약 전)
  const base = 매일판('오늘빈계정', 기본편);
  const r = 매일큐(base, ['--오늘', '2026-10-23']);
  assert.deepEqual(r.todayGaps.map((g) => [g.line, g.account, g.why]), [
    ['LAB 몽골', 'lab-tiktok', '만든 편 없음'],
    ['synkbrief', 'synkbrief-youtube', '승인·예약 전'],
    ['synkbrief', 'shift-naverblog', '승인·예약 전']]);
  const out = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', '2026-10-23'], { encoding: 'utf8' }).stdout;
  assert.match(out, /^ {2}오늘\(10-23\) 빈 계정: LAB 몽골 — lab-tiktok 만든 편 없음 · synkbrief — synkbrief-youtube 승인·예약 전, shift-naverblog 승인·예약 전$/m);
  assert.deepEqual(매일큐(base, ['--지금', '2026-10-23T16:59+09:00', '--알림']).todayAlert, { sent: false, reason: 'before-hour' });
  const first = 매일큐(base, ['--지금', '2026-10-23T17:30+09:00', '--알림']).todayAlert;
  assert.equal(first.sent, true);
  assert.equal(first.text, [
    '[오늘 빈 계정] 2026-10-23 · 3곳이 아직 예약·게시 전',
    'LAB 몽골 — lab-tiktok 만든 편 없음',
    'synkbrief — synkbrief-youtube 승인·예약 전, shift-naverblog 승인·예약 전',
    '막혀 못 올리는 계정: yuhobuilds-x(ego 로그아웃 — 유호님 로그인)',
    '오늘 안에 채워요 — 관문을 못 넘은 칸은 가장 나은 판으로(제작 절차 「매일 한 편」), 「승인·예약 전」은 작업실 자동 예약이나 게시 세션이 채워요'].join('\n'));
  assert.deepEqual(매일큐(base, ['--지금', '2026-10-23T18:00+09:00', '--알림']).todayAlert, { sent: false, reason: 'same-window' });
  assert.equal(매일큐(base, ['--지금', '2026-10-23T21:05+09:00', '--알림']).todayAlert.sent, true, '21시 뒤 한 번 더');
  assert.deepEqual(매일큐(base, ['--지금', '2026-10-23T23:30+09:00', '--알림']).todayAlert, { sent: false, reason: 'same-window' });
  // 10-22는 모든 줄이 예약 · 게시라 보내지 않고 줄도 없다
  const full = 매일큐(base, ['--지금', '2026-10-22T21:30+09:00', '--알림']);
  assert.deepEqual(full.todayGaps, []);
  assert.deepEqual(full.todayAlert, { sent: false, reason: 'filled' });
});

test('dailyDays 계정은 그 요일에만 — 다른 요일 빈 칸은 쉼(–)으로 비축에 들고 빈 칸이 아니며, 쉬는 날에 편이 있으면 그 편대로 센다', () => {
  const base = path.join(매일, '요일');
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: {
    'yuhobuilds-youtube': { brand: 'yuhobuilds', platform: 'youtube', dailyLine: 'yuhobuilds', dailyDays: '월수금' },
    'yuhobuilds-instagram': { brand: 'yuhobuilds', platform: 'instagram', dailyLine: 'yuhobuilds', dailyDays: '월수금' } } }));
  // 오늘 10-28(수) · 10-29 목 쉼 · 10-30 금 두 계정 예약됨 · 10-31 토 유튜브만 승인 대기 · 11-01 일 쉼
  편('y-30', 한편('yuhobuilds', '2026-10-30', ['yuhobuilds-youtube', 'yuhobuilds-instagram']), 결과([['yuhobuilds-youtube', '예약됨'], ['yuhobuilds-instagram', '예약됨']]), base);
  편('y-31', 한편('yuhobuilds', '2026-10-31', ['yuhobuilds-youtube']), 결과([['yuhobuilds-youtube', '승인 대기']]), base);
  // 쉬는 날(일)의 보류 판은 나가지도 채울 것도 없으니 쉼 — 「새 편 칸」으로 올라가지 않는다
  편('y-01', 한편('yuhobuilds', '2026-11-01', ['yuhobuilds-youtube']), 결과([['yuhobuilds-youtube', '보류']]), base);
  const r = 매일큐(base, ['--오늘', '2026-10-28']);
  const y = r.lines.find((l) => l.line === 'yuhobuilds');
  assert.deepEqual(['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'].map((d) => y.byDay[d].mark), ['–', '●', '○', '–']);
  assert.deepEqual(y.byDay['2026-10-31'].cells, { 'yuhobuilds-youtube': '만듦', 'yuhobuilds-instagram': '쉼' });
  assert.deepEqual([y.reserve, y.made], [2, 4]);
  assert.equal(r.brands.yuhobuilds.reserve, 2);
  const row = (a) => r.accounts.find((x) => x.account === a);
  assert.deepEqual([row('yuhobuilds-youtube').reserve, row('yuhobuilds-instagram').reserve], [2, 4]);
  const out = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', '2026-10-28'], { encoding: 'utf8' }).stdout;
  assert.match(out, /^ {2}yuhobuilds 빈 칸: 10-31 승인·예약 전$/m, '쉬는 요일은 빈 칸에 나오지 않는다');
  assert.match(out, /^yuhobuilds-instagram +· +– +● +– +– +4일$/m);
  assert.match(out, /^yuhobuilds +· +– +● +○ +– +2일$/m, '브랜드 표도 쉬는 날은 –');
  assert.match(spawnSync(process.execPath, [tool, '--폴더', base, '--계정표'], { encoding: 'utf8' }).stdout, /\| yuhobuilds-youtube \|[^|]*\| yuhobuilds 편\(월 · 수 · 금\) \|/);
  // 요일 글자가 아닌 값은 모든 날을 쉼으로 만들어 줄이 조용히 멈추니 막는다
  const bad = path.join(매일, '요일-틀림');
  fs.mkdirSync(bad, { recursive: true });
  fs.writeFileSync(path.join(bad, 'sns-계정.json'), JSON.stringify({ accounts: { 'yuhobuilds-youtube': { brand: 'yuhobuilds', platform: 'youtube', dailyLine: 'yuhobuilds', dailyDays: 'MWF' } } }));
  const refused = spawnSync(process.execPath, [tool, '--폴더', bad, '--오늘', '2026-10-28'], { encoding: 'utf8' });
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /dailyDays는 요일 글자로만/);
});

test('같은 날 같은 계정에 두 편이면 경고(블로그는 빼고), 작업실 검토 링크가 승인 전에 만료되거나 24시간 안이면 경고 — 링크 글자는 읽지도 적지도 않는다', () => {
  const base = 매일판('겹침', [
    ['en-a', 한편('LAB', '2026-10-23', ['lab-youtube']), null],
    ['en-b', 한편('LAB', '2026-10-23', ['lab-youtube']), null],
    ['brief-a', 한편('synkbrief', '2026-10-23', ['synkbrief-youtube', 'shift-naverblog']), null],
    ['brief-b', 한편('synkbrief', '2026-10-23', ['shift-naverblog']), null],
    ['wait-soon', 한편('LAB', '2026-10-22', ['lab-instagram']), { 판: [{ 계정: 'lab-instagram', 상태: '승인 대기', 방법: '작업실', 작업: 'job-1' }] }],
    ['wait-gone', 한편('LAB', '2026-10-24', ['lab-instagram']), { 판: [{ 계정: 'lab-instagram', 상태: '승인 대기', 방법: '작업실', 작업: 'job-2' }] }],
    ['approved', 한편('LAB', '2026-10-25', ['lab-instagram']), { 판: [{ 계정: 'lab-instagram', 상태: '예약됨', 방법: '작업실', 작업: 'job-3' }] }]]);
  const links = path.join(base, '링크');
  fs.mkdirSync(links);
  const 링크 = (편, 만료) => fs.writeFileSync(path.join(links, `${편}.json`), JSON.stringify({ 편, 만료, 링크: 'https://workspace.example/social-review#token=비밀열쇠', 보냄: true }));
  링크('wait-soon', '2026-10-22T10:00:00+09:00');
  링크('wait-gone', '2026-10-21T20:00:00+09:00');
  링크('approved', '2026-10-21T20:00:00+09:00');
  const r = 매일큐(base, ['--지금', '2026-10-21T21:30+09:00'], { SYNK_WORKSPACE_LINK_DIR: links });
  assert.ok(r.warnings.includes('같은 날 두 편: lab-youtube · 2026-10-23 · en-a, en-b'), r.warnings.join('\n'));
  assert.equal(r.warnings.some((w) => /shift-naverblog/.test(w)), false, '블로그는 겹쳐도 경고하지 않는다');
  assert.ok(r.warnings.includes('검토 링크가 24시간 안에 만료(10-22 10:00): wait-soon'), r.warnings.join('\n'));
  assert.ok(r.warnings.includes('검토 링크가 승인 전에 만료: wait-gone — 14시 게시 작업이 `node tools/작업실예약.js 취소` 뒤 다시 등록'));
  assert.equal(r.warnings.some((w) => /approved/.test(w)), false, '승인된 편은 링크가 만료돼도 괜찮다');
  assert.equal(JSON.stringify(r).includes('비밀열쇠'), false);
  // --폴더만 주면 이 PC의 링크 기록은 읽지 않는다
  assert.equal(매일큐(base, ['--지금', '2026-10-21T21:30+09:00']).warnings.some((w) => /검토 링크/.test(w)), false);
});

test('--계정표는 계정 전수 표를 마크다운으로 — 매일 판 · 막힘 · 밖과 까닭', () => {
  const base = 매일판('표', []);
  const out = spawnSync(process.execPath, [tool, '--폴더', base, '--계정표'], { encoding: 'utf8' }).stdout;
  assert.match(out, /^계정 7개 · 매일 판 5 · 막힘 1 · 매일 판 밖 1$/m);
  assert.match(out, /^\| 계정 \| 핸들 \| 매일 무엇이 \| 올리는 길 \| 며칠 앞서 \| 막힌 것 · 까닭 \|$/m);
  assert.match(out, /^\| lab-youtube \| {2}\| LAB 영어 편 \| 작업실 자동/m);
  assert.match(out, /^\| shift-naverblog \| {2}\| synkbrief 편의 블로그 글 \| 네이버 예약 발행/m);
  assert.match(out, /^\| yuhobuilds-x \| {2}\| yuhobuilds 편 \| X 웹 예약\(ego\) \| 로그인 뒤 확인 \| 막힘 — ego 로그아웃 — 유호님 로그인 \|$/m);
  assert.match(out, /^\| lab-us-youtube \| {2}\| 매일 판 밖 \| .* \| 나라별 LAB — 유호님 답 전 \|$/m);
});

test('실제 sns-계정.json — 모든 계정이 매일 판 줄 · 매일 판 밖 가운데 하나이고, 줄 이름은 정해진 여섯 가운데 하나다', () => {
  const real = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'docs', '마케팅', 'sns-계정.json'), 'utf8').replace(/^﻿/, '')).accounts;
  const lines = new Set(['LAB 영어', 'LAB 몽골', 'LAB 두 채널', 'LAB 나라별', 'synkbrief', 'yuhobuilds']);
  for (const [key, a] of Object.entries(real)) {
    assert.equal(Boolean(a.dailyLine) !== Boolean(a.dailyOff), true, `${key}: dailyLine과 dailyOff 가운데 하나만`);
    if (a.dailyLine) assert.ok(lines.has(a.dailyLine), `${key}: 줄 이름 ${a.dailyLine}`);
    if (a.dailyDays !== undefined) assert.match(String(a.dailyDays), /^[일월화수목금토]+$/, `${key}: dailyDays는 요일 글자로만`);
  }
});

// 11-10 LAB 하루 두 편 · 39계정(설계 1): LAB 모든 계정에 줄 · 현지 칸 · IANA 시간대 · 언어 · 나라 · 예약 경로가 있다 — 예약큐 · 검사 ⑩ · ⑫ · ⑯ · 돌림표가 읽는다.
test('실제 sns-계정.json — LAB 40곳(11-19 캄보디아 틱톡, 12-03 네팔 · 우즈베키스탄 유튜브와 베트남 인스타가 더해짐) 모두 줄(12-18 해외 유튜브를 매일 줄에서 분리하고 옛 줄 보존) · 현지 칸(13:00 이야기 · 21:00 노래, 텔레그램은 21:00 노래 하나 — 11-10 밤 퀴즈에서 노래로, 우즈베크 텔레그램은 11-20부터 13:00 이야기도) · 시간대 · 언어 · 경로', () => {
  const T = require('../tools/lib/계정시간.js');
  const real = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'docs', '마케팅', 'sns-계정.json'), 'utf8').replace(/^﻿/, '')).accounts;
  const lab = Object.entries(real).filter(([, a]) => a.brand === 'LAB');
  assert.equal(lab.length, 40); // 12-09 휴면 LAB 유튜브 3곳(뉴질랜드·호주·캐나다)을 SYNK 엔터테인먼트 IP 공식 채널(PULSE)로 전환. 11-19 쉬던 yuhobuilds 틱톡을 LAB 캄보디아 틱톡(lab-kh-tiktok)으로 바꿨고, 12-03 5개국 보강으로 네팔 · 우즈베키스탄 유튜브(77yuhbs 브랜드 채널)를 열고 베트남 인스타(@synklab.vn) 가입을 확인했다
  // 12-03 유호님 확정 — 중복 제재 · 반응 부진 23곳은 매일 판에서 뺐다(계정은 원장에 둔다). 매일 판 LAB은 17곳에 새 유튜브 둘과 베트남 인스타를 더해 20곳
  // (베트남 인스타는 12-03 낮에 줄에만 들고 dailyFrom 「미정」이었다가, 그날 저녁 프로필 세팅과 작업실 Meta 연결을 확인해 3일 워밍업 뒤 12-06에 연다)
  // 12-17부터 판본 쉬기(tools/판본쉬기.js — 28일 8편 이상 · 조회 가운데값 10회 미만 · 최고 200회 미만)가 쉬게 하고 되살리는 계정은 도구의 표식으로 센다
  // 12-18 멕시코도 아래 유튜브 보류로 전환했다. 자동 쉼과 유호님이 정한 보류를 따로 센다.
  const 유튜브보류 = ['np', 'uz', 'mx', 'vn'].map(k => 'lab-' + k + '-youtube');
  const 전용원작 = ['us', 'br', 'jp', 'tw'].map(k => 'lab-' + k + '-youtube');
  const 개별편성 = ['lab-uz-instagram','lab-mm-tiktok','lab-jp-instagram','lab-vn-instagram'];
  const 돌림제외 = [...유튜브보류, ...전용원작, ...개별편성];
  const { blockedWhy } = require('../tools/게시장부.js');
  for (const id of [...유튜브보류, 'lab-in-youtube', 'lab-nz-youtube']) {
    assert.equal(real[id].dailyLine, undefined, id);
    assert.ok(real[id].dailyOff && blockedWhy(real[id]), id);
  }
  for (const id of [...전용원작, ...개별편성]) {
    assert.equal(real[id].dailyLine, undefined, id);
    assert.ok(real[id].dailyOff && !blockedWhy(real[id]), id);
  }
  assert.deepEqual(lab.filter(([, a]) => a.platform === 'youtube' && a.dailyLine).map(([id]) => id), ['lab-youtube']);
  for (const id of ['pulse-youtube', 'lab-ca-youtube', 'lab-au-youtube', 'synkbrief-youtube', 'yuhobuilds-youtube']) {
    assert.ok(real[id] && !blockedWhy(real[id]), id);
  }
  const 판본쉼 = lab.filter(([, a]) => String(a.dailyBlocked || '').includes('판본 쉼(tools/판본쉬기.js')).length;
  assert.equal(lab.filter(([, a]) => a.dailyLine).length, 20 - 돌림제외.length - 판본쉼, '매일 판 LAB 계정 수');
  assert.equal(real['lab-vn-instagram'].dailyFrom, '2026-12-06', '베트남 인스타는 12-06 현지 13:00 이야기 칸부터');
  // 12-03 보강 세 계정은 모두 작업실(공식 API) 경로로 건다 — 네팔 · 우즈베키스탄 유튜브는 YouTube 직접, 베트남 인스타는 Meta 직접
  for (const id of ['lab-np-youtube', 'lab-uz-youtube', 'lab-vn-instagram']) {
    assert.equal(real[id].postRoute, 'workspace', `${id}: 작업실 경로`);
    // 12-07 14시 게시 회차: 우즈베키스탄 유튜브 첫 판(미안죄송합니다 12-06)을 로그인 없이 공개 대조해 true로 열었다
    const firstVerified = { 'lab-uz-youtube': true, 'lab-np-youtube': true }; // 12-18 네팔 첫 편도 공개 확인
    assert.equal(real[id].postRouteVerified, firstVerified[id] ?? '첫판', `${id}: 첫 판 확인 상태`);
    assert.ok(real[id].workspaceChannelId, `${id}: 작업실 채널 ID`);
  }
  assert.equal(lab.filter(([, a]) => a.dailyOff).length, 20 + 돌림제외.length + 판본쉼, '매일 판 밖 LAB 계정 수');
  for (const [key, a] of lab) {
    // 중단한 계정은 줄을 지우고 옛 줄을 previousDailyLine에 남기며, 남은 미예약 판이 걸리지 않게 dailyBlocked도 함께 적는다
    if (a.dailyOff) {
      assert.equal(a.dailyLine, undefined, `${key}: 중단한 계정은 줄이 없다`);
      assert.ok(a.previousDailyLine, `${key}: 옛 줄 보존`);
      if (!전용원작.includes(key) && !개별편성.includes(key)) assert.ok(a.dailyBlocked, key);
    } else assert.ok(a.dailyLine, `${key}: 줄`);
    const line = a.dailyLine || a.previousDailyLine;
    assert.ok(T.validZone(a.timeZone) && /\//.test(a.timeZone), `${key}: IANA 시간대 ${a.timeZone}`);
    assert.match(String(a.language), /^[a-z]{2,3}(-[A-Za-z]+)?$/, `${key}: 언어`);
    // 겨누는 나라는 하나 — 나라 코드, 아니면 「전 세계」(audience global · 판본 키). 둘 다이거나 둘 다 없으면 안 된다(유호님 11-10 「국가타겟을 정해서 헷갈리면 절대 안 돼」)
    if (a.audience === 'global') { assert.equal(a.countryCode, undefined, `${key}: 전 세계 계정은 나라 칸을 비운다`); assert.ok(a.rotationVersion, `${key}: 전 세계 계정의 판본 키`); }
    else assert.match(String(a.countryCode), /^[A-Z]{2}$/, `${key}: 나라`);
    assert.ok(a.postRoute, `${key}: 예약 경로`);
    assert.equal(a.dailyTimes.length, a.dailyFormats.length, `${key}: 칸 시각과 형식 수`);
    assert.ok(a.dailyTimes.every(T.isTime), `${key}: 칸 시각 꼴`);
    // 우즈베크 텔레그램은 노래 칸이 닫혀 글이 끊겨 13:00 이야기 칸을 열었다(유호님 11-20 「열어」)
    const 한칸 = a.platform === 'telegram' && key !== 'lab-uz-telegram';
    const 몽골 = a.countryCode === 'MN' && line === 'LAB 몽골' && !한칸;
    if (한칸) assert.deepEqual(a.dailyFormats, ['노래'], `${key}: 텔레그램은 하루 한 편(21:00 노래)`);
    else if (몽골) {
      assert.deepEqual(a.dailyTimes, ['12:00', '20:00']);
      assert.deepEqual(a.dailyFormats, ['이야기', '이야기']);
      // 12-22 유호님 「주 3편으로」: 12-25부터 수 · 일 낮은 손글씨이름, 금 낮은 생일한국이름 참여그래픽
      assert.deepEqual(a.dailyWeekdayFormats, { wed: ['손글씨이름', '이야기'], fri: ['참여그래픽', '이야기'], sun: ['손글씨이름', '이야기'] });
      assert.deepEqual(a.dailyFormatsFrom, { 손글씨이름: '2026-12-08', 참여그래픽: '2026-12-25' });
      assert.deepEqual(a.dailyFormatKinds, { 참여그래픽: ['생일한국이름'] });
      // 12-07까지는 옛 시간표(dailyHistory — 울란바토르 12:00 이야기 · 20:00 노래)라 그날의 두 칸이 그대로 열린다(12-07 GA1 · GB1)
      assert.deepEqual(a.dailyHistory.map((h) => [h.before, h.dailyTimes, h.dailyFormats]), [['2026-12-08', ['12:00', '20:00'], ['이야기', '노래']], ['2026-12-11', ['08:00', '13:00', '20:00'], ['손글씨이름', 'PULSE실사', '이야기']], ['2026-12-13', ['08:00', '13:00', '20:00'], ['참여그래픽', 'PULSE실사', '이야기']], ['2026-12-16', ['08:00', '13:00', '20:00'], ['참여그래픽', '참여그래픽', '이야기']], ['2026-12-25', ['12:00', '20:00'], ['이야기', '이야기']]], `${key}: 옛 시간표 이력`);
      assert.deepEqual(T.slotsOn(a, '2026-12-11').map((s) => s.format), ['참여그래픽', 'PULSE실사', '이야기'], `${key}: 12-11(금) 08:00 참여그래픽 전환`);
      assert.deepEqual(T.slotsOn(a, '2026-12-15').map((s) => s.format), ['참여그래픽', '참여그래픽', '이야기'], `${key}: 12-15(화) 요일별 칸`);
      assert.deepEqual(T.slotsOn(a, '2026-12-16').map((s) => s.format), ['손글씨이름', '이야기'], `${key}: 12-16(수) 손글씨이름 주 1회`);
      assert.deepEqual(T.slotsOn(a, '2026-12-17').map((s) => s.format), ['이야기', '이야기'], key);
      assert.deepEqual(['2026-12-18', '2026-12-20', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-30'].map((d) => T.slotsOn(a, d)[0].format), ['이야기', '이야기', '손글씨이름', '이야기', '참여그래픽', '이야기', '손글씨이름', '손글씨이름'], `${key}: 12-25부터 이름과 생일 편 주 3편, 그 전은 옛 칸`);
      assert.deepEqual(T.slotsOn(a, '2026-12-07').map((s) => `${s.time} ${s.format}`), ['12:00 이야기', '20:00 노래'], `${key}: 12-07은 옛 두 칸`);
      assert.equal(T.slotFor('2026-12-07T13:00:00+09:00', a).time, '12:00', `${key}: 12-07 한국 13시 판은 12:00 칸`);
      assert.deepEqual(T.slotsOn(a, '2026-12-08').map((s) => s.format), ['손글씨이름', 'PULSE실사', '이야기'], `${key}: 12-08부터 세 칸`);
    } else assert.deepEqual(a.dailyFormats, ['이야기', '노래'], `${key}: 13:00 이야기 · 21:00 노래`);
    if (a.dailyFormatsFrom) assert.equal('퀴즈' in a.dailyFormatsFrom, false, `${key}: 닫아 둔 칸 열쇠도 노래다(퀴즈 열쇠가 남으면 21:00 칸이 열린다)`);
    // 현지 시각: 몽골 네 계정은 11-09 결정 시각(한국 13:00 · 21:00) 그대로, 나머지는 현지 13:00 · 21:00
    const korea = a.dailyTimes.map((t) => T.localTime(T.zonedMs('2026-12-16', t, a.timeZone), 'Asia/Seoul'));
    if (a.countryCode === 'MN' && line === 'LAB 몽골') assert.deepEqual(korea, 한칸 ? ['21:00'] : ['13:00', '21:00'], key);
    else assert.deepEqual(a.dailyTimes, 한칸 ? ['21:00'] : ['13:00', '21:00'], `${key}: 현지 13:00 · 21:00`);
    // 시작은 여는 날(그 전엔 「미정」)
    if (line === 'LAB 나라별') assert.ok(a.dailyFrom === '미정' || /^\d{4}-\d{2}-\d{2}$/.test(a.dailyFrom), `${key}: dailyFrom ${a.dailyFrom}`);
  }
  assert.equal(new Set(lab.map(([, a]) => a.language)).size, 21);
  assert.equal(new Set(lab.map(([, a]) => a.countryCode).filter(Boolean)).size, 22);
  assert.deepEqual(lab.filter(([, a]) => a.audience === 'global').map(([key]) => key), [], '11-21부터 전 세계 계정은 없다(@synkkorean은 몽골 MN)');
  // 11-21 유호님 — @synkkorean은 몽골 줄(몽골 다섯 계정과 같은 시각), 영어 원본은 11-26 점검까지 @synklabusa 현지 21:00 한 칸
  assert.deepEqual([real['lab-youtube'].countryCode, real['lab-youtube'].language, real['lab-youtube'].dailyLine], ['MN', 'mn', 'LAB 몽골']);
  assert.deepEqual(lab.filter(([, a]) => a.previousDailyLine === 'LAB 영어').map(([key]) => key), ['lab-us-youtube'], '미국의 옛 영어 줄 보존');
  assert.deepEqual(T.slotsOn(real['lab-us-youtube'], '2026-11-23').map((s) => s.time), ['21:00'], '13:00 돌림 칸은 닫고 21:00 칸만 — 열어 두면 13시 돌림 빈 칸이 LAB 영어 빈 칸으로 보인다');
  assert.equal(real['lab-us-youtube'].rotationSeed, undefined, '영어 편은 돌림 원본이 아니라 씨앗을 켜지 않는다(켜면 판본할일이 이 계정을 뺀다)');
  // 같은 나라 · 같은 플랫폼에 계정이 둘이면 안 된다(나라를 헷갈려 같은 영상이 두 번 나간다)
  const spots = lab.map(([, a]) => `${a.platform}|${a.countryCode || a.audience}`);
  assert.equal(new Set(spots).size, spots.length, '같은 나라 · 같은 플랫폼 계정 겹침');
  // 같은 언어 묶음(같은 플랫폼 · 같은 말 — languageGroup, 없으면 language): 유튜브 영어 둘(필리핀은 판이 필리핀어, 검사만 함께 · 11-21부터 @synkkorean은 몽골어라 빠짐) · 유튜브 스페인어 둘뿐
  const 돌림 = require('../tools/lib/돌림.js');
  const bundles = 돌림.bundlesOf(Object.fromEntries(lab));
  assert.deepEqual(bundles.map((b) => `${b.platform}|${b.group}|${[...b.accounts].sort().join(',')}`), [
    'youtube|en|lab-ph-youtube,lab-us-youtube',
    'youtube|es|lab-mx-youtube,lab-py-youtube',
  ]);
  // 묶음 안에서 판본 키를 둘이 쓰지 않는다(같은 키면 같은 파일이 두 계정에 간다)
  for (const b of bundles) { const keys = b.accounts.map((k) => real[k].rotationVersion || real[k].countryCode); assert.equal(new Set(keys).size, keys.length, `${b.platform} ${b.group}: 판본 키 ${keys.join(' · ')}`); }
});

test('슬롯을 놓쳐 다른 날 손으로 올린 판은 게시결과의 실제 시각 날로 센다(작업실 판은 그대로)', () => {
  const base = 매일판('늦게', [
    ['late-xhs', 한편('LAB', '2026-10-22', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '게시됨', 시각: '2026-10-23T01:14:00+09:00', 방법: '슬롯을 놓쳐 다음 날 손으로' }] }],
    ['ws', 한편('LAB', '2026-10-24', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 시각: '2026-10-25T09:00:00+09:00', 방법: '작업실', 작업: 'job-x' }] }],
  ]);
  const r = 매일큐(base, ['--오늘', '2026-10-21']);
  const row = r.accounts.find((x) => x.account === 'lab-youtube');
  assert.deepEqual(['2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25'].map((d) => row.byDay[d].length), [0, 1, 1, 0]);
});

test('게시물 ID까지 적힌 「게시됨」 작업실 판은 서버가 「확인 필요」로 내려도 게시됨이고, 보류 칸은 「새 편 칸」으로 보인다', () => {
  const base = 매일판('확인됨', [
    ['ws-seen', 한편('LAB', '2026-10-20', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '게시됨', 방법: '작업실', 작업: 'job-u', 게시물ID: 'abc' }] }],
    ['ws-unknown', 한편('LAB', '2026-10-19', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-v' }] }],
    ['held', 한편('LAB', '2026-10-22', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '보류' }] }],
  ]);
  const cache = path.join(base, '서버.json');
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-10-21T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [],
    jobs: [{ id: 'job-u', channelId: 'x', status: 'unknown', scheduledAt: '2026-10-20T12:00:00Z' }, { id: 'job-v', channelId: 'x', status: 'unknown', scheduledAt: '2026-10-19T12:00:00Z' }] }));
  const r = 매일큐(base, ['--오늘', '2026-10-21', '--서버캐시', cache]);
  assert.ok(!r.warnings.some((w) => w.includes('ws-seen')), r.warnings.join('\n'));
  // 게시물 ID가 없는 판은 서버 상태를 그대로 따른다
  assert.ok(r.warnings.some((w) => w.includes('ws-unknown')));
  const t = spawnSync(process.execPath, [tool, '--폴더', base, '--서버캐시', cache, '--오늘', '2026-10-21'],
    { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태') } });
  assert.equal(t.status, 0, t.stderr);
  assert.match(t.stdout, /10-22 보류 — 나가지 않아 새 편 칸/);
});

test('작업실 검토 링크를 승인한 판(게시결과 「예약됨」 + 「승인」)은 서버가 아직 reviewWaiting이어도 예약됨으로 센다', () => {
  const base = 매일판('승인함', [
    ['ok', 한편('LAB', '2026-10-22', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 승인: '유호님 승인 → 링크 승인', 방법: '작업실', 작업: 'job-a' }] }],
    ['wait', 한편('LAB', '2026-10-23', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '승인 대기', 방법: '작업실', 작업: 'job-b' }] }],
  ]);
  const cache = path.join(base, '서버.json');
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-10-21T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [],
    jobs: [{ id: 'job-a', channelId: 'x', status: 'scheduled', reviewWaiting: true, scheduledAt: '2026-10-22T12:00:00Z' }, { id: 'job-b', channelId: 'x', status: 'scheduled', reviewWaiting: true, scheduledAt: '2026-10-23T12:00:00Z' }] }));
  const r = 매일큐(base, ['--오늘', '2026-10-21', '--서버캐시', cache]);
  const row = r.accounts.find((x) => x.account === 'lab-youtube');
  assert.equal(row.byDay['2026-10-22'][0].state, '예약됨');
  assert.equal(row.byDay['2026-10-23'][0].state, '승인 대기');
});

test('⑱ 미학 맹검 — 옛 검사 기록이 「확인할 것」이어도 걸 판이 남은 편은 맹검이 없거나 기각이면 고칠 것(까닭 함께), 기각의 맹검판단은 그대로, 맹검못함 글만이면 고칠 것(11-10 설계 18), 다 건 편은 묻지 않는다', t => {
  미학막음(t);
  const base =fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-맹검-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const 검사 = { 결과: '확인할 것', 파일: [] };
  const 기각 = { 낱장: [{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['[K6] 끝 마침표'] }], 빠짐: [] };
  편('없음', { ...판('LAB', '2026-11-10'), 검사 }, null, base, null);
  편('기각', { ...판('LAB', '2026-11-11'), 검사 }, null, base, 기각);
  편('판단', { ...판('LAB', '2026-11-12'), 검사, 맹검판단: '빈 날 없음 — 같은 편 다른 판이 이미 예약됨' }, null, base, 기각);
  편('못함', { ...판('LAB', '2026-11-13'), 검사, 맹검못함: '아르곤 웹 줄 꺼짐' }, null, base, null);
  편('다건', { ...판('LAB', '2026-11-14'), 검사 }, { 판: [{ 계정: 'lab-youtube', 상태: '예약됨' }] }, base, null);
  const r = 돌리기(base, '--오늘', '2026-11-08', '--일수', '7', '--json');
  assert.equal(r.status, 0, r.stderr);
  const fix = Object.fromEntries(JSON.parse(r.stdout).fix.map((x) => [x.folder, `${x.check}:${x.checkWhy}`]));
  assert.deepEqual(fix, { 없음: '고칠 것:미학 맹검 없음', 기각: '고칠 것:맹검 기각', 못함: '고칠 것:맹검 막힘 · 대체 맹검 없음' });
  const 글 = 돌리기(base, '--오늘', '2026-11-08', '--일수', '7').stdout;
  assert.match(글, /없음 · 검사 고칠 것\(미학 맹검 없음\)/, '편 줄에 까닭이 보여 14시 회차가 옛 기록만 믿고 걸지 않는다');
  assert.match(글, /판단 · 검사 확인할 것/);
  // 11-12 권고(기본): 같은 편들이 ⑱ 때문에 「고칠 것」이 되지 않는다 — 검사 기록(확인할 것) 그대로 걸 편에 든다
  delete process.env.SYNK_미학관문;
  const 권고 = 돌리기(base, '--오늘', '2026-11-08', '--일수', '7', '--json');
  assert.equal(권고.status, 0, 권고.stderr);
  assert.deepEqual(JSON.parse(권고.stdout).fix, []);
});

test('하루 두 칸 계정(LAB 몽골 12:00 · 21:00, 11-09 유호님 「두 편으로」) — 칸마다 따로 세고, 열리기 전 날은 앞 칸이 쉼, 같은 칸 두 편만 경고', () => {
  const base = path.join(매일, '두칸');
  fs.mkdirSync(base, { recursive: true });
  const 두칸 = { dailyTimes: ['12:00', '21:00'], dailyTimesFrom: '2026-11-12' };
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-instagram': { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', ...두칸 },
    'lab-tiktok': { brand: 'LAB', platform: 'tiktok', dailyLine: 'LAB 몽골', ...두칸 } } }));
  const 판 = (slot, 시각, 계정들) => ({ 브랜드: 'LAB', 슬롯: slot, 성격: '상시', 제목: `몽골 ${slot} ${시각}`, 판: 계정들.map((계정) => ({ 계정, 시각: `${slot}T${시각}+09:00` })) });
  const 둘다 = (상태) => 결과([['lab-instagram', 상태], ['lab-tiktok', 상태]]);
  const 계정 = ['lab-instagram', 'lab-tiktok'];
  편('mn-11-밤', 판('2026-11-11', '21:00', 계정), 둘다('예약됨'), base);
  편('mn-12-밤', 판('2026-11-12', '21:00', 계정), 둘다('예약됨'), base);
  편('mn-13-낮', 판('2026-11-13', '12:00', 계정), 둘다('예약됨'), base);
  편('mn-13-밤', 판('2026-11-13', '21:00', 계정), 둘다('예약됨'), base);
  편('mn-14-가', 판('2026-11-14', '21:00', ['lab-instagram']), 결과([['lab-instagram', '예약됨']]), base);
  편('mn-14-나', 판('2026-11-14', '21:00', ['lab-instagram']), 결과([['lab-instagram', '예약됨']]), base);
  const r = 매일큐(base, ['--오늘', '2026-11-11']);
  const mn = r.lines.find((l) => l.line === 'LAB 몽골');
  assert.deepEqual(Object.keys(mn.byDay['2026-11-12'].cells), ['lab-instagram 12시', 'lab-instagram', 'lab-tiktok 12시', 'lab-tiktok']);
  assert.equal(mn.byDay['2026-11-11'].mark, '●', '열리기 전 날은 12시 칸이 쉼이라 밤 칸만 채우면 채움');
  assert.equal(mn.byDay['2026-11-11'].cells['lab-instagram 12시'], '쉼');
  assert.deepEqual([mn.byDay['2026-11-12'].mark, mn.byDay['2026-11-12'].cells['lab-instagram 12시'], mn.byDay['2026-11-12'].cells['lab-instagram']], ['◐', '빔', '채움']);
  assert.equal(mn.byDay['2026-11-13'].mark, '●', '12:00 판과 21:00 판이 제 칸에 든다');
  assert.equal(mn.reserve, 0, "내일(11-12) 12시 칸이 비어 비축 0");
  const noon = r.accounts.find((x) => x.account === 'lab-instagram 12시');
  assert.deepEqual([noon.base, noon.slot], ['lab-instagram', '12:00']);
  assert.ok(noon.off.includes('2026-11-11') && !noon.off.includes('2026-11-12'));
  assert.ok(r.warnings.includes('같은 칸(21:00) 두 편: lab-instagram · 2026-11-14 · mn-14-가, mn-14-나'));
  assert.equal(r.warnings.some((w) => w.includes('2026-11-13')), false, '12:00 · 21:00 두 편은 경고가 아니다');
  const out = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', '2026-11-11'], { encoding: 'utf8' }).stdout;
  assert.match(out, /LAB 몽골 빈 칸: 11-12 lab-instagram 12시 만든 편 없음, lab-tiktok 12시 만든 편 없음 · /);
  assert.match(out, / · 11-15 만든 편 없음\(12:00 · 21:00 칸마다 한 편\)$/m, '통째로 빈 날은 칸마다 한 편이 든다고 적는다');
  const table = spawnSync(process.execPath, [tool, '--폴더', base, '--계정표'], { encoding: 'utf8' }).stdout;
  assert.match(table, /\| lab-instagram \| [^|]*\| LAB 몽골 편 하루 2편\(12:00 · 21:00 · 11-12부터\) \|/);
  // 칸에 형식이 있으면 형식 이름으로 적되 「노래」 칸은 시각으로 적는다 — 「노래 칸마다 한 편」은 제작 회차에 노래를 만들라는 말로 읽힌다(11-11).
  // 계정표는 칸 이름 그대로(12:00 이야기 · 21:00 노래) 보인다
  const ledgerFile = path.join(base, 'sns-계정.json');
  const led = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
  for (const a of Object.values(led.accounts)) a.dailyFormats = ['이야기', '노래'];
  fs.writeFileSync(ledgerFile, JSON.stringify(led));
  const out2 = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', '2026-11-11'], { encoding: 'utf8' }).stdout;
  assert.match(out2, / · 11-15 만든 편 없음\(이야기 · 21:00 칸마다 한 편\)$/m);
  assert.doesNotMatch(out2, /노래 칸마다/);
  assert.match(spawnSync(process.execPath, [tool, '--폴더', base, '--계정표'], { encoding: 'utf8' }).stdout, /LAB 몽골 편 하루 2편\(12:00 이야기 · 21:00 노래 · 11-12부터\)/);
});

test('시간표 전환 이력(dailyHistory · 12-07 GA1 · GB1) — 몽골 B안 전환 앞 12-07 한국 13시 · 21시 예약은 옛 12:00 · 20:00 칸에 따로 들어 「같은 칸 두 편」이 아니고, 12-08부터는 세 칸이다', () => {
  const base = path.join(매일, '시간표이력');
  fs.mkdirSync(base, { recursive: true });
  const 몽골 = (platform) => ({ brand: 'LAB', platform, dailyLine: 'LAB 몽골', timeZone: 'Asia/Ulaanbaatar', rotationSeed: true,
    dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'], dailyTimesFrom: '2026-11-13',
    dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' },
    dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' }] });
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-instagram': 몽골('instagram') } }));
  assert.deepEqual(require('../tools/lib/계정시간.js').checkAccount('lab-instagram', 몽골('instagram')), []);
  const 판 = (slot, 시각) => ({ 브랜드: 'LAB', 슬롯: slot, 성격: '상시', 제목: `몽골 ${slot} ${시각}`, 판: [{ 계정: 'lab-instagram', 시각: `${slot}T${시각}+09:00` }] });
  const 걸림 = 결과([['lab-instagram', '예약됨']]);
  편('mn-07-낮', 판('2026-12-07', '13:00'), 걸림, base);
  편('mn-07-밤', 판('2026-12-07', '21:00'), 걸림, base);
  편('mn-08-아침', 판('2026-12-08', '09:00'), 걸림, base);
  편('mn-08-낮', 판('2026-12-08', '14:00'), 걸림, base);
  편('mn-08-밤', 판('2026-12-08', '21:00'), 걸림, base);
  const r = 매일큐(base, ['--오늘', '2026-12-06']);
  assert.deepEqual(r.warnings.filter((w) => /두 편/.test(w)), [], '12-07 두 편은 서로 다른 칸이다');
  const mn = r.lines.find((l) => l.line === 'LAB 몽골');
  assert.deepEqual(Object.keys(mn.byDay['2026-12-07'].cells), ['lab-instagram 손글씨이름', 'lab-instagram 이야기', 'lab-instagram 오팔린실사', 'lab-instagram']);
  assert.deepEqual(mn.byDay['2026-12-07'].cells, { 'lab-instagram 손글씨이름': '쉼', 'lab-instagram 이야기': '채움', 'lab-instagram 오팔린실사': '쉼', 'lab-instagram': '채움' });
  assert.deepEqual(mn.byDay['2026-12-08'].cells, { 'lab-instagram 손글씨이름': '채움', 'lab-instagram 이야기': '쉼', 'lab-instagram 오팔린실사': '채움', 'lab-instagram': '채움' });
  assert.equal(mn.byDay['2026-12-07'].mark, '●');
  assert.equal(mn.byDay['2026-12-08'].mark, '●');
  assert.equal(mn.times['lab-instagram 이야기'], '12:00', '옛 칸은 시각으로 적는다');
  const 옛칸 = r.accounts.find((x) => x.account === 'lab-instagram 이야기');
  assert.deepEqual([옛칸.base, 옛칸.slot, 옛칸.byDay['2026-12-07'].map((p) => p.folder)], ['lab-instagram', '12:00', ['mn-07-낮']]);
  assert.ok(['2026-12-08', '2026-12-09', '2026-12-10'].every((d) => 옛칸.closed.includes(d)), '전환일부터 옛 칸은 쉼');
  assert.deepEqual(r.accounts.find((x) => x.account === 'lab-instagram').byDay['2026-12-07'].map((p) => p.folder), ['mn-07-밤']);
  // 범위에 전환 앞 날이 없으면 옛 칸 줄은 없다
  const 뒤 = 매일큐(base, ['--오늘', '2026-12-08']).lines.find((l) => l.line === 'LAB 몽골');
  assert.deepEqual(Object.keys(뒤.byDay['2026-12-09'].cells), ['lab-instagram 손글씨이름', 'lab-instagram 오팔린실사', 'lab-instagram']);
});

test('12-07 교차 검수 GC7 · GC8 — 빈 칸 글은 날마다 그날 시간표로 칸 이름을 짓고, 지금 맨 끝 칸과 시각이 같은 옛 앞 칸도 옛 날에는 따로 센다', () => {
  // GC7 — 몽골 네 계정: 12-07은 옛 12:00 이야기 · 20:00 노래(노래 칸은 시각으로), 12-08부터 손글씨이름 · 오팔린실사 · 이야기
  const base = path.join(매일, '시간표이력-빈칸');
  fs.mkdirSync(base, { recursive: true });
  const 몽골 = { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', timeZone: 'Asia/Ulaanbaatar', rotationSeed: true,
    dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'], dailyTimesFrom: '2026-11-13',
    dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' },
    dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' }] };
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-instagram': 몽골 } }));
  const out = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', '2026-12-06'], { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태') } }).stdout;
  assert.match(out, /LAB 몽골 빈 칸: 12-07 만든 편 없음\(이야기 · 20:00 칸마다 한 편\) · 12-08 만든 편 없음\(손글씨이름 · 오팔린실사 · 이야기 칸마다 한 편\)/);
  const mn = 매일큐(base, ['--오늘', '2026-12-06']).lines.find((l) => l.line === 'LAB 몽골');
  assert.deepEqual(mn.timesByDay['2026-12-07'], { 'lab-instagram 이야기': '이야기', 'lab-instagram': '20:00' });
  assert.deepEqual(mn.timesByDay['2026-12-08'], { 'lab-instagram 손글씨이름': '손글씨이름', 'lab-instagram 오팔린실사': '오팔린실사', 'lab-instagram': '이야기' });

  // GC8 — 옛 13:00 이야기 · 21:00 노래가 12-08부터 09:00 손글씨이름 · 13:00 이야기로 바뀐 계정: 옛 앞 칸(13:00)이 새 맨 끝 칸 시각과 같아도
  // 12-07에는 13:00 칸 줄이 따로 있어 13시 · 21시 예약이 한 칸 두 편으로 합쳐지지 않고, 12-08부터 13:00 판은 원래 줄 몫이다
  const base2 = path.join(매일, '시간표이력-끝칸');
  fs.mkdirSync(base2, { recursive: true });
  const 계정 = { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', timeZone: 'Asia/Seoul', rotationSeed: true,
    dailyTimes: ['09:00', '13:00'], dailyFormats: ['손글씨이름', '이야기'], dailyFormatsFrom: { 손글씨이름: '2026-12-08' },
    dailyHistory: [{ before: '2026-12-08', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'] }] };
  fs.writeFileSync(path.join(base2, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-x': 계정 } }));
  const 판 = (slot, 시각) => ({ 브랜드: 'LAB', 슬롯: slot, 성격: '상시', 제목: `끝칸 ${slot} ${시각}`, 판: [{ 계정: 'lab-x', 시각: `${slot}T${시각}+09:00` }] });
  const 걸림 = 결과([['lab-x', '예약됨']]);
  편('x-07-낮', 판('2026-12-07', '13:00'), 걸림, base2);
  편('x-07-밤', 판('2026-12-07', '21:00'), 걸림, base2);
  편('x-08-아침', 판('2026-12-08', '09:00'), 걸림, base2);
  편('x-08-낮', 판('2026-12-08', '13:00'), 걸림, base2);
  const r = 매일큐(base2, ['--오늘', '2026-12-06']);
  assert.deepEqual(r.warnings.filter((w) => /두 편/.test(w)), [], '12-07 13시 · 21시는 서로 다른 칸');
  const 옛칸 = r.accounts.find((x) => x.account === 'lab-x 이야기');
  assert.ok(옛칸, '옛 13:00 이야기 칸 줄이 있다');
  assert.deepEqual([옛칸.slot, 옛칸.past, 옛칸.byDay['2026-12-07'].map((p) => p.folder)], ['13:00', true, ['x-07-낮']]);
  assert.ok(옛칸.closed.includes('2026-12-08'), '12-08부터 13:00은 원래 줄 몫');
  const 원래 = r.accounts.find((x) => x.account === 'lab-x');
  assert.deepEqual([원래.byDay['2026-12-07'], 원래.byDay['2026-12-08']].map((l) => l.map((p) => p.folder)), [['x-07-밤'], ['x-08-낮']]);
  const line = r.lines.find((l) => l.line === 'LAB 몽골');
  assert.deepEqual(line.byDay['2026-12-07'].cells, { 'lab-x 손글씨이름': '쉼', 'lab-x 이야기': '채움', 'lab-x': '채움' });
  assert.deepEqual(line.byDay['2026-12-08'].cells, { 'lab-x 손글씨이름': '채움', 'lab-x 이야기': '쉼', 'lab-x': '채움' });
  assert.deepEqual(line.timesByDay['2026-12-07'], { 'lab-x 이야기': '이야기', 'lab-x': '21:00' });
  assert.deepEqual(line.timesByDay['2026-12-08'], { 'lab-x 손글씨이름': '손글씨이름', 'lab-x': '이야기' });
});

test('같은 칸의 취소와 삭제 기록은 중복에서 빼고 실제 예약 두 편만 경고한다', () => {
  const account = 'lab-youtube';
  const entry = (name, day, state) => [name, 한편('LAB', day, [account]), 결과([[account, state]])];
  const base = 매일판('취소중복', [
    ...['보류', '취소됨', '취소', '지움', '삭제됨'].map((state) => entry('old-' + state, '2026-10-22', state)),
    entry('new', '2026-10-22', '예약됨'),
    entry('old', '2026-10-23', '취소됨'),
    entry('live-a', '2026-10-23', '예약됨'),
    entry('live-b', '2026-10-23', '예약됨'),
    entry('draft', '2026-10-24', '취소됨'),
  ]);
  const r = 매일큐(base, ['--오늘', '2026-10-21']);
  assert.deepEqual(r.warnings.filter((w) => w.includes('두 편:')), ['같은 날 두 편: lab-youtube · 2026-10-23 · live-a, live-b']);
  const line = r.lines.find((l) => l.line === 'LAB 영어');
  assert.equal(line.byDay['2026-10-24'].cells[account], '보류');
});

test('작업실 서버가 cancelled 또는 canceled로 본 작업은 보류 칸으로 남고 실패 셈과 같은 칸 두 편 경고에서 빠진다', () => {
  const account = 'lab-youtube';
  const ws = (상태, 작업) => ({ 판: [{ 계정: account, 상태, 방법: '작업실', 작업 }] });
  const base = 매일판('서버취소', [
    // 게시결과는 아직 예약됨인데 서버에서 거둔 작업(cancelled), 게시결과도 취소됨인 작업(canceled — 미국식 철자)
    ['old-cancelled', 한편('LAB', '2026-10-22', [account]), ws('예약됨', 'job-c1')],
    ['old-canceled', 한편('LAB', '2026-10-23', [account]), ws('취소됨', 'job-c2')],
    // 같은 칸에 새로 건 편
    ['new-22', 한편('LAB', '2026-10-22', [account]), ws('예약됨', 'job-n1')],
    ['new-23', 한편('LAB', '2026-10-23', [account]), ws('예약됨', 'job-n2')],
  ]);
  const cache = path.join(base, '서버.json');
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-10-21T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [], jobs: [
    { id: 'job-c1', channelId: 'x', status: 'cancelled', scheduledAt: '2026-10-22T12:00:00Z' },
    { id: 'job-c2', channelId: 'x', status: 'canceled', scheduledAt: '2026-10-23T12:00:00Z' },
    { id: 'job-n1', channelId: 'x', status: 'scheduled', scheduledAt: '2026-10-22T12:00:00Z' },
    { id: 'job-n2', channelId: 'x', status: 'scheduled', scheduledAt: '2026-10-23T12:00:00Z' },
  ] }));
  const r = 매일큐(base, ['--오늘', '2026-10-21', '--서버캐시', cache]);
  const pieces = Object.values(r.brands.LAB.byDay).flat();
  for (const folder of ['old-cancelled', 'old-canceled']) {
    const x = pieces.find((p) => p.folder === folder);
    assert.ok(x, folder);
    assert.equal(x.plates[0].state, '보류', folder);
    assert.equal(x.state, '보류', folder);
    assert.equal(x.failed, 0, `${folder}는 실패로 세지 않는다`);
  }
  assert.deepEqual(r.warnings.filter((w) => w.includes('두 편:')), [], r.warnings.join('\n'));
  const row = r.accounts.find((x) => x.account === account);
  for (const day of ['2026-10-22', '2026-10-23']) {
    assert.deepEqual(row.byDay[day].map((p) => p.state).sort(), ['보류', '예약됨']);
  }
  // 새 편이 칸을 채운다
  const line = r.lines.find((l) => l.line === 'LAB 영어');
  assert.deepEqual(['2026-10-22', '2026-10-23'].map((d) => line.byDay[d].cells[account]), ['채움', '채움']);
});

test('몽골 네 채널의 취소됨과 지움은 서버 캐시 유무에 관계없이 모두 보류 칸으로 남고 옛 영상을 재검사하지 않는다', () => {
  const base = 매일판('몽골거둠', []);
  const day = '2026-12-15';
  const channels = ['instagram', 'youtube', 'tiktok', 'facebook'].map((platform) => ({ id: 'lab-' + platform, platform }));
  const keys = channels.map((c) => c.id);
  const accounts = Object.fromEntries(channels.map(({ id, platform }) => [id, { brand: 'LAB', platform, dailyLine: 'LAB 몽골', timeZone: 'Asia/Ulaanbaatar' }]));
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts }));
  const prep = { ...한편('LAB', day, keys), 상태: '보류', 검사: { 결과: '통과', 파일: [{ 경로: '거둔편/없는영상.mp4' }] } };
  const rows = keys.map((계정, i) => ({ 계정, 상태: i < 2 ? '취소됨' : '지움', 방법: '작업실', 작업: 'job-' + i }));
  편('거둔편', prep, { 판: rows }, base, null);
  fs.writeFileSync(path.join(base, '거둔편', '게시', '작업실_자동등록중지.json'), '{"중지":true}');
  const cache = path.join(base, '서버.json');
  const jobs = rows.map((row, i) => ({ id: row.작업, channelId: row.계정, status: i % 2 ? 'canceled' : 'cancelled', scheduledAt: prep.판[i].시각 }));
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-12-15T02:00:00Z', channels, posts: [], jobs }));
  for (const args of [[], ['--서버캐시', cache]]) {
    const r = 매일큐(base, ['--오늘', day, ...args], { SYNK_미학관문: '막음' });
    assert.equal(Boolean(r.server), args.length > 0);
    const [item] = r.brands.LAB.byDay[day];
    assert.deepEqual(item.plates.map((p) => p.state), keys.map(() => '보류'));
    assert.equal(item.state, '보류');
    assert.equal(item.check, '통과');
    assert.deepEqual(r.fix, []);
    assert.deepEqual(r.warnings, []);
    assert.equal(r.lines[0].byDay[day].mark, '×');
    assert.deepEqual(r.todayGaps.map((g) => g.why), keys.map(() => '보류 — 나가지 않아 새 편 칸'));
  }
});

test('편 보류는 진행 중인 판을 살리고 자동등록 중지는 미예약 판만 보류한다. 중지 파일은 명시적인 false만 해제한다', () => {
  const base = 매일판('편보류', []);
  const day = '2026-10-22';
  const prep = 한편('LAB', day, ['lab-instagram', 'lab-tiktok']);
  const held = { ...prep, 상태: ' 보류 ' };
  편('준비만', held, null, base, null);
  for (const [name, raw] of [['중지', '{"중지":true}'], ['해제', '{"중지":false}'], ['깨짐', '{'], ['빈객체', '{}']]) {
    편(name, prep, null, base, null);
    fs.writeFileSync(path.join(base, name, '게시', '작업실_자동등록중지.json'), raw);
  }
  const chrome = { 계정: 'lab-instagram', 방법: '크롬', 상태: '예약됨' };
  const failed = { 계정: 'lab-tiktok', 방법: '크롬', 상태: '실패' };
  편('일부예약', held, { 판: [chrome, failed] }, base);
  편('일부미예약', held, { 판: [chrome] }, base);
  편('보류중실패만', held, { 판: [{ ...chrome, 상태: '실패' }, failed] }, base);
  편('중지중실패', prep, { 판: [chrome, failed] }, base);
  fs.writeFileSync(path.join(base, '중지중실패', '게시', '작업실_자동등록중지.json'), '{"중지":true}');
  const r = 매일큐(base, ['--오늘', day], { SYNK_미학관문: '막음' });
  const items = Object.fromEntries(r.brands.LAB.byDay[day].map((x) => [x.folder, x]));
  for (const name of ['준비만', '중지', '깨짐', '빈객체']) {
    assert.equal(items[name].state, '보류', name);
    assert.equal(items[name].check, '검사 전', name);
  }
  assert.equal(items.해제.state, '승인 대기');
  // r4 A2 · GA6: 편 보류도 자동등록 중지와 같이 혼합 실패는 숨기지 않고, 미시도 빈 판과 활성 판 없는 실패만 보류로 내린다.
  assert.deepEqual(items.일부예약.plates.map((p) => p.state), ['예약됨', '실패']);
  assert.deepEqual(items.일부미예약.plates.map((p) => p.state), ['예약됨', '보류']);
  assert.equal(items.일부미예약.state, '일부');
  assert.deepEqual(items.보류중실패만.plates.map((p) => p.state), ['보류', '보류']);
  assert.equal(items.보류중실패만.state, '보류');
  assert.deepEqual(items.중지중실패.plates.map((p) => p.state), ['예약됨', '실패']);
  // 보류 · 중지 편은 실패가 보여도 자동으로 다시 걸 「고칠 것」에는 오르지 않는다.
  assert.deepEqual(r.fix.map((x) => x.folder), ['해제']);
});

test('취소 전 캐시는 무시하고 취소 시각부터 살아 있는 작업은 직접 적은 줄과 앞선 작업실 줄 모두 경고한다', () => {
  const 계정 = 'lab-youtube';
  const 취소시각 = '2026-10-21T02:00:00Z';
  const job = (작업, 상태) => ({ 계정, 방법: '작업실', 작업, 상태 });
  const base = 매일판('취소시각', [
    ['직접', 한편('LAB', '2026-10-22', [계정]), { 판: [{ ...job('a', '취소됨'), 취소시각 }] }],
    ['덧붙임', 한편('LAB', '2026-10-23', [계정]), { 판: [job('b', '예약됨'), { 계정, 상태: '지움', 취소시각 }] }],
    ['시각없음', 한편('LAB', '2026-10-20', [계정]), { 판: [job('c', '보류')] }],
  ]);
  const cache = path.join(base, '서버.json');
  const jobs = ['a', 'b', 'c'].map((id) => ({ id, channelId: 'x', status: 'scheduled', scheduledAt: '2026-10-22T12:00:00Z' }));
  Object.assign(jobs[2], { status: 'published', publishedAt: '2026-10-20T12:00:00Z', publicationUrl: 'https://example.org/c' });
  for (const [checkedAt, alive] of [[null, false], ['2026-10-21T01:59:59Z', false], [취소시각, true], ['2026-10-21T02:01:00Z', true]]) {
    fs.writeFileSync(cache, JSON.stringify({ checkedAt, channels: [{ id: 'x', platform: 'youtube' }], posts: [], jobs }));
    const r = 매일큐(base, ['--오늘', '2026-10-20', '--지금', '2026-10-21T12:00:00+09:00', '--서버캐시', cache]);
    const byDay = r.brands.LAB.byDay;
    for (const [day, label] of [['2026-10-22', '취소됨'], ['2026-10-23', '지움']]) {
      const [item] = byDay[day];
      assert.equal(item.plates[0].state, alive ? '예약됨' : '보류');
      assert.equal(item.warnings.some((w) => w.startsWith(`거둔 판(${label})인데 작업실 서버에는 예약됨`)), alive);
    }
    const [published] = byDay['2026-10-20'];
    assert.equal(published.plates[0].state, '게시됨');
    assert.equal(published.plates[0].url, jobs[2].publicationUrl);
    assert.ok(published.warnings.some((w) => w.startsWith('거둔 판(보류)인데 작업실 서버에는 게시됨')));
    assert.ok(published.warnings.some((w) => w.startsWith('서버는 게시됨인데 게시결과에 주소가 없음')));
  }
});

test('r2 CA3: 거둔 대표 줄의 작업이 취소됐거나 서버에 없어도 앞선 작업실 줄의 살아 있는 작업은 경고한다', () => {
  const 계정 = 'lab-youtube';
  const base = 매일판('앞선작업', [
    ['취소된대표', 한편('LAB', '2026-10-22', [계정]), { 판: [
      { 계정, 방법: '작업실', 작업: 'old-a', 상태: '예약됨' }, { 계정, 방법: '작업실', 작업: 'new-a', 상태: '지움' },
    ] }],
    ['없는대표', 한편('LAB', '2026-10-23', [계정]), { 판: [
      { 계정, 방법: '작업실', 작업: 'old-b', 상태: '예약됨' }, { 계정, 방법: '작업실', 작업: 'new-b', 상태: '지움' },
    ] }],
    ['모두취소', 한편('LAB', '2026-10-24', [계정]), { 판: [
      { 계정, 방법: '작업실', 작업: 'old-c', 상태: '예약됨' }, { 계정, 방법: '작업실', 작업: 'new-c', 상태: '지움' },
    ] }],
  ]);
  const cache = path.join(base, '서버.json');
  const at = '2026-10-24T12:00:00Z';
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-10-21T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [], jobs: [
    { id: 'old-a', channelId: 'x', status: 'scheduled', scheduledAt: at }, { id: 'new-a', channelId: 'x', status: 'cancelled', scheduledAt: at },
    { id: 'old-b', channelId: 'x', status: 'scheduled', reviewWaiting: true, scheduledAt: at },
    { id: 'old-c', channelId: 'x', status: 'canceled', scheduledAt: at }, { id: 'new-c', channelId: 'x', status: 'cancelled', scheduledAt: at },
  ] }));
  const r = 매일큐(base, ['--오늘', '2026-10-22', '--지금', '2026-10-21T12:00:00+09:00', '--서버캐시', cache]);
  const byDay = r.brands.LAB.byDay;
  const [a] = byDay['2026-10-22'], [b] = byDay['2026-10-23'], [c] = byDay['2026-10-24'];
  assert.equal(a.plates[0].state, '예약됨');
  assert.ok(a.warnings.some((w) => w.startsWith('거둔 판(지움)인데 작업실 서버에는 예약됨') && w.includes('old-a')), a.warnings.join('\n'));
  assert.equal(b.plates[0].state, '승인 대기');
  assert.ok(b.warnings.some((w) => w.startsWith('거둔 판(지움)인데 작업실 서버에는 승인 대기') && w.includes('old-b')), b.warnings.join('\n'));
  assert.equal(c.plates[0].state, '보류');
  assert.ok(!c.warnings.some((w) => w.startsWith('거둔 판')), c.warnings.join('\n'));
});

test('r2 CA8: 자동등록을 멈춘 편에 걸린 줄 없이 실패만 남으면 승인 대기가 아니라 보류(×) 빈 칸이다', () => {
  const base = 매일판('중지실패만', []);
  const day = '2026-10-22';
  const prep = 한편('LAB', day, ['lab-instagram', 'lab-tiktok']);
  const failed = [{ 계정: 'lab-instagram', 방법: '작업실', 상태: '실패' }, { 계정: 'lab-tiktok', 방법: '크롬', 상태: '실패' }];
  편('실패만중지', prep, { 판: failed }, base);
  fs.writeFileSync(path.join(base, '실패만중지', '게시', '작업실_자동등록중지.json'), '{"중지":true}');
  편('실패만', prep, { 판: failed }, base);
  const r = 매일큐(base, ['--오늘', day], { SYNK_미학관문: '막음' });
  const items = Object.fromEntries(r.brands.LAB.byDay[day].map((x) => [x.folder, x]));
  assert.deepEqual(items.실패만중지.plates.map((p) => p.state), ['보류', '보류']);
  assert.equal(items.실패만중지.state, '보류');
  assert.notEqual(items.실패만중지.state, '승인 대기');
  assert.ok(!r.fix.some((x) => x.folder === '실패만중지'));
  // 중지 파일이 없으면 실패는 실패로 남는다.
  assert.deepEqual(items.실패만.plates.map((p) => p.state), ['실패', '실패']);
});

// r3 시험 공용: 작업실 줄과 서버 작업
const 작업실줄 = (계정, 작업, 상태, 더 = {}) => ({ 계정, 방법: '작업실', 작업, 상태, ...더 });
const 서버캐시쓰기 = (file, checkedAt, jobs) => fs.writeFileSync(file, JSON.stringify({ checkedAt, channels: [{ id: 'x', platform: 'youtube' }], posts: [],
  jobs: Object.entries(jobs).map(([id, j]) => ({ id, channelId: 'x', scheduledAt: '2026-10-24T12:00:00Z', ...(typeof j === 'string' ? { status: j } : j) })) }));

test('r3 GA1 · GA3 · GA5 · CA1 · CA8: 앞선 작업실 작업은 대표 줄이 서버 취소여도 되살리고 그 주소를 쓰며, 줄마다 제 취소 시각으로 낡은 캐시를 가린다', () => {
  const 계정 = 'lab-youtube';
  const 줄 = (작업, 상태, 더) => 작업실줄(계정, 작업, 상태, 더);
  const base = 매일판('r3앞선', [
    ['서버취소대표', 한편('LAB', '2026-10-22', [계정]), { 판: [줄('a1', '예약됨'), 줄('a2', '예약됨', { 주소: 'https://example.org/old-b' })] }],
    ['낡은앞줄', 한편('LAB', '2026-10-23', [계정]), { 판: [줄('b1', '취소됨', { 취소시각: '2026-10-21T03:00:00Z' }), 줄('b2', '취소됨')] }],
    ['게시된앞줄', 한편('LAB', '2026-10-24', [계정]), { 판: [줄('c1', '예약됨'), 줄('c2', '예약됨')] }],
    ['확인필요', 한편('LAB', '2026-10-25', [계정]), { 판: [줄('d1', '취소됨')] }],
    ['지운글', 한편('LAB', '2026-10-26', [계정]), { 판: [줄('e1', '게시됨'), 줄('e1', '지움')] }],
  ]);
  const cache = path.join(base, '서버.json');
  서버캐시쓰기(cache, '2026-10-21T02:00:00Z', { a1: 'scheduled', a2: { status: 'cancelled', publicationUrl: 'https://example.org/b' }, b1: 'scheduled', b2: 'cancelled',
    c1: { status: 'published', publishedAt: '2026-10-21T01:00:00Z', publicationUrl: 'https://example.org/c1' }, c2: { status: 'cancelled', publicationUrl: 'https://example.org/c2' },
    d1: 'unknown', e1: { status: 'published', publishedAt: '2026-10-21T01:00:00Z' } });
  const r = 매일큐(base, ['--오늘', '2026-10-22', '--일수', '6', '--지금', '2026-10-21T12:00:00+09:00', '--서버캐시', cache]);
  const 편들 = Object.fromEntries(Object.values(r.brands.LAB.byDay).flat().map((x) => [x.folder, x]));
  const 거둔경고 = (name) => 편들[name].warnings.filter((w) => w.startsWith('거둔 판'));
  assert.equal(편들.서버취소대표.plates[0].state, '예약됨');
  assert.ok(거둔경고('서버취소대표').some((w) => w.includes('a1')), 편들.서버취소대표.warnings.join('\n'));
  assert.equal(편들.서버취소대표.plates[0].url, null, '취소된 대표 줄의 로컬·서버 주소는 모두 남지 않는다');
  assert.equal(편들.낡은앞줄.plates[0].state, '보류');
  assert.deepEqual(거둔경고('낡은앞줄'), []);
  assert.deepEqual([편들.게시된앞줄.plates[0].state, 편들.게시된앞줄.plates[0].url], ['게시됨', 'https://example.org/c1']);
  assert.equal(편들.확인필요.plates[0].state, '확인 필요');
  assert.equal(거둔경고('확인필요').length, 1);
  assert.equal(편들.지운글.plates[0].state, '보류');
  assert.deepEqual(거둔경고('지운글'), []);
});

test('r3 GA2 · CA3: 자동등록을 멈춘 편의 실패 판은 서버와 대조한 뒤 활성 판이 남았을 때만 실패로 남는다', () => {
  const day = '2026-10-22';
  const prep = 한편('LAB', day, ['lab-instagram', 'lab-tiktok']);
  const 실패 = { 계정: 'lab-tiktok', 방법: '크롬', 상태: '실패' };
  const base = 매일판('r3중지', [
    ['서버복원', prep, { 판: [작업실줄('lab-instagram', 'a', '보류'), 실패] }],
    ['서버취소', prep, { 판: [작업실줄('lab-instagram', 'b', '예약됨'), 실패] }],
    ['실패속예약', prep, { 판: [작업실줄('lab-instagram', 'c1', '실패'), { 계정: 'lab-instagram', 방법: '크롬', 상태: '실패' }, 실패] }],
  ]);
  for (const name of ['서버복원', '서버취소', '실패속예약']) fs.writeFileSync(path.join(base, name, '게시', '작업실_자동등록중지.json'), '{"중지":true}');
  const cache = path.join(base, '서버.json');
  서버캐시쓰기(cache, '2026-10-23T02:00:00Z', { a: 'scheduled', b: 'cancelled', c1: 'scheduled' });
  const r = 매일큐(base, ['--오늘', day, '--지금', '2026-10-23T12:00:00+09:00', '--서버캐시', cache]);
  const items = Object.fromEntries(r.brands.LAB.byDay[day].map((x) => [x.folder, x]));
  const states = (name) => items[name].plates.map((p) => p.state);
  const 지남 = (name) => items[name].warnings.filter((w) => w.startsWith('슬롯이 지났는데 예약도 게시도 안 됨')).length;
  assert.deepEqual(states('서버복원'), ['예약됨', '실패']);
  assert.equal(지남('서버복원'), 1, '혼합 실패는 지난 슬롯으로 알린다');
  assert.deepEqual(states('서버취소'), ['보류', '보류']);
  assert.equal(items.서버취소.state, '보류');
  assert.equal(지남('서버취소'), 0);
  assert.deepEqual(states('실패속예약'), ['예약됨', '실패'], '실패 줄 앞의 작업이 서버에 살아 있으면 숨기지 않는다');
});

test('r4 A1 · A3 · GA1 · GA2 · GA3 · GA7 · GA8: 같은 작업의 후속 줄은 합쳐 읽고 다른 작업의 지움 · 취소 시각은 옮기지 않으며, 되살린 판은 그 줄의 주소 · 방법으로 센다', () => {
  const 계정 = 'lab-youtube';
  const 줄 = (작업, 상태, 더) => 작업실줄(계정, 작업, 상태, 더);
  const 취소시각 = '2026-10-21T03:00:00Z';
  const base = 매일판('r4합침', [
    // A1: 앞 작업 e1의 마지막 줄이 지움이면 서버 게시됨을 되살리지 않는다
    ['지운뒤취소', 한편('LAB', '2026-10-22', [계정]), { 판: [줄('e1', '게시됨'), 줄('e1', '지움'), 줄('e2', '취소됨')] }],
    // A3 · GA7: a1의 후속 취소 시각(03:00)이 02:00 캐시를 가린다
    ['후속취소', 한편('LAB', '2026-10-23', [계정]), { 판: [줄('a1', '예약됨'), 줄('a1', '취소됨', { 취소시각 }), 줄('a2', '예약됨')] }],
    // A3: 다른 작업 b2의 취소 시각은 앞선 b1에 옮기지 않는다
    ['남의취소시각', 한편('LAB', '2026-10-24', [계정]), { 판: [줄('b1', '예약됨'), 줄('b2', '지움', { 취소시각 })] }],
    // GA1 · GA8: a2의 지움이 a1의 서버 게시됨을 가리지 않고, 주소 없는 게시됨은 한 번 알린다
    ['남의지움', 한편('LAB', '2026-10-25', [계정]), { 판: [줄('g1', '취소됨'), 줄('g2', '지움')] }],
    // GA2: 먼저 만난 확인 필요(x1)보다 뒤의 확정 예약(x2)을 채택한다
    ['확인뒤확정', 한편('LAB', '2026-10-26', [계정]), { 판: [줄('x1', '취소됨'), 줄('x2', '취소됨'), 줄('x3', '지움')] }],
    // GA3: 대표 크롬 실패 줄의 시각 · 방법이 되살린 작업실 판에 섞이지 않는다
    ['크롬실패대표', 한편('LAB', '2026-10-27', [계정]), { 판: [줄('k1', '실패'), { 계정, 방법: '크롬', 상태: '실패', 시각: '2026-10-21T05:00:00Z', 주소: 'https://example.org/chrome-old' }] }],
  ]);
  fs.writeFileSync(path.join(base, '크롬실패대표', '게시', '작업실_자동등록중지.json'), '{"중지":true}');
  const cache = path.join(base, '서버.json');
  const 게시 = (url) => ({ status: 'published', publishedAt: '2026-10-21T00:00:00Z', ...(url ? { publicationUrl: url } : {}) });
  서버캐시쓰기(cache, '2026-10-21T02:00:00Z', {
    e1: 게시(), e2: 'cancelled',
    a1: 'scheduled', a2: 'cancelled',
    b1: 'scheduled', b2: 'cancelled',
    g1: 게시('https://example.org/g1'), g2: 게시('https://example.org/g2'),
    x1: 'unknown', x2: 'scheduled', x3: 'cancelled',
    k1: 게시('https://example.org/k1'),
  });
  const r = 매일큐(base, ['--오늘', '2026-10-22', '--일수', '6', '--지금', '2026-10-21T12:00:00+09:00', '--서버캐시', cache]);
  const 편들 = Object.fromEntries(Object.values(r.brands.LAB.byDay).flat().map((x) => [x.folder, x]));
  const 거둔경고 = (name) => 편들[name].warnings.filter((w) => w.startsWith('거둔 판'));
  const 주소경고 = (name) => 편들[name].warnings.filter((w) => w.startsWith('서버는 게시됨인데 게시결과에 주소가 없음'));
  const 판 = (name) => 편들[name].plates[0];

  assert.equal(판('지운뒤취소').state, '보류');
  assert.deepEqual(거둔경고('지운뒤취소'), []);

  assert.equal(판('후속취소').state, '보류');
  assert.deepEqual(거둔경고('후속취소'), []);

  assert.equal(판('남의취소시각').state, '예약됨');
  assert.ok(거둔경고('남의취소시각').some((w) => w.includes('b1')), 편들.남의취소시각.warnings.join('\n'));

  assert.deepEqual([판('남의지움').state, 판('남의지움').url], ['게시됨', 'https://example.org/g1']);
  assert.ok(거둔경고('남의지움').some((w) => w.includes('g1')), 편들.남의지움.warnings.join('\n'));
  assert.equal(주소경고('남의지움').length, 1);

  assert.equal(판('확인뒤확정').state, '예약됨');
  assert.equal(거둔경고('확인뒤확정').length, 2, '살아 있는 선행 작업은 모두 알린다');

  assert.deepEqual([판('크롬실패대표').state, 판('크롬실패대표').method, 판('크롬실패대표').url], ['게시됨', '작업실', 'https://example.org/k1']);
  assert.equal(판('크롬실패대표').time, '2026-10-27T21:00+09:00', '대표 크롬 실패 줄의 옛 시각을 쓰지 않는다');
  assert.equal(주소경고('크롬실패대표').length, 1);
});

test('r5 GA1 · GA2 · GA3 · GA6 · GA7 · GA9: 번호 없는 후속 취소가 지움을 약하게 만들지 않고, 같은 작업 줄 사이에 끼어든 취소 시각을 세며, 앞선 줄의 주소를 지킨다', () => {
  const 계정 = 'lab-youtube';
  const 줄 = (작업, 상태, 더) => 작업실줄(계정, 작업, 상태, 더);
  const base = 매일판('r5합침', [
    // GA1 · GA6: e1 게시됨 → e1 지움 → e2 예약됨 → 번호 없는 취소됨 — 지운 e1을 게시됨으로 되살리지 않는다
    ['지움뒤번호없는취소', 한편('LAB', '2026-10-22', [계정]), { 판: [줄('e1', '게시됨'), 줄('e1', '지움'), 줄('e2', '예약됨'), { 계정, 상태: '취소됨' }] }],
    // GA2 · GA7: a1 예약됨 → 번호 없는 취소됨(03:00) → a1 취소됨(시각 없음) → a2 예약됨 — 02:00 캐시로 a1을 되살리지 않는다
    ['끼어든취소', 한편('LAB', '2026-10-23', [계정]), { 판: [줄('a1', '예약됨'), { 계정, 상태: '취소됨', 취소시각: '2026-10-21T03:00:00Z' }, 줄('a1', '취소됨'), 줄('a2', '예약됨')] }],
    // 다시 건 뒤에는 옛 취소 시각을 쓰지 않는다: r1 취소됨(03:00) → r1 예약됨 → r2 지움
    ['다시건작업', 한편('LAB', '2026-10-24', [계정]), { 판: [줄('r1', '취소됨', { 취소시각: '2026-10-21T03:00:00Z' }), 줄('r1', '예약됨'), 줄('r2', '지움')] }],
    // GA3 · GA9: m1의 첫 줄에만 주소가 있고 뒤의 취소 줄에는 없다 — 게시된 m1을 되살릴 때 그 주소를 쓰고 누락 경고를 내지 않는다
    ['앞줄주소', 한편('LAB', '2026-10-25', [계정]), { 판: [줄('m1', '예약됨', { 주소: 'https://example.org/m1-old', 지문: 'm1-sha' }), 줄('m1', '취소됨'), 줄('m2', '예약됨')] }],
  ]);
  const cache = path.join(base, '서버.json');
  서버캐시쓰기(cache, '2026-10-21T02:00:00Z', {
    e1: { status: 'published', publishedAt: '2026-10-21T00:00:00Z' }, e2: 'cancelled',
    a1: 'scheduled', a2: 'cancelled',
    r1: 'scheduled', r2: 'cancelled',
    m1: { status: 'published', publishedAt: '2026-10-21T00:00:00Z' }, m2: 'cancelled',
  });
  const r = 매일큐(base, ['--오늘', '2026-10-22', '--일수', '6', '--지금', '2026-10-21T12:00:00+09:00', '--서버캐시', cache]);
  const 편들 = Object.fromEntries(Object.values(r.brands.LAB.byDay).flat().map((x) => [x.folder, x]));
  const 거둔경고 = (name) => 편들[name].warnings.filter((w) => w.startsWith('거둔 판'));
  const 주소경고 = (name) => 편들[name].warnings.filter((w) => w.startsWith('서버는 게시됨인데 게시결과에 주소가 없음'));
  const 판 = (name) => 편들[name].plates[0];

  assert.equal(판('지움뒤번호없는취소').state, '보류', '번호 없는 취소됨이 e1의 지움을 덮지 않는다');
  assert.deepEqual(거둔경고('지움뒤번호없는취소'), []);

  assert.equal(판('끼어든취소').state, '보류', '마지막 a1 줄보다 앞의 번호 없는 취소 시각(03:00)이 02:00 캐시를 가린다');
  assert.deepEqual(거둔경고('끼어든취소'), []);

  assert.equal(판('다시건작업').state, '예약됨', '다시 건 작업에 옛 취소 시각을 옮기지 않는다');
  assert.ok(거둔경고('다시건작업').some((w) => w.includes('r1')), 편들.다시건작업.warnings.join('\n'));

  assert.deepEqual([판('앞줄주소').state, 판('앞줄주소').url], ['게시됨', 'https://example.org/m1-old']);
  assert.ok(거둔경고('앞줄주소').some((w) => w.includes('m1')), 편들.앞줄주소.warnings.join('\n'));
  assert.deepEqual(주소경고('앞줄주소'), [], '앞선 줄에 주소가 있으면 누락 경고를 내지 않는다');
});

test('거둔(취소됨) 판은 슬롯 2시간이 지나도 「예약도 게시도 안 됨」 경고가 없고, 실패 · 미예약 · 서버에 없는 판은 그대로 경고한다(12-13 녹틴괜찮아 편)', () => {
  const account = 'lab-youtube';
  const ws = (상태, 작업) => ({ 판: [{ 계정: account, 상태, 방법: '작업실', 작업 }] });
  const base = 매일판('지난취소', [
    ['past-cancelled', 한편('LAB', '2026-10-20', [account]), ws('예약됨', 'job-p1')], // 서버가 cancelled로 본 판
    ['past-withdrawn', 한편('LAB', '2026-10-20', [account]), 결과([[account, '취소됨']])], // 게시결과가 취소됨인 판
    ['past-failed', 한편('LAB', '2026-10-20', [account]), 결과([[account, '실패']])],
    ['past-unbooked', 한편('LAB', '2026-10-20', [account]), null],
    ['past-missing', 한편('LAB', '2026-10-20', [account]), ws('예약됨', 'job-missing')], // 서버 jobs에 없는 작업
  ]);
  const cache = path.join(base, '서버.json');
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-10-22T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [], jobs: [
    { id: 'job-p1', channelId: 'x', status: 'cancelled', scheduledAt: '2026-10-20T12:00:00Z' },
  ] }));
  // 표는 슬롯 날(10-20)부터 뽑아 지난 편의 판 상태까지 보고, 지금 시각은 슬롯이 지난 10-22 정오로 둔다
  const r = 매일큐(base, ['--오늘', '2026-10-20', '--지금', '2026-10-22T12:00:00+09:00', '--서버캐시', cache]);
  // 장부에 예약됨이 남아 있어도 서버에서 취소한 판은 보류로 보인다.
  const states = Object.fromEntries(r.brands.LAB.byDay['2026-10-20'].map((x) => [x.folder, x.plates[0].state]));
  assert.deepEqual(states, { 'past-cancelled': '보류', 'past-withdrawn': '보류', 'past-failed': '실패', 'past-unbooked': null, 'past-missing': '서버에 없음' });
  const late = r.warnings.filter((w) => w.startsWith('슬롯이 지났는데 예약도 게시도 안 됨:'));
  assert.deepEqual(late.filter((w) => /past-(cancelled|withdrawn)$/.test(w)), [], late.join('\n'));
  assert.deepEqual(late.sort(), [
    `슬롯이 지났는데 예약도 게시도 안 됨: ${account} · 2026-10-20 · past-failed`,
    `슬롯이 지났는데 예약도 게시도 안 됨: ${account} · 2026-10-20 · past-missing`,
    `슬롯이 지났는데 예약도 게시도 안 됨: ${account} · 2026-10-20 · past-unbooked`,
  ]);
});

test('한 계정에 줄이 여럿이면 걸려 있는 줄로 읽는다 — 예약됨 뒤에 다른 작업의 취소됨이 와도 빈 칸이 아니다(11-10 게시 장부 rowOf와 같은 읽기)', () => {
  const base = 매일판('여러줄', [
    ['en-22', 한편('LAB', '2026-10-22', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-a' }, { 계정: 'lab-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-b' }] }],
    ['en-23', 한편('LAB', '2026-10-23', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-c' }, { 계정: 'lab-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-d' }, { 계정: 'lab-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-e' }] }],
    ['en-24', 한편('LAB', '2026-10-24', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-f' }, { 계정: 'lab-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-g' }] }],
  ]);
  const r = 매일큐(base, ['--오늘', '2026-10-21']);
  const line = r.lines.find((l) => l.line === 'LAB 영어');
  assert.deepEqual(['2026-10-22', '2026-10-23', '2026-10-24'].map((d) => line.byDay[d].cells['lab-youtube']), ['채움', '채움', '보류']);
  assert.equal(line.reserve, 2);
});

test('나라별 계정(11-10) — 퀴즈 칸을 닫아 두면 그 줄은 쉼이고, 첫 판 시험 계정은 판이 달린 날만 칸이다(확인해 true로 바꾸면 빈 칸으로 보인다)', () => {
  const base = path.join(매일, '나라별');
  fs.mkdirSync(base, { recursive: true });
  const 나라 = (extra) => ({ brand: 'LAB', platform: 'youtube', dailyLine: 'LAB 나라별', timeZone: 'Asia/Seoul', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'],
    dailyFrom: '2026-11-12', dailyFormatsFrom: { 퀴즈: '미정' }, ...extra });
  const 원장 = (state) => fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-th-youtube': 나라({ postRouteVerified: state }) } }));
  편('story-13', { 브랜드: 'LAB', 슬롯: '2026-11-13', 성격: '상시', 제목: '이야기', 판: [{ 계정: 'lab-th-youtube', 시각: '2026-11-13T13:00:00+09:00', 돌림: true }] }, 결과([['lab-th-youtube', '예약됨']]), base);
  const cells = (state) => {
    원장(state);
    const line = 매일큐(base, ['--오늘', '2026-11-11', '--일수', '5']).lines.find((l) => l.line === 'LAB 나라별');
    return { reserve: line.reserve, days: ['2026-11-12', '2026-11-13', '2026-11-14'].map((d) => `${line.byDay[d].cells['lab-th-youtube 이야기']}/${line.byDay[d].cells['lab-th-youtube']}`) };
  };
  // 첫 판 시험: 판이 달린 11-13만 칸(채움), 나머지 이야기 칸과 퀴즈 칸은 쉼 — 빈 칸으로 알리지 않는다. 그 계정만 있는 줄의 비축은
  // 쉼이 이어져 「다 찼다」로 나오니 세지 않는다(null — 11-11 Fable 5.2 검수 P2-9, 판 0인 15곳이 「LAB 나라별 – – – – – 5일」로 보였다)
  assert.deepEqual(cells('첫판'), { reserve: null, days: ['쉼/쉼', '채움/쉼', '쉼/쉼'] });
  // 확인해 true로 바꾸면 이야기 칸의 빈 날이 보인다(퀴즈 칸은 그대로 쉼)
  assert.deepEqual(cells(true), { reserve: 0, days: ['빔/쉼', '채움/쉼', '빔/쉼'] });
});

// ── 11-11 Fable 5.2 끝 판 검수 P2-9 · P3-9 — 돌림 판 · 나라별 계정 표기 ──
const 나라계정 = (tz, extra = {}) => ({ brand: 'LAB', platform: 'youtube', dailyLine: 'LAB 나라별', timeZone: tz, dailyTimes: ['13:00', '21:00'],
  dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-12', dailyFormatsFrom: { 노래: '미정' }, postRouteVerified: true, publicProfileComplete: true, ...extra });

// 돌림 원본 한 편이 든 임시 저장소(docs/마케팅) — 씨앗은 11-02에 나갔고, 멕시코(현지 11-12) · 파라과이(현지 11-13) 돌림 판이 달렸다.
// 검사 기록에는 recorded(판본 키 → 그 영상을 쓴 판 계정)의 영상만 적는다 — 크기 · 수정 · 지문 · 오디오 실측까지 지금 파일과 맞는 기록.
function 돌림원본(t, { recorded = { MX: ['lab-mx-youtube'], PY: ['lab-py-youtube'] }, 맹검 = 통과맹검 } = {}) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-돌림판-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  const dir = path.join(base, 'LAB_원본', '게시');
  for (const rel of ['seed/video.mp4', '판본/MX/video.mp4', '판본/PY/video.mp4']) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), rel);
  }
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-instagram': { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', timeZone: 'Asia/Ulaanbaatar', rotationSeed: true },
    'lab-mx-youtube': 나라계정('America/Mexico_City'), 'lab-py-youtube': 나라계정('America/Asuncion') } }));
  const entry = (key, 판) => {
    const rel = `docs/마케팅/LAB_원본/게시/판본/${key}/video.mp4`;
    const st = fs.statSync(path.join(repo, rel));
    return { 경로: rel, 판, 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(), sha256: '1'.repeat(64), 오디오비트레이트: [{ channels: 2, actualBps: 333421 }] };
  };
  편('LAB_원본', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '돌림 원본', AI표시: false,
    돌림: { 판본: { MX: { 파일: '게시/판본/MX/video.mp4' }, PY: { 파일: '게시/판본/PY/video.mp4' } } },
    판: [{ 계정: 'lab-instagram', 시각: '2026-11-02T20:00:00+08:00', 파일: 'seed/video.mp4' },
      { 계정: 'lab-mx-youtube', 시각: '2026-11-12T13:00:00-06:00', 파일: '판본/MX/video.mp4', 돌림: true },
      { 계정: 'lab-py-youtube', 시각: '2026-11-13T13:00:00-03:00', 파일: '판본/PY/video.mp4', 돌림: true }],
    검사: { 결과: '확인할 것', 파일: Object.entries(recorded).map(([k, 판]) => entry(k, 판)) } },
  { 판: [{ 계정: 'lab-instagram', 상태: '게시됨' }] }, base, 맹검);
  return base;
}
function 돌림큐(base, args) {
  const sentFile = path.join(base, '보낸글.txt');
  // 비축 · 오늘 빈 계정 알림은 12-07부터 기본 꺼짐 — 이 묶음은 알림 글을 보니 켜고 돈다
  const r = spawnSync(process.execPath, [tool, '--폴더', base, ...args],
    { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태'), SYNK_HERMES_EXE: 'file:' + sentFile, SYNK_QUEUE_STOCK_ALERTS: '1' } });
  assert.equal(r.status, 0, r.stderr);
  return { out: r.stdout, sent: fs.existsSync(sentFile) ? fs.readFileSync(sentFile, 'utf8') : '' };
}

test('P2-9 ⓐ 돌림 원본(슬롯 = 씨앗이 나간 옛 날)의 돌림 판이 「고칠 것」이면 판이 든 날(계정 현지 날짜)에 편 줄 · 까닭이 찍히고 fix · 알림에 든다 — 브랜드 표는 그대로 슬롯으로', (t) => {
  미학막음(t); // 「고칠 것」 편을 만드는 데 옛 ⑱ 막음(맹검 없음)을 쓴다
  const base = 돌림원본(t, { 맹검: null });
  const j = JSON.parse(돌림큐(base, ['--오늘', '2026-11-11', '--일수', '5', '--json']).out);
  // fix: 슬롯(11-02)은 지났어도 아직 걸 판이 11-12 · 11-13(현지)에 있다
  assert.deepEqual(j.fix.map((x) => [x.folder, x.check, x.checkWhy, x.days]), [['LAB_원본', '고칠 것', '미학 맹검 없음', ['2026-11-12', '2026-11-13']]]);
  // 판 날: 그날 판만 추려 그 판들의 상태로 — 브랜드 표(byDay)는 슬롯으로 세니 비어 있다
  assert.deepEqual(j.brands.LAB.byDay['2026-11-12'], []);
  const day = j.brands.LAB.plateDays['2026-11-12'];
  assert.deepEqual(day.map((x) => [x.folder, x.state, x.plateDay, x.plates.map((p) => [p.account, p.rotation])]), [['LAB_원본', '승인 대기', true, [['lab-mx-youtube', true]]]]);
  assert.deepEqual(j.brands.LAB.plateDays['2026-11-11'], [], '씨앗 판(11-02)은 범위 밖');
  const { out } = 돌림큐(base, ['--오늘', '2026-11-11', '--일수', '5']);
  assert.match(out, /^ {2}2026-11-12 LAB 승인 대기 · 돌림 원본 · 상시 · LAB_원본 · 검사 고칠 것\(미학 맹검 없음\) · 이날 판\(슬롯 2026-11-02\): lab-mx-youtube\(돌림\) —$/m);
  assert.match(out, /^ {2}2026-11-13 LAB 승인 대기 · 돌림 원본 · 상시 · LAB_원본 · 검사 고칠 것\(미학 맹검 없음\) · 이날 판\(슬롯 2026-11-02\): lab-py-youtube\(돌림\) —$/m);
  assert.match(out, /^LAB {9}· {6}· {6}· {6}· {6}· {6}0일$/m, '브랜드 표는 슬롯으로 센다');
  // 알림: 어느 편 · 무슨 까닭 · 판 날
  const { sent } = 돌림큐(base, ['--오늘', '2026-11-11', '--json', '--알림']);
  assert.match(sent, /^검사 「고칠 것」 편: LAB_원본\(미학 맹검 없음 · 판 11-12, 11-13\)$/m);
  // 다 걸린 돌림 원본은 고칠 것 목록에 들지 않는다(편 줄은 채움으로 남는다)
  fs.writeFileSync(path.join(base, 'LAB_원본', '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-instagram', 상태: '게시됨' },
    { 계정: 'lab-mx-youtube', 상태: '예약됨' }, { 계정: 'lab-py-youtube', 상태: '예약됨' }] }));
  const done = JSON.parse(돌림큐(base, ['--오늘', '2026-11-11', '--일수', '5', '--json']).out);
  assert.deepEqual([done.fix, done.brands.LAB.plateDays['2026-11-12'][0].state], [[], '채움']);
});

test('P2-9 ⓑ 검사 기록에 없는 판 영상(또는 기록 줄 「판」에 없는 계정)이 아직 걸 판이면 「검사 뒤 판이 더해짐 — 다시 검사」, 다시 검사한 기록 · 이미 나간 씨앗 판은 아니다', (t) => {
  const fixOf = (base) => JSON.parse(돌림큐(base, ['--오늘', '2026-11-11', '--일수', '5', '--json']).out).fix.map((x) => [x.folder, x.check, x.checkWhy, x.added]);
  // 파라과이 판을 단 뒤 다시 검사하지 않았다 — 씨앗 영상은 이미 나가 기록에 없어도 된다
  const added = 돌림원본(t, { recorded: { MX: ['lab-mx-youtube'] } });
  assert.deepEqual(fixOf(added), [['LAB_원본', '다시 검사', '검사 뒤 판이 더해짐(lab-py-youtube)', ['lab-py-youtube']]]);
  const { out, sent } = 돌림큐(added, ['--오늘', '2026-11-11', '--일수', '5']);
  assert.match(out, /^ {2}2026-11-13 LAB 승인 대기 · 돌림 원본 · 상시 · LAB_원본 · 검사 뒤 판이 더해짐\(lab-py-youtube\) — 다시 검사 · 이날 판\(슬롯 2026-11-02\): lab-py-youtube\(돌림\) —$/m);
  assert.equal(sent, '');
  assert.match(돌림큐(added, ['--오늘', '2026-11-11', '--json', '--알림']).sent, /^검사 「고칠 것」 편: LAB_원본\(검사 뒤 판이 더해짐\(lab-py-youtube\) — 다시 검사 · 판 11-12, 11-13\)$/m);
  // 같은 영상 파일이 기록에 있어도 그 줄의 「판」에 이 계정이 없으면 이 판의 글 · 언어는 검사 밖이다
  assert.deepEqual(fixOf(돌림원본(t, { recorded: { MX: ['lab-mx-youtube'], PY: ['lab-cl-youtube'] } })), [['LAB_원본', '다시 검사', '검사 뒤 판이 더해짐(lab-py-youtube)', ['lab-py-youtube']]]);
  // 판을 단 뒤 다시 검사한 기록(두 판본 다)은 통과 — 옛 기록(「판」 목록 없음)도 영상만 맞으면 통과
  assert.deepEqual(fixOf(돌림원본(t)), []);
  assert.deepEqual(fixOf(돌림원본(t, { recorded: { MX: undefined, PY: undefined } })), []);
  // 판본 파일을 아직 안 만든 채 판만 단 원본도 판 「파일」로 맞춰 본다 — 기록에 있으면 「판이 더해짐」이 아니다(영상이 없으니 다시 검사)
  const missing = 돌림원본(t);
  fs.rmSync(path.join(missing, 'LAB_원본', '게시', '판본', 'PY', 'video.mp4'));
  assert.deepEqual(fixOf(missing), [['LAB_원본', '다시 검사', null, undefined]]);
});

test('P2-9 ⓒ 첫 판 시험 계정(원장 「첫판」) — 한 줄(판 없음 · 걸림 · 나감)로 보이고, 그 계정만 있는 줄 · 계정 줄 비축은 세지 않으며, 첫 판이 나갔는데 원장이 그대로면 경고', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-첫판-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-youtube': { brand: 'LAB', platform: 'youtube', dailyLine: 'LAB 영어' },
    'lab-mx-youtube': 나라계정('America/Mexico_City', { postRouteVerified: '첫판' }),
    'lab-us-youtube': 나라계정('America/New_York', { postRouteVerified: '첫판' }),
    'lab-ca-youtube': 나라계정('America/Toronto', { postRouteVerified: '첫판', dailyFrom: '2026-11-09' }) } }));
  편('원본가', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '원본 가', 판: [
    { 계정: 'lab-us-youtube', 시각: '2026-11-12T13:00:00-05:00', 돌림: true }, { 계정: 'lab-ca-youtube', 시각: '2026-11-10T13:00:00-05:00', 돌림: true }] },
  결과([['lab-us-youtube', '예약됨'], ['lab-ca-youtube', '게시됨']]), base);
  const { out: json, sent } = 돌림큐(base, ['--지금', '2026-11-11T21:30+09:00', '--json', '--알림']);
  const j = JSON.parse(json);
  assert.deepEqual(j.trial.map((x) => [x.account, x.state, x.day || null, x.folder || null]), [
    ['lab-ca-youtube', '나감', '2026-11-10', '원본가'], ['lab-mx-youtube', '판 없음', null, null], ['lab-us-youtube', '걸림', '2026-11-12', '원본가']]);
  const 나라별 = j.lines.find((l) => l.line === 'LAB 나라별');
  assert.deepEqual([나라별.trial, 나라별.reserve, 나라별.made], [true, null, null]);
  assert.equal(j.reserve, j.lines.find((l) => l.line === 'LAB 영어').reserve, '맨 위 비축은 셈하는 줄로만');
  assert.ok(j.accounts.filter((r) => r.base === 'lab-mx-youtube' || r.account === 'lab-mx-youtube').every((r) => r.trial && r.reserve === null));
  assert.equal(j.lines.find((l) => l.line === 'LAB 영어').reserve, 0);
  assert.equal(j.reserveAlert.sent, true);
  assert.doesNotMatch(j.reserveAlert.text, /LAB 나라별/, '첫 판 시험 줄은 비축 알림 밖');
  const warning = '첫 판이 나갔는데 원장이 아직 「첫판」: lab-ca-youtube · 2026-11-10 · 원본가 — 공개 글을 로그인 없이 확인하고 sns-계정.json postRouteVerified를 true로';
  assert.ok(j.warnings.includes(warning), j.warnings.join('\n'));
  assert.ok(sent.includes(`! ${warning}`), '게시 큐 알림에도');
  const { out } = 돌림큐(base, ['--지금', '2026-11-11T21:30+09:00']);
  assert.match(out, /^LAB 나라별 {5}–.* {2}첫 판 시험\(비축 셈 밖\)$/m);
  assert.match(out, /^lab-mx-youtube\s.*\s{2}첫판$/m);
  assert.match(out, /^ {2}첫 판 시험 3곳\(원장 postRouteVerified 「첫판」 — 판 하나만 걸고, 나간 판을 확인하면 true로\) — 판 없음 1 · 걸림\(예약됨\) 1 · 나감\(게시됨 — 확인하고 원장을 true로\) 1 — 판 없음: lab-mx-youtube · 걸림: lab-us-youtube\(11-12 원본가\) · 나감: lab-ca-youtube\(11-10 원본가\)$/m);
  // 걸린 첫 판의 시각이 지나면 공개를 확인하라고 덧붙이고, 판만 달리고 안 걸린 계정은 「판 달림(걸기 전)」
  편('원본나', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '원본 나', 판: [{ 계정: 'lab-mx-youtube', 시각: '2026-11-14T13:00:00-06:00', 돌림: true }] }, null, base);
  assert.match(돌림큐(base, ['--지금', '2026-11-13T06:00+09:00']).out,
    /— 판 없음 0 · 판 달림\(걸기 전\) 1 · 걸림\(예약됨\) 1 · 나감\(게시됨 — 확인하고 원장을 true로\) 1 — 걸기 전: lab-mx-youtube\(11-14 원본나\) · 걸림: lab-us-youtube\(11-12 원본가 · 시각 지남 — 공개 확인\) · 나감: /);
});

test('P3-9 ⓐ 보류 칸(버린 편 — 새 편 칸)이 낀 날은 ○가 아니라 ◐, 나갈 편만 있는 날은 그대로 ○', () => {
  const base = 매일판('보류낀날', [
    ['mn-22', 한편('LAB', '2026-10-22', ['lab-instagram', 'lab-tiktok']), 결과([['lab-instagram', '예약됨'], ['lab-tiktok', '보류']])],
    ['mn-23', 한편('LAB', '2026-10-23', ['lab-instagram', 'lab-tiktok']), 결과([['lab-instagram', '예약됨']])]]);
  const mn = 매일큐(base, ['--오늘', '2026-10-21']).lines.find((l) => l.line === 'LAB 몽골');
  assert.deepEqual(mn.byDay['2026-10-22'].cells, { 'lab-instagram': '채움', 'lab-tiktok': '보류' });
  assert.deepEqual([mn.byDay['2026-10-22'].mark, mn.byDay['2026-10-23'].mark], ['◐', '○']);
  const out = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', '2026-10-21'], { encoding: 'utf8' }).stdout;
  assert.match(out, /^LAB 몽골 {6}· {6}◐ {6}○/m);
  assert.match(out, /LAB 몽골 빈 칸: 10-22 lab-tiktok 보류 — 나가지 않아 새 편 칸 · 10-23 lab-tiktok 승인·예약 전/);
});

test('P3-9 ⓑ · ⓒ 경고 날짜는 그 계정 현지 날짜(한국 날짜와 다르면 한국 시각 덧붙임), 오늘 칸 가운데 그 계정 현지 시각으로 이미 지난 칸은 「오늘 빈 계정」이 아니라 「오늘 지난 빈 칸」', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-현지오늘-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-youtube': { brand: 'LAB', platform: 'youtube', dailyLine: 'LAB 영어' },
    'lab-instagram': { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['12:00', '20:00'],
      dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-01', rotationSeed: true },
    'lab-nz-youtube': 나라계정('Pacific/Auckland'), 'lab-mx-youtube': 나라계정('America/Mexico_City') } }));
  // 멕시코 현지 11-11 13:00(= 한국 11-12 04:00) 판이 안 걸린 채 지났다 · 한국 시각 판(lab-youtube 11-11 21:00)도 안 걸린 채 지났다
  편('놓친판', { 브랜드: 'LAB', 슬롯: '2026-11-05', 성격: '상시', 제목: '놓친 판', 판: [{ 계정: 'lab-mx-youtube', 시각: '2026-11-11T13:00:00-06:00', 돌림: true }] }, null, base);
  편('놓친한국', 한편('LAB', '2026-11-11', ['lab-youtube']), null, base);
  // 한국 14:00 — 뉴질랜드는 18:00이라 현지 13:00 이야기 칸이 지났다(17:00부터는 판이 21:00 칸에 든다). 멕시코는 아직 11-11 밤, 몽골은 13:00
  const at14 = JSON.parse(돌림큐(base, ['--지금', '2026-11-12T14:00+09:00', '--json']).out);
  assert.ok(at14.warnings.includes('슬롯이 지났는데 예약도 게시도 안 됨: lab-mx-youtube · 2026-11-11(현지 날짜, 한국 11-12 04:00) · 놓친판'), at14.warnings.join('\n'));
  assert.ok(at14.warnings.includes('슬롯이 지났는데 예약도 게시도 안 됨: lab-youtube · 2026-11-11 · 놓친한국'), '한국 시각 계정은 예전 글 그대로');
  assert.deepEqual(at14.todayGaps.map((g) => g.account), ['lab-youtube', 'lab-instagram 이야기', 'lab-instagram', 'lab-mx-youtube 이야기']);
  assert.deepEqual(at14.todayPassed.map((g) => [g.line, g.account, g.why]), [['LAB 나라별', 'lab-nz-youtube 이야기', '만든 편 없음']]);
  const out = 돌림큐(base, ['--지금', '2026-11-12T14:00+09:00']).out;
  assert.match(out, /^ {2}오늘\(11-12\) 빈 계정: LAB 영어 — lab-youtube 만든 편 없음 · LAB 몽골 — lab-instagram 이야기 만든 편 없음, lab-instagram 만든 편 없음 · LAB 나라별 — lab-mx-youtube 이야기 만든 편 없음$/m);
  assert.match(out, /^ {2}오늘\(11-12\) 지난 빈 칸\(그 계정 현지 시각으로 칸이 지나 채울 수 없음\): LAB 나라별 — lab-nz-youtube 이야기 만든 편 없음$/m);
  // 한국 17:30 — 몽골 16:30이라 12:00 이야기 칸도 지났다(가운데 16:00부터는 판이 20:00 칸에 든다). 알림은 채울 칸과 놓친 칸을 나눠 적는다
  const at1730 = JSON.parse(돌림큐(base, ['--지금', '2026-11-12T17:30+09:00', '--json', '--알림']).out);
  assert.equal(at1730.todayAlert.text, [
    '[오늘 빈 계정] 2026-11-12 · 3곳이 아직 예약·게시 전 · 현지 시각이 지난 빈 칸 2곳',
    'LAB 영어 — lab-youtube 만든 편 없음',
    'LAB 몽골 — lab-instagram 만든 편 없음',
    'LAB 나라별 — lab-mx-youtube 이야기 만든 편 없음',
    '현지 시각이 지나 채울 수 없는 칸(놓침): LAB 몽골 — lab-instagram 이야기 만든 편 없음 · LAB 나라별 — lab-nz-youtube 이야기 만든 편 없음',
    '오늘 안에 채워요 — 관문을 못 넘은 칸은 가장 나은 판으로(제작 절차 「매일 한 편」), 「승인·예약 전」은 작업실 자동 예약이나 게시 세션이 채워요'].join('\n'));
  // 한국 23:30 — 한국 시각 · 몽골(22:30) 끝 칸은 자정까지 채울 수 있다. 뉴질랜드는 현지 11-13 03:30이라 11-12 칸이 모두 지났다
  const late = JSON.parse(돌림큐(base, ['--지금', '2026-11-12T23:30+09:00', '--json']).out);
  assert.deepEqual(late.todayGaps.map((g) => g.account), ['lab-youtube', 'lab-instagram', 'lab-mx-youtube 이야기']);
});

// ── 11-11 Fable 5.2 다시 검수(9074b14e7) P3-3 · P3-4 · P3-6 ──

test('「지움」(공개한 판을 지움)도 거둔 판이다 — 걸 판 · 「슬롯이 지났는데 예약도 게시도 안 됨」에 들지 않고 보류 칸으로 보인다(P3-3)', () => {
  const base = 매일판('지움', [
    ['gone', 한편('LAB', '2026-10-20', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '게시됨', 시각: '2026-10-20T21:00:00+09:00' }, { 계정: 'lab-youtube', 상태: '지움' }] }],
    ['missed', 한편('LAB', '2026-10-19', ['lab-youtube']), { 판: [] }],
    ['gone2', 한편('LAB', '2026-10-22', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨' }, { 계정: 'lab-youtube', 상태: '지움' }] }],
  ]);
  const r = 매일큐(base, ['--오늘', '2026-10-21']);
  assert.ok(r.warnings.some((w) => /슬롯이 지났는데 예약도 게시도 안 됨/.test(w) && w.includes('missed')), '대조 — 걸지 않고 지나간 판은 알린다');
  assert.ok(!r.warnings.some((w) => w.includes('gone')), r.warnings.join('\n'));
  assert.equal(r.accounts.find((x) => x.account === 'lab-youtube').byDay['2026-10-22'][0].state, '보류', '칸에서는 보류와 같이 새 편 칸');
});

test('작업실 줄 뒤에 보류를 덧붙였는데 그 작업이 서버에 살아 있으면 서버 상태로 보이고 알린다 — 죽은 작업이면 보류 그대로(P3-4)', () => {
  const base = 매일판('거둠서버', [
    ['alive', 한편('LAB', '2026-10-22', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-a' }, { 계정: 'lab-youtube', 상태: '보류', 보류: '거둠' }] }],
    ['dead', 한편('LAB', '2026-10-23', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-b' }, { 계정: 'lab-youtube', 상태: '보류', 보류: '거둠' }] }],
    ['nojob', 한편('LAB', '2026-10-24', ['lab-youtube']), { 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-x' }, { 계정: 'lab-youtube', 상태: '보류', 보류: '거둠' }] }],
  ]);
  const cache = path.join(base, '서버.json');
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-10-21T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [],
    jobs: [{ id: 'job-a', channelId: 'x', status: 'scheduled', scheduledAt: '2026-10-22T12:00:00Z' }, { id: 'job-b', channelId: 'x', status: 'cancelled', scheduledAt: '2026-10-23T12:00:00Z' }] }));
  const r = 매일큐(base, ['--오늘', '2026-10-21', '--서버캐시', cache]);
  const row = r.accounts.find((x) => x.account === 'lab-youtube');
  assert.equal(row.byDay['2026-10-22'][0].state, '예약됨', '장부는 거뒀는데 서버에는 걸려 있다 — 글이 나간다');
  assert.ok(r.warnings.some((w) => /거둔 판\(보류\)인데 작업실 서버에는 예약됨/.test(w) && w.includes('alive')), r.warnings.join('\n'));
  assert.equal(row.byDay['2026-10-23'][0].state, '보류');
  assert.equal(row.byDay['2026-10-24'][0].state, '보류');
  assert.ok(!r.warnings.some((w) => w.includes('dead') || w.includes('nojob')), r.warnings.join('\n'));
  // 서버를 안 읽으면(캐시 없음) 보류 그대로
  assert.equal(매일큐(base, ['--오늘', '2026-10-21']).accounts.find((x) => x.account === 'lab-youtube').byDay['2026-10-22'][0].state, '보류');
});

test('⑱ --폴더가 저장소 꼴이 아니어서(옆에 tools 폴더 없음) 묶음이 판 영상을 못 찾으면 검사 기록의 영상으로 본다 — 맹검한 영상을 헛막지 않는다(P3-6)', (t) => {
  미학막음(t);
  const repo =fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-꼴아님-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅'); // tools 폴더를 두지 않는다 — 게시묶음.repoOf가 도구의 저장소로 떨어진다
  const 원본 = (name, 맹검영상) => {
    const dir = path.join(base, name, '게시');
    fs.mkdirSync(path.join(dir, 'seed'), { recursive: true });
    const seed = path.join(dir, 'seed', 'video.mp4');
    fs.writeFileSync(seed, 'seed');
    const st = fs.statSync(seed);
    const 경로 = `docs/마케팅/${name}/게시/seed/video.mp4`;
    const prep = { 브랜드: 'LAB', 슬롯: '2026-11-12', 성격: '상시', 제목: name, AI표시: false,
      판: [{ 계정: 'lab-instagram', 시각: '2026-11-12T21:00+09:00', 파일: 경로 }], // 판 경로가 저장소 기준(docs/마케팅/…)이다
      검사: { 결과: '확인할 것', 파일: [{ 경로, 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(), sha256: '1'.repeat(64), 오디오비트레이트: [{ channels: 2, actualBps: 333421 }] }] } };
    편(name, prep, null, base, { 만든때: new Date(Date.now() + 5000).toISOString(), 영상: [맹검영상], 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  };
  원본('LAB_씨앗맹검', { 이름: 'video.mp4', 파일: '게시/seed/video.mp4' });
  원본('LAB_다른영상', { 이름: 'other.mp4', 파일: '게시/other.mp4' }); // 견줌 — 이쪽은 막혀야 ⑱이 실제로 돈 것이다
  const r = 돌리기(base, '--오늘', '2026-11-11', '--일수', '7', '--json');
  assert.equal(r.status, 0, r.stderr);
  const fix = Object.fromEntries(JSON.parse(r.stdout).fix.map((x) => [x.folder, `${x.check}:${x.checkWhy}`]));
  assert.deepEqual(fix, { LAB_다른영상: '고칠 것:맹검 뒤 영상 바뀜' });
});

// ── 걸린 판의 판본이 걸린 뒤 무효가 됨(11-11 — 시험관 넷으로 다시 받은 뜻 검사에서 걸린 판 셋이 떨어졌는데 아무 도구도 알리지 않았다) ──

test('걸린(공개 전) 돌림 판의 판본이 걸린 뒤 검수 무효가 되거나 다시 구워지면 경고로 알린다 — 나간 판 · 그대로인 판은 조용하고, 텔레그램에는 넣지 않는다', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-걸린판-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  const dir = path.join(base, 'LAB_걸린', '게시');
  fs.mkdirSync(path.join(dir, '판본', 'MX'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  const video = path.join(dir, '판본', 'MX', 'video.mp4'), text = path.join(dir, '판본', 'MX', '글.json');
  fs.writeFileSync(video, 'mx-1');
  fs.writeFileSync(text, '{"줄":[]}');
  const sha = (f) => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정('America/Mexico_City', { countryCode: 'MX' }) } }));
  const booked = sha(video);
  const 통과 = () => ({ 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) } });
  const 쓰기 = (검수, 상태 = '예약됨') => 편('LAB_걸린', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '걸린 판',
    돌림: { 형식: '이야기', 판본: { MX: { 언어: 'es', 파일: '게시/판본/MX/video.mp4', 글: '게시/판본/MX/글.json', 검수 } } },
    판: [{ 계정: 'lab-mx-youtube', 시각: '2026-11-12T13:00:00-06:00', 파일: '판본/MX/video.mp4', 돌림: true, 지문: booked }] },
  { 판: [{ 계정: 'lab-mx-youtube', 상태, 시각: '2026-11-12T13:00:00-06:00', 지문: booked }] }, base);
  const 큐 = () => 돌림큐(base, ['--오늘', '2026-11-11', '--일수', '6', '--알림']);
  // 가) 검수가 그대로 맞으면 조용하다
  쓰기(통과());
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
  // 나) 건 뒤 다시 받은 뜻 검사에서 떨어졌다 — 다 걸린 편이라 「검사 고칠 것」에는 안 잡히고 이 경고가 알린다
  쓰기({ ...통과(), 뜻: { 결과: '고칠 것', 지문: sha(text) } });
  const b = 큐();
  assert.match(b.out, /! 걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube · LAB_걸린 · 공개 2026-11-12\(현지 날짜, 한국 11-13 04:00\) — 판본 MX: 뜻 검수 고칠 것/);
  assert.doesNotMatch(b.sent, /걸린 돌림 판/, '텔레그램에는 넣지 않는다(세션 · 14시 회차가 예약 큐에서 본다)');
  // 다) 이미 나간 판은 알리지 않는다
  쓰기({ ...통과(), 뜻: { 결과: '고칠 것', 지문: sha(text) } }, '게시됨');
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
  // 라) 건 뒤 판본 영상을 다시 굽고 검수까지 다시 받았다 — 걸린 영상은 옛 판이다
  fs.writeFileSync(video, 'mx-2');
  쓰기(통과());
  assert.match(큐().out, /걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube .* 판본 MX: 건 뒤에 판본 영상을 다시 구웠다/);
  // 마) 글자 검수를 다시 안 받았으면 까닭이 그것이다
  쓰기({ 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: booked } });
  assert.match(큐().out, /판본 MX: 글자 검수 뒤 영상이 바뀜/);
});

test('작업실로 건 돌림 판도 판본을 다시 구우면 「걸린 뒤 바뀜」이 뜬다 — 줄에 지문이 없으면 준비.json 판의 지문으로 견주고, 승인 대기도 걸린 판이며, 서버가 게시로 본 판은 조용하다(11-20 우즈베키스탄 인스타)', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-작업실판-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  const dir = path.join(base, 'LAB_작업실판', '게시');
  fs.mkdirSync(path.join(dir, '판본', 'MX'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  const video = path.join(dir, '판본', 'MX', 'video.mp4'), text = path.join(dir, '판본', 'MX', '글.json');
  fs.writeFileSync(video, 'mx-1');
  fs.writeFileSync(text, '{"줄":[]}');
  const sha = (f) => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정('America/Mexico_City', { countryCode: 'MX' }) } }));
  const booked = sha(video);
  const 통과 = () => ({ 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) } });
  const 쓰기 = (줄) => 편('LAB_작업실판', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '작업실 판',
    돌림: { 형식: '이야기', 판본: { MX: { 언어: 'es', 파일: '게시/판본/MX/video.mp4', 글: '게시/판본/MX/글.json', 검수: 통과() } } },
    판: [{ 계정: 'lab-mx-youtube', 시각: '2026-11-12T13:00:00-06:00', 파일: '판본/MX/video.mp4', 돌림: true, 지문: booked }] },
  { 판: [{ 계정: 'lab-mx-youtube', 상태: '승인 대기', 방법: '작업실', 작업: 'job-mx', 시각: '2026-11-12T19:00:00.000Z', ...줄 }] }, base);
  const cache = path.join(repo, '서버.json');
  const 서버 = (job) => fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-11-11T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [],
    jobs: [{ id: 'job-mx', channelId: 'x', scheduledAt: '2026-11-12T19:00:00Z', ...job }] }));
  const 큐 = (...more) => 돌림큐(base, ['--오늘', '2026-11-11', '--일수', '6', '--알림', ...more]);
  // 가) 판본 그대로 — 조용하다
  쓰기({});
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
  // 나) 등록 뒤 판본 영상을 다시 굽고 검수를 다시 받았다 — 줄에 지문이 없어도 판의 지문으로 견주어 알리고, 작업실로 거두는 길을 말한다
  fs.writeFileSync(video, 'mx-2');
  쓰기({});
  const b = 큐();
  assert.match(b.out, /! 걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube · LAB_작업실판 · 공개 2026-11-12\(현지 날짜, 한국 11-13 04:00\) — 판본 MX: 건 뒤에 판본 영상을 다시 구웠다\(걸린 영상은 옛 판\)\. 작업실 판이다 — 공개 전에 운영 사본의 「작업실예약\.js 취소 <편>」로 거두고/);
  assert.doesNotMatch(b.out, /게시장부 끝 --상태 실패/, '작업실 판에는 플랫폼 예약을 내리는 길을 말하지 않는다');
  // 다) 서버가 검토 대기 예약으로 본다 — 그대로 알린다. 서버가 이미 게시로 본 판은 조용하다
  서버({ status: 'scheduled', reviewWaiting: true });
  assert.match(큐('--서버캐시', cache).out, /걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube/);
  서버({ status: 'published', publicationUrl: 'https://www.youtube.com/shorts/abc' });
  assert.doesNotMatch(큐('--서버캐시', cache).out, /걸린 돌림 판/);
  // r3 GA4: 대표 줄은 서버에서 취소됐고 앞선 작업실 줄이 옛 영상으로 걸려 있다 — 되살린 그 줄의 지문으로 견줘 알린다
  const 앞선 = (지문) => {
    쓰기({});
    const f = path.join(dir, '게시결과.json'), 결과 = JSON.parse(fs.readFileSync(f, 'utf8'));
    결과.판.unshift({ ...결과.판[0], 상태: '예약됨', 작업: 'job-old', 지문 });
    Object.assign(결과.판[1], { 상태: '예약됨', 지문: sha(video) });
    fs.writeFileSync(f, JSON.stringify(결과));
    const at = { channelId: 'x', scheduledAt: '2026-11-12T19:00:00Z' };
    fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-11-11T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [],
      jobs: [{ id: 'job-old', status: 'scheduled', ...at }, { id: 'job-mx', status: 'cancelled', ...at }] }));
    return 큐('--서버캐시', cache).out;
  };
  assert.match(앞선(booked), /걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube[^\n]*작업실 판이다/);
  assert.doesNotMatch(앞선(sha(video)), /걸린 돌림 판/);
  // 라) 새 등록이 줄에 올린 영상 지문을 적었으면 그것이 먼저다 — 지금 판본과 같으면 조용하다(판의 옛 지문은 보지 않는다)
  쓰기({ 지문: sha(video) });
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
});

test('r5 GA4 · GA8: 미래 돌림 판에서 앞선 작업실 예약이 여럿 살아 있으면 대표로 되살린 줄만이 아니라 살아 있는 모든 예약의 판본을 견준다', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-여러예약-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  const dir = path.join(base, 'LAB_여러예약', '게시');
  fs.mkdirSync(path.join(dir, '판본', 'MX'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  const video = path.join(dir, '판본', 'MX', 'video.mp4'), text = path.join(dir, '판본', 'MX', '글.json');
  fs.writeFileSync(video, 'mx-1');
  fs.writeFileSync(text, '{"줄":[]}');
  const sha = (f) => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정('America/Mexico_City', { countryCode: 'MX' }) } }));
  const old = sha(video);
  fs.writeFileSync(video, 'mx-2');
  const now = sha(video);
  const 통과 = { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: now } };
  const 줄 = (작업, 상태, 지문) => ({ 계정: 'lab-mx-youtube', 방법: '작업실', 작업, 상태, 시각: '2026-11-12T19:00:00.000Z', ...(지문 ? { 지문 } : {}) });
  const 쓰기 = (bSha, cSha) => 편('LAB_여러예약', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '여러 예약',
    돌림: { 형식: '이야기', 판본: { MX: { 언어: 'es', 파일: '게시/판본/MX/video.mp4', 글: '게시/판본/MX/글.json', 검수: 통과 } } },
    판: [{ 계정: 'lab-mx-youtube', 시각: '2026-11-12T13:00:00-06:00', 파일: '판본/MX/video.mp4', 돌림: true, 지문: now }] },
  { 판: [줄('job-a', '예약됨', now), 줄('job-b', '예약됨', bSha), 줄('job-c', '예약됨', cSha), 줄('job-d', '보류', now)] }, base);
  const cache = path.join(repo, '서버.json');
  const at = { channelId: 'x', scheduledAt: '2026-11-12T19:00:00Z' };
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-11-11T02:00:00Z', channels: [{ id: 'x', platform: 'youtube' }], posts: [],
    jobs: [{ id: 'job-a', status: 'unknown', ...at }, { id: 'job-b', status: 'scheduled', ...at }, { id: 'job-c', status: 'scheduled', ...at }, { id: 'job-d', status: 'cancelled', ...at }] }));
  const 바뀜 = () => (돌림큐(base, ['--오늘', '2026-11-11', '--일수', '6', '--알림', '--서버캐시', cache]).out.match(/걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube/g) || []).length;
  // 대표로 되살린 B는 지금 판본이고, 뒤에 살아 있는 C만 옛 영상으로 걸려 있다 — C도 견줘 알린다
  쓰기(now, old);
  assert.equal(바뀜(), 1);
  // 둘 다 지금 판본이면 조용하다
  쓰기(now, now);
  assert.equal(바뀜(), 0);
  // 둘 다 옛 판본이어도 같은 경고는 한 번만 적는다
  쓰기(old, old);
  assert.equal(바뀜(), 1);
});

test('걸린(공개 전) 돌림 판의 게시글만 건 뒤에 고쳤으면 판본 검수가 다시 서도 경고가 남는다 — 걸 때 줄에 적은 게시글 지문과 견준다(11-11 밤 P1-팔1)', (t) => {
  const 장부 = require('../tools/게시장부.js');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-걸린글-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  const 편폴더 = path.join(base, 'LAB_걸린글');
  const dir = path.join(편폴더, '게시');
  fs.mkdirSync(path.join(dir, '판본', 'MX'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  const video = path.join(dir, '판본', 'MX', 'video.mp4'), text = path.join(dir, '판본', 'MX', '글.json'), 원고 = path.join(dir, '판본', 'MX', '원고_youtube.json');
  fs.writeFileSync(video, 'mx-1');
  fs.writeFileSync(text, '{"줄":[]}');
  const 원고쓰기 = (title) => fs.writeFileSync(원고, JSON.stringify({ brand: 'LAB', platform: 'youtube', language: 'es', title, caption: 'Una frase coreana para decir con calma.' }));
  원고쓰기('Di esto con calma');
  const sha = (f) => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정('America/Mexico_City', { countryCode: 'MX' }) } }));
  const 판 = { 계정: 'lab-mx-youtube', 시각: '2026-11-12T13:00:00-06:00', 파일: '게시/판본/MX/video.mp4', 원고: '게시/판본/MX/원고_youtube.json', 돌림: true, 지문: sha(video) };
  const 쓰기 = (줄) => 편('LAB_걸린글', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '걸린 글',
    돌림: { 형식: '이야기', 판본: { MX: { 언어: 'es', 파일: '게시/판본/MX/video.mp4', 글: '게시/판본/MX/글.json', 원고: { youtube: '게시/판본/MX/원고_youtube.json' },
      검수: { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) } } } } },
    판: [판] }, { 판: [줄] }, base);
  쓰기({ 계정: 'lab-mx-youtube', 상태: '실패' }); // 준비.json부터 있어야 게시글을 읽는다
  const 걸때 = 장부.postTextSha(편폴더, 'lab-mx-youtube');
  assert.match(걸때, /^[0-9a-f]{64}$/);
  const 걸린줄 = (extra = {}) => ({ 계정: 'lab-mx-youtube', 상태: '예약됨', 시각: 판.시각, 지문: 판.지문, 게시글지문: 걸때, ...extra });
  const 큐 = () => 돌림큐(base, ['--오늘', '2026-11-11', '--일수', '6', '--알림']);
  쓰기(걸린줄());
  assert.doesNotMatch(큐().out, /걸린 돌림 판/, '게시글이 걸 때 그대로');
  // 건 뒤 제목만 고쳤다 — 판본 검수(뜻 · 글자)는 서 있고 영상도 그대로다. 고치기 전에는 여기서 경고가 없었다
  원고쓰기('Dilo con calma');
  const r = 큐();
  assert.match(r.out, /! 걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube · LAB_걸린글 · 공개 2026-11-12\(현지 날짜, 한국 11-13 04:00\) — 판본 MX: 건 뒤에 게시글\(제목 · 본문 · 댓글\)을 고쳤다\(예약에는 옛 글이 걸려 있다\)/);
  // 걸 때 지문을 안 적은 옛 줄 · 이미 나간 판은 조용하다
  쓰기(걸린줄({ 게시글지문: undefined }));
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
  쓰기(걸린줄({ 상태: '게시됨' }));
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
});

test('걸린 돌림 판의 게시글 지문은 그 계정 판의 글만 읽는다 — 다른 판 원고가 안 읽혀도 조용하고, 제 원고를 못 읽으면 「걸린 뒤 바뀜」(내리는 걸음)이 아닌 다른 줄로 파일 이름과 함께 알린다(다시 검수 3 P1-지1)', (t) => {
  const 장부 = require('../tools/게시장부.js');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-못읽음-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  const 편폴더 = path.join(base, 'LAB_못읽음');
  const dir = path.join(편폴더, '게시');
  fs.mkdirSync(path.join(dir, '판본', 'MX'), { recursive: true });
  fs.mkdirSync(path.join(dir, '판본', 'US'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  const video = path.join(dir, '판본', 'MX', 'video.mp4'), text = path.join(dir, '판본', 'MX', '글.json'), 원고 = path.join(dir, '판본', 'MX', '원고_youtube.json');
  const 남의원고 = path.join(dir, '판본', 'US', '원고_youtube.json');
  fs.writeFileSync(video, 'mx-1');
  fs.writeFileSync(path.join(dir, '판본', 'US', 'video.mp4'), 'us-1');
  fs.writeFileSync(text, '{"줄":[]}');
  const 좋은 = JSON.stringify({ brand: 'LAB', platform: 'youtube', language: 'es', title: 'Di esto con calma', caption: 'Una frase coreana para decir con calma.' });
  fs.writeFileSync(원고, 좋은);
  fs.writeFileSync(남의원고, JSON.stringify({ brand: 'LAB', platform: 'youtube', language: 'en', title: 'Say it calmly', caption: 'A Korean line to say calmly.' }));
  const sha = (f) => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정('America/Mexico_City', { countryCode: 'MX' }), 'lab-us-youtube': 나라계정('America/New_York', { countryCode: 'US' }) } }));
  const 판 = { 계정: 'lab-mx-youtube', 시각: '2026-11-12T13:00:00-06:00', 파일: '게시/판본/MX/video.mp4', 원고: '게시/판본/MX/원고_youtube.json', 돌림: true, 지문: sha(video) };
  // 이미 나간 다른 판(미국판) — 같은 편의 준비.json에 남아 있다
  const 남의판 = { 계정: 'lab-us-youtube', 시각: '2026-11-09T13:00:00-05:00', 파일: '게시/판본/US/video.mp4', 원고: '게시/판본/US/원고_youtube.json', 돌림: true };
  let 판본원고 = { 원고: { youtube: '게시/판본/MX/원고_youtube.json' } };
  const 쓰기 = (줄) => 편('LAB_못읽음', { 브랜드: 'LAB', 슬롯: '2026-11-02', 성격: '상시', 제목: '못 읽는 원고',
    돌림: { 형식: '이야기', 판본: { MX: { 언어: 'es', 파일: '게시/판본/MX/video.mp4', 글: '게시/판본/MX/글.json', ...판본원고,
      검수: { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) } } } } },
    판: [남의판, 판] }, { 판: [{ 계정: 'lab-us-youtube', 상태: '게시됨', 시각: 남의판.시각 }, 줄] }, base);
  쓰기({ 계정: 'lab-mx-youtube', 상태: '실패' });
  const 걸때 = 장부.postTextSha(편폴더, 'lab-mx-youtube');
  const 걸린줄 = { 계정: 'lab-mx-youtube', 상태: '예약됨', 시각: 판.시각, 지문: 판.지문, 게시글지문: 걸때 };
  쓰기(걸린줄);
  const 큐 = () => 돌림큐(base, ['--오늘', '2026-11-11', '--일수', '6', '--알림']);
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
  // 가) 이미 나간 다른 판의 원고에 병합 충돌 표식 한 줄 — 걸린 멕시코판의 글은 그대로다. 고치기 전에는 「걸린 뒤 바뀜 … 예약을 내리고」가 떴다(헛내림)
  const 깨진 = (s) => `<<<<<<< HEAD\n${s}`;
  fs.writeFileSync(남의원고, 깨진(fs.readFileSync(남의원고, 'utf8')));
  assert.equal(장부.postTextSha(편폴더, 'lab-mx-youtube'), 걸때, '다른 판 원고가 안 읽혀도 이 판의 지문은 읽힌다');
  assert.doesNotMatch(큐().out, /걸린 돌림 판/, '다른 판 원고가 안 읽히는 것은 이 판의 일이 아니다');
  // 나) 걸린 판 제 원고가 안 읽힌다 — 견줄 수 없다는 줄이 따로 뜨고(못 읽은 파일 이름), 「걸린 뒤 바뀜」 · 「예약을 내리고」는 뜨지 않는다
  fs.writeFileSync(원고, 깨진(좋은));
  // 나-1) 판본 「원고」 지도에 든 원고 — 판본 상태(원고 고칠 것)가 먼저 못 읽는다: 고치기 전에는 이것도 「걸린 뒤 바뀜 … 예약을 내리고」였다
  const s = 큐();
  assert.match(s.out, /! 걸린 돌림 판의 판본 상태를 읽지 못함: lab-mx-youtube · LAB_못읽음 · 공개 2026-11-12\(현지 날짜, 한국 11-13 04:00\) — 판본 MX: 원고 고칠 것 — youtube: 원고를 못 읽는다\(게시\/판본\/MX\/원고_youtube\.json\)\. 예약은 내리지 않는다/);
  assert.doesNotMatch(s.out, /판본이 걸린 뒤 바뀜:/);
  assert.doesNotMatch(s.out, /예약을 내리고/);
  // 나-2) 판에만 적힌 원고(판본 지도에 없음) — 판본 상태는 서 있고 게시글 지문 견줌이 못 읽는다
  판본원고 = {};
  쓰기(걸린줄);
  const r = 큐();
  assert.match(r.out, /! 걸린 돌림 판의 게시글을 읽지 못함: lab-mx-youtube · LAB_못읽음 · 공개 2026-11-12\(현지 날짜, 한국 11-13 04:00\) — 판본 MX: 건 뒤의 게시글을 읽지 못해 걸 때 글과 견줄 수 없다\(못 읽은 파일 게시\/판본\/MX\/원고_youtube\.json — /);
  assert.match(r.out, /예약은 내리지 않는다 — 게시\/판본\/MX\/원고_youtube\.json을\(를\) 읽히게 고친 뒤/);
  assert.doesNotMatch(r.out, /판본이 걸린 뒤 바뀜:/);
  assert.doesNotMatch(r.out, /예약을 내리고/);
  assert.doesNotMatch(r.sent, /걸린 돌림 판/, '텔레그램에는 넣지 않는다');
  // 다) 읽히게 고치면 조용하고, 읽힌 글이 걸 때와 다르면 그때 「걸린 뒤 바뀜」이다
  fs.writeFileSync(원고, 좋은);
  assert.doesNotMatch(큐().out, /걸린 돌림 판/);
  fs.writeFileSync(원고, 좋은.replace('Di esto', 'Dilo'));
  assert.match(큐().out, /! 걸린 돌림 판의 판본이 걸린 뒤 바뀜: lab-mx-youtube .*건 뒤에 게시글\(제목 · 본문 · 댓글\)을 고쳤다/);
});

// 서버는 게시됨인데 게시결과에 주소가 없는 작업실 판(11-18 설계 검토 S1) — 「작업실 게시 주소」(③)가 막혔거나 안 돈 판을 알린다. 나간 지 2시간 안은 조용하다.
test('작업실 판이 서버에서 게시됐는데 게시결과에 주소가 없으면 2시간 뒤 경고한다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-주소없음-'));
  try {
    fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'synkbrief-instagram': { platform: 'instagram', handle: '@synkbrief' } } }));
    const cache = path.join(base, '서버.json');
    fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-11-18T03:00:00Z', channels: [{ id: 'ch-ig', platform: 'instagram', handle: 'synkbrief' }], posts: [], jobs: [
      { id: 'job-old', channelId: 'ch-ig', status: 'published', scheduledAt: '2026-11-17T12:00:00Z', publishedAt: '2026-11-17T12:01:00Z', publicationUrl: 'https://www.instagram.com/reel/DfzTnYHiUuc/' },
      { id: 'job-new', channelId: 'ch-ig', status: 'published', scheduledAt: '2026-11-18T02:30:00Z', publishedAt: '2026-11-18T02:31:00Z', publicationUrl: 'https://www.instagram.com/reel/DfzTodaDVOe/' },
      { id: 'job-done', channelId: 'ch-ig', status: 'published', scheduledAt: '2026-11-16T12:00:00Z', publishedAt: '2026-11-16T12:01:00Z', publicationUrl: 'https://www.instagram.com/reel/DfuKEM-kZ2H/' }] }));
    const plate = (name, 슬롯, 작업, extra = {}) => 편(name, { 브랜드: 'synkbrief', 슬롯, 성격: '상시', 제목: name, 판: [{ 계정: 'synkbrief-instagram', 시각: `${슬롯}T21:00+09:00` }] },
      { 판: [{ 계정: 'synkbrief-instagram', 상태: '승인 대기', 방법: '작업실', 작업, ...extra }] }, base);
    plate('sb-old', '2026-11-17', 'job-old');
    plate('sb-new', '2026-11-18', 'job-new');
    plate('sb-done', '2026-11-16', 'job-done', { 상태: '게시됨', 주소: 'https://www.instagram.com/reel/DfuKEM-kZ2H/' });
    const r = spawnSync(process.execPath, [tool, '--폴더', base, '--서버캐시', cache, '--지금', '2026-11-18T12:00+09:00', '--json'],
      { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태') } });
    assert.equal(r.status, 0, r.stderr);
    const warnings = JSON.parse(r.stdout).warnings.filter((w) => w.startsWith('서버는 게시됨인데'));
    assert.deepEqual(warnings, ['서버는 게시됨인데 게시결과에 주소가 없음: synkbrief-instagram · sb-old — node tools/작업실예약.js 게시주소로 까닭을 본다']);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// GPT 검수(게시성과예약큐경고-20261118) GA2 · GA4 — 게시 시각이 빈 게시됨 작업도 알리고, 텔레그램에서는 주소 누락을 한 줄로 묶어 다른 경고를 밀어내지 않는다
test('게시 시각이 빈 게시됨 작업도 주소 누락을 알리고, --알림은 주소 누락을 한 줄로 묶어 다른 경고를 여덟 줄 밖으로 밀어내지 않는다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-주소묶음-'));
  try {
    fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'synkbrief-instagram': { platform: 'instagram', handle: '@synkbrief' } } }));
    const jobs = [];
    const plate = (name, 슬롯, 작업, 상태 = '승인 대기') => 편(name, { 브랜드: 'synkbrief', 슬롯, 성격: '상시', 제목: name, 판: [{ 계정: 'synkbrief-instagram', 시각: `${슬롯}T21:00+09:00` }] },
      { 판: [{ 계정: 'synkbrief-instagram', 상태, 방법: '작업실', 작업 }] }, base);
    // job-0은 예약 시각은 오래됐지만 서버가 30분 전에 게시로 고쳤다(updatedAt) — 아직 2시간 안이라 알리지 않아야 한다(다시 검수 GA2)
    for (let i = 0; i < 9; i += 1) {
      jobs.push({ id: `job-${i}`, channelId: 'ch-ig', status: 'published', scheduledAt: '2026-11-17T12:00:00Z', publishedAt: null, updatedAt: i === 0 ? '2026-11-18T02:30:00Z' : '2026-11-17T12:01:00Z', publicationUrl: `https://www.instagram.com/reel/DfNULLPUB00${i}/` });
      plate(`sb-null-${i}`, '2026-11-17', `job-${i}`);
    }
    plate('sb-gone', '2026-11-19', 'job-없음', '예약됨');
    const cache = path.join(base, '서버.json');
    fs.writeFileSync(cache, JSON.stringify({ checkedAt: '2026-11-18T03:00:00Z', channels: [{ id: 'ch-ig', platform: 'instagram', handle: 'synkbrief' }], posts: [], jobs }));
    const sent = path.join(base, '보낸글.txt');
    const r = spawnSync(process.execPath, [tool, '--폴더', base, '--서버캐시', cache, '--지금', '2026-11-18T12:00+09:00', '--json', '--알림'],
      { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태'), SYNK_HERMES_EXE: 'file:' + sent } });
    assert.equal(r.status, 0, r.stderr);
    const addr = JSON.parse(r.stdout).warnings.filter((w) => w.startsWith('서버는 게시됨인데'));
    assert.equal(addr.length, 8, 'publishedAt이 비어도 updatedAt으로 2시간을 잰다');
    assert.ok(!addr.some((w) => w.includes('sb-null-0')), '예약 시각이 아니라 updatedAt으로 잰다 — 30분 전에 나간 판은 아직 알리지 않는다');
    const text = fs.readFileSync(sent, 'utf8');
    assert.match(text, /예약됨인데 서버에 없음: synkbrief-instagram · sb-gone/, '다른 경고가 밀려나지 않는다');
    assert.equal((text.match(/서버는 게시됨인데/g) || []).length, 1, '주소 누락은 한 줄로');
    assert.match(text, /주소가 없음: 8판\(synkbrief-instagram · sb-null-1 \/ synkbrief-instagram · sb-null-2 \/ synkbrief-instagram · sb-null-3 외\)/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('12-07 v2 확인 검수 GD1 · GD2 — 자정 넘긴 판(울란바토르 00:10)은 걸린 판 · 안 건 판 모두 T.slotAt(돌아서 · 열린칸만)과 같은 앞 날 20:00 칸에 든다', () => {
  const T = require('../tools/lib/계정시간.js');
  const base = path.join(매일, '자정넘김');
  fs.mkdirSync(base, { recursive: true });
  const 몽골 = { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', timeZone: 'Asia/Ulaanbaatar', rotationSeed: true,
    dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' };
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-instagram': 몽골 } }));
  const 판 = (slot, 시각) => ({ 브랜드: 'LAB', 슬롯: slot, 성격: '상시', 제목: `자정 ${시각}`, 판: [{ 계정: 'lab-instagram', 시각 }] });
  // 한국 01:10 = 울란바토르 00:10 — 그 현지 날짜의 12:00 칸(11시간 50분 뒤)이 아니라 앞 날 20:00 칸(4시간 10분 전)
  편('mn-걸림', 판('2026-12-07', '2026-12-08T01:10:00+09:00'), 결과([['lab-instagram', '예약됨']]), base);
  편('mn-안건', 판('2026-12-08', '2026-12-09T01:10:00+09:00'), 결과([['lab-instagram', '승인 대기']]), base);
  for (const [시각, day] of [['2026-12-08T01:10:00+09:00', '2026-12-07'], ['2026-12-09T01:10:00+09:00', '2026-12-08']]) {
    const at = T.slotAt(시각, 몽골, { 돌아서: true, 열린칸만: true });
    assert.deepEqual([at.day, at.slot.time, at.rawTime], [day, '20:00', '00:10']);
  }
  const r = 매일큐(base, ['--오늘', '2026-12-06']);
  const 끝칸 = r.accounts.find((x) => x.account === 'lab-instagram');
  const 앞칸 = r.accounts.find((x) => x.account === 'lab-instagram 이야기');
  assert.deepEqual(끝칸.byDay['2026-12-07'].map((p) => p.folder), ['mn-걸림'], '걸린 판은 앞 날 20:00 칸');
  assert.deepEqual(끝칸.byDay['2026-12-08'].map((p) => p.folder), ['mn-안건'], '안 건 판도 같은 셈');
  assert.deepEqual([...(앞칸?.byDay['2026-12-08'] || []), ...(앞칸?.byDay['2026-12-09'] || [])], [], '그 현지 날짜의 12:00 이야기 칸에 들지 않는다');
  assert.deepEqual(끝칸.byDay['2026-12-09'] || [], []);
});

test('⑦ 예약큐 AI 표시 재차단(r2 A1 · A3 · CA1 · GA3 · GA4): 구판 API 누락 · 신판 틱톡 누락/false 오기재 · 전체 판 날짜 유지 · 기게시 원고 오류 격리 · 대기 판 원고 오류 fail-closed', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-AI표시-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = path.join(repo, 'docs', '마케팅');
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-facebook': { brand: 'LAB', platform: 'facebook' },
    'lab-tiktok': { brand: 'LAB', platform: 'tiktok' },
    'lab-youtube': { brand: 'LAB', platform: 'youtube' },
  } }));
  const makeEp = (name, prep, postRes = null, extraFiles = {}) => {
    const ep = path.join(base, name);
    fs.mkdirSync(path.join(ep, '게시', '01'), { recursive: true });
    const vf = path.join(ep, '게시', '01', 'video.mp4');
    fs.writeFileSync(vf, 'video-bytes');
    const st = fs.statSync(vf);
    const rel = `docs/마케팅/${name}/게시/01/video.mp4`;
    const fullPrep = {
      ...prep,
      검사: {
        결과: '통과',
        파일: [{ 경로: rel, 판: prep.판.map((p) => p.계정), 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(), sha256: '1'.repeat(64), 오디오비트레이트: [{ channels: 2, actualBps: 333421 }] }],
      },
    };
    for (const [k, v] of Object.entries(extraFiles)) {
      fs.mkdirSync(path.dirname(path.join(ep, k)), { recursive: true });
      fs.writeFileSync(path.join(ep, k), v);
    }
    편(name, fullPrep, postRes, base);
  };

  // 1. A1-① · GA3: 2026-12-08 구판 페이스북 판에서 검사 통과 후 AI표시를 삭제(null)해도 고칠 것으로 차단한다
  makeEp('LAB_구판페북누락_20261208', {
    브랜드: 'LAB', 슬롯: '2026-12-08', 성격: '상시', 제목: '구판 페북 누락',
    판: [{ 계정: 'lab-facebook', 시각: '2026-12-08T14:00:00+09:00', 파일: '게시/01/video.mp4' }],
  });
  // 2. CA1: 2026-12-09 신판 오팔린실사 편에서 틱톡 AI표시 누락을 고칠 것으로 차단한다
  makeEp('LAB_오팔린신판_mn_20261209', {
    브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09', 성격: '상시', 제목: '오팔린 신판',
    판: [
      { 계정: 'lab-tiktok', 시각: '2026-12-09T14:00:00+09:00', 파일: '게시/01/video.mp4' },
      { 계정: 'lab-youtube', 시각: '2026-12-09T14:00:00+09:00', 파일: '게시/01/video.mp4', AI표시: true },
    ],
  });
  // 2-2. GA5(r3): 유튜브 AI표시: false 오기재 단독 편도 독립적으로 고칠 것 차단과 사유를 검증한다
  makeEp('LAB_오팔린오기재단독_mn_20261209', {
    브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09', 성격: '상시', 제목: '오팔린 오기재 단독',
    판: [
      { 계정: 'lab-youtube', 시각: '2026-12-09T14:00:00+09:00', 파일: '게시/01/video.mp4', AI표시: false },
    ],
  });
  // 3. A1-②: 날짜 없는 폴더에서 12-09 판은 이미 게시되고 12-08 틱톡 판만 대기 중이어도 전체 판 시각(12-09)을 유지해 틱톡 누락을 차단한다
  makeEp('LAB_혼합시각', {
    브랜드: 'LAB', 성격: '상시', 제목: '혼합 시각',
    판: [
      { 계정: 'lab-youtube', 시각: '2026-12-09T14:00:00+09:00', 파일: '게시/01/video.mp4', AI표시: true },
      { 계정: 'lab-tiktok', 시각: '2026-12-08T14:00:00+09:00', 파일: '게시/01/video.mp4' },
    ],
  }, { 판: [{ 계정: 'lab-youtube', 상태: '게시됨' }] });
  // 4. GA4: 이미 게시된 유튜브 판의 원고.json이 깨져 있어도 대기 중인 페이스북 판의 AI표시 누락을 정상 차단한다
  makeEp('LAB_기게시원고깨짐_20261209', {
    브랜드: 'LAB', 슬롯: '2026-12-09', 성격: '상시', 제목: '기게시 깨짐',
    판: [
      { 계정: 'lab-youtube', 시각: '2026-12-09T14:00:00+09:00', 파일: '게시/01/video.mp4', 원고: '게시/01/broken_yt.json', AI표시: true },
      { 계정: 'lab-facebook', 시각: '2026-12-09T14:00:00+09:00', 파일: '게시/01/video.mp4' },
    ],
  }, { 판: [{ 계정: 'lab-youtube', 상태: '게시됨' }] }, { '게시/01/broken_yt.json': '{not-json' });
  // 5. CA1 · GA4: 대기 판의 원고.json 자체가 깨져 있으면 예외를 삼키지 않고 fail-closed(「다시 검사」)로 알린다
  makeEp('LAB_대기원고깨짐_20261209', {
    브랜드: 'LAB', 슬롯: '2026-12-09', 성격: '상시', 제목: '대기 깨짐',
    판: [{ 계정: 'lab-tiktok', 시각: '2026-12-09T14:00:00+09:00', 파일: '게시/01/video.mp4', 원고: '게시/01/broken_tt.json', AI표시: true }],
  }, null, { '게시/01/broken_tt.json': '{broken' });

  // 6. 같은 편에서 서버가 취소한 판의 깨진 원고는 건너뛰고, 예약이 승인 대기로 바뀐 판의 AI 표시는 다시 검사한다.
  const 시각 = '2026-12-09T14:00:00+09:00';
  makeEp('LAB_서버대조_20261209', {
    브랜드: 'LAB', 슬롯: '2026-12-09', 판: [
      { 계정: 'lab-youtube', 시각, 파일: '게시/01/video.mp4', 원고: '게시/01/broken_yt.json' },
      { 계정: 'lab-facebook', 시각, 파일: '게시/01/video.mp4' },
    ],
  }, { 판: [
    { 계정: 'lab-youtube', 상태: '승인 대기', 방법: '작업실', 작업: 'withdrawn' },
    { 계정: 'lab-facebook', 상태: '예약됨', 방법: '작업실', 작업: 'waiting' },
  ] }, { '게시/01/broken_yt.json': '{broken' });
  const cache = path.join(base, '서버.json');
  fs.writeFileSync(cache, JSON.stringify({
    checkedAt: '2026-12-08T02:00:00Z', posts: [], channels: [{ id: 'yt', platform: 'youtube' }, { id: 'fb', platform: 'facebook' }],
    jobs: [
      { id: 'withdrawn', channelId: 'yt', status: 'cancelled', scheduledAt: 시각 },
      { id: 'waiting', channelId: 'fb', status: 'scheduled', reviewWaiting: true, scheduledAt: 시각 },
    ],
  }));
  const r = 돌리기(base, '--오늘', '2026-12-08', '--일수', '5', '--서버캐시', cache, '--json');
  assert.equal(r.status, 0, r.stderr);
  const byFolder = Object.fromEntries(JSON.parse(r.stdout).fix.map((x) => [x.folder, { check: x.check, why: x.checkWhy }]));
  assert.equal(byFolder.LAB_구판페북누락_20261208?.check, '고칠 것');
  assert.match(byFolder.LAB_구판페북누락_20261208?.why || '', /「AI표시」 칸이 없다/);
  assert.equal(byFolder.LAB_오팔린신판_mn_20261209?.check, '고칠 것');
  assert.match(byFolder.LAB_오팔린신판_mn_20261209?.why || '', /lab-tiktok/);
  assert.equal(byFolder.LAB_오팔린오기재단독_mn_20261209?.check, '고칠 것');
  assert.match(byFolder.LAB_오팔린오기재단독_mn_20261209?.why || '', /lab-youtube.*「AI표시」가 false지만 AI 생성 근거/);
  assert.equal(byFolder.LAB_혼합시각?.check, '고칠 것');
  assert.match(byFolder.LAB_혼합시각?.why || '', /lab-tiktok/);
  assert.equal(byFolder.LAB_기게시원고깨짐_20261209?.check, '고칠 것');
  assert.match(byFolder.LAB_기게시원고깨짐_20261209?.why || '', /lab-facebook/);
  assert.equal(byFolder.LAB_대기원고깨짐_20261209?.check, '다시 검사');
  assert.match(byFolder.LAB_대기원고깨짐_20261209?.why || '', /AI 표시 재검사 실패/);
  assert.equal(byFolder.LAB_서버대조_20261209?.check, '고칠 것');
  assert.match(byFolder.LAB_서버대조_20261209?.why || '', /lab-facebook/);
  // r2 CA5: 서버가 취소한 lab-youtube 판은 관문 대상에서 실제로 빠졌다.
  assert.doesNotMatch(byFolder.LAB_서버대조_20261209?.why || '', /lab-youtube/);
});

test('12-09 핵심 등급 GF8 · GF9 — 일부 칸만 빈 날은 그날 요일의 실제 형식 이름을, --계정표는 요일별 형식 목록을 보인다', () => {
  const base = path.join(매일, '요일형식');
  fs.mkdirSync(base, { recursive: true });
  const 몽골 = { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', timeZone: 'Asia/Ulaanbaatar', rotationSeed: true,
    dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '참여그래픽', '이야기'],
    dailyWeekdayFormats: { tue: ['손글씨이름', 'PULSE실사', '댓글참여'], thu: ['손글씨이름', 'PULSE실사', '댓글참여'], sat: ['손글씨이름', 'PULSE실사', '댓글참여'] } };
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-instagram': 몽골 } }));
  const 판 = (slot, 시각) => ({ 브랜드: 'LAB', 슬롯: slot, 성격: '상시', 제목: `몽골 ${slot} ${시각}`, 판: [{ 계정: 'lab-instagram', 시각: `${slot}T${시각}+09:00` }] });
  const 걸림 = 결과([['lab-instagram', '예약됨']]);
  // 화(12-15) · 수(12-16) 08:00 손글씨이름 칸만 채운다
  편('mn-15-아침', 판('2026-12-15', '09:00'), 걸림, base);
  편('mn-16-아침', 판('2026-12-16', '09:00'), 걸림, base);
  const out = spawnSync(process.execPath, [tool, '--폴더', base, '--오늘', '2026-12-14'], { encoding: 'utf8' }).stdout;
  assert.match(out, /12-15 lab-instagram 13시\(PULSE실사\) 만든 편 없음, lab-instagram\(댓글참여\) 만든 편 없음/, out);
  assert.match(out, /12-16 lab-instagram 13시\(참여그래픽\) 만든 편 없음, lab-instagram\(이야기\) 만든 편 없음/, out);
  assert.doesNotMatch(out, /손글씨이름\(손글씨이름\)/, '칸 이름이 이미 형식이면 덧붙이지 않는다');
  const table = spawnSync(process.execPath, [tool, '--폴더', base, '--계정표'], { encoding: 'utf8' }).stdout;
  assert.match(table, /하루 3편\(08:00 손글씨이름 · 13:00 참여그래픽\(월·수·금·일\)\/PULSE실사\(화·목·토\) · 20:00 이야기\(월·수·금·일\)\/댓글참여\(화·목·토\) Asia\/Ulaanbaatar/, table);
});
