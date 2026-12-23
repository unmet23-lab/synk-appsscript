'use strict';
// 솔리오 「시스템 건강」(2026-12-02)의 본체(src/rsi-health.cjs): 볼 계정 관문, 계기판 · 실행 기록 · 멈춤 · 꺼둠 · 교훈 · 결정 읽기,
// 멈추기와 다시 켜기, 결정 저장, 다시 재기, 되돌리기. 다시 재기와 되돌리기는 임시 폴더의 가짜 도구를 실제로 띄워 본다(셸 없이).
// 끝의 시험은 main.cjs의 IPC 채널, preload의 다리, 런처의 연결을 본다.
const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { createRsiHealth, defaultDir, defaultScripts, kstDay, proposalId, validId, decisionInput, outcomeOf, sameLoginCall, pidAlive, lockPidOf, MAX, LIMITS, TIMEOUT, LOCK } = require('../src/rsi-health.cjs');

const NOW = Date.parse('2026-12-02T06:00:00Z'); // 한국 시각 12월 2일 15:00
const ME = { synk_user_id: 'user-yuho-0001', display_name: '유호' };
const OTHER = { synk_user_id: 'user-demo-0002', display_name: '시연' };
const C = n => String(n).repeat(40).slice(0, 40); // 40자리 커밋
const COMMIT_UP = C(1), COMMIT_KEPT = C(2), COMMIT_FAILED = C(3), COMMIT_BACK = C(4);

const SNAP = (patch = {}) => ({
  version: 2, 기준날: '2026-12-02', 시각: '2026-12-01T20:13:44.948Z', 일수: 14,
  지침: {
    비만문서: [{ 경로: 'docs/AI_운영원칙.md', 글자: 16775, 상한비율: 89, 비만: true }],
    낡은곳: { 상태: '측정됨', 물러남수: 56, 사라짐수: 0, 계획표수: 0, 물러남상위: [{ 경로: 'docs/a.md', 줄: 3, 낱말: '아르곤', 까닭: '물러난 말' }] },
    만료문구: [{ 경로: 'docs/현장노트/a.md', 줄: 4, 내용: '12월 1일까지만' }], 누적문구: [], 허용깨진길: [{ 경로: 'docs/현장노트/a.md', 줄: 9, 길: 'tools/없음.js' }, { 경로: 'docs/현장노트/a.md', 줄: 10, 길: 'tools/또없음.js' }],
    허용중복: [{ 경로: 'docs/현장노트/a.md', 중복수: 2 }], 사람차례수: 83, 문서들: [{ 경로: 'AGENTS.md', 바이트: 9000 }],
  },
  완성도: { 상태: '측정됨', 평균첫판통과율: 73, 전체넘김: 31, 막기뒤넘김: 0, 올릴차례: [{ 길: '그래픽', 열쇠: '항목:x', 이름: '화면작음어두움', 편수: 13 }], 길: { 컷표영상: { 편수: 9 } } },
  고르심: { 상태: '측정됨', 전체적중률: 76, 닫힌수: 167, 기다림수: 31 },
  수집: { 상태: '측정됨', 켜진수: 19, 문제수: 1, 항목: [{ id: 'a', 이름: '공모전 찾기', 상태: '정상', 경과일: 0.6, 읽는곳있음: true }, { id: 'b', 이름: '수요 스캔', 상태: '기록없음', 경과일: null, 읽는곳있음: true }] },
  속도: {
    관문대조: { 상태: '측정됨', 전체편수: 60, 못넘음3배이상: 9, 자리상위: [{ 자리: '이해 점수', 수: 6 }] },
    검수반복: { 상태: '측정됨', 사슬2회이상: 33, 목록: [{ 이름: 'handsfree-ops-1130', 회차: 14 }] },
    크레딧작업: { 상태: '측정됨', 실패수: 1, 실패목록: [{ 작업: 'PULSE의뢰확인', 상태: '실패', 이유: '사전 확인 예외' }] },
  },
  후보: {
    자동고침: [{ 경로: 'docs/현장노트/배포_공개.md', 점수: 112, 만료줄: [], 낡은줄: [{ 줄: 1 }, { 줄: 2 }], 깨진길: [{ 줄: 3 }], 중복수: 0 }],
    재설계: [{ 영역: '지침', 제목: 'docs/AI_운영원칙.md 분할 및 압축', 근거: '16,775자(상한 89%)' }],
  },
  ...patch,
});
const RUN = (patch = {}) => ({ version: 1, 종류: 'doc-diet', 시작: '2026-11-29T18:40:00.000Z', 끝: '2026-11-29T19:20:00.000Z', 상태: '올림', 커밋: COMMIT_UP, 경로들: ['docs/현장노트/배포_공개.md'], 전: '낡은 경로가 많았다', 후: '정리했다', 무엇: '배포 노트 정리', ...patch });

const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };
// 시험이 만든 임시 폴더는 끝에 지운다
const temps = [];
const tempDir = prefix => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); temps.push(dir); return dir; };
after(() => { for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true }); });
const listAll = dir => fs.readdirSync(dir, { recursive: true }).map(String).sort();
/** 폴더 안 모든 파일의 바이트 해시(폴더는 「dir」). 이름만이 아니라 내용까지 그대로인지 견준다 */
const contentsOf = dir => Object.fromEntries(listAll(dir).map(name => {
  const file = path.join(dir, name);
  return [name, fs.statSync(file).isDirectory() ? 'dir' : crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')];
}));
/** 다른 프로세스가 쥐고 있던 잠금을 ms 뒤에 놓는다. 그 프로세스가 뜬 뒤에 돌아온다(본체의 잠금 기다림은 동기라 같은 프로세스에서는 놓을 수 없다) */
async function holdBriefly(lock, ms) {
  const { spawn } = require('node:child_process');
  const child = spawn(process.execPath, ['-e', `process.stdout.write('ready');setTimeout(()=>require('fs').rmSync(${JSON.stringify(lock)},{force:true}),${ms})`], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const done = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  await new Promise((resolve, reject) => { child.once('error', reject); child.stdout.once('data', resolve); });
  return { done };
}
/** 남이 쥔 잠금 파일. 수정 시각은 시험 시계(NOW)에서 ageMs 앞이다(낡은 잠금인지는 본체가 넣어 준 now()로 잰다) */
const holdLock = (file, ageMs = 0) => {
  write(file, `${JSON.stringify({ pid: 99999, at: new Date(NOW - ageMs).toISOString() })}\n`);
  const t = (NOW - ageMs) / 1000;
  fs.utimesSync(file, t, t);
};

/** 임시 폴더에 RSI 방, 볼 계정 파일, 가짜 도구 둘을 두고 본체를 만든다 */
function place({ viewers = [ME.synk_user_id], rsi = true, options = {} } = {}) {
  const root = tempDir('synk-rsi-health-');
  const dir = path.join(root, 'rsi');
  const viewersFile = path.join(root, 'site-visits', 'viewers.json');
  if (rsi) fs.mkdirSync(dir, { recursive: true });
  if (viewers !== null) write(viewersFile, typeof viewers === 'string' ? viewers : { synk_user_ids: viewers });
  const repo = path.join(root, 'repo');
  const healthScript = path.join(repo, 'tools', '시스템건강.js');
  const improveScript = path.join(repo, 'tools', '크레딧작업', '자기개선.js');
  write(healthScript, [
    "const fs = require('fs'), path = require('path');",
    "const out = process.argv[process.argv.indexOf('--저장') + 1];",
    "const mode = process.env.RSI_TEST_MODE || '';",
    "fs.writeFileSync(path.join(process.env.SYNK_RSI_DIR, 'health-called.json'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), runAsNode: process.env.ELECTRON_RUN_AS_NODE || '' }));",
    "if (mode === 'fail') process.exit(3);",
    "if (mode === 'hang') setTimeout(() => {}, 20000);",
    `if (mode !== 'nowrite' && mode !== 'hang') setTimeout(() => fs.writeFileSync(out, JSON.stringify(${JSON.stringify(SNAP({ 시각: new Date(NOW).toISOString(), 지침: { ...SNAP().지침, 비만문서: [] } }))})), Number(process.env.RSI_TEST_DELAY || 0));`,
  ].join('\n'));
  write(improveScript, [
    "const fs = require('fs'), path = require('path');",
    // 되돌리기확인은 따로 적고 RSI_TEST_CHECK(기본 되돌림)의 결과를 말한다
    `if (process.argv[2] === '되돌리기확인') { fs.writeFileSync(path.join(process.env.SYNK_RSI_DIR, 'check-called.json'), JSON.stringify({ argv: process.argv.slice(2) })); const r = process.env.RSI_TEST_CHECK || '되돌림'; console.log(JSON.stringify(r === '되돌림' ? { 결과: r, 커밋: '${'f'.repeat(40)}' } : { 결과: r, 이유: '원격에서 아직 보이지 않는다' })); process.exit(0); }`,
    "fs.writeFileSync(path.join(process.env.SYNK_RSI_DIR, 'revert-called.json'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), runAsNode: process.env.ELECTRON_RUN_AS_NODE || '' }));",
    "if (process.env.RSI_TEST_MODE === 'revert-hang') setTimeout(() => {}, 20000);",
    "else if (process.env.RSI_TEST_MODE === 'revert-fail') { console.log(JSON.stringify({ 결과: '실패', 이유: '되돌릴 대상 파일이 반영 커밋 이후 원격에서 이미 변경되었다' }, null, 2)); process.exitCode = 1; }",
    `else console.log('경고 한 줄\\n' + JSON.stringify({ 결과: '되돌림', 커밋: '${'f'.repeat(40)}' }, null, 2));`,
  ].join('\n'));
  // 남이 쥔 잠금(holdLock)의 프로세스가 살아 있는지는 시험이 정한다. 기본은 죽은 것이고, 살아 있는 쪽을 보는 시험은 alive를 넘긴다
  const make = (more = {}) => createRsiHealth({ dir, viewersFile, scriptPath: healthScript, improveScript, now: () => NOW, alive: () => false, env: { ...process.env, ...(more.testEnv || {}) }, ...options, ...more });
  return { root, dir, viewersFile, repo, healthScript, improveScript, make, rsi: make() };
}
const at = (p, ...parts) => path.join(p.dir, ...parts);
const sha16 = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);

/* ── 자리와 관문 ── */

test('the folder is LOCALAPPDATA\\synk\\rsi or SYNK_RSI_DIR, and the tools are looked up in the ops copy first', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' };
  assert.equal(defaultDir(env, 'win32'), path.join(env.LOCALAPPDATA, 'synk', 'rsi'));
  assert.equal(defaultDir({}, 'win32'), null);
  assert.equal(defaultDir(env, 'darwin'), null);
  assert.equal(defaultDir({ SYNK_RSI_DIR: 'X:\\rsi' }, 'darwin'), 'X:\\rsi');
  const s = defaultScripts(env, 'win32');
  assert.equal(s.health[0], path.join(env.LOCALAPPDATA, 'synk', 'ops', 'SYNK-appsscript', 'tools', '시스템건강.js'));
  assert.equal(s.improve[0], path.join(env.LOCALAPPDATA, 'synk', 'ops', 'SYNK-appsscript', 'tools', '크레딧작업', '자기개선.js'));
  assert.equal(path.basename(s.health[1]), '시스템건강.js', 'then the repository the app was built from (development runs)');
  assert.deepEqual(TIMEOUT, { refresh: 60000, revert: 600000 }, 'a revert waits for the push (up to 5 minutes), the tests and the remote check');
  assert.deepEqual(LOCK, { staleMs: 30000, waitMs: 30, tries: 50, reclaimStaleMs: 120000 });
  assert.equal(LIMITS.decisions, 2000, 'the same cap as the server (RSI_LIMITS.decisions)');
  assert.equal(MAX.decisionsFile, 2 * 1024 * 1024);
  assert.equal(kstDay(NOW), '2026-12-02');
  assert.equal(kstDay(Date.parse('2026-12-02T15:30:00Z')), '2026-12-03', 'the day turns at midnight in Korea');
});

test('nothing is offered without the folder, before sign-in, or to an account not on the viewer list', () => {
  const none = { ok: true, available: false };
  assert.deepEqual(createRsiHealth({ dir: null }).snapshot(ME), none);
  assert.deepEqual(place({ rsi: false }).rsi.snapshot(ME), none, 'no RSI folder');
  assert.deepEqual(place({ viewers: null }).rsi.snapshot(ME), none, 'no viewer list');
  assert.deepEqual(place({ viewers: '{깨짐' }).rsi.snapshot(ME), none, 'a broken viewer list');
  assert.deepEqual(place({ viewers: [] }).rsi.snapshot(ME), none, 'an empty viewer list');
  const p = place();
  assert.deepEqual(p.rsi.snapshot(OTHER), none, 'not on the list');
  assert.deepEqual(p.rsi.snapshot(null), none, 'signed out');
  assert.deepEqual(p.rsi.snapshot({ synk_user_id: '../x' }), none, 'a malformed account number');
  assert.equal(p.rsi.snapshot(ME).available, true);
});

