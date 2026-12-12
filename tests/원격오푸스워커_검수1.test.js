'use strict';
const { test } = require('node:test');
const {
  assert, crypto, fs, os, path, spawn, spawnSync,
  윈도우, 부모git변수, 원격, 오푸스, 일꾼서버,
  배시, 배시환경, 배시돌기, 차례로, 기한, 소스글, 해시, 방, git환경, git, 쓰기, 읽기, 있음, 저장소,
  조용히, 부르면안됨, 항목, 끝까지, 잠깐, 나올때까지, 살아있나, 못죽임, 떠돌이, 무대, 비밀샘없음,
  설정방, 가짜claude, 가짜flock, 가짜ps, 가짜sudo, 가짜pkill, 가짜id, 가짜stat, 그냥됨,
  첫EPERM, 디스크오류, 잠금자리, 회수엿보기, 회수돌리기, 추적풀기, 길더하기, 파일글,
} = require('./lib/원격오푸스워커_무대.js');
// ── 8) GPT 1차 교차 검수(12-04) ──────────────────────────────────────
test('GA1 · 다른 작업이 잠금을 쥐고 있으면 로그인을 보내지 않고, 놓으면 이어 간다 · 잠금이 끊기면 남은 로그인을 지운다', 끝까지, async t => {
  const 판 = 무대(t);
  const 앞 = 판.잠금띄우기('c-other', 5);
  await 기한(new Promise(끝 => 앞.stdout.on('data', d => { if (/@@LOCKED/.test(String(d))) 끝(); })), 30000, '앞 작업이 30초 안에 잠금을 쥐지 못했다');
  쓰기(판.서버집, 'ram-auth/c-other/.credentials.json', 'x');
  const 막힘 = await 판.돌기({ aaa: {} }, { 인자: [], 덧: { 잠금대기초: 1 } });
  assert.equal(막힘.code, 1);
  assert.match(막힘.stderr, /다른 코딩 작업이 돌고 있어[^]*잠금을 잡지 못했다\(다른 코딩 작업이 아직 쓰고 있다\)/);
  assert.ok(!판.명령들.some(c => c.input.includes('tok-')), '잠금 없이 로그인을 보냈다');
  assert.deepEqual(판.로그인들(), ['c-other']);
  // 잠금을 쥔 쪽이 아니면 로그인 쓰기 명령이 서버에서 거절된다.
  const 거절 = 판.셸(원격.로그인쓰기명령('c-x', 판.덧), { input: '{}' });
  assert.equal(거절.status, 92, 거절.stderr);
  // 이 PC가 끊긴 것처럼 stdin을 닫으면 잠금을 놓기 전에 로그인을 지운다.
  앞.stdin.end();
  await 앞.닫힘();
  assert.deepEqual(판.로그인들(), []);
  const 다음 = await 판.돌기({ aaa: {} });
  assert.equal(다음.code, 0, 다음.stderr);
});

test('GA1 · 도는 중에 잠금 세션이 끊기면 서버의 claude를 멈추고 로그인을 지운 뒤 다음 계정 없이 끝낸다', 끝까지, async t => {
  const 판 = 무대(t);
  const 시계 = setInterval(() => { if (판.기록().some(x => x.prompt)) { clearInterval(시계); 판.잠금자식.stdin.end(); } }, 100);
  t.after(() => clearInterval(시계));
  const r = await 판.돌기({ aaa: { hang: true }, bbb: {} });
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /지시문을 보낸 뒤 실패했다/);
  assert.match(r.stderr, /작업 잠금이 끊겼다/);
  assert.ok(!판.기록().some(x => x.who === 'bbb'));
  assert.deepEqual(r.로컬부름, []);
  assert.deepEqual(판.로그인들(), []);
});

