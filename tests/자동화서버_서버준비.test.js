'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)의 함수들을 Git Bash로 떼어 돌려 본다. 고유엔진 설치, 구문 도구 복구, 타이머와 스왑, 스냅샷과 스풀 폴더다.
// 서버에서 git을 다루는 자리와 디스크 정리는 따로 나눈 파일에 있다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { REPO, AUTO, imp, tmp, write, 읽, 길, sha, 가짜키, gitBash, 준비글, 셸함수, 셸 } = require('./lib/자동화서버PC판.cjs');

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

function mismatchedSovereignFiles() {
  const pack = JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE',
    rules: [{ engine: 'SYNK-Guard-1' }, { engine: 'SYNK-Taste-1' }] });
  // 해시가 맞아도 모델이 전부 또는 일부 누락되면 거부해야 한다.
  return [[], ['SYNK-Guard-1']].map(roles => ({
    pack, manifest: JSON.stringify({ schema: 'synk-sovereign-manifest/v1',
      models: roles.map(role => ({ role, artifact_sha256: sha(pack) })) }),
  }));
}

test('고유엔진 동기화는 원본 바이트의 해시와 두 파일의 비밀, 크기, 링크를 검사하고 미발행은 건너뛴다', async t => {
  const { sovereignSyncPayload } = await imp('설치.mjs');
  assert.equal(fs.readFileSync(path.join(AUTO, '설치.mjs')).includes(0x0d), false);
  const home = tmp(t, 'sovereign');
  const load = (env = {}) => sovereignSyncPayload({ home, env });
  assert.equal(load(), null);
  const manifest = path.join(home, 'SYNK_보안', '고유엔진_매니페스트.json');
  const pack = path.join(home, 'SYNK_보안', '고유엔진_정책팩.json');
  const sync = (file = pack) => spawnSync(process.execPath, [path.join(AUTO, '설치.mjs'), '--고유엔진동기화'], { encoding: 'utf8',
    env: { ...process.env, SYNK_SOVEREIGN_MANIFEST_PATH: manifest, SYNK_SOVEREIGN_PACK_PATH: file } });
  const skipped = sync();
  assert.deepEqual([skipped.status, skipped.stdout, skipped.stderr], [0, '', '']);
  const p = { schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', rules: [{ engine: 'SYNK-Guard-1' }, { engine: 'SYNK-Taste-1' }] };
  const bytes = JSON.stringify(p, null, 2) + '\n';
  const m = { schema: 'synk-sovereign-manifest/v1', models: p.rules.map(r => ({ role: r.engine, artifact_sha256: sha(bytes) })) };
  write(pack, bytes);
  assert.equal(load(), null);
  write(manifest, JSON.stringify(m));
  const { payload, models, rules } = load();
  assert.deepEqual([Buffer.isBuffer(payload), models, rules], [true, 2, 2]);
  assert.deepEqual(JSON.parse(payload), { schema: 'synk-sovereign-sync/v1', packB64: Buffer.from(bytes).toString('base64'),
    manifestB64: fs.readFileSync(manifest).toString('base64') });
  const link = path.join(home, 'linked');
  fs.symlinkSync(path.dirname(pack), link, 'junction');
  assert.throws(() => load({ SYNK_SOVEREIGN_PACK_PATH: path.join(link, path.basename(pack)) }), { code: 'SYMLINK_REJECTED' });
  const linked = sync(path.join(link, path.basename(pack)));
  assert.deepEqual([linked.status, linked.stdout, linked.stderr.trim()], [1, '', 'SYMLINK_REJECTED']);
  write(manifest, JSON.stringify({ ...m, models: [m.models[0], { ...m.models[1], artifact_sha256: '0'.repeat(64) }] }));
  assert.throws(() => load(), /HASH_MISMATCH/);
  for (const extra of [m.models[0], { role: '' }, { role: 'SYNK-Fluency-1' }]) {
    write(manifest, JSON.stringify({ ...m, models: [...m.models, { ...extra, artifact_sha256: sha(bytes) }] }));
    assert.throws(load, /INVALID_SOVEREIGN_SCHEMA/);
  }
  write(manifest, JSON.stringify({ ...m, extra: 가짜키('test') }));
  assert.throws(() => load(), /SOVEREIGN_SECRET/);
  write(manifest, JSON.stringify(m));
  write(pack, JSON.stringify({ ...p, extra: 가짜키('test') }));
  assert.throws(() => load(), /SOVEREIGN_SECRET/);
  const secret = sync();
  assert.deepEqual([secret.status, secret.stdout, secret.stderr.trim()], [1, '', 'SOVEREIGN_SECRET']);
  write(pack, JSON.stringify({ ...p, rules: [] }));
  assert.throws(() => load(), /INVALID_SOVEREIGN_SCHEMA/);
  write(pack, JSON.stringify({ ...p, mode: 'REHEARSAL' }));
  assert.throws(() => load(), /INVALID_SOVEREIGN_SCHEMA/);
  for (const bad of mismatchedSovereignFiles()) {
    write(pack, bad.pack);
    write(manifest, bad.manifest);
    assert.throws(load, /INVALID_SOVEREIGN_SCHEMA/);
  }
  write(pack, Buffer.alloc(2 * 1024 * 1024 + 1));
  assert.throws(() => load(), /TOO_LARGE/);
});

async function sovereignInstaller(t) {
  const { scriptWithVars, sovereignSyncPayload } = await imp('설치.mjs');
  const d = tmp(t, 'sovereign-install');
  const root = path.join(d, 'server');
  const dir = path.join(root, 'sovereign');
  const pack = '고유엔진_정책팩.json', manifest = '고유엔진_매니페스트.json';
  const src = path.join(d, 'SYNK_보안');
  // 시험 폴더에는 root 권한 없이 디렉터리만 만든다. 실제 셸 함수와 Node 검증, 쓰기, 교체를 실행한다.
  const run = payload => 셸(d, scriptWithVars(`
ROOT='${길(root)}'
OPT='${길(d)}'
SOVEREIGN_USER=synk-auto-sovereign
install() { mkdir -p "\${!#}"; }
${셸함수('ensure_sovereign_dir')}
${셸함수('install_sovereign')}
install_sovereign`, { SYNK_SOVEREIGN_B64: payload }).toString());
  return { dir, src, pack, manifest, run, load: () => sovereignSyncPayload({ home: d, env: {} }) };
}

test('install_sovereign은 네 엔진이 모두 강등되면 빈 ACTIVE 팩을 설치해 기존 규칙을 즉시 비활성화한다',
  { skip: !gitBash() && 'bash 없음' }, async t => {
    const { dir, src, pack, manifest, run, load } = await sovereignInstaller(t);
    const { rehearseMultiEngine, publishSovereignArtifacts, evaluateSovereignPack } = await import('../tools/결정론리허설.mjs');
    const paths = { packPath: path.join(src, pack), manifestPath: path.join(src, manifest) };
    const samples = [
      { task: 'taste.goreusim.image', choices: ['photo', 'illustration'] },
      { task: 'fluency.locale_prefilter.verdict', features: { lang: 'mn' }, choices: ['all_pass', 'needs_review'] },
      { task: 'guard.comprehension.preflight', features: { enforce: true }, choices: ['pass', 'filtered'] },
      { task: 'motif.tip_triage.verdict', features: { category: 'design' }, choices: ['draft', 'record', 'reject'] },
    ];
    const install = demote => {
      const rows = samples.flatMap(sample => Array.from({ length: 100 }, (_, i) =>
        ({ ...sample, epoch: i + 1, label: sample.choices[demote && i === 99 ? 1 : 0] })));
      const result = rehearseMultiEngine(rows);
      assert.deepEqual(result.canary.map(r => r.outcome), Array(4).fill(demote ? 'DISAGREEMENT' : 'GRADUATED'));
      const published = publishSovereignArtifacts(result, paths);
      assert.equal(published.published, true);
      const payload = load();
      assert.deepEqual([payload.models, payload.rules], demote ? [0, 0] : [4, 4]);
      const child = run(payload.payload);
      assert.equal(child.status, 0, child.stderr);
      const serverPack = JSON.parse(읽(path.join(dir, pack)));
      assert.deepEqual(serverPack, published.pack);
      assert.deepEqual(JSON.parse(읽(path.join(dir, manifest))), published.manifest);
      return serverPack;
    };
    const requests = samples.map(({ task, features, choices }) => ({ state: { task, ...features },
      questions: { q: { type: 'choice', criteria: Object.fromEntries(choices.map(c => [c, c])) } } }));
    const active = install(false);
    for (const req of requests) assert.ok(evaluateSovereignPack(active, req));
    const disabled = install(true);
    assert.deepEqual([disabled.mode, disabled.rules, JSON.parse(읽(path.join(dir, manifest))).models], ['ACTIVE', [], []]);
    for (const req of requests) assert.equal(evaluateSovereignPack(disabled, req), null);
  });

test('install_sovereign은 Bash로 검증한 팩을 먼저 교체하고 잘못된 해시와 링크는 두 파일 모두 보존한다',
  { skip: !gitBash() && 'bash 없음' }, async t => {
    const { dir, src, pack, manifest, run, load } = await sovereignInstaller(t);
    const make = n => {
      const engine = 'SYNK-Guard-1';
      const bytes = JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', rules: [{ engine, label: n }] });
      write(path.join(src, pack), bytes);
      write(path.join(src, manifest), JSON.stringify({ schema: 'synk-sovereign-manifest/v1', models: [{ role: engine, artifact_sha256: sha(bytes) }] }));
      return load().payload;
    };
    const first = make(1);
    const ok = run(first);
    assert.equal(ok.status, 0, ok.stderr);
    const installed = () => [pack, manifest].map(name => 읽(path.join(dir, name)));
    const before = installed();
    assert.deepEqual(before, [pack, manifest].map(name => 읽(path.join(src, name))));
    const second = make(2);
    for (const bad of mismatchedSovereignFiles()) {
      const payload = { schema: 'synk-sovereign-sync/v1', packB64: Buffer.from(bad.pack).toString('base64'),
        manifestB64: Buffer.from(bad.manifest).toString('base64') };
      const rejected = run(JSON.stringify(payload));
      assert.notEqual(rejected.status, 0);
      assert.match(rejected.stderr, /SOVEREIGN_INSTALL_FAILED/);
      assert.deepEqual(installed(), before);
    }
    for (const bad of [{ ...JSON.parse(second), manifestB64: JSON.parse(first).manifestB64 },
      { ...JSON.parse(second), schema: 'wrong' }, { ...JSON.parse(second), packB64: '%%%' }]) {
      assert.notEqual(run(JSON.stringify(bad)).status, 0);
      assert.deepEqual(installed(), before);
    }
    const dst = path.join(dir, manifest);
    fs.renameSync(dst, dst + '.old');
    fs.symlinkSync(src, dst, 'junction');
    assert.notEqual(run(second).status, 0);
    assert.equal(읽(path.join(dir, pack)), before[0]);
    fs.unlinkSync(dst);
    fs.renameSync(dst + '.old', dst);
    const updated = run(second);
    assert.equal(updated.status, 0, updated.stderr);
    assert.deepEqual(installed(), [pack, manifest].map(name => 읽(path.join(src, name))));
    assert.deepEqual(fs.readdirSync(dir).sort(), [pack, manifest].sort());
    assert.match(셸함수('install_sovereign'), /publish\(packFile, packBytes\);\s+publish\(manifestFile, manifestBytes\);/);
  });

test('서버준비는 저장소 없이도 acorn을 고정 버전으로 복구하고 실제 파싱 실패를 막는다', { skip: !gitBash() && 'bash 없음' }, t => {
  const version = JSON.parse(읽(path.join(REPO, 'package.json'))).devDependencies.acorn;
  assert.equal(version, JSON.parse(읽(path.join(REPO, 'package-lock.json'))).packages['node_modules/acorn'].version);
  assert.match(셸함수('ensure_tools'), /ensure_acorn "\$\{npm\[@\]\}"/);
  const d = tmp(t, 'acorn');
  const entry = path.join(d, 'cli/node_modules/acorn/index.js');
  const check = broken => 셸(d, `
    OPT='${길(d)}'
    ${셸함수('acorn_ready')}
    ${셸함수('ensure_acorn')}
    fake_npm() {
      echo "$*" >> "$OPT/requests"
      if [ -f "$OPT/cli/node_modules/acorn/package.json" ]; then return 0; fi
      mkdir -p "$OPT/cli/node_modules/acorn"
      echo '{"version":"${version}"}' > "$OPT/cli/node_modules/acorn/package.json"
      echo 'module.exports = {version:"${version}", parse() { ${broken ? 'throw Error()' : ''} }}' > "$OPT/cli/node_modules/acorn/index.js"
    }
    ensure_acorn fake_npm
  `);
  for (const expected of [1, 1, 2]) {
    if (expected === 2) write(entry, 'module.exports = { version: "0.0.0", parse() {} }');
    const r = check(false);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(읽(path.join(d, 'requests')).trim().split(/\r?\n/),
      Array(expected).fill(`install --ignore-scripts --save-exact acorn@${version}`));
  }
  fs.unlinkSync(entry);
  const repaired = check(false);
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.ok(fs.existsSync(entry));
  write(entry, 'throw Error()');
  const r = check(true);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /모듈 분석 실패/);
  assert.equal(읽(entry), 'throw Error()');
  assert.deepEqual(fs.readdirSync(path.join(d, 'cli')), ['node_modules']);
});

