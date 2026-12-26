const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { pathToFileURL } = require('node:url');
const { 이번push새파일 } = require('./_git밖.js');

const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/wide-tests.yml'), 'utf8').replace(/\r\n/g, '\n');
const step = workflow.match(/      - name: install dependencies\n([\s\S]*?)(?=      # 형제 저장소)/)?.[1];
assert.ok(step, 'dependency install step must exist');
const script = step.match(/        run: \|\n([\s\S]*)/)[1].split('\n').map(line => line.slice(10)).join('\n');
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
const posix = p => process.platform === 'win32' ? p.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase()) : p;
const mediaInstaller = 'tools/ci-install-ffmpeg.sh';

test('syntax-check runs the shared media installer before the full safety suite and checks skipped tests', () => {
  const syntax = fs.readFileSync(path.join(__dirname, '../.github/workflows/syntax-check.yml'), 'utf8');
  const install = syntax.search(/^ +(?:run: )?bash tools\/ci-install-ffmpeg\.sh\s*$/m);
  const safety = syntax.search(/^ +node --test [^\n]* tests\/\*\.test\.js\b/m);
  const skipGuard = syntax.indexOf('node tools/conditional-qa/guard.cjs --skips');
  assert.ok(install >= 0 && install < safety && safety < skipGuard);
  assert.doesNotMatch(syntax, /^ +sudo apt-get (?:update|install)\b/m);
});

test('루트 회귀 검사 전에 원장과 미디어 실행 파일을 빌드하고 큰 자막 묶음도 검사한다', () => {
  const wide = workflow.split('\n  wide:\n')[1]?.split(/\n  [\w.-]+:/)[0] || '';
  const bundles = wide.match(/^        bundle: \[([^\]]+)\]$/m)?.[1].split(/\s*,\s*/);
  assert.ok(bundles?.includes('루트'));
  const steps = wide.split(/^      - /m);
  const run = steps.findIndex(step => step.startsWith('name: run tests '));
  assert.ok(run > 1 && steps[run].includes('tools/ci넓은시험.js "$BUNDLE"'));
  assert.match(steps[run], /^          BUNDLE: \$\{\{ matrix\.bundle \}\}$/m);
  assert.match(steps[run - 1].trimEnd(), /^name: [^\n]+\n        if: matrix\.bundle == '루트'\n        run: cargo build --locked --quiet --release --manifest-path tools\/Cargo\.toml --bin synk-cortex --bin synk-media-gate$/);
  assert.ok(steps[run].split('\n').includes("          SYNK_MEDIA_GATE_TEST_EXE: ${{ matrix.bundle == '루트' && format('{0}/SYNK-appsscript/tools/target/release/synk-media-gate', github.workspace) || '' }}"));
  assert.ok(steps[run].split('\n').includes("          SYNK_LARGE_MEDIA_TEST: ${{ matrix.bundle == '루트' && '1' || '0' }}"));
  const ledger = fs.readFileSync(path.join(__dirname, '고유엔진_4대포집_및_스크럽검증.test.mjs'), 'utf8');
  assert.ok(ledger.includes("['run', '--locked', '--quiet', '--release', '--manifest-path', 'tools/Cargo.toml', '--bin', 'synk-cortex', '--', ...args]"));
  // 7단계는 cargo run 대신 설치 도구를 호출한다. 선행 빌드와 같은 파일을 받아야 한다.
  const parity = fs.readFileSync(path.join(__dirname, 'cortex-stage7-ledger-parity.test.mjs'), 'utf8');
  assert.ok(parity.includes('process.env.SYNK_CORTEX_TEST_EXE || installer.build()'));
  assert.match(wide, /^        working-directory: SYNK-appsscript$/m);
  assert.ok(steps[run].split('\n').includes("          SYNK_CORTEX_TEST_EXE: ${{ matrix.bundle == '루트' && format('{0}/SYNK-appsscript/tools/target/release/synk-cortex', github.workspace) || '' }}"));
});

// 12-19 PULSE 굽기 전 시험이 시작 그림을 넣은 컷표를 검사하는데, 시험용 파이썬에 Pillow가 없어 멀쩡한 그림이 막혀 루트 묶음이 빨갰다.
test('루트 묶음의 시험용 파이썬에는 컷표 검사가 시작 그림을 풀 때 쓰는 Pillow가 있다', () => {
  const 설치 = workflow.split(/^      - /m).find(칸 => 칸.includes('SYNK_PYTHON=$venv_dir/bin/python')) || '';
  assert.match(설치, /^        if: matrix\.bundle == '루트'$/m);
  assert.match(설치, /^          pillow==[\d.]+(?: \\\n +--hash=sha256:[0-9a-f]{64})+$/m, '판과 해시를 함께 고정한다');
  assert.match(설치, /"\$venv_dir\/bin\/python" -I -c 'import [^'\n]*\bPIL\b[^'\n]*'/, '설치가 안 됐으면 시험 전에 멈춘다');
});