test('every change is refused for an account that may not see the room, and nothing is written', async () => {
  const p = place();
  write(at(p, '멈춤.json'), { 까닭: '되돌림' });
  write(at(p, '꺼둠'), '유호님이 멈춤\n');
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN());
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: null, 판단: [{ id: 'a'.repeat(16), status: '보류', decidedAt: '2026-12-01T00:00:00.000Z', 제목: '있던 결정' }] });
  const names = listAll(p.dir), before = contentsOf(p.dir);
  assert.ok(Object.values(before).filter(v => v !== 'dir').length >= 5, 'the files the refused calls must leave alone');
  assert.deepEqual(p.rsi.setPaused(OTHER, true), { ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(p.rsi.setPaused(OTHER, false), { ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(p.rsi.decide(OTHER, { id: 'a'.repeat(16), status: '승인' }), { ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(p.rsi.decide(OTHER, { id: 'a'.repeat(16), status: '' }), { ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(await p.rsi.refresh(OTHER), { ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(await p.rsi.revert(OTHER, { commit: COMMIT_UP }), { ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(await p.rsi.refresh(null), { ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(listAll(p.dir), names, 'no file appears or goes');
  assert.deepEqual(contentsOf(p.dir), before, 'every file keeps its bytes');
  assert.deepEqual(await place({ rsi: false }).rsi.refresh(ME), { ok: false, code: 'NOT_AVAILABLE' }, 'a listed account without the folder');
});

/* ── 읽기 ── */

test('a passive read never starts a program and writes nothing', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN());
  write(at(p, '멈춤.json'), { 까닭: '되돌림', 대기수동되돌림: [{ id: 'a' }] });
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: null, 판단: [{ id: 'abcdefabcdefabcd', status: '보류', decidedAt: '2026-12-01T00:00:00.000Z', 제목: '있던 결정' }] });
  const rsi = p.make({ execImpl: () => { throw new Error('a read must not run anything'); } });
  // 이름만이 아니라 모든 파일의 바이트 해시를 견준다. 읽기가 파일을 고쳐 쓰거나 잘라도 잡힌다(GC5)
  const before = contentsOf(p.dir);
  for (let i = 0; i < 3; i++) assert.equal(rsi.snapshot(ME).ok, true);
  assert.deepEqual(contentsOf(p.dir), before);
});

test('the latest snapshot comes whole by section, with a 14-day trend; the app snapshot wins its day only when newer', () => {
  const p = place();
  const day = d => `2026-11-${String(d).padStart(2, '0')}`;
  for (let d = 10; d <= 30; d++) write(at(p, 'snapshots', `${day(d)}.json`), SNAP({ 기준날: day(d), 시각: `${day(d)}T20:00:00.000Z`, 지침: { ...SNAP().지침, 낡은곳: { 상태: '측정됨', 물러남수: 100 - d, 사라짐수: 0 } } }));
  write(at(p, 'snapshots', '2026-12-01.json'), SNAP({ 기준날: '2026-12-01' }));
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  write(at(p, 'snapshots', 'notes.json'), SNAP());
  write(at(p, 'snapshots', '2026-12-02.app.json'), SNAP({ 시각: '2026-12-02T05:00:00.000Z', 완성도: { ...SNAP().완성도, 평균첫판통과율: 80 } }));
  const later = Date.now() / 1000 + 5;
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.app.json'), later, later);
  const s = p.rsi.snapshot(ME).summary;
  assert.equal(s.version, 1);
  assert.equal(s.readAt, new Date(NOW).toISOString());
  assert.equal(s.status, 'ok');
  assert.deepEqual([s.latest.day, s.latest.from, s.latest.at], ['2026-12-02', 'app', '2026-12-02T05:00:00.000Z']);
  assert.equal(s.latest.완성도.평균첫판통과율, 80, 'the newer app snapshot of the same day is the one shown');
  assert.deepEqual(s.latest.지침.비만문서, [{ 경로: 'docs/AI_운영원칙.md', 글자: 16775, 상한비율: 89 }]);
  assert.deepEqual(s.latest.지침.낡은곳, { 상태: '측정됨', 물러남수: 56, 사라짐수: 0, 계획표수: 0 });
  assert.deepEqual([s.latest.지침.만료수, s.latest.지침.깨진길수, s.latest.지침.중복수, s.latest.지침.사람차례수], [1, 2, 2, 83]);
  assert.deepEqual(s.latest.수집.문제, [{ 이름: '수요 스캔', 상태: '기록없음', 경과일: null, 읽는곳있음: true }]);
  assert.deepEqual(s.latest.속도.관문대조, { 상태: '측정됨', 전체편수: 60, 못넘음3배이상: 9, 자리상위: [{ 자리: '이해 점수', 수: 6 }] });
  assert.deepEqual(s.latest.자동고침, [{ 경로: 'docs/현장노트/배포_공개.md', 점수: 112, 만료: 0, 깨진길: 1, 낡은: 2, 중복: 0 }]);
  assert.equal(JSON.stringify(s.latest).includes('물러난 말'), false, 'line contents of the documents do not cross');
  assert.equal(s.trend.length, LIMITS.trend);
  assert.equal(s.trend[0].day, '2026-12-02');
  assert.equal(s.trend.at(-1).day, '2026-11-19', 'fourteen days back from the latest, newest first');
  assert.deepEqual([s.trend[2].day, s.trend[2].낡은곳, s.trend[2].from], ['2026-11-30', 70, 'daily']);
  assert.deepEqual(Object.keys(s.trend[0]).sort(), ['at', 'day', 'from', '관문3배', '깨진길', '낡은곳', '넘김', '만료', '비만', '수집문제', '재검수', '적중률', '첫판통과율', '크레딧주의'].sort());
});

test('on the same day the newer file wins either way: the daily one when it was written after the app one', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.app.json'), SNAP({ 시각: '2026-12-02T01:00:00.000Z', 완성도: { ...SNAP().완성도, 평균첫판통과율: 80 } }));
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ 시각: '2026-12-02T03:00:00.000Z', 완성도: { ...SNAP().완성도, 평균첫판통과율: 66 } }));
  const t = Date.now() / 1000;
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.app.json'), t - 60, t - 60);
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.json'), t + 5, t + 5);
  let s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest.from, s.latest.at, s.latest.완성도.평균첫판통과율], ['daily', '2026-12-02T03:00:00.000Z', 66], 'the later daily snapshot is the one shown');
  assert.deepEqual(s.trend.map(x => [x.day, x.from]), [['2026-12-02', 'daily']], 'one point per day');
  assert.equal(s.snapshotProblem, null);
  // 그 반대: 앱 판을 나중에 다시 쟀으면 앱 판이 그날의 판이다
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.app.json'), t + 10, t + 10);
  s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest.from, s.latest.완성도.평균첫판통과율], ['app', 80]);
});

test('a broken app snapshot written later on the same day does not hide that day’s good daily snapshot', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-01.json'), SNAP({ 기준날: '2026-12-01', 시각: '2026-11-30T20:00:00.000Z' }));
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ 시각: '2026-12-01T20:13:44.948Z' }));
  write(at(p, 'snapshots', '2026-12-02.app.json'), '{깨진 앱 판');
  const t = Date.now() / 1000;
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.json'), t - 60, t - 60);
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.app.json'), t + 5, t + 5);
  const s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest.day, s.latest.from, s.latest.at], ['2026-12-02', 'daily', '2026-12-01T20:13:44.948Z'], 'the good file of the same day, not the day before');
  assert.equal(s.snapshotProblem, 'UNREADABLE', 'and it says the newest file could not be read');
  assert.deepEqual(s.trend.map(x => [x.day, x.from]), [['2026-12-02', 'daily'], ['2026-12-01', 'daily']]);
  // 같은 날의 두 파일이 모두 깨졌으면 앞날로 간다
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ version: 9 }));
  const back = p.rsi.snapshot(ME).summary;
  assert.deepEqual([back.latest.day, back.snapshotProblem], ['2026-12-01', 'UNREADABLE']);
});

test('a snapshot measured without the remote is marked so, and a normal one is not', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ 원격미확인: true }));
  assert.equal(p.rsi.snapshot(ME).summary.latest.원격미확인, true);
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  assert.equal(p.rsi.snapshot(ME).summary.latest.원격미확인, false);
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ 원격미확인: 'true' }));
  assert.equal(p.rsi.snapshot(ME).summary.latest.원격미확인, false, 'only the boolean true counts');
});

test('an app re-measure later the same day does not wipe the dawn snapshot’s 원격미확인 warning unless it says it checked the remote', () => {
  const p = place();
  const t = Date.now() / 1000;
  const later = (name, sec) => fs.utimesSync(at(p, 'snapshots', name), t + sec, t + sec);
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ 원격미확인: true }));
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.json'), t - 60, t - 60);
  // 솔리오의 「지금 다시 재기」는 이 PC의 파일만 다시 재고 원격 확인 칸을 쓰지 않는다
  write(at(p, 'snapshots', '2026-12-02.app.json'), SNAP({ 시각: '2026-12-02T05:00:00.000Z' }));
  later('2026-12-02.app.json', 5);
  let s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest.from, s.latest.at, s.latest.원격미확인], ['app', '2026-12-02T05:00:00.000Z', true], 'the app snapshot is shown, and the warning stays');
  // 앱 판이 원격을 확인했다고(false) 적었으면 그 판을 믿는다
  write(at(p, 'snapshots', '2026-12-02.app.json'), SNAP({ 시각: '2026-12-02T05:30:00.000Z', 원격미확인: false }));
  later('2026-12-02.app.json', 10);
  s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest.from, s.latest.원격미확인], ['app', false]);
  // 새벽 판이 원격을 확인했으면 앱 판도 경고가 없다
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.json'), t - 60, t - 60);
  write(at(p, 'snapshots', '2026-12-02.app.json'), SNAP({ 시각: '2026-12-02T06:00:00.000Z' }));
  later('2026-12-02.app.json', 15);
  s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest.from, s.latest.원격미확인], ['app', false]);
  // 더 최근의 새벽 판(오늘)이 원격을 확인했으면 앞날 새벽 판의 경고는 잇지 않는다
  write(at(p, 'snapshots', '2026-12-01.json'), SNAP({ 기준날: '2026-12-01', 원격미확인: true }));
  assert.equal(p.rsi.snapshot(ME).summary.latest.원격미확인, false);
});

test('an app re-measure after midnight keeps the previous dawn snapshot’s 원격미확인 warning (A2)', () => {
  const p = place();
  // 오늘 새벽 판이 아직 없고 가장 최근의 유효한 새벽 판은 전날 것이다. 그날 새벽 판이 깨졌으면 그 앞의 유효한 판을 본다
  write(at(p, 'snapshots', '2026-12-01.json'), SNAP({ 기준날: '2026-12-01', 원격미확인: true }));
  write(at(p, 'snapshots', '2026-12-02.app.json'), SNAP({ 시각: '2026-12-01T15:30:00.000Z' }));
  let s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest.day, s.latest.from, s.latest.원격미확인], ['2026-12-02', 'app', true]);
  write(at(p, 'snapshots', '2026-12-02.json'), '{깨짐');
  fs.utimesSync(at(p, 'snapshots', '2026-12-02.json'), Date.now() / 1000 - 60, Date.now() / 1000 - 60);
  assert.equal(p.rsi.snapshot(ME).summary.latest.원격미확인, true, 'a broken dawn file of the same day is not the latest valid one');
  // 전날 새벽 판이 원격을 확인했으면 경고가 없다
  write(at(p, 'snapshots', '2026-12-01.json'), SNAP({ 기준날: '2026-12-01' }));
  assert.equal(p.rsi.snapshot(ME).summary.latest.원격미확인, false);
});

test('a read that failed for a moment is not remembered: the next reading reads the same file again (A4)', () => {
  const p = place();
  const file = at(p, 'snapshots', '2026-12-02.json');
  write(file, SNAP());
  let blocked = true;
  const rsi = p.make({ fsImpl: { ...fs, readFileSync: (f, ...rest) => { if (blocked && path.resolve(String(f)) === path.resolve(file)) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return fs.readFileSync(f, ...rest); } } });
  let s = rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest, s.snapshotProblem], [null, 'UNREADABLE']);
  blocked = false;
  s = rsi.snapshot(ME).summary;
  assert.deepEqual([s.latest?.day, s.snapshotProblem], ['2026-12-02', null], 'the unchanged file is read again once the block is gone');
});