test('GA6 · 로그인 자리가 RAM(tmpfs)이 아니거나 링크면 로그인을 쓰지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  await 판.잠금쥐기(t, 'c-1');
  const 자리 = `${판.서버집.replaceAll('\\', '/')}/shm`;
  // 시험용 자리를 쓰지 않을 때의 기본 길을 그대로 돈다(자리 이름만 바꾼다).
  const 명령 = 원격.로그인쓰기명령('c-1').replaceAll(원격.인증뿌리, 자리).replaceAll(원격.잠금뿌리, 판.잠금루트).replaceAll(원격.작업뿌리, 판.작업루트);
  assert.ok(명령.includes(자리));
  const env = 판.서버환경();
  const 가짜stat = 종류 => fs.writeFileSync(path.join(판.빈, 'stat'), `#!/bin/bash\necho ${종류}\n`, { mode: 0o755 });
  const 입력 = JSON.stringify({ '.credentials.json': '{}' });
  가짜stat('ext2/ext3');
  assert.equal(판.셸(명령, { env, input: 입력 }).status, 95);
  assert.ok(!있음(판.서버집, 'shm/c-1-1'));
  가짜stat('tmpfs');
  // RAM이어도 스왑이 켜져 있고 자리에 noswap이 없으면 로그인이 디스크로 샐 수 있으니 쓰지 않는다.
  // 가짜 findmnt는 명령이 로그인 자리(대상)를 -T로 물을 때만 옵션을 답하고, 다른 자리를 물으면 실패한다.
  const 가짜findmnt = (옵션, 대상 = 자리) => fs.writeFileSync(path.join(판.빈, 'findmnt'),
    `#!/bin/bash\nif [ "$1" = -no ] && [ "$2" = OPTIONS ] && [ "$3" = -T ] && [ "$4" = '${대상}' ]; then echo ${옵션}; exit 0; fi\nexit 1\n`, { mode: 0o755 });
  const 가짜swapon = 켜짐 => fs.writeFileSync(path.join(판.빈, 'swapon'),
    켜짐 ? '#!/bin/bash\necho "/swapfile file 2G 0B -2"\n' : '#!/bin/bash\nexit 0\n', { mode: 0o755 });
  const 막힘 = 까닭 => {
    const r = 판.셸(명령, { env, input: 입력 });
    assert.equal(r.status, 95, `${까닭}\n${r.stderr}`);
    assert.match(r.stderr, /auth root may swap/, 까닭);
    assert.ok(!있음(판.서버집, 'shm/c-1-1'), 까닭);
  };
  const 씀 = 까닭 => {
    const r = 판.셸(명령, { env, input: 입력 });
    assert.equal(r.status, 0, `${까닭}\n${r.stderr}`);
    assert.ok(있음(판.서버집, 'shm/c-1-1/.credentials.json'), 까닭);
  };
  // 1) 스왑 켜짐 · 자리에 noswap 없음 → 막는다.
  가짜findmnt('rw,relatime');
  가짜swapon(true);
  막힘('스왑 켜짐 · noswap 없음');
  // 명령이 로그인 자리 대신 다른 자리를 물으면 noswap 답을 받지 못해 막힌다.
  가짜findmnt('rw,nosuid,noswap', `${자리}-다른자리`);
  막힘('noswap이 다른 자리에만 있음');
  // 2) 스왑 꺼짐 · 자리에 noswap 없음 → 쓴다.
  가짜findmnt('rw,relatime');
  가짜swapon(false);
  씀('스왑 꺼짐 · noswap 없음');
  fs.rmSync(path.join(판.서버집, 'shm', 'c-1-1'), { recursive: true, force: true });
  // 3) 스왑 켜짐 · 자리에 noswap 있음 → 쓴다.
  가짜findmnt('rw,nosuid,noswap');
  가짜swapon(true);
  씀('스왑 켜짐 · noswap 있음');
  if (!윈도우) {
    fs.rmSync(path.join(판.서버집, 'shm'), { recursive: true });
    const 밖 = 방(t, 'shm-out');
    fs.symlinkSync(밖, path.join(판.서버집, 'shm'));
    assert.equal(판.셸(명령, { env, input: 입력 }).status, 94);
    assert.deepEqual(fs.readdirSync(밖), []);
  }
});

