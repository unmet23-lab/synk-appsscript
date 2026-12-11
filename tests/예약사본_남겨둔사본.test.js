/* 예약 사본 — 남겨 두고 다시 쓰는 기획 · 총괄 사본(sched-origin-plan|chief-warm, 12-10 장 261210-ALL-origin-warm-worktree-reuse).
 * 임시 bare 원격(origin) · 공용 작업본(메인) · 데우기로 만든 남겨 둔 사본으로 잰다. 실제 저장소 · 원격 · 전역 git 설정은 건드리지 않는다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');

const REPO = path.resolve(__dirname, '..');
for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
Object.assign(process.env, {
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-warm-test-no-global-config'),
  GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
});
// 같은 세션 이어 쓰기는 따로 잰다 — 시험을 돌리는 세션의 id가 섞이지 않게. 들기 --실행은 세션 id가 없으면 거절하니(-b GA3) 기본 id를 둔다
delete process.env.CLAUDE_CODE_HOST_SESSION_ID;
const 기본세션 = '시험-기본';
process.env.CLAUDE_CODE_SESSION_ID = 기본세션;
delete process.env.SYNK_LIGHT_OFF;

const 도구경로 = path.join(REPO, 'tools', '예약사본.js');
const 도구 = require(도구경로);

/** 다른 프로세스가 사본 잠금을 쥐게 한다 — { 자식, 준비 }. 준비는 'ready'(쥠) · 'busy'(못 쥠)로 풀린다 */
function 잠금쥔자식(메인, 작업) {
  const 글 = `const d = require(${JSON.stringify(도구경로)}); const r = d.사본잠금쥐기(${JSON.stringify(메인)}, ${JSON.stringify(작업)});
process.stdout.write(r.거절 ? 'busy\\n' : 'ready\\n'); setInterval(() => {}, 1e6);`;
  const 자식 = spawn(process.execPath, ['-e', 글], { stdio: ['ignore', 'pipe', 'pipe'] });
  const 준비 = new Promise((풀, 막) => {
    let 받음 = '', 오류 = '';
    자식.stdout.on('data', (d) => { 받음 += d; if (받음.includes('\n')) 풀(받음.trim()); });
    자식.stderr.on('data', (d) => { 오류 += d; });
    자식.on('exit', (c) => 막(new Error(`잠금 자식이 먼저 끝남(${c}) ${오류}`)));
  });
  return { 자식, 준비 };
}
async function 강제종료(자식) {
  if (자식.exitCode !== null || 자식.signalCode !== null) return;
  const 끝남 = once(자식, 'exit');
  자식.kill('SIGKILL');
  await 끝남;
}
/** 다른 프로세스에서 도구 명령을 돌린다 — { 코드, 글 } */
function 자식으로(argv, 세션) {
  const r = spawnSync(process.execPath, [도구경로, ...argv], { encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_SESSION_ID: 세션 } });
  return { 코드: r.status, 글: `${r.stdout}${r.stderr}` };
}

const 깃 = (폴더) => (...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 폴더, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
function 쓰기(폴더, 경로, 내용) {
  const 파일 = path.join(폴더, 경로);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, 내용);
  return 파일;
}
const 미디어꼴 = /\.(wav|png|jpe?g|webp|mp3|m4a|mp4|mov)$/i;
function 미디어들(폴더) {
  const 찾음 = [];
  const 걷기 = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) 걷기(p); else if (미디어꼴.test(e.name)) 찾음.push(path.relative(폴더, p));
    }
  };
  걷기(폴더);
  return 찾음;
}
/** 이 작업본에서 실제로 쓰이는 설정(--worktree · --local · 공용을 모두 합친 값)에 sparse가 켜져 있지 않은가(A2). 값이 없을 때(종료 1)만 「없음」이고 그 밖의 오류는 던진다 */
function 사본설정없음(폴더) {
  const r = spawnSync('git', ['config', '--bool', '--get', 'core.sparseCheckout'], { cwd: 폴더, encoding: 'utf8' });
  if (r.status === 1) return true;
  if (r.status !== 0) throw new Error(`git config 읽기 실패(종료 ${r.status}) — ${r.stderr || r.error}`);
  return !/^(?:true|yes|on|1)$/i.test(r.stdout.trim());
}
/** 막 끝난 프로세스의 pid — 쓰는 중 표시의 주인이 죽은 회차를 흉내 낸다 */
function 죽은pid() { return spawnSync(process.execPath, ['-e', '']).pid; }
/** 쓰는 중 표시를 3시간 넘게 지난, 주인 프로세스가 죽은 표시로 바꾼다(끝 없이 멈춘 회차) */
function 멈춘표시로(표시자리, 덧 = {}) {
  const 표시 = JSON.parse(fs.readFileSync(표시자리, 'utf8'));
  fs.writeFileSync(표시자리, JSON.stringify({ ...표시, 시작: new Date(Date.now() - 3 * 3600_000 - 60_000).toISOString(), pid: 죽은pid(), ...덧 }));
  return 표시;
}
/** main을 부르고 { 코드, 글 }을 돌려준다 */
function 부르기(argv) {
  const 앞 = console.log;
  const 줄 = [];
  console.log = (...a) => { 줄.push(a.join(' ')); };
  try { return { 코드: 도구.main(argv), 글: 줄.join('\n') }; } finally { console.log = 앞; }
}

/** origin · 메인(미디어 포함) — 남겨 둔 사본은 데우기로 만든다 */
function 판() {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-warm-'));
  const 원격 = path.join(뿌리, 'origin.git');
  const 메인 = path.join(뿌리, 'main');
  깃(뿌리)('init', '-q', '--bare', '-b', 'master', 원격);
  깃(뿌리)('clone', '-q', 원격, 메인);
  쓰기(메인, '.gitignore', 'out/\n*.mp4\nnode_modules\n.tmp/\n.claude/worktrees/\n');
  쓰기(메인, 'docs/마케팅/편A/기획.md', '기획\n');
  쓰기(메인, 'docs/마케팅/편A/장면/s1.png', '장면');
  쓰기(메인, 'docs/마케팅/편A/소리/v1.wav', '소리');
  쓰기(메인, 'docs/캐릭터/정본/몽글.png', '그림');
  쓰기(메인, 'docs/라디오/1화.mp3', '소리');
  쓰기(메인, 'docs/홍보물/표지.jpg', '그림');
  쓰기(메인, 'tools/a.js', '1\n');
  쓰기(메인, 'node_modules/표지/index.js', 'module.exports = 1;\n');
  const g = 깃(메인);
  g('add', '-A'); g('commit', '-q', '-m', '처음'); g('push', '-q', 'origin', 'master');
  const 사본 = path.join(메인, '.claude', 'worktrees', 'sched-origin-chief-warm');
  /** origin에 새 커밋을 올린다(다른 회차가 올린 것처럼) */
  const 새커밋 = (경로, 내용) => { 쓰기(메인, 경로, 내용); g('add', '-A'); g('commit', '-q', '-m', `새 ${경로}`); g('push', '-q', 'origin', 'master'); };
  const 머리 = (폴더) => 깃(폴더)('rev-parse', 'HEAD').trim();
  const 원격머리 = () => 깃(메인)('ls-remote', 원격, 'refs/heads/master').split('\t')[0];
  const 표시 = () => path.join(깃(사본)('rev-parse', '--absolute-git-dir').trim(), 'synk-warm-run');
  // 공용 작업본과 refs를 나누지 않는 다른 클론 — 여기서 올리면 메인 · 사본의 origin/master는 fetch 전까지 뒤처진 채다(GA3)
  const 다른곳 = path.join(뿌리, 'other');
  const 밖 = () => {
    if (!fs.existsSync(다른곳)) 깃(뿌리)('clone', '-q', 원격, 다른곳);
    else { 깃(다른곳)('fetch', '-q', 'origin'); 깃(다른곳)('reset', '-q', '--hard', 'origin/master'); }
    return 깃(다른곳);
  };
  /** 다른 클론에서 origin에 새 커밋을 올리고 그 커밋을 돌려준다 */
  const 밖에서올리기 = (경로, 내용) => { const o = 밖(); 쓰기(다른곳, 경로, 내용); o('add', '-A'); o('commit', '-q', '-m', `밖 ${경로}`); o('push', '-q', 'origin', 'master'); return o('rev-parse', 'HEAD').trim(); };
  /** 다른 클론에서 origin master를 그 커밋으로 강제로 되감는다 */
  const 밖에서되감기 = (sha) => { 밖()('push', '-q', '-f', 'origin', `${sha}:refs/heads/master`); };
  return { 뿌리, 원격, 메인, 사본, 새커밋, 머리, 원격머리, 표시, 밖에서올리기, 밖에서되감기, 치우기: () => fs.rmSync(뿌리, { recursive: true, force: true }) };
}
/** 데우기가 sparse 무늬를 쓰지 못하게 한다 — 무늬 파일 자리에 폴더를 만들어 sparse-checkout set만 실패한다(사본에는 .git만 남고 잠금도 없다) */
function 무늬막기(메인, 이름 = 'sched-origin-chief-warm') {
  fs.mkdirSync(path.join(메인, '.git', 'worktrees', 이름, 'info', 'sparse-checkout'), { recursive: true });
}
function 데운판() {
  const t = 판();
  const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true });
  assert.equal(r.결과, '만듦', JSON.stringify(r));
  return t;
}

test('데우기 — 미리 보기는 아무것도 만들지 않고, --실행이면 미디어를 풀지 않은 가벼운 사본을 만들며, 다시 부르면 상태만 보인다', () => {
  const t = 판();
  try {
    const 미리 = 부르기(['데우기', 'origin-chief', '--저장소', t.메인]);
    assert.equal(미리.코드, 0);
    assert.match(미리.글, /^\[미리 보기\] 만들 것: .*sched-origin-chief-warm/m);
    assert.equal(fs.existsSync(t.사본), false, '미리 보기는 만들지 않는다');

    const r = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(r.코드, 0, r.글);
    assert.match(r.글, /^\[만듦\] .*sched-origin-chief-warm · 가지 worktree-sched-origin-chief-warm · 가볍게\(무늬 \d+개/m);
    assert.ok(fs.existsSync(path.join(t.사본, 'docs/마케팅/편A/기획.md')), '문서는 푼다');
    assert.ok(fs.existsSync(path.join(t.사본, 'tools/a.js')));
    assert.deepEqual(미디어들(t.사본), [], '그림 · 소리 · 영상을 풀지 않는다');
    assert.equal(t.머리(t.사본), t.원격머리(), 'origin/master 판');
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '', '깨끗하다');
    assert.ok(미디어들(t.메인).length >= 5, '공용 작업본 미디어는 그대로');
    assert.equal(사본설정없음(t.메인), true, '공용 작업본에는 sparse를 걸지 않는다');

    const 다시 = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(다시.코드, 0);
    assert.match(다시.글, /^\[있음\] .* 등록 됨 · 가지 worktree-sched-origin-chief-warm · 미커밋 0개 · 쓰는 중 아님 — 손대지 않음/m);
    // 세션 사본 안에서 불러도 공용 작업본 쪽에 만든다
    const 기획 = 도구.데우기({ 저장소: t.사본, 대상: 'origin-plan', 실행: true });
    assert.equal(기획.결과, '만듦');
    assert.equal(기획.사본, path.join(t.메인, '.claude', 'worktrees', 'sched-origin-plan-warm'));
  } finally { t.치우기(); }
});

test('데우기 — 대상은 origin-plan · origin-chief만', () => {
  assert.throws(() => 도구.인자읽기(['데우기']), /데우기 대상/);
  assert.throws(() => 도구.인자읽기(['데우기', 'origin-build']), /모르는 인자/);
  assert.throws(() => 도구.인자읽기(['데우기', 'origin-chief', 'origin-plan']), /모르는 인자/);
  assert.throws(() => 도구.인자읽기(['들기', 'origin-chief']), /모르는 인자/);
  assert.deepEqual(도구.인자읽기(['데우기', 'origin-plan', '--실행']), { 명령: '데우기', 실행: true, json: false, 저장소: null, 대상: 'origin-plan' });
  assert.throws(() => 도구.데우기({ 대상: 'session-retro' }), /데우기 대상/);
});

test('데우기 — 남아 있는 가지에 origin에 없는 커밋이 있으면 만들지 않고, 만들다 실패하면 이번에 만든 폴더만 거둔다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    // ① 남은 가지에 올리지 않은 커밋
    const 옆 = path.join(t.뿌리, 'side');
    g('worktree', 'add', '-q', '-b', 'worktree-sched-origin-chief-warm', 옆, 'origin/master');
    쓰기(옆, 'x.md', '안 올린 것\n'); 깃(옆)('add', '-A'); 깃(옆)('commit', '-q', '-m', '안 올림');
    const 가지머리 = t.머리(옆);
    let r = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(r.코드, 1);
    assert.match(r.글, /^\[만들지 못함\] .*origin에 없는 커밋/m);
    assert.equal(fs.existsSync(t.사본), false);
    assert.equal(g('rev-parse', 'worktree-sched-origin-chief-warm').trim(), 가지머리, '가지를 그대로 둔다');
    // ② 가지가 깨끗하지만 다른 사본에 체크아웃돼 있다 — 가지를 옮기지도 만들지도 않고, 원래 있던 가지는 지우지 않는다
    깃(옆)('reset', '-q', '--hard', 'origin/master');
    r = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(r.코드, 1, r.글);
    assert.match(r.글, /^\[만들지 못함\] .*다른 사본에 걸려 있다/m);
    assert.equal(fs.existsSync(t.사본), false, '반쪽 폴더를 남기지 않는다');
    assert.ok(g('rev-parse', '--verify', 'worktree-sched-origin-chief-warm').trim(), '원래 있던 가지는 남는다');
    assert.ok(fs.existsSync(path.join(옆, 'x.md')) === false && fs.existsSync(옆), '다른 사본은 그대로');
    // ③ 그 사본을 치우면 남은 가지를 새 origin/master로 옮겨(update-ref CAS) 만든다 — 원격을 한 커밋 전진시켜 가지가 실제로 옮겨졌는지 본다(GA5)
    g('worktree', 'remove', '--force', 옆);
    const 가지앞 = g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim();
    const 새것 = t.밖에서올리기('tools/a.js', '전진\n');
    assert.notEqual(가지앞, 새것);
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    const 가지뒤 = g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim();
    assert.equal(가지뒤, 새것, '가지가 받은 origin/master로 옮겨졌다');
    assert.equal(g('rev-parse', `${가지뒤}^`).trim(), 가지앞, '한 커밋 전진');
    assert.equal(t.머리(t.사본), t.원격머리());
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '전진\n');
  } finally { t.치우기(); }
});

test('들기 — 깨끗한 남겨 둔 사본은 origin/master의 새 커밋으로 맞추고 「다시 씀: 맞춘 파일 N개, 걸린 초」를 낸다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    // 다른 클론에서 올린다 — 사본의 origin/master가 들기 직전까지 실제로 뒤처져 있어야 들기의 fetch가 맞춘 것을 잰다(GA3)
    t.밖에서올리기('docs/오리진/판/새장.md', '새 장\n');
    t.밖에서올리기('tools/a.js', '2\n');
    const 원격 = t.원격머리();
    assert.notEqual(앞, 원격);
    assert.equal(깃(t.사본)('rev-parse', 'origin/master').trim(), 앞, '들기 직전 사본의 origin/master는 뒤처져 있다');
    const r = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.equal(r.코드, 0, r.글);
    assert.match(r.글, /^\[들어옴\] /m);
    assert.match(r.글, /^다시 씀: 맞춘 파일 2개, \d+(\.\d)?초$/m);
    assert.match(r.글, /^가볍게: 이미 가볍게 함$/m, '데우기가 건 무늬를 그대로 쓴다');
    assert.equal(t.머리(t.사본), 원격, 'origin/master로 맞춘다');
    assert.equal(깃(t.사본)('rev-parse', '--abbrev-ref', 'HEAD').trim(), 'worktree-sched-origin-chief-warm', '가지 이름은 그대로');
    assert.equal(fs.readFileSync(path.join(t.사본, 'docs/오리진/판/새장.md'), 'utf8'), '새 장\n');
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '2\n');
    assert.deepEqual(미디어들(t.사본), [], '맞춘 뒤에도 미디어는 풀지 않는다');
    assert.ok(fs.lstatSync(path.join(t.사본, 'node_modules')).isSymbolicLink(), 'node_modules를 잇는다');
    const 표시 = JSON.parse(fs.readFileSync(t.표시(), 'utf8'));
    assert.ok(Date.parse(표시.시작) > Date.now() - 60_000, '쓰는 중 표시를 적는다');
    assert.equal(fs.existsSync(path.join(t.사본, 'synk-warm-run')), false, '표시는 작업본에 안 보인다');
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '', '표시 · 링크가 미커밋으로 잡히지 않는다');
  } finally { t.치우기(); }
});

