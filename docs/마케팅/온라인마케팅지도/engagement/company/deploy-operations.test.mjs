import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { 늦은시험 } from '../../../../../tests/lib/늦은시험.cjs';

const deploy = fileURLToPath(new URL('./deploy/', import.meta.url));
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
const unix = value => value.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (_, letter) => '/' + letter.toLowerCase());
const skip = !existsSync(bash) ? 'Bash is unavailable; Linux runtime checks still required' : false;
const caddy = process.env.SYNK_QA_CADDY;
// 가짜 docker, curl, gcloud도 모두 bash라 대본 한 번에 프로세스가 수십 개 뜬다. GitHub에서는 파일 전체가 4초인데, 디스크가 막힌 PC에서는
// 같은 대본이 2초에서 120초 넘게까지 걸려, 예전 한도 15초에 21개 가운데 17개가 깨졌다(12-24). 한도는 멈춘 대본을 끊는 자리로만 쓴다.
// 그래도 걸리면 바쁜 PC인지 재어, 바빴으면 판정을 GitHub에 넘긴다(tests/lib/늦은시험.cjs).
const SCRIPT_LIMIT_MS = 120_000;
const startJudging = 늦은시험();
// 시험별 시한은 대본마다의 한도가 대신한다. 적지 않으면 대본을 13번 부르는 시험이 관문의 시험별 120초에 걸린다.
const bashTest = { skip, timeout: 1_800_000 };
// 한도에 끊긴 대본은 종료 코드가 null이다. 틀린 종료 코드로 읽히지 않게 그 자리에서 까닭을 말한다.
function finished(result, limit, late) {
  if (result.error?.code === 'ETIMEDOUT') late(`bash script over ${limit} ms`);
  if (result.error) throw new Error(`bash did not finish within ${limit} ms (${result.error.code}): ${result.stderr}`);
  return result;
}

function caddySpawnDiagnostic(result) {
  return JSON.stringify({
    error: String(result.error?.stack || result.error), code: String(result.error?.code),
    status: String(result.status), stdout: String(result.stdout), stderr: String(result.stderr),
  });
}

test('Caddy adapter advertises only reachable TCP protocols and clears cached alternatives', {
  skip: caddy ? false : 'Set SYNK_QA_CADDY to an existing Caddy binary; no download is performed.',
}, () => {
  const result = spawnSync(caddy, ['adapt', '--config', join(deploy, 'Caddyfile'), '--adapter', 'caddyfile'], {
    env: { ...process.env, SYNK_COMPANY_DOMAIN: 'workspace.example.test', SYNK_TLS_EMAIL: 'ops@example.test' },
    encoding: 'utf8', timeout: 10000,
  });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  const config = JSON.parse(result.stdout), servers = Object.values(config.apps.http.servers);
  assert.deepEqual(config.logging.logs.default.encoder.fields['request>uri'],{filter:'regexp',regexp:'^/social-publish-media/.*$',value:'/social-publish-media/REDACTED'});
  assert.equal(servers.length, 1);
  assert.deepEqual(servers[0].protocols, ['h1', 'h2']);
  const handlers = [];
  const visit = value => {
    if (!value || typeof value !== 'object') return;
    if (value.handler) handlers.push(value);
    for (const child of Object.values(value)) visit(child);
  };
  visit(servers[0].routes);
  assert.equal(handlers.filter(value=>value.handler==='vars'&&value.log_skip===true).length,1);
  const clear = handlers.filter(value => value.handler === 'headers' && value.response?.set?.['Alt-Svc']);
  assert.equal(clear.length, 1);
  assert.deepEqual(clear[0].response.set['Alt-Svc'], ['clear']);
  assert.equal(clear[0].response.deferred, true, 'clear must be applied when response headers are written');
  assert.deepEqual(handlers.filter(value => value.handler === 'reverse_proxy').flatMap(value => value.upstreams.map(upstream => upstream.dial)).sort(),
    ['172.30.77.9:4210', 'company:4191']);
});

