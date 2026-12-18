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
/**
 * 진짜로 잠금을 쥔 작업의 멈추기 대조. 실제 워커(두번시켜보기)처럼, synk_stop이 멈춤을 확인하지 못해 낸 1만 한 번 더 시켜 본다.
 * 잠금 확인이 막은 판정(92)과 그 밖의 종료는 다시 시키지 않는다. 두 번 다 실패하면 두 판의 종료 코드와 표준 오류를 메시지로 남긴다.
 * 12-18 윈도우 CI에서 잠금 확인은 지나고(92가 아니다) synk_stop만 1로 빠진 일이 있었다. 시험이 10.6초 만에 끝나 남은 프로세스를
 * 끝까지 죽이다 실패한 꼴(그 되풀이만 10초를 넘긴다)은 아니었고, 다시 돌리니 통과했다.
 */
const 멈추기대조 = (판, id) => {
  const 판들 = [];
  do 판들.push(판.셸(원격.멈추기명령(id, 판.덧))); while (판들.length < 2 && 판들.at(-1).status === 1);
  return { status: 판들.at(-1).status, 글: 판들.map((r, i) => `${i + 1}번째 종료 ${r.status} · ${String(r.stderr || '').trim()}`).join(' / ') };
};
// ── 10a) GPT r3 · Fable r4 설계/격리/기준 인덱스 ─────────────────────
test('r3 GA1 · GA12 · Fable r4 · 모든 SSH가 runner로 열리고 쥔 작업은 runner 전용 자리에만 적힌다 · claude-worker 쪽 위조나 링크는 믿지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: {} });
  assert.equal(r.code, 0, r.stderr);
  // 하네스의 ssh실행 · ssh스폰은 사용자를 받지 않는다 — 원격 워커가 사용자를 고를 길이 없고, 실제로는 일꾼서버.ssh인자(runner)만 쓴다.
  assert.ok(판.명령들.filter(c => c.명령 !== '@@잠금끝').length > 5);
  assert.ok(판.명령들.every(c => !c.명령.includes('.lockers')) && !소스글().includes('.lockers'), '.lockers가 남았다');
  assert.ok(!있음(판.서버집, 'claude-jobs/.lockers') && !있음(판.서버집, 'claude-jobs/.coding.owner') && !있음(판.서버집, 'claude-jobs/.dirty-stop'));
  assert.ok(fs.existsSync(path.join(잠금자리(판), 'coding.lock')) && !fs.existsSync(path.join(잠금자리(판), 'coding.owner')));
  assert.equal(일꾼서버.ssh인자('1.2.3.4', { 사용자: 일꾼서버.사용자 }).at(-1), 'runner@1.2.3.4');
  // 위조와 링크는 실제로 다른 작업(c-other)이 flock을 쥔 채로 본다 — 잠금이 비어서 막힌 것과 가른다(CB1).
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-other'), { recursive: true });
  const 쥠 = await 판.잠금쥐기(t, 'c-other');
  const 대조 = 멈추기대조(판, 'c-other');
  assert.equal(대조.status, 0, `대조: 진짜로 쥔 작업은 통과해야 한다 · ${대조.글}`);
  // claude-worker 구역에 예전 자리의 표시를 적어도(위조) 잠금을 쥔 것으로 보지 않는다.
  쓰기(판.서버집, 'claude-jobs/.coding.owner', 'c-1');
  assert.equal(판.셸(원격.멈추기명령('c-1', 판.덧)).status, 92, '예전 자리의 위조 표시를 믿었다');
  if (!윈도우) {
    // runner 전용 표시를 claude-worker 쪽 파일로 가는 링크로 바꾸면, 내용이 쥔 작업과 같아도 막는다.
    const 가짜 = path.join(판.서버집, 'owner');
    const 표시 = path.join(잠금자리(판), 'coding.owner');
    fs.writeFileSync(가짜, 'c-other');
    fs.rmSync(표시);
    fs.symlinkSync(가짜, 표시);
    assert.equal(판.셸(원격.멈추기명령('c-other', 판.덧)).status, 92, '링크로 바꾼 표시를 믿었다');
    fs.rmSync(표시);
    fs.writeFileSync(표시, 'c-other');
    const 걷은뒤 = 멈추기대조(판, 'c-other');
    assert.equal(걷은뒤.status, 0, `대조: 링크를 걷으면 다시 통과한다 · ${걷은뒤.글}`);
  }
  await 쥠.놓기();
});

