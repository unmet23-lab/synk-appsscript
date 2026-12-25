'use strict';
/* 작업표(tools/작업표.js) 시험. 로컬 원격(bare)에 적고 네트워크를 쓰지 않는다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 작업표 = require('../tools/작업표.js');

const 도구 = path.resolve(__dirname, '..', 'tools', '작업표.js');
const 시간전 = (h) => 작업표.때글(new Date(Date.now() - h * 3600e3));

function git(cwd, ...인자) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...인자], { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${인자.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
/** 원격 하나와, 그 원격을 보는 작업본 여럿(가지 이름마다 하나) */
function 사본들(t, ...가지들) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-board-test-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 원격 = path.join(폴더, 'origin.git');
  git(폴더, 'init', '-q', '--bare', '-b', 'master', 원격);
  return 가지들.map((가지, i) => {
    const root = path.join(폴더, `w${i}`);
    git(폴더, 'init', '-q', '-b', 가지, root);
    for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['maintenance.auto', 'false'], ['gc.auto', '0'], ['commit.gpgsign', 'false']]) git(root, 'config', k, v);
    git(root, 'remote', 'add', 'origin', 원격);
    return root;
  });
}
const 줄 = (누가, 무엇, 곳, 자리, 때 = 시간전(0)) => ({ 때, 누가, 무엇, 곳, 자리 });

test('표는 적은 그대로 다시 읽히고, 칸에 든 세로줄과 줄바꿈이 표를 깨지 않는다', () => {
  const 표 = { 줄들: [줄('Claude', '홈 첫 화면 고침', ['experiences/synk-home-v2', 'DESIGN.md'], 'claude/home'), 줄('GPT', 'a | b\n둘째 줄', [], 'codex/x')], 끝남: ['12-24 10:00 Gemini: 자료 조사'] };
  const 다시 = 작업표.표읽기(작업표.표쓰기(표));
  assert.deepEqual(다시.줄들[0], 표.줄들[0]);
  assert.equal(다시.줄들[1].무엇, 'a / b 둘째 줄');
  assert.deepEqual(다시.끝남, 표.끝남);
  assert.deepEqual(작업표.표읽기(''), { 줄들: [], 끝남: [] });
  // 맡을 때 보인 네 글자가 표에서 다시 읽은 줄의 것과 같고, 고치는 곳만 다른 두 줄은 이름이 다르다
  assert.equal(작업표.줄이름(표.줄들[1]), 작업표.줄이름(다시.줄들[1]));
  assert.notEqual(작업표.줄이름(표.줄들[0]), 작업표.줄이름({ ...표.줄들[0], 곳: ['docs'] }));
});

test('겹침: 같은 곳이나 같은 일이면 잡고, 내 줄과 하루 지난 줄과 상관없는 일은 넘긴다', () => {
  const 새 = 줄('Claude', '유학 비용 계산기에 환율 넣기', ['experiences/study-cost-check/app.js'], 'claude/cost');
  const 까닭 = (줄들) => 작업표.겹침(새, 줄들).map((x) => x.까닭);
  assert.match(까닭([줄('GPT', '글꼴 바꾸기', ['experiences/study-cost-check'], 'codex/font')])[0], /고치는 곳이 같다/);
  assert.match(까닭([줄('GPT', '유학 비용 계산기 환율 표시', ['docs/x.md'], 'codex/rate')])[0], /하는 일이 비슷하다: .*환율/);
  const 세기 = (a, b) => 작업표.비슷함(작업표.낱말들(a), 작업표.낱말들(b)).세기;
  assert.equal(세기('강의 사전예약 폼 고치기', '강의 사전예약 안내 고침'), 2, '두 글자 낱말의 끝 글자를 조사로 잘라 버리지 않는다');
  assert.equal(세기('솔리오 말풍선', '솔리오 결제'), 1, '한 낱말만 같으면 알리기만 한다');
  assert.equal(세기('몽글 앱 화면', '솔리오 앱 화면'), 0, '흔한 말만 같으면 다른 일이다');
  assert.deepEqual(까닭([
    줄('GPT', '유학 비용 계산기에 환율 넣기', ['experiences/study-cost-check'], 'claude/cost'),
    줄('GPT', '유학 비용 계산기에 환율 넣기', ['experiences/study-cost-check'], 'codex/old', 시간전(25)),
    줄('GPT', '홈 첫 화면 고침', ['experiences/study-cost-check-2'], 'codex/home'),
  ]), []);
});

