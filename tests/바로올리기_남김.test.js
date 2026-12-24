/* 바로올리기 — 공용 작업본: 겹친 경로만 남기고 옮기기(2026-11-03) · 따라가기 회차 잇기 · 따라가기 잠금.
 * 도구: tools/바로올리기.js. 임시 bare 원격(origin) · 공용 작업본(메인) · 세션 워크트리(연결 작업본) · 남의 클론으로 잰다.
 * 실제 저장소·원격·전역 git 설정은 건드리지 않는다. 판 · 환경 정리 · 시험 전용 전역 git 설정은 tests/lib/바로올리기판.js.
 * 한 파일이던 tests/바로올리기.test.js(시험 136개, 단독 47분)를 11-11에 다섯으로 나눴다 — 파일 안 시험은 동기 git 호출로 차례로 돌아
 *   나눠야 node --test가 나란히 돌린다(docs/현장노트/시험_화면확인.md 「바로올리기 시험 한 파일이 test-ci 전체 런의 긴 막대다」).
 *   이름으로 다시 돌릴 때: node --test --test-name-pattern="…" "tests/바로올리기*.test.js" */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync, spawn } = require('node:child_process');

const {
  도구경로, 도구, 깃, 남겼다, 새판, rename막기, 한줄씩, 결정표,
} = require('./lib/바로올리기판.js');

// ── 공용 작업본: 겹친 경로만 남기고 옮기기(2026-11-03) ───────────────────────

const 남김기록 = (판) => { try { return JSON.parse(fs.readFileSync(path.join(판.공용.gitdir(), '바로올리기-남김.json'), 'utf8')).경로; } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } };
const 따라감기록 = (판) => fs.readFileSync(path.join(판.공용.gitdir(), '바로올리기-따라가기.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('남김: 겹친 파일 하나가 있어도 나머지는 따라가고, 그 파일 바이트는 그대로 · 바탕을 기억한다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', '겹침.txt': 'x1\nx2\n', '새로.txt': 'n1\n' } });
  const B = 판.공용.머리();
  const Bblob = 판.공용.g('rev-parse', 'HEAD:겹침.txt').trim();
  판.공용.쓰기('겹침.txt', 'x1 작업본\r\nx2\r\n');
  const O = 판.남push({ 'a.txt': '2\n', '겹침.txt': 'x1 원격\nx2\n', '새로.txt': 'n2\n', 'b/더함.txt': '더함\n' });
  const 전바이트 = 판.공용.바이트('겹침.txt');
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  남겼다(r);
  assert.deepEqual(r.남김.map((x) => x.경로), ['겹침.txt']);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  assert.equal(판.공용.읽기('새로.txt'), 'n2\n');
  assert.equal(판.공용.읽기('b/더함.txt'), '더함\n');
  assert.ok(판.공용.바이트('겹침.txt').equals(전바이트), '작업본 바이트가 줄끝까지 그대로');
  assert.deepEqual(판.공용.상태(), [' M 겹침.txt'], '스테이징으로 보이지 않는다');
  const 기록 = 남김기록(판)['겹침.txt'];
  assert.equal(기록.바탕, Bblob);
  assert.equal(기록.커밋, B);
  const 끝 = 따라감기록(판).at(-1);
  assert.equal(끝.결과, '따라감');
  assert.deepEqual(끝.남김, ['겹침.txt']);
});

test('남김: 그 세션이 origin 판으로 맞추면 기록에서 빠진다 · 이미 최신이어도 남긴 경로를 다시 본다', async (t) => {
  const 판 = 새판(t, { 파일: { '겹침.txt': 'x1\n' } });
  판.공용.쓰기('겹침.txt', 'x1 작업본\n');
  const O = 판.남push({ '겹침.txt': 'x1 원격\n' });
  남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }));
  판.공용.쓰기('겹침.txt', 'x1 원격\n');
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r.결과, '이미 최신', JSON.stringify(r));
  assert.equal(r.남김, undefined);
  assert.deepEqual(남김기록(판), {});
  assert.equal(판.공용.머리(), O);
  assert.deepEqual(판.공용.상태(), []);
});

test('남김: origin이 다른 줄을 더 고치고 작업본의 겹침이 풀리면 기억한 바탕으로 합쳐 세션 줄과 origin 줄을 모두 남긴다', async (t) => {
  const 판 = 새판(t, { 파일: { 'c.txt': 'c1\nc2\nc3\nc4\nc5\nc6\n' } });
  판.공용.쓰기('c.txt', 'c1 겹침\nc2\nc3\nc4\nc5\nc6 작업본\n');
  판.남push({ 'c.txt': 'c1 원격\nc2\nc3\nc4\nc5\nc6\n' });
  남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }));
  // 세션이 겹친 줄을 origin 판으로 맞추고 제 줄만 남겼다 — 그사이 origin은 가운데 줄을 또 고쳤다
  const O = 판.남push({ 'c.txt': 'c1 원격\nc2\nc3 원격\nc4\nc5\nc6\n' });
  판.공용.쓰기('c.txt', 'c1 원격\nc2\nc3\nc4\nc5\nc6 작업본\n');
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r.결과, '따라감', JSON.stringify(r));
  assert.equal(r.남김, undefined, JSON.stringify(r));
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('c.txt'), 'c1 원격\nc2\nc3 원격\nc4\nc5\nc6 작업본\n');
  assert.deepEqual(남김기록(판), {});
});

test('남김: 남긴 파일을 공용 작업본에서 올려도 origin의 새 줄을 지우지 않는다(10-21 사고) — 조각은 세션 줄만 보인다', async (t) => {
  const 판 = 새판(t, { 파일: { 'docs/_ops/트랙.md': 한줄씩('# 트랙', '- 첫 줄', '- 둘째 줄', '- 셋째 줄', '- 넷째 줄', '- 다섯째 줄', '- 끝 줄') } });
  판.공용.쓰기('docs/_ops/트랙.md', 한줄씩('# 트랙', '- 첫 줄 세션 고침', '- 둘째 줄', '- 셋째 줄', '- 넷째 줄', '- 다섯째 줄', '- 끝 줄 세션 고침'));
  const O = 판.남push({ 'docs/_ops/트랙.md': 한줄씩('# 트랙', '- 첫 줄 원격 고침', '- 둘째 줄', '- 셋째 줄 원격 고침', '- 넷째 줄', '- 다섯째 줄', '- 원격이 더한 줄', '- 끝 줄') });
  남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }));
  assert.equal(판.공용.머리(), O);
  const 미리 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['docs/_ops/트랙.md'], 메시지: '트랙' });
  assert.equal(미리.결과, '멈춤', JSON.stringify(미리));
  const 보기 = JSON.stringify(미리.조각보기);
  assert.ok(!보기.includes('원격'), `조각에 origin 줄이 「지운 줄」로 섞이면 안 된다: ${보기}`);
  const 묶음 = 미리.조각보기[0].조각;
  const 끝조각 = 묶음[묶음.length - 1].id;
  // 끝 줄 고침만 올린다 — 첫 줄은 origin과 겹치는 채 남는다
  const r = await 도구.올리기({ 저장소: 판.공용.폴더, 조각: [['docs/_ops/트랙.md', String(끝조각)]], 메시지: '끝 줄', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  const 원격글 = 깃(판.원격)('show', 'master:docs/_ops/트랙.md');
  assert.equal(원격글, 한줄씩('# 트랙', '- 첫 줄 원격 고침', '- 둘째 줄', '- 셋째 줄 원격 고침', '- 넷째 줄', '- 다섯째 줄', '- 원격이 더한 줄', '- 끝 줄 세션 고침'));
  assert.equal(판.공용.머리(), r.머리);
  assert.match(판.공용.읽기('docs/_ops/트랙.md'), /첫 줄 세션 고침/, '안 올린 세션 줄은 작업본에 그대로');
});

