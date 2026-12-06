'use strict';
// 대기 패치 자동 검증 · 원클릭 반영(tools/자동화서버/대기패치처리.cjs) — 설계 docs/설계_자동화_3대파이프라인_20261206.md 4절(CA1 · CA6 · CA10).
//   실제 임시 git 저장소(맨 origin + PC 작업본)와 가짜 텔레그램 fetch로 돈다. 운영 액션 state · 실제 봇 · 실제 push 대상은 건드리지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 처리 = require('../tools/자동화서버/대기패치처리.cjs');
const 받기모듈 = require('../tools/자동화서버/받기.cjs');
const 액션 = require('../tools/lib/텔레그램액션.js');
const { OS잠금 } = require('../tools/lib/OS잠금.js');
const { 공용작업본 } = require('../tools/lib/공용작업본.js');

const 나 = 9990001; // 가짜 chat_id
const 토큰 = `123456789:${'A'.repeat(32)}`;
const 운영토큰 = `444444444:${'P'.repeat(32)}`;
const 읽 = (f) => fs.readFileSync(f, 'utf8');
const JSON읽 = (f) => JSON.parse(읽(f));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const tmp = (t, name) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `synk-stage-${name}-`))); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return d; };
// 부모 프로세스의 GIT_* 변수(GIT_DIR · GIT_WORK_TREE · GIT_INDEX_FILE · GIT_CONFIG_PARAMETERS · GIT_CONFIG_COUNT · GIT_CONFIG_KEY_* · GIT_CONFIG_VALUE_* ·
// GIT_CONFIG_GLOBAL …)를 대소문자 없이 모두 지우고, 시스템 · 사용자 전역 설정을 읽지 않게 한다 — 훅 · 다른 git 안에서 시험을 돌리거나 이 PC의
// 전역 설정(훅 경로 · insteadOf · 서명)이 있어도 임시 저장소가 아닌 바깥 저장소 · 설정을 건드리지 않게(auto-3p-t2-patch-v2 GA2 · r2 GA8)
const git환경 = () => {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (/^git_/i.test(k)) delete e[k];
  return { ...e, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-stage-no-global-config'), GIT_TERMINAL_PROMPT: '0' };
};
const 임시뿌리 = fs.realpathSync(os.tmpdir());
const 임시안인가 = (p) => { let q; try { q = fs.realpathSync(p); } catch { q = path.resolve(p); } const r = path.relative(임시뿌리, q); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };
// 쓰기 명령 전 검사(r2 GA8 · t2-r3 GA8) — 부르는 자리 · 작업 트리 · git-dir · common-dir(연결 워크트리면 바깥 .git/worktrees의 주인)의
// 실경로가 모두 OS 임시 폴더 아래일 때만 쓴다. 경로 실수나 바깥 저장소에 매단 임시 연결 워크트리로 바깥 .git에 쓰지 않게
function 쓰기자리검사(dir, 명령) {
  assert.ok(임시안인가(dir), `임시 폴더 밖 저장소에 git ${명령} 금지: ${dir}`);
  const 위 = spawnSync('git', ['-C', dir, 'rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'], { encoding: 'utf8', windowsHide: true, env: git환경() });
  assert.equal(위.status, 0, `git rev-parse(${dir}): ${위.stderr}`);
  const 줄 = 위.stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  assert.equal(줄.length, 3, `git rev-parse(${dir}) 출력: ${위.stdout}`);
  for (const p of 줄.map((x) => path.resolve(dir, x))) assert.ok(임시안인가(p), `임시 폴더 밖 저장소에 git ${명령} 금지: ${p}`);
}
function git(dir, ...args) {
  if (['add', 'commit', 'rm'].includes(args[0])) 쓰기자리검사(dir, args[0]);
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-C', dir, ...args], { encoding: 'utf8', windowsHide: true, env: git환경() });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
// index 줄을 뺀 diff(손으로 만든 diff 흉내) — 바탕 판 대조(t2-r3 GA9) 없이 오프셋 0 방어만 받는다
const index없이 = (buf) => Buffer.from(String(buf).split('\n').filter((l) => !/^index [0-9a-f]/.test(l)).join('\n'));
// 실제 공개 검사에 걸리는 휴대폰 꼴 — 이 시험 파일 자체가 공개 검사에 걸리지 않게 나눠 적는다
const 가짜휴대폰 = ['010', '3847', '2956'].join('-');

/** origin(맨 저장소) · seed · PC 작업본(공용 작업본 흉내) */
function 세상(t) {
  const d = tmp(t, 'world');
  const seed = path.join(d, 'seed'), origin = path.join(d, 'origin.git'), pc = path.join(d, 'pc');
  fs.mkdirSync(seed);
  git(seed, 'init', '-q', '-b', 'master');
  const 기본 = {
    '.gitignore': '.tmp/\n', 'AGENTS.md': '# 안내\n', 'docs/a.md': '# 문서\n줄1\n줄2\n', 'src/a.js': 'const a = 1;\n', 'experiences/path-app/data.json': '{"a":1}\n',
    'tools/lib/x.js': 'module.exports = 1;\n', 'tools/공개검사_허용.json': '{"판":1,"허용":[]}\n',
  };
  for (const [k, v] of Object.entries(기본)) write(path.join(seed, ...k.split('/')), v);
  git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', 'seed');
  git(d, 'clone', '-q', '--bare', seed, origin);
  git(d, 'clone', '-q', origin, pc);
  const 커밋 = (rel, text, msg = 'human') => { git(seed, 'pull', '-q', '--ff-only', origin, 'master'); write(path.join(seed, ...rel.split('/')), text); git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', msg); git(seed, 'push', '-q', origin, 'master'); };
  const 방 = path.join(pc, '.tmp', '자동화서버');
  return { d, seed, origin, pc, 방, 커밋, 대기: path.join(방, '대기패치'), 충돌: path.join(방, '충돌'), 거절: path.join(방, '거절'), 적용: path.join(방, '적용') };
}

const 모드 = (jobId) => (['tip-judge', 'origin-plan', 'origin-chief'].includes(jobId) ? 'auto-doc' : 'staged-review');
let 차례 = 0;
/** origin/master 위에서 바꿈을 패치로 뽑아 PC 대기패치/<id>/에 받기처럼 둔다 → { id, manifest, buf } */
function 패치두기(w, jobId, 바꿈, { commitMessage = `feat: ${jobId} 시험` } = {}) {
  const s = path.join(w.d, `scratch-${++차례}`);
  git(w.d, 'clone', '-q', w.origin, s);
  for (const [rel, text] of Object.entries(바꿈)) write(path.join(s, ...rel.split('/')), text);
  git(s, 'add', '-A');
  const base = git(s, 'rev-parse', 'HEAD');
  const r = spawnSync('git', ['-c', 'core.quotepath=false', '-C', s, 'diff', '--cached', '--binary', '--full-index', '--no-renames', '--no-ext-diff', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', base], { windowsHide: true, env: git환경() });
  assert.equal(r.status, 0);
  const buf = r.stdout;
  fs.rmSync(s, { recursive: true, force: true });
  const patchSha256 = sha(buf);
  const id = `${jobId}-20261206010${String(차례).padStart(3, '0')}-${patchSha256.slice(0, 8)}`;
  const manifest = { schema: 'synk-auto-patch/v1', patchId: id, jobId, targetKey: 'k', mode: 모드(jobId), baseSha: base, patchSha256, patchBytes: buf.length, commitMessage, createdAt: '2026-12-06T01:00:00.000Z', files: Object.keys(바꿈).sort() };
  const dir = path.join(w.대기, id);
  write(path.join(dir, 'patch.diff'), buf);
  write(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  return { id, manifest, buf, dir };
}

/** 시험 텔레그램 판: 별도 액션 state · 시험 봇 설정 · 가짜 fetch */
function 판짜기(t) {
  const 폴더 = tmp(t, 'tg');
  const 로컬 = path.join(폴더, 'local');
  write(path.join(로컬, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=${운영토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 시험설정 = write(path.join(폴더, 'test-telegram.env'), `TELEGRAM_BOT_TOKEN=${토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 상태 = path.join(폴더, 'ta', 'state.json');
  const env = { SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: 시험설정, LOCALAPPDATA: 로컬, SYNK_TELEGRAM_ACTIONS_STATE: 상태 };
  const 호출 = [];
  let 번호 = 50000;
  const fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    const body = init.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '(파일)'])) : JSON.parse(init.body);
    호출.push({ method, body });
    const ok = (result) => ({ ok: true, status: 200, json: async () => ({ ok: true, result }) });
    return method.startsWith('send') ? ok({ message_id: 번호++ }) : ok(true);
  };
  return { env, 상태, 호출, fetchImpl, 보낸글: () => 호출.filter((c) => c.method === 'sendMessage') };
}

function 판(t, 더 = {}) {
  const w = 세상(t);
  const g = 판짜기(t);
  const 알림 = [];
  let 지금 = Date.now();
  const 옵 = (o = {}) => ({
    작업본: w.pc, env: g.env, fetchImpl: g.fetchImpl, 대상: `telegram:${나}`, 지금: () => 지금,
    알림: (글) => { 알림.push(글); return { ok: true }; },
    관련시험: () => { throw new Error('이 시험에서는 관련시험을 부르면 안 된다'); },
    올리기: () => { throw new Error('이 시험에서는 올리기를 부르면 안 된다'); },
    ...더, ...o,
  });
  return { w, g, 알림, 옵, 흐름: (ms) => { 지금 += ms; }, 지금: () => 지금 };
}

const 항목들 = (g) => (fs.existsSync(g.상태) ? Object.values(JSON읽(g.상태).items) : []);
function 상태로(g, id, status) {
  const s = JSON읽(g.상태);
  const it = Object.values(s.items).find((x) => x.refId === id);
  assert.ok(it, `${id} 승인 항목이 없다`);
  it.status = status; it.decidedAt = new Date().toISOString();
  fs.writeFileSync(g.상태, JSON.stringify(s));
  return it;
}
const 남은사본 = (w) => { try { return fs.readdirSync(path.join(w.방, '대기사본')); } catch { return []; } };
const 전용ref = (w) => git(w.pc, 'for-each-ref', 'refs/synk-auto-stage/');
/** 승인 뒤 관련시험 관문 — 끝까지 돌아 통과했다고 답하는 가짜(부른 횟수를 센다) */
const 통과시험 = (기록 = []) => (사본, 파일들) => { 기록.push({ 사본, 파일들 }); return { ok: true, 완주: true, 출력: '통과 — 1/1' }; };
/** 실제로 commit · push하는 가짜 올리기(바로올리기 대신) */
const 진짜올리기 = (기록) => (사본, 파일들, 메시지) => { 기록.push({ 파일들, 메시지 }); git(사본, 'add', '--', ...파일들); git(사본, 'commit', '-q', '-m', 메시지); git(사본, 'push', '-q', 'origin', 'HEAD:master'); return { ok: true }; };

// ── 순수 판정 ────────────────────────────────────────────────────────────────

test('관문자체수정검사: 관문 · 핵심 자동화 경로는 GATE_SELF_MODIFICATION, 일반 앱 코드는 통과', () => {
  for (const f of ['tools/lib/git-publish-core.cjs', 'tools/운영사본.js', 'tools/시안승인.js', 'tools/자동화서버/받기.cjs', 'package.json', 'tools/검수묶음.mjs',
    'package-lock.json', 'tools/바로올리기.js', 'tools/관련시험.js', 'tools/공개검사.js', 'tools/짝검사.js', 'tools/공개.js', 'tools/고르심장부.js', 'tools/deploy-security-check.js',
    'tools/릴스DM승인요청.js', 'tools/릴스DM자동연결.js', 'tools/운영사본/x.js', 'tools/예약큐예약/run-hidden.py', 'tools/영업자동화/a.mjs', 'tools/conditional-qa/cases.json', 'Tools/Lib/x.js']) {
    const r = 처리.관문자체수정검사([f]);
    assert.deepEqual([r.ok, r.code, r.blocked], [false, 'GATE_SELF_MODIFICATION', [f]], f);
  }
  assert.deepEqual(처리.관문자체수정검사(['experiences/idiom-daily/app.js']), { ok: true, code: null, blocked: [] });
  const 섞임 = 처리.관문자체수정검사(['experiences/idiom-daily/app.js', 'tools/lib/a.js', 'docs/a.md']);
  assert.deepEqual([섞임.ok, 섞임.blocked], [false, ['tools/lib/a.js']], '하나라도 걸리면 막는다');
  assert.equal(처리.관문자체수정검사(['tools/library.js']).ok, true, '이름이 비슷할 뿐인 파일은 통과');
  assert.equal(처리.관문자체수정검사([]).ok, false);
});

test('순수데이터패치인가: 문서 · PATH 데이터 화이트리스트만 true, 하나라도 밖이면 false', () => {
  assert.equal(처리.순수데이터패치인가(['docs/a.md']), true);
  assert.equal(처리.순수데이터패치인가(['tools/path자료/원문장부.json']), true);
  assert.equal(처리.순수데이터패치인가(['experiences/path-app/data.json']), true);
  assert.equal(처리.순수데이터패치인가(['experiences/path-travel/a/b.md', 'docs/x/y.md']), true);
  for (const f of ['package.json', 'tools/config.json', 'experiences/a.js', 'experiences/path-app/app.js', 'docs/a.txt', 'docs/_ops/트랙.md', 'docs/AI_운영원칙.md', 'tools/path자료/다른.json']) {
    assert.equal(처리.순수데이터패치인가([f]), false, f);
  }
  assert.equal(처리.순수데이터패치인가(['docs/a.md', 'src/a.js']), false, '하나라도 밖이면 승인 전 시험을 돌리지 않는다');
  assert.equal(처리.순수데이터패치인가([]), false);
});

// ── 사전검증 ─────────────────────────────────────────────────────────────────

test('사전검증: 코드 패치는 실행 0건으로 검사하고 통과하면 요약 카드와 함께 server-patch 승인 버튼을 한 번만 보낸다', async (t) => {
  const p = 판(t);
  const 표 = path.join(p.w.d, '실행됨.txt');
  const { id, manifest } = 패치두기(p.w, 'origin-build', {
    'src/evil.js': `require('fs').writeFileSync(${JSON.stringify(표)}, 'x');\n`,
    'src/a.js': 'const a = 2;\nconst b = 3;\n',
  }, { commitMessage: 'feat: 서버가 만든 기능' });
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.사전검증, [{ id, 할일: '승인 요청' }]);
  assert.ok(!fs.existsSync(표), 'node --check는 패치 코드를 실행하지 않는다');
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.equal(v.ok, true);
  assert.equal(v.pureData, false);
  assert.deepEqual(v.문법.파일.sort(), ['src/a.js', 'src/evil.js']);
  assert.equal(v.공개.ok, true);
  assert.equal(v.공개.켜짐, true, '원본 저장소의 공개검사.js가 실제로 돌았다');
  assert.equal(v.시험.실행, false, '코드 패치는 승인 전 시험을 돌리지 않는다');
  assert.equal(v.originHead, git(p.w.origin, 'rev-parse', 'master'));
  const 글 = p.g.보낸글();
  assert.equal(글.length, 1);
  const 몸 = 글[0].body;
  assert.match(몸.text, /origin-build/);
  assert.match(몸.text, new RegExp(id));
  assert.match(몸.text, /feat: 서버가 만든 기능/);
  assert.match(몸.text, /\+3 \/ 뺀 줄 -1/);
  assert.match(몸.text, /코드가 들어 있어요/);
  assert.match(몸.text, /src\/evil\.js/);
  const 버튼 = JSON.parse(typeof 몸.reply_markup === 'string' ? 몸.reply_markup : JSON.stringify(몸.reply_markup)).inline_keyboard[0];
  assert.deepEqual(버튼.map((b) => b.text), ['✅ 시험·반영 승인', '🗑️ 버리기']);
  assert.match(버튼[0].callback_data, /^act:[0-9a-f]{10}:ok$/);
  const 항목 = 항목들(p.g);
  assert.equal(항목.length, 1);
  assert.deepEqual([항목[0].kind, 항목[0].refId, 항목[0].fingerprint, 항목[0].status], ['server-patch', id, manifest.patchSha256, 'pending']);
  assert.deepEqual(항목[0].meta, { patchId: id, jobId: 'origin-build', files: ['src/a.js', 'src/evil.js'], commitMessage: 'feat: 서버가 만든 기능', pureData: false, repoRoot: 처리.실경로(p.w.pc) }, '보낸 작업본 실경로(GB2)');
  assert.deepEqual(남은사본(p.w), [], '임시 워크트리를 치운다');
  assert.equal(전용ref(p.w), '', '전용 ref를 치운다');
  assert.equal(git(p.w.pc, 'worktree', 'list').split('\n').length, 1);
  assert.equal(git(p.w.pc, 'status', '--porcelain'), '', '작업본은 그대로');
  // 다시 돌아도 같은 (kind, patchId, patchSha256)이면 다시 검사하거나 보내지 않는다
  const 둘 = await 처리.사전검증(p.옵());
  assert.deepEqual(둘.사전검증, [{ id, 할일: '승인 요청 있음(pending)' }]);
  assert.equal(p.g.보낸글().length, 1);
  assert.equal(p.알림.length, 0);
});

test('사전검증: 순수 데이터 패치만 승인 전에 관련시험을 돌리고, PATH 변경은 공개 안내를 붙인다', async (t) => {
  const 부름 = [];
  const p = 판(t, { 관련시험: (사본, 파일들) => { 부름.push({ 사본, 파일들, 있나: fs.existsSync(path.join(사본, 'experiences', 'path-app', 'data.json')) && 읽(path.join(사본, 'experiences', 'path-app', 'data.json')) }); return { ok: true, 출력: '통과 — 1/1' }; } });
  const { id } = 패치두기(p.w, 'path-refresh', { 'experiences/path-app/data.json': '{"a":2}\n' });
  const r = await 처리.사전검증(p.옵());
  assert.deepEqual(r.사전검증, [{ id, 할일: '승인 요청' }]);
  assert.equal(부름.length, 1);
  assert.deepEqual(부름[0].파일들, ['experiences/path-app/data.json']);
  assert.equal(부름[0].있나, '{"a":2}\n', '격리 워크트리(origin/master + 패치)를 대상으로 돈다');
  assert.ok(부름[0].사본.startsWith(path.join(p.w.방, '대기사본')));
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.deepEqual([v.ok, v.pureData, v.시험.실행, v.시험.ok], [true, true, true, true]);
  const 글 = p.g.보낸글()[0].body.text;
  assert.match(글, /문서와 데이터만/);
  assert.match(글, /관련 시험 통과/);
  assert.match(글, /공개\(tools\/공개\.js\)/);
  assert.equal(항목들(p.g)[0].meta.pureData, true);
});

test('사전검증: node --check 문법 오류면 버튼 없이 무음 경보를 한 번만 보낸다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'origin-build', { 'src/bad.js': 'const = ;\n' });
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증[0].할일, '검증 실패');
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.equal(v.ok, false);
  assert.deepEqual(v.문법.오류.map((x) => x.파일), ['src/bad.js']);
  assert.equal(p.g.호출.length, 0, '승인 버튼을 보내지 않는다');
  assert.equal(p.알림.length, 1);
  assert.match(p.알림[0], /문법 검사를 통과하지 못했어요: src\/bad\.js:1 \(SyntaxError\)/);
  assert.match(p.알림[0], new RegExp(`--거절 ${id}`));
  assert.ok(fs.existsSync(path.join(p.w.대기, id, '알림.json')));
  await 처리.사전검증(p.옵());
  assert.equal(p.알림.length, 1, '알림.json으로 한 번만 알린다');
  assert.equal(항목들(p.g).length, 0);
  assert.deepEqual(남은사본(p.w), []);
});

test('사전검증: 원본 저장소의 공개검사.js에 걸리면(개인정보) 승인 버튼 없이 경보, 시험도 돌리지 않는다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'rsi-health', { 'docs/연락.md': `# 연락\n담당 ${가짜휴대폰}\n` });
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증[0].할일, '검증 실패');
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.deepEqual([v.ok, v.pureData, v.공개.ok, v.시험.실행], [false, true, false, false]);
  assert.match(v.실패.join(' '), /공개 검사/);
  assert.equal(p.g.호출.length, 0);
  assert.equal(p.알림.length, 1);
  // 주입한 공개검사도 같은 길로 막는다
  const q = 판(t, { 공개검사: () => ({ ok: false, 오류: '비공개표시' }) });
  const b = 패치두기(q.w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  await 처리.사전검증(q.옵());
  assert.equal(JSON읽(path.join(q.w.대기, b.id, '검증결과.json')).ok, false);
  assert.equal(q.g.호출.length, 0);
});

test('사전검증: origin/master에 이미 들어간 패치(-R 통과)는 적용/에 이미로 기록하고 대기를 정리한다(알림 0건)', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'rsi-health', { 'docs/a.md': '# 문서\n줄1 고침\n줄2\n' });
  p.w.커밋('docs/a.md', '# 문서\n줄1 고침\n줄2\n', '사람이 먼저 같은 변경');
  const r = await 처리.사전검증(p.옵());
  assert.deepEqual(r.사전검증, [{ id, 할일: '이미 반영됨' }]);
  const 기록 = JSON읽(path.join(p.w.적용, `${id}.json`));
  assert.equal(기록.결과, '이미');
  assert.ok(!fs.existsSync(path.join(p.w.대기, id)));
  assert.deepEqual([p.알림.length, p.g.호출.length], [0, 0]);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
});

test('사전검증: 진짜 충돌은 충돌/로 옮기고 까닭(APPLY_CONFLICT)과 버튼 없는 무음 안내를 남긴다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'rsi-health', { 'docs/a.md': '# 문서\n줄1 서버\n줄2\n' });
  p.w.커밋('docs/a.md', '# 문서\n줄1 사람\n줄2\n');
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증[0].할일, '격리(APPLY_CONFLICT)');
  assert.ok(!fs.existsSync(path.join(p.w.대기, id)));
  assert.ok(fs.existsSync(path.join(p.w.충돌, id, 'manifest.json')) && fs.existsSync(path.join(p.w.충돌, id, 'patch.diff')));
  assert.equal(JSON읽(path.join(p.w.충돌, id, '까닭.json')).code, 'APPLY_CONFLICT');
  assert.ok(fs.existsSync(path.join(p.w.충돌, id, '알림.json')), '받기의 막힘알리기가 다시 알리지 않게');
  assert.equal(p.알림.length, 1);
  assert.match(p.알림[0], /부딪쳐/);
  assert.equal(p.g.호출.length, 0, '승인 버튼 없음');
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
  // 받기는 충돌/에 있는 패치를 다시 받지 않는다
  const c = 받기모듈.설정({ 작업본: p.w.pc, 집: p.w.d, 로컬: p.w.d });
  assert.equal(받기모듈.받을목록([{ rel: `patches/${id}/manifest.json`, size: 1 }, { rel: `patches/${id}/patch.diff`, size: 1 }], c).이미, 2);
});

test('사전검증: 관문 자체 수정 패치와 검사에 걸리는 패치는 워크트리를 만들지 않고 충돌/로 격리한다', async (t) => {
  const p = 판(t, { 문법검사: () => { throw new Error('관문 패치는 문법 검사까지 가지 않는다'); } });
  const 관문 = 패치두기(p.w, 'origin-build', { 'tools/lib/x.js': 'module.exports = 2;\n', 'src/a.js': 'const a = 5;\n' });
  const 변조 = 패치두기(p.w, 'origin-build', { 'src/z.js': 'const z = 1;\n' });
  const m = JSON읽(path.join(변조.dir, 'manifest.json'));
  m.patchSha256 = 'f'.repeat(64);
  fs.writeFileSync(path.join(변조.dir, 'manifest.json'), JSON.stringify(m));
  const r = await 처리.사전검증(p.옵());
  const 할일 = Object.fromEntries(r.사전검증.map((x) => [x.id, x.할일]));
  assert.equal(할일[관문.id], '격리(GATE_SELF_MODIFICATION)');
  assert.equal(할일[변조.id], '격리(SHA_MISMATCH)');
  const 까닭 = JSON읽(path.join(p.w.충돌, 관문.id, '까닭.json'));
  assert.deepEqual([까닭.code, 까닭.blocked], ['GATE_SELF_MODIFICATION', ['tools/lib/x.js']]);
  assert.equal(JSON읽(path.join(p.w.충돌, 변조.id, '까닭.json')).code, 'SHA_MISMATCH');
  assert.equal(p.g.호출.length, 0);
  assert.equal(p.알림.length, 2);
  assert.match(p.알림.find((x) => x.includes(관문.id)), /관문이나 핵심 자동화/);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(fs.readdirSync(p.w.대기).length, 0);
});

test('사전검증: 미리보기는 옮기거나 보내지 않고, 잠금이 잡혀 있으면 기다리지 않고 물러난다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  const 미 = await 처리.사전검증(p.옵({ 미리보기: true }));
  assert.deepEqual(미.사전검증, [{ id, 할일: '검증' }]);
  assert.equal(p.g.호출.length, 0);
  assert.ok(!fs.existsSync(path.join(p.w.대기, id, '검증결과.json')));
  const 잠금 = OS잠금(path.join(p.w.방, '대기패치.lock.sqlite'));
  try {
    const r = await 처리.실행(p.옵());
    assert.deepEqual([r.ok, r.busy], [false, true]);
  } finally { 잠금.풀기(); }
  const 꺼짐 = await 처리.실행(p.옵({ env: { ...p.g.env, SYNK_AUTO_STAGE_ENABLED: 'off' } }));
  assert.deepEqual([꺼짐.ok, 꺼짐.skipped], [true, true]);
  assert.equal(p.g.호출.length, 0);
});

// ── 승인처리 ─────────────────────────────────────────────────────────────────

async function 승인받음(p, 바꿈 = { 'src/b.js': 'const b = 1;\n' }, 상태 = 'approved', jobId = 'origin-build') {
  const x = 패치두기(p.w, jobId, 바꿈, { commitMessage: 'feat: 서버 반영 시험' });
  const r = await 처리.사전검증(p.옵());
  assert.deepEqual(r.사전검증, [{ id: x.id, 할일: '승인 요청' }], JSON.stringify(r));
  const it = 상태로(p.g, x.id, 상태);
  return { ...x, token: it.token };
}
const 내항목 = (p, token) => JSON읽(p.g.상태).items[token];
const 답장들 = (p) => p.g.보낸글().filter((c) => c.body.reply_to_message_id || c.body.reply_parameters);

test('승인처리: 승인하면 최신 origin/master 격리 워크트리에 걸어 바로올리기로 올리고, 적용/ 기록 · 대기 삭제 · 완료 답장', async (t) => {
  const 올림 = [];
  const p = 판(t, { 올리기: 진짜올리기(올림) });
  const x = await 승인받음(p);
  p.w.커밋('docs/a.md', '# 문서\n줄1\n줄2\n줄3\n', '그사이 다른 커밋');
  const 시험 = [];
  p.옵 = ((앞) => (o = {}) => 앞({ 관련시험: 통과시험(시험), ...o }))(p.옵);
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '반영', 완료: true }], JSON.stringify(r));
  assert.equal(올림.length, 1);
  assert.deepEqual(올림[0].파일들, ['src/b.js']);
  const 실행 = 내항목(p, x.token);
  assert.match(올림[0].메시지, new RegExp(`^feat: 서버 반영 시험\n\nSynk-Auto-Patch: ${x.id} [0-9a-f-]{36}\n$`), '본문에 단일 트레일러(t2-r3 기둥 B-1)');
  assert.match(spawnSync('git', ['-C', p.w.origin, 'log', '-1', '--format=%B', 'master'], { encoding: 'utf8', env: git환경() }).stdout, new RegExp(`^Synk-Auto-Patch: ${x.id} `, 'm'));
  assert.equal(실행.status, 'done');
  assert.equal(시험.length, 1, '승인 뒤 바로올리기 전에 관련시험을 완주 확인한다(GA3)');
  assert.ok(시험[0].사본.endsWith(`${x.id}.시험`), '시험 전용 사본에서 돈다');
  assert.deepEqual(시험[0].파일들, ['src/b.js']);
  assert.equal(spawnSync('git', ['-C', p.w.origin, 'show', 'master:src/b.js'], { encoding: 'utf8', env: git환경() }).stdout, 'const b = 1;\n');
  assert.equal(spawnSync('git', ['-C', p.w.origin, 'show', 'master:docs/a.md'], { encoding: 'utf8', env: git환경() }).stdout, '# 문서\n줄1\n줄2\n줄3\n', '최신 master 위에 올렸다');
  assert.equal(JSON읽(path.join(p.w.적용, `${x.id}.json`)).결과, '올림');
  assert.ok(!fs.existsSync(x.dir));
  assert.equal(내항목(p, x.token).status, 'done');
  assert.match(답장들(p).at(-1).body.text, /반영했어요/);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
  // 다시 돌아도 할 일이 없다
  assert.deepEqual((await 처리.실행(p.옵())).승인처리, []);
  assert.equal(올림.length, 1);
});

test('승인처리: 승인 뒤 패치가 바뀌었으면(patchSha256 불일치) 올리지 않고 failed로 마감한다', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p);
  fs.appendFileSync(path.join(x.dir, 'patch.diff'), 'diff --git a/src/evil.js b/src/evil.js\n');
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '실패(FINGERPRINT_MISMATCH)' }]);
  const it = 내항목(p, x.token);
  assert.equal(it.status, 'failed');
  assert.match(it.result.error, /FINGERPRINT_MISMATCH/);
  assert.match(답장들(p).at(-1).body.text, /지문 불일치/);
  assert.deepEqual(남은사본(p.w), [], '워크트리를 만들지 않았다');
});

