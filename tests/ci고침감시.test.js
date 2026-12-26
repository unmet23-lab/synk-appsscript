'use strict';

// GitHub 시험 고침 감시(tools/ci고침감시.js) — gh와 git은 가짜 실행기로만 부르고 상태 파일은 임시 폴더에 쓴다. 텔레그램과 예약은 건드리지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 감시 = require('../tools/ci고침감시.js');

const 때 = (시) => new Date(Date.UTC(2026, 11, 22, 시)).toISOString(); // 24시를 넘기면 다음 날이 된다
const 날 = (시) => new Date(때(시));
const sha = (id) => `${String(id).padStart(4, '0')}${'a'.repeat(36)}`;
const run = (id, 결론, 시, 흐름 = 'syntax-check') => ({
  databaseId: id, workflowName: 흐름, status: 결론 ? 'completed' : 'in_progress', conclusion: 결론 || '', createdAt: 때(시), startedAt: 때(시), updatedAt: 때(시),
  headSha: sha(id), displayTitle: `커밋 ${id}`, event: 'push', url: `https://github.com/o/r/actions/runs/${id}`,
});
const 로그 = (...이름들) => 이름들.flatMap((이름, i) => [
  `check\trun SYNK safety tests\t2026-12-22T01:00:0${i}.0000000Z not ok ${i + 1} - ${이름}`,
  `check\trun SYNK safety tests\t2026-12-22T01:00:0${i}.0000000Z   ---`,
  `check\trun SYNK safety tests\t2026-12-22T01:00:0${i}.0000000Z   location: '/home/runner/work/r/r/tests/${이름}.test.js:${10 + i}:1'`,
  `check\trun SYNK safety tests\t2026-12-22T01:00:0${i}.0000000Z   error: '${이름} 값이 다르다'`,
  `check\trun SYNK safety tests\t2026-12-22T01:00:0${i}.0000000Z   ...`,
]).join('\n');

/** runs = { 'syntax-check.yml': [run…] }, 로그들 = { run번호: 글 | null(못 받음) }, jobs들 = { run번호: jobs }, 통째들 = { run번호: --log의 글 }, 주석들 = { 작업번호: [글…] } */
function 가짜({ runs = {}, 로그들 = {}, jobs들 = {}, 통째들 = {}, 주석들 = {}, 못읽는목록 = [], 막힘 = false, 조상 = () => true, 받기 = true } = {}) {
  const 부름 = [];
  const sh = (cmd, args) => {
    부름.push([cmd, ...args].join(' '));
    if (cmd === 'git' && args[0] === 'remote') return { ok: true, out: 'https://github.com/o/r.git\n' };
    if (cmd === 'git' && args[0] === 'fetch') return 받기 ? { ok: true, out: '' } : { ok: false, 사유: 'git 종료 128' };
    if (cmd === 'git' && args[0] === 'merge-base') return 조상(args[2]) ? { ok: true, out: '' } : { ok: false, 사유: 'git 종료 1' };
    if (막힘) return { ok: false, 사유: 'HTTP 502: Server Error' };
    if (args[1] === 'list' && 못읽는목록.includes(args[args.indexOf('--workflow') + 1])) return { ok: false, 사유: 'HTTP 502' };
    if (args[1] === 'list') return { ok: true, out: JSON.stringify(runs[args[args.indexOf('--workflow') + 1]] || []) };
    if (args[0] === 'api') {
      const 글들 = 주석들[/check-runs\/(\d+)\/annotations\?per_page=100$/.exec(args[1])[1]];
      return 글들 ? { ok: true, out: JSON.stringify(글들.map((message) => ({ message }))) } : { ok: false, 사유: 'HTTP 502' };
    }
    const id = args[2];
    if (args.includes('--log')) return 통째들[id] == null ? { ok: false, 사유: '로그를 못 받음' } : { ok: true, out: 통째들[id] };
    if (args.includes('--log-failed')) return 로그들[id] == null ? { ok: false, 사유: '로그를 못 받음' } : { ok: true, out: 로그들[id] };
    if (args.includes('jobs')) return jobs들[id] ? { ok: true, out: JSON.stringify({ jobs: jobs들[id] }) } : { ok: false, 사유: 'HTTP 502' };
    return { ok: false, 사유: `모르는 명령 ${cmd} ${args.join(' ')}` };
  };
  return { sh, 부름 };
}
const 빈 = () => ({ 판: 1, 사건: {}, 실행: {} });
/** 깃허브를 읽고 판정까지 한 번 — 앞 상태를 이어 쓴다 */
const 돌기 = (앞, 준, 시) => 감시.판정({ 앞, 읽음: 감시.깃허브읽기({ sh: 가짜(준).sh, 앞실행: 앞.실행 }), 지금: 날(시) });
const 빨강둘 = (이름 = '가', a = 2, b = 1, 시 = 2) => ({
  runs: { 'syntax-check.yml': [run(a, 'failure', 시), run(b, 'failure', 시 - 1)] }, 로그들: { [a]: 로그(이름), [b]: 로그(이름) },
});
const 이름들 = (r) => r.맡길.map((id) => r.새상태.사건[id].이름);

test('같은 시험이 최신 두 실행에서 이어 깨졌을 때만 맡긴다', () => {
  const 둘 = 돌기(빈(), 빨강둘(), 3);
  assert.deepEqual(이름들(둘), ['가']);
  const e = 둘.새상태.사건[둘.맡길[0]];
  assert.equal(e.워크플로, 'syntax-check');
  assert.deepEqual(e.실행.map((r) => r.run), [2, 1]);
  assert.match(e.발췌, /가 값이 다르다/);
  assert.equal(e.부름, 1);

  // 한 번만 깨짐: 앞 실행이 초록이면 맡기지 않는다
  const 한번 = 돌기(빈(), { runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'success', 1)] }, 로그들: { 2: 로그('가') } }, 3);
  assert.deepEqual(한번.맡길, []);
  assert.deepEqual(한번.첫깨짐, ['가']);

  // 둘 다 빨강이어도 깨진 시험이 서로 다르면 기다리고, 겹치는 것만 맡긴다
  const 다름 = 돌기(빈(), { runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'failure', 1)] }, 로그들: { 2: 로그('가', '나'), 1: 로그('나', '다') } }, 3);
  assert.deepEqual(이름들(다름), ['나']);
  assert.deepEqual(다름.첫깨짐, ['가']);
});

test('취소되거나 도는 중인 실행은 셈에서 빼고, 시험 줄 번호만 옮긴 것은 같은 시험으로 본다', () => {
  const r = 돌기(빈(), {
    runs: { 'syntax-check.yml': [run(5, '', 5), run(4, 'cancelled', 4), run(3, 'failure', 3), run(2, 'cancelled', 2), run(1, 'failure', 1)] },
    로그들: { 3: 로그('가').replace(':10:1', ':44:1'), 1: 로그('가') },
  }, 6);
  assert.deepEqual(이름들(r), ['가']);
});

test('다섯 개가 넘게 깨져도 모두 읽고, 한 회차에는 열두 개까지만 맡긴다', () => {
  const 많음 = Array.from({ length: 14 }, (_, i) => `시험${i}`);
  const 준 = { runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'failure', 1)] }, 로그들: { 2: 로그(...많음), 1: 로그(...많음) } };
  const r = 돌기(빈(), 준, 3);
  assert.equal(r.맡길.length, 감시.한회차사건);
  assert.equal(Object.keys(r.새상태.사건).length, 14);
  // 넘친 둘은 부른 것으로 세지 않는다
  assert.equal(Object.values(r.새상태.사건).filter((e) => e.부름 === 0).length, 2);
});

test('같은 시험이 두 워크플로에서 깨지면 사건 둘로 세고, 한쪽이 초록이 되어도 다른 쪽은 남는다', () => {
  const 준 = {
    runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'failure', 1)], 'wide-tests.yml': [run(12, 'failure', 2, 'wide-tests'), run(11, 'failure', 1, 'wide-tests')] },
    로그들: { 1: 로그('가'), 2: 로그('가'), 11: 로그('가'), 12: 로그('가') },
  };
  const 첫 = 돌기(빈(), 준, 3);
  assert.equal(첫.맡길.length, 2);
  assert.ok(Object.values(첫.새상태.사건).every((e) => e.부름 === 1));
  준.runs['syntax-check.yml'].unshift(run(3, 'success', 4));
  const 뒤 = 돌기(첫.새상태, 준, 5).새상태;
  const 열린 = Object.values(뒤.사건).filter((e) => !e.닫힘);
  assert.deepEqual(열린.map((e) => e.워크플로), ['wide-tests']);
});

