'use strict';

// 전체 실행 시 자동화서버_대기패치로 시작하는 모든 .test.js 파일을 함께 지정한다.
const {
  test, assert, fs, path, 처리, 받기모듈, 나, 읽, JSON읽, write, git환경, git, 가짜휴대폰, 패치두기, 판,
  항목들, 남은사본, 전용ref, 통과시험, 진짜올리기, 승인받음, 내항목, 답장들, spawnSync, OS잠금,
} = require('./자동화서버_대기패치_시험도구.cjs');

test('관문자체수정검사: 관문 · 핵심 자동화 경로는 GATE_SELF_MODIFICATION, 일반 앱 코드는 통과', () => {
  for (const f of ['tools/lib/git-publish-core.cjs', 'tools/운영사본.js', 'tools/시안승인.js', 'tools/자동화서버/받기.cjs', 'package.json', 'tools/검수.mjs', 'tools/검수지시문/공통.md',
    'package-lock.json', 'tools/바로올리기.js', 'tools/관련시험.js', 'tools/공개검사.js', 'tools/짝검사.js', 'tools/공개.js', 'tools/고르심장부.js', 'tools/deploy-security-check.js',
    'tools/릴스DM승인요청.js', 'tools/릴스DM자동연결.js', 'tools/운영사본/x.js', 'tools/예약큐예약/run-hidden.py', 'tools/영업자동화/a.mjs', 'tools/conditional-qa/cases.json', 'Tools/Lib/x.js']) {
    const r = 처리.관문자체수정검사([f]);
    assert.deepEqual([r.ok, r.code, r.blocked], [false, 'GATE_SELF_MODIFICATION', [f]], f);
  }
  assert.deepEqual(처리.관문자체수정검사(['experiences/idiom-daily/app.js']), { ok: true, code: null, blocked: [] });
  const 섞임 = 처리.관문자체수정검사(['experiences/idiom-daily/app.js', 'tools/lib/a.js', 'docs/a.md']);
  assert.deepEqual([섞임.ok, 섞임.blocked], [false, ['tools/lib/a.js']], '하나라도 걸리면 막는다');
  assert.equal(처리.관문자체수정검사(['tools/library.js']).ok, true, '이름이 비슷할 뿐인 파일은 통과');
  assert.equal(처리.관문자체수정검사([]).ok, false);
});

test('순수데이터패치인가: 문서 · PATH 데이터 화이트리스트만 true, 하나라도 밖이면 false', () => {
  assert.equal(처리.순수데이터패치인가(['docs/a.md']), true);
  assert.equal(처리.순수데이터패치인가(['tools/path자료/원문장부.json']), true);
  assert.equal(처리.순수데이터패치인가(['experiences/path-app/data.json']), true);
  assert.equal(처리.순수데이터패치인가(['experiences/path-travel/a/b.md', 'docs/x/y.md']), true);
  for (const f of ['package.json', 'tools/config.json', 'experiences/a.js', 'experiences/path-app/app.js', 'docs/a.txt', 'docs/_ops/트랙.md', 'docs/AI_운영원칙.md', 'tools/path자료/다른.json']) {
    assert.equal(처리.순수데이터패치인가([f]), false, f);
  }
  assert.equal(처리.순수데이터패치인가(['docs/a.md', 'src/a.js']), false, '하나라도 밖이면 승인 전 시험을 돌리지 않는다');
  assert.equal(처리.순수데이터패치인가([]), false);
});