// 12-26 넓은 시험이 하루에 두 번 시험을 하나도 못 돌리고 깨졌다. GitHub은 if를 보기 전에 모든 묶음에서 uses의 꾸러미를 내려받는데, 루트만 쓰는
// actions/setup-go를 받다 연결이 멈췄다. 한 번은 Go를 쓰지도 않는 desktop 묶음이었다.
test('한 묶음만 쓰는 준비물은 uses로 적지 않는다: 쓰지도 않는 묶음까지 그것을 받다 깨진다', () => {
  const 쓰는것 = workflow.split(/^      - /m).map(칸 => ({ uses: 칸.match(/^(?:        )?uses: (\S+)/m)?.[1], 묶음만: /^        if: .*matrix\.bundle/m.test(칸) })).filter(칸 => 칸.uses);
  const 모두 = new Set(쓰는것.filter(칸 => !칸.묶음만).map(칸 => 칸.uses));
  assert.ok(모두.has('actions/checkout@v5'));
  assert.deepEqual(쓰는것.filter(칸 => 칸.묶음만 && !모두.has(칸.uses)).map(칸 => 칸.uses), []);
});

test('루트 묶음의 Go는 기계에 깔린 판을 쓰고, 없을 때만 깔린 Go로 같은 판을 세 번까지 받는다', t => {
  const 칸 = workflow.split(/^      - /m).find(칸 => 칸.startsWith('name: find Go for remote-ops-go tests')) || '';
  assert.match(칸, /^        if: matrix\.bundle == '루트'$/m);
  const 대본 = 칸.match(/        run: \|\n((?: {10}.*\n)+)/)[1].replace(/^ {10}/gm, '');
  for (const { 깔림, 실패, 부름, 끝 } of [{ 깔림: true, 실패: 0, 부름: 0, 끝: 0 }, { 깔림: false, 실패: 1, 부름: 2, 끝: 0 }, { 깔림: false, 실패: 9, 부름: 3, 끝: 1 }]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wide-go-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const 놓기 = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text, { mode: 0o755 }); };
    const 판 = "#!/bin/sh\necho 'go version go9.8.7 linux/amd64'\n", 깔린자리 = 'cache/go/9.8.7/x64', 받은자리 = 'got/go9.8.7';
    놓기('tools/remote-ops-go/go.mod', 'module x\n\ngo 9.8.7\n');
    놓기(깔림 ? 깔린자리 + '/bin/go' : 받은자리 + '/bin/go', 판);
    // 길에 있는 Go. 부를 때마다 받아 달라고 한 판을 적고, 정한 만큼 실패한 뒤 받은 자리를 알려 준다.
    놓기('bin/go', `#!/bin/sh\necho "$GOTOOLCHAIN $*" >> "$ROOT/calls"\nn=0; while read -r _; do n=$((n+1)); done < "$ROOT/calls"\n[ "$n" -gt ${실패} ] || exit 1\necho "$ROOT/${받은자리}"\n`);
    const r = spawnSync(bash, ['-e', '-c', 'export PATH="$ROOT/bin:$PATH"\n' + 대본], { cwd: root, encoding: 'utf8', windowsHide: true,
      env: { ...process.env, ROOT: posix(root), RUNNER_TOOL_CACHE: posix(path.join(root, 'cache')), GITHUB_PATH: posix(path.join(root, 'path')) } });
    assert.equal(r.status, 끝, r.stderr);
    const 읽기 = name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name), 'utf8').trim().split('\n') : [];
    assert.deepEqual(읽기('calls'), Array(부름).fill('go9.8.7 env GOROOT'));
    assert.deepEqual(읽기('path'), 끝 ? [] : [`${posix(root)}/${깔림 ? 깔린자리 : 받은자리}/bin`]);
  }
});

test('experiences runs inside Xvfb and other bundles use node directly, preserving the baseline argument', t => {
  const section = workflow.match(/      - name: run tests[^\n]*\n([\s\S]*?)(?=      - name: verify sparse)/)?.[1];
  const body = section?.match(/        run: \|\n([\s\S]*)/)?.[1].split('\n').map(line => line.slice(10)).join('\n');
  assert.ok(body);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wide-display-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tests'));
  const prefix = 'node() { printf "node"; printf " <%s>" "$@"; printf "\\n"; }\nxvfb-run() { printf "xvfb"; printf " <%s>" "$@"; printf "\\n"; }\n';
  const command = path.join(root, 'run.sh');
  fs.writeFileSync(command, prefix + body);
  for (const [bundle,baseline] of [['experiences',false],['experiences',true],['desktop',true],['tools',true]]) {
    if (baseline) fs.writeFileSync(path.join(root, 'tests/ci넓은시험_알려진실패.json'), '{}');
    const result = spawnSync(bash, [posix(command)], {
      cwd: root, encoding: 'utf8', windowsHide: true,
      env: { ...process.env, BUNDLE: bundle, PART: '2', PARTS: '3', RUNNER_TEMP: 'fixture-output' },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), (bundle === 'experiences'
      ? 'xvfb <--auto-servernum> <--server-args=-screen 0 1600x1000x24 -nolisten tcp> <node>'
      : 'node') + ' <tools/ci넓은시험.js> <' + bundle + '> <--몫> <2/3> <' + (baseline ? '--후보' : '--기준선') + '> <fixture-output/wide-baseline.json>');
  }
});

