'use strict';
// 최종 확인 예약 작업이 쓰는 「대기 · 고칠편 · 맡기 · 놓기」(11-15 유호님 「예약으로 바꿔」).
// 11-14 최종 확인 세션의 감시가 꺼진 뒤 고친 판 여덟 편이 19시간 다시 보이지 않았다 — 예약 회차가 scan()으로 찾고,
// 제작 회차는 needsFix()로 미흡 편을 먼저 고친다. 두 회차가 같은 편을 보지 않게 맡음 표시를 둔다(11-15 Fable 검수 P1 · P2 반영).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const lockDir = fs.mkdtempSync(path.join(os.tmpdir(), '최종확인맡음-'));
process.env.SYNK_FINAL_LOCK_DIR = lockDir;
const 묶음 = require('../tools/lib/게시묶음.js');
const 확인 = require('../tools/lib/최종확인.js');
const CLI = path.join(__dirname, '..', 'tools', '최종확인.js');

function repo(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '최종확인대기-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tools'));
  fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
  return root;
}

// 편 하나 — 영상은 지문만 보므로 몇 바이트면 된다
function piece(root, name, { 브랜드 = 'synkbrief', 슬롯 = '2026-11-20', 상태 = '완성', 결과 = '확인할 것', 판시각, 게시결과 } = {}) {
  const dir = path.join(root, 'docs', '마케팅', name);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  fs.writeFileSync(path.join(dir, '게시', 'final.mp4'), `영상 ${name}`);
  const 시각 = 판시각 || `${슬롯}T21:00:00+09:00`;
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드, 슬롯, 상태, 최종본: '게시/final.mp4', 검사: { 결과 },
    판: [{ 계정: `${브랜드}-instagram`, 파일: '게시/final.mp4', 시각 }, { 계정: `${브랜드}-youtube`, 파일: '게시/final.mp4', 시각 }] }));
  if (게시결과) fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: 게시결과 }));
  return dir;
}

test('최종확인 CLI는 기록 성공 직후에만 한 건을 남기고 스풀 쓰기 실패 시에도 출력과 종료 코드가 같다', t => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_민감한편명_20261214');
  const spoolDir = path.join(root, 'spool');
  const run = (flag, target, ...args) => spawnSync(process.execPath, [CLI, dir, ...args], {
    encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: 'child-v8', SYNK_SPOOL_IN_TEST: flag, SYNK_LEARNING_SPOOL_DIR: target },
  });
  const args = ['통과', '--메모', '비공개 메모 010-1111-2222', '--독립검수', '비공개 독립 검수'];
  assert.equal(run('1', spoolDir, '통과', '--메모', '독립 검수 누락').status, 2);
  const skipped = run('0', spoolDir, ...args);
  assert.equal(skipped.status, 0);
  assert.equal(fs.existsSync(spoolDir), false);
  for (const target of [spoolDir, path.join(dir, '게시', 'final.mp4')]) {
    const actual = run('1', target, ...args);
    assert.deepEqual([actual.status, actual.stdout, actual.stderr], [0, skipped.stdout, skipped.stderr]);
  }
  const files = fs.readdirSync(spoolDir).filter(n => /^seg-.*\.jsonl$/.test(n));
  assert.equal(files.length, 1);
  const text = fs.readFileSync(path.join(spoolDir, files[0]), 'utf8');
  assert.doesNotMatch(text, /민감한편명|비공개|010-1111-2222|final\.mp4/);
  assert.equal(JSON.parse(text).chosenAction.verdict, 'pass');
});

const root마케팅 = (root) => path.join(root, 'docs', '마케팅');
const 차례 = (root) => Object.fromEntries(확인.scan(root마케팅(root)).map((x) => [x.편, x.차례]));