test('들기 — 미커밋 파일이 있으면 그 파일을 그대로 두고 「다시 쓰지 못함」과 파일 이름을 내며 종료 코드가 0이 아니다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    쓰기(t.사본, 'docs/오리진/메모.md', '앞 회차가 쓰던 것\n');
    쓰기(t.사본, 'tools/a.js', '고치던 것\n');
    const r = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.notEqual(r.코드, 0);
    assert.match(r.글, /^\[다시 쓰지 못함\] /m);
    assert.match(r.글, /까닭: 미커밋 파일 2개/);
    assert.match(r.글, /남음: 미커밋 docs\/오리진\/메모\.md/);
    assert.match(r.글, /남음: 미커밋 tools\/a\.js/);
    assert.match(r.글, /EnterWorktree\(name sched-<작업 id>-<MMDD>-<HHmm>\)/);
    assert.equal(fs.readFileSync(path.join(t.사본, 'docs/오리진/메모.md'), 'utf8'), '앞 회차가 쓰던 것\n', '파일을 그대로 둔다');
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '고치던 것\n');
    assert.equal(t.머리(t.사본), 앞, '맞추지 않는다');
    assert.equal(fs.existsSync(t.표시()), false, '쓰는 중 표시를 적지 않는다');
    assert.equal(fs.existsSync(path.join(t.사본, 'node_modules')), false, '들기 일도 하지 않는다');
  } finally { t.치우기(); }
});

test('들기 — origin에 없는 커밋이 있어도 「다시 쓰지 못함」이고 그 커밋을 그대로 둔다', () => {
  const t = 데운판();
  try {
    쓰기(t.사본, 'docs/오리진/메모.md', '커밋만 하고 못 올린 것\n');
    깃(t.사본)('add', '-A'); 깃(t.사본)('commit', '-q', '-m', '못 올림');
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    const r = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.notEqual(r.코드, 0);
    assert.match(r.글, /까닭: origin에 없는 커밋 1개/);
    assert.match(r.글, /남음: origin에 없는 커밋 [0-9a-f]+ 못 올림/);
    assert.equal(t.머리(t.사본), 앞);
  } finally { t.치우기(); }
});

test('들기 — 쓰는 중 표시가 3시간 안이면 「다시 쓰지 못함」, 3시간이 지났거나 끝을 남겼으면 다시 쓴다(빈 · 깨진 표시는 파일 시각으로)', () => {
  const t = 데운판();
  try {
    const 지금 = Date.now();
    const 한도 = 도구.쓰는중한도ms;
    assert.equal(한도, 3 * 3600_000);
    const 들기 = (옵션 = {}) => 도구.들기({ 저장소: t.사본, 실행: true, ...옵션 });
    const 표시쓰기 = (글, 수정 = null) => { fs.writeFileSync(t.표시(), 글); if (수정 !== null) fs.utimesSync(t.표시(), 수정 / 1000, 수정 / 1000); };
    const 시작글 = (ms, 덧 = {}) => JSON.stringify({ 시작: new Date(ms).toISOString(), ...덧 });

    // 3시간에서 1초 모자람 — 쓰는 중
    표시쓰기(시작글(지금 - 한도 + 1000));
    let r = 들기({ 지금 });
    assert.equal(r.결과, '다시 쓰지 못함');
    assert.match(r.까닭.join('\n'), /다른 회차가 쓰는 중\(표시 180분 전 시작, 끝 없음/);
    // 앞으로 간 시각(시계 어긋남)도 쓰는 중
    표시쓰기(시작글(지금 + 60_000));
    assert.equal(들기({ 지금 }).결과, '다시 쓰지 못함');
    // 빈 표시 · 깨진 JSON · 시각 없는 표시 — 파일 시각이 최근이면 쓰는 중
    for (const 글 of ['', '{"시작":', '[]', '{"세션":"x"}']) {
      표시쓰기(글);
      r = 들기();
      assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(글));
      assert.match(r.까닭.join('\n'), /표시 깨짐 · 파일 시각으로/);
    }
    // 같은 깨진 표시라도 파일 시각이 3시간 넘게 지났으면 다시 쓴다
    표시쓰기('{"시작":', 지금 - 한도 - 1000);
    assert.equal(들기({ 지금 }).결과, '들어옴');
    // 정확히 3시간 — 다시 쓴다
    표시쓰기(시작글(지금 - 한도));
    r = 들기({ 지금 });
    assert.equal(r.결과, '들어옴');
    assert.equal(typeof r.다시씀.파일, 'number');
    // 3시간 안이어도 끝을 남겼으면 다시 쓴다
    표시쓰기(시작글(지금 - 60_000, { 끝: new Date(지금).toISOString() }));
    assert.equal(들기({ 지금 }).결과, '들어옴');
    // main 종료 코드
    표시쓰기(시작글(Date.now()));
    const m = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.notEqual(m.코드, 0);
    assert.match(m.글, /^\[다시 쓰지 못함\]/m);
  } finally { t.치우기(); }
});

test('들기 — 같은 세션이 다시 부르면(압축 · 깨어난 뒤) 맞추지 않고 이어 쓴다, 다른 세션이면 「다시 쓰지 못함」', () => {
  const t = 데운판();
  try {
    process.env.CLAUDE_CODE_SESSION_ID = '세션-가';
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴');
    쓰기(t.사본, 'docs/오리진/메모.md', '쓰던 것\n');
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    const r = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.equal(r.코드, 0, r.글);
    assert.match(r.글, /^이어 씀: /m);
    assert.equal(t.머리(t.사본), 앞, '맞추지 않는다');
    assert.equal(fs.readFileSync(path.join(t.사본, 'docs/오리진/메모.md'), 'utf8'), '쓰던 것\n');
    process.env.CLAUDE_CODE_SESSION_ID = '세션-나';
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '다시 쓰지 못함');
    delete process.env.CLAUDE_CODE_SESSION_ID;
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '다시 쓰지 못함', '세션 id가 없으면 이어 쓰지 않는다');
  } finally { process.env.CLAUDE_CODE_SESSION_ID = 기본세션; t.치우기(); }
});

test('들기 — 미리 보기는 맞추지 않고 표시도 쓰지 않는다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    const r = 부르기(['들기', '--저장소', t.사본]);
    assert.equal(r.코드, 0);
    assert.match(r.글, /^남겨 둔 사본: 깨끗함/m);
    assert.equal(t.머리(t.사본), 앞);
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('끝 — 깨끗한 남겨 둔 사본은 「남겨 둠」(종료 0)과 keep 안내를 내고 지우라고 하지 않으며 쓰는 중 표시를 지운다', () => {
  const t = 데운판();
  process.env.CLAUDE_CODE_SESSION_ID = '세션-끝';   // 끝은 자기 세션의 표시만 지운다(GA4)
  try {
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴');
    assert.ok(fs.existsSync(t.표시()));
    // 남은 것이 있으면 지금처럼 「남은 것 있음」 — 표시는 그대로
    쓰기(t.사본, 'docs/오리진/메모.md', '아직\n');
    let r = 부르기(['끝', '--저장소', t.사본, '--실행']);
    assert.equal(r.코드, 1);
    assert.match(r.글, /^\[남은 것 있음\]/m);
    assert.ok(fs.existsSync(t.표시()), '남은 것이 있으면 표시를 둔다');
    fs.rmSync(path.join(t.사본, 'docs/오리진/메모.md'));

    r = 부르기(['끝', '--저장소', t.사본, '--실행']);
    assert.equal(r.코드, 0, r.글);
    assert.match(r.글, /^\[남겨 둠\] /m);
    assert.match(r.글, /ExitWorktree keep/);
    assert.doesNotMatch(r.글, /지워도 됨/);
    assert.doesNotMatch(r.글, /remove/);
    assert.equal(fs.existsSync(t.표시()), false, '쓰는 중 표시를 지운다');
    assert.ok(fs.existsSync(path.join(t.사본, 'tools/a.js')), '사본은 그대로');
    assert.equal(fs.existsSync(path.join(t.사본, 'node_modules')), false, '사본 안 링크는 끊는다(다음 들기가 다시 잇는다)');
    assert.ok(fs.existsSync(path.join(t.메인, 'node_modules/표지/index.js')), '링크 대상은 그대로');
    // 다음 회차가 곧바로 다시 쓴다
    t.새커밋('tools/a.js', '3\n');
    const 다음 = 도구.들기({ 저장소: t.사본, 실행: true });
    assert.equal(다음.결과, '들어옴');
    assert.equal(다음.다시씀.파일, 1);
  } finally { process.env.CLAUDE_CODE_SESSION_ID = 기본세션; t.치우기(); }
});

test('남은사본 — 끝 없이 3시간 넘게 멈춘 남겨 둔 사본만 보이고, 쓰는 중이거나 끝난 남겨 둔 사본은 걷지 않는다', () => {
  const t = 데운판();
  try {
    const 날짜 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-build-1210-0230');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b1', 날짜, 'origin/master');
    const 이름들 = () => 도구.남은사본({ 저장소: 날짜 }).사본.map((s) => s.이름);
    assert.deepEqual(이름들(), [], '데우기만 한 사본은 보지 않는다');
    세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.deepEqual(이름들(), [], '다른 회차가 쓰는 중인 사본은 보지 않는다(GA5)');
    const 표시 = 멈춘표시로(t.표시());
    assert.deepEqual(이름들(), ['sched-origin-chief-warm'], '끝 없이 멈춘 사본은 본다');
    fs.writeFileSync(t.표시(), JSON.stringify(표시));
    세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true }));
    assert.deepEqual(이름들(), []);
  } finally { t.치우기(); }
});

test('남겨둔사본인가 — 공용 작업본 .claude/worktrees 바로 아래 sched-origin-plan|chief-warm만, 비슷한 이름은 아니다', () => {
  const 메인 = path.resolve(path.join('C:', 'Users', 'a', 'Documents', 'SYNK-appsscript'));
  const 자리 = path.join(메인, '.claude', 'worktrees');
  for (const 이름 of ['sched-origin-plan-warm', 'sched-origin-chief-warm']) {
    assert.ok(도구.남겨둔사본인가(path.join(자리, 이름), 메인), 이름);
    assert.ok(도구.남겨둔사본인가(`${path.join(자리, 이름)}${path.sep}`, 메인), `${이름} 끝 빗금`);
    assert.ok(도구.비영상오리진인가(path.join(자리, 이름), 메인), `${이름}도 가볍게 대상`);
  }
  for (const 이름 of ['sched-origin-build-warm', 'sched-session-retro-warm', 'sched-origin-chief-warm2', 'sched-origin-chief-warm-2',
    'sched-origin-chief-warm-1210-0051', 'sched-origin-chief-1210-0051', 'origin-chief-warm', 'xsched-origin-chief-warm'])
    assert.equal(도구.남겨둔사본인가(path.join(자리, 이름), 메인), false, 이름);
  // 대소문자만 다른 이름은 호스트 규칙을 따른다(GA7) — 대소문자를 가리지 않는 Windows에서는 같은 폴더라 남겨 둔 사본이다
  for (const 이름 of ['sched-origin-chief-Warm', 'SCHED-ORIGIN-PLAN-WARM'])
    assert.equal(도구.남겨둔사본인가(path.join(자리, 이름), 메인), process.platform === 'win32', 이름);
  for (const 남 of ['D:/SYNK-worktrees/SYNK-appsscript/sched-origin-chief-warm', path.join(메인, 'sub', '.claude', 'worktrees', 'sched-origin-chief-warm'),
    path.join(자리, 'sched-origin-chief-warm', 'docs')])
    assert.equal(도구.남겨둔사본인가(남, 메인), false, 남);
});

test('날짜 이름 사본 · -warm과 비슷한 이름의 사본은 들기 · 끝이 예전 그대로다(「지워도 됨」 · remove, 다시 씀 없음)', () => {
  const t = 판();
  try {
    for (const 이름 of ['sched-origin-chief-1210-0051', 'sched-origin-chief-warm-1210-0051', 'sched-origin-build-warm']) {
      const 폴더 = path.join(t.메인, '.claude', 'worktrees', 이름);
      깃(t.메인)('worktree', 'add', '-q', '-b', 이름, 폴더, 'origin/master');
      process.env.SYNK_LIGHT_OFF = '1';
      try {
        const 들 = 도구.들기({ 저장소: 폴더, 실행: true });
        assert.equal(들.결과, '들어옴', 이름);
        assert.equal(들.다시씀, undefined, 이름);
        const 끝 = 부르기(['끝', '--저장소', 폴더, '--실행']);
        assert.equal(끝.코드, 0, 이름);
        assert.match(끝.글, /^\[지워도 됨\]/m, 이름);
        assert.doesNotMatch(끝.글, /남겨 둠/, 이름);
        if (이름 !== 'sched-origin-build-warm') assert.match(끝.글, /ExitWorktree remove\(discard_changes: true\)/, 이름);
      } finally { delete process.env.SYNK_LIGHT_OFF; }
    }
  } finally { t.치우기(); }
});

test('들기 — 맞추다 실패하면(인덱스 잠김) 「다시 쓰지 못함」으로 멈추고 쓰는 중 표시를 남기지 않으며 HEAD는 그대로다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    const 잠금 = path.join(깃(t.사본)('rev-parse', '--absolute-git-dir').trim(), 'index.lock');
    fs.writeFileSync(잠금, '');
    const r = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.notEqual(r.코드, 0);
    assert.match(r.글, /^\[다시 쓰지 못함\]/m);
    assert.match(r.글, /까닭: origin\/master로 맞추지 못함/);
    assert.equal(t.머리(t.사본), 앞);
    assert.equal(fs.existsSync(t.표시()), false, '실패하면 표시를 거둔다 — 다음 회차가 3시간 기다리지 않게');
    fs.rmSync(잠금);
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴', '잠금이 풀리면 다시 쓴다');
    assert.equal(t.머리(t.사본), t.원격머리());
  } finally { t.치우기(); }
});

test('들기 — git 밖 파일이 하나라도 있으면(docs/마케팅 안팎 · .tmp) 넘기지 않고 「다시 쓰지 못함」, 링크와 빈 폴더는 세지 않는다', () => {
  const t = 데운판();
  try {
    for (const [경로, 줄] of [['out/master.mp4', 'git 밖 파일 out/master.mp4'], ['docs/마케팅/편A/게시/b1.mp4', 'git 밖 파일 docs/마케팅/편A/게시/b1.mp4'], ['.tmp/메모.md', 'git 밖 파일 .tmp/메모.md']]) {
      쓰기(t.사본, 경로, '앞 회차 것');
      const r = 도구.들기({ 저장소: t.사본, 실행: true });
      assert.equal(r.결과, '다시 쓰지 못함', 경로);
      assert.deepEqual(r.남은파일, [줄]);
      assert.equal(fs.existsSync(path.join(t.메인, 경로)), false, `${경로} — 넘기지 않는다`);
      fs.rmSync(path.join(t.사본, 경로));
    }
    // main도 파일 이름과 0 아닌 종료 코드를 낸다
    쓰기(t.사본, 'out/master.mp4', '앞 회차 것');
    const m = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.notEqual(m.코드, 0, m.글);
    assert.match(m.글, /^\[다시 쓰지 못함\]/m);
    assert.match(m.글, /남음: git 밖 파일 out\/master\.mp4/);
    assert.equal(fs.readFileSync(path.join(t.사본, 'out/master.mp4'), 'utf8'), '앞 회차 것', '보존한다');
    fs.rmSync(path.join(t.사본, 'out/master.mp4'));
    // 남은 빈 폴더(out/ · .tmp/)와 node_modules 링크는 다시 쓰기를 막지 않는다
    fs.symlinkSync(path.join(t.메인, 'node_modules'), path.join(t.사본, 'node_modules'), 'junction');
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴');
  } finally { t.치우기(); }
});

// ── 12-10 GPT 백엔드 검수 지적(GA1~GA7) 재현 ─────────────────────────────
/** 세션 id를 잠깐 바꿔 f를 돈다 */
function 세션으로(id, f) {
  const 앞 = process.env.CLAUDE_CODE_SESSION_ID;
  if (id === null) delete process.env.CLAUDE_CODE_SESSION_ID; else process.env.CLAUDE_CODE_SESSION_ID = id;
  try { return f(); } finally { if (앞 === undefined) delete process.env.CLAUDE_CODE_SESSION_ID; else process.env.CLAUDE_CODE_SESSION_ID = 앞; }
}

