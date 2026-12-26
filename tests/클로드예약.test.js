'use strict';
// Claude 로컬 예약 자동 계정 순환(tools/클로드예약) — 목록 · 이관 · 실행기. 실제 git(임시 bare origin)과 가짜 오푸스워커로 돈다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const C = require('../tools/클로드예약/lib/공통.js');
const 이관 = require('../tools/클로드예약/이관.js');
const { runScheduledTask, parseArgs } = require('../tools/클로드예약/실행.js');
const { OS잠금 } = require('../tools/lib/OS잠금.js');
const 아침점검 = require('../tools/아침점검.js');

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'synk-test', GIT_AUTHOR_EMAIL: 'synk-test@example.invalid',
  GIT_COMMITTER_NAME: 'synk-test', GIT_COMMITTER_EMAIL: 'synk-test@example.invalid',
  GIT_CONFIG_NOSYSTEM: '1',
};
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: { ...process.env, ...GIT_ENV } }).trim();

const FAKE_WORKER = `'use strict';
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const argv = process.argv.slice(2); const get = (k) => argv[argv.indexOf(k) + 1];
const wd = get('--작업폴더');
if (process.env.FAKE_ARGS_OUT) fs.writeFileSync(process.env.FAKE_ARGS_OUT, JSON.stringify({ argv, prompt: fs.readFileSync(get('--지시문'), 'utf8'), cwd: process.cwd(), lightOff: process.env.SYNK_LIGHT_OFF || null }));
if (process.env.FAKE_TIMES_OUT) fs.appendFileSync(process.env.FAKE_TIMES_OUT, 'start ' + Date.now() + '\\n');
if (process.env.FAKE_REMOTE_ENV_OUT) fs.writeFileSync(process.env.FAKE_REMOTE_ENV_OUT, JSON.stringify({ report: process.env.SYNK_SCHED_REMOTE_REPORT || null }));
if (process.env.FAKE_REMOTE_LINES && process.env.SYNK_SCHED_REMOTE_REPORT) fs.writeFileSync(process.env.SYNK_SCHED_REMOTE_REPORT, process.env.FAKE_REMOTE_LINES);
if (process.env.FAKE_LS_OUT) fs.writeFileSync(process.env.FAKE_LS_OUT, JSON.stringify(fs.readdirSync(wd, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(wd, path.join(e.parentPath || e.path, e.name)).split(path.sep).join('/')).filter((p) => !p.startsWith('.git'))));
const mode = process.env.FAKE_MODE || 'ok';
const g = (...a) => cp.execFileSync('git', ['-C', wd, ...a]);
if (mode === 'dirty') fs.writeFileSync(path.join(wd, 'new.txt'), 'x');
if (mode === 'ignoredvideo') { fs.mkdirSync(path.join(wd, 'out'), { recursive: true }); fs.writeFileSync(path.join(wd, 'out', 'a.mp4'), 'v'); }
if (mode === 'ignoredvideo' || mode === 'tmpvideo') { fs.mkdirSync(path.join(wd, '.tmp'), { recursive: true }); fs.writeFileSync(path.join(wd, '.tmp', 'b.mp4'), 'v'); }
if (mode === 'detach') { fs.writeFileSync(path.join(wd, 'd.txt'), String(Date.now())); g('add', 'd.txt'); g('commit', '-q', '-m', 'd'); g('checkout', '-q', '--detach', 'origin/master'); }
if (mode === 'badorigin') g('remote', 'set-url', 'origin', path.join(wd, 'no-such-origin.git'));
if (mode === 'hangkids') {
  const kid = cp.spawn(process.execPath, ['-e', "process.on('SIGTERM',()=>{}); setInterval(()=>{},1000)"], { stdio: 'ignore' });
  fs.writeFileSync(process.env.FAKE_KID_PID, String(kid.pid));
}
if (mode === 'orphanpipe') {
  // 출력 파이프를 물려받은 손자를 떼어 두고 워커만 바로 끝난다 — close가 손자 때문에 오지 않는다
  const kid = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { cwd: require('os').tmpdir(), stdio: ['ignore', 'inherit', 'inherit'], detached: true });
  kid.unref();
  fs.writeFileSync(process.env.FAKE_KID_PID, String(kid.pid));
  process.stdout.write('orphan started\\n');
  process.exit(0);
}
if (mode === 'unpushed' || mode === 'pushed') { fs.writeFileSync(path.join(wd, 'c.txt'), String(Date.now()) + process.pid); g('add', 'c.txt'); g('commit', '-q', '-m', 'c'); }
if (mode === 'pushed') g('push', '-q', 'origin', 'HEAD:master');
const end = () => { if (process.env.FAKE_TIMES_OUT) fs.appendFileSync(process.env.FAKE_TIMES_OUT, 'end ' + Date.now() + '\\n'); process.exit({ ok: 0, fail: 1, limit: 3 }[mode] ?? 0); };
if (mode === 'hang' || mode === 'hangkids') setTimeout(() => {}, 60000);
else setTimeout(end, Number(process.env.FAKE_SLEEP_MS || 0));
`;
const FAKE_예약사본 = `const fs = require('fs');
if (process.argv[2] === '끝' && process.env.FAKE_END_OUT) fs.appendFileSync(process.env.FAKE_END_OUT, process.argv.slice(2).join(' ') + '\\n');
// 진짜 예약사본 끝처럼 기본은 「지워도 됨」 JSON을 낸다. FAKE_END_JSON=''이면 아무것도 내지 않는다(옛 판 · 깨진 출력).
if (process.argv[2] === '끝') process.stdout.write(process.env.FAKE_END_JSON !== undefined ? process.env.FAKE_END_JSON : JSON.stringify({ 결과: '지워도 됨', 남은것: [] }));
if (process.argv[2] === '들기' && process.env.FAKE_FLAG_ON_TAKE) fs.writeFileSync(process.env.FAKE_FLAG_ON_TAKE, 'disabled late\\n');
process.exit(process.argv[2] === '끝' ? Number(process.env.FAKE_END_CODE || 0) : 0);`;
const REAL_예약사본 = path.join(__dirname, '..', 'tools', '예약사본.js');
const FAKE_바로올리기 = `const fs = require('fs'); if (process.env.FAKE_LIGHT_OUT) fs.appendFileSync(process.env.FAKE_LIGHT_OUT, process.argv.slice(2).join(' ') + '\\n');`;
const FAKE_오리진판 = `process.stdout.write(process.env.FAKE_BOARD_OUT || ''); process.exit(Number(process.env.FAKE_BOARD_CODE || 0));`;

const LEGACY_STOP = '# synk-daily-mail-sweep — 24시간 서버 이관 완료 (정지)\n이 예약은 synk-auto-1로 완전 이관되어 정지된 예약이다. 아무 작업도 하지 않고 즉시 종료한다.\n';
const SKILL = (id) => `---\nname: ${id}\ndescription: 시험용 ${id}\n---\n\n# ${id} 본문\n\n할 일을 한다. 끝나면 archive_session을 부른다.\n`;

function fixture({ withGit = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-클로드예약-'));
  const f = {
    dir,
    stateDir: path.join(dir, 'state'),
    appTasksDir: path.join(dir, 'app'),
    codeRoot: path.join(dir, 'code'),
    wtRoot: path.join(dir, 'wt'),
    ext: path.join(dir, 'ext'),
    out: (n) => path.join(dir, n),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }),
  };
  fs.mkdirSync(path.join(f.codeRoot, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(f.codeRoot, 'tools', '오푸스워커.js'), FAKE_WORKER);
  fs.mkdirSync(f.ext, { recursive: true });
  f.mainRepo = path.join(dir, 'main');
  fs.mkdirSync(path.join(f.mainRepo, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(f.mainRepo, 'tools', '오리진판.js'), FAKE_오리진판);
  if (withGit) {
    const origin = path.join(dir, 'origin.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'master', origin]);
    execFileSync('git', ['init', '-q', '-b', 'master', f.mainRepo]);
    fs.writeFileSync(path.join(f.mainRepo, 'tools', '예약사본.js'), FAKE_예약사본);
    fs.writeFileSync(path.join(f.mainRepo, 'tools', '바로올리기.js'), FAKE_바로올리기);
    fs.writeFileSync(path.join(f.mainRepo, '.gitignore'), '*.mp4\n.tmp/\n');
    git(f.mainRepo, 'add', '-A');
    git(f.mainRepo, 'commit', '-q', '-m', 'init');
    git(f.mainRepo, 'remote', 'add', 'origin', origin);
    git(f.mainRepo, 'push', '-q', 'origin', 'master');
    git(f.mainRepo, 'fetch', '-q', 'origin');
  }
  f.writeApp = (id, text = SKILL(id)) => {
    fs.mkdirSync(path.join(f.appTasksDir, id), { recursive: true });
    fs.writeFileSync(path.join(f.appTasksDir, id, 'SKILL.md'), text);
  };
  // 이관을 마친 정본(<상태>/skills/<id>/SKILL.md) — 실행기는 이것만 읽는다
  f.writeSkill = (id, text = SKILL(id)) => {
    fs.mkdirSync(path.join(f.stateDir, 'skills', id), { recursive: true });
    fs.writeFileSync(path.join(f.stateDir, 'skills', id, 'SKILL.md'), text);
  };
  f.run = (id, extra = {}) => {
    const { env: extraEnv, ...rest } = extra;
    return runScheduledTask({
      // 이 fixture는 Claude 구독 경로와 기존 워커 계약을 검사한다. 실제 구독 분기는 네온 통합 시험에서 확인한다.
      catalog: { ...C.loadCatalog(), tasks: C.loadCatalog().tasks.map(t => t.mode === 'local-rotate' ? { ...t, model: 'claude-opus-5-6' } : t) },
      id,
      stateDir: f.stateDir,
      appTasksDir: f.appTasksDir,
      repoRoot: f.codeRoot,
      mainRepo: f.mainRepo,
      wtRoot: f.wtRoot,
      notifyImpl: async () => ({ ok: true }),
      slotWaitMs: 200,
      slotPollMs: 20,
      env: { ...process.env, ...GIT_ENV, SYNK_LIGHT_OFF: '', ...extraEnv },
      ...rest,
    });
  };
  return f;
}

// ───────────────────────── 목록 ─────────────────────────

test('목록: 스키마 · 24종(19 + 1 + 4) · 중복 없음 · 시각 형식', () => {
  const cat = C.loadCatalog();
  assert.equal(cat.schema, 'synk-claude-sched/v1');
  assert.deepEqual(cat.concurrencyGroups, { 'video-heavy': 3, 'browser-publish': 1, general: 2, 'final-check': 1, 'origin-build': 2 });
  // 영상 풀렌더(video-heavy 3슬롯)와 프레임 추출 + 판정(final-check 1슬롯)을 나눈다(GA1 · CA8)
  assert.deepEqual(cat.tasks.filter((t) => t.concurrencyGroup === 'video-heavy').map((t) => t.id).sort(),
    ['synk-daily-lab', 'synk-daily-lab-versions', 'synk-daily-synkbrief', 'synk-daily-yuhobuilds']);
  assert.equal(cat.tasks.find((t) => t.id === 'synk-sns-final-check').concurrencyGroup, 'final-check');
  // 07:00 LAB · 07:05 synkbrief · 07:10 yuhobuilds 세 편이 함께 시작할 수 있다
  const morning = cat.tasks.filter((t) => t.mode === 'local-rotate' && t.concurrencyGroup === 'video-heavy' && t.schedule.times.some((x) => /^07:/.test(x)));
  assert.ok(morning.length <= cat.concurrencyGroups['video-heavy']);
  assert.equal(cat.tasks.length, 24);
  const by = (m) => cat.tasks.filter((t) => t.mode === m).map((t) => t.id);
  assert.equal(by('local-rotate').length, 19);
  assert.deepEqual(by('server-stopped'), ['synk-daily-mail-sweep']);
  assert.deepEqual(by('app-keep'), ['origin-plan', 'origin-chief', 'synk-contest-stall-watch', 'synk-card-apply']);
  assert.equal(new Set(cat.tasks.map((t) => t.id)).size, 24);
  for (const t of cat.tasks.filter((x) => x.mode === 'local-rotate')) {
    assert.equal(t.taskName, `SYNK 클로드예약 ${t.id}`);
    assert.equal(t.model, ['synk-friday-judgment','synk-sns-final-check','synk-ci-repair'].includes(t.id) ? 'claude-opus-5-6' : 'gemini-4-neon-high');
    for (const tm of t.schedule.times) assert.match(tm, C.TIME_RE);
  }
  // origin-build는 전용 그룹(origin-build:2)의 두 줄기로 나뉜다(Wave 2C) — 예전 단일 id는 남지 않는다.
  assert.equal(cat.tasks.find((t) => t.id === 'origin-build'), undefined);
  for (const [id, track, range] of [['origin-build-shift', 'shift', '1-2'], ['origin-build-enter', 'enter', '3-4']]) {
    const ob = cat.tasks.find((t) => t.id === id);
    assert.equal(ob.precheck, 'origin-board-next');
    assert.deepEqual(ob.schedule.times, ['02:30', '14:30']);
    assert.equal(ob.concurrencyGroup, 'origin-build');
    assert.equal(ob.track, track);
    assert.equal(ob.remoteSlotRange, range);
    assert.equal(ob.skillFrom, 'origin-build');
  }
  // 12-19 공모 발표 매일 확인: 볼 줄이 없으면 L0(tools/공모발표확인.js)가 0토큰으로 끝내고, 게시 작업과 다투지 않게 general 그룹이다
  const rw = cat.tasks.find((t) => t.id === 'synk-contest-result-watch');
  assert.deepEqual(rw.schedule, { type: 'daily', times: ['10:10'] });
  assert.equal(rw.concurrencyGroup, 'general');
  assert.equal(rw.l0Runner, 'tools/공모발표확인.js');
  // 12-22 GitHub 시험 고침: 두 번 이어 깨진 시험이 없으면 L0(tools/ci고침감시.js)가 0토큰으로 끝낸다. 회차가 다음 회차와 겹치지 않게 세 시간 간격이다
  const 고침 = cat.tasks.find((t) => t.id === 'synk-ci-repair');
  assert.deepEqual(고침.schedule, { type: 'daily', times: ['01:50', '04:50', '07:50', '10:50', '13:50', '16:50', '19:50', '22:50'] });
  assert.ok(고침.timeoutMin < 180);
  assert.equal(고침.concurrencyGroup, 'general');
  assert.equal(고침.l0Runner, 'tools/ci고침감시.js');
  assert.deepEqual(cat.tasks.find((t) => t.id === 'synk-friday-judgment').schedule, { type: 'weekly', days: ['Tuesday', 'Friday'], times: ['10:00'] });
  assert.equal(cat.tasks.find((t) => t.id === 'synk-sns-final-check').schedule.times.length, 8);
  // 12-26 SNS 최종 확인: 다시 볼 편도 등록할 편도 없으면 L0(tools/단순편성실행.mjs)가 0토큰으로 끝낸다
  assert.equal(cat.tasks.find((t) => t.id === 'synk-sns-final-check').l0Runner, 'tools/단순편성실행.mjs');
  // 12-16 네이버 질문형 글 주간 회차: 같은 browser-publish 그룹의 월요일 작업과 시간이 겹치지 않는다
  const geo = cat.tasks.find((t) => t.id === 'synk-geo-qa-weekly');
  assert.deepEqual(geo.schedule, { type: 'weekly', days: ['Monday'], times: ['09:30'] });
  assert.equal(geo.concurrencyGroup, 'browser-publish');
  const 분 = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const 칸 = (t) => t.schedule.times.map((s) => [분(s), 분(s) + t.timeoutMin]);
  const 이웃 = cat.tasks.filter((t) => t.id !== geo.id && t.concurrencyGroup === 'browser-publish' && (t.schedule.type === 'daily' || (t.schedule.days || []).includes('Monday')));
  assert.ok(이웃.some((t) => t.id === 'synk-daily-publish'));
  const [[시작, 끝]] = 칸(geo);
  for (const t of 이웃) for (const [a, b] of 칸(t)) assert.ok(끝 <= a || b <= 시작, `${t.id}와 시간이 겹친다`);
  // 12-17 영문 Substack 질문형 글 주간 회차: 수요일 10:00, 같은 그룹의 매일 작업이나 수요일 작업과 겹치지 않는다
  const en = cat.tasks.find((t) => t.id === 'synk-geo-qa-en-weekly');
  assert.deepEqual(en.schedule, { type: 'weekly', days: ['Wednesday'], times: ['10:00'] });
  assert.equal(en.concurrencyGroup, 'browser-publish');
  const [[e시작, e끝]] = 칸(en);
  for (const t of cat.tasks.filter((x) => x.id !== en.id && x.concurrencyGroup === 'browser-publish' && (x.schedule.type === 'daily' || (x.schedule.days || []).includes('Wednesday')))) {
    for (const [a, b] of 칸(t)) assert.ok(e끝 <= a || b <= e시작, `${t.id}와 시간이 겹친다`);
  }
});

test('목록: 중복 id · 잘못된 시각 · 없는 그룹 · 범위 밖 한도는 거절한다', () => {
  const base = () => JSON.parse(fs.readFileSync(C.CATALOG_PATH, 'utf8'));
  const bad = [
    (c) => c.tasks.push({ ...c.tasks[0] }),
    (c) => { c.tasks[0].schedule.times = ['25:00']; },
    (c) => { c.tasks[0].concurrencyGroup = 'nope'; },
    (c) => { c.tasks[0].timeoutMin = 9999; },
    (c) => { c.tasks[0].worktree = 'half'; },
    (c) => { c.tasks[1].taskName = c.tasks[0].taskName; },
    (c) => { c.tasks[0].id = '../x'; },
    (c) => { c.tasks[0].mode = 'cloud'; },
  ];
  for (const mut of bad) {
    const c = base();
    mut(c);
    assert.throws(() => C.validateCatalog(c), /목록.json 검사 실패/);
  }
});

test('공통: 정지 스텁 판별 · 어댑터 머리말 · 상태 폴더 기본값', () => {
  const stub = C.makeStoppedStub({ id: 'session-retro', title: 'session-retro', targetDesc: '작업 스케줄러', migratedAt: '2026-12-06T00:00:00Z', frontmatter: '---\nname: x\n---\n' });
  assert.ok(C.isStoppedStub(stub));
  assert.ok(stub.startsWith('---\nname: x\n---\n'));
  assert.ok(C.isStoppedStub(LEGACY_STOP));
  assert.ok(C.isStoppedStub('# x\n이관 완료(정지)\n아무 작업도 하지 않고 끝낸다.'));
  assert.equal(C.isStoppedStub(SKILL('a')), false);
  // 정상 지시문의 「정지 · 즉시 종료」 낱말로 스텁 오탐을 내지 않는다(GA8 · CA7)
  assert.equal(C.isStoppedStub('# 게시\n비상 정지 상태면 즉시 종료한다. 그 외에는 오늘 게시분을 올린다.'), false);
  assert.equal(C.isStoppedStub('# 정지\n자동화 서버로 옮겨 정지했다. 아무 도구도 호출하지 말고 즉시 종료하라.'), false);
  assert.equal(C.isStoppedStub(`${LEGACY_STOP}\n${'긴 본문 '.repeat(800)}`), false, '4000바이트 넘으면 레거시 규칙을 쓰지 않는다');
  const p = C.buildAdapterPrompt({ task: { id: 'a', model: 'claude-opus-5-6' }, skillText: SKILL('a'), worktreePath: '/w/x', nowIso: 'T' });
  assert.match(p, /^\[자동 계정 순환 CLI 실행 안내\]/);
  assert.match(p, /EnterWorktree/);
  assert.match(p, /mcp__ccd_session_mgmt__archive_session/);
  assert.match(p, /SendUserFile/);
  assert.match(p, /예약사본\.js 끝 --실행/);
  assert.match(p, /\/w\/x/);
  assert.doesNotMatch(p, /^name: a$/m);
  assert.match(p, /# a 본문/);
  assert.equal(C.defaultStateDir({ SYNK_CLAUDE_SCHED_DIR: '/x/y' }), path.resolve('/x/y'));
  assert.equal(C.defaultStateDir({ LOCALAPPDATA: 'C:\\L' }, 'win32'), path.join('C:\\L', 'synk', 'claude-sched'));
  assert.equal(C.defaultAppTasksDir({ SYNK_CLAUDE_APP_TASKS_DIR: '/a/b' }), path.resolve('/a/b'));
});

test('공통: 14일 넘은 .log만 지운다', () => {
  const f = fixture();
  try {
    const logs = path.join(f.dir, 'logs');
    fs.mkdirSync(logs);
    const now = Date.now();
    const old = (n) => { const p = path.join(logs, n); fs.writeFileSync(p, 'x'); const t = new Date(now - 20 * 86400_000); fs.utimesSync(p, t, t); };
    old('a_old.log');
    old('keep.txt');
    fs.writeFileSync(path.join(logs, 'b_new.log'), 'x');
    assert.deepEqual(C.pruneOldLogs(logs, 14, now), ['a_old.log']);
    assert.deepEqual(fs.readdirSync(logs).sort(), ['b_new.log', 'keep.txt']);
  } finally { f.cleanup(); }
});

// ───────────────────────── 이관 ─────────────────────────

function migrationFixture() {
  const f = fixture();
  f.writeApp('session-retro');
  f.writeApp('synk-daily-threads');
  f.writeApp('synk-daily-mail-sweep');
  f.writeApp('origin-plan');
  f.writeApp('synk-card-apply');
  f.opts = { stateDir: f.stateDir, appTasksDir: f.appTasksDir, now: new Date('2026-12-06T10:00:00Z'), skipSchedulerCheck: true };
  return f;
}

test('이관: 미리보기는 아무것도 바꾸지 않는다', () => {
  const f = migrationFixture();
  try {
    f.writeApp('synk-daily-mail-sweep', LEGACY_STOP);
    const before = fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8');
    const r = 이관.run([], f.opts);
    const act = Object.fromEntries(r.items.map((x) => [x.id, x.action]));
    assert.equal(act['session-retro'], 'migrate');
    assert.equal(act['synk-daily-mail-sweep'], 'already_stopped');
    assert.equal(act['synk-daily-lab'], 'missing_source');
    assert.equal(act['origin-plan'], undefined, 'app-keep(12-07 앱 정본)은 건드리지 않는다');
    assert.equal(act['synk-card-apply'], undefined, 'app-keep은 건드리지 않는다');
    assert.equal(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8'), before);
    assert.equal(fs.existsSync(f.stateDir) && fs.existsSync(path.join(f.stateDir, 'app-backup')), false);
  } finally { f.cleanup(); }
});

test('이관: 실행은 백업 + 정본 + 정지 스텁, 재실행은 멱등, 되돌리기는 SHA-256 확인 뒤 바이트 동일 원복', () => {
  const f = migrationFixture();
  try {
    const orig = fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'));
    const r = 이관.run(['--실행'], f.opts);
    assert.ok(r.backupDir);
    const mf = JSON.parse(fs.readFileSync(path.join(r.backupDir, 'manifest.json'), 'utf8'));
    assert.deepEqual(mf.entries.map((e) => e.id).sort(), ['session-retro', 'synk-daily-mail-sweep', 'synk-daily-threads']);
    const e = mf.entries.find((x) => x.id === 'session-retro');
    assert.equal(e.sha256, C.sha256(orig));
    assert.equal(e.originalBytes, orig.length);
    assert.equal(e.mode, 'local-rotate');
    assert.ok(fs.readFileSync(path.join(f.stateDir, 'skills', 'session-retro', 'SKILL.md')).equals(orig));
    assert.equal(fs.existsSync(path.join(f.stateDir, 'skills', 'synk-daily-mail-sweep')), false, 'server-stopped는 정본을 두지 않는다');
    const stub = fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8');
    assert.ok(C.isStoppedStub(stub));
    assert.match(stub, /^---\nname: session-retro/);
    assert.match(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-mail-sweep', 'SKILL.md'), 'utf8'), /synk-auto-1/);
    assert.equal(fs.readFileSync(path.join(f.appTasksDir, 'origin-plan', 'SKILL.md'), 'utf8'), SKILL('origin-plan'));
    assert.equal(fs.readFileSync(path.join(f.appTasksDir, 'synk-card-apply', 'SKILL.md'), 'utf8'), SKILL('synk-card-apply'));

    // 재실행: 스텁으로 백업 · 정본을 덮지 않는다
    const r2 = 이관.run(['--실행'], { ...f.opts, now: new Date('2026-12-06T11:00:00Z') });
    assert.equal(r2.backupDir, null);
    assert.ok(r2.items.filter((x) => x.id === 'session-retro').every((x) => x.action === 'already_stopped'));
    assert.ok(fs.readFileSync(path.join(f.stateDir, 'skills', 'session-retro', 'SKILL.md')).equals(orig));
    assert.equal(fs.readdirSync(path.join(f.stateDir, 'app-backup')).length, 1);

    // 되돌리기 — 기본은 local-rotate만, server-stopped는 건너뛴다(CA4)
    const back = 이관.run(['--되돌리기', r.backupDir], f.opts);
    assert.deepEqual(back.restored.sort(), ['session-retro', 'synk-daily-threads']);
    assert.deepEqual(back.skippedServer, ['synk-daily-mail-sweep']);
    assert.ok(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-mail-sweep', 'SKILL.md'), 'utf8')), 'server-stopped는 스텁 그대로');
    assert.ok(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md')).equals(orig));
    assert.match(fs.readFileSync(path.join(f.stateDir, 'restored-session-retro.flag'), 'utf8'), /^restored /, '원복한 id는 Windows 실행기를 원복 정지 파일로 끈다');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'disabled-session-retro.flag')), false, '수동 정지 파일은 만들지 않는다');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-mail-sweep.flag')), false);
    // --서버포함이면 server-stopped도
    const all = 이관.run(['--되돌리기', r.backupDir, '--서버포함'], f.opts);
    assert.deepEqual(all.restored.sort(), ['session-retro', 'synk-daily-mail-sweep', 'synk-daily-threads']);
    assert.ok(!C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-mail-sweep', 'SKILL.md'), 'utf8')));
  } finally { f.cleanup(); }
});

test('이관: 되돌리기는 변조된 백업 · 경계 밖 폴더를 거절하고 아무것도 쓰지 않는다', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    const stubBefore = fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'), 'utf8');
    fs.appendFileSync(path.join(r.backupDir, 'session-retro', 'SKILL.md'), 'tampered');
    assert.throws(() => 이관.run(['--되돌리기', r.backupDir], f.opts), /SHA-256 불일치/);
    assert.equal(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'), 'utf8'), stubBefore);
    assert.throws(() => 이관.run(['--되돌리기', f.dir], f.opts), /app-backup 바로 아래/);
    assert.throws(() => 이관.run(['--되돌리기', path.join(r.backupDir, '..', '..', '..')], f.opts), /app-backup 바로 아래/);
  } finally { f.cleanup(); }
});

test('이관: 앱은 스텁인데 정본이 없으면 INVALID_CANONICAL로 멈추고 아무것도 바꾸지 않는다(GB8)', () => {
  const f = fixture();
  try {
    const stub = C.makeStoppedStub({ id: 'session-retro', targetDesc: 'x', migratedAt: 'y' });
    f.writeApp('session-retro', stub);
    f.writeApp('synk-daily-threads');
    const pre = 이관.run([], { stateDir: f.stateDir, appTasksDir: f.appTasksDir });
    assert.equal(pre.items.find((x) => x.id === 'session-retro').action, 'invalid_canonical');
    assert.equal(pre.items.find((x) => x.id === 'synk-daily-lab').action, 'missing_source', '앱도 정본도 없으면 경고만');
    assert.throws(() => 이관.run(['--실행'], { stateDir: f.stateDir, appTasksDir: f.appTasksDir }), (e) => e.code === 'INVALID_CANONICAL');
    assert.equal(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'), 'utf8'), SKILL('synk-daily-threads'), '다른 작업도 건드리지 않는다');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'app-backup')), false);
  } finally { f.cleanup(); }
});

test('이관: --끄기 · --켜기는 정지 파일을 만들고 지운다(없는 id 거절)', () => {
  const f = fixture();
  try {
    const o = { stateDir: f.stateDir, appTasksDir: f.appTasksDir };
    이관.run(['--끄기'], o);
    assert.ok(fs.existsSync(path.join(f.stateDir, 'disabled.flag')));
    이관.run(['--켜기'], o);
    assert.equal(fs.existsSync(path.join(f.stateDir, 'disabled.flag')), false);
    이관.run(['--끄기', 'synk-daily-threads'], o);
    assert.ok(fs.existsSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag')));
    // 정본이 없으면 켜지 않는다(앱 예약 쪽이 아직 원본일 수 있다)
    assert.throws(() => 이관.run(['--켜기', 'synk-daily-threads'], o), (e) => e.code === 'ENABLE_REFUSED');
    f.writeSkill('synk-daily-threads');
    이관.run(['--켜기', 'synk-daily-threads'], o);
    assert.equal(fs.existsSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag')), false);
    assert.throws(() => 이관.run(['--끄기', '../x'], o), /INVALID_ID/);
    assert.throws(() => 이관.run(['--끄기', 'origin-plan'], o), /UNKNOWN_ID/);
    const st = 이관.run(['--상태'], o);
    assert.equal(st.tasks.length, 24);
  } finally { f.cleanup(); }
});

// ───────────────────────── 실행기 ─────────────────────────

test('실행: 미등록 id · 경로 순회 · 앱 유지 · 서버 정지 id를 거절한다', async () => {
  const f = fixture();
  try {
    for (const [id, st] of [['../etc', 'invalid_id'], ['Session-Retro', 'invalid_id'], ['nope', 'unknown_id'], ['synk-daily-mail-sweep', 'unknown_id'], ['origin-plan', 'unknown_id'], ['synk-card-apply', 'unknown_id']]) {
      const r = await f.run(id);
      assert.equal(r.status, st, id);
      assert.equal(r.exitCode, 2);
    }
    assert.equal(fs.existsSync(path.join(f.stateDir, 'state.json')), false);
    assert.throws(() => parseArgs([]), /id가 필요/);
    assert.throws(() => parseArgs(['a', '--모름']), /모르는 인자/);
  } finally { f.cleanup(); }
});

test('실행: 비상 정지 파일이면 disabled로 끝낸다', async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    fs.mkdirSync(f.stateDir, { recursive: true });
    fs.writeFileSync(path.join(f.stateDir, 'disabled-session-retro.flag'), '');
    let r = await f.run('session-retro', { workDir: f.ext });
    assert.equal(r.status, 'disabled');
    assert.equal(r.exitCode, 0);
    fs.rmSync(path.join(f.stateDir, 'disabled-session-retro.flag'));
    fs.writeFileSync(path.join(f.stateDir, 'disabled.flag'), '');
    r = await f.run('session-retro', { workDir: f.ext });
    assert.equal(r.status, 'disabled');
    assert.equal(C.readState(f.stateDir).tasks['session-retro'].lastStatus, 'disabled');
  } finally { f.cleanup(); }
});

test('실행: 지시문이 없거나 정지 스텁이면 STUB_OR_MISSING(종료 2)', async () => {
  const f = fixture();
  try {
    let r = await f.run('session-retro', { workDir: f.ext });
    assert.equal(r.exitCode, 2);
    assert.equal(r.error, 'STUB_OR_MISSING');
    f.writeSkill('session-retro', C.makeStoppedStub({ id: 'session-retro', targetDesc: 'x', migratedAt: 'y' }));
    r = await f.run('session-retro', { workDir: f.ext });
    assert.equal(r.error, 'STUB_OR_MISSING');
    assert.equal(r.status, 'stub_or_missing');
    assert.equal(C.readState(f.stateDir).tasks['session-retro'].consecutiveFailures, 2);
  } finally { f.cleanup(); }
});

test('실행: 드라이런은 계획만 JSON으로 주고 잠금을 푼다', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-lab');
    const r = await f.run('synk-daily-lab', { dryRun: true });
    assert.equal(r.status, 'dry_run');
    assert.equal(r.plan.model, 'claude-opus-5-6');
    assert.equal(r.plan.concurrencyGroup, 'video-heavy');
    assert.equal(r.plan.groupSlots, 3);
    assert.ok(r.plan.promptBytes > r.plan.skillBytes);
    const lock = OS잠금(path.join(f.stateDir, 'locks', 'task-synk-daily-lab.lock.sqlite'));
    assert.equal(lock.busy, undefined);
    lock.풀기();
    assert.equal(fs.existsSync(path.join(f.wtRoot)), false);
  } finally { f.cleanup(); }
});

test('실행: 같은 작업이 돌고 있으면 skipped_busy', async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    const lock = OS잠금(path.join(f.stateDir, 'locks', 'task-session-retro.lock.sqlite'));
    try {
      const r = await f.run('session-retro', { workDir: f.ext });
      assert.equal(r.status, 'skipped_busy');
      assert.equal(r.exitCode, 0);
    } finally { lock.풀기(); }
  } finally { f.cleanup(); }
});

test('실행: browser-publish 1슬롯 — 잡혀 있으면 기다리다 건너뛰고, 둘이 동시에 오면 차례로 돈다', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-threads');
    f.writeSkill('synk-daily-publish');
    const slot = OS잠금(path.join(f.stateDir, 'locks', 'group-browser-publish-slot-0.lock.sqlite'));
    let r;
    try { r = await f.run('synk-daily-threads', { workDir: f.ext, slotWaitMs: 150 }); } finally { slot.풀기(); }
    assert.equal(r.status, 'skipped_slot_busy');

    const times = f.out('times.txt');
    const env = { FAKE_TIMES_OUT: times, FAKE_SLEEP_MS: '300' };
    const [a, b] = await Promise.all([
      f.run('synk-daily-threads', { workDir: f.ext, env, slotWaitMs: 10_000 }),
      f.run('synk-daily-publish', { workDir: f.ext, env, slotWaitMs: 10_000 }),
    ]);
    assert.equal(a.status, 'ok');
    assert.equal(b.status, 'ok');
    const ev = fs.readFileSync(times, 'utf8').trim().split('\n').map((l) => l.split(' ')[0]);
    assert.deepEqual(ev, ['start', 'end', 'start', 'end'], '겹치지 않는다');
  } finally { f.cleanup(); }
});

