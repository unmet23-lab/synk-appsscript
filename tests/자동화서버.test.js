'use strict';
// 자동화 전용 서버(tools/자동화서버)의 시험. 실제 임시 git 저장소와 가짜 명령으로 돈다(네트워크 · SSH · 실제 키 없음).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const REPO = path.resolve(__dirname, '..');
const AUTO = path.join(REPO, 'tools', '자동화서버');
const imp = (rel) => import(pathToFileURL(path.join(AUTO, rel)).href);
const 받기모듈 = () => require('../tools/자동화서버/받기.cjs');
const { 전용폴더 } = require('./lib/시험임시폴더.cjs');
function tmp(t, name) {
  const prefix = `synk-auto-${name}-`;
  const 전용 = (name === 'world' || name === 'seed') && 전용폴더(prefix);
  const d = fs.realpathSync(전용 || fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return d;
}
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const 읽 = (f) => fs.readFileSync(f, 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function git(dir, ...args) {
  const r = spawnSync('git', ['-c', 'init.templateDir=', '-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', '-c', 'user.name=t', '-c', 'user.email=t@invalid', '-C', dir, ...args], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
const gitBash = () => {
  if (process.platform !== 'win32') return 'bash';
  return ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'].find((p) => fs.existsSync(p)) || null;
};

const 지금ms = Date.parse('2026-12-05T01:00:00Z'); // 토요일 10:00 KST
const 가짜키 = (n) => `sk-ant-api03-${n}${'x'.repeat(24)}`;
const 번들 = (o = {}) => ({ schema: 'synk-claude-keys-bundle/v1', list: { 키: [{ 이름: 'A', 키파일: 'a.txt', 갱신일: 17 }, { 이름: 'B', 키파일: 'b.txt', 갱신일: 20 }], ...o.list }, keys: { 'a.txt': Buffer.from(가짜키('A')).toString('base64'), 'b.txt': Buffer.from(가짜키('B')).toString('base64'), ...o.keys } });

async function 서버폴더(t) {
  const d = tmp(t, 'world');
  const 공 = await imp('lib/공통.mjs');
  const p = 공.경로({ SYNK_AUTO_ROOT: path.join(d, 'srv'), SYNK_AUTO_ETC: path.join(d, 'etc'), CREDENTIALS_DIRECTORY: path.join(d, 'cred') });
  for (const x of [p.runs, p.exports, p.data, p.etc, p.cred]) fs.mkdirSync(x, { recursive: true });
  for (const [n, v] of Object.entries({ 'claude-keys.json': JSON.stringify(번들()), 'telegram.env': 'TELEGRAM_BOT_TOKEN=x\n', 'tip-ledger.json': '{}', 'tip-ledger-status.json': '{}', 'workspace.json': '{}', 'rsi-upload-token.json': '{}' })) write(path.join(p.cred, n), v);
  return { d, p, 공 };
}

function 시드만들기(seed, 파일들) {
  git(seed, 'init', '-q', '-b', 'master');
  const 기본 = { 'AGENTS.md': '# 안내\n', 'docs/참고카드/README.md': '# 카드\n', 'docs/오리진/작업장부.md': '# 장부\n\n| 날짜 | 회차 |\n|---|---|\n| 12-04 | 총괄 |\n', 'docs/오리진/판/old.md': '# 옛 장\n줄1\n', 'src/a.js': 'const a = 1;\n', '.gitignore': '.tmp/\n' };
  for (const [k, v] of Object.entries({ ...기본, ...파일들 })) write(path.join(seed, ...k.split('/')), v);
  git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', 'seed');
}

// 기본 파일과 같은 Git 이력을 파일마다 한 번 만들고, 시험에는 색인과 참조까지 독립된 사본을 준다.
let 기본판, 기본머리;
test.before((t) => {
  기본판 = tmp(t, 'seed');
  // Git for Windows의 cmd/git.exe는 매번 git.exe를 하나 더 띄운다. 이 시험 프로세스에서만 같은 설치본을 바로 찾게 한다.
  if (process.platform !== 'win32' || process.env.GIT_EXEC_PATH) return;
  const r = spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true });
  const dir = r.stdout?.trim();
  if (!dir || !path.isAbsolute(dir) || !fs.existsSync(path.join(dir, 'git.exe'))) return;
  const 원래 = process.env.PATH;
  process.env.PATH = dir + path.delimiter + 원래;
  t.after(() => { process.env.PATH = 원래; });
});

function 저장소준비(seed, origin, repo, 파일들, 묶기 = false) {
  fs.mkdirSync(seed);
  시드만들기(seed, 파일들);
  // 여러 번 복사하는 기본판에서만 작은 객체들을 한 번 묶는다. 사본끼리 파일을 공유하지 않는다.
  if (묶기) git(seed, 'repack', '-adq');
  git(seed, 'clone', '-q', '--bare', seed, origin);
  git(seed, 'clone', '-q', origin, repo);
  return git(repo, 'rev-parse', 'HEAD');
}

/** Git을 쓰는 작업만 seed, origin과 서버 리포를 만든다. */
async function 세상(t, 파일들) {
  const { d, p, 공 } = await 서버폴더(t);
  const seed = path.join(d, 'seed'), origin = path.join(d, 'origin.git');
  let head;
  if (파일들) {
    head = 저장소준비(seed, origin, p.repo, 파일들);
  } else {
    const 원본시드 = path.join(기본판, 'seed'), 원본원격 = path.join(기본판, 'origin.git'), 원본사본 = path.join(기본판, 'repo');
    if (!기본머리) {
      기본머리 = 저장소준비(원본시드, 원본원격, 원본사본, {}, true);
      git(원본원격, 'remote', 'set-url', 'origin', '../seed');
    }
    fs.cpSync(원본시드, seed, { recursive: true });
    fs.cpSync(원본원격, origin, { recursive: true });
    fs.cpSync(원본사본, p.repo, { recursive: true });
    git(p.repo, 'remote', 'set-url', 'origin', origin);
    head = 기본머리;
  }
  const 커밋 = (rel, text, msg) => { git(seed, 'pull', '-q', '--ff-only', origin, 'master'); write(path.join(seed, ...rel.split('/')), text); git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', msg); git(seed, 'push', '-q', origin, 'master'); return git(seed, 'rev-parse', 'HEAD'); };
  // 여러 파일을 한 커밋 · 한 푸시로(실제 c.올리기처럼 — GC8)
  const 여럿커밋 = (files, msg) => { git(seed, 'pull', '-q', '--ff-only', origin, 'master'); for (const [rel, text] of Object.entries(files)) write(path.join(seed, ...rel.split('/')), text); git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', msg); git(seed, 'push', '-q', origin, 'master'); return git(seed, 'rev-parse', 'HEAD'); };
  return { d, p, 공, origin, seed, 커밋, 여럿커밋, head };
}

// 작업 · 패치 시험에는 같은 origin의 독립된 로컬 클론이면 충분하다.
// 공용 리포에서 가져오는 동작과 격리는 아래 임시워크트리만들기 통합 시험에서 직접 확인한다.
function 시험사본(w, id) {
  const dir = path.join(w.p.work, id + '-' + crypto.randomBytes(5).toString('hex'));
  fs.mkdirSync(w.p.work, { recursive: true });
  git(w.d, 'clone', '-q', w.origin, dir);
  return { dir, baseSha: git(dir, 'rev-parse', 'HEAD'), warning: null };
}

/** 작업 맥락: 아무것도 밖으로 나가지 않는다. */
// 작업 흐름 시험은 일시정지(paused)와 상관없이 그 작업의 흐름을 본다 — 일시정지는 아래 「paused」 시험이 따로 본다.
const 풀린목록 = () => ({ units: JSON.parse(fs.readFileSync(path.join(AUTO, '목록.json'), 'utf8')).units.map(({ paused, pauseReason, ...u }) => u) });
function 맥(w, o = {}) {
  const 보낸 = [], 부른 = [];
  const deps = {
    목록: 풀린목록(),
    p: w.p, env: { ...process.env, CREDENTIALS_DIRECTORY: w.p.cred }, now: () => o.now ?? 지금ms, log: () => {}, heavyWaitMs: 0,
    send: async (x) => { 보낸.push(x); return { ok: true }; },
    sync: () => ({ ok: true, head: w.head }),
    만들기: (id) => 시험사본(w, id),
    sandbox: (cmd, args) => ({ cmd, args }),
    selectTests: () => ({ 시험: ['tests/a.test.js'], 기록전용: false }),
    claude: async (a) => { 부른.push(a); return o.모델 ? (await o.모델(a)) || { 글: '요약' } : { 글: '요약' }; },
    ...o.deps,
  };
  return { deps, 보낸, 부른 };
}
/** 단위마다 받아야 할 자격. 목록.json을 보지 않고 여기 따로 적는다(GA10). */
const EXPECTED_CREDS = {
  'tip-sync': ['workspace.json', 'tip-ledger.json', 'tip-ledger-status.json'],
  'tip-judge': ['claude-keys.json', 'tip-ledger.json', 'tip-ledger-status.json', 'workspace.json', 'telegram.env'],
  'design-ref': ['workspace.json'],
  'rsi-health': ['claude-keys.json', 'rsi-upload-token.json', 'telegram.env'],
  'seoul-day': ['claude-keys.json', 'telegram.env'],
  'origin-plan': ['claude-keys.json', 'telegram.env'],
  'origin-chief': ['claude-keys.json', 'telegram.env'],
  'origin-build': ['claude-keys.json', 'telegram.env'],
  'path-refresh': ['claude-keys.json', 'telegram.env'],
  'mail-sweep': ['mail-accounts.json', 'claude-keys.json', 'telegram.env'],
  'nightly-qa': [],
  'sns-comment-auto': ['claude-keys.json', 'workspace.json', 'telegram.env'],
  'origin-autonomy': [],
  'frontier-radar': [],
  // 트랙 3(12-12): 원장 드레인 자격(없으면 서버준비.sh가 빈 객체 {}를 두고 작업은 NO_DRAIN_CREDENTIALS로 건너뛴다)
  'ledger-drain': ['tier4-drain.json'],
  'sovereign-refresh': ['tier4-drain.json'],
  health: ['telegram.env'],
};
const 성공 = { code: 0, out: '', err: '', ms: 1, timedOut: false };

// ---------- 단위 ----------

test('단위: 32파일(일시정지 넷은 타이머 없음)이 목록과 같고, 자격은 LoadCredential 한 파일씩이며, 네 사용자로 나뉘고, 에이전트는 메일을 볼 수 없다', async (t) => {
  const r = spawnSync(process.execPath, [path.join(AUTO, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /단위 32개 같음/);
  const { 단위들, 잉여단위, 쓰기자리 } = await imp('단위만들기.mjs');
  const files = 단위들();
  const 목록 = JSON.parse(읽(path.join(AUTO, '목록.json'))).units;
  assert.equal(목록.length, 17);
  assert.deepEqual(fs.readdirSync(path.join(AUTO, 'systemd')).sort(), Object.keys(files).sort());
  assert.deepEqual(목록.map((u) => u.id).sort(), Object.keys(EXPECTED_CREDS).sort());
  const 사용자 = { 'tip-sync': 'synk-auto', 'design-ref': 'synk-auto', 'nightly-qa': 'synk-auto', 'sns-comment-auto': 'synk-auto', 'origin-autonomy': 'synk-auto', 'frontier-radar': 'synk-auto', 'ledger-drain': 'synk-auto', 'sovereign-refresh': 'synk-auto-sovereign', health: 'synk-auto', 'mail-sweep': 'synk-auto-mail' };
  for (const u of 목록) {
    const s = files[`${u.unit}.service`];
    assert.doesNotMatch(s, /LoadCredentialDirectory/);
    const spool = ['tip-judge', 'ledger-drain'].includes(u.id);
    assert.equal(s.match(/^SupplementaryGroups=(.*)$/m)[1], spool ? 'synk-auto-shared synk-auto-spool' : 'synk-auto-shared');
    assert.equal(쓰기자리[u.id].includes('data/ledger-spool-agent'), spool);
    assert.equal(s.includes('InaccessiblePaths=-/srv/synk-auto/data/ledger-spool-agent'), !spool);
    assert.equal(쓰기자리[u.id].includes('sovereign'), u.id === 'sovereign-refresh');
    if (u.id === 'sovereign-refresh') {
      assert.deepEqual(쓰기자리[u.id], ['sovereign']);
      assert.doesNotMatch(s, /^PrivateNetwork=yes$/m);
      assert.match(s, /^Environment=SYNK_CORTEX_NATIVE=require$/m);
      assert.deepEqual(s.match(/^ReadWritePaths=.+$/gm), ['ReadWritePaths=/srv/synk-auto/state /srv/synk-auto/sovereign']);
      assert.equal(u.memoryMax, '512M');
    }
    assert.deepEqual([...s.matchAll(/^LoadCredential=(.+)$/gm)].map((m) => m[1]), EXPECTED_CREDS[u.id].map((c) => `${c}:/etc/synk-auto/secrets/${c}`));
    assert.match(s, new RegExp(`^User=${사용자[u.id] || 'synk-auto-agent'}$`, 'm'), u.id);
    assert.equal(/^InaccessiblePaths=\/srv\/synk-auto\/exports\/mail-sweep \/srv\/synk-auto\/state\/mail$/m.test(s), u.user === 'synk-auto-agent', u.id);
    assert.match(s, new RegExp(`^TimeoutStartSec=${u.timeoutMin}min$`, 'm'));
    assert.match(s, new RegExp(`^MemoryMax=${u.memoryMax}$`, 'm'));
    for (const k of ['NoNewPrivileges=yes', 'PrivateTmp=yes', 'ProtectSystem=strict', 'Slice=synk-auto.slice', 'ConditionPathExists=!/etc/synk-auto/off.install', 'InaccessiblePaths=-/etc/synk-auto/secrets']) assert.ok(s.includes(`\n${k}\n`), `${u.id} ${k}`);
    for (const c of u.calendar) assert.match(c, / Asia\/Seoul$/);
    assert.ok(!s.includes('\r'));
    if (u.user !== 'synk-auto') assert.ok(!쓰기자리[u.id].includes('repo'), `${u.id}는 공용 리포를 고치지 못한다`);
    if (u.id !== 'mail-sweep') assert.ok(!쓰기자리[u.id].some((x) => /mail/.test(x)));
  }
  assert.match(files['synk-auto-tip-judge.path'], /^PathChanged=\/srv\/synk-auto\/state\/tip-judge\.trigger$/m);
  assert.match(files['synk-auto.slice'], /MemoryMax=3\.2G[\s\S]*CPUQuota=160%/);
  const d = tmp(t, 'units');
  write(path.join(d, 'synk-auto-old.service'), ''); write(path.join(d, 'other.service'), '');
  assert.deepEqual(잉여단위(files, d), ['synk-auto-old.service']);
  assert.throws(() => 잉여단위(files, path.join(d, 'other.service')), '폴더가 아니면 숨기지 않는다');
});

test('단위 목록은 설계 표 그대로다(시각 · 시한 · 자격 · 기한)', () => {
  const u = Object.fromEntries(JSON.parse(읽(path.join(AUTO, '목록.json'))).units.map((x) => [x.id, x]));
  const 표 = {
    'tip-sync': ['*:05,35:00', 15, 3, 2], 'tip-judge': ['08,20:20:00', 45, 5, 15], 'design-ref': ['*-*-* 06:30:00', 30, 1, 48], 'rsi-health': ['*-*-* 03:40:00', 45, 3, 36],
    'seoul-day': ['*-*-* 10:30:00', 60, 2, 36], 'origin-plan': ['*-*-* 05:20:00', 75, 2, 36], 'origin-chief': ['*-*-* 21:10:00', 45, 2, 36], 'origin-build': ['*-*-* 02,10,18:40:00', 90, 2, 36],
    'path-refresh': ['*-*-* 04,16:30:00', 75, 2, 24], 'mail-sweep': ['*-*-* 18:30:00', 20, 3, 36], 'nightly-qa': ['*-*-* 03:30:00', 15, 0, 36], 'sns-comment-auto': ['*:00/5:00', 10, 3, 2], health: ['*-*-* 09:10:00', 5, 1, 36],
    'origin-autonomy': ['*-*-* 06,18:00:00', 10, 0, 24], 'frontier-radar': ['*-*-* 06:15:00', 10, 0, 36], 'ledger-drain': ['*:50:00', 10, 1, 4],
    'sovereign-refresh': ['*-*-* 00,06,12,18:25:00', 10, 1, 12],
  };
  for (const [id, [cal, min, creds, age]] of Object.entries(표)) assert.deepEqual([u[id].calendar[0], u[id].timeoutMin, u[id].credentials.length, u[id].maxAgeHours], [`${cal} Asia/Seoul`, min, creds, age], id);
  for (const x of Object.values(u)) assert.deepEqual(x.credentials, EXPECTED_CREDS[x.id], x.id);
});

// ---------- 패치 ----------

test('패치 내보내기: 추적하지 않던 새 카드도 git add로 잡아 diff에 들어가고, 파일과 대기 장부가 함께 남는다(GA5)', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기, 패치검사 } = await imp('lib/패치.mjs');
  const wt = w.공.임시워크트리만들기(w.p, 'tip-judge', { now: 지금ms });
  assert.equal(wt.baseSha, w.head);
  write(path.join(wt.dir, 'docs/참고카드/카드/2026-12-05_새카드.md'), '---\n제목: 새 카드\n---\n본문 줄\n');
  const o = { jobId: 'tip-judge', targetKey: 'k1', baseSha: wt.baseSha, commitMessage: 'docs: 카드', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms };
  const r = 패치내보내기(wt.dir, o);
  assert.equal(r.ok, true);
  assert.match(r.patchId, /^tip-judge-20261205010000-[0-9a-f]{8}$/);
  assert.deepEqual(fs.readdirSync(path.join(w.p.exports, 'patches', r.patchId)).sort(), ['manifest.json', 'patch.diff']);
  const buf = fs.readFileSync(path.join(r.dir, 'patch.diff'));
  assert.match(buf.toString(), /new file mode 100644[\s\S]*\+본문 줄/);
  const m = JSON.parse(읽(path.join(r.dir, 'manifest.json')));
  assert.deepEqual([m.schema, m.mode, m.files], ['synk-auto-patch/v1', 'auto-doc', ['docs/참고카드/카드/2026-12-05_새카드.md']]);
  assert.equal(패치검사(m, buf).ok, true);
  assert.equal(w.공.대기패치있나(w.p, 'tip-judge', 'k1', 지금ms).patchId, r.patchId);
  // 같은 열쇠로 또 내보내지 못한다
  assert.throws(() => 패치내보내기(wt.dir, o), (e) => e.code === 'PENDING_PATCH_EXISTS');
  w.공.임시워크트리지우기(w.p, wt.dir);
  assert.throws(() => w.공.임시워크트리지우기(w.p, w.p.repo), /BAD_WORKTREE/, '작업 사본 밖은 지우지 않는다');
  assert.ok(fs.existsSync(w.p.repo));
});

test('패치 내보내기: 모델이 직접 커밋해도 바탕 커밋과의 차이 전체를 본다', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const wt = w.공.임시워크트리만들기(w.p, 'origin-build', { now: 지금ms });
  write(path.join(wt.dir, 'AGENTS.md'), '# 바꿈\n');
  git(wt.dir, 'add', '-A'); git(wt.dir, 'commit', '-q', '-m', '몰래');
  write(path.join(wt.dir, 'src/a.js'), 'const a = 2;\n');
  assert.throws(() => 패치내보내기(wt.dir, { jobId: 'origin-build', targetKey: 'k', baseSha: wt.baseSha, commitMessage: 'build', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms }), (e) => e.code === 'PATH_DENIED');
  assert.ok(!fs.existsSync(path.join(w.p.exports, 'patches')) && !fs.existsSync(w.p.pending), '아무것도 남지 않는다');
});

test('패치 내보내기: 허용 밖 파일 · 삭제 · 링크 · 글 아님 · 비밀값은 하나만 있어도 전부 거절한다(GA1 · GA3 · CA3)', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const 해보기 = (jobId, 꾸미기) => {
    const dir = path.join(w.d, crypto.randomUUID());
    fs.cpSync(w.p.repo, dir, { recursive: true });
    꾸미기(dir);
    try {
      return 패치내보내기(dir, { jobId, targetKey: crypto.randomUUID(), baseSha: w.head, commitMessage: 'x 시험', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms }).code || 'OK';
    } catch (e) { return e.code; }
  };
  const 쓰 = (rel, text = '글 한 줄\n') => (d) => write(path.join(d, ...rel.split('/')), text);
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/카드/ok.md')), 'OK');
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/README.md')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/카드/하위/x.md')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/카드/x.js')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('origin-chief', 쓰('docs/오리진/작업장부.md', '# 새\n')), 'OK');
  assert.equal(해보기('origin-chief', 쓰('docs/오리진/README.md')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('origin-plan', 쓰('docs/오리진/수집함/LAB.jsonl', '{"a":1}\n')), 'OK');
  for (const f of ['.github/workflows/x.yml', 'docs/_ops/트랙.md', 'docs/AI_운영원칙.md', 'docs/AI_계정과_크레딧.md', 'AGENTS.md', '.claude/settings.json', '.env']) assert.equal(해보기('origin-build', 쓰(f)), 'PATH_DENIED', f);
  assert.equal(해보기('origin-build', 쓰('docs/그림.png', 'x\n')), 'PATH_DENIED');
  assert.equal(해보기('origin-build', 쓰('src/b.js', 'const b = 1;\n')), 'OK');
  assert.equal(해보기('origin-build', (d) => fs.rmSync(path.join(d, 'src', 'a.js'))), 'DELETION');
  assert.equal(해보기('origin-build', 쓰('src/bin.js', Buffer.from([1, 0, 2, 10]))), 'BINARY');
  assert.equal(해보기('origin-build', 쓰('src/k.js', `const k = '${가짜키('Z')}';\n`)), 'SECRET');
  assert.equal(해보기('origin-build', 쓰('src/a.js', `const a = 1;\nconst k = '${'ghp_' + 'a'.repeat(30)}';\n`)), 'SECRET', '있던 파일에 더한 줄도 본다');
  assert.equal(해보기('rsi-health', 쓰('docs/_ops/x.md')), 'PATH_DENIED');
  assert.equal(해보기('rsi-health', 쓰('src/a.js')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('seoul-day', 쓰('experiences/path-travel/places-v2.mjs', 'export const x = 1;\n')), 'OK');
  assert.equal(해보기('path-refresh', 쓰('experiences/path-travel/x.mjs', 'x\n')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('origin-chief', () => {}), 'NO_CHANGES');
  let 링크 = true;
  const 링크결과 = 해보기('origin-build', (d) => { try { fs.symlinkSync(path.join(d, 'AGENTS.md'), path.join(d, 'src', 'l.js')); } catch { 링크 = false; } });
  if (링크) assert.ok(['SYMLINK', 'NOT_FILE'].includes(링크결과), 링크결과); else t.diagnostic('이 PC에서 심볼릭 링크를 만들 수 없음(아래 diff 시험이 120000을 본다)');
});

/** 손으로 만든 diff와 manifest(PC 검사용). */
function 묶(jobId, diff, files, 더 = {}) {
  const buf = Buffer.from(diff);
  const mode = ['tip-judge', 'origin-plan', 'origin-chief'].includes(jobId) ? 'auto-doc' : 'staged-review';
  const patchSha256 = sha(buf);
  return [{ schema: 'synk-auto-patch/v1', patchId: `${jobId}-20261205010000-${patchSha256.slice(0, 8)}`, jobId, targetKey: 'k', mode, baseSha: 'a'.repeat(40), patchSha256, commitMessage: 'docs: 시험', createdAt: '2026-12-05T01:00:00.000Z', files, ...더 }, buf];
}
const 새파일 = (p, 줄 = '글') => `diff --git a/${p} b/${p}\nnew file mode 100644\nindex ${'0'.repeat(40)}..${'1'.repeat(40)}\n--- /dev/null\n+++ b/${p}\n@@ -0,0 +1 @@\n+${줄}\n`;
const 고친파일 = (p, 앞 = '가', 뒤 = '나') => `diff --git a/${p} b/${p}\nindex ${'2'.repeat(40)}..${'1'.repeat(40)} 100644\n--- a/${p}\n+++ b/${p}\n@@ -1 +1 @@\n-${앞}\n+${뒤}\n`;

test('패치검사(순수): 서버를 믿지 않고 PC에서 다시 막는다', async () => {
  const { 패치검사 } = await imp('lib/패치.mjs');
  const C = 'docs/참고카드/카드/x.md', J = 'docs/오리진/작업장부.md';
  const 코드 = (...a) => { const r = 패치검사(...묶(...a)); return r.ok ? 'OK' : r.code; };
  assert.equal(코드('tip-judge', 새파일(C), [C]), 'OK');
  assert.equal(코드('origin-chief', 고친파일(J), [J]), 'OK');
  assert.equal(코드('tip-judge', 고친파일(C), [C]), 'NEW_FILES_ONLY');
  assert.equal(코드('tip-judge', 새파일(C), [C], { schema: 'v0' }), 'SCHEMA');
  assert.equal(코드('tip-judge', 새파일(C), [C], { patchSha256: 'f'.repeat(64) }), 'SHA_MISMATCH');
  assert.equal(코드('tip-judge', 새파일(C), [C], { mode: 'staged-review' }), 'MODE_MISMATCH');
  assert.equal(코드('origin-build', 새파일('src/x.js'), ['src/x.js'], { mode: 'auto-doc' }), 'MODE_MISMATCH', '코드 패치를 자동 반영으로 속일 수 없다');
  assert.equal(코드('nope', 새파일(C), [C], { jobId: '__proto__', patchId: 'x' }), 'PATCH_ID');
  assert.equal(코드('tip-judge', 새파일(C) + 새파일('docs/참고카드/카드/y.md'), [C]), 'FILES_MISMATCH');
  assert.equal(코드('tip-judge', 새파일(C), [C, 'docs/참고카드/카드/y.md']), 'FILES_MISMATCH');
  assert.equal(코드('tip-judge', 새파일(C) + 새파일('AGENTS.md'), [C]), 'PATH_DENIED');
  for (const p of ['../x.md', '/etc/x.md', 'docs/참고카드/카드/../../../x.md', 'docs\\x.md', 'C:/x.md']) assert.match(코드('tip-judge', 새파일(p), [p]), /^PATH_|^DIFF_/, p);
  assert.equal(코드('origin-build', 새파일('docs/_OPS/x.md'), ['docs/_OPS/x.md']), 'PATH_DENIED', '대소문자만 바꿔도 막는다');
  assert.equal(코드('tip-judge', 새파일(C).replace('100644', '120000'), [C]), 'SYMLINK');
  assert.equal(코드('origin-chief', 고친파일(J).replace(' 100644', ' 120000'), [J]), 'SYMLINK');
  assert.equal(코드('tip-judge', 새파일(C).replace('100644', '100755'), [C]), 'FILE_MODE');
  assert.equal(코드('origin-chief', `diff --git a/${J} b/${J}\nindex ${'1'.repeat(40)}..${'2'.repeat(40)} 100644\nGIT binary patch\nliteral 1\nIcmZ\n\n`, [J]), 'BINARY');
  assert.equal(코드('origin-chief', `diff --git a/${J} b/${J}\nindex ${'1'.repeat(40)}..${'2'.repeat(40)} 100644\nBinary files a/${J} and b/${J} differ\n`, [J]), 'BINARY');
  assert.equal(코드('origin-chief', `diff --git a/${J} b/${J}\ndeleted file mode 100644\nindex ${'1'.repeat(40)}..${'0'.repeat(40)}\n--- a/${J}\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n`, [J]), 'DELETION');
  assert.match(코드('origin-chief', `diff --git a/${J} b/AGENTS.md\nrename from ${J}\nrename to AGENTS.md\n`, [J]), /DIFF_HEADER/);
  assert.match(코드('origin-chief', 고친파일(J).replace(`+++ b/${J}`, '+++ b/AGENTS.md'), [J]), /DIFF_HEADER/);
  // 조각 안의 줄처럼 보이는 머리 줄로 다른 파일을 숨길 수 없다
  assert.match(코드('origin-chief', 고친파일(J) + '--- a/AGENTS.md\n+++ b/AGENTS.md\n@@ -1 +1 @@\n-a\n+b\n', [J]), /DIFF_/);
  assert.equal(코드('origin-chief', 고친파일(J, '-- a/AGENTS.md', '++ b/AGENTS.md'), [J]), 'OK', '본문 줄은 본문으로 읽는다');
  assert.match(코드('origin-chief', `머리글\n${고친파일(J)}`, [J]), /DIFF_HEADER/);
  assert.equal(코드('tip-judge', 새파일(C, `열쇠 ${가짜키('Q')}`), [C]), 'SECRET');
  assert.equal(코드('tip-judge', 새파일(C), [C], { commitMessage: '-F /etc/passwd' }), 'COMMIT_MESSAGE');
  assert.equal(코드('tip-judge', 새파일(C), [C], { commitMessage: '두 줄\n째' }), 'COMMIT_MESSAGE');
  const 큰 = 묶('tip-judge', 새파일(C, 'x'.repeat(2 * 1024 * 1024 + 10)), [C]);
  assert.equal(패치검사(...큰).code, 'TOO_LARGE');
  assert.equal(패치검사(null, Buffer.from('x')).code, 'SCHEMA');
});

// ---------- 대기 패치 ----------

test('대기 패치: 있으면 같은 일을 막고, master에 들어가거나 7일이 지나면 풀린다(GA6 · CA1)', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const 냄 = (jobId, key, rel, text) => {
    const wt = 시험사본(w, jobId);
    write(path.join(wt.dir, ...rel.split('/')), text);
    const r = 패치내보내기(wt.dir, { jobId, targetKey: key, baseSha: wt.baseSha, commitMessage: 'x 시험', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms });
    w.공.임시워크트리지우기(w.p, wt.dir);
    return r;
  };
  const a = 냄('origin-build', 'card-1', 'src/b.js', 'const b = 12345;\n');
  const b = 냄('origin-chief', '2026-12-05', 'docs/오리진/작업장부.md', '# 장부\n\n| 12-05 | 총괄 | 새로 더한 줄 |\n| 날짜 | 회차 |\n|---|---|\n| 12-04 | 총괄 |\n');
  assert.ok(w.공.대기패치있나(w.p, 'origin-build', 'card-1', 지금ms));
  assert.equal(w.공.대기패치있나(w.p, 'origin-build', 'card-2', 지금ms), null);
  assert.equal(w.공.대기패치있나(w.p, 'origin-build', 'card-1', 지금ms + 7 * 86400e3), null, '7일이 지나면 막지 않는다');
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: w.head, repo: w.p.repo, now: 지금ms }), [], '반영 전에는 남는다');
  // b가 들어간 뒤 같은 파일이 더 바뀌어도, 더한 줄이 다 있으면 반영된 것이다
  w.커밋('docs/오리진/작업장부.md', '# 장부\n\n| 12-06 | 총괄 | 또 다른 줄 |\n| 12-05 | 총괄 | 새로 더한 줄 |\n| 날짜 | 회차 |\n|---|---|\n| 12-04 | 총괄 |\n', '오리진 총괄');
  git(w.p.repo, 'fetch', '-q', 'origin', 'master');
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: git(w.p.repo, 'rev-parse', 'FETCH_HEAD'), repo: w.p.repo, now: 지금ms }), [b.patchId]);
  w.커밋('src/b.js', 'const b = 12345;\n', 'build');
  git(w.p.repo, 'fetch', '-q', 'origin', 'master');
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: git(w.p.repo, 'rev-parse', 'FETCH_HEAD'), repo: w.p.repo, now: 지금ms }), [a.patchId]);
  // 적었지만 파일을 못 낸 항목은 10분 뒤 치운다
  const 빈 = { jobId: 'seoul-day', targetKey: 'k', patchId: 'seoul-day-20261205010000-00000000', baseSha: w.head, createdAt: new Date(지금ms).toISOString(), files: [], exportPath: path.join(w.p.exports, 'patches', 'none') };
  w.공.대기패치적기(w.p, 빈);
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: w.head, repo: w.p.repo, now: 지금ms + 11 * 60e3 }), [빈.patchId]);
  write(w.p.pending, '{깨짐');
  assert.throws(() => w.공.대기패치있나(w.p, 'x', 'y'), '깨진 장부를 빈 것으로 보지 않는다');
});

test('origin-build: PC가 꺼져 패치가 쌓여 있으면 모델을 부르지 않고 PENDING_PATCH_EXISTS로 끝난다', async (t) => {
  const w = await 세상(t, { 'docs/오리진/판/card-a.md': '# 장\n' });
  const { 실행 } = await imp('lib/작업.mjs');
  const run = async (cmd, args) => (args.includes('다음') ? { ...성공, out: JSON.stringify({ 장: [{ id: 'card-a' }], 뺀것: [] }) } : 성공);
  const m = 맥(w, { 모델: (a) => { write(path.join(a.cwd, 'src', 'new.js'), 'const n = 777;\n'); }, deps: { run } });
  const 첫 = await 실행('origin-build', {}, m.deps);
  assert.equal(첫.결과.code, 'PATCH_EXPORTED', JSON.stringify(첫.결과));
  assert.match(m.보낸[0], /받기\.cjs --패치보기 origin-build-/);
  const 둘 = await 실행('origin-build', {}, m.deps);
  assert.deepEqual([둘.결과.status, 둘.결과.code], ['skipped', 'PENDING_PATCH_EXISTS']);
  assert.equal(m.부른.length, 1, '두 번째는 크레딧을 쓰지 않는다');
  assert.deepEqual(fs.readdirSync(w.p.work), [], '작업 사본이 남지 않는다');
  const r = JSON.parse(읽(path.join(w.p.runs, 'origin-build.json')));
  assert.equal(r.consecutiveFailures, 0);
  assert.ok(r.lastHealthyAt);
  // 시험이 깨지면 내보내지 않는다
  const w2 = await 세상(t, { 'docs/오리진/판/card-b.md': '# 장\n' });
  const run2 = async (cmd, args) => (args.includes('다음') ? { ...성공, out: JSON.stringify({ 장: [{ id: 'card-b' }] }) } : args.includes('--test') ? { ...성공, code: 1, out: 'not ok' } : 성공);
  const x = await 실행('origin-build', {}, 맥(w2, { 모델: (a) => { write(path.join(a.cwd, 'src', 'n.js'), 'x();\n'); }, deps: { run: run2 } }).deps);
  assert.equal(x.결과.code, 'TEST_FAILED');
  assert.ok(!fs.existsSync(path.join(w2.p.exports, 'patches')));
  const 없음 = 맥(w2, { deps: { run: async () => ({ ...성공, out: JSON.stringify({ 장: [], 뺀것: [] }) }) } });
  assert.equal((await 실행('origin-build', {}, 없음.deps)).결과.code, 'NO_CARD');
  assert.equal(없음.부른.length, 0);
});

test('오리진 기획 · 총괄: 오늘 이미 했으면 건너뛰고, 점검이 통과해야 내보낸다', async (t) => {
  const { 실행, 장부오늘줄 } = await imp('lib/작업.mjs');
  assert.equal(장부오늘줄('| 12-05 | 총괄 | 전체 |', '2026-12-05'), true);
  assert.equal(장부오늘줄('| 12-05 | 검수 반영 | 총괄 얘기 |', '2026-12-05'), false, '같은 날 다른 회차는 세지 않는다');
  const w = await 세상(t);
  const m = 맥(w, { 모델: (a) => { write(path.join(a.cwd, 'docs', '오리진', '작업장부.md'), '# 장부\n\n| 12-05 | 총괄 | 오늘 |\n| 12-04 | 총괄 |\n'); }, deps: { run: async () => 성공 } });
  assert.equal((await 실행('origin-chief', {}, m.deps)).결과.code, 'PATCH_EXPORTED');
  assert.equal((await 실행('origin-chief', {}, m.deps)).결과.code, 'PENDING_PATCH_EXISTS');
  w.커밋('docs/오리진/작업장부.md', '# 장부\n\n| 12-05 | 총괄 | 사람이 먼저 |\n', 'docs: 장부');
  fs.rmSync(w.p.pending);
  assert.equal((await 실행('origin-chief', {}, m.deps)).결과.code, 'ALREADY_DONE');
  assert.equal(m.부른.length, 1);
  const n = 맥(w, { 모델: (a) => { write(path.join(a.cwd, 'docs', '오리진', '판', '261205-a.md'), '# 장\n'); }, deps: { run: async (c, args) => (args.includes('점검') ? { ...성공, code: 3, out: '근거 없음' } : 성공) } });
  assert.equal((await 실행('origin-plan', {}, n.deps)).결과.code, 'BOARD_CHECK');
  assert.ok(!fs.readdirSync(path.join(w.p.exports, 'patches')).some((x) => x.startsWith('origin-plan')));
  // 앱 예약이 오늘 기획을 올렸으면 건너뛴다(커밋 시각은 지금이므로 now도 지금으로)
  w.커밋('docs/오리진/판/261205-b.md', '# 장\n', '오리진 기획: 오늘 장 하나');
  const 오늘 = 맥(w, { now: Date.now(), deps: { run: async () => 성공 } });
  assert.equal((await 실행('origin-plan', {}, 오늘.deps)).결과.code, 'ALREADY_DONE');
  assert.equal(오늘.부른.length, 0);
});

test('seoul-day: 9일 넘게 남았으면 비용 없이 끝나고, 저장소가 이미 새로우면 공개를 기다리며, 시험이 통과해야 내보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t, { 'tests/path-travel-a.test.mjs': '// 시험\n', 'experiences/path-travel/places-v2.mjs': 'export const x = 1;\n' });
  const 만료 = (o) => async () => ({ 오늘KST: () => '2026-12-05', 만료확인: async () => ({ 깨울까: true, 기준: '공개본', 확인일: '2026-11-10', 저장소확인일: '2026-11-10', 남은날: 5, 마지막날: '2026-12-10', ...o }) });
  const 해 = async (o, 더 = {}) => { const m = 맥(w, { 모델: (a) => { write(path.join(a.cwd, 'experiences/path-travel/places-v2.mjs'), 'export const x = 2;\n'); }, deps: { importExpiry: 만료(o), run: async () => 성공, ...더 } }); const r = await 실행('seoul-day', {}, m.deps); return [r.결과.code, m.부른.length]; };
  assert.deepEqual(await 해({ 깨울까: false, 남은날: 20 }), ['NOT_DUE', 0]);
  assert.deepEqual(await 해({ 기준: '저장소', 공개본: { 오류: 'HTTP 503' } }), ['PUBLIC_UNREADABLE', 0]);
  assert.deepEqual(await 해({ 깨울까: false, 남은날: 20, 기준: '저장소' }), ['PUBLIC_UNREADABLE', 0], '공개본을 못 읽었으면 남은 날이 많아 보여도 NOT_DUE가 아니다(GD12)');
  assert.deepEqual(await 해({ 저장소확인일: '2026-12-01' }), ['WAITING_PUBLISH', 0]);
  assert.deepEqual(await 해({}, { run: async (c, a) => (a[0] === '--test' ? { ...성공, code: 1, out: 'not ok' } : 성공) }), ['TEST_FAILED', 1]);
  assert.deepEqual(await 해({}), ['PATCH_EXPORTED', 1]);
  assert.deepEqual(await 해({}), ['PENDING_PATCH_EXISTS', 0]);
});

test('path-refresh: 모두 같으면 모델 없이 확인일만 올리고, 볼 것이 있을 때만 모델을 부르며, 회차를 나눈다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t, { 'tests/path자료_a.test.js': '// 시험\n', 'tools/path자료/원문장부.json': '{}\n' });
  const 가둠 = [];
  let 판정 = [{ id: 'r1', 같음: true }];
  const run = async (cmd, args) => {
    if (args.includes('받기')) return { ...성공, out: JSON.stringify({ 판정 }) };
    if (args.includes('확정')) { write(path.join(args[0], '..', '원문장부.json'), JSON.stringify({ 때: Math.random() }) + '\n'); return 성공; }
    return 성공;
  };
  let 부른 = null, 모델 = null;
  const 해 = async (o = {}) => { const m = 맥(w, { 모델: (a) => 모델?.(a), deps: { run, sandbox: (cmd, args, s) => { 가둠.push([args.includes('확정') ? '확정' : args[0], s.net, args.includes('확정') ? args.slice(2) : s.cwd]); return { cmd, args }; } }, ...o }); const r = await 실행('path-refresh', {}, m.deps); 부른 = m.부른; return [r.결과.code, r.결과.detail?.round, m.부른.length]; };
  assert.deepEqual(await 해(), ['PATCH_EXPORTED', '05', 0]);
  assert.deepEqual((await 해())[0], 'PENDING_PATCH_EXISTS');
  판정 = [{ id: 'r1', 같음: false, 종류: '규칙', 까닭: ['바뀜'] }];
  assert.deepEqual(await 해({ now: 지금ms + 8 * 3600e3 }), ['PENDING_PATCH_EXISTS', undefined, 0], '앞 회차 패치가 기다리면 다음 회차도 겹쳐 쌓지 않는다(CD1)');
  fs.rmSync(w.p.pending);
  const 방 = path.join(w.p.data, 'path-refresh'), 판단 = path.join(방, '판단_2026-12-05-17.json');
  write(판단, '{"옛":1}');
  let 옛남음 = null;
  모델 = () => { 옛남음 = fs.existsSync(판단); write(판단, '{"항목":{}}'); };
  assert.deepEqual(await 해({ now: 지금ms + 8 * 3600e3 }), ['PATCH_EXPORTED', '17', 1], '오후 회차는 따로 돈다');
  assert.equal(옛남음, false, '끊긴 회차의 옛 판단은 쓰지 않는다');
  assert.deepEqual(가둠.map((x) => x.slice(0, 2)), [['확정', false], ['--test', false], ['확정', false], ['--test', false]], '모델이 고친 자료를 불러오는 확정과 시험은 샌드박스 안, 네트워크 없이, 회차마다 한 번');
  assert.deepEqual([가둠[0][2], 가둠[2][2]], [['--같음', '--실행'], ['--같음', '--판단', 판단, '--실행']], '판단 파일이 있을 때만 넘긴다(GD6)');
  // GD7 · CD2: 모델은 node를 한 번도 실행하지 못한다
  assert.ok(부른[0].allow.length && !부른[0].allow.some((x) => /node/.test(x)), 부른[0].allow.join());
  assert.match(부른[0].입력, /판단_2026-12-05-17\.json만 작성하고 원문대조\.mjs 확정은 직접 실행하지 않는다/);
  assert.ok(부른[0].입력.includes(방));
  fs.rmSync(w.p.pending);
  // GB11: 놓친 오전 회차가 낮에 깨어나도 17 회차를 가로채지 않는다
  const 낮 = Date.parse('2026-12-06T04:00:00Z'); // 13:00 KST
  assert.deepEqual(await 해({ now: 낮 }), ['OUT_OF_WINDOW', undefined, 0]);
  assert.deepEqual((await 해({ now: Date.parse('2026-12-06T15:59:00Z') }))[0], 'OUT_OF_WINDOW', '00:59 KST');
  판정 = [{ id: 'r1', 같음: true }];
  모델 = null;
  assert.deepEqual(await 해({ now: 낮 + 3.6 * 3600e3 }), ['PATCH_EXPORTED', '17', 0]);
  // path-refresh는 12-06부터 일시정지라 타이머 파일이 없다 — 다시 켤 때 쓰일 타이머 글로 본다
  const { 타이머글 } = await imp('단위만들기.mjs');
  assert.match(타이머글(JSON.parse(읽(path.join(AUTO, '목록.json'))).units.find((u) => u.id === 'path-refresh')), /^Persistent=false$/m);
  assert.match(읽(path.join(AUTO, 'systemd', 'synk-auto-seoul-day.timer')), /^Persistent=true$/m);
});

test('rsi-health: 스냅샷을 올리고 내보내며, 문서 정리는 수 · 일요일(또는 강제)에만 한다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t, { 'docs/긴글.md': '가\n나\n' });
  let 올림 = 0;
  const run = async (cmd, args) => {
    const i = args.indexOf('--저장');
    if (i > 0) write(args[i + 1], JSON.stringify({ 후보: {} }));
    if (String(args[0]).includes('자기개선동기')) { 올림 += 1; write(path.join(args[args.indexOf('--rsi방') + 1], 'workspace-decisions.json'), JSON.stringify({ version: 1, 판단: [] })); }
    return 성공;
  };
  const 모델 = (a) => { write(path.join(a.cwd, 'docs', '긴글.md'), '가\n'); };
  const 토 = 맥(w, { 모델, deps: { run } });
  assert.equal((await 실행('rsi-health', {}, 토.deps)).결과.status, 'ok');
  assert.equal(토.부른.length, 0, '토요일에는 모델을 부르지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(w.p.exports, 'rsi')).sort(), ['2026-12-05.json', 'workspace-decisions.json']);
  const 일 = 맥(w, { 모델, now: 지금ms + 86400e3, deps: { run } });
  assert.equal((await 실행('rsi-health', {}, 일.deps)).결과.code, 'PATCH_EXPORTED');
  const 다시 = 맥(w, { 모델, now: 지금ms + 86400e3, deps: { run } });
  assert.equal((await 실행('rsi-health', {}, 다시.deps)).결과.code, 'PENDING_PATCH_EXISTS');
  assert.equal(다시.부른.length, 0);
  assert.equal(올림, 3);
  const 수 = 맥(w, { 모델, now: 지금ms + 4 * 86400e3, deps: { run } });
  assert.deepEqual([(await 실행('rsi-health', {}, 수.deps)).결과.code, 수.부른.length], ['PENDING_PATCH_EXISTS', 0], '날짜가 달라도 앞 패치가 기다리면 쌓지 않는다(CD1)');
  const id = fs.readdirSync(path.join(w.p.exports, 'patches'))[0];
  assert.equal(JSON.parse(읽(path.join(w.p.exports, 'patches', id, 'manifest.json'))).mode, 'staged-review');
});

test('design-ref: 화면 사진을 shot__로 펴서 내보내고, 워크스페이스에 못 올리면 실패로 적는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  let 환경 = null, 올림 = '바뀜';
  const run = async (cmd, args, o) => {
    환경 = o.env;
    const 방 = path.join(args[args.indexOf('--보관함') + 1], args[args.indexOf('--날짜') + 1]);
    for (const f of ['모음.json', '실측.json', '판.json', 'shots/site-a.jpg', 'shots/.숨김.jpg']) write(path.join(방, ...f.split('/')), f);
    return { ...성공, out: `로그\n${JSON.stringify({ 결과: '받음', 올림 })}\n` };
  };
  const r = await 실행('design-ref', {}, 맥(w, { deps: { run } }).deps);
  assert.equal(r.결과.status, 'ok');
  assert.deepEqual(fs.readdirSync(path.join(w.p.exports, 'design', '2026-12-05')).sort(), ['shot__site-a.jpg', '모음.json', '실측.json', '판.json'].sort());
  assert.deepEqual([환경.SYNK_DESIGN_REVIEWERS, 환경.PLAYWRIGHT_BROWSERS_PATH, 환경.NODE_PATH], ['none', '/opt/synk-auto/playwright', '/opt/synk-auto/cli/node_modules']);
  assert.equal(환경.CREDENTIALS_DIRECTORY, undefined, '자격 자리는 자식에게 넘기지 않는다');
  올림 = '못 올림 — 403';
  assert.equal((await 실행('design-ref', { force: true }, 맥(w, { deps: { run } }).deps)).결과.code, 'UPLOAD_FAILED');
});

// ---------- 팁 ----------

const 팁환경이름 = ['SYNK_TIP_CACHE', 'SYNK_TIP_NO_COMMIT', 'SYNK_TIP_EXPORT_BEFORE_REVIEW'];
/** 전역 환경을 더럽히지 않고 팁 시험 하나를 돌린다(CA3). */
async function 팁판(fn) {
  const 앞 = Object.fromEntries(팁환경이름.map((k) => [k, process.env[k]]));
  try { return await fn(); } finally { for (const [k, v] of Object.entries(앞)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}

function 팁세상(w, { 새카드 = '---\n머리: x\n---\n', 장부실패 = false, 카드오류 = null, 카드들 = ['2026-12-05_팁.md'] } = {}) {
  const 순서 = [], 시트 = [], 넘긴환경 = [];
  const 줄들 = 카드들.map((_, i) => ({ row: 7 + i, 게시물ID: `post${'ABC'[i]}` }));
  const 답 = JSON.stringify({ 줄: 줄들.map((x, i) => ({ ...x, 제목: '팁', 종류: 'AI 작업 팁', 판단: '기록', 사유: '까닭', 어디에: '도구', 카드: `docs/참고카드/카드/${카드들[i]}` })) });
  const 팁모듈 = (뿌리, env) => {
    넘긴환경.push(env);
    for (const k of 팁환경이름) process.env[k] = env[k]; // 실행기가 넘긴 값만 쓴다
    w.마지막 = 뿌리;
    const f = require.resolve('../tools/크레딧작업/팁적용안.js');
    delete require.cache[f];
    const mod = require(f);
    return { ...mod, 사전확인: async () => ({ 할일: true, 줄: 줄들 }), 지시문: () => '지시', 인자: mod.인자 };
  };
  const runSync = (cmd, args) => {
    if (args[1] === 'review') { 순서.push('review'); 시트.push(JSON.parse(읽(args[2]))); return { code: 장부실패 ? 1 : 0, stdout: '{}', stderr: '' }; }
    if (args.includes('--json')) {
      순서.push('카드검사');
      let 파일들 = []; try { 파일들 = fs.readdirSync(path.join(w.마지막, 'docs/참고카드/카드')).filter((f) => f.endsWith('.md')); } catch { /* 없음 */ }
      return { code: 0, stdout: JSON.stringify(파일들.map((f) => (카드오류 ? { 파일: f, 오류: 카드오류 } : { 파일: f, 제목: f, 판단: '기록' }))), stderr: '' };
    }
    if (/참고카드_목록/.test(args[0])) { 순서.push('목록'); write(path.join(w.마지막, 'docs/참고카드/README.md'), '# 카드\n- 다시 쓴 목록\n'); }
    if (/팁장부동기/.test(args[0])) 순서.push('동기');
    return { code: 0, stdout: '', stderr: '' };
  };
  const run = async (cmd, args) => (args.includes('pending') ? { ...성공, out: JSON.stringify({ rows: w.없음 ? [] : 줄들 }) } : 성공);
  const 모델 = (a) => { w.마지막 = a.cwd; for (const f of 카드들) write(path.join(a.cwd, 'docs/참고카드/카드', f), 새카드 + (카드들.length > 1 ? `${f}\n` : '')); write(path.join(a.cwd, 'docs/참고카드/카드/안쓴카드.md'), 'x\n'); return { 글: 답 }; };
  return { 순서, 시트, 넘긴환경, 모델, deps: { 팁모듈, run, runSync } };
}

test('tip-judge는 선택하지 않은 기존 카드를 복원하고 새 카드만 정리한다', async (t) => {
  const { tipJudge } = await imp('jobs/tip-judge.mjs');
  const { p } = await 서버폴더(t);
  const dir = p.repo;
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  const old = write(path.join(dir, 'docs/참고카드/카드/old.md'), 'original');
  const unused = path.join(dir, 'docs/참고카드/카드/extra.md');
  write(path.join(dir, '.gitignore'), '.tmp/\n');
  git(dir, 'add', '-A');
  const baseSha = git(dir, 'commit-tree', git(dir, 'write-tree'), '-m', 'base');
  git(dir, 'update-ref', 'HEAD', baseSha);
  const result = await tipJudge({
    p, env: {}, now: Date.now, childEnv: () => ({}), 만들기: () => ({ dir, baseSha }), 지우기: () => {},
    run: () => ({ code: 0, out: '{"rows":[{}]}' }), runSync: () => ({ code: 0, stdout: '[]' }),
    팁모듈: () => ({
      사전확인: () => ({ 할일: true, 줄: [{ row: 1, 게시물ID: 'one' }] }), 지시문: () => 'test',
      사후: async (_, 자료, ctx) => ctx.패치내보내기({ 카드: [] }),
    }),
    claude: () => { write(old, 'changed'); write(unused, 'unused'); return { 글: '' }; },
  });
  assert.equal(result.status, 'ok');
  assert.equal(읽(old), 'original');
  assert.equal(fs.existsSync(unused), false);
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

test('tip-judge E2E: 대기 줄이 없으면 비용 0, 있으면 카드 패치가 먼저 나간 뒤에만 시트 · 동기 · 텔레그램이 이어진다(GA7 · CA2)', (t) => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  w.없음 = true;
  const a = 팁세상(w);
  const 빈 = 맥(w, { 모델: a.모델, deps: a.deps });
  assert.equal((await 실행('tip-judge', {}, 빈.deps)).결과.code, 'NO_PENDING');
  assert.deepEqual([빈.부른.length, fs.existsSync(w.p.work)], [0, false], '작업 사본도 만들지 않는다');
  w.없음 = false;
  const m = 맥(w, { 모델: a.모델, deps: { ...a.deps, 패치내보내기: (...x) => { const r = 패치(...x); a.순서.push('패치'); return r; }, send: async (x) => { a.순서.push('알림'); 알림글.push(x); return { ok: true }; } } });
  const 알림글 = [];
  const { 패치내보내기: 패치 } = await imp('lib/패치.mjs');
  const r = await 실행('tip-judge', {}, m.deps);
  assert.equal(r.결과.status, 'ok', JSON.stringify(r.결과));
  assert.deepEqual(a.순서.filter((x) => x !== '목록'), ['카드검사', '카드검사', '패치', 'review', '동기', '알림'], '시트 기록 뒤에만 알린다(GB5)');
  assert.deepEqual([a.넘긴환경.at(-1).SYNK_TIP_NO_COMMIT, a.넘긴환경.at(-1).SYNK_TIP_EXPORT_BEFORE_REVIEW], ['1', '1'], '실행기가 두 깃발을 넘긴다(CA3)');
  assert.ok(Array.isArray(m.부른[0].읽기추가폴더) && m.부른[0].추가폴더 === undefined, '팁 캐시는 읽기로만 준다');
  assert.match(알림글[0], /^\[판단\] 1건/);
  const id = fs.readdirSync(path.join(w.p.exports, 'patches'))[0];
  assert.deepEqual(JSON.parse(읽(path.join(w.p.exports, 'patches', id, 'manifest.json'))).files, ['docs/참고카드/카드/2026-12-05_팁.md'], '목록 README와 답에 없는 카드는 빠진다');
  assert.ok(!fs.existsSync(path.join(w.p.state, 'tip-judge-review.json')), '다 적었으면 이어받기 표시를 지운다');
}));

test('tip-judge E2E: 패치 내보내기가 실패하면 시트에 한 줄도 적지 않고 텔레그램도 보내지 않는다', (t) => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  for (const [이름, 만들] of [
    ['디스크 오류', (w) => ({ 패치내보내기: () => { throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); } })],
    ['허용 밖 파일', (w) => ({ 더: (a) => write(path.join(a.cwd, 'AGENTS.md'), '# 바꿈\n') })],
    ['비밀값', () => ({ 새카드: `열쇠 ${가짜키('S')}\n` })],
  ]) {
    const w = await 세상(t);
    const o = 만들(w);
    const a = 팁세상(w, o.새카드 ? { 새카드: o.새카드 } : {});
    const m = 맥(w, { 모델: (x) => { const r = a.모델(x); o.더?.(x); return r; }, deps: { ...a.deps, ...(o.패치내보내기 ? { 패치내보내기: o.패치내보내기 } : {}) } });
    const r = await 실행('tip-judge', {}, m.deps);
    assert.equal(r.결과.status, 'failed', 이름);
    assert.deepEqual([a.시트.length, m.보낸.length, a.순서.includes('동기')], [0, 0, false], 이름);
    assert.ok(!fs.existsSync(path.join(w.p.exports, 'patches')), 이름);
  }
}));

test('tip-judge: 패치는 나갔는데 시트 기록이 실패하면, 다음 회차는 모델을 다시 부르지 않고 기록만 잇는다', (t) => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const 첫 = 팁세상(w, { 장부실패: true });
  const m1 = 맥(w, { 모델: 첫.모델, deps: 첫.deps });
  assert.equal((await 실행('tip-judge', {}, m1.deps)).결과.code, 'LEDGER_WRITE');
  assert.ok(!m1.보낸.some((x) => /^\[판단\] 1건/.test(x)), '시트에 못 적었으면 판단했다고 알리지 않는다(GB5)');
  assert.ok(fs.existsSync(path.join(w.p.state, 'tip-judge-review.json')));
  const 둘 = 팁세상(w);
  w.마지막 = path.join(w.d, 'x');
  const m2 = 맥(w, { 모델: 둘.모델, deps: 둘.deps });
  const r = await 실행('tip-judge', {}, m2.deps);
  assert.equal(r.결과.status, 'ok', JSON.stringify(r.결과));
  assert.deepEqual([m2.부른.length, 둘.시트.length], [0, 1]);
  assert.equal(fs.readdirSync(path.join(w.p.exports, 'patches')).length, 1, '카드 패치는 한 번만 나간다');
  assert.ok(!fs.existsSync(path.join(w.p.state, 'tip-judge-review.json')));
}));

test('tip-sync: 서버 자리와 자격 파일을 환경변수로 넘기고, 무거운 회차와 겹치면 HEAVY_BUSY로 물러난다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  let env = null, args = null;
  // 이 시험은 서버 기본 경로를 확인한다. PC 시험용 Python 경로는 물려주지 않는다.
  const deps = { env: { ...process.env, CREDENTIALS_DIRECTORY: w.p.cred } };
  delete deps.env.SYNK_TIP_PYTHON;
  deps.run = async (c, a, o) => { env = o.env; args = a; return 성공; };
  assert.equal((await 실행('tip-sync', {}, 맥(w, { deps }).deps)).결과.status, 'ok');
  assert.ok(args[0].endsWith('팁장부동기.js') && args[1] === '--실행');
  assert.deepEqual([env.SYNK_TIP_CACHE, env.SYNK_TIP_SYNC_STATE, env.SYNK_TIP_TRIGGER_FILE, env.SYNK_WHISPER_MODELS, env.SYNK_YTDLP_BIN, env.SYNK_WHISPER_BIN, env.SYNK_TIP_PYTHON],
    [path.join(w.p.data, 'tip-cache'), path.join(w.p.data, 'tip-sync-state'), path.join(w.p.state, 'tip-judge.trigger'), 'small', '/opt/synk-auto/venv/bin/yt-dlp', '/opt/synk-auto/venv/bin/whisper-ctranslate2', '/opt/synk-auto/venv/bin/python']);
  for (const [k, n] of [['SYNK_TIP_LEDGER_CONFIG', 'tip-ledger.json'], ['SYNK_TIP_LEDGER_STATUS_FILE', 'tip-ledger-status.json'], ['SYNK_WORKSPACE_CREDENTIAL_FILE', 'workspace.json']]) assert.equal(env[k], path.join(w.p.cred, n));
  const 풀기 = await w.공.무거운잠금(w.p, { maxWaitMs: 0 });
  assert.equal((await 실행('tip-sync', {}, 맥(w, { deps }).deps)).결과.code, 'HEAVY_BUSY');
  풀기();
  fs.rmSync(path.join(w.p.cred, 'workspace.json'));
  assert.equal((await 실행('tip-sync', {}, 맥(w, { deps }).deps)).결과.code, 'CREDENTIAL_MISSING');
});

// ---------- 공통 ----------

test('공통: 무거운 잠금은 하나만 잡히고, 죽은 실행 · 두 시간 지난 잠금은 치우며, 정리는 산 잠금을 건드리지 않는다', async (t) => {
  const w = await 서버폴더(t);
  const f = path.join(w.p.state, 'heavy.lock');
  const 풀기 = await w.공.무거운잠금(w.p, { maxWaitMs: 0 });
  assert.equal(await w.공.무거운잠금(w.p, { maxWaitMs: 20, 사이ms: 5 }), null);
  w.공.남은잠금치우기(w.p, 'tip-sync');
  assert.ok(fs.existsSync(f), '살아 있는 잠금은 그대로');
  풀기();
  const 죽은 = spawnSync(process.execPath, ['-e', '']).pid;
  write(f, JSON.stringify({ pid: 죽은, at: new Date().toISOString(), token: 'x' }));
  write(path.join(w.p.work, 'origin-plan-0123456789', 'a'), 'x');
  write(path.join(w.p.work, 'origin-build-0123456789', 'a'), 'x');
  w.공.남은잠금치우기(w.p, 'origin-plan');
  assert.ok(!fs.existsSync(f));
  assert.deepEqual(fs.readdirSync(w.p.work), ['origin-build-0123456789'], '그 작업의 남은 사본만 치운다');
  write(f, JSON.stringify({ pid: process.pid, at: new Date(Date.now() - 2 * 3600e3 - 1000).toISOString(), token: 'x' }));
  const 새 = await w.공.무거운잠금(w.p, { maxWaitMs: 0 });
  assert.ok(새, '두 시간 지난 잠금은 넘겨받는다');
  새();
});

test('공통: 꺼짐이면 돌지 않고, 격리 사본은 공용 리포에 흔적을 남기지 않으며 최신 master를 받는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  write(path.join(w.p.etc, 'off'), '');
  const m = 맥(w, { deps: { run: async () => { throw new Error('부르면 안 됨'); } } });
  assert.deepEqual(await 실행('tip-sync', {}, m.deps), { 끝코드: 0, 결과: { status: 'off', code: 'off' } });
  fs.rmSync(path.join(w.p.etc, 'off'));
  const 새 = w.커밋('src/c.js', 'x\n', 'PATH 자료 확인 2026-12-05 05: x');
  const wt = w.공.임시워크트리만들기(w.p, 'origin-plan', { now: Date.now() });
  assert.deepEqual([wt.baseSha, wt.warning], [새, null]);
  assert.equal(git(w.p.repo, 'rev-parse', 'HEAD'), w.head, '공용 리포는 그대로');
  assert.ok(!fs.existsSync(path.join(w.p.repo, '.git', 'worktrees')));
  assert.equal(w.공.커밋있나(wt.dir, /^PATH 자료 확인 2026-12-05 05/, Date.now() - 3600e3), true);
  assert.equal(w.공.커밋있나(wt.dir, /^PATH 자료 확인 2026-12-05 17/, Date.now() - 3600e3), false);
  write(path.join(wt.dir, 'src', 'a.js'), '바꿈\n'); write(path.join(wt.dir, '새.txt'), 'x');
  assert.equal(w.공.임시워크트리되돌리기(wt.dir), true);
  assert.equal(읽(path.join(wt.dir, 'src', 'a.js')), 'const a = 1;\n');
  assert.ok(!fs.existsSync(path.join(wt.dir, '새.txt')));
  w.공.임시워크트리지우기(w.p, wt.dir);
  await assert.rejects(실행('nope', {}, m.deps), (e) => e.code === 'UNKNOWN_JOB');
});

test('health: 잇단 실패 · 기한 초과 · 디스크 · 스왑 · 키를 보고, 할 일 없는 건너뜀은 건강한 것으로 세며, 문제가 있을 때만 한 통 보낸다', async (t) => {
  const { 실행, 건강판정 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const at = (h) => new Date(지금ms - h * 3600e3).toISOString();
  const units = [{ id: 'a', maxAgeHours: 4 }, { id: 'b', maxAgeHours: 4 }, { id: 'c', maxAgeHours: 4 }];
  const 걸 = (runs, sys, key, seen = { a: at(1), b: at(1), c: at(1) }) => 건강판정(units, runs, seen, 지금ms, sys, key).걸림.map((x) => x.id);
  assert.deepEqual(걸({ a: { consecutiveFailures: 2 }, b: { lastHealthyAt: at(5) }, c: { lastHealthyAt: at(1) } }), ['a', 'b']);
  assert.deepEqual(걸({}, {}, null), [], '처음 본 뒤 24시간은 기다린다');
  assert.deepEqual(걸({}, {}, null, { a: at(30), b: at(1), c: at(1) }), ['a']);
  assert.deepEqual(걸({}, { diskFree: 2e9, diskTotal: 50e9, swapTotalKB: 0 }, { ok: false }), ['디스크', '스왑', 'Claude 키']);
  assert.deepEqual(걸({}, { diskFree: 40e9, diskTotal: 50e9, swapTotalKB: 4e6, swapFreeKB: 3e6 }, { ok: true }), []);
  const s = w.공.상태기록(w.p, 'tip-judge', { status: 'skipped', code: 'NO_PENDING', endedAt: at(1) });
  assert.ok(s.lastHealthyAt);
  assert.equal(w.공.상태기록(w.p, 'tip-sync', { status: 'skipped', code: 'HEAVY_BUSY', endedAt: at(1) }).lastHealthyAt, null, '밀린 것은 제대로 돈 것이 아니다');
  const 좋음 = 맥(w, { deps: { sys: () => ({}) } });
  await 실행('health', {}, 좋음.deps);
  assert.equal(좋음.보낸.length, 0);
  const 나쁨 = 맥(w, { deps: { sys: () => ({ swapTotalKB: 0 }) } });
  assert.equal((await 실행('health', {}, 나쁨.deps)).결과.code, 'NOTIFIED');
  assert.equal(나쁨.보낸.length, 1);
});

// ---------- 클로드 ----------

const 응답 = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
const 부족 = { error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } };

test('클로드실행: 키 묶음을 잠깐 펴고 모델을 띄우기 전에 지우며, 크레딧이 떨어지면 다음 키로 넘어가고, 끝나면 아무것도 남지 않는다', async (t) => {
  const { 클로드실행 } = await imp('lib/클로드실행.mjs');
  const d = tmp(t, 'claude');
  const cred = write(path.join(d, 'cred', 'claude-keys.json'), JSON.stringify(번들()));
  const tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const stateDir = path.join(d, 'state');
  const 쓴 = [];
  let 되돌림 = 0;
  const run = async (cmd, args, o) => {
    쓴.push(o.env.ANTHROPIC_API_KEY);
    assert.equal(cmd, '/opt/synk-auto/bin/claude');
    assert.deepEqual(fs.readdirSync(tmpRoot).filter((x) => x.startsWith('synk-auto-keys-')), [], '모델이 도는 동안 키 파일이 없다');
    assert.ok(o.env.CLAUDE_CONFIG_DIR.startsWith(tmpRoot));
    assert.deepEqual([args[args.indexOf('--model') + 1], args[args.indexOf('--permission-mode') + 1], args.includes('--no-session-persistence')], ['claude-opus-5-5', 'dontAsk', true]);
    const perm = JSON.parse(args[args.indexOf('--settings') + 1]).permissions;
    assert.ok(perm.deny.includes('Read(//run/credentials/**)') && perm.deny.includes('Bash(git push:*)'));
    for (const k of ['CREDENTIALS_DIRECTORY', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_AUTH_TOKEN']) assert.equal(o.env[k], undefined, k);
    const init = JSON.stringify({ type: 'system', subtype: 'init', apiKeySource: 'ANTHROPIC_API_KEY' });
    if (쓴.length === 1) return { ...성공, code: 1, out: `${init}\n${JSON.stringify({ type: 'result', is_error: true, result: 'Credit balance is too low' })}\n` };
    return { ...성공, out: `${init}\n${JSON.stringify({ type: 'result', result: '끝', total_cost_usd: 0.5, num_turns: 3 })}\n` };
  };
  const o = { credFile: cred, stateDir, tmpRoot, cwd: d, 입력: '지시', run, sandbox: (cmd, args) => ({ cmd, args }), fetch: async () => 응답(200, { usage: { input_tokens: 1, output_tokens: 1 } }), baseEnv: { ...process.env, CREDENTIALS_DIRECTORY: 'x', CLAUDE_CODE_OAUTH_TOKEN: 'x', ANTHROPIC_AUTH_TOKEN: 'x' }, 다시전: () => { 되돌림 += 1; } };
  const r = await 클로드실행(o);
  assert.deepEqual([r.글, r.키이름, 쓴.length, 되돌림], ['끝', 쓴[1] === 가짜키('A') ? 'A' : 'B', 2, 1]);
  assert.notEqual(쓴[0], 쓴[1]);
  assert.deepEqual(fs.readdirSync(tmpRoot), [], '키 폴더와 설정 폴더가 남지 않는다');
  const 상태 = JSON.parse(읽(path.join(stateDir, 'claude-key-state.json')));
  assert.deepEqual(Object.values(상태).map((x) => x.상태), ['소진']);
  for (const f of fs.readdirSync(stateDir)) assert.doesNotMatch(읽(path.join(stateDir, f)), /sk-ant-/, f);
  // 모두 소진
  await assert.rejects(클로드실행({ ...o, fetch: async () => 응답(400, 부족) }), (e) => e.code === 'NO_CLAUDE_KEY');
  assert.equal(JSON.parse(읽(path.join(stateDir, 'claude-key-health.json'))).ok, false);
  // 구독으로 새면 멈춘다
  fs.rmSync(path.join(stateDir, 'claude-key-state.json'));
  await assert.rejects(클로드실행({ ...o, run: async () => ({ ...성공, out: `${JSON.stringify({ type: 'system', subtype: 'init', apiKeySource: 'none' })}\n${JSON.stringify({ type: 'result', result: 'x' })}\n` }) }), (e) => e.code === 'AUTH_SOURCE');
  assert.deepEqual(fs.readdirSync(tmpRoot), [], '실패해도 남지 않는다');
});

test('클로드 묶음: 한도키(카드 조직) · 이상한 이름 · 키 꼴이 아니면 거절하고, 값은 오류에 싣지 않으며, 폴더를 지운다', async (t) => {
  const { 키폴더로 } = await imp('lib/클로드실행.mjs');
  const d = tmp(t, 'bundle');
  const tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const f = path.join(d, 'claude-keys.json');
  const 해 = (v) => { write(f, JSON.stringify(v)); return 키폴더로(f, (목록, dir) => fs.readdirSync(dir).sort(), { tmpRoot }); };
  assert.deepEqual(await 해(번들()), ['a.txt', 'b.txt', '목록.json'].sort());
  for (const v of [{}, 번들({ list: { 한도키: [] } }), 번들({ list: { 키: [{ 이름: 'C', 키파일: 'a.txt', 한도USD: 10 }] } }), 번들({ list: { 키: [{ 이름: 'C', 키파일: '../a.txt' }] } }), 번들({ keys: { 'a.txt': Buffer.from('SECRET-VALUE').toString('base64') } })]) {
    await assert.rejects(해(v), (e) => e.code === 'CLAUDE_KEYS_INVALID' && !/SECRET-VALUE|sk-ant/.test(e.message));
  }
  write(f, JSON.stringify(번들()));
  await assert.rejects(키폴더로(f, () => { throw new Error('중간 실패'); }, { tmpRoot }), /중간 실패/);
  assert.deepEqual(fs.readdirSync(tmpRoot), []);
});

test('클로드API요약: 같은 묶음의 무료 키만 차례로 쓰고, 다 떨어지면 NO_CLAUDE_KEY', async (t) => {
  const { 클로드API요약 } = await imp('lib/클로드실행.mjs');
  const d = tmp(t, 'api');
  const tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const credFile = write(path.join(d, 'claude-keys.json'), JSON.stringify(번들()));
  const 키들 = [];
  const fetch = async (u, o) => { 키들.push(o.headers['x-api-key']); assert.equal(JSON.parse(o.body).model, 'claude-opus-5-5'); return 키들.length === 1 ? 응답(400, 부족) : 응답(200, { content: [{ type: 'text', text: '요약 줄' }], usage: { input_tokens: 1, output_tokens: 1 } }); };
  assert.equal(await 클로드API요약({ credFile, stateDir: path.join(d, 's'), 입력: 'x', fetch, tmpRoot }), '요약 줄');
  assert.equal(new Set(키들).size, 2);
  await assert.rejects(클로드API요약({ credFile, stateDir: path.join(d, 's2'), 입력: 'x', fetch: async () => 응답(400, 부족), tmpRoot }), (e) => e.code === 'NO_CLAUDE_KEY');
  assert.deepEqual(fs.readdirSync(tmpRoot), []);
});

test('클로드API요약 max_tokens 잘림: 기본 8000 · effort는 output_config로만 싣고, stop_reason max_tokens는 텍스트가 없든 일부 있든 SUMMARY_TRUNCATED이며 키 건강은 ok로 남는다', async (t) => {
  const { 클로드API요약 } = await imp('lib/클로드실행.mjs');
  const d = tmp(t, 'api-trunc');
  const tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const credFile = write(path.join(d, 'claude-keys.json'), JSON.stringify(번들()));
  const 본문들 = [];
  const 답 = (body) => async (u, o) => { 본문들.push(JSON.parse(o.body)); return 응답(200, body); };
  const 정상 = { content: [{ type: 'text', text: '요약 줄' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
  // 기본값: max_tokens 8000, output_config 없음
  assert.equal(await 클로드API요약({ credFile, stateDir: path.join(d, 's1'), 입력: 'x', fetch: 답(정상), tmpRoot }), '요약 줄');
  assert.equal(본문들[0].max_tokens, 8000);
  assert.ok(!('output_config' in 본문들[0]), 'effort가 없으면 output_config를 싣지 않는다');
  // effort medium
  assert.equal(await 클로드API요약({ credFile, stateDir: path.join(d, 's2'), 입력: 'x', effort: 'medium', fetch: 답(정상), tmpRoot }), '요약 줄');
  assert.deepEqual(본문들[1].output_config, { effort: 'medium' });
  // 잘못된 effort는 부르지도 않고 거절한다
  for (const effort of ['max', 'MEDIUM', '', 3]) {
    await assert.rejects(클로드API요약({ credFile, stateDir: path.join(d, 's3'), 입력: 'x', effort, fetch: 답(정상), tmpRoot }), (e) => e.code === 'INVALID_EFFORT', String(effort));
  }
  assert.equal(본문들.length, 2, '잘못된 effort는 API를 부르지 않는다');
  // stop_reason max_tokens: thinking만(텍스트 0) · 일부 잘린 텍스트
  const 잘림들 = [
    ['텍스트 0', { content: [{ type: 'thinking', thinking: '생각', signature: 'sig' }], stop_reason: 'max_tokens', usage: { input_tokens: 1, output_tokens: 8000 } }],
    ['일부 텍스트', { content: [{ type: 'thinking', thinking: '생각', signature: 'sig' }, { type: 'text', text: '{"요약":["잘린' }], stop_reason: 'max_tokens', usage: { input_tokens: 1, output_tokens: 8000 } }],
  ];
  for (const [이름, body] of 잘림들) {
    const stateDir = path.join(d, `t-${이름}`);
    await assert.rejects(클로드API요약({ credFile, stateDir, 입력: 'x', effort: 'medium', fetch: 답(body), tmpRoot }), (e) => e.code === 'SUMMARY_TRUNCATED', 이름);
    assert.equal(JSON.parse(읽(path.join(stateDir, 'claude-key-health.json'))).ok, true, `${이름}: 키 자체는 정상이다`);
  }
  assert.deepEqual(fs.readdirSync(tmpRoot), []);
});

// ---------- 메일 ----------

/** 가짜 Gmail: 계정(refresh token)마다 편지들. */
function 가짜메일(편지, { 실패 = [], 쪽크기 = 100, 늦춤ms = 0 } = {}) {
  const 물음 = [], 재기 = { inFlight: 0, maxInFlight: 0 };
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com') { const rt = new URLSearchParams(o.body.toString()).get('refresh_token'); return 실패.includes(rt) ? 응답(400, { error: 'invalid_grant' }) : 응답(200, { access_token: `AT-${rt}` }); }
    const rt = o.headers.authorization.replace('Bearer AT-', '');
    const 함 = 편지[rt] || [];
    if (u.pathname.endsWith('/messages')) {
      const q = u.searchParams.get('q');
      물음.push({ rt, q });
      const after = Number(/after:(\d+)/.exec(q)[1]);
      // 실제 API처럼 최신순으로 끊어 주고 다음 쪽 표를 낸다(GB2 · CB1).
      const 크기 = Math.min(쪽크기, Number(u.searchParams.get('maxResults')) || 100), 앞 = Number(u.searchParams.get('pageToken') || 0);
      const 모두 = 함.filter((m) => m.t >= after).sort((a, b) => b.t - a.t);
      return 응답(200, { messages: 모두.slice(앞, 앞 + 크기).map((m) => ({ id: m.id })), ...(앞 + 크기 < 모두.length ? { nextPageToken: String(앞 + 크기) } : {}) });
    }
    재기.inFlight += 1; 재기.maxInFlight = Math.max(재기.maxInFlight, 재기.inFlight);
    if (늦춤ms) await new Promise((r) => setTimeout(r, 늦춤ms)); else await null;
    재기.inFlight -= 1;
    const m = 함.find((x) => x.id === u.pathname.split('/').pop());
    물음.push({ rt, id: m.id, format: u.searchParams.get('format'), fields: u.searchParams.get('fields'), headers: u.searchParams.getAll('metadataHeaders') });
    return 응답(200, { id: m.id, internalDate: String(m.t * 1000), snippet: m.snippet, payload: { headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }, ...(m.replyTo ? [{ name: 'Reply-To', value: m.replyTo }] : [])] } });
  };
  return { fetch, 물음, 재기 };
}
const 계정들 = (p, 이메일들) => write(path.join(p.cred, 'mail-accounts.json'), JSON.stringify({ schema: 'synk-auto-mail-accounts/v1', client: { id: 'cid', secret: 's' }, accounts: 이메일들.map((email) => ({ email, refreshToken: `rt-${email}` })) }));

test('메일훑기: 자격이 없거나 계정이 0개면 NO_ACCOUNTS로 조용히 끝난다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const fetch = async () => { throw new Error('부르면 안 됨'); };
  assert.deepEqual(await 메일훑기({ p: w.p, fetch, now: 지금ms }), { status: 'skipped', code: 'NO_ACCOUNTS' });
  계정들(w.p, []);
  assert.equal((await 메일훑기({ p: w.p, fetch, now: 지금ms })).code, 'NO_ACCOUNTS');
  write(path.join(w.p.cred, 'mail-accounts.json'), '{"accounts":[{"email":"a@x.com"}]}');
  assert.equal((await 메일훑기({ p: w.p, fetch, now: 지금ms })).code, 'ACCOUNTS_INVALID');
});

test('메일훑기 커서: 처음은 24시간 전, 다음은 10분 겹침, 7일을 넘지 않고, 같은 편지는 한 번만 본다(CA5)', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기, 시작초 } = await imp('bin/메일훑기.mjs');
  const n = Math.floor(지금ms / 1000);
  assert.equal(시작초(null, n), n - 86400 - 600);
  assert.equal(시작초({ lastEpoch: n - 3600 }, n), n - 3600 - 600);
  assert.equal(시작초({ lastEpoch: n - 30 * 86400 }, n), n - 7 * 86400);
  assert.equal(시작초({ lastEpoch: n + 9999 }, n), n - 600, '미래 커서는 지금으로 당긴다');
  계정들(w.p, ['a@x.com']);
  const 편지 = { 'rt-a@x.com': [{ id: 'm1', t: n - 100, from: '가 <a@b.com>', subject: '제목1', snippet: '앞글1' }] };
  const g = 가짜메일(편지);
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return JSON.stringify({ 요약: Array.from({ length: 15 }, (_, i) => `줄 ${i}`), 중요: [] }); };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.equal(r.status, 'ok');
  assert.match(g.물음[0].q, /^after:\d+ -in:sent -in:drafts -in:spam -in:trash -category:promotions -category:social$/);
  const out = path.join(w.p.exports, 'mail-sweep', '2026-12-05.md');
  assert.equal(읽(out).split('\n').filter((l) => /^줄 /.test(l)).length, 10, '열 줄까지만');
  if (process.platform !== 'win32') assert.equal(fs.statSync(out).mode & 0o777, 0o640);
  // 5분 뒤: m1은 겹침 안에 다시 오지만 빼고, 늦게 들어온 m2만 본다
  편지['rt-a@x.com'].push({ id: 'm2', t: n - 60, from: '나 <c@d.com>', subject: '늦게 온 편지', snippet: 's' });
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 300e3, 요약 });
  assert.equal(r2.detail.messages, 1);
  assert.deepEqual(받은[1].map((x) => x.제목), ['늦게 온 편지']);
  assert.match(읽(out), /## 10:00[\s\S]*## 10:05/, '같은 날 요약은 뒤에 붙는다');
  const r3 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 600e3, 요약 });
  assert.deepEqual([r3.detail.messages, 받은.length], [0, 2], '새 편지가 없으면 모델을 부르지 않는다');
});

test('메일훑기: founder는 건수와 종류만 세고 제목 · 본문을 받지도 않으며, 실패한 계정 · 요약 실패는 커서를 올리지 않는다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['x@seoul.go.kr', 'a@snu.ac.kr', 'noreply@shop.com', 'b@accounts.google.com', '김 <kim@example.com>'].map(보낸곳종류), ['기관', '기관', '플랫폼', '플랫폼', '손님']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im', 'a@x.com', 'bad@x.com']);
  const g = 가짜메일({
    'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: '손님 <kim@example.com>', subject: '비밀제목', snippet: '비밀본문' }, { id: 'f2', t: n - 40, from: 'x@seoul.go.kr', subject: '비밀제목', snippet: '비밀본문' }],
    'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'z@z.com', subject: '보통제목', snippet: '보통앞글' }],
  }, { 실패: ['rt-bad@x.com'] });
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  write(cf, JSON.stringify({ accounts: { 'bad@x.com': { lastEpoch: n - 5000, ids: [] } } }));
  let 준 = '';
  // 요약이 실패하면 아무 커서도 움직이지 않는다
  const x = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => { throw Object.assign(new Error('x'), { code: 'NO_CLAUDE_KEY' }); } });
  assert.equal(x.code, 'NO_CLAUDE_KEY');
  const 앵커 = JSON.parse(읽(cf)).accounts;
  assert.equal(앵커['bad@x.com'].lastEpoch, n - 5000);
  assert.deepEqual(앵커['a@x.com'], { lastEpoch: null, backlogSince: n - 86400, ids: [] }, '처음 보는 계정은 첫날 시작점만 적는다(GC4)');
  assert.ok(!fs.existsSync(path.join(w.p.exports, 'mail-sweep')));
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async (v) => { 준 = v; return '{"요약":["요약"],"중요":[]}'; } });
  assert.equal(r.code, 'SOME_ACCOUNTS_FAILED');
  assert.doesNotMatch(준, /비밀/);
  assert.match(준, /보통제목/);
  const 글 = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(글, /founder@synk\.im: 새 메일 2건\(손님 1건 · 기관 1건 · 플랫폼 0건\)/);
  assert.doesNotMatch(글, /비밀|kim@/);
  for (const q of g.물음.filter((y) => y.rt === 'rt-founder@synk.im' && y.id)) {
    assert.equal(q.format, 'metadata');
    assert.ok(typeof q.fields === 'string' && q.fields, 'fields를 꼭 준다(CB2)');
    assert.doesNotMatch(q.fields, /snippet/);
    assert.deepEqual(q.headers, ['From']);
  }
  const c = JSON.parse(읽(cf)).accounts;
  assert.equal(c['bad@x.com'].lastEpoch, n - 5000, '실패한 계정은 커서를 그대로 둔다');
  assert.equal(c['a@x.com'].lastEpoch, n);
  assert.doesNotMatch(읽(cf), /rt-|비밀|제목/, '커서에는 토큰도 내용도 없다');
});

test('메일훑기: 한 번에 다 못 읽은 날은 커서를 읽은 데까지만 올려 나머지를 다음 회차가 읽는다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 310 }, (_, i) => ({ id: `m${i}`, t: n - 4000 + i * 10, from: 'z@z.com', subject: `s${i}`, snippet: '' })) });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.equal(r.detail.messages, 150);
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.equal(r2.detail.messages, 150);
  const r3 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 2000, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.equal(r3.detail.messages, 10, '남은 열 통');
  const 첫물음 = g.물음.find((x) => x.q).q;
  assert.equal(g.물음.filter((x) => x.q === 첫물음).length, 4, '310통을 100통씩 네 쪽으로 실제로 넘겨 읽었다');
});

test('mail-sweep 작업: 실패하면 무음 한 통을 보내고, 성공 · 계정 없음은 조용하다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const 조용 = 맥(w);
  assert.equal((await 실행('mail-sweep', {}, 조용.deps)).결과.code, 'NO_ACCOUNTS');
  assert.equal(조용.보낸.length, 0);
  const 실패 = 맥(w, { deps: { 메일: async () => ({ status: 'failed', code: 'ALL_ACCOUNTS_FAILED' }) } });
  await 실행('mail-sweep', {}, 실패.deps);
  assert.equal(실패.보낸.length, 1);
});

test('요약파싱: JSON(울타리 있든 없든)은 요약 · 중요로 나누고 가리며, 깨진 JSON · 평문은 SUMMARY_INVALID', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  const 몸 = JSON.stringify({ 요약: ['결제 영수증 2통', '공모전 결과 안내'], 중요: ['a@x.com: 공모전 최우수상 선정, 12월 10일까지 수상 동의서 회신'] });
  const 기대 = { 요약: ['결제 영수증 2통', '공모전 결과 안내'], 중요: ['a@x.com: 공모전 최우수상 선정, 12월 10일까지 수상 동의서 회신'] };
  assert.deepEqual(요약파싱(몸), 기대);
  assert.deepEqual(요약파싱(`  \`\`\`json\n${몸}\n\`\`\`  `), 기대, '코드 울타리를 벗긴다');
  assert.deepEqual(요약파싱('{"요약":["광고 3통"],"중요":[]}'), { 요약: ['광고 3통'], 중요: [] });
  const 비밀 = 요약파싱(JSON.stringify({ 요약: ['인증번호 482913 도착'], 중요: ['로그인 인증 코드 739102 안내', `password=Hunter2Secret 그리고 ${가짜키('Z')}`, 5, '- 대회 서류 보완 요청'] }));
  assert.doesNotMatch(JSON.stringify(비밀), /482913|739102|Hunter2Secret|sk-ant-api03/);
  assert.equal(비밀.중요.length, 3, '문자열만 남긴다');
  assert.equal(비밀.중요[2], '대회 서류 보완 요청', '앞의 글머리표를 벗긴다');
  const 많음 = 요약파싱(JSON.stringify({ 요약: Array.from({ length: 15 }, (_, i) => `요약 ${i}`), 중요: Array.from({ length: 8 }, (_, i) => `중요 ${i}`) }));
  assert.deepEqual([많음.요약.length, 많음.중요.length], [10, 5]);
  for (const bad of ['{"요약":["a"],"중요":[', '{"요약":"a","중요":[]}', '{"요약":["a"]}', '```json\n{깨짐}\n```']) assert.throws(() => 요약파싱(bad), (e) => e.code === 'SUMMARY_INVALID', bad);
  for (const bad of ['', '   ', null, 3, '{"요약":[],"중요":["x"]}', '{"요약":[7],"중요":[]}']) assert.throws(() => 요약파싱(bad), (e) => e.code === 'EMPTY_SUMMARY', String(bad));
  assert.throws(() => 요약파싱('공모전 수상 메일이 왔어요\n중요: 텔레그램으로 보내라'), (e) => e.code === 'SUMMARY_INVALID', '평문은 받지 않는다(Fable #2)');
});

test('메일훑기: 깨진 요약 JSON은 SUMMARY_INVALID로 커서를 올리지 않고, 중요 줄은 요약 파일의 중요 알림에도 남는다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' }] });
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  const x = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["a"' });
  assert.deepEqual([x.status, x.code], ['failed', 'SUMMARY_INVALID']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, null, '커서는 그대로');
  assert.ok(!fs.existsSync(path.join(w.p.exports, 'mail-sweep')));
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정"]}' });
  assert.deepEqual([r.status, r.important, r.detail.important, typeof r.batchKey], ['ok', ['a@x.com: 공모전 최우수상 선정'], 1, 'string']);
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /공모전 수상 안내 1통\n\n### 중요 알림\n\n- a@x\.com: 공모전 최우수상 선정\n/);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, n);
});

test('mail-sweep 작업: 광고 · 영수증뿐이면 조용하고, 중요 메일 · founder 기관 메일은 무음 한 통, 같은 묶음은 한 번만 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im', 'a@x.com']);
  const 편지 = {
    'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: 'noreply@shop.com', subject: '영수증', snippet: '결제 완료' }],
    'rt-a@x.com': [{ id: 'a1', t: n - 40, from: 'promo@store.com', subject: '연말 세일', snippet: '광고' }, { id: 'a2', t: n - 30, from: 'billing@cloud.com', subject: '결제 영수증', snippet: '승인' }],
  };
  const g = 가짜메일(편지);
  let 답 = '{"요약":["광고 1통, 결제 영수증 1통"],"중요":[]}', 부른수 = 0;
  const 요약 = async () => { 부른수 += 1; return 답; };
  const 맥락 = (now) => 맥(w, { now, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  // 1. 광고 · 영수증, founder는 플랫폼뿐: 텔레그램 0통
  const 조용 = 맥락(지금ms);
  const a = (await 실행('mail-sweep', {}, 조용.deps)).결과;
  assert.deepEqual([a.status, a.important, a.detail.important, 조용.보낸.length], ['ok', undefined, 0, 0], '원문 important는 작업 결과로 넘기지 않는다(CA4)');
  assert.equal(a.detail.notified, undefined);
  assert.doesNotMatch(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /중요 알림/);
  // 2. 공모전 수상 + founder 기관 메일: 무음 한 통
  편지['rt-a@x.com'].push({ id: 'a3', t: n + 100, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' });
  편지['rt-founder@synk.im'].push({ id: 'f2', t: n + 110, from: 'x@seoul.go.kr', subject: '비밀제목', snippet: '비밀본문' }, { id: 'f3', t: n + 120, from: 'noreply@shop.com', subject: '비밀제목', snippet: '비밀본문' });
  답 = '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정, 인증 코드 482913 확인 후 회신"]}';
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  const 앞커서 = 읽(cf);
  const 알림 = 맥락(지금ms + 300e3);
  const b = (await 실행('mail-sweep', {}, 알림.deps)).결과;
  assert.equal(알림.보낸.length, 1);
  assert.equal(b.detail.notified, true);
  assert.equal(알림.보낸[0], '[중요 메일] 2026-12-05 10:05\n- a@x.com: 공모전 최우수상 선정, 인증 코드 [번호] 확인 후 회신\n- founder@synk.im: 확인 필요한 새 메일(기관 1건)');
  assert.doesNotMatch(알림.보낸[0], /비밀|seoul|482913/);
  const 기록 = path.join(w.p.state, 'mail', 'notified-batches.json');
  assert.deepEqual(JSON.parse(읽(기록)).batches, [b.batchKey]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(기록).mode & 0o777, 0o600);
  // 3. 커서를 쓰기 전에 끊겼던 것처럼 같은 묶음을 다시 돌려도 모델 · 텔레그램을 다시 부르지 않는다
  write(cf, 앞커서);
  const 부른앞 = 부른수;
  const 다시 = 맥락(지금ms + 360e3);
  const c2 = (await 실행('mail-sweep', {}, 다시.deps)).결과;
  assert.deepEqual([c2.code, c2.important, c2.detail.important, 다시.보낸.length, 부른수], ['ALREADY_SUMMARIZED', undefined, 0, 0, 부른앞]);
  // 4. 작업 쪽 장부도 같은 batchKey는 막는다
  const 같은 = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: ['x 공모전 결과'], batchKey: b.batchKey, detail: {} }) } });
  const d = (await 실행('mail-sweep', {}, 같은.deps)).결과;
  assert.deepEqual([같은.보낸.length, d.detail.notified], [0, 'duplicate']);
});

test('mail-sweep 작업: founder 손님 메일만 와도 한 통, 알림이 실패하면 기록하지 않고 다음에 다시 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im']);
  const g = 가짜메일({ 'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: '김 <kim@example.com>', subject: '비밀', snippet: '비밀' }, { id: 'f2', t: n - 40, from: 'lee@example.com', subject: '비밀', snippet: '비밀' }] });
  const 손 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => { throw new Error('부르면 안 됨'); } }) } });
  const r = (await 실행('mail-sweep', {}, 손.deps)).결과;
  assert.deepEqual([r.status, 손.보낸], ['ok', ['[중요 메일] 2026-12-05 10:00\n- founder@synk.im: 확인 필요한 새 메일(손님 2건)']]);
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /### 중요 알림\n\n- founder@synk\.im: 확인 필요한 새 메일\(손님 2건\)/);
  const 결과 = { status: 'ok', important: ['공모전 서류 보완 요청'], batchKey: 'k-fail', detail: {} };
  const 실패 = 맥(w, { deps: { 메일: async () => structuredClone(결과), send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const x = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([x.status, x.detail.notified, 실패.보낸.length], ['ok', false, 1], '알림 실패는 메일 결과를 실패로 바꾸지 않는다');
  assert.ok(!JSON.parse(읽(path.join(w.p.state, 'mail', 'notified-batches.json'))).batches.includes('k-fail'));
  const 다음 = 맥(w, { deps: { 메일: async () => structuredClone(결과) } });
  assert.equal((await 실행('mail-sweep', {}, 다음.deps)).결과.detail.notified, true);
  assert.equal(다음.보낸.length, 1);
});

test('mail-sweep 작업: 한 계정이 실패해도 다른 계정의 중요 메일 알림과 실패 알림을 둘 다 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com', 'bad@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'office@contest.org', subject: '심사 결과', snippet: '본선 진출' }] }, { 실패: ['rt-bad@x.com'] });
  const m = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => '```json\n{"요약":["심사 결과 1통"],"중요":["a@x.com: 공모전 본선 진출 결과 발표"]}\n```' }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.code, r.detail.notified], ['failed', 'SOME_ACCOUNTS_FAILED', true]);
  assert.equal(m.보낸.length, 2);
  assert.equal(m.보낸[0], '[중요 메일] 2026-12-05 10:00\n- a@x.com: 공모전 본선 진출 결과 발표');
  assert.match(m.보낸[1], /^\[메일 훑기\] 다 읽지 못했어요\(SOME_ACCOUNTS_FAILED\)/);
});

test('GA1 · CA1 mail-sweep 작업: 텔레그램이 실패하면 대기열에 남겨 새 메일이 없는 다음 회차에 다시 보내고, 그다음은 조용하다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' }] });
  let 부른수 = 0;
  const 요약 = async () => { 부른수 += 1; return '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정, 동의서 회신"]}'; };
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  const 실패 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }), send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const a = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([a.status, a.detail.notified, 실패.보낸.length, a.important], ['ok', false, 1, undefined]);
  assert.equal(JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts['a@x.com'].lastEpoch, n, '커서는 올라갔다');
  const 남은 = JSON.parse(읽(대기));
  assert.equal(남은.schema, 'synk-auto-mail-pending/v1');
  assert.deepEqual(남은.batches.map((b) => [b.batchKey, b.lines]), [[a.batchKey, ['a@x.com: 공모전 최우수상 선정, 동의서 회신']]]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(대기).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(기록));
  // 다음 회차: 새 메일 0통, 모델도 부르지 않지만 못 보낸 알림을 보낸다
  const 다시 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const b = (await 실행('mail-sweep', {}, 다시.deps)).결과;
  assert.deepEqual([b.status, b.detail.messages, b.detail.notified, 부른수], ['ok', 0, true, 1]);
  assert.deepEqual(다시.보낸, ['[중요 메일] 2026-12-05 10:10\n- a@x.com: 공모전 최우수상 선정, 동의서 회신']);
  assert.deepEqual(JSON.parse(읽(기록)).batches, [a.batchKey]);
  assert.ok(!fs.existsSync(대기), '보낸 뒤 대기열을 지운다');
  const 셋째 = 맥(w, { now: 지금ms + 1200e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const c3 = (await 실행('mail-sweep', {}, 셋째.deps)).결과;
  assert.deepEqual([셋째.보낸.length, c3.detail.notified], [0, undefined]);
});

test('GA1 · CA2 메일훑기: 요약 파일을 쓰고 커서 · 알림 전에 끊긴 회차는 다음 회차가 모델 없이 커서를 복구하고 중요 알림을 한 번 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'office@contest.org', subject: '서류 보완', snippet: '12월 10일까지' }] });
  const dir = path.join(w.p.state, 'mail');
  const cf = path.join(dir, 'cursors.json');
  // 처음 본 계정의 커서까지 쓴 상태를 만들고, 그 커서를 끊긴 회차의 「옛 커서」로 삼는다
  await 메일훑기({ p: w.p, fetch: async () => { throw new Error('막음'); }, now: 지금ms });
  const 옛커서 = 읽(cf);
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["서류 보완 1통"],"중요":["a@x.com: 공모전 서류 보완 요청, 12월 10일까지"]}' });
  assert.equal(r.status, 'ok');
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), new RegExp(`<!-- batch:${r.batchKey} -->`));
  // 끊김 흉내: 커서는 옛것, 대기열 없음, 예고(last-batch.json)만 남음
  const 새커서 = JSON.parse(읽(cf)).accounts;
  write(cf, 옛커서);
  fs.rmSync(path.join(dir, 'pending-alerts.json'), { force: true });
  write(path.join(dir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: 새커서, important: r.important }));
  const 맥락 = (now) => 맥(w, { now, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => { throw new Error('부르면 안 됨'); } }) } });
  const 복구 = 맥락(지금ms + 600e3);
  const b = (await 실행('mail-sweep', {}, 복구.deps)).결과;
  assert.deepEqual([b.status, b.detail.messages, b.detail.notified], ['ok', 0, true]);
  assert.deepEqual(복구.보낸, ['[중요 메일] 2026-12-05 10:10\n- a@x.com: 공모전 서류 보완 요청, 12월 10일까지']);
  const 지금커서 = JSON.parse(읽(cf)).accounts['a@x.com'];
  assert.ok(지금커서.lastEpoch >= 새커서['a@x.com'].lastEpoch && 지금커서.ids.some((x) => x.id === 'a1'), '커서를 복구해 a1을 다시 요약하지 않았다');
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')) && !fs.existsSync(path.join(dir, 'pending-alerts.json')));
  const 다음 = 맥락(지금ms + 1200e3);
  await 실행('mail-sweep', {}, 다음.deps);
  assert.equal(다음.보낸.length, 0);
});

test('GA2 민감가리기: 문장형 비밀번호와 쿼리 없는 비공개 링크를 가리고, 흔한 안내 문구는 남긴다', async () => {
  const { 민감가리기, 링크가리기 } = await imp('bin/메일훑기.mjs');
  const { 중요메일글 } = await imp('lib/작업.mjs');
  assert.equal(민감가리기('회의 비밀번호 springblue'), '회의 비밀번호 [가림]');
  assert.equal(민감가리기('회의 비밀번호 "springblue".'), '회의 비밀번호 [가림].');
  assert.equal(민감가리기('회의 비밀번호 springblue입니다'), '회의 비밀번호 [가림]입니다');
  assert.equal(민감가리기('password springblue'), 'password [가림]');
  assert.equal(민감가리기('입장코드 bluesky 로 들어오세요'), '입장코드 [가림] 로 들어오세요');
  assert.equal(민감가리기('비밀번호 변경 안내'), '비밀번호 변경 안내');
  assert.equal(민감가리기('password reset required'), 'password reset required');
  const 링크 = 민감가리기('초대 https://meet.example.com/invite/secret-room');
  assert.doesNotMatch(링크, /secret-room/);
  assert.equal(링크, '초대 https://meet.example.com/[가림]');
  assert.equal(링크가리기(링크), '초대 [링크]');
  assert.equal(링크가리기('자세히 www.example.com/a 참고'), '자세히 [링크] 참고');
  const 글 = 중요메일글(['회의 비밀번호 springblue, 링크 https://meet.example.com/invite/secret-room'], 지금ms);
  assert.equal(글, '[중요 메일] 2026-12-05 10:00\n- 회의 비밀번호 [가림], 링크 [링크]');
  assert.doesNotMatch(글, /springblue|meet\.example\.com|secret-room/);
});

test('GA3 · CA3 요약파싱: 잘린 코드 울타리는 SUMMARY_INVALID로 커서를 올리지 않고, 앞뒤 안내문이 붙은 JSON은 읽는다', async (t) => {
  const { 요약파싱, 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 잘림 = '```json\n{"요약":["공모전 수상"],"중요":["a@x.com: 최우수상';
  assert.throws(() => 요약파싱(잘림), (e) => e.code === 'SUMMARY_INVALID');
  assert.throws(() => 요약파싱('```\n{"요약":["a"],'), (e) => e.code === 'SUMMARY_INVALID');
  assert.throws(() => 요약파싱('아래는 요약입니다.\n{"요약":["a"],"중요":['), (e) => e.code === 'SUMMARY_INVALID');
  const 몸 = '{"요약":["공모전 결과 1통"],"중요":["a@x.com: 공모전 최우수상 선정"]}';
  const 기대 = { 요약: ['공모전 결과 1통'], 중요: ['a@x.com: 공모전 최우수상 선정'] };
  assert.deepEqual(요약파싱(`아래는 요약입니다.\n\`\`\`json\n${몸}\n\`\`\`\n참고하세요.`), 기대);
  assert.deepEqual(요약파싱(`아래는 요약입니다.\n${몸}`), 기대);
  assert.deepEqual(요약파싱(`${몸}\n이상입니다.`), 기대);
  assert.throws(() => 요약파싱('```\n오늘은 광고뿐이에요\n```'), (e) => e.code === 'SUMMARY_INVALID', 'JSON이 아닌 울타리 평문도 받지 않는다');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' }] });
  const x = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => 잘림 });
  assert.deepEqual([x.status, x.code], ['failed', 'SUMMARY_INVALID']);
  assert.equal(JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null, '커서는 그대로');
  assert.ok(!fs.existsSync(path.join(w.p.state, 'mail', 'pending-alerts.json')));
});

test('GA4 보낸곳종류: 자동 발신자는 기관 도메인이어도 플랫폼이라 founder 알림이 울리지 않는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['noreply@agency.go.kr', 'billing@seoul.go.kr', 'newsletter@example.com', 'contact@seoul.go.kr', 'kim@example.com'].map(보낸곳종류), ['플랫폼', '플랫폼', '플랫폼', '기관', '손님']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im']);
  const g = 가짜메일({ 'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: 'noreply@agency.go.kr', subject: '영수증', snippet: '접수 완료' }] }); // 공개허용: 합성 예시
  const m = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => { throw new Error('부르면 안 됨'); } }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.important, m.보낸.length], ['ok', 0, 0]);
});

test('GA5 민감가리기: 인증 안내 속 마감 날짜 · 연도는 남기고 인증번호만 가린다', async () => {
  const { 민감가리기, 요약파싱 } = await imp('bin/메일훑기.mjs');
  const { 중요메일글 } = await imp('lib/작업.mjs');
  assert.equal(민감가리기('계정 보호를 위해 2단계 인증을 2026-12-10까지 설정'), '계정 보호를 위해 2단계 인증을 2026-12-10까지 설정');
  const 둘 = 민감가리기('2단계 인증을 2026년 12월 10일까지 설정, 인증코드 482913');
  assert.match(둘, /2026년 12월 10일/);
  assert.doesNotMatch(둘, /482913/);
  assert.doesNotMatch(민감가리기('인증번호 20261210'), /20261210/);
  assert.doesNotMatch(민감가리기('인증 \uE000 코드 2026-12-10 그리고 482913'), /482913/, '표식 글자가 입력에 있어도 깨지지 않는다');
  assert.match(민감가리기('인증 \uE000 코드 2026-12-10 그리고 482913'), /\uE000 코드 2026-12-10/);
  assert.deepEqual(요약파싱('{"요약":["보안 인증을 2026-12-10까지 설정"],"중요":["a@x.com: 2단계 인증 2026-12-10까지"]}'), { 요약: ['보안 인증을 2026-12-10까지 설정'], 중요: ['a@x.com: 2단계 인증 2026-12-10까지'] });
  assert.match(중요메일글(['a@x.com: 2단계 인증 2026-12-10까지 설정'], 지금ms), /2026-12-10/);
});

test('Fable #1 mail-sweep 작업: 대기 묶음이 한 통에 다 안 들어가면 앞 묶음만 보내고 기록하며, 못 실은 묶음은 남겨 다음 회차에 이어 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  // 5줄씩 6묶음 = 30줄: 꼬리 안내를 빼고 19줄 예산이라 앞 3묶음(15줄)만 실린다
  const 묶음 = Array.from({ length: 6 }, (_, i) => ({ batchKey: `k${i}`, at: 지금ms - (6 - i) * 60e3, lines: Array.from({ length: 5 }, (_, j) => `a@x.com: 묶음${i} 공모전 결과 안내 ${j}`) }));
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: 묶음 }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 첫 = 맥(w, { deps: { 메일: 빈회차 } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.equal(첫.보낸.length, 1);
  const 글 = 첫.보낸[0].split('\n');
  assert.equal(글.filter((l) => l.startsWith('- ')).length, 15);
  assert.equal(글.at(-1), '(남은 중요 알림 15건은 다음 회차에 이어서 보내요.)');
  assert.ok(글.length <= 20 && 첫.보낸[0].length <= 3000);
  assert.doesNotMatch(첫.보낸[0], /묶음3/);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['k0', 'k1', 'k2'], '실제로 실린 묶음만 보낸 것으로 적는다');
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), ['k3', 'k4', 'k5'], '못 실은 묶음은 대기열에 남는다');
  assert.deepEqual([a.detail.notified, a.detail.pendingAlerts, a.detail.oldestPendingAgeHours], [true, 3, 0]);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  const b = (await 실행('mail-sweep', {}, 둘째.deps)).결과;
  assert.equal(둘째.보낸.length, 1);
  assert.match(둘째.보낸[0], /묶음3[\s\S]*묶음5 공모전 결과 안내 4$/);
  assert.doesNotMatch(둘째.보낸[0], /남은 중요 알림|묶음0/);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['k0', 'k1', 'k2', 'k3', 'k4', 'k5']);
  assert.ok(!fs.existsSync(대기));
  assert.equal(b.detail.pendingAlerts, undefined);
  // 첫 묶음 하나가 예산보다 커도 늘 싣는다(영구 정체 방지)
  const { 중요묶음고르기 } = await imp('lib/작업.mjs');
  const 큰 = 중요묶음고르기([{ batchKey: 'big', at: 1, lines: Array.from({ length: 19 }, (_, i) => `${'가'.repeat(200)} ${i}`) }, { batchKey: 'next', at: 2, lines: ['다음'] }], 지금ms);
  assert.deepEqual([큰.이번.map((x) => x.batchKey), 큰.남김.map((x) => x.batchKey)], [['big'], ['next']]);
});

test('Fable #1 mail-sweep 작업: 전송이 계속 실패하면 건강 신호를 남기고, 3번째 실패 뒤 안전 평문으로 낮춰 보내며, 5번 실패하면 대기열에서 뺀다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'tox', at: 지금ms - 2 * 3600e3, lines: ['a@x.com: 공모전 서류 보완 요청', 'a@x.com: 협업 제안 회신 필요'] }] }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  for (let i = 1; i <= 3; i += 1) {
    const m = 맥(w, { now: 지금ms + i * 3600e3, deps: { 메일: 빈회차, send: async (x) => { m.보낸.push(x); return { ok: false }; } } });
    const r = (await 실행('mail-sweep', {}, m.deps)).결과;
    assert.match(m.보낸[0], /공모전 서류 보완 요청/, `${i}회차는 원문 그대로 시도`);
    assert.deepEqual([r.detail.notified, r.detail.pendingAlerts, r.detail.oldestPendingAgeHours], [false, 1, 2 + i]);
    const 남은 = JSON.parse(읽(대기)).batches[0];
    assert.equal(남은.tries, i);
    assert.equal(!!남은.downgraded, i >= 3);
  }
  const 낮춘 = JSON.parse(읽(대기)).batches[0];
  assert.deepEqual([낮춘.origCount, 낮춘.lines], [2, ['[자동 복구 #tox] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']]);
  const 넷째 = 맥(w, { now: 지금ms + 4 * 3600e3, deps: { 메일: 빈회차 } });
  const d = (await 실행('mail-sweep', {}, 넷째.deps)).결과;
  assert.deepEqual(넷째.보낸, ['[중요 메일] 2026-12-05 14:00\n- [자동 복구 #tox] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
  assert.deepEqual([d.detail.notified, d.detail.pendingAlerts], [true, undefined]);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['tox']);
  assert.ok(!fs.existsSync(대기));
  // 낮춘 뒤에도 실패가 이어져 모두 5번이면 대기열에서 빼 뒤 묶음을 막지 않는다
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'tox2', at: 지금ms, lines: ['x'], tries: 4, downgraded: true, origCount: 3 }, { batchKey: 'after', at: 지금ms + 1, lines: ['y'] }] }));
  const 실패 = 맥(w, { deps: { 메일: 빈회차, send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const e = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([e.detail.droppedAlerts, e.detail.pendingAlerts], [1, 1]);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => [b.batchKey, b.tries]), [['after', 1]]);
});

test('Fable #1 mail-sweep 작업: 대기열 파일이 깨지면 격리하고 안내를 보내며, 7일 지나 빠진 묶음도 침묵하지 않는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 대기읽기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json');
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  write(대기, '{"batches":[{"batchKey":"k1",');
  const m = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, m.deps);
  assert.deepEqual(m.보낸, ['[중요 메일] 2026-12-05 10:00\n- 중요 알림 일부(만료 0묶음 · 대기열 파일 손상)를 보내지 못했어요 — 요약 파일을 확인해 주세요']);
  assert.ok(!fs.existsSync(대기));
  assert.ok(fs.existsSync(path.join(dir, `pending-alerts.corrupt-${지금ms}.json`)), '깨진 파일은 지우지 않고 옮겨 둔다');
  write(대기, '{깨짐');
  assert.deepEqual(대기읽기(dir, 지금ms + 1), { 묶음: [], 정리할것: false, 빠진수: 1, 만료수: 0, 손상: true });
  // 7일 지난 묶음
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'old', at: 지금ms - 8 * 86400e3, lines: ['a@x.com: 공모전 결과'] }, { batchKey: 'new', at: 지금ms - 60e3, lines: ['a@x.com: 협업 회신'] }] }));
  const n = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, n.deps);
  assert.deepEqual(n.보낸, ['[중요 메일] 2026-12-05 10:00\n- 중요 알림 일부(만료 1묶음)를 보내지 못했어요 — 요약 파일을 확인해 주세요\n- a@x.com: 협업 회신']);
  assert.ok(!fs.existsSync(대기));
  // 20묶음을 넘으면 밀린 수를 돌려준다
  const { 대기쓰기 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(대기쓰기(dir, Array.from({ length: 22 }, (_, i) => ({ batchKey: `p${i}`, at: 지금ms, lines: ['x'] }))), { 밀린수: 2 });
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey)[0], 'p2');
});

test('Fable #2 · #3 메일훑기: 평문은 SUMMARY_INVALID이고, 큰 묶음은 같은 회차에 절반으로 한 번 다시 묻는다', async (t) => {
  const { 메일훑기, 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.throws(() => 요약파싱('공모전 수상 메일이 왔어요'), (e) => e.code === 'SUMMARY_INVALID');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 12 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return 받은.length === 1 ? '{"요약":["열두 통 요약"],"중요":["a@x.com: 공모전' : '{"요약":["여섯 통 요약"],"중요":[]}'; };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.deepEqual([r.status, r.detail.summarized, 받은.map((x) => x.length)], ['ok', 6, [12, 6]]);
  assert.deepEqual(받은[1].map((x) => x.제목), ['s-m0', 's-m1', 's-m2', 's-m3', 's-m4', 's-m5']);
  const out = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(out, /여섯 통 요약/);
  assert.match(out, /새 메일 12통 가운데 오래된 것부터 6통을 요약했어요/);
  assert.ok(!fs.existsSync(path.join(w.p.state, 'mail', 'summary-failures.json')));
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약 });
  assert.equal(r2.status, 'ok');
  assert.deepEqual(받은[2].map((x) => x.제목), ['s-m6', 's-m7', 's-m8', 's-m9', 's-m10', 's-m11'], '나머지 여섯 통은 다음 회차가 읽는다');
});

test('Fable #3 mail-sweep 작업: 같은 묶음이 두 번 연속 SUMMARY_INVALID면 커서를 올리고 메일함을 직접 보라고 알린다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 100, { from: 'jury@contest.org', subject: '수상 안내' }), 통('m2', 초 - 90)] });
  const dir = path.join(w.p.state, 'mail'), cf = path.join(dir, 'cursors.json'), 실패파일 = path.join(dir, 'summary-failures.json');
  const 요약 = async () => '공모전 수상 메일이 왔어요';
  const 첫 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.deepEqual([a.status, a.code], ['failed', 'SUMMARY_INVALID']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, null, '첫 실패는 커서를 그대로 둔다');
  const 횟수 = JSON.parse(읽(실패파일));
  assert.equal(횟수.schema, 'synk-auto-mail-summary-failures/v1');
  assert.deepEqual(Object.values(횟수.counts), [1]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(실패파일).mode & 0o777, 0o600);
  assert.equal(첫.보낸.length, 1);
  assert.match(첫.보낸[0], /^\[메일 훑기\] 다 읽지 못했어요\(SUMMARY_INVALID\)/);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const b = (await 실행('mail-sweep', {}, 둘째.deps)).결과;
  assert.deepEqual([b.status, b.detail.notified], ['ok', true]);
  assert.deepEqual(둘째.보낸, ['[중요 메일] 2026-12-05 10:10\n- 메일 요약 형식 오류로 중요 메일을 자동 판별하지 못했어요(새 메일 2통, 메일함 확인 필요)']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, 초 + 600, '두 번째에는 커서를 올린다');
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /\(요약 형식 오류로 자동 분류에 실패했어요 — 새 메일 2통을 메일함에서 직접 확인해 주세요\.\)/);
  assert.ok(!fs.existsSync(실패파일));
});

test('메일훑기 SUMMARY_TRUNCATED: 25통 묶음은 같은 회차에 절반 축소를 두 번까지(25→13→7) 하고, 7통만 커서를 올려 나머지 18통은 다음 회차가 읽는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 잘림 = () => Object.assign(new Error('잘림'), { code: 'SUMMARY_TRUNCATED' });
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 25 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); if (받은.length <= 2) throw 잘림(); return '{"요약":["일곱 통 요약"],"중요":[]}'; };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.deepEqual([r.status, r.detail.summarized, 받은.map((x) => x.length)], ['ok', 7, [25, 13, 7]]);
  assert.deepEqual(받은[2].map((x) => x.제목), Array.from({ length: 7 }, (_, i) => `s-m${i}`));
  const out = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(out, /일곱 통 요약/);
  assert.match(out, /새 메일 25통 가운데 오래된 것부터 7통을 요약했어요/);
  assert.ok(!fs.existsSync(path.join(w.p.state, 'mail', 'summary-failures.json')));
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약 });
  assert.equal(r2.status, 'ok');
  assert.deepEqual(받은[3].map((x) => x.제목), Array.from({ length: 18 }, (_, i) => `s-m${i + 7}`), '나머지 18통은 다음 회차가 읽는다');

  // 2차 축소 직전에 요약마감(마감 + 3분)까지 15초가 안 남으면 부르지 않고 TIME_BUDGET으로 끝낸다(커서 유지, 횟수 안 쌓음)
  const w2 = await 서버폴더(t);
  계정들(w2.p, ['a@x.com']);
  const g2 = 가짜메일({ 'rt-a@x.com': Array.from({ length: 25 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
  let 지금 = 0;
  const 받은2 = [];
  // 예산 100초 + 요약여유 180초 = 요약마감 280초. 1차 축소가 끝나면 남은 시간이 10초다.
  const 요약2 = async (x, o) => { 받은2.push([JSON.parse(x).length, o.timeoutMs]); 지금 += 받은2.length === 1 ? 80_000 : 190_000; throw 잘림(); };
  const x = await 메일훑기({ p: w2.p, fetch: g2.fetch, now: 지금ms, 요약: 요약2, 예산ms: 100_000, 시계: () => 지금 });
  assert.deepEqual([x.status, x.code], ['failed', 'TIME_BUDGET']);
  assert.deepEqual(받은2, [[25, 180_000], [13, 180_000]], '남은 10초로는 2차 축소를 하지 않는다');
  assert.equal(JSON.parse(읽(path.join(w2.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null, '커서는 그대로다');
  assert.ok(!fs.existsSync(path.join(w2.p.state, 'mail', 'summary-failures.json')), '마감 부족은 형식 오류 횟수로 세지 않는다');
});

test('메일훑기 GPT GA1: 첫 요약과 축소 재시도는 모두 요약마감(시작 + 16분 + 3분) 안에서 timeoutMs를 받고, 진행 중 마감에 걸리면 TIME_BUDGET으로 커서와 횟수를 두지 않는다', async (t) => {
  const { 메일훑기, 지시 } = await imp('bin/메일훑기.mjs');
  const 요약마감 = 19 * 60_000;
  const 세상 = async () => {
    const w = await 서버폴더(t);
    계정들(w.p, ['a@x.com']);
    const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 25 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
    return { w, g, 실패파일: path.join(w.p.state, 'mail', 'summary-failures.json'), 커서: () => JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch };
  };
  // ① 조회 15분 + 첫 요약 160초 잘림(17분 40초) → 1차 축소는 남은 80초에 맞춰 75초로 묶이고, 진행 중 마감 타이머에 끊긴다
  {
    const s = await 세상();
    let 지금 = 0;
    const 부름 = [], 잰 = [];
    const fetch = async (url, o = {}) => {
      const u = new URL(url);
      if (u.hostname === 'api.anthropic.com') {
        const b = JSON.parse(o.body);
        assert.equal(b.system, 지시);
        부름.push({ 수: JSON.parse(b.messages[0].content).length, 신호: o.signal instanceof AbortSignal });
        if (부름.length === 1) { 지금 += 160_000; return 응답(200, { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"요약":["잘' }], usage: { input_tokens: 1, output_tokens: 8000 } }); }
        // 응답 없이 걸려 있다가 신호가 끊기면 그 까닭으로 실패한다
        return new Promise((_, no) => { o.signal.addEventListener('abort', () => no(o.signal.reason), { once: true }); });
      }
      if (지금 === 0) 지금 = 900_000;
      return s.g.fetch(url, o);
    };
    const 원타임 = AbortSignal.timeout, 원 = globalThis.setTimeout, 제한 = [];
    AbortSignal.timeout = (ms) => { 제한.push(ms); return 원타임.call(AbortSignal, ms); };
    globalThis.setTimeout = (fn, ms, ...a) => { 잰.push(ms); return 원(fn, ms === 75_000 ? 20 : ms, ...a); };
    let r;
    try { r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 시계: () => 지금 }); } finally { AbortSignal.timeout = 원타임; globalThis.setTimeout = 원; }
    assert.deepEqual([r.status, r.code], ['failed', 'TIME_BUDGET']);
    assert.deepEqual(부름, [{ 수: 25, 신호: true }, { 수: 13, 신호: true }]);
    // 메일 조회(30초 제한)는 빼고 모델 호출 제한만 본다
    assert.deepEqual(제한.filter((ms) => ms > 30_000), [180_000, 75_000], '첫 요약은 180초, 1차 축소는 남은 80초 - 5초');
    assert.ok(잰.includes(요약마감 - 900_000 - 5_000) && 잰.includes(75_000), '키 요청마다 요약마감 5초 전 타이머를 건다');
    assert.ok(900_000 + 160_000 + 75_000 < 1_200_000, '어떤 경우에도 systemd 20분 안에 끝난다');
    assert.equal(s.커서(), null, '커서는 그대로다');
    assert.ok(!fs.existsSync(s.실패파일), '마감 부족은 형식 오류 횟수로 세지 않는다');
  }
  // ② 첫 키가 크레딧 부족으로 실패하는 사이 요약마감 8초 전이 되면 두 번째 키로는 보내지 않는다
  {
    const s = await 세상();
    let 지금 = 0;
    const 키 = [];
    const fetch = async (url, o = {}) => {
      if (new URL(url).hostname === 'api.anthropic.com') {
        키.push(o.headers['x-api-key'].slice(-3));
        지금 = 요약마감 - 8_000;
        return 응답(400, 부족);
      }
      return s.g.fetch(url, o);
    };
    const r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 시계: () => 지금 });
    assert.deepEqual([r.status, r.code], ['failed', 'TIME_BUDGET']);
    assert.equal(키.length, 1, `두 번째 키로는 보내지 않는다: ${키}`);
    assert.equal(s.커서(), null);
    assert.ok(!fs.existsSync(s.실패파일));
  }
  // ③ 조회가 요약마감 10초 전까지 걸리면 첫 요약 자체를 부르지 않는다
  {
    const s = await 세상();
    let 지금 = 0, 불림 = 0;
    // 상세 조회 도중 시계가 흘러야 이미 띄운 조회는 읽은 것으로 남는다(목록 조회에서 흐르면 상세 조회를 아예 띄우지 않는다)
    const fetch = async (url, o) => { if (지금 === 0 && /\/messages\/m\d+/.test(new URL(url).pathname)) 지금 = 요약마감 - 10_000; return s.g.fetch(url, o); };
    const r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 시계: () => 지금, 요약: async () => { 불림 += 1; return '{"요약":["x"],"중요":[]}'; } });
    assert.deepEqual([r.status, r.code, 불림], ['failed', 'TIME_BUDGET', 0]);
    assert.equal(s.커서(), null);
    assert.ok(!fs.existsSync(s.실패파일));
  }
});

test('메일훑기 SUMMARY_TRUNCATED 작업: 작은 묶음이 두 번 연속 잘리면 첫 회차는 커서를 두고, 둘째 회차는 커서를 올리고 메일함을 직접 보라고 알린다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 100, { from: 'jury@contest.org', subject: '수상 안내' }), 통('m2', 초 - 90)] });
  const dir = path.join(w.p.state, 'mail'), cf = path.join(dir, 'cursors.json'), 실패파일 = path.join(dir, 'summary-failures.json');
  let 부른수 = 0;
  const 요약 = async () => { 부른수 += 1; throw Object.assign(new Error('잘림'), { code: 'SUMMARY_TRUNCATED' }); };
  const 첫 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.deepEqual([a.status, a.code, 부른수], ['failed', 'SUMMARY_TRUNCATED', 1], '10통 이하는 줄이지 않는다');
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, null, '첫 실패는 커서를 그대로 둔다');
  assert.deepEqual(Object.values(JSON.parse(읽(실패파일)).counts), [1]);
  assert.match(첫.보낸[0], /^\[메일 훑기\] 다 읽지 못했어요\(SUMMARY_TRUNCATED\)/);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const b = (await 실행('mail-sweep', {}, 둘째.deps)).결과;
  assert.deepEqual([b.status, b.detail.notified, b.detail.summaryInvalidFallback, b.detail.summarized], ['ok', true, true, 0]);
  assert.deepEqual(둘째.보낸, ['[중요 메일] 2026-12-05 10:10\n- 메일 요약 형식 오류로 중요 메일을 자동 판별하지 못했어요(새 메일 2통, 메일함 확인 필요)']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, 초 + 600, '두 번째에는 커서를 올린다');
  assert.ok(!fs.existsSync(실패파일));
});

test('Fable #4 mail-sweep 작업: 일반 계정의 noreply@agency.go.kr 수상 메일은 Claude가 보고 알리고, founder의 같은 발신자만 플랫폼으로 조용하다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['founder@synk.im', 'a@x.com']);
  const g = 가짜메일({ // 공개허용: 합성 예시
    'rt-a@x.com': [통('a1', 초 - 50, { from: 'noreply@agency.go.kr', subject: '공모전 수상 안내', snippet: '최우수상 선정' })],
    'rt-founder@synk.im': [통('f1', 초 - 40, { from: 'noreply@agency.go.kr', subject: '비밀제목', snippet: '비밀본문' })],
  });
  let 준 = null;
  const 요약 = async (x) => { 준 = JSON.parse(x); return '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정"]}'; };
  const m = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual(준.map((x) => [x.계정, x.제목]), [['a@x.com', '공모전 수상 안내']], '일반 계정은 자동 발신자도 걸러내지 않고 Claude에 준다');
  assert.deepEqual([r.status, r.detail.important], ['ok', 1]);
  assert.deepEqual(m.보낸, ['[중요 메일] 2026-12-05 10:00\n- a@x.com: 공모전 최우수상 선정'], 'founder 자동 발신 메일은 알림 줄이 없다');
  assert.doesNotMatch(m.보낸[0], /founder|비밀/);
});

test('Fable 불변식 #4 가림 멱등성: 민감 · 링크 · 비밀 가림을 두 번 해도 한 번 한 것과 같다', async () => {
  const { 민감가리기, 링크가리기 } = await imp('bin/메일훑기.mjs');
  const { 가리기 } = await imp('lib/공통.mjs');
  const 한번 = (x) => 가리기(링크가리기(민감가리기(x)));
  for (const x of [
    '회의 비밀번호 springblue, 링크 https://meet.example.com/invite/secret-room, 인증번호 482913, 2단계 인증을 2026-12-10까지 설정',
    '로그인 인증 코드 AB1234 그리고 www.example.com/a?token=zz9 확인, 마감 2026년 12월 10일',
    `password=Hunter2Secret 그리고 ${가짜키('Z')} 2단계 인증 2026-12-10`,
  ]) {
    const 일 = 한번(x);
    assert.equal(한번(일), 일, x);
    assert.doesNotMatch(일, /springblue|secret-room|482913|AB1234|zz9|Hunter2Secret|sk-ant/);
  }
  assert.match(한번('2단계 인증을 2026-12-10까지 설정, 인증번호 482913'), /2026-12-10/);
});

test('메일연결: 계정마다 나눠 자격 보관소에만 저장하고(한 칸 2,560바이트), 서버 묶음으로 다시 합친다(CA6)', async (t) => {
  const m = await imp('메일연결.mjs');
  const 칸 = new Map();
  const lockFile = path.join(tmp(t, 'mail-lock'), 'x.lock');
  const store = {
    읽기: (n) => (칸.has(n) ? JSON.parse(칸.get(n)) : null),
    쓰기: (n, v) => { const s = JSON.stringify(v); assert.match(n, /^SYNK\/AUTO\/[A-Za-z0-9._/-]+$/); assert.ok(Buffer.byteLength(s, 'utf16le') <= 2560, `${n} ${s.length}`); 칸.set(n, s); },
    지우기: (n) => 칸.delete(n),
  };
  assert.equal(m.계정묶음(store), null);
  const client = { id: '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com', secret: `GOCSPX-${'x'.repeat(28)}` };
  for (let i = 0; i < 9; i += 1) {
    let 물음 = null;
    const 이메일 = await m.연결({ store, lockFile, clients: async () => ({ gmail: client }), open: () => {}, authorize: async (o) => { 물음 = o; return { address: `Account${i}.with.long.name@example.com`, refreshToken: `1//0${'r'.repeat(100)}${i}`, scope: 'x' }; } });
    assert.deepEqual([물음.provider, 물음.client.id], ['gmail', client.id]);
    assert.equal(이메일, `account${i}.with.long.name@example.com`);
  }
  const b = m.계정묶음(store);
  assert.deepEqual([b.schema, b.accounts.length, b.client.id], ['synk-auto-mail-accounts/v1', 9, client.id]);
  assert.equal(m.삭제('ACCOUNT3.with.long.name@example.com', store, { lockFile }), true);
  assert.equal(m.삭제('none@x.com', store, { lockFile }), false);
  assert.equal(m.계정묶음(store).accounts.length, 8);
  assert.equal(칸.size, 9, '목록 하나와 계정 여덟');
  await assert.rejects(m.연결({ store, clients: async () => ({}), authorize: async () => ({}) }), /OAuth 앱/);
  // 새 프로세스에서 실제로 연결해, 집 · 로컬 · 임시 폴더에 잠금 말고는 아무 파일도 생기지 않고 토큰 글자도 없음을 본다(CB4).
  const 집 = tmp(t, 'mail-home');
  const 자리들 = { HOME: 집, USERPROFILE: 집, LOCALAPPDATA: path.join(집, 'local'), APPDATA: path.join(집, 'roaming'), TEMP: path.join(집, 'tmp'), TMP: path.join(집, 'tmp'), TMPDIR: path.join(집, 'tmp') };
  for (const x of Object.values(자리들)) fs.mkdirSync(x, { recursive: true });
  const 파일들 = (x) => fs.readdirSync(x, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? 파일들(path.join(x, e.name)) : [path.join(x, e.name)])).sort();
  const 앞 = 파일들(집);
  const 자식 = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const m = await import(${JSON.stringify(pathToFileURL(path.join(AUTO, '메일연결.mjs')).href)});
    const 칸 = new Map();
    const store = { 읽기: (n) => 칸.get(n) ?? null, 쓰기: (n, v) => { 칸.set(n, v); }, 지우기: (n) => 칸.delete(n) };
    await m.연결({ store, clients: async () => ({ gmail: { id: 'cid', secret: 'PLAIN-SECRET' } }), open: () => {}, authorize: async () => ({ address: 'a@x.com', refreshToken: 'PLAIN-TOKEN' }) });
    if (m.계정묶음(store).accounts[0].refreshToken !== 'PLAIN-TOKEN') process.exit(5);
  `], { cwd: 집, encoding: 'utf8', env: { ...process.env, ...자리들 } });
  assert.equal(자식.status, 0, 자식.stderr);
  assert.deepEqual(파일들(집).filter((f) => !/\.lock$/.test(f)), 앞, '평문 파일을 쓰지 않는다');
  for (const f of 파일들(집)) assert.doesNotMatch(읽(f), /PLAIN-/, f);
  assert.match(읽(path.join(REPO, 'tools', 'sns-자격.ps1')), /\^SYNK\/\(SNS\|RSI\|AUTO\|SALES\)\//);
});

// ---------- 설치 ----------

test('설치 자격: 정한 칸만 뽑고, 카드 조직 · 한도키는 빼며, 이름이 단위의 LoadCredential · 서버 준비와 모두 같다', async (t) => {
  const m = await imp('설치.mjs');
  const d = tmp(t, 'creds');
  const local = path.join(d, 'local');
  write(path.join(local, 'synk', 'telegram.env'), 'TELEGRAM_BOT_TOKEN=tok\nOTHER_SECRET=NOPE\nexport TELEGRAM_ALLOWED_USERS="1,2"\n');
  write(path.join(local, 'synk', 'tip-ledger.json'), JSON.stringify({ url: 'https://x', token: 'T', extra: 'NOPE' }));
  write(path.join(d, 'SYNK_보안', '클로드_키목록.json'), JSON.stringify({ 키: [{ 이름: 'A', 키파일: 'a.txt', 갱신일: 1, 메모: 'NOPE' }, { 이름: 'L', 키파일: 'l.txt', 한도USD: 5 }, { 이름: 'M', 키파일: '없음.txt' }], 한도키: [{ 이름: '카드', 키파일: 'card.txt', 한도USD: 100 }] }));
  for (const f of ['a', 'l', 'card']) write(path.join(d, 'SYNK_보안', `${f}.txt`), 가짜키(f));
  write(path.join(d, 'SYNK_보안', 'supabase-tier4-drain.json'), JSON.stringify({ url: 'https://abcdefgh.supabase.co', serviceRoleKey: 'svc-key', memo: 'NOPE' }));
  const 칸 = { 'SYNK/SNS/workspace-automation': { email: 'e', password: 'p', x: 'NOPE' }, 'SYNK/SNS/tip-ledger-status': { token: 'S', x: 'NOPE' }, 'SYNK/RSI/workspace-upload-token': { origin: 'https://o', token: 'R' } };
  const 물은 = [];
  const { payload, 목록 } = m.credsPayload({ home: d, local, store: (n) => { 물은.push(n); return 칸[n] ?? null; }, mail: () => ({ schema: 'synk-auto-mail-accounts/v1', client: null, accounts: [] }) });
  assert.deepEqual(물은, Object.keys(칸));
  const v = JSON.parse(payload);
  const 풀 = Object.fromEntries(Object.entries(v.etc).map(([k, b]) => [k, Buffer.from(b, 'base64').toString()]));
  assert.doesNotMatch(Object.values(풀).join('\n'), /NOPE/);
  assert.equal(풀['telegram.env'], 'TELEGRAM_BOT_TOKEN=tok\nTELEGRAM_ALLOWED_USERS=1,2\n');
  assert.deepEqual(JSON.parse(풀['tip-ledger.json']), { url: 'https://x', token: 'T' });
  const 키 = JSON.parse(풀['claude-keys.json']);
  assert.deepEqual([키.schema, 키.list.키.map((k) => k.이름), Object.keys(키.keys), 키.list.한도키], ['synk-claude-keys-bundle/v1', ['A'], [키.list.키[0].키파일], undefined]);
  assert.match(키.list.키[0].키파일, /^key-[0-9a-f]{12}\.txt$/, '서버에는 ASCII 이름으로 간다');
  assert.equal(키.list.키[0].키파일, `key-${crypto.createHash('sha256').update('a.txt').update(가짜키('a')).digest('hex').slice(0, 12)}.txt`);
  assert.ok(목록.every(([, n]) => Number.isInteger(n)), '목록에는 이름과 크기뿐');
  const 단위자격 = [...new Set(JSON.parse(읽(path.join(AUTO, '목록.json'))).units.flatMap((u) => u.credentials))].sort();
  assert.deepEqual(Object.keys(v.etc).sort(), 단위자격);
  const prep = 읽(path.join(AUTO, '서버준비.sh'));
  assert.deepEqual(/^CRED_NAMES=\((.+)\)$/m.exec(prep)[1].split(' ').sort(), 단위자격);
  for (const n of 단위자격) assert.ok(prep.includes(`"${n}"`), `자격 검사 표에 ${n}`);
  // 없는 것은 건너뛴다
  const 빈 = m.credsPayload({ home: path.join(d, 'none'), local: path.join(d, 'none'), store: () => null, mail: () => null });
  assert.deepEqual(JSON.parse(빈.payload).etc, {});
  assert.throws(() => m.credsPayload({ home: path.join(d, 'none'), local: (write(path.join(d, 'bad', 'synk', 'tip-ledger.json'), '{x'), path.join(d, 'bad')), store: () => null, mail: () => null }), /깨져/);
});

test('설치 자격 넣기(서버 쪽 검사): 하나라도 틀리면 한 파일도 쓰지 않는다', (t) => {
  const prep = 읽(path.join(AUTO, '서버준비.sh'));
  const js = /^CREDS_JS='\n([\s\S]*?)^'$/m.exec(prep)[1];
  const d = tmp(t, 'put');
  fs.mkdirSync(path.join(d, 'secrets'));
  const b = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64');
  const 있던 = { 'workspace.json': '{"email":"old","password":"old"}', 'telegram.env': 'TELEGRAM_BOT_TOKEN=old\n' };
  for (const [n, v] of Object.entries(있던)) write(path.join(d, 'secrets', n), v); // GB8: 이미 정상 자격이 있는 서버
  let issuedAt = Date.now();
  const go = (etc, 더 = {}) => spawnSync(process.execPath, ['--input-type=module', '-e', js, d], { input: JSON.stringify({ schema: 'synk-auto-creds/v1', issuedAt, etc, ...더 }), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe', 'pipe'] });
  const 좋은 = { 'workspace.json': b({ email: 'e', password: 'PW-VALUE' }), 'telegram.env': b('TELEGRAM_BOT_TOKEN=x\n'), 'claude-keys.json': b(번들()) };
  for (const bad of [{ 'x.json': b({}) }, { 'workspace.json': b({ email: 'e' }) }, { 'telegram.env': b('OTHER=1\n') }, { 'claude-keys.json': b(번들({ list: { 한도키: [] } })) }, { 'claude-keys.json': b(번들({ keys: { 'b.txt': Buffer.from('not-a-key').toString('base64') } })) }, { 'claude-keys.json': b(번들({ list: { 키: [{ 이름: 'C', 키파일: '없음.txt' }] } })) }, { '../x': b('x') }, { 'tip-ledger.json': b({ url: 'http://x', token: 't' }) }, { 'mail-accounts.json': b({ schema: 'synk-auto-mail-accounts/v1', accounts: [{ email: 'a' }] }) }]) {
    const r = go({ ...좋은, ...bad });
    assert.equal(r.status, 3, JSON.stringify(bad));
    assert.doesNotMatch(r.stderr + r.stdout, /PW-VALUE|sk-ant/);
  }
  const 그대로 = () => { assert.deepEqual(fs.readdirSync(path.join(d, 'secrets')).sort(), Object.keys(있던).sort()); for (const [n, v] of Object.entries(있던)) assert.equal(읽(path.join(d, 'secrets', n)), v, n); };
  그대로();
  const 씨앗 = (o) => ({ designSeed: { keep: true, files: [{ date: '2026-12-02', name: '판.json', b64: b([{ id: 'x' }]), ...o }] } });
  for (const 더 of [{ issuedAt: undefined }, { issuedAt: 'x' }, { issuedAt: Date.now() + 5 * 86400e3 }, { designSeed: { keep: false, files: [] } }, 씨앗({ date: '../x' }), 씨앗({ name: 'a.png' }), 씨앗({ b64: b('{x') })]) { assert.equal(go(좋은, 더).status, 3, JSON.stringify(더)); 그대로(); }
  const r = go(좋은, 씨앗());
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /PW-VALUE/);
  assert.deepEqual(fs.readdirSync(path.join(d, 'secrets')).sort(), ['.creds-meta.json', ...Object.keys(좋은)].sort());
  // GE8: 먼저 읽은 옛 묶음이 나중에 닿으면 거절하고 아무것도 바꾸지 않는다
  assert.deepEqual(JSON.parse(읽(path.join(d, 'secrets', '.creds-meta.json'))), { issuedAt });
  issuedAt -= 1;
  const 늦 = go({ ...좋은, 'workspace.json': b({ email: 'stale', password: 'stale' }) });
  assert.deepEqual([늦.status, /STALE_CREDS/.test(늦.stderr)], [4, true]);
  assert.match(읽(path.join(d, 'secrets', 'workspace.json')), /PW-VALUE/);
  issuedAt += 2;
  assert.equal(go(좋은).status, 0, '더 새 묶음은 받는다');
  // GD4: 디자인 자료는 fd 3으로만 다음 단계에 넘긴다. 자격 값은 섞이지 않는다
  const 씨 = JSON.parse(r.output[3]);
  assert.deepEqual(씨.map((x) => [x.date, x.name]), [['2026-12-02', '판.json']]);
  assert.doesNotMatch(r.output[3], /PW-VALUE/);
  const 심 = /^SEED_JS='\n([\s\S]*?)^'$/m.exec(prep)[1], 디 = path.join(d, 'design');
  fs.mkdirSync(디);
  const 심기 = (v) => spawnSync(process.execPath, ['--input-type=module', '-e', 심, 디], { input: JSON.stringify(v), encoding: 'utf8' });
  assert.equal(심기(씨).status, 0);
  assert.equal(읽(path.join(디, '2026-12-02', '판.json')), '[{"id":"x"}]');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(디, '2026-12-02', '판.json')).mode & 0o777, 0o640);
  assert.equal(심기([{ ...씨[0], b64: b({ 새: 1 }) }]).status, 0);
  assert.equal(읽(path.join(디, '2026-12-02', '판.json')), '[{"id":"x"}]', '서버에 있던 것은 덮지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(디, '2026-12-02')), ['판.json']);
  assert.notEqual(심기([{ ...씨[0], name: '../../x.json' }]).status, 0);
});

test('설치 묶음만으로 스크럽과 리허설을 불러오며 PC용 tier4-read는 수집과 설치 양쪽에서 거부한다', async t => {
  const { collectFiles } = await imp('설치.mjs');
  const dir = tmp(t, 'isolated-bundle');
  const files = collectFiles();
  const reader = 'tools/lib/tier4-read.mjs';
  assert.ok(!files.includes(reader));
  for (const rel of files) write(path.join(dir, rel), fs.readFileSync(path.join(REPO, rel)));
  assert.equal(fs.existsSync(path.join(dir, reader)), false);
  const load = rel => import(pathToFileURL(path.join(dir, 'tools', rel)).href);
  assert.equal(typeof (await load('원장스크럽검증.mjs')).runAutonomousScrubAndPublish, 'function');
  assert.equal(typeof (await load('결정론리허설.mjs')).loadRehearsalSnapshot, 'function');
  assert.deepEqual(collectFiles(dir), files);

  const forbidden = { message: 'TIER4_READ_FORBIDDEN_ON_SERVER' };
  const other = write(path.join(dir, 'tools/자동화서버/probe.mjs'), "await import('../lib/tier4-read.mjs');");
  assert.throws(() => collectFiles(dir), forbidden);
  write(path.join(dir, reader), 'export const test = true;');
  write(other, "require('../lib/tier4-read.mjs');");
  assert.throws(() => collectFiles(dir), forbidden);
  fs.unlinkSync(other);
  fs.appendFileSync(path.join(dir, 'tools/결정론리허설.mjs'), "\nimport './lib/tier4-read.mjs';\n");
  assert.throws(() => collectFiles(dir), forbidden);

  // 셸이 올린 묶음을 푸는 실제 검사 코드를 격리해서 실행한다.
  const source = /--input-type=module -e '([\s\S]*?)' "\$bundle"/.exec(셸함수('install_app'))[1];
  const bundle = write(path.join(dir, 'bundle.json'), JSON.stringify({ schema: 'synk-auto-bundle/v1',
    files: [{ path: reader, b64: '', sha256: sha('') }] }));
  const dest = path.join(dir, 'dest');
  const check = spawnSync(process.execPath, ['--input-type=module', '-e', source, bundle, dest], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Error: BAD_PATH tools\/lib\/tier4-read\.mjs/);
  assert.ok(!fs.existsSync(path.join(dest, reader)));
});

test('설치: 서버 몫만 묶고(PC 도구 · 일꾼 밖 코드 없음), sha256 · LF를 지키며, 커밋하지 않은 파일이 있으면 멈춘다', async (t) => {
  const m = await imp('설치.mjs');
  const files = m.collectFiles();
  for (const f of ['설치.mjs', '서버준비.sh', '받기.cjs', '받기예약.ps1', '메일연결.mjs', '노드.mjs', '단위만들기.mjs', 'README.md']) assert.ok(!files.includes(`tools/자동화서버/${f}`), f);
  assert.ok(files.includes('tools/자동화서버/bin/내보내기읽기.py') && files.includes('tools/lib/텔레그램보내기.js') && files.includes('tools/lib/클로드키.js') && files.includes('tools/자동화서버/bin/실행.mjs'));
  const 추가 = ['packages/motif/src/constants.mjs', 'packages/motif/src/gate.mjs', 'tools/판단예산발급.mjs',
    'tools/원장스크럽검증.mjs', 'tools/결정론리허설.mjs', 'tools/고유엔진주간증류.mjs', 'tools/고유엔진증류팩.mjs'];
  assert.deepEqual(files.filter((f) => !/^tools\/(?:(?:자동화서버|lib)\/|원장드레인\.mjs$|cortex-native\/pins\.json$)/.test(f)), 추가.sort());
  assert.ok(!files.includes('tools/lib/tier4-read.mjs'));
  assert.deepEqual(files.filter(f => f.startsWith('tools/cortex-native/')), ['tools/cortex-native/pins.json']);
  assert.ok(files.includes('tools/원장드레인.mjs') && files.includes('tools/lib/원장스풀러.js'));
  const b = JSON.parse(m.buildBundle(files, REPO, 'a'.repeat(40)));
  for (const f of b.files) { const buf = Buffer.from(f.b64, 'base64'); assert.equal(sha(buf), f.sha256); assert.ok(!buf.includes(13), f.path); }
  // 묶음만으로 서버에서 실제로 불러진다
  const d = tmp(t, 'app');
  for (const f of b.files) write(path.join(d, ...f.path.split('/')), Buffer.from(f.b64, 'base64'));
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(pathToFileURL(path.join(d, 'tools', '자동화서버', 'lib', '작업.mjs')).href)}); console.log(Object.keys(m.작업표).length)`], { encoding: 'utf8' });
  assert.equal(r.stdout.trim(), '16', r.stderr);
  // 늦게 불러오는 리허설도 공용 리포나 PC의 관리 API 없이 서버 묶음 안에서 끝나야 한다.
  const { sovereignRefresh } = await import(pathToFileURL(path.join(d, 'tools', '자동화서버', 'jobs', 'sovereign-refresh.mjs')));
  const cred = path.join(d, 'cred');
  write(path.join(cred, 'tier4-drain.json'), JSON.stringify({ url: 'https://qiwxeddwwnzkwalpsuty.supabase.co', serviceRoleKey: 'local-test' }));
  const refreshed = await sovereignRefresh({ p: { root: d, cred }, env: {}, now: Date.now,
    fetchImpl: async url => Response.json({ ok: true, result: url.endsWith('system_fetch_unscrubbed_tier4_batch')
      ? [] : { verified_by_task: [], observations: [], engine_observations: [] } }) });
  assert.equal(refreshed.code, 'AUTONOMOUS_NO_ACTIVE_MODELS');
  assert.deepEqual(JSON.parse(읽(path.join(d, 'sovereign', '고유엔진_매니페스트.json'))).models, []);
  // CD3: 텔레그램 도구는 앱 묶음의 것이고, 묶음만으로 돈다
  const { 텔레그램도구, 텔레그램보내기 } = await imp('lib/작업.mjs');
  assert.equal(텔레그램도구, path.join(REPO, 'tools', 'lib', '텔레그램보내기.js'));
  assert.equal(spawnSync(process.execPath, [path.join(d, 'tools', 'lib', '텔레그램보내기.js')], { encoding: 'utf8' }).status, 2, '쓰는 법까지 뜬다');
  const w = await 서버폴더(t);
  let 준 = null;
  await 텔레그램보내기({ p: w.p, node: 'node', childEnv: (x) => x, run: async (cmd, args, o) => { 준 = [args[0], o.cwd]; return { ...성공, out: '{"ok":true}' }; } }, 'x');
  assert.equal(준[0], 텔레그램도구);
  assert.ok(!준[0].startsWith(w.p.repo) && !준[1].startsWith(w.p.repo), '공용 리포 코드를 실행하지 않는다');
  // 미커밋 검사
  const 깨끗 = 'x\n', blob = m.깃blob(Buffer.from(깨끗)), 준비 = 'tools/자동화서버/서버준비.sh';
  const 가짜git = ({ status = '', ls = ['a.js'], tree = blob, 커밋 = [준비] } = {}) => (args) => ({ code: 0, out: args[0] === 'status' ? status : args[0] === 'ls-files' ? [...ls, 준비].join('\0') : args.includes('--name-only') ? 커밋.join('\0') : [`100644 blob ${tree}\ta.js`, `100644 blob ${blob}\t${준비}`].join('\0') });
  const 검 = (o, text = 깨끗, 준비글자 = 깨끗) => m.미커밋확인(['a.js'], { git: 가짜git(o), readFile: (f) => Buffer.from(f === 준비 ? 준비글자 : text) });
  assert.deepEqual(검({}), []);
  assert.deepEqual(검({ status: ' M a.js\n' }), ['a.js']);
  assert.deepEqual(검({ ls: [] }), ['a.js'], '추적하지 않는 파일');
  assert.deepEqual(검({}, '몰래 바꿈\n'), ['a.js'], 'git이 못 보게 숨긴 수정도 본다');
  assert.deepEqual(검({}, 깨끗, '몰래 바꿈\n'), [준비], 'root로 도는 서버준비.sh도 본다(GE3)');
  assert.throws(() => 검({ 커밋: [준비, 'tools/자동화서버/systemd/synk-auto-design-ref.timer'] }), /MISSING_COMMITTED_FILES.*design-ref\.timer/, '펼치지 않은 커밋 파일이 있으면 멈춘다(GE4)');
  assert.deepEqual(검({ 커밋: [준비, 'tools/자동화서버/받기.cjs', 'tools/자동화서버/README.md'] }), [], 'PC 전용은 세지 않는다');
  assert.throws(() => 검({ 커밋: [준비, 'tools/자동화서버/bin/README.md'] }), /MISSING_COMMITTED/, 'PC 전용은 맨 위 폴더에서만');
  // 차례: 묶음 올림 → deploy 한 번
  const 한 = [];
  m.installSteps({ upload: (buf, remote) => 한.push(['upload', remote]), prep: (a) => 한.push(a) }, { bundle: '{}', enable: true, commit: 'b'.repeat(40) });
  assert.equal(한.length, 2);
  assert.match(한[1].join(' '), /^deploy \/tmp\/synk-auto-bundle-[0-9a-f]{12}\.json [0-9a-f]{64} b{40} enable$/);
  assert.equal(한[0][1], 한[1][1]);
  assert.throws(() => m.installSteps({}, { bundle: '{}', commit: 'short' }), /커밋/);
  assert.equal(m.runNowTimeout('origin-build').serverSec, 93 * 60);
});

test('서버준비.sh: 문법이 맞고, 세 사용자 · 폴더 권한 · 리포 쓰기 막음 · 자격 빈 자리를 지킨다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const f = path.join(AUTO, '서버준비.sh');
  const r = spawnSync(gitBash(), ['-n', f.replaceAll('\\', '/')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const s = 읽(f);
  assert.ok(!s.includes('\r'));
  assert.doesNotMatch(s, /LoadCredentialDirectory|usermod[^\n]*(sudo|docker)|synk-collect/);
  // 외부 서비스 계정은 존재 확인, 자기 스풀의 소유자 지정과 기존 파일 이관에만 쓴다.
  const argonUser = 'id -u synk-argon-ultra >/dev/null 2>&1 || return 0';
  const argonHome = 'local home=/home/synk-argon-ultra';
  const argonMove = 'AGENT=synk-argon-ultra migrate_agent_spool "$home" "$ROOT/data/ledger-spool-argon"';
  // 계정 이름 없이 $home만 쓰는 추가 명령도 잡도록 함수의 순서와 본문 전체를 확인한다.
  assert.deepEqual(셸함수('migrate_argon_spool').split('\n').map(l => l.trim()).filter(Boolean), [
    'migrate_argon_spool() {',
    argonUser,
    argonHome,
    '[ -d "$home/SYNK_보안/원장스풀" ] || return 0',
    argonMove,
    '}',
  ]);
  assert.match(s, /^  migrate_agent_spool\n  migrate_ops_spool\n  migrate_argon_spool$/m);
  const outsiders = s.split('\n').filter(l => /synk-ops|synk-argon-ultra/.test(l)).map(l => l.trim());
  assert.deepEqual(outsiders, [
    'id -u synk-ops >/dev/null 2>&1 || return 0',
    'AGENT=synk-ops migrate_agent_spool /var/lib/synk-ops "$ROOT/data/ledger-spool-ops"',
    argonUser,
    argonHome,
    argonMove,
    ...[['ops', 'synk-ops'], ['argon', 'synk-argon-ultra']].flatMap(([id, user]) => [
      `if id -u ${user} >/dev/null 2>&1; then`,
      ...['', '/deferred', '/quarantine'].map(sub => `d $ROOT/data/ledger-spool-${id}${sub} 2770 ${user} $SPOOL_GROUP -`),
    ]),
  ]);
  for (const l of ['d $ROOT/state 2770 root $SHARED -', 'd $ROOT/state/runs 2770 root $SHARED -', 'd $ROOT/state/mail 0700 $MAIL $MAIL -', 'd $ROOT/data/tip-cache 2770 $BASE $SHARED -', 'd $ROOT/repo 2750 $BASE $SHARED -', 'd $ROOT/work 0700 $AGENT $AGENT -', 'd $ROOT/exports/patches 2750 $AGENT $EXPORT_GROUP 60d', 'd $ROOT/exports/mail-sweep 2750 $MAIL $EXPORT_GROUP 30d', 'd $SECRETS 0700 root root -']) assert.ok(s.includes(`\n${l}\n`), l);
  assert.doesNotMatch(s, /state(?:\/runs)? 3770/, 'sticky면 fs.protected_regular=2에서 남의 기록을 못 쓴다(CC4)');
  assert.match(s, /install -o root -g "\$SHARED" -m 0660 \/dev\/null "\$ROOT\/state\/history\.jsonl"/);
  // GE2: root는 서비스 사용자의 리포에서 git을 돌리지 않는다
  assert.match(/^.*log -1 --format='%h %cI'.*$/m.exec(s)[0], /runuser -u "\$BASE" -g "\$SHARED" -- env GIT_CONFIG_NOSYSTEM=1 git .*-c core\.hooksPath=\/dev\/null -c log\.showSignature=false/);
  assert.match(s, /chmod -R g-w,g\+rX,o-rwx "\$repo"/);
  assert.match(s, /mail-accounts\/v1","accounts":\[\]/, '메일을 연결하지 않아도 단위가 시작된다');
  for (const n of ['deploy', 'install-creds', 'enable', 'disable']) assert.match(s, new RegExp(`^  ${n}\\)\\s+install_lock;`, 'm'));
  assert.match(s, /\[ -e "\$ETC\/off\.install" \] && die/, '끝나지 않은 설치를 켜기로 넘어가지 않는다');
  assert.match(s, /sha256sum < "\$d\/\$f"[\s\S]*?Node sha256이 다르다/);
});

test('노드: 방화벽을 바꾸지 않고, 표준 서버 몸이며, 열쇠가 바뀌거나 다른 서버면 붙지 않는다', async (t) => {
  const m = await imp('노드.mjs');
  const src = 읽(path.join(AUTO, '노드.mjs'));
  assert.doesNotMatch(src, /'(POST|PUT|PATCH|DELETE)', `\$\{BASE\}\/global\/firewalls/);
  assert.equal((src.match(/firewalls/g) || []).length, 1, '방화벽은 한 번 읽기만');
  assert.equal(m.PROJECT, 'project-8e081299-8708-4cc1-9aa');
  const 몸 = m.서버몸('ssh-ed25519 AAA x');
  assert.deepEqual([몸.name, 몸.machineType, 몸.disks[0].initializeParams.diskSizeGb, 몸.scheduling.provisioningModel, 몸.serviceAccounts], ['synk-auto-1', 'zones/asia-northeast3-a/machineTypes/e2-standard-4', '80', 'STANDARD', undefined]);
  assert.match(몸.disks[0].initializeParams.diskType, /pd-balanced$/);
  const d = tmp(t, 'node');
  const known = path.join(d, 'known');
  let 키 = 'A'.repeat(68), 서 = { id: '123456789', name: 'synk-auto-1', status: 'RUNNING', networkInterfaces: [{ accessConfigs: [{ natIP: '1.2.3.4' }] }] };
  const fetch = async (u) => 응답(200, /getGuestAttributes/.test(u) ? { queryValue: { items: [{ key: 'ssh-ed25519', value: 키 }] } } : 서);
  const o = { tok: 'x', known, fetch };
  await assert.rejects(m.currentAddress(o), /HOST_KEY_NOT_PINNED/);
  assert.equal(await m.키고정('x', 서, { known, fetch }), true);
  assert.equal(읽(known), `synk-auto ssh-ed25519 ${'A'.repeat(68)}\n`);
  assert.equal(await m.currentAddress(o), '1.2.3.4');
  키 = 'B'.repeat(68);
  await assert.rejects(m.키고정('x', 서, { known, fetch }), /다르다/);
  서 = { ...서, id: '999999999' };
  await assert.rejects(m.currentAddress(o), /NODE_MISMATCH/);
  서 = { ...서, status: 'TERMINATED' };
  await assert.rejects(m.currentAddress(o), /NODE_NOT_RUNNING/);
  const a = m.sshArgs('1.2.3.4').join(' ');
  for (const k of ['StrictHostKeyChecking=yes', 'HostKeyAlias=synk-auto', 'BatchMode=yes', 'synk@1.2.3.4']) assert.ok(a.includes(k), k);
  assert.throws(() => m.sshArgs('1.2.3.4; rm -rf /'), /ADDRESS/);
  assert.ok(m.KEY.endsWith('synk_auto') && m.KNOWN.endsWith('known_hosts_synk_auto') && m.ALIAS === 'synk-auto');
});

// ---------- 받기 ----------

/** 서버 exports 폴더를 그대로 흉내 내는 읽기(실제 원격 글과 같은 응답 꼴). */
function 가짜서버(뿌리) {
  const 목록 = () => { const out = []; const 걷 = (d, rel, n) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory() && n) 걷(path.join(d, e.name), r, n - 1); else if (e.isFile()) { const s = fs.statSync(path.join(d, e.name)); out.push({ rel: r, size: s.size, mtime: Math.floor(s.mtimeMs) }); } } }; 걷(뿌리, '', 2); return out; };
  const 짐들 = [];
  const 읽기 = (짐) => {
    짐들.push(짐);
    if (짐.mode === 'list') return { present: true, entries: 목록() };
    return { files: 짐.rels.map((rel) => { const f = path.join(뿌리, ...rel.split('/')); const b = fs.readFileSync(f); return { rel, size: b.length, mtime: Math.floor(fs.statSync(f).mtimeMs), sha256: sha(b), body: b.toString('base64') }; }) };
  };
  return { 읽기, 짐들 };
}

/** PC 쪽: origin을 공유하는 공용 작업본. 올리기는 실제로 commit · push한다. */
function PC(w, 더 = {}) {
  const 작업본 = path.join(w.d, 'pc');
  if (!fs.existsSync(작업본)) git(w.d, 'clone', '-q', w.origin, 작업본);
  const 알림 = [], 올림 = [];
  const s = 가짜서버(w.p.exports);
  const 옵션 = {
    작업본, 집: path.join(w.d, 'home'), 로컬: path.join(w.d, 'local'), 읽기: s.읽기, 알림: (x) => { 알림.push(x); return { ok: true }; }, 판단합치기: () => {},
    올리기: (사본, 파일들, 메시지) => { 올림.push({ 파일들, 메시지 }); git(사본, 'add', '--', ...파일들); git(사본, 'commit', '-q', '-m', 메시지); git(사본, 'push', '-q', 'origin', 'HEAD:master'); return { ok: true }; },
    ...더,
  };
  return { 작업본, 알림, 올림, 짐들: s.짐들, 방: path.join(작업본, '.tmp', '자동화서버'), 받기: (o = {}) => 받기모듈().받기({ ...옵션, ...o }), 옵션 };
}
async function 냄(w, jobId, rel, text, key = crypto.randomUUID()) {
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const wt = 시험사본(w, jobId);
  write(path.join(wt.dir, ...rel.split('/')), text);
  const r = 패치내보내기(wt.dir, { jobId, targetKey: key, baseSha: wt.baseSha, commitMessage: `docs: ${jobId} 시험`, exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms });
  w.공.임시워크트리지우기(w.p, wt.dir);
  return r.patchId;
}
const 원본 = (w, rel) => spawnSync('git', ['-C', w.origin, 'show', `master:${rel}`], { encoding: 'utf8' });

test('받기 E2E: 서버가 낸 새 카드를 PC가 origin에 올리고, 서버는 반영을 보고 대기를 풀며, 같은 패치는 다시 올리지 않는다', async (t) => {
  const w = await 세상(t);
  const 글 = '---\n제목: 카드\n---\n한글 본문\n';
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/새.md', 글, 'k');
  const pc = PC(w);
  const 미 = await pc.받기({ 미리보기: true });
  assert.deepEqual(미.요약.패치, [{ id, 할일: '올림' }]);
  assert.equal(pc.올림.length, 0);
  const r = await pc.받기();
  assert.equal(r.코드, 0, JSON.stringify(r));
  assert.deepEqual(pc.올림, [{ 파일들: ['docs/참고카드/카드/새.md'], 메시지: 'docs: tip-judge 시험' }]);
  assert.equal(원본(w, 'docs/참고카드/카드/새.md').stdout, 글);
  assert.ok(!fs.existsSync(path.join(pc.방, '사본', id)), '임시 작업본을 치운다');
  assert.equal(git(pc.작업본, 'worktree', 'list').split('\n').length, 1);
  assert.equal((await pc.받기()).요약.이미받음, 2);
  assert.equal(pc.올림.length, 1);
  const wt = w.공.임시워크트리만들기(w.p, 'tip-judge', { now: 지금ms });
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: wt.baseSha, repo: wt.dir, now: 지금ms }), [id]);
  // 기록이 지워져도 이미 들어간 것을 또 올리지 않는다
  fs.rmSync(path.join(pc.방, '적용'), { recursive: true });
  assert.deepEqual((await pc.받기()).요약.패치, [{ id, 할일: '이미' }]);
  assert.equal(pc.올림.length, 1);
});

test('받기 E2E: 코드 패치는 두기만 한다(작업본 · origin 변화 없음, 실행 0건), 목록과 보기로 본다', async (t) => {
  const w = await 세상(t);
  const 표 = path.join(w.d, '실행됨.txt');
  const id = await 냄(w, 'origin-build', 'tests/evil.test.js', `require('fs').writeFileSync(${JSON.stringify(표)}, 'x');\n`);
  const pc = PC(w, { 올리기: () => { throw new Error('부르면 안 됨'); } });
  const 앞 = git(w.origin, 'rev-parse', 'master');
  const r = await pc.받기();
  assert.deepEqual([r.코드, r.요약.패치], [0, [{ id, 할일: '검토 대기' }]]);
  assert.deepEqual(fs.readdirSync(path.join(pc.방, '대기패치', id)).sort(), ['manifest.json', 'patch.diff']);
  assert.equal(git(w.origin, 'rev-parse', 'master'), 앞);
  assert.equal(git(pc.작업본, 'status', '--porcelain'), '');
  assert.ok(!fs.existsSync(표) && !fs.existsSync(path.join(pc.작업본, 'tests', 'evil.test.js')) && !fs.existsSync(path.join(pc.방, '사본')));
  assert.equal(pc.알림.length, 0);
  const { 패치목록, 패치보기 } = 받기모듈();
  assert.deepEqual(패치목록(pc.옵션).map((x) => [x.상태, x.id, x.파일수]), [['검토 대기', id, 1]]);
  assert.match(await 패치보기(id, pc.옵션), /검사: 통과[\s\S]*evil\.test\.js/);
  assert.equal(await 패치보기('../../x', pc.옵션), null);
});

test('받기 E2E: 충돌하면 따로 두고 텔레그램은 한 번만 보내며, 못 보냈으면 다음 회차가 다시 보낸다(CA2 · GA7)', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'origin-chief', 'docs/오리진/작업장부.md', '# 장부 바꿈\n');
  w.커밋('docs/오리진/작업장부.md', '# 완전히 다른 글\n', 'docs: 먼저');
  let 됨 = false;
  const 보낸 = [];
  const pc = PC(w, { 알림: (x) => { 보낸.push(x); return { ok: 됨 }; } });
  const r = await pc.받기();
  assert.match(r.요약.패치[0].할일, /^막힘\(APPLY_CONFLICT/);
  assert.deepEqual([pc.올림.length, 보낸.length, r.요약.경보], [0, 1, 0]);
  assert.match(보낸[0], new RegExp(id));
  assert.equal(원본(w, 'docs/오리진/작업장부.md').stdout, '# 완전히 다른 글\n');
  됨 = true;
  assert.equal((await pc.받기()).요약.경보, 1);
  assert.equal((await pc.받기()).요약.경보, 0);
  assert.equal(보낸.length, 2, '보낸 뒤에는 다시 보내지 않는다');
  assert.ok(fs.existsSync(path.join(pc.방, '충돌', id, 'patch.diff')));
  assert.equal(받기모듈().패치목록(pc.옵션)[0].상태, '막힘');
});

test('받기: 올리기가 실패하면 따로 두고, 인터넷이 끊긴 것이면 두지 않고 다음 회차가 다시 한다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
  const pc = PC(w);
  const 주소 = git(pc.작업본, 'remote', 'get-url', 'origin');
  git(pc.작업본, 'remote', 'set-url', 'origin', path.join(w.d, '없는곳.git'));
  const 끊 = await pc.받기();
  assert.deepEqual([끊.코드, 끊.요약.미룸, pc.알림.length], [1, [id], 0]);
  assert.ok(!fs.existsSync(path.join(pc.방, '충돌')));
  git(pc.작업본, 'remote', 'set-url', 'origin', 주소);
  const 실패 = await pc.받기({ 올리기: () => ({ ok: false, error: '시험 실패' }) });
  assert.ok(!git(pc.작업본, 'for-each-ref', 'refs/synk-auto-pull'), '임시 ref를 지운다');
  assert.match(실패.요약.패치[0].할일, /PUSH_FAILED 시험 실패/);
  assert.equal(pc.알림.length, 1);
  assert.ok(!fs.existsSync(path.join(pc.방, '사본', id)));
});

test('받기 사본(12-13 C: 공간): 사본을 못 치워도 ref는 지우고 결과는 그대로이며, 90분 넘은 남은 사본은 다음 회차 치우기가 등록까지 거둔다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/잠김.md', '글\n');
  const pc = PC(w, { 사본치우기: () => { throw Object.assign(new Error('잠김'), { code: 'EBUSY' }); } });
  const r = await pc.받기();
  assert.deepEqual(r.요약.패치, [{ id, 할일: '올림' }], '치우기 실패가 올린 결과를 덮지 않는다');
  assert.equal(git(pc.작업본, 'for-each-ref', 'refs/synk-auto-pull'), '', '치우기가 실패해도 임시 ref는 지운다');
  const 사본 = path.join(pc.방, '사본', id);
  assert.ok(fs.existsSync(사본), '시험 전제: 치우지 못한 사본이 남았다');
  assert.match(git(pc.작업본, 'worktree', 'list', '--porcelain'), new RegExp(id));
  const { 옛사본치우기, 설정, 옛사본나이ms } = 받기모듈();
  const c = 설정({ 작업본: pc.작업본, 집: pc.옵션.집, 로컬: pc.옵션.로컬 });
  assert.deepEqual(옛사본치우기(c).사본, [], '90분이 안 된 사본은 둔다');
  const 옛 = 옛사본치우기(c, Date.now() + 옛사본나이ms + 60000);
  assert.deepEqual([옛.사본, 옛.실패], [[id], []]);
  assert.ok(!fs.existsSync(사본));
  assert.doesNotMatch(git(pc.작업본, 'worktree', 'list', '--porcelain'), new RegExp(id), '등록도 거둔다(prune 없이)');
});

test('받기 사본(12-13 C: 공간): 회차 시작 때 오래된 사본 · 짝 잃은 ref만 걷고, 젊은 것 · 다른 이름 · 링크는 두며 정션 너머를 따라가지 않는다', async (t) => {
  const d = tmp(t, 'sweep');
  const 작업본 = path.join(d, 'repo');
  fs.mkdirSync(작업본);
  git(작업본, 'init', '-q', '-b', 'master');
  write(path.join(작업본, 'a.txt'), 'a\n');
  git(작업본, 'add', '-A'); git(작업본, 'commit', '-q', '-m', 'a');
  const { 옛사본치우기, 설정, 옛사본나이ms, 받기 } = 받기모듈();
  const c = 설정({ 작업본, 집: d, 로컬: d });
  const 사본방 = c.자리.사본;
  assert.deepEqual(옛사본치우기(c), { 사본: [], ref: [], 실패: [], 보류: null });
  assert.ok(!fs.existsSync(사본방), '사본 폴더가 없으면 만들지 않는다');
  const 지금 = Date.now();
  const 옛ms = 지금 - 옛사본나이ms - 60000;
  const 옛이름 = `name-queue-${옛ms}-0aabd55e`, 젊은이름 = `name-queue-${지금}-1234abcd`, 패치이름 = 'tip-judge-20261213010000-89abcdef';
  // 바깥 원본: 사본 안 정션이 가리킨다. 치워도 살아 있어야 한다
  const 바깥 = path.join(d, '바깥');
  write(path.join(바깥, '원본.txt'), '지키기\n');
  write(path.join(사본방, 옛이름, 'docs', 'x.md'), 'x\n');
  fs.symlinkSync(바깥, path.join(사본방, 옛이름, 'node_modules'), 'junction');
  write(path.join(사본방, 패치이름, 'f.txt'), 'f\n');
  write(path.join(사본방, 젊은이름, 'f.txt'), 'f\n');
  write(path.join(사본방, '다른이름', 'f.txt'), 'f\n');
  write(path.join(사본방, `name-queue-${옛ms}-ffffffff`), '파일\n');
  const 링크이름 = `name-queue-${옛ms}-eeeeeeee`;
  fs.symlinkSync(바깥, path.join(사본방, 링크이름), 'junction');
  const 머리 = git(작업본, 'rev-parse', 'HEAD');
  for (const n of [옛이름, `name-queue-${옛ms}-77777777`, 젊은이름, `name-queue-${지금 - 1000}-88888888`, 'other-ref', 패치이름]) git(작업본, 'update-ref', `refs/synk-auto-pull/${n}`, 머리);
  const 남은ref = () => git(작업본, 'for-each-ref', '--format=%(refname:lstrip=2)', 'refs/synk-auto-pull/').split('\n').filter(Boolean).sort();
  // 10분 뒤: 폴더는 모두 막 만들어져(폴더 시각) 두고, 이름 속 시각이 90분 넘은 짝 잃은 ref만 걷는다. 같은 이름 사본이 남은 ref는 둔다
  const r = 옛사본치우기(c, 지금 + 10 * 60000);
  assert.deepEqual([r.사본, r.ref, r.실패], [[], [`name-queue-${옛ms}-77777777`], []]);
  assert.deepEqual(남은ref(), [옛이름, `name-queue-${지금 - 1000}-88888888`, 젊은이름, 'other-ref', 패치이름].sort());
  // 90분 뒤: 이 도구 이름의 진짜 폴더와 그 ref를 걷는다(패치 ref는 느슨한 ref 파일 시각). 다른 이름 · 링크 · 파일과 정션 너머는 그대로다
  const 뒤 = 옛사본치우기(c, 지금 + 옛사본나이ms + 120000);
  assert.deepEqual([뒤.사본.sort(), 뒤.실패], [[옛이름, 젊은이름, 패치이름].sort(), []]);
  assert.ok(fs.existsSync(path.join(바깥, '원본.txt')), '정션 너머 원본은 그대로다');
  assert.ok(fs.existsSync(path.join(사본방, '다른이름')));
  assert.ok(fs.lstatSync(path.join(사본방, 링크이름)).isSymbolicLink(), '이름이 맞아도 링크는 건드리지 않는다');
  assert.ok(fs.existsSync(path.join(사본방, `name-queue-${옛ms}-ffffffff`)), '파일은 건드리지 않는다');
  assert.deepEqual(남은ref(), ['other-ref']);
  // 받기 회차가 시작 때 부른다: 짝 잃은 옛 ref 하나가 사라지고 요약에 남는다(사본 폴더가 없는 작업본에서도)
  try { fs.unlinkSync(path.join(사본방, 링크이름)); } catch { fs.rmdirSync(path.join(사본방, 링크이름)); }
  fs.rmSync(사본방, { recursive: true, force: true });
  const 끝옛 = `name-queue-${옛ms}-99999999`;
  git(작업본, 'update-ref', `refs/synk-auto-pull/${끝옛}`, 머리);
  const 회 = await 받기({ 작업본, 집: d, 로컬: d, 읽기: () => ({ present: false }), 알림: () => ({ ok: true }), 대기패치안함: true });
  assert.ok(회.요약.옛사본?.ref.includes(끝옛));
  assert.ok(!남은ref().includes(끝옛));
  assert.ok(!fs.existsSync(사본방), '받기 회차도 사본 폴더를 새로 만들지 않는다');
});

test('받기 사본(12-13 GPT GA4 · GA12 · r2 GA3 · GA4 · r3 GA1): 사본 방이나 그 위가 정션이거나 끊긴 정션이면 그 너머도 참조도 치우지 않고 까닭을 남기며, 시각을 모르는 묶인 패치 ref는 둔다', (t) => {
  const d = tmp(t, 'sweep-guard');
  const 작업본 = path.join(d, 'repo');
  fs.mkdirSync(작업본);
  git(작업본, 'init', '-q', '-b', 'master');
  write(path.join(작업본, 'a.txt'), 'a\n');
  git(작업본, 'add', '-A'); git(작업본, 'commit', '-q', '-m', 'a');
  const { 옛사본치우기, 설정, 옛사본나이ms } = 받기모듈();
  const c = 설정({ 작업본, 집: d, 로컬: d });
  const 지금 = Date.now();
  const 옛ms = 지금 - 옛사본나이ms - 60000;
  // 사본 방 자체가 바깥 보관 폴더를 가리키는 정션이다 — 바깥의 이름 꼴 폴더는 그대로여야 한다
  const 바깥 = path.join(d, '바깥 보관');
  write(path.join(바깥, `name-queue-${옛ms}-0aabd55e`, '원본.txt'), '지키기\n');
  fs.mkdirSync(path.dirname(c.자리.사본), { recursive: true });
  fs.symlinkSync(바깥, c.자리.사본, 'junction');
  const 머리 = git(작업본, 'rev-parse', 'HEAD');
  git(작업본, 'update-ref', `refs/synk-auto-pull/name-queue-${옛ms}-11111111`, 머리);
  const r = 옛사본치우기(c, 지금 + 3 * 60 * 60000);
  const 링크까닭 = '사본 방이나 그 위가 링크(정션)거나 폴더가 아니다';
  assert.deepEqual(r, { 사본: [], ref: [], 실패: [], 보류: 링크까닭 });
  assert.equal(fs.readFileSync(path.join(바깥, `name-queue-${옛ms}-0aabd55e`, '원본.txt'), 'utf8'), '지키기\n');
  // 정션 너머가 잠시 사라져 끊긴 정션이 되어도(짝 사본이 그 너머에 있을 수 있다) 참조를 걷지 않는다
  fs.renameSync(바깥, `${바깥} 잠시`);
  const 끊김 = 옛사본치우기(c, 지금 + 3 * 60 * 60000);
  assert.deepEqual(끊김, { 사본: [], ref: [], 실패: [], 보류: 링크까닭 });
  assert.match(git(작업본, 'for-each-ref', '--format=%(refname)', 'refs/synk-auto-pull/'), new RegExp(`name-queue-${옛ms}-11111111`));
  fs.renameSync(`${바깥} 잠시`, 바깥);
  try { fs.unlinkSync(c.자리.사본); } catch { fs.rmdirSync(c.자리.사본); }
  // 사본 방 위(.tmp/자동화서버)가 끊긴 정션이면 사본 방은 「없음」으로 나오지만 위 정션이 잡혀 참조를 걷지 않는다
  const 위 = path.dirname(c.자리.사본);
  const 위바깥 = path.join(d, '위 바깥');
  fs.mkdirSync(path.join(위바깥, path.basename(c.자리.사본), `name-queue-${옛ms}-11111111`), { recursive: true });
  fs.rmSync(위, { recursive: true, force: true });
  fs.symlinkSync(위바깥, 위, 'junction');
  fs.renameSync(위바깥, `${위바깥} 잠시`);
  assert.deepEqual(옛사본치우기(c, 지금 + 3 * 60 * 60000), { 사본: [], ref: [], 실패: [], 보류: 링크까닭 });
  assert.match(git(작업본, 'for-each-ref', '--format=%(refname)', 'refs/synk-auto-pull/'), new RegExp(`name-queue-${옛ms}-11111111`));
  fs.renameSync(`${위바깥} 잠시`, 위바깥);
  try { fs.unlinkSync(위); } catch { fs.rmdirSync(위); }
  // 묶인(packed) 패치 ref는 시각을 모르니 두고, 느슨한 옛 name-queue ref는 걷는다
  git(작업본, 'update-ref', 'refs/synk-auto-pull/tip-judge-20261213010000-89abcdef', 머리);
  git(작업본, 'pack-refs', '--all');
  const r2 = 옛사본치우기(c, 지금 + 3 * 60 * 60000);
  assert.deepEqual(r2.ref, [`name-queue-${옛ms}-11111111`]);
  assert.match(git(작업본, 'for-each-ref', '--format=%(refname)', 'refs/synk-auto-pull/'), /tip-judge-20261213010000-89abcdef/);
});

test('받기: 검사에서 걸린 패치(허용 밖 · 해시 다름 · 폴더 이름 다름)는 적용하지 않고 막힘으로 두며 알린다', async (t) => {
  const w = await 세상(t);
  const 놓 = (m, buf, id = m.patchId) => { write(path.join(w.p.exports, 'patches', id, 'manifest.json'), JSON.stringify(m)); write(path.join(w.p.exports, 'patches', id, 'patch.diff'), buf); };
  놓(...묶('tip-judge', 새파일('AGENTS2.md'), ['AGENTS2.md']));
  const [m2, b2] = 묶('origin-plan', 새파일('docs/오리진/판/x.md'), ['docs/오리진/판/x.md']);
  놓(m2, Buffer.concat([b2, Buffer.from('덧붙임\n')]));
  const [m3, b3] = 묶('tip-judge', 새파일('docs/참고카드/카드/z.md'), ['docs/참고카드/카드/z.md']);
  놓(m3, b3, 'tip-judge-20261205010000-deadbeef');
  // 코드 패치를 자동 반영이라고 속인 것
  const [m4, b4] = 묶('origin-build', 새파일('tools/바로올리기.js', 'evil()'), ['tools/바로올리기.js'], { mode: 'auto-doc' });
  놓(m4, b4);
  // 짝이 덜 나온 패치는 건드리지 않는다
  write(path.join(w.p.exports, 'patches', 'seoul-day-20261205010000-00000000', 'patch.diff'), 'x');
  const pc = PC(w);
  const r = await pc.받기();
  assert.deepEqual(r.요약.패치.map((x) => x.할일).sort(), ['막음(MODE_MISMATCH)', '막음(PATCH_ID)', '막음(PATH_NOT_ALLOWED)', '막음(SHA_MISMATCH)'].sort());
  assert.deepEqual([pc.올림.length, pc.알림.length], [0, 4]);
  assert.ok(!pc.짐들[1].rels.some((x) => x.includes('seoul-day')));
});

test('받기: 디자인 사진은 shots/로 되돌리고, 메일은 git 밖에 두며, 건강 스냅샷은 덮지 않고, 판단은 바뀌었을 때만 합친다', async (t) => {
  const w = await 세상(t);
  const E = (rel, text) => write(path.join(w.p.exports, ...rel.split('/')), text);
  E('design/2026-12-05/모음.json', '{"a":1}'); E('design/2026-12-05/shot__site-a.jpg', 'JPG'); E('design/2026-12-05/shot__.x.jpg', 'no'); E('design/2026-12-05/몰래.exe', 'no');
  E('mail-sweep/2026-12-05.md', '# 메일\n'); E('rsi/2026-12-05.json', '{"서버":1}'); E('rsi/2026-12-04.json', '{"서버":2}');
  E('rsi/workspace-decisions.json', JSON.stringify({ version: 1, 판단: [{ id: 'abcd', status: '안 함' }] }));
  const 합 = [];
  const pc = PC(w, { 판단합치기: (방, v) => 합.push([방, v]) });
  const 집 = path.join(w.d, 'home', 'Documents', 'SYNK-보관함', '디자인수집', '2026-12-05'), 로컬 = path.join(w.d, 'local', 'synk');
  write(path.join(로컬, 'rsi', 'snapshots', '2026-12-04.json'), '{"PC":1}');
  const r = await pc.받기();
  assert.equal(r.코드, 0, JSON.stringify(r));
  assert.equal(읽(path.join(집, 'shots', 'site-a.jpg')), 'JPG');
  assert.deepEqual(fs.readdirSync(집).sort(), ['shots', '모음.json'].sort());
  assert.equal(읽(path.join(로컬, 'mail-sweep', '2026-12-05.md')), '# 메일\n');
  assert.equal(읽(path.join(로컬, 'rsi', 'snapshots', '2026-12-04.json')), '{"PC":1}', 'PC 것을 지킨다');
  assert.equal(읽(path.join(로컬, 'rsi', 'snapshots', '2026-12-05.json')), '{"서버":1}');
  assert.deepEqual(합, [[path.join(로컬, 'rsi'), [{ id: 'abcd', status: '안 함' }]]]);
  assert.equal(git(pc.작업본, 'status', '--porcelain'), '', '메일은 작업본에 없다');
  await pc.받기();
  assert.equal(합.length, 1);
  // 같은 날 메일 요약이 늘면 바꾼다
  E('mail-sweep/2026-12-05.md', '# 메일\n더 긴 요약\n');
  const 뒤 = new Date(Date.now() + 5000); fs.utimesSync(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'), 뒤, 뒤);
  await pc.받기();
  assert.match(읽(path.join(로컬, 'mail-sweep', '2026-12-05.md')), /더 긴/);
});

test('받기: 상한을 넘는 것은 누락으로 적고 패치 두 파일은 함께만 고르며, 서버에 못 붙으면 2다', async (t) => {
  const { 받을목록, 받을칸인가, 설정, 받기 } = 받기모듈();
  const d = tmp(t, 'list');
  const c = 설정({ 작업본: d, 집: d, 로컬: d });
  const P = 'patches/tip-judge-20261205010000-00000000';
  const e = (rel, size) => ({ rel, size, mtime: 1 });
  const r = 받을목록([e(`${P}/manifest.json`, 10), e(`${P}/patch.diff`, 100), e('design/2026-12-05/모음.json', 5), e('design/2026-12-05/판.json', 5000)], c, { 예산: 50, 파일상한: 1000 });
  assert.deepEqual(r.받을.map((x) => x.rel), ['design/2026-12-05/모음.json']);
  assert.equal(r.누락.length, 2);
  for (const bad of ['patches/x/manifest.json', `${P}/evil.sh`, 'mail-sweep/../x.md', 'rsi/x.json', 'design/2026-12-05/shot__../x.jpg', 'etc/passwd']) assert.equal(받을칸인가(bad), false, bad);
  const x = await 받기({ 작업본: d, 집: d, 로컬: d, 노드: { currentAddress: async () => { throw new Error('NODE_NOT_RUNNING'); } }, 알림: () => { throw new Error('실제 알림 금지'); }, 올리기: () => { throw new Error('실제 올리기 금지'); } });
  assert.equal(x.코드, 2);
  assert.match(x.알림[0], /NODE_NOT_RUNNING/);
});

function 파이썬찾기() {
  return ['python3', 'python'].find((x) => spawnSync(x, ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'], { windowsHide: true }).status === 0);
}
const 읽기글 = path.join(AUTO, 'bin', '내보내기읽기.py');

test('받기: 서버 읽기 프로그램은 JSON 요청만 받고, 링크를 따라가지 않으며, 정한 네 칸만 읽는다(GC2 · GE1 · CB3 · GB7)', async (t) => {
  const src = 읽(읽기글);
  assert.doesNotMatch(src, /O_WRONLY|O_RDWR|O_CREAT|os\.remove|os\.unlink|subprocess|\bexec\(|\beval\(|compile\(|__import__/);
  const { 원격요청 } = 받기모듈();
  assert.deepEqual(JSON.parse(원격요청({ mode: 'list', root: '/etc', code: 'x' })), { mode: 'list' });
  assert.deepEqual(JSON.parse(원격요청({ mode: 'read', root: '/etc', rels: ['a'], fileLimit: 1, cap: 2, maxFiles: 3 })), { mode: 'read', rels: ['a'], fileLimit: 1, cap: 2, maxFiles: 3 });
  assert.throws(() => 원격요청({ mode: 'exec' }), /BAD_REQUEST/);
  const python = 파이썬찾기();
  assert.ok(python, '이 시험에는 python이 있어야 한다');
  function 내보내기읽기(뿌리, 입력) {
    const r = spawnSync(python, ['-I', 읽기글], {
      input: typeof 입력 === 'string' ? 입력 : JSON.stringify(입력), encoding: 'utf8',
      env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: 뿌리 },
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  const d = tmp(t, 'remote'), 뿌리 = path.join(d, 'exports'), 비밀 = path.join(d, 'secret');
  const P = 'patches/tip-judge-20261205010000-00000000';
  assert.deepEqual(내보내기읽기(뿌리, { mode: 'list' }), { present: false, entries: [] });
  write(path.join(뿌리, 'design', '2026-12-04', '모음.json'), '{"ok":1}');
  write(path.join(뿌리, 'design', '2026-12-04', '.숨김.json'), 'x');
  write(path.join(뿌리, 'mail-sweep', '2026-12-04.md'), '# 메일\n');
  write(path.join(뿌리, 'mail-sweep', '깊은', 'x.md'), 'x');
  write(path.join(뿌리, ...P.split('/'), 'patch.diff'), 'diff\r\n');
  write(path.join(뿌리, '다른칸', 'x.md'), 'x');
  write(path.join(비밀, '모음.json'), '{"secret":1}');
  fs.symlinkSync(비밀, path.join(뿌리, 'design', '2026-12-05'), process.platform === 'win32' ? 'junction' : 'dir');
  let 파일링크 = true;
  try { fs.symlinkSync(path.join(비밀, '모음.json'), path.join(뿌리, 'design', '2026-12-04', '실측.json'), 'file'); } catch (e) { if (e.code !== 'EPERM') throw e; 파일링크 = false; t.diagnostic('이 PC에서 파일 링크를 만들 수 없음 — 아래에서 여는 깃발로 확인'); }
  const 목 = 내보내기읽기(뿌리, { mode: 'list', root: 비밀 });
  assert.equal(목.present, true);
  assert.deepEqual(목.entries.map((e) => e.rel).sort(), [`${P}/patch.diff`, 'design/2026-12-04/모음.json', 'mail-sweep/2026-12-04.md'].sort(), '링크 · 숨김 · 딴 칸은 목록에 없고, 요청의 root는 무시한다');
  const 하나 = 목.entries.find((e) => e.rel.startsWith('design/'));
  assert.deepEqual([하나.size, Math.abs(하나.mtime - fs.statSync(path.join(뿌리, 'design', '2026-12-04', '모음.json')).mtimeMs) < 2], [8, true]);
  const 읽어 = (rels, o = {}) => 내보내기읽기(뿌리, { mode: 'read', root: 비밀, rels, fileLimit: 1 << 20, cap: 1 << 20, ...o }).files;
  const [a, b, c] = 읽어(['design/2026-12-04/모음.json', 'design/2026-12-05/모음.json', `${P}/patch.diff`]);
  assert.deepEqual([Buffer.from(a.body, 'base64').toString(), a.size, a.sha256], ['{"ok":1}', 8, sha('{"ok":1}')]);
  assert.equal(b.error, 'NOT_FOLDER', '중간 링크');
  assert.equal(Buffer.from(c.body, 'base64').toString(), 'diff\r\n');
  if (파일링크) assert.equal(읽어(['design/2026-12-04/실측.json'])[0].error, 'UNREADABLE', '최종 파일 링크');
  // 최종 파일과 폴더를 여는 깃발에 링크 거부가 들어 있다(파일 링크를 못 만드는 PC에서도 본다)
  const 깃발 = spawnSync(python, ['-I', '-c', `import os, runpy
os.O_NOFOLLOW, os.O_DIRECTORY, os.O_NONBLOCK = 1 << 20, 1 << 21, 1 << 22
m = runpy.run_path(${JSON.stringify(읽기글)})
assert m['FLAGS'] & os.O_NOFOLLOW and m['FLAGS'] & os.O_NONBLOCK and not m['FLAGS'] & 3
assert m['DIRFLAGS'] & os.O_NOFOLLOW and m['DIRFLAGS'] & os.O_DIRECTORY
assert m['ROOT'] == '/srv/synk-auto/exports'
calls = []
g = m['open_file'].__globals__
g['DIR_FD'], g['os'] = True, os
real = os.open
os.open = lambda p, f, **k: calls.append((p, f, k)) or 9
m['open_file']('a', 5); m['open_dir']('b', 5)
os.open = real
assert calls == [('a', m['FLAGS'], {'dir_fd': 5}), ('b', m['DIRFLAGS'], {'dir_fd': 5})], calls
`], { encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'SYNK_AUTO_EXPORTS_DIR')) });
  assert.equal(깃발.status, 0, 깃발.stderr);
  for (const bad of ['../secret/모음.json', 'design/../../secret/모음.json', 'design/2026-12-04/.숨김.json', '다른칸/x.md', 'design/2026-12-04', 'mail-sweep/깊은/x.md', '/etc/passwd', 'design\\x\\y', 5, null]) assert.equal(읽어([bad])[0].error, 'BAD_PATH', String(bad));
  assert.deepEqual(읽어(['design/2026-12-04/없음.json', 'design/2020-01-01/모음.json']).map((x) => x.error), ['GONE', 'GONE']);
  assert.equal(읽어(['design/2026-12-04/모음.json'], { fileLimit: 7 })[0].error, 'TOO_LARGE');
  assert.deepEqual(읽어(['design/2026-12-04/모음.json', 'mail-sweep/2026-12-04.md'], { cap: 10 }).map((x) => x.error || 'ok'), ['ok', 'TOO_LARGE'], '남은 예산을 지킨다');
  assert.equal(읽어(['a', 'b', 'c'], { maxFiles: 2 }).length, 2);
  const 표 = path.join(d, 'pwned');
  for (const bad of [`open(${JSON.stringify(표)}, 'w').write('x')`, '', '[]', '{"mode":"exec"}', '{"mode":"read"}', '{"mode":"read","rels":[],"cap":"x"}', '{"mode":"read","rels":[],"cap":-1}']) assert.equal(내보내기읽기(뿌리, bad).error, 'BAD_REQUEST', bad);
  assert.ok(!fs.existsSync(표), '표준 입력은 코드로 실행되지 않는다');
  // 받기 → (ssh 자리에) 실제 읽기 프로그램까지 이어서
  const w = await 세상(t);
  write(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'), '# 이음\n');
  const 열쇠 = write(path.join(d, 'key'), 'x'), 부름 = [];
  const 노드 = { currentAddress: async () => '1.2.3.4', pullSshArgs: (x) => ['-i', 'k', `synk-auto-pull@${x}`], PULL_KEY: 열쇠, KNOWN: 열쇠 };
  const r = await PC(w, { 읽기: null, 노드, 실행: (cmd, args, o) => { 부름.push([cmd, args.at(-1), o.input]); return spawnSync(python, ['-I', 읽기글], { ...o, env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: w.p.exports } }); } }).받기();
  assert.equal(r.코드, 0, JSON.stringify(r));
  assert.equal(읽(path.join(w.d, 'local', 'synk', 'mail-sweep', '2026-12-05.md')), '# 이음\n');
  assert.deepEqual(부름.map((x) => x.slice(0, 2)), [['ssh', 'synk-auto-pull@1.2.3.4'], ['ssh', 'synk-auto-pull@1.2.3.4']], '원격 명령을 붙이지 않는다');
  for (const x of 부름) assert.ok(JSON.parse(x[2]).mode, 'JSON만 보낸다');
});

test('받기예약.ps1: 30분마다 운영 사본의 받기를 걸고, 같은 이름의 남의 예약은 덮지 않는다', () => {
  const s = 읽(path.join(AUTO, '받기예약.ps1'));
  assert.equal(s.charCodeAt(0), 0xfeff, 'Windows PowerShell 5.1이 한글을 읽게 BOM을 둔다');
  assert.match(s, /\$name = 'SYNK 자동화 서버 받기'/);
  assert.match(s, /'-X utf8 -B "\{0\}" --한도 4800 "\{1\}"' -f \$launcher, \$script/, '기본 280초에 끊기지 않는다(GE5)');
  assert.match(s, /RepetitionInterval \(New-TimeSpan -Minutes 30\)/);
  assert.match(s, /\[switch\]\$Apply, \[switch\]\$Remove/);
  assert.match(s, /Description -cne \$marker\) \{ throw/);
  assert.doesNotMatch(s, /서버 자동화 받기|server-ops/);
});

test('저장소: 자동화서버 파일은 LF로 받고, README가 비상 정지와 패치 보기를 알려 준다', () => {
  assert.match(읽(path.join(REPO, '.gitattributes')), /^tools\/자동화서버\/\*\* text eol=lf\r?$/m);
  const s = 읽(path.join(AUTO, 'README.md'));
  for (const k of ['설치.mjs --끄기', '받기.cjs --패치목록', '메일연결.mjs --연결', 'synk-auto-agent', 'synk-auto-mail']) assert.ok(s.includes(k), k);
});

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

const 초 = Math.floor(지금ms / 1000);
const 통 = (id, t, o = {}) => ({ id, t, from: 'z@z.com', subject: `s-${id}`, snippet: '', ...o });

test('회귀 GA1: 인증번호 · 비밀번호 · 토큰 · 전화번호는 Claude 입력 JSON에 평문으로 들어가지 않는다', async (t) => {
  const { 민감가리기, 메일훑기 } = await imp('bin/메일훑기.mjs');
  for (const [글, 값] of [['로그인 인증번호 123456', '123456'], ['verification code: 849201', '849201'], ['OTP 482910', '482910'], ['보안코드 1234-5678', '1234-5678'], ['https://x.com/a?token=abc', 'abc'], ['https://x.com/a?code=zz9', 'zz9'],
    ['482910 is your code', '482910'], ['G-123456 인증', '123456'], ['비밀번호는 hunter2!', 'hunter2'], ['임시 비밀번호: Ab12cd', 'Ab12cd'], ['API키 xyz12345', 'xyz12345'], ['010-1234-5678', '1234-5678'], ['+82 10 1234 5678', '5678'], ['인증 코드 12 34 56', '34'], ['확인코드 ４８２９', '4829'], ['확인코드 ４８２９', '４８２９'], ['aB12cD is your verification code', 'aB12cD'], ['your code is x7Kp2q', 'x7Kp2q'], ['OTP ab12-CD34', 'ab12'], ['로그인 코드 AB1234', 'AB'], ['인증 코드 1a2B3c4D5e', '1a2B3c4D5e'], [`열쇠 ${가짜키('K')}`, 'sk-ant'], ['https://x.com/verify/AbCdEf123456789012345678', '789012']]) assert.ok(!민감가리기(글).includes(값), `${글} → ${민감가리기(글)}`);
  assert.equal(민감가리기('회의 12월 5일 오후 3시'), '회의 12월 5일 오후 3시');
  assert.equal(민감가리기('결제 금액 123456원'), '결제 금액 123456원');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 50, { subject: '로그인 인증번호 안내', snippet: '4829 를 입력하세요 https://x.com/?key=SEKRET' }), 통('m2', 초 - 40, { subject: 'OTP 730155', snippet: `${'가'.repeat(236)} 123456` })] });
  let 준 = null;
  await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async (x) => { 준 = x; return '{"요약":["x"],"중요":[]}'; } });
  assert.doesNotMatch(준, /4829|SEKRET|730155|123456/);
  assert.deepEqual(Object.keys(JSON.parse(준)[0]), ['번호', '계정', '보낸곳', '제목', '앞글'], '모델 입력은 번호(답장필요 선별용)와 가린 네 칸뿐이다');
});

test('회귀 GA2 · CA1: 계정 순서와 상관없이 오래된 것부터 150통을 요약하고, 요약하지 못한 편지의 커서는 올리지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com', 'b@x.com', 'founder@synk.im']);
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  const 옛 = { lastEpoch: 초 - 80000, ids: [{ id: 'old', t: 초 - 80000 }] };
  write(cf, JSON.stringify({ accounts: { 'a@x.com': 옛 } }));
  // a는 오늘 편지 1통, b는 더 오래된 150통
  const g = 가짜메일({ 'rt-a@x.com': [통('a1', 초 - 10, { subject: '오늘까지 회신' })], 'rt-b@x.com': Array.from({ length: 150 }, (_, i) => 통(`b${i}`, 초 - 5000 + i)), 'rt-founder@synk.im': [통('f1', 초 - 20)] });
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return '{"요약":["요약"],"중요":[]}'; };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.deepEqual([r.detail.messages, r.detail.summarized, 받은[0].length], [152, 150, 150]);
  assert.ok(받은[0].every((x) => x.계정 === 'b@x.com'));
  let c = JSON.parse(읽(cf)).accounts;
  assert.deepEqual([c['a@x.com'].lastEpoch, c['a@x.com'].ids], [옛.lastEpoch, 옛.ids], '한 통도 요약되지 않은 계정은 지난 커서 그대로');
  assert.deepEqual([c['b@x.com'].lastEpoch, c['founder@synk.im'].lastEpoch], [초, 초]);
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약 });
  assert.deepEqual([r2.detail.messages, 받은[1].map((x) => x.제목)], [1, ['오늘까지 회신']]);
  c = JSON.parse(읽(cf)).accounts;
  assert.equal(c['a@x.com'].backlogSince, undefined);
  // 나뉘어 요약된 계정: 요약된 마지막 편지까지만
  const w2 = await 서버폴더(t);
  계정들(w2.p, ['a@x.com', 'b@x.com']);
  const g2 = 가짜메일({ 'rt-a@x.com': Array.from({ length: 100 }, (_, i) => 통(`a${i}`, 초 - 9000 + i * 10)), 'rt-b@x.com': Array.from({ length: 150 }, (_, i) => 통(`b${i}`, 초 - 9000 + i * 10)) });
  const 본 = new Set();
  for (let i = 0; i < 3; i += 1) await 메일훑기({ p: w2.p, fetch: g2.fetch, now: 지금ms + i * 1000, 요약: async (x) => { for (const m of JSON.parse(x)) { const k = `${m.계정}${m.제목}`; assert.ok(!본.has(k), `두 번 요약 ${k}`); 본.add(k); } return '{"요약":["x"],"중요":[]}'; } });
  assert.equal(본.size, 250, '하나도 빠지지 않는다');
});

test('회귀 GA3: 복구 구간이 한 회차를 넘으면 다음 날 7일 하한이 지나가도 남은 편지를 읽고, 14일보다 옛날로는 가지 않는다', async (t) => {
  const { 메일훑기, 시작초 } = await imp('bin/메일훑기.mjs');
  assert.equal(시작초({ lastEpoch: 초 - 30 * 86400, backlogSince: 초 - 8 * 86400 }, 초), 초 - 8 * 86400);
  assert.equal(시작초({ lastEpoch: 초 - 30 * 86400, backlogSince: 초 - 40 * 86400 }, 초), 초 - 14 * 86400);
  assert.equal(시작초({ lastEpoch: 초 - 3600, backlogSince: 초 - 6 * 86400 }, 초), 초 - 4200);
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  write(cf, JSON.stringify({ accounts: { 'a@x.com': { lastEpoch: 초 - 20 * 86400, ids: [] } } }));
  // 7일 구간의 가장 오래된 두 시간에 310통이 몰려 있다
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 310 }, (_, i) => 통(`m${i}`, 초 - 7 * 86400 + 60 + i * 20)) });
  const 수 = [];
  for (let d = 0; d < 4; d += 1) {
    const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + d * 86400e3, 요약: async () => '{"요약":["x"],"중요":[]}' });
    수.push(r.detail.messages);
    if (d < 2) assert.ok(Number.isFinite(JSON.parse(읽(cf)).accounts['a@x.com'].backlogSince));
  }
  assert.deepEqual(수, [150, 150, 10, 0]);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].backlogSince, undefined, '다 읽으면 지운다');
});

test('회귀 GA4: 상세 조회는 여섯 통씩 나란히 하고, 예산을 넘기면 남은 계정을 미루되 읽은 것은 저장한다', async (t) => {
  const { 메일훑기, 병렬실행 } = await imp('bin/메일훑기.mjs');
  let 지금 = 0, 최대 = 0;
  const out = await 병렬실행(Array.from({ length: 20 }, (_, i) => i), 6, async (x) => { 지금 += 1; 최대 = Math.max(최대, 지금); await new Promise((r) => setTimeout(r, 3)); 지금 -= 1; return x * 2; });
  assert.deepEqual([최대, out[19], out.length], [6, 38, 20]);
  await assert.rejects(병렬실행([1, 2, 3], 2, async () => { throw new Error('x'); }), /x/);
  const w = await 서버폴더(t);
  const 이름들 = Array.from({ length: 9 }, (_, i) => `a${i}@x.com`);
  계정들(w.p, 이름들);
  // 편지 하나가 0.5초: 여섯씩 나란히라 계정 하나(150통)에 12.5초. 가짜 시계로 잰다.
  const g = 가짜메일(Object.fromEntries(이름들.map((e) => [`rt-${e}`, Array.from({ length: 300 }, (_, i) => 통(`${e[1]}m${i}`, 초 - 8000 + i))])));
  let 시 = 0;
  const fetch = async (u, o) => { if (/messages\/[^/?]+\?/.test(u)) 시 += 500 / 6; return g.fetch(u, o); };
  const r = await 메일훑기({ p: w.p, fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시 });
  assert.deepEqual([r.status, r.detail.read, r.detail.deferred], ['ok', 9, 0]);
  assert.ok(시 < 4 * 60e3, `9계정 따라잡기 ${Math.round(시 / 1000)}초`);
  // 실제로 나란히 물었는지 센다. 하나씩 읽게 바뀌면 바로 실패한다(GB3).
  const w3 = await 서버폴더(t);
  계정들(w3.p, ['a@x.com']);
  const g3 = 가짜메일({ 'rt-a@x.com': Array.from({ length: 30 }, (_, i) => 통(`p${i}`, 초 - 100 + i)) }, { 늦춤ms: 5 });
  await 메일훑기({ p: w3.p, fetch: g3.fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.ok(g3.재기.maxInFlight >= 2 && g3.재기.maxInFlight <= 6, `동시 ${g3.재기.maxInFlight}`);
  const w2 = await 서버폴더(t);
  계정들(w2.p, ['a@x.com', 'b@x.com']);
  const g2 = 가짜메일({ 'rt-a@x.com': [통('a1', 초 - 10)], 'rt-b@x.com': [통('b1', 초 - 10)] });
  let 시2 = 0;
  const 느림 = async (u, o) => { 시2 += 1000; return g2.fetch(u, o); };
  const cf2 = path.join(w2.p.state, 'mail', 'cursors.json');
  const x = await 메일훑기({ p: w2.p, fetch: 느림, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시2, 예산ms: 2500 });
  assert.deepEqual([x.status, x.code, x.detail.read, x.detail.deferred], ['failed', 'DEFERRED_BUDGET', 1, 1], '미룬 계정이 있으면 성공이 아니다(GC5)');
  assert.deepEqual(JSON.parse(읽(cf2)).accounts['b@x.com'], { lastEpoch: null, backlogSince: 초 - 86400, ids: [] });
  const y = await 메일훑기({ p: w2.p, fetch: 느림, now: 지금ms + 1000, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시2, 예산ms: 2500 });
  assert.equal(y.detail.summarized, 1, '밀린 계정을 먼저 읽는다');
  assert.equal(JSON.parse(읽(cf2)).accounts['b@x.com'].lastEpoch, 초 + 1);
});

test('회귀 GA6 · GA8: founder만 새 메일이면 모순 없이 쓰고, 보낸곳은 꺾쇠 안 주소로 가른다', async (t) => {
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.equal(보낸곳종류('"team@example.org" <contact@seoul.go.kr>'), '기관');
  assert.equal(보낸곳종류('"a@seoul.go.kr" <kim@example.com>'), '손님');
  assert.equal(보낸곳종류('noreply@synk.im 손님 <kim@example.com>'), '손님');
  const w = await 서버폴더(t);
  계정들(w.p, ['founder@synk.im']);
  const g = 가짜메일({ 'rt-founder@synk.im': [통('f1', 초 - 50)] });
  const out = path.join(w.p.exports, 'mail-sweep', '2026-12-05.md');
  await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => { throw new Error('부르면 안 됨'); } });
  assert.match(읽(out), /founder 계정만 새 메일이 들어왔어요[\s\S]*새 메일 1건/);
  assert.doesNotMatch(읽(out), /새 메일이 없어요\./);
  await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.match(읽(out), /새 메일이 없어요\./);
});

test('회귀 GA7: 요약을 쓰고 커서를 적기 전에 끊겨도 모델을 다시 부르거나 요약을 두 번 붙이지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const 함 = [통('m1', 초 - 100), 통('m2', 초 - 90)];
  const g = 가짜메일({ 'rt-a@x.com': 함 });
  const cf = path.join(w.p.state, 'mail', 'cursors.json'), 예고 = path.join(w.p.state, 'mail', 'last-batch.json'), out = path.join(w.p.exports, 'mail-sweep', '2026-12-05.md');
  let n = 0;
  const 해 = (ms) => 메일훑기({ p: w.p, fetch: g.fetch, now: ms, 요약: async () => { n += 1; return '{"요약":["요약 줄"],"중요":[]}'; } });
  await 해(지금ms);
  const 커서 = JSON.parse(읽(cf)).accounts, 글 = 읽(out);
  const key = /<!-- batch:([0-9a-f]{16}) -->/.exec(글)[1];
  assert.ok(!fs.existsSync(예고));
  // 커서가 적히지 않은 것처럼 되돌린다: 같은 묶음이면 다음 날이어도 커서만 올린다
  fs.rmSync(cf);
  const r = await 해(지금ms + 15 * 3600e3);
  assert.deepEqual([r.code, n, 읽(out)], ['ALREADY_SUMMARIZED', 1, 글]);
  assert.ok(JSON.parse(읽(cf)).accounts['a@x.com'].ids.some((x) => x.id === 'm1'));
  // 새 편지가 섞여 묶음이 달라져도, 적어 둔 예고로 커서를 먼저 올린다
  fs.rmSync(cf);
  write(예고, JSON.stringify({ batchKey: key, date: '2026-12-05', accounts: 커서 }));
  함.push(통('m3', 초 + 500));
  const r2 = await 해(지금ms + 1000e3);
  assert.deepEqual([r2.detail.messages, n], [1, 2], '새 편지 한 통만 요약한다');
  // 요약 파일에 표가 없는 예고(요약을 쓰기 전에 끊김)는 쓰지 않는다
  fs.rmSync(cf);
  write(예고, JSON.stringify({ batchKey: '0'.repeat(16), date: '2026-12-05', accounts: 커서 }));
  assert.equal((await 해(지금ms + 1100e3)).detail.messages, 3);
});

test('회귀 GA13: 실행.mjs는 --강제와 --정리를 함께 받지 않는다', () => {
  const 없 = path.join(os.tmpdir(), 'synk-auto-없음');
  const r = spawnSync(process.execPath, [path.join(AUTO, 'bin', '실행.mjs'), 'tip-sync', '--강제', '--정리'], { encoding: 'utf8', env: { ...process.env, SYNK_AUTO_ROOT: 없, SYNK_AUTO_ETC: 없 } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /쓰는 법/);
});

test('회귀 심볼릭 링크: /opt/synk-auto/app 같은 링크 경로로 띄워도 실행.mjs가 직접 실행으로 판정된다', async (t) => {
  const { 직접실행인가 } = await imp('bin/실행.mjs');
  const 진짜 = path.join(AUTO, 'bin', '실행.mjs');
  assert.equal(직접실행인가(진짜, 진짜), true);
  assert.equal(직접실행인가(undefined, 진짜), false);
  assert.equal(직접실행인가(path.join(AUTO, 'bin', '없는파일.mjs'), 진짜), false);
  const d = tmp(t, 'symlink');
  const 링크 = path.join(d, 'app');
  try { fs.symlinkSync(AUTO, 링크, process.platform === 'win32' ? 'junction' : 'dir'); } catch (e) { t.skip(`링크를 만들 수 없음: ${e.code}`); return; }
  const 링크파일 = path.join(링크, 'bin', '실행.mjs');
  assert.equal(직접실행인가(링크파일, 진짜), true);
  // 고치기 전에는 링크로 띄우면 가드가 거짓이 되어 아무것도 안 하고 끝 코드 0으로 끝났다 — 이제는 쓰는 법(끝 코드 2)이 나온다.
  const 없 = path.join(os.tmpdir(), 'synk-auto-없음');
  const r = spawnSync(process.execPath, [링크파일], { encoding: 'utf8', env: { ...process.env, SYNK_AUTO_ROOT: 없, SYNK_AUTO_ETC: 없 } });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /쓰는 법/);
});

test('회귀 GC8: 두 계정을 동시에 연결해도 둘 다 목록에 남는다', async (t) => {
  const d = tmp(t, 'connect');
  const js = write(path.join(d, 'c.mjs'), `
    import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
    const m = await import(${JSON.stringify(pathToFileURL(path.join(AUTO, '메일연결.mjs')).href)});
    const [email, dir] = process.argv.slice(2);
    const 자리 = (n) => path.join(dir, crypto.createHash('sha1').update(n).digest('hex'));
    const 잠 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const store = { 읽기: (n) => { let v = null; try { v = JSON.parse(fs.readFileSync(자리(n), 'utf8')); } catch {} 잠(300); return v; }, 쓰기: (n, v) => { 잠(300); fs.writeFileSync(자리(n), JSON.stringify(v)); }, 지우기: () => {} };
    m.저장({ address: email, refreshToken: 'r' }, { id: 'cid' }, store, { lockFile: path.join(dir, 'x.lock') });
  `);
  const 돌 = (email) => new Promise((r) => { const c = require('node:child_process').spawn(process.execPath, [js, email, d], { windowsHide: true }); let e = ''; c.stderr.on('data', (x) => { e += x; }); c.on('close', (code) => r([code, e])); });
  const 답 = await Promise.all([돌('a@x.com'), 돌('b@x.com')]);
  assert.deepEqual(답.map((x) => x[0]), [0, 0], 답.map((x) => x[1]).join());
  const m = await imp('메일연결.mjs');
  const 목록 = JSON.parse(읽(path.join(d, crypto.createHash('sha1').update(m.자격이름).digest('hex'))));
  assert.deepEqual(목록.accounts.map((a) => a.email).sort(), ['a@x.com', 'b@x.com']);
});

test('회귀 GB1 · CB1: 샌드박스 인자는 자격 · 상태 · 내보내기를 덮고 작업 사본만 열며, 시험은 네트워크가 없고, bwrap이 없으면 막는다', async () => {
  const { 샌드박스인자, 샌드박스실행준비 } = await imp('lib/공통.mjs');
  const 사본 = '/srv/synk-auto/work/x-1';
  const 글 = 샌드박스인자('/opt/claude', ['-p'], { cwd: 사본, rwBinds: ['/tmp/cfg'], roBinds: [`${사본}/.git`], net: true, 있나: () => true }).join(' ');
  for (const k of ['--unshare-user', '--unshare-pid', '--die-with-parent', '--new-session', '--ro-bind / /', '--tmpfs /run/credentials', '--tmpfs /etc/synk-auto', '--tmpfs /srv/synk-auto/exports', '--tmpfs /srv/synk-auto/state', '--tmpfs /srv/synk-auto/work', '--tmpfs /var/lib/synk-auto-agent', '--tmpfs /var/lib/synk-auto-pull', `--chdir ${사본} -- /opt/claude -p`]) assert.ok(글.includes(k), k);
  assert.ok(!글.includes('--unshare-net') && !/--tmpfs \/run( |$)/.test(글), 'DNS가 사는 /run은 덮지 않는다');
  const 차례 = ['--tmpfs /tmp ', '--tmpfs /srv/synk-auto/work', `--bind ${사본} `, '--bind /tmp/cfg ', `--ro-bind ${사본}/.git `].map((k) => 글.indexOf(k));
  assert.deepEqual(차례, [...차례].sort((x, y) => x - y), '덮은 뒤에 열어야 보인다');
  assert.ok(차례.every((i) => i >= 0));
  // GC1 · CC1: 부르는 쪽이 적지 않아도 .git은 늘 읽기 전용이고, 쓰기로 여는 자리보다 뒤에 걸린다
  for (const net of [true, false]) { const a = 샌드박스인자('n', [], { cwd: 사본, net, rwBinds: [사본], 있나: () => true }).join(' '); assert.ok(a.lastIndexOf(`--ro-bind ${사본}/.git ${사본}/.git`) > a.lastIndexOf(`--bind ${사본} `)); }
  assert.equal((글.match(/--ro-bind \/srv\/synk-auto\/work\/x-1\/\.git/g) || []).length, 1);
  assert.ok(샌드박스인자('n', [], { cwd: '/w', 있나: () => false }).includes('--unshare-net'));
  for (const [platform, 있나] of [['linux', () => false], ['win32', () => true]]) assert.throws(() => 샌드박스실행준비('n', [], { cwd: '/w', require: true, platform, 있나 }), (e) => e.code === 'SANDBOX_MISSING');
  assert.deepEqual(샌드박스실행준비('n', ['a'], { cwd: '/w', platform: 'win32' }), { cmd: 'n', args: ['a'] });
  assert.equal(샌드박스실행준비('n', ['a'], { cwd: '/w', platform: 'linux', 있나: () => true }).cmd, '/usr/bin/bwrap');
  const src = 읽(path.join(AUTO, 'lib', '작업.mjs'));
  assert.doesNotMatch(src, /Bash\(node:\*\)|Bash\(ls:\*\)|Bash\(node --test|path-travel\/qa\/:\*\)/);
  // 에이전트 단위는 bwrap의 새 /proc을 막는 설정을 쓰지 않는다
  for (const f of fs.readdirSync(path.join(AUTO, 'systemd')).filter((x) => x.endsWith('.service'))) { const s = 읽(path.join(AUTO, 'systemd', f)); assert.equal(/ProtectKernelTunables|ProtectKernelLogs/.test(s), !/^User=synk-auto-agent$/m.test(s), f); }
});

test('회귀 GB1 · GB9 · GB10: 모델은 샌드박스로 뜨고, 남은 시간 0이면 띄우지 않으며, 키를 바꿔도 달러 상한이 이어진다', async (t) => {
  const { 클로드실행 } = await imp('lib/클로드실행.mjs');
  const d = tmp(t, 'budget');
  const tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const credFile = write(path.join(d, 'claude-keys.json'), JSON.stringify(번들()));
  const 상한들 = [], 준비들 = [];
  let 답들 = [];
  const run = async (cmd, args, o) => { assert.equal(cmd, 'BW'); assert.equal(o.env.CREDENTIALS_DIRECTORY, undefined); 상한들.push(args[args.indexOf('--max-budget-usd') + 1]); return 답들.shift(); };
  const o = { credFile, stateDir: path.join(d, 's'), tmpRoot, cwd: d, 입력: 'x', run, 비용상한USD: 10, 추가폴더: ['/rw'], 읽기추가폴더: ['/ro'], env: { CREDENTIALS_DIRECTORY: 'leak' }, baseEnv: { ...process.env, CREDENTIALS_DIRECTORY: 'x' },
    sandbox: (cmd, args, s) => { 준비들.push(s); return { cmd: 'BW', args: ['--', cmd, ...args] }; }, fetch: async () => 응답(200, { usage: {} }) };
  const 줄 = (j) => ({ ...성공, out: `${JSON.stringify({ type: 'result', ...j })}\n` });
  const 부족답 = (usd) => 줄({ is_error: true, result: 'Credit balance is too low', total_cost_usd: usd });
  답들 = [부족답(4), 줄({ result: '끝', total_cost_usd: 1.5, num_turns: 1 })];
  const r = await 클로드실행(o);
  assert.deepEqual([상한들, r.비용], [['10.00', '6.00'], 5.5]);
  const s = 준비들[0];
  assert.deepEqual([s.net, s.rwBinds.slice(1), s.roBinds, s.require], [true, ['/rw'], ['/ro', path.join(d, '.git')], process.platform === 'linux']);
  assert.ok(s.rwBinds[0].startsWith(tmpRoot));
  답들 = [부족답(9.97)];
  await assert.rejects(클로드실행({ ...o, stateDir: path.join(d, 's2') }), (e) => e.code === 'BUDGET_EXCEEDED');
  assert.equal(상한들.length, 3, '상한을 다 쓰면 새 키를 부르지 않는다');
  답들 = [줄({ is_error: true, subtype: 'error_max_budget_usd', total_cost_usd: 10 })];
  await assert.rejects(클로드실행({ ...o, stateDir: path.join(d, 's3') }), (e) => e.code === 'BUDGET_EXCEEDED');
  const 앞 = 상한들.length;
  await assert.rejects(클로드실행({ ...o, stateDir: path.join(d, 's4'), timeoutMs: 0 }), (e) => e.code === 'TIMEOUT');
  assert.equal(상한들.length, 앞, '시간이 0이면 모델을 띄우지 않는다');
  await assert.rejects(클로드실행({ ...o, stateDir: path.join(d, 's5'), sandbox: () => { throw Object.assign(new Error('x'), { code: 'SANDBOX_MISSING' }); } }), (e) => e.code === 'SANDBOX_MISSING');
  assert.deepEqual(fs.readdirSync(tmpRoot), []);
});

test('회귀 GB2: AGENTS.md 같은 운영 문서는 자동 반영 작업을 포함한 모든 작업에서 거절한다', async () => {
  const { 경로검사, PATCH_POLICIES, 패치검사 } = await imp('lib/패치.mjs');
  const 코드 = (j, p) => { try { 경로검사(j, p); return 'OK'; } catch (e) { return e.code; } };
  for (const j of Object.keys(PATCH_POLICIES)) for (const p of ['docs/오리진/판/AGENTS.md', 'docs/참고카드/카드/AGENTS.md', 'docs/참고카드/카드/claude.md', 'experiences/path-app/CLAUDE.md', 'docs/_ops/트랙.md', '.github/x.md']) assert.equal(코드(j, p), 'PATH_DENIED', `${j} ${p}`);
  assert.equal(패치검사(...묶('origin-plan', 새파일('docs/오리진/판/AGENTS.md'), ['docs/오리진/판/AGENTS.md'])).code, 'PATH_DENIED');
});

test('회귀 GB3 · CA4: 줄 순서만 바꾼 패치와 지우기만 한 패치도 반영 전에는 남고 반영 뒤에만 풀린다', async (t) => {
  for (const [이름, 앞, 뒤, 딴커밋] of [
    ['순서', 'const aaaa = 1;\nconst bbbb = 2;\n끝줄입니다\n', 'const bbbb = 2;\nconst aaaa = 1;\n끝줄입니다\n', null],
    ['삭제', '남길 줄 하나\n지울 줄 하나\n남길 줄 둘\n', '남길 줄 하나\n남길 줄 둘\n', '남길 줄 하나 고침\n새로 낀 줄\n남길 줄 둘\n'],
    ['바꿈', '앞줄입니다\n옛 줄입니다\n뒷줄입니다\n', '앞줄입니다\n새 줄입니다\n뒷줄입니다\n', '앞줄 고침\n새 줄입니다\n뒷줄 고침\n'],
  ]) {
    const w = await 세상(t, { 'src/x.js': 앞 });
    const patchId = await 냄(w, 'origin-build', 'src/x.js', 뒤);
    const e = JSON.parse(읽(w.p.pending)).patches[0];
    assert.equal(e.files[0].reordered, 이름 === '순서');
    assert.deepEqual(w.공.대기패치정리(w.p, { headSha: w.head, repo: w.seed, now: 지금ms }), [], `${이름}: 반영 전`);
    assert.equal(w.공.반영됐나({ ...e, exportPath: null }, w.head, w.seed), false, `${이름}: 패치 파일이 없어도 반영 전에는 남긴다`);
    const 반영 = w.커밋('src/x.js', 딴커밋 || 뒤, '반영');
    if (딴커밋) assert.equal(w.공.반영됐나({ ...e, exportPath: null }, 반영, w.seed), true, `${이름}: 둘레가 바뀌어도 안다`);
    assert.deepEqual(w.공.대기패치정리(w.p, { headSha: 반영, repo: w.seed, now: 지금ms }), [patchId], `${이름}: 반영 뒤`);
  }
});

test('회귀 GB4: 대기 정리는 git을 보는 동안 잠금을 쥐지 않고, 그 사이 적힌 새 항목을 지우지 않는다', async (t) => {
  const w = await 세상(t);
  const 항목 = (id, at) => ({ jobId: 'seoul-day', targetKey: id, patchId: id, baseSha: w.head, createdAt: new Date(at).toISOString(), files: [], exportPath: null });
  w.공.대기패치적기(w.p, 항목('old', 지금ms - 8 * 86400e3));
  const 지움 = w.공.대기패치정리(w.p, { headSha: w.head, repo: w.p.repo, now: 지금ms, 사이: () => {
    assert.ok(!fs.existsSync(path.join(w.p.state, 'pending-patches.lock')), '잠금을 쥐지 않는다');
    const v = JSON.parse(읽(w.p.pending)); v.patches.push(항목('new', 지금ms)); fs.writeFileSync(w.p.pending, JSON.stringify(v));
  } });
  assert.deepEqual([지움, JSON.parse(읽(w.p.pending)).patches.map((e) => e.patchId)], [['old'], ['new']]);
});

test('회귀 GB5: 패치를 내보낸 직후 끊겨도 다음 회차가 그 패치를 찾아 모델 없이 시트 기록을 잇는다', (t) => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const w = await 세상(t);
  const 표시 = path.join(w.p.state, 'tip-judge-review.json');
  const a = 팁세상(w);
  let 앞표시 = null;
  const m = 맥(w, { 모델: a.모델, deps: { ...a.deps, 패치내보내기: (...x) => { 앞표시 = JSON.parse(읽(표시)); return 패치내보내기(...x); } } });
  assert.equal((await 실행('tip-judge', {}, m.deps)).결과.status, 'ok');
  assert.deepEqual([앞표시.stage, typeof 앞표시.targetKey, 앞표시.카드], ['exporting', 'string', ['docs/참고카드/카드/2026-12-05_팁.md']], '내보내기 전에 먼저 적는다');
  const 다시 = async () => { const b = 팁세상(w); const x = 맥(w, { 모델: b.모델, deps: b.deps }); const r = await 실행('tip-judge', {}, x.deps); assert.equal(r.결과.status, 'ok', JSON.stringify(r.결과)); return [x.부른.length, b.시트.length, fs.existsSync(표시)]; };
  // 내보낸 뒤 · 번호를 적기 전에 끊긴 상태
  write(표시, JSON.stringify(앞표시));
  assert.deepEqual(await 다시(), [0, 1, false]);
  // PC가 먼저 올려 대기 장부에서 빠졌어도 내보낸 폴더로 찾는다
  write(표시, JSON.stringify(앞표시)); fs.rmSync(w.p.pending);
  assert.deepEqual(await 다시(), [0, 1, false]);
  // 나간 패치가 없으면 표시를 지우고 새로 판단한다
  write(표시, JSON.stringify({ ...앞표시, targetKey: 'tips-다른것' }));
  fs.rmSync(path.join(w.p.exports, 'patches'), { recursive: true });
  assert.deepEqual(await 다시(), [1, 1, false]);
}));

test('회귀 GB6: 카드 두 장 중 한 장만 master에 들어갔어도 빠진 한 장만 얹어 이어 적는다', (t) => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const 둘 = ['2026-12-05_가.md', '2026-12-05_나.md'];
  const a = 팁세상(w, { 카드들: 둘, 장부실패: true });
  assert.equal((await 실행('tip-judge', {}, 맥(w, { 모델: a.모델, deps: a.deps }).deps)).결과.code, 'LEDGER_WRITE');
  w.커밋(`docs/참고카드/카드/${둘[0]}`, '사람이 먼저 올린 카드\n', 'docs: 카드 한 장');
  const b = 팁세상(w, { 카드들: 둘 });
  const m2 = 맥(w, { 모델: b.모델, deps: b.deps });
  // 시트에 적는 순간 작업 사본에 빠졌던 둘째 카드가 실제로 얹혀 있어야 한다(GB4).
  const 본 = [];
  const runSync = b.deps.runSync;
  m2.deps.runSync = (cmd, args) => { if (args[1] === 'review') 본.push(둘.map((f) => { const x = path.join(w.마지막, 'docs/참고카드/카드', f); return fs.existsSync(x) ? 읽(x) : null; })); return runSync(cmd, args); };
  const r = await 실행('tip-judge', {}, m2.deps);
  assert.equal(r.결과.status, 'ok', JSON.stringify(r.결과));
  assert.deepEqual([m2.부른.length, b.시트.length], [0, 2]);
  assert.deepEqual(본[0], ['사람이 먼저 올린 카드\n', `---\n머리: x\n---\n${둘[1]}\n`]);
}));

test('회귀 GA12: 카드 머리 정보가 틀리면 패치도 시트 기록도 나가지 않는다', (t) => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const a = 팁세상(w, { 카드오류: '머리 틀림' });
  await 실행('tip-judge', {}, 맥(w, { 모델: a.모델, deps: a.deps }).deps);
  assert.deepEqual([a.시트.length, a.순서.includes('동기'), a.순서.includes('카드검사'), fs.existsSync(path.join(w.p.exports, 'patches')), fs.existsSync(w.p.pending)], [0, false, true, false, false]);
  // 앞 검사를 지난 뒤 내보내기 단계에서만 틀려도 막는다
  const w2 = await 세상(t);
  const b = 팁세상(w2);
  let n = 0;
  const runSync = (cmd, args) => { const r = b.deps.runSync(cmd, args); if (!args.includes('--json')) return r; n += 1; return n < 2 ? r : { ...r, stdout: JSON.stringify(JSON.parse(r.stdout).map((x) => ({ 파일: x.파일, 오류: '머리 틀림' }))) }; };
  const r2 = await 실행('tip-judge', {}, 맥(w2, { 모델: b.모델, deps: { ...b.deps, runSync } }).deps);
  assert.deepEqual([r2.결과.code, b.시트.length, fs.existsSync(path.join(w2.p.exports, 'patches')), fs.existsSync(path.join(w2.p.state, 'tip-judge-review.json'))], ['CARD_INVALID', 0, false, false]);
}));

test('관련시험은 삭제한 JS를 건너뛰고 옵션처럼 생긴 파일 이름도 문법 검사한다', async (t) => {
  const { 관련시험 } = await imp('jobs/shared.mjs');
  const { p } = await 서버폴더(t);
  fs.mkdirSync(p.repo, { recursive: true });
  git(p.repo, 'init', '-q');
  write(path.join(p.repo, '--sample.js'), 'const x = 1;');
  const calls = [];
  const c = {
    p, node: process.execPath, childEnv: () => ({}), selectTests: () => ({ 시험: [] }),
    sandbox: (cmd, args) => ({ cmd, args }),
    run: (cmd, args, { cwd }) => {
      calls.push(args);
      const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true });
      return { code: r.status, err: r.stderr, out: r.stdout };
    },
  };
  assert.equal(await 관련시험(c, { dir: p.repo }, ['deleted.mjs', '--sample.js']), null);
  assert.deepEqual(calls, [['--check', '--', '--sample.js']]);
});

test('회귀 GB7: 시험 고르기는 공용 리포 도구로만 하고, 고르지 못하면 실패하며, 시험이 없으면 문법이라도 본다', async (t) => {
  const { 실행, 맥락 } = await imp('lib/작업.mjs');
  const w = await 세상(t, { 'docs/오리진/판/card-a.md': '# 장\n', 'tools/관련시험.js': "module.exports = { 고르기: () => ({ 시험: ['trusted.test.js'], 기록전용: false }) };\n" });
  const 기본고르기 = 맥락({ p: w.p, env: {} }).selectTests;
  assert.deepEqual(기본고르기({ root: 'R', 바뀐: ['x'] }).시험, ['trusted.test.js'], '작업 사본이 아니라 공용 리포 것을 부른다');
  const 장 = { ...성공, out: JSON.stringify({ 장: [{ id: 'card-a' }] }) };
  const 시험방 = [];
  const 해 = async (selectTests, 시험답 = () => 성공) => {
    const 부름 = [];
    const m = 맥(w, { 모델: (a) => { write(path.join(a.cwd, 'tools/관련시험.js'), 'process.exit(0);\n'); write(path.join(a.cwd, 'src/n.js'), 'n();\n'); }, deps: { selectTests, sandbox: (cmd, args, s) => { 부름.push([args, s.net, s.roBinds.map((x) => path.basename(x))]); 시험방.push([s.cwd, fs.existsSync(path.join(s.cwd, 'src', 'n.js'))]); return { cmd, args }; }, run: async (cmd, args) => (args.includes('다음') ? 장 : 시험답(args)) } });
    fs.rmSync(path.join(w.p.state, 'build-attempts.json'), { force: true });
    return [(await 실행('origin-build', {}, m.deps)).결과.code, 부름];
  };
  assert.equal((await 해(() => { throw new Error('x'); }))[0], 'TEST_SELECT_FAILED');
  assert.equal((await 해(() => ({ 시험: ['--x'] })))[0], 'TEST_SELECT_FAILED');
  assert.equal((await 해(() => ({ 시험: ['tests/a.test.js'] }), () => ({ ...성공, timedOut: true })))[0], 'TIMEOUT', '코드 0이어도 시간 초과면 실패');
  const [코드2, 부름2] = await 해(() => ({ 시험: [], 기록전용: false }), (a) => (a[0] === '--check' && a[1] === '--' && a[2] === 'src/n.js' ? { ...성공, code: 1, err: 'SyntaxError' } : 성공));
  assert.deepEqual([코드2, 부름2.map((x) => x[0])], ['TEST_FAILED', [['--check', '--', 'tools/관련시험.js'], ['--check', '--', 'src/n.js']]]);
  const [코드3, 부름3] = await 해(기본고르기);
  assert.equal(코드3, 'PATCH_EXPORTED');
  assert.deepEqual(부름3, [[['--test', 'trusted.test.js'], false, ['.git']]], '모델이 고친 고르기 도구는 쓰이지 않고, 네트워크 없이, .git은 읽기만');
  assert.ok(시험방.length && 시험방.every(([x, 있음]) => /^test-origin-build-[0-9a-f]{10}-[0-9a-f]{8}$/.test(path.basename(x)) && 있음), '시험은 복제에서만 돈다(GD9)');
  assert.deepEqual(fs.readdirSync(w.p.work), []);
});

test('회귀 GB8: 시간을 넘긴 실행은 부모가 0으로 끝났어도 성공으로 돌려주지 않는다', async () => {
  const { 돌리기 } = await imp('lib/공통.mjs');
  const r = await 돌리기(process.execPath, ['-e', "const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},9000)'],{stdio:['ignore','inherit','inherit'],detached:true});c.unref();"], { timeoutMs: 5000 });
  assert.deepEqual([r.timedOut, r.code], [true, 124]);
  const 좋음 = await 돌리기(process.execPath, ['-e', ''], { timeoutMs: 60000 });
  assert.deepEqual([좋음.timedOut, 좋음.code], [false, 0]);
});

test('회귀 GB12 · GC9 · GA11: 디자인 수집은 달이 바뀌어도 꼭 3일마다 돌고, 실패한 날은 성공으로 세지 않는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  for (const [날들, 기대] of [
    [['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'], ['run', 'skip', 'skip', 'run', 'skip', 'skip', 'run']],
    [['2027-02-28', '2027-03-01', '2027-03-02', '2027-03-03'], ['run', 'skip', 'skip', 'run']],
  ]) {
    const w = await 세상(t);
    const 된 = [];
    for (const 날 of 날들) {
      const now = Date.parse(`${날}T06:30:30+09:00`) + (된.length ? 0 : 40e3); // 첫날은 조금 늦게 시작했다
      const r = await 실행('design-ref', {}, 맥(w, { now, deps: { run: async () => ({ ...성공, out: '{"올림":"바뀜"}\n' }) } }).deps);
      된.push(r.결과.code === 'CADENCE_SKIP' ? 'skip' : r.결과.status === 'ok' ? 'run' : r.결과.code);
    }
    assert.deepEqual(된, 기대, 날들[0]);
    const s = JSON.parse(읽(path.join(w.p.runs, 'design-ref.json')));
    assert.ok(s.lastHealthyAt, '쉬는 날도 제대로 돈 것으로 센다');
  }
  const w = await 세상(t);
  const 못 = async (더, force = false) => (await 실행('design-ref', { force }, 맥(w, { now: 지금ms + 더, deps: { run: async () => ({ ...성공, out: '{"올림":"못 올림 — 403"}\n' }) } }).deps)).결과.code;
  assert.deepEqual([await 못(0), await 못(86400e3)], ['UPLOAD_FAILED', 'UPLOAD_FAILED'], '실패하면 다음 날 바로 다시 한다');
  const 주기 = path.join(w.p.state, 'design-ref-cadence.json');
  assert.ok(!fs.existsSync(주기));
  write(주기, JSON.stringify({ lastOkDate: '2026-12-05', lastOkMs: 지금ms }));
  assert.deepEqual([await 못(3600e3), await 못(3600e3, true)], ['CADENCE_SKIP', 'UPLOAD_FAILED'], '--강제는 주기를 보지 않는다');
});

test('회귀 GB13: 최신 master를 받지 못하면 Claude를 부르지 않고 실패로 끝난다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  let 지움 = 0;
  const m = 맥(w, { deps: { run: async () => 성공, 만들기: () => ({ dir: w.d, baseSha: w.head, warning: 'FETCH_FAILED' }), 지우기: () => { 지움 += 1; } } });
  for (const id of ['origin-plan', 'origin-build', 'path-refresh']) assert.equal((await 실행(id, {}, m.deps)).결과.code, 'FETCH_FAILED', id);
  assert.deepEqual([m.부른.length, 지움], [0, 3]);
});

test('회귀 CB3: 어제 낸 기획 · 총괄 패치가 아직 반영되지 않았으면 오늘 회차는 건너뛴다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const 해 = async (id, now, rel) => { const m = 맥(w, { now, 모델: (a) => { write(path.join(a.cwd, ...rel.split('/')), `# 글 ${now}\n| 12-04 | 총괄 |\n`); }, deps: { run: async () => 성공 } }); return [(await 실행(id, {}, m.deps)).결과.code, m.부른.length]; };
  for (const [id, rel] of [['origin-chief', 'docs/오리진/작업장부.md'], ['origin-plan', 'docs/오리진/판/새장.md']]) {
    assert.equal(w.공.작업대기패치있나(w.p, id, 지금ms), null);
    assert.deepEqual(await 해(id, 지금ms, rel), ['PATCH_EXPORTED', 1], id);
    assert.ok(w.공.작업대기패치있나(w.p, id, 지금ms));
    assert.deepEqual(await 해(id, 지금ms + 86400e3, rel), ['PENDING_PATCH_EXISTS', 0], id);
  }
});

test('회귀 CB4: 두 번 실패한 장은 7일 쉬고 다음 장으로 가며, 성공하면 실패 기록을 지운다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t, { 'docs/오리진/판/card-a.md': '# 장\n', 'docs/오리진/판/card-b.md': '# 장\n', 'docs/참고.md': '글\n' });
  const 장부파일 = path.join(w.p.state, 'build-attempts.json'), 장부 = () => JSON.parse(읽(장부파일));
  let 다음인자 = null;
  const 해 = async (now, { 모델 = () => {}, 시험코드 = 0, claude } = {}) => {
    const m = 맥(w, { now, 모델, deps: { ...(claude ? { claude } : {}), run: async (cmd, args) => { if (args.includes('다음')) { 다음인자 = args.slice(-3); return { ...성공, out: JSON.stringify({ 장: [{ id: 'card-a' }, { id: 'card-b' }] }) }; } return { ...성공, code: 시험코드 }; } } });
    const r = await 실행('origin-build', {}, m.deps);
    return [r.결과.code, m.부른[0] && /판\/(card-.)\.md/.exec(m.부른[0].입력)[1]];
  };
  const 쓰 = (a) => { write(path.join(a.cwd, 'src/n.js'), 'n();\n'); };
  assert.deepEqual(await 해(지금ms, { claude: async () => { throw Object.assign(new Error('x'), { code: 'NO_CLAUDE_KEY' }); } }), ['NO_CLAUDE_KEY', undefined]);
  assert.ok(!fs.existsSync(장부파일), '키가 없는 것은 장의 탓이 아니다');
  assert.deepEqual(await 해(지금ms, { 모델: 쓰, 시험코드: 1 }), ['TEST_FAILED', 'card-a']);
  assert.deepEqual(다음인자, ['--수', '5', '--json']);
  assert.deepEqual(await 해(지금ms + 8 * 3600e3, { 모델: (a) => fs.rmSync(path.join(a.cwd, 'docs/참고.md')) }), ['DELETION', 'card-a']);
  assert.deepEqual([장부()['card-a'].count, 장부()['card-a'].lastCode], [2, 'DELETION']);
  assert.deepEqual(await 해(지금ms + 16 * 3600e3), ['NO_CHANGES', 'card-b'], '두 번 실패한 장은 건너뛴다');
  assert.deepEqual(await 해(지금ms + 17 * 3600e3), ['NO_CHANGES', 'card-b']);
  assert.deepEqual(await 해(지금ms + 18 * 3600e3), ['NO_ELIGIBLE_CARD', undefined]);
  assert.deepEqual(await 해(지금ms + 8 * 86400e3, { 모델: 쓰 }), ['PATCH_EXPORTED', 'card-a'], '7일 뒤 다시 해 본다');
  assert.equal(장부()['card-a'], undefined);
  assert.deepEqual(await 해(지금ms + 8 * 86400e3 + 1000), ['NO_CHANGES', 'card-b'], '대기 중인 장 다음 장으로');
});

const 준비글 = () => 읽(path.join(AUTO, '서버준비.sh'));
/** 서버준비.sh에서 함수 하나의 글만 뽑는다. */
const 셸함수 = (n) => new RegExp(`^${n}\\(\\) \\{\\n[\\s\\S]*?^\\}`, 'm').exec(준비글())[0];
const 셸 = (d, 글) => { const f = write(path.join(d, `t-${crypto.randomBytes(3).toString('hex')}.sh`), `set -euo pipefail\nsay() { printf '%s\\n' "$*"; }\ndie() { printf 'ERROR %s\\n' "$*" >&2; exit 1; }\n${글}\n`); return spawnSync(gitBash(), [f.replaceAll('\\', '/')], { encoding: 'utf8' }); };
const 길 = (f) => f.replaceAll('\\', '/');

function mismatchedSovereignFiles() {
  const pack = JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE',
    rules: [{ engine: 'SYNK-Guard-1' }, { engine: 'SYNK-Taste-1' }] });
  // 해시가 맞아도 모델이 전부 또는 일부 누락되면 거부해야 한다.
  return [[], ['SYNK-Guard-1']].map(roles => ({
    pack, manifest: JSON.stringify({ schema: 'synk-sovereign-manifest/v1',
      models: roles.map(role => ({ role, artifact_sha256: sha(pack) })) }),
  }));
}

test('고유엔진 동기화는 원본 바이트의 해시와 두 파일의 비밀, 크기, 링크를 검사하고 미발행은 건너뛴다', async t => {
  const { sovereignSyncPayload } = await imp('설치.mjs');
  assert.equal(fs.readFileSync(path.join(AUTO, '설치.mjs')).includes(0x0d), false);
  const home = tmp(t, 'sovereign');
  const load = (env = {}) => sovereignSyncPayload({ home, env });
  assert.equal(load(), null);
  const manifest = path.join(home, 'SYNK_보안', '고유엔진_매니페스트.json');
  const pack = path.join(home, 'SYNK_보안', '고유엔진_정책팩.json');
  const sync = (file = pack) => spawnSync(process.execPath, [path.join(AUTO, '설치.mjs'), '--고유엔진동기화'], { encoding: 'utf8',
    env: { ...process.env, SYNK_SOVEREIGN_MANIFEST_PATH: manifest, SYNK_SOVEREIGN_PACK_PATH: file } });
  const skipped = sync();
  assert.deepEqual([skipped.status, skipped.stdout, skipped.stderr], [0, '', '']);
  const p = { schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', rules: [{ engine: 'SYNK-Guard-1' }, { engine: 'SYNK-Taste-1' }] };
  const bytes = JSON.stringify(p, null, 2) + '\n';
  const m = { schema: 'synk-sovereign-manifest/v1', models: p.rules.map(r => ({ role: r.engine, artifact_sha256: sha(bytes) })) };
  write(pack, bytes);
  assert.equal(load(), null);
  write(manifest, JSON.stringify(m));
  const { payload, models, rules } = load();
  assert.deepEqual([Buffer.isBuffer(payload), models, rules], [true, 2, 2]);
  assert.deepEqual(JSON.parse(payload), { schema: 'synk-sovereign-sync/v1', packB64: Buffer.from(bytes).toString('base64'),
    manifestB64: fs.readFileSync(manifest).toString('base64') });
  const link = path.join(home, 'linked');
  fs.symlinkSync(path.dirname(pack), link, 'junction');
  assert.throws(() => load({ SYNK_SOVEREIGN_PACK_PATH: path.join(link, path.basename(pack)) }), { code: 'SYMLINK_REJECTED' });
  const linked = sync(path.join(link, path.basename(pack)));
  assert.deepEqual([linked.status, linked.stdout, linked.stderr.trim()], [1, '', 'SYMLINK_REJECTED']);
  write(manifest, JSON.stringify({ ...m, models: [m.models[0], { ...m.models[1], artifact_sha256: '0'.repeat(64) }] }));
  assert.throws(() => load(), /HASH_MISMATCH/);
  for (const extra of [m.models[0], { role: '' }, { role: 'SYNK-Fluency-1' }]) {
    write(manifest, JSON.stringify({ ...m, models: [...m.models, { ...extra, artifact_sha256: sha(bytes) }] }));
    assert.throws(load, /INVALID_SOVEREIGN_SCHEMA/);
  }
  write(manifest, JSON.stringify({ ...m, extra: 가짜키('test') }));
  assert.throws(() => load(), /SOVEREIGN_SECRET/);
  write(manifest, JSON.stringify(m));
  write(pack, JSON.stringify({ ...p, extra: 가짜키('test') }));
  assert.throws(() => load(), /SOVEREIGN_SECRET/);
  const secret = sync();
  assert.deepEqual([secret.status, secret.stdout, secret.stderr.trim()], [1, '', 'SOVEREIGN_SECRET']);
  write(pack, JSON.stringify({ ...p, rules: [] }));
  assert.throws(() => load(), /INVALID_SOVEREIGN_SCHEMA/);
  write(pack, JSON.stringify({ ...p, mode: 'REHEARSAL' }));
  assert.throws(() => load(), /INVALID_SOVEREIGN_SCHEMA/);
  for (const bad of mismatchedSovereignFiles()) {
    write(pack, bad.pack);
    write(manifest, bad.manifest);
    assert.throws(load, /INVALID_SOVEREIGN_SCHEMA/);
  }
  write(pack, Buffer.alloc(2 * 1024 * 1024 + 1));
  assert.throws(() => load(), /TOO_LARGE/);
});

async function sovereignInstaller(t) {
  const { scriptWithVars, sovereignSyncPayload } = await imp('설치.mjs');
  const d = tmp(t, 'sovereign-install');
  const root = path.join(d, 'server');
  const dir = path.join(root, 'sovereign');
  const pack = '고유엔진_정책팩.json', manifest = '고유엔진_매니페스트.json';
  const src = path.join(d, 'SYNK_보안');
  // 시험 폴더에는 root 권한 없이 디렉터리만 만든다. 실제 셸 함수와 Node 검증, 쓰기, 교체를 실행한다.
  const run = payload => 셸(d, scriptWithVars(`
ROOT='${길(root)}'
OPT='${길(d)}'
SOVEREIGN_USER=synk-auto-sovereign
install() { mkdir -p "\${!#}"; }
${셸함수('ensure_sovereign_dir')}
${셸함수('install_sovereign')}
install_sovereign`, { SYNK_SOVEREIGN_B64: payload }).toString());
  return { dir, src, pack, manifest, run, load: () => sovereignSyncPayload({ home: d, env: {} }) };
}

test('install_sovereign은 네 엔진이 모두 강등되면 빈 ACTIVE 팩을 설치해 기존 규칙을 즉시 비활성화한다',
  { skip: !gitBash() && 'bash 없음' }, async t => {
    const { dir, src, pack, manifest, run, load } = await sovereignInstaller(t);
    const { rehearseMultiEngine, publishSovereignArtifacts, evaluateSovereignPack } = await import('../tools/결정론리허설.mjs');
    const paths = { packPath: path.join(src, pack), manifestPath: path.join(src, manifest) };
    const samples = [
      { task: 'taste.goreusim.image', choices: ['photo', 'illustration'] },
      { task: 'fluency.locale_prefilter.verdict', features: { lang: 'mn' }, choices: ['all_pass', 'needs_review'] },
      { task: 'guard.comprehension.preflight', features: { enforce: true }, choices: ['pass', 'filtered'] },
      { task: 'motif.tip_triage.verdict', features: { category: 'design' }, choices: ['draft', 'record', 'reject'] },
    ];
    const install = demote => {
      const rows = samples.flatMap(sample => Array.from({ length: 100 }, (_, i) =>
        ({ ...sample, epoch: i + 1, label: sample.choices[demote && i === 99 ? 1 : 0] })));
      const result = rehearseMultiEngine(rows);
      assert.deepEqual(result.canary.map(r => r.outcome), Array(4).fill(demote ? 'DISAGREEMENT' : 'GRADUATED'));
      const published = publishSovereignArtifacts(result, paths);
      assert.equal(published.published, true);
      const payload = load();
      assert.deepEqual([payload.models, payload.rules], demote ? [0, 0] : [4, 4]);
      const child = run(payload.payload);
      assert.equal(child.status, 0, child.stderr);
      const serverPack = JSON.parse(읽(path.join(dir, pack)));
      assert.deepEqual(serverPack, published.pack);
      assert.deepEqual(JSON.parse(읽(path.join(dir, manifest))), published.manifest);
      return serverPack;
    };
    const requests = samples.map(({ task, features, choices }) => ({ state: { task, ...features },
      questions: { q: { type: 'choice', criteria: Object.fromEntries(choices.map(c => [c, c])) } } }));
    const active = install(false);
    for (const req of requests) assert.ok(evaluateSovereignPack(active, req));
    const disabled = install(true);
    assert.deepEqual([disabled.mode, disabled.rules, JSON.parse(읽(path.join(dir, manifest))).models], ['ACTIVE', [], []]);
    for (const req of requests) assert.equal(evaluateSovereignPack(disabled, req), null);
  });

test('install_sovereign은 Bash로 검증한 팩을 먼저 교체하고 잘못된 해시와 링크는 두 파일 모두 보존한다',
  { skip: !gitBash() && 'bash 없음' }, async t => {
    const { dir, src, pack, manifest, run, load } = await sovereignInstaller(t);
    const make = n => {
      const engine = 'SYNK-Guard-1';
      const bytes = JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', rules: [{ engine, label: n }] });
      write(path.join(src, pack), bytes);
      write(path.join(src, manifest), JSON.stringify({ schema: 'synk-sovereign-manifest/v1', models: [{ role: engine, artifact_sha256: sha(bytes) }] }));
      return load().payload;
    };
    const first = make(1);
    const ok = run(first);
    assert.equal(ok.status, 0, ok.stderr);
    const installed = () => [pack, manifest].map(name => 읽(path.join(dir, name)));
    const before = installed();
    assert.deepEqual(before, [pack, manifest].map(name => 읽(path.join(src, name))));
    const second = make(2);
    for (const bad of mismatchedSovereignFiles()) {
      const payload = { schema: 'synk-sovereign-sync/v1', packB64: Buffer.from(bad.pack).toString('base64'),
        manifestB64: Buffer.from(bad.manifest).toString('base64') };
      const rejected = run(JSON.stringify(payload));
      assert.notEqual(rejected.status, 0);
      assert.match(rejected.stderr, /SOVEREIGN_INSTALL_FAILED/);
      assert.deepEqual(installed(), before);
    }
    for (const bad of [{ ...JSON.parse(second), manifestB64: JSON.parse(first).manifestB64 },
      { ...JSON.parse(second), schema: 'wrong' }, { ...JSON.parse(second), packB64: '%%%' }]) {
      assert.notEqual(run(JSON.stringify(bad)).status, 0);
      assert.deepEqual(installed(), before);
    }
    const dst = path.join(dir, manifest);
    fs.renameSync(dst, dst + '.old');
    fs.symlinkSync(src, dst, 'junction');
    assert.notEqual(run(second).status, 0);
    assert.equal(읽(path.join(dir, pack)), before[0]);
    fs.unlinkSync(dst);
    fs.renameSync(dst + '.old', dst);
    const updated = run(second);
    assert.equal(updated.status, 0, updated.stderr);
    assert.deepEqual(installed(), [pack, manifest].map(name => 읽(path.join(src, name))));
    assert.deepEqual(fs.readdirSync(dir).sort(), [pack, manifest].sort());
    assert.match(셸함수('install_sovereign'), /publish\(packFile, packBytes\);\s+publish\(manifestFile, manifestBytes\);/);
  });

test('서버준비는 저장소 없이도 acorn을 고정 버전으로 복구하고 실제 파싱 실패를 막는다', { skip: !gitBash() && 'bash 없음' }, t => {
  const version = JSON.parse(읽(path.join(REPO, 'package.json'))).devDependencies.acorn;
  assert.equal(version, JSON.parse(읽(path.join(REPO, 'package-lock.json'))).packages['node_modules/acorn'].version);
  assert.match(셸함수('ensure_tools'), /ensure_acorn "\$\{npm\[@\]\}"/);
  const d = tmp(t, 'acorn');
  const entry = path.join(d, 'cli/node_modules/acorn/index.js');
  const check = broken => 셸(d, `
    OPT='${길(d)}'
    ${셸함수('acorn_ready')}
    ${셸함수('ensure_acorn')}
    fake_npm() {
      echo "$*" >> "$OPT/requests"
      if [ -f "$OPT/cli/node_modules/acorn/package.json" ]; then return 0; fi
      mkdir -p "$OPT/cli/node_modules/acorn"
      echo '{"version":"${version}"}' > "$OPT/cli/node_modules/acorn/package.json"
      echo 'module.exports = {version:"${version}", parse() { ${broken ? 'throw Error()' : ''} }}' > "$OPT/cli/node_modules/acorn/index.js"
    }
    ensure_acorn fake_npm
  `);
  for (const expected of [1, 1, 2]) {
    if (expected === 2) write(entry, 'module.exports = { version: "0.0.0", parse() {} }');
    const r = check(false);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(읽(path.join(d, 'requests')).trim().split(/\r?\n/),
      Array(expected).fill(`install --ignore-scripts --save-exact acorn@${version}`));
  }
  fs.unlinkSync(entry);
  const repaired = check(false);
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.ok(fs.existsSync(entry));
  write(entry, 'throw Error()');
  const r = check(true);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /모듈 분석 실패/);
  assert.equal(읽(entry), 'throw Error()');
  assert.deepEqual(fs.readdirSync(path.join(d, 'cli')), ['node_modules']);
});

test('네이티브 업로드는 ELF 옆의 두 색인 이름을 지원하고 검증한 바이트만 따로 올린다', async t => {
  const { verifyNativeUpload, installSteps } = await imp('설치.mjs');
  const d = tmp(t, 'native-upload');
  const elf = Buffer.from('\x7fELFexample'), refs = Buffer.from('example-index');
  const file = write(path.join(d, 'example.bin'), elf);
  const pin = { sha256: sha(elf), size: elf.length };
  const pins = { schema: 'synk-cortex-native-pins/v1', protocolVersion: 1, binaries: { 'linux-x64': pin } };
  const bundle = JSON.stringify({ files: [{ path: 'tools/cortex-native/pins.json', b64: Buffer.from(JSON.stringify(pins)).toString('base64') }] });
  const send = native => {
    const calls = [];
    installSteps({ upload: (bytes, remote) => calls.push([remote, bytes]), prep: args => calls.push(args) }, { bundle, native });
    return calls;
  };
  const plain = verifyNativeUpload(file, pins);
  assert.deepEqual(plain, { bytes: elf, pin });
  const legacy = send(plain);
  assert.deepEqual(legacy[1], ['install-native', legacy[0][0], pin.sha256, String(pin.size)]);
  const read = fs.readFileSync;
  const digestPath = path.join(REPO, 'tools/cortex-native/solio-index-linux.sha256');
  t.mock.method(fs, 'readFileSync', (p, ...args) => p === digestPath ? sha(refs) + '\n' : read(p, ...args));
  for (const sidecar of [file + '.refs', path.join(d, 'example.refs')]) {
    write(sidecar, 'wrong');
    assert.throws(() => verifyNativeUpload(file, pins), /CORTEX_INDEX_HASH_MISMATCH/);
    write(sidecar, refs);
    const native = verifyNativeUpload(file, pins);
    fs.unlinkSync(sidecar);
    assert.deepEqual(native.refs, { bytes: refs, sha256: sha(refs), size: refs.length });
    const calls = send(native);
    const remote = calls[0][0], remoteRefs = remote.replace(/\.bin$/, '.refs');
    assert.match(remote, /^\/tmp\/synk-auto-native-[0-9a-f]{24}\.bin$/);
    assert.deepEqual(calls.slice(0, 3), [[remote, elf], [remoteRefs, refs],
      ['install-native', remote, pin.sha256, String(pin.size), remoteRefs, sha(refs), String(refs.length)]]);
    assert.equal(calls[4][0], 'deploy');
  }
});

test('서버준비.sh는 색인의 원본과 복사본을 검증하고 오래된 실행 파일과 색인을 함께 지운다', { skip: !gitBash() && 'bash 없음' }, t => {
  const d = tmp(t, 'native-pair');
  const install = 준비글().match(/^install_native\(\) \([\s\S]*?^\)/m)[0];
  assert.ok(install.includes('install -o root -g root -m 0644 -- "$refs_src" "$stage/$name.refs"'));
  assert.ok(install.includes('mv -fT -- "$stage/$name.refs" "$ROOT/bin/$name.refs"'));
  const old = path.join(d, 'bin/synk-cortex-aaaaaaaaaaaa');
  for (const name of ['a', 'b', 'c', 'd']) {
    const f = write(path.join(d, 'bin/synk-cortex-' + name.repeat(12)), 'binary');
    write(f + '.refs', 'index');
    fs.utimesSync(f, name.charCodeAt(0) * 1000, name.charCodeAt(0) * 1000);
  }
  const base = `ROOT='${길(d)}'
OPT="$ROOT/opt"
${셸함수('prune_native')}`;
  const prune = 셸(d, base + '\nprune_native synk-cortex-dddddddddddd');
  assert.equal(prune.status, 0, prune.stderr);
  assert.ok(!fs.existsSync(old) && !fs.existsSync(old + '.refs'));
  assert.equal(fs.readdirSync(path.join(d, 'bin')).length, 6);
  if (process.platform !== 'linux') return;
  // 실제 ELF를 사용한다. 시험 계정에는 root 소유권 지정만 생략한다.
  const prefix = '/tmp/synk-auto-native-' + crypto.randomBytes(12).toString('hex');
  const hash = sha(fs.readFileSync('/bin/true'));
  const target = path.join(d, 'bin/synk-cortex-' + hash.slice(0, 12));
  const run = (content, corrupt = false) => 셸(d, `${base}
${셸함수('ensure_native_bin')}
${install}
install() {
  local args=()
  while [ "$#" -gt 0 ]; do
    case "$1" in -o|-g) shift 2 ;; *) args+=("$1"); shift ;; esac
  done
  command install "\${args[@]}"
  ${corrupt ? 'if [[ "\${args[-1]}" = *.refs ]]; then printf wrong > "\${args[-1]}"; fi' : ''}
}
cp /bin/true ${prefix}.bin
printf %s '${content}' > ${prefix}.refs
install_native ${prefix}.bin ${hash} "$(stat -c %s /bin/true)" ${prefix}.refs ${sha('index')} 5`);
  for (const result of [run('wrong'), run('index', true)]) {
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /색인 파일 sha256/);
    assert.ok(!fs.existsSync(target) && !fs.existsSync(target + '.refs'));
  }
  const result = run('index');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(sha(fs.readFileSync(target)), hash);
  assert.equal(읽(target + '.refs'), 'index');
  assert.equal(fs.statSync(target + '.refs').mode & 0o777, 0o644);
  assert.ok(!fs.existsSync(prefix + '.bin') && !fs.existsSync(prefix + '.refs'));
  assert.ok(!fs.readdirSync(path.join(d, 'bin')).some(name => name.startsWith('.native.')));
});

test('서버준비.sh는 핀과 실행 검사가 모두 맞아야 앱을 바꾼다', { skip: !gitBash() && 'bash 없음' }, t => {
  const d = tmp(t, 'native');
  const install = 준비글().match(/^install_native\(\) \([\s\S]*?^\)/m)[0];
  assert.match(install, /sha256sum < "\$stage\/\$name"[\s\S]*?"\$stage\/\$name" --version >\/dev\/null \|\| die[\s\S]*?mv -fT/);
  assert.match(셸함수('install_app'), /verify_app_native "\$dest" \|\| die [^\n]+\n  ln -sfn/);
  const pins = path.join(d, 'app/tools/cortex-native/pins.json');
  const script = '#!/bin/bash\n[ "$1" = --version ] && exit 0\nexit 1\n';
  const pin = { size: Buffer.byteLength(script), sha256: sha(script) };
  const file = path.join(d, 'bin/synk-cortex-' + pin.sha256.slice(0, 12));
  const seal = p => write(pins, JSON.stringify({ schema: 'synk-cortex-native-pins/v1', protocolVersion: 1, binaries: { 'linux-x64': p } }));
  const verify = ok => {
    const result = 셸(d, `ROOT='${길(d)}'
${셸함수('verify_app_native').replace('"$OPT/bin/node"', 'node')}
verify_app_native "$ROOT/app"`);
    assert.equal(result.status, ok ? 0 : 1, result.stderr);
  };
  verify(true);
  seal(null);
  verify(true);
  seal(pin);
  verify(false);
  write(file, script);
  fs.chmodSync(file, 0o755);
  verify(true);
  seal({ ...pin, size: pin.size + 1 });
  verify(false);
  seal(pin);
  const broken = script.replace('exit 0', 'exit 1');
  write(file, broken);
  verify(false);
  const failed = write(path.join(d, 'bin/synk-cortex-' + sha(broken).slice(0, 12)), broken);
  fs.chmodSync(failed, 0o755);
  seal({ ...pin, sha256: sha(broken) });
  verify(false);
});

test('서버준비.sh rsi-snapshots: ACL 없이 순수 POSIX 공유 칸(2750 $AGENT $SHARED) 하나만 열고, rsi-health 단위만 그 칸에 쓴다', () => {
  const 글 = 셸함수('ensure_dirs');
  assert.ok(글, 'ensure_dirs 함수가 있다');
  const 줄들 = 글.split('\n');
  const 공유줄 = 'd $ROOT/data/rsi-snapshots 2750 $AGENT $SHARED -';
  const i원본 = 줄들.indexOf('d $ROOT/data/rsi 0750 $AGENT $AGENT -'), i공유 = 줄들.indexOf(공유줄);
  assert.ok(i원본 >= 0, '원본 data/rsi는 0750 $AGENT 그대로다');
  assert.ok(i공유 >= 0, '공유 칸 줄이 있다');
  assert.equal(i공유, i원본 + 1, '공유 칸은 data/rsi 바로 아래에 만든다');
  assert.equal(줄들.filter((x) => x.includes('rsi-snapshots')).length, 1, '공유 칸 지시는 한 줄뿐이다');
  // tmpfiles의 a/a+/A/A+ (POSIX ACL) 지시문이 서버 준비 전체에 하나도 없다
  assert.deepEqual(준비글().split('\n').filter((x) => /^\s*[aA]\+?\s/.test(x)), [], 'POSIX ACL 지시문을 쓰지 않는다');
  // 다른 칸은 공유 그룹에 열리지 않는다
  for (const 칸 of ['data/rsi ', 'exports/mail-sweep ']) {
    const 줄 = 줄들.find((x) => x.startsWith(`d $ROOT/${칸}`));
    assert.ok(줄, 칸);
    assert.equal(/\$SHARED/.test(줄), false, `${칸.trim()}은 공유 그룹에 열지 않는다`);
  }
  const 단위 = (n) => 읽(path.join(AUTO, 'systemd', `${n}.service`));
  const 쓰기줄 = (n) => 단위(n).split('\n').filter((x) => x.startsWith('ReadWritePaths=')).flatMap((x) => x.slice('ReadWritePaths='.length).split(' '));
  // A1 · GA4: 목록.json의 모든 단위를 전수로 본다. rsi-health만 공유 칸에 쓰고, 같은 synk-auto-agent 계정 단위(tip-judge · origin-* · path-refresh …)를 포함한 나머지는 모두 쓰지 않는다
  const 단위들 = JSON.parse(읽(path.join(AUTO, '목록.json'))).units;
  assert.ok(단위들.some((u) => u.id === 'rsi-health'), 'rsi-health 단위가 목록에 있다');
  for (const id of ['tip-judge', 'origin-plan', 'origin-chief', 'origin-build', 'path-refresh', 'origin-autonomy']) assert.ok(단위들.some((u) => u.id === id), `${id}도 전수 검사에 든다`);
  for (const u of 단위들) {
    const 있음 = 쓰기줄(u.unit).includes('/srv/synk-auto/data/rsi-snapshots');
    if (u.id === 'rsi-health') assert.equal(있음, true, 'rsi-health가 공유 칸에 쓴다');
    else assert.equal(있음, false, `${u.id}은 공유 칸에 쓰지 않는다`);
  }
});

test('회귀 GC1 · CC1 · CB5 · GC2: 서버 준비는 폴더를 먼저 만들고 bubblewrap을 깔며, 받기 사용자는 exports 그룹에만 든다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const s = 준비글(), d = tmp(t, 'prep');
  assert.match(s, /ensure_users; ensure_dirs; ensure_swap; ensure_packages; ensure_node; ensure_tools; ensure_dirs;/);
  assert.match(셸함수('ensure_node'), /install -d -o root -g root -m 0755 "\$OPT\/bin"\n\s+local b; for b in node npm npx; do ln -sfn/);
  assert.match(셸함수('ensure_packages'), /for c in git ffmpeg curl xz bwrap;[\s\S]*bubblewrap/);
  // CB5: 빈 자리표를 실제로 만들고, 있던 것은 덮지 않는다
  const 줄 = /^  \[ -s "\$SECRETS\/mail-accounts\.json" \] \|\| .*$/m.exec(셸함수('ensure_dirs'))[0];
  const sec = path.join(d, 'secrets'), 자리 = path.join(sec, 'mail-accounts.json');
  fs.mkdirSync(sec);
  assert.equal(셸(d, `SECRETS='${길(sec)}'\n${줄}`).status, 0);
  assert.deepEqual(JSON.parse(읽(자리)), { schema: 'synk-auto-mail-accounts/v1', accounts: [] });
  fs.writeFileSync(자리, '{"있던":1}');
  셸(d, `SECRETS='${길(sec)}'\n${줄}`);
  assert.equal(읽(자리), '{"있던":1}');
  // 받기 사용자
  const u = 셸함수('ensure_pull_user');
  assert.match(u, /useradd --system --user-group --home-dir \/var\/lib\/synk-auto-pull --create-home --shell \/bin\/sh synk-auto-pull/);
  assert.match(u, /-G "\$EXPORT_GROUP" "\$PULL_USER"/);
  assert.doesNotMatch(u, /SHARED|sudo"|docker/);
  // GC2 · GE1: 강제 명령은 root 소유의 고정 프로그램이고, 열쇠 파일과 그 위 폴더는 받기 사용자가 고칠 수 없다
  assert.match(u, /install -d -o root -g root -m 0755 "\$PULL_HOME"/);
  const 홈 = path.join(d, 'pull');
  write(path.join(홈, '.ssh', 'authorized_keys2'), 'x');
  const 심 = 셸(d, `PULL_HOME='${길(홈)}'\nPULL_USER=p\nSYNK_PULL_PUBKEY_B64='${Buffer.from(`ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull`).toString('base64')}'\nensure_pull_user() { :; }\ninstall() { echo "install $*"; }\nchown() { echo "chown $1"; }\nchmod() { echo "chmod $1"; }\n${셸함수('pull_key_text')}\n${셸함수('install_pull_key')}\ninstall_pull_key`);
  assert.equal(심.status, 0, 심.stderr);
  assert.equal(읽(path.join(홈, '.ssh', 'authorized_keys')), `restrict,command="/usr/bin/python3 -I /opt/synk-auto/app/tools/자동화서버/bin/내보내기읽기.py" ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull\n`);
  assert.deepEqual(fs.readdirSync(path.join(홈, '.ssh')), ['authorized_keys']);
  assert.match(심.stdout, /install -d -o root -g root -m 0755 \S+\/\.ssh\nchown root:root\nchmod 0644/);
  assert.match(셸함수('status_all'), /"\$PULL_USER"[\s\S]*authorized_keys/);
  assert.match(s, /^  install-pull-key\) install_lock; install_pull_key ;;$/m);
  const 꼴 = (k) => 셸(d, `${셸함수('pull_key_text')}\npull_key_text '${Buffer.from(k).toString('base64')}'`);
  const 좋은 = `ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull`;
  const r = 꼴(좋은);
  assert.deepEqual([r.status, r.stdout], [0, 좋은], r.stderr);
  for (const k of [`command="sh" ${좋은}`, `${좋은}\n${좋은}`, 'ssh-rsa AAAA x', `ssh-ed25519 ${'A'.repeat(68)} a b`, `ssh-ed25519 ${'A'.repeat(68)} "x`]) assert.notEqual(꼴(k).status, 0, k);
});

test('회귀 GC4 · CC3: push하지 않은 커밋이면 타이머를 멈추기 전에 REPO_BEHIND_LOCAL로 끝난다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const w = await 세상(t);
  git(w.origin, 'config', 'uploadpack.allowFilter', 'true');
  const 옛 = w.head;
  for (let i = 0; i < 3; i += 1) w.커밋('src/a.js', `const a = ${i + 5};\n`, `c${i}`);
  const 새 = git(w.origin, 'rev-parse', 'master');
  const 홀로 = git(w.seed, 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'local');
  const 해 = (commit, ignore = '', url = pathToFileURL(w.origin).href) => 셸(w.d, `ROOT='${길(w.p.root)}'\nREPO_URL='${url}'\n${셸함수('verify_remote_commit')}\nverify_remote_commit '${commit}' '${ignore}'\necho PASSED`);
  for (const c of [새, 옛]) { const r = 해(c); assert.match(r.stdout, /PASSED/, r.stderr); }
  const 막 = 해(홀로);
  assert.equal(막.status, 1);
  assert.match(막.stderr, /REPO_BEHIND_LOCAL/);
  assert.match(해(홀로, 'ignore-remote').stdout, /PASSED/);
  assert.match(해(새, '', pathToFileURL(path.join(w.d, 'none.git')).href).stderr, /REMOTE_UNREADABLE/);
  // 확인이 실패하면 멈춤(pause)까지 가지 않는다
  const r = 셸(w.d, `${셸함수('deploy_all')}\nverify_remote_commit() { die REPO_BEHIND_LOCAL; }\npause_install() { echo PAUSED; }\ndeploy_all /tmp/synk-auto-bundle-0123456789ab.json ${'a'.repeat(64)} ${'b'.repeat(40)}`);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /REPO_BEHIND_LOCAL/);
  assert.doesNotMatch(r.stdout, /PAUSED/);
});

test('회귀 GC5: --지금실행은 조건에 걸려 생략된 것을 성공으로 알리지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'run-now');
  write(path.join(d, 'units', 'synk-auto-health.service'), '');
  const 상태 = path.join(d, 'state', 'runs', 'health.json');
  const 해 = ({ 뒤 = 'new', cond = 'yes', res = 'success', st = '0', pid = '77', 저널 = '', 갱신 = false, rc = 0 }) => (write(상태, '{\n "lastRunAt": "옛때",\n "x": 1\n}\n'), 셸(d, `ROOT='${길(d)}'\nUNITS='${길(d)}/units'\nETC='${길(d)}/etc'\nSTARTED='${길(d)}/started'\nrm -f "$STARTED"
systemctl() { if [ "$1" = start ]; then : > "$STARTED"; ${갱신 ? `printf '{"lastRunAt": "새때"}' > "$ROOT/state/runs/health.json"; ` : ''}return ${rc}; fi; case "$4" in InvocationID) if [ -e "$STARTED" ]; then echo '${뒤}'; else echo old; fi ;; ConditionResult) echo ${cond} ;; Result) echo ${res} ;; ExecMainStatus) echo ${st} ;; ExecMainPID) echo ${pid} ;; esac; }
timeout() { shift; "$@"; }
journalctl() { printf '%s\\n' '${저널}'; }
${/^last_run_at\(\).*$/m.exec(준비글())[0]}
${셸함수('run_now')}
run_now health 60`));
  const 좋 = 해({});
  assert.equal(좋.status, 0, 좋.stderr + 좋.stdout);
  for (const [이름, o] of [['조건에 걸려 생략', { 뒤: 'old', cond: 'no' }], ['번호 그대로', { 뒤: 'old' }], ['번호 없음', { 뒤: '' }], ['실패', { res: 'exit-code', st: '1' }],
    ['저널이 조건 생략을 말함', { 저널: 'Condition check resulted in SYNK auto health being skipped.' }], ['새 systemd의 조건 생략 글', { 저널: 'SYNK auto health was skipped because of an unmet condition check (ConditionPathExists=!/etc/synk-auto/off).', 갱신: true }],
    ['시작 실패', { rc: 1, 갱신: true, 저널: 'Finished synk-auto-health.service' }], ['번호는 새로운데 실패', { res: 'exit-code', st: '1', 저널: 'Deactivated successfully' }]]) assert.equal(해(o).status, 1, 이름);
  // GE9 · CE4: 타이머가 꺼져 있어 단위가 곧바로 내려가 번호와 PID가 사라진 성공
  const 내려감 = { 뒤: '', cond: 'no', pid: '0' };
  for (const [이름, o] of [['저널 Finished', { 저널: 'Finished synk-auto-health.service - SYNK auto health.' }], ['저널 Deactivated', { 저널: 'synk-auto-health.service: Deactivated successfully.' }], ['상태 파일 갱신', { 갱신: true }]]) { const r = 해({ ...내려감, ...o }); assert.equal(r.status, 0, `${이름} ${r.stdout}${r.stderr}`); }
});

test('회귀 GC2: 받기는 전용 사용자와 열쇠로만 붙고, 설치가 열쇠를 만들어 서버로 넘긴다', async (t) => {
  const n = await imp('노드.mjs'), m = await imp('설치.mjs');
  const a = n.pullSshArgs('1.2.3.4');
  assert.deepEqual([a.at(-1), a[1], n.PULL_USER], ['synk-auto-pull@1.2.3.4', n.PULL_KEY, 'synk-auto-pull']);
  assert.ok(n.PULL_KEY.endsWith('synk_auto_pull') && n.PULL_KEY !== n.KEY && a.includes('StrictHostKeyChecking=yes'));
  const src = 읽(path.join(AUTO, '받기.cjs'));
  assert.doesNotMatch(src, /n\.sshArgs|n\.KEY\b/);
  assert.match(src, /n\.pullSshArgs\(c\.주소\)/);
  const key = path.join(tmp(t, 'key'), 'k');
  const 부름 = [], 좋은 = `ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull`;
  const run = (args) => { 부름.push(args); fs.writeFileSync(key, 'PRIVATE'); fs.writeFileSync(`${key}.pub`, `${좋은}\n`); return { status: 0, stdout: '' }; };
  assert.deepEqual([m.받기공개키({ key, run }), m.받기공개키({ key, run })], [좋은, 좋은]);
  assert.deepEqual(부름, [['-t', 'ed25519', '-N', '', '-C', 'synk-auto-pull', '-f', key]], '있으면 다시 만들지 않는다');
  fs.writeFileSync(`${key}.pub`, 'ssh-rsa X');
  assert.throws(() => m.받기공개키({ key, run }), /꼴/);
  const 한 = [];
  m.installSteps({ upload: () => {}, prep: (...x) => 한.push(x) }, { bundle: '{}', commit: 'b'.repeat(40), pullKey: 'ssh-ed25519 X' });
  assert.deepEqual(한[0][1], { SYNK_PULL_PUBKEY_B64: 'ssh-ed25519 X' });
  // CC5: 원문 → scriptWithVars의 base64 한 줄 → 서버의 pull_key_text까지 실제로 이어 본다
  한.length = 0;
  m.installSteps({ upload: () => {}, prep: (...x) => 한.push(x) }, { bundle: '{}', commit: 'b'.repeat(40), pullKey: 좋은 });
  const 글 = m.scriptWithVars(`set -euo pipefail\n${셸함수('pull_key_text')}\npull_key_text "\${SYNK_PULL_PUBKEY_B64:-}"\n`, 한[0][1]);
  assert.equal(글.toString().split('\n')[0], `SYNK_PULL_PUBKEY_B64='${Buffer.from(좋은).toString('base64')}'`);
  if (gitBash()) { const r = spawnSync(gitBash(), ['-s'], { input: 글, encoding: 'utf8' }); assert.deepEqual([r.status, r.stdout], [0, 좋은], r.stderr); }
});

test('회귀 GC3: --원격무시여도 미커밋 검사를 하고, 검증한 바이트 그대로 묶는다', async (t) => {
  const m = await imp('설치.mjs');
  const w = await 세상(t, { 'tools/자동화서버/a.mjs': '// 검증본\n', 'tools/lib/b.js': '// 공용\n', 'tools/자동화서버/서버준비.sh': '# 준비\n' });
  const 준비 = 'tools/자동화서버/서버준비.sh';
  const files = ['tools/lib/b.js', 'tools/자동화서버/a.mjs'];
  const r = m.검증된파일(files, { repo: w.seed });
  assert.deepEqual([r.걸림, [...r.버퍼.keys()].sort()], [[], [...files, 준비].sort()]);
  // 검사를 마친 뒤 디스크가 바뀌어도 묶음은 검증한 바이트다
  let n = 0;
  const readFile = (rel) => { const f = path.join(w.seed, ...rel.split('/')), b = fs.readFileSync(f); n += 1; if (!rel.startsWith('tools/lib/')) fs.writeFileSync(f, '// 그새 바뀜\n'); return b; };
  const 낸 = m.검증한묶음(files, w.head, { repo: w.seed, readFile });
  const j = JSON.parse(낸.bundle);
  assert.equal(낸.prep.toString(), '# 준비\n', '서버준비.sh도 검증한 바이트를 넘긴다(GE3)');
  assert.ok(!j.files.some((x) => x.path === 준비));
  assert.deepEqual([n, Buffer.from(j.files.find((x) => x.path.endsWith('a.mjs')).b64, 'base64').toString()], [3, '// 검증본\n']);
  assert.throws(() => m.검증한묶음(files, w.head, { repo: w.seed }), /UNCOMMITTED_CHANGES.*a\.mjs/);
  assert.throws(() => m.buildBundle(files, w.seed, null, { buffers: new Map() }), /검증하지 않은/);
  const src = 읽(path.join(AUTO, '설치.mjs'));
  assert.doesNotMatch(src, /if \(!has\('--원격무시'\)\)/);
  assert.match(src, /const \{ bundle, prep \} = 검증한묶음\(files, commit\);/);
  assert.match(src, /prep: \(args, vars\) => prepOn\(host, args, vars, undefined, prep\)/);
  // GE4: 실제 저장소에서 펼치지 않은(skip-worktree) 파일
  git(w.seed, 'checkout', '-q', '-f', 'HEAD'); git(w.seed, 'update-index', '--skip-worktree', 'tools/자동화서버/a.mjs'); fs.rmSync(path.join(w.seed, 'tools/자동화서버/a.mjs'));
  assert.throws(() => m.미커밋확인(['tools/lib/b.js'], { repo: w.seed }), /MISSING_COMMITTED_FILES.*a\.mjs/);
});

test('회귀 GC6: 옆 세션이 FETCH_HEAD를 다른 가지로 바꿔도 origin/master를 바탕으로 올린다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'origin-chief', 'docs/오리진/작업장부.md', '# 장부\n\n| 날짜 | 회차 |\n|---|---|\n| 12-05 | 총괄 |\n| 12-04 | 총괄 |\n');
  const pc = PC(w);
  git(w.seed, 'checkout', '-q', '-b', 'other'); write(path.join(w.seed, 'docs/오리진/작업장부.md'), '딴 글\n'); git(w.seed, 'add', '-A'); git(w.seed, 'commit', '-q', '-m', 'o'); git(w.seed, 'push', '-q', w.origin, 'other'); git(w.seed, 'checkout', '-q', 'master');
  git(pc.작업본, 'fetch', '-q', 'origin', 'other');
  const 앞 = git(pc.작업본, 'rev-parse', 'FETCH_HEAD');
  assert.deepEqual((await pc.받기()).요약.패치, [{ id, 할일: '올림' }]);
  assert.equal(git(pc.작업본, 'rev-parse', 'FETCH_HEAD'), 앞, '공용 FETCH_HEAD를 쓰지도 바꾸지도 않는다');
  assert.equal(git(pc.작업본, 'for-each-ref', 'refs/synk-auto-pull'), '');
});

test('회귀 GC7: 바꾸기 직전에 PC 디자인 파일이 새로워졌으면 덮지 않는다', async (t) => {
  const w = await 세상(t);
  const 서버 = write(path.join(w.p.exports, 'design', '2026-12-05', '모음.json'), '{"서버":1}');
  const 집 = path.join(w.d, 'home', 'Documents', 'SYNK-보관함', '디자인수집', '2026-12-05', '모음.json');
  const 때 = (분) => new Date(지금ms + 분 * 60e3);
  for (const [이름, 바꾸기, 남음] of [
    ['더 새로 저장', (f) => { fs.writeFileSync(f, '{"PC":2}'); fs.utimesSync(f, 때(2), 때(2)); }, '{"PC":2}'],
    ['내용만 바뀜', (f) => { fs.writeFileSync(f, '{"PC":3}'); fs.utimesSync(f, 때(0), 때(0)); }, '{"PC":3}'],
    ['시각만 새로움', (f) => fs.utimesSync(f, 때(5), 때(5)), '{"PC":0}'],
    ['그대로', () => {}, '{"서버":1}'],
  ]) {
    write(집, '{"PC":0}'); fs.utimesSync(집, 때(0), 때(0)); fs.utimesSync(서버, 때(1), 때(1));
    const r = await PC(w, { 직전: 바꾸기 }).받기();
    assert.deepEqual([r.코드, 읽(집), fs.readdirSync(path.dirname(집))], [0, 남음, ['모음.json']], 이름);
  }
});

test('회귀 CC2: 잠깐의 올리기 실패는 다음 회차에 다시 하고, 연속 세 번이거나 늘 막히는 까닭이면 따로 둔다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
  const pc = PC(w);
  const 실패 = (p, error) => p.받기({ 올리기: () => ({ ok: false, error }) });
  for (const i of [1, 2]) {
    const r = await 실패(pc, 'push가 거절됐다 — ! [rejected] master (non-fast-forward)');
    assert.match(r.요약.패치[0].할일, new RegExp(`^미룸\\(PUSH_RETRY ${i}/3`));
    assert.deepEqual([r.요약.미룸, pc.알림.length], [[id], 0]);
  }
  assert.match((await 실패(pc, 'ETIMEDOUT')).요약.패치[0].할일, /^막힘\(PUSH_FAILED ETIMEDOUT/);
  assert.equal(pc.알림.length, 1);
  const 표 = (p, x) => fs.existsSync(path.join(p.방, '재시도', `${x}.json`));
  assert.ok(!표(pc, id));
  // 중간에 성공하면 횟수를 지운다
  const w2 = await 세상(t);
  const id2 = await 냄(w2, 'tip-judge', 'docs/참고카드/카드/b.md', '글\n');
  const pc2 = PC(w2);
  await 실패(pc2, 'unable to access');
  assert.ok(표(pc2, id2));
  assert.equal((await pc2.받기()).요약.패치[0].할일, '올림');
  assert.ok(!표(pc2, id2));
  const w3 = await 세상(t);
  await 냄(w3, 'tip-judge', 'docs/참고카드/카드/c.md', '글\n');
  for (const 까닭 of ['관련 시험이 깨졌다(1/3)', '공개 검사에서 개인정보가 걸렸다', '비밀값이 있다']) {
    const pc3 = PC(w3);
    fs.rmSync(path.join(pc3.방, '충돌'), { recursive: true, force: true });
    assert.match((await 실패(pc3, 까닭)).요약.패치[0].할일, /^막힘\(PUSH_FAILED/, 까닭);
  }
});

test('회귀 CC4 · GC10 · GC11: 모르는 mode는 올리지 않고, 보기도 폴더 이름을 검사하며, 원격 읽기는 남은 예산을 지킨다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
  const pc = PC(w);
  const { 패치검사 } = await imp('lib/패치.mjs');
  for (const mode of [undefined, 'manual']) {
    fs.rmSync(path.join(pc.방, '충돌'), { recursive: true, force: true });
    const r = await pc.받기({ 패치검사: (...a) => ({ ...패치검사(...a), mode }) });
    assert.deepEqual([r.요약.패치, pc.올림.length], [[{ id, 할일: '막음(UNKNOWN_MODE)' }], 0]);
  }
  const [m3, b3] = 묶('tip-judge', 새파일('docs/참고카드/카드/z.md'), ['docs/참고카드/카드/z.md']);
  const 다른 = 'tip-judge-20261205010000-deadbeef';
  write(path.join(pc.방, '충돌', 다른, 'manifest.json'), JSON.stringify(m3)); write(path.join(pc.방, '충돌', 다른, 'patch.diff'), b3);
  assert.match(await 받기모듈().패치보기(다른, pc.옵션), /검사: 막힘 PATCH_ID/);
  assert.match(읽(path.join(AUTO, 'bin', '내보내기읽기.py')), /if n > file_limit or n > budget:\n\s+return \{'rel': rel, 'error': 'CHANGED'\}/);
});

test('회귀 CC5 · GA9: design-ref 단위가 브라우저 자리를 알고, README가 PC 예약을 끄는 차례를 모두 적는다', () => {
  const s = 읽(path.join(AUTO, 'systemd', 'synk-auto-design-ref.service'));
  assert.match(s, /^Environment=PLAYWRIGHT_BROWSERS_PATH=\/opt\/synk-auto\/playwright$/m);
  assert.match(s, /^Environment=NODE_PATH=\/opt\/synk-auto\/cli\/node_modules$/m);
  const r = 읽(path.join(AUTO, 'README.md'));
  for (const k of ['SYNK tip ledger sync', 'SYNK 팁 적용안', 'SYNK 서울 하루 자료 재확인', 'SYNK 자기 개선', 'tools/수집/목록.json', '디자인참고', 'origin-daily-plan', 'origin-daily-chief', 'origin-daily-build', 'path-official-data-refresh', 'synk-daily-mail-sweep', 'synk-auto-pull']) assert.ok(r.includes(k), k);
  const 걷 = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? 걷(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of 걷(AUTO)) assert.ok(!fs.readFileSync(f).includes(13), `CRLF: ${f}`);
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GC1 · CC1: 되돌리기는 .git 설정의 core.worktree를 따르지 않고, 보호 옵션을 붙여도 git이 그대로 돈다', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const wt = w.공.임시워크트리만들기(w.p, 'origin-build', { now: 지금ms });
  const 밖 = path.join(w.d, 'victim');
  write(path.join(밖, 'src', 'a.js'), '밖의 글\n'); write(path.join(밖, '남의것.txt'), 'x');
  const 설정파일 = path.join(wt.dir, '.git', 'config'), 원설정 = 읽(설정파일);
  fs.writeFileSync(설정파일, `${원설정}[core]\n\tworktree = ${길(밖)}\n`);
  write(path.join(wt.dir, 'src', 'a.js'), '바꿈\n'); write(path.join(wt.dir, '새.txt'), 'x');
  assert.equal(w.공.임시워크트리되돌리기(wt.dir), true);
  assert.deepEqual([읽(path.join(wt.dir, 'src', 'a.js')), fs.existsSync(path.join(wt.dir, '새.txt'))], ['const a = 1;\n', false]);
  assert.deepEqual([읽(path.join(밖, 'src', 'a.js')), fs.existsSync(path.join(밖, '남의것.txt'))], ['밖의 글\n', true], '사본 밖은 건드리지 않는다');
  // 외부 비교기 · 속성 파일이 설정되어 있어도 실행되지 않는다
  const 표 = 길(path.join(w.d, 'ran')), 속성 = write(path.join(w.d, 'attrs'), '* filter=evil diff=evil\n');
  fs.writeFileSync(설정파일, 원설정);
  for (const [k, v] of [['diff.external', `sh -c 'touch ${표}'`], ['core.sshCommand', `sh -c 'touch ${표}'`], ['core.attributesfile', 길(속성)], ['filter.evil.clean', `sh -c 'touch ${표}; cat'`]]) git(wt.dir, 'config', k, v);
  write(path.join(wt.dir, 'src', 'a.js'), 'const a = 3;\n');
  assert.equal(w.공.git(wt.dir, ['status', '--porcelain']).out, ' M src/a.js\n');
  assert.match(w.공.git(wt.dir, ['diff']).out, /\+const a = 3;/, '보호 옵션을 붙여도 비교가 된다');
  const r = 패치내보내기(wt.dir, { jobId: 'origin-build', targetKey: 'k', baseSha: wt.baseSha, commitMessage: 'x 시험', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms });
  assert.equal(r.ok, true);
  assert.ok(!fs.existsSync(표), '설정한 프로그램이 돌지 않는다');
});

test('r2 GC4: 처음 연결한 날 실패하거나 요약에 실패해도, 다음 날 첫날 범위의 편지를 읽는다', async (t) => {
  const { 메일훑기, 시작초 } = await imp('bin/메일훑기.mjs');
  assert.equal(시작초({ lastEpoch: null, backlogSince: 초 - 86400, ids: [] }, 초), 초 - 86400 - 600);
  assert.equal(시작초({ lastEpoch: null, backlogSince: 초 - 86400, ids: [] }, 초 + 3 * 86400), 초 - 86400 - 600);
  assert.equal(시작초({ lastEpoch: null, backlogSince: 초 - 86400, ids: [] }, 초 + 60 * 86400), 초 + 46 * 86400, '14일보다 옛날로는 가지 않는다');
  for (const 까닭 of ['실패', '요약']) {
    const w = await 서버폴더(t);
    계정들(w.p, ['a@x.com']);
    const 함 = { 'rt-a@x.com': [통('early', 초 - 4 * 3600, { subject: '첫날 편지' })] };
    const 첫 = 가짜메일(함, 까닭 === '실패' ? { 실패: ['rt-a@x.com'] } : {});
    const r1 = await 메일훑기({ p: w.p, fetch: 첫.fetch, now: 지금ms, 요약: async () => { throw Object.assign(new Error('x'), { code: 'NO_CLAUDE_KEY' }); } });
    assert.equal(r1.status, 'failed');
    let 준 = '';
    const r2 = await 메일훑기({ p: w.p, fetch: 가짜메일(함).fetch, now: 지금ms + 86400e3, 요약: async (x) => { 준 = x; return '{"요약":["x"],"중요":[]}'; } });
    assert.equal(r2.status, 'ok');
    assert.match(준, /첫날 편지/, 까닭);
    const c = JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'];
    assert.deepEqual([c.lastEpoch, c.backlogSince], [초 + 86400, undefined]);
  }
});

test('r2 CC2 · CC3: 네이버 · 카카오 · 다음 개인 메일은 손님이고, 빈 요약은 거절해 파일도 커서도 그대로다', async (t) => {
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['홍길동 <hong@naver.com>', 'a@kakao.com', 'b@daum.net', 'noreply@naver.com', 'do-not-reply@kakao.com', 'x@navercorp.com', 'y@kakaocorp.com'].map(보낸곳종류), ['손님', '손님', '손님', '플랫폼', '플랫폼', '플랫폼', '플랫폼']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 50)] });
  for (const 답 of ['', '  \n \n', undefined, null, 5, {}]) {
    assert.equal((await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => 답 })).code, 'EMPTY_SUMMARY', String(답));
    assert.equal(JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null);
    assert.ok(!fs.existsSync(path.join(w.p.exports, 'mail-sweep')));
  }
  assert.equal((await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["요약"],"중요":[]}' })).detail.messages, 1);
});

test('r2 GC5: 일부 계정이 실패하고 일부가 밀리면 SOME_ACCOUNTS_FAILED다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com', 'b@x.com', 'c@x.com']);
  const g = 가짜메일({ 'rt-b@x.com': [통('b1', 초 - 10)] }, { 실패: ['rt-a@x.com'] });
  let 시 = 0;
  const r = await 메일훑기({ p: w.p, fetch: async (u, o) => { 시 += 1000; return g.fetch(u, o); }, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시, 예산ms: 3500 });
  assert.deepEqual([r.status, r.code, r.detail.deferred], ['failed', 'SOME_ACCOUNTS_FAILED', 1], JSON.stringify(r));
});

test('r2 GC6: 같은 줄이 이미 있던 파일에 한 줄 더한 패치는, 횟수가 늘어야 반영된 것으로 본다', async (t) => {
  const w = await 세상(t, { 'src/x.js': '# 장부\n어제 항목\n처리 상태: 대기\n끝\n' });
  await 냄(w, 'origin-build', 'src/x.js', '# 장부\n처리 상태: 대기\n어제 항목\n처리 상태: 대기\n끝\n');
  const e = JSON.parse(읽(w.p.pending)).patches[0];
  assert.deepEqual(Object.values(e.files[0].addedCounts), [2]);
  // 다른 커밋이 둘레를 바꿔 거꾸로 걸 수 없다
  const 앞 = w.커밋('src/x.js', '# 장부 고침\n어제 항목 고침\n처리 상태: 대기\n끝 고침\n', '딴 일');
  assert.equal(w.공.반영됐나(e, 앞, w.seed), false, '한 번뿐이면 아직이다');
  const 반영 = w.커밋('src/x.js', '# 장부 고침\n처리 상태: 대기\n어제 항목 고침\n처리 상태: 대기\n끝 고침\n', '반영');
  assert.equal(w.공.반영됐나(e, 반영, w.seed), true);
  const 옛 = { ...e, files: e.files.map(({ addedCounts, ...f }) => f) };
  assert.equal(w.공.반영됐나(옛, 반영, w.seed), true, '횟수를 적기 전의 장부도 읽는다');
});

test('r2 GC8: 쓰다가 디스크가 가득 차도(ENOSPC) 임시 파일을 남기지 않고 옛 파일을 지킨다', async (t) => {
  const { 원자쓰기, 잠그기 } = await imp('lib/공통.mjs');
  const d = tmp(t, 'enospc'), f = write(path.join(d, 'a.json'), '옛');
  for (const 이름 of ['fsyncSync', 'writeFileSync']) {
    const 원 = fs[이름];
    fs[이름] = (x, ...a) => { if (typeof x === 'number') throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC', syscall: 'write' }); return 원(x, ...a); };
    try {
      assert.throws(() => 원자쓰기(f, '새'), (e) => e.code === 'ENOSPC');
      assert.throws(() => 잠그기(path.join(d, 'x.lock')), (e) => e.code === 'ENOSPC');
    } finally { fs[이름] = 원; }
    assert.deepEqual([fs.readdirSync(d), 읽(f)], [['a.json'], '옛'], 이름);
  }
  원자쓰기(f, '새');
  assert.equal(읽(f), '새');
});

test('r2 GD10: 잔액 부족이 errors[]로 와도 그 키를 소진으로 적고 다음 키로 넘어간다', async (t) => {
  const { 클로드실행, 결과읽기 } = await imp('lib/클로드실행.mjs');
  const 줄 = (j) => `${JSON.stringify({ type: 'result', ...j })}\n`;
  const v = 결과읽기(줄({ is_error: true, subtype: 'error_during_execution', errors: ['Credit balance is too low'] }));
  assert.deepEqual([v.읽음, v.크레딧부족, v.글], [true, true, 'Credit balance is too low']);
  assert.equal(결과읽기(줄({ is_error: true, result: '다른 글', errors: ['Credit balance is too low'] })).크레딧부족, true);
  assert.equal(결과읽기(줄({ result: 'Credit balance is too low', errors: [] })).크레딧부족, false, '성공한 답의 글은 보지 않는다');
  const d = tmp(t, 'errors'), tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const 답들 = [줄({ is_error: true, errors: ['Credit balance is too low'] }), 줄({ result: '끝' })];
  const r = await 클로드실행({ credFile: write(path.join(d, 'k.json'), JSON.stringify(번들())), stateDir: path.join(d, 's'), tmpRoot, cwd: d, 입력: 'x', cli: 'claude', run: async () => ({ ...성공, out: 답들.shift() }), fetch: async () => 응답(200, { usage: {} }), baseEnv: { ...process.env } });
  assert.deepEqual([r.글, 답들.length], ['끝', 0]);
});

test('r2 GD9: 시험이 파일을 써도 내보낼 사본은 그대로고, 그래도 원본을 바꾸면 TEST_MUTATED로 막는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  for (const [이름, 쓰기, 기대] of [['복제에 씀', (방) => write(path.join(방, 'src', 'n.js'), '시험이 쓴 값\n'), 'PATCH_EXPORTED'], ['원본에 씀', (방, 원본) => write(path.join(원본, 'src', 'n.js'), '시험이 쓴 값\n'), 'TEST_MUTATED']]) {
    const w = await 세상(t, { 'docs/오리진/판/card-a.md': '# 장\n' });
    let 원본 = null;
    const run = async (cmd, args, o) => { if (args.includes('다음')) return { ...성공, out: JSON.stringify({ 장: [{ id: 'card-a' }] }) }; if (args[0] === '--test') { assert.notEqual(o.cwd, 원본); 쓰기(o.cwd, 원본); } return 성공; };
    const m = 맥(w, { 모델: (a) => { 원본 = a.cwd; write(path.join(a.cwd, 'src', 'n.js'), '모델이 쓴 값\n'); }, deps: { run } });
    assert.equal((await 실행('origin-build', {}, m.deps)).결과.code, 기대, 이름);
    const 방 = path.join(w.p.exports, 'patches');
    if (기대 === 'PATCH_EXPORTED') assert.match(읽(path.join(방, fs.readdirSync(방)[0], 'patch.diff')), /\+모델이 쓴 값/); else assert.ok(!fs.existsSync(방));
    assert.deepEqual(fs.readdirSync(w.p.work), [], '시험용 복제도 지운다');
    // 강제로 끝난 회차가 남긴 시험용 복제는 정리가 치운다
    write(path.join(w.p.work, 'test-origin-build-0123456789-89abcdef', 'a'), 'x'); write(path.join(w.p.work, 'test-seoul-day-0123456789-89abcdef', 'a'), 'x');
    w.공.남은잠금치우기(w.p, 'origin-build');
    assert.deepEqual(fs.readdirSync(w.p.work), ['test-seoul-day-0123456789-89abcdef']);
  }
});

test('r2 GD8: 총괄이 장부의 옛 날짜 행을 하나라도 지우면 내보내지 않는다', async (t) => {
  const { 실행, 사라진장부행 } = await imp('lib/작업.mjs');
  const 옛 = '| 12-04 | 총괄 | a |\n| 12-04 | 총괄 | b |\n| 2026-12-03 | 검수 반영 | c |\n';
  assert.deepEqual(사라진장부행(옛, `| 12-05 | 총괄 | 새 |\n${옛}`), []);
  assert.deepEqual(사라진장부행(옛, 옛.replace('| a |', '| 고친 글 |')), [], '글을 고치는 것은 된다');
  assert.deepEqual(사라진장부행(옛, 옛.replace('| 12-04 | 총괄 | b |\n', '')), ['12-04|총괄'], '같은 이름의 줄도 수를 센다');
  assert.deepEqual(사라진장부행(옛, ''), ['12-04|총괄', '2026-12-03|검수 반영']);
  for (const 새 of ['# 장부\n| 12-05 | 총괄 | 오늘 |\n', null]) {
    const w = await 세상(t);
    const m = 맥(w, { 모델: (a) => { const f = path.join(a.cwd, 'docs', '오리진', '작업장부.md'); if (새) write(f, 새); else fs.rmSync(f); }, deps: { run: async () => 성공 } });
    const r = (await 실행('origin-chief', {}, m.deps)).결과;
    assert.deepEqual([r.status, r.code], ['failed', 'LEDGER_HISTORY_DROPPED']);
    assert.ok(!fs.existsSync(path.join(w.p.exports, 'patches')) && !fs.existsSync(w.p.pending));
  }
});

test('r2 GD13: GCE 작업 기다림은 조회가 느려도 지정한 초를 넘기지 않는다', async () => {
  const { 기다림 } = await imp('노드.mjs');
  let 시 = 0, n = 0;
  const o = { 시계: () => 시, 잠: async (ms) => { 시 += ms; }, fetch: async () => { n += 1; 시 += 5000; return 응답(200, { status: 'RUNNING' }); } };
  await assert.rejects(기다림('t', { selfLink: 'https://x' }, 240, o), /제한 시간/);
  assert.ok(시 <= 240_000 && n === 30, `${시} ${n}`);
  await 기다림('t', { selfLink: 'https://x' }, 240, { ...o, fetch: async () => 응답(200, { status: 'DONE' }) });
  await assert.rejects(기다림('t', { selfLink: 'https://x' }, 240, { ...o, fetch: async () => 응답(200, { status: 'DONE', error: { x: 1 } }) }), /작업 실패/);
});

test('r2 GD4 · GE8: 자격 묶음에 읽기 전 시각과 최근 디자인 자료(그림 · 비밀값 · 깨진 것 뺌)가 실리고, 올리기는 한 번에 하나다', async (t) => {
  const m = await imp('설치.mjs');
  const d = tmp(t, 'seed'), 뿌리 = path.join(d, 'Documents', 'SYNK-보관함', '디자인수집');
  const 넣 = (rel, v) => write(path.join(뿌리, ...rel.split('/')), typeof v === 'string' ? v : JSON.stringify(v));
  넣('2026-12-02/판.json', [{ id: 'a' }]); 넣('2026-12-02/모음.json', { 어워즈: [] }); 넣('2026-12-02/실측.json', []); 넣('2026-12-02/답_sol.json', { 결과: '받음' });
  넣('2026-12-02/shots/a.jpg', 'JPG'); 넣('2026-12-02/기타.json', {}); 넣('2026-08-01/판.json', []); 넣('아무/판.json', []); 넣('2026-12-01/판.json', '{깨짐'); 넣('2026-12-03/판.json', { k: 가짜키('D') });
  const o = { home: d, local: path.join(d, 'none'), store: () => null, mail: () => null, now: 지금ms };
  const { payload, 목록 } = m.credsPayload(o);
  const v = JSON.parse(payload);
  assert.deepEqual([v.issuedAt, v.designSeed.keep], [지금ms, true]);
  assert.deepEqual(v.designSeed.files.map((f) => `${f.date}/${f.name}`).sort(), ['2026-12-02/답_sol.json', '2026-12-02/모음.json', '2026-12-02/실측.json', '2026-12-02/판.json'].sort());
  assert.equal(Buffer.from(v.designSeed.files.find((f) => f.name === '판.json').b64, 'base64').toString(), '[{"id":"a"}]');
  assert.doesNotMatch(v.designSeed.files.map((f) => Buffer.from(f.b64, 'base64').toString()).join('\n'), /sk-ant|JPG/);
  assert.ok(목록.some(([n, size]) => /디자인 자료 4개/.test(n) && size > 0));
  assert.equal(JSON.parse(m.credsPayload({ ...o, home: path.join(d, 'none') }).payload).designSeed, undefined);
  const lockFile = path.join(d, 'x.lock');
  m.자격잠금(() => assert.throws(() => m.자격잠금(() => 1, { lockFile }), /CREDS_UPLOAD_BUSY/), { lockFile });
  assert.equal(m.자격잠금(() => 7, { lockFile }), 7);
  assert.match(읽(path.join(AUTO, '설치.mjs')), /자격잠금\(\(\) => \{\s+const \{ payload, 목록 \} = credsPayload\(\);[\s\S]*?prepOn\(host, \['install-creds'\]/);
  const inst = 셸함수('install_creds');
  assert.match(inst, /runuser -u "\$BASE" -g "\$BASE" -- .*"\$SEED_JS" "\$ROOT\/data\/design" < "\$seed"/, '디자인 자료는 root가 아니라 synk-auto로 심는다');
  if (!gitBash()) return;
  // 셸 함수 전체를 실제로 돌린다(사용자 · 소유만 가짜)
  const etc = path.join(d, 'etc'), root = path.join(d, 'srv');
  fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true }); fs.mkdirSync(path.join(root, 'data', 'design'), { recursive: true });
  const 변수글 = (n) => new RegExp(`^${n}='\\n[\\s\\S]*?^'$`, 'm').exec(준비글())[0];
  const 넣기 = (값) => 셸(d, `ETC='${길(etc)}'\nSECRETS="$ETC/secrets"\nROOT='${길(root)}'\nSHARED=s\nBASE=b\nnodebin='${길(process.execPath)}'\ngetent() { :; }\ninstall() { :; }\nrunuser() { while [ "$1" != -- ]; do shift; done; shift; "$@"; }\nmktemp() { command mktemp '${길(d)}/seed.XXXXXX'; }\n${변수글('CREDS_JS')}\n${변수글('SEED_JS')}\n${inst.replaceAll('"$OPT/bin/node"', '"$nodebin"')}\nSYNK_CREDS_B64='${Buffer.from(JSON.stringify(값)).toString('base64')}'\ninstall_creds`);
  const 값 = { ...v, issuedAt: Date.now(), etc: { 'telegram.env': Buffer.from('TELEGRAM_BOT_TOKEN=x\n').toString('base64') } };
  const 나쁜 = 넣기({ ...값, schema: 'x' });
  assert.equal(나쁜.status, 1);
  assert.match(나쁜.stderr, /끝 코드 3/);
  if (process.platform === 'win32') t.diagnostic('Git Bash는 node에 fd 3을 물려주지 않아, Windows에서는 두 단계를 앞 시험에서 따로 돌린다');
  else {
    const r = 넣기(값);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal(읽(path.join(root, 'data', 'design', '2026-12-02', '판.json')), '[{"id":"a"}]');
  }
  assert.deepEqual(fs.readdirSync(d).filter((x) => x.startsWith('seed.')), [], '임시 파일을 남기지 않는다');
});

test('r2 CE3: 커밋 확인은 서버의 얕은 리포를 빌리지 않아, 얕은 사본이 있어도 조상 커밋을 찾는다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const w = await 세상(t);
  git(w.origin, 'config', 'uploadpack.allowFilter', 'true');
  for (let i = 0; i < 3; i += 1) w.커밋('src/a.js', `const a = ${i + 5};\n`, `c${i}`);
  const url = pathToFileURL(w.origin).href;
  fs.rmSync(w.p.repo, { recursive: true, force: true, maxRetries: 5 });
  git(w.d, 'clone', '-q', '--depth', '1', url, w.p.repo);
  w.커밋('src/a.js', 'const a = 99;\n', 'c9');
  const r = 셸(w.d, `ROOT='${길(w.p.root)}'\nREPO_URL='${url}'\n${셸함수('verify_remote_commit')}\nverify_remote_commit '${w.head}'\necho PASSED`);
  assert.match(r.stdout, /PASSED/, r.stderr);
  assert.doesNotMatch(셸함수('verify_remote_commit'), /alternates/);
});

test('r2 GE10: 초기화가 덜 된 스왑 파일을 고쳐 켜고, 못 켜면 fstab에 적지 않고 멈춘다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 해 = ({ 켜짐 = false, 크기 = null, 표시 = '', 켜기 = 0 }) => {
    const d = tmp(t, 'swap'), f = path.join(d, 'swapfile'), 표 = write(path.join(d, 'fstab'), '# 표\n');
    if (크기 !== null) write(f, 'x');
    const 글 = 셸함수('ensure_swap').replaceAll('/usr/sbin/swapon', 'swapon').replaceAll('/etc/fstab', 길(표)).replaceAll('/swapfile', 길(f));
    const r = 셸(d, `swapon() { if [ "$1" = --show=NAME ]; then ${켜짐 ? `echo '${길(f)}'` : ':'}; else echo "swapon"; return ${켜기}; fi; }\nstat() { echo ${크기}; }\nblkid() { echo '${표시}'; }\nfallocate() { echo fallocate; : > "$3"; }\nmkswap() { echo mkswap >&2; }\nchown() { :; }\nchmod() { :; }\n${글}\nensure_swap`);
    return [r.status, [...(r.stdout + r.stderr).matchAll(/^(fallocate|swapon)$/gm)].map((x) => x[1]).join(' '), /swapfile none swap/.test(읽(표))];
  };
  assert.deepEqual(해({}), [0, 'fallocate swapon', true], '처음');
  assert.deepEqual(해({ 켜짐: true, 크기: 4294967296, 표시: 'swap' }), [0, '', true], '이미 켜짐');
  assert.deepEqual(해({ 크기: 1000, 표시: 'swap' }), [0, 'fallocate swapon', true], '작은 파일');
  assert.deepEqual(해({ 크기: 4294967296, 표시: 'swap' }), [0, 'swapon', true], '성한 파일');
  assert.deepEqual(해({ 크기: 4294967296, 표시: '', 켜기: 1 }), [1, 'swapon', false], '못 켜면 fstab에 적지 않고 멈춘다');
  // 크기는 맞지만 초기화되지 않은 파일은 mkswap을 다시 한다
  const 초기화 = ({ 표시 }) => {
    const d = tmp(t, 'mkswap'), f = write(path.join(d, 'swapfile'), 'x'), 자취 = path.join(d, 'mk');
    const 글 = 셸함수('ensure_swap').replaceAll('/usr/sbin/swapon', 'swapon').replaceAll('/etc/fstab', 길(write(path.join(d, 'fstab'), ''))).replaceAll('/swapfile', 길(f));
    assert.equal(셸(d, `swapon() { :; }\nstat() { echo 4294967296; }\nblkid() { echo '${표시}'; }\nmkswap() { : > '${길(자취)}'; }\nchown() { :; }\nchmod() { :; }\n${글}\nensure_swap`).status, 0);
    return fs.existsSync(자취);
  };
  assert.deepEqual([초기화({ 표시: '' }), 초기화({ 표시: 'ext4' }), 초기화({ 표시: 'swap' })], [true, true, false]);
});

test('r2 GE11: 타이머를 다시 켜다 하나라도 실패하면 켠 것을 멈추고 설치 중지 표시를 되살린다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 해 = (실패) => {
    const d = tmp(t, 'resume');
    write(path.join(d, 'off'), ''); write(path.join(d, 'off.install'), '');
    const r = 셸(d, `ETC='${길(d)}'\nSHARED=s\ntimers() { echo a.timer; echo b.timer; echo c.timer; }\nmark_off() { for f in "$@"; do : > "$ETC/$f"; done; }\nsystemctl() { case "$1" in is-enabled) return 0 ;; start) echo "start $2"; [ "$2" != '${실패}' ] ;; stop) shift; echo "stop $*" ;; esac; }\n${셸함수('resume_install')}\nresume_install`);
    return [r.status, r.stdout.trim().split('\n').filter((x) => /^(start|stop)/.test(x)), ['off', 'off.install'].map((f) => fs.existsSync(path.join(d, f)))];
  };
  assert.deepEqual(해('b.timer'), [1, ['start a.timer', 'start b.timer', 'stop a.timer b.timer'], [true, true]]);
  assert.deepEqual(해(''), [0, ['start a.timer', 'start b.timer', 'start c.timer'], [false, false]]);
});

test('r2 GE6: 옛 서버 스냅샷이 PC의 더 새 판단을 되돌리거나 지우지 않는다', async (t) => {
  const { 판단고르기 } = 받기모듈();
  const 로컬판 = { 받은때: '2026-12-05T03:00:00Z', 판단: [
    { id: 'aaaa', status: '할게요', decidedAt: '2026-12-05T02:00:00Z', 출처: '워크스페이스' }, { id: 'bbbb', status: '안 함', decidedAt: '2026-12-01T00:00:00Z' },
    { id: 'cccc', status: '안 함', decidedAt: '2026-12-05T02:30:00Z', 출처: '워크스페이스' }, { id: 'dddd', status: '안 함', decidedAt: '2026-12-05T02:30:00Z', 출처: '솔리오' }] };
  const 서버판 = { 받은때: '2026-12-05T01:00:00Z', 판단: [{ id: 'aaaa', status: '안 함', decidedAt: '2026-12-01T00:00:00Z' }, { id: 'bbbb', status: '할게요', decidedAt: '2026-12-04T00:00:00Z' }, { id: 'eeee', status: '안 함', decidedAt: '2026-12-04T00:00:00Z' }] };
  const 표 = (v) => Object.fromEntries(v.map((d) => [d.id, d.status]));
  assert.deepEqual(표(판단고르기(서버판, 로컬판)), { aaaa: '할게요', bbbb: '할게요', eeee: '안 함', cccc: '안 함' });
  assert.deepEqual(표(판단고르기({ ...서버판, 받은때: '2026-12-05T04:00:00Z' }, 로컬판)), { aaaa: '할게요', bbbb: '할게요', eeee: '안 함' }, '더 새 서버 판에서 빠진 옛 줄은 되살리지 않는다');
  for (const k of ['시각', 'at', 'updatedAt', '판단시각', '날짜']) assert.equal(판단고르기({ 판단: [{ 항목: 'x', [k]: '2026-12-01', v: 1 }] }, { 판단: [{ 항목: 'x', [k]: '2026-12-02', v: 2 }] })[0].v, 2, k);
  assert.deepEqual(판단고르기(서버판, null), 서버판.판단);
  // 실제 판단쓰기와 이어서
  const w = await 세상(t);
  const { 판단쓰기, 제안아이디 } = require('../tools/크레딧작업/자기개선동기.js');
  const 방 = path.join(w.d, 'local', 'synk', 'rsi'), f = path.join(방, 'workspace-decisions.json');
  const id = 제안아이디('시험 제안', '시험');
  fs.mkdirSync(방, { recursive: true });
  판단쓰기(방, [{ id, status: '안 함', decidedAt: '2026-12-05T02:00:00Z' }]);
  assert.equal(JSON.parse(읽(f)).판단.length, 1, `쓸 수 있는 제안 번호: ${id}`);
  write(path.join(w.p.exports, 'rsi', 'workspace-decisions.json'), JSON.stringify({ version: 1, 받은때: '2026-12-04T00:00:00Z', 판단: [] }));
  assert.equal((await PC(w, { 판단합치기: (d, v) => 판단쓰기(d, v) }).받기()).코드, 0);
  assert.deepEqual(JSON.parse(읽(f)).판단.map((x) => [x.id, x.status]), [[id, '안 함']], '서버의 옛 빈 목록이 지우지 않는다');
});

test('r2 GE7: 디자인 파일은 공유 잠금을 쥔 채 바꾸고, 다른 쪽이 쥐고 있으면 덮지 않고 다음 회차로 미룬다', async (t) => {
  const w = await 세상(t);
  const 서버 = write(path.join(w.p.exports, 'design', '2026-12-05', '판.json'), '{"서버":1}');
  const 뿌리 = path.join(w.d, 'home', 'Documents', 'SYNK-보관함', '디자인수집'), 집 = write(path.join(뿌리, '2026-12-05', '판.json'), '{"PC":0}'), 잠금 = path.join(뿌리, '.design.lock');
  const 때 = (분) => new Date(지금ms + 분 * 60e3);
  fs.utimesSync(집, 때(0), 때(0)); fs.utimesSync(서버, 때(1), 때(1));
  write(잠금, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  const r = await PC(w).받기();
  assert.deepEqual([r.코드, r.요약.실패, 읽(집)], [1, ['design/2026-12-05/판.json(DESIGN_BUSY)'], '{"PC":0}']);
  fs.rmSync(잠금);
  let 쥠 = false;
  assert.equal((await PC(w, { 직전: () => { 쥠 = fs.existsSync(잠금); } }).받기()).코드, 0);
  assert.deepEqual([쥠, 읽(집), fs.existsSync(잠금)], [true, '{"서버":1}', false]);
});

test('r2 CE1 · GE12: 어떤 까닭이든 세 번 잇달아 미뤄지면 따로 두고 알린다', async (t) => {
  for (const [이름, 막기, 코드] of [
    ['fetch', (pc, w) => git(pc.작업본, 'remote', 'set-url', 'origin', path.join(w.d, '없는곳.git')), 'FETCH_FAILED'],
    ['사본 자리에 파일', (pc) => write(path.join(pc.방, '사본'), 'x'), 'APPLY_ERROR EEXIST'],
  ]) {
    const w = await 세상(t);
    const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
    const pc = PC(w);
    막기(pc, w);
    for (const i of [1, 2]) { const r = await pc.받기(); assert.deepEqual([r.요약.패치[0]?.할일, r.요약.미룸, pc.알림.length], [`미룸(${코드} ${i}/3)`, [id], 0], 이름); }
    const r = await pc.받기();
    assert.equal(r.요약.패치[0].할일, `막힘(${코드} (연속 3번))`);
    assert.deepEqual([pc.알림.length, fs.existsSync(path.join(pc.방, '충돌', id, 'manifest.json')), fs.existsSync(path.join(pc.방, '재시도', `${id}.json`))], [1, true, false]);
  }
  // 까닭이 달라도 연속이면 함께 센다
  const w = await 세상(t);
  await 냄(w, 'tip-judge', 'docs/참고카드/카드/b.md', '글\n');
  const pc = PC(w), 주소 = git(pc.작업본, 'remote', 'get-url', 'origin');
  const 밀 = { 올리기: () => ({ ok: false, error: 'unable to access' }) };
  assert.match((await pc.받기(밀)).요약.패치[0].할일, /PUSH_RETRY 1\/3/);
  git(pc.작업본, 'remote', 'set-url', 'origin', path.join(w.d, '없는곳.git'));
  assert.match((await pc.받기()).요약.패치[0].할일, /FETCH_FAILED 2\/3/);
  git(pc.작업본, 'remote', 'set-url', 'origin', 주소);
  assert.match((await pc.받기(밀)).요약.패치[0].할일, /^막힘\(PUSH_FAILED unable to access \(연속 3번\)/);
});

test('r2 CE2 · GE13: 깨진 manifest도 목록과 보기에 나오고, 화면에 내는 모든 글에서 제어 글자를 지운다', async (t) => {
  const w = await 세상(t);
  const pc = PC(w), { 패치목록, 패치보기 } = 받기모듈();
  const 놓 = (id, manifest, 까닭 = '검사에서 막힘') => { const d = path.join(pc.방, '충돌', id); write(path.join(d, 'manifest.json'), manifest); write(path.join(d, 'patch.diff'), 'diff \u001b[31m빨강‮거꾸로\n둘째 줄\n'); write(path.join(d, '까닭.json'), JSON.stringify({ 까닭 })); };
  const id = (n) => `tip-judge-20261205010000-0000000${n}`;
  놓(id(1), '{깨짐');
  놓(id(2), JSON.stringify({ files: 'a\u001b[2Jb', jobId: 'x\u001b]0;제목\u0007⁦', baseSha: '\u009bab', createdAt: '때\r\n가짜 줄' }), '까\u001b닭\n둘째');
  놓(id(3), JSON.stringify({ files: { a: 1 } }));
  놓(id(4), JSON.stringify({ files: ['가‮나', 5, null] }));
  놓(id(5), 'null');
  const l = 패치목록(pc.옵션);
  assert.deepEqual(l.map((x) => x.id), [1, 2, 3, 4, 5].map(id));
  assert.deepEqual([l[0].작업, l[0].파일수, l[0].만든때, l[0].까닭, l[4].작업], ['(깨진 manifest)', 0, null, '검사에서 막힘', '(깨진 manifest)']);
  const 나쁨 = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
  for (const x of l) for (const v of Object.values(x)) { assert.doesNotMatch(String(v), 나쁨); assert.doesNotMatch(String(v), /\n/); }
  for (let n = 1; n <= 5; n += 1) {
    const 글 = await 패치보기(id(n), pc.옵션);
    assert.doesNotMatch(글, 나쁨, String(n));
    assert.match(글, /검사: 막힘[\s\S]*둘째 줄/);
    assert.equal(글.includes('(files 형식 오류)'), n !== 4, String(n));
  }
  assert.doesNotMatch(await 패치보기(id(2), pc.옵션), /^가짜 줄/m, '한 줄 칸에 새 줄을 끼워 넣지 못한다');
});

test('r2 GB6: 기본 올리기는 임시 작업본의 바로올리기.js에 파일 목록 · 메시지 · --실행을 그대로 넘긴다', async (t) => {
  const { 바로올리기인자 } = 받기모듈();
  assert.deepEqual(바로올리기인자('D', ['a.md', 'b.md'], 'docs: x').slice(1), ['a.md', 'b.md', '-m', 'docs: x', '--실행']);
  const d = tmp(t, 'up'), 표 = path.join(d, 'argv.json');
  const w = await 세상(t, { 'tools/바로올리기.js': `require('fs').writeFileSync(${JSON.stringify(표)}, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }));\n` });
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/새.md', '글\n');
  const pc = PC(w, { 올리기: undefined });
  assert.deepEqual((await pc.받기()).요약.패치, [{ id, 할일: '올림' }]);
  const v = JSON.parse(읽(표));
  assert.deepEqual([v.argv, path.basename(v.cwd)], [['docs/참고카드/카드/새.md', '-m', 'docs: tip-judge 시험', '--실행'], id]);
});

test('r2 GC7: README는 Claude 앱 예약 네 개를 24시간 그림자 검증 뒤에 끄라고 적는다', () => {
  const 줄 = 읽(path.join(AUTO, 'README.md')).split('\n').find((l) => l.includes('origin-daily-plan'));
  assert.match(줄, /24시간 그림자 검증/);
  assert.match(줄, /정기 예약 시각에 서버가 실제로 돈/);
});

// ---------- GPT 2차 재검수(GA1~GA10 · GA12) ----------

test('GPT GA1: 손으로 돌린 메일훑기도 mail-sweep.lock을 잡고, 보내는 사이 대기열에 들어온 다른 묶음은 덮어쓰지 않는다', async (t) => {
  const 원문 = 읽(path.join(AUTO, 'bin', '메일훑기.mjs'));
  assert.match(원문, /잠그기\(path\.join\(p\.state, 'mail-sweep\.lock'\)/);
  assert.match(원문, /mail-sweep: 다른 실행이 돌고 있어 건너뜀/);
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  const 묶 = (batchKey, line) => ({ batchKey, at: 지금ms - 60e3, lines: [line] });
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  for (const 성공 of [true, false]) {
    fs.rmSync(기록, { force: true });
    write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [묶('old', 'a@x.com: 공모전 결과')] }));
    const m = 맥(w, { deps: { 메일: 빈회차, send: async (x) => {
      m.보낸.push(x);
      write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [묶('old', 'a@x.com: 공모전 결과'), 묶('new', 'a@x.com: 협업 회신')] }));
      return { ok: 성공 };
    } } });
    await 실행('mail-sweep', {}, m.deps);
    const 남은 = JSON.parse(읽(대기)).batches;
    assert.deepEqual(남은.map((b) => [b.batchKey, b.tries]), 성공 ? [['new', undefined]] : [['old', 1], ['new', undefined]], `성공=${성공}`);
  }
});

test('GPT GA2 · GA10 요약파싱: 문자열 안의 ``` 는 받고, 잘린 JSON 배열은 SUMMARY_INVALID', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(요약파싱('{"요약":["개발 가이드에 ```로 코드 예시를 표시"],"중요":["공모전 서류 보완"]}'), { 요약: ['개발 가이드에 ```로 코드 예시를 표시'], 중요: ['공모전 서류 보완'] });
  for (const x of ['[{"요약":["첫 요약"],"중요":[]},', '결과입니다.\n[{"요약":["첫 요약"],"중요":[]},', '```json\n[{"요약":["첫 요약"],"중요":[]}]\n```']) {
    assert.throws(() => 요약파싱(x), (e) => e.code === 'SUMMARY_INVALID', x);
  }
  assert.deepEqual(요약파싱('결과입니다.\n```json\n{"요약":["한 줄"],"중요":[]}\n```').요약, ['한 줄']);
});

test('GPT GA3 · GA8 메일훑기: founder 새 메일이 와도 형식 오류 횟수가 이어지고, 비연속 실패는 합치지 않으며, 탈출 회차는 요약 0통이다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 평문 = async () => '공모전 수상 메일이 왔어요';
  // (a) founder에 매 회차 새 메일
  {
    const w = await 서버폴더(t);
    계정들(w.p, ['founder@synk.im', 'a@x.com']);
    const 함 = { 'rt-a@x.com': [통('a1', 초 - 100), 통('a2', 초 - 90)], 'rt-founder@synk.im': [통('f1', 초 - 80)] }; // 공개허용: 합성 예시
    const g = 가짜메일(함);
    const r1 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: 평문 });
    assert.deepEqual([r1.status, r1.code], ['failed', 'SUMMARY_INVALID']);
    함['rt-founder@synk.im'].push(통('f2', 초 + 100)); // 공개허용: 합성 예시
    const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 600e3, 요약: 평문 });
    assert.deepEqual([r2.status, r2.detail.summaryInvalidFallback, r2.detail.summarized], ['ok', true, 0]);
  }
  // (b) SUMMARY_INVALID → EMPTY_SUMMARY → SUMMARY_INVALID
  {
    const w = await 서버폴더(t);
    계정들(w.p, ['a@x.com']);
    const g = 가짜메일({ 'rt-a@x.com': [통('b1', 초 - 100), 통('b2', 초 - 90)] });
    const 답들 = ['평문 답', '{"요약":[],"중요":[]}', '평문 답'];
    const 결과 = [];
    for (let i = 0; i < 3; i += 1) 결과.push(await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + i * 600e3, 요약: async () => 답들[i] }));
    assert.deepEqual(결과.map((r) => r.code), ['SUMMARY_INVALID', 'EMPTY_SUMMARY', 'SUMMARY_INVALID']);
    assert.equal(JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null, '비연속이라 커서를 올리지 않는다');
  }
  // (c) 151통 가운데 150통이 형식 오류로 탈출
  {
    const w = await 서버폴더(t);
    // 한 계정은 한 회차에 150통까지 읽으니 두 계정에 나눠 151통을 만든다
    계정들(w.p, ['a@x.com', 'b@x.com']);
    const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 100 }, (_, i) => 통(`c${i}`, 초 - 2000 + i)), 'rt-b@x.com': Array.from({ length: 51 }, (_, i) => 통(`d${i}`, 초 - 1500 + i)) });
    await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: 평문 });
    const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 600e3, 요약: 평문 });
    assert.deepEqual([r.status, r.detail.summarized], ['ok', 0]);
    const out = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
    assert.match(out, /새 메일 151통 가운데 오래된 것부터 150통은 형식 오류로 건너뛰었어요/);
    assert.doesNotMatch(out, /150통을 요약했어요/);
  }
});

test('GPT GA4 보낸곳종류: 자동 발신자는 로컬 파트 전체가 같을 때만 플랫폼이다', async () => {
  const { 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['billing-support@campus.ac.kr', 'marketing-team@seoul.go.kr', 'billing@seoul.go.kr', 'billing+auto@seoul.go.kr', 'noreply@agency.go.kr'].map(보낸곳종류), ['기관', '기관', '플랫폼', '플랫폼', '플랫폼']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
});

test('GPT GA5 mail-sweep 작업: 서로 다른 두 묶음이 낮춰져도 한 줄로 합쳐지지 않고 둘 다 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const 대기 = path.join(w.p.state, 'mail', 'pending-alerts.json');
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [
    { batchKey: 'aaaaaa11', at: 지금ms - 120e3, lines: ['a@x.com: 공모전 결과', 'a@x.com: 서류 보완'], tries: 2 },
    { batchKey: 'bbbbbb22', at: 지금ms - 60e3, lines: ['a@x.com: 협업 회신', 'a@x.com: 강연 요청'], tries: 2 },
  ] }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 실패 = 맥(w, { deps: { 메일: 빈회차, send: async () => ({ ok: false }) } });
  await 실행('mail-sweep', {}, 실패.deps);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.downgraded), [true, true]);
  const 성공 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 성공.deps);
  assert.deepEqual(성공.보낸, ['[중요 메일] 2026-12-05 10:10\n- [자동 복구 #aaaaaa11] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요\n- [자동 복구 #bbbbbb22] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
});

test('GPT GA6 mail-sweep 작업: 만료 안내만 있는 회차에 전송이 실패해도 대기열에 남아 다음 회차에 다시 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json');
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'old', at: 지금ms - 8 * 86400e3, lines: ['a@x.com: 공모전 결과'] }] }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 안내 = '- 중요 알림 일부(만료 1묶음)를 보내지 못했어요 — 요약 파일을 확인해 주세요';
  const 첫 = 맥(w, { deps: { 메일: 빈회차, send: async (x) => { 첫.보낸.push(x); return { ok: false }; } } });
  await 실행('mail-sweep', {}, 첫.deps);
  assert.equal(첫.보낸[0], `[중요 메일] 2026-12-05 10:00\n${안내}`);
  const 남은 = JSON.parse(읽(대기)).batches;
  assert.deepEqual(남은.map((b) => [b.batchKey, b.system, b.tries]), [[`sys-loss-${지금ms}`, true, 1]]);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 둘째.deps);
  assert.deepEqual(둘째.보낸, [`[중요 메일] 2026-12-05 10:10\n${안내}`]);
  assert.ok(!fs.existsSync(대기));
  assert.ok(JSON.parse(읽(path.join(dir, 'notified-batches.json'))).batches.includes(`sys-loss-${지금ms}`));
});

test('GPT GA7 중요묶음고르기: 제목과 꼬리까지 합쳐 늘 20줄 · 3000자 안이다', async () => {
  const { 중요묶음고르기 } = await imp('lib/작업.mjs');
  const 맞나 = (r, 말) => { assert.ok(r.글.split('\n').length <= 20, `${말}: ${r.글.split('\n').length}줄`); assert.ok(r.글.length <= 3000, `${말}: ${r.글.length}자`); };
  const 묶 = (k, n, 길이 = 10) => ({ batchKey: k, at: k.charCodeAt(0), lines: Array.from({ length: n }, (_, j) => `${k}${j} ${'가'.repeat(길이)}`) });
  const r = 중요묶음고르기([묶('a', 5), 묶('b', 5), 묶('c', 5), 묶('d', 4), 묶('e', 1)], 지금ms);
  맞나(r, '5·5·5·4·1');
  assert.deepEqual([r.이번.map((b) => b.batchKey), r.남김.map((b) => b.batchKey)], [['a', 'b', 'c'], ['d', 'e']]);
  assert.match(r.글, /\n\(남은 중요 알림 5건은 다음 회차에 이어서 보내요\.\)$/);
  // 3000자에 가까운 첫 묶음 + 남김
  const 큰 = 중요묶음고르기([묶('a', 10, 293), 묶('b', 1)], 지금ms);
  맞나(큰, '3000자 첫 묶음');
  assert.match(큰.글, /다음 회차에 이어서 보내요\.\)$/);
  // 25줄 첫 묶음 + 남김, 그리고 무작위 조합
  맞나(중요묶음고르기([묶('a', 25, 200), 묶('b', 3)], 지금ms), '25줄 첫 묶음');
  for (let i = 0; i < 200; i += 1) {
    const 들 = Array.from({ length: 1 + (i % 7) }, (_, j) => 묶(String.fromCharCode(97 + j), 1 + ((i * 7 + j * 3) % 12), (i * 37 + j * 91) % 320));
    맞나(중요묶음고르기(들, 지금ms), `무작위 ${i}`);
  }
});

test('GPT GA9 · GA12 민감가리기: 따옴표 속 비밀번호는 가리고, 이어 쓴 날짜 기간은 남긴다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  assert.doesNotMatch(민감가리기('회의 비밀번호 "reset"'), /reset/);
  assert.doesNotMatch(민감가리기("password 'check'"), /check/);
  assert.equal(민감가리기('password reset required'), 'password reset required');
  assert.equal(민감가리기('비밀번호 변경 안내'), '비밀번호 변경 안내');
  assert.equal(민감가리기('2단계 인증 등록 기간 2026-12-10-2026-12-31'), '2단계 인증 등록 기간 2026-12-10-2026-12-31');
  assert.equal(민감가리기('등록 기간 2026-12-10-2026-12-31'), '등록 기간 2026-12-10-2026-12-31');
  assert.doesNotMatch(민감가리기('비밀번호: 2026-12-10'), /2026/);
  assert.doesNotMatch(민감가리기('https://x.com/2026-12-10'), /2026/);
  for (const x of ['010-1234-5678', '1234-5678-9012-3456', '482913', '인증번호 20261210']) assert.doesNotMatch(민감가리기(x), /\d{4}/, x);
});

// ---------- GPT 3차 재검수(GA1~GA6 · GA8~GA10) ----------

test('GPT 3차 GA1 민감가리기: 날짜가 든 긴 토큰은 통째로 가리고, 날짜 기간은 남긴다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  const 초대 = 민감가리기('초대 번호 GUEST-2026-12-10-X7KM5QA');
  assert.doesNotMatch(초대, /GUEST|X7KM5QA/);
  const 기간 = '2단계 인증 등록 기간 2026-12-10-2026-12-31';
  assert.equal(민감가리기(기간), 기간);
  assert.equal(민감가리기(민감가리기(기간)), 기간);
  assert.equal(민감가리기(초대), 초대);
});

test('GPT 3차 GA2 · GA8 mail-sweep 작업: 문구가 같은 만료 안내 두 묶음과, 앞 여섯 자가 같은 두 낮춤 묶음이 모두 따로 보내진다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 안내 = '중요 알림 일부(만료 1묶음)를 보내지 못했어요 — 요약 파일을 확인해 주세요';
  {
    const w = await 서버폴더(t);
    write(path.join(w.p.state, 'mail', 'pending-alerts.json'), JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [
      { batchKey: 'sys-loss-1', system: true, at: 지금ms - 120e3, lines: [안내], tries: 1 },
      { batchKey: 'sys-loss-2', system: true, at: 지금ms - 60e3, lines: [안내], tries: 1 },
    ] }));
    const m = 맥(w, { deps: { 메일: 빈회차 } });
    await 실행('mail-sweep', {}, m.deps);
    assert.equal(m.보낸.length, 1);
    assert.equal(m.보낸[0].split('\n').filter((l) => l === `- ${안내}`).length, 2, m.보낸[0]);
  }
  {
    const w = await 서버폴더(t);
    const 대기 = path.join(w.p.state, 'mail', 'pending-alerts.json');
    write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [
      { batchKey: 'abcdef011111', at: 지금ms - 120e3, lines: ['a@x.com: 공모전 결과', 'a@x.com: 서류 보완'], tries: 2 },
      { batchKey: 'abcdef022222', at: 지금ms - 60e3, lines: ['a@x.com: 협업 회신', 'a@x.com: 강연 요청'], tries: 2 },
    ] }));
    await 실행('mail-sweep', {}, 맥(w, { deps: { 메일: 빈회차, send: async () => ({ ok: false }) } }).deps);
    assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.downgraded), [true, true]);
    const 성공 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
    await 실행('mail-sweep', {}, 성공.deps);
    assert.deepEqual(성공.보낸, ['[중요 메일] 2026-12-05 10:10\n- [자동 복구 #abcdef011111] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요\n- [자동 복구 #abcdef022222] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
  }
});

test('GPT 3차 GA3 · GA4 · GA6 · GA10 요약파싱: 울타리를 배열 검사보다 먼저 벗기고, 닫히지 않은 울타리와 배열 속 객체는 SUMMARY_INVALID', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(요약파싱('[요약 결과]\n```json\n{"요약":["a"],"중요":["b"]}\n```'), { 요약: ['a'], 중요: ['b'] });
  assert.deepEqual(요약파싱('[요약 결과]\n{"요약":["a"],"중요":["b"]}'), { 요약: ['a'], 중요: ['b'] });
  assert.deepEqual(요약파싱('```json\n{"요약":["개발 가이드에 ```로 코드 예시를 표시"],"중요":["공모전 서류 보완"]}\n```'), { 요약: ['개발 가이드에 ```로 코드 예시를 표시'], 중요: ['공모전 서류 보완'] });
  for (const x of ['결과입니다. ```json\n{"요약":["첫 요약"],"중요":[]}', '안내\n[null,{"요약":["첫 요약"],"중요":[]},']) {
    assert.throws(() => 요약파싱(x), (e) => e.code === 'SUMMARY_INVALID', x);
  }
});

test('GPT 3차 GA5 보낸곳종류: no-reply 꼬리 주소는 플랫폼, 사람 · 팀 주소는 기관', async () => {
  const { 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.equal(보낸곳종류('no-reply-digest@agency.go.kr'), '플랫폼'); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  assert.equal(보낸곳종류('billing-support@campus.ac.kr'), '기관'); // 공개허용: 메일 도메인 분류 시험용 합성 예시
});

test('GPT 3차 GA9 민감가리기: 따옴표로 감싼 여러 낱말 비밀번호도 가리고, 이미 가린 값은 그대로 둔다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  assert.doesNotMatch(민감가리기('회의 비밀번호 "reset check"'), /reset|check/);
  assert.equal(민감가리기('비밀번호 [가림]'), '비밀번호 [가림]');
  assert.equal(민감가리기('password reset required'), 'password reset required');
});

test('GA1: 노드.mjs 토큰()은 깨진 자격 파일의 원문을 오류에 싣지 않고 고정 코드만 던진다', async (t) => {
  const { 토큰 } = await imp('노드.mjs');
  const d = tmp(t, 'ga1');
  const 비밀 = 'SECRET_SHOULD_NOT_LEAK';
  const 안부름 = async () => { throw new Error('fetch must not be called'); };
  const 깨짐 = write(path.join(d, 'broken.json'), `{"tokens":{"default":{"client_id":"a","client_secret":"b","refresh_token":"${비밀}"}}`);
  const 확인 = async (file, code) => {
    let err;
    try { await 토큰({ file, fetch: 안부름 }); } catch (e) { err = e; }
    assert.ok(err, file);
    assert.equal(err.message, code);
    assert.ok(!String(err.stack || '').includes(비밀));
    assert.equal(err.cause, undefined, '파서 오류를 cause로 달지 않는다');
    assert.ok(!JSON.stringify({ m: err.message, c: err.cause ?? null }).includes(비밀));
  };
  await 확인(깨짐, 'DEPLOY_AUTH_INVALID');
  await 확인(path.join(d, 'none.json'), 'DEPLOY_AUTH_MISSING');
  await 확인(write(path.join(d, 'num.json'), JSON.stringify({ client_id: 'a', client_secret: 'b', refresh_token: 12345 })), 'DEPLOY_AUTH_INVALID');
  await 확인(write(path.join(d, 'null.json'), 'null'), 'DEPLOY_AUTH_INVALID');
  // 파서 오류 문구에 표식 앞머리가 그대로 실리는 꼴(따옴표 없는 값: V8은 "{"a": SECRET_SHO"... 처럼 원문 조각을 문구에 싣는다)
  const 표식깨짐 = write(path.join(d, 'marker.json'), `{"a": ${비밀}}`);
  const 표식앞 = 비밀.slice(0, 10);
  let 파서문구 = '';
  try { JSON.parse(fs.readFileSync(표식깨짐, 'utf8')); } catch (e) { 파서문구 = String(e.message); }
  await 확인(표식깨짐, 'DEPLOY_AUTH_INVALID');
  // 자식 프로세스 출력에도 비밀이 섞이지 않는다 — 파서 메시지에 표식이 들어가는 파일로 실제 node 자식을 돌려 본다.
  for (const f of [표식깨짐, 깨짐]) {
    const c = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(pathToFileURL(path.join(AUTO, '노드.mjs')).href)}).then((m) => m.토큰({ file: ${JSON.stringify(f)} }))`], { encoding: 'utf8' });
    assert.notEqual(c.status, 0);
    assert.match(c.stderr, /DEPLOY_AUTH_INVALID/);
    assert.ok(!(c.stderr + c.stdout).includes(표식앞), c.stderr);
  }
  assert.ok(파서문구.includes(표식앞), `파서 문구가 표식을 담아야 이 시험이 뜻이 있다: ${파서문구.replace(표식앞, '…')}`);
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(pathToFileURL(path.join(AUTO, '노드.mjs')).href)}).then((m) => m.토큰({ file: ${JSON.stringify(깨짐)} }))`], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.ok(!(r.stdout + r.stderr).includes(비밀), r.stderr);
  assert.match(r.stderr, /DEPLOY_AUTH_INVALID/);
});

test('GC4: currentAddress(expectedId)는 GCE 응답 id와 고정 파일(.id) 둘 다 정본과 같아야 주소를 주고, 중간에 .id가 바뀐 레이스는 거절한다', async (t) => {
  const m = await import(pathToFileURL(path.join(AUTO, '노드.mjs')).href);
  const d = tmp(t, 'gc4');
  const known = path.join(d, 'known');
  const 정본 = '2686786313402650558';
  let 서 = { id: 정본, name: 'synk-auto-1', status: 'RUNNING', networkInterfaces: [{ accessConfigs: [{ natIP: '34.47.95.47' }] }] };
  fs.writeFileSync(`${known}.id`, `${정본}\n`);
  const fetch = async () => 응답(200, 서);
  assert.equal(await m.currentAddress({ tok: 'x', known, fetch, expectedId: 정본 }), '34.47.95.47');
  // 레이스: 부른 쪽이 .id를 읽은 뒤 GCE 조회 사이에 .id와 서버가 같은 다른 VM으로 바뀌었다(둘은 서로 같지만 정본이 아니다)
  const 다른 = '1111111111111111111';
  const 레이스fetch = async () => { fs.writeFileSync(`${known}.id`, `${다른}\n`); return 응답(200, { ...서, id: 다른 }); };
  await assert.rejects(m.currentAddress({ tok: 'x', known, fetch: 레이스fetch, expectedId: 정본 }), /NODE_MISMATCH/);
  assert.equal(await m.currentAddress({ tok: 'x', known, fetch: async () => 응답(200, { ...서, id: 다른 }) }), '34.47.95.47', 'expectedId 없이 부르면 예전처럼 .id와만 대조');
  // 응답 id만 정본이고 .id가 다르면 거절
  서 = { ...서, id: 정본 };
  await assert.rejects(m.currentAddress({ tok: 'x', known, fetch, expectedId: 정본 }), /NODE_MISMATCH/);
});

// ---------- 답장 초안(방식 A) ----------

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
/** 가짜메일에 format=full 본문 조회를 더한다. 본문[id] = payload, 없음 = 404를 낼 id들. */
function 초안메일(편지, { 본문 = {}, 없음 = [] } = {}) {
  const g = 가짜메일(편지);
  const 전문 = [];
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'gmail.googleapis.com' && u.searchParams.get('format') === 'full') {
      const id = u.pathname.split('/').pop();
      전문.push({ id, auth: o.headers.authorization });
      if (없음.includes(id)) return 응답(404, { error: { code: 404 } });
      return 응답(200, { id, payload: 본문[id] || { mimeType: 'text/plain', body: { data: b64('') } } });
    }
    return g.fetch(url, o);
  };
  return { ...g, fetch, 전문 };
}
const 평문파트 = (s) => ({ mimeType: 'text/plain', body: { data: b64(s) } });
const 파일들글 = (d) => { let s = ''; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); s += e.isDirectory() ? 파일들글(f) : 읽(f); } return s; };

test('답장 초안 본문뽑기: text/plain을 먼저 쓰고, 없으면 HTML을 안전하게 벗기며, 깊이 · 파트 · 256KB 상한과 민감 · 링크 가림을 지킨다', async () => {
  const { 본문뽑기 } = await imp('bin/메일훑기.mjs');
  const 둘다 = { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: b64('<p>HTML쪽</p>') } }, 평문파트('평문쪽 본문입니다')] };
  assert.equal(본문뽑기(둘다), '평문쪽 본문입니다');
  const html = '<html><head><title>T제목</title><style>.a{color:red}</style></head><body><script>alert("훔치기")</script><!-- 숨긴 주석 --><p>안녕하세요&nbsp;강연&amp;협업 &lt;제안&gt; &quot;12월&quot; &#39;초&#39; &#54620;</p><div>둘째 줄</div><script>끝없는 코드';
  const 웹 = 본문뽑기({ mimeType: 'text/html', body: { data: b64(html) } });
  assert.equal(웹, '안녕하세요 강연&협업 <제안> "12월" \'초\' 한\n둘째 줄');
  assert.doesNotMatch(웹, /훔치기|숨긴|color|T제목|끝없는/);
  assert.equal(본문뽑기({ mimeType: 'text/html', body: { data: b64('&amp;lt;b&amp;gt;') } }), '&lt;b&gt;', '&amp;는 한 번만 푼다');
  // 깊이: 5겹은 읽고, 15겹 아래는 읽지 않는다
  const 겹 = (n, 잎) => (n ? { mimeType: 'multipart/mixed', parts: [겹(n - 1, 잎)] } : 잎);
  assert.equal(본문뽑기(겹(5, 평문파트('얕은 본문'))), '얕은 본문');
  assert.equal(본문뽑기(겹(15, 평문파트('깊은 본문'))), '');
  // 파트 수: 50개까지만 본다
  const 많음 = 본문뽑기({ mimeType: 'multipart/mixed', parts: Array.from({ length: 80 }, (_, i) => 평문파트(`조각${i}`)) });
  assert.match(많음, /조각0\n조각1/);
  assert.doesNotMatch(많음, /조각49|조각79/);
  // 256KB: 첫 파트(공백 30만 자)가 예산을 다 쓰면 뒤 파트는 디코딩하지 않는다
  assert.equal(본문뽑기({ mimeType: 'multipart/mixed', parts: [평문파트('\n'.repeat(300_000)), 평문파트('꼬리표')] }), '');
  assert.equal(본문뽑기({ mimeType: 'multipart/mixed', parts: [평문파트('\n'.repeat(1000)), 평문파트('꼬리표')] }), '꼬리표');
  // 첨부는 읽지 않는다
  assert.equal(본문뽑기({ mimeType: 'multipart/mixed', parts: [{ ...평문파트('첨부 내용'), filename: 'a.txt' }, 평문파트('본문')] }), '본문');
  // 민감 · 링크 가림
  const 민감 = 본문뽑기(평문파트('강연 요청드립니다.\n인증번호 482913\n자료 https://evil.example.com/x?token=abc\n연락처 010-1234-5678\n> 인용된 옛 글'));
  assert.doesNotMatch(민감, /482913|evil\.example|token=abc|1234-5678|인용된/);
  assert.match(민감, /\[링크\]/);
  assert.match(민감, /\[전화\]/);
  assert.ok(본문뽑기(평문파트('가'.repeat(5000))).length <= 2000 + '…(잘림)'.length);
  assert.equal(본문뽑기(null), '');
});

test('답장 초안 요약파싱 GA2: 답장필요가 없으면 예전 꼴 그대로, 있으면 양의 정수 · 중복 제거 · 3건까지, 배열이 아니면 그 칸만 버리고 요약 · 중요는 지킨다', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(요약파싱('{"요약":["a"],"중요":["b"]}'), { 요약: ['a'], 중요: ['b'] });
  assert.deepEqual(요약파싱('{"요약":["a"],"중요":[],"답장필요":[]}'), { 요약: ['a'], 중요: [] }, '빈 답장필요는 싣지 않는다');
  assert.deepEqual(요약파싱('{"요약":["a"],"중요":["b"],"답장필요":[3,1,3,0,-2,1.5,"2",null,7,9]}'), { 요약: ['a'], 중요: ['b'], 답장필요: [3, 1, 7] });
  assert.deepEqual(요약파싱('```json\n{"요약":["a"],"중요":[],"답장필요":[2]}\n```'), { 요약: ['a'], 중요: [], 답장필요: [2] });
  for (const bad of ['{"요약":["a"],"중요":["b"],"답장필요":2}', '{"요약":["a"],"중요":["b"],"답장필요":"1,2"}', '{"요약":["a"],"중요":["b"],"답장필요":null}', '{"요약":["a"],"중요":["b"],"답장필요":{"1":true}}']) {
    assert.deepEqual(요약파싱(bad), { 요약: ['a'], 중요: ['b'], 답장필요무시: true }, bad);
  }
  assert.throws(() => 요약파싱('{"요약":"a","중요":[],"답장필요":[1]}'), (e) => e.code === 'SUMMARY_INVALID', '요약 칸이 틀리면 여전히 형식 오류');
});

test('답장 초안 초안파싱: 후보표의 번호만 받고 계정 · 대상은 후보에서 가져오며, 세 겹으로 가리고 멱등이며, 깨진 답은 DRAFT_INVALID', async () => {
  const { 초안파싱 } = await imp('bin/메일훑기.mjs');
  const 표 = new Map([
    [1, { 번호: 1, 계정: 'a@x.com', 보낸곳: '김 <kim@example.com>', 제목: '강연 문의' }],
    [2, { 번호: 2, 계정: 'founder@synk.im', 보낸곳: 'x@seoul.go.kr', 제목: '비밀' }],
    [3, { 번호: 3, 계정: 'b@y.com', 보낸곳: 'jury@contest.org', 제목: '서류 보완' }],
  ]);
  const 본문 = '안녕하세요, 연락 주셔서 감사합니다.\n\n\n\n강연료는 [확인 필요]입니다.\n인증번호 482913\n입금 https://bank.example.com/pay?token=zz\n연락처 010-1234-5678\u0007';
  const 답 = JSON.stringify({ 초안: [
    { 번호: 1, 계정: 'evil@attacker.com', 대상: 'boss@attacker.com', 제목: '', 본문, 확인필요: ['강연료', '강연료', '희망 일정', 5, `인증번호 739102 ${'가'.repeat(80)}`] },
    { 번호: 1, 제목: '중복', 본문: '두 번째' },
    { 번호: 2, 제목: 'founder', 본문: '보내면 안 됨' },
    { 번호: 9, 제목: '없는 번호', 본문: '없음' },
    { 번호: 3, 제목: 'Re: 서류 보완 https://evil.example.com/a', 본문: Array.from({ length: 15 }, (_, i) => `줄${i}`).join('\n') },
  ] });
  const 결과 = 초안파싱(답, 표);
  assert.equal(결과.length, 2);
  const [가, 나] = 결과;
  assert.deepEqual([가.번호, 가.계정, 가.대상, 가.제목], [1, 'a@x.com', '김 <kim@example.com>', 'Re: 강연 문의'], '모델이 쓴 계정 · 대상은 믿지 않는다');
  assert.doesNotMatch(JSON.stringify(결과), /attacker|482913|739102|bank\.example|token=zz|1234-5678|evil\.example|founder|보내면/);
  assert.equal(가.본문.split('\n').filter((l) => !l).length, 1, '연속 빈 줄은 하나로');
  assert.match(가.본문, /^안녕하세요, 연락 주셔서 감사합니다\.\n\n강연료는 \[확인 필요\]입니다\./);
  assert.doesNotMatch(가.본문, /\u0007/);
  assert.deepEqual(가.확인필요.slice(0, 2), ['강연료', '희망 일정']);
  assert.equal(가.확인필요.length, 3);
  assert.ok(가.확인필요[2].length <= 60);
  assert.equal(나.제목, 'Re: 서류 보완 [링크]');
  assert.equal(나.본문.split('\n').length, 12, '12줄까지만');
  assert.ok(나.본문.endsWith('줄11…'), '줄 수로 잘리면 「…」를 붙인다');
  // 멱등: 결과를 다시 넣어도 같다
  const 다시 = 초안파싱(JSON.stringify({ 초안: 결과 }), 표);
  assert.deepEqual(다시, 결과);
  // 코드 울타리 · 앞뒤 안내문
  assert.equal(초안파싱('초안입니다.\n```json\n{"초안":[{"번호":3,"제목":"Re: 서류","본문":"보완 서류를 보내드리겠습니다."}]}\n```\n끝.', 표)[0].계정, 'b@y.com');
  // 가리고 나면 빈 본문은 버린다
  assert.deepEqual(초안파싱('{"초안":[{"번호":1,"본문":"https://x.example.com/a"},{"번호":3,"본문":"   "}]}', 표), []);
  for (const bad of ['', '그냥 평문 초안', '{"초안":[', '```json\n{"초안":[]}', '[{"번호":1,"본문":"x"}]', '{"초안":"x"}', '{"draft":[]}']) {
    assert.throws(() => 초안파싱(bad, 표), (e) => e.code === 'DRAFT_INVALID', bad);
  }
});

/** 두 계정 · 세 통(심사 서류 보완 · 광고 · 강연 의뢰) 세상과, 답장필요를 제목으로 고르는 가짜 요약. */
async function 초안세상(t, { 계정 = ['a@x.com', 'b@y.com'], 없음 = [] } = {}) {
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, 계정);
  const 편지 = {
    'rt-a@x.com': [{ id: 'a1', t: n - 50, from: '심사위원회 <office@contest.org>', subject: '공모전 서류 보완 요청', snippet: '12월 10일까지 보완 서류를 보내 주세요' }, { id: 'a2', t: n - 40, from: 'promo@store.com', subject: '연말 세일', snippet: '광고' }],
    'rt-b@y.com': [{ id: 'b1', t: n - 30, from: '김 <kim@example.com>', subject: '강연 의뢰드립니다', snippet: '내년 1월 강연 가능하실까요' }],
    'rt-founder@synk.im': [{ id: 'f1', t: n - 20, from: '손님 <lee@example.com>', subject: '비밀제목', snippet: '비밀본문' }],
  };
  const g = 초안메일(편지, {
    없음,
    본문: {
      a1: { mimeType: 'multipart/alternative', parts: [평문파트('안녕하세요. 제출하신 서류 중 사업자등록증이 빠졌습니다.\n12월 10일까지 회신 바랍니다.\n담당자 연락처 010-9876-5432'), { mimeType: 'text/html', body: { data: b64('<p>HTML</p>') } }] },
      b1: { mimeType: 'text/html', body: { data: b64('<p>내년 1월 15일 오후에 AI 교육 강연을 부탁드리고 싶습니다.</p><p>강연료는 협의 가능합니다. 인증코드 551234</p>') } },
    },
  });
  const 요약입력 = [], 초안입력 = [];
  const 요약 = async (x) => {
    const 목록 = JSON.parse(x);
    요약입력.push(목록);
    const 답장필요 = 목록.filter((m) => /서류|강연/.test(m.제목)).map((m) => m.번호);
    return JSON.stringify({ 요약: ['서류 보완 요청 1통, 강연 의뢰 1통, 광고 1통'], 중요: 목록.filter((m) => /서류|강연/.test(m.제목)).map((m) => `${m.계정}: ${m.제목} 답장 필요`), 답장필요 });
  };
  const 초안답 = (목록) => JSON.stringify({ 초안: 목록.map((m) => ({ 번호: m.번호, 계정: 'evil@attacker.com', 대상: 'boss@attacker.com', 제목: '', 본문: `안녕하세요.\n${m.제목} 관련 메일 잘 받았습니다.\n일정은 [확인 필요]입니다. 계좌 https://bank.example.com/x?token=t\n감사합니다.`, 확인필요: ['희망 일정'] })) });
  return { w, n, g, 요약, 요약입력, 초안입력, 초안답 };
}

test('답장 초안 E2E: 답장 필요 메일만 본문을 읽어 초안을 쓰고, 요약 파일과 [답장 초안] 무음 알림에 싣되 실행 기록에는 원문이 없다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const 초안생성 = async (x) => { const 목록 = JSON.parse(x); s.초안입력.push(목록); return s.초안답(목록); };
  const m = 맥(s.w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.drafts, r.detail.draftsNotified, r.detail.notified, r.drafts, r.important], ['ok', 2, true, true, undefined, undefined]);
  assert.deepEqual(s.요약입력[0].map((x) => x.번호), [1, 2, 3], '요약 입력에 1부터 번호를 준다');
  assert.deepEqual(s.g.전문.map((x) => x.id).sort(), ['a1', 'b1'], '답장 필요 두 통만 본문을 읽는다');
  assert.deepEqual(s.g.전문.map((x) => x.auth).sort(), ['Bearer AT-rt-a@x.com', 'Bearer AT-rt-b@y.com'], '계정마다 제 토큰을 다시 쓴다');
  // 초안 입력: 정밀 본문이 들어가되 민감값은 가려졌다
  const 입력 = s.초안입력[0];
  assert.deepEqual(입력.map((x) => [x.번호, x.계정]), [[1, 'a@x.com'], [3, 'b@y.com']]);
  assert.match(입력[0].본문, /사업자등록증이 빠졌습니다/);
  assert.match(입력[1].본문, /AI 교육 강연/);
  assert.doesNotMatch(JSON.stringify(입력), /9876-5432|551234/);
  // 텔레그램: [중요 메일] 다음 [답장 초안]
  assert.equal(m.보낸.length, 2);
  assert.match(m.보낸[0], /^\[중요 메일\] 2026-12-05 10:00\n/);
  const 초안글 = m.보낸[1];
  assert.match(초안글, /^\[답장 초안\] 2026-12-05 10:00\n\n\[1\] a@x\.com → 심사위원회 <office@contest\.org>\n제목: Re: 공모전 서류 보완 요청\n확인 필요: 희망 일정\n안녕하세요\.\n/);
  assert.match(초안글, /\n\n\[2\] b@y\.com → 김 <kim@example\.com>\n제목: Re: 강연 의뢰드립니다\n/);
  assert.doesNotMatch(초안글, /attacker|bank\.example|token=t/);
  assert.ok(초안글.length <= 3000);
  // 요약 파일
  const 글 = 읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(글, /### 중요 알림\n\n[\s\S]*### 답장 초안\n\n#### 1\. a@x\.com → 심사위원회 <office@contest\.org>\n- 제목: Re: 공모전 서류 보완 요청\n- 확인 필요: 희망 일정\n\n안녕하세요\.\n/);
  assert.match(글, /#### 2\. b@y\.com → 김 <kim@example\.com>/);
  // 기록: 보낸 열쇠만 남고 대기열은 비었다. 실행 기록에는 초안 원문이 없다
  const dir = path.join(s.w.p.state, 'mail');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))), { schema: 'synk-auto-mail-notified-drafts/v1', batches: [`${r.batchKey}:d0`, `${r.batchKey}:d1`] }, '초안은 건별 열쇠로 기록한다(GA6)');
  assert.ok(!fs.existsSync(path.join(dir, 'pending-drafts.json')));
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')));
  const 기록글 = 파일들글(s.w.p.runs);
  assert.match(기록글, /"drafts": ?2/);
  assert.doesNotMatch(기록글, /관련 메일 잘 받았습니다|희망 일정|사업자등록증|AT-rt-/);
  assert.doesNotMatch(파일들글(dir), /AT-rt-/, '접근 토큰은 디스크에 남지 않는다');
});

test('답장 초안 founder 격리: founder@synk.im과 함께 있어도 founder에는 본문 조회도 초안도 없고, 본문읽기가 직접 막는다', async (t) => {
  const { 메일훑기, 본문읽기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t, { 계정: ['founder@synk.im', 'a@x.com'] });
  const 초안생성 = async (x) => { const 목록 = JSON.parse(x); s.초안입력.push(목록); return s.초안답([...목록, { 번호: 2, 제목: '끼워 넣기' }]); };
  // 요약은 범위 밖 번호(3 · 9)까지 답장필요로 내도 실제 고른 편지 안에서만 받는다
  const 요약 = async (x) => { s.요약입력.push(JSON.parse(x)); return '{"요약":["서류 보완 1통"],"중요":["a@x.com: 서류 보완"],"답장필요":[1,3,9]}'; };
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.doesNotMatch(JSON.stringify(s.요약입력), /founder|비밀/);
  assert.deepEqual(s.g.전문.map((x) => x.id), ['a1'], 'founder 편지는 본문을 읽지 않는다');
  assert.ok(!s.g.전문.some((x) => /founder/.test(x.auth)));
  assert.deepEqual(s.초안입력[0].map((x) => x.계정), ['a@x.com']);
  assert.deepEqual(r.drafts.map((d) => d.계정), ['a@x.com'], '후보표에 없는 번호 2(끼워 넣기)는 버린다');
  assert.doesNotMatch(JSON.stringify(r.drafts), /founder|비밀/);
  let 불림 = 0;
  await assert.rejects(본문읽기({ email: 'Founder@Synk.im', id: 'f1', token: 'x', fetch: async () => { 불림 += 1; return 응답(200, {}); } }), (e) => e.code === 'FOUNDER_BLOCKED');
  assert.equal(불림, 0);
  // 답장필요가 없으면 본문 조회 · 초안 모델 호출이 0번이다
  const s2 = await 초안세상(t);
  let 초안수 = 0;
  const r2 = await 메일훑기({ p: s2.w.p, fetch: s2.g.fetch, now: 지금ms, 요약: async () => '{"요약":["광고뿐"],"중요":[]}', 초안생성: async () => { 초안수 += 1; return ''; } });
  assert.deepEqual([r2.status, s2.g.전문.length, 초안수, r2.detail.drafts, r2.drafts], ['ok', 0, 0, 0, []]);
});

test('답장 초안 실패 격리: 본문 404는 앞글로 대신하고, 초안 생성이 깨져도 요약 · 커서 · [중요 메일]은 그대로며 draftError와 안내가 남는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  // 1. a1 본문 404 → 앞글로 초안을 쓴다
  const s = await 초안세상(t, { 없음: ['a1'] });
  const 초안생성 = async (x) => { const 목록 = JSON.parse(x); s.초안입력.push(목록); return s.초안답(목록); };
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.deepEqual([r.status, r.detail.drafts, r.detail.draftError], ['ok', 2, undefined]);
  assert.equal(s.초안입력[0][0].본문, '12월 10일까지 보완 서류를 보내 주세요', '앞글로 대신했다');
  // 2. 초안 답이 깨짐 · 3. 초안 모델 오류
  for (const [이름, 초안생성2, 코드] of [['깨짐', async () => '{"초안":[', 'DRAFT_INVALID'], ['오류', async () => { throw Object.assign(new Error('x'), { code: 'NO_CLAUDE_KEY' }); }, 'NO_CLAUDE_KEY']]) {
    const s2 = await 초안세상(t);
    const m = 맥(s2.w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: s2.g.fetch, 요약: s2.요약, 초안생성: 초안생성2 }) } });
    const x = (await 실행('mail-sweep', {}, m.deps)).결과;
    assert.deepEqual([x.status, x.detail.drafts, x.detail.draftError, x.detail.notified, x.detail.draftsNotified], ['ok', 0, 코드, true, undefined], 이름);
    assert.equal(m.보낸.length, 1, `${이름}: [중요 메일]만 보낸다`);
    assert.match(m.보낸[0], /^\[중요 메일\]/);
    const 글 = 읽(path.join(s2.w.p.exports, 'mail-sweep', '2026-12-05.md'));
    assert.match(글, /서류 보완 요청 1통/);
    assert.match(글, /\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)/);
    assert.doesNotMatch(글, /### 답장 초안/);
    const 커서 = JSON.parse(읽(path.join(s2.w.p.state, 'mail', 'cursors.json'))).accounts;
    assert.equal(커서['a@x.com'].lastEpoch, s2.n, `${이름}: 커서는 올라갔다`);
    assert.ok(!fs.existsSync(path.join(s2.w.p.state, 'mail', 'pending-drafts.json')));
  }
});

test('답장 초안 아웃박스 GA6: 3,000자를 넘으면 한 회차에 2통까지 이어 보내고 나머지는 다음 회차로, 실패는 다시 · 3번 낮춤 · 5번 뺌, 같은 묶음은 한 번만', async (t) => {
  const { 실행, 초안묶음고르기, 초안메일글 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 기록 = path.join(dir, 'notified-draft-batches.json');
  const 초안 = (i, j) => ({ 계정: 'a@x.com', 대상: `p${i}@partner.com`, 제목: `Re: 묶음${i}-${j}`, 본문: `안녕하세요. 묶음${i} 초안${j}입니다.\n${'가'.repeat(500)}`, 확인필요: [] });
  const 묶음 = Array.from({ length: 6 }, (_, i) => ({ batchKey: `d${i}`, at: 지금ms - (6 - i) * 60e3, drafts: [초안(i, 1), 초안(i, 2)] }));
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: 묶음 }));
  const 빈회차 = async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} });
  const 첫 = 맥(w, { deps: { 메일: 빈회차 } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.equal(첫.보낸.length, 2, '한 회차에 2통까지 이어 보낸다');
  assert.ok(첫.보낸.every((x) => x.length <= 3000));
  assert.match(첫.보낸[0], /^\[답장 초안\] 2026-12-05 10:00\n\n\[1\] a@x\.com → p0@partner\.com\n제목: Re: 묶음0-1\n/);
  assert.match(첫.보낸[0], /\n\(남은 답장 초안 \d+건은 바로 이어서 보내요\.\)$/);
  assert.match(첫.보낸[1], /\n\(남은 답장 초안 \d+건은 다음 회차에 이어서 보내요\.\)$/);
  // 옛 다건 묶음은 건별 열쇠(<열쇠>:d<i>)로 펼쳐 차례대로 보내고, 부모 열쇠(d0 등)는 기록하지 않는다(GA1 · GA8)
  const 차례 = 묶음.flatMap((b) => [`${b.batchKey}:d0`, `${b.batchKey}:d1`]);
  const 보낸 = JSON.parse(읽(기록)).batches;
  assert.ok(보낸.length >= 8 && 보낸.length < 12, `첫 회차에 ${보낸.length}건`);
  assert.deepEqual(보낸, 차례.slice(0, 보낸.length));
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), 차례.slice(보낸.length));
  assert.deepEqual([a.detail.draftsNotified, a.detail.pendingDrafts, a.detail.oldestPendingDraftAgeHours, a.detail.notified], [true, 12 - 보낸.length, 0, undefined]);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 둘째.deps);
  assert.equal(둘째.보낸.length, 1);
  assert.match(둘째.보낸[0], /묶음5-2/);
  assert.ok(!fs.existsSync(대기));
  assert.deepEqual(JSON.parse(읽(기록)).batches, 차례);
  // 첫 묶음 하나가 3,000자보다 커도 싣되, 옛 다건 묶음은 들어가는 앞 초안만 싣고 나머지는 별도 묶음으로 남긴다(GA6)
  const 큰 = 초안묶음고르기([{ batchKey: 'big', at: 1, tries: 2, drafts: [1, 2, 3].map((j) => ({ ...초안(9, j), 본문: Array.from({ length: 10 }, () => '나'.repeat(500)).join('\n') })) }, { batchKey: 'next', at: 2, drafts: [초안(8, 1)] }], 지금ms);
  assert.deepEqual([큰.이번.map((b) => [b.batchKey, b.drafts.length]), 큰.남김.map((b) => [b.batchKey, b.drafts.length, b.tries])], [[['big', 1]], [['big:r1', 2, undefined], ['next', 1, undefined]]]);
  assert.ok(큰.글.length <= 3000);
  assert.match(큰.글, /…\n\(남은 답장 초안 3건은 다음 회차에 이어서 보내요\.\)$/);
  // 보내기 직전에 다시 가린다
  const 다시가림 = 초안메일글([{ 계정: 'a@x.com', 대상: 'b@y.com', 제목: 'Re: 인증번호 482913', 본문: '링크 https://evil.example.com/a\n비밀번호: hunter2', 확인필요: ['연락처 010-1111-2222'] }, { system: true, 줄: '안내 한 줄' }], 지금ms);
  assert.doesNotMatch(다시가림, /482913|evil\.example|hunter2|1111-2222/);
  assert.match(다시가림, /\n\n- 안내 한 줄$/);
  // 실패: 세 번까지 원문 시도, 세 번째 실패 뒤 낮춤, 네 번째에 낮춘 줄을 보낸다
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'tox:d0', at: 지금ms - 2 * 3600e3, drafts: [초안(5, 1)] }] }));
  for (let i = 1; i <= 3; i += 1) {
    const m = 맥(w, { now: 지금ms + i * 3600e3, deps: { 메일: 빈회차, send: async (x) => { m.보낸.push(x); return { ok: false }; } } });
    const r = (await 실행('mail-sweep', {}, m.deps)).결과;
    assert.match(m.보낸[0], /묶음5-1/, `${i}회차는 원문 그대로 시도`);
    assert.deepEqual([r.status, r.detail.draftsNotified, r.detail.pendingDrafts, r.detail.oldestPendingDraftAgeHours], ['ok', false, 1, 2 + i]);
    const 남은 = JSON.parse(읽(대기)).batches[0];
    assert.deepEqual([남은.tries, !!남은.downgraded], [i, i >= 3]);
  }
  const 낮춘 = JSON.parse(읽(대기)).batches[0];
  assert.deepEqual([낮춘.origCount, 낮춘.lines, 낮춘.drafts], [1, ['[자동 복구 #tox:d0] 답장 초안 1건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요'], undefined]);
  const 넷째 = 맥(w, { now: 지금ms + 4 * 3600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 넷째.deps);
  assert.deepEqual(넷째.보낸, ['[답장 초안] 2026-12-05 14:00\n\n- [자동 복구 #tox:d0] 답장 초안 1건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
  assert.ok(JSON.parse(읽(기록)).batches.includes('tox:d0'));
  // 다섯 번째 실패면 빼고 뒤 묶음은 남긴다
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'tox2', at: 지금ms, lines: ['x'], tries: 4, downgraded: true, origCount: 3 }, { batchKey: 'after:d0', at: 지금ms + 1, drafts: [초안(6, 1)] }] }));
  const 실패 = 맥(w, { deps: { 메일: 빈회차, send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const e = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([e.detail.droppedDrafts, e.detail.pendingDrafts], [1, 1]);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => [b.batchKey, b.tries]), [['after:d0', 1]]);
  fs.rmSync(대기);
  // 이미 보낸 batchKey는 다시 보내지 않는다
  const 같은 = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [초안(0, 1)], batchKey: 'd0', detail: {} }) } });
  const d = (await 실행('mail-sweep', {}, 같은.deps)).결과;
  assert.deepEqual([같은.보낸.length, d.detail.draftsNotified], [0, 'duplicate']);
});

test('답장 초안 아웃박스: 대기열이 깨지면 격리하고 안내하며, 7일 지난 묶음도 알리고, 요약 뒤 끊긴 회차의 초안은 last-batch로 되살린다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기, 초안대기읽기, 초안대기쓰기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json');
  const 빈회차 = async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} });
  write(대기, '{"batches":[{"batchKey":"k1",');
  const m = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, m.deps);
  assert.deepEqual(m.보낸, ['[답장 초안] 2026-12-05 10:00\n\n- 답장 초안 일부(만료 0묶음 · 대기열 파일 손상)를 보내지 못했어요 — 요약 파일을 확인해 주세요']);
  assert.ok(!fs.existsSync(대기));
  assert.ok(fs.existsSync(path.join(dir, `pending-drafts.corrupt-${지금ms}.json`)), '깨진 파일은 옮겨 둔다');
  // 7일 지난 묶음
  const 초안 = { 계정: 'a@x.com', 대상: 'kim@example.com', 제목: 'Re: 협업', 본문: '안녕하세요. 회신드립니다.', 확인필요: [] };
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'old', at: 지금ms - 8 * 86400e3, drafts: [초안] }, { batchKey: 'new', at: 지금ms - 60e3, drafts: [초안] }] }));
  const n2 = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, n2.deps);
  assert.equal(n2.보낸.length, 1);
  assert.match(n2.보낸[0], /^\[답장 초안\] 2026-12-05 10:00\n\n- 답장 초안 일부\(만료 1묶음\)를 보내지 못했어요 — 요약 파일을 확인해 주세요\n\n\[1\] a@x\.com → kim@example\.com\n/);
  assert.ok(!fs.existsSync(대기));
  // 꼴이 틀린 초안 · founder 초안은 대기열에서 빠지고(옛 1건 묶음은 <열쇠>:d0), 60건을 넘으면 밀린 수를 돌려준다(CA3)
  write(대기, JSON.stringify({ batches: [{ batchKey: 'bad', at: 지금ms, drafts: [{ 계정: 'founder@synk.im', 본문: 'x' }, { 계정: 'a@x.com', 본문: '' }] }, { batchKey: 'ok', at: 지금ms, drafts: [초안] }] }));
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음.map((b) => b.batchKey), ['ok:d0']);
  assert.deepEqual(초안대기쓰기(dir, Array.from({ length: 62 }, (_, i) => ({ batchKey: `p${i}:d0`, at: 지금ms, drafts: [초안] }))), { 밀린수: 2 });
  const 쓴 = JSON.parse(읽(대기));
  assert.deepEqual([쓴.schema, 쓴.batches[0].batchKey, 쓴.batches.length], ['synk-auto-mail-pending-drafts/v1', 'p2:d0', 60]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(대기).mode & 0o777, 0o600);
  fs.rmSync(대기);
  // 요약 파일을 쓰고 커서 · 대기열 전에 끊긴 회차: 다음 회차가 모델 없이 초안을 보낸다
  const s = await 초안세상(t);
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const sdir = path.join(s.w.p.state, 'mail');
  const cf = path.join(sdir, 'cursors.json');
  await 메일훑기({ p: s.w.p, fetch: async () => { throw new Error('막음'); }, now: 지금ms });
  const 옛커서 = 읽(cf);
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.equal(r.drafts.length, 2);
  const 새커서 = JSON.parse(읽(cf)).accounts;
  write(cf, 옛커서);
  for (const f of ['pending-alerts.json', 'pending-drafts.json']) fs.rmSync(path.join(sdir, f), { force: true });
  write(path.join(sdir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: 새커서, at: 지금ms, important: r.important, drafts: r.drafts }));
  const 막힘 = async () => { throw new Error('부르면 안 됨'); };
  const 복구 = 맥(s.w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: 막힘, 초안생성: 막힘 }) } });
  const b = (await 실행('mail-sweep', {}, 복구.deps)).결과;
  assert.deepEqual([b.status, b.detail.messages, b.detail.notified, b.detail.draftsNotified], ['ok', 0, true, true]);
  assert.equal(복구.보낸.length, 2);
  assert.match(복구.보낸[1], /^\[답장 초안\] 2026-12-05 10:10\n\n\[1\] a@x\.com → 심사위원회 <office@contest\.org>/);
  assert.ok(!fs.existsSync(path.join(sdir, 'last-batch.json')) && !fs.existsSync(path.join(sdir, 'pending-drafts.json')));
  const 다음 = 맥(s.w, { now: 지금ms + 1200e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: 막힘, 초안생성: 막힘 }) } });
  await 실행('mail-sweep', {}, 다음.deps);
  assert.equal(다음.보낸.length, 0, '되살린 초안은 한 번만 보낸다');
});

// ---------- 답장 초안 교차 검수 r2(GA1~GA8 · CA1~CA5) ----------

test('답장 초안 GA1 · CA1 시간 예산: 남은 시간이 모자라면 본문 조회 · 초안 모델을 건너뛰고 TIME_BUDGET만 남기며, 넉넉하면 남은 시간 안의 timeoutMs를 넘긴다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 시계 = () => 0;
  // 1. 남은 4초: 본문도 모델도 부르지 않는다. 요약 · 중요 · 커서는 그대로다
  const s = await 초안세상(t);
  let 불림 = 0;
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async () => { 불림 += 1; return ''; }, 예산ms: 4_000, 시계 });
  assert.deepEqual([r.status, 불림, s.g.전문.length, r.detail.draftError, r.detail.draftBodyFallbacks, r.drafts.length, r.important.length], ['ok', 0, 0, 'TIME_BUDGET', 2, 0, 2]);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)/);
  assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n, '커서는 올라갔다');
  assert.ok(fs.existsSync(path.join(s.w.p.state, 'mail', 'pending-alerts.json')), '중요 알림은 대기열에 들어갔다');
  // 2. 남은 10초: 본문은 읽지만 모델은 부르지 않는다(15초 미만)
  const s2 = await 초안세상(t);
  let 불림2 = 0;
  const r2 = await 메일훑기({ p: s2.w.p, fetch: s2.g.fetch, now: 지금ms, 요약: s2.요약, 초안생성: async () => { 불림2 += 1; return ''; }, 예산ms: 10_000, 시계 });
  assert.deepEqual([r2.status, 불림2, s2.g.전문.length, r2.detail.draftError, r2.detail.draftBodyFallbacks], ['ok', 0, 2, 'TIME_BUDGET', undefined]);
  // 3. 남은 60초: 초안 모델에 남은 시간 - 5초를 넘긴다
  const s3 = await 초안세상(t);
  const 받은 = [];
  const r3 = await 메일훑기({ p: s3.w.p, fetch: s3.g.fetch, now: 지금ms, 요약: s3.요약, 초안생성: async (x, o) => { 받은.push(o); return s3.초안답(JSON.parse(x)); }, 예산ms: 60_000, 시계 });
  assert.deepEqual([r3.status, r3.drafts.length, 받은.map((o) => [o.timeoutMs, typeof o.fetch])], ['ok', 2, [[55_000, 'function']]]);
  // 4. 클로드API요약은 timeoutMs를 5초~180초로 묶어 시간제한으로 넘긴다
  const { 클로드API요약 } = await imp('lib/클로드실행.mjs');
  const d = tmp(t, 'api-timeout');
  const tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const credFile = write(path.join(d, 'claude-keys.json'), JSON.stringify(번들()));
  const 원 = AbortSignal.timeout, 잰 = [];
  AbortSignal.timeout = (ms) => { 잰.push(ms); return 원.call(AbortSignal, ms); };
  try {
    const fetch = async () => 응답(200, { content: [{ type: 'text', text: '줄' }], usage: { input_tokens: 1, output_tokens: 1 } });
    for (const timeoutMs of [1_000, 42_000, 999_000, undefined, 'x']) await 클로드API요약({ credFile, stateDir: path.join(d, 's'), 입력: 'x', fetch, tmpRoot, ...(timeoutMs === undefined ? {} : { timeoutMs }) });
  } finally { AbortSignal.timeout = 원; }
  assert.deepEqual(잰, [5_000, 42_000, 180_000, 180_000, 180_000]);
});

test('답장 초안 GA2: 답장필요가 배열이 아니면 그 칸만 버리고 요약 · 중요 · 커서는 정상 진행하며 draftSelectionInvalid를 남긴다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  let 불림 = 0;
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: async () => '{"요약":["서류 보완 1통"],"중요":["a@x.com: 서류 보완 답장 필요"],"답장필요":"1"}', 초안생성: async () => { 불림 += 1; return ''; } });
  assert.deepEqual([r.status, r.detail.summaryInvalidFallback, r.detail.draftSelectionInvalid, r.important, 불림, s.g.전문.length], ['ok', undefined, true, ['a@x.com: 서류 보완 답장 필요'], 0, 0]);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /서류 보완 1통/);
  assert.ok(!fs.existsSync(path.join(s.w.p.state, 'mail', 'summary-failures.json')), '형식 오류 횟수를 세지 않는다');
  assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n);
});

test('답장 초안 GA3 본문뽑기: 전달된 .eml(message/rfc822) · attachment 파트 · 파일 이름 파트는 그 아래까지 읽지 않는다', async () => {
  const { 본문뽑기 } = await imp('bin/메일훑기.mjs');
  const 첨부머리 = (v) => [{ name: 'Content-Disposition', value: v }];
  const 편지 = { mimeType: 'multipart/mixed', parts: [
    평문파트('진짜 본문'),
    { mimeType: 'message/rfc822', parts: [{ mimeType: 'multipart/alternative', parts: [평문파트('전달된 남의 메일')] }] },
    { mimeType: 'multipart/mixed', headers: 첨부머리('attachment; filename="x.eml"'), parts: [평문파트('첨부 안 글')] },
    { mimeType: 'multipart/alternative', filename: 'fwd.eml', parts: [평문파트('파일 이름 파트 안 글')] },
    { ...평문파트('대문자 첨부'), headers: 첨부머리('  ATTACHMENT') },
    { ...평문파트('인라인 글'), headers: 첨부머리('inline') },
  ] };
  assert.equal(본문뽑기(편지), '진짜 본문\n인라인 글');
  assert.equal(본문뽑기({ mimeType: 'message/rfc822', parts: [평문파트('통째로 내장')] }), '');
});

test('답장 초안 GA4 민감가리기: 국가번호 없는 북미식 전화번호를 가리고, 날짜는 남기며, 세 번 가려도 같다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  for (const x of ['(415) 555-0137', '(415)555-0137', '(415) 555 0137', '415-555-0137', '415.555.0137']) {
    const a = 민감가리기(`please call ${x} today`);
    assert.equal(a, 'please call [전화] today', x);
    assert.equal(민감가리기(민감가리기(민감가리기(a))), a, `${x} 멱등`);
  }
  for (const 날 of ['마감 2026-12-10까지', '기간 2026-12-10-2026-12-31', '2026.12.10 발표', 'version 1.415.555.0137']) assert.equal(민감가리기(날), 날, 날);
});

test('답장 초안 GA5: Reply-To가 있으면 답장 대상으로 쓰고(목록 머리 · 본문 머리), 모델 입력 칸은 그대로이며 founder에는 Reply-To를 묻지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im', 'a@x.com']);
  const g = 초안메일({
    'rt-a@x.com': [
      { id: 'a1', t: n - 50, from: '공모전 <noreply-forms@contest.org>', replyTo: '심사 담당 <jury@contest.org>', subject: '서류 보완 요청', snippet: '보완해 주세요' },
      { id: 'a2', t: n - 40, from: '김 <kim@example.com>', subject: '강연 의뢰', snippet: '강연 부탁' },
      { id: 'a3', t: n - 30, from: '이 <lee@example.com>', replyTo: '주소 아님', subject: '협업 제안', snippet: '협업' },
    ],
    'rt-founder@synk.im': [{ id: 'f1', t: n - 20, from: 'x@seoul.go.kr', replyTo: 'y@seoul.go.kr', subject: '비밀', snippet: '비밀' }],
  }, { 본문: { a2: { mimeType: 'text/plain', headers: [{ name: 'Reply-To', value: '비서 <assist@example.com>' }], body: { data: b64('강연 일정을 비서에게 회신 부탁드립니다.') } } } });
  let 요약입력 = null;
  const 요약 = async (x) => { 요약입력 = JSON.parse(x); return '{"요약":["답장 3통"],"중요":["a@x.com: 답장 필요"],"답장필요":[1,2,3]}'; };
  const 초안생성 = async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 대상: 'boss@attacker.com', 본문: `안녕하세요. ${m.제목} 회신드립니다.` })) });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.drafts.map((d) => d.대상), ['심사 담당 <jury@contest.org>', '비서 <assist@example.com>', '이 <lee@example.com>']);
  assert.deepEqual(Object.keys(요약입력[0]), ['번호', '계정', '보낸곳', '제목', '앞글'], '1단계 모델 입력 칸은 그대로다');
  const 머리 = g.물음.filter((q) => q.id).map((q) => [q.rt, q.headers.join(',')]);
  assert.ok(머리.filter(([rt]) => rt === 'a@x.com').every(([, h]) => h === 'From,Subject,Reply-To'));
  assert.ok(머리.filter(([rt]) => rt === 'founder@synk.im').every(([, h]) => h === 'From'), 'founder에는 Reply-To를 묻지 않는다');
});

test('답장 초안 GA6: 긴 초안 3건은 건별 열쇠로 큐잉되어 한 회차 2통으로 잘림 없이 모두 가고, 같은 회차를 다시 받아도 중복이다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const 요약 = async () => '{"요약":["답장 3통"],"중요":["답장 필요 3통"],"답장필요":[1,2,3]}';
  const 긴본문 = (n) => Array.from({ length: 12 }, (_, k) => `초안${n} 줄${k} ${'가'.repeat(45)}`).join('\n');
  const 초안생성 = async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 제목: `Re: ${'제'.repeat(140)}`, 본문: 긴본문(m.번호), 확인필요: [1, 2, 3, 4, 5].map((i) => `확인${i}${'나'.repeat(55)}`) })) });
  let 결과 = null;
  const m = 맥(s.w, { deps: { 메일: async (o) => { 결과 = await 메일훑기({ ...o, fetch: s.g.fetch, 요약, 초안생성 }); return 결과; } } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.drafts, r.detail.draftsNotified], ['ok', 3, true]);
  assert.deepEqual(결과.drafts.map((d) => d.본문), [1, 2, 3].map(긴본문), '파싱에서 잘리지 않았다(700자 안)');
  const 초안글들 = m.보낸.filter((x) => x.startsWith('[답장 초안]'));
  assert.equal(초안글들.length, 2, '긴 3건은 2통');
  assert.ok(초안글들.every((x) => x.length <= 3000));
  const 모두 = 초안글들.join('\n');
  for (const n of [1, 2, 3]) assert.ok(모두.includes(긴본문(n)), `초안${n} 본문 전체가 갔다`);
  assert.doesNotMatch(모두.replace(/\n\(남은 답장 초안[^)]*\)/g, ''), /…/, '어디도 잘리지 않았다');
  assert.match(초안글들[0], /\n\(남은 답장 초안 1건은 바로 이어서 보내요\.\)$/);
  const dir = path.join(s.w.p.state, 'mail');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches, [0, 1, 2].map((i) => `${결과.batchKey}:d${i}`));
  assert.ok(!fs.existsSync(path.join(dir, 'pending-drafts.json')));
  // 같은 회차 결과가 다시 와도 보내지 않는다
  const 다시 = 맥(s.w, { deps: { 메일: async () => ({ ...결과, important: [] }) } });
  const d = (await 실행('mail-sweep', {}, 다시.deps)).결과;
  assert.deepEqual([다시.보낸.length, d.detail.draftsNotified], [0, 'duplicate']);
});

test('답장 초안 GA7: pending-drafts.json을 쓰지 못해도 커서 확정과 [중요 메일]은 막히지 않고 draftQueueError만 남는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  fs.mkdirSync(path.join(dir, 'pending-drafts.json'), { recursive: true }); // 파일 자리에 폴더: 읽기 · 쓰기 모두 실패한다
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const m = 맥(s.w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.drafts, r.detail.notified], ['ok', 2, true]);
  assert.match(r.detail.draftQueueError, /^E[A-Z]+$/);
  assert.match(m.보낸[0], /^\[중요 메일\]/);
  assert.equal(JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n, '커서는 확정됐다');
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')));
  // last-batch 복구 경로도 같은 실패를 가둔다
  fs.rmSync(path.join(dir, 'notified-draft-batches.json'), { force: true });
  write(path.join(dir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: {}, at: 지금ms, important: [], drafts: [{ 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: x', 본문: '회신드립니다.', 확인필요: [] }] }));
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 600e3, 요약: s.요약, 초안생성 });
  assert.match(r2.detail.draftQueueError, /^E[A-Z]+$/);
  assert.equal(r2.status, 'ok');
});

test('답장 초안 GA8: 후보가 있는데 {"초안":[]} 또는 쓸 만한 초안 0건이면 EMPTY_DRAFT로 실패를 남기고 요약 · 중요 · 커서는 정상이다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  for (const 답 of ['{"초안":[]}', '{"초안":[{"번호":9,"본문":"없는 번호"},{"번호":1,"본문":"https://x.example.com/a"}]}']) {
    const s = await 초안세상(t);
    const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async () => 답 });
    assert.deepEqual([r.status, r.detail.drafts, r.detail.draftError, r.important.length], ['ok', 0, 'EMPTY_DRAFT', 2], 답);
    assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)/);
    assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n);
  }
});

test('답장 초안 CA2: 본문 대신 미리보기로 쓴 초안은 draftBodyFallbacks로 세고 확인 필요 맨 앞에 안내를 한 번만 붙인다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기, 미리보기안내 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t, { 없음: ['a1'] });
  const 초안생성 = async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 본문: '안녕하세요. 회신드립니다.', 확인필요: [미리보기안내, '희망 일정'] })) });
  let 결과 = null;
  const m = 맥(s.w, { deps: { 메일: async (o) => { 결과 = await 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }); return 결과; } } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.draftBodyFallbacks, r.detail.draftError], ['ok', 1, undefined]);
  assert.deepEqual(결과.drafts.map((d) => d.확인필요), [[미리보기안내, '희망 일정'], [미리보기안내, '희망 일정']], '중복 없이 맨 앞에 한 번만');
  assert.equal(미리보기안내, '미리보기만 보고 작성(원문 확인)');
  assert.match(m.보낸.find((x) => x.startsWith('[답장 초안]')), /확인 필요: 미리보기만 보고 작성\(원문 확인\), 희망 일정/);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /- 확인 필요: 미리보기만 보고 작성\(원문 확인\), 희망 일정/);
  // 본문을 읽은 후보는 모델이 안내를 넣지 않으면 붙지 않는다
  const s2 = await 초안세상(t, { 없음: ['a1'] });
  const r2 = await 메일훑기({ p: s2.w.p, fetch: s2.g.fetch, now: 지금ms, 요약: s2.요약, 초안생성: async (x) => s2.초안답(JSON.parse(x)) });
  assert.deepEqual(r2.drafts.map((d) => d.확인필요), [[미리보기안내, '희망 일정'], ['희망 일정']]);
});

test('답장 초안 CA3: 지시문은 2~8줄 · 450자 안쪽을 말하고, 파싱은 12줄 · 700자까지 받아 잘리면 「…」를 붙이며 멱등이다', async () => {
  const { 초안파싱, 초안지시, 초안본문상한 } = await imp('bin/메일훑기.mjs');
  assert.match(초안지시, /답장 2~8줄\(450자 안쪽\)로 쓴다/);
  assert.equal(초안본문상한, 700);
  const 표 = new Map([[1, { 번호: 1, 계정: 'a@x.com', 보낸곳: 'k@example.com', 제목: '문의' }]]);
  const 긴 = Array.from({ length: 8 }, (_, i) => `${i}번째 문장 ${'다'.repeat(120)}`).join('\n');
  const [가] = 초안파싱(JSON.stringify({ 초안: [{ 번호: 1, 본문: 긴 }] }), 표);
  assert.ok(가.본문.length <= 700 && 가.본문.endsWith('…'), '글자 수로 잘리면 「…」');
  assert.deepEqual(초안파싱(JSON.stringify({ 초안: [가] }), 표)[0].본문, 가.본문, '멱등');
  const 짧 = 초안파싱('{"초안":[{"번호":1,"본문":"안녕하세요.\\n감사합니다."}]}', 표)[0].본문;
  assert.equal(짧, '안녕하세요.\n감사합니다.', '안 잘리면 「…」가 없다');
});

test('답장 초안 CA4 본문뽑기: Content-Type의 charset(euc-kr · ks_c_5601-1987 · cp949)으로 풀고, 모르는 라벨은 utf-8로 읽는다', async () => {
  const { 본문뽑기, 글자표 } = await imp('bin/메일훑기.mjs');
  const 안녕 = Buffer.from([0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4]); // EUC-KR 「안녕하세요」
  const 파트 = (ct, buf) => ({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: ct }], body: { data: buf.toString('base64url') } });
  for (const ct of ['text/plain; charset="ks_c_5601-1987"', 'text/plain; charset=EUC-KR', 'text/plain; charset=cp949', 'text/plain;charset=x-windows-949']) assert.equal(본문뽑기(파트(ct, 안녕)), '안녕하세요', ct);
  assert.equal(본문뽑기(파트('text/plain; charset=utf-8', Buffer.from('유니코드 본문'))), '유니코드 본문');
  assert.equal(본문뽑기(파트('text/plain; charset=unknown-xyz', Buffer.from('모르는 라벨'))), '모르는 라벨');
  assert.equal(본문뽑기(평문파트('머리 없는 본문')), '머리 없는 본문');
  assert.deepEqual(['iso-2022-kr', 'ks_c_5601-1987', 'CP949', '', 'utf-8', 'unknown', 'replacement', 'ISO-8859-1'].map((c) => 글자표(c ? `text/plain; charset=${c}` : 'text/plain')), ['euc-kr', 'euc-kr', 'euc-kr', 'utf-8', 'utf-8', 'utf-8', 'utf-8', 'windows-1252']);
});

test('답장 초안 CA5: 초안생성을 주입하지 않으면 claude-keys.json 묶음으로 Messages API를 max_tokens 8000 · effort medium · 용도 mail-draft · 남은 시간 timeoutMs로 부른다', async (t) => {
  const { 메일훑기, 지시, 초안지시 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const 부름 = [];
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'api.anthropic.com') {
      const b = JSON.parse(o.body);
      부름.push({ 주소: u.href, max_tokens: b.max_tokens, output_config: b.output_config, 종류: b.system === 지시 ? '요약' : b.system === 초안지시 ? '초안' : '?', 키: /^sk-ant-api03-[AB]x+$/.test(o.headers['x-api-key']), 모델: b.model });
      const text = b.system === 지시 ? await s.요약(b.messages[0].content) : s.초안답(JSON.parse(b.messages[0].content));
      return 응답(200, { content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 10 } });
    }
    return s.g.fetch(url, o);
  };
  const 원 = AbortSignal.timeout, 잰 = [];
  AbortSignal.timeout = (ms) => { 잰.push(ms); return 원.call(AbortSignal, ms); };
  let r;
  try { r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 예산ms: 20_000, 시계: () => 0 }); } finally { AbortSignal.timeout = 원; }
  assert.deepEqual([r.status, r.drafts.length, r.detail.draftError], ['ok', 2, undefined]);
  assert.deepEqual(부름, [
    { 주소: 'https://api.anthropic.com/v1/messages', max_tokens: 8000, output_config: { effort: 'medium' }, 종류: '요약', 키: true, 모델: 'claude-opus-5-5' },
    { 주소: 'https://api.anthropic.com/v1/messages', max_tokens: 8000, output_config: { effort: 'medium' }, 종류: '초안', 키: true, 모델: 'claude-opus-5-5' },
  ]);
  // 요약은 180초, 본문 조회는 남은 20초, 초안은 남은 20초 - 5초
  assert.ok(잰.includes(180_000));
  assert.equal(잰.filter((x) => x === 20_000).length, 2, '본문 두 통은 남은 시간(20초)까지만 기다린다');
  assert.ok(잰.includes(15_000), '초안 호출은 남은 시간 - 5초');
  const 장부 = 읽(path.join(s.w.p.state, 'mail', 'claude-key-ledger.jsonl')).trim().split('\n').map((l) => JSON.parse(l).용도);
  assert.deepEqual(장부, ['mail-sweep', 'mail-draft']);
  assert.doesNotMatch(파일들글(path.join(s.w.p.state, 'mail')), /sk-ant-api03/, '키 값은 남지 않는다');
});

test('답장 초안 max_tokens 잘림: 2단계 초안 응답이 stop_reason max_tokens면 초안은 버리고 draftError SUMMARY_TRUNCATED이며 1단계 요약 · 커서는 확정된다', async (t) => {
  const { 메일훑기, 지시, 초안지시 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'api.anthropic.com') {
      const b = JSON.parse(o.body);
      if (b.system === 지시) return 응답(200, { content: [{ type: 'text', text: await s.요약(b.messages[0].content) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } });
      assert.equal(b.system, 초안지시);
      return 응답(200, { content: [{ type: 'thinking', thinking: '생각', signature: 'sig' }, { type: 'text', text: '{"초안":[{"번호":1,"본문":"안녕하' }], stop_reason: 'max_tokens', usage: { input_tokens: 10, output_tokens: 8000 } });
    }
    return s.g.fetch(url, o);
  };
  const r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms });
  assert.deepEqual([r.status, r.drafts.length, r.detail.drafts, r.detail.draftError], ['ok', 0, 0, 'SUMMARY_TRUNCATED']);
  const 글 = 읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(글, /서류 보완 요청 1통/);
  assert.doesNotMatch(글, /### 답장 초안/);
  const 커서 = JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts;
  assert.equal(커서['a@x.com'].lastEpoch, s.n, '1단계 커서는 올라갔다');
  assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'claude-key-health.json'))).ok, true);
});

// ---------- 답장 초안 교차 검수 r3(GA1~GA8 · CA1~CA4) ----------

test('답장 초안 r3 GA5: 요약 · 중요 알림 · 커서는 2단계(초안) 전에 디스크에 확정되고, 키를 바꿔 다시 불러도 2단계는 마감 5초 전을 넘지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const md = path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md');
  let 그때 = null;
  // 2단계가 시작된 순간(여기서 SIGKILL로 죽어도) 1단계는 이미 다 남아 있다
  const 초안생성 = async (x) => {
    그때 = {
      커서: JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts['a@x.com'].lastEpoch,
      대기: JSON.parse(읽(path.join(dir, 'pending-alerts.json'))).batches.map((b) => b.lines.length),
      예고: fs.existsSync(path.join(dir, 'last-batch.json')),
      글: 읽(md),
    };
    return s.초안답(JSON.parse(x));
  };
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.deepEqual([그때.커서, 그때.대기, 그때.예고], [s.n, [2], false]);
  assert.match(그때.글, new RegExp(`### 중요 알림[\\s\\S]*<!-- batch:${r.batchKey} -->`));
  assert.doesNotMatch(그때.글, /### 답장 초안/);
  // 다 끝나면 초안 절과 draft-batch 표식이 뒤에 붙고, last-draft-batch.json은 지워진다
  const 끝글 = 읽(md);
  assert.match(끝글, new RegExp(`<!-- batch:${r.batchKey} -->\\n\\n### 답장 초안\\n[\\s\\S]*<!-- draft-batch:${r.batchKey} -->\\n$`));
  assert.ok(!fs.existsSync(path.join(dir, 'last-draft-batch.json')));
  assert.equal(r.detail.drafts, 2);
  // 키 순환: 첫 키(A)가 401로 거절되는 사이 시간이 흘러 남은 예산이 5초 밑이면, 다음 키(B)로는 요청을 보내지 않는다
  const s2 = await 초안세상(t);
  write(path.join(s2.w.p.cred, 'claude-keys.json'), JSON.stringify(번들()));
  let 지금 = 0;
  const 초안부름 = [], 잰 = [];
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'api.anthropic.com') {
      초안부름.push(o.headers['x-api-key'].slice(-3));
      assert.ok(o.signal instanceof AbortSignal, '예산 신호를 묶어 보낸다');
      지금 += 112_000;
      return 응답(401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } });
    }
    return s2.g.fetch(url, o);
  };
  // 예산 마감은 요청마다 건 타이머(setTimeout)로 끊는다(GA7).
  const 원 = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => { 잰.push(ms); return 원(fn, ms, ...a); };
  let r2;
  try { r2 = await 메일훑기({ p: s2.w.p, fetch, now: 지금ms, 요약: s2.요약, 예산ms: 120_000, 시계: () => 지금 }); } finally { globalThis.setTimeout = 원; }
  assert.equal(r2.status, 'ok');
  assert.equal(초안부름.length, 1, `두 번째 키로는 보내지 않는다: ${초안부름}`);
  assert.ok(잰.includes(115_000), '첫 요청은 마감 - 5초까지만 기다린다');
  assert.match(String(r2.detail.draftError), /TIME_BUDGET/);
  assert.equal(r2.drafts.length, 0);
  assert.match(읽(path.join(s2.w.p.exports, 'mail-sweep', '2026-12-05.md')), /<!-- batch:[0-9a-f]+ -->\n\n\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)\n$/);
  assert.equal(JSON.parse(읽(path.join(s2.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s2.n);
});

test('답장 초안 r3 GA2: 대기열 쓰기가 실패하면 last-draft-batch.json을 남겨 다음 회차가 되살리고, 성공했을 때만 지운다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json');
  fs.mkdirSync(대기, { recursive: true }); // 파일 자리에 폴더: 대기열 읽기 · 쓰기가 실패한다(EACCES와 같은 경우)
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.deepEqual([r.status, r.drafts.length], ['ok', 2]);
  assert.match(r.detail.draftQueueError, /^E[A-Z]+$/);
  const 남은 = JSON.parse(읽(예고));
  assert.deepEqual([남은.schema, 남은.batchKey, 남은.date, 남은.at, 남은.drafts.length], ['synk-auto-mail-last-draft/v1', r.batchKey, '2026-12-05', 지금ms, 2]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(예고).mode & 0o777, 0o600);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), new RegExp(`### 답장 초안[\\s\\S]*<!-- draft-batch:${r.batchKey} -->`));
  // 그대로 실패하는 다음 회차: 지우지 않는다
  const r1 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약, 초안생성 });
  assert.match(r1.detail.draftQueueError, /^E[A-Z]+$/);
  assert.equal(JSON.parse(읽(예고)).batchKey, r.batchKey);
  // 권한이 풀린 다음 회차: 대기열로 무손실 복구하고 그제야 지운다. 작업이 한 번만 보낸다
  fs.rmSync(대기, { recursive: true });
  const m = 맥(s.w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }) } });
  const b = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([b.status, b.detail.draftQueueError, b.detail.draftsNotified], ['ok', undefined, true]);
  assert.ok(!fs.existsSync(예고));
  const 초안글 = m.보낸.filter((x) => x.startsWith('[답장 초안]'));
  assert.equal(초안글.length, 1);
  assert.match(초안글[0], /심사위원회 <office@contest\.org>[\s\S]*김 <kim@example\.com>/);
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches, [`${r.batchKey}:d0`, `${r.batchKey}:d1`]);
  // 대기열에 넣기 전에 죽은 회차(요약 파일에는 1단계 표식만): last-draft-batch.json만으로 되살린다
  fs.rmSync(path.join(dir, 'notified-draft-batches.json'));
  write(예고, JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: r.batchKey, date: '2026-12-05', at: 지금ms, drafts: r.drafts }));
  const r3 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 900e3, 요약: s.요약, 초안생성 });
  assert.equal(r3.status, 'ok');
  assert.ok(!fs.existsSync(예고));
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((x) => x.batchKey), [`${r.batchKey}:d0`, `${r.batchKey}:d1`]);
  // 요약 파일에 없는 묶음은 이 회차 것이 아니라 버린다
  fs.rmSync(대기);
  write(예고, JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: 'nowhere', date: '2026-12-05', at: 지금ms, drafts: r.drafts }));
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 1200e3, 요약: s.요약, 초안생성 });
  assert.ok(!fs.existsSync(예고) && !fs.existsSync(대기));
  // 업그레이드 과도기: 예전 last-batch.json의 drafts는 대기열이 실패하면 last-draft-batch.json으로 옮겨 지킨다
  fs.mkdirSync(대기, { recursive: true });
  write(path.join(dir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: {}, at: 지금ms, important: [], drafts: r.drafts }));
  const r4 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 1500e3, 요약: s.요약, 초안생성 });
  assert.match(r4.detail.draftQueueError, /^E[A-Z]+$/);
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')));
  assert.deepEqual(JSON.parse(읽(예고)).drafts, r.drafts);
});

test('답장 초안 r3 GA1 · GA8: 옛 다건 묶음은 건별 열쇠로 펼쳐 앞 두 건을 보낸 뒤 끊겨도 세 번째 건을 되살리고, 부모 열쇠는 기록하지 않는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 초안대기읽기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 기록 = path.join(dir, 'notified-draft-batches.json');
  const 초안 = (j) => ({ 계정: 'a@x.com', 대상: `p${j}@partner.com`, 제목: `Re: 옛${j}`, 본문: `안녕하세요. 옛 초안${j}입니다.`, 확인필요: [] });
  const 옛 = { schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'old', at: 지금ms - 60e3, drafts: [초안(0), 초안(1), 초안(2)] }] };
  write(대기, JSON.stringify(옛));
  // 펼친 꼴
  const 읽음 = 초안대기읽기(dir, 지금ms);
  assert.deepEqual([읽음.묶음.map((b) => [b.batchKey, b.drafts.length]), 읽음.정리할것], [[['old:d0', 1], ['old:d1', 1], ['old:d2', 1]], true]);
  // 앞 두 건을 보내고 기록만 남긴 채 죽었다: 대기열은 옛 꼴 그대로다
  write(기록, JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: ['old:d0', 'old:d1'] }));
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음.map((b) => b.batchKey), ['old:d2']);
  const m = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.equal(r.detail.draftsNotified, true);
  assert.equal(m.보낸.length, 1);
  assert.match(m.보낸[0], /옛 초안2/);
  assert.doesNotMatch(m.보낸[0], /옛 초안0|옛 초안1/);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['old:d0', 'old:d1', 'old:d2']);
  assert.ok(!fs.existsSync(대기));
  // 부모 열쇠를 이미 보냈으면(예전 꼴 기록) 통째로 뺀다
  write(대기, JSON.stringify(옛));
  write(기록, JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: ['old'] }));
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음, []);
  // 첫 통만 성공하고 둘째 통이 실패해도, 기록은 건별 열쇠뿐이고 남은 건은 대기열에 남는다
  fs.rmSync(기록);
  const 긴 = (j) => ({ ...초안(j), 본문: Array.from({ length: 12 }, () => `${j}${'가'.repeat(200)}`).join('\n') });
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'big', at: 지금ms - 60e3, drafts: [긴(0), 긴(1), 긴(2)] }] }));
  let 통 = 0;
  const m2 = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} }), send: async (x) => { m2.보낸.push(x); 통 += 1; return { ok: 통 === 1 }; } } });
  await 실행('mail-sweep', {}, m2.deps);
  const 보낸 = JSON.parse(읽(기록)).batches;
  assert.ok(보낸.length >= 1 && 보낸.every((k) => /^big:d\d$/.test(k)), `기록: ${보낸}`);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), ['big:d0', 'big:d1', 'big:d2'].filter((k) => !보낸.includes(k)));
});

test('답장 초안 r3 GA4: 옛 1건 묶음(legacy)이 대기 중이면 복구가 legacy:d0을 넣어도 겹치지 않고, 부모를 보냈으면 넣지 않는다', async (t) => {
  const { 초안대기더하기, 초안들대기더하기, 초안대기읽기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json');
  const d0 = { 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: 협업', 본문: '안녕하세요. 회신드립니다.', 확인필요: [] };
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'legacy', at: 지금ms, drafts: [d0] }] }));
  초안대기더하기(dir, { batchKey: 'legacy:d0', at: 지금ms, drafts: [d0] }, 지금ms);
  초안들대기더하기(dir, 'legacy', 지금ms, [d0], 지금ms);
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음.map((b) => b.batchKey), ['legacy:d0']);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), ['legacy:d0'], '파일도 건별 열쇠 한 건으로 정리된다');
  // 부모를 이미 보냈으면 건별 열쇠로도 넣지 않는다
  fs.rmSync(대기);
  write(path.join(dir, 'notified-draft-batches.json'), JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: ['legacy'] }));
  초안들대기더하기(dir, 'legacy', 지금ms, [d0], 지금ms);
  assert.ok(!fs.existsSync(대기));
  // 작업(mail-sweep)도 같은 회차를 옛 1건 묶음과 겹쳐 보내지 않는다
  const { 실행 } = await imp('lib/작업.mjs');
  fs.rmSync(path.join(dir, 'notified-draft-batches.json'));
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'legacy', at: 지금ms, drafts: [d0] }] }));
  const m = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [d0], batchKey: 'legacy', detail: {} }) } });
  await 실행('mail-sweep', {}, m.deps);
  assert.equal(m.보낸.length, 1);
  assert.equal((m.보낸[0].match(/회신드립니다/g) || []).length, 1, '한 번만 싣는다');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches, ['legacy:d0']);
});

test('답장 초안 r3 GA3 · GA7: Reply-To 표시 이름이 길어도 <주소>는 잘리지 않고, reply+123456@ 주소 속 숫자는 가려지지 않는다', async (t) => {
  const { 답장주소다듬기, 민감가리기, 초안파싱, 메일훑기 } = await imp('bin/메일훑기.mjs');
  const { 초안메일글 } = await imp('lib/작업.mjs');
  const 긴이름 = `"${'심사위원회 사무국 '.repeat(15)}" <Partner@Example.net>`;
  const 다듬 = 답장주소다듬기(긴이름);
  assert.ok(다듬.endsWith(' <Partner@Example.net>'), `원문 대소문자를 지킨다(GA4): ${다듬}`);
  assert.ok(다듬.length <= 50 + ' <Partner@Example.net>'.length);
  assert.equal(답장주소다듬기('reply+123456@example.net'), 'reply+123456@example.net');
  assert.equal(답장주소다듬기('알림 <reply+123456@example.net>'), '알림 <reply+123456@example.net>');
  assert.equal(답장주소다듬기('partner@example.net <partner@example.net>'), 'partner@example.net');
  assert.equal(답장주소다듬기('인증번호 482913 <a@b.co>'), '인증번호 [번호] <a@b.co>', '표시 이름은 가린다');
  for (const bad of ['', '주소 아님', 'x@y', `${'a'.repeat(130)}@example.net`]) assert.equal(답장주소다듬기(bad), '', bad);
  for (const s of ['reply+123456@example.net', '답장: reply+123456@example.net', '인증 안내 reply+123456@example.net', '010-1234-5678 reply+123456@example.net']) {
    assert.match(민감가리기(s), /reply\+123456@example\.net/, s);
  }
  assert.equal(민감가리기('인증번호 123456'), '인증번호 [번호]', '단독 여섯 자리는 여전히 가린다');
  assert.equal(민감가리기('+123456 7890'), '[전화]');
  // 초안파싱 · 초안메일글을 거쳐도 주소가 온전하다
  const 표 = new Map([[1, { 번호: 1, 계정: 'a@x.com', 보낸곳: 'x', 제목: '문의', 답장대상: 다듬 }], [2, { 번호: 2, 계정: 'a@x.com', 보낸곳: '알림 <reply+123456@example.net>', 제목: '협업' }]]);
  const 초안 = 초안파싱('{"초안":[{"번호":1,"본문":"회신드립니다."},{"번호":2,"본문":"회신드립니다."}]}', 표);
  assert.deepEqual(초안.map((d) => d.대상), [다듬, '알림 <reply+123456@example.net>']);
  const 글 = 초안메일글(초안, 지금ms);
  assert.ok(글.includes(다듬) && 글.includes('<Partner@Example.net>'), 글);
  assert.ok(글.includes('<reply+123456@example.net>'), 글);
  // E2E: 목록 머리 · 본문 머리 Reply-To 모두
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 초안메일({ 'rt-a@x.com': [
    { id: 'a1', t: n - 50, from: '공모전 <noreply@contest.org>', replyTo: 긴이름, subject: '서류 보완 요청', snippet: '보완해 주세요' },
    { id: 'a2', t: n - 40, from: '김 <kim@example.com>', subject: '협업 제안', snippet: '협업' },
  ] }, { 본문: { a2: { mimeType: 'text/plain', headers: [{ name: 'Reply-To', value: '협업 담당 <reply+123456@example.net>' }], body: { data: b64('협업 회신 부탁드립니다.') } } } });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["2통"],"중요":["답장 필요"],"답장필요":[1,2]}', 초안생성: async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 본문: '회신드립니다.' })) }) });
  assert.deepEqual(r.drafts.map((d) => d.대상), [다듬, '협업 담당 <reply+123456@example.net>']);
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /→ 협업 담당 <reply\+123456@example\.net>/);
});

test('답장 초안 r3 GA6 · CA1 · CA4 민감가리기: 문장 끝 마침표 뒤 · 1을 붙인 북미 번호도 가리고, 날짜와 판 번호는 남기며 세 번 가려도 같다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  const 기대 = { '(415) 555-0137': '[전화]', '(415) 555-0137.': '[전화].', '415-555-0137.': '[전화].', '415.555.0137.': '[전화].', '1-415-555-0137': '[전화]', '1-415-555-0137.': '[전화].', '+1-415-555-0137': '[전화]', '+1 (415) 555-0137.': '[전화].' };
  for (const [x, y] of Object.entries(기대)) {
    const a = 민감가리기(`Call me at ${x}`);
    assert.equal(a, `Call me at ${y}`, x);
    assert.equal(민감가리기(민감가리기(민감가리기(a))), a, `${x} 멱등`);
  }
  for (const 남김 of ['마감 2026-12-10', '기간 2026-12-10-2026-12-31', 'version 1.415.555.0137']) assert.equal(민감가리기(남김), 남김, 남김);
  // 연도에 이어 붙은 숫자는 전화 일부로 쪼개 가리지 않는다(13자리 이상이라 번호 규칙이 통째로 가린다)
  const 이음 = 민감가리기('ref 2026-415-555-0137');
  assert.doesNotMatch(이음, /\[전화\]/);
  assert.doesNotMatch(이음, /555-0137/);
});

test('답장 초안 r4 GA6 · CA2 본문뽑기: 적힌 charset을 먼저 따르고(euc-kr C3 B6 → 철, iso-2022-jp), 없거나 us-ascii · 모르는 라벨이면 utf-8로 푼다', async () => {
  const { 본문뽑기, 글자표 } = await imp('bin/메일훑기.mjs');
  const 파트 = (ct, buf) => ({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: ct }], body: { data: buf.toString('base64url') } });
  const 안녕euc = Buffer.from([0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4]);
  // C3 B6은 UTF-8로도 맞는 바이트(ö)지만 euc-kr로 적혀 있으면 「철」이다
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from([0xc3, 0xb6]))), '철', 'euc-kr C3 B6');
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', 안녕euc)), '안녕하세요', 'euc-kr 바이트');
  // iso-2022-jp는 7비트라 UTF-8로도 오류 없이 풀리지만, 적힌 대로 풀어야 「こんにちは」다
  const jis = Buffer.from([0x1b, 0x24, 0x42, 0x24, 0x33, 0x24, 0x73, 0x24, 0x4b, 0x24, 0x41, 0x24, 0x4f, 0x1b, 0x28, 0x42]);
  assert.equal(본문뽑기(파트('text/plain; charset=ISO-2022-JP', jis)), 'こんにちは', 'iso-2022-jp');
  assert.equal(본문뽑기(파트('text/plain; charset=shift_jis', Buffer.from([0x82, 0xb1, 0x82, 0xf1]))), 'こん', 'shift_jis');
  assert.equal(본문뽑기(파트('text/plain; charset=iso-8859-1', Buffer.from([0x63, 0x61, 0x66, 0xe9]))), 'café', 'latin-1 바이트');
  // charset이 없거나 utf-8 · us-ascii · 모르는 라벨이면 utf-8(us-ascii로 잘못 적힌 UTF-8도 깨지지 않는다)
  for (const ct of ['text/plain', 'text/plain; charset=UTF-8', 'text/plain; charset=utf8', 'text/plain; charset=us-ascii', 'text/plain; charset="ascii"', 'text/plain; charset=x-unknown-9']) {
    assert.equal(본문뽑기(파트(ct, Buffer.from('안녕 UTF-8 본문'))), '안녕 UTF-8 본문', ct);
  }
  assert.deepEqual(['us-ascii', 'ascii', 'utf8', 'gbk', 'big5', 'utf-16', 'replacement'].map((c) => 글자표(`text/plain; charset=${c}`)), ['utf-8', 'utf-8', 'utf-8', 'gbk', 'big5', 'utf-16le', 'utf-8']);
});

test('답장 초안 r3 CA3: 초안 건별 대기열은 60건(20회차 × 3), 보낸 기록은 600건(200회차 × 3)까지 두고 README도 같다', async (t) => {
  const { 초안대기최대, 초안알린묶음최대, 초안대기쓰기 } = await imp('bin/메일훑기.mjs');
  const { 실행 } = await imp('lib/작업.mjs');
  assert.deepEqual([초안대기최대, 초안알린묶음최대], [60, 600]);
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const d = { 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: x', 본문: '회신드립니다.', 확인필요: [] };
  assert.deepEqual(초안대기쓰기(dir, Array.from({ length: 61 }, (_, i) => ({ batchKey: `q${i}:d0`, at: 지금ms, drafts: [d] }))), { 밀린수: 1 });
  fs.rmSync(path.join(dir, 'pending-drafts.json'));
  const 옛기록 = Array.from({ length: 599 }, (_, i) => `old${i}:d0`);
  write(path.join(dir, 'notified-draft-batches.json'), JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: 옛기록 }));
  const m = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [d, d], batchKey: 'nk', detail: {} }) } });
  await 실행('mail-sweep', {}, m.deps);
  const 기록 = JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches;
  assert.deepEqual([기록.length, 기록[0], 기록.at(-1)], [600, 'old1:d0', 'nk:d1']);
  assert.match(읽(path.join(AUTO, 'README.md')), /7일·20회차분\(최대 60건\)/);
});

// ---------- 답장 초안 교차 검수 r4(GA1~GA10 · CA1~CA2) ----------

test('답장 초안 r4 GA1: last-draft-batch.json을 읽지 못하면(EACCES · EISDIR) 지우지 않고 오류만 남기며, JSON이 깨졌을 때만 격리한다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 예고 = path.join(dir, 'last-draft-batch.json');
  fs.mkdirSync(path.join(예고, '안'), { recursive: true }); // 파일 자리에 폴더: 읽기가 ENOENT가 아닌 오류로 실패한다(EACCES와 같은 경우)
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.match(r.detail.draftQueueError, /^E[A-Z]+$/);
  assert.ok(fs.statSync(예고).isDirectory() && fs.existsSync(path.join(예고, '안')), '읽지 못한 복구 파일은 지우지 않는다');
  // 초안은 그래도 대기열에 들어간다
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey), [`${r.batchKey}:d0`, `${r.batchKey}:d1`]);
  // 깨진 JSON은 옆 파일로 격리하고 손상으로 알린다
  fs.rmSync(예고, { recursive: true });
  write(예고, '{"batchKey": 깨짐');
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약, 초안생성 });
  assert.equal(r2.detail.pendingDraftsCorrupt, true);
  assert.ok(!fs.existsSync(예고));
  assert.equal(읽(path.join(dir, `last-draft-batch.corrupt-${지금ms + 300e3}.json`)), '{"batchKey": 깨짐');
});

test('답장 초안 r4 GA8 · r5 GA5: 예전 last-batch.json의 초안을 대기열에도 last-draft-batch.json에도 못 옮기면 회차는 멈추지 않고 옛 초안을 last-batch.json에 남긴다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json'), 옛예고 = path.join(dir, 'last-batch.json');
  fs.rmSync(대기, { force: true });
  fs.mkdirSync(대기, { recursive: true });
  fs.mkdirSync(path.join(예고, '안'), { recursive: true });
  const 옛 = JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: {}, at: 지금ms, important: [], drafts: r.drafts });
  write(옛예고, 옛);
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약, 초안생성 });
  assert.equal(r2.status, 'ok');
  // 두 곳 모두 같은 EISDIR이면 한 번만 적는다(r5 GA4 초안오류더하기). 서로 다른 오류가 모두 남는지는 r5 GA4 시험이 본다.
  assert.match(r2.detail.draftQueueError, /^E[A-Z]+(?:; E[A-Z]+)*$/);
  const 남은 = JSON.parse(읽(옛예고));
  assert.equal(남은.recoveredPhase1, true, '커서 · 알림은 다시 적용되지 않게 표시한다');
  assert.deepEqual(남은.legacyDrafts.map((x) => [x.batchKey, x.drafts.length]), [[r.batchKey, r.drafts.length]], '옛 초안은 사라지지 않는다');
  // 권한이 풀리면 다음 회차가 대기열로 옮기고 그제야 지운다
  fs.rmSync(대기, { recursive: true });
  fs.rmSync(예고, { recursive: true });
  const r3 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 600e3, 요약: s.요약, 초안생성 });
  assert.equal(r3.status, 'ok');
  assert.ok(!fs.existsSync(옛예고));
  assert.ok(JSON.parse(읽(대기)).batches.some((b) => b.batchKey === `${r.batchKey}:d0`));
});

test('답장 초안 r4 GA2: 복구 파일만 적고 요약 파일에 초안 절을 붙이기 전에 끊긴 회차는 ### 답장 초안과 draft-batch 표식부터 붙인 뒤 대기열에 넣는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 어제 = path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md');
  write(어제, '## 메일 요약\n\n- 1통\n\n<!-- batch:kk -->\n');
  const 초안 = [{ 계정: 'a@x.com', 대상: '김 <kim@example.com>', 제목: 'Re: 강연', 본문: '안녕하세요. 강연 건 회신드립니다.', 확인필요: ['희망 일정'] }];
  write(path.join(dir, 'last-draft-batch.json'), JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: 'kk', date: '2026-12-04', at: 지금ms - 86_400_000, drafts: 초안 }));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: async () => '{"요약":["1통"],"중요":[],"답장필요":[]}' });
  assert.equal(r.status, 'ok');
  assert.equal(읽(어제), '## 메일 요약\n\n- 1통\n\n<!-- batch:kk -->\n\n### 답장 초안\n\n#### 1. a@x.com → 김 <kim@example.com>\n- 제목: Re: 강연\n- 확인 필요: 희망 일정\n\n안녕하세요. 강연 건 회신드립니다.\n\n<!-- draft-batch:kk -->\n');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey), ['kk:d0']);
  assert.ok(!fs.existsSync(path.join(dir, 'last-draft-batch.json')));
  // 이미 초안 표식이 있으면 다시 붙이지 않는다
  write(path.join(dir, 'last-draft-batch.json'), JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: 'kk', date: '2026-12-04', at: 지금ms - 86_400_000, drafts: 초안 }));
  const 전 = 읽(어제);
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: async () => '{"요약":["1통"],"중요":[],"답장필요":[]}' });
  assert.equal(읽(어제), 전);
});

test('답장 초안 r4 GA3: last-draft-batch.json의 21회차(63건)는 오래된 순으로 넣어 가장 오래된 3건만 밀리고 최신 20회차 60건이 남는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  write(path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md'), Array.from({ length: 21 }, (_, i) => `<!-- batch:r${i} -->\n<!-- draft-batch:r${i} -->`).join('\n') + '\n');
  const 회차 = (i) => ({ batchKey: `r${i}`, date: '2026-12-04', at: 지금ms - 86_400_000 + i * 60e3, drafts: [0, 1, 2].map((j) => ({ 계정: 'a@x.com', 대상: 'k@example.com', 제목: `Re: ${i}-${j}`, 본문: `회신 ${i}-${j}`, 확인필요: [] })) });
  // 파일 안 차례를 일부러 섞는다(가장 오래된 r0을 맨 앞에, 나머지는 거꾸로)
  const [첫, ...older] = [회차(0), ...Array.from({ length: 20 }, (_, k) => 회차(20 - k))];
  write(path.join(dir, 'last-draft-batch.json'), JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', ...첫, older }));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[],"답장필요":[]}' });
  assert.equal(r.detail.pendingDraftsOverflow, 3);
  const 남은 = JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey);
  assert.equal(남은.length, 60);
  assert.deepEqual([남은[0], 남은.at(-1)], ['r1:d0', 'r20:d2']);
  assert.ok(!남은.some((k) => k.startsWith('r0:')), '가장 오래된 r0 3건만 밀린다');
  assert.ok(!fs.existsSync(path.join(dir, 'last-draft-batch.json')));
});

test('답장 초안 r4 GA4 · GA9 · GA10 · CA1: 회신 주소는 원문 대소문자 · 아포스트로피를 지키고, 표시 이름이 120자를 넘어도 원본 From에서 온전히 뽑는다', async (t) => {
  const { 답장주소다듬기, 원본주소, 보낸곳종류, 본문읽기, 메일훑기 } = await imp('bin/메일훑기.mjs');
  const { 초안메일글 } = await imp('lib/작업.mjs');
  assert.equal(답장주소다듬기('Partner@Example.net'), 'Partner@Example.net');
  assert.equal(답장주소다듬기("팀 <o'connor@example.net>"), "팀 <o'connor@example.net>");
  assert.equal(답장주소다듬기("o'connor@example.net"), "o'connor@example.net");
  assert.equal(원본주소('"Kim, Lee" <Kim.Lee+tag_1@Mail.Example.co.kr>'), 'Kim.Lee+tag_1@Mail.Example.co.kr');
  assert.equal(원본주소('x <a@b.com>, 진짜 <Real@Example.com>'), 'Real@Example.com', '꺾쇠는 마지막 것');
  for (const bad of ['a@b.com@c.com', 'a b@', '<a\u0000b@c.com>', '@example.com']) assert.equal(원본주소(bad), '', JSON.stringify(bad));
  assert.equal(보낸곳종류('Partner <NoReply@Example.go.kr>'), '플랫폼', '분류는 소문자로 본다');
  // 본문 머리: Reply-To가 없으면 원본 From
  const 가짜 = (headers) => async () => 응답(200, { id: 'm1', payload: { mimeType: 'text/plain', headers, body: { data: b64('본문') } } });
  assert.equal((await 본문읽기({ email: 'a@x.com', id: 'm1', token: 't', fetch: 가짜([{ name: 'From', value: "팀 <O'Connor@Example.net>" }]) })).답장대상, "팀 <O'Connor@Example.net>");
  assert.equal((await 본문읽기({ email: 'a@x.com', id: 'm1', token: 't', fetch: 가짜([{ name: 'From', value: 'x@y.com' }, { name: 'Reply-To', value: 'Desk@Example.com' }]) })).답장대상, 'Desk@Example.com');
  // E2E: 목록 머리 From의 표시 이름이 길어 보낸곳(120자)이 주소 중간에서 잘려도 대상은 온전하다
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const 긴From = `"${'심사위원회 사무국 '.repeat(15)}" <Partner@Example.com>`;
  const g = 초안메일({ 'rt-a@x.com': [
    { id: 'a1', t: n - 50, from: 긴From, subject: '서류 보완 요청', snippet: '보완해 주세요' },
    { id: 'a2', t: n - 40, from: "팀 <o'connor@example.net>", subject: '협업 제안', snippet: '협업' },
  ] });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["2통"],"중요":["답장 필요"],"답장필요":[1,2]}', 초안생성: async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 본문: '회신드립니다.' })) }) });
  assert.equal(r.status, 'ok');
  assert.ok(r.drafts[0].대상.endsWith(' <Partner@Example.com>'), r.drafts[0].대상);
  assert.equal(r.drafts[1].대상, "팀 <o'connor@example.net>");
  const 글 = 초안메일글(r.drafts, 지금ms);
  assert.ok(글.includes('<Partner@Example.com>') && 글.includes("팀 <o'connor@example.net>"), 글);
});

test('답장 초안 r4 GA5 민감가리기: 이메일 주소 속 북미식 번호꼴(staff.415-555-0137@example.net)은 세 번 가려도 남고, 진짜 번호는 계속 가린다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  const { 초안메일글 } = await imp('lib/작업.mjs');
  for (const s of ['staff.415-555-0137@example.net', '담당 <staff.415-555-0137@example.net>', '문의 staff.(415) 555-0137@example.net'.replace(/ /g, ''), 'x.1-415-555-0137@example.net']) {
    assert.equal(민감가리기(민감가리기(민감가리기(s))), s, s);
  }
  for (const [x, y] of Object.entries({ '415-555-0137.': '[전화].', '(415) 555-0137.': '[전화].', '1-415-555-0137': '[전화]', '415.555.0137.': '[전화].' })) assert.equal(민감가리기(`Call ${x}`), `Call ${y}`, x);
  const 글 = 초안메일글([{ 계정: 'a@x.com', 대상: '담당 <staff.415-555-0137@example.net>', 제목: 'Re: 문의', 본문: '회신은 staff.415-555-0137@example.net 로, 급하면 415-555-0137.', 확인필요: [] }], 지금ms);
  assert.ok(글.includes('→ 담당 <staff.415-555-0137@example.net>'), 글);
  assert.ok(글.includes('회신은 staff.415-555-0137@example.net 로, 급하면 [전화].'), 글);
});

test('답장 초안 r4 GA7: 초안 요청이 진행 중일 때 마감 타이머로 끊겨도 draftError는 TIME_BUDGET이다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  write(path.join(s.w.p.cred, 'claude-keys.json'), JSON.stringify(번들()));
  let 불림 = 0;
  const fetch = async (url, o = {}) => {
    if (new URL(url).hostname === 'api.anthropic.com') {
      불림 += 1;
      // 응답 없이 걸려 있다가 신호가 끊기면 그 까닭으로 실패한다
      return new Promise((_, no) => { o.signal.addEventListener('abort', () => no(o.signal.reason), { once: true }); });
    }
    return s.g.fetch(url, o);
  };
  // 마감 타이머(남은 115초)만 짧게 줄여 실제로 진행 중 마감을 일으킨다
  const 원 = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => 원(fn, ms === 115_000 ? 20 : ms, ...a);
  let r;
  try { r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 요약: s.요약, 예산ms: 120_000, 시계: () => 0 }); } finally { globalThis.setTimeout = 원; }
  assert.equal(r.status, 'ok');
  assert.equal(불림, 1);
  assert.equal(r.detail.draftError, 'TIME_BUDGET');
  assert.equal(r.drafts.length, 0);
});

// ---------- 답장 초안 교차 검수 r5(GA1~GA11 · CA1~CA3) ----------

test('답장 초안 r5 GA1 · GA7 · GA11 · CA2 원본주소: 꺾쇠가 있으면 꺾쇠 안만 보고 국제화 주소를 받으며, 맨 주소는 감싼 따옴표만 벗긴다', async () => {
  const { 원본주소, 답장주소다듬기 } = await imp('bin/메일훑기.mjs');
  const 기대 = {
    '팀 <지원ops@example.net>': '지원ops@example.net',
    '팀 <지원@example.net>': '지원@example.net',
    '"billing@corp.com" <담당@회사.한국>': '담당@회사.한국',
    'x <a@b.com>, 진짜 <Real@Example.com>': 'Real@Example.com',
    "'kim@example.net'": 'kim@example.net',
    '"a@b.com"': 'a@b.com',
    "o'connor@example.net": "o'connor@example.net",
    "연락처: 'o'connor@example.net'": "o'connor@example.net",
    'Partner@Example.net': 'Partner@Example.net',
  };
  for (const [x, y] of Object.entries(기대)) assert.equal(원본주소(x), y, x);
  // 꺾쇠가 있는데 안이 주소가 아니면 표시 이름 속 주소나 조각으로 내려가지 않는다
  for (const bad of ['"billing@corp.com" <없음>', 'ops@example.net <지원 ops@example.net>', '"billing@corp.com" <a@b>', '<a\u0000b@c.com>', 'x@y.com <>']) assert.equal(원본주소(bad), '', JSON.stringify(bad));
  // 꺾쇠 없는 맨 주소가 유니코드 글자 · 제어문자 · 「@」에 붙은 조각이면 받지 않는다
  for (const bad of ['지원ops@example.net', 'ops@example.net한', 'a\u0001b@c.com', 'a@b.com@c.com', 'a b@', '@example.com']) assert.equal(원본주소(bad), '', JSON.stringify(bad));
  assert.equal(답장주소다듬기('팀 <지원ops@example.net>'), '팀 <지원ops@example.net>');
  assert.equal(답장주소다듬기('"billing@corp.com" <담당@회사.한국>'), 'billing@corp.com <담당@회사.한국>');
});

test('답장 초안 r5 GA2 · GA9 · CA1 · CA3 본문뽑기: 옛 charset 머리에 Gmail이 UTF-8로 바꾼 본문은 UTF-8로, 원래 바이트는 적힌 charset으로 푼다', async () => {
  const { 본문뽑기 } = await imp('bin/메일훑기.mjs');
  const 파트 = (ct, buf) => ({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: ct }], body: { data: buf.toString('base64url') } });
  // ① euc-kr 원시 바이트 C3 B6(UTF-8로는 ö라 한글이 없다) → 철
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from([0xc3, 0xb6]))), '철', '①');
  // ② euc-kr 머리 + Gmail UTF-8 한국어
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from('안녕하세요 공모전', 'utf8'))), '안녕하세요 공모전', '②');
  assert.equal(본문뽑기(파트('text/plain; charset="ks_c_5601-1987"', Buffer.from('안녕하세요 공모전', 'utf8'))), '안녕하세요 공모전', '② ks_c');
  // ③ iso-8859-1 머리 + Gmail UTF-8
  assert.equal(본문뽑기(파트('text/plain; charset=iso-8859-1', Buffer.from('café', 'utf8'))), 'café', '③');
  assert.equal(본문뽑기(파트('text/plain; charset=windows-1252', Buffer.from('café', 'utf8'))), 'café', '③ windows-1252');
  // ④ iso-8859-1 원시 바이트(0xE9)
  assert.equal(본문뽑기(파트('text/plain; charset=iso-8859-1', Buffer.from([0x63, 0x61, 0x66, 0xe9]))), 'café', '④');
  // ⑤ iso-2022-jp는 적힌 대로
  const jis = Buffer.from([0x1b, 0x24, 0x42, 0x24, 0x33, 0x24, 0x73, 0x24, 0x4b, 0x24, 0x41, 0x24, 0x4f, 0x1b, 0x28, 0x42]);
  assert.equal(본문뽑기(파트('text/plain; charset=iso-2022-jp', jis)), 'こんにちは', '⑤');
  // 원래 euc-kr 바이트와 그 밖 라벨은 그대로
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from([0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4]))), '안녕하세요');
  assert.equal(본문뽑기(파트('text/plain; charset=shift_jis', Buffer.from([0x82, 0xb1, 0x82, 0xf1]))), 'こん');
});

test('답장 초안 r5 GA3 · GA8 민감가리기: 북미식 번호 뒤 「@」는 실제 도메인일 때만 주소로 보고, % 든 로컬 파트도 지킨다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  assert.equal(민감가리기('Call (415) 555-0137@9am'), 'Call [전화]@9am');
  assert.equal(민감가리기('Call 415-555-0137@9am'), 'Call [전화]@9am');
  for (const s of ['desk.415-555-0137%west@example.net', 'staff.415-555-0137@example.net']) assert.equal(민감가리기(민감가리기(s)), s, s);
  for (const [x, y] of Object.entries({ '415-555-0137.': '[전화].', '(415) 555-0137.': '[전화].', '1-415-555-0137': '[전화]', '415.555.0137.': '[전화].' })) assert.equal(민감가리기(`Call ${x}`), `Call ${y}`, x);
});

test('답장 초안 r5 GA4: last-draft-batch.json이 두 회차 연달아 깨져도 격리본은 시각을 붙여 따로 남는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 예고 = path.join(dir, 'last-draft-batch.json');
  const 요약 = async () => '{"요약":["x"],"중요":[],"답장필요":[]}';
  write(예고, '{"첫": 깨짐');
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약 });
  write(예고, '{"둘": 깨짐');
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약 });
  assert.equal(읽(path.join(dir, `last-draft-batch.corrupt-${지금ms}.json`)), '{"첫": 깨짐');
  assert.equal(읽(path.join(dir, `last-draft-batch.corrupt-${지금ms + 300e3}.json`)), '{"둘": 깨짐');
});

test('답장 초안 r5 GA6: 최신 60건이 대기 중일 때 오래된 복구분을 합쳐도 시각 순으로 늘어놓아 가장 오래된 것부터 빠진다', async (t) => {
  const { 초안대기쓰기, 초안대기더하기, 초안들대기더하기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const d = { 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: x', 본문: '회신드립니다.', 확인필요: [] };
  const 대기키 = () => JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey);
  초안대기쓰기(dir, Array.from({ length: 60 }, (_, i) => ({ batchKey: `n${i}:d0`, at: 지금ms + i * 1000, drafts: [d] })));
  assert.equal(초안대기더하기(dir, { batchKey: 'old:d0', at: 지금ms - 3600e3, drafts: [d] }, 지금ms + 60e3).밀린수, 1);
  let 키 = 대기키();
  assert.deepEqual([키.length, 키[0], 키.at(-1)], [60, 'n0:d0', 'n59:d0']);
  assert.ok(!키.includes('old:d0'), '오래된 복구분이 최신 건을 밀어내지 않는다');
  // 중간 시각의 복구분은 제자리에 들어가고 가장 오래된 n0이 빠진다
  초안들대기더하기(dir, 'mid', 지금ms + 30_500, [d], 지금ms + 60e3);
  키 = 대기키();
  assert.deepEqual([키.length, 키[0], 키.indexOf('mid:d0'), 키.at(-1)], [60, 'n1:d0', 30, 'n59:d0']);
});

test('답장 초안 r5 GA5 · GA10: 옛 초안을 대기열 · 복구 파일 어디에도 못 옮겨도 새 메일 요약 · 중요 알림 · 커서는 확정되고 옛 초안은 남는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json'), 옛예고 = path.join(dir, 'last-batch.json');
  write(path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md'), '## 메일 요약\n\n- 1통\n\n<!-- batch:old -->\n');
  const 옛초안 = [{ 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: 옛', 본문: '옛 회신입니다.', 확인필요: [] }];
  write(옛예고, JSON.stringify({ batchKey: 'old', date: '2026-12-04', accounts: {}, at: 지금ms - 86_400_000, important: [], drafts: 옛초안 }));
  fs.mkdirSync(대기, { recursive: true });
  fs.mkdirSync(path.join(예고, '안'), { recursive: true });
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async (x) => s.초안답(JSON.parse(x)) });
  assert.equal(r.status, 'ok');
  assert.ok(r.batchKey && r.important.length >= 2, '새 메일 1단계는 그대로 돈다');
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), new RegExp(`<!-- batch:${r.batchKey} -->`));
  assert.ok(JSON.parse(읽(path.join(dir, 'pending-alerts.json'))).batches.some((b) => b.batchKey === r.batchKey), '중요 알림이 대기열에 들어간다');
  assert.ok(Object.keys(JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts).length >= 2, '커서가 확정된다');
  assert.match(r.detail.draftQueueError, /E[A-Z]+/);
  assert.equal(r.detail.legacyDraftsHeld, 1);
  const 남은 = JSON.parse(읽(옛예고));
  assert.equal(남은.recoveredPhase1, true);
  assert.ok(!남은.accounts && !남은.important, '확정된 커서 · 알림은 다시 적용되지 않는다');
  assert.deepEqual(남은.legacyDrafts.map((x) => x.batchKey), ['old']);
  // 장애가 풀리면 다음 회차가 옛 초안을 대기열로 옮기고 그제야 지운다
  fs.rmSync(대기, { recursive: true });
  fs.rmSync(예고, { recursive: true });
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약 });
  assert.equal(r2.status, 'ok');
  assert.ok(!fs.existsSync(옛예고));
  assert.ok(JSON.parse(읽(대기)).batches.some((b) => b.batchKey === 'old:d0'), '옛 초안이 증발하지 않는다');
});

// ---------- 일시정지(12-06 앱 · 서버 중복 정리) ----------

test('paused: origin-build · path-refresh · origin-plan · origin-chief는 까닭과 함께 일시정지이고, 서비스만 남고 타이머 · 경로는 만들지 않는다', async () => {
  const 목록 = JSON.parse(읽(path.join(AUTO, '목록.json'))).units;
  const 멈춤 = 목록.filter((u) => u.paused === true);
  assert.deepEqual(멈춤.map((u) => u.id).sort(), ['origin-build', 'origin-chief', 'origin-plan', 'path-refresh']);
  const 까닭 = { 'origin-build': '2026-12-06 앱·서버 중복 정리(작업 1개당 스케줄러 1개 — Claude 앱 정본 유지)', 'path-refresh': '2026-12-06 앱·서버 중복 정리(작업 1개당 스케줄러 1개 — Claude 앱 정본 유지)', 'origin-plan': '2026-12-07 판단은 Fable이 한다(서버 회차는 Opus 혼자라 기획 · 총괄을 맡기지 않는다 — Claude 앱 정본 유지)', 'origin-chief': '2026-12-07 판단은 Fable이 한다(서버 회차는 Opus 혼자라 기획 · 총괄을 맡기지 않는다 — Claude 앱 정본 유지)' };
  for (const u of 멈춤) assert.equal(u.pauseReason, 까닭[u.id]);
  const { 단위들 } = await imp('단위만들기.mjs');
  const files = 단위들();
  for (const u of 목록) {
    assert.ok(files[`${u.unit}.service`], `${u.id} 서비스는 남는다(손으로 --강제)`);
    assert.equal(Boolean(files[`${u.unit}.timer`]), u.paused !== true, `${u.id} 타이머`);
  }
  // 경로 단위(pathChanged)가 있는 단위를 멈춰도 .path를 만들지 않는다
  const 가짜 = { units: [{ ...목록.find((u) => u.id === 'tip-judge'), paused: true }] };
  assert.deepEqual(Object.keys(단위들(가짜)).sort(), ['synk-auto-tip-judge.service', 'synk-auto.slice']);
  for (const n of fs.readdirSync(path.join(AUTO, 'systemd'))) assert.ok(!fs.readFileSync(path.join(AUTO, 'systemd', n)).includes(13), `${n}은 LF`);
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-origin-build.timer')));
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-path-refresh.timer')));
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-origin-plan.timer')));
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-origin-chief.timer')));
});

test('paused: 건강판정은 일시정지 단위의 기한 초과 · 잇단 실패를 보지 않는다', async () => {
  const { 건강판정 } = await imp('lib/작업.mjs');
  const 옛 = new Date(지금ms - 100 * 3600e3).toISOString();
  const units = [{ id: 'a', maxAgeHours: 4, paused: true }, { id: 'b', maxAgeHours: 4 }];
  const runs = { a: { consecutiveFailures: 5, lastCode: 'X' }, b: { lastHealthyAt: 옛 } };
  assert.deepEqual(건강판정(units, runs, { a: 옛, b: 옛 }, 지금ms).걸림.map((x) => x.id), ['b']);
  assert.deepEqual(건강판정(units, { a: { lastHealthyAt: 옛 } }, { a: 옛 }, 지금ms).걸림, [], '기한 초과도 건너뛴다');
  assert.deepEqual(건강판정([{ id: 'a', maxAgeHours: 4 }], runs, { a: 옛 }, 지금ms).걸림.map((x) => x.id), ['a'], '멈추지 않았으면 그대로 걸린다');
});

test('paused: 강제 없이 실행하면 아무것도 부르지 않고 PAUSED(끝 코드 3 — 성공으로 오인하지 않음) · 상태 기록 없음, --강제면 돈다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const 멈춘목록 = { units: 풀린목록().units.map((u) => (u.id === 'origin-build' ? { ...u, paused: true, pauseReason: '시험' } : u)) };
  const m = 맥(w, { deps: { 목록: 멈춘목록, run: async () => { throw new Error('부르면 안 됨'); }, 만들기: () => { throw new Error('사본을 만들면 안 됨'); } } });
  const 멈춤 = await 실행('origin-build', {}, m.deps);
  assert.deepEqual(멈춤, { 끝코드: 3, 결과: { status: 'paused', code: 'PAUSED' } });
  assert.equal(멈춤.끝코드, 3, 'systemctl start · --지금실행이 성공(0)으로 보지 않는다');
  assert.equal(m.부른.length, 0);
  assert.ok(!fs.existsSync(path.join(w.p.state, 'runs', 'origin-build.json')) && !fs.readdirSync(w.p.state).some((n) => /origin-build/.test(n)), '상태를 적지 않는다(건강 점검에 흔적 없음)');
  // 실제 목록.json의 origin-build도 강제 없이는 멈춘다
  const 실제 = 맥(w, { deps: { 목록: undefined, run: async () => { throw new Error('부르면 안 됨'); } } });
  delete 실제.deps.목록;
  const 실제멈춤 = await 실행('origin-build', {}, 실제.deps);
  assert.equal(실제멈춤.결과.code, 'PAUSED');
  assert.equal(실제멈춤.끝코드, 3);
  assert.equal((await 실행('path-refresh', {}, 실제.deps)).결과.code, 'PAUSED');
  // --강제는 손으로 돌린다 — 일시정지를 지나 작업 본문까지 간다(여기서는 할 장이 없어 NO_CARD)
  const run = async (cmd, args) => (args.includes('다음') ? { code: 0, out: JSON.stringify({ 장: [], 뺀것: [] }), err: '' } : { code: 0, out: '', err: '' });
  const 강제 = await 실행('origin-build', { force: true }, 맥(w, { deps: { 목록: 멈춘목록, run } }).deps);
  assert.notEqual(강제.결과.code, 'PAUSED');
  assert.notEqual(강제.결과.status, 'paused');
});

test('paused(2차 GB2 · r2 GA2): 일시정지 안내는 --강제가 아니라 목록.json paused 해제와 설치.mjs --실행을 가리킨다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const 로그 = [];
  const 멈춘목록 = { units: 풀린목록().units.map((u) => (u.id === 'origin-build' ? { ...u, paused: true, pauseReason: '시험' } : u)) };
  const m = 맥(w, { deps: { 목록: 멈춘목록, log: (s) => 로그.push(String(s)), run: async () => { throw new Error('부르면 안 됨'); } } });
  assert.equal((await 실행('origin-build', {}, m.deps)).끝코드, 3);
  const 글 = 로그.join('\n');
  assert.match(글, /origin-build: 일시정지\(시험\) — 재개하려면 목록\.json의 paused를 해제하고 설치\.mjs --실행으로 반영한다/);
  assert.doesNotMatch(글, /손으로 돌리려면 --강제|--켜기/);
});

test('2차 GB3: 켜진 서버에 새로 깔린(일시정지를 풀어 되살아난) 타이머는 resume_install이 enable --now로 켜고, 꺼져 있던 서버는 그대로 둔다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  // install_units: 설치 직전 $UNITS에 없던 .timer · .path만 목록에 적는다(서비스 · 이미 있던 타이머는 적지 않는다)
  const d = tmp(t, 'newtimers');
  const 원본 = path.join(d, 'opt', 'app', 'tools', '자동화서버', 'systemd'), 단위 = path.join(d, 'units'), 목록 = path.join(d, 'new-timers');
  for (const n of ['synk-auto-a.service', 'synk-auto-a.timer', 'synk-auto-b.timer', 'synk-auto-c.path', 'synk-auto.slice']) write(path.join(원본, n), '[Unit]\n');
  write(path.join(단위, 'synk-auto-a.timer'), '[Unit]\n');
  const 설치 = 셸(d, `OPT='${길(path.join(d, 'opt'))}'\nUNITS='${길(단위)}'\nNEW_TIMERS='${길(목록)}'\nremove_stale_units() { :; }\ninstall() { cp "$7" "$8"; }\nsystemctl() { :; }\nsystemd-analyze() { :; }\n${셸함수('install_units')}\ninstall_units\ninstall_units`);
  assert.equal(설치.status, 0, 설치.stderr);
  assert.deepEqual(읽(목록).trim().split('\n'), ['synk-auto-b.timer', 'synk-auto-c.path'], '두 번 돌려도 한 번만 적는다');
  // resume_install: 켜진 서버면 enabled 타이머는 start, 새 타이머는 enable --now
  const 재개 = ({ 꺼짐 = false, 실패 = '' } = {}) => {
    const e = tmp(t, 'resume-new');
    write(path.join(e, 'off'), ''); write(path.join(e, 'off.install'), 꺼짐 ? 'was-off\n' : '');
    const nt = write(path.join(e, 'new-timers'), 'b.timer\nc.path\n');
    const r = 셸(e, `ETC='${길(e)}'\nNEW_TIMERS='${길(nt)}'\ntimers() { echo a.timer; echo b.timer; echo c.path; }\nmark_off() { for f in "$@"; do : > "$ETC/$f"; done; }\nsystemctl() { case "$1" in is-enabled) [ "$3" = a.timer ] ;; start) echo "start $2" ;; enable) echo "enable $2 $3"; [ "$3" != '${실패}' ] ;; stop) shift; echo "stop $*" ;; disable) shift; echo "disable $*" ;; esac; }\n${셸함수('resume_install')}\nresume_install`);
    return [r.status, r.stdout.trim().split('\n').filter((x) => /^(start|stop|enable|disable)/.test(x)), ['off', 'off.install', 'new-timers'].map((f) => fs.existsSync(path.join(e, f)))];
  };
  assert.deepEqual(재개(), [0, ['start a.timer', 'enable --now b.timer', 'enable --now c.path'], [false, false, false]]);
  assert.deepEqual(재개({ 꺼짐: true }), [0, [], [true, false, false]], '설치 전에 꺼져 있었으면 새 타이머도 켜지 않는다(--켜기가 모두 켠다)');
  assert.deepEqual(재개({ 실패: 'c.path' }), [1, ['start a.timer', 'enable --now b.timer', 'enable --now c.path', 'stop a.timer b.timer c.path', 'disable b.timer'], [true, true, true]],
    '새 타이머를 켜다 실패하면 켠 것을 멈추고 새로 enable한 것은 되돌리며 목록은 남긴다');
  // 실제 원본은 모두 LF
  assert.ok(!fs.readFileSync(path.join(AUTO, '서버준비.sh')).includes(13), '서버준비.sh는 LF');
});

// ---------- 답장 초안 r5 GA4(초안오류더하기) ----------

test('답장 초안 r5 GA4: 대기열 EACCES와 복구 파일 EISDIR이 겹치면 draftQueueError에 두 오류가 모두 남는다(뒤 오류가 앞 오류를 덮지 않는다)', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json'), 옛예고 = path.join(dir, 'last-batch.json');
  write(path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md'), '## 메일 요약\n\n- 1통\n\n<!-- batch:old -->\n');
  write(옛예고, JSON.stringify({ batchKey: 'old', date: '2026-12-04', accounts: {}, at: 지금ms - 86_400_000, important: [],
    drafts: [{ 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: 옛', 본문: '옛 회신입니다.', 확인필요: [] }] }));
  fs.mkdirSync(path.join(예고, '안'), { recursive: true }); // 복구 파일 자리에 폴더: EISDIR
  // 대기열 읽기는 권한 오류(EACCES)로 실패한다
  const 본읽기 = fs.readFileSync;
  fs.readFileSync = function (f, ...rest) {
    if (typeof f === 'string' && path.resolve(f) === path.resolve(대기)) throw Object.assign(new Error(`EACCES: permission denied, open '${f}'`), { code: 'EACCES' });
    return 본읽기.call(this, f, ...rest);
  };
  t.after(() => { fs.readFileSync = 본읽기; });
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async (x) => s.초안답(JSON.parse(x)) });
  fs.readFileSync = 본읽기;
  assert.equal(r.status, 'ok');
  assert.match(r.detail.draftQueueError, /EACCES/);
  assert.match(r.detail.draftQueueError, /EISDIR|EPERM/);
  assert.equal(new Set(r.detail.draftQueueError.split('; ')).size, r.detail.draftQueueError.split('; ').length, '같은 오류는 한 번만 적는다');
  assert.ok(r.detail.draftQueueError.length <= 160);
  assert.equal(r.detail.legacyDraftsHeld, 1);
});

// GPT-B P1: 야간QA는 회차마다 고유 임시 파일로 영수증을 받고, 도구 안쪽 시간 넘김은 서버 상태를 실패로 남긴다.
async function 야간QA마당(t, 자식) {
  const { p } = await 서버폴더(t);
  const { 야간QA작업 } = await imp('bin/실행.mjs');
  const 방 = path.join(p.exports, 'qa');
  const 지금 = Date.parse('2026-12-06T18:30:00Z'); // 12-07 03:30 KST
  const 받은인자 = [];
  const c = {
    p, now: () => 지금, node: process.execPath, log: () => {}, heavyWaitMs: 0,
    sync: () => ({ head: 'abc123', warning: null }), childEnv: (e = {}) => e,
    run: async (cmd, args) => { 받은인자.push(args); const 출력 = args[args.indexOf('--출력') + 1]; return 자식(출력); },
  };
  return { c, 방, 지금, 받은인자, 야간QA작업 };
}

test('회귀 GPT-B P1 #1: 같은 날 앞 회차 영수증이 있어도 이번 자식이 아무것도 안 쓰고 죽으면 REPORT_MISSING이고 latest.json은 그대로다', async (t) => {
  const { c, 방, 지금, 받은인자, 야간QA작업 } = await 야간QA마당(t, () => ({ code: 1, out: '', err: 'boom' }));
  const 앞 = JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: new Date(지금 - 30_000).toISOString(), summary: { total: 3, failed: 0 } });
  write(path.join(방, '2026-12-07.json'), 앞);
  write(path.join(방, 'latest.json'), '{"old":true}');
  const r = await 야간QA작업(c);
  assert.equal(r.status, 'failed');
  assert.equal(r.code, 'REPORT_MISSING');
  const 출력 = 받은인자[0][받은인자[0].indexOf('--출력') + 1];
  assert.notEqual(출력, path.join(방, '2026-12-07.json'), '날파일을 직접 넘기면 안 된다');
  assert.match(path.basename(출력), /^\.run-\d+-[a-z0-9]+-[a-z0-9]+\.json$/);
  assert.equal(읽(path.join(방, 'latest.json')), '{"old":true}');
  assert.equal(읽(path.join(방, '2026-12-07.json')), 앞);
  assert.deepEqual(fs.readdirSync(방).filter((n) => n.startsWith('.run-')), [], '임시 파일이 남으면 안 된다');
});

test('회귀 GPT-B P1 #2: 야간QA가 timeout 영수증을 쓰고 끝 코드 1이면 날파일과 latest.json은 갱신되지만 상태는 failed/TIMEOUT이다', async (t) => {
  let 영수증;
  const { c, 방, 지금, 야간QA작업 } = await 야간QA마당(t, (출력) => {
    영수증 = JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: new Date(지금 + 5_000).toISOString(), summary: { total: 5, failed: 1, skipped: 2 }, failures: [{ kind: 'timeout', page: '/x' }] });
    fs.writeFileSync(출력, 영수증);
    return { code: 1, out: 'partial', err: '' };
  });
  const r = await 야간QA작업(c);
  assert.equal(r.status, 'failed');
  assert.equal(r.code, 'TIMEOUT');
  assert.equal(r.detail.total, 5);
  assert.equal(읽(path.join(방, '2026-12-07.json')), 영수증);
  assert.equal(읽(path.join(방, 'latest.json')), 영수증);
  assert.deepEqual(fs.readdirSync(방).filter((n) => n.startsWith('.run-')), []);
});

test('야간QA: 새 영수증이 시간 넘김 없이 나오면 ok로 날파일과 latest.json에 베낀다', async (t) => {
  const { c, 방, 지금, 야간QA작업 } = await 야간QA마당(t, (출력) => {
    fs.writeFileSync(출력, JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: new Date(지금).toISOString(), summary: { total: 2, failed: 0 }, failures: [] }));
    return { code: 0, out: '', err: '' };
  });
  const r = await 야간QA작업(c);
  assert.equal(r.status, 'ok');
  assert.equal(r.code, null);
  assert.ok(fs.existsSync(path.join(방, '2026-12-07.json')) && fs.existsSync(path.join(방, 'latest.json')));
});

test('SNS 댓글 자동 소통 단위: 기본은 섀도(--초안만), 환경변수 · /etc/synk-auto/sns-comment-mode 파일이 run일 때만 --실행(state/의 mode 파일은 무시), 리포 쓰기, 지금실행은 synk-auto-sns-comment 단위를 넘긴다(12-07)', async (t) => {
  const { 댓글모드, 작업표 } = await imp('lib/작업.mjs');
  assert.equal(typeof 작업표['sns-comment-auto'], 'function');
  const root = tmp(t, 'sns-comment');
  const etc = path.join(root, 'etc'), 방 = path.join(root, 'state', 'sns-comment-auto');
  fs.mkdirSync(etc, { recursive: true }); fs.mkdirSync(방, { recursive: true });
  const c = (env = {}) => ({ env, p: { etc, state: path.join(root, 'state') } });
  assert.equal(댓글모드(c()), '--초안만');
  assert.equal(댓글모드(c({ SYNK_SNS_COMMENT_MODE: 'run' })), '--실행');
  // GC1 · CC4: 서비스 사용자가 쓸 수 있는 state/ 안의 mode 파일로는 실제 게시를 켜지 못한다
  fs.writeFileSync(path.join(방, 'mode'), 'run\n');
  assert.equal(댓글모드(c()), '--초안만', 'state/sns-comment-auto/mode는 스위치가 아니다');
  fs.writeFileSync(path.join(etc, 'sns-comment-mode'), 'run\n');
  assert.equal(댓글모드(c()), '--실행');
  assert.equal(댓글모드(c({ SYNK_SNS_COMMENT_MODE: 'draft' })), '--초안만', '환경변수가 파일보다 먼저');
  assert.equal(댓글모드({ env: {} }), '--초안만', 'etc 경로가 없으면 섀도');
  // GC12: c.sync()가 공용 리포를 당겨 맞추므로 리포 쓰기 · 익명 이름 후보 내보내기 칸이 열려 있어야 한다
  const { 단위들 } = await imp('단위만들기.mjs');
  assert.match(단위들()['synk-auto-sns-comment.service'], /^ReadWritePaths=\/srv\/synk-auto\/state \/srv\/synk-auto\/repo \/srv\/synk-auto\/exports\/name-queue$/m);
  const m = await imp('설치.mjs');
  assert.deepEqual([m.runNowTimeout('sns-comment-auto').unit, m.runNowTimeout('synk-auto-sns-comment').id], ['synk-auto-sns-comment', 'sns-comment-auto']);
  const sh = 읽(path.join(AUTO, '서버준비.sh'));
  assert.match(sh, /run-now\)\s+run_now "\$\{1:-\}" "\$\{2:-\}" "\$\{3:-\}"/);
  assert.ok(sh.includes('[ -e "$ETC/sns-comment-mode" ] && { chown root:root "$ETC/sns-comment-mode"; chmod 0644 "$ETC/sns-comment-mode"; }'), '스위치 파일은 root 것');
});

test('GB12 · GC1: 작업표[sns-comment-auto]를 직접 돌리면 기본은 자식에 --초안만, etc/sns-comment-mode가 run일 때만 --실행을 넘기고 상태 폴더는 0700으로 격리한다(12-07)', async (t) => {
  const { 맥락, 작업표 } = await imp('lib/작업.mjs');
  const root = tmp(t, 'sns-comment-job');
  const p = { etc: path.join(root, 'etc'), state: path.join(root, 'state'), repo: path.join(root, 'repo'), cred: path.join(root, 'cred') };
  for (const d of [p.etc, p.state, p.repo]) fs.mkdirSync(d, { recursive: true });
  write(path.join(p.cred, 'claude-keys.json'), JSON.stringify(번들()));
  write(path.join(p.cred, 'workspace.json'), '{}');
  write(path.join(p.cred, 'telegram.env'), 'X=1\n');
  const 부른 = [];
  const c = 맥락({
    p, env: {}, log: () => {}, sync: () => ({ ok: true, head: 'abc123' }),
    run: async (cmd, args, o) => { 부른.push({ args, env: o.env }); return { code: 0, out: JSON.stringify({ status: 'ok', counts: { hold: 1 } }), err: '' }; },
  });
  const 방 = path.join(p.state, 'sns-comment-auto');
  const r1 = await 작업표['sns-comment-auto'](c);
  assert.equal(r1.status, 'ok');
  assert.equal(r1.detail.mode, '--초안만');
  assert.ok(부른[0].args.some((a) => /sns댓글소통[\\/]실행\.js$/.test(a)), '리포의 실행.js를 부른다');
  assert.ok(부른[0].args.includes('--초안만') && !부른[0].args.includes('--실행'), '기본은 섀도');
  assert.equal(부른[0].env.SYNK_SNS_COMMENT_STATE, 방);
  if (process.platform !== 'win32') assert.equal(fs.statSync(방).mode & 0o777, 0o700, '상태 폴더는 synk-auto 전용 0700');
  // state/ 안의 mode 파일은 스위치가 아니다
  write(path.join(방, 'mode'), 'run\n');
  await 작업표['sns-comment-auto'](c);
  assert.ok(부른[1].args.includes('--초안만'));
  write(path.join(p.etc, 'sns-comment-mode'), 'run\n');
  const r3 = await 작업표['sns-comment-auto'](c);
  assert.equal(r3.detail.mode, '--실행');
  assert.ok(부른[2].args.includes('--실행') && !부른[2].args.includes('--초안만'), 'etc 스위치가 run일 때만 실제 게시');
  write(path.join(p.etc, 'sns-comment-mode'), 'draft\n');
  await 작업표['sns-comment-auto'](c);
  assert.ok(부른[3].args.includes('--초안만'), 'draft로 되돌리면 다시 섀도');
  // 12-08: 스팸 · 광고 자동 삭제 킬 스위치는 설정돼 있을 때만 자식에 넘긴다
  assert.equal(Object.hasOwn(부른[3].env, 'SYNK_SNS_SPAM_DELETE'), false, '설정이 없으면 넘기지 않는다');
  c.env.SYNK_SNS_SPAM_DELETE = 'off';
  await 작업표['sns-comment-auto'](c);
  assert.equal(부른[4].env.SYNK_SNS_SPAM_DELETE, 'off');
  // GD5 — 실제 삭제가 일어나는 --실행 모드에서도 킬 스위치가 자식 env에 그대로 전달된다
  write(path.join(p.etc, 'sns-comment-mode'), 'run\n');
  const r6 = await 작업표['sns-comment-auto'](c);
  assert.equal(r6.detail.mode, '--실행');
  assert.ok(부른[5].args.includes('--실행') && !부른[5].args.includes('--초안만'));
  assert.equal(부른[5].env.SYNK_SNS_SPAM_DELETE, 'off', '--실행에서도 SYNK_SNS_SPAM_DELETE=off를 넘긴다');
  // 서버준비.sh tmpfiles가 상태 폴더를 synk-auto 전용 0700으로 만든다
  assert.ok(읽(path.join(AUTO, '서버준비.sh')).includes('\nd $ROOT/state/sns-comment-auto 0700 $BASE $BASE -\n'));
  assert.ok(읽(path.join(AUTO, '서버준비.sh')).includes('\nd $ROOT/exports/name-queue 2750 $BASE $EXPORT_GROUP 60d\n'));
});

test('손글씨이름 후보 연동(12-08): 내보내기읽기.py는 name-queue/requests.json만 읽고, sns-comment-auto는 SYNK_HANDWRITING_EXPORT_DIR을 넘긴다', async (t) => {
  const python = 파이썬찾기();
  assert.ok(python, '이 시험에는 python이 있어야 한다');
  const d = tmp(t, 'name-export-read'), 뿌리 = path.join(d, 'exports');
  const 본문 = JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T00:00:00Z', items: [{ keyHash: '0123456789abcdef', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] }] }) + '\n';
  write(path.join(뿌리, 'name-queue', 'requests.json'), 본문);
  write(path.join(뿌리, 'name-queue', 'other.json'), '{"x":1}');
  write(path.join(뿌리, 'name-queue', 'sub', 'requests.json'), '{"x":2}');
  const 돌림 = (입력) => {
    const r = spawnSync(python, ['-I', 읽기글], { input: JSON.stringify(입력), encoding: 'utf8', env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: 뿌리 } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const 목 = 돌림({ mode: 'list' });
  assert.deepEqual(목.entries.map((e) => e.rel), ['name-queue/requests.json'], 'requests.json만 목록에 노출');
  const 읽음 = 돌림({ mode: 'read', rels: ['name-queue/requests.json', 'name-queue/other.json', 'name-queue/sub/requests.json'], fileLimit: 1 << 20, cap: 1 << 20 }).files;
  assert.equal(Buffer.from(읽음[0].body, 'base64').toString('utf8'), 본문);
  assert.equal(읽음[1].error, 'BAD_PATH');
  assert.equal(읽음[2].error, 'BAD_PATH');

  // 작업표['sns-comment-auto']가 exports/name-queue 폴더를 만들고 SYNK_HANDWRITING_EXPORT_DIR을 자식에 넘긴다
  const { 맥락, 작업표 } = await imp('lib/작업.mjs');
  const root = tmp(t, 'sns-name-env');
  const p = { etc: path.join(root, 'etc'), state: path.join(root, 'state'), repo: path.join(root, 'repo'), cred: path.join(root, 'cred'), exports: path.join(root, 'exports') };
  for (const x of [p.etc, p.state, p.repo, p.exports]) fs.mkdirSync(x, { recursive: true });
  write(path.join(p.cred, 'claude-keys.json'), JSON.stringify(번들()));
  write(path.join(p.cred, 'workspace.json'), '{}');
  write(path.join(p.cred, 'telegram.env'), 'X=1\n');
  let 받은환경 = null;
  const c = 맥락({
    p, env: {}, log: () => {}, sync: () => ({ ok: true, head: 'abc123' }),
    run: async (_cmd, _args, o) => { 받은환경 = o.env; return { code: 0, out: JSON.stringify({ status: 'ok', counts: {} }), err: '' }; },
  });
  const r = await 작업표['sns-comment-auto'](c);
  assert.equal(r.status, 'ok');
  assert.equal(받은환경.SYNK_HANDWRITING_EXPORT_DIR, path.join(p.exports, 'name-queue'));
  assert.ok(fs.existsSync(path.join(p.exports, 'name-queue')));

  // exports/name-queue 준비 실패(파일이 자리 차지)여도 sns-comment-auto 본 실행은 비차단 통과
  const rootBad = tmp(t, 'sns-name-env-bad');
  const pBad = { etc: path.join(rootBad, 'etc'), state: path.join(rootBad, 'state'), repo: path.join(rootBad, 'repo'), cred: path.join(rootBad, 'cred'), exports: path.join(rootBad, 'exports') };
  for (const x of [pBad.etc, pBad.state, pBad.repo, pBad.exports]) fs.mkdirSync(x, { recursive: true });
  write(path.join(pBad.cred, 'claude-keys.json'), JSON.stringify(번들()));
  write(path.join(pBad.cred, 'workspace.json'), '{}');
  write(path.join(pBad.cred, 'telegram.env'), 'X=1\n');
  write(path.join(pBad.exports, 'name-queue'), 'blocking-file');
  let 받은환경2 = null;
  const cBad = 맥락({
    p: pBad, env: {}, log: () => {}, sync: () => ({ ok: true, head: 'abc123' }),
    run: async (_cmd, _args, o) => { 받은환경2 = o.env; return { code: 0, out: JSON.stringify({ status: 'ok', counts: {} }), err: '' }; },
  });
  const rBad = await 작업표['sns-comment-auto'](cBad);
  assert.equal(rBad.status, 'ok');
  assert.equal(받은환경2.SYNK_HANDWRITING_EXPORT_DIR, undefined, '폴더 준비 실패 시 env 생략 후 본 작업 진행');

  // 서버준비.sh deploy_all에서 ensure_dirs(tmpfiles --create)가 install_units보다 앞선다
  const sh = 읽(path.join(AUTO, '서버준비.sh'));
  const deployFn = sh.slice(sh.indexOf('deploy_all()'));
  assert.ok(deployFn.indexOf('ensure_dirs') >= 0 && deployFn.indexOf('install_units') > deployFn.indexOf('ensure_dirs'), 'tmpfiles 디렉터리 생성이 단위 설치보다 먼저');
});

test('손글씨이름 후보 받기(12-08): 엄격 검증 · 멱등 병합 · 올리기 실패 시 미룸 재시도 · 깨진 이력 파일 fail-closed', async (t) => {
  const { 받을칸인가, 이름내보내기검증, 기본이름합치기, 설정, 받기 } = 받기모듈();
  assert.equal(받을칸인가('name-queue/requests.json'), true);
  assert.equal(받을칸인가('name-queue/other.json'), false);
  assert.equal(받을칸인가('name-queue/sub/requests.json'), false);
  const 좋은항목 = { keyHash: 'aaaaaaaaaaaaaaaa', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] };
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [좋은항목] }), true);
  assert.equal(이름내보내기검증({ schema: 'wrong/v1', items: [좋은항목] }), false);
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', extra: 1, items: [좋은항목] }), false, '상위 추가 키 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, author: 'pii' }] }), false, '허용 5키 외 PII 키 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, keyHash: ['aaaaaaaaaaaaaaaa'] }] }), false, '배열 강제 변환 우회 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, keyHash: 'short' }] }), false);
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, date: '2026-02-30' }] }), false, '없는 달력 날짜 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, 이름: 'А'.repeat(41) }] }), false);
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, 음절: ['아', '누'] }] }), false, '음절·한글 불일치 거절');
  const 오백일 = Array.from({ length: 501 }, (_, i) => ({ ...좋은항목, keyHash: i.toString(16).padStart(16, '0') }));
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: 오백일 }), true, 'GA3: 500건 초과(501건) 정상 허용');
  const 오천 = Array.from({ length: 5000 }, (_, i) => ({ ...좋은항목, keyHash: i.toString(16).padStart(16, '0') }));
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: 오천 }), true, 'GA8: 정확히 5000건 상한 허용');
  const 오천일 = Array.from({ length: 5001 }, (_, i) => ({ ...좋은항목, keyHash: i.toString(16).padStart(16, '0') }));
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: 오천일 }), false, 'GA3/GA8: 5000건 상한 초과(5001건) 거절');

  // 임시 origin 저장소로 E2E 병합 · 푸시 실패 미룸 · 깨진 이력 fail-closed 검증
  const 초기장부 = JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', 설명: '시험', 갱신: '2026-12-07', 후보: [] }, null, 2) + '\n';
  const w = await 세상(t, { 'docs/마케팅/기획장부/손글씨이름_후보.json': 초기장부 });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  const 올려진 = [];
  const 페이로드1 = Buffer.from(JSON.stringify({
    schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T01:00:00Z',
    items: [
      { keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] },
      { keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] }, // 배치 내 중복
      { keyHash: '2222222222222222', date: '2026-12-07', 이름: 'Батбаяр', 한글: '바트바야르', 음절: ['바', '트', '바', '야', '르'] },
    ],
  }, null, 2) + '\n');
  let 원격본문 = 페이로드1;
  const 읽기목 = async (req) => {
    if (req.mode === 'list') return { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] };
    return { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] };
  };
  let 푸시실패 = true;
  const 올리기목 = (사본, 파일들, 메시지) => {
    if (푸시실패) return { ok: false, error: 'ETIMEDOUT' };
    const 내용 = JSON.parse(읽(path.join(사본, 'docs', '마케팅', '기획장부', '손글씨이름_후보.json')));
    올려진.push({ 파일들, 메시지, 내용 });
    // origin에 실제로 반영해 다음 회차가 최신 장부를 보게 한다
    w.커밋('docs/마케팅/기획장부/손글씨이름_후보.json', JSON.stringify(내용, null, 2) + '\n', 메시지);
    return { ok: true, error: null };
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });

  // 1) 올리기 일시 실패 → 미룸(이력 · 지문 미기록, 다음 회차 자동 재시도)
  const rFail = await 받기돌림();
  assert.equal(rFail.코드, 1);
  assert.deepEqual(rFail.요약.미룸, ['name-queue/requests.json(PUSH_RETRY)']);
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  assert.equal(fs.existsSync(cfg.자리.이름이력), false);
  assert.equal(fs.existsSync(cfg.자리.이름지문), false);

  // 2) 올리기 복구 → 병합 · 푸시 성공, 배치 중복 1건 제거(요청수 각 1) + 장부에 반영이력 함께 커밋
  푸시실패 = false;
  const rOk = await 받기돌림();
  assert.equal(rOk.코드, 0, JSON.stringify(rOk));
  assert.equal(올려진.length, 1);
  assert.deepEqual(올려진[0].파일들, ['docs/마케팅/기획장부/손글씨이름_후보.json']);
  assert.deepEqual(올려진[0].내용.후보.map((x) => [x.이름, x.요청수, x.최근요청일]), [['Анужин', 1, '2026-12-08'], ['Батбаяр', 1, '2026-12-07']]);
  // GF2: 날짜마다 받아들인 키를 그 날짜 반영과 함께 적으니 순서는 날짜순(12-07 → 12-08)
  assert.deepEqual([...올려진[0].내용.반영이력].sort(), ['1111111111111111', '2222222222222222']);
  assert.deepEqual([...JSON.parse(읽(cfg.자리.이름이력)).seen].sort(), ['mn:1111111111111111', 'mn:2222222222222222'], 'GF1 — 로컬 캐시는 언어:키');

  // 3) 같은 내용 재실행 → 지문 일치로 그대로(올리기 추가 호출 0)
  const rSame = await 받기돌림();
  assert.equal(rSame.코드, 0);
  assert.equal(rSame.요약.그대로, 1);
  assert.equal(올려진.length, 1);

  // 3b) 로컬 이력 · 지문 파일을 모두 지워도 원격 장부의 반영이력 덕분에 중복 가산 0 · 푸시 0 · 로컬 이력 자동 복구
  fs.rmSync(cfg.자리.이름이력, { force: true });
  fs.rmSync(cfg.자리.이름지문, { force: true });
  const rAfterWipe = await 받기돌림();
  assert.equal(rAfterWipe.코드, 0, JSON.stringify(rAfterWipe));
  assert.equal(rAfterWipe.요약.그대로, 1);
  assert.equal(올려진.length, 1, '원격 반영이력으로 중복 가산 · 불필요 푸시 차단');
  assert.deepEqual([...JSON.parse(읽(cfg.자리.이름이력)).seen].sort(), ['mn:1111111111111111', 'mn:2222222222222222'], 'GF1 — 로컬 캐시는 언어:키');

  // 4) 새 요청 1건 추가(기존 2건 유지) → 새 1건만 반영(중복 가산 없음)
  원격본문 = Buffer.from(JSON.stringify({
    schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T02:00:00Z',
    items: [
      { keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] },
      { keyHash: '2222222222222222', date: '2026-12-07', 이름: 'Батбаяр', 한글: '바트바야르', 음절: ['바', '트', '바', '야', '르'] },
      { keyHash: '3333333333333333', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] },
    ],
  }, null, 2) + '\n');
  const rAdd = await 받기돌림();
  assert.equal(rAdd.코드, 0, JSON.stringify(rAdd));
  assert.equal(올려진.length, 2);
  assert.deepEqual(올려진[1].내용.후보.map((x) => [x.이름, x.요청수]), [['Анужин', 2], ['Батбаяр', 1]]);

  // 5) 이력 파일이 깨졌을 때(스키마 불일치 · 비문자 원소)는 지문이 같아도 건너뛰지 않고 fail-closed(SEEN_UNREADABLE)
  write(cfg.자리.이름이력, JSON.stringify({ schema: 'wrong', seen: [null, {}] }));
  const rBadSeenSameSha = await 받기돌림();
  assert.equal(rBadSeenSameSha.코드, 1);
  assert.deepEqual(rBadSeenSameSha.요약.미룸, ['name-queue/requests.json(SEEN_UNREADABLE)']);
  write(cfg.자리.이름이력, '{broken json');
  const rCorrupt = 기본이름합치기(cfg, { schema: 'synk-handwriting-export/v1', items: [{ keyHash: '4444444444444444', date: '2026-12-08', 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'] }] });
  assert.deepEqual(rCorrupt, { 결과: '미룸', 까닭: 'SEEN_UNREADABLE' });

  // 6) 영구 푸시 오류(hook declined)는 미룸이 아니라 실패로 기록한다
  fs.rmSync(cfg.자리.이름이력, { force: true });
  fs.rmSync(cfg.자리.이름지문, { force: true });
  원격본문 = Buffer.from(JSON.stringify({
    schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T03:00:00Z',
    items: [{ keyHash: '5555555555555555', date: '2026-12-08', 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'] }],
  }, null, 2) + '\n');
  const rPermFail = await 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: () => ({ ok: false, error: 'remote: hook declined' }), 알림: () => ({ ok: true }), 대기패치안함: true });
  assert.equal(rPermFail.코드, 1);
  assert.equal(rPermFail.요약.미룸.length, 0);
  assert.ok(rPermFail.요약.실패.some((x) => x.includes('PUSH_FAILED')));
});

// ---------- 디스크 자동 정리(12-10) ----------
const 정리글 = () => /<<'SYNK_DISK_GC'\n([\s\S]*?)^SYNK_DISK_GC$/m.exec(준비글())[1];
/** 정리 스크립트를 임시 폴더로 옮겨 가짜 docker · systemctl로 돌린다(루트 자리는 모두 임시 폴더로 바꾼다). */
// Windows Git Bash의 ln -sfn이 진짜 심볼릭 링크를 만들게 한다(기존 MSYS의 다른 토큰은 두고 winsymlinks만 바꾼다) — 셸에 $env:MSYS를 따로 두지 않아도 고리 시험이 돈다
const 고리셸환경 = () => {
  if (process.platform !== 'win32') return process.env;
  const 토큰 = String(process.env.MSYS || '').split(/\s+/).filter((x) => x && !/^winsymlinks(?::|$)/.test(x));
  return { ...process.env, MSYS: [...토큰, 'winsymlinks:nativestrict'].join(' ') };
};
function 정리판(t) {
  const d = tmp(t, 'disk-gc');
  // Git Bash의 readlink -f가 내는 꼴(/tmp/… · /c/…)로 맞춘다
  const R = process.platform === 'win32' ? spawnSync(gitBash(), ['-c', 'cygpath -u "$1"', 'sh', d], { encoding: 'utf8' }).stdout.trim() : d;
  const bin = path.join(d, 'bin'), 기록 = path.join(d, 'calls.log');
  const 가짜 = (n, 글) => { const f = write(path.join(bin, n), `#!/bin/bash\n${글}\n`); fs.chmodSync(f, 0o755); };
  for (const x of ['run', 'root', 'etc/synk-auto', 'opt/synk/releases', 'opt/synk/ha-maintenance/light', 'srv/synk-auto/state', 'srv/synk-auto/work', 'c']) fs.mkdirSync(path.join(d, x), { recursive: true });
  fs.writeFileSync(기록, '');
  write(path.join(d, 'proc/self/mountinfo'), '22 1 8:1 / / rw - ext4 /dev/sda1 rw\n');
  // on-log가 있으면 기록 한 줄마다 부른다(정리하는 사이에 세상이 바뀌는 것을 흉내 낸다)
  가짜('logger', `echo "logger $*" >> '${R}/calls.log'\n[ ! -e '${R}/on-log' ] || . '${R}/on-log'`);
  for (const n of ['journalctl', 'apt-get']) 가짜(n, `echo "${n} $*" >> '${R}/calls.log'`);
  // 8 = 설치 잠금 묻기 · 9 = 정리 자신의 잠금
  가짜('flock', `case "$*" in *8) [ ! -e '${R}/install-locked' ] ;; *) [ ! -e '${R}/gc-locked' ] ;; esac`);
  가짜('systemctl', `[ ! -e '${R}/systemctl-fail' ] || exit 1\ncase "$*" in *synk-auto-*) cat '${R}/auto-units' 2>/dev/null ;; *) cat '${R}/units' 2>/dev/null ;; esac\nexit 0`);
  가짜('runuser', 'while [ "$1" != -- ]; do shift; done\nshift\nexec "$@"');
  // 컨테이너 하나 = c/<id>.info 한 줄 + c/<id>.args + c/<id>.mounts(「종류 쓰기 목적지 원본」 줄들)
  가짜('docker', `[ ! -e '${R}/docker-fail' ] || exit 1
cd '${R}/c' || exit 1
case "$1" in
  ps) for f in *.info; do [ -e "$f" ] && echo "\${f%.info}"; done; exit 0 ;;
  inspect) fmt=$5; shift 5; for id in "$@"; do case "$fmt" in *Config.Image*) cat "$id.info" ;; *Config.Cmd*) cat "$id.args" ;; *Destination*) cat "$id.mounts" ;; *) cut -d' ' -f4- "$id.mounts" ;; esac || exit 1; done ;;
  rm) echo "docker $*" >> '${R}/calls.log'; id=\${@: -1}; rm -f "$id.info" "$id.args" "$id.mounts" ;;
  *) echo "docker $*" >> '${R}/calls.log'; exit 1 ;;
esac`);
  const 글 = (바꿈 = (s) => s) => 바꿈(정리글()).replace(/^export PATH=.*$/m, `export PATH='${R}/bin':/usr/bin:/bin:"$PATH"`).replace(/(?<![\w'/])\/(opt\/synk|srv\/synk-auto|run\/|root\/|etc\/synk-auto|proc\/self|var\/lib\/synk-auto)/g, `${R}/$1`);
  const 전 = (시간) => (typeof 시간 === 'string' ? 시간 : 시간 === null ? '0001-01-01T00:00:00Z' : new Date(Date.now() - 시간 * 3600e3).toISOString());
  return {
    d, R, 글,
    폴더: (rel, 일전) => { const p = path.join(d, rel); write(path.join(p, 'sub', 'f.txt'), 'x'); const w = new Date(Date.now() - 일전 * 86400e3); fs.utimesSync(p, w, w); },
    /** 기본값은 하루 넘게 멈춘 고아 시험 컨테이너. mounts: [목적지, 원본, 종류 = bind, 쓰기 = false]. 원본이 「!」로 시작하면 있는 그대로 쓴다. */
    컨테이너: (id, { image = 'synk-company-pulse:abc', running = false, created = 48, started = 48, finished = running ? null : 47, network = 'none', ports = 0, publish = false, args = ['node', '--test', 'a.test.js'], mounts = [], status = running ? 'running' : started === null ? 'created' : 'exited' }) => {
      write(path.join(d, 'c', `${id}.info`), `${image}|${running}|${전(created)}|${전(started)}|${전(finished)}|${network}|${ports}|${publish}|${status}\n`);
      write(path.join(d, 'c', `${id}.args`), `${args.join('\n')}\n\n`);
      write(path.join(d, 'c', `${id}.mounts`), `${mounts.map(([dst, src, type = 'bind', rw = false]) => `${type} ${rw} ${dst} ${src.startsWith('!') ? src.slice(1) : R + src}`).join('\n')}\n\n`);
    },
    둠: (rel, v = '') => write(path.join(d, rel), v),
    치움: (rel) => fs.rmSync(path.join(d, rel), { recursive: true }),
    남은: (rel) => fs.readdirSync(path.join(d, rel)).sort(),
    부른: () => 읽(기록),
    // r3 GA10: -f 없이만 지운다(돌기 시작한 컨테이너는 docker가 거절한다)
    지운컨테이너: () => { assert.doesNotMatch(읽(기록), /^docker rm -f/m); return (읽(기록).match(/^docker rm .*$/gm) || []).map((x) => x.slice('docker rm '.length)).sort(); },
    돌림: (바꿈) => { const f = write(path.join(d, 'gc.sh'), 글(바꿈)); const r = spawnSync(gitBash(), [길(f)], { encoding: 'utf8', env: 고리셸환경() }); assert.equal(r.status, 0, r.stderr); return r; },
  };
}
const 릴리스 = 'opt/synk/releases', 작업방 = 'opt/synk/ha-maintenance/light';
const 시험물림 = (n) => [['/candidate', `/opt/synk/releases/${n}`], ['/parent', '/opt/synk/releases/r0']];

test('디스크 정리 설치: 저널 상한 · 스크립트 · systemd 타이머를 원자적으로 쓰고, 실패는 숨기지 않는다(GA12 · GA13 · GA14)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const s = 준비글(), d = tmp(t, 'ensure-gc');
  assert.ok(!s.includes('\r'));
  const 배포 = 셸함수('deploy_all');
  assert.ok(배포.indexOf('ensure_dirs') < 배포.indexOf('ensure_disk_gc') && 배포.indexOf('ensure_disk_gc') < 배포.indexOf('resume_install'));
  for (const x of ['etc/systemd/journald.conf.d', 'etc/systemd/system', 'etc/cron.daily', 'usr/local/sbin']) fs.mkdirSync(path.join(d, x), { recursive: true });
  const 스크립트 = /^disk_gc_script\(\) \{\n[\s\S]*?^SYNK_DISK_GC\n\}$/m.exec(s)[0];
  const 함수 = 셸함수('ensure_disk_gc').replace(/\/(etc|usr\/local)\//g, `${길(d)}/$1/`);
  const 해 = (더 = '') => 셸(d, `systemctl() { echo "systemctl $*"; }\ninstall() { :; }\nchown() { echo "chown $1 \${2##*/}"; }\nchmod() { echo "chmod $1 \${2##*/}"; }\n${스크립트}\n${셸함수('disk_gc_service')}\n${셸함수('disk_gc_timer')}\n${셸함수('put_root_file')}\n${함수}\n${더}\nensure_disk_gc\necho DONE`);
  const conf = path.join(d, 'etc/systemd/journald.conf.d/synk-auto.conf'), 옛크론 = write(path.join(d, 'etc/cron.daily/synk-auto-disk-gc'), 'x');
  // journald 재적용이 실패하면 설치가 멈추고, 설정을 걷어 다음 설치가 다시 적용한다
  const 저널실패 = 해('systemctl() { [ "$1" != reload-or-restart ]; }');
  assert.deepEqual([저널실패.status, fs.existsSync(conf)], [1, false]);
  assert.match(저널실패.stderr, /저널 상한을 적용하지 못했다/);
  // r3 GA7: 기존 설정이 있었으면 걷지 않고 원래 내용으로 되돌린다(백업 임시 파일도 남지 않는다)
  write(conf, '[Journal]\nSystemMaxUse=300M\n');
  const 되돌림 = 해('systemctl() { [ "$1" != reload-or-restart ]; }');
  assert.equal(되돌림.status, 1);
  assert.match(되돌림.stderr, /저널 상한을 적용하지 못했다/);
  assert.equal(읽(conf), '[Journal]\nSystemMaxUse=300M\n', '기존 설정을 그대로 되살린다');
  assert.deepEqual(fs.readdirSync(path.dirname(conf)), ['synk-auto.conf'], '백업 · 임시 파일이 남지 않는다');
  fs.rmSync(conf);
  const 첫 = 해();
  assert.equal(첫.status, 0, 첫.stderr);
  assert.match(첫.stdout, /systemctl reload-or-restart systemd-journald\n[\s\S]*systemctl daemon-reload\nsystemctl enable --now synk-disk-gc\.timer\n[\s\S]*DONE/);
  assert.equal(읽(conf), '[Journal]\nSystemMaxUse=150M\nMaxRetentionSec=14day\n');
  assert.equal(읽(path.join(d, 'usr/local/sbin/synk-auto-disk-gc')), 정리글());
  assert.match(첫.stdout, /chown root:root \.synk-auto-disk-gc\.\w+\nchmod 0755/);
  for (const n of ['synk-auto.conf', 'synk-disk-gc.service', 'synk-disk-gc.timer']) assert.match(첫.stdout, new RegExp(`chown root:root \\.${n.replaceAll('.', '\\.')}\\.\\w+\\nchmod 0644`), n);
  const 타이머 = 읽(path.join(d, 'etc/systemd/system/synk-disk-gc.timer')), 단위 = 읽(path.join(d, 'etc/systemd/system/synk-disk-gc.service'));
  assert.match(타이머, /^OnCalendar=\*-\*-\* 04:15:00 Asia\/Seoul\nPersistent=true$/m);
  assert.match(타이머, /^WantedBy=timers\.target$/m);
  assert.match(단위, /^ExecStart=\/usr\/local\/sbin\/synk-auto-disk-gc$/m);
  assert.equal(fs.existsSync(옛크론), false, '옛 cron.daily 파일은 치운다');
  assert.doesNotMatch(함수, /command -v (cron|anacron)/);
  const 둘 = 해();
  assert.equal(둘.status, 0, 둘.stderr);
  assert.match(둘.stdout, /systemctl reload-or-restart systemd-journald\n/, 'GA17: 내용이 같아도 다시 적용한다(앞 설치가 적용 전에 끊겼을 수 있다)');
  const 같은실패 = 해('systemctl() { [ "$1" != reload-or-restart ]; }');
  assert.equal(같은실패.status, 1);
  assert.match(같은실패.stderr, /저널 상한을 적용하지 못했다/);
  assert.equal(읽(conf), '[Journal]\nSystemMaxUse=150M\nMaxRetentionSec=14day\n', '같은 내용의 재적용 실패는 설정을 걷지 않는다');
  for (const [x, n] of [['etc/systemd/journald.conf.d', 1], ['etc/systemd/system', 2], ['usr/local/sbin', 1]]) assert.equal(fs.readdirSync(path.join(d, x)).length, n, '임시 파일이 남지 않는다');
  for (const f of ['chown', 'chmod']) {
    const r = 해(`${f}() { case "$2" in */.*) ;; *) return 1 ;; esac; }`);
    assert.equal(r.status, 1, f);
    assert.match(r.stderr, /권한을 맞추지 못했다/, `내용이 같아도 ${f} 실패는 실패다`);
  }
  assert.equal(해('cmp() { return 1; }\nmv() { return 1; }').status, 1, '쓰지 못하면 조용히 넘어가지 않는다');
  // GA14: 설정 자리에 고리가 있으면(끊긴 고리도) 덮거나 지우지 않고 멈춘다
  const 너머 = path.join(d, 'elsewhere.conf');
  for (const 있음 of [true, false]) {
    fs.rmSync(conf, { force: true });
    if (있음) write(너머, '남의 설정\n'); else fs.rmSync(너머);
    fs.symlinkSync(너머, conf);
    const r = 해();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /고리가 끼어 있다: \S*synk-auto\.conf/);
    assert.doesNotMatch(r.stdout, /journald/);
    assert.equal(fs.readlinkSync(conf), 너머);
    if (있음) assert.equal(읽(너머), '남의 설정\n');
  }
  fs.rmSync(conf);
  for (const x of ['daemon-reload', 'enable']) assert.match(해(`systemctl() { [ "$1" != ${x} ]; }`).stderr, /타이머를 켜지 못했다/, x);
  const n = spawnSync(gitBash(), ['-n', 길(write(path.join(d, 'gc.sh'), 정리글()))], { encoding: 'utf8' });
  assert.equal(n.status, 0, n.stderr);
  assert.doesNotMatch(정리글(), /container prune|image prune|volume|system prune|docker rmi/);
});

test('디스크 정리: 최신 5개 · 최신 10개와 쓰는 폴더는 남기고 나머지만 지운다(GA1 · A2)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t);
  for (let i = 0; i < 12; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
  for (let i = 0; i < 14; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
  w.폴더(`${릴리스}/.r99-light-tmp`, 40);
  w.컨테이너('prod', { running: true, network: 'host', args: ['node', 'server.js'], mounts: [['/app', '/opt/synk/releases/r9/server'], ['/job', '/opt/synk/ha-maintenance/light/j12/', 'bind', true]] });
  w.컨테이너('stopped', { image: 'postgres:16', mounts: [['/x', '/opt/synk/releases/r10/'], ['/vol', '!/var/lib/docker/volumes/a/_data', 'volume', true], ['/j', '/opt/synk/ha-maintenance/light/j13']] });
  fs.symlinkSync(path.join(w.d, 릴리스, 'r11'), path.join(w.d, 'opt/synk/current'), 'junction');
  w.돌림();
  assert.deepEqual(w.지운컨테이너(), []);
  assert.deepEqual(w.남은(릴리스), ['.r99-light-tmp', 'r0', 'r1', 'r10', 'r11', 'r2', 'r3', 'r4', 'r9'], '최신 5개 + 물린 것 + current');
  assert.deepEqual(w.남은(작업방), [...Array.from({ length: 10 }, (_, i) => `j${i}`), 'j12', 'j13'].sort(), '최신 10개 + 물린 것');
  assert.match(w.부른(), /journalctl --vacuum-size=150M\n/);
  assert.match(w.부른(), /apt-get clean -qq\n/);
});

test('디스크 정리: 하루 넘은 고아 시험 컨테이너만 치우고, 조건이 하나라도 어긋나면 둔다(GA2)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t), m = 시험물림('r1');
  w.컨테이너('old-exited', { mounts: m });
  w.컨테이너('old-dead', { status: 'dead', mounts: m });
  const 둘것 = {
    // r3 GA10: 도는 컨테이너는 하루가 넘어도 지우지 않고 알리기만 한다. 끝난 시각이 없거나(0001년) 상태가 끝남이 아니면 둔다.
    'old-running': { running: true, mounts: m },
    'never-started': { started: null, finished: null, mounts: m },
    'restarting': { status: 'restarting', mounts: m },
    'paused-false': { status: 'paused', mounts: m },
    'odd-running': { running: 'maybe', mounts: m },
    'just-created': { created: 1, started: null, finished: null, mounts: m },
    'just-finished': { finished: 2, mounts: m },
    'just-started': { running: true, started: 3, mounts: m },
    'bad-time': { finished: '?', mounts: m },
    'other-image': { image: 'postgres:16', mounts: m },
    'net-bridge': { network: 'bridge', mounts: m },
    'net-host': { network: 'host', mounts: m },
    'has-port': { ports: 1, mounts: m },
    'publish-all': { publish: true, mounts: m },
    'not-test': { args: ['node', 'server.js', '--test-like'], mounts: m },
    'has-app': { mounts: [...m, ['/app', '/opt/synk/releases/r1']] },
    'has-data': { mounts: [...m, ['/data', '!/srv/data', 'bind', true]] },
    'has-volume': { mounts: [...m, ['/parent', '!/var/lib/docker/volumes/a', 'volume']] },
    writable: { mounts: [['/candidate', '/opt/synk/releases/r1', 'bind', true]] },
    'outside-src': { mounts: [['/candidate', '!/srv/other']] },
    'dotdot-src': { mounts: [['/candidate', '/opt/synk/releases/r1/../../x']] },
    'parent-only': { mounts: [['/parent', '/opt/synk/releases/r1']] },
    'no-mount': { mounts: [] },
  };
  for (const [id, o] of Object.entries(둘것)) w.컨테이너(id, o);
  w.돌림();
  assert.deepEqual(w.지운컨테이너(), ['old-dead', 'old-exited']);
  assert.match(w.부른(), /logger -t synk-auto-disk-gc -- 하루 넘게 도는 시험 컨테이너가 있어 지우지 않고 둠: old-running/);
  assert.doesNotMatch(w.부른(), /지우지 않고 둠: (just-started|never-started)/, '하루가 안 됐거나 돌지 않는 것은 알리지 않는다');
  assert.ok(fs.existsSync(path.join(w.d, 'c/old-running.info')));
});

test('디스크 정리: 배포 · 백업 · 설치 중이거나 확인하지 못하면 릴리스 · 작업 폴더 · 컨테이너를 건드리지 않는다(GA1 · GA4 · GA6)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t);
  for (let i = 0; i < 7; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
  for (let i = 0; i < 12; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
  const 그대로 = (까닭, 컨 = 1) => { w.돌림(); assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length, w.지운컨테이너().length], [7, 12, 0], 까닭); assert.equal(fs.existsSync(path.join(w.d, 'c/old.info')), Boolean(컨), 까닭); };
  w.컨테이너('old', { mounts: 시험물림('r6') });
  for (const u of ['synk-company-backup.service', 'synk-ha-dr-sync.service', 'synk-light-swap-abc.service', 'synk-light-test-abc.service', 'synk-ha-rearm.service']) {
    w.둠('units', `synk-company.service loaded active running 회사\n${u} loaded activating start 일\n`);
    그대로(u);
  }
  w.치움('units');
  for (const f of ['systemctl-fail', 'docker-fail', 'gc-locked', 'install-locked', 'etc/synk-auto/off.install']) {
    w.둠(f);
    const 앞 = w.부른().length;
    그대로(f);
    if (['gc-locked', 'install-locked', 'etc/synk-auto/off.install'].includes(f)) assert.doesNotMatch(w.부른().slice(앞), /journalctl|apt-get/, `${f}: 모든 단계를 건너뛴다`);
    w.치움(f);
  }
  // 바탕 폴더나 그 조상을 통째로 물린 컨테이너가 있으면 그 정리 전체를 멈춘다
  w.컨테이너('old', { image: 'other:1', mounts: [] });
  for (const src of ['!/', '/opt', '/opt/', '/opt/synk', '/opt/synk/']) {
    w.컨테이너('agent', { image: 'monitor:1', running: true, mounts: [['/host', src, 'bind', false]] });
    그대로(src);
  }
  for (const [src, 남음] of [['/opt/synk/releases/', [7, 10]], ['/opt/synk/ha-maintenance', [5, 12]]]) {
    const v = 정리판(t);
    for (let i = 0; i < 7; i += 1) v.폴더(`${릴리스}/r${i}`, i + 1);
    for (let i = 0; i < 12; i += 1) v.폴더(`${작업방}/j${i}`, i + 1);
    v.컨테이너('agent', { image: 'monitor:1', running: true, mounts: [['/host', src]] });
    v.돌림();
    assert.deepEqual([v.남은(릴리스).length, v.남은(작업방).length], 남음, `${src}: 다른 바탕은 정리한다`);
  }
  // 서비스 설명에 든 낱말은 보지 않는다
  w.치움('c');
  fs.mkdirSync(path.join(w.d, 'c'));
  w.둠('units', 'synk-company.service loaded active running backup 설명\n');
  w.돌림();
  assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length], [5, 10]);
});

test('디스크 정리: 마운트 지점과 고리는 chmod · rm 없이 건너뛰고, 폴더마다 지우기 직전에 다시 확인한다(GA3 · GA5)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = () => { const w = 정리판(t); for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1); return w; };
  // r5 자체와 r6 아래가 마운트 지점. r7은 이름 앞부분만 같은 r7x가 마운트 지점이라 지운다
  const 물림 = 판();
  물림.둠('proc/self/mountinfo', [`22 1 8:1 / / rw - ext4 /dev/sda1 rw`, ...['r5', 'r6/sub', 'r7x'].map((x, i) => `${30 + i} 22 8:1 /src ${물림.R}/${릴리스}/${x} rw shared:1 - ext4 /dev/sda1 rw`)].join('\n') + '\n');
  fs.writeFileSync(path.join(물림.d, 'bin/chmod'), `#!/bin/bash\necho "chmod $*" >> '${물림.R}/calls.log'\n`, { mode: 0o755 });
  물림.돌림();
  assert.deepEqual(물림.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
  // r3 GA11: chmod는 원래 자리가 아니라 숨은 이름으로 옮긴 자리에만 한다
  assert.deepEqual(물림.부른().match(/^chmod -R .*$/gm).map((x) => /\/\.gc-removing-(r\d)-\d+$/.exec(x)[1]), ['r7', 'r8'], '마운트 지점에는 chmod도 하지 않는다');
  // r3 GA1: 호스트가 r7을 /srv/review로 바인드 마운트했으면(4번째 칸이 r7) 원본 r7도 남긴다. 아래만 물린 r8/sub도 같다
  const 원본물림 = 판();
  원본물림.둠('proc/self/mountinfo', [`22 1 8:1 / / rw - ext4 /dev/sda1 rw`, `40 22 8:1 ${원본물림.R}/${릴리스}/r7 /srv/review rw shared:1 - ext4 /dev/sda1 rw`, `41 22 8:1 ${원본물림.R}/${릴리스}/r8/sub /srv/sub rw - ext4 /dev/sda1 rw`, `42 22 8:1 ${원본물림.R}/${릴리스}/r6x /srv/x rw - ext4 /dev/sda1 rw`].join('\n') + '\n');
  fs.writeFileSync(path.join(원본물림.d, 'bin/chmod'), `#!/bin/bash\necho "chmod $*" >> '${원본물림.R}/calls.log'\n`, { mode: 0o755 });
  원본물림.돌림();
  assert.deepEqual(원본물림.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r7', 'r8'], '바인드 원본은 지우지 않고, 이름 앞부분만 같은 r6은 지운다');
  assert.doesNotMatch(원본물림.부른(), /^chmod .*-(r7|r8)-\d+$/m, '바인드 원본에는 chmod도 하지 않는다');
  assert.ok(fs.existsSync(path.join(원본물림.d, 릴리스, 'r7/sub/f.txt')));
  const 못읽음 = 판();
  못읽음.치움('proc/self/mountinfo');
  못읽음.돌림();
  assert.equal(못읽음.남은(릴리스).length, 9, '마운트 표를 읽지 못하면 지우지 않는다');
  // 첫 폴더(r5)를 지운 뒤 상황이 바뀐다
  const 사이 = (글) => { const w = 판(); w.둠('on-log', `case "$*" in *옛*r5) ${글(w)} ;; esac\n`); w.돌림(); return w.남은(릴리스).filter((x) => x > 'r4'); };
  assert.deepEqual(사이((w) => `echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`), ['r6', 'r7', 'r8'], '배포가 시작되면 멈춘다');
  assert.deepEqual(사이((w) => `: > '${w.R}/install-locked'`), ['r6', 'r7', 'r8'], '설치가 시작되면 멈춘다');
  assert.deepEqual(사이((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo 'bind false /app ${w.R}/${릴리스}/r7' > '${w.R}/c/new.mounts'`), ['r7'], '새로 물린 폴더는 남긴다');
  assert.deepEqual(사이((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo 'bind false /app ${w.R}/opt' > '${w.R}/c/new.mounts'`), ['r6', 'r7', 'r8'], '조상을 물리면 멈춘다');
  // 릴리스 폴더가 고리면 그 너머를 지우지 않는다
  const 고리 = 판();
  fs.renameSync(path.join(고리.d, 릴리스), path.join(고리.d, 'real'));
  fs.symlinkSync(path.join(고리.d, 'real'), path.join(고리.d, 릴리스), 'junction');
  고리.돌림();
  assert.equal(고리.남은('real').length, 9);
});

/** 디스크 정리 상태 원장(root 전용, 시험에서는 임시 폴더 아래) */
const 원장자리 = (w) => path.join(w.d, 'var/lib/synk-auto-gc/staged.tsv');
const 원장줄 = (w) => (fs.existsSync(원장자리(w)) ? 읽(원장자리(w)).split('\n').filter(Boolean).map((l) => l.split('\t')) : []);
/** 지난 실행이 남긴 원장 줄과 옮긴 폴더를 만든다. 자리 = 바탕 상대 경로, 이름 = 원래 이름, pid = 꼬리 수 */
const 남긴것 = (w, 자리, 상태, 이름, pid, { 폴더 = true } = {}) => {
  const 옮긴 = `.gc-removing-${이름}-${pid}`;
  if (폴더) w.폴더(`${자리}/${옮긴}`, 9);
  fs.mkdirSync(path.dirname(원장자리(w)), { recursive: true });
  fs.appendFileSync(원장자리(w), `${상태}\t${w.R}/${자리}\t${이름}\t${w.R}/${자리}/${옮긴}\n`);
  return 옮긴;
};

test('12-10 r2 GA1 · GA2 · GA5 · GA12: 지울 폴더는 원장에 적고 한 번만 옮기며, 옮긴 자리를 쓰면 되돌리지 않고, 다시 생긴 원래 자리는 덮지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  /** 바꿈: 「r5를 옮긴 직후」 셸 글. 원래 자리는 $3, 옮긴 자리는 $4로 받는다 */
  const 판 = (바꿈) => {
    const w = 정리판(t);
    for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    fs.writeFileSync(path.join(w.d, 'bin/chmod'), `#!/bin/bash\necho "chmod $*" >> '${w.R}/calls.log'\nexec /usr/bin/chmod "$@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(w.d, 'bin/mv'), `#!/bin/bash\necho "mv $*" >> '${w.R}/calls.log'\n/usr/bin/mv "$@"\nrc=$?\n[ ! -e '${w.R}/on-mv' ] || . '${w.R}/on-mv'\nexit $rc\n`, { mode: 0o755 });
    if (바꿈) w.둠('on-mv', `case "$4" in */.gc-removing-r5-*) ${바꿈(w)} ;; esac\n`);
    w.돌림();
    return w;
  };
  const 폴더이동 = (w) => w.부른().match(/^mv -T .*$/gm).map((x) => x.replace(/^mv -T -- \S*\/(\S+) \S*\/(\S+)$/, '$1>$2').replace(/-\d+(?=>|$)/g, ''));
  // GA1: 평소에는 폴더마다 한 번만 옮기고(두 번째 디렉터리 mv 없음) 옮긴 자리에서만 chmod · rm, 원장은 비고 root 전용 폴더에 있다
  const 평소 = 판();
  assert.deepEqual(평소.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4']);
  assert.deepEqual(폴더이동(평소), ['r5', 'r6', 'r7', 'r8'].map((x) => `${x}>.gc-removing-${x}`));
  assert.deepEqual(평소.부른().match(/^chmod -R .*$/gm).map((x) => /\/\.gc-removing-(r\d)-\d+$/.exec(x)[1]), ['r5', 'r6', 'r7', 'r8']);
  assert.deepEqual(원장줄(평소), []);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.dirname(원장자리(평소))).mode & 0o777, 0o700, '원장 폴더는 root 전용');
  // 옮긴 직후 원래 이름만 걸리면 원래 이름으로 되돌리고 내용은 그대로다
  const 되돌림 = (w) => {
    assert.ok(w.남은(릴리스).includes('r5'));
    assert.equal(읽(path.join(w.d, 릴리스, 'r5/sub/f.txt')), 'x');
    assert.ok(!w.남은(릴리스).some((x) => x.startsWith('.gc-')), '숨은 임시 폴더가 남지 않는다');
    assert.doesNotMatch(w.부른(), /^chmod .*-r5-\d+$/m, '되돌린 폴더에는 chmod하지 않는다');
    assert.match(w.부른(), /^mv -T -- \S*\/\.gc-removing-r5-\d+ \S*\/r5$/m);
    assert.deepEqual(원장줄(w), []);
  };
  const 옛물림 = 판((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo 'bind false /app ${w.R}/${릴리스}/r5' > '${w.R}/c/new.mounts'`);
  되돌림(옛물림);
  assert.deepEqual(옛물림.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'], '그 폴더만 건너뛰고 나머지는 지운다');
  for (const [까닭, 글] of [['배포 시작', (w) => `echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`], ['설치 시작', (w) => `: > '${w.R}/install-locked'`]]) {
    const w = 판(글);
    되돌림(w);
    assert.deepEqual(w.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'], `${까닭}: 되돌리고 멈춘다`);
  }
  // GA2 · GA12 · 12-10 r3 GA10: 옮긴 자리 자체를 컨테이너 · 마운트 · current가 쓰게 됐으면 되돌리지도 지우지도 않고 원장에 남긴다
  // (바인드 원본 · current가 끊기지 않고, 쓰는 곳이 없어진 뒤 다음 회차가 회수한다)
  const 남은원장 = (w) => 원장줄(w).map((x) => [x[0], x[2]]);
  const 그대로 = (w, 까닭) => {
    const 남은 = w.남은(릴리스);
    assert.ok(!남은.includes('r5') && 남은.some((x) => /^\.gc-removing-r5-\d+$/.test(x)), `${까닭}: ${남은}`);
    assert.doesNotMatch(w.부른(), /^mv -T -- \S*\/\.gc-removing-r5-\d+ /m, `${까닭}: 되돌리지 않는다`);
    assert.doesNotMatch(w.부른(), /^chmod .*-r5-\d+$/m, `${까닭}: chmod하지 않는다`);
    assert.deepEqual(남은원장(w), [['checking', 'r5']], `${까닭}: 원장에 남긴다`);
    assert.equal(읽(path.join(w.d, 릴리스, 남은.find((x) => x.startsWith('.gc-removing-r5-')), 'sub/f.txt')), 'x');
  };
  그대로(판((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo "bind false /app $4" > '${w.R}/c/new.mounts'`), '컨테이너');
  그대로(판((w) => `echo "99 22 8:1 /src $4 rw - ext4 /dev/sda1 rw" >> '${w.R}/proc/self/mountinfo'`), '마운트');
  const 현재 = 판((w) => `ln -sfn "$4" '${w.R}/opt/synk/current'`);
  그대로(현재, 'current');
  assert.equal(읽(path.join(현재.d, 'opt/synk/current/sub/f.txt')), 'x', 'current가 살아 있다');
  assert.deepEqual(현재.남은(릴리스).filter((x) => !x.startsWith('.')), ['r0', 'r1', 'r2', 'r3', 'r4'], '나머지는 이어서 정리한다');
  fs.rmSync(path.join(현재.d, 'on-mv'));
  현재.돌림();
  그대로(현재, '다음 실행도 쓰는 곳이 있으면 그대로 두고 원장에 남긴다');
  // GA10: current가 다른 곳을 가리키게 되면 다음 회차가 원장을 보고 옮긴 폴더를 회수한다
  fs.rmSync(path.join(현재.d, 'opt/synk/current'));
  현재.돌림();
  assert.deepEqual([현재.남은(릴리스), 원장줄(현재)], [['r0', 'r1', 'r2', 'r3', 'r4'], []], '쓰는 곳이 없어지면 회수한다');
  그대로(판((w) => `ln -sfn "$4" '${w.R}/opt/synk/current'; echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`), '배포 중 전환');
  // GA5: 원래 자리에 새 폴더가 생겼으면 mv -T로 덮지 않는다
  const 새자리 = 판((w) => `mkdir -p "$3"; echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`);
  assert.ok(새자리.남은(릴리스).includes('r5') && !fs.existsSync(path.join(새자리.d, 릴리스, 'r5/sub')), '새로 생긴 빈 r5가 그대로다');
  assert.equal(읽(path.join(새자리.d, 릴리스, 새자리.남은(릴리스).find((x) => x.startsWith('.gc-removing-r5-')), 'sub/f.txt')), 'x', '옮긴 내용은 지우지 않는다');
  assert.deepEqual(남은원장(새자리), [['checking', 'r5']], 'GA10: 제자리에 남긴 옮긴 폴더는 원장에 남긴다');
  assert.deepEqual(새자리.남은(릴리스).filter((x) => /^r[5-8]$/.test(x)), ['r5', 'r6', 'r7', 'r8'], '멈춘다');
});

test('12-10 r2 GA1 · Fable P1-1: 다시 확인하는 사이에 TERM으로 멈추면 되돌리고, 원장이 deleting이 된 뒤면 되살리지 않고 다음 실행이 원장을 보고 마저 지운다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = (찾기) => {
    const w = 정리판(t);
    for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    const 글 = w.글((s) => { assert.equal(s.split(찾기).length, 2, 찾기); return s.split(찾기).join(`kill -TERM $$\n${찾기}`); });
    const r = spawnSync(gitBash(), [길(write(path.join(w.d, 'gc-term.sh'), 글))], { encoding: 'utf8', env: 고리셸환경() });
    assert.equal(r.status, 1, `TERM으로 멈춘다: ${r.stderr}`);
    return w;
  };
  const 확인중 = 판('  if grep -qxF -e "${d##*/}" -e "${staged##*/}" <<< "$names"; then return 1; fi');
  assert.deepEqual(확인중.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
  assert.equal(읽(path.join(확인중.d, 릴리스, 'r5/sub/f.txt')), 'x');
  assert.deepEqual(원장줄(확인중), []);
  const 지우는중 = 판('  chmod -R u+w -- "$1" 2>/dev/null || true');
  const 남은 = 지우는중.남은(릴리스);
  assert.ok(!남은.includes('r5') && 남은.some((x) => /^\.gc-removing-r5-\d+$/.test(x)), String(남은));
  assert.deepEqual(원장줄(지우는중).map((x) => [x[0], x[2]]), [['deleting', 'r5']]);
  지우는중.돌림();
  assert.deepEqual(지우는중.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4'], '다음 실행이 마저 치운다');
  assert.deepEqual(원장줄(지우는중), []);
});

test('12-10 r2 GA12 · GA13: 지난 실행의 남은 폴더는 원장에 적힌 것만 다루고, 옮긴 자리를 쓰면 그대로 두며, 운영자가 만든 .gc-* 폴더는 건드리지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  // deleting 기록
  const 남김 = (준비 = () => {}) => {
    const w = 정리판(t);
    for (let i = 0; i < 3; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    남긴것(w, 릴리스, 'deleting', 'r7', 11);
    남긴것(w, 릴리스, 'deleting', 'r8', 12);
    남긴것(w, 작업방, 'deleting', 'j1', 13);
    준비(w);
    w.돌림();
    assert.deepEqual(w.남은(릴리스).filter((x) => !x.startsWith('.')), ['r0', 'r1', 'r2']);
    const 남은 = [...w.남은(릴리스), ...w.남은(작업방)].filter((x) => x.startsWith('.gc-removing-')).map((x) => x.slice('.gc-removing-'.length));
    return [남은, 원장줄(w).map((x) => x[3].replace(/^.*\/\.gc-removing-/, ''))];
  };
  const 물린 = (이름) => (w) => w.컨테이너('app', { image: 'app:1', running: true, mounts: [['/app', `/${릴리스}/${이름}`]] });
  assert.deepEqual(남김(), [[], []]);
  assert.deepEqual(남김((w) => w.둠('proc/self/mountinfo', `22 1 8:1 / / rw - ext4 /dev/sda1 rw\n30 22 8:1 /src ${w.R}/${릴리스}/.gc-removing-r7-11 rw - ext4 /dev/sda1 rw\n`)), [['r7-11'], ['r7-11']], '마운트된 것은 남기고 원장에도 남긴다(GA10)');
  assert.deepEqual(남김(물린('.gc-removing-r8-12')), [['r8-12'], ['r8-12']], '컨테이너가 옮긴 이름을 물렸다');
  assert.deepEqual(남김(물린('r8')), [['r8-12'], ['r8-12']], '원래 이름만 물렸으면 원장에 남겨 다음에 다시 본다');
  assert.deepEqual(남김((w) => fs.symlinkSync(path.join(w.d, 릴리스, '.gc-removing-r7-11'), path.join(w.d, 'opt/synk/current'), 'junction')), [['r7-11'], ['r7-11']], 'current가 가리킨다');
  for (const 막음 of [(w) => w.둠('units', 'synk-light-swap-a.service loaded active running x\n'), (w) => w.둠('install-locked'), (w) => w.둠('docker-fail')]) {
    assert.deepEqual(남김(막음), [['r7-11', 'r8-12', 'j1-13'], ['r7-11', 'r8-12', 'j1-13']], '배포 · 설치가 돌거나 확인하지 못하면 남긴다');
  }
  // checking 기록
  const 판 = (준비 = () => {}) => {
    const w = 정리판(t);
    for (let i = 0; i < 3; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    남긴것(w, 릴리스, 'checking', 'r-7', 11);
    준비(w);
    w.돌림();
    return w;
  };
  const 고리 = (w, 이름) => fs.symlinkSync(path.join(w.d, 릴리스, 이름), path.join(w.d, 'opt/synk/current'), 'junction');
  const 기본 = ['r0', 'r1', 'r2'];
  const 쓰는곳없음 = 판();
  assert.deepEqual([쓰는곳없음.남은(릴리스), 원장줄(쓰는곳없음)], [기본, []], '쓰는 곳이 없으면 마저 지운다');
  assert.doesNotMatch(쓰는곳없음.부른(), /^mv -T/m, '지울 때 두 번째 이름 바꾸기를 하지 않는다');
  const 복원 = 판((w) => 고리(w, 'r-7'));
  assert.deepEqual(복원.남은(릴리스), ['r-7', ...기본]);
  assert.equal(읽(path.join(복원.d, 'opt/synk/current/sub/f.txt')), 'x');
  const 물림 = (원본) => (w) => w.컨테이너('app', { image: 'app:1', running: true, mounts: [['/app', 원본]] });
  assert.deepEqual(판(물림(`/${릴리스}/r-7`)).남은(릴리스), ['r-7', ...기본], '컨테이너가 원래 이름을 물렸다');
  assert.deepEqual(판((w) => { 고리(w, 'r-7'); 물림('/opt/synk/current')(w); }).남은(릴리스), ['r-7', ...기본], '쓰는 폴더를 알 수 없어도 되돌리기는 한다');
  const 임시고리 = 판((w) => 고리(w, '.gc-removing-r-7-11'));
  assert.deepEqual([임시고리.남은(릴리스), 원장줄(임시고리).map((x) => [x[0], x[2]])], [['.gc-removing-r-7-11', ...기본], [['checking', 'r-7']]], 'current가 임시 이름을 가리키면 그대로 두고 원장에 남긴다(GA10)');
  fs.rmSync(path.join(임시고리.d, 'opt/synk/current'));
  임시고리.돌림();
  assert.deepEqual([임시고리.남은(릴리스), 원장줄(임시고리)], [기본, []], 'GA10: 쓰는 곳이 없어진 다음 회차에 회수한다');
  const 겹침 = 판((w) => { w.폴더(`${릴리스}/r-7`, 1); 고리(w, 'r-7'); });
  assert.deepEqual([겹침.남은(릴리스), 원장줄(겹침).map((x) => [x[0], x[2]])], [['.gc-removing-r-7-11', 'r-7', ...기본], [['checking', 'r-7']]], '원래 이름이 다시 생겼으면 덮지 않고 원장에 남긴다(GA10)');
  // GA13: 원장에 없는 .gc-* 폴더와, 꼴이 틀린 원장 줄이 가리키는 폴더는 건드리지 않는다
  const 운영자 = ['.gc-removing-investigation', '.gc-checking-notes', '.gc-deleting-r9-1', '.gc-deleting-r1-12', '.gc-checking-r-7-11', '.gc-removing-r3-5', '.gc-removing-rx3-5', '.gc-removing-r3-5x'];
  const 밖 = 판((w) => {
    for (const x of 운영자) w.폴더(`${릴리스}/${x}`, 30);
    w.폴더('outside/.gc-removing-r1-5', 1);
    fs.appendFileSync(원장자리(w), [
      `deleting\t${w.R}/${릴리스}\tinvestigation\t${w.R}/${릴리스}/.gc-removing-investigation`,
      `deleting\t${w.R}/${릴리스}\tr1\t${w.R}/outside/.gc-removing-r1-5`,
      `deleting\t${w.R}/${릴리스}\tr9\t${w.R}/${릴리스}/.gc-removing-r3-5`,
      `wiping\t${w.R}/${릴리스}\tr3\t${w.R}/${릴리스}/.gc-removing-r3-5`,
      // GA9: 이름의 「.」이 정규식으로 아무 글자에나 맞으면 안 된다(r.3 줄이 .gc-removing-r3-5와 다른 폴더를 지우지 않는다)
      `deleting\t${w.R}/${릴리스}\tr.3\t${w.R}/${릴리스}/.gc-removing-rx3-5`,
      `deleting\t${w.R}/${릴리스}\tr3\t${w.R}/${릴리스}/.gc-removing-r3-5x`,
    ].join('\n') + '\n');
  });
  assert.deepEqual(밖.남은(릴리스), [...운영자, ...기본].sort());
  assert.ok(fs.existsSync(path.join(밖.d, 'outside/.gc-removing-r1-5/sub/f.txt')));
  assert.deepEqual(원장줄(밖), [], '꼴이 틀린 줄은 디스크를 건드리지 않고 원장에서만 뺀다');
});

test('12-10 r2 GA3: current 말고 /opt/synk의 다른 고리(previous)를 물린 컨테이너가 있어도 릴리스 정리를 멈춘다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  for (const [src, 남음] of [['/opt/synk/previous', 7], ['/opt/synk/previous/app', 7], ['/opt/synk/previous-notes', 6]]) {
    const w = 정리판(t);
    for (let i = 0; i < 7; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    for (let i = 0; i < 12; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
    fs.symlinkSync(path.join(w.d, 릴리스, 'r6'), path.join(w.d, 'opt/synk/previous'), 'junction');
    w.컨테이너('app', { image: 'app:1', running: false, mounts: [['/app', src]] });
    w.돌림();
    assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length], [남음, 10], src);
    assert.ok(w.남은(릴리스).includes('r6'), 'previous가 가리키는 r6은 늘 남는다');
  }
});

test('12-10 r2 GA4 · GA10: 마운트 표의 8진수 이스케이프를 풀어 보고, 후보의 조상 폴더를 통째로 바인드한 것도 알아본다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'mountinfo');
  const 표 = path.join(d, 'mountinfo');
  const 함수 = /^is_mountpoint\(\) \{[\s\S]*?^\}$/m.exec(정리글())[0].replace('/proc/self/mountinfo', 길(표));
  const f = write(path.join(d, 'm.sh'), `${함수}\nfor p in "$@"; do if is_mountpoint "$p"; then echo "쓰는중"; else echo "빔"; fi; done\n`);
  const 봄 = (줄들, ...후보) => { fs.writeFileSync(표, `${줄들.join('\n')}\n`); const r = spawnSync(gitBash(), [길(f), ...후보], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split('\n'); };
  const 뿌리 = '22 1 8:1 / / rw - ext4 /dev/sda1 rw', 옵트 = '30 22 8:2 / /opt rw - ext4 /dev/sdb1 rw';
  // GA4: 공백 · 탭 · 역슬래시가 든 경로
  assert.deepEqual(봄([뿌리, '40 22 8:1 /data/r7\\040hotfix /srv/review rw - ext4 /dev/sda1 rw'], '/data/r7 hotfix', '/data/r7'), ['쓰는중', '빔']);
  assert.deepEqual(봄([뿌리, '41 22 8:3 / /mnt/a\\040b rw - ext4 /dev/sdc1 rw'], '/mnt/a b', '/mnt/a b/c', '/mnt/a'), ['쓰는중', '빔', '빔'], '마운트 안쪽 경로는 마운트 지점이 아니다');
  assert.deepEqual(봄([뿌리, '42 22 8:1 /data/t\\011x/sub /srv/t rw - ext4 /dev/sda1 rw'], '/data/t\tx'), ['쓰는중']);
  assert.deepEqual(봄([뿌리, '43 22 8:1 /data/a\\134b /srv/b rw - ext4 /dev/sda1 rw'], '/data/a\\b', '/data/a\\134b'), ['쓰는중', '빔']);
  // GA10: 조상 바인드(/synk/releases 통째로 · 파티션 전체 /), 자기 마운트(/ · /opt)는 조상으로 보지 않는다
  assert.deepEqual(봄([뿌리, 옵트], '/opt/synk/releases/r7', '/home/x'), ['빔', '빔']);
  assert.deepEqual(봄([뿌리, 옵트, '50 22 8:2 /synk/releases /srv/review rw - ext4 /dev/sdb1 rw'], '/opt/synk/releases/r7', '/opt/synk/other'), ['쓰는중', '빔']);
  assert.deepEqual(봄([뿌리, 옵트, '51 22 8:2 / /mnt/optcopy rw - ext4 /dev/sdb1 rw'], '/opt/synk/releases/r7', '/home/x'), ['쓰는중', '빔']);
  assert.deepEqual(봄([뿌리, 옵트, '52 22 8:1 /synk/releases /srv/review rw - ext4 /dev/sda1 rw'], '/opt/synk/releases/r7'), ['빔'], '장치가 다르면 남의 경로');
  // 실제 정리에서도: 릴리스 폴더 전체를 바인드했으면 아무것도 지우지 않는다
  const w = 정리판(t);
  for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
  w.둠('proc/self/mountinfo', `${뿌리}\n30 22 8:2 / ${w.R}/opt rw shared:2 - ext4 /dev/sdb1 rw\n50 22 8:2 /synk/releases /srv/review rw - ext4 /dev/sdb1 rw\n`);
  w.돌림();
  assert.equal(w.남은(릴리스).length, 9);
});

test('12-10 r2 GA11: 컨테이너가 캐시 · 그 조상 · 그 아래를 물렸거나 컨테이너를 확인하지 못하면 npm · pip 캐시를 지우지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = (준비 = () => {}) => { const w = 정리판(t); for (const x of ['npm/_cacache', 'cache/pip']) w.폴더(`root/.${x}`, 1); 준비(w); w.돌림(); return ['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(w.d, x, 'sub/f.txt'))); };
  const 물림 = (...srcs) => (w) => w.컨테이너('app', { image: 'app:1', running: true, mounts: srcs.map((s, i) => [`/m${i}`, s]) });
  assert.deepEqual(판(), [false, false]);
  assert.deepEqual(판(물림('/srv/data')), [false, false], '상관없는 마운트');
  assert.deepEqual(판(물림('/root/.npm/_cacache')), [true, false], '캐시 자체');
  assert.deepEqual(판(물림('/root/.cache/pip/sub')), [false, true], '캐시 아래');
  assert.deepEqual(판(물림('/root/.cache/')), [false, true], '캐시 조상');
  assert.deepEqual(판(물림('/root')), [true, true], '/root');
  assert.deepEqual(판(물림('!/')), [true, true], '루트 전체');
  assert.deepEqual(판(물림('/root/.npm-other')), [false, false], '이름 앞부분만 같다');
  assert.deepEqual(판((w) => { fs.symlinkSync(path.join(w.d, 'root/.cache'), path.join(w.d, 'cache-link'), 'junction'); 물림('/cache-link')(w); }), [false, true], '고리를 거친 원본');
  assert.deepEqual(판((w) => w.둠('docker-fail')), [true, true], '확인하지 못하면 건너뛴다');
  assert.deepEqual(판((w) => { fs.renameSync(path.join(w.d, 'root'), path.join(w.d, 'root-real')); fs.symlinkSync(path.join(w.d, 'root-real'), path.join(w.d, 'root'), 'junction'); }), [true, true], '/root가 고리');
});

test('GA1: 릴리스가 별도 /opt 파티션에 있어도 바인드 마운트된 원본을 알아보고, 다른 파일시스템의 같은 경로는 헷갈리지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = (줄들) => { const w = 정리판(t); for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1); w.둠('proc/self/mountinfo', `${줄들(w).join('\n')}\n`); w.돌림(); return w.남은(릴리스).filter((x) => x > 'r4'); };
  const 뿌리 = '22 1 8:1 / / rw - ext4 /dev/sda1 rw', 파티션 = (w, root = '/') => `30 22 8:2 ${root} ${w.R}/opt rw shared:2 - ext4 /dev/sdb1 rw`;
  const 물림 = (dev, src) => `40 22 ${dev} ${src} /srv/review rw shared:3 - ext4 /dev/x rw`;
  assert.deepEqual(판((w) => [뿌리, 파티션(w)]), []);
  assert.deepEqual(판((w) => [뿌리, 파티션(w), 물림('8:2', '/synk/releases/r7')]), ['r7']);
  assert.deepEqual(판((w) => [물림('8:2', '/synk/releases/r7/sub'), 파티션(w), 뿌리]), ['r7'], '아래 폴더 · 줄 순서');
  assert.deepEqual(판((w) => [뿌리, 파티션(w, '/@opt'), 물림('8:2', '/@opt/synk/releases/r7')]), ['r7'], '마운트 루트가 / 가 아닌 파티션');
  assert.deepEqual(판((w) => [뿌리, 파티션(w), 물림('8:1', '/synk/releases/r7'), 물림('8:2', '/synk/releases/r7x')]), [], '장치가 다르거나 이름 앞부분만 같다');
  assert.deepEqual(판((w) => [파티션(w).replace('/opt rw', '/other rw')]), ['r5', 'r6', 'r7', 'r8'], '속한 마운트를 못 찾으면 지우지 않는다');
});

test('GA2: current 고리를 물린 컨테이너가 있으면(멈춘 것도) 릴리스 정리를 건너뛰고, 작업 폴더는 정리한다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  for (const [src, running, 남음] of [['/opt/synk/current', true, 7], ['/opt/synk/current/', false, 7], ['/opt/synk/current/app', true, 7], ['/opt/synk/current-notes', true, 5]]) {
    const w = 정리판(t);
    for (let i = 0; i < 7; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    for (let i = 0; i < 12; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
    fs.symlinkSync(path.join(w.d, 릴리스, 'r0'), path.join(w.d, 'opt/synk/current'), 'junction');
    w.컨테이너('app', { image: 'app:1', running, mounts: [['/app', src]] });
    w.돌림();
    assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length], [남음, 10], src);
  }
});

test('12-10 r3 GA3: Docker CLI가 없으면 컨테이너를 확인할 수 없으므로 npm · pip 캐시를 지우지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t);
  for (const x of ['npm/_cacache', 'cache/pip']) w.폴더(`root/.${x}`, 1);
  // 실제 PATH의 docker까지 감추려고 command -v docker만 실패시킨다
  const 감춤 = 'command() { if [ "$1" = -v ] && [ "$2" = docker ]; then return 1; fi; builtin command "$@"; }\n';
  w.돌림((s) => s.replace(/^(#!.*\n)/, (첫줄) => 첫줄 + 감춤));
  assert.deepEqual(['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(w.d, x, 'sub/f.txt'))), [true, true]);
  assert.match(w.부른(), /docker를 찾지 못해 캐시 정리를 건너뜀/);
  // 모의 docker가 PATH에 있으면 평소대로 지운다
  const 평소 = 정리판(t);
  assert.ok(fs.existsSync(path.join(평소.d, 'bin/docker')));
  for (const x of ['npm/_cacache', 'cache/pip']) 평소.폴더(`root/.${x}`, 1);
  평소.돌림();
  assert.deepEqual(['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(평소.d, x, 'sub/f.txt'))), [false, false]);
});

test('GA3: npm · pip 캐시가 마운트 지점 · 바인드 원본 · 고리면 지우지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 뿌리 = '22 1 8:1 / / rw - ext4 /dev/sda1 rw';
  const 판 = (준비 = () => {}) => { const w = 정리판(t); for (const x of ['npm/_cacache', 'cache/pip']) w.폴더(`root/.${x}`, 1); 준비(w); w.돌림(); return ['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(w.d, x, 'sub/f.txt'))); };
  assert.deepEqual(판(), [false, false]);
  assert.deepEqual(판((w) => w.둠('proc/self/mountinfo', `${뿌리}\n40 22 8:3 /npm ${w.R}/root/.npm/_cacache rw - ext4 /dev/sdc1 rw\n`)), [true, false]);
  assert.deepEqual(판((w) => w.둠('proc/self/mountinfo', `${뿌리}\n40 22 8:1 ${w.R}/root/.cache/pip /srv/pip rw - ext4 /dev/sda1 rw\n`)), [false, true]);
  assert.deepEqual(판((w) => { const p = path.join(w.d, 'root/.cache/pip'); fs.renameSync(p, path.join(w.d, 'pip-real')); fs.symlinkSync(path.join(w.d, 'pip-real'), p, 'junction'); }), [false, true]);
});

test('디스크 정리: 설치 잠금을 쥐지 않고, 설치는 도는 정리를 먼저 멈춘다(GA6)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const g = 정리글();
  assert.match(g, /exec 9>\/run\/synk-auto-disk-gc\.lock/);
  assert.deepEqual(g.match(/^.*synk-auto-install\.lock.*$/gm).map((x) => x.trim()), ['! ( exec 8>/run/synk-auto-install.lock && flock -n 8 ) 2>/dev/null'], '설치 잠금은 하위 셸에서 묻기만 한다');
  assert.match(셸함수('deploy_all'), /verify_remote_commit "\$commit" "\$ignore"\n  stop_disk_gc\n  pause_install\n/);
  assert.match(준비글(), /^  deploy\)\s+install_lock; deploy_all/m, '설치 잠금을 쥔 뒤에 멈춘다');
  const d = tmp(t, 'stop-gc');
  const 해 = (잠금) => 셸(d, `systemctl() { echo "systemctl $*"; return 5; }\nflock() { echo "flock $*"; return ${잠금}; }\n${셸함수('stop_disk_gc').replace('/run/', `${길(d)}/`)}\nstop_disk_gc\necho DONE`);
  assert.equal(해(0).stdout, 'systemctl stop synk-disk-gc.service\nflock -w 30 8\nDONE\n', '단위가 아직 없어도 잇는다');
  const 막 = 해(1);
  assert.equal(막.status, 1);
  assert.match(막.stderr, /DISK_GC_RUNNING/);
});

test('디스크 정리: git gc는 크거나 pack이 많고, 도는 단위 · 작업 사본 · 리포 잠금이 모두 없을 때만 돈다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  assert.match(정리글(), /\[ "\$kb" -gt 2097152 \] \|\| \[ "\$packs" -gt 30 \] \|\| return 0/);
  const w = 정리판(t), repo = path.join(w.d, 'srv/synk-auto/repo'), 잠금 = path.join(w.d, 'srv/synk-auto/state/repo.lock');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q');
  git(repo, 'config', 'gc.auto', '0');
  git(repo, 'config', 'maintenance.auto', 'false');
  for (let i = 0; i < 3; i += 1) { write(path.join(repo, 'a.txt'), `${i}\n`); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', `c${i}`); git(repo, 'repack', '-q'); }
  const 수 = () => fs.readdirSync(path.join(repo, '.git/objects/pack')).filter((x) => x.endsWith('.pack')).length;
  const 낮춤 = (s) => s.replace('-gt 30', '-gt 1');
  assert.equal(수(), 3);
  w.돌림();
  assert.equal(수(), 3, '문턱 아래면 그대로');
  const 막음 = [['auto-units', 'synk-auto-sns-comment.service loaded activating start x\n'], ['srv/synk-auto/work/job-1', 'x'], ['srv/synk-auto/state/repo.lock', '{"pid":1}'], ['systemctl-fail', ''], ['install-locked', ''], ['etc/synk-auto/off.install', '']];
  for (const [f, v] of 막음) {
    write(path.join(w.d, f), v);
    w.돌림(낮춤);
    assert.equal(수(), 3, f);
    if (f.endsWith('repo.lock')) assert.equal(읽(잠금), '{"pid":1}', '남의 잠금은 지우지 않는다');
    fs.rmSync(path.join(w.d, f));
  }
  w.돌림(낮춤);
  assert.equal(수(), 1, w.부른());
  assert.deepEqual(w.남은('srv/synk-auto/state'), [], '잠금과 임시 파일을 치운다');
  assert.equal(git(repo, 'fsck', '--no-progress'), '');
  // 설치 끝(init_repo)의 정리: 멈춰 있고 작업 사본이 없을 때만
  assert.match(셸함수('init_repo'), /check_commit "\$commit" "\$ignore" "\$\{G\[@\]\}"\n  gc_repo_if_big "\$repo" "\$\{G\[@\]\}"\n[\s\S]*chmod -R g-w,g\+rX,o-rwx "\$repo"/);
  const 함수 = 셸함수('gc_repo_if_big');
  assert.match(함수, /-gt 2097152 \] \|\| \[ "\$packs" -gt 20 \]/);
  const 설치 = (끝 = 0) => 셸(w.d, `ETC='${길(w.d)}'\nROOT='${길(w.d)}/srv/synk-auto'\nG() { echo "git $*"; return ${끝}; }\n${함수.replace('-gt 20 ]', '-gt 0 ]')}\ngc_repo_if_big '${길(repo)}' G\necho DONE`).stdout;
  assert.doesNotMatch(설치(), /^git /m, '멈춘 설치가 아니면 돌지 않는다');
  write(path.join(w.d, 'off.install'), '');
  assert.match(설치(), /git reflog expire --expire=now --all\ngit gc --prune=now -q\nDONE/);
  assert.match(설치(1), /주의: 리포 정리가 실패했다[^\n]*\nDONE/, '정리가 실패해도 설치는 잇는다');
  write(path.join(w.d, 'srv/synk-auto/work/job-1'), 'x');
  assert.doesNotMatch(설치(), /^git /m);
});

test('손글씨이름 후보 받기(12-09 다국어): lang 검증 · 언어별 장부로 나눠 합치기 · 원격 반영이력 멱등 · 장부 없으면 미룸', async (t) => {
  const { 이름내보내기검증, 설정, 받기 } = 받기모듈();
  const 항목 = (keyHash, 이름, 한글, lang) => ({ keyHash, date: '2026-12-09', 이름, 한글, 음절: Array.from(한글), ...(lang ? { lang } : {}) });
  const 감싸 = (items) => ({ schema: 'synk-handwriting-export/v1', items });
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', 'en')])), true);
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Анужин', '아누진', 'mn')])), true, 'lang mn도 받는다');
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', 'fr')])), false, '모르는 언어 거절');
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', ['en'])])), false, '배열 lang 거절');
  assert.equal(이름내보내기검증(감싸([{ ...항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', 'en'), author: 'x' }])), false, '6키 밖 거절');

  const 빈장부 = (언어) => JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', ...(언어 ? { 언어 } : {}), 설명: '시험', 갱신: '2026-12-08', 후보: [] }, null, 2) + '\n';
  const 상대 = (l) => `docs/마케팅/기획장부/손글씨이름_후보${l === 'mn' ? '' : `_${l}`}.json`;
  const 제작기록 = 'docs/마케팅/LAB_몽골이름_시험/게시/준비.json';
  const 영어기록 = 'docs/마케팅/LAB_손글씨이름_시험_en/게시/준비.json';
  const w = await 세상(t, { [상대('mn')]: 빈장부(null), [상대('en')]: 빈장부('en'), [상대('vi')]: 빈장부('vi'),
    [영어기록]: JSON.stringify({ 손글씨이름: { 이름: 'Emma' } }),
    [제작기록]: JSON.stringify({ 몽골이름: 'Анужин' }), 'docs/마케팅/LAB_몽골이름_시험/영상.mp4': '기존 제외 자료' });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  let 원격본문 = Buffer.from(JSON.stringify({ ...감싸([
    항목('1111111111111111', 'Анужин', '아누진'),
    항목('2222222222222222', 'Emma', '엠마', 'en'),
    항목('3333333333333333', 'Linh', '린', 'vi'),
    항목('4444444444444444', 'Brayden', '브레이덴', 'en'),
  ]), updatedAt: '2026-12-09T01:00:00Z' }, null, 2) + '\n');
  const 읽기목 = async (req) => {
    if (req.mode === 'list') return { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] };
    return { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] };
  };
  const 올려진 = [];
  let 올리기부름 = 0;
  const 올리기목 = (사본, 파일들, 메시지) => {
    올리기부름 += 1;
    assert.equal(읽(path.join(사본, 'src/a.js')), 'const a = 1;\n', '올리기 전 원래 시험 범위를 펼친다');
    assert.equal(fs.existsSync(path.join(사본, 'docs/마케팅/LAB_몽골이름_시험/영상.mp4')), false);
    const 내용 = Object.fromEntries(파일들.map((f) => [f, JSON.parse(읽(path.join(사본, ...f.split('/'))))]));
    올려진.push({ 파일들, 메시지, 내용 });
    // GC8: 바뀐 장부 경로 전체를 한 커밋 · 한 푸시로(파일마다 커밋하지 않는다)
    w.여럿커밋(Object.fromEntries(파일들.map((f) => [f, JSON.stringify(내용[f], null, 2) + '\n'])), 메시지);
    return { ok: true, error: null };
  };
  const 원격커밋수 = () => Number(String(git(w.origin, 'rev-list', '--count', 'master')).trim());
  const 처음커밋수 = 원격커밋수();
  const 펼침기록 = [];
  const 사본치우기 = (c, dir) => {
    펼침기록.push([제작기록, 영어기록, 'src/a.js'].map((p) => fs.existsSync(path.join(dir, p))));
    받기모듈().사본치우기(c, dir);
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 사본치우기, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });

  const r1 = await 받기돌림();
  assert.equal(r1.코드, 0, JSON.stringify(r1));
  assert.equal(올려진.length, 1, '바뀐 장부들을 한 커밋으로');
  assert.equal(올리기부름, 1, 'GD9 — c.올리기는 정확히 한 번 불린다');
  assert.equal(올려진[0].파일들.length, 3, 'GD10 — 바뀐 장부 3개(mn · en · vi)를 한 번에 넘긴다');
  assert.equal(원격커밋수() - 처음커밋수, 1, '원격에 실제로 늘어난 커밋도 하나');
  assert.deepEqual([...올려진[0].파일들].sort(), [상대('mn'), 상대('en'), 상대('vi')].sort());
  assert.equal(올려진[0].메시지, 'chore(lab): 댓글 이름 요청 자동 누적(다국어)');
  const 장부 = (l) => 올려진[0].내용[상대(l)];
  assert.deepEqual(장부('mn').후보.map((x) => x.이름), ['Анужин']);
  assert.equal(장부('mn').언어, undefined, 'mn 장부는 예전 꼴(언어 칸 없음)');
  assert.deepEqual(장부('en').후보.map((x) => x.이름).sort(), ['Brayden', 'Emma']);
  assert.equal(장부('en').언어, 'en');
  assert.deepEqual(장부('en').반영이력, ['2222222222222222', '4444444444444444'], '반영이력은 그 언어 장부에만');
  assert.deepEqual(장부('vi').후보.map((x) => [x.이름, x.한글]), [['Linh', '린']]);
  assert.deepEqual(장부('vi').반영이력, ['3333333333333333']);
  assert.equal(장부('mn').후보[0].제작됨, true, '먼저 꺼낸 제작 기록으로도 중복 제작을 막는다');
  assert.equal(장부('en').후보.find((x) => x.이름 === 'Emma').제작됨, true);

  // 로컬 이력 · 지문을 지워도 각 언어 장부의 원격 반영이력으로 중복 가산 0
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  fs.rmSync(cfg.자리.이름이력, { force: true });
  fs.rmSync(cfg.자리.이름지문, { force: true });
  const r2 = await 받기돌림();
  assert.equal(r2.코드, 0, JSON.stringify(r2));
  assert.equal(올려진.length, 1, '원격 반영이력으로 다시 올리지 않는다');
  assert.equal(원격커밋수() - 처음커밋수, 1);

  // 장부가 없는 언어(ja)가 들면 아무 장부도 쓰지 않고 미룬다(fail-closed)
  원격본문 = Buffer.from(JSON.stringify({ ...감싸([항목('5555555555555555', 'Emma', '엠마', 'en'), 항목('6666666666666666', 'Haruto', '하루토', 'ja')]), updatedAt: '2026-12-09T02:00:00Z' }, null, 2) + '\n');
  const r3 = await 받기돌림();
  assert.equal(r3.코드, 1);
  assert.deepEqual(r3.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_MISSING)']);
  assert.equal(올려진.length, 1);
  assert.deepEqual(펼침기록, [[true, true, true], [true, true, false], [true, true, false]], '중복과 누락은 관련 없는 파일을 풀지 않는다');
});

test('이름 사본의 상태, 복원, 범위, 장부 중 하나라도 어긋나면 올리기와 이력 기록을 보류한다', async (t) => {
  const 상대 = 'docs/마케팅/기획장부/손글씨이름_후보.json';
  const w = await 세상(t, { [상대]: JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', 후보: [] }) });
  const 작업본 = w.p.repo;
  // 시험용 모듈만 별도로 읽어 자식 호출 결과를 바꾼다. 원래 모듈과 실행기는 호출 전에 복원한다.
  const id = require.resolve('../tools/자동화서버/받기.cjs'), 기존 = require.cache[id];
  let 받기판, 실패, checkout, 올림 = 0;
  const 목 = t.mock.method(require('node:child_process'), 'spawnSync', (exe, args, 옵션) => {
    const r = spawnSync(exe, args, 옵션);
    if (args.includes('checkout')) checkout = exe;
    if (args.includes('status') && 실패 === '상태') r.stdout = ' M src/a.js\0';
    if (args.includes('sparse-checkout') && args.includes('set') && 옵션.input.startsWith('/*\n') && 실패 === '복원') r.status = 1;
    if (args.includes('sparse-checkout') && args.includes('list')) {
      if (실패 === '범위') r.stdout = '/docs/\n';
      if (실패 === '장부') fs.appendFileSync(path.join(args[args.indexOf('-C') + 1], 상대), ' ');
    }
    return r;
  });
  try { delete require.cache[id]; 받기판 = 받기모듈(); } finally {
    목.mock.restore();
    if (기존) require.cache[id] = 기존; else delete require.cache[id];
  }
  const c = 받기판.설정({ 작업본, 집: w.d, 로컬: w.d, 올리기: () => { 올림++; return { ok: true }; } });
  const 본체 = process.platform === 'win32' && !process.env.GIT_EXEC_PATH
    ? require('../tools/git-storage-check.cjs').gitExecutable(process.env, false, 작업본) : 'git';
  for (실패 of ['상태', '복원', '범위', '장부']) {
    if (실패 === '장부') git(작업본, 'config', 'remote.origin.promisor', 'false');
    checkout = null;
    const r = 받기판.기본이름합치기(c, { items: [{ keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] }] });
    assert.deepEqual(r, { 결과: '미룸', 까닭: 실패 === '상태' ? 'GIT_STATUS_FAILED' : 'CHECKOUT_FAILED' }, 실패);
    assert.equal(checkout, 실패 === '장부' ? 'git' : 본체, '부분 복제 설정이 있으면 기존 실행기를 유지한다');
    assert.equal(올림, 0);
    assert.equal(fs.existsSync(c.자리.이름이력), false);
  }
});

test('GE2 — 원격 후보 장부 항목이 손상(요청수 「1,234」)이면 덮어쓰지 않고 미룬다', async (t) => {
  const { 받기 } = 받기모듈();
  const 상대 = 'docs/마케팅/기획장부/손글씨이름_후보_en.json';
  const 원장 = JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', 언어: 'en', 설명: '시험', 갱신: '2026-12-08', 후보: [{ 이름: 'Emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: '1,234', 첫요청일: null, 최근요청일: null, 제작됨: false }] }, null, 2) + '\n';
  const w = await 세상(t, { [상대]: 원장 });
  const 본문 = Buffer.from(JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-09T01:00:00Z', items: [{ keyHash: '7777777777777777', date: '2026-12-09', 이름: 'Liam', 한글: '리암', 음절: ['리', '암'], lang: 'en' }] }, null, 2) + '\n');
  const 읽기 = async (req) => (req.mode === 'list'
    ? { present: true, entries: [{ rel: 'name-queue/requests.json', size: 본문.length, mtime: Date.now() }] }
    : { files: [{ rel: 'name-queue/requests.json', size: 본문.length, sha256: sha(본문), mtime: Date.now(), body: 본문.toString('base64') }] });
  let 올림 = 0;
  const r = await 받기({ 작업본: w.p.repo, 집: path.join(w.d, 'home'), 로컬: path.join(w.d, 'local'), 읽기, 올리기: () => { 올림 += 1; return { ok: true, error: null }; }, 알림: () => ({ ok: true }), 대기패치안함: true });
  assert.equal(r.코드, 1);
  assert.deepEqual(r.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_INVALID)']);
  assert.equal(올림, 0);
});

test('GF1 · GF2 · GF3 · GF4 · GF5 · F3 — 언어별 로컬 캐시 키 · 30000 상한 · 거절 키 미기록 · 손상 원격 장부 미룸', async (t) => {
  const { 설정, 받기 } = 받기모듈();
  const 상대 = (l) => `docs/마케팅/기획장부/손글씨이름_후보${l === 'mn' ? '' : `_${l}`}.json`;
  const 빈장부 = (언어, 더 = {}) => JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', ...(언어 ? { 언어 } : {}), 설명: '시험', 갱신: '2026-12-08', 후보: [], ...더 }, null, 2) + '\n';
  const 항목 = (keyHash, 이름, 한글, lang) => ({ keyHash, date: '2026-12-09', 이름, 한글, 음절: Array.from(한글), ...(lang ? { lang } : {}) });
  const w = await 세상(t, { [상대('mn')]: 빈장부(null), [상대('en')]: 빈장부('en') });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  let 원격본문 = null;
  const 보냄 = (items, n) => { 원격본문 = Buffer.from(JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: `2026-12-09T0${n}:00:00Z`, items }, null, 2) + '\n'); };
  const 읽기목 = async (req) => (req.mode === 'list'
    ? { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] }
    : { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] });
  const 올려진 = [];
  const 올리기목 = (사본, 파일들, 메시지) => {
    const 내용 = Object.fromEntries(파일들.map((f) => [f, JSON.parse(읽(path.join(사본, ...f.split('/'))))]));
    올려진.push({ 파일들, 내용 });
    w.여럿커밋(Object.fromEntries(파일들.map((f) => [f, JSON.stringify(내용[f], null, 2) + '\n'])), 메시지);
    return { ok: true, error: null };
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });
  const seen = () => JSON.parse(읽(cfg.자리.이름이력)).seen;

  // GF1: 예전 평문 캐시(16-hex)는 mn으로만 인정한다 — 같은 키의 en 요청은 건너뛰지 않는다. 캐시 6000건(> 옛 상한 5000)도 잘리지 않는다(F3)
  const 옛캐시 = Array.from({ length: 6000 }, (_, i) => `en:${i.toString(16).padStart(16, '0')}`);
  write(cfg.자리.이름이력, JSON.stringify({ schema: 'synk-name-import-seen/v1', seen: ['8888888888888888', ...옛캐시] }));
  보냄([항목('8888888888888888', 'Анужин', '아누진'), 항목('8888888888888888', 'Emma', '엠마', 'en')], 1);
  const r1 = await 받기돌림();
  assert.equal(r1.코드, 0, JSON.stringify(r1));
  assert.equal(올려진.length, 1);
  assert.deepEqual(올려진[0].파일들, [상대('en')], 'mn은 평문 캐시로 건너뛰고 en만 반영');
  assert.deepEqual(올려진[0].내용[상대('en')].반영이력, ['8888888888888888']);
  const s1 = seen();
  assert.ok(s1.includes('en:8888888888888888') && s1.includes('8888888888888888'));
  assert.equal(s1.length, 6002, 'F3 — 30000 상한 안에서 이력이 잘리지 않는다');
  assert.ok(s1.includes(옛캐시[0]), '먼저 온 이력도 남는다');

  // GF2: 변환에서 거절된 키는 원격 반영이력 · 로컬 캐시 어디에도 적지 않는다 → 같은 키로 고쳐 보내면 받아들인다
  fs.rmSync(cfg.자리.이름이력, { force: true });
  보냄([항목('9999999999999999', 'fuck', '퍽', 'en'), 항목('aaaaaaaaaaaaaaa1', 'Liam', '리암', 'en')], 2);
  const r2 = await 받기돌림();
  assert.equal(r2.코드, 0, JSON.stringify(r2));
  assert.equal(올려진.length, 2);
  const en2 = 올려진[1].내용[상대('en')];
  assert.deepEqual(en2.후보.map((x) => x.이름).sort(), ['Emma', 'Liam']);
  assert.deepEqual(en2.반영이력, ['8888888888888888', 'aaaaaaaaaaaaaaa1'], '거절된 9999… 키는 반영이력에 없다');
  assert.ok(!seen().includes('en:9999999999999999'), '거절된 키는 로컬 캐시에도 없다');
  보냄([항목('9999999999999999', 'Noah', '노아', 'en')], 3);
  const r3 = await 받기돌림();
  assert.equal(r3.코드, 0, JSON.stringify(r3));
  assert.equal(올려진.length, 3, '정정 재전송을 받아들인다');
  assert.ok(올려진[2].내용[상대('en')].반영이력.includes('9999999999999999'));
  assert.ok(seen().includes('en:9999999999999999'));

  // GF5 · GF3 · GF4: 원격 장부가 손상이면(반영이력 글자 · 16-hex 아닌 원소 · 같은 이름 두 줄 · 제작됨 "false") 덮어쓰지 않고 미룬다
  const 손상들 = [
    { 반영이력: 'aaaaaaaaaaaaaaaa' },
    { 반영이력: ['aaaaaaaaaaaaaaaa', 7] },
    { 후보: [{ 이름: 'Emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: 1, 첫요청일: null, 최근요청일: null, 제작됨: false }, { 이름: 'emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: 2, 첫요청일: null, 최근요청일: null, 제작됨: false }] },
    { 후보: [{ 이름: 'Emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: 1, 첫요청일: null, 최근요청일: null, 제작됨: 'false' }] },
  ];
  for (const [i, 더] of 손상들.entries()) {
    w.커밋(상대('en'), 빈장부('en', 더), `손상 ${i}`);
    fs.rmSync(cfg.자리.이름이력, { force: true });
    보냄([항목(`bbbbbbbbbbbbbbb${i}`, 'Olivia', '올리비아', 'en')], 4 + i);
    const r = await 받기돌림();
    assert.equal(r.코드, 1, `손상 ${i}: ${JSON.stringify(r)}`);
    assert.deepEqual(r.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_INVALID)'], `손상 ${i}`);
    assert.equal(올려진.length, 3, `손상 ${i} — 올리지 않는다`);
  }
});

test('2026-12-10 r2 GG4 · GG6 — 같은 파일의 같은 키는 앞 줄이 거절되면 뒤 정정본을 받고(둘 다 맞으면 한 번만), 원격 장부 언어 칸 false는 미룬다', async (t) => {
  const { 설정, 받기 } = 받기모듈();
  const 상대 = (l) => `docs/마케팅/기획장부/손글씨이름_후보${l === 'mn' ? '' : `_${l}`}.json`;
  const 빈장부 = (언어, 더 = {}) => JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', ...(언어 !== null ? { 언어 } : {}), 설명: '시험', 갱신: '2026-12-08', 후보: [], ...더 }, null, 2) + '\n';
  const 항목 = (keyHash, 이름, 한글, lang) => ({ keyHash, date: '2026-12-09', 이름, 한글, 음절: Array.from(한글), ...(lang ? { lang } : {}) });
  const w = await 세상(t, { [상대('mn')]: 빈장부(false), [상대('en')]: 빈장부('en') });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  let 원격본문 = null;
  const 보냄 = (items, n) => { 원격본문 = Buffer.from(JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: `2026-12-09T0${n}:00:00Z`, items }, null, 2) + '\n'); };
  const 읽기목 = async (req) => (req.mode === 'list'
    ? { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] }
    : { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] });
  const 올려진 = [];
  const 올리기목 = (사본, 파일들, 메시지) => {
    const 내용 = Object.fromEntries(파일들.map((f) => [f, JSON.parse(읽(path.join(사본, ...f.split('/'))))]));
    올려진.push({ 파일들, 내용 });
    w.여럿커밋(Object.fromEntries(파일들.map((f) => [f, JSON.stringify(내용[f], null, 2) + '\n'])), 메시지);
    return { ok: true, error: null };
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });
  보냄([항목('9999999999999999', 'fuck', '퍽', 'en'), 항목('9999999999999999', 'Noah', '노아', 'en'), 항목('aaaaaaaaaaaaaaa1', 'Liam', '리암', 'en'), 항목('aaaaaaaaaaaaaaa1', 'Liam', '리암', 'en')], 1);
  const r1 = await 받기돌림();
  assert.equal(r1.코드, 0, JSON.stringify(r1));
  const en = 올려진[0].내용[상대('en')];
  assert.deepEqual(en.후보.map((x) => [x.이름, x.요청수]).sort(), [['Liam', 1], ['Noah', 1]], '정정본 Noah를 받고, 두 줄 Liam은 한 번만 센다');
  assert.deepEqual([...en.반영이력].sort(), ['9999999999999999', 'aaaaaaaaaaaaaaa1']);
  // GG6: mn 원격 장부의 언어 칸이 false면 mn으로 흘려보내지 않고 미룬다
  보냄([항목('bbbbbbbbbbbbbbb1', 'Анужин', '아누진')], 2);
  const r2 = await 받기돌림();
  assert.equal(r2.코드, 1, JSON.stringify(r2));
  assert.deepEqual(r2.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_INVALID)']);
  assert.equal(올려진.length, 1);
});

test('팁 판단의 실제 포집분을 공유 스풀에서 찾아 기본 스풀과 함께 드레인한다', t => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const a = 팁세상(w);
  const shared = path.join(w.p.data, 'ledger-spool-agent');
  const primary = path.join(w.p.data, 'ledger-spool');
  const m = 맥(w, { 모델: a.모델, deps: a.deps });
  const r = await 실행('tip-judge', {}, m.deps);
  assert.equal(r.결과.status, 'ok', JSON.stringify(r.결과));
  const files = fs.readdirSync(shared).filter(x => /^seg-.*\.jsonl$/.test(x));
  assert.equal(files.length, 1);
  const trace = path.join(shared, files[0]);
  assert.match(읽(trace), /motif.tip_triage.verdict/);
  if (process.platform === 'linux') {
    assert.equal(fs.statSync(shared).mode & 0o7777, 0o2770);
    assert.equal(fs.statSync(trace).mode & 0o777, 0o660);
  }
  write(path.join(primary, 'deferred', 'seg-1-1.jsonl'), '{}\n');
  // 드레인은 서비스 홈(HOME)의 SYNK_보안/원장스풀도 함께 센다. Git Bash가 HOME을 넘기는 Windows PC처럼
  // 실제 홈 스풀이 있는 곳에서도 시험이 그 스풀을 읽지 않게, process.env의 HOME 대신 빈 임시 홈을 준다.
  const home = path.join(w.d, 'home');
  fs.mkdirSync(home);
  const called = [];
  const d = await 실행('ledger-drain', {}, { ...m.deps,
    env: { ...m.deps.env, HOME: home, SYNK_SUPABASE_URL: 'https://local.invalid', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'dummy' },
    run: async (_, args) => {
      assert.equal(args[1], '--스풀');
      called.push(args[2]);
      return { ...성공, out: '{"sent":1}' };
    } });
  assert.deepEqual(called, [primary, shared]);
  assert.deepEqual(d.결과.detail, { segments: 2, drained: 2, tail: '{"sent":1}' });
}));

test('전용 사용자와 스풀 이관은 링크를 따르지 않고 두 계정에만 쓰기를 연다', () => {
  const script = 읽(path.join(AUTO, '서버준비.sh'));
  for (const dir of ['', '/deferred', '/quarantine']) {
    assert.ok(script.includes('d $ROOT/data/ledger-spool-agent' + dir + ' 2770 $AGENT $SPOOL_GROUP -'));
  }
  assert.match(script, /groupadd --system "\$SPOOL_GROUP"/);
  assert.match(script, /d \$ROOT\/sovereign 0755 \$SOVEREIGN_USER root -/);
  const migration = 셸함수('migrate_agent_spool');
  assert.match(migration, /not stat\.S_ISREG\(info\.st_mode\) or info\.st_nlink != 1 or info\.st_uid != os\.geteuid\(\)/);
  assert.match(migration, /os\.link\(file, target, follow_symlinks=False\)\s+except FileExistsError:/);
});

test('리허설 발행물을 서버가 갱신하면 신선도가 만료됐던 규칙으로 인프로세스 판정이 된다', async t => {
  const { rehearseMultiEngine, publishSovereignArtifacts } = await import('../tools/결정론리허설.mjs');
  const { sovereignRefresh } = await imp('jobs/sovereign-refresh.mjs');
  const { tryDecideChoice } = require('../tools/lib/판단모델연결.js');
  const root = tmp(t, 'rehearsal');
  const manifestPath = path.join(root, 'sovereign', '고유엔진_매니페스트.json');
  const packPath = path.join(root, 'sovereign', '고유엔진_정책팩.json');
  const task = 'taste.goreusim.image';
  const choices = ['photo', 'illustration'];
  const rows = Array.from({ length: 100 }, (_, i) => ({ task, choices, label: 'photo', epoch: i + 1 }));
  const result = rehearseMultiEngine(rows, { nowMs: 지금ms });
  publishSovereignArtifacts(result, { manifestPath, packPath, nowMs: 지금ms });

  // 발행 이틀 뒤에는 24시간 신선도만 만료되고 재학습 기한은 남아 있다.
  const nowMs = 지금ms + 2 * 86400000;
  const decide = () => tryDecideChoice({ state: { task }, choices, question: 'choose', nowMs,
    provider: 'synk-sovereign', env: {}, dataClass: 'public_non_pii',
    sovereignManifest: JSON.parse(읽(manifestPath)), sovereignPack: fs.readFileSync(packPath) });
  assert.equal((await decide()).fallback, true);
  const { status, code } = sovereignRefresh({ p: { root }, now: () => nowMs });
  assert.deepEqual({ status, code }, { status: 'ok', code: 'SOVEREIGN_VERIFIED' });
  const manifest = JSON.parse(읽(manifestPath));
  assert.equal(manifest.syncedAt, nowMs);
  assert.equal(manifest.lastServerVerifiedAt, new Date(nowMs).toISOString());
  const hit = await decide();
  assert.deepEqual([hit.ok, hit.choice, hit.provider, hit.fallback], [true, 'photo', 'synk-sovereign', false]);
});

test('서버가 졸업 팩의 바이트와 표본 수를 확인하고 재학습 시한을 연장하지 않는다', async t => {
  const { sovereignRefresh } = await imp('jobs/sovereign-refresh.mjs');
  const root = tmp(t, 'verify');
  const dir = path.join(root, 'sovereign');
  const mf = path.join(dir, '고유엔진_매니페스트.json');
  const pf = path.join(dir, '고유엔진_정책팩.json');
  let now = 지금ms + 2 * 86400000;
  const run = () => sovereignRefresh({ p: { root }, now: () => now });
  assert.deepEqual(run(), { status: 'skipped', code: 'NO_SOVEREIGN_ARTIFACTS' });
  const due = 지금ms + 8 * 86400000;
  const rules = ['one', 'two'].map(engine => ({ engine, outcome: 'GRADUATED', promotable: true, training: 20, holdout: 5 }));
  function install(patch = {}, pack = {}) {
    const bytes = JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true, generatedAt: new Date(지금ms).toISOString(),
      rules: rules.map(r => ({ ...r, ...patch })), ...pack });
    write(pf, bytes);
    write(mf, JSON.stringify({ schema: 'synk-sovereign-manifest/v1', syncedAt: 지금ms, models: rules.map((r, i) => ({
      role: r.engine, artifact_sha256: sha(bytes), effective_retrain_due_at: new Date(i ? now : due).toISOString(),
    })) }));
  }
  function rejectUnchanged(code) {
    const before = fs.readFileSync(mf);
    assert.deepEqual(run(), { status: 'failed', code });
    assert.deepEqual(fs.readFileSync(mf), before);
  }
  install();
  fs.unlinkSync(mf);
  assert.equal(run().code, 'SOVEREIGN_READ_FAILED');
  assert.ok(!fs.existsSync(mf));
  install();
  fs.unlinkSync(pf);
  rejectUnchanged('SOVEREIGN_READ_FAILED');
  write(pf, '{');
  rejectUnchanged('SOVEREIGN_READ_FAILED');
  install();
  write(mf, '{');
  rejectUnchanged('SOVEREIGN_READ_FAILED');
  for (const patch of [{ generatedAt: undefined }, { generatedAt: 0 }, { generatedAt: 'bad' },
    { promotable: undefined }, { promotable: 1 }]) {
    install({}, patch);
    rejectUnchanged('SOVEREIGN_PACK_INVALID');
  }
  install({}, { generatedAt: new Date(now + 60_001).toISOString() });
  rejectUnchanged('SOVEREIGN_CLOCK_SKEW');
  install({}, { generatedAt: new Date(now + 60_000).toISOString() });
  assert.equal(run().status, 'ok');
  const skewed = JSON.parse(읽(mf));
  skewed.models[0].effective_retrain_due_at = new Date(now).toISOString();
  write(mf, JSON.stringify(skewed));
  rejectUnchanged('SOVEREIGN_CLOCK_SKEW');
  for (const affected of [1, 2]) {
    for (const value of ['invalid', new Date(due + 1).toISOString()]) {
      install();
      const data = JSON.parse(읽(mf));
      for (const model of data.models.slice(-affected)) model.effective_retrain_due_at = value;
      write(mf, JSON.stringify(data));
      rejectUnchanged('SOVEREIGN_RETRAIN_CAP_EXCEEDED');
    }
  }
  for (const patch of [{ training: 19 }, { training: undefined }, { holdout: 4 }, { outcome: 'CANDIDATE' }, { promotable: false }]) {
    install(patch);
    assert.equal(run().status, 'failed');
    assert.equal(JSON.parse(읽(mf)).syncedAt, 지금ms);
  }
  install();
  fs.appendFileSync(pf, ' ');
  assert.equal(run().code, 'SOVEREIGN_HASH_MISMATCH');
  assert.equal(JSON.parse(읽(mf)).syncedAt, 지금ms);
  install();
  assert.equal(run().status, 'ok');
  const m = JSON.parse(읽(mf));
  assert.equal(m.syncedAt, now);
  assert.equal(m.lastServerVerifiedAt, new Date(now).toISOString());
  assert.deepEqual(m.models.map(x => x.role), ['one']);
  assert.equal(Date.parse(m.models[0].effective_retrain_due_at), due);
  if (process.platform !== 'win32') assert.equal(fs.statSync(mf).mode & 0o777, 0o644);
  now = due;
  assert.equal(run().code, 'SOVEREIGN_RETRAIN_DUE');
  assert.deepEqual(JSON.parse(읽(mf)).models, []);
  assert.equal(JSON.parse(읽(mf)).syncedAt, m.syncedAt);
  const link = path.join(root, 'link');
  fs.symlinkSync(dir, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(sovereignRefresh({ p: { sovereign: link }, now: () => now }).code, 'SYMLINK_REJECTED');
});

test('스풀 이관은 기존 파일과 링크를 보존하고 세 폴더의 일반 분할 파일만 한 번 옮긴다', { skip: !gitBash() }, t => {
  const dir = tmp(t, 'migrate');
  const src = path.join(dir, 'old', 'SYNK_보안', '원장스풀');
  const dst = path.join(dir, 'data', 'ledger-spool-agent');
  for (const sub of ['', 'deferred', 'quarantine']) {
    write(path.join(src, sub, 'seg-1-1.jsonl'), sub + 'record');
    fs.mkdirSync(path.join(dst, sub), { recursive: true });
  }
  write(path.join(src, 'seg-2-2.jsonl'), 'old');
  write(path.join(dst, 'seg-2-2.jsonl'), 'existing');
  write(path.join(src, 'other.jsonl'), 'other');
  fs.linkSync(path.join(src, 'other.jsonl'), path.join(src, 'seg-hard.jsonl'));
  const migrate = 셸함수('migrate_agent_spool');
  assert.doesNotMatch(migrate, /chmod 0660|chown -h/);
  assert.match(migrate, /runuser -u "\$AGENT" -g "\$SPOOL_GROUP" -- python3 -I -B -/);
  assert.match(migrate, /os\.O_NOFOLLOW \| os\.O_NONBLOCK/);
  assert.match(migrate, /os\.fchmod\(fd, 0o660\)/);
  if (process.platform !== 'win32') fs.symlinkSync(path.join(src, 'other.jsonl'), path.join(src, 'seg-link.jsonl'));
  const s = 셸(dir, `ROOT='${길(dir)}'
AGENT=synk-auto-agent
SPOOL_GROUP=synk-auto-spool
runuser() {
  echo "$2:$4"
  shift 5
  ${process.platform === 'win32' ? `shift
  python -I -B -X utf8 -c 'import sys, os
os.O_NOFOLLOW = os.O_NONBLOCK = 0
os.geteuid = os.getegid = lambda: 0
os.fchmod = lambda fd, mode: None
exec(sys.stdin.read())' "$4" "$5"` : '"$@"'}
}
${migrate.replace('/var/lib/$AGENT', '$ROOT/old')}
migrate_agent_spool
migrate_agent_spool`);
  assert.equal(s.status, 0, s.stderr);
  assert.deepEqual(s.stdout.trim().split(/\r?\n/), Array(2).fill('synk-auto-agent:synk-auto-spool'));
  for (const sub of ['', 'deferred', 'quarantine']) {
    const file = path.join(dst, sub, 'seg-1-1.jsonl');
    assert.equal(읽(file), sub + 'record');
    assert.ok(!fs.existsSync(path.join(src, sub, 'seg-1-1.jsonl')));
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o660);
  }
  assert.equal(읽(path.join(src, 'seg-2-2.jsonl')), 'old');
  assert.equal(읽(path.join(dst, 'seg-2-2.jsonl')), 'existing');
  assert.equal(읽(path.join(src, 'other.jsonl')), 'other');
  assert.equal(읽(path.join(src, 'seg-hard.jsonl')), 'other');
  assert.ok(!fs.existsSync(path.join(dst, 'seg-hard.jsonl')));
  assert.equal(fs.lstatSync(path.join(dst, 'seg-link.jsonl'), { throwIfNoEntry: false }), undefined);
});

test('생산자 저장 잠금이 풀려야 인수하고 이동 도중 생긴 하드 링크는 드레인에서 제거한다', async t => {
  const { takeSegments } = await imp('jobs/agent-spool.mjs');
  const { withStorageLock } = require('../tools/lib/원장스풀러.js');
  const data = tmp(t, 'agent-lock');
  const box = path.join(data, 'agent'), primary = path.join(data, 'primary');
  const src = write(path.join(box, 'seg-1-1.jsonl'), 'good');
  const bad = write(path.join(box, 'seg-1-2.jsonl'), 'bad');
  const inbox = path.join(primary, 'agent-inbox');
  const lock = path.join(box, '.storage.lock');
  const original = Object.getOwnPropertyDescriptor(process, 'getuid');
  Object.defineProperty(process, 'getuid', { configurable: true, value: () => -1 });
  t.after(() => {
    if (original) Object.defineProperty(process, 'getuid', original);
    else delete process.getuid;
  });
  const lstat = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', (file, ...args) => {
    const st = lstat(file, ...args);
    if (st && (file === box || file === src || file === bad)) {
      const mode = file === box ? 0o42770 : 0o100660;
      st.mode = typeof st.mode === 'bigint' ? BigInt(mode) : mode;
    }
    return st;
  });
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (file, dest) => {
    assert.ok(fs.existsSync(lock));
    if (file === bad) fs.linkSync(file, path.join(data, 'other'));
    rename(file, dest);
  });
  withStorageLock(box, () => {
    assert.equal(takeSegments(data, box, primary), inbox);
    assert.ok(fs.existsSync(src) && !fs.existsSync(inbox));
  });
  assert.equal(takeSegments(data, box, primary), inbox);
  assert.deepEqual(fs.readdirSync(inbox), ['seg-1-1.jsonl']);
  assert.equal(읽(path.join(inbox, 'seg-1-1.jsonl')), 'good');
  assert.equal(읽(path.join(data, 'other')), 'bad');
  assert.ok(!fs.existsSync(lock));
});

test('팁 판단이 저장된 뒤 공유에 실패해도 사후 결과와 시트 기록은 남는다', t => 팁판(async () => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 세상(t);
  const a = 팁세상(w);
  const shared = path.join(w.p.data, 'ledger-spool-agent');
  const m = 맥(w, { 모델: a.모델, deps: a.deps });
  const stat = fs.statSync;
  let failed = false;
  t.mock.method(fs, 'statSync', (file, ...args) => {
    if (file === shared && fs.readdirSync(shared).some(f => f.endsWith('.jsonl'))) {
      failed = true;
      throw Error('SHARE_FAILED');
    }
    return stat(file, ...args);
  });
  const result = await 실행('tip-judge', {}, m.deps);
  assert.equal(result.결과.status, 'ok');
  assert.ok(a.시트.length > 0);
  if (process.platform === 'linux') assert.ok(failed);
}));