function run(t, { bundle = 'experiences', missing = [], updateExit = 0, updateFailures = 0, timeoutFailures = 0, probeExit = 0,
  distribution = 'Ubuntu', codename = 'noble', architecture = 'amd64' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wide-deps-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin'), log = path.join(root, 'calls'), npmLog = path.join(root, 'npm-calls');
  fs.mkdirSync(bin); for (const folder of ['synk-account', 'solo-backup', 'solo-backup-rust/engine']) fs.mkdirSync(path.join(root, 'experiences', folder), { recursive: true });
  // experiences 묶음은 WORLD 새 길 시험이 부르는 엔진(packages/atlas)의 의존성도 그 폴더에서 깐다(11-13).
  fs.mkdirSync(path.join(root, 'packages', 'atlas'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tools', '공모최종조립'), { recursive: true });
  const installer = fs.readFileSync(path.join(__dirname, '..', mediaInstaller), 'utf8').replace(/\r\n/g, '\n');
  fs.writeFileSync(path.join(root, mediaInstaller), installer);
  const executable = (name, text) => fs.writeFileSync(path.join(bin, name), '#!/bin/sh\n' + text, { mode: 0o755 });
  executable('lsb_release', `case "$1" in -is) echo '${distribution}' ;; -cs) echo '${codename}' ;; *) exit 1 ;; esac\n`);
  executable('dpkg', `[ "$1" = --print-architecture ] || exit 1\nprintf '%s\\n' '${architecture}'\n`);
  executable('timeout', `printf '%s\\n' "timeout $*" >> "$CALLS"
n=0; if [ -f "$TIMEOUT_COUNT" ]; then read -r n < "$TIMEOUT_COUNT"; fi
n=$((n+1)); printf '%s\\n' "$n" > "$TIMEOUT_COUNT"
if [ "$n" -le "$TIMEOUT_FAILURES" ]; then exit 124; fi
shift; shift; exec "$@"
`);
  for (const name of ['ffmpeg', 'ffprobe']) if (!missing.includes(name)) {
    executable(name, `printf '%s\\n' '${name} version' >> "$CALLS"\nexit ${name === 'ffprobe' ? probeExit : 0}\n`);
  }
  executable('sudo', `printf '%s\\n' "$*" >> "$CALLS"
case "$*" in
  *update*)
    n=0; if [ -f "$UPDATE_COUNT" ]; then read -r n < "$UPDATE_COUNT"; fi
    n=$((n+1)); printf '%s\\n' "$n" > "$UPDATE_COUNT"
    if [ "$n" -le "$UPDATE_FAILURES" ]; then exit 23; fi
    exit "$UPDATE_EXIT";;
  *install*)
    for name in ffmpeg ffprobe; do
      printf '#!/bin/sh\\nprintf "%%s\\n" "%s version" >> "$CALLS"\\nexit 0\\n' "$name" > "$FIXTURE_BIN/$name"
      /bin/chmod +x "$FIXTURE_BIN/$name"
    done;;
  *) exit 99;;
esac
`);
  // npm only records the current directory and arguments. Keep the APT retry processes separate.
  const setup = 'export PATH="$FIXTURE_BIN"\nbash() { /bin/bash "$@"; }\nnpm() { printf "%s|%s\\n" "$PWD" "$*" >> "$NPM_CALLS"; }\n';
  const result = spawnSync(bash, ['-e', '-c', setup + script], {
    // This watchdog bounds the entire fixture, including Git Bash process startup on a busy Windows host.
    cwd: root, encoding: 'utf8', timeout: process.platform === 'win32' ? 60000 : 10000, windowsHide: true,
    env: { ...process.env, PATH: posix(bin), RUNNER_TEMP: posix(root), BUNDLE: bundle, CALLS: posix(log), NPM_CALLS: posix(npmLog), FIXTURE_BIN: posix(bin), UPDATE_EXIT: String(updateExit), UPDATE_FAILURES: String(updateFailures), UPDATE_COUNT: posix(path.join(root,'update-count')), TIMEOUT_FAILURES: String(timeoutFailures), TIMEOUT_COUNT: posix(path.join(root,'timeout-count')) },
  });
  assert.equal(result.error, undefined, result.error?.message);
  const sources = path.join(root, 'synk-media-ubuntu.list');
  // npm을 부른 폴더를 저장소 뿌리에서 본 자리('' = 뿌리)로 남긴다.
  const npm = fs.existsSync(npmLog) ? fs.readFileSync(npmLog, 'utf8').trim().split('\n').map(line => line.split('|')[0].replace(/^.*?\/synk-wide-deps-[^/]*/, '')) : [];
  return { ...result, npm, sources: fs.existsSync(sources) ? fs.readFileSync(sources, 'utf8') : null, calls: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [] };
}

// 11-16 tools 묶음의 WORLD 공개 준비 시험이 플랫폼 원천을 묶다가 계정 폴더의 @supabase/supabase-js를 못 찾아 wide (tools)가 빨갰다.
test('the tools bundle installs the pinned renderer and account dependencies', t => {
  const r = run(t, { bundle: 'tools' }); assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.npm, ['', '/tools/공모최종조립', '/experiences/synk-account']);
  assert.deepEqual(r.calls, [], 'the tools bundle does not need ffmpeg');
  const experiences = run(t); assert.equal(experiences.status, 0, experiences.stderr);
  assert.deepEqual(experiences.npm, ['', '/experiences/synk-account', '/experiences/solo-backup', '/experiences/solo-backup-rust/engine', '/packages/atlas']);
  const setup = workflow.match(/      - uses: actions\/setup-node@v5\n([\s\S]*?)(?=      - name:)/)?.[1];
  assert.match(setup, /\(matrix\.bundle == 'experiences' \|\| matrix\.bundle == 'tools'\) && 'experiences\/synk-account\/package-lock\.json'/);
});

test('wide dependency setup has a bounded step and avoids apt when both tools work', t => {
  const limit = Number(step.match(/timeout-minutes: (\d+)/)?.[1]);
  assert.ok(limit > 0 && limit <= 10, 'dependency setup must finish within ten minutes');
  const r = run(t); assert.equal(r.status, 0, r.stderr);
  assert.equal(r.sources, null, 'preinstalled tools must not prepare any APT source');
  assert.deepEqual(r.calls, ['ffmpeg version', 'ffprobe version']);
});

test('missing tools use only signed official Ubuntu pockets for every APT process, bypassing the slow runner mirrorlist', t => {
  const r = run(t, { missing: ['ffmpeg'], updateFailures: 1 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.sources.trim().split('\n'), [
    'deb [signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] https://archive.ubuntu.com/ubuntu noble main restricted universe multiverse',
    'deb [signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] https://archive.ubuntu.com/ubuntu noble-updates main restricted universe multiverse',
    'deb [signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] https://security.ubuntu.com/ubuntu noble-security main restricted universe multiverse',
  ]);
  const apt = r.calls.filter(call => call.startsWith('apt-get '));
  assert.equal(apt.length, 3, 'both update attempts and installation use the same isolated source list');
  for (const call of apt) {
    assert.match(call, /Dir::Etc::sourcelist=\S+\/synk-media-ubuntu\.list/);
    assert.match(call, /Dir::Etc::sourceparts=-(?:\s|$)/);
    assert.match(call, /APT::Get::List-Cleanup=0\b/);
    assert.match(call, /Acquire::Languages=none(?:\s|$)/);
    assert.doesNotMatch(call, /allow-unauthenticated|AllowInsecure|trusted=yes/);
  }
  assert.match(apt[2], /--no-install-recommends\b/);
});

test('other self-hosted distributions and architectures use their configured repositories', async t => {
  for (const host of [{ distribution: 'Debian', codename: 'bookworm' }, { codename: 'jammy' }, { architecture: 'arm64' }]) {
    await t.test(host.distribution ?? host.codename ?? host.architecture, t => {
      const r = run(t, { ...host, missing: ['ffprobe'] });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.sources, null);
      const apt = r.calls.filter(call => call.startsWith('apt-get '));
      assert.equal(apt.length, 2);
      for (const call of apt) assert.doesNotMatch(call, /Dir::Etc::source|Acquire::Languages/);
      assert.match(apt[1], /--no-install-recommends\b/);
      assert.deepEqual(r.calls.slice(-2), ['ffmpeg version', 'ffprobe version']);
    });
  }
});

test('either missing media executable triggers bounded installation and verifies both tools', async t => {
  for (const name of ['ffmpeg', 'ffprobe']) await t.test(name, t => {
    const r = run(t, { missing: [name] }); assert.equal(r.status, 0, r.stderr);
    assert.equal(r.calls.filter(x => x.startsWith('apt-get ')).length, 2);
    for (const call of r.calls.filter(x=>x.startsWith('apt-get '))) {
      for (const kind of ['http', 'https']) {
        const seconds = Number(call.match(new RegExp(`Acquire::${kind}::Timeout=(\\d+)`))?.[1]);
        assert.ok(seconds > 0 && seconds <= 60, call);
      }
      assert.match(call, /Acquire::Retries=[1-3]\b/);
      assert.match(call, /Acquire::ForceIPv4=true/);
    }
    assert.equal(r.calls.filter(x=>/^timeout --kill-after=5s (90|120)s sudo apt-get /.test(x)).length,2,r.stderr+'\n'+r.calls.join('\n'));
    assert.deepEqual(r.calls.slice(-2), ['ffmpeg version', 'ffprobe version']);
  });
});

test('apt failure stops setup without continuing to installation or tests', t => {
  const r = run(t, { missing: ['ffprobe'], updateExit: 23 });
  assert.equal(r.status, 23, r.stderr);
  assert.equal(r.calls.filter(x=>x.startsWith('apt-get ')).length,2);
  assert.ok(r.calls.every(x=>x.includes('update')));
});

test('a failed update retries in a new process and then continues to tool validation', t => {
  const r=run(t,{missing:['ffprobe'],updateFailures:1});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.calls.filter(x=>x.startsWith('apt-get ')&&x.includes('update')).length,2);
  assert.deepEqual(r.calls.slice(-2),['ffmpeg version','ffprobe version']);
});

test('a timed-out process is retried without treating timeout as success', t => {
  const r=run(t,{missing:['ffprobe'],timeoutFailures:1});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.calls.filter(x=>x.startsWith('timeout ')).length,3);
  assert.deepEqual(r.calls.slice(-2),['ffmpeg version','ffprobe version']);
  const exhausted = run(t, { missing: ['ffprobe'], timeoutFailures: 2 });
  assert.equal(exhausted.status, 124, exhausted.stderr);
  assert.equal(exhausted.calls.length, 2);
  assert.ok(exhausted.calls.every(call => call.startsWith('timeout ') && /\bupdate\b/.test(call)));
});