test('남김: 남긴 코드 파일을 통째로 올리면 겹침은 올리기가 멈추고, 겹치지 않으면 origin 줄과 합쳐 올린다', async (t) => {
  const 판 = 새판(t, { 파일: { 'c.js': 'a\nb\nc\nd\ne\n', '겹침.js': 'p\nq\n' } });
  판.공용.쓰기('겹침.js', 'p 세션\nq\n');
  판.공용.쓰기('c.js', 'a 세션\nb\nc\nd\ne\n');
  판.남push({ '겹침.js': 'p 원격\nq\n', 'c.js': 'a\nb\nc\nd\ne 원격\n' });
  // 저장 중으로 잡아 c.js도 일부러 남긴다
  process.env.SYNK_따라가기_저장중초 = '3600';
  try { 남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true })); } finally { process.env.SYNK_따라가기_저장중초 = '0'; }
  assert.deepEqual(Object.keys(남김기록(판)).sort(), ['c.js', '겹침.js']);
  const 막힘 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['겹침.js'], 메시지: '겹침', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(막힘.결과, '멈춤', JSON.stringify(막힘));
  assert.equal(깃(판.원격)('show', 'master:겹침.js'), 'p 원격\nq\n');
  const r = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['c.js'], 메시지: 'c', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(깃(판.원격)('show', 'master:c.js'), 'a 세션\nb\nc\nd\ne 원격\n', 'origin 줄을 지우지 않는다');
  assert.equal(판.공용.읽기('c.js'), 'a 세션\nb\nc\nd\ne 원격\n');
  assert.deepEqual(Object.keys(남김기록(판)), ['겹침.js']);
  assert.equal(판.공용.머리(), r.머리);
});

test('생성물 바탕 맞추기(12-12): 옛 바탕 위에서 다시 만든 생성물이 겹쳐 올리기가 막히면 origin 판으로 되돌리고 바탕을 origin으로 적어, 다시 만든 판이 올라간다 · 지킬 파일과 워크트리는 그대로', async (t) => {
  const core = require('../tools/lib/git-publish-core.cjs');
  const 판 = 새판(t, { 파일: { '요약.md': '# 요약\n판정 1\n끝\n', '학습.json': '{"a":1}\n' } });
  // 서버자동화 받기가 공용 작업본에서 요약을 다시 만든 사이 origin도 같은 줄을 다시 만들었다(12-08) — 따라가기가 남기고 올리기는 멈춘다
  판.공용.쓰기('요약.md', '# 요약\n판정 2 작업본\n끝\n');
  판.공용.쓰기('학습.json', '{"a":1,"손":1}\n');
  const O = 판.남push({ '요약.md': '# 요약\n판정 2 원격\n끝\n', '학습.json': '{"a":2}\n' });
  남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }));
  assert.deepEqual(Object.keys(남김기록(판)).sort(), ['요약.md', '학습.json']);
  const 막힘 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['요약.md'], 메시지: '요약', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(막힘.결과, '멈춤', JSON.stringify(막힘));
  // 워크트리(공용 아님)에서는 하지 않는다
  const 세션 = 판.워크트리('gen-base');
  세션.쓰기('요약.md', '# 요약\n세션\n끝\n');
  assert.equal(core.생성물바탕맞추기({ 저장소: 세션.폴더, 경로들: ['요약.md'] }).결과, '해당 없음');
  assert.equal(세션.읽기('요약.md'), '# 요약\n세션\n끝\n');
  // 요약은 origin 판으로, 사람 손으로 보이는 학습은 지킨다, origin에 없는 경로는 건너뛴다
  const r = core.생성물바탕맞추기({ 저장소: 판.공용.폴더, 경로들: ['요약.md', '학습.json', '없음.md'], 지킬것: (p) => p === '학습.json' });
  assert.equal(r.결과, '맞춤', JSON.stringify(r));
  assert.deepEqual(r.바꿈, ['요약.md']);
  assert.deepEqual(r.건너뜀.map((x) => x.경로).sort(), ['없음.md', '학습.json']);
  assert.equal(판.공용.읽기('요약.md'), '# 요약\n판정 2 원격\n끝\n');
  assert.equal(판.공용.읽기('학습.json'), '{"a":1,"손":1}\n', '지킨 파일은 바이트 그대로');
  assert.equal(남김기록(판)['요약.md'].바탕, 깃(판.원격)('rev-parse', 'master:요약.md').trim());
  assert.equal(남김기록(판)['요약.md'].커밋, O);
  assert.ok(남김기록(판)['학습.json'], '지킨 파일의 남김은 그대로');
  assert.equal(core.생성물바탕맞추기({ 저장소: 판.공용.폴더, 경로들: ['요약.md'] }).결과, '그대로', '이미 origin 판 위면 건드리지 않는다');
  // 그 위에서 다시 만든 판은 origin 위에 얹혀 올라가고 남긴 경로에서 빠진다
  판.공용.쓰기('요약.md', '# 요약\n판정 3 다시 만듦\n끝\n');
  const 올림 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['요약.md'], 메시지: '요약 다시', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(올림.결과, '올림', JSON.stringify(올림));
  assert.equal(깃(판.원격)('show', 'master:요약.md'), '# 요약\n판정 3 다시 만듦\n끝\n');
  assert.equal(깃(판.원격)('show', 'master:학습.json'), '{"a":2}\n', '지킨 파일은 올리지 않는다');
  assert.equal(남김기록(판)['요약.md'], undefined);
  // 다른 세션이 따라가기를 쥐고 있으면 기다리다 바쁨으로 돌아온다(그사이 아무것도 쓰지 않는다)
  const 잠금 = core.따라가기잠금(core.맥락({ 저장소: 판.공용.폴더 }));
  try {
    판.공용.쓰기('요약.md', '# 요약\n또 옛 바탕\n끝\n');
    const 남 = 판.남push({ '요약.md': '# 요약\n판정 4 원격\n끝\n' });
    assert.ok(남);
    const 바쁨 = core.생성물바탕맞추기({ 저장소: 판.공용.폴더, 경로들: ['요약.md'], 기다림ms: 0 });
    assert.equal(바쁨.결과, '바쁨');
    assert.equal(판.공용.읽기('요약.md'), '# 요약\n또 옛 바탕\n끝\n');
  } finally { 잠금.풀기(); }
  // 작업본에 없는 생성물은 되살리지 않는다 — 사람이 지운 것일 수 있다(GPT GA3)
  fs.rmSync(path.join(판.공용.폴더, '요약.md'));
  const 없음 = core.생성물바탕맞추기({ 저장소: 판.공용.폴더, 경로들: ['요약.md'] });
  assert.equal(없음.결과, '그대로', JSON.stringify(없음));
  assert.match(없음.건너뜀[0].이유, /작업본에 파일이 없다/);
  assert.equal(fs.existsSync(path.join(판.공용.폴더, '요약.md')), false);
  // 지킬것을 본 뒤 쓰기 전에 저장된 변경은 덮지 않는다(GPT GA3)
  판.공용.쓰기('요약.md', '# 요약\n또 옛 바탕\n끝\n');
  const 그사이 = core.생성물바탕맞추기({ 저장소: 판.공용.폴더, 경로들: ['요약.md'], 지킬것: (p) => { 판.공용.쓰기(p, '# 요약\n사람이 막 저장\n끝\n'); return false; } });
  assert.equal(그사이.결과, '그대로', JSON.stringify(그사이));
  assert.match(그사이.건너뜀[0].이유, /바뀌었다/);
  assert.equal(판.공용.읽기('요약.md'), '# 요약\n사람이 막 저장\n끝\n');
  // 뒤 경로에서 멈춰도 앞에서 origin 판으로 바꾼 파일의 바탕은 남김에 적어 둔다(GPT GA10)
  판.공용.쓰기('요약.md', '# 요약\n또 옛 바탕\n끝\n');
  assert.throws(() => core.생성물바탕맞추기({ 저장소: 판.공용.폴더, 경로들: ['요약.md', '학습.json'], 지킬것: (p) => { if (p === '학습.json') throw new Error('읽기 실패'); return false; } }), /읽기 실패/);
  assert.equal(판.공용.읽기('요약.md'), '# 요약\n판정 4 원격\n끝\n');
  assert.equal(남김기록(판)['요약.md'].바탕, 깃(판.원격)('rev-parse', 'master:요약.md').trim());
});

