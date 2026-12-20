'use strict';
// 공개 도구(tools/공개.js)가 사라진 Pages 배포(11-10)를 다시 거는 길이다. 걸지 않는 꼴(겹침, 취소)과, 기다리는 사이 Pages가 바뀐 때, 손으로 다시 돌린 시도를 본다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 속, 글, 새공개본, 가짜gh, 실행 } = require('./lib/공개판.cjs');
const { 페이지작업, 배포로그, 옛판, 유실옵션 } = require('./lib/공개유실판.cjs');

test('Pages 유실(11-10 · 11-11): 겹침 · 러너 줄 · 취소에는 빈 커밋을 걸지 않고 알리기만 한다 — 실행을 다시 돌리지도 않는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 경우 = [
    ['겹침', (c) => 실행(61, c, 'completed', 'failure'), () => 페이지작업(61, 'failure'), { 611: 배포로그.겹침 },
      /Pages 실행 61\([0-9a-f]{7}\) 배포 겹침\(in progress deployment\) — 빈 커밋은 걸지 않는다\. 앞 배포가 끝난 뒤: gh run rerun 61 -R unmet23-lab\/synk-policy --failed/],
    ['러너 줄', (c) => 실행(63, c, 'queued', ''), () => [{ id: 630, name: 'build', status: 'queued', conclusion: null }], {},
      /Pages 실행 63\([0-9a-f]{7}\) 아직 러너를 못 잡았다 — 빈 커밋은 걸지 않는다/],
    ['취소', (c) => 실행(64, c, 'completed', 'cancelled'), () => 페이지작업(64, 'cancelled'), { 641: 배포로그.취소 },
      /Pages 실행 64\([0-9a-f]{7}\) 배포 취소 — 빈칸 · 시간 초과 없이 취소됐다\(뒤 push · 손으로 취소\)/],
  ];
  for (const [꼴, 실행값, 작업, 로그, 글꼴] of 경우) {
    const 커밋 = 공.올림({ 'a.txt': `${꼴}\n` }, [], 꼴);
    const gh = 가짜gh(() => [], { 페이지: () => [실행값(커밋)], 작업, 로그 });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh })));
    assert.equal(r.결과, '확인 덜 됨', 꼴);
    assert.equal(공.머리(), 커밋, `${꼴}: 빈 커밋을 걸지 않는다`);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.다시걸기]), [['대조 뒤', 꼴, undefined]], 꼴);
    assert.equal(r.배포.다시건커밋, null, 꼴);
    assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0, `${꼴}: 도구가 실행을 다시 돌리지 않는다`);
    assert.match(속.확인결과글(r), 글꼴);
  }
});