test('an installed but unusable ffprobe still fails setup', t => {
  const r = run(t, { probeExit: 7 });
  assert.equal(r.status, 7, r.stderr);
  assert.deepEqual(r.calls, ['ffmpeg version', 'ffprobe version']);
});

test('wide preparation retains deterministic installs, minimal checkout credentials and every test bundle', () => {
  const checkouts = [...workflow.matchAll(/(?:      - uses:|        uses:) actions\/checkout@v5\n([\s\S]*?)(?=      - |      # 형제 저장소|$)/g)];
  assert.equal(checkouts.length, 2);
  for (const checkout of checkouts) assert.match(checkout[1], /persist-credentials: false/);
  const setup = workflow.match(/      - uses: actions\/setup-node@v5\n([\s\S]*?)(?=      - name:)/)?.[1];
  assert.match(setup, /cache: npm/);
  for (const input of ['SYNK-appsscript/package-lock.json', 'desktop/package-lock.json', 'experiences/synk-account/package-lock.json', 'experiences/solo-backup/package-lock.json', '영상/package-lock.json', 'SYNK-talk/package-lock.json', '.github/workflows/wide-tests.yml']) assert.ok(setup.includes(input), input);
  assert.doesNotMatch(setup, /cache-dependency-path:.*node_modules/);
  assert.match(workflow, /matrix:\s+bundle: \[experiences, 루트, desktop, 회사, tools\]/);
  // 함께 도는 수는 묶음 수보다 적지 않되, 계정에 주어진 20칸 가운데 문지기와 홈페이지 배포의 몫을 남긴다(docs/_ops/관문_자동화.md의 「검사 대기열」)
  const 함께 = Number(workflow.match(/^      max-parallel: (\d+)$/m)[1]);
  assert.ok(함께 >= 5 && 함께 <= 6, String(함께));
  assert.match(workflow, /fail-fast: false/);
  assert.match(workflow, /NODE_OPTIONS: --require .*\/tools\/ci읽기기록\.cjs/);
  const guard = workflow.match(/      - name: verify sparse inputs were not skipped\n([\s\S]*?)(?=      - name:)/)?.[1];
  assert.match(guard, /success\(\) \|\| failure\(\)/);
  assert.match(guard, /ci읽기대조\.cjs --sparse-only --trace/);
  assert.doesNotMatch(guard, /continue-on-error/);
});

// 11-08 experiences/solo-backup이 tar-stream을 더했는데 이 단계에 설치가 없어 그 폴더 시험이 파일째 죽어 wide (experiences)가 빨갰다.
function checkExperienceInstalls(root, newFiles) {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', 'experiences/*/package.json', 'experiences/*/package-lock.json'], {
    cwd: root, encoding: 'utf8',
  }).split('\0');
  const files = new Set([...tracked, ...newFiles]);
  for (const manifest of files) {
    if (!/^experiences\/[^/]+\/package\.json$/.test(manifest)) continue;
    const file = path.join(root, manifest);
    if (!fs.existsSync(file)) continue;
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Object.keys(pkg.dependencies || {}).length) continue;
    const folder = path.posix.dirname(manifest);
    assert.ok(script.includes(`(cd ${folder} && npm ci `), `wide-tests.yml install dependencies에 ${folder}의 npm ci가 없다`);
    const lock = folder + '/package-lock.json';
    assert.ok(files.has(lock) && fs.existsSync(path.join(root, lock)), `CI 체크아웃에 ${lock}이 없으면 npm ci가 멈춘다`);
  }
}