test('서버준비.sh rsi-snapshots: ACL 없이 순수 POSIX 공유 칸(2750 $AGENT $SHARED) 하나만 열고, rsi-health 단위만 그 칸에 쓴다', () => {
  const 글 = 셸함수('ensure_dirs');
  assert.ok(글, 'ensure_dirs 함수가 있다');
  const 줄들 = 글.split('\n');
  const 공유줄 = 'd $ROOT/data/rsi-snapshots 2750 $AGENT $SHARED -';
  const i원본 = 줄들.indexOf('d $ROOT/data/rsi 0750 $AGENT $AGENT -'), i공유 = 줄들.indexOf(공유줄);
  assert.ok(i원본 >= 0, '원본 data/rsi는 0750 $AGENT 그대로다');
  assert.ok(i공유 >= 0, '공유 칸 줄이 있다');
  assert.equal(i공유, i원본 + 1, '공유 칸은 data/rsi 바로 아래에 만든다');
  assert.equal(줄들.filter((x) => x.includes('rsi-snapshots')).length, 1, '공유 칸 지시는 한 줄뿐이다');
  // tmpfiles의 a/a+/A/A+ (POSIX ACL) 지시문이 서버 준비 전체에 하나도 없다
  assert.deepEqual(준비글().split('\n').filter((x) => /^\s*[aA]\+?\s/.test(x)), [], 'POSIX ACL 지시문을 쓰지 않는다');
  // 다른 칸은 공유 그룹에 열리지 않는다
  for (const 칸 of ['data/rsi ', 'exports/mail-sweep ']) {
    const 줄 = 줄들.find((x) => x.startsWith(`d $ROOT/${칸}`));
    assert.ok(줄, 칸);
    assert.equal(/\$SHARED/.test(줄), false, `${칸.trim()}은 공유 그룹에 열지 않는다`);
  }
  const 단위 = (n) => 읽(path.join(AUTO, 'systemd', `${n}.service`));
  const 쓰기줄 = (n) => 단위(n).split('\n').filter((x) => x.startsWith('ReadWritePaths=')).flatMap((x) => x.slice('ReadWritePaths='.length).split(' '));
  // A1 · GA4: 목록.json의 모든 단위를 전수로 본다. rsi-health만 공유 칸에 쓰고, 같은 synk-auto-agent 계정 단위(tip-judge · origin-* · path-refresh …)를 포함한 나머지는 모두 쓰지 않는다
  const 단위들 = JSON.parse(읽(path.join(AUTO, '목록.json'))).units;
  assert.ok(단위들.some((u) => u.id === 'rsi-health'), 'rsi-health 단위가 목록에 있다');
  for (const id of ['tip-judge', 'origin-plan', 'origin-chief', 'origin-build', 'path-refresh', 'origin-autonomy']) assert.ok(단위들.some((u) => u.id === id), `${id}도 전수 검사에 든다`);
  for (const u of 단위들) {
    const 있음 = 쓰기줄(u.unit).includes('/srv/synk-auto/data/rsi-snapshots');
    if (u.id === 'rsi-health') assert.equal(있음, true, 'rsi-health가 공유 칸에 쓴다');
    else assert.equal(있음, false, `${u.id}은 공유 칸에 쓰지 않는다`);
  }
});

