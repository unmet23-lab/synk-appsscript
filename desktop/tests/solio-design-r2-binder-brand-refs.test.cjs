'use strict';
// GPT 6.2 Astra xhigh r2 회귀 시험: 바인더(GC1 · GC2 · GC5~GC9 · GC11~GC13), 브랜드(GC3 · GC4), 참고(GG1~GG13).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {EventEmitter} = require('node:events');
const {Readable} = require('node:stream');

const Binder = require('../src/solio-design-binder.cjs');
const Brand = require('../src/solio-design-brand.cjs');
const BrandOffice = require('../src/office-feature-branding.cjs');
const Refs = require('../src/solio-design-refs.cjs');
const C = require('../src/solio-design-common.cjs');
const {createPageFetcher} = require('../src/office-page-fetch.cjs');

const POSIX = process.platform !== 'win32';
const WIN = process.platform === 'win32';
const SERVER_FILE = path.join(__dirname, '..', 'src', 'solio-design-mcp-server.cjs');
const WHO = {id: 'member-r2', subjectHash: C.memberSubjectHash('member-r2'), generation: 1};

function temp(t, prefix = 'sd-r2-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fsp.rm(dir, {recursive: true, force: true}));
  return dir;
}

const brandOption = code => ({
  code,
  name: {A: '차분한 장인 공방', B: '선명한 모던 데일리', C: '깊은 프리미엄 에디토리얼'}[code],
  summary: '담백한 디자인 방향을 설명합니다.',
  tagline: '오늘의 브랜드',
  voice: '정중하고 간결하게 말합니다.',
  keywords: ['정돈', '신뢰', '간결'],
  palette: {...BrandOffice.FALLBACK[code]},
  typography: {heading: 'Pretendard', body: 'Pretendard', numeral: 'Pretendard', note: '본문 가독성 중심'},
  doList: ['여백 확보', '대비 준수'],
  dontList: ['과장 금지', '외부 자원 금지'],
  heroCopy: {headline: '첫 화면 제목', subline: '짧은 설명', cta: '시작하기'},
});

function fakeBrandLlm() {
  const calls = [];
  return {
    calls,
    async runJson({prompt}) {
      calls.push(prompt);
      return {ok: true, provider: 'claude', value: {options: ['A', 'B', 'C'].map(brandOption)}};
    },
  };
}

function seedTrend(archive, day, rows, measured = []) {
  fs.mkdirSync(path.join(archive, day), {recursive: true});
  fs.writeFileSync(path.join(archive, day, '판.json'), JSON.stringify(rows));
  fs.writeFileSync(path.join(archive, day, '실측.json'), JSON.stringify(measured));
}

function mockHttpResponse(statusCode, headers, body = '') {
  const res = Readable.from(body ? [Buffer.from(body, 'utf8')] : []);
  res.statusCode = statusCode;
  res.headers = headers;
  return res;
}

// ═══════════════════════════════════════════════════════════════
// A. solio-design-binder.cjs (GC1, GC2, GC5~GC9, GC11~GC13)
// ═══════════════════════════════════════════════════════════════

test('GC1: Codex 최상위 인라인 mcp_servers = {} / { ... }를 안전하게 표준 절로 풀고 잘못된 값은 거절한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gc1.sock', packaged: false, envOpts};
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});

  // 1) 빈 인라인 표 mcp_servers = {} 뒤에 최상위 키가 이어지는 경우: 최상위 키가 [mcp_servers.*] 아래로 빨려 들어가지 않는다
  await fsp.writeFile(codex, 'mcp_servers = {}\nmodel = "gpt-5"\n');
  assert.equal((await Binder.bindHost({hostId: 'codex', token: 'sdt_gc1_empty', ...opts})).ok, true);
  let text = await fsp.readFile(codex, 'utf8');
  assert.doesNotThrow(() => Binder.validateToml(text));
  assert.doesNotMatch(text, /^mcp_servers\s*=\s*\{/m);
  assert.ok(text.indexOf('model = "gpt-5"') < text.indexOf('[mcp_servers.synk_design]'), '최상위 키는 표 머리보다 앞에 남는다');
  assert.equal(Binder.parseTomlServerEntry(text).env.SYNK_DESIGN_TOKEN, 'sdt_gc1_empty');

  // 2) 기존 서버가 들어 있는 인라인 mcp_servers = { other = { ... } }
  await fsp.writeFile(codex, 'mcp_servers = { other = { command = "z", args = ["-v"], env = { FOO = "bar" } } }\nmodel = "gpt-5"\n');
  assert.equal((await Binder.bindHost({hostId: 'codex', token: 'sdt_gc1_other', ...opts})).ok, true);
  text = await fsp.readFile(codex, 'utf8');
  assert.doesNotThrow(() => Binder.validateToml(text));
  assert.ok(text.indexOf('model = "gpt-5"') < text.indexOf('[mcp_servers.other]'));
  assert.match(text, /\[mcp_servers\.other\]/);
  assert.match(text, /command = "z"/);
  assert.match(text, /\[mcp_servers\.other\.env\]/);
  assert.match(text, /FOO = "bar"/);
  assert.equal(Binder.parseTomlServerEntry(text).env.SYNK_DESIGN_TOKEN, 'sdt_gc1_other');

  // 3) 인라인 mcp_servers 안에 synk_design과 other가 함께 있는 경우: 바인드 · 해제 모두 안전
  const both = 'mcp_servers = { synk_design = { command = "old", args = [], enabled = false, env = { SYNK_DESIGN_TOKEN = "sdt_old", KEEP = "1" } }, other = { command = "z" } }\n';
  await fsp.writeFile(codex, both);
  assert.equal(Binder.tomlSynkDefinitions(both).total, 1);
  assert.equal(Binder.parseTomlServerEntry(both).env.SYNK_DESIGN_TOKEN, 'sdt_old');
  const bound = await Binder.bindHost({hostId: 'codex', token: 'sdt_gc1_both', ...opts});
  assert.equal(bound.ok, true);
  assert.equal(bound.previous.enabled, false);
  assert.equal(bound.previous.env.SYNK_DESIGN_TOKEN, 'sdt_old');
  text = await fsp.readFile(codex, 'utf8');
  assert.doesNotThrow(() => Binder.validateToml(text));
  assert.match(text, /\[mcp_servers\.other\]/);
  const parsed = Binder.parseTomlServerEntry(text);
  assert.notEqual(parsed.enabled, false);
  assert.equal(parsed.env.KEEP, '1');
  assert.equal(parsed.env.SYNK_DESIGN_TOKEN, 'sdt_gc1_both');

  // 인라인 mcp_servers에서 바로 unbind해도 other는 보존된다
  await fsp.writeFile(codex, both);
  assert.equal((await Binder.unbindHost({hostId: 'codex', envOpts})).ok, true);
  text = await fsp.readFile(codex, 'utf8');
  assert.doesNotThrow(() => Binder.validateToml(text));
  assert.equal(Binder.tomlSynkDefinitions(text).total, 0);
  assert.match(text, /\[mcp_servers\.other\]/);

  // 4) 인라인 표가 아니거나 깨진 mcp_servers 할당은 INVALID_CONFIG로 거절하고 파일을 건드리지 않는다
  for (const broken of ['mcp_servers = "bad"\n', 'mcp_servers = 123\n', 'mcp_servers = []\n', 'mcp_servers = { broken = \n']) {
    await fsp.writeFile(codex, broken);
    const res = await Binder.bindHost({hostId: 'codex', token: 'sdt_bad', ...opts});
    assert.deepEqual([res.ok, res.code], [false, 'INVALID_CONFIG'], broken);
    assert.equal(await fsp.readFile(codex, 'utf8'), broken);
  }
  assert.throws(() => Binder.validateToml('mcp_servers = {}\n[mcp_servers.synk_design]\ncommand = "x"\n'), e => e.code === 'INVALID_CONFIG');
});

test('GC2: Codex 재연결은 추가 키(enabled · startup_timeout_sec 등)를 보존하고, 롤백은 원래 섹션을 정확히 되돌린다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/new.sock', packaged: false, envOpts};
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});

  const original = [
    'model = "gpt-5"',
    '',
    '[mcp_servers.synk_design]',
    'command = "/old/node"',
    'args = ["/old/server.cjs"]',
    'enabled = false',
    'startup_timeout_sec = 45',
    'enabled_tools = ["get_design_context"]',
    '',
    '[mcp_servers.synk_design.env]',
    'SYNK_DESIGN_TOKEN = "sdt_old_token"',
    'SYNK_DESIGN_SOCKET = "/old/legacy.sock"',
    'CUSTOM_ENV = "keep-me"',
    '',
    '[mcp_servers.synk_design.http_headers]',
    '"X-Custom" = "v1"',
    '',
  ].join('\n');
  await fsp.writeFile(codex, original);

  const bound = await Binder.bindHost({hostId: 'codex', token: 'sdt_new_token', ...opts});
  assert.equal(bound.ok, true, JSON.stringify(bound));

  // 재연결 결과: command · args · 토큰 · 소켓을 갱신하고 비활성 플래그(enabled=false)는 해제하며 나머지 추가 키와 사용자 env · 하위 표를 모두 보존한다
  const afterBind = Binder.parseTomlServerEntry(await fsp.readFile(codex, 'utf8'));
  assert.equal(afterBind.command, process.execPath);
  assert.deepEqual(afterBind.args, [SERVER_FILE]);
  assert.notEqual(afterBind.enabled, false);
  assert.equal(afterBind.startup_timeout_sec, 45);
  assert.deepEqual(afterBind.enabled_tools, ['get_design_context']);
  assert.deepEqual(afterBind.http_headers, {'X-Custom': 'v1'});
  assert.equal(afterBind.env.SYNK_DESIGN_TOKEN, 'sdt_new_token');
  assert.equal(afterBind.env.SYNK_DESIGN_SOCKET_PATH, '/tmp/new.sock');
  assert.equal(afterBind.env.SYNK_DESIGN_SOCKET, '/tmp/new.sock');
  assert.equal(afterBind.env.CUSTOM_ENV, 'keep-me');

  // previous에는 원래 값이 그대로 담긴다
  assert.equal(bound.previous.command, '/old/node');
  assert.deepEqual(bound.previous.args, ['/old/server.cjs']);
  assert.equal(bound.previous.enabled, false);
  assert.equal(bound.previous.startup_timeout_sec, 45);
  assert.deepEqual(bound.previous.enabled_tools, ['get_design_context']);
  assert.deepEqual(bound.previous.http_headers, {'X-Custom': 'v1'});
  assert.equal(bound.previous.env.SYNK_DESIGN_TOKEN, 'sdt_old_token');
  assert.equal(bound.previous.env.SYNK_DESIGN_SOCKET, '/old/legacy.sock');
  assert.equal(bound.previous.env.SYNK_DESIGN_SOCKET_PATH, undefined);
  assert.equal(bound.previous.env.CUSTOM_ENV, 'keep-me');

  // 롤백: restoreHostEntry로 원래 섹션을 정확히 복원한다
  const restored = await Binder.restoreHostEntry({hostId: 'codex', entry: bound.previous, onlyIfToken: 'sdt_new_token', envOpts});
  assert.equal(restored.ok, true, JSON.stringify(restored));
  const afterRestoreText = await fsp.readFile(codex, 'utf8');
  assert.doesNotThrow(() => Binder.validateToml(afterRestoreText));
  const afterRestore = Binder.parseTomlServerEntry(afterRestoreText);
  assert.equal(afterRestore.command, '/old/node');
  assert.deepEqual(afterRestore.args, ['/old/server.cjs']);
  assert.equal(afterRestore.enabled, false);
  assert.equal(afterRestore.startup_timeout_sec, 45);
  assert.deepEqual(afterRestore.enabled_tools, ['get_design_context']);
  assert.deepEqual(afterRestore.http_headers, {'X-Custom': 'v1'});
  assert.equal(afterRestore.env.SYNK_DESIGN_TOKEN, 'sdt_old_token');
  assert.equal(afterRestore.env.SYNK_DESIGN_SOCKET, '/old/legacy.sock');
  assert.equal(afterRestore.env.SYNK_DESIGN_SOCKET_PATH, undefined);
  assert.equal(afterRestore.env.CUSTOM_ENV, 'keep-me');
});

test('GC5: Windows에서 설정 파일과 .synk-design.bak의 NTFS ACL을 현재 사용자 전용으로 제한한다', {skip: !WIN}, async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: 'win32'};
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  await fsp.mkdir(path.dirname(cursor), {recursive: true});
  await fsp.writeFile(cursor, '{"mcpServers":{}}\n');

  const res = await Binder.bindHost({hostId: 'cursor', token: 'sdt_win_acl', nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '\\\\.\\pipe\\test', envOpts});
  assert.equal(res.ok, true, JSON.stringify(res));

  const sys32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  const currentUser = os.userInfo().username.toLowerCase();
  for (const target of [cursor, `${cursor}.synk-design.bak`]) {
    const out = execFileSync(path.join(sys32, 'icacls.exe'), [target], {encoding: 'utf8', windowsHide: true});
    const aceLines = out.split(/\r?\n/).filter(l => /:\([A-Z,]+\)/.test(l));
    assert.equal(aceLines.length, 1, `ACE가 현재 사용자 하나뿐이어야 한다: ${out}`);
    assert.ok(aceLines[0].toLowerCase().includes(currentUser), aceLines[0]);
    assert.doesNotMatch(out, /\(I\)/, '상속 권한이 제거되어야 한다');
    assert.doesNotMatch(out, /Everyone|BUILTIN\\Users|Authenticated Users/i);
  }
});

test('GC6: 동시 수정 재시도 · 신규 파일 원자 생성(비덮어쓰기) · 교체 직전 충돌 감지와 임시 파일 정리', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gc6.sock', packaged: false, envOpts};

  // 1) 신규 파일 생성 중 beforeRename에 외부에서 먼저 파일이 생성되면 덮어쓰지 않고 CONFLICT
  const claude = Binder.resolveHostConfigPath('claude_cli', envOpts);
  let createRaceN = 0;
  const createdRace = await Binder.bindHost({
    hostId: 'claude_cli', token: 'sdt_race_new', ...opts,
    hooks: {beforeRename: () => fsp.writeFile(claude, `{"userCreated":true,"n":${++createRaceN}}\n`)},
  });
  assert.deepEqual([createdRace.ok, createdRace.code], [false, 'CONFLICT']);
  assert.equal(await fsp.readFile(claude, 'utf8'), `{"userCreated":true,"n":${createRaceN}}\n`);
  assert.deepEqual((await fsp.readdir(path.dirname(claude))).filter(n => n.endsWith('.tmp')), []);

  // 2) afterTransform에서 계속 외부 수정이 일어나면 3회 재시도 뒤 CONFLICT
  let n = 0;
  const exhausted = await Binder.bindHost({
    hostId: 'claude_cli', token: 'sdt_race_exhaust', ...opts,
    hooks: {afterTransform: () => fsp.writeFile(claude, `{"seq":${++n}}\n`)},
  });
  assert.deepEqual([exhausted.ok, exhausted.code], [false, 'CONFLICT']);
  assert.equal(n, 3);
  assert.equal(await fsp.readFile(claude, 'utf8'), '{"seq":3}\n');
});