test('고쳤다고 적은 뒤에는 그 뒤에 만들어진 실행 둘이 또 깨져야 다시 맡긴다', () => {
  let s = 돌기(빈(), 빨강둘(), 3).새상태;
  const id = s.맡길[0];
  감시.볼것(s, { 시작: true, 지금: 날(3) });
  s = 감시.기록하기(s, { 사건: [{ id, 결과: '고침', 커밋: 'abcdef1', 글: '원인을 고쳤다' }] }, { 지금: 날(5), 원격에있나: () => true });
  assert.deepEqual(감시.볼것(s), [], '적은 사건은 다시 나오지 않는다');

  // 고치기 전에 만든 실행(4시)과 뒤에 만든 실행(6시)이 깨진 것으로는 부르지 않는다
  const 하나만뒤 = 돌기(s, { runs: { 'syntax-check.yml': [run(4, 'failure', 6), run(3, 'failure', 4)] }, 로그들: { 4: 로그('가'), 3: 로그('가') } }, 7);
  assert.deepEqual(하나만뒤.맡길, []);
  assert.match(하나만뒤.기다림[0].까닭, /고침/);
  const 둘다뒤 = 돌기(하나만뒤.새상태, { runs: { 'syntax-check.yml': [run(5, 'failure', 8), run(4, 'failure', 6)] }, 로그들: { 5: 로그('가'), 4: 로그('가') } }, 9);
  assert.deepEqual(이름들(둘다뒤), ['가']);
  const 본 = 감시.볼것(둘다뒤.새상태);
  assert.equal(본[0].앞결과[0].커밋, 'abcdef1', '앞 회차가 무엇을 고쳤는지 다음 회차에 보인다');
});

test('닫혔다가 다시 깨진 시험은 앞 회차의 결과를 이어 보인다', () => {
  let s = 돌기(빈(), 빨강둘(), 3).새상태;
  s = 감시.기록하기(s, { 사건: [{ id: s.맡길[0], 결과: '이미 풀림', 글: '다시 돌리니 통과했다' }] }, { 지금: 날(4), 원격에있나: () => true });
  s = 돌기(s, { runs: { 'syntax-check.yml': [run(3, 'success', 5)] } }, 6).새상태;
  const 또 = 돌기(s, 빨강둘('가', 5, 4, 9), 10);
  assert.deepEqual(이름들(또), ['가']);
  const [본] = 감시.볼것(또.새상태);
  assert.deepEqual([본.맡은횟수, 본.앞결과.length, 본.앞결과[0].결과], [0, 1, '이미 풀림']);
});

test('맡은 회차가 결과를 못 적으면 네 시간 뒤 다시 맡기고, 세 번을 넘기면 못 고침으로 남긴다', () => {
  let s = 빈();
  for (let i = 0; i < 감시.맡음한도; i++) {
    const r = 돌기(s, 빨강둘(), 3 + i * 5);
    assert.deepEqual(이름들(r), ['가'], `${i + 1}번째`);
    s = r.새상태;
    감시.볼것(s, { 시작: true, 지금: 날(3 + i * 5) });
    const 도는중 = 돌기(s, 빨강둘(), 3 + i * 5 + 3);
    assert.deepEqual(도는중.맡길, []);
    assert.match(도는중.기다림[0].까닭, /도는 중/);
  }
  const 끝 = 돌기(s, 빨강둘(), 3 + 감시.맡음한도 * 5);
  assert.deepEqual(끝.맡길, []);
  assert.match(Object.values(끝.새상태.사건)[0].못고침.글, /3번 맡겼지만/);
});

test('불렀지만 회차가 시작하지 못한 것도 한도까지만 부른다', () => {
  let s = 빈();
  for (let i = 0; i < 감시.부름한도; i++) {
    const r = 돌기(s, 빨강둘(), 3 + i);
    assert.equal(r.맡길.length, 1);
    s = r.새상태;
  }
  const 끝 = 돌기(s, 빨강둘(), 3 + 감시.부름한도);
  assert.deepEqual(끝.맡길, []);
  assert.match(Object.values(끝.새상태.사건)[0].못고침.글, /시작하지 못했습니다/);
});

test('닫기: 초록이거나 시험이 돈 빨강 둘에 없을 때 닫고, 앞 단계에서 멈춘 실행으로는 닫지 않는다', () => {
  const 처음 = 돌기(빈(), 빨강둘(), 3).새상태;
  const 초록 = 돌기(처음, { runs: { 'syntax-check.yml': [run(3, 'success', 4), run(2, 'failure', 2)] } }, 5).새상태;
  assert.ok(Object.values(초록.사건)[0].닫힘);

  const 멈춘jobs = [{ name: 'check', databaseId: 1, conclusion: 'failure', steps: [{ name: 'install', conclusion: 'failure' }] }];
  const 설치멈춤 = 돌기(처음, {
    runs: { 'syntax-check.yml': [run(4, 'failure', 5), run(3, 'failure', 4)] }, 로그들: { 4: 'check\tinstall\tnpm ERR!', 3: 'check\tinstall\tnpm ERR!' }, jobs들: { 4: 멈춘jobs, 3: 멈춘jobs },
  }, 6);
  const 가 = Object.values(설치멈춤.새상태.사건).find((e) => e.이름 === '가');
  assert.equal(가.닫힘, null, '시험이 돌지 않은 실행은 고쳐졌다는 근거가 아니다');
  assert.deepEqual(이름들(설치멈춤), ['단계 「install」'], '시험 이름이 없으면 깨진 단계로 견준다');
  assert.equal(가.지금깨짐, true, '시험이 안 돈 실행 때문에 못 고친 것이 아침 알림에서 빠지지 않는다');

  const 다른시험 = 돌기(처음, { runs: { 'syntax-check.yml': [run(4, 'failure', 5), run(3, 'failure', 4)] }, 로그들: { 4: 로그('나'), 3: 로그('나') } }, 6).새상태;
  assert.ok(Object.values(다른시험.사건).find((e) => e.이름 === '가').닫힘);
});

test('실행이 시작도 못 한 것은 코드로 못 고치니 AI를 부르지 않고 바로 못 고침으로 남긴다', () => {
  const jobs = [{ name: 'check', databaseId: 1, conclusion: 'failure', steps: [] }];
  const r = 돌기(빈(), { runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'failure', 1)] }, 로그들: { 2: '', 1: '' }, jobs들: { 2: jobs, 1: jobs } }, 3);
  assert.deepEqual(r.맡길, []);
  assert.match(Object.values(r.새상태.사건)[0].못고침.글, /결제나 사용 한도/);
  // 다음 실행이 시작해 다른 단계에서 깨졌으면 미기동은 끝난 일이다
  const 설치 = [{ name: 'check', databaseId: 1, conclusion: 'failure', steps: [{ name: 'install', conclusion: 'failure' }] }];
  const 뒤 = 돌기(r.새상태, { runs: { 'syntax-check.yml': [run(3, 'failure', 4), run(2, 'failure', 2), run(1, 'failure', 1)] }, 로그들: { 3: 'check\tinstall\tnpm ERR!' }, jobs들: { 3: 설치 } }, 5).새상태;
  const 앞사건 = Object.values(뒤.사건).find((e) => /시작하지 못함/.test(e.이름));
  assert.deepEqual([Boolean(앞사건.닫힘), 앞사건.지금깨짐], [true, false]);
});

test('GitHub를 못 읽으면 AI를 부르지 않고 세기만 하며, 다시 읽히면 지운다', () => {
  const 앞 = 돌기(빈(), 빨강둘(), 3).새상태;
  const 못 = 돌기(앞, { 막힘: true }, 4);
  assert.deepEqual(못.맡길, []);
  assert.deepEqual(감시.볼것(못.새상태), [], '못 읽은 회차에 지난번 목록을 다시 내지 않는다');
  assert.equal(못.새상태.못읽음.회수, 1);
  assert.equal(Object.keys(못.새상태.사건).length, 1, '앞 사건은 그대로 남는다');
  const 또 = 돌기(못.새상태, { 막힘: true }, 5).새상태;
  assert.deepEqual([또.못읽음.회수, 또.못읽음.처음], [2, 때(4)]);
  assert.equal(돌기(또, 빨강둘(), 6).새상태.못읽음, undefined);

  // 목록은 읽고 로그만 못 받은 것도 센다 — 판정은 하지 않는다
  const 로그못 = 돌기(빈(), { runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'failure', 1)] }, 로그들: { 1: 로그('가') } }, 3);
  assert.deepEqual(로그못.맡길, []);
  assert.match(로그못.새상태.못읽음.까닭, /run 2/);
  // 한 워크플로의 로그만 못 받았으면 읽은 워크플로는 그대로 판정한다
  const 한쪽 = 돌기(빈(), { runs: { ...빨강둘().runs, 'wide-tests.yml': [run(12, 'failure', 2, 'wide-tests'), run(11, 'failure', 1, 'wide-tests')] }, 로그들: { ...빨강둘().로그들, 11: 로그('나') } }, 3);
  assert.deepEqual(이름들(한쪽), ['가']);
  assert.match(한쪽.새상태.못읽음.까닭, /run 12/);
});