test('회귀 GC1 · CC1 · CB5 · GC2: 서버 준비는 폴더를 먼저 만들고 bubblewrap을 깔며, 받기 사용자는 exports 그룹에만 든다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const s = 준비글(), d = tmp(t, 'prep');
  assert.match(s, /ensure_users; ensure_dirs; ensure_swap; ensure_packages; ensure_node; ensure_tools; ensure_dirs;/);
  assert.match(셸함수('ensure_node'), /install -d -o root -g root -m 0755 "\$OPT\/bin"\n\s+local b; for b in node npm npx; do ln -sfn/);
  assert.match(셸함수('ensure_packages'), /for c in git ffmpeg curl xz bwrap;[\s\S]*bubblewrap/);
  // CB5: 빈 자리표를 실제로 만들고, 있던 것은 덮지 않는다
  const 줄 = /^  \[ -s "\$SECRETS\/mail-accounts\.json" \] \|\| .*$/m.exec(셸함수('ensure_dirs'))[0];
  const sec = path.join(d, 'secrets'), 자리 = path.join(sec, 'mail-accounts.json');
  fs.mkdirSync(sec);
  assert.equal(셸(d, `SECRETS='${길(sec)}'\n${줄}`).status, 0);
  assert.deepEqual(JSON.parse(읽(자리)), { schema: 'synk-auto-mail-accounts/v1', accounts: [] });
  fs.writeFileSync(자리, '{"있던":1}');
  셸(d, `SECRETS='${길(sec)}'\n${줄}`);
  assert.equal(읽(자리), '{"있던":1}');
  // 받기 사용자
  const u = 셸함수('ensure_pull_user');
  assert.match(u, /useradd --system --user-group --home-dir \/var\/lib\/synk-auto-pull --create-home --shell \/bin\/sh synk-auto-pull/);
  assert.match(u, /-G "\$EXPORT_GROUP" "\$PULL_USER"/);
  assert.doesNotMatch(u, /SHARED|sudo"|docker/);
  // GC2 · GE1: 강제 명령은 root 소유의 고정 프로그램이고, 열쇠 파일과 그 위 폴더는 받기 사용자가 고칠 수 없다
  assert.match(u, /install -d -o root -g root -m 0755 "\$PULL_HOME"/);
  const 홈 = path.join(d, 'pull');
  write(path.join(홈, '.ssh', 'authorized_keys2'), 'x');
  const 심 = 셸(d, `PULL_HOME='${길(홈)}'\nPULL_USER=p\nSYNK_PULL_PUBKEY_B64='${Buffer.from(`ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull`).toString('base64')}'\nensure_pull_user() { :; }\ninstall() { echo "install $*"; }\nchown() { echo "chown $1"; }\nchmod() { echo "chmod $1"; }\n${셸함수('pull_key_text')}\n${셸함수('install_pull_key')}\ninstall_pull_key`);
  assert.equal(심.status, 0, 심.stderr);
  assert.equal(읽(path.join(홈, '.ssh', 'authorized_keys')), `restrict,command="/usr/bin/python3 -I /opt/synk-auto/app/tools/자동화서버/bin/내보내기읽기.py" ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull\n`);
  assert.deepEqual(fs.readdirSync(path.join(홈, '.ssh')), ['authorized_keys']);
  assert.match(심.stdout, /install -d -o root -g root -m 0755 \S+\/\.ssh\nchown root:root\nchmod 0644/);
  assert.match(셸함수('status_all'), /"\$PULL_USER"[\s\S]*authorized_keys/);
  assert.match(s, /^  install-pull-key\) install_lock; install_pull_key ;;$/m);
  const 꼴 = (k) => 셸(d, `${셸함수('pull_key_text')}\npull_key_text '${Buffer.from(k).toString('base64')}'`);
  const 좋은 = `ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull`;
  const r = 꼴(좋은);
  assert.deepEqual([r.status, r.stdout], [0, 좋은], r.stderr);
  for (const k of [`command="sh" ${좋은}`, `${좋은}\n${좋은}`, 'ssh-rsa AAAA x', `ssh-ed25519 ${'A'.repeat(68)} a b`, `ssh-ed25519 ${'A'.repeat(68)} "x`]) assert.notEqual(꼴(k).status, 0, k);
});