test('실행: origin-board-next 사전 점검(--json)이 장 0 · 진행 중 뺀 장 0이면 0토큰으로 건너뛴다(GB6)', async () => {
  const f = fixture();
  try {
    f.writeSkill('origin-build'); // 두 줄기 회차는 origin-build 정본을 함께 쓴다(skillFrom)
    const args = f.out('args.json');
    const none = JSON.stringify({ 장: [], 뺀것: [{ id: 'y', 상태: '보류', 까닭: '기다림' }] });
    let r = await f.run('origin-build-shift', { workDir: f.ext, env: { FAKE_BOARD_OUT: none, FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'skipped_no_work');
    assert.equal(fs.existsSync(args), false, '워커를 부르지 않는다');
    r = await f.run('origin-build-shift', { workDir: f.ext, env: { FAKE_BOARD_OUT: none, FAKE_BOARD_CODE: '4', FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok', '점검이 실패하면 그냥 돈다');
    fs.rmSync(args);
    r = await f.run('origin-build-shift', { workDir: f.ext, env: { FAKE_BOARD_OUT: '집을 장 없음\n', FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok', 'JSON이 아니면 그냥 돈다');
    fs.rmSync(args);
    r = await f.run('origin-build-shift', { workDir: f.ext, env: { FAKE_BOARD_OUT: JSON.stringify({ 장: [], 뺀것: [{ id: 'x', 상태: '만드는중', 까닭: '설계 바뀜' }] }), FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok', '만드는중인 뺀 장이 있으면 건너뛰지 않는다');
    fs.rmSync(args);
    r = await f.run('origin-build-shift', { workDir: f.ext, skipPrecheck: true, env: { FAKE_BOARD_OUT: none, FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    assert.ok(fs.existsSync(args));
  } finally { f.cleanup(); }
});

test('실행(축 2): 워커 인자 끝에 --로컬사유 scheduler를 붙이고 앞 3개(--로컬 --model 모델)는 그대로 둔다 · 환경변수로 사유를 넘기지 않는다', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-threads');
    const args = f.out('args.json');
    const r = await f.run('synk-daily-threads', { workDir: f.ext, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    const got = JSON.parse(fs.readFileSync(args, 'utf8'));
    assert.deepEqual(got.argv.slice(0, 3), ['--로컬', '--model', 'claude-opus-5-6']);
    assert.deepEqual(got.argv.slice(-2), ['--로컬사유', 'scheduler']);
    assert.equal(got.argv.filter(a => a === '--로컬사유').length, 1);
    assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'tools', '클로드예약', '실행.js'), 'utf8').includes('SYNK_LOCAL_REASON'));
    // 12-14: 워커 지시문에 끊기는 절대 시각과 마무리 규칙이 실린다(로컬 회차).
    const m = /- 이 회차는 \d\d-\d\d \d\d:\d\d KST\((\d{4}-\d\d-\d\dT[\d:.]+Z)\)에 강제로 끊긴다\./.exec(got.prompt);
    assert.ok(m, got.prompt.slice(0, 1500));
    const left = Date.parse(m[1]) - Date.now();
    assert.ok(left > 0 && left <= 10_000 * 60_000, `마감은 앞으로 작업 한도 안: ${left}`);
    assert.ok(got.prompt.indexOf('마감 25분 전에는') < got.prompt.indexOf('\n---\n'), '마감 안내는 본문 앞 머리말에 든다');
  } finally { f.cleanup(); }
});

test('실행: 워커 인자 · 어댑터 지시문 · 임시 파일 정리 · 로그', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-threads');
    const args = f.out('args.json');
    const r = await f.run('synk-daily-threads', { workDir: f.ext, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    const got = JSON.parse(fs.readFileSync(args, 'utf8'));
    assert.deepEqual(got.argv.slice(0, 3), ['--로컬', '--model', 'claude-opus-5-6']);
    assert.equal(got.argv[got.argv.indexOf('--작업폴더') + 1], path.resolve(f.ext));
    assert.match(got.prompt, /^\[자동 계정 순환 CLI 실행 안내\]/);
    assert.match(got.prompt, /synk-daily-threads 본문/);
    assert.deepEqual(fs.readdirSync(path.join(f.stateDir, 'tmp')), [], '임시 지시문을 지운다');
    assert.ok(fs.existsSync(r.logFile));
    const t = C.readState(f.stateDir).tasks['synk-daily-threads'];
    assert.equal(t.lastStatus, 'ok');
    assert.equal(t.consecutiveFailures, 0);
    assert.ok(t.lastSuccessAt);
  } finally { f.cleanup(); }
});

test('실행: 실패 · 전부 한도 알림 — exit 3은 바로, 실패는 연속 2회부터, 24시간 쿨다운', async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    f.writeSkill('synk-daily-threads');
    const sent = [];
    let now = Date.parse('2026-12-06T00:00:00Z');
    const o = (mode) => ({ workDir: f.ext, env: { FAKE_MODE: mode }, nowImpl: () => now, notifyImpl: async (text, opts) => { sent.push({ text, opts }); return { ok: true }; } });

    let r = await f.run('synk-daily-threads', o('limit'));
    assert.equal(r.status, 'all_limited');
    assert.equal(r.exitCode, 3);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].opts.silent, true);
    assert.match(sent[0].text, /모두 한도/);

    r = await f.run('session-retro', o('fail'));
    assert.equal(r.status, 'failed');
    assert.equal(sent.length, 1, '1회 실패는 알리지 않는다');
    now += 3600_000;
    r = await f.run('session-retro', o('fail'));
    assert.equal(sent.length, 2);
    assert.match(sent[1].text, /2번 연속/);
    now += 3600_000;
    await f.run('session-retro', o('fail'));
    assert.equal(sent.length, 2, '24시간 안에는 다시 알리지 않는다');
    now += 25 * 3600_000;
    await f.run('session-retro', o('fail'));
    assert.equal(sent.length, 3);
    await f.run('session-retro', { ...o('fail'), noNotify: true });
    assert.equal(sent.length, 3);
    now += 3600_000;
    await f.run('session-retro', o('ok'));
    const t = C.readState(f.stateDir).tasks['session-retro'];
    assert.equal(t.consecutiveFailures, 0);
    assert.ok(t.lastFailAlertAt, '성공해도 쿨다운은 지우지 않는다(GA14)');
    assert.equal(t.lastAlertAt, undefined);
    // 성공 직후 다시 연속 2회 실패해도 24시간 안이면 보내지 않는다
    await f.run('session-retro', o('fail'));
    await f.run('session-retro', o('fail'));
    assert.equal(sent.length, 3);
    // 전부 한도 쿨다운은 실패 쿨다운과 따로 센다
    const th = C.readState(f.stateDir).tasks['synk-daily-threads'];
    assert.ok(th.lastAllLimitedAlertAt);
    assert.equal(th.lastFailAlertAt, undefined);
  } finally { f.cleanup(); }
});

test('실행: 시간 한도를 넘기면 프로세스를 끄고 124', async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    const r = await f.run('session-retro', { workDir: f.ext, env: { FAKE_MODE: 'hang' }, timeoutMs: 300 });
    assert.equal(r.status, 'timeout');
    assert.equal(r.exitCode, 124);
  } finally { f.cleanup(); }
});

test('이어올리기: 워커 종료 뒤에만 POST_PUSH_MS까지 쓰고 남은 마감을 넘기지 않는다', () => {
  const { resumeTools, POST_PUSH_MS, PUSH_MS } = require('../tools/클로드예약/lib/이어올리기.js');
  assert.equal(POST_PUSH_MS, 95 * 60_000);
  assert.equal(PUSH_MS, 30 * 60_000);
  const wt = { dir: 'copy', branch: 'wsched/test' };
  const head = 'a'.repeat(40);
  const 한도들 = [];
  const run = (cmd, args, timeout) => {
    if (cmd === 'git') {
      const stdout = { 'symbolic-ref': wt.branch, 'rev-parse': args.at(-1) === 'HEAD' ? head : 'common', status: '', log: '1000', diff: '기록.md' };
      return { status: 0, stdout: stdout[args[2]] };
    }
    assert.equal(args[1], '이어올리기');
    한도들.push(timeout);
    return { status: 0, stdout: JSON.stringify({ 결과: '올림', 원격확인: true }) };
  };
  const { inspect, push } = resumeTools({ mainRepo: 'main', repoRoot: 'repo', nodeBin: process.execPath, run, now: () => 1_000_000 });
  const info = inspect(wt);
  const 충분 = 120 * 60_000;
  assert.ok(push(wt, info, 충분, { afterWorker: true }).ok);
  assert.ok(push(wt, info, 45_678.9, { afterWorker: true }).ok);
  assert.ok(push(wt, info, 충분, { afterWorker: false }).ok);
  assert.equal(push(wt, info, 999.9, { afterWorker: true }).reason, 'budget');
  assert.deepEqual(한도들, [POST_PUSH_MS, 45_678, PUSH_MS]);
});

// 진짜 git 저장소에서 회차를 네 번 돌고 바로올리기로 push까지 하는 시험이라 속도를 보지 않는다. 시험 하나의 기본 제한(120초)은 PC가 바쁘면 모자란다 —
// 12-19 CPU 99%에서 122초에 끊겨 다른 변경의 올리기가 멈췄다. 이 시험만 5분을 준다.
test('실행: 제작 한도 뒤 두 커밋을 같은 회차에 올리며 실패한 사본은 다음 지시문으로 넘긴다',{timeout:300_000},async () => {
  const f=fixture({withGit:true}), id='synk-daily-lab';
  try {
    f.writeSkill(id);
    fs.copyFileSync(path.join(__dirname,'../tools/git-storage-policy.json'),path.join(f.mainRepo,'tools/git-storage-policy.json'));
    git(f.mainRepo,'add','tools/git-storage-policy.json'); git(f.mainRepo,'commit','-m','policy'); git(f.mainRepo,'push','origin','master');
    fs.writeFileSync(path.join(f.codeRoot,'tools','오푸스워커.js'),FAKE_WORKER.replace("if (mode === 'pushed')", "if (mode === 'unpushed' && process.env.TEST_TIMEOUT) { fs.writeFileSync(path.join(wd,'c.txt'),'second'); g('commit','-am','second'); process.exit(124); }\nif (mode === 'pushed')"));
    let tries=0, fail=false;
    const spy=(cmd,args,o)=>{
      if (args[1]==='이어올리기') {
        tries++;
        assert.equal(o.timeout, (tries <= 2 ? 95 : 30) * 60_000, '제작 뒤에만 여유를 쓰고 회차 전 복구는 30분');
        assert.ok(o.cwd.startsWith(f.wtRoot));
        if (fail) return {status:4,stdout:'',stderr:''};
        return require('node:child_process').spawnSync(cmd,['-e',
          "require(process.argv[1]).올리기({저장소:process.cwd(),이어올리기:true,실행:true,공용안따라감:true,운영안따라감:true}).then(r=>console.log(JSON.stringify(r)))",
          path.join(__dirname,'../tools/바로올리기.js')],o);
      }
      return require('node:child_process').spawnSync(cmd,args,o);
    };
    const run=env=>f.run(id,{env,spawnSyncImpl:spy});
    let r=await run({FAKE_MODE:'unpushed',TEST_TIMEOUT:'1'});
    assert.equal(r.status,'timeout_pushed',JSON.stringify(r));
    assert.equal(r.exitCode,0);
    const state=C.readState(f.stateDir).tasks[id];
    assert.equal(state.lastPushAfterWorker.commits,2);assert.equal(state.consecutiveFailures,0);assert.equal(state.lastExitCode,0);
    assert.equal(git(f.mainRepo,'log','-1','--format=%s','origin/master'),'second');
    assert.equal(r.preservedWorktree,null);assert.equal(tries,1);
    fail=true;
    r=await run({FAKE_MODE:'unpushed'});
    assert.equal(r.status,'push_failed');assert.ok(fs.existsSync(r.preservedWorktree));
    const saved=r.preservedWorktree;
    await f.run(id,{dryRun:true,spawnSyncImpl:spy});assert.equal(tries,2);
    const args=f.out('resume-prompt.json');
    await run({FAKE_ARGS_OUT:args});
    assert.equal(tries,3);
    const {prompt}=JSON.parse(fs.readFileSync(args,'utf8'));
    assert.ok(prompt.includes(saved));assert.match(prompt,/conflict/);
    assert.match(prompt,/마감 45분 전/);assert.match(prompt,/작업실등록: true/);
  } finally {f.cleanup();}
});

test('실행: 전용 워크트리 — 깨끗하고 push됐을 때만 지우고, 미커밋 · 미푸시 · 끝 실패면 남긴다', async () => {
  const f = fixture({ withGit: true });
  try {
    for (const id of ['session-retro', 'synk-daily-lab']) f.writeSkill(id);
    const light = f.out('light.txt');
    const args = f.out('args.json');
    const branches = () => git(f.mainRepo, 'branch', '--list', 'wsched/*');

    // 깨끗함 → 지운다. light는 가볍게를 부르고 SYNK_LIGHT_OFF가 없다.
    let r = await f.run('session-retro', { env: { FAKE_LIGHT_OUT: light, FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    assert.equal(r.preservedWorktree, null);
    assert.deepEqual(fs.readdirSync(f.wtRoot), []);
    assert.equal(branches(), '');
    assert.match(fs.readFileSync(light, 'utf8'), /가볍게 --실행/);
    let got = JSON.parse(fs.readFileSync(args, 'utf8'));
    assert.equal(got.lightOff, null);
    assert.match(path.basename(got.cwd), /^wsched-session-retro-\d{8}-\d{4}-\d+$/);

    // full은 SYNK_LIGHT_OFF=1이고 가볍게를 부르지 않는다. push까지 했으면 지운다.
    fs.rmSync(light);
    r = await f.run('synk-daily-lab', { env: { FAKE_LIGHT_OUT: light, FAKE_ARGS_OUT: args, FAKE_MODE: 'pushed' } });
    assert.equal(r.status, 'ok');
    assert.equal(r.preservedWorktree, null);
    got = JSON.parse(fs.readFileSync(args, 'utf8'));
    assert.equal(got.lightOff, '1');
    assert.equal(fs.existsSync(light), false);

    // 미커밋
    r = await f.run('session-retro', { env: { FAKE_MODE: 'dirty' } });
    assert.ok(r.preservedWorktree && fs.existsSync(path.join(r.preservedWorktree, 'new.txt')));
    // 미푸시
    r = await f.run('session-retro', { env: { FAKE_MODE: 'unpushed' } });
    assert.ok(r.preservedWorktree && fs.existsSync(r.preservedWorktree));
    // 예약사본 끝 실패
    r = await f.run('session-retro', { env: { FAKE_END_CODE: '1' } });
    assert.ok(r.preservedWorktree && fs.existsSync(r.preservedWorktree));
    assert.equal(C.readState(f.stateDir).tasks['session-retro'].preservedWorktree, r.preservedWorktree);
  } finally { f.cleanup(); }
});

test('실행: 데운 사본(reuseWorktree) — 깨끗이 끝나면 남겨 다음 회차가 바뀐 파일만 맞춰 다시 쓰고, 어긋난 사본은 건드리지 않고 새로 푼다', async () => {
  const f = fixture({ withGit: true });
  const id = 'synk-daily-lab-versions';
  try {
    f.writeSkill(id);
    const args = f.out('args.json');
    const warmDir = path.join(f.wtRoot, `wsched-${id}-warm`);
    const cwdOf = () => JSON.parse(fs.readFileSync(args, 'utf8')).cwd;

    // 1) 데운 사본이 없으면 그 이름으로 만들고, push까지 깨끗하면 지우지 않고 남긴다
    let r = await f.run(id, { env: { FAKE_ARGS_OUT: args, FAKE_MODE: 'pushed' } });
    assert.equal(r.status, 'ok');
    assert.equal(r.preservedWorktree, null);
    assert.equal(path.resolve(cwdOf()).toLowerCase(), path.resolve(warmDir).toLowerCase());
    assert.ok(fs.existsSync(warmDir), '데운 사본을 남긴다');
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /데운 사본으로 남긴다/);

    // 2) origin이 앞서 나가면 다음 회차가 같은 자리를 origin/master로 맞춰 쓴다(새로 풀지 않는다)
    git(f.mainRepo, 'pull', '-q', '--rebase', 'origin', 'master');
    fs.writeFileSync(path.join(f.mainRepo, 'next.txt'), 'n');
    git(f.mainRepo, 'add', 'next.txt');
    git(f.mainRepo, 'commit', '-q', '-m', 'next');
    git(f.mainRepo, 'push', '-q', 'origin', 'master');
    fs.rmSync(args);
    r = await f.run(id, { env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    assert.equal(path.resolve(cwdOf()).toLowerCase(), path.resolve(warmDir).toLowerCase());
    assert.ok(fs.existsSync(path.join(warmDir, 'next.txt')), 'origin의 새 파일이 들어온다');
    assert.equal(git(warmDir, 'rev-parse', 'HEAD'), git(f.mainRepo, 'rev-parse', 'origin/master'));
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /데운 사본을 origin\/master로 맞춰 다시 쓴다/);
    assert.deepEqual(fs.readdirSync(f.wtRoot), [path.basename(warmDir)], '시각 이름 사본을 따로 풀지 않는다');

    // 3) 미커밋을 남긴 회차는 데운 사본을 남김(보존)으로 적고, 다음 회차는 그 사본을 건드리지 않고 시각 이름으로 새로 푼다
    r = await f.run(id, { env: { FAKE_MODE: 'dirty' } });
    assert.equal(path.resolve(r.preservedWorktree).toLowerCase(), path.resolve(warmDir).toLowerCase());
    fs.rmSync(args);
    r = await f.run(id, { env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    assert.match(path.basename(cwdOf()), new RegExp(`^wsched-${id}-\\d{8}-\\d{4}-\\d+$`));
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /데운 사본을 쓰지 않고 새로 푼다\(dirty\)/);
    assert.ok(fs.existsSync(path.join(warmDir, 'new.txt')), '어긋난 데운 사본의 파일은 그대로');
    assert.equal(fs.existsSync(cwdOf()), false, '시각 이름 사본은 깨끗하면 지운다');
  } finally { f.cleanup(); }
});

test('목록: reuseWorktree는 full에서만 켠다', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '클로드예약', '목록.json'), 'utf8'));
  assert.equal(cat.tasks.find((t) => t.id === 'synk-daily-lab-versions').reuseWorktree, true);
  const light = cat.tasks.find((t) => t.mode === 'local-rotate' && t.worktree === 'light');
  const bad = { ...cat, tasks: cat.tasks.map((t) => (t === light ? { ...t, reuseWorktree: true } : t)) };
  const file = path.join(os.tmpdir(), `synk-목록-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify(bad));
  try { assert.throws(() => C.loadCatalog(file), /reuseWorktree는 full에서만/); } finally { fs.rmSync(file, { force: true }); }
});

test('실행: 이관 뒤에는 앱 스텁 대신 상태 폴더의 정본을 읽는다', async () => {
  const f = fixture();
  try {
    f.writeApp('synk-daily-threads');
    이관.run(['--실행'], { stateDir: f.stateDir, appTasksDir: f.appTasksDir, skipSchedulerCheck: true });
    const args = f.out('args.json');
    const r = await f.run('synk-daily-threads', { workDir: f.ext, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    assert.match(JSON.parse(fs.readFileSync(args, 'utf8')).prompt, /synk-daily-threads 본문/);
  } finally { f.cleanup(); }
});

test('실행: 워커 한도는 절대 마감(timeoutMin + 60분) 안에서 기다린 시간과 정리 몫을 빼고, 1분 미만이면 0(GB13 · CB1)', () => {
  const { workerBudgetMs, slotWaitBudgetMs, hardDeadlineOf, OUTER_EXTRA_MIN } = require('../tools/클로드예약/실행.js');
  const t = { timeoutMin: 90 };
  assert.equal(OUTER_EXTRA_MIN, 60);
  const dl = hardDeadlineOf(t, 0);
  assert.equal(dl, 150 * 60_000);
  assert.equal(workerBudgetMs(t, dl, 0), 90 * 60_000);
  assert.equal(workerBudgetMs(t, dl, 45 * 60_000), 61 * 60_000, '올리기 30분과 정리 14분을 남긴다');
  assert.equal(workerBudgetMs(t, dl, 50 * 60_000), (150 - 50 - 14 - 30) * 60_000);
  assert.equal(workerBudgetMs(t, dl, 105 * 60_000), 60_000, '정확히 1분 남으면 1분');
  assert.equal(workerBudgetMs(t, dl, 105 * 60_000 + 1), 0, '1분 미만이면 0 — 바닥값 60초로 마감을 넘기지 않는다');
  assert.equal(workerBudgetMs(t, dl, 200 * 60_000), 0);
  assert.equal(hardDeadlineOf(t, 1000, 20 * 60_000), 1000 + 20 * 60_000, 'outerLimitMs를 주면 그것');
  // 슬롯 기다림은 45분과 「마감 - 정리 몫 - 1분」 중 작은 쪽
  assert.equal(slotWaitBudgetMs(45 * 60_000, dl, 0), 45 * 60_000);
  assert.equal(slotWaitBudgetMs(45 * 60_000, 50 * 60_000, 0), 5 * 60_000);
  assert.equal(slotWaitBudgetMs(45 * 60_000, 10 * 60_000, 0), 0);
});

// ───────────────────────── r2 보완(GA1~GA15 · CA1~CA7) ─────────────────────────

const LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

test('공통: assertSafeChildPath는 링크 · 정션 · 밖으로 나가는 칸을 거절한다(GA5)', () => {
  const f = fixture();
  try {
    const root = path.join(f.dir, 'root');
    const outside = path.join(f.dir, 'outside');
    fs.mkdirSync(path.join(root, 'ok'), { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, 'SKILL.md'), 'x');
    assert.equal(C.assertSafeChildPath(root, ['ok', 'SKILL.md']), path.join(root, 'ok', 'SKILL.md'));
    assert.equal(C.assertSafeChildPath(root, ['new', 'SKILL.md']), path.join(root, 'new', 'SKILL.md'), '아직 없는 칸은 통과');
    assert.equal(C.assertSafeChildPath(path.join(f.dir, 'none'), ['a']), path.join(f.dir, 'none', 'a'));
    fs.symlinkSync(outside, path.join(root, 'evil'), LINK_TYPE);
    assert.throws(() => C.assertSafeChildPath(root, ['evil', 'SKILL.md']), (e) => e.code === 'UNSAFE_PATH');
    assert.throws(() => C.assertSafeChildPath(root, ['..', 'x']), (e) => e.code === 'UNSAFE_PATH');
    assert.throws(() => C.assertSafeChildPath(root, ['a/b']), (e) => e.code === 'UNSAFE_PATH');
    if (process.platform !== 'win32') {
      fs.symlinkSync(path.join(outside, 'SKILL.md'), path.join(root, 'ok', 'link.md'));
      assert.throws(() => C.assertSafeChildPath(root, ['ok', 'link.md']), (e) => e.code === 'UNSAFE_PATH');
    }
  } finally { f.cleanup(); }
});

test('이관: 앱 예약 <id> 폴더가 정션 · 링크면 미리보기 · 실행 · 되돌리기 모두 거절하고 밖을 건드리지 않는다(GA5)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    const outside = path.join(f.dir, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'SKILL.md'), 'outside');
    fs.rmSync(path.join(f.appTasksDir, 'session-retro'), { recursive: true });
    fs.symlinkSync(outside, path.join(f.appTasksDir, 'session-retro'), LINK_TYPE);
    assert.throws(() => 이관.run([], f.opts), /안전하지 않은 경로/);
    assert.throws(() => 이관.run(['--실행'], f.opts), /안전하지 않은 경로/);
    assert.throws(() => 이관.run(['--되돌리기', r.backupDir], f.opts), /안전하지 않은 경로/);
    assert.equal(fs.readFileSync(path.join(outside, 'SKILL.md'), 'utf8'), 'outside');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'disabled-session-retro.flag')), false, '거절하면 정지 파일도 남기지 않는다');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')), false, '원복 정지 파일도 남기지 않는다(CA1)');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag')), false);
    assert.equal(이관.run(['--상태'], f.opts).tasks.find((t) => t.id === 'session-retro').app, 'unsafe_path');
  } finally { f.cleanup(); }
});

test('공통: state.json이 깨졌으면 updateState가 빈 상태로 덮지 않고 던진다(GA7)', async () => {
  const f = fixture();
  try {
    fs.mkdirSync(f.stateDir, { recursive: true });
    const file = path.join(f.stateDir, 'state.json');
    fs.writeFileSync(file, '{"tasks": {"a": {"lastStatus": "ok"}');
    assert.throws(() => C.updateState(f.stateDir, (s) => { s.tasks.b = {}; }), (e) => e.code === 'STATE_UNREADABLE');
    assert.equal(fs.readFileSync(file, 'utf8'), '{"tasks": {"a": {"lastStatus": "ok"}', '그대로 남는다');
    assert.deepEqual(C.readState(f.stateDir).tasks, {}, '느슨한 읽기는 빈 상태');
    f.writeSkill('session-retro');
    await assert.rejects(() => f.run('session-retro', { workDir: f.ext }), (e) => e.code === 'STATE_UNREADABLE');
    assert.equal(fs.readFileSync(file, 'utf8'), '{"tasks": {"a": {"lastStatus": "ok"}');
    fs.rmSync(file);
    C.updateState(f.stateDir, (s) => { s.tasks.c = { x: 1 }; });
    assert.deepEqual(C.readState(f.stateDir).tasks, { c: { x: 1 } }, '파일이 없을 때만 새로 시작한다');
  } finally { f.cleanup(); }
});

test('공통: 원자적 쓰기는 파일 0o600 · 새 폴더 0o700(GA9)', { skip: process.platform === 'win32' && 'Windows는 POSIX 권한이 없다' }, () => {
  const f = fixture();
  try {
    const p = path.join(f.dir, 'secret', 'deep', 'a.txt');
    C.writeFileAtomic(p, 'x');
    assert.equal(fs.statSync(p).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(p)).mode & 0o777, 0o700);
    const m = migrationFixture();
    try {
      const r = 이관.run(['--실행'], m.opts);
      assert.equal(fs.statSync(path.join(r.backupDir, 'session-retro', 'SKILL.md')).mode & 0o777, 0o600);
      assert.equal(fs.statSync(path.join(r.backupDir, 'manifest.json')).mode & 0o777, 0o600);
      assert.equal(fs.statSync(path.join(m.stateDir, 'skills', 'session-retro', 'SKILL.md')).mode & 0o777, 0o600);
    } finally { m.cleanup(); }
  } finally { f.cleanup(); }
});

test('이관: 되돌리기는 그 id가 돌고 있으면 거절하고 정지 파일까지 되돌린다(GA1)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    const stub = fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'));
    // 사람이 먼저 끈 session-retro의 정지 파일 내용은 되돌린 뒤에도 같아야 한다
    fs.writeFileSync(path.join(f.stateDir, 'disabled-session-retro.flag'), 'disabled by hand\n');
    const running = OS잠금(path.join(f.stateDir, 'locks', 'task-synk-daily-threads.lock.sqlite'));
    try {
      assert.throws(() => 이관.run(['--되돌리기', r.backupDir], f.opts), /돌고 있어 되돌리지 않는다/);
    } finally { running.풀기(); }
    assert.ok(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md')).equals(stub), '앱 파일은 그대로');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag')), false, '정지 파일을 남기지 않는다');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')), false, '돌고 있는 작업이 하나라도 있으면 아무것도 쓰지 않는다');
    assert.ok(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8')), '다른 대상 앱 파일도 그대로');
    assert.equal(fs.readFileSync(path.join(f.stateDir, 'disabled-session-retro.flag'), 'utf8'), 'disabled by hand\n');
    // 잠금이 풀리면 된다. 되살린 뒤에는 작업 잠금이 풀려 있다
    const ok = 이관.run(['--되돌리기', r.backupDir], f.opts);
    assert.deepEqual(ok.disabled.sort(), ['session-retro', 'synk-daily-threads']);
    const after = OS잠금(path.join(f.stateDir, 'locks', 'task-synk-daily-threads.lock.sqlite'));
    assert.equal(after.busy, undefined);
    after.풀기();
  } finally { f.cleanup(); }
});

test('이관: 되돌리기 --대상은 고른 id만, 백업에 없는 id는 거절(CA4)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    assert.throws(() => 이관.run(['--되돌리기', r.backupDir, '--대상', 'synk-daily-lab'], f.opts), /백업에 없는/);
    assert.throws(() => 이관.parseArgs(['--대상', 'a']), /--되돌리기와 함께/);
    const one = 이관.run(['--되돌리기', r.backupDir, '--대상', 'synk-daily-threads'], f.opts);
    assert.deepEqual(one.restored, ['synk-daily-threads']);
    assert.deepEqual(one.disabled, ['synk-daily-threads']);
    assert.ok(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8')));
    const srv = 이관.run(['--되돌리기', r.backupDir, '--대상', 'synk-daily-mail-sweep'], f.opts);
    assert.deepEqual(srv.restored, ['synk-daily-mail-sweep']);
    assert.deepEqual(srv.disabled, []);
  } finally { f.cleanup(); }
});

test('이관: 되돌린 뒤 다시 이관하면 restored 정지 파일만 지우고 사람이 끈 것은 경고만(GA2 · CA1)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    이관.run(['--되돌리기', r.backupDir], f.opts);
    fs.writeFileSync(path.join(f.stateDir, 'disabled-session-retro.flag'), 'disabled 2026-12-06T12:00:00Z\n');
    const again = 이관.run(['--실행'], { ...f.opts, now: new Date('2026-12-06T13:00:00Z') });
    assert.deepEqual(again.reenabled.sort(), ['session-retro', 'synk-daily-threads'], 'restored 정지 파일은 둘 다 지운다');
    assert.deepEqual(again.stillDisabled, ['session-retro'], '사람이 끈 것은 그대로');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag')), false);
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')), false);
    assert.equal(fs.readFileSync(path.join(f.stateDir, 'disabled-session-retro.flag'), 'utf8'), 'disabled 2026-12-06T12:00:00Z\n');
    assert.ok(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'), 'utf8')));
  } finally { f.cleanup(); }
});

test('실행: 이관 전에는 앱 원본을 읽지 않고 NOT_MIGRATED(종료 2)로 거절한다(GA2 · CA1)', async () => {
  const f = fixture();
  try {
    f.writeApp('session-retro');
    const args = f.out('args.json');
    const r = await f.run('session-retro', { workDir: f.ext, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'not_migrated');
    assert.equal(r.error, 'NOT_MIGRATED');
    assert.equal(r.exitCode, 2);
    assert.equal(fs.existsSync(args), false, '워커를 부르지 않는다');
    // --지시문이어도 앱 원본이 살아 있으면 이중 실행이라 거절한다(GA2 · GB4 · CA6)
    const own = f.out('own.md');
    fs.writeFileSync(own, SKILL('session-retro'));
    const r1 = await f.run('session-retro', { workDir: f.ext, promptPath: own, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r1.status, 'app_not_stopped');
    assert.equal(fs.existsSync(args), false, '워커를 부르지 않는다');
    // 앱이 정지 스텁이거나 없을 때만 --지시문으로 돈다
    f.writeApp('session-retro', C.makeStoppedStub({ id: 'session-retro', targetDesc: 'x', migratedAt: 'now' }));
    const r2 = await f.run('session-retro', { workDir: f.ext, promptPath: own, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r2.status, 'ok');
    fs.rmSync(path.join(f.appTasksDir, 'session-retro'), { recursive: true });
    fs.rmSync(args);
    const r3 = await f.run('session-retro', { workDir: f.ext, promptPath: own, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r3.status, 'ok');
    assert.ok(fs.existsSync(args));
  } finally { f.cleanup(); }
});

test('실행: 슬롯 기다림 · 워크트리 준비 사이 생긴 정지 파일이면 워커를 띄우지 않고 워크트리를 정리한다(GA1)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const args = f.out('args.json');
    const r = await f.run('session-retro', { env: { FAKE_ARGS_OUT: args, FAKE_FLAG_ON_TAKE: path.join(f.stateDir, 'disabled-session-retro.flag') } });
    assert.equal(r.status, 'disabled');
    assert.equal(r.exitCode, 0);
    assert.equal(r.flag, 'disabled-session-retro.flag');
    assert.equal(fs.existsSync(args), false, '워커를 부르지 않는다');
    assert.equal(r.preservedWorktree, null);
    assert.deepEqual(fs.readdirSync(f.wtRoot), []);
  } finally { f.cleanup(); }
});

test('실행: 슬롯을 기다리는 사이 정지 파일이 생기면 워크트리 · 예약사본 들기 전에 disabled로 끝낸다(GB5)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('synk-daily-threads');
    const args = f.out('args.json');
    const slot = OS잠금(path.join(f.stateDir, 'locks', 'group-browser-publish-slot-0.lock.sqlite'));
    setTimeout(() => { fs.writeFileSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag'), 'x'); slot.풀기(); }, 100);
    const r = await f.run('synk-daily-threads', { slotWaitMs: 3000, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'disabled');
    assert.equal(fs.existsSync(args), false);
    assert.equal(fs.existsSync(f.wtRoot) ? fs.readdirSync(f.wtRoot).length : 0, 0, '워크트리를 만들지 않는다');
  } finally { f.cleanup(); }
});

// 진짜 git 위에서 지우기 직전에 끼어드는 일을 흉내 낸다 — 두 번째 docs/마케팅 status 앞이나 worktree remove 앞에서 hook을 부른다.
function hookedSpawnSync(hook) {
  const real = require('node:child_process').spawnSync;
  let mk = 0;
  return (cmd, a, o) => {
    if (cmd === 'git' && a.includes('--') && a.includes('docs/마케팅/')) { mk += 1; if (mk === 2) hook('marketing', a); }
    if (cmd === 'git' && a[2] === 'worktree' && a[3] === 'remove') hook('remove', a);
    return real(cmd, a, o);
  };
}

test('실행: 예약사본 끝 뒤 docs/마케팅 무시 파일이 새로 생기면 워크트리를 지우지 않는다(GB1 · GA3)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const spawnSyncImpl = hookedSpawnSync((k, a) => {
      if (k !== 'marketing') return;
      fs.mkdirSync(path.join(a[1], 'docs', '마케팅'), { recursive: true });
      fs.writeFileSync(path.join(a[1], 'docs', '마케팅', 'late.mp4'), 'v');
    });
    const r = await f.run('session-retro', { spawnSyncImpl });
    assert.ok(r.preservedWorktree, '늦게 생긴 마케팅 결과물이 있으면 남긴다');
    assert.ok(fs.existsSync(path.join(r.preservedWorktree, 'docs', '마케팅', 'late.mp4')));
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /"recheckMarketingSame":false/);
  } finally { f.cleanup(); }
});

test('실행: 검증 뒤 가지에 새 커밋이 쌓이면 update-ref -d가 거절해 가지를 남긴다(GB2)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    let branch = null;
    const spawnSyncImpl = hookedSpawnSync((k, a) => {
      if (k !== 'remove') return;
      branch = git(a[4], 'rev-parse', '--abbrev-ref', 'HEAD');
      git(a[4], 'commit', '-q', '--allow-empty', '-m', 'late');
    });
    const r = await f.run('session-retro', { spawnSyncImpl });
    assert.ok(branch);
    assert.equal(r.preservedWorktree, null, '워크트리는 깨끗해 지운다');
    assert.match(git(f.mainRepo, 'show-ref', `refs/heads/${branch}`), /refs\/heads\//, '늦은 커밋이 있는 가지는 남는다');
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /지우지 않고 남긴다/);
  } finally { f.cleanup(); }
});

test('실행: 슬롯 부족 연속 횟수와 마지막 실패 코드를 따로 적는다(GA10 · CA5)', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-threads');
    await f.run('synk-daily-threads', { workDir: f.ext, env: { FAKE_MODE: 'fail' } });
    const slot = OS잠금(path.join(f.stateDir, 'locks', 'group-browser-publish-slot-0.lock.sqlite'));
    try {
      await f.run('synk-daily-threads', { workDir: f.ext, slotWaitMs: 50 });
      await f.run('synk-daily-threads', { workDir: f.ext, slotWaitMs: 50 });
    } finally { slot.풀기(); }
    let t = C.readState(f.stateDir).tasks['synk-daily-threads'];
    assert.equal(t.consecutiveSlotSkips, 2);
    assert.equal(t.lastExitCode, 0);
    assert.equal(t.lastFailExitCode, 1);
    assert.match(아침점검.클로드예약건강점검({ 상태파일: path.join(f.stateDir, 'state.json') }).join('\n'), /슬롯 부족으로 연속 2회 건너뜀/);
    await f.run('synk-daily-threads', { workDir: f.ext });
    t = C.readState(f.stateDir).tasks['synk-daily-threads'];
    assert.equal(t.consecutiveSlotSkips, 0);
  } finally { f.cleanup(); }
});

test('실행: 알림 발송이 실패하거나 { ok: false }면 쿨다운을 쓰지 않아 다음 회차가 다시 보낸다(GA14)', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-threads');
    const sent = [];
    let reply = { ok: false, error: 'telegram down' };
    const o = { workDir: f.ext, env: { FAKE_MODE: 'limit' }, notifyImpl: async (text) => { sent.push(text); if (reply instanceof Error) throw reply; return reply; } };
    let r = await f.run('synk-daily-threads', o);
    assert.equal(r.notified, false);
    assert.equal(C.readState(f.stateDir).tasks['synk-daily-threads'].lastAllLimitedAlertAt, undefined);
    reply = new Error('network');
    r = await f.run('synk-daily-threads', o);
    assert.equal(r.notified, false);
    assert.equal(C.readState(f.stateDir).tasks['synk-daily-threads'].lastAllLimitedAlertAt, undefined);
    reply = { ok: true };
    r = await f.run('synk-daily-threads', o);
    assert.equal(r.notified, true);
    assert.ok(C.readState(f.stateDir).tasks['synk-daily-threads'].lastAllLimitedAlertAt);
    await f.run('synk-daily-threads', o);
    assert.equal(sent.length, 3, '성공한 뒤로는 24시간 쉰다');
  } finally { f.cleanup(); }
});

test('실행: 보존 워크트리를 누적하고 다음 정상 회차가 옛 보존 경로를 잊지 않는다(GA10)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const a = await f.run('session-retro', { env: { FAKE_MODE: 'dirty' } });
    assert.ok(a.preservedWorktree);
    const ok = await f.run('session-retro');
    assert.equal(ok.preservedWorktree, null);
    let t = C.readState(f.stateDir).tasks['session-retro'];
    assert.equal(t.preservedWorktree, a.preservedWorktree);
    assert.deepEqual(t.preservedWorktrees, [a.preservedWorktree]);
    const b = await f.run('session-retro', { env: { FAKE_MODE: 'unpushed' } });
    t = C.readState(f.stateDir).tasks['session-retro'];
    assert.deepEqual(t.preservedWorktrees, [a.preservedWorktree, b.preservedWorktree]);
    assert.equal(t.preservedWorktree, b.preservedWorktree);
    const notices = 아침점검.클로드예약건강점검({ 상태파일: path.join(f.stateDir, 'state.json') });
    assert.deepEqual(notices.filter(s => s.includes('남은 작업')).sort(), [
      '클로드 예약 session-retro에 남은 작업이 있습니다. 미완성 파일 0개, 미반영 커밋 1개',
      '클로드 예약 session-retro에 남은 작업이 있습니다. 미완성 파일 1개, 미반영 커밋 0개',
    ]);
    assert.doesNotMatch(notices.join('\n'), /미정리 워크트리/, '상세 알림을 보낸 사본을 다시 세지 않는다');
    // 상세 내역이 없는 이전 상태 파일에서도 보존 경로는 중복 없이 집계한다.
    const legacy = path.join(f.stateDir, 'legacy.json');
    fs.writeFileSync(legacy, JSON.stringify({ tasks: { 'session-retro': {
      preservedWorktrees: t.preservedWorktrees, preservedWorktree: t.preservedWorktree,
    } } }));
    assert.match(아침점검.클로드예약건강점검({ 상태파일: legacy }).join('\n'), /미정리 워크트리 2건/);
    // 사람이 하나를 치우면 목록에서 빠진다
    git(f.mainRepo, 'worktree', 'remove', '--force', b.preservedWorktree);
    await f.run('session-retro');
    t = C.readState(f.stateDir).tasks['session-retro'];
    assert.deepEqual(t.preservedWorktrees, [a.preservedWorktree]);
    assert.equal(t.preservedWorktree, a.preservedWorktree);
  } finally { f.cleanup(); }
});

test('실행: 무시된 영상(.mp4)이 남으면 보존하고 .tmp 안 것은 막지 않는다(GA3 · CA6)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const endOut = f.out('end.txt');
    let r = await f.run('session-retro', { env: { FAKE_MODE: 'ignoredvideo', FAKE_END_OUT: endOut } });
    assert.ok(r.preservedWorktree, '무시된 영상이 있으면 남긴다');
    assert.ok(fs.existsSync(path.join(r.preservedWorktree, 'out', 'a.mp4')));
    assert.match(fs.readFileSync(endOut, 'utf8'), /끝 --실행 --json/);
    const log = fs.readFileSync(r.logFile, 'utf8');
    assert.match(log, /"noUncheckedIgnored":false/);
    assert.match(log, /out\/a\.mp4/);
    r = await f.run('session-retro', { env: { FAKE_MODE: 'tmpvideo' } });
    assert.equal(r.preservedWorktree, null, '.tmp 안 결과물은 버려도 된다');
  } finally { f.cleanup(); }
});

test('실행: 예약사본 끝 JSON이 「지워도 됨」 · 남은것 0건일 때만 지운다(GA3)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    let r = await f.run('session-retro', { env: { FAKE_END_JSON: JSON.stringify({ 결과: '남은 것 있음', 남은것: ['docs/마케팅 밖 git 밖 결과물 x.png'] }) } });
    assert.ok(r.preservedWorktree);
    r = await f.run('session-retro', { env: { FAKE_END_JSON: JSON.stringify({ 결과: '지워도 됨', 남은것: ['x'] }) } });
    assert.ok(r.preservedWorktree);
    r = await f.run('session-retro', { env: { FAKE_END_JSON: JSON.stringify({ 결과: '지워도 됨', 남은것: [] }) } });
    assert.equal(r.preservedWorktree, null);
  } finally { f.cleanup(); }
});

test('실행: 가지에만 남은 미푸시 커밋 · fetch 실패면 지우지 않는다(GA4)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    let r = await f.run('session-retro', { env: { FAKE_MODE: 'detach' } });
    assert.ok(r.preservedWorktree, 'HEAD는 origin과 같아도 가지에 미푸시 커밋이 있으면 남긴다');
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /"pushed":false/);
    r = await f.run('session-retro', { env: { FAKE_MODE: 'badorigin' } });
    assert.ok(r.preservedWorktree, 'fetch 실패면 남긴다');
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /"fetched":false/);
  } finally { f.cleanup(); }
});

test('예약사본 끝 --실행 --json: 실제 도구를 깨끗한 회차 워크트리에서 두 번 불러도 둘 다 「지워도 됨」(멱등, GA3)', () => {
  const f = fixture({ withGit: true });
  try {
    const wt = path.join(f.wtRoot, 'wsched-session-retro-20261206-0700-1');
    git(f.mainRepo, 'worktree', 'add', '-q', '-b', 'wsched/x', wt, 'origin/master');
    const call = () => {
      const r = require('node:child_process').spawnSync(process.execPath, [REAL_예약사본, '끝', '--실행', '--json', '--저장소', wt], { encoding: 'utf8', env: { ...process.env, ...GIT_ENV } });
      return { status: r.status, json: JSON.parse(r.stdout) };
    };
    const a = call();
    const b = call();
    for (const x of [a, b]) {
      assert.equal(x.status, 0);
      assert.equal(x.json.결과, '지워도 됨');
      assert.deepEqual(x.json.남은것, []);
    }
    // 실행기의 판정도 같은 JSON을 받아들인다
    const { parseEndJson } = require('../tools/클로드예약/실행.js');
    assert.equal(parseEndJson(JSON.stringify(b.json)).결과, '지워도 됨');
    assert.equal(parseEndJson('잡음\n{"결과":"지워도 됨","남은것":[]}\n').결과, '지워도 됨');
    assert.equal(parseEndJson(''), null);
  } finally { f.cleanup(); }
});

test('실행: 시간 초과면 그룹 SIGKILL을 취소하지 않아 SIGTERM을 무시하는 손자도 끈다(GA12)', { skip: process.platform === 'win32' && 'Windows는 taskkill /T /F로 바로 끈다' }, async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    const pidFile = f.out('kid.pid');
    const r = await f.run('session-retro', { workDir: f.ext, env: { FAKE_MODE: 'hangkids', FAKE_KID_PID: pidFile }, timeoutMs: 800 });
    assert.equal(r.status, 'timeout');
    const kid = Number(fs.readFileSync(pidFile, 'utf8'));
    const alive = () => { try { process.kill(kid, 0); return true; } catch { return false; } };
    const until = Date.now() + 9000;
    while (alive() && Date.now() < until) await new Promise((res) => setTimeout(res, 200));
    const still = alive();
    if (still) { try { process.kill(kid, 'SIGKILL'); } catch { /* 이미 끝 */ } }
    assert.equal(still, false, '손자 프로세스가 5초 뒤 SIGKILL로 꺼진다');
  } finally { f.cleanup(); }
});

// ───────────────────────── r3 보완(2차 교차 검수: GA1~GA7 · GB1~GB17 · CA1~CA9 · CB1~CB8) ─────────────────────────

test('목록: 7일 × 1440분 슬롯 시뮬레이션 — 모든 작업이 timeoutMin 내내 슬롯을 쥐어도 기다림이 45분 안에 풀린다(GA1 · CA8 · CA9)', () => {
  const cat = C.loadCatalog();
  const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const SLOT_WAIT_MIN = 45;
  const jobs = [];
  // 7일 + 다음 주 월요일(자정 넘어 이어지는 회차와 한 주 끝 → 다음 주 첫 회차 겹침까지 본다)
  for (let d = 0; d < 8; d += 1) {
    const day = WEEK[d % 7];
    for (const t of cat.tasks.filter((x) => x.mode === 'local-rotate')) {
      if (t.schedule.type === 'weekly' && !t.schedule.days.includes(day)) continue;
      for (const tm of t.schedule.times) {
        const [h, m] = tm.split(':').map(Number);
        jobs.push({ id: t.id, group: t.concurrencyGroup, start: d * 1440 + h * 60 + m, dur: t.timeoutMin });
      }
    }
  }
  jobs.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  const worst = {};
  const lastEnd = {};
  for (const g of Object.keys(cat.concurrencyGroups)) {
    const freeAt = Array(cat.concurrencyGroups[g]).fill(-Infinity);
    for (const j of jobs.filter((x) => x.group === g)) {
      // 같은 작업이 아직 돌고 있으면 작업 스케줄러가 IgnoreNew로 버린다 — 그런 일이 없어야 한다
      assert.ok(!(lastEnd[j.id] > j.start), `${j.id}: 앞 회차가 끝나기 전(${lastEnd[j.id]})에 다음 회차(${j.start})가 온다`);
      let k = 0;
      for (let i = 1; i < freeAt.length; i += 1) if (freeAt[i] < freeAt[k]) k = i;
      const wait = Math.max(0, freeAt[k] - j.start);
      assert.ok(wait < SLOT_WAIT_MIN, `${g}: ${j.id} ${Math.floor((j.start % 1440) / 60)}:${String(j.start % 60).padStart(2, '0')} 회차가 슬롯을 ${wait}분 기다린다`);
      worst[g] = Math.max(worst[g] || 0, wait);
      freeAt[k] = j.start + wait + j.dur;
      lastEnd[j.id] = j.start + wait + j.dur;
    }
  }
  assert.deepEqual(Object.keys(worst).sort(), Object.keys(cat.concurrencyGroups).sort(), '모든 그룹을 봤다');
  // 8번 최종 점검(90분)이 3시간마다 오므로 1슬롯으로 기다림 0
  assert.equal(worst['final-check'], 0);
});

test('목록: synk-monday-trend-scan-2는 옛 이름만 남았고 정본은 매일 19:30이다', () => {
  const t = C.loadCatalog().tasks.find((x) => x.id === 'synk-monday-trend-scan-2');
  assert.equal(t.mode, 'local-rotate');
  assert.deepEqual(t.schedule, { type: 'daily', times: ['19:30'] });
  assert.equal(t.taskName, 'SYNK 클로드예약 synk-monday-trend-scan-2');
});

test('공통: BOM(\\uFEFF)이 붙은 목록.json · SKILL.md · state.json도 읽는다(CA3)', () => {
  const f = fixture();
  try {
    const src = fs.readFileSync(C.CATALOG_PATH, 'utf8');
    assert.ok(!src.startsWith('\uFEFF'));
    const bomCat = path.join(f.dir, 'bom-목록.json');
    fs.writeFileSync(bomCat, `\uFEFF${src}`);
    assert.equal(C.loadCatalog(bomCat).tasks.length, 24);
    const bomSkill = `\uFEFF${SKILL('session-retro')}`;
    const sp = C.splitFrontmatter(bomSkill);
    assert.match(sp.frontmatter, /^---\nname: session-retro/);
    assert.ok(!sp.body.includes('name: session-retro'));
    f.writeSkill('session-retro', bomSkill);
    const v = C.validateCanonicalSkill(path.join(f.stateDir, 'skills', 'session-retro', 'SKILL.md'));
    assert.equal(v.ok, true);
    assert.ok(!v.raw.startsWith('\uFEFF'));
    assert.match(v.text, /^\n?# session-retro 본문/);
    fs.writeFileSync(path.join(f.stateDir, 'state.json'), `\uFEFF${JSON.stringify({ tasks: { a: { x: 1 } } })}`);
    assert.deepEqual(C.readState(f.stateDir, { strict: true }).tasks, { a: { x: 1 } });
    // 소스에 BOM 리터럴 문자를 두지 않는다
    assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'tools', '클로드예약', 'lib', '공통.js'), 'utf8').includes('\uFEFF'));
  } finally { f.cleanup(); }
});

test('공통: updateState mutator가 상태 객체가 아닌 값(대입식 · 약속 · 배열 tasks)을 돌려주면 STATE_MUTATOR_INVALID이고 state.json은 그대로(CA2)', async () => {
  const f = fixture();
  try {
    C.updateState(f.stateDir, (s) => { s.tasks.a = { x: 1 }; });
    const file = path.join(f.stateDir, 'state.json');
    const before = fs.readFileSync(file);
    const bad = [
      (s) => (s.tasks.b = { y: 2 }),
      async (s) => { s.tasks.c = 1; return s; },
      () => ({ tasks: [] }),
      () => 0,
      () => null,
      () => 'x',
      () => ({ then() {}, tasks: {} }),
    ];
    for (const m of bad) {
      assert.throws(() => C.updateState(f.stateDir, m), (e) => e.code === 'STATE_MUTATOR_INVALID');
      assert.ok(fs.readFileSync(file).equals(before), '기존 state.json 바이트 불변');
    }
    // 새 상태 객체를 돌려주면 그것을 쓴다
    const next = C.updateState(f.stateDir, (s) => ({ ...s, tasks: { z: { ok: true } } }));
    assert.deepEqual(next.tasks, { z: { ok: true } });
    assert.deepEqual(C.readState(f.stateDir).tasks, { z: { ok: true } });
  } finally { f.cleanup(); }
});

test('공통: updateState — 몇 초 걸리는 폴더 보호는 상태 잠금을 쥐기 전에 끝내, 10초만 기다리는 다른 회차를 막지 않는다', () => {
  const f = fixture();
  try {
    fs.mkdirSync(f.stateDir, { recursive: true });
    if (process.platform !== 'win32') fs.chmodSync(f.stateDir, 0o755);
    let 잠금안 = 0;
    C.updateState(f.stateDir, () => {
      잠금안 += 1;
      C.ensurePrivateDir(f.stateDir, { spawnSyncImpl: () => { throw new Error('잠금을 쥔 채로 PowerShell을 띄웠다'); } });
      if (process.platform !== 'win32') assert.equal(fs.statSync(f.stateDir).mode & 0o777, 0o700, '잠금을 쥔 뒤에야 보호했다');
    });
    assert.equal(잠금안, 1);
  } finally { f.cleanup(); }
});

test('공통: validateCanonicalSkill — 없음 NOT_MIGRATED · 빈 글 · 스텁 · frontmatter뿐 STUB_OR_MISSING · 읽기 오류 READ_ERROR(GB8)', () => {
  const f = fixture();
  try {
    const p = (id) => path.join(f.stateDir, 'skills', id, 'SKILL.md');
    assert.deepEqual(C.validateCanonicalSkill(p('a')), { ok: false, error: 'NOT_MIGRATED' });
    f.writeSkill('a', '   \n');
    assert.equal(C.validateCanonicalSkill(p('a')).error, 'STUB_OR_MISSING');
    f.writeSkill('a', C.makeStoppedStub({ id: 'a', targetDesc: 'x', migratedAt: 'y' }));
    assert.equal(C.validateCanonicalSkill(p('a')).error, 'STUB_OR_MISSING');
    f.writeSkill('a', '---\nname: a\n---\n  \n');
    assert.equal(C.validateCanonicalSkill(p('a')).error, 'STUB_OR_MISSING');
    f.writeSkill('a');
    assert.equal(C.validateCanonicalSkill(p('a')).ok, true);
    fs.mkdirSync(p('b'), { recursive: true }); // SKILL.md가 폴더 → EISDIR
    const r = C.validateCanonicalSkill(p('b'));
    assert.equal(r.error, 'READ_ERROR');
    assert.ok(r.detail);
  } finally { f.cleanup(); }
});

test('공통: 정지 파일 — 수동(disabled-<id>) · 원복(restored-<id>) · 전체를 따로 본다(GB4)', () => {
  const f = fixture();
  try {
    fs.mkdirSync(f.stateDir, { recursive: true });
    assert.equal(C.disabledFlagPath(f.stateDir, 'a'), path.join(f.stateDir, 'disabled-a.flag'));
    assert.equal(C.restoredFlagPath(f.stateDir, 'a'), path.join(f.stateDir, 'restored-a.flag'));
    assert.deepEqual(C.getDisabledState(f.stateDir, 'a'), { stopAll: false, manual: false, restored: false, disabled: false, reason: null });
    fs.writeFileSync(C.restoredFlagPath(f.stateDir, 'a'), 'restored x\n');
    assert.deepEqual(C.getDisabledState(f.stateDir, 'a'), { stopAll: false, manual: false, restored: true, disabled: true, reason: 'restored-a.flag' });
    fs.writeFileSync(C.disabledFlagPath(f.stateDir, 'a'), 'disabled x\n');
    assert.equal(C.getDisabledState(f.stateDir, 'a').reason, 'disabled-a.flag');
    fs.writeFileSync(path.join(f.stateDir, 'disabled.flag'), '');
    const st = C.getDisabledState(f.stateDir, 'a');
    assert.equal(st.reason, 'disabled.flag');
    assert.ok(st.stopAll && st.manual && st.restored && st.disabled);
  } finally { f.cleanup(); }
});

// ── Windows ACL 보호(GA2) — 주입 mock(어느 OS에서나) ──

const FAKE_SID = 'S-1-5-21-1111111111-2222222222-3333333333-1001';
const OTHER_SID = 'S-1-5-21-1111111111-2222222222-3333333333-2001';
const PS_EXE = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const okRule = (over = {}) => ({ sid: FAKE_SID, type: 'Allow', inherited: false, inh: 'ContainerInherit, ObjectInherit', prop: 'None', rights: 0x1f01ff, ...over });
const okAcl = (over = {}) => ({ me: FAKE_SID, owner: FAKE_SID, elevated: false, protected: true, rawCount: 1, rawAceType: 'AccessAllowed', rawOpaqueLen: 0, rules: [okRule()], ...over });

/**
 * powershell.exe 가짜. 경로는 env.SYNK_ACL_PATH로 받는다.
 * 실패 옵션이 없으면 실제 CreateDirectory처럼 폴더를 만들고 정상 JSON을 낸다.
 * fail: 종료 코드 1, failFor(dir): 그 폴더만 종료 1, overrideOut: 폴더를 만들고 그 stdout(문자열이나 객체)을 그대로 낸다.
 */
function fakeWin({ fail = false, failFor = null, overrideOut = null } = {}) {
  const calls = [];
  const impl = (cmd, args, opts) => {
    const dir = opts && opts.env && opts.env.SYNK_ACL_PATH;
    calls.push({ cmd, args: [...args], dir, opts });
    if (path.win32.basename(cmd).toLowerCase() !== 'powershell.exe') return { status: 1, stdout: '', stderr: 'unknown tool' };
    if (fail || (failFor && failFor(dir))) return { status: 1, stdout: '', stderr: 'Access is denied.' };
    fs.mkdirSync(dir, { recursive: true });
    if (overrideOut != null) return { status: 0, stdout: typeof overrideOut === 'string' ? overrideOut : JSON.stringify(overrideOut), stderr: '' };
    return { status: 0, stdout: `${JSON.stringify(okAcl())}\r\n`, stderr: '' };
  };
  return { impl, calls, dirs: () => calls.map((c) => c.dir) };
}

test('공통: validateWinAclResult — 본인 SID의 비상속 Allow FullControl(OI)(CI) 한 줄만 통과, 나머지는 사유와 함께 fail-closed', () => {
  const V = (o) => C.validateWinAclResult(typeof o === 'string' ? o : JSON.stringify(o));
  // 정상 · RID 500 로컬 Administrator · BOM · 상속 플래그 순서 · 소문자 SID
  assert.deepEqual(V(okAcl()), { ok: true, me: FAKE_SID });
  const la = 'S-1-5-21-1-2-3-500';
  assert.deepEqual(V(okAcl({ me: la, owner: la, rules: [okRule({ sid: la })] })), { ok: true, me: la });
  assert.deepEqual(V(`\uFEFF${JSON.stringify(okAcl())}\r\n`), { ok: true, me: FAKE_SID });
  assert.equal(V(okAcl({ rules: [okRule({ inh: 'ObjectInherit, ContainerInherit' })] })).ok, true);
  assert.equal(V(okAcl({ me: FAKE_SID.toLowerCase() })).ok, true);
  assert.equal(V(okAcl({ rules: [okRule({ rights: 0x1f01ff | 0x10000000 })] })).ok, true);
  // 소유자 — 본인과 Administrators(S-1-5-32-544)는 승격 여부와 무관하게 통과(GPT 2차 GA1)
  assert.equal(V(okAcl({ owner: FAKE_SID.toLowerCase() })).ok, true, 'owner === me');
  assert.equal(V(okAcl({ elevated: true, owner: 'S-1-5-32-544' })).ok, true, '승격 + Administrators 소유');
  assert.equal(V(okAcl({ elevated: false, owner: 'S-1-5-32-544' })).ok, true, '승격 초기화 뒤 비승격 예약 실행 + Administrators 소유');
  assert.equal(V(okAcl({ elevated: true })).ok, true, '승격 + 본인 소유');
  // 거절 — 사유까지 본다
  const bad = [
    ['깨진 JSON', '{"me":', 'invalid_json'],
    ['빈 문자열', '', 'invalid_json'],
    ['배열', '[]', 'not_object'],
    ['null', 'null', 'not_object'],
    ['me 없음', okAcl({ me: undefined }), 'bad_me_sid'],
    ['me 이름', okAcl({ me: 'DESKTOP-X\\me' }), 'bad_me_sid'],
    ['me 별칭', okAcl({ me: 'LA' }), 'bad_me_sid'],
    ['owner 없음', okAcl({ owner: undefined }), 'bad_owner_sid'],
    ['owner 이름', okAcl({ owner: 'BUILTIN\\Administrators' }), 'bad_owner_sid'],
    ['owner 별칭', okAcl({ owner: 'BA' }), 'bad_owner_sid'],
    ['elevated 없음', okAcl({ elevated: undefined }), 'bad_elevated'],
    ['elevated 문자열', okAcl({ elevated: 'false' }), 'bad_elevated'],
    ['다른 사용자 소유', okAcl({ owner: OTHER_SID }), 'foreign_owner'],
    ['비승격 + 다른 사용자(-9999) 소유', okAcl({ elevated: false, owner: 'S-1-5-21-1111111111-2222222222-3333333333-9999' }), 'foreign_owner'],
    ['Users 소유', okAcl({ owner: 'S-1-5-32-545' }), 'foreign_owner'],
    ['승격 + Users 소유', okAcl({ elevated: true, owner: 'S-1-5-32-545' }), 'foreign_owner'],
    ['승격 + 다른 사용자 소유', okAcl({ elevated: true, owner: OTHER_SID }), 'foreign_owner'],
    ['SYSTEM 소유', okAcl({ elevated: true, owner: 'S-1-5-18' }), 'foreign_owner'],
    ['상속 차단 없음', okAcl({ protected: false }), 'not_protected'],
    ['protected 문자열', okAcl({ protected: 'true' }), 'not_protected'],
    ['NULL DACL', okAcl({ rawCount: -1 }), 'raw_ace_count'],
    ['빈 DACL', okAcl({ rawCount: 0, rules: [] }), 'raw_ace_count'],
    ['숨은 조건부 ACE', okAcl({ rawCount: 2 }), 'raw_ace_count'],
    ['rawCount 문자열', okAcl({ rawCount: '1' }), 'raw_ace_count'],
    ['콜백 ACE(조건부)', okAcl({ rawAceType: 'AccessAllowedCallback' }), 'raw_ace_type'],
    ['객체 ACE', okAcl({ rawAceType: 'AccessAllowedObject' }), 'raw_ace_type'],
    ['rawAceType 없음', okAcl({ rawAceType: undefined }), 'raw_ace_type'],
    ['rawAceType 빈 값', okAcl({ rawAceType: '' }), 'raw_ace_type'],
    ['조건 데이터 12바이트', okAcl({ rawOpaqueLen: 12 }), 'raw_ace_opaque'],
    ['rawOpaqueLen -1', okAcl({ rawOpaqueLen: -1 }), 'raw_ace_opaque'],
    ['rawOpaqueLen 문자열', okAcl({ rawOpaqueLen: '0' }), 'raw_ace_opaque'],
    ['rawOpaqueLen 없음', okAcl({ rawOpaqueLen: undefined }), 'raw_ace_opaque'],
    ['규칙 0개', okAcl({ rules: [] }), 'rule_count'],
    ['규칙 2개', okAcl({ rules: [okRule(), okRule({ sid: OTHER_SID })] }), 'rule_count'],
    ['rules 객체', okAcl({ rules: okRule() }), 'rule_count'],
    ['규칙 null', okAcl({ rules: [null] }), 'bad_rule'],
    ['Administrators', okAcl({ rules: [okRule({ sid: 'S-1-5-32-544' })] }), 'foreign_sid'],
    ['Everyone', okAcl({ rules: [okRule({ sid: 'S-1-1-0' })] }), 'foreign_sid'],
    ['다른 사용자', okAcl({ rules: [okRule({ sid: OTHER_SID })] }), 'foreign_sid'],
    ['Deny', okAcl({ rules: [okRule({ type: 'Deny' })] }), 'not_allow'],
    ['상속 ACE', okAcl({ rules: [okRule({ inherited: true })] }), 'inherited'],
    ['inherited 없음', okAcl({ rules: [okRule({ inherited: undefined })] }), 'inherited'],
    ['InheritOnly', okAcl({ rules: [okRule({ prop: 'InheritOnly' })] }), 'propagation'],
    ['NoPropagateInherit', okAcl({ rules: [okRule({ prop: 'NoPropagateInherit' })] }), 'propagation'],
    ['ObjectInherit 누락', okAcl({ rules: [okRule({ inh: 'ContainerInherit' })] }), 'inheritance_flags'],
    ['상속 없음', okAcl({ rules: [okRule({ inh: 'None' })] }), 'inheritance_flags'],
    ['inh 숫자', okAcl({ rules: [okRule({ inh: 3 })] }), 'inheritance_flags'],
    ['읽기 전용', okAcl({ rules: [okRule({ rights: 0x1200a9 })] }), 'rights'],
    ['Modify', okAcl({ rules: [okRule({ rights: 0x1301bf })] }), 'rights'],
    ['rights 문자열', okAcl({ rules: [okRule({ rights: 'FullControl' })] }), 'rights'],
    ['rights 소수', okAcl({ rules: [okRule({ rights: 2032127.5 })] }), 'rights'],
  ];
  for (const [name, input, reason] of bad) {
    const r = V(input);
    assert.equal(r.ok, false, name);
    assert.equal(r.reason, reason, name);
  }
});

test('공통: ensurePrivateDir(Windows mock) — 내장 PowerShell 한 번 · 경로는 SYNK_ACL_PATH · 임시 파일 없음 · 캐시와 force', () => {
  const f = fixture();
  // PC가 함께 쓰는 임시 폴더를 보면 같은 때 도는 다른 워커(tools/worker-loop/win32-acl.cjs)의 synk-acl- 폴더에 걸린다. 이 시험만의 임시 폴더를 준다.
  const tmp = path.join(f.dir, 'tmp');
  const tmpKeys = ['TEMP', 'TMP', 'TMPDIR'];
  const tmpEnv = tmpKeys.map((k) => [k, process.env[k]]);
  try {
    fs.mkdirSync(tmp);
    for (const k of tmpKeys) process.env[k] = tmp;
    assert.equal(path.resolve(os.tmpdir()), path.resolve(tmp));
    C.clearProtectedDirCache();
    const env = { SystemRoot: 'C:\\Windows', KEEP_ME: '1', PSModulePath: 'C:\\Program Files\\PowerShell\\7\\Modules', psmodulepath: 'D:\\ps7' };
    assert.match(f.dir, /클로드예약/, 'fixture는 한글 폴더를 쓴다');
    let w = fakeWin();
    const d1 = path.join(f.dir, '본인전용');
    assert.equal(C.ensurePrivateDir(d1, { platform: 'win32', spawnSyncImpl: w.impl, env }), path.resolve(d1));
    assert.ok(fs.statSync(d1).isDirectory());
    assert.equal(w.calls.length, 1);
    const c = w.calls[0];
    assert.equal(c.cmd, PS_EXE);
    assert.deepEqual(c.args.slice(0, 3), ['-NoProfile', '-NonInteractive', '-Command']);
    assert.equal(c.args.length, 4);
    assert.equal(c.dir, path.resolve(d1));
    assert.ok(!c.args[3].includes(path.resolve(d1)), '경로를 스크립트에 끼워 넣지 않는다');
    for (const frag of ['$env:SYNK_ACL_PATH', 'SetAccessRuleProtection($true, $false)', 'CreateDirectory($p, $sec)', 'CreateDirectory($par)', 'SetAccessControl($p, $sec)', 'GetPathRoot', 'path normalization mismatch', 'ReparsePoint', 'Junction', 'GetDirectoryName', 'GetOwner', 'WindowsBuiltInRole', 'AceType', 'OpaqueLength', 'RawSecurityDescriptor', 'ConvertTo-Json']) {
      assert.ok(c.args[3].includes(frag), frag);
    }
    assert.ok(!c.args[3].includes('"'), '스크립트에 큰따옴표가 없다');
    // GPT 2차 GA1 — 소유자 사전 확인이 SetAccessControl보다 앞에 있어 타인 소유 폴더의 DACL을 덮어쓰지 않는다
    {
      const s = c.args[3];
      const pre = s.indexOf('$preOwner = [System.IO.Directory]::GetAccessControl($p, [System.Security.AccessControl.AccessControlSections]::Owner).GetOwner(');
      const guard = s.indexOf("if ($preOwner -ne $me.Value -and $preOwner -ne 'S-1-5-32-544') { throw ('foreign owner: ' + $preOwner) }");
      const set = s.indexOf('[System.IO.Directory]::SetAccessControl($p, $sec)');
      assert.ok(pre >= 0 && guard >= 0 && set >= 0, '사전 확인 · 거절 · SetAccessControl이 모두 있다');
      assert.ok(pre < guard && guard < set, 'GetOwner 사전 확인과 거절이 SetAccessControl 앞에 있다');
      assert.equal(s.split('SetAccessControl(').length - 1, 1, 'SetAccessControl은 한 번만 부른다');
      // GPT 2차 GA2 — GetFullPath로 펼쳐 비교하지 않는다(8.3 단축 경로 허용)
      assert.ok(!s.includes('GetFullPath'), 'GetFullPath 비교를 쓰지 않는다');
    }
    assert.equal(c.opts.shell, false);
    assert.equal(c.opts.windowsHide, true);
    assert.equal(c.opts.encoding, 'utf8');
    assert.ok(c.opts.timeout >= 120_000, `한도 ${c.opts.timeout}ms — 바쁜 PC에서 30초 넘게 걸린 멀쩡한 보호를 실패로 끊지 않는다`);
    assert.equal(c.opts.env.KEEP_ME, '1', '나머지 환경변수를 넘긴다');
    assert.equal(c.opts.env.SYNK_ACL_PATH, path.resolve(d1));
    assert.deepEqual(Object.keys(c.opts.env).filter((k) => /^psmodulepath$/i.test(k)), [], 'PS7 PSModulePath를 넘기지 않는다(Claude P3 #1)');
    assert.equal(env.PSModulePath, 'C:\\Program Files\\PowerShell\\7\\Modules', '부른 쪽 env는 건드리지 않는다');
    // GA6 — 실제로 넘긴 스크립트에 임시 파일을 만드는 구문이 없다
    for (const re of [/\/save/i, /GetTempPath/i, /New-TemporaryFile/i, /Out-File/i, /Set-Content/i, /WriteAllText/i, /synk-acl-/i]) {
      assert.doesNotMatch(c.args[3], re, `스크립트에 ${re} 없음`);
    }
    // 캐시 · force
    C.ensurePrivateDir(d1, { platform: 'win32', spawnSyncImpl: w.impl, env });
    assert.equal(w.calls.length, 1);
    C.ensurePrivateDir(d1, { platform: 'win32', spawnSyncImpl: w.impl, env, force: true });
    assert.equal(w.calls.length, 2);
    // SystemRoot가 없으면 windir
    w = fakeWin();
    C.ensurePrivateDir(path.join(f.dir, 'windir'), { platform: 'win32', spawnSyncImpl: w.impl, env: { windir: 'D:\\Win' } });
    assert.equal(w.calls[0].cmd, 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    // 한글 · 공백 · $ · [ ] · 따옴표가 든 경로도 그대로
    for (const name of ['공백 있는 폴더', '달러$env:USERNAME', '대괄호[1]*?', "따옴표'와\"", '세미콜론;(괄호)']) {
      const safeName = process.platform === 'win32' ? name.replace(/[*?":]/g, '_') : name;
      w = fakeWin();
      const d = path.join(f.dir, safeName);
      C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env });
      assert.equal(w.calls[0].dir, path.resolve(d), safeName);
      assert.ok(!w.calls[0].args.some((a) => a.includes(safeName)), `${safeName}: 인자에 경로가 없다`);
    }
    assert.deepEqual(fs.readdirSync(tmp), [], '조회 임시 폴더를 만들지 않는다');
  } finally {
    for (const [k, v] of tmpEnv) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    C.clearProtectedDirCache(); f.cleanup();
  }
});

test('공통: ensurePrivateDir(Windows mock) — 종료 실패 · 예외 · 상속 · 숨은 ACE · 다른 SID · 거부 · 깨진 JSON은 모두 ACL_PROTECT_FAILED이고 캐시하지 않는다', () => {
  const f = fixture();
  try {
    C.clearProtectedDirCache();
    const env = { SystemRoot: 'C:\\Windows' };
    const cases = [
      ['종료 코드 1', fakeWin({ fail: true }).impl, /권한 바꾸기 실패/],
      ['spawn 오류', () => ({ status: null, error: new Error('ENOENT'), stdout: '' }), /권한 바꾸기 실패/],
      ['시한 초과', () => ({ status: null, error: Object.assign(new Error('spawnSync ETIMEDOUT'), { code: 'ETIMEDOUT' }), stdout: '' }), /권한 바꾸기 실패\(종료 null, \d+초 안에 끝나지 않음\)/],
      ['spawn 예외', () => { throw new Error('boom'); }, /PowerShell을 실행하지 못했다/],
      ['protected: false', fakeWin({ overrideOut: okAcl({ protected: false }) }).impl, /not_protected/],
      ['rawCount 2', fakeWin({ overrideOut: okAcl({ rawCount: 2 }) }).impl, /raw_ace_count/],
      ['다른 SID 남음', fakeWin({ overrideOut: okAcl({ rawCount: 2, rules: [okRule(), okRule({ sid: 'S-1-5-32-545' })] }) }).impl, /raw_ace_count|rule_count/],
      ['다른 SID 하나', fakeWin({ overrideOut: okAcl({ rules: [okRule({ sid: OTHER_SID })] }) }).impl, /foreign_sid/],
      ['Deny', fakeWin({ overrideOut: okAcl({ rules: [okRule({ type: 'Deny' })] }) }).impl, /not_allow/],
      ['상속 ACE', fakeWin({ overrideOut: okAcl({ rules: [okRule({ inherited: true })] }) }).impl, /inherited/],
      ['깨진 JSON', fakeWin({ overrideOut: 'Access denied' }).impl, /invalid_json/],
      ['콜백 ACE', fakeWin({ overrideOut: okAcl({ rawAceType: 'AccessAllowedCallback', rawOpaqueLen: 12 }) }).impl, /raw_ace_type/],
      ['다른 소유자', fakeWin({ overrideOut: okAcl({ owner: OTHER_SID }) }).impl, /foreign_owner/],
    ];
    for (const [i, [name, impl, re]] of cases.entries()) {
      const d = path.join(f.dir, `bad${i}`);
      assert.throws(() => C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: impl, env }), (e) => e.code === 'ACL_PROTECT_FAILED' && re.test(e.message), name);
      // 실패한 경로는 캐시하지 않아 다음 호출이 다시 확인한다
      const w = fakeWin();
      C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env });
      assert.equal(w.calls.length, 1, `${name}: 실패 뒤 다시 확인`);
    }
  } finally { C.clearProtectedDirCache(); f.cleanup(); }
});

test('공통: ensurePrivateDir(Windows mock) — 끝 마침표 · 끝 공백 칸은 PowerShell을 부르지 않고 거절, 앞 마침표는 통과(GA1)', () => {
  const f = fixture();
  try {
    C.clearProtectedDirCache();
    const env = { SystemRoot: 'C:\\Windows' };
    for (const rel of [['state.'], ['state '], ['state. '], ['중간.', '대상'], ['중간 ', '대상']]) {
      const w = fakeWin();
      const d = path.join(f.dir, ...rel);
      assert.throws(() => C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env }), (e) => e.code === 'ACL_PROTECT_FAILED' && /마침표나 공백/.test(e.message), JSON.stringify(rel));
      assert.equal(w.calls.length, 0, `${JSON.stringify(rel)}: PowerShell을 부르지 않는다`);
      assert.throws(() => C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env, force: true }), (e) => e.code === 'ACL_PROTECT_FAILED');
      assert.equal(w.calls.length, 0);
    }
    // GPT 2차 GA2 — 8.3 단축 경로(RUNNER~1 · PROGRA~1)는 끝 마침표 · 공백 검사를 통과해 PowerShell까지 간다
    for (const literal of ['C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\synk-클로드예약-abc\\state', 'C:\\PROGRA~1\\synk-클로드예약-abc\\state']) {
      // 실제 폴더를 만들지 않도록 PowerShell 단계에서 실패시키고, 거절 사유가 마침표 · 공백이 아님을 본다
      const w = fakeWin({ fail: true });
      assert.throws(() => C.ensurePrivateDir(literal, { platform: 'win32', spawnSyncImpl: w.impl, env }), (e) => e.code === 'ACL_PROTECT_FAILED' && /권한 바꾸기 실패/.test(e.message) && !/마침표나 공백/.test(e.message), literal);
      assert.equal(w.calls.length, 1, `${literal}: PowerShell을 부른다`);
      assert.equal(w.calls[0].dir, path.resolve(literal));
    }
    for (const rel of [['RUNNER~1', 'AppData', 'Local', 'Temp', 'state'], ['PROGRA~1', 'state']]) {
      const w = fakeWin();
      const d = path.join(f.dir, ...rel);
      assert.equal(C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env }), path.resolve(d), JSON.stringify(rel));
      assert.equal(w.calls.length, 1, JSON.stringify(rel));
    }
    for (const rel of [['.hidden'], ['.hidden', '안쪽'], ['a.b']]) {
      const w = fakeWin();
      const d = path.join(f.dir, ...rel);
      assert.equal(C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env }), path.resolve(d));
      assert.equal(w.calls.length, 1, JSON.stringify(rel));
    }
  } finally { C.clearProtectedDirCache(); f.cleanup(); }
});

test('공통: ensurePrivateDir(Windows mock) — 캐시는 같은 폴더(실제 경로 · 장치 · inode)일 때만 쓰고, 바꿔치기 · force 실패 뒤에는 다시 확인한다(GA4)', () => {
  const f = fixture();
  try {
    C.clearProtectedDirCache();
    const env = { SystemRoot: 'C:\\Windows' };
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    const outside = path.join(f.dir, '바깥');
    fs.mkdirSync(outside);
    // 1) 지우고 같은 자리에 심볼릭 링크 · 정션 → 캐시를 버리고 다시 확인, 링크라서 거절
    const d = path.join(f.dir, '보호');
    let w = fakeWin();
    C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env });
    C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env });
    assert.equal(w.calls.length, 1, '그대로면 캐시');
    fs.rmdirSync(d);
    fs.symlinkSync(outside, d, linkType);
    assert.throws(() => C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env }), (e) => e.code === 'ACL_PROTECT_FAILED' && /링크이거나 폴더가 아니다/.test(e.message));
    assert.equal(w.calls.length, 2, '링크로 바꾸면 PowerShell을 다시 부른다');
    assert.throws(() => C.ensurePrivateDir(d, { platform: 'win32', spawnSyncImpl: w.impl, env }), (e) => e.code === 'ACL_PROTECT_FAILED');
    assert.equal(w.calls.length, 3, '거절한 링크는 캐시하지 않는다');
    // 2) 지우고 같은 자리에 새 폴더(다른 inode) → 다시 확인
    const d2 = path.join(f.dir, '보호2');
    w = fakeWin();
    C.ensurePrivateDir(d2, { platform: 'win32', spawnSyncImpl: w.impl, env });
    const spare = path.join(f.dir, '새폴더');
    fs.mkdirSync(spare); // 원래 폴더가 살아 있을 때 만들어 inode가 반드시 다르다
    assert.notEqual(fs.statSync(spare, { bigint: true }).ino, fs.statSync(d2, { bigint: true }).ino);
    fs.rmdirSync(d2);
    fs.renameSync(spare, d2);
    C.ensurePrivateDir(d2, { platform: 'win32', spawnSyncImpl: w.impl, env });
    assert.equal(w.calls.length, 2, '새 폴더로 바뀌면 다시 확인');
    C.ensurePrivateDir(d2, { platform: 'win32', spawnSyncImpl: w.impl, env });
    assert.equal(w.calls.length, 2, '다시 확인한 뒤에는 새 폴더를 캐시');
    // 3) 폴더를 지우기만 해도 다시 확인
    fs.rmdirSync(d2);
    C.ensurePrivateDir(d2, { platform: 'win32', spawnSyncImpl: w.impl, env });
    assert.equal(w.calls.length, 3);
    // 4) force: true가 실패하면 낡은 캐시도 지워져 다음 일반 호출이 다시 확인한다
    const d3 = path.join(f.dir, '보호3');
    w = fakeWin();
    C.ensurePrivateDir(d3, { platform: 'win32', spawnSyncImpl: w.impl, env });
    const bad = fakeWin({ fail: true });
    assert.throws(() => C.ensurePrivateDir(d3, { platform: 'win32', spawnSyncImpl: bad.impl, env, force: true }), (e) => e.code === 'ACL_PROTECT_FAILED');
    const w2 = fakeWin();
    C.ensurePrivateDir(d3, { platform: 'win32', spawnSyncImpl: w2.impl, env });
    assert.equal(w2.calls.length, 1, 'force 실패 뒤 일반 호출도 다시 확인');
    // force 검증 실패(JSON 거절)도 마찬가지
    const rej = fakeWin({ overrideOut: okAcl({ owner: OTHER_SID }) });
    assert.throws(() => C.ensurePrivateDir(d3, { platform: 'win32', spawnSyncImpl: rej.impl, env, force: true }), (e) => /foreign_owner/.test(e.message));
    const w3 = fakeWin();
    C.ensurePrivateDir(d3, { platform: 'win32', spawnSyncImpl: w3.impl, env });
    assert.equal(w3.calls.length, 1);
  } finally { C.clearProtectedDirCache(); f.cleanup(); }
});

test('이관: ACL 보호(Windows mock)가 실패하면 원본을 하나도 복사하지 않고 멈추고, 성공하면 상태 · skills · app-backup · 백업 폴더를 모두 잠근다(GA2)', () => {
  const f = migrationFixture();
  try {
    C.clearProtectedDirCache();
    const env = { SystemRoot: 'C:\\Windows' };
    const before = fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'));
    // 상태 폴더 단계에서 실패
    let w = fakeWin({ failFor: (d) => path.resolve(d) === path.resolve(f.stateDir) });
    assert.throws(() => 이관.run(['--실행'], { ...f.opts, acl: { platform: 'win32', spawnSyncImpl: w.impl, env } }), (e) => e.code === 'ACL_PROTECT_FAILED');
    assert.equal(fs.existsSync(f.stateDir), false, '상태 폴더조차 만들지 않는다');
    assert.ok(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md')).equals(before));
    // app-backup 단계에서 실패 — skills · 백업 · 정본 · 앱 모두 그대로
    C.clearProtectedDirCache();
    w = fakeWin({ failFor: (d) => d.endsWith('app-backup') });
    assert.throws(() => 이관.run(['--실행'], { ...f.opts, acl: { platform: 'win32', spawnSyncImpl: w.impl, env } }), (e) => e.code === 'ACL_PROTECT_FAILED');
    assert.ok(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md')).equals(before));
    assert.equal(fs.existsSync(path.join(f.stateDir, 'skills', 'session-retro', 'SKILL.md')), false);
    assert.deepEqual(fs.existsSync(path.join(f.stateDir, 'app-backup')) ? fs.readdirSync(path.join(f.stateDir, 'app-backup')) : [], []);
    // 백업 폴더(<stamp>) 단계에서 실패
    C.clearProtectedDirCache();
    w = fakeWin({ failFor: (d) => path.basename(path.dirname(d)) === 'app-backup' });
    assert.throws(() => 이관.run(['--실행'], { ...f.opts, acl: { platform: 'win32', spawnSyncImpl: w.impl, env } }), (e) => e.code === 'ACL_PROTECT_FAILED');
    const stamps = fs.readdirSync(path.join(f.stateDir, 'app-backup'));
    for (const s of stamps) assert.deepEqual(fs.readdirSync(path.join(f.stateDir, 'app-backup', s)), [], '백업 폴더에 원본을 쓰지 않았다');
    assert.ok(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md')).equals(before));
    assert.equal(fs.existsSync(path.join(f.stateDir, 'skills', 'session-retro', 'SKILL.md')), false);
    // 성공
    C.clearProtectedDirCache();
    w = fakeWin();
    const r = 이관.run(['--실행'], { ...f.opts, acl: { platform: 'win32', spawnSyncImpl: w.impl, env } });
    const locked = new Set(w.dirs().map((d) => path.resolve(d)));
    for (const d of [f.stateDir, path.join(f.stateDir, 'skills'), path.join(f.stateDir, 'app-backup'), r.backupDir, path.join(f.stateDir, 'skills', 'session-retro')]) {
      assert.ok(locked.has(path.resolve(d)), `잠금: ${d}`);
    }
    for (const c of w.calls) assert.equal(c.cmd, PS_EXE);
    assert.ok(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8')));
  } finally { C.clearProtectedDirCache(); f.cleanup(); }
});

/** 독립 읽기 전용 조회 — 바꾸지 않고 커널 DACL만 읽어 WIN_ACL_LOCK_SCRIPT와 같은 꼴의 JSON을 낸다. */
const WIN_ACL_READ_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$p = $env:SYNK_ACL_PATH',
  '$id = [System.Security.Principal.WindowsIdentity]::GetCurrent()',
  '$me = $id.User',
  '$elev = (New-Object System.Security.Principal.WindowsPrincipal($id)).IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)',
  '$secs = [System.Security.AccessControl.AccessControlSections]::Access -bor [System.Security.AccessControl.AccessControlSections]::Owner',
  '$cur = [System.IO.Directory]::GetAccessControl($p, $secs)',
  '$ownerSid = $cur.GetOwner([System.Security.Principal.SecurityIdentifier]).Value',
  '$raw = New-Object System.Security.AccessControl.RawSecurityDescriptor($cur.GetSecurityDescriptorBinaryForm(), 0)',
  '$rawCount = if ($null -eq $raw.DiscretionaryAcl) { -1 } else { [int]$raw.DiscretionaryAcl.Count }',
  "$rawAceType = if ($rawCount -eq 1) { $raw.DiscretionaryAcl[0].AceType.ToString() } else { '' }",
  '$rawOpaqueLen = if ($rawCount -eq 1 -and $null -ne $raw.DiscretionaryAcl[0].OpaqueLength) { [int]$raw.DiscretionaryAcl[0].OpaqueLength } else { -1 }',
  '$rules = [object[]]@($cur.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object { @{ sid = $_.IdentityReference.Value; type = $_.AccessControlType.ToString(); inherited = [bool]$_.IsInherited; inh = $_.InheritanceFlags.ToString(); prop = $_.PropagationFlags.ToString(); rights = [int]$_.FileSystemRights } })',
  '@{ me = $me.Value; owner = $ownerSid; elevated = [bool]$elev; protected = [bool]$cur.AreAccessRulesProtected; rawCount = $rawCount; rawAceType = $rawAceType; rawOpaqueLen = $rawOpaqueLen; rules = $rules } | ConvertTo-Json -Depth 4 -Compress',
].join('\n');

test('이관: 실제 Windows에서 임시 폴더 이관 뒤 icacls에 상속 · Users · Everyone 없이 본인 SID만 남는다(GA2)', { skip: process.platform !== 'win32' && 'Windows 전용 실측' }, () => {
  const { spawnSync } = require('node:child_process');
  const f = migrationFixture();
  try {
    C.clearProtectedDirCache();
    const r = 이관.run(['--실행'], f.opts);
    const sys = process.env.SystemRoot || 'C:\\Windows';
    const icacls = path.join(sys, 'System32', 'icacls.exe');
    const ps = path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const readAcl = (dir) => {
      const q = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', WIN_ACL_READ_SCRIPT], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_ACL_PATH: dir } });
      assert.equal(q.status, 0, q.stderr || q.stdout);
      return q.stdout;
    };
    // 한글 임시 폴더에 명시적 Everyone(S-1-1-0) ACE를 심는다 — 상속된 SYSTEM과 구분되고 언어판과 무관하게 SID로 본다
    const planted = path.join(f.dir, '심은권한');
    fs.mkdirSync(planted, { recursive: true });
    const g = spawnSync(icacls, [planted, '/grant', '*S-1-1-0:(OI)(CI)(R)'], { encoding: 'latin1' });
    assert.equal(g.status, 0, g.stderr || g.stdout);
    const before = JSON.parse(readAcl(planted).replace(/^\uFEFF/, '').trim());
    const beforeRules = Array.isArray(before.rules) ? before.rules : [before.rules];
    assert.ok(beforeRules.some((x) => x.sid === 'S-1-1-0'), `심은 S-1-1-0이 보인다: ${beforeRules.map((x) => x.sid).join(', ')}`);
    assert.equal(C.validateWinAclResult(readAcl(planted)).ok, false, '심은 뒤에는 통과하지 않는다');
    C.clearProtectedDirCache();
    C.ensurePrivateDir(planted, { force: true });
    // 재실행(멱등)도 통과
    C.clearProtectedDirCache();
    이관.run(['--실행'], f.opts);
    for (const d of [f.stateDir, path.join(f.stateDir, 'skills'), path.join(f.stateDir, 'app-backup'), r.backupDir, planted]) {
      assert.match(d, /클로드예약/, '한글 경로로 시험한다');
      const v = C.validateWinAclResult(readAcl(d));
      assert.equal(v.ok, true, `${d}: ${v.reason}`);
      // 보조: 일반 icacls 출력에도 상속 표시와 Users · Everyone이 없다
      const q = spawnSync(icacls, ['.'], { cwd: d, encoding: 'latin1' });
      assert.equal(q.status, 0, q.stderr);
      assert.doesNotMatch(q.stdout, /\(I\)/, `${d}: 상속 ACE가 없다`);
      assert.doesNotMatch(q.stdout, /\\Users:|Everyone:|Authenticated Users:/i, `${d}: Users · Everyone 없음`);
    }
    // 읽기 전용 조회에도 소유자 · 승격 · 원시 ACE 종류가 실렸다
    {
      const j = JSON.parse(readAcl(planted).replace(/^\uFEFF/, '').trim());
      assert.equal(typeof j.owner, 'string');
      assert.equal(typeof j.elevated, 'boolean');
      assert.equal(j.rawAceType, 'AccessAllowed');
      assert.equal(j.rawOpaqueLen, 0);
    }
    // GA2 실측 — 없던 중간 부모는 정상 상속, 마지막 대상만 본인 전용
    const midParent = path.join(f.dir, '중간부모');
    const target = path.join(midParent, '비공개대상');
    assert.equal(fs.existsSync(midParent), false);
    C.clearProtectedDirCache();
    C.ensurePrivateDir(target);
    {
      const v = C.validateWinAclResult(readAcl(target));
      assert.equal(v.ok, true, `비공개대상: ${v.reason}`);
      const plainParent = path.join(f.dir, '일반부모비교');
      fs.mkdirSync(plainParent);
      const plain = JSON.parse(readAcl(plainParent).replace(/^\uFEFF/, '').trim());
      const plainRules = Array.isArray(plain.rules) ? plain.rules : [plain.rules];
      const mid = JSON.parse(readAcl(midParent).replace(/^\uFEFF/, '').trim());
      const midRules = Array.isArray(mid.rules) ? mid.rules : [mid.rules];
      assert.equal(mid.protected, false, '중간부모는 상속을 끊지 않았다');
      assert.ok(midRules.some((x) => x.inherited === true), '중간부모에 상속 ACE가 남는다');
      assert.deepEqual(midRules, plainRules, '중간부모 DACL은 일반 mkdirSync 폴더와 같다');
      assert.equal(C.validateWinAclResult(readAcl(midParent)).ok, false, '중간부모는 본인 전용이 아니다');
      const q = spawnSync(icacls, ['.'], { cwd: midParent, encoding: 'latin1' });
      assert.equal(q.status, 0, q.stderr);
      assert.match(q.stdout, /\(I\)/, '중간부모 icacls에 상속 표시 (I)가 남는다');
    }
    // GA3 실측 — 실제 정션 아래 하위 폴더는 거절하고, 정션 밖 대상 폴더의 ACL은 그대로
    const junctionTarget = path.join(f.dir, '정션바깥');
    fs.mkdirSync(junctionTarget);
    const junction = path.join(f.dir, '정션');
    fs.symlinkSync(junctionTarget, junction, 'junction');
    assert.ok(fs.lstatSync(junction).isSymbolicLink(), '정션이 만들어졌다');
    const outsideBefore = readAcl(junctionTarget);
    C.clearProtectedDirCache();
    assert.throws(() => C.ensurePrivateDir(path.join(junction, '하위')), (e) => e.code === 'ACL_PROTECT_FAILED' && /link/.test(e.message));
    assert.throws(() => C.ensurePrivateDir(junction, { force: true }), (e) => e.code === 'ACL_PROTECT_FAILED');
    assert.equal(fs.existsSync(path.join(junctionTarget, '하위')), false, '정션 밖에 하위 폴더를 만들지 않았다');
    assert.equal(readAcl(junctionTarget), outsideBefore, '정션 밖 대상 폴더 ACL이 바뀌지 않았다');
    // GA1 이중 확인 — 실제 스크립트에 끝 마침표 경로를 직접 넣으면 .NET 정규화 불일치로 멈춘다
    {
      let script = null;
      C.clearProtectedDirCache();
      C.ensurePrivateDir(path.join(f.dir, '스크립트받기'), { spawnSyncImpl: (cmd, args, o) => { script = args[3]; return spawnSync(cmd, args, o); } });
      assert.ok(script);
      const dotted = `${path.join(f.dir, '끝마침표')}.`;
      const q = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_ACL_PATH: dotted } });
      assert.notEqual(q.status, 0);
      assert.match(q.stderr, /path normalization mismatch/);
      assert.equal(fs.existsSync(path.join(f.dir, '끝마침표')), false, '잘린 이름의 폴더를 만들지 않았다');
      // GPT 2차 GA2 — 8.3 단축 경로는 path normalization mismatch를 내지 않는다
      const lines = script.split('\n');
      const cut = lines.findIndex((l) => l.includes('path normalization mismatch'));
      assert.ok(cut > 0);
      const pathCheckOnly = [...lines.slice(0, cut + 1), "'path-ok'"].join('\n');
      const checkPath = (p) => spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', pathCheckOnly], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_ACL_PATH: p } });
      // 경로 검사만 돌린다(폴더를 만들거나 권한을 바꾸지 않는다) — PROGRA~1 꼴과 끝 마침표
      for (const p of ['C:\\PROGRA~1\\synk-없음\\state', 'C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\synk-클로드예약-abc\\state']) {
        const r1 = checkPath(p);
        assert.equal(r1.status, 0, `${p}: ${r1.stderr}`);
        assert.doesNotMatch(r1.stderr, /path normalization mismatch/);
        assert.match(r1.stdout, /path-ok/);
      }
      {
        const r2 = checkPath(`${path.join(f.dir, '끝마침표')}.`);
        assert.notEqual(r2.status, 0);
        assert.match(r2.stderr, /path normalization mismatch/, '끝 마침표는 여전히 거절');
      }
      // 실제 8.3 단축 경로(볼륨이 8.3을 지원할 때)로 전체 스크립트를 돌려 본인 전용으로 잠근다
      const longDir = path.join(f.dir, '단축경로부모');
      fs.mkdirSync(longDir);
      const sq = spawnSync(process.env.ComSpec || path.join(sys, 'System32', 'cmd.exe'), ['/d', '/s', '/c', `"chcp 65001>nul & for %I in ("${longDir}") do @echo %~sI"`], { encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true });
      const shortDir = String(sq.stdout || '').trim().split(/\r?\n/).pop() || '';
      if (sq.status === 0 && shortDir.includes('~') && /^[\x20-\x7e]+$/.test(shortDir)) {
        const shortTarget = `${shortDir}\\state`;
        const r3 = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_ACL_PATH: shortTarget } });
        assert.doesNotMatch(r3.stderr, /path normalization mismatch/, `${shortTarget}`);
        assert.equal(r3.status, 0, `${shortTarget}: ${r3.stderr}`);
        const v = C.validateWinAclResult(r3.stdout);
        assert.equal(v.ok, true, `${shortTarget}: ${v.reason}`);
        assert.ok(fs.statSync(path.join(longDir, 'state')).isDirectory(), '긴 이름 아래 같은 폴더가 생겼다');
        assert.equal(C.validateWinAclResult(readAcl(path.join(longDir, 'state'))).ok, true);
      } else {
        console.log(`# 8.3 단축 이름을 얻지 못해(볼륨 8.3 꺼짐 가능) 실제 단축 경로 실측은 건너뜀: ${JSON.stringify(shortDir)}`);
      }
    }
    // 일반 파일 경로는 거절한다
    const file = path.join(f.dir, '일반파일.txt');
    fs.writeFileSync(file, 'x');
    C.clearProtectedDirCache();
    assert.throws(() => C.ensurePrivateDir(file, { force: true }), (e) => e.code === 'ACL_PROTECT_FAILED');
    assert.equal(fs.readFileSync(file, 'utf8'), 'x');
  } finally {
    C.clearProtectedDirCache();
    f.cleanup();
  }
});

// ── 이관: 오류 전파 · 정본 · 예약 사전 확인 · 원복 부분 실패 · --켜기 ──

test('이관: 앱 파일 읽기 오류(EISDIR 등)는 없음으로 보지 않고 던진다(GB7)', () => {
  const f = migrationFixture();
  try {
    assert.equal(이관.readOptionalBuf(path.join(f.dir, 'none.md')), null);
    fs.rmSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'));
    fs.mkdirSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'));
    assert.throws(() => 이관.readOptionalBuf(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md')), (e) => e.code === 'EISDIR');
    assert.throws(() => 이관.run([], f.opts), (e) => e.code === 'EISDIR');
    assert.throws(() => 이관.run(['--실행'], f.opts), (e) => e.code === 'EISDIR');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'app-backup')), false);
  } finally { f.cleanup(); }
});

test('이관: 앱이 스텁인데 정본이 비었거나 스텁이면 INVALID_CANONICAL로 멈추고 restored 정지 파일을 지우지 않는다(GB8)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    이관.run(['--되돌리기', r.backupDir, '--대상', 'synk-daily-threads'], f.opts);
    // 사람이 다시 앱을 스텁으로 돌려 놓았는데 정본이 망가진 상황
    f.writeApp('synk-daily-threads', C.makeStoppedStub({ id: 'synk-daily-threads', targetDesc: 'x', migratedAt: 'y' }));
    for (const bad of ['', C.makeStoppedStub({ id: 'synk-daily-threads', targetDesc: 'x', migratedAt: 'y' }), '---\nname: x\n---\n']) {
      f.writeSkill('synk-daily-threads', bad);
      assert.throws(() => 이관.run(['--실행'], f.opts), (e) => e.code === 'INVALID_CANONICAL' && /synk-daily-threads/.test(e.message));
      assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag')), 'restored 정지 파일 유지');
    }
  } finally { f.cleanup(); }
});