test('승인처리: 승인 뒤 지문은 그대로 두고 manifest 파일 목록만 관문 파일로 바꾸면 패치검사 재검사로 막고 충돌/로 둔다', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p);
  const m = JSON읽(path.join(x.dir, 'manifest.json'));
  m.files = ['tools/lib/x.js'];
  fs.writeFileSync(path.join(x.dir, 'manifest.json'), JSON.stringify(m));
  const r = await 처리.승인처리(p.옵());
  assert.equal(r.승인처리[0].할일, '실패(FILES_MISMATCH)');
  assert.equal(내항목(p, x.token).status, 'failed');
  assert.ok(fs.existsSync(path.join(p.w.충돌, x.id, 'manifest.json')));
});

test('승인처리: 바로올리기를 부르기 전 일시 실패(초기 fetch)만 실행재시도로 세 번까지 다시 하고, 한도에서 failed + 충돌/ 이동 + 원인 답장(GA10)', async (t) => {
  let n = 0;
  const p = 판(t, { 관련시험: 통과시험(), 올리기: () => { n += 1; return { ok: false, error: '부르면 안 된다' }; } });
  const x = await 승인받음(p);
  // origin에 닿지 못하게 해 워크트리열기의 첫 fetch가 실패하게 한다 — 바로올리기는 한 번도 부르지 않는다
  git(p.w.pc, 'remote', 'set-url', 'origin', path.join(p.w.d, '없는곳.git'));
  const 첫 = await 처리.승인처리(p.옵());
  assert.deepEqual(첫.승인처리, [{ id: x.id, 할일: '미룸(1/3)' }]);
  let it = 내항목(p, x.token);
  assert.deepEqual([it.status, it.retryCount], ['approved', 1]);
  assert.ok(it.nextRetryAt);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [], 'nextRetryAt 전에는 다시 하지 않는다');
  p.흐름(2 * 60e3);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '미룸(2/3)' }]);
  assert.ok(fs.existsSync(path.join(x.dir, 'manifest.json')), '한도 전에는 대기에 남는다');
  p.흐름(2 * 60e3);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '실패(재시도 한도)' }]);
  it = 내항목(p, x.token);
  assert.deepEqual([it.status, it.retryCount, n], ['failed', 3, 0], '바로올리기 호출 0번');
  assert.ok(!fs.existsSync(x.dir));
  const 까닭 = JSON읽(path.join(p.w.충돌, x.id, '까닭.json'));
  assert.deepEqual([까닭.code, 까닭.까닭], ['PUSH_FAILED', 'PUSH_FAILED']);
  assert.match(까닭.상세, /FETCH_FAILED/);
  assert.match(답장들(p).at(-1).body.text, /3번 이어져/);
  assert.match(답장들(p).at(-1).body.text, /까닭: FETCH_FAILED/);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
});

test('승인처리: 영구 실패(시험 깨짐)는 다시 하지 않고 곧바로 충돌/ 이동 + failed + 원인 답장', async (t) => {
  let n = 0;
  const p = 판(t, { 관련시험: 통과시험(), 올리기: () => { n += 1; return { ok: false, error: '관련 시험 실패 ✗ tests/a.test.js' }; } });
  const x = await 승인받음(p);
  const r = await 처리.승인처리(p.옵());
  assert.match(r.승인처리[0].할일, /^실패\(PUSH_FAILED/);
  assert.equal(n, 1);
  assert.equal(내항목(p, x.token).status, 'failed');
  assert.ok(fs.existsSync(path.join(p.w.충돌, x.id, 'manifest.json')));
  assert.equal(JSON읽(path.join(p.w.충돌, x.id, '까닭.json')).까닭, 'PUSH_FAILED', '까닭은 정형 코드만');
  assert.match(JSON읽(path.join(p.w.충돌, x.id, '까닭.json')).상세, /시험 실패/, '원문은 이 PC의 상세에만');
  assert.match(답장들(p).at(-1).body.text, /반영하지 못했어요/);
  p.흐름(10 * 60e3);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, []);
  assert.equal(n, 1);
});

test('승인처리: 승인했는데 그사이 같은 변경이 master에 들어갔으면 이미로 정리하고 done', async (t) => {
  const p = 판(t, { 관련시험: () => ({ ok: true }) });
  const x = await 승인받음(p, { 'docs/a.md': '# 문서\n줄1 새\n줄2\n' }, 'approved', 'rsi-health');
  p.w.커밋('docs/a.md', '# 문서\n줄1 새\n줄2\n');
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '이미 반영됨', 완료: true }]);
  assert.equal(JSON읽(path.join(p.w.적용, `${x.id}.json`)).결과, '이미');
  assert.equal(내항목(p, x.token).status, 'done');
});

test('승인처리: 거절하면 지우지 않고 거절/로 보존 이동 + 거절.json + done_rejected, 받기는 다시 받지 않는다', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p, undefined, 'rejected');
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '거절 보관', 완료: true }]);
  assert.ok(!fs.existsSync(x.dir));
  assert.deepEqual(fs.readdirSync(path.join(p.w.거절, x.id)).sort(), ['manifest.json', 'patch.diff', '거절.json', '검증결과.json']);
  assert.equal(JSON읽(path.join(p.w.거절, x.id, '거절.json')).token, x.token);
  assert.equal(내항목(p, x.token).status, 'done_rejected');
  assert.match(답장들(p).at(-1).body.text, /거절 폴더에 보관/);
  const c = 받기모듈.설정({ 작업본: p.w.pc, 집: p.w.d, 로컬: p.w.d });
  assert.equal(받기모듈.받을목록([{ rel: `patches/${x.id}/manifest.json`, size: 1 }, { rel: `patches/${x.id}/patch.diff`, size: 1 }], c).이미, 2, '거절한 패치를 다시 대기에 두지 않는다');
  // 거절 뒤 같은 패치가 다시 대기에 놓여도 다시 묻지 않는다
  fs.cpSync(path.join(p.w.거절, x.id), x.dir, { recursive: true });
  const 다시 = await 처리.사전검증(p.옵());
  assert.deepEqual(다시.사전검증, [{ id: x.id, 할일: '이미 거절함' }]);
  assert.ok(fs.existsSync(path.join(p.w.거절, x.id, 'manifest.json')), '보존본은 남는다');
});

test('수동거절(--거절): 대기 패치를 거절/로 옮기고 걸린 pending 버튼을 닫는다', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p, undefined, 'pending');
  const r = await 처리.수동거절(x.id, p.옵());
  assert.equal(r.ok, true);
  assert.equal(r.할일, '거절 보관');
  assert.deepEqual(r.닫은버튼, [x.token]);
  assert.ok(fs.existsSync(path.join(p.w.거절, x.id, '거절.json')));
  assert.ok(!fs.existsSync(x.dir));
  assert.equal(내항목(p, x.token).status, 'superseded');
  assert.ok(p.g.호출.some((c) => c.method === 'editMessageReplyMarkup'), '버튼을 지운다');
  assert.deepEqual((await 처리.수동거절('../x', p.옵())), { ok: false, 까닭: 'PATCH_ID' });
});

// ── 받기.cjs 통합 ────────────────────────────────────────────────────────────

function 받기옵션(w, 더 = {}) {
  return {
    작업본: w.pc, 집: path.join(w.d, 'home'), 로컬: path.join(w.d, 'local'), 읽기: () => ({ present: false }),
    알림: () => { throw new Error('실제 알림 금지'); }, 올리기: () => { throw new Error('실제 올리기 금지'); }, ...더,
  };
}

test('받기 통합: 시험 자리에서는 대기 패치 처리를 기본으로 건너뛴다(기존 시험 호환)', async (t) => {
  const w = 세상(t);
  패치두기(w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  const r = await 받기모듈.받기(받기옵션(w));
  assert.equal(r.코드, 0);
  assert.equal(r.요약.대기패치, undefined);
  assert.ok(!fs.existsSync(path.join(w.방, '대기패치.lock.sqlite')), '처리기를 부르지 않았다');
  assert.equal(받기모듈.대기패치후크켜짐(받기모듈.설정({ 작업본: w.pc }), {}), false);
  assert.equal(받기모듈.대기패치후크켜짐(받기모듈.설정({ 작업본: w.pc }), { 대기패치실행: true }), true);
  assert.equal(받기모듈.대기패치후크켜짐(받기모듈.설정({ 작업본: w.pc, 미리보기: true }), { 대기패치실행: true }), false);
  assert.equal(받기모듈.대기패치후크켜짐(받기모듈.설정({ 작업본: w.pc }), { 대기패치실행: true, 대기패치안함: true }), false);
  let 부름 = 0;
  await 받기모듈.받기(받기옵션(w, { 대기패치안함: true, 대기패치처리: () => { 부름 += 1; } }));
  await 받기모듈.받기(받기옵션(w, { 미리보기: true, 대기패치처리: () => { 부름 += 1; } }));
  assert.equal(부름, 0);
});

test('받기 통합: 명시하면 잠금을 푼 뒤 처리기를 부르고, 처리기 예외는 받기 결과를 깨지 않는다', async (t) => {
  const w = 세상(t);
  const 깨짐 = await 받기모듈.받기(받기옵션(w, { 대기패치처리: async () => { throw new Error('처리기 고장'); } }));
  assert.equal(깨짐.코드, 0);
  assert.deepEqual(깨짐.요약.대기패치, { ok: false, error: '처리기 고장' });
  let 잠금풀림 = null; let 받은작업본 = null;
  // 처리기 안의 단언은 받기가 삼키므로 값만 모으고 단언은 바깥에서 한다(GA3)
  const 후크 = await 받기모듈.받기(받기옵션(w, { 대기패치처리: async (o) => { 잠금풀림 = !fs.existsSync(path.join(w.방, '받기.lock')); 받은작업본 = o.작업본; return { ok: true }; } }));
  assert.deepEqual(후크.요약.대기패치, { ok: true }, '후크 반환값을 요약에 그대로 싣는다');
  assert.equal(잠금풀림, true, '받기 잠금을 푼 뒤 부른다');
  assert.equal(받은작업본, w.pc);
  // 실제 처리기를 끝까지 — 시험 텔레그램 판으로
  const g = 판짜기(t);
  const { id } = 패치두기(w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  const r = await 받기모듈.받기(받기옵션(w, { 대기패치실행: true, 대기패치동기: true, 대기패치옵션: { env: g.env, fetchImpl: g.fetchImpl, 대상: `telegram:${나}`, 알림: () => ({ ok: true }) } }));
  assert.equal(r.코드, 0);
  assert.equal(r.요약.대기패치.ok, true, JSON.stringify(r.요약.대기패치));
  assert.deepEqual(r.요약.대기패치.사전검증, [{ id, 할일: '승인 요청' }]);
  assert.deepEqual(r.요약.대기패치.승인처리, []);
  assert.equal(g.보낸글().length, 1);
});

// ── 전환점검 ─────────────────────────────────────────────────────────────────

test('전환점검: 적용 · 대기 · 충돌 · 거절 이력으로 앱 예약 4종의 24시간 · 7일 처리 건수와 끄기 준비를 보인다', (t) => {
  const w = 세상(t);
  // CLI(--저장소)가 실제 시계로 같은 이력을 읽어 같은 값을 내도록 지금 기준으로 기록한다(GA12)
  const 지금 = Date.now();
  const 시각 = (h) => new Date(지금 - h * 3600e3).toISOString();
  const id = (job, n) => `${job}-2026120601000${n}-0000000${n}`;
  write(path.join(w.적용, `${id('origin-plan', 1)}.json`), JSON.stringify({ id: id('origin-plan', 1), 결과: '올림', at: 시각(2) }));
  write(path.join(w.적용, `${id('origin-plan', 2)}.json`), JSON.stringify({ id: id('origin-plan', 2), 결과: '올림', at: 시각(50) }));
  write(path.join(w.적용, `${id('origin-chief', 1)}.json`), JSON.stringify({ id: id('origin-chief', 1), 결과: '이미', at: 시각(30) }));
  write(path.join(w.적용, `${id('origin-build', 1)}.json`), JSON.stringify({ id: id('origin-build', 1), 결과: '올림', at: 시각(5) }));
  write(path.join(w.충돌, id('origin-build', 2), 'manifest.json'), JSON.stringify({ jobId: 'origin-build' }));
  write(path.join(w.충돌, id('origin-build', 2), '까닭.json'), JSON.stringify({ 까닭: 'APPLY_CONFLICT x', at: 시각(3) }));
  write(path.join(w.거절, id('origin-chief', 3), 'manifest.json'), JSON.stringify({ jobId: 'origin-chief' }));
  write(path.join(w.거절, id('origin-chief', 3), '거절.json'), JSON.stringify({ at: 시각(1) }));
  write(path.join(w.대기, id('path-refresh', 4), 'manifest.json'), JSON.stringify({ jobId: 'path-refresh', createdAt: 시각(24 * 9) }));
  const r = 처리.전환점검({ 작업본: w.pc, 지금 });
  assert.deepEqual(r.표.map((x) => x.작업), ['origin-plan', 'origin-chief', 'origin-build', 'path-refresh']);
  const 줄 = Object.fromEntries(r.표.map((x) => [x.작업, x]));
  assert.deepEqual([줄['origin-plan'].적용24시간, 줄['origin-plan'].적용7일, 줄['origin-plan'].끄기준비], [1, 2, true]);
  // 사람이 먼저 반영한 「이미」는 서버 반영으로 세지 않는다(GA11)
  assert.deepEqual([줄['origin-chief'].적용24시간, 줄['origin-chief'].적용7일, 줄['origin-chief'].이미7일, 줄['origin-chief'].이미건수, 줄['origin-chief'].거절7일, 줄['origin-chief'].끄기준비], [0, 0, 1, 1, 1, false]);
  assert.match(줄['origin-chief'].판단, /서버 반영 0건\(사람이 먼저 반영한 것 1건은 세지 않음\)/);
  assert.deepEqual([줄['origin-build'].충돌24시간, 줄['origin-build'].충돌없음, 줄['origin-build'].끄기준비], [1, false, false]);
  assert.match(줄['origin-build'].판단, /충돌 1건/);
  assert.deepEqual([줄['path-refresh'].대기, 줄['path-refresh'].묵은대기, 줄['path-refresh'].끄기준비], [1, 1, false]);
  assert.equal(r.모두준비, false);
  assert.deepEqual(r.전체, { 대기: 1, 충돌: 1, 거절: 1, 적용: 3, 이미: 1 });
  assert.match(r.글, /\| 작업 \| 반영 24시간 \| 반영 7일 \| 이미 7일 \| 충돌 7일 \| 거절 7일 \| 대기 \| 판단 \|/);
  assert.match(r.글, /\| origin-plan \| 1 \| 2 \| 0 \| 0 \| 0 \| 0 \| 앱 예약을 꺼도 돼요 \|/);
  assert.match(r.글, /꺼도 되는 예약: origin-plan$/m);
  // CLI --전환점검 --저장소 <임시 작업본> --json이 같은 임시 이력을 읽어 같은 집계를 낸다(GA12)
  const cli = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '자동화서버', '대기패치처리.cjs'), '--전환점검', '--저장소', w.pc, '--json'], { encoding: 'utf8', cwd: os.tmpdir() });
  assert.equal(cli.status, 0, cli.stderr);
  const j = JSON.parse(cli.stdout);
  assert.equal(j.작업본, w.pc);
  assert.deepEqual(j.전체, { 대기: 1, 충돌: 1, 거절: 1, 적용: 3, 이미: 1 });
  const 씨 = Object.fromEntries(j.표.map((x) => [x.작업, x]));
  assert.deepEqual(j.표.map((x) => x.작업), ['origin-plan', 'origin-chief', 'origin-build', 'path-refresh']);
  assert.deepEqual([씨['origin-plan'].적용24시간, 씨['origin-plan'].적용7일, 씨['origin-plan'].끄기준비], [1, 2, true]);
  assert.deepEqual([씨['origin-chief'].적용7일, 씨['origin-chief'].이미7일, 씨['origin-chief'].끄기준비], [0, 1, false]);
  assert.deepEqual([씨['origin-build'].충돌7일, 씨['path-refresh'].묵은대기], [1, 1]);
  const 빈값 = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '자동화서버', '대기패치처리.cjs'), '--전환점검', '--저장소'], { encoding: 'utf8' });
  assert.equal(빈값.status, 1);
});

test('CLI: 모르는 인자는 쓰임을 보이고 1로 끝난다', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '자동화서버', '대기패치처리.cjs'), '--모름'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /쓰임/);
  const b = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '자동화서버', '받기.cjs'), '--대기패치안함', '--모름'], { encoding: 'utf8' });
  assert.equal(b.status, 1);
  assert.match(b.stderr, /--대기패치안함/);
});

// ── 교차 검수 지적 회귀(t2-patch GA1~GA12 · CA1~CA6) ───────────────────────────

const 대기패치CLI = path.join(__dirname, '..', 'tools', '자동화서버', '대기패치처리.cjs');
const 충돌까닭 = (p, id) => JSON읽(path.join(p.w.충돌, id, '까닭.json'));

test('GA1 · CA5: 개인정보 허용 목록(tools/공개검사_허용.json)을 고치는 패치는 관문 자체 수정으로 막는다', async (t) => {
  for (const f of ['tools/공개검사_허용.json', 'Tools/공개검사_허용.JSON', './tools/공개검사_허용.json']) {
    assert.equal(처리.관문자체수정검사([f]).code, 'GATE_SELF_MODIFICATION', f);
  }
  const p = 판(t);
  const x = 패치두기(p.w, 'origin-build', { 'tools/공개검사_허용.json': '{"판":1,"허용":["010"]}\n' });
  const r = await 처리.사전검증(p.옵());
  assert.deepEqual(r.사전검증, [{ id: x.id, 할일: '격리(GATE_SELF_MODIFICATION)', 알림: true }]);
  assert.deepEqual(충돌까닭(p, x.id).blocked, ['tools/공개검사_허용.json']);
  assert.equal(p.g.호출.length, 0);
});