test('회귀 GC5: --지금실행은 조건에 걸려 생략된 것을 성공으로 알리지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'run-now');
  write(path.join(d, 'units', 'synk-auto-health.service'), '');
  const 상태 = path.join(d, 'state', 'runs', 'health.json');
  const 해 = ({ 뒤 = 'new', cond = 'yes', res = 'success', st = '0', pid = '77', 저널 = '', 갱신 = false, rc = 0 }) => (write(상태, '{\n "lastRunAt": "옛때",\n "x": 1\n}\n'), 셸(d, `ROOT='${길(d)}'\nUNITS='${길(d)}/units'\nETC='${길(d)}/etc'\nSTARTED='${길(d)}/started'\nrm -f "$STARTED"
systemctl() { if [ "$1" = start ]; then : > "$STARTED"; ${갱신 ? `printf '{"lastRunAt": "새때"}' > "$ROOT/state/runs/health.json"; ` : ''}return ${rc}; fi; case "$4" in InvocationID) if [ -e "$STARTED" ]; then echo '${뒤}'; else echo old; fi ;; ConditionResult) echo ${cond} ;; Result) echo ${res} ;; ExecMainStatus) echo ${st} ;; ExecMainPID) echo ${pid} ;; esac; }
timeout() { shift; "$@"; }
journalctl() { printf '%s\\n' '${저널}'; }
${/^last_run_at\(\).*$/m.exec(준비글())[0]}
${셸함수('run_now')}
run_now health 60`));
  const 좋 = 해({});
  assert.equal(좋.status, 0, 좋.stderr + 좋.stdout);
  for (const [이름, o] of [['조건에 걸려 생략', { 뒤: 'old', cond: 'no' }], ['번호 그대로', { 뒤: 'old' }], ['번호 없음', { 뒤: '' }], ['실패', { res: 'exit-code', st: '1' }],
    ['저널이 조건 생략을 말함', { 저널: 'Condition check resulted in SYNK auto health being skipped.' }], ['새 systemd의 조건 생략 글', { 저널: 'SYNK auto health was skipped because of an unmet condition check (ConditionPathExists=!/etc/synk-auto/off).', 갱신: true }],
    ['시작 실패', { rc: 1, 갱신: true, 저널: 'Finished synk-auto-health.service' }], ['번호는 새로운데 실패', { res: 'exit-code', st: '1', 저널: 'Deactivated successfully' }]]) assert.equal(해(o).status, 1, 이름);
  // GE9 · CE4: 타이머가 꺼져 있어 단위가 곧바로 내려가 번호와 PID가 사라진 성공
  const 내려감 = { 뒤: '', cond: 'no', pid: '0' };
  for (const [이름, o] of [['저널 Finished', { 저널: 'Finished synk-auto-health.service - SYNK auto health.' }], ['저널 Deactivated', { 저널: 'synk-auto-health.service: Deactivated successfully.' }], ['상태 파일 갱신', { 갱신: true }]]) { const r = 해({ ...내려감, ...o }); assert.equal(r.status, 0, `${이름} ${r.stdout}${r.stderr}`); }
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GE10: 초기화가 덜 된 스왑 파일을 고쳐 켜고, 못 켜면 fstab에 적지 않고 멈춘다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 해 = ({ 켜짐 = false, 크기 = null, 표시 = '', 켜기 = 0 }) => {
    const d = tmp(t, 'swap'), f = path.join(d, 'swapfile'), 표 = write(path.join(d, 'fstab'), '# 표\n');
    if (크기 !== null) write(f, 'x');
    const 글 = 셸함수('ensure_swap').replaceAll('/usr/sbin/swapon', 'swapon').replaceAll('/etc/fstab', 길(표)).replaceAll('/swapfile', 길(f));
    const r = 셸(d, `swapon() { if [ "$1" = --show=NAME ]; then ${켜짐 ? `echo '${길(f)}'` : ':'}; else echo "swapon"; return ${켜기}; fi; }\nstat() { echo ${크기}; }\nblkid() { echo '${표시}'; }\nfallocate() { echo fallocate; : > "$3"; }\nmkswap() { echo mkswap >&2; }\nchown() { :; }\nchmod() { :; }\n${글}\nensure_swap`);
    return [r.status, [...(r.stdout + r.stderr).matchAll(/^(fallocate|swapon)$/gm)].map((x) => x[1]).join(' '), /swapfile none swap/.test(읽(표))];
  };
  assert.deepEqual(해({}), [0, 'fallocate swapon', true], '처음');
  assert.deepEqual(해({ 켜짐: true, 크기: 4294967296, 표시: 'swap' }), [0, '', true], '이미 켜짐');
  assert.deepEqual(해({ 크기: 1000, 표시: 'swap' }), [0, 'fallocate swapon', true], '작은 파일');
  assert.deepEqual(해({ 크기: 4294967296, 표시: 'swap' }), [0, 'swapon', true], '성한 파일');
  assert.deepEqual(해({ 크기: 4294967296, 표시: '', 켜기: 1 }), [1, 'swapon', false], '못 켜면 fstab에 적지 않고 멈춘다');
  // 크기는 맞지만 초기화되지 않은 파일은 mkswap을 다시 한다
  const 초기화 = ({ 표시 }) => {
    const d = tmp(t, 'mkswap'), f = write(path.join(d, 'swapfile'), 'x'), 자취 = path.join(d, 'mk');
    const 글 = 셸함수('ensure_swap').replaceAll('/usr/sbin/swapon', 'swapon').replaceAll('/etc/fstab', 길(write(path.join(d, 'fstab'), ''))).replaceAll('/swapfile', 길(f));
    assert.equal(셸(d, `swapon() { :; }\nstat() { echo 4294967296; }\nblkid() { echo '${표시}'; }\nmkswap() { : > '${길(자취)}'; }\nchown() { :; }\nchmod() { :; }\n${글}\nensure_swap`).status, 0);
    return fs.existsSync(자취);
  };
  assert.deepEqual([초기화({ 표시: '' }), 초기화({ 표시: 'ext4' }), 초기화({ 표시: 'swap' })], [true, true, false]);
});