test('a long job answers only to the login that started it; a sign-out, another account or a new login in the meantime gets SIGN_IN_REQUIRED (A1)', async () => {
  const signedIn = (account, sessionGeneration = 1) => ({ signedIn: true, account, sessionGeneration });
  const answer = { ok: true, action: 'revert', outcome: { 결과: '되돌림' }, snapshot: { available: true } };
  for (const [label, after] of [['signed out', { signedIn: false, account: null, sessionGeneration: 1 }], ['another account', signedIn(OTHER)], ['signed in again', signedIn(ME, 2)]]) {
    let status = signedIn(ME);
    const got = await sameLoginCall(() => status, async account => { assert.equal(account, ME); await new Promise(r => setTimeout(r, 5)); status = after; return answer; });
    assert.deepEqual(got, { ok: false, code: 'SIGN_IN_REQUIRED' }, label);
  }
  assert.deepEqual(await sameLoginCall(() => signedIn(ME), async () => answer), answer, 'the same login keeps the answer');
  let ran = false;
  assert.deepEqual(await sameLoginCall(() => ({ signedIn: false }), () => { ran = true; }), { ok: false, code: 'SIGN_IN_REQUIRED' });
  assert.equal(ran, false, 'nothing runs before sign-in');
});

test('a broken or oversized newest snapshot falls back to the one before and says so', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-01.json'), SNAP({ 기준날: '2026-12-01' }));
  write(at(p, 'snapshots', '2026-12-02.json'), '{깨짐');
  let s = p.rsi.snapshot(ME).summary;
  assert.equal(s.latest.day, '2026-12-01');
  assert.equal(s.snapshotProblem, 'UNREADABLE');
  write(at(p, 'snapshots', '2026-12-02.json'), ' '.repeat(MAX.snapshot + 1));
  s = p.rsi.snapshot(ME).summary;
  assert.equal(s.snapshotProblem, 'TOO_LARGE');
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ version: 3 }));
  assert.equal(p.rsi.snapshot(ME).summary.snapshotProblem, 'VERSION');
  const empty = place();
  assert.deepEqual([empty.rsi.snapshot(ME).summary.status, empty.rsi.snapshot(ME).summary.latest], ['empty', null]);
});

test('the latest 15 runs are read, newest first; other folders and other versions are skipped', () => {
  const p = place();
  for (let i = 0; i < 20; i++) write(at(p, 'runs', `202611${String(10 + i).padStart(2, '0')}0340-${(0xa00000 + i).toString(16)}`, '기록.json'), RUN({ 시작: `2026-11-${String(10 + i).padStart(2, '0')}T00:00:00.000Z`, 무엇: `실행 ${i}` }));
  write(at(p, 'runs', 'not-a-run', '기록.json'), RUN({ 무엇: '이상한 폴더' }));
  write(at(p, 'runs', '209912312359-ffffff', '기록.json'), { ...RUN(), version: 2 });
  write(at(p, 'runs', '209912312358-eeeeee', '기록.json'), '{깨짐');
  write(at(p, 'runs', '209912312357-dddddd', '기록.json'), JSON.stringify({ ...RUN(), 까닭: 'x'.repeat(MAX.file) }));
  const runs = p.rsi.snapshot(ME).summary.runs;
  assert.equal(runs.length, LIMITS.runs);
  // 판 1인 실행 20건 가운데 가장 최근 15건(11월 29일부터 11월 15일까지)이 그 차례로 온다. 판 2 · 깨짐 · 너무 큰 기록은 건너뛴다(GC6)
  assert.deepEqual(runs.map(r => r.id), [
    '202611290340-a00013', '202611280340-a00012', '202611270340-a00011', '202611260340-a00010', '202611250340-a0000f',
    '202611240340-a0000e', '202611230340-a0000d', '202611220340-a0000c', '202611210340-a0000b', '202611200340-a0000a',
    '202611190340-a00009', '202611180340-a00008', '202611170340-a00007', '202611160340-a00006', '202611150340-a00005',
  ]);
  assert.deepEqual(runs.map(r => r.무엇), Array.from({ length: 15 }, (_, k) => `실행 ${19 - k}`));
  assert.ok(!runs.some(r => r.무엇 === '이상한 폴더'));
  assert.deepEqual(Object.keys(runs[0]).sort(), ['id', '까닭', '경로들', '끝', '무엇', '상태', '시작', '전', '제안들', '종류', '커밋', '판정까닭', '판정때', '후'].sort());
});

test('paused, switched off and the lessons are read as they are', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  write(at(p, '멈춤.json'), { 까닭: '자동 개선 커밋이 수동으로 되돌려졌다', 시도: '202611300340-abcdef', 커밋: COMMIT_UP, 되돌린커밋: COMMIT_BACK, 때: '2026-12-01T19:00:00.000Z', 대기수동되돌림: [{ id: 'x' }] });
  let s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.status, s.paused, s.off, s.offAt], ['paused', true, false, null]);
  assert.deepEqual(s.pauseInfo, { 까닭: '자동 개선 커밋이 수동으로 되돌려졌다', 때: '2026-12-01T19:00:00.000Z', 커밋: COMMIT_UP, 되돌린커밋: COMMIT_BACK, 시도: '202611300340-abcdef', 대기: 1, problem: null });
  write(at(p, '꺼둠'), '');
  s = p.rsi.snapshot(ME).summary;
  assert.deepEqual([s.status, s.paused, s.off], ['off', true, true], '꺼둠 comes first');
  assert.match(s.offAt, /^\d{4}-\d{2}-\d{2}T/);
  const lines = Array.from({ length: 14 }, (_, i) => JSON.stringify({ 때: `2026-11-${String(10 + i).padStart(2, '0')}T00:00:00.000Z`, 종류: 'doc-diet', 경로들: ['docs/a.md'], 걸린기준: `기준 ${i}`, 커밋: COMMIT_BACK, 원본커밋: COMMIT_UP }));
  lines.splice(5, 0, '{깨진 줄', '');
  write(at(p, 'lessons.jsonl'), lines.join('\n') + '\n');
  const lessons = p.rsi.snapshot(ME).summary.lessons;
  assert.equal(lessons.length, LIMITS.lessons);
  assert.deepEqual(lessons.map(l => l.걸린기준).slice(0, 3), ['기준 13', '기준 12', '기준 11'], 'newest first');
  assert.deepEqual(lessons[0], { 때: '2026-11-23T00:00:00.000Z', 종류: 'doc-diet', 경로들: ['docs/a.md'], 걸린기준: '기준 13', 커밋: COMMIT_BACK, 원본커밋: COMMIT_UP });
});

test('only the tail of a long lesson file is read', () => {
  const p = place();
  const line = JSON.stringify({ 때: '2026-11-01T00:00:00.000Z', 걸린기준: '오래된 교훈 '.repeat(20) });
  const lines = Array.from({ length: Math.ceil((MAX.file * 1.5) / line.length) }, () => line);
  lines.push(JSON.stringify({ 때: '2026-12-01T00:00:00.000Z', 걸린기준: '마지막 교훈' }));
  write(at(p, 'lessons.jsonl'), lines.join('\n') + '\n');
  assert.ok(fs.statSync(at(p, 'lessons.jsonl')).size > MAX.file);
  const lessons = p.rsi.snapshot(ME).summary.lessons;
  assert.equal(lessons[0].걸린기준, '마지막 교훈');
  assert.equal(lessons.length, LIMITS.lessons);
});

test('proposals join the snapshot candidates and the run proposals under the same ids the workspace sync uses, with their decisions', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 제안들: [{ 제목: '관문 하나를 줄인다', 이득: '빨라집니다', 근거: '9편', 질문: '줄일까요? (O/X)' }, { 제목: '  ' }] }));
  write(at(p, 'runs', '202611290340-abcdee', '기록.json'), RUN({ 제안들: [{ 제목: '관문 하나를 줄인다', 이득: '같은 제안' }] }));
  const snapId = sha16('지침:docs/AI_운영원칙.md 분할 및 압축'), runId = sha16('제안:관문 하나를 줄인다');
  assert.equal(proposalId('지침', 'docs/AI_운영원칙.md 분할 및 압축'), snapId, 'sha256 of 「영역:제목」, first 16');
  assert.equal(proposalId('', '관문  하나를 줄인다 '), runId, 'no area means 제안, and blanks fold like the sync does');
  assert.equal(proposalId('x', 'y', 'given-id_1'), 'given-id_1', 'an id the proposal already carries is kept when it passes the id rule');
  assert.equal(proposalId('x', 'y', 'abcdefabcdefabcd'), 'abcdefabcdefabcd');
  for (const odd of ['given-id.1', 'abc', 'a'.repeat(65), '__proto__', 'sk-abcdefghijklmnop', 'ghp_abcdefghijklmnop', 'AKIAABCDEFGHIJKLMNOP', 'AIzaSyabcdefgh', 'xoxb-1234-5678', 'run:sk-abcdefghij', 7, null]) {
    assert.equal(proposalId('x', 'y', odd), sha16('x:y'), `${String(odd)} is not used as an id; the formula is`);
  }
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: '2026-12-01T00:00:00.000Z', 판단: [{ id: runId, status: '보류', decidedAt: '2026-12-01T01:00:00.000Z', 제목: '관문 하나를 줄인다' }, { id: '__proto__', status: '승인' }, { id: 'zzzzzzzzzzzzzzzz', status: '모름' }] });
  const s = p.rsi.snapshot(ME).summary;
  assert.deepEqual(s.proposals.map(x => [x.id, x.from, x.제목, x.decision?.status ?? null]), [[snapId, 'snapshot', 'docs/AI_운영원칙.md 분할 및 압축', null], [runId, 'run', '관문 하나를 줄인다', '보류']]);
  assert.deepEqual(s.proposals[1], { id: runId, 영역: '', 제목: '관문 하나를 줄인다', 이득: '빨라집니다', 근거: '9편', 질문: '줄일까요? (O/X)', from: 'run', run: '202611300340-abcdef', day: '2026-11-30', decision: { status: '보류', note: '', decidedAt: '2026-12-01T01:00:00.000Z' } });
  assert.deepEqual(s.decisions, { [runId]: { status: '보류', note: '', decidedAt: '2026-12-01T01:00:00.000Z' } }, 'odd lines are not offered');
  assert.equal(Object.getPrototypeOf(s.decisions), Object.prototype);
});

test('a run proposal without an id that repeats a snapshot proposal’s title is the same proposal, one card', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  const title = 'docs/AI_운영원칙.md 분할 및 압축';
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 제안들: [{ 제목: `  docs/AI_운영원칙.md   분할 및 압축 `, 이득: '같은 제안' }, { 제목: '다른 제안' }] }));
  write(at(p, 'runs', '202611290340-abcdee', '기록.json'), RUN({ 제안들: [{ id: 'run:keep_1', 제목: title, 이득: '번호를 달고 온 제안' }] }));
  const snapId = sha16(`지침:${title}`);
  const s = p.rsi.snapshot(ME).summary;
  assert.deepEqual(s.proposals.map(x => [x.id, x.from]), [[snapId, 'snapshot'], [sha16('제안:다른 제안'), 'run'], ['run:keep_1', 'run']],
    'the run copy without an id joins the snapshot card; a proposal that carries its own id stays its own');
  assert.equal(s.proposals.filter(x => x.제목.replace(/\s+/g, ' ').trim() === title && x.from === 'run' && x.id !== 'run:keep_1').length, 0);
});

test('a run proposal without an id whose title runs past 160 characters still joins the snapshot card (A4)', () => {
  const p = place();
  const long = `${'지침 문서를 나눠 다음 작업이 읽을 양을 줄인다 '.repeat(8)}끝`;
  assert.ok(long.length > 160, `${long.length} characters`);
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ 후보: { ...SNAP().후보, 재설계: [{ 영역: '지침', 제목: long, 근거: '길다' }] } }));
  // 같은 제목, 빈칸만 다른 같은 제목, 번호를 달고 온 같은 제목, 다른 긴 제목
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 제안들: [{ 제목: long, 이득: '같은 제안' }, { id: 'run:keep_1', 제목: long, 이득: '번호를 달고 온 제안' }] }));
  write(at(p, 'runs', '202611290340-abcdee', '기록.json'), RUN({ 제안들: [{ 제목: `   ${long.replace(/ /g, '   ')}  `, 이득: '빈칸만 다르다' }, { 제목: `${long}더`, 이득: '161자째부터 다르다' }] }));
  const s = p.rsi.snapshot(ME).summary;
  const snapId = sha16(`지침:${long}`);
  assert.deepEqual(s.proposals.map(x => [x.id, x.from]), [[snapId, 'snapshot'], ['run:keep_1', 'run']],
    'no second card for the same long title; a proposal with its own id stays its own');
  assert.equal(s.proposals[0].제목.length, 160, 'the title shown is cut to 160');
  // 번호는 자른 글이 아니라 원래 제목으로 낸다(동기화의 제안아이디와 같다)
  assert.deepEqual(s.runs[0].제안들.map(x => [x.id, x.explicitId]), [[sha16(`제안:${long}`), false], ['run:keep_1', true]]);
  assert.equal(s.runs[0].제안들[0].제목, long.slice(0, 160));
  assert.deepEqual(s.runs[1].제안들.map(x => x.id), [sha16(`제안:${long}`), sha16(`제안:${long}더`)]);
});

