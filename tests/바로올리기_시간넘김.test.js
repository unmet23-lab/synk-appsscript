/* 바로올리기 — push 전 관련 시험이 한도(15분)만 넘겼을 때(2026-10-22).
 * 임시 bare 원격(origin) · 공용 작업본 · 세션 워크트리 · 남의 클론으로 잰다(tests/바로올리기_*.test.js와 같은 꼴). 실제 저장소·원격·전역 설정은 안 건드린다.
 * 관련 시험 돌리기는 옵션.관련시험돌리기로 바꿔 끼워 15분을 실제로 기다리지 않고 끊긴 결과만 준다(실제 끊김은 tests/관련시험.test.js가 잰다).
 * 따로 둔 까닭: 한 파일 안 시험은 차례로 돈다 — 파일을 나눠야 node --test가 나란히 돌린다(tests/바로올리기_짝검사.test.js와 같다, 11-11에는 옛 바로올리기.test.js도 다섯으로 나눴다). */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
// SYNK_BARO_TOOL: 뮤테이션 시험이 일부러 망가뜨린 사본(tools/ 안)을 넣는다(tests/lib/바로올리기판.js와 같다)
const 도구경로 = process.env.SYNK_BARO_TOOL ? path.resolve(process.env.SYNK_BARO_TOOL) : path.join(REPO, 'tools', '바로올리기.js');
const 도구 = require(도구경로);
const 정책 = JSON.parse(fs.readFileSync(path.join(REPO, 'tools', 'git-storage-policy.json'), 'utf8'));

for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
Object.assign(process.env, {
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-baro-test-no-global-config'),
  GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
});

const 흐름 = "name: syntax-check\non:\n  push:\n    paths-ignore:\n      - 'docs/_ops/트랙.md'\njobs:\n  check:\n    steps:\n      - run: node --test --test-reporter=tap tests/*.test.js\n";
const 값시험 = "const { test } = require('node:test'); const assert = require('node:assert');\n"
  + "test('tools/값.json 의 값은 1이다', () => { assert.equal(require('../tools/값.json').값, 1); });\n";

/** origin(bare) · 공용 작업본(master) · 워크트리 하나 · 남의 push. 더할은 바탕 커밋에 더 넣을 파일이다. */
function 새판(t, 더할 = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-baro-시간-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const git = (cwd, ...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const 쓰기 = (곳, p, v) => { fs.mkdirSync(path.dirname(path.join(곳, p)), { recursive: true }); fs.writeFileSync(path.join(곳, p), v); };
  const 원격 = path.join(뿌리, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'master', 원격], { stdio: 'pipe' });
  const 공용 = path.join(뿌리, '공용');
  fs.mkdirSync(공용);
  git(공용, 'init', '-q', '-b', 'master');
  git(공용, 'config', 'core.autocrlf', 'false');
  git(공용, 'config', 'extensions.worktreeConfig', 'true');
  쓰기(공용, 'tools/git-storage-policy.json', `${JSON.stringify(정책, null, 2)}\n`);
  const 파일 = { '.github/workflows/syntax-check.yml': 흐름, 'tests/값.test.js': 값시험, 'tools/값.json': '{"값":1}\n', 'a.txt': '1\n', ...더할 };
  for (const [p, v] of Object.entries(파일)) 쓰기(공용, p, v);
  git(공용, 'add', '-A');
  git(공용, 'commit', '-q', '-m', '바탕');
  git(공용, 'remote', 'add', 'origin', 원격);
  git(공용, 'push', '-q', 'origin', 'master');
  git(공용, 'fetch', '-q', 'origin');
  const 워 = path.join(뿌리, 'wt');
  git(공용, 'worktree', 'add', '-q', '-b', 'claude/wt', 워, 'master');
  const 원격git = (...a) => execFileSync('git', ['--git-dir', 원격, ...a], { encoding: 'utf8', stdio: 'pipe' });
  return {
    워, 쓰기: (p, v) => 쓰기(워, p, v),
    공용: { 폴더: 공용, 쓰기: (p, v) => 쓰기(공용, p, v) },
    원격머리: () => 원격git('rev-parse', 'master').trim(),
    원격부모: () => 원격git('rev-parse', 'master^').trim(),
    원격파일: (p) => 원격git('show', `master:${p}`),
    /** 다른 클론에서 origin에 커밋을 올린다(남의 push). */
    남push: (파일들) => {
      const 다른 = path.join(뿌리, `다른-${crypto.randomBytes(3).toString('hex')}`);
      execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', 원격, 다른], { stdio: 'pipe' });
      for (const [p, v] of Object.entries(파일들)) 쓰기(다른, p, v);
      git(다른, 'add', '-A');
      git(다른, 'commit', '-q', '-m', '남의 push');
      git(다른, 'push', '-q', 'origin', 'master');
      return git(다른, 'rev-parse', 'HEAD').trim();
    },
  };
}

const 끊김 = { 통과함: false, 시간넘김: true, 이유: '15분 안에 끝나지 않았다', 시험: 0, 통과: 0, 실패수: 0, 취소: 0, 초: 900 };

test('관련 시험: 한도에 끊기기 전에 깨진 시험이 보였으면 push하지 않는다', async (t) => {
  const 판 = 새판(t);
  const 전 = 판.원격머리();
  판.쓰기('tools/값.json', '{"값":2}\n');
  const r = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    관련시험돌리기: () => ({ ...끊김, 실패: [{ 이름: 'tools/값.json 의 값은 1이다', 위치: 'tests/값.test.js:2', 파일: 'tests/값.test.js' }] }),
  });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /관련 시험이 깨졌다\(1개 깨짐 · 끝까지 못 봄 · 15분 안에 끝나지 않았다\)/);
  assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
});

