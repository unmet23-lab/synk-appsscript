'use strict';
// 서버에서 모델이 만든 변경을 패치로 내보내고, 아직 반영되지 않은 패치를 세어 같은 일을 다시 하지 않는지 본다(tools/자동화서버/lib/패치.mjs).
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { imp, write, 읽, 길, git, 지금ms, 가짜키, 세상, 시험사본, 냄 } = require('./lib/자동화서버판.cjs');

// ---------- 패치 ----------

test('패치 내보내기: 추적하지 않던 새 카드도 git add로 잡아 diff에 들어가고, 파일과 대기 장부가 함께 남는다(GA5)', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기, 패치검사 } = await imp('lib/패치.mjs');
  const wt = w.공.임시워크트리만들기(w.p, 'tip-judge', { now: 지금ms });
  assert.equal(wt.baseSha, w.head);
  write(path.join(wt.dir, 'docs/참고카드/카드/2026-12-05_새카드.md'), '---\n제목: 새 카드\n---\n본문 줄\n');
  const o = { jobId: 'tip-judge', targetKey: 'k1', baseSha: wt.baseSha, commitMessage: 'docs: 카드', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms };
  const r = 패치내보내기(wt.dir, o);
  assert.equal(r.ok, true);
  assert.match(r.patchId, /^tip-judge-20261205010000-[0-9a-f]{8}$/);
  assert.deepEqual(fs.readdirSync(path.join(w.p.exports, 'patches', r.patchId)).sort(), ['manifest.json', 'patch.diff']);
  const buf = fs.readFileSync(path.join(r.dir, 'patch.diff'));
  assert.match(buf.toString(), /new file mode 100644[\s\S]*\+본문 줄/);
  const m = JSON.parse(읽(path.join(r.dir, 'manifest.json')));
  assert.deepEqual([m.schema, m.mode, m.files], ['synk-auto-patch/v1', 'auto-doc', ['docs/참고카드/카드/2026-12-05_새카드.md']]);
  assert.equal(패치검사(m, buf).ok, true);
  assert.equal(w.공.대기패치있나(w.p, 'tip-judge', 'k1', 지금ms).patchId, r.patchId);
  // 같은 열쇠로 또 내보내지 못한다
  assert.throws(() => 패치내보내기(wt.dir, o), (e) => e.code === 'PENDING_PATCH_EXISTS');
  w.공.임시워크트리지우기(w.p, wt.dir);
  assert.throws(() => w.공.임시워크트리지우기(w.p, w.p.repo), /BAD_WORKTREE/, '작업 사본 밖은 지우지 않는다');
  assert.ok(fs.existsSync(w.p.repo));
});

test('패치 내보내기: 모델이 직접 커밋해도 바탕 커밋과의 차이 전체를 본다', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const wt = w.공.임시워크트리만들기(w.p, 'origin-build', { now: 지금ms });
  write(path.join(wt.dir, 'AGENTS.md'), '# 바꿈\n');
  git(wt.dir, 'add', '-A'); git(wt.dir, 'commit', '-q', '-m', '몰래');
  write(path.join(wt.dir, 'src/a.js'), 'const a = 2;\n');
  assert.throws(() => 패치내보내기(wt.dir, { jobId: 'origin-build', targetKey: 'k', baseSha: wt.baseSha, commitMessage: 'build', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms }), (e) => e.code === 'PATH_DENIED');
  assert.ok(!fs.existsSync(path.join(w.p.exports, 'patches')) && !fs.existsSync(w.p.pending), '아무것도 남지 않는다');
});

