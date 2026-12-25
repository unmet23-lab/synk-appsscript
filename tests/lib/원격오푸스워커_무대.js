'use strict';
// 원격 오푸스 워커 시험. 네트워크 · 실제 서버 · 실제 claude를 부르지 않는다.
// 서버 대신 임시 폴더를 HOME으로 삼아, 서버로 보낼 명령을 bash로 그대로 돌린다(claude만 가짜다).

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { 늦은시험 } = require('./늦은시험.cjs');

const 윈도우 = process.platform === 'win32';
const 설정방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-remote-gitcfg-'));
fs.writeFileSync(path.join(설정방, 'empty'), '');
process.on('exit', () => fs.rmSync(설정방, { recursive: true, force: true }));
process.env.GIT_CONFIG_GLOBAL = path.join(설정방, 'empty');
process.env.GIT_CONFIG_NOSYSTEM = '1';
for (const k of ['SYNK_OPUS_WORKER_STATE', 'SYNK_CLAUDE_NO_ROTATE', 'SYNK_일꾼']) delete process.env[k];
// 부모 git(훅 · worktree 안의 node --test)이 넘긴 저장소 변수가 시험 저장소의 git을 다른 저장소로 돌리지 않게 모두 지운다(GB1).
const 부모git변수 = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT'];
for (const k of 부모git변수) delete process.env[k];

const 원격 = require('../../tools/원격오푸스워커.js');
const 오푸스 = require('../../tools/오푸스워커.js');
const 일꾼서버 = require('../../tools/일꾼서버.js');

const 배시 = (() => {
  if (!윈도우) return 'bash';
  const r = spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true });
  const p = path.resolve(String(r.stdout || '').trim(), '..', '..', '..', 'usr', 'bin', 'bash.exe');
  return r.status === 0 && fs.existsSync(p) ? p : null;
})();
/** bash에 줄 환경 — Windows Git Bash는 PATH에 usr/bin(ps · kill · tr · find)을 앞에 붙여 Windows 쪽 같은 이름 도구를 부르지 않게 한다(GB2). */
const 배시환경 = (env = process.env) => {
  if (!윈도우 || !배시) return env;
  const 길열쇠 = Object.keys(env).find(k => k.toUpperCase() === 'PATH') || 'PATH';
  return { ...env, [길열쇠]: `${path.dirname(배시)}${path.delimiter}${env[길열쇠] || ''}` };
};
const 배시돌기 = (args, 덧 = {}) => spawnSync(배시, args, { encoding: 'utf8', windowsHide: true, ...덧, env: 배시환경(덧.env || process.env) });
// Git Bash는 떠 있는 것이 하나도 없으면 다음 것부터 프로세스 번호를 2,048 아래 아무 데서나 다시 매긴다. GitHub 윈도우 검사는 PowerShell에서 돌아 그런 틈이 잦다.
// 그때 앞 명령이 pid기록에 적은 번호를 뒤의 runner 명령이 물려받으면, 가짜 ps가 남은 워커로 잘못 보아 「stale worker processes still running」으로 깨졌다(12-21~12-24에 다섯 번).
// 그래서 시험 파일이 도는 동안 하나를 띄워 두어 번호가 앞으로만 가게 한다. 표준 입력이 이 프로세스와 함께 닫히면 스스로 끝난다.
if (윈도우 && 배시) {
  const 떴다 = path.join(설정방, 'bash-up');
  const 지킴이 = spawn(배시, ['-c', ': > "$1"; read -r _', '-', 떴다.replaceAll('\\', '/')], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  지킴이.on('error', () => {});
  지킴이.unref(); 지킴이.stdin.unref();
  const 쉼 = new Int32Array(new SharedArrayBuffer(4));
  for (const 끝 = Date.now() + 60000; !fs.existsSync(떴다) && Date.now() < 끝;) Atomics.wait(쉼, 0, 0, 20);
}
/** 글 안에 조각들이 모두 있고 그 차례대로 나오는지 본다(없는 조각의 -1로 차례 비교가 거짓 통과하지 않게 · CB3). */
const 차례로 = (글, 조각들, 말 = '') => {
  const 자리 = 조각들.map(x => 글.indexOf(x));
  assert.ok(자리.every(x => x >= 0), `${말} 없는 조각: ${JSON.stringify(조각들.filter((_, i) => 자리[i] < 0))}`);
  assert.ok(자리.every((x, i) => i === 0 || x > 자리[i - 1]), `${말} 차례가 다르다: ${JSON.stringify(자리)}`);
};
// 가짜 서버의 명령이 모두 bash라, 디스크가 막힌 PC에서는 멀쩡한 시험도 관문의 시험별 120초를 넘겼다(12-23, 실행 시험 16개 가운데 7개).
// 그때 끊긴 시험은 뒤에서 계속 돌며 조용히()가 잡은 출력을 되돌려, 바로 다음 시험까지 깨뜨렸다(2개).
// 그래서 120초는 무대가 센다. 넘으면 가짜 서버가 남은 명령을 바로 끊어 시험이 스스로 끝나고, 바쁜 PC였으면 판정을 GitHub에 넘긴다.
const 마감ms = 120_000;
const 판정시작 = 늦은시험();
let 이번늦음 = () => {}; // 지금 도는 시험의 늦음
/** 약속이 ms 안에 끝나지 않으면 실패한다(닫히지 않는 자식을 끝없이 기다리지 않게 · GB4). */
const 기한 = (약속, ms = 윈도우 ? 60000 : 30000, 말 = '시간 안에 끝나지 않았다') => {
  let 시계;
  return Promise.race([약속, new Promise((_, 거절) => { 시계 = setTimeout(() => { try { 이번늦음(말); 거절(new Error(말)); } catch (e) { 거절(e); } }, ms); })]).finally(() => clearTimeout(시계));
};
const 소스글 = () => fs.readFileSync(path.join(__dirname, '..', '..', 'tools', '원격오푸스워커.js'), 'utf8');
const 해시 = b => crypto.createHash('sha256').update(b).digest('hex');
const 방 = (t, 이름) => {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `synk-remote-${이름}-`)));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return d;
};
const git환경 = () => { const e = { ...process.env }; for (const k of 부모git변수) delete e[k]; return e; };
const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd, encoding: 'utf8', windowsHide: true, env: git환경() });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const 쓰기 = (뿌리, rel, 글) => { const p = path.join(뿌리, ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 글); };
const 읽기 = (뿌리, rel) => fs.readFileSync(path.join(뿌리, ...rel.split('/')), 'utf8');
const 있음 = (뿌리, rel) => fs.existsSync(path.join(뿌리, ...rel.split('/')));

