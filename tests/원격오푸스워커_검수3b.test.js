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
// ── 10b) GPT r3 회수/인증/고정/명령 길이 ─────────────────────────────
test('r3 GA2 · 지운 경로의 부모가 링크로 바뀌면 작업 폴더 밖을 읽지 않는다', 끝까지, t => {
  const 판 = 무대(t);
  const 밖 = 방(t, 'collect-out');
  쓰기(밖, 'del.txt', 'SECRET-OUTSIDE');
  let 링크됨 = true;
  const 답 = 회수돌리기(판, {
    기준: w => 쓰기(w, 'sub/del.txt', 'base\n'),
    바꾸기: w => {
      fs.rmSync(path.join(w, 'sub'), { recursive: true });
      try { fs.symlinkSync(밖, path.join(w, 'sub'), 윈도우 ? 'junction' : 'dir'); } catch { 링크됨 = false; }
    },
  });
  if (!링크됨) { t.skip('링크를 만들 수 없다'); return; }
  const 글 = JSON.stringify(답);
  assert.ok(!글.includes(Buffer.from('SECRET-OUTSIDE').toString('base64')) && !글.includes('SECRET-OUTSIDE'), `작업 폴더 밖을 읽었다: ${글}`);
  const 줄 = (답.files || []).find(f => f.path === 'sub/del.txt');
  assert.ok(답.error || (줄 && 줄.status === 'D'), 글);
  assert.deepEqual(fs.readdirSync(밖), ['del.txt']);
});

test('r3 GA11 · 지운 경로를 확인하다 권한 오류가 나면 지운 것(D)으로 삼키지 않고 되받기를 멈춘다', 끝까지, t => {
  const 판 = 무대(t);
  const 앞 = path.join(방(t, 'preload'), 'eacces.js');
  fs.writeFileSync(앞, `const fs=require('fs'),o=fs.lstatSync;fs.lstatSync=function(p,...a){if(String(p).replace(/\\\\/g,'/').endsWith('/work/locked/f.txt'))throw Object.assign(new Error('EACCES: permission denied'),{code:'EACCES'});return o.call(this,p,...a)};`);
  const 답 = 회수돌리기(판, { 기준: w => 쓰기(w, 'locked/f.txt', 'keep\n'), 바꾸기: w => 추적풀기(w, 'locked/f.txt'), 앞 });
  assert.equal(답.files, undefined, JSON.stringify(답));
  assert.match(답.error, /EACCES/);
  // 오류가 없으면 같은 경우는 그대로 둔다(바이트가 같다).
  const 정상 = 회수돌리기(판, { 기준: w => 쓰기(w, 'locked/f.txt', 'keep\n'), 바꾸기: w => 추적풀기(w, 'locked/f.txt') });
  assert.deepEqual(정상.files.map(f => [f.path, f.status]), [['.gitignore', 'A']]);
});

test('r3 GA8 · .gitattributes의 eol=crlf로 체크아웃한 파일을 추적만 풀면 고친 것으로 내지 않는다(git 정규화 해시)', 끝까지, t => {
  const 판 = 무대(t);
  const 답 = 회수돌리기(판, {
    기준: w => { 쓰기(w, '.gitattributes', '*.txt text eol=crlf\n'); 쓰기(w, 'keep.txt', 'k1\nk2\n'); 쓰기(w, 'edit.txt', 'e1\n'); },
    바꾸기: w => { 쓰기(w, 'keep.txt', 'k1\r\nk2\r\n'); 쓰기(w, 'edit.txt', 'e2\r\n'); 추적풀기(w, 'keep.txt', 'edit.txt'); },
  });
  assert.equal(답.error, undefined, 답.error);
  assert.deepEqual(답.files.map(f => [f.path, f.status]).sort(), [['.gitignore', 'A'], ['edit.txt', 'M']]);
});