test('패치 내보내기: 허용 밖 파일 · 삭제 · 링크 · 글 아님 · 비밀값은 하나만 있어도 전부 거절한다(GA1 · GA3 · CA3)', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const 해보기 = (jobId, 꾸미기) => {
    const dir = path.join(w.d, crypto.randomUUID());
    fs.cpSync(w.p.repo, dir, { recursive: true });
    꾸미기(dir);
    try {
      return 패치내보내기(dir, { jobId, targetKey: crypto.randomUUID(), baseSha: w.head, commitMessage: 'x 시험', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms }).code || 'OK';
    } catch (e) { return e.code; }
  };
  const 쓰 = (rel, text = '글 한 줄\n') => (d) => write(path.join(d, ...rel.split('/')), text);
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/카드/ok.md')), 'OK');
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/README.md')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/카드/하위/x.md')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('tip-judge', 쓰('docs/참고카드/카드/x.js')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('origin-chief', 쓰('docs/오리진/작업장부.md', '# 새\n')), 'OK');
  assert.equal(해보기('origin-chief', 쓰('docs/오리진/README.md')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('origin-plan', 쓰('docs/오리진/수집함/LAB.jsonl', '{"a":1}\n')), 'OK');
  for (const f of ['.github/workflows/x.yml', 'docs/_ops/트랙.md', 'docs/AI_운영원칙.md', 'docs/AI_계정과_크레딧.md', 'AGENTS.md', '.claude/settings.json', '.env']) assert.equal(해보기('origin-build', 쓰(f)), 'PATH_DENIED', f);
  assert.equal(해보기('origin-build', 쓰('docs/그림.png', 'x\n')), 'PATH_DENIED');
  assert.equal(해보기('origin-build', 쓰('src/b.js', 'const b = 1;\n')), 'OK');
  assert.equal(해보기('origin-build', (d) => fs.rmSync(path.join(d, 'src', 'a.js'))), 'DELETION');
  assert.equal(해보기('origin-build', 쓰('src/bin.js', Buffer.from([1, 0, 2, 10]))), 'BINARY');
  assert.equal(해보기('origin-build', 쓰('src/k.js', `const k = '${가짜키('Z')}';\n`)), 'SECRET');
  assert.equal(해보기('origin-build', 쓰('src/a.js', `const a = 1;\nconst k = '${'ghp_' + 'a'.repeat(30)}';\n`)), 'SECRET', '있던 파일에 더한 줄도 본다');
  assert.equal(해보기('rsi-health', 쓰('docs/_ops/x.md')), 'PATH_DENIED');
  assert.equal(해보기('rsi-health', 쓰('src/a.js')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('seoul-day', 쓰('experiences/path-travel/places-v2.mjs', 'export const x = 1;\n')), 'OK');
  assert.equal(해보기('path-refresh', 쓰('experiences/path-travel/x.mjs', 'x\n')), 'PATH_NOT_ALLOWED');
  assert.equal(해보기('origin-chief', () => {}), 'NO_CHANGES');
  let 링크 = true;
  const 링크결과 = 해보기('origin-build', (d) => { try { fs.symlinkSync(path.join(d, 'AGENTS.md'), path.join(d, 'src', 'l.js')); } catch { 링크 = false; } });
  if (링크) assert.ok(['SYMLINK', 'NOT_FILE'].includes(링크결과), 링크결과); else t.diagnostic('이 PC에서 심볼릭 링크를 만들 수 없음(아래 diff 시험이 120000을 본다)');
});

// ---------- 대기 패치 ----------