/* ── 멈추기와 다시 켜기 ── */

test('pausing writes 꺼둠; resuming removes 꺼둠 and 멈춤.json in one press and answers with the new reading', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  const paused = p.rsi.setPaused(ME, true);
  assert.equal(paused.ok, true);
  assert.equal(paused.action, 'pause');
  assert.ok(fs.statSync(at(p, '꺼둠')).isFile());
  assert.equal(paused.snapshot.summary.status, 'off');
  assert.equal(p.rsi.setPaused(ME, true).ok, true, 'pausing twice is fine');
  write(at(p, '멈춤.json'), { 까닭: '되돌림' });
  const resumed = p.rsi.setPaused(ME, false);
  assert.deepEqual([resumed.ok, resumed.action, resumed.snapshot.summary.status], [true, 'resume', 'ok']);
  assert.equal(fs.existsSync(at(p, '꺼둠')), false);
  assert.equal(fs.existsSync(at(p, '멈춤.json')), false);
  assert.equal(p.rsi.setPaused(ME, false).ok, true, 'resuming with nothing to remove is fine');
  for (const bad of ['true', 1, null, undefined, {}]) assert.deepEqual(p.rsi.setPaused(ME, bad), { ok: false, code: 'INVALID' });
});

test('resuming keeps 멈춤.json while the revert records are still being matched', () => {
  const p = place();
  write(at(p, '멈춤.json'), { 까닭: '수동 되돌리기 명령 실행', 대기수동되돌림: [{ id: '202611300340-abcdef', 대상커밋: COMMIT_UP }] });
  assert.deepEqual(p.rsi.setPaused(ME, false), { ok: false, code: 'PENDING_REVERT' });
  assert.ok(fs.existsSync(at(p, '멈춤.json')));
  assert.equal(fs.existsSync(at(p, '멈춤.json.lock')), false, 'the shared lock is let go');
});

test('resuming refuses and keeps 멈춤.json while a manual revert is still running (진행수동되돌림), and counts it as waiting', () => {
  const p = place();
  write(at(p, '꺼둠'), '');
  const stop = { 까닭: '수동 되돌리기 명령 실행', 대기수동되돌림: [{ id: 'a' }], 진행수동되돌림: [{ 대상커밋: COMMIT_UP }, { 대상커밋: COMMIT_KEPT }] };
  write(at(p, '멈춤.json'), stop);
  const before = contentsOf(p.dir);
  assert.equal(p.rsi.snapshot(ME).summary.pauseInfo.대기, 3, 'waiting counts both lists');
  assert.deepEqual(p.rsi.setPaused(ME, false), { ok: false, code: 'PENDING_REVERT' });
  write(at(p, '멈춤.json'), { 까닭: '수동 되돌리기 명령 실행', 진행수동되돌림: [{ 대상커밋: COMMIT_UP }] });
  const only = contentsOf(p.dir);
  assert.deepEqual(p.rsi.setPaused(ME, false), { ok: false, code: 'PENDING_REVERT' }, 'a running manual revert alone is enough');
  assert.deepEqual(contentsOf(p.dir), only, '꺼둠 and 멈춤.json stay as they were');
  assert.notDeepEqual(before, only);
  // 빈 목록은 맞출 것이 없다
  write(at(p, '멈춤.json'), { 까닭: '되돌림', 대기수동되돌림: [], 진행수동되돌림: [] });
  assert.equal(p.rsi.setPaused(ME, false).ok, true);
  assert.deepEqual([fs.existsSync(at(p, '멈춤.json')), fs.existsSync(at(p, '꺼둠'))], [false, false]);
});

test('resuming never removes a 멈춤.json it cannot read (broken, too large or unreadable): STOP_UNREADABLE, and the reading says why', () => {
  const p = place();
  write(at(p, '꺼둠'), '');
  const cases = [
    ['broken', () => write(at(p, '멈춤.json'), '{깨진 멈춤'), p.rsi, 'UNREADABLE'],
    ['too large', () => write(at(p, '멈춤.json'), JSON.stringify({ 까닭: 'x'.repeat(MAX.file), 대기수동되돌림: [] })), p.rsi, 'TOO_LARGE'],
    // 백신이 쥐었거나 권한이 없어 읽기가 막힌 경우
    ['unreadable', () => write(at(p, '멈춤.json'), { 까닭: '되돌림' }), p.make({ fsImpl: { ...fs, readFileSync: (file, ...rest) => { if (path.basename(String(file)) === '멈춤.json') throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return fs.readFileSync(file, ...rest); } } }), 'UNREADABLE'],
  ];
  for (const [name, put, rsi, problem] of cases) {
    put();
    const before = contentsOf(p.dir);
    // 읽은 판이 멈춤 파일을 못 읽은 까닭을 넘긴다(화면이 「다시 켜기」를 잠그고 파일을 확인해 달라고 한다, A3)
    const info = rsi.snapshot(ME).summary.pauseInfo;
    assert.deepEqual([info.problem, info.대기, info.까닭], [problem, 0, ''], `${name}: pauseInfo.problem`);
    assert.deepEqual(rsi.setPaused(ME, false), { ok: false, code: 'STOP_UNREADABLE' }, name);
    assert.deepEqual(contentsOf(p.dir), before, `${name}: 꺼둠 and 멈춤.json keep their bytes`);
    assert.equal(fs.existsSync(at(p, '멈춤.json.lock')), false, `${name}: the lock is let go`);
  }
  // 읽을 수 있는 멈춤 파일의 맞출 기록은 그대로 PENDING_REVERT다
  write(at(p, '멈춤.json'), { 까닭: '수동 되돌리기 명령 실행', 진행수동되돌림: [{ 대상커밋: COMMIT_UP }] });
  assert.equal(p.rsi.snapshot(ME).summary.pauseInfo.problem, null);
  assert.deepEqual(p.rsi.setPaused(ME, false), { ok: false, code: 'PENDING_REVERT' });
});

test('resuming waits for the lock 자기개선.js holds on 멈춤.json, fails safely when it stays held, and clears a stale one', async () => {
  const p = place();
  write(at(p, '꺼둠'), '');
  write(at(p, '멈춤.json'), { 까닭: '되돌림' });
  holdLock(at(p, '멈춤.json.lock'));
  const before = contentsOf(p.dir);
  const started = Date.now();
  assert.deepEqual(p.rsi.setPaused(ME, false), { ok: false, code: 'BUSY' });
  assert.ok(Date.now() - started >= LOCK.waitMs * 10, 'it waited for the lock before giving up');
  assert.deepEqual(contentsOf(p.dir), before, 'nothing removed, and the other process’s lock is left in place');
  // 30초 넘게 남은 잠금은 죽은 프로세스의 것이라 치우고 다시 켠다
  holdLock(at(p, '멈춤.json.lock'), LOCK.staleMs + 1000);
  const resumed = p.rsi.setPaused(ME, false);
  assert.deepEqual([resumed.ok, resumed.action], [true, 'resume']);
  assert.deepEqual([fs.existsSync(at(p, '멈춤.json')), fs.existsSync(at(p, '꺼둠')), fs.existsSync(at(p, '멈춤.json.lock'))], [false, false, false]);
  // 다른 프로세스가 잠금을 잠깐 쥐었다 놓으면 기다렸다가 이어 간다
  write(at(p, '멈춤.json'), { 까닭: '되돌림' });
  const lock = at(p, '멈춤.json.lock');
  holdLock(lock);
  const other = await holdBriefly(lock, 150);
  const waited = p.rsi.setPaused(ME, false);
  await other.done;
  assert.equal(waited.ok, true, JSON.stringify(waited));
  assert.deepEqual([fs.existsSync(at(p, '멈춤.json')), fs.existsSync(lock)], [false, false]);
});

/* ── 결정 ── */

test('a decision is saved atomically in the file the workspace sync shares, changing only its own line', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  const id = sha16('지침:docs/AI_운영원칙.md 분할 및 압축');
  const theirs = { id: 'abcdefabcdefabcd', status: '안 함', decidedAt: '2026-12-01T00:00:00.000Z', 제목: '워크스페이스에서 정함' };
  const odd = { id: 'odd.id', status: '보류', 제목: '이 앱이 모르는 꼴' };
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: '2026-12-01T00:00:01.000Z', 판단: [theirs, odd], 다른칸: 7 });
  const got = p.rsi.decide(ME, { id, status: '승인', note: '이번 주에' });
  assert.deepEqual([got.ok, got.action, got.id, got.status], [true, 'decide', id, '승인']);
  const file = JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8'));
  assert.deepEqual(file, { version: 1, 받은때: '2026-12-01T00:00:01.000Z', 판단: [theirs, odd, { id, status: '승인', decidedAt: new Date(NOW).toISOString(), 제목: 'docs/AI_운영원칙.md 분할 및 압축', note: '이번 주에', 출처: '솔리오' }], 다른칸: 7 });
  assert.deepEqual(got.snapshot.summary.proposals[0].decision, { status: '승인', note: '이번 주에', decidedAt: new Date(NOW).toISOString() });
  // 자기개선.js가 거르는 「안 함」은 판단 줄의 status로 읽힌다(자기개선동기.js 안함아이디들과 같은 읽기)
  p.rsi.decide(ME, { id, status: '안 함' });
  const lines = JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8')).판단;
  assert.deepEqual(new Set(lines.filter(d => d.status === '안 함').map(d => d.id)), new Set(['abcdefabcdefabcd', id]));
  assert.equal(lines.find(d => d.id === id).note, '이번 주에', 'a decision without a note keeps the note it had');
  assert.equal(lines.filter(d => d.id === id).length, 1, 'one line per proposal');
  // 지우기: 줄을 빼지 않고 지운 때를 남긴다(동기화가 더 오래된 웹 결정으로 되살리지 못한다). 화면에서는 판단 전이다
  const cleared = p.rsi.decide(ME, { id, status: '' });
  assert.deepEqual([cleared.ok, cleared.status], [true, '']);
  assert.deepEqual(JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8')).판단, [theirs, odd, { id, status: '', decidedAt: new Date(NOW).toISOString(), 제목: 'docs/AI_운영원칙.md 분할 및 압축', 출처: '솔리오' }]);
  assert.equal(cleared.snapshot.summary.decisions[id], undefined, 'a cleared proposal has no decision on screen');
  assert.equal(cleared.snapshot.summary.proposals[0].decision, null);
  assert.deepEqual(fs.readdirSync(p.dir).filter(n => n.includes('.tmp') || n.endsWith('.lock')), [], 'no temporary file or lock is left');
});

test('a clearing line (status 「」) takes back the decision before it, and a later decision wins over it', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  const id = sha16('지침:docs/AI_운영원칙.md 분할 및 압축');
  const web = { id, status: '안 함', decidedAt: '2026-12-01T00:00:00.000Z', 제목: '웹에서 정함', 출처: '워크스페이스' };
  const tomb = { id, status: '', decidedAt: '2026-12-02T00:00:00.000Z', 제목: '웹에서 정함', 출처: '솔리오' };
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: null, 판단: [web, tomb] });
  assert.deepEqual(p.rsi.snapshot(ME).summary.decisions, {}, 'the clearing line after the web decision leaves it undecided');
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: null, 판단: [tomb, { ...web, decidedAt: '2026-12-03T00:00:00.000Z' }] });
  assert.equal(p.rsi.snapshot(ME).summary.decisions[id].status, '안 함', 'a decision written after the clearing line stands');
});