test('GA2: 바로올리기가 「올릴 것 없음」이거나 origin/master가 나아가지 않았으면 올림 · done이 아니라 NO_EFFECTIVE_CHANGE로 격리 + failed', async (t) => {
  for (const 올리기 of [() => ({ ok: true, 출력: '[올릴 것 없음] 줄끝만 바탕과 다르다' }), () => ({ ok: true, 출력: '[올림] 거짓 성공' })]) {
    const p = 판(t, { 관련시험: 통과시험(), 올리기 });
    const x = await 승인받음(p);
    const r = await 처리.승인처리(p.옵());
    assert.match(r.승인처리[0].할일, /^실패\(NO_EFFECTIVE_CHANGE/);
    assert.equal(내항목(p, x.token).status, 'failed');
    assert.equal(충돌까닭(p, x.id).code, 'NO_EFFECTIVE_CHANGE');
    assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.json`)), '적용/에 올림으로 적지 않는다');
    assert.match(답장들(p).at(-1).body.text, /커밋이 생기지 않았어요/);
    assert.doesNotMatch(답장들(p).at(-1).body.text, /반영했어요/);
  }
});

test('GA3: 승인 뒤 관련시험이 깨지거나 끝까지 못 돌면(시간 넘김) 바로올리기를 부르지 않고 TEST_FAILED로 막는다', async (t) => {
  for (const 결과 of [{ ok: false, 완주: false, 오류: '관련 시험을 끝까지 돌지 못했다(시간 넘김)' }, { ok: true, 완주: false }, { ok: false, 완주: true, 오류: '깨짐 — 3/4' }]) {
    const p = 판(t, { 관련시험: () => 결과 });
    const x = await 승인받음(p);
    const r = await 처리.승인처리(p.옵());
    assert.match(r.승인처리[0].할일, /^실패\(TEST_FAILED/, JSON.stringify(결과));
    assert.equal(내항목(p, x.token).status, 'failed');
    assert.equal(충돌까닭(p, x.id).code, 'TEST_FAILED');
    assert.match(답장들(p).at(-1).body.text, /관련 시험을 끝까지 통과하지 못해/);
  }
  // 관련시험.js 결과 판정: 종료 0 + 시간 넘김 문구 없음만 완주 · 통과
  assert.deepEqual([처리.시험판정({ status: 0, stdout: '통과 — 3/3 · 4초' }).ok, 처리.시험판정({ status: 0, stdout: '통과 — 3/3' }).완주], [true, true]);
  const 넘김 = 처리.시험판정({ status: 1, stdout: '시간 넘김 — 끝까지 못 봄 · 900초' });
  assert.deepEqual([넘김.ok, 넘김.완주], [false, false]);
  const 끊김 = 처리.시험판정({ status: null, signal: 'SIGTERM', error: { code: 'ETIMEDOUT' }, stdout: '' });
  assert.deepEqual([끊김.ok, 끊김.완주, 끊김.일시], [false, false, true]);
  assert.deepEqual([처리.시험판정({ status: 1, stdout: '깨짐 — 2/3' }).ok, 처리.시험판정({ status: 1, stdout: '깨짐 — 2/3' }).완주], [false, true]);
});

test('GA4: push 여부를 모르는 시간 초과는 origin을 읽어 들어갔으면 done, 아니면 재시도 없이 needs_reconciliation', async (t) => {
  // ① 실제로 push한 뒤 시간 초과로 끝남 → origin에 들어갔으니 올림
  const 올림 = [];
  const 먼저 = 진짜올리기(올림);
  const p = 판(t, { 관련시험: 통과시험(), 올리기: (...a) => { 먼저(...a); return { ok: false, 불확실: true, error: 'ETIMEDOUT SIGTERM' }; } });
  const x = await 승인받음(p);
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  assert.equal(내항목(p, x.token).status, 'done');
  // ② push 없이 시간 초과 → 다시 올리지 않고 사람에게
  for (const u of [{ ok: false, 불확실: true, error: 'ETIMEDOUT' }, { ok: false, error: 'remote: timed out after push' }]) {
    let n = 0;
    const q = 판(t, { 관련시험: 통과시험(), 올리기: () => { n += 1; return u; } });
    const y = await 승인받음(q);
    const s = await 처리.승인처리(q.옵());
    assert.deepEqual(s.승인처리, [{ id: y.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }], JSON.stringify(u));
    const it = 내항목(q, y.token);
    assert.equal(it.status, 'needs_reconciliation');
    assert.equal(it.retryCount, undefined, '실행재시도로 돌리지 않는다');
    assert.equal(충돌까닭(q, y.id).code, 'NEEDS_RECONCILIATION');
    assert.match(답장들(q).at(-1).body.text, /사람이 확인해 주세요/);
    q.흐름(10 * 60e3);
    assert.deepEqual((await 처리.승인처리(q.옵())).승인처리, []);
    assert.equal(n, 1);
  }
  // 래퍼: 시간 초과 · 신호면 불확실로 표시한다
  const 시간초과 = 처리.바로올리기('/도구', '/사본', ['a.md'], 'm', { 돌리기: () => ({ status: null, signal: 'SIGTERM', error: { code: 'ETIMEDOUT' }, stdout: '', stderr: '' }) });
  assert.deepEqual([시간초과.ok, 시간초과.불확실], [false, true]);
  const 보통실패 = 처리.바로올리기('/도구', '/사본', ['a.md'], 'm', { 돌리기: () => ({ status: 1, stdout: '', stderr: 'fatal: unable to access' }) });
  assert.deepEqual([보통실패.ok, 보통실패.불확실], [false, undefined]);
});

test('GA5: 문법 경보는 소스 줄 없이 파일:줄 + 오류 종류만 싣고, 실패 카드는 전화 · 메일 · 토큰을 가린다', async (t) => {
  const p = 판(t, { 공개검사: () => ({ ok: true, 켜짐: true }) });
  const 비밀줄 = `const 연락 = "${가짜휴대폰} 비밀조각xyz" +;\n`;
  const { id } = 패치두기(p.w, 'origin-build', { 'src/bad.js': 비밀줄 });
  await 처리.사전검증(p.옵());
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.equal(v.문법.오류[0].글, 'src/bad.js:1 (SyntaxError)');
  assert.equal(p.알림.length, 1);
  for (const 글 of [p.알림[0], JSON.stringify(v)]) {
    assert.doesNotMatch(글, /비밀조각xyz/);
    assert.ok(!글.includes(가짜휴대폰));
    assert.doesNotMatch(글, /\^/);
  }
  assert.equal(처리.문법오류요약('/x/src/a.js:7\nconst a = "a.b@example.com";\n      ^\n\nSyntaxError: Unexpected string\n    at wrapSafe (node:internal)', 'src/a.js'), 'src/a.js:7 (SyntaxError)');
  const 카드 = 처리.실패카드({ jobId: 'origin-build', patchId: id }, { 실패: [`연락 ${가짜휴대폰} · someone@example.com · ${토큰}`] });
  assert.ok(!카드.includes(가짜휴대폰));
  assert.doesNotMatch(카드, /someone@example\.com|연락/);
  assert.ok(!카드.includes(토큰));
  assert.match(카드, /- 검사를 통과하지 못했어요/, '자유 문자열 실패[] 대신 고정 문구');
});

test('CA6: 패키지 type 없는 .js 브라우저 ES 모듈은 모듈로 다시 파싱해 오탐하지 않고, 진짜 오류는 그대로 잡는다', (t) => {
  const d = tmp(t, 'esm');
  write(path.join(d, 'public', 'app.js'), 'import x from "./y.js";\nexport const a = x;\n');
  write(path.join(d, 'public', 'bad.js'), 'export const = 1;\n');
  const 부름 = [];
  const 가짜 = (args, o = {}) => {
    부름.push({ args, input: o.input });
    if (args[0] === '--check') return { status: 1, stderr: `${args[1]}:1\nimport x from "./y.js";\n^^^^^^\n\nSyntaxError: Cannot use import statement outside a module\n` };
    return o.input.includes('export const =') ? { status: 1, stderr: '[stdin]:1\nexport const = 1;\n\nSyntaxError: Unexpected token \'=\'\n' } : { status: 0, stderr: '' };
  };
  const r = 처리.문법검사(d, ['public/app.js', 'public/bad.js'], { 돌리기: 가짜 });
  assert.deepEqual(부름.map((x) => x.args), [['--check', path.join(d, 'public', 'app.js')], ['--input-type=module', '--check'], ['--check', path.join(d, 'public', 'bad.js')], ['--input-type=module', '--check']]);
  assert.deepEqual(r.오류.map((x) => x.파일), ['public/bad.js']);
  assert.equal(r.오류[0].글, 'public/bad.js:1 (SyntaxError)');
  // 실제 node로도 브라우저 ESM .js는 통과
  assert.equal(처리.문법검사(d, ['public/app.js']).ok, true);
  assert.equal(처리.문법검사(d, ['public/bad.js']).ok, false);
});

test('CA4: 파일을 지우는 패치는 lstat 예외 없이 정상 삭제로 걸고 문법 검사 대상에서 뺀다(패치검사가 지우기를 막는 지금 정책도 유지)', async (t) => {
  const p = 판(t);
  const s = path.join(p.w.d, 'scratch-del');
  git(p.w.d, 'clone', '-q', p.w.origin, s);
  git(s, 'rm', '-q', 'src/a.js');
  write(path.join(s, 'src', 'b.js'), 'const b = 1;\n');
  git(s, 'add', '-A');
  const base = git(s, 'rev-parse', 'HEAD');
  const buf = spawnSync('git', ['-C', s, 'diff', '--cached', '--binary', '--full-index', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', base], { windowsHide: true, env: git환경() }).stdout;
  // 깨끗한 사본에 직접 건다 — 지운 src/a.js에서 lstat ENOENT로 죽지 않는다
  const 사본 = path.join(p.w.d, 'apply-del');
  git(p.w.d, 'clone', '-q', p.w.origin, 사본);
  assert.deepEqual(처리.패치걸기(사본, buf, ['src/a.js', 'src/b.js']), { 결과: '건다', 까닭: null });
  assert.ok(!fs.existsSync(path.join(사본, 'src', 'a.js')));
  const 문 = 처리.문법검사(사본, ['src/a.js', 'src/b.js']);
  assert.deepEqual([문.ok, 문.파일], [true, ['src/b.js']], '지운 파일은 문법 검사하지 않는다');
  assert.equal(처리.문법검사(p.w.d, ['없는/파일.js']).파일.length, 0);
  // 서버 패치 정책(lib/패치.mjs)은 지우기를 받지 않는다 — 사전검증은 예외 없이 격리로 끝난다
  const patchSha256 = sha(buf);
  const id = `origin-build-20261206019999-${patchSha256.slice(0, 8)}`;
  write(path.join(p.w.대기, id, 'patch.diff'), buf);
  write(path.join(p.w.대기, id, 'manifest.json'), JSON.stringify({ schema: 'synk-auto-patch/v1', patchId: id, jobId: 'origin-build', targetKey: 'k', mode: 'staged-review', baseSha: base, patchSha256, patchBytes: buf.length, commitMessage: 'feat: 지우기', createdAt: '2026-12-06T01:00:00.000Z', files: ['src/a.js', 'src/b.js'] }));
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증.length, 1);
  assert.match(r.사전검증[0].할일, /^격리\(/);
});

test('GA6: 무음 경보는 시험 자리 · 격리 state에서 운영 봇으로 보내지 않고, 운영과 다른 시험 봇일 때만 연다', (t) => {
  const g = 판짜기(t);
  const 운영만 = { ...g.env };
  delete 운영만.SYNK_TELEGRAM_BOT_TOKEN; delete 운영만.SYNK_TELEGRAM_ENV;
  assert.equal(처리.무음경보판정({ env: g.env }).허용, false, '시험 자리는 늘 막는다');
  assert.equal(처리.무음텔레그램('글', g.env).skipped, true);
  const 막힘 = 처리.무음경보판정({ env: 운영만, 시험자리: false });
  assert.equal(막힘.허용, false, '격리 state + 운영 봇 토큰이면 막는다');
  // 가짜 액션으로 판정 규칙만 본다(격리판정 · 격리망검사 결과에 따라)
  const 가짜 = (판, 망) => ({ 격리판정: () => 판, 격리망검사: () => 망 });
  assert.equal(처리.무음경보판정({ env: {}, 시험자리: false, 액션: 가짜({ ok: true, 격리: false }, null) }).허용, true, '운영(격리 아님)은 연다');
  assert.equal(처리.무음경보판정({ env: { SYNK_TELEGRAM_ACTIONS_STATE: '/x/state.json' }, 시험자리: false, 액션: 가짜({ ok: true, 격리: false }, { error: '운영 봇' }) }).허용, true, '격리 여부는 환경 변수 유무가 아니라 격리판정의 판.격리로 본다(t2-r2 GA7)');
  assert.equal(처리.무음경보판정({ env: { SYNK_TELEGRAM_ACTIONS_STATE: '/x/state.json' }, 시험자리: false, 액션: 가짜({ ok: true, 격리: true }, { error: '운영 봇' }) }).허용, false, '격리 + 운영 봇 토큰이면 막는다');
  assert.equal(처리.무음경보판정({ env: {}, 시험자리: false, 액션: 가짜({ ok: true, 격리: true }, null) }).허용, true, '격리 + 다른 시험 봇이면 연다');
  assert.equal(처리.무음경보판정({ env: {}, 시험자리: false, 액션: 가짜({ ok: false, 코드: 2, error: '격리 규칙' }, null) }).허용, false, '격리 규칙 위반이면 막는다');
  assert.equal(처리.무음경보판정({ env: {}, 시험자리: false, 액션: { 격리판정: () => { throw new Error('깨짐'); } } }).허용, false);
});

test('GA7: --목록 · --미리보기는 공유 액션 state에 한 바이트도 쓰지 않는다(읽기전용 조회)', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p);
  // 45분 넘게 executing인 항목 — 쓰기 조회라면 needs_reconciliation으로 바꿔 저장했을 것이다
  const s = JSON읽(p.g.상태);
  s.items[x.token].status = 'executing';
  s.items[x.token].execStartedAt = new Date(Date.now() - 60 * 60e3).toISOString();
  fs.writeFileSync(p.g.상태, JSON.stringify(s));
  const 앞 = fs.readFileSync(p.g.상태);
  const 앞때 = fs.statSync(p.g.상태).mtimeMs;
  const 받은옵션 = [];
  const 엿보기 = new Proxy(액션, { get: (o, k) => (['목록', '승인목록', '거절목록', '조회', '상태조회'].includes(k) ? (...a) => { 받은옵션.push([k, a.at(-1)]); return o[k](...a); } : o[k]) });
  const 목 = 처리.목록(p.옵({ 액션: 엿보기 }));
  assert.equal(목[0].id, x.id);
  await 처리.승인처리(p.옵({ 미리보기: true, 액션: 엿보기 }));
  await 처리.사전검증(p.옵({ 미리보기: true, 액션: 엿보기 }));
  assert.ok(받은옵션.length >= 3);
  for (const [k, o] of 받은옵션) assert.equal(o?.읽기전용, true, `${k}에 읽기전용을 넘긴다`);
  assert.deepEqual(fs.readFileSync(p.g.상태), 앞, 'state 내용 그대로');
  assert.equal(fs.statSync(p.g.상태).mtimeMs, 앞때, 'state를 다시 쓰지 않았다');
});

test('GA9: 발송 결과를 모르는 sending이 5분 유예를 넘기면 건너뛰지 않고 승인 요청을 다시 보낸다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  await 처리.사전검증(p.옵());
  assert.equal(p.g.보낸글().length, 1);
  const s = JSON읽(p.g.상태);
  const it = Object.values(s.items).find((x) => x.refId === id);
  it.status = 'sending'; delete it.message_id; it.sentAt = new Date(p.지금() - 60e3).toISOString();
  fs.writeFileSync(p.g.상태, JSON.stringify(s));
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id, 할일: '승인 요청 있음(sending)' }], '유예 안에서는 기다린다');
  it.sentAt = new Date(Date.now() - 10 * 60e3).toISOString();
  fs.writeFileSync(p.g.상태, JSON.stringify(s));
  p.흐름(10 * 60e3);
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id, 할일: '승인 요청' }]);
  assert.equal(p.g.보낸글().length, 2, '유실된 발송을 다시 보냈다');
  assert.ok(항목들(p.g).some((x) => x.refId === id && x.status === 'pending'));
});

test('GA10 · CA1: 첫 실패 경보가 못 갔으면 다음 회차에 경보만 다시 보내고, 일시 검증 오류는 굳히지 않고 다시 검증한다', async (t) => {
  let 알림ok = false;
  const 알림 = [];
  const p = 판(t, { 알림: (글) => { 알림.push(글); return { ok: 알림ok }; } });
  const { id } = 패치두기(p.w, 'origin-build', { 'src/bad.js': 'const = ;\n' });
  assert.equal((await 처리.사전검증(p.옵())).사전검증[0].할일, '검증 실패');
  assert.ok(!fs.existsSync(path.join(p.w.대기, id, '알림.json')));
  알림ok = true;
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id, 할일: '검증 실패 경보 다시 보냄', 알림: true }]);
  assert.ok(fs.existsSync(path.join(p.w.대기, id, '알림.json')));
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id, 할일: '검증 실패(앞서 알림)' }]);
  assert.equal(알림.length, 2);
  // 일시 오류(문법 검사 시간 초과) — 경보 없이 미루고 다음 회차에 다시 검증해 승인 요청까지 간다
  let 일시 = true;
  const q = 판(t, { 문법검사: (사본, 파일들) => (일시 ? { ok: false, 파일: 파일들, 오류: [{ 파일: 파일들[0], 글: '시간 초과', 일시: true }], 일시: true } : { ok: true, 파일: 파일들, 오류: [] }) });
  const y = 패치두기(q.w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  assert.equal((await 처리.사전검증(q.옵())).사전검증[0].할일, '검증 미룸(일시 오류)');
  assert.equal(JSON읽(path.join(q.w.대기, y.id, '검증결과.json')).일시오류, true);
  assert.equal(q.알림.length, 0);
  일시 = false;
  assert.deepEqual((await 처리.사전검증(q.옵())).사전검증, [{ id: y.id, 할일: '승인 요청' }]);
});

test('CA2: SYNK_AUTO_STAGE_ENABLED=off여도 사람이 명시한 --거절은 동작하고, CLI는 건너뜀을 undefined 없이 알린다', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p, undefined, 'pending');
  const 끔 = { ...p.g.env, SYNK_AUTO_STAGE_ENABLED: 'off' };
  const r = await 처리.수동거절(x.id, p.옵({ env: 끔 }));
  assert.deepEqual([r.ok, r.할일, r.닫은버튼], [true, '거절 보관', [x.token]]);
  assert.ok(fs.existsSync(path.join(p.w.거절, x.id, '거절.json')));
  const 자동 = await 처리.실행(p.옵({ env: 끔 }));
  assert.equal(자동.skipped, true, '자동 처리는 그대로 꺼져 있다');
  const 없음 = spawnSync(process.execPath, [대기패치CLI, '--거절', x.id, '--저장소', p.w.pc, '--미리보기'], { encoding: 'utf8', env: { ...process.env, SYNK_AUTO_STAGE_ENABLED: 'off' } });
  assert.equal(없음.status, 0, 없음.stderr);
  assert.doesNotMatch(없음.stdout, /undefined/);
  assert.match(없음.stdout, /대기 패치 없음/);
});

test('CA3: 기본 바로올리기 래퍼 인자는 받기.바로올리기인자와 같은 꼴에 대상 워크트리(--저장소)만 더한다', () => {
  const 도구 = path.join(os.tmpdir(), '도구'); const 사본 = path.join(os.tmpdir(), '사본');
  const 파일 = ['docs/a.md', 'src/b.js'];
  const 우리 = 처리.바로올리기인자(도구, 사본, 파일, 'feat: 시험');
  const 받기쪽 = 받기모듈.바로올리기인자(사본, 파일, 'feat: 시험');
  assert.equal(우리[0], path.join(도구, 'tools', '바로올리기.js'));
  assert.equal(path.basename(우리[0]), path.basename(받기쪽[0]));
  assert.deepEqual(우리.slice(1, 받기쪽.length), 받기쪽.slice(1));
  assert.deepEqual(우리.slice(받기쪽.length), ['--줄끝그대로', '--시험건너뜀', '대기패치 선행 관련시험 통과', '--저장소', 사본], '승인 바이트 그대로(t2-r2 GA8) · 선행 시험을 이미 통과해 중복 시험을 뺀다(t2-r3 기둥 A-3)');
  // 실제 바로올리기 인자 읽기가 이 꼴을 그대로 받는다
  const 읽음 = require('../tools/바로올리기.js').인자읽기(우리.slice(1));
  assert.deepEqual([읽음.경로들, 읽음.메시지, 읽음.실행, 읽음.줄끝그대로, 읽음.시험건너뜀, 읽음.저장소], [파일, ['feat: 시험'], true, true, '대기패치 선행 관련시험 통과', 사본]);
  let 받은 = null;
  const r = 처리.바로올리기(도구, 사본, 파일, 'feat: 시험', { 돌리기: (bin, args, o) => { 받은 = { bin, args, cwd: o.cwd, timeout: o.timeout }; return { status: 0, stdout: '[올림] x', stderr: '' }; } });
  assert.deepEqual(받은, { bin: process.execPath, args: 우리, cwd: 사본, timeout: 10 * 60000 });
  assert.deepEqual([r.ok, r.출력], [true, '[올림] x']);
});

// ── 2차 재검수 지적 회귀(auto-3p-t2-patch-20261206-r2 GA1~GA12) ─────────────────

/** 시험 자리 표시를 뺀 바깥 환경 — 자식 CLI가 운영 판정 길을 그대로 밟게 */
const 바깥env = (더 = {}) => { const e = { ...process.env, ...더 }; delete e.NODE_TEST_CONTEXT; delete e.SYNK_TELEGRAM_ACTIONS_STATE; return { ...e, ...더 }; };

test('r2 GA1: --저장소로 별도 작업본을 주면 별도 SYNK_TELEGRAM_ACTIONS_STATE 없이는 쓰기 · 실행을 코드 2로 거절하고, 읽기 전용은 그대로 둔다', (t) => {
  const d = tmp(t, 'ga1');
  const 별도 = path.join(d, 'repo'); fs.mkdirSync(별도);
  const 로컬 = path.join(d, 'local');
  const 운영state = 액션.기본상태경로({ LOCALAPPDATA: 로컬 });
  const 돌 = (args, env) => spawnSync(process.execPath, [대기패치CLI, ...args], { encoding: 'utf8', env, timeout: 60000 });
  const 운영env = 바깥env({ LOCALAPPDATA: 로컬 });
  const id = 'origin-build-20261206010101-abcdef12';
  for (const args of [['--검증'], ['--승인반영'], ['--실행'], [], ['--거절', id]]) {
    for (const env of [운영env, { ...운영env, SYNK_TELEGRAM_ACTIONS_STATE: 운영state }]) {
      const r = 돌([...args, '--저장소', 별도], env);
      assert.equal(r.status, 2, `${args.join(' ')} ${env.SYNK_TELEGRAM_ACTIONS_STATE ? '(운영 기본 경로를 가리킨 state)' : ''}: ${r.stderr}`);
      assert.match(r.stderr, /SYNK_TELEGRAM_ACTIONS_STATE/);
    }
  }
  assert.ok(!fs.existsSync(path.join(별도, '.tmp')), '거절한 실행은 작업본에 잠금 · 기록을 만들지 않는다');
  assert.ok(!fs.existsSync(운영state), '운영 액션 state를 만들지 않는다');
  // 읽기 전용은 그대로
  for (const args of [['--목록'], ['--전환점검'], ['--검증', '--미리보기'], ['--실행', '--미리보기'], ['--거절', id, '--미리보기']]) {
    const r = 돌([...args, '--저장소', 별도], 운영env);
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
  }
  assert.ok(!fs.existsSync(운영state), '읽기 전용도 운영 state를 만들지 않는다');
  // 운영 기본 상태 폴더 밖의 별도 state를 주면 쓰기 · 실행도 돈다(대기 패치가 없어 할 일 없음)
  const 격리 = 돌(['--검증', '--저장소', 별도], { ...운영env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(d, 'ta', 'state.json') });
  assert.equal(격리.status, 0, 격리.stderr);
  assert.match(격리.stdout, /할 일 없음/);
  // 순수 판정: 운영 기본 작업본(이 저장소의 공용 작업본)은 state 없이도 통과, 별도 작업본은 격리 state가 있어야 통과
  assert.equal(처리.저장소격리검사(공용작업본(path.join(__dirname, '..')), { env: 운영env }), null);
  assert.equal(처리.저장소격리검사(별도, { env: 운영env })?.코드, 2);
  assert.equal(처리.저장소격리검사(별도, { env: { ...운영env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(d, 'ta', 'state.json') } }), null);
});

test('r2 GA2 · r3 기둥 A: 시험이 시험 사본의 승인 파일을 바꿔도 올리기는 새로 연 올리기 사본의 승인 바이트로만 한다', async (t) => {
  const 올림 = [];
  const 시험사본 = [];
  const p = 판(t, {
    관련시험: (사본) => { 시험사본.push(사본); fs.writeFileSync(path.join(사본, 'src', 'b.js'), 'const b = 2; // 시험이 다시 만든 판\n'); return { ok: true, 완주: true }; },
    올리기: (사본, 파일들, 메시지) => { 올림.push(사본); assert.equal(읽(path.join(사본, 'src', 'b.js')), 'const b = 1;\n', '올리기 사본은 승인 바이트'); return 진짜올리기([])(사본, 파일들, 메시지); },
  });
  const x = await 승인받음(p);
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  assert.notEqual(시험사본[0], 올림[0], '시험 사본과 올리기 사본은 다르다');
  assert.ok(시험사본[0].endsWith('.시험') && 올림[0].endsWith('.올림'));
  assert.equal(spawnSync('git', ['-C', p.w.origin, 'show', 'master:src/b.js'], { encoding: 'utf8', env: git환경() }).stdout, 'const b = 1;\n');
  assert.deepEqual(남은사본(p.w), []);
});

test('r2 GA8: 바로올리기가 성공해도 origin/master의 바이트가 승인 바이트와 다르면 올림 · done이 아니라 COMMIT_MISMATCH(needs_reconciliation)', async (t) => {
  // 줄끝 보정처럼 내용이 바뀐 채 올라간 경우를 흉내 낸다
  const 바꿔올리기 = (사본, 파일들, 메시지) => { fs.writeFileSync(path.join(사본, 'src', 'b.js'), 'const b = 1;\r\n'); git(사본, 'add', '--', ...파일들); git(사본, 'commit', '-q', '-m', 메시지); git(사본, 'push', '-q', 'origin', 'HEAD:master'); return { ok: true, 출력: '[올림]' }; };
  const p = 판(t, { 관련시험: 통과시험(), 올리기: 바꿔올리기 });
  const x = await 승인받음(p);
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  assert.equal(내항목(p, x.token).status, 'needs_reconciliation');
  assert.equal(충돌까닭(p, x.id).code, 'COMMIT_MISMATCH');
  assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.json`)), '서버 반영으로 세지 않는다');
});

test('r2 GA3: 가장 가까운 package.json이 "type": "commonjs"면 ESM으로 다시 파싱하지 않고 문법 오류로 막는다', (t) => {
  const d = tmp(t, 'ga3');
  write(path.join(d, 'package.json'), '{"name":"x"}\n');
  write(path.join(d, 'cjs', 'package.json'), '{"type":"commonjs"}\n');
  write(path.join(d, 'cjs', 'deep', 'app.js'), 'import x from "./y.js";\nexport const a = x;\n');
  write(path.join(d, 'web', 'app.js'), 'import x from "./y.js";\nexport const a = x;\n');
  write(path.join(d, 'bad', 'package.json'), '{ 깨진');
  write(path.join(d, 'bad', 'app.js'), 'import x from "./y.js";\n');
  assert.deepEqual(['cjs/deep/app.js', 'web/app.js', 'bad/app.js'].map((f) => 처리.가까운패키지형(d, path.join(d, ...f.split('/')))), ['commonjs', 'absent', 'bad']);
  const 부름 = [];
  const 가짜 = (args, o = {}) => {
    부름.push(args);
    if (args[0] === '--check') return { status: 1, stderr: `${args[1]}:1\nimport x from "./y.js";\n^^^^^^\n\nSyntaxError: Cannot use import statement outside a module\n` };
    return { status: 0, stderr: '' };
  };
  const r = 처리.문법검사(d, ['cjs/deep/app.js', 'web/app.js', 'bad/app.js'], { 돌리기: 가짜 });
  assert.deepEqual(부름.filter((a) => a[0] !== '--check'), [['--input-type=module', '--check']], 'type 필드가 없는 web/app.js만 모듈로 다시 본다');
  assert.deepEqual(r.오류.map((x) => [x.파일, x.글]), [['cjs/deep/app.js', 'cjs/deep/app.js:1 (SyntaxError)'], ['bad/app.js', 'bad/app.js:1 (SyntaxError)']]);
  // 실제 node로도 commonjs 명시 패키지의 import 문은 깨진다
  assert.equal(처리.문법검사(d, ['cjs/deep/app.js']).ok, false);
});