test('대기 패치: 있으면 같은 일을 막고, master에 들어가거나 7일이 지나면 풀린다(GA6 · CA1)', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const 냄 = (jobId, key, rel, text) => {
    const wt = 시험사본(w, jobId);
    write(path.join(wt.dir, ...rel.split('/')), text);
    const r = 패치내보내기(wt.dir, { jobId, targetKey: key, baseSha: wt.baseSha, commitMessage: 'x 시험', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms });
    w.공.임시워크트리지우기(w.p, wt.dir);
    return r;
  };
  const a = 냄('origin-build', 'card-1', 'src/b.js', 'const b = 12345;\n');
  const b = 냄('origin-chief', '2026-12-05', 'docs/오리진/작업장부.md', '# 장부\n\n| 12-05 | 총괄 | 새로 더한 줄 |\n| 날짜 | 회차 |\n|---|---|\n| 12-04 | 총괄 |\n');
  assert.ok(w.공.대기패치있나(w.p, 'origin-build', 'card-1', 지금ms));
  assert.equal(w.공.대기패치있나(w.p, 'origin-build', 'card-2', 지금ms), null);
  assert.equal(w.공.대기패치있나(w.p, 'origin-build', 'card-1', 지금ms + 7 * 86400e3), null, '7일이 지나면 막지 않는다');
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: w.head, repo: w.p.repo, now: 지금ms }), [], '반영 전에는 남는다');
  // b가 들어간 뒤 같은 파일이 더 바뀌어도, 더한 줄이 다 있으면 반영된 것이다
  w.커밋('docs/오리진/작업장부.md', '# 장부\n\n| 12-06 | 총괄 | 또 다른 줄 |\n| 12-05 | 총괄 | 새로 더한 줄 |\n| 날짜 | 회차 |\n|---|---|\n| 12-04 | 총괄 |\n', '오리진 총괄');
  git(w.p.repo, 'fetch', '-q', 'origin', 'master');
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: git(w.p.repo, 'rev-parse', 'FETCH_HEAD'), repo: w.p.repo, now: 지금ms }), [b.patchId]);
  w.커밋('src/b.js', 'const b = 12345;\n', 'build');
  git(w.p.repo, 'fetch', '-q', 'origin', 'master');
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: git(w.p.repo, 'rev-parse', 'FETCH_HEAD'), repo: w.p.repo, now: 지금ms }), [a.patchId]);
  // 적었지만 파일을 못 낸 항목은 10분 뒤 치운다
  const 빈 = { jobId: 'seoul-day', targetKey: 'k', patchId: 'seoul-day-20261205010000-00000000', baseSha: w.head, createdAt: new Date(지금ms).toISOString(), files: [], exportPath: path.join(w.p.exports, 'patches', 'none') };
  w.공.대기패치적기(w.p, 빈);
  assert.deepEqual(w.공.대기패치정리(w.p, { headSha: w.head, repo: w.p.repo, now: 지금ms + 11 * 60e3 }), [빈.patchId]);
  write(w.p.pending, '{깨짐');
  assert.throws(() => w.공.대기패치있나(w.p, 'x', 'y'), '깨진 장부를 빈 것으로 보지 않는다');
});

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('회귀 GB3 · CA4: 줄 순서만 바꾼 패치와 지우기만 한 패치도 반영 전에는 남고 반영 뒤에만 풀린다', async (t) => {
  for (const [이름, 앞, 뒤, 딴커밋] of [
    ['순서', 'const aaaa = 1;\nconst bbbb = 2;\n끝줄입니다\n', 'const bbbb = 2;\nconst aaaa = 1;\n끝줄입니다\n', null],
    ['삭제', '남길 줄 하나\n지울 줄 하나\n남길 줄 둘\n', '남길 줄 하나\n남길 줄 둘\n', '남길 줄 하나 고침\n새로 낀 줄\n남길 줄 둘\n'],
    ['바꿈', '앞줄입니다\n옛 줄입니다\n뒷줄입니다\n', '앞줄입니다\n새 줄입니다\n뒷줄입니다\n', '앞줄 고침\n새 줄입니다\n뒷줄 고침\n'],
  ]) {
    const w = await 세상(t, { 'src/x.js': 앞 });
    const patchId = await 냄(w, 'origin-build', 'src/x.js', 뒤);
    const e = JSON.parse(읽(w.p.pending)).patches[0];
    assert.equal(e.files[0].reordered, 이름 === '순서');
    assert.deepEqual(w.공.대기패치정리(w.p, { headSha: w.head, repo: w.seed, now: 지금ms }), [], `${이름}: 반영 전`);
    assert.equal(w.공.반영됐나({ ...e, exportPath: null }, w.head, w.seed), false, `${이름}: 패치 파일이 없어도 반영 전에는 남긴다`);
    const 반영 = w.커밋('src/x.js', 딴커밋 || 뒤, '반영');
    if (딴커밋) assert.equal(w.공.반영됐나({ ...e, exportPath: null }, 반영, w.seed), true, `${이름}: 둘레가 바뀌어도 안다`);
    assert.deepEqual(w.공.대기패치정리(w.p, { headSha: 반영, repo: w.seed, now: 지금ms }), [patchId], `${이름}: 반영 뒤`);
  }
});