test('이관: --실행은 옮길 local-rotate의 Windows 예약이 없으면 앱 파일을 하나도 바꾸지 않는다(GB5)', () => {
  const f = migrationFixture();
  try {
    const appBefore = Object.fromEntries(['session-retro', 'synk-daily-threads', 'synk-daily-mail-sweep'].map((id) => [id, fs.readFileSync(path.join(f.appTasksDir, id, 'SKILL.md'))]));
    const seen = [];
    const check = ({ tasks }) => { seen.push(tasks.map((t) => t.id)); return { checked: tasks.map((t) => t.id), missing: [{ id: 'synk-daily-threads', taskName: 'SYNK 클로드예약 synk-daily-threads', why: '등록 안 됨' }] }; };
    assert.throws(() => 이관.run(['--실행'], { ...f.opts, skipSchedulerCheck: false, checkScheduledTasksImpl: check }), (e) => e.code === 'SCHEDULER_NOT_REGISTERED' && /예약설치\.ps1 -Apply/.test(e.message));
    assert.deepEqual(seen, [['session-retro', 'synk-daily-threads']], 'server-stopped(synk-daily-mail-sweep)는 Windows 예약 확인 대상이 아니다');
    for (const [id, buf] of Object.entries(appBefore)) assert.ok(fs.readFileSync(path.join(f.appTasksDir, id, 'SKILL.md')).equals(buf), id);
    assert.equal(fs.existsSync(path.join(f.stateDir, 'app-backup')), false);
    assert.equal(fs.existsSync(path.join(f.stateDir, 'skills')), false);
    // --예약확인건너뜀이면 확인하지 않는다
    assert.throws(() => 이관.parseArgs(['--예약확인건너뜀']), /--실행과 함께/);
    const ok = 이관.run(['--실행', '--예약확인건너뜀'], { ...f.opts, skipSchedulerCheck: false, checkScheduledTasksImpl: () => { throw new Error('부르면 안 됨'); } });
    assert.ok(ok.backupDir);
  } finally { f.cleanup(); }
});