test('every experiences folder with dependencies is installed for the experiences bundle', () => {
  checkExperienceInstalls(path.join(__dirname, '..'), 이번push새파일());
});

test('local prototypes stay outside CI while tracked and incoming manifests require an install and a lock', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wide-manifests-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: root });
  const account = 'experiences/synk-account';
  const prototype = 'experiences/local-prototype';
  fs.writeFileSync(path.join(root, '.gitignore'), prototype + '/\n');
  for (const folder of [account, prototype]) {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    fs.writeFileSync(path.join(root, folder, 'package.json'), JSON.stringify({ dependencies: { example: '1' } }));
    fs.writeFileSync(path.join(root, folder, 'package-lock.json'), '{}');
  }
  execFileSync('git', ['add', '--', account + '/package.json'], { cwd: root });
  assert.throws(() => checkExperienceInstalls(root, []), /synk-account\/package-lock\.json/);
  const incomingLock = [account + '/package-lock.json'];
  checkExperienceInstalls(root, incomingLock);
  assert.throws(() => checkExperienceInstalls(root, [...incomingLock, prototype + '/package.json']), /local-prototype의 npm ci/);
});

test('the wide main checkout fetches only the contents it checks out', () => {
  // 12-03 diet: without a blob filter every one of the five bundle jobs downloaded the media the sparse rules then left out.
  const main = workflow.match(/      - uses: actions\/checkout@v5\n        with:\n([\s\S]*?)(?=\n      [-#])/)?.[1];
  assert.ok(main);
  assert.doesNotMatch(main, /repository:/, 'the first checkout is this repository');
  assert.match(main, /\n {10}path: SYNK-appsscript\n/);
  assert.match(main, /\n {10}filter: blob:none\n/);
  assert.match(main, /^ {10}fetch-depth: 1\n/);
  assert.match(main, /\n {10}sparse-checkout-cone-mode: false\n/);
});

// 받던 연결이 멈추면 git은 스스로 놓지 않는다. 12-25부터 이틀에 넓은 시험이 세 번 40분씩, 기록 검사가 한 번 10분을 서 있다 「취소」로 끝났다.
test('저장소를 통째로 받는 검사 넷은 받을 목록을 한 번에 보내고, 5분 안에 못 받으면 남은 git을 치우고 한 번 더 받아 잇는다', async t => {
  const 한번에 = "        env: { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: http.postBuffer, GIT_CONFIG_VALUE_0: '33554432' }\n";
  const 대본들 = ['wide-tests', 'syntax-check', 'records-check', 'conditional-qa'].map(이름 => {
    const 글 = fs.readFileSync(path.join(__dirname, `../.github/workflows/${이름}.yml`), 'utf8').replace(/\r\n/g, '\n');
    const m = 글.match(/^      - uses: actions\/checkout@v5\n        with:\n(?: {10}.*\n)+((?: {8}\S.*\n)+)(?: {6}#.*\n)*      - name: fetch the files again after a stalled download\n((?: {8}.*\n)+)/m);
    assert.ok(m, 이름);
    assert.equal(m[1], `        id: files\n        continue-on-error: true\n        timeout-minutes: 5\n${한번에}`, 이름);
    assert.ok(m[2].startsWith(`        if: steps.files.outcome == 'failure'\n        timeout-minutes: 10\n${한번에}`), 이름);
    return m[2].match(/^        run: \|\n((?: {10}.+\n)+)/m)[1].replace(/^ {10}/gm, '');
  });
  const { 멈춘git치우기 } = require('../tools/문지기.js');
  assert.deepEqual([...new Set(대본들)], [`${멈춘git치우기}git checkout --force -B "$GITHUB_REF_NAME" "refs/remotes/origin/$GITHUB_REF_NAME"\n`], '문지기와 네 검사가 같은 글로 치운다');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-stalled-checkout-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const 원격 = path.join(root, 'remote'), 사본 = path.join(root, 'copy'), env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GITHUB_REF_NAME: 'work' };
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  for (const 곳 of [원격, 사본]) { fs.mkdirSync(곳); git(곳, 'init', '-q', '-b', 'work'); }
  for (const 값 of ['uploadpack.allowFilter', 'uploadpack.allowAnySHA1InWant']) git(원격, 'config', 값, 'true');
  fs.writeFileSync(path.join(원격, '받을것.txt'), '받았다\n');
  git(원격, 'add', '.');
  git(원격, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
  // actions/checkout이 하는 차례 그대로: 커밋만 먼저 받고, 펼치면서 파일의 내용을 받는다. 그 둘째 받기가 끊긴다.
  git(사본, 'remote', 'add', 'origin', pathToFileURL(원격).href);
  git(사본, 'fetch', '-q', '--no-tags', '--filter=blob:none', '--depth=1', 'origin', '+work:refs/remotes/origin/work');
  assert.throws(() => git(사본, '-c', 'remote.origin.uploadpack=false', 'checkout', '--force', '-B', 'work', 'refs/remotes/origin/work'), /promisor remote/);
  assert.equal(fs.existsSync(path.join(사본, '받을것.txt')), false);
  // 걸음의 한도에 끊긴 git은 죽지 않고 잠금을 쥔 채 남는다. 이 사본의 것만 치우고, 다른 곳에서 도는 git은 건드리지 않는다
  fs.writeFileSync(path.join(사본, '.git/index.lock'), '');
  const 도는것 = [사본, 원격].map(cwd => spawn('git', ['cat-file', '--batch'], { cwd, env, windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] })), 끝 = 도는것.map(c => once(c, 'exit'));
  await Promise.all(도는것.map(c => once(c, 'spawn')));
  const r = spawnSync(bash, ['-e', '-c', 대본들[0]], { cwd: 사본, env, encoding: 'utf8', windowsHide: true });
  for (const c of 도는것) { c.stdin.on('error', () => {}); c.stdin.end(); }
  assert.deepEqual((await Promise.all(끝)).map(([, 신호]) => 신호), [process.platform === 'linux' ? 'SIGKILL' : null, null]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(사본, '받을것.txt'), 'utf8').trim(), '받았다');
  assert.deepEqual([git(사본, 'symbolic-ref', 'HEAD'), git(사본, 'rev-parse', 'HEAD'), git(사본, 'status', '--porcelain')], ['refs/heads/work', git(원격, 'rev-parse', 'HEAD'), '']);
});

test('wide sparse checkout excludes only intended production PNGs and episode media and keeps source, tests and common inputs in the Git index', t => {
  const { 희소목록 } = require('../tools/ci읽기대조.cjs');
  const [patterns] = 희소목록(workflow);
  assert.ok(patterns?.length);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wide-checkout-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  // Marketing episode folders (LAB_ · synkbrief_ · yuhobuilds_ · PULSE_ · PATH_) leave out their pictures and sound, in any case and at any depth.
  const episodeMedia = ['docs/마케팅/LAB_퀴즈_20261101/컷/01.png', 'docs/마케팅/LAB_퀴즈_20261101/표지.JPG', 'docs/마케팅/LAB_x/deep/er/b.avif',
    'docs/마케팅/synkbrief_ep_20261001/게시/표지.jpeg', 'docs/마케팅/synkbrief_ep_20261001/c.M4A', 'docs/마케팅/yuhobuilds_세션공유_20261017/audio/bgm.Mp3',
    'docs/마케팅/PULSE_AI모델_캐스팅_20260930/명세서/img/a.webp', 'docs/마케팅/PATH_면접실_두편_20261013/voice/a.WAV'];
  const omitted = ['docs/캐릭터/nested/original.PNG', 'docs/홍보물/source.png', 'docs/라디오/nested/edit.png', ...episodeMedia];
  const kept = ['tests/check.test.cjs', 'tools/tool.cjs', 'docs/캐릭터/nested/source.cjs', 'docs/홍보물/source.json', 'docs/라디오/source.md',
    'docs/캐릭터/photo.jpg', 'docs/캐릭터/정본_4K/몽글_본체.png', 'docs/홍보물/계정별콘텐츠_20260909/input.png',
    'docs/홍보물/마케팅실행_20260909/브랜드킷/logo.png', 'docs/홍보물/브랜드소개_20260909/input.png',
    'docs/라디오/DJ장면_20261019/구운판/input.png', 'docs/라디오/무대/input.png', 'experiences/app/assets/image.png',
    'docs/마케팅/온라인마케팅지도/engagement/company/public/image.png',
    // What tests read inside an episode folder stays: the casting book's site pictures, the session episode's renders and every source file.
    'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/img/m01/wall.webp', 'docs/마케팅/PULSE_AI모델_캐스팅_20260930/roster-v2.json',
    'docs/마케팅/yuhobuilds_세션공유_20261017/remotion/out/full-a.wav', 'docs/마케팅/LAB_퀴즈은행/은행.json',
    'docs/마케팅/LAB_x/remotion/src/Main.tsx', 'docs/마케팅/PATH_면접실_두편_20261013/컷표.md',
    // Folders that are not episodes keep their media.
    'docs/마케팅/맞춤도구/voice/samples/a.wav', 'docs/마케팅/제작양식/a.png', 'docs/마케팅/현지화/a.png', 'docs/마케팅/SHIFT_과정1편_20260921/audio/a.wav',
    'docs/마케팅/LAB표현소개_20260901/a.png', 'docs/마케팅/yuhobuilds-ep01-rebuild-20260927/a.png', 'docs/마케팅/a.png'];
  for (const file of [...omitted, ...kept]) { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), 'fixture'); }
  const git = (args, input) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', input, windowsHide: true });
    assert.equal(r.status, 0, r.stderr); return r.stdout;
  };
  git(['init', '-q']); git(['add', '.']);
  git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
  git(['sparse-checkout', 'set', '--no-cone', '--stdin'], patterns.join('\n') + '\n');
  for (const file of omitted) assert.equal(fs.existsSync(path.join(root, file)), false, file);
  for (const file of kept) assert.equal(fs.existsSync(path.join(root, file)), true, file);
  assert.equal(git(['ls-files', '-z']).split('\0').filter(Boolean).length, omitted.length + kept.length, 'checkout narrowing never deletes source or changes the tracked test denominator');
});

