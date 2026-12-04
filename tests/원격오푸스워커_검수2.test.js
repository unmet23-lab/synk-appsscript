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
// ── 9) GPT 2차 재검수(12-04 remote-opus-worker-20261204-r2) ──────────
test('재검수 GA1 · 서버에서 git rm --cached로 추적만 푼 파일은 이 PC에서 지우지 않고, 바이트가 바뀐 것만 고친 것으로 되받는다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: {
    write: { '.gitignore': '/.tmp/\nnode_modules/\n.env\na.txt\n한글/b.txt\n', '한글/b.txt': 'b-remote\n' },
    rm: ['sub/del.txt'],
    git: [['rm', '-q', '--cached', 'a.txt', '한글/b.txt'], ['commit', '-qam', 'untrack']],
  } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'a.txt'), 'a1\n', '추적만 푼 파일을 이 PC에서 지웠다');
  assert.equal(읽기(판.뿌리, '한글/b.txt'), 'b-remote\n', '추적을 풀고 고친 파일의 새 내용을 되받지 않았다');
  assert.ok(!있음(판.뿌리, 'sub/del.txt'), '서버에서 실제로 지운 파일은 지운다');
  assert.match(읽기(판.뿌리, '.gitignore'), /^a\.txt$/m);
  assert.match(r.stderr, /바뀐 파일 3개 반영/); // .gitignore · 한글/b.txt · sub/del.txt (a.txt는 빠진다)
});

test('재검수 GA2 · claude가 env -i로 띄운 데몬도 다음 계정의 로그인을 보내기 전에 claude-worker 전체를 훑어 멈춘다', 끝까지, async t => {
  const 판 = 무대(t);
  const pid파일 = `${판.서버집.replaceAll('\\', '/')}/daemon.pid`;
  let 보낼때 = null;
  판.끼우기 = 명령 => {
    if (보낼때 == null && /mkdir -m 700 "\$AUTH_DIR"/.test(명령) && /AUTH_DIR="\$AUTH_ROOT\/c-[^"]+-2"/.test(명령)) 보낼때 = 살아있나(fs.readFileSync(pid파일, 'utf8').trim());
    return null;
  };
  const r = await 판.돌기({ aaa: { limit: true, daemon: pid파일 }, bbb: {} });
  assert.equal(r.code, 0, r.stderr);
  const pid = fs.readFileSync(pid파일, 'utf8').trim();
  t.after(() => spawnSync(배시, ['-c', `kill -KILL ${pid} 2>/dev/null; true`], { windowsHide: true }));
  assert.equal(보낼때, false, '빠져나간 데몬이 살아 있는데 다음 계정의 로그인을 보냈다');
  assert.equal(살아있나(pid), false);
  assert.ok(!있음(판.잠금자리, 'coding.dirty'));
  assert.deepEqual(판.로그인들(), []);
  // 멈추기 함수는 환경변수나 세션이 아니라 사용자 전체를 본다.
  const 멈추기 = 원격.멈추기명령('c-1');
  assert.ok(멈추기.includes('ps -u claude-worker -o pid=,stat=') && 멈추기.includes('sudo -n pkill -KILL -u claude-worker'));
  assert.ok(!/environ|SYNK_REMOTE_JOB/.test(멈추기));
});

test('재검수 GA2 · 사용자 전체 멈추기는 잠금을 기다리는 다른 작업 · 나 자신 · SSH 세션은 건드리지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  let 기다림 = null, 기다림봄 = false;
  // ssh실행 가로채기는 동기라 그 안에서는 이벤트 루프가 돌지 않는다 — 기다리는 잠금 명령의 출력을 파일로 받아 그 파일을 본다(GB3).
  const 출력 = path.join(판.러너집, 'wait.out');
  const 글 = () => (fs.existsSync(출력) ? fs.readFileSync(출력, 'utf8') : '');
  판.끼우기 = 명령 => {
    if (!기다림 && /@@HAS/.test(명령)) { // 준비 명령 — 이미 잠금을 쥐었다. 이 안의 청소가 사용자 전체를 멈춘다.
      // 기다리는 잠금 명령은 runner 것이라 claude-worker 전체 멈추기에 잡히지 않는다.
      const fd = fs.openSync(출력, 'w');
      try { 기다림 = 판.잠금띄우기('c-wait', 120, '', { stdio: ['pipe', fd, 'inherit'] }); } finally { fs.closeSync(fd); }
      const 끝 = Date.now() + 15000;
      while (!/^@@WAIT$/m.test(글()) && Date.now() < 끝) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      기다림봄 = /^@@WAIT$/m.test(글());
    }
    return null;
  };
  const r = await 판.돌기({ aaa: { limit: true }, bbb: {} });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(기다림);
  assert.ok(기다림봄, `준비하는 동안 다른 작업이 잠금을 기다리지 않았다: ${글()}`);
  // 앞 작업이 놓으면 기다리던 작업이 잠금을 잡는다(그 사이 여러 번의 멈추기에 죽지 않았다).
  await 나올때까지(글, /^@@LOCKED$/m);
  기다림.stdin.end();
  await 기다림.닫힘();
  assert.ok(!있음(판.잠금자리, 'coding.dirty'));
});

