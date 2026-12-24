'use strict';
// 이 PC가 서버로 올리는 쪽을 본다. systemd 단위와 자격, 설치 묶음, 네이티브 실행 파일, 서버 만들기, 메일 계정 연결, README다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { REPO, AUTO, imp, tmp, write, 읽, 길, sha, git, 지금ms, 가짜키, 번들, 서버폴더, 세상, 성공, 응답, gitBash, 준비글, 셸함수, 셸 } = require('./lib/자동화서버PC판.cjs');

// ---------- 단위 ----------

/** 단위마다 받아야 할 자격. 목록.json을 보지 않고 여기 따로 적는다(GA10). */
const EXPECTED_CREDS = {
  'tip-sync': ['workspace.json', 'tip-ledger.json', 'tip-ledger-status.json'],
  'tip-judge': ['claude-keys.json', 'tip-ledger.json', 'tip-ledger-status.json', 'workspace.json', 'telegram.env'],
  'design-ref': ['workspace.json'],
  'rsi-health': ['claude-keys.json', 'rsi-upload-token.json', 'telegram.env'],
  'seoul-day': ['claude-keys.json', 'telegram.env'],
  'origin-plan': ['claude-keys.json', 'telegram.env'],
  'origin-chief': ['claude-keys.json', 'telegram.env'],
  'origin-build': ['claude-keys.json', 'telegram.env'],
  'path-refresh': ['claude-keys.json', 'telegram.env'],
  'mail-sweep': ['mail-accounts.json', 'claude-keys.json', 'telegram.env'],
  'nightly-qa': [],
  'sns-comment-auto': ['claude-keys.json', 'workspace.json', 'telegram.env'],
  'origin-autonomy': [],
  'frontier-radar': [],
  // 트랙 3(12-12): 원장 드레인 자격(없으면 서버준비.sh가 빈 객체 {}를 두고 작업은 NO_DRAIN_CREDENTIALS로 건너뛴다)
  'ledger-drain': ['tier4-drain.json'],
  'sovereign-refresh': ['tier4-drain.json'],
  health: ['telegram.env'],
};