test('GC7: sameSnapshot이 mode를 포함하고, 처음부터 또는 쓰기 직전 읽기 전용으로 바뀐 설정을 덮어쓰지 않는다', async t => {
  assert.equal(
    Binder.sameSnapshot(
      {exists: true, sha256: 'a', size: 10, mtimeMs: 100, ino: 1n, dev: 1n, mode: 0o600},
      {exists: true, sha256: 'a', size: 10, mtimeMs: 100, ino: 1n, dev: 1n, mode: 0o400},
    ),
    false,
  );
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gc7.sock', packaged: false, envOpts};
  const gem = Binder.resolveHostConfigPath('gemini_cli', envOpts);
  await fsp.mkdir(path.dirname(gem), {recursive: true});
  await fsp.writeFile(gem, '{"theme":"dark"}\n');
  t.after(() => fsp.chmod(gem, 0o666).catch(() => {}));

  // 1) 처음부터 읽기 전용
  await fsp.chmod(gem, POSIX ? 0o400 : 0o444);
  const ro1 = await Binder.bindHost({hostId: 'gemini_cli', token: 'sdt_ro1', ...opts});
  assert.deepEqual([ro1.ok, ro1.code], [false, 'READ_ONLY_CONFIG']);
  assert.equal(fs.lstatSync(gem).mode & 0o200, 0);
  assert.equal(await fsp.readFile(gem, 'utf8'), '{"theme":"dark"}\n');

  // 2) 쓰기 가능으로 시작했으나 beforeRename 직전 읽기 전용으로 바뀜 → 덮어쓰지 않고 READ_ONLY_CONFIG
  await fsp.chmod(gem, POSIX ? 0o600 : 0o666);
  const ro2 = await Binder.bindHost({
    hostId: 'gemini_cli', token: 'sdt_ro2', ...opts,
    hooks: {beforeRename: () => fsp.chmod(gem, POSIX ? 0o400 : 0o444)},
  });
  assert.deepEqual([ro2.ok, ro2.code], [false, 'READ_ONLY_CONFIG']);
  assert.equal(fs.lstatSync(gem).mode & 0o200, 0, '읽기 전용 권한을 0600으로 되돌리지 않는다');
  assert.equal(await fsp.readFile(gem, 'utf8'), '{"theme":"dark"}\n');
});

test('GC8: Codex [mcp_servers.synk_design] 안의 인라인 env = { ... }를 파싱해 상태 · 해제 · 재연결에서 모두 인식한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});
  const token = 'sdt_inline_env_token';
  const toml = [
    '[mcp_servers.synk_design]',
    `command = ${JSON.stringify(process.execPath)}`,
    `args = [${JSON.stringify(SERVER_FILE)}]`,
    `env = { SYNK_DESIGN_TOKEN = "${token}", SYNK_DESIGN_SOCKET_PATH = "/tmp/s.sock", USER_VAR = "yes" }`,
    '',
  ].join('\n');
  await fsp.writeFile(codex, toml);

  const parsed = Binder.parseTomlServerEntry(toml);
  assert.equal(parsed.env.SYNK_DESIGN_TOKEN, token);
  assert.equal(parsed.env.SYNK_DESIGN_SOCKET_PATH, '/tmp/s.sock');
  assert.equal(parsed.env.USER_VAR, 'yes');

  const tokens = [{token_id: 'tok-1', token_sha256: C.sha256Hex(token), host_id: 'codex', subject_hash: WHO.subjectHash, wipe_epoch: 0}];
  const statuses = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
  assert.equal(statuses.find(h => h.id === 'codex').status, 'connected');

  // 소유자 검증 실패 시 해제 거부, 일치 시 해제 성공
  const denied = await Binder.unbindHost({hostId: 'codex', envOpts, verify: e => e.env.SYNK_DESIGN_TOKEN === 'other'});
  assert.deepEqual([denied.ok, denied.code], [false, 'NOT_OWNER']);
  const allowed = await Binder.unbindHost({hostId: 'codex', envOpts, verify: e => e.env.SYNK_DESIGN_TOKEN === token});
  assert.equal(allowed.ok, true);
  assert.equal((await Binder.readBoundEntry('codex', envOpts)).exists, false);
});

test('GC9: inspectHostStatuses는 command뿐 아니라 args의 프록시 스크립트 파일 존재 여부까지 검증한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const claude = Binder.resolveHostConfigPath('claude_cli', envOpts);
  const token = 'sdt_gc9_token';
  const tokens = [{token_id: 'tok-gc9', token_sha256: C.sha256Hex(token), host_id: 'claude_cli', subject_hash: WHO.subjectHash, wipe_epoch: 0}];

  // 실제 존재하는 프록시 파일 → connected
  await fsp.writeFile(claude, JSON.stringify({mcpServers: {synk_design: {command: process.execPath, args: [SERVER_FILE], env: {SYNK_DESIGN_TOKEN: token}}}}));
  let st = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
  assert.equal(st.find(h => h.id === 'claude_cli').status, 'connected');

  // 앱 이동/재설치 등으로 프록시 파일이 사라진 경우 → disconnected
  const missingProxy = path.join(base, 'moved-app', 'solio-design-mcp-server.cjs');
  await fsp.writeFile(claude, JSON.stringify({mcpServers: {synk_design: {command: process.execPath, args: [missingProxy], env: {SYNK_DESIGN_TOKEN: token}}}}));
  st = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
  assert.equal(st.find(h => h.id === 'claude_cli').status, 'disconnected');

  // 디렉터리 · 상대 경로 · 배열이 아닌 args 모두 disconnected
  for (const badArgs of [[base], ['solio-design-mcp-server.cjs'], 'not-an-array']) {
    await fsp.writeFile(claude, JSON.stringify({mcpServers: {synk_design: {command: process.execPath, args: badArgs, env: {SYNK_DESIGN_TOKEN: token}}}}));
    st = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
    assert.equal(st.find(h => h.id === 'claude_cli').status, 'disconnected', JSON.stringify(badArgs));
  }
});

test('GC11: JSONC 외과적 삭제는 다음 형제 키 앞 주석과 앞 키 뒤 인라인 주석을 보존한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  await fsp.mkdir(path.dirname(cursor), {recursive: true});

  // 1) synk_design이 먼저 오고, 그 뒤 형제 키 앞에 // · /* */ 주석이 있는 경우
  const beforeOther = [
    '{',
    '  "mcpServers": {',
    '    "synk_design": {',
    '      "command": "node",',
    '      "args": []',
    '    },',
    '    // 다음 서버를 설명하는 줄 주석',
    '    /* 다음 서버 블록 주석 */',
    '    "other": {',
    '      "command": "x"',
    '    }',
    '  }',
    '}',
    '',
  ].join('\n');
  await fsp.writeFile(cursor, beforeOther);
  assert.equal((await Binder.unbindHost({hostId: 'cursor', envOpts})).ok, true);
  let out = await fsp.readFile(cursor, 'utf8');
  assert.match(out, /\/\/ 다음 서버를 설명하는 줄 주석/);
  assert.match(out, /\/\* 다음 서버 블록 주석 \*\//);
  assert.deepEqual(Binder.parseHostJson(out, 'cursor'), {mcpServers: {other: {command: 'x'}}});

  // 2) synk_design이 마지막 키이고, 앞 키 쉼표 뒤에 인라인 주석 + 사이 주석이 있는 경우
  const afterOther = [
    '{',
    '  "mcpServers": {',
    '    "other": {',
    '      "command": "x"',
    '    }, // other 인라인 주석',
    '    // 사이 주석',
    '    "synk_design": {',
    '      "command": "node"',
    '    }',
    '  }',
    '}',
    '',
  ].join('\n');
  await fsp.writeFile(cursor, afterOther);
  assert.equal((await Binder.unbindHost({hostId: 'cursor', envOpts})).ok, true);
  out = await fsp.readFile(cursor, 'utf8');
  assert.match(out, /\/\/ other 인라인 주석/);
  assert.match(out, /\/\/ 사이 주석/);
  assert.deepEqual(Binder.parseHostJson(out, 'cursor'), {mcpServers: {other: {command: 'x'}}});
});

test('GC12: findSystemNode는 PATH 앞쪽의 실행 불가 후보를 건너뛰고 실행 가능한 node를 고른다', async t => {
  const base = temp(t);
  const badDir = path.join(base, 'bad');
  const goodDir = path.join(base, 'good');
  await fsp.mkdir(badDir, {recursive: true});
  await fsp.mkdir(goodDir, {recursive: true});

  const binName = process.platform === 'win32' ? 'node.exe' : 'node';
  const badNode = path.join(badDir, binName);
  const goodNode = path.join(goodDir, binName);

  if (POSIX) {
    await fsp.writeFile(badNode, '#!/bin/sh\n', {mode: 0o644});
    await fsp.writeFile(goodNode, '#!/bin/sh\n', {mode: 0o755});
    const picked = Binder.findSystemNode(process.platform, {PATH: `${badDir}${path.delimiter}${goodDir}`});
    assert.equal(picked, goodNode);
  } else {
    // Windows: 앞 디렉터리에 같은 이름의 폴더가 있거나 runnable이 거짓이면 건너뛰고 뒤쪽 정상 파일을 고른다
    await fsp.mkdir(badNode);
    await fsp.writeFile(goodNode, 'MZ');
    const picked = Binder.findSystemNode('win32', {PATH: `${badDir}${path.delimiter}${goodDir}`});
    assert.equal(picked, goodNode);

    // POSIX 모드 시뮬레이션: runnable 검사에서 첫 후보가 비실행이면 두 번째 후보 선택
    const badPosix = path.join(badDir, 'node');
    const goodPosix = path.join(goodDir, 'node');
    await fsp.writeFile(badPosix, 'not-exec');
    await fsp.writeFile(goodPosix, 'exec');
    const pickedPosix = Binder.findSystemNode('linux', {PATH: `${badDir}${path.delimiter}${goodDir}`}, {runnable: p => p === goodPosix});
    assert.equal(pickedPosix, goodPosix);
  }
});

test('GC13: ensureBackupOnce는 .synk-design.bak 자리에 디렉터리나 심볼릭 링크가 있으면 안전하게 실패한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gc13.sock', packaged: false, envOpts};
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  const bak = `${cursor}.synk-design.bak`;
  await fsp.mkdir(path.dirname(cursor), {recursive: true});
  await fsp.writeFile(cursor, '{"mcpServers":{}}\n');

  // 1) 백업 경로가 디렉터리 → UNSAFE_PATH, 원본 설정 미변경
  await fsp.mkdir(bak);
  const dirRes = await Binder.bindHost({hostId: 'cursor', token: 'sdt_gc13_dir', ...opts});
  assert.deepEqual([dirRes.ok, dirRes.code], [false, 'UNSAFE_PATH']);
  assert.equal(await fsp.readFile(cursor, 'utf8'), '{"mcpServers":{}}\n');
  await fsp.rmdir(bak);

  // 2) 백업 경로가 심볼릭 링크 / 정션 → SYMLINK_FORBIDDEN, 원본 설정 미변경
  const outside = path.join(base, 'outside-dir');
  await fsp.mkdir(outside);
  if (POSIX) await fsp.symlink(path.join(base, 'dangling-target'), bak);
  else await fsp.symlink(outside, bak, 'junction');
  const symRes = await Binder.bindHost({hostId: 'cursor', token: 'sdt_gc13_sym', ...opts});
  assert.deepEqual([symRes.ok, symRes.code], [false, 'SYMLINK_FORBIDDEN']);
  assert.equal(await fsp.readFile(cursor, 'utf8'), '{"mcpServers":{}}\n');
});

// ═══════════════════════════════════════════════════════════════
// B. solio-design-brand.cjs (GC3, GC4)
// ═══════════════════════════════════════════════════════════════

test('GC3: 손상된 brand list.json은 CORRUPT로 멈추고 sweepOrphans로 정상 kits/ 파일을 지우지 않는다', async t => {
  const root = temp(t);
  const llm = fakeBrandLlm();
  const brand = Brand.createDesignBrand({root, llm});
  const first = await brand.generate(WHO, {about: {work: '동네 빵집'}});
  assert.equal(first.ok, true);

  const bDir = path.join(C.memberRoot(root, WHO.subjectHash), 'brand');
  const kitsDir = path.join(bDir, 'kits');
  const listFile = path.join(bDir, 'list.json');
  const kitFile = path.join(kitsDir, `${first.run.id}.json`);
  assert.equal(fs.existsSync(kitFile), true);

  const corruptBodies = [
    '{broken json',
    'null',
    JSON.stringify({v: 2, about: {}, runs: [first.run.id], activeKit: null}),
    JSON.stringify({v: 1, about: {}}),
    JSON.stringify({v: 1, about: {}, runs: 'not-an-array'}),
    JSON.stringify({v: 1, about: {}, runs: ['../escape']}),
  ];
  for (const body of corruptBodies) {
    await fsp.writeFile(listFile, body);
    const beforeCalls = llm.calls.length;
    await assert.rejects(brand.generate(WHO, {about: {work: '새 빵집'}}), e => e.code === 'CORRUPT', body);
    await assert.rejects(brand.snapshot(WHO), e => e.code === 'CORRUPT', body);
    await assert.rejects(brand.activeKit(WHO), e => e.code === 'CORRUPT', body);
    await assert.rejects(brand.confirm(WHO, {readId: first.run.id, optionId: first.run.options[0].id}), e => e.code === 'CORRUPT', body);
    assert.equal(llm.calls.length, beforeCalls, '손상된 목록에서는 AI를 부르지 않는다');
    assert.equal(await fsp.readFile(listFile, 'utf8'), body, '손상된 list.json을 덮어쓰지 않는다');
    assert.equal(fs.existsSync(kitFile), true, '정상 kits/ 파일이 sweepOrphans에 의해 지워지지 않는다');
  }
});

test('GC4: brand confirm()은 custom.brandName 등의 개인 식별자(전화 · 이메일 · 사설 경로)를 가린 뒤 저장한다', async t => {
  const root = temp(t);
  const brand = Brand.createDesignBrand({root, llm: fakeBrandLlm()});
  const gen = await brand.generate(WHO, {about: {work: '동네 빵집'}});
  const opt = gen.run.options[0];

  const c1 = await brand.confirm(WHO, {
    readId: gen.run.id,
    optionId: opt.id,
    custom: {
      brandName: '달빛 010-1234-5678',
      tagline: '문의 hong@example.com 환영',
      voice: '자료 C:\\Users\\alice\\plan.pdf 참고',
    },
  });
  assert.equal(c1.ok, true, JSON.stringify(c1));
  assert.doesNotMatch(c1.kit.brandName, /1234-5678/);
  assert.match(c1.kit.brandName, /\[가림\]/);
  assert.doesNotMatch(c1.kit.tagline, /hong@example\.com/);
  assert.doesNotMatch(c1.kit.voice, /alice/);

  const saved = await fsp.readFile(path.join(C.memberRoot(root, WHO.subjectHash), 'brand', 'list.json'), 'utf8');
  assert.doesNotMatch(saved, /1234-5678|hong@example\.com|alice/);

  // 이메일 · POSIX 경로가 custom.brandName에 들어온 경우도 가린다
  const c2 = await brand.confirm(WHO, {readId: gen.run.id, optionId: opt.id, custom: {brandName: '스튜디오 /Users/secretuser/brand'}});
  assert.equal(c2.ok, true);
  assert.doesNotMatch(c2.kit.brandName, /secretuser/);
  assert.match(c2.kit.brandName, /\[가림\]/);
});

// ═══════════════════════════════════════════════════════════════
// C. solio-design-refs.cjs (GG1 ~ GG13)
// ═══════════════════════════════════════════════════════════════

test('GG1: add()는 readList 직후 fetchSignals 호출 직전에 isCurrent()를 다시 확인해 외부 요청을 막는다', async t => {
  const root = temp(t);
  let fetchCount = 0;
  const refs = Refs.createDesignRefs({
    root,
    archiveDir: path.join(temp(t), 'none'),
    fetchSignals: async () => { fetchCount++; return {title: 'ok'}; },
  });
  // 첫 확인(readList 전)은 통과하고, readList 뒤 fetchSignals 직전 확인에서 거짓이 되도록 전환
  let calls = 0;
  const res = await refs.add(WHO, {url: 'https://example.com/gg1', isCurrent: () => ++calls <= 1});
  assert.deepEqual([res.ok, res.code], [false, 'AUTH_CHANGED']);
  assert.equal(fetchCount, 0, '세션이 바뀌었으면 바깥 HTTP 요청을 보내지 않는다');
  assert.equal((await refs.snapshot(WHO)).urls.length, 0);
});