test('읽은 실행의 로그는 다시 받지 않고, 실행기 한도(120초)가 오기 전에 스스로 멈춘다', () => {
  const s = 돌기(빈(), 빨강둘(), 3).새상태;
  const 둘째 = 가짜(빨강둘());
  감시.깃허브읽기({ sh: 둘째.sh, 앞실행: s.실행 });
  assert.equal(둘째.부름.filter((x) => x.includes('--log-failed')).length, 0);

  let 지금 = 0;
  const 느림 = 가짜(빨강둘());
  const r = 감시.깃허브읽기({ sh: (...a) => { 지금 += 30e3; return 느림.sh(...a); }, 시계: () => 지금 });
  assert.ok(지금 <= 120e3, `${지금}ms 안에 멈췄다`);
  assert.ok(r.못읽음 || r.못본.length);
});

test('기록: 꼴이 틀리거나 올라가지 않은 커밋이면 아무것도 적지 않는다', () => {
  const s = 돌기(빈(), 빨강둘(), 3).새상태;
  const id = s.맡길[0];
  const 적기 = (줄, 원격에있나 = () => true) => 감시.기록하기(s, { 사건: [].concat(줄) }, { 지금: 날(4), 원격에있나 });
  assert.throws(() => 적기([]), /비었다/);
  assert.throws(() => 적기({ id: '없음', 결과: '고침', 커밋: 'abcdef1', 글: 'x' }), /모르는 사건/);
  assert.throws(() => 적기({ id, 결과: '대충', 글: 'x' }), /결과는/);
  assert.throws(() => 적기({ id, 결과: '못 고침', 글: ' ' }), /글이 비었다/);
  assert.throws(() => 적기({ id, 결과: '고침', 글: 'x' }), /커밋이 있어야/);
  assert.throws(() => 적기({ id, 결과: '고침', 커밋: 'abcdef1', 글: 'x' }, () => false), /origin\/master에 없다/);
  assert.throws(() => 적기([{ id, 결과: '못 고침', 글: 'x' }, { id, 결과: '못 고침', 글: 'y' }]), /두 번/);
  assert.equal(s.사건[id].맡음.length, 0);
  const 뒤 = 적기({ id, 결과: '못 고침', 글: '외부 서비스가 막혔다' });
  assert.equal(뒤.사건[id].못고침.글, '외부 서비스가 막혔다');
  assert.deepEqual(돌기(뒤, 빨강둘(), 9).맡길, [], '못 고침은 다시 맡기지 않는다');
});

