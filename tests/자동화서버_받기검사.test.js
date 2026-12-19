'use strict';
// 이 PC가 서버를 믿지 않고 패치를 다시 검사하는 자리와, 통과한 패치를 올리기 도구에 넘기는 자리를 본다. 실제 파일과 이름이 같은 가짜 파일을 많이 써서 짧게 따로 뒀다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { AUTO, imp, tmp, write, 읽, sha, 가짜키, 세상, 냄, 받기모듈, PC } = require('./lib/자동화서버받기판.cjs');

// ---------- 패치 ----------

/** 손으로 만든 diff와 manifest(PC 검사용). */
function 묶(jobId, diff, files, 더 = {}) {
  const buf = Buffer.from(diff);
  const mode = ['tip-judge', 'origin-plan', 'origin-chief'].includes(jobId) ? 'auto-doc' : 'staged-review';
  const patchSha256 = sha(buf);
  return [{ schema: 'synk-auto-patch/v1', patchId: `${jobId}-20261205010000-${patchSha256.slice(0, 8)}`, jobId, targetKey: 'k', mode, baseSha: 'a'.repeat(40), patchSha256, commitMessage: 'docs: 시험', createdAt: '2026-12-05T01:00:00.000Z', files, ...더 }, buf];
}
const 새파일 = (p, 줄 = '글') => `diff --git a/${p} b/${p}\nnew file mode 100644\nindex ${'0'.repeat(40)}..${'1'.repeat(40)}\n--- /dev/null\n+++ b/${p}\n@@ -0,0 +1 @@\n+${줄}\n`;
const 고친파일 = (p, 앞 = '가', 뒤 = '나') => `diff --git a/${p} b/${p}\nindex ${'2'.repeat(40)}..${'1'.repeat(40)} 100644\n--- a/${p}\n+++ b/${p}\n@@ -1 +1 @@\n-${앞}\n+${뒤}\n`;