test('사전검증: 코드 패치는 실행 0건으로 검사하고 통과하면 요약 카드와 함께 server-patch 승인 버튼을 한 번만 보낸다', async (t) => {
  const p = 판(t);
  const 표 = path.join(p.w.d, '실행됨.txt');
  const { id, manifest } = 패치두기(p.w, 'origin-build', {
    'src/evil.js': `require('fs').writeFileSync(${JSON.stringify(표)}, 'x');\n`,
    'src/a.js': 'const a = 2;\nconst b = 3;\n',
  }, { commitMessage: 'feat: 서버가 만든 기능' });
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.사전검증, [{ id, 할일: '승인 요청' }]);
  assert.ok(!fs.existsSync(표), 'node --check는 패치 코드를 실행하지 않는다');
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.equal(v.ok, true);
  assert.equal(v.pureData, false);
  assert.deepEqual(v.문법.파일.sort(), ['src/a.js', 'src/evil.js']);
  assert.equal(v.공개.ok, true);
  assert.equal(v.공개.켜짐, true, '원본 저장소의 공개검사.js가 실제로 돌았다');
  assert.equal(v.시험.실행, false, '코드 패치는 승인 전 시험을 돌리지 않는다');
  assert.equal(v.originHead, git(p.w.origin, 'rev-parse', 'master'));
  const 글 = p.g.보낸글();
  assert.equal(글.length, 1);
  const 몸 = 글[0].body;
  assert.match(몸.text, /origin-build/);
  assert.match(몸.text, new RegExp(id));
  assert.match(몸.text, /feat: 서버가 만든 기능/);
  assert.match(몸.text, /\+3 \/ 뺀 줄 -1/);
  assert.match(몸.text, /코드가 들어 있어요/);
  assert.match(몸.text, /src\/evil\.js/);
  const 버튼 = JSON.parse(typeof 몸.reply_markup === 'string' ? 몸.reply_markup : JSON.stringify(몸.reply_markup)).inline_keyboard[0];
  assert.deepEqual(버튼.map((b) => b.text), ['✅ 시험·반영 승인', '🗑️ 버리기']);
  assert.match(버튼[0].callback_data, /^act:[0-9a-f]{10}:ok$/);
  const 항목 = 항목들(p.g);
  assert.equal(항목.length, 1);
  assert.deepEqual([항목[0].kind, 항목[0].refId, 항목[0].fingerprint, 항목[0].status], ['server-patch', id, manifest.patchSha256, 'pending']);
  assert.deepEqual(항목[0].meta, { patchId: id, jobId: 'origin-build', files: ['src/a.js', 'src/evil.js'], commitMessage: 'feat: 서버가 만든 기능', pureData: false, repoRoot: 처리.실경로(p.w.pc) }, '보낸 작업본 실경로(GB2)');
  assert.deepEqual(남은사본(p.w), [], '임시 워크트리를 치운다');
  assert.equal(전용ref(p.w), '', '전용 ref를 치운다');
  assert.equal(git(p.w.pc, 'worktree', 'list').split('\n').length, 1);
  assert.equal(git(p.w.pc, 'status', '--porcelain'), '', '작업본은 그대로');
  // 다시 돌아도 같은 (kind, patchId, patchSha256)이면 다시 검사하거나 보내지 않는다
  const 둘 = await 처리.사전검증(p.옵());
  assert.deepEqual(둘.사전검증, [{ id, 할일: '승인 요청 있음(pending)' }]);
  assert.equal(p.g.보낸글().length, 1);
  assert.equal(p.알림.length, 0);
});

test('사전검증: 순수 데이터 패치만 승인 전에 관련시험을 돌리고, PATH 변경은 공개 안내를 붙인다', async (t) => {
  const 부름 = [];
  const p = 판(t, { 관련시험: (사본, 파일들) => { 부름.push({ 사본, 파일들, 있나: fs.existsSync(path.join(사본, 'experiences', 'path-app', 'data.json')) && 읽(path.join(사본, 'experiences', 'path-app', 'data.json')) }); return { ok: true, 출력: '통과 — 1/1' }; } });
  const { id } = 패치두기(p.w, 'path-refresh', { 'experiences/path-app/data.json': '{"a":2}\n' });
  const r = await 처리.사전검증(p.옵());
  assert.deepEqual(r.사전검증, [{ id, 할일: '승인 요청' }]);
  assert.equal(부름.length, 1);
  assert.deepEqual(부름[0].파일들, ['experiences/path-app/data.json']);
  assert.equal(부름[0].있나, '{"a":2}\n', '격리 워크트리(origin/master + 패치)를 대상으로 돈다');
  assert.ok(부름[0].사본.startsWith(path.join(p.w.방, '대기사본')));
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.deepEqual([v.ok, v.pureData, v.시험.실행, v.시험.ok], [true, true, true, true]);
  const 글 = p.g.보낸글()[0].body.text;
  assert.match(글, /문서와 데이터만/);
  assert.match(글, /관련 시험 통과/);
  assert.match(글, /공개\(tools\/공개\.js\)/);
  assert.equal(항목들(p.g)[0].meta.pureData, true);
});