test('GA1 — 남겨 둔 사본의 들기는 넘기기를 부르지 않는다: docs/마케팅 git 밖 파일이 있으면 「다시 쓰지 못함」이고 공용 쪽 파일 시각을 되돌리지 않는다', () => {
  const t = 판();
  try {
    // 검사 기록(준비.json)이 옛 시각을 적은 채 origin에 있다
    const 옛 = new Date(Date.now() - 5 * 3600_000);
    옛.setMilliseconds(0);
    t.새커밋('docs/마케팅/편A/게시/준비.json', JSON.stringify({ 검사: { 파일: [{ 경로: '게시/b1.mp4', 수정: 옛.toISOString() }] } }));
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    // 같은 내용의 영상: 사본 쪽은 옛 시각, 공용 쪽은 그 뒤 시각
    const 공용영상 = 쓰기(t.메인, 'docs/마케팅/편A/게시/b1.mp4', '같은 영상');
    const 공용시각 = (Date.now() - 3600_000) / 1000;
    fs.utimesSync(공용영상, 공용시각, 공용시각);
    const 사본영상 = 쓰기(t.사본, 'docs/마케팅/편A/게시/b1.mp4', '같은 영상');
    fs.utimesSync(사본영상, 옛, 옛);
    const 앞 = fs.statSync(공용영상).mtimeMs;
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.deepEqual(r.남은파일, ['git 밖 파일 docs/마케팅/편A/게시/b1.mp4']);
    assert.equal(fs.statSync(공용영상).mtimeMs, 앞, '공용 쪽 시각을 건드리지 않는다');
    // 넘기지 않으니 공용 쪽에 없던 파일도 생기지 않는다
    쓰기(t.사본, 'docs/마케팅/편A/게시/b2.mp4', '새 영상');
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '다시 쓰지 못함');
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/b2.mp4')), false);
  } finally { t.치우기(); }
});

test('GA3 — 사본에 git 밖 파일이 있으면 체크아웃하지 않는다(origin이 그 자리를 추적하게 돼도 덮지 않는다)', () => {
  const t = 데운판();
  try {
    쓰기(t.사본, 'out/메모.md', '앞 회차가 남긴 것\n');
    // origin이 무시되던 자리를 강제로 추적한다
    쓰기(t.메인, 'out/메모.md', 'origin 판\n');
    const g = 깃(t.메인);
    g('add', '-f', 'out/메모.md'); g('commit', '-q', '-m', 'out 추적'); g('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.ok(r.남은파일.includes('git 밖 파일 out/메모.md'), JSON.stringify(r.남은파일));
    assert.equal(fs.readFileSync(path.join(t.사본, 'out/메모.md'), 'utf8'), '앞 회차가 남긴 것\n', '덮지 않는다');
    assert.equal(t.머리(t.사본), 앞);
  } finally { t.치우기(); }
});

test('GA5 · GA10 — 다른 회차의 들기 · 남은사본은 남겨 둔 사본의 git 밖 파일을 넘기지 않는다(3시간이 지난 표시여도 경로와 남은 파일만 보인다)', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 반쯤 = 쓰기(t.사본, 'docs/마케팅/편A/게시/반쯤.mp4', '굽는 중');
    const 한시간전 = (Date.now() - 3600_000) / 1000;
    fs.utimesSync(반쯤, 한시간전, 한시간전);
    const 날짜 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-build-1210-0230');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b1', 날짜, 'origin/master');
    process.env.SYNK_LIGHT_OFF = '1';
    try {
      const r = 세션으로('세션-나', () => 도구.들기({ 저장소: 날짜, 실행: true }));
      assert.equal(r.결과, '들어옴');
      assert.deepEqual(r.남은사본.사본.map((s) => s.이름), [], '쓰는 중인 남겨 둔 사본은 보지 않는다');
      assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/반쯤.mp4')), false, '넘기지 않는다');
      // 표시가 3시간 넘게 지났어도(멈춘 회차) 공용으로 넘기지 않는다(GA10) — 사본 경로와 남은 파일만 보인다
      멈춘표시로(t.표시());
      const 다시 = 세션으로('세션-나', () => 도구.들기({ 저장소: 날짜, 실행: true }));
      assert.deepEqual(다시.남은사본.사본.map((s) => s.이름), ['sched-origin-chief-warm']);
      const 줄 = 다시.남은사본.사본[0];
      assert.equal(줄.남겨둔, true);
      assert.ok(줄.남은파일.includes('docs/마케팅/편A/게시/반쯤.mp4'), JSON.stringify(줄));
      assert.match(줄.넘김.결과, /소유 세션의 `끝`에서만 넘긴다/);
      assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/반쯤.mp4')), false, '-warm 사본은 남은사본이 넘기지 않는다');
      const 글 = 세션으로('세션-나', () => 부르기(['남은사본', '--저장소', 날짜, '--실행']));
      assert.equal(글.코드, 0, 글.글);
      assert.match(글.글, /sched-origin-chief-warm — .* · 건너뜀 — 남겨 둔 사본은 소유 세션의 `끝`에서만 넘긴다/);
      assert.match(글.글, /^    남은 파일 docs\/마케팅\/편A\/게시\/반쯤\.mp4$/m);
      assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/반쯤.mp4')), false);
    } finally { delete process.env.SYNK_LIGHT_OFF; }
  } finally { t.치우기(); }
});

test('GA4 — 끝은 다른 세션의 유효한 쓰는 중 표시면 「남겨 둠」 대신 까닭을 내고 표시 · 링크 · 파일에 손대지 않는다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 영상 = 쓰기(t.사본, 'docs/마케팅/편A/게시/굽는중.mp4', '굽는 중');
    const 표시글 = fs.readFileSync(t.표시(), 'utf8');
    for (const 남 of ['세션-나', null]) {
      const r = 세션으로(남, () => 부르기(['끝', '--저장소', t.사본, '--실행']));
      assert.notEqual(r.코드, 0, r.글);
      assert.match(r.글, /^\[다른 회차가 쓰는 중\] /m);
      assert.match(r.글, /까닭: 다른 회차가 쓰는 중/);
      assert.doesNotMatch(r.글, /남겨 둠|지워도 됨/);
      assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시글, '표시를 지우지 않는다');
      assert.ok(fs.lstatSync(path.join(t.사본, 'node_modules')).isSymbolicLink(), '링크를 끊지 않는다');
      assert.ok(fs.existsSync(영상), '파일을 치우지 않는다');
      assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/굽는중.mp4')), false, '넘기지 않는다');
    }
    // 자기 세션이면 넘기되 git 밖 파일은 지우지 않아 「남은 것 있음」 — 이 회차가 치우고 다시 돌리면 「남겨 둠」
    let r = 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.notEqual(r.코드, 0, r.글);
    assert.match(r.글, /^\[남은 것 있음\] /m);
    assert.ok(fs.existsSync(영상), '지우지 않는다');
    fs.rmSync(영상);
    r = 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.equal(r.코드, 0, r.글);
    assert.match(r.글, /^\[남겨 둠\] /m);
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('끝 — git 밖 파일이 있는 -warm 사본은 그 파일과 node_modules 링크를 그대로 두고 「남은 것 있음」 · 파일 이름 · 회복 안내 · 0 아닌 종료 코드를 낸다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    쓰기(t.사본, 'docs/마케팅/편A/게시/b2.mp4', '새 영상');
    쓰기(t.사본, '.tmp/지적표.md', '이 회차 메모\n');
    const 표시글 = fs.readFileSync(t.표시(), 'utf8');
    const r = 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.notEqual(r.코드, 0, r.글);
    assert.match(r.글, /^\[남은 것 있음\] /m);
    assert.match(r.글, /남음: git 밖 파일 \.tmp\/지적표\.md/);
    assert.match(r.글, /남음: git 밖 파일 docs\/마케팅\/편A\/게시\/b2\.mp4/);
    assert.match(r.글, /→ -warm 사본에 남은 git 밖 파일은 자동으로 지우지 않는다\. 이 회차가 만든 것은 직접 지우거나 공용 작업본으로 옮긴 뒤 끝을 다시 돌린다/);
    assert.doesNotMatch(r.글, /남겨 둠|지워도 됨|remove|치움/);
    assert.equal(fs.readFileSync(path.join(t.사본, 'docs/마케팅/편A/게시/b2.mp4'), 'utf8'), '새 영상', '지우지 않는다');
    assert.equal(fs.readFileSync(path.join(t.사본, '.tmp/지적표.md'), 'utf8'), '이 회차 메모\n', '지우지 않는다');
    assert.ok(fs.lstatSync(path.join(t.사본, 'node_modules')).isSymbolicLink(), 'node_modules 링크를 끊지 않는다');
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시글, '쓰는 중 표시를 둔다');
    assert.equal(fs.readFileSync(path.join(t.메인, 'docs/마케팅/편A/게시/b2.mp4'), 'utf8'), '새 영상', 'docs/마케팅은 예전대로 공용 작업본에 넘긴다');
    // 이 회차가 직접 치우고 다시 돌리면 「남겨 둠」 — 다음 회차가 다시 쓴다
    fs.rmSync(path.join(t.사본, 'docs/마케팅/편A/게시/b2.mp4'));
    fs.rmSync(path.join(t.사본, '.tmp/지적표.md'));
    const 다시 = 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.equal(다시.코드, 0, 다시.글);
    assert.match(다시.글, /^\[남겨 둠\] /m);
    t.새커밋('tools/a.js', '3\n');
    assert.equal(세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
  } finally { t.치우기(); }
});

test('GA6 — fetch가 실패하면 낡은 origin/master로 맞추지 않고 「다시 쓰지 못함」이며 표시를 남기지 않는다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    깃(t.메인)('remote', 'set-url', 'origin', path.join(t.뿌리, '없는-원격.git'));
    const r = 세션으로('세션-가', () => 부르기(['들기', '--저장소', t.사본, '--실행']));
    assert.notEqual(r.코드, 0, r.글);
    assert.match(r.글, /^\[다시 쓰지 못함\]/m);
    assert.match(r.글, /까닭: git fetch origin master 실패/);
    assert.equal(t.머리(t.사본), 앞, '맞추지 않는다');
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('GA7 — 같은 세션의 표시라도 맞추기를 끝냈다는 칸이 없으면 이어 쓰지 않고 다시 맞춘다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    // 표시를 적은 뒤 맞추기 전에 죽은 들기
    fs.writeFileSync(t.표시(), JSON.stringify({ 시작: new Date().toISOString(), 세션: '세션-가', pid: 1 }));
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(r.다시씀.이어씀, undefined, '이어 쓰지 않는다');
    assert.equal(r.다시씀.파일, 1);
    assert.notEqual(t.머리(t.사본), 앞);
    assert.equal(t.머리(t.사본), t.원격머리());
    assert.equal(JSON.parse(fs.readFileSync(t.표시(), 'utf8')).맞춤, true, '맞춘 뒤에 확정한다');
    // 맞춘 뒤 같은 세션이 다시 부르면 이어 쓴다
    t.새커밋('tools/a.js', '3\n');
    const 다시 = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(다시.다시씀.이어씀, true);
  } finally { t.치우기(); }
});

test('GA2 — 데우기는 사본 OS 잠금으로 한 번에 하나만 돌고, 실패를 거둘 때 이번 호출이 만들지 않은 사본 · 가지는 지우지 않는다', async () => {
  const t = 판();
  try {
    // ① 다른 프로세스가 잠금을 쥐고 있으면 아무것도 만들지 않는다
    const 손 = 잠금쥔자식(t.메인, 'origin-chief');
    손.준비.catch(() => {});
    try {
      // 단언이 깨져도 자식을 거두게 try 안에서 기다린다(GA10)
      assert.equal(await 손.준비, 'ready');
      const r = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
      assert.equal(r.코드, 1, r.글);
      assert.match(r.글, /^\[만들지 못함\] .*다른 손이 이 사본을 만지는 중/m);
      assert.equal(fs.existsSync(t.사본), false);
    } finally { await 강제종료(손.자식); }
    // ② 살핀 뒤 · 만들기 전에 다른 손이 그 자리에 사본을 등록하면 — 만들기는 실패하고, 그 사본과 가지는 그대로 둔다
    const 결과 = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 만들기전: () => {
      깃(t.메인)('worktree', 'add', '-q', '-b', 'worktree-sched-origin-chief-warm', t.사본, 'origin/master');
      쓰기(t.사본, 'docs/오리진/메모.md', '남의 일\n');
    } });
    assert.equal(결과.결과, '만들지 못함', JSON.stringify(결과));
    assert.equal(fs.readFileSync(path.join(t.사본, 'docs/오리진/메모.md'), 'utf8'), '남의 일\n', '남의 사본을 지우지 않는다');
    assert.ok(깃(t.메인)('worktree', 'list').includes('sched-origin-chief-warm'));
    assert.ok(깃(t.메인)('rev-parse', '--verify', 'worktree-sched-origin-chief-warm').trim(), '남의 가지를 지우지 않는다');
    // 끝나면 잠금을 푼다 — 다른 프로세스가 곧바로 쥔다
    const 뒤 = 잠금쥔자식(t.메인, 'origin-chief');
    try { assert.equal(await 뒤.준비, 'ready'); } finally { await 강제종료(뒤.자식); }
  } finally { t.치우기(); }
});

// ── 12-10 GPT 다시 검수(-b) 지적 재현 — 사본 잠금 하나로 확인과 행동 사이 틈을 닫는다 ─────────────
test('-b GA1 — 끝이 넘긴 뒤 늦게 생긴 git 밖 파일도 지우지 않고 「남은 것 있음」이다(링크도 그대로)', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const r = 세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true, 넘긴뒤: () => 쓰기(t.사본, 'out/늦은렌더.mp4', '늦게 끝난 렌더') }));
    assert.equal(r.결과, '남은 것 있음', JSON.stringify(r));
    assert.ok(r.남은것.some((x) => x.endsWith('out/늦은렌더.mp4')), JSON.stringify(r.남은것));
    assert.match(r.회복안내, /자동으로 지우지 않는다/);
    assert.equal(fs.readFileSync(path.join(t.사본, 'out/늦은렌더.mp4'), 'utf8'), '늦게 끝난 렌더', '유일한 파일을 지우지 않는다');
    assert.deepEqual(r.끊은링크, []);
    assert.ok(fs.lstatSync(path.join(t.사본, 'node_modules')).isSymbolicLink());
    assert.ok(fs.existsSync(t.표시()), '남은 것이 있으면 표시를 둔다');
  } finally { t.치우기(); }
});

test('-b GA2 — 데우기 실패 정리는 worktree prune을 돌지 않아 끊긴 다른 사본의 등록을 지우지 않는다', () => {
  const t = 판();
  try {
    const 옆 = path.join(t.뿌리, 'side-disconnected');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'side', 옆, 'origin/master');
    fs.rmSync(옆, { recursive: true, force: true });   // 잠시 끊긴 드라이브처럼 폴더가 안 보인다
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 체크아웃전: () => 무늬막기(t.메인) });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /sparse-checkout set 실패/);
    assert.ok(깃(t.메인)('worktree', 'list', '--porcelain').includes('side-disconnected'), '끊긴 사본의 등록이 남는다');
    assert.equal(fs.existsSync(t.사본), false, '.git만 남은 미완성 사본은 force 없는 remove로 거둔다');
    assert.ok(!깃(t.메인)('worktree', 'list').includes('sched-origin-chief-warm'), '등록도 거둔다');
    assert.ok(깃(t.메인)('rev-parse', '--verify', '-q', 'refs/heads/worktree-sched-origin-chief-warm').trim(), '가지는 지우지 않고 남긴다(-e3 GA3)');
    assert.match(r.까닭, /미완성 사본은 거뒀고 가지 worktree-sched-origin-chief-warm는 안전을 위해 그대로 두었다\(다음 데우기가 이어받는다\)/);
  } finally { t.치우기(); }
});

test('-b GA3 — 세션 id가 없는 셸의 들기 --실행은 표시를 남기지 않고 「다시 쓰지 못함」이다(미리 보기는 된다)', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    const r = 세션으로(null, () => 부르기(['들기', '--저장소', t.사본, '--실행']));
    assert.notEqual(r.코드, 0, r.글);
    assert.match(r.글, /^\[다시 쓰지 못함\]/m);
    assert.match(r.글, /까닭: 세션 id 없음/);
    assert.equal(fs.existsSync(t.표시()), false);
    assert.equal(t.머리(t.사본), 앞);
    assert.equal(세션으로(null, () => 도구.들기({ 저장소: t.사본 })).결과, '미리 보기');
  } finally { t.치우기(); }
});

test('-b GA4 — 데우기 실패 정리는 그새 남이 바꾼 같은 이름 가지(올리지 않은 커밋)를 지우지 않는다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    const 안올린 = g('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', '안 올린 커밋').trim();
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 만들기전: () => {
      g('branch', '-f', 'worktree-sched-origin-chief-warm', 안올린);
      쓰기(t.사본, '남의.md', '남의 것\n');
    } });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.equal(g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), 안올린, '남의 가지를 지우지 않는다');
    assert.equal(fs.readFileSync(path.join(t.사본, '남의.md'), 'utf8'), '남의 것\n');
  } finally { t.치우기(); }
});