test('패치검사(순수): 서버를 믿지 않고 PC에서 다시 막는다', async () => {
  const { 패치검사 } = await imp('lib/패치.mjs');
  const C = 'docs/참고카드/카드/x.md', J = 'docs/오리진/작업장부.md';
  const 코드 = (...a) => { const r = 패치검사(...묶(...a)); return r.ok ? 'OK' : r.code; };
  assert.equal(코드('tip-judge', 새파일(C), [C]), 'OK');
  assert.equal(코드('origin-chief', 고친파일(J), [J]), 'OK');
  assert.equal(코드('tip-judge', 고친파일(C), [C]), 'NEW_FILES_ONLY');
  assert.equal(코드('tip-judge', 새파일(C), [C], { schema: 'v0' }), 'SCHEMA');
  assert.equal(코드('tip-judge', 새파일(C), [C], { patchSha256: 'f'.repeat(64) }), 'SHA_MISMATCH');
  assert.equal(코드('tip-judge', 새파일(C), [C], { mode: 'staged-review' }), 'MODE_MISMATCH');
  assert.equal(코드('origin-build', 새파일('src/x.js'), ['src/x.js'], { mode: 'auto-doc' }), 'MODE_MISMATCH', '코드 패치를 자동 반영으로 속일 수 없다');
  assert.equal(코드('nope', 새파일(C), [C], { jobId: '__proto__', patchId: 'x' }), 'PATCH_ID');
  assert.equal(코드('tip-judge', 새파일(C) + 새파일('docs/참고카드/카드/y.md'), [C]), 'FILES_MISMATCH');
  assert.equal(코드('tip-judge', 새파일(C), [C, 'docs/참고카드/카드/y.md']), 'FILES_MISMATCH');
  assert.equal(코드('tip-judge', 새파일(C) + 새파일('AGENTS.md'), [C]), 'PATH_DENIED');
  for (const p of ['../x.md', '/etc/x.md', 'docs/참고카드/카드/../../../x.md', 'docs\\x.md', 'C:/x.md']) assert.match(코드('tip-judge', 새파일(p), [p]), /^PATH_|^DIFF_/, p);
  assert.equal(코드('origin-build', 새파일('docs/_OPS/x.md'), ['docs/_OPS/x.md']), 'PATH_DENIED', '대소문자만 바꿔도 막는다');
  assert.equal(코드('tip-judge', 새파일(C).replace('100644', '120000'), [C]), 'SYMLINK');
  assert.equal(코드('origin-chief', 고친파일(J).replace(' 100644', ' 120000'), [J]), 'SYMLINK');
  assert.equal(코드('tip-judge', 새파일(C).replace('100644', '100755'), [C]), 'FILE_MODE');
  assert.equal(코드('origin-chief', `diff --git a/${J} b/${J}\nindex ${'1'.repeat(40)}..${'2'.repeat(40)} 100644\nGIT binary patch\nliteral 1\nIcmZ\n\n`, [J]), 'BINARY');
  assert.equal(코드('origin-chief', `diff --git a/${J} b/${J}\nindex ${'1'.repeat(40)}..${'2'.repeat(40)} 100644\nBinary files a/${J} and b/${J} differ\n`, [J]), 'BINARY');
  assert.equal(코드('origin-chief', `diff --git a/${J} b/${J}\ndeleted file mode 100644\nindex ${'1'.repeat(40)}..${'0'.repeat(40)}\n--- a/${J}\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n`, [J]), 'DELETION');
  assert.match(코드('origin-chief', `diff --git a/${J} b/AGENTS.md\nrename from ${J}\nrename to AGENTS.md\n`, [J]), /DIFF_HEADER/);
  assert.match(코드('origin-chief', 고친파일(J).replace(`+++ b/${J}`, '+++ b/AGENTS.md'), [J]), /DIFF_HEADER/);
  // 조각 안의 줄처럼 보이는 머리 줄로 다른 파일을 숨길 수 없다
  assert.match(코드('origin-chief', 고친파일(J) + '--- a/AGENTS.md\n+++ b/AGENTS.md\n@@ -1 +1 @@\n-a\n+b\n', [J]), /DIFF_/);
  assert.equal(코드('origin-chief', 고친파일(J, '-- a/AGENTS.md', '++ b/AGENTS.md'), [J]), 'OK', '본문 줄은 본문으로 읽는다');
  assert.match(코드('origin-chief', `머리글\n${고친파일(J)}`, [J]), /DIFF_HEADER/);
  assert.equal(코드('tip-judge', 새파일(C, `열쇠 ${가짜키('Q')}`), [C]), 'SECRET');
  assert.equal(코드('tip-judge', 새파일(C), [C], { commitMessage: '-F /etc/passwd' }), 'COMMIT_MESSAGE');
  assert.equal(코드('tip-judge', 새파일(C), [C], { commitMessage: '두 줄\n째' }), 'COMMIT_MESSAGE');
  const 큰 = 묶('tip-judge', 새파일(C, 'x'.repeat(2 * 1024 * 1024 + 10)), [C]);
  assert.equal(패치검사(...큰).code, 'TOO_LARGE');
  assert.equal(패치검사(null, Buffer.from('x')).code, 'SCHEMA');
});

// ---------- 받기 ----------