test('사전검증: node --check 문법 오류면 버튼 없이 무음 경보를 한 번만 보낸다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'origin-build', { 'src/bad.js': 'const = ;\n' });
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증[0].할일, '검증 실패');
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.equal(v.ok, false);
  assert.deepEqual(v.문법.오류.map((x) => x.파일), ['src/bad.js']);
  assert.equal(p.g.호출.length, 0, '승인 버튼을 보내지 않는다');
  assert.equal(p.알림.length, 1);
  assert.match(p.알림[0], /문법 검사를 통과하지 못했어요: src\/bad\.js:1 \(SyntaxError\)/);
  assert.match(p.알림[0], new RegExp(`--거절 ${id}`));
  assert.ok(fs.existsSync(path.join(p.w.대기, id, '알림.json')));
  await 처리.사전검증(p.옵());
  assert.equal(p.알림.length, 1, '알림.json으로 한 번만 알린다');
  assert.equal(항목들(p.g).length, 0);
  assert.deepEqual(남은사본(p.w), []);
});

test('사전검증: 원본 저장소의 공개검사.js에 걸리면(개인정보) 승인 버튼 없이 경보, 시험도 돌리지 않는다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'rsi-health', { 'docs/연락.md': `# 연락\n담당 ${가짜휴대폰}\n` });
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증[0].할일, '검증 실패');
  const v = JSON읽(path.join(p.w.대기, id, '검증결과.json'));
  assert.deepEqual([v.ok, v.pureData, v.공개.ok, v.시험.실행], [false, true, false, false]);
  assert.match(v.실패.join(' '), /공개 검사/);
  assert.equal(p.g.호출.length, 0);
  assert.equal(p.알림.length, 1);
  // 주입한 공개검사도 같은 길로 막는다
  const q = 판(t, { 공개검사: () => ({ ok: false, 오류: '비공개표시' }) });
  const b = 패치두기(q.w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  await 처리.사전검증(q.옵());
  assert.equal(JSON읽(path.join(q.w.대기, b.id, '검증결과.json')).ok, false);
  assert.equal(q.g.호출.length, 0);
});

test('사전검증: origin/master에 이미 들어간 패치(-R 통과)는 적용/에 이미로 기록하고 대기를 정리한다(알림 0건)', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'rsi-health', { 'docs/a.md': '# 문서\n줄1 고침\n줄2\n' });
  p.w.커밋('docs/a.md', '# 문서\n줄1 고침\n줄2\n', '사람이 먼저 같은 변경');
  const r = await 처리.사전검증(p.옵());
  assert.deepEqual(r.사전검증, [{ id, 할일: '이미 반영됨' }]);
  const 기록 = JSON읽(path.join(p.w.적용, `${id}.json`));
  assert.equal(기록.결과, '이미');
  assert.ok(!fs.existsSync(path.join(p.w.대기, id)));
  assert.deepEqual([p.알림.length, p.g.호출.length], [0, 0]);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
});