test('GG2: SSRF · 차단 리디렉트 · 비밀 리디렉트는 null 시그널로 삼키지 않고 저장 자체를 거절한다', async t => {
  const root = temp(t);
  const noArchive = path.join(temp(t), 'none');

  // 1) DNS가 사설 IP(127.0.0.1)로 풀리는 경우(office-page-fetch의 publicLookup 경유) → URL_BLOCKED, 저장 안 됨
  const privateFetcher = createPageFetcher({
    gapMs: 0,
    resolver: async () => [{address: '127.0.0.1', family: 4}],
    request: (url, opts, cb) => {
      const req = new EventEmitter();
      req.end = () => {
        opts.lookup(url.hostname, {}, err => {
          if (err) { req.emit('error', err); return; }
          cb(mockHttpResponse(200, {'content-type': 'text/html'}, '<html></html>'));
        });
      };
      return req;
    },
  });
  const refs1 = Refs.createDesignRefs({root, archiveDir: noArchive, fetchSignals: Refs.createSignalFetcher({fetcher: privateFetcher})});
  const ssrf = await refs1.add(WHO, {url: 'https://internal.example.com/'});
  assert.deepEqual([ssrf.ok, ssrf.code], [false, 'URL_BLOCKED']);
  assert.equal((await refs1.snapshot(WHO)).urls.length, 0);

  // 1b) 비표준 포트/file 스킴으로 리디렉트하는 SSRF도 URL_BLOCKED로 거절
  const redirectBadPort = createPageFetcher({
    gapMs: 0,
    resolver: async () => [{address: '93.184.216.34', family: 4}],
    request: (url, _opts, cb) => {
      const req = new EventEmitter();
      req.end = () => {
        if (url.pathname === '/robots.txt') cb(mockHttpResponse(404, {}));
        else cb(mockHttpResponse(302, {location: 'http://127.0.0.1:6379/'}));
      };
      return req;
    },
  });
  const refsPort = Refs.createDesignRefs({root, archiveDir: noArchive, fetchSignals: Refs.createSignalFetcher({fetcher: redirectBadPort})});
  assert.deepEqual((await refsPort.add(WHO, {url: 'https://port.example.com/start'})).code, 'URL_BLOCKED');
  assert.equal((await refsPort.snapshot(WHO)).urls.length, 0);

  // 2) 공개 주소가 사설 IP로 302 리디렉트하는 경우 → URL_BLOCKED, 저장 안 됨
  const redirectPrivate = createPageFetcher({
    gapMs: 0,
    resolver: async () => [{address: '93.184.216.34', family: 4}],
    request: (url, _opts, cb) => {
      const req = new EventEmitter();
      req.end = () => {
        if (url.pathname === '/robots.txt') cb(mockHttpResponse(404, {}));
        else cb(mockHttpResponse(302, {location: 'https://169.254.169.254/latest/meta-data'}));
      };
      return req;
    },
  });
  const refs2 = Refs.createDesignRefs({root, archiveDir: noArchive, fetchSignals: Refs.createSignalFetcher({fetcher: redirectPrivate})});
  const redir = await refs2.add(WHO, {url: 'https://redir.example.com/start'});
  assert.deepEqual([redir.ok, redir.code], [false, 'URL_BLOCKED']);
  assert.equal((await refs2.snapshot(WHO)).urls.length, 0);

  // 3) 비밀 쿼리가 붙은 주소로 302 리디렉트 → SECRET_DETECTED, 저장 안 됨
  const redirectSecret = createPageFetcher({
    gapMs: 0,
    resolver: async () => [{address: '93.184.216.34', family: 4}],
    request: (url, _opts, cb) => {
      const req = new EventEmitter();
      req.end = () => {
        if (url.pathname === '/robots.txt') cb(mockHttpResponse(404, {}));
        else cb(mockHttpResponse(302, {location: 'https://public.example.com/cb?access_token=secret123'}));
      };
      return req;
    },
  });
  const refs3 = Refs.createDesignRefs({root, archiveDir: noArchive, fetchSignals: Refs.createSignalFetcher({fetcher: redirectSecret})});
  const secRedir = await refs3.add(WHO, {url: 'https://sec.example.com/start'});
  assert.deepEqual([secRedir.ok, secRedir.code], [false, 'SECRET_DETECTED']);
  assert.equal((await refs3.snapshot(WHO)).urls.length, 0);

  // 4) 커스텀 fetchSignals가 UNSAFE_URL / SSRF / status:'blocked'를 던지거나 돌려줘도 거절한다
  for (const fn of [
    async () => { throw Object.assign(new Error('ssrf'), {code: 'UNSAFE_URL'}); },
    async () => { throw Object.assign(new Error('ssrf'), {code: 'SSRF'}); },
    async () => ({status: 'blocked'}),
  ]) {
    const r = Refs.createDesignRefs({root: temp(t), archiveDir: noArchive, fetchSignals: fn});
    assert.deepEqual((await r.add(WHO, {url: 'https://example.com/blocked'})).code, 'URL_BLOCKED');
    assert.equal((await r.snapshot(WHO)).urls.length, 0);
  }

  // 5) 일반 500 오류 같은 무해한 시그널 추출 실패는 여전히 status:'saved'로 저장된다
  const serverErrFetcher = createPageFetcher({
    gapMs: 0,
    resolver: async () => [{address: '93.184.216.34', family: 4}],
    request: (url, _opts, cb) => {
      const req = new EventEmitter();
      req.end = () => {
        if (url.pathname === '/robots.txt') cb(mockHttpResponse(404, {}));
        else cb(mockHttpResponse(500, {}));
      };
      return req;
    },
  });
  const refsOk = Refs.createDesignRefs({root: temp(t), archiveDir: noArchive, fetchSignals: Refs.createSignalFetcher({fetcher: serverErrFetcher})});
  const benign = await refsOk.add(WHO, {url: 'https://example.com/temp-500'});
  assert.equal(benign.ok, true);
  assert.equal((await refsOk.snapshot(WHO)).urls[0].status, 'saved');
});

test('GG3 · GG4: 보관함 기준 디렉터리 자체가 심볼릭 링크/정션이면 거부하고, 4MiB 초과 트렌드 파일은 FD 단계에서 거부한다', async t => {
  const realBase = temp(t);
  seedTrend(path.join(realBase, 'archive'), '2026-12-07', [{id: 't1', title: '정상 트렌드', url: 'https://trend.example.com/1'}]);
  assert.equal((await Refs.readTrendArchive(path.join(realBase, 'archive'), {baseDir: realBase})).length, 1);

  // GG3: baseDir 자체가 정션/심볼릭 링크이면 즉시 거부
  const holder = temp(t);
  const symBase = path.join(holder, 'sym-base');
  fs.symlinkSync(realBase, symBase, WIN ? 'junction' : 'dir');
  assert.deepEqual(await Refs.readTrendArchive(path.join(symBase, 'archive'), {baseDir: symBase}), []);

  // GG4: 4MiB 넘는 판.json은 읽지 않고 거부한다
  const bigBase = temp(t);
  const bigDay = path.join(bigBase, 'archive', '2026-12-08');
  fs.mkdirSync(bigDay, {recursive: true});
  fs.writeFileSync(path.join(bigDay, '판.json'), `[{"id":"big","title":"${'a'.repeat(4 * 1024 * 1024 + 100)}"}]`);
  assert.deepEqual(await Refs.readTrendArchive(path.join(bigBase, 'archive'), {baseDir: bigBase}), []);
});

test('GG5: 쿼리가 없어도 username/password가 들어 있는 트렌드 URL은 항상 거부한다', async t => {
  assert.equal(Refs.safeRefUrl('https://user:pass@example.com/'), '');
  assert.equal(Refs.safeRefUrl('https://user@example.com/page'), '');
  assert.equal(Refs.safeRefUrl('https://:pass@example.com/page'), '');
  assert.equal(Refs.safeRefUrl('https://example.com/page'), 'https://example.com/page');

  const base = temp(t);
  seedTrend(path.join(base, 'archive'), '2026-12-07', [{id: 'cred', title: '자격증명 URL', url: 'https://admin:hunter2@example.com/dash'}]);
  const rows = await Refs.readTrendArchive(path.join(base, 'archive'), {baseDir: base});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url, '');
});

test('GG6: URL 후보 태그를 words()로 쪼개기 전에 C.scrub을 먼저 실행해 경로 사용자 이름 · 이메일 · 전화가 새지 않는다', async t => {
  const root = temp(t);
  const refs = Refs.createDesignRefs({
    root,
    archiveDir: path.join(temp(t), 'none'),
    fetchSignals: async () => ({
      title: '팀장 ceo@secretcorp.com 소개',
      description: '문의 010-5555-6666 자료 C:\\Users\\winsecret\\docs\\plan.pdf 디자인',
      background: 'light',
      colors: ['#FFFFFF'],
    }),
  });
  const added = await refs.add(WHO, {url: 'https://example.com/ref', label: '참고 /Users/unixsecret/work'});
  assert.equal(added.ok, true);
  assert.equal((await refs.select(WHO, {ids: [added.id]})).ok, true);
  const sig = await refs.selectedSignals(WHO);
  const dump = JSON.stringify(sig);
  for (const leak of [/unixsecret/i, /winsecret/i, /secretcorp/i, /5555/, /6666/]) {
    assert.doesNotMatch(dump, leak);
  }
  assert.ok(sig[0].tags.includes('참고'));
  assert.ok(sig[0].tags.includes('팀장'));
});

test('GG7: 손상되거나 알 수 없는 판(v !== 1)의 refs list.json은 CORRUPT로 멈추고 덮어쓰지 않는다', async t => {
  const root = temp(t);
  const refs = Refs.createDesignRefs({root, archiveDir: path.join(temp(t), 'none'), fetchSignals: null});
  const listFile = path.join(C.memberRoot(root, WHO.subjectHash), 'refs', 'list.json');
  await fsp.mkdir(path.dirname(listFile), {recursive: true});

  for (const bad of ['{broken', 'null', '[]', '{"v":2,"selected":[],"urls":[]}', '{"v":1,"urls":"bad"}']) {
    await fsp.writeFile(listFile, bad);
    await assert.rejects(refs.snapshot(WHO), e => e.code === 'CORRUPT', bad);
    await assert.rejects(refs.add(WHO, {url: 'https://example.com/x'}), e => e.code === 'CORRUPT', bad);
    await assert.rejects(refs.select(WHO, {ids: ['dark_tech']}), e => e.code === 'CORRUPT', bad);
    assert.equal(await fsp.readFile(listFile, 'utf8'), bad, '손상/상위 버전 list.json을 덮어쓰지 않는다');
  }
});

test('GG8: ?author=kim 같은 일반 쿼리는 허용하고, 실제 auth · oauth · token 비밀 쿼리는 계속 차단한다', async t => {
  for (const ok of ['author=kim', 'author_id=42', 'authorName=lee', 'coAuthor=park', 'authority=pub', 'authentic=true']) {
    assert.equal(Refs.hasSecretQuery(new URL('https://example.com/post?' + ok)), false, ok);
  }
  for (const bad of ['auth=1', 'oauth=1', 'oauth2=1', 'x_auth=1', 'x-auth=1', 'auth_token=1', 'authToken=1', 'userAuth=1', 'auth_key=1', 'token=abc', 'api_key=abc', 'apikey=abc', 'secret=1', 'session=1', 'cookie=1', 'credential=1', 'signature=1', 'password=1']) {
    assert.equal(Refs.hasSecretQuery(new URL('https://example.com/post?' + bad)), true, bad);
  }
  const refs = Refs.createDesignRefs({root: temp(t), archiveDir: path.join(temp(t), 'none'), fetchSignals: null});
  assert.equal((await refs.add(WHO, {url: 'https://example.com/post?author=kim'})).ok, true);
  assert.equal((await refs.add(WHO, {url: 'https://example.com/post?auth=secret'})).code, 'SECRET_DETECTED');
});

test('GG9: 짧은 영문 토큰("it")이 무관한 단어("white") 부분 문자열로 매칭되어 어두운 프리셋 점수를 올리지 않는다', () => {
  const ranked = Refs.recommendReferencesForCanon({brandMood: 'white'}, Refs.PRESETS);
  const dark = ranked.find(r => r.id === 'dark_tech');
  const lights = ranked.filter(r => r.id !== 'dark_tech');
  assert.ok(dark.reasons.every(r => !r.includes('white')), `white가 dark_tech에 오매칭됨: ${dark.reasons.join(' | ')}`);
  for (const l of lights) assert.ok(l.score > dark.score, `${l.id}(${l.score})는 dark_tech(${dark.score})보다 높아야 한다`);

  // 정당한 영문 토큰 정확 일치는 여전히 작동한다
  const itTech = Refs.recommendReferencesForCanon({industry: ['IT'], oneLiner: 'AI SaaS'}, Refs.PRESETS);
  assert.equal(itTech[0].id, 'dark_tech');

  // avoidStyle의 짧은 영문 토큰도 부분 문자열 오매칭하지 않는다
  const whiteCand = [{id: 'c1', kind: 'url', label: 'White Editorial', layout: 'clean', background: 'light', tags: ['white', 'editorial'], colors: ['#FFFFFF']}];
  const avoided = Refs.recommendReferencesForCanon({avoidStyle: 'it'}, whiteCand);
  assert.equal(avoided[0].score, 30);
});

test('GG10: add() 라벨 길이 상한을 UI maxlength(60) 및 저장 길이(60)와 일치시킨다', async t => {
  let fetched = 0;
  const refs = Refs.createDesignRefs({root: temp(t), archiveDir: path.join(temp(t), 'none'), fetchSignals: async () => { fetched++; return null; }});
  const tooLong = await refs.add(WHO, {url: 'https://example.com/a', label: '가'.repeat(61)});
  assert.deepEqual([tooLong.ok, tooLong.code], [false, 'VALUE']);
  assert.equal(fetched, 0);

  const exact60 = '가'.repeat(60);
  const ok = await refs.add(WHO, {url: 'https://example.com/b', label: exact60});
  assert.equal(ok.ok, true);
  assert.equal((await refs.snapshot(WHO)).urls[0].label, exact60);
});

test('GG11: URL 길이 상한(512)은 new URL(raw).href 정규화 뒤 일관되게 검사한다(한글 URL 핀 유실 방지)', async t => {
  // 한글 60자 → 원문은 80자지만 퍼센트 인코딩 뒤 560자(> 512) → 스냅샷과 pinOf 모두 동일하게 거부('')
  const tooLongKo = 'https://example.com/' + '가'.repeat(60);
  assert.ok(tooLongKo.length < 500 && new URL(tooLongKo).href.length > 512);
  assert.equal(Refs.safeRefUrl(tooLongKo), '');

  // 한글 50자 → 퍼센트 인코딩 뒤 470자(<= 512) → 스냅샷과 pinOf 모두 동일하게 보존
  const okKo = 'https://example.com/' + '가'.repeat(50);
  const expectedNorm = new URL(okKo).href;
  assert.ok(expectedNorm.length <= 512);
  assert.equal(Refs.safeRefUrl(okKo), expectedNorm);

  const base = temp(t);
  const archiveDir = path.join(base, 'archive');
  seedTrend(archiveDir, '2026-12-07', [{id: 'ko-ok', title: '한글 주소', url: okKo}, {id: 'ko-long', title: '긴 한글 주소', url: tooLongKo}]);
  const root = temp(t);
  const refs = Refs.createDesignRefs({root, archiveDir, archiveBaseDir: base, fetchSignals: null});
  const snap1 = await refs.snapshot(WHO);
  const okItem = snap1.trends.find(x => x.label === '한글 주소');
  const longItem = snap1.trends.find(x => x.label === '긴 한글 주소');
  assert.equal(okItem.url, expectedNorm);
  assert.equal(longItem.url, '');

  // 핀 뒤 보관함이 사라져도 okItem.url이 ''로 사라지지 않고 그대로 남는다
  assert.equal((await refs.select(WHO, {ids: [okItem.id]})).ok, true);
  await fsp.rm(archiveDir, {recursive: true, force: true});
  const snap2 = await refs.snapshot(WHO);
  assert.equal(snap2.trends[0].url, expectedNorm);

  // add()도 정규화 뒤 512자 초과 한글 URL은 VALUE로 거절한다
  assert.deepEqual((await refs.add(WHO, {url: tooLongKo})).code, 'VALUE');
});

test('GG12: trendsEmpty는 복원된 pinnedTrends를 포함한 실제 표시 트렌드 목록 기준으로 계산한다', async t => {
  const base = temp(t);
  const archiveDir = path.join(base, 'archive');
  seedTrend(archiveDir, '2026-12-06', [{id: 'pin-1', title: '고정 트렌드', url: 'https://trend.example.com/p'}]);
  const refs = Refs.createDesignRefs({root: temp(t), archiveDir, archiveBaseDir: base, fetchSignals: null});

  const snap1 = await refs.snapshot(WHO);
  assert.equal(snap1.trendsEmpty, false);
  const trendId = snap1.trends[0].id;
  assert.equal((await refs.select(WHO, {ids: [trendId]})).ok, true);

  // 보관함이 비어도 pinnedTrends가 표시되므로 trendsEmpty는 false
  await fsp.rm(archiveDir, {recursive: true, force: true});
  const snap2 = await refs.snapshot(WHO);
  assert.equal(snap2.trends.length, 1);
  assert.equal(snap2.trendsEmpty, false);

  // 선택 해제하면 표시 트렌드가 0건이므로 trendsEmpty는 true
  assert.equal((await refs.select(WHO, {ids: []})).ok, true);
  const snap3 = await refs.snapshot(WHO);
  assert.equal(snap3.trends.length, 0);
  assert.equal(snap3.trendsEmpty, true);
});

