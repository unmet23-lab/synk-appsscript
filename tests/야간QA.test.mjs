// 새벽 손님 걷기의 영수증이 지나는 길: 서버 nightly-qa 단위(bin/실행.mjs), 내보내기읽기.py의 qa/ 칸, PC 받기, 아침 점검 판정(tools/lib/야간QA점검.js).
// 걷기 자체는 tests/손님걷기.test.mjs가 본다. 네트워크에 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { 야간QA실행 as 서버야간QA실행, 야간QA칸 } from '../tools/자동화서버/bin/실행.mjs';

const require = createRequire(import.meta.url);
const { 야간QA점검 } = require('../tools/lib/야간QA점검.js');
const 받기모듈 = require('../tools/자동화서버/받기.cjs');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUTO = path.join(REPO, 'tools', '자동화서버');
const tmp = (t, name) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `synk-nqa-${name}-`))); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return d; };
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const 읽 = (f) => fs.readFileSync(f, 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const 지금ms = Date.parse('2026-12-07T18:30:00Z'); // 12-08 03:30 KST

const 영수증글 = (o = {}) => JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: new Date(지금ms - 3 * 3600e3).toISOString(), durationMs: 1, host: 'synk-auto-1', summary: { total: 23, failed: 0, known: 4, resolved: 0, slowCount: 0, skipped: 1, late: 0 }, failures: [], resolved: [], still: [], server: [], 흠: [], ...o });

test('야간QA점검: 없으면 미실행, 찾은 흠은 고침 회차가 말하니 무음, 답 없는 주소와 밀린 칸과 느림 3건 이상만 한 줄씩', (t) => {
  const f = path.join(tmp(t, 'check'), 'nightly-qa', 'latest.json');
  const 문제 = (o, 덧 = {}) => { write(f, 영수증글(o)); return 야간QA점검({ 경로: f, 지금: 지금ms, ...덧 }).문제; };
  assert.deepEqual(야간QA점검({ 경로: f, 지금: 지금ms }), { 상태: '미실행', 문제: [] });
  assert.deepEqual(문제({}), []);
  assert.deepEqual(문제({ ranAt: new Date(지금ms - 40 * 3600e3).toISOString() }), ['새벽 손님 걷기가 40시간째 새 결과를 내지 않았습니다']);
  assert.deepEqual(문제({ ranAt: new Date(지금ms - 40 * 3600e3).toISOString() }, { 최대경과시간: 48 }), []);
  assert.deepEqual(문제({ summary: { failed: 3, late: 7, slowCount: 2 }, failures: ['가', '나', '다'], server: ['https://a/ HTTP 503'] }),
    ['세 번 다시 열어도 답이 없는 주소 1곳: https://a/ HTTP 503', '날마다 걸어야 할 파는 길 7칸을 이틀 넘게 걷지 못했습니다. 서버의 nightly-qa 시간과 메모리가 모자랍니다']);
  assert.deepEqual(문제({ summary: { failed: 0, slowCount: 3 } }), ['여는 데 오래 걸린 손님 화면 3곳']);
  // 한 줄이라도 깨지면 고침 회차가 목록을 통째로 건너뛰니, 그때는 아침이 말한다
  const 때 = new Date(지금ms).toISOString(), 줄 = { 열쇠: 'synk.im/|ko|글자 잘림|p', 종류: '글자 잘림', 글: '「지원 안내」', 폭들: [390], 처음: 때, 본때: 때 };
  assert.deepEqual(문제({ 흠: [줄] }), []);
  for (const 흠 of [undefined, {}, ...[null, { 처음: '-' }, { 본때: undefined }, { 폭들: 390 }, { 글: 12 }, { 글들: 3 }, { 종류: null }, { 열쇠: null }].map((x) => [줄, x && { ...줄, ...x }])]) {
    assert.match(문제({ 흠 }).join(), /^새벽 손님 걷기가 찾은 흠 목록이 깨져 있어 고치는 회차가 맡지 못했습니다$/, JSON.stringify(흠));
  }
  for (const 깨진글 of ['{깨짐', JSON.stringify({ schema: 'other' })]) { write(f, 깨진글); assert.deepEqual([야간QA점검({ 경로: f, 지금: 지금ms }).상태, 야간QA점검({ 경로: f, 지금: 지금ms }).문제.length], ['깨짐', 1]); }
});