test('the first decision starts the file, an old map file is carried over, and a broken file is refused, neither moved nor overwritten', () => {
  const p = place();
  const id = 'abcdefabcdefabcd';
  assert.equal(p.rsi.decide(ME, { id, status: '보류' }).ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8')), { version: 1, 받은때: null, 판단: [{ id, status: '보류', decidedAt: new Date(NOW).toISOString(), 제목: '', 출처: '솔리오' }] });
  write(at(p, 'workspace-decisions.json'), { '0123456789abcdef': { status: '승인', note: '맵 꼴', decidedAt: '2026-11-30T00:00:00.000Z' } });
  assert.deepEqual(p.rsi.snapshot(ME).summary.decisions, { '0123456789abcdef': { status: '승인', note: '맵 꼴', decidedAt: '2026-11-30T00:00:00.000Z' } });
  p.rsi.decide(ME, { id, status: '승인' });
  // 맵 꼴에서 옮긴 줄은 동기화의 판단읽기(자기개선동기.js)와 같이 출처 「맵」을 지닌다. 그래야 동기화가 워크스페이스 줄로 알고 지우지 않는다
  assert.deepEqual(JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8')).판단, [
    { id: '0123456789abcdef', status: '승인', decidedAt: '2026-11-30T00:00:00.000Z', 제목: '', 출처: '맵', note: '맵 꼴' },
    { id, status: '승인', decidedAt: new Date(NOW).toISOString(), 제목: '', 출처: '솔리오' },
  ]);
  p.rsi.decide(ME, { id, status: '보류' });
  assert.deepEqual(JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8')).판단[0], { id: '0123456789abcdef', status: '승인', decidedAt: '2026-11-30T00:00:00.000Z', 제목: '', 출처: '맵', note: '맵 꼴' }, 'and keeps it on the next save');
  // 깨진 결정 파일은 옆으로 옮기고 새 결정 한 줄만 쓰지 않는다. 그대로 두고 저장을 거절한다(GA1)
  write(at(p, 'workspace-decisions.json'), '{깨짐');
  const broken = contentsOf(p.dir);
  assert.deepEqual(p.rsi.decide(ME, { id, status: '안 함' }), { ok: false, code: 'UNREADABLE' });
  assert.deepEqual(contentsOf(p.dir), broken, 'the broken file keeps its bytes; nothing is set aside or written');
  assert.deepEqual(fs.readdirSync(p.dir).filter(n => n.includes('.broken-') || n.includes('.tmp') || n.endsWith('.lock') || n.endsWith('.reclaim')), []);
  // 아는 꼴(판단 꼴 · 맵 꼴)이 아닌 JSON도 덮지 않는다
  for (const odd of ['[]', '"판단"', 'null', '7', JSON.stringify({ version: 1, 판단: '목록이 아님' })]) {
    write(at(p, 'workspace-decisions.json'), odd);
    const before = contentsOf(p.dir);
    assert.deepEqual(p.rsi.decide(ME, { id, status: '안 함' }), { ok: false, code: 'UNREADABLE' }, odd);
    assert.deepEqual(contentsOf(p.dir), before, `${odd}: kept as it was`);
  }
});

test('a transient read failure of the decision file refuses the save and keeps every line (GA1)', () => {
  const p = place();
  const file = at(p, 'workspace-decisions.json');
  const lines = Array.from({ length: 1600 }, (_, i) => ({ id: `c${String(i).padStart(15, '0')}`, status: '안 함', decidedAt: '2026-11-01T00:00:00.000Z', 제목: `제안 ${i}`, 출처: '워크스페이스' }));
  write(file, JSON.stringify({ version: 1, 받은때: '2026-12-01T00:00:00.000Z', 판단: lines }, null, 2));
  // 백신이 잠깐 쥐었거나 권한이 없어 결정 파일 읽기가 막힌 경우
  const blocked = p.make({ fsImpl: { ...fs, readFileSync: (f, ...rest) => { if (path.basename(String(f)) === 'workspace-decisions.json') throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return fs.readFileSync(f, ...rest); } } });
  const before = contentsOf(p.dir);
  assert.deepEqual(blocked.decide(ME, { id: 'abcdefabcdefabcd', status: '승인' }), { ok: false, code: 'UNREADABLE' });
  assert.deepEqual(contentsOf(p.dir), before, 'the 1,600 「안 함」 lines are all still there, byte for byte');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).판단.length, 1600);
});

test('a valid decision file over 2MB is refused as TOO_LARGE and not one byte changes (GA1)', () => {
  const p = place();
  const file = at(p, 'workspace-decisions.json');
  // 동기화가 쌓은 유효한 파일인데 2MB를 넘는다(긴 제목과 모르는 칸을 지닌 「안 함」 1,600건)
  const lines = Array.from({ length: 1600 }, (_, i) => ({ id: `d${String(i).padStart(15, '0')}`, status: '안 함', decidedAt: '2026-11-01T00:00:00.000Z', 제목: '긴 제목 '.repeat(30), 덧: 'x'.repeat(1000), 출처: '워크스페이스' }));
  write(file, JSON.stringify({ version: 1, 받은때: null, 판단: lines }, null, 2));
  const size = fs.statSync(file).size;
  assert.ok(size > MAX.decisionsFile, `${size} bytes`);
  const before = contentsOf(p.dir);
  assert.deepEqual(p.rsi.decide(ME, { id: 'abcdefabcdefabcd', status: '승인' }), { ok: false, code: 'TOO_LARGE' });
  assert.deepEqual(p.rsi.decide(ME, { id: lines[0].id, status: '' }), { ok: false, code: 'TOO_LARGE' }, 'clearing is refused too');
  assert.deepEqual(contentsOf(p.dir), before, 'every byte kept; nothing set aside, no temporary file or lock left');
});

test('a save that would grow the decision file past 2MB is refused as TOO_LARGE before the file is replaced (GA1)', () => {
  const p = place();
  const file = at(p, 'workspace-decisions.json');
  const base = { version: 1, 받은때: null, 판단: [{ id: 'eeeeeeeeeeeeeeee', status: '보류', decidedAt: '2026-11-01T00:00:00.000Z', 제목: '큰 줄', 덧: '' }] };
  const bytes = v => Buffer.byteLength(`${JSON.stringify(v, null, 2)}\n`, 'utf8');
  // 지금 파일은 한도에서 40바이트 모자라다. 이 앱이 쓰는 꼴 그대로라 줄 하나만 더해도 한도를 넘는다
  base.판단[0].덧 = 'x'.repeat(MAX.decisionsFile - bytes(base) - 40);
  write(file, `${JSON.stringify(base, null, 2)}\n`);
  assert.equal(fs.statSync(file).size, MAX.decisionsFile - 40);
  const before = contentsOf(p.dir);
  assert.deepEqual(p.rsi.decide(ME, { id: 'abcdefabcdefabcd', status: '승인' }), { ok: false, code: 'TOO_LARGE' });
  assert.deepEqual(contentsOf(p.dir), before, 'the file is not replaced');
  // 파일이 한도 안으로 줄면 같은 저장이 된다
  base.판단[0].덧 = 'x'.repeat(1000);
  write(file, `${JSON.stringify(base, null, 2)}\n`);
  assert.equal(p.rsi.decide(ME, { id: 'abcdefabcdefabcd', status: '승인' }).ok, true);
});

test('a long decision file is read whole: changing the 101st of 505 keeps all 505', () => {
  const p = place();
  const id = i => `p${String(i).padStart(15, '0')}`.replace(/p/, 'a'); // 16자리 hex
  const lines = Array.from({ length: 505 }, (_, i) => ({ id: id(i + 1), status: '보류', decidedAt: '2026-11-01T00:00:00.000Z', 제목: `제안 ${i + 1}`, 출처: '워크스페이스' }));
  assert.ok(lines.every(l => validId(l.id)));
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: '2026-12-01T00:00:00.000Z', 판단: lines });
  assert.equal(p.rsi.decide(ME, { id: id(101), status: '승인' }).ok, true);
  const after = JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8')).판단;
  assert.equal(after.length, 505);
  assert.deepEqual(new Set(after.map(d => d.id)), new Set(lines.map(d => d.id)), 'the 501st to the 505th are still there');
  assert.deepEqual(after.find(d => d.id === id(505)), lines[504]);
  assert.deepEqual(after.at(-1), { id: id(101), status: '승인', decidedAt: new Date(NOW).toISOString(), 제목: '제안 101', 출처: '솔리오' });
  assert.equal(Object.keys(p.rsi.snapshot(ME).summary.decisions).length, 505, 'all of them are read for the screen too');
});

test('the decision file holds up to 2,000 lines (dropping the oldest), and a file over 512KB is still read, not set aside', () => {
  const p = place();
  const id = i => `b${String(i).padStart(15, '0')}`;
  const long = '긴 제목 '.repeat(30).slice(0, 160);
  const lines = Array.from({ length: LIMITS.decisions }, (_, i) => ({ id: id(i), status: '보류', decidedAt: '2026-11-01T00:00:00.000Z', 제목: long, 출처: '워크스페이스' }));
  write(at(p, 'workspace-decisions.json'), JSON.stringify({ version: 1, 받은때: null, 판단: lines }, null, 2));
  const size = fs.statSync(at(p, 'workspace-decisions.json')).size;
  assert.ok(size > MAX.file && size < MAX.decisionsFile, `${size} bytes`);
  assert.equal(p.rsi.decide(ME, { id: 'cccccccccccccccc', status: '안 함' }).ok, true);
  const after = JSON.parse(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8')).판단;
  assert.equal(after.length, LIMITS.decisions);
  assert.equal(after[0].id, id(1), 'the oldest line goes first');
  assert.equal(after.at(-1).id, 'cccccccccccccccc');
  assert.deepEqual(fs.readdirSync(p.dir).filter(n => n.includes('.broken-')), [], 'a big but sound file is not set aside');
});

test('a decision waits for the lock the workspace sync holds, fails safely when it stays held, and clears a stale one', async () => {
  const p = place();
  const file = at(p, 'workspace-decisions.json'), lock = at(p, 'workspace-decisions.json.lock');
  write(file, { version: 1, 받은때: null, 판단: [{ id: 'abcdefabcdefabcd', status: '보류', decidedAt: '2026-12-01T00:00:00.000Z', 제목: '있던 결정' }] });
  const before = fs.readFileSync(file, 'utf8');
  holdLock(lock);
  assert.deepEqual(p.rsi.decide(ME, { id: 'abcdefabcdefabcd', status: '승인' }), { ok: false, code: 'BUSY' });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'the file is untouched while the sync holds the lock');
  assert.ok(fs.existsSync(lock), 'and the sync’s lock is left in place');
  holdLock(lock, LOCK.staleMs + 1);
  assert.equal(p.rsi.decide(ME, { id: 'abcdefabcdefabcd', status: '승인' }).ok, true, 'a stale lock is cleared');
  assert.equal(fs.existsSync(lock), false, 'and our own lock is let go');
  // 쥔 사이에 다른 쪽이 그 잠금을 낡았다고 보고 새로 잡았으면, 끝날 때 남의 잠금을 지우지 않는다
  const theirs = `${JSON.stringify({ pid: 4242, at: '2026-12-02T06:00:31.000Z' })}\n`;
  const overtaken = p.make({ fsImpl: { ...fs, renameSync: (from, to) => { fs.writeFileSync(lock, theirs); return fs.renameSync(from, to); } } });
  assert.equal(overtaken.decide(ME, { id: 'abcdefabcdefabcd', status: '안 함' }).ok, true);
  assert.equal(fs.readFileSync(lock, 'utf8'), theirs, 'the other side’s lock stays');
  fs.rmSync(lock);
  // 동기화가 잠금을 쥔 채 판단을 쓰고 놓으면, 그 뒤의 파일을 새로 읽어 합친다(동기화가 쓴 줄을 덮지 않는다)
  holdLock(lock);
  const synced = { version: 1, 받은때: '2026-12-02T05:00:00.000Z', 판단: [{ id: 'dddddddddddddddd', status: '안 함', decidedAt: '2026-12-02T05:00:00.000Z', 제목: '웹에서 정함', 출처: '워크스페이스' }] };
  const writer = require('node:child_process').spawn(process.execPath, ['-e', `process.stdout.write('ready');setTimeout(()=>{const fs=require('fs');fs.writeFileSync(${JSON.stringify(file)},${JSON.stringify(JSON.stringify(synced))});fs.rmSync(${JSON.stringify(lock)},{force:true});},150)`], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const done = new Promise(resolve => writer.once('exit', resolve));
  await new Promise(resolve => writer.stdout.once('data', resolve));
  assert.equal(p.rsi.decide(ME, { id: 'abcdefabcdefabcd', status: '보류' }).ok, true);
  await done;
  const merged = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(merged.받은때, '2026-12-02T05:00:00.000Z');
  assert.deepEqual(merged.판단.map(d => [d.id, d.status]), [['dddddddddddddddd', '안 함'], ['abcdefabcdefabcd', '보류']]);
  assert.equal(fs.existsSync(`${lock}.reclaim`), false, 'no reclaim lock is left behind');
});

/* ── 낡은 잠금 회수(GA2): 회수 잠금(<잠금>.reclaim) 안에서 다시 보고, 새 주인의 잠금은 지우지 않는다 ── */

test('the process number in a lock is read in both forms, and only a living process counts as alive', () => {
  assert.equal(lockPidOf(`${JSON.stringify({ pid: 4321, at: '2026-12-02T06:00:00.000Z' })}\n`), 4321, 'this app writes JSON');
  assert.equal(lockPidOf('5678 a1b2c3d4e5f6 2026-12-02T06:00:00.000Z\n'), 5678, '자기개선동기.js writes 「pid random time」');
  for (const odd of ['', '{"pid":"12"}', 'abc 1', '{깨짐', null, 7]) assert.equal(lockPidOf(odd), null, String(odd));
  assert.equal(pidAlive(process.pid), true);
  for (const odd of [0, -1, 1.5, '1', null, Number.MAX_SAFE_INTEGER + 1]) assert.equal(pidAlive(odd), false, String(odd));
});

test('reclaiming a stale lock never removes the lock a new owner took in the meantime', () => {
  const p = place();
  const file = at(p, 'workspace-decisions.json'), lock = at(p, 'workspace-decisions.json.lock'), reclaim = `${lock}.reclaim`;
  write(file, { version: 1, 받은때: null, 판단: [{ id: 'abcdefabcdefabcd', status: '보류', decidedAt: '2026-12-01T00:00:00.000Z', 제목: '있던 결정' }] });
  const before = fs.readFileSync(file, 'utf8');
  holdLock(lock, LOCK.staleMs + 1000); // 죽은 프로세스(99999)가 남긴 낡은 잠금
  const theirs = `${JSON.stringify({ pid: 4242, at: new Date(NOW).toISOString() })}\n`;
  const removed = [];
  let overtaken = false;
  // 우리가 낡은 잠금을 본 바로 뒤에, 다른 작성자가 먼저 회수하고 새 잠금을 쥔다(옛 코드는 여기서 그 새 잠금을 지웠다)
  const fsImpl = {
    ...fs,
    statSync: (f, ...rest) => {
      const stat = fs.statSync(f, ...rest);
      if (!overtaken && path.resolve(String(f)) === path.resolve(lock)) {
        overtaken = true;
        fs.writeFileSync(lock, theirs);
        fs.utimesSync(lock, NOW / 1000, NOW / 1000);
      }
      return stat;
    },
    unlinkSync: f => { removed.push(path.basename(String(f))); return fs.unlinkSync(f); },
  };
  const rsi = p.make({ fsImpl, alive: pid => pid === 4242 });
  assert.deepEqual(rsi.decide(ME, { id: 'abcdefabcdefabcd', status: '승인' }), { ok: false, code: 'BUSY' });
  assert.equal(overtaken, true, 'the other writer did step in');
  assert.equal(fs.readFileSync(lock, 'utf8'), theirs, 'the new owner’s lock is still there');
  assert.equal(removed.includes('workspace-decisions.json.lock'), false, 'the lock file was never unlinked');
  assert.equal(fs.existsSync(reclaim), false, 'our reclaim lock is let go');
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'nothing was written while the other side held the lock');
});