test('r2 GE11: 타이머를 다시 켜다 하나라도 실패하면 켠 것을 멈추고 설치 중지 표시를 되살린다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 해 = (실패) => {
    const d = tmp(t, 'resume');
    write(path.join(d, 'off'), ''); write(path.join(d, 'off.install'), '');
    const r = 셸(d, `ETC='${길(d)}'\nSHARED=s\ntimers() { echo a.timer; echo b.timer; echo c.timer; }\nmark_off() { for f in "$@"; do : > "$ETC/$f"; done; }\nsystemctl() { case "$1" in is-enabled) return 0 ;; start) echo "start $2"; [ "$2" != '${실패}' ] ;; stop) shift; echo "stop $*" ;; esac; }\n${셸함수('resume_install')}\nresume_install`);
    return [r.status, r.stdout.trim().split('\n').filter((x) => /^(start|stop)/.test(x)), ['off', 'off.install'].map((f) => fs.existsSync(path.join(d, f)))];
  };
  assert.deepEqual(해('b.timer'), [1, ['start a.timer', 'start b.timer', 'stop a.timer b.timer'], [true, true]]);
  assert.deepEqual(해(''), [0, ['start a.timer', 'start b.timer', 'start c.timer'], [false, false]]);
});

// ---------- 일시정지(12-06 앱 · 서버 중복 정리) ----------