// 12-24 오래 걸리는 묶음을 나눠 함께 돈다. 돌릴 몫(matrix와 exclude)과 나눈 수(PARTS)가 어긋나면 어느 몫의 시험은 조용히 한 번도 돌지 않는다.
test('넓은 시험은 묶음마다 나눈 수만큼의 몫이 빠짐없이 한 번씩 돈다', () => {
  const 묶음들 = workflow.match(/^        bundle: \[([^\]]+)\]$/m)[1].split(/\s*,\s*/);
  const 몫들 = workflow.match(/^        part: \[([^\]]+)\]$/m)[1].split(/\s*,\s*/).map(Number);
  const 뺌 = new Set([...workflow.matchAll(/^          - \{ bundle: (\S+), part: (\d+) \}$/gm)].map(m => m[1] + '/' + m[2]));
  const 식 = workflow.match(/^          PARTS: \$\{\{ (.+) \}\}$/m)[1];
  const 나눈수 = 묶음 => {
    for (const 칸 of 식.split(' || ')) {
      const m = /^matrix\.bundle == '([^']+)' && (\d+)$/.exec(칸);
      if (!m) { assert.match(칸, /^\d+$/, '모르는 PARTS 꼴: ' + 칸); return Number(칸); }
      if (m[1] === 묶음) return Number(m[2]);
    }
    return assert.fail('PARTS가 끝나는 값이 없다');
  };
  for (const 묶음 of 묶음들) {
    const 도는몫 = 몫들.filter(몫 => !뺌.has(묶음 + '/' + 몫));
    assert.deepEqual(도는몫, Array.from({ length: 나눈수(묶음) }, (_, i) => i + 1), 묶음);
  }
});

