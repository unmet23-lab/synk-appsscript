'use strict';
// 공개 도구(tools/공개.js)가 사라진 Pages 배포(11-10)를 다시 거는 길이다. 올리기 바로 뒤의 유실과 멈춤 꼴을 본다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 속, 글, 새공개본, 가짜gh, 실행 } = require('./lib/공개판.cjs');
const { 페이지작업, 배포로그, 유실옵션 } = require('./lib/공개유실판.cjs');

test('Pages 유실(11-10): 올리기 뒤 대조가 시간을 넘기고 deploy가 빈칸 꼴로 끝났으면 빈 커밋 하나로 새 배포를 걸고 대조 · 배포 점검을 잇는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '새\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  const 다시건 = () => /^Pages 다시 걸기/.test(공.og('log', '-1', '--format=%s', 'main').toString());
  const 내것 = () => 공.og('rev-parse', 다시건() ? 'main^' : 'main').toString().trim();
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
  const gh = 가짜gh(
    () => [실행(91, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
    { 페이지: () => [실행(81, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(82, 공.머리(), 'in_progress', '', 1, '2026-11-10T00:30:00Z')] : [])],
      작업: (id) => (id === 81 ? 페이지작업(81, 'failure') : null), 로그: { 811: 배포로그.빈칸 } });
  const r = await 도구.올리기(공.옵션(유실옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish a', 받기, 점검안함: false, gh })));
  assert.equal(r.결과, '올림', JSON.stringify(r.확인));
  const 빈 = 공.머리();
  assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), r.커밋, '내 공개 커밋 위에 빈 커밋 하나');
  assert.equal(공.og('log', '-1', '--format=%s', 빈).toString().trim(), `Pages 다시 걸기 — ${r.커밋.slice(0, 7)} 배포 유실`);
  assert.equal(공.파일('a.txt').toString(), '새\n');
  assert.deepEqual(r.확인.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과]), [['대조 뒤', '빈칸', 81, '올림']]);
  assert.equal(r.확인.배포.다시건커밋, 빈);
  assert.equal(r.확인.대조.통과, true);
  assert.deepEqual([r.확인.점검.결과, r.확인.점검.실행], ['통과', 92]);
  assert.match(속.올리기글(r, []), /\[올림\][\s\S]*Pages 실행 81\([0-9a-f]{7}\) 배포 유실[\s\S]*Pages 다시 걸기[\s\S]*바이트 대조 1\/1 같음[\s\S]*배포 점검 통과 — 실행 92/);
});

