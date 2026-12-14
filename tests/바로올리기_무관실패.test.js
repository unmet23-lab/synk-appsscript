/* 바로올리기 — --무관실패 · --무관까닭(12-14 장 docs/오리진/판/261212-ALL-push-named-unrelated-failures.md).
 * 관련 시험은 평소대로 고르고 돌린 뒤 판정에서만 이름 붙인 시험 파일을 뺀다. 시험 실행기는 가짜 결과(옵션.관련시험돌리기)로 바꿔 끼운다.
 * 판정 함수(git-publish-core.cjs 무관실패판정)는 따로 보고, 실제 올리기는 임시 bare 원격과 세션 워크트리로 잰다(tests/lib/바로올리기판.js). */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const { REPO, 도구경로, 도구, 새판 } = require('./lib/바로올리기판.js');
const core = require(path.join(REPO, 'tools', 'lib', 'git-publish-core.cjs'));

const 가 = 'tests/가.test.js', 나 = 'tests/나.test.js', 다 = 'tests/다.test.js';

// ── 판정 함수 ───────────────────────────────────────────────────────────────

const 깨진결과 = (...파일들) => ({
  통과함: false, 시험: 10, 통과: 10 - 파일들.length, 실패수: 파일들.length, 취소: 0,
  실패: 파일들.map((f) => ({ 이름: `${f} 속 시험`, 위치: `${f}:3:1`, 파일: f })),
});

test('무관실패판정: 적은 파일만 깨지면 덮고, 적지 않은 파일이 깨지면 그 이름을 낸다', () => {
  const 고른시험 = [가, 나, 다];
  assert.deepEqual(core.무관실패판정(깨진결과(가), [가], { 고른시험 }), { 덮음: true, 깨짐: [가], 통과: [], 안고름: [], 나머지통과: 2 });
  assert.deepEqual(core.무관실패판정(깨진결과(가, 나), [가], { 고른시험 }), { 덮음: false, 목록밖: [나], 까닭: '--무관실패에 적지 않은 파일이 깨졌다' });
  // 적은 파일이 통과했으면 덮되 그 파일은 통과 목록에, 고르지 않은 파일은 안고름에
  assert.deepEqual(core.무관실패판정(깨진결과(가), [가, 나, 'tests/없음.test.js'], { 고른시험 }),
    { 덮음: true, 깨짐: [가], 통과: [나], 안고름: ['tests/없음.test.js'], 나머지통과: 2 });
  assert.deepEqual(core.무관실패판정({ 통과함: true, 실패: [] }, [가], { 고른시험 }), { 덮음: true, 깨짐: [], 통과: [가], 안고름: [], 나머지통과: 3 });
  assert.equal(core.무관실패줄(core.무관실패판정(깨진결과(가), [가], { 고른시험 }), 'master에서도 빨강'),
    `관련 시험 무관 실패: ${가} — master에서도 빨강 (나머지 2개 통과)`);
  assert.equal(core.무관실패줄(core.무관실패판정({ 통과함: true, 실패: [] }, [가], { 고른시험 }), 'x'), '', '깨진 파일이 없으면 커밋 글 줄도 없다');
});

test('무관실패판정: 시간 넘김 · TAP 오류 · CI 희소 걸림 · 못 본 파일 · 파일 칸 없음 · 기록 없는 실패는 덮지 않는다', () => {
  const 고른시험 = [가, 나];
  const 안덮음 = (r, 까닭) => {
    const 판 = core.무관실패판정(r, [가, 나], { 고른시험 });
    assert.equal(판.덮음, false, JSON.stringify(r));
    assert.match(판.까닭, 까닭);
  };
  안덮음({ ...깨진결과(가), 시간넘김: true }, /시간 넘김/);
  안덮음({ ...깨진결과(), 시간넘김: true }, /시간 넘김/);
  안덮음({ ...깨진결과(가), TAP오류: 'TAP 마지막 줄이 끝나지 않았다' }, /TAP 오류/);
  안덮음({ ...깨진결과(가), 희소: { 걸림: [{ 시험: 가, 커밋없음: true, 파일들: ['x'] }], 못봄: [] } }, /희소/);
  안덮음({ ...깨진결과(가), 못봄: { 돌던중: 1, 안돌림: 0 } }, /못 본/);
  안덮음({ ...깨진결과(가), 실패: [{ 이름: '파일 모름', 위치: null }] }, /파일 칸/);
  안덮음({ ...깨진결과(가), 실패: [{ 이름: `${가} (띄우지 못함 ENOENT)`, 위치: 가, 파일: 가, 기록없음: true }] }, /실패 줄 없이/);
  안덮음({ 통과함: false, 실패: [] }, /결과에 없다/);
  안덮음(null, /읽지 못했다/);
});