test('-b GA5 — fetch가 도는 동안 origin이 새로 추적하는 자리에 git 밖 파일이 생기면 체크아웃하지 않는다', () => {
  const t = 데운판();
  try {
    쓰기(t.메인, 'out/자료.zip', 'origin 판');
    const g = 깃(t.메인);
    g('add', '-f', 'out/자료.zip'); g('commit', '-q', '-m', 'out 추적'); g('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const r = 도구.들기({ 저장소: t.사본, 실행: true, 맞추기전: () => 쓰기(t.사본, 'out/자료.zip', '앞 회차가 막 완성한 것') });
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.ok(r.남은파일.includes('git 밖 파일 out/자료.zip'), JSON.stringify(r.남은파일));
    assert.equal(fs.readFileSync(path.join(t.사본, 'out/자료.zip'), 'utf8'), '앞 회차가 막 완성한 것', '덮지 않는다');
    assert.equal(t.머리(t.사본), 앞);
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('-b GA6 — 끝이 도는 동안 다른 프로세스의 들기는 OS 잠금에 막히고, 끝은 시작할 때 읽은 표시가 아니면 지우지 않는다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    let 끼어든들기 = null;
    const 남표시 = JSON.stringify({ 시작: new Date().toISOString(), 세션: '세션-다', 토큰: '남의-토큰', 맞춤: true });
    const r = 세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true, 넘긴뒤: () => {
      끼어든들기 = 자식으로(['들기', '--저장소', t.사본, '--실행'], '세션-나');
      fs.writeFileSync(t.표시(), 남표시);   // 잠금을 거치지 않은 손이 표시를 바꿨다
    } }));
    assert.notEqual(끼어든들기.코드, 0, 끼어든들기.글);
    assert.match(끼어든들기.글, /^\[다시 쓰지 못함\]/m);
    assert.match(끼어든들기.글, /다른 손이 이 사본을 만지는 중/);
    assert.equal(r.결과, '남겨 둠', JSON.stringify(r));
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 남표시, '남의 표시를 지우지 않는다');
    // 끝나면 잠금이 풀린다
    const 잠금 = 도구.사본잠금쥐기(t.메인, 'origin-chief');
    assert.equal(잠금.거절, undefined);
    assert.equal(잠금.재진입, undefined);
    잠금.풀기();
    assert.equal(fs.existsSync(path.join(t.메인, '.git', 'synk-warm-origin-chief.lock')), false, '옛 wx 잠금 파일은 쓰지 않는다');
  } finally { t.치우기(); }
});

test('-b GA7 — 남은사본은 고른 뒤 다른 회차가 들어와 새 표시를 쓴 남겨 둔 사본의 파일을 넘기지 않는다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    멈춘표시로(t.표시());
    const 날짜 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-build-1210-0230');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b1', 날짜, 'origin/master');
    let 고름 = false;
    const r = 도구.남은사본({ 저장소: 날짜, 실행: true, 남겨둔사본고른뒤: () => {
      고름 = true;
      assert.equal(세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
      const 영상 = 쓰기(t.사본, 'docs/마케팅/편A/게시/검토중.mp4', '검토 중');
      const 옛 = (Date.now() - 31 * 60_000) / 1000;
      fs.utimesSync(영상, 옛, 옛);
    } });
    assert.equal(고름, true, '멈춘 사본으로 골랐다');
    assert.deepEqual(r.사본.map((s) => s.이름), [], JSON.stringify(r.사본));
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/검토중.mp4')), false, '넘기지 않는다');
  } finally { t.치우기(); }
});

// ── 12-10 확정 설계(fe2e96ba3300) 보강 — OS 잠금 · --no-overwrite-ignore · update-ref CAS · 끝 미삭제 ─────────────
test('OS잠금 — 다른 프로세스가 쥐면 두 번째 호출은 기다리지 않고 거절되고, 쥔 프로세스를 SIGKILL하면 낡은 잠금 회수 없이 곧바로 다시 쥔다', async () => {
  const t = 판();
  // 단언이 중간에 깨져도 자식이 남거나 부모 잠금이 쥔 채 남지 않게 finally에서 모두 거둔다(GA6)
  const 자식들 = [];
  const 쥔것들 = [];
  const 자식띄우기 = () => { const c = 잠금쥔자식(t.메인, 'origin-chief'); 자식들.push(c.자식); c.준비.catch(() => {}); return c; };
  const 쥐기 = (작업) => { const 잠금 = 도구.사본잠금쥐기(t.메인, 작업); if (잠금.풀기) 쥔것들.push(잠금); return 잠금; };
  try {
    const 손 = 자식띄우기();
    assert.equal(await 손.준비, 'ready');
    const 앞 = Date.now();
    const 둘째 = 쥐기('origin-chief');
    assert.match(String(둘째.거절), /다른 손이 이 사본을 만지는 중/);
    assert.ok(Date.now() - 앞 < 2000, '기다리지 않는다');
    // 다른 작업의 잠금은 따로다
    const 기획 = 쥐기('origin-plan');
    assert.equal(기획.거절, undefined); 기획.풀기();
    // 셋째 프로세스도 거절
    const 셋째 = 자식띄우기();
    assert.equal(await 셋째.준비, 'busy');
    await 강제종료(셋째.자식);
    // 쥔 프로세스가 죽으면 커널이 거둔다 — 파일을 지우거나 시각을 기다리지 않고 곧바로 쥔다
    await 강제종료(손.자식);
    const 자리 = path.join(t.메인, '.git', 'synk-warm-origin-chief.lock.sqlite');
    assert.ok(fs.existsSync(자리), '잠금 파일은 공용 git 폴더 안에 있다');
    const 다시 = 쥐기('origin-chief');
    assert.equal(다시.거절, undefined, '곧바로 다시 쥔다');
    assert.ok(fs.existsSync(자리), '회수하려고 지우지 않는다');
    // 같은 프로세스 안 재진입은 통과하고, 안쪽 풀기는 바깥 잠금을 풀지 않는다
    const 안 = 쥐기('origin-chief');
    assert.equal(안.재진입, true);
    안.풀기();
    const 넷째 = 자식띄우기();
    assert.equal(await 넷째.준비, 'busy', '안쪽 풀기 뒤에도 바깥 잠금은 그대로');
  } finally {
    for (const 자식 of 자식들) await 강제종료(자식);
    for (const 잠금 of 쥔것들.reverse()) 잠금.풀기();
    t.치우기();
  }
});

test('들기 — 깨끗한 -warm 사본의 들기 --실행은 사본 잠금을 쥔 채 안의 남은사본까지 돌아도 데드락 없이 「다시 씀」을 낸다(재진입 · 다른 작업 잠금)', async () => {
  const t = 데운판();
  try {
    // 다른 작업(origin-plan)의 남겨 둔 사본이 끝 없이 3시간 넘게 멈춰 있다 — 들기 안의 남은사본이 그 잠금을 쥐고 본다
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-plan', 실행: true }).결과, '만듦');
    const 기획 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-plan-warm');
    const 기획표시 = path.join(깃(기획)('rev-parse', '--absolute-git-dir').trim(), 'synk-warm-run');
    fs.writeFileSync(기획표시, JSON.stringify({ 시작: new Date(Date.now() - 도구.쓰는중한도ms - 60_000).toISOString(), 세션: '옛-세션' }));
    t.새커밋('tools/a.js', '2\n');
    // 같은 프로세스가 이미 같은 작업의 잠금을 쥔 채 불러도 재진입으로 통과한다
    const 바깥 = 도구.사본잠금쥐기(t.메인, 'origin-chief');
    assert.equal(바깥.거절, undefined);
    let 끼어듦 = null;
    let r;
    try {
      r = 도구.들기({ 저장소: t.사본, 실행: true, 체크아웃직전: () => { 끼어듦 = 자식으로(['끝', '--저장소', t.사본, '--실행'], '세션-나'); } });
    } finally { 바깥.풀기(); }
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(r.다시씀.파일, 1);
    assert.equal(t.머리(t.사본), t.원격머리());
    assert.deepEqual(r.남은사본.사본.map((s) => s.이름), ['sched-origin-plan-warm'], '안의 남은사본이 다른 작업의 사본을 본다');
    // 그 사이 다른 프로세스의 끝은 잠금에 막혀 아무것도 하지 않았다
    assert.notEqual(끼어듦.코드, 0, 끼어듦.글);
    assert.match(끼어듦.글, /다른 손이 이 사본을 만지는 중/);
    // 잠금 없이 부르는 보통 길(main)도 「다시 씀」 줄을 낸다
    t.새커밋('tools/a.js', '3\n');
    fs.rmSync(t.표시());
    const m = 부르기(['들기', '--저장소', t.사본, '--실행']);
    assert.equal(m.코드, 0, m.글);
    assert.match(m.글, /^다시 씀: 맞춘 파일 1개, \d+(\.\d)?초$/m);
    // 들기가 끝나면 잠금이 풀려 있다
    const 뒤 = 잠금쥔자식(t.메인, 'origin-chief');
    try { assert.equal(await 뒤.준비, 'ready'); } finally { await 강제종료(뒤.자식); }
  } finally { t.치우기(); }
});

test('들기 — checkout 바로 앞에 생긴 무시된 파일 자리를 origin/master가 추적하면 덮지 않고 멈춘다(sparse가 아닌 사본은 --no-overwrite-ignore가 막는다)', () => {
  const t = 판();
  process.env.SYNK_LIGHT_OFF = '1';   // 가볍게를 띄우지 않는다 — sparse가 아닌 -warm 사본
  try {
    깃(t.메인)('worktree', 'add', '-q', '-b', 'worktree-sched-origin-chief-warm', t.사본, 'origin/master');
    assert.equal(사본설정없음(t.사본), true, 'sparse가 아니다');
    쓰기(t.메인, 'out/자료.md', 'origin 판');
    const g = 깃(t.메인);
    g('add', '-f', 'out/자료.md'); g('commit', '-q', '-m', 'out 추적'); g('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const 결과 = 도구.들기({ 저장소: t.사본, 실행: true, 체크아웃직전: () => 쓰기(t.사본, 'out/자료.md', '앞 회차가 막 완성한 것') });
    assert.equal(결과.결과, '다시 쓰지 못함', JSON.stringify(결과));
    assert.match(결과.까닭.join('\n'), /origin\/master로 맞추지 못함/);
    assert.equal(fs.readFileSync(path.join(t.사본, 'out/자료.md'), 'utf8'), '앞 회차가 막 완성한 것', '덮지 않는다');
    assert.equal(t.머리(t.사본), 앞, 'HEAD는 그대로');
    assert.equal(fs.existsSync(t.표시()), false, '표시를 거둔다');
    // 치우면 다시 쓴다
    fs.rmSync(path.join(t.사본, 'out/자료.md'));
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴');
    assert.equal(fs.readFileSync(path.join(t.사본, 'out/자료.md'), 'utf8'), 'origin 판');
  } finally { delete process.env.SYNK_LIGHT_OFF; t.치우기(); }
});

test('들기 — 가벼운(sparse) -warm 사본은 git이 --no-overwrite-ignore를 지키지 않으므로 checkout 바로 앞 마지막 확인이 새로 추적할 자리의 파일을 잡는다', () => {
  const t = 데운판();
  try {
    쓰기(t.메인, 'out/자료.md', 'origin 판');
    const g = 깃(t.메인);
    g('add', '-f', 'out/자료.md'); g('commit', '-q', '-m', 'out 추적'); g('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const 결과 = 도구.들기({ 저장소: t.사본, 실행: true, 새자리살피기전: () => 쓰기(t.사본, 'out/자료.md', '앞 회차가 막 완성한 것') });
    assert.equal(결과.결과, '다시 쓰지 못함', JSON.stringify(결과));
    assert.ok(결과.남은파일.includes('origin이 새로 추적하는 자리에 있는 파일 out/자료.md'), JSON.stringify(결과.남은파일));
    assert.equal(fs.readFileSync(path.join(t.사본, 'out/자료.md'), 'utf8'), '앞 회차가 막 완성한 것', '덮지 않는다');
    assert.equal(t.머리(t.사본), 앞);
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('끝 — 깨끗한 -warm 사본의 끝 --실행은 「남겨 둠」 · 종료 0이고 「지워도 됨」 · remove 안내가 없으며 링크를 끊고 표시를 지운다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const r = 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.equal(r.코드, 0, r.글);
    assert.match(r.글, /^\[남겨 둠\] /m);
    assert.match(r.글, /ExitWorktree keep/);
    assert.doesNotMatch(r.글, /지워도 됨|remove|남은 것 있음|자동으로 지우지 않는다/);
    assert.equal(fs.existsSync(path.join(t.사본, 'node_modules')), false);
    assert.equal(fs.existsSync(t.표시()), false);
    assert.ok(fs.existsSync(t.사본), '사본은 남긴다');
  } finally { t.치우기(); }
});

test('-e3 GA3 · GA8 · GA9 — 데우기 실패 정리는 미완성 사본 폴더와 등록만 거두고 가지는 지우지 않으며, 다시 돌린 데우기가 남은 가지를 CAS 경로로 이어받아 온전한 사본을 만든다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    const 가지 = 'refs/heads/worktree-sched-origin-chief-warm';
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 체크아웃전: () => 무늬막기(t.메인) });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /sparse-checkout set 실패/);
    assert.match(r.까닭, /미완성 사본은 거뒀고 가지 worktree-sched-origin-chief-warm는 안전을 위해 그대로 두었다\(다음 데우기가 이어받는다\)/);
    assert.doesNotMatch(r.까닭, /branch -d/);
    assert.equal(fs.existsSync(t.사본), false, '미완성 사본 폴더를 거둔다');
    assert.equal(fs.existsSync(path.join(t.메인, '.git', 'worktrees', 'sched-origin-chief-warm')), false, 'worktree 등록도 거둔다');
    assert.ok(!g('worktree', 'list').includes('sched-origin-chief-warm'));
    const 남은가지 = g('rev-parse', '--verify', '-q', 가지).trim();
    assert.equal(남은가지, t.원격머리(), '가지는 받은 커밋 그대로 남는다');
    // origin을 한 커밋 전진시킨 뒤 다시 데우면 남은 가지를 있던 가지 경로(update-ref CAS)로 이어받아 옮긴다
    const 새것 = t.밖에서올리기('tools/a.js', '이어받음\n');
    const r2 = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true });
    assert.equal(r2.결과, '만듦', JSON.stringify(r2));
    assert.equal(g('rev-parse', 가지).trim(), 새것, '남은 가지를 받은 커밋으로 옮겼다');
    assert.equal(g('rev-parse', `${새것}^`).trim(), 남은가지, '한 커밋 전진(덮지 않고 이어받음)');
    assert.equal(t.머리(t.사본), 새것);
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '이어받음\n');
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief' }).결과, '있음', '온전한 사본으로 본다');
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '');
  } finally { t.치우기(); }
});

test('GA12 — 데우기 실패 정리는 force로 지우지 않는다: 잠금(index.lock)이 있거나 체크아웃된 파일이 있으면 사본과 가지를 그대로 두고 까닭을 알린다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    // ① 잠금이 있는 미완성 사본
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true,
      체크아웃전: () => fs.writeFileSync(path.join(t.메인, '.git', 'worktrees', 'sched-origin-chief-warm', 'index.lock'), '') });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /만든 사본을 지우지 않고 남긴다\(잠금 index\.lock이 있다\)/);
    assert.match(r.까닭, /가지 worktree-sched-origin-chief-warm는 사본이 남아 그대로 둔다/);
    assert.ok(fs.existsSync(path.join(t.사본, '.git')), '사본을 남긴다');
    assert.ok(g('worktree', 'list').includes('sched-origin-chief-warm'));
    assert.ok(g('rev-parse', '--verify', 'refs/heads/worktree-sched-origin-chief-warm').trim(), '가지도 남긴다');
  } finally { t.치우기(); }
});

test('GA13 — 데우기는 체크아웃 직후 HEAD가 받은 커밋인지 대조해, 체크아웃 훅이 남긴 커밋을 잡고 체크아웃된 사본 · 가지를 지우지 않는다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    const 받은 = t.원격머리();
    fs.chmodSync(쓰기(t.메인, '.git/hooks/post-checkout', '#!/bin/sh\ngit commit -q --allow-empty -m hook-commit\n'), 0o755);
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /체크아웃 뒤 HEAD\([0-9a-f]+\)가 받은 커밋\([0-9a-f]+\)과 다르다/);
    assert.match(r.까닭, /만든 사본을 지우지 않고 남긴다\(체크아웃된 파일이 있다/);
    assert.ok(fs.existsSync(path.join(t.사본, 'tools/a.js')), '체크아웃된 사본을 지우지 않는다');
    const 가지 = g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim();
    assert.notEqual(가지, 받은);
    assert.equal(g('log', '-1', '--format=%s', 가지).trim(), 'hook-commit', '훅이 남긴 커밋을 지킨다');
  } finally { t.치우기(); }
});

// ── 12-10 GPT Sol 검수(-d) 지적 재현 — GA1 · GA4 · GB2~GB10 ─────────────
test('-d GA4 — 데우기는 origin이 추적하는 docs/마케팅 영상(.mp4)도 풀지 않는다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    쓰기(t.메인, 'docs/마케팅/편A/게시/추적영상.mp4', '추적되는 영상');
    g('add', '-f', 'docs/마케팅/편A/게시/추적영상.mp4'); g('commit', '-q', '-m', '영상 추적'); g('push', '-q', 'origin', 'master');
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    assert.ok(깃(t.사본)('ls-files', 'docs/마케팅/편A/게시/추적영상.mp4').trim(), '사본도 추적은 한다');
    assert.equal(fs.existsSync(path.join(t.사본, 'docs/마케팅/편A/게시/추적영상.mp4')), false, '영상 확장자는 풀지 않는다');
    assert.deepEqual(미디어들(t.사본), []);
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '');
  } finally { t.치우기(); }
});