test('관련 시험: 바쁜 PC에서 한도만 넘기고 깨진 것이 없으면 올리고 주의를 남긴다 — push가 거절돼 다시 쌓아도 시험은 한 번, 주의는 그대로', async (t) => {
  const 판 = 새판(t);
  판.쓰기('tools/값.json', '{"값":2}\n');
  let 돌린수 = 0, 끼어든 = null;
  const r = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    관련시험돌리기: () => { 돌린수++; return { ...끊김, 실패: [] }; },
    시험고리: { push직전: (차례) => { if (차례 === 1) 끼어든 = 판.남push({ 'a.txt': '끼어듦\n' }); } },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.다시한수, 1, 'push가 한 번 거절돼 다시 쌓았다');
  assert.equal(돌린수, 1, '다시 쌓아도 시험은 한 번만 돈다');
  assert.match(r.주의, /관련 시험이 15분 안에 끝나지 않았다\(900초까지 깨진 시험 없음\) — PC가 바쁜 탓으로 보고 막지 않았다/, '다시 쌓은 차례에도 주의가 남는다');
  assert.equal(판.원격부모(), 끼어든);
  assert.equal(판.원격파일('tools/값.json'), '{"값":2}\n');
  const 글 = 도구._시험.올리기글(r);
  assert.match(글, /관련 시험 시간 넘김 — 끝까지 못 봄 · 900초 · 파일 1개/);
  assert.match(글, /주의: 관련 시험이 15분 안에 끝나지 않았다/);
});

test('관련 시험(공용 작업본): 한도에 끊긴 실행은 보인 실패의 시험만 보고 남의 미커밋 면제를 가른다 — 느린 앞 시험이 남의 파일을 읽어도 뒤 시험의 실패는 막는다(GPT 11-26 GA3)', async (t) => {
  const 느림 = "require('../tools/값.json'); require('../tools/남.js');\nrequire('node:test')('오래 걸림', () => {});\n";
  const 판 = 새판(t, { 'tests/느림.test.js': 느림, 'tools/남.js': 'module.exports = 1;\n' });
  판.공용.쓰기('tools/남.js', 'module.exports = 2;\n'); // 다른 세션이 고치다 만 파일 — 느린 앞 시험만 읽는다
  판.공용.쓰기('tools/값.json', '{"값":2}\n');
  const 전 = 판.원격머리();
  const 깨짐 = { 이름: 'tools/값.json 의 값은 1이다', 위치: 'tests/값.test.js:2', 파일: 'tests/값.test.js' };
  let 고른 = null;
  const r = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    // 끊긴 실행의 기록은 믿을 수 있다(TAP오류 없음) — 그래야 「깨진 그 시험만 본다」를 잰다(3회차 GPT GA5).
    관련시험돌리기: ({ 시험 }) => { 고른 = 시험; return { ...끊김, 실패: [깨짐] }; },
  });
  assert.deepEqual(고른, ['tests/값.test.js', 'tests/느림.test.js'], '느린 앞 시험도 골랐다');
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /관련 시험이 깨졌다\(1개 깨짐 · 끝까지 못 봄/);
  assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
  // 한도가 아닌 실행 오류도 고른 시험 전부로 넓히지 않는다. 깨진 그 시험이 남의 미커밋을 안 읽으면 막는다(Fable 면제 설계 검토).
  const 오류 = await 도구.올리기({
    저장소: 판.공용.폴더, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    관련시험돌리기: () => ({ 통과함: false, 이유: 'node --test 신호 SIGKILL', 시험: 0, 통과: 0, 실패수: 0, 취소: 0, 초: 30, 실패: [깨짐] }),
  });
  assert.equal(오류.결과, '멈춤', JSON.stringify(오류));
  assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
});

