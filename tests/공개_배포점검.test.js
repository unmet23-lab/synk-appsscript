'use strict';
// 공개 도구(tools/공개.js)가 공개 저장소의 배포 점검 실행을 기다리고 판정하는 길이다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 원도구, 도구, 속, 글, 새공개본, 공개서버, 가짜gh, 실행 } = require('./lib/공개판.cjs');

test('배포 점검: 앞 회차가 끝나도 내 변경을 포함한 대기 회차의 결과까지 기다리며 지정한 짧은 기한은 지킨다', async t => {
  const 앞 = 'a'.repeat(40), 내 = 'b'.repeat(40), 뒤 = 'c'.repeat(40);
  const git = { 돌리기: args => ({ status: args[0] === 'cat-file' || args.at(-1) === 뒤 ? 0 : 1 }) };
  let 시각 = Date.now();
  t.mock.method(Date, 'now', () => 시각);
  const 목록 = n => {
    시각 += 30 * 60 * 1000;
    return [
      실행(3, 뒤, n < 2 ? 'pending' : n === 2 ? 'in_progress' : 'completed', n < 3 ? '' : 'success', 1, '2026-10-19T00:02:00Z'),
      실행(2, 내, 'completed', 'cancelled', 1, '2026-10-19T00:01:00Z'),
      실행(1, 앞, n < 2 ? 'in_progress' : 'completed', n < 2 ? '' : 'success'),
    ];
  };
  const 대기 = 원도구._시험.점검기다리기;
  const 결과 = await 대기(git, 내, { gh: 가짜gh(목록), 간격ms: 1 });
  assert.deepEqual([결과.결과, 결과.실행, 결과.뒤커밋], ['통과', 3, true]);
  const 짧게 = await 대기(git, 내, { gh: 가짜gh(목록), 간격ms: 1, 기다림ms: 1000 });
  assert.deepEqual([짧게.결과, 짧게.실행], ['기다림 끝', 3]);
});

test('배포 점검: 취소된 내 실행은 뒤 커밋 실행으로, 실패는 바이트가 같을 때 한 번만 다시 돌린다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 내커밋 = 공.올림({ 'a.txt': '2\n' }, [], '내 공개');
  const 뒤커밋 = 공.올림({ 'b.txt': 'b\n' }, [], '뒤 공개');
  const 서버 = await 공개서버(t);
  서버.파일.set('a.txt', 글('2\n'));
  // 첫 응답: 내 실행만 취소된 채 보이고 뒤 실행은 아직 없다 — 실패가 아니라 기다릴 때다
  const 취소 = 가짜gh((n) => (n === 1 ? [실행(1, 내커밋, 'completed', 'cancelled')]
    : n === 2 ? [실행(1, 내커밋, 'completed', 'cancelled'), 실행(2, 뒤커밋, 'in_progress', '', 1, '2026-10-19T00:01:00Z')]
      : [실행(1, 내커밋, 'completed', 'cancelled'), 실행(2, 뒤커밋, 'completed', 'success', 1, '2026-10-19T00:01:00Z')]));
  const a = await 도구.확인(공.옵션({ 커밋: 내커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.05, 점검안함: false, gh: 취소 }));
  assert.equal(a.점검.결과, '통과');
  assert.equal(a.점검.실행, 2);
  assert.equal(a.점검.뒤커밋, true);

  const 다시 = 가짜gh((n) => (n === 1 ? [실행(5, 내커밋, 'completed', 'failure', 1)]
    : n === 2 ? [실행(5, 내커밋, 'completed', 'failure', 1)] // 다시 돌린 직전: 아직 옛 시도가 보인다
      : n === 3 ? [실행(5, 내커밋, 'in_progress', '', 2)]
        : [실행(5, 내커밋, 'completed', 'success', 2)]));
  const b = await 도구.확인(공.옵션({ 커밋: 내커밋, 주소: 서버.주소, 기다림: 0.01, 점검기다림: 0.2, 간격: 0.05, 점검안함: false, 재실행: true, gh: 다시 }));
  assert.equal(b.점검.결과, '통과', JSON.stringify(b.점검));
  assert.equal(b.점검.재실행, 5);
  assert.equal(다시.부름.filter((x) => x.startsWith('run rerun')).length, 1);

  const 실패 = 가짜gh(() => [실행(9, 내커밋, 'completed', 'failure', 1)]);
  const c = await 도구.확인(공.옵션({ 커밋: 내커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.05, 점검안함: false, gh: 실패 }));
  assert.equal(c.결과, '확인 덜 됨');
  assert.equal(c.점검.결과, '실패');
  assert.deepEqual(c.점검.실패단계, ['점검']);
  assert.equal(실패.부름.filter((x) => x.startsWith('run rerun')).length, 0, '--재실행 없이는 다시 돌리지 않는다');
});

test('배포 점검: 실행이 안 보이면 못 찾음, 안 끝나면 기다림 끝, gh가 안 되면 못 찾음 · rerun이 실패해도 push 결과는 남는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 커밋 = 공.올림({ 'a.txt': '2\n' });
  const 서버 = await 공개서버(t);
  서버.파일.set('a.txt', 글('2\n'));
  const 짧게 = { 커밋, 주소: 서버.주소, 기다림: 0.01, 점검기다림: 0.005, 간격: 0.05, 점검안함: false };
  const a = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => []) }));
  assert.equal(a.점검.결과, '못 찾음');
  const b = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => [실행(3, 커밋, 'in_progress', '', 1)]) }));
  assert.equal(b.점검.결과, '기다림 끝');
  const c = await 도구.확인(공.옵션({ ...짧게, gh: () => { throw Object.assign(new Error('x'), { 이유: 'gh 인증 없음' }); } }));
  assert.equal(c.점검.결과, '못 찾음');
  assert.match(c.점검.이유, /gh 인증 없음/);

  const 로컬 = 공.로컬('빌드', { 'a.txt': '3\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  서버.파일.set('a.txt', 글('3\n'));
  const gh = 가짜gh(() => [실행(8, 공.머리(), 'completed', 'failure', 1)], { 다시실패: true });
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'x', ...짧게, 커밋: undefined, 재실행: true, gh }));
  assert.equal(r.결과, '올림·확인 덜 됨');
  assert.equal(공.머리(), r.커밋, 'push는 됐고 커밋이 결과에 남는다');
  assert.equal(r.확인.점검.결과, '실패');
  assert.match(r.확인.점검.재실행오류, /권한 없음/);

  // 확인 자체가 오류로 끝나도(망이 끊김) push 결과와 커밋은 남는다
  const 로컬2 = 공.로컬('빌드2', { 'a.txt': '4\n' });
  const 미리2 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['a.txt'] }));
  const 끊김 = await 도구.올리기(공.옵션({
    원본: 로컬2, 항목: ['a.txt'], 실행: true, 계획: 미리2.계획, 메시지: 'x', 점검안함: true,
    받기: () => { throw new Error('망 끊김'); },
  }));
  assert.equal(끊김.결과, '올림·확인 덜 됨');
  assert.equal(공.머리(), 끊김.커밋);
  assert.match(끊김.확인.오류, /망 끊김/);
  assert.match(속.올리기글(끊김, []), /확인 중 오류\(push는 됐다\): 망 끊김/);
});