test('무관목록읽기: 쉼표 · 여러 번 · 역슬래시 · ./ 를 저장소 기준 경로로 맞춘다', () => {
  assert.deepEqual(core.무관목록읽기([`${가}, ${나}`, '.\\tests\\다.test.js', 가, ' ']), [가, 나, 다]);
  assert.deepEqual(core.무관목록읽기(''), []);
});

test('멈춤 안내: 깨진 파일을 채운 --무관실패 명령을 먼저 권하고 --시험건너뜀은 시간 안에 못 돌 때만이라고 적는다', () => {
  const 글 = core.시험멈춤안내(깨진결과(가, 나), [가, 나, 다], null);
  assert.match(글, new RegExp(`--무관실패 "${가},${나}" --무관까닭 "<까닭>"`));
  assert.ok(글.indexOf('--무관실패') < 글.indexOf('--시험건너뜀'), 글);
  assert.match(글, /--시험건너뜀 "<까닭>"은 시험이 시간 안에 돌지 못할 때만 쓴다/);
  // 덮을 수 없는 실패(TAP 오류)에는 --무관실패를 권하지 않는다
  assert.doesNotMatch(core.시험멈춤안내({ ...깨진결과(가), TAP오류: '끊김' }, [가], null), /--무관실패 "/);
});

// ── 실제 올리기(가짜 시험 결과) ───────────────────────────────────────────────

const 흐름 = 'name: syntax-check\non:\n  push:\n    paths-ignore:\n      - \'docs/_ops/트랙.md\'\njobs:\n  check:\n    steps:\n      - run: node --test --test-reporter=tap tests/*.test.js\n';
const 값시험 = (이름) => "const { test } = require('node:test'); const assert = require('node:assert');\n"
  + `test('${이름}: tools/값.json 의 값은 1이다', () => { assert.equal(require('../tools/값.json').값, 1); });\n`;
const 무관판 = (t) => 새판(t, { 파일: {
  '.github/workflows/syntax-check.yml': 흐름, [가]: 값시험('가'), [나]: 값시험('나'), [다]: 값시험('다'), 'tools/값.json': '{"값":1}\n', 'a.txt': '1\n',
} });
const 메시지 = '값 2\n\n본문\n\nCo-Authored-By: 시험 <t@example.invalid>\n';

/** 고른 시험 셋에 대해 주어진 파일만 깨진 가짜 결과를 내는 실행기. 받은 시험 목록을 남긴다. */
function 가짜(깨질 = [], 덧 = {}) {
  const 받음 = [];
  const 돌리기 = ({ 시험 }) => {
    받음.push([...시험]);
    const 실패 = 깨질.filter((f) => 시험.includes(f)).map((f) => ({ 이름: `${f} 속 시험`, 위치: `${f}:2:1`, 파일: f }));
    return { 통과함: !실패.length, 시험: 시험.length, 통과: 시험.length - 실패.length, 실패수: 실패.length, 취소: 0, 실패, 초: 1, 끝난시험: [...시험], ...덧 };
  };
  return { 돌리기, 받음 };
}
const 원격몸 = (판) => execFileSync('git', ['--git-dir', 판.원격, 'log', '-1', '--format=%B', 'master'], { encoding: 'utf8' });

test('① 적은 파일만 깨지면 나머지 관련 시험을 다 돌리고 올리며, 커밋 글 트레일러 앞에 「관련 시험 무관 실패:」 한 줄을 남긴다', async (t) => {
  const 판 = 무관판(t);
  const 워 = 판.워크트리('wt');
  워.쓰기('tools/값.json', '{"값":2}\n');
  const g = 가짜([가]);
  const r = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지, 실행: true, 관련시험돌리기: g.돌리기,
    무관실패: 가, 무관까닭: 'master에서도 빨강\n(CP949 출력)' });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.deepEqual(g.받음, [[가, 나, 다]], '고른 시험은 평소대로 모두 돈다');
  assert.equal(판.원격파일('tools/값.json'), '{"값":2}\n');
  assert.equal(r.머리, 판.원격머리());
  assert.match(원격몸(판), new RegExp(`본문\\n\\n관련 시험 무관 실패: ${가} — master에서도 빨강 \\(CP949 출력\\) \\(나머지 2개 통과\\)\\n\\nCo-Authored-By: 시험`));
  assert.deepEqual(r.관련시험.무관, { 깨짐: [가], 통과: [], 안고름: [], 나머지통과: 2 });
  assert.match(도구._시험.올리기글(r), /관련 시험 무관 실패로 덮음: tests\/가\.test\.js/);
  assert.equal(워.머리(), 판.원격머리(), '작업본도 고친 커밋으로 따라간다');
});