test('관련 시험(공용 작업본): 깨진 시험이 모두 남의 미커밋을 읽을 때만 면제한다 — 하나라도 안 읽거나, 못 본 파일 · TAP오류 · TAP 없이 지어낸 실패가 있으면 막는다(3회차 GPT GA1 · GA2, Fable 면제 설계 검토)', async (t) => {
  const 남읽음 = "require('../tools/값.json'); require('../tools/남.js');\nrequire('node:test')('남을 읽음', () => {});\n";
  const 판짓기 = () => {
    const 판 = 새판(t, { 'tests/느림.test.js': 남읽음, 'tests/남도.test.js': 남읽음, 'tools/남.js': 'module.exports = 1;\n' });
    판.공용.쓰기('tools/남.js', 'module.exports = 2;\n'); // 다른 세션이 고치다 만 파일
    판.공용.쓰기('tools/값.json', '{"값":2}\n');
    return 판;
  };
  const 올리기 = (판, 결과) => 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true, 관련시험돌리기: () => 결과 });
  const 깨짐 = (파일) => ({ 이름: `${파일}의 시험`, 위치: `${파일}:2`, 파일 });
  const 안끊김 = { 통과함: false, 시험: 3, 통과: 1, 실패수: 2, 취소: 0, 초: 30 };
  const 판 = 판짓기(), 전 = 판.원격머리();
  for (const [이름, 결과] of [
    ['A · B 가운데 B만 읽음', { ...안끊김, 실패: [깨짐('tests/값.test.js'), 깨짐('tests/느림.test.js')] }],
    ['끊긴 실행, B만 읽음', { ...끊김, 실패: [깨짐('tests/값.test.js'), 깨짐('tests/느림.test.js')] }],
    ['끊기지 않았는데 못 본 파일', { ...안끊김, 이유: '관련 시험 몰이가 끝나지 않고 죽었다 (종료 1)', 못봄: { 돌던중: 0, 안돌림: 1 }, 실패: [깨짐('tests/느림.test.js')] }],
    ['TAP오류', { ...안끊김, TAP오류: 'tests/값.test.js TAP을 읽지 못했다 (EACCES)', 실패: [깨짐('tests/느림.test.js')] }],
    ['TAP 없이 지어낸 실패', { ...안끊김, 실패: [{ ...깨짐('tests/느림.test.js'), 이름: 'tests/느림.test.js (종료 1)', 기록없음: true }] }],
    ['끊긴 실행의 지어낸 실패', { ...끊김, 실패: [{ ...깨짐('tests/느림.test.js'), 이름: 'tests/느림.test.js (신호 SIGKILL)', 기록없음: true }] }],
  ]) {
    const r = await 올리기(판, 결과);
    assert.equal(r.결과, '멈춤', `${이름}: ${JSON.stringify(r)}`);
    assert.equal(판.원격머리(), 전, `${이름}: 아무것도 올라가지 않았다`);
  }
  // 깨진 시험이 모두 남의 미커밋을 읽으면 지금처럼 막지 않고 주의를 남긴다 — 끊기지 않은 실행 · 끊긴 실행.
  for (const 결과 of [{ ...안끊김, 실패: [깨짐('tests/느림.test.js'), 깨짐('tests/남도.test.js')] }, { ...끊김, 실패: [깨짐('tests/느림.test.js')] }]) {
    const 새 = 판짓기();
    const r = await 올리기(새, 결과);
    assert.equal(r.결과, '올림', JSON.stringify(r));
    assert.match(r.주의, /남의 미커밋\(tools\/남\.js\)/);
  }
});

test('관련 시험(공용 작업본): 한도에 끊긴 실행은 실패를 고른 시험으로 다 가를 수 없으면 면제하지 않는다 — 빈 실패 목록 · 고른 시험 밖 파일(2회차 GPT GA1 · GA2)', async (t) => {
  const 느림 = "require('../tools/값.json'); require('../tools/남.js');\nrequire('node:test')('오래 걸림', () => {});\n";
  const 판 = 새판(t, { 'tests/느림.test.js': 느림, 'tools/남.js': 'module.exports = 1;\n' });
  판.공용.쓰기('tools/남.js', 'module.exports = 2;\n'); // 느린 시험만 읽는 남의 미커밋
  판.공용.쓰기('tools/값.json', '{"값":2}\n');
  const 전 = 판.원격머리();
  const 도우미 = { 이름: '도우미 실패', 위치: 'tests/lib/도우미.js:3', 파일: 'tests/lib/도우미.js' };
  for (const 결과 of [{ ...끊김, TAP오류: '끝까지 못 본 기록을 읽지 못했다', 실패: [] }, { ...끊김, 실패: [도우미] }]) {
    const r = await 도구.올리기({ 저장소: 판.공용.폴더, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true, 관련시험돌리기: () => 결과 });
    assert.equal(r.결과, '멈춤', `${JSON.stringify(결과)} → ${JSON.stringify(r)}`);
    assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
  }
});

