'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, os, path, 처리, 받기모듈, 액션, 나, 읽, JSON읽, write, tmp, git환경, 임시안인가,
  git, 세상, 패치두기, 판, 통과시험, 진짜올리기, 승인받음, 충돌까닭, spawnSync,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