test('남김: 방금 저장된 파일은 합치지도 쓰지도 않고 남겼다가 시간이 지나면 합친다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'c.txt': 'c1\nc2\nc3\nc4\n' } });
  판.공용.쓰기('c.txt', 'c1 세션\nc2\nc3\nc4\n');
  const O = 판.남push({ 'a.txt': '2\n', 'c.txt': 'c1\nc2\nc3\nc4 원격\n' });
  process.env.SYNK_따라가기_저장중초 = '3600';
  let r;
  try { r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }); } finally { process.env.SYNK_따라가기_저장중초 = '0'; }
  남겼다(r);
  assert.match(r.남김[0].이유, /방금 저장/);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('c.txt'), 'c1 세션\nc2\nc3\nc4\n');
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  const r2 = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r2.결과, '따라감', JSON.stringify(r2));
  assert.equal(r2.남김, undefined);
  assert.equal(판.공용.읽기('c.txt'), 'c1 세션\nc2\nc3\nc4 원격\n');
  assert.deepEqual(판.공용.상태(), [' M c.txt']);
});

test('남김: 계획 뒤 · read-tree 직전에 세션이 저장한 파일을 덮지 않고 그 파일만 남긴다(깨끗했던 파일 · 합치려던 파일 · 새 파일)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', '깨끗.txt': 'k1\n', 'm.txt': 'm1\nm2\nm3\nm4\n' } });
  판.공용.쓰기('m.txt', 'm1 세션\nm2\nm3\nm4\n');
  const O = 판.남push({ 'a.txt': '2\n', '깨끗.txt': 'k1 원격\n', 'm.txt': 'm1\nm2\nm3\nm4 원격\n', '새.txt': '원격 새 파일\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: { 읽은나무직전: () => {
    판.공용.쓰기('깨끗.txt', 'k1 세션이 막 저장\n');
    판.공용.쓰기('m.txt', 'm1 세션\nm2 세션이 막 저장\nm3\nm4\n');
    판.공용.쓰기('새.txt', '세션의 새 파일\n');
  } } });
  남겼다(r);
  assert.deepEqual(r.남김.map((x) => x.경로).sort(), ['m.txt', '깨끗.txt', '새.txt'].sort(), JSON.stringify(r));
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  assert.equal(판.공용.읽기('깨끗.txt'), 'k1 세션이 막 저장\n');
  assert.equal(판.공용.읽기('m.txt'), 'm1 세션\nm2 세션이 막 저장\nm3\nm4\n');
  assert.equal(판.공용.읽기('새.txt'), '세션의 새 파일\n');
  assert.equal(판.공용.g('diff', '--cached', '--name-only').trim(), '');
  assert.equal(남김기록(판)['새.txt'].바탕, null);
  assert.equal(따라감기록(판).at(-1).결과, '따라감');
});

test('남김: 계획 뒤 실행 전에 저장한 파일도 그 파일만 남긴다(전체를 멈추지 않는다)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'm.txt': 'm1\nm2\nm3\nm4\n', '깨끗.txt': 'k1\n' } });
  판.공용.쓰기('m.txt', 'm1 세션\nm2\nm3\nm4\n');
  const O = 판.남push({ 'a.txt': '2\n', 'm.txt': 'm1\nm2\nm3\nm4 원격\n', '깨끗.txt': 'k1 원격\n' });
  판.공용.g('fetch', '-q', 'origin');
  const { 따라가기계획, 따라가기실행, 맥락 } = 도구._시험;
  const c = 맥락({ 저장소: 판.공용.폴더 });
  c.저장 = new Map();
  const 계획 = 따라가기계획(c, 판.공용.머리(), O);
  assert.equal(계획.결과, '계획');
  판.공용.쓰기('m.txt', 'm1 세션 다시\nm2\nm3\nm4\n');
  판.공용.쓰기('깨끗.txt', 'k1 세션\n');
  const r = 따라가기실행(c, 계획);
  남겼다(r);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('m.txt'), 'm1 세션 다시\nm2\nm3\nm4\n');
  assert.equal(판.공용.읽기('깨끗.txt'), 'k1 세션\n');
  assert.equal(판.공용.읽기('a.txt'), '2\n');
});

test('남김: 줄끝만 다른 고친 파일 · 미추적 파일은 겹침이 아니다', async (t) => {
  const 판 = 새판(t, { 파일: { '줄끝.txt': 'e1\ne2\n' }, autocrlf: 'true' });
  판.공용.쓰기('줄끝.txt', 'e1 원격\r\ne2\r\n');
  판.공용.쓰기('새.txt', 'n1\nn2\n');
  const O = 판.남push({ '줄끝.txt': 'e1 원격\ne2\n', '새.txt': 'n1\nn2\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r.결과, '따라감', JSON.stringify(r));
  assert.equal(r.남김, undefined, JSON.stringify(r));
  assert.equal(판.공용.머리(), O);
  assert.deepEqual(판.공용.상태(), []);
});

test('남김: 미추적 새 파일이 origin 새 파일과 다르면 바이트를 지키고, 올리면 멈추고, 치우면 origin 판을 받는다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n' } });
  판.공용.쓰기('docs/초안.md', '세션 초안\n');
  const O = 판.남push({ 'a.txt': '2\n', 'docs/초안.md': '원격 판\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  남겼다(r);
  assert.match(r.남김[0].이유, /origin이 새로 넣는 파일과 다른/);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  assert.equal(판.공용.읽기('docs/초안.md'), '세션 초안\n');
  assert.deepEqual(판.공용.상태(), [' M docs/초안.md']);
  assert.equal(남김기록(판)['docs/초안.md'].바탕, null);
  const 막힘 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['docs/초안.md'], 메시지: '초안', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(막힘.결과, '멈춤', JSON.stringify(막힘));
  assert.equal(깃(판.원격)('show', 'master:docs/초안.md'), '원격 판\n');
  fs.rmSync(path.join(판.공용.폴더, 'docs/초안.md'));
  const r2 = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r2.결과, '따라감', JSON.stringify(r2));
  assert.equal(판.공용.읽기('docs/초안.md'), '원격 판\n');
  assert.deepEqual(남김기록(판), {});
  assert.deepEqual(판.공용.상태(), []);
});

test('남김: 시각만 바뀐 깨끗한 파일로 read-tree가 멈추지 않는다(not uptodate)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b1\n' } });
  // 내용은 같고 시각만 달라 status는 깨끗하지만, 인덱스의 시각은 낡았다
  const 옛날 = new Date(Date.now() - 3600000);
  fs.utimesSync(path.join(판.공용.폴더, 'b.txt'), 옛날, 옛날);
  const O = 판.남push({ 'b.txt': 'b2\n', 'a.txt': '2\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r.결과, '따라감', JSON.stringify(r));
  assert.equal(r.남김, undefined, JSON.stringify(r));
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('b.txt'), 'b2\n');
});

test('남김: 합쳐 볼 시간을 넘긴 파일 · 8000줄 넘는 파일은 그 파일만 남긴다', async (t) => {
  const 큰 = (머리) => `${머리}\n${Array.from({ length: 9000 }, (_, i) => `줄 ${i}`).join('\n')}\n`;
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', '묶음.js': 큰('처음'), 'c.txt': 'c1\nc2\nc3\nc4\n' } });
  판.공용.쓰기('묶음.js', 큰('세션'));
  판.공용.쓰기('c.txt', 'c1 세션\nc2\nc3\nc4\n');
  const O = 판.남push({ 'a.txt': '2\n', '묶음.js': 큰('원격'), 'c.txt': 'c1\nc2\nc3\nc4 원격\n' });
  process.env.SYNK_따라가기_계획한도초 = '-1';
  let r;
  try { r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }); } finally { delete process.env.SYNK_따라가기_계획한도초; }
  남겼다(r);
  assert.equal(r.남김.length, 2);
  assert.match(JSON.stringify(r.남김), /시간을 넘겼다/);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  const r2 = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.deepEqual(r2.남김.map((x) => x.경로), ['묶음.js'], JSON.stringify(r2));
  assert.match(r2.남김[0].이유, /8000줄/);
  assert.equal(판.공용.읽기('c.txt'), 'c1 세션\nc2\nc3\nc4 원격\n');
});