test('Fable r4 P2 · 잠금 확인은 쥔 작업 표시만이 아니라 coding.lock에 실제로 살아 있는 flock까지 본다(죽은 잠금 셸의 낡은 표시는 막는다)', 끝까지, async t => {
  const 판 = 무대(t);
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  const 줄 = 원격.잠금확인줄('c-1', 판.덧);
  assert.match(줄, /flock -n -E 75 "\$LOCK_DIR\/coding\.lock" true && false \|\| \[ \$\? = 75 \]/);
  // ① 표시는 맞지만 아무도 flock을 쥐지 않았다(잠금 셸이 강제로 죽고 coding.owner만 남은 모양).
  쓰기(판.러너집, 'claude-lock/coding.lock', '');
  쓰기(판.러너집, 'claude-lock/coding.owner', 'c-1');
  const 떠 = 떠돌이(t, 판);
  for (const 명령 of [원격.멈추기명령('c-1', 판.덧), 원격.로그인쓰기명령('c-1', 판.덧), 원격.정리명령('c-1', { 남김: true, ...판.덧 }), 원격.회수명령('c-1', 판.덧),
    원격.클로드명령({ 작업ID: 'c-1', 앞길: '', args: ['auth', 'status'], ...판.덧 })]) {
    const r = 판.셸(명령, { input: '{}' });
    assert.equal(r.status, 92, `${명령.slice(0, 60)}: ${r.stderr}`);
    assert.match(r.stderr, /coding lock not held/);
  }
  assert.ok(살아있나(떠), '잠금 없이 사용자 전체를 멈췄다');
  assert.deepEqual(판.로그인들(), []);
  // ② 진짜 잠금 셸을 SIGKILL로 죽여 coding.owner가 낡아 남아도 곧바로 막는다.
  const 잠금 = 판.잠금띄우기('c-2', 5);
  let 글 = '';
  잠금.stdout.on('data', d => { 글 += d; });
  await 나올때까지(() => 글, /^@@LOCKED$/m);
  const 쥔동안 = 멈추기대조(판, 'c-2');
  assert.equal(쥔동안.status, 0, `쥔 동안에는 통과해야 한다 · ${쥔동안.글}`);
  잠금.kill('SIGKILL');
  await 잠금.닫힘();
  await 잠깐(200);
  assert.equal(fs.readFileSync(path.join(잠금자리(판), 'coding.owner'), 'utf8'), 'c-2', '낡은 표시가 남는 모양을 재현하지 못했다');
  assert.equal(판.셸(원격.멈추기명령('c-2', 판.덧)).status, 92, '죽은 잠금 셸의 낡은 표시를 믿었다');
  // ③ flock 명령이 없거나 다른 까닭으로 실패해도(충돌 75가 아니면) 막는다.
  const 쥠 = await 판.잠금쥐기(t, 'c-1');
  const 쥔대조 = 멈추기대조(판, 'c-1');
  assert.equal(쥔대조.status, 0, 쥔대조.글);
  assert.equal(판.셸(`flock() { return 127; }\n${원격.멈추기명령('c-1', 판.덧)}`).status, 92, 'flock이 없는데 통과했다');
  await 쥠.놓기();
});