test('기록 없는 완성 편 · 영상이 바뀐 미흡 편은 「다시 볼 차례」, 그대로인 미흡 편은 「고칠 차례」, 통과 편은 「열림」', (t) => {
  const root = repo(t);
  piece(root, 'synkbrief_새편_20261115');
  const 고친 = piece(root, 'yuhobuilds_고친편_20261113', { 브랜드: 'yuhobuilds', 슬롯: '2026-11-16' });
  확인.write(묶음.load(고친), '미흡', '끝 3초가 약함', { 갈래: '끝약함' });
  fs.writeFileSync(path.join(고친, '게시', 'final.mp4'), '다시 렌더한 영상');
  const 그대로 = piece(root, 'synkbrief_그대로_20261113', { 슬롯: '2026-11-17' });
  확인.write(묶음.load(그대로), '미흡', '6초 멈춘 표', { 갈래: '멈춘화면' });
  const 통과 = piece(root, 'synkbrief_통과_20261113', { 슬롯: '2026-11-18' });
  확인.write(묶음.load(통과), '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  piece(root, 'synkbrief_만드는중_20261114', { 상태: '제작 중(미흡 — 고치는 중)' });
  piece(root, 'synkbrief_검사걸림_20261114', { 결과: '고칠 것' });
  piece(root, 'LAB_다른브랜드_20261114', { 브랜드: 'LAB' });
  piece(root, 'synkbrief_옛편_20261101', { 슬롯: '2026-11-02' });
  // 다 나간 뒤 영상 파일만 바뀐 편은 다시 볼 까닭이 없다(11-15 Fable 검수 P2)
  const 나감 = piece(root, 'synkbrief_나감_20261114', { 슬롯: '2026-11-14',
    게시결과: [{ 계정: 'synkbrief-instagram', 상태: '게시됨' }, { 계정: 'synkbrief-youtube', 상태: '게시됨' }] });
  확인.write(묶음.load(나감), '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  fs.writeFileSync(path.join(나감, '게시', 'final.mp4'), '나간 뒤 다시 렌더');
  assert.deepEqual(차례(root), {
    'synkbrief_새편_20261115': '다시 볼 차례',
    'yuhobuilds_고친편_20261113': '다시 볼 차례',
    'synkbrief_그대로_20261113': '고칠 차례',
    'synkbrief_통과_20261113': '열림',
    'synkbrief_만드는중_20261114': '제작 중',
    'synkbrief_검사걸림_20261114': '검사 고칠 것',
    'synkbrief_나감_20261114': '이미 나감',
  });
  const list = 확인.scan(root마케팅(root));
  assert.deepEqual(list.map((x) => x.슬롯), [...list.map((x) => x.슬롯)].sort(), '슬롯 순');
  assert.equal(path.basename(list.find((x) => x.편 === 'synkbrief_새편_20261115').볼영상), 'final.mp4');
  assert.match(list.find((x) => x.편 === 'yuhobuilds_고친편_20261113').까닭, /영상이 바뀌었다/);
});

test('기록 없이 판이 모두 게시됨 · 예약됨인 편(관문 앞에 나간 편)은 「이미 걸림」 — 하나라도 안 걸렸으면 다시 볼 차례', (t) => {
  const root = repo(t);
  piece(root, 'synkbrief_다걸림_20261110', { 슬롯: '2026-11-11', 판시각: '2026-11-14T21:00:00+09:00',
    게시결과: [{ 계정: 'synkbrief-instagram', 상태: '취소됨' }, { 계정: 'synkbrief-instagram', 상태: '게시됨' }, { 계정: 'synkbrief-youtube', 상태: '예약됨' }] });
  piece(root, 'synkbrief_반만_20261110', { 슬롯: '2026-11-11', 판시각: '2026-11-14T21:00:00+09:00',
    게시결과: [{ 계정: 'synkbrief-instagram', 상태: '게시됨' }, { 계정: 'synkbrief-youtube', 상태: '취소됨' }] });
  assert.deepEqual(차례(root), { 'synkbrief_다걸림_20261110': '이미 걸림', 'synkbrief_반만_20261110': '다시 볼 차례' });
});

test('고칠편은 브랜드 · 슬롯 3일 안 — 지난 슬롯은 「지남」으로 내고, 더 지난 편과 영상을 고친 편은 뺀다', (t) => {
  const root = repo(t);
  for (const [name, 슬롯, 브랜드] of [['synkbrief_내일_20261114', '2026-11-16', 'synkbrief'], ['synkbrief_어제_20261112', '2026-11-14', 'synkbrief'],
    ['synkbrief_오래됨_20261105', '2026-11-08', 'synkbrief'], ['yuhobuilds_남의것_20261114', '2026-11-16', 'yuhobuilds']]) {
    const dir = piece(root, name, { 슬롯, 브랜드 });
    확인.write(묶음.load(dir), '미흡', '사람이 굳음', { 갈래: '사람굳음' });
  }
  const 고친 = piece(root, 'synkbrief_고침_20261114', { 슬롯: '2026-11-17' });
  확인.write(묶음.load(고친), '미흡', '끝 약함', { 갈래: '끝약함' });
  fs.writeFileSync(path.join(고친, '게시', 'final.mp4'), '고친 판');
  const mine = 확인.needsFix(root마케팅(root), 'synkbrief', '2026-11-15');
  assert.deepEqual(mine.map((x) => [x.편, x.지남]), [['synkbrief_어제_20261112', true], ['synkbrief_내일_20261114', false]]);
  assert.deepEqual(확인.needsFix(root마케팅(root), '', '2026-11-15').map((x) => x.편), ['synkbrief_어제_20261112', 'synkbrief_내일_20261114', 'yuhobuilds_남의것_20261114']);
});

test('맡기: 다른 회차가 2시간 안에 맡은 편은 거절, 같은 회차는 시각을 잇고, 2시간이 지나면 낡는다', (t) => {
  const root = repo(t);
  const bundle = 묶음.load(piece(root, 'synkbrief_맡기_20261115'));
  const now = Date.parse('2026-11-15T03:00:00Z');
  assert.throws(() => 확인.take(bundle, ''), /--누가/);
  assert.equal(확인.take(bundle, '회차 A', now).ok, true);
  assert.equal(확인.take(bundle, '회차 A', now + 90 * 60e3).ok, true, '같은 회차는 시각을 새로 찍는다');
  const no = 확인.take(bundle, '회차 B', now + 3 * 3600e3);
  assert.equal(no.ok, false, '다시 찍은 시각에서 2시간이 안 됐다');
  assert.match(no.까닭, /회차 A/);
  assert.equal(확인.take(bundle, '회차 B', now + 4 * 3600e3).ok, true, '2시간 넘게 시각을 잇지 않으면 낡는다');
});

test('판정을 써도 맡음은 남고, 올린 뒤 놓기가 「판정 끝」을 남겨 따라오지 못한 작업본의 회차도 같은 영상을 다시 맡지 않는다(Fable 검수 P1)', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_겹침_20261115');
  const 다른작업본 = repo(t);
  const 옛사본 = piece(다른작업본, 'synkbrief_겹침_20261115');
  fs.copyFileSync(path.join(dir, '게시', 'final.mp4'), path.join(옛사본, '게시', 'final.mp4'));
  const a = 묶음.load(dir);
  assert.equal(확인.take(a, '회차 A').ok, true);
  확인.write(a, '작은 흠', '넥타이 매듭이 컷마다 조금 다름', { 갈래: '소품튐', 독립검수: '시험 — 그대로 내도 된다' });
  assert.equal(확인.lockOf(a)?.누가, '회차 A', '판정을 써도 올리기 전에는 맡음이 남는다');
  const 이음 = 확인.take(a, '회차 A');
  assert.equal(이음.ok, true, '판정 뒤(차례 「열림」)에도 같은 회차는 시각을 잇는다(Fable 재검수 P1)');
  assert.equal(이음.이음, true);
  const b = 묶음.load(옛사본);
  assert.equal(확인.take(b, '회차 B').ok, false);
  const mark = 확인.finish(a, '회차 A', { onOrigin: () => true });
  assert.equal(mark.끝남, '작은 흠');
  assert.equal(확인.lockOf(a), null, '판정 끝 표시는 진행 중 맡음이 아니다');
  const again = 확인.take(b, '회차 B', Date.now() + 10 * 3600e3);
  assert.equal(again.ok, false, '기록이 없는 옛 작업본에서도 같은 영상은 나이와 상관없이 다시 맡지 않는다');
  assert.match(again.까닭, /작은 흠/);
  assert.equal(확인.scan(root마케팅(다른작업본))[0].차례, '판정 끝');
  assert.equal(확인.take(a, '회차 C').ok, false, '판정이 있는 작업본에서는 차례가 「열림」이라 맡지 않는다');
  fs.writeFileSync(path.join(옛사본, '게시', 'final.mp4'), '새로 고친 판');
  assert.equal(확인.take(묶음.load(옛사본), '회차 B').ok, true, '영상이 바뀌면 다시 맡는다');
});

test('놓기: 판정을 origin에 못 올렸으면 「판정 끝」을 남기지 않고 맡음만 지운다 — 다음 회차가 다시 본다(Fable 재검수 P1)', (t) => {
  const root = repo(t);
  const a = 묶음.load(piece(root, 'synkbrief_못올림_20261115'));
  assert.equal(확인.take(a, '회차 A').ok, true);
  확인.write(a, '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  // 시험 저장소는 git이 아니라 origin/master에 기록이 없다 — 기본 originHas가 false를 낸다
  const m = 확인.finish(a, '회차 A');
  assert.equal(m.끝남, null);
  assert.match(m.까닭, /origin/);
  assert.equal(확인.readLock(a), null);
  const 다른작업본 = repo(t);
  const 옛사본 = piece(다른작업본, 'synkbrief_못올림_20261115');
  fs.copyFileSync(path.join(a.dir, '게시', 'final.mp4'), path.join(옛사본, '게시', 'final.mp4'));
  assert.equal(확인.take(묶음.load(옛사본), '회차 B').ok, true, '기록이 없는 작업본의 다음 회차가 다시 맡는다');
});

test('통과했는데 판정보다 먼저 걸린 자동 등록 중지 표식에 막힌 편은 「등록 기다림」 — 판정 뒤 표식(사람이 내림) · 이미 등록된 편은 「열림」', (t) => {
  const root = repo(t);
  const mark = (dir, 시각) => fs.writeFileSync(path.join(dir, '게시', '작업실_자동등록중지.json'), JSON.stringify({ 중지: true, 시각 }));
  const 앞표식 = piece(root, 'synkbrief_앞표식_20261114', { 슬롯: '2026-11-16' });
  mark(앞표식, '2026-11-13T11:06:44.843Z');
  확인.write(묶음.load(앞표식), '작은 흠', '넥타이 매듭이 컷마다 조금 다름', { 갈래: '소품튐', 독립검수: '시험 — 그대로 내도 된다' });
  const 뒤표식 = piece(root, 'synkbrief_뒤표식_20261114', { 슬롯: '2026-11-16' });
  확인.write(묶음.load(뒤표식), '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  mark(뒤표식, new Date(Date.now() + 60e3).toISOString());
  const 등록됨 = piece(root, 'synkbrief_등록됨_20261114', { 슬롯: '2026-11-16', 게시결과: [{ 계정: 'synkbrief-instagram', 상태: '승인 대기' }] });
  mark(등록됨, '2026-11-13T11:06:44.843Z');
  확인.write(묶음.load(등록됨), '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  assert.deepEqual(차례(root), { 'synkbrief_앞표식_20261114': '등록 기다림', 'synkbrief_뒤표식_20261114': '열림', 'synkbrief_등록됨_20261114': '열림' });
  const out = spawnSync(process.execPath, [CLI, '대기', '--폴더', root마케팅(root), '--json'], { encoding: 'utf8', env: { ...process.env, SYNK_FINAL_LOCK_DIR: lockDir } });
  assert.deepEqual(JSON.parse(out.stdout).등록할편.map((x) => x.편), ['synkbrief_앞표식_20261114']);
  assert.equal(확인.problem(묶음.load(앞표식)), null, '등록 관문은 그대로 연다(표식은 예약큐만 막는다)');
});

test('놓기: 판정 없이 손을 떼면 맡음을 지운다', (t) => {
  const root = repo(t);
  const bundle = 묶음.load(piece(root, 'synkbrief_놓기_20261115'));
  assert.equal(확인.take(bundle, '회차 A').ok, true);
  assert.equal(확인.finish(bundle, '회차 A').끝남, null);
  assert.equal(확인.readLock(bundle), null);
  assert.equal(확인.take(bundle, '회차 B').ok, true);
});

test('명령: 대기는 오늘과 뒤 슬롯 먼저 · 못 읽은 편은 따로, 고칠편 · 맡기 · 놓기', (t) => {
  const root = repo(t);
  const 새 = piece(root, 'synkbrief_새편_20261116', { 슬롯: '2026-11-19' });
  piece(root, 'yuhobuilds_먼저_20261115', { 브랜드: 'yuhobuilds', 슬롯: '2026-11-18' });
  piece(root, 'synkbrief_지난칸_20261112', { 슬롯: '2026-11-14' });
  const 깨짐 = path.join(root마케팅(root), 'synkbrief_깨짐_20261114', '게시');
  fs.mkdirSync(깨짐, { recursive: true });
  fs.writeFileSync(path.join(깨짐, '준비.json'), '{ 깨진 글');
  const 미흡 = piece(root, 'synkbrief_미흡_20261114', { 슬롯: '2099-01-01' });
  확인.write(묶음.load(미흡), '미흡', '숫자가 안 맞음', { 갈래: '숫자불일치' });
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args, '--폴더', root마케팅(root), '--오늘', '2026-11-15'], { encoding: 'utf8', env: { ...process.env, SYNK_FINAL_LOCK_DIR: lockDir } });
  assert.equal(run(새, '맡기', '--누가', '회차 A').status, 0);
  assert.equal(run(새, '맡기', '--누가', '회차 B').status, 1);
  assert.equal(run(path.join(root마케팅(root), 'synkbrief_깨짐_20261114'), '맡기', '--누가', '회차 A').status, 2, '읽지 못한 편은 끝 코드 2');
  const wait = run('대기');
  assert.equal(wait.status, 0, wait.stderr);
  const [head, broken] = wait.stdout.split('못 읽은 편');
  const lines = head.split('\n').filter((l) => / \| /.test(l));
  assert.deepEqual(lines.map((l) => l.split(' | ')[1]), ['yuhobuilds_먼저_20261115', 'synkbrief_새편_20261116', 'synkbrief_지난칸_20261112']);
  assert.match(lines[1], /맡음: 회차 A/);
  assert.match(broken, /synkbrief_깨짐_20261114/);
  const json = JSON.parse(run('대기', '--json').stdout);
  assert.equal(json.다시볼편.length, 3);
  assert.equal(json.못읽은편.length, 1);
  const fix = run('고칠편', 'synkbrief');
  assert.match(fix.stdout, /synkbrief_미흡_20261114/);
  assert.match(fix.stdout, /숫자가 안 맞음/);
  assert.equal(run(새, '놓기').status, 0);
  assert.doesNotMatch(run('대기').stdout, /맡음/);
  const empty = repo(t);
  assert.equal(spawnSync(process.execPath, [CLI, '대기', '--폴더', root마케팅(empty)], { encoding: 'utf8' }).stdout.trim(), '다시 볼 편 없음');
});

test.after(() => fs.rmSync(lockDir, { recursive: true, force: true }));

// 11-23 넘김 막기(설계 검토 GA1 · GA5): 대기열은 올리기 전 검사가 지금 판 영상을 쟀을 때만 — 검사 없음 · 검사 뒤 바뀐 영상 · 검사 뒤 더한 판 영상은
// 「검사 고칠 것」으로 고칠편에 뜬다. 이미 나간 판의 영상 · 「최종본」에만 있는 영상은 견주지 않고, 수정 시각만 다른 같은 영상은 지나간다.
test('대기열은 올리기 전 검사가 지금 영상을 잰 편만 — 검사 없음 · 검사 뒤 바뀜 · 더한 판은 「검사 고칠 것」(고칠편에 뜸)', (t) => {
  const root = repo(t);
  const 검사로 = (dir, 판들 = ['게시/final.mp4']) => {
    const prep = 묶음.readJson(path.join(dir, '게시', '준비.json'));
    const 파일 = 판들.map((rel) => {
      const f = path.join(dir, ...rel.split('/'));
      const st = fs.statSync(f);
      return { 경로: 묶음.rel(묶음.load(dir), f), 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(), sha256: require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex') };
    });
    prep.검사 = { 결과: '확인할 것', 파일 };
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep));
  };
  const 없음 = piece(root, 'synkbrief_검사없음_20261120');
  const p = 묶음.readJson(path.join(없음, '게시', '준비.json')); delete p.검사;
  fs.writeFileSync(path.join(없음, '게시', '준비.json'), JSON.stringify(p));
  검사로(piece(root, 'synkbrief_맞음_20261120'));
  const 바뀜 = piece(root, 'synkbrief_바뀜_20261120'); 검사로(바뀜);
  fs.writeFileSync(path.join(바뀜, '게시', 'final.mp4'), '검사 뒤 다시 렌더한 영상');
  const 시각만 = piece(root, 'synkbrief_시각만_20261120'); 검사로(시각만);
  const 뒤 = new Date(Date.now() + 60e3); fs.utimesSync(path.join(시각만, '게시', 'final.mp4'), 뒤, 뒤);
  // 더한 판: 검사 뒤 틱톡 판에 다른 영상을 붙임 → 다시 검사. 나간 판: 게시된 판의 영상은 기록에 없어도 된다
  const 더함 = piece(root, 'synkbrief_더함_20261120'); 검사로(더함);
  const 판더함 = (dir, 게시) => {
    fs.writeFileSync(path.join(dir, '게시', 'tt.mp4'), '틱톡 판');
    const q = 묶음.readJson(path.join(dir, '게시', '준비.json'));
    q.판.push({ 계정: 'synkbrief-tiktok', 파일: '게시/tt.mp4', 시각: '2026-11-20T21:00:00+09:00' });
    q.최종본 = ['게시/final.mp4', '게시/긴판.mp4'];
    fs.writeFileSync(path.join(dir, '게시', '긴판.mp4'), '최종본에만 있는 긴 판');
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(q));
    if (게시) fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'synkbrief-tiktok', 상태: '게시됨' }] }));
  };
  판더함(더함, false);
  const 나간판 = piece(root, 'synkbrief_나간판_20261120'); 검사로(나간판); 판더함(나간판, true);
  assert.deepEqual(차례(root), {
    'synkbrief_검사없음_20261120': '검사 고칠 것',
    'synkbrief_맞음_20261120': '다시 볼 차례',
    'synkbrief_바뀜_20261120': '검사 고칠 것',
    'synkbrief_시각만_20261120': '다시 볼 차례',
    'synkbrief_더함_20261120': '검사 고칠 것',
    'synkbrief_나간판_20261120': '다시 볼 차례',
  });
  const 고칠 = 확인.needsFix(root마케팅(root), '', '2026-11-20');
  assert.deepEqual(고칠.map((x) => [x.편, x.까닭.split(' — ')[0]]).sort(), [
    ['synkbrief_검사없음_20261120', '올리기 전 검사 기록이 없다'],
    ['synkbrief_더함_20261120', '올리기 전 검사 뒤 판 영상이 더해졌다(tt.mp4)'],
    ['synkbrief_바뀜_20261120', '올리기 전 검사 뒤 영상이 바뀌었다(final.mp4)'],
  ]);
});