test('GG13 · GI1 · GI2: 저장된 refs list.json에 잘못된 URL · id · 비밀 URL이 섞여 있으면 CORRUPT로 멈추고 덮어쓰지 않는다', async t => {
  assert.equal(Refs.isValidSavedUrl('https://valid.example.com/home'), true);
  assert.equal(Refs.isValidSavedUrl('https://valid.example.com/cb?access_token=secret123'), false);
  assert.equal(Refs.isValidSavedUrl('https://valid.example.com/sk-proj-1234567890abcdef1234567890abcdef'), false);
  assert.equal(Refs.isValidSavedUrl('not-a-valid-url'), false);

  const root = temp(t);
  const refs = Refs.createDesignRefs({root, archiveDir: path.join(temp(t), 'none'), fetchSignals: null});
  const listFile = path.join(C.memberRoot(root, WHO.subjectHash), 'refs', 'list.json');
  await fsp.mkdir(path.dirname(listFile), {recursive: true});

  const malformedDocs = [
    JSON.stringify({
      v: 1,
      selected: ['url-aaaaaaaaaaaa', 'url-bbbbbbbbbbbb'],
      urls: [
        {id: 'url-aaaaaaaaaaaa', url: 'not-a-valid-url', label: '', addedAt: 1, status: 'saved', signals: null},
        {id: 'url-bbbbbbbbbbbb', url: 'https://valid.example.com/home', label: '', addedAt: 2, status: 'saved', signals: null},
      ],
      pinnedTrends: [],
    }),
    JSON.stringify({
      v: 1,
      selected: [],
      urls: [{id: 'bad-id', url: 'https://valid.example.com/home', label: '', addedAt: 1, status: 'saved', signals: null}],
      pinnedTrends: [],
    }),
    JSON.stringify({
      v: 1,
      selected: ['url-cccccccccccc'],
      urls: [{id: 'url-cccccccccccc', url: 'https://valid.example.com/cb?access_token=leak123', label: '', addedAt: 1, status: 'saved', signals: null}],
      pinnedTrends: [],
    }),
    JSON.stringify({
      v: 1,
      selected: [],
      urls: [{id: 'url-dddddddddddd', url: 'https://valid.example.com/k/sk-proj-1234567890abcdef1234567890abcdef', label: '', addedAt: 1, status: 'saved', signals: null}],
      pinnedTrends: [],
    }),
  ];
  for (const body of malformedDocs) {
    await fsp.writeFile(listFile, body);
    await assert.rejects(refs.snapshot(WHO, {canonBrief: {industry: ['서비스']}}), e => e.code === 'CORRUPT', body);
    await assert.rejects(refs.selectedSignals(WHO), e => e.code === 'CORRUPT', body);
    await assert.rejects(refs.autoPick(WHO, {canonBrief: {industry: ['베이커리'], brandMood: '따뜻한'}}), e => e.code === 'CORRUPT', body);
    assert.equal(await fsp.readFile(listFile, 'utf8'), body, '손상/비밀 URL이 있는 list.json을 덮어쓰지 않는다');
  }
});

// ═══════════════════════════════════════════════════════════════
// D. R3 회귀: 바인더(GD1~GD15), 브랜드(GE1~GE5), 참고(GI1~GI3, GI5~GI7)
// ═══════════════════════════════════════════════════════════════

test('GD1 · GD7: Windows ACL 제한 실패 시 본문을 쓰지 않고 ACL_FAILED를 반환하며 임시 파일을 남기지 않는다', async t => {
  const base = temp(t);
  const tmpFile = path.join(base, 'secret.tmp');
  await assert.rejects(
    Binder.writePrivateTempFile(tmpFile, 'sdt_never_write', 0o600, {platform: 'win32', restrictAcl: async () => false}),
    e => e.code === 'ACL_FAILED',
  );
  assert.equal(fs.existsSync(tmpFile), false, '실패한 임시 파일은 즉시 지워진다');

  await assert.rejects(
    Binder.writePrivateTempFile(tmpFile, 'sdt_err', 0o600, {platform: 'win32', restrictAcl: async () => { throw new Error('acl boom'); }}),
    /acl boom/,
  );
  assert.equal(fs.existsSync(tmpFile), false);

  if (WIN) {
    const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: 'win32'};
    const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
    await fsp.mkdir(path.dirname(cursor), {recursive: true});
    await fsp.writeFile(cursor, '{"mcpServers":{}}\n');
    const res = await Binder.bindHost({
      hostId: 'cursor', token: 'sdt_acl_fail', nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE,
      socketPath: '\\\\.\\pipe\\gd1', envOpts, hooks: {restrictAcl: async () => false},
    });
    assert.deepEqual([res.ok, res.code], [false, 'ACL_FAILED']);
    assert.equal(await fsp.readFile(cursor, 'utf8'), '{"mcpServers":{}}\n');
    assert.deepEqual((await fsp.readdir(path.dirname(cursor))).filter(n => n.endsWith('.tmp')), []);
  }
});

test('GD2: Codex TOML의 __proto__ · constructor · prototype 키를 거부해 프로토타입 오염을 차단한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gd2.sock', packaged: false, envOpts};
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});

  const payloads = [
    '[mcp_servers.synk_design]\ncommand = "node"\n[mcp_servers.synk_design.__proto__]\npolluted_gd2 = true\n',
    '[mcp_servers.synk_design]\ncommand = "node"\n[mcp_servers.synk_design.constructor.prototype]\npolluted_gd2 = true\n',
    '[mcp_servers.synk_design]\ncommand = "node"\nenv = { __proto__ = { polluted_gd2 = true } }\n',
    '[mcp_servers.synk_design]\ncommand = "node"\nprototype.polluted_gd2 = true\n',
  ];
  for (const toml of payloads) {
    await fsp.writeFile(codex, toml);
    const read = await Binder.readBoundEntry('codex', envOpts);
    assert.deepEqual([read.exists, read.error], [false, 'INVALID_CONFIG'], toml);
    const res = await Binder.bindHost({hostId: 'codex', token: 'sdt_gd2', ...opts});
    assert.deepEqual([res.ok, res.code], [false, 'INVALID_CONFIG'], toml);
    assert.equal(({}).polluted_gd2, undefined, 'Object.prototype이 오염되지 않는다');
  }
});

test('GD3: JSON/JSONC 호스트 재연결도 기존 추가 속성과 사용자 env를 보존하고 롤백 시 원복한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gd3-new.sock', packaged: false, envOpts};

  for (const hostId of ['cursor', 'claude_cli']) {
    const file = Binder.resolveHostConfigPath(hostId, envOpts);
    await fsp.mkdir(path.dirname(file), {recursive: true});
    const orig = {
      mcpServers: {
        synk_design: {
          command: '/old/node',
          args: ['/old/server.cjs'],
          timeout: 45,
          disabled: false,
          env: {
            SYNK_DESIGN_TOKEN: 'sdt_old_json',
            SYNK_DESIGN_SOCKET: '/tmp/gd3-old.sock',
            USER_CUSTOM: 'keep-json',
          },
        },
      },
    };
    await fsp.writeFile(file, JSON.stringify(orig, null, 2) + '\n');
    const bound = await Binder.bindHost({hostId, token: 'sdt_new_json', ...opts});
    assert.equal(bound.ok, true, hostId);
    const after = (await Binder.readBoundEntry(hostId, envOpts)).entry;
    assert.equal(after.command, process.execPath);
    assert.deepEqual(after.args, [SERVER_FILE]);
    assert.equal(after.timeout, 45);
    assert.equal(after.disabled, false);
    assert.equal(after.env.USER_CUSTOM, 'keep-json');
    assert.equal(after.env.SYNK_DESIGN_TOKEN, 'sdt_new_json');
    assert.equal(after.env.SYNK_DESIGN_SOCKET_PATH, '/tmp/gd3-new.sock');
    assert.equal(after.env.SYNK_DESIGN_SOCKET, '/tmp/gd3-new.sock');
    assert.deepEqual(bound.previous, orig.mcpServers.synk_design);

    const restored = await Binder.restoreHostEntry({hostId, entry: bound.previous, onlyIfToken: 'sdt_new_json', envOpts});
    assert.equal(restored.ok, true, hostId);
    assert.deepEqual((await Binder.readBoundEntry(hostId, envOpts)).entry, orig.mcpServers.synk_design);
  }
});

test('GD4 · GD5 · GD15: beforeRename 일회성 충돌은 재시도로 병합 성공하고, 커밋 뒤 다른 키만 바뀐 경우에도 성공 처리한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gd45.sock', packaged: false, envOpts};
  const gem = Binder.resolveHostConfigPath('gemini_cli', envOpts);
  await fsp.mkdir(path.dirname(gem), {recursive: true});
  await fsp.writeFile(gem, '{"theme":"dark"}\n');

  // GD4 · GD15: beforeRename에서 1회 외부 편집이 일어나면 CONFLICT를 잡아 재읽기 · 재병합 후 성공한다
  let beforeCalls = 0;
  const retried = await Binder.bindHost({
    hostId: 'gemini_cli', token: 'sdt_gd4_ok', ...opts,
    hooks: {beforeRename: async () => { if (beforeCalls++ === 0) await fsp.writeFile(gem, '{"theme":"emerald"}\n'); }},
  });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  assert.equal(beforeCalls, 2);
  const parsed1 = Binder.parseHostJson(await fsp.readFile(gem, 'utf8'), 'gemini_cli');
  assert.equal(parsed1.theme, 'emerald');
  assert.equal(parsed1.mcpServers.synk_design.env.SYNK_DESIGN_TOKEN, 'sdt_gd4_ok');

  // GD5: 커밋 직후 외부 호스트가 다른 키(theme)만 수정해도 synk_design 항목/토큰이 그대로면 성공으로 본다
  const postOtherKey = await Binder.bindHost({
    hostId: 'gemini_cli', token: 'sdt_gd5_live', ...opts,
    hooks: {
      afterRename: async () => {
        const cur = JSON.parse(await fsp.readFile(gem, 'utf8'));
        cur.theme = 'solarized';
        await fsp.writeFile(gem, JSON.stringify(cur, null, 2) + '\n');
      },
    },
  });
  assert.equal(postOtherKey.ok, true, JSON.stringify(postOtherKey));
  const parsed2 = Binder.parseHostJson(await fsp.readFile(gem, 'utf8'), 'gemini_cli');
  assert.equal(parsed2.theme, 'solarized');
  assert.equal(parsed2.mcpServers.synk_design.env.SYNK_DESIGN_TOKEN, 'sdt_gd5_live');

  // 커밋 직후 외부 호스트가 synk_design 자체를 덮어써 우리 토큰이 사라졌다면 CONFLICT
  const postClobbered = await Binder.bindHost({
    hostId: 'gemini_cli', token: 'sdt_gd5_lost', ...opts,
    hooks: {afterRename: () => fsp.writeFile(gem, '{"theme":"clobbered"}\n')},
  });
  assert.deepEqual([postClobbered.ok, postClobbered.code], [false, 'CONFLICT']);
});

test('GD6: restoreHostEntry 롤백 시 바인드 이후 사용자가 바꾼 추가 키 · 사용자 env를 덮어쓰지 않고 보존한다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gd6.sock', packaged: false, envOpts};
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});

  await fsp.writeFile(codex, [
    '[mcp_servers.synk_design]',
    'command = "/old/node"',
    'args = ["/old/server.cjs"]',
    'startup_timeout_sec = 45',
    '',
    '[mcp_servers.synk_design.env]',
    'SYNK_DESIGN_TOKEN = "sdt_old_6"',
    'KEEP = "v1"',
    '',
  ].join('\n'));
  const bound = await Binder.bindHost({hostId: 'codex', token: 'sdt_new_6', ...opts});
  assert.equal(bound.ok, true);

  // 바인드 직후 사용자가 startup_timeout_sec을 90으로 바꾸고 USER_ADDED를 추가
  const edited = (await fsp.readFile(codex, 'utf8'))
    .replace('startup_timeout_sec = 45', 'startup_timeout_sec = 90')
    .replace('KEEP = "v1"', 'KEEP = "v1"\nUSER_ADDED = "hello"');
  await fsp.writeFile(codex, edited);

  const restored = await Binder.restoreHostEntry({hostId: 'codex', entry: bound.previous, onlyIfToken: 'sdt_new_6', envOpts});
  assert.equal(restored.ok, true);
  const after = (await Binder.readBoundEntry('codex', envOpts)).entry;
  assert.equal(after.command, '/old/node');
  assert.deepEqual(after.args, ['/old/server.cjs']);
  assert.equal(after.env.SYNK_DESIGN_TOKEN, 'sdt_old_6');
  assert.equal(after.env.SYNK_DESIGN_SOCKET_PATH, undefined);
  assert.equal(after.startup_timeout_sec, 90, '사용자가 바꾼 추가 키를 보존한다');
  assert.equal(after.env.USER_ADDED, 'hello', '사용자가 추가한 env 키를 보존한다');

  // 최초 바인드(entry: null) 롤백에서도 사용자가 추가한 extra 필드가 있으면 통째로 지우지 않고 관리 env만 제거한다
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  await fsp.mkdir(path.dirname(cursor), {recursive: true});
  await fsp.writeFile(cursor, '{"mcpServers":{}}\n');
  const firstBind = await Binder.bindHost({hostId: 'cursor', token: 'sdt_first_6', ...opts});
  assert.equal(firstBind.ok, true);
  const curJson = JSON.parse(await fsp.readFile(cursor, 'utf8'));
  curJson.mcpServers.synk_design.timeout = 120;
  curJson.mcpServers.synk_design.env.MY_FLAG = 'yes';
  await fsp.writeFile(cursor, JSON.stringify(curJson, null, 2) + '\n');

  const rbFirst = await Binder.restoreHostEntry({hostId: 'cursor', entry: null, onlyIfToken: 'sdt_first_6', envOpts});
  assert.equal(rbFirst.ok, true);
  const afterFirst = (await Binder.readBoundEntry('cursor', envOpts)).entry;
  assert.equal(afterFirst.timeout, 120);
  assert.equal(afterFirst.env.MY_FLAG, 'yes');
  assert.equal(afterFirst.env.SYNK_DESIGN_TOKEN, undefined);
});

test('GD8: 잘못된 UTF-8 바이트가 든 설정 파일은 INVALID_ENCODING으로 중단하고 원본과 백업을 손상하지 않는다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  await fsp.mkdir(path.dirname(cursor), {recursive: true});
  const badBytes = Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x20, 0x22, 0x80, 0xff, 0x22, 0x7d]);
  await fsp.writeFile(cursor, badBytes);

  const read = await Binder.readBoundEntry('cursor', envOpts);
  assert.deepEqual([read.exists, read.error], [false, 'INVALID_ENCODING']);
  const res = await Binder.bindHost({hostId: 'cursor', token: 'sdt_gd8', nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gd8.sock', envOpts});
  assert.deepEqual([res.ok, res.code], [false, 'INVALID_ENCODING']);
  assert.deepEqual(await fsp.readFile(cursor), badBytes, '원본 바이트를 건드리지 않는다');
  assert.equal(fs.existsSync(`${cursor}.synk-design.bak`), false, '깨진 인코딩 백업을 만들지 않는다');
});

