'use strict';
// 자동화 전용 서버(tools/자동화서버)의 작업 흐름 시험이다. 작업표의 작업들(오리진 · 서울 · path-refresh · 건강 · 디자인 · SNS 댓글 · 야간 QA), 잠금과 격리 사본,
// 모델 호출과 샌드박스, 일시정지, 졸업 팩과 학습 스풀을 본다. 네트워크 · SSH · 실제 키는 쓰지 않는다.
// 12-19 한 파일 232건을 성격별로 나눴다. 나머지는 이름 뒤에 _가 붙은 파일들에 있고, 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { AUTO, imp, tmp, write, 읽, sha, git, 지금ms, 가짜키, 번들, 서버폴더, 세상, 풀린목록, 맥, 성공, 응답, 부족 } = require('./lib/자동화서버판.cjs');

// ---------- 작업 ----------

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
  // path-refresh는 12-06부터, seoul-day는 12-25부터 일시정지라 타이머 파일이 없다 — 다시 켤 때 쓰일 타이머 글로 본다
  const { 타이머글 } = await imp('단위만들기.mjs');
  assert.match(타이머글(JSON.parse(읽(path.join(AUTO, '목록.json'))).units.find((u) => u.id === 'path-refresh')), /^Persistent=false$/m);
  assert.match(타이머글(JSON.parse(읽(path.join(AUTO, '목록.json'))).units.find((u) => u.id === 'seoul-day')), /^Persistent=true$/m);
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

test('health 자문 통계는 RestrictSUIDSGID 아래에서도 내보내고 폴더와 파일 링크를 거부한다', async t => {
  const { exportFluencyAdvisory } = await imp('jobs/health.mjs');
  const { p } = await 서버폴더(t);
  const outDir = path.join(p.exports, 'telemetry');
  const file = 'fluency-advisory.json';
  const dest = path.join(outDir, file);
  const stats = { schema: 'synk-fluency-advisory/v1', updatedAt: new Date(지금ms).toISOString(),
    total: 1, hits: 1, misses: 0, agreed: 1, disagreed: 0, byVerdict: { auto_reply: { total: 1, hits: 1, agreed: 1 } } };
  const src = write(path.join(p.state, 'sns-comment-auto', file), JSON.stringify({ ...stats, recordedKeys: ['a'.repeat(16)] }));
  const mkdir = fs.mkdirSync, modes = [];
  t.mock.method(fs, 'mkdirSync', (dir, options) => {
    if (dir === outDir) {
      modes.push(options.mode);
      if (options.mode & 0o6000) throw Object.assign(Error('RestrictSUIDSGID'), { code: 'EPERM' });
    }
    return mkdir(dir, options);
  });
  assert.equal(exportFluencyAdvisory({ p }), 'ok');
  assert.deepEqual(JSON.parse(읽(dest)), stats);
  if (process.platform !== 'win32') assert.equal(fs.statSync(dest).mode & 0o777, 0o640);
  fs.utimesSync(dest, 1, 1);
  assert.equal(exportFluencyAdvisory({ p }), 'ok');
  assert.deepEqual(modes, [0o750, 0o750]);
  assert.equal(fs.statSync(dest).mtimeMs, 1000);
  const 거부 = () => assert.throws(() => exportFluencyAdvisory({ p }), { code: 'FLUENCY_ADVISORY_SYMLINK' });
  fs.unlinkSync(dest);
  if (process.platform !== 'win32') {
    fs.symlinkSync(src, dest);
    거부();
    assert.ok(fs.lstatSync(dest).isSymbolicLink());
    fs.unlinkSync(dest);
  }
  fs.rmdirSync(outDir);
  fs.symlinkSync(path.dirname(src), outDir, 'junction');
  거부();
  assert.deepEqual(JSON.parse(읽(src)).recordedKeys, ['a'.repeat(16)]);
});

// ---------- 클로드 ----------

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
    assert.deepEqual([args[args.indexOf('--model') + 1], args[args.indexOf('--permission-mode') + 1], args.includes('--no-session-persistence')], ['claude-opus-5-6', 'dontAsk', true]);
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
  const fetch = async (u, o) => { 키들.push(o.headers['x-api-key']); assert.equal(JSON.parse(o.body).model, 'claude-opus-5-6'); return 키들.length === 1 ? 응답(400, 부족) : 응답(200, { content: [{ type: 'text', text: '요약 줄' }], usage: { input_tokens: 1, output_tokens: 1 } }); };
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

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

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

// ---------- 2차 교차 검수 회귀(r2) ----------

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

// ---------- 일시정지(12-06 앱 · 서버 중복 정리) ----------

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

// ---------- 야간 QA ----------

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

// ---------- SNS 댓글 ----------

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

// ---------- 졸업 팩과 학습 스풀 ----------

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