test('Caddy runtime proxy error redacts a synthetic media capability URI', {skip:caddy?false:'Set SYNK_QA_CADDY to an existing Caddy binary.'}, async t=>{
  const root=await mkdtemp(join(tmpdir(),'synk-caddy-media-')),output=join(root,'runtime.log');
  let child, closed, spawnError;
  t.after(async()=>{
    if(child && child.exitCode===null && child.signalCode===null) child.kill();
    await closed;
    assert.ok(resolve(root).startsWith(resolve(tmpdir())+sep));
    await rm(root,{recursive:true,force:true});
  });
  const adapted=spawnSync(caddy,['adapt','--config',join(deploy,'Caddyfile'),'--adapter','caddyfile'],{env:{...process.env,SYNK_COMPANY_DOMAIN:'workspace.example.test',SYNK_TLS_EMAIL:'ops@example.test'},encoding:'utf8',timeout:10000,windowsHide:true});assert.equal(adapted.status,0,caddySpawnDiagnostic(adapted));
  const config=JSON.parse(adapted.stdout),listener=createNetServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
  config.admin={disabled:true,config:{persist:false}};config.logging.logs.default.writer={output:'file',filename:output};const server=Object.values(config.apps.http.servers)[0];server.listen=['127.0.0.1:'+port];server.automatic_https={disable:true};delete server.routes[0].match;
  const visit=value=>{if(!value||typeof value!=='object')return;if(value.handler==='reverse_proxy')value.upstreams=[{dial:'127.0.0.1:1'}];for(const child of Object.values(value))visit(child);};visit(server.routes);
  const configPath=join(root,'caddy.json');await writeFile(configPath,JSON.stringify(config));child=spawn(caddy,['run','--config',configPath],{windowsHide:true,stdio:'ignore'});
  closed=new Promise(resolve=>child.once('close',resolve));
  child.once('error',error=>{spawnError=error;});
  const deadline=performance.now()+30_000, url='http://127.0.0.1:'+port+'/social-publish-media/synthetic-capability?test=1';
  let response, lastError;
  while(performance.now()<deadline){
    if(spawnError) throw spawnError;
    assert.ok(child.exitCode===null && child.signalCode===null,'Caddy exited before the loopback request: '+(child.exitCode??child.signalCode));
    try{
      const timeout=Math.max(1,Math.min(2000,Math.ceil(deadline-performance.now())));
      response=await fetch(url,{headers:{Host:'workspace.example.test'},signal:AbortSignal.timeout(timeout)});
      break;
    }catch(error){lastError=error;}
    await delay(100);
  }
  assert.ok(response,'Caddy did not accept the loopback request: '+(lastError?.cause?.code??lastError?.message));
  assert.equal(response.status,502);
  await response.arrayBuffer();
  let logs='';for(let tries=0;tries<40;tries++){logs=await readFile(output,'utf8').catch(()=> '');if(logs.includes('/social-publish-media/REDACTED'))break;await new Promise(resolve=>setTimeout(resolve,25));}
  assert.match(logs,/\/social-publish-media\/REDACTED/);assert.doesNotMatch(logs,/synthetic-capability/);
});

