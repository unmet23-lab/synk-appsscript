'use strict';
// 공개 도구(tools/공개.js)가 사라진 Pages 배포(11-10)를 알아보고 빈 커밋으로 다시 거는 길이다. 로그 꼴 가르기와 빈칸 꼴을 본다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 속, 글, 새공개본, 가짜gh, 실행 } = require('./lib/공개판.cjs');
const { 페이지작업, 로그줄, 배포로그, 옛판, 유실옵션 } = require('./lib/공개유실판.cjs');

test('Pages 유실(11-10): deploy 로그 꼴 — 빈칸(첫 시도 · 다시 건 회차) · 멈춤 · 겹침 · 성공 · 취소를 가르고, --다시걸기안함이면 Pages를 보지 않는다', async (t) => {
  const 꼴 = 속.배포로그꼴;
  assert.equal(꼴(배포로그.빈칸), '빈칸', '시간 초과 직전의 빈칸 한 줄로 유실을 안다');
  assert.equal(꼴(배포로그.빈칸다시), '빈칸');
  assert.equal(꼴(배포로그.빈칸.replace(/\n/g, '\r\n')), '빈칸', 'CRLF 로그도 같다');
  assert.equal(꼴(배포로그.멈춤), '멈춤', 'syncing_files만 되풀이한 시간 초과는 멈춤');
  assert.equal(꼴(배포로그.겹침), '겹침');
  assert.equal(꼴(배포로그.성공), '성공');
  assert.equal(꼴(배포로그.취소), '취소');
  assert.equal(꼴(''), '모름');
  assert.equal(꼴(로그줄('Current status: syncing_files', 'Current status: syncing_files_more')), '모름', '값이 있는 상태 줄은 빈칸이 아니다');
  assert.equal(도구.인자읽기(['확인', 'abc1234', '--다시걸기안함']).다시걸기안함, true);
  assert.equal(도구.인자읽기(['확인', 'abc1234']).다시걸기안함, undefined);
  // --유실간격(11-11): 분, 0이면 연달아 유실에도 바로 건다. 안 주면 도구 기본(15분)
  assert.equal(도구.인자읽기(['확인', 'abc1234', '--유실간격', '0']).유실간격, 0);
  assert.equal(도구.인자읽기(['올리기', 'a.txt', '--유실간격', '7.5']).유실간격, 7.5);
  assert.equal(도구.인자읽기(['확인', 'abc1234']).유실간격, undefined);
  for (const 값 of ['-1', '십오']) assert.throws(() => 도구.인자읽기(['확인', 'abc1234', '--유실간격', 값]), /--유실간격는 0 이상 숫자다/, 값);

  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' });
  const gh = 가짜gh(() => [], { 페이지: () => [실행(71, 커밋, 'completed', 'failure')], 작업: () => 페이지작업(71, 'failure'), 로그: { 711: 배포로그.빈칸 } });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, 다시걸기안함: true, gh })));
  assert.equal(r.결과, '확인 덜 됨');
  assert.equal(공.머리(), 커밋, '걸지 않는다');
  assert.equal(r.배포, undefined);
  assert.deepEqual(gh.부름, [], 'Pages 실행도 보지 않는다');
});

test('Pages 유실(11-10): 확인이 이미 끝난 빈칸 꼴을 보면 대조 전에 내용이 같은 빈 커밋 하나를 강제 없이 올리고, 새 배포로 대조 · 배포 점검을 마친다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  const 다시건 = () => 공.머리() !== 커밋;
  // 빈 커밋의 배포가 나가야 새 판이 뜬다. 배포 점검은 내 커밋 회차가 반영을 못 봐 실패, 빈 커밋 회차가 통과
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
  const gh = 가짜gh(
    () => [실행(91, 커밋, 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
    { 페이지: () => [실행(71, 커밋, 'completed', 'failure')], 작업: (id) => (id === 71 ? 페이지작업(71, 'failure') : null), 로그: { 711: 배포로그.빈칸 } });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, 점검안함: false, gh })));
  assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
  const 빈 = 공.머리();
  assert.notEqual(빈, 커밋);
  assert.equal(r.배포.다시건커밋, 빈);
  assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), 커밋, '부모는 배포를 잃은 커밋(빨리 감기 push)');
  assert.equal(공.og('rev-parse', `${빈}^{tree}`).toString().trim(), 공.og('rev-parse', `${커밋}^{tree}`).toString().trim(), '트리가 같다 — 내용은 그대로');
  assert.equal(공.og('rev-list', '--count', `${커밋}..main`).toString().trim(), '1', '빈 커밋은 하나');
  assert.equal(공.og('log', '-1', '--format=%an <%ae>|%s', 빈).toString().trim(),
    `yuho <301381929+unmet23-lab@users.noreply.github.com>|Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실`);
  assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과]), [['대조 전', '빈칸', 71, '올림']]);
  assert.equal(r.대조.통과, true);
  assert.deepEqual([r.점검.결과, r.점검.실행, r.점검.뒤커밋], ['통과', 92, true], '빈 커밋 회차의 배포 점검이 내 커밋을 품는다');
  const 글줄 = 속.확인결과글(r);
  assert.match(글줄, /Pages 실행 71\([0-9a-f]{7}\) 배포 유실 — syncing_files 뒤 상태가 빈칸/);
  assert.match(글줄, new RegExp(`빈 커밋 ${빈.slice(0, 7)}「Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실」을 main에 올려 새 배포를 걸었다`));
});