test('남김: 기록이 깨졌으면 옮기지도 올리지도 않는다(바탕을 모르면 origin 줄을 지운다)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', '겹침.txt': 'x\n' } });
  판.공용.쓰기('겹침.txt', 'x 세션\n');
  const O = 판.남push({ '겹침.txt': 'x 원격\n' });
  남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }));
  fs.writeFileSync(path.join(판.공용.gitdir(), '바로올리기-남김.json'), '{깨짐');
  판.남push({ 'a.txt': '2\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /깨졌다/);
  assert.equal(판.공용.머리(), O);
  const 올림 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['겹침.txt'], 메시지: 'x', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(올림.결과, '멈춤', JSON.stringify(올림));
  assert.equal(깃(판.원격)('show', 'master:겹침.txt'), 'x 원격\n');
});

test('남김: 가지를 옮기지 못해 되돌리면 남김 기록도 처음으로 돌아간다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', '겹침.txt': 'x\n' } });
  판.공용.쓰기('겹침.txt', 'x 세션\n');
  판.남push({ 'a.txt': '2\n', '겹침.txt': 'x 원격\n' });
  const B = 판.공용.머리();
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: { 가지옮기기직전: () => { 판.공용.g('commit', '-q', '--allow-empty', '-m', '끼어듦'); } } });
  assert.equal(r.결과, '실패', JSON.stringify(r));
  assert.notEqual(판.공용.머리(), B);
  assert.deepEqual(남김기록(판), {});
  assert.equal(판.공용.읽기('겹침.txt'), 'x 세션\n');
  assert.equal(판.공용.읽기('a.txt'), '1\n');
});

test('남김: 워크트리는 전처럼 하나라도 겹치면 옮기지 않는다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', '겹침.txt': 'x\n' } });
  const 워 = 판.워크트리('wt');
  워.쓰기('겹침.txt', 'x 세션\n');
  const 전 = 워.머리();
  판.남push({ 'a.txt': '2\n', '겹침.txt': 'x 원격\n' });
  const r = await 도구.따라가기({ 저장소: 워.폴더, 실행: true });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.equal(워.머리(), 전);
  assert.equal(워.읽기('a.txt'), '1\n');
});

test('남김: 남긴 파일을 조각으로 올리고도 겹치면 처음 바탕 커밋을 잃지 않는다(아르곤 A1)', async (t) => {
  const 판 = 새판(t, { 파일: { 'docs/_ops/트랙.md': 한줄씩('# 트랙', '- 첫 줄', '- 둘째 줄', '- 셋째 줄', '- 넷째 줄', '- 끝 줄') } });
  const B = 판.공용.머리();
  판.공용.쓰기('docs/_ops/트랙.md', 한줄씩('# 트랙', '- 첫 줄 세션 고침', '- 둘째 줄', '- 셋째 줄', '- 넷째 줄', '- 끝 줄 세션 고침'));
  판.남push({ 'docs/_ops/트랙.md': 한줄씩('# 트랙', '- 첫 줄 원격 고침', '- 둘째 줄', '- 셋째 줄', '- 넷째 줄', '- 끝 줄') });
  남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }));
  const 미리 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['docs/_ops/트랙.md'], 메시지: '트랙' });
  const 묶음 = 미리.조각보기[0].조각;
  const r = await 도구.올리기({ 저장소: 판.공용.폴더, 조각: [['docs/_ops/트랙.md', String(묶음[묶음.length - 1].id)]], 메시지: '끝 줄', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.ok(r.따라가기.남김, JSON.stringify(r.따라가기));
  assert.equal(남김기록(판)['docs/_ops/트랙.md'].커밋, B, '이력은 처음 바탕부터 본다');
  assert.match(판.공용.읽기('docs/_ops/트랙.md'), /첫 줄 세션 고침/);
});

test('남김: 합친 결과를 쓰기 직전에 세션이 저장하면 덮지 않고 바탕을 기억해, 올려도 origin 줄을 지우지 않는다(아르곤 A2)', async (t) => {
  const 판 = 새판(t, { 파일: { 'm.js': 'm1\nm2\nm3\nm4\nm5\n' } });
  const Bblob = 판.공용.g('rev-parse', 'HEAD:m.js').trim();
  판.공용.쓰기('m.js', 'm1 세션\nm2\nm3\nm4\nm5\n');
  const O = 판.남push({ 'm.js': 'm1\nm2\nm3\nm4\nm5 원격\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: { 따라가기쓰기직전: () => 판.공용.쓰기('m.js', 'm1 세션 막 저장\nm2\nm3\nm4\nm5\n') } });
  남겼다(r);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('m.js'), 'm1 세션 막 저장\nm2\nm3\nm4\nm5\n');
  assert.equal(남김기록(판)['m.js'].바탕, Bblob);
  const 올림 = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['m.js'], 메시지: 'm', 실행: true, 시험건너뜀: '시험 안' });
  assert.equal(올림.결과, '올림', JSON.stringify(올림));
  assert.equal(깃(판.원격)('show', 'master:m.js'), 'm1 세션 막 저장\nm2\nm3\nm4\nm5 원격\n');
});

test('남김: 옮기는 동안 작업본에서 세션 줄이 떨어지지 않아, 그때 읽어-고쳐-쓴 세션도 제 줄을 잃지 않는다(Fable 설계 검토 P1)', async (t) => {
  const 판 = 새판(t, { 파일: { 'm.js': 'm1\nm2\nm3\nm4\nm5\n', 'a.txt': '1\n' } });
  판.공용.쓰기('m.js', 'm1 세션\nm2\nm3\nm4\nm5\n');
  const O = 판.남push({ 'm.js': 'm1\nm2\nm3 원격\nm4\nm5\n', 'a.txt': '2\n' });
  const 본 = [];
  const 고리 = () => { const 글 = 판.공용.읽기('m.js'); 본.push(글); 판.공용.쓰기('m.js', `${글}세션이 붙인 줄\n`); };
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: { 가지옮기기직전: () => { 본.push(판.공용.읽기('m.js')); }, 따라가기쓰기직전: 고리 } });
  남겼다(r);
  assert.equal(판.공용.머리(), O);
  for (const 글 of 본) assert.match(글, /m1 세션/, '어느 순간에도 세션 줄이 작업본에 있다');
  assert.equal(판.공용.읽기('m.js'), 'm1 세션\nm2\nm3\nm4\nm5\n세션이 붙인 줄\n');
  const r2 = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r2.결과, '따라감', JSON.stringify(r2));
  assert.equal(r2.남김, undefined, JSON.stringify(r2));
  assert.equal(판.공용.읽기('m.js'), 'm1 세션\nm2\nm3 원격\nm4\nm5\n세션이 붙인 줄\n');
});

test('남김: 가지를 옮기기 전에 던져도 세션 파일은 그대로고 깨끗한 경로는 되돌아간다(Fable 설계 검토 P1)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'm.txt': 'm1\nm2\nm3\nm4\n', '겹침.txt': 'x\n' } });
  판.공용.쓰기('m.txt', 'm1 세션\nm2\nm3\nm4\n');
  판.공용.쓰기('겹침.txt', 'x 세션\n');
  판.남push({ 'a.txt': '2\n', 'm.txt': 'm1\nm2\nm3\nm4 원격\n', '겹침.txt': 'x 원격\n' });
  const B = 판.공용.머리();
  const 기록 = path.join(판.공용.gitdir(), '바로올리기-남김.json');
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: { 읽은나무직전: () => { fs.rmSync(기록, { force: true }); fs.mkdirSync(기록); } } });
  fs.rmSync(기록, { recursive: true, force: true });
  assert.equal(r.결과, '실패', JSON.stringify(r));
  assert.equal(판.공용.머리(), B);
  assert.equal(판.공용.읽기('m.txt'), 'm1 세션\nm2\nm3\nm4\n');
  assert.equal(판.공용.읽기('겹침.txt'), 'x 세션\n');
  assert.equal(판.공용.읽기('a.txt'), '1\n', '깨끗한 경로도 바탕 판으로');
  assert.equal(판.공용.g('diff', '--cached', '--name-only').trim(), '');
});

