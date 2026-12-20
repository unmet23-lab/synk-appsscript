'use strict';
// 공개 도구(tools/공개.js)가 사라진 Pages 배포(11-10)를 다시 거는 길이다. 연달아 유실될 때 두는 15분 간격을 본다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 속, 글, 새공개본, 가짜gh, 실행 } = require('./lib/공개판.cjs');
const { 페이지작업, 배포로그, 유실옵션 } = require('./lib/공개유실판.cjs');

test('Pages 유실(11-10 · 11-11): 다시 건 빈 커밋의 배포도 나가지 않으면 그 호출은 더 걸지 않고(한 번 부를 때 한 번), 이어서 부른 확인이 그 유실이 끝난 뒤 15분을 채우고 한 번 더 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  // 11-10 밤과 같은 꼴: 내 커밋은 빈칸 → 바로 건 빈 커밋은 멈춤(23:11:30 KST에 끝남) → 15분 뒤 그 위에 한 번 더 건 것이 나간다
  const 뒤커밋 = () => 공.og('rev-list', '--reverse', `${커밋}..main`).toString().trim().split('\n').filter(Boolean);
  const 페이지 = () => {
    const [빈1, 빈2] = 뒤커밋();
    return [실행(71, 커밋, 'completed', 'failure'),
      ...(빈1 ? [실행(72, 빈1, 'completed', 'failure', 1, '2026-11-10T14:00:00Z')] : []),
      ...(빈2 ? [실행(73, 빈2, 'completed', 'success', 1, '2026-11-10T14:27:00Z')] : [])];
  };
  const 작업 = (id) => 페이지작업(id, 'failure').map((j) => (id === 72 && j.name === 'deploy' ? { ...j, completed_at: '2026-11-10T14:11:30Z' } : j));
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(뒤커밋().length > 1 ? '새\n' : '옛\n'), 머리: '' });
  const gh = 가짜gh(() => [], { 페이지, 작업, 로그: { 711: 배포로그.빈칸, 721: 배포로그.멈춤 } });
  const 잔 = [];
  let 시계 = Date.parse('2026-11-10T14:12:00Z');
  const 가짜시계 = { _지금: () => 시계, _잠깐: async (ms) => { 잔.push(ms); 시계 += ms; } };

  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, ...가짜시계 })));
  assert.equal(r.결과, '확인 덜 됨');
  assert.equal(뒤커밋().length, 1, '빈 커밋은 하나뿐');
  const [빈1] = 뒤커밋();
  assert.deepEqual(잔, [], '첫 유실은 기다리지 않고 건다');
  assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 ? s.다시걸기.결과 : null, Boolean(s.더안함)]),
    [['대조 전', '빈칸', 71, '올림', false], ['다시 건 뒤', '멈춤', 72, null, true]]);
  assert.match(속.확인결과글(r), new RegExp('다시 건 배포도 나가지 않았다 — 한 번 부를 때 한 번만 건다\\. 이어서 다시 부르면 도구가 이 유실이 끝난 뒤 15분을 채우고 한 번 더 건다'
    + `\\(그사이 다른 공개가 올라가면 그 커밋의 배포를 본다\\): node tools/공개\\.js 확인 ${커밋.slice(0, 7)}`));
  // --유실간격 0으로 돌린 호출의 안내는 「바로」다
  assert.match(속.배포살핌글({ 커밋, 유실간격분: 0, 기록: [{ 꼴: '빈칸', 커밋: 빈1, 실행: 72, 더안함: true }] }).join('\n'), /이어서 다시 부르면 바로 한 번 더 건다/);

  // 안내대로 이어서 부른다(같은 커밋) — 머리가 「Pages 다시 걸기」 빈 커밋이라 연달아 유실: 멈춤이 끝난 14:11:30Z + 15분 = 14:26:30Z까지 기다린다
  const r2 = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, ...가짜시계 })));
  assert.equal(r2.결과, '확인함', JSON.stringify(r2.배포));
  assert.deepEqual(잔, [870000], '지금(14:12:00Z)부터 14:26:30Z까지 870초 한 번');
  assert.equal(뒤커밋().length, 2, '빈 커밋이 하나 더');
  const 빈2 = 공.머리();
  assert.equal(공.og('rev-parse', `${빈2}^`).toString().trim(), 빈1, '둘째 빈 커밋은 첫 빈 커밋 위에');
  assert.equal(공.og('log', '-1', '--format=%s', 빈2).toString().trim(), `Pages 다시 걸기 — ${빈1.slice(0, 7)} 배포 멈춤`);
  assert.deepEqual(r2.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]),
    [['대조 전', '멈춤', 72, '올림', { 까지: '2026-11-10T14:26:30.000Z', 초: 870, 분: 15 }]]);
  assert.equal(r2.배포.다시건커밋, 빈2);
  assert.equal(r2.대조.통과, true);
  const 글줄 = 속.확인결과글(r2);
  assert.match(글줄, /Pages 실행 72\([0-9a-f]{7}\) 배포 멈춤 —[^\n]*\n  연달아 유실\(다시 건 배포까지 나가지 않았다\) — 바로 걸지 않고 이 유실이 끝난 뒤 15분이 되는 11-10 23:26 KST까지 870초 기다렸다\n  빈 커밋 [0-9a-f]{7}「Pages 다시 걸기 — [0-9a-f]{7} 배포 멈춤」/);
  assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0, '어느 호출도 실행을 다시 돌리지 않는다');
});