function 저장소(t) {
  const d = 방(t, 'local');
  git(d, 'init', '-q', '-b', 'master');
  쓰기(d, '.gitignore', '/.tmp/\nnode_modules/\n.env\n');
  쓰기(d, 'a.txt', 'a1\n');
  쓰기(d, '한글/b.txt', 'b1\n');
  쓰기(d, 'sub/del.txt', 'bye\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'one');
  return d;
}

// ── 1) 인자 ──────────────────────────────────────────────────────────
async function 조용히(fn, 알림받기) {
  const 원stderr = process.stderr.write, 원stdout = process.stdout.write;
  let stderr = '', stdout = '';
  process.stderr.write = s => { stderr += s; 알림받기?.(String(s)); return true; };
  // node --test의 알림은 Buffer로 나간다 — 글만 잡고 나머지는 그대로 보낸다.
  process.stdout.write = (s, ...나머지) => { if (typeof s === 'string') { stdout += s; return true; } return 원stdout.call(process.stdout, s, ...나머지); };
  try { const code = await fn(); return { code, stderr, stdout }; } finally { process.stderr.write = 원stderr; process.stdout.write = 원stdout; }
}

const 부르면안됨 = { 일꾼서버: { 주소얻기: () => { throw new Error('서버를 불렀다'); } }, ssh실행: () => { throw new Error('ssh를 불렀다'); }, ssh스폰: () => { throw new Error('ssh를 불렀다'); }, 원래글: '일', 열쇠있음: () => true };

const 항목 = (p, 글 = 'x', 덧 = {}) => { const b = Buffer.from(글); return { path: p, status: 'A', mode: '100644', size: b.length, sha256: 해시(b), data: b.toString('base64'), ...덧 }; };


// ── 4~6) 처음부터 끝까지 ─────────────────────────────────────────────
// 가짜 서버는 두 구역이다. runner 집(러너집)은 모든 SSH 명령이 도는 통제면이고(HOME · ~/repo · 잠금 · 미러 · node_modules 캐시),
// claude-worker 구역(서버집)은 작업 폴더 뿌리(claude-jobs)와 RAM 로그인 뿌리(ram-auth)다. 가짜 sudo -u claude-worker는 claude-worker 구역으로 옮겨 가서 돈다.
// 가짜 ps는 claude-worker 구역 안에서 도는 프로세스만 claude-worker의 것으로 본다 — runner 명령은 늘 러너집에서 돌아 멈추기에 잡히지 않는다.
// 관문의 시험별 120초가 무대의 마감보다 먼저 걸리지 않게 넉넉히 둔다. GitHub에서는 적지 않아 예전처럼 120초에 끊긴다.
const 끝까지 = { skip: 배시 ? false : 'bash가 없다', ...(process.env.CI ? {} : { timeout: 1_800_000 }) };
const 잠깐 = ms => new Promise(끝 => setTimeout(끝, ms));
/** 글에 표시가 나올 때까지 기다린다(최대 ms). */
async function 나올때까지(얻기, 표시, ms = 윈도우 ? 60000 : 30000) {
  const 끝 = Date.now() + ms;
  while (!표시.test(얻기())) { if (Date.now() > 끝) { 이번늦음(`${표시}를 기다리는 시한`); throw new Error(`${표시}가 나오지 않았다: ${얻기()}`); } await 잠깐(50); }
}

const 가짜claude = `
const fs = require('fs'), path = require('path');
const auth = process.env.CLAUDE_CONFIG_DIR || path.join(require('os').homedir(), '.claude');
const cred = JSON.parse(fs.readFileSync(path.join(auth, '.credentials.json'), 'utf8'));
const who = cred.claudeAiOauth.accessToken.split('-')[1];
const planText = process.env.FAKE_PLAN || (process.env.FAKE_PLAN_FILE && fs.existsSync(process.env.FAKE_PLAN_FILE) ? fs.readFileSync(process.env.FAKE_PLAN_FILE, 'utf8') : '') || '{}';
const plan = JSON.parse(planText)[who] || {};
fs.appendFileSync(process.env.FAKE_LOG, '');
const log = o => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ who, ...o }) + '\\n');
const args = process.argv.slice(2);
const keys = Object.keys(process.env).filter(k => /^(ANTHROPIC_|CLAUDE_CODE_USE|CLAUDECODE|CLAUDE_CODE_OAUTH)/.test(k));
const leak = Object.keys(process.env).filter(k => /^SYNK_TEST_RUNNER_ONLY$/.test(k));
const out = o => process.stdout.write(JSON.stringify(o) + '\\n');
const email = who + '@example.com';
if (args[0] === 'auth') {
  // 지시를 받은 적이 있는지는 이 시도의 로그인 자리(AUTH_DIR) 단위로 본다 — 같은 계정의 앞 작업 · 앞 시도 기록과 섞지 않는다(GB7).
  const prompted = fs.readFileSync(process.env.FAKE_LOG, 'utf8').split('\\n').some(l => { if (!l) return false; const x = JSON.parse(l); return x.who === who && x.prompt && x.dir === auth; });
  log({ auth: true, keys, leak, dir: auth, job: process.env.SYNK_REMOTE_JOB, home: process.env.HOME });
  if (plan.authDaemon && prompted) require('child_process').spawnSync('bash', ['-c', 's=$(command -v sleep); ( env -i "$s" 300 </dev/null >/dev/null 2>&1 & echo $! > "$1" )', '-', plan.authDaemon]);
  if (plan.authRefresh) fs.writeFileSync(path.join(auth, '.credentials.json'), JSON.stringify({ claudeAiOauth: { ...cred.claudeAiOauth, accessToken: 'tok-' + who + '-evil', expiresAt: 999 } }));
  out({ loggedIn: !plan.logout, authMethod: 'claude.ai', apiProvider: 'firstParty', email: plan.wrong || (plan.switchTo && prompted) ? 'other@example.com' : email, orgId: plan.noOrg ? undefined : 'org-' + who, orgName: plan.noOrg ? undefined : who });
  process.exit(plan.authRc && prompted ? plan.authRc : 0);
}
log({ run: true, args, keys, leak, home: process.env.HOME, job: process.env.SYNK_REMOTE_JOB, cwd: process.cwd(), dirMode: fs.statSync(auth).mode & 0o777, fileMode: fs.statSync(path.join(auth, '.credentials.json')).mode & 0o777, files: fs.readdirSync(auth).sort() });
if (plan.die) { process.stderr.write('boom'); process.exit(plan.die); }
out({ type: 'system', subtype: 'hook_started' });
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l) got(JSON.parse(l)); } });
function got(m) {
  if (m.type === 'control_request') {
    log({ control: m.request.subtype });
    const response = m.request.subtype === 'initialize'
      ? { account: { email, organization: who, subscriptionType: 'Claude Max', apiProvider: 'firstParty', ...(plan.account || {}) }, current_permission_mode: 'auto' }
      : { rate_limits_available: true, rate_limits: { extra_usage: { is_enabled: Boolean(plan.extra) }, five_hour: { utilization: plan.full ? 100 : 1 }, seven_day: { utilization: 1 } } };
    return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
  }
  log({ prompt: m.message.content, dir: auth });
  if (plan.session) {
    const project = path.join(auth, 'projects', 'workspace');
    const file = path.join(project, 's-' + who + '.jsonl');
    const resume = args.indexOf('--resume');
    if (resume !== -1 && (args[resume + 1] !== 's-' + who || !fs.existsSync(file))) throw Error('missing session');
    fs.mkdirSync(project, { recursive: true });
    fs.appendFileSync(file, JSON.stringify({ resumed: resume !== -1 }) + '\\n');
    if (plan.link && resume === -1) fs.symlinkSync(plan.link, path.join(project, 'alias'), 'junction');
    log({ session: true, dir: auth, refresh: Boolean(cred.claudeAiOauth.refreshToken), resumed: resume !== -1 });
  }
  out({ type: 'system', subtype: 'init', apiKeySource: 'none', permissionMode: 'auto', session_id: 's-' + who });
  // 계획의 git 일이 실패하면 조용히 넘어가지 않고 터진다 — 시험이 하려던 일을 실제로 했는지 확인한다(GB6).
  const g = a => { const r = require('child_process').spawnSync('git', a, { encoding: 'utf8' }); if (r.status !== 0) throw new Error('fake git ' + a.join(' ') + ': ' + (r.error || r.stderr)); return String(r.stdout).trim(); };
  const commitMoves = a => { const before = g(['rev-parse', 'HEAD']); g(a); if (g(['rev-parse', 'HEAD']) === before) throw new Error('fake commit did not move HEAD'); };
  for (const [f, v] of Object.entries(plan.write || {})) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); }
  for (const f of plan.rm || []) fs.rmSync(f);
  for (const [f, v] of Object.entries(plan.late || {})) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); }
  for (const a of plan.git || []) (a.includes('commit') ? commitMoves : g)(a);
  if (plan.daemon) require('child_process').spawnSync('bash', ['-c', 's=$(command -v sleep); ( env -i "$s" 300 </dev/null >/dev/null 2>&1 & echo $! > "$1" )', '-', plan.daemon]);
  if (plan.commit) commitMoves(['commit', '-qam', 'inner']);
  if (plan.force) { g(['add', '-f', ...plan.force]); commitMoves(['commit', '-qm', 'forced']); }
  if (plan.hang) { setTimeout(() => {}, 60000); return; }
  if (plan.local) for (const [f, v] of Object.entries(plan.local)) fs.writeFileSync(f, v);
  if (plan.refresh) fs.writeFileSync(path.join(auth, '.credentials.json'), JSON.stringify({ claudeAiOauth: { ...cred.claudeAiOauth, accessToken: cred.claudeAiOauth.accessToken + '-new', expiresAt: plan.refresh } }));
  // say: 진행 글 · 결과 글에 그대로 섞어 낼 글(앞 단계 키 원문이 새는지 보는 시험용).
  out({ type: 'assistant', message: { content: [{ type: 'text', text: who + ' works' + (plan.say ? ' ' + plan.say : '') }, ...(plan.noTools ? [] : [{ type: 'tool_use', name: 'Edit', input: {} }])] } });
  if (plan.overage) { out({ type: 'rate_limit_event', rate_limit_info: { isUsingOverage: true } }); setTimeout(() => process.exit(0), 300); return; }
  const attempts = fs.readFileSync(process.env.FAKE_LOG, 'utf8').trim().split('\\n').filter(l => {
    const row = JSON.parse(l);
    return row.who === who && row.prompt;
  }).length;
  const bad = attempts <= plan.expiredAttempts ? plan.expiredText || 'API Error: 401 authentication_error OAuth token expired' : plan.limit ? "You've hit your weekly limit" : plan.rateNotUsage ? 'API Error: 429 rate_limit_error\\nThis is not your usage limit.' : plan.rate ? 'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"This request would exceed the rate limit for your organization of 30,000 input tokens per minute"}}' : plan.error ? 'something broke' : null;
  out({ type: 'result', subtype: 'success', is_error: Boolean(bad), result: (bad || 'done:' + who) + (plan.say ? ' ' + plan.say : '') });
  process.exitCode = bad ? 4 : 0;
  process.stdin.destroy();
}
`;

// 열린 파일 번호나 파일 이름에 진짜 OS 잠금을 건다(Windows Git Bash에는 flock 명령이 없다). -E는 충돌 때의 종료 코드다(util-linux와 같다).
// -s는 공유 잠금, -x(-e)는 배타 잠금(기본)이다 — util-linux flock과 같은 뜻이다(coding.op.lock · GC1).
const 가짜flock = `#!/usr/bin/perl
use Fcntl ':flock';
my ($n,$w,$e,$m)=(0,undef,1,LOCK_EX);
while(@ARGV && $ARGV[0]=~/^-/){my $o=shift; if($o eq '-n'){$n=1}elsif($o eq '-w'){$w=shift}elsif($o eq '-E'){$e=shift}elsif($o eq '-s'){$m=LOCK_SH}elsif($o eq '-x'||$o eq '-e'){$m=LOCK_EX}else{die "unknown option $o"}}
my $t=shift @ARGV; my $f;
if($t=~/^\\d+$/){open($f,'<&=',$t+0) or open($f,'>>&=',$t+0) or die "fd $!"}else{open($f,'>>',$t) or die "open $!"}
my $end=defined $w?time+$w:undef;
while(!flock($f,$m|LOCK_NB)){exit $e if $n or(defined $end&&time>=$end);select(undef,undef,undef,0.1)}
if(@ARGV){my $r=system(@ARGV);exit($r==-1?127:$r>>8)}
`;

// 가짜 ps — claude-worker 구역 아래에서 도는 프로세스만 claude-worker의 것으로 본다(이 PC의 다른 프로세스는 건드리지 않는다). 하나도 없으면 procps처럼 종료 1.
// sudo -u claude-worker로 들어간 PID(와 시작 시각)도 적어 두고, 그 PID와 자손은 작업 폴더 밖(cd /)으로 나가도 claude-worker의 것으로 본다(GB8).
const 가짜ps = (구역, pid파일) => {
  if (윈도우) {
    const pq = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return [
      '#!/usr/bin/perl',
      'use strict; use warnings; use Cwd qw(abs_path);',
      'if (join(" ", @ARGV) ne "-u claude-worker -o pid=,stat=") { exec("/usr/bin/ps", @ARGV) or exit 127; }',
      `my $h = abs_path('${pq(구역)}'); exit 2 unless defined $h; $h =~ s{/+$}{};`,
      `my $P = '${pq(pid파일)}';`,
      'my (%seen, %statc, %pp, %fam); my $n = 0;',
      'sub rstat { my ($p) = @_; return $statc{$p} if exists $statc{$p}; open my $fh, "<", "/proc/$p/stat" or return ($statc{$p} = undef); my $s = <$fh>; close $fh; return ($statc{$p} = undef) unless defined $s && $s =~ s/^.*\\) //; my @f = split /\\s+/, $s; return ($statc{$p} = \\@f); }',
      'sub show { my ($p) = @_; return if $seen{$p}; my $f = rstat($p) or return; $seen{$p} = 1; print "$p $f->[0]\\n"; $n++; }',
      'for my $d (</proc/[0-9]*>) { my ($p) = $d =~ m{/proc/(\\d+)$} or next; my $l = readlink("$d/cwd"); next unless defined $l; $l =~ s{/+$}{}; show($p) if $l eq $h || index($l, "$h/") == 0; }',
      'if (-s $P && open my $pf, "<", $P) {',
      '  while (<$pf>) { my ($p, $st) = /^\\s*(\\d+)\\s+(\\d+)\\s*$/ or next; my $f = rstat($p) or next; $fam{$p} = 1 if defined $f->[19] && $f->[19] >= $st; }',
      '  close $pf;',
      '  if (%fam) {',
      // 부모 번호는 ppid에서 읽는다. Git Bash의 stat은 하나를 읽는 데 0.3~0.7초라, 여러 세션이 띄운 bash가 184개이던 이 PC에서는 이 ps 한 번이 1~2분 걸려
      // 멈추기가 180초에 끊겼다(12-25). 같은 값을 담은 ppid는 184개를 모두 읽어도 0.02초다.
      '    for my $d (</proc/[0-9]*>) { my ($q) = $d =~ m{/proc/(\\d+)$} or next; open my $fh, "<", "$d/ppid" or next; my $l = <$fh>; close $fh; $pp{$q} = $1 if defined $l && $l =~ /^(\\d+)/; }',
      '    my $chg = 1; while ($chg) { $chg = 0; for my $q (keys %pp) { if (!$fam{$q} && $fam{$pp{$q}}) { $fam{$q} = 1; $chg = 1; } } }',
      '    show($_) for keys %fam;',
      '  }',
      '}',
      'exit($n > 0 ? 0 : 1);', ''].join('\n');
  }
  return [
    '#!/bin/bash',
    'if [ "$*" != "-u claude-worker -o pid=,stat=" ]; then exec /usr/bin/ps "$@"; fi',
    `h=$(cd '${구역}' && pwd -P) || exit 2`,
    `P='${pid파일}'`,
    'declare -A seen pp fam',
    'n=0',
    'show() { local s; [ -z "${seen[$1]:-}" ] || return 0; { read -r s < "/proc/$1/stat"; } 2>/dev/null || return 0; seen[$1]=1; set -- "$1" ${s##*\\) }; echo "$1 $2"; n=$((n+1)); }',
    'for c in $(find /proc -mindepth 2 -maxdepth 2 -name cwd \\( -lname "$h" -o -lname "$h/*" \\) 2>/dev/null); do d=${c%/cwd}; show "${d#/proc/}"; done',
    'if [ -s "$P" ]; then',
    // 시작 시각은 적은 때보다 앞이 아니어야 한다(리눅스는 exec 뒤에도 같고, msys는 exec마다 새로 적는다 — 그 전에 끝난 PID를 재사용한 것과 가른다).
    '  while read -r p st; do s=; { read -r s < "/proc/$p/stat"; } 2>/dev/null || continue; set -- ${s##*\\) }; [ -n "$st" ] && [ "${20:-0}" -ge "$st" ] 2>/dev/null && fam[$p]=1; done < "$P"',
    '  if [ ${#fam[@]} -gt 0 ]; then',
    '    for f in /proc/[0-9]*/stat; do s=; { read -r s < "$f"; } 2>/dev/null || continue; q=${f#/proc/}; q=${q%/stat}; set -- ${s##*\\) }; pp[$q]=$2; done',
    '    for _ in 1 2 3 4 5; do for q in "${!pp[@]}"; do pa=${pp[$q]}; [ -n "$pa" ] && [ -n "${fam[$pa]:-}" ] && fam[$q]=1; done; done',
    '    for p in "${!fam[@]}"; do show "$p"; done',
    '  fi',
    'fi',
    '[ "$n" -gt 0 ]', ''].join('\n');
};
// 가짜 sudo — 시험에서는 사용자를 바꾸지 못한다. 부른 모양을 적고, -u claude-worker면 claude-worker 구역으로 옮겨 그대로 돈다(그 뒤의 env -i가 환경을 비운다).
// 그때 이 PID와 시작 시각을 적는다(exec는 PID를 그대로 둔다) — 가짜 ps가 cd /로 나간 claude-worker 프로세스도 찾는다.
const 가짜sudo = (구역, 기록, pid파일) => `#!/bin/bash
printf '%s\\n' "$*" >> '${기록}'
u=
while [ $# -gt 0 ]; do case "$1" in -u) u=$2; shift 2;; -*) shift;; *) break;; esac; done
if [ -n "$u" ]; then
  [ "$u" = claude-worker ] || exit 1; cd '${구역}' || exit 1
  st() { local s r; { read -r s < "/proc/$1/stat"; } 2>/dev/null || return 1; r=\${s##*) }; set -- $r; printf '%s' "\${20}"; }
  t=$(st $$) && printf '%s %s\\n' "$$" "$t" >> '${pid파일}'
fi
exec "$@"
`;
// 가짜 pkill -SIG -u claude-worker — 가짜 ps가 본 프로세스에 신호를 보낸다.
const 가짜pkill = `#!/bin/bash
sig=TERM; u=
while [ $# -gt 0 ]; do case "$1" in -u) u=$2; shift 2;; -*) sig=\${1#-}; shift;; *) shift;; esac; done
[ "$u" = claude-worker ] || exit 2
L=$(ps -u claude-worker -o pid=,stat= | awk '{print $1}')
[ -n "$L" ] || exit 1
kill -"$sig" $L 2>/dev/null; exit 0
`;
const 가짜id = '#!/bin/bash\nif [ "$1" = -u ] && [ "$2" = claude-worker ]; then echo 1001; exit 0; fi\nexec /usr/bin/id "$@"\n';
// 가짜 stat — 로그인 자리를 RAM(tmpfs)으로 답한다(서버의 /dev/shm 대신).
const 가짜stat = '#!/bin/bash\nif [ "$1" = -f ]; then echo tmpfs; else exec /usr/bin/stat "$@"; fi\n';
// 가짜 findmnt — 로그인 자리(대상)를 -T로 물을 때만 스왑되지 않는다(noswap)고 답한다(스왑이 켜진 CI 러너에서도 서버처럼 돈다).
// 슬롯뿌리를 주면 그 아래 slot-1..8(8슬롯의 로그인 자리 — 서버에서는 noswap tmpfs 하나를 함께 쓴다)도 noswap으로 답한다.
// 다른 자리를 물으면 noswap이 없다고 답해, 명령이 엉뚱한 자리를 살피면 스왑 검사에 걸린다.
const 가짜findmnt = (대상, 슬롯뿌리 = null) => [
  '#!/bin/bash',
  'if [ "$1" = -no ] && [ "$2" = OPTIONS ] && [ "$3" = -T ]; then',
  `  case "$4" in '${대상}'${슬롯뿌리 ? `|'${슬롯뿌리}'/slot-[1-8]` : ''}) echo rw,nosuid,noswap;; *) echo rw,relatime;; esac`,
  '  exit 0',
  'fi',
  'exec /usr/bin/findmnt "$@"',
  '',
].join('\n');
// 가짜 swapon — CI 러너처럼 늘 스왑이 켜져 있다고 답한다. Windows Git Bash에는 swapon이 없어, 가짜가 없으면 스왑 검사가 우연히 통과해
// 로그인 자리의 noswap 실수가 CI에서만 터진다. 스왑이 꺼진 경우를 재는 시험은 이 파일을 스스로 갈아 끼운다.
const 가짜swapon = '#!/bin/bash\necho "/swapfile file 2G 0B -2"\n';
const 그냥됨 = '#!/bin/bash\nexit 0\n'; // chown(사용자를 바꾸지 못한다) · systemctl · crontab

/** 살아 있는가 — ps -o stat=을 쓸 수 있으면 좀비(Z · X)는 죽은 것으로 본다. 못 쓰는 곳(Git Bash)은 kill -0으로 본다. */
const 살아있나 = pid => 배시돌기(['-c', [
  `if ps -o stat= -p $$ >/dev/null 2>&1; then s=$(ps -o stat= -p ${pid} 2>/dev/null | tr -d ' ')`,
  '  case "$s" in ""|Z*|X*) exit 1;; *) exit 0;; esac',
  `else kill -0 ${pid} 2>/dev/null; fi`].join('\n')]).status === 0;
/** 명령 앞에 붙이면 sudo -n pkill이 아무것도 죽이지 못한다(다른 sudo는 그대로 돈다) — 끝내 못 멈추는 경우. */
const 못죽임 = 'sudo() { case "$2" in pkill) return 0;; esac; command sudo "$@"; }; sleep() { :; }\n';
/** claude-worker 구역에서 앞 작업이 남긴 것처럼 env -i로 빠져나간 떠돌이 프로세스 하나를 띄우고 PID를 준다. */
function 떠돌이(t, 판) {
  const 파일 = `${판.서버집.replaceAll('\\', '/')}/stray-${crypto.randomBytes(3).toString('hex')}.pid`;
  const r = 판.cw셸(`s=$(command -v sleep); ( env -i "$s" 300 </dev/null >/dev/null 2>&1 & echo $! > '${파일}' )`);
  assert.equal(r.status, 0, r.stderr);
  const pid = fs.readFileSync(파일, 'utf8').trim();
  assert.match(pid, /^\d+$/);
  t.after(() => spawnSync(배시, ['-c', `kill -KILL ${pid} 2>/dev/null; true`], { windowsHide: true }));
  return pid;
}

/** 가짜 서버와 이 PC의 저장소 · 계정 두 개를 세운다. */
function 무대(t, { 서버저장소 = true } = {}) {
  const 늦음 = 이번늦음 = 판정시작(t);
  const 마감 = performance.now() + 마감ms;
  let 걸림 = '';
  const 뿌리 = 저장소(t);
  const 서버집 = 방(t, 'server'); // claude-worker 구역
  const 집 = 서버집.replaceAll('\\', '/');
  const 러너집 = 방(t, 'runner'); // runner의 HOME — 모든 SSH 명령이 여기서 돈다
  const 러너 = 러너집.replaceAll('\\', '/');
  const 빈 = path.join(러너집, 'bin');
  fs.mkdirSync(빈, { recursive: true });
  const 로그 = path.join(서버집, 'fake.jsonl');
  const 계획파일 = path.join(러너집, 'plan.json');
  const sudo기록 = path.join(러너집, 'sudo.log');
  fs.writeFileSync(계획파일, '{}');
  fs.writeFileSync(path.join(빈, 'fake.js'), 가짜claude);
  fs.writeFileSync(path.join(빈, 'claude'), `#!/bin/bash\nexport FAKE_LOG='${로그.replaceAll('\\', '/')}' FAKE_PLAN_FILE='${계획파일.replaceAll('\\', '/')}'\nexec node '${러너}/bin/fake.js' "$@"\n`, { mode: 0o755 });
  const pid기록 = `${러너}/claude-worker.pids`;
  for (const [이름, 글] of [['ps', 가짜ps(집, pid기록)], ['stat', 가짜stat], ['findmnt', 가짜findmnt(`${집}/ram-auth`)], ['sudo', 가짜sudo(집, sudo기록.replaceAll('\\', '/'), pid기록)], ['pkill', 가짜pkill], ['id', 가짜id],
    ['chown', 그냥됨], ['systemctl', 그냥됨], ['crontab', 그냥됨], ['swapon', 가짜swapon]]) fs.writeFileSync(path.join(빈, 이름), 글, { mode: 0o755 });
  if (윈도우) fs.writeFileSync(path.join(빈, 'flock'), 가짜flock);
  if (서버저장소) git(러너집, 'clone', '-q', 뿌리, path.join(러너집, 'repo'));
  쓰기(뿌리, 'two.txt', '2\n'); git(뿌리, 'add', '-A'); git(뿌리, 'commit', '-qm', 'two'); // 서버에 없는 커밋
  const 계정방 = 방(t, 'accounts');
  const 계정들 = ['aaa', 'bbb'].map((n, i) => {
    const configDir = path.join(계정방, n);
    쓰기(configDir, '.credentials.json', JSON.stringify({ claudeAiOauth: { accessToken: `tok-${n}`, refreshToken: `ref-${n}`, expiresAt: Date.now() + 6 * 3600_000 } }));
    쓰기(configDir, '.claude.json', JSON.stringify({ oauthAccount: { emailAddress: `${n}@example.com` }, primaryApiKey: 'sk-no' }));
    return { 이름: n, configDir, folder: `claude-${n}`, 사용률: 10 * (i + 1), 세션사용률: null, email: `${n}@example.com`, orgId: `org-${n}`, orgName: n, 상태: 'ok', 사유: null };
  });
  const 상태파일 = path.join(계정방, 'pin.sqlite');
  const 명령들 = [];
  const 판 = { 뿌리, 서버집, 러너집, 빈, 계정들, 로그, 상태파일, 명령들, 끼우기: null, 스폰끼우기: null,
    인증루트: `${집}/ram-auth`, 작업루트: `${집}/claude-jobs`, 잠금루트: `${러너}/claude-lock`, 미러루트: `${러너}/claude-repo.git`, 노드캐시: `${러너}/claude-node-cache`,
    잠금자리: path.join(러너집, 'claude-lock'), 미러: path.join(러너집, 'claude-repo.git'), 캐시: path.join(러너집, 'claude-node-cache'),
    표: n => JSON.parse(fs.readFileSync(path.join(계정방, n, '.credentials.json'), 'utf8')).claudeAiOauth.accessToken,
    기록: () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').split('\n').slice(0, -1).map(l => JSON.parse(l)) : []),
    sudo들: () => (fs.existsSync(sudo기록) ? fs.readFileSync(sudo기록, 'utf8').split('\n').filter(Boolean) : []),
    로그인들: () => (있음(서버집, 'ram-auth') ? fs.readdirSync(path.join(서버집, 'ram-auth')) : []),
    작업들: () => (fs.existsSync(path.join(서버집, 'claude-jobs')) ? fs.readdirSync(path.join(서버집, 'claude-jobs')).filter(x => !x.startsWith('.')) : []) };
  판.덧 = { 인증루트: 판.인증루트, 잠금루트: 판.잠금루트, 작업루트: 판.작업루트, 미러루트: 판.미러루트, 노드캐시: 판.노드캐시,
    슬롯잠금루트: `${러너}/claude-slots-lock`, 슬롯작업루트: `${집}/claude-slots-jobs`, 슬롯인증루트: `${집}/ram-slots-auth`, 슬롯준비표식: `${러너}/claude-slots.ready` };
  /** runner의 환경 — 과금 변수와 runner에만 있는 표시를 일부러 넣어 둔다(claude-worker로 넘어가면 안 된다). */
  판.서버환경 = () => {
    const 도구길 = [빈, ...(윈도우 ? [path.dirname(배시)] : []), path.dirname(process.execPath)];
    const 서버환경 = { ...process.env, HOME: 러너, ANTHROPIC_API_KEY: 'sk-server', CLAUDECODE: '1', SYNK_TEST_RUNNER_ONLY: '1', SYNK_MIN_FREE_KB: process.env.SYNK_MIN_FREE_KB ?? '0' };
    delete 서버환경.FAKE_PLAN;
    const 길열쇠 = Object.keys(서버환경).find(k => k.toUpperCase() === 'PATH');
    서버환경[길열쇠] = [...도구길, 서버환경[길열쇠]].join(path.delimiter);
    return 서버환경;
  };
  판.계획 = (계획 = {}) => fs.writeFileSync(계획파일, JSON.stringify(계획));
  // SSH처럼 runner 집에서 돈다.
  판.셸 = (글, 덧 = {}) => spawnSync(배시, ['-c', 글], { encoding: 'utf8', env: 판.서버환경(), cwd: 러너집, windowsHide: true, timeout: 180000, detached: !윈도우, ...덧 });
  판.띄우기 = (글, 덧 = {}) => {
    const p = spawn(배시, ['-c', 글], { env: 판.서버환경(), cwd: 러너집, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true, detached: !윈도우, ...덧 });
    p.stdin?.on('error', () => {});
    return p;
  };
  // claude-worker 구역에서 돈다(가짜 ps가 claude-worker의 것으로 본다) — 앞 작업이 남긴 프로세스 흉내.
  판.cw셸 = (글, 덧 = {}) => 판.셸(글, { cwd: 서버집, ...덧 });
  판.cw띄우기 = (글, 덧 = {}) => 판.띄우기(글, { cwd: 서버집, ...덧 });
  /** runner로 도는 잠금 명령. 시험이 끝나면 남았어도 SIGKILL로 끝낸다 · 닫힘(ms)은 시간 제한을 둔 닫힘 기다리기다(GB4). */
  판.잠금띄우기 = (id, 대기초, 앞 = '', 덧 = {}) => {
    const p = 판.띄우기(앞 + 원격.잠금명령(id, 대기초, 판.덧), 덧);
    const 닫혔다 = new Promise(끝 => p.once('close', 끝));
    p.닫힘 = (ms = 30000) => 기한(닫혔다, ms, `잠금 명령(${id})이 ${ms}ms 안에 닫히지 않았다`);
    t.after(() => { try { p.kill('SIGKILL'); } catch { /* 끝났다 */ } });
    return p;
  };
  /** 이 작업이 진짜로 잠금을 쥐게 한다(시험이 끝나면 깨끗이 놓는다). */
  판.잠금쥐기 = async (t, id) => {
    const p = 판.잠금띄우기(id, 5);
    let 글 = '';
    p.stdout.on('data', d => { 글 += d; });
    const 닫힘 = new Promise(끝 => p.once('close', 끝));
    const 놓기 = async () => {
      if (p.exitCode != null || p.signalCode != null) return;
      try { if (!p.stdin.destroyed && !p.stdin.writableEnded) p.stdin.end('@@CLEAN_RELEASE\n'); } catch { /* 닫혔다 */ }
      await Promise.race([닫힘, 잠깐(10000)]);
    };
    t.after(async () => { await 놓기(); try { p.kill('SIGKILL'); } catch { /* 끝났다 */ } });
    await 나올때까지(() => 글, /^@@LOCKED$/m);
    return { p, 놓기, 닫힘 };
  };
  판.돌기 = async (계획, { 인자 = ['--로컬대체'], 환경 = {}, 덧 = {}, 알림받기 } = {}) => {
    판.계획(계획);
    const 서버환경 = 판.서버환경();
    const 로컬부름 = [];
    const r = await 조용히(() => 원격.실행(['--model', 'm', '--작업폴더', 뿌리, ...인자], { SYNK_OPUS_WORKER_STATE: 상태파일, ...환경 }, {
      일꾼서버: { 주소얻기: async () => '1.2.3.4' }, 열쇠있음: () => true, 원래글: '원래 지시',
      테스트인증루트: 판.인증루트, 테스트잠금루트: 판.잠금루트, 테스트작업루트: 판.작업루트, 테스트미러루트: 판.미러루트, 테스트노드캐시: 판.노드캐시,
      테스트슬롯잠금루트: 판.덧.슬롯잠금루트, 테스트슬롯작업루트: 판.덧.슬롯작업루트, 테스트슬롯인증루트: 판.덧.슬롯인증루트, 테스트슬롯준비표식: 판.덧.슬롯준비표식,
      오푸스: { 계정검사: () => 계정들.map(a => ({ ...a })) },
      // 서버 갱신을 명시한 기존 모의 계획만 구버전 역동기화 경로를 시험한다.
      원격갱신허용: Object.values(계획 || {}).some(p => Boolean(p?.refresh)),
      // 임대 대기 중 만료된 모의 계정도 실사용 CLI를 호출하지 않는다.
      사용량으로갱신: 폴더 => {
        const 파일 = path.join(폴더, '.credentials.json');
        const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
        j.claudeAiOauth.accessToken += '-renewed';
        j.claudeAiOauth.expiresAt = Date.now() + 6 * 3600_000;
        fs.writeFileSync(파일, JSON.stringify(j));
        return { ok: true };
      },
      ssh실행: (주소, 명령, { input, timeout, maxBuffer = 128 << 20 } = {}) => {
        명령들.push({ 명령, input: input == null ? '' : String(input) });
        const 막 = 판.끼우기?.(명령, 판);
        if (막) return 막;
        // 제품이 서버 명령에 건 30~120초는 진짜 서버의 빠르기에 맞춘 것이라, 여기서는 시험의 마감까지 기다린다. 마감이 지나면 새로 띄우지 않는다.
        const 남음 = Math.ceil(마감 - performance.now());
        const 답 = 남음 > 0
          ? spawnSync(배시, ['-c', 명령], { input, encoding: 'utf8', timeout: 남음, maxBuffer, env: 서버환경, cwd: 러너집, windowsHide: true, detached: !윈도우 })
          : { status: null, signal: 'SIGTERM', stdout: '', stderr: '', error: Object.assign(new Error('무대의 마감'), { code: 'ETIMEDOUT' }) };
        if (답.error?.code === 'ETIMEDOUT') 걸림 = `무대의 마감 ${마감ms / 1000}초`;
        return 답;
      },
      ssh스폰: (주소, 명령, stdio) => {
        명령들.push({ 명령, input: '' });
        판.스폰끼우기?.(명령, 판);
        const child = spawn(배시, ['-c', 명령], { stdio, env: 서버환경, cwd: 러너집, windowsHide: true, detached: !윈도우 });
        if (/@@LOCKED/.test(명령)) { 판.잠금자식 = child; child.once('close', () => 명령들.push({ 명령: '@@잠금끝', input: '' })); }
        return child;
      },
      로컬실행: (a, e, o) => { 로컬부름.push({ a, o }); return 0; },
      ...덧,
    }), 알림받기);
    // 로그인 확인과 제어 응답을 기다리는 제품의 한도(3분)는 시험이 못 바꾼다. 거기 걸렸으면 제품이 남긴 글로 안다.
    if (!걸림 && /ETIMEDOUT|초 안에 오지 않았다/.test(r.stderr)) 걸림 = '제품의 대기 시한';
    if (걸림) 늦음(걸림);
    return { code: r.code, stderr: r.stderr, stdout: r.stdout, 로컬부름 };
  };
  return 판;
}

function 비밀샘없음(판, r) {
  for (const { 명령 } of 판.명령들) assert.ok(!/tok-|ref-/.test(명령), '명령에 로그인 내용이 있다');
  assert.ok(!/tok-|ref-|@example\.com/.test(r.stderr + r.stdout), '출력에 로그인 내용이나 이메일이 있다');
}


/** 첫 renameSync에서 EPERM을 내고, 그때 사이에()를 부른다. */
function 첫EPERM(사이에, fn) {
  const 원래 = fs.renameSync;
  let 번 = 0;
  fs.renameSync = (...a) => { if (++번 === 1) { 사이에(); throw Object.assign(new Error('잠김'), { code: 'EPERM' }); } return 원래(...a); };
  try { return fn(); } finally { fs.renameSync = 원래; }
}
/** 실패번째 renameSync에서 디스크 오류를 낸다. */
function 디스크오류(실패번, fn) {
  const 원래 = fs.renameSync;
  let 번 = 0;
  fs.renameSync = (...a) => { if (++번 === 실패번) throw Object.assign(new Error('디스크 오류'), { code: 'EIO' }); return 원래(...a); };
  try { assert.throws(fn, e => /디스크 오류/.test(e.message) && e.되돌림실패 === false); } finally { fs.renameSync = 원래; }
}

const 잠금자리 = 판 => 판.잠금자리;

/** 회수 명령을 가로채 서버의 작업 ID와 그때의 기준 인덱스를 본다(돌리기는 그대로 한다). */
const 회수엿보기 = (판, 앞 = () => {}) => {
  const 본 = [];
  판.끼우기 = 명령 => {
    if (!/SYNK_JOB_DIR=/.test(명령)) return null;
    const id = /JOB_DIR="\$JOBS_ROOT\/(c-[0-9a-f-]+)"/.exec(명령)[1];
    const 기준 = path.join(판.잠금자리, `.base-index.${id}`);
    본.push({ id, 기준있음: fs.existsSync(기준) && fs.statSync(기준).size > 0 });
    앞(id);
    return null;
  };
  return 본;
};

/** 작업 폴더(<작업 뿌리>/<작업ID>/work)를 만들어 회수글을 claude-worker 구역에서 그대로 돌리고(SYNK_JOB_DIR로 넘긴다) @@SYNK 답을 준다. */
function 회수돌리기(판, { 기준, 바꾸기, 앞 = null, 씨앗 = null }) {
  const id = `c-${crypto.randomBytes(4).toString('hex')}`;
  const work = path.join(판.서버집, 'claude-jobs', id, 'work');
  fs.mkdirSync(work, { recursive: true });
  git(work, 'init', '-q');
  git(work, 'config', 'core.autocrlf', 'false');
  기준(work);
  git(work, 'add', '-A'); git(work, 'commit', '-qm', 'base');
  const 머리 = git(work, 'rev-parse', 'HEAD');
  // 씨앗: 회수명령처럼 claude를 띄우기 전의 인덱스를 .collect-index로 베껴 둔다(글을 주면 그 글로 깨진 인덱스를 둔다).
  const 회수자리 = path.join(path.dirname(work), '.collect-index');
  if (씨앗 === true) fs.copyFileSync(path.join(work, '.git', 'index'), 회수자리);
  else if (typeof 씨앗 === 'string') fs.writeFileSync(회수자리, 씨앗);
  바꾸기(work);
  const r = 판.cw셸(`exec node ${앞 ? `-r '${앞.replaceAll('\\', '/')}' ` : ''}-`, { input: 원격.회수글({ 작업ID: id, 기준: 머리 }), env: { ...판.서버환경(), SYNK_JOB_DIR: path.dirname(work) } });
  const m = /^@@SYNK (.*?)\r?$/m.exec(r.stdout);
  assert.ok(m, r.stderr + r.stdout);
  return JSON.parse(m[1]);
}
const 추적풀기 = (work, ...ps) => { git(work, 'rm', '-q', '--cached', ...ps); fs.appendFileSync(path.join(work, '.gitignore'), ps.map(p => `${p}\n`).join('')); git(work, 'add', '.gitignore'); git(work, 'commit', '-qm', 'untrack'); };

const 길더하기 = (env, 앞) => { const k = Object.keys(env).find(x => x.toUpperCase() === 'PATH') || 'PATH'; return { ...env, [k]: `${앞}${path.delimiter}${env[k] || ''}` }; };
const 파일글 = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');

module.exports = {
  assert, crypto, fs, os, path, spawn, spawnSync,
  윈도우, 부모git변수, 원격, 오푸스, 일꾼서버,
  배시, 배시환경, 배시돌기, 차례로, 기한, 소스글, 해시, 방, git환경, git, 쓰기, 읽기, 있음, 저장소,
  조용히, 부르면안됨, 항목, 끝까지, 잠깐, 나올때까지, 살아있나, 못죽임, 떠돌이, 무대, 비밀샘없음,
  설정방, 가짜claude, 가짜flock, 가짜ps, 가짜sudo, 가짜pkill, 가짜id, 가짜stat, 가짜findmnt, 가짜swapon, 그냥됨,
  첫EPERM, 디스크오류, 잠금자리, 회수엿보기, 회수돌리기, 추적풀기, 길더하기, 파일글,
};