test('-d GA1 — 가벼운(sparse) 사본은 origin이 무시 규칙에 걸리는 자리를 새로 추적하면 파일이 없어도 맞추지 않는다', () => {
  const t = 데운판();
  try {
    assert.equal(사본설정없음(t.사본), false, 'sparse 사본이다');
    const g = 깃(t.메인);
    쓰기(t.메인, 'out/추적.md', 'origin 판');
    g('add', '-f', 'out/추적.md'); g('commit', '-q', '-m', 'out 추적'); g('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.match(r.까닭.join('\n'), /가벼운\(sparse\) 사본인데 origin이 무시 규칙에 걸리는 자리 1개를 새로 추적한다/);
    assert.deepEqual(r.남은파일, ['origin이 새로 추적하는 무시된 자리 out/추적.md']);
    assert.equal(t.머리(t.사본), 앞, '맞추지 않는다');
    assert.equal(fs.existsSync(path.join(t.사본, 'out/추적.md')), false);
    assert.equal(fs.existsSync(t.표시()), false, '표시를 거둔다');
  } finally { t.치우기(); }
});

test('-d GB8 — 체크아웃 직전에 다른 회차의 fetch가 공용 origin/master를 옮겨도 fetch 때 고정한 커밋으로 맞춘다', () => {
  const t = 데운판();
  try {
    const A = t.밖에서올리기('tools/a.js', 'A\n');
    let B = null;
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true, 체크아웃직전: () => {
      B = t.밖에서올리기('tools/b.js', 'B\n');
      깃(t.메인)('fetch', '-q', 'origin', 'master');   // 다른 회차의 fetch — 공용 refs/remotes/origin/master가 B로 간다
    } }));
    assert.equal(깃(t.메인)('rev-parse', 'origin/master').trim(), B, '공용 origin/master는 B로 옮겨졌다');
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(t.머리(t.사본), A, '살핀 판(A)으로 맞춘다');
    assert.equal(fs.existsSync(path.join(t.사본, 'tools/b.js')), false, '살피지 않은 B는 체크아웃하지 않는다');
    assert.equal(r.다시씀.파일, 1);
  } finally { t.치우기(); }
});

test('-d GB4 — origin이 되감겨 사본 HEAD의 커밋이 받은 origin/master에 없으면 체크아웃하지 않고 가지를 보존한다', () => {
  const t = 데운판();
  try {
    const 처음 = t.머리(t.사본);
    const X = t.밖에서올리기('tools/a.js', 'X\n');
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    assert.equal(t.머리(t.사본), X);
    fs.rmSync(t.표시());   // 앞 회차가 끝났다
    t.밖에서되감기(처음);   // 다른 곳에서 force-push — 사본의 origin/master는 fetch 전까지 X다
    assert.equal(깃(t.사본)('rev-parse', 'origin/master').trim(), X, 'fetch 앞 살피기는 X를 올린 것으로 본다');
    const r = 세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.match(r.까닭.join('\n'), /HEAD에 받은 origin\/master\([0-9a-f]+\)에 없는 커밋이 있다/);
    assert.ok(r.남은파일.some((x) => x.startsWith(`origin에 없는 커밋 ${X.slice(0, 7)}`)), JSON.stringify(r.남은파일));
    assert.equal(t.머리(t.사본), X, 'HEAD 그대로');
    assert.equal(깃(t.사본)('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), X, '가지 그대로');
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('-d GB3 — 떨어진 HEAD가 깨끗해도 기본 가지에 올리지 않은 커밋이 있으면 그 가지를 덮지 않는다', () => {
  const t = 데운판();
  try {
    쓰기(t.사본, 'docs/오리진/메모.md', '가지에만 있는 것\n');
    깃(t.사본)('add', '-A'); 깃(t.사본)('commit', '-q', '-m', '가지에만');
    const Y = t.머리(t.사본);
    깃(t.사본)('checkout', '-q', '--detach', 'HEAD~1');
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '');
    t.새커밋('tools/a.js', '2\n');
    const 앞 = t.머리(t.사본);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.match(r.까닭.join('\n'), /가지 worktree-sched-origin-chief-warm에 origin에 없는 커밋 1개\(떨어진 HEAD 밖\)/);
    assert.ok(r.남은파일.some((x) => /가지에만$/.test(x)), JSON.stringify(r.남은파일));
    assert.equal(깃(t.사본)('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), Y, '가지를 덮지 않는다');
    assert.equal(t.머리(t.사본), 앞, '떨어진 HEAD 그대로');
  } finally { t.치우기(); }
});

test('-d GB2 — 데우기는 있던 가지를 살핀 뒤 누가 커밋을 쌓으면 update-ref CAS가 거절해 그 커밋을 덮지 않는다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    g('branch', '--no-track', 'worktree-sched-origin-chief-warm', 'origin/master');
    t.밖에서올리기('tools/a.js', '전진\n');
    let 쌓은 = null;
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 만들기전: () => {
      쌓은 = g('commit-tree', 'HEAD^{tree}', '-p', 'refs/heads/worktree-sched-origin-chief-warm', '-m', '살핀 뒤 쌓은 커밋').trim();
      g('update-ref', 'refs/heads/worktree-sched-origin-chief-warm', 쌓은);
    } });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /살핀 뒤 바뀌어 옮기지 않는다\(update-ref CAS 거절\)/);
    assert.equal(g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), 쌓은, '쌓은 커밋을 지킨다');
    assert.equal(fs.existsSync(t.사본), false, '사본을 만들지 않는다');
    assert.ok(!g('worktree', 'list').includes('sched-origin-chief-warm'));
  } finally { t.치우기(); }
});

test('-d GB5 — 같은 세션이 다시 들어와 이어 쓰면 옛판맞추기를 건너뛰어 쓰던 영상을 공용의 동명 판으로 덮지 않는다', () => {
  const t = 데운판();
  try {
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    const 경로 = 'docs/마케팅/편A/게시/작업.mp4';
    const 내것 = 쓰기(t.사본, 경로, '이 세션이 쓰던 것');
    const 두시간전 = (Date.now() - 2 * 3600_000) / 1000;
    fs.utimesSync(내것, 두시간전, 두시간전);
    // 공용 쪽 같은 이름 — 이 파일의 ctime보다 늦고 「지금」보다 30분 넘게 앞이라 옛판맞추기라면 덮을 판
    const 공용 = 쓰기(t.메인, 경로, '공용의 옛 동명 판');
    const 한시간뒤 = (Date.now() + 3600_000) / 1000;
    fs.utimesSync(공용, 한시간뒤, 한시간뒤);
    const 지금 = Date.now() + 2 * 3600_000;
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true, 지금 }));
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(r.다시씀.이어씀, true);
    assert.equal(r.옛판.건너뜀, '이어 씀');
    assert.deepEqual(r.옛판.맞춤, []);
    assert.equal(fs.readFileSync(내것, 'utf8'), '이 세션이 쓰던 것', '덮지 않는다');
  } finally { t.치우기(); }
});

test('-d GB6 · GA10 — 따로 부른 넘기기 --실행은 -warm 사본을 소유 세션 본인일 때만 넘긴다(다른 세션은 만료 · 파일 시각과 상관없이 거절, 잠금이 쥐여 있으면 본인도 거절)', async () => {
  const t = 데운판();
  try {
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    const 경로 = 'docs/마케팅/편A/게시/굽는중.mp4';
    쓰기(t.사본, 경로, '굽는 중');
    const 남 = 자식으로(['넘기기', '--저장소', t.사본, '--실행'], '세션-나');
    assert.equal(남.코드, 1, 남.글);
    assert.match(남.글, /^\[넘기지 않음\] /m);
    assert.match(남.글, /까닭: 다른 세션의 표시 — 남겨 둔 사본은 소유 세션의 `끝`에서만 넘긴다/);
    assert.equal(fs.existsSync(path.join(t.메인, 경로)), false, '넘기지 않는다');
    // 잠금을 다른 프로세스가 쥐고 있으면 자기 세션이라도 넘기지 않는다
    const 손 = 잠금쥔자식(t.메인, 'origin-chief');
    try {
      assert.equal(await 손.준비, 'ready');
      const r = 세션으로('세션-가', () => 부르기(['넘기기', '--저장소', t.사본, '--실행']));
      assert.equal(r.코드, 1, r.글);
      assert.match(r.글, /다른 손이 이 사본을 만지는 중/);
      assert.equal(fs.existsSync(path.join(t.메인, 경로)), false);
    } finally { await 강제종료(손.자식); }
    // 표시를 쥔 세션 자신은 넘긴다
    const 내 = 세션으로('세션-가', () => 부르기(['넘기기', '--저장소', t.사본, '--실행']));
    assert.equal(내.코드, 0, 내.글);
    assert.equal(fs.readFileSync(path.join(t.메인, 경로), 'utf8'), '굽는 중');
    // 3시간이 지나고 주인이 죽었고 파일을 31분 전에 고쳤어도(끝 없이 멈춘 회차) 다른 세션의 넘기기는 공용으로 덮지 않는다(GA10)
    const 둘째 = 'docs/마케팅/편A/게시/멈춘.mp4';
    const 둘째파일 = 쓰기(t.사본, 둘째, '멈춘 회차');
    쓰기(t.메인, 둘째, '공용의 옛 판');
    const 옛 = (Date.now() - 31 * 60_000) / 1000;
    for (const p of [둘째파일, path.join(t.사본, 경로)]) fs.utimesSync(p, 옛, 옛);
    fs.utimesSync(path.join(t.메인, 둘째), 옛 - 3600, 옛 - 3600);
    멈춘표시로(t.표시());
    const 멈춤 = 자식으로(['넘기기', '--저장소', t.사본, '--실행'], '세션-나');
    assert.equal(멈춤.코드, 1, 멈춤.글);
    assert.match(멈춤.글, /^\[넘기지 않음\] /m);
    assert.match(멈춤.글, /소유 세션의 `끝`에서만 넘긴다/);
    assert.equal(fs.readFileSync(path.join(t.메인, 둘째), 'utf8'), '공용의 옛 판', '공용 쪽을 덮지 않는다');
    // 표시가 없어도(끝났거나 지워짐) 넘기지 않는다
    const 표시글 = fs.readFileSync(t.표시(), 'utf8');
    fs.rmSync(t.표시());
    const 없음 = 자식으로(['넘기기', '--저장소', t.사본, '--실행'], '세션-나');
    assert.equal(없음.코드, 1, 없음.글);
    assert.match(없음.글, /까닭: 쓰는 중 표시가 없다 — 남겨 둔 사본은 소유 세션의 `끝`에서만 넘긴다/);
    assert.equal(fs.readFileSync(path.join(t.메인, 둘째), 'utf8'), '공용의 옛 판');
    fs.writeFileSync(t.표시(), 표시글);
    // 다른 세션의 끝 --실행도 넘기지 않고 「남은 것 있음」이다
    const 남끝 = 세션으로('세션-나', () => 도구.끝({ 저장소: t.사본, 실행: true }));
    assert.equal(남끝.결과, '남은 것 있음', JSON.stringify(남끝));
    assert.match(남끝.넘김.결과, /건너뜀 — 남겨 둔 사본은 소유 세션의 `끝`에서만 넘긴다/);
    assert.ok(남끝.남은것.some((x) => x.endsWith(둘째)), JSON.stringify(남끝.남은것));
    assert.equal(fs.readFileSync(path.join(t.메인, 둘째), 'utf8'), '공용의 옛 판');
    // 소유 세션 본인의 끝 --실행만 넘긴다(만료된 내 표시라도 주인이다 — GA6)
    const 내끝 = 세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true }));
    assert.equal(내끝.넘김.결과, '넘김', JSON.stringify(내끝));
    assert.equal(fs.readFileSync(path.join(t.메인, 둘째), 'utf8'), '멈춘 회차');
  } finally { t.치우기(); }
});

test('-d GB7 — origin이 추적 폴더를 파일로(또는 파일을 폴더로) 바꾸면 깨끗한 사본은 맞추고, 그 폴더에 무시 · 미추적 파일이 있으면 맞추지 않는다', () => {
  const t = 판();
  try {
    t.새커밋('tools/preset/index.js', 'module.exports = 1;\n');
    t.새커밋('tools/b', '파일\n');
    t.새커밋('tools/c/index.js', 'module.exports = 3;\n');
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    const g = 깃(t.메인);
    // ① 폴더 → 파일, 파일 → 폴더
    g('rm', '-q', '-r', 'tools/preset', 'tools/b');
    쓰기(t.메인, 'tools/preset', '이제 파일\n');
    쓰기(t.메인, 'tools/b/c.md', '이제 폴더\n');
    g('add', '-A'); g('commit', '-q', '-m', '종류 바꿈'); g('push', '-q', 'origin', 'master');
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/preset'), 'utf8'), '이제 파일\n');
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/b/c.md'), 'utf8'), '이제 폴더\n');
    assert.equal(t.머리(t.사본), t.원격머리());
    fs.rmSync(t.표시());
    // ② 폴더 → 파일인데 그 폴더 안에 무시된 파일이 생겼다 · 새 폴더 자리에 미추적 파일이 생겼다
    g('rm', '-q', '-r', 'tools/c');
    쓰기(t.메인, 'tools/c', '이제 파일\n');
    쓰기(t.메인, 'tools/새폴더/a.md', '새 폴더\n');
    g('add', '-A'); g('commit', '-q', '-m', '또 바꿈'); g('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const 다시 = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true, 새자리살피기전: () => {
      쓰기(t.사본, 'tools/c/out/렌더.md', '무시된 결과물');
      쓰기(t.사본, 'tools/새폴더', '미추적 파일');
    } }));
    assert.equal(다시.결과, '다시 쓰지 못함', JSON.stringify(다시));
    assert.ok(다시.남은파일.includes('origin이 새로 추적하는 자리에 있는 파일 tools/c'), JSON.stringify(다시.남은파일));
    assert.ok(다시.남은파일.includes('origin이 새로 추적하는 자리에 있는 파일 tools/새폴더'), JSON.stringify(다시.남은파일));
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/c/out/렌더.md'), 'utf8'), '무시된 결과물');
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/새폴더'), 'utf8'), '미추적 파일');
    assert.equal(t.머리(t.사본), 앞);
  } finally { t.치우기(); }
});

test('-d GB9 · GA3 — 데우기는 끊긴 반쪽 사본을 고치지 않고 「만들지 못함」(종료 1)과 원인 · 정리 안내를 내며, 남은 파일이 있거나 추적 파일이 사라진 사본도 실패로 알린다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    g('worktree', 'add', '-q', '--no-checkout', '-b', 'worktree-sched-origin-chief-warm', t.사본, 'origin/master');
    assert.deepEqual(fs.readdirSync(t.사본), ['.git'], '반쪽 사본');
    for (const 인자 of [[], ['--실행']]) {
      const 반쪽 = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, ...인자]);
      assert.equal(반쪽.코드, 1, 반쪽.글);
      assert.match(반쪽.글, /^\[만들지 못함\] .*끊긴 반쪽 사본이다\(\.git만 있고 index · 체크아웃 없음/m);
      assert.match(반쪽.글, /자동으로 마저 만들지 않는다\. 정리: .*git worktree remove --force .*데우기를 다시 돌린다/);
      assert.deepEqual(fs.readdirSync(t.사본), ['.git'], `${인자.join(' ') || '미리 보기'} — 손대지 않는다`);
      assert.equal(사본설정없음(t.사본), true, 'sparse 무늬도 걸지 않는다');
    }
    // 안내대로 거두고 다시 돌리면 남은 가지를 새 사본에 붙여 만든다
    g('worktree', 'remove', '--force', t.사본);
    const r = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(r.코드, 0, r.글);
    assert.match(r.글, /^\[만듦\] /m);
    assert.ok(fs.existsSync(path.join(t.사본, 'tools/a.js')));
    assert.deepEqual(미디어들(t.사본), [], '가볍게 만든다');
    assert.equal(사본설정없음(t.사본), false);
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '');
    assert.match(부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']).글, /^\[있음\] /m, '다 만든 뒤에는 있음');
    // 추적 파일이 사라진 사본은 「있음」이 아니다
    fs.rmSync(path.join(t.사본, 'tools/a.js'));
    const 사라짐 = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(사라짐.코드, 1, 사라짐.글);
    assert.match(사라짐.글, /^\[만들지 못함\] .*사라진 추적 파일 1개/m);
    // index 없이 파일이 남은 반쪽 사본은 건드리지 않고 실패
    const 기획 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-plan-warm');
    g('worktree', 'add', '-q', '--no-checkout', '-b', 'worktree-sched-origin-plan-warm', 기획, 'origin/master');
    쓰기(기획, '남은.md', '남은 것\n');
    const 손상 = 부르기(['데우기', 'origin-plan', '--저장소', t.메인, '--실행']);
    assert.equal(손상.코드, 1, 손상.글);
    assert.match(손상.글, /^\[만들지 못함\] .*index가 없는데 파일 1개가 있다/m);
    assert.equal(fs.readFileSync(path.join(기획, '남은.md'), 'utf8'), '남은 것\n');
    assert.equal(fs.existsSync(path.join(기획, 'tools/a.js')), false, '체크아웃하지 않는다');
    // 등록되지 않은 폴더도 「있음」이 아니다
    g('worktree', 'remove', '--force', 기획);
    쓰기(기획, '손.md', '손으로 만든 폴더\n');
    const 미등록 = 부르기(['데우기', 'origin-plan', '--저장소', t.메인, '--실행']);
    assert.equal(미등록.코드, 1, 미등록.글);
    assert.match(미등록.글, /등록되지 않은 폴더/);
  } finally { t.치우기(); }
});

