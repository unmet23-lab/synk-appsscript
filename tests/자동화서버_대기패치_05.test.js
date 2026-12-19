'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, os, path, 처리, 받기모듈, 나, 토큰, 읽, JSON읽, write, tmp, git환경, git,
  가짜휴대폰, 패치두기, 판짜기, 판, 남은사본, 통과시험, 진짜올리기, 승인받음, 내항목, 답장들, 충돌까닭, 바깥env, 원격파일, 시도기록,
  끝나길, spawnSync,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