test('단위: 29파일(일시정지 일곱은 타이머 없음)이 목록과 같고, 자격은 LoadCredential 한 파일씩이며, 네 사용자로 나뉘고, 에이전트는 메일을 볼 수 없다', async (t) => {
  const r = spawnSync(process.execPath, [path.join(AUTO, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /단위 29개 같음/);
  const { 단위들, 잉여단위, 쓰기자리 } = await imp('단위만들기.mjs');
  const files = 단위들();
  const 목록 = JSON.parse(읽(path.join(AUTO, '목록.json'))).units;
  assert.equal(목록.length, 17);
  assert.deepEqual(fs.readdirSync(path.join(AUTO, 'systemd')).sort(), Object.keys(files).sort());
  assert.deepEqual(목록.map((u) => u.id).sort(), Object.keys(EXPECTED_CREDS).sort());
  const 사용자 = { 'tip-sync': 'synk-auto', 'design-ref': 'synk-auto', 'nightly-qa': 'synk-auto', 'sns-comment-auto': 'synk-auto', 'origin-autonomy': 'synk-auto', 'frontier-radar': 'synk-auto', 'ledger-drain': 'synk-auto', 'sovereign-refresh': 'synk-auto-sovereign', health: 'synk-auto', 'mail-sweep': 'synk-auto-mail' };
  for (const u of 목록) {
    const s = files[`${u.unit}.service`];
    assert.doesNotMatch(s, /LoadCredentialDirectory/);
    const spool = ['tip-judge', 'mail-sweep', 'ledger-drain'].includes(u.id);
    assert.equal(s.match(/^SupplementaryGroups=(.*)$/m)[1], spool ? 'synk-auto-shared synk-auto-spool' : 'synk-auto-shared');
    const paths = key => s.split('\n').filter(line => line.startsWith(key + '='))
      .flatMap(line => line.slice(key.length + 1).split(' ')).map(dir => dir.replace(/^-/, ''));
    const base = '/srv/synk-auto/data/ledger-spool';
    const mine = { 'tip-judge': 'agent', 'mail-sweep': 'mail' }[u.id];
    const drain = u.id === 'ledger-drain';
    assert.equal(paths('ReadWritePaths').includes(base), drain, u.id);
    for (const producer of ['agent', 'mail', 'ops', 'argon', 'collect']) {
      const dir = base + '-' + producer;
      const allowed = drain || producer === mine;
      assert.equal(paths('ReadWritePaths').includes(dir), allowed, u.id + ' 쓰기 ' + producer);
      assert.equal(paths('InaccessiblePaths').includes(dir), !allowed, u.id + ' 격리 ' + producer);
    }
    assert.deepEqual(s.match(/^Environment=SYNK_TIER4_SPOOL_DIR=.*$/gm) || [],
      mine === 'mail' ? ['Environment=SYNK_TIER4_SPOOL_DIR=' + base + '-mail'] : []);
    // CA2: 메일 스풀 칸은 tmpfiles 전에 단위만 실려도 226/NAMESPACE로 멈추지 않게 '-' 선택 쓰기로만 연다. 나머지 단위는 '-' 차단을 그대로 둔다.
    const mailWriter = drain || mine === 'mail';
    const mailLines = s.split('\n').filter(line => line.includes(base + '-mail') && !line.startsWith('Environment='));
    assert.equal(mailLines.filter(line => line.startsWith('ReadWritePaths=')).join('\n'), mailWriter ? 'ReadWritePaths=-' + base + '-mail' : '', u.id);
    assert.equal(mailLines.filter(line => line.startsWith('InaccessiblePaths=')).every(line => line.includes(' -' + base + '-mail') || line.includes('=-' + base + '-mail')), true, u.id);
    assert.equal(mailLines.some(line => line.startsWith('InaccessiblePaths=')), !mailWriter, u.id);
    assert.match(s, /^RestrictSUIDSGID=yes$/m);
    assert.equal(쓰기자리[u.id].includes('sovereign'), u.id === 'sovereign-refresh');
    if (u.id === 'sovereign-refresh') {
      assert.deepEqual(쓰기자리[u.id], ['sovereign']);
      assert.doesNotMatch(s, /^PrivateNetwork=yes$/m);
      assert.match(s, /^Environment=SYNK_CORTEX_NATIVE=require$/m);
      assert.deepEqual(s.match(/^ReadWritePaths=.+$/gm), ['ReadWritePaths=/srv/synk-auto/state /srv/synk-auto/sovereign']);
      assert.equal(u.memoryMax, '512M');
    }
    assert.deepEqual([...s.matchAll(/^LoadCredential=(.+)$/gm)].map((m) => m[1]), EXPECTED_CREDS[u.id].map((c) => `${c}:/etc/synk-auto/secrets/${c}`));
    assert.match(s, new RegExp(`^User=${사용자[u.id] || 'synk-auto-agent'}$`, 'm'), u.id);
    assert.equal(/^InaccessiblePaths=\/srv\/synk-auto\/exports\/mail-sweep \/srv\/synk-auto\/state\/mail$/m.test(s), u.user === 'synk-auto-agent', u.id);
    assert.match(s, new RegExp(`^TimeoutStartSec=${u.timeoutMin}min$`, 'm'));
    assert.match(s, new RegExp(`^MemoryMax=${u.memoryMax}$`, 'm'));
    for (const k of ['NoNewPrivileges=yes', 'PrivateTmp=yes', 'ProtectSystem=strict', 'Slice=synk-auto.slice', 'ConditionPathExists=!/etc/synk-auto/off.install', 'InaccessiblePaths=-/etc/synk-auto/secrets']) assert.ok(s.includes(`\n${k}\n`), `${u.id} ${k}`);
    for (const c of u.calendar) assert.match(c, / Asia\/Seoul$/);
    assert.ok(!s.includes('\r'));
    if (u.user !== 'synk-auto') assert.ok(!쓰기자리[u.id].includes('repo'), `${u.id}는 공용 리포를 고치지 못한다`);
    if (u.id !== 'mail-sweep') assert.ok(!쓰기자리[u.id].some((x) => /mail/.test(x) && x !== 'data/ledger-spool-mail'));
  }
  assert.match(files['synk-auto-tip-judge.path'], /^PathChanged=\/srv\/synk-auto\/state\/tip-judge\.trigger$/m);
  assert.match(files['synk-auto.slice'], /MemoryMax=3\.2G[\s\S]*CPUQuota=160%/);
  const d = tmp(t, 'units');
  write(path.join(d, 'synk-auto-old.service'), ''); write(path.join(d, 'other.service'), '');
  assert.deepEqual(잉여단위(files, d), ['synk-auto-old.service']);
  assert.throws(() => 잉여단위(files, path.join(d, 'other.service')), '폴더가 아니면 숨기지 않는다');
});

test('단위 목록은 설계 표 그대로다(시각 · 시한 · 자격 · 기한)', () => {
  const u = Object.fromEntries(JSON.parse(읽(path.join(AUTO, '목록.json'))).units.map((x) => [x.id, x]));
  const 표 = {
    'tip-sync': ['*:05,35:00', 15, 3, 2], 'tip-judge': ['08,20:20:00', 45, 5, 15], 'design-ref': ['*-*-* 06:30:00', 30, 1, 48], 'rsi-health': ['*-*-* 03:40:00', 45, 3, 36],
    'seoul-day': ['*-*-* 10:30:00', 60, 2, 36], 'origin-plan': ['*-*-* 05:20:00', 75, 2, 36], 'origin-chief': ['*-*-* 21:10:00', 45, 2, 36], 'origin-build': ['*-*-* 02,10,18:40:00', 90, 2, 36],
    'path-refresh': ['*-*-* 04,16:30:00', 75, 2, 24], 'mail-sweep': ['*-*-* 18:30:00', 20, 3, 36], 'nightly-qa': ['*-*-* 03:30:00', 60, 0, 36], 'sns-comment-auto': ['*:00/5:00', 10, 3, 2], health: ['*-*-* 09:10:00', 5, 1, 36],
    'origin-autonomy': ['*-*-* 06,18:00:00', 10, 0, 24], 'frontier-radar': ['*-*-* 06:15:00', 10, 0, 36], 'ledger-drain': ['*:50:00', 10, 1, 4],
    'sovereign-refresh': ['*-*-* 00,06,12,18:25:00', 10, 1, 12],
  };
  for (const [id, [cal, min, creds, age]] of Object.entries(표)) assert.deepEqual([u[id].calendar[0], u[id].timeoutMin, u[id].credentials.length, u[id].maxAgeHours], [`${cal} Asia/Seoul`, min, creds, age], id);
  for (const x of Object.values(u)) assert.deepEqual(x.credentials, EXPECTED_CREDS[x.id], x.id);
});

// ---------- 메일 ----------

test('메일연결: 계정마다 나눠 자격 보관소에만 저장하고(한 칸 2,560바이트), 서버 묶음으로 다시 합친다(CA6)', async (t) => {
  const m = await imp('메일연결.mjs');
  const 칸 = new Map();
  const lockFile = path.join(tmp(t, 'mail-lock'), 'x.lock');
  const store = {
    읽기: (n) => (칸.has(n) ? JSON.parse(칸.get(n)) : null),
    쓰기: (n, v) => { const s = JSON.stringify(v); assert.match(n, /^SYNK\/AUTO\/[A-Za-z0-9._/-]+$/); assert.ok(Buffer.byteLength(s, 'utf16le') <= 2560, `${n} ${s.length}`); 칸.set(n, s); },
    지우기: (n) => 칸.delete(n),
  };
  assert.equal(m.계정묶음(store), null);
  const client = { id: '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com', secret: `GOCSPX-${'x'.repeat(28)}` };
  for (let i = 0; i < 9; i += 1) {
    let 물음 = null;
    const 이메일 = await m.연결({ store, lockFile, clients: async () => ({ gmail: client }), open: () => {}, authorize: async (o) => { 물음 = o; return { address: `Account${i}.with.long.name@example.com`, refreshToken: `1//0${'r'.repeat(100)}${i}`, scope: 'x' }; } });
    assert.deepEqual([물음.provider, 물음.client.id], ['gmail', client.id]);
    assert.equal(이메일, `account${i}.with.long.name@example.com`);
  }
  const b = m.계정묶음(store);
  assert.deepEqual([b.schema, b.accounts.length, b.client.id], ['synk-auto-mail-accounts/v1', 9, client.id]);
  assert.equal(m.삭제('ACCOUNT3.with.long.name@example.com', store, { lockFile }), true);
  assert.equal(m.삭제('none@x.com', store, { lockFile }), false);
  assert.equal(m.계정묶음(store).accounts.length, 8);
  assert.equal(칸.size, 9, '목록 하나와 계정 여덟');
  await assert.rejects(m.연결({ store, clients: async () => ({}), authorize: async () => ({}) }), /OAuth 앱/);
  // 새 프로세스에서 실제로 연결해, 집 · 로컬 · 임시 폴더에 잠금 말고는 아무 파일도 생기지 않고 토큰 글자도 없음을 본다(CB4).
  const 집 = tmp(t, 'mail-home');
  const 자리들 = { HOME: 집, USERPROFILE: 집, LOCALAPPDATA: path.join(집, 'local'), APPDATA: path.join(집, 'roaming'), TEMP: path.join(집, 'tmp'), TMP: path.join(집, 'tmp'), TMPDIR: path.join(집, 'tmp') };
  for (const x of Object.values(자리들)) fs.mkdirSync(x, { recursive: true });
  const 파일들 = (x) => fs.readdirSync(x, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? 파일들(path.join(x, e.name)) : [path.join(x, e.name)])).sort();
  const 앞 = 파일들(집);
  const 자식 = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const m = await import(${JSON.stringify(pathToFileURL(path.join(AUTO, '메일연결.mjs')).href)});
    const 칸 = new Map();
    const store = { 읽기: (n) => 칸.get(n) ?? null, 쓰기: (n, v) => { 칸.set(n, v); }, 지우기: (n) => 칸.delete(n) };
    await m.연결({ store, clients: async () => ({ gmail: { id: 'cid', secret: 'PLAIN-SECRET' } }), open: () => {}, authorize: async () => ({ address: 'a@x.com', refreshToken: 'PLAIN-TOKEN' }) });
    if (m.계정묶음(store).accounts[0].refreshToken !== 'PLAIN-TOKEN') process.exit(5);
  `], { cwd: 집, encoding: 'utf8', env: { ...process.env, ...자리들 } });
  assert.equal(자식.status, 0, 자식.stderr);
  assert.deepEqual(파일들(집).filter((f) => !/\.lock$/.test(f)), 앞, '평문 파일을 쓰지 않는다');
  for (const f of 파일들(집)) assert.doesNotMatch(읽(f), /PLAIN-/, f);
  assert.match(읽(path.join(REPO, 'tools', 'sns-자격.ps1')), /\^SYNK\/\(SNS\|RSI\|AUTO\|SALES\)\//);
});

// ---------- 설치 ----------

test('설치 자격: 정한 칸만 뽑고, 카드 조직 · 한도키는 빼며, 이름이 단위의 LoadCredential · 서버 준비와 모두 같다', async (t) => {
  const m = await imp('설치.mjs');
  const d = tmp(t, 'creds');
  const local = path.join(d, 'local');
  write(path.join(local, 'synk', 'telegram.env'), 'TELEGRAM_BOT_TOKEN=tok\nOTHER_SECRET=NOPE\nexport TELEGRAM_ALLOWED_USERS="1,2"\n');
  write(path.join(local, 'synk', 'tip-ledger.json'), JSON.stringify({ url: 'https://x', token: 'T', extra: 'NOPE' }));
  write(path.join(d, 'SYNK_보안', '클로드_키목록.json'), JSON.stringify({ 키: [{ 이름: 'A', 키파일: 'a.txt', 갱신일: 1, 메모: 'NOPE' }, { 이름: 'L', 키파일: 'l.txt', 한도USD: 5 }, { 이름: 'M', 키파일: '없음.txt' }], 한도키: [{ 이름: '카드', 키파일: 'card.txt', 한도USD: 100 }] }));
  for (const f of ['a', 'l', 'card']) write(path.join(d, 'SYNK_보안', `${f}.txt`), 가짜키(f));
  write(path.join(d, 'SYNK_보안', 'supabase-tier4-drain.json'), JSON.stringify({ url: 'https://abcdefgh.supabase.co', serviceRoleKey: 'svc-key', memo: 'NOPE' }));
  const 칸 = { 'SYNK/SNS/workspace-automation': { email: 'e', password: 'p', x: 'NOPE' }, 'SYNK/SNS/tip-ledger-status': { token: 'S', x: 'NOPE' }, 'SYNK/RSI/workspace-upload-token': { origin: 'https://o', token: 'R' } };
  const 물은 = [];
  const { payload, 목록 } = m.credsPayload({ home: d, local, store: (n) => { 물은.push(n); return 칸[n] ?? null; }, mail: () => ({ schema: 'synk-auto-mail-accounts/v1', client: null, accounts: [] }) });
  assert.deepEqual(물은, Object.keys(칸));
  const v = JSON.parse(payload);
  const 풀 = Object.fromEntries(Object.entries(v.etc).map(([k, b]) => [k, Buffer.from(b, 'base64').toString()]));
  assert.doesNotMatch(Object.values(풀).join('\n'), /NOPE/);
  assert.equal(풀['telegram.env'], 'TELEGRAM_BOT_TOKEN=tok\nTELEGRAM_ALLOWED_USERS=1,2\n');
  assert.deepEqual(JSON.parse(풀['tip-ledger.json']), { url: 'https://x', token: 'T' });
  const 키 = JSON.parse(풀['claude-keys.json']);
  assert.deepEqual([키.schema, 키.list.키.map((k) => k.이름), Object.keys(키.keys), 키.list.한도키], ['synk-claude-keys-bundle/v1', ['A'], [키.list.키[0].키파일], undefined]);
  assert.match(키.list.키[0].키파일, /^key-[0-9a-f]{12}\.txt$/, '서버에는 ASCII 이름으로 간다');
  assert.equal(키.list.키[0].키파일, `key-${crypto.createHash('sha256').update('a.txt').update(가짜키('a')).digest('hex').slice(0, 12)}.txt`);
  assert.ok(목록.every(([, n]) => Number.isInteger(n)), '목록에는 이름과 크기뿐');
  const 단위자격 = [...new Set(JSON.parse(읽(path.join(AUTO, '목록.json'))).units.flatMap((u) => u.credentials))].sort();
  assert.deepEqual(Object.keys(v.etc).sort(), 단위자격);
  const prep = 읽(path.join(AUTO, '서버준비.sh'));
  assert.deepEqual(/^CRED_NAMES=\((.+)\)$/m.exec(prep)[1].split(' ').sort(), 단위자격);
  for (const n of 단위자격) assert.ok(prep.includes(`"${n}"`), `자격 검사 표에 ${n}`);
  // 없는 것은 건너뛴다
  const 빈 = m.credsPayload({ home: path.join(d, 'none'), local: path.join(d, 'none'), store: () => null, mail: () => null });
  assert.deepEqual(JSON.parse(빈.payload).etc, {});
  assert.throws(() => m.credsPayload({ home: path.join(d, 'none'), local: (write(path.join(d, 'bad', 'synk', 'tip-ledger.json'), '{x'), path.join(d, 'bad')), store: () => null, mail: () => null }), /깨져/);
});

test('설치 자격 넣기(서버 쪽 검사): 하나라도 틀리면 한 파일도 쓰지 않는다', (t) => {
  const prep = 읽(path.join(AUTO, '서버준비.sh'));
  const js = /^CREDS_JS='\n([\s\S]*?)^'$/m.exec(prep)[1];
  const d = tmp(t, 'put');
  fs.mkdirSync(path.join(d, 'secrets'));
  const b = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64');
  const 있던 = { 'workspace.json': '{"email":"old","password":"old"}', 'telegram.env': 'TELEGRAM_BOT_TOKEN=old\n' };
  for (const [n, v] of Object.entries(있던)) write(path.join(d, 'secrets', n), v); // GB8: 이미 정상 자격이 있는 서버
  let issuedAt = Date.now();
  const go = (etc, 더 = {}) => spawnSync(process.execPath, ['--input-type=module', '-e', js, d], { input: JSON.stringify({ schema: 'synk-auto-creds/v1', issuedAt, etc, ...더 }), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe', 'pipe'] });
  const 좋은 = { 'workspace.json': b({ email: 'e', password: 'PW-VALUE' }), 'telegram.env': b('TELEGRAM_BOT_TOKEN=x\n'), 'claude-keys.json': b(번들()) };
  for (const bad of [{ 'x.json': b({}) }, { 'workspace.json': b({ email: 'e' }) }, { 'telegram.env': b('OTHER=1\n') }, { 'claude-keys.json': b(번들({ list: { 한도키: [] } })) }, { 'claude-keys.json': b(번들({ keys: { 'b.txt': Buffer.from('not-a-key').toString('base64') } })) }, { 'claude-keys.json': b(번들({ list: { 키: [{ 이름: 'C', 키파일: '없음.txt' }] } })) }, { '../x': b('x') }, { 'tip-ledger.json': b({ url: 'http://x', token: 't' }) }, { 'mail-accounts.json': b({ schema: 'synk-auto-mail-accounts/v1', accounts: [{ email: 'a' }] }) }]) {
    const r = go({ ...좋은, ...bad });
    assert.equal(r.status, 3, JSON.stringify(bad));
    assert.doesNotMatch(r.stderr + r.stdout, /PW-VALUE|sk-ant/);
  }
  const 그대로 = () => { assert.deepEqual(fs.readdirSync(path.join(d, 'secrets')).sort(), Object.keys(있던).sort()); for (const [n, v] of Object.entries(있던)) assert.equal(읽(path.join(d, 'secrets', n)), v, n); };
  그대로();
  const 씨앗 = (o) => ({ designSeed: { keep: true, files: [{ date: '2026-12-02', name: '판.json', b64: b([{ id: 'x' }]), ...o }] } });
  for (const 더 of [{ issuedAt: undefined }, { issuedAt: 'x' }, { issuedAt: Date.now() + 5 * 86400e3 }, { designSeed: { keep: false, files: [] } }, 씨앗({ date: '../x' }), 씨앗({ name: 'a.png' }), 씨앗({ b64: b('{x') })]) { assert.equal(go(좋은, 더).status, 3, JSON.stringify(더)); 그대로(); }
  const r = go(좋은, 씨앗());
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /PW-VALUE/);
  assert.deepEqual(fs.readdirSync(path.join(d, 'secrets')).sort(), ['.creds-meta.json', ...Object.keys(좋은)].sort());
  // GE8: 먼저 읽은 옛 묶음이 나중에 닿으면 거절하고 아무것도 바꾸지 않는다
  assert.deepEqual(JSON.parse(읽(path.join(d, 'secrets', '.creds-meta.json'))), { issuedAt });
  issuedAt -= 1;
  const 늦 = go({ ...좋은, 'workspace.json': b({ email: 'stale', password: 'stale' }) });
  assert.deepEqual([늦.status, /STALE_CREDS/.test(늦.stderr)], [4, true]);
  assert.match(읽(path.join(d, 'secrets', 'workspace.json')), /PW-VALUE/);
  issuedAt += 2;
  assert.equal(go(좋은).status, 0, '더 새 묶음은 받는다');
  // GD4: 디자인 자료는 fd 3으로만 다음 단계에 넘긴다. 자격 값은 섞이지 않는다
  const 씨 = JSON.parse(r.output[3]);
  assert.deepEqual(씨.map((x) => [x.date, x.name]), [['2026-12-02', '판.json']]);
  assert.doesNotMatch(r.output[3], /PW-VALUE/);
  const 심 = /^SEED_JS='\n([\s\S]*?)^'$/m.exec(prep)[1], 디 = path.join(d, 'design');
  fs.mkdirSync(디);
  const 심기 = (v) => spawnSync(process.execPath, ['--input-type=module', '-e', 심, 디], { input: JSON.stringify(v), encoding: 'utf8' });
  assert.equal(심기(씨).status, 0);
  assert.equal(읽(path.join(디, '2026-12-02', '판.json')), '[{"id":"x"}]');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(디, '2026-12-02', '판.json')).mode & 0o777, 0o640);
  assert.equal(심기([{ ...씨[0], b64: b({ 새: 1 }) }]).status, 0);
  assert.equal(읽(path.join(디, '2026-12-02', '판.json')), '[{"id":"x"}]', '서버에 있던 것은 덮지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(디, '2026-12-02')), ['판.json']);
  assert.notEqual(심기([{ ...씨[0], name: '../../x.json' }]).status, 0);
});

test('설치 묶음만으로 스크럽과 리허설을 불러오며 PC용 tier4-read는 수집과 설치 양쪽에서 거부한다', async t => {
  const { collectFiles } = await imp('설치.mjs');
  const dir = tmp(t, 'isolated-bundle');
  const files = collectFiles();
  const reader = 'tools/lib/tier4-read.mjs';
  assert.ok(!files.includes(reader));
  for (const rel of files) write(path.join(dir, rel), fs.readFileSync(path.join(REPO, rel)));
  assert.equal(fs.existsSync(path.join(dir, reader)), false);
  const load = rel => import(pathToFileURL(path.join(dir, 'tools', rel)).href);
  assert.equal(typeof (await load('원장스크럽검증.mjs')).runAutonomousScrubAndPublish, 'function');
  assert.equal(typeof (await load('결정론리허설.mjs')).loadRehearsalSnapshot, 'function');
  assert.deepEqual(collectFiles(dir), files);

  const forbidden = { message: 'TIER4_READ_FORBIDDEN_ON_SERVER' };
  const other = write(path.join(dir, 'tools/자동화서버/probe.mjs'), "await import('../lib/tier4-read.mjs');");
  assert.throws(() => collectFiles(dir), forbidden);
  write(path.join(dir, reader), 'export const test = true;');
  write(other, "require('../lib/tier4-read.mjs');");
  assert.throws(() => collectFiles(dir), forbidden);
  fs.unlinkSync(other);
  fs.appendFileSync(path.join(dir, 'tools/결정론리허설.mjs'), "\nimport './lib/tier4-read.mjs';\n");
  assert.throws(() => collectFiles(dir), forbidden);

  // 셸이 올린 묶음을 푸는 실제 검사 코드를 격리해서 실행한다.
  const source = /--input-type=module -e '([\s\S]*?)' "\$bundle"/.exec(셸함수('install_app'))[1];
  const bundle = write(path.join(dir, 'bundle.json'), JSON.stringify({ schema: 'synk-auto-bundle/v1',
    files: [{ path: reader, b64: '', sha256: sha('') }] }));
  const dest = path.join(dir, 'dest');
  const check = spawnSync(process.execPath, ['--input-type=module', '-e', source, bundle, dest], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Error: BAD_PATH tools\/lib\/tier4-read\.mjs/);
  assert.ok(!fs.existsSync(path.join(dest, reader)));
});

test('설치: 서버 몫만 묶고(PC 도구 · 일꾼 밖 코드 없음), sha256 · LF를 지키며, 커밋하지 않은 파일이 있으면 멈춘다', async (t) => {
  const m = await imp('설치.mjs');
  const files = m.collectFiles();
  for (const f of ['설치.mjs', '서버준비.sh', '받기.cjs', '받기예약.ps1', '메일연결.mjs', '노드.mjs', '단위만들기.mjs', 'README.md']) assert.ok(!files.includes(`tools/자동화서버/${f}`), f);
  assert.ok(files.includes('tools/자동화서버/bin/내보내기읽기.py') && files.includes('tools/lib/텔레그램보내기.js') && files.includes('tools/lib/클로드키.js') && files.includes('tools/자동화서버/bin/실행.mjs'));
  const 추가 = ['packages/motif/src/constants.mjs', 'packages/motif/src/gate.mjs', 'tools/판단예산발급.mjs',
    'tools/원장스크럽검증.mjs', 'tools/결정론리허설.mjs', 'tools/고유엔진주간증류.mjs', 'tools/고유엔진증류팩.mjs'];
  assert.deepEqual(files.filter((f) => !/^tools\/(?:(?:자동화서버|lib)\/|원장드레인\.mjs$|cortex-native\/pins\.json$)/.test(f)), 추가.sort());
  assert.ok(!files.includes('tools/lib/tier4-read.mjs'));
  assert.deepEqual(files.filter(f => f.startsWith('tools/cortex-native/')), ['tools/cortex-native/pins.json']);
  assert.ok(files.includes('tools/원장드레인.mjs') && files.includes('tools/lib/원장스풀러.js'));
  const b = JSON.parse(m.buildBundle(files, REPO, 'a'.repeat(40)));
  for (const f of b.files) { const buf = Buffer.from(f.b64, 'base64'); assert.equal(sha(buf), f.sha256); assert.ok(!buf.includes(13), f.path); }
  // 묶음만으로 서버에서 실제로 불러진다
  const d = tmp(t, 'app');
  for (const f of b.files) write(path.join(d, ...f.path.split('/')), Buffer.from(f.b64, 'base64'));
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(pathToFileURL(path.join(d, 'tools', '자동화서버', 'lib', '작업.mjs')).href)}); console.log(Object.keys(m.작업표).length)`], { encoding: 'utf8' });
  assert.equal(r.stdout.trim(), '16', r.stderr);
  // 늦게 불러오는 리허설도 공용 리포나 PC의 관리 API 없이 서버 묶음 안에서 끝나야 한다.
  const { sovereignRefresh } = await import(pathToFileURL(path.join(d, 'tools', '자동화서버', 'jobs', 'sovereign-refresh.mjs')));
  const cred = path.join(d, 'cred');
  write(path.join(cred, 'tier4-drain.json'), JSON.stringify({ url: 'https://qiwxeddwwnzkwalpsuty.supabase.co', serviceRoleKey: 'local-test' }));
  const refreshed = await sovereignRefresh({ p: { root: d, cred }, env: {}, now: Date.now,
    fetchImpl: async url => Response.json({ ok: true, result: url.endsWith('system_fetch_unscrubbed_tier4_batch')
      ? [] : { verified_by_task: [], observations: [], engine_observations: [] } }) });
  assert.equal(refreshed.code, 'AUTONOMOUS_NO_ACTIVE_MODELS');
  assert.deepEqual(JSON.parse(읽(path.join(d, 'sovereign', '고유엔진_매니페스트.json'))).models, []);
  // CD3: 텔레그램 도구는 앱 묶음의 것이고, 묶음만으로 돈다
  const { 텔레그램도구, 텔레그램보내기 } = await imp('lib/작업.mjs');
  assert.equal(텔레그램도구, path.join(REPO, 'tools', 'lib', '텔레그램보내기.js'));
  assert.equal(spawnSync(process.execPath, [path.join(d, 'tools', 'lib', '텔레그램보내기.js')], { encoding: 'utf8' }).status, 2, '쓰는 법까지 뜬다');
  const w = await 서버폴더(t);
  let 준 = null;
  await 텔레그램보내기({ p: w.p, node: 'node', childEnv: (x) => x, run: async (cmd, args, o) => { 준 = [args[0], o.cwd]; return { ...성공, out: '{"ok":true}' }; } }, 'x');
  assert.equal(준[0], 텔레그램도구);
  assert.ok(!준[0].startsWith(w.p.repo) && !준[1].startsWith(w.p.repo), '공용 리포 코드를 실행하지 않는다');
  // 미커밋 검사
  const 깨끗 = 'x\n', blob = m.깃blob(Buffer.from(깨끗)), 준비 = 'tools/자동화서버/서버준비.sh';
  const 가짜git = ({ status = '', ls = ['a.js'], tree = blob, 커밋 = [준비] } = {}) => (args) => ({ code: 0, out: args[0] === 'status' ? status : args[0] === 'ls-files' ? [...ls, 준비].join('\0') : args.includes('--name-only') ? 커밋.join('\0') : [`100644 blob ${tree}\ta.js`, `100644 blob ${blob}\t${준비}`].join('\0') });
  const 검 = (o, text = 깨끗, 준비글자 = 깨끗) => m.미커밋확인(['a.js'], { git: 가짜git(o), readFile: (f) => Buffer.from(f === 준비 ? 준비글자 : text) });
  assert.deepEqual(검({}), []);
  assert.deepEqual(검({ status: ' M a.js\n' }), ['a.js']);
  assert.deepEqual(검({ ls: [] }), ['a.js'], '추적하지 않는 파일');
  assert.deepEqual(검({}, '몰래 바꿈\n'), ['a.js'], 'git이 못 보게 숨긴 수정도 본다');
  assert.deepEqual(검({}, 깨끗, '몰래 바꿈\n'), [준비], 'root로 도는 서버준비.sh도 본다(GE3)');
  assert.throws(() => 검({ 커밋: [준비, 'tools/자동화서버/systemd/synk-auto-design-ref.timer'] }), /MISSING_COMMITTED_FILES.*design-ref\.timer/, '펼치지 않은 커밋 파일이 있으면 멈춘다(GE4)');
  assert.deepEqual(검({ 커밋: [준비, 'tools/자동화서버/받기.cjs', 'tools/자동화서버/README.md'] }), [], 'PC 전용은 세지 않는다');
  assert.throws(() => 검({ 커밋: [준비, 'tools/자동화서버/bin/README.md'] }), /MISSING_COMMITTED/, 'PC 전용은 맨 위 폴더에서만');
  // 차례: 묶음 올림 → deploy 한 번
  const 한 = [];
  m.installSteps({ upload: (buf, remote) => 한.push(['upload', remote]), prep: (a) => 한.push(a) }, { bundle: '{}', enable: true, commit: 'b'.repeat(40) });
  assert.equal(한.length, 2);
  assert.match(한[1].join(' '), /^deploy \/tmp\/synk-auto-bundle-[0-9a-f]{12}\.json [0-9a-f]{64} b{40} enable$/);
  assert.equal(한[0][1], 한[1][1]);
  assert.throws(() => m.installSteps({}, { bundle: '{}', commit: 'short' }), /커밋/);
  assert.equal(m.runNowTimeout('origin-build').serverSec, 93 * 60);
});