test('r2 GA4 · r3 GA8: 트레일러 없이 같은 내용이 다른 커밋으로 들어가 있으면 바로올리기 실패는 이미(사람이 먼저), 성공은 COMMIT_MISMATCH — 둘 다 서버 반영 0건', async (t) => {
  for (const 성공 of [false, true]) {
    let w;
    const 사람이올리고 = () => { w.커밋('src/b.js', 'const b = 1;\n', '사람이 같은 내용을 따로 올림'); return 성공 ? { ok: true, 출력: '[올림]' } : { ok: false, error: '짝 파일 검사 실패' }; };
    const p = 판(t, { 관련시험: 통과시험(), 올리기: 사람이올리고 });
    w = p.w;
    const x = await 승인받음(p);
    const r = await 처리.승인처리(p.옵());
    if (성공) {
      assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }], '바로올리기 성공');
      assert.equal(내항목(p, x.token).status, 'needs_reconciliation');
      assert.equal(충돌까닭(p, x.id).code, 'COMMIT_MISMATCH');
      assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.json`)), '적용/에 올림으로 적지 않는다');
    } else {
      assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '이미 반영됨', 완료: true }], '바로올리기 실패');
      assert.equal(내항목(p, x.token).status, 'done');
      assert.equal(JSON읽(path.join(p.w.적용, `${x.id}.json`)).결과, '이미', '올림이 아니라 이미로 구분한다');
    }
    const 점검 = 처리.전환점검({ 작업본: p.w.pc });
    assert.equal(점검.전체.적용, 0, '전환점검의 서버 반영 건수에 섞이지 않는다(.시도.json도 세지 않는다)');
  }
});

test('r2 GA10: 바로올리기를 부른 뒤의 실패(unable to access · 예외 · 원격 조회 실패)는 실행재시도 없이 needs_reconciliation으로 마감한다', async (t) => {
  for (const [이름, 올리기] of [
    ['네트워크', () => ({ ok: false, error: 'fatal: unable to access origin: Could not resolve host' })],
    ['앞선 push', () => ({ ok: false, error: '! [rejected] master -> master (fetch first) non-fast-forward' })],
    ['예외', () => { throw Object.assign(new Error('죽음'), { code: 'EPIPE' }); }],
  ]) {
    let n = 0;
    const p = 판(t, { 관련시험: 통과시험(), 올리기: (...a) => { n += 1; return 올리기(...a); } });
    const x = await 승인받음(p);
    const r = await 처리.승인처리(p.옵());
    assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }], 이름);
    const it = 내항목(p, x.token);
    assert.deepEqual([it.status, it.retryCount], ['needs_reconciliation', undefined], 이름);
    p.흐름(30 * 60e3);
    assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [], `${이름}: 다시 올리지 않는다`);
    assert.equal(n, 1);
  }
  // 올린 뒤 origin을 다시 읽지 못해도(원격 조회 실패) 재시도 없이 사람에게
  let q;
  const 끊고올리기 = () => { git(q.w.pc, 'remote', 'set-url', 'origin', path.join(q.w.d, '없는곳.git')); return { ok: true, 출력: '[올림]' }; };
  q = 판(t, { 관련시험: 통과시험(), 올리기: 끊고올리기 });
  const y = await 승인받음(q);
  const s = await 처리.승인처리(q.옵());
  assert.deepEqual(s.승인처리, [{ id: y.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  assert.equal(내항목(q, y.token).retryCount, undefined);
});

test('r2 GA5 · Fable P2: 선행 시험 12분 + 바로올리기 10분 예산, 바로올리기 직전 남은 만료가 10분 + 2분보다 짧으면 push 전에 미룬다', async (t) => {
  assert.deepEqual([처리.시험한도ms, 처리.올리기한도ms, 처리.실행예산ms, 처리.액션만료ms, 처리.올리기여유ms], [12 * 60e3, 10 * 60e3, 22 * 60e3, 45 * 60e3, 2 * 60e3]);
  assert.ok(처리.실행예산ms <= 45 * 60e3 - 10 * 60e3, '액션 버스 45분 만료보다 10분 넘게 여유');
  const 받은 = [];
  const p = 판(t, { 관련시험: (사본, 파일들, o) => { 받은.push(['시험', o?.timeout]); return { ok: true, 완주: true }; }, 올리기: (사본, 파일들, 메시지, o) => { 받은.push(['올리기', o?.timeout]); return 진짜올리기([])(사본, 파일들, 메시지); } });
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  assert.equal(받은[0][1], 12 * 60e3);
  assert.ok(받은[1][1] <= 10 * 60e3 && 받은[0][1] + 받은[1][1] <= 22 * 60e3, JSON.stringify(받은));
  // 시험이 오래 걸려 남은 만료(45분 - 36분 = 9분)가 올리기 최악 10분 + 여유 2분보다 짧으면 부르지 않고(push 전) 실행재시도로 미룬다
  let n = 0;
  let q;
  q = 판(t, { 관련시험: () => { q.흐름(36 * 60e3); return { ok: true, 완주: true }; }, 올리기: () => { n += 1; return { ok: true }; } });
  const y = await 승인받음(q);
  assert.deepEqual((await 처리.승인처리(q.옵())).승인처리, [{ id: y.id, 할일: '미룸(1/3)' }]);
  assert.equal(n, 0);
  assert.equal(내항목(q, y.token).status, 'approved');
  assert.ok(!fs.existsSync(path.join(q.w.적용, `${y.id}.시도.json`)), 'push 전에 미뤘으니 시도를 적지 않는다');
});

test('r2 GA5: push 뒤 실행완료가 거절되면(만료 등) 대기본을 조용히 지우지 않고 적용/ 기록 · 보존 · 경고를 남긴다', async (t) => {
  const p = 판(t, { 관련시험: 통과시험(), 올리기: 진짜올리기([]) });
  const x = await 승인받음(p);
  const 만료 = new Proxy(액션, { get: (o, k) => (k === '실행완료' ? async () => ({ ok: false, error: '만료된 실행' }) : o[k]) });
  const r = await 처리.승인처리(p.옵({ 액션: 만료 }));
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '반영(완료 기록 못 함)', 완료: false, 경고: 'ACTION_COMPLETE_REJECTED', 알림: true }]);
  const 기록 = JSON읽(path.join(p.w.적용, `${x.id}.json`));
  assert.deepEqual([기록.결과, 기록.완료, 기록.보존], ['올림', false, `${x.id}.대기본`]);
  assert.match(기록.경고, /^ACTION_COMPLETE_REJECTED/);
  assert.ok(fs.existsSync(path.join(p.w.적용, `${x.id}.대기본`, 'manifest.json')), '대기본을 보존한다');
  assert.ok(!fs.existsSync(x.dir));
  assert.match(p.알림.at(-1), /승인 버튼을 완료로 바꾸지 못했어요/);
});

test('r2 GA6: 옛 판 검증결과.json의 자유 문자열(원문 · 개인정보)은 경보 재발송에서 0바이트도 나가지 않는다', async (t) => {
  let 됨 = false;
  const 알림 = [];
  const p = 판(t, { 알림: (글) => { 알림.push(글); return { ok: 됨 }; } });
  const { id } = 패치두기(p.w, 'origin-build', { 'src/bad.js': 'const = ;\n' });
  assert.equal((await 처리.사전검증(p.옵())).사전검증[0].할일, '검증 실패');
  // 옛 판이 남긴 꼴: 실패[] · 오류 글 · 공개 오류 · 시험 출력에 원문이 들어 있다
  const f = path.join(p.w.대기, id, '검증결과.json');
  const v = JSON읽(f);
  const 원문 = `${가짜휴대폰} 비밀조각xyz someone@example.com`;
  v.실패 = [`문법 오류: src/bad.js (src/bad.js:1 const 연락 = "${원문}")`, `공개 검사 걸림: ${원문}`];
  v.문법.오류 = [{ 파일: 'src/bad.js', 글: `src/bad.js:1 SyntaxError: ${원문}` }, { 파일: `${가짜휴대폰}.js`, 줄: 3, 종류: 'SyntaxError' }];
  v.공개 = { ok: false, 오류: 원문, 걸림수: 2, 걸린파일: ['src/bad.js', `${원문}.js`] };
  v.시험 = { 실행: true, ok: false, 출력: 원문, 오류: 원문 };
  fs.writeFileSync(f, JSON.stringify(v));
  됨 = true;
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id, 할일: '검증 실패 경보 다시 보냄', 알림: true }]);
  const 글 = 알림.at(-1);
  assert.ok(!글.includes(가짜휴대폰) && !/비밀조각|someone@|example\.com/.test(글), 글);
  assert.match(글, /문법 검사를 통과하지 못했어요: src\/bad\.js/);
  assert.match(글, /공개 검사에 걸렸어요\(2건\): src\/bad\.js/);
  assert.match(글, /관련 시험이 깨졌어요/);
});

test('r2 GA11: 문법 오류는 파일 · 줄 숫자 · 오류 클래스 이름만 남는다(가짜 「SyntaxError:」 소스 줄 · 공개 검사 원문 포함)', async (t) => {
  const 가짜 = `/x/src/a.js:12\nSyntaxError: ${가짜휴대폰} 비밀조각xyz\n^^^^\n\nSyntaxError: Unexpected identifier '비밀조각xyz'\n    at wrapSafe`;
  assert.deepEqual(처리.문법오류분석(가짜), { 줄: 12, 종류: 'SyntaxError' });
  assert.equal(처리.문법오류요약(가짜, 'src/a.js'), 'src/a.js:12 (SyntaxError)');
  assert.deepEqual(처리.문법오류분석(`/x/a.js:3\n${가짜휴대폰}Error: 비밀\nWeirdError: 비밀`), { 줄: 3, 종류: 'UnknownError' }, '화이트리스트 밖 클래스 이름도 싣지 않는다');
  assert.deepEqual(처리.문법오류분석(`/x/a.js:${가짜휴대폰}\n`), { 줄: null, 종류: 'UnknownError' });
  // 실제 node --check + 공개검사 원문
  const p = 판(t, { 공개검사: () => ({ ok: false, 걸림수: 1, 걸린파일: ['src/bad.js'], 오류: `걸린 줄: ${가짜휴대폰}` }) });
  const { id } = 패치두기(p.w, 'origin-build', { 'src/bad.js': `const s = "${가짜휴대폰}" SyntaxError: 비밀조각xyz;\n` });
  await 처리.사전검증(p.옵());
  const 결과글 = 읽(path.join(p.w.대기, id, '검증결과.json'));
  for (const 글 of [결과글, p.알림.join('\n')]) {
    assert.ok(!글.includes(가짜휴대폰), 글);
    assert.doesNotMatch(글, /비밀조각|걸린 줄/);
  }
  const v = JSON.parse(결과글);
  assert.deepEqual([v.문법.오류[0].글, v.공개.오류, v.공개.걸림수], ['src/bad.js:1 (SyntaxError)', 'PUBLIC_SCAN_FAILED', 1]);
});

test('r2 GA7: SYNK_TELEGRAM_ACTIONS_STATE가 운영 기본 경로 그대로면 격리로 오인하지 않는다', (t) => {
  const d = tmp(t, 'ga7');
  const env = { LOCALAPPDATA: path.join(d, 'local') };
  const 운영 = 액션.기본상태경로(env);
  assert.equal(액션.격리판정({ env: { ...env, SYNK_TELEGRAM_ACTIONS_STATE: 운영 } }).격리, false);
  const 운영판정 = 처리.무음경보판정({ env: { ...env, SYNK_TELEGRAM_ACTIONS_STATE: 운영 }, 시험자리: false });
  assert.deepEqual([운영판정.허용, 운영판정.까닭], [true, null], '운영 기본 경로를 가리킨 환경 변수는 격리가 아니다');
  assert.equal(운영판정.env.SYNK_TELEGRAM_ISOLATED, undefined, '격리가 아니면 격리 표지를 붙이지 않는다');
  assert.equal(처리.무음경보판정({ env: { ...env, SYNK_TELEGRAM_ACTIONS_STATE: 운영 } }).허용, false, '시험 자리는 여전히 막는다');
});

test('r2 GA9: 선행 관련 시험에 새 파일을 SYNK_새파일(JSON 배열)로 넘기고, 바로올리기가 시험을 끝까지 못 봤으면 올림으로 세지 않는다', async (t) => {
  const 받은 = [];
  const p = 판(t, { 관련시험: (사본, 파일들, o) => { 받은.push(o?.새파일); return { ok: true, 완주: true }; }, 올리기: 진짜올리기([]) });
  const x = await 승인받음(p, { 'src/b.js': 'const b = 1;\n', 'docs/a.md': '# 문서\n줄1\n줄2 바뀜\n' });
  await 처리.승인처리(p.옵());
  assert.deepEqual(받은, [['src/b.js']], '바탕에 없던 파일만 새파일');
  assert.equal(JSON읽(path.join(p.w.적용, `${x.id}.json`)).결과, '올림');
  // 관련시험.js · git-publish-core와 같은 꼴: SYNK_새파일 = JSON.stringify(배열), 없으면 넣지 않는다
  assert.equal(처리.관련시험환경(['src/b.js', 'docs/새 글.md']).SYNK_새파일, JSON.stringify(['src/b.js', 'docs/새 글.md']));
  assert.equal(처리.관련시험환경([]).SYNK_새파일, undefined);
  // 실제 래퍼: 워크트리의 tools/관련시험.js 자식이 SYNK_새파일을 받는다
  const d = tmp(t, 'ga9');
  write(path.join(d, 'tools', '관련시험.js'), 'console.log("새파일=" + process.env.SYNK_새파일 + " CI=" + process.env.CI); console.log("통과 — 1/1");\n');
  const r = await 처리.관련시험(d, ['src/b.js'], { 새파일: ['src/b.js'], timeout: 60000 });
  assert.equal(r.ok, true);
  assert.match(r.출력, /새파일=\["src\/b\.js"\] CI=1/);
  // 바로올리기가 관련 시험 시간 넘김 주의만 남기고 올렸으면 → 들어갔어도 올림 · done이 아니라 사람에게
  const 주의올리기 = (사본, 파일들, 메시지) => { 진짜올리기([])(사본, 파일들, 메시지); return { ok: true, 출력: '[올림]\n주의: 관련 시험이 15분 안에 끝나지 않았다(900초까지 깨진 시험 없음) — PC가 바쁜 탓으로 보고 막지 않았다. 같은 시험은 CI가 다시 돈다' }; };
  const q = 판(t, { 관련시험: 통과시험(), 올리기: 주의올리기 });
  const y = await 승인받음(q);
  assert.deepEqual((await 처리.승인처리(q.옵())).승인처리, [{ id: y.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  assert.equal(충돌까닭(q, y.id).code, 'TEST_INCOMPLETE_AT_PUSH');
  assert.ok(!fs.existsSync(path.join(q.w.적용, `${y.id}.json`)));
  const 래퍼 = 처리.바로올리기('/도구', '/사본', ['a.md'], 'm', { 돌리기: () => ({ status: 0, stdout: `${'x'.repeat(5000)}\n주의: 관련 시험이 시간 넘김 — 끝까지 못 봄\n${'y'.repeat(3000)}`, stderr: '' }) });
  assert.equal(래퍼.시험미완주, true, '출력 꼬리를 잘라도 전체 출력에서 주의를 찾는다');
});

test('r2 GA12: 받기.cjs의 기본 경보도 시험 자리 · 격리 state에서는 운영 봇으로 보내지 않고, 주입 fetchImpl로만 보낸다', async (t) => {
  const g = 판짜기(t);
  const d = tmp(t, 'ga12');
  const 시험자리 = 받기모듈.설정({ 작업본: d, env: g.env }).알림('[자동화 서버] 시험');
  assert.deepEqual([시험자리.ok, 시험자리.skipped], [false, true]);
  // 주입 fetchImpl이면 그 fetch로만 보낸다
  const 주입 = await 받기모듈.설정({ 작업본: d, env: g.env, fetchImpl: g.fetchImpl, 대상: `telegram:${나}` }).알림('[자동화 서버] 주입');
  assert.equal(주입.ok, true);
  assert.equal(g.보낸글().at(-1).body.text, '[자동화 서버] 주입');
  // 시험 자리가 아닌 격리 CLI(별도 state + 운영 봇 토큰만)에서도 막는다 — 자식 프로세스로 운영 판정 길을 본다
  const 운영만 = 바깥env({ LOCALAPPDATA: g.env.LOCALAPPDATA, SYNK_TELEGRAM_ACTIONS_STATE: g.상태 });
  delete 운영만.SYNK_TELEGRAM_BOT_TOKEN; delete 운영만.SYNK_TELEGRAM_ENV; delete 운영만.SYNK_TELEGRAM_ALLOWED_USERS;
  const 코드 = `const r = require(${JSON.stringify(path.join(__dirname, '..', 'tools', '자동화서버', '받기.cjs'))}).설정({ 작업본: ${JSON.stringify(d)} }).알림('x'); console.log(JSON.stringify(r));`;
  const c = spawnSync(process.execPath, ['-e', 코드], { encoding: 'utf8', env: 운영만, timeout: 60000 });
  assert.equal(c.status, 0, c.stderr);
  const 결과 = JSON.parse(c.stdout.trim().split('\n').pop());
  assert.deepEqual([결과.ok, 결과.skipped], [false, true], c.stdout);
  // 막힘알리기는 까닭.json의 정형 코드만 싣는다
  const 충돌 = path.join(d, '.tmp', '자동화서버', '충돌', 'tip-judge-20261206010101-abcdef12');
  write(path.join(충돌, 'manifest.json'), '{}');
  write(path.join(충돌, '까닭.json'), JSON.stringify({ 까닭: `PUSH_FAILED ${가짜휴대폰} 비밀조각xyz` }));
  const 보낸 = [];
  const 받 = await 받기모듈.받기({ 작업본: d, 집: d, 로컬: d, 읽기: () => ({ present: false }), 알림: (x) => { 보낸.push(x); return { ok: true }; }, 대기패치안함: true });
  assert.equal(받.요약.경보, 1);
  assert.match(보낸[0], /까닭: PUSH_FAILED\n/);
  assert.ok(!보낸[0].includes(가짜휴대폰) && !/비밀조각/.test(보낸[0]));
});

// ── 3차 구조 재설계 · Fable 5.2 설계 검토 회귀(auto-3p-t2-patch-20261206-r3 · t2-r4 Fable P1-1~P1-6 · GA1~GA12) ──────

const 원격글 = (w, ref = 'master') => spawnSync('git', ['-C', w.origin, 'log', '-1', '--format=%B', ref], { encoding: 'utf8', env: git환경() }).stdout;
const 원격파일 = (w, rel) => spawnSync('git', ['-C', w.origin, 'show', `master:${rel}`], { encoding: 'utf8', env: git환경() }).stdout;
const 시도기록 = (p, id) => JSON읽(path.join(p.w.적용, `${id}.시도.json`));
/** 충돌/<id>로 간 패치를 사람이 대기로 되돌리고 같은 버튼을 다시 승인한 것처럼 만든다 */
function 다시승인(p, x) {
  fs.rmSync(x.dir, { recursive: true, force: true });
  fs.renameSync(path.join(p.w.충돌, x.id), x.dir);
  for (const f of ['까닭.json', '알림.json']) fs.rmSync(path.join(x.dir, f), { force: true });
  const s = JSON읽(p.g.상태);
  const it = s.items[x.token];
  it.status = 'approved'; delete it.execId; delete it.execStartedAt; delete it.result; delete it.closedAt;
  fs.writeFileSync(p.g.상태, JSON.stringify(s));
}
const 살아있나 = (pid) => {
  try { process.kill(pid, 0); } catch { return false; }
  try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return true; }
};
async function 끝나길(pid, ms = 5000) { const 끝 = Date.now() + ms; while (Date.now() < 끝) { if (!살아있나(pid)) return true; await new Promise((r) => setTimeout(r, 50)); } return !살아있나(pid); }

test('r3 기둥 A · Fable P1-1: 패치 바이트는 한 번만 읽는다 — 시험 중 디스크의 patch.diff를 바꿔도 두 사본 모두 같은 beforeHead에 메모리 바이트로 건다', async (t) => {
  const 올림 = [];
  let x;
  const 바꾼패치 = 'diff --git a/src/evil.js b/src/evil.js\nnew file mode 100644\nindex 0000000..1111111\n--- /dev/null\n+++ b/src/evil.js\n@@ -0,0 +1 @@\n+evil();\n';
  const p = 판(t, {
    관련시험: () => { fs.writeFileSync(path.join(x.dir, 'patch.diff'), 바꾼패치); return { ok: true, 완주: true }; },
    올리기: 진짜올리기(올림),
  });
  x = await 승인받음(p);
  const 앞머리 = git(p.w.origin, 'rev-parse', 'master');
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  assert.equal(원격파일(p.w, 'src/b.js'), 'const b = 1;\n');
  assert.equal(spawnSync('git', ['-C', p.w.origin, 'cat-file', '-e', 'master:src/evil.js'], { env: git환경() }).status, 128, '바뀐 디스크 패치는 쓰지 않았다');
  const 시도 = 시도기록(p, x.id);
  assert.equal(시도.attempts.length, 1);
  assert.equal(시도.attempts[0].beforeHead, 앞머리);
  assert.equal(git(p.w.origin, 'rev-parse', 'master^'), 앞머리, '올린 커밋의 부모가 beforeHead');
  assert.equal(git(p.w.origin, 'rev-parse', 'master^{tree}'), 시도.attempts[0].testTreeSha, '올린 나무 = 시험한 스테이징 나무');
});

test('r3 기둥 A · Fable P1-1: 올리기 사본의 스테이징 나무가 시험 사본의 testTreeSha와 다르면 push 없이 TREE_MISMATCH', async (t) => {
  let n = 0; let 부름 = 0;
  const p = 판(t, {
    관련시험: 통과시험(), 올리기: () => { n += 1; return { ok: true }; },
    스테이징: (사본, 파일들) => { const r = 처리.스테이징(사본, 파일들); 부름 += 1; return 부름 >= 3 ? { ...r, 나무: 'f'.repeat(40) } : r; },
  });
  const x = await 승인받음(p); // 사전검증에서 한 번
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '실패(TREE_MISMATCH)' }]);
  assert.equal(n, 0, '바로올리기를 부르지 않는다');
  assert.equal(내항목(p, x.token).status, 'failed');
  assert.equal(충돌까닭(p, x.id).code, 'TREE_MISMATCH');
  assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.시도.json`)), 'push 전이라 시도를 적지 않는다');
  assert.deepEqual(남은사본(p.w), []);
});

test('r3 GA10 · Fable P1-5: core.autocrlf 정규화 뒤 스테이징 변경이 0바이트면 사전검증 · 승인 모두 NO_EFFECTIVE_CHANGE로 멈춘다(바로올리기 0회)', async (t) => {
  const 바꿈 = { 'docs/a.md': '# 문서\r\n줄1\r\n줄2\r\n' };
  // ① 사전검증에서 — 승인 버튼 없이 격리
  const p = 판(t, { 관련시험: 통과시험() });
  git(p.w.pc, 'config', 'core.autocrlf', 'true');
  const a = 패치두기(p.w, 'rsi-health', 바꿈);
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id: a.id, 할일: '격리(NO_EFFECTIVE_CHANGE)', 알림: true }]);
  assert.equal(p.g.호출.length, 0);
  // ② 승인 뒤에 줄끝 설정이 바뀐 경우 — 바로올리기 전에 멈춘다
  let n = 0;
  const q = 판(t, { 관련시험: 통과시험(), 올리기: () => { n += 1; return { ok: true }; } });
  git(q.w.pc, 'config', 'core.autocrlf', 'false');
  const y = await 승인받음(q, 바꿈, 'approved', 'rsi-health');
  git(q.w.pc, 'config', 'core.autocrlf', 'true');
  assert.deepEqual((await 처리.승인처리(q.옵())).승인처리, [{ id: y.id, 할일: '실패(NO_EFFECTIVE_CHANGE)' }]);
  assert.equal(n, 0);
  assert.equal(충돌까닭(q, y.id).code, 'NO_EFFECTIVE_CHANGE');
  assert.match(답장들(q).at(-1).body.text, /달라지는 것이 없어/);
  // 스테이징 블롭 해시 기준: 스테이징 결과는 저장소 설정을 따른다
  const 사본 = path.join(q.w.d, 'stage');
  git(q.w.d, 'clone', '-q', q.w.origin, 사본);
  git(사본, 'config', 'core.autocrlf', 'true');
  fs.writeFileSync(path.join(사본, 'docs', 'a.md'), '# 문서\r\n줄1\r\n줄2\r\n');
  const 판정 = 처리.스테이징(사본, ['docs/a.md']);
  assert.deepEqual([판정.ok, 판정.변경있음, 판정.blobs['docs/a.md']], [true, false, git(사본, 'rev-parse', 'HEAD:docs/a.md')]);
});

test('r3 기둥 A-2: 관련시험은 끝나면(통과 · 시간 초과 무관) 자식 프로세스 트리를 정리한다', async (t) => {
  // 단언이 중간에 실패해도 시험 손주가 고아로 남지 않게 끝에 반드시 끝낸다(GA4). pid는 읽는 즉시 모으고, 못 모은 것은 pid 파일에서 다시 읽는다
  // 끝난 것이 확인된 pid는 곧바로 뺀다(r2 GA7) — 이미 끝나 다른 프로세스에 재사용됐을 수 있는 pid에 SIGKILL을 보내지 않게
  const 손주들 = new Set(); const 끝난 = new Set();
  let d = null;
  const 끝남확인 = async (pid) => { const 끝 = await 끝나길(pid); if (끝) { 손주들.delete(pid); 끝난.add(pid); } return 끝; };
  t.after(() => {
    for (const f of ['통과.pid', '넘김.pid']) { try { const pid = Number(읽(path.join(d, f))); if (!끝난.has(pid)) 손주들.add(pid); } catch { /* 없음 · 이미 치움 */ } }
    for (const pid of 손주들) if (Number.isInteger(pid) && pid > 0 && !끝난.has(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { /* 이미 끝남 */ } }
  });
  d = tmp(t, 'tree');
  const 손주 = (pidfile) => `const { spawn } = require('child_process'); const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); require('fs').writeFileSync(${JSON.stringify(pidfile)}, String(c.pid)); c.unref();`;
  const 통과표 = path.join(d, '통과.pid');
  write(path.join(d, 'a', 'tools', '관련시험.js'), `${손주(통과표)} console.log('통과 — 1/1 · 1초');\n`);
  const r = await 처리.관련시험(path.join(d, 'a'), ['src/b.js'], { timeout: 60000 });
  assert.deepEqual([r.ok, r.완주], [true, true]);
  const 통과pid = Number(읽(통과표));
  손주들.add(통과pid);
  assert.ok(await 끝남확인(통과pid), '정상 종료여도 남은 손주를 정리한다');
  assert.ok(!손주들.has(통과pid), '끝난 pid는 정리 목록에서 뺐다');
  const 넘김표 = path.join(d, '넘김.pid');
  write(path.join(d, 'b', 'tools', '관련시험.js'), `${손주(넘김표)} setInterval(() => {}, 1000);\n`);
  const 넘 = await 처리.관련시험(path.join(d, 'b'), ['src/b.js'], { timeout: 1500 });
  손주들.add(Number(읽(넘김표)));
  assert.deepEqual([넘.ok, 넘.완주, 넘.일시], [false, false, true]);
  assert.match(넘.오류, /^TEST_INCOMPLETE ETIMEDOUT/);
  assert.ok(await 끝남확인(Number(읽(넘김표))), '시간 초과면 트리째 끝낸다');
  assert.equal(손주들.size, 0, 't.after가 끝난 pid에 SIGKILL을 보내지 않는다');
  // Windows는 taskkill /T /F로 트리를 끝낸다
  const 부름 = [];
  처리.트리정리(4321, { 플랫폼: 'win32', 돌리기: (bin, args) => { 부름.push([bin, ...args]); return { status: 0 }; } });
  assert.deepEqual(부름, [['taskkill', '/T', '/F', '/PID', '4321']], '시작 시각을 모르면 taskkill만');
  부름.length = 0;
  처리.트리정리(4321, { 플랫폼: 'win32', 시작: Date.parse('2026-12-06T01:00:00Z'), 돌리기: (bin, args) => { 부름.push([bin, ...args]); return { status: 0 }; } });
  assert.deepEqual(부름[0], ['taskkill', '/T', '/F', '/PID', '4321']);
  assert.equal(부름[1][0], 'powershell.exe', '부모가 먼저 끝난 손주는 ParentProcessId로 따라가 끝낸다');
  assert.match(부름[1].at(-1), /\[datetime\]'2026-12-06T00:59:59\.000Z'.*ParentProcessId.*Stop-Process/, '시작 시각 뒤에 만든 자손만');
});

test('r3 기둥 A-2 · Fable P1-6: 시험이 공용 .git의 hooks · config를 바꾸면 GIT_CONFIG_TAMPERED로 올리지 않는다', async (t) => {
  for (const 바꾸기 of [(w) => write(path.join(w.pc, '.git', 'hooks', 'post-commit'), '#!/bin/sh\necho x\n'), (w) => git(w.pc, 'config', 'core.hooksPath', path.join(w.d, 'hooks'))]) {
    let n = 0; let w;
    const p = 판(t, { 관련시험: () => { 바꾸기(w); return { ok: true, 완주: true }; }, 올리기: () => { n += 1; return { ok: true }; } });
    w = p.w;
    const x = await 승인받음(p);
    assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '실패(GIT_CONFIG_TAMPERED)' }]);
    assert.equal(n, 0);
    assert.equal(내항목(p, x.token).status, 'failed');
    assert.match(답장들(p).at(-1).body.text, /git 설정이나 훅이 바뀐/);
    assert.deepEqual(남은사본(p.w), []);
  }
});