test('관련 시험: 일꾼을 쓴 판도 push가 거절돼 다시 쌓으면 시험을 다시 돌지 않고 올린다 · 첫 판의 주의는 남긴다(일꾼 이전과 같다 — 11-27 첫 실제 push에서 「거절되면 멈춤」이 바쁜 때 push를 막았다)', async (t) => {
  const 통과 = { 통과함: true, 시험: 1, 통과: 1, 실패수: 0, 실패: [], 초: 2 };
  const 이PC = { 파일: 1, 결과: '시간 넘김', 초: 900 };
  // 첫 판: 일꾼 통과 / 일꾼에서 깨져 이 PC가 통과로 판정 / 일꾼 통과 뒤 이 PC 파일이 한도에 끊김(주의)
  for (const 첫판 of ['통과', '깨짐', '이 PC 시간 넘김']) {
    const 판 = 새판(t);
    판.쓰기('tools/값.json', '{"값":2}\n');
    let 준비수 = 0, 돌린수 = 0, 시험한머리 = null;
    const r = await 도구.올리기({
      저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
      일꾼준비: async (입력) => { 준비수++; 시험한머리 = 입력.머리; return { 실행: () => null }; },
      관련시험돌리기: () => {
        돌린수++;
        if (첫판 === '이 PC 시간 넘김') return { ...끊김, 실패: [], 일꾼: { 결과: '통과', 초: 2, 이PC } };
        return { ...통과, 일꾼: 첫판 === '통과' ? { 결과: '통과', 초: 2 } : { 결과: '깨짐', 초: 2, 깨진시험: ['리눅스에서만'] } };
      },
      시험고리: { push직전: (차례) => { if (차례 === 1) 판.남push({ 'a.txt': '끼어듦\n' }); } },
    });
    assert.equal(r.결과, '올림', `${첫판}: ${JSON.stringify(r)}`);
    assert.equal(r.다시한수, 1, 첫판);
    assert.deepEqual([준비수, 돌린수], [1, 1], `${첫판}: 다시 쌓은 판은 시험하지 않는다`);
    assert.equal(판.원격파일('tools/값.json'), '{"값":2}\n', 첫판);
    assert.equal(판.원격파일('a.txt'), '끼어듦\n', `${첫판}: 끼어든 커밋 위에 올라갔다`);
    assert.notEqual(판.원격머리(), 시험한머리, `${첫판}: 올라간 커밋은 다시 쌓은 것이다`);
    assert.equal(r.관련시험.결과.일꾼.머리, 시험한머리, `${첫판}: 일꾼 결과의 머리는 일꾼이 시험한 커밋이다`);
    if (첫판 === '이 PC 시간 넘김') assert.match(r.주의 || '', /관련 시험이 15분 안에 끝나지 않았다\(900초까지/, '다시 쌓아도 첫 판의 주의가 남는다(일꾼몰이 GPT GA12)');
  }
  // 일꾼을 못 쓴 판(이 PC만)은 예전처럼 다시 쌓아 올린다 — 시험은 한 번
  const 판 = 새판(t);
  판.쓰기('tools/값.json', '{"값":2}\n');
  let 돌린수 = 0;
  const r = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    일꾼준비: async () => ({ 못씀: '서버를 켜지 못했다' }),
    관련시험돌리기: () => { 돌린수++; return 통과; },
    시험고리: { push직전: (차례) => { if (차례 === 1) 판.남push({ 'a.txt': '끼어듦\n' }); } },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.equal(r.다시한수, 1);
  assert.equal(돌린수, 1);
  assert.match(도구._시험.올리기글(r), /일꾼 못 씀\(서버를 켜지 못했다\) — 이 PC에서 돌았다/);
});

test('관련 시험: 일꾼을 다시 해 볼 만한 까닭으로 못 쓰면 일꾼못씀을 넘기고(늘못씀은 넘기지 않는다), 시작하지 않은 판(미리멈춤)은 올리지 않고 까닭과 할 일을 알린다(12-18)', async (t) => {
  const 통과 = { 통과함: true, 시험: 1, 통과: 1, 실패수: 0, 취소: 0, 초: 1, 실패: [] };
  for (const [준비답, 넘김] of [[{ 못씀: '일꾼 서버가 켜져 있지만 대답이 없다(멎음)' }, '일꾼 서버가 켜져 있지만 대답이 없다(멎음)'], [{ 못씀: 'SYNK_일꾼=끔', 늘못씀: true }, undefined]]) {
    const 판 = 새판(t);
    판.쓰기('tools/값.json', '{"값":2}\n');
    let 받은 = null;
    const r = await 도구.올리기({ 저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
      일꾼준비: async () => 준비답, 관련시험돌리기: (입력) => { 받은 = 입력; return 통과; } });
    assert.equal(r.결과, '올림', JSON.stringify(r));
    assert.equal(받은.일꾼못씀, 넘김, 준비답.못씀);
    assert.match(도구._시험.올리기글(r), new RegExp(`일꾼 못 씀\\(${준비답.못씀.replace(/[()=]/g, '\\$&')}\\) — 이 PC에서 돌았다`));
  }
  const ssh끊김 = '일꾼 접속이 끝까지 가지 않았다(ssh 255)';
  const 멈춘판 = { 통과함: false, 시험: 0, 통과: 0, 실패수: 0, 취소: 0, 건너뜀: 0, 할일: 0, 실패: [], 면제없음: true, 초: 190,
    미리멈춤: { 파일: 528, 감당: 120, 한도분: 15 }, 이유: '일꾼 서버 없이 이 PC가 15분 안에 돌 수 있는 파일은 120개쯤인데 528개라 시작하지 않았다',
    일꾼: { 결과: '못 씀', 까닭: ssh끊김, 다시: ssh끊김 } };
  // --무관실패를 붙여도 덮지 않는다 — 돈 시험이 없다
  for (const 덧 of [{}, { 무관실패: 'tests/값.test.js', 무관까닭: '이 push와 무관' }]) {
    const 판 = 새판(t);
    const 전 = 판.원격머리();
    판.쓰기('tools/값.json', '{"값":2}\n');
    const r = await 도구.올리기({ 저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true, ...덧,
      일꾼준비: async () => ({ 실행: () => null }), 관련시험돌리기: () => 멈춘판 });
    const 이름 = JSON.stringify(덧);
    assert.equal(r.결과, '멈춤', `${이름} ${JSON.stringify(r)}`);
    assert.match(r.이유, /^관련 시험을 시작하지 않았다 — 일꾼 서버를 못 써\(일꾼 접속이 끝까지 가지 않았다\(ssh 255\)\) 고른 파일 528개가 모두 이 PC 몫이 됐는데, 이 PC가 15분 안에 돌 수 있는 120개쯤을 넘어 끝까지 돌 수 없다\./, 이름);
    assert.match(r.이유, /한 번 더 돌았지만 또 되돌았다\. 아무것도 올리지 않았다\. 일꾼 서버 상태를 node tools\/일꾼서버\.js로 보고/, 이름);
    assert.equal(r.주의, undefined, `${이름}: 시간 넘김 주의로 올리지 않는다`);
    assert.equal(판.원격머리(), 전, `${이름}: 아무것도 올리지 않았다`);
    const 글 = 도구._시험.올리기글(r);
    assert.match(글, /관련 시험 시작 안 함 — 돈 시험 없음 · 190초 · 파일 \d+개/, 이름);
    assert.match(글, /일꾼 못 씀\(일꾼 접속이 끝까지 가지 않았다\(ssh 255\)\) — 이 PC 몫이 한도 안에 끝날 수 없어 돌지 않았다 · 일꾼이 처음에 되돌아\(일꾼 접속이 끝까지 가지 않았다\(ssh 255\)\) 한 번 더 일꾼으로 돌았다/, 이름);
  }
  // 다시 돌아 된 판은 보고에 그렇게 적는다
  const 판 = 새판(t);
  판.쓰기('tools/값.json', '{"값":2}\n');
  const r = await 도구.올리기({ 저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    일꾼준비: async () => ({ 실행: () => null }), 관련시험돌리기: () => ({ ...통과, 일꾼: { 결과: '통과', 초: 40, 다시: ssh끊김 } }) });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.match(도구._시험.올리기글(r), /일꾼 서버에서 돌았다 · 일꾼이 처음에 되돌아\(일꾼 접속이 끝까지 가지 않았다\(ssh 255\)\) 한 번 더 일꾼으로 돌았다/);
});

test('관련 시험: 실제 관련시험.돌리기로 — 일꾼이 두 번 되돌고 고른 파일이 이 PC 감당을 넘으면 자리를 기다리지도 시험을 돌지도 않고 멈춘다(12-18)', async (t) => {
  // 감당을 작게 잡아 파일 수를 줄인다(Windows는 묶음당 한 파일 → 15분에 30개). 리눅스는 이 값을 쓰지 않고 CPU로 센다.
  const 옛 = process.env.SYNK_LOCAL_TEST_CONCURRENCY;
  process.env.SYNK_LOCAL_TEST_CONCURRENCY = '1';
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_LOCAL_TEST_CONCURRENCY; else process.env.SYNK_LOCAL_TEST_CONCURRENCY = 옛; });
  const 관련시험 = require(path.join(REPO, 'tools', '관련시험.js'));
  const 감당 = 관련시험.이PC감당수();
  assert.ok(Number.isFinite(감당) && 감당 >= 1, String(감당));
  // tools/값.json을 읽는 시험 파일을 감당보다 하나 더 둔다 — 값을 바꾸면 모두 관련 시험으로 뽑힌다
  const 더할 = Object.fromEntries(Array.from({ length: 감당 }, (_, i) => [`tests/값${i}.test.js`, 값시험]));
  const 판 = 새판(t, 더할);
  const 전 = 판.원격머리();
  판.쓰기('tools/값.json', '{"값":2}\n');
  let 부름 = 0;
  const 시작 = Date.now();
  const r = await 도구.올리기({ 저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    일꾼준비: async () => ({ 한도ms: 300e3, 실행: () => { 부름++; return { 되돌림: '일꾼 접속이 끝까지 가지 않았다(ssh 255) — Connection reset' }; } }) });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.equal(부름, 2, '한 번 더 일꾼으로 돌아 본다');
  assert.equal(r.관련시험.결과.미리멈춤.파일, 감당 + 1, JSON.stringify(r.관련시험.결과));
  assert.match(r.이유, new RegExp(`^관련 시험을 시작하지 않았다 — 일꾼 서버를 못 써\\(일꾼 접속이 끝까지 가지 않았다\\(ssh 255\\) — Connection reset\\) 고른 파일 ${감당 + 1}개가 모두 이 PC 몫이 됐는데`));
  assert.equal(r.관련시험.결과.시험, 0, '시험을 하나도 돌지 않았다');
  assert.equal(r.관련시험.결과.자리, undefined, '자리 줄을 서지 않았다');
  assert.ok(Date.now() - 시작 < 10 * 60e3, '15분 한도를 기다리지 않는다');
  assert.equal(판.원격머리(), 전, '아무것도 올리지 않았다');
});

