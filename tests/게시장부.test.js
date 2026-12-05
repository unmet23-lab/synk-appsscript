'use strict';
// 게시 장부 잠금(tools/게시장부.js — 2026-11-10 LAB 하루 두 편 설계 4). 임시 폴더의 가짜 편 · 원장만 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

// TEMP가 작업본 안이면 게시장부의 기본 경로가 운영 장부가 된다. 실제 경로의 모든 .git을 벗어난 뒤 마당을 만든다.
function 시험자리만들기(temp) {
  let parent = fs.realpathSync.native(temp);
  for (let dir = parent; ; dir = path.dirname(dir)) {
    const up = path.dirname(dir);
    if (fs.lstatSync(path.join(dir, '.git'), { throwIfNoEntry: false })) {
      if (up === dir) throw new Error('게시장부 시험에 쓸 Git 작업본 밖 임시 폴더가 필요합니다.');
      parent = up;
    }
    if (up === dir) break;
  }
  return fs.mkdtempSync(path.join(parent, '게시장부-시험-'));
}
const 시험자리 = 시험자리만들기(os.tmpdir());
test.after(() => fs.rmSync(시험자리, { recursive: true, force: true }));
// 걸기가 판본 검수를 볼 때 tools/돌림표.js가 영상 지문 곳간을 읽는다 — 이 PC의 실제 곳간(%LOCALAPPDATA%/synk/돌림표) 대신 빈 임시 폴더로
process.env.SYNK_ROTATION_DIR = fs.mkdtempSync(path.join(시험자리, '게시장부-곳간-'));
const 원장부 = require('../tools/게시장부.js');

// 판 시각은 2026-11-20부터로 못 박혀 있는데, 걸기 · 끝 · 풀기는 「지금」을 안 받으면 실제 시계를 쓰고 칸 장부를 쓸 때 14일 지난 줄을 지운다(KEEP_DAYS).
// 실제 시계에 맡겼더니 12-05(UTC)부터 11-20 칸이 시험 도중에 지워져 두 시험이 깨졌다. 「지금」을 안 준 호출에는 이 파일의 11-15에서 1초씩 흐르는
// 시각을 준다. 「지금」을 직접 준 호출은 그대로다.
let 흐른시각 = Date.parse('2026-11-15T14:00:00+09:00');
const 지금주기 = (fn) => (o) => fn({ now: (흐른시각 += 1000), ...o });
const 장부 = { ...원장부, claim: 지금주기(원장부.claim), finish: 지금주기(원장부.finish), release: 지금주기(원장부.release) };

const 지문 = (s) => crypto.createHash('sha256').update(s).digest('hex');
// 돌림 판은 그 계정 판본의 검수가 서 있어야 걸린다(11-11 밤) — 뜻 검수 지문 = 글.json, 글자 검수 지문 = 영상
const 판본TH = (글, 영상) => ({ TH: { 언어: 'th', 파일: '게시/판본/TH/video.mp4', 글: '게시/판본/TH/글.json', 검수: { 뜻: { 결과: '통과', 지문: 지문(글) }, 글자: { 결과: '통과', 지문: 지문(영상) } } } });

function 마당(parent = 시험자리) {
  const root = fs.mkdtempSync(path.join(parent, '게시장부-'));
  const accounts = { 'lab-th-youtube': { brand: 'LAB', platform: 'youtube', countryCode: 'TH', timeZone: 'Asia/Bangkok', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'] } };
  fs.writeFileSync(path.join(root, 'sns-계정.json'), JSON.stringify({ accounts }));
  const 편 = (name, time, body = 'video') => {
    const dir = path.join(root, name);
    fs.mkdirSync(path.join(dir, '게시', '판본', 'TH'), { recursive: true });
    const file = path.join(dir, '게시', '판본', 'TH', 'video.mp4');
    fs.writeFileSync(file, body);
    const 글 = JSON.stringify({ 줄: [name] });
    fs.writeFileSync(path.join(dir, '게시', '판본', 'TH', '글.json'), 글);
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본: 판본TH(글, body) },
      판: [{ 계정: 'lab-th-youtube', 파일: '게시/판본/TH/video.mp4', 시각: time, 돌림: true, 지문: 지문(body) }] }));
    return dir;
  };
  return { root, accounts, 편, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}
const 결과 = (dir) => JSON.parse(fs.readFileSync(path.join(dir, '게시', '게시결과.json'), 'utf8'));

test('걸기 → 끝: 거는 중을 적고 지문을 남기고, 예약됨으로 닫는다 · 이미 건 판은 다시 못 건다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const dir = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const now = Date.parse('2026-11-15T14:00:00+09:00');
  const c = 장부.claim({ dir, account: 'lab-th-youtube', method: 'ego', root: m.root, accounts: m.accounts, now });
  assert.equal(c.ok, true, c.why);
  assert.equal(결과(dir).판[0].상태, '거는 중');
  assert.match(결과(dir).판[0].지문, /^[0-9a-f]{64}$/);
  // 다른 회차가 곧바로 다시 걸면 막힌다
  const again = 장부.claim({ dir, account: 'lab-th-youtube', root: m.root, accounts: m.accounts, now: now + 60000 });
  assert.equal(again.ok, false);
  assert.match(again.why, /거는 중/);
  assert.equal(장부.pendingClaims(m.root).length, 1);
  assert.equal(장부.finish({ dir, account: 'lab-th-youtube', state: '예약됨', id: 'yt123', url: 'https://youtu.be/yt123', seen: '스튜디오 예약 목록 11-20 13:00' }).ok, true);
  const done = 결과(dir).판[0];
  assert.equal(done.상태, '예약됨');
  assert.equal(done.게시물ID, 'yt123');
  assert.equal(done.거는중, undefined);
  assert.equal(장부.claim({ dir, account: 'lab-th-youtube', root: m.root, accounts: m.accounts, now }).ok, false, '이미 예약됨');
  assert.equal(장부.pendingClaims(m.root).length, 0);
});

test('같은 계정 · 같은 현지 날짜 · 같은 칸에 다른 편이 걸려 있으면 막고, 지문이 다르면 막는다 · 풀기', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const b = m.편('LAB_나', '2026-11-20T13:00:00+07:00', 'other');
  const now = Date.parse('2026-11-15T14:00:00+09:00');
  assert.equal(장부.claim({ dir: a, account: 'lab-th-youtube', root: m.root, accounts: m.accounts, now }).ok, true);
  const clash = 장부.claim({ dir: b, account: 'lab-th-youtube', root: m.root, accounts: m.accounts, now });
  assert.equal(clash.ok, false);
  assert.match(clash.why, /같은 칸에 이미 LAB_가/);
  // 풀면 다른 편이 그 칸을 걸 수 있다
  assert.equal(장부.release({ dir: a, account: 'lab-th-youtube', why: '스튜디오 예약 목록에 없음' }).ok, true);
  assert.equal(장부.claim({ dir: b, account: 'lab-th-youtube', root: m.root, accounts: m.accounts, now }).ok, true);
  // 판 파일이 돌림표가 적은 지문과 다르면(검수 뒤 다시 렌더) 못 건다
  const c = m.편('LAB_다', '2026-11-21T13:00:00+07:00');
  fs.writeFileSync(path.join(c, '게시', '판본', 'TH', 'video.mp4'), 'rerendered');
  const changed = 장부.claim({ dir: c, account: 'lab-th-youtube', root: m.root, accounts: m.accounts, now });
  assert.equal(changed.ok, false);
  assert.match(changed.why, /지문과 다르다/);
});

// ── 11-10 Fable 검수 뒤 굳힌 것 ─────────────────────────────────────────────────────────────────────────
const A = 'lab-th-youtube';
const NOW = Date.parse('2026-11-15T14:00:00+09:00');
const 적기 = (dir, 줄) => fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: [줄] }, null, 2) + '\n');

test('끊긴 회차의 「거는 중」은 몇 시간이 지나도 덮지 않는다 — 예약 목록을 읽고 끝이나 풀기로 닫는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const dir = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  assert.equal(장부.claim({ dir, account: A, method: 'ego', root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  const first = 결과(dir).판[0].거는중;
  for (const 분 of [121, 60 * 24 * 3]) {
    const again = 장부.claim({ dir, account: A, method: 'ego', root: m.root, accounts: m.accounts, now: NOW + 분 * 60000 });
    assert.equal(again.ok, false, `${분}분 뒤에도 못 건다`);
    assert.match(again.why, /끊긴 회차의 「거는 중」/);
    assert.match(again.why, /예약 목록/);
  }
  assert.equal(결과(dir).판[0].거는중, first, '앞 회차가 적은 시각이 그대로다');
  // 예약 목록에서 걸린 것을 읽었으면 다시 올리지 않고 닫는다
  assert.equal(장부.finish({ dir, account: A, state: '예약됨', seen: '스튜디오 예약 목록 11-20 13:00' }).ok, true);
  assert.equal(결과(dir).판[0].상태, '예약됨');
  // 없었으면 풀고 다시 건다
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW + 5 * 3600000 }).ok, false);
  assert.equal(장부.release({ dir: b, account: A, why: '예약 목록에 없음' }).ok, true);
  assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW + 5 * 3600000 }).ok, true);
});

test('끝: 앞선 걸기와 이번에 읽은 증거가 있어야 하고, 게시됨은 되돌리지 않고, 예약됨 → 실패는 확인이 있어야 한다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const dir = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const 끝 = (o) => 장부.finish({ dir, account: A, ...o });
  // 걸지 않은 판
  assert.match(끝({ state: '예약됨', id: 'x' }).why, /앞선 「걸기」가 없다/);
  assert.match(끝({ state: '실패' }).why, /걸지 않은 판은 실패로 적지 않는다/);
  assert.equal(fs.existsSync(path.join(dir, '게시', '게시결과.json')), false, '아무 줄도 안 생긴다');
  assert.equal(장부.claim({ dir, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  // 증거 없이는 못 닫는다
  assert.match(끝({ state: '예약됨' }).why, /게시물ID · --주소 · --확인/);
  assert.equal(결과(dir).판[0].상태, '거는 중');
  assert.equal(끝({ state: '예약됨', id: 'yt1' }).ok, true);
  // 예약됨 → 실패는 확인이 있어야
  assert.match(끝({ state: '실패' }).why, /--확인/);
  assert.equal(결과(dir).판[0].상태, '예약됨');
  // 예약됨 → 게시됨, 그 뒤로는 다른 상태로 못 바꾼다
  assert.equal(끝({ state: '게시됨', url: 'https://youtu.be/yt1' }).ok, true);
  assert.equal(결과(dir).판[0].게시물ID, 'yt1', '앞서 적은 것은 남는다');
  for (const state of ['예약됨', '실패']) assert.match(끝({ state, seen: '무엇이든' }).why, /이미 게시됨/);
  assert.equal(결과(dir).판[0].상태, '게시됨');
  assert.equal(끝({ state: '게시됨' }).ok, false, '더할 증거가 없으면 그대로');
  assert.equal(끝({ state: '게시됨', seen: '공개 화면에서 읽음' }).ok, true);
  // 예약됨 → 실패(확인 있음) 뒤에는 그 칸이 풀려 다시 걸 수 있다
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  assert.equal(장부.finish({ dir: b, account: A, state: '예약됨', id: 'yt2' }).ok, true);
  assert.equal(장부.finish({ dir: b, account: A, state: '실패', seen: '예약 목록에 없음 · 올리기 오류 화면' }).ok, true);
  const c = m.편('LAB_다', '2026-11-21T13:00:00+07:00', 'c');
  assert.equal(장부.claim({ dir: c, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true, '실패한 판의 칸은 비어 있다');
});

test('작업실 길이 서버에 등록한 줄(승인 대기 · 확인 필요 + 작업 ID)은 그 칸과 그 판을 잡고 있다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T21:00:00+07:00');
  const b = m.편('LAB_나', '2026-11-20T21:00:00+07:00', 'b');
  for (const 상태 of ['승인 대기', '확인 필요']) {
    적기(a, { 계정: A, 상태, 시각: '2026-11-20T21:00:00+07:00', 방법: '작업실', 작업: 'job-1' });
    const other = 장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW });
    assert.equal(other.ok, false, 상태);
    assert.match(other.why, /같은 칸에 이미 LAB_가/);
    const same = 장부.claim({ dir: a, account: A, root: m.root, accounts: m.accounts, now: NOW });
    assert.equal(same.ok, false);
    assert.match(same.why, /작업실에 이미 등록된 판/);
    assert.match(장부.finish({ dir: a, account: A, state: '예약됨', id: 'x' }).why, /작업실예약\.js 상태/);
    assert.equal(결과(a).판[0].상태, 상태, '작업실 줄은 건드리지 않는다');
  }
  // 작업 ID가 없는 줄(등록 전 실패) · 놓침 · 취소됨은 칸을 잡지 않는다
  for (const 줄 of [{ 계정: A, 상태: '승인 대기' }, { 계정: A, 상태: '놓침', 작업: 'job-1' }, { 계정: A, 상태: '취소됨', 작업: 'job-1' }]) {
    적기(a, 줄);
    assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true, JSON.stringify(줄));
    assert.equal(장부.release({ dir: b, account: A, why: '시험' }).ok, true);
  }
});

test('닫힌 계정 · 닫힌 칸에는 걸지 않는다 — 안 연 계정(dailyFrom 미정 · 그 날짜 전)은 어느 판이든, 돌림 판은 그날 그 칸이 열려 있어야(11-11 P2-8)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const now = Date.parse('2026-11-15T14:00:00+09:00');
  const acc = m.accounts['lab-th-youtube'];
  const 걸기 = (dir) => 장부.claim({ dir, account: 'lab-th-youtube', root: m.root, accounts: m.accounts, now });
  const 손판 = (dir) => { const f = path.join(dir, '게시', '준비.json'); const p = JSON.parse(fs.readFileSync(f, 'utf8')); delete p.판[0].돌림; delete p.판[0].지문; fs.writeFileSync(f, JSON.stringify(p)); return dir; };
  // 아직 안 연 계정 — 돌림 판도 손으로 단 판도 못 건다
  acc.dailyFrom = '미정';
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  assert.match(걸기(a).why, /아직 안 연 계정이다\(원장 dailyFrom 「미정」\) — 닫힌 계정 · 칸에는 걸지 않는다/);
  assert.match(걸기(손판(m.편('LAB_손', '2026-11-20T13:00:00+07:00'))).why, /아직 안 연 계정/);
  assert.equal(fs.existsSync(path.join(a, '게시', '게시결과.json')), false, '거절된 걸기는 줄을 남기지 않는다');
  // 여는 날 전의 판
  acc.dailyFrom = '2026-11-21';
  assert.match(걸기(a).why, /이 계정은 현지 2026-11-21부터 연다\(이 판은 현지 2026-11-20\)/);
  // 열린 계정의 닫힌 칸(21:00 칸을 dailyFormatsFrom으로 닫아 둠) — 돌림 판은 못 걸고, 13:00 칸은 걸린다
  acc.dailyFrom = '2026-11-20';
  acc.dailyFormatsFrom = { 퀴즈: '미정' };
  const night = m.편('LAB_밤', '2026-11-20T21:00:00+07:00');
  assert.match(걸기(night).why, /현지 2026-11-20에 이 계정의 21:00 퀴즈 칸은 닫혀 있다/);
  assert.equal(걸기(a).ok, true);
  // 손으로 단 판은 닫힌 칸까지는 가리지 않는다(가장 가까운 칸으로 세는 판 — 칸 시각은 올리기 전 검사 ⑩-2가 본다)
  assert.equal(걸기(손판(m.편('LAB_손밤', '2026-11-21T21:00:00+07:00'))).ok, true);
  assert.equal(장부.closedCell({ platform: 'youtube' }, '2026-11-20T13:00:00+07:00', { rotation: true }), null, '칸이 없는 계정은 보지 않는다');
});