test('r3 GA1 · GA12 · 잠금 명령은 @@CLEAN_RELEASE를 받으면 그대로 놓고, 없이 끊기면 놓기 전에 sudo로 멈추고 로그인을 지운다', 끝까지, async t => {
  const 판 = 무대(t);
  for (const 깨끗 of [true, false]) {
    const 떠 = 떠돌이(t, 판);
    const 잠금 = 판.잠금띄우기('c-9', 5);
    let 글 = '';
    잠금.stdout.on('data', d => { 글 += d; });
    await 나올때까지(() => 글, /^@@LOCKED$/m);
    assert.equal(fs.readFileSync(path.join(잠금자리(판), 'coding.owner'), 'utf8'), 'c-9');
    if (!윈도우) {
      assert.equal(fs.statSync(path.join(잠금자리(판), 'coding.owner')).mode & 0o777, 0o600);
      assert.equal(fs.statSync(path.join(잠금자리(판), 'coding.lock')).mode & 0o777, 0o600);
      assert.equal(fs.statSync(잠금자리(판)).mode & 0o777, 0o700, '잠금 자리를 claude-worker가 읽을 수 있다');
    }
    쓰기(판.서버집, 'ram-auth/c-9-1/.credentials.json', 'x');
    잠금.stdin.end(깨끗 ? '@@CLEAN_RELEASE\n' : '');
    await 잠금.닫힘();
    assert.match(글, /^@@RELEASED$/m);
    assert.ok(!fs.existsSync(path.join(잠금자리(판), 'coding.owner')));
    // 깨끗이 놓으면 이 PC가 이미 정리를 확인했다 — 서버가 다시 멈추지 않는다.
    assert.deepEqual(판.로그인들(), 깨끗 ? ['c-9-1'] : [], String(깨끗));
    assert.equal(살아있나(떠), 깨끗, String(깨끗));
    fs.rmSync(path.join(판.서버집, 'ram-auth'), { recursive: true, force: true });
  }
});

test('Fable r4 P1-2 · 멈추기에는 init.scope · sshd 같은 예외가 없고, 사용자 slice · crontab · pkill -TERM/-KILL로 이름 · cgroup과 상관없이 모두 죽인다', 끝까지, async t => {
  const 판 = 무대(t);
  const 함수 = 원격.멈추기함수;
  assert.ok(!/init\.scope|cgroup|sshd|systemd"|sd-pam|\.lockers|keep=|synk_list|kill -TERM \$L|kill -KILL \$L/.test(함수), `예외나 예전 훑기가 남았다:\n${함수}`);
  assert.ok(함수.includes('sudo -n systemctl stop "user-${U}.slice"') && 함수.includes('U=$(id -u claude-worker) || return 1'));
  assert.ok(함수.includes('sudo -n crontab -r -u claude-worker'));
  assert.ok(함수.includes('sudo -n pkill -TERM -u claude-worker') && 함수.includes('sudo -n pkill -KILL -u claude-worker'));
  assert.ok(함수.includes('ps -u claude-worker -o pid=,stat='));
  assert.ok(함수.includes(': > "$LOCK_DIR/coding.dirty"') && 함수.includes('rm -f "$LOCK_DIR/coding.dirty"'));
  await 판.잠금쥐기(t, 'c-1');
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  // 이름을 sshd로 바꾸고 TERM을 무시하는 프로세스 · env -i로 빠져나간 데몬을 claude-worker 구역에 남긴다.
  fs.mkdirSync(path.join(판.서버집, 'disguise'));
  const 띄움 = 판.cw셸('s=$(command -v bash); cp "$s" disguise/sshd || exit 1; ( "$PWD/disguise/sshd" -c "trap \'\' TERM; while :; do sleep 0.2; done" </dev/null >/dev/null 2>&1 & echo $! > disguise/pid )');
  assert.equal(띄움.status, 0, 띄움.stderr);
  const pid = fs.readFileSync(path.join(판.서버집, 'disguise', 'pid'), 'utf8').trim();
  t.after(() => spawnSync(배시, ['-c', `kill -KILL ${pid} 2>/dev/null; true`], { windowsHide: true }));
  const 떠 = 떠돌이(t, 판);
  await 잠깐(300);
  const 표 = 판.셸('ps -u claude-worker -o pid=,stat=').stdout;
  assert.match(표, new RegExp(`^${pid} \\S+$`, 'm'), `claude-worker 프로세스로 보이지 않는다: ${표}`);
  const r = 판.셸(원격.멈추기명령('c-1', 판.덧));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^@@STOPPED_OK$/m);
  assert.equal(살아있나(pid), false, 'sshd로 이름을 바꾸고 TERM을 무시한 프로세스가 살아남았다');
  assert.equal(살아있나(떠), false, 'env -i로 빠져나간 데몬이 살아남았다');
  const 부름 = 판.sudo들();
  for (const 꼴 of [/^-n systemctl stop user-1001\.slice$/, /^-n crontab -r -u claude-worker$/, /^-n pkill -TERM -u claude-worker$/, /^-n pkill -KILL -u claude-worker$/]) {
    assert.ok(부름.some(x => 꼴.test(x)), `${꼴}: ${JSON.stringify(부름)}`);
  }
  assert.ok(부름.findIndex(x => /pkill -TERM/.test(x)) < 부름.findIndex(x => /pkill -KILL/.test(x)), 'TERM보다 KILL을 먼저 보냈다');
  // ps 자체가 실패하면(1이 아닌 실패이거나, 1인데 출력이 있으면) 없다고 보지 않는다.
  for (const 가짜 of ['ps() { return 2; }', 'ps() { echo "1 S"; return 1; }', 'id() { return 1; }']) {
    const 실패 = 판.셸(`${가짜}\n${함수}\nsynk_alive; echo "rc=$?"`, { env: { ...판.서버환경() } });
    assert.match(실패.stdout, /rc=1\s*$/, 가짜);
  }
  const 없음 = 판.셸(`ps() { return 1; }\n${함수}\nL=$(synk_alive); echo "rc=$? [$L]"`);
  assert.match(없음.stdout, /rc=0 \[\]/);
  const 좀비 = 판.셸(`ps() { printf ' 11 S\\n 12 Z\\n 13 X\\n 14 Ss\\n'; }\n${함수}\nsynk_alive | tr '\\n' ' '`);
  assert.equal(좀비.stdout.trim(), '11 14');
});