test('이관: Windows 예약 판정 — Ready · Running이고 있는 실행.js와 그 id를 가리켜야 한다(GB5)', () => {
  const f = fixture();
  try {
    const runner = path.join(f.dir, 'repo', 'tools', '클로드예약', '실행.js');
    fs.mkdirSync(path.dirname(runner), { recursive: true });
    fs.writeFileSync(runner, '');
    // 실행 파일 · 숨김실행.py도 실제로 있어야 한다(GC2 · GA1)
    const py = path.join(f.dir, 'py dir', 'pythonw.exe');
    const hidden = path.join(f.dir, 'repo', 'tools', '숨김실행.py');
    fs.mkdirSync(path.dirname(py), { recursive: true });
    fs.writeFileSync(py, '');
    fs.writeFileSync(hidden, '');
    const tasks = ['session-retro', 'synk-daily-lab', 'synk-daily-threads', 'origin-build', 'synk-path-refresh']
      .map((id) => ({ id, taskName: `SYNK 클로드예약 ${id}` }));
    const act = (id, file = runner, exe = py, hid = hidden) => `${exe} -X utf8 -B "${hid}" --한도 11400 "${file}" ${id}`;
    assert.equal(이관.actionRunsTask(act('session-retro'), 'session-retro'), true);
    assert.equal(이관.actionRunsTask(act('session-retro.old'), 'session-retro'), false, 'job.old처럼 꼬리가 붙은 id는 거절');
    assert.equal(이관.actionRunsTask(act('"session-retro".old'), 'session-retro'), false, '따옴표가 붙은 "job".old도 거절(GA1)');
    assert.equal(이관.actionRunsTask(act('session-retro', runner, 'C:\\py\\pythonw.exe'), 'session-retro'), false, '없는 pythonw.exe는 거절');
    assert.equal(이관.actionRunsTask(act('session-retro', runner, py, path.join(f.dir, 'none', '숨김실행.py')), 'session-retro'), false, '없는 숨김실행.py는 거절');
    const list = [
      { name: 'SYNK 클로드예약 session-retro', state: 'Ready', actions: [act('session-retro')] },
      { name: 'SYNK 클로드예약 synk-daily-lab', state: 'Disabled', actions: [act('synk-daily-lab')] },
      { name: 'SYNK 클로드예약 synk-daily-threads', state: 'Running', actions: [act('synk-daily-lab-versions')] },
      { name: 'SYNK 클로드예약 origin-build', state: 'Ready', actions: [act('origin-build', path.join(f.dir, 'gone', '실행.js'))] },
    ];
    const r = 이관.checkScheduledTasks({ tasks, list });
    assert.deepEqual(r.missing.map((m) => [m.id, m.why]), [
      ['synk-daily-lab', '상태 Disabled'],
      ['synk-daily-threads', '동작이 있는 실행.js와 이 id를 가리키지 않음'],
      ['origin-build', '동작이 있는 실행.js와 이 id를 가리키지 않음'],
      ['synk-path-refresh', '등록 안 됨'],
    ]);
    // 기본 확인기는 Windows가 아니면 건너뛴다(기존 시험이 Linux에서 그대로 돈다)
    const g = fixture();
    try {
      g.writeApp('session-retro');
      const done = 이관.run(['--실행'], { stateDir: g.stateDir, appTasksDir: g.appTasksDir, platform: 'linux' });
      assert.equal(done.scheduler.skipped, 'not_windows');
    } finally { g.cleanup(); }
  } finally { f.cleanup(); }
});