test('관련 시험: 일꾼을 쓰는 판에는 바꾼 코드의 가까운 시험을 넘기고, 이 PC가 본 몫과 가까운 시험이 모두 느려 하나를 통째로 돈 코드를 보고에 적는다(12-15)', async (t) => {
  const 판 = 새판(t, { 'tools/코드.js': 'module.exports = 1;\n', 'tests/코드.test.js': "require('../tools/코드.js');\nrequire('node:test')('됨', () => {});\n" });
  판.쓰기('tools/코드.js', 'module.exports = 2;\n');
  let 받은 = null;
  const r = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/코드.js'], 메시지: '코드 2', 실행: true, 일꾼준비: async () => ({ 실행: () => null }),
    관련시험돌리기: (입력) => { 받은 = 입력; return { 통과함: true, 시험: 9, 통과: 6, 실패수: 0, 건너뜀: 3, 실패: [], 초: 50,
      일꾼: { 결과: '통과', 초: 46, 건너뜀: 3, 이PC: { 파일: 2, 결과: '통과', 초: 4 }, 안읽어뺌: 5, 느린코드: ['tools/코드.js'] } }; },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  assert.deepEqual([받은.가까운, 받은.바뀐], [{ 'tools/코드.js': ['tests/코드.test.js'] }, ['tools/코드.js']]);
  assert.match(도구._시험.올리기글(r), /일꾼 서버에서 돌았다\(건너뜀 3\) · 서버가 못 본 시험이나 바꾼 코드의 가까운 시험이 든 파일 2개는 이 PC에서 통과 · 서버가 못 본 것이 있어도 바꾼 파일을 서버에서 읽지 않은 파일 5개는 이 PC에서 돌지 않았다 · 가까운 시험이 모두 느려 그 가운데 하나를 이 PC에서 통째로 돈 코드 1개\(tools\/코드\.js\)/);
  // 서버에서 깨졌고 이 PC가 뒤집은 판의 줄에도 같은 글이 붙는다(GPT 3차 GA1 — 옛 이름이 남아 ReferenceError로 보고가 끊겼다)
  const 깨진판 = { ...r, 관련시험: { ...r.관련시험, 결과: { ...r.관련시험.결과, 일꾼: { 결과: '깨짐', 초: 46, 깨진시험: ['리눅스에서만'], 이PC: { 파일: 2, 결과: '통과', 초: 4 }, 안읽어뺌: 5, 느린코드: ['tools/코드.js'] } } } };
  assert.match(도구._시험.올리기글(깨진판), /일꾼 서버에서 깨짐\(리눅스에서만\) — 그 파일과 .* 모두 2개는 이 PC에서 통과 · 서버가 못 본 것이 있어도 .* 파일 5개는 이 PC에서 돌지 않았다 · 가까운 시험이 모두 느려 그 가운데 하나를 이 PC에서 통째로 돈 코드 1개\(tools\/코드\.js\)/);
});

