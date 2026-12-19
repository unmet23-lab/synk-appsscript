'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, os, path, 처리, 받기모듈, 액션, 나, 읽, JSON읽, write, tmp, git환경, git,
  index없이, 가짜휴대폰, 세상, 패치두기, 판, 상태로, 통과시험, 진짜올리기, 승인받음, 내항목, 답장들, 받기옵션, 대기패치CLI, 충돌까닭,
  바깥env, 원격파일, 다시승인, 끝나길, 받기CLI, spawnSync, 공용작업본,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