test('원장에 없는 계정은 칸을 셀 수 없어 걸지 않는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const dir = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const r = 장부.claim({ dir, account: A, root: m.root, accounts: {}, now: NOW });
  assert.equal(r.ok, false);
  assert.match(r.why, /원장/);
});

// 작업본 둘(14시 회차의 워크트리와 다른 사본)이 같은 칸 장부를 본다
function 두마당() {
  const one = 마당();
  const two = 마당();
  const registry = path.join(path.dirname(one.root), `칸-${path.basename(one.root)}.json`);
  const 둘다 = (name, time, body) => [one.편(name, time, body), two.편(name, time, body)];
  return { one, two, registry, 둘다, cleanup: () => { one.cleanup(); two.cleanup(); for (const f of [registry, `${registry}.lock`]) fs.rmSync(f, { force: true }); } };
}

test('다른 작업본이 건 판 · 같은 칸의 다른 편은 올라오기 전에도 막힌다 · 그 작업본에서 풀리면 열린다', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const [a1, a2] = w.둘다('LAB_가', '2026-11-20T13:00:00+07:00');
  const [, b2] = w.둘다('LAB_나', '2026-11-20T13:00:00+07:00', 'b');
  const [, c2] = w.둘다('LAB_다', '2026-11-21T13:00:00+07:00', 'c');
  assert.equal(장부.claim({ dir: a1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW, registry }).ok, true);
  // 두 번째 사본에는 게시결과가 없지만 같은 판 · 같은 칸의 다른 편 모두 막힌다
  const same = 장부.claim({ dir: a2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW, registry });
  assert.equal(same.ok, false);
  assert.match(same.why, /이 판이\(가\) 다른 작업본에서 거는 중/);
  const other = 장부.claim({ dir: b2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW, registry });
  assert.equal(other.ok, false);
  assert.match(other.why, /같은 칸의 LAB_가/);
  assert.equal(fs.existsSync(path.join(a2, '게시', '게시결과.json')), false);
  // 다른 칸은 걸린다
  assert.equal(장부.claim({ dir: c2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW, registry }).ok, true);
  // 걸던것은 다른 작업본의 것도 보인다
  const seen = 장부.pendingClaims(w.two.root, { registry });
  assert.deepEqual(seen.map((c) => c.piece).sort(), ['LAB_가', 'LAB_다']);
  assert.equal(seen.find((c) => c.piece === 'LAB_가').where, path.resolve(w.one.root));
  // 두 번째 사본에서 남의 걸린 줄은 못 푼다
  const no = 장부.release({ dir: a2, account: A, why: '시험', root: w.two.root, registry });
  assert.equal(no.ok, false);
  assert.match(no.why, /다른 작업본에서 거는 중/);
  // 첫 사본에서 예약됨으로 끝나면 계속 막히고, 상태가 따라온다
  assert.equal(장부.finish({ dir: a1, account: A, state: '예약됨', id: 'yt1', root: w.one.root, accounts: w.one.accounts, registry }).ok, true);
  assert.match(장부.claim({ dir: b2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW, registry }).why, /예약됨/);
  // 첫 사본에서 실패(확인)로 내리면 열린다
  assert.equal(장부.finish({ dir: a1, account: A, state: '실패', seen: '예약 목록에 없음', root: w.one.root, accounts: w.one.accounts, registry }).ok, true);
  assert.equal(장부.claim({ dir: b2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW, registry }).ok, true);
});

test('건 작업본이 사라졌으면 장부를 믿고 막는다 — 예약 목록을 읽고 풀기로 그 줄을 거둔 뒤에야 걸린다', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const [a1, a2] = w.둘다('LAB_가', '2026-11-20T13:00:00+07:00');
  assert.equal(장부.claim({ dir: a1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW, registry }).ok, true);
  fs.rmSync(w.one.root, { recursive: true, force: true }); // 끊긴 회차의 워크트리가 치워졌다
  const blocked = 장부.claim({ dir: a2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW + 86400000, registry });
  assert.equal(blocked.ok, false);
  assert.match(blocked.why, /읽을 수 없다/);
  assert.match(blocked.why, /풀기 LAB_가 lab-th-youtube/);
  const freed = 장부.release({ dir: a2, account: A, why: '스튜디오 예약 목록에 없음', root: w.two.root, registry });
  assert.equal(freed.ok, true);
  assert.match(freed.note, /다른 작업본이 남긴 장부 줄/);
  const 표 = JSON.parse(fs.readFileSync(registry, 'utf8'));
  assert.deepEqual(Object.keys(표.칸), []);
  assert.equal(표.풀림.at(-1).까닭, '스튜디오 예약 목록에 없음');
  assert.equal(장부.claim({ dir: a2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW + 86400000, registry }).ok, true);
  // 풀 것이 없으면 풀기는 그대로 거절
  const [, b2] = w.둘다('LAB_나', '2026-11-22T13:00:00+07:00', 'b');
  assert.match(장부.release({ dir: b2, account: A, why: '시험', root: w.two.root, registry }).why, /「거는 중」이 아니다/);
});

test('걸기가 거절되면 칸 장부에 줄이 남지 않는다(지문 · 앞선 줄)', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const 줄수 = () => (fs.existsSync(registry) ? Object.keys(JSON.parse(fs.readFileSync(registry, 'utf8')).칸).length : 0);
  const [a1] = w.둘다('LAB_가', '2026-11-20T13:00:00+07:00');
  fs.writeFileSync(path.join(a1, '게시', '판본', 'TH', 'video.mp4'), '다시 구움');
  assert.equal(장부.claim({ dir: a1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW, registry }).ok, false);
  assert.equal(줄수(), 0);
  const [b1] = w.둘다('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  적기(b1, { 계정: A, 상태: '승인 대기', 작업: 'job-9', 시각: '2026-11-21T13:00:00+07:00' });
  assert.equal(장부.claim({ dir: b1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW, registry }).ok, false);
  assert.equal(줄수(), 0);
});

// 명령으로 걸 때의 「지금」(시험용 --지금) — 판 시각(11-20~)이 지난 뒤에 이 시험을 돌려도 「지난 돌림 판」(P2-모4)으로 거절되지 않게 고정한다
const 그날 = '2026-11-15T14:00:00+09:00';
const 명령 = (root, ...args) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'tools', '게시장부.js'), ...args, '--폴더', root]);
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => resolve({ code, out }));
});

test('한꺼번에 여럿이 걸어도 하나만 걸린다 — 같은 판 여덟, 같은 칸의 다른 편 둘', async (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const rs = await Promise.all(Array.from({ length: 8 }, () => 명령(m.root, '걸기', a, A, '--방법', 'ego', '--지금', 그날)));
  assert.equal(rs.filter((r) => r.code === 0).length, 1, rs.map((r) => `${r.code}: ${r.out.trim()}`).join(' | '));
  assert.equal(결과(a).판.length, 1);
  for (let i = 0; i < 4; i += 1) {
    const b = m.편(`LAB_나${i}`, `2026-11-2${i + 1}T21:00:00+07:00`, `b${i}`);
    const c = m.편(`LAB_다${i}`, `2026-11-2${i + 1}T21:00:00+07:00`, `c${i}`);
    const pair = await Promise.all([명령(m.root, '걸기', b, A, '--지금', 그날), 명령(m.root, '걸기', c, A, '--지금', 그날)]);
    assert.equal(pair.filter((r) => r.code === 0).length, 1, pair.map((r) => `${r.code}: ${r.out.trim()}`).join(' | '));
  }
});

// ── 11-10 Fable 5.2 계획 검수 뒤 더한 것 — 첫 판 시험 · 한 계정의 여러 줄 · 표에 걸린 판 읽기 ──
test('첫 판 시험(postRouteVerified 「첫판」): 판 하나만 걸리고, 확인해 true로 바꾸면 다음 판이 걸린다 — 다른 작업본이 잡은 첫 판도 센다', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const trial = (m) => ({ [A]: { ...m.accounts[A], postRouteVerified: '첫판' } });
  const [a1] = w.둘다('LAB_가', '2026-11-20T13:00:00+07:00');
  const [b1, b2] = w.둘다('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  assert.equal(장부.claim({ dir: a1, account: A, root: w.one.root, accounts: trial(w.one), now: NOW, registry }).ok, true, '첫 판은 걸린다');
  const second = 장부.claim({ dir: b1, account: A, root: w.one.root, accounts: trial(w.one), now: NOW, registry });
  assert.equal(second.ok, false);
  assert.match(second.why, /첫 판 확인 전 계정/);
  assert.match(second.why, /LAB_가\(거는 중\)/);
  assert.equal(fs.existsSync(path.join(b1, '게시', '게시결과.json')), false, '거절된 판은 줄이 안 생긴다');
  assert.deepEqual(Object.values(JSON.parse(fs.readFileSync(registry, 'utf8')).칸).map((e) => e.편), ['LAB_가'], '표에도 첫 판만 남는다');
  // 다른 작업본에서 다른 날 판을 걸어도 막힌다(표의 줄로 안다)
  const other = 장부.claim({ dir: b2, account: A, root: w.two.root, accounts: trial(w.two), now: NOW, registry });
  assert.equal(other.ok, false);
  assert.match(other.why, /첫 판 확인 전 계정/);
  // 첫 판이 예약됨이어도 원장을 true로 바꾸기 전에는 그대로 막힌다
  assert.equal(장부.finish({ dir: a1, account: A, state: '예약됨', id: 'yt1', root: w.one.root, accounts: trial(w.one), registry }).ok, true);
  assert.match(장부.claim({ dir: b1, account: A, root: w.one.root, accounts: trial(w.one), now: NOW, registry }).why, /LAB_가\(예약됨\)/);
  // 예약 목록에서 확인하고 true로 바꾸면 걸린다
  const open = { [A]: { ...w.one.accounts[A], postRouteVerified: true } };
  assert.equal(장부.claim({ dir: b1, account: A, root: w.one.root, accounts: open, now: NOW, registry }).ok, true);
});

test('첫 판 시험: 첫 판이 실패로 닫히면 다른 판으로 다시 시험할 수 있다 · 씨앗 계정은 「첫판」 값이 있어도 막지 않는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const trial = { [A]: { ...m.accounts[A], postRouteVerified: '첫판' } };
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  assert.equal(장부.claim({ dir: a, account: A, root: m.root, accounts: trial, now: NOW }).ok, true);
  assert.equal(장부.finish({ dir: a, account: A, state: '실패', seen: '올리기 오류 화면 · 예약 목록에 없음', root: m.root, accounts: trial }).ok, true);
  assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts: trial, now: NOW }).ok, true, '실패한 첫 판은 세지 않는다');
  const c = m.편('LAB_다', '2026-11-22T13:00:00+07:00', 'c');
  assert.equal(장부.claim({ dir: c, account: A, root: m.root, accounts: trial, now: NOW }).ok, false);
  const seed = { [A]: { ...m.accounts[A], postRouteVerified: '첫판', rotationSeed: true } };
  assert.equal(장부.claim({ dir: c, account: A, root: m.root, accounts: seed, now: NOW }).ok, true);
});

test('한 계정에 줄이 여럿이면 잡고 있는 줄을 읽는다 — 취소된 작업 줄은 덮지 않고 새 줄을 더한다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const 취소 = { 계정: A, 상태: '취소됨', 방법: '작업실', 작업: 'job-1' };
  const 살아 = { 계정: A, 상태: '예약됨', 방법: '작업실', 작업: 'job-3' };
  // rowOf: 잡고 있는 마지막 줄 → 없으면 마지막 줄
  assert.equal(장부.rowOf([], A), null);
  assert.equal(장부.rowOf([{ 계정: '다른-계정', 상태: '예약됨' }], A), null);
  assert.equal(장부.rowOf([취소, { ...취소, 작업: 'job-2' }, 살아], A).작업, 'job-3');
  assert.equal(장부.rowOf([살아, { ...취소, 작업: 'job-4' }], A).작업, 'job-3', '뒤에 다른 작업의 취소 줄이 있어도 살아 있는 줄을 읽는다');
  assert.equal(장부.rowOf([취소, { 계정: A, 상태: '실패' }], A).상태, '실패');
  // 걸린 줄 뒤의 보류 · 지움(거둠)은 그 예약을 덮는다 — 11-09 「11월 14일까지 전부 삭제」 때 예약됨 뒤에 보류를 덧붙였다(11-11 Fable 5.2 검수 P1-2)
  assert.equal(장부.rowOf([취소, 살아, { 계정: A, 상태: '보류', 보류: '예약을 거뒀다' }], A).상태, '보류');
  assert.equal(장부.rowOf([살아, { 계정: A, 상태: '지움' }], A).상태, '지움');
  assert.equal(장부.rowOf([살아, { ...취소, 작업: 'job-3' }], A).상태, '취소됨', '바로 앞 걸린 줄과 같은 작업의 취소는 그 예약이 취소된 것');
  assert.equal(장부.rowOf([{ 계정: A, 상태: '보류' }, 살아], A).작업, 'job-3', '보류 뒤에 다시 건 줄은 걸린 줄');
  // 취소됨 줄만 있는 편: 걸기는 그 줄을 그대로 두고 새 줄을 더한다(작업 ID를 물려받지 않는다)
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  적기(a, 취소);
  assert.equal(장부.claim({ dir: a, account: A, method: 'ego', root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  let 판 = 결과(a).판;
  assert.equal(판.length, 2);
  assert.deepEqual(판[0], 취소);
  assert.equal(판[1].상태, '거는 중');
  assert.equal(판[1].작업, undefined);
  assert.equal(장부.finish({ dir: a, account: A, state: '예약됨', id: 'yt1', root: m.root, accounts: m.accounts }).ok, true);
  판 = 결과(a).판;
  assert.deepEqual(판.map((p) => p.상태), ['취소됨', '예약됨']);
  assert.match(장부.claim({ dir: a, account: A, root: m.root, accounts: m.accounts, now: NOW }).why, /이미 예약됨/);
  // 같은 칸의 다른 편도 뒤 줄(예약됨)을 보고 막힌다
  const b = m.편('LAB_나', '2026-11-20T13:00:00+07:00', 'b');
  assert.match(장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW }).why, /같은 칸에 이미 LAB_가\(예약됨\)/);
  // [예약됨, 취소됨(다른 작업)] 꼴도 예약됨으로 읽는다
  const c = m.편('LAB_다', '2026-11-22T13:00:00+07:00', 'c');
  fs.mkdirSync(path.join(c, '게시'), { recursive: true });
  fs.writeFileSync(path.join(c, '게시', '게시결과.json'), JSON.stringify({ 판: [{ ...살아, 시각: '2026-11-22T13:00:00+07:00' }, { ...취소, 작업: 'job-4' }] }));
  assert.match(장부.claim({ dir: c, account: A, root: m.root, accounts: m.accounts, now: NOW }).why, /이미 예약됨/);
});