test('② 적지 않은 파일이 하나 깨지면 아무것도 올리지 않고 멈추며 그 파일 이름을 보인다', async (t) => {
  const 판 = 무관판(t);
  const 워 = 판.워크트리('wt');
  워.쓰기('tools/값.json', '{"값":2}\n');
  const 전 = 판.원격머리();
  const r = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지, 실행: true, 관련시험돌리기: 가짜([가, 나]).돌리기,
    무관실패: 가, 무관까닭: '무관' });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /--무관실패에 적지 않은 파일이 깨졌다: tests\/나\.test\.js/);
  assert.deepEqual(r.관련시험.무관, { 목록밖: [나] });
  assert.match(도구._시험.올리기글(r), /✗ tests\/나\.test\.js 속 시험/);
  assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
});

test('③ 적은 파일이 통과했으면 올리고 「<파일>은 통과했다. 다음에는 뺀다」를 보이며, 커밋 글에는 깨진 파일만 적는다', async (t) => {
  const 판 = 무관판(t);
  const 워 = 판.워크트리('wt');
  워.쓰기('tools/값.json', '{"값":2}\n');
  const r = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지, 실행: true, 관련시험돌리기: 가짜([가]).돌리기,
    무관실패: [`${가},${나}`], 무관까닭: '무관' });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  const 몸 = 원격몸(판);
  assert.match(몸, new RegExp(`관련 시험 무관 실패: ${가} — 무관 \\(나머지 2개 통과\\)`));
  assert.doesNotMatch(몸, /나\.test\.js/);
  assert.match(도구._시험.올리기글(r), /tests\/나\.test\.js은 통과했다\. 다음에는 뺀다/);

  // 적은 파일이 모두 통과하면 커밋 글은 그대로이고 「다음에는 뺀다」만 보인다
  워.쓰기('tools/값.json', '{"값":3}\n');
  const 모두통과 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지: '값 3\n', 실행: true, 관련시험돌리기: 가짜([]).돌리기,
    무관실패: 가, 무관까닭: '무관' });
  assert.equal(모두통과.결과, '올림', JSON.stringify(모두통과));
  assert.equal(원격몸(판), '값 3\n\n');
  assert.match(도구._시험.올리기글(모두통과), /tests\/가\.test\.js은 통과했다\. 다음에는 뺀다/);
});

test('④ 시간 넘김과 TAP 오류는 --무관실패가 있어도 옵션이 없을 때와 같은 결과다(멈춤 또는 주의)', async (t) => {
  const 경우 = {
    '시간만 넘김(주의)': () => ({ 통과함: false, 시험: 1, 통과: 1, 실패수: 0, 취소: 0, 실패: [], 시간넘김: true, 이유: '15분 안에 끝나지 않았다', 초: 900 }),
    '시간 넘김 + 깨짐(멈춤)': () => ({ 통과함: false, 시험: 2, 통과: 1, 실패수: 1, 취소: 0, 실패: [{ 이름: '가 속', 위치: 가, 파일: 가 }], 시간넘김: true, 이유: '15분 안에 끝나지 않았다', 초: 900 }),
    'TAP 오류(멈춤)': () => ({ 통과함: false, 시험: 1, 통과: 0, 실패수: 1, 취소: 0, 실패: [{ 이름: '가 속', 위치: 가, 파일: 가 }], TAP오류: 'TAP 마지막 줄이 끝나지 않았다', 이유: 'TAP 마지막 줄이 끝나지 않았다', 초: 3 }),
  };
  for (const [이름, 결과] of Object.entries(경우)) {
    const 판들 = [];
    for (const 옵션있음 of [false, true]) {
      const 판 = 무관판(t);
      const 워 = 판.워크트리('wt');
      워.쓰기('tools/값.json', '{"값":2}\n');
      const 전 = 판.원격머리();
      const r = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지: '값 2\n', 실행: true, 관련시험돌리기: 결과,
        ...(옵션있음 ? { 무관실패: 가, 무관까닭: '무관' } : {}) });
      판들.push({ 결과: r.결과, 주의: r.주의 || null, 올라감: 판.원격머리() !== 전, 몸: 판.원격머리() !== 전 ? 원격몸(판) : null });
    }
    assert.deepEqual(판들[1], 판들[0], 이름);
    assert.equal(판들[0].결과, 이름.includes('주의') ? '올림' : '멈춤', 이름);
  }
});