test('이관: 비었거나 머리말뿐인 앱 SKILL.md는 invalid_app_skill — --실행이 아무것도 바꾸지 않는다(GC1 · CC3)', () => {
  const f = migrationFixture();
  try {
    f.writeApp('synk-daily-threads', '---\nname: synk-daily-threads\n---\n\n');
    assert.equal(이관.run([], f.opts).items.find((x) => x.id === 'synk-daily-threads').action, 'invalid_app_skill');
    assert.throws(() => 이관.run(['--실행'], f.opts), (e) => e.code === 'INVALID_APP_SKILL');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'app-backup')), false);
    assert.equal(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8')), false);
  } finally { f.cleanup(); }
});

test('이관: 앱에서 지운(app_missing) 작업도 Windows 예약을 확인한 뒤에만 restored 정지 파일을 푼다(GC3 · CC2)', () => {
  const f = migrationFixture();
  try {
    이관.run(['--실행'], f.opts);
    fs.rmSync(path.join(f.appTasksDir, 'session-retro'), { recursive: true });
    const flag = path.join(f.stateDir, 'restored-session-retro.flag');
    fs.writeFileSync(flag, 'restored x\n');
    const seen = [];
    const missing = ({ tasks }) => { seen.push(tasks.map((t) => t.id)); return { missing: [{ id: 'session-retro', why: '등록 안 됨' }] }; };
    assert.throws(() => 이관.run(['--실행'], { ...f.opts, skipSchedulerCheck: false, checkScheduledTasksImpl: missing }), (e) => e.code === 'SCHEDULER_NOT_REGISTERED');
    assert.deepEqual(seen, [['session-retro']], '바꿀 앱이 없어도 풀 restored 작업은 확인한다');
    assert.ok(fs.existsSync(flag), '예약이 없으면 그대로 둔다');
    const r = 이관.run(['--실행'], { ...f.opts, skipSchedulerCheck: false, checkScheduledTasksImpl: () => ({ missing: [] }) });
    assert.deepEqual(r.reenabled, ['session-retro']);
    assert.equal(fs.existsSync(flag), false);
  } finally { f.cleanup(); }
});

