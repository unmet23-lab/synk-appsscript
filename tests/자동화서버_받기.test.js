'use strict';
// 서버가 낸 패치와 디자인 자료, 건강 스냅샷을 이 PC가 받아 올리는 받기의 처음부터 끝까지를 본다. 임시 사본 치우기와 서버 읽기 프로그램(tools/자동화서버/bin/내보내기읽기.py), 예약도 든다.
// 충돌하거나 올리기가 실패했을 때는 이름 끝에 _미룸이 붙은 파일에 있다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { AUTO, tmp, write, 읽, sha, git, 지금ms, 세상, 냄, 받기모듈, PC, 원본, 파이썬찾기, 읽기글 } = require('./lib/자동화서버받기판.cjs');

// ---------- 받기 ----------

test('받기 E2E: 서버가 낸 새 카드를 PC가 origin에 올리고, 서버는 반영을 보고 대기를 풀며, 같은 패치는 다시 올리지 않는다', async (t) => {
  const w = await 세상(t);
  const 글 = '---\n제목: 카드\n---\n한글 본문\n';
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/새.md', 글, 'k');
  const pc = PC(w);
  const 미 = await pc.받기({ 미리보기: true });
  assert.deepEqual(미.요약.패치, [{ id, 할일: '올림' }]);
  assert.equal(pc.올림.length, 0);
  const r = await pc.받기();
  assert.equal(r.코드, 0, JSON.stringify(r));
  assert.deepEqual(pc.올림, [{ 파일들: ['docs/참고카드/카드/새.md'], 메시지: 'docs: tip-judge 시험' }]);
  assert.equal(원본(w, 'docs/참고카드/카드/새.md').stdout, 글);
  assert.ok(!fs.existsSync(path.join(pc.방, '사본', id)), '임시 작업본을 치운다');
  assert.equal(git(pc.작업본, 'worktree', 'list').split('\n').length, 1);
  assert.equal((await pc.받기()).요약.이미받음, 2);
  assert.equal(pc.올림.length, 1);
  const wt = w.공.임시워크트리만들기(w.p, 'tip-judge', { now: 지금ms });
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: wt.baseSha, repo: wt.dir, now: 지금ms }), [id]);
  // 기록이 지워져도 이미 들어간 것을 또 올리지 않는다
  fs.rmSync(path.join(pc.방, '적용'), { recursive: true });
  assert.deepEqual((await pc.받기()).요약.패치, [{ id, 할일: '이미' }]);
  assert.equal(pc.올림.length, 1);
});

test('받기 E2E: 코드 패치는 두기만 한다(작업본 · origin 변화 없음, 실행 0건), 목록과 보기로 본다', async (t) => {
  const w = await 세상(t);
  const 표 = path.join(w.d, '실행됨.txt');
  const id = await 냄(w, 'origin-build', 'tests/evil.test.js', `require('fs').writeFileSync(${JSON.stringify(표)}, 'x');\n`);
  const pc = PC(w, { 올리기: () => { throw new Error('부르면 안 됨'); } });
  const 앞 = git(w.origin, 'rev-parse', 'master');
  const r = await pc.받기();
  assert.deepEqual([r.코드, r.요약.패치], [0, [{ id, 할일: '검토 대기' }]]);
  assert.deepEqual(fs.readdirSync(path.join(pc.방, '대기패치', id)).sort(), ['manifest.json', 'patch.diff']);
  assert.equal(git(w.origin, 'rev-parse', 'master'), 앞);
  assert.equal(git(pc.작업본, 'status', '--porcelain'), '');
  assert.ok(!fs.existsSync(표) && !fs.existsSync(path.join(pc.작업본, 'tests', 'evil.test.js')) && !fs.existsSync(path.join(pc.방, '사본')));
  assert.equal(pc.알림.length, 0);
  const { 패치목록, 패치보기 } = 받기모듈();
  assert.deepEqual(패치목록(pc.옵션).map((x) => [x.상태, x.id, x.파일수]), [['검토 대기', id, 1]]);
  assert.match(await 패치보기(id, pc.옵션), /검사: 통과[\s\S]*evil\.test\.js/);
  assert.equal(await 패치보기('../../x', pc.옵션), null);
});

test('받기 사본(12-13 C: 공간): 사본을 못 치워도 ref는 지우고 결과는 그대로이며, 120분 지난 사본은 다음 회차 치우기가 등록까지 거둔다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/잠김.md', '글\n');
  const pc = PC(w, { 사본치우기: () => { throw Object.assign(new Error('잠김'), { code: 'EBUSY' }); } });
  const r = await pc.받기();
  assert.deepEqual(r.요약.패치, [{ id, 할일: '올림' }], '치우기 실패가 올린 결과를 덮지 않는다');
  assert.equal(git(pc.작업본, 'for-each-ref', 'refs/synk-auto-pull'), '', '치우기가 실패해도 임시 ref는 지운다');
  const 사본 = path.join(pc.방, '사본', id);
  assert.ok(fs.existsSync(사본), '시험 전제: 치우지 못한 사본이 남았다');
  assert.match(git(pc.작업본, 'worktree', 'list', '--porcelain'), new RegExp(id));
  const { 옛사본치우기, 설정, 옛사본나이ms } = 받기모듈();
  const c = 설정({ 작업본: pc.작업본, 집: pc.옵션.집, 로컬: pc.옵션.로컬 });
  assert.deepEqual(옛사본치우기(c, Date.now() + 110 * 60000).사본, [], '숨김실행 한도인 110분이 지나도 사본은 둔다');
  const 옛 = 옛사본치우기(c, Date.now() + 옛사본나이ms + 60000);
  assert.deepEqual([옛.사본, 옛.실패], [[id], []]);
  assert.ok(!fs.existsSync(사본));
  assert.doesNotMatch(git(pc.작업본, 'worktree', 'list', '--porcelain'), new RegExp(id), '등록도 거둔다(prune 없이)');
});