test('GA2 · 나중 커밋에서 지운 비밀 파일이나 병합에서만 생긴 비밀 파일도 묶음을 만들기 전에 막고, --로컬대체로도 넘어가지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const 앞 = git(판.뿌리, 'rev-parse', 'HEAD');
  쓰기(판.뿌리, 'conf/.env', 'K=1'); git(판.뿌리, 'add', '-f', 'conf/.env'); git(판.뿌리, 'commit', '-qm', 'oops');
  git(판.뿌리, 'rm', '-q', 'conf/.env'); git(판.뿌리, 'commit', '-qm', 'undo');
  const 나무 = git(판.뿌리, 'rev-parse', 'HEAD^{tree}');
  const r = await 판.돌기({ aaa: {} });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /비밀 파일일 수 있는 이름이 있어 보내지 않는다: conf\/\.env/);
  assert.deepEqual(r.로컬부름, []);
  assert.ok(!판.명령들.some(c => /^# v\d git bundle/.test(c.input) || c.input.includes('tok-')));
  assert.equal(git(판.뿌리, 'for-each-ref', 'refs/synk-claude'), '');
  // 이미 서버에 있는 커밋은 다시 막지 않는다.
  쓰기(판.뿌리, 'ok.txt', 'ok'); git(판.뿌리, 'add', '-A'); git(판.뿌리, 'commit', '-qm', 'ok');
  const 머리 = git(판.뿌리, 'rev-parse', 'HEAD');
  assert.ok(원격.커밋묶음(판.뿌리, 'c-1', 머리, [git(판.뿌리, 'rev-parse', 'HEAD~1')]).length > 0);
  assert.throws(() => 원격.커밋묶음(판.뿌리, 'c-1', 머리, [앞]), { 로컬대체불가: true });
  // 어느 부모에도 없던 파일이 병합 커밋에서 생긴 경우
  쓰기(판.뿌리, 'evil.key', 'k'); git(판.뿌리, 'add', '-f', 'evil.key');
  const 병합나무 = git(판.뿌리, 'write-tree');
  const 곁 = git(판.뿌리, 'commit-tree', 나무, '-p', 머리, '-m', 'side');
  const 병합 = git(판.뿌리, 'commit-tree', 병합나무, '-p', 머리, '-p', 곁, '-m', 'merge');
  assert.throws(() => 원격.커밋묶음(판.뿌리, 'c-1', 병합, [머리]), /evil\.key/);
});

test('GA3 · 처음 확인이 어긋나거나 되받기 직전 계정이 다르면 이 PC의 로그인을 덮지 않고 서버 로그인만 지운다', 끝까지, async t => {
  const 판 = 무대(t);
  const 처음 = await 판.돌기({ aaa: { wrong: true, authRefresh: true }, bbb: { wrong: true, authRefresh: true } });
  assert.equal(처음.code, 3, 처음.stderr);
  assert.deepEqual([판.표('aaa'), 판.표('bbb')], ['tok-aaa', 'tok-bbb']);
  assert.equal(판.기록().filter(x => x.auth).length, 2, '처음 확인이 어긋났는데 되받기를 시도했다');
  assert.deepEqual(판.로그인들(), []);
  const 나중 = await 판.돌기({ aaa: { refresh: 500, switchTo: true } });
  assert.equal(나중.code, 0, 나중.stderr);
  assert.equal(판.표('aaa'), 'tok-aaa');
  assert.match(나중.stderr, /같은 계정인지 확인되지 않아 되받지 않는다/);
  assert.deepEqual(판.로그인들(), []);
  비밀샘없음(판, 나중);
});

for (const [이름, 답] of [['명령이 실패', { status: 1, stdout: '', stderr: '' }], ['@@STOPPED_OK가 없음', { status: 0, stdout: '@@READY\n', stderr: '' }]]) {
  test(`GA4 · 멈추기 확인에서 ${이름}이면 다음 계정으로 넘어가지 않고 로그인만 지우고 끝낸다`, 끝까지, async t => {
    const 판 = 무대(t);
    판.끼우기 = 명령 => (/@@STOPPED_OK/.test(명령) ? 답 : null);
    const r = await 판.돌기({ aaa: { limit: true, refresh: 500 }, bbb: {} });
    assert.equal(r.code, 1, r.stderr);
    assert.match(r.stderr, /멈췄는지 확인하지 못했다 · 다음 계정으로 넘어가지 않는다/);
    assert.ok(!판.명령들.some(c => c.input.includes('tok-bbb')) && !판.기록().some(x => x.who === 'bbb'));
    assert.equal(판.표('aaa'), 'tok-aaa');
    assert.deepEqual(r.로컬부름, []);
    assert.deepEqual(판.로그인들(), []);
  });
}