test('남김: 합친 결과를 끝내 못 쓰면 작업본 그대로 남기고 다음 번에 잇는다', async (t) => {
  const 판 = 새판(t, { 파일: { 'b.txt': 'b1\nb2\nb3\n' } });
  판.공용.쓰기('b.txt', 'b1 내 것\nb2\nb3\n');
  const O = 판.남push({ 'b.txt': 'b1\nb2\nb3 원격\n' });
  const 막음 = rename막기(t, 'b.txt', Infinity);
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: { 따라가기쓰기직전: 막음.걸기 } });
  막음.풀기();
  남겼다(r);
  assert.match(r.주의, /작업본 그대로 남겼다/);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('b.txt'), 'b1 내 것\nb2\nb3\n');
  const r2 = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r2.결과, '따라감', JSON.stringify(r2));
  assert.equal(판.공용.읽기('b.txt'), 'b1 내 것\nb2\nb3 원격\n');
});

test('남김: 계획 뒤에 올린 스테이징을 덮지 않는다(GPT GA1)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 's.txt': 's1\n' } });
  판.공용.쓰기('s.txt', 's1 세션\n');
  const O = 판.남push({ 'a.txt': '2\n', 's.txt': 's1 원격\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: { 가지옮기기직전: () => {
    판.공용.쓰기('s.txt', 's1 세션 스테이징\n');
    판.공용.g('add', 's.txt');
    판.공용.쓰기('s.txt', 's1 세션 더 고침\n');
  } } });
  남겼다(r);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.g('show', ':s.txt'), 's1 세션 스테이징\n', '스테이징이 그대로');
  assert.equal(판.공용.읽기('s.txt'), 's1 세션 더 고침\n');
  assert.equal(판.공용.읽기('a.txt'), '2\n');
});

test('남김: 남긴 파일 자리가 origin에서 폴더가 되어도 그 아래 경로가 지움으로 스테이징되지 않고, 파일을 치우면 받는다(GPT GA2)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', p: 'p1\n' } });
  판.공용.쓰기('p', 'p1 세션\n');
  const O = 판.남push({ 'a.txt': '2\n', p: null, 'p/child.txt': '자식\n' });
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  남겼다(r);
  assert.deepEqual(r.남김.map((x) => x.경로).sort(), ['p', 'p/child.txt']);
  assert.equal(판.공용.머리(), O);
  assert.equal(판.공용.읽기('p'), 'p1 세션\n');
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  assert.equal(판.공용.g('diff', '--cached', '--name-only').trim(), '', '스테이징이 생기지 않는다');
  fs.rmSync(path.join(판.공용.폴더, 'p'));
  const r2 = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true });
  assert.equal(r2.결과, '따라감', JSON.stringify(r2));
  assert.equal(판.공용.읽기('p/child.txt'), '자식\n');
  assert.deepEqual(판.공용.상태(), []);
  assert.deepEqual(남김기록(판), {});
});

test('따라가기 회차 잇기: 첫 회차가 남긴 경로만 다시 본 「이미 최신」이어도 다음 회차 결과를 그대로 낸다(아르곤 A3)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', '겹침.txt': 'x\n' } });
  판.공용.쓰기('겹침.txt', 'x 세션\n');
  const O = 판.남push({ '겹침.txt': 'x 원격\n' });
  남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true }));
  const 다음 = 판.남push({ 'a.txt': '2\n' });
  판.공용.g('fetch', '-q', 'origin');
  const 워 = 판.워크트리('wt', 'master');
  const { 공용따라가기, 맥락 } = 도구._시험;
  const c = 맥락({ 저장소: 워.폴더 });
  c.저장 = new Map();
  const r = 공용따라가기(c, O);
  assert.equal(r.결과, '따라감', JSON.stringify(r));
  assert.equal(판.공용.머리(), 다음);
  assert.equal(r.경로 > 0, true, JSON.stringify(r));
  assert.deepEqual(r.남김.map((x) => x.경로), ['겹침.txt']);
});

test('남김: 모드만 올린 스테이징도 덮지 않고, 인덱스를 맞추는 동안은 git add가 끼어들지 못한다(GPT 다시 검수 GA1 · GA3)', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 's.txt': 's1\n', 'm.txt': 'm1\n' } });
  판.공용.쓰기('s.txt', 's1 세션\n');
  판.공용.쓰기('m.txt', 'm1 세션\n');
  const O = 판.남push({ 'a.txt': '2\n', 's.txt': 's1 원격\n', 'm.txt': 'm1 원격\n' });
  let 끼어듦 = null;
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 시험고리: {
    가지옮기기직전: () => 판.공용.g('update-index', '--chmod=+x', 's.txt'),
    색인재검사뒤: () => { 끼어듦 = spawnSync('git', ['add', 'm.txt'], { cwd: 판.공용.폴더, encoding: 'utf8' }); },
  } });
  남겼다(r);
  assert.equal(r.주의, undefined, JSON.stringify(r));
  assert.equal(판.공용.머리(), O);
  assert.match(판.공용.g('ls-files', '-s', 's.txt'), /^100755 /, '모드 스테이징이 그대로');
  assert.notEqual(끼어듦.status, 0, 'index.lock을 쥔 동안 git add는 들어오지 못한다');
  assert.equal(판.공용.g('show', ':m.txt'), 'm1 원격\n');
  assert.ok(!fs.existsSync(path.join(판.공용.gitdir(), 'index.lock')), '잠금을 풀었다');
});

const 잠금걸기 = (판, 글) => { const 값 = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: 판.공용.폴더, input: 글, encoding: 'utf8' }).trim(); 판.공용.g('update-ref', 'refs/synk/따라가기잠금', 값); return 값; };
const 잠금값 = (판) => { const r = spawnSync('git', ['rev-parse', '-q', '--verify', 'refs/synk/따라가기잠금'], { cwd: 판.공용.폴더, encoding: 'utf8' }); return r.stdout.trim(); };
/** 끝난 프로세스의 번호 */
const 죽은번호 = () => spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout;

test('따라가기 잠금: 다른 세션이 공용 작업본을 따라가는 중이면 건너뛰고, 죽은 잠금은 회수한다 · 끝나면서 그사이 올라온 커밋까지 받는다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b\n' } });
  const 워 = 판.워크트리('wt');
  잠금걸기(판, `${process.pid} ${Date.now()} 산 주인\n`);
  워.쓰기('a.txt', '2\n');
  const r = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'a 2', 실행: true });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.공용따라가기.결과, '건너뜀', JSON.stringify(r.공용따라가기));
  assert.match(r.공용따라가기.이유, /따라가는 중/);
  assert.equal(판.공용.읽기('a.txt'), '1\n');
  잠금걸기(판, `${죽은번호()} ${Date.now()} 죽은 주인\n`);
  워.쓰기('a.txt', '3\n');
  const r2 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'a 3', 실행: true });
  assert.equal(r2.공용따라가기.결과, '따라감', JSON.stringify(r2.공용따라가기));
  assert.equal(판.공용.머리(), r2.머리);
  assert.equal(잠금값(판), '', '끝나면 잠금을 푼다');
  // 따라가는 사이 올라온 커밋까지
  워.쓰기('a.txt', '4\n');
  const r3 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'a 4', 실행: true, 공용안따라감: true });
  assert.equal(r3.결과, '올림');
  const 다음 = 판.남push({ 'b.txt': 'b 원격\n' });
  판.공용.g('fetch', '-q', 'origin');
  const { 공용따라가기, 맥락 } = 도구._시험;
  const c = 맥락({ 저장소: 워.폴더 });
  c.저장 = new Map();
  const r4 = 공용따라가기(c, r3.머리);
  assert.equal(r4.결과, '따라감', JSON.stringify(r4));
  assert.equal(판.공용.머리(), 다음, '목표 뒤에 올라온 커밋까지 받는다');
  assert.equal(판.공용.읽기('b.txt'), 'b 원격\n');
});

