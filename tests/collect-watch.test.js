'use strict';

// 수집 서버 감시(2026-12-03) — 회사 주 노드 스크립트(tools/collect-watch/watch.py)의 파이썬 시험을 돌리고,
// PC 설치 도구(install.cjs)가 짐을 바르게 싸고 서버 신원 · 텔레그램 자격을 확인하기 전에 아무것도 쓰지 않는지 본다. 서버 · 텔레그램은 건드리지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 폴더 = path.join(__dirname, '..', 'tools', 'collect-watch');
const 설치 = require(path.join(폴더, 'install.cjs'));
const python = process.platform === 'win32' ? 'python' : 'python3';
// 시험에서만 쓰는 가짜 봇 열쇠(watch.test.py와 같은 꼴, 실제 열쇠가 아니다)
const 가짜자격 = `TELEGRAM_BOT_TOKEN=1234567890:${'A'.repeat(35)}\nTELEGRAM_CHAT_ID=6017495834\n`;

// 원격 원문을 이 PC에서 그대로 돌린다(GPT collect-server-backend GB3). 서버 신원 · systemctl · 파일 쓰기 · 권한 바꿈 · 기다림만
// 가짜로 바꿔 끼우고, 무엇을 어떤 차례로 불렀는지 기록을 받는다. 자격 파일은 임시 폴더에 둔다(null이면 없음).
// 서비스상태는 systemctl is-active <서비스>가 차례로 돌려줄 글이다(마지막 글을 되풀이한다).
function 원격흉내(짐, { 자격 = null, 서비스상태 = ['inactive'] } = {}) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-remote-'));
  try {
    const 자격파일 = path.join(방, 'telegram.env');
    if (자격 !== null) fs.writeFileSync(자격파일, 자격);
    const 글 = (p) => JSON.stringify(p.replaceAll('\\', '/'));
    const 상수 = "OPT='/opt/synk-collect-watch';CFG='/etc/synk-pulse-request-alert/telegram.env';VAR='/var/lib/synk-collect-watch';UNIT='synk-collect-watch'";
    let 원문 = 설치.원격원문({ ...짐, expect: { id: 'fake-node', project: 'synk-bake-unmet27' } });
    assert.ok(원문.includes(상수) && 원문.includes("out={'mode'"), '바꿔 끼울 자리가 원문에 있다');
    // OPT는 짐의 watch.py를 찾는 열쇠라 그대로 둔다(폴더 만들기 · 쓰기는 아래 가짜가 기록만 한다)
    원문 = 원문.replace(상수, `OPT='/opt/synk-collect-watch';CFG=${글(자격파일)};VAR=${글(path.join(방, 'var'))};UNIT='synk-collect-watch'`);
    // os의 쓰기 · 기다림은 첫 줄(import) 바로 뒤에서, 원문의 함수(meta · sh · put)는 정의가 다 끝난 뒤(out= 앞)에서 바꿔 끼운다
    const 가짜os = ['import sys as _sys,time as _time',
      "def _log(*a):print('LOG '+json.dumps(list(a),ensure_ascii=False),file=_sys.stderr,flush=True)",
      "for _n in ('makedirs','mkdir','chown','chmod','replace','rename','unlink','remove'):setattr(os,_n,(lambda n:lambda *a,**k:_log(n,str(a[0]) if a else ''))(_n))",
      "_clock=[0.0]",
      "def _tick():\n _clock[0]+=10\n return _clock[0]",
      "_time.monotonic=_tick",
      "_time.sleep=lambda s:_log('sleep',s)"].join('\n') + '\n';
    const 가짜함수 = ["def meta(p):return {'instance/id':'fake-node','project/project-id':'synk-bake-unmet27'}.get(p)",
      `_ACTIVE=${JSON.stringify(서비스상태)}`,
      'def sh(a,t=120):',
      " _log('sh',*a)",
      " if a[:3]==['systemctl','is-active','synk-collect-watch.service']:return {'code':0,'out':_ACTIVE.pop(0) if len(_ACTIVE)>1 else _ACTIVE[0],'err':''}",
      " return {'code':0,'out':'','err':''}",
      "def put(path,data,mode):_log('put',path)"].join('\n') + '\n';
    const 첫줄끝 = 원문.indexOf('\n') + 1;
    원문 = 원문.slice(0, 첫줄끝) + 가짜os + 원문.slice(첫줄끝);
    const 끝 = 원문.indexOf("out={'mode'");
    원문 = 원문.slice(0, 끝) + 가짜함수 + 원문.slice(끝);
    const r = spawnSync(python, ['-X', 'utf8', '-B', '-'], { input: 원문, encoding: 'utf8', windowsHide: true, timeout: 60000 });
    const 기록 = r.stderr.split(/\r?\n/).filter((줄) => 줄.startsWith('LOG ')).map((줄) => JSON.parse(줄.slice(4)));
    const 결과 = r.status === 0 ? JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1)) : null;
    return { r, 기록, 결과, 남은것: fs.readdirSync(방) };
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
}
const 쓰기 = (줄) => ['makedirs', 'mkdir', 'chown', 'chmod', 'replace', 'rename', 'unlink', 'remove', 'put'].includes(줄[0]);