test('표에 걸린 판 읽기(registryHolds): 걸린 줄 · 읽을 수 없는 작업본의 줄은 나오고, 풀린 줄은 빠진다', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const [a1] = w.둘다('LAB_가', '2026-11-20T13:00:00+07:00');
  const [b1] = w.둘다('LAB_나', '2026-11-21T21:00:00+07:00', 'b');
  assert.deepEqual(장부.registryHolds(w.two.root, { registry }), []);
  assert.equal(장부.claim({ dir: a1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW, registry }).ok, true);
  assert.equal(장부.claim({ dir: b1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW, registry }).ok, true);
  assert.equal(장부.finish({ dir: b1, account: A, state: '예약됨', id: 'yt2', root: w.one.root, accounts: w.one.accounts, registry }).ok, true);
  const seen = 장부.registryHolds(w.two.root, { registry }).sort((x, y) => x.key.localeCompare(y.key));
  assert.deepEqual(seen.map((h) => [h.key, h.account, h.day, h.slot, h.piece, h.state, h.lost]), [
    [`${A}|2026-11-20|13:00`, A, '2026-11-20', '13:00', 'LAB_가', '거는 중', false],
    [`${A}|2026-11-21|21:00`, A, '2026-11-21', '21:00', 'LAB_나', '예약됨', false],
  ]);
  assert.equal(path.resolve(seen[0].where), path.resolve(w.one.root));
  // 표에는 남았는데 그 작업본에서 줄이 사라졌으면(풀림) 빠진다 — 읽기만 하고 표는 고치지 않는다
  fs.rmSync(path.join(a1, '게시', '게시결과.json'));
  assert.deepEqual(장부.registryHolds(w.two.root, { registry }).map((h) => h.piece), ['LAB_나']);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(registry, 'utf8')).칸).length, 2);
  // 그 작업본이 통째로 없어졌으면 표를 믿고 「읽을 수 없음」으로 내놓는다
  fs.rmSync(w.one.root, { recursive: true, force: true });
  const lost = 장부.registryHolds(w.two.root, { registry }).sort((x, y) => x.key.localeCompare(y.key));
  assert.deepEqual(lost.map((h) => [h.piece, h.state, h.lost]), [['LAB_가', '거는 중', true], ['LAB_나', '예약됨', true]]);
});
test('끝 --승인: 승인 근거를 그 줄에 남긴다(14시 회차가 게시결과를 손으로 고치지 않게)', async (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  assert.equal((await 명령(m.root, '걸기', a, A, '--방법', 'ego', '--지금', 그날)).code, 0);
  const done = await 명령(m.root, '끝', a, A, '--상태', '예약됨', '--확인', '스튜디오 예약 목록 11-20 13:00', '--승인', '유호님 11-02 묻지 말고 걸어(상시) · 자체검수 통과');
  assert.equal(done.code, 0, done.out);
  const row = 결과(a).판[0];
  assert.deepEqual([row.상태, row.방법, row.승인], ['예약됨', 'ego', '유호님 11-02 묻지 말고 걸어(상시) · 자체검수 통과']);
});

