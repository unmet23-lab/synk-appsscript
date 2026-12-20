'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const api = require('../tools/GPT워커.js');
const remote = require('../tools/원격GPT워커.js');
const opus = require('../tools/원격오푸스워커.js');
const ledger = require('../tools/lib/오푸스라우팅장부.js');
const server = require('../tools/일꾼서버.js');
const runner = require('../tools/lib/관련시험몰이.cjs');
const schedule = require('../tools/클로드예약/실행.js');
const dev = require('../tools/일꾼시험.js');

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-remote-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = args => execFileSync('git', args, { cwd, windowsHide: true, stdio: 'pipe',
    env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))) });
  git(['init', '-q']);
  const file = path.join(cwd, 'backend.js');
  fs.writeFileSync(file, 'old');
  git(['add', '--', 'backend.js']);
  git(['-c', 'user.name=fixture', '-c', 'user.email=fixture.invalid', 'commit', '-qm', 'base']);
  const 옵션 = { 허용경로: ['backend.js', 'added.js'] };
  const ctx = { api, 옵션, 기준: api.본git지문(cwd), ...remote.스냅샷(cwd, 옵션, api) };
  const run = (files, extra = {}, more = {}) => remote.반입({ ...ctx, ...more, result: { clean: true, code: 0, files, ...extra } });
  return { cwd, file, run, git };
}
function row(p, str = 'new') {
  const buf = Buffer.from(str);
  return { path: p, status: 'M', mode: '100644', data: buf.toString('base64'), size: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}

test('원격 우선, 명시적 로컬과 즉시 복귀 및 강제 원격', () => {
  assert.equal(remote.원격대상(api.인자읽기([]), {}), true);
  assert.equal(remote.원격대상(api.인자읽기(['--로컬대체']), {}), true);
  assert.equal(remote.원격대상(api.인자읽기(['--로컬', '--로컬사유', 'windows-only']), {}), false);
  assert.equal(remote.원격대상({}, { SYNK_LOAD_GUARD: 'off' }), false);
  assert.throws(() => api.인자읽기(['--로컬']));
  assert.throws(() => api.인자읽기(['--로컬', '--로컬사유', 'x', '--원격']));
  for (const [level, wall, idle] of [['high', 60, 15], ['xhigh', 90, 20], ['max', 0, 30], ['ultra', 0, 30]]) {
    const o = api.인자읽기(['--수준', level]);
    assert.deepEqual([o.모델, o.제한분, o.무응답분], ['gpt-6.3-astra', wall, idle]);
  }
});

test('전송 후 연결 끊김, 인증 오류와 강제 원격은 대체 금지', () => {
  for (const detail of ['ssh_error', 'slot_busy_timeout', 'account_lease_timeout', 'precheck_fail']) {
    assert.deepEqual(remote.전송전판정({ detail }, false, false), { detail, 대체: true });
    assert.equal(remote.전송전판정({ detail }, true, false).대체, false);
    assert.equal(remote.전송전판정({ detail }, false, true).대체, false);
  }
  assert.equal(remote.전송전판정({ detail: 'account_invalid' }, false, false).대체, false);
});

test('원격 변경은 정리 완료와 SHA-256 일치 때만 반입한다', t => {
  const { file, run } = fixture(t);
  const good = row('backend.js');
  assert.equal(run([good], { clean: false }), 1);
  assert.equal(run([good], { code: 4 }), 4);
  assert.equal(run([good], { code: 3 }), 3);
  assert.equal(run([good], { code: 1 }), 1);
  assert.equal(run([good, { ...row('added.js'), sha256: '0'.repeat(64) }]), 4);
  assert.equal(fs.readFileSync(file, 'utf8'), 'old');
  assert.equal(run([good]), 0);
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
});

test('보호 경로, 허용 범위 이탈, 중복과 자격 표식 차단은 원자적이고 화면 파일은 통합 워커로 허용한다', t => {
  const { cwd, file, run } = fixture(t);
  for (const p of ['other.js', '../escape', 'a.html', 'tools/GPT워커.js', 'tools/lib/gpt-slot.py', '.git/config', 'backend.js']) {
    assert.equal(run([row('backend.js'), row(p)]), 4, p);
  }
  for (const p of ['AGENTS.md', 'tools/GPT워커.js', 'tools/원격GPT워커.js', 'tools/lib/gpt-slot.py']) {
    assert.equal(run([row(p)], {}, { 옵션: {} }), 4, p);
  }
  const marker = crypto.randomUUID();
  assert.equal(run([row('backend.js', marker)], {}, { 금지키들: [marker] }), 4);
  assert.equal(run([row('backend.js')], { message: marker }, { 금지키들: [marker] }), 4);
  assert.equal(fs.readFileSync(file, 'utf8'), 'old');
  assert.equal(run([row('public/app.html', '<h1>ok</h1>')], {}, { 옵션: {} }), 0);
  assert.equal(fs.readFileSync(path.join(cwd, 'public/app.html'), 'utf8'), '<h1>ok</h1>');
});

test('PC의 동시 수정과 색인 이동은 종료 5, 원격 무단 커밋은 종료 4', t => {
  const { file, run, cwd, git } = fixture(t);
  fs.writeFileSync(file, 'concurrent');
  assert.equal(run([row('backend.js'), row('added.js')]), 5);
  assert.equal(fs.existsSync(path.join(cwd, 'added.js')), false);
  git(['add', 'backend.js']);
  assert.equal(run([row('backend.js')]), 5);
  assert.equal(run([], { code: 4 }), 4);
  assert.equal(fs.readFileSync(file, 'utf8'), 'concurrent');
});

test('동기화 범위 안의 변경만 전송하며 배제된 경로는 충돌 검사에 남긴다', t => {
  const { cwd } = fixture(t);
  fs.mkdirSync(path.join(cwd, 'docs/마케팅'), { recursive: true });
  fs.writeFileSync(path.join(cwd, 'docs/마케팅/unused.png'), 'untouched');
  fs.writeFileSync(path.join(cwd, 'other.js'), 'local');
  const snap = opus.로컬스냅샷(cwd, { 원래글: '코드 분석' });
  assert.equal(snap.보낼.length, 1);
  assert.equal(snap.제외[0].path, 'docs/마케팅/unused.png');
  assert.equal(opus.로컬스냅샷(cwd, { 원래글: 'unused.png 코드 분석' }).보낼.length, 2);
  assert.equal(opus.로컬스냅샷(cwd, { 원래글: '코드 분석', 동기화경로: ['docs/마케팅/unused.png'] }).보낼[0].path, 'docs/마케팅/unused.png');
  assert.equal(ledger.별도산출물('tests/fixtures/new.png', ['??'], '코드 분석', []), false);
  const local = require('../tools/오푸스워커.js');
  const check = 글 => local.미커밋용량초과(cwd, opus, { 전체최대: 6, 원래글: 글, env: {} });
  assert.equal(check('코드 분석').초과, false);
  assert.equal(check('unused.png 코드 분석').초과, true);
  assert.equal(ledger.별도산출물('x.png', [' M'], '코드 분석', []), false);
  assert.equal(ledger.별도산출물('x.png', ['??'], '코드 분석', [], { SYNK_LOAD_GUARD: 'off' }), false);
});

test('장부는 오류 원문 대신 고정된 사유만 기록한다', () => {
  for (const [msg, code] of [['다른 코딩 작업이 아직 쓰고 있다', 'slot_busy_timeout'], ['계정을 빌리지 못했다', 'account_lease_timeout'],
    ['보낼 미커밋 변경이 100 MiB', 'dirty_over_100mb'], ['10 MiB', 'file_over_10mb'], ['종료 255', 'ssh_error'],
    ['기타', 'precheck_fail']]) assert.equal(ledger.대체원인(new Error(msg + ' ' + crypto.randomUUID())), code);
});

test('저장소 한정 예약의 분석과 코드 수정을 원격화하고, 계정과 Windows, 지휘관은 PC 유지', () => {
  const task = { concurrencyGroup: 'general' };
  const text = '저장소 전용 읽기 전용 코드 분석';
  assert.equal(schedule.scheduledRoute(task, text, { env: {} }).readOnly, true);
  for (const work of ['저장소 전용 코드 수정', '저장소 내 문서 작성']) {
    assert.equal(schedule.scheduledRoute(task, work, { env: {} }).remote, true);
    assert.equal(schedule.scheduledRoute(task, work + ' 후 배포', { env: {} }).remote, false);
  }
  for (const suffix of [' 로그인 필요', ' Windows', ' 커밋', ' 검수', ' C:/work']) {
    assert.equal(schedule.scheduledRoute(task, text + suffix, { env: {} }).remote, false);
  }
  assert.equal(schedule.scheduledRoute({ ...task, remoteSlotRange: '1-2' }, text).remote, false);
  assert.equal(schedule.scheduledRoute(task, text, { env: { SYNK_LOAD_GUARD: 'off' } }).remote, false);
});

test('로컬 동시 수를 제한해도 서버에는 적용하지 않는다', () => {
  assert.deepEqual(runner.로컬인자({}, 'win32'), ['--test-concurrency=4']);
  assert.equal(runner.로컬상한({ SYNK_LOCAL_TEST_CONCURRENCY: '6' }, 'win32'), 6);
  assert.equal(runner.로컬상한({ SYNK_LOCAL_TEST_CONCURRENCY: '-1' }, 'win32'), 4);
  assert.deepEqual(runner.로컬인자({}, 'linux'), []);
});

test('작업본에 자동 위임하되 환경 시험, 잘린 결과, 건너뜀은 PC에서 다시 확인한다', () => {
  const root = path.resolve(__dirname, '..');
  const cases = fs.readdirSync(path.join(root,'tests')).filter(x=>x.startsWith('atlas-') && x.endsWith('.test.js')).slice(0,24).map(x=>'tests/'+x);
  assert.equal(cases.length,24);
  const patch = { 머리:'1',기준:'2',보낼:[],지울:[],건너뜀:[] };
  const stamp = require('../tools/lib/일꾼동등검증.cjs').입력지문(patch);
  const src = require('../tools/lib/시험동등기록.cjs').sourceDigest(root,cases);
  const opts = { platform: 'win32', env: {}, 수집:()=>patch, 환경찾기: () => [], 돌림: (_, args) => {
    if (args[0]!=='--test') assert.deepEqual(args.slice(1, 3), ['--작업본', '--원격전용']);
    return { status: 0, stderr:'SYNK_INPUT1 '+stamp+'\n', stdout: 'TAP version 13\n' + cases.map((_, i) => 'ok ' + (i + 1) + ' - case\n').join('') +
      '1..24\n# tests 24\n# pass 24\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 100\n# SYNK_EQ1 v26.1.0 24 '+src+' '+'f'.repeat(64)+'\n' };
  } };
  assert.equal(dev.개발자동시험(root, cases, opts).status, 0);
  assert.equal(dev.개발자동시험(root, cases.slice(0, 2), opts), null);
  assert.equal(dev.개발자동시험(root, cases, { ...opts, 환경찾기: () => cases }), null);
  const failed = opts.돌림('', ['', '--작업본', '--원격전용']).stdout
    .replace('ok 1 - case', 'not ok 1 - case').replace('pass 24', 'pass 23').replace('fail 0', 'fail 1');
  const check = stdout => dev.개발자동시험(root, cases, { ...opts, 돌림: () => ({ status: 1, stdout }) });
  assert.equal(check(failed).status, 1);
  for (const stdout of ['not ok 1 - case', failed.replace('skipped 0', 'skipped 1'), failed.replace('todo 0', 'todo 1')]) {
    assert.equal(check(stdout).status, 1); // 실제 실패 단서는 건너뜀이나 잘린 요약으로 숨기지 않는다.
  }
  for (const stdout of ['', 'ok 1 - case', opts.돌림('', ['', '--작업본', '--원격전용']).stdout.replace('skipped 0', 'skipped 1')]) {
    assert.equal(dev.개발자동시험(root, cases, { ...opts, 돌림: () => ({ status: 0, stdout }) }), null);
  }
});

test('슬롯 준비는 SSH 차단, 잔류 차단과 RAM 정리를 갖추고 비밀을 명령행에 싣지 않는다', () => {
  const script = server.GPT준비글();
  assert.match(script, /DenyUsers gpt-worker-1 gpt-worker-2 gpt-worker-3 gpt-worker-4/);
  assert.match(script, /return not live\(user\) and not .*dirty/);
  assert.match(script, /KillMode=control-group/);
  assert.match(script, /shutil.rmtree\(home\)\s+require\(not live\(user\)\)/);
  assert.doesNotMatch(script.split('args = [\'systemd-run\'')[1].split('start = last')[0], /tokens|auth\.json|access_token/);
});

test('SSH가 전송 전에 끊긴 경우만 로컬로 넘기고 계정 임대 실패를 따로 기록한다', async t => {
  const { cwd } = fixture(t);
  const { PassThrough } = require('node:stream');
  const { EventEmitter } = require('node:events');
  const id = crypto.randomUUID();
  const account = crypto.createHash('sha256').update(id).digest('hex');
  let mode, sent;
  t.mock.method(server, '주소얻기', async () => 'fixture.invalid');
  t.mock.method(server, 'ssh인자', () => []);
  t.mock.method(require('node:child_process'), 'spawn', () => {
    const c = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() });
    const close = () => { c.stdout.end(); c.emit('close', 1); };
    c.stdin.on('data', () => { sent++; close(); });
    setImmediate(() => {
      if (mode === 'early') return close();
      if (mode === 'busy') {
        c.stdout.write('{"wait":"account"}\n{"error":"account_lease_timeout"}\n');
        return close();
      }
      c.stdout.write(JSON.stringify({ ready: true, slot: 2, account }) + '\n');
    });
    return c;
  });
  for (mode of ['early', 'busy', 'late']) {
    sent = 0;
    const 경로 = { resolvedTarget: 'aborted' };
    const result = await remote.원격실행({ api, 경로, 옵션: { 작업폴더: cwd }, 본뿌리: cwd,
      앞HEAD: api.본git지문(cwd).head, 선택: { 메일: id }, 점검목록: [], 프롬프트: async () => '분석' });
    assert.equal(result, mode === 'late' ? 1 : null);
    assert.equal(sent, mode === 'late' ? 1 : 0);
    assert.equal(경로.resolvedTarget, mode === 'late' ? 'aborted' : 'local');
    assert.equal(경로.fallbackDetail, mode === 'busy' ? 'account_lease_timeout' : 'ssh_error');
  }
});

