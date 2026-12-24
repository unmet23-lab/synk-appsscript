const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const 뿌리 = path.resolve(__dirname, '..');
const 흐름 = (이름) => fs.readFileSync(path.join(뿌리, '.github/workflows', 이름), 'utf8').replace(/\r\n/g, '\n');
const 도구 = () => import(pathToFileURL(path.join(뿌리, 'tools/시험실행기.mjs')).href);
const 공개식 = "github.event.repository.private == false || vars.SYNK_HOSTED_CI == 'on'";

/** 흐름의 ${{ }} 식을 자바스크립트로 푼다. 여기 쓰인 연산은 == · != · && · || · ! · fromJSON뿐이고 뜻이 같다. cancelled()는 멈추지 않은 실행으로 본다. */
function 풀기(식, { 비공개, hosted = '', own = '', 계기 = 'push', 일정 = '', 갈래 = '', os = '' }) {
  const github = { event: { repository: { private: 비공개 }, schedule: 일정 }, event_name: 계기, repository: 'unmet23-lab/synk-appsscript', ref: 'refs/heads/master' };
  const vars = { SYNK_HOSTED_CI: hosted, SYNK_SELFHOSTED: own };
  return Function('github', 'vars', 'matrix', 'fromJSON', 'cancelled', `return (${식})`)(github, vars, { route: 갈래, os }, JSON.parse, () => false);
}
const 식들 = (글, 열쇠) => [...글.matchAll(new RegExp(`^ +${열쇠}: \\$\\{\\{ (.+) \\}\\}$`, 'gm'))].map((m) => m[1]);
const 우리것 = ['self-hosted', 'linux'];

test('리눅스 시험은 공개일 때 GitHub에서, 비공개일 때 우리 실행기에서 돈다', () => {
  for (const 이름 of ['syntax-check.yml', 'records-check.yml', 'wide-tests.yml', 'conditional-qa-local.yml', 'conditional-qa.yml']) {
    const 글 = 흐름(이름), 조건 = 식들(글, 'if').filter((x) => x.includes('repository.private')), 자리 = 식들(글, 'runs-on');
    assert.equal(조건.length, 자리.length, 이름);
    assert.ok(자리.length, 이름);
    for (const 식 of 조건) {
      assert.equal(풀기(식, { 비공개: false }), true, `${이름} 공개`);
      assert.equal(풀기(식, { 비공개: true }), false, `${이름} 비공개이고 스위치가 모두 꺼짐 — 돈이 드는 자리로 새지 않는다`);
      assert.equal(풀기(식, { 비공개: true, own: 'on' }), true, `${이름} 비공개`);
    }
    for (const 식 of 자리) {
      assert.equal(풀기(식, { 비공개: false, 갈래: 'linux', os: 'ubuntu-24.04' }), 'ubuntu-24.04', 이름);
      assert.deepEqual(풀기(식, { 비공개: true, own: 'on', 갈래: 'linux', os: 'ubuntu-24.04' }), 우리것, 이름);
      assert.equal(풀기(식, { 비공개: true, own: 'on', hosted: 'on', 갈래: 'linux', os: 'ubuntu-24.04' }), 'ubuntu-24.04', `${이름} 되돌리는 스위치`);
    }
  }
});

test('비공개에서 Windows 조건부 점검은 매주 한 번과 손으로 부를 때만 붙는다', () => {
  const 글 = 흐름('conditional-qa.yml'), [묶음] = 식들(글, 'include'), [자리] = 식들(글, 'runs-on');
  const 갈래들 = (상태) => 풀기(묶음, 상태).map((x) => x.route);
  assert.deepEqual(갈래들({ 비공개: false }), ['windows', 'linux'], '공개에서는 지금과 같다');
  assert.deepEqual(갈래들({ 비공개: true, own: 'on' }), ['linux']);
  assert.deepEqual(갈래들({ 비공개: true, own: 'on', 계기: 'schedule', 일정: '45 18 * * *' }), ['linux']);
  assert.deepEqual(갈래들({ 비공개: true, own: 'on', 계기: 'schedule', 일정: '45 19 * * 0' }), ['windows', 'linux']);
  assert.deepEqual(갈래들({ 비공개: true, own: 'on', 계기: 'workflow_dispatch' }), ['windows', 'linux']);
  assert.ok(글.includes("\n    - cron: '45 19 * * 0'"), '매주 한 번의 일정이 식 속 글자와 같다');
  assert.equal(풀기(자리, { 비공개: true, own: 'on', 갈래: 'windows', os: 'windows-latest' }), 'windows-latest');
});

test('Windows 시간이 많이 드는 업무 백업 점검은 비공개에서 push마다 돌지 않는다', () => {
  for (const 이름 of ['workbackup-clean-windows.yml', 'workbackup-t2.yml']) {
    const 식 = 식들(흐름(이름), 'if').find((x) => x.startsWith(공개식));
    assert.equal(풀기(식, { 비공개: false }), true, 이름);
    assert.equal(풀기(식, { 비공개: true, own: 'on' }), false, 이름);
    assert.equal(풀기(식, { 비공개: true, own: 'on', 계기: 'workflow_dispatch' }), true, 이름);
  }
});

test('실행기 상자는 코어가 겹치지 않고, 등록은 저장소가 비공개일 때만 한다', async () => {
  const { 상자들, 등록해도되나, 서비스글, 설치글, 등록글 } = await 도구();
  const 코어 = 상자들.flatMap((b) => { const [a, z] = b.코어.split('-').map(Number); return Array.from({ length: z - a + 1 }, (_, i) => a + i); });
  assert.equal(new Set(코어).size, 상자들.length * 4);
  const { 코어수 } = require('../tools/일꾼서버.js');
  assert.equal(Math.max(...코어), 코어수 - 1, '서버에 없는 코어 번호를 쓰지 않는다');
  assert.equal(Math.min(...코어), 코어수 / 2, '앞쪽 절반은 서버의 다른 작업 몫이다');
  for (const 값 of [{ private: false }, {}, { private: 'true' }]) assert.throws(() => 등록해도되나(값), /공개/);
  assert.doesNotThrow(() => 등록해도되나({ private: true }));
  assert.match(서비스글, /--memory 10g /);
  assert.doesNotMatch(서비스글, /--privileged|docker\.sock|\/opt\/synk-worker|\/dev\/shm/, '서버의 다른 작업 자리를 상자에 잇지 않는다');
  // 토큰은 표준 입력으로만 받는다
  assert.match(등록글(1), /^set -euo pipefail\nIFS= read -r token\n/);
  const 글 = 설치글();
  for (const f of ['Dockerfile', 'start.sh', 'clean.sh']) {
    const 실린 = 글.split(`base64 -d > /opt/synk-ci/build/${f} <<'B64'\n`)[1].split('\nB64\n')[0];
    assert.equal(Buffer.from(실린, 'base64').toString('utf8'), fs.readFileSync(path.join(뿌리, 'tools/시험실행기', f), 'utf8').replace(/\r\n/g, '\n'), f);
  }
});