test('관련 시험: 바탕 · 올릴 가지 · 원격을 넘기고, 이번 push에 뜨는 윈도우 CI가 파일째 돈 몫과 뜨는지 몰라 이 PC가 다 돈 판을 보고에 적는다(12-17)', async (t) => {
  const 판 = 새판(t, { 'tools/코드.js': 'module.exports = 1;\n', 'tests/코드.test.js': "require('../tools/코드.js');\nrequire('node:test')('됨', () => {});\n" });
  판.쓰기('tools/코드.js', 'module.exports = 2;\n');
  let 받은 = null, 확인받은 = null;
  const 뺀 = Array.from({ length: 14 }, (_, i) => `tests/무대${i}.test.js`);
  const r = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/코드.js'], 메시지: '코드 2', 실행: true, 일꾼준비: async () => ({ 실행: () => null }),
    관련시험돌리기: (입력) => { 받은 = 입력; return { 통과함: true, 시험: 9, 통과: 9, 실패수: 0, 건너뜀: 0, 실패: [], 초: 50,
      일꾼: { 결과: '통과', 초: 46, 건너뜀: 0, 이PC: { 파일: 1, 결과: '통과', 초: 4 }, 윈도우CI: { 파일: 14, 흐름: ['windows-stage.yml'], 뺀 } } }; },
    윈도우CI확인: (입력) => { 확인받은 = 입력; return { 맞음: true, 빠짐: [] }; },
  });
  assert.equal(r.결과, '올림', JSON.stringify(r));
  // 윈도우 CI가 뜨는지는 바탕(지금 원격 master)과 올릴 커밋의 비교, 올릴 가지(master만 본다), 원격의 push 주소로 가른다
  assert.deepEqual([받은.올릴가지, 받은.올릴원격, 받은.바뀐], ['master', 'origin', ['tools/코드.js']]);
  assert.match(String(받은.올릴바탕), /^[0-9a-f]{40,64}$/);
  // push 바로 앞 확인에는 뺀 목록과 그 수를 함께 넘긴다(12-17 검수)
  assert.deepEqual([확인받은.기록, 확인받은.앞, 확인받은.가지, 확인받은.원격], [{ 뺀, 수: 14 }, 받은.올릴바탕, 'master', 'origin']);
  assert.match(도구._시험.올리기글(r), /이번 push에 뜨는 윈도우 CI\(windows-stage\.yml\)가 파일째 도는 시험 14개는 이 PC에서 돌지 않았다/);
  const 바꾼판 = (창) => ({ ...r, 관련시험: { ...r.관련시험, 결과: { ...r.관련시험.결과, 일꾼: { ...r.관련시험.결과.일꾼, 윈도우CI: 창 } } } });
  assert.match(도구._시험.올리기글(바꾼판({ 파일: 0, 흐름: [], 모름: 'gh 실패' })), /윈도우 CI가 뜨는지 몰라 이 PC가 다 돌았다\(gh 실패\)/);
  assert.match(도구._시험.올리기글(바꾼판({ 파일: 3, 흐름: ['windows-stage.yml'] })), /윈도우 CI\(windows-stage\.yml\)가 파일째 도는 시험 3개는 이 PC에서/);
  // 뜨지 않으면(이 PC가 예전처럼 다 돈다) 아무 말도 붙이지 않는다
  assert.doesNotMatch(도구._시험.올리기글(바꾼판({ 파일: 0, 흐름: [] })), /윈도우 CI/);
});