test('while another process holds the .reclaim lock the stale lock is left to it; a .reclaim left over 120 seconds is cleared', () => {
  const p = place();
  const lock = at(p, '멈춤.json.lock'), reclaim = `${lock}.reclaim`;
  write(at(p, '꺼둠'), '');
  write(at(p, '멈춤.json'), { 까닭: '되돌림' });
  holdLock(lock, LOCK.staleMs + 1000);
  holdLock(reclaim, 1000); // 다른 프로세스가 지금 회수하는 중
  const before = contentsOf(p.dir);
  assert.deepEqual(p.rsi.setPaused(ME, false), { ok: false, code: 'BUSY' });
  assert.deepEqual(contentsOf(p.dir), before, 'the stale lock and the reclaim lock are both left alone');
  // 회수하던 프로세스가 죽어 120초 넘게 남은 회수 잠금은 치우고, 그 뒤 낡은 잠금을 회수한다
  holdLock(reclaim, LOCK.reclaimStaleMs + 1000);
  const resumed = p.rsi.setPaused(ME, false);
  assert.deepEqual([resumed.ok, resumed.action], [true, 'resume']);
  assert.deepEqual([fs.existsSync(at(p, '멈춤.json')), fs.existsSync(lock), fs.existsSync(reclaim)], [false, false, false]);
});

test('a stale lock whose process is still alive is not reclaimed, in either lock format', () => {
  const p = place();
  const lock = at(p, '멈춤.json.lock');
  write(at(p, '꺼둠'), '');
  write(at(p, '멈춤.json'), { 까닭: '되돌림' });
  const living = p.make({ alive: pid => pid === 99999 || pid === 5678 });
  holdLock(lock, LOCK.staleMs + 1000); // JSON 꼴, pid 99999
  let before = contentsOf(p.dir);
  assert.deepEqual(living.setPaused(ME, false), { ok: false, code: 'BUSY' });
  assert.deepEqual(contentsOf(p.dir), before);
  // 자기개선동기.js가 쓰는 한 줄 꼴
  write(lock, '5678 a1b2c3d4e5f6 2026-12-02T05:00:00.000Z\n');
  const t = (NOW - LOCK.staleMs - 1000) / 1000;
  fs.utimesSync(lock, t, t);
  before = contentsOf(p.dir);
  assert.deepEqual(living.setPaused(ME, false), { ok: false, code: 'BUSY' });
  assert.deepEqual(contentsOf(p.dir), before);
  assert.equal(fs.existsSync(`${lock}.reclaim`), false);
  // 그 프로세스가 끝났으면 회수한다
  assert.equal(p.rsi.setPaused(ME, false).ok, true);
  assert.equal(fs.existsSync(lock), false);
});

/* ── 결정의 낙관적 잠금(GA3) ── */

test('a decision carries the decided time the screen saw: if the sync changed it meanwhile, nothing is written and CHANGED brings the newest reading', () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  const id = sha16('지침:docs/AI_운영원칙.md 분할 및 압축');
  const file = at(p, 'workspace-decisions.json');
  const seen = '2026-12-01T01:00:00.000Z', synced = '2026-12-02T05:00:00.000Z';
  const held = { id, status: '보류', decidedAt: seen, 제목: 'docs/AI_운영원칙.md 분할 및 압축', 출처: '솔리오' };
  write(file, { version: 1, 받은때: null, 판단: [held] });
  assert.equal(p.rsi.snapshot(ME).summary.proposals[0].decision.decidedAt, seen, 'the screen sees 보류 at this time');
  // 화면이 보류를 보는 사이 동기화가 「안 함」을 저장한다
  write(file, { version: 1, 받은때: synced, 판단: [held, { id, status: '안 함', decidedAt: synced, 제목: '웹에서 정함', 출처: '워크스페이스' }] });
  const before = fs.readFileSync(file, 'utf8');
  const got = p.rsi.decide(ME, { id, status: '', expectedDecidedAt: seen });
  assert.deepEqual([got.ok, got.code], [false, 'CHANGED']);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'the 안 함 the sync wrote stays; nothing is written');
  assert.deepEqual(got.snapshot.summary.decisions[id], { status: '안 함', note: '', decidedAt: synced }, 'the answer carries the newest decision');
  assert.deepEqual(fs.readdirSync(p.dir).filter(n => n.includes('.tmp') || n.endsWith('.lock') || n.endsWith('.reclaim')), []);
  // 새 판을 본 뒤 다시 누르면 된다
  assert.equal(p.rsi.decide(ME, { id, status: '', expectedDecidedAt: synced }).ok, true);
  // 지운 줄은 결정 없음(null)이다. 결정 없음을 본 화면은 결정할 수 있고, 그 뒤 결정 없음을 본 다른 화면은 덮지 못한다
  assert.equal(p.rsi.decide(ME, { id, status: '승인', expectedDecidedAt: null }).ok, true);
  const late = p.rsi.decide(ME, { id, status: '보류', expectedDecidedAt: null });
  assert.deepEqual([late.ok, late.code, late.snapshot.summary.decisions[id].status], [false, 'CHANGED', '승인']);
  // 본 때를 싣지 않은 부름은 예전처럼 확인 없이 쓴다
  assert.equal(p.rsi.decide(ME, { id, status: '보류' }).ok, true);
  // 꼴이 틀린 본 때는 거절한다
  for (const bad of ['', '어제', `${synced}${' '.repeat(20)}`, 7, {}, [], true]) assert.deepEqual(p.rsi.decide(ME, { id, status: '승인', expectedDecidedAt: bad }), { ok: false, code: 'INVALID' }, JSON.stringify(bad));
  assert.deepEqual(decisionInput({ id, status: '승인', expectedDecidedAt: null }), { id, status: '승인', note: undefined, expectedDecidedAt: null });
  assert.deepEqual(decisionInput({ id, status: '승인', expectedDecidedAt: synced }), { id, status: '승인', note: undefined, expectedDecidedAt: synced });
});

test('a decision of the wrong shape is refused and the file is left alone', () => {
  const p = place();
  write(at(p, 'workspace-decisions.json'), { version: 1, 받은때: null, 판단: [] });
  const before = fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8');
  const bad = [
    null, 'x', [], {}, { id: 'abcdefabcdefabcd' }, { id: 'abcdefabcdefabcd', status: '예' }, { id: '__proto__', status: '승인' }, { id: 'constructor', status: '승인' },
    { id: 'abc', status: '승인' }, { id: '../../x', status: '승인' }, { id: 'a'.repeat(81), status: '승인' }, { id: 'a'.repeat(65), status: '승인' }, { id: 7, status: '승인' },
    { id: 'odd.id1', status: '승인' }, { id: 'given-id.1', status: '승인' }, { id: 'sk-abcdefabcdefabcd', status: '승인' }, { id: 'sk-ant-abcdefabcdef', status: '승인' },
    { id: 'ghp_abcdefabcdefabcd', status: '승인' }, { id: 'AKIAABCDEFGHIJKLMNOP', status: '승인' }, { id: 'AIzaSyabcdefabcdef', status: '승인' }, { id: 'xoxb-1234-abcd', status: '승인' },
    { id: 'run:sk-abcdefabcdef', status: '승인' }, { id: 'prototype', status: '승인' },
    { id: 'abcdefabcdefabcd', status: '승인', note: 'x'.repeat(301) }, { id: 'abcdefabcdefabcd', status: '승인', note: `줄${String.fromCharCode(10)}바꿈` },
    { id: 'abcdefabcdefabcd', status: '승인', note: `방향${String.fromCharCode(0x202e)}뒤집기` }, { id: 'abcdefabcdefabcd', status: '승인', note: 5 },
  ];
  for (const input of bad) assert.deepEqual(p.rsi.decide(ME, input), { ok: false, code: 'INVALID' }, JSON.stringify(input));
  assert.equal(fs.readFileSync(at(p, 'workspace-decisions.json'), 'utf8'), before);
  assert.deepEqual(decisionInput({ id: 'session:key_1', status: '안 함', note: '가'.repeat(300) }), { id: 'session:key_1', status: '안 함', note: '가'.repeat(300) });
  // 받는 번호: 16자리 hex, 마침표 없는 4~64자 열쇠. 키 꼴이 아닌 낱말 안의 같은 글자는 괜찮다
  for (const good of ['abcdefabcdefabcd', 'abcd', 'a'.repeat(64), 'run:keep_1', 'task-sky-blue', 'ask-me']) assert.equal(validId(good), true, good);
});

/* ── 다시 재기 ── */

test('refresh runs the health tool without a shell, as Node, into today’s app snapshot, and never over the daily one', async () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP({ 시각: '2026-12-01T20:00:00.000Z' }));
  const daily = fs.readFileSync(at(p, 'snapshots', '2026-12-02.json'), 'utf8');
  const got = await p.rsi.refresh(ME);
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.equal(got.action, 'refresh');
  const target = at(p, 'snapshots', '2026-12-02.app.json');
  assert.ok(fs.existsSync(target));
  assert.equal(fs.readFileSync(at(p, 'snapshots', '2026-12-02.json'), 'utf8'), daily, 'the 03:40 snapshot is the 7-day evidence and stays as it was');
  const called = JSON.parse(fs.readFileSync(at(p, 'health-called.json'), 'utf8'));
  assert.deepEqual(called.argv, ['--저장', target]);
  assert.equal(called.runAsNode, '', 'a plain Node parent runs the tool with itself, no Electron switch');
  assert.equal(path.resolve(called.cwd).toLowerCase(), path.resolve(p.repo).toLowerCase(), 'it runs from the repository root of the tool');
  assert.equal(got.snapshot.summary.latest.from, 'app');
  assert.deepEqual(got.snapshot.summary.latest.지침.비만문서, []);
});