test('-d GB10 — 남은사본은 잠금 충돌이 아닌 잠금 오류를 건너뛰지 않고 오류로 적으며 종료 코드 1을 낸다', () => {
  const t = 데운판();
  try {
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    멈춘표시로(t.표시());
    const 날짜 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-build-1210-0230');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b1', 날짜, 'origin/master');
    // 잠금 DB 자리에 폴더가 있어 열 수 없다 — 누가 쥔 것(충돌)이 아니라 잠금 오류다
    const 자리 = path.join(t.메인, '.git', 'synk-warm-origin-chief.lock.sqlite');
    fs.rmSync(자리, { force: true });
    fs.mkdirSync(자리);
    const r = 도구.남은사본({ 저장소: 날짜 });
    assert.equal(r.오류.length, 1, JSON.stringify(r));
    assert.ok(같은길(r.오류[0].폴더, t.사본), JSON.stringify(r.오류));
    assert.match(r.오류[0].까닭, /사본 잠금을 쥐지 못함/);
    const m = 부르기(['남은사본', '--저장소', 날짜]);
    assert.equal(m.코드, 1, m.글);
    assert.match(m.글, /^  잠금 오류: .*sched-origin-chief-warm — 사본 잠금을 쥐지 못함/m);
    // 잠금이 정상이면 오류가 없고 종료 0
    fs.rmSync(자리, { recursive: true, force: true });
    const 정상 = 부르기(['남은사본', '--저장소', 날짜]);
    assert.equal(정상.코드, 0, 정상.글);
  } finally { t.치우기(); }
});
const 같은길 = (가, 나) => path.resolve(가).toLowerCase() === path.resolve(나).toLowerCase();

// ── 12-10 아스트라 · 카본 핵심 검수(-e) 지적 재현 ─────────────
/** fs 함수 하나를 잠깐 바꿔 f를 돈다 — 도구도 같은 fs 모듈을 쓴다 */
function fs바꿔서(이름, 바꿈, f) {
  const 앞 = fs[이름];
  fs[이름] = 바꿈(앞);
  try { return f(); } finally { fs[이름] = 앞; }
}
const 같은자리 = (가, 나) => { const k = (p) => path.resolve(String(p)).toLowerCase(); return k(가) === k(나); };
const 권한오류 = () => Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });

test('-e GB5 — 같은 세션이 들기 --실행으로 이어 쓰면 쓰는 중 표시의 시각을 지금으로 고치고 주인 pid · 호스트를 적는다', () => {
  const t = 데운판();
  try {
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    const 처음 = JSON.parse(fs.readFileSync(t.표시(), 'utf8'));
    assert.equal(처음.pid, process.pid);
    assert.equal(처음.호스트, os.hostname());
    assert.ok(Date.parse(처음.pid시작) <= Date.now());
    // 2시간 50분 전에 들어온 회차가 다시 들어온다
    fs.writeFileSync(t.표시(), JSON.stringify({ ...처음, 시작: new Date(Date.now() - 170 * 60_000).toISOString() }));
    const 지금 = Date.now();
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true, 지금 }));
    assert.equal(r.다시씀.이어씀, true, JSON.stringify(r));
    const 뒤 = JSON.parse(fs.readFileSync(t.표시(), 'utf8'));
    assert.equal(Date.parse(뒤.시작), 지금, '시각을 지금으로');
    assert.equal(뒤.토큰, 처음.토큰, '같은 회차의 표시');
    assert.equal(뒤.맞춤, true);
    // 3시간이 지나도(처음 들기 기준) 다른 세션의 들기는 막힌다
    const 남 = 세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true, 지금: 지금 + 60 * 60_000 }));
    assert.equal(남.결과, '다시 쓰지 못함');
    // 미리 보기 재진입은 표시를 쓰지 않는다
    const 앞글 = fs.readFileSync(t.표시(), 'utf8');
    세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 지금: 지금 + 1000 }));
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 앞글);
  } finally { t.치우기(); }
});

test('-e GA1 — 3시간이 지난 표시라도 주인 프로세스가 살아 있으면 남은사본 --실행 · 다른 세션의 들기가 공용으로 내놓거나 덮지 않는다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 영상 = 쓰기(t.사본, 'docs/마케팅/편A/게시/긴회차.mp4', '두 시간째 굽는 중');
    const 옛 = (Date.now() - 31 * 60_000) / 1000;
    fs.utimesSync(영상, 옛, 옛);
    const 날짜 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-build-1210-0230');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b1', 날짜, 'origin/master');
    멈춘표시로(t.표시(), { pid: process.pid });
    const r = 도구.남은사본({ 저장소: 날짜, 실행: true });
    assert.deepEqual(r.사본.map((s) => s.이름), [], '살아 있는 회차는 보지 않는다');
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/긴회차.mp4')), false);
    fs.rmSync(영상);
    const 들 = 세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(들.결과, '다시 쓰지 못함', JSON.stringify(들));
    assert.match(들.까닭.join('\n'), /표시는 3시간이 지났지만 표시를 쓴 프로세스\(pid \d+\)가 아직 살아 있다/);
    // 다른 호스트의 pid는 이 호스트에서 대조하지 않는다
    멈춘표시로(t.표시(), { pid: process.pid, 호스트: '다른-호스트' });
    assert.equal(세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
  } finally { t.치우기(); }
});

test('-e B1 — 남은사본은 남겨 둔 사본의 만료를 옵션의 지금으로 판정한다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 표시 = JSON.parse(fs.readFileSync(t.표시(), 'utf8'));
    fs.writeFileSync(t.표시(), JSON.stringify({ ...표시, pid: 죽은pid() }));   // 방금 시작 · 주인은 죽음
    const 날짜 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-build-1210-0230');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b1', 날짜, 'origin/master');
    assert.deepEqual(도구.남은사본({ 저장소: 날짜 }).사본.map((s) => s.이름), []);
    assert.deepEqual(도구.남은사본({ 저장소: 날짜, 지금: Date.now() + 4 * 3600_000 }).사본.map((s) => s.이름), ['sched-origin-chief-warm']);
  } finally { t.치우기(); }
});

test('-e B4 — 떨어진 HEAD면 미리 보기도 기본 가지의 올리지 않은 커밋을 보고 「다시 쓰지 못함」이다', () => {
  const t = 데운판();
  try {
    쓰기(t.사본, 'docs/오리진/메모.md', '가지에만 있는 것\n');
    깃(t.사본)('add', '-A'); 깃(t.사본)('commit', '-q', '-m', '가지에만');
    깃(t.사본)('checkout', '-q', '--detach', 'HEAD~1');
    const r = 부르기(['들기', '--저장소', t.사본]);
    assert.equal(r.코드, 1, r.글);
    assert.match(r.글, /까닭: 가지 worktree-sched-origin-chief-warm에 origin에 없는 커밋 1개\(떨어진 HEAD 밖\)/);
    assert.match(r.글, /남음: origin에 없는 커밋 [0-9a-f]+ 가지에만/);
  } finally { t.치우기(); }
});

test('-e GB1 · GA11 — 맞추기는 merge --ff-only 한 번이다: 검사 뒤 이 가지에 쌓인 커밋 C가 있으면 merge 앞 재확인(-e3 GA2)이 작업 파일 · HEAD를 건드리지 않고 거절해 C와 작업본을 지킨다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.밖에서올리기('tools/a.js', '2\n');
    let C = null;
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true, 체크아웃직전: () => {
      C = 깃(t.메인)('commit-tree', `${앞}^{tree}`, '-p', 앞, '-m', '살핀 뒤 쌓은 커밋').trim();
      깃(t.메인)('update-ref', 'refs/heads/worktree-sched-origin-chief-warm', C);
    } }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.match(r.까닭.join('\n'), /HEAD · 가지가 밖에서 바뀌었다.*merge를 부르지 않았다\(아무것도 맞추지 않았다\)/);
    assert.ok(r.남은파일.some((x) => /^origin에 없는 커밋 [0-9a-f]+ 살핀 뒤 쌓은 커밋$/.test(x)), JSON.stringify(r.남은파일));
    assert.equal(깃(t.메인)('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), C, '쌓은 커밋 C를 지킨다');
    assert.equal(t.머리(t.사본), C, 'HEAD는 가지에 붙은 그대로');
    assert.equal(깃(t.사본)('symbolic-ref', '--short', 'HEAD').trim(), 'worktree-sched-origin-chief-warm');
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '1\n', '작업 파일을 건드리지 않는다');
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '');
    assert.equal(fs.existsSync(t.표시()), false);
    // 깨끗한 보통 길은 가지에 붙은 채 받은 판으로 간다
    깃(t.메인)('update-ref', 'refs/heads/worktree-sched-origin-chief-warm', 앞);
    const 다시 = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(다시.결과, '들어옴', JSON.stringify(다시));
    assert.equal(깃(t.사본)('symbolic-ref', '--short', 'HEAD').trim(), 'worktree-sched-origin-chief-warm');
    assert.equal(t.머리(t.사본), t.원격머리());
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '2\n');
    assert.match(깃(t.사본)('reflog', '-1', 'refs/heads/worktree-sched-origin-chief-warm'), /예약사본 맞추기/);
    // 이미 받은 판이면 git 변경 명령 없이 0개를 맞춘다
    fs.rmSync(t.표시());
    const 같음 = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(같음.결과, '들어옴', JSON.stringify(같음));
    assert.equal(같음.다시씀.파일, 0);
  } finally { t.치우기(); }
});

test('GA9 — merge가 실패하면 앞뒤 HEAD · 가지 연결 · 작업 파일을 대조해, 바뀐 것이 없을 때만 「아무것도 맞추지 않았다」고 한다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    // 이 사본의 가지를 옮기는 참조 갱신만 막는다(fetch의 원격 추적 가지 갱신은 통과)
    fs.chmodSync(쓰기(t.메인, '.git/hooks/reference-transaction', '#!/bin/sh\nif [ "$1" = prepared ] && grep -q refs/heads/worktree-sched; then exit 1; fi\nexit 0\n'), 0o755);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    const 까닭 = r.까닭.join('\n');
    assert.equal(t.머리(t.사본), 앞, 'HEAD 그대로');
    assert.equal(깃(t.사본)('symbolic-ref', '--short', 'HEAD').trim(), 'worktree-sched-origin-chief-warm');
    if (깃(t.사본)('status', '--porcelain').trim()) {
      // 이 git이 파일을 먼저 바꾸고 참조 갱신에서 멈췄다면 그대로라고 하지 않는다
      assert.match(까닭, /사본이 바뀌었다\(부분 전환 — HEAD는 그대로.*미커밋 파일 \d+개\)/);
    } else {
      assert.match(까닭, /거절했다\. HEAD · 가지 · 작업 파일은 그대로다\(아무것도 맞추지 않았다\)/);
      assert.doesNotMatch(까닭, /부분 전환/);
    }
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('-e GB7 — fetch 설정이 origin/master를 갱신하지 않아도 들기는 방금 받은 커밋(FETCH_HEAD)으로 맞춘다', () => {
  const t = 데운판();
  try {
    const 앞 = t.머리(t.사본);
    깃(t.메인)('config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/upstream/*');
    const 새것 = t.밖에서올리기('tools/a.js', 'FETCH_HEAD\n');
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(깃(t.사본)('rev-parse', 'origin/master').trim(), 앞, 'origin/master는 그대로다');
    assert.equal(t.머리(t.사본), 새것, '받은 커밋으로 맞춘다');
    assert.equal(r.다시씀.파일, 1);
  } finally { t.치우기(); }
});

test('-e GB9 — 대소문자를 가리지 않는 파일시스템에서 origin이 추적 파일의 대소문자만 바꾸면 미추적 충돌로 보지 않고 맞춘다', { skip: process.platform !== 'win32' && 'Windows(대소문자 무시) 전용' }, () => {
  const t = 판();
  try {
    t.새커밋('tools/Plan.md', '계획\n');
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    const g = 깃(t.메인);
    g('mv', 'tools/Plan.md', 'tools/plan.md'); g('commit', '-q', '-m', '대소문자만'); g('push', '-q', 'origin', 'master');
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(t.머리(t.사본), t.원격머리());
    assert.equal(깃(t.사본)('ls-files', 'tools').split('\n').filter(Boolean).find((p) => /plan\.md$/i.test(p)), 'tools/plan.md');
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/plan.md'), 'utf8'), '계획\n');
  } finally { t.치우기(); }
});

test('-e GB10 — 남겨 둔 사본의 git 밖 파일을 권한 오류로 못 보면 건너뛰지 않고 「다시 쓰지 못함」 · 「남은 것 있음」이다', () => {
  const t = 데운판();
  try {
    const 잠긴 = 쓰기(t.사본, 'out/잠긴.md', '못 읽는 것');
    const 막기 = (앞) => (p, ...a) => { if (같은자리(p, 잠긴)) throw 권한오류(); return 앞(p, ...a); };
    const r = fs바꿔서('lstatSync', 막기, () => 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.match(r.까닭.join('\n'), /git 밖 파일을 확인 못 함 — EPERM/);
    fs.rmSync(잠긴);
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    쓰기(t.사본, 'out/잠긴.md', '못 읽는 것');
    const 끝 = fs바꿔서('lstatSync', 막기, () => 세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true })));
    assert.equal(끝.결과, '남은 것 있음', JSON.stringify(끝));
    assert.ok(끝.남은것.some((x) => /확인 못 함 — EPERM/.test(x)), JSON.stringify(끝.남은것));
  } finally { t.치우기(); }
});

test('-e GB11 — 끝이 쓰는 중 표시를 지우지 못하면(EPERM) 거짓 「남겨 둠」 대신 「남은 것 있음」(종료 1)이고 링크도 그대로다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 표시자리 = t.표시();
    const r = fs바꿔서('rmSync', (앞) => (p, ...a) => { if (같은자리(p, 표시자리)) throw 권한오류(); return 앞(p, ...a); },
      () => 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행'])));
    assert.equal(r.코드, 1, r.글);
    assert.match(r.글, /^\[남은 것 있음\]/m);
    assert.match(r.글, /남음: 쓰는 중 표시를 지우지 못함 — EPERM/);
    assert.doesNotMatch(r.글, /남겨 둠/);
    assert.ok(fs.existsSync(표시자리));
    assert.ok(fs.lstatSync(path.join(t.사본, 'node_modules')).isSymbolicLink(), '링크를 끊지 않는다');
  } finally { t.치우기(); }
});

test('-e GB6 — 바깥 호출자는 잠금검사끝 같은 옵션으로 넘기기의 잠금 · 표시 검사를 끄지 못한다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 경로 = 'docs/마케팅/편A/게시/굽는중.mp4';
    쓰기(t.사본, 경로, '굽는 중');
    for (const 위조 of [{ 잠금검사끝: true }, { [Symbol('내부잠금검사끝')]: true }]) {
      const r = 세션으로('세션-나', () => 도구.넘기기({ 저장소: t.사본, 실행: true, ...위조 }));
      assert.equal(r.결과, '넘기지 않음', JSON.stringify(r));
    }
    // GA15 — Proxy가 모든 심볼 · 플래그 조회에 true를 돌려줘도, 실행을 처음엔 false · 뒤엔 true로 돌려줘도 우회하지 못한다
    const 모두참 = new Proxy({ 저장소: t.사본, 실행: true }, { get: (o, k) => (k in o ? o[k] : true), has: () => true });
    assert.equal(세션으로('세션-나', () => 도구.넘기기(모두참)).결과, '넘기지 않음');
    let 읽은수 = 0;
    const 바뀌는 = new Proxy({ 저장소: t.사본 }, { get: (o, k) => (k === '실행' ? (읽은수++ > 0) : typeof k === 'symbol' ? true : o[k]) });
    const 바뀜 = 세션으로('세션-나', () => 도구.넘기기(바뀌는));
    assert.equal(바뀜.결과, '미리 보기', JSON.stringify(바뀜));
    assert.equal(읽은수, 1, '실행은 한 번만 읽는다');
    assert.equal(fs.existsSync(path.join(t.메인, 경로)), false, '넘기지 않는다');
  } finally { t.치우기(); }
});