test('사전검증: 진짜 충돌은 충돌/로 옮기고 까닭(APPLY_CONFLICT)과 버튼 없는 무음 안내를 남긴다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'rsi-health', { 'docs/a.md': '# 문서\n줄1 서버\n줄2\n' });
  p.w.커밋('docs/a.md', '# 문서\n줄1 사람\n줄2\n');
  const r = await 처리.사전검증(p.옵());
  assert.equal(r.사전검증[0].할일, '격리(APPLY_CONFLICT)');
  assert.ok(!fs.existsSync(path.join(p.w.대기, id)));
  assert.ok(fs.existsSync(path.join(p.w.충돌, id, 'manifest.json')) && fs.existsSync(path.join(p.w.충돌, id, 'patch.diff')));
  assert.equal(JSON읽(path.join(p.w.충돌, id, '까닭.json')).code, 'APPLY_CONFLICT');
  assert.ok(fs.existsSync(path.join(p.w.충돌, id, '알림.json')), '받기의 막힘알리기가 다시 알리지 않게');
  assert.equal(p.알림.length, 1);
  assert.match(p.알림[0], /부딪쳐/);
  assert.equal(p.g.호출.length, 0, '승인 버튼 없음');
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
  // 받기는 충돌/에 있는 패치를 다시 받지 않는다
  const c = 받기모듈.설정({ 작업본: p.w.pc, 집: p.w.d, 로컬: p.w.d });
  assert.equal(받기모듈.받을목록([{ rel: `patches/${id}/manifest.json`, size: 1 }, { rel: `patches/${id}/patch.diff`, size: 1 }], c).이미, 2);
});

test('사전검증: 관문 자체 수정 패치와 검사에 걸리는 패치는 워크트리를 만들지 않고 충돌/로 격리한다', async (t) => {
  const p = 판(t, { 문법검사: () => { throw new Error('관문 패치는 문법 검사까지 가지 않는다'); } });
  const 관문 = 패치두기(p.w, 'origin-build', { 'tools/lib/x.js': 'module.exports = 2;\n', 'src/a.js': 'const a = 5;\n' });
  const 변조 = 패치두기(p.w, 'origin-build', { 'src/z.js': 'const z = 1;\n' });
  const m = JSON읽(path.join(변조.dir, 'manifest.json'));
  m.patchSha256 = 'f'.repeat(64);
  fs.writeFileSync(path.join(변조.dir, 'manifest.json'), JSON.stringify(m));
  const r = await 처리.사전검증(p.옵());
  const 할일 = Object.fromEntries(r.사전검증.map((x) => [x.id, x.할일]));
  assert.equal(할일[관문.id], '격리(GATE_SELF_MODIFICATION)');
  assert.equal(할일[변조.id], '격리(SHA_MISMATCH)');
  const 까닭 = JSON읽(path.join(p.w.충돌, 관문.id, '까닭.json'));
  assert.deepEqual([까닭.code, 까닭.blocked], ['GATE_SELF_MODIFICATION', ['tools/lib/x.js']]);
  assert.equal(JSON읽(path.join(p.w.충돌, 변조.id, '까닭.json')).code, 'SHA_MISMATCH');
  assert.equal(p.g.호출.length, 0);
  assert.equal(p.알림.length, 2);
  assert.match(p.알림.find((x) => x.includes(관문.id)), /관문이나 핵심 자동화/);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(fs.readdirSync(p.w.대기).length, 0);
});

test('사전검증: 미리보기는 옮기거나 보내지 않고, 잠금이 잡혀 있으면 기다리지 않고 물러난다', async (t) => {
  const p = 판(t);
  const { id } = 패치두기(p.w, 'origin-build', { 'src/c.js': 'const c = 1;\n' });
  const 미 = await 처리.사전검증(p.옵({ 미리보기: true }));
  assert.deepEqual(미.사전검증, [{ id, 할일: '검증' }]);
  assert.equal(p.g.호출.length, 0);
  assert.ok(!fs.existsSync(path.join(p.w.대기, id, '검증결과.json')));
  const 잠금 = OS잠금(path.join(p.w.방, '대기패치.lock.sqlite'));
  try {
    const r = await 처리.실행(p.옵());
    assert.deepEqual([r.ok, r.busy], [false, true]);
  } finally { 잠금.풀기(); }
  const 꺼짐 = await 처리.실행(p.옵({ env: { ...p.g.env, SYNK_AUTO_STAGE_ENABLED: 'off' } }));
  assert.deepEqual([꺼짐.ok, 꺼짐.skipped], [true, true]);
  assert.equal(p.g.호출.length, 0);
});

