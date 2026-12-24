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
// ── 11) remote-opus-worker v2 교차 검수(12-04 · Fable 5.2 · GPT 6.2) ──
test('GD1 · 쉬면끄기는 실제 코딩 잠금(flock)을 쥔 작업이 있으면 끄지 않고, 끌 때는 잠금을 쥔 채로 정리 · 끄기를 해 그 사이 새 작업이 잠금을 잡지 못한다', 끝까지, async t => {
  const 집 = 방(t, 'idle-real');
  const 빈 = path.join(집, 'bin');
  fs.mkdirSync(빈);
  if (윈도우) fs.writeFileSync(path.join(빈, 'flock'), 가짜flock);
  const env = 배시환경(길더하기(process.env, 빈));
  const 길 = 배시돌기(['-c', 'cd "$1" && pwd -P', '-', 집.replaceAll('\\', '/')], { env }).stdout.trim();
  assert.ok(길);
  const 본 = /쉬면끄기\.sh <<'SH'\n([^]*?)\nSH\n/.exec(일꾼서버.시작스크립트)[1];
  const 글 = 본.replaceAll('/opt/synk-worker', 길).replaceAll('/dev/shm/synk-claude-auth', `${길}/ram`).replaceAll('/dev/shm/synk-claude-slots-auth', `${길}/ram-slots`);
  쓰기(집, 'claude-lock/coding.lock', '');
  쓰기(집, 'ram/c-1-1/x', 'x');
  쓰기(집, '마지막일.txt', String(Math.floor(Date.now() / 1000) - 9999));
  // 끄는 순간에 다른 프로세스가 잠금을 잡을 수 있는지 본다 — 잠금을 쥔 채로 끄면 HELD다.
  const 앞 = [`id() { [ "$1" = -u ]; }`, 'pgrep() { return 1; }', 'chown() { :; }', 'pkill() { echo "@@KILL $*"; }',
    `shutdown() { if flock -n '${길}/claude-lock/coding.lock' true; then echo "@@OFF FREE"; else echo "@@OFF HELD"; fi; }`, ''].join('\n');
  const 돌기 = () => 배시돌기(['-s'], { input: `${앞}${글}\n`, env });
  // ① 다른 작업이 실제로 coding.lock을 쥐고 있다.
  const 쥔이 = spawn(배시, ['-c', `exec 9>>'${길}/claude-lock/coding.lock' && flock 9 && echo held && read x`], { env, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  t.after(() => { try { 쥔이.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  const 쥔이끝 = new Promise(끝 => 쥔이.once('close', 끝));
  let 쥔글 = '';
  쥔이.stdout.on('data', d => { 쥔글 += d; });
  await 나올때까지(() => 쥔글, /^held$/m);
  const 막힘 = 돌기();
  assert.equal(막힘.stdout.trim(), '', `잠금을 쥔 작업이 있는데 끄려 했다: ${막힘.stderr}`);
  assert.ok(있음(집, 'ram/c-1-1/x'), '잠금을 쥔 작업의 로그인을 지웠다');
  쥔이.stdin.end('x\n');
  await 기한(쥔이끝, 10000);
  // ② 잠금이 비었으면 쥐고 끈다 — 끄는 순간까지 잠금은 이 스크립트 것이다.
  const 됨 = 돌기();
  assert.equal(됨.stdout.trim(), '@@KILL -KILL -u claude-worker\n@@OFF HELD', 됨.stderr);
  assert.ok(!있음(집, 'ram/c-1-1'));
});

test('GC1 · 잠금 명령은 이미 확인을 통과한 뒤늦은 통제 명령이 끝날 때까지 coding.lock을 놓지 않고, 놓은 뒤의 명령은 92로 막힌다 · claude 본실행은 공유 잠금을 쥐지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  for (const id of ['c-1', 'c-2']) fs.mkdirSync(path.join(판.서버집, 'claude-jobs', id), { recursive: true });
  const 확인 = id => 원격.잠금확인줄(id, 판.덧);
  차례로(확인('c-1'), ['[ ! -L "$LOCK_DIR/coding.op.lock" ]', '{ exec 8>>"$LOCK_DIR/coding.op.lock"; } && flock -w 120 -s 8', '[ "$(cat "$LOCK_DIR/coding.owner"', 'flock -n -E 75'], '잠금 확인');
  차례로(원격.잠금명령('c-1', 5, 판.덧), ['@@RELEASED', 'flock -w 120 -x 8', 'synk_stop </dev/null || true'], '잠금 명령');
  차례로(원격.클로드명령({ 작업ID: 'c-1', 앞길: '', args: ['-p'], ...판.덧 }), ['coding lock not held', '\nexec 8>&-\n', 'exec sudo'], '클로드명령');
  for (const 글 of [원격.멈추기명령('c-1', 판.덧), 원격.정리명령('c-1', { 남김: false, ...판.덧 }), 원격.로그인쓰기명령('c-1', 판.덧), 원격.회수명령('c-1', 판.덧), 원격.로그인회수명령('c-1', 판.덧)]) {
    assert.ok(!글.includes('exec 8>&-'), '짧은 통제 명령이 공유 잠금을 일찍 놓는다');
  }
  const 표 = path.join(판.러너집, 'order.log');
  const 표길 = 표.replaceAll('\\', '/');
  const 적기 = 글 => fs.appendFileSync(표, `${글}\n`);
  // ① 앞 작업(c-1)의 뒤늦은 통제 명령이 확인을 통과해 도는 사이 이 PC가 끊긴다(@@CLEAN_RELEASE 없음).
  const 잠금 = 판.잠금띄우기('c-1', 5);
  let 잠금글 = '';
  잠금.stdout.on('data', d => { 잠금글 += d; });
  await 나올때까지(() => 잠금글, /^@@LOCKED$/m);
  const 늦은 = 판.띄우기(`${확인('c-1')}\necho passed >> '${표길}'\nsleep 2\necho late-done >> '${표길}'`);
  const 늦은끝 = new Promise(끝 => 늦은.once('close', 끝));
  t.after(() => { try { 늦은.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  await 나올때까지(() => 파일글(표), /^passed$/m);
  잠금.stdin.end();
  await 잠금.닫힘();
  적기('lock-closed');
  await 기한(늦은끝, 30000);
  assert.match(잠금글, /^@@RELEASED$/m);
  assert.deepEqual(파일글(표).trim().split('\n'), ['passed', 'late-done', 'lock-closed'], '앞서 통과한 통제 명령이 끝나기 전에 잠금을 놓았다');
  // ② 놓은 뒤에 오는 앞 작업의 명령은 막힌다.
  assert.equal(판.셸(원격.멈추기명령('c-1', 판.덧)).status, 92);
  // ③ 공유 잠금을 닫은 오래 도는 명령(claude 본실행)은 잠금 놓기를 붙잡지 않는다.
  fs.rmSync(표);
  const 잠금2 = 판.잠금띄우기('c-2', 5);
  let 잠금글2 = '';
  잠금2.stdout.on('data', d => { 잠금글2 += d; });
  await 나올때까지(() => 잠금글2, /^@@LOCKED$/m);
  const 긴 = 판.띄우기(`${확인('c-2')}\nexec 8>&-\necho passed >> '${표길}'\nsleep 8\necho long-done >> '${표길}'`);
  t.after(() => { try { 긴.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  await 나올때까지(() => 파일글(표), /^passed$/m);
  잠금2.stdin.end();
  await 잠금2.닫힘(7000);
  적기('lock-closed');
  assert.deepEqual(파일글(표).trim().split('\n'), ['passed', 'lock-closed'], 'claude 본실행이 잠금 놓기를 붙잡았다');
});

test('GC2 · auth status가 로그인된 JSON을 내고도 255 · 0이 아닌 코드 · 신호로 끝나면 믿지 않는다(로그인 안 됨의 0이 아닌 끝은 그대로 인증)', async () => {
  const 됨 = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email: 'a@example.com', orgId: 'o' };
  const 답 = (j, code) => `process.stdout.write(${JSON.stringify(JSON.stringify(j))});process.exitCode=${code}`;
  const 봄 = 글 => 원격.인증확인비동기((args, stdio) => spawn(process.execPath, ['-e', 글], { stdio, windowsHide: true }));
  assert.equal((await 봄(답(됨, 0))).됨, true);
  for (const code of [255, 1, 3]) {
    const r = await 봄(답(됨, code));
    assert.deepEqual([r.됨, r.종류], [false, '확인실패'], String(code));
    assert.ok(r.사유.includes(`비정상 종료(${code})`), r.사유);
  }
  const 안됨 = await 봄(답({ loggedIn: false }, 1));
  assert.deepEqual([안됨.됨, 안됨.종류], [false, '인증']);
  assert.equal((await 봄(답({ loggedIn: false }, 255))).종류, '확인실패');
  if (!윈도우) {
    const 신호 = await 봄(`${답(됨, 0)};process.kill(process.pid,'SIGKILL')`);
    assert.equal(신호.종류, '확인실패');
  }
});

test('GC3 · 스냅샷은 파일을 링크를 따라가지 않고 열어 그 핸들로 확인하고 읽는다 — 확인 뒤 링크로 바꿔치기해도 밖을 읽지 않는다', t => {
  const d = 저장소(t);
  const 밖 = 방(t, 'snap-out');
  쓰기(밖, 'secret.txt', 'SECRET-OUTSIDE');
  쓰기(d, 'a.txt', 'local\n');
  // 열린 파일 번호로 읽는다(경로로 다시 열지 않는다).
  const 원래읽기 = fs.readFileSync;
  const 읽은 = [];
  fs.readFileSync = function (p, ...a) { 읽은.push(p); return 원래읽기.call(this, p, ...a); };
  let s;
  try { s = 원격.로컬스냅샷(d); } finally { fs.readFileSync = 원래읽기; }
  assert.equal(s.보낼.find(f => f.path === 'a.txt').buf.toString(), 'local\n');
  assert.ok(읽은.some(p => typeof p === 'number'), '열린 핸들이 아니라 경로로 읽었다');
  assert.ok(!읽은.some(p => typeof p === 'string' && p.endsWith('a.txt')), '경로로 다시 읽었다');
  // lstat으로 보통 파일임을 본 바로 뒤에 밖으로 가는 링크로 바꿔치기한다.
  const 자리 = path.join(d, 'a.txt');
  let 링크됨 = null;
  const 원래lstat = fs.lstatSync;
  fs.lstatSync = function (p, ...a) {
    const st = 원래lstat.call(this, p, ...a);
    if (p === 자리 && 링크됨 === null && st.isFile()) {
      링크됨 = false; // rmSync · symlinkSync가 안에서 다시 lstat을 불러도 되풀이하지 않게
      fs.rmSync(자리);
      try { fs.symlinkSync(path.join(밖, 'secret.txt'), 자리, 'file'); 링크됨 = true; } catch { 링크됨 = false; fs.writeFileSync(자리, 'local\n'); }
    }
    return st;
  };
  let s2;
  try { s2 = 원격.로컬스냅샷(d); } finally { fs.lstatSync = 원래lstat; }
  if (!링크됨) { t.skip('파일 링크를 만들 수 없다'); return; }
  assert.ok(!s2.보낼.some(f => f.buf.toString().includes('SECRET')), '바꿔치기한 링크를 따라가 밖을 읽었다');
  assert.ok(s2.제외.some(x => x.path === 'a.txt'), JSON.stringify(s2.제외));
});

test('GC4 · 반영하는 동안 이 PC의 HEAD나 브랜치가 바뀌면 그 자리에서 멈추고 이미 바꾼 파일을 되돌린다 · 처음부터 다르면 아무것도 바꾸지 않는다', t => {
  const d = 저장소(t);
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 지문 = 원격.지금헤드지문(d);
  const 항목들 = 원격.묶음검사({ files: [항목('a.txt', 'new-a', { status: 'M' }), 항목('한글/b.txt', 'new-b', { status: 'M' }), 항목('n.txt', 'n')] });
  const { 충돌, 지금 } = 원격.충돌찾기(d, 머리, 원격.로컬스냅샷(d), 항목들, 지문);
  assert.deepEqual(충돌, []);
  const 모습 = () => [읽기(d, 'a.txt'), 읽기(d, '한글/b.txt'), 있음(d, 'n.txt')];
  // ① 처음부터 다르다.
  git(d, 'checkout', '-q', '-b', 'other');
  assert.throws(() => 원격.반영하기(d, 'c-1', 항목들, 지금, { 기준지문: 지문 }), /반영하는 동안 이 PC의 HEAD가 바뀌었다/);
  assert.deepEqual(모습(), ['a1\n', 'b1\n', false]);
  git(d, 'checkout', '-q', 'master');
  // ② 첫 파일을 갈아 끼운 바로 뒤에 브랜치를 바꾼다 — 다음 갈아 끼우기 직전에 멈추고 첫 파일까지 되돌린다.
  const 원래 = fs.renameSync;
  let 번 = 0;
  fs.renameSync = (...a) => { const r = 원래(...a); if (++번 === 1) git(d, 'checkout', '-q', '-b', 'mid'); return r; };
  try {
    assert.throws(() => 원격.반영하기(d, 'c-2', 항목들, 지금, { 기준지문: 지문 }), e => /반영하는 동안 이 PC의 HEAD가 바뀌었다/.test(e.message) && e.되돌림실패 === false);
  } finally { fs.renameSync = 원래; }
  assert.ok(번 >= 1);
  assert.deepEqual(모습(), ['a1\n', 'b1\n', false], '바뀐 뒤 반영한 파일을 되돌리지 않았다');
  assert.ok(!fs.readdirSync(d).some(f => f.startsWith('.synk-remote-')));
  // 기준지문 없이 부르는 예전 4인자 호출은 그대로다.
  git(d, 'checkout', '-q', 'master');
  원격.반영하기(d, 'c-3', 항목들, 지금);
  assert.deepEqual(모습(), ['new-a', 'new-b', true]);
  assert.match(소스글(), /반영하기\(뿌리, 작업ID, 항목들, 지금, \{ 기준지문: 흐름\.기준지문(?:, env)? \}\)/);
});

test('GC4 · 처음부터 끝까지: 반영하는 사이 브랜치가 바뀌면 되돌리고 결과를 .tmp에 남기고 종료 1', 끝까지, async t => {
  const 판 = 무대(t);
  const 원래 = fs.renameSync;
  let 했음 = false;
  fs.renameSync = (...a) => {
    const r = 원래(...a);
    if (!했음 && ['a.txt', 'n.txt'].includes(path.basename(String(a[1])))) { 했음 = true; git(판.뿌리, 'checkout', '-q', '-b', 'moved'); }
    return r;
  };
  let r;
  try { r = await 판.돌기({ aaa: { write: { 'a.txt': 'remote\n', 'n.txt': 'n\n' } } }); } finally { fs.renameSync = 원래; }
  assert.ok(했음);
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /반영하다 멈췄다 · 앞 내용으로 되돌렸다 · 반영하는 동안 이 PC의 HEAD가 바뀌었다/);
  assert.equal(읽기(판.뿌리, 'a.txt'), 'a1\n');
  assert.ok(!있음(판.뿌리, 'n.txt'));
  const 보관 = path.join(판.뿌리, '.tmp', '원격오푸스워커');
  const [id] = fs.readdirSync(보관).filter(x => !x.endsWith('.backup'));
  assert.equal(읽기(보관, `${id}/files/a.txt`), 'remote\n');
  assert.deepEqual(r.로컬부름, []);
});

test('GC5 · 남긴 작업 폴더는 시작한 때가 아니라 남긴 때(.keep)부터 3시간을 센다 · 폴더 없이 남은 오래된 표시도 치운다', 끝까지, async t => {
  const 판 = 무대(t);
  const 일방 = path.join(판.서버집, 'claude-jobs');
  fs.mkdirSync(판.잠금자리, { recursive: true });
  const 때 = 분 => new Date(Date.now() - 분 * 60000);
  const 표시 = (이름, 분) => { const k = path.join(판.잠금자리, `.keep.${이름}`); fs.writeFileSync(k, ''); fs.utimesSync(k, 때(분), 때(분)); };
  const 놓기 = (이름, 폴더분, 표시분 = null) => {
    const d = path.join(일방, 이름);
    fs.mkdirSync(d, { recursive: true });
    fs.utimesSync(d, 때(폴더분), 때(폴더분));
    if (표시분 != null) 표시(이름, 표시분);
  };
  놓기('c-kept-recent', 300, 10); // 오래전에 시작했지만 방금 남겼다 → 둔다
  놓기('c-kept-old', 300, 200); // 남긴 지 3시간이 지났다 → 표시와 함께 치운다
  놓기('c-plain-old', 200); // 표시가 없으면 폴더 시각으로 본다
  놓기('c-plain-new', 10);
  표시('c-gone', 200); // 폴더 없이 남은 오래된 표시
  const r = await 판.돌기({ aaa: {} });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(판.작업들().sort(), ['c-kept-recent', 'c-plain-new']);
  assert.deepEqual(fs.readdirSync(판.잠금자리).filter(x => x.startsWith('.keep.')).sort(), ['.keep.c-kept-recent']);
  // 남기지 않는 정리는 이 작업의 표시를 지운다.
  assert.ok(원격.정리명령('c-1', { 남김: false }).includes('rm -f "$LOCK_DIR/.keep.c-1"'));
  assert.ok(원격.정리명령('c-1', { 남김: true }).includes('touch "$LOCK_DIR/.keep.c-1"'));
});

test('GC6 · 추적 파일 ↔ 폴더 치환(a.txt → a.txt/child.txt, 한글/b.txt → 파일 한글)을 지울 것과 보낼 것으로 담아 서버 기준 커밋까지 옮기고, 서버가 고친 것을 되받는다', 끝까지, async t => {
  const 판 = 무대(t);
  fs.rmSync(path.join(판.뿌리, 'a.txt'));
  쓰기(판.뿌리, 'a.txt/child.txt', 'child\n');
  fs.rmSync(path.join(판.뿌리, '한글'), { recursive: true });
  쓰기(판.뿌리, '한글', 'now a file\n');
  const s = 원격.로컬스냅샷(판.뿌리);
  assert.deepEqual([...s.지울].sort(), ['a.txt', '한글/b.txt'].sort());
  assert.deepEqual(s.보낼.map(f => f.path).sort(), ['a.txt/child.txt', '한글'].sort());
  assert.deepEqual(s.제외, []);
  assert.equal(s.상태들.get('a.txt'), '다름:폴더');
  const r = await 판.돌기({ aaa: { write: { 'a.txt/child.txt': 'remote child\n', 'n.txt': 'n\n' } } }, { 인자: ['--유지'] });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'a.txt/child.txt'), 'remote child\n');
  assert.equal(읽기(판.뿌리, '한글'), 'now a file\n');
  assert.equal(읽기(판.뿌리, 'n.txt'), 'n\n');
  // 서버의 기준 커밋에도 같은 치환이 들어 있었다(작업 폴더를 남겨 본다).
  const work = path.join(판.서버집, 'claude-jobs', 판.작업들()[0], 'work');
  assert.ok(fs.statSync(path.join(work, 'a.txt')).isDirectory() && fs.statSync(path.join(work, '한글')).isFile());
});

test('GC7 · 희소 체크아웃(skip-worktree) 경로를 서버가 지우거나 고쳐 오면 반영하지 않고 .tmp에 남기고 종료 1', 끝까지, async t => {
  const 판 = 무대(t);
  git(판.뿌리, 'update-index', '--skip-worktree', 'sub/del.txt');
  fs.rmSync(path.join(판.뿌리, 'sub'), { recursive: true }); // 희소 체크아웃으로 내려받지 않은 모양
  assert.equal(git(판.뿌리, 'status', '--porcelain'), '');
  const r = await 판.돌기({ aaa: { rm: ['sub/del.txt'], write: { 'ok.txt': 'ok' } } });
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /sub\/del\.txt: 희소 체크아웃\(skip-worktree\) 경로라 자동 반영하지 않는다/);
  assert.ok(!있음(판.뿌리, 'ok.txt'), '충돌인데 다른 파일을 반영했다');
  const 보관 = path.join(판.뿌리, '.tmp', '원격오푸스워커');
  const [id] = fs.readdirSync(보관);
  assert.deepEqual(JSON.parse(읽기(보관, `${id}/manifest.json`)).충돌.map(c => c.path), ['sub/del.txt']);
  // 고쳐 온 경우도 같다.
  const 머리 = git(판.뿌리, 'rev-parse', 'HEAD');
  const 걸림 = 원격.충돌찾기(판.뿌리, 머리, 원격.로컬스냅샷(판.뿌리), 원격.묶음검사({ files: [항목('sub/del.txt', 'x', { status: 'M' })] })).충돌;
  assert.deepEqual(걸림.map(c => c.까닭), ['희소 체크아웃(skip-worktree) 경로라 자동 반영하지 않는다']);
});

test('GC8 · 대소문자만 바꾼 이름(D Name.txt + A name.txt)은 받아 옛 이름을 임시로 옮긴 뒤 새 이름을 쓰고, 실패하면 옛 이름으로 돌려놓는다 · 그 밖의 겹침은 거절한다', t => {
  const D = p => ({ path: p, status: 'D' });
  assert.equal(원격.묶음검사({ files: [D('Name.txt'), 항목('name.txt', 'new')] }).length, 2);
  assert.equal(원격.묶음검사({ files: [항목('name.txt', 'new'), D('Name.txt')] }).length, 2);
  for (const files of [[항목('a.txt'), 항목('A.txt')], [D('a.txt'), D('A.txt')], [항목('a.txt', 'x', { status: 'M' }), 항목('A.txt', 'x', { status: 'M' })],
    [D('a.txt'), 항목('A.txt', 'x', { status: 'M' })], [D('Name.txt'), 항목('name.txt'), 항목('NAME.txt')], [D('a.txt'), D('a.txt')], [D('a.txt'), 항목('a.txt')]]) {
    assert.throws(() => 원격.묶음검사({ files }), /같은 경로가 두 번 왔다/, JSON.stringify(files.map(f => `${f.status} ${f.path}`)));
  }
  const d = 저장소(t);
  쓰기(d, 'Name.txt', 'old\n'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'name');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 항목들 = 원격.묶음검사({ files: [D('Name.txt'), 항목('name.txt', 'new\n')] });
  assert.deepEqual([...원격.대소문자쌍(항목들)].sort(), [['Name.txt', 'name.txt'], ['name.txt', 'Name.txt']]);
  const 찾기 = () => 원격.충돌찾기(d, 머리, 원격.로컬스냅샷(d), 항목들, 원격.지금헤드지문(d));
  const 이름들 = () => fs.readdirSync(d).filter(x => /^name\.txt$/i.test(x));
  const 첫 = 찾기();
  assert.deepEqual(첫.충돌, [], JSON.stringify(첫.충돌));
  assert.equal(첫.지금.get('name.txt'), '없음');
  // 새 이름을 쓰다 실패하면(둘째 rename: 임시 → name.txt) 옮겨 둔 옛 이름을 그대로 돌려놓는다.
  디스크오류(2, () => 원격.반영하기(d, 'c-1', 항목들, 첫.지금));
  assert.deepEqual(이름들(), ['Name.txt']);
  assert.equal(읽기(d, 'Name.txt'), 'old\n');
  assert.ok(!fs.readdirSync(d).some(f => f.startsWith('.synk-remote-')));
  // 성공하면 새 이름만 남는다(대소문자를 가리지 않는 Windows에서도).
  원격.반영하기(d, 'c-2', 항목들, 찾기().지금, { 기준지문: 원격.지금헤드지문(d) });
  assert.deepEqual(이름들(), ['name.txt']);
  assert.equal(읽기(d, 'name.txt'), 'new\n');
  assert.ok(!fs.readdirSync(d).some(f => f.startsWith('.synk-remote-')));
  // 옛 이름 파일을 이 PC에서 고쳤으면 충돌이다.
  const e = 저장소(t);
  쓰기(e, 'Name.txt', 'old\n'); git(e, 'add', '-A'); git(e, 'commit', '-qm', 'name');
  const 스냅 = 원격.로컬스냅샷(e);
  쓰기(e, 'Name.txt', 'human\n');
  assert.deepEqual(원격.충돌찾기(e, git(e, 'rev-parse', 'HEAD'), 스냅, 항목들).충돌.map(c => c.path), ['Name.txt']);
});

test('GC9 · Windows에서는 서버가 바꾼 실행 비트를 인덱스 모드로만 옮기고(내용은 스테이징하지 않는다) 실패하면 되돌린다 · 새 실행 파일은 실행 모드로 올린다', t => {
  const d = 저장소(t);
  쓰기(d, 'run.sh', 'echo 1\n'); 쓰기(d, 'tool.sh', 'echo t\n');
  git(d, 'add', '-A'); git(d, 'update-index', '--chmod=+x', 'tool.sh'); git(d, 'commit', '-qm', 'scripts');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 줄 = p => git(d, 'ls-files', '-s', '--', p).split(/\s+/);
  const 모드 = p => 줄(p)[0];
  assert.deepEqual([모드('run.sh'), 모드('tool.sh')], ['100644', '100755']);
  const 앞덩이 = 줄('run.sh')[1];
  const 항목들 = 원격.묶음검사({ files: [
    항목('a.txt', 'remote a\n', { status: 'M', baseMode: '100644' }),
    항목('new.sh', 'echo n\n', { status: 'A', mode: '100755', baseMode: '000000' }),
    항목('run.sh', 'echo 1\n', { status: 'M', mode: '100755', baseMode: '100644' }),
    항목('same.txt', 's\n', { status: 'A', baseMode: '000000' }),
    항목('tool.sh', 'echo t\n', { status: 'M', mode: '100644', baseMode: '100755' }),
  ] });
  const 지문 = 원격.지금헤드지문(d);
  const 찾기 = () => 원격.충돌찾기(d, 머리, 원격.로컬스냅샷(d), 항목들, 지문);
  // ① 마지막 갈아 끼우기 뒤 브랜치가 바뀐다 — 모드를 옮긴 뒤 마지막 확인에서 걸려 파일과 인덱스 모드를 모두 되돌린다.
  const 지금1 = 찾기().지금;
  const 원래 = fs.renameSync;
  let 번 = 0;
  fs.renameSync = (...a) => { const r = 원래(...a); if (++번 === 5) git(d, 'checkout', '-q', '-b', 'late'); return r; };
  try {
    assert.throws(() => 원격.반영하기(d, 'c-1', 항목들, 지금1, { 기준지문: 지문, 윈도우: true }), e => /HEAD가 바뀌었다/.test(e.message) && e.되돌림실패 === false);
  } finally { fs.renameSync = 원래; }
  assert.ok(번 >= 5);
  assert.deepEqual([모드('run.sh'), 모드('tool.sh')], ['100644', '100755'], '실패했는데 인덱스 모드를 되돌리지 않았다');
  assert.equal(git(d, 'ls-files', '--', 'new.sh'), '', '실패했는데 새 파일을 인덱스에 남겼다');
  assert.equal(읽기(d, 'a.txt'), 'a1\n');
  assert.ok(!있음(d, 'new.sh') && !있음(d, 'same.txt'));
  git(d, 'checkout', '-q', 'master');
  // ② 성공 — 모드만 바꾸고 내용은 스테이징하지 않는다.
  원격.반영하기(d, 'c-2', 항목들, 찾기().지금, { 기준지문: 지문, 윈도우: true });
  assert.deepEqual([모드('run.sh'), 모드('tool.sh'), 모드('new.sh')], ['100755', '100644', '100755']);
  assert.equal(줄('run.sh')[1], 앞덩이, '모드만 바꾸지 않고 내용을 스테이징했다');
  assert.equal(git(d, 'ls-files', '--', 'same.txt'), '', '실행 파일이 아닌 새 파일을 인덱스에 올렸다');
  assert.equal(git(d, 'diff', '--cached', '--name-only', '--', 'a.txt'), '', '내용을 스테이징했다');
  assert.equal(읽기(d, 'a.txt'), 'remote a\n');
  // 서버가 모드를 바꾸지 않았으면(기준 모드와 같으면) 이 PC의 모드를 건드리지 않는다.
  git(d, 'update-index', '--chmod=+x', 'a.txt');
  const 그대로 = 원격.묶음검사({ files: [항목('a.txt', 'again\n', { status: 'M', baseMode: '100644' })] });
  원격.반영하기(d, 'c-3', 그대로, 원격.충돌찾기(d, 머리, 원격.로컬스냅샷(d), 그대로).지금, { 윈도우: true });
  assert.equal(모드('a.txt'), '100755', '서버가 바꾸지 않은 이 PC의 실행 비트를 되돌렸다');
});

test('GC10 · CC1 · 비공개 원본을 로그인 없이 받지 못해도 빈 미러로 준비를 마치고 묶음으로 채우며, 이미 있는 미러는 push된 커밋(비밀 이름을 지운 이력 포함)을 따라잡아 다시 막지 않는다', 끝까지, async t => {
  const 판 = 무대(t, { 서버저장소: false });
  git(판.뿌리, 'remote', 'add', 'origin', 'git@github.com:synk-test/private.git');
  // 서버의 git이 원본에 닿지 못하는 모양(인증 없는 비공개 · 128) — 원본 주소를 없는 자리로 바꿔 네트워크를 부르지 않는다.
  const 원본 = 'https://github.com/synk-test/private.git';
  const 없는자리 = `${판.러너집.replaceAll('\\', '/')}/no-such-origin.git`;
  let 바꿈 = 0;
  판.끼우기 = 명령 => {
    if (!명령.includes(원본)) return null;
    바꿈++;
    return spawnSync(배시, ['-c', 명령.replaceAll(원본, 없는자리)], { encoding: 'utf8', env: 판.서버환경(), cwd: 판.러너집, windowsHide: true, timeout: 600000 });
  };
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(바꿈 >= 1, '준비 명령에 원본 주소가 없었다');
  assert.equal(읽기(판.뿌리, 'n.txt'), 'n');
  assert.ok(판.명령들.some(c => /^# v\d git bundle/.test(c.input)), '묶음으로 채우지 않았다');
  assert.equal(git(판.미러, 'rev-parse', 'refs/synk-base/last'), git(판.뿌리, 'rev-parse', 'HEAD'));
  // 비밀 이름을 더했다가 지운 커밋들을 push했다(서버의 ~/repo가 가졌다) — 미러가 따라잡아 다시 묶거나 막지 않는다.
  git(판.뿌리, 'add', '-A'); git(판.뿌리, 'commit', '-qm', 'n');
  쓰기(판.뿌리, 'conf/.env', 'K=1'); git(판.뿌리, 'add', '-f', 'conf/.env'); git(판.뿌리, 'commit', '-qm', 'oops');
  git(판.뿌리, 'rm', '-q', 'conf/.env'); git(판.뿌리, 'commit', '-qm', 'undo');
  git(판.러너집, 'clone', '-q', 판.뿌리, path.join(판.러너집, 'repo'));
  const 앞 = 판.명령들.length;
  const r2 = await 판.돌기({ aaa: { write: { 'm.txt': 'm' } } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.ok(!/비밀 파일일 수 있는 이름/.test(r2.stderr), '이미 push된 커밋의 비밀 이름으로 막았다');
  assert.ok(!판.명령들.slice(앞).some(c => /^# v\d git bundle/.test(c.input)), '미러가 따라잡지 않아 묶음을 다시 보냈다');
  assert.equal(읽기(판.뿌리, 'm.txt'), 'm');
});

test('GC11 · 이 PC에서 git add -f로 올린 무시 대상 파일은 서버 기준 커밋에도 넣어, claude가 고친 것을 되받는다', 끝까지, async t => {
  const 판 = 무대(t);
  쓰기(판.뿌리, '.gitignore', '/.tmp/\nnode_modules/\n.env\n*.gen\n'); git(판.뿌리, 'commit', '-qam', 'ignore gen');
  쓰기(판.뿌리, 'out.gen', 'local\n'); git(판.뿌리, 'add', '-f', 'out.gen');
  쓰기(판.뿌리, 'plain.gen', 'ignored\n');
  쓰기(판.뿌리, 'staged.txt', 's\n'); git(판.뿌리, 'add', 'staged.txt');
  const s = 원격.로컬스냅샷(판.뿌리);
  assert.deepEqual(s.보낼.map(f => [f.path, f.강제]).sort(), [['out.gen', true], ['staged.txt', false]]);
  const r = await 판.돌기({ aaa: { write: { 'out.gen': 'remote\n' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'out.gen'), 'remote\n', '강제로 올린 파일을 서버가 고친 것을 되받지 않았다');
  assert.equal(읽기(판.뿌리, 'plain.gen'), 'ignored\n');
  const 보냄 = 판.명령들.find(c => /@@BASE/.test(c.명령));
  assert.deepEqual(JSON.parse(보냄.input).force, ['out.gen']);
});

test('GB8 · 가짜 ps · pkill은 sudo -u claude-worker로 들어간 프로세스가 cd /로 작업 폴더 밖에 나가도 그 자손까지 찾아 멈춘다', 끝까지, async t => {
  const 판 = 무대(t);
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  await 판.잠금쥐기(t, 'c-1');
  const pid파일 = `${판.서버집.replaceAll('\\', '/')}/out.pid`;
  const p = 판.띄우기(`sudo -n -u claude-worker /bin/sh -c 'cd / && { sleep 300 & echo $! > "$1"; wait; }' sh '${pid파일}'`, { stdio: ['ignore', 'ignore', 'ignore'] });
  t.after(() => { try { p.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  await 나올때까지(() => 파일글(pid파일), /^\d+\s*$/);
  const 자식 = 파일글(pid파일).trim();
  t.after(() => spawnSync(배시, ['-c', `kill -KILL ${자식} 2>/dev/null; true`], { windowsHide: true }));
  const 표 = 판.셸('ps -u claude-worker -o pid=,stat=').stdout;
  assert.match(표, new RegExp(`^${자식} \\S+$`, 'm'), `작업 폴더 밖의 자손을 찾지 못했다: ${표}`);
  const r = 판.셸(원격.멈추기명령('c-1', 판.덧));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^@@STOPPED_OK$/m);
  assert.equal(살아있나(자식), false, 'cd /로 나간 claude-worker 자손이 살아남았다');
});

test('무대 · 앞 명령이 모두 끝난 뒤에도 프로세스 번호가 되돌아가지 않아, 앞 작업이 적은 번호를 뒤 명령이 물려받지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const 번호들 = Array.from({ length: 6 }, () => Number(판.셸('echo $$').stdout));
  assert.ok(번호들.every((n, i) => n > (i ? 번호들[i - 1] : 0)), `번호가 되돌아갔다: ${번호들.join(' ')}`);
});

test('GC12 · 실패 자동 보존(.keep-fail)은 30분 뒤 치우고, 여유 공간이 50GiB 아래면 안 지난 죽은 폴더도 오래된 것부터 지운다', 끝까지, async t => {
  // 정리명령의 마커 구분 · 8슬롯 준비명령 길이(7,900바이트 상한) · POSIX sh 문법 확인
  assert.ok(원격.정리명령('c-1', { 남김: true, 자동남김: true }).includes('touch "$LOCK_DIR/.keep-fail.c-1"'));
  assert.ok(원격.정리명령('c-1', { 남김: true }).includes('touch "$LOCK_DIR/.keep.c-1"'));
  assert.ok(원격.정리명령('c-1', { 남김: false }).includes('rm -f "$LOCK_DIR/.keep.c-1" "$LOCK_DIR/.keep-fail.c-1"'));
  const 슬롯준비 = 원격.준비명령({ 작업ID: `c-${'a'.repeat(62)}`, 머리: 'a'.repeat(64), 원본주소: 'https://github.com/a/b.git', 슬롯: 8, 실행사용자: 'claude-worker-8' });
  assert.ok(원격.원격명령(슬롯준비).length < 7900, `8슬롯 준비명령이 너무 길다: ${원격.원격명령(슬롯준비).length}`);
  assert.ok(!/< <\(|\[{2}/.test(원격.버린작업치우기만들기(8)), '버린작업치우기에 bash 전용 문법이 남았다(CA3)');

  const 판 = 무대(t);
  // ① 지시문을 보낸 뒤 실패 → 자동 보존 마커(.keep-fail)와 30분·50GiB 안내가 남는다
  const 실패 = await 판.돌기({ aaa: { error: true } }, { 인자: [] });
  assert.notEqual(실패.code, 0, 실패.stderr);
  assert.match(실패.stderr, /30분 지나면 정리되며, 디스크 여유가 50GiB 아래면 먼저 치워진다/);
  const [실패ID] = 판.작업들();
  assert.ok(실패ID, '실패한 작업 폴더가 남지 않았다');
  assert.ok(fs.existsSync(path.join(판.잠금자리, `.keep-fail.${실패ID}`)), '.keep-fail 마커를 적지 않았다');
  assert.ok(!fs.existsSync(path.join(판.잠금자리, `.keep.${실패ID}`)), '실패 자동 보존인데 .keep 마커가 생겼다');

  // ② .keep-fail 45분 전은 치우고, .keep-fail 10분 전과 .keep 45분 전은 둔다
  const 일방 = path.join(판.서버집, 'claude-jobs');
  const 때 = 분 => new Date(Date.now() - 분 * 60000);
  const 놓기 = (이름, 폴더분, 마커, 마커분) => {
    const d = path.join(일방, 이름);
    fs.mkdirSync(d, { recursive: true });
    fs.utimesSync(d, 때(폴더분), 때(폴더분));
    if (마커) { const k = path.join(판.잠금자리, `${마커}.${이름}`); fs.writeFileSync(k, ''); fs.utimesSync(k, 때(마커분), 때(마커분)); }
  };
  놓기('c-fail-old', 300, '.keep-fail', 45);
  놓기('c-fail-new', 300, '.keep-fail', 10);
  놓기('c-keep-mid', 300, '.keep', 45);
  const r1 = await 판.돌기({ aaa: {} });
  assert.equal(r1.code, 0, r1.stderr);
  assert.deepEqual(판.작업들().sort(), [실패ID, 'c-fail-new', 'c-keep-mid'].sort());

  // ③ 여유 공간이 50GiB 미만이면 공용 잠금(.gc-evict.lock) 아래에서 가장 오래된 c-keep-mid(45분 전)만 지우고 회복 즉시 멈춘다(process.env 전역 오염 없음)
  const 감시폴더 = `${판.서버집.replaceAll('\\', '/')}/claude-jobs/c-keep-mid`;
  fs.writeFileSync(path.join(판.빈, 'df'), [
    '#!/bin/bash',
    'echo "Filesystem 1024-blocks Used Available Capacity Mounted"',
    `if [ -d '${감시폴더}' ]; then echo "/dev/sda1 200000000 180000000 20000000 90% /"; else echo "/dev/sda1 200000000 140000000 60000000 70% /"; fi`,
    '',
  ].join('\n'), { mode: 0o755 });
  const 잠 = await 판.잠금쥐기(t, 'c-gc12');
  const gc실행 = 판.셸(['set -euo pipefail',
    `JOBS_ROOT='${판.작업루트}'; AUTH_ROOT='${판.인증루트}'; LOCK_DIR='${판.잠금루트}'; MIRROR='${판.미러루트}'; MIRROR_LOCK_DIR='${판.잠금루트}'`,
    원격.멈추기함수,
    원격.버린작업치우기만들기(null),
  ].join('\n'), { env: { ...판.서버환경(), SYNK_MIN_FREE_KB: String(원격.슬롯최소여유KB) } });
  await 잠.놓기();
  assert.equal(gc실행.status, 0, gc실행.stderr);
  assert.match(gc실행.stderr, /\[slot-gc\] low-disk evicted c-keep-mid/);
  assert.deepEqual(판.작업들().sort(), [실패ID, 'c-fail-new'].sort(), '50GiB 비상 정리가 가장 오래된 폴더만 지우고 멈추지 않았다');
  assert.ok(!fs.existsSync(path.join(판.잠금자리, '.keep.c-keep-mid')), '비상 정리된 폴더의 .keep 마커가 남아 있다');
  assert.ok(fs.existsSync(path.join(판.잠금자리, '.gc-evict.lock')), '공용 비상정리 잠금(.gc-evict.lock)을 쓰지 않았다');
});