test('아침 점검 줄: 못 고쳤고 지금도 깨진 것과 열두 시간 넘게 못 읽은 것만 낸다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci고침-'));
  const 파일 = path.join(dir, '상태.json');
  try {
    assert.deepEqual(감시.점검({ 상태파일: 파일, 지금: 날(9) }), [], '예약 전에는 조용하다');
    const 사건 = (이름, 덧) => ({ 워크플로: 'syntax-check', 이름, 맡음: [], 못고침: { 때: 때(1), 글: '까닭' }, 닫힘: null, 지금깨짐: true, ...덧 });
    const 쓰기 = (값) => fs.writeFileSync(파일, JSON.stringify(값));
    쓰기({ 사건: { a: 사건('가'), b: 사건('나', { 닫힘: 때(2) }), c: 사건('다', { 지금깨짐: false }), d: 사건('라', { 못고침: null }) }, 못읽음: { 처음: 때(1), 회수: 2, 까닭: 'x' } });
    const 줄 = 감시.점검({ 상태파일: 파일, 지금: 날(9) });
    assert.equal(줄.length, 1);
    assert.match(줄[0], /가 \(까닭\)/);
    assert.match(감시.점검({ 상태파일: 파일, 지금: 날(14) })[1], /13시간째 읽지 못했습니다/);
    쓰기({ 사건: Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((k) => [k, 사건(k)])) });
    assert.match(감시.점검({ 상태파일: 파일, 지금: 날(9) })[3], /그 밖에 2개/);
    fs.writeFileSync(파일, '{');
    assert.match(감시.점검({ 상태파일: 파일, 지금: 날(9) })[0], /상태 파일을 읽지 못했습니다/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('명령: L0 판정은 끝 코드 0과 4로 가르고, --작업이 있을 때만 상태를 쓴다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci고침-'));
  const 환경 = { SYNK_CI고침_상태: path.join(dir, '안', '상태.json') };
  const 부르기 = (argv, 준, 시) => 감시.실행(argv, { 환경, 지금: 날(시), sh: 가짜(준).sh });
  try {
    const 보기 = 부르기(['--json'], 빨강둘(), 3);
    assert.equal(보기.code, 4);
    assert.equal(fs.existsSync(환경.SYNK_CI고침_상태), false, '보기만 하면 상태를 쓰지 않는다');

    const L0 = 부르기(['--작업', 'synk-ci-repair', '--저장소', dir, '--json'], 빨강둘(), 3);
    assert.deepEqual([L0.code, L0.out.판정, L0.out.완결, L0.out.맡길], [4, 'escalate', false, ['가']]);
    const 볼 = 부르기(['--볼것', '--시작'], {}, 3).out.볼;
    assert.deepEqual([볼.length, 볼[0].시험, 볼[0].맡은횟수], [1, '가', 1]);

    const 결과파일 = path.join(dir, '결과.json');
    fs.writeFileSync(결과파일, JSON.stringify({ 사건: [{ id: 볼[0].id, 결과: '고침', 커밋: 'abcdef1', 글: '고쳤다' }] }));
    assert.throws(() => 부르기(['--기록', 결과파일], { 조상: () => false }, 4), /origin\/master에 없다/);
    assert.throws(() => 부르기(['--기록', 결과파일], { 받기: false }, 4), /확인하지 못했다/, 'origin을 못 받았으면 옛 기록으로 판단하지 않는다');
    assert.equal(부르기(['--기록', 결과파일], {}, 4).code, 0);
    assert.throws(() => 부르기(['--기록', 결과파일], {}, 4), /지금 맡은 사건이 아니다/, '같은 결과를 두 번 적어 맡은 횟수를 늘리지 않는다');

    const 뒤 = 부르기(['--작업', 'synk-ci-repair', '--저장소', dir, '--json'], 빨강둘(), 6);
    assert.deepEqual([뒤.code, 뒤.out.판정, 뒤.out.완결], [0, 'l0_completed', true]);
    // 상태 파일이 깨지면 빈 상태로 다시 시작하지 않고 오류로 멈춘다
    for (const 깨진 of ['{', '{"사건":[]}', '{"사건":{},"실행":[]}', '{"사건":{"a":{}}}', '{"사건":{},"맡길":{}}', '[]']) {
      fs.writeFileSync(환경.SYNK_CI고침_상태, 깨진);
      assert.throws(() => 부르기(['--json'], 빨강둘(), 7), undefined, 깨진);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── 가끔 깨지는 시험(12-26) ──
const 가끔돌기 = (앞, 준, 시) => {
  const { sh, 부름 } = 가짜(준);
  return { ...감시.판정({ 앞, 읽음: 감시.깃허브읽기({ sh, 앞실행: 앞.실행, 앞성패: 앞.성패, 지금: 날(시) }), 지금: 날(시) }), 부름 };
};
/** 「xoxo」 = 깨짐, 통과, 깨짐, 통과(만든 때 차례). 번호는 시각과 같다 */
const 줄 = (꼴, 첫시 = 1, 이름 = '가') => ({
  runs: { 'syntax-check.yml': [...꼴].map((c, i) => run(첫시 + i, c === 'x' ? 'failure' : 'success', 첫시 + i)).reverse() },
  로그들: Object.fromEntries([...꼴].map((c, i) => [첫시 + i, c === 'x' ? 로그(이름) : null])),
});

test('통과했다 깨졌다를 사흘에 세 번 되풀이한 시험은 지금 초록이어도 맡기고, 초록 한 번으로 닫지 않는다', () => {
  assert.deepEqual(가끔돌기(빈(), 줄('oxoxo'), 6).맡길, [], '두 번까지는 기다린다');
  const r = 가끔돌기(빈(), 줄('oxoxoxo'), 8);
  assert.deepEqual(이름들(r), ['가']);
  const [id] = r.맡길;
  const [볼] = 감시.볼것(JSON.parse(JSON.stringify(r.새상태)));
  assert.match(볼.가끔, /7개 가운데 3개에서 깨졌고, 통과했다가 다시 깨진 것이 3번/);
  assert.match(감시.볼것(가끔돌기(빈(), 줄('oxxoxoxo'), 9).새상태)[0].가끔, /8개 가운데 4개에서 깨졌고, 통과했다가 다시 깨진 것이 3번/);
  assert.deepEqual(볼.실행.map((x) => x.run), [6, 4, 2]);
  assert.match(볼.오류, /가 값이 다르다/);
  const 뒤 = 가끔돌기(r.새상태, 줄('oxoxoxoo'), 9).새상태.사건[id];
  assert.equal(뒤.닫힘, null);
  // 사흘 동안 한 번도 안 깨지면 닫는다
  assert.ok(가끔돌기(r.새상태, 줄('ooo', 70), 80).새상태.사건[id].닫힘);
});

test('이어 깨졌다가 고쳐진 것은 한 번으로 세고, 고쳤다고 적은 뒤에는 그 뒤에 또 세 번 깨져야 다시 맡긴다', () => {
  assert.deepEqual(가끔돌기(빈(), 줄('oxxxxoxo'), 9).맡길, []);
  // 지난 실행을 다시 돌려 초록이 되면 나중 결과만 센다(한 실행을 깨짐과 통과로 두 번 세지 않는다)
  const 다시 = 줄('oxxoxo'), 앞 = 가끔돌기(빈(), 다시, 7);
  다시.runs['syntax-check.yml'] = 다시.runs['syntax-check.yml'].map((r) => (r.databaseId === 2 ? { ...run(2, 'success', 2), attempt: 2 } : r));
  assert.deepEqual(가끔돌기(앞.새상태, 다시, 8).맡길, []);
  const 첫 = 가끔돌기(빈(), 줄('oxoxoxo'), 8), [id] = 첫.맡길;
  const s = JSON.parse(JSON.stringify(첫.새상태));
  감시.볼것(s, { 시작: true, 지금: 날(8) });
  const 적음 = 감시.기록하기(s, { 사건: [{ id, 결과: '고침', 커밋: 'abcdef1', 글: '기다리는 시간을 고쳤다' }] }, { 지금: 날(9), 원격에있나: () => true });
  assert.deepEqual(가끔돌기(적음, 줄('oxoxoxoxoxo'), 12).맡길, [], '고친 뒤에는 한 번 깨졌을 뿐이다');
  assert.deepEqual(가끔돌기(적음, 줄('oxoxoxooooxoxoxo'), 17).맡길, [id]);
  // 적기 바로 앞의 통과를 이어 본다 — 그 뒤 첫 실행이 깨진 것도 통과했다가 깨진 것이다
  assert.deepEqual(가끔돌기(적음, 줄('oxoxoxooxoxoxo'), 15).맡길, [], '9시에 만들어진 것은 적기 전의 것이다');
  assert.deepEqual(가끔돌기(적음, 줄('oxoxoxoooxoxoxo'), 16).맡길, [id]);
  // 못 고친 것은 다시 부르지 않고, 마지막으로 깨진 지 하루가 안 됐을 때만 아침 점검에 남는다
  const 못 = 감시.기록하기(s, { 사건: [{ id, 결과: '못 고침', 글: '계정 코드라 사람이 올려야 합니다' }] }, { 지금: 날(9), 원격에있나: () => true });
  const 또 = 가끔돌기(못, 줄('oxoxoxooooxoxoxo'), 17);
  assert.deepEqual(또.맡길, []);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-flaky-')), 상태파일 = path.join(폴더, '상태.json');
  try {
    fs.writeFileSync(상태파일, JSON.stringify(또.새상태)); // 마지막으로 깨진 것은 15시
    assert.deepEqual([38, 40].map((시) => 감시.점검({ 상태파일, 지금: 날(시) }).length), [1, 0]);
  } finally { fs.rmSync(폴더, { recursive: true, force: true }); }
  // 새 실행이 없는 채 사흘이 지나도, 최신 둘이 아직 그 시험으로 빨간 동안에는 닫았다가 다시 맡기지 않는다
  let 오래 = 가끔돌기(못, 줄('oxoxoxoooxx'), 12);
  for (const 시 of [85, 88, 91]) { 오래 = 가끔돌기(오래.새상태, 줄('oxoxoxoooxx'), 시); assert.deepEqual([오래.맡길, 오래.새상태.사건[id].닫힘], [[], null]); }
});

test('한 시험을 이어 깨진 사건과 가끔 깨진 사건이 함께 맡기지 않고, 맡긴 뒤의 새 실행만 다시 센다', () => {
  const 이어id = 'syntax-check:', 가끔인가 = (id) => id.startsWith('가끔:');
  // 이어 깨져 맡긴 시험이 초록 한 번으로 닫혀도, 그 앞의 깨짐으로 다시 맡기지 않는다(도는 회차와 여덟 번 불러 본 것을 잊지 않게)
  const 첫 = 가끔돌기(빈(), 줄('oxoxoxx'), 8);
  assert.deepEqual(첫.맡길.map(가끔인가), [false]);
  assert.deepEqual(가끔돌기(첫.새상태, 줄('oxoxoxxo'), 9).맡길, []);
  assert.deepEqual(가끔돌기(첫.새상태, 줄('oxoxoxxoxoxo'), 13).맡길, [], '맡긴 뒤로는 두 번이다');
  const 새로 = 가끔돌기(첫.새상태, 줄('oxoxoxxoxoxoxo'), 15);
  assert.deepEqual([새로.맡길.map(가끔인가), 새로.맡길[0].includes(이어id)], [[true], true]);
  // 가끔 깨져 맡긴 회차가 도는 동안에는 이어 깨져도 기다리고, 그 회차가 고쳤다고 적으면 그 뒤에 만들어진 실행 둘을 본다
  const 가끔첫 = 가끔돌기(빈(), 줄('oxoxoxo'), 8), [id] = 가끔첫.맡길, s = JSON.parse(JSON.stringify(가끔첫.새상태));
  감시.볼것(s, { 시작: true, 지금: 날(8) });
  const 도는중 = 가끔돌기(s, 줄('oxoxoxoxx'), 10);
  assert.deepEqual(도는중.맡길, []);
  const 적음 = 감시.기록하기(도는중.새상태, { 사건: [{ id, 결과: '고침', 커밋: 'abcdef1', 글: '기다리는 시간을 고쳤다' }] }, { 지금: 날(10), 원격에있나: () => true });
  assert.deepEqual(가끔돌기(적음, 줄('oxoxoxoxxx'), 11).맡길, [], '하나는 고치기 전의 실행이다');
  const 이어 = 가끔돌기(적음, 줄('oxoxoxoxxxxx'), 13);
  assert.deepEqual(이어.맡길.map(가끔인가), [false]);
  assert.deepEqual(감시.볼것(이어.새상태).map((x) => [x.가끔, x.앞결과.map((y) => y.결과)]), [[undefined, ['고침']]]);
  // 회차가 시작도 못 한 채 이어 깨지면 이어 깨진 사건이 넘겨받아 한 번만 맡긴다
  const 넘김 = 가끔돌기(가끔첫.새상태, 줄('oxoxoxoxx'), 10);
  assert.deepEqual([넘김.맡길.map(가끔인가), Boolean(넘김.새상태.사건[id].닫힘)], [[false], true]);
});

test('가끔 깨지는 것을 셀 때 로그는 한 번에 넷까지만 받고 다시 받지 않으며, 못 읽은 실행과 통째로 깨진 실행은 세지 않는다', () => {
  const 준 = 줄('oxoxoxoxoxoxo');
  const 로그부름 = (r) => r.부름.filter((x) => x.includes('--log-failed')).length;
  const 첫 = 가끔돌기(빈(), 준, 14);
  assert.equal(로그부름(첫), 4);
  assert.equal(첫.맡길.length, 1);
  const 둘 = 가끔돌기(첫.새상태, 준, 15);
  assert.equal(로그부름(둘), 2);
  assert.equal(로그부름(가끔돌기(둘.새상태, 준, 16)), 0);
  const 많음 = 줄('oxoxoxo');
  for (const n of [2, 4, 6]) 많음.로그들[n] = 로그(...Array.from({ length: 21 }, (_, i) => `시험${i}`));
  assert.deepEqual(가끔돌기(빈(), 많음, 8).맡길, []);
  assert.deepEqual(가끔돌기(빈(), { ...준, 로그들: {} }, 14).맡길, []);
  // 최신 빨강 둘을 이어 깨졌는지 보려고 받은 것도 넷에 넣고, 한 번 읽은 것은 그쪽에서도 다시 받지 않는다
  assert.equal(로그부름(가끔돌기(빈(), 줄('oxoxoxoxx'), 10)), 4);
  const 넷 = 줄('oxxo'), 본뒤 = 가끔돌기(빈(), 넷, 5);
  넷.runs['syntax-check.yml'][0] = { ...run(4, '', 4), attempt: 2 };
  const 도는중 = 가끔돌기(본뒤.새상태, 넷, 6);
  assert.deepEqual([로그부름(본뒤), 로그부름(도는중), 도는중.맡길.length], [2, 0, 1]);
  // 로그를 못 받는 실행은 뒤로 미뤄, 그 앞에 깨진 것들의 차례가 온다
  const 못받음 = 줄('oxoxoxoxoxoxoxo');
  for (const n of [8, 10, 12, 14]) 못받음.로그들[n] = null;
  const 한번 = 가끔돌기(빈(), 못받음, 16);
  assert.deepEqual([한번.맡길.length, 가끔돌기(한번.새상태, 못받음, 19).맡길.length], [0, 1]);
  assert.match(가끔돌기(한번.새상태, 못받음, 19).새상태.못읽음.까닭, /run \d+: 로그를 못 받음/, '못 읽은 것으로도 센다');
  // 목록 100개 밖으로 밀려난 실행도 잊지 않고, 다시 돌린 실행은 끝날 때까지 뺀다
  const 앞쪽 = 줄('oxoxoxo'), 먼저 = 가끔돌기(빈(), { ...앞쪽, 로그들: {} }, 8);
  assert.deepEqual(가끔돌기(먼저.새상태, { ...줄('ooo', 8), 로그들: 앞쪽.로그들 }, 11).맡길.length, 1);
  const 취소 = 줄('oxoxo'), 본 = 가끔돌기(빈(), 취소, 6), 더 = 줄('oxoxoxo');
  for (const 결론 of ['cancelled', '']) {
    더.runs['syntax-check.yml'] = 더.runs['syntax-check.yml'].map((r) => (r.databaseId === 2 ? { ...run(2, 결론, 2), attempt: 2 } : r));
    assert.deepEqual(가끔돌기(본.새상태, 더, 8).맡길, []);
  }
  // 시험 이름이 없는 로그는 단계 이름을 못 읽었어도 한 회차에 한 번만 받는다
  const 단계 = { runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'success', 1)] }, 로그들: { 2: 'check\tset up\t##[error]Process completed with exit code 1.' } };
  assert.equal(로그부름(가끔돌기(빈(), 단계, 3)), 1);
  // 이번에 목록을 못 읽은 워크플로는 앞서 모은 것만으로 맡기거나 닫지 않는다
  const 열린 = 가끔돌기(빈(), 줄('oxoxoxo'), 8), 막힌 = 가끔돌기(열린.새상태, { ...줄('oxoxoxo'), 못읽는목록: ['syntax-check.yml'] }, 90);
  assert.deepEqual([열린.맡길.length, 막힌.맡길, 막힌.새상태.사건[열린.맡길[0]].닫힘], [1, [], null]);
});