test('받기 사본(12-13 C: 공간): 회차 시작 때 오래된 사본 · 짝 잃은 ref만 걷고, 젊은 것 · 다른 이름 · 링크는 두며 정션 너머를 따라가지 않는다', async (t) => {
  const d = tmp(t, 'sweep');
  const 작업본 = path.join(d, 'repo');
  fs.mkdirSync(작업본);
  git(작업본, 'init', '-q', '-b', 'master');
  write(path.join(작업본, 'a.txt'), 'a\n');
  git(작업본, 'add', '-A'); git(작업본, 'commit', '-q', '-m', 'a');
  const { 옛사본치우기, 설정, 옛사본나이ms, 받기 } = 받기모듈();
  const c = 설정({ 작업본, 집: d, 로컬: d });
  const 사본방 = c.자리.사본;
  assert.deepEqual(옛사본치우기(c), { 사본: [], ref: [], 실패: [], 보류: null });
  assert.ok(!fs.existsSync(사본방), '사본 폴더가 없으면 만들지 않는다');
  const 지금 = Date.now();
  const 옛ms = 지금 - 옛사본나이ms - 60000;
  const 옛이름 = `name-queue-${옛ms}-0aabd55e`, 젊은이름 = `name-queue-${지금}-1234abcd`, 패치이름 = 'tip-judge-20261213010000-89abcdef';
  // 바깥 원본: 사본 안 정션이 가리킨다. 치워도 살아 있어야 한다
  const 바깥 = path.join(d, '바깥');
  write(path.join(바깥, '원본.txt'), '지키기\n');
  write(path.join(사본방, 옛이름, 'docs', 'x.md'), 'x\n');
  fs.symlinkSync(바깥, path.join(사본방, 옛이름, 'node_modules'), 'junction');
  write(path.join(사본방, 패치이름, 'f.txt'), 'f\n');
  write(path.join(사본방, 젊은이름, 'f.txt'), 'f\n');
  write(path.join(사본방, '다른이름', 'f.txt'), 'f\n');
  write(path.join(사본방, `name-queue-${옛ms}-ffffffff`), '파일\n');
  const 링크이름 = `name-queue-${옛ms}-eeeeeeee`;
  fs.symlinkSync(바깥, path.join(사본방, 링크이름), 'junction');
  const 머리 = git(작업본, 'rev-parse', 'HEAD');
  for (const n of [옛이름, `name-queue-${옛ms}-77777777`, 젊은이름, `name-queue-${지금 - 1000}-88888888`, 'other-ref', 패치이름]) git(작업본, 'update-ref', `refs/synk-auto-pull/${n}`, 머리);
  const 남은ref = () => git(작업본, 'for-each-ref', '--format=%(refname:lstrip=2)', 'refs/synk-auto-pull/').split('\n').filter(Boolean).sort();
  // 10분 뒤: 폴더는 모두 막 만들어져(폴더 시각) 두고, 이름 속 시각이 120분 넘은 짝 잃은 ref만 걷는다. 같은 이름 사본이 남은 ref는 둔다
  const r = 옛사본치우기(c, 지금 + 10 * 60000);
  assert.deepEqual([r.사본, r.ref, r.실패], [[], [`name-queue-${옛ms}-77777777`], []]);
  assert.deepEqual(남은ref(), [옛이름, `name-queue-${지금 - 1000}-88888888`, 젊은이름, 'other-ref', 패치이름].sort());
  // 120분 뒤: 이 도구 이름의 진짜 폴더와 그 ref를 걷는다(패치 ref는 느슨한 ref 파일 시각). 다른 이름 · 링크 · 파일과 정션 너머는 그대로다
  const 뒤 = 옛사본치우기(c, 지금 + 옛사본나이ms + 120000);
  assert.deepEqual([뒤.사본.sort(), 뒤.실패], [[옛이름, 젊은이름, 패치이름].sort(), []]);
  assert.ok(fs.existsSync(path.join(바깥, '원본.txt')), '정션 너머 원본은 그대로다');
  assert.ok(fs.existsSync(path.join(사본방, '다른이름')));
  assert.ok(fs.lstatSync(path.join(사본방, 링크이름)).isSymbolicLink(), '이름이 맞아도 링크는 건드리지 않는다');
  assert.ok(fs.existsSync(path.join(사본방, `name-queue-${옛ms}-ffffffff`)), '파일은 건드리지 않는다');
  assert.deepEqual(남은ref(), ['other-ref']);
  // 받기 회차가 시작 때 부른다: 짝 잃은 옛 ref 하나가 사라지고 요약에 남는다(사본 폴더가 없는 작업본에서도)
  try { fs.unlinkSync(path.join(사본방, 링크이름)); } catch { fs.rmdirSync(path.join(사본방, 링크이름)); }
  fs.rmSync(사본방, { recursive: true, force: true });
  const 끝옛 = `name-queue-${옛ms}-99999999`;
  git(작업본, 'update-ref', `refs/synk-auto-pull/${끝옛}`, 머리);
  const 회 = await 받기({ 작업본, 집: d, 로컬: d, 읽기: () => ({ present: false }), 알림: () => ({ ok: true }), 대기패치안함: true });
  assert.ok(회.요약.옛사본?.ref.includes(끝옛));
  assert.ok(!남은ref().includes(끝옛));
  assert.ok(!fs.existsSync(사본방), '받기 회차도 사본 폴더를 새로 만들지 않는다');
});