test('refresh hands the exact options to execFile: no shell, hidden window, 60 seconds, no Electron variables', async () => {
  const p = place();
  const seen = [];
  const execImpl = (file, args, opts, cb) => { seen.push({ file, args, opts }); fs.writeFileSync(args[2], JSON.stringify(SNAP())); setImmediate(() => cb(null, '', '')); };
  const rsi = p.make({ nodePath: 'X:\\node\\node.exe', execImpl, testEnv: { ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ATTACH_CONSOLE: '1' } });
  assert.equal((await rsi.refresh(ME)).ok, true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].file, 'X:\\node\\node.exe');
  assert.deepEqual(seen[0].args, [p.healthScript, '--저장', at(p, 'snapshots', '2026-12-02.app.json')]);
  assert.equal(seen[0].opts.shell, false);
  assert.equal(seen[0].opts.windowsHide, true);
  assert.equal(seen[0].opts.timeout, 60000);
  assert.deepEqual(Object.keys(seen[0].opts.env).filter(k => /^ELECTRON_/i.test(k)), [], 'the parent’s Electron variables do not reach the tool');
  assert.equal(seen[0].opts.env.SYNK_RSI_DIR, p.dir);
});

test('inside Electron the tools run with this PC’s node.exe; the installed app never runs itself as Node', async () => {
  const p = place();
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN());
  const empty = tempDir('synk-rsi-nonode-');
  const withNode = tempDir('synk-rsi-node-');
  write(path.join(withNode, 'node.cmd'), '@echo off');
  write(path.join(withNode, 'node.exe'), '');
  const seen = [];
  const execImpl = (file, args, opts, cb) => { seen.push({ file, opts }); if (args[1] === '--저장') { fs.writeFileSync(args[2], JSON.stringify(SNAP())); const t = new Date(Date.now() + seen.length * 1000); fs.utimesSync(args[2], t, t); } setImmediate(() => cb(null, JSON.stringify({ 결과: '되돌림' }), '')); };
  const inElectron = more => p.make({ electron: true, platform: 'win32', home: empty, execPath: 'X:\\SYNK Platform.exe', execImpl, env: { PATH: empty }, ...more });
  // 이 PC의 node.exe(PATH)가 먼저다. 셸이 필요한 node.cmd는 쓰지 않는다
  assert.equal((await inElectron({ env: { PATH: [empty, withNode].join(';') } }).refresh(ME)).ok, true);
  assert.equal(seen.at(-1).file, path.join(withNode, 'node.exe'));
  assert.equal(seen.at(-1).opts.env.ELECTRON_RUN_AS_NODE, undefined);
  // node.exe가 없으면 포장 전 판만 앱 실행 파일을 Node로 띄운다
  assert.equal((await inElectron({ packaged: false }).refresh(ME)).ok, true);
  assert.deepEqual([seen.at(-1).file, seen.at(-1).opts.env.ELECTRON_RUN_AS_NODE], ['X:\\SYNK Platform.exe', '1']);
  // 설치판은 RunAsNode 퓨즈가 꺼져 있어 앱을 하나 더 띄우지 않고 까닭을 말한다
  const count = seen.length;
  assert.deepEqual(await inElectron({ packaged: true }).refresh(ME), { ok: false, code: 'NODE_MISSING' });
  assert.deepEqual(await inElectron({ packaged: true }).revert(ME, { commit: COMMIT_UP }), { ok: false, code: 'NODE_MISSING', commit: COMMIT_UP, outcome: null });
  assert.equal(seen.length, count, 'nothing was started');
});

test('refresh says why it did not measure: missing tool, a failing tool, a tool that wrote nothing, a timeout', async () => {
  const p = place();
  assert.deepEqual(await p.make({ scriptPath: path.join(p.root, '없음.js') }).refresh(ME), { ok: false, code: 'SCRIPT_MISSING' });
  assert.deepEqual(await p.make({ testEnv: { RSI_TEST_MODE: 'fail' } }).refresh(ME), { ok: false, code: 'FAILED' });
  assert.deepEqual(await p.make({ testEnv: { RSI_TEST_MODE: 'nowrite' } }).refresh(ME), { ok: false, code: 'NOT_WRITTEN' });
  assert.deepEqual(await p.make({ testEnv: { RSI_TEST_MODE: 'hang' }, timeouts: { refresh: 400 } }).refresh(ME), { ok: false, code: 'TIMEOUT' });
});

test('one job at a time: a second refresh or a revert while one runs is BUSY, and the lock is let go afterwards', async () => {
  const p = place();
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN());
  const rsi = p.make({ testEnv: { RSI_TEST_DELAY: '700' } });
  const first = rsi.refresh(ME);
  assert.equal(rsi.isBusy(), 'refresh');
  assert.deepEqual(await rsi.refresh(ME), { ok: false, code: 'BUSY' });
  assert.deepEqual(await rsi.revert(ME, { commit: COMMIT_UP }), { ok: false, code: 'BUSY' });
  assert.equal((await first).ok, true);
  assert.equal(rsi.isBusy(), null);
  assert.equal((await rsi.refresh(ME)).ok, true, 'the lock is free again');
});

/* ── 되돌리기 ── */

test('revert refuses anything but a 40-character commit that a run lists as applied (올림 or 유지)', async () => {
  const p = place();
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 상태: '올림', 커밋: COMMIT_UP }));
  write(at(p, 'runs', '202611290340-abcdee', '기록.json'), RUN({ 상태: '못 고침', 커밋: COMMIT_FAILED }));
  write(at(p, 'runs', '202611280340-abcded', '기록.json'), RUN({ 상태: '되돌림', 커밋: COMMIT_BACK }));
  const rsi = p.make({ execImpl: () => { throw new Error('a refused revert must not run anything'); } });
  for (const bad of [null, {}, { commit: COMMIT_UP.slice(0, 39) }, { commit: COMMIT_UP.toUpperCase().replace(/1/g, 'A') }, { commit: `${COMMIT_UP} --x` }, { commit: 7 }, COMMIT_UP]) {
    assert.deepEqual(await rsi.revert(ME, bad), { ok: false, code: 'INVALID' }, JSON.stringify(bad));
  }
  assert.deepEqual(await rsi.revert(ME, { commit: 'e'.repeat(40) }), { ok: false, code: 'NOT_REVERTIBLE' }, 'a commit no run made');
  assert.deepEqual(await rsi.revert(ME, { commit: COMMIT_FAILED }), { ok: false, code: 'NOT_REVERTIBLE' }, 'a run that did not apply');
  assert.deepEqual(await rsi.revert(ME, { commit: COMMIT_BACK }), { ok: false, code: 'NOT_REVERTIBLE' }, 'already reverted');
  assert.equal(fs.existsSync(at(p, 'revert-called.json')), false);
});

test('revert of an applied commit runs 자기개선.js 되돌리기 <commit> --실행 and reports the result', async () => {
  const p = place();
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 상태: '유지', 커밋: COMMIT_KEPT }));
  const got = await p.rsi.revert(ME, { commit: COMMIT_KEPT });
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.deepEqual([got.action, got.commit], ['revert', COMMIT_KEPT]);
  assert.deepEqual(got.outcome, { 결과: '되돌림', 커밋: 'f'.repeat(40), 이유: '' });
  assert.equal(got.snapshot.available, true);
  const called = JSON.parse(fs.readFileSync(at(p, 'revert-called.json'), 'utf8'));
  assert.deepEqual(called.argv, ['되돌리기', COMMIT_KEPT, '--실행']);
  assert.equal(called.runAsNode, '');
  const failed = await p.make({ testEnv: { RSI_TEST_MODE: 'revert-fail' } }).revert(ME, { commit: COMMIT_KEPT });
  assert.deepEqual(failed, { ok: false, code: 'REVERT_FAILED', commit: COMMIT_KEPT, outcome: { 결과: '실패', 커밋: null, 이유: '되돌릴 대상 파일이 반영 커밋 이후 원격에서 이미 변경되었다' } });
  const seen = [];
  await p.make({ execImpl: (file, args, opts, cb) => { seen.push(opts); cb(null, JSON.stringify({ 결과: '되돌림' })); } }).revert(ME, { commit: COMMIT_KEPT });
  assert.deepEqual([seen[0].timeout, seen[0].shell, seen[0].windowsHide], [600000, false, true]);
  assert.equal(outcomeOf('없음'), null);
  // 앞 로그에 「{」가 섞여도, 결과가 객체 안에 객체를 품어도 마지막 결과 객체를 꺼낸다(A3)
  assert.deepEqual(outcomeOf(`git {stash} 경고 {\n${JSON.stringify({ 결과: '되돌림', 커밋: 'f'.repeat(40), 판: { a: 1 } }, null, 2)}`), { 결과: '되돌림', 커밋: 'f'.repeat(40), 이유: '' });
  assert.deepEqual(outcomeOf('{"결과":"실패"} 다음 줄 {"결과":"되돌림"}'), { 결과: '되돌림', 커밋: null, 이유: '' });
  assert.equal(outcomeOf('{"다른":"객체"}'), null, 'an object without 결과 is not the answer');
  assert.equal(fs.existsSync(at(p, 'check-called.json')), false, 'a revert that finished in time needs no check');
});

test('a revert that runs out of time is checked once with 되돌리기확인: reverted on the remote is a success with the new reading', async () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 상태: '올림', 커밋: COMMIT_UP }));
  const seen = [];
  const execImpl = (file, args, opts, cb) => {
    seen.push({ args: args.slice(1), timeout: opts.timeout, shell: opts.shell });
    if (args[1] === '되돌리기') {
      // 자기개선.js가 맞춘 뒤의 모습: 실행 기록은 수동되돌림, 멈춤.json이 선다
      setImmediate(() => cb(Object.assign(new Error('killed'), { killed: true, signal: 'SIGTERM', code: null }), '푸시 중\n'));
    } else {
      write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 상태: '수동되돌림', 커밋: COMMIT_UP }));
      write(at(p, '멈춤.json'), { 까닭: '수동 되돌리기 명령 실행', 커밋: COMMIT_UP });
      setImmediate(() => cb(null, JSON.stringify({ 결과: '되돌림', 커밋: COMMIT_BACK })));
    }
  };
  const rsi = p.make({ execImpl, nodePath: 'X:\\node\\node.exe' });
  const got = await rsi.revert(ME, { commit: COMMIT_UP });
  assert.deepEqual(seen, [
    { args: ['되돌리기', COMMIT_UP, '--실행'], timeout: 600000, shell: false },
    { args: ['되돌리기확인', COMMIT_UP], timeout: 60000, shell: false },
  ]);
  assert.deepEqual([got.ok, got.action, got.commit, got.outcome], [true, 'revert', COMMIT_UP, { 결과: '되돌림', 커밋: COMMIT_BACK, 이유: '' }]);
  assert.deepEqual([got.snapshot.summary.status, got.snapshot.summary.runs[0].상태], ['paused', '수동되돌림'], 'the answer carries the reading after the check matched the records');
  assert.equal(rsi.isBusy(), null);
  // 시험의 짧은 재기 한도가 더 짧으면 확인도 그 한도를 넘지 않는다
  seen.length = 0;
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 상태: '올림', 커밋: COMMIT_UP }));
  await p.make({ execImpl, nodePath: 'X:\\node\\node.exe', timeouts: { refresh: 5000 } }).revert(ME, { commit: COMMIT_UP });
  assert.equal(seen[1].timeout, 5000);
});