test('Pages 유실(11-11): 멈춤 꼴로 끝난 첫 시도에도 빈 커밋 「… 배포 멈춤」을 건다 — 확인은 대조 전에, 올리기는 대조 뒤에, 같은 실행은 다시 돌리지 않는다', async (t) => {
  // 확인: 이미 멈춤으로 끝난 실행(11-10 밤 fa8a5e6 첫 시도 꼴) — 기다리지 않고 바로 건다
  {
    const 공 = 새공개본(t, { 'a.txt': '옛\n' });
    const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
    const 다시건 = () => 공.머리() !== 커밋;
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
    const 잔 = [];
    const gh = 가짜gh(
      () => [실행(91, 커밋, 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
      { 페이지: () => [실행(62, 커밋, 'completed', 'failure')], 작업: (id) => (id === 62 ? 페이지작업(62, 'failure') : null), 로그: { 621: 배포로그.멈춤 } });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, 점검안함: false, gh, _잠깐: async (ms) => { 잔.push(ms); } })));
    assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
    const 빈 = 공.머리();
    assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), 커밋, '부모는 배포가 멈춘 커밋(빨리 감기 push)');
    assert.equal(공.og('rev-parse', `${빈}^{tree}`).toString().trim(), 공.og('rev-parse', `${커밋}^{tree}`).toString().trim(), '트리가 같다');
    assert.equal(공.og('rev-list', '--count', `${커밋}..main`).toString().trim(), '1', '빈 커밋은 하나');
    assert.equal(공.og('log', '-1', '--format=%an <%ae>|%s', 빈).toString().trim(),
      `yuho <301381929+unmet23-lab@users.noreply.github.com>|Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 멈춤`);
    const 본문 = 공.og('log', '-1', '--format=%b', 빈).toString();
    assert.match(본문, new RegExp(`실행 62이 ${커밋}의 배포를 내보내지 못했다\\(빈칸 없이 syncing_files · updating_pages에서 시간 초과 — GitHub 쪽 멈춤, deploy가 그 배포를 스스로 취소했다\\)`));
    assert.match(본문, /같은 실행을 다시 돌리는 대신 내용이 같은 빈 커밋으로 새 배포를 건다\(강제 없는 push/);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]), [['대조 전', '멈춤', 62, '올림', undefined]]);
    assert.deepEqual(잔, [], '첫 유실은 간격을 기다리지 않는다');
    assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0, '같은 실행을 다시 돌리지 않는다');
    assert.deepEqual([r.점검.결과, r.점검.실행, r.점검.뒤커밋], ['통과', 92, true], '빈 커밋 회차의 배포 점검이 내 커밋을 품는다');
    const 글줄 = 속.확인결과글(r);
    assert.match(글줄, /Pages 실행 62\([0-9a-f]{7}\) 배포 멈춤 — 빈칸 없이 syncing_files · updating_pages에서 10분\(deploy가 그 배포를 스스로 취소했다\)/);
    assert.match(글줄, new RegExp(`빈 커밋 ${빈.slice(0, 7)}「Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 멈춤」을 main에 올려 새 배포를 걸었다`));
    assert.doesNotMatch(글줄, /gh run rerun/, '멈춤 줄은 손으로 다시 돌리라고 안내하지 않는다');
  }
  // 올리기: 대조가 시간을 넘긴 뒤 deploy가 멈춤으로 끝난 것을 본다
  {
    const 공 = 새공개본(t, { 'a.txt': '옛\n' });
    const 로컬 = 공.로컬('빌드', { 'a.txt': '새\n' });
    const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
    const 다시건 = () => /^Pages 다시 걸기/.test(공.og('log', '-1', '--format=%s', 'main').toString());
    const 내것 = () => 공.og('rev-parse', 다시건() ? 'main^' : 'main').toString().trim();
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
    const gh = 가짜gh(
      () => [실행(91, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
      { 페이지: () => [실행(81, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(82, 공.머리(), 'in_progress', '', 1, '2026-11-10T00:30:00Z')] : [])],
        작업: (id) => (id === 81 ? 페이지작업(81, 'failure') : null), 로그: { 811: 배포로그.멈춤 } });
    const r = await 도구.올리기(공.옵션(유실옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish a', 받기, 점검안함: false, gh })));
    assert.equal(r.결과, '올림', JSON.stringify(r.확인));
    const 빈 = 공.머리();
    assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), r.커밋, '내 공개 커밋 위에 빈 커밋 하나');
    assert.equal(공.og('log', '-1', '--format=%s', 빈).toString().trim(), `Pages 다시 걸기 — ${r.커밋.slice(0, 7)} 배포 멈춤`);
    assert.deepEqual(r.확인.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]), [['대조 뒤', '멈춤', 81, '올림', undefined]]);
    assert.equal(r.확인.배포.다시건커밋, 빈);
    assert.equal(r.확인.대조.통과, true);
    assert.deepEqual([r.확인.점검.결과, r.확인.점검.실행], ['통과', 92]);
    assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0);
    assert.match(속.올리기글(r, []), /\[올림\][\s\S]*Pages 실행 81\([0-9a-f]{7}\) 배포 멈춤[\s\S]*Pages 다시 걸기[\s\S]*바이트 대조 1\/1 같음[\s\S]*배포 점검 통과 — 실행 92/);
  }
});