test('GA4 · 멈추기 명령은 본 실행의 세션을 끝내고 확인한 뒤에만 @@STOPPED_OK를 낸다(TERM을 무시해도 KILL)', 끝까지, async t => {
  const 판 = 무대(t);
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  // 잠금을 쥐지 않은 작업은 사용자 전체를 멈추지 못한다.
  assert.equal(판.셸(원격.멈추기명령('c-1', 판.덧)).status, 92);
  await 판.잠금쥐기(t, 'c-1');
  const 놓기 = async (앞, 뒤) => {
    const p = 판.cw띄우기(`${앞}echo ready; ${뒤}`, { stdio: ['pipe', 'pipe', 'ignore'] });
    t.after(() => p.kill('SIGKILL'));
    await 기한(new Promise(끝 => p.stdout.once('data', 끝)), 30000, 'claude-worker 쪽 프로세스가 30초 안에 준비되지 않았다');
    return p;
  };
  const 놈 = await 놓기("trap '' TERM; ", 'while :; do sleep 0.2; done');
  const 끝남 = new Promise(끝 => 놈.once('close', 끝));
  const r = 판.셸(원격.멈추기명령('c-1', 판.덧));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^@@STOPPED_OK$/m);
  await 끝남;
  assert.ok(판.sudo들().some(x => /^-n pkill -KILL -u claude-worker$/.test(x)), 'TERM을 무시한 프로세스에 KILL을 보내지 않았다');
  assert.ok(!있음(판.잠금자리, 'coding.dirty'));
  // 끝내 죽지 않으면(pkill이 듣지 않으면) 확인 글을 내지 않고, runner 전용 자리에 coding.dirty를 남긴다.
  const 놈2 = await 놓기('', 'read x');
  const 못 = 판.셸(`${못죽임}${원격.멈추기명령('c-1', 판.덧)}`);
  assert.equal(못.error, undefined, '시간 안에 포기하지 않았다');
  assert.equal(못.status, 1);
  assert.ok(!/@@STOPPED_OK/.test(못.stdout));
  assert.ok(살아있나(String(놈2.pid)) || 윈도우);
  assert.ok(있음(판.잠금자리, 'coding.dirty'), '못 멈췄다는 표식을 남기지 않았다');
  놈2.stdin.end('x\n');
});

test('GA7 · 갈아 끼우기가 EPERM으로 기다리는 사이 파일이 바뀌면 다음 시도 전에 멈춘다(작업 파일 · 로그인)', t => {
  const d = 저장소(t);
  const s = 원격.로컬스냅샷(d);
  const 항목들 = 원격.묶음검사({ files: [항목('a.txt', 'remote', { status: 'M' })] });
  const { 지금 } = 원격.충돌찾기(d, git(d, 'rev-parse', 'HEAD'), s, 항목들);
  assert.throws(() => 첫EPERM(() => 쓰기(d, 'a.txt', '편집기'), () => 원격.반영하기(d, 'c-1', 항목들, 지금)), /반영 직전에 파일이 바뀌었다/);
  assert.equal(읽기(d, 'a.txt'), '편집기');
  쓰기(d, 'a.txt', 'a1\n');
  첫EPERM(() => {}, () => 원격.반영하기(d, 'c-2', 항목들, 지금)); // 바뀌지 않았으면 다시 시도해 성공한다
  assert.equal(읽기(d, 'a.txt'), 'remote');
  assert.ok(!fs.readdirSync(d).some(f => f.startsWith('.synk-remote-')));

  const 폴더 = 방(t, 'cred7'), 파일 = path.join(폴더, '.credentials.json');
  fs.writeFileSync(파일, JSON.stringify({ claudeAiOauth: { accessToken: 'old', refreshToken: 'r', expiresAt: 1 } }));
  const 로그인 = 원격.로그인읽기({ configDir: 폴더 }, { home: 폴더, 원격갱신허용: true });
  const 받은 = Buffer.from(JSON.stringify({ claudeAiOauth: { accessToken: 'remote', refreshToken: 'r2', expiresAt: 999 } }));
  const 새글 = JSON.stringify({ claudeAiOauth: { accessToken: 'local', refreshToken: 'r3', expiresAt: 2 } });
  assert.equal(첫EPERM(() => fs.writeFileSync(파일, 새글), () => 원격.로그인역동기화(로그인, 받은)), '로컬이새것');
  assert.equal(fs.readFileSync(파일, 'utf8'), 새글);
  assert.deepEqual(fs.readdirSync(폴더), ['.credentials.json']);
});