test('Pages 유실(11-11): 간격을 기다리는 사이 Pages가 바뀌면(누가 다시 돌림 · 남의 새 공개) 걸지 않고 그 배포를 본다 — 다시 본 것을 못 읽었으면 그대로 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  공.올림({}, [], `Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실`);
  const 지금 = () => Date.parse('2026-11-10T14:12:00Z');
  // ① 기다리는 사이 누가 그 실행을 다시 돌렸다(2번째 시도가 도는 중) — 걸지 않고, 도는 배포를 알린다
  {
    const 위 = 공.머리();
    let 돌림 = false;
    const gh = 가짜gh(() => [], {
      페이지: () => [돌림 ? 실행(75, 위, 'in_progress', '', 2) : 실행(75, 위, 'completed', 'failure')],
      작업: () => (돌림 ? 페이지작업(75, null, 'in_progress') : 페이지작업(75, 'failure')), 로그: { 751: 배포로그.멈춤 } });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh, _지금: 지금, _잠깐: async () => { 돌림 = true; } })));
    assert.equal(r.결과, '확인 덜 됨');
    assert.equal(공.머리(), 위, '빈 커밋을 걸지 않는다');
    assert.equal(r.배포.다시건커밋, null);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.시도, s.다시걸기 && s.다시걸기.결과]),
      [['대조 전', '멈춤', 75, 1, '안 함'], ['대조 뒤', '도는 중', 75, 2, undefined]]);
    const 글줄 = 속.확인결과글(r);
    assert.match(글줄, /연달아 유실\(다시 건 배포까지 나가지 않았다\)[^\n]*900초 기다렸다\n  빈 커밋을 걸지 않았다 — 기다리는 사이 Pages가 바뀌었다\(도는 중\) — 그 배포를 본다/);
    assert.match(글줄, /Pages 실행 75\([0-9a-f]{7} · 2번째 시도\) 아직 도는 중/);
  }
  // ② 기다린 뒤 Pages 실행 목록을 못 읽었다 — 그대로 건다(빈 커밋 걸기가 fetch로 머리를 다시 확인한다)
  {
    const 위 = 공.머리();
    let 못읽음 = false;
    const gh = 가짜gh(() => [], {
      페이지: () => { if (못읽음) { 못읽음 = false; throw Object.assign(new Error('502'), { 이유: 'gh run list 실패 — HTTP 502' }); } return [실행(76, 위, 'completed', 'failure')]; },
      작업: () => 페이지작업(76, 'failure'), 로그: { 761: 배포로그.빈칸 } });
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(공.머리() === 위 ? '옛\n' : '새\n'), 머리: '' });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _지금: 지금, _잠깐: async () => { 못읽음 = true; } })));
    assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
    assert.equal(공.og('rev-parse', 'main^').toString().trim(), 위, '빈 커밋 하나를 걸었다');
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림 && s.기다림.초]), [['대조 전', '빈칸', 76, '올림', 900]]);
  }
  // ③ 기다리는 사이 남이 새 공개를 올렸다 — 걸지 않고 그 커밋의 배포로 대조를 잇는다
  {
    const 위 = 공.머리(); // ②에서 도구가 건 빈 커밋 — 이 배포도 사라졌다
    let 남 = null;
    const gh = 가짜gh(() => [], { 페이지: () => [실행(77, 위, 'completed', 'failure')], 작업: () => 페이지작업(77, 'failure'), 로그: { 771: 배포로그.빈칸 } });
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(남 ? '새\n' : '옛\n'), 머리: '' }); // 남의 커밋 배포가 내 판도 싣는다
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _지금: 지금, _잠깐: async () => { 남 = 공.올림({ 'b.txt': 'b\n' }, [], '남의 공개'); } })));
    assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
    assert.equal(공.머리(), 남, '남의 커밋이 머리 — 빈 커밋은 없다');
    assert.equal(r.배포.다시건커밋, null);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과]), [['대조 전', '빈칸', 77, '안 함']]);
    assert.match(속.확인결과글(r), new RegExp(`빈 커밋을 걸지 않았다 — 기다리는 사이 Pages가 바뀌었다\\(main ${남.slice(0, 7)} · 실행 없음\\) — 그 배포를 본다`));
  }
});

test('Pages 유실(11-11): 손으로 다시 돌린 시도(2번째 시도)가 멈춤으로 끝나도 연달아 유실이다 — 실행이 끝난 때(updatedAt)부터 간격을 채우고 「… 배포 멈춤」으로 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  const 잔 = [];
  let 시계 = Date.parse('2026-11-10T14:50:00Z');
  // deploy 작업에 completed_at이 없으면 실행의 updatedAt(14:45Z)을 끝난 때로 쓴다 → 15:00Z(11-11 00:00 KST)까지 10분
  const gh = 가짜gh(() => [], { 페이지: () => [{ ...실행(62, 커밋, 'completed', 'failure', 2), updatedAt: '2026-11-10T14:45:00Z' }], 작업: () => 페이지작업(62, 'failure'), 로그: { 621: 배포로그.멈춤 } });
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(공.머리() === 커밋 ? '옛\n' : '새\n'), 머리: '' });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _지금: () => 시계, _잠깐: async (ms) => { 잔.push(ms); 시계 += ms; } })));
  assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
  assert.deepEqual(잔, [10 * 60 * 1000]);
  assert.equal(공.og('rev-parse', 'main^').toString().trim(), 커밋);
  assert.equal(공.og('log', '-1', '--format=%s', 'main').toString().trim(), `Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 멈춤`);
  assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.시도, s.다시걸기 && s.다시걸기.결과, s.기다림]),
    [['대조 전', '멈춤', 62, 2, '올림', { 까지: '2026-11-10T15:00:00.000Z', 초: 600, 분: 15 }]]);
  assert.match(속.확인결과글(r), /Pages 실행 62\([0-9a-f]{7} · 2번째 시도\) 배포 멈춤 —[^\n]*\n  연달아 유실\(다시 건 배포까지 나가지 않았다\) — 바로 걸지 않고 이 유실이 끝난 뒤 15분이 되는 11-11 00:00 KST까지 600초 기다렸다/);
  assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0);
});