test('승인처리: 승인하면 최신 origin/master 격리 워크트리에 걸어 바로올리기로 올리고, 적용/ 기록 · 대기 삭제 · 완료 답장', async (t) => {
  const 올림 = [];
  const p = 판(t, { 올리기: 진짜올리기(올림) });
  const x = await 승인받음(p);
  p.w.커밋('docs/a.md', '# 문서\n줄1\n줄2\n줄3\n', '그사이 다른 커밋');
  const 시험 = [];
  p.옵 = ((앞) => (o = {}) => 앞({ 관련시험: 통과시험(시험), ...o }))(p.옵);
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '반영', 완료: true }], JSON.stringify(r));
  assert.equal(올림.length, 1);
  assert.deepEqual(올림[0].파일들, ['src/b.js']);
  const 실행 = 내항목(p, x.token);
  assert.match(올림[0].메시지, new RegExp(`^feat: 서버 반영 시험\n\nSynk-Auto-Patch: ${x.id} [0-9a-f-]{36}\n$`), '본문에 단일 트레일러(t2-r3 기둥 B-1)');
  assert.match(spawnSync('git', ['-C', p.w.origin, 'log', '-1', '--format=%B', 'master'], { encoding: 'utf8', env: git환경() }).stdout, new RegExp(`^Synk-Auto-Patch: ${x.id} `, 'm'));
  assert.equal(실행.status, 'done');
  assert.equal(시험.length, 1, '승인 뒤 바로올리기 전에 관련시험을 완주 확인한다(GA3)');
  assert.ok(시험[0].사본.endsWith(`${x.id}.시험`), '시험 전용 사본에서 돈다');
  assert.deepEqual(시험[0].파일들, ['src/b.js']);
  assert.equal(spawnSync('git', ['-C', p.w.origin, 'show', 'master:src/b.js'], { encoding: 'utf8', env: git환경() }).stdout, 'const b = 1;\n');
  assert.equal(spawnSync('git', ['-C', p.w.origin, 'show', 'master:docs/a.md'], { encoding: 'utf8', env: git환경() }).stdout, '# 문서\n줄1\n줄2\n줄3\n', '최신 master 위에 올렸다');
  assert.equal(JSON읽(path.join(p.w.적용, `${x.id}.json`)).결과, '올림');
  assert.ok(!fs.existsSync(x.dir));
  assert.equal(내항목(p, x.token).status, 'done');
  assert.match(답장들(p).at(-1).body.text, /반영했어요/);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
  // 다시 돌아도 할 일이 없다
  assert.deepEqual((await 처리.실행(p.옵())).승인처리, []);
  assert.equal(올림.length, 1);
});

test('승인처리: 승인 뒤 패치가 바뀌었으면(patchSha256 불일치) 올리지 않고 failed로 마감한다', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p);
  fs.appendFileSync(path.join(x.dir, 'patch.diff'), 'diff --git a/src/evil.js b/src/evil.js\n');
  const r = await 처리.승인처리(p.옵());
  assert.deepEqual(r.승인처리, [{ id: x.id, 할일: '실패(FINGERPRINT_MISMATCH)' }]);
  const it = 내항목(p, x.token);
  assert.equal(it.status, 'failed');
  assert.match(it.result.error, /FINGERPRINT_MISMATCH/);
  assert.match(답장들(p).at(-1).body.text, /지문 불일치/);
  assert.deepEqual(남은사본(p.w), [], '워크트리를 만들지 않았다');
});