test('GD9: Codex 경로는 유효한 절대 경로 CODEX_HOME을 우선하고, 상대/빈 값이면 ~/.codex/config.toml로 폴백한다', t => {
  const base = temp(t);
  const customCodex = path.join(base, 'custom-codex');
  assert.equal(
    Binder.resolveHostConfigPath('codex', {homeDir: base, env: {CODEX_HOME: customCodex}}),
    path.join(customCodex, 'config.toml'),
  );
  assert.equal(
    Binder.resolveHostConfigPath('codex', {homeDir: base, env: {CODEX_HOME: 'relative/codex'}}),
    path.join(base, '.codex', 'config.toml'),
  );
  assert.equal(
    Binder.resolveHostConfigPath('codex', {homeDir: base, env: {CODEX_HOME: '   '}}),
    path.join(base, '.codex', 'config.toml'),
  );
  const prev = process.env.CODEX_HOME;
  t.after(() => { if (prev === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = prev; });
  process.env.CODEX_HOME = customCodex;
  assert.equal(Binder.resolveHostConfigPath('codex', {homeDir: base}), path.join(customCodex, 'config.toml'));
});

test('GD10 · GD11: Codex 배열 표([[mcp_servers.synk_design.*]])를 원문 보존하고, 다음 서버 앞 # 주석을 지우지 않는다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: '/tmp/gd10.sock', packaged: false, envOpts};
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});

  const toml = [
    'model = "gpt-5"',
    '',
    '[mcp_servers.synk_design]',
    'command = "/old/node"',
    'args = ["/old/server.cjs"]',
    '',
    '[mcp_servers.synk_design.env]',
    'SYNK_DESIGN_TOKEN = "sdt_old_arr"',
    '',
    '[[mcp_servers.synk_design.hooks]]',
    'name = "first"',
    'cmd = "a"',
    '',
    '[[mcp_servers.synk_design.hooks]]',
    'name = "second"',
    'cmd = "b"',
    '',
    '# 다음 서버(other)를 설명하는 주석',
    '[mcp_servers.other]',
    'command = "z"',
    '',
  ].join('\n');
  await fsp.writeFile(codex, toml);

  const bound = await Binder.bindHost({hostId: 'codex', token: 'sdt_new_arr', ...opts});
  assert.equal(bound.ok, true, JSON.stringify(bound));
  const afterBind = await fsp.readFile(codex, 'utf8');
  assert.doesNotThrow(() => Binder.validateToml(afterBind));
  assert.equal((afterBind.match(/\[\[mcp_servers\.synk_design\.hooks\]\]/g) || []).length, 2, '두 배열 표 요소가 평탄화되지 않고 모두 남는다');
  assert.match(afterBind, /name = "first"/);
  assert.match(afterBind, /name = "second"/);
  assert.match(afterBind, /# 다음 서버\(other\)를 설명하는 주석\r?\n\[mcp_servers\.other\]/, '다음 표 앞 주석이 보존된다');

  // 해제 시에도 다음 서버 앞 주석은 그대로 보존된다
  assert.equal((await Binder.unbindHost({hostId: 'codex', envOpts})).ok, true);
  const afterUnbind = await fsp.readFile(codex, 'utf8');
  assert.doesNotThrow(() => Binder.validateToml(afterUnbind));
  assert.match(afterUnbind, /# 다음 서버\(other\)를 설명하는 주석\r?\n\[mcp_servers\.other\]/);
  assert.doesNotMatch(afterUnbind, /synk_design/);

  // [[mcp_servers.synk_design]] 자체 배열 표는 INVALID_CONFIG로 안전 실패
  await fsp.writeFile(codex, '[[mcp_servers.synk_design]]\ncommand = "x"\n');
  const badArr = await Binder.bindHost({hostId: 'codex', token: 'sdt_bad_arr', ...opts});
  assert.deepEqual([badArr.ok, badArr.code], [false, 'INVALID_CONFIG']);
});

test('GD12 · GD13 · GD14: 빈 args · 임의 스크립트 · enabled=false · 깨진 TOML은 connected로 오판하지 않는다', async t => {
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform};
  const otherJs = path.join(base, 'other.js');
  await fsp.writeFile(otherJs, '// not the mcp proxy\n');

  // GD12: args 없음 · 빈 args · 임의 .js 스크립트는 모두 false
  assert.equal(Binder.proxyScriptRunnable({command: process.execPath}), false);
  assert.equal(Binder.proxyScriptRunnable({command: process.execPath, args: []}), false);
  assert.equal(Binder.proxyScriptRunnable({command: process.execPath, args: [otherJs]}), false);
  assert.equal(Binder.proxyScriptRunnable({command: process.execPath, args: [SERVER_FILE]}), true);

  const token = 'sdt_gd1234';
  const claude = Binder.resolveHostConfigPath('claude_cli', envOpts);
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});
  const tokens = [
    {token_id: 't-cl', token_sha256: C.sha256Hex(token), host_id: 'claude_cli', subject_hash: WHO.subjectHash, wipe_epoch: 0},
    {token_id: 't-cx', token_sha256: C.sha256Hex(token), host_id: 'codex', subject_hash: WHO.subjectHash, wipe_epoch: 0},
  ];

  await fsp.writeFile(claude, JSON.stringify({mcpServers: {synk_design: {command: process.execPath, args: [], env: {SYNK_DESIGN_TOKEN: token}}}}));
  let st = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
  assert.equal(st.find(h => h.id === 'claude_cli').status, 'disconnected');

  await fsp.writeFile(claude, JSON.stringify({mcpServers: {synk_design: {command: process.execPath, args: [otherJs], env: {SYNK_DESIGN_TOKEN: token}}}}));
  st = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
  assert.equal(st.find(h => h.id === 'claude_cli').status, 'disconnected');

  // GD13: Codex enabled = false → disconnected
  await fsp.writeFile(codex, [
    '[mcp_servers.synk_design]',
    `command = ${JSON.stringify(process.execPath)}`,
    `args = [${JSON.stringify(SERVER_FILE)}]`,
    'enabled = false',
    '',
    '[mcp_servers.synk_design.env]',
    `SYNK_DESIGN_TOKEN = "${token}"`,
    '',
  ].join('\n'));
  st = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
  assert.equal(st.find(h => h.id === 'codex').status, 'disconnected');

  // GD14: 중복 최상위 키로 깨진 Codex TOML → readBoundEntry 에러 + disconnected
  await fsp.writeFile(codex, [
    'model = "gpt-5"',
    'model = "gpt-4"',
    '[mcp_servers.synk_design]',
    `command = ${JSON.stringify(process.execPath)}`,
    `args = [${JSON.stringify(SERVER_FILE)}]`,
    '[mcp_servers.synk_design.env]',
    `SYNK_DESIGN_TOKEN = "${token}"`,
    '',
  ].join('\n'));
  const badRead = await Binder.readBoundEntry('codex', envOpts);
  assert.deepEqual([badRead.exists, badRead.error], [false, 'INVALID_CONFIG']);
  st = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, envOpts});
  assert.equal(st.find(h => h.id === 'codex').status, 'disconnected');
});

test('GE1 · GE2: 브랜드 generate는 저장된 list.about override를 정본보다 먼저 유지하고, importOffice는 개인 식별자를 가린다', async t => {
  const root = temp(t);
  const userData = temp(t, 'sd-office-');
  const llm = fakeBrandLlm();
  const brand = Brand.createDesignBrand({root, llm, userData});

  // GE1: 1차 생성에서 저장한 override를 2차 생성(about: {} 또는 일부 필드만 전달)에서도 유지한다
  const g1 = await brand.generate(WHO, {about: {brandName: '내브랜드', work: '동네 빵집', avoidColors: '보라색'}});
  assert.equal(g1.ok, true);
  const canon = {brandName: '정본브랜드', industry: ['카페'], targetCustomers: ['20대 직장인']};
  const g2 = await brand.generate(WHO, {about: {audienceMood: '차분한'}, canonBrief: canon});
  assert.equal(g2.ok, true);
  assert.equal(g2.run.about.brandName, '내브랜드', '저장된 brandName override가 정본에 덮이지 않는다');
  assert.equal(g2.run.about.work, '동네 빵집');
  assert.equal(g2.run.about.avoidColors, '보라색');
  assert.equal(g2.run.about.audienceMood, '차분한');
  assert.equal(g2.run.about.target, '20대 직장인', '비어 있던 target은 정본에서 채운다');
  const snap = await brand.snapshot(WHO, {canonBrief: canon});
  assert.equal(snap.about.brandName, '내브랜드');
  assert.equal(snap.about.avoidColors, '보라색');
  assert.equal(snap.about.audienceMood, '차분한');
  assert.equal(snap.about.target, '', '정본에서 채운 칸은 override로 저장하지 않는다');

  // GE2: 사무실 확정 키트에 전화번호 · 이메일 · 경로가 들어 있어도 importOffice 시 C.scrub을 거쳐 저장한다
  const deptDir = path.join(userData, 'Office', WHO.id, 'features', 'branding', 'dept01');
  await fsp.mkdir(deptDir, {recursive: true});
  const baseOpt = brandOption('A');
  const officeReadId = '20261208T010203Z-11111111-2222-3333-4444-555555555555';
  const officeKit = {
    ...baseOpt,
    id: 'abcdef123456',
    v: 1,
    readId: officeReadId,
    brandName: '달빛 010-9876-5432',
    name: '공방 hong@office.test',
    summary: '자료 C:\\Users\\officeuser\\brand.pdf 요약',
    tagline: '문의 contact@office.test',
    voice: '안내 /Users/macuser/guide.md 말투',
    confirmedAt: 1000,
    updatedAt: 1000,
  };
  await fsp.writeFile(path.join(deptDir, 'list.json'), JSON.stringify({
    v: 1,
    about: {brandName: '', work: '', target: '', audienceMood: '', avoidColors: ''},
    selected: {readId: officeReadId, optionId: 'abcdef123456'},
    custom: null,
    activeKit: officeKit,
    pending: null,
    lastError: null,
  }));
  const imp = await brand.importOffice(WHO);
  assert.equal(imp.ok, true, JSON.stringify(imp));
  assert.deepEqual([imp.kit.slogan, imp.kit.fonts], [imp.kit.tagline, imp.kit.typography]);
  const saved = await fsp.readFile(path.join(C.memberRoot(root, WHO.subjectHash), 'brand', 'list.json'), 'utf8');
  for (const leak of [/9876-5432/, /hong@office\.test/, /officeuser/, /contact@office\.test/, /macuser/]) {
    assert.doesNotMatch(saved, leak);
  }
  assert.match(imp.kit.brandName, /\[가림\]/);
});

test('GE3 · GE4 · GE5: list.json 누락+kits 존재 시 CORRUPT, 손상 activeKit 시 CORRUPT, 로그아웃 시 dropped/orphan 미삭제', async t => {
  const root = temp(t);
  const brand = Brand.createDesignBrand({root, llm: fakeBrandLlm()});
  const first = await brand.generate(WHO, {about: {work: '공방'}});
  assert.equal(first.ok, true);
  const bDir = path.join(C.memberRoot(root, WHO.subjectHash), 'brand');
  const kitsDir = path.join(bDir, 'kits');
  const listFile = path.join(bDir, 'list.json');
  const firstKitFile = path.join(kitsDir, `${first.run.id}.json`);

  // GE4: activeKit이 손상/상위 버전이면 activeKit: null로 지우지 않고 CORRUPT
  const origList = JSON.parse(await fsp.readFile(listFile, 'utf8'));
  const badActive = JSON.stringify({...origList, activeKit: {v: 2, id: 'abcdef123456', code: 'A'}});
  await fsp.writeFile(listFile, badActive);
  await assert.rejects(brand.snapshot(WHO), e => e.code === 'CORRUPT');
  await assert.rejects(brand.generate(WHO, {about: {work: '공방'}}), e => e.code === 'CORRUPT');
  assert.equal(await fsp.readFile(listFile, 'utf8'), badActive);

  // GE3: list.json이 ENOENT인데 kits/*.json이 남아 있으면 CORRUPT로 멈추고 기존 kits/ 파일을 지우지 않는다
  await fsp.unlink(listFile);
  await assert.rejects(brand.snapshot(WHO), e => e.code === 'CORRUPT');
  await assert.rejects(brand.generate(WHO, {about: {work: '공방'}}), e => e.code === 'CORRUPT');
  assert.equal(fs.existsSync(firstKitFile), true, '복구 가능한 kits/*.json이 살아 남는다');

  // GE5: MAX_KITS 초과 + 고아 파일이 있는 상태에서 list.json 커밋 직후 로그아웃되면 dropped/orphan을 지우지 않는다
  const root2 = temp(t);
  const b2 = Brand.createDesignBrand({root: root2, llm: fakeBrandLlm()});
  const ids = [];
  for (let i = 0; i < Brand.MAX_KITS; i++) {
    const r = await b2.generate(WHO, {about: {work: `공방 ${i}`}});
    assert.equal(r.ok, true);
    ids.push(r.run.id);
  }
  const kitsDir2 = path.join(C.memberRoot(root2, WHO.subjectHash), 'brand', 'kits');
  const orphanFile = path.join(kitsDir2, 'kit-orphan00-12345678.json');
  await fsp.writeFile(orphanFile, '{"orphan":true}\n');
  const oldestFile = path.join(kitsDir2, `${ids[0]}.json`);
  assert.equal(fs.existsSync(oldestFile), true);

  // list.json 커밋 직후(내용에 '마지막' 반영 직후) 세션이 끊기면 dropped/orphan을 지우지 않는다
  const listFile2 = path.join(C.memberRoot(root2, WHO.subjectHash), 'brand', 'list.json');
  const stopped = await b2.generate(WHO, {about: {work: '마지막'}, isCurrent: () => !fs.readFileSync(listFile2, 'utf8').includes('마지막')});
  assert.deepEqual([stopped.ok, stopped.code], [false, 'AUTH_CHANGED']);
  assert.equal(fs.existsSync(oldestFile), true, '로그아웃 뒤 dropped 키트 파일을 지우지 않는다');
  assert.equal(fs.existsSync(orphanFile), true, '로그아웃 뒤 orphan 키트 파일을 지우지 않는다');

  // Fable r4 설계검토 P1: 첫 브랜드 키트 생성에서 앵커 · 키트 파일 작성 직후 로그아웃돼도 다음 열기와 저장이 CORRUPT로 잠기지 않는다
  const root3 = temp(t);
  const b3 = Brand.createDesignBrand({root: root3, llm: fakeBrandLlm()});
  const kitsDir3 = path.join(C.memberRoot(root3, WHO.subjectHash), 'brand', 'kits');
  const aborted = await b3.generate(WHO, {about: {work: '첫 공방'}, isCurrent: () => !(fs.existsSync(kitsDir3) && fs.readdirSync(kitsDir3).some(n => n.endsWith('.json')))});
  assert.deepEqual([aborted.ok, aborted.code], [false, 'AUTH_CHANGED']);
  assert.equal((await b3.snapshot(WHO)).run, null, '첫 저장 중단 뒤에도 CORRUPT 없이 열림');
  const recovered = await b3.generate(WHO, {about: {work: '첫 공방'}});
  assert.equal(recovered.ok, true, '다음 저장 성공');
});

test('GI3: createSignalFetcher는 ok 응답의 finalUrl도 비밀 쿼리 · 자격증명 · 비HTTPS를 차단한다', async t => {
  const noArchive = path.join(temp(t), 'none');
  const cases = [
    ['https://public.example.com/cb?access_token=tok123', 'SECRET_DETECTED'],
    ['https://public.example.com/cb?authToken=tok123', 'SECRET_DETECTED'],
    ['https://public.example.com/k/sk-proj-1234567890abcdef1234567890abcdef', 'SECRET_DETECTED'],
    ['https://user:pass@public.example.com/page', 'URL_BLOCKED'],
    ['http://public.example.com/page', 'URL_BLOCKED'],
    ['https://127.0.0.1/page', 'URL_BLOCKED'],
  ];
  for (const [finalUrl, expectedCode] of cases) {
    const fakeFetcher = {newRun: () => ({read: async () => ({status: 'ok', finalUrl, text: '<html><title>ok</title></html>'})})};
    const refs = Refs.createDesignRefs({root: temp(t), archiveDir: noArchive, fetchSignals: Refs.createSignalFetcher({fetcher: fakeFetcher})});
    const res = await refs.add(WHO, {url: 'https://start.example.com/'});
    assert.deepEqual([res.ok, res.code], [false, expectedCode], finalUrl);
    assert.equal((await refs.snapshot(WHO)).urls.length, 0);
  }
});