test('-e B2 — 잠금 DB를 열 수 없으면 들기 · 끝 · 넘기기 · 데우기가 던지지 않고 정형 거절(종료 1 · --json)을 낸다', () => {
  const t = 데운판();
  try {
    const 자리 = path.join(t.메인, '.git', 'synk-warm-origin-chief.lock.sqlite');
    fs.rmSync(자리, { force: true });
    fs.mkdirSync(자리);
    const 들 = 세션으로('세션-가', () => 부르기(['들기', '--저장소', t.사본, '--실행', '--json']));
    assert.equal(들.코드, 1, 들.글);
    const 들j = JSON.parse(들.글);
    assert.equal(들j.결과, '다시 쓰지 못함');
    assert.match(들j.까닭[0], /사본 잠금을 쥐지 못함\(잠금 오류\)/);
    const 사람글 = 세션으로('세션-가', () => 부르기(['들기', '--저장소', t.사본, '--실행']));
    assert.match(사람글.글, /EnterWorktree\(name sched-<작업 id>-<MMDD>-<HHmm>\)로 새 사본을 만들고/, '새 사본으로 가라는 안내');
    for (const 명령 of ['끝', '넘기기']) {
      const r = 세션으로('세션-가', () => 부르기([명령, '--저장소', t.사본, '--실행', '--json']));
      assert.equal(r.코드, 1, `${명령} ${r.글}`);
      const j = JSON.parse(r.글);
      assert.equal(j.결과, '잠금 오류', 명령);
      assert.match(j.까닭[0], /사본 잠금을 쥐지 못함\(잠금 오류\)/);
    }
    const 끝글 = 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.match(끝글.글, /^\[잠금 오류\] /m);
    assert.match(끝글.글, /ExitWorktree keep/);
    const 데 = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(데.코드, 1, 데.글);
    assert.match(데.글, /^\[만들지 못함\] .*사본 잠금을 쥐지 못함\(잠금 오류\)/m);
  } finally { t.치우기(); }
});

test('-e GA9 · GB13 — 들기 --실행 안의 남은사본 잠금 오류는 들기 결과의 오류와 종료 코드 1로 드러난다', () => {
  const t = 데운판();
  try {
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-plan', 실행: true }).결과, '만듦');
    const 기획 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-plan-warm');
    const 기획표시 = path.join(깃(기획)('rev-parse', '--absolute-git-dir').trim(), 'synk-warm-run');
    fs.writeFileSync(기획표시, JSON.stringify({ 시작: new Date(Date.now() - 4 * 3600_000).toISOString(), 세션: '옛-세션', pid: 죽은pid() }));
    const 자리 = path.join(t.메인, '.git', 'synk-warm-origin-plan.lock.sqlite');
    fs.rmSync(자리, { force: true });
    fs.mkdirSync(자리);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(r.오류.length, 1, JSON.stringify(r.오류));
    assert.ok(같은자리(r.오류[0].폴더, 기획));
    assert.match(r.오류[0].까닭, /^남은사본 — 사본 잠금을 쥐지 못함/);
    const m = 세션으로('세션-가', () => 부르기(['들기', '--저장소', t.사본, '--실행']));
    assert.equal(m.코드, 1, m.글);
    assert.match(m.글, /^  잠금 오류: .*sched-origin-plan-warm/m);
    assert.match(m.글, /^오류 1건 — 들기 일은 마쳤지만/m);
  } finally { t.치우기(); }
});

test('-e GA8 — 작업 폴더는 깨끗하고 올리지 않은 커밋만 있는 -warm 사본의 끝은 링크 · 표시를 그대로 두고 「남은 것 있음」이다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    쓰기(t.사본, 'docs/오리진/메모.md', '커밋만\n');
    깃(t.사본)('add', '-A'); 깃(t.사본)('commit', '-q', '-m', '올리지 않음');
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '');
    const 표시글 = fs.readFileSync(t.표시(), 'utf8');
    const r = 세션으로('세션-가', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.equal(r.코드, 1, r.글);
    assert.match(r.글, /^\[남은 것 있음\]/m);
    assert.match(r.글, /남음: origin에 없는 커밋 [0-9a-f]+ 올리지 않음/);
    assert.doesNotMatch(r.글, /남겨 둠/);
    assert.ok(fs.lstatSync(path.join(t.사본, 'node_modules')).isSymbolicLink(), '링크를 끊지 않는다');
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시글, '표시를 지우지 않는다');
  } finally { t.치우기(); }
});

test('-e B3 — -warm 사본의 끝은 docs/마케팅 밖 결과물에 1회성 사본의 「지우지 않아도 된다」 문구 대신 -warm 전용 옮기기 안내를 낸다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    쓰기(t.사본, 'out/화면.png', '화면');
    const r = 세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '남은 것 있음');
    assert.match(r.보존안내, /-warm 사본\): .*사본 밖으로 옮긴다/);
    assert.doesNotMatch(r.보존안내, /지우지 않아도/);
  } finally { t.치우기(); }
});

test('-e GB8 — 등록된 사본 폴더에 .git이 없으면 데우기가 위의 공용 작업본으로 판정하지 않고 「만들지 못함」이다', () => {
  const t = 데운판();
  try {
    fs.rmSync(path.join(t.사본, '.git'));
    const r = 부르기(['데우기', 'origin-chief', '--저장소', t.메인, '--실행']);
    assert.equal(r.코드, 1, r.글);
    assert.match(r.글, /^\[만들지 못함\] .*사본 폴더에 \.git이 없다/m);
    assert.ok(fs.existsSync(path.join(t.사본, 'tools/a.js')), '손대지 않는다');
  } finally { t.치우기(); }
});

test('-e GB2 · GA3 — 데우기 실패 정리는 만든 사본에 git 밖 파일(훅 산출물)이 있으면 사본을 지우지 않고 경로를 알린다(걷는 중 사라진 항목이 있어도 모은 목록을 버리지 않는다)', () => {
  const t = 판();
  try {
    // 걷는 중 사라진 항목 — 맨 위 목록에 있지만 lstat하면 ENOENT다. 그 항목만 건너뛰고 훅 산출물은 그대로 찾아야 한다
    const 유령 = (앞) => (p, ...a) => { const 목록 = 앞(p, ...a); return 같은자리(p, t.사본) && Array.isArray(목록) ? [...목록, '사라진항목'] : 목록; };
    const r = fs바꿔서('readdirSync', 유령, () => 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 체크아웃전: () => {
      무늬막기(t.메인);
      쓰기(t.사본, '훅산출/결과.txt', '훅이 남긴 것\n');
    } }));
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /만든 사본을 지우지 않고 남긴다\(git 밖 파일이 있어\(훅산출\/결과\.txt\)\)/);
    assert.equal(fs.readFileSync(path.join(t.사본, '훅산출/결과.txt'), 'utf8'), '훅이 남긴 것\n');
    assert.ok(깃(t.메인)('worktree', 'list').includes('sched-origin-chief-warm'), '등록도 그대로');
    assert.ok(깃(t.메인)('rev-parse', '--verify', 'refs/heads/worktree-sched-origin-chief-warm').trim(), '사본이 쥔 가지는 지우지 않는다');
  } finally { t.치우기(); }
});

test('-e GB3 · GB4 — 있던 가지를 살핀 뒤 다른 작업본이 그 가지를 쥐면 worktree add가 거절하고 가지를 옮기지 않는다, 새 가지는 받은 커밋 그대로 만든다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    g('branch', '--no-track', 'worktree-sched-origin-chief-warm', 'origin/master');
    const 가지앞 = g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim();
    t.밖에서올리기('tools/a.js', '전진\n');
    const 옆 = path.join(t.뿌리, 'side-holder');
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 만들기전: () => g('worktree', 'add', '-q', 옆, 'worktree-sched-origin-chief-warm') });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /다른 사본이 가지 worktree-sched-origin-chief-warm를 쥐고 있으면 git이 거절한다/);
    assert.equal(g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), 가지앞, '남이 쥔 가지를 옮기지 않는다');
    assert.equal(t.머리(옆), 가지앞);
    assert.equal(fs.existsSync(t.사본), false);
    // 새 가지 — 받은 커밋(origin master) 그대로 만들고 사본 HEAD가 그 커밋이다
    g('worktree', 'remove', '--force', 옆);
    g('branch', '-D', 'worktree-sched-origin-chief-warm');
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    assert.equal(t.머리(t.사본), t.원격머리());
    assert.equal(g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), t.원격머리());
  } finally { t.치우기(); }
});

// ── 12-10 아스트라 재검수(-e2) GA1~GA15 근본 단순화 재현 ─────────────
test('GA1 — 떨어진 HEAD(detached)인 -warm 사본은 깨끗해도 다시 쓰지 않고 기본 가지를 옮기지 않는다', () => {
  const t = 데운판();
  try {
    const 가지앞 = 깃(t.메인)('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim();
    깃(t.사본)('checkout', '-q', '--detach', 'HEAD');
    t.새커밋('tools/a.js', '2\n');
    for (const 실행 of [false, true]) {
      const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행 }));
      assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
      assert.match(r.까닭.join('\n'), /가지가 떨어져 있어\(detached HEAD\) 다시 쓰지 못함/);
    }
    assert.equal(깃(t.메인)('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), 가지앞, '가지를 옮기지 않는다');
    assert.equal(t.머리(t.사본), 가지앞);
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('GA2 — 데우기는 worktree add -b가 실패하면 그 자리에 있던 가지를 지우지 않는다(받은 커밋과 같은 곳을 가리켜도)', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    const 받은 = t.원격머리();
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 만들기전: () => g('branch', '--no-track', 'worktree-sched-origin-chief-warm', 받은) });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /worktree add 실패\(종료 \d+\) — 사본 · 가지를 지우지 않는다/);
    assert.equal(g('rev-parse', 'refs/heads/worktree-sched-origin-chief-warm').trim(), 받은, '남이 만든 가지를 지우지 않는다');
    assert.equal(fs.existsSync(t.사본), false);
  } finally { t.치우기(); }
});

test('GA4 — fetch 설정이 refs/remotes/upstream/*만 갱신해도 들기 · 끝 · 다음 들기가 받은 커밋을 올리지 않은 것으로 오판하지 않고 연속으로 다시 쓴다', () => {
  const t = 데운판();
  try {
    깃(t.메인)('config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/upstream/*');
    const 옛origin = 깃(t.사본)('rev-parse', 'origin/master').trim();
    const A = t.밖에서올리기('tools/a.js', 'A\n');
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    assert.equal(t.머리(t.사본), A);
    assert.equal(깃(t.사본)('rev-parse', 'origin/master').trim(), 옛origin, 'origin/master는 옛 커밋에 남는다');
    // 같은 회차의 끝은 받은 A를 올리지 않은 커밋으로 세지 않는다
    const 끝 = 세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true }));
    assert.equal(끝.결과, '남겨 둠', JSON.stringify(끝.남은것));
    // 다음 회차(미리 보기 · 실행)가 곧바로 다시 쓴다
    const B = t.밖에서올리기('tools/a.js', 'B\n');
    assert.equal(세션으로('세션-나', () => 도구.들기({ 저장소: t.사본 })).결과, '미리 보기');
    const 둘 = 세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(둘.결과, '들어옴', JSON.stringify(둘));
    assert.equal(t.머리(t.사본), B);
    // 표시를 만료시킨 뒤 다른 세션이 또 연속으로 들어온다
    멈춘표시로(t.표시());
    const C = t.밖에서올리기('tools/a.js', 'C\n');
    const 셋 = 세션으로('세션-다', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(셋.결과, '들어옴', JSON.stringify(셋));
    assert.equal(t.머리(t.사본), C);
    // 정말 올리지 않은 커밋은 fetch 뒤 받은 커밋 기준으로 잡는다
    fs.rmSync(t.표시());
    쓰기(t.사본, 'docs/오리진/메모.md', '안 올림\n'); 깃(t.사본)('add', '-A'); 깃(t.사본)('commit', '-q', '-m', '안 올린 커밋');
    const 넷 = 세션으로('세션-다', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(넷.결과, '다시 쓰지 못함');
    assert.match(넷.까닭.join('\n'), /origin에 없는 커밋 1개/);
    assert.ok(넷.남은파일.some((x) => /안 올린 커밋$/.test(x)), JSON.stringify(넷.남은파일));
  } finally { t.치우기(); }
});

test('GA5 — 대소문자 무시 파일시스템에서 Plan.mp4가 받은 판에 그대로 있고 plan.mp4가 새로 생기면 1:1 이름 바꿈이 아니므로 새 자리(무시된 자리) 검사를 유지한다', { skip: process.platform !== 'win32' && 'Windows(대소문자 무시) 전용' }, () => {
  const t = 판();
  try {
    t.새커밋('tools/keep.md', '1\n');
    const g = 깃(t.메인);
    // Plan.mp4를 추적한다(무시 규칙 *.mp4 — 강제로)
    쓰기(t.메인, 'tools/Plan.mp4', '영상'); g('add', '-f', 'tools/Plan.mp4'); g('commit', '-q', '-m', 'Plan'); g('push', '-q', 'origin', 'master');
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    // 다른 곳에서 Plan.mp4를 둔 채 plan.mp4를 더한다 — Windows 작업 폴더에는 둘을 함께 둘 수 없어 index로만 만든다
    const 다른곳 = path.join(t.뿌리, 'case');
    깃(t.뿌리)('clone', '-q', t.원격, 다른곳);
    const o = 깃(다른곳);
    const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: 다른곳, input: '새 영상', encoding: 'utf8' }).trim();
    o('update-index', '--add', '--cacheinfo', `100644,${blob},tools/plan.mp4`);
    o('commit', '-q', '-m', 'plan 더함'); o('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    // 고치기 전에는 plan.mp4를 지금 추적 파일(Plan.mp4)로 보아 빼고 그대로 맞췄다. 이제는 새 자리로 살펴 —
    // 같은 이름의 Plan.mp4가 사본에 있으면 덮일 자리로, 없으면 무시된 새 자리로 — 맞추지 않는다
    assert.equal(r.남은파일.length, 1, JSON.stringify(r.남은파일));
    assert.match(r.남은파일[0], /^origin이 새로 추적하는 (?:자리에 있는 파일|무시된 자리) tools\/plan\.mp4$/);
    assert.equal(t.머리(t.사본), 앞);
  } finally { t.치우기(); }
});

test('GA6 — 같은 세션이 3시간 뒤 다시 들기를 불러도 자기 pid를 다른 회차 주인으로 오인하지 않고 이어 쓰며 표시 시각을 고친다', () => {
  const t = 데운판();
  try {
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    const 처음 = 멈춘표시로(t.표시(), { pid: process.pid });   // 3시간이 지났고 주인(이 프로세스)은 살아 있다
    const 지금 = Date.now();
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true, 지금 }));
    assert.equal(r.결과, '들어옴', JSON.stringify(r));
    assert.equal(r.다시씀.이어씀, true);
    const 뒤 = JSON.parse(fs.readFileSync(t.표시(), 'utf8'));
    assert.equal(Date.parse(뒤.시작), 지금, '시각을 지금으로');
    assert.equal(뒤.토큰, 처음.토큰);
    // 다른 세션은 여전히 막힌다(주인이 살아 있다)
    assert.equal(세션으로('세션-나', () => 도구.들기({ 저장소: t.사본, 실행: true, 지금: 지금 + 4 * 3600_000 })).결과, '다시 쓰지 못함');
  } finally { t.치우기(); }
});

test('GA7 — 데우기 상태의 「쓰는 중」은 3시간이 지난 표시라도 같은 호스트의 주인 프로세스가 살아 있으면 쓰는 중이다(들기와 같은 판정)', () => {
  const t = 데운판();
  try {
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    멈춘표시로(t.표시(), { pid: process.pid });
    const 있음 = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true });
    assert.equal(있음.결과, '있음');
    assert.equal(있음.쓰는중, true);
    멈춘표시로(t.표시());   // 주인이 죽었다
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).쓰는중, false);
  } finally { t.치우기(); }
});