test('a timed-out revert that the check finds still running, not on the remote, or cannot confirm stays TIMEOUT, with the new reading', async () => {
  const p = place();
  write(at(p, 'snapshots', '2026-12-02.json'), SNAP());
  const answers = [
    ['진행중', { 결과: '진행중', 커밋: null, 이유: '' }],
    ['미반영', { 결과: '미반영', 커밋: null, 이유: '원격에 없음' }],
  ];
  for (const [word, outcome] of answers) {
    write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 상태: '올림', 커밋: COMMIT_UP }));
    const execImpl = (file, args, opts, cb) => {
      if (args[1] === '되돌리기') setImmediate(() => cb(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }), ''));
      else { write(at(p, '멈춤.json'), { 까닭: '수동 되돌리기 명령 실행', 진행수동되돌림: [{ 대상커밋: COMMIT_UP }] }); setImmediate(() => cb(null, JSON.stringify({ 결과: word, ...(outcome.이유 ? { 이유: outcome.이유 } : {}) }))); }
    };
    const got = await p.make({ execImpl, nodePath: 'X:\\node\\node.exe' }).revert(ME, { commit: COMMIT_UP });
    assert.deepEqual({ ...got, snapshot: undefined }, { ok: false, code: 'TIMEOUT', commit: COMMIT_UP, outcome, snapshot: undefined }, word);
    assert.equal(got.snapshot.available, true, `${word}: the newest reading comes with it`);
    assert.deepEqual([got.snapshot.summary.status, got.snapshot.summary.pauseInfo.대기], ['paused', 1], `${word}: the matched pause shows that a revert is still being matched`);
    // 진행중이면 도구가 지킨 멈춤.json(진행수동되돌림)이 그대로고, 다시 켜기도 그 기록을 지우지 않는다(GA4)
    assert.deepEqual(JSON.parse(fs.readFileSync(at(p, '멈춤.json'), 'utf8')).진행수동되돌림, [{ 대상커밋: COMMIT_UP }], `${word}: 멈춤.json keeps the running revert`);
    assert.deepEqual(p.rsi.setPaused(ME, false), { ok: false, code: 'PENDING_REVERT' }, `${word}: the protected pause cannot be switched back on`);
  }
  // 확인 도구도 실패하거나 시간이 다 되면 되돌리기의 답(있으면)과 함께 시간 초과다
  const failing = (file, args, opts, cb) => setImmediate(() => cb(Object.assign(new Error(args[1]), args[1] === '되돌리기' ? { killed: true } : { code: 1 }), args[1] === '되돌리기' ? JSON.stringify({ 결과: '진행중' }) : 'oops'));
  const got = await p.make({ execImpl: failing, nodePath: 'X:\\node\\node.exe' }).revert(ME, { commit: COMMIT_UP });
  assert.deepEqual([got.ok, got.code, got.outcome], [false, 'TIMEOUT', { 결과: '진행중', 커밋: null, 이유: '' }]);
  assert.equal(got.snapshot.available, true);
});

test('a real revert that hangs past its time is killed, then 되돌리기확인 runs as Node without a shell', async () => {
  const p = place();
  write(at(p, 'runs', '202611300340-abcdef', '기록.json'), RUN({ 상태: '올림', 커밋: COMMIT_UP }));
  const got = await p.make({ testEnv: { RSI_TEST_MODE: 'revert-hang' }, timeouts: { revert: 400 } }).revert(ME, { commit: COMMIT_UP });
  assert.deepEqual([got.ok, got.action, got.outcome], [true, 'revert', { 결과: '되돌림', 커밋: 'f'.repeat(40), 이유: '' }], JSON.stringify(got));
  assert.deepEqual(JSON.parse(fs.readFileSync(at(p, 'revert-called.json'), 'utf8')).argv, ['되돌리기', COMMIT_UP, '--실행']);
  assert.deepEqual(JSON.parse(fs.readFileSync(at(p, 'check-called.json'), 'utf8')).argv, ['되돌리기확인', COMMIT_UP]);
  const pending = await p.make({ testEnv: { RSI_TEST_MODE: 'revert-hang', RSI_TEST_CHECK: '미반영' }, timeouts: { revert: 400 } }).revert(ME, { commit: COMMIT_UP });
  assert.deepEqual([pending.ok, pending.code, pending.outcome], [false, 'TIMEOUT', { 결과: '미반영', 커밋: null, 이유: '원격에서 아직 보이지 않는다' }]);
  assert.equal(pending.snapshot.available, true);
});

/* ── 본체 연결 ── */

test('the five IPC channels sit behind the sender check and reach the service only for the signed-in platform account', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.ok(main.split(/\r?\n/).includes("const createRsiHealth=(...args)=>require('./rsi-health.cjs').createRsiHealth(...args);"));
  assert.ok(main.split(/\r?\n/).includes("const rsiSameLoginCall=(...args)=>require('./rsi-health.cjs').sameLoginCall(...args);"));
  const handlers = main.slice(main.indexOf('const handlers={'), main.indexOf('for(const [channel,handler]of Object.entries(handlers))'));
  const channels = {
    'synk:rsi-health-snapshot': "()=>rsiHealthCall((service,account)=>service.snapshot(account))",
    'synk:rsi-health-refresh': "()=>rsiHealthCall((service,account)=>service.refresh(account))",
    'synk:rsi-health-pause': "paused=>rsiHealthCall((service,account)=>service.setPaused(account,paused))",
    'synk:rsi-health-decide': "input=>rsiHealthCall((service,account)=>service.decide(account,input))",
    'synk:rsi-health-revert': "input=>rsiHealthCall((service,account)=>service.revert(account,input))",
  };
  for (const [channel, body] of Object.entries(channels)) assert.ok(handlers.includes(`'${channel}':${body},`), channel);
  assert.match(main, /for\(const \[channel,handler\]of Object\.entries\(handlers\)\)\{ipcMain\.removeHandler\(channel\);ipcMain\.handle\(channel,async\(event,\.\.\.args\)=>\{assertSender\(event,window,entry,runtime\.clientId\);/);
  const line = main.split(/\r?\n/).find(l => l.startsWith('async function rsiHealthCall(work){'));
  assert.ok(line, 'rsiHealthCall stays on one line');
  let made = 0;
  const asked = [];
  const made_with = [];
  const ctx = { rsiHealth: null, packaged: true, rsiSameLoginCall: sameLoginCall, createRsiHealth: options => { made_with.push(options); made += 1; return { snapshot: who => { asked.push(who); return { ok: true, available: false }; } }; } };
  const run = (runtime, smoke, status, work = (service, account) => service.snapshot(account)) => vm.runInNewContext(`${line}\nrsiHealthCall(work)`, Object.assign(ctx, { runtime, smoke, work, accountStatus: typeof status === 'function' ? status : () => status }));
  const yuho = { signedIn: true, account: { synk_user_id: 'owner-1234567890', display_name: '유호' }, sessionGeneration: 1 };
  assert.equal((await run({ clientId: 'world' }, false, yuho)).code, 'LAUNCHER_ONLY');
  assert.equal((await run({ clientId: 'platform' }, true, yuho)).code, 'LAUNCHER_ONLY', 'the smoke run never reads');
  assert.equal((await run({ clientId: 'platform' }, false, { signedIn: false, account: null })).code, 'SIGN_IN_REQUIRED');
  assert.equal((await run({ clientId: 'platform' }, false, { signedIn: true, account: null })).code, 'SIGN_IN_REQUIRED');
  assert.equal(made, 0, 'nothing is made before a signed-in platform window asks');
  assert.deepEqual({ ...await run({ clientId: 'platform' }, false, yuho) }, { ok: true, available: false });
  await run({ clientId: 'platform' }, false, yuho);
  assert.equal(made, 1, 'made once, lazily');
  assert.deepEqual(made_with.map(o => ({ ...o })), [{ packaged: true }], 'the service knows when it runs in the installed app');
  assert.deepEqual(asked.map(a => ({ ...a })), [yuho.account, yuho.account], 'the signed-in account is what the service checks');
  // 되돌리기가 끝나기 전에 다른 계정으로 바뀌면 그 결과와 판을 넘기지 않는다(A1)
  let now = yuho;
  const switched = await run({ clientId: 'platform' }, false, () => now, async () => { now = { signedIn: true, account: { synk_user_id: 'other-1234567890' }, sessionGeneration: 2 }; return { ok: true, outcome: { 결과: '되돌림' }, snapshot: { available: true } }; });
  assert.deepEqual({ ...switched }, { ok: false, code: 'SIGN_IN_REQUIRED' });
});

test('the preload bridge is frozen, uses fixed channels, and lets only checked values through', async () => {
  let bridge;
  const calls = [];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8'), { require: () => ({ contextBridge: { exposeInMainWorld: (_n, v) => { bridge = v; } }, ipcRenderer: { invoke: async (...a) => { calls.push(a); return { ok: true }; }, on() {}, removeListener() {}, send() {} } }), process: { argv: [] } });
  // 창이 뜨며 첫 계정 열쇠를 한 번 받는다
  assert.deepEqual(calls.splice(0), [['synk:auth-key']]);
  const api = bridge.rsiHealth;
  assert.ok(Object.isFrozen(api));
  assert.deepEqual(Object.keys(api).sort(), ['decide', 'refresh', 'revert', 'setPaused', 'snapshot']);
  await api.snapshot({ synk_user_id: 'someone-else-000001' });
  await api.refresh('--저장 C:\\x');
  await api.setPaused(true);
  await api.setPaused(false);
  await api.decide({ id: 'abcdefabcdefabcd', status: '승인', extra: 'x', note: '메모' });
  await api.decide({ id: 'abcdefabcdefabcd', status: '' });
  await api.revert({ commit: COMMIT_UP, path: 'C:\\x' });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['synk:rsi-health-snapshot'], ['synk:rsi-health-refresh'], ['synk:rsi-health-pause', true], ['synk:rsi-health-pause', false],
    ['synk:rsi-health-decide', { id: 'abcdefabcdefabcd', status: '승인', note: '메모' }], ['synk:rsi-health-decide', { id: 'abcdefabcdefabcd', status: '' }],
    ['synk:rsi-health-revert', { commit: COMMIT_UP }],
  ]);
  const refused = [
    api.setPaused('true'), api.setPaused(1), api.decide(null), api.decide({ id: '__proto__', status: '승인' }), api.decide({ id: 'abcdefabcdefabcd', status: '예' }),
    api.decide({ id: 'abcdefabcdefabcd', status: '승인', note: 'x'.repeat(301) }), api.decide({ id: 'abcdefabcdefabcd', status: '승인', note: `a${String.fromCharCode(0x202e)}` }),
    // 번호 규칙은 본체(validId)와 같다: 마침표 · 65자 이상 · 3자 이하 · API 키 꼴은 건너가지 않는다
    ...['given-id.1', 'a'.repeat(65), 'abc', 'sk-abcdefabcdefabcd', 'ghp_abcdefabcdefabcd', 'AKIAABCDEFGHIJKLMNOP', 'AIzaSyabcdefabcdef', 'xoxb-1234-abcd', 'run:sk-abcdefabcdef', 'prototype'].map(id => api.decide({ id, status: '승인' })),
    api.revert(COMMIT_UP), api.revert({ commit: COMMIT_UP.slice(1) }), api.revert({ commit: COMMIT_UP.replace(/1/g, 'A') }),
  ];
  for (const r of await Promise.all(refused)) assert.deepEqual({ ...r }, { ok: false, code: 'INVALID' });
  assert.equal(calls.length, 7, 'nothing refused reaches main');
  // 본체가 받는 번호는 다리도 넘긴다
  await api.decide({ id: 'a'.repeat(64), status: '보류' });
  await api.decide({ id: 'run:keep_1', status: '보류' });
  assert.deepEqual(calls.slice(7).map(c => c[1].id), ['a'.repeat(64), 'run:keep_1']);
  // 화면이 본 결정 때(낙관적 잠금)는 null이나 40자 안의 날짜 글만 건너간다. 생략하면 칸이 생기지 않는다
  await api.decide({ id: 'abcdefabcdefabcd', status: '', expectedDecidedAt: '2026-12-01T01:00:00.000Z' });
  await api.decide({ id: 'abcdefabcdefabcd', status: '승인', expectedDecidedAt: null, note: '메모' });
  assert.deepEqual(JSON.parse(JSON.stringify(calls.slice(9))), [
    ['synk:rsi-health-decide', { id: 'abcdefabcdefabcd', status: '', expectedDecidedAt: '2026-12-01T01:00:00.000Z' }],
    ['synk:rsi-health-decide', { id: 'abcdefabcdefabcd', status: '승인', note: '메모', expectedDecidedAt: null }],
  ]);
  assert.equal('expectedDecidedAt' in calls[4][1], false, 'left out, it does not appear');
  for (const bad of ['', '어제', 'x'.repeat(41), 7, {}, false]) {
    assert.deepEqual({ ...(await api.decide({ id: 'abcdefabcdefabcd', status: '승인', expectedDecidedAt: bad })) }, { ok: false, code: 'INVALID' }, JSON.stringify(bad));
  }
  assert.equal(calls.length, 11, 'a malformed seen time never reaches main');
  for (const id of ['given-id.1', 'a'.repeat(65), 'sk-abcdefabcdefabcd', 'a'.repeat(64), 'run:keep_1']) assert.equal(validId(id), id === 'a'.repeat(64) || id === 'run:keep_1', id);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'launcher.mjs'), 'utf8'), /rsiHealth:bridge\?\.rsiHealth\|\|null/);
});