test('Pages 유실(11-10): 뒤 커밋이 이미 main 머리면 내 커밋 배포가 빈칸이어도 걸지 않고 그 커밋의 배포를 본다 — 그 배포가 빈칸이면 그 위에 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  const 뒤 = 공.올림({ 'b.txt': 'b\n' }, [], '뒤 공개');
  const 내실행 = 실행(71, 커밋, 'completed', 'failure');
  const 로그 = { 711: 배포로그.빈칸, 721: 배포로그.빈칸 };
  // 뒤 커밋의 배포가 아직 도는 중 — 끝나기를 기다리다 그대로 두고 알린다
  const 도는 = 가짜gh(() => [], { 페이지: () => [내실행, 실행(72, 뒤, 'in_progress', '', 1, '2026-11-10T00:30:00Z')],
    작업: (id) => (id === 71 ? 페이지작업(71, 'failure') : 페이지작업(72, null, 'in_progress')), 로그 });
  const a = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh: 도는 })));
  assert.equal(a.결과, '확인 덜 됨');
  assert.equal(공.머리(), 뒤, '빈 커밋을 올리지 않았다');
  assert.deepEqual(a.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.커밋]), [['대조 뒤', '도는 중', 72, 뒤]]);
  assert.ok(!도는.부름.some((x) => x.includes('actions/jobs/711/logs')), '내 커밋의 지난 실행은 보지 않는다 — Pages는 main 머리를 내준다');
  assert.match(속.확인결과글(a), /Pages 실행 72\([0-9a-f]{7}\) 아직 도는 중/);
  // 뒤 커밋의 배포가 대조보다 늦게 성공으로 끝났다 — 기다렸다가 대조만 다시 해 닫는다(빈 커밋 없음).
  // 살핌기다림은 넉넉히 1분: 끝남은 시간이 아니라 Pages 목록을 네 번째 부를 때 오는데, 바쁜 PC에서는 한 번 살피기(fetch · merge-base)가
  // 몇 초씩 걸려 3초 한도로는 첫 관찰에서 「도는 중」으로 끝났다(11-10 1,073초 회차). 빠른 PC에서는 네 번째 부름에서 바로 끝난다.
  let 끝남 = false;
  const 늦은 = 가짜gh(() => [], {
    페이지: (n) => { if (n >= 4) 끝남 = true; return [내실행, 끝남 ? 실행(72, 뒤, 'completed', 'success', 1, '2026-11-10T00:30:00Z') : 실행(72, 뒤, 'in_progress', '', 1, '2026-11-10T00:30:00Z')]; },
    작업: () => 페이지작업(72, null, 'in_progress'), 로그 });
  const 늦게 = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: async () => ({ 상태: 200, 버퍼: 글(끝남 ? '새\n' : '옛\n'), 머리: '' }), 살핌기다림: 1, gh: 늦은 })));
  assert.equal(늦게.결과, '확인함', JSON.stringify(늦게.배포));
  assert.equal(공.머리(), 뒤);
  assert.deepEqual(늦게.배포.기록.map((s) => [s.꼴, s.실행, s.다시대조, typeof s.기다린초]), [['성공', 72, true, 'number']]);
  // 뒤 커밋의 배포가 이미 성공으로 끝났는데 바이트가 다르다 — 걸지 않고, 짧게 한 번만 다시 대조한 뒤 같은 실행은 다시 적지 않는다
  const 성공 = 가짜gh(() => [], { 페이지: () => [내실행, 실행(72, 뒤, 'completed', 'success', 1, '2026-11-10T00:30:00Z')], 작업: () => 페이지작업(71, 'failure'), 로그 });
  const b = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh: 성공 })));
  assert.equal(b.결과, '확인 덜 됨');
  assert.equal(공.머리(), 뒤);
  assert.deepEqual(b.배포.기록.map((s) => [s.꼴, s.실행, s.기다린초, s.다시대조]), [['성공', 72, undefined, true]]);
  assert.match(속.확인결과글(b), /Pages 실행 72\([0-9a-f]{7}\) 배포 성공 — 바이트를 짧게 다시 대조했다\(그래도 다르면 까닭은 Pages 밖/);
  // 뒤 커밋의 배포도 빈칸으로 사라졌다 — main 머리인 그 커밋 위에 건다(같은 규칙)
  const 빈칸 = 가짜gh(() => [], { 페이지: () => [내실행, 실행(72, 뒤, 'completed', 'failure', 1, '2026-11-10T00:30:00Z')], 작업: (id) => 페이지작업(id, 'failure'), 로그 });
  const c = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh: 빈칸 })));
  assert.equal(c.배포.기록[0].실행, 72);
  assert.equal(공.og('rev-parse', 'main^').toString().trim(), 뒤, '빈 커밋은 뒤 커밋 위에');
  assert.equal(공.og('log', '-1', '--format=%s', 'main').toString().trim(), `Pages 다시 걸기 — ${뒤.slice(0, 7)} 배포 유실`);
});

test('Pages 유실(11-10): 빈 커밋을 올리기 직전 남이 새 커밋을 올리면 거절을 받고 걸지 않는다(강제 push 없음) — 남의 배포로 대조를 잇는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  let 남 = null;
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(남 ? '새\n' : '옛\n'), 머리: '' }); // 남의 커밋 배포가 내 판도 싣는다
  const gh = 가짜gh(() => [], { 페이지: () => [실행(71, 커밋, 'completed', 'failure')], 작업: () => 페이지작업(71, 'failure'), 로그: { 711: 배포로그.빈칸 } });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _다시걸기전: () => { if (!남) 남 = 공.올림({ 'b.txt': 'b\n' }, [], '남의 공개'); } })));
  assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
  assert.equal(공.머리(), 남, '남의 커밋이 머리 — 빈 커밋은 없다');
  assert.equal(r.배포.다시건커밋, null);
  assert.equal(r.배포.기록[0].다시걸기.결과, '남이 올림');
  assert.match(속.확인결과글(r), /빈 커밋을 걸지 않았다 — push 직전에 남이 새 커밋을 올렸다/);
});
