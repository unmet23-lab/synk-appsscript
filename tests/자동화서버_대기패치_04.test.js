'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, os, path, 처리, 액션, 나, 읽, JSON읽, write, tmp, git, 가짜휴대폰, 패치두기, 판,
  통과시험, 진짜올리기, 승인받음, 내항목,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