test('r3 GA3 · 정리는 예전 자리가 없어도 시도별 로그인 자리가 남았으면 @@READY를 내지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  await 판.잠금쥐기(t, 'c-1');
  fs.mkdirSync(path.join(판.서버집, 'claude-jobs', 'c-1'), { recursive: true });
  const 명령 = 원격.정리명령('c-1', { 남김: true, ...판.덧 });
  assert.ok(!명령.includes('ls -d'));
  for (const 남은 of ['c-1-2', 'c-1']) {
    쓰기(판.서버집, `ram-auth/${남은}/x`, 'x');
    // sudo rm이 지우지 못한 경우
    const 못 = 판.셸(`sudo() { case "$2" in rm) return 0;; esac; command sudo "$@"; }\n${명령}`);
    assert.equal(못.status, 0, 못.stderr);
    assert.ok(!/@@READY/.test(못.stdout), `${남은}이 남았는데 @@READY를 냈다`);
    const 됨 = 판.셸(명령);
    assert.match(됨.stdout, /^@@READY$/m, 됨.stderr);
    assert.deepEqual(판.로그인들(), []);
  }
});

test('r3 GA4 · 되받을 때 auth status가 시간 초과(124)로 끝나면 출력이 있어도 믿지 않고 되받지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { refresh: 500, authRc: 124 } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(판.표('aaa'), 'tok-aaa', '시간 초과한 auth status로 로그인을 덮었다');
  assert.match(r.stderr, /서버의 로그인을 확인하지 못했다\(auth status 종료 124\)/);
  assert.deepEqual(판.로그인들(), []);
  비밀샘없음(판, r);
});