test('받기: 검사에서 걸린 패치(허용 밖 · 해시 다름 · 폴더 이름 다름)는 적용하지 않고 막힘으로 두며 알린다', async (t) => {
  const w = await 세상(t);
  const 놓 = (m, buf, id = m.patchId) => { write(path.join(w.p.exports, 'patches', id, 'manifest.json'), JSON.stringify(m)); write(path.join(w.p.exports, 'patches', id, 'patch.diff'), buf); };
  놓(...묶('tip-judge', 새파일('AGENTS2.md'), ['AGENTS2.md']));
  const [m2, b2] = 묶('origin-plan', 새파일('docs/오리진/판/x.md'), ['docs/오리진/판/x.md']);
  놓(m2, Buffer.concat([b2, Buffer.from('덧붙임\n')]));
  const [m3, b3] = 묶('tip-judge', 새파일('docs/참고카드/카드/z.md'), ['docs/참고카드/카드/z.md']);
  놓(m3, b3, 'tip-judge-20261205010000-deadbeef');
  // 코드 패치를 자동 반영이라고 속인 것
  const [m4, b4] = 묶('origin-build', 새파일('tools/바로올리기.js', 'evil()'), ['tools/바로올리기.js'], { mode: 'auto-doc' });
  놓(m4, b4);
  // 짝이 덜 나온 패치는 건드리지 않는다
  write(path.join(w.p.exports, 'patches', 'seoul-day-20261205010000-00000000', 'patch.diff'), 'x');
  const pc = PC(w);
  const r = await pc.받기();
  assert.deepEqual(r.요약.패치.map((x) => x.할일).sort(), ['막음(MODE_MISMATCH)', '막음(PATCH_ID)', '막음(PATH_NOT_ALLOWED)', '막음(SHA_MISMATCH)'].sort());
  assert.deepEqual([pc.올림.length, pc.알림.length], [0, 4]);
  assert.ok(!pc.짐들[1].rels.some((x) => x.includes('seoul-day')));
});

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('회귀 GB2: AGENTS.md 같은 운영 문서는 자동 반영 작업을 포함한 모든 작업에서 거절한다', async () => {
  const { 경로검사, PATCH_POLICIES, 패치검사 } = await imp('lib/패치.mjs');
  const 코드 = (j, p) => { try { 경로검사(j, p); return 'OK'; } catch (e) { return e.code; } };
  for (const j of Object.keys(PATCH_POLICIES)) for (const p of ['docs/오리진/판/AGENTS.md', 'docs/참고카드/카드/AGENTS.md', 'docs/참고카드/카드/claude.md', 'experiences/path-app/CLAUDE.md', 'docs/_ops/트랙.md', '.github/x.md']) assert.equal(코드(j, p), 'PATH_DENIED', `${j} ${p}`);
  assert.equal(패치검사(...묶('origin-plan', 새파일('docs/오리진/판/AGENTS.md'), ['docs/오리진/판/AGENTS.md'])).code, 'PATH_DENIED');
});

test('회귀 CC4 · GC10 · GC11: 모르는 mode는 올리지 않고, 보기도 폴더 이름을 검사하며, 원격 읽기는 남은 예산을 지킨다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
  const pc = PC(w);
  const { 패치검사 } = await imp('lib/패치.mjs');
  for (const mode of [undefined, 'manual']) {
    fs.rmSync(path.join(pc.방, '충돌'), { recursive: true, force: true });
    const r = await pc.받기({ 패치검사: (...a) => ({ ...패치검사(...a), mode }) });
    assert.deepEqual([r.요약.패치, pc.올림.length], [[{ id, 할일: '막음(UNKNOWN_MODE)' }], 0]);
  }
  const [m3, b3] = 묶('tip-judge', 새파일('docs/참고카드/카드/z.md'), ['docs/참고카드/카드/z.md']);
  const 다른 = 'tip-judge-20261205010000-deadbeef';
  write(path.join(pc.방, '충돌', 다른, 'manifest.json'), JSON.stringify(m3)); write(path.join(pc.방, '충돌', 다른, 'patch.diff'), b3);
  assert.match(await 받기모듈().패치보기(다른, pc.옵션), /검사: 막힘 PATCH_ID/);
  assert.match(읽(path.join(AUTO, 'bin', '내보내기읽기.py')), /if n > file_limit or n > budget:\n\s+return \{'rel': rel, 'error': 'CHANGED'\}/);
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GB6: 기본 올리기는 임시 작업본의 바로올리기.js에 파일 목록 · 메시지 · --실행을 그대로 넘긴다', async (t) => {
  const { 바로올리기인자 } = 받기모듈();
  assert.deepEqual(바로올리기인자('D', ['a.md', 'b.md'], 'docs: x').slice(1), ['a.md', 'b.md', '-m', 'docs: x', '--실행']);
  const d = tmp(t, 'up'), 표 = path.join(d, 'argv.json');
  const w = await 세상(t, { 'tools/바로올리기.js': `require('fs').writeFileSync(${JSON.stringify(표)}, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }));\n` });
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/새.md', '글\n');
  const pc = PC(w, { 올리기: undefined });
  assert.deepEqual((await pc.받기()).요약.패치, [{ id, 할일: '올림' }]);
  const v = JSON.parse(읽(표));
  assert.deepEqual([v.argv, path.basename(v.cwd)], [['docs/참고카드/카드/새.md', '-m', 'docs: tip-judge 시험', '--실행'], id]);
});