test('받기 사본(12-13 GPT GA4 · GA12 · r2 GA3 · GA4 · r3 GA1): 사본 방이나 그 위가 정션이거나 끊긴 정션이면 그 너머도 참조도 치우지 않고 까닭을 남기며, 시각을 모르는 묶인 패치 ref는 둔다', (t) => {
  const d = tmp(t, 'sweep-guard');
  const 작업본 = path.join(d, 'repo');
  fs.mkdirSync(작업본);
  git(작업본, 'init', '-q', '-b', 'master');
  write(path.join(작업본, 'a.txt'), 'a\n');
  git(작업본, 'add', '-A'); git(작업본, 'commit', '-q', '-m', 'a');
  const { 옛사본치우기, 설정, 옛사본나이ms } = 받기모듈();
  const c = 설정({ 작업본, 집: d, 로컬: d });
  const 지금 = Date.now();
  const 옛ms = 지금 - 옛사본나이ms - 60000;
  // 사본 방 자체가 바깥 보관 폴더를 가리키는 정션이다 — 바깥의 이름 꼴 폴더는 그대로여야 한다
  const 바깥 = path.join(d, '바깥 보관');
  write(path.join(바깥, `name-queue-${옛ms}-0aabd55e`, '원본.txt'), '지키기\n');
  fs.mkdirSync(path.dirname(c.자리.사본), { recursive: true });
  fs.symlinkSync(바깥, c.자리.사본, 'junction');
  const 머리 = git(작업본, 'rev-parse', 'HEAD');
  git(작업본, 'update-ref', `refs/synk-auto-pull/name-queue-${옛ms}-11111111`, 머리);
  const r = 옛사본치우기(c, 지금 + 3 * 60 * 60000);
  const 링크까닭 = '사본 방이나 그 위가 링크(정션)거나 폴더가 아니다';
  assert.deepEqual(r, { 사본: [], ref: [], 실패: [], 보류: 링크까닭 });
  assert.equal(fs.readFileSync(path.join(바깥, `name-queue-${옛ms}-0aabd55e`, '원본.txt'), 'utf8'), '지키기\n');
  // 정션 너머가 잠시 사라져 끊긴 정션이 되어도(짝 사본이 그 너머에 있을 수 있다) 참조를 걷지 않는다
  fs.renameSync(바깥, `${바깥} 잠시`);
  const 끊김 = 옛사본치우기(c, 지금 + 3 * 60 * 60000);
  assert.deepEqual(끊김, { 사본: [], ref: [], 실패: [], 보류: 링크까닭 });
  assert.match(git(작업본, 'for-each-ref', '--format=%(refname)', 'refs/synk-auto-pull/'), new RegExp(`name-queue-${옛ms}-11111111`));
  fs.renameSync(`${바깥} 잠시`, 바깥);
  try { fs.unlinkSync(c.자리.사본); } catch { fs.rmdirSync(c.자리.사본); }
  // 사본 방 위(.tmp/자동화서버)가 끊긴 정션이면 사본 방은 「없음」으로 나오지만 위 정션이 잡혀 참조를 걷지 않는다
  const 위 = path.dirname(c.자리.사본);
  const 위바깥 = path.join(d, '위 바깥');
  fs.mkdirSync(path.join(위바깥, path.basename(c.자리.사본), `name-queue-${옛ms}-11111111`), { recursive: true });
  fs.rmSync(위, { recursive: true, force: true });
  fs.symlinkSync(위바깥, 위, 'junction');
  fs.renameSync(위바깥, `${위바깥} 잠시`);
  assert.deepEqual(옛사본치우기(c, 지금 + 3 * 60 * 60000), { 사본: [], ref: [], 실패: [], 보류: 링크까닭 });
  assert.match(git(작업본, 'for-each-ref', '--format=%(refname)', 'refs/synk-auto-pull/'), new RegExp(`name-queue-${옛ms}-11111111`));
  fs.renameSync(`${위바깥} 잠시`, 위바깥);
  try { fs.unlinkSync(위); } catch { fs.rmdirSync(위); }
  // 묶인(packed) 패치 ref는 시각을 모르니 두고, 느슨한 옛 name-queue ref는 걷는다
  git(작업본, 'update-ref', 'refs/synk-auto-pull/tip-judge-20261213010000-89abcdef', 머리);
  git(작업본, 'pack-refs', '--all');
  const r2 = 옛사본치우기(c, 지금 + 3 * 60 * 60000);
  assert.deepEqual(r2.ref, [`name-queue-${옛ms}-11111111`]);
  assert.match(git(작업본, 'for-each-ref', '--format=%(refname)', 'refs/synk-auto-pull/'), /tip-judge-20261213010000-89abcdef/);
});