// ── LAB 12-04 새 원본(12-03 유호님 「전부 진행해줘」) ──
// 편 폴더 날짜 20261204 이후 LAB 원본만 최종 확인 관문에 든다. 그 앞 원본은 나라 판본이 12-04 뒤에 걸려도 관문 밖이고,
// 통과한 원본에 나라 판본 판이 더해져도 원본 기록이 무효가 되지 않는다(판본은 글자 · 현지어 · 뜻 검수가 본다).
function labPiece(root, name, { 슬롯, 판본 = false, 판시각 } = {}) {
  const dir = piece(root, name, { 브랜드: 'LAB', 슬롯, 판시각 });
  const prepFile = path.join(dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  prep.판 = [{ 계정: 'lab-instagram', 파일: '게시/final.mp4', 시각: 판시각 || `${슬롯}T21:00:00+09:00` }, { 계정: 'lab-youtube', 파일: '게시/final.mp4', 시각: 판시각 || `${슬롯}T21:00:00+09:00` }];
  prep.돌림 = { 형식: '이야기', 쓸날: 슬롯, 멈춤: null, 예비: false, 판본: {} };
  if (판본) 판본더하기(dir, prep);
  fs.writeFileSync(prepFile, JSON.stringify(prep));
  return dir;
}
function 판본더하기(dir, prep) {
  fs.mkdirSync(path.join(dir, '게시', '판본', 'VN'), { recursive: true });
  fs.writeFileSync(path.join(dir, '게시', '판본', 'VN', 'video.mp4'), `베트남 판본 ${Math.random()}`);
  prep.돌림.판본.VN = { 언어: 'vi', 파일: '게시/판본/VN/video.mp4' };
  prep.판.push({ 계정: 'lab-vn-youtube', 파일: '게시/판본/VN/video.mp4', 시각: '2026-12-09T19:00:00+07:00', 돌림: true });
  // 손으로 더한 판본 판(「돌림」 표시 없음)도 판본 파일이면 원본 판이 아니다
  prep.판.push({ 계정: 'lab-vn-tiktok', 파일: '게시/판본/VN/video.mp4', 시각: '2026-12-10T19:00:00+07:00' });
}

test('LAB: 폴더 날짜 20261204 이후 새 원본은 관문에 들어 대기열에 뜨고, 그 앞 원본은 12-05 나라 판본이 걸려도 관문 밖이다', (t) => {
  const root = repo(t);
  const 새 = labPiece(root, 'LAB_새이야기_mn_20261204', { 슬롯: '2026-12-09' });
  const 옛 = labPiece(root, 'LAB_옛이야기_mn_20261203', { 슬롯: '2026-12-05', 판본: true });
  const 옛2 = labPiece(root, 'LAB_옛이야기둘_mn_20261130', { 슬롯: '2026-12-04', 판시각: '2026-12-06T21:00:00+09:00' });
  assert.equal(확인.LAB_FINAL_FROM, '2026-12-04');
  assert.equal(확인.LAB_FOLDER_FROM, '20261204');
  assert.ok(확인.BRANDS.has('LAB'));
  assert.equal(확인.required(묶음.load(새).prep, 새), true);
  assert.equal(확인.required(묶음.load(옛).prep, 옛), false, '12-03 폴더는 슬롯 · 판본이 12-05여도 관문 밖');
  assert.equal(확인.required(묶음.load(옛2).prep, 옛2), false, '11-30 폴더는 슬롯이 12-04여도 관문 밖');
  assert.equal(확인.problem(묶음.load(옛)), null);
  // 폴더를 모르는 옛 호출도 준비.json에 적힌 경로의 폴더 날짜로 가른다
  const 옛prep = { 브랜드: 'LAB', 슬롯: '2026-12-06', 최종본: 'docs/마케팅/LAB_옛이야기_mn_20261203/게시/final.mp4', 판: [{ 계정: 'lab-instagram', 파일: 'docs/마케팅/LAB_옛이야기_mn_20261203/게시/final.mp4', 시각: '2026-12-06T21:00:00+09:00' }] };
  assert.equal(확인.required(옛prep), false, '경로에 적힌 폴더 날짜가 12-03이면 관문 밖');
  assert.equal(확인.required({ ...옛prep, 최종본: 'docs/마케팅/LAB_새_mn_20261205/게시/final.mp4', 판: [] }), true);
  assert.equal(확인.required({ 브랜드: 'LAB', 슬롯: '2026-12-03' }), false, '경로도 없고 슬롯이 12-04 앞이면 관문 밖');
  // 폴더 날짜가 새것이어도 원본 칸(슬롯 · 원본 판 시각)이 12-04 앞이면 관문 밖 — 「돌림」 판 시각은 세지 않는다
  assert.equal(확인.required({ 브랜드: 'LAB', 슬롯: '2026-12-03', 판: [{ 시각: '2026-12-09T21:00:00+09:00', 돌림: true }] }, path.join(root, 'LAB_x_20261204')), false);
  assert.equal(확인.required({ 브랜드: 'LAB', 슬롯: '2026-12-03', 판: [{ 시각: '2026-12-05T21:00:00+09:00' }] }, path.join(root, 'LAB_x_20261204')), true);
  assert.deepEqual(차례(root), { 'LAB_새이야기_mn_20261204': '다시 볼 차례' }, '옛 LAB 원본은 대기열 · 고칠편에 뜨지 않는다');
  const out = spawnSync(process.execPath, [CLI, '대기', '--폴더', root마케팅(root), '--오늘', '2026-12-05'], { encoding: 'utf8' });
  assert.equal(out.status, 0);
  assert.match(out.stdout, /다시 볼 편 1개/);
  assert.match(out.stdout, /LAB_새이야기_mn_20261204/);
  assert.doesNotMatch(out.stdout, /LAB_옛이야기/);
  const 상태 = spawnSync(process.execPath, [CLI, 옛, '상태'], { encoding: 'utf8' });
  assert.equal(상태.status, 0);
  assert.match(상태.stdout, /관문 밖.*20261204 이후 새 원본만/);
  const 막힘 = spawnSync(process.execPath, [CLI, 새, '상태'], { encoding: 'utf8' });
  assert.equal(막힘.status, 1);
  assert.match(막힘.stdout, /통과 기록이 없다/);
});

test('LAB: 통과한 원본에 나라 판본 판이 더해져도 원본 기록은 그대로 열리고, 판본 영상은 지문 · 볼 영상 · 이미 나감 셈에 들지 않는다', (t) => {
  const root = repo(t);
  const dir = labPiece(root, 'LAB_판본더함_mn_20261205', { 슬롯: '2026-12-10' });
  확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  const 앞지문 = 확인.fingerprint(묶음.load(dir));
  assert.equal(확인.stage(묶음.load(dir)).차례, '열림');
  const prepFile = path.join(dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  판본더하기(dir, prep);
  fs.writeFileSync(prepFile, JSON.stringify(prep));
  const b = 묶음.load(dir);
  assert.deepEqual([...확인.videos(b).keys()].map((k) => path.basename(path.dirname(k)) + '/' + path.basename(k)), ['게시/final.mp4'], '나라 판본 영상은 지문에서 뺀다');
  assert.equal(확인.fingerprint(b), 앞지문);
  assert.equal(확인.problem(b), null, '판본이 더해져도 원본 기록은 무효가 아니다');
  assert.equal(확인.stage(b).차례, '열림');
  assert.equal(path.basename(확인.mainVideo(b)), 'final.mp4');
  assert.deepEqual(확인.원본판들(b).map((p) => p.account), ['lab-instagram', 'lab-youtube']);
  // 판본 영상을 다시 구워도 원본 기록은 그대로
  fs.writeFileSync(path.join(dir, '게시', '판본', 'VN', 'video.mp4'), '다시 구운 베트남 판본');
  assert.equal(확인.problem(묶음.load(dir)), null);
  // 원본 판이 모두 게시됨이면 판본 판이 아직 안 걸렸어도 「이미 나감」
  fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-instagram', 상태: '게시됨' }, { 계정: 'lab-youtube', 상태: '게시됨' }] }));
  assert.equal(확인.allBooked(묶음.load(dir), new Set(['게시됨'])), true);
  assert.equal(확인.stage(묶음.load(dir)).차례, '이미 나감');
  // 원본 영상이 바뀌면 다시 컷 전수
  fs.rmSync(path.join(dir, '게시', '게시결과.json'));
  fs.writeFileSync(path.join(dir, '게시', 'final.mp4'), '원본을 다시 렌더');
  assert.match(확인.problem(묶음.load(dir)), /영상이 바뀌었다/);
});

test('LAB: 작업실 대기열은 12-04 새 원본만 최종 확인을 요구한다 — 옛 원본은 통과 기록 없이도 그대로 대기열에 든다', (t) => {
  const 예약 = require('../tools/작업실예약.js');
  const root = repo(t);
  const 마케팅 = root마케팅(root);
  const 준비 = (dir, more) => { const f = path.join(dir, '게시', '준비.json'); const p = JSON.parse(fs.readFileSync(f, 'utf8')); Object.assign(p, more); fs.writeFileSync(f, JSON.stringify(p)); };
  const 옛 = labPiece(root, 'LAB_옛대기_mn_20261203', { 슬롯: '2026-12-08', 판본: true });
  const 새 = labPiece(root, 'LAB_새대기_mn_20261204', { 슬롯: '2026-12-09' });
  for (const d of [옛, 새]) 준비(d, { 작업실등록: true });
  assert.deepEqual(예약.readyFolders(마케팅).map((d) => path.basename(d)), ['LAB_옛대기_mn_20261203'], '새 원본은 최종 확인 전이라 대기열에 넣지 않는다');
  확인.write(묶음.load(새), '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  assert.deepEqual(예약.readyFolders(마케팅).map((d) => path.basename(d)).sort(), ['LAB_새대기_mn_20261204', 'LAB_옛대기_mn_20261203']);
});

// ── 12-03 교차 검수(lab-quality4) GA4: 「돌림」 표시가 빠진 나라 판본 판도 파일 · 원본이 「돌림」.판본 영상이면 판본 판이다 ──
test('GA4: 슬롯이 비고 12-06 나라 판본 영상만 쓰는 판(돌림 표시 없음)은 required() false — videos · 검사문제 · allBooked · mainVideo도 같은 판별', (t) => {
  const root = repo(t);
  const 판본prep = (판) => ({ 브랜드: 'LAB', 돌림: { 판본: { VN: { 언어: 'vi', 파일: '게시/판본/VN/video.mp4' } } }, 판 });
  const dir = path.join(root, 'docs', '마케팅', 'LAB_예시_20261204');
  // 파일이 같은 판 · 원본이 같은 판 · 저장소 기준 경로로 적은 판 — 모두 판본 판
  assert.equal(확인.required(판본prep([{ 계정: 'lab-vn-tiktok', 파일: '게시/판본/VN/video.mp4', 시각: '2026-12-06T19:00:00+07:00' }]), dir), false);
  assert.equal(확인.required(판본prep([{ 계정: 'lab-vn-tiktok', 원본: '게시/판본/VN/video.mp4', 파일: '게시/판본/VN/video_small.mp4', 시각: '2026-12-06T19:00:00+07:00' }]), dir), false);
  assert.equal(확인.required(판본prep([{ 계정: 'lab-vn-tiktok', 파일: 'docs/마케팅/LAB_예시_20261204/게시/판본/VN/video.mp4', 시각: '2026-12-06T19:00:00+07:00' }]), dir), false);
  assert.equal(확인.required(판본prep([{ 계정: 'lab-vn-tiktok', 파일: '게시/판본/VN/video.mp4', 시각: '2026-12-06T19:00:00+07:00' }])), false, 'dir 없이 불러도 같다');
  // 원본 영상을 쓰는 판이 12-06이면 관문에 든다
  assert.equal(확인.required(판본prep([{ 계정: 'lab-instagram', 파일: '게시/final.mp4', 시각: '2026-12-06T21:00:00+09:00' }]), dir), true);
  // 헬퍼 자체 — 두 브랜드는 늘 false, 「돌림」 표시는 늘 true
  assert.equal(확인.isRotationPlate({ 브랜드: 'synkbrief', 돌림: { 판본: { VN: { 파일: 'a.mp4' } } } }, { 파일: 'a.mp4' }), false);
  assert.equal(확인.isRotationPlate({ 브랜드: 'LAB' }, { 돌림: true }), true);
  // 묶음으로: 「원본」 칸만 판본 영상인 판도 원본 판에서 빠진다
  const lab = labPiece(root, 'LAB_원본칸_mn_20261205', { 슬롯: '2026-12-10' });
  const prepFile = path.join(lab, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  fs.mkdirSync(path.join(lab, '게시', '판본', 'VN'), { recursive: true });
  fs.writeFileSync(path.join(lab, '게시', '판본', 'VN', 'video.mp4'), '베트남 판본');
  prep.돌림.판본.VN = { 언어: 'vi', 파일: '게시/판본/VN/video.mp4' };
  prep.판.push({ 계정: 'lab-vn-reels', 원본: '게시/판본/VN/video.mp4', 시각: '2026-12-11T19:00:00+07:00' });
  prep.상태 = '완성';
  prep.검사 = { 결과: '확인할 것', 파일: [{ 경로: 'docs/마케팅/LAB_원본칸_mn_20261205/게시/final.mp4', 바이트: fs.statSync(path.join(lab, '게시', 'final.mp4')).size, 수정: new Date(fs.statSync(path.join(lab, '게시', 'final.mp4')).mtimeMs).toISOString() }] };
  fs.writeFileSync(prepFile, JSON.stringify(prep));
  const b = 묶음.load(lab);
  assert.deepEqual(확인.원본판들(b).map((p) => p.account), ['lab-instagram', 'lab-youtube']);
  assert.deepEqual([...확인.videos(b).keys()].map((k) => path.basename(k)), ['final.mp4']);
  assert.equal(path.basename(확인.mainVideo(b)), 'final.mp4');
  assert.equal(확인.검사문제(b), null, '판본 판 영상은 「검사」.파일에 없어도 더해진 판으로 보지 않는다');
  fs.writeFileSync(path.join(lab, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-instagram', 상태: '게시됨' }, { 계정: 'lab-youtube', 상태: '게시됨' }] }));
  assert.equal(확인.allBooked(묶음.load(lab), new Set(['게시됨'])), true);
});

// ── 12-04 r2 교차 검수 GA4 · GPT 신규 P1: 경로는 `..`을 풀어 완전 일치로만 견주고, 끝부분만 같은 다른 폴더 파일은 묶지 않는다 ──
test('r2 GA4: 「게시/임시/../VN.mp4」는 「게시/VN.mp4」와 같은 판본 영상이라 판본 판으로 빠진다', () => {
  const 판본prep = (판) => ({ 브랜드: 'LAB', 돌림: { 판본: { VN: { 언어: 'vi', 파일: '게시/VN.mp4' } } }, 판 });
  const dir = path.join(os.tmpdir(), 'docs', '마케팅', 'LAB_예시_20261204');
  const p = { 계정: 'lab-vn-tiktok', 파일: '게시/임시/../VN.mp4' };
  assert.equal(확인.isRotationPlate(판본prep([p]), p), true, 'dir 없이 글로만 견줘도 같다');
  assert.equal(확인.isRotationPlate({ prep: 판본prep([p]), dir }, p), true, 'dir 기준으로 풀어도 같다');
  assert.equal(확인.isRotationPlate({ prep: 판본prep([p]), dir }, { 파일: '.\\게시\\VN.mp4' }), true, '역슬래시 · ./ 도 푼다');
  assert.equal(확인.required(판본prep([{ ...p, 시각: '2026-12-06T19:00:00+07:00' }]), dir), false);
});

test('r2 GPT 신규 P1: 「원본.mp4」와 「VN/원본.mp4」는 끝부분만 같은 다른 파일이라 원본 판이 그대로 남는다', () => {
  const 판본prep = (판) => ({ 브랜드: 'LAB', 돌림: { 판본: { VN: { 언어: 'vi', 파일: 'VN/원본.mp4' } } }, 판 });
  const dir = path.join(os.tmpdir(), 'docs', '마케팅', 'LAB_예시_20261204');
  const 원본 = { 계정: 'lab-instagram', 파일: '원본.mp4', 시각: '2026-12-06T21:00:00+09:00' };
  assert.equal(확인.isRotationPlate(판본prep([원본]), 원본), false, 'dir 없이');
  assert.equal(확인.isRotationPlate({ prep: 판본prep([원본]), dir }, 원본), false, 'dir 기준');
  assert.equal(확인.required(판본prep([원본]), dir), true, '원본 판이라 관문에 든다');
  // 반대 방향(판본이 짧은 이름, 판이 긴 이름)도 다르다
  const 거꾸로 = { 브랜드: 'LAB', 돌림: { 판본: { VN: { 파일: '원본.mp4' } } } };
  assert.equal(확인.isRotationPlate(거꾸로, { 파일: 'VN/원본.mp4' }), false);
});

// ── 12-04 r3 GPT P1 #1 · #2: 경로 하나는 뿌리 하나로만 푼다(편 폴더와 저장소에 함께 대입하지 않는다) ──
test('r3 GPT P1 #1: 편 폴더 기준 「./게시/원본.mp4」와 저장소 바로 아래 「게시/원본.mp4」(절대 경로)는 다른 파일이다', () => {
  const dir = 'C:/repo/docs/LAB_원본_20261204';
  assert.equal(확인.경로같음('./게시/원본.mp4', 'C:/repo/게시/원본.mp4', dir), false);
  assert.equal(확인.경로같음('./게시/원본.mp4', 'C:/repo/docs/LAB_원본_20261204/게시/원본.mp4', dir), true, '편 폴더 안 절대 경로와는 같다');
  const 판본prep = { 브랜드: 'LAB', 돌림: { 판본: { VN: { 파일: 'C:/repo/게시/원본.mp4' } } } };
  assert.equal(확인.isRotationPlate({ prep: 판본prep, dir }, { 파일: './게시/원본.mp4' }), false, '원본 판이 판본 판으로 빠지지 않는다');
});

test('r3 GPT P1 #2: 대문자 Docs 편 폴더에서도 「VN/원본.mp4」와 「docs/LAB_…/VN/원본.mp4」는 같은 파일이다(Windows 경로)', () => {
  const dir = 'C:/repo/Docs/LAB_원본_20261204';
  assert.equal(확인.repoRoot(dir).replace(/\\/g, '/').toLowerCase(), 'c:/repo');
  assert.equal(확인.경로같음('VN/원본.mp4', 'docs/LAB_원본_20261204/VN/원본.mp4', dir), true);
  assert.equal(확인.경로같음('원본.mp4', 'docs/LAB_원본_20261204/VN/원본.mp4', dir), false);
});

test('r3 GPT P1 #1: 단일정규경로 — 절대 · docs/ · 편 폴더 · 글만 네 갈래', () => {
  assert.equal(확인.단일정규경로('.\\게시\\임시\\..\\VN.mp4'), '게시/VN.mp4');
  assert.equal(확인.repoRoot(path.join(os.tmpdir(), 'x')), null, 'docs가 없으면 저장소 뿌리를 모른다');
  const dir = path.join(os.tmpdir(), 'r3', 'docs', '마케팅', 'LAB_예시_20261204');
  assert.equal(확인.단일정규경로('docs/a.mp4', dir), path.join(os.tmpdir(), 'r3', 'docs', 'a.mp4'));
  assert.equal(확인.단일정규경로('게시/a.mp4', dir), path.join(dir, '게시', 'a.mp4'));
});

test('r4 GPT P1: 드라이브 없는 루트 경로 「\\repo\\docs\\…\\게시\\vn.mp4」는 편 폴더 드라이브에 붙어 「게시/vn.mp4」와 같다(Windows 경로)', () => {
  const dir = 'C:/repo/docs/LAB_예_20261204';
  const 루트 = '\\repo\\docs\\LAB_예_20261204\\게시\\vn.mp4';
  assert.equal(확인.단일정규경로(루트, dir), path.win32.join('C:\\', 'repo', 'docs', 'LAB_예_20261204', '게시', 'vn.mp4'));
  assert.equal(확인.경로같음(루트, '게시/vn.mp4', dir), true);
  assert.equal(확인.경로같음('/repo/docs/LAB_예_20261204/게시/vn.mp4', 'docs/LAB_예_20261204/게시/vn.mp4', dir), true, '슬래시 루트도 같다');
  assert.equal(확인.경로같음(루트, '게시/원본.mp4', dir), false);
  const prep = { 브랜드: 'LAB', 돌림: { 판본: { VN: { 파일: 루트 } } } };
  assert.equal(확인.isRotationPlate({ prep, dir }, { 파일: '게시/vn.mp4' }), true);
});

// ── 12-04 Ubuntu CI 빨간불: Linux(POSIX) 갈래도 역슬래시 · ./ · .. 를 풀어 같은 파일로 본다 ──
// 실행 OS와 상관없이 POSIX 갈래를 타도록 process.platform을 잠시 linux로 바꾼다(모듈은 path.posix를 직접 쓴다)
function linux처럼(t) {
  const 원래 = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...원래, value: 'linux' });
  t.after(() => Object.defineProperty(process, 'platform', 원래));
}
test('Linux 갈래: 「.\\게시\\VN.mp4」 · 「게시/임시/../VN.mp4」는 편 폴더 기준 「게시/VN.mp4」와 같다', (t) => {
  linux처럼(t);
  const dir = '/tmp/ci/docs/마케팅/LAB_예시_20261204';
  assert.equal(확인.단일정규경로('.\\게시\\VN.mp4', dir), '/tmp/ci/docs/마케팅/LAB_예시_20261204/게시/VN.mp4');
  assert.equal(확인.단일정규경로('게시/임시/../VN.mp4', dir), '/tmp/ci/docs/마케팅/LAB_예시_20261204/게시/VN.mp4');
  assert.equal(확인.단일정규경로('.\\게시\\임시\\..\\VN.mp4'), '게시/VN.mp4', 'dir 없이 글로만');
  assert.equal(확인.경로같음('.\\게시\\VN.mp4', '게시/VN.mp4', dir), true);
  const 판본prep = (판) => ({ 브랜드: 'LAB', 돌림: { 판본: { VN: { 언어: 'vi', 파일: '게시/VN.mp4' } } }, 판 });
  const p = { 계정: 'lab-vn-tiktok', 파일: '게시/임시/../VN.mp4' };
  assert.equal(확인.isRotationPlate({ prep: 판본prep([p]), dir }, p), true);
  assert.equal(확인.isRotationPlate({ prep: 판본prep([p]), dir }, { 파일: '.\\게시\\VN.mp4' }), true, 'CI 409줄과 같은 경우');
  // 역슬래시 편 폴더도 POSIX로 풀린다
  assert.equal(확인.단일정규경로('.\\게시\\VN.mp4', '\\tmp\\ci\\docs\\마케팅\\LAB_예시_20261204'), '/tmp/ci/docs/마케팅/LAB_예시_20261204/게시/VN.mp4');
});
test('Linux 갈래: 편 폴더 기준과 저장소 뿌리 기준 · 대문자 Docs · 역슬래시 루트 불변식은 그대로다', (t) => {
  linux처럼(t);
  const dir = '/repo/docs/LAB_원본_20261204';
  assert.equal(확인.repoRoot(dir), '/repo');
  assert.equal(확인.repoRoot('\\repo\\Docs\\LAB_원본_20261204'), '/repo', '역슬래시 · 대문자 Docs');
  assert.equal(확인.repoRoot('/tmp/x'), null);
  assert.equal(확인.단일정규경로('docs\\LAB_원본_20261204\\VN\\원본.mp4', dir), '/repo/docs/LAB_원본_20261204/VN/원본.mp4', '「docs\\」는 저장소 뿌리 기준');
  assert.equal(확인.단일정규경로('.\\docs\\a.mp4', dir), '/repo/docs/a.mp4');
  assert.equal(확인.경로같음('./게시/원본.mp4', '/repo/게시/원본.mp4', dir), false, '저장소 바로 아래 게시/와는 다르다');
  assert.equal(확인.경로같음('./게시/원본.mp4', '/repo/docs/LAB_원본_20261204/게시/원본.mp4', dir), true);
  assert.equal(확인.경로같음('원본.mp4', 'docs/LAB_원본_20261204/VN/원본.mp4', dir), false, '끝부분만 같은 다른 파일');
  const 대문자 = '/repo/Docs/LAB_원본_20261204';
  assert.equal(확인.경로같음('VN/원본.mp4', 'Docs/LAB_원본_20261204/VN/원본.mp4', 대문자), true);
  const 루트 = '\\repo\\docs\\LAB_원본_20261204\\게시\\vn.mp4';
  assert.equal(확인.단일정규경로(루트, dir), '/repo/docs/LAB_원본_20261204/게시/vn.mp4');
  assert.equal(확인.경로같음(루트, '게시/vn.mp4', dir), true);
  assert.equal(확인.경로같음(루트, '게시/원본.mp4', dir), false);
  // 드라이브 글자가 섞이면 Windows 갈래로 간다(r4 불변식)
  assert.equal(확인.경로같음('\\repo\\docs\\LAB_예_20261204\\게시\\vn.mp4', '게시/vn.mp4', 'C:/repo/docs/LAB_예_20261204'), true);
});

// ── 12-04 r3 GPT P1 #3: 나라 판본 예약이 원본의 「등록 기다림」을 「열림」으로 덮지 않는다 ──
test('r3 GPT P1 #3: LAB — 판본(vn)만 예약됨이고 원본은 중지 표식에 막혔으면 「등록 기다림」', (t) => {
  const root = repo(t);
  const lab = labPiece(root, 'LAB_판본예약_mn_20261205', { 슬롯: '2026-12-10', 판본: true });
  fs.writeFileSync(path.join(lab, '게시', '작업실_자동등록중지.json'), JSON.stringify({ 중지: true, 시각: '2026-11-13T11:06:44.843Z' }));
  확인.write(묶음.load(lab), '통과', '컷 전수', { 독립검수: '시험 — 그대로 내도 된다' });
  fs.writeFileSync(path.join(lab, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-vn-youtube', 상태: '예약됨' }, { 계정: 'lab-vn-tiktok', 상태: '승인 대기' }] }));
  assert.equal(확인.stage(묶음.load(lab)).차례, '등록 기다림');
  // 원본 계정이 승인 대기면 등록된 것이다
  fs.writeFileSync(path.join(lab, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-vn-youtube', 상태: '예약됨' }, { 계정: 'lab-instagram', 상태: '승인 대기' }] }));
  assert.equal(확인.stage(묶음.load(lab)).차례, '열림');
});

// ── 보조 자산 봉인(12-07 Track D · 아스트라 P1) ──
test('보조 자산: 표지 · 자료 · 게시글이 없어도 빈 배열로 봉인한다', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_자산없음_20261120');
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  assert.deepEqual(r.보조자산, []);
  assert.deepEqual(확인.read(묶음.load(dir)).보조자산, []);
  assert.deepEqual(확인.자산상태(묶음.load(dir), r), { 일치: true, 바뀐자산: [] });
  assert.equal(확인.problem(묶음.load(dir)), null);
});

test('보조 자산 회귀(12-07 교차 검수 P1): 0개로 봉인한 뒤 게시글.md가 생기면 changed()가 막는다', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_자산0개뒤추가_20261120');
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  assert.equal(확인.changed(묶음.load(dir), r), null);
  fs.writeFileSync(path.join(dir, '게시글.md'), '최종 확인 뒤에 쓴 글');
  assert.match(확인.changed(묶음.load(dir), r), /게시글\(게시글\.md\) 새로 들어왔다/);
  assert.match(확인.problem(묶음.load(dir)), /새로 들어왔다 — 다시 컷 전수/);
  fs.rmSync(path.join(dir, '게시글.md'));
  fs.writeFileSync(path.join(dir, '게시', '자료.json'), '{}');
  assert.match(확인.changed(묶음.load(dir), r), /자료\(자료\.json\) 새로 들어왔다/);
});

test('보조 자산: 「보조자산」 칸이 없는 옛 기록(12-07 이전)은 영상만 본다', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_옛기록_20261120');
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  const 옛 = { ...r };
  delete 옛.보조자산;
  fs.writeFileSync(path.join(dir, '게시글.md'), '옛 기록 뒤의 글');
  assert.deepEqual(확인.자산상태(묶음.load(dir), 옛), { 일치: true, 바뀐자산: [], 봉인없음: true });
  assert.equal(확인.changed(묶음.load(dir), 옛), null);
});

test('보조 자산: 해시 중 읽기 오류는 삼키지 않고 write가 실패한다', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_자산오류_20261120');
  const 글 = path.join(dir, '게시글.md');
  fs.writeFileSync(글, '읽기 실패할 글');
  const 원래 = fs.readFileSync;
  t.after(() => { fs.readFileSync = 원래; });
  fs.readFileSync = function (file, ...rest) {
    if (typeof file === 'string' && path.resolve(file) === path.resolve(글)) throw Object.assign(new Error('EACCES 시험'), { code: 'EACCES' });
    return 원래.call(this, file, ...rest);
  };
  assert.throws(() => 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' }), /EACCES 시험/);
  fs.readFileSync = 원래;
  assert.equal(확인.read(묶음.load(dir)), null);
});

test('보조 자산: 표지 · 자료 · 게시글을 봉인하고, 통과 뒤 바뀌면 problem · stage가 다시 보게 한다', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_자산봉인_20261120');
  fs.writeFileSync(path.join(dir, '게시', 'cover.jpg'), '표지 그림');
  fs.writeFileSync(path.join(dir, '게시', '자료.json'), '{"링크":"https://synk.im/a"}');
  fs.writeFileSync(path.join(dir, '게시글.md'), '게시글 첫 판');
  const prep = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8'));
  prep.표지 = '게시/cover.jpg';
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep));
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  assert.deepEqual([...new Set(r.보조자산.map((x) => x.종류))].sort(), ['게시글', '자료', '표지']);
  for (const x of r.보조자산) assert.match(x.sha256, /^[0-9a-f]{64}$/);
  assert.equal(확인.problem(묶음.load(dir)), null);
  assert.equal(확인.stage(묶음.load(dir)).차례, '열림');

  fs.writeFileSync(path.join(dir, '게시', '자료.json'), '{"링크":"https://다른편.example/b"}');
  const s = 확인.자산상태(묶음.load(dir), 확인.read(묶음.load(dir)));
  assert.equal(s.일치, false);
  assert.deepEqual(s.바뀐자산.map((x) => [x.종류, x.까닭]), [['자료', '바뀌었다']]);
  assert.match(확인.problem(묶음.load(dir)), /자료\(자료\.json\) 바뀌었다 — 다시 컷 전수/);
  assert.equal(확인.stage(묶음.load(dir)).차례, '다시 볼 차례');
});

test('보조 자산: 봉인 뒤 게시글이 새로 들어오거나 표지가 없어져도 잡는다', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_자산변화_20261120');
  fs.writeFileSync(path.join(dir, '게시', '자료.json'), '{}');
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  assert.equal(r.보조자산.length, 1);
  fs.writeFileSync(path.join(dir, '게시', '게시글.md'), '나중에 바뀐 글');
  assert.deepEqual(확인.자산상태(묶음.load(dir), r).바뀐자산.map((x) => [x.종류, x.까닭]), [['게시글', '새로 들어왔다']]);
  fs.rmSync(path.join(dir, '게시', '게시글.md'));
  fs.rmSync(path.join(dir, '게시', '자료.json'));
  assert.deepEqual(확인.자산상태(묶음.load(dir), r).바뀐자산.map((x) => [x.종류, x.까닭]), [['자료', '없어졌다']]);
});

test('보조 자산 R2 P1: 표지 파일은 그대로 두고 두 판의 표지 배정만 맞바꿔도 changed()가 잡는다', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_표지맞바꿈_20261120');
  fs.writeFileSync(path.join(dir, '게시', 'cover_ig.jpg'), '인스타 표지');
  fs.writeFileSync(path.join(dir, '게시', 'cover_yt.jpg'), '유튜브 표지');
  const 준비 = path.join(dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(준비, 'utf8'));
  prep.표지 = { 'synkbrief-instagram': '게시/cover_ig.jpg', 'synkbrief-youtube': '게시/cover_yt.jpg' };
  fs.writeFileSync(준비, JSON.stringify(prep));
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  const 표지들 = r.보조자산.filter((x) => x.종류 === '표지').map((x) => [x.판, path.basename(x.경로)]).sort();
  assert.deepEqual(표지들, [['synkbrief-instagram', 'cover_ig.jpg'], ['synkbrief-youtube', 'cover_yt.jpg']]);
  assert.equal(확인.changed(묶음.load(dir), r), null);
  prep.표지 = { 'synkbrief-instagram': '게시/cover_yt.jpg', 'synkbrief-youtube': '게시/cover_ig.jpg' };
  fs.writeFileSync(준비, JSON.stringify(prep));
  const s = 확인.자산상태(묶음.load(dir), r);
  assert.equal(s.일치, false);
  assert.ok(s.바뀐자산.some((x) => x.까닭 === '새로 들어왔다' && x.판 === 'synkbrief-instagram' && /cover_yt/.test(x.경로)));
  assert.ok(확인.changed(묶음.load(dir), r));
  // 판 칸이 없는 옛 형식 봉인은 경로 기준으로만 본다(호환) — 배정만 바뀐 것은 옛 형식으로는 알 수 없다
  const 옛 = { ...r, 보조자산: r.보조자산.map(({ 판, ...x }) => x) };
  assert.equal(확인.자산상태(묶음.load(dir), 옛).일치, true);
});