test('회귀 GB4: 대기 정리는 git을 보는 동안 잠금을 쥐지 않고, 그 사이 적힌 새 항목을 지우지 않는다', async (t) => {
  const w = await 세상(t);
  const 항목 = (id, at) => ({ jobId: 'seoul-day', targetKey: id, patchId: id, baseSha: w.head, createdAt: new Date(at).toISOString(), files: [], exportPath: null });
  w.공.대기패치적기(w.p, 항목('old', 지금ms - 8 * 86400e3));
  const 지움 = w.공.대기패치정리(w.p, { headSha: w.head, repo: w.p.repo, now: 지금ms, 사이: () => {
    assert.ok(!fs.existsSync(path.join(w.p.state, 'pending-patches.lock')), '잠금을 쥐지 않는다');
    const v = JSON.parse(읽(w.p.pending)); v.patches.push(항목('new', 지금ms)); fs.writeFileSync(w.p.pending, JSON.stringify(v));
  } });
  assert.deepEqual([지움, JSON.parse(읽(w.p.pending)).patches.map((e) => e.patchId)], [['old'], ['new']]);
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GC1 · CC1: 되돌리기는 .git 설정의 core.worktree를 따르지 않고, 보호 옵션을 붙여도 git이 그대로 돈다', async (t) => {
  const w = await 세상(t);
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const wt = w.공.임시워크트리만들기(w.p, 'origin-build', { now: 지금ms });
  const 밖 = path.join(w.d, 'victim');
  write(path.join(밖, 'src', 'a.js'), '밖의 글\n'); write(path.join(밖, '남의것.txt'), 'x');
  const 설정파일 = path.join(wt.dir, '.git', 'config'), 원설정 = 읽(설정파일);
  fs.writeFileSync(설정파일, `${원설정}[core]\n\tworktree = ${길(밖)}\n`);
  write(path.join(wt.dir, 'src', 'a.js'), '바꿈\n'); write(path.join(wt.dir, '새.txt'), 'x');
  assert.equal(w.공.임시워크트리되돌리기(wt.dir), true);
  assert.deepEqual([읽(path.join(wt.dir, 'src', 'a.js')), fs.existsSync(path.join(wt.dir, '새.txt'))], ['const a = 1;\n', false]);
  assert.deepEqual([읽(path.join(밖, 'src', 'a.js')), fs.existsSync(path.join(밖, '남의것.txt'))], ['밖의 글\n', true], '사본 밖은 건드리지 않는다');
  // 외부 비교기 · 속성 파일이 설정되어 있어도 실행되지 않는다
  const 표 = 길(path.join(w.d, 'ran')), 속성 = write(path.join(w.d, 'attrs'), '* filter=evil diff=evil\n');
  fs.writeFileSync(설정파일, 원설정);
  for (const [k, v] of [['diff.external', `sh -c 'touch ${표}'`], ['core.sshCommand', `sh -c 'touch ${표}'`], ['core.attributesfile', 길(속성)], ['filter.evil.clean', `sh -c 'touch ${표}; cat'`]]) git(wt.dir, 'config', k, v);
  write(path.join(wt.dir, 'src', 'a.js'), 'const a = 3;\n');
  assert.equal(w.공.git(wt.dir, ['status', '--porcelain']).out, ' M src/a.js\n');
  assert.match(w.공.git(wt.dir, ['diff']).out, /\+const a = 3;/, '보호 옵션을 붙여도 비교가 된다');
  const r = 패치내보내기(wt.dir, { jobId: 'origin-build', targetKey: 'k', baseSha: wt.baseSha, commitMessage: 'x 시험', exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms });
  assert.equal(r.ok, true);
  assert.ok(!fs.existsSync(표), '설정한 프로그램이 돌지 않는다');
});

test('r2 GC6: 같은 줄이 이미 있던 파일에 한 줄 더한 패치는, 횟수가 늘어야 반영된 것으로 본다', async (t) => {
  const w = await 세상(t, { 'src/x.js': '# 장부\n어제 항목\n처리 상태: 대기\n끝\n' });
  await 냄(w, 'origin-build', 'src/x.js', '# 장부\n처리 상태: 대기\n어제 항목\n처리 상태: 대기\n끝\n');
  const e = JSON.parse(읽(w.p.pending)).patches[0];
  assert.deepEqual(Object.values(e.files[0].addedCounts), [2]);
  // 다른 커밋이 둘레를 바꿔 거꾸로 걸 수 없다
  const 앞 = w.커밋('src/x.js', '# 장부 고침\n어제 항목 고침\n처리 상태: 대기\n끝 고침\n', '딴 일');
  assert.equal(w.공.반영됐나(e, 앞, w.seed), false, '한 번뿐이면 아직이다');
  const 반영 = w.커밋('src/x.js', '# 장부 고침\n처리 상태: 대기\n어제 항목 고침\n처리 상태: 대기\n끝 고침\n', '반영');
  assert.equal(w.공.반영됐나(e, 반영, w.seed), true);
  const 옛 = { ...e, files: e.files.map(({ addedCounts, ...f }) => f) };
  assert.equal(w.공.반영됐나(옛, 반영, w.seed), true, '횟수를 적기 전의 장부도 읽는다');
});