test('받기: 디자인 사진은 shots/로 되돌리고, 메일은 git 밖에 두며, 건강 스냅샷은 덮지 않고, 판단은 바뀌었을 때만 합친다', async (t) => {
  const w = await 세상(t);
  const E = (rel, text) => write(path.join(w.p.exports, ...rel.split('/')), text);
  E('design/2026-12-05/모음.json', '{"a":1}'); E('design/2026-12-05/shot__site-a.jpg', 'JPG'); E('design/2026-12-05/shot__.x.jpg', 'no'); E('design/2026-12-05/몰래.exe', 'no');
  E('mail-sweep/2026-12-05.md', '# 메일\n'); E('rsi/2026-12-05.json', '{"서버":1}'); E('rsi/2026-12-04.json', '{"서버":2}');
  E('rsi/workspace-decisions.json', JSON.stringify({ version: 1, 판단: [{ id: 'abcd', status: '안 함' }] }));
  const 합 = [];
  const pc = PC(w, { 판단합치기: (방, v) => 합.push([방, v]) });
  const 집 = path.join(w.d, 'home', 'Documents', 'SYNK-보관함', '디자인수집', '2026-12-05'), 로컬 = path.join(w.d, 'local', 'synk');
  write(path.join(로컬, 'rsi', 'snapshots', '2026-12-04.json'), '{"PC":1}');
  const r = await pc.받기();
  assert.equal(r.코드, 0, JSON.stringify(r));
  assert.equal(읽(path.join(집, 'shots', 'site-a.jpg')), 'JPG');
  assert.deepEqual(fs.readdirSync(집).sort(), ['shots', '모음.json'].sort());
  assert.equal(읽(path.join(로컬, 'mail-sweep', '2026-12-05.md')), '# 메일\n');
  assert.equal(읽(path.join(로컬, 'rsi', 'snapshots', '2026-12-04.json')), '{"PC":1}', 'PC 것을 지킨다');
  assert.equal(읽(path.join(로컬, 'rsi', 'snapshots', '2026-12-05.json')), '{"서버":1}');
  assert.deepEqual(합, [[path.join(로컬, 'rsi'), [{ id: 'abcd', status: '안 함' }]]]);
  assert.equal(git(pc.작업본, 'status', '--porcelain'), '', '메일은 작업본에 없다');
  await pc.받기();
  assert.equal(합.length, 1);
  // 같은 날 메일 요약이 늘면 바꾼다
  E('mail-sweep/2026-12-05.md', '# 메일\n더 긴 요약\n');
  const 뒤 = new Date(Date.now() + 5000); fs.utimesSync(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'), 뒤, 뒤);
  await pc.받기();
  assert.match(읽(path.join(로컬, 'mail-sweep', '2026-12-05.md')), /더 긴/);
});

test('받기: 상한을 넘는 것은 누락으로 적고 패치 두 파일은 함께만 고르며, 서버에 못 붙으면 2다', async (t) => {
  const { 받을목록, 받을칸인가, 설정, 받기 } = 받기모듈();
  const d = tmp(t, 'list');
  const c = 설정({ 작업본: d, 집: d, 로컬: d });
  const P = 'patches/tip-judge-20261205010000-00000000';
  const e = (rel, size) => ({ rel, size, mtime: 1 });
  const r = 받을목록([e(`${P}/manifest.json`, 10), e(`${P}/patch.diff`, 100), e('design/2026-12-05/모음.json', 5), e('design/2026-12-05/판.json', 5000)], c, { 예산: 50, 파일상한: 1000 });
  assert.deepEqual(r.받을.map((x) => x.rel), ['design/2026-12-05/모음.json']);
  assert.equal(r.누락.length, 2);
  for (const bad of ['patches/x/manifest.json', `${P}/evil.sh`, 'mail-sweep/../x.md', 'rsi/x.json', 'design/2026-12-05/shot__../x.jpg', 'etc/passwd']) assert.equal(받을칸인가(bad), false, bad);
  const x = await 받기({ 작업본: d, 집: d, 로컬: d, 노드: { currentAddress: async () => { throw new Error('NODE_NOT_RUNNING'); } }, 알림: () => { throw new Error('실제 알림 금지'); }, 올리기: () => { throw new Error('실제 올리기 금지'); } });
  assert.equal(x.코드, 2);
  assert.match(x.알림[0], /NODE_NOT_RUNNING/);
});

test('받기: 서버 읽기 프로그램은 JSON 요청만 받고, 링크를 따라가지 않으며, 정한 네 칸만 읽는다(GC2 · GE1 · CB3 · GB7)', async (t) => {
  const src = 읽(읽기글);
  assert.doesNotMatch(src, /O_WRONLY|O_RDWR|O_CREAT|os\.remove|os\.unlink|subprocess|\bexec\(|\beval\(|compile\(|__import__/);
  const { 원격요청 } = 받기모듈();
  assert.deepEqual(JSON.parse(원격요청({ mode: 'list', root: '/etc', code: 'x' })), { mode: 'list' });
  assert.deepEqual(JSON.parse(원격요청({ mode: 'read', root: '/etc', rels: ['a'], fileLimit: 1, cap: 2, maxFiles: 3 })), { mode: 'read', rels: ['a'], fileLimit: 1, cap: 2, maxFiles: 3 });
  assert.throws(() => 원격요청({ mode: 'exec' }), /BAD_REQUEST/);
  const python = 파이썬찾기();
  assert.ok(python, '이 시험에는 python이 있어야 한다');
  function 내보내기읽기(뿌리, 입력) {
    const r = spawnSync(python, ['-I', 읽기글], {
      input: typeof 입력 === 'string' ? 입력 : JSON.stringify(입력), encoding: 'utf8',
      env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: 뿌리 },
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  const d = tmp(t, 'remote'), 뿌리 = path.join(d, 'exports'), 비밀 = path.join(d, 'secret');
  const P = 'patches/tip-judge-20261205010000-00000000';
  assert.deepEqual(내보내기읽기(뿌리, { mode: 'list' }), { present: false, entries: [] });
  write(path.join(뿌리, 'design', '2026-12-04', '모음.json'), '{"ok":1}');
  write(path.join(뿌리, 'design', '2026-12-04', '.숨김.json'), 'x');
  write(path.join(뿌리, 'mail-sweep', '2026-12-04.md'), '# 메일\n');
  write(path.join(뿌리, 'mail-sweep', '깊은', 'x.md'), 'x');
  write(path.join(뿌리, ...P.split('/'), 'patch.diff'), 'diff\r\n');
  write(path.join(뿌리, '다른칸', 'x.md'), 'x');
  write(path.join(비밀, '모음.json'), '{"secret":1}');
  fs.symlinkSync(비밀, path.join(뿌리, 'design', '2026-12-05'), process.platform === 'win32' ? 'junction' : 'dir');
  let 파일링크 = true;
  try { fs.symlinkSync(path.join(비밀, '모음.json'), path.join(뿌리, 'design', '2026-12-04', '실측.json'), 'file'); } catch (e) { if (e.code !== 'EPERM') throw e; 파일링크 = false; t.diagnostic('이 PC에서 파일 링크를 만들 수 없음 — 아래에서 여는 깃발로 확인'); }
  const 목 = 내보내기읽기(뿌리, { mode: 'list', root: 비밀 });
  assert.equal(목.present, true);
  assert.deepEqual(목.entries.map((e) => e.rel).sort(), [`${P}/patch.diff`, 'design/2026-12-04/모음.json', 'mail-sweep/2026-12-04.md'].sort(), '링크 · 숨김 · 딴 칸은 목록에 없고, 요청의 root는 무시한다');
  const 하나 = 목.entries.find((e) => e.rel.startsWith('design/'));
  assert.deepEqual([하나.size, Math.abs(하나.mtime - fs.statSync(path.join(뿌리, 'design', '2026-12-04', '모음.json')).mtimeMs) < 2], [8, true]);
  const 읽어 = (rels, o = {}) => 내보내기읽기(뿌리, { mode: 'read', root: 비밀, rels, fileLimit: 1 << 20, cap: 1 << 20, ...o }).files;
  const [a, b, c] = 읽어(['design/2026-12-04/모음.json', 'design/2026-12-05/모음.json', `${P}/patch.diff`]);
  assert.deepEqual([Buffer.from(a.body, 'base64').toString(), a.size, a.sha256], ['{"ok":1}', 8, sha('{"ok":1}')]);
  assert.equal(b.error, 'NOT_FOLDER', '중간 링크');
  assert.equal(Buffer.from(c.body, 'base64').toString(), 'diff\r\n');
  if (파일링크) assert.equal(읽어(['design/2026-12-04/실측.json'])[0].error, 'UNREADABLE', '최종 파일 링크');
  // 최종 파일과 폴더를 여는 깃발에 링크 거부가 들어 있다(파일 링크를 못 만드는 PC에서도 본다)
  const 깃발 = spawnSync(python, ['-I', '-c', `import os, runpy
os.O_NOFOLLOW, os.O_DIRECTORY, os.O_NONBLOCK = 1 << 20, 1 << 21, 1 << 22
m = runpy.run_path(${JSON.stringify(읽기글)})
assert m['FLAGS'] & os.O_NOFOLLOW and m['FLAGS'] & os.O_NONBLOCK and not m['FLAGS'] & 3
assert m['DIRFLAGS'] & os.O_NOFOLLOW and m['DIRFLAGS'] & os.O_DIRECTORY
assert m['ROOT'] == '/srv/synk-auto/exports'
calls = []
g = m['open_file'].__globals__
g['DIR_FD'], g['os'] = True, os
real = os.open
os.open = lambda p, f, **k: calls.append((p, f, k)) or 9
m['open_file']('a', 5); m['open_dir']('b', 5)
os.open = real
assert calls == [('a', m['FLAGS'], {'dir_fd': 5}), ('b', m['DIRFLAGS'], {'dir_fd': 5})], calls
`], { encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'SYNK_AUTO_EXPORTS_DIR')) });
  assert.equal(깃발.status, 0, 깃발.stderr);
  for (const bad of ['../secret/모음.json', 'design/../../secret/모음.json', 'design/2026-12-04/.숨김.json', '다른칸/x.md', 'design/2026-12-04', 'mail-sweep/깊은/x.md', '/etc/passwd', 'design\\x\\y', 5, null]) assert.equal(읽어([bad])[0].error, 'BAD_PATH', String(bad));
  assert.deepEqual(읽어(['design/2026-12-04/없음.json', 'design/2020-01-01/모음.json']).map((x) => x.error), ['GONE', 'GONE']);
  assert.equal(읽어(['design/2026-12-04/모음.json'], { fileLimit: 7 })[0].error, 'TOO_LARGE');
  assert.deepEqual(읽어(['design/2026-12-04/모음.json', 'mail-sweep/2026-12-04.md'], { cap: 10 }).map((x) => x.error || 'ok'), ['ok', 'TOO_LARGE'], '남은 예산을 지킨다');
  assert.equal(읽어(['a', 'b', 'c'], { maxFiles: 2 }).length, 2);
  const 표 = path.join(d, 'pwned');
  for (const bad of [`open(${JSON.stringify(표)}, 'w').write('x')`, '', '[]', '{"mode":"exec"}', '{"mode":"read"}', '{"mode":"read","rels":[],"cap":"x"}', '{"mode":"read","rels":[],"cap":-1}']) assert.equal(내보내기읽기(뿌리, bad).error, 'BAD_REQUEST', bad);
  assert.ok(!fs.existsSync(표), '표준 입력은 코드로 실행되지 않는다');
  // 받기 → (ssh 자리에) 실제 읽기 프로그램까지 이어서
  const w = await 세상(t);
  write(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'), '# 이음\n');
  const 열쇠 = write(path.join(d, 'key'), 'x'), 부름 = [];
  const 노드 = { currentAddress: async () => '1.2.3.4', pullSshArgs: (x) => ['-i', 'k', `synk-auto-pull@${x}`], PULL_KEY: 열쇠, KNOWN: 열쇠 };
  const r = await PC(w, { 읽기: null, 노드, 실행: (cmd, args, o) => { 부름.push([cmd, args.at(-1), o.input]); return spawnSync(python, ['-I', 읽기글], { ...o, env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: w.p.exports } }); } }).받기();
  assert.equal(r.코드, 0, JSON.stringify(r));
  assert.equal(읽(path.join(w.d, 'local', 'synk', 'mail-sweep', '2026-12-05.md')), '# 이음\n');
  assert.deepEqual(부름.map((x) => x.slice(0, 2)), [['ssh', 'synk-auto-pull@1.2.3.4'], ['ssh', 'synk-auto-pull@1.2.3.4']], '원격 명령을 붙이지 않는다');
  for (const x of 부름) assert.ok(JSON.parse(x[2]).mode, 'JSON만 보낸다');
});

test('받기예약.ps1: 30분마다 운영 사본의 받기를 걸고, 같은 이름의 남의 예약은 덮지 않는다', () => {
  const s = 읽(path.join(AUTO, '받기예약.ps1'));
  assert.equal(s.charCodeAt(0), 0xfeff, 'Windows PowerShell 5.1이 한글을 읽게 BOM을 둔다');
  assert.match(s, /\$name = 'SYNK 자동화 서버 받기'/);
  assert.match(s, /RepetitionInterval \(New-TimeSpan -Minutes 30\)/);
  assert.match(s, /\[switch\]\$Apply, \[switch\]\$Remove/);
  assert.match(s, /Description -cne \$marker\) \{ throw/);
  assert.doesNotMatch(s, /서버 자동화 받기|server-ops/);
});

test('받기예약.ps1: 바로올리기 95분과 숨김실행 110분을 보장하고 예약 종료와 사본 정리는 120분으로 둔다', () => {
  const { 바로올리기한도ms, 옛사본나이ms } = 받기모듈();
  const s = 읽(path.join(AUTO, '받기예약.ps1'));
  const 인자 = s.match(/'-X utf8 -B "\{0\}" --한도 (\d+) "\{1\}"' -f \$launcher, \$script/);
  assert.ok(인자, '숨김실행에 한도를 명시한다');
  const 숨김실행한도ms = Number(인자[1]) * 1000;
  assert.equal(바로올리기한도ms, 95 * 60000);
  assert.equal(숨김실행한도ms, 6600 * 1000);
  assert.equal(옛사본나이ms, 120 * 60000);
  assert.match(s, /-ExecutionTimeLimit \(New-TimeSpan -Minutes 120\)/);
  assert.ok(옛사본나이ms >= 숨김실행한도ms && 숨김실행한도ms > 바로올리기한도ms);
});

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('회귀 GC6: 옆 세션이 FETCH_HEAD를 다른 가지로 바꿔도 origin/master를 바탕으로 올린다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'origin-chief', 'docs/오리진/작업장부.md', '# 장부\n\n| 날짜 | 회차 |\n|---|---|\n| 12-05 | 총괄 |\n| 12-04 | 총괄 |\n');
  const pc = PC(w);
  git(w.seed, 'checkout', '-q', '-b', 'other'); write(path.join(w.seed, 'docs/오리진/작업장부.md'), '딴 글\n'); git(w.seed, 'add', '-A'); git(w.seed, 'commit', '-q', '-m', 'o'); git(w.seed, 'push', '-q', w.origin, 'other'); git(w.seed, 'checkout', '-q', 'master');
  git(pc.작업본, 'fetch', '-q', 'origin', 'other');
  const 앞 = git(pc.작업본, 'rev-parse', 'FETCH_HEAD');
  assert.deepEqual((await pc.받기()).요약.패치, [{ id, 할일: '올림' }]);
  assert.equal(git(pc.작업본, 'rev-parse', 'FETCH_HEAD'), 앞, '공용 FETCH_HEAD를 쓰지도 바꾸지도 않는다');
  assert.equal(git(pc.작업본, 'for-each-ref', 'refs/synk-auto-pull'), '');
});

test('회귀 GC7: 바꾸기 직전에 PC 디자인 파일이 새로워졌으면 덮지 않는다', async (t) => {
  const w = await 세상(t);
  const 서버 = write(path.join(w.p.exports, 'design', '2026-12-05', '모음.json'), '{"서버":1}');
  const 집 = path.join(w.d, 'home', 'Documents', 'SYNK-보관함', '디자인수집', '2026-12-05', '모음.json');
  const 때 = (분) => new Date(지금ms + 분 * 60e3);
  for (const [이름, 바꾸기, 남음] of [
    ['더 새로 저장', (f) => { fs.writeFileSync(f, '{"PC":2}'); fs.utimesSync(f, 때(2), 때(2)); }, '{"PC":2}'],
    ['내용만 바뀜', (f) => { fs.writeFileSync(f, '{"PC":3}'); fs.utimesSync(f, 때(0), 때(0)); }, '{"PC":3}'],
    ['시각만 새로움', (f) => fs.utimesSync(f, 때(5), 때(5)), '{"PC":0}'],
    ['그대로', () => {}, '{"서버":1}'],
  ]) {
    write(집, '{"PC":0}'); fs.utimesSync(집, 때(0), 때(0)); fs.utimesSync(서버, 때(1), 때(1));
    const r = await PC(w, { 직전: 바꾸기 }).받기();
    assert.deepEqual([r.코드, 읽(집), fs.readdirSync(path.dirname(집))], [0, 남음, ['모음.json']], 이름);
  }
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GE6: 옛 서버 스냅샷이 PC의 더 새 판단을 되돌리거나 지우지 않는다', async (t) => {
  const { 판단고르기 } = 받기모듈();
  const 로컬판 = { 받은때: '2026-12-05T03:00:00Z', 판단: [
    { id: 'aaaa', status: '할게요', decidedAt: '2026-12-05T02:00:00Z', 출처: '워크스페이스' }, { id: 'bbbb', status: '안 함', decidedAt: '2026-12-01T00:00:00Z' },
    { id: 'cccc', status: '안 함', decidedAt: '2026-12-05T02:30:00Z', 출처: '워크스페이스' }, { id: 'dddd', status: '안 함', decidedAt: '2026-12-05T02:30:00Z', 출처: '솔리오' }] };
  const 서버판 = { 받은때: '2026-12-05T01:00:00Z', 판단: [{ id: 'aaaa', status: '안 함', decidedAt: '2026-12-01T00:00:00Z' }, { id: 'bbbb', status: '할게요', decidedAt: '2026-12-04T00:00:00Z' }, { id: 'eeee', status: '안 함', decidedAt: '2026-12-04T00:00:00Z' }] };
  const 표 = (v) => Object.fromEntries(v.map((d) => [d.id, d.status]));
  assert.deepEqual(표(판단고르기(서버판, 로컬판)), { aaaa: '할게요', bbbb: '할게요', eeee: '안 함', cccc: '안 함' });
  assert.deepEqual(표(판단고르기({ ...서버판, 받은때: '2026-12-05T04:00:00Z' }, 로컬판)), { aaaa: '할게요', bbbb: '할게요', eeee: '안 함' }, '더 새 서버 판에서 빠진 옛 줄은 되살리지 않는다');
  for (const k of ['시각', 'at', 'updatedAt', '판단시각', '날짜']) assert.equal(판단고르기({ 판단: [{ 항목: 'x', [k]: '2026-12-01', v: 1 }] }, { 판단: [{ 항목: 'x', [k]: '2026-12-02', v: 2 }] })[0].v, 2, k);
  assert.deepEqual(판단고르기(서버판, null), 서버판.판단);
  // 실제 판단쓰기와 이어서
  const w = await 세상(t);
  const { 판단쓰기, 제안아이디 } = require('../tools/크레딧작업/자기개선동기.js');
  const 방 = path.join(w.d, 'local', 'synk', 'rsi'), f = path.join(방, 'workspace-decisions.json');
  const id = 제안아이디('시험 제안', '시험');
  fs.mkdirSync(방, { recursive: true });
  판단쓰기(방, [{ id, status: '안 함', decidedAt: '2026-12-05T02:00:00Z' }]);
  assert.equal(JSON.parse(읽(f)).판단.length, 1, `쓸 수 있는 제안 번호: ${id}`);
  write(path.join(w.p.exports, 'rsi', 'workspace-decisions.json'), JSON.stringify({ version: 1, 받은때: '2026-12-04T00:00:00Z', 판단: [] }));
  assert.equal((await PC(w, { 판단합치기: (d, v) => 판단쓰기(d, v) }).받기()).코드, 0);
  assert.deepEqual(JSON.parse(읽(f)).판단.map((x) => [x.id, x.status]), [[id, '안 함']], '서버의 옛 빈 목록이 지우지 않는다');
});

test('r2 GE7: 디자인 파일은 공유 잠금을 쥔 채 바꾸고, 다른 쪽이 쥐고 있으면 덮지 않고 다음 회차로 미룬다', async (t) => {
  const w = await 세상(t);
  const 서버 = write(path.join(w.p.exports, 'design', '2026-12-05', '판.json'), '{"서버":1}');
  const 뿌리 = path.join(w.d, 'home', 'Documents', 'SYNK-보관함', '디자인수집'), 집 = write(path.join(뿌리, '2026-12-05', '판.json'), '{"PC":0}'), 잠금 = path.join(뿌리, '.design.lock');
  const 때 = (분) => new Date(지금ms + 분 * 60e3);
  fs.utimesSync(집, 때(0), 때(0)); fs.utimesSync(서버, 때(1), 때(1));
  write(잠금, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  const r = await PC(w).받기();
  assert.deepEqual([r.코드, r.요약.실패, 읽(집)], [1, ['design/2026-12-05/판.json(DESIGN_BUSY)'], '{"PC":0}']);
  fs.rmSync(잠금);
  let 쥠 = false;
  assert.equal((await PC(w, { 직전: () => { 쥠 = fs.existsSync(잠금); } }).받기()).코드, 0);
  assert.deepEqual([쥠, 읽(집), fs.existsSync(잠금)], [true, '{"서버":1}', false]);
});

test('r2 CE2 · GE13: 깨진 manifest도 목록과 보기에 나오고, 화면에 내는 모든 글에서 제어 글자를 지운다', async (t) => {
  const w = await 세상(t);
  const pc = PC(w), { 패치목록, 패치보기 } = 받기모듈();
  const 놓 = (id, manifest, 까닭 = '검사에서 막힘') => { const d = path.join(pc.방, '충돌', id); write(path.join(d, 'manifest.json'), manifest); write(path.join(d, 'patch.diff'), 'diff \u001b[31m빨강‮거꾸로\n둘째 줄\n'); write(path.join(d, '까닭.json'), JSON.stringify({ 까닭 })); };
  const id = (n) => `tip-judge-20261205010000-0000000${n}`;
  놓(id(1), '{깨짐');
  놓(id(2), JSON.stringify({ files: 'a\u001b[2Jb', jobId: 'x\u001b]0;제목\u0007⁦', baseSha: '\u009bab', createdAt: '때\r\n가짜 줄' }), '까\u001b닭\n둘째');
  놓(id(3), JSON.stringify({ files: { a: 1 } }));
  놓(id(4), JSON.stringify({ files: ['가‮나', 5, null] }));
  놓(id(5), 'null');
  const l = 패치목록(pc.옵션);
  assert.deepEqual(l.map((x) => x.id), [1, 2, 3, 4, 5].map(id));
  assert.deepEqual([l[0].작업, l[0].파일수, l[0].만든때, l[0].까닭, l[4].작업], ['(깨진 manifest)', 0, null, '검사에서 막힘', '(깨진 manifest)']);
  const 나쁨 = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
  for (const x of l) for (const v of Object.values(x)) { assert.doesNotMatch(String(v), 나쁨); assert.doesNotMatch(String(v), /\n/); }
  for (let n = 1; n <= 5; n += 1) {
    const 글 = await 패치보기(id(n), pc.옵션);
    assert.doesNotMatch(글, 나쁨, String(n));
    assert.match(글, /검사: 막힘[\s\S]*둘째 줄/);
    assert.equal(글.includes('(files 형식 오류)'), n !== 4, String(n));
  }
  assert.doesNotMatch(await 패치보기(id(2), pc.옵션), /^가짜 줄/m, '한 줄 칸에 새 줄을 끼워 넣지 못한다');
});

const 자문자료 = [
  ['MAIL', 'mail-sweep/motif-mail-advisory.json', 'synk-motif-mail-advisory/v1'],
  ['FLUENCY', 'telemetry/fluency-advisory.json', 'synk-fluency-advisory/v1'],
];
const 빈자문 = schema => ({ schema, updatedAt: '2026-12-20T00:00:00Z', total: 0, hits: 0, misses: 0,
  agreed: 0, disagreed: 0, byVerdict: {} });
const 자문환경 = w => ({
  SYNK_MAIL_ADVISORY_STATS: path.join(w.d, 'MAIL.json'),
  SYNK_FLUENCY_ADVISORY_STATS: path.join(w.d, 'FLUENCY.json'),
});

test('메일과 댓글 자문 수신 경로가 PC 기록 파일과 같거나 하드 링크이면 교체를 거부한다', async t => {
  const w = await 세상(t);
  const pc = PC(w);
  const real = path.join(w.d, 'stats'), linked = path.join(w.d, 'alias');
  fs.mkdirSync(real);
  fs.symlinkSync(real, linked, process.platform === 'win32' ? 'junction' : 'dir');
  for (const [name, rel, schema] of 자문자료) {
    const summary = 빈자문(schema);
    const local = path.join(real, name + '.json'), alias = local + '.link';
    const file = write(path.join(w.p.exports, rel), JSON.stringify(summary));
    const receive = (src, dest) => pc.받기({ env: {
      ...자문환경(w),
      [`SYNK_${name}_ADVISORY_STATS`]: src, [`SYNK_${name}_ADVISORY_SERVER_STATS`]: dest,
    } });
    const first = await receive(path.join(linked, path.basename(local)), local);
    assert.deepEqual(first.요약.실패, [rel + '(ADVISORY_PATH_CONFLICT)']);
    assert.equal(fs.existsSync(local), false);
    const original = JSON.stringify({ ...summary, recordedKeys: ['a'.repeat(16)] });
    write(local, original);
    fs.utimesSync(local, 1, 1);
    fs.linkSync(local, alias);
    for (const dest of [local, alias]) {
      const r = await receive(local, dest);
      assert.deepEqual(r.요약.실패, [rel + '(ADVISORY_PATH_CONFLICT)']);
      assert.equal(r.코드, 1);
      assert.equal(읽(local), original);
      assert.equal(읽(dest), original);
    }
    fs.unlinkSync(file);
  }
});

test('메일과 댓글 자문이 상대쪽 PC 통계를 덮으려 하면 양방향 모두 거부하고 recordedKeys를 보존한다', async t => {
  const w = await 세상(t);
  const pc = PC(w);
  for (const [name, rel, schema] of 자문자료) {
    const [other, , otherSchema] = 자문자료.find(([key]) => key !== name);
    const env = 자문환경(w);
    const local = env[`SYNK_${other}_ADVISORY_STATS`];
    const original = JSON.stringify({ ...빈자문(otherSchema), recordedKeys: ['a'.repeat(16)] });
    write(local, original);
    fs.utimesSync(local, 1, 1);
    const file = write(path.join(w.p.exports, rel), JSON.stringify(빈자문(schema)));
    const r = await pc.받기({ env: { ...env, [`SYNK_${name}_ADVISORY_SERVER_STATS`]: local } });
    assert.deepEqual(r.요약.실패, [rel + '(ADVISORY_PATH_CONFLICT)']);
    assert.equal(r.코드, 1);
    assert.equal(읽(local), original);
    fs.unlinkSync(file);
  }
});

test('메일과 댓글 자문이 같은 서버 수신 파일을 쓰면 양쪽 모두 폴더를 만들기 전에 거부한다', async t => {
  const w = await 세상(t);
  const dest = path.join(w.d, 'shared', 'server.json');
  const pc = PC(w, { env: 자문환경(w), 메일자문: dest, fluency자문: dest });
  for (const [, rel, schema] of 자문자료) write(path.join(w.p.exports, rel), JSON.stringify(빈자문(schema)));
  for (const 미리보기 of [true, false]) {
    const r = await pc.받기({ 미리보기 });
    assert.deepEqual(r.요약.실패.sort(), 자문자료.map(([, rel]) => rel + '(ADVISORY_PATH_CONFLICT)').sort());
    assert.equal(fs.existsSync(path.dirname(dest)), false);
  }
});

test('끊긴 정션이 미생성 자문 수신 폴더를 가리키면 미리보기와 실행 모두 폴더 생성 없이 거부한다', async t => {
  const w = await 세상(t);
  const [, rel, schema] = 자문자료[0];
  const dir = path.join(w.d, 'missing'), link = path.join(w.d, 'alias');
  fs.symlinkSync(dir, link, process.platform === 'win32' ? 'junction' : 'dir');
  write(path.join(w.p.exports, rel), JSON.stringify(빈자문(schema)));
  const pc = PC(w, { env: {
    ...자문환경(w),
    SYNK_MAIL_ADVISORY_STATS: path.join(link, 'sub', 'stats.json'),
    SYNK_MAIL_ADVISORY_SERVER_STATS: path.join(dir, 'sub', 'stats.json'),
  } });
  for (const 미리보기 of [true, false]) {
    const r = await pc.받기({ 미리보기 });
    assert.deepEqual(r.요약.실패, [rel + '(ADVISORY_PATH_CONFLICT)']);
    assert.equal(fs.existsSync(dir), false);
  }
});

test('메일 자문은 날짜별 요약과 따로 받고 검증한 최신 숫자만 PC 서버 수신 파일에 둔다', async t => {
  const w = await 세상(t);
  const rel = 'mail-sweep/motif-mail-advisory.json';
  const { 받을칸인가, 설정, PC자리 } = 받기모듈();
  assert.equal(받을칸인가(rel), true);
  for (const wrong of ['mail-sweep/other.json', 'mail-sweep/motif-mail-advisory.json.bak', 'mail-sweep/../motif-mail-advisory.json']) {
    assert.equal(받을칸인가(wrong), false);
  }
  const local = path.join(w.d, 'mail-local.json'), dest = path.join(w.d, 'telemetry', 'motif-mail-advisory-server.json');
  const pc = PC(w, { env: { ...자문환경(w), SYNK_MAIL_ADVISORY_SERVER_STATS: dest, SYNK_MAIL_ADVISORY_STATS: local } });
  const c = 설정(pc.옵션);
  assert.equal(PC자리(rel, c), dest);
  const daily = 'mail-sweep/2026-12-20.md';
  write(path.join(w.p.exports, daily), '오늘 메일');
  write(local, 'local');
  const summary = { schema: 'synk-motif-mail-advisory/v1', updatedAt: '2026-12-20T00:00:00Z',
    total: 1, hits: 1, misses: 0, agreed: 1, disagreed: 0, byVerdict: { review: { total: 1, hits: 1, agreed: 1 } } };
  const file = path.join(w.p.exports, rel);
  let ms = 지금ms;
  const receive = async data => {
    write(file, JSON.stringify(data));
    const when = new Date(ms += 60000);
    fs.utimesSync(file, when, when);
    return (await pc.받기()).요약;
  };
  assert.deepEqual((await receive(summary)).꼴틀림, []);
  assert.equal(읽(PC자리(daily, c)), '오늘 메일');
  assert.deepEqual(JSON.parse(읽(dest)), { ...summary, updatedAt: '2026-12-20T00:00:00.000Z' });
  const next = { ...summary, total: 2, misses: 1, byVerdict: { ...summary.byVerdict, skip: { total: 1, hits: 0, agreed: 0 } } };
  await receive(next);
  assert.equal(JSON.parse(읽(dest)).total, 2);
  const before = 읽(dest);
  const previousMtime = fs.statSync(dest).mtimeMs;
  const stale = await receive({ ...summary, updatedAt: '2026-12-19T23:59:59Z' });
  assert.ok(fs.statSync(file).mtimeMs > previousMtime);
  assert.equal(stale.그대로, 1);
  assert.equal(읽(dest), before);
  assert.equal(fs.statSync(dest).mtimeMs, previousMtime);
  for (const extra of [{ recordedKeys: [] }, { subject: 'private' }, { hits: 0 }, { schema: 'synk-fluency-advisory/v1' },
    { byVerdict: { review: { ...summary.byVerdict.review, sender: 'private' } } }, { text: 'x'.repeat(32769) }]) {
    assert.deepEqual((await receive({ ...summary, ...extra })).꼴틀림, [rel + '(SHAPE)']);
    assert.equal(읽(dest), before);
  }
  assert.equal(읽(local), 'local');
  const outside = path.join(w.d, 'outside');
  fs.renameSync(path.dirname(dest), outside);
  fs.symlinkSync(outside, path.dirname(dest), process.platform === 'win32' ? 'junction' : 'dir');
  assert.deepEqual((await receive(summary)).실패, [rel + '(SYMLINK_REJECTED)']);
  assert.equal(읽(path.join(outside, path.basename(dest))), before);
});