test('2차 GB3: 켜진 서버에 새로 깔린(일시정지를 풀어 되살아난) 타이머는 resume_install이 enable --now로 켜고, 꺼져 있던 서버는 그대로 둔다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  // install_units: 설치 직전 $UNITS에 없던 .timer · .path만 목록에 적는다(서비스 · 이미 있던 타이머는 적지 않는다)
  const d = tmp(t, 'newtimers');
  const 원본 = path.join(d, 'opt', 'app', 'tools', '자동화서버', 'systemd'), 단위 = path.join(d, 'units'), 목록 = path.join(d, 'new-timers');
  for (const n of ['synk-auto-a.service', 'synk-auto-a.timer', 'synk-auto-b.timer', 'synk-auto-c.path', 'synk-auto.slice']) write(path.join(원본, n), '[Unit]\n');
  write(path.join(단위, 'synk-auto-a.timer'), '[Unit]\n');
  const 설치 = 셸(d, `OPT='${길(path.join(d, 'opt'))}'\nUNITS='${길(단위)}'\nNEW_TIMERS='${길(목록)}'\nremove_stale_units() { :; }\ninstall() { cp "$7" "$8"; }\nsystemctl() { :; }\nsystemd-analyze() { :; }\n${셸함수('install_units')}\ninstall_units\ninstall_units`);
  assert.equal(설치.status, 0, 설치.stderr);
  assert.deepEqual(읽(목록).trim().split('\n'), ['synk-auto-b.timer', 'synk-auto-c.path'], '두 번 돌려도 한 번만 적는다');
  // resume_install: 켜진 서버면 enabled 타이머는 start, 새 타이머는 enable --now
  const 재개 = ({ 꺼짐 = false, 실패 = '' } = {}) => {
    const e = tmp(t, 'resume-new');
    write(path.join(e, 'off'), ''); write(path.join(e, 'off.install'), 꺼짐 ? 'was-off\n' : '');
    const nt = write(path.join(e, 'new-timers'), 'b.timer\nc.path\n');
    const r = 셸(e, `ETC='${길(e)}'\nNEW_TIMERS='${길(nt)}'\ntimers() { echo a.timer; echo b.timer; echo c.path; }\nmark_off() { for f in "$@"; do : > "$ETC/$f"; done; }\nsystemctl() { case "$1" in is-enabled) [ "$3" = a.timer ] ;; start) echo "start $2" ;; enable) echo "enable $2 $3"; [ "$3" != '${실패}' ] ;; stop) shift; echo "stop $*" ;; disable) shift; echo "disable $*" ;; esac; }\n${셸함수('resume_install')}\nresume_install`);
    return [r.status, r.stdout.trim().split('\n').filter((x) => /^(start|stop|enable|disable)/.test(x)), ['off', 'off.install', 'new-timers'].map((f) => fs.existsSync(path.join(e, f)))];
  };
  assert.deepEqual(재개(), [0, ['start a.timer', 'enable --now b.timer', 'enable --now c.path'], [false, false, false]]);
  assert.deepEqual(재개({ 꺼짐: true }), [0, [], [true, false, false]], '설치 전에 꺼져 있었으면 새 타이머도 켜지 않는다(--켜기가 모두 켠다)');
  assert.deepEqual(재개({ 실패: 'c.path' }), [1, ['start a.timer', 'enable --now b.timer', 'enable --now c.path', 'stop a.timer b.timer c.path', 'disable b.timer'], [true, true, true]],
    '새 타이머를 켜다 실패하면 켠 것을 멈추고 새로 enable한 것은 되돌리며 목록은 남긴다');
  // 실제 원본은 모두 LF
  assert.ok(!fs.readFileSync(path.join(AUTO, '서버준비.sh')).includes(13), '서버준비.sh는 LF');
});