// 3차 P1(12-07): 「판정 끝」 지문에 보조 자산도 든다 — 영상은 그대로 두고 표지 · 자료 · 게시글만 바꾸면 다시 볼 차례로 오르고 맡을 수 있다
function 표지편(root, name, 표지) {
  const dir = piece(root, name);
  fs.writeFileSync(path.join(dir, '게시', 'final.mp4'), '같은 영상');
  fs.writeFileSync(path.join(dir, '게시', 'cover_ig.jpg'), '인스타 표지');
  fs.writeFileSync(path.join(dir, '게시', 'cover_yt.jpg'), '유튜브 표지');
  fs.writeFileSync(path.join(dir, '게시', '게시글.md'), '게시글 첫 판');
  const 준비 = path.join(dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(준비, 'utf8'));
  prep.표지 = 표지;
  fs.writeFileSync(준비, JSON.stringify(prep));
  return dir;
}

test('3차 P1: 판정 끝 뒤 영상은 그대로이고 표지 · 게시글만 바뀌면 fingerprint가 달라져 scan은 「다시 볼 차례」, take는 맡는다', (t) => {
  const 표지 = { 'synkbrief-instagram': '게시/cover_ig.jpg', 'synkbrief-youtube': '게시/cover_yt.jpg' };
  const root = repo(t);
  const dir = 표지편(root, 'synkbrief_자산지문_20261120', 표지);
  const 다른작업본 = repo(t);
  const 옛사본 = 표지편(다른작업본, 'synkbrief_자산지문_20261120', 표지);
  const a = 묶음.load(dir);
  assert.equal(확인.fingerprint(a), 확인.fingerprint(묶음.load(옛사본)), '같은 영상 · 같은 보조 자산이면 지문이 같다');
  assert.equal(확인.take(a, '회차 A').ok, true);
  확인.write(a, '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  assert.equal(확인.finish(a, '회차 A', { onOrigin: () => true }).끝남, '통과');
  assert.equal(확인.scan(root마케팅(다른작업본))[0].차례, '판정 끝');
  assert.equal(확인.take(묶음.load(옛사본), '회차 B').ok, false, '보조 자산까지 같으면 다시 맡지 않는다');

  // 표지 그림만 바꾼다
  const 옛지문 = 확인.fingerprint(묶음.load(옛사본));
  fs.writeFileSync(path.join(옛사본, '게시', 'cover_ig.jpg'), '고친 인스타 표지');
  assert.notEqual(확인.fingerprint(묶음.load(옛사본)), 옛지문);
  assert.equal(확인.scan(root마케팅(다른작업본))[0].차례, '다시 볼 차례', '표지가 바뀌면 다시 볼 차례로 오른다');

  // 표지는 원래대로 돌리고 게시글만 바꿔도 같다
  fs.writeFileSync(path.join(옛사본, '게시', 'cover_ig.jpg'), '인스타 표지');
  assert.equal(확인.take(묶음.load(옛사본), '회차 B').ok, false, '원래대로 돌리면 다시 판정 끝');
  fs.writeFileSync(path.join(옛사본, '게시', '게시글.md'), '게시글 고친 판');
  assert.equal(확인.scan(root마케팅(다른작업본))[0].차례, '다시 볼 차례');
  assert.equal(확인.take(묶음.load(옛사본), '회차 B').ok, true, '게시글이 바뀌면 다시 맡는다');
});

test('3차 P1: 표지 파일은 그대로 두고 두 판의 표지 배정만 맞바꿔도 판정 끝 지문이 달라져 다시 맡는다', (t) => {
  const 표지 = { 'synkbrief-instagram': '게시/cover_ig.jpg', 'synkbrief-youtube': '게시/cover_yt.jpg' };
  const root = repo(t);
  const dir = 표지편(root, 'synkbrief_배정지문_20261120', 표지);
  const 다른작업본 = repo(t);
  const 옛사본 = 표지편(다른작업본, 'synkbrief_배정지문_20261120', 표지);
  const a = 묶음.load(dir);
  assert.equal(확인.take(a, '회차 A').ok, true);
  확인.write(a, '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  확인.finish(a, '회차 A', { onOrigin: () => true });
  assert.equal(확인.take(묶음.load(옛사본), '회차 B').ok, false);
  const 준비 = path.join(옛사본, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(준비, 'utf8'));
  prep.표지 = { 'synkbrief-instagram': '게시/cover_yt.jpg', 'synkbrief-youtube': '게시/cover_ig.jpg' };
  fs.writeFileSync(준비, JSON.stringify(prep));
  assert.equal(확인.scan(root마케팅(다른작업본))[0].차례, '다시 볼 차례');
  assert.equal(확인.take(묶음.load(옛사본), '회차 B').ok, true);
});

test('3차 P1: 판 칸이 있는 항목과 없는 옛 항목이 섞인 기록은 항목마다 — 새 항목은 (종류, 판, 경로), 옛 항목은 경로로 견준다', (t) => {
  const root = repo(t);
  const dir = 표지편(root, 'synkbrief_섞인봉인_20261120', { 'synkbrief-instagram': '게시/cover_ig.jpg', 'synkbrief-youtube': '게시/cover_yt.jpg' });
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  // 유튜브 표지 항목만 옛 형식(판 없음)으로 바꾼 기록
  const 섞인 = { ...r, 보조자산: r.보조자산.map((x) => (x.판 === 'synkbrief-youtube' ? (({ 판, ...y }) => y)(x) : x)) };
  assert.equal(확인.자산상태(묶음.load(dir), 섞인).일치, true, '그대로면 섞인 기록도 일치');
  const 준비 = path.join(dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(준비, 'utf8'));
  prep.표지 = { 'synkbrief-instagram': '게시/cover_yt.jpg', 'synkbrief-youtube': '게시/cover_ig.jpg' };
  fs.writeFileSync(준비, JSON.stringify(prep));
  const s = 확인.자산상태(묶음.load(dir), 섞인);
  assert.equal(s.일치, false, '판 칸이 있는 인스타 항목은 배정이 바뀐 것을 잡는다');
  assert.ok(s.바뀐자산.some((x) => x.까닭 === '판에서 빠졌다' && /cover_ig/.test(x.경로)));
  // 옛 항목(유튜브 · cover_yt)은 경로로만 보므로 cover_yt가 다른 판으로 가도 「새로 들어왔다」로 두 번 세지 않는다
  assert.ok(!s.바뀐자산.some((x) => x.까닭 === '새로 들어왔다' && /cover_yt/.test(x.경로)));
});

test('보조 자산: 자료 · 게시글이 줄끝(CRLF/LF)만 다르면 바뀐 것으로 보지 않는다(12-09 운영 사본 LF)', (t) => {
  const root = repo(t);
  const dir = piece(root, 'synkbrief_줄끝_20261209');
  fs.writeFileSync(path.join(dir, '게시', '자료.json'), '{\r\n  "링크": "https://synk.im/a"\r\n}\r\n');
  fs.writeFileSync(path.join(dir, '게시글.md'), '첫 줄\n둘째 줄\n');
  const r = 확인.write(묶음.load(dir), '통과', '컷 전수', { 독립검수: '시험 — 그대로' });
  fs.writeFileSync(path.join(dir, '게시', '자료.json'), '{\n  "링크": "https://synk.im/a"\n}\n');
  fs.writeFileSync(path.join(dir, '게시글.md'), '첫 줄\r\n둘째 줄\r\n');
  assert.deepEqual(확인.자산상태(묶음.load(dir), r).바뀐자산, []);
  fs.writeFileSync(path.join(dir, '게시', '자료.json'), '{\n  "링크": "https://synk.im/b"\n}\n');
  assert.deepEqual(확인.자산상태(묶음.load(dir), r).바뀐자산.map((x) => [x.종류, x.까닭]), [['자료', '바뀌었다']]);
});