async function fixture(t) {
  const late = startJudging(t);
  const root = await mkdtemp(join(tmpdir(), 'synk-deploy-ops-'));
  t.after(async () => { assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep)); await rm(root, { recursive: true, force: true }); });
  for (const sub of ['bin', 'state', 'disk/company/messenger', 'disk/backups', 'disk/archives', 'disk/caddy-data', 'disk/caddy-config']) await mkdir(join(root, sub), { recursive: true });
  for (const name of ['company.sqlite', 'encryption.key', 'workspace-integration.json', 'messenger/messenger.sqlite']) await writeFile(join(root, 'disk/company', name), 'synthetic fixture');
  await writeFile(join(root, 'runtime.env'), 'SYNTHETIC_SECRET=do-not-print-fixture-secret\n', { mode: 0o600 });
  const commands = {
    mountpoint: '[[ "${MOCK_MOUNTED:-1}" = 1 ]]',
    flock: `printf 'flock %s\n' "$*" >> "$MOCK_LOCK_CALLS"
[[ "\${MOCK_LOCK_BUSY:-0}" = 0 ]]`,
    stat: `if [[ "$2" = '%u:%a' ]]; then
  if [[ "$4" = "$COMPANY_ARCHIVE_DIR" ]]; then printf '%s\\n' "\${MOCK_ARCHIVE_META:-0:700}"; else printf '%s\\n' "\${MOCK_PARENT_META:-0:755}"; fi
elif [[ "$2" = '%u:%a:%h' ]]; then printf '%s\\n' "\${MOCK_FLAG_META:-0:600:1}"
else printf '%s\\n' "\${MOCK_ENV_MODE:-600}"; fi`,
    docker: `printf 'docker %s\n' "$*" >> "$MOCK_CALLS"
if [[ "$1" = inspect ]]; then case "\${MOCK_HEALTH:-failed}" in ready) printf 'healthy\\n' ;; starting|stopped) printf '%s\\n' "$MOCK_HEALTH" ;; inspect-failed) exit 1 ;; *) printf 'unhealthy\\n' ;; esac; exit 0; fi
if [[ "$*" = *'restart --timeout 60 company'* ]]; then [[ "\${MOCK_RESTART_FAIL:-0}" = 0 ]]; exit; fi
if [[ "$*" = *workspace-backup.mjs* ]]; then
  [[ "\${MOCK_BACKUP_FAIL:-0}" = 0 ]] || exit 1
  name=synk-workspace-2026-10-08T00-00-00-000Z
  mkdir -p "$COMPANY_BACKUP_DIR/$name"
  printf 'synthetic database bytes\n' > "$COMPANY_BACKUP_DIR/$name/snapshot.txt"
  if [[ "\${MOCK_NO_MEDIA_LIST:-0}" = 0 && "$*" = *' --media=both' || "\${MOCK_NO_MEDIA_LIST:-0}" = 0 && "$*" = *' --media=manifest' ]]; then printf '{"schema":"synk-workspace-media/v1"}\n' > "$COMPANY_BACKUP_DIR/$name/media-manifest.json"; fi
  if [[ "\${MOCK_INCOMPLETE:-0}" = 0 ]]; then printf 'ok\n' > "$COMPANY_BACKUP_DIR/$name/COMPLETE"; fi
  printf '/backups/%s\n' "$name"
fi
exit 0`,
    gcloud: `printf 'gcloud %s\n' "$*" >> "$MOCK_CALLS"
[[ ! \${access_token+x} ]] || exit 96
[[ "$*" = 'auth print-access-token --quiet' ]] || exit 90
[[ "\${MOCK_AUTH_FAIL:-0}" = 0 ]] || exit 1
case "\${MOCK_TOKEN_KIND:-valid}" in
  valid) printf 'synthetic.fixture-token_1234567890\n' ;;
  newline) printf 'synthetic.fixture-token_1234567890\nheader = "X-Injected: secret"\n' ;;
  quote) printf 'synthetic.fixture-token_1234567890"\\\\bad\n' ;;
  short) printf 'x\n' ;;
esac`,
    curl: `printf 'curl %s\n' "$*" >> "$MOCK_CALLS"
[[ ! \${access_token+x} ]] || exit 96
[[ "$*" != *synthetic.fixture-token* ]] || exit 91
config="$(cat)"
[[ "$config" = 'header = "Authorization: Bearer synthetic.fixture-token_1234567890"' ]] || exit 92
printf 'CURL_AUTH_STDIN_OK\n' >> "$MOCK_CALLS"
[[ "$*" = *'--config -'* && "$*" = *'--request POST'* && "$*" = *'--upload-file '* ]] || exit 93
[[ "$*" = *'uploadType=media&name=backups%2Fsynk-workspace-'* && "$*" = *'&ifGenerationMatch=0'* ]] || exit 94
[[ "$*" = *'--retry 0'* && "$*" = *'--disable'* && "$*" != *'--location'* ]] || exit 95
if [[ "\${MOCK_UPLOAD_FAIL:-0}" = 1 || "\${MOCK_OBJECT_EXISTS:-0}" = 1 ]]; then
  printf 'private-object-response-sensitive-body\n'
  printf 'private-object-sensitive-error\n' >&2
  exit 22
fi
printf '%s' "\${MOCK_HTTP_STATUS:-200}"`,
    python3: `printf 'python3 %s\n' "$*" >> "$MOCK_CALLS"
[[ ! \${access_token+x} ]] || exit 96
[[ "$*" != *synthetic.fixture-token* ]] || exit 91
token="$(cat)"
[[ "$token" = 'synthetic.fixture-token_1234567890' ]] || exit 92
printf 'PYTHON_TOKEN_STDIN_OK\n' >> "$MOCK_CALLS"
[[ "$1" = -I && "$2" = -B && "$3" = */deploy/backup-media.py && "$4" = upload ]] || exit 93
if [[ "\${MOCK_MEDIA_FAIL:-0}" = 1 ]]; then printf 'SYNK_BACKUP_MEDIA MEDIA_UPLOAD_FAILED\n' >&2; exit 1; fi
closed=true; [[ "\${MOCK_MEDIA_OPEN:-0}" = 0 ]] || closed=false
printf '{"bytes": 41, "contents": 2, "files": 3, "mode": "both", "setClosed": %s, "status": "%s", "uploaded": 2, "uploadedBytes": 41}\n' "$closed" "\${MOCK_MEDIA_STATUS:-complete}"`,
  };
  for (const [name, body] of Object.entries(commands)) await writeFile(join(root, 'bin', name), '#!/usr/bin/env bash\n' + body + '\n', { mode: 0o755 });
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^path$|^SYNK_|^COMPANY_|^CADDY_|^MOCK_/i.test(key))),
    PATH: unix(join(root, 'bin')) + ':/usr/bin:/bin', MSYS_NO_PATHCONV: '1',
    OPS_TEST_BIN: unix(join(root, 'bin')),
    SYNK_COMPANY_RUNTIME_ENV_FILE: unix(join(root, 'runtime.env')), SYNK_PERSISTENT_ROOT: unix(join(root, 'disk')),
    COMPANY_VOLUME_DIR: unix(join(root, 'disk/company')), COMPANY_BACKUP_DIR: unix(join(root, 'disk/backups')),
    COMPANY_ARCHIVE_DIR: unix(join(root, 'disk/archives')),
    CADDY_DATA_DIR: unix(join(root, 'disk/caddy-data')), CADDY_CONFIG_DIR: unix(join(root, 'disk/caddy-config')),
    SYNK_OPS_STATE_DIR: unix(join(root, 'state')), SYNK_COMPANY_DOMAIN: 'workspace.example.test',
    SYNK_COMPANY_IMAGE: 'synk-company:fixture', SYNK_TLS_EMAIL: 'ops@example.test',
    SYNK_BACKUP_UPLOAD_ENABLED: '1', SYNK_BACKUP_GCS_DESTINATION: 'gs://synthetic-fixture/backups', MOCK_CALLS: unix(join(root, 'calls.log')), MOCK_LOCK_CALLS: unix(join(root, 'lock-calls.log')) };
  const run = (name, values = {}, args = []) => finished(spawnSync(bash, ['-c', 'export PATH="$OPS_TEST_BIN:/usr/bin:/bin"; exec bash "$@"', 'fixture', unix(join(deploy, name + '.sh')), ...args], { env: { ...env, ...values }, encoding: 'utf8', timeout: SCRIPT_LIMIT_MS }), SCRIPT_LIMIT_MS, late);
  const calls = async () => existsSync(join(root, 'calls.log')) ? await readFile(join(root, 'calls.log'), 'utf8') : '';
  const lockCalls = async () => existsSync(join(root, 'lock-calls.log')) ? await readFile(join(root, 'lock-calls.log'), 'utf8') : '';
  return { root, env, run, calls, lockCalls, late };
}

