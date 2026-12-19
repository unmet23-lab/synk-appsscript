'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, os, path, 처리, 받기모듈, 나, 읽, JSON읽, write, tmp, 세상, 패치두기, 판짜기, 판,
  통과시험, 승인받음, 내항목, 답장들, 받기옵션, 충돌까닭, spawnSync,
} = require('./자동화서버_대기패치_시험도구.cjs');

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
