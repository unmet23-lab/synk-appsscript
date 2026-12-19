'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, path, 처리, 나, 읽, JSON읽, write, tmp, git환경, git, 판, 남은사본, 전용ref,
  통과시험, 진짜올리기, 승인받음, 내항목, 답장들, 충돌까닭, 원격글, 원격파일, 시도기록, 다시승인, spawnSync,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