test('Fable r4 P1-1 · claude는 runner SSH에서 sudo -n -u claude-worker env -i로 곧바로 내려가 작업별 HOME · /bin/sh로 돌아 ~/.bashrc · ~/.ssh/rc 같은 지속 스크립트를 읽지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  // 예전 판이 claude-worker 집에 남겼을 법한 지속 스크립트 — 읽히면 표시 파일을 만든다.
  const 표시 = `${판.서버집.replaceAll('\\', '/')}/persisted-ran`;
  for (const f of ['.bashrc', '.profile', '.bash_profile', '.ssh/rc']) 쓰기(판.서버집, f, `touch '${표시}'\n`);
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!fs.existsSync(표시), '지속 스크립트가 돌았다');
  const 기록 = 판.기록();
  assert.ok(기록.length >= 3);
  for (const x of 기록.filter(y => y.auth || y.run)) {
    assert.match(x.home, /[\\/]claude-jobs[\\/]c-\d+-[0-9a-f]{8}[\\/]home$/, '작업별 HOME이 아니다');
    assert.deepEqual([x.keys, x.leak], [[], []], 'runner의 환경이 넘어갔다');
  }
  // claude를 띄우는 명령 — 잠금 확인 뒤 sudo로 곧바로 내려가고, bash · 로그인 셸 · su를 거치지 않는다.
  const 띄움 = 판.명령들.filter(c => /'auth' 'status'|'-p' '--model'/.test(c.명령)).map(c => c.명령);
  assert.ok(띄움.length >= 2);
  for (const 글 of 띄움) {
    const 끝줄 = 글.trim().split('\n').at(-1);
    assert.match(끝줄, /^cd \/ && exec sudo -n -u claude-worker env -i HOME="\$JOB_DIR\/home" PATH="\$PATH" CLAUDE_CONFIG_DIR="\$AUTH_DIR" SYNK_REMOTE_JOB=c-\S+ DISABLE_AUTOUPDATER=1 \/bin\/sh -c 'cd "\$1" \|\| exit 97; shift; exec "\$@"' sh "\$JOB_DIR\/work" /);
    assert.ok(!/bash -c|bash -l|sudo -i|sudo -s|su -|runuser|\.bashrc|\.profile/.test(글), 글);
    차례로(글, ['coding lock not held', 'exec 8>&-', 'exec sudo'], 'claude 띄우기');
  }
  // runner로 들어간 SSH 말고는 claude-worker가 실행하는 길이 sudo -u뿐이다.
  const 내려감 = 판.sudo들().filter(x => /^-n -u /.test(x));
  assert.ok(내려감.length > 3 && 내려감.every(x => /^-n -u claude-worker (true|env -i HOME=\S+ PATH=.* )/.test(x)), JSON.stringify(내려감));
});