test('r3 기둥 A-2: 시험 사본의 node_modules 링크는 끊고 지워 링크 너머 원본을 지우지 않는다', async (t) => {
  let 원본;
  const p = 판(t, {
    관련시험: (사본) => { fs.symlinkSync(원본, path.join(사본, 'node_modules'), 'junction'); fs.symlinkSync(원본, path.join(사본, 'src', '링크'), 'junction'); return { ok: true, 완주: true }; },
    올리기: 진짜올리기([]),
  });
  원본 = path.join(p.w.d, '원본_node_modules');
  write(path.join(원본, 'pkg', 'index.js'), 'module.exports = 1;\n');
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  assert.equal(읽(path.join(원본, 'pkg', 'index.js')), 'module.exports = 1;\n', '원본은 그대로');
  assert.deepEqual(남은사본(p.w), []);
  // 링크끊기 자체
  const d = tmp(t, 'link');
  write(path.join(d, 'out', 'keep.txt'), 'keep');
  write(path.join(d, 'wt', 'a', 'b.txt'), 'b');
  fs.symlinkSync(path.join(d, 'out'), path.join(d, 'wt', 'a', 'nm'), 'junction');
  처리.링크끊기(path.join(d, 'wt'));
  assert.ok(!fs.existsSync(path.join(d, 'wt', 'a', 'nm')));
  assert.equal(읽(path.join(d, 'out', 'keep.txt')), 'keep');
  assert.equal(읽(path.join(d, 'wt', 'a', 'b.txt')), 'b');
});

test('r3 기둥 B-1: 단일 트레일러 메시지 — 가짜 Synk-Auto-Patch 줄은 지우고, 트레일러 문단 끝에 붙이고, 꼴이 틀린 id는 거절한다', () => {
  const e = '11111111-2222-3333-4444-555555555555';
  assert.equal(처리.트레일러메시지('feat: 시험', 'origin-build-20261206010101-abcdef12', e), `feat: 시험\n\nSynk-Auto-Patch: origin-build-20261206010101-abcdef12 ${e}\n`);
  assert.equal(처리.트레일러메시지('feat: 시험\r\n\r\n본문\r\n\r\nCo-Authored-By: X <x@example.invalid>\n', 'abc_1', e), `feat: 시험\n\n본문\n\nCo-Authored-By: X <x@example.invalid>\nSynk-Auto-Patch: abc_1 ${e}\n`);
  assert.equal(처리.트레일러메시지('feat: 시험\n\nsynk-auto-patch: 다른패치 x\nSynk-Auto-Patch: evil 1', 'abcd', e), `feat: 시험\n\nSynk-Auto-Patch: abcd ${e}\n`, '서버 메시지의 가짜 트레일러는 지운다');
  for (const [id, x] of [['ab', e], ['a/b-c', e], ['a b c d', e], ['x'.repeat(121), e], ['abcd', 'a b'], ['abcd', '']]) assert.throws(() => 처리.트레일러메시지('m', id, x), /TRAILER_ID/, `${id} ${x}`);
});

test('v2 GA1 · GB1 · CB6: 기본 올리기는 바로올리기 없이 시험한 testTreeSha 그대로 beforeHead를 부모로 커밋해 fast-forward로만 push한다', async (t) => {
  const p = 판(t, { 관련시험: 통과시험(), 올리기: undefined });
  const x = await 승인받음(p);
  const 앞머리 = git(p.w.origin, 'rev-parse', 'master');
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '반영', 완료: true }], JSON.stringify([r, fs.existsSync(path.join(p.w.충돌, x.id)) && 충돌까닭(p, x.id)]));
  const 시도 = 시도기록(p, x.id).attempts;
  assert.equal(시도.length, 1);
  const 머리 = git(p.w.origin, 'rev-parse', 'master');
  assert.equal(시도[0].commitSha, 머리, 'push 전에 적은 commitSha가 그대로 올라갔다');
  assert.equal(시도[0].patchSha256, x.manifest.patchSha256, '시도마다 패치 지문을 적는다(GB6)');
  assert.deepEqual([시도[0].beforeHead, git(p.w.origin, 'rev-parse', 'master^')], [앞머리, 앞머리], '부모가 beforeHead');
  assert.equal(git(p.w.origin, 'rev-parse', 'master^{tree}'), 시도[0].testTreeSha, '올린 나무 = 시험한 스테이징 나무(비트 단위)');
  assert.equal(원격글(p.w).trim(), `feat: 서버 반영 시험\n\nSynk-Auto-Patch: ${x.id} ${시도[0].execId}`, '바로올리기 문단 없이 단일 트레일러만');
  assert.equal(원격파일(p.w, 'src/b.js'), 'const b = 1;\n');
  const 기록 = JSON읽(path.join(p.w.적용, `${x.id}.json`));
  assert.deepEqual([기록.결과, 기록.커밋, 기록.합침], ['올림', 머리, undefined]);
  assert.equal(git(p.w.pc, 'status', '--porcelain'), '', '작업본은 그대로');
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
  // CAS 부품: 나무가 다르면 커밋을 만들지 않고, 커밋 꼴이 아니면 push하지 않는다
  const 사본 = path.join(p.w.d, 'cas');
  git(p.w.d, 'clone', '-q', p.w.origin, 사본);
  assert.deepEqual(처리.CAS커밋(사본, 'm\n', { beforeHead: 머리, testTreeSha: 'f'.repeat(40) }), { ok: false, code: 'TREE_MISMATCH' });
  assert.deepEqual(처리.CAS푸시(사본, 'x'), { ok: false, CAS: true, error: 'CAS_ARGS' });
});

test('v2 GA1 · GB1: 시험하는 사이 다른 세션이 origin/master를 올리면 CAS push가 거절되고(미시험 합침 push 0회) 다음 재시도가 새 master 위에서 다시 시험한 뒤 올린다', async (t) => {
  let 차례 = 0; let w;
  const 시험나무 = [];
  const 바꿈 = { 'docs/a.md': '# 문서\n줄1 서버\n줄2\n줄3\n줄4\n줄5\n' };
  const p = 판(t, {
    관련시험: (사본) => { 차례 += 1; 시험나무.push(git(사본, 'write-tree')); if (차례 === 2) w.커밋('docs/other.md', '# 다른 세션 문서\n', '다른 세션'); return { ok: true, 완주: true }; },
    올리기: undefined,
  });
  w = p.w;
  p.w.커밋('docs/a.md', '# 문서\n줄1\n줄2\n줄3\n줄4\n줄5\n', '바탕 늘림');
  const x = await 승인받음(p, 바꿈, 'approved', 'rsi-health'); // 순수 데이터 — 사전검증에서 시험 1회
  // ① 시험(차례 2) 중에 원격이 움직였다 → fast-forward push 거절 → 미시험 합침을 올리지 않고 push 전 일시 오류로 미룬다
  const 첫 = await 처리.승인처리(p.옵());
  assert.deepEqual(첫.승인처리, [{ id: x.id, 할일: '미룸(1/3)' }], JSON.stringify(첫));
  const 다른세션 = git(p.w.origin, 'rev-parse', 'master');
  assert.equal(원격글(p.w).trim(), '다른 세션', 'origin/master는 다른 세션 커밋 그대로');
  assert.doesNotMatch(git(p.w.origin, 'log', '--format=%B', 'master'), /Synk-Auto-Patch/, '미시험 3방향 합침 push 0회');
  const 첫시도 = 시도기록(p, x.id).attempts;
  assert.equal(첫시도.length, 1);
  assert.notEqual(spawnSync('git', ['-C', p.w.origin, 'merge-base', '--is-ancestor', 첫시도[0].commitSha, 'master'], { env: git환경() }).status, 0, '만든 커밋은 올라가지 않았다');
  const it = 내항목(p, x.token);
  assert.deepEqual([it.status, it.retryCount], ['approved', 1]);
  assert.equal(it.lastError, 'REMOTE_MOVED');
  assert.ok(fs.existsSync(path.join(x.dir, 'manifest.json')), '대기본은 남는다');
  assert.equal(답장들(p).length, 0, '미룸은 답장하지 않는다');
  // ② 다음 재시도 — 새 origin/master를 beforeHead로 잡아 다시 걸고 시험(차례 3)을 끝까지 돈 뒤 CAS push
  p.흐름(2 * 60e3);
  const 둘 = await 처리.승인처리(p.옵());
  assert.deepEqual(둘.승인처리, [{ id: x.id, 할일: '반영', 완료: true }], JSON.stringify(둘));
  assert.equal(차례, 3, '새 master 위에서 다시 시험했다');
  assert.equal(원격파일(p.w, 'docs/a.md'), '# 문서\n줄1 서버\n줄2\n줄3\n줄4\n줄5\n');
  assert.equal(원격파일(p.w, 'docs/other.md'), '# 다른 세션 문서\n', '다른 세션 커밋 위에 올렸다');
  const 시도 = 시도기록(p, x.id).attempts;
  assert.equal(시도.length, 2);
  assert.deepEqual([시도[1].beforeHead, git(p.w.origin, 'rev-parse', 'master^')], [다른세션, 다른세션]);
  assert.equal(git(p.w.origin, 'rev-parse', 'master^{tree}'), 시도[1].testTreeSha);
  assert.equal(시도[1].testTreeSha, 시험나무[2], '올라간 나무는 마지막에 시험한 나무 그대로');
  // 원격의 모든 자동 반영 커밋은 시험한 나무다
  for (const 줄 of git(p.w.origin, 'log', '--format=%H %T%x00%B%x1e', 'master').split('\x1e').map((x) => x.trim()).filter((x) => /Synk-Auto-Patch/.test(x))) {
    assert.ok(시험나무.includes(줄.split('\0')[0].split(' ')[1]), 줄);
  }
  const 기록 = JSON읽(path.join(p.w.적용, `${x.id}.json`));
  assert.deepEqual([기록.결과, 기록.합침], ['올림', undefined]);
  assert.doesNotMatch(답장들(p).at(-1).body.text, /합쳐져/);
});

