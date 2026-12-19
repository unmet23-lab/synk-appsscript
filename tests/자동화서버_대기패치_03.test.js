'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, os, path, 처리, 받기모듈, 액션, 토큰, 읽, JSON읽, sha, write, tmp, git환경,
  git, 가짜휴대폰, 패치두기, 판짜기, 판, 항목들, 남은사본, 통과시험, 진짜올리기, 승인받음, 내항목, 답장들, 대기패치CLI, 충돌까닭,
  바깥env, spawnSync, 공용작업본,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