test('관련 시험: 윈도우 CI 몫으로 뺀 기록이 이상하면(수만 있고 목록 없음, 정수 아닌 수, 배열 아닌 목록, 같은 경로 둘) 「뺀 것 없음」으로 읽지 않고 push 직전 확인이 멈추며 아무것도 올리지 않는다(12-17 검수 · 설계 검토)', async (t) => {
  // 확인은 꾸미지 않는다 — 실제 덮음확인이 받은 그대로의 기록을 가른다
  const 가 = 'tests/무대가.test.js';
  for (const [이름, 창, 몇, 까닭] of [
    ['수만 있고 목록 없음', { 파일: 14, 흐름: ['windows-stage.yml'] }, /시험\(14개\)을/, /윈도우 CI 몫으로 뺀 시험 수\(14\)와 목록\(0개\)이 맞지 않는다/],
    ['정수 아닌 수', { 파일: NaN, 흐름: ['windows-stage.yml'] }, /시험\(몇 개인지 모름\)을/, /뺀 시험 수\(NaN\)가 0 이상 정수가 아니다/],
    ['배열 아닌 목록', { 파일: 0, 흐름: ['windows-stage.yml'], 뺀: 'x' }, /시험\(몇 개인지 모름\)을/, /뺀 시험 목록이 배열이 아니다\(string\)/],
    ['같은 경로 둘', { 파일: 2, 흐름: ['windows-stage.yml'], 뺀: [가, 가] }, /시험\(1개: tests\/무대가\.test\.js\)을/, /같은 경로가 두 번 있다/],
    ['객체 아닌 기록', 'windows-stage.yml', /시험\(몇 개인지 모름\)을/, /기록이 객체가 아니다/],
  ]) {
    await t.test(이름, async (st) => {
      const 판 = 새판(st, { 'tools/코드.js': 'module.exports = 1;\n', 'tests/코드.test.js': "require('../tools/코드.js');\nrequire('node:test')('됨', () => {});\n" });
      판.쓰기('tools/코드.js', 'module.exports = 2;\n');
      const 전 = 판.원격머리();
      const r = await 도구.올리기({
        저장소: 판.워, 경로들: ['tools/코드.js'], 메시지: '코드 2', 실행: true, 일꾼준비: async () => ({ 실행: () => null }),
        관련시험돌리기: () => ({ 통과함: true, 시험: 9, 통과: 9, 실패수: 0, 건너뜀: 0, 실패: [], 초: 50,
          일꾼: { 결과: '통과', 초: 46, 건너뜀: 0, 이PC: { 파일: 1, 결과: '통과', 초: 4 }, 윈도우CI: 창 } }),
      });
      assert.equal(r.결과, '멈춤', JSON.stringify(r));
      assert.match(r.이유, 몇);
      assert.match(r.이유, /을 이번 push의 윈도우 CI가 모두 돈다고 확인하지 못했다\(/);
      assert.match(r.이유, 까닭);
      assert.match(r.이유, /아무것도 올리지 않았다/);
      assert.equal(판.원격머리(), 전, '아무것도 올리지 않았다');
    });
  }
  // 뺀 것이 없는 판(파일 0, 목록 없음 · 빈 목록, 덮음을 몰랐던 판)은 확인 없이 올린다
  for (const [이름, 창] of [['파일 0', { 파일: 0, 흐름: [] }], ['빈 목록', { 파일: 0, 흐름: ['windows-stage.yml'], 뺀: [] }], ['모름', { 파일: 0, 흐름: [], 모름: 'gh 실패' }]]) {
    await t.test(`뺀 것 없음 — ${이름}`, async (st) => {
      const 판 = 새판(st, { 'tools/코드.js': 'module.exports = 1;\n', 'tests/코드.test.js': "require('../tools/코드.js');\nrequire('node:test')('됨', () => {});\n" });
      판.쓰기('tools/코드.js', 'module.exports = 2;\n');
      let 부름 = 0;
      const r = await 도구.올리기({
        저장소: 판.워, 경로들: ['tools/코드.js'], 메시지: '코드 2', 실행: true, 일꾼준비: async () => ({ 실행: () => null }),
        관련시험돌리기: () => ({ 통과함: true, 시험: 9, 통과: 9, 실패수: 0, 건너뜀: 0, 실패: [], 초: 50,
          일꾼: { 결과: '통과', 초: 46, 건너뜀: 0, 이PC: { 파일: 1, 결과: '통과', 초: 4 }, 윈도우CI: 창 } }),
        윈도우CI확인: () => { 부름++; return { 맞음: false, 빠짐: [] }; },
      });
      assert.equal(r.결과, '올림', JSON.stringify(r));
      assert.equal(부름, 0);
    });
  }
});

test('관련 시험: 서버에서 실제로 깨진 판을 이 PC가 끝까지 통과로 뒤집지 못했으면(면제없음) 시간 넘김 주의로도, 공용 작업본의 남의 미커밋 면제로도 올리지 않는다(일꾼몰이-3 GPT GA1 · GA6 · GA8)', async (t) => {
  const 서버글 = '서버에서 깨진 시험(리눅스에서만)을 이 PC가 끝까지 통과로 뒤집지 못했다';
  const 판 = 새판(t);
  판.쓰기('tools/값.json', '{"값":2}\n');
  const 전 = 판.원격머리();
  const r = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true, 일꾼준비: async () => ({ 실행: () => null }),
    관련시험돌리기: () => ({ ...끊김, 실패: [], 면제없음: true, 이유: `${서버글} · 15분 안에 끝나지 않았다`, 일꾼: { 결과: '깨짐', 초: 2, 깨진시험: ['리눅스에서만'] } }),
  });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /서버에서 깨진 시험\(리눅스에서만\)/);
  assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
  // 공용 작업본: 깨진 시험이 남의 미커밋을 읽어도 면제하지 않는다
  const 남읽음 = "require('../tools/값.json'); require('../tools/남.js');\nrequire('node:test')('남을 읽음', () => {});\n";
  const 공 = 새판(t, { 'tests/느림.test.js': 남읽음, 'tools/남.js': 'module.exports = 1;\n' });
  공.공용.쓰기('tools/남.js', 'module.exports = 2;\n');
  공.공용.쓰기('tools/값.json', '{"값":2}\n');
  const 공전 = 공.원격머리();
  const 깨짐 = { 이름: 'tests/느림.test.js의 시험', 위치: 'tests/느림.test.js:2', 파일: 'tests/느림.test.js' };
  const 공r = await 도구.올리기({
    저장소: 공.공용.폴더, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true, 일꾼준비: async () => ({ 실행: () => null }),
    관련시험돌리기: () => ({ 통과함: false, 시험: 1, 통과: 0, 실패수: 1, 취소: 0, 실패: [깨짐], 초: 30, 면제없음: true, 이유: 서버글, 일꾼: { 결과: '깨짐', 초: 2, 깨진시험: ['리눅스에서만'] } }),
  });
  assert.equal(공r.결과, '멈춤', JSON.stringify(공r));
  assert.equal(공.원격머리(), 공전, '아무것도 올라가지 않았다');
});