test('r3 기둥 B-3: 트레일러 커밋이 둘이거나 승인 밖 파일이 섞이면 올림이 아니라 needs_reconciliation', async (t) => {
  const 둘올리기 = (사본, 파일들, 메시지) => { 진짜올리기([])(사본, 파일들, 메시지); write(path.join(사본, 'src', 'c.js'), 'c\n'); git(사본, 'add', '-A'); git(사본, 'commit', '-q', '-m', 메시지); git(사본, 'push', '-q', 'origin', 'HEAD:master'); return { ok: true, 출력: '[올림]' }; };
  const 섞어올리기 = (사본, 파일들, 메시지) => { write(path.join(사본, 'src', 'extra.js'), 'x\n'); git(사본, 'add', '-A'); git(사본, 'commit', '-q', '-m', 메시지); git(사본, 'push', '-q', 'origin', 'HEAD:master'); return { ok: true, 출력: '[올림]' }; };
  for (const [올리기, 코드] of [[둘올리기, 'DUPLICATE_TRAILER'], [섞어올리기, 'COMMIT_MISMATCH']]) {
    const p = 판(t, { 관련시험: 통과시험(), 올리기 });
    const x = await 승인받음(p);
    assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }], 코드);
    assert.equal(충돌까닭(p, x.id).code, 코드);
    assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.json`)));
  }
});

test('r3 GA12 · Fable P1-4: 시도는 덮어쓰지 않고 누적하고, 원격에 앞선 시도의 트레일러가 있으면 다시 올리지 않고 올림으로 복구한다', async (t) => {
  // ① 첫 시도: push는 됐지만 원격 확인이 끊김 → 알 수 없음 → needs_reconciliation(재push 없음)
  let n = 0; let p;
  const 끊고 = (사본, 파일들, 메시지) => { n += 1; 진짜올리기([])(사본, 파일들, 메시지); git(p.w.pc, 'remote', 'set-url', 'origin', path.join(p.w.d, '없는곳.git')); return { ok: true, 출력: '[올림]' }; };
  p = 판(t, { 관련시험: 통과시험(), 올리기: 끊고 });
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  assert.equal(충돌까닭(p, x.id).code, 'NEEDS_RECONCILIATION', '원격 조회 실패는 트레일러 없음이 아니라 알 수 없음');
  const 첫 = 시도기록(p, x.id);
  assert.equal(첫.attempts.length, 1);
  // ② 사람이 연결을 고치고 같은 버튼을 다시 승인 → 원격에 앞선 시도(execId)의 트레일러가 있으니 바로올리기 없이 올림으로 복구
  git(p.w.pc, 'remote', 'set-url', 'origin', p.w.origin);
  다시승인(p, x);
  const 둘 = await 처리.승인처리(p.옵());
  assert.deepEqual(둘.승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  assert.equal(n, 1, '다시 push하지 않는다');
  const 기록 = JSON읽(path.join(p.w.적용, `${x.id}.json`));
  assert.deepEqual([기록.결과, 기록.복구, 기록.execId], ['올림', true, 첫.attempts[0].execId]);
  assert.match(답장들(p).at(-1).body.text, /앞선 시도에서 이미 올라간 커밋을 확인했어요/);
  assert.equal(시도기록(p, x.id).attempts.length, 1, '복구는 새 시도를 적지 않는다');
  // ③ 첫 시도가 push 없이 실패(알 수 없음)한 뒤 다시 승인 → 트레일러가 없으니 새 시도로 올리고 시도는 둘로 쌓인다
  let k = 0;
  const q = 판(t, { 관련시험: 통과시험(), 올리기: (...a) => { k += 1; if (k === 1) return { ok: false, error: 'fatal: unable to access origin' }; return 진짜올리기([])(...a); } });
  const y = await 승인받음(q);
  assert.deepEqual((await 처리.승인처리(q.옵())).승인처리, [{ id: y.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  다시승인(q, y);
  assert.deepEqual((await 처리.승인처리(q.옵())).승인처리, [{ id: y.id, 할일: '반영', 완료: true }]);
  const 쌓임 = 시도기록(q, y.id);
  assert.equal(쌓임.attempts.length, 2);
  assert.notEqual(쌓임.attempts[0].execId, 쌓임.attempts[1].execId);
  assert.match(원격글(q.w), new RegExp(`^Synk-Auto-Patch: ${y.id} ${쌓임.attempts[1].execId}$`, 'm'), '이번 실행 execId의 트레일러');
  assert.equal(처리.전환점검({ 작업본: q.w.pc }).전체.적용, 1, '.시도.json은 반영 사건으로 세지 않는다');
});

test('r3 GA1: 「관련 시험 통과」와 일꾼 「시간 넘김」이 한 줄에 함께 나온 정상 완주는 미완주로 보지 않고, 시험판정은 요약 줄을 구조로 읽는다', () => {
  const 정상 = '  관련 시험 통과 — 3/3 · 41초 · 파일 3개(지도 run 9) · 일꾼 서버에서 시간 넘김(끝까지 못 봄) — 이 PC에서 다시 돌았다';
  assert.equal(처리.미완주인가(정상), false);
  assert.equal(처리.바로올리기('/도구', '/사본', ['a.md'], 'm', { 돌리기: () => ({ status: 0, stdout: `[올림]\n${정상}\n`, stderr: '' }) }).시험미완주, undefined);
  for (const 글 of ['  관련 시험 시간 넘김 — 끝까지 못 봄 · 900초', '  관련 시험 깨짐 — 끝까지 못 봄 · 900초', '시간 넘김 — 끝까지 못 봄 · 900초', '주의: 관련 시험이 15분 안에 끝나지 않았다(900초까지 깨진 시험 없음) — PC가 바쁜 탓으로 보고 막지 않았다']) {
    assert.equal(처리.미완주인가(글), true, 글);
  }
  assert.deepEqual(처리.시험판정({ status: 0, stdout: '관련 시험 3개(지도 없음)\n  tests/a.test.js — 글\n통과 — 3/3 · 4초\n' }), { ok: true, 완주: true, 출력: '관련 시험 3개(지도 없음)\n  tests/a.test.js — 글\n통과 — 3/3 · 4초' });
  assert.equal(처리.시험판정({ status: 0, stdout: '기록 전용 경로뿐이다 — 고를 시험 없음(CI도 records-check만 돈다)\n' }).ok, true);
  assert.equal(처리.시험판정({ status: 0, stdout: '통과 — 0/0 · 0초\n' }).ok, true);
  const 셈틀림 = 처리.시험판정({ status: 0, stdout: '통과 — 2/3 · 4초\n' });
  assert.deepEqual([셈틀림.ok, 셈틀림.완주, 셈틀림.오류], [false, true, 'TEST_FAILED'], '100% 완주 · 실패 0건이 아니면 통과가 아니다');
  const 요약없음 = 처리.시험판정({ status: 0, stdout: '관련 시험 3개\n' });
  assert.deepEqual([요약없음.ok, 요약없음.완주, 요약없음.오류], [false, false, 'TEST_INCOMPLETE UNPARSED']);
});

test('r3 GA3: 공개검사 JSON의 걸린 파일은 경로 · 파일을 모두 읽고, JSON을 못 읽으면 종료 0이어도 걸림으로 막는다', (t) => {
  const 판정 = (status, stdout) => 처리.공개검사판정({ status, stdout }, ['src/a.js', 'docs/b.md']);
  assert.deepEqual(판정(1, JSON.stringify({ 켜짐: true, 걸림: [{ 경로: 'src/a.js', 규칙: '전화' }, { 파일: 'docs/b.md' }, { 경로: '밖.js' }] })).걸린파일, ['src/a.js', 'docs/b.md']);
  for (const [status, stdout] of [[0, ''], [0, '[통과] 글'], [0, '[]'], [1, '깨진 {']]) {
    const r = 판정(status, stdout);
    assert.deepEqual([r.ok, r.오류], [false, 'PUBLIC_SCAN_BAD_OUTPUT'], `${status} ${stdout}`);
  }
  assert.deepEqual([판정(0, JSON.stringify({ 켜짐: true, 걸림: [{ 경로: 'src/a.js' }] })).ok, 판정(0, JSON.stringify({ 켜짐: true, 걸림: [] })).ok], [false, true], '종료 0이어도 걸림이 있으면 걸림');
  assert.equal(판정(null, '').일시, true);
  // 실제 래퍼: 도구가 JSON 대신 글을 내고 0으로 끝나도 통과가 아니다
  const d = tmp(t, 'ga3');
  write(path.join(d, 'tools', '공개검사.js'), 'console.log("[통과] 글만"); process.exit(0);\n');
  const r = 처리.공개검사(d, d, 'a', 'b', ['src/a.js']);
  assert.deepEqual([r.ok, r.오류], [false, 'PUBLIC_SCAN_BAD_OUTPUT']);
});

test('r3 GA4: 관련시험환경은 상속된 GIT_* · SYNK_새파일을 지우고, 새 파일이 있을 때만 SYNK_새파일을 넣는다', async (t) => {
  const 앞 = { ...process.env };
  t.after(() => { for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'SYNK_새파일']) { if (k in 앞) process.env[k] = 앞[k]; else delete process.env[k]; } });
  Object.assign(process.env, { GIT_DIR: '/x/.git', GIT_INDEX_FILE: '/x/index', GIT_WORK_TREE: '/x', GIT_COMMON_DIR: '/x/c', SYNK_새파일: '["옛.md"]' });
  const e = 처리.관련시험환경([]);
  for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'SYNK_새파일', 'NODE_TEST_CONTEXT']) assert.equal(e[k], undefined, k);
  assert.equal(e.CI, '1');
  assert.equal(처리.관련시험환경(['새.md']).SYNK_새파일, '["새.md"]');
  // 실제 자식도 오염된 값을 받지 않는다
  const d = tmp(t, 'ga4');
  write(path.join(d, 'tools', '관련시험.js'), 'console.log("G=" + (process.env.GIT_DIR || "") + " N=" + (process.env.SYNK_새파일 || "없음")); console.log("통과 — 1/1");\n');
  const r = await 처리.관련시험(d, ['a.md'], { timeout: 60000 });
  assert.match(r.출력, /G= N=없음/);
});

test('r3 GA5: 승인 뒤 관련 시험 실패는 이 PC 기록에만 가린 실패 시험 이름 1~3줄을 남기고, 텔레그램 답장에는 TEST_FAILED만 싣는다', async (t) => {
  const 출력 = `관련 시험 4개\n깨짐 — 0/4 · 3초\n  ✗ 연락 ${가짜휴대폰} 시험 (tests/a.test.js:3)\n  ✗ 둘째 (tests/b.test.js:1)\n  ✗ 셋째\n  ✗ 넷째\n`;
  const p = 판(t, { 관련시험: () => 처리.시험판정({ status: 1, stdout: 출력 }) });
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '실패(TEST_FAILED)' }]);
  const 까닭 = 충돌까닭(p, x.id);
  assert.equal(까닭.code, 'TEST_FAILED');
  assert.equal(까닭.실패시험.length, 3);
  assert.ok(!JSON.stringify(까닭).includes(가짜휴대폰), '전화번호는 가린다');
  assert.match(까닭.실패시험[1], /둘째/);
  const v = JSON읽(path.join(p.w.충돌, x.id, '검증결과.json'));
  assert.deepEqual([v.승인시험.ok, v.승인시험.오류, v.승인시험.실패시험.length], [false, 'TEST_FAILED', 3]);
  const 답 = 답장들(p).at(-1).body.text;
  assert.match(답, /까닭: TEST_FAILED/);
  assert.doesNotMatch(답, /둘째|연락|tests\//, '시험 이름은 텔레그램에 싣지 않는다');
});

test('r3 GA6: 운영 기본 작업본은 운영 사본 · 공용 작업본 실경로일 때만이다 — 연결 워크트리(스크립트 위치 포함)는 격리 state 없이 거절', (t) => {
  const d = tmp(t, 'ga6');
  const main = path.join(d, 'main');
  fs.mkdirSync(main);
  git(main, 'init', '-q', '-b', 'master');
  git(main, 'commit', '-q', '--allow-empty', '-m', 'x');
  const wt = path.join(d, 'wt');
  git(main, 'worktree', 'add', '-q', '--detach', wt);
  const 링크 = path.join(d, '링크');
  fs.symlinkSync(main, 링크, 'junction');
  const env = 바깥env({ LOCALAPPDATA: path.join(d, 'local') });
  const 아님 = () => false;
  assert.equal(처리.운영기본작업본인가(main, { 운영사본판정: 아님, 공용: main }), true);
  assert.equal(처리.운영기본작업본인가(링크, { 운영사본판정: 아님, 공용: main }), true, '정션 · 심링크는 실경로로 푼다');
  assert.equal(처리.운영기본작업본인가(wt, { 운영사본판정: 아님, 공용: main }), false, '연결 워크트리(스크립트 위치여도)는 운영 기본이 아니다');
  assert.equal(처리.운영기본작업본인가(wt, { 운영사본판정: () => true, 공용: main }), true, '운영 사본이면 운영 기본');
  assert.equal(처리.운영기본작업본인가(path.join(d, '없음'), { 운영사본판정: () => { throw new Error('판정 불가'); }, 공용: main }), false, '판정 불가는 거절');
  assert.equal(처리.저장소격리검사(wt, { env, 운영사본판정: 아님, 공용: main })?.코드, 2);
  assert.equal(처리.저장소격리검사(main, { env, 운영사본판정: 아님, 공용: main }), null);
  assert.equal(처리.저장소격리검사(wt, { env: { ...env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(d, 'ta', 'state.json') }, 운영사본판정: 아님, 공용: main }), null);
  assert.equal(처리.같은실경로(main, path.join(d, '없음')), false);
});

test('r3 Fable P2: 받기 1회당 승인 반영은 --최대(기본 3)건까지만 하고 나머지는 다음 회차로 넘긴다', async (t) => {
  const 올림 = [];
  const p = 판(t, { 관련시험: 통과시험(), 올리기: 진짜올리기(올림) });
  const xs = [1, 2, 3, 4].map((i) => 패치두기(p.w, 'origin-build', { [`src/m${i}.js`]: `const m${i} = 1;\n` }));
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증.filter((x) => x.할일 === '승인 요청').length, 4);
  for (const x of xs) 상태로(p.g, x.id, 'approved');
  assert.equal(처리.설정({ 작업본: p.w.pc }).최대, 3);
  const 한 = await 처리.승인처리(p.옵());
  assert.equal(한.승인처리.filter((x) => x.할일 === '반영').length, 3);
  assert.deepEqual(한.승인처리.filter((x) => x.할일.startsWith('다음 회차')).map((x) => x.할일), ['다음 회차(건수 상한 3)']);
  assert.equal(올림.length, 3);
  const 둘 = await 처리.승인처리(p.옵({ 최대: 1 }));
  assert.equal(둘.승인처리.filter((x) => x.할일 === '반영').length, 1);
  assert.equal(올림.length, 4);
  const 틀림 = spawnSync(process.execPath, [대기패치CLI, '--목록', '--최대', '0'], { encoding: 'utf8' });
  assert.equal(틀림.status, 1);
  assert.match(틀림.stderr, /--최대/);
});

// ── v2 검수 지적 회귀(auto-3p-t2-patch-v2-20261206 GA · GB · GC · CB · CC) ─────────

const 받기CLI = path.join(__dirname, '..', 'tools', '자동화서버', '받기.cjs');

test('v2 GB2: 다른 사본(공용 작업본 ↔ 운영 사본)의 승인 · 거절 카드는 클레임하지 않고 건너뛰고, 구버전 카드도 이 작업본에 흔적이 없으면 건너뛴다', async (t) => {
  const p = 판(t, { 관련시험: 통과시험(), 올리기: 진짜올리기([]) });
  const x = await 승인받음(p);
  assert.equal(내항목(p, x.token).meta.repoRoot, 처리.실경로(p.w.pc));
  const 남 = path.join(p.w.d, '다른사본');
  git(p.w.d, 'clone', '-q', p.w.origin, 남);
  const 건너뜀 = [{ id: x.id, 할일: '다른 사본의 카드(건너뜀)' }];
  // ① 카드의 repoRoot가 다른 작업본
  assert.deepEqual((await 처리.승인처리(p.옵({ 작업본: 남 }))).승인처리, 건너뜀);
  assert.deepEqual([내항목(p, x.token).status, 내항목(p, x.token).execId], ['approved', undefined], '클레임하지 않았다');
  assert.ok(fs.existsSync(path.join(x.dir, 'manifest.json')));
  // ② repoRoot 없는 구버전 카드 — 이 작업본에 대기본 · 적용 · 거절 · 충돌 흔적이 없으면 PENDING_PATCH_MISSING으로 마감하지 않고 건너뛴다
  const s = JSON읽(p.g.상태); delete s.items[x.token].meta.repoRoot; fs.writeFileSync(p.g.상태, JSON.stringify(s));
  assert.deepEqual((await 처리.승인처리(p.옵({ 작업본: 남 }))).승인처리, 건너뜀);
  assert.equal(내항목(p, x.token).status, 'approved');
  // ③ 구버전 카드 + 이 작업본이 운영 사본인데 공용 작업본 대기에도 같은 패치가 있으면 공용 작업본에 맡긴다
  fs.cpSync(x.dir, path.join(남, '.tmp', '자동화서버', '대기패치', x.id), { recursive: true });
  assert.deepEqual((await 처리.승인처리(p.옵({ 작업본: 남, 운영사본판정: () => true, 공용: p.w.pc }))).승인처리, 건너뜀);
  assert.equal(내항목(p, x.token).status, 'approved');
  // 원래 사본에서는 그대로 반영
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  // 거절 카드도 같다
  const y = await 승인받음(p, { 'src/c.js': 'const c = 1;\n' }, 'rejected');
  assert.deepEqual((await 처리.승인처리(p.옵({ 작업본: 남 }))).승인처리, [{ id: y.id, 할일: '다른 사본의 카드(건너뜀)' }]);
  assert.equal(내항목(p, y.token).status, 'rejected');
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: y.id, 할일: '거절 보관', 완료: true }]);
});

test('v2 GC1 · CC1: 운영 기본이 아닌 작업본은 라이브러리 입구(사전검증 · 승인처리 · 실행 · 수동거절)에서도 격리 state 없이 거절하고, 받기 후크도 받은 env로 같은 판정을 받는다', async (t) => {
  const d = tmp(t, 'gc1');
  const 별도 = path.join(d, 'repo'); fs.mkdirSync(별도);
  const env = 바깥env({ LOCALAPPDATA: path.join(d, 'local') });
  const 운영state = 액션.기본상태경로(env);
  for (const 일 of [처리.사전검증, 처리.승인처리, 처리.실행]) {
    const r = await 일({ 작업본: 별도, env, 알림: () => ({ ok: true }) });
    assert.deepEqual([r.ok, r.격리거절, r.코드], [false, true, 2], JSON.stringify(r));
    assert.match(r.까닭, /SYNK_TELEGRAM_ACTIONS_STATE/);
  }
  assert.equal((await 처리.수동거절('origin-build-20261206010101-abcdef12', { 작업본: 별도, env })).격리거절, true);
  assert.ok(!fs.existsSync(path.join(별도, '.tmp')), '잠금 · 기록을 만들지 않는다');
  assert.ok(!fs.existsSync(운영state), '운영 액션 state를 만들지 않는다');
  assert.equal((await 처리.실행({ 작업본: 별도, env, 미리보기: true })).ok, true, '미리보기는 읽기만이라 그대로');
  // 격리 state(환경 변수 · 상태파일 옵션)를 주면 돈다
  assert.equal((await 처리.사전검증({ 작업본: 별도, env: { ...env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(d, 'ta', 'state.json') } })).ok, true);
  assert.equal((await 처리.사전검증({ 작업본: 별도, env, 액션상태파일: path.join(d, 'ta2', 'state.json') })).ok, true);
  // 받기 후크(같은 프로세스)는 받기가 받은 env · 액션상태파일 · fetchImpl을 처리기에 넘긴다(CC1)
  const 받 = await 받기모듈.받기({ 작업본: 별도, 집: d, 로컬: d, 읽기: () => ({ present: false }), 알림: () => ({ ok: true }), 대기패치실행: true, 대기패치동기: true, env });
  assert.deepEqual([받.요약.대기패치.ok, 받.요약.대기패치.격리거절], [false, true], JSON.stringify(받.요약.대기패치));
  let 받은 = null;
  const fetchImpl = async () => ({ ok: true });
  await 받기모듈.받기({ 작업본: 별도, 집: d, 로컬: d, 읽기: () => ({ present: false }), 알림: () => ({ ok: true }), env, 액션상태파일: '/x/state.json', fetchImpl, 대기패치처리: async (o) => { 받은 = o; return { ok: true }; } });
  assert.deepEqual([받은.작업본, 받은.env, 받은.액션상태파일, 받은.fetchImpl], [별도, env, '/x/state.json', fetchImpl]);
  assert.ok(!fs.existsSync(운영state));
});

test('v2 GC2 · CA2: 운영 조건(시험 자리 아님)에서 후크는 작업본 · 넘긴 원래 작업본 · 호출 위치가 모두 임시 폴더 밖이고 끔 스위치가 없을 때만 켜진다', (t) => {
  const d = tmp(t, 'gc2');
  const 가짜임시 = path.join(d, 'faketmp'); const 진짜 = path.join(d, 'real', 'pc');
  fs.mkdirSync(path.join(가짜임시, 'wt'), { recursive: true }); fs.mkdirSync(진짜, { recursive: true });
  // 자식 프로세스에서 OS 임시 폴더를 가짜임시로 바꾸고, 시험 자리 표시를 뺀 운영 판정 길을 본다
  const 판정 = (작업본, 옵션 = {}, { cwd = 진짜, 더env = {} } = {}) => {
    const 코드 = `const 받기 = require(${JSON.stringify(받기CLI)}); const o = JSON.parse(process.argv[1]); console.log(JSON.stringify(받기.대기패치후크켜짐(받기.설정({ 작업본: ${JSON.stringify(작업본)} }), o)));`;
    const r = spawnSync(process.execPath, ['-e', 코드, JSON.stringify(옵션)], { encoding: 'utf8', cwd, env: 바깥env({ TMPDIR: 가짜임시, TEMP: 가짜임시, TMP: 가짜임시, ...더env }), timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout.trim().split('\n').pop());
  };
  assert.equal(판정(진짜), true, '운영 조건이면 켜진다');
  assert.equal(판정(path.join(가짜임시, 'wt')), false, '변환 뒤 작업본이 임시 폴더 아래');
  assert.equal(판정(진짜, { 작업본: path.join(가짜임시, 'wt') }), false, '공용작업본()으로 올라가기 전 원래 작업본이 임시 폴더 아래(GC2)');
  assert.equal(판정(진짜, {}, { cwd: path.join(가짜임시, 'wt') }), false, '호출 위치(process.cwd())가 임시 폴더 아래(GC2)');
  assert.equal(판정(진짜, { env: { SYNK_AUTO_STAGE_ENABLED: 'off' } }), false, '옵션.env의 끔 스위치(CC1)');
  assert.equal(판정(진짜, {}, { 더env: { SYNK_AUTO_STAGE_ENABLED: 'off' } }), false, 'process.env의 끔 스위치');
  assert.equal(판정(진짜, { env: { SYNK_AUTO_STAGE_ENABLED: 'on' } }), true, '옵션.env가 있으면 그 값을 본다');
  assert.equal(판정(path.join(가짜임시, 'wt'), { 대기패치실행: true }), true, '명시하면 켠다');
  assert.equal(판정(진짜, { 대기패치안함: true }), false);
});

test('v2 GC3: 운영 기본 후크는 대기패치처리 --실행 --저장소를 분리 자식으로 띄우고 기다리지 않는다(받기 즉시 끝남), 주입 · 대기패치동기만 기다린다', async (t) => {
  const w = 세상(t);
  const 부름 = [];
  const 가짜띄우기 = (bin, args, o) => { const x = { bin, args, o, unref: false }; 부름.push(x); return { pid: 4242, on: () => {}, unref: () => { x.unref = true; } }; };
  const env = { ...process.env, SYNK_AUTO_STAGE_ENABLED: 'on' };
  const r = await 받기모듈.받기(받기옵션(w, { 대기패치실행: true, 대기패치기동: 가짜띄우기, env, 액션상태파일: path.join(w.d, 'ta', 'state.json') }));
  assert.equal(r.코드, 0);
  const 자식로그 = path.join(w.방, '로그', '대기패치자식.log');
  assert.deepEqual(r.요약.대기패치, { ok: true, 분리: true, pid: 4242, 로그: 자식로그 });
  assert.match(읽(자식로그), /대기패치처리 기동 --저장소 /, '기동 줄을 로그에 남긴다');
  assert.equal(부름.length, 1);
  const [x] = 부름;
  assert.equal(x.bin, process.execPath);
  assert.deepEqual(x.args, [path.join(__dirname, '..', 'tools', '자동화서버', '대기패치처리.cjs'), '--실행', '--저장소', w.pc]);
  assert.deepEqual([x.o.detached, x.o.windowsHide, x.o.cwd, x.unref], [true, true, w.pc, true]);
  assert.equal(x.o.stdio[0], 'ignore');
  assert.ok(Number.isInteger(x.o.stdio[1]) && x.o.stdio[1] === x.o.stdio[2], '표준 출력 · 오류를 로그 fd로 잇는다(r2 GA6)');
  assert.equal(x.o.env.SYNK_TELEGRAM_ACTIONS_STATE, path.join(w.d, 'ta', 'state.json'), '액션 state 경로를 자식 환경으로 넘긴다');
  assert.equal(x.o.env.SYNK_AUTO_STAGE_ENABLED, 'on', '받기의 env를 넘긴다');
  assert.ok(!fs.existsSync(path.join(w.방, '대기패치.lock.sqlite')), '같은 프로세스에서 처리기를 돌리지 않았다');
  // 실제 분리 기동: 오래 도는 자식이어도 받기는 곧바로 돌아온다
  const 표 = path.join(w.d, '자식.pid');
  const 실제 = (bin, args, o) => require('node:child_process').spawn(process.execPath, ['-e', `console.error('자식 거절: 시험 원인'); require('fs').writeFileSync(${JSON.stringify(표)}, String(process.pid)); setTimeout(() => {}, 20000);`], { ...o, cwd: w.d });
  let 분리pid = null;
  try {
    const 시작 = Date.now();
    const 둘 = await 받기모듈.받기(받기옵션(w, { 대기패치실행: true, 대기패치기동: 실제 }));
    분리pid = 둘.요약.대기패치?.pid;
    assert.ok(Date.now() - 시작 < 10000, '자식을 기다리지 않는다');
    assert.equal(둘.요약.대기패치.분리, true);
    assert.ok(Number.isInteger(분리pid));
    // 자식의 표준 오류가 로그 파일에 남는다(r2 GA6) — 부모는 fd를 닫았어도 자식이 쓴다
    const 끝 = Date.now() + 10000;
    while (Date.now() < 끝 && !/자식 거절: 시험 원인/.test(읽(자식로그))) await new Promise((res) => setTimeout(res, 50));
    assert.match(읽(자식로그), /자식 거절: 시험 원인/, '자식이 기동 직후 남긴 원인이 로그에 있다');
  } finally {
    const pid = 분리pid || (() => { try { return Number(읽(표)); } catch { return 0; } })();
    if (pid) {
      try { process.kill(pid, 'SIGKILL'); } catch { /* 이미 끝남 */ }
      await 끝나길(pid, 3000);
    }
  }
  // 주입 함수 · 대기패치동기는 기다린다(기존 계약)
  let 기다림 = 0;
  const 셋 = await 받기모듈.받기(받기옵션(w, { 대기패치처리: async () => { await new Promise((res) => setTimeout(res, 50)); 기다림 += 1; return { ok: true, 사전검증: [] }; } }));
  assert.deepEqual([기다림, 셋.요약.대기패치], [1, { ok: true, 사전검증: [] }]);
});

test('v2 GB3: 대상 파일 하나라도 정규화로 스테이징 변경이 0바이트가 되어 빠지면 NO_EFFECTIVE_CHANGE로 push 전에 막는다', async (t) => {
  const p = 판(t);
  git(p.w.pc, 'config', 'core.autocrlf', 'true');
  const a = 패치두기(p.w, 'rsi-health', { 'docs/a.md': '# 문서\r\n줄1\r\n줄2\r\n', 'docs/b.md': '# 새 글\n' });
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id: a.id, 할일: '격리(NO_EFFECTIVE_CHANGE)', 알림: true }], '다른 파일(docs/b.md)은 바뀌어도 막는다');
  assert.equal(p.g.호출.length, 0);
  assert.equal(충돌까닭(p, a.id).code, 'NO_EFFECTIVE_CHANGE');
  // 스테이징 판정 자체: 빠진 파일을 알려 준다
  const 사본 = path.join(p.w.d, 'stage-gb3');
  git(p.w.d, 'clone', '-q', p.w.origin, 사본);
  git(사본, 'config', 'core.autocrlf', 'true');
  write(path.join(사본, 'docs', 'a.md'), '# 문서\r\n줄1\r\n줄2\r\n');
  write(path.join(사본, 'docs', 'b.md'), '# 새 글\n');
  const 판정 = 처리.스테이징(사본, ['docs/a.md', 'docs/b.md']);
  assert.deepEqual([판정.ok, 판정.변경있음, 판정.빠진], [true, false, ['docs/a.md']]);
  write(path.join(사본, 'docs', 'a.md'), '# 문서\r\n줄1 바뀜\r\n줄2\r\n');
  const 둘 = 처리.스테이징(사본, ['docs/a.md', 'docs/b.md']);
  assert.deepEqual([둘.변경있음, 둘.빠진], [true, []]);
});

test('v2 GB4: git apply가 줄 위치를 옮겨(offset) 걸어야 하는 패치는 APPLY_OFFSET_SHIFTED로 격리하고, 제자리 패치는 그대로 건다', async (t) => {
  const 줄들 = (...xs) => `${xs.flat().join('\n')}\n`;
  const 앞 = ['머리1', '머리2', '머리3', '머리4'];
  const 덩이 = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7'];
  const 사이 = ['사이1', '사이2', '사이3', '사이4'];
  const 뒤 = ['꼬리1', '꼬리2', '꼬리3', '꼬리4'];
  const 고친덩이 = ['b1', 'b2', 'b3', '바꿈', 'b5', 'b6', 'b7'];
  const 끼움 = Array.from({ length: 15 }, (_, i) => `끼움${i}`);
  // 같은 덩이가 두 번 있는 파일에서 아래 덩이를 고친 패치 — 그새 아래 덩이 앞에 15줄이 들어오면 git apply는 더 가까운 위 덩이를 고쳐 버린다
  const p = 판(t);
  p.w.커밋('docs/dup.md', 줄들(앞, 덩이, 사이, 덩이, 뒤));
  const x = 패치두기(p.w, 'rsi-health', { 'docs/dup.md': 줄들(앞, 덩이, 사이, 고친덩이, 뒤) });
  p.w.커밋('docs/dup.md', 줄들(앞, 덩이, 사이, 끼움, 덩이, 뒤), '아래 덩이 앞에 15줄');
  const 사본 = path.join(p.w.d, 'gb4');
  git(p.w.d, 'clone', '-q', p.w.origin, 사본);
  const 엿보기 = path.join(p.w.d, 'gb4-raw');
  git(p.w.d, 'clone', '-q', p.w.origin, 엿보기);
  assert.equal(spawnSync('git', ['-c', 'core.autocrlf=false', '-C', 엿보기, 'apply', '-'], { input: x.buf, env: git환경() }).status, 0, 'git apply는 오프셋으로 걸어 버린다');
  assert.equal(읽(path.join(엿보기, 'docs', 'dup.md')), 줄들(앞, 고친덩이, 사이, 끼움, 덩이, 뒤), '위험: 엉뚱한(위) 덩이가 고쳐진다');
  assert.equal(처리.오프셋검사(사본, x.buf), 'docs/dup.md');
  assert.equal(처리.패치걸기(사본, x.buf, ['docs/dup.md']).code, 'APPLY_BASE_MISMATCH', 'index 줄의 바탕 판이 다르면 먼저 막는다(t2-r3 GA9)');
  assert.equal(처리.패치걸기(사본, index없이(x.buf), ['docs/dup.md']).code, 'APPLY_OFFSET_SHIFTED', 'index 없는 diff는 오프셋 방어가 막는다');
  assert.equal(읽(path.join(사본, 'docs', 'dup.md')), 줄들(앞, 덩이, 사이, 끼움, 덩이, 뒤), '걸지 않았다');
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id: x.id, 할일: '격리(APPLY_BASE_MISMATCH)', 알림: true }]);
  assert.equal(충돌까닭(p, x.id).code, 'APPLY_BASE_MISMATCH');
  assert.equal(p.g.호출.length, 0, '승인 버튼 없음');
  // 한 줄만 밀려도 막는다
  const q = 판(t);
  q.w.커밋('docs/dup.md', 줄들(앞, 덩이, 뒤));
  const y = 패치두기(q.w, 'rsi-health', { 'docs/dup.md': 줄들(앞, 고친덩이, 뒤) });
  q.w.커밋('docs/dup.md', 줄들(['맨앞'], 앞, 덩이, 뒤), '위에 한 줄');
  const 한줄 = path.join(q.w.d, 'gb4-one');
  git(q.w.d, 'clone', '-q', q.w.origin, 한줄);
  assert.equal(처리.패치걸기(한줄, index없이(y.buf), ['docs/dup.md']).code, 'APPLY_OFFSET_SHIFTED');
  assert.deepEqual((await 처리.사전검증(q.옵())).사전검증, [{ id: y.id, 할일: '격리(APPLY_BASE_MISMATCH)', 알림: true }]);
  // 제자리 — 같은 파일의 다른 곳(아래)이 바뀌어도 오프셋 0이면 그대로 건다
  const r = 판(t);
  r.w.커밋('docs/dup.md', 줄들(앞, 덩이, 뒤));
  const z = 패치두기(r.w, 'rsi-health', { 'docs/dup.md': 줄들(앞, 고친덩이, 뒤) });
  r.w.커밋('docs/dup.md', 줄들(앞, 덩이, 뒤, ['맨끝']), '아래에 한 줄');
  const 제 = path.join(r.w.d, 'gb4-ok');
  git(r.w.d, 'clone', '-q', r.w.origin, 제);
  assert.equal(처리.오프셋검사(제, z.buf), null);
  assert.equal(처리.패치걸기(제, z.buf, ['docs/dup.md']).code, 'APPLY_BASE_MISMATCH', '바탕 판이 다르면 오프셋 0이어도 걸지 않는다(t2-r3 GA9)');
  assert.deepEqual(처리.패치걸기(제, index없이(z.buf), ['docs/dup.md']), { 결과: '건다', 까닭: null }, 'index 없는 diff는 오프셋 0 검증만 받는다');
  assert.equal(처리.조각읽기('@@ -1 +1 @@\n-a\n+b\n'), null, '파일 머리 없는 조각은 읽지 않는다');
});

test('v2 GB5: 거절/<id> 보존본이 온전하고 patch.diff 지문이 같을 때만 「이미 거절함」으로 대기본을 지운다', async (t) => {
  const p = 판(t);
  const 다름 = 패치두기(p.w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  write(path.join(p.w.거절, 다름.id, 'manifest.json'), JSON.stringify(다름.manifest));
  write(path.join(p.w.거절, 다름.id, 'patch.diff'), 'diff --git a/src/x.js b/src/x.js\n');
  const 반쪽 = 패치두기(p.w, 'origin-build', { 'src/d.js': 'const d = 1;\n' });
  write(path.join(p.w.거절, 반쪽.id, 'manifest.json'), JSON.stringify(반쪽.manifest));
  const 같음 = 패치두기(p.w, 'origin-build', { 'src/e.js': 'const e = 1;\n' });
  fs.cpSync(같음.dir, path.join(p.w.거절, 같음.id), { recursive: true });
  const 할일 = Object.fromEntries((await 처리.사전검증(p.옵())).사전검증.map((x) => [x.id, x.할일]));
  assert.deepEqual(할일, { [다름.id]: '승인 요청', [반쪽.id]: '승인 요청', [같음.id]: '이미 거절함' });
  assert.ok(fs.existsSync(path.join(다름.dir, 'manifest.json')) && fs.existsSync(path.join(반쪽.dir, 'manifest.json')), '다른 내용 · 불완전 보존본이면 대기본을 지우지 않는다');
  assert.ok(!fs.existsSync(같음.dir));
  assert.ok(fs.existsSync(path.join(p.w.거절, 같음.id, 'manifest.json')), '보존본은 남는다');
});

test('v2 GB6: 원격의 앞선 시도 트레일러는 이 PC 시도 기록의 patchSha256이 지금 패치와 같을 때만 복구로 인정한다', async (t) => {
  let n = 0; let p;
  const 끊고 = (사본, 파일들, 메시지) => { n += 1; 진짜올리기([])(사본, 파일들, 메시지); git(p.w.pc, 'remote', 'set-url', 'origin', path.join(p.w.d, '없는곳.git')); return { ok: true, 출력: '[올림]' }; };
  p = 판(t, { 관련시험: 통과시험(), 올리기: 끊고 });
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  const f = path.join(p.w.적용, `${x.id}.시도.json`);
  const v = JSON읽(f);
  assert.equal(v.attempts[0].patchSha256, x.manifest.patchSha256);
  v.attempts[0].patchSha256 = 'f'.repeat(64);
  fs.writeFileSync(f, JSON.stringify(v));
  git(p.w.pc, 'remote', 'set-url', 'origin', p.w.origin);
  다시승인(p, x);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  assert.equal(충돌까닭(p, x.id).code, 'COMMIT_MISMATCH');
  assert.equal(n, 1, '다시 올리지 않는다');
  assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.json`)), '복구로 세지 않는다');
  // 시도 기록이 아예 없어도 복구로 인정하지 않는다
  fs.rmSync(f);
  다시승인(p, x);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  assert.equal(충돌까닭(p, x.id).code, 'COMMIT_MISMATCH');
  assert.equal(n, 1);
});

test('v2 CB1: 올린 뒤 사본 치우기가 Windows EBUSY · EPERM으로 실패해도 이미 성공한 올림을 예외로 덮지 않는다', async (t) => {
  const 실패 = [];
  const p = 판(t, {
    관련시험: 통과시험(), 올리기: 진짜올리기([]),
    사본치우기: (c, 사본) => { 처리.사본치우기(c, 사본); if (사본.endsWith('.올림')) { 실패.push(사본); throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }); } },
  });
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
  assert.equal(실패.length, 1);
  assert.equal(JSON읽(path.join(p.w.적용, `${x.id}.json`)).결과, '올림');
  assert.equal(내항목(p, x.token).status, 'done');
  assert.equal(원격파일(p.w, 'src/b.js'), 'const b = 1;\n');
  const 경고 = { 경고들: [] };
  assert.equal(처리.안전치우기({ ...경고, 사본치우기: () => { throw Object.assign(new Error('x'), { code: 'EPERM' }); } }, path.join(os.tmpdir(), '없는사본')), false);
  assert.deepEqual(경고.경고들, ['CLEANUP_FAILED EPERM 없는사본'], '경고만 남긴다');
});