test('Linux 감독자에서 실제 잠금 경합, 미완료 정리와 통신 중단을 재현한다', { skip: process.platform !== 'linux' }, () => {
  execFileSync('python3', ['-I', '-c', String.raw`
from pathlib import Path
import importlib.util, io, sys, os, tempfile, json, subprocess
from unittest.mock import patch
from types import SimpleNamespace
spec = importlib.util.spec_from_file_location('slot', sys.argv[1])
m = importlib.util.module_from_spec(spec)
sys.dont_write_bytecode = True
spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    m.BASE = p = Path(tmp)
    m.LOCK, m.RAM, m.MARKS = p/'locks', p/'ram', p/'marks'
    for d in [m.LOCK,m.RAM,m.MARKS,p/'gpt-jobs']: d.mkdir()
    u = 'gpt-worker-1'
    m.live = lambda user: user == u
    assert not m.available(u)
    m.live = lambda user: False
    marker = m.MARKS/(u+'.dirty')
    marker.touch()
    assert not m.available(u)
    marker.unlink()
    (m.RAM/(u+'-tmp')).mkdir()
    assert not m.available(u)
    (m.RAM/(u+'-tmp')).rmdir()
    events = []
    m.send = lambda **kw: events.append(kw)
    who, fd, acct, key = m.lease(['fixture'])
    assert who == u
    with patch.object(m.time,'monotonic',side_effect=[0,0,21]), patch.object(m.time,'sleep'):
        try: m.lease(['fixture'])
        except SystemExit: pass
        else: raise AssertionError()
    assert events[-1]['error'] == 'account_lease_timeout'
    acct.close()
    fd.close()
    m.as_user = lambda *_: {}
    m.pwd.getpwnam = lambda _: SimpleNamespace(pw_uid=os.getuid(), pw_gid=os.getgid())
    m.os.chown = lambda *_: None
    def timeout(user,root,home,task,unit):
        assert home.parent == m.RAM and (home/'.codex/auth.json').is_file()
        raise InterruptedError()
    m.execute = timeout
    with patch.object(m.sp,'check_output',return_value=b'{}'):
        sys.stdin = SimpleNamespace(buffer=io.BytesIO(b'{"sub":""}\n{"auth":"e30="}\n'))
        try: m.job(u,'head','fixture')
        except InterruptedError: pass
        else: raise AssertionError()
        assert m.available(u) and not list(m.RAM.iterdir()) and not list((p/'gpt-jobs').iterdir())
        sys.stdin = SimpleNamespace(buffer=io.BytesIO(b''))
        m.live = lambda _: True
        try: m.job(u,'head','fixture')
        except ValueError: pass
        else: raise AssertionError()
        m.live = lambda _: False
        assert marker.exists() and not m.available(u)
`, path.resolve(__dirname, '../tools/lib/gpt-slot.py')], { timeout: 30000 });
});