test('따라가기 잠금: 끊긴 잠금을 동시에 회수해도 한 프로세스만 잡고, 회수된 뒤의 옛 주인 풀기는 새 주인 잠금을 지우지 않는다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n' } });
  const { 따라가기잠금, 맥락 } = 도구._시험;
  const c = 맥락({ 저장소: 판.공용.폴더 });
  // 옛 주인이 잡은 뒤 30분이 지나 끊긴 것으로 회수되었다
  const 옛주인 = 따라가기잠금(c);
  assert.ok(옛주인);
  잠금걸기(판, `${죽은번호()} ${Date.now()} 끊긴 주인\n`);
  const 끊긴값 = 잠금값(판);
  옛주인.풀기();
  assert.equal(잠금값(판), 끊긴값, '내 값이 아니면 풀지 않는다');
  const 도구줄 = JSON.stringify(도구경로), 폴더줄 = JSON.stringify(판.공용.폴더);
  const 글 = `const d=require(${도구줄})._시험;const c=d.맥락({저장소:${폴더줄}});const l=d.따라가기잠금(c);process.stdout.write(l?'잡음':'못 잡음');setTimeout(()=>{if(l)l.풀기();},4000);`;
  const { spawn } = require('node:child_process');
  const 결과 = await Promise.all(Array.from({ length: 6 }, () => new Promise((풀림) => {
    const p = spawn(process.execPath, ['-e', 글], { stdio: ['ignore', 'pipe', 'pipe'] });
    let 나옴 = '';
    p.stdout.on('data', (d) => { 나옴 += d; });
    p.on('close', () => 풀림(나옴));
  })));
  assert.equal(결과.filter((x) => x === '잡음').length, 1, JSON.stringify(결과));
  assert.equal(잠금값(판), '', '주인이 끝나며 풀었다');
});

// ── 그사이 옮겨진 공용 작업본(2026-12-24) ─────────────────────────────────────
// 올리기는 시험을 돌고 잠금을 기다리는 사이, 따라가기 명령은 잠금을 기다리는 사이 다른 세션이 이 작업본을 옮긴다. 그 전에 읽은 HEAD로 계산하면
// 몇 분 뒤 「그사이 HEAD가 움직였다」로 버린다 — 12-15 ~ 12-24에 2,504번 가운데 358번이 그랬다.

/** 다른 세션이 공용 작업본을 목표까지 옮긴다 — 워크트리에서 올린 세션(공용따라가기)처럼 받아 둔 origin 최신까지 간다. */
const 다른세션이옮김 = (워, 목표) => {
  const { 공용따라가기, 맥락 } = 도구._시험;
  const c = 맥락({ 저장소: 워.폴더 });
  c.저장 = new Map();
  const r = 공용따라가기(c, 목표);
  assert.equal(r.결과, '따라감', JSON.stringify(r));
  return r;
};
/** 공용 작업본에서 올린 다른 세션처럼 제가 올린 커밋까지만 옮긴다. */
const 올린데까지옮김 = (판, 목표) => {
  const { 따라가기계획, 따라가기실행, 맥락 } = 도구._시험;
  const c = 맥락({ 저장소: 판.공용.폴더 });
  c.저장 = new Map();
  const r = 따라가기실행(c, 따라가기계획(c, 판.공용.머리(), 목표));
  assert.equal(r.결과, '따라감', JSON.stringify(r));
  return r;
};
/** 산 프로세스가 쥔 잠금을 걸고, 첫 기다림에서 할일을 한 뒤 푼다 → 도구에 넘길 잠깐 */
const 기다리는사이 = (판, 할일) => {
  let 함 = false;
  return () => {
    if (함) return;
    함 = true;
    판.공용.g('update-ref', '-d', 'refs/synk/따라가기잠금');
    할일();
  };
};
const 산잠금 = (판) => 잠금걸기(판, `${process.pid} ${Date.now()} 산 주인\n`);

test('옮겨진 공용: 올리는 사이 다른 세션이 이 작업본을 옮겼으면 옮겨진 자리에서 이어 따라간다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b\n' } });
  const 워 = 판.워크트리('wt');
  const 앞 = 판.공용.머리();
  const O = 판.남push({ 'b.txt': 'b 원격\n' });
  판.공용.쓰기('a.txt', '2\n');
  const r = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['a.txt'], 메시지: 'a 2', 실행: true, 시험고리: { push직전: () => 다른세션이옮김(워, O) } });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.바탕, 앞);
  assert.equal(r.따라가기.결과, '따라감', JSON.stringify(r.따라가기));
  assert.equal(r.따라가기.B, O, '옮겨진 자리가 시작점이다');
  assert.equal(판.공용.머리(), r.머리);
  assert.deepEqual(판.공용.상태(), []);
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  assert.equal(판.공용.읽기('b.txt'), 'b 원격\n');
  const 기록 = 따라감기록(판).map((x) => [x.B, x.T, x.결과]);
  assert.deepEqual(기록, [[앞, O, '따라감'], [O, r.머리, '따라감']], '헛돈 줄이 없고, 기록에도 옮겨진 자리가 시작점으로 남는다');
});

test('옮겨진 공용: 잠금을 기다리는 사이 내가 올린 커밋보다 앞까지 옮겨졌으면 뒤로 가지 않는다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b\n' } });
  const 워 = 판.워크트리('wt');
  let 뒤 = null;
  판.공용.쓰기('a.txt', '2\n');
  const 호출기록 = path.join(판.공용.gitdir(), '시험-git호출.txt'), 옛기록 = process.env.GIT_TRACE;
  process.env.GIT_TRACE = 호출기록;
  let r;
  try {
    r = await 도구.올리기({
      저장소: 판.공용.폴더, 경로들: ['a.txt'], 메시지: 'a 2', 실행: true,
      시험고리: { push직전: () => 산잠금(판) },
      잠깐: 기다리는사이(판, () => {
        뒤 = 판.남push({ 'b.txt': 'b 원격\n' });
        판.공용.g('fetch', '-q', 'origin');
        다른세션이옮김(워, 뒤);
        fs.writeFileSync(호출기록, '');
      }),
    });
  } finally { if (옛기록 === undefined) delete process.env.GIT_TRACE; else process.env.GIT_TRACE = 옛기록; }
  assert.equal(r.결과, '올림', JSON.stringify(r));
  const 호출 = fs.readFileSync(호출기록, 'utf8');
  assert.match(호출, /ls-tree|merge-base/, '잠금을 얻은 뒤의 git 호출이 적혔다');
  assert.doesNotMatch(호출, /merge-file/, '이미 받은 파일을 잠금을 쥔 채 다시 합치지 않는다');
  assert.ok(뒤, '잠금을 기다렸다');
  assert.equal(r.따라가기.결과, '이미 최신', JSON.stringify(r.따라가기));
  assert.equal(판.공용.머리(), 뒤, '더 앞의 자리에 그대로 있다');
  assert.deepEqual(판.공용.상태(), []);
  assert.equal(판.공용.읽기('a.txt'), '2\n');
  assert.equal(판.공용.읽기('b.txt'), 'b 원격\n');
});

test('옮겨진 공용: 그사이 다른 세션이 내가 올린 파일을 「방금 저장됨」으로 남겼으면 올린 판을 바탕으로 풀어 준다', async (t) => {
  const 줄들 = (첫, 끝) => 한줄씩(첫, '2', '3', '4', '5', '6', 끝);
  const 판 = 새판(t, { 파일: { 'm.txt': 줄들('1', '7') } });
  const 워 = 판.워크트리('wt');
  const O = 판.남push({ 'm.txt': 줄들('1 원격', '7') });
  판.공용.쓰기('m.txt', 줄들('1', '7 나'));
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['m.txt'], 메시지: 'm', 실행: true,
    시험고리: {
      push직전: () => {
        process.env.SYNK_따라가기_저장중초 = '3600';
        try { assert.deepEqual(다른세션이옮김(워, O).남김.map((x) => x.경로), ['m.txt']); } finally { process.env.SYNK_따라가기_저장중초 = '0'; }
      },
    },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.따라가기.결과, '따라감', JSON.stringify(r.따라가기));
  assert.equal(r.따라가기.남김, undefined, JSON.stringify(r.따라가기));
  assert.equal(판.공용.머리(), r.머리);
  assert.equal(판.공용.읽기('m.txt'), 줄들('1 원격', '7 나'));
  assert.deepEqual(판.공용.상태(), []);
  assert.deepEqual(남김기록(판), {});
});

