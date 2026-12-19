'use strict';
// 텔레그램 팁을 판단해 카드 패치를 내고 시트에 적는 tip-judge의 처음부터 끝까지를 가짜 시트와 가짜 모델로 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { imp, write, 읽, git, 가짜키, 서버폴더, 세상, 맥, 성공 } = require('./lib/자동화서버판.cjs');

// ---------- 팁 ----------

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

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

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

// ---------- 팁 판단의 공유 스풀 ----------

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