test('r3 GA5 · 되받기 응답이 끊겨도 서버의 로그인 자리가 남아 두 번째 시도에서 갱신분을 받고, 판정한 뒤에 지운다', 끝까지, async t => {
  const 판 = 무대(t);
  let 끊음 = 0;
  판.끼우기 = 명령 => {
    if (!/claude auth status/.test(명령) || 끊음) return null;
    끊음++;
    const 진짜 = 판.셸(명령); // 서버에서는 끝까지 돌았지만 응답이 오는 길에 끊겼다
    assert.equal(진짜.status, 0, 진짜.stderr);
    assert.match(진짜.stdout, /^@@PULL_OK\r?$/m);
    return { status: 255, stdout: '', stderr: 'connection reset' };
  };
  const r = await 판.돌기({ aaa: { refresh: 500 } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(끊음, 1);
  assert.equal(판.표('aaa'), 'tok-aaa-new', '두 번째 되받기에서 갱신된 로그인을 잃었다');
  const 회수들 = 판.명령들.map((c, i) => (/claude auth status/.test(c.명령) ? i : -1)).filter(i => i >= 0);
  assert.equal(회수들.length, 2);
  const 폐기 = 판.명령들.findIndex(c => /rm -rf "\$AUTH_DIR"\n\[ ! -e "\$AUTH_DIR" \] && \[ ! -L "\$AUTH_DIR" \]/.test(c.명령));
  assert.ok(폐기 > 회수들[1], '판정하기 전에 로그인 자리를 지웠다');
  assert.deepEqual(판.로그인들(), []);
  비밀샘없음(판, r);
});

test('r3 GA15 · auth status가 프로세스를 남기면 그 뒤의 로그인을 읽지 않는다(앞뒤 모두 0개 확인)', 끝까지, async t => {
  const 판 = 무대(t);
  const pid파일 = `${판.서버집.replaceAll('\\', '/')}/auth-daemon.pid`;
  const r = await 판.돌기({ aaa: { refresh: 500, authDaemon: pid파일 } });
  assert.equal(r.code, 0, r.stderr);
  const pid = fs.readFileSync(pid파일, 'utf8').trim();
  t.after(() => spawnSync(배시, ['-c', `kill -KILL ${pid} 2>/dev/null; true`], { windowsHide: true }));
  assert.equal(판.표('aaa'), 'tok-aaa', 'auth status 뒤에 프로세스가 남았는데 로그인을 되받았다');
  assert.match(r.stderr, /서버의 로그인을 확인하지 못했다/);
  assert.equal(살아있나(pid), false);
  assert.deepEqual(판.로그인들(), []);
});

test('r3 GA6 · 조직은 오푸스워커 다시인증점검과 같은 규칙으로 견준다', () => {
  assert.equal(원격.조직같음({ orgId: 'ORG-1', orgName: '옛 이름' }, { orgId: 'org-1 ', orgName: '새 이름' }), true);
  assert.equal(원격.조직같음({ orgId: 'o', orgName: 'n' }, { orgName: 'n' }), false);
  assert.equal(원격.조직같음({ orgName: 'n' }, { orgId: 'o', orgName: 'n' }), false);
  assert.equal(원격.조직같음({ orgName: 'Team' }, { orgName: ' team' }), true);
  assert.equal(원격.조직같음({ orgName: 'n' }, {}), false);
  assert.equal(원격.조직같음({ orgId: '', orgName: '' }, { orgId: ' ', orgName: null }), false);
  assert.equal(원격.조직같음(null, undefined), false);
  // 이 PC 계정과 서버 확인의 조직 판정이 오푸스워커와 같다.
  const 계정 = { email: 'a@example.com', orgId: 'o', orgName: 'old' };
  for (const 다시 of [{ orgId: 'o', orgName: 'new' }, { orgId: 'p', orgName: 'old' }, { orgId: null, orgName: 'old' }]) {
    const 오푸스판정 = 오푸스.다시인증점검({ 됨: true, email: 'a@example.com', ...다시 }, 계정) == null;
    assert.equal(원격.조직같음(계정, 다시), 오푸스판정, JSON.stringify(다시));
  }
});

test('r3 GA7 · pin_id 열이 없는 예전 표에 고정이 이미 있으면 같은 잠금 안에서 비어 있지 않은 pin_id를 채우고 그 고정을 지킨다', async t => {
  const { DatabaseSync } = require('node:sqlite');
  const 가 = { 이름: 'a', configDir: 설정방, folder: 'a', email: 'a@example.com', orgId: 'oa' };
  const 옛표 = 파일 => {
    const db = new DatabaseSync(파일);
    db.exec('CREATE TABLE active_pin (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, kind TEXT NOT NULL, config_dir TEXT, alias TEXT NOT NULL, sub_hash TEXT, updated_at TEXT NOT NULL)');
    db.prepare("INSERT INTO active_pin VALUES (1, 1, 'default', NULL, 'old', 'h-old', 'x')").run();
    db.close();
  };
  const 열값 = 파일 => { const db = new DatabaseSync(파일); try { return { ...db.prepare('SELECT alias, pin_id FROM active_pin WHERE id = 1').get() }; } finally { db.close(); } };
  // 오푸스워커가 먼저 옮기지 않은 경우(그 사이 다른 워커가 예전 표를 만들었다)
  const 파일 = path.join(방(t, 'oldpin-row'), 'pin.sqlite');
  옛표(파일);
  const { code: 결과, stderr } = await 조용히(() => 원격.원자고정저장(파일, 가, { ...오푸스, 고정계정읽기: () => null }));
  assert.ok(결과.고정, stderr);
  assert.equal(결과.새로, false);
  assert.equal(결과.고정.alias, 'old');
  assert.ok(결과.고정.pinId && 결과.고정.pinId.trim(), '빈 pin_id로 남았다');
  assert.deepEqual(열값(파일), { alias: 'old', pin_id: 결과.고정.pinId });
  assert.equal(원격.원자고정저장(파일, 가).고정.pinId, 결과.고정.pinId, '다시 부를 때 세대가 바뀌었다');
  // 오푸스워커가 옮기는 기본 길에서도 비어 있지 않다.
  const 둘 = path.join(방(t, 'oldpin-row2'), 'pin.sqlite');
  옛표(둘);
  const { code: 기본 } = await 조용히(() => 원격.원자고정저장(둘, 가));
  assert.ok(기본.고정?.pinId?.trim());
  assert.equal(기본.고정.alias, 'old');
});

test('r3 GA13 · GA18 · HEAD 지문은 커밋과 브랜치를 함께 보고, 반영 직전 충돌찾기도 같은 커밋의 다른 브랜치를 잡는다', t => {
  const d = 저장소(t);
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 지문 = 원격.지금헤드지문(d);
  assert.equal(지문, `refs/heads/master@${머리}`);
  assert.deepEqual(원격.저장소자리(d), { 뿌리: path.resolve(git(d, 'rev-parse', '--show-toplevel')), 머리, 앞길: '', 지문 });
  const 스냅샷 = 원격.로컬스냅샷(d);
  git(d, 'checkout', '-q', '-b', 'other');
  assert.notEqual(원격.지금헤드지문(d), 지문);
  assert.deepEqual(원격.충돌찾기(d, 머리, 스냅샷, [], 지문).충돌, [{ path: '(HEAD)', 까닭: '이 PC의 브랜치가 시작할 때와 다르다' }]);
  assert.deepEqual(원격.충돌찾기(d, 머리, 스냅샷, []).충돌, [], '기준 지문 없이 부르는 예전 호출이 바뀌었다');
  git(d, 'checkout', '-q', '--detach');
  assert.equal(원격.지금헤드지문(d), `DETACHED@${머리}`);
  assert.equal(원격.지금헤드지문(path.join(d, '없음')), null);
});

test('r3 GA13 · 인증을 다시 보는 사이 브랜치를 바꾸면 지시문을 보내지 않고 막으며, 다른 계정이나 이 PC에서도 돌지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  let 인증 = 0;
  판.스폰끼우기 = 명령 => { if (/'auth' 'status'/.test(명령) && ++인증 === 2) git(판.뿌리, 'checkout', '-q', '-b', 'moved'); };
  const r = await 판.돌기({ aaa: {}, bbb: {} });
  assert.equal(인증, 2, r.stderr);
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /지시문을 보내기 직전에 이 PC의 HEAD가 바뀌었다/);
  assert.match(r.stderr, /이 PC의 상태 때문에 멈췄다/);
  assert.equal(판.기록().filter(x => x.prompt).length, 0, '브랜치가 바뀌었는데 지시문을 보냈다');
  assert.ok(!판.기록().some(x => x.who === 'bbb'), '다음 계정으로 넘어갔다');
  assert.deepEqual(r.로컬부름, []);
  assert.deepEqual(판.로그인들(), []);
  assert.equal(오푸스.고정계정읽기(판.상태파일), null);
});