test('cloud shell scripts parse and stack refuses a missing disk or unfinished restore', bashTest, async t => {
  for (const script of ['cloud-common', 'company-stack', 'company-health', 'company-backup']) {
    const syntax = spawnSync(bash, ['-n', unix(join(deploy, script + '.sh'))], { encoding: 'utf8' });
    assert.equal(syntax.status, 0, syntax.stderr);
  }
  const f = await fixture(t);
  assert.equal(f.run('company-stack', { MOCK_MOUNTED: '0' }, ['start']).status, 1);
  await writeFile(join(f.root, 'disk/company/PREPARATION_INCOMPLETE'), 'fixture');
  const refused = f.run('company-stack', {}, ['start']);
  assert.equal(refused.status, 1); assert.match(refused.stderr, /RESTORE_ACCEPTANCE_REQUIRED/);
  assert.equal(await f.calls(), '');
  await rm(join(f.root, 'disk/company/PREPARATION_INCOMPLETE'));
  await rm(join(f.root, 'disk/company/messenger/messenger.sqlite'));
  assert.match(f.run('company-stack', {}, ['start']).stderr, /EXISTING_WORKSPACE_REQUIRED/);
  assert.equal(await f.calls(), '');
  await writeFile(join(f.root, 'disk/company/messenger/messenger.sqlite'), 'synthetic fixture');
  const start = f.run('company-stack', {}, ['start']);
  assert.equal(start.status, 0, start.stderr);
  assert.match(await f.calls(), /up --detach --no-build --pull never/);
  assert.doesNotMatch(start.stdout + start.stderr, /do-not-print-fixture-secret/);
});

test('recovery waits for three failed probes and never exceeds two attempts per hour', bashTest, async t => {
  const f = await fixture(t);
  for (let i = 1; i <= 9; i++) {
    const result = f.run('company-health'); assert.equal(result.status, 1, result.stderr);
    const restarts = ((await f.calls()).match(/restart --timeout 60 company/g) || []).length;
    assert.equal(restarts, Math.min(2, Math.floor(i / 3)), 'probe ' + i);
    if (i >= 9) assert.match(result.stderr, /RESTART_LIMIT_REACHED/);
  }
  const recovered = f.run('company-health', { MOCK_HEALTH: 'ready' });
  assert.equal(recovered.status, 0); assert.match(recovered.stdout, /HEALTH_READY/);
  const current = await readFile(join(f.root, 'state/health.state'), 'utf8');
  assert.match(current, /^0 [0-9]+ 2\n$/);
  // The timer reads the image HEALTHCHECK verdict; it never starts a second probe.
  assert.doesNotMatch(await f.calls(), /healthcheck\.mjs| exec /);
  assert.match(await f.calls(), /^docker inspect --format .*\.State\.Health\.Status.* synk-company-company-1$/m);
  await writeFile(join(f.root, 'state/health.state'), `0 ${Math.floor(Date.now() / 1000) - 3601} 2\n`);
  for (let i = 0; i < 3; i++) f.run('company-health');
  assert.equal(((await f.calls()).match(/restart --timeout 60 company/g) || []).length, 3);
});