test('구문 검사는 시험을 나눈 수만큼 몫이 돌고, 시험 밖의 검사는 몫 0에서 한 번만 돈다', () => {
  const syntax = fs.readFileSync(path.join(__dirname, '../.github/workflows/syntax-check.yml'), 'utf8').replace(/\r\n/g, '\n');
  const 몫들 = syntax.match(/^        part: \[([^\]]+)\]$/m)[1].split(/\s*,\s*/).map(Number);
  const 나눈수 = Number(syntax.match(/^          SHARD: \$\{\{ matrix\.part \}\}\/(\d+)$/m)[1]);
  assert.deepEqual(몫들, Array.from({ length: 나눈수 + 1 }, (_, i) => i));
  assert.match(syntax, /^          node --test --test-shard="\$SHARD" [^\n]*tests\/\*\.test\.js/m);
  // 지도 모으기는 같은 수의 몫이 다 있을 때만 새 지도를 올린다. 하나라도 빠진 지도는 그 몫의 시험을 못 고르게 한다
  const 모으기 = JSON.parse(syntax.match(/const parts = (\[[^\]]+\])\.map\(read\)/)[1]);
  assert.deepEqual(모으기, 몫들.filter(Boolean));
  const 걸음들 = syntax.split('\n  read-map:\n')[0].split(/^      - /m).slice(1);
  const 한번만 = ['check new Git storage payloads', 'test Git storage guards', 'verify all local Atlas', 'verify account library', 'verify Atlas package',
    'node --check all', 'validate appsscript.json', 'prism 접점', '싱크타운 30생활일'];
  for (const 이름 of 한번만) {
    const 걸음 = 걸음들.filter(x => x.startsWith('name: ' + 이름));
    assert.equal(걸음.length, 1, 이름);
    assert.match(걸음[0], /^        if: matrix\.part == 0$/m, 이름);
  }
});
