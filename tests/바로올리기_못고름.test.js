/* 바로올리기 — 무엇을 확인해야 하는지 고르지 못하면 올리지 않는다(2026-12-20).
 * 관련 시험이나 짝 검사를 고르다 오류가 나면 「고른 것 0개」로 세어 그 단계를 통째로 건너뛴 채 push했고, 결과에는 「고르지 못했다」 한 줄만 남았다.
 * 12-20에 node_modules가 없는 워크트리의 미리 보기가 「Cannot find module 'acorn'」으로 시험 208개를 하나도 고르지 못해 드러났다.
 * 시험판의 코드 고침은 일부러 그 시험을 깨뜨리는 것이다 — 올라가면 깨진 코드가 시험 없이 올라간 것이다.
 * 임시 bare 원격과 세션 워크트리로 잰다(tests/lib/바로올리기판.js). 실제 저장소 · 원격은 건드리지 않는다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { 도구, 도구경로, 깃, 새판 } = require('./lib/바로올리기판.js');
// 도구가 부르는 바로 그 모듈 — 도구 사본(SYNK_BARO_TOOL)으로 돌 때도 같은 폴더의 것이다
const 곁 = (이름) => require(path.join(path.dirname(도구경로), 이름));
const 관련시험 = 곁('관련시험.js'), 짝검사 = 곁('짝검사.js');
const { 못고른요약 } = 곁('lib/git-publish-core.cjs');
const { 올리기글, 이어종료코드 } = 도구._시험;
// 급할 때 SYNK_짝검사=끔으로 올리면 push 앞 시험이 그 설정을 물려받는다. 여기서는 세 관문이 모두 켜진 것을 본다
for (const 끔 of ['SYNK_관련시험', 'SYNK_짝검사', 'SYNK_비코드시험생략']) delete process.env[끔];

const 파일 = {
  '.github/workflows/syntax-check.yml': "name: syntax-check\non:\n  push:\n    paths-ignore:\n      - 'docs/_ops/트랙.md'\njobs:\n  check:\n    steps:\n      - run: node --test tests/*.test.js\n",
  'tools/값.js': 'module.exports = 1;\n',
  'tests/값.test.js': "const { test } = require('node:test');\nconst assert = require('node:assert');\ntest('값은 1이다', () => { assert.equal(require('../tools/값.js'), 1); });\n",
  'docs/_ops/트랙.md': '- 기록\n',
  'a.txt': '1\n',
};
/** 세션 워크트리 하나 — 시험을 깨뜨리는 코드 고침과 기록 한 줄이 미커밋으로 있다. */
function 깨진판(t, 이름 = 'wt') {
  const 판 = 새판(t, { 파일 }), 워 = 판.워크트리(이름);
  워.쓰기('tools/값.js', 'module.exports = 2;\n');
  워.쓰기('docs/_ops/트랙.md', '- 기록\n- 둘째\n');
  const 올리기 = (경로, 덧 = {}) => 도구.올리기({ 저장소: 워.폴더, 경로들: [경로], 메시지: '시험', 실행: true, ...덧 });
  return { 판, 워, 올리기 };
}
/** 그 모듈의 고르기가 던지게 바꿔 끼운다. 돌려준 것을 부르거나 시험이 끝나면 되돌린다. */
function 고르기고장(t, 모듈, 글) {
  const 원래 = 모듈.고르기, 되돌리기 = () => { 모듈.고르기 = 원래; };
  t.after(되돌리기);
  모듈.고르기 = () => { throw new Error(글); };
  return 되돌리기;
}
// 속도를 보는 시험이 아니라서 push 앞 시험의 기본 제한(2분)보다 넉넉히 준다. 12-20 CPU 100%인 PC에서는 git과 새 프로세스만으로 하나가 352초 걸렸다.
const 넉넉히 = { timeout: 600_000 };