test('야간QA점검: 기본 경로는 %LOCALAPPDATA%\\synk\\nightly-qa\\latest.json', (t) => {
  const d = tmp(t, 'default');
  const 옛 = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = d;
  try {
    write(path.join(d, 'synk', 'nightly-qa', 'latest.json'), 영수증글({ summary: { slowCount: 3 } }));
    assert.deepEqual(야간QA점검({ 지금: 지금ms }).문제, ['여는 데 오래 걸린 손님 화면 3곳']);
  } finally { if (옛 === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = 옛; }
});

/* ── 서버 단위 ─────────────────────────────────────────────────────── */

test('목록 · 단위: nightly-qa는 synk-auto로 매일 01:20 KST, 자격 없이 exports/qa와 exports/telemetry에 쓰고 Playwright 자리를 받는다', async () => {
  const u = JSON.parse(읽(path.join(AUTO, '목록.json'))).units.find((x) => x.id === 'nightly-qa');
  assert.deepEqual(u, { id: 'nightly-qa', unit: 'synk-auto-nightly-qa', title: '클라우드 야간 공개 화면 QA', user: 'synk-auto', kst: '매일 01:20', calendar: ['*-*-* 01:20:00 Asia/Seoul'], timeoutMin: 120, memoryMax: '4G', credentials: [], maxAgeHours: 36, exports: ['qa/', 'telemetry/'], replaces: [] });
  const { 단위들 } = await import(new URL('../tools/자동화서버/단위만들기.mjs', import.meta.url).href);
  const files = 단위들();
  const s = files['synk-auto-nightly-qa.service'];
  assert.match(s, /^User=synk-auto$/m);
  assert.match(s, /^ExecStart=\/opt\/synk-auto\/bin\/node \/opt\/synk-auto\/app\/tools\/자동화서버\/bin\/실행\.mjs nightly-qa$/m);
  assert.match(s, /^ReadWritePaths=\/srv\/synk-auto\/state \/srv\/synk-auto\/repo \/srv\/synk-auto\/exports\/qa \/srv\/synk-auto\/exports\/telemetry$/m);
  assert.match(s, /^Environment=PLAYWRIGHT_BROWSERS_PATH=\/opt\/synk-auto\/playwright$/m);
  assert.doesNotMatch(s, /LoadCredential/);
  assert.match(files['synk-auto-nightly-qa.timer'], /^OnCalendar=\*-\*-\* 01:20:00 Asia\/Seoul$/m);
  assert.equal(읽(path.join(AUTO, 'systemd', 'synk-auto-nightly-qa.service')), s);
  assert.match(읽(path.join(AUTO, '서버준비.sh')), /^d \$ROOT\/exports\/qa 2750 \$BASE \$EXPORT_GROUP 60d$/m);
});

async function 서버자리(t) {
  const d = tmp(t, 'srv');
  const p = (await import(new URL('../tools/자동화서버/lib/공통.mjs', import.meta.url).href)).경로({ SYNK_AUTO_ROOT: path.join(d, 'srv'), SYNK_AUTO_ETC: path.join(d, 'etc') });
  for (const x of [p.runs, p.exports, p.etc, p.repo]) fs.mkdirSync(x, { recursive: true });
  return { d, p };
}
const 서버덧 = (p, run, o = {}) => ({ p, env: {}, now: () => Date.now(), log: () => {}, heavyWaitMs: 0, sync: () => ({ ok: true, head: 'abc', warning: null }), run, ...o });
const 도구흉내 = (summary, code = 0) => async (cmd, args, o) => {
  const 출력 = args[args.indexOf('--출력') + 1];
  write(출력, JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: new Date().toISOString(), durationMs: 5, host: 'h', summary, failures: [] }));
  도구흉내.본 = { cmd, args, env: o.env, cwd: o.cwd };
  return { code, out: '야간 QA: 끝', err: '', ms: 1, timedOut: false };
};