test('옮겨진 공용: 따라가기 명령도 잠금을 기다리는 사이 옮겨진 자리에서 다시 잰다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b\n' } });
  const O1 = 판.남push({ 'a.txt': '2\n' });
  const O2 = 판.남push({ 'b.txt': 'b 원격\n' });
  판.공용.쓰기('쓰는중.txt', '세션\n');
  산잠금(판);
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 잠깐: 기다리는사이(판, () => 올린데까지옮김(판, O1)) });
  assert.equal(r.결과, '따라감', JSON.stringify(r));
  assert.equal(r.B, O1, '옮겨진 자리가 시작점이다');
  assert.equal(판.공용.머리(), O2);
  assert.deepEqual(판.공용.상태(), ['?? 쓰는중.txt']);
  // 받아 둔 origin보다 앞까지 옮겨졌으면 할 일이 없다
  const 워 = 판.워크트리('wt');
  const O3 = 판.남push({ 'a.txt': '3\n' });
  let O4 = null;
  산잠금(판);
  const r2 = await 도구.따라가기({
    저장소: 판.공용.폴더, 실행: true,
    잠깐: 기다리는사이(판, () => { O4 = 판.남push({ 'b.txt': 'b 둘째\n' }); 판.공용.g('fetch', '-q', 'origin'); 다른세션이옮김(워, O4); }),
  });
  assert.ok(O3 && O4);
  assert.equal(r2.결과, '이미 최신', JSON.stringify(r2));
  assert.equal(판.공용.머리(), O4, '뒤로 가지 않는다');
  assert.equal(판.공용.읽기('b.txt'), 'b 둘째\n');
});

test('옮겨진 공용: 기다리는 사이 origin에 없는 커밋이 쌓였으면 옮기지 않고 까닭을 말한다', async (t) => {
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b\n' } });
  판.남push({ 'b.txt': 'b 원격\n' });
  let 꼬리 = null;
  산잠금(판);
  const r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 잠깐: 기다리는사이(판, () => { 꼬리 = 판.미푸시({ 'c.txt': '안 올린 것\n' }); }) });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /origin에 (없는|올라가지 않은) 커밋/);
  assert.equal(판.공용.머리(), 꼬리);
  assert.equal(판.공용.읽기('b.txt'), 'b\n');
});

test('옮겨진 공용: 공용 문서에 줄을 더해 올리는 사이 받은 줄을 origin이 고쳤어도 옛 줄이 남지 않는다', async (t) => {
  const { 머리, r1, r3, P1, L } = 결정표;
  const 문서 = 'docs/_ops/결정.md';
  const 고친P1 = P1.replace('첫째로 붙여', '첫째로 붙였다가 고쳐');
  const 판 = 새판(t, { 파일: { [문서]: `${머리}${r1}${r3}` } });
  const O1 = 판.남push({ [문서]: `${머리}${P1}${r1}${r3}` }, 'P1 더함');
  판.남push({ [문서]: `${머리}${고친P1}${r1}${r3}` }, 'P1 고침');
  판.공용.쓰기(문서, `${머리}${L}${r1}${r3}`);
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: [문서], 조각: new Map([[문서, '전부']]), 메시지: 'L 더함', 실행: true,
    시험고리: { push직전: () => 올린데까지옮김(판, O1) },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.따라가기.결과, '따라감', JSON.stringify(r.따라가기));
  assert.equal(r.따라가기.남김, undefined, JSON.stringify(r.따라가기));
  assert.equal(판.공용.읽기(문서), 판.원격파일(문서), '옛 P1이 되살아나거나 두 번 들어가지 않는다');
  assert.deepEqual(판.공용.상태(), []);
});

test('옮겨진 공용: 남긴 코드 파일을 올리는 사이 다른 세션이 그 파일을 합쳐 두었으면, 합쳐 둔 판 위에서 이어 합친다', async (t) => {
  const 줄들 = (첫, 끝) => 한줄씩(첫, 'b', 'c', 'd', 'e', 'f', 끝);
  const 판 = 새판(t, { 파일: { 'c.js': 줄들('a', 'g') } });
  판.공용.쓰기('c.js', 줄들('a 세션', 'g'));
  const O1 = 판.남push({ 'c.js': 줄들('a', 'g 원격') });
  process.env.SYNK_따라가기_저장중초 = '3600';
  try { 남겼다(await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true })); } finally { process.env.SYNK_따라가기_저장중초 = '0'; }
  assert.deepEqual(Object.keys(남김기록(판)), ['c.js']);
  판.남push({ 'c.js': 줄들('a', 'g 원격 둘째') });
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['c.js'], 메시지: 'c', 실행: true, 시험건너뜀: '시험 안',
    // HEAD는 그대로인데 남긴 파일만 합쳐진다
    시험고리: { push직전: () => { 올린데까지옮김(판, O1); assert.deepEqual(남김기록(판), {}); assert.equal(판.공용.읽기('c.js'), 줄들('a 세션', 'g 원격')); } },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.따라가기.결과, '따라감', JSON.stringify(r.따라가기));
  assert.equal(r.따라가기.남김, undefined, JSON.stringify(r.따라가기));
  assert.equal(판.공용.읽기('c.js'), 줄들('a 세션', 'g 원격 둘째'));
  assert.deepEqual(판.공용.상태(), []);
});

test('옮겨진 공용: 새 파일을 올린 뒤 다른 세션이 여러 번 옮기고 남겼어도, 남긴 때의 판에서 이어 합친다', async (t) => {
  const 줄들 = (가운데, 끝) => 한줄씩('a', 'b', ...가운데, 'c', 'd', 끝);
  const 판 = 새판(t, { 파일: { 'a.txt': '1\n' } });
  판.공용.쓰기('n.js', 줄들([], 'e'));
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['n.js'], 메시지: 'n', 실행: true, 시험건너뜀: '시험 안',
    시험고리: { push직전: () => 산잠금(판) },
    잠깐: 기다리는사이(판, () => {
      // 내가 올린 커밋까지, 이어 남이 줄을 더한 판까지 옮긴 뒤, 세션이 고치는 사이 남이 그 줄을 다시 고친 판은 남겨 둔다
      올린데까지옮김(판, 판.공용.g('rev-parse', 'origin/master').trim());
      const 앞 = 판.남push({ 'n.js': 줄들(['남'], 'e') });
      판.공용.g('fetch', '-q', 'origin');
      올린데까지옮김(판, 앞);
      assert.equal(판.공용.읽기('n.js'), 줄들(['남'], 'e'));
      판.공용.쓰기('n.js', 줄들(['남'], 'e 세션'));
      const 뒤 = 판.남push({ 'n.js': 줄들(['남 고침'], 'e') });
      판.공용.g('fetch', '-q', 'origin');
      process.env.SYNK_따라가기_저장중초 = '3600';
      try { assert.deepEqual(올린데까지옮김(판, 뒤).남김.map((x) => x.경로), ['n.js']); } finally { process.env.SYNK_따라가기_저장중초 = '0'; }
    }),
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.따라가기.남김, undefined, JSON.stringify(r.따라가기));
  assert.equal(판.공용.읽기('n.js'), 줄들(['남 고침'], 'e 세션'));
  assert.deepEqual(남김기록(판), {});
});