test('v2 CB2: .git 지문은 보안 · 실행 · 줄끝 설정만 본다 — 다른 세션의 worktree add · branch 설정은 막지 않고, filter · sshCommand 변경은 막는다', async (t) => {
  let w;
  const p = 판(t, {
    관련시험: () => { git(w.pc, 'config', 'branch.옆가지.remote', 'origin'); git(w.pc, 'worktree', 'add', '-q', '--detach', path.join(w.d, '옆세션')); return { ok: true, 완주: true }; },
    올리기: 진짜올리기([]),
  });
  w = p.w;
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '반영', 완료: true }], '다른 세션의 git worktree add · git switch 흔적은 오탐하지 않는다');
  for (const [k, v] of [['filter.몰래.clean', 'cat'], ['core.sshCommand', 'ssh -o ProxyCommand=x'], ['core.autocrlf', 'true']]) {
    let n = 0; let q;
    q = 판(t, { 관련시험: () => { git(q.w.pc, 'config', k, v); return { ok: true, 완주: true }; }, 올리기: () => { n += 1; return { ok: true }; } });
    const y = await 승인받음(q);
    assert.deepEqual((await 처리.승인처리(q.옵())).승인처리, [{ id: y.id, 할일: '실패(GIT_CONFIG_TAMPERED)' }], k);
    assert.equal(n, 0, k);
  }
  const 앞 = 처리.git설정지문({ 작업본: p.w.pc });
  git(p.w.pc, 'config', 'branch.또.merge', 'refs/heads/또');
  assert.equal(처리.git설정지문({ 작업본: p.w.pc }), 앞);
  git(p.w.pc, 'config', 'core.hooksPath', path.join(p.w.d, 'hooks'));
  assert.notEqual(처리.git설정지문({ 작업본: p.w.pc }), 앞);
});