test('⑤ --무관실패와 --무관까닭 가운데 하나만 주면 사용법 오류다(명령줄은 종료 2)', async (t) => {
  assert.throws(() => 도구.인자읽기(['a.txt', '-m', 'x', '--무관실패', 가]), /함께 준다/);
  assert.throws(() => 도구.인자읽기(['a.txt', '-m', 'x', '--무관까닭', '까닭']), /함께 준다/);
  assert.throws(() => 도구.인자읽기(['따라가기', '--무관실패', 가, '--무관까닭', 'x']), /받지 않는다/);
  const 읽음 = 도구.인자읽기(['a.txt', '-m', 'x', '--무관실패', 가, '--무관실패', 나, '--무관까닭', '까닭']);
  assert.deepEqual([읽음.무관실패, 읽음.무관까닭], [[가, 나], '까닭']);
  const 판 = 무관판(t);
  const 워 = 판.워크트리('wt');
  워.쓰기('a.txt', '2\n');
  await assert.rejects(도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'x', 실행: true, 무관실패: 가 }), /함께 준다/);
  await assert.rejects(도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'x', 실행: true, 무관까닭: 'x' }), /함께 준다/);
  await assert.rejects(도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'x', 실행: true, 무관실패: ' , ', 무관까닭: 'x' }), /시험 파일을 적는다/);
  await assert.rejects(도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'x', 실행: true, 무관실패: 가, 무관까닭: ' ' }), /까닭을 적는다/);
  await assert.rejects(도구.올리기({ 저장소: 워.폴더, 경로들: ['a.txt'], 메시지: 'x', 실행: true, 무관실패: 가, 무관까닭: 'x', 시험건너뜀: 'y' }), /함께 주지 않는다/);
  for (const 인자 of [['--무관실패', 가], ['--무관까닭', '까닭']]) {
    const 돌림 = spawnSync(process.execPath, [도구경로, 'a.txt', '-m', 'x', ...인자, '--실행'], { cwd: 워.폴더, encoding: 'utf8' });
    assert.equal(돌림.status, 2, 돌림.stdout + 돌림.stderr);
    assert.match(돌림.stderr, /함께 준다/);
  }
});

test('멈춤 안내(옵션 없음): 관련 시험이 깨지면 깨진 파일 이름을 채운 --무관실패 명령이 --시험건너뜀보다 먼저 나온다', async (t) => {
  const 판 = 무관판(t);
  const 워 = 판.워크트리('wt');
  워.쓰기('tools/값.json', '{"값":2}\n');
  const r = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true, 관련시험돌리기: 가짜([나, 가]).돌리기 });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /관련 시험이 깨졌다\(2\/3\)/);
  assert.match(r.이유, /--무관실패 "tests\/가\.test\.js,tests\/나\.test\.js" --무관까닭 "<까닭>"/);
  assert.ok(r.이유.indexOf('--무관실패') < r.이유.indexOf('--시험건너뜀'), r.이유);
  assert.match(r.이유, /시험이 시간 안에 돌지 못할 때만/);
  assert.equal(r.관련시험.무관, undefined);
});

// ⑥ 새 옵션 없이 돌린 올리기는 고치기 전과 같다. 기대값은 고치기 전 도구(f7aaa8ba04)로 같은 입력을 돌려 얻은 것이다.
//   비교 칸: 결과 · 이유 · 주의 · 관련시험 요약(결과의 초 제외) · 올라간 커밋 글.
function 전후모양(r, 몸) {
  const 관련 = r.관련시험 ? { ...r.관련시험, ...(r.관련시험.결과 ? { 결과: { ...r.관련시험.결과, 초: undefined } } : {}) } : null;
  return JSON.parse(JSON.stringify({ 결과: r.결과, 이유: r.이유 ?? null, 주의: r.주의 ?? null, 관련시험: 관련, 몸 }));
}