test('GA8 — 남은사본은 남겨 둔 사본의 활동 흔적을 권한 오류로 못 읽으면 조용히 건너뛰지 않고 오류 · 종료 1로 드러내고, 들기의 오류에도 담는다', () => {
  const t = 데운판();
  try {
    assert.equal(세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true })).결과, '들어옴');
    const 잠긴 = 쓰기(t.사본, 'docs/마케팅/편A/게시/잠긴.mp4', '못 읽는 것');
    멈춘표시로(t.표시());
    const 날짜 = path.join(t.메인, '.claude', 'worktrees', 'sched-origin-build-1210-0230');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b1', 날짜, 'origin/master');
    const 막기 = (앞) => (p, ...a) => { if (같은자리(p, 잠긴)) throw 권한오류(); return 앞(p, ...a); };
    const r = fs바꿔서('lstatSync', 막기, () => 도구.남은사본({ 저장소: 날짜, 실행: true }));
    assert.equal(r.오류.length, 1, JSON.stringify(r));
    assert.ok(같은자리(r.오류[0].폴더, t.사본));
    assert.match(r.오류[0].까닭, /아직 일하는지 확인 못 함 — .*EPERM/);
    assert.deepEqual(r.사본.map((s) => s.이름), [], '못 본 사본은 보이지 않는다');
    const m = fs바꿔서('lstatSync', 막기, () => 부르기(['남은사본', '--저장소', 날짜, '--실행']));
    assert.equal(m.코드, 1, m.글);
    assert.match(m.글, /^  오류: .*sched-origin-chief-warm — 아직 일하는지 확인 못 함/m);
    process.env.SYNK_LIGHT_OFF = '1';
    try {
      const 들 = fs바꿔서('lstatSync', 막기, () => 세션으로('세션-나', () => 도구.들기({ 저장소: 날짜, 실행: true })));
      assert.equal(들.결과, '들어옴');
      assert.equal(들.오류.length, 1, JSON.stringify(들));
      assert.match(들.오류[0].까닭, /^남은사본 — 아직 일하는지 확인 못 함/);
    } finally { delete process.env.SYNK_LIGHT_OFF; }
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/잠긴.mp4')), false);
  } finally { t.치우기(); }
});

// ── 12-10 Fable 5.2 독립 설계 검토(P2-1 · P3-1 · P3-2) ─────────────────────
test('Fable P2-1 — 데우기 실패 정리는 .git 하나만 떼고 비재귀 rmdir한 뒤 force 없는 worktree remove로 등록까지 거둔다(read-tree · skip-worktree 없이)', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    const 관리 = path.join(t.메인, '.git', 'worktrees', 'sched-origin-chief-warm');
    let 보았다 = null;
    const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true, 체크아웃전: () => 무늬막기(t.메인),
      거두기rmdir앞: () => { 보았다 = { 남은: fs.readdirSync(t.사본), index: fs.existsSync(path.join(관리, 'index')) }; } });
    assert.equal(r.결과, '만들지 못함', JSON.stringify(r));
    assert.match(r.까닭, /sparse-checkout set 실패/);
    assert.doesNotMatch(r.까닭, /남긴다/, JSON.stringify(r));
    assert.deepEqual(보았다, { 남은: [], index: false }, 'rmdir 앞에는 .git까지 떼어 빈 폴더이고 index를 만들지 않았다');
    assert.equal(fs.existsSync(t.사본), false, '사본 폴더를 거둔다');
    assert.equal(fs.existsSync(관리), false, '.git/worktrees/<이름> 등록도 거둔다');
    assert.ok(!g('worktree', 'list').includes('sched-origin-chief-warm'), 'git worktree list에서 사라진다');
    assert.ok(g('rev-parse', '--verify', '-q', 'refs/heads/worktree-sched-origin-chief-warm').trim(), '가지는 지우지 않고 남긴다(-e3 GA3)');
  } finally { t.치우기(); }
});

test('Fable P2-1 — 실패 정리 직전이나 .git을 뗀 뒤 rmdir 앞에 추적 · 무시 경로 파일이 생기면 하나도 지우지 않고 .git을 되돌려 거절한다', () => {
  for (const 때 of ['정리 직전', 'rmdir 앞']) {
    const t = 판();
    try {
      const g = 깃(t.메인);
      const 파일들 = () => { 쓰기(t.사본, 'tools/a.js', '앞 회차의 추적 자리 파일\n'); 쓰기(t.사본, 'out/자료.zip', '무시 자리 파일'); };
      let gitdir앞 = null;
      const r = 도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true,
        체크아웃전: () => { 무늬막기(t.메인); gitdir앞 = fs.readFileSync(path.join(t.사본, '.git'), 'utf8'); if (때 === '정리 직전') 파일들(); },
        ...(때 === 'rmdir 앞' ? { 거두기rmdir앞: 파일들 } : {}) });
      assert.equal(r.결과, '만들지 못함', `${때}: ${JSON.stringify(r)}`);
      assert.match(r.까닭, /만든 사본을 지우지 않고 남긴다/, 때);
      if (때 === 'rmdir 앞') assert.match(r.까닭, /비어 있지 않거나 쓰는 중이라 지우지 않는다.*아무 파일도 지우지 않았다/, 때);
      assert.doesNotMatch(r.까닭, /되돌리지 못함/, 때);
      assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '앞 회차의 추적 자리 파일\n', `${때}: 추적 자리 파일을 지우지 않는다`);
      assert.equal(fs.readFileSync(path.join(t.사본, 'out/자료.zip'), 'utf8'), '무시 자리 파일', `${때}: 무시 자리 파일을 지우지 않는다`);
      assert.ok(fs.lstatSync(path.join(t.사본, '.git')).isFile(), `${때}: .git이 남는다`);
      assert.equal(fs.readFileSync(path.join(t.사본, '.git'), 'utf8'), gitdir앞, `${때}: .git 내용이 그대로다`);
      assert.ok(g('worktree', 'list').includes('sched-origin-chief-warm'), `${때}: 등록이 남는다`);
      assert.ok(g('rev-parse', '--verify', 'refs/heads/worktree-sched-origin-chief-warm').trim(), `${때}: 가지도 남긴다`);
    } finally { t.치우기(); }
  }
});

/** 읽을 때마다 실행 값을 바꾸고 열쇠마다 읽은 횟수를 세는 옵션 Proxy */
function 출렁옵션(바탕, 실행값들) {
  const 셈 = {};
  let 번 = 0;
  const p = new Proxy(바탕, { get(대상, 열쇠) {
    if (typeof 열쇠 === 'string') 셈[열쇠] = (셈[열쇠] || 0) + 1;
    if (열쇠 === '실행') return 실행값들[Math.min(번++, 실행값들.length - 1)];
    return 대상[열쇠];
  } });
  return { p, 셈 };
}

test('Fable P3-1 — 끝 · 들기에 읽을 때마다 실행이 바뀌는 Proxy 옵션을 넘겨도 잠금 · 소유자 검사를 건너뛰지 못한다(열쇠마다 한 번만 읽는다)', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 표시앞 = fs.readFileSync(t.표시(), 'utf8');
    쓰기(t.사본, 'docs/마케팅/편A/게시/가의것.mp4', '세션-가가 굽는 중');
    // 끝: 처음 읽으면 거짓(잠금 건너뜀) · 다음부터 참(실제로 넘기고 지움)
    const 끝옵션 = 출렁옵션({ 저장소: t.사본 }, [false, true]);
    const 끝 = 세션으로('세션-나', () => 도구.끝(끝옵션.p));
    assert.equal(끝.결과, '미리 보기', JSON.stringify(끝));
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시앞, '남의 표시를 지우지 않는다');
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/가의것.mp4')), false, '남의 결과물을 공용으로 넘기지 않는다');
    assert.ok(fs.existsSync(path.join(t.사본, 'docs/마케팅/편A/게시/가의것.mp4')));
    for (const [열쇠, 수] of Object.entries(끝옵션.셈)) assert.ok(수 <= 1, `끝이 ${열쇠}를 ${수}번 읽었다`);
    // 들기: 처음 읽으면 거짓(세션 · 잠금 검사 건너뜀) · 다음부터 참(표시를 쓰고 맞춤)
    fs.rmSync(path.join(t.사본, 'docs/마케팅/편A/게시/가의것.mp4'));
    const 머리앞 = t.머리(t.사본);
    t.새커밋('tools/a.js', '2\n');
    const 들옵션 = 출렁옵션({ 저장소: t.사본 }, [false, true]);
    const 들 = 세션으로('세션-나', () => 도구.들기(들옵션.p));
    // 첫 값(거짓)으로 굳어 미리 보기 길만 탄다 — 남의 표시가 있어 「다시 쓰지 못함」이거나 「미리 보기」이고, 어느 쪽이든 아무것도 쓰지 않는다
    assert.ok(['미리 보기', '다시 쓰지 못함'].includes(들.결과), JSON.stringify(들));
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시앞, '남의 표시를 덮어쓰지 않는다');
    assert.equal(t.머리(t.사본), 머리앞, '맞추지 않는다');
    for (const [열쇠, 수] of Object.entries(들옵션.셈)) assert.ok(수 <= 1, `들기가 ${열쇠}를 ${수}번 읽었다`);
    // 반대로 처음 참 · 다음 거짓이어도 잠금 안에서 소유자 검사로 거절된다
    const 끝옵션2 = 출렁옵션({ 저장소: t.사본 }, [true, false]);
    const 끝2 = 세션으로('세션-나', () => 도구.끝(끝옵션2.p));
    assert.equal(끝2.결과, '다른 회차가 쓰는 중', JSON.stringify(끝2));
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시앞);
  } finally { t.치우기(); }
});

test('Fable P3-2 — 만료된 남의 표시라도 같은 호스트의 주인 pid가 살아 있으면 비소유 세션의 끝 --실행은 「다른 회차가 쓰는 중」으로 거절하고 표시를 지우지 않는다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    멈춘표시로(t.표시(), { pid: process.pid, 호스트: os.hostname() });
    const 표시앞 = fs.readFileSync(t.표시(), 'utf8');
    const r = 세션으로('세션-나', () => 부르기(['끝', '--저장소', t.사본, '--실행']));
    assert.notEqual(r.코드, 0, r.글);
    assert.match(r.글, /^\[다른 회차가 쓰는 중\] /m);
    assert.match(r.글, /까닭: 다른 회차가 쓰는 중\(다른 세션의 표시, 18\d분 전 시작, 끝 없음, 표시를 쓴 프로세스\(pid \d+\)가 아직 살아 있다\)/);
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시앞, '남의 표시를 지우지 않는다');
    // 주인 pid가 죽었으면 만료된 남의 표시로 보아 예전대로 거절하지 않는다(소유자가 아니니 넘기지는 않는다)
    멈춘표시로(t.표시(), { 호스트: os.hostname() });
    const r2 = 세션으로('세션-나', () => 도구.끝({ 저장소: t.사본, 실행: true }));
    assert.notEqual(r2.결과, '다른 회차가 쓰는 중', JSON.stringify(r2));
  } finally { t.치우기(); }
});

// ── 12-10 GPT 아스트라 -e3 지적(GA1~GA9) 재현 ─────────────
test('-e3 GA1 — 이미 받은 판(HEAD === 대상SHA)이어도 fetch 중에 생긴 무시 · 미추적 파일이 있으면 「다시 쓰지 못함」이다', () => {
  const t = 데운판();
  try {
    for (const [경로, 꼴] of [['out/늦은렌더.mp4', /^git 밖 파일 out\/늦은렌더\.mp4$/], ['docs/오리진/늦은메모.md', /^미커밋 docs\/오리진\/늦은메모\.md$/]]) {
      const 앞 = t.머리(t.사본);
      assert.equal(앞, t.원격머리(), '이미 받은 판이다');
      const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true, 맞추기전: () => 쓰기(t.사본, 경로, '늦게 생긴 것') }));
      assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
      assert.match(r.까닭.join('\n'), /받는 동안 사본에 파일이 생겼다/);
      assert.ok(r.남은파일.some((x) => 꼴.test(x)), JSON.stringify(r.남은파일));
      assert.equal(fs.readFileSync(path.join(t.사본, 경로), 'utf8'), '늦게 생긴 것');
      assert.equal(t.머리(t.사본), 앞);
      assert.equal(fs.existsSync(t.표시()), false, '표시를 거둔다');
      fs.rmSync(path.join(t.사본, 경로));
    }
  } finally { t.치우기(); }
});

test('-e3 GA4 · GA6 — Plan.mp4 · PLAN.mp4 → Plan.mp4 · plan.mp4는 1:1 이름 바꿈이 아니므로 sparse 제외 무시 경로의 plan.mp4를 빼지 않고 거절한다', { skip: process.platform !== 'win32' && 'Windows(대소문자 무시) 전용' }, () => {
  const t = 판();
  try {
    // Windows 작업 폴더에는 대소문자만 다른 두 파일을 함께 둘 수 없어 체크아웃 없는 클론의 index로만 만든다
    const 다른곳 = path.join(t.뿌리, 'case3');
    깃(t.뿌리)('clone', '-q', '-n', t.원격, 다른곳);
    const o = 깃(다른곳);
    o('read-tree', 'HEAD');
    const 넣기 = (경로, 내용) => {
      const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: 다른곳, input: 내용, encoding: 'utf8' }).trim();
      o('update-index', '--add', '--cacheinfo', `100644,${blob},${경로}`);
    };
    넣기('docs/마케팅/편A/Plan.mp4', '남는 영상'); 넣기('docs/마케팅/편A/PLAN.mp4', '지울 영상');
    o('commit', '-q', '-m', 'Plan · PLAN'); o('push', '-q', 'origin', 'master');
    assert.equal(도구.데우기({ 저장소: t.메인, 대상: 'origin-chief', 실행: true }).결과, '만듦');
    assert.equal(fs.existsSync(path.join(t.사본, 'docs/마케팅/편A')) && fs.readdirSync(path.join(t.사본, 'docs/마케팅/편A')).some((n) => /\.mp4$/i.test(n)), false, 'sparse가 영상을 풀지 않았다');
    o('rm', '-q', '--cached', 'docs/마케팅/편A/PLAN.mp4');
    넣기('docs/마케팅/편A/plan.mp4', '새 영상');
    o('commit', '-q', '-m', 'PLAN 지우고 plan 더함'); o('push', '-q', 'origin', 'master');
    const 앞 = t.머리(t.사본);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.ok(r.남은파일.some((x) => /^origin이 새로 추적하는 (?:자리에 있는 파일|무시된 자리) docs\/마케팅\/편A\/plan\.mp4$/.test(x)), JSON.stringify(r.남은파일));
    assert.equal(t.머리(t.사본), 앞, 'HEAD는 그대로');
    assert.equal(fs.existsSync(t.표시()), false);
  } finally { t.치우기(); }
});

test('-e3 GA5 — 다른 원격(other)에서 받은 origin에 없는 커밋으로 fast-forward한 -warm 사본의 끝은 FETCH_HEAD에 속지 않고 「남은 것 있음」이며 표시를 지우지 않는다', () => {
  const t = 데운판();
  try {
    세션으로('세션-가', () => assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).결과, '들어옴'));
    const 옆 = path.join(t.뿌리, 'other-remote');
    깃(t.뿌리)('clone', '-q', t.원격, 옆);
    쓰기(옆, 'tools/a.js', 'origin에 없음\n'); 깃(옆)('add', '-A'); 깃(옆)('commit', '-q', '-m', 'origin에 없는 C');
    const C = t.머리(옆);
    깃(t.메인)('remote', 'add', 'other', 옆);
    깃(t.사본)('fetch', '-q', 'other', 'master');
    assert.equal(깃(t.사본)('rev-parse', 'FETCH_HEAD').trim(), C, 'FETCH_HEAD가 다른 원격의 C로 덮였다');
    깃(t.사본)('merge', '-q', '--ff-only', 'FETCH_HEAD');
    assert.equal(t.머리(t.사본), C);
    const 표시글 = fs.readFileSync(t.표시(), 'utf8');
    const r = 세션으로('세션-가', () => 도구.끝({ 저장소: t.사본, 실행: true }));
    assert.equal(r.결과, '남은 것 있음', JSON.stringify(r));
    assert.ok(r.남은것.some((x) => /^origin에 없는 커밋 [0-9a-f]+ origin에 없는 C$/.test(x)), JSON.stringify(r.남은것));
    assert.equal(fs.readFileSync(t.표시(), 'utf8'), 표시글, '표시를 지우지 않는다');
  } finally { t.치우기(); }
});

test('-e3 GA2 · GA7 — merge 바로 앞에 밖에서 가지 ref만 받은 판으로 옮겨 작업 파일 · 인덱스가 옛 판에 남으면 「다시 씀」으로 통과하지 않고 거절한다', () => {
  const t = 데운판();
  try {
    const A = t.머리(t.사본);
    t.새커밋('tools/a.js', 'B\n');
    const B = t.원격머리();
    assert.notEqual(A, B);
    const r = 세션으로('세션-가', () => 도구.들기({ 저장소: t.사본, 실행: true,
      체크아웃직전: () => 깃(t.사본)('update-ref', 'refs/heads/worktree-sched-origin-chief-warm', B) }));
    assert.equal(r.결과, '다시 쓰지 못함', JSON.stringify(r));
    assert.match(r.까닭.join('\n'), /HEAD · 가지가 밖에서 바뀌었다.*merge를 부르지 않았다/);
    assert.doesNotMatch(JSON.stringify(r), /다시 씀/);
    assert.equal(fs.readFileSync(path.join(t.사본, 'tools/a.js'), 'utf8'), '1\n', '작업 파일은 옛 판 그대로다');
    assert.ok(r.남은파일.some((x) => x === '미커밋 tools/a.js'), JSON.stringify(r.남은파일));
    assert.equal(fs.existsSync(t.표시()), false, '표시를 거둔다');
  } finally { t.치우기(); }
});