test('Fable r4 · 권한 상승 차단 · 회수글은 runner가 아니라 sudo -n -u claude-worker env -i로 내려가서 돌고, 작업 폴더는 claude를 띄우기 전에 넘긴다', 끝까지, async t => {
  const 판 = 무대(t);
  쓰기(판.뿌리, 'a.txt', 'local edit\n');
  const r = await 판.돌기({ aaa: { write: { 'b.txt': 'b' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'b.txt'), 'b');
  const 회수 = 판.명령들.find(c => /SYNK_JOB_DIR=/.test(c.명령));
  assert.ok(회수 && 회수.input.includes('process.env.SYNK_JOB_DIR'), '회수글을 회수 명령으로 보내지 않았다');
  const 줄 = 회수.명령.trim().split('\n');
  assert.equal(줄.at(-1), 'cd / && exec sudo -n -u claude-worker env -i HOME="$JOB_DIR/home" PATH="$PATH" SYNK_JOB_DIR="$JOB_DIR" node -');
  const 글 = 회수.명령;
  차례로(글, ['coding lock not held', 'synk_stop </dev/null ||', 'exec sudo'], '잠금 · 멈추기를 확인하기 전에 내려갔다');
  assert.ok(!/^\s*(exec )?node -$/m.test(글), 'runner로 node를 돌린다');
  assert.ok(판.sudo들().some(x => /^-n -u claude-worker env -i HOME=\S+\/home PATH=.* SYNK_JOB_DIR=\S+\/claude-jobs\/c-\S+ node -$/.test(x)));
  // 회수글은 $HOME에 기대지 않고, 넘겨받은 작업 폴더 이름이 이 작업이 아니면 아무것도 읽지 않는다.
  const 회수글 = 원격.회수글({ 작업ID: 'c-1', 기준: 'a'.repeat(40) });
  assert.ok(!회수글.includes('process.env.HOME') && 회수글.includes('path.basename(J)!=="c-1"'));
  const 남의 = 판.셸('exec node -', { input: 회수글, env: { ...판.서버환경(), SYNK_JOB_DIR: `${판.작업루트}/c-2` } });
  assert.match(남의.stdout, /^@@SYNK \{"error":"job dir"\}/m);
  // 작업 폴더는 빈 채로 넘기고(저장소 내용을 chown -hR로 훑지 않는다), 꺼내기와 미커밋 변경의 기준 커밋은 claude를 띄우기 전에 claude-worker로 내려가서 한다.
  const 차례 = 판.명령들.map(c => (/ clone -q --no-checkout/.test(c.명령) ? '작업본' : /@@BASE/.test(c.명령) ? '변경쓰기' : /'-p' '--model'/.test(c.명령) ? '본실행' : null)).filter(Boolean);
  assert.deepEqual(차례, ['작업본', '변경쓰기', '본실행']);
  const 작업본 = 판.명령들.find(c => / clone -q --no-checkout/.test(c.명령)).명령;
  const 변경쓰기 = 판.명령들.find(c => /@@BASE/.test(c.명령)).명령;
  assert.ok(!/chown -hR|chown -R/.test(작업본 + 변경쓰기), '저장소 내용을 통째로 chown한다');
  const 넘김 = 'sudo -n chown claude-worker:claude-worker "$JOB_DIR" "$JOB_DIR/home" </dev/null && sudo -n chmod 700 "$JOB_DIR" "$JOB_DIR/home" </dev/null';
  차례로(작업본, [넘김, 'git -c safe.directory'], '꺼낸 뒤에 넘긴다');
  assert.match(작업본, /^cd \/ && sudo -n -u claude-worker env -i HOME="\$JOB_DIR\/home" PATH="\$PATH" \/bin\/sh -c '[^'\n]*git -c safe\.directory="\$2" clone -q --no-checkout[^'\n]*git checkout -q --detach [0-9a-f]+;[^'\n]*cp -a "\$3\/node_modules" node_modules[^'\n]*' sh "\$JOB_DIR" "\$M" "\$NODE_CACHE"$/m, 'runner 권한으로 꺼낸다');
  assert.ok(!/^\s*git (clone|checkout|config)/m.test(작업본) && !/^\s*(cd "\$JOB_DIR\/work"|node -e)/m.test(작업본 + 변경쓰기), 'runner로 작업 폴더에서 git이나 node를 돌린다');
  assert.ok(!작업본.includes('.base-index'), '미커밋 변경을 쓰기 전에 기준 인덱스를 남겼다');
  assert.match(변경쓰기, /^b=\$\(cd \/ && sudo -n -u claude-worker env -i HOME="\$JOB_DIR\/home" PATH="\$PATH" \/bin\/sh -c '[^'\n]*node -e "\$2" "\$1\/work"; git add -A [^'\n]*commit -q [^'\n]*; git rev-parse HEAD' sh "\$JOB_DIR" /m);
  차례로(변경쓰기, ['git rev-parse HEAD', '.base-index.', '@@BASE'], '기준 인덱스를 커밋 전에 남겼다');
  assert.ok(판.sudo들().some(x => new RegExp(`^-n chown claude-worker:claude-worker ${판.작업루트}/(c-\\S+) ${판.작업루트}/\\1/home$`).test(x)), JSON.stringify(판.sudo들()));
  assert.deepEqual(fs.readdirSync(판.잠금자리).filter(x => x.startsWith('.base-index')), [], '정리한 뒤 기준 인덱스가 남았다');
  // 미커밋 변경이 없으면 작업본 명령이 꺼낸 직후(claude를 띄우기 전) 기준 인덱스를 runner 전용 자리에 남긴다.
  const 판2 = 무대(t);
  const r2 = await 판2.돌기({ aaa: {} });
  assert.equal(r2.code, 0, r2.stderr);
  assert.match(판2.명령들.find(c => / clone -q --no-checkout/.test(c.명령)).명령,
    /\ncd \/ && sudo -n -u claude-worker env -i HOME="\$JOB_DIR\/home" PATH="\$PATH" cat "\$JOB_DIR\/work\/\.git\/index" <\/dev\/null > "\$LOCK_DIR\/\.base-index\.(c-\S+)" && chmod 600 "\$LOCK_DIR\/\.base-index\.\1"\necho "@@READY"$/);
});

test('기준 인덱스 · claude를 띄우기 전 인덱스를 남겨 회수가 이어 쓰고, 커밋 없이 고쳐도 · 커밋하고 .gitignore를 더해도 바뀐 것만 되받으며 정리 뒤 지운다', 끝까지, async t => {
  // 1) 이 PC의 미커밋 변경 없음 — 작업본 명령이 남긴 인덱스로, claude는 커밋하지 않고 새 파일을 더하고 고친다.
  const 판 = 무대(t);
  const 본 = 회수엿보기(판);
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'new\n', 'a.txt': 'remote edit\n' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(본.length, 1);
  assert.ok(본[0].기준있음, '회수 전에 기준 인덱스가 없었다');
  assert.equal(읽기(판.뿌리, 'n.txt'), 'new\n');
  assert.equal(읽기(판.뿌리, 'a.txt'), 'remote edit\n');
  assert.equal(읽기(판.뿌리, '한글/b.txt'), 'b1\n');
  assert.ok(있음(판.뿌리, 'sub/del.txt'));
  assert.deepEqual(git(판.뿌리, 'status', '--porcelain').split('\n').map(x => x.trim()).sort(), ['?? n.txt', 'M a.txt']);
  const 씨앗 = `${판.작업루트}/${본[0].id}/.collect-index`;
  assert.ok(판.sudo들().some(x => x.endsWith(`/bin/sh -c umask 077; cat > "$1" sh ${씨앗}`)), '기준 인덱스를 회수 자리에 베끼지 않았다');
  const 지운때 = 판.sudo들().indexOf(`-n rm -f ${씨앗}`), 베낀때 = 판.sudo들().findIndex(x => x.endsWith(`cat > "$1" sh ${씨앗}`));
  assert.ok(지운때 >= 0 && 베낀때 >= 0, `회수 자리를 지우거나 베끼지 않았다(${지운때}, ${베낀때})`);
  assert.ok(지운때 < 베낀때, '지우기 전에 베꼈다');
  assert.deepEqual(fs.readdirSync(판.잠금자리).filter(x => x.startsWith('.base-index')), [], '정리한 뒤 기준 인덱스가 남았다');

  // 2) 이 PC의 미커밋 변경 있음 — 변경쓰기 명령이 남긴 인덱스로, claude는 새 파일과 .gitignore를 커밋하고(HEAD ≠ 기준) 커밋하지 않은 파일도 더한다.
  const 판2 = 무대(t);
  쓰기(판2.뿌리, 'a.txt', 'local edit\n');
  const 본2 = 회수엿보기(판2);
  const r2 = await 판2.돌기({ aaa: {
    write: { 'c.txt': 'committed\n', '.gitignore': '/.tmp/\nnode_modules/\n.env\nign.txt\n', 'ign.txt': 'ignored\n' },
    late: { 'u.txt': 'uncommitted\n' },
    git: [['add', 'c.txt', '.gitignore'], ['-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'inner']],
  } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.ok(본2[0].기준있음, '변경쓰기 뒤 기준 인덱스가 없었다');
  assert.equal(읽기(판2.뿌리, 'c.txt'), 'committed\n');
  assert.equal(읽기(판2.뿌리, 'u.txt'), 'uncommitted\n');
  assert.match(읽기(판2.뿌리, '.gitignore'), /\nign\.txt\n$/);
  assert.equal(읽기(판2.뿌리, 'a.txt'), 'local edit\n', '이 PC가 보낸 변경을 바뀐 것으로 되받았다');
  assert.ok(!있음(판2.뿌리, 'ign.txt'), '무시 대상을 되받았다');
  assert.deepEqual(fs.readdirSync(판2.잠금자리).filter(x => x.startsWith('.base-index')), [], '정리한 뒤 기준 인덱스가 남았다');
  // 정리 명령과 끊긴 잠금 명령도 이 작업의 기준 인덱스를 지운다.
  assert.ok(원격.정리명령('c-1', { 남김: true }).includes('rm -f "$LOCK_DIR/.base-index.c-1"'));
  assert.ok(원격.잠금명령('c-1').includes('rm -f "$LOCK_DIR/.base-index.c-1"; fi'));
});

test('기준 인덱스 · claude가 .collect-index 자리에 링크를 심어도 회수가 링크만 지우고 기준 인덱스로 새로 써 밖을 고치지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const 밖 = 방(t, 'collect-victim');
  const 피해 = path.join(밖, 'victim.idx');
  fs.writeFileSync(피해, 'VICTIM');
  let 링크됨 = true;
  const 본 = 회수엿보기(판, id => {
    const 자리 = path.join(판.서버집, 'claude-jobs', id, '.collect-index');
    try { fs.symlinkSync(피해, 자리, 'file'); } catch { 링크됨 = false; }
  });
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'new\n' } } });
  if (!링크됨) { t.skip('링크를 만들 수 없다'); return; }
  assert.equal(r.code, 0, r.stderr);
  assert.ok(본[0].기준있음);
  assert.equal(fs.readFileSync(피해, 'utf8'), 'VICTIM', '링크를 따라가 밖의 파일을 고쳤다');
  assert.equal(읽기(판.뿌리, 'n.txt'), 'new\n');
  assert.deepEqual(git(판.뿌리, 'status', '--porcelain').split('\n'), ['?? n.txt']);
  assert.ok(판.sudo들().includes(`-n rm -f ${판.작업루트}/${본[0].id}/.collect-index`));
});

test('기준 인덱스 · 회수글은 베껴 둔 인덱스의 stat 캐시를 그대로 쓰고(HEAD가 바뀌면 reset --mixed), 없거나 깨졌으면 HEAD에서 새로 읽는다', 끝까지, t => {
  const 판 = 무대(t);
  const 방들 = 방(t, 'gitcalls');
  const 부름 = path.join(방들, 'calls.log');
  const 앞 = path.join(방들, 'log.js');
  fs.writeFileSync(앞, `const cp=require('child_process'),fs=require('fs'),o=cp.spawnSync;cp.spawnSync=function(c,a,...r){if(c==='git')fs.appendFileSync(${JSON.stringify(부름)},a[8]+'\\n');return o.call(this,c,a,...r)};`);
  const 부른것 = () => { const s = fs.existsSync(부름) ? fs.readFileSync(부름, 'utf8').trim().split('\n') : []; fs.rmSync(부름, { force: true }); return s; };
  const 기준 = w => { 쓰기(w, '.gitignore', 'node_modules/\n'); 쓰기(w, 'a.txt', 'a\n'); 쓰기(w, 'keep/k.txt', 'k\n'); };
  // 커밋 없이 고치고 더한다 — 베껴 둔 인덱스를 그대로 쓴다(read-tree · reset 없음).
  const 하나 = 회수돌리기(판, { 기준, 씨앗: true, 앞, 바꾸기: w => { 쓰기(w, 'a.txt', 'a2\n'); 쓰기(w, 'n.txt', 'n\n'); } });
  assert.equal(하나.error, undefined, 하나.error);
  assert.deepEqual(하나.files.map(f => [f.path, f.status]).sort(), [['a.txt', 'M'], ['n.txt', 'A']]);
  const 하나부름 = 부른것();
  assert.ok(!하나부름.includes('read-tree') && !하나부름.includes('reset'), 하나부름.join(','));
  // claude가 커밋했다(HEAD ≠ 기준) — reset --mixed로 HEAD 트리에 맞추고 커밋 · 미커밋 모두 되받으며 무시 대상은 빼고 추적만 푼 파일은 지우지 않는다.
  const 바꾸기 = w => {
    쓰기(w, 'c.txt', 'c\n'); 쓰기(w, '.gitignore', 'node_modules/\nign.txt\n'); 쓰기(w, 'ign.txt', 'i\n');
    git(w, 'add', 'c.txt', '.gitignore'); git(w, 'commit', '-qm', 'inner'); 쓰기(w, 'u.txt', 'u\n');
  };
  const 둘 = 회수돌리기(판, { 기준, 씨앗: true, 앞, 바꾸기 });
  assert.equal(둘.error, undefined, 둘.error);
  const 기대 = [['.gitignore', 'M'], ['c.txt', 'A'], ['u.txt', 'A']];
  assert.deepEqual(둘.files.map(f => [f.path, f.status]).sort(), 기대);
  const 둘부름 = 부른것();
  assert.ok(둘부름.includes('reset') && !둘부름.includes('read-tree'), 둘부름.join(','));
  // 베낀 인덱스가 깨졌으면 HEAD에서 새로 읽어 같은 결과를 낸다(안전망) · 베낀 것이 없어도 같다.
  const 셋 = 회수돌리기(판, { 기준, 씨앗: 'not an index', 앞, 바꾸기 });
  assert.deepEqual(셋.files.map(f => [f.path, f.status]).sort(), 기대);
  assert.ok(부른것().includes('read-tree'));
  const 넷 = 회수돌리기(판, { 기준, 앞, 바꾸기 });
  assert.deepEqual(넷.files.map(f => [f.path, f.status]).sort(), 기대);
  const 넷부름 = 부른것();
  assert.ok(넷부름.includes('read-tree') && !넷부름.includes('reset'), 넷부름.join(','));
});