// ── 회차 사본(워크트리)에는 git 밖 영상이 없다 — 판 파일은 공용 작업본에서 찾고, 칸 장부는 공용 작업본의 .tmp/게시장부에 적는다(11-10 F) ──
function 사본마당() {
  const base = fs.mkdtempSync(path.join(시험자리, '게시장부-사본-'));
  const main = path.join(base, 'main');
  const wt = path.join(base, 'wt');
  // 공용 작업본(.git 폴더) + 워크트리(.git 파일 → gitdir, commondir)
  fs.mkdirSync(path.join(main, '.git', 'worktrees', 'wt'), { recursive: true });
  fs.writeFileSync(path.join(main, '.git', 'worktrees', 'wt', 'commondir'), '../..\n');
  fs.mkdirSync(wt, { recursive: true });
  fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'wt')}\n`);
  const accounts = { [A]: { brand: 'LAB', platform: 'youtube', countryCode: 'TH', timeZone: 'Asia/Bangkok', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'] } };
  const rel = path.join('docs', '마케팅', 'LAB_가');
  const body = 'th-video';
  const sha = crypto.createHash('sha256').update(body).digest('hex');
  const 글 = JSON.stringify({ 줄: ['LAB_가'] });
  const prep = { 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본: 판본TH(글, body) }, 판: [{ 계정: A, 파일: '게시/판본/TH/video.mp4', 시각: '2026-11-20T13:00:00+07:00', 돌림: true, 지문: sha }] };
  for (const root of [main, wt]) {
    // 준비.json · 글.json은 추적 파일이라 사본에도 있다
    fs.mkdirSync(path.join(root, rel, '게시', '판본', 'TH'), { recursive: true });
    fs.writeFileSync(path.join(root, rel, '게시', '준비.json'), JSON.stringify(prep));
    fs.writeFileSync(path.join(root, rel, '게시', '판본', 'TH', '글.json'), 글);
  }
  // 영상은 공용 작업본에만 있다(git 밖)
  fs.mkdirSync(path.join(main, rel, '게시', '판본', 'TH'), { recursive: true });
  fs.writeFileSync(path.join(main, rel, '게시', '판본', 'TH', 'video.mp4'), body);
  return { main, wt, rel, accounts, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

test('TEMP가 중첩된 Git 사본 안이어도 기본 CLI는 시험 마당의 칸 장부만 사용한다', async (t) => {
  const fake = 사본마당();
  t.after(fake.cleanup);
  const outer = path.dirname(fake.wt);
  fs.mkdirSync(path.join(outer, '.git'));
  const temp = path.join(fake.wt, 'tmp');
  fs.mkdirSync(temp);
  const isolated = 시험자리만들기(temp);
  t.after(() => fs.rmSync(isolated, { recursive: true, force: true }));
  assert.equal(path.dirname(isolated), path.dirname(outer));
  const m = 마당(isolated);
  const dir = m.편('LAB_격리', '2026-11-20T13:00:00+07:00');
  const result = await 명령(m.root, '걸기', dir, A, '--지금', 그날);
  assert.equal(result.code, 0, result.out);
  const registry = JSON.parse(fs.readFileSync(path.join(m.root, '.게시장부', '칸.json'), 'utf8'));
  assert.equal(registry.칸[`${A}|2026-11-20|13:00`].편, 'LAB_격리');
  assert.equal(fs.existsSync(path.join(fake.main, '.tmp')), false);
});

test('회차 사본에서 걸기: 판 영상은 공용 작업본에서 찾아 지문을 대고, 칸 장부는 공용 작업본에 적혀 다른 사본이 본다', (t) => {
  const m = 사본마당();
  t.after(m.cleanup);
  const dir = path.join(m.wt, m.rel);
  const root = path.join(m.wt, 'docs', '마케팅');
  const got = 장부.claim({ dir, account: A, method: 'ego', root, repo: m.wt, accounts: m.accounts, now: NOW });
  assert.equal(got.ok, true, got.why);
  assert.match(got.entry.지문, /^[0-9a-f]{64}$/);
  const registry = path.join(m.main, '.tmp', '게시장부', '칸.json');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(registry, 'utf8')).칸), [`${A}|2026-11-20|13:00`]);
  // 공용 작업본에서 같은 판을 걸려 하면 표를 보고 막힌다
  const other = 장부.claim({ dir: path.join(m.main, m.rel), account: A, root: path.join(m.main, 'docs', '마케팅'), repo: m.main, accounts: m.accounts, now: NOW });
  assert.equal(other.ok, false);
  assert.match(other.why, /다른 작업본에서 거는 중/);
  // 공용 작업본의 영상이 검수 뒤 바뀌었으면 사본에서도 지문으로 막힌다
  assert.equal(장부.release({ dir, account: A, why: '시험', root }).ok, true);
  fs.writeFileSync(path.join(m.main, m.rel, '게시', '판본', 'TH', 'video.mp4'), '다시 구움');
  assert.match(장부.claim({ dir, account: A, root, repo: m.wt, accounts: m.accounts, now: NOW }).why, /지문과 다르다/);
});

// ── 걸린 줄 뒤에 거둔 줄(보류)이 붙은 판(11-11 Fable 5.2 다시 검수 P2-1 · P3-1 · P3-2) ──
// 11-09 「전부 삭제하고 다시 제작」 때 예약됨 뒤에 보류를 손으로 덧붙였다. rowOf는 그 계정을 「보류」로 읽는데 장부 안쪽 세 곳(같은 칸 · 첫 판 ·
// 표의 참)은 첫 걸린 줄을 읽어, 예약큐는 빈 칸으로 보이고 걸기는 막았다.
function 줄마당() {
  const m = 마당();
  // 이 마당의 편에는 판본이 TH 하나뿐이라 일본 계정도 그 판본을 쓰게 둔다(줄 읽기 시험 — 판본은 보지 않는다)
  m.accounts['lab-jp-youtube'] = { brand: 'LAB', platform: 'youtube', rotationVersion: 'TH', timeZone: 'Asia/Tokyo', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'], postRouteVerified: '첫판', publicProfileComplete: true };
  fs.writeFileSync(path.join(m.root, 'sns-계정.json'), JSON.stringify({ accounts: m.accounts }));
  const 판바꿈 = (dir, account, time) => {
    const f = path.join(dir, '게시', '준비.json');
    const prep = JSON.parse(fs.readFileSync(f, 'utf8'));
    prep.판[0] = { ...prep.판[0], 계정: account, 시각: time };
    fs.writeFileSync(f, JSON.stringify(prep));
  };
  const 줄쓰기 = (dir, list) => fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: list }, null, 2) + '\n');
  const 상태들 = (dir) => 결과(dir).판.map((r) => r.상태 || '(상태 없음)');
  return { ...m, 판바꿈, 줄쓰기, 상태들, reg: path.join(m.root, '.게시장부', '칸.json') };
}

test('거둔 예약([예약됨, 보류])은 그 칸 · 첫 판 한도 · 칸 장부를 잡고 있지 않다 — 같은 칸의 다른 편 · 첫 판 시험 계정의 다른 판이 걸린다', (t) => {
  const m = 줄마당();
  t.after(m.cleanup);
  const A = 'lab-th-youtube', J = 'lab-jp-youtube';
  const now = Date.parse('2026-11-15T14:00:00+09:00');
  // 가) 같은 칸
  const x = m.편('LAB_X', '2026-11-20T13:00:00+07:00');
  const y = m.편('LAB_Y', '2026-11-20T13:00:00+07:00', 'other');
  m.줄쓰기(x, [{ 계정: A, 상태: '예약됨', 시각: '2026-11-20T13:00:00+07:00' }]);
  assert.match(장부.claim({ dir: y, account: A, root: m.root, accounts: m.accounts, now, registry: m.reg }).why, /같은 칸에 이미 LAB_X\(예약됨\)/, '대조 — 걸려 있으면 막는다');
  m.줄쓰기(x, [{ 계정: A, 상태: '예약됨', 시각: '2026-11-20T13:00:00+07:00' }, { 계정: A, 상태: '보류', 보류: '예약을 거뒀다' }]);
  assert.equal(장부.rowOf(결과(x).판, A).상태, '보류');
  assert.equal(장부.sameCell(m.root, y, A, '2026-11-20T13:00:00+07:00', m.accounts), null);
  const c = 장부.claim({ dir: y, account: A, root: m.root, accounts: m.accounts, now, registry: m.reg });
  assert.equal(c.ok, true, c.why);
  // 나) 첫 판 한도 — 첫 판이 거둔 예약이면 다른 판으로 다시 시험할 수 있다
  const p = m.편('LAB_P', '2026-11-20T13:00:00+09:00');
  const q = m.편('LAB_Q', '2026-11-21T13:00:00+09:00', 'q');
  m.판바꿈(p, J, '2026-11-20T13:00:00+09:00');
  m.판바꿈(q, J, '2026-11-21T13:00:00+09:00');
  m.줄쓰기(p, [{ 계정: J, 상태: '예약됨', 시각: '2026-11-20T13:00:00+09:00' }]);
  assert.match(장부.claim({ dir: q, account: J, root: m.root, accounts: m.accounts, now, registry: m.reg }).why, /첫 판 확인 전 계정/, '대조 — 첫 판이 걸려 있으면 막는다');
  m.줄쓰기(p, [{ 계정: J, 상태: '예약됨', 시각: '2026-11-20T13:00:00+09:00' }, { 계정: J, 상태: '보류', 보류: '예약을 거뒀다' }]);
  const first = 장부.claim({ dir: q, account: J, root: m.root, accounts: m.accounts, now, registry: m.reg });
  assert.equal(first.ok, true, first.why);
});

test('도구로 건 판에 보류를 덧붙이면 칸 장부의 그 줄은 풀린 줄이다(표에 걸린 판 · 다른 작업본의 막음에서 빠진다)', (t) => {
  const m = 줄마당();
  t.after(m.cleanup);
  const A = 'lab-th-youtube';
  const now = Date.parse('2026-11-15T14:00:00+09:00');
  const x = m.편('LAB_X', '2026-11-20T13:00:00+07:00');
  assert.equal(장부.claim({ dir: x, account: A, root: m.root, accounts: m.accounts, now, registry: m.reg }).ok, true);
  assert.equal(장부.finish({ dir: x, account: A, state: '예약됨', seen: '목록에서 읽음', root: m.root, accounts: m.accounts, now, registry: m.reg }).ok, true);
  assert.deepEqual(장부.registryHolds(m.root, { registry: m.reg }).map((h) => [h.piece, h.state]), [['LAB_X', '예약됨']]);
  m.줄쓰기(x, [...결과(x).판, { 계정: A, 상태: '보류', 보류: '예약을 거뒀다' }]);
  assert.deepEqual(장부.registryHolds(m.root, { registry: m.reg }), []);
});

test('[거는 중, 보류] — 끊긴 걸기는 뒤에 보류가 붙어 있어도 끝 · 풀기로 닫힌다. 예약됨으로 닫으면 그 줄이 그 계정의 줄이 된다', (t) => {
  const A = 'lab-th-youtube';
  const now = Date.parse('2026-11-15T14:00:00+09:00');
  const 준비 = () => {
    const m = 줄마당();
    t.after(m.cleanup);
    const x = m.편('LAB_X', '2026-11-20T13:00:00+07:00');
    assert.equal(장부.claim({ dir: x, account: A, root: m.root, accounts: m.accounts, now, registry: m.reg }).ok, true);
    m.줄쓰기(x, [...결과(x).판, { 계정: A, 상태: '보류', 보류: '거둠' }]);
    assert.deepEqual(m.상태들(x), ['거는 중', '보류']);
    assert.equal(장부.pendingClaims(m.root, { registry: m.reg }).length, 1, '끊긴 걸기는 걸던것에 남는다 — 플랫폼 예약 목록부터 읽는다');
    return { m, x };
  };
  // 다시 걸기는 막힌다 — 끊긴 「거는 중」부터 닫는다(보류 줄을 덮어 두 번째 「거는 중」을 만들지 않는다)
  const a = 준비();
  const again = 장부.claim({ dir: a.x, account: A, root: a.m.root, accounts: a.m.accounts, now: now + 60000, registry: a.m.reg });
  assert.equal(again.ok, false);
  assert.match(again.why, /거는 중/);
  assert.deepEqual(a.m.상태들(a.x), ['거는 중', '보류']);
  // 풀기 — 플랫폼 예약 목록에 없었다
  const rl = 장부.release({ dir: a.x, account: A, why: '목록에 없음', root: a.m.root, now, registry: a.m.reg });
  assert.equal(rl.ok, true, rl.why);
  assert.equal(장부.rowOf(결과(a.x).판, A).상태, '보류');
  assert.equal(장부.pendingClaims(a.m.root, { registry: a.m.reg }).length, 0);
  // 끝 예약됨 — 플랫폼에 걸려 있었다: 그 줄이 맨 뒤로 가서 그 계정의 줄이 된다(보류로 읽히면 칸이 비어 보여 한 번 더 걸린다)
  const b = 준비();
  const fin = 장부.finish({ dir: b.x, account: A, state: '예약됨', seen: '스튜디오 예약 목록에서 읽음', root: b.m.root, accounts: b.m.accounts, now, registry: b.m.reg });
  assert.equal(fin.ok, true, fin.why);
  assert.deepEqual(b.m.상태들(b.x), ['보류', '예약됨']);
  assert.equal(장부.rowOf(결과(b.x).판, A).상태, '예약됨');
  assert.equal(장부.pendingClaims(b.m.root, { registry: b.m.reg }).length, 0);
  assert.deepEqual(장부.registryHolds(b.m.root, { registry: b.m.reg }).map((h) => h.state), ['예약됨']);
  // 끝 실패 — 그 줄만 실패로 닫히고 그 계정의 줄은 보류 그대로
  const c = 준비();
  assert.equal(장부.finish({ dir: c.x, account: A, state: '실패', root: c.m.root, accounts: c.m.accounts, now, registry: c.m.reg }).ok, true);
  assert.deepEqual(c.m.상태들(c.x), ['실패', '보류']);
});

test('[예약됨, 보류]인 판을 다시 걸면 거둔 줄을 덮지 않고 새 줄을 더한다 — 풀어도 거둔 예약이 되살아나지 않는다', (t) => {
  const m = 줄마당();
  t.after(m.cleanup);
  const A = 'lab-th-youtube';
  const now = Date.parse('2026-11-15T14:00:00+09:00');
  const x = m.편('LAB_X', '2026-11-20T13:00:00+07:00');
  m.줄쓰기(x, [{ 계정: A, 상태: '예약됨', 시각: '2026-11-20T13:00:00+07:00', 게시물ID: 'old' }, { 계정: A, 상태: '보류', 보류: '예약을 거뒀다' }]);
  const c = 장부.claim({ dir: x, account: A, root: m.root, accounts: m.accounts, now, registry: m.reg });
  assert.equal(c.ok, true, c.why);
  assert.deepEqual(m.상태들(x), ['예약됨', '보류', '거는 중']);
  assert.equal(c.entry.보류, undefined, '거둔 줄의 글 칸이 새 줄에 딸려 가지 않는다');
  assert.equal(결과(x).판[1].보류, '예약을 거뒀다', '거둔 줄은 기록으로 남는다');
  const rl = 장부.release({ dir: x, account: A, why: '걸다 실패', root: m.root, now, registry: m.reg });
  assert.equal(rl.ok, true, rl.why);
  const after = 결과(x).판;
  assert.equal(장부.held(장부.rowOf(after, A)), false, '앞의 예약됨이 그 계정의 줄로 되살아나지 않는다');
  assert.equal(장부.rowOf(after, A).상태, '보류');
  // 다시 걸어 예약됨으로 닫으면 새 줄이 그 계정의 줄
  assert.equal(장부.claim({ dir: x, account: A, root: m.root, accounts: m.accounts, now, registry: m.reg }).ok, true);
  assert.equal(장부.finish({ dir: x, account: A, state: '예약됨', id: 'new', root: m.root, accounts: m.accounts, now, registry: m.reg }).ok, true);
  assert.equal(장부.rowOf(결과(x).판, A).게시물ID, 'new');
  // 「지움」도 거둔 줄이다
  m.줄쓰기(x, [{ 계정: A, 상태: '게시됨', 시각: '2026-11-20T13:00:00+07:00' }, { 계정: A, 상태: '지움' }]);
  assert.equal(장부.claim({ dir: x, account: A, root: m.root, accounts: m.accounts, now, registry: m.reg }).ok, true);
  assert.deepEqual(m.상태들(x), ['게시됨', '지움', '거는 중']);
});

test('닫는 작업본이 건 작업본과 다를 때(11-11 내린 세 판 · P1-팔9) — 같은 예약이면 표의 줄도 거두고, 다른 예약 · 살아 있는 「거는 중」은 건드리지 않는다', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const HOUR = 3600000;
  const one = (o) => ({ root: w.one.root, accounts: w.one.accounts, registry, account: A, ...o });
  const two = (o) => ({ root: w.two.root, accounts: w.two.accounts, registry, account: A, ...o });
  const 올라옴 = (from, to) => fs.copyFileSync(path.join(from, '게시', '게시결과.json'), path.join(to, '게시', '게시결과.json'));
  const 표 = () => JSON.parse(fs.readFileSync(registry, 'utf8')).칸;
  const 표줄 = (name) => Object.values(표()).filter((e) => e.편 === name);
  const 걸린 = (root) => 장부.registryHolds(root, { registry }).map((h) => `${h.piece}:${h.state}`);
  let day = 20;
  const 두편 = () => { day += 1; const K = `2026-11-${day}T13:00:00+07:00`; return [w.둘다(`LAB_${day}가`, K), w.둘다(`LAB_${day}나`, K, `b${day}`)]; };

  // ① 건 사본(one)이 예약됨으로 닫고 줄이 올라왔다 → 다른 작업본(two)에서 공개 전에 내려 「실패」로 닫는다: 표의 줄이 거둬지고 그 칸이 열린다
  {
    const [[a1, a2], [, b2]] = 두편();
    assert.equal(장부.claim(one({ dir: a1, now: NOW })).ok, true);
    assert.equal(장부.finish(one({ dir: a1, state: '예약됨', id: 'yt1', now: NOW + 60000 })).ok, true);
    올라옴(a1, a2);
    assert.deepEqual(걸린(w.two.root), [`${path.basename(a1)}:예약됨`]);
    assert.equal(장부.finish(two({ dir: a2, state: '실패', seen: '스튜디오에서 비공개로 내림 — 목록 「비공개」', now: NOW + 4 * HOUR })).ok, true);
    assert.deepEqual(표줄(path.basename(a1)), [], '건 사본(one)이 적은 줄이지만 같은 예약이라 거둔다');
    assert.equal(결과(a1).판[0].상태, '예약됨', '건 사본의 줄은 옛 「예약됨」 그대로다(끝난 회차 사본)');
    assert.deepEqual(걸린(w.two.root), []);
    assert.equal(장부.claim(two({ dir: b2, now: NOW + 5 * HOUR })).ok, true, '같은 칸의 다른 편이 걸린다');
    assert.equal(장부.release({ dir: b2, account: A, why: '시험', root: w.two.root, registry }).ok, true);
    assert.equal(장부.claim(two({ dir: a2, now: NOW + 5 * HOUR })).ok, true, '내린 판을 고쳐 다시 걸 수 있다');
    assert.equal(장부.release({ dir: a2, account: A, why: '시험', root: w.two.root, registry }).ok, true);
  }

  // ② 낡은 사본(two)이 옛 예약을 늦게 「실패」로 닫아도, 건 사본(one)이 그 뒤에 다시 건 새 예약의 줄은 남는다 — 같은 칸의 다른 편은 막힌다
  //    (「나중에 적힌 줄이 이긴다」로 고치면 여기서 같은 칸이 두 번 걸린다)
  {
    const [[c1, c2], [, d2]] = 두편();
    assert.equal(장부.claim(one({ dir: c1, now: NOW })).ok, true);
    assert.equal(장부.finish(one({ dir: c1, state: '예약됨', id: 'yt2', now: NOW + 60000 })).ok, true);
    올라옴(c1, c2); // two는 옛 예약(예약됨 @ NOW+1분)을 들고 있다
    assert.equal(장부.finish(one({ dir: c1, state: '실패', seen: '예약 목록에 없음', now: NOW + HOUR })).ok, true);
    assert.equal(장부.claim(one({ dir: c1, now: NOW + 2 * HOUR })).ok, true);
    assert.equal(장부.finish(one({ dir: c1, state: '예약됨', id: 'yt3', now: NOW + 2 * HOUR + 60000 })).ok, true);
    assert.equal(장부.finish(two({ dir: c2, state: '실패', seen: '옛 예약이 목록에 없음', now: NOW + 3 * HOUR })).ok, true);
    assert.equal(표줄(path.basename(c1)).length, 1, '새 예약의 줄은 남는다');
    const blocked = 장부.claim(two({ dir: d2, now: NOW + 3 * HOUR + 1000 }));
    assert.equal(blocked.ok, false);
    assert.match(blocked.why, /같은 칸의 LAB_\d+가/);
  }

  // ③ 건 사본(one)이 올리는 중(거는 중 30분째)인 줄이 올라와 있어도, 다른 작업본에서 「실패」로 닫거나 풀어서 표의 줄을 지우지 못한다
  {
    const [[e1, e2], [, f2]] = 두편();
    assert.equal(장부.claim(one({ dir: e1, now: NOW })).ok, true);
    올라옴(e1, e2);
    assert.equal(장부.finish(two({ dir: e2, state: '실패', now: NOW + HOUR / 2 })).ok, true);
    assert.equal(표줄(path.basename(e1)).length, 1, '살아 있는 「거는 중」은 남는다');
    assert.equal(장부.claim(two({ dir: f2, now: NOW + HOUR / 2 + 1000 })).ok, false);
    const [[g1, g2], [, h2]] = 두편();
    assert.equal(장부.claim(one({ dir: g1, now: NOW })).ok, true);
    올라옴(g1, g2);
    장부.release({ dir: g2, account: A, why: '시험', root: w.two.root, now: NOW + HOUR / 2, registry });
    assert.equal(표줄(path.basename(g1)).length, 1, '풀기도 살아 있는 「거는 중」은 못 거둔다');
    assert.equal(장부.claim(two({ dir: h2, now: NOW + HOUR / 2 + 1000 })).ok, false);
  }

  // ④ 2시간이 지난 끊긴 걸기는 다른 작업본에서 「실패」로 닫거나 풀면 표의 줄도 거둔다
  {
    const [[i1, i2], [, j2]] = 두편();
    assert.equal(장부.claim(one({ dir: i1, now: NOW })).ok, true);
    올라옴(i1, i2);
    assert.equal(장부.finish(two({ dir: i2, state: '실패', now: NOW + 3 * HOUR })).ok, true);
    assert.deepEqual(표줄(path.basename(i1)), []);
    assert.equal(장부.claim(two({ dir: j2, now: NOW + 3 * HOUR + 1000 })).ok, true);
    assert.equal(장부.release({ dir: j2, account: A, why: '시험', root: w.two.root, registry }).ok, true);
    const [[k1, k2], [, l2]] = 두편();
    assert.equal(장부.claim(one({ dir: k1, now: NOW })).ok, true);
    올라옴(k1, k2);
    assert.equal(장부.release({ dir: k2, account: A, why: '끊긴 걸기 — 예약 목록에 없음', root: w.two.root, now: NOW + 3 * HOUR, registry }).ok, true);
    assert.deepEqual(표줄(path.basename(k1)), []);
    assert.equal(장부.claim(two({ dir: l2, now: NOW + 3 * HOUR + 1000 })).ok, true);
    assert.equal(장부.release({ dir: l2, account: A, why: '시험', root: w.two.root, registry }).ok, true);
  }

  // ⑤ 같은 예약 줄 뒤에 거둔 줄(보류)을 붙인 작업본이 있으면 그 예약은 풀린 것으로 읽는다 — 표 줄의 때와 걸린 줄의 기록시각이 같을 때만
  {
    const [[m1, m2], [, n2]] = 두편();
    assert.equal(장부.claim(one({ dir: m1, now: NOW })).ok, true);
    assert.equal(장부.finish(one({ dir: m1, state: '예약됨', id: 'yt5', now: NOW + 60000 })).ok, true);
    올라옴(m1, m2);
    const rows = 결과(m2).판;
    const 줄쓰기 = (판) => fs.writeFileSync(path.join(m2, '게시', '게시결과.json'), JSON.stringify({ 판 }, null, 2));
    // 걸린 줄의 기록시각이 표 줄의 때와 다르면(다른 예약) 거둔 줄이 붙어 있어도 건 사본의 줄을 믿는다
    줄쓰기([{ ...rows[0], 기록시각: new Date(NOW - HOUR).toISOString() }, { 계정: A, 상태: '보류' }]);
    assert.deepEqual(걸린(w.two.root).filter((x) => x.startsWith(path.basename(m1))), [`${path.basename(m1)}:예약됨`]);
    assert.equal(장부.claim(two({ dir: n2, now: NOW + HOUR })).ok, false);
    줄쓰기([...rows, { 계정: A, 상태: '보류', 까닭: '손으로 거둠' }]);
    assert.deepEqual(걸린(w.two.root).filter((x) => x.startsWith(path.basename(m1))), []);
    assert.equal(장부.claim(two({ dir: n2, now: NOW + HOUR })).ok, true);
    assert.equal(장부.release({ dir: n2, account: A, why: '시험', root: w.two.root, registry }).ok, true);
  }

  // ⑥ 고치기 전에 이미 어긋난 줄(11-11 실물 — 공용 줄은 「실패」, 표에는 건 사본의 「예약됨」)은 읽는 쪽이 풀어 주지 않는다. 건 사본에서 「실패」로 닫아야 풀린다
  {
    const [[o1, o2], [, p2]] = 두편();
    assert.equal(장부.claim(one({ dir: o1, now: NOW })).ok, true);
    assert.equal(장부.finish(one({ dir: o1, state: '예약됨', id: 'yt6', now: NOW + 60000 })).ok, true);
    fs.writeFileSync(path.join(o2, '게시', '게시결과.json'), JSON.stringify({ 판: [{ ...결과(o1).판[0], 상태: '실패', 확인: '공개 전에 내림', 기록시각: new Date(NOW + 4 * HOUR).toISOString() }] }, null, 2));
    assert.deepEqual(걸린(w.two.root).filter((x) => x.startsWith(path.basename(o1))), [`${path.basename(o1)}:예약됨`], '나중에 적힌 실패 줄로 풀지 않는다');
    assert.equal(장부.finish(two({ dir: o2, state: '실패', seen: '다시 확인', now: NOW + 5 * HOUR })).ok, true);
    assert.equal(표줄(path.basename(o1)).length, 1, '공용에서 끝 실패를 다시 돌려도 남는다(닫기 직전 줄이 그 예약이 아니다)');
    assert.equal(장부.claim(two({ dir: p2, now: NOW + 5 * HOUR + 1000 })).ok, false);
    assert.equal(장부.finish(one({ dir: o1, state: '실패', seen: '스튜디오 목록 「비공개」', now: NOW + 6 * HOUR })).ok, true);
    assert.deepEqual(표줄(path.basename(o1)), []);
    assert.equal(장부.claim(two({ dir: p2, now: NOW + 6 * HOUR + 1000 })).ok, true);
  }
});

test('[거는 중, 보류] — 안 닫힌 걸기는 뒤에 보류가 붙어 있어도 그 칸을 잡고 있다: 같은 칸의 다른 편 · 다른 작업본에서 걸리지 않는다(P1-팔7)', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const K = '2026-11-20T13:00:00+07:00';
  const [a1, a2] = w.둘다('LAB_가', K);
  const [b1, b2] = w.둘다('LAB_나', K, 'b');
  assert.equal(장부.claim({ dir: a1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW, registry }).ok, true);
  // 끊긴 걸기 뒤에 손으로 보류를 덧붙였다
  const rows = 결과(a1).판;
  fs.writeFileSync(path.join(a1, '게시', '게시결과.json'), JSON.stringify({ 판: [...rows, { 계정: A, 상태: '보류', 까닭: '손으로 덧붙임' }] }, null, 2));
  assert.equal(장부.rowOf(결과(a1).판, A).상태, '거는 중', '읽는 쪽도 안 닫힌 걸기를 먼저 본다');
  // 같은 작업본의 같은 칸 다른 편
  const same = 장부.claim({ dir: b1, account: A, root: w.one.root, accounts: w.one.accounts, now: NOW + 1000, registry });
  assert.equal(same.ok, false);
  assert.match(same.why, /같은 칸/);
  // 다른 작업본의 같은 칸 다른 편 · 같은 판
  assert.equal(장부.claim({ dir: b2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW + 1000, registry }).ok, false);
  assert.equal(장부.claim({ dir: a2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW + 1000, registry }).ok, false);
  assert.deepEqual(장부.registryHolds(w.two.root, { registry }).map((h) => `${h.piece}:${h.state}`), ['LAB_가:거는 중']);
  assert.deepEqual(장부.pendingClaims(w.one.root, { registry }).map((c) => c.piece), ['LAB_가'], '걸던 것에도 보인다');
  // 풀면 거둔 줄(보류)이 남아 그 칸이 열린다
  assert.equal(장부.release({ dir: a1, account: A, why: '예약 목록에 없음', root: w.one.root, registry }).ok, true);
  assert.equal(장부.rowOf(결과(a1).판, A).상태, '보류');
  assert.equal(장부.claim({ dir: b2, account: A, root: w.two.root, accounts: w.two.accounts, now: NOW + 2000, registry }).ok, true);
});

// ── 11-11 밤 Fable 5.2 다시 검수 — 걸기가 도구로 닫는 것(P1-팔1 · P1-넷6 · P2-넷7 · 8-0 반대쪽 길 · P2-장1) ──
const 준비고침 = (dir, fn) => { const f = path.join(dir, '게시', '준비.json'); const p = JSON.parse(fs.readFileSync(f, 'utf8')); fn(p); fs.writeFileSync(f, JSON.stringify(p)); };

test('걸기는 돌림 판의 판본 검수가 지금도 서 있어야 건다 — 검수에서 떨어진 판 · 글을 고친 판 · 시험관이 모자란 판 · 판본을 못 찾는 판은 판 지문이 맞아도 거절(8-0 · P1-장3)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const 걸기 = (dir, extra = {}) => 장부.claim({ dir, account: A, root: m.root, accounts: m.accounts, now: NOW, ...extra });
  // 가) 뜻 검수에서 떨어진 판본 — 영상은 그대로라 판 지문은 맞는다(내린 판을 다시 걸 수 있던 길)
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  준비고침(a, (p) => { p.돌림.판본.TH.검수.뜻.결과 = '고칠 것'; });
  const 떨어짐 = 걸기(a);
  assert.equal(떨어짐.ok, false);
  assert.match(떨어짐.why, /판본 TH: 뜻 검수 고칠 것 — 검수가 서지 않은 판본은 걸지 않는다/);
  assert.equal(fs.existsSync(path.join(a, '게시', '게시결과.json')), false, '거절된 걸기는 줄을 남기지 않는다');
  assert.equal(fs.existsSync(path.join(m.root, '.게시장부', '칸.json')), false, '칸 장부에도 줄이 없다');
  준비고침(a, (p) => { p.돌림.판본.TH.검수.뜻.결과 = '통과'; });
  // 나) 검수 뒤 글을 고친 판본(뜻 지문 ≠ 지금 글)
  const 글 = path.join(a, '게시', '판본', 'TH', '글.json');
  const 원래글 = fs.readFileSync(글, 'utf8');
  fs.writeFileSync(글, JSON.stringify({ 줄: ['고친 글'] }));
  assert.match(걸기(a).why, /판본 TH: 뜻 검수 뒤 글이 바뀜/);
  fs.writeFileSync(글, 원래글);
  // 다) 넷이어야 할 때 시험관 둘로 통과한 기록
  준비고침(a, (p) => { Object.assign(p.돌림.판본.TH.검수.뜻, { 시험관: ['sonnet', 'haiku'], 시각: '2026-11-10T18:00:00+09:00', 언어: 'th', 틀: '이야기' }); });
  assert.match(걸기(a).why, /판본 TH: 뜻 검수 시험관 2명\(sonnet · haiku\)으로 통과 — 넷이어야 한다/);
  준비고침(a, (p) => { p.돌림.판본.TH.검수.뜻.시험관 = ['sonnet', 'haiku', 'opus', 'gpt']; });
  // 라) 원장 판본검수에 「현지어」가 들면 그 기록도 있어야 한다 — 안 넘겨도 원장에서 읽는다
  fs.writeFileSync(path.join(m.root, 'sns-계정.json'), JSON.stringify({ accounts: m.accounts, labRotation: { 판본검수: ['뜻', '글자', '현지어'] } }));
  assert.match(걸기(a).why, /판본 TH: 현지어 검수 전/);
  assert.equal(걸기(a, { required: ['뜻', '글자'] }).ok, true, '검수가 다 서 있으면 걸린다');
  fs.writeFileSync(path.join(m.root, 'sns-계정.json'), JSON.stringify({ accounts: m.accounts }));
  // 마) 판본을 못 찾는 돌림 판 · 판본 파일이 아닌 판 파일 — 검수를 볼 수 없으면 걸지 않는다
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  준비고침(b, (p) => { delete p.돌림.판본.TH; });
  assert.match(걸기(b).why, /이 편에 lab-th-youtube의 판본 TH이 없어 판본 검수를 볼 수 없다/);
  준비고침(b, (p) => { delete p.돌림; });
  assert.match(걸기(b).why, /판본 TH이 없어 판본 검수를 볼 수 없다/, '「돌림」이 없는 편의 돌림 판');
  const c = m.편('LAB_다', '2026-11-22T13:00:00+07:00', 'c');
  fs.copyFileSync(path.join(c, '게시', '판본', 'TH', 'video.mp4'), path.join(c, '게시', '다른.mp4'));
  준비고침(c, (p) => { p.판[0].파일 = '게시/다른.mp4'; });
  assert.match(걸기(c).why, /판 파일\(게시\/다른\.mp4\)이 판본 TH의 파일\(게시\/판본\/TH\/video\.mp4\)과 다르다/);
  // 바) 손으로 단 판(돌림 아님)은 판본을 보지 않는다
  준비고침(b, (p) => { delete p.판[0].돌림; delete p.판[0].지문; });
  assert.equal(걸기(b).ok, true);
});

test('막힌 계정(원장 dailyBlocked)에는 걸지 않는다 — 플랫폼 경고로 멈춘 계정의 안 건 판을 도구가 거절한다(P2-넷7), 하루 칸이 없는 계정도', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const 막힌 = { [A]: { ...m.accounts[A], dailyBlocked: '11-12 스튜디오 기능 제한 경고 — 확인 전까지 멈춤' } };
  const r = 장부.claim({ dir: a, account: A, root: m.root, accounts: 막힌, now: NOW });
  assert.equal(r.ok, false);
  assert.match(r.why, /막힌 계정이다\(원장 dailyBlocked — 11-12 스튜디오 기능 제한 경고 — 확인 전까지 멈춤\) — 닫힌 계정 · 칸에는 걸지 않는다/);
  assert.equal(fs.existsSync(path.join(a, '게시', '게시결과.json')), false);
  // 하루 칸(dailyTimes)이 없는 계정(매일 판 밖 · 다른 브랜드의 쉬는 계정)도 막혀 있으면 닫힌 계정이다
  assert.match(장부.closedCell({ platform: 'tiktok', dailyBlocked: '11-01 쉼' }, '2026-11-20T13:00:00+09:00'), /막힌 계정이다\(원장 dailyBlocked — 11-01 쉼\)/);
  assert.equal(장부.closedCell({ platform: 'tiktok', dailyBlocked: '11-01 쉼' }, null), '막힌 계정이다(원장 dailyBlocked — 11-01 쉼)', '시각이 없어도');
  assert.equal(장부.blockedWhy({ platform: 'tiktok' }), null);
  // 막힘을 풀면 걸린다
  assert.equal(장부.claim({ dir: a, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true);
});

test('걸 때 줄에 게시글 지문을 적는다 — 걸린 뒤 게시글만 고치고 뜻 검사를 다시 통과해도 「걸린 뒤 바뀜」이 남는다(P1-팔1)', (t) => {
  const 돌림표 = require('../tools/돌림표.js');
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const 원고 = path.join(a, '게시', '판본', 'TH', '원고_youtube.json');
  const 원고쓰기 = (o) => fs.writeFileSync(원고, JSON.stringify(o));
  원고쓰기({ title: 'อย่ากินนะ', caption: 'คำนี้แปลว่าอะไร\n\nลองเดาดู', pinnedComment: 'คำไหนใช้บ่อยสุด' });
  준비고침(a, (p) => { p.판[0].원고 = '게시/판본/TH/원고_youtube.json'; p.돌림.판본.TH.원고 = { youtube: '게시/판본/TH/원고_youtube.json' }; });
  const 걸때 = 장부.postTextSha(a, A);
  assert.match(걸때, /^[0-9a-f]{64}$/);
  const c = 장부.claim({ dir: a, account: A, method: 'ego', root: m.root, accounts: m.accounts, now: NOW });
  assert.equal(c.ok, true, c.why);
  assert.equal(결과(a).판[0].게시글지문, 걸때, '걸 때의 게시글 지문');
  assert.equal(장부.finish({ dir: a, account: A, state: '예약됨', id: 'yt1', seen: '스튜디오 예약 목록 · 글 첫 줄 같음', root: m.root, accounts: m.accounts }).ok, true);
  const 줄 = () => 결과(a).판[0];
  assert.equal(줄().게시글지문, 걸때, '예약됨으로 닫아도 남는다');
  const 준비 = () => JSON.parse(fs.readFileSync(path.join(a, '게시', '준비.json'), 'utf8'));
  const 문제 = () => 돌림표.bookedVersionProblem(a, 준비(), 준비().판[0], 줄(), { accounts: m.accounts });
  assert.equal(문제(), null, '걸 때 그대로면 조용하다');
  // 줄끝 · 플랫폼에 안 적는 칸(_원문)만 바뀐 것은 게시글이 바뀐 것이 아니다
  원고쓰기({ title: 'อย่ากินนะ', caption: 'คำนี้แปลว่าอะไร\r\n\r\nลองเดาดู', pinnedComment: 'คำไหนใช้บ่อยสุด', _원문: { title: '먹지 마' } });
  assert.equal(문제(), null);
  // 걸린 뒤 제목만 고침 — 판본 검수(뜻 · 글자 지문)는 그대로 서 있고 영상 지문도 같다. 고치기 전에는 여기서 알림이 꺼졌다
  원고쓰기({ title: 'อย่ากินนะ!', caption: 'คำนี้แปลว่าอะไร\n\nลองเดาดู', pinnedComment: 'คำไหนใช้บ่อยสุด' });
  const p = 문제();
  assert.deepEqual([p.key, p.changed, p.text], ['TH', false, true]);
  assert.match(p.why, /건 뒤에 게시글\(제목 · 본문 · 댓글\)을 고쳤다\(예약에는 옛 글이 걸려 있다\)/);
  assert.equal(돌림표.bookedTextProblem(a, 준비().판[0], { 계정: A, 상태: '예약됨' }), null, '걸 때 지문을 안 적은 옛 줄은 견줄 것이 없다');
  // 글을 걸 때대로 되돌리면 조용하다
  원고쓰기({ title: 'อย่ากินนะ', caption: 'คำนี้แปลว่าอะไร\n\nลองเดาดู', pinnedComment: 'คำไหนใช้บ่อยสุด' });
  assert.equal(문제(), null);
  // 풀기는 걸 때의 지문 둘(영상 · 게시글)을 줄에 남기지 않는다
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  fs.writeFileSync(path.join(b, '게시', '판본', 'TH', '원고_youtube.json'), JSON.stringify({ title: 'ชื่อ', caption: 'เนื้อหา' }));
  준비고침(b, (q) => { q.판[0].원고 = '게시/판본/TH/원고_youtube.json'; });
  assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  assert.match(결과(b).판[0].게시글지문, /^[0-9a-f]{64}$/);
  assert.equal(장부.release({ dir: b, account: A, why: '예약 목록에 없음', root: m.root }).ok, true);
  assert.deepEqual([결과(b).판[0].지문, 결과(b).판[0].게시글지문, 결과(b).판[0].풀림], [undefined, undefined, '예약 목록에 없음']);
  // 글이 없는 판은 지문을 적지 않는다(걸기는 막지 않는다 — 글이 없는 판은 올리기 전 검사 no-text가 막는다)
  const d = m.편('LAB_다', '2026-11-22T13:00:00+07:00', 'd');
  assert.equal(장부.postTextSha(d, A), null);
  assert.equal(장부.claim({ dir: d, account: A, root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  assert.equal('게시글지문' in 결과(d).판[0], false);
});

test('「실패」 줄 위에 다시 걸 때 옛 줄의 칸을 물려받지 않는다 — 내린 영상의 게시물 ID · 주소 · 확인 · 승인이 새 예약 줄에 딸려 가지 않고 「앞시도」에 남는다(P2-장1)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const 내림 = { 계정: A, 상태: '실패', 시각: '2026-11-20T13:00:00+07:00', 지문: 'old-video-sha', 방법: 'ego', 게시물ID: 'OLDVIDEO', 주소: 'https://youtube.com/shorts/OLDVIDEO',
    확인: '11-11 유호님 「내려 줘」로 공개 전에 내림 — 스튜디오 비공개', 승인: '유호님 11-02 묻지 말고 걸어', 기록시각: '2026-11-11T09:43:00.000Z' };
  적기(a, 내림);
  assert.equal(장부.claim({ dir: a, account: A, method: 'ego', root: m.root, accounts: m.accounts, now: NOW }).ok, true);
  let row = 결과(a).판;
  assert.equal(row.length, 1, '줄은 하나 그대로(제자리)');
  assert.deepEqual([row[0].상태, row[0].게시물ID, row[0].주소, row[0].확인, row[0].승인, row[0].기록시각], ['거는 중', undefined, undefined, undefined, undefined, undefined]);
  assert.equal(row[0].지문, 지문('video'), '지문은 지금 판 영상');
  const { 계정: _계정, ...옛줄 } = 내림;
  assert.deepEqual(row[0].앞시도, [옛줄], '내린 판의 기록은 앞시도에 통째로');
  // 새 영상의 ID 없이 --확인만으로 닫아도 줄이 내린 영상을 가리키지 않는다(고치기 전에는 게시물ID · 주소가 OLDVIDEO로 남았다)
  assert.equal(장부.finish({ dir: a, account: A, state: '예약됨', seen: '스튜디오 예약 목록 11-20 13:00', root: m.root, accounts: m.accounts }).ok, true);
  row = 결과(a).판;
  assert.deepEqual([row[0].상태, row[0].게시물ID, row[0].주소, row[0].확인], ['예약됨', undefined, undefined, '스튜디오 예약 목록 11-20 13:00']);
  assert.equal(row[0].앞시도[0].게시물ID, 'OLDVIDEO');
  // 또 내리고 다시 걸면 앞시도가 차례로 쌓인다
  assert.equal(장부.finish({ dir: a, account: A, state: '실패', seen: '다시 내림', root: m.root, accounts: m.accounts }).ok, true);
  assert.equal(장부.claim({ dir: a, account: A, root: m.root, accounts: m.accounts, now: NOW + 1000 }).ok, true);
  row = 결과(a).판;
  assert.deepEqual(row[0].앞시도.map((x) => [x.상태, x.게시물ID, x.확인]), [['실패', 'OLDVIDEO', 내림.확인], ['실패', undefined, '다시 내림']]);
  assert.equal(row[0].확인, undefined);
});

test('끝 예약됨 · 게시됨이 「거는 중」을 닫으려면 표에 그 걸기의 줄이 있어야 한다 — 다른 작업본이 닫은 끊긴 걸기를 되살아난 회차가 예약됨으로 적어 같은 칸이 두 번 걸리지 않게(P1-장2)', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const HOUR = 3600000;
  const one = (o) => ({ root: w.one.root, accounts: w.one.accounts, registry, account: A, ...o });
  const two = (o) => ({ root: w.two.root, accounts: w.two.accounts, registry, account: A, ...o });
  const 올라옴 = (from, to) => fs.copyFileSync(path.join(from, '게시', '게시결과.json'), path.join(to, '게시', '게시결과.json'));
  const 표줄 = (name) => Object.values(JSON.parse(fs.readFileSync(registry, 'utf8')).칸).filter((e) => e.편 === name);
  const 걸린 = (root) => 장부.registryHolds(root, { registry }).map((h) => `${h.piece}:${h.state}`).sort();
  let day = 20;
  const 두편 = () => { day += 1; const K = `2026-11-${day}T13:00:00+07:00`; return [w.둘다(`LAB_${day}가`, K), w.둘다(`LAB_${day}나`, K, `b${day}`)]; };

  // ① one이 건 「거는 중」이 올라와 있다(3시간째) → two가 「실패」로 닫는다 → two에서 같은 칸의 다른 편이 걸린다 → 죽은 줄 알았던 one이 끝낸다
  {
    const [[a1, a2], [, b2]] = 두편();
    assert.equal(장부.claim(one({ dir: a1, now: NOW })).ok, true);
    올라옴(a1, a2);
    assert.equal(장부.finish(two({ dir: a2, state: '실패', now: NOW + 3 * HOUR })).ok, true);
    assert.equal(장부.claim(two({ dir: b2, now: NOW + 3 * HOUR + 1000 })).ok, true, '표에서 풀린 칸에 다른 편이 걸린다');
    for (const o of [{ state: '예약됨', id: 'yt-a' }, { state: '게시됨', url: 'https://youtu.be/yt-a' }]) {
      const late = 장부.finish(one({ dir: a1, now: NOW + 3 * HOUR + 2000, ...o }));
      assert.equal(late.ok, false, `되살아난 회차의 끝 ${o.state}은 받지 않는다`);
      assert.match(late.why, /칸 장부에 이 걸기.*줄이 없다/);
      assert.ok(late.why.includes(`그 칸은 지금 ${path.basename(b2)}(거는 중`), late.why);
      assert.match(late.why, /풀기/);
    }
    assert.equal(결과(a1).판[0].상태, '거는 중', '줄은 그대로다');
    assert.deepEqual(걸린(w.two.root), [`${path.basename(b2)}:거는 중`], '그 칸에는 한 편만 걸려 있다');
    // 안내대로 풀고 다시 걸면 걸기가 그 칸의 다른 편을 보고 거절한다(두 번 걸림이 드러난다)
    assert.equal(장부.release({ dir: a1, account: A, why: '표에 줄이 없다 — 예약 목록을 읽음', root: w.one.root, now: NOW + 3 * HOUR + 3000, registry }).ok, true);
    const again = 장부.claim(one({ dir: a1, now: NOW + 3 * HOUR + 4000 }));
    assert.equal(again.ok, false);
    assert.match(again.why, new RegExp(`같은 칸의 ${path.basename(b2)}`));
  }

  // ② two가 풀기로 거뒀지만 그 칸을 아무도 잡지 않았으면 받는다 — 표 줄을 다시 적는다(11-12 다시 검수 3 P1-되1: 「줄이 없다」만으로 거절하던 동안에는
  //    안내의 풀기 → 걸기가 판본 관문 · 막힌 계정 · 판 지문에 막혀 플랫폼에 걸린 판이 장부 어디에도 없이 남았다). 두 번 걸림은 없다 — 그 칸은 이 판이 잡는다
  {
    const [[c1, c2], [, d2]] = 두편();
    assert.equal(장부.claim(one({ dir: c1, now: NOW })).ok, true);
    올라옴(c1, c2);
    assert.equal(장부.release({ dir: c2, account: A, why: '끊긴 걸기 — 예약 목록에 없음', root: w.two.root, now: NOW + 3 * HOUR, registry }).ok, true);
    assert.deepEqual(표줄(path.basename(c1)), []);
    const late = 장부.finish(one({ dir: c1, state: '예약됨', seen: '스튜디오 예약 목록에 걸려 있음', now: NOW + 3 * HOUR + 1000 }));
    assert.equal(late.ok, true, late.why);
    assert.deepEqual(표줄(path.basename(c1)).map((e) => e.상태), ['예약됨'], '표 줄을 다시 적는다');
    const other = 장부.claim(two({ dir: d2, now: NOW + 3 * HOUR + 2000 }));
    assert.equal(other.ok, false, '그 칸에 다른 편은 걸리지 않는다');
    assert.match(other.why, new RegExp(`같은 칸의 ${path.basename(c1)}`));
  }

  // ③ 보통 길은 그대로다 — 건 사본이 아닌 곳에서(올라온 줄) 닫아도 표에 그 걸기의 줄이 있으면 받는다: 2시간 안(살아 있는 줄) · 2시간 뒤 모두
  for (const 뒤 of [HOUR / 2, 3 * HOUR]) {
    const [[e1, e2], [, f2]] = 두편();
    assert.equal(장부.claim(one({ dir: e1, now: NOW })).ok, true);
    올라옴(e1, e2);
    const done = 장부.finish(two({ dir: e2, state: '예약됨', id: 'yt-e', now: NOW + 뒤 }));
    assert.equal(done.ok, true, done.why);
    assert.equal(장부.claim(two({ dir: f2, now: NOW + 뒤 + 1000 })).ok, false, '그 칸은 계속 잡혀 있다');
  }

  // ④ 예약됨 → 게시됨(걸기를 닫는 것이 아니다)은 표의 줄을 보지 않는다
  {
    const [[g1]] = 두편();
    assert.equal(장부.claim(one({ dir: g1, now: NOW })).ok, true);
    assert.equal(장부.finish(one({ dir: g1, state: '예약됨', id: 'yt-g', now: NOW + 60000 })).ok, true);
    fs.rmSync(registry, { force: true });
    assert.equal(장부.finish(one({ dir: g1, state: '게시됨', url: 'https://youtu.be/yt-g', now: NOW + 2 * 60000 })).ok, true);
  }
});

test('풀기는 표 줄의 때가 푼 줄의 시각과 같을 때만 다른 작업본의 끊긴 줄을 거둔다 — 건 사본이 예약됨으로 끝낸(안 올린) 예약은 2시간이 지나도 남는다(P2-장5)', (t) => {
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const HOUR = 3600000;
  const K = '2026-11-25T13:00:00+07:00';
  const [a1, a2] = w.둘다('LAB_가', K);
  const [, b2] = w.둘다('LAB_나', K, 'b');
  const one = (o) => ({ root: w.one.root, accounts: w.one.accounts, registry, account: A, ...o });
  const two = (o) => ({ root: w.two.root, accounts: w.two.accounts, registry, account: A, ...o });
  assert.equal(장부.claim(one({ dir: a1, now: NOW })).ok, true);
  fs.copyFileSync(path.join(a1, '게시', '게시결과.json'), path.join(a2, '게시', '게시결과.json')); // two는 올라온 옛 「거는 중」을 들고 있다
  assert.equal(장부.finish(one({ dir: a1, state: '예약됨', id: 'yt1', now: NOW + 60000 })).ok, true); // one은 예약됨으로 끝냈다(안 올림) — 표 줄의 때가 바뀐다
  // 2시간 넘어 two가 옛 「거는 중」을 푼다 — 제 줄은 풀리지만 표의 줄(다른 예약)은 남아야 한다
  assert.equal(장부.release({ dir: a2, account: A, why: '끊긴 걸기로 보고 풂', root: w.two.root, now: NOW + 3 * HOUR, registry }).ok, true);
  const 표 = Object.values(JSON.parse(fs.readFileSync(registry, 'utf8')).칸).filter((e) => e.편 === 'LAB_가');
  assert.equal(표.length, 1, '건 사본의 「예약됨」 줄은 남는다');
  assert.equal(표[0].상태, '예약됨');
  const blocked = 장부.claim(two({ dir: b2, now: NOW + 3 * HOUR + 1000 }));
  assert.equal(blocked.ok, false, '같은 칸의 다른 편은 여전히 막힌다');
  assert.match(blocked.why, /같은 칸의 LAB_가/);
});

test('시각이 이미 지난 돌림 판은 걸지 않는다 — 다시 짜게 하고, 이미 플랫폼에 올라간 판을 장부에 되살릴 때만 --이미올림으로 받는다(P2-모4)', async (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00'); // = 한국 15:00
  const before = Date.parse('2026-11-20T14:59:00+09:00');
  const after = Date.parse('2026-11-20T15:01:00+09:00');
  const base = { account: A, root: m.root, accounts: m.accounts };
  const late = 장부.claim({ ...base, dir: a, now: after });
  assert.equal(late.ok, false, '지난 칸의 돌림 판은 걸리지 않는다');
  assert.match(late.why, /판 시각이 이미 지났다/);
  assert.match(late.why, /돌림표\.js --다시 --쓰기/);
  assert.equal(fs.existsSync(path.join(a, '게시', '게시결과.json')), false, '줄이 안 생긴다');
  // 읽은 것이 너무 짧은 --이미올림은 받지 않는다
  assert.equal(장부.claim({ ...base, dir: a, now: after, already: '봄' }).ok, false);
  // 그 시각에 이미 플랫폼에 올라가 있는 판을 장부에 되살린다 — 읽은 것이 줄에 남고, 다시 올리지 않고 게시됨으로 닫는다
  const seen = '스튜디오 콘텐츠 목록 11-20 13:00 공개됨 — 영상 abc123';
  const back = 장부.claim({ ...base, dir: a, now: after, already: seen });
  assert.equal(back.ok, true, back.why);
  assert.equal(결과(a).판[0].이미올림, seen);
  assert.equal(장부.finish({ ...base, dir: a, state: '게시됨', seen, now: after + 1000 }).ok, true);
  // 시각이 남은 판은 그대로 걸리고, 줄에 이미올림을 적지 않는다
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  assert.equal(장부.claim({ ...base, dir: b, now: before, already: seen }).ok, true);
  assert.equal('이미올림' in 결과(b).판[0], false);
  // 손으로 단 판(돌림 아님)은 시각이 지나도 건다 — 바로 올리는 플랫폼의 판은 판 시각 뒤에 건다
  const c = m.편('LAB_다', '2026-11-19T13:00:00+07:00', 'c');
  준비고침(c, (p) => { delete p.판[0].돌림; delete p.판[0].지문; });
  const hand = 장부.claim({ ...base, dir: c, now: after });
  assert.equal(hand.ok, true, hand.why);
  // 명령 — --지금(시험용) · --이미올림
  const d = m.편('LAB_라', '2026-11-22T13:00:00+07:00', 'd');
  const r1 = await 명령(m.root, '걸기', d, A, '--지금', '2026-11-22T15:30:00+09:00');
  assert.equal(r1.code, 1, r1.out);
  assert.match(r1.out, /판 시각이 이미 지났다/);
  const r2 = await 명령(m.root, '걸기', d, A, '--지금', '2026-11-22T15:30:00+09:00', '--이미올림', seen);
  assert.equal(r2.code, 0, r2.out);
  assert.equal(결과(d).판[0].이미올림, seen);
});

// ── 11-12 저녁 — Fable 5.2 다시 검수 3의 남은 P1(지1 · A-2 · 되1 · F-3 · 지금1)과 쓸날 ──
test('게시글 지문은 그 계정 판의 글만 읽는다 — 다른 판 원고가 안 읽혀도 이 판의 지문 · 걸기 · 견줌은 그대로고, 돌림 판은 제 글을 못 읽으면 걸지 않는다(다시 검수 3 P1-지1 · A-2)', (t) => {
  const 돌림표 = require('../tools/돌림표.js');
  const m = 마당();
  t.after(m.cleanup);
  const accounts = { ...m.accounts, 'lab-vn-youtube': { ...m.accounts[A], countryCode: 'VN', timeZone: 'Asia/Ho_Chi_Minh' } };
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  const 원고 = path.join(a, '게시', '판본', 'TH', '원고_youtube.json');
  const 남의원고 = path.join(a, '게시', '원고_vn.json');
  fs.writeFileSync(원고, JSON.stringify({ title: 'อย่ากินนะ', caption: 'คำนี้แปลว่าอะไร' }));
  fs.writeFileSync(남의원고, JSON.stringify({ title: 'Đừng ăn', caption: 'Câu này nghĩa là gì' }));
  // 같은 편의 다른 계정 판(이미 나간 판)이 준비.json에서 이 판보다 앞에 있다
  준비고침(a, (p) => {
    p.판[0].원고 = '게시/판본/TH/원고_youtube.json';
    p.판.unshift({ 계정: 'lab-vn-youtube', 파일: '게시/판본/TH/video.mp4', 원고: '게시/원고_vn.json', 시각: '2026-11-10T13:00:00+07:00' });
  });
  const 걸때 = 장부.postTextSha(a, A);
  assert.notEqual(걸때, 장부.postTextSha(a, 'lab-vn-youtube'), '계정마다 제 판의 글');
  // 다른 판 원고에 병합 충돌 표식 — 고치기 전에는 이 계정의 지문 읽기까지 던졌다(편의 모든 판 글을 읽었다)
  fs.writeFileSync(남의원고, '<<<<<<< HEAD\n{"title": "Đừng ăn"}');
  assert.equal(장부.postTextSha(a, A), 걸때, '다른 판 원고가 안 읽혀도 이 판의 지문은 같다');
  assert.throws(() => 장부.postTextSha(a, 'lab-vn-youtube'), (e) => e.code === 장부.TEXT_UNREADABLE && /못 읽은 파일 게시\/원고_vn\.json — /.test(e.message) && /원고_vn\.json$/.test(e.file));
  const c = 장부.claim({ dir: a, account: A, root: m.root, accounts, now: NOW });
  assert.equal(c.ok, true, c.why);
  assert.equal(결과(a).판[0].게시글지문, 걸때, '다른 판 원고가 깨져 있어도 걸 때 지문이 적힌다');
  assert.equal(장부.finish({ dir: a, account: A, state: '예약됨', id: 'yt1', root: m.root, accounts, now: NOW + 1000 }).ok, true);
  const 준비 = () => JSON.parse(fs.readFileSync(path.join(a, '게시', '준비.json'), 'utf8'));
  const 내판 = () => 준비().판.find((p) => p.계정 === A);
  const 문제 = () => 돌림표.bookedVersionProblem(a, 준비(), 내판(), 결과(a).판[0], { accounts });
  assert.equal(문제(), null, '걸린 판은 조용하다 — 다른 판 원고가 안 읽히는 것은 이 판의 일이 아니다(헛내림)');
  // 걸린 판 제 원고가 안 읽히면 「바뀜」이 아니라 「못 읽음」이다 — 못 읽은 파일 이름과 함께
  fs.writeFileSync(원고, '<<<<<<< HEAD\n{"title": "อย่ากินนะ"}');
  const p = 문제();
  assert.deepEqual([p.key, p.changed, p.text, p.unreadable], ['TH', false, true, true]);
  assert.match(p.file, /원고_youtube\.json$/);
  assert.match(p.why, /건 뒤의 게시글을 읽지 못해 걸 때 글과 견줄 수 없다\(못 읽은 파일 게시\/판본\/TH\/원고_youtube\.json — /);
  assert.equal(돌림표.bookedTextProblem(a, 내판(), 결과(a).판[0]).unreadable, true);
  // 읽히면: 걸 때와 다르면 「바뀜」(unreadable 아님), 같으면 조용
  fs.writeFileSync(원고, JSON.stringify({ title: 'อย่ากินนะ!', caption: 'คำนี้แปลว่าอะไร' }));
  assert.deepEqual([문제().text, 문제().unreadable], [true, undefined]);
  fs.writeFileSync(원고, JSON.stringify({ title: 'อย่ากินนะ', caption: 'คำนี้แปลว่าอะไร' }));
  assert.equal(문제(), null);

  // A-2 — 걸 때 제 글을 못 읽는 돌림 판은 걸지 않는다(지문 없이 걸리면 그 뒤 글을 고쳐도 영영 조용하다). 손으로 단 판은 전처럼 지문 없이 건다
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  fs.writeFileSync(path.join(b, '게시', '판본', 'TH', '원고_youtube.json'), '{"title": "깨진');
  준비고침(b, (q) => { q.판[0].원고 = '게시/판본/TH/원고_youtube.json'; });
  const no = 장부.claim({ dir: b, account: A, root: m.root, accounts, now: NOW });
  assert.equal(no.ok, false);
  assert.match(no.why, /이 판의 게시글을 읽지 못했다\(못 읽은 파일 게시\/판본\/TH\/원고_youtube\.json — .*걸 때의 글 지문을 적을 수 없어 걸지 않는다/);
  assert.equal(fs.existsSync(path.join(b, '게시', '게시결과.json')), false);
  준비고침(b, (q) => { delete q.판[0].돌림; delete q.판[0].지문; });
  assert.equal(장부.claim({ dir: b, account: A, root: m.root, accounts, now: NOW }).ok, true, '손으로 단 판');
  assert.equal('게시글지문' in 결과(b).판[0], false);
});

test('플랫폼에 걸린 판을 장부에 되살려 적는 길이 다른 관문에 막히지 않는다 — 걸기는 칸(이미 걸림 · 표의 줄)을 판본 관문보다 먼저 보고, --이미올림은 판본 · 막힌 계정 · 판 지문 관문을 넘고, 끝은 그 칸이 비어 있으면 받는다(다시 검수 3 P1-되1 · F-3)', (t) => {
  const 돌림표 = require('../tools/돌림표.js');
  const w = 두마당();
  t.after(w.cleanup);
  const { registry } = w;
  const HOUR = 3600000;
  const one = (o) => ({ root: w.one.root, accounts: w.one.accounts, registry, account: A, ...o });
  const two = (o) => ({ root: w.two.root, accounts: w.two.accounts, registry, account: A, ...o });
  const 표 = () => JSON.parse(fs.readFileSync(registry, 'utf8')).칸;
  const 표줄 = (name) => Object.values(표()).filter((e) => e.편 === name);
  const seen = '스튜디오 예약 목록 11-21 13:00 예약됨 — 글 첫 줄 같음';

  // ① 표에만 줄이 남은 판(건 사본은 지워졌다 · 플랫폼에는 걸려 있다) — 그사이 판본이 뜻 검수에서 떨어졌다
  {
    const [a1, a2] = w.둘다('LAB_가', '2026-11-21T13:00:00+07:00');
    assert.equal(장부.claim(one({ dir: a1, now: NOW })).ok, true);
    assert.equal(장부.finish(one({ dir: a1, state: '예약됨', id: 'yt-a', now: NOW + 1000 })).ok, true);
    // 건 사본이 지워졌다 — 표의 줄이 가리키는 자리를 없는 경로로
    const reg = JSON.parse(fs.readFileSync(registry, 'utf8'));
    for (const e of Object.values(reg.칸)) e.자리 = path.join(w.one.root, '..', '지워진-사본');
    fs.writeFileSync(registry, JSON.stringify(reg));
    준비고침(a2, (p) => { p.돌림.판본.TH.검수.뜻.결과 = '고칠 것'; });
    // 걸기 — 판본 거절 글이 아니라 「읽을 수 없다 … 예약 목록을 읽은 뒤」 안내가 먼저 나온다(고치기 전: 판본 거절 글만 보였다)
    const first = 장부.claim(two({ dir: a2, now: NOW + HOUR }));
    assert.equal(first.ok, false);
    assert.match(first.why, /그 작업본을 읽을 수 없다.*그 플랫폼 예약 목록을 읽은 뒤 「풀기 LAB_가 lab-th-youtube --까닭/);
    assert.doesNotMatch(first.why, /검수가 서지 않은 판본/);
    // 안내대로 — 풀기 → 걸기. 그냥 걸면 판본 관문이 막고(뜻 검수 고칠 것), --이미올림으로 되살려 적으면 받는다
    assert.equal(장부.release({ dir: a2, account: A, why: '예약 목록에 걸려 있음 — 줄을 거두고 다시 적는다', root: w.two.root, now: NOW + HOUR + 1000, registry }).ok, true);
    const plain = 장부.claim(two({ dir: a2, now: NOW + HOUR + 2000 }));
    assert.equal(plain.ok, false);
    assert.match(plain.why, /판본 TH: 뜻 검수 고칠 것 — 검수가 서지 않은 판본은 걸지 않는다/);
    assert.match(plain.why, /--이미올림/);
    assert.equal(장부.claim(two({ dir: a2, now: NOW + HOUR + 2000, already: '봄' })).ok, false, '읽은 것이 너무 짧으면 받지 않는다');
    const back = 장부.claim(two({ dir: a2, now: NOW + HOUR + 3000, already: seen }));
    assert.equal(back.ok, true, back.why);
    assert.equal(결과(a2).판[0].이미올림, seen);
    assert.match(결과(a2).판[0].넘은관문, /판본 TH: 뜻 검수 고칠 것/);
    assert.equal(장부.finish(two({ dir: a2, state: '예약됨', seen, now: NOW + HOUR + 4000 })).ok, true);
    assert.equal(표줄('LAB_가').length, 1, '표에 줄이 다시 선다');
    // 줄이 서니 걸린 뒤 알림이 그 판을 본다(내릴 수 있다) — 고치기 전에는 줄 없음 · 표 줄 0 · 알림 없음
    const prep = JSON.parse(fs.readFileSync(path.join(a2, '게시', '준비.json'), 'utf8'));
    assert.match(돌림표.bookedVersionProblem(a2, prep, prep.판[0], 결과(a2).판[0], { accounts: w.two.accounts }).why, /뜻 검수 고칠 것/);
    // 그 칸은 잡혀 있다 — 같은 칸의 다른 편은 걸리지 않는다
    const [, n2] = w.둘다('LAB_가2', '2026-11-21T13:00:00+07:00', 'n');
    assert.equal(장부.claim(two({ dir: n2, now: NOW + HOUR + 5000 })).ok, false);
  }

  // ② --이미올림은 막힌 계정 · 판 지문 다름도 넘는다(되살려 적는 줄의 영상 지문은 판에 적힌 지문 — 올라가 있는 것은 그 영상이다). 칸은 넘지 못한다
  {
    const [b1] = w.둘다('LAB_나', '2026-11-22T13:00:00+07:00', 'b');
    const 막힌 = { [A]: { ...w.one.accounts[A], dailyBlocked: '11-12 경고' } };
    assert.match(장부.claim(one({ dir: b1, accounts: 막힌, now: NOW })).why, /막힌 계정이다/);
    fs.writeFileSync(path.join(b1, '게시', '판본', 'TH', 'video.mp4'), '다시 구움');
    const back = 장부.claim(one({ dir: b1, accounts: 막힌, now: NOW, already: seen }));
    assert.equal(back.ok, true, back.why);
    assert.equal(결과(b1).판[0].지문, 지문('b'), '판에 적힌 지문(올라가 있는 영상)');
    assert.match(결과(b1).판[0].넘은관문, /판 파일이 돌림표가 적은 지문과 다르다/);
    const [c1] = w.둘다('LAB_나2', '2026-11-22T13:00:00+07:00', 'c');
    const clash = 장부.claim(one({ dir: c1, now: NOW, already: seen }));
    assert.equal(clash.ok, false, '--이미올림으로도 같은 칸의 다른 편은 못 넘는다');
    assert.match(clash.why, /같은 칸에 이미 LAB_나/);
  }

  // ③ 이미 걸린 판은 판본이 떨어져 있어도 「이미 예약됨」이 먼저다
  {
    const [d1] = w.둘다('LAB_다', '2026-11-23T13:00:00+07:00', 'd');
    assert.equal(장부.claim(one({ dir: d1, now: NOW })).ok, true);
    assert.equal(장부.finish(one({ dir: d1, state: '예약됨', id: 'yt-d', now: NOW + 1000 })).ok, true);
    준비고침(d1, (p) => { p.돌림.판본.TH.검수.뜻.결과 = '고칠 것'; });
    assert.equal(장부.claim(one({ dir: d1, now: NOW + 2000 })).why, '이미 예약됨');
  }

  // ④ 끝 — 「거는 중」을 닫는데 표에 그 걸기의 줄이 없어도 그 칸이 비어 있으면 받고 표 줄을 다시 적는다(다른 작업본이 풀기로 거둔 뒤 · 표 줄이 청소된 뒤).
  //    판본이 그사이 떨어졌어도 받는다 — 끝은 판본을 묻지 않는다(고치기 전: 거절 → 안내의 걸기가 판본 관문에 막혀 줄 없음 · 표 줄 0)
  {
    const [e1, e2] = w.둘다('LAB_라', '2026-11-24T13:00:00+07:00', 'e');
    const [, f2] = w.둘다('LAB_라2', '2026-11-24T13:00:00+07:00', 'f');
    assert.equal(장부.claim(one({ dir: e1, now: NOW })).ok, true);
    fs.copyFileSync(path.join(e1, '게시', '게시결과.json'), path.join(e2, '게시', '게시결과.json'));
    assert.equal(장부.release({ dir: e2, account: A, why: '끊긴 걸기로 봄', root: w.two.root, now: NOW + 3 * HOUR, registry }).ok, true);
    assert.deepEqual(표줄('LAB_라'), []);
    준비고침(e1, (p) => { p.돌림.판본.TH.검수.뜻.결과 = '고칠 것'; });
    const late = 장부.finish(one({ dir: e1, state: '예약됨', seen, now: NOW + 3 * HOUR + 1000 }));
    assert.equal(late.ok, true, late.why);
    assert.deepEqual(표줄('LAB_라').map((x) => x.상태), ['예약됨'], '표 줄을 다시 적는다');
    const blocked = 장부.claim(two({ dir: f2, now: NOW + 3 * HOUR + 2000 }));
    assert.equal(blocked.ok, false, '그 칸은 잡혀 있다');
  }

  // ⑤ 그 칸의 다른 편 표 줄이 이미 풀린 줄(건 작업본에서 풀기 · 실패)이면 빈 칸이다 — 받는다
  {
    const [g1, g2] = w.둘다('LAB_마', '2026-11-25T13:00:00+07:00', 'g');
    const [, h2] = w.둘다('LAB_마2', '2026-11-25T13:00:00+07:00', 'h');
    assert.equal(장부.claim(one({ dir: g1, now: NOW })).ok, true);
    fs.copyFileSync(path.join(g1, '게시', '게시결과.json'), path.join(g2, '게시', '게시결과.json'));
    assert.equal(장부.finish(two({ dir: g2, state: '실패', now: NOW + 3 * HOUR })).ok, true);
    assert.equal(장부.claim(two({ dir: h2, now: NOW + 3 * HOUR + 1000 })).ok, true);
    // 다른 편이 잡고 있는 동안은 거절(P1-장2 그대로)
    assert.equal(장부.finish(one({ dir: g1, state: '예약됨', seen, now: NOW + 3 * HOUR + 2000 })).ok, false);
    // 그 편이 풀렸다 — 표에는 줄이 남아 있어도(게시결과만 손으로 실패로) 참이 풀려 있으면 빈 칸
    assert.equal(장부.finish(two({ dir: h2, state: '실패', now: NOW + 3 * HOUR + 3000 })).ok, true);
    const late = 장부.finish(one({ dir: g1, state: '예약됨', seen, now: NOW + 3 * HOUR + 4000 }));
    assert.equal(late.ok, true, late.why);
    assert.deepEqual(표줄('LAB_마').map((x) => x.상태), ['예약됨']);
  }

  // ⑥ 같은 편을 다른 작업본이 다시 걸었으면(내린 뒤 다시 거는 보통 길) 되살아난 옛 회차의 끝은 받지 않는다 — 같은 칸에 같은 편이 두 번 걸린다(독립 검수)
  for (const 닫기 of ['실패', '풀기']) {
    const day = 닫기 === '실패' ? 26 : 27;
    const [i1, i2] = w.둘다(`LAB_바${day}`, `2026-11-${day}T13:00:00+07:00`, `i${day}`);
    assert.equal(장부.claim(one({ dir: i1, now: NOW })).ok, true);
    fs.copyFileSync(path.join(i1, '게시', '게시결과.json'), path.join(i2, '게시', '게시결과.json'));
    if (닫기 === '실패') assert.equal(장부.finish(two({ dir: i2, state: '실패', now: NOW + 3 * HOUR })).ok, true);
    else assert.equal(장부.release({ dir: i2, account: A, why: '끊긴 걸기', root: w.two.root, now: NOW + 3 * HOUR, registry }).ok, true);
    assert.equal(장부.claim(two({ dir: i2, now: NOW + 3 * HOUR + 1000 })).ok, true, '같은 편을 다시 건다');
    assert.equal(장부.finish(two({ dir: i2, state: '예약됨', id: 'yt-two', now: NOW + 3 * HOUR + 2000 })).ok, true);
    const late = 장부.finish(one({ dir: i1, state: '예약됨', id: 'yt-one', now: NOW + 3 * HOUR + 3000 }));
    assert.equal(late.ok, false, `되살아난 회차의 끝은 받지 않는다(${닫기})`);
    assert.match(late.why, /같은 편을 다른 작업본이 다시 걸었다/);
    assert.equal(결과(i1).판[0].상태, '거는 중');
    assert.equal(표줄(`LAB_바${day}`).length, 1);
  }

  // ⑥-2 다시 건 작업본이 그 뒤 지워졌어도(보관) 되살아난 옛 회차의 끝은 받지 않는다 — 못 읽는 자리의 줄은 표를 믿는다(11-12 Fable 5.2 검수 N1)
  {
    const [j1, j2] = w.둘다('LAB_사', '2026-12-05T13:00:00+07:00', 'j');
    assert.equal(장부.claim(one({ dir: j1, now: NOW })).ok, true);
    fs.copyFileSync(path.join(j1, '게시', '게시결과.json'), path.join(j2, '게시', '게시결과.json'));
    assert.equal(장부.finish(two({ dir: j2, state: '실패', now: NOW + 3 * HOUR })).ok, true);
    assert.equal(장부.claim(two({ dir: j2, now: NOW + 3 * HOUR + 1000 })).ok, true, '같은 편을 다시 건다');
    assert.equal(장부.finish(two({ dir: j2, state: '예약됨', id: 'yt-two', now: NOW + 3 * HOUR + 2000 })).ok, true);
    fs.rmSync(j2, { recursive: true, force: true });
    const late = 장부.finish(one({ dir: j1, state: '예약됨', id: 'yt-one', now: NOW + 3 * HOUR + 3000 }));
    assert.equal(late.ok, false, '다시 건 작업본이 지워져도 받지 않는다');
    assert.match(late.why, /같은 편을 다른 작업본이 다시 걸었다/);
    assert.equal(결과(j1).판[0].상태, '거는 중');
    assert.equal(표줄('LAB_사').length, 1);
  }

  // ⑦ 첫 판 확인 전 계정 — 그사이 다른 칸에 다른 편이 걸렸으면 끝을 받지 않는다(판 하나 한도)
  {
    const v = 두마당();
    t.after(v.cleanup);
    const uno = (o) => ({ root: v.one.root, registry: v.registry, account: A, ...o });
    const dos = (o) => ({ root: v.two.root, registry: v.registry, account: A, ...o });
    const 첫판 = { [A]: { ...v.one.accounts[A], postRouteVerified: '첫판' } };
    const [j1, j2] = v.둘다('LAB_사', '2026-11-28T13:00:00+07:00', 'j');
    const [, k2] = v.둘다('LAB_사2', '2026-11-29T13:00:00+07:00', 'k');
    assert.equal(장부.claim(uno({ dir: j1, accounts: 첫판, now: NOW })).ok, true);
    fs.copyFileSync(path.join(j1, '게시', '게시결과.json'), path.join(j2, '게시', '게시결과.json'));
    assert.equal(장부.finish(dos({ dir: j2, accounts: 첫판, state: '실패', now: NOW + 3 * HOUR })).ok, true);
    assert.equal(장부.claim(dos({ dir: k2, accounts: 첫판, now: NOW + 3 * HOUR + 1000 })).ok, true, '다른 칸의 다른 편');
    const late = 장부.finish(uno({ dir: j1, accounts: 첫판, state: '예약됨', id: 'yt-j', now: NOW + 3 * HOUR + 2000 }));
    assert.equal(late.ok, false);
    assert.match(late.why, /첫 판 확인 전 계정의 다른 판/);
  }
});

test('--지금은 시험용이다 — --폴더가 git 작업본 밖일 때만 받고, 표의 14일 청소는 실제 시각보다 뒤의 「지금」으로 지우지 않는다(다시 검수 3 P1-지금1)', async (t) => {
  const m = 마당();
  t.after(m.cleanup);
  // ① 운영 명령(--폴더 없음) — 편 폴더를 보기도 전에 거절한다(아무것도 쓰지 않는다)
  const run = (...args) => new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(__dirname, '..', 'tools', '게시장부.js'), ...args]);
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => resolve({ code, out }));
  });
  for (const cmd of ['걸기', '끝', '풀기']) {
    const r = await run(cmd, 'LAB_없는편_시험', 'lab-없는계정', '--지금', '2020-01-01T00:00:00+09:00');
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /--지금은 시험용이다 — --폴더가 git 작업본 밖\(임시 폴더\)일 때만 받는다/);
  }
  // ② --폴더가 git 작업본 안이면 거절(다른 작업본을 가리켜 운영 표를 건드리는 길)
  const 안 = fs.mkdtempSync(path.join(시험자리, '게시장부-작업본-'));
  t.after(() => fs.rmSync(안, { recursive: true, force: true }));
  fs.mkdirSync(path.join(안, '.git'));
  const 안마당 = path.join(안, 'docs', '마케팅');
  fs.mkdirSync(안마당, { recursive: true });
  const r2 = await run('걸기', 'LAB_가', A, '--폴더', 안마당, '--지금', 그날);
  assert.equal(r2.code, 2, r2.out);
  assert.match(r2.out, /--지금은 시험용이다/);
  assert.equal(fs.existsSync(path.join(안, '.tmp')), false, '표를 만들지 않았다');
  // ③ 작업본 밖 임시 폴더에서는 그대로 받는다(다른 시험들이 쓰는 길) · 값이 시각이 아니면 2
  const a = m.편('LAB_가', '2026-11-20T13:00:00+07:00');
  assert.equal((await 명령(m.root, '걸기', a, A, '--지금', '어제')).code, 2);
  assert.equal((await 명령(m.root, '걸기', a, A, '--지금', 그날)).code, 0);

  // ④ 14일 청소 — 「지금」을 20일 뒤로 줘도 실제 시각으로는 14일이 안 지난 다른 계정의 표 줄은 남는다(고치기 전: 지워졌다)
  const m2 = 마당();
  t.after(m2.cleanup);
  const real = Date.now();
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const iso = (ms) => `${day(ms)}T13:00:00+07:00`;
  const b = m2.편('LAB_나', iso(real + 3 * 86400000));
  assert.equal(장부.claim({ dir: b, account: A, root: m2.root, accounts: m2.accounts, now: real }).ok, true);
  const regFile = path.join(m2.root, '.게시장부', '칸.json');
  const reg = JSON.parse(fs.readFileSync(regFile, 'utf8'));
  reg.칸[`lab-구경꾼|${day(real - 2 * 86400000)}|13:00`] = { 편: 'LAB_구경', 상태: '예약됨', 때: new Date(real - 3 * 86400000).toISOString(), 자리: path.join(m2.root, '..', '다른-사본') };
  reg.칸[`lab-구경꾼|${day(real - 30 * 86400000)}|13:00`] = { 편: 'LAB_옛구경', 상태: '게시됨', 때: new Date(real - 31 * 86400000).toISOString(), 자리: path.join(m2.root, '..', '다른-사본') };
  fs.writeFileSync(regFile, JSON.stringify(reg));
  assert.equal(장부.release({ dir: b, account: A, why: '시험', root: m2.root, now: real + 20 * 86400000 }).ok, true);
  const after = Object.values(JSON.parse(fs.readFileSync(regFile, 'utf8')).칸).map((e) => e.편).sort();
  assert.deepEqual(after, ['LAB_구경'], '실제로 14일이 안 지난 줄은 남고(먼 뒤의 「지금」으로 지우지 않는다), 실제로 14일이 지난 줄만 지워진다');
});

test('쓸날 — 쓸날 없는(「미정」) 노래 원본의 돌림 판 · 쓸날 전 날짜의 돌림 판은 걸지 않는다(걸기 · 올리기 전 검사 ⑩ · 돌림표 --다시가 같은 셈)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const acc = { [A]: { ...m.accounts[A], dailyFormats: ['이야기', '노래'] } };
  const 걸기 = (dir, extra = {}) => 장부.claim({ dir, account: A, root: m.root, accounts: acc, now: NOW, ...extra });
  const a = m.편('LAB_노래_가', '2026-11-20T21:00:00+07:00');
  준비고침(a, (p) => { p.돌림.형식 = '노래'; p.돌림.쓸날 = '2026-11-21'; });
  assert.equal(걸기(a).ok, false, '쓸날 전 날짜의 돌림 판은 걸리지 않는다(고치기 전: 걸렸다)');
  준비고침(a, (p) => { delete p.돌림.쓸날; });
  assert.match(걸기(a).why, /노래 원본에 「돌림」\.쓸날이 없다\(쓸날 = 21:00 노래 칸을 여는 날\) — 걸지 않는다/);
  for (const 빈 of [null, '']) { 준비고침(a, (p) => { p.돌림.쓸날 = 빈; }); assert.match(걸기(a).why, /쓸날이 없다/, JSON.stringify(빈)); }
  준비고침(a, (p) => { p.돌림.쓸날 = '미정'; });
  assert.match(걸기(a).why, /「돌림」\.쓸날이 「미정」이다/);
  준비고침(a, (p) => { p.돌림.쓸날 = '2026-11-21'; });
  assert.match(걸기(a).why, /판의 현지 날짜\(2026-11-20\)가 이 원본의 쓸날\(2026-11-21\) 전이다/);
  assert.equal(fs.existsSync(path.join(a, '게시', '게시결과.json')), false);
  준비고침(a, (p) => { p.돌림.쓸날 = '2026-11-20'; });
  assert.equal(걸기(a).ok, true, '쓸날 당일(현지 날짜)부터 건다');
  // 이야기 원본 — 쓸날이 없으면 묻지 않고, 「미정」이면 걸지 않고, 쓸날 전 날짜면 걸지 않는다
  const b = m.편('LAB_나', '2026-11-21T13:00:00+07:00', 'b');
  준비고침(b, (p) => { p.돌림.쓸날 = '미정'; });
  assert.match(걸기(b).why, /쓸날이 「미정」이다/);
  준비고침(b, (p) => { p.돌림.쓸날 = '2026-12-01'; });
  assert.match(걸기(b).why, /쓸날\(2026-12-01\) 전이다/);
  준비고침(b, (p) => { delete p.돌림.쓸날; });
  assert.equal(걸기(b).ok, true);
  // 손으로 단 판(씨앗 판)은 쓸날을 묻지 않는다
  const c = m.편('LAB_노래_다', '2026-11-22T21:00:00+07:00', 'c');
  준비고침(c, (p) => { p.돌림.형식 = '노래'; delete p.판[0].돌림; delete p.판[0].지문; });
  assert.equal(걸기(c).ok, true);
  assert.equal(장부.readyDayWhy({ 돌림: { 형식: '노래', 쓸날: '2026-11-20' } }, { 시각: '2026-11-19T23:30:00+09:00' }, { timeZone: 'Pacific/Auckland' }), null, '현지 날짜로 센다(오클랜드는 이미 11-20)');
});

// 12-03 교차 검수(lab-automation-4tracks-20261203) GB1 — 두 채널 자동 판(「두채널자동」 — tools/두채널편성.js가 단 나라 판본 판)도 걸 때 판본 검수를 본다.
// 고치기 전에는 「돌림」 판만 판본을 봐서, 영상 지문이 그대로면 CN 판본 뜻 검수가 「고칠 것」이어도 걸렸다.
test('걸기는 두 채널 자동 판도 판본 검수가 서 있어야 건다 — 영상 지문은 그대로인데 CN 뜻 검수가 고칠 것이면 거절, 통과면 21:00 이야기 판도 건다(GB1)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const CN = 'lab-cn-xiaohongshu';
  const acc = { [CN]: { brand: 'LAB', platform: 'xiaohongshu', countryCode: 'CN', language: 'zh-Hans', timeZone: 'Asia/Shanghai', dailyTimes: ['13:00', '21:00'],
    dailyFormats: ['이야기', '노래'], dailyTimesFrom: '미정', dailyLine: 'LAB 두 채널', rotationSeed: true, postRouteVerified: true } };
  fs.writeFileSync(path.join(m.root, 'sns-계정.json'), JSON.stringify({ accounts: acc }));
  const dir = path.join(m.root, 'LAB_물고기_mn_20261101');
  fs.mkdirSync(path.join(dir, '게시', '판본', 'CN'), { recursive: true });
  const body = 'cn-video';
  const 글 = JSON.stringify({ 줄: ['鱼'] });
  fs.writeFileSync(path.join(dir, '게시', '판본', 'CN', 'video.mp4'), body);
  fs.writeFileSync(path.join(dir, '게시', '판본', 'CN', '글.json'), 글);
  const plate = { 계정: CN, 파일: '게시/판본/CN/video.mp4', 시각: '2026-11-20T21:00:00+08:00', 언어: 'zh-Hans', 지문: 지문(body), 두채널자동: true };
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB',
    돌림: { 형식: '이야기', 쓸날: '2026-11-01', 판본: { CN: { 언어: 'zh-Hans', 파일: '게시/판본/CN/video.mp4', 글: '게시/판본/CN/글.json',
      검수: { 뜻: { 결과: '고칠 것', 지문: 지문(글) }, 글자: { 결과: '통과', 지문: 지문(body) } } } } }, 판: [plate] }));
  const 걸기 = () => 장부.claim({ dir, account: CN, root: m.root, accounts: acc, now: NOW });

  const 떨어짐 = 걸기();
  assert.equal(떨어짐.ok, false, '뜻 검수가 고칠 것인 판본의 두 채널 자동 판이 걸렸다');
  assert.match(떨어짐.why, /판본 CN: 뜻 검수 고칠 것 — 검수가 서지 않은 판본은 걸지 않는다/);
  assert.match(떨어짐.why, /판에서 빼고 node tools\/두채널편성\.js --쓰기로 다시 채운다/);
  assert.equal(fs.existsSync(path.join(dir, '게시', '게시결과.json')), false, '거절된 걸기는 줄을 남기지 않는다');
  // 쓸날 전 날짜의 판도 거절한다
  준비고침(dir, (p) => { p.돌림.판본.CN.검수.뜻.결과 = '통과'; p.돌림.쓸날 = '2026-11-21'; });
  assert.match(걸기().why, /판의 현지 날짜\(2026-11-20\)가 이 원본의 쓸날\(2026-11-21\) 전이다 — 걸지 않는다\(판에서 빼고 node tools\/두채널편성\.js --쓰기로 다시 채운다\)/);
  // 검수가 다 서 있으면 21:00 이야기 판(원장 칸 형식은 노래)도 걸린다 — 닫힌 칸 · 칸 형식 셈은 돌림 판만이다
  준비고침(dir, (p) => { p.돌림.쓸날 = '2026-11-01'; });
  const ok = 걸기();
  assert.equal(ok.ok, true, ok.why);
  assert.equal(결과(dir).판[0].지문, 지문(body));

  // 걸린 뒤 판본 뜻 검수가 떨어지면 bookedVersionProblem(예약큐 · 올리기 전 검사가 부른다)이 두 채널 자동 판도 잡는다
  const 돌림표 = require('../tools/돌림표.js');
  const row = { 계정: CN, 상태: '예약됨', 지문: 지문(body) };
  const read = () => JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8'));
  assert.equal(돌림표.bookedVersionProblem(dir, read(), plate, row, { accounts: acc }), null, '통과면 조용하다');
  준비고침(dir, (p) => { p.돌림.판본.CN.검수.뜻.결과 = '고칠 것'; });
  const stale = 돌림표.bookedVersionProblem(dir, read(), plate, row, { accounts: acc });
  assert.equal(stale && stale.key, 'CN');
  assert.match(stale.why, /뜻 검수 고칠 것/);
  assert.equal(돌림표.bookedVersionProblem(dir, read(), { ...plate, 두채널자동: undefined }, row, { accounts: acc }), null, '손으로 단 판은 보지 않는다');
});