test('이관: 교체 직전 앱 원본이 바뀌면 멈추고, 앞서 스텁으로 바꾼 대상은 restored 정지를 이미 풀었다(GC4 · GC5 · CC1)', () => {
  const f = migrationFixture();
  const real = C.writeFileAtomic;
  try {
    fs.mkdirSync(f.stateDir, { recursive: true });
    for (const id of ['session-retro', 'synk-daily-threads']) fs.writeFileSync(path.join(f.stateDir, `restored-${id}.flag`), 'pending\n');
    const threadsApp = path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md');
    C.writeFileAtomic = (p, d, o) => {
      real(p, d, o);
      if (p.endsWith(path.join('skills', 'synk-daily-threads', 'SKILL.md'))) fs.appendFileSync(threadsApp, '사람이 고침\n');
    };
    assert.throws(() => 이관.run(['--실행'], f.opts), (e) => e.code === 'APP_CHANGED_DURING_MIGRATION' && e.migrated.includes('session-retro'));
    assert.match(fs.readFileSync(threadsApp, 'utf8'), /사람이 고침/, '바뀐 앱 원본을 덮지 않는다');
    assert.ok(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8')));
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')), false, '스텁으로 바꾼 대상은 바로 켠다');
    assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag')), '못 바꾼 대상은 정지 그대로');
  } finally { C.writeFileAtomic = real; f.cleanup(); }
});

test('이관: 되돌리기는 스텁이어도 원복본과 다르면 백업하고, 백업 뒤 앱 파일이 바뀌면 덮지 않는다(GC4 · GC6)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    const app = path.join(f.appTasksDir, 'session-retro', 'SKILL.md');
    const stub = fs.readFileSync(app);
    const writeImpl = (p, d, o) => {
      C.writeFileAtomic(p, d, o);
      if (p.endsWith('restored-session-retro.flag')) fs.appendFileSync(app, 'x');
    };
    assert.throws(() => 이관.run(['--되돌리기', r.backupDir, '--대상', 'session-retro'], { ...f.opts, writeImpl }), (e) => e.code === 'APP_CHANGED_DURING_RESTORE' && Boolean(e.preRestoreBackup), '스텁도 원복본과 다르면 pre-restore 백업');
    assert.ok(fs.readFileSync(app).equals(Buffer.concat([stub, Buffer.from('x')])), '바뀐 앱 파일을 덮지 않는다');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')), false, '새로 만든 restored 정지 파일은 거둔다');
  } finally { f.cleanup(); }
});

test('이관: 예약설치가 남긴 pending-migration restored 정지 파일은 --실행이 앱 스텁 교체 직후 지운다(GB5)', () => {
  const f = migrationFixture();
  try {
    fs.mkdirSync(f.stateDir, { recursive: true });
    fs.writeFileSync(path.join(f.stateDir, 'restored-session-retro.flag'), 'pending-migration 2026-12-06T09:00:00Z\n');
    fs.writeFileSync(path.join(f.stateDir, 'restored-synk-daily-lab.flag'), 'pending-migration 2026-12-06T09:00:00Z\n');
    const r = 이관.run(['--실행'], f.opts);
    assert.ok(r.reenabled.includes('session-retro'));
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')), false);
    assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-lab.flag')), '아직 옮기지 못한(앱 · 정본 없음) 작업은 그대로 꺼 둔다');
  } finally { f.cleanup(); }
});

test('이관: 되돌리기는 사람이 만든 disabled-<id>.flag를 덮지도 지우지도 않고 restored-<id>.flag만 만든다(GB4 · CA6 · CB4)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    fs.writeFileSync(path.join(f.stateDir, 'disabled-session-retro.flag'), 'disabled by hand\n');
    이관.run(['--되돌리기', r.backupDir], f.opts);
    assert.equal(fs.readFileSync(path.join(f.stateDir, 'disabled-session-retro.flag'), 'utf8'), 'disabled by hand\n');
    assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')));
    assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag')));
    assert.equal(fs.existsSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag')), false);
    const st = 이관.run(['--상태'], f.opts).tasks.find((t) => t.id === 'session-retro');
    assert.equal(st.disabled, true);
    assert.equal(st.restored, true);
  } finally { f.cleanup(); }
});

test('이관: 되돌리기 중간 실패면 이번에 새로 만든 restored 정지 파일만 거두고 succeeded · failedId · rolledBack을 알린다(GB6 · CB5)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    const threadsStub = fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md'));
    fs.writeFileSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag'), 'disabled by hand\n');
    const writeImpl = (p, text, opts) => {
      if (p === path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md')) { const e = new Error('disk full'); e.code = 'ENOSPC'; throw e; }
      return C.writeFileAtomic(p, text, opts);
    };
    let err;
    try { 이관.run(['--되돌리기', r.backupDir], { ...f.opts, writeImpl }); } catch (e) { err = e; }
    assert.ok(err);
    assert.equal(err.code, 'RESTORE_PARTIAL');
    assert.deepEqual(err.succeeded, ['session-retro']);
    assert.equal(err.failedId, 'synk-daily-threads');
    assert.deepEqual(err.rolledBack, ['synk-daily-threads']);
    assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-session-retro.flag')), '원복을 마친 대상은 restored 유지');
    assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag')), false, '실패 대상의 새 restored는 거둔다');
    assert.equal(fs.readFileSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag'), 'utf8'), 'disabled by hand\n', '수동 정지 파일 불변');
    assert.ok(fs.readFileSync(path.join(f.appTasksDir, 'synk-daily-threads', 'SKILL.md')).equals(threadsStub), '실패 대상 앱은 스텁 그대로');
    assert.ok(!C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), 'utf8')), '앞 대상은 원복됨');
    // 잠금은 모두 풀렸다
    for (const id of ['session-retro', 'synk-daily-threads']) {
      const l = OS잠금(path.join(f.stateDir, 'locks', `task-${id}.lock.sqlite`));
      assert.equal(l.busy, undefined);
      l.풀기();
    }
    // 실패 대상의 restored가 원래 있었으면(이번에 만든 것이 아니면) 거두지 않는다
    fs.writeFileSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag'), 'restored earlier\n');
    try { 이관.run(['--되돌리기', r.backupDir], { ...f.opts, writeImpl }); } catch (e) { err = e; }
    assert.deepEqual(err.rolledBack, []);
    assert.equal(fs.readFileSync(path.join(f.stateDir, 'restored-synk-daily-threads.flag'), 'utf8'), 'restored earlier\n');
  } finally { f.cleanup(); }
});

test('이관: --켜기 <id>는 원복 상태 · 앱 예약 활성 · 정본 이상이면 거절한다(GB3 · CB6)', () => {
  const f = migrationFixture();
  try {
    const r = 이관.run(['--실행'], f.opts);
    이관.run(['--끄기', 'session-retro'], f.opts);
    이관.run(['--되돌리기', r.backupDir, '--대상', 'session-retro'], f.opts);
    assert.throws(() => 이관.run(['--켜기', 'session-retro'], f.opts), (e) => e.code === 'ENABLE_REFUSED' && /원복 상태/.test(e.message) && /앱 예약이 아직 살아 있음/.test(e.message));
    assert.ok(fs.existsSync(path.join(f.stateDir, 'disabled-session-retro.flag')), '거절하면 수동 정지 파일도 그대로');
    // 다시 이관하면 restored만 지워지고 수동 정지는 남는다 → 이제 켤 수 있다
    const again = 이관.run(['--실행'], { ...f.opts, now: new Date('2026-12-06T12:00:00Z') });
    assert.deepEqual(again.stillDisabled, ['session-retro']);
    이관.run(['--켜기', 'session-retro'], f.opts);
    assert.equal(fs.existsSync(path.join(f.stateDir, 'disabled-session-retro.flag')), false);
    // 앱만 살아 있어도 거절
    이관.run(['--끄기', 'synk-daily-threads'], f.opts);
    f.writeApp('synk-daily-threads');
    assert.throws(() => 이관.run(['--켜기', 'synk-daily-threads'], f.opts), /앱 예약이 아직 살아 있음/);
  } finally { f.cleanup(); }
});

// ── 실행기: 드라이런 읽기 전용 · 앱 미정지 차단 · 시간 한도 · fail-closed 삭제 · 파이프 · 알림 ──

function snapshotTree(dir) {
  const out = {};
  const walk = (d) => {
    let es;
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { out[path.relative(dir, p) + '/'] = ''; walk(p); } else out[path.relative(dir, p)] = fs.readFileSync(p).toString('base64');
    }
  };
  walk(dir);
  return out;
}

test('실행: 드라이런은 정지 · 지시문 오류 · 앱 미정지 · 잠금 바쁨 어느 분기에서도 상태 · 알림 · 폴더를 건드리지 않는다(GB12 · CB3)', async () => {
  const f = fixture();
  try {
    const sent = [];
    const run = (id, extra = {}) => f.run(id, { dryRun: true, notifyImpl: async (t) => { sent.push(t); return { ok: true }; }, ...extra });
    // 상태 폴더가 아예 없을 때 — NOT_MIGRATED · STUB_OR_MISSING도 폴더를 만들지 않는다
    f.writeApp('session-retro');
    let r = await run('session-retro');
    assert.equal(r.status, 'not_migrated');
    assert.equal(r.dryRun, true);
    assert.equal(r.exitCode, 2);
    r = await run('synk-daily-lab');
    assert.equal(r.status, 'stub_or_missing');
    assert.equal(fs.existsSync(f.stateDir), false, '상태 폴더조차 만들지 않는다');
    // 정본이 있는 상태에서 분기마다 스냅숏이 같다
    f.writeSkill('session-retro');
    f.writeSkill('synk-daily-threads', C.makeStoppedStub({ id: 'synk-daily-threads', targetDesc: 'x', migratedAt: 'y' }));
    const snap = () => snapshotTree(f.stateDir);
    const before = snap();
    r = await run('session-retro');
    assert.equal(r.status, 'app_not_stopped', '앱 예약이 원본이면 드라이런도 차단으로 보인다');
    r = await run('synk-daily-threads');
    assert.equal(r.status, 'stub_or_missing');
    assert.deepEqual(snap(), before, '지시문 오류 · 앱 미정지 분기도 아무것도 쓰지 않는다');
    fs.writeFileSync(path.join(f.stateDir, 'restored-session-retro.flag'), 'restored x\n');
    fs.writeFileSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag'), 'disabled x\n');
    const before2 = snap();
    r = await run('session-retro');
    assert.equal(r.status, 'disabled');
    assert.equal(r.flag, 'restored-session-retro.flag');
    r = await run('synk-daily-threads');
    assert.equal(r.status, 'disabled');
    assert.deepEqual(snap(), before2);
    fs.rmSync(path.join(f.stateDir, 'restored-session-retro.flag'));
    fs.rmSync(path.join(f.stateDir, 'disabled-synk-daily-threads.flag'));
    // 잠금 바쁨 — 잠금 파일이 이미 있을 때만 잠가 본다
    fs.rmSync(path.join(f.appTasksDir, 'session-retro'), { recursive: true });
    const lock = OS잠금(path.join(f.stateDir, 'locks', 'task-session-retro.lock.sqlite'));
    const withLock = snap();
    try {
      r = await run('session-retro');
      assert.equal(r.status, 'skipped_busy');
      assert.equal(r.dryRun, true);
    } finally { lock.풀기(); }
    assert.deepEqual(Object.keys(snap()).sort(), Object.keys(withLock).sort());
    r = await run('session-retro');
    assert.equal(r.status, 'dry_run');
    assert.equal(r.plan.taskLock, 'acquired');
    assert.equal(r.plan.outerLimitMin, 130 + 60);
    assert.equal(fs.existsSync(path.join(f.stateDir, 'state.json')), false, '어느 분기에서도 state.json을 쓰지 않는다');
    assert.equal(sent.length, 0);
  } finally { f.cleanup(); }
});

test('실행: 정본이 멀쩡해도 앱 예약 SKILL.md가 스텁이 아니면 APP_NOT_STOPPED, 읽기 오류면 APP_READ_ERROR로 워커를 띄우지 않는다(GB3)', async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    const args = f.out('args.json');
    f.writeApp('session-retro');
    let r = await f.run('session-retro', { workDir: f.ext, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'app_not_stopped');
    assert.equal(r.error, 'APP_NOT_STOPPED');
    assert.equal(r.exitCode, 2);
    assert.equal(fs.existsSync(args), false, '앱과 이중 실행하지 않는다');
    assert.equal(C.readState(f.stateDir).tasks['session-retro'].lastStatus, 'app_not_stopped');
    // 읽기 오류(SKILL.md가 폴더)
    fs.rmSync(path.join(f.appTasksDir, 'session-retro'), { recursive: true });
    fs.mkdirSync(path.join(f.appTasksDir, 'session-retro', 'SKILL.md'), { recursive: true });
    r = await f.run('session-retro', { workDir: f.ext, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'app_read_error');
    assert.equal(fs.existsSync(args), false);
    // 스텁이면 돈다 · 없어도 돈다
    fs.rmSync(path.join(f.appTasksDir, 'session-retro'), { recursive: true });
    f.writeApp('session-retro', C.makeStoppedStub({ id: 'session-retro', targetDesc: 'x', migratedAt: 'y' }));
    r = await f.run('session-retro', { workDir: f.ext, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    fs.rmSync(path.join(f.appTasksDir, 'session-retro'), { recursive: true });
    r = await f.run('session-retro', { workDir: f.ext });
    assert.equal(r.status, 'ok');
    // 정본 읽기 오류
    fs.rmSync(path.join(f.stateDir, 'skills', 'session-retro'), { recursive: true });
    fs.mkdirSync(path.join(f.stateDir, 'skills', 'session-retro', 'SKILL.md'), { recursive: true });
    r = await f.run('session-retro', { workDir: f.ext });
    assert.equal(r.status, 'read_error');
    assert.equal(r.exitCode, 2);
  } finally { f.cleanup(); }
});

test('실행: 절대 마감까지 정리 몫 + 1분이 안 남으면 워커를 띄우지 않고 skipped_budget_exhausted(종료 0)(GB13 · CB1)', async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    const args = f.out('args.json');
    const r = await f.run('session-retro', { workDir: f.ext, outerLimitMs: 14 * 60_000 + 30_000, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'skipped_budget_exhausted');
    assert.equal(r.exitCode, 0);
    assert.equal(fs.existsSync(args), false);
    assert.equal(C.readState(f.stateDir).tasks['session-retro'].consecutiveFailures, undefined, '실패로 세지 않는다');
    // 슬롯 기다림도 마감 안으로 묶인다 — 슬롯이 잡혀 있으면 45분이 아니라 곧바로 건너뛴다
    f.writeSkill('synk-daily-threads');
    const slot = OS잠금(path.join(f.stateDir, 'locks', 'group-browser-publish-slot-0.lock.sqlite'));
    const t0 = Date.now();
    let s;
    try { s = await f.run('synk-daily-threads', { workDir: f.ext, slotWaitMs: 60_000, outerLimitMs: 15 * 60_000 }); } finally { slot.풀기(); }
    assert.equal(s.status, 'skipped_slot_busy');
    assert.ok(Date.now() - t0 < 5000, '마감에 묶여 오래 기다리지 않는다');
  } finally { f.cleanup(); }
});

test('실행: 예약사본 끝이 JSON을 내지 않으면(null) 워크트리를 지우지 않는다(GB1 · GA3 · CA4)', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const r = await f.run('session-retro', { env: { FAKE_END_JSON: '' } });
    assert.ok(r.preservedWorktree && fs.existsSync(r.preservedWorktree));
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /"endOk":false/);
  } finally { f.cleanup(); }
});

test('실행: 지우기 직전 재확인에 새 파일이 보이면 남기고, git worktree remove는 --force 없이 불러 그 사이 생긴 파일도 지킨다(GB2 · CB2)', async () => {
  const { spawnSync } = require('node:child_process');
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const removes = [];
    // ① 재확인(status --porcelain=v1) 직전에 추적 안 된 파일이 생긴다 → 재확인이 잡는다
    const atRecheck = (cmd, args, opts) => {
      if (cmd === 'git' && args.includes('--porcelain=v1')) fs.writeFileSync(path.join(args[1], 'late.txt'), 'late');
      if (cmd === 'git' && args.includes('worktree') && args.includes('remove')) removes.push(args);
      return spawnSync(cmd, args, opts);
    };
    let r = await f.run('session-retro', { spawnSyncImpl: atRecheck });
    assert.ok(r.preservedWorktree && fs.existsSync(path.join(r.preservedWorktree, 'late.txt')));
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /지우기 직전 재확인/);
    assert.deepEqual(removes, [], '재확인에서 멈추면 remove를 부르지 않는다');
    // ② 재확인 뒤 remove 바로 직전에 생긴다 → --force가 없어 git이 거절한다
    const atRemove = (cmd, args, opts) => {
      if (cmd === 'git' && args.includes('worktree') && args.includes('remove')) {
        removes.push(args);
        fs.writeFileSync(path.join(args[args.length - 1], 'race.txt'), 'race');
      }
      return spawnSync(cmd, args, opts);
    };
    r = await f.run('session-retro', { spawnSyncImpl: atRemove });
    assert.equal(removes.length, 1);
    assert.ok(!removes[0].includes('--force'), '--force를 쓰지 않는다');
    assert.ok(r.preservedWorktree && fs.existsSync(path.join(r.preservedWorktree, 'race.txt')), 'git이 거절해 파일이 남는다');
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /worktree remove 실패/);
    // ③ 무시된(.tmp) 파일만 있으면 --force 없이도 지운다
    r = await f.run('session-retro', { env: { FAKE_MODE: 'tmpvideo' } });
    assert.equal(r.preservedWorktree, null);
  } finally { f.cleanup(); }
});

test('실행: 워커는 끝났는데 손자가 출력 파이프를 쥐고 있어도 정한 시간 뒤 파이프를 끊고 끝난다(CB8)', async () => {
  const f = fixture();
  let kidPid = null;
  try {
    f.writeSkill('session-retro');
    const pidFile = f.out('orphan.pid');
    const t0 = Date.now();
    const r = await f.run('session-retro', { workDir: f.ext, closeGraceMs: 300, env: { FAKE_MODE: 'orphanpipe', FAKE_KID_PID: pidFile } });
    kidPid = Number(fs.readFileSync(pidFile, 'utf8'));
    assert.equal(r.status, 'ok');
    assert.equal(r.exitCode, 0);
    assert.ok(Date.now() - t0 < 15_000, '손자가 20초 자도 기다리지 않는다');
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /출력 파이프가/);
  } finally {
    if (kidPid) { try { process.kill(kidPid, 'SIGKILL'); } catch { /* 이미 끝 */ } }
    f.cleanup();
  }
});

test('실행: 알림은 { ok: true }일 때만 성공 — undefined · {} · { ok: false }는 쿨다운을 쓰지 않고, 실패 회차는 lastFailAt을 남긴다(CA5 · CA1)', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-threads');
    let reply;
    const sent = [];
    const o = { workDir: f.ext, env: { FAKE_MODE: 'limit' }, notifyImpl: async (t) => { sent.push(t); return reply; } };
    for (const v of [undefined, {}, { ok: false }, { ok: 'yes' }, null]) {
      reply = v;
      const r = await f.run('synk-daily-threads', o);
      assert.equal(r.notified, false, JSON.stringify(v));
      assert.equal(C.readState(f.stateDir).tasks['synk-daily-threads'].lastAllLimitedAlertAt, undefined);
    }
    assert.equal(sent.length, 5);
    const t = C.readState(f.stateDir).tasks['synk-daily-threads'];
    assert.ok(t.lastFailAt);
    assert.equal(t.lastFailExitCode, 3);
    reply = { ok: true };
    const r = await f.run('synk-daily-threads', o);
    assert.equal(r.notified, true);
    assert.ok(C.readState(f.stateDir).tasks['synk-daily-threads'].lastAllLimitedAlertAt);
  } finally { f.cleanup(); }
});