test('GI5 · GI6 · GI7: avoidStyle 바탕 매칭, 1글자 도메인 토큰("앱"), flight→light 단어 경계 오매칭 방지', () => {
  // GI5: avoidStyle의 다크/dark/black → background:'dark' 감점, 라이트/밝은/white → background:'light' 감점
  const darkAvoid = Refs.recommendReferencesForCanon({avoidStyle: '다크'}, Refs.PRESETS);
  const darkPreset = darkAvoid.find(r => r.id === 'dark_tech');
  assert.equal(darkPreset.score, 0, '다크 회피 시 dark_tech가 감점된다');
  assert.ok(darkAvoid.filter(r => r.id !== 'dark_tech').every(r => r.score === 30));

  const customDark = [{id: 'u1', kind: 'url', label: 'Linear', layout: 'grid', background: 'dark', tags: ['saas'], colors: ['#111111']}];
  assert.equal(Refs.recommendReferencesForCanon({avoidStyle: 'black'}, customDark)[0].score, 0);

  const lightAvoid = Refs.recommendReferencesForCanon({avoidStyle: '라이트'}, Refs.PRESETS);
  assert.equal(lightAvoid.find(r => r.id === 'dark_tech').score, 30);
  assert.equal(lightAvoid.find(r => r.id === 'warm_craft').score, 0, '라이트 회피 시 light 바탕 프리셋이 감점된다');

  // GI6: 한 글자 도메인 토큰('앱')은 dark_tech 프리셋 태그와 정확히 매칭되고, '뷰'는 '뷰티'에 오매칭되지 않는다
  const appRanked = Refs.recommendReferencesForCanon({industry: ['앱']}, Refs.PRESETS);
  assert.equal(appRanked[0].id, 'dark_tech');
  assert.equal(appRanked[0].score, 45);
  assert.ok(appRanked[0].reasons.some(r => r.includes('앱')));
  const viewRanked = Refs.recommendReferencesForCanon({industry: ['뷰']}, Refs.PRESETS);
  assert.equal(viewRanked.find(r => r.id === 'modern_studio').score, 30, '1글자 뷰가 뷰티에 부분 문자열 오매칭되지 않는다');

  // GI7: 'flight' · 'delight' · 'knight'는 영문 단어 경계로 light/night에 오매칭되지 않는다
  for (const mood of ['flight booking', 'delightful', 'knight']) {
    const ranked = Refs.recommendReferencesForCanon({brandMood: mood}, Refs.PRESETS);
    assert.ok(ranked.every(r => r.score === 30), `${mood}가 light/dark로 오매칭됨: ${JSON.stringify(ranked)}`);
  }
});

// ═══════════════════════════════════════════════════════════════
// E. R4 회귀: 바인더(GC1~GC10, Carbon-C1), 브랜드(GD1~GD6), 참고(GD3, GH1~GH7)
// ═══════════════════════════════════════════════════════════════

test('R4-Binder (GC1~GC10, Carbon-C1): 소유권·교체경합·previous고정·권한·환경경로·비활성해제·소켓·저장Node·64비트정수', async t => {
  const base = temp(t);
  const sockA = POSIX ? '/tmp/r4-a.sock' : '\\\\.\\pipe\\synk-r4-a';
  const sockB = POSIX ? '/tmp/r4-b.sock' : '\\\\.\\pipe\\synk-r4-b';
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform, env: {}};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: sockA, packaged: false, envOpts};

  // GC5 · GC6: CLAUDE_CONFIG_DIR / GEMINI_CLI_HOME 분리 프로필 경로 일관 사용 및 상대경로 폴백
  const claudeWork = path.join(base, 'claude-work');
  const gemWork = path.join(base, 'gemini-work');
  const profEnv = {...envOpts, env: {CLAUDE_CONFIG_DIR: claudeWork, GEMINI_CLI_HOME: gemWork}};
  assert.equal(Binder.resolveHostConfigPath('claude_cli', profEnv), path.join(claudeWork, '.claude.json'));
  assert.equal(Binder.resolveHostConfigPath('gemini_cli', profEnv), path.join(gemWork, '.gemini', 'settings.json'));
  assert.equal(Binder.resolveHostConfigPath('claude_cli', {...envOpts, env: {CLAUDE_CONFIG_DIR: 'rel/dir'}}), path.join(base, '.claude.json'));
  assert.equal(Binder.resolveHostConfigPath('gemini_cli', {...envOpts, env: {GEMINI_CLI_HOME: 'rel/dir'}}), path.join(base, '.gemini', 'settings.json'));
  assert.equal((await Binder.bindHost({hostId: 'claude_cli', token: 'sdt_prof_c', ...opts, envOpts: profEnv})).ok, true);
  assert.equal((await Binder.bindHost({hostId: 'gemini_cli', token: 'sdt_prof_g', ...opts, envOpts: profEnv})).ok, true);
  assert.equal(fs.existsSync(path.join(claudeWork, '.claude.json')), true);
  assert.equal(fs.existsSync(path.join(base, '.claude.json')), false);
  assert.equal(fs.existsSync(path.join(gemWork, '.gemini', 'settings.json')), true);
  assert.equal((await Binder.unbindHost({hostId: 'claude_cli', envOpts: profEnv})).ok, true);
  assert.equal((await Binder.unbindHost({hostId: 'gemini_cli', envOpts: profEnv})).ok, true);

  // GC1: 다른 회원 토큰이 이미 바인딩돼 있으면 ownedTokenHashes/verifyOwner 검사로 HOST_OWNED_BY_OTHER 거절
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  assert.equal((await Binder.bindHost({hostId: 'cursor', token: 'sdt_member_a', ...opts})).ok, true);
  const blocked = await Binder.bindHost({hostId: 'cursor', token: 'sdt_member_b', ...opts, ownedTokenHashes: new Set([C.sha256Hex('sdt_other_mine')])});
  assert.deepEqual([blocked.ok, blocked.code], [false, 'HOST_OWNED_BY_OTHER']);
  assert.equal((await Binder.readBoundEntry('cursor', envOpts)).entry.env.SYNK_DESIGN_TOKEN, 'sdt_member_a');
  const allowedOwn = await Binder.bindHost({hostId: 'cursor', token: 'sdt_member_a2', ...opts, ownedTokenHashes: new Set([C.sha256Hex('sdt_member_a')])});
  assert.equal(allowedOwn.ok, true);
  const allowedTakeover = await Binder.bindHost({hostId: 'cursor', token: 'sdt_member_b', ...opts, ownedTokenHashes: new Set(), allowTakeover: true});
  assert.equal(allowedTakeover.ok, true);

  // GC2: snapshotFileSync가 fd를 연 뒤 외부 호스트가 원자 교체하면 CONFLICT로 감지해 외부 저장을 덮지 않고 재병합
  const gem = Binder.resolveHostConfigPath('gemini_cli', envOpts);
  await fsp.mkdir(path.dirname(gem), {recursive: true});
  await fsp.writeFile(gem, '{"theme":"v1"}\n');
  let openSwap = 0;
  const raced = await Binder.bindHost({
    hostId: 'gemini_cli', token: 'sdt_gc2_ok', ...opts,
    hooks: {
      onCommitOpen: () => {
        if (openSwap++ === 0) {
          if (POSIX) {
            const ext = path.join(path.dirname(gem), 'ext-swap.tmp');
            fs.writeFileSync(ext, '{"theme":"external_saved"}\n');
            fs.renameSync(ext, gem);
          } else {
            fs.writeFileSync(gem, '{"theme":"external_saved"}\n');
          }
        }
      },
    },
  });
  assert.equal(raced.ok, true, JSON.stringify(raced));
  assert.equal(openSwap, 2);
  assert.equal(Binder.parseHostJson(await fsp.readFile(gem, 'utf8'), 'gemini_cli').theme, 'external_saved');

  // GC3: 첫 커밋(A→B) 직후 사용자가 timeout을 수정해 재시도해도 previous는 B가 아니라 원래 토큰 A로 고정
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});
  await fsp.writeFile(codex, '[mcp_servers.synk_design]\ncommand = "/old/node"\nargs = ["/old/s.cjs"]\nstartup_timeout_sec = 45\nbig_id = 9007199254740993\nneg_big = -9007199254740993\nratio = 1.0\n\n[mcp_servers.synk_design.env]\nSYNK_DESIGN_TOKEN = "sdt_tok_A"\n');
  let postEdit = 0;
  const gc3Res = await Binder.bindHost({
    hostId: 'codex', token: 'sdt_tok_B', ...opts,
    hooks: {
      afterRename: async () => {
        if (postEdit++ === 0) {
          const cur = await fsp.readFile(codex, 'utf8');
          await fsp.writeFile(codex, cur.replace('startup_timeout_sec = 45', 'startup_timeout_sec = 90'));
        }
      },
    },
  });
  assert.equal(gc3Res.ok, true, JSON.stringify(gc3Res));
  assert.equal(gc3Res.previous.env.SYNK_DESIGN_TOKEN, 'sdt_tok_A', '재시도 뒤에도 previous는 최초 교체 전 토큰 A 유지');
  const codexAfter = await fsp.readFile(codex, 'utf8');
  assert.match(codexAfter, /startup_timeout_sec = 90/);
  // GC10: 64비트 정수와 1.0 실수 원문 무손실 보존
  assert.match(codexAfter, /big_id = 9007199254740993/);
  assert.match(codexAfter, /neg_big = -9007199254740993/);
  assert.match(codexAfter, /ratio = 1\.0/);
  assert.equal((await Binder.restoreHostEntry({hostId: 'codex', entry: gc3Res.previous, onlyIfToken: 'sdt_tok_B', envOpts})).ok, true);
  const codexRolled = Binder.parseTomlServerEntry(await fsp.readFile(codex, 'utf8'));
  assert.equal(codexRolled.env.SYNK_DESIGN_TOKEN, 'sdt_tok_A');
  assert.equal(codexRolled.startup_timeout_sec, 90);

  // GC4: 최종 파일 소유자 불일치 · 0644 권한 강화 실패 · Windows 외부 재쓰기 ACL 실패 시 ACL_FAILED
  await assert.rejects(Binder.verifyFinalFilePermissions(codex, {exists: true, uid: 999, mode: 0o600}, {platform: 'linux', uid: 1000}), e => e.code === 'ACL_FAILED');
  await assert.rejects(Binder.verifyFinalFilePermissions(codex, {exists: true, uid: 1000, mode: 0o644}, {platform: 'linux', uid: 1000, chmodPost: async () => false}), e => e.code === 'ACL_FAILED');
  const tightened = await Binder.verifyFinalFilePermissions(codex, {exists: true, uid: 1000, mode: 0o644}, {
    platform: 'linux', uid: 1000, chmodPost: async () => true, resnapshot: () => ({exists: true, uid: 1000, mode: 0o600}),
  });
  assert.equal(tightened.mode, 0o600);
  await assert.rejects(Binder.verifyFinalFilePermissions(codex, {exists: true, sha256: 'diff'}, {platform: 'win32', expectedHash: 'want', restrictAcl: async () => false}), e => e.code === 'ACL_FAILED');

  // GC7 · Carbon-C1: disabled:true 재연결 시 해제되어 즉시 connected, 외부 차단 목록(disabledMcpServers/mcp.excluded)은 HOST_DISABLED
  await fsp.writeFile(cursor, JSON.stringify({mcpServers: {synk_design: {command: process.execPath, args: [SERVER_FILE], disabled: true, env: {SYNK_DESIGN_TOKEN: 'sdt_dis'}}}}) + '\n');
  const rebindCursor = await Binder.bindHost({hostId: 'cursor', token: 'sdt_enabled_now', ...opts});
  assert.equal(rebindCursor.ok, true);
  assert.notEqual((await Binder.readBoundEntry('cursor', envOpts)).entry.disabled, true);
  const tokens = [{token_id: 'tk1', token_sha256: C.sha256Hex('sdt_enabled_now'), host_id: 'cursor', subject_hash: WHO.subjectHash, wipe_epoch: 0}];
  // GC8 · GC9: 소켓 주소 불일치 → 재연결 필요(disconnected), 일치 + nodeAvailable:false → 저장된 command 실행 가능하므로 connected 유지(미연결 호스트만 node_missing)
  const stMismatch = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, socketPath: sockB, envOpts});
  assert.deepEqual([stMismatch.find(h => h.id === 'cursor').status, stMismatch.find(h => h.id === 'cursor').statusLabel], ['disconnected', '재연결 필요']);
  const stNoPathNode = await Binder.inspectHostStatuses({tokens, subjectHash: WHO.subjectHash, socketPath: sockA, nodeAvailable: false, envOpts});
  assert.equal(stNoPathNode.find(h => h.id === 'cursor').status, 'connected', '기존 유효 연결은 PATH nodeAvailable:false여도 connected');
  assert.equal(stNoPathNode.find(h => h.id === 'claude_cli').status, 'node_missing', '미연결 호스트만 node_missing');

  const claude = Binder.resolveHostConfigPath('claude_cli', envOpts);
  await fsp.writeFile(claude, JSON.stringify({disabledMcpServers: ['synk_design'], mcpServers: {}}) + '\n');
  assert.deepEqual((await Binder.bindHost({hostId: 'claude_cli', token: 'sdt_blk', ...opts})).code, 'HOST_DISABLED');
  await fsp.writeFile(gem, JSON.stringify({mcp: {excluded: ['synk_design']}, mcpServers: {}}) + '\n');
  assert.deepEqual((await Binder.bindHost({hostId: 'gemini_cli', token: 'sdt_blk2', ...opts})).code, 'HOST_DISABLED');
});

