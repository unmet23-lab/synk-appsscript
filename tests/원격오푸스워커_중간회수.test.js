'use strict';
// 원격 오푸스 워커의 중간 회수(12-12) — 서버가 도중에 내려가도 몇 분마다 받아 둔 결과가 이 PC에 남는다.
// 12-12 오리진 구현 세 회차가 원격에서 45~50분씩 일하다 서버 연결이 끊겨 되받은 파일 0으로 끝났다.
const { test } = require('node:test');
const {
  assert, fs, os, path, spawn,
  원격, 방, git, 쓰기, 읽기, 끝까지, 무대, 비밀샘없음,
} = require('./lib/원격오푸스워커_무대.js');

const 해시 = b => require('node:crypto').createHash('sha256').update(b).digest('hex');
const 파일항목 = (p, 글, status = 'M') => { const b = Buffer.from(글); return { path: p, status, mode: '100644', baseMode: status === 'A' ? '000000' : '100644', size: b.length, sha256: 해시(b), data: b.toString('base64') }; };
/** 서버 대신 이 PC의 node가 stdin(회수글)을 다 읽은 뒤 정한 답을 내고 끝난다. */
const 가짜ssh = (답글, code = 0, 받은 = []) => ({
  ssh스폰: (주소, 명령, stdio) => {
    받은.push(명령);
    return spawn(process.execPath, ['-e', `let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{process.stdout.write(${JSON.stringify(답글)});process.exit(${code})})`], { stdio });
  },
});
const 답 = files => `잡음\n@@SYNK ${JSON.stringify({ files })}\n`;

test('중간 회수 명령 · claude를 멈추지 않고, 공유 잠금을 확인 뒤 닫고, 따로 쓰는 색인을 쓴다', () => {
  const m = 원격.중간회수명령('c-1');
  assert.ok(!/synk_stop|pkill/.test(m), 'claude를 멈추면 안 된다');
  assert.ok(m.indexOf('coding lock not held') < m.indexOf('exec 8>&-'), '잠금을 확인한 뒤에 닫는다');
  assert.match(m, /\.peek-index/);
  assert.ok(!/\.collect-index/.test(m), '끝 회수의 색인을 건드리면 안 된다');
  assert.match(m, /sudo -n -u claude-worker env -i HOME="\$JOB_DIR\/home" PATH="\$PATH" SYNK_JOB_DIR="\$JOB_DIR" node -$/);
  // 8슬롯 자리면 그 슬롯의 사용자로 내려가고 그 슬롯의 잠금 자리를 본다.
  const 슬롯 = 원격.중간회수명령('c-1', { 실행사용자: 원격.슬롯사용자이름(3), 잠금루트: '/opt/synk-worker/claude-slots-lock/slot-3', 작업루트: '/opt/synk-worker/claude-slots-jobs/slot-3', 슬롯: 3 });
  assert.match(슬롯, /sudo -n -u claude-worker-3 env -i /);
  assert.ok(!/sudo -n -u claude-worker env -i/.test(슬롯));
});

test('회수글 · 엿보기는 .peek-index와 read-tree -m을 쓰고, 끝 회수는 예전 그대로다', () => {
  const 기준 = 'a'.repeat(40);
  const 끝 = 원격.회수글({ 작업ID: 'c-1', 기준 });
  const 엿 = 원격.회수글({ 작업ID: 'c-1', 기준, 엿보기: true });
  assert.match(끝, /I=J\+"\/\.collect-index"/);
  assert.match(끝, /git\("reset","--mixed","-q","HEAD"\)/);
  assert.match(엿, /I=J\+"\/\.peek-index"/);
  assert.match(엿, /git\("read-tree","-m","HEAD"\)/);
  assert.ok(!/reset/.test(엿), '엿보기는 ORIG_HEAD를 쓰는 reset을 부르지 않는다');
  assert.equal(엿.replace('.peek-index', '.collect-index').replace('git("read-tree","-m","HEAD")', 'git("reset","--mixed","-q","HEAD")'), 끝, '그 밖의 글은 같다');
  assert.throws(() => 원격.회수글({ 작업ID: 'c-1', 기준: 'HEAD"; evil' }), /기준 커밋 꼴/);
});