test('적기: 두 세션이 동시에 적어도 서로의 줄을 지우지 않는다', (t) => {
  const [하나, 둘] = 사본들(t, 'a', 'b');
  const 더하기 = (새) => (표) => ({ ...표, 줄들: [...표.줄들, 새] });
  let 끼어듦 = false;
  작업표.고쳐쓰기(하나, '하나', (표) => {
    // 표를 받아 고치는 사이 다른 세션이 먼저 적는다
    if (!끼어듦) { 끼어듦 = true; 작업표.고쳐쓰기(둘, '둘', 더하기(줄('GPT', '둘의 일', [], 'b'))); }
    return 더하기(줄('Claude', '하나의 일', [], 'a'))(표);
  });
  const { 앞, 표 } = 작업표.받기(둘);
  assert.deepEqual(표.줄들.map((x) => x.무엇), ['둘의 일', '하나의 일']);
  assert.equal(git(하나, 'ls-tree', '--name-only', '-r', '-z', 앞), '작업표.md\0', '이 가지에는 표 한 장뿐이다. 워크플로가 없어 적을 때 검사가 뜨지 않는다');
});

test('다른 세션이 함께 쓰는 참조를 쥐고 있어도 표를 읽고 적는다', (t) => {
  const [하나, 둘] = 사본들(t, 'a', 'b');
  assert.ok(작업표.맡기(하나, 줄('Claude', '홈 첫 화면', ['x.js'], 'a')).됨);
  const 잠금 = path.join(둘, '.git', 'refs', 'remotes', 'origin', 'work-board.lock');
  fs.mkdirSync(path.dirname(잠금), { recursive: true });
  fs.writeFileSync(잠금, '');
  assert.ok(작업표.맡기(둘, 줄('GPT', '글꼴 바꾸기', ['y.js'], 'b')).됨);
  assert.deepEqual(작업표.받기(둘).표.줄들.map((x) => x.무엇), ['홈 첫 화면', '글꼴 바꾸기']);
});