test('R4-Brand (GD1~GD6): office내보내기·checkpoint·상위정션·응답/사무실중첩가림·가림우선자르기', async t => {
  // GD1: office-feature-branding 내보내기 확인
  assert.deepEqual(BrandOffice.ABOUT_KEYS, ['brandName', 'work', 'target', 'audienceMood', 'avoidColors']);
  assert.equal(typeof BrandOffice.validOption, 'function');

  // GD6: 73자 브랜드명(60번째 글자에서 이메일 계정명이 끝나는 경우)도 원문 먼저 가려 계정명 잔류 차단
  const longName = '가'.repeat(55) + 'alice@example.com';
  assert.equal(longName.length, 72);
  const ov = Brand.overridesOf({brandName: longName});
  assert.doesNotMatch(ov.brandName, /alice/i);
  assert.match(ov.brandName, /\[가림\]/);
  const fromCanon = Brand.aboutFromCanon({}, {brandName: longName, industry: ['교육']});
  assert.doesNotMatch(fromCanon.brandName, /alice/i);
  assert.match(fromCanon.brandName, /\[가림\]/);

  // GD4: LLM 응답 중첩 필드(heroCopy.subline · typography.note · doList · dontList · keywords)의 개인정보를 가린 뒤 저장
  const root = temp(t);
  const userData = temp(t, 'sd-r4-office-');
  const piiLlm = {
    async runJson() {
      const opts3 = ['A', 'B', 'C'].map(code => {
        const o = brandOption(code);
        o.heroCopy.subline = '문의 model@leak.test 로 연락';
        o.typography.note = '참고 C:\\Users\\leakuser\\font.pdf';
        o.doList = ['연락처 010-2222-3333 사용 금지', '여백 확보'];
        o.dontList = ['메일 boss@leak.test 노출 금지', '과장 금지'];
        o.keywords = ['정돈', '신뢰', '문의 user@leak.test'];
        return o;
      });
      return {ok: true, provider: 'claude', value: {options: opts3}};
    },
  };
  const brand = Brand.createDesignBrand({root, llm: piiLlm, userData});
  const gen = await brand.generate(WHO, {about: {brandName: longName, work: '교육 플랫폼'}});
  assert.equal(gen.ok, true, JSON.stringify(gen));
  // Carbon-D2: generate/confirm/importOffice 반환 형태가 snapshot과 동일하게 readId · slogan · fonts를 싣는다
  assert.equal(gen.run.readId, gen.run.id);
  assert.deepEqual([gen.run.options[0].slogan, gen.run.options[0].fonts], [gen.run.options[0].tagline, gen.run.options[0].typography]);
  // Carbon-D3: confirm의 custom.brandName이 공백이면 run.about.brandName으로 폴백한다
  const conf = await brand.confirm(WHO, {readId: gen.run.id, optionId: gen.run.options[0].id, custom: {brandName: '   '}});
  assert.equal(conf.ok, true);
  assert.equal(conf.kit.brandName, gen.run.about.brandName);
  assert.deepEqual([conf.kit.slogan, conf.kit.fonts], [conf.kit.tagline, conf.kit.typography]);
  const kitDump = JSON.stringify(await brand.activeKit(WHO)) + JSON.stringify(gen.run);
  for (const leak of [/model@leak\.test/, /boss@leak\.test/, /user@leak\.test/, /leakuser/, /2222-3333/, /alice/]) {
    assert.doesNotMatch(kitDump, leak);
  }

  // GD5: importOffice는 허용 필드만 명시 복사하고 중첩 heroCopy/typography.note/doList 개인정보까지 가린다
  const deptDir = path.join(userData, 'Office', WHO.id, 'features', 'branding', 'dept99');
  await fsp.mkdir(deptDir, {recursive: true});
  const officeReadId = '20261208T020304Z-11111111-2222-3333-4444-555555555555';
  const officeKit = {
    ...brandOption('B'), id: 'fedcba654321', v: 1, readId: officeReadId, brandName: '오피스브랜드',
    heroCopy: {headline: '제목', subline: '문의 office-sub@leak.test', cta: '시작'},
    typography: {heading: 'Pretendard', body: 'Pretendard', numeral: 'Pretendard', note: '메모 010-7777-8888'},
    doList: ['경로 /Users/offsecret/a.md', '대비 준수'],
    leakedExtra: 'secret-extra-field',
    confirmedAt: 2000, updatedAt: 2000,
  };
  await fsp.writeFile(path.join(deptDir, 'list.json'), JSON.stringify({
    v: 1, about: {brandName: '', work: '', target: '', audienceMood: '', avoidColors: ''},
    selected: {readId: officeReadId, optionId: 'fedcba654321'}, custom: null, activeKit: officeKit, pending: null, lastError: null,
  }));
  const imp = await brand.importOffice(WHO);
  assert.equal(imp.ok, true, JSON.stringify(imp));
  assert.deepEqual([imp.kit.slogan, imp.kit.fonts], [imp.kit.tagline, imp.kit.typography]);
  const active = await brand.activeKit(WHO);
  assert.equal(active.leakedExtra, undefined, '미지정 추가 필드는 복사하지 않는다');
  const impDump = JSON.stringify(active);
  assert.doesNotMatch(impDump, /office-sub@leak\.test|7777-8888|offsecret/);

  // GD2: renameSync 직전 checkpoint 실패 시 list.json을 덮지 않고 AUTH_CHANGED
  const listFile = path.join(C.memberRoot(root, WHO.subjectHash), 'brand', 'list.json');
  const beforeList = await fsp.readFile(listFile, 'utf8');
  let cp = 0;
  await assert.rejects(brand.confirm(WHO, {readId: gen.run.id, optionId: gen.run.options[1].id, isCurrent: () => ++cp <= 2}), e => e.code === 'AUTH_CHANGED');
  assert.equal(await fsp.readFile(listFile, 'utf8'), beforeList);

  // GD3: brand 상위 디렉터리가 정션/심볼릭 링크이면 readList · readRun 모두 SYMLINK_FORBIDDEN
  const symRoot = temp(t);
  const outside = temp(t);
  await fsp.writeFile(path.join(outside, 'list.json'), beforeList);
  await fsp.mkdir(path.join(outside, 'kits'), {recursive: true});
  const mRoot = C.memberRoot(symRoot, WHO.subjectHash);
  await fsp.mkdir(mRoot, {recursive: true});
  fs.symlinkSync(outside, path.join(mRoot, 'brand'), WIN ? 'junction' : 'dir');
  const symBrand = Brand.createDesignBrand({root: symRoot, llm: piiLlm});
  await assert.rejects(symBrand.snapshot(WHO), e => e.code === 'SYMLINK_FORBIDDEN');
  await assert.rejects(symBrand.activeKit(WHO), e => e.code === 'SYMLINK_FORBIDDEN');
  await assert.rejects(symBrand.confirm(WHO, {readId: gen.run.id, optionId: gen.run.options[0].id}), e => e.code === 'SYMLINK_FORBIDDEN');
});

test('R4-Refs (GD3, GH1~GH7): 상위정션·URL개인정보·저장전가림·공백경로·상한보존·무일치보존·한국어색상·facts추출', async t => {
  const root = temp(t);
  const archBase = temp(t);
  const archiveDir = path.join(archBase, 'archive');
  let fetchedUrls = [];
  const refs = Refs.createDesignRefs({
    root, archiveDir, archiveBaseDir: archBase,
    fetchSignals: async url => {
      fetchedUrls.push(url);
      return {
        title: '소개 admin@page.test 페이지',
        description: '문의 010-4444-5555 설명',
        background: 'light',
        colors: ['#FFFFFF'],
        structure: {sections: 3},
        cta: ['문의 cta@page.test', '시작하기'],
      };
    },
  });

  // GH1: 이메일 · 전화 포함 URL은 외부 조회 전에 SECRET_DETECTED 거절, 보관함 · 저장본 · finalUrl도 차단
  const piiUrl = 'https://example.com/design?email=a%40example.com';
  assert.deepEqual((await refs.add(WHO, {url: piiUrl})).code, 'SECRET_DETECTED');
  assert.deepEqual((await refs.add(WHO, {url: 'https://example.com/users/a@example.com'})).code, 'SECRET_DETECTED');
  assert.equal(fetchedUrls.length, 0, 'PII URL은 외부 조회하지 않는다');
  assert.equal(Refs.safeRefUrl(piiUrl), '');
  assert.equal(Refs.isValidSavedUrl(piiUrl), false);
  const badFinal = Refs.createSignalFetcher({fetcher: {newRun: () => ({read: async () => ({status: 'ok', finalUrl: piiUrl, text: '<html></html>'})})}});
  await assert.rejects(badFinal('https://example.com/'), e => e.code === 'SECRET_DETECTED');

  // GH2: label 전화번호와 signals 제목 · 설명 · CTA 이메일은 저장 전에 가려져 디스크와 snapshot 모두 원문 미노출
  const added = await refs.add(WHO, {url: 'https://example.com/clean-ref', label: '참고 010-9999-1111'});
  assert.equal(added.ok, true, JSON.stringify(added));
  const listFile = path.join(C.memberRoot(root, WHO.subjectHash), 'refs', 'list.json');
  const savedRaw = await fsp.readFile(listFile, 'utf8');
  for (const leak of [/9999-1111/, /admin@page\.test/, /4444-5555/, /cta@page\.test/]) assert.doesNotMatch(savedRaw, leak);
  const snap = await refs.snapshot(WHO);
  assert.doesNotMatch(snap.urls[0].label, /9999-1111/);
  assert.match(snap.urls[0].label, /\[가림\]/);

  // GH3 · GH7: 공백 로컬 경로 전체 가림 + 실제 보관함 facts의 소개/태그 추출(비밀값 건너뜀)
  seedTrend(archiveDir, '2026-12-08', [
    {id: 'path-space', title: 'C:\\Design\\Draft ClientName.pdf', url: piiUrl, source: 'Local', take: {how: ''}},
    {
      id: 'awwwards:premotio', title: 'premotio', url: 'https://www.awwwards.com/sites/premotio', source: 'Awwwards 오늘의 사이트',
      facts: [{label: '소개', value: 'premotio turns finished design into polished motion without editor.'}, {label: '태그', value: 'Motion, Looping'}],
      take: {how: ''},
    },
    {id: 'secret-fact', title: 'skip-me', url: 'https://example.com/ok', facts: [{label: '소개', value: 'key sk-proj-1234567890abcdef1234567890abcdef'}], take: {how: ''}},
  ]);
  const trends = await Refs.readTrendArchive(archiveDir, {baseDir: archBase});
  assert.equal(trends.length, 2, 'facts에 비밀값이 든 항목은 건너뛴다');
  const spaceItem = trends.find(x => x.label === '수집한 트렌드');
  assert.ok(spaceItem);
  assert.doesNotMatch(JSON.stringify(spaceItem), /ClientName/i);
  assert.equal(spaceItem.url, '');
  const premotio = trends.find(x => x.label === 'premotio');
  assert.ok(premotio.tags.includes('motion'), 'facts 소개/태그의 motion이 추출된다');
  assert.match(premotio.layout, /polished motion/);
  const recMotion = Refs.recommendReferencesForCanon({visualKeywords: ['motion']}, trends).find(r => r.id === premotio.id);
  assert.ok(recMotion.score > 35 && recMotion.matched, 'motion 키워드가 점수에 반영된다');

  // GH6: 한국어 색 이름(흰색 · 검정 등)을 HEX로 정규화해 #FFFFFF 입력과 동일한 팔레트 경고 · 감점 적용
  const byKo = Refs.recommendReferencesForCanon({industry: ['교육'], avoidColors: '흰색'}, Refs.PRESETS).find(r => r.id === 'editorial_saas');
  const byHex = Refs.recommendReferencesForCanon({industry: ['교육'], avoidColors: '#FFFFFF'}, Refs.PRESETS).find(r => r.id === 'editorial_saas');
  assert.equal(byKo.score, byHex.score);
  assert.deepEqual(byKo.warnings, byHex.warnings);
  assert.match(byKo.warnings[0], /#ffffff/);
  for (const [name, hex] of [['검정', '#000000'], ['빨강', '#ff0000'], ['파랑', '#0000ff'], ['초록', '#008000'], ['보라', '#800080'], ['노랑', '#ffff00'], ['주황', '#ffa500'], ['분홍', '#ffc0cb'], ['회색', '#808080'], ['베이지', '#f5f5dc'], ['갈색', '#8b4513'], ['네이비', '#000080']]) {
    assert.ok(Refs.hexesIn(name).includes(hex), `${name} -> ${hex}`);
  }

  // GH5: autoPick은 실제 일치 후보만 고르고, 모두 불일치/회피 색 충돌이면 기존 선택 보존 + NO_MATCH 반환
  const eduPick = await refs.autoPick(WHO, {canonBrief: {industry: ['교육']}});
  assert.equal(eduPick.ok, true);
  assert.deepEqual(eduPick.selected, ['editorial_saas'], '무관한 기본 30점 프리셋을 함께 고르지 않는다');
  const noMatch = await refs.autoPick(WHO, {canonBrief: {avoidColors: '#0E0F12 #FFFFFF #F5F1E8 #F7F3EC'}});
  assert.deepEqual([noMatch.ok, noMatch.code], [false, 'NO_MATCH']);
  assert.deepEqual((await refs.snapshot(WHO)).selected, ['editorial_saas'], '적격 후보가 없으면 기존 선택을 보존한다');

  // GH4: 저장 목록에 유효 URL이 11개 있으면 applyPreset이 11번째를 버리지 않고 CORRUPT 반환 + 원본 보존
  const eleven = Array.from({length: 11}, (_, i) => ({id: `url-${String(i).padStart(12, '0')}`, url: `https://example.com/u/${i}`, label: `u${i}`, addedAt: i + 1, status: 'saved', signals: null}));
  const raw11 = JSON.stringify({v: 1, selected: [], urls: eleven, pinnedTrends: []});
  await fsp.writeFile(listFile, raw11);
  await assert.rejects(refs.applyPreset(WHO, {packId: 'dark_tech'}), e => e.code === 'CORRUPT');
  assert.equal(await fsp.readFile(listFile, 'utf8'), raw11, '11개 원본 주소를 자르거나 덮지 않는다');

  // GD3: refs 상위 폴더가 정션/심볼릭 링크이면 SYMLINK_FORBIDDEN
  const symRoot = temp(t);
  const outRefs = temp(t);
  await fsp.writeFile(path.join(outRefs, 'list.json'), JSON.stringify({v: 1, selected: [], urls: [], pinnedTrends: []}));
  const mRoot = C.memberRoot(symRoot, WHO.subjectHash);
  await fsp.mkdir(mRoot, {recursive: true});
  fs.symlinkSync(outRefs, path.join(mRoot, 'refs'), WIN ? 'junction' : 'dir');
  await assert.rejects(Refs.createDesignRefs({root: symRoot, archiveDir: path.join(temp(t), 'none'), fetchSignals: null}).snapshot(WHO), e => e.code === 'SYMLINK_FORBIDDEN');
});

test('R5-Wave3 (GA4, GA16, GA17/GA49, GA20/GA35, GA24, GA34, GA48): 커밋후ACL복원·Windows항상ACL·mobile옵션·주황색비중복·경로전체PII·원본ID비밀·AQ키차단', async t => {
  // GA4 · GA34: Windows에서 해시가 같아도 최종 ACL 항상 검사 + 커밋 뒤 ACL_FAILED 시 직전 토큰 자동 복원 및 복구 메타 반환
  const base = temp(t);
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform, env: {}};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: POSIX ? '/tmp/r5.sock' : '\\\\.\\pipe\\synk-r5', packaged: false, envOpts};
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  assert.equal((await Binder.bindHost({hostId: 'cursor', token: 'sdt_r5_prev', ...opts})).ok, true);
  await assert.rejects(
    Binder.verifyFinalFilePermissions(cursor, {exists: true, sha256: 'same'}, {platform: 'win32', expectedHash: 'same', restrictAcl: async () => false}),
    e => e.code === 'ACL_FAILED',
  );
  // 커밋 직후 권한 강화 실패 → 직전 토큰(sdt_r5_prev) 자동 복원 + written/restored/previous 반환
  const myUid = typeof process.getuid === 'function' ? process.getuid() : 0;
  const rbOk = await Binder.bindHost({
    hostId: 'cursor', token: 'sdt_r5_new1', ...opts,
    hooks: {
      afterRename: () => (POSIX ? fsp.chmod(cursor, 0o644) : undefined),
      permOpts: {platform: 'linux', uid: myUid, resnapshot: () => ({exists: true, uid: myUid, mode: 0o644})},
      chmodPost: async () => false,
    },
  });
  assert.deepEqual([rbOk.ok, rbOk.code, rbOk.written, rbOk.restored, rbOk.previous.env.SYNK_DESIGN_TOKEN], [false, 'ACL_FAILED', true, true, 'sdt_r5_prev']);
  assert.equal((await Binder.readBoundEntry('cursor', envOpts)).entry.env.SYNK_DESIGN_TOKEN, 'sdt_r5_prev');
  // 복원마저 실패하면 restored: false를 돌려 호출자가 비인증 복구 기록을 남길 수 있게 한다
  const rbFail = await Binder.bindHost({
    hostId: 'cursor', token: 'sdt_r5_new2', ...opts,
    hooks: {
      afterRename: () => (POSIX ? fsp.chmod(cursor, 0o644) : undefined),
      permOpts: {platform: 'linux', uid: myUid, resnapshot: () => ({exists: true, uid: myUid, mode: 0o644})},
      chmodPost: async () => false,
      rollbackHooks: {permOpts: {platform: 'linux', uid: -1}, chmodPost: async () => false, restrictAcl: async () => false},
    },
  });
  assert.deepEqual([rbFail.ok, rbFail.code, rbFail.written, rbFail.restored, rbFail.previous.env.SYNK_DESIGN_TOKEN], [false, 'ACL_FAILED', true, false, 'sdt_r5_prev']);

  // GA16 · GA48: ?mobile=true / ?phone=ios / /home 은 허용하고, 전화번호 값 · /Users/Kim/Documents/file.pdf · C:/Users/... 는 차단
  for (const okUrl of ['https://example.com/design?mobile=true', 'https://example.com/design?mobile=1', 'https://example.com/design?phone=ios', 'https://example.com/home/pricing']) {
    assert.equal(Refs.isValidSavedUrl(okUrl), true, okUrl);
    assert.equal(Refs.safeRefUrl(okUrl), okUrl, okUrl);
  }
  for (const badUrl of ['https://example.com/design?mobile=010-1234-5678', 'https://example.com/design?phone=555-1234', 'https://example.com/Users/Kim/Documents/file.pdf', 'https://example.com/C:/Users/Kim/plan.pdf']) {
    assert.equal(Refs.isValidSavedUrl(badUrl), false, badUrl);
    assert.equal(Refs.safeRefUrl(badUrl), '', badUrl);
  }
  const refsRoot = temp(t);
  const refs = Refs.createDesignRefs({root: refsRoot, archiveDir: path.join(temp(t), 'none'), fetchSignals: null});
  assert.equal((await refs.add(WHO, {url: 'https://example.com/design?mobile=true', label: '모바일'})).ok, true);
  assert.deepEqual((await refs.add(WHO, {url: 'https://example.com/Users/Kim/Documents/file.pdf'})).code, 'SECRET_DETECTED');

  // GA17 · GA49: '주황색'은 오직 #ffa500만 반환하며 '황색'(#ffff00)으로 중복 해석하지 않는다
  assert.deepEqual(Refs.hexesIn('주황색'), ['#ffa500']);
  assert.deepEqual(Refs.hexesIn('주황색, 노란색'), ['#ffa500', '#ffff00']);
  const yellowCand = [{id: 'y1', kind: 'url', label: 'Yellow', layout: 'clean', background: 'light', tags: ['교육'], colors: ['#FFFF00']}];
  assert.deepEqual(Refs.recommendReferencesForCanon({industry: ['교육'], avoidColors: '주황색'}, yellowCand)[0].warnings, []);

  // GA24: 정상 제목이 있어도 원본 r.id에 비밀값(sk- / AQ.)이 있으면 행을 제외한다
  const archBase = temp(t);
  const archiveDir = path.join(archBase, 'archive');
  seedTrend(archiveDir, '2026-12-08', [
    {id: 'sk-proj-1234567890abcdef1234567890abcdef', title: '정상 제목 1', url: 'https://example.com/1'},
    {id: 'AQ.Abcdef12345678901234567890', title: '정상 제목 2', url: 'https://example.com/2'},
    {id: 'ok-1', title: '정상 제목 3', url: 'https://example.com/3'},
  ]);
  const rows = await Refs.readTrendArchive(archiveDir, {baseDir: archBase});
  assert.deepEqual(rows.map(x => x.label), ['정상 제목 3']);

  // GA20 · GA35 · AQ. 키 방어: aboutFromCanon 가림-후-절단 + 브랜드 설명 · 정본 differentiators의 AQ. 키 차단
  const phoneAtBoundary = '가'.repeat(395) + '010-1234-5678';
  const canonWork = Brand.aboutFromCanon({}, {industry: [phoneAtBoundary]});
  assert.doesNotMatch(canonWork.work, /010-1234/);
  const brand = Brand.createDesignBrand({root: temp(t), llm: fakeBrandLlm()});
  const aqKey = 'AQ.Abcdef12345678901234567890';
  assert.deepEqual((await brand.generate(WHO, {about: {work: `키 ${aqKey}`}})).code, 'SECRET_DETECTED');
  assert.deepEqual((await brand.generate(WHO, {about: {work: '공방'}, canonBrief: {differentiators: [`참고 ${aqKey}`]}})).code, 'SECRET_DETECTED');
});