test('중간 회수 간격 · 기본 5분, 0이면 끔, 이상한 값은 기본', () => {
  assert.equal(원격.중간회수간격ms({}), 300000);
  assert.equal(원격.중간회수간격ms({ SYNK_REMOTE_CHECKPOINT_SEC: ' 0 ' }), null);
  assert.equal(원격.중간회수간격ms({ SYNK_REMOTE_CHECKPOINT_SEC: '90' }), 90000);
  for (const v of ['-1', '1.5', 'x', '99999']) assert.equal(원격.중간회수간격ms({ SYNK_REMOTE_CHECKPOINT_SEC: v }), 300000, v);
});

test('중간 회수 한 번 · 검사한 묶음만 남기고 앞 번호를 지우며, 키가 들었거나 실패면 아무것도 남기지 않는다', async t => {
  const 뿌리 = 방(t, 'ck');
  const 칸 = path.join(뿌리, '.tmp', 원격.중간칸);
  const 받은 = [];
  const 공통 = { 주소: 'h', 작업ID: 'c-1-aaaaaaaa', 기준: 'b'.repeat(40), 저장뿌리: 뿌리, 머리: 'b'.repeat(40) };
  const 하나 = await 원격.중간회수한번({ ...공통, ssh: 가짜ssh(답([파일항목('a.txt', 'half\n'), { path: 'old.txt', status: 'D' }]), 0, 받은), 번호: 1 });
  assert.equal(하나.개수, 2);
  assert.equal(하나.자리, path.join(칸, 'c-1-aaaaaaaa-1'));
  assert.equal(읽기(하나.자리, 'files/a.txt'), 'half\n');
  const m = JSON.parse(읽기(하나.자리, 'manifest.json'));
  assert.deepEqual(m.files.map(f => `${f.status} ${f.path}`), ['M a.txt', 'D old.txt']);
  assert.match(읽기(하나.자리, '결과.txt'), /중간 결과 .* 이 PC에 반영하지 않았다/);
  assert.match(받은[0], /\.peek-index/);
  // 다음 번호가 받으면 앞 자리를 지운다.
  const 둘 = await 원격.중간회수한번({ ...공통, ssh: 가짜ssh(답([파일항목('a.txt', 'more\n'), 파일항목('n.txt', 'n\n', 'A')])), 번호: 2, 앞자리: 하나.자리 });
  assert.equal(둘.개수, 2);
  assert.deepEqual(fs.readdirSync(칸), ['c-1-aaaaaaaa-2']);
  // 보낸 API 키가 든 묶음 · 서버 실패 · 오류 답 · 바뀐 것 없음 · 깨진 묶음은 null이고 아무것도 남기지 않는다.
  const 없음들 = [
    [가짜ssh(답([파일항목('k.txt', 'sk-ant-secret-1')]))],
    [가짜ssh(답([파일항목('a.txt', 'x')]), 1)],
    [가짜ssh(`@@SYNK ${JSON.stringify({ error: 'total too large' })}\n`)],
    [가짜ssh(답([]))],
    [가짜ssh(답([{ ...파일항목('a.txt', 'x'), sha256: '0'.repeat(64) }]))],
    [가짜ssh('답 없음\n')],
  ];
  for (const [i, [ssh]] of 없음들.entries()) {
    assert.equal(await 원격.중간회수한번({ ...공통, ssh, 번호: 3 + i, 앞자리: 둘.자리, 금지키들: ['sk-ant-secret-1'] }), null, `${i}`);
  }
  assert.deepEqual(fs.readdirSync(칸), ['c-1-aaaaaaaa-2'], '실패하면 앞 결과를 지우지 않는다');
  // 스폰부터 던지면 null.
  assert.equal(await 원격.중간회수한번({ ...공통, ssh: { ssh스폰: () => { throw new Error('SSH_ARGS_INVALID'); } }, 번호: 9 }), null);
});