test('재검수 GA2 · 못 멈추면 coding.dirty를 남기고, 로그인 쓰기는 남은 프로세스를 모두 멈춘 뒤에만 한다 · 잠금 명령은 멈춘 뒤에 로그인을 지운다', 끝까지, async t => {
  const 판 = 무대(t);
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  const 쥠 = await 판.잠금쥐기(t, 'c-1');
  const 하나 = 떠돌이(t, 판);
  const 명령 = 원격.로그인쓰기명령('c-1', 판.덧);
  const 입력 = JSON.stringify({ '.credentials.json': '{}' });
  const 못 = 판.셸(`${못죽임}${명령}`, { input: 입력 });
  assert.equal(못.status, 93, 못.stderr);
  assert.ok(있음(판.잠금자리, 'coding.dirty'), '못 멈췄다는 표식을 남기지 않았다');
  assert.ok(!있음(판.서버집, 'ram-auth/c-1-1'), '남은 프로세스가 있는데 로그인을 썼다');
  assert.ok(살아있나(하나));
  const 됨 = 판.셸(명령, { input: 입력 });
  assert.equal(됨.status, 0, 됨.stderr);
  assert.equal(살아있나(하나), false);
  assert.ok(!있음(판.잠금자리, 'coding.dirty'));
  assert.deepEqual(판.로그인들(), ['c-1-1']);
  // 로그인 파일은 claude-worker로 내려가서 쓴다(시도 자리는 runner가 만들고 넘긴다).
  assert.ok(판.sudo들().some(x => x === '-n chown claude-worker:claude-worker ' + `${판.인증루트}/c-1-1`), JSON.stringify(판.sudo들()));
  assert.ok(판.sudo들().some(x => /^-n -u claude-worker env -i HOME=\S+\/claude-jobs\/c-1\/home PATH=.* node -e /.test(x)));
  fs.rmSync(path.join(판.서버집, 'ram-auth', 'c-1-1'), { recursive: true });
  await 쥠.놓기();

  // 잠금 명령이 @@CLEAN_RELEASE 없이 끊기면 잠금을 놓기 전에 sudo로 남은 프로세스를 멈추고 모든 시도의 로그인을 지우며, 못 멈추면 표식을 남긴다.
  for (const [앞, 멈춤] of [[못죽임, false], ['', true]]) {
    const 떠 = 떠돌이(t, 판);
    const 잠금 = 판.잠금띄우기('c-2', 5, 앞);
    let 글 = '';
    잠금.stdout.on('data', d => { 글 += d; });
    await 나올때까지(() => 글, /^@@LOCKED$/m);
    쓰기(판.서버집, 'ram-auth/c-2-1/.credentials.json', 'x');
    쓰기(판.서버집, 'ram-auth/c-2-2/.credentials.json', 'x');
    잠금.stdin.end();
    await 잠금.닫힘();
    assert.deepEqual(판.로그인들(), [], 앞);
    assert.equal(있음(판.잠금자리, 'coding.dirty'), !멈춤, 앞);
    assert.equal(살아있나(떠), !멈춤, 앞);
  }
});

test('재검수 GA9 · 계정을 바꿀 때마다 서버의 로그인 자리가 따로다(<작업ID>-<시도>)', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { limit: true, refresh: 500 }, bbb: {} });
  assert.equal(r.code, 0, r.stderr);
  const 자리 = 판.기록().filter(x => x.dir).map(x => [x.who, path.basename(x.dir)]);
  const 작업 = /^(c-\d+-[0-9a-f]{8})-\d+$/.exec(자리[0][1])[1];
  assert.ok(자리.every(([who, d]) => d === `${작업}-${who === 'aaa' ? 1 : 2}`), JSON.stringify(자리));
  const 쓴자리 = 판.명령들.filter(c => /mkdir -m 700 "\$AUTH_DIR"/.test(c.명령)).map(c => /AUTH_DIR="\$AUTH_ROOT\/(c-[^"]+)"/.exec(c.명령)[1]);
  assert.deepEqual(쓴자리, [`${작업}-1`, `${작업}-2`]);
  assert.equal(판.표('aaa'), 'tok-aaa-new');
  assert.deepEqual(판.로그인들(), []);
  assert.throws(() => 원격.로그인쓰기명령('c-1', { 시도: 0 }), /시도 번호/);
});