test('아침 점검: 클로드 예약 — restored 정지는 끈 작업, 전부 한도는 36시간 안 실패만, 오래 안 돈 작업(GA4 · GA5 · CA1)', () => {
  const f = fixture();
  try {
    fs.mkdirSync(f.stateDir, { recursive: true });
    const file = path.join(f.stateDir, 'state.json');
    const 지금 = new Date('2026-12-06T09:00:00Z');
    const h = (n) => new Date(지금.getTime() - n * 3600_000).toISOString();
    fs.writeFileSync(file, JSON.stringify({ tasks: {
      // 하루 전 한도 소진 뒤 슬롯 건너뜀 — 여전히 한도 경보
      'synk-daily-threads': { lastExitCode: 0, lastStatus: 'skipped_slot_busy', consecutiveFailures: 1, lastFailExitCode: 3, lastFailAt: h(20), lastRunAt: h(1) },
      // 주간 작업이 5일 전 한도 — 이제 울리지 않는다
      'synk-tistory-pulse-solio-weekly': { lastExitCode: 3, consecutiveFailures: 1, lastFailExitCode: 3, lastFailAt: h(120), lastRunAt: h(120) },
      // 원복 정지 중 — 한도 · 연속 실패 · 미실행 모두 조용
      'session-retro': { lastExitCode: 1, consecutiveFailures: 4, lastFailAt: h(1), lastRunAt: h(100) },
      // 매일 작업이 60시간째 안 돎
      'synk-daily-lab': { lastExitCode: 0, consecutiveFailures: 0, lastRunAt: h(60) },
      // 주간 작업은 8일까지 기다린다
      'synk-friday-judgment': { lastExitCode: 0, consecutiveFailures: 0, lastRunAt: h(100) },
      // 주간 작업 9일
      'synk-monday-trend-scan-2': { lastExitCode: 0, consecutiveFailures: 0, lastRunAt: h(40) },
    } }));
    fs.writeFileSync(path.join(f.stateDir, 'restored-session-retro.flag'), 'restored x\n');
    const 문제 = 아침점검.클로드예약건강점검({ 상태파일: file, 지금 });
    const all = 문제.join('\n');
    assert.match(all, /synk-daily-threads: 구독 계정이 모두 한도/);
    assert.doesNotMatch(all, /synk-tistory-pulse-solio-weekly/);
    assert.doesNotMatch(all, /session-retro/);
    assert.match(all, /synk-daily-lab: 오래 안 돈 작업\(60시간째/);
    assert.doesNotMatch(all, /synk-friday-judgment/);
    assert.doesNotMatch(all, /synk-monday-trend-scan-2/);
    // 주간 작업도 8일을 넘으면
    const cat = { tasks: [{ id: 'synk-friday-judgment', mode: 'local-rotate', schedule: { type: 'weekly', days: ['Friday'], times: ['10:00'] } }] };
    fs.writeFileSync(file, JSON.stringify({ tasks: { 'synk-friday-judgment': { lastExitCode: 0, lastRunAt: h(200) } } }));
    assert.match(아침점검.클로드예약건강점검({ 상태파일: file, 지금, 목록: cat }).join('\n'), /synk-friday-judgment: 오래 안 돈 작업/);
    // 전체 정지 중이면 미실행은 알리지 않는다
    fs.writeFileSync(path.join(f.stateDir, 'disabled.flag'), '');
    assert.deepEqual(아침점검.클로드예약건강점검({ 상태파일: file, 지금, 목록: cat }), ['클로드 예약 자동 순환이 전체 정지(disabled.flag)되어 있음']);
  } finally { f.cleanup(); }
});

// ───────────────────────── 2026-12-07 실운영 장애: 워크트리 시간 초과 · 병렬 경합 · 누수 ─────────────────────────

const 실행 = require('../tools/클로드예약/실행.js');
const WT_LOCK = (f) => path.join(f.stateDir, 'locks', 'worktree-create.lock.sqlite');

/** 시험 저장소에 미디어 · 문서를 올린다(origin/master까지). */
function seedMedia(f) {
  const files = {
    'docs/캐릭터/몽글/a.png': 'p', 'docs/캐릭터/설명.md': 'm', 'docs/홍보물/b.pdf': 'b',
    'docs/마케팅/편1/소리.wav': 'w', 'docs/마케팅/편1/큰.WAV': 'W', 'docs/마케팅/편1/컷.jpg': 'j', 'docs/마케팅/편1/기획.md': '기획',
    'tools/lib/x.js': 'x',
  };
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(f.mainRepo, rel)), { recursive: true });
    fs.writeFileSync(path.join(f.mainRepo, rel), body);
  }
  git(f.mainRepo, 'add', '-A');
  git(f.mainRepo, 'commit', '-q', '-m', 'media');
  git(f.mainRepo, 'push', '-q', 'origin', 'master');
  git(f.mainRepo, 'fetch', '-q', 'origin');
}

/** 진짜 git을 부르되 명령을 적어 두고, hook이 값을 주면 그것을 결과로 쓴다. */
function recordingSpawnSync(hook = () => undefined) {
  const real = require('node:child_process').spawnSync;
  const calls = [];
  const fn = (cmd, a, o) => {
    const c = { cmd, args: a, opts: o, at: Date.now() };
    calls.push(c);
    const fake = hook(cmd, a, o, c);
    if (fake !== undefined) return fake;
    return real(cmd, a, o);
  };
  fn.calls = calls;
  fn.find = (pred) => calls.filter((c) => c.cmd === 'git' && pred(c.args));
  return fn;
}
const isAdd = (a) => a[2] === 'worktree' && a[3] === 'add';
const gitConfigGet = (cwd, ...a) => { try { return git(cwd, 'config', ...a); } catch { return ''; } };

test('워크트리: light는 --no-checkout + sparse-checkout + checkout HEAD로 미디어를 풀지 않고 본 저장소 설정을 오염시키지 않는다 · full은 다 푼다', async () => {
  const f = fixture({ withGit: true });
  try {
    seedMedia(f);
    for (const id of ['session-retro', 'synk-daily-lab']) f.writeSkill(id);
    const ls = f.out('ls.json');
    const spy = recordingSpawnSync();
    let r = await f.run('session-retro', { spawnSyncImpl: spy, env: { FAKE_LS_OUT: ls, FAKE_LIGHT_OUT: f.out('light.txt') } });
    assert.equal(r.status, 'ok');
    const adds = spy.find(isAdd);
    assert.equal(adds.length, 1);
    assert.ok(adds[0].args.includes('--no-checkout'), 'light는 --no-checkout으로 만든다');
    const sparse = spy.find((a) => a[2] === 'sparse-checkout');
    assert.equal(sparse.length, 1);
    assert.deepEqual(sparse[0].args.slice(2), ['sparse-checkout', 'set', '--no-cone', '--stdin']);
    assert.equal(sparse[0].opts.input, `${실행.buildLightSparsePatterns().join('\n')}\n`, '무늬는 stdin으로 넘긴다');
    assert.equal(spy.find((a) => a[2] === 'checkout' && a[3] === 'HEAD').length, 1);
    assert.match(fs.readFileSync(f.out('light.txt'), 'utf8'), /가볍게 --실행/, '가볍게 호출은 그대로');
    const files = JSON.parse(fs.readFileSync(ls, 'utf8'));
    assert.ok(!files.some((p) => p.startsWith('docs/캐릭터/')), `docs/캐릭터는 풀지 않는다: ${files}`);
    assert.ok(!files.some((p) => p.startsWith('docs/홍보물/')));
    assert.ok(!files.some((p) => /^docs\/마케팅\/.*\.(wav|jpg)$/i.test(p)), `docs/마케팅 미디어(대소문자 무시)는 풀지 않는다: ${files}`);
    assert.ok(files.includes('docs/마케팅/편1/기획.md'));
    assert.ok(files.includes('tools/lib/x.js'));
    assert.ok(files.includes('tools/예약사본.js'));
    assert.equal(r.preservedWorktree, null, 'sparse 워크트리도 깨끗하면 지운다');
    assert.equal(gitConfigGet(f.mainRepo, '--get', 'core.sparseCheckout'), '', '본 저장소 core.sparseCheckout은 그대로');
    assert.equal(gitConfigGet(f.mainRepo, '--bool', '--get', 'extensions.worktreeConfig'), 'true');
    assert.equal(fs.existsSync(path.join(f.mainRepo, '.git', 'info', 'sparse-checkout')), false);
    assert.ok(fs.existsSync(path.join(f.mainRepo, 'docs', '캐릭터', '몽글', 'a.png')), '본 저장소 파일은 그대로');

    // full은 미디어까지 다 푼다
    fs.rmSync(ls);
    const spy2 = recordingSpawnSync();
    r = await f.run('synk-daily-lab', { spawnSyncImpl: spy2, env: { FAKE_LS_OUT: ls } });
    assert.equal(r.status, 'ok');
    const add2 = spy2.find(isAdd);
    assert.equal(add2.length, 1);
    assert.ok(!add2[0].args.includes('--no-checkout'));
    assert.equal(spy2.find((a) => a[2] === 'sparse-checkout').length, 0);
    const all = JSON.parse(fs.readFileSync(ls, 'utf8'));
    for (const p of ['docs/캐릭터/몽글/a.png', 'docs/홍보물/b.pdf', 'docs/마케팅/편1/소리.wav', 'docs/마케팅/편1/큰.WAV', 'docs/마케팅/편1/기획.md']) assert.ok(all.includes(p), p);
  } finally { f.cleanup(); }
});

test('워크트리: extensions.worktreeConfig를 켤 수 없으면 공유 설정을 건드리지 않고 일반 worktree add로 간다', async () => {
  const f = fixture({ withGit: true });
  try {
    seedMedia(f);
    f.writeSkill('session-retro');
    const ls = f.out('ls.json');
    const spy = recordingSpawnSync((cmd, a) => (cmd === 'git' && a[2] === 'config' && a.includes('extensions.worktreeConfig')
      ? { status: a.includes('--get') ? 1 : 255, stdout: '', stderr: 'locked' } : undefined));
    const r = await f.run('session-retro', { spawnSyncImpl: spy, env: { FAKE_LS_OUT: ls } });
    assert.equal(r.status, 'ok');
    assert.ok(!spy.find(isAdd)[0].args.includes('--no-checkout'));
    assert.equal(spy.find((a) => a[2] === 'sparse-checkout').length, 0);
    assert.ok(JSON.parse(fs.readFileSync(ls, 'utf8')).includes('docs/캐릭터/몽글/a.png'));
    assert.equal(gitConfigGet(f.mainRepo, '--get', 'core.sparseCheckout'), '');
  } finally { f.cleanup(); }
});

test('워크트리: 체크아웃이 실패하면 반쯤 만든 폴더 · 가지를 지우고 worktree_failed(light · full)', async () => {
  const f = fixture({ withGit: true });
  try {
    for (const id of ['session-retro', 'synk-daily-lab']) f.writeSkill(id);
    const args = f.out('args.json');
    // light: --no-checkout까지는 진짜로 만들고 checkout HEAD가 시간 초과로 잘린 것처럼 돌려준다
    let spy = recordingSpawnSync((cmd, a) => (cmd === 'git' && a[2] === 'checkout' && a[3] === 'HEAD'
      ? { status: null, stdout: '', stderr: '', error: Object.assign(new Error('spawnSync git ETIMEDOUT'), { code: 'ETIMEDOUT' }) } : undefined));
    let r = await f.run('session-retro', { spawnSyncImpl: spy, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'worktree_failed');
    assert.equal(r.exitCode, 1);
    assert.equal(fs.existsSync(args), false, '워커를 띄우지 않는다');
    assert.deepEqual(fs.readdirSync(f.wtRoot), [], '반쪽 폴더를 남기지 않는다');
    assert.equal(git(f.mainRepo, 'branch', '--list', 'wsched/*'), '', '반쪽 가지를 남기지 않는다');
    assert.ok(!git(f.mainRepo, 'worktree', 'list').includes('wsched-'));
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /반쪽 워크트리 정리: 폴더 지움 · 가지 지움/);

    // full: worktree add가 진짜로 일부를 만든 뒤 비0(시간 초과)으로 끝난 상황
    const real = require('node:child_process').spawnSync;
    spy = recordingSpawnSync((cmd, a, o) => {
      if (cmd === 'git' && isAdd(a)) { real(cmd, a, o); return { status: null, stdout: '', stderr: 'killed', error: Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }) }; }
      return undefined;
    });
    r = await f.run('synk-daily-lab', { spawnSyncImpl: spy, env: { FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'worktree_failed');
    assert.deepEqual(fs.readdirSync(f.wtRoot), []);
    assert.equal(git(f.mainRepo, 'branch', '--list', 'wsched/*'), '');
    assert.ok(spy.find((a) => a[2] === 'worktree' && a[3] === 'remove' && a[4] === '--force' && a[5] === '--force').length >= 1);
  } finally { f.cleanup(); }
});

test('워크트리: cleanupFailedWorktree는 등록 안 된 반쪽 폴더도 지우고, 이전부터 있던 폴더 · 가지와 경계 밖 경로는 건드리지 않는다(fail-closed)', () => {
  const f = fixture({ withGit: true });
  try {
    const env = { ...process.env, ...GIT_ENV };
    const base = { mainRepo: f.mainRepo, wtRoot: f.wtRoot, env, spawnSyncImpl: require('node:child_process').spawnSync };
    fs.mkdirSync(f.wtRoot, { recursive: true });
    // 1) git에 등록되지 않은 반쪽 폴더 + 가지 → 둘 다 지운다
    const half = { dir: path.join(f.wtRoot, 'wsched-x-half'), branch: 'wsched/x-half' };
    fs.mkdirSync(path.join(half.dir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(half.dir, 'docs', 'a.txt'), 'a');
    git(f.mainRepo, 'branch', half.branch, 'master');
    let out = 실행.cleanupFailedWorktree({ ...base, wt: half, existedBefore: false, branchTakenBefore: false });
    assert.equal(out.dirRemoved, true);
    assert.equal(out.branchRemoved, true);
    assert.equal(fs.existsSync(half.dir), false);
    assert.equal(git(f.mainRepo, 'branch', '--list', half.branch), '');

    // 2) 등록된 워크트리(미커밋 변경 있음) → --force로 지운다
    const reg = { dir: path.join(f.wtRoot, 'wsched-x-reg'), branch: 'wsched/x-reg' };
    git(f.mainRepo, 'worktree', 'add', '-q', '-b', reg.branch, reg.dir, 'master');
    fs.writeFileSync(path.join(reg.dir, 'new.txt'), 'n');
    out = 실행.cleanupFailedWorktree({ ...base, wt: reg, existedBefore: false, branchTakenBefore: false });
    assert.equal(fs.existsSync(reg.dir), false);
    assert.equal(git(f.mainRepo, 'branch', '--list', reg.branch), '');
    assert.ok(!git(f.mainRepo, 'worktree', 'list').includes('wsched-x-reg'));

    // 2-1) 끊긴 worktree add가 남긴 locked(initializing) 표지가 있어도 지운다(--force --force · unlock 뒤 prune)
    const locked = { dir: path.join(f.wtRoot, 'wsched-x-locked'), branch: 'wsched/x-locked' };
    git(f.mainRepo, 'worktree', 'add', '-q', '-b', locked.branch, locked.dir, 'master');
    fs.writeFileSync(path.join(f.mainRepo, '.git', 'worktrees', 'wsched-x-locked', 'locked'), 'initializing\n');
    out = 실행.cleanupFailedWorktree({ ...base, wt: locked, existedBefore: false, branchTakenBefore: false });
    assert.equal(out.dirRemoved, true);
    assert.equal(out.branchRemoved, true);
    assert.equal(git(f.mainRepo, 'branch', '--list', locked.branch), '');
    assert.ok(!git(f.mainRepo, 'worktree', 'list').includes('wsched-x-locked'));
    // 폴더는 이미 사라지고 잠긴 등록만 남은 경우
    const ghost = { dir: path.join(f.wtRoot, 'wsched-x-ghost'), branch: 'wsched/x-ghost' };
    git(f.mainRepo, 'worktree', 'add', '-q', '-b', ghost.branch, ghost.dir, 'master');
    fs.writeFileSync(path.join(f.mainRepo, '.git', 'worktrees', 'wsched-x-ghost', 'locked'), 'initializing\n');
    fs.rmSync(ghost.dir, { recursive: true, force: true });
    out = 실행.cleanupFailedWorktree({ ...base, wt: ghost, existedBefore: false, branchTakenBefore: false });
    assert.equal(out.branchRemoved, true);
    assert.ok(!git(f.mainRepo, 'worktree', 'list').includes('wsched-x-ghost'));

    // 3) 이전부터 있던 폴더 · 가지 → 하나도 건드리지 않는다
    const keep = { dir: path.join(f.wtRoot, 'wsched-x-keep'), branch: 'wsched/x-keep' };
    git(f.mainRepo, 'worktree', 'add', '-q', '-b', keep.branch, keep.dir, 'master');
    fs.writeFileSync(path.join(keep.dir, 'result.mp4'), 'v');
    out = 실행.cleanupFailedWorktree({ ...base, wt: keep, existedBefore: true, branchTakenBefore: true });
    assert.equal(out.dirRemoved, false);
    assert.equal(out.branchRemoved, false);
    assert.ok(fs.existsSync(path.join(keep.dir, 'result.mp4')));
    assert.match(git(f.mainRepo, 'branch', '--list', keep.branch), /wsched\/x-keep/);
    assert.ok(git(f.mainRepo, 'worktree', 'list').includes('wsched-x-keep'));
    // 폴더만 새로 생겼고 가지는 이전 것 → 가지만 남긴다
    const mixed = { dir: path.join(f.wtRoot, 'wsched-x-mixed'), branch: keep.branch };
    fs.mkdirSync(mixed.dir);
    out = 실행.cleanupFailedWorktree({ ...base, wt: mixed, existedBefore: false, branchTakenBefore: true });
    assert.equal(fs.existsSync(mixed.dir), false);
    assert.match(git(f.mainRepo, 'branch', '--list', keep.branch), /wsched\/x-keep/);

    // 4) 경계 밖 · 이름이 wsched-가 아님 · wsched/가 아닌 가지 → 건드리지 않는다
    const outside = { dir: path.join(f.dir, 'wsched-outside'), branch: 'master' };
    fs.mkdirSync(outside.dir);
    out = 실행.cleanupFailedWorktree({ ...base, wt: outside, existedBefore: false, branchTakenBefore: false });
    assert.ok(fs.existsSync(outside.dir));
    assert.equal(git(f.mainRepo, 'rev-parse', '--abbrev-ref', 'HEAD'), 'master');
    assert.match(git(f.mainRepo, 'branch', '--list', 'master'), /master/);
    const badName = { dir: path.join(f.wtRoot, 'other'), branch: 'wsched/x-bad' };
    fs.mkdirSync(badName.dir);
    실행.cleanupFailedWorktree({ ...base, wt: badName, existedBefore: false, branchTakenBefore: false });
    assert.ok(fs.existsSync(badName.dir));

    // 5) 링크면 따라가 지우지 않는다
    if (process.platform !== 'win32') {
      const target = path.join(f.dir, 'precious');
      fs.mkdirSync(target);
      fs.writeFileSync(path.join(target, 'a.mp4'), 'v');
      const link = { dir: path.join(f.wtRoot, 'wsched-x-link'), branch: 'wsched/x-link' };
      fs.symlinkSync(target, link.dir, 'dir');
      out = 실행.cleanupFailedWorktree({ ...base, wt: link, existedBefore: false, branchTakenBefore: false });
      assert.equal(out.dirRemoved, false);
      assert.ok(fs.existsSync(path.join(target, 'a.mp4')));
    }
  } finally { f.cleanup(); }
});

test('워크트리: 이름이 50번 모두 겹치면 기존 폴더 · 가지를 건드리지 않고 worktree_failed', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const spy = recordingSpawnSync((cmd, a) => (cmd === 'git' && a[2] === 'show-ref' ? { status: 0, stdout: '', stderr: '' } : undefined));
    const r = await f.run('session-retro', { spawnSyncImpl: spy, env: { FAKE_ARGS_OUT: f.out('args.json') } });
    assert.equal(r.status, 'worktree_failed');
    assert.equal(spy.find((a) => a[2] === 'show-ref').length, 50);
    assert.equal(spy.find(isAdd).length, 0, 'worktree add를 부르지 않는다');
    assert.equal(spy.find((a) => (a[2] === 'worktree' && (a[3] === 'remove' || a[3] === 'prune')) || a[2] === 'branch').length, 0, '정리도 하지 않는다');
  } finally { f.cleanup(); }
});

test('워크트리: worktree-create.lock.sqlite가 생성을 차례로 돌리고 워커 전에 풀며, 대기 중 정지 파일이면 disabled · 예산이 바닥나면 skipped_budget_exhausted', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    // 1) 잠금이 풀린 뒤에야 fetch · worktree add를 부르고, 워커가 뜰 때는 잠금이 이미 풀려 있다
    let held = OS잠금(WT_LOCK(f));
    assert.ok(!held.busy);
    let releasedAt = 0;
    setTimeout(() => { releasedAt = Date.now(); held.풀기(); }, 300);
    const spy = recordingSpawnSync();
    let lockFreeAtWorker = null;
    const realSpawn = require('node:child_process').spawn;
    const spawnImpl = (...a) => {
      const l = OS잠금(WT_LOCK(f));
      lockFreeAtWorker = !l.busy;
      if (!l.busy) l.풀기();
      return realSpawn(...a);
    };
    let r = await f.run('session-retro', { spawnSyncImpl: spy, spawnImpl, worktreeLockPollMs: 20, env: { FAKE_ARGS_OUT: f.out('args.json') } });
    assert.equal(r.status, 'ok');
    assert.ok(releasedAt > 0);
    const fetchCall = spy.find((a) => a[2] === 'fetch')[0];
    assert.ok(fetchCall.at >= releasedAt, 'fetch는 잠금이 풀린 뒤');
    assert.ok(spy.find(isAdd)[0].at >= releasedAt, 'worktree add는 잠금이 풀린 뒤');
    assert.equal(lockFreeAtWorker, true, '워커를 띄울 때 생성 잠금을 쥐고 있지 않다');

    // 2) 잠금을 기다리는 사이 정지 파일이 생기면 워크트리를 만들지 않고 disabled
    held = OS잠금(WT_LOCK(f));
    const flagFile = path.join(f.stateDir, 'disabled-session-retro.flag');
    setTimeout(() => { fs.writeFileSync(flagFile, 'x'); held.풀기(); }, 150);
    const spy2 = recordingSpawnSync();
    r = await f.run('session-retro', { spawnSyncImpl: spy2, worktreeLockPollMs: 20, env: { FAKE_ARGS_OUT: f.out('args2.json') } });
    assert.equal(r.status, 'disabled');
    assert.equal(r.flag, 'disabled-session-retro.flag');
    assert.equal(spy2.find(isAdd).length, 0);
    assert.equal(spy2.find((a) => a[2] === 'fetch').length, 0);
    assert.equal(fs.existsSync(f.out('args2.json')), false);
    assert.deepEqual(fs.readdirSync(f.wtRoot), []);
    const free = OS잠금(WT_LOCK(f));
    assert.ok(!free.busy, 'disabled로 끝나도 잠금을 푼다');
    free.풀기();
    fs.rmSync(flagFile);

    // 3) 잠금을 기다리다 절대 마감 예산이 바닥나면 skipped_budget_exhausted(잠금 대기는 마감에 묶인다)
    held = OS잠금(WT_LOCK(f));
    const spy3 = recordingSpawnSync();
    const t0 = Date.now();
    try {
      r = await f.run('session-retro', { spawnSyncImpl: spy3, worktreeLockPollMs: 20, outerLimitMs: 15 * 60_000 + 1500, env: { FAKE_ARGS_OUT: f.out('args3.json') } });
    } finally { held.풀기(); }
    assert.equal(r.status, 'skipped_budget_exhausted', fs.readFileSync(r.logFile, 'utf8'));
    assert.equal(r.exitCode, 0);
    assert.ok(Date.now() - t0 < 10_000, '25분이 아니라 마감까지만 기다린다');
    assert.equal(spy3.find(isAdd).length, 0);
    assert.equal(fs.existsSync(f.out('args3.json')), false);
    assert.equal(C.readState(f.stateDir).tasks['session-retro'].consecutiveFailures || 0, 0, '실패로 세지 않는다');
    // 시작부터 예산이 없으면 잠금도 잡지 않고 끝낸다
    r = await f.run('session-retro', { spawnSyncImpl: spy3, outerLimitMs: 14 * 60_000 + 30_000 });
    assert.equal(r.status, 'skipped_budget_exhausted');
    assert.equal(spy3.find(isAdd).length, 0);

    // 4) 대기 한도를 넘겨도 마감 예산이 넉넉하면 잠금 없이 진행한다(교착 방지)
    held = OS잠금(WT_LOCK(f));
    try {
      r = await f.run('session-retro', { worktreeLockWaitMs: 100, worktreeLockPollMs: 20, env: { FAKE_ARGS_OUT: f.out('args4.json') } });
    } finally { held.풀기(); }
    assert.equal(r.status, 'ok');
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /\[실행기\] 워크트리 생성 잠금 대기 한도 초과 — 잠금 없이 진행/);
  } finally { f.cleanup(); }
});

test('실행: 워커 앞뒤 단계는 마감까지 시간이 남으면 평소 몫의 여섯 배까지 기다리고, 정리 몫만 남으면 평소 몫을 쓴다(12-25)', async () => {
  const { stepLimitMs } = 실행;
  assert.equal(stepLimitMs(300_000, 90 * 60_000), 1_800_000, '정말 멈춘 것은 여섯 배에서 끊는다');
  assert.equal(stepLimitMs(300_000, 60_000), 360_000);
  assert.equal(stepLimitMs(300_000, 0), 300_000);
  assert.equal(stepLimitMs(300_000, -90_000), 300_000, '마감이 가까워도 평소 몫은 준다');
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    // 워커를 띄우는 순간 시계를 옮겨, 끝난 뒤 정리 몫(14분)을 빼고 남는 시간을 정한다.
    const 회차 = async (남는분) => {
      const outerLimitMs = 300 * 60_000, 시작 = Date.now();
      let 지금 = 시작;
      const spy = recordingSpawnSync();
      const r = await f.run('session-retro', { spawnSyncImpl: spy, outerLimitMs, nowImpl: () => 지금, env: { FAKE_MODE: 'pushed' },
        spawnImpl: (...a) => { 지금 = 시작 + outerLimitMs - (14 + 남는분) * 60_000; return require('node:child_process').spawn(...a); } });
      assert.equal(r.status, 'ok');
      assert.equal(r.preservedWorktree, null);
      const 한도 = (낱말) => spy.calls.filter((c) => c.args.includes(낱말)).map((c) => c.opts.timeout);
      assert.match(fs.readFileSync(r.logFile, 'utf8'), /예약사본 끝: 종료 0 · \d+초/);
      return { 가볍게: 한도('가볍게'), 들기: 한도('들기'), 끝: 한도('끝'), 지우기: 한도('remove'), 가지읽기: 한도('symbolic-ref').at(-1) };
    };
    assert.deepEqual(await 회차(100), { 가볍게: [540_000], 들기: [1_800_000], 끝: [1_800_000], 지우기: [1_800_000], 가지읽기: 90_000 });
    assert.deepEqual(await 회차(-5), { 가볍게: [540_000], 들기: [1_800_000], 끝: [300_000], 지우기: [300_000], 가지읽기: 15_000 });
  } finally { f.cleanup(); }
});