test('GA8 · 고정은 내가 실제로 넣었을 때만 내 것이고, 먼저 적은 다른 워커의 고정은 지우지 않는다', async t => {
  const 파일 = path.join(방(t, 'pin'), 'sub', 'pin.sqlite');
  const 가 = { 이름: 'a', configDir: 설정방, folder: 'a', email: 'a@example.com', orgId: 'oa' };
  const 나 = { 이름: 'b', configDir: null, email: 'b@example.com', orgId: 'ob' };
  // 비어 있음을 본 바로 뒤에 다른 워커가 같은 계정을 먼저 고정한다.
  const 경쟁 = { ...오푸스, 고정계정읽기: f => { const 앞 = 오푸스.고정계정읽기(f); 오푸스.고정계정저장(f, 가); return 앞; } };
  const 진 = 원격.원자고정저장(파일, 가, 경쟁);
  const 남 = 오푸스.고정계정읽기(파일);
  assert.equal(진.새로, false);
  assert.equal(진.고정.pinId, 남.pinId);
  assert.deepEqual(원격.원자고정저장(파일, 나), { 새로: false, 고정: 진.고정 });
  assert.equal(오푸스.고정계정읽기(파일).pinId, 남.pinId);
  // 비었으면 내 것이고, 오푸스워커가 적는 것과 같은 모양이다.
  assert.equal(오푸스.고정계정지우기(파일, 가, { 앞고정: 남 }), true);
  const 새 = 원격.원자고정저장(파일, 가);
  assert.equal(새.새로, true);
  assert.deepEqual(오푸스.고정계정읽기(파일), 새.고정);
  assert.notEqual(새.고정.pinId, 남.pinId);
  assert.ok(원격.고정일치(새.고정, 가) && !원격.고정일치(새.고정, 나));
  assert.deepEqual([새.고정.kind, 새.고정.alias, 새.고정.subHash, 새.고정.configDir], [남.kind, 남.alias, 남.subHash, 남.configDir]);
  assert.equal(오푸스.고정계정지우기(파일, 가, { 앞고정: 새.고정 }), true);
  // 예전 JSON 고정이 있으면 옮긴 뒤 그것을 존중한다.
  const 옛 = path.join(path.dirname(파일), 'old.json');
  fs.writeFileSync(옛, JSON.stringify({ version: 1, kind: 'default', configDir: null, alias: 'old', subHash: 오푸스.계정지문(나), updatedAt: 'x' }));
  const 옛값 = 오푸스.고정계정읽기(옛);
  const 옛결과 = 원격.원자고정저장(옛, 가);
  assert.deepEqual([옛결과.새로, 옛결과.고정.pinId], [false, 옛값.pinId]);
  // 쓸 수 없는 파일이면 던지지 않는다.
  const 깨짐 = path.join(path.dirname(파일), 'bad.sqlite');
  fs.writeFileSync(깨짐, 'not a database at all');
  assert.deepEqual((await 조용히(() => 원격.원자고정저장(깨짐, 가))).code, { 새로: false, 고정: null });
  assert.deepEqual(원격.원자고정저장(null, 가), { 새로: false, 고정: null });
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'tools', '오푸스워커.js'), 'utf8').includes(`'${원격.고정표만들기}'`), '표 모양이 오푸스워커와 다르다');
});