test('재검수 GA3 · 잠금을 기다리는 사이 이 PC의 HEAD가 바뀌면 잠금을 잡은 뒤 아무것도 보내지 않고 멈추고, --로컬대체로도 돌지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  판.스폰끼우기 = 명령 => { if (/@@LOCKED/.test(명령)) git(판.뿌리, 'commit', '-q', '--allow-empty', '-m', 'moved'); };
  const r = await 판.돌기({ aaa: {} });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /잠금을 기다리는 동안 이 PC의 HEAD가 바뀌었다/);
  assert.deepEqual(r.로컬부름, []);
  assert.deepEqual(판.명령들.map(c => c.명령).filter(c => c !== '@@잠금끝').length, 1, '잠금 말고 다른 명령을 보냈다');
  assert.deepEqual(판.기록(), []);
});

test('재검수 GA12 · 잠금을 기다리다 시간이 다 된 사이 HEAD가 바뀌면 --로컬대체여도 이 PC에서 돌지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const 앞 = 판.잠금띄우기('c-other', 5);
  t.after(() => { try { 앞.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  let 앞글 = '';
  앞.stdout.on('data', d => { 앞글 += d; });
  await 나올때까지(() => 앞글, /^@@LOCKED$/m);
  판.스폰끼우기 = 명령 => { if (/@@LOCKED/.test(명령)) git(판.뿌리, 'commit', '-q', '--allow-empty', '-m', 'moved'); };
  const r = await 판.돌기({ aaa: {} }, { 덧: { 잠금대기초: 1 } });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /HEAD가 바뀌어 이 PC에서 대신 돌지도 않는다 · 서버의 작업 잠금을 잡지 못했다/);
  assert.deepEqual(r.로컬부름, []);
  // HEAD가 그대로면 같은 경우에 이 PC에서 대신 돈다(대조).
  판.스폰끼우기 = null;
  const 대조 = await 판.돌기({ aaa: {} }, { 덧: { 잠금대기초: 1 } });
  assert.equal(대조.로컬부름.length, 1, 대조.stderr);
  앞.stdin.end();
  await 앞.닫힘();
});

test('재검수 GA8 · 되받기는 한 SSH 안에서 멈춤 확인 → auth status → 다시 멈춤 확인 → 읽기를 잇고, 판정한 뒤 따로 지운다(r3 GA5 · GA15)', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { refresh: 500 } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(판.표('aaa'), 'tok-aaa-new');
  const 회수 = 판.명령들.filter(c => /claude auth status/.test(c.명령));
  assert.equal(회수.length, 1);
  const 글 = 회수[0].명령;
  const 자리들 = ['coding lock not held', 'synk_stop </dev/null || {', 'sudo -n -u claude-worker env -i', 'claude auth status', 'L=$(synk_alive) && [ -z "$L" ] || { rm -f "$AS_OUT"', '@@AUTH_ERR', '.credentials.json', '@@PULL_OK'].map(x => 글.indexOf(x));
  assert.ok(자리들.every((x, i) => x > 0 && (i === 0 || x > 자리들[i - 1])), JSON.stringify(자리들));
  assert.ok(!글.includes('rm -rf "$AUTH_DIR"') && !/\| *head/.test(글), '되받기 안에서 로그인을 지우거나 파이프로 종료 코드를 버린다');
  assert.ok(글.includes('AS_OUT=$(mktemp "$LOCK_DIR/.auth-status.XXXXXX")'), 'auth status 출력을 claude-worker가 열 수 있는 자리에 받는다');
  // 되받은 뒤 로그인 자리를 따로 지우는 명령을 보낸다.
  const 회수번 = 판.명령들.indexOf(회수[0]);
  assert.ok(판.명령들.findIndex((c, i) => i > 회수번 && /rm -rf "\$AUTH_DIR"\n\[ ! -e "\$AUTH_DIR" \] && \[ ! -L "\$AUTH_DIR" \] && echo "@@READY"/.test(c.명령)) > 회수번);
  assert.equal(판.기록().filter(x => x.auth).length, 3);
});