test('옮겨진 공용: 앞까지 옮겨진 뒤 받아 둔 origin 참조가 뒤로 돌아가 있어도, 그 위에 올리지 않은 커밋이 쌓였어도 HEAD를 그대로 둔다', async (t) => {
  for (const 꼴 of ['참조가 뒤로', '올리지 않은 커밋']) {
    const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b\n' } });
    let 앞자리 = null;
    판.공용.쓰기('a.txt', '2\n');
    const r = await 도구.올리기({
      저장소: 판.공용.폴더, 경로들: ['a.txt'], 메시지: 'a 2', 실행: true,
      시험고리: { push직전: () => 산잠금(판) },
      잠깐: 기다리는사이(판, () => {
        const 내것 = 판.공용.g('rev-parse', 'origin/master').trim();
        if (꼴 === '참조가 뒤로') {
          // 다른 세션이 더 올리고 거기까지 옮겼는데, 늦게 끝난 push가 참조를 제 커밋으로 되돌렸다
          앞자리 = 판.남push({ 'b.txt': 'b 원격\n' });
          판.공용.g('fetch', '-q', 'origin');
          올린데까지옮김(판, 앞자리);
          판.공용.g('update-ref', 'refs/remotes/origin/master', 내것);
        } else {
          올린데까지옮김(판, 내것);
          앞자리 = 판.미푸시({ 'c.txt': '안 올린 것\n' });
          판.공용.g('branch', '보관');   // 같은 커밋이 다른 가지에 있어도 뒤로 가지 않는다
        }
      }),
    });
    assert.equal(r.결과, '올림', JSON.stringify(r));
    assert.ok(앞자리, '잠금을 기다렸다');
    assert.equal(r.따라가기.결과, '이미 최신', `${꼴}: ${JSON.stringify(r.따라가기)}`);
    assert.equal(판.공용.머리(), 앞자리, 꼴);
    assert.equal(판.공용.읽기('a.txt'), '2\n');
    assert.deepEqual(판.공용.상태(), []);
  }
});

test('옮겨진 공용: 내 커밋을 받은 뒤에 남긴 파일은 남긴 때의 판 그대로 본다 — 되돌린 내 변경을 다시 얹어 세션이 쓴 파일을 지우지 않는다', async (t) => {
  const 판 = 새판(t, { 파일: { 'f.js': '0\n', 'b.txt': 'b\n' } });
  const 받아옮김 = (파일들) => { const 갈곳 = 판.남push(파일들); 판.공용.g('fetch', '-q', 'origin'); return 올린데까지옮김(판, 갈곳); };
  let 남긴 = null;
  판.공용.쓰기('f.js', '1\n');
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['f.js'], 메시지: 'f 1', 실행: true, 시험건너뜀: '시험 안',
    시험고리: { push직전: () => 산잠금(판) },
    잠깐: 기다리는사이(판, () => {
      올린데까지옮김(판, 판.공용.g('rev-parse', 'origin/master').trim());
      받아옮김({ 'f.js': '0\n' });                 // origin이 내 변경을 되돌렸다
      판.공용.쓰기('f.js', '1\n');                 // 다른 세션이 제 까닭으로 다시 1을 썼다
      남긴 = 받아옮김({ 'f.js': null }).남김;        // origin이 그 파일을 지웠다 — 고치는 중이라 남는다
    }),
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.deepEqual(남긴.map((x) => x.경로), ['f.js']);
  assert.equal(판.공용.있나('f.js') && 판.공용.읽기('f.js'), '1\n', '세션이 쓴 파일이 그대로 있다');
  assert.deepEqual(Object.keys(남김기록(판)), ['f.js']);
});

test('옮겨진 공용: 내 줄을 origin이 뺐다가 도로 넣는 사이 다른 세션이 그 파일을 쓰고 있었으면, 도로 넣은 줄을 지우지 않는다', async (t) => {
  const 줄들 = (첫, 넷째, 끝) => 한줄씩(...첫, 'b', 'c', 넷째, 'e', 'f', 끝);
  const 판 = 새판(t, { 파일: { 'c.js': 줄들([], 'd', '끝') } });
  const 받아옮김 = (글) => { const 갈곳 = 판.남push({ 'c.js': 글 }); 판.공용.g('fetch', '-q', 'origin'); return 올린데까지옮김(판, 갈곳); };
  판.공용.쓰기('c.js', 줄들(['도우미'], 'd', '끝'));
  let 남긴 = null;
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['c.js'], 메시지: '도우미', 실행: true, 시험건너뜀: '시험 안',
    시험고리: { push직전: () => 산잠금(판) },
    잠깐: 기다리는사이(판, () => {
      올린데까지옮김(판, 판.공용.g('rev-parse', 'origin/master').trim());
      받아옮김(줄들([], 'd2', '끝'));                       // 내 줄을 뺐다
      판.공용.쓰기('c.js', 줄들([], 'd2', '끝 세션'));       // 다른 세션이 그 판 위에서 쓰는 중이다
      process.env.SYNK_따라가기_저장중초 = '3600';
      try { 남긴 = 받아옮김(줄들(['도우미'], 'd2', '끝')).남김; } finally { process.env.SYNK_따라가기_저장중초 = '0'; }   // 내 줄을 도로 넣었다
    }),
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.deepEqual(남긴.map((x) => x.경로), ['c.js']);
  assert.equal(r.따라가기.결과, '따라감', JSON.stringify(r.따라가기));
  assert.equal(판.공용.읽기('c.js'), 줄들(['도우미'], 'd2', '끝 세션'));
  assert.deepEqual(남김기록(판), {});
});

test('옮겨진 공용: 내가 고친 파일이 그사이 사라지고 다른 세션이 새로 만들었으면, 받은 판으로 보지 않고 남긴다', async (t) => {
  const 원래 = 한줄씩('a', '2', '3', '4', 'z'), 고친 = 한줄씩('b', '2', '3', '4', 'z');
  const 판 = 새판(t, { 파일: { 'f.txt': 원래, 'b.txt': 'b\n' } });
  const 지움 = 판.남push({ 'f.txt': null });
  판.남push({ 'f.txt': 한줄씩('a', '2', '3', '4') });
  판.공용.쓰기('f.txt', 고친);
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['f.txt'], 메시지: 'f', 실행: true,
    시험고리: { push직전: () => { 판.공용.쓰기('f.txt', 원래); 올린데까지옮김(판, 지움); assert.equal(판.공용.있나('f.txt'), false); 판.공용.쓰기('f.txt', 고친); } },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(판.원격파일('f.txt'), 한줄씩('b', '2', '3', '4'));
  assert.equal(판.공용.읽기('f.txt'), 고친, '새로 만든 파일의 줄을 잃지 않는다');
  assert.deepEqual(Object.keys(남김기록(판)), ['f.txt']);
});

test('옮겨진 공용: 기다리는 사이 올리지 않은 커밋이 쌓였으면, 같은 커밋이 다른 가지에 있어도 공용 작업본에서 빼지 않는다', async (t) => {
  for (const 명령 of ['올리기', '따라가기']) {
    const 판 = 새판(t, { 파일: { 'a.txt': '1\n', 'b.txt': 'b\n' } });
    판.남push({ 'b.txt': 'b 원격\n' });
    let 꼬리 = null;
    const 잠깐 = 기다리는사이(판, () => { 꼬리 = 판.미푸시({ 'c.txt': '안 올린 것\n' }); 판.공용.g('branch', '보관'); });
    let r;
    if (명령 === '올리기') {
      판.공용.쓰기('a.txt', '2\n');
      const o = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['a.txt'], 메시지: 'a 2', 실행: true, 시험고리: { push직전: () => 산잠금(판) }, 잠깐 });
      assert.equal(o.결과, '올림', JSON.stringify(o));
      r = o.따라가기;
    } else {
      산잠금(판);
      r = await 도구.따라가기({ 저장소: 판.공용.폴더, 실행: true, 잠깐 });
    }
    assert.ok(꼬리, '잠금을 기다렸다');
    assert.match(String(r.이유), /꼬리/, `${명령}: ${JSON.stringify(r)}`);
    assert.equal(판.공용.머리(), 꼬리, 명령);
    assert.equal(판.공용.읽기('c.txt'), '안 올린 것\n');
  }
});
