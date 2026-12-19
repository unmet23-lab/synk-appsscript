'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, os, path, 처리, 받기모듈, 액션, 나, 토큰, 운영토큰, 읽, JSON읽, write, tmp, git환경,
  임시안인가, git, index없이, 세상, 패치두기, 판, 통과시험, 진짜올리기, 승인받음, 내항목, 충돌까닭, 바깥env, 다시승인, 받기CLI,
  spawnSync,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