test('승인처리: 승인 뒤 지문은 그대로 두고 manifest 파일 목록만 관문 파일로 바꾸면 패치검사 재검사로 막고 충돌/로 둔다', async (t) => {
  const p = 판(t);
  const x = await 승인받음(p);
  const m = JSON읽(path.join(x.dir, 'manifest.json'));
  m.files = ['tools/lib/x.js'];
  fs.writeFileSync(path.join(x.dir, 'manifest.json'), JSON.stringify(m));
  const r = await 처리.승인처리(p.옵());
  assert.equal(r.승인처리[0].할일, '실패(FILES_MISMATCH)');
  assert.equal(내항목(p, x.token).status, 'failed');
  assert.ok(fs.existsSync(path.join(p.w.충돌, x.id, 'manifest.json')));
});

test('승인처리: 바로올리기를 부르기 전 일시 실패(초기 fetch)만 실행재시도로 세 번까지 다시 하고, 한도에서 failed + 충돌/ 이동 + 원인 답장(GA10)', async (t) => {
  let n = 0;
  const p = 판(t, { 관련시험: 통과시험(), 올리기: () => { n += 1; return { ok: false, error: '부르면 안 된다' }; } });
  const x = await 승인받음(p);
  // origin에 닿지 못하게 해 워크트리열기의 첫 fetch가 실패하게 한다 — 바로올리기는 한 번도 부르지 않는다
  git(p.w.pc, 'remote', 'set-url', 'origin', path.join(p.w.d, '없는곳.git'));
  const 첫 = await 처리.승인처리(p.옵());
  assert.deepEqual(첫.승인처리, [{ id: x.id, 할일: '미룸(1/3)' }]);
  let it = 내항목(p, x.token);
  assert.deepEqual([it.status, it.retryCount], ['approved', 1]);
  assert.ok(it.nextRetryAt);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [], 'nextRetryAt 전에는 다시 하지 않는다');
  p.흐름(2 * 60e3);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '미룸(2/3)' }]);
  assert.ok(fs.existsSync(path.join(x.dir, 'manifest.json')), '한도 전에는 대기에 남는다');
  p.흐름(2 * 60e3);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, [{ id: x.id, 할일: '실패(재시도 한도)' }]);
  it = 내항목(p, x.token);
  assert.deepEqual([it.status, it.retryCount, n], ['failed', 3, 0], '바로올리기 호출 0번');
  assert.ok(!fs.existsSync(x.dir));
  const 까닭 = JSON읽(path.join(p.w.충돌, x.id, '까닭.json'));
  assert.deepEqual([까닭.code, 까닭.까닭], ['PUSH_FAILED', 'PUSH_FAILED']);
  assert.match(까닭.상세, /FETCH_FAILED/);
  assert.match(답장들(p).at(-1).body.text, /3번 이어져/);
  assert.match(답장들(p).at(-1).body.text, /까닭: FETCH_FAILED/);
  assert.deepEqual(남은사본(p.w), []);
  assert.equal(전용ref(p.w), '');
});

test('승인처리: 영구 실패(시험 깨짐)는 다시 하지 않고 곧바로 충돌/ 이동 + failed + 원인 답장', async (t) => {
  let n = 0;
  const p = 판(t, { 관련시험: 통과시험(), 올리기: () => { n += 1; return { ok: false, error: '관련 시험 실패 ✗ tests/a.test.js' }; } });
  const x = await 승인받음(p);
  const r = await 처리.승인처리(p.옵());
  assert.match(r.승인처리[0].할일, /^실패\(PUSH_FAILED/);
  assert.equal(n, 1);
  assert.equal(내항목(p, x.token).status, 'failed');
  assert.ok(fs.existsSync(path.join(p.w.충돌, x.id, 'manifest.json')));
  assert.equal(JSON읽(path.join(p.w.충돌, x.id, '까닭.json')).까닭, 'PUSH_FAILED', '까닭은 정형 코드만');
  assert.match(JSON읽(path.join(p.w.충돌, x.id, '까닭.json')).상세, /시험 실패/, '원문은 이 PC의 상세에만');
  assert.match(답장들(p).at(-1).body.text, /반영하지 못했어요/);
  p.흐름(10 * 60e3);
  assert.deepEqual((await 처리.승인처리(p.옵())).승인처리, []);
  assert.equal(n, 1);
});