test('GA8 · 도는 사이 다른 워커가 같은 계정을 고정했으면 한도에 걸려도 그 고정을 지우지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  let 남 = null;
  const r = await 판.돌기({ aaa: { limit: true }, bbb: {} }, { 덧: { 오푸스: {
    계정검사: () => 판.계정들.map(a => ({ ...a })),
    // 원자고정저장이 지문을 계산하기 직전, 곧 빈 고정을 확인한 뒤에 다른 워커가 끼어든다.
    고정계정읽기: f => {
      const 앞 = 오푸스.고정계정읽기(f);
      if (!남 && 판.기록().some(x => x.prompt || x.control === 'get_usage')) { 오푸스.고정계정저장(f, 판.계정들[0]); 남 = 오푸스.고정계정읽기(f); }
      return 앞;
    },
  } } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(남?.pinId);
  assert.equal(오푸스.고정계정읽기(판.상태파일)?.pinId, 남.pinId);
});

test('GA9 · 준비하는 사이 이 PC의 HEAD가 바뀌면 --로컬대체여도 이 PC에서 돌지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  let 했음 = false;
  판.끼우기 = 명령 => { if (!했음 && / clone -q --no-checkout/.test(명령)) { 했음 = true; git(판.뿌리, 'commit', '-q', '--allow-empty', '-m', 'moved'); } return null; };
  const r = await 판.돌기({ aaa: {} });
  assert.ok(했음);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /HEAD가 바뀌었다/);
  assert.deepEqual(r.로컬부름, []);
  assert.ok(!판.명령들.some(c => c.input.includes('tok-')));
  assert.equal(new 원격.원격차단오류('x').로컬대체불가, true);
});

test('GA10 · .tmp나 그 아래가 링크면 밖에 쓰지 않고 임시 폴더에 남긴다(결과 · 백업)', t => {
  for (const 어디 of ['.tmp', '.tmp/원격오푸스워커', '.tmp/원격오푸스워커/작업']) {
    const d = 저장소(t), 밖 = 방(t, 'out');
    const id = `c-${crypto.randomBytes(6).toString('hex')}`;
    const p = path.join(d, ...어디.replace(/작업$/, id).split('/'));
    const 종류 = 윈도우 ? 'junction' : 'dir';
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.symlinkSync(밖, p, 종류);
    if (어디.endsWith('작업')) fs.symlinkSync(밖, `${p}.backup`, 종류);
    const 항목들 = 원격.묶음검사({ files: [항목('a.txt', 'remote', { status: 'M' }), { path: 'sub/del.txt', status: 'D' }] });
    const 자리 = 원격.보존하기(d, id, 항목들, { 머리: 'h', 결과: '끝' });
    t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
    assert.equal(자리, path.join(os.tmpdir(), 'synk-remote-opus-conflicts', id));
    assert.equal(읽기(자리, 'files/a.txt'), 'remote');
    assert.equal(읽기(자리, '결과.txt'), '끝\n');
    // 반영 도중 실패해도 백업이 밖으로 나가지 않고 되돌아온다.
    const { 지금 } = 원격.충돌찾기(d, git(d, 'rev-parse', 'HEAD'), 원격.로컬스냅샷(d), 항목들);
    디스크오류(1, () => 원격.반영하기(d, id, 항목들, 지금));
    assert.deepEqual([읽기(d, 'a.txt'), 읽기(d, 'sub/del.txt')], ['a1\n', 'bye\n']);
    원격.반영하기(d, id, 항목들, 지금);
    assert.equal(읽기(d, 'a.txt'), 'remote');
    assert.ok(!있음(d, 'sub/del.txt'));
    assert.deepEqual(fs.readdirSync(밖), [], 어디);
    assert.ok(!있음(os.tmpdir(), `synk-remote-opus-conflicts/${id}.backup`));
  }
});

test('GA11 · 서버에서 git add -f로 커밋한 무시 대상 파일도 되받고, 커밋하지 않은 새 파일도 함께 되받는다', 끝까지, async t => {
  const 판 = 무대(t);
  쓰기(판.뿌리, '.gitignore', '/.tmp/\nnode_modules/\n.env\n*.gen\n'); git(판.뿌리, 'commit', '-qam', 'ignore');
  const r = await 판.돌기({ aaa: { write: { 'out.gen': 'forced', 'skip.gen': 'ignored', '.tmp/x': 't', 'late.txt': 'late' }, force: ['out.gen', '.tmp/x'] } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'out.gen'), 'forced');
  assert.equal(읽기(판.뿌리, 'late.txt'), 'late');
  assert.ok(!있음(판.뿌리, 'skip.gen') && !있음(판.뿌리, '.tmp/x'));
});