test('failed restart consumes its attempt, busy backup lock skips recovery, corrupt state fails closed', bashTest, async t => {
  const f = await fixture(t);
  const locked = f.run('company-health', { MOCK_LOCK_BUSY: '1' });
  assert.equal(locked.status, 0); assert.match(locked.stdout, /OPERATION_ALREADY_RUNNING/); assert.equal(await f.calls(), '');
  assert.equal(await f.lockCalls(), 'flock --nonblock 9\n');
  for (let i = 0; i < 3; i++) f.run('company-health', { MOCK_RESTART_FAIL: '1' });
  assert.match(await readFile(join(f.root, 'state/health.state'), 'utf8'), /^0 [0-9]+ 1\n$/);
  await writeFile(join(f.root, 'state/health.state'), 'bad state\n');
  assert.match(f.run('company-health').stderr, /HEALTH_STATE_INVALID/);
  assert.equal(((await f.calls()).match(/restart --timeout 60 company/g) || []).length, 1);
});

test('a starting, stopped or unreadable container is a failed probe and a healthy verdict resets it', bashTest, async t => {
  const f = await fixture(t);
  for (const health of ['starting', 'stopped', 'inspect-failed']) {
    const result = f.run('company-health', { MOCK_HEALTH: health });
    assert.equal(result.status, 1, health); assert.match(result.stdout, /HEALTH_FAILED/, health);
  }
  assert.equal(((await f.calls()).match(/restart --timeout 60 company/g) || []).length, 1);
  const ready = f.run('company-health', { MOCK_HEALTH: 'ready' });
  assert.equal(ready.status, 0, ready.stderr); assert.match(ready.stdout, /HEALTH_READY/);
  assert.match(await readFile(join(f.root, 'state/health.state'), 'utf8'), /^0 [0-9]+ 1\n$/);
});


test('backup lock timeout fails visibly before snapshot, archive or upload', bashTest, async t => {
  const f = await fixture(t), result = f.run('company-backup', { MOCK_LOCK_BUSY: '1' });
  assert.equal(result.status, 1, 'a busy backup lock must not be reported as successful');
  assert.equal(result.stderr, 'SYNK_COMPANY_OPS BACKUP_FAILED\n');
  assert.equal(result.stdout, '');
  assert.equal(await f.lockCalls(), 'flock --wait 120 9\n');
  assert.equal(await f.calls(), '');
  assert.deepEqual(await readdir(join(f.root, 'disk/backups')), []);
  assert.deepEqual(await readdir(join(f.root, 'disk/archives')), []);
});

test('backup selects bounded lock waiting and starts one snapshot and upload after acquisition', bashTest, async t => {
  const f = await fixture(t), result = f.run('company-backup');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await f.lockCalls(), 'flock --wait 120 9\n');
  assert.match(result.stdout, /OFFSITE_BACKUP_COMPLETE/);
  const calls = await f.calls();
  assert.equal((calls.match(/workspace-backup\.mjs \/backups/g) || []).length, 1);
  assert.equal((calls.match(/^curl /gm) || []).length, 1);
});

const realFlockSkip = process.platform !== 'linux' || !existsSync('/usr/bin/flock')
  ? 'Actual util-linux flock requires the isolated Linux container' : false;
async function useRealFlock(f) {
  await writeFile(join(f.root, 'bin/flock'), '#!/usr/bin/env bash\nprintf \'flock %s\\n\' "$*" >> "$MOCK_LOCK_CALLS"\nexec /usr/bin/flock "$@"\n', { mode: 0o755 });
}
function runLockController(f, script, timeout = SCRIPT_LIMIT_MS) {
  return finished(spawnSync(bash, ['-c', 'export PATH="$OPS_TEST_BIN:/usr/bin:/bin"; ' + script,
    'fixture', unix(join(deploy, 'company-backup.sh'))], { env: f.env, encoding: 'utf8', timeout }), timeout, f.late);
}