test('서버 nightly-qa: 리포의 손님걷기.mjs를 Playwright 자리와 함께 돌리고 qa/<날짜>.json · latest.json을 남기며 상태를 적는다', async (t) => {
  const { p } = await 서버자리(t);
  const r = await 서버야간QA실행({}, 서버덧(p, 도구흉내({ total: 23, passed: 23, failed: 0, slowCount: 0, skipped: 0 })));
  assert.deepEqual([r.끝코드, r.결과.status, r.결과.code], [0, 'ok', null]);
  assert.deepEqual(도구흉내.본.args.slice(0, 2), [path.join(p.repo, 'tools', '손님걷기.mjs'), '--전부']);
  assert.equal(도구흉내.본.cwd, p.repo);
  assert.equal(도구흉내.본.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/synk-auto/playwright');
  assert.equal(도구흉내.본.env.NODE_PATH, '/opt/synk-auto/cli/node_modules');
  const 안쪽초 = Number(도구흉내.본.args[도구흉내.본.args.indexOf('--시간') + 1]);
  assert.ok(안쪽초 >= 60 && 안쪽초 < 120 * 60, String(안쪽초));
  const 이름들 = fs.readdirSync(path.join(p.exports, 'qa')).sort();
  assert.equal(이름들.length, 2);
  assert.ok(이름들.every((n) => 야간QA칸.test(n)), 이름들.join(','));
  assert.ok(이름들.includes('latest.json'));
  const 상태 = JSON.parse(읽(path.join(p.runs, 'nightly-qa.json')));
  assert.deepEqual([상태.lastStatus, 상태.consecutiveFailures, Boolean(상태.lastHealthyAt)], ['ok', 0, true]);
  assert.ok(!fs.existsSync(path.join(p.state, 'nightly-qa.lock')) && !fs.existsSync(path.join(p.state, 'heavy.lock')), '잠금을 푼다');
});

test('서버 nightly-qa: 결함(끝 코드 1)은 영수증이 있으면 제대로 돈 회차, 영수증이 없거나 도구가 못 돌면 실패 · 일시정지는 3', async (t) => {
  const { p } = await 서버자리(t);
  const 결함 = await 서버야간QA실행({}, 서버덧(p, 도구흉내({ total: 23, passed: 21, failed: 2, slowCount: 0, skipped: 0 }, 1)));
  assert.deepEqual([결함.끝코드, 결함.결과.status, 결함.결과.code, 결함.결과.detail.failed], [0, 'ok', 'DEFECTS', 2]);
  const 없음 = await 서버야간QA실행({}, 서버덧(p, async () => ({ code: 1, out: '', err: 'boom', ms: 1, timedOut: false }), { now: () => Date.now() + 86_400_000 }));
  assert.deepEqual([없음.끝코드, 없음.결과.status, 없음.결과.code], [1, 'failed', 'REPORT_MISSING']);
  const 브라우저 = await 서버야간QA실행({}, 서버덧(p, 도구흉내({ total: 1, passed: 0, failed: 1, slowCount: 0, skipped: 0 }, 2)));
  assert.deepEqual([브라우저.끝코드, 브라우저.결과.code], [1, 'EXIT_2']);
  const 늦음 = await 서버야간QA실행({}, 서버덧(p, async () => ({ code: 143, out: '', err: '', ms: 1, timedOut: true })));
  assert.equal(늦음.결과.code, 'TIMEOUT');
  const 상태 = JSON.parse(읽(path.join(p.runs, 'nightly-qa.json')));
  assert.equal(상태.consecutiveFailures, 3, '건강 점검이 잇단 실패를 잡는다');
  const 목록 = { units: JSON.parse(읽(path.join(AUTO, '목록.json'))).units.map((u) => (u.id === 'nightly-qa' ? { ...u, paused: true, pauseReason: '시험' } : u)) };
  const 멈춤 = await 서버야간QA실행({}, 서버덧(p, async () => { throw new Error('부르면 안 됨'); }, { 목록 }));
  assert.deepEqual(멈춤, { 끝코드: 3, 결과: { status: 'paused', code: 'PAUSED' } });
  write(path.join(p.etc, 'off'), '');
  const 꺼짐 = await 서버야간QA실행({}, 서버덧(p, async () => { throw new Error('부르면 안 됨'); }));
  assert.equal(꺼짐.결과.code, 'off');
});

test('실행.mjs: 쓰는 법 검사는 그대로다(nightly-qa에도 --강제와 --정리를 함께 받지 않는다)', () => {
  const r = spawnSync(process.execPath, [path.join(AUTO, 'bin', '실행.mjs'), 'nightly-qa', '--강제', '--정리'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});

/* ── 내보내기읽기.py · PC 받기 ─────────────────────────────────────── */

function 파이썬찾기() {
  return ['python3', 'python'].find((x) => spawnSync(x, ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'], { windowsHide: true }).status === 0);
}

test('내보내기읽기.py: qa/는 latest.json과 <YYYY-MM-DD>.json만 목록에 내고 읽는다', (t) => {
  const python = 파이썬찾기();
  assert.ok(python, '이 시험에는 python이 있어야 한다');
  const d = tmp(t, 'py'), 뿌리 = path.join(d, 'exports');
  const 읽기 = (입력) => {
    const r = spawnSync(python, ['-I', path.join(AUTO, 'bin', '내보내기읽기.py')], { input: JSON.stringify(입력), encoding: 'utf8', env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: 뿌리 } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  write(path.join(뿌리, 'qa', 'latest.json'), '{"a":1}');
  write(path.join(뿌리, 'qa', '2026-12-08.json'), '{"b":2}');
  for (const n of ['evil.sh', 'latest.json.bak', '2026-12-8.json', 'x.json']) write(path.join(뿌리, 'qa', n), 'x');
  write(path.join(뿌리, 'qa', '깊은', 'latest.json'), 'x');
  const 목 = 읽기({ mode: 'list' });
  assert.deepEqual(목.entries.map((e) => e.rel).sort(), ['qa/2026-12-08.json', 'qa/latest.json']);
  const 답 = 읽기({ mode: 'read', rels: ['qa/latest.json', 'qa/evil.sh', 'qa/x.json', 'qa/깊은/latest.json', 'qa/../qa/latest.json', 'qa/latest.json\n'] }).files;
  assert.equal(Buffer.from(답[0].body, 'base64').toString(), '{"a":1}');
  assert.deepEqual(답.slice(1).map((x) => x.error), ['BAD_PATH', 'BAD_PATH', 'BAD_PATH', 'BAD_PATH', 'BAD_PATH']);
});

test('받기: qa/ 칸은 엄격하고, %LOCALAPPDATA%\\synk\\nightly-qa\\로 받아 서버가 더 새로우면 원자적으로 바꾼다', async (t) => {
  const { 받을칸인가, QA칸, 받기 } = 받기모듈;
  for (const ok of ['qa/latest.json', 'qa/2026-12-08.json']) assert.equal(받을칸인가(ok), true, ok);
  for (const bad of ['qa/evil.sh', 'qa/../x.json', 'qa/latest.json.bak', 'qa/a/latest.json', 'qa/2026-12-8.json', 'qa/latest.json\n']) assert.equal(받을칸인가(bad), false, bad);
  assert.ok(QA칸 instanceof RegExp);
  const d = tmp(t, 'pull');
  const 서버 = path.join(d, 'srv');
  write(path.join(서버, 'qa', 'latest.json'), '{"n":1}');
  write(path.join(서버, 'qa', '2026-12-08.json'), '{"n":1}');
  const 읽기 = (짐) => {
    if (짐.mode === 'list') return { present: true, entries: ['qa/latest.json', 'qa/2026-12-08.json', 'qa/evil.sh'].map((rel) => { const f = path.join(서버, ...rel.split('/')); return fs.existsSync(f) ? { rel, size: fs.statSync(f).size, mtime: Math.floor(fs.statSync(f).mtimeMs) } : { rel, size: 1, mtime: 1 }; }) };
    return { files: 짐.rels.map((rel) => { const f = path.join(서버, ...rel.split('/')); const b = fs.readFileSync(f); return { rel, size: b.length, mtime: Math.floor(fs.statSync(f).mtimeMs), sha256: sha(b), body: b.toString('base64') }; }) };
  };
  const 옵션 = { 작업본: path.join(d, 'pc'), 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기, 알림: () => ({ ok: true }), 올리기: () => { throw new Error('올리기 금지'); }, 대기패치안함: true };
  const r = await 받기(옵션);
  assert.equal(r.코드, 0, JSON.stringify(r));
  const 방 = path.join(d, 'local', 'synk', 'nightly-qa');
  assert.deepEqual(fs.readdirSync(방).sort(), ['2026-12-08.json', 'latest.json']);
  assert.equal(읽(path.join(방, 'latest.json')), '{"n":1}');
  // 다음 밤: 서버 latest.json이 새로워지면 바꾼다
  write(path.join(서버, 'qa', 'latest.json'), '{"n":2}');
  const 뒤 = new Date(Date.now() + 60_000); fs.utimesSync(path.join(서버, 'qa', 'latest.json'), 뒤, 뒤);
  await 받기(옵션);
  assert.equal(읽(path.join(방, 'latest.json')), '{"n":2}');
  assert.deepEqual(fs.readdirSync(방).sort(), ['2026-12-08.json', 'latest.json'], '임시 파일을 남기지 않는다');
});