test('GA12 · 파일이 폴더로, 폴더가 파일로 바뀐 결과를 반영하고, 중간에 실패하면 앞 모습으로 되돌린다', t => {
  const d = 저장소(t);
  쓰기(d, 'mod', 'old-mod\n'); 쓰기(d, 'dir/x.txt', 'x\n'); 쓰기(d, 'dir/in/y.txt', 'y\n');
  git(d, 'add', '-A'); git(d, 'commit', '-qm', 'two');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 항목들 = 원격.묶음검사({ files: [항목('dir', 'now file'), { path: 'dir/in/y.txt', status: 'D' }, { path: 'dir/x.txt', status: 'D' }, { path: 'mod', status: 'D' }, 항목('mod/deep/index.js', 'new'), 항목('z.txt', 'z')] });
  const 찾기 = 것 => 원격.충돌찾기(d, 머리, 원격.로컬스냅샷(d), 것);
  const { 충돌, 지금 } = 찾기(항목들);
  assert.deepEqual(충돌, []);
  for (const 실패번 of [1, 2, 3]) {
    디스크오류(실패번, () => 원격.반영하기(d, 'c-1', 항목들, 지금));
    assert.equal(읽기(d, 'mod'), 'old-mod\n');
    assert.deepEqual([읽기(d, 'dir/x.txt'), 읽기(d, 'dir/in/y.txt')], ['x\n', 'y\n']);
    assert.ok(!있음(d, 'z.txt'));
    assert.equal(git(d, 'status', '--porcelain'), '');
  }
  // 지울 조상을 이 PC에서 고쳤거나, 폴더에 지우지 않을 파일이 있으면 충돌이다.
  const 깨끗 = 원격.로컬스냅샷(d);
  쓰기(d, 'mod', 'human\n');
  assert.deepEqual(원격.충돌찾기(d, 머리, 깨끗, 항목들).충돌.map(c => c.path), ['mod']);
  쓰기(d, 'mod', 'old-mod\n');
  쓰기(d, 'dir/.env', '무시된 파일');
  assert.deepEqual(찾기(항목들).충돌.map(c => c.path), ['dir']);
  // 충돌을 본 뒤에 파일이 생겨도 지우지 않고 앞 모습으로 되돌린다.
  assert.throws(() => 원격.반영하기(d, 'c-1', 항목들, 지금), /다른 파일이 있다/);
  assert.deepEqual([읽기(d, 'mod'), 읽기(d, 'dir/x.txt'), 읽기(d, 'dir/in/y.txt'), 읽기(d, 'dir/.env')], ['old-mod\n', 'x\n', 'y\n', '무시된 파일']);
  fs.rmSync(path.join(d, 'dir', '.env'));
  // 조상을 지우지 않는 묶음은 여전히 충돌이다.
  assert.deepEqual(찾기([항목들.find(f => f.path === 'mod/deep/index.js')]).충돌.map(c => c.path), ['mod/deep/index.js']);
  원격.반영하기(d, 'c-2', 항목들, 찾기(항목들).지금);
  assert.deepEqual([읽기(d, 'mod/deep/index.js'), 읽기(d, 'dir'), 읽기(d, 'z.txt')], ['new', 'now file', 'z']);
});

test('GA12 · 처음부터 끝까지: 서버가 파일을 지우고 같은 이름의 폴더를 만들어 와도 반영된다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { rm: ['two.txt'], late: { 'two.txt/index.js': 'x' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'two.txt/index.js'), 'x');
});

test('GA13 · 작업 중 node_modules를 고쳐도 공용 캐시는 그대로다', 끝까지, async t => {
  const 판 = 무대(t);
  쓰기(판.캐시, 'node_modules/m/i.js', 'orig');
  const r = await 판.돌기({ aaa: { write: { 'node_modules/m/i.js': 'hacked', 'node_modules/n.js': 'new', 'ok.txt': 'ok' } } }, { 인자: ['--유지'] });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.서버집, `claude-jobs/${판.작업들()[0]}/work/node_modules/m/i.js`), 'hacked');
  assert.equal(읽기(판.캐시, 'node_modules/m/i.js'), 'orig');
  assert.ok(!있음(판.캐시, 'node_modules/n.js'));
  assert.ok(!있음(판.뿌리, 'node_modules') && 있음(판.뿌리, 'ok.txt'));
});