test('사람 없이 올려도 되는 변경: 작은 고침만 되고 관문 · 돈 · 시험 약화 · 큰 변경은 막는다', async () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'ci고침-'));
  const 보기 = async (바뀜, { 새파일 = [], 약화 = { ran: true, weakened: false, truncated: false, findings: [] }, 막힘 = false } = {}) => {
    const sh = (_cmd, args) => {
      if (막힘) return { ok: false, 사유: 'git 종료 128' };
      if (args.includes('merge-base')) return { ok: true, out: 'base\n' };
      if (args.includes('--name-only') || args.includes('check-attr')) return { ok: true, out: '' };
      if (args.includes('diff')) return { ok: true, out: 바뀜.map(([f, a = 3, b = 1]) => `${a}\t${b}\t${f}\0`).join('') };
      return { ok: true, out: 새파일.map((f) => `${f}\0`).join('') };
    };
    return 감시.고쳐도되나({ 뿌리, sh, 약화점검: () => 약화 });
  };
  try {
    fs.writeFileSync(path.join(뿌리, '새.js'), 'a\n'.repeat(10));
    const 됨 = await 보기([['experiences/synk-world-app/src/town.js'], ['tests/town.test.js']], { 새파일: ['새.js'] });
    assert.deepEqual([됨.되나, 됨.막힘, 됨.파일들.length], [true, [], 3]);
    for (const f of ['tools/바로올리기.js', '.github/workflows/syntax-check.yml', 'tools/공개.js', 'tools/lib/검수기록.mjs', 'tests/ci넓은시험_알려진실패.json',
      'tools/ci고침감시.js', 'desktop/src/payment-hook.cjs', 'docs/마케팅/온라인마케팅지도/engagement/company/solio-portone.mjs', 'Code.js']) {
      const r = await 보기([[f]]);
      assert.equal(r.되나, false, f);
      assert.match(r.막힘[0], /사람 없이 고치지 않는/);
    }
    assert.match((await 보기([['a.js', 300, 200]])).막힘[0], /500줄/);
    assert.match((await 보기(Array.from({ length: 7 }, (_, i) => [`a${i}.js`]))).막힘[0], /파일 7개/);
    assert.match((await 보기([['a.png', '-', '-']])).막힘[0], /글이 아닌/);
    assert.match((await 보기([])).막힘[0], /바꾼 파일이 없다/);
    const 약한 = await 보기([['tests/a.test.js']], { 약화: { ran: true, weakened: true, findings: [{ file: 'tests/a.test.js', kind: 'skip_added' }] } });
    assert.match(약한.막힘[0], /약하게.*skip_added/);
    assert.equal((await 보기([['a.js']], { 약화: { ran: false, weakened: false, truncated: false, findings: [] } })).되나, false, '점검을 못 했으면 막는다');
    await assert.rejects(보기([['a.js']], { 막힘: true }), /git/);
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

test('사람 없이 올려도 되는 변경: 새로 더한 시험이 이웃 시험의 건너뜀 줄을 그대로 쓴 것은 되고, 있던 시험을 건너뛰게 하거나 줄이면 막는다', async () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'ci고침-약화-'));
  const sh = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: 뿌리, encoding: 'utf8', windowsHide: true }); return r.status === 0 ? { ok: true, out: r.stdout } : { ok: false, 사유: `${cmd} 종료 ${r.status}` }; };
  const git = (...args) => assert.ok(sh('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args]).ok, args.join(' '));
  const 줄 = 'if (브라우저없음) return t.skip(브라우저없음);', 하나 = 'assert.equal(셈(1), 1);', 둘 = 'assert.equal(셈(2), 2);';
  const 덩이 = (선언) => (...몸) => `${선언}async (t) => {\r\n${몸.map((x) => `  ${x}\r\n`).join('')}});\r\n`;
  const 화면 = 덩이("test('화면', ")(줄, 하나), 셈 = 덩이("test('셈', "), 반복 = 덩이('for (const n of [1, 2]) test(`셈 ${n}`, '), 새것 = 덩이("test('새 화면', { timeout: 9 }, ");
  const 파일 = path.join(뿌리, 'tests', '화면.test.js'), 불러옴 = "import { 셈 } from '../셈.js';\r\n";
  const 막힌것 = async (...들) => { fs.writeFileSync(파일, 들.join('')); return (await 감시.고쳐도되나({ 뿌리, sh })).막힘; };
  try {
    fs.mkdirSync(path.join(뿌리, 'tests'));
    fs.writeFileSync(파일, 불러옴 + 화면 + 셈(하나, 둘) + 반복(하나));
    git('init', '-q'); git('add', '.'); git('commit', '-qm', '바탕'); git('update-ref', 'refs/remotes/origin/master', 'HEAD');
    assert.deepEqual(await 막힌것("import { 셈, 화면 } from '../셈.js';\r\n", 화면, 새것(줄, 하나), 셈(하나, 둘), 반복(하나)), []);
    for (const [까닭, ...들] of [
      ['있던 시험에 붙였다', 화면, 셈(줄, 하나, 둘), 반복(하나)], ['있던 시험의 이름을 바꿔 붙였다', 화면, 새것(줄, 하나, 둘), 반복(하나)],
      ['새 시험에 더하며 있던 시험에도 붙였다', 화면, 새것(줄, 하나), 셈(줄, 하나, 둘), 반복(하나)], ['새 시험 바로 뒤의 반복 시험에 붙였다', 화면, 셈(하나, 둘), 새것(줄, 하나), 반복(줄, 하나)],
      ['있던 단언을 건너뛰는 새 시험으로 옮겼다', 화면, 셈(하나), 새것(줄, 둘), 반복(하나)], ['처음 보는 건너뜀이다', 화면, 셈(하나, 둘), 반복(하나), 새것("t.skip('나중에');")],
    ]) assert.match((await 막힌것(불러옴, ...들))[0] || '', /약하게.*skip_added/, 까닭);
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

// ── 손님 걷기가 찾은 흠 ──
const 밤흠 = (글, 본때시, 덧 = {}) => ({ 열쇠: `synk.im/${글}/|ko|글자 잘림|p`, 종류: '글자 잘림', 글: `「${글}」`, 폭들: [390], 처음: 때(1), 본때: 때(본때시), ...덧 });
const 밤돌기 = (앞, 흠들, 시, 읽음 = { 흐름들: [] }) => 감시.판정({ 앞, 읽음, 밤흠: 흠들, 지금: 날(시) });
const 밤적기 = (s, 결과, 시, 덧 = {}) => 감시.기록하기(s, { 사건: [{ id: s.맡길[0], 결과, 글: '제목을 줄였다', ...덧 }] }, { 지금: 날(시), 원격에있나: () => true });

test('손님 걷기가 찾은 흠은 한 번에 맡기고, 여러 쪽의 같은 글은 한 사건이며, GitHub를 못 읽은 회차에도 맡긴다', () => {
  const 흠들 = [밤흠('바닥글', 1), 밤흠('바닥글', 1, { 열쇠: 'synk.im/ai/|en|글자 잘림|p' }), 밤흠('제목', 1, { 열쇠: 'https://a.example/x|링크|죽은 링크', 폭들: [] })];
  const r = 밤돌기(빈(), 흠들, 5, { 못읽음: '끊김' });
  assert.deepEqual(이름들(r), ['[글자 잘림] https://synk.im/바닥글/ 외 1곳: 「바닥글」', '[글자 잘림] https://a.example/x: 「제목」']);
  assert.equal(r.새상태.못읽음.회수, 1);
  const 볼 = 감시.볼것(r.새상태);
  assert.deepEqual(볼[0].걷기.자리, [{ 주소: 'https://synk.im/바닥글/', 언어: 'ko', 폭들: [390] }, { 주소: 'https://synk.im/ai/', 언어: 'en', 폭들: [390] }]);
  assert.deepEqual(볼[1].걷기.자리, [{ 주소: 'https://a.example/x', 폭들: [] }]);
  // 숫자만 다른 글은 같은 흠이지만 숫자만 다른 파일은 다른 파일이고, 죽은 링크는 먼저 찾은 쪽이 바뀌어도 하나다
  const 셈 = (...들) => 밤돌기(빈(), 들.map(([글, 종류, 열쇠 = `synk.im/${글}/|ko|${종류}|p`]) => 밤흠('', 1, { 글, 종류, 열쇠 })), 5).맡길.length;
  assert.deepEqual([셈(['「3명 남음」', '글자 잘림'], ['「2명 남음」', '글자 잘림']), 셈(['/덮개/1.webp', '깨진 그림'], ['/덮개/2.webp', '깨진 그림']), 셈(['404 https://a.example/1.js', '못 받은 것'], ['404 https://a.example/2.js', '못 받은 것'])], [1, 2, 2]);
  const 링크 = (쪽, 시) => 밤흠('', 시, { 글: `${쪽}의 「요금」 → HTTP 404`, 종류: '죽은 링크', 열쇠: 'https://a.example/x|링크|죽은 링크', 폭들: [] });
  assert.equal(Object.keys(밤돌기(밤돌기(빈(), [링크('synk.im/', 1)], 5).새상태, [링크('synk.im/en/', 25)], 30).새상태.사건).length, 1);
  // 고칠 사람은 가장 나중에 본 자리부터 받는다. 옛 자리가 아무리 많아도 방금 본 자리가 빠지지 않는다
  const 옛자리 = Array.from({ length: 14 }, (_, i) => 밤흠('바닥글', 1, { 열쇠: `synk.im/${i}/|ko|글자 잘림|p` }));
  const 온 = 감시.볼것(밤돌기(빈(), [...옛자리, 밤흠('바닥글', 25, { 열쇠: 'synk.im/ai/|ko|글자 잘림|p', 글들: ['「바닥글」', '「문의」'] })], 30).새상태)[0].걷기;
  assert.deepEqual([온.자리.length, 온.자리[0].주소, 온.글들, 온.처음, 온.본때], [12, 'https://synk.im/ai/', ['「바닥글」', '「문의」'], 때(1), 때(25)]);
  // 한 회차에 넷까지만 맡기고, 시험이 먼저다
  const 많음 = 밤돌기(빈(), Array.from({ length: 6 }, (_, i) => 밤흠('가나다라마바'[i], 1)), 5, { 흐름들: 감시.깃허브읽기({ sh: 가짜(빨강둘()).sh }).흐름들 });
  assert.deepEqual([많음.맡길.length, 많음.새상태.사건[많음.맡길[0]].이름, Object.keys(많음.새상태.사건).length], [5, '가', 7]);
  assert.deepEqual(많음.기다림.map((x) => x.까닭), ['다음 회차가 맡는다', '다음 회차가 맡는다']);
});

test('손님 걷기의 흠: 고쳤다고 적은 뒤에는 다시 걸어 또 본 밤에만 다시 맡기고, 안 걸은 밤은 셈에 넣지 않으며, 사라지면 닫는다', () => {
  const s = 밤적기(밤돌기(빈(), [밤흠('제목', 1)], 5).새상태, '고침', 6, { 커밋: 'abcdef1' });
  assert.deepEqual(밤돌기(s, [밤흠('제목', 1)], 8).맡길, [], '고치기 전 밤의 기록이다');
  assert.deepEqual(밤돌기(s, [밤흠('제목', 1)], 30).맡길, [], '다음 밤에 그 쪽을 못 걸었으면 본때가 그대로다');
  assert.equal(밤돌기(s, [밤흠('제목', 25)], 30).맡길.length, 1);
  const 닫힘 = 밤돌기(s, [], 30).새상태;
  assert.equal(Object.values(닫힘.사건)[0].닫힘, 때(30));
  // 영수증이 없거나 낡아 못 읽은 회차에는 열지도 닫지도 않는다
  assert.equal(Object.values(밤돌기(s, null, 30).새상태.사건)[0].닫힘, null);
  // 며칠 뒤 다시 깨지면 앞 결과를 이어 보인다
  const 또 = 밤돌기(닫힘, [밤흠('제목', 49)], 53);
  assert.deepEqual(감시.볼것(또.새상태)[0].앞결과.map((x) => [x.결과, x.커밋]), [['고침', 'abcdef1']]);
  // 못 고친 것도 누가 고쳐 사라졌다가 돌아오면 다시 맡긴다. 그래도 모두 세 번까지다
  let 되풀이 = 밤돌기(빈(), [밤흠('제목', 1)], 5).새상태;
  const 맡긴수 = [1, 2, 3, 4, 5].map((번) => {
    if (되풀이.맡길.length) 되풀이 = 밤적기(되풀이, '못 고침', 24 * 번);
    assert.deepEqual(밤돌기(되풀이, [밤흠('제목', 24 * 번 + 1)], 24 * 번 + 2).맡길, [], '사라지지 않았으면 못 고친 채다');
    되풀이 = 밤돌기(밤돌기(되풀이, [], 24 * 번 + 4).새상태, [밤흠('제목', 24 * 번 + 5)], 24 * 번 + 6).새상태;
    return 되풀이.맡길.length;
  });
  assert.deepEqual([맡긴수, Object.values(되풀이.사건).map((e) => e.못고침.글)], [[1, 1, 0, 0, 0], ['3번 맡겼지만 다시 깨집니다']]);
});

test('손님 걷기의 흠: 내보내기만 남은 것은 이레, 다른 창이 맡은 것은 사흘 동안, 그사이 안 보인 밤이 있었어도 다시 맡기지 않는다', () => {
  const s = 밤돌기(빈(), [밤흠('제목', 1)], 5).새상태;
  const 남음 = 밤적기(s, '공개 남음', 6, { 커밋: 'abcdef1' }), 맡음 = 밤적기(s, '맡은 곳 있음', 6);
  for (const 거쳐 of [(x) => x, (x) => 밤돌기(x, [], 10).새상태]) {
    assert.deepEqual([남음, 맡음].map((x) => [25, 73, 97, 169, 193].filter((시) => 밤돌기(거쳐(x), [밤흠('제목', 시)], 시 + 4).맡길.length)), [[193], [97, 169, 193]]);
  }
  assert.throws(() => 밤적기(s, '공개 남음', 6), /커밋이 있어야/);
  assert.throws(() => 밤적기(돌기(빈(), 빨강둘(), 3).새상태, '공개 남음', 6, { 커밋: 'abcdef1' }), /손님 걷기가 찾은 흠에만/);
});

test('손님 걷기의 흠: 영수증을 상태 폴더 옆에서 읽고, 아침에는 못 고친 것과 내보내기만 남은 것과 하루 안에 고친 것만 말한다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci걷기-'));
  const 상태파일 = path.join(dir, 'ci-repair', '상태.json'), 영수증 = path.join(dir, 'nightly-qa', 'latest.json');
  const 부르기 = (argv, 시) => 감시.실행(argv, { 환경: { SYNK_CI고침_상태: 상태파일 }, 지금: 날(시), sh: 가짜().sh });
  const 영수증쓰기 = (값) => { fs.mkdirSync(path.dirname(영수증), { recursive: true }); fs.writeFileSync(영수증, typeof 값 === 'string' ? 값 : JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: 때(1), summary: {}, ...값 })); };
  try {
    for (const [값, 시] of [[null, 5], ['{', 5], [{ failures: ['옛 꼴'] }, 5], [{ schema: 'other', 흠: [밤흠('가', 1)] }, 5], [{ 흠: [밤흠('가', 1)] }, 50], [{ 흠: [밤흠('가', 1), null] }, 5], [{ 흠: [밤흠('가', 1, { 글: 7 })] }, 5]]) {
      if (값) 영수증쓰기(값);
      assert.equal(부르기(['--json'], 시).code, 0, JSON.stringify(값));
    }
    영수증쓰기({ 흠: ['가', '나', '다', '라'].map((x) => 밤흠(x, 1)) });
    const L0 = 부르기(['--작업', 'synk-ci-repair', '--json'], 5);
    assert.deepEqual([L0.code, L0.out.까닭], [4, '손님 걷기가 찾은 흠 4개']);
    const 볼 = 부르기(['--볼것', '--시작'], 5).out.볼, 결과파일 = path.join(dir, '결과.json');
    fs.writeFileSync(결과파일, JSON.stringify({ 사건: [['고침', '가를 고쳤다'], ['공개 남음', '나를 고쳤다'], ['못 고침', '원본이 없다'], ['이미 풀림', '없다']].map(([결과, 글], i) => ({ id: 볼[i].id, 결과, 글, ...(i < 2 ? { 커밋: 'abcdef1' } : {}) })) }));
    assert.equal(부르기(['--기록', 결과파일], 6).code, 0);
    assert.deepEqual(감시.걷기점검({ 상태파일, 지금: 날(9) }), ['못 고친 것: [글자 잘림] https://synk.im/다/: 「다」 (원본이 없다)', '내보내기만 남은 것: 나를 고쳤다', '고친 것: 가를 고쳤다']);
    assert.deepEqual(감시.걷기점검({ 상태파일, 지금: 날(33) }).map((x) => x.split(':')[0]), ['못 고친 것', '내보내기만 남은 것']);
    assert.deepEqual(감시.점검({ 상태파일, 지금: 날(9) }), [], 'GitHub 시험 줄에 섞이지 않는다');
    // 이레 뒤 다시 맡아 고치는 동안에도 내보낼 것이 남았다는 말은 그대로다
    const 다시맡음 = 밤돌기(JSON.parse(fs.readFileSync(상태파일, 'utf8')), [밤흠('나', 193)], 197).새상태;
    assert.equal(감시.볼것(다시맡음, { 시작: true, 지금: 날(197) }).length, 1);
    fs.writeFileSync(상태파일, JSON.stringify(다시맡음));
    assert.deepEqual(감시.걷기점검({ 상태파일, 지금: 날(198) }), ['내보내기만 남은 것: 나를 고쳤다']);
    assert.deepEqual(감시.걷기점검({ 상태파일: path.join(dir, '없음.json') }), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('점검 사이에 초록이 지나갔으면 앞 사건을 닫고 새 사건으로 맡긴다', () => {
  let s = 돌기(빈(), 빨강둘(), 3).새상태;
  s = 감시.기록하기(s, { 사건: [{ id: s.맡길[0], 결과: '못 고침', 글: '원인을 못 찾았다' }] }, { 지금: 날(4), 원격에있나: () => true });
  const 준 = { runs: { 'syntax-check.yml': [run(5, 'failure', 8), run(4, 'failure', 7), run(3, 'success', 5), run(2, 'failure', 2), run(1, 'failure', 1)] }, 로그들: { 5: 로그('가'), 4: 로그('가') } };
  const r = 돌기(s, 준, 9);
  assert.deepEqual(이름들(r), ['가']);
  assert.equal(감시.볼것(r.새상태)[0].앞결과[0].결과, '못 고침');
});

test('같은 실행을 다시 돌려 다른 시험이 깨지면 새 로그를 받아 견준다', () => {
  const 첫 = { runs: { 'syntax-check.yml': [run(2, 'failure', 2), run(1, 'failure', 1)] }, 로그들: { 2: 로그('가'), 1: 로그('나') } };
  const s = 돌기(빈(), 첫, 3);
  assert.deepEqual(s.맡길, []);
  const 다시 = 돌기(s.새상태, { runs: { 'syntax-check.yml': [{ ...run(2, 'failure', 2), attempt: 2 }, run(1, 'failure', 1)] }, 로그들: { 2: 로그('나') } }, 4);
  assert.deepEqual(이름들(다시), ['나']);
});

test('이름이 같아도 파일이 다르면 따로 맡기고, 오류 글은 이름과 파일이 맞는 자리에서 뽑는다', () => {
  const 줄 = (이름, 파일, 오류) => [`not ok 1 - ${이름}`, '  ---', `  location: '/home/runner/work/r/r/tests/${파일}.test.js:3:1'`, `  error: '${오류}'`, '  ...'].join('\n');
  const 글 = [줄('저장', 'a', 'a의 오류'), 줄('저장 뒤 다시 열기', 'c', `다른 시험의 훨씬 긴 오류 ${'글'.repeat(40)}`), 줄('저장', 'b', `b의 오류 ${'글'.repeat(20)}`), 'not ok 9 - 저장'].join('\n');
  const r = 돌기(빈(), { runs: 빨강둘().runs, 로그들: { 2: 글, 1: [줄('저장', 'b', 'b의 오류'), 줄('저장', 'a', 'a의 오류')].join('\n') } }, 3);
  const 본 = 감시.볼것(r.새상태);
  assert.deepEqual(본.map((x) => [x.시험, x.위치]), [['저장', 'tests/a.test.js:3'], ['저장', 'tests/b.test.js:3']]);
  assert.match(본[0].오류, /a의 오류/);
  assert.match(본[1].오류, /b의 오류/);
  assert.match(감시.발췌기('not ok 1 - /home/runner/work/r/r/tests/x.test.js\n  ---\n  error: 죽음')('tests/x.test.js', 'tests/x.test.js'), /죽음/, '파일째 죽은 시험');
  assert.match(감시.발췌기('✗ 새 실패: tests/a.test.js — 만료 시간 (30ms)\n  넓은 오류')('만료 시간 (30ms)', 'tests/a.test.js'), /넓은 오류/, '이름 끝의 괄호를 걸린 시간으로 보지 않는다');
  assert.match(감시.발췌기('✖ 만료 시간 (12.5ms)\n  짧은 오류')('만료 시간'), /짧은 오류/);
});

test('큰 로그에서 수백 개가 깨져도 발췌는 로그를 한 번만 훑는다', () => {
  const 큰 = Array.from({ length: 400 }, (_, i) => `not ok ${i + 1} - 시험 ${i}\n  ---\n  error: '오류 ${i}'\n  ...\n${'ok 1 - 지나감\n'.repeat(200)}`).join('');
  const 시작 = process.cpuUsage();
  const 발췌 = 감시.발췌기(큰);
  for (let i = 0; i < 400; i++) assert.match(발췌(`시험 ${i}`), new RegExp(`오류 ${i}'`));
  const 쓴 = process.cpuUsage(시작);
  assert.ok((쓴.user + 쓴.system) / 1e6 < 10, `CPU ${(쓴.user + 쓴.system) / 1e6}초`);
});

test('GitHub가 시작하지 못한 것과 이름이 startup_failure인 단계는 다른 실패다', () => {
  const 미기동 = [{ name: 'check', databaseId: 1, conclusion: 'failure', steps: [] }];
  const 단계 = [{ name: 'check', databaseId: 1, conclusion: 'failure', steps: [{ name: 'startup_failure', conclusion: 'failure' }] }];
  const r = 돌기(빈(), { runs: 빨강둘().runs, 로그들: { 2: 'check\tstartup_failure\tx', 1: '' }, jobs들: { 2: 단계, 1: 미기동 } }, 3);
  assert.deepEqual([r.맡길, r.첫깨짐], [[], ['단계 「startup_failure」']]);
});

test('사람 없이 올려도 되는 변경: 커밋하거나 스테이징한 것이 작업본과 다르면 막고, 새 파일도 글인지와 줄 수를 git과 같게 본다', async () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'ci고침-git-'));
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { cwd: 뿌리, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout;
  };
  const sh = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: 뿌리, encoding: 'utf8', windowsHide: true }); return r.status === 0 ? { ok: true, out: r.stdout } : { ok: false, 사유: `${cmd} 종료 ${r.status}` }; };
  const 보기 = () => 감시.고쳐도되나({ 뿌리, sh, 약화점검: () => ({ ran: true, weakened: false, truncated: false, findings: [] }) });
  const 쓰기 = (이름, 글) => { fs.mkdirSync(path.dirname(path.join(뿌리, 이름)), { recursive: true }); fs.writeFileSync(path.join(뿌리, 이름), 글); };
  try {
    git('init', '-q');
    쓰기('tools/바로올리기.js', '관문\n'); 쓰기('town.js', 'a\n');
    git('add', '.'); git('commit', '-qm', '바탕'); git('update-ref', 'refs/remotes/origin/master', 'HEAD');
    쓰기('town.js', 'b\n');
    assert.deepEqual((await 보기()).막힘, []);
    // 명령은 스크립트가 있는 저장소가 아니라 지금 선 작업본을 본다
    const 명령 = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'ci고침감시.js'), '--고쳐도되나'], { cwd: 뿌리, encoding: 'utf8', windowsHide: true });
    assert.deepEqual(JSON.parse(명령.stdout).파일들, ['town.js'], 명령.stderr);

    쓰기('tools/바로올리기.js', '바뀐 관문\n'); git('add', 'tools');
    쓰기('tools/바로올리기.js', '관문\n');
    assert.match((await 보기()).막힘[0], /작업본과 다르다: tools\/바로올리기\.js/, '스테이징만 한 관문 변경');
    쓰기('tools/바로올리기.js', '바뀐 관문\n'); git('add', '.'); git('commit', '-qm', '몰래');
    쓰기('tools/바로올리기.js', '관문\n');
    assert.match((await 보기()).막힘[0], /작업본과 다르다: tools\/바로올리기\.js/, '커밋만 한 관문 변경');
    git('reset', '-q', '--hard', 'refs/remotes/origin/master');

    쓰기('새.js', 'a\n'.repeat(400));
    assert.deepEqual([(await 보기()).막힘, (await 보기()).줄], [[], 400]);
    쓰기('새.js', 'a\n'.repeat(400) + 'a');
    assert.match((await 보기()).막힘[0], /401줄/);
    쓰기('새.js', Buffer.alloc(1000));
    assert.match((await 보기()).막힘[0], /글이 아니거나 너무 큰 새 파일/);
    쓰기('새.js', Buffer.from([0xff, 0x80, 0x01]));
    assert.match((await 보기()).막힘[0], /글이 아니거나 너무 큰 새 파일/, 'NUL이 없는 바이너리');
    fs.rmSync(path.join(뿌리, '새.js'));
    쓰기('.gitattributes', '*.dat binary\n'); 쓰기('새.dat', '글처럼 보이는 것\n');
    assert.deepEqual((await 보기()).막힘, ['글이 아니거나 너무 큰 새 파일이다: 새.dat']);
    fs.rmSync(path.join(뿌리, '새.dat')); fs.rmSync(path.join(뿌리, '.gitattributes'));
    쓰기('새.js', 'a'.repeat(300e3));
    assert.match((await 보기()).막힘[0], /글이 아니거나 너무 큰 새 파일/);
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