test('보기: 맡은 일과 오리진 판에서 만드는 중인 장을 한 번에 받아 보이고, 판이 없어도 표는 보인다', (t) => {
  const [하나] = 사본들(t, 'a');
  assert.ok(작업표.맡기(하나, 줄('Claude', '홈 첫 화면', ['x.js'], 'a')).됨);
  const 보기 = () => {
    const r = spawnSync(process.execPath, [도구], { cwd: 하나, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  assert.match(보기(), /홈 첫 화면[\s\S]*오리진 판은 읽지 못했다/);
  const 판 = path.join(하나, 'docs', '오리진', '판');
  fs.mkdirSync(판, { recursive: true });
  for (const [id, 제목, 상태] of [['20261225-lab-now', '지금 만드는 것', '만드는중'], ['20261225-lab-later', '아직 기획', '기획됨']]) {
    fs.writeFileSync(path.join(판, `${id}.md`), `# ${제목}\n\n- 상태: ${상태}\n- 부서: LAB\n\n## 한 문장\n\n시험\n`);
  }
  git(하나, 'add', '-A');
  git(하나, 'commit', '-qm', '판');
  git(하나, 'push', '-q', 'origin', 'HEAD:refs/heads/master');
  const 글 = 보기();
  assert.match(글, /홈 첫 화면[\s\S]*오리진 판에서 만드는 중 1개\n {2}- 20261225-lab-now · 지금 만드는 것\n/);
  assert.doesNotMatch(글, /아직 기획/);
  assert.equal(git(하나, 'for-each-ref', 'refs/synk'), '', '받을 때 쓴 참조를 남기지 않는다');
});

test('맡기: 표를 본 사이 다른 세션이 같은 곳을 먼저 맡으면 뒤쪽은 적지 않고 그 줄을 보인다', (t) => {
  const [하나, 둘] = 사본들(t, 'claude/one', 'codex/two');
  const 곳 = ['experiences/synk-home-v2'];
  let 끼어듦 = false;
  const r = 작업표.맡기(하나, 줄('Claude', '홈 첫 화면 고침', 곳, 'claude/one'), {
    쓰기: (root, 말, 고치기) => 작업표.고쳐쓰기(root, 말, (표) => {
      const 새 = 고치기(표); // 빈 표를 보고 맡기로 했다
      if (!끼어듦) { 끼어듦 = true; assert.ok(작업표.맡기(둘, 줄('GPT', '홈 머리글 바꾸기', 곳, 'codex/two')).됨); }
      return 새;
    }),
  });
  assert.equal(r.됨, false);
  assert.deepEqual(r.걸린.map((x) => x.줄.자리), ['codex/two']);
  assert.deepEqual(작업표.받기(하나).표.줄들.map((x) => x.무엇), ['홈 머리글 바꾸기'], '같은 곳을 둘이 맡은 표가 남지 않는다');
});

test('맡기와 놓기: 겹치면 적지 않고 그 줄을 보이고, 끝난 일은 「최근에 끝난 일」로 옮긴다', (t) => {
  const [하나, 둘] = 사본들(t, 'claude/one', 'codex/two');
  const 부르기 = (cwd, ...인자) => { const r = spawnSync(process.execPath, [도구, ...인자], { cwd, encoding: 'utf8', windowsHide: true }); return { 끝: r.status, 글: r.stdout + r.stderr }; };
  assert.equal(부르기(하나, '맡기', '홈 첫 화면 고침', '--곳', 'experiences/synk-home-v2', '--누가', 'Claude').끝, 0);
  const 겹침 = 부르기(둘, '맡기', '머리글 바꾸기', '--곳', './experiences/synk-home-v2/public/index.html', '--누가', 'GPT');
  assert.equal(겹침.끝, 3);
  assert.match(겹침.글, /홈 첫 화면 고침[\s\S]*고치는 곳이 같다/);
  assert.equal(부르기(둘, '맡기', '머리글 바꾸기', '--곳', 'experiences/synk-home-v2/public/index.html', '--누가', 'GPT', '--함께', '머리글만 맡기로 나눔').끝, 0);
  assert.deepEqual(작업표.받기(하나).표.줄들.map((x) => x.무엇), ['홈 첫 화면 고침', '머리글 바꾸기 (함께: 머리글만 맡기로 나눔)']);

  assert.match(부르기(하나, '놓기').글, /놓았다: .*홈 첫 화면 고침/);
  const { 표 } = 작업표.받기(둘);
  assert.deepEqual(표.줄들.map((x) => x.자리), ['codex/two']);
  assert.match(표.끝남[0], /Claude: 홈 첫 화면 고침/);
  // 방금 끝난 일을 다시 만들려 하면 먼저 보라고 알린다
  assert.match(부르기(하나, '맡기', '홈 첫 화면 다시 고침', '--곳', 'docs/x.md', '--누가', 'Claude').글, /비슷한 일이 최근에 끝났다/);
});

test('놓기: 적는 사이 표가 바뀌어도 처음 고른 줄만 뺀다', (t) => {
  const [하나, 둘] = 사본들(t, 'a', 'b');
  const 줄들 = [줄('GPT', '첫째 일', [], 'a1'), 줄('Claude', '둘째 일', [], 'b1'), 줄('Gemini', '셋째 일', [], 'c1')];
  작업표.고쳐쓰기(하나, '적음', () => ({ 줄들, 끝남: [] }));
  let 끼어듦 = false;
  const r = 작업표.놓기(하나, 작업표.줄이름(줄들[1]), 'a', { 쓰기: (root, 말, 고치기) => 작업표.고쳐쓰기(root, 말, (표) => {
    const 새 = 고치기(표);
    if (!끼어듦) { 끼어듦 = true; assert.equal(작업표.놓기(둘, '첫째', 'b').뺀.length, 1); }
    return 새;
  }) });
  assert.deepEqual([r.뺀.map((x) => x.무엇), 작업표.받기(둘).표.줄들.map((x) => x.무엇)], [['둘째 일'], ['셋째 일']]);
  assert.deepEqual(작업표.놓기(하나, ' 일', 'a'), { 뺀: [줄들[2]], 여럿: [] });
});

test('공용 작업본: 누구인지 모르는 자리끼리는 서로의 줄을 바꾸거나 놓지 않고, 겹치면 알린다', (t) => {
  const [하나] = 사본들(t, 'master');
  const 자리 = (env) => 작업표.내자리(하나, env);
  assert.equal(자리({}), '공용 작업본');
  // 같은 때 켠 세션은 번호의 앞쪽(시각)이 같다
  assert.notEqual(자리({ CODEX_THREAD_ID: '019b4f2a-7c11-7d02-8a41-0c5de1f2a3b4' }), 자리({ CODEX_THREAD_ID: '019b4f2a-7c11-7d02-8a41-9f8e7d6c5b4a' }));
  const 곳 = ['tools/x.js'];
  assert.ok(작업표.맡기(하나, 줄('GPT', '가의 일', 곳, 자리({}))).됨);
  assert.equal(작업표.맡기(하나, 줄('Gemini', '나의 다른 고침', 곳, 자리({}))).됨, false);
  assert.ok(작업표.맡기(하나, 줄('Gemini', '문서 다듬기', ['docs/y.md'], 자리({}))).됨);
  assert.equal(작업표.받기(하나).표.줄들.length, 2, '먼저 적힌 줄이 남는다');
  assert.deepEqual([작업표.놓기(하나, '', 자리({})).뺀, 작업표.받기(하나).표.줄들.length], [[], 2]);
  assert.ok(작업표.맡기(하나, 줄('Claude', '새 화면', ['a/b'], 자리({ CLAUDE_CODE_SESSION_ID: 's-000000000001' }))).됨);
  assert.equal(작업표.놓기(하나, '', 자리({ CLAUDE_CODE_SESSION_ID: 's-000000000001' })).뺀.length, 1);
});

test('알림: 올린 파일을 맡고 있는 남의 줄만 알리고, 표를 못 읽어도 올리기를 막지 않는다', (t) => {
  const [하나, 둘] = 사본들(t, 'a', 'b');
  작업표.맡기(하나, 줄('Claude', '하나의 일', ['tools'], 'a'));
  작업표.맡기(둘, 줄('GPT', '둘의 일', ['docs/x.md'], 'b'));
  assert.deepEqual(작업표.알림(둘, ['docs/x.md', 'tests/y.js']), [], '제 줄은 알리지 않는다');
  const 글 = 작업표.알림(둘, ['tests/y.js', 'tools/a.js']);
  assert.equal(글.length, 1, 글.join('\n'));
  assert.match(글[0], /Claude가 같은 곳을 맡고 있다: 하나의 일 \(a\)/);
  git(둘, 'remote', 'set-url', 'origin', path.join(둘, 'no-such.git'));
  assert.deepEqual(작업표.알림(둘, ['tools/a.js']), []);
});

test('쓰는 법: 명령이 쓰지 않는 인자는 조용히 넘기지 않는다', () => {
  assert.deepEqual(작업표.인자읽기(['맡기', '일', '--곳', './tools/./a.js, docs/../tools/lib/,.claude\\skills/*']).곳, ['tools/a.js', 'tools/lib', '.claude/skills']);
  for (const 곳 of ['..', '../SYNK-talk/a.js', '/etc', 'C:\\x', '.']) assert.throws(() => 작업표.인자읽기(['맡기', '일', '--곳', 곳]), /저장소 안의/, 곳);
  assert.deepEqual(작업표.인자읽기([]), { 명령: '보기', 말: [], 곳: [] });
  for (const 인자 of [['맡아'], ['보기', '--전부'], ['보기', '홈'], ['놓기', '--곳', 'a'], ['맡기', '홈', '--위치', 'a'], ['맡기', '홈', '--곳']]) assert.throws(() => 작업표.인자읽기(인자), (e) => e.코드 === 2, 인자.join(' '));
});