test('중간 회수 한 번 · 시간 안에 끝나지 않으면 끊고 null', async t => {
  const 뿌리 = 방(t, 'ck');
  const ssh = { ssh스폰: (주소, 명령, stdio) => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio }) };
  const 시작 = Date.now();
  assert.equal(await 원격.중간회수한번({ ssh, 주소: 'h', 작업ID: 'c-1', 기준: 'b'.repeat(40), 저장뿌리: 뿌리, 머리: 'b'.repeat(40), 시간ms: 300 }), null);
  assert.ok(Date.now() - 시작 < 20000);
});

test('중간 결과 자리 · 워크트리에서는 공용 작업본에 둔다 · 7일 넘은 자리는 치운다', t => {
  const 본 = 방(t, 'main');
  git(본, 'init', '-q', '-b', 'master');
  쓰기(본, 'a.txt', '1');
  git(본, 'add', '-A'); git(본, 'commit', '-qm', 'one');
  const 사본 = path.join(방(t, 'wt'), 'w');
  git(본, 'worktree', 'add', '-q', 사본);
  assert.equal(path.resolve(원격.중간저장뿌리(사본)), path.resolve(본));
  assert.equal(path.resolve(원격.중간저장뿌리(본)), path.resolve(본));
  const 저장소밖 = 방(t, 'plain');
  assert.equal(원격.중간저장뿌리(저장소밖), 저장소밖);

  const 칸 = path.join(본, '.tmp', 원격.중간칸);
  for (const n of ['c-1-aaaaaaaa-1', 'c-2-bbbbbbbb-3', '남의것']) fs.mkdirSync(path.join(칸, n), { recursive: true });
  const 옛날 = new Date(Date.now() - 8 * 24 * 3600_000);
  fs.utimesSync(path.join(칸, 'c-1-aaaaaaaa-1'), 옛날, 옛날);
  fs.utimesSync(path.join(칸, '남의것'), 옛날, 옛날);
  원격.오래된중간치우기(본);
  assert.deepEqual(fs.readdirSync(칸).sort(), ['c-2-bbbbbbbb-3', '남의것'].sort());
});

test('예약 보고 · 정한 꼴의 절대 경로에만 한 줄씩 덧붙인다', t => {
  const d = 방(t, 'sched');
  const p = path.join(d, 'remote-report-origin-build-shift-1-2.jsonl');
  assert.equal(원격.예약보고쓰기({ SYNK_SCHED_REMOTE_REPORT: p }, { a: 1 }), true);
  assert.equal(원격.예약보고쓰기({ SYNK_SCHED_REMOTE_REPORT: p }, { a: 2 }), true);
  assert.deepEqual(fs.readFileSync(p, 'utf8').trim().split('\n').map(l => JSON.parse(l)), [{ a: 1 }, { a: 2 }]);
  for (const 나쁜 of ['remote-report-x.jsonl', path.join(d, 'other.jsonl'), path.join(d, 'remote-report-x.json'), '']) {
    assert.equal(원격.예약보고쓰기({ SYNK_SCHED_REMOTE_REPORT: 나쁜 }, { a: 3 }), false, 나쁜);
  }
  assert.equal(원격.예약보고쓰기({}, { a: 3 }), false);
  assert.equal(원격.예약보고쓰기({ SYNK_SCHED_REMOTE_REPORT: path.join(d, '없는방', 'remote-report-x.jsonl') }, { a: 3 }), false);
});