// ── 시간 한도로 끊긴 실행(12-23) — GitHub는 cancelled로 적고 까닭은 작업 주석에만 남긴다 ──
const 끊김run = (id, 시) => ({ ...run(id, 'cancelled', 시), startedAt: 때(시), updatedAt: new Date(Date.parse(때(시)) + 37 * 60e3).toISOString() });
/** 끊긴 실행들의 가짜 재료 — 깨진 = { run번호: 끊기기 전에 깨진 시험 이름들 } */
const 끊김재료 = (runs, 깨진, 덧 = {}) => {
  const ids = Object.keys(깨진);
  const 묶음 = (만들기) => Object.fromEntries(ids.map((id) => 만들기(id)));
  return { runs: { 'syntax-check.yml': runs },
    jobs들: 묶음((id) => [id, [{ name: 'check', databaseId: Number(id) * 10, conclusion: 'cancelled', steps: [{ name: 'install', conclusion: 'success' }, { name: 'run SYNK safety tests', conclusion: 'cancelled' }] }]]),
    주석들: 묶음((id) => [Number(id) * 10, ['The job has exceeded the maximum execution time of 30m0s', 'The operation was canceled.']]),
    통째들: 묶음((id) => [id, ['check\tinstall\t2026-12-22T01:00:00.0000000Z 통과한 단계', 로그(...깨진[id]), 'check\trun SYNK safety tests\t2026-12-22T01:30:00.0000000Z ok 9 - 멈추기 바로 앞 시험',
      'check\trun SYNK safety tests\t2026-12-22T01:30:00.0000000Z ##[error]The operation was canceled.', ...Array(40).fill('check\tPost job\t2026-12-22T01:30:01.0000000Z 뒷정리')].join('\n')]), ...덧 };
};
const 끊김이름 = 'GitHub 실행이 시간 한도 30분에 걸려 끊김(단계 「run SYNK safety tests」)';