test('재검수 GA8 · 처음 계정과 되받을 때 모두 조직 정보가 있고 같아야만 이 PC의 로그인을 덮는다', 끝까지, async t => {
  // 조직 정보: 양쪽 다 있는 칸은 모두 같아야 하고, 적어도 한 칸은 양쪽에 있어야 한다.
  assert.equal(원격.조직같음({ orgId: 'o' }, { orgId: 'o', orgName: 'x' }), true);
  assert.equal(원격.조직같음({ orgName: 'n' }, { orgName: 'n' }), true);
  assert.equal(원격.조직같음({ orgId: 'o' }, { orgId: 'o', orgName: 'x' }), true);
  assert.equal(원격.조직같음({ orgId: 'o', orgName: 'n' }, { orgId: 'o', orgName: 'm' }), true); // r3 GA6: orgId가 같으면 표시 이름이 바뀌어도 같다
  assert.equal(원격.조직같음({ orgId: 'o' }, { orgId: 'p' }), false);
  assert.equal(원격.조직같음({ orgId: 'o' }, { orgName: 'n' }), false);
  assert.equal(원격.조직같음({}, {}), false);
  assert.equal(원격.조직같음({ orgId: null, orgName: null }, { orgId: null, orgName: null }), false);
  const 판 = 무대(t);
  for (const a of 판.계정들) Object.assign(a, { orgId: null, orgName: null });
  const r = await 판.돌기({ aaa: { refresh: 500, noOrg: true, account: { organization: null } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(판.표('aaa'), 'tok-aaa', '조직 정보가 없는데 이 PC의 로그인을 덮었다');
  assert.match(r.stderr, /같은 계정인지 확인되지 않아 되받지 않는다\(조직 정보가 비었거나 처음 계정과 다르다\)/);
  assert.deepEqual(판.로그인들(), []);
  비밀샘없음(판, r);
});

test('재검수 GA10 · 운영 명령은 환경변수로 로그인 자리를 바꾸거나 tmpfs 검사를 건너뛰지 못하고, 시험 자리는 node --test 안에서만 받는다', 끝까지, async t => {
  const 소스 = fs.readFileSync(path.join(__dirname, '..', 'tools', '원격오푸스워커.js'), 'utf8');
  assert.ok(!소스.includes('SYNK_REMOTE_AUTH_ROOT'), '환경변수로 로그인 자리를 바꾸는 길이 남았다');
  const 기본 = 원격.로그인쓰기명령('c-1');
  assert.ok(기본.includes(`AUTH_ROOT='${원격.인증뿌리}'`));
  assert.ok(기본.includes('[ "$(stat -f -c %T "$AUTH_ROOT")" = "tmpfs" ] || {'));
  assert.ok(!/SYNK_|-z "\$\{/.test(기본));
  // 시험 자리도 tmpfs 검사를 그대로 받는다 — 서버 환경변수를 줘도 건너뛰지 않는다.
  const 판 = 무대(t);
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  const 쥠 = await 판.잠금쥐기(t, 'c-1');
  fs.writeFileSync(path.join(판.빈, 'stat'), '#!/bin/bash\necho ext2/ext3\n', { mode: 0o755 });
  const 막힘 = 판.셸(원격.로그인쓰기명령('c-1', 판.덧), { input: '{}', env: { ...판.서버환경(), SYNK_REMOTE_AUTH_ROOT: 판.인증루트 } });
  assert.equal(막힘.status, 95, 막힘.stderr);
  assert.deepEqual(판.로그인들(), []);
  await 쥠.놓기();
  for (const [열쇠, 기본] of [['작업루트', 원격.작업뿌리], ['미러루트', 원격.미러뿌리], ['노드캐시', 원격.노드캐시뿌리]]) {
    assert.ok(기본.startsWith('/opt/synk-worker/claude-') && 기본 === { 작업루트: '/opt/synk-worker/claude-jobs', 미러루트: '/opt/synk-worker/claude-repo.git', 노드캐시: '/opt/synk-worker/claude-node-cache' }[열쇠]);
  }
  // node --test 밖에서는 시험 자리를 받지 않는다.
  const 원래 = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    assert.throws(() => 원격.로그인쓰기명령('c-1', { 인증루트: '/tmp/x' }), /dev\/shm/);
    assert.throws(() => 원격.로그인쓰기명령('c-1', { 잠금루트: '/tmp/x' }), /claude-lock/);
    assert.throws(() => 원격.로그인쓰기명령('c-1', { 작업루트: '/tmp/x' }), /claude-jobs/);
    assert.throws(() => 원격.준비명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 원본주소: null, 미러루트: '/tmp/x' }), /claude-repo\.git/);
    assert.throws(() => 원격.작업본명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 앞길: '', 노드캐시: '/tmp/x' }), /claude-node-cache/);
    let 잠금글 = null;
    const r = await 판.돌기({ aaa: {} }, { 인자: [], 덧: { ssh스폰: (주소, 명령) => { 잠금글 = 명령; throw new Error('여기까지'); } } });
    assert.equal(r.code, 1);
    assert.ok(잠금글.includes(원격.인증뿌리) && !잠금글.includes(판.인증루트), '시험 밖에서 시험 로그인 자리를 받았다');
    assert.ok(잠금글.includes(`LOCK_DIR='${원격.잠금뿌리}'`) && !잠금글.includes(판.잠금루트), '시험 밖에서 시험 잠금 자리를 받았다');
    assert.ok(잠금글.includes(`JOBS_ROOT='${원격.작업뿌리}'`) && 잠금글.includes(`MIRROR='${원격.미러뿌리}'`) && !잠금글.includes(판.작업루트), '시험 밖에서 시험 작업 자리를 받았다');
  } finally { if (원래 === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = 원래; }
});