test('R6-Wave3 (D1, GD1/6/7/8/12, E1, GE3/4, I1/2, GI3~7): BOM·소유권·복원충돌·해제추적·소켓우선·개행비밀·이력확정·보정목록·충돌경고·불용어·공개경로·긴리디렉트', async t => {
  const base = temp(t);
  const sockA = POSIX ? '/tmp/r6-a.sock' : '\\\\.\\pipe\\synk-r6-a';
  const sockB = POSIX ? '/tmp/r6-b.sock' : '\\\\.\\pipe\\synk-r6-b';
  const envOpts = {homeDir: base, appDataDir: path.join(base, 'AppData'), platform: process.platform, env: {}};
  const opts = {nodeExecutable: process.execPath, serverScriptPath: SERVER_FILE, socketPath: sockA, packaged: false, envOpts};
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

  // D1: UTF-8 BOM 붙은 strict JSON(claude_cli)과 TOML(codex) 모두 정상 읽기 · 연결 · 해제
  const claude = Binder.resolveHostConfigPath('claude_cli', envOpts);
  const codex = Binder.resolveHostConfigPath('codex', envOpts);
  await fsp.mkdir(path.dirname(codex), {recursive: true});
  await fsp.writeFile(claude, Buffer.concat([BOM, Buffer.from(JSON.stringify({mcpServers: {synk_design: {command: process.execPath, args: [SERVER_FILE], env: {SYNK_DESIGN_TOKEN: 'sdt_bom_c'}}}}) + '\n')]));
  await fsp.writeFile(codex, Buffer.concat([BOM, Buffer.from('[mcp_servers.synk_design]\ncommand = "/old/node"\nargs = ["/old/s.cjs"]\n[mcp_servers.synk_design.env]\nSYNK_DESIGN_TOKEN = "sdt_bom_x"\n')]));
  assert.equal((await Binder.readBoundEntry('claude_cli', envOpts)).entry.env.SYNK_DESIGN_TOKEN, 'sdt_bom_c');
  assert.equal((await Binder.readBoundEntry('codex', envOpts)).entry.env.SYNK_DESIGN_TOKEN, 'sdt_bom_x');
  assert.equal((await Binder.bindHost({hostId: 'claude_cli', token: 'sdt_bom_c2', ...opts})).ok, true);
  assert.equal((await Binder.bindHost({hostId: 'codex', token: 'sdt_bom_x2', ...opts})).ok, true);

  // GD1: 토큰 없는 기존 synk_design 항목도 allowTakeover 없으면 verifyOwner/ownedTokenHashes로 덮어쓰기 거부
  const cursor = Binder.resolveHostConfigPath('cursor', envOpts);
  await fsp.mkdir(path.dirname(cursor), {recursive: true});
  await fsp.writeFile(cursor, JSON.stringify({mcpServers: {synk_design: {command: '/custom/bin', args: ['--x']}}}) + '\n');
  assert.deepEqual((await Binder.bindHost({hostId: 'cursor', token: 'sdt_gd1', ...opts, verifyOwner: () => false})).code, 'HOST_OWNED_BY_OTHER');
  assert.deepEqual((await Binder.bindHost({hostId: 'cursor', token: 'sdt_gd1', ...opts, ownedTokenHashes: new Set()})).code, 'HOST_OWNED_BY_OTHER');
  assert.equal((await Binder.readBoundEntry('cursor', envOpts)).entry.command, '/custom/bin');
  assert.equal((await Binder.bindHost({hostId: 'cursor', token: 'sdt_gd1_ok', ...opts, allowTakeover: true})).ok, true);

  // GD6 · GD7: 사후 ACL 실패 뒤 제3 토큰 교체(TOKEN_MISMATCH)나 사용자 command 수정(ENTRY_MODIFIED) 시 덮어쓰지 않고 restored:false · rollbackConflict:true 반환
  const thirdSwap = await Binder.bindHost({
    hostId: 'cursor', token: 'sdt_gd6_new', ...opts,
    hooks: {
      afterRename: () => fsp.writeFile(cursor, JSON.stringify({mcpServers: {synk_design: {command: '/third/node', args: [SERVER_FILE], env: {SYNK_DESIGN_TOKEN: 'sdt_third'}}}}) + '\n'),
      permOpts: {platform: 'linux', uid: -1},
    },
  });
  assert.deepEqual([thirdSwap.ok, thirdSwap.written, thirdSwap.restored, thirdSwap.rollbackConflict, thirdSwap.rollbackReason], [false, true, false, true, 'TOKEN_MISMATCH']);
  assert.equal((await Binder.readBoundEntry('cursor', envOpts)).entry.env.SYNK_DESIGN_TOKEN, 'sdt_third');

  assert.equal((await Binder.bindHost({hostId: 'cursor', token: 'sdt_gd7_prev', ...opts})).ok, true);
  const cmdEdit = await Binder.bindHost({
    hostId: 'cursor', token: 'sdt_gd7_new', ...opts,
    hooks: {
      afterRename: () => fsp.writeFile(cursor, JSON.stringify({mcpServers: {synk_design: {command: '/user/custom-node', args: [SERVER_FILE], env: {SYNK_DESIGN_TOKEN: 'sdt_gd7_new', SYNK_DESIGN_SOCKET_PATH: sockA}}}}) + '\n'),
      permOpts: {platform: 'linux', uid: -1},
    },
  });
  assert.deepEqual([cmdEdit.ok, cmdEdit.written, cmdEdit.restored, cmdEdit.rollbackConflict, cmdEdit.rollbackReason], [false, true, false, true, 'ENTRY_MODIFIED']);
  assert.equal((await Binder.readBoundEntry('cursor', envOpts)).entry.command, '/user/custom-node');

  // GD8: unbindHost가 항목 삭제 커밋 뒤 사후 권한 검증 실패 시 written:true · previous 반환
  assert.equal((await Binder.bindHost({hostId: 'cursor', token: 'sdt_gd8_tok', ...opts})).ok, true);
  const unbindPostFail = await Binder.unbindHost({hostId: 'cursor', envOpts, hooks: {permOpts: {platform: 'linux', uid: -1}}});
  assert.deepEqual([unbindPostFail.ok, unbindPostFail.code, unbindPostFail.written, unbindPostFail.previous.env.SYNK_DESIGN_TOKEN], [false, 'ACL_FAILED', true, 'sdt_gd8_tok']);
  assert.equal((await Binder.readBoundEntry('cursor', envOpts)).exists, false);

  // GD12: 저장된 Node는 실행 가능하고 소켓만 다를 때 nodeAvailable:false여도 '재연결 필요' 유지(미연결 호스트만 'Node 설치 필요')
  const stGd12 = await Binder.inspectHostStatuses({
    tokens: [{token_id: 't-cl', token_sha256: C.sha256Hex('sdt_bom_c2'), host_id: 'claude_cli', subject_hash: WHO.subjectHash, wipe_epoch: 0}],
    subjectHash: WHO.subjectHash, socketPath: sockB, nodeAvailable: false, envOpts,
  });
  assert.deepEqual([stGd12.find(h => h.id === 'claude_cli').status, stGd12.find(h => h.id === 'claude_cli').statusLabel], ['disconnected', '재연결 필요']);
  assert.equal(stGd12.find(h => h.id === 'gemini_cli').status, 'node_missing');

  // E1 · GE3 · GE4: 개행 뒤 AQ. 비밀키 차단, list.runs 밖 고아 시안 확정 거부, 팔레트 수정 시 corrected 함께 갱신
  const brandRoot = temp(t);
  const brand = Brand.createDesignBrand({root: brandRoot, llm: fakeBrandLlm()});
  const g1 = await brand.generate(WHO, {about: {work: '동네 빵집'}});
  const opt0 = g1.run.options[0];
  assert.deepEqual((await brand.confirm(WHO, {readId: g1.run.id, optionId: opt0.id, custom: {tagline: '슬로건\nAQ.12345678901234567890'}})), {ok: false, code: 'SECRET_DETECTED'});
  const cPal = await brand.confirm(WHO, {readId: g1.run.id, optionId: opt0.id, custom: {palette: {surface: '#FFFFFF', ink: '#FFFFFF'}}});
  assert.equal(cPal.ok, true);
  assert.ok(Array.isArray(cPal.kit.corrected) && cPal.kit.corrected.includes('ink'), '본문색 자동 보정 이력이 corrected에 반영된다');
  assert.notEqual(cPal.kit.palette.ink, '#FFFFFF');
  // list.runs에서 빠진 고아 시안 파일 확정 거부(GE3)
  const bListFile = path.join(C.memberRoot(brandRoot, WHO.subjectHash), 'brand', 'list.json');
  const bDoc = JSON.parse(await fsp.readFile(bListFile, 'utf8'));
  bDoc.runs = [];
  await fsp.writeFile(bListFile, JSON.stringify(bDoc));
  assert.deepEqual((await brand.confirm(WHO, {readId: g1.run.id, optionId: g1.run.options[1].id})), {ok: false, code: 'NOT_FOUND'});

  // I1 · I2 · GI5 · GI3 · GI4 · GI6 · GI7
  const refsRoot = temp(t);
  const archBase = temp(t);
  const archiveDir = path.join(archBase, 'archive');
  // GI7: UTF-8 BOM 붙은 최신 판.json을 정상 읽어 전날 항목을 덮어쓰지 않는다
  seedTrend(archiveDir, '2026-12-07', [{id: 'old-day', title: '어제 트렌드', url: 'https://example.com/old'}]);
  fs.mkdirSync(path.join(archiveDir, '2026-12-08'), {recursive: true});
  fs.writeFileSync(path.join(archiveDir, '2026-12-08', '판.json'), Buffer.concat([BOM, Buffer.from(JSON.stringify([{id: 'new-day', title: '오늘 BOM 트렌드', url: 'https://example.com/new'}]))]));
  assert.deepEqual((await Refs.readTrendArchive(archiveDir, {baseDir: archBase})).map(x => x.label), ['오늘 BOM 트렌드']);

  // GI6: 짧은 주소가 538자 공개 HTTPS로 리디렉트돼도 정상 등록(저장 512자 상한은 보관 주소에만 적용)
  const longFinal = 'https://example.org/landing?campaign=' + 'a'.repeat(501);
  assert.ok(longFinal.length === 538);
  const longFetcher = Refs.createSignalFetcher({fetcher: {newRun: () => ({read: async () => ({status: 'ok', finalUrl: longFinal, text: '<html><title>Long OK</title></html>'})})}});
  const refs = Refs.createDesignRefs({root: refsRoot, archiveDir: path.join(temp(t), 'none'), fetchSignals: longFetcher});
  assert.equal((await refs.add(WHO, {url: 'https://example.org/short'})).ok, true);

  // GI4: 세 공개 디자인 경로(/gallery/UI%2FUX, /users/designer/projects, /assets/hero@2x.png) 정상 등록 + 사설 경로 차단 유지
  for (const pubUrl of ['https://example.org/gallery/UI%2FUX', 'https://example.org/users/designer/projects', 'https://example.org/assets/hero@2x.png']) {
    assert.equal((await refs.add(WHO, {url: pubUrl})).ok, true, pubUrl);
  }
  assert.equal((await refs.add(WHO, {url: 'https://example.org/Users/Kim/Documents/file.pdf'})).code, 'SECRET_DETECTED');
  assert.equal((await refs.add(WHO, {url: 'https://example.org/users/a@example.com'})).code, 'SECRET_DETECTED');

  // I1 · I2 · GI5: 불용어('느낌') 오매칭 제거 + 피할 스타일/바탕 충돌 warnings 격상으로 autoPick 제외
  const cafePick = await refs.autoPick(WHO, {canonBrief: {industry: ['카페'], avoidStyle: '차가운 느낌'}});
  assert.deepEqual([cafePick.ok, cafePick.selected], [true, ['warm_craft']]);
  const robotPick = await refs.autoPick(WHO, {canonBrief: {industry: ['물류 자동화 로봇'], brandMood: '미래지향적인 느낌'}});
  assert.deepEqual([robotPick.ok, robotPick.code, robotPick.selected], [false, 'NO_MATCH', ['warm_craft']]);
  const avoidDark1 = await refs.autoPick(WHO, {canonBrief: {industry: ['IT', 'AI', 'SaaS'], avoidStyle: 'dark'}});
  assert.deepEqual([avoidDark1.ok, avoidDark1.code, avoidDark1.selected], [false, 'NO_MATCH', ['warm_craft']]);
  const avoidDark2 = await refs.autoPick(WHO, {canonBrief: {industry: ['AI', 'SaaS', '소프트웨어'], avoidStyle: '어두운 다크', avoidColors: '검정'}});
  assert.deepEqual([avoidDark2.ok, avoidDark2.code], [false, 'NO_MATCH']);
  const darkRec = Refs.recommendReferencesForCanon({industry: ['IT', 'AI', 'SaaS'], avoidStyle: 'dark'}, Refs.PRESETS).find(r => r.id === 'dark_tech');
  assert.ok(darkRec.warnings.length > 0);

  // GI3: 저장본 selected가 5개(상한 4 초과)이면 읽을 때 CORRUPT 반환하고 원본 보존
  const rListFile = path.join(C.memberRoot(refsRoot, WHO.subjectHash), 'refs', 'list.json');
  const rDoc = JSON.parse(await fsp.readFile(rListFile, 'utf8'));
  rDoc.selected = ['dark_tech', 'editorial_saas', 'modern_studio', 'warm_craft', rDoc.urls[0].id];
  const rawOverSel = JSON.stringify(rDoc);
  await fsp.writeFile(rListFile, rawOverSel);
  await assert.rejects(refs.add(WHO, {url: 'https://example.org/extra'}), e => e.code === 'CORRUPT');
  assert.equal(await fsp.readFile(rListFile, 'utf8'), rawOverSel);
});