test('서버준비.sh: 문법이 맞고, 세 사용자 · 폴더 권한 · 리포 쓰기 막음 · 자격 빈 자리를 지킨다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const f = path.join(AUTO, '서버준비.sh');
  const r = spawnSync(gitBash(), ['-n', f.replaceAll('\\', '/')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const s = 읽(f);
  assert.ok(!s.includes('\r'));
  assert.doesNotMatch(s, /LoadCredentialDirectory|usermod[^\n]*(sudo|docker)/);
  // 외부 서비스 계정은 존재 확인, 자기 스풀의 소유자 지정과 기존 파일 이관에만 쓴다.
  const argonUser = 'id -u synk-argon-ultra >/dev/null 2>&1 || return 0';
  const argonHome = 'local home=/home/synk-argon-ultra';
  const argonMove = 'AGENT=synk-argon-ultra migrate_agent_spool "$home" "$ROOT/data/ledger-spool-argon"';
  // 계정 이름 없이 $home만 쓰는 추가 명령도 잡도록 함수의 순서와 본문 전체를 확인한다.
  assert.deepEqual(셸함수('migrate_argon_spool').split('\n').map(l => l.trim()).filter(Boolean), [
    'migrate_argon_spool() {',
    argonUser,
    argonHome,
    '[ -d "$home/SYNK_보안/원장스풀" ] || return 0',
    argonMove,
    '}',
  ]);
  assert.match(s, /^  migrate_agent_spool\n  migrate_ops_spool\n  migrate_argon_spool\n  migrate_mail_spool\n  migrate_collect_spool$/m);
  assert.ok(셸함수('migrate_mail_spool').includes('AGENT="$MAIL" migrate_agent_spool "/var/lib/$MAIL" "$ROOT/data/ledger-spool-mail"'));
  const outsiders = s.split('\n').filter(l => /synk-ops|synk-argon-ultra|synk-collect/.test(l)).map(l => l.trim());
  assert.deepEqual(outsiders, [
    'id -u synk-ops >/dev/null 2>&1 || return 0',
    'AGENT=synk-ops migrate_agent_spool /var/lib/synk-ops "$ROOT/data/ledger-spool-ops"',
    argonUser,
    argonHome,
    argonMove,
    'id -u synk-collect >/dev/null 2>&1 || return 0',
    'AGENT=synk-collect migrate_agent_spool /var/lib/synk-collect "$ROOT/data/ledger-spool-collect"',
    ...[['ops', 'synk-ops'], ['argon', 'synk-argon-ultra'], ['collect', 'synk-collect']].flatMap(([id, user]) => [
      `if id -u ${user} >/dev/null 2>&1; then`,
      ...['', '/deferred', '/quarantine'].map(sub => `d $ROOT/data/ledger-spool-${id}${sub} 2770 ${user} $SPOOL_GROUP -`),
    ]),
  ]);
  for (const l of ['d $ROOT/state 2770 root $SHARED -', 'd $ROOT/state/runs 2770 root $SHARED -', 'd $ROOT/state/mail 0700 $MAIL $MAIL -', 'd $ROOT/data/tip-cache 2770 $BASE $SHARED -', 'd $ROOT/repo 2750 $BASE $SHARED -', 'd $ROOT/work 0700 $AGENT $AGENT -', 'd $ROOT/exports/patches 2750 $AGENT $EXPORT_GROUP 60d', 'd $ROOT/exports/mail-sweep 2750 $MAIL $EXPORT_GROUP 30d', 'd $SECRETS 0700 root root -']) assert.ok(s.includes(`\n${l}\n`), l);
  assert.doesNotMatch(s, /state(?:\/runs)? 3770/, 'sticky면 fs.protected_regular=2에서 남의 기록을 못 쓴다(CC4)');
  assert.match(s, /install -o root -g "\$SHARED" -m 0660 \/dev\/null "\$ROOT\/state\/history\.jsonl"/);
  // GE2: root는 서비스 사용자의 리포에서 git을 돌리지 않는다
  assert.match(/^.*log -1 --format='%h %cI'.*$/m.exec(s)[0], /runuser -u "\$BASE" -g "\$SHARED" -- env GIT_CONFIG_NOSYSTEM=1 git .*-c core\.hooksPath=\/dev\/null -c log\.showSignature=false/);
  assert.match(s, /chmod -R g-w,g\+rX,o-rwx "\$repo"/);
  assert.match(s, /mail-accounts\/v1","accounts":\[\]/, '메일을 연결하지 않아도 단위가 시작된다');
  for (const n of ['deploy', 'install-creds', 'enable', 'disable']) assert.match(s, new RegExp(`^  ${n}\\)\\s+install_lock;`, 'm'));
  assert.match(s, /\[ -e "\$ETC\/off\.install" \] && die/, '끝나지 않은 설치를 켜기로 넘어가지 않는다');
  assert.match(s, /sha256sum < "\$d\/\$f"[\s\S]*?Node sha256이 다르다/);
});

test('노드: 방화벽을 바꾸지 않고, 표준 서버 몸이며, 열쇠가 바뀌거나 다른 서버면 붙지 않는다', async (t) => {
  const m = await imp('노드.mjs');
  const src = 읽(path.join(AUTO, '노드.mjs'));
  assert.doesNotMatch(src, /'(POST|PUT|PATCH|DELETE)', `\$\{BASE\}\/global\/firewalls/);
  assert.equal((src.match(/firewalls/g) || []).length, 1, '방화벽은 한 번 읽기만');
  assert.equal(m.PROJECT, 'project-8e081299-8708-4cc1-9aa');
  const 몸 = m.서버몸('ssh-ed25519 AAA x');
  assert.deepEqual([몸.name, 몸.machineType, 몸.disks[0].initializeParams.diskSizeGb, 몸.scheduling.provisioningModel, 몸.serviceAccounts], ['synk-auto-1', 'zones/asia-northeast3-a/machineTypes/e2-standard-4', '80', 'STANDARD', undefined]);
  assert.match(몸.disks[0].initializeParams.diskType, /pd-balanced$/);
  const d = tmp(t, 'node');
  const known = path.join(d, 'known');
  let 키 = 'A'.repeat(68), 서 = { id: '123456789', name: 'synk-auto-1', status: 'RUNNING', networkInterfaces: [{ accessConfigs: [{ natIP: '1.2.3.4' }] }] };
  const fetch = async (u) => 응답(200, /getGuestAttributes/.test(u) ? { queryValue: { items: [{ key: 'ssh-ed25519', value: 키 }] } } : 서);
  const o = { tok: 'x', known, fetch };
  await assert.rejects(m.currentAddress(o), /HOST_KEY_NOT_PINNED/);
  assert.equal(await m.키고정('x', 서, { known, fetch }), true);
  assert.equal(읽(known), `synk-auto ssh-ed25519 ${'A'.repeat(68)}\n`);
  assert.equal(await m.currentAddress(o), '1.2.3.4');
  키 = 'B'.repeat(68);
  await assert.rejects(m.키고정('x', 서, { known, fetch }), /다르다/);
  서 = { ...서, id: '999999999' };
  await assert.rejects(m.currentAddress(o), /NODE_MISMATCH/);
  서 = { ...서, status: 'TERMINATED' };
  await assert.rejects(m.currentAddress(o), /NODE_NOT_RUNNING/);
  const a = m.sshArgs('1.2.3.4').join(' ');
  for (const k of ['StrictHostKeyChecking=yes', 'HostKeyAlias=synk-auto', 'BatchMode=yes', 'synk@1.2.3.4']) assert.ok(a.includes(k), k);
  assert.throws(() => m.sshArgs('1.2.3.4; rm -rf /'), /ADDRESS/);
  assert.ok(m.KEY.endsWith('synk_auto') && m.KNOWN.endsWith('known_hosts_synk_auto') && m.ALIAS === 'synk-auto');
});

test('저장소: 자동화서버 파일은 LF로 받고, README가 비상 정지와 패치 보기를 알려 준다', () => {
  assert.match(읽(path.join(REPO, '.gitattributes')), /^tools\/자동화서버\/\*\* text eol=lf\r?$/m);
  const s = 읽(path.join(AUTO, 'README.md'));
  for (const k of ['설치.mjs --끄기', '받기.cjs --패치목록', '메일연결.mjs --연결', 'synk-auto-agent', 'synk-auto-mail']) assert.ok(s.includes(k), k);
});

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('회귀 GC8: 두 계정을 동시에 연결해도 둘 다 목록에 남는다', async (t) => {
  const d = tmp(t, 'connect');
  const js = write(path.join(d, 'c.mjs'), `
    import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
    const m = await import(${JSON.stringify(pathToFileURL(path.join(AUTO, '메일연결.mjs')).href)});
    const [email, dir] = process.argv.slice(2);
    const 자리 = (n) => path.join(dir, crypto.createHash('sha1').update(n).digest('hex'));
    const 잠 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const store = { 읽기: (n) => { let v = null; try { v = JSON.parse(fs.readFileSync(자리(n), 'utf8')); } catch {} 잠(300); return v; }, 쓰기: (n, v) => { 잠(300); fs.writeFileSync(자리(n), JSON.stringify(v)); }, 지우기: () => {} };
    m.저장({ address: email, refreshToken: 'r' }, { id: 'cid' }, store, { lockFile: path.join(dir, 'x.lock') });
  `);
  const 돌 = (email) => new Promise((r) => { const c = require('node:child_process').spawn(process.execPath, [js, email, d], { windowsHide: true }); let e = ''; c.stderr.on('data', (x) => { e += x; }); c.on('close', (code) => r([code, e])); });
  const 답 = await Promise.all([돌('a@x.com'), 돌('b@x.com')]);
  assert.deepEqual(답.map((x) => x[0]), [0, 0], 답.map((x) => x[1]).join());
  const m = await imp('메일연결.mjs');
  const 목록 = JSON.parse(읽(path.join(d, crypto.createHash('sha1').update(m.자격이름).digest('hex'))));
  assert.deepEqual(목록.accounts.map((a) => a.email).sort(), ['a@x.com', 'b@x.com']);
});

test('네이티브 업로드는 ELF 옆의 두 색인 이름을 지원하고 검증한 바이트만 따로 올린다', async t => {
  const { verifyNativeUpload, installSteps } = await imp('설치.mjs');
  const d = tmp(t, 'native-upload');
  const elf = Buffer.from('\x7fELFexample'), refs = Buffer.from('example-index');
  const file = write(path.join(d, 'example.bin'), elf);
  const pin = { sha256: sha(elf), size: elf.length };
  const pins = { schema: 'synk-cortex-native-pins/v1', protocolVersion: 1, binaries: { 'linux-x64': pin } };
  const bundle = JSON.stringify({ files: [{ path: 'tools/cortex-native/pins.json', b64: Buffer.from(JSON.stringify(pins)).toString('base64') }] });
  const send = native => {
    const calls = [];
    installSteps({ upload: (bytes, remote) => calls.push([remote, bytes]), prep: args => calls.push(args) }, { bundle, native });
    return calls;
  };
  const plain = verifyNativeUpload(file, pins);
  assert.deepEqual(plain, { bytes: elf, pin });
  const legacy = send(plain);
  assert.deepEqual(legacy[1], ['install-native', legacy[0][0], pin.sha256, String(pin.size)]);
  const read = fs.readFileSync;
  const digestPath = path.join(REPO, 'tools/cortex-native/solio-index-linux.sha256');
  t.mock.method(fs, 'readFileSync', (p, ...args) => p === digestPath ? sha(refs) + '\n' : read(p, ...args));
  for (const sidecar of [file + '.refs', path.join(d, 'example.refs')]) {
    write(sidecar, 'wrong');
    assert.throws(() => verifyNativeUpload(file, pins), /CORTEX_INDEX_HASH_MISMATCH/);
    write(sidecar, refs);
    const native = verifyNativeUpload(file, pins);
    fs.unlinkSync(sidecar);
    assert.deepEqual(native.refs, { bytes: refs, sha256: sha(refs), size: refs.length });
    const calls = send(native);
    const remote = calls[0][0], remoteRefs = remote.replace(/\.bin$/, '.refs');
    assert.match(remote, /^\/tmp\/synk-auto-native-[0-9a-f]{24}\.bin$/);
    assert.deepEqual(calls.slice(0, 3), [[remote, elf], [remoteRefs, refs],
      ['install-native', remote, pin.sha256, String(pin.size), remoteRefs, sha(refs), String(refs.length)]]);
    assert.equal(calls[4][0], 'deploy');
  }
});

test('서버준비.sh는 색인의 원본과 복사본을 검증하고 오래된 실행 파일과 색인을 함께 지운다', { skip: !gitBash() && 'bash 없음' }, t => {
  const d = tmp(t, 'native-pair');
  const install = 준비글().match(/^install_native\(\) \([\s\S]*?^\)/m)[0];
  assert.ok(install.includes('install -o root -g root -m 0644 -- "$refs_src" "$stage/$name.refs"'));
  assert.ok(install.includes('mv -fT -- "$stage/$name.refs" "$ROOT/bin/$name.refs"'));
  const old = path.join(d, 'bin/synk-cortex-aaaaaaaaaaaa');
  for (const name of ['a', 'b', 'c', 'd']) {
    const f = write(path.join(d, 'bin/synk-cortex-' + name.repeat(12)), 'binary');
    write(f + '.refs', 'index');
    fs.utimesSync(f, name.charCodeAt(0) * 1000, name.charCodeAt(0) * 1000);
  }
  const base = `ROOT='${길(d)}'
OPT="$ROOT/opt"
${셸함수('prune_native')}`;
  const prune = 셸(d, base + '\nprune_native synk-cortex-dddddddddddd');
  assert.equal(prune.status, 0, prune.stderr);
  assert.ok(!fs.existsSync(old) && !fs.existsSync(old + '.refs'));
  assert.equal(fs.readdirSync(path.join(d, 'bin')).length, 6);
  if (process.platform !== 'linux') return;
  // 실제 ELF를 사용한다. 시험 계정에는 root 소유권 지정만 생략한다.
  const prefix = '/tmp/synk-auto-native-' + crypto.randomBytes(12).toString('hex');
  const hash = sha(fs.readFileSync('/bin/true'));
  const target = path.join(d, 'bin/synk-cortex-' + hash.slice(0, 12));
  const run = (content, corrupt = false) => 셸(d, `${base}
${셸함수('ensure_native_bin')}
${install}
install() {
  local args=()
  while [ "$#" -gt 0 ]; do
    case "$1" in -o|-g) shift 2 ;; *) args+=("$1"); shift ;; esac
  done
  command install "\${args[@]}"
  ${corrupt ? 'if [[ "\${args[-1]}" = *.refs ]]; then printf wrong > "\${args[-1]}"; fi' : ''}
}
cp /bin/true ${prefix}.bin
printf %s '${content}' > ${prefix}.refs
install_native ${prefix}.bin ${hash} "$(stat -c %s /bin/true)" ${prefix}.refs ${sha('index')} 5`);
  for (const result of [run('wrong'), run('index', true)]) {
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /색인 파일 sha256/);
    assert.ok(!fs.existsSync(target) && !fs.existsSync(target + '.refs'));
  }
  const result = run('index');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(sha(fs.readFileSync(target)), hash);
  assert.equal(읽(target + '.refs'), 'index');
  assert.equal(fs.statSync(target + '.refs').mode & 0o777, 0o644);
  assert.ok(!fs.existsSync(prefix + '.bin') && !fs.existsSync(prefix + '.refs'));
  assert.ok(!fs.readdirSync(path.join(d, 'bin')).some(name => name.startsWith('.native.')));
});

test('서버준비.sh는 핀과 실행 검사가 모두 맞아야 앱을 바꾼다', { skip: !gitBash() && 'bash 없음' }, t => {
  const d = tmp(t, 'native');
  const install = 준비글().match(/^install_native\(\) \([\s\S]*?^\)/m)[0];
  assert.match(install, /sha256sum < "\$stage\/\$name"[\s\S]*?"\$stage\/\$name" --version >\/dev\/null \|\| die[\s\S]*?mv -fT/);
  assert.match(셸함수('install_app'), /verify_app_native "\$dest" \|\| die [^\n]+\n  ln -sfn/);
  const pins = path.join(d, 'app/tools/cortex-native/pins.json');
  const script = '#!/bin/bash\n[ "$1" = --version ] && exit 0\nexit 1\n';
  const pin = { size: Buffer.byteLength(script), sha256: sha(script) };
  const file = path.join(d, 'bin/synk-cortex-' + pin.sha256.slice(0, 12));
  const seal = p => write(pins, JSON.stringify({ schema: 'synk-cortex-native-pins/v1', protocolVersion: 1, binaries: { 'linux-x64': p } }));
  const verify = ok => {
    const result = 셸(d, `ROOT='${길(d)}'
${셸함수('verify_app_native').replace('"$OPT/bin/node"', 'node')}
verify_app_native "$ROOT/app"`);
    assert.equal(result.status, ok ? 0 : 1, result.stderr);
  };
  verify(true);
  seal(null);
  verify(true);
  seal(pin);
  verify(false);
  write(file, script);
  fs.chmodSync(file, 0o755);
  verify(true);
  seal({ ...pin, size: pin.size + 1 });
  verify(false);
  seal(pin);
  const broken = script.replace('exit 0', 'exit 1');
  write(file, broken);
  verify(false);
  const failed = write(path.join(d, 'bin/synk-cortex-' + sha(broken).slice(0, 12)), broken);
  fs.chmodSync(failed, 0o755);
  seal({ ...pin, sha256: sha(broken) });
  verify(false);
});

test('회귀 GC2: 받기는 전용 사용자와 열쇠로만 붙고, 설치가 열쇠를 만들어 서버로 넘긴다', async (t) => {
  const n = await imp('노드.mjs'), m = await imp('설치.mjs');
  const a = n.pullSshArgs('1.2.3.4');
  assert.deepEqual([a.at(-1), a[1], n.PULL_USER], ['synk-auto-pull@1.2.3.4', n.PULL_KEY, 'synk-auto-pull']);
  assert.ok(n.PULL_KEY.endsWith('synk_auto_pull') && n.PULL_KEY !== n.KEY && a.includes('StrictHostKeyChecking=yes'));
  const src = 읽(path.join(AUTO, '받기.cjs'));
  assert.doesNotMatch(src, /n\.sshArgs|n\.KEY\b/);
  assert.match(src, /n\.pullSshArgs\(c\.주소\)/);
  const key = path.join(tmp(t, 'key'), 'k');
  const 부름 = [], 좋은 = `ssh-ed25519 ${'A'.repeat(68)} synk-auto-pull`;
  const run = (args) => { 부름.push(args); fs.writeFileSync(key, 'PRIVATE'); fs.writeFileSync(`${key}.pub`, `${좋은}\n`); return { status: 0, stdout: '' }; };
  assert.deepEqual([m.받기공개키({ key, run }), m.받기공개키({ key, run })], [좋은, 좋은]);
  assert.deepEqual(부름, [['-t', 'ed25519', '-N', '', '-C', 'synk-auto-pull', '-f', key]], '있으면 다시 만들지 않는다');
  fs.writeFileSync(`${key}.pub`, 'ssh-rsa X');
  assert.throws(() => m.받기공개키({ key, run }), /꼴/);
  const 한 = [];
  m.installSteps({ upload: () => {}, prep: (...x) => 한.push(x) }, { bundle: '{}', commit: 'b'.repeat(40), pullKey: 'ssh-ed25519 X' });
  assert.deepEqual(한[0][1], { SYNK_PULL_PUBKEY_B64: 'ssh-ed25519 X' });
  // CC5: 원문 → scriptWithVars의 base64 한 줄 → 서버의 pull_key_text까지 실제로 이어 본다
  한.length = 0;
  m.installSteps({ upload: () => {}, prep: (...x) => 한.push(x) }, { bundle: '{}', commit: 'b'.repeat(40), pullKey: 좋은 });
  const 글 = m.scriptWithVars(`set -euo pipefail\n${셸함수('pull_key_text')}\npull_key_text "\${SYNK_PULL_PUBKEY_B64:-}"\n`, 한[0][1]);
  assert.equal(글.toString().split('\n')[0], `SYNK_PULL_PUBKEY_B64='${Buffer.from(좋은).toString('base64')}'`);
  if (gitBash()) { const r = spawnSync(gitBash(), ['-s'], { input: 글, encoding: 'utf8' }); assert.deepEqual([r.status, r.stdout], [0, 좋은], r.stderr); }
});

test('회귀 GC3: --원격무시여도 미커밋 검사를 하고, 검증한 바이트 그대로 묶는다', async (t) => {
  const m = await imp('설치.mjs');
  const w = await 세상(t, { 'tools/자동화서버/a.mjs': '// 검증본\n', 'tools/lib/b.js': '// 공용\n', 'tools/자동화서버/서버준비.sh': '# 준비\n' });
  const 준비 = 'tools/자동화서버/서버준비.sh';
  const files = ['tools/lib/b.js', 'tools/자동화서버/a.mjs'];
  const r = m.검증된파일(files, { repo: w.seed });
  assert.deepEqual([r.걸림, [...r.버퍼.keys()].sort()], [[], [...files, 준비].sort()]);
  // 검사를 마친 뒤 디스크가 바뀌어도 묶음은 검증한 바이트다
  let n = 0;
  const readFile = (rel) => { const f = path.join(w.seed, ...rel.split('/')), b = fs.readFileSync(f); n += 1; if (!rel.startsWith('tools/lib/')) fs.writeFileSync(f, '// 그새 바뀜\n'); return b; };
  const 낸 = m.검증한묶음(files, w.head, { repo: w.seed, readFile });
  const j = JSON.parse(낸.bundle);
  assert.equal(낸.prep.toString(), '# 준비\n', '서버준비.sh도 검증한 바이트를 넘긴다(GE3)');
  assert.ok(!j.files.some((x) => x.path === 준비));
  assert.deepEqual([n, Buffer.from(j.files.find((x) => x.path.endsWith('a.mjs')).b64, 'base64').toString()], [3, '// 검증본\n']);
  assert.throws(() => m.검증한묶음(files, w.head, { repo: w.seed }), /UNCOMMITTED_CHANGES.*a\.mjs/);
  assert.throws(() => m.buildBundle(files, w.seed, null, { buffers: new Map() }), /검증하지 않은/);
  const src = 읽(path.join(AUTO, '설치.mjs'));
  assert.doesNotMatch(src, /if \(!has\('--원격무시'\)\)/);
  assert.match(src, /const \{ bundle, prep \} = 검증한묶음\(files, commit\);/);
  assert.match(src, /prep: \(args, vars\) => prepOn\(host, args, vars, undefined, prep\)/);
  // GE4: 실제 저장소에서 펼치지 않은(skip-worktree) 파일
  git(w.seed, 'checkout', '-q', '-f', 'HEAD'); git(w.seed, 'update-index', '--skip-worktree', 'tools/자동화서버/a.mjs'); fs.rmSync(path.join(w.seed, 'tools/자동화서버/a.mjs'));
  assert.throws(() => m.미커밋확인(['tools/lib/b.js'], { repo: w.seed }), /MISSING_COMMITTED_FILES.*a\.mjs/);
});

test('회귀 CC5 · GA9: design-ref 단위가 브라우저 자리를 알고, README가 PC 예약을 끄는 차례를 모두 적는다', () => {
  const s = 읽(path.join(AUTO, 'systemd', 'synk-auto-design-ref.service'));
  assert.match(s, /^Environment=PLAYWRIGHT_BROWSERS_PATH=\/opt\/synk-auto\/playwright$/m);
  assert.match(s, /^Environment=NODE_PATH=\/opt\/synk-auto\/cli\/node_modules$/m);
  const r = 읽(path.join(AUTO, 'README.md'));
  for (const k of ['SYNK tip ledger sync', 'SYNK 팁 적용안', 'SYNK 서울 하루 자료 재확인', 'SYNK 자기 개선', 'tools/수집/목록.json', '디자인참고', 'origin-daily-plan', 'origin-daily-chief', 'origin-daily-build', 'path-official-data-refresh', 'synk-daily-mail-sweep', 'synk-auto-pull']) assert.ok(r.includes(k), k);
  const 걷 = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? 걷(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of 걷(AUTO)) assert.ok(!fs.readFileSync(f).includes(13), `CRLF: ${f}`);
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GD13: GCE 작업 기다림은 조회가 느려도 지정한 초를 넘기지 않는다', async () => {
  const { 기다림 } = await imp('노드.mjs');
  let 시 = 0, n = 0;
  const o = { 시계: () => 시, 잠: async (ms) => { 시 += ms; }, fetch: async () => { n += 1; 시 += 5000; return 응답(200, { status: 'RUNNING' }); } };
  await assert.rejects(기다림('t', { selfLink: 'https://x' }, 240, o), /제한 시간/);
  assert.ok(시 <= 240_000 && n === 30, `${시} ${n}`);
  await 기다림('t', { selfLink: 'https://x' }, 240, { ...o, fetch: async () => 응답(200, { status: 'DONE' }) });
  await assert.rejects(기다림('t', { selfLink: 'https://x' }, 240, { ...o, fetch: async () => 응답(200, { status: 'DONE', error: { x: 1 } }) }), /작업 실패/);
});

test('r2 GD4 · GE8: 자격 묶음에 읽기 전 시각과 최근 디자인 자료(그림 · 비밀값 · 깨진 것 뺌)가 실리고, 올리기는 한 번에 하나다', async (t) => {
  const m = await imp('설치.mjs');
  const d = tmp(t, 'seed'), 뿌리 = path.join(d, 'Documents', 'SYNK-보관함', '디자인수집');
  const 넣 = (rel, v) => write(path.join(뿌리, ...rel.split('/')), typeof v === 'string' ? v : JSON.stringify(v));
  넣('2026-12-02/판.json', [{ id: 'a' }]); 넣('2026-12-02/모음.json', { 어워즈: [] }); 넣('2026-12-02/실측.json', []); 넣('2026-12-02/답_sol.json', { 결과: '받음' });
  넣('2026-12-02/shots/a.jpg', 'JPG'); 넣('2026-12-02/기타.json', {}); 넣('2026-08-01/판.json', []); 넣('아무/판.json', []); 넣('2026-12-01/판.json', '{깨짐'); 넣('2026-12-03/판.json', { k: 가짜키('D') });
  const o = { home: d, local: path.join(d, 'none'), store: () => null, mail: () => null, now: 지금ms };
  const { payload, 목록 } = m.credsPayload(o);
  const v = JSON.parse(payload);
  assert.deepEqual([v.issuedAt, v.designSeed.keep], [지금ms, true]);
  assert.deepEqual(v.designSeed.files.map((f) => `${f.date}/${f.name}`).sort(), ['2026-12-02/답_sol.json', '2026-12-02/모음.json', '2026-12-02/실측.json', '2026-12-02/판.json'].sort());
  assert.equal(Buffer.from(v.designSeed.files.find((f) => f.name === '판.json').b64, 'base64').toString(), '[{"id":"a"}]');
  assert.doesNotMatch(v.designSeed.files.map((f) => Buffer.from(f.b64, 'base64').toString()).join('\n'), /sk-ant|JPG/);
  assert.ok(목록.some(([n, size]) => /디자인 자료 4개/.test(n) && size > 0));
  assert.equal(JSON.parse(m.credsPayload({ ...o, home: path.join(d, 'none') }).payload).designSeed, undefined);
  const lockFile = path.join(d, 'x.lock');
  m.자격잠금(() => assert.throws(() => m.자격잠금(() => 1, { lockFile }), /CREDS_UPLOAD_BUSY/), { lockFile });
  assert.equal(m.자격잠금(() => 7, { lockFile }), 7);
  assert.match(읽(path.join(AUTO, '설치.mjs')), /자격잠금\(\(\) => \{\s+const \{ payload, 목록 \} = credsPayload\(\);[\s\S]*?prepOn\(host, \['install-creds'\]/);
  const inst = 셸함수('install_creds');
  assert.match(inst, /runuser -u "\$BASE" -g "\$BASE" -- .*"\$SEED_JS" "\$ROOT\/data\/design" < "\$seed"/, '디자인 자료는 root가 아니라 synk-auto로 심는다');
  if (!gitBash()) return;
  // 셸 함수 전체를 실제로 돌린다(사용자 · 소유만 가짜)
  const etc = path.join(d, 'etc'), root = path.join(d, 'srv');
  fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true }); fs.mkdirSync(path.join(root, 'data', 'design'), { recursive: true });
  const 변수글 = (n) => new RegExp(`^${n}='\\n[\\s\\S]*?^'$`, 'm').exec(준비글())[0];
  const 넣기 = (값) => 셸(d, `ETC='${길(etc)}'\nSECRETS="$ETC/secrets"\nROOT='${길(root)}'\nSHARED=s\nBASE=b\nnodebin='${길(process.execPath)}'\ngetent() { :; }\ninstall() { :; }\nrunuser() { while [ "$1" != -- ]; do shift; done; shift; "$@"; }\nmktemp() { command mktemp '${길(d)}/seed.XXXXXX'; }\n${변수글('CREDS_JS')}\n${변수글('SEED_JS')}\n${inst.replaceAll('"$OPT/bin/node"', '"$nodebin"')}\nSYNK_CREDS_B64='${Buffer.from(JSON.stringify(값)).toString('base64')}'\ninstall_creds`);
  const 값 = { ...v, issuedAt: Date.now(), etc: { 'telegram.env': Buffer.from('TELEGRAM_BOT_TOKEN=x\n').toString('base64') } };
  const 나쁜 = 넣기({ ...값, schema: 'x' });
  assert.equal(나쁜.status, 1);
  assert.match(나쁜.stderr, /끝 코드 3/);
  if (process.platform === 'win32') t.diagnostic('Git Bash는 node에 fd 3을 물려주지 않아, Windows에서는 두 단계를 앞 시험에서 따로 돌린다');
  else {
    const r = 넣기(값);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal(읽(path.join(root, 'data', 'design', '2026-12-02', '판.json')), '[{"id":"a"}]');
  }
  assert.deepEqual(fs.readdirSync(d).filter((x) => x.startsWith('seed.')), [], '임시 파일을 남기지 않는다');
});

test('r2 GC7: README는 Claude 앱 예약 네 개를 24시간 그림자 검증 뒤에 끄라고 적는다', () => {
  const 줄 = 읽(path.join(AUTO, 'README.md')).split('\n').find((l) => l.includes('origin-daily-plan'));
  assert.match(줄, /24시간 그림자 검증/);
  assert.match(줄, /정기 예약 시각에 서버가 실제로 돈/);
});

// ---------- GPT 3차 재검수(GA1~GA6 · GA8~GA10) ----------

test('GA1: 노드.mjs 토큰()은 깨진 자격 파일의 원문을 오류에 싣지 않고 고정 코드만 던진다', async (t) => {
  const { 토큰 } = await imp('노드.mjs');
  const d = tmp(t, 'ga1');
  const 비밀 = 'SECRET_SHOULD_NOT_LEAK';
  const 안부름 = async () => { throw new Error('fetch must not be called'); };
  const 깨짐 = write(path.join(d, 'broken.json'), `{"tokens":{"default":{"client_id":"a","client_secret":"b","refresh_token":"${비밀}"}}`);
  const 확인 = async (file, code) => {
    let err;
    try { await 토큰({ file, fetch: 안부름 }); } catch (e) { err = e; }
    assert.ok(err, file);
    assert.equal(err.message, code);
    assert.ok(!String(err.stack || '').includes(비밀));
    assert.equal(err.cause, undefined, '파서 오류를 cause로 달지 않는다');
    assert.ok(!JSON.stringify({ m: err.message, c: err.cause ?? null }).includes(비밀));
  };
  await 확인(깨짐, 'DEPLOY_AUTH_INVALID');
  await 확인(path.join(d, 'none.json'), 'DEPLOY_AUTH_MISSING');
  await 확인(write(path.join(d, 'num.json'), JSON.stringify({ client_id: 'a', client_secret: 'b', refresh_token: 12345 })), 'DEPLOY_AUTH_INVALID');
  await 확인(write(path.join(d, 'null.json'), 'null'), 'DEPLOY_AUTH_INVALID');
  // 파서 오류 문구에 표식 앞머리가 그대로 실리는 꼴(따옴표 없는 값: V8은 "{"a": SECRET_SHO"... 처럼 원문 조각을 문구에 싣는다)
  const 표식깨짐 = write(path.join(d, 'marker.json'), `{"a": ${비밀}}`);
  const 표식앞 = 비밀.slice(0, 10);
  let 파서문구 = '';
  try { JSON.parse(fs.readFileSync(표식깨짐, 'utf8')); } catch (e) { 파서문구 = String(e.message); }
  await 확인(표식깨짐, 'DEPLOY_AUTH_INVALID');
  // 자식 프로세스 출력에도 비밀이 섞이지 않는다 — 파서 메시지에 표식이 들어가는 파일로 실제 node 자식을 돌려 본다.
  for (const f of [표식깨짐, 깨짐]) {
    const c = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(pathToFileURL(path.join(AUTO, '노드.mjs')).href)}).then((m) => m.토큰({ file: ${JSON.stringify(f)} }))`], { encoding: 'utf8' });
    assert.notEqual(c.status, 0);
    assert.match(c.stderr, /DEPLOY_AUTH_INVALID/);
    assert.ok(!(c.stderr + c.stdout).includes(표식앞), c.stderr);
  }
  assert.ok(파서문구.includes(표식앞), `파서 문구가 표식을 담아야 이 시험이 뜻이 있다: ${파서문구.replace(표식앞, '…')}`);
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(pathToFileURL(path.join(AUTO, '노드.mjs')).href)}).then((m) => m.토큰({ file: ${JSON.stringify(깨짐)} }))`], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.ok(!(r.stdout + r.stderr).includes(비밀), r.stderr);
  assert.match(r.stderr, /DEPLOY_AUTH_INVALID/);
});

test('GC4: currentAddress(expectedId)는 GCE 응답 id와 고정 파일(.id) 둘 다 정본과 같아야 주소를 주고, 중간에 .id가 바뀐 레이스는 거절한다', async (t) => {
  const m = await import(pathToFileURL(path.join(AUTO, '노드.mjs')).href);
  const d = tmp(t, 'gc4');
  const known = path.join(d, 'known');
  const 정본 = '2686786313402650558';
  let 서 = { id: 정본, name: 'synk-auto-1', status: 'RUNNING', networkInterfaces: [{ accessConfigs: [{ natIP: '34.47.95.47' }] }] };
  fs.writeFileSync(`${known}.id`, `${정본}\n`);
  const fetch = async () => 응답(200, 서);
  assert.equal(await m.currentAddress({ tok: 'x', known, fetch, expectedId: 정본 }), '34.47.95.47');
  // 레이스: 부른 쪽이 .id를 읽은 뒤 GCE 조회 사이에 .id와 서버가 같은 다른 VM으로 바뀌었다(둘은 서로 같지만 정본이 아니다)
  const 다른 = '1111111111111111111';
  const 레이스fetch = async () => { fs.writeFileSync(`${known}.id`, `${다른}\n`); return 응답(200, { ...서, id: 다른 }); };
  await assert.rejects(m.currentAddress({ tok: 'x', known, fetch: 레이스fetch, expectedId: 정본 }), /NODE_MISMATCH/);
  assert.equal(await m.currentAddress({ tok: 'x', known, fetch: async () => 응답(200, { ...서, id: 다른 }) }), '34.47.95.47', 'expectedId 없이 부르면 예전처럼 .id와만 대조');
  // 응답 id만 정본이고 .id가 다르면 거절
  서 = { ...서, id: 정본 };
  await assert.rejects(m.currentAddress({ tok: 'x', known, fetch, expectedId: 정본 }), /NODE_MISMATCH/);
});

// ---------- 일시정지(12-06 앱 · 서버 중복 정리) ----------

test('paused: origin-build · path-refresh · origin-plan · origin-chief · origin-autonomy · frontier-radar · seoul-day는 까닭과 함께 일시정지이고, 서비스만 남고 타이머 · 경로는 만들지 않는다', async () => {
  const 목록 = JSON.parse(읽(path.join(AUTO, '목록.json'))).units;
  const 멈춤 = 목록.filter((u) => u.paused === true);
  assert.deepEqual(멈춤.map((u) => u.id).sort(), ['frontier-radar', 'origin-autonomy', 'origin-build', 'origin-chief', 'origin-plan', 'path-refresh', 'seoul-day']);
  const 까닭 = { 'seoul-day': '2026-12-25 무료 크레딧 키가 바닥나 확인하지 못해 PC 예약 「SYNK 서울 하루 자료 재확인」으로 되돌렸다', 'origin-autonomy': '2026-12-23 결과를 읽는 곳이 없다(유호님 「여섯 개 꺼 줘」)', 'frontier-radar': '2026-12-23 결과를 읽는 곳이 없다(유호님 「여섯 개 꺼 줘」)', 'origin-build': '2026-12-06 앱·서버 중복 정리(작업 1개당 스케줄러 1개 — Claude 앱 정본 유지)', 'path-refresh': '2026-12-06 앱·서버 중복 정리(작업 1개당 스케줄러 1개 — Claude 앱 정본 유지)', 'origin-plan': '2026-12-07 판단은 Fable이 한다(서버 회차는 Opus 혼자라 기획 · 총괄을 맡기지 않는다 — Claude 앱 정본 유지)', 'origin-chief': '2026-12-07 판단은 Fable이 한다(서버 회차는 Opus 혼자라 기획 · 총괄을 맡기지 않는다 — Claude 앱 정본 유지)' };
  for (const u of 멈춤) assert.equal(u.pauseReason, 까닭[u.id]);
  const { 단위들 } = await imp('단위만들기.mjs');
  const files = 단위들();
  for (const u of 목록) {
    assert.ok(files[`${u.unit}.service`], `${u.id} 서비스는 남는다(손으로 --강제)`);
    assert.equal(Boolean(files[`${u.unit}.timer`]), u.paused !== true, `${u.id} 타이머`);
  }
  // 경로 단위(pathChanged)가 있는 단위를 멈춰도 .path를 만들지 않는다
  const 가짜 = { units: [{ ...목록.find((u) => u.id === 'tip-judge'), paused: true }] };
  assert.deepEqual(Object.keys(단위들(가짜)).sort(), ['synk-auto-tip-judge.service', 'synk-auto.slice']);
  for (const n of fs.readdirSync(path.join(AUTO, 'systemd'))) assert.ok(!fs.readFileSync(path.join(AUTO, 'systemd', n)).includes(13), `${n}은 LF`);
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-origin-build.timer')));
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-path-refresh.timer')));
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-origin-plan.timer')));
  assert.ok(!fs.existsSync(path.join(AUTO, 'systemd', 'synk-auto-origin-chief.timer')));
});
