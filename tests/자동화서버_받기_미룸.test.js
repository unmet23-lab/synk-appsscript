'use strict';
// 받은 패치가 충돌하거나 올리기가 실패했을 때를 본다. 다음 회차로 미루는 것과 세 번 잇달아 미뤄지면 따로 두고 알리는 것이다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { write, git, 세상, 냄, 받기모듈, PC, 원본 } = require('./lib/자동화서버받기판.cjs');

// ---------- 받기 ----------

test('받기 E2E: 충돌하면 따로 두고 텔레그램은 한 번만 보내며, 못 보냈으면 다음 회차가 다시 보낸다(CA2 · GA7)', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'origin-chief', 'docs/오리진/작업장부.md', '# 장부 바꿈\n');
  w.커밋('docs/오리진/작업장부.md', '# 완전히 다른 글\n', 'docs: 먼저');
  let 됨 = false;
  const 보낸 = [];
  const pc = PC(w, { 알림: (x) => { 보낸.push(x); return { ok: 됨 }; } });
  const r = await pc.받기();
  assert.match(r.요약.패치[0].할일, /^막힘\(APPLY_CONFLICT/);
  assert.deepEqual([pc.올림.length, 보낸.length, r.요약.경보], [0, 1, 0]);
  assert.match(보낸[0], new RegExp(id));
  assert.equal(원본(w, 'docs/오리진/작업장부.md').stdout, '# 완전히 다른 글\n');
  됨 = true;
  assert.equal((await pc.받기()).요약.경보, 1);
  assert.equal((await pc.받기()).요약.경보, 0);
  assert.equal(보낸.length, 2, '보낸 뒤에는 다시 보내지 않는다');
  assert.ok(fs.existsSync(path.join(pc.방, '충돌', id, 'patch.diff')));
  assert.equal(받기모듈().패치목록(pc.옵션)[0].상태, '막힘');
});

test('받기: 올리기가 실패하면 따로 두고, 인터넷이 끊긴 것이면 두지 않고 다음 회차가 다시 한다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
  const pc = PC(w);
  const 주소 = git(pc.작업본, 'remote', 'get-url', 'origin');
  git(pc.작업본, 'remote', 'set-url', 'origin', path.join(w.d, '없는곳.git'));
  const 끊 = await pc.받기();
  assert.deepEqual([끊.코드, 끊.요약.미룸, pc.알림.length], [1, [id], 0]);
  assert.ok(!fs.existsSync(path.join(pc.방, '충돌')));
  git(pc.작업본, 'remote', 'set-url', 'origin', 주소);
  const 실패 = await pc.받기({ 올리기: () => ({ ok: false, error: '시험 실패' }) });
  assert.ok(!git(pc.작업본, 'for-each-ref', 'refs/synk-auto-pull'), '임시 ref를 지운다');
  assert.match(실패.요약.패치[0].할일, /PUSH_FAILED 시험 실패/);
  assert.equal(pc.알림.length, 1);
  assert.ok(!fs.existsSync(path.join(pc.방, '사본', id)));
});

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('회귀 CC2: 잠깐의 올리기 실패는 다음 회차에 다시 하고, 연속 세 번이거나 늘 막히는 까닭이면 따로 둔다', async (t) => {
  const w = await 세상(t);
  const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
  const pc = PC(w);
  const 실패 = (p, error) => p.받기({ 올리기: () => ({ ok: false, error }) });
  for (const i of [1, 2]) {
    const r = await 실패(pc, 'push가 거절됐다 — ! [rejected] master (non-fast-forward)');
    assert.match(r.요약.패치[0].할일, new RegExp(`^미룸\\(PUSH_RETRY ${i}/3`));
    assert.deepEqual([r.요약.미룸, pc.알림.length], [[id], 0]);
  }
  assert.match((await 실패(pc, 'ETIMEDOUT')).요약.패치[0].할일, /^막힘\(PUSH_FAILED ETIMEDOUT/);
  assert.equal(pc.알림.length, 1);
  const 표 = (p, x) => fs.existsSync(path.join(p.방, '재시도', `${x}.json`));
  assert.ok(!표(pc, id));
  // 중간에 성공하면 횟수를 지운다
  const w2 = await 세상(t);
  const id2 = await 냄(w2, 'tip-judge', 'docs/참고카드/카드/b.md', '글\n');
  const pc2 = PC(w2);
  await 실패(pc2, 'unable to access');
  assert.ok(표(pc2, id2));
  assert.equal((await pc2.받기()).요약.패치[0].할일, '올림');
  assert.ok(!표(pc2, id2));
  const w3 = await 세상(t);
  await 냄(w3, 'tip-judge', 'docs/참고카드/카드/c.md', '글\n');
  for (const 까닭 of ['관련 시험이 깨졌다(1/3)', '공개 검사에서 개인정보가 걸렸다', '비밀값이 있다']) {
    const pc3 = PC(w3);
    fs.rmSync(path.join(pc3.방, '충돌'), { recursive: true, force: true });
    assert.match((await 실패(pc3, 까닭)).요약.패치[0].할일, /^막힘\(PUSH_FAILED/, 까닭);
  }
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 CE1 · GE12: 어떤 까닭이든 세 번 잇달아 미뤄지면 따로 두고 알린다', async (t) => {
  for (const [이름, 막기, 코드] of [
    ['fetch', (pc, w) => git(pc.작업본, 'remote', 'set-url', 'origin', path.join(w.d, '없는곳.git')), 'FETCH_FAILED'],
    ['사본 자리에 파일', (pc) => write(path.join(pc.방, '사본'), 'x'), 'APPLY_ERROR EEXIST'],
  ]) {
    const w = await 세상(t);
    const id = await 냄(w, 'tip-judge', 'docs/참고카드/카드/a.md', '글\n');
    const pc = PC(w);
    막기(pc, w);
    for (const i of [1, 2]) { const r = await pc.받기(); assert.deepEqual([r.요약.패치[0]?.할일, r.요약.미룸, pc.알림.length], [`미룸(${코드} ${i}/3)`, [id], 0], 이름); }
    const r = await pc.받기();
    assert.equal(r.요약.패치[0].할일, `막힘(${코드} (연속 3번))`);
    assert.deepEqual([pc.알림.length, fs.existsSync(path.join(pc.방, '충돌', id, 'manifest.json')), fs.existsSync(path.join(pc.방, '재시도', `${id}.json`))], [1, true, false]);
  }
  // 까닭이 달라도 연속이면 함께 센다
  const w = await 세상(t);
  await 냄(w, 'tip-judge', 'docs/참고카드/카드/b.md', '글\n');
  const pc = PC(w), 주소 = git(pc.작업본, 'remote', 'get-url', 'origin');
  const 밀 = { 올리기: () => ({ ok: false, error: 'unable to access' }) };
  assert.match((await pc.받기(밀)).요약.패치[0].할일, /PUSH_RETRY 1\/3/);
  git(pc.작업본, 'remote', 'set-url', 'origin', path.join(w.d, '없는곳.git'));
  assert.match((await pc.받기()).요약.패치[0].할일, /FETCH_FAILED 2\/3/);
  git(pc.작업본, 'remote', 'set-url', 'origin', 주소);
  assert.match((await pc.받기(밀)).요약.패치[0].할일, /^막힘\(PUSH_FAILED unable to access \(연속 3번\)/);
});