// ── 처음부터 끝까지(가짜 서버) ───────────────────────────────────────
test('끝까지 · 서버가 도중에 끊겨도 받아 둔 중간 결과가 이 PC에 남고(반영은 하지 않는다), 예약 보고에 그 자리가 적힌다', 끝까지, async t => {
  const 판 = 무대(t);
  const 보고 = path.join(방(t, 'sched'), 'remote-report-origin-build-shift-1-2.jsonl');
  const 칸 = path.join(판.뿌리, '.tmp', 원격.중간칸);
  // 중간 결과가 생기면 잠금 세션을 끊는다 — 서버가 내려간 것과 같다.
  const 시계 = setInterval(() => {
    let 생김 = false;
    try { 생김 = fs.readdirSync(칸).length > 0; } catch { /* 아직 */ }
    if (생김 && 판.잠금자식) { clearInterval(시계); 판.잠금자식.stdin.end(); }
  }, 100);
  t.after(() => clearInterval(시계));
  const r = await 판.돌기({ aaa: { write: { 'a.txt': 'half done\n', '새/파일.txt': 'new\n' }, rm: ['sub/del.txt'], hang: true }, bbb: {} },
    { 환경: { SYNK_REMOTE_CHECKPOINT_SEC: '1', SYNK_SCHED_REMOTE_REPORT: 보고 } });
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /지시문을 보낸 뒤 실패했다/);
  assert.match(r.stderr, /중간 결과를 받아 두었다 · 바뀐 파일 3개/);
  assert.match(r.stderr, /서버에서 결과를 되받지 못했지만, \S+에 받아 둔 중간 결과가 있다 · 바뀐 파일 3개/);
  assert.ok(!판.기록().some(x => x.who === 'bbb'), '다음 계정으로 넘어가지 않는다');
  // 이 PC의 작업 파일은 그대로다.
  assert.equal(읽기(판.뿌리, 'a.txt'), 'a1\n');
  assert.equal(읽기(판.뿌리, 'sub/del.txt'), 'bye\n');
  const 이름들 = fs.readdirSync(칸);
  assert.equal(이름들.length, 1);
  const 자리 = path.join(칸, 이름들[0]);
  const m = JSON.parse(읽기(자리, 'manifest.json'));
  assert.deepEqual(m.files.map(f => `${f.status} ${f.path}`).sort(), ['A 새/파일.txt', 'D sub/del.txt', 'M a.txt']);
  assert.equal(읽기(자리, 'files/a.txt'), 'half done\n');
  assert.equal(읽기(자리, 'files/새/파일.txt'), 'new\n');
  const 줄들 = fs.readFileSync(보고, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(줄들.length, 1);
  assert.deepEqual({ ...줄들[0], ts: 'x' }, { ts: 'x', exitCode: 1, dispatched: true, checkpoint: 자리, checkpointFiles: 3 });
  // 엿보는 동안 claude를 멈추지 않았다 — 중간 회수 명령에는 멈추기가 없다.
  const 엿본 = 판.명령들.filter(c => /\.peek-index/.test(c.명령));
  assert.ok(엿본.length >= 1);
  assert.ok(엿본.every(c => !/synk_stop/.test(c.명령)));
  비밀샘없음(판, r);
});

test('끝까지 · 정상으로 끝나면 결과를 반영하고 중간 결과 자리를 남기지 않는다 · 예약 보고는 성공 한 줄', 끝까지, async t => {
  const 판 = 무대(t);
  const 보고 = path.join(방(t, 'sched'), 'remote-report-origin-build-enter-1-2.jsonl');
  const r = await 판.돌기({ aaa: { write: { 'a.txt': 'remote\n' } } }, { 환경: { SYNK_REMOTE_CHECKPOINT_SEC: '1', SYNK_SCHED_REMOTE_REPORT: 보고 } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'a.txt'), 'remote\n');
  const 칸 = path.join(판.뿌리, '.tmp', 원격.중간칸);
  assert.deepEqual(fs.existsSync(칸) ? fs.readdirSync(칸) : [], []);
  assert.ok(!/중간 결과가 있다/.test(r.stderr));
  const 줄 = JSON.parse(fs.readFileSync(보고, 'utf8').trim());
  assert.deepEqual({ ...줄, ts: 'x' }, { ts: 'x', exitCode: 0, dispatched: true, checkpoint: null, checkpointFiles: 0 });
});

test('끝까지 · SYNK_REMOTE_CHECKPOINT_SEC=0이면 엿보지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { write: { 'a.txt': 'remote\n' } } }, { 환경: { SYNK_REMOTE_CHECKPOINT_SEC: '0' } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!판.명령들.some(c => /\.peek-index/.test(c.명령)));
});