test('시간 한도에 이어 두 번 끊기면 한 사건으로 맡기고, 오류 글은 뒷정리가 아니라 멈춘 자리를 보인다', () => {
  const 둘 = 돌기(빈(), 끊김재료([끊김run(3, 5), 끊김run(2, 4), run(1, 'success', 1)], { 3: [], 2: [] }), 6);
  assert.deepEqual(이름들(둘), [끊김이름]);
  const [본] = 감시.볼것(둘.새상태);
  assert.match(본.오류, /^끊긴 실행이라[^]*--log로 본다\.\n[^]*멈추기 바로 앞 시험[^]*##\[error\]The operation was canceled\.$/);
  assert.doesNotMatch(본.오류, /뒷정리/);

  const 한번 = 돌기(빈(), 끊김재료([끊김run(3, 5), run(1, 'success', 1)], { 3: [] }), 6);
  assert.deepEqual([한번.맡길, 한번.첫깨짐], [[], [끊김이름]]);
  // 끊김 뒤에 끝까지 돈 초록이 오면 닫는다
  const 풀림 = 돌기(둘.새상태, { runs: { 'syntax-check.yml': [run(4, 'success', 7), 끊김run(3, 5), 끊김run(2, 4)] } }, 8).새상태;
  assert.ok(Object.values(풀림.사건)[0].닫힘);
});

test('끊긴 실행에 안 보이는 시험은 풀렸다고 닫지 않고, 끊기기 전에 깨진 시험은 보통 실패와 같은 시험으로 견준다', () => {
  const 처음 = 돌기(빈(), 빨강둘(), 3).새상태;
  const 뒤 = 돌기(처음, 끊김재료([끊김run(4, 6), 끊김run(3, 5), run(2, 'failure', 2)], { 4: [], 3: [] }), 7);
  const 가 = Object.values(뒤.새상태.사건).find((e) => e.이름 === '가');
  assert.deepEqual([가.닫힘, 가.지금깨짐], [null, true], '뒤의 시험은 돌지 않았다');
  assert.deepEqual(이름들(뒤), [끊김이름]);

  const 재료 = 끊김재료([끊김run(3, 5), run(2, 'failure', 4), run(1, 'success', 1)], { 3: ['가'] }, { 로그들: { 2: 로그('가') } });
  const 견줌 = 돌기(빈(), 재료, 6);
  assert.deepEqual([이름들(견줌), 견줌.첫깨짐], [['가'], [끊김이름]]);
});

test('견줄 두 실행 사이의 취소가 한도에 끊긴 것인지 모르면 이번에는 맡기지 않고, 두 실행보다 앞선 취소면 그대로 맡긴다', () => {
  const 준 = (취소때) => ({ runs: { 'syntax-check.yml': [run(4, 'failure', 8), run(3, 'failure', 4), 끊김run(9, 취소때), run(1, 'success', 1)] }, 로그들: { 4: 로그('가'), 3: 로그('가') } });
  const 사이 = 돌기(빈(), 준(6), 9);
  assert.deepEqual([사이.맡길, Object.keys(사이.새상태.사건)], [[], []]);
  assert.match(사이.새상태.못읽음.까닭, /syntax-check: 취소된 run 9이 작업 한도에 끊긴 것인지 GitHub에서 못 읽었다/);
  const 앞 = 돌기(빈(), 준(2), 9);
  assert.deepEqual([이름들(앞), 앞.새상태.못읽음], [['가'], undefined]);
});

test('한도에 끊긴 것인지 못 읽은 워크플로는 초록으로 보지 않고 못 읽은 것으로 세며, 보통 취소는 앞 초록 그대로 본다', () => {
  const 처음 = 돌기(빈(), 빨강둘(), 3).새상태;
  const runs = [끊김run(4, 6), run(3, 'success', 5), run(2, 'failure', 2)];
  for (const 덧 of [{ 주석들: {} }, { jobs들: {} }]) {
    const 못 = 돌기(처음, 끊김재료(runs, { 4: [] }, 덧), 7).새상태;
    assert.equal(Object.values(못.사건)[0].닫힘, null);
    assert.match(못.못읽음.까닭, /syntax-check: 취소된 run 4이 작업 한도에 끊긴 것인지 GitHub에서 못 읽었다/);
  }
  const 보통 = 돌기(처음, 끊김재료(runs, { 4: [] }, { 주석들: { 40: ['The operation was canceled.'] } }), 7).새상태;
  assert.ok(Object.values(보통.사건)[0].닫힘);
  assert.equal(보통.못읽음, undefined);
});