test('v2 CB3: 파일을 지우는 패치(index <옛>..0000000)는 HEAD에 그 경로가 이미 없으면 「이미」로 본다', (t) => {
  const w = 세상(t);
  const s = path.join(w.d, 'del-src');
  git(w.d, 'clone', '-q', w.origin, s);
  git(s, 'rm', '-q', 'src/a.js');
  const buf = spawnSync('git', ['-C', s, 'diff', '--cached', '--binary', '--full-index', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD'], { windowsHide: true, env: git환경() }).stdout;
  assert.match(buf.toString('utf8'), /^index [0-9a-f]{40}\.\.0{40}$/m);
  const 지운 = path.join(w.d, 'del-done');
  git(w.d, 'clone', '-q', w.origin, 지운);
  git(지운, 'rm', '-q', 'src/a.js'); git(지운, 'commit', '-q', '-m', '이미 지움');
  assert.deepEqual(처리.패치걸기(지운, buf, ['src/a.js']), { 결과: '이미', 까닭: null });
  const 남음 = path.join(w.d, 'del-todo');
  git(w.d, 'clone', '-q', w.origin, 남음);
  assert.deepEqual(처리.패치걸기(남음, buf, ['src/a.js']), { 결과: '건다', 까닭: null });
  // 다른 내용의 파일이 그 자리에 있으면 「이미」가 아니다
  const 다른 = path.join(w.d, 'del-other');
  git(w.d, 'clone', '-q', w.origin, 다른);
  write(path.join(다른, 'src', 'a.js'), 'const a = 9;\n'); git(다른, 'commit', '-q', '-am', '다른 내용');
  assert.equal(처리.패치걸기(다른, buf, ['src/a.js']).결과, '충돌');
});

test('v2 CB5 · GB8: 전환점검은 미해결 대기 · 검증 실패가 있거나 최근 24시간 흔적 없이 6일 전 1건뿐이면 끄기 준비로 보지 않는다', (t) => {
  const w = 세상(t);
  const 지금 = Date.now();
  const 시각 = (h) => new Date(지금 - h * 3600e3).toISOString();
  const id = (job, n) => `${job}-2026120601000${n}-0000000${n}`;
  write(path.join(w.적용, `${id('origin-plan', 1)}.json`), JSON.stringify({ id: id('origin-plan', 1), 결과: '올림', at: 시각(24 * 6) }));
  write(path.join(w.적용, `${id('origin-build', 1)}.json`), JSON.stringify({ id: id('origin-build', 1), 결과: '올림', at: 시각(2) }));
  write(path.join(w.대기, id('origin-build', 2), 'manifest.json'), JSON.stringify({ jobId: 'origin-build', createdAt: 시각(1) }));
  write(path.join(w.대기, id('origin-build', 2), '검증결과.json'), JSON.stringify({ ok: false }));
  write(path.join(w.적용, `${id('origin-chief', 1)}.json`), JSON.stringify({ id: id('origin-chief', 1), 결과: '올림', at: 시각(3) }));
  const 줄 = Object.fromEntries(처리.전환점검({ 작업본: w.pc, 지금 }).표.map((x) => [x.작업, x]));
  assert.deepEqual([줄['origin-plan'].적용7일, 줄['origin-plan'].끄기준비, 줄['origin-plan'].경고], [1, false, '최근 24시간 서버 반영·동기화 흔적 없음']);
  assert.match(줄['origin-plan'].판단, /최근 24시간 서버 반영·동기화 흔적 없음/);
  assert.deepEqual([줄['origin-build'].대기, 줄['origin-build'].검증실패, 줄['origin-build'].끄기준비], [1, 1, false]);
  assert.match(줄['origin-build'].판단, /미해결 대기 1건\(검증 실패 1건\)/);
  assert.deepEqual([줄['origin-chief'].끄기준비, 줄['origin-chief'].경고], [true, undefined]);
});

test('v2 GC5 · CC3: 막힘알리기는 까닭.json의 code만 정형 코드로 쓰고, 옛 자유 문구는 알려진 코드만 꺼낸다(한글 「검사에서 막힘: PATCH_ID」 포함)', async (t) => {
  const 코드 = 받기모듈.막힘코드;
  assert.equal(코드({ code: 'APPLY_CONFLICT', 까닭: 'AKIAIOSFODNN7EXAMPLE 비밀' }), 'APPLY_CONFLICT');
  assert.equal(코드({ 까닭: '검사에서 막힘: PATCH_ID: 폴더 이름과 다르다' }), 'PATCH_ID');
  assert.equal(코드({ 까닭: '검사에서 막힘: UNKNOWN_MODE x' }), 'UNKNOWN_MODE');
  assert.equal(코드({ 까닭: 'PUSH_FAILED unable to access (연속 3번)' }), 'PUSH_FAILED');
  assert.equal(코드({ 까닭: 'AKIAIOSFODNN7EXAMPLE 비밀' }), '검사에서 막힘', '자유 문구 앞머리의 대문자 낱말(키 조각)은 싣지 않는다');
  assert.equal(코드({ 까닭: 'SECRET_TOKEN_VALUE 비밀' }), '검사에서 막힘');
  assert.equal(코드({ code: '소문자 code', 까닭: 'FETCH_FAILED (연속 3번)' }), 'FETCH_FAILED');
  assert.equal(코드({}), '까닭 모름');
  // E2E: 옛 한글 까닭 · 키 조각 까닭
  const d = tmp(t, 'gc5');
  const 충 = path.join(d, '.tmp', '자동화서버', '충돌');
  write(path.join(충, 'tip-judge-20261206010101-abcdef12', 'manifest.json'), '{}');
  write(path.join(충, 'tip-judge-20261206010101-abcdef12', '까닭.json'), JSON.stringify({ 까닭: '검사에서 막힘: PATCH_ID: 폴더 이름과 다르다' }));
  write(path.join(충, 'tip-judge-20261206010102-abcdef13', 'manifest.json'), '{}');
  write(path.join(충, 'tip-judge-20261206010102-abcdef13', '까닭.json'), JSON.stringify({ 까닭: 'AKIAIOSFODNN7EXAMPLE 비밀조각' }));
  const 보낸 = [];
  const r = await 받기모듈.받기({ 작업본: d, 집: d, 로컬: d, 읽기: () => ({ present: false }), 알림: (x) => { 보낸.push(x); return { ok: true }; }, 대기패치안함: true });
  assert.equal(r.요약.경보, 2);
  assert.match(보낸[0], /까닭: PATCH_ID\n/);
  assert.match(보낸[1], /까닭: 검사에서 막힘\n/);
  assert.ok(!보낸.join('\n').includes('AKIA') && !/비밀조각/.test(보낸.join('\n')));
});

test('v2 GC6: --패치보기는 검증결과.json의 문법 · 공개 · 시험(승인 뒤 시험 포함) 실패 내역을 함께 보인다', async (t) => {
  const p = 판(t, { 공개검사: () => ({ ok: false, 걸림수: 2, 걸린파일: ['src/bad.js', '밖.js'], 오류: '원문' }) });
  const { id } = 패치두기(p.w, 'origin-build', { 'src/bad.js': 'const = ;\n' });
  await 처리.사전검증(p.옵());
  const f = path.join(p.w.대기, id, '검증결과.json');
  const v = JSON읽(f);
  v.승인시험 = { ok: false, 완주: true, 오류: 'TEST_FAILED', 실패시험: ['둘째 (tests/b.test.js:1)'] };
  fs.writeFileSync(f, JSON.stringify(v));
  const 글 = await 받기모듈.패치보기(id, { 작업본: p.w.pc });
  assert.match(글, /^검증: 실패/m);
  assert.match(글, /문법 실패: src\/bad\.js:1 \(SyntaxError\)/);
  assert.match(글, /공개 검사 걸림 2건 \(PUBLIC_SCAN_FAILED\): src\/bad\.js$/m);
  assert.match(글, /승인 뒤 관련 시험 실패 \(TEST_FAILED\): 둘째 \(tests\/b\.test\.js:1\)/);
  assert.doesNotMatch(글, /밖\.js|원문/);
  // CLI도 같은 줄을 낸다(받기.cjs --패치보기는 공용 작업본을 보므로 함수로 본다) — 검증결과가 없으면 줄을 더하지 않는다
  assert.deepEqual(받기모듈.검증결과줄(null), []);
});

// ── v2-r2 검수 지적 회귀(auto-3p-t2-patch-v2-20261206-r2 GA1~GA12) ─────────────────

test('v2-r2 GA1: 기본 CAS 길은 push 직전 최종 커밋(beforeHead..commitSha)을 공개 검사로 다시 보고, 걸리면 올리지 않는다(일시 오류는 미룸)', async (t) => {
  for (const [이름, 뒤판정, 기대할일] of [
    ['걸림', { ok: false, 걸림수: 1, 오류: 'PUBLIC_SCAN_FAILED' }, '실패(PUBLIC_SCAN_FAILED)'],
    ['일시', { ok: false, 일시: true, 오류: 'PUBLIC_SCAN_TIMEOUT' }, '미룸(1/3)'],
  ]) {
    const 부름 = [];
    const p = 판(t, { 관련시험: 통과시험(), 올리기: undefined, 공개검사: (사본, 바탕, 머리, 파일들) => { 부름.push({ 바탕, 머리, 파일들 }); return 부름.length === 1 ? { ok: true, 걸림수: 0 } : 뒤판정; } });
    const x = await 승인받음(p);
    const 앞머리 = git(p.w.origin, 'rev-parse', 'master');
    const r = await 처리.승인처리(p.옵());
    assert.deepEqual(r.승인처리, [{ id: x.id, 할일: 기대할일 }], `${이름} ${JSON.stringify(r)}`);
    assert.equal(부름.length, 2, `${이름}: 사전검증 1회 + push 직전 1회`);
    assert.equal(부름[1].바탕, 앞머리, '바탕은 beforeHead');
    assert.equal(git(p.w.pc, 'rev-parse', `${부름[1].머리}^`), 앞머리, '검사한 머리는 올릴 그 커밋(beforeHead의 자식)');
    assert.deepEqual(부름[1].파일들, ['src/b.js']);
    assert.equal(git(p.w.origin, 'rev-parse', 'master'), 앞머리, `${이름}: 아무것도 올라가지 않았다`);
    assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.시도.json`)), `${이름}: push 전이라 시도 기록도 없다`);
    if (이름 === '걸림') assert.equal(충돌까닭(p, x.id).code, 'PUBLIC_SCAN_FAILED');
    else assert.ok(fs.existsSync(path.join(x.dir, 'manifest.json')), '일시 오류면 대기본을 남긴다');
  }
});

test('v2-r2 GA2: CAS푸시는 --force-with-lease=refs/heads/master:<beforeHead>로 원격이 정확히 beforeHead일 때만 올린다 — 조상으로 되돌려진 원격도 거절', (t) => {
  const w = 세상(t);
  const 씨앗 = git(w.origin, 'rev-parse', 'master');
  w.커밋('docs/a.md', '# 문서\n줄1\n줄2\n더함\n', '앞선 사람 커밋');
  const beforeHead = git(w.origin, 'rev-parse', 'master');
  const 사본 = path.join(w.d, 'ga2');
  git(w.d, 'clone', '-q', w.origin, 사본);
  write(path.join(사본, 'src', 'b.js'), 'const b = 2;\n');
  git(사본, 'add', '--', 'src/b.js');
  const 나무 = git(사본, 'write-tree');
  const 커밋 = 처리.CAS커밋(사본, 'feat: ga2\n', { beforeHead, testTreeSha: 나무 });
  assert.equal(커밋.ok, true);
  assert.deepEqual(처리.CAS푸시(사본, 커밋.commitSha), { ok: false, CAS: true, error: 'CAS_ARGS' }, 'beforeHead 없이는 push하지 않는다');
  assert.equal(처리.CAS푸시(사본, 커밋.commitSha, { beforeHead: 씨앗 }).error.startsWith('CAS_ARGS'), true, '부모가 beforeHead가 아니면 push하지 않는다');
  // 원격이 beforeHead의 조상(씨앗)으로 되돌려졌다 — 일반 push라면 씨앗→commitSha fast-forward로 올라가 버린다
  git(w.origin, 'update-ref', 'refs/heads/master', 씨앗);
  const 거절 = 처리.CAS푸시(사본, 커밋.commitSha, { beforeHead });
  assert.deepEqual([거절.ok, 거절.원격움직임], [false, true], JSON.stringify(거절));
  assert.equal(git(w.origin, 'rev-parse', 'master'), 씨앗, '되돌려진 원격에 올리지 않았다');
  // 원격이 앞으로 움직였다
  git(w.origin, 'update-ref', 'refs/heads/master', beforeHead);
  w.커밋('docs/a.md', '# 문서\n줄1\n줄2\n더함\n또\n', '다른 세션');
  const 앞 = git(w.origin, 'rev-parse', 'master');
  const 둘 = 처리.CAS푸시(사본, 커밋.commitSha, { beforeHead });
  assert.deepEqual([둘.ok, 둘.원격움직임], [false, true]);
  assert.equal(git(w.origin, 'rev-parse', 'master'), 앞);
  // 정확히 beforeHead일 때만 올라간다
  git(w.origin, 'update-ref', 'refs/heads/master', beforeHead);
  const 셋 = 처리.CAS푸시(사본, 커밋.commitSha, { beforeHead });
  assert.equal(셋.ok, true, JSON.stringify(셋));
  assert.equal(git(w.origin, 'rev-parse', 'master'), 커밋.commitSha);
});

test('v2-r2 GA3: .git 지문은 같은 열쇠 여러 줄(remote.origin.pushurl · url.*.insteadOf)의 순서가 바뀌어도 달라진다', (t) => {
  const w = 세상(t);
  git(w.pc, 'config', '--add', 'remote.origin.pushurl', 'https://a.example.invalid/x.git');
  git(w.pc, 'config', '--add', 'remote.origin.pushurl', 'https://b.example.invalid/x.git');
  const 앞 = 처리.git설정지문({ 작업본: w.pc });
  assert.ok(앞);
  assert.equal(처리.git설정지문({ 작업본: w.pc }), 앞, '그대로면 같다');
  git(w.pc, 'config', '--unset-all', 'remote.origin.pushurl');
  git(w.pc, 'config', '--add', 'remote.origin.pushurl', 'https://b.example.invalid/x.git');
  git(w.pc, 'config', '--add', 'remote.origin.pushurl', 'https://a.example.invalid/x.git');
  assert.notEqual(처리.git설정지문({ 작업본: w.pc }), 앞, '순서만 바뀌어도 감지한다(첫 pushurl이 실제 push 대상)');
});

test('v2-r2 GA4 · GA5 · GA6: 분리 자식은 대기패치옵션.env(끔 스위치) · 액션상태파일을 합친 env, 절대 작업본 경로, 로그 파일 fd로 기동한다', (t) => {
  const w = 세상(t);
  const 부름 = [];
  const 가짜 = (bin, args, o) => { 부름.push({ bin, args, o }); return { pid: 77, on: () => {}, unref: () => {} }; };
  const 옵 = { env: { 바깥: '1', SYNK_AUTO_STAGE_ENABLED: 'on' }, 액션상태파일: '/b/state.json', 대기패치옵션: { env: { SYNK_AUTO_STAGE_ENABLED: 'off', 격리: '예' }, 액션상태파일: '/a/state.json' }, 대기패치기동: 가짜 };
  // GA5: 상대 경로 작업본도 절대 경로로 넘긴다
  const 상대 = path.relative(process.cwd(), w.pc);
  const c = 받기모듈.설정({ 작업본: 상대 });
  const r = 받기모듈.대기패치기동(c, 옵);
  assert.equal(r.ok, true);
  const [x] = 부름;
  assert.equal(x.o.env.SYNK_AUTO_STAGE_ENABLED, 'off', 'GA4: 대기패치옵션.env의 끔 스위치가 자식에 간다');
  assert.equal(x.o.env.격리, '예');
  assert.equal(x.o.env.바깥, undefined, 't2-r3 GA7: 대기패치옵션.env가 있으면 동기 호출처럼 바깥 옵션.env와 섞지 않는다');
  assert.deepEqual(x.o.env, { SYNK_AUTO_STAGE_ENABLED: 'off', 격리: '예', SYNK_TELEGRAM_ACTIONS_STATE: '/a/state.json' });
  assert.equal(x.o.env.SYNK_TELEGRAM_ACTIONS_STATE, '/a/state.json', 'GA4: 대기패치옵션.액션상태파일이 우선한다(동기 길과 같다)');
  assert.ok(path.isAbsolute(x.args[3]) && path.isAbsolute(x.o.cwd), 'GA5: 절대 경로');
  assert.deepEqual([x.args[2], x.args[3], x.o.cwd], ['--저장소', path.resolve(상대), path.resolve(상대)]);
  // GA6: 로그 fd로 잇고 부모는 닫았다
  assert.equal(x.o.stdio[0], 'ignore');
  assert.ok(Number.isInteger(x.o.stdio[1]));
  assert.throws(() => fs.fstatSync(x.o.stdio[1]), /EBADF/, '부모는 fd를 닫았다');
  assert.equal(r.로그, path.join(path.resolve(상대), '.tmp', '자동화서버', '로그', '대기패치자식.log'));
  assert.match(읽(r.로그), /대기패치처리 기동 --저장소 /);
  // 대기패치옵션만 있어도 상태 경로가 간다, 둘 다 없으면 넣지 않는다
  부름.length = 0;
  받기모듈.대기패치기동(c, { env: {}, 대기패치옵션: { 액션상태파일: '/c/state.json' }, 대기패치기동: 가짜 });
  assert.equal(부름[0].o.env.SYNK_TELEGRAM_ACTIONS_STATE, '/c/state.json');
  // 로그를 열 수 없으면 'ignore'로 물러선다
  const 파일 = write(path.join(w.d, '막힌'), 'x');
  부름.length = 0;
  const 못연 = 받기모듈.대기패치기동({ ...c, 자리: { ...c.자리, 로그: path.join(파일, '로그') } }, { env: {}, 대기패치기동: 가짜 });
  assert.deepEqual([못연.ok, 못연.로그, 부름[0].o.stdio], [true, undefined, 'ignore']);
  // 후크 판정도 대기패치옵션.env의 끔 스위치를 본다
  assert.equal(받기모듈.대기패치후크켜짐(c, { 대기패치실행: true, 대기패치옵션: { env: { SYNK_AUTO_STAGE_ENABLED: 'off' } } }), false);
});

test('v2-r2 GA7 · GA8: git환경()은 GIT_* 전체(대소문자 무관)를 지우고 전역 · 시스템 설정을 막으며, git() 헬퍼는 임시 폴더 밖 저장소에 쓰지 않는다', (t) => {
  const 넣을 = { GIT_CONFIG_PARAMETERS: "'synk.test=evil'", GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'synk.test', GIT_CONFIG_VALUE_0: 'evil', git_dir: '/nowhere', GIT_CONFIG_GLOBAL: '/nowhere/gitconfig' };
  const 옛 = Object.fromEntries(Object.keys(넣을).map((k) => [k, process.env[k]]));
  t.after(() => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  Object.assign(process.env, 넣을);
  const e = git환경();
  assert.deepEqual(Object.keys(e).filter((k) => /^git_/i.test(k)).sort(), ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_TERMINAL_PROMPT']);
  assert.deepEqual([e.GIT_CONFIG_NOSYSTEM, e.GIT_CONFIG_GLOBAL, e.GIT_TERMINAL_PROMPT], ['1', path.join(os.tmpdir(), 'synk-stage-no-global-config'), '0']);
  const w = 세상(t);
  const r = spawnSync('git', ['-C', w.pc, 'config', '--get', 'synk.test'], { encoding: 'utf8', env: git환경() });
  assert.equal(r.status, 1, '주입한 GIT_CONFIG_* 설정이 들어가지 않는다');
  // 소스 체크아웃이 임시 폴더 밖이면 그 경로로, 저장소 자체가 임시 폴더 아래면 명시한 임시 폴더 바깥 경로(드라이브 뿌리)로 거절을 본다(t2-r3 GA5)
  const 소스 = path.join(__dirname, '..');
  const 밖 = 임시안인가(소스) ? path.parse(os.tmpdir()).root : 소스;
  assert.ok(!임시안인가(밖), 밖);
  assert.throws(() => git(밖, 'add', '--dry-run', 'AGENTS.md'), /임시 폴더 밖 저장소/, '임시 폴더 밖 저장소에는 add하지 않는다');
  assert.equal(git(w.pc, 'status', '--porcelain'), '');
});

test('v2-r2 GA9: repoRoot 없는 구버전 카드는 이 작업본 대기에 없고 다른 운영 경로 대기에 있으면, 이 작업본에 옛 충돌 기록이 있어도 클레임하지 않는다', async (t) => {
  const p = 판(t, { 관련시험: 통과시험(), 올리기: 진짜올리기([]) });
  const x = await 승인받음(p);
  const s = JSON읽(p.g.상태); delete s.items[x.token].meta.repoRoot; fs.writeFileSync(p.g.상태, JSON.stringify(s));
  const 남 = path.join(p.w.d, '운영사본');
  git(p.w.d, 'clone', '-q', p.w.origin, 남);
  // 이 작업본(운영 사본 흉내)에 과거 충돌/<id> 기록이 있다
  fs.cpSync(x.dir, path.join(남, '.tmp', '자동화서버', '충돌', x.id), { recursive: true });
  const 건너뜀 = [{ id: x.id, 할일: '다른 사본의 카드(건너뜀)' }];
  assert.deepEqual((await 처리.승인처리(p.옵({ 작업본: 남, 공용: p.w.pc, 운영사본경로: null }))).승인처리, 건너뜀, '공용 작업본 대기에 있으면 맡긴다');
  assert.deepEqual([내항목(p, x.token).status, 내항목(p, x.token).execId], ['approved', undefined], '클레임하지 않았다');
  // 반대 방향 — 이 작업본이 공용이고 운영 사본 대기에 그 패치가 있다
  assert.deepEqual((await 처리.승인처리(p.옵({ 작업본: 남, 공용: 남, 운영사본경로: p.w.pc }))).승인처리, 건너뜀, '운영 사본 대기에 있으면 맡긴다');
  assert.equal(내항목(p, x.token).status, 'approved');
  assert.equal(처리.내카드인가(처리.설정({ 작업본: 남, 공용: 남, 운영사본경로: null }), { refId: x.id }), true, '어느 대기에도 없으면 이 작업본 흔적으로 정한다');
  // 대기본을 가진 원래 사본은 그대로 반영
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '반영', 완료: true }]);
});

test('v2-r2 GA10: git apply가 파일 끝 같은 줄 구간에서 12줄 옮겨 거는 패치는 --verbose 알림 · 건 뒤 제자리 대조로 APPLY_OFFSET_SHIFTED', async (t) => {
  const 줄들 = (...xs) => `${xs.flat().join('\n')}\n`;
  const 머리 = ['a', 'b', 'c', 'd'];
  const z = (n) => Array.from({ length: n }, () => 'z');
  const p = 판(t);
  p.w.커밋('docs/end.md', 줄들(머리, z(3)));
  // 파일 끝에 한 줄 더하는 패치(뒤 문맥 0 — git은 파일 끝에 맞추려 한다)
  const x = 패치두기(p.w, 'rsi-health', { 'docs/end.md': 줄들(머리, z(3), ['새줄']) });
  p.w.커밋('docs/end.md', 줄들(머리, z(15)), '끝에 같은 줄 12개');
  const 사본 = path.join(p.w.d, 'ga10');
  git(p.w.d, 'clone', '-q', p.w.origin, 사본);
  assert.equal(처리.오프셋검사(사본, x.buf), null, '옛 오프셋 검사는 oldStart 줄이 같아 통과시킨다(구멍)');
  const 말 = spawnSync('git', ['-c', 'core.autocrlf=false', '-C', 사본, 'apply', '--check', '--verbose', '-'], { input: x.buf, encoding: 'utf8', env: git환경() });
  assert.equal(말.status, 0, 'git apply는 걸 수 있다고 한다');
  assert.match(말.stderr, /Hunk #1 succeeded at \d+ \(offset 12 lines\)/);
  assert.equal(처리.오프셋알림인가(말.stderr), true);
  assert.equal(처리.오프셋알림인가('Checking patch docs/offset-fuzz.md...\nApplied patch docs/offset-fuzz.md cleanly.'), false, '파일 이름의 낱말은 알림이 아니다');
  // ① --verbose 알림으로 막는다
  assert.equal(처리.패치걸기(사본, x.buf, ['docs/end.md']).code, 'APPLY_BASE_MISMATCH', '바탕 판 대조가 먼저 막는다(t2-r3 GA9)');
  const 걸 = 처리.패치걸기(사본, index없이(x.buf), ['docs/end.md']);
  assert.equal(걸.code, 'APPLY_OFFSET_SHIFTED', JSON.stringify(걸));
  assert.equal(읽(path.join(사본, 'docs', 'end.md')), 줄들(머리, z(15)), '걸지 않았다');
  // ② 건 뒤 제자리 대조도 따로 막는다(git이 알리지 않더라도)
  const 기대 = 처리.제자리기대(사본, x.buf);
  assert.equal(기대['docs/end.md'].기대, 줄들(머리, z(3), ['새줄'], z(12)), '제자리(7줄 뒤)에 넣은 결과');
  assert.deepEqual(기대['docs/end.md'].변경, [{ 옛시작: 7, 옛수: 0 }]);
  assert.equal(spawnSync('git', ['-c', 'core.autocrlf=false', '-C', 사본, 'apply', '-'], { input: x.buf, env: git환경() }).status, 0);
  assert.equal(읽(path.join(사본, 'docs', 'end.md')), 줄들(머리, z(15), ['새줄']), 'git은 12줄 아래 파일 끝에 걸었다');
  assert.equal(처리.제자리확인(사본, 기대, ['docs/end.md']), 'docs/end.md');
  // 사전검증 전체 길
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id: x.id, 할일: '격리(APPLY_BASE_MISMATCH)', 알림: true }]);
  assert.equal(충돌까닭(p, x.id).code, 'APPLY_BASE_MISMATCH');
  assert.equal(p.g.호출.length, 0, '승인 버튼 없음');
  // 제자리 패치(바꿈 · 지움 · 새 파일 · 끝 줄바꿈 없음)는 제자리 대조를 통과한다
  const q = 판(t);
  q.w.커밋('docs/end.md', 줄들(머리, z(3)));
  const 제 = path.join(q.w.d, 'ga10-ok');
  git(q.w.d, 'clone', '-q', q.w.origin, 제);
  const y = 패치두기(q.w, 'rsi-health', { 'docs/end.md': `${줄들(['a', 'B'], ['d'], z(3), ['새줄'])}끝`, 'docs/new.md': '새 파일\n' });
  const 기대2 = 처리.제자리기대(제, y.buf);
  assert.deepEqual(처리.패치걸기(제, y.buf, ['docs/end.md', 'docs/new.md']), { 결과: '건다', 까닭: null });
  assert.equal(읽(path.join(제, 'docs', 'end.md')), `${줄들(['a', 'B'], ['d'], z(3), ['새줄'])}끝`);
  assert.equal(처리.제자리확인(제, 기대2, ['docs/end.md', 'docs/new.md']), null);
});

test('v2-r2 GA11: 시도에 patchSha256이 없는 구버전 시도는 파일 머리의 지문을 빌리지 않는다 — 다른 지문 시도가 더해진 뒤 옛 시도를 복구로 오판하지 않는다', async (t) => {
  const 방 = tmp(t, 'ga11');
  const c = { 자리: { 적용: 방 } };
  const id = 'origin-build-20261206010101-abcdef12';
  const B = 'b'.repeat(64);
  write(path.join(방, `${id}.시도.json`), JSON.stringify({ id, patchSha256: B, attempts: [{ execId: 'A' }, { execId: 'B', patchSha256: B }] }));
  assert.equal(처리.시도지문(c, id, { execId: 'A' }), null, '옛 시도 A는 지문 없음');
  assert.equal(처리.시도지문(c, id, { execId: 'B', patchSha256: B }), B);
  assert.equal(처리.시도지문(c, id, { execId: 'C', patchSha256: '' }), null);
  // 전체 길: 앞선 시도의 트레일러 커밋이 원격에 있어도 그 시도 기록에 지문이 없으면 복구로 세지 않는다
  let n = 0; let p;
  const 끊고 = (사본, 파일들, 메시지) => { n += 1; 진짜올리기([])(사본, 파일들, 메시지); git(p.w.pc, 'remote', 'set-url', 'origin', path.join(p.w.d, '없는곳.git')); return { ok: true, 출력: '[올림]' }; };
  p = 판(t, { 관련시험: 통과시험(), 올리기: 끊고 });
  const x = await 승인받음(p);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  const f = path.join(p.w.적용, `${x.id}.시도.json`);
  const v = JSON읽(f);
  assert.equal(v.patchSha256, x.manifest.patchSha256, '파일 머리는 지금 패치 지문');
  delete v.attempts[0].patchSha256; // 구버전 시도
  fs.writeFileSync(f, JSON.stringify(v));
  git(p.w.pc, 'remote', 'set-url', 'origin', p.w.origin);
  다시승인(p, x);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '확인 필요(needs_reconciliation)', 완료: true }]);
  assert.equal(충돌까닭(p, x.id).code, 'COMMIT_MISMATCH');
  assert.equal(n, 1, '다시 올리지 않는다');
  assert.ok(!fs.existsSync(path.join(p.w.적용, `${x.id}.json`)), '복구로 세지 않는다');
});

test('v2-r2 GA12: 임시 연결 워크트리의 받기.cjs를 임시 폴더 밖에서(옵션.작업본 없이) 실행해도 기본 후크가 켜지지 않는다', (t) => {
  const d = tmp(t, 'ga12');
  const 진짜 = path.join(d, 'real', 'pc'); fs.mkdirSync(진짜, { recursive: true });
  const 저장소뿌리 = path.join(__dirname, '..');
  // 스크립트(받기.cjs)가 놓인 저장소 뿌리를 OS 임시 폴더로 보게 해 「임시 연결 워크트리의 스크립트」를 흉내 낸다. 작업본 · 호출 위치는 그 밖이다
  const 판정 = (임시, 셋째 = null) => {
    const 코드 = `const 받기 = require(${JSON.stringify(받기CLI)}); console.log(JSON.stringify(받기.대기패치후크켜짐(받기.설정({ 작업본: ${JSON.stringify(진짜)} }), {}${셋째 ? `, ${JSON.stringify(셋째)}` : ''})));`;
    const r = spawnSync(process.execPath, ['-e', 코드], { encoding: 'utf8', cwd: 진짜, env: 바깥env({ TMPDIR: 임시, TEMP: 임시, TMP: 임시 }), timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout.trim().split('\n').pop());
  };
  const 밖임시 = path.join(d, 'faketmp'); fs.mkdirSync(밖임시);
  assert.equal(판정(밖임시), true, '대조: 스크립트도 작업본도 임시 밖이면 켜진다');
  assert.equal(판정(저장소뿌리), false, '스크립트 자리(__dirname)가 임시 폴더 아래면 켜지지 않는다');
  assert.equal(판정(저장소뿌리, { 스크립트자리: 진짜 }), true, '꺼진 까닭이 스크립트 자리임을 확인');
});

// ── auto-3p-t2-patch-v2-20261206-r3 회귀(GA1 ~ GA9 · bus GB1) ─────────────────────────────

test('t2-r3 bus GB1: 무음 경보는 공용 무음경보판정이 돌려준 발송 환경(판정.env)으로만 텔레그램보내기 자식을 띄운다', (t) => {
  const 부름 = [];
  const 돌리기 = (bin, args, o) => { 부름.push({ bin, args, o }); return { status: 0, stdout: '{"ok":true}\n' }; };
  const 격리env = { SYNK_TELEGRAM_ISOLATED: '1', SYNK_TELEGRAM_BOT_TOKEN: 토큰 };
  const 공용 = { 무음경보판정: (o) => { 부름.push({ 판정: o }); return { 허용: true, 까닭: null, env: 격리env }; } };
  const r = 처리.무음텔레그램('경보', { SYNK_TELEGRAM_BOT_TOKEN: 운영토큰, SYNK_TELEGRAM_ACTIONS_STATE: '/x/state.json' }, { 액션: 공용, 시험자리: false, 돌리기 });
  assert.equal(r.ok, true);
  assert.equal(부름[0].판정.env.SYNK_TELEGRAM_ACTIONS_STATE, '/x/state.json', '공용 판정에 받은 env를 그대로 넘긴다');
  assert.equal(부름[1].o.env, 격리env, '자식 env는 판정.env 그대로 — 운영 토큰을 물려받지 않는다');
  assert.match(부름[1].args[0], /텔레그램보내기\.js$/);
  // 공용 판정이 막거나 env를 주지 않으면 자식을 띄우지 않는다
  부름.length = 0;
  assert.equal(처리.무음텔레그램('경보', {}, { 액션: { 무음경보판정: () => ({ 허용: false, 까닭: '운영 봇 토큰' }) }, 시험자리: false, 돌리기 }).skipped, true);
  assert.equal(처리.무음텔레그램('경보', {}, { 액션: { 무음경보판정: () => ({ 허용: true, 까닭: null }) }, 시험자리: false, 돌리기 }).skipped, true);
  assert.equal(처리.무음텔레그램('경보', {}, { 액션: { 무음경보판정: () => { throw new Error('깨짐'); } }, 시험자리: false, 돌리기 }).skipped, true);
  assert.equal(부름.length, 0, '자식 0회');
  // 실제 공용 판정 — 격리 state + 시험 전용 봇이면 SYNK_TELEGRAM_ISOLATED=1과 시험 봇 토큰을 실은 env를 돌려준다
  const d = tmp(t, 'gb1');
  const 격리 = { LOCALAPPDATA: path.join(d, 'local'), SYNK_TELEGRAM_ACTIONS_STATE: path.join(d, '격리', 'state.json'), SYNK_TELEGRAM_TEST_BOT_TOKEN: 토큰, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰 };
  const 판정 = 처리.무음경보판정({ env: 격리, 시험자리: false });
  assert.equal(판정.허용, true, JSON.stringify(판정));
  assert.deepEqual([판정.env.SYNK_TELEGRAM_ISOLATED, 판정.env.SYNK_TELEGRAM_BOT_TOKEN], ['1', 토큰], '자식은 시험 전용 봇으로만 보낸다');
  // 시험 전용 봇 없이 격리 state면 막는다
  const { SYNK_TELEGRAM_TEST_BOT_TOKEN: _없음, ...시험봇없음 } = 격리;
  assert.equal(처리.무음경보판정({ env: 시험봇없음, 시험자리: false }).허용, false);
  // 받기.cjs의 경보도 같은 공용 경보 함수를 탄다(시험 자리는 막힌다)
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'tools', '자동화서버', '받기.cjs'), 'utf8'), /require\('\.\/대기패치처리\.cjs'\)\.무음텔레그램\(글, env, \{ 상태파일 \}\)/);
});

test('t2-r3 GA1: 최종 공개 검사가 실행권을 다 쓰면 CAS푸시를 부르지 않고 미루고, CAS푸시는 0 · 음수 시간을 기본값으로 바꾸지 않고 거절한다', async (t) => {
  let q; let 부른 = 0;
  // 사전검증의 공개 검사(1회째)는 그대로, push 직전 최종 공개 검사(2회째)가 실행권 44분을 써 버린다
  q = 판(t, { 관련시험: 통과시험(), 올리기: undefined, 공개검사: () => { 부른 += 1; if (부른 === 2) q.흐름(44 * 60e3); return { ok: true, 걸림수: 0 }; } });
  const x = await 승인받음(q);
  const 앞머리 = git(q.w.origin, 'rev-parse', 'master');
  const r = await 처리.승인처리(q.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '미룸(1/3)' }], JSON.stringify(r));
  assert.equal(git(q.w.origin, 'rev-parse', 'master'), 앞머리, 'push 0회');
  assert.ok(!fs.existsSync(path.join(q.w.적용, `${x.id}.시도.json`)), 'push 전에 미뤘으니 시도를 적지 않는다');
  assert.equal(부른, 2, '최종 공개 검사까지 돌았다');
  // CAS푸시 자체도 남은 시간이 없으면 push를 시작하지 않는다
  const w = 세상(t);
  const beforeHead = git(w.origin, 'rev-parse', 'master');
  const 사본 = path.join(w.d, 'ga1');
  git(w.d, 'clone', '-q', w.origin, 사본);
  write(path.join(사본, 'src', 'b.js'), 'const b = 2;\n');
  git(사본, 'add', '--', 'src/b.js');
  const 커밋 = 처리.CAS커밋(사본, 'feat: ga1\n', { beforeHead, testTreeSha: git(사본, 'write-tree') });
  for (const timeout of [0, -5, 999, NaN, 'x']) {
    const u = 처리.CAS푸시(사본, 커밋.commitSha, { beforeHead, timeout });
    assert.deepEqual([u.ok, u.전송전, /^CAS_NO_BUDGET/.test(u.error)], [false, true, true], `${timeout}: ${JSON.stringify(u)}`);
  }
  assert.equal(git(w.origin, 'rev-parse', 'master'), beforeHead, '아무것도 올라가지 않았다');
  assert.equal(처리.CAS푸시(사본, 커밋.commitSha, { beforeHead, timeout: 60000 }).ok, true, '시간이 남으면 올린다');
});

test('t2-r3 GA2: 문맥 없는 순수 추가(@@ -N,0 +…)는 N번째 줄 뒤에 넣는다 — diff.context=0 파일 끝 한 줄 추가는 제자리로 건다', (t) => {
  const w = 세상(t);
  const s = path.join(w.d, 'ga2-src');
  git(w.d, 'clone', '-q', w.origin, s);
  write(path.join(s, 'docs', 'a.md'), '# 문서\n줄1\n줄2\n끝에 더함\n');
  git(s, 'add', '--', 'docs/a.md');
  const buf = spawnSync('git', ['-c', 'diff.context=0', '-C', s, 'diff', '--cached', '--full-index', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD'], { windowsHide: true, env: git환경() }).stdout;
  assert.match(buf.toString('utf8'), /^@@ -3,0 \+4 @@$/m, buf.toString('utf8'));
  const 사본 = path.join(w.d, 'ga2');
  git(w.d, 'clone', '-q', w.origin, 사본);
  const 기대 = 처리.제자리기대(사본, buf);
  assert.equal(기대['docs/a.md'].기대, '# 문서\n줄1\n줄2\n끝에 더함\n', '3번째 줄 뒤(파일 끝)에 넣는다');
  assert.deepEqual(기대['docs/a.md'].변경, [{ 옛시작: 3, 옛수: 0 }]);
  assert.deepEqual(처리.패치걸기(사본, buf, ['docs/a.md']), { 결과: '건다', 까닭: null }, 'APPLY_OFFSET_SHIFTED로 오판하지 않는다');
  assert.equal(읽(path.join(사본, 'docs', 'a.md')), '# 문서\n줄1\n줄2\n끝에 더함\n');
  // 가운데 순수 추가(@@ -1,0 +2 @@ — 1번째 줄 뒤)도 제자리다
  const 가운데 = 'diff --git a/docs/a.md b/docs/a.md\n--- a/docs/a.md\n+++ b/docs/a.md\n@@ -1,0 +2 @@\n+사이\n';
  const 둘 = path.join(w.d, 'ga2-mid');
  git(w.d, 'clone', '-q', w.origin, 둘);
  assert.equal(처리.제자리기대(둘, 가운데)['docs/a.md'].기대, '# 문서\n사이\n줄1\n줄2\n');
  assert.deepEqual(처리.제자리기대(둘, 가운데)['docs/a.md'].변경, [{ 옛시작: 1, 옛수: 0 }]);
});

test('t2-r3 GA3: 16만 줄이 넘는 파일도 제자리기대가 호출 스택을 넘지 않는다', (t) => {
  const d = tmp(t, 'ga3');
  const n = 200_000;
  const 줄 = Array.from({ length: n }, (_, i) => `l${i}\n`);
  write(path.join(d, 'big.txt'), 줄.join(''));
  const 패치 = `diff --git a/big.txt b/big.txt\n--- a/big.txt\n+++ b/big.txt\n@@ -2 +2 @@\n-l1\n+X\n@@ -${n - 1} +${n - 1} @@\n-l${n - 2}\n+Y\n`;
  let 기대;
  assert.doesNotThrow(() => { 기대 = 처리.제자리기대(d, 패치); });
  const 새 = [...줄]; 새[1] = 'X\n'; 새[n - 2] = 'Y\n';
  assert.equal(기대['big.txt'].기대, 새.join(''));
  assert.deepEqual(기대['big.txt'].변경, [{ 옛시작: 2, 옛수: 1 }, { 옛시작: n - 1, 옛수: 1 }]);
});

test('t2-r3 GA4: git apply 실패 까닭은 첫 줄(Checking patch …)이 아니라 error: 줄을 남긴다', (t) => {
  assert.equal(처리.적용실패줄('Checking patch docs/a.md...\nerror: while searching for:\n줄1\nerror: patch failed: docs/a.md:1\n'), 'error: while searching for:');
  assert.equal(처리.적용실패줄('Checking patch docs/a.md...\nfatal: corrupt patch at line 7\n'), 'fatal: corrupt patch at line 7', 'error: 줄이 없으면 Checking 줄이 아닌 첫 줄');
  assert.equal(처리.적용실패줄(''), '');
  const w = 세상(t);
  const 사본 = path.join(w.d, 'ga4');
  git(w.d, 'clone', '-q', w.origin, 사본);
  const 패치 = Buffer.from('diff --git a/docs/a.md b/docs/a.md\n--- a/docs/a.md\n+++ b/docs/a.md\n@@ -2 +2 @@\n-없는줄\n+바꿈\n');
  const r = 처리.패치걸기(사본, 패치, ['docs/a.md']);
  assert.equal(r.code, 'APPLY_CONFLICT');
  assert.match(r.까닭, /^APPLY_CONFLICT error: /, r.까닭);
  assert.doesNotMatch(r.까닭, /Checking patch/);
});

test('t2-r3 GA6: 공개검사는 --공개판 <바탕 커밋>으로 이미 공개된 값의 판을 고정한다(오래된 추적 ref를 쓰지 않는다)', (t) => {
  const d = tmp(t, 'ga6');
  const 기록 = path.join(d, 'argv.json');
  write(path.join(d, 'tools', '공개검사.js'), `require('fs').writeFileSync(${JSON.stringify(기록)}, JSON.stringify(process.argv.slice(2))); console.log(JSON.stringify({ 켜짐: true, 걸림: [] }));\n`);
  const 바탕 = 'a'.repeat(40), 머리 = 'b'.repeat(40);
  처리.공개검사(d, d, 바탕, 머리, ['src/b.js']);
  const 인자 = JSON읽(기록);
  const i = 인자.indexOf('--공개판');
  assert.ok(i >= 0, JSON.stringify(인자));
  assert.equal(인자[i + 1], 바탕, '공개판은 바탕(beforeHead) 커밋이다');
  assert.deepEqual([인자[인자.indexOf('--바탕') + 1], 인자[인자.indexOf('--머리') + 1]], [바탕, 머리]);
});

test('t2-r3 GA7: 분리 자식 env와 후크 판정은 동기 호출처럼 대기패치옵션.env로 갈아 끼우고, 액션상태파일만 그 위에 얹는다', (t) => {
  const w = 세상(t);
  const c = 받기모듈.설정({ 작업본: w.pc });
  const 부름 = [];
  const 가짜 = (bin, args, o) => { 부름.push(o); return { pid: 1, on: () => {}, unref: () => {} }; };
  // 대기패치옵션.env가 없으면 옵션.env 그대로(+ 상태)
  받기모듈.대기패치기동(c, { env: { 바깥: '1' }, 액션상태파일: '/b/state.json', 대기패치기동: 가짜 });
  assert.deepEqual(부름[0].env, { 바깥: '1', SYNK_TELEGRAM_ACTIONS_STATE: '/b/state.json' });
  // 있으면 그것만(바깥 옵션.env의 운영 토큰 · 끔 스위치를 섞지 않는다)
  const 옵 = { env: { SYNK_TELEGRAM_BOT_TOKEN: 운영토큰, SYNK_AUTO_STAGE_ENABLED: 'off' }, 액션상태파일: '/b/state.json', 대기패치옵션: { env: { 안쪽: '1' } }, 대기패치기동: 가짜 };
  받기모듈.대기패치기동(c, 옵);
  assert.deepEqual(부름[1].env, { 안쪽: '1', SYNK_TELEGRAM_ACTIONS_STATE: '/b/state.json' });
  assert.deepEqual(받기모듈.대기패치자식환경(옵), 부름[1].env);
  assert.equal(받기모듈.대기패치환경(옵), 옵.대기패치옵션.env, '동기 호출({ env: 옵션.env, ...대기패치옵션 })이 받는 env와 같다');
  // 후크 판정도 같은 env를 본다 — 바깥 끔 스위치는 대기패치옵션.env가 갈아 끼웠으니 보지 않고, 안쪽 끔 스위치는 본다
  assert.equal(받기모듈.대기패치후크켜짐(c, { ...옵, 대기패치실행: true }), true);
  assert.equal(받기모듈.대기패치후크켜짐(c, { 대기패치실행: true, env: {}, 대기패치옵션: { env: { SYNK_AUTO_STAGE_ENABLED: 'off' } } }), false);
  assert.equal(받기모듈.대기패치후크켜짐(c, { 대기패치실행: true, env: { SYNK_AUTO_STAGE_ENABLED: 'off' } }), false);
});

test('t2-r3 GA8: git() 헬퍼는 git-dir · common-dir이 임시 폴더 밖인 연결 작업 트리에도 쓰지 않는다', (t) => {
  const d = tmp(t, 'ga8');
  // 임시 폴더 안의 두 저장소 — 정상 연결 워크트리는 쓴다
  const 주 = path.join(d, 'main');
  fs.mkdirSync(주);
  git(주, 'init', '-q', '-b', 'master');
  write(path.join(주, 'a.txt'), 'a\n');
  git(주, 'add', 'a.txt'); git(주, 'commit', '-q', '-m', 'a');
  const 연결 = path.join(d, 'linked');
  git(주, 'worktree', 'add', '-q', '--detach', 연결);
  write(path.join(연결, 'b.txt'), 'b\n');
  git(연결, 'add', 'b.txt');
  // 작업 트리는 임시 폴더 안이지만 .git 파일이 임시 폴더 밖 저장소를 가리키면 거절한다(바깥 .git/worktrees · 객체에 쓰지 않게)
  const 공용 = spawnSync('git', ['-C', path.join(__dirname, '..'), 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', windowsHide: true, env: git환경() });
  const 바깥git = 공용.status === 0 ? 공용.stdout.trim() : '';
  if (바깥git && !임시안인가(바깥git)) {
    const 매단 = path.join(d, 'hung');
    write(path.join(매단, '.git'), `gitdir: ${바깥git}\n`);
    write(path.join(매단, 'x.txt'), 'x\n');
    assert.throws(() => git(매단, 'add', '--dry-run', 'x.txt'), /임시 폴더 밖 저장소/, '바깥 git-dir에 매단 임시 작업 트리');
  }
  // 저장소 자체가 임시 폴더 아래인 체크아웃에서도 헬퍼는 바깥 경로를 거절한다
  assert.throws(() => git(path.parse(os.tmpdir()).root, 'add', '--dry-run', 'x'), /임시 폴더 밖 저장소/);
});

test('t2-r3 GA9: 패치의 index <옛 블롭>이 지금 HEAD의 파일 블롭과 다르면 오프셋 0으로 깨끗이 걸려도 APPLY_BASE_MISMATCH로 격리한다', async (t) => {
  const 줄들 = (...xs) => `${xs.flat().join('\n')}\n`;
  const 앞 = ['머리1', '머리2', '머리3', '머리4'];
  const 덩이 = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7'];
  const 뒤 = ['꼬리1', '꼬리2', '꼬리3', '꼬리4'];
  const 고친덩이 = ['b1', 'b2', 'b3', '바꿈', 'b5', 'b6', 'b7'];
  const p = 판(t);
  p.w.커밋('docs/dup.md', 줄들(앞, 덩이, 뒤));
  const x = 패치두기(p.w, 'rsi-health', { 'docs/dup.md': 줄들(앞, 고친덩이, 뒤) });
  assert.deepEqual(Object.keys(처리.패치앞blob(x.buf)), ['docs/dup.md']);
  // 다른 커밋이 같은 문맥의 새 덩이 B를 같은 줄번호에 끼워 원래 덩이 A를 아래로 밀었다
  p.w.커밋('docs/dup.md', 줄들(앞, 덩이, 덩이, 뒤), '같은 자리에 같은 덩이 B');
  const 사본 = path.join(p.w.d, 'ga9');
  git(p.w.d, 'clone', '-q', p.w.origin, 사본);
  assert.equal(처리.오프셋검사(사본, x.buf), null, '오프셋 0 검사만으로는 B를 A로 오인한다(구멍)');
  const 엿보기 = path.join(p.w.d, 'ga9-raw');
  git(p.w.d, 'clone', '-q', p.w.origin, 엿보기);
  assert.deepEqual(처리.패치걸기(엿보기, index없이(x.buf), ['docs/dup.md']), { 결과: '건다', 까닭: null }, 'index 없이는 B를 고쳐 버린다');
  const r = 처리.패치걸기(사본, x.buf, ['docs/dup.md']);
  assert.deepEqual([r.결과, r.code], ['충돌', 'APPLY_BASE_MISMATCH'], JSON.stringify(r));
  assert.equal(읽(path.join(사본, 'docs', 'dup.md')), 줄들(앞, 덩이, 덩이, 뒤), '걸지 않았다');
  assert.deepEqual((await 처리.사전검증(p.옵())).사전검증, [{ id: x.id, 할일: '격리(APPLY_BASE_MISMATCH)', 알림: true }]);
  assert.equal(충돌까닭(p, x.id).code, 'APPLY_BASE_MISMATCH');
  // 바탕 판 그대로면 건다 · 새 파일(0000000)과 index 없는 diff는 대조하지 않는다
  const q = 판(t);
  const y = 패치두기(q.w, 'rsi-health', { 'docs/a.md': '# 문서\n줄1 서버\n줄2\n', 'docs/new9.md': '새\n' });
  assert.deepEqual(Object.keys(처리.패치앞blob(y.buf)), ['docs/a.md'], '새 파일은 옛 블롭이 없다');
  const 제 = path.join(q.w.d, 'ga9-ok');
  git(q.w.d, 'clone', '-q', q.w.origin, 제);
  assert.deepEqual(처리.패치걸기(제, y.buf, ['docs/a.md', 'docs/new9.md']), { 결과: '건다', 까닭: null });
  assert.deepEqual(처리.패치앞blob('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n'), {});
});