test('감시 스크립트 파이썬 시험이 통과하고 임시 폴더를 남기지 않는다', (t) => {
  // 파이썬의 임시 자리를 빈 폴더로 돌려, 시험이 만든 DB · 장부 · 설정 폴더가 끝난 뒤 남지 않는지 본다(GPT collect-server-backend GD10)
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-pytest-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const r = spawnSync(python, ['-X', 'utf8', '-B', path.join(폴더, 'watch.test.py')], { encoding: 'utf8', windowsHide: true, timeout: 120000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', TMPDIR: 임시, TEMP: 임시, TMP: 임시 } });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`.slice(-4000));
  assert.match(r.stderr, /\nOK\s*$/);
  assert.deepEqual(fs.readdirSync(임시), []);
});

test('깔 파일 셋의 자리와 해시가 저장소 바이트와 같고 LF다', () => {
  const 파일 = 설치.깔파일();
  assert.deepEqual(파일.map((f) => f.path), ['/opt/synk-collect-watch/watch.py', '/etc/systemd/system/synk-collect-watch.service', '/etc/systemd/system/synk-collect-watch.timer']);
  for (const f of 파일) {
    const 바이트 = fs.readFileSync(path.join(폴더, f.로컬));
    assert.equal(f.sha256, crypto.createHash('sha256').update(바이트).digest('hex'));
    assert.equal(Buffer.from(f.b64, 'base64').equals(바이트), true);
    assert.equal(f.mode, '644');
    assert.equal(바이트.includes(13), false, `${f.로컬}은 LF여야 서버에 그대로 깔린다`);
  }
});

test('짐에는 깔 파일만 있고 열쇠 · 장부가 없다', () => {
  for (const 방식 of ['install', 'check', 'test', 'off', 'status']) {
    const 짐 = 설치.짐만들기(방식);
    assert.deepEqual(Object.keys(짐).sort(), ['files', 'mode']);
    assert.doesNotMatch(설치.원격원문(짐), /TELEGRAM_BOT_TOKEN=|\d{5,20}:[A-Za-z0-9_-]{30,80}/);
  }
  assert.equal(설치.짐만들기('install', { 타이머끔: true }).holdTimer, true);
  assert.equal(설치.짐만들기('status', { 타이머끔: true }).holdTimer, undefined);
});

test('원격 원문은 서버 신원과 텔레그램 자격을 확인하기 전에 아무것도 쓰지 않는다', () => {
  const 원문 = 설치.원격원문({ ...설치.짐만들기('install'), expect: { id: '0', project: 'nope' } });
  // 이 PC · CI에는 GCE 메타데이터가 없어 신원이 맞지 않는다 — 파일 · 단위를 쓰기 전에 멈춰야 한다.
  const r = spawnSync(python, ['-X', 'utf8', '-'], { input: 원문, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /REMOTE_IDENTITY/);
  assert.equal(r.stdout.trim(), '');
  assert.ok(원문.indexOf("'REMOTE_IDENTITY'") < 원문.indexOf("if P['mode']=='install':"), '신원 확인이 설치보다 앞');
  // 확인 방식은 쓰는 명령 없이 이 판의 watch.py를 읽기 전용(--dry-run)으로만 돌린다.
  const 확인 = 원문.slice(원문.indexOf("elif P['mode']=='check':"), 원문.indexOf("elif P['mode']=='test':"));
  assert.match(확인, /preview\(\)/);
  assert.doesNotMatch(확인, /put\(|enable|disable|daemon-reload/);
  const 미리 = 원문.slice(원문.indexOf('def preview():'), 원문.indexOf("out={'mode'"));
  assert.match(미리, /ns\['main'\]\(\['--dry-run'\],state_dir=VAR\)/);
  assert.doesNotMatch(미리, /put\(|makedirs|systemctl/);
});

test('신원이 맞아도 텔레그램 자격 파일이 없거나 읽지 못하는 꼴(빈 파일 포함)이면 폴더 · 권한 · 파일 · 단위를 하나도 건드리지 않고 멈춘다(GPT collect-server-backend GB3 · GC1)', () => {
  for (const 타이머끔 of [false, true]) {
    const 짐 = 설치.짐만들기('install', { 타이머끔 });
    const 없음 = 원격흉내(짐, { 자격: null });
    assert.equal(없음.r.status, 1, 없음.r.stdout + 없음.r.stderr);
    assert.match(없음.r.stderr, /CONFIG_MISSING/);
    assert.deepEqual(없음.기록, [], '자격 확인 전에는 systemctl도 쓰기도 없다');
    for (const [자격, 코드] of [['', 'CONFIG_TOKEN_INVALID'], ['TELEGRAM_BOT_TOKEN=abc\nTELEGRAM_CHAT_ID=6017495834\n', 'CONFIG_TOKEN_INVALID'],
      [`TELEGRAM_BOT_TOKEN=1234567890:${'A'.repeat(35)}\nTELEGRAM_CHAT_ID=방\n`, 'CONFIG_CHAT_INVALID']]) {
      const 틀림 = 원격흉내(짐, { 자격 });
      assert.equal(틀림.r.status, 1, 틀림.r.stdout + 틀림.r.stderr);
      assert.match(틀림.r.stderr, new RegExp(`CONFIG_INVALID.*${코드}`));
      assert.deepEqual(틀림.기록, [], `${코드}: 타이머도 끄지 않고 아무것도 쓰지 않는다`);
      assert.doesNotMatch(틀림.r.stderr, /1234567890:A/, '열쇠 값은 찍지 않는다');
    }
  }
  // 맞는 자격이면 그제야 폴더를 만들고 파일을 쓴다
  const 됨 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격 });
  assert.equal(됨.r.status, 0, 됨.r.stdout + 됨.r.stderr);
  assert.ok(됨.기록.some(쓰기));
  assert.equal(됨.결과.status.config.check, 'OK');
});

test('--설치 --타이머끔 재설치는 타이머를 먼저 끄고 도는 회차가 끝나기를 기다린 뒤 파일을 바꾸고, 끝나지 않으면 바꾸지 않는다(GPT collect-server-backend GC2)', () => {
  const 짐 = 설치.짐만들기('install', { 타이머끔: true });
  const 됨 = 원격흉내(짐, { 자격: 가짜자격, 서비스상태: ['activating', 'activating', 'inactive'] });
  assert.equal(됨.r.status, 0, 됨.r.stdout + 됨.r.stderr);
  const 차례 = 됨.기록.map((줄) => 줄.join(' '));
  const 끔 = 차례.indexOf('sh systemctl disable --now synk-collect-watch.timer');
  const 물음 = 차례.map((줄, i) => (줄 === 'sh systemctl is-active synk-collect-watch.service' ? i : -1)).filter((i) => i >= 0);
  const 첫쓰기 = 됨.기록.findIndex(쓰기);
  assert.ok(끔 === 0, '타이머 끄기가 맨 먼저');
  assert.equal(물음.length, 3, '도는 회차가 끝날 때까지 묻는다');
  assert.ok(끔 < 물음[0] && 물음.at(-1) < 첫쓰기, '파일은 타이머를 끄고 회차가 끝난 뒤에 바꾼다');
  assert.ok(첫쓰기 < 차례.indexOf('sh systemctl daemon-reload'));
  assert.equal(됨.결과.settled, 'inactive');
  assert.ok(!차례.some((줄) => /systemctl (?:enable|start) /.test(줄)), '타이머를 켜거나 회차를 돌리지 않는다');
  // 회차가 끝나지 않으면(기다림 한도를 넘김) 파일을 바꾸지 않고 멈춘다
  const 막힘 = 원격흉내(짐, { 자격: 가짜자격, 서비스상태: ['activating'] });
  assert.equal(막힘.r.status, 1, 막힘.r.stdout + 막힘.r.stderr);
  assert.match(막힘.r.stderr, /TIMER_NOT_SETTLED/);
  assert.ok(!막힘.기록.some(쓰기), '기다림이 끝나지 않으면 아무것도 쓰지 않는다');
  // 타이머를 켜는 --설치는 파일을 바꾼 뒤 켜고, 켠 뒤 한 회차를 당겨 돌린다(GC1의 서비스 결과)
  const 켬 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격 }).기록.map((줄) => 줄.join(' '));
  const 켜기 = 켬.indexOf('sh systemctl enable --now synk-collect-watch.timer');
  assert.ok(켬.indexOf('sh systemctl daemon-reload') < 켜기 && 켜기 < 켬.indexOf('sh systemctl start synk-collect-watch.service'));
});

test('확인 방식은 감시 스크립트를 깔지 않고 읽기 전용으로 돌려 보낼 글을 돌려준다', (t) => {
  // 원격 원문의 preview()만 떼어 이 PC에서 돌린다 — docker가 없으니 읽기 실패 코드가 나오고, 아무것도 만들지 않는다.
  const 원문 = 설치.원격원문({ ...설치.짐만들기('check'), expect: { id: '0', project: 'nope' } });
  const 머리 = 원문.slice(0, 원문.indexOf("out={'mode'"));
  const 빈방 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-preview-'));
  t.after(() => fs.rmSync(빈방, { recursive: true, force: true }));
  const 시험 = 머리.replace("VAR='/var/lib/synk-collect-watch'", `VAR=${JSON.stringify(path.join(빈방, 'state').replaceAll('\\', '/'))}`)
    + "\nprint(json.dumps(preview(),ensure_ascii=False))\n";
  const r = spawnSync(python, ['-X', 'utf8', '-'], { input: 시험, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const 결과 = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(결과.event, 'SYNK_COLLECT_WATCH_DRY_RUN');
  assert.ok(['DOCKER_INSPECT_FAILED', 'APP_NOT_RUNNING', 'DOCKER_INSPECT_INVALID'].includes(결과.read), 결과.read);
  assert.deepEqual(fs.readdirSync(빈방), [], '장부 · 상태 폴더를 만들지 않는다');
});

test('인자는 엄격하게 읽는다 — 모르는 옵션 · 방식 둘 · 설치 밖의 --타이머끔은 멈춘다', () => {
  assert.deepEqual(설치.인자읽기([]), { 방식: null, 옵션: {} });
  assert.equal(설치.인자읽기(['--확인']).방식, 'check');
  assert.equal(설치.인자읽기(['--상태']).방식, 'status');
  assert.deepEqual(설치.인자읽기(['--설치', '--타이머끔']), { 방식: 'install', 옵션: { 타이머끔: true } });
  for (const 틀린 of [['--시험', '--타이머끔'], ['--확인', '--타이머끔'], ['constructor'], ['toString'], ['__proto__'], ['--status'], ['--dry-run'], ['--설치', '--끄기'], ['--설치', '--열쇠바꿈']]) {
    assert.throws(() => 설치.인자읽기(틀린), /^Error: USAGE/, 틀린.join(' '));
  }
});

test('판정: 기존 타이머가 살아 있다는 것만으로 설치 · 끄기를 성공으로 보지 않는다', () => {
  const files = Object.fromEntries(설치.깔파일().map((f) => [f.path, true]));
  const 자격 = { mode: '0o600', uid: 0, gid: 0, check: 'OK' };
  const 상태 = { timerEnabled: 'enabled', timerActive: 'active', files, config: 자격, service: ['Result=success', 'ExecMainStatus=0', 'ActiveState=inactive'], statePresent: true };
  const 좋은 = { daemonReload: 0, enable: { code: 0 }, firstRun: { code: 0 }, status: 상태 };
  assert.equal(설치.판정('install', 좋은), true);
  assert.equal(설치.판정('install', { ...좋은, enable: { code: 1 } }), false);
  assert.equal(설치.판정('install', { ...좋은, daemonReload: 1 }), false);
  assert.equal(설치.판정('install', { ...좋은, status: { ...상태, files: { ...files, '/opt/synk-collect-watch/watch.py': false } } }), false);
  assert.equal(설치.판정('install', { ...좋은, status: { ...상태, config: null } }), false, '텔레그램 자격 파일이 없으면 실패');
  assert.equal(설치.판정('install', { ...좋은, status: { ...상태, config: { ...자격, mode: '0o644' } } }), false);
  // 자격 파일이 root 0600이어도 비었거나 꼴이 틀리면 실패, 당겨 돌린 회차가 1로 끝났어도 실패(GPT collect-server-backend GC1)
  assert.equal(설치.판정('install', { ...좋은, status: { ...상태, config: { ...자격, check: 'CONFIG_TOKEN_INVALID' } } }), false, '빈 자격 파일');
  assert.equal(설치.판정('install', { ...좋은, status: { ...상태, config: { mode: '0o600', uid: 0, gid: 0 } } }), false, '내용 검사 결과가 없으면 실패');
  assert.equal(설치.판정('install', { ...좋은, firstRun: { code: 1 }, status: { ...상태, service: ['Result=exit-code', 'ExecMainStatus=1', 'ActiveState=failed'] } }), false, '서비스가 1로 끝남');
  assert.equal(설치.판정('install', { ...좋은, status: { ...상태, service: ['Result=exit-code', 'ExecMainStatus=1', 'ActiveState=failed'] } }), false);
  assert.equal(설치.판정('install', { ...좋은, firstRun: undefined }), false, '회차를 돌려 보지 않았으면 실패');
  const 끔상태 = { ...상태, timerEnabled: 'disabled', timerActive: 'inactive' };
  const 끔 = { disable: { code: 0 }, settled: 'inactive', daemonReload: 0, status: 끔상태 };
  assert.equal(설치.판정('install', 끔, { 타이머끔: true }), true);
  assert.equal(설치.판정('install', { ...끔, status: { ...끔상태, timerActive: 'active' } }, { 타이머끔: true }), false);
  assert.equal(설치.판정('install', { ...끔, settled: null }, { 타이머끔: true }), false, '도는 회차가 끝나지 않았으면 실패');
  assert.equal(설치.판정('install', { ...끔, status: { ...끔상태, config: { ...자격, check: 'CONFIG_TOKEN_INVALID' } } }, { 타이머끔: true }), false);
  assert.equal(설치.판정('install', 끔), false, '타이머끔 없이 같은 결과는 설치 실패');
  assert.equal(설치.판정('check', { preview: { event: 'SYNK_COLLECT_WATCH_DRY_RUN', wouldSend: [] } }), true);
  assert.equal(설치.판정('check', { preview: null }), false);
  assert.equal(설치.판정('off', { disable: { code: 0 }, status: { timerActive: 'inactive' } }), true);
  assert.equal(설치.판정('off', { disable: { code: 0 }, status: { timerActive: 'active' } }), false);
  assert.equal(설치.판정('test', { test: { ok: false } }), false);
});

test('원격 원문은 파이썬으로 읽히고, 짐은 한 번만 들어간다', () => {
  const 원문 = 설치.원격원문(설치.짐만들기('status'));
  assert.equal((원문.match(/__PAYLOAD__/g) || []).length, 0);
  assert.doesNotMatch(원문, /set -x|print\(P|print\(json\.dumps\(P/);
  const r = spawnSync(python, ['-X', 'utf8', '-c', 'import ast,sys;ast.parse(sys.stdin.read());print("ok")'], { input: 원문, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(r.stdout.trim(), 'ok', r.stderr);
});

test('미리 보기는 원격에 닿지 않고, 오류 글에 열쇠 꼴이 찍히지 않는다', () => {
  const 글 = JSON.stringify(설치.미리보기());
  assert.match(글, /synk-pulse-request-alert\/telegram\.env/);
  assert.equal(설치.가리기('실패 bot1234567890:' + 'B'.repeat(35) + '/sendMessage'), '실패 bot<열쇠>/sendMessage');
});