test('real Linux flock lets the waiting backup proceed once a competing operation releases', { skip: realFlockSkip }, async t => {
  const f = await fixture(t); await useRealFlock(f);
  const result = runLockController(f, `
set -euo pipefail
exec 8>"$SYNK_OPS_STATE_DIR/operations.lock"
/usr/bin/flock 8
backup_pid=''
trap 'saved=$?; /usr/bin/flock -u 8; if [[ -n "$backup_pid" ]]; then wait "$backup_pid" || true; fi; exit "$saved"' EXIT
bash "$1" 8>&- >"$SYNK_OPS_STATE_DIR/backup.stdout" 2>"$SYNK_OPS_STATE_DIR/backup.stderr" &
backup_pid=$!
for ((i=0;i<100;i++)); do [[ -s "$MOCK_LOCK_CALLS" ]] && break; sleep 0.02; done
[[ -s "$MOCK_LOCK_CALLS" ]]
sleep 0.2
kill -0 "$backup_pid"
[[ ! -s "$MOCK_CALLS" ]]
printf 'BACKUP_BLOCKED_UNTIL_LOCK_RELEASE\\n'
/usr/bin/flock -u 8
exec 8>&-
wait "$backup_pid"
backup_pid=''
trap - EXIT
cat "$SYNK_OPS_STATE_DIR/backup.stdout"
cat "$SYNK_OPS_STATE_DIR/backup.stderr" >&2
`);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await f.lockCalls(), 'flock --wait 120 9\n');
  assert.match(result.stdout, /BACKUP_BLOCKED_UNTIL_LOCK_RELEASE/);
  assert.match(result.stdout, /OFFSITE_BACKUP_COMPLETE/);
  assert.equal(result.stderr, '');
  const calls = await f.calls();
  assert.equal((calls.match(/workspace-backup\.mjs \/backups/g) || []).length, 1);
  assert.equal((calls.match(/^curl /gm) || []).length, 1);
  assert.equal((await readdir(join(f.root, 'disk/archives'))).filter(n => n.endsWith('.uploaded')).length, 1);
});

test('real Linux flock times out at the fixed 120 seconds without starting backup work', {
  skip: realFlockSkip || (process.env.SYNK_TEST_REAL_BACKUP_LOCK_TIMEOUT !== '1'
    ? 'Opt in only inside the isolated Linux container for the real 120-second timeout' : false), timeout: 150000,
}, async t => {
  const f = await fixture(t); await useRealFlock(f);
  const started = Date.now(), result = runLockController(f, `
set -uo pipefail
exec 8>"$SYNK_OPS_STATE_DIR/operations.lock"
/usr/bin/flock 8 || exit 2
bash "$1" 8>&-
`, 140000);
  const elapsed = Date.now() - started;
  assert.equal(result.status, 1, result.stderr);
  assert.ok(elapsed >= 119000 && elapsed < 140000, 'actual bounded wait: ' + elapsed + 'ms');
  assert.equal(result.stderr, 'SYNK_COMPANY_OPS BACKUP_FAILED\n');
  assert.equal(result.stdout, '');
  assert.equal(await f.lockCalls(), 'flock --wait 120 9\n');
  assert.equal(await f.calls(), '');
  assert.deepEqual(await readdir(join(f.root, 'disk/backups')), []);
  assert.deepEqual(await readdir(join(f.root, 'disk/archives')), []);
});

test('backup transfers only completed snapshots and retains its local archive after upload failure', bashTest, async t => {
  const f = await fixture(t);
  const result = f.run('company-backup', { MOCK_UPLOAD_FAIL: '1' });
  assert.equal(result.status, 1); assert.match(result.stderr, /OFFSITE_BACKUP_FAILED/);
  const files = await readdir(join(f.root, 'disk/archives'));
  assert.equal(files.filter(name => name.endsWith('.tar.gz')).length, 1);
  assert.equal(files.filter(name => name.endsWith('.uploaded')).length, 0);
  const calls = await f.calls();
  assert.match(calls, /exec -T company node .*workspace-backup.mjs \/backups/);
  assert.match(calls, /gcloud auth print-access-token --quiet/);
  assert.match(calls, /curl --disable --config - .*--request POST .*--upload-file .*uploadType=media.*ifGenerationMatch=0/);
  assert.match(calls, /CURL_AUTH_STDIN_OK/);
  assert.doesNotMatch(result.stdout + result.stderr + calls, /synthetic.fixture-token|private-object/);
  assert.doesNotMatch(calls, /--canned-acl|--predefined-acl|--recursive|\brm\b/);
});

test('incomplete backup or unconfigured offsite storage never invokes upload', bashTest, async t => {
  const f = await fixture(t);
  assert.equal(f.run('company-backup', { SYNK_BACKUP_UPLOAD_ENABLED: '0' }).status, 1);
  assert.equal(await f.calls(), '');
  const incomplete = f.run('company-backup', { MOCK_INCOMPLETE: '1' });
  assert.equal(incomplete.status, 1); assert.match(incomplete.stderr, /BACKUP_INCOMPLETE/);
  assert.doesNotMatch(await f.calls(), /gcloud/);
});

test('successful offsite backup records success only after upload succeeds and keeps all local data', bashTest, async t => {
  const f = await fixture(t), result = f.run('company-backup', { access_token: 'inherited-fixture-placeholder' });
  assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /OFFSITE_BACKUP_COMPLETE/);
  const files = await readdir(join(f.root, 'disk/archives'));
  assert.equal(files.filter(name => name.endsWith('.uploaded')).length, 1);
  assert.equal(files.filter(name => name.endsWith('.sha256')).length, 1);
  assert.equal(files.filter(name => name.endsWith('.tar.gz')).length, 1);
  assert.ok((await readdir(join(f.root, 'disk/backups'))).includes('synk-workspace-2026-10-08T00-00-00-000Z'));
  assert.equal((await readdir(join(f.root, 'disk/backups'))).some(name => name.endsWith('.tar.gz')), false);
  const calls = await f.calls();
  assert.match(calls, /CURL_AUTH_STDIN_OK/); assert.doesNotMatch(calls + result.stdout + result.stderr, /synthetic.fixture-token|private-object/);
});