// ---------- 전용 사용자와 스풀 이관 ----------

test('전용 사용자와 스풀 이관은 링크를 따르지 않고 생산자와 드레인이 공유한다', () => {
  const script = 읽(path.join(AUTO, '서버준비.sh'));
  for (const dir of ['', '/deferred', '/quarantine']) {
    assert.ok(script.includes('d $ROOT/data/ledger-spool-agent' + dir + ' 2770 $AGENT $SPOOL_GROUP -'));
    assert.ok(script.includes('d $ROOT/data/ledger-spool-mail' + dir + ' 2770 $MAIL $SPOOL_GROUP -'));
  }
  assert.match(script, /groupadd --system "\$SPOOL_GROUP"/);
  assert.match(script, /d \$ROOT\/sovereign 0755 \$SOVEREIGN_USER root -/);
  const migration = 셸함수('migrate_agent_spool');
  assert.match(migration, /not stat\.S_ISREG\(info\.st_mode\) or info\.st_nlink != 1 or info\.st_uid != os\.geteuid\(\)/);
  assert.match(migration, /os\.link\(file, target, follow_symlinks=False\)\s+except FileExistsError:/);
});

test('스풀 이관은 기존 파일과 링크를 보존하고 세 폴더의 일반 분할 파일만 한 번 옮긴다', { skip: !gitBash() }, t => {
  const dir = tmp(t, 'migrate');
  const src = path.join(dir, 'old', 'SYNK_보안', '원장스풀');
  const dst = path.join(dir, 'data', 'ledger-spool-agent');
  for (const sub of ['', 'deferred', 'quarantine']) {
    write(path.join(src, sub, 'seg-1-1.jsonl'), sub + 'record');
    fs.mkdirSync(path.join(dst, sub), { recursive: true });
  }
  write(path.join(src, 'seg-2-2.jsonl'), 'old');
  write(path.join(dst, 'seg-2-2.jsonl'), 'existing');
  write(path.join(src, 'other.jsonl'), 'other');
  fs.linkSync(path.join(src, 'other.jsonl'), path.join(src, 'seg-hard.jsonl'));
  const migrate = 셸함수('migrate_agent_spool');
  assert.doesNotMatch(migrate, /chmod 0660|chown -h/);
  assert.match(migrate, /runuser -u "\$AGENT" -g "\$SPOOL_GROUP" -- python3 -I -B -/);
  assert.match(migrate, /os\.O_NOFOLLOW \| os\.O_NONBLOCK/);
  assert.match(migrate, /os\.fchmod\(fd, 0o660\)/);
  if (process.platform !== 'win32') fs.symlinkSync(path.join(src, 'other.jsonl'), path.join(src, 'seg-link.jsonl'));
  const s = 셸(dir, `ROOT='${길(dir)}'
AGENT=synk-auto-agent
SPOOL_GROUP=synk-auto-spool
runuser() {
  echo "$2:$4"
  shift 5
  ${process.platform === 'win32' ? `shift
  python -I -B -X utf8 -c 'import sys, os
os.O_NOFOLLOW = os.O_NONBLOCK = 0
os.geteuid = os.getegid = lambda: 0
os.fchmod = lambda fd, mode: None
exec(sys.stdin.read())' "$4" "$5"` : '"$@"'}
}
${migrate.replace('/var/lib/$AGENT', '$ROOT/old')}
migrate_agent_spool
migrate_agent_spool`);
  assert.equal(s.status, 0, s.stderr);
  assert.deepEqual(s.stdout.trim().split(/\r?\n/), Array(2).fill('synk-auto-agent:synk-auto-spool'));
  for (const sub of ['', 'deferred', 'quarantine']) {
    const file = path.join(dst, sub, 'seg-1-1.jsonl');
    assert.equal(읽(file), sub + 'record');
    assert.ok(!fs.existsSync(path.join(src, sub, 'seg-1-1.jsonl')));
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o660);
  }
  assert.equal(읽(path.join(src, 'seg-2-2.jsonl')), 'old');
  assert.equal(읽(path.join(dst, 'seg-2-2.jsonl')), 'existing');
  assert.equal(읽(path.join(src, 'other.jsonl')), 'other');
  assert.equal(읽(path.join(src, 'seg-hard.jsonl')), 'other');
  assert.ok(!fs.existsSync(path.join(dst, 'seg-hard.jsonl')));
  assert.equal(fs.lstatSync(path.join(dst, 'seg-link.jsonl'), { throwIfNoEntry: false }), undefined);
});