test('Pages 유실(11-11): 연달아 유실의 간격은 그 유실이 끝난 때부터 잰다 — 이미 지났으면 바로, 끝난 때를 모르거나 시계가 어긋나면 간격만큼만, --유실간격 0이면 바로', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  // 앞 호출(또는 다른 세션)이 건 빈 커밋이 머리 — 그 배포도 빈칸으로 사라졌다. 경우마다 도구가 건 빈 커밋이 다음 경우의 머리가 된다
  공.올림({}, [], `Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실`);
  const 지금 = Date.parse('2026-11-10T14:12:00Z');
  const 분 = 60 * 1000;
  const 경우 = [
    // [이름, deploy 작업이 끝난 때, --유실간격(분), 기다린 ms(null = 안 기다림)]
    ['끝난 지 30초', '2026-11-10T14:11:30Z', undefined, 14.5 * 분],
    ['끝난 지 20분(간격이 이미 지남)', '2026-11-10T13:52:00Z', undefined, null],
    ['끝난 때 모름', null, undefined, 15 * 분],
    ['끝난 때가 앞날(시계 어긋남)', '2026-11-10T14:30:00Z', undefined, 15 * 분],
    ['--유실간격 5', '2026-11-10T14:11:30Z', 5, 4.5 * 분],
    ['--유실간격 0', '2026-11-10T14:11:30Z', 0, null],
  ];
  let 번호 = 70;
  for (const [이름, 끝난때, 유실간격, 기다린] of 경우) {
    const 위 = 공.머리();
    const 이실행 = ++번호;
    const 잔 = [];
    let 시계 = 지금;
    const gh = 가짜gh(() => [], {
      페이지: () => [실행(이실행, 위, 'completed', 'failure')],
      작업: () => 페이지작업(이실행, 'failure').map((j) => (끝난때 && j.name === 'deploy' ? { ...j, completed_at: 끝난때 } : j)),
      로그: { [이실행 * 10 + 1]: 배포로그.빈칸 } });
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(공.머리() === 위 ? '옛\n' : '새\n'), 머리: '' });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, 유실간격, _지금: () => 시계, _잠깐: async (ms) => { 잔.push(ms); 시계 += ms; } })));
    assert.equal(r.결과, '확인함', `${이름}: ${JSON.stringify(r.배포)}`);
    assert.deepEqual(잔, 기다린 == null ? [] : [기다린], 이름);
    const 빈 = 공.머리();
    assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), 위, `${이름}: 사라진 배포의 커밋 위에 빈 커밋 하나`);
    assert.equal(공.og('log', '-1', '--format=%s', 빈).toString().trim(), `Pages 다시 걸기 — ${위.slice(0, 7)} 배포 유실`, 이름);
    const 간격분 = 유실간격 == null ? 15 : 유실간격;
    assert.equal(r.배포.유실간격분, 간격분, 이름);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]),
      [['대조 전', '빈칸', 이실행, '올림', 기다린 == null ? undefined : { 까지: new Date(지금 + 기다린).toISOString(), 초: 기다린 / 1000, 분: 간격분 }]], 이름);
    assert.equal(/연달아 유실/.test(속.확인결과글(r)), 기다린 != null, `${이름}: 기다렸을 때만 그 줄을 적는다`);
  }
});