test('재검수 GA4 · origin도 ~/repo도 미러도 없으면 빈 미러를 만들고 묶음으로 채워 돈다', 끝까지, async t => {
  const 판 = 무대(t, { 서버저장소: false });
  assert.equal(spawnSync('git', ['remote'], { cwd: 판.뿌리, encoding: 'utf8', windowsHide: true }).stdout.trim(), '');
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'n.txt'), 'n');
  assert.ok(판.명령들.some(c => /^# v\d git bundle/.test(c.input)), '묶음을 보내지 않았다');
  assert.equal(git(판.미러, 'rev-parse', 'refs/synk-base/last'), git(판.뿌리, 'rev-parse', 'HEAD'));
  assert.ok(!원격.준비명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 원본주소: null }).includes('exit 91'));
});

test('재검수 GA5 · pin_id 열이 없는 예전 빈 고정 표도 같은 잠금 안에서 열을 더하고 고정을 적는다', async t => {
  const { DatabaseSync } = require('node:sqlite');
  const 파일 = path.join(방(t, 'oldpin'), 'pin.sqlite');
  const 옛 = new DatabaseSync(파일);
  옛.exec('CREATE TABLE active_pin (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, kind TEXT NOT NULL, config_dir TEXT, alias TEXT NOT NULL, sub_hash TEXT, updated_at TEXT NOT NULL)');
  옛.close();
  const 가 = { 이름: 'a', configDir: 설정방, folder: 'a', email: 'a@example.com', orgId: 'oa' };
  const { code: 결과, stderr } = await 조용히(() => 원격.원자고정저장(파일, 가));
  assert.equal(결과.새로, true, stderr);
  assert.ok(결과.고정.pinId);
  assert.deepEqual(오푸스.고정계정읽기(파일), 결과.고정);
  const 다시 = new DatabaseSync(파일);
  try { assert.ok(다시.prepare('PRAGMA table_info(active_pin)').all().some(c => c.name === 'pin_id')); } finally { 다시.close(); }
  assert.deepEqual(원격.원자고정저장(파일, { ...가, 이름: 'b', configDir: null, email: 'b@example.com' }), { 새로: false, 고정: 결과.고정 });
});

test('재검수 GA6 · 원래 빈자리에 반영 직전 새로 생긴 빈 폴더는 지우지 않고 충돌로 멈춘다', t => {
  const d = 저장소(t);
  const 항목들 = 원격.묶음검사({ files: [항목('새자리', 'x'), 항목('z.txt', 'z')] });
  const { 충돌, 지금 } = 원격.충돌찾기(d, git(d, 'rev-parse', 'HEAD'), 원격.로컬스냅샷(d), 항목들);
  assert.deepEqual(충돌, []);
  fs.mkdirSync(path.join(d, '새자리'));
  assert.throws(() => 원격.반영하기(d, 'c-1', 항목들, 지금), /새 폴더가 생겼다: 새자리/);
  assert.ok(fs.statSync(path.join(d, '새자리')).isDirectory(), '남의 새 폴더를 지웠다');
  assert.ok(!있음(d, 'z.txt'));
  assert.ok(!fs.readdirSync(d).some(f => f.startsWith('.synk-remote-')));
});