test('create-only upload never retries or marks an existing object or a redirect as successful', bashTest, async t => {
  for (const values of [{ MOCK_OBJECT_EXISTS: '1' }, { MOCK_HTTP_STATUS: '302' }]) {
    const f = await fixture(t), result = f.run('company-backup', values);
    assert.equal(result.status, 1); assert.match(result.stderr, /^SYNK_COMPANY_OPS OFFSITE_BACKUP_FAILED\n$/);
    const files = await readdir(join(f.root, 'disk/archives'));
    assert.equal(files.filter(name => name.endsWith('.uploaded')).length, 0);
    assert.equal(files.filter(name => name.endsWith('.tar.gz')).length, 1);
    const calls = await f.calls(); assert.equal((calls.match(/^curl /gm) || []).length, 1);
    assert.doesNotMatch(calls, /gcloud storage|--location|--canned-acl|--predefined-acl/);
  }
});

test('bad token formats and failed auth never reach curl or expose credential text', bashTest, async t => {
  for (const values of [{ MOCK_TOKEN_KIND: 'newline' }, { MOCK_TOKEN_KIND: 'quote' }, { MOCK_TOKEN_KIND: 'short' }, { MOCK_AUTH_FAIL: '1' }]) {
    const f = await fixture(t), result = f.run('company-backup', values);
    assert.equal(result.status, 1); assert.equal(result.stderr, 'SYNK_COMPANY_OPS OFFSITE_BACKUP_FAILED\n');
    assert.doesNotMatch(await f.calls(), /^curl /m);
    assert.doesNotMatch(result.stdout + result.stderr, /synthetic.fixture-token|Injected|secret/);
    assert.equal((await readdir(join(f.root, 'disk/archives'))).filter(name => name.endsWith('.uploaded')).length, 0);
  }
});

test('malformed bucket, prefix traversal or query injection fails before snapshot or auth', bashTest, async t => {
  for (const destination of ['gs://UPPERCASE/backups', 'gs://127.0.0.1/backups', 'gs://bucket/../backups', 'gs://bucket/backups//child', 'gs://bucket/backups?ifGenerationMatch=1', 'gs://bucket/backups%2Fchild', 'gs://bucket/']) {
    const f = await fixture(t), result = f.run('company-backup', { SYNK_BACKUP_GCS_DESTINATION: destination });
    assert.equal(result.status, 1); assert.equal(result.stderr, 'SYNK_COMPANY_OPS BACKUP_DESTINATION_INVALID\n');
    assert.equal(await f.calls(), '');
  }
});

test('host archive directory rejects writable ownership, parent and container mount overlap', bashTest, async t => {
  for (const values of [{ MOCK_ARCHIVE_META: '1000:700' }, { MOCK_ARCHIVE_META: '0:770' }, { MOCK_PARENT_META: '0:777' }]) {
    const f = await fixture(t), result = f.run('company-backup', values);
    assert.equal(result.status, 1); assert.match(result.stderr, /BACKUP_ARCHIVE_DIRECTORY_INVALID/); assert.equal(await f.calls(), '');
  }
  const f = await fixture(t);
  const result = f.run('company-backup', { COMPANY_ARCHIVE_DIR: f.env.COMPANY_BACKUP_DIR });
  assert.equal(result.status, 1); assert.match(result.stderr, /BACKUP_ARCHIVE_DIRECTORY_INVALID/); assert.equal(await f.calls(), '');
});

test('dangling archive and sidecar links never cause a privileged write', bashTest, async t => {
  for (const suffix of ['', '.partial', '.sha256', '.uploaded']) {
    const f = await fixture(t), target = join(f.root, 'must-not-exist');
    const link = join(f.root, 'disk/archives/synk-workspace-2026-10-08T00-00-00-000Z.tar.gz' + suffix);
    try { await symlink(target, link, 'file'); }
    catch (error) { if (['EPERM', 'EACCES'].includes(error.code)) { t.skip('OS disallows symlinks; Linux verification required'); return; } throw error; }
    const result = f.run('company-backup');
    assert.equal(result.status, 1); assert.match(result.stderr, /BACKUP_ARCHIVE_EXISTS/);
    assert.equal(existsSync(target), false); assert.doesNotMatch(await f.calls(), /gcloud|curl/);
  }
});