test('⑥ 새 옵션 없이 시험 통과 · --시험건너뜀 · 고른 시험 없음의 결과와 커밋 글이 고치기 전과 같다', async (t) => {
  const 판 = 무관판(t);
  const 워 = 판.워크트리('wt');
  워.쓰기('tools/값.json', '{"값":2}\n');
  const 통과 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지, 실행: true, 관련시험돌리기: 가짜([]).돌리기 });
  assert.deepEqual(전후모양(통과, 원격몸(판)), {
    결과: '올림', 이유: null, 주의: null,
    관련시험: { 수: 3, 시험: [가, 나, 다], 기록전용: false, 지도: null, 결과: { 통과함: true, 시험: 3, 통과: 3, 실패수: 0, 취소: 0, 실패: [], 끝난시험: [가, 나, 다] } },
    몸: '값 2\n\n본문\n\nCo-Authored-By: 시험 <t@example.invalid>\n\n',
  });

  워.쓰기('tools/값.json', '{"값":3}\n');
  const 건너뜀 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/값.json'], 메시지, 실행: true, 관련시험돌리기: 가짜([가]).돌리기, 시험건너뜀: '따로 돌려 통과' });
  assert.deepEqual(전후모양(건너뜀, 원격몸(판)), {
    결과: '올림', 이유: null, 주의: null,
    관련시험: { 수: 3, 시험: [가, 나, 다], 기록전용: false, 지도: null, 건너뜀: '따로 돌려 통과' },
    몸: '값 2\n\n본문\n\n관련 시험 건너뜀: 따로 돌려 통과\n\nCo-Authored-By: 시험 <t@example.invalid>\n\n',
  });

  워.쓰기('docs/_ops/트랙.md', '- 기록\n');
  const 없음 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['docs/_ops/트랙.md'], 메시지: '트랙\n', 실행: true, 관련시험돌리기: 가짜([가]).돌리기 });
  assert.deepEqual(전후모양(없음, 원격몸(판)), {
    결과: '올림', 이유: null, 주의: null,
    관련시험: { 수: 0, 시험: [], 지도: null, 기록전용: true },
    몸: '트랙\n\n',
  });
  // 고른 시험이 없을 때 붙인 --무관실패는 쓰이지 않았다고만 알리고 커밋 글은 그대로다
  워.쓰기('docs/_ops/트랙.md', '- 기록\n- 둘\n');
  const 헛 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['docs/_ops/트랙.md'], 메시지: '트랙 둘\n', 실행: true, 무관실패: 가, 무관까닭: 'x' });
  assert.equal(헛.결과, '올림', JSON.stringify(헛));
  assert.equal(원격몸(판), '트랙 둘\n\n');
  assert.match(도구._시험.올리기글(헛), /고른 시험이 없어 --무관실패는 쓰이지 않았다\. 다음에는 빼도 된다/);
});

// ── 검수 지적 보강(origin-261212-ALL-push-named-unrelated-failures-a) ─────────────

test('무관실패판정: 깨지거나 취소된 시험 수보다 파일을 가른 실패가 적으면 덮지 않는다(GA1)', () => {
  const 고른시험 = [가, 나, 다];
  const 판 = core.무관실패판정({ ...깨진결과(가), 실패수: 2 }, [가], { 고른시험 });
  assert.equal(판.덮음, false);
  assert.match(판.까닭, /2개 가운데 1개만/);
  assert.equal(core.무관실패판정({ ...깨진결과(가), 취소: 1 }, [가], { 고른시험 }).덮음, false, '취소된 시험도 파일을 모르면 덮지 않는다');
});

test('멈춤 안내: 역슬래시 파일도 명령을 권하고(A1 · GA3), 목록 밖이 깨지면 모든 깨진 파일을 채운 명령을 보인다(GA4)', () => {
  const 역 = { ...깨진결과(가), 실패: [{ 이름: 'x', 위치: 'tests\\가.test.js:1:1', 파일: 'tests\\가.test.js' }] };
  assert.match(core.시험멈춤안내(역, [가], null), new RegExp(`--무관실패 "${가}" --무관까닭`));
  const 판 = core.무관실패판정(깨진결과(가, 나), [가], { 고른시험: [가, 나] });
  const 글 = core.시험멈춤안내(깨진결과(가, 나), [가, 나], 판);
  assert.match(글, new RegExp(`적지 않은 파일이 깨졌다: ${나}`));
  assert.match(글, new RegExp(`--무관실패 "${가},${나}" --무관까닭 "<까닭>"`));
  assert.ok(글.indexOf('--무관실패 "') < 글.indexOf('--시험건너뜀'), 글);
});