test('워크트리: 생성 한도는 30분이고 남은 마감 예산으로 줄어들며(바닥 60초) worktreeAddTimeoutMs로 바꿀 수 있다', async () => {
  assert.equal(실행.WORKTREE_ADD_TIMEOUT_MS, 1_800_000);
  assert.equal(실행.WORKTREE_LOCK_WAIT_MS, 25 * 60_000);
  const f = fixture({ withGit: true });
  try {
    for (const id of ['session-retro', 'synk-daily-lab']) f.writeSkill(id);
    const timeoutOf = (spy, pred) => spy.find(pred)[0].opts.timeout;
    const isCo = (a) => a[2] === 'checkout' && a[3] === 'HEAD';
    // 마감이 넉넉하면 30분
    let spy = recordingSpawnSync();
    await f.run('synk-daily-lab', { spawnSyncImpl: spy, outerLimitMs: 300 * 60_000 });
    assert.equal(timeoutOf(spy, isAdd), 1_800_000);
    f.writeSkill('synk-daily-publish');
    spy = recordingSpawnSync();
    await f.run('synk-daily-publish', { skipL0: true, spawnSyncImpl: spy, outerLimitMs: 210 * 60_000 });
    assert.equal(timeoutOf(spy, isAdd), 45 * 60_000);
    spy = recordingSpawnSync();
    await f.run('synk-daily-publish', { skipL0: true, spawnSyncImpl: spy, outerLimitMs: 50 * 60_000 });
    assert.ok(timeoutOf(spy, isAdd) > 0 && timeoutOf(spy, isAdd) <= 5 * 60_000);
    spy = recordingSpawnSync();
    await f.run('session-retro', { spawnSyncImpl: spy, outerLimitMs: 300 * 60_000 });
    assert.equal(timeoutOf(spy, isCo), 1_800_000, 'light checkout HEAD도 30분');
    assert.equal(timeoutOf(spy, isAdd), 120_000, 'light --no-checkout은 2분');
    // 마감이 50분이면 50 - 30 - 14 - 1 = 5분 안쪽
    spy = recordingSpawnSync();
    await f.run('synk-daily-lab', { spawnSyncImpl: spy, outerLimitMs: 50 * 60_000 });
    let t = timeoutOf(spy, isAdd);
    assert.ok(t <= 5 * 60_000 && t > 4 * 60_000, String(t));
    spy = recordingSpawnSync();
    await f.run('session-retro', { spawnSyncImpl: spy, outerLimitMs: 50 * 60_000 });
    t = timeoutOf(spy, isCo);
    assert.ok(t <= 5 * 60_000 && t > 4 * 60_000, String(t));
    assert.equal(timeoutOf(spy, isAdd), 120_000);
    // 마감이 빠듯해도 바닥 60초
    spy = recordingSpawnSync();
    await f.run('synk-daily-lab', { spawnSyncImpl: spy, outerLimitMs: 45 * 60_000 + 5_000 });
    assert.equal(timeoutOf(spy, isAdd), 60_000);
    // 주입값이 있으면 그것
    spy = recordingSpawnSync();
    await f.run('session-retro', { spawnSyncImpl: spy, worktreeAddTimeoutMs: 45_000 });
    assert.equal(timeoutOf(spy, isCo), 45_000);
    assert.equal(timeoutOf(spy, isAdd), 45_000, '--no-checkout은 2분과 주입값 중 작은 쪽');
  } finally { f.cleanup(); }
});

test('워크트리: buildLightSparsePatterns는 git-publish-core 가볍게()와 같은 무늬', () => {
  const core = require('../tools/lib/git-publish-core.cjs');
  const p = 실행.buildLightSparsePatterns();
  assert.equal(p[0], '/*');
  for (const d of core.가볍게뺄) assert.ok(p.includes(`!/${d}/`), d);
  assert.ok(p.includes('!/docs/마케팅/**/*.[wW][aA][vV]'));
  assert.ok(p.includes('!/docs/마케팅/**/*.[mM][pP]4'));
  assert.equal(p.length, 1 + core.가볍게뺄.length + core.가볍게미디어.확장자.length);
});

test('[r4 병합 P1-5] 워크트리 생성 잠금을 기다리는 사이 공용 정지 파일(disabled-origin-build.flag)이 생기면 줄기 회차도 fetch · worktree add 없이 disabled로 끝난다', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('origin-build');
    const held = OS잠금(WT_LOCK(f));
    assert.ok(!held.busy);
    const flagFile = path.join(f.stateDir, 'disabled-origin-build.flag');
    setTimeout(() => { fs.writeFileSync(flagFile, 'manual\n'); held.풀기(); }, 150);
    const spy = recordingSpawnSync();
    const r = await f.run('origin-build-shift', { spawnSyncImpl: spy, worktreeLockPollMs: 20,
      env: { FAKE_ARGS_OUT: f.out('args-ob.json'), FAKE_BOARD_OUT: JSON.stringify({ 장: [{ id: 'x' }], 뺀것: [] }) } });
    assert.equal(r.status, 'disabled', JSON.stringify(r));
    assert.equal(r.flag, 'disabled-origin-build.flag');
    assert.equal(spy.find((a) => a[2] === 'fetch').length, 0, '정지 파일이 생겼는데 fetch를 불렀다');
    assert.equal(spy.find(isAdd).length, 0, '정지 파일이 생겼는데 워크트리를 만들었다');
    assert.equal(fs.existsSync(f.out('args-ob.json')), false);
    const free = OS잠금(WT_LOCK(f));
    assert.ok(!free.busy, 'disabled로 끝나도 잠금을 푼다');
    free.풀기();
  } finally { f.cleanup(); }
});

// ───────────────────────── 12-08 계정 임대 대기를 작업 예산에 맞춘다 ─────────────────────────

test('leaseWaitSecForBudget: 계정 자리는 작업 예산의 절반까지 기다린다(12-25)', () => {
  const { leaseWaitSecForBudget } = require('../tools/클로드예약/실행.js');
  assert.equal(leaseWaitSecForBudget(5400_000), 2700);
  // 12-25 06:40 회차: 예산 44분에서 11분 만에 그만뒀고 자리는 15분째에 났다.
  assert.equal(leaseWaitSecForBudget(44 * 60_000), 22 * 60);
  assert.equal(leaseWaitSecForBudget(300_000), 150);
  assert.equal(leaseWaitSecForBudget(0), 0);
  assert.equal(leaseWaitSecForBudget(-5000), 0);
  assert.equal(leaseWaitSecForBudget(undefined), 0);
});

test('workerEnvWithLeaseWait: 호출자가 정한 SYNK_OPUS_LEASE_WAIT_SEC · 시험 안(NODE_TEST_CONTEXT)은 덮지 않는다', () => {
  const { workerEnvWithLeaseWait } = require('../tools/클로드예약/실행.js');
  const 원래 = { KEEP: '1' };
  const 새 = workerEnvWithLeaseWait(원래, 5400_000);
  assert.equal(새.SYNK_OPUS_LEASE_WAIT_SEC, '2700');
  assert.equal(새.KEEP, '1');
  assert.equal(원래.SYNK_OPUS_LEASE_WAIT_SEC, undefined, '받은 env를 바꾸지 않는다');
  assert.equal(workerEnvWithLeaseWait({ SYNK_OPUS_LEASE_WAIT_SEC: '60' }, 5400_000).SYNK_OPUS_LEASE_WAIT_SEC, '60');
  assert.equal(workerEnvWithLeaseWait({ SYNK_OPUS_LEASE_WAIT_SEC: '0' }, 5400_000).SYNK_OPUS_LEASE_WAIT_SEC, '0');
  assert.equal(workerEnvWithLeaseWait({ NODE_TEST_CONTEXT: 'child-v8' }, 5400_000).SYNK_OPUS_LEASE_WAIT_SEC, undefined);
});

test('실행: 워커 env에 예산에 맞춘 SYNK_OPUS_LEASE_WAIT_SEC를 싣고, 이미 있으면 그대로 넘긴다', async () => {
  const f = fixture();
  try {
    f.writeSkill('session-retro');
    const realSpawn = require('node:child_process').spawn;
    const 본 = [];
    const spawnImpl = (cmd, args, opts) => { if (/오푸스워커/.test(String(args[0]))) 본.push(opts.env.SYNK_OPUS_LEASE_WAIT_SEC); return realSpawn(cmd, args, opts); };
    let r = await f.run('session-retro', { workDir: f.ext, spawnImpl, timeoutMs: 1800_000, env: { NODE_TEST_CONTEXT: '', SYNK_OPUS_LEASE_WAIT_SEC: '' } });
    assert.equal(r.status, 'ok');
    r = await f.run('session-retro', { workDir: f.ext, spawnImpl, timeoutMs: 1800_000, env: { NODE_TEST_CONTEXT: '', SYNK_OPUS_LEASE_WAIT_SEC: '42' } });
    assert.equal(r.status, 'ok');
    assert.deepEqual(본, ['900', '42']);
  } finally { f.cleanup(); }
});

test('GA3 workerEnvWithLeaseWait: Windows는 대소문자 무시로 기존 값 · NODE_TEST_CONTEXT를 보존하고, 빈 소문자 키는 대문자 단일 키로 바꾼다', () => {
  const { workerEnvWithLeaseWait } = require('../tools/클로드예약/실행.js');
  const 대기키들 = (e) => Object.keys(e).filter((k) => k.toUpperCase() === 'SYNK_OPUS_LEASE_WAIT_SEC');
  // 소문자 '0'이 있으면 그대로(대문자 2700을 덧붙여 덮지 않는다)
  const 원래 = { synk_opus_lease_wait_sec: '0', PATH: 'x' };
  const 보존 = workerEnvWithLeaseWait(원래, 5400_000, { platform: 'win32' });
  assert.equal(보존, 원래);
  assert.equal(보존.synk_opus_lease_wait_sec, '0');
  assert.deepEqual(대기키들(보존), ['synk_opus_lease_wait_sec'], '중복 키 없음');
  // 소문자 node_test_context도 시험 안으로 본다
  assert.deepEqual(대기키들(workerEnvWithLeaseWait({ node_test_context: 'child-v8' }, 5400_000, { platform: 'win32' })), []);
  // 빈 소문자 키만 있으면 지우고 대문자 하나만 넣는다
  const 빈것 = { synk_opus_lease_wait_sec: '', PATH: 'x' };
  const 바뀜 = workerEnvWithLeaseWait(빈것, 5400_000, { platform: 'win32' });
  assert.deepEqual(대기키들(바뀜), ['SYNK_OPUS_LEASE_WAIT_SEC']);
  assert.equal(바뀜.SYNK_OPUS_LEASE_WAIT_SEC, '2700');
  assert.equal(바뀜.PATH, 'x');
  assert.equal(빈것.synk_opus_lease_wait_sec, '', '원래 env는 건드리지 않는다');
  // POSIX는 예전처럼 대소문자를 가린다
  const posix = workerEnvWithLeaseWait({ synk_opus_lease_wait_sec: '0' }, 5400_000, { platform: 'linux' });
  assert.equal(posix.SYNK_OPUS_LEASE_WAIT_SEC, '2700');
  assert.equal(posix.synk_opus_lease_wait_sec, '0');
});

test('r2 GA3 workerEnvWithLeaseWait: Windows에서 빈 대문자 키와 소문자 \'0\'이 함께 있으면 \'0\' 대문자 단일 키로 정규화한다', () => {
  const { workerEnvWithLeaseWait } = require('../tools/클로드예약/실행.js');
  const 대기키들 = (e) => Object.keys(e).filter((k) => k.toUpperCase() === 'SYNK_OPUS_LEASE_WAIT_SEC');
  const 원래 = { SYNK_OPUS_LEASE_WAIT_SEC: '', synk_opus_lease_wait_sec: '0' };
  const 새 = workerEnvWithLeaseWait(원래, 5400_000, { platform: 'win32' });
  assert.deepEqual(새, { SYNK_OPUS_LEASE_WAIT_SEC: '0' });
  assert.deepEqual(대기키들(새), ['SYNK_OPUS_LEASE_WAIT_SEC'], '대소문자 중복 키 없음');
  assert.deepEqual(원래, { SYNK_OPUS_LEASE_WAIT_SEC: '', synk_opus_lease_wait_sec: '0' }, '원래 env는 건드리지 않는다');
  // 값 있는 키가 여럿이면 마지막 값 있는 키를 쓰고, 앞뒤 공백은 잘라낸다
  assert.deepEqual(workerEnvWithLeaseWait({ synk_opus_lease_wait_sec: ' 60 ', Synk_Opus_Lease_Wait_Sec: '', PATH: 'x' }, 5400_000, { platform: 'win32' }), { PATH: 'x', SYNK_OPUS_LEASE_WAIT_SEC: '60' });
  // 단일 키면 예전처럼 그대로
  const 하나 = { synk_opus_lease_wait_sec: '0' };
  assert.equal(workerEnvWithLeaseWait(하나, 5400_000, { platform: 'win32' }), 하나);
});

// ───────────────────────── 원격 결과 유실(12-12) ─────────────────────────
// 12-12 오리진 구현 세 회차가 원격 서버 끊김으로 결과를 모두 잃었는데도 「ok」로 적혀 아침 점검이 잡지 못했다.

test('원격 유실: 원격 줄기 회차는 보고 자리를 받고, 지시문을 보낸 원격 실행이 결과 없이 끝났으면 remote_failed로 적고 보고 파일을 지운다', async () => {
  const f = fixture();
  try {
    f.writeSkill('origin-build');
    const envOut = f.out('remote-env.json');
    const 중간 = path.join(f.dir, 'ck', 'c-1-aaaaaaaa-3');
    const 줄 = `${JSON.stringify({ ts: 't', exitCode: 1, dispatched: true, checkpoint: 중간, checkpointFiles: 4 })}\n`;
    const r = await f.run('origin-build-shift', { workDir: f.ext, skipPrecheck: true, env: { FAKE_REMOTE_ENV_OUT: envOut, FAKE_REMOTE_LINES: 줄 } });
    assert.equal(r.status, 'remote_failed');
    assert.equal(r.exitCode, 0, '지휘관 워커의 종료 코드는 그대로 둔다');
    const { report } = JSON.parse(fs.readFileSync(envOut, 'utf8'));
    assert.match(path.basename(report), /^remote-report-origin-build-shift-\d+-\d+\.jsonl$/);
    assert.equal(path.dirname(report), path.join(f.stateDir, 'tmp'));
    assert.equal(fs.existsSync(report), false, '보고 파일은 회차가 끝나면 지운다');
    const t = C.readState(f.stateDir).tasks['origin-build-shift'];
    assert.equal(t.lastStatus, 'remote_failed');
    assert.equal(t.consecutiveFailures, 1);
    assert.deepEqual({ ...t.lastRemoteLost, at: 'x' }, { at: 'x', exitCode: 1, checkpoint: 중간, checkpointFiles: 4 });
    const log = fs.readFileSync(t.lastLogFile, 'utf8');
    assert.match(log, /원격 일꾼이 지시문을 받은 뒤 결과 없이 끝났다\(마지막 원격 종료 1 · 받아 둔 중간 결과 파일 4개: /);
    // 두 번째도 잃으면 연속 2회 — 아침 점검이 「원격 서버에 맡긴 일이 결과 없이 끊김」으로 알린다.
    await f.run('origin-build-shift', { workDir: f.ext, skipPrecheck: true, env: { FAKE_REMOTE_LINES: 줄 } });
    const 문제 = 아침점검.클로드예약건강점검({ 상태파일: path.join(f.stateDir, 'state.json'), 목록: null });
    assert.ok(문제.some((x) => /origin-build-shift: 2번 연속 실패\(원격 서버에 맡긴 일이 결과 없이 끊김 · 중간 결과 남음\)/.test(x)), JSON.stringify(문제));
  } finally { f.cleanup(); }
});

test('원격 유실: 뒤에 원격이 성공했거나 지시문을 보내지 못한 실행뿐이면 ok · 보고가 없으면 예전처럼 워커 종료 코드만 본다', async () => {
  const f = fixture();
  try {
    f.writeSkill('origin-build');
    const 줄들 = (...xs) => xs.map((x) => JSON.stringify(x)).join('\n') + '\n';
    let r = await f.run('origin-build-enter', { workDir: f.ext, skipPrecheck: true, env: { FAKE_REMOTE_LINES: 줄들({ exitCode: 1, dispatched: true }, { exitCode: 0, dispatched: true }) } });
    assert.equal(r.status, 'ok', '같은 회차에서 다시 맡겨 성공했다');
    r = await f.run('origin-build-enter', { workDir: f.ext, skipPrecheck: true, env: { FAKE_REMOTE_LINES: 줄들({ exitCode: 1, dispatched: false }) } });
    assert.equal(r.status, 'ok', '지시문을 보내기 전 실패는 원격이 일한 것이 아니다');
    r = await f.run('origin-build-enter', { workDir: f.ext, skipPrecheck: true, env: { FAKE_REMOTE_LINES: '깨진 줄\n' } });
    assert.equal(r.status, 'ok');
    r = await f.run('origin-build-enter', { workDir: f.ext, skipPrecheck: true });
    assert.equal(r.status, 'ok', '원격을 부르지 않은 회차');
    r = await f.run('origin-build-enter', { workDir: f.ext, skipPrecheck: true, env: { FAKE_MODE: 'fail', FAKE_REMOTE_LINES: 줄들({ exitCode: 1, dispatched: true }) } });
    assert.equal(r.status, 'failed', '워커가 실패했으면 그 실패가 먼저다');
  } finally { f.cleanup(); }
});

test('원격 유실: 원격 줄기가 아닌 예약은 보고 자리를 받지 않고, 부모가 준 값도 물려주지 않는다', async () => {
  const f = fixture();
  try {
    f.writeSkill('synk-daily-threads');
    const envOut = f.out('remote-env.json');
    const r = await f.run('synk-daily-threads', { workDir: f.ext, env: { FAKE_REMOTE_ENV_OUT: envOut, SYNK_SCHED_REMOTE_REPORT: path.join(f.dir, 'remote-report-x.jsonl') } });
    assert.equal(r.status, 'ok');
    assert.deepEqual(JSON.parse(fs.readFileSync(envOut, 'utf8')), { report: null });
  } finally { f.cleanup(); }
});

test('원격 유실: readRemoteReport와 알림 글', () => {
  const { readRemoteReport, alertText, FAIL_STATUSES } = require('../tools/클로드예약/실행.js');
  assert.equal(readRemoteReport(path.join(os.tmpdir(), `없음-${process.pid}.jsonl`)), null);
  const 읽기 = (글) => readRemoteReport('x', () => 글);
  assert.deepEqual(읽기(''), { dispatchedCount: 0, lost: false, last: null });
  assert.equal(읽기('{"exitCode":2,"dispatched":true}\n[1]\nnull\n{"exitCode":0,"dispatched":false}\n').lost, true);
  assert.equal(읽기('{"exitCode":0,"dispatched":true}\n').lost, false);
  assert.ok(FAIL_STATUSES.has('remote_failed'));
  assert.match(alertText('origin-build-shift', 'remote_failed', 0, 2, null), /원격 서버에 맡긴 일이 결과 없이 끊긴 회차가 2번 이어졌어요/);
  assert.match(alertText('x', 'failed', 1, 2, null), /2번 연속으로 실패했어요\(마지막 종료 코드 1\)/);
});

test('네온 구독은 복수 완료, 차단, 빈 답, 다른 모델, 한도 소진을 성공 처리하거나 재전송하지 않는다', async () => {
  const { run, subscriptionEnv } = require('../tools/클로드예약/lib/네온.js');
  const clean = subscriptionEnv({ OpenAI_API_Key: 'x', GOOGLE_API_KEY:'x', ANTHROPIC_API_KEY:'x', CODEX_API_KEY:'x', SYNK_OPUS_NO_CREDIT: '0' });
  assert.equal(Object.keys(clean).some(k => /API_KEY/i.test(k)), false);
  assert.equal(clean.SYNK_OPUS_NO_CREDIT, '1');
  assert.equal(clean.SYNK_OPUS_CREDIT_MODE, 'off');
  assert.equal(clean.SYNK_ORIGIN_REMOTE_ENABLED, '0');
  const f = fixture();
  try {
    const old = process.env.SYNK_AGY_SETTINGS;
    process.env.SYNK_AGY_SETTINGS = f.out('mock.json');
    try {
      let sends = 0, closes = 0;
      const check = (response, model = 'gemini-4-neon-high', extra = {}) => run({
        prompt: 'dummy', cwd: f.ext, budget: 5000, account: { 까닭:'시험', ...extra },
        receive: async o => {
          sends++;
          assert.equal(o.cwd, f.ext);
          assert.ok(o.args.includes('gemini-4-neon-high'));
          assert.equal(JSON.parse(o.input).message.content, 'dummy');
          return { init: {model}, result: {status:'SUCCESS', response}, 닫기: async () => { closes++; } };
        },
      });
      assert.equal(await check('보고\nSYNK_RESULT=done'), 0);
      assert.equal(await check('SYNK_RESULT=blocked'), 1);
      assert.equal(await check('SYNK_RESULT=blocked\nSYNK_RESULT=done'), 1);
      assert.equal(await check('SYNK_RESULT=done', 'wrong'), 1);
      await assert.rejects(check(''), /빈 답/);
      assert.equal(await check('', undefined, { 모두바닥:true }), 3);
      fs.writeFileSync(f.out('mock.json'), '{"useG1Credits":true}');
      await assert.rejects(check('SYNK_RESULT=done'), /Credits/);
      assert.equal(sends, 5);
      assert.equal(closes, sends);
    } finally {
      if (old === undefined) delete process.env.SYNK_AGY_SETTINGS;
      else process.env.SYNK_AGY_SETTINGS = old;
    }
  } finally { f.cleanup(); }
});

test('운영 목록의 네온 회차는 Claude 여유와 원격 호출 없이 기존 잠금과 지시문, 성공 판정을 쓴다', async () => {
  const f = fixture();
  try {
    const lib = path.join(f.codeRoot, 'tools', '클로드예약', 'lib');
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(path.join(lib, '네온.js'), `
      const fs = require('node:fs');
      const p = fs.readFileSync(process.argv[2], 'utf8');
      if (!p.includes('SYNK_RESULT=done') || !p.includes('GPT워커.js') || p.includes('12개 구독') ||
          process.env.SYNK_ORIGIN_REMOTE_ENABLED !== '0' || process.env.SYNK_OPUS_NO_CREDIT !== '1') process.exit(2);
      fs.writeFileSync(process.env.RESULT_FILE, p);
      process.exit(Number(process.env.CODE));
    `);
    const catalog = C.loadCatalog();
    for (const [id, code] of [['session-retro', 0], ['origin-build-shift', 3], ['origin-build-enter', 1], ['synk-path-refresh', 124]]) {
      f.writeSkill(C.skillIdOf(catalog.tasks.find(t => t.id === id)));
      const file = f.out(id + '.txt');
      const r = await f.run(id, { catalog, workDir: f.ext, skipPrecheck: true, env: { RESULT_FILE: file, CODE: String(code) } });
      assert.equal(r.exitCode, code, JSON.stringify(r));
      assert.equal(r.status, ({ 0: 'ok', 1: 'failed', 3: 'all_limited', 124: 'timeout' })[code]);
      assert.ok(fs.existsSync(file));
      if (id.startsWith('origin')) assert.match(fs.readFileSync(file,'utf8'), /SYNK_ORIGIN_REMOTE_ENABLED=0/);
    }
  } finally { f.cleanup(); }
});

test('네온이 완료를 보고해도 미커밋 결과가 있으면 실패를 기록하고 사본을 보존한다', async () => {
  const f = fixture({ withGit: true });
  try {
    f.writeSkill('session-retro');
    const lib = path.join(f.codeRoot, 'tools', '클로드예약', 'lib');
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(path.join(lib, '네온.js'), "require('fs').writeFileSync('unfinished.txt','keep')");
    const r = await f.run('session-retro', { catalog: C.loadCatalog() });
    assert.equal(r.status, 'failed', JSON.stringify(r));
    assert.equal(r.exitCode, 1);
    assert.equal(fs.readFileSync(path.join(r.preservedWorktree,'unfinished.txt'),'utf8'), 'keep');
  } finally { f.cleanup(); }
});

test('티스토리, PATH, LAB 판본은 로컬 커밋 뒤 표준 검사를 한 번만 기다린다', () => {
  const expected = new Set(['synk-tistory-pulse-solio-weekly','synk-path-refresh','synk-daily-lab-versions']);
  for (const task of C.loadCatalog().tasks.filter(t => t.mode === 'local-rotate')) {
    const text = C.buildAdapterPrompt({ task, skillText: SKILL(task.id), worktreePath:'tmp' });
    if (expected.delete(task.id)) {
      assert.match(text, /git commit/);
      assert.match(text, /표준 이어올리기 검사와 원격 확인/);
      assert.doesNotMatch(text, /마감 45분 전까지 작업을 마치면/);
      if (task.id.includes('tistory')) assert.match(text, /일치한 글은 다시 보내지 않는다/);
    } else assert.match(text, /마감 45분 전까지 작업을 마치면/);
  }
  assert.deepEqual([...expected], [], '세 예약이 모두 local-rotate에서 검증돼야 한다');
});

test('네온의 성공 응답이 비면 같은 대화에서 결과만 묻고 대화, 경로, 차례가 어긋나면 실패한다', async () => {
  const { run } = require('../tools/클로드예약/lib/네온.js');
  const f = fixture(), old = process.env.SYNK_AGY_SETTINGS;
  try {
    process.env.SYNK_AGY_SETTINGS = f.out('mock.json');
    const id = '12345678-1111-2222-3333-012345678901';
    async function probe({ first = {}, second = {}, other = false, budget = 180000, calls = 2 } = {}) {
      let sends = 0, closes = 0;
      try {
        return await run({ prompt:'ORIGINAL_TASK', cwd:f.ext, budget, account:{까닭:'시험'}, receive:async o => {
          const n = ++sends;
          assert.equal(o.args[o.args.indexOf('--mode')+1], n === 1 ? 'auto' : 'plan');
          if (n === 2) {
            assert.equal(closes, 1);
            assert.equal(o.args[o.args.indexOf('--conversation')+1], id);
            assert.doesNotMatch(o.input, /ORIGINAL_TASK/);
            assert.match(o.input, /도구 사용, 작업 재개, 전송, 게시, 수정은 모두 금지/);
            assert.ok(o.제한Ms <= 120000);
          }
          return { init:{model:'gemini-4-neon-high',cwd:other && n === 2 ? path.dirname(f.ext) : f.ext},
            result:{ status:'SUCCESS', conversation_id:id, num_turns:5+n, response:n===1 ? '' : '요약\nSYNK_RESULT=done', ...(n===1 ? first : second) },
            닫기:async () => { closes++; } };
        }});
      } finally { assert.equal(sends, calls); assert.equal(closes, calls); }
    }
    assert.equal(await probe(), 0);
    for (const second of [{conversation_id:'wrong'}, {response:'요약\nSYNK_RESULT=blocked'}, {response:''}, {num_turns:8}, {response:'SYNK_RESULT=done'}]) {
      assert.equal(await probe({second}), 1);
    }
    assert.equal(await probe({other:true}), 1);
    assert.equal(await probe({budget:5000,calls:1}), 124);
    await assert.rejects(probe({first:{conversation_id:'bad'},calls:1}), /빈 답/);
    assert.equal(await probe({first:{response:'SYNK_RESULT=blocked'},calls:1}), 1);
  } finally {
    if (old === undefined) delete process.env.SYNK_AGY_SETTINGS;
    else process.env.SYNK_AGY_SETTINGS = old;
    f.cleanup();
  }
});