test('backup sends its studio media as archive sidecars after the archive and before the upload marker, with the token only on the helper stdin', bashTest, async t => {
  const f = await fixture(t), result = f.run('company-backup', { access_token: 'inherited-fixture-placeholder' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^SYNK_COMPANY_OPS MEDIA_MODE_BOTH\nSYNK_COMPANY_OPS MEDIA_OFFSITE_COMPLETE \{.*"setClosed": true, "status": "complete".*\}\nSYNK_COMPANY_OPS OFFSITE_BACKUP_COMPLETE\n$/);
  const calls = await f.calls(), lines = calls.split('\n');
  assert.match(calls, /workspace-backup\.mjs \/backups --media=both\n/);
  const media = lines.findIndex(line => line.startsWith('python3 ')), upload = lines.findIndex(line => line.startsWith('curl '));
  assert.ok(upload > 0 && media > upload, 'bodies are created after their archive, so they never expire first');
  assert.equal(lines[media], 'python3 -I -B ' + unix(deploy) + 'backup-media.py upload --snapshot ' + f.env.COMPANY_BACKUP_DIR + '/synk-workspace-2026-10-08T00-00-00-000Z --volume '
    + f.env.COMPANY_VOLUME_DIR + ' --destination gs://synthetic-fixture/backups --receipt ' + f.env.COMPANY_ARCHIVE_DIR + '/synk-workspace-2026-10-08T00-00-00-000Z.tar.gz.media.json');
  assert.match(calls, /PYTHON_TOKEN_STDIN_OK/); assert.equal((calls.match(/^gcloud /gm) || []).length, 2);
  assert.doesNotMatch(calls + result.stdout + result.stderr, /synthetic.fixture-token/);
});

test('a reviewed MEDIA_EXTERNAL flag keeps only the media list; a malformed flag stops before any snapshot', bashTest, async t => {
  const flag = f => join(f.root, 'disk/archives/MEDIA_EXTERNAL');
  const good = await fixture(t); await writeFile(flag(good), 'media-external 2026-11-06 GCS media verified after the first both backup\n');
  const result = good.run('company-backup');
  assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /^SYNK_COMPANY_OPS MEDIA_MODE_MANIFEST\n/);
  assert.match(await good.calls(), /workspace-backup\.mjs \/backups --media=manifest\n/);
  for (const [text, values] of [['media-external 2026-11-06 ok\n', { MOCK_FLAG_META: '1000:600:1' }], ['media-external 2026-11-06 ok\n', { MOCK_FLAG_META: '0:644:1' }],
    ['media-external 2026-11-06 ok\n', { MOCK_FLAG_META: '0:600:2' }], ['external\n', {}], ['media-external 2026-11-06 \u0007bell\n', {}], ['media-external 2026-11-06 \n', {}]]) {
    const f = await fixture(t); await writeFile(flag(f), text);
    const bad = f.run('company-backup', values);
    assert.equal(bad.status, 1); assert.equal(bad.stderr, 'SYNK_COMPANY_OPS MEDIA_MODE_FLAG_INVALID\n'); assert.equal(await f.calls(), '');
  }
  const folder = await fixture(t); await mkdir(flag(folder));
  assert.equal(folder.run('company-backup').stderr, 'SYNK_COMPANY_OPS MEDIA_MODE_FLAG_INVALID\n'); assert.equal(await folder.calls(), '');
});

test('a media failure or an unexpected helper answer writes no upload marker after the archive went out', bashTest, async t => {
  for (const values of [{ MOCK_MEDIA_FAIL: '1' }, { MOCK_MEDIA_STATUS: 'partial' }, { MOCK_MEDIA_OPEN: '1' }]) {
    const f = await fixture(t), result = f.run('company-backup', values);
    assert.equal(result.status, 1); assert.match(result.stderr, /SYNK_COMPANY_OPS MEDIA_OFFSITE_FAILED\n$/);
    assert.doesNotMatch(result.stdout, /OFFSITE_BACKUP_COMPLETE/);
    assert.equal(((await f.calls()).match(/^curl /gm) || []).length, 1);
    const files = await readdir(join(f.root, 'disk/archives'));
    assert.deepEqual(files.sort(), ['synk-workspace-2026-10-08T00-00-00-000Z.tar.gz', 'synk-workspace-2026-10-08T00-00-00-000Z.tar.gz.sha256']);
    assert.ok((await readdir(join(f.root, 'disk/backups'))).includes('synk-workspace-2026-10-08T00-00-00-000Z'));
  }
  const f = await fixture(t), missing = f.run('company-backup', { MOCK_NO_MEDIA_LIST: '1' });
  assert.equal(missing.status, 1); assert.match(missing.stderr, /BACKUP_INCOMPLETE/); assert.doesNotMatch(await f.calls(), /gcloud|python3/);
});