test('12-01 워크플로우 다이어트: 문서·내부 도구만 바뀐 push는 GCP 일꾼 VM 부팅을 생략하고 이 PC에서 바로 돌며, 핵심 제품·관문 변경은 일꾼을 부른다', async (t) => {
  const 핵심 = require('../tools/lib/git-publish-core.cjs');
  assert.equal(핵심.일꾼생략대상(['docs/_ops/트랙.md', 'tools/음악층.js', 'tests/음악층.test.js']), true);
  assert.equal(핵심.일꾼생략대상(['Code.js']), false);
  assert.equal(핵심.일꾼생략대상(['experiences/synk-account/src/a.js']), false);
  assert.equal(핵심.일꾼생략대상(['tools/검수묶음.mjs']), false);
  assert.equal(핵심.일꾼생략대상(['tools/검수지시문/공통.md']), false);
  assert.equal(핵심.일꾼생략대상(['docs/마케팅/온라인마케팅지도/engagement/company/server.mjs']), false);
  assert.equal(핵심.일꾼생략대상(['tools/backup-command.py']), false);
  assert.equal(핵심.일꾼생략대상(['tools/daily-backup.py']), false);
  assert.equal(핵심.일꾼생략대상(['tools/google-auth.js']), false);
  assert.equal(핵심.일꾼생략대상(['tests/company-auth.test.js']), false);
  assert.equal(핵심.일꾼생략대상(['.github/workflows/conditional-qa.yml']), false);
  assert.equal(핵심.일꾼생략대상(['tools/ci넓은시험.js']), false);
  assert.equal(핵심.일꾼생략대상(['tools/company-messenger/server.mjs']), false);
  assert.equal(핵심.일꾼생략대상(['tests/conditional-qa.test.cjs']), false);

  const 판 = 새판(t);
  const 통과 = { 통과함: true, 시험: 1, 통과: 1, 실패수: 0, 취소: 0, 초: 1, 실패: [] };
  판.쓰기('tools/값.json', '{"값":2}\n');
  let 일꾼호출 = 0;
  let 피씨시험호출 = 0;
  const r1 = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '내부 도구 변경', 실행: true,
    일꾼생략검사: true,
    일꾼준비: async () => { 일꾼호출++; return { 실행: () => null }; },
    관련시험돌리기: () => { 피씨시험호출++; return 통과; },
  });
  assert.equal(r1.결과, '올림', JSON.stringify(r1));
  assert.equal(일꾼호출, 0, '내부 도구만 바뀌면 일꾼 VM을 깨우지 않는다');
  assert.equal(피씨시험호출, 1, '일꾼 생략 분기에서도 이 PC의 관련 시험은 실제로 호출된다');
  assert.equal(r1.관련시험.결과.일꾼.결과, '생략');
  assert.match(도구._시험.올리기글(r1), /일꾼 생략\(문서·내부 도구 변경\) — 이 PC에서 돌았다/);

  // 핵심 제품(Code.js)이 섞이면 일꾼 VM을 정상 호출한다
  판.쓰기('tools/값.json', '{"값":3}\n');
  판.쓰기('Code.js', 'function ok() { return 1; }\n');
  const r2 = await 도구.올리기({
    저장소: 판.워, 경로들: ['tools/값.json', 'Code.js'], 메시지: '제품 코드 변경', 실행: true,
    일꾼생략검사: true,
    일꾼준비: async () => { 일꾼호출++; return { 실행: () => null }; },
    관련시험돌리기: () => { 피씨시험호출++; return 통과; },
  });
  assert.equal(r2.결과, '올림', JSON.stringify(r2));
  assert.equal(일꾼호출, 1, '핵심 제품 변경은 일꾼 VM을 부른다');
  assert.equal(피씨시험호출, 2);
});

test('12-04: 내부 도구만 바뀌어도 10파일 · 선택 시험 3개를 넘으면 일꾼 서버를 부른다', async (t) => {
  const 핵심 = require('../tools/lib/git-publish-core.cjs');
  const 경로 = (n) => Array.from({ length: n }, (_, i) => `tools/도구${i}.js`);
  assert.equal(핵심.일꾼생략대상(경로(10)), true);
  assert.equal(핵심.일꾼생략대상(경로(11)), false);
  assert.equal(핵심.일꾼생략대상(['tools/값.json'], { 시험수: 3 }), true);
  assert.equal(핵심.일꾼생략대상(['tools/값.json'], { 시험수: 4 }), false);
  assert.equal(핵심.일꾼생략대상(['tools/값.json'], null), true);
  assert.equal(핵심.일꾼생략대상([]), false);

  // 바탕의 값.test.js에 같은 값을 읽는 시험을 더해 고르는 시험 수를 3 · 4로 맞춘다
  for (const [더할수, 기대] of [[2, 0], [3, 1]]) {
    const 더할 = Object.fromEntries(Array.from({ length: 더할수 }, (_, i) => [`tests/값${i}.test.js`, 값시험]));
    const 판 = 새판(t, 더할);
    판.쓰기('tools/값.json', '{"값":2}\n');
    let 일꾼호출 = 0, 고른 = null;
    const r = await 도구.올리기({
      저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '내부 도구 변경', 실행: true,
      일꾼생략검사: true,
      일꾼준비: async () => { 일꾼호출++; return { 실행: () => null }; },
      관련시험돌리기: ({ 시험 }) => { 고른 = 시험; return { 통과함: true, 시험: 시험.length, 통과: 시험.length, 실패수: 0, 취소: 0, 초: 1, 실패: [] }; },
    });
    assert.equal(r.결과, '올림', JSON.stringify(r));
    assert.equal(고른.length, 더할수 + 1);
    assert.equal(일꾼호출, 기대, `선택 시험 ${고른.length}개`);
  }
});