test('r3 GA18 · 잠금을 기다리다 시간이 다 된 사이 같은 커밋의 다른 브랜치로 옮기면 --로컬대체여도 이 PC에서 돌지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const 앞 = 판.잠금띄우기('c-other', 5);
  t.after(() => { try { 앞.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  let 앞글 = '';
  앞.stdout.on('data', d => { 앞글 += d; });
  await 나올때까지(() => 앞글, /^@@LOCKED$/m);
  const 머리 = git(판.뿌리, 'rev-parse', 'HEAD');
  판.스폰끼우기 = 명령 => { if (/@@LOCKED/.test(명령)) git(판.뿌리, 'checkout', '-q', '-b', 'same-commit'); };
  const r = await 판.돌기({ aaa: {} }, { 덧: { 잠금대기초: 1 } });
  assert.equal(git(판.뿌리, 'rev-parse', 'HEAD'), 머리);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /HEAD가 바뀌어 이 PC에서 대신 돌지도 않는다 · 서버의 작업 잠금을 잡지 못했다/);
  assert.deepEqual(r.로컬부름, []);
  앞.stdin.end('@@CLEAN_RELEASE\n');
  await 앞.닫힘();
});

test('r3 · 모든 원격 명령은 운영 자리로 7,900바이트 아래이고 bash 문법이 맞다', { skip: 배시 ? false : 'bash가 없다' }, () => {
  const id = `c-${'a'.repeat(62)}`;
  const 명령들 = {
    잠금: 원격.잠금명령(id), 준비: 원격.준비명령({ 작업ID: id, 머리: 'a'.repeat(64), 원본주소: 'https://github.com/a/b.git' }),
    동기화: 원격.동기화명령({ 작업ID: id, 머리: 'a'.repeat(64) }), 변경쓰기: 원격.변경쓰기명령(id),
    쓰기: 원격.로그인쓰기명령(id, { 시도: 999 }), 회수: 원격.로그인회수명령(id, { 시도: 999 }), 폐기: 원격.로그인폐기명령(id, { 시도: 999 }),
    멈추기: 원격.멈추기명령(id), 정리: 원격.정리명령(id, { 남김: false }), 정리남김: 원격.정리명령(id, { 남김: true }), 작업본: 원격.작업본명령({ 작업ID: id, 머리: 'a'.repeat(64), 앞길: '가'.repeat(100) }),
    클로드: 원격.클로드명령({ 작업ID: id, 앞길: '가'.repeat(100), args: ['-p', '--model', 'claude-opus-5-5'], 한도초: 21660 }), 되받기: 원격.회수명령(id), 점검: 원격.점검글(),
  };
  for (const [이름, 글] of Object.entries(명령들)) {
    assert.ok(원격.원격명령(글).length < 7900, 이름);
    // 로그인 자리를 지우는 폐기와 점검 말고는 모두 잠금(실제 flock)을 먼저 보고, 그 전에 coding.op.lock 공유 잠금을 잡는다(GC1).
    if (!['폐기', '점검', '잠금'].includes(이름)) {
      // 로그인 쓰기와 정리는 배타로 쥔다 — 시간이 지난 로그인 쓰기가 끝나기 전에는 정리가 @@READY를 내지 못한다(v3 GD1).
      const 배타 = ['쓰기', '정리', '정리남김'].includes(이름);
      차례로(글, [`exec 8>>"$LOCK_DIR/coding.op.lock"; } && flock -w 120 ${배타 ? '-x' : '-s'} 8`, '{ flock -n -E 75 "$LOCK_DIR/coding.lock" true && false || [ $? = 75 ]; }'], 이름);
      // 오래 도는 claude 본실행만 확인 뒤 공유 잠금을 닫는다 — 짧은 통제 명령은 끝까지 쥔다.
      assert.equal(글.includes('\nexec 8>&-\n'), 이름 === '클로드', 이름);
    }
    assert.ok(!/claude-worker@|\.dirty-stop|\$HOME\/claude-|init\.scope/.test(글), 이름);
    const r = 배시돌기(['-n', '-s'], { input: 글 });
    assert.equal(r.status, 0, `${이름}: ${r.stderr}`);
  }
  // 끊겨서 놓일 때는 잠금 fd를 놓기 전에 runner가 sudo로 모두 멈추고 이 작업의 로그인을 지운다.
  const 잠금 = 명령들.잠금;
  assert.ok(잠금.includes('@@CLEAN_RELEASE'));
  // 놓을 때는 표시를 지운 뒤 coding.op.lock을 배타로 쥐어 앞서 통과한 통제 명령이 모두 끝나기를 기다리고 나서 정리한다(GC1).
  차례로(잠금, ['rm -f "$LOCK_DIR/coding.owner"; echo "@@RELEASED"', 'flock -w 120 -x 8', 'synk_stop </dev/null || true; sudo -n rm -rf "$AUTH_ROOT/'], '잠금 놓기');
  assert.ok(잠금.includes('chmod 700 "$LOCK_DIR"') && 잠금.includes('chmod 600 "$o"') && !/chmod 644|umask 022/.test(잠금));
});