test('12-20 사고 그대로: acorn을 못 찾는 사본에서는 아무것도 올리지 않고 멈추고, 기록만 올리는 push는 지나간다', 넉넉히, (t) => {
  const { 판, 워 } = 깨진판(t);
  // 네이티브 판정기를 못 쓰고 뿌리 node_modules가 없는 사본 — JS 길이 acorn을 찾다 던진다
  const 훅 = path.join(판.뿌리, '꾸러미없음.cjs');
  fs.writeFileSync(훅, `const M = require('node:module'), 원래 = M._resolveFilename;
M._resolveFilename = function (이름, ...나머지) {
  if (이름 === 'acorn') throw Object.assign(new Error("Cannot find module 'acorn'\\nRequire stack:\\n- 시험"), { code: 'MODULE_NOT_FOUND' });
  return 원래.call(this, 이름, ...나머지);
};
`);
  const env = { ...process.env, SYNK_CORTEX_NATIVE: 'off',
    NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require "${훅.replace(/\\/g, '/')}"`].filter(Boolean).join(' ') };
  const 명령 = (경로) => spawnSync(process.execPath, [도구경로, 경로, '-m', '시험', '--실행'], { cwd: 워.폴더, env, encoding: 'utf8' });
  const 전 = 판.원격머리();

  const r = 명령('tools/값.js');
  assert.equal(판.원격머리(), 전, `시험을 하나도 돌지 않은 채 올라갔다\n${r.stdout}`);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^\[멈춤\] 관련 시험을 고르지 못했다\(Cannot find module 'acorn'\) — 아무것도 올리지 않았다/);
  assert.match(r.stdout, /^ {2}관련 시험: 고르지 못했다 — Cannot find module 'acorn'\r?\n {4}→ .+/m, '까닭 바로 아래에 고치는 법이 있다');

  const 기록 = 명령('docs/_ops/트랙.md');
  assert.equal(기록.status, 0, 기록.stdout + 기록.stderr);
  assert.equal(판.원격파일('docs/_ops/트랙.md'), '- 기록\n- 둘째\n');
  assert.equal(판.원격파일('tools/값.js'), 'module.exports = 1;\n');
});

test('관련 시험을 고르지 못하면 멈춘다: 미리 보기도 그렇게 알리고, --무관실패로는 덮이지 않고, --시험건너뜀은 push가 거절돼 다시 쌓아도 지나간다', 넉넉히, async (t) => {
  const { 판, 워, 올리기 } = 깨진판(t);
  고르기고장(t, 관련시험, '시간 초과 겹침');
  const 전 = 판.원격머리(), 상태 = 워.상태();

  const 미리 = await 올리기('tools/값.js', { 실행: false });
  assert.equal(미리.결과, '미리 보기', JSON.stringify(미리));
  assert.match(올리기글(미리), /--실행을 붙여도 올리지 않고 멈춘다 — 관련 시험을 고르지 못했다\(시간 초과 겹침\)/);
  assert.doesNotMatch(올리기글(미리), /검사 통과/);

  for (const 덧 of [{}, { 무관실패: 'tests/값.test.js', 무관까닭: '상관없다' }]) {
    const r = await 올리기('tools/값.js', 덧);
    assert.equal(r.결과, '멈춤', JSON.stringify(r));
    assert.match(r.이유, /^관련 시험을 고르지 못했다\(시간 초과 겹침\) — 아무것도 올리지 않았다/);
    assert.equal(이어종료코드(r), 5, '까닭 글에 든 낱말로 충돌(4)이나 시간 넘김(124)이 되지 않는다');
    assert.deepEqual([판.원격머리(), 워.상태()], [전, 상태], '원격도 작업본도 그대로다');
  }

  const 건너뜀 = await 올리기('tools/값.js', { 시험건너뜀: '따로 돌려 통과', 시험고리: { push직전: (차례) => { if (차례 === 1) 판.남push({ 'a.txt': '남의 것\n' }); } } });
  assert.equal(건너뜀.결과, '올림', JSON.stringify(건너뜀));
  assert.equal(건너뜀.다시한수, 1, 'push가 한 번 거절돼 새 origin 위에 다시 쌓았다');
  assert.equal(판.원격파일('tools/값.js'), 'module.exports = 2;\n');
  assert.match(깃(판.원격)('log', '-1', '--format=%B', 'master'), /^관련 시험 건너뜀: 따로 돌려 통과$/m);
  assert.match(올리기글(건너뜀), /관련 시험: 고르지 못했다 — 시간 초과 겹침 · 건너뜀 — 따로 돌려 통과/);
  assert.equal(건너뜀.실행멈춤, undefined);
});

test('이어올리기의 종료 코드: 올린 판은 0, 충돌 4, 시간 넘김 124, 통신 6, 그 밖의 멈춤 5', () => {
  for (const 결과 of ['올림', '올릴 것 없음', '미리 보기']) assert.equal(이어종료코드({ 결과 }), 0);
  for (const [이유, 코드] of [['origin 위에 얹지 못한 경로가 있다', 4], ['관련 시험 시간 넘김', 124], ['push가 거절됐다', 6], ['git fetch 실패', 6], ['비밀값이 있다', 5]]) {
    assert.equal(이어종료코드({ 결과: '멈춤', 이유 }), 코드, 이유);
  }
});

test('짝 검사를 고르지 못해도 멈춘다: 둘 다 못 고르면 한 번에 보이고, 한쪽을 건너뛰어도 다른 쪽이 막고, 기록만 올리는 push는 지나간다', 넉넉히, async (t) => {
  const { 판, 워, 올리기 } = 깨진판(t);
  고르기고장(t, 짝검사, '짝 표 고장');
  const 시험되돌리기 = 고르기고장(t, 관련시험, '시험 표 고장');
  const 전 = 판.원격머리();
  const 멈춘까닭 = async (덧) => {
    const r = await 올리기('tools/값.js', 덧);
    assert.equal(r.결과, '멈춤', JSON.stringify(r));
    assert.equal(판.원격머리(), 전);
    return r.이유.split(' — ')[0];
  };
  assert.equal(await 멈춘까닭(), '짝 검사를 고르지 못했다(짝 표 고장) · 관련 시험을 고르지 못했다(시험 표 고장)');
  assert.equal(await 멈춘까닭({ 시험건너뜀: '따로 돌림' }), '짝 검사를 고르지 못했다(짝 표 고장)');
  assert.equal(await 멈춘까닭({ 짝검사건너뜀: '표를 고치는 중' }), '관련 시험을 고르지 못했다(시험 표 고장)');
  시험되돌리기();

  const 기록 = await 올리기('docs/_ops/트랙.md');
  assert.equal(기록.결과, '올림', JSON.stringify(기록));
  assert.equal(기록.관련시험.기록전용, true);
  assert.equal(판.원격파일('tools/값.js'), 'module.exports = 1;\n');

  const 건너뜀 = await 올리기('tools/값.js', { 짝검사건너뜀: '표를 고치는 중', 관련시험돌리기: () => ({ 통과함: true, 시험: 1, 통과: 1, 실패수: 0, 실패: [], 초: 1 }) });
  assert.equal(건너뜀.결과, '올림', JSON.stringify(건너뜀));
  assert.match(올리기글(건너뜀), /짝 검사: 고르지 못했다 — 짝 표 고장 · 건너뜀 — 표를 고치는 중/);

  // 첫 push 직전에 남이 그 기록을 CI가 보는 경로로 바꾸면, 새 origin 위에 다시 쌓은 커밋은 기록 전용이 아니다. 작업본에 남은 옛 규칙으로 지나가지 않는다
  워.쓰기('docs/_ops/트랙.md', '- 기록\n- 둘째\n- 셋째\n');
  const 규칙 = '.github/workflows/syntax-check.yml';
  let 남의 = null;
  const push직전 = () => { 남의 ??= 판.남push({ [규칙]: 파일[규칙].replace('docs/_ops/트랙.md', 'docs/다른.md') }, '규칙 바꿈'); };
  const 바뀐뒤 = await 올리기('docs/_ops/트랙.md', { 시험고리: { push직전 } });
  assert.equal(바뀐뒤.결과, '멈춤', JSON.stringify(바뀐뒤));
  assert.equal(바뀐뒤.실행멈춤, '짝 검사를 고르지 못했다(짝 표 고장)');
  assert.equal(판.원격머리(), 남의);
});

test('비코드 push는 시험을 고르지 않으니 지나가고, 다시 쌓은 커밋에서 비코드가 아니게 되거나 --시험강제면 멈춘다. 짝 검사는 비코드여도 막는다', 넉넉히, async (t) => {
  // 접두가 없는 편 폴더라 올릴 커밋에 컷표.json이 있을 때만 영상 편(비코드)이다(tools/lib/비코드푸시.cjs)
  const 렌더 = 'docs/마케팅/가편/렌더.mjs', 표식 = 'docs/마케팅/가편/컷표.json';
  const 판 = 새판(t, { 파일: { ...파일, [렌더]: 'export default 1;\n', [표식]: '{}\n' } }), 워 = 판.워크트리('wt');
  const 올리기 = (수, 덧 = {}) => {
    워.쓰기(렌더, `export default ${수};\n`);
    return 도구.올리기({ 저장소: 워.폴더, 경로들: [렌더], 메시지: '렌더', 실행: true, ...덧 });
  };
  고르기고장(t, 관련시험, '시험 표 고장');
  const 지나감 = await 올리기(2);
  assert.equal(지나감.결과, '올림', JSON.stringify(지나감));
  assert.equal(지나감.관련시험.비코드생략, true);

  const 멈춘까닭 = async (수, 덧, 머리 = 판.원격머리()) => {
    const r = await 올리기(수, 덧);
    assert.equal(r.결과, '멈춤', JSON.stringify(r));
    assert.equal(판.원격머리(), typeof 머리 === 'function' ? 머리() : 머리);
    return r.이유.split(' — ')[0];
  };
  assert.equal(await 멈춘까닭(3, { 시험강제: true }), '관련 시험을 고르지 못했다(시험 표 고장)');
  const 짝되돌리기 = 고르기고장(t, 짝검사, '짝 표 고장');
  assert.equal(await 멈춘까닭(3), '짝 검사를 고르지 못했다(짝 표 고장)');
  짝되돌리기();

  let 지운 = null; // 첫 push 직전에 남이 컷표를 지워, 새 origin 위에 다시 쌓은 커밋은 영상 편이 아니다
  const push직전 = () => { 지운 ??= 판.남push({ [표식]: null }, '컷표 지움'); };
  assert.equal(await 멈춘까닭(3, { 시험고리: { push직전 } }, () => 지운), '관련 시험을 고르지 못했다(시험 표 고장)');
  assert.equal(판.원격파일(렌더), 'export default 2;\n');
});

test('추적하는 파일 목록을 못 읽으면 고르기가 던진다 — 빈 목록으로 이어 가면 시험 0개로 올라간다(12-10)', (t) => {
  const 맨폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-못고름-맨-')); // git 저장소가 아니라 git ls-files가 실패한다
  t.after(() => fs.rmSync(맨폴더, { recursive: true, force: true }));
  const 오류 = (하기) => { try { 하기(); } catch (e) { return 못고른요약(e); } return null; };
  const 실패 = 오류(() => 관련시험.고르기({ root: 맨폴더, 바뀐: ['tools/값.js'], 지도: null }));
  assert.match(실패.못고름, /^git이 추적하는 파일 목록을 읽지 못했다\(git ls-files 실패: \S.*\)$/);
  assert.ok(실패.고치는법[0].startsWith(맨폴더), 실패.고치는법[0]);
  const 늦음 = 오류(() => 관련시험.추적목록(맨폴더, () => ({ status: null, stderr: '', error: Object.assign(new Error('spawnSync git ETIMEDOUT'), { code: 'ETIMEDOUT' }) })));
  assert.match(늦음.못고름, /\(git ls-files가 120초 안에 답하지 않았다\)$/);
  assert.match(늦음.고치는법[0], /덜 바쁠 때 같은 명령을 다시 돌린다$/);
});

test('못고른요약: 글이 없는 오류도 비우지 않고, node_modules가 없는 워크트리에는 공용 작업본 것을 잇는 명령을 보인다', (t) => {
  for (const e of [undefined, null, '', new Error(''), new Error(' \n')]) assert.deepEqual(못고른요약(e), { 못고름: '까닭을 알 수 없는 오류' });
  assert.deepEqual(못고른요약('글만 던짐'), { 못고름: '글만 던짐' });
  assert.deepEqual(못고른요약(new Error('첫 줄\n둘째 줄')), { 못고름: '첫 줄' });

  const { 판, 워 } = 깨진판(t, "it's"); // 작은따옴표가 든 경로는 PowerShell 글에서 두 번 적어야 한다
  const 이을곳 = path.join(워.폴더, 'node_modules'), 공용것 = path.join(판.공용.폴더, 'node_modules'), 적은곳 = 이을곳.replaceAll("'", "''");
  const 고치는법 = (이름, 플랫폼 = 'win32') => 못고른요약(
    Object.assign(new Error(`Cannot find module '${이름}'\nRequire stack:\n- x`), { code: 'MODULE_NOT_FOUND' }), { 뿌리: 워.폴더, 플랫폼 }).고치는법;
  for (const 이름 of ['./곁파일.js', '../위.js', 'D:\\x\\y.js', 'D:/x/y.js', '/x/y.js']) assert.equal(고치는법(이름), undefined, `꾸러미가 아니다: ${이름}`);
  const 설치 = (줄들, 곳) => { assert.equal(줄들.length, 1); assert.ok(줄들[0].includes(`${곳}에서 package-lock.json대로 설치`), 줄들[0]); };
  설치(고치는법('acorn'), 워.폴더); // 공용 작업본에도 없으면 이을 것이 없다

  fs.mkdirSync(path.join(공용것, 'acorn'), { recursive: true });
  const [잇기, 끊기, ...나머지] = 고치는법('acorn');
  assert.ok(잇기.includes(`New-Item -ItemType Junction -Path '${적은곳}' -Target '`), 잇기);
  assert.equal(fs.realpathSync(/ -Target '([^']+)'$/.exec(잇기)[1]), fs.realpathSync(공용것));
  assert.ok(끊기.endsWith(`[System.IO.Directory]::Delete('${적은곳}', $false)`), 끊기);
  assert.deepEqual(나머지, []);
  설치(고치는법('acorn', 'linux'), 워.폴더);

  // 이미 이은 링크가 있으면 설치할 곳은 링크의 원본이 있는 작업본이다 — 링크가 있는 사본에서 npm ci를 돌리면 공용 것을 지운다
  fs.symlinkSync(공용것, 이을곳, 'junction');
  설치(고치는법('esbuild'), fs.realpathSync(판.공용.폴더));
});
