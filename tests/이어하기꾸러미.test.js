'use strict';
/* 이어하기 꾸러미 회귀 — 2026-09-05
 *
 * 무엇을 지키나: **자격증명이 클라우드 사본으로 새지 않는가.**
 *   이 도구는 저장소 파일을 원드라이브·구글드라이브로 복사한다. 두 곳 다 «남과 공유할 수 있는»
 *   자리이고, 한 번 올라간 것은 동기화가 여러 기기로 퍼뜨린다 — 되돌릴 수 없다.
 *   지금은 `git ls-files` 만 담아서 안전하지만, 담을 목록이 넓어지는 날(깃 밖 파일을 더하는 날)
 *   그 안전은 사라진다. 그때 «가드가 이미 서 있어야» 한다.
 *
 * 🔴 왜 «금지 목록»이 아니라 «가드 함수»를 재나: 목록을 재면 목록이 자기를 지킬 뿐이다.
 *   여기서 재는 것은 「이 이름을 넣었을 때 실제로 막히는가」다 — 자가 결함을 지키지 못하게.
 *   (기억 `test-guards-the-defect` 의 09-03 사고와 같은 통로)
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const { 금지인가, 문서인가 } = require(path.join(__dirname, '..', 'tools', '이어하기꾸러미.js'));
test('검사기 소스와 합성 시험 토큰을 보존하고 실제 문서의 키 대입은 차단한다', () => {
  const fs = require('node:fs');
  const { textPolicy } = require('../tools/이어하기꾸러미.js');
  assert.equal(textPolicy('tools/이어하기꾸러미.js', fs.readFileSync(path.join(__dirname, '../tools/이어하기꾸러미.js'))), null);
  assert.equal(textPolicy('tests/이어하기꾸러미.test.js', fs.readFileSync(__filename)), null);
  assert.equal(textPolicy('tests/rehearsal.test.js', Buffer.from('api_key: "synthetic-public"')), null);
  assert.equal(textPolicy('docs/rehearsal.md', Buffer.from('api_key: "synthetic-public"')), 'secret-literal');
  assert.equal(textPolicy('tests/rehearsal.test.js', Buffer.from('api_' + 'key: "unreviewed-secret-value"')), 'secret-literal');
});
test('핵심 자료 복사는 링크를 연결하고 재실행해도 중복을 만들지 않는다', t => {
  const fs = require('node:fs');
  const os = require('node:os');
  const { copy, within } = require('../tools/이어하기꾸러미.js');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-core-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const source = path.join(temp, 'source'), destination = path.join(temp, 'destination');
  fs.mkdirSync(path.join(source, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(source, 'docs/a.md'), '[원문](다른문서.md#기준)\n[외부](https://example.com)');
  const row = { brand: 'SYNK', source: 'docs/a.md', target: '정본/a.md', bytes: 10 };
  assert.equal(copy(source, destination, [row]).written, 1);
  const result = fs.readFileSync(path.join(destination, 'SYNK/정본/a.md'), 'utf8');
  assert.ok(result.includes('[원문](<' + path.join(source, 'docs/다른문서.md').replace(/\\/g, '/') + '#기준>)'));
  assert.ok(result.includes('[외부](https://example.com)'));
  assert.equal(copy(source, destination, [row]).unchanged, 1);
  assert.throws(() => within(source, '../escape.md'));
  assert.throws(() => copy(source, destination, [{ ...row, target: '../../escape.md' }]));
  assert.throws(() => copy(source, destination, [{ ...row, source: '.env' }]));
});

test('자격증명 무늬는 담을 목록에 못 든다', () => {
  const 막혀야하는것 = [
    'SYNK_보안/로그인.txt',
    'C:\\Users\\q1212\\SYNK_보안\\제미나이.txt',
    'docs/로그인.txt',
    'tools/비밀번호모음.md',
    'config/password.json',
    'PASSWORD.txt',
    '.env',
    '.env.local',
    'apps/.clasprc.json',
    'secrets/api.json',
    '구글_백업코드_unmet23.txt',
  ];
  for (const p of 막혀야하는것) {
    assert.equal(금지인가(p), true, `막혔어야 한다: ${p}`);
  }
});

test('보통 파일은 안 막힌다 — 가드가 넓어져 꾸러미를 비우지 않는다', () => {
  const 통과해야하는것 = [
    'docs/_ops/결정.md',
    'docs/_ops/트랙.md',
    'Code.js',
    'docs/캐릭터/정본_4K/몽글_본체.png',
    'docs/디자인_토큰.json',
    'tools/이어하기꾸러미.js',
    'docs/환경설정_안내.md',     // '환경'·'설정' 이 들어가도 자격증명이 아니다
    'docs/발음데이터_규격.md',
  ];
  for (const p of 통과해야하는것) {
    assert.equal(금지인가(p), false, `통과했어야 한다: ${p}`);
  }
});

test('글과 자산을 가르는 자 — 원드라이브에 무엇이 가는지를 정한다', () => {
  // 글(원드라이브+구글 양쪽)
  assert.equal(문서인가('docs/_ops/결정.md'), true);
  assert.equal(문서인가('CLAUDE.md'), true);
  assert.equal(문서인가('docs/디자인_토큰.json'), true);
  assert.equal(문서인가('docs/_ops/검수기록.jsonl'), true);
  // 자산(구글만)
  assert.equal(문서인가('docs/캐릭터/정본_4K/몽글_본체.png'), false);
  assert.equal(문서인가('docs/_ops/capture.png'), false);
  assert.equal(문서인가('Code.js'), true);
  assert.equal(문서인가('package.json'), true);
});

const fs = require('node:fs'), os = require('node:os');
const { copy, textPolicy, oneDrivePlan, 시스템목록, cloudDestinationAllows, MAX_TEXT_BYTES } = require('../tools/이어하기꾸러미.js');
function fixture(t) {
  const base = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(base, 'synk-document-copy-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(dir)), base);
    assert.ok(path.basename(dir).startsWith('synk-document-copy-'));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const root = path.join(dir, 'SYNK-appsscript'), dest = path.join(dir, 'destination');
  fs.mkdirSync(root);
  const put = (name, data) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return { brand: 'SYNK', source: name, target: '시스템/SYNK-appsscript/' + name, kind: 'system' };
  };
  return { dir, root, dest, put };
}

test('확장자가 텍스트여도 바이너리·큰 파일·인라인 미디어·비밀 리터럴은 차단한다', t => {
  const f = fixture(t);
  // 합성 미디어·비밀값은 실행 때 조합한다. 시험 소스 자체는 평문 보관 검사도 통과해야 한다.
  const pngBase64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, ...Array(40).fill(0)]).toString('base64');
  const cases = [
    ['fake.ts', Buffer.from([0x47, 0, 0xff, 0x10]), 'not-utf8-text'],
    ['binary.txt', Buffer.from([65, 0, 66]), 'binary-control-bytes'],
    ['poster.html', '<img src="' + ['data', 'image/png;base64,'].join(':') + pngBase64 + '">', 'embedded-media-or-base64'],
    ['picture.json', JSON.stringify({ picture: pngBase64 }), 'embedded-media-or-base64'],
    ['long.json', JSON.stringify({ payload: 'ABcd1234'.repeat(50) }), 'embedded-media-or-base64'],
    ['config.json', JSON.stringify({ ['api_' + 'key']: 'synthetic-value-for-guard-test' }), 'secret-literal'],
    ['short.json', JSON.stringify({ ['pass' + 'word']: '123456' }), 'secret-literal'],
    ['settings.yaml', 'password: 123456\n', 'secret-literal'],
    ['escaped.json', JSON.stringify({ image: ['data', 'image/png;base64,AAAA'].join(':') }).replace('data', '\\u0064ata'), 'embedded-media-or-base64'],
    ['private.txt', '-----BEGIN ' + 'PRIVATE KEY-----', 'secret-signature'],
    ['build/main.js', 'export default 1;', 'generated-or-excluded-path'],
    ['qa/report.json', '{}', 'generated-or-excluded-path'],
    ['docs/photo.png', 'plain text is still not an allowed extension', 'non-text-extension'],
  ];
  const rows = cases.map(([name, data]) => f.put(name, data));
  const large = f.put('large.md', '');
  fs.truncateSync(path.join(f.root, large.source), MAX_TEXT_BYTES + 1);
  rows.push(large);
  const plan = oneDrivePlan(f.root, rows);
  assert.equal(plan.selected.length, 0);
  for (const [name, , reason] of cases) assert.equal(plan.rejected.find(row => row.source === name).reason, reason, name);
  assert.equal(plan.rejected.at(-1).reason, 'over-10MiB');
  assert.equal(copy(f.root, f.dest, rows).written, 0);
  assert.equal(fs.existsSync(f.dest), false);
  for (const name of ['.env.example', 'settings/auth.json', 'api-token.txt', 'private.key', 'certificate.pem', 'login.p12', 'credentials.json']) {
    assert.equal(금지인가(name), true, name);
  }
});

test('시스템 문서는 바이트 그대로, 브랜드 문서와 보관 목록은 OneDrive에 포함한다', t => {
  const f = fixture(t);
  const original = Buffer.from('\uFEFF# 원문\r\n[상대](next.md)\r\n');
  const system = f.put('docs/마케팅/campaign.md', original);
  const brand = { ...system, kind: undefined, target: '정본/마케팅/campaign.md' };
  const record = f.put('docs/_ops/archive/record.jsonl', '{"file":"picture.png","sha256":"0123"}\n');
  const result = copy(f.root, f.dest, [system, brand, record]);
  assert.equal(result.written, 3);
  assert.ok(fs.readFileSync(path.join(f.dest, 'SYNK', system.target)).equals(original));
  assert.match(fs.readFileSync(path.join(f.dest, 'SYNK', brand.target), 'utf8'), /공유 사본/);
  assert.equal(copy(f.root, f.dest, [system, brand, record]).unchanged, 3);
});

test('예약 복원 설정은 원문대로 복사하고 설정 안의 비밀·미디어·바이너리는 차단한다', t => {
  const f = fixture(t);
  const configs = [
    ['job.service', '[Service]\nExecStart=/usr/bin/python3 /opt/synk/run.py\nEnvironment="MODE=production"\n'],
    ['job.timer', '[Timer]\nOnCalendar=*-*-* 14:00:00 Asia/Seoul\n'],
    ['job.slice', '[Slice]\nCPUQuota=100%\n'],
    ['job.logrotate', '/var/log/synk/*.log {\n  rotate 7\n  missingok\n}\n'],
  ];
  const rows = configs.map(([name, body]) => f.put('tools/argon-schedules/' + name, body));
  assert.equal(oneDrivePlan(f.root, rows).selected.length, configs.length);
  assert.equal(copy(f.root, f.dest, rows).written, configs.length);
  for (const [index, [name, body]] of configs.entries()) {
    assert.equal(fs.readFileSync(path.join(f.dest, 'SYNK', rows[index].target), 'utf8'), body);
    assert.equal(textPolicy(name, Buffer.from([65, 0, 66])), 'binary-control-bytes');
    assert.equal(textPolicy(name, Buffer.from(['data', 'image/png;base64,AAAA'].join(':'))), 'embedded-media-or-base64');
    assert.equal(textPolicy(name, Buffer.from('api_' + 'key="synthetic-config-secret"')), 'secret-literal');
    assert.equal(textPolicy(name, Buffer.from('password=123456\n')), 'secret-literal');
  }
  for (const line of ['Environment="SYNK_API_' + 'KEY=synthetic-config-secret"', 'Environment=SYNK_ACCESS_' + 'TOKEN=synthetic-config-secret'])
    assert.equal(textPolicy('job.service', Buffer.from(line)), 'secret-literal');
  assert.equal(textPolicy('job.service', Buffer.from('EnvironmentFile=/etc/synk/protected.env\n')), null);
});

test('복원 시작 문서는 다른 PC에서도 열리는 시스템 사본 상대 링크를 쓴다', t => {
  const f = fixture(t);
  const row = f.put('docs/컴퓨터를 잃어버렸을 때.md', '[원칙](AI_운영원칙.md)\n[창고](../../SYNK_원본창고/README.md)\n[설계](../DESIGN.md)');
  const entry = { ...row, brand: 'SYNK', kind: undefined, target: '복원 시작.md' };
  copy(f.root, f.dest, [entry]);
  const text = fs.readFileSync(path.join(f.dest, 'SYNK/복원 시작.md'), 'utf8');
  assert.match(text, /\]\(시스템\/SYNK-appsscript\/docs\/AI_운영원칙\.md\)/);
  assert.match(text, /\]\(시스템\/SYNK_원본창고\/README\.md\)/);
  assert.match(text, /\]\(시스템\/SYNK-appsscript\/DESIGN\.md\)/);
  assert.ok(!text.includes(f.root));
});

test('목록을 만든 뒤 바뀐 내용도 복사할 때 다시 검사한다', t => {
  const f = fixture(t), row = f.put('page.html', '<h1>safe</h1>');
  const plan = oneDrivePlan(f.root, [row]);
  assert.equal(plan.selected.length, 1);
  fs.writeFileSync(path.join(f.root, row.source), '<img src="' + ['data', 'image/png;base64,AAAA'].join(':') + '">');
  assert.equal(copy(f.root, f.dest, plan.selected).written, 0);
  assert.equal(fs.existsSync(f.dest), false);
});

test('원본과 목적지의 junction 또는 symlink를 통과하지 않는다', t => {
  const f = fixture(t), outside = path.join(f.dir, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'note.md'), 'outside');
  fs.symlinkSync(outside, path.join(f.root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const row = { brand: 'SYNK', source: 'linked/note.md', target: 'note.md' };
  assert.equal(oneDrivePlan(f.root, [row]).rejected[0].reason, 'link-or-reparse-point');
  const safe = f.put('safe.md', 'safe');
  fs.mkdirSync(f.dest);
  fs.symlinkSync(outside, path.join(f.dest, 'SYNK'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => copy(f.root, f.dest, [safe]), /reparse/);
  assert.deepEqual(fs.readdirSync(outside), ['note.md']);
});

test('목적지의 Cloud 태그만 지정 루트 안에서 허용하고 다른 reparse 태그는 차단한다', () => {
  const root = path.resolve('fixture-onedrive'), target = path.join(root, 'SYNK', 'note.md');
  for (let i = 0; i < 16; i++) assert.equal(cloudDestinationAllows(target, root, 0x9000001A + i * 0x1000), true);
  for (const tag of [null, 0xA0000003, 0xA000000C, 0x9000001B, 0x9001001A, 0x8000001A]) {
    assert.equal(cloudDestinationAllows(target, root, tag), false);
  }
  assert.equal(cloudDestinationAllows(root, root, 0x9000701A), true);
  assert.equal(cloudDestinationAllows(target, null, 0x9000701A), false);
  assert.equal(cloudDestinationAllows(path.resolve('fixture-onedrive-other/note.md'), root, 0x9000701A), false);
  assert.equal(cloudDestinationAllows(path.dirname(root), root, 0x9000701A), false);
});

test('인증 구현 코드는 이름 때문에 빠지지 않지만 실제 자격증명과 내용은 계속 차단한다', () => {
  const implementation = Buffer.from('export function authenticate(request) { return request.session; }');
  for (const source of ['tools/synk-id/auth-settings.js', 'lib/synk-auth.js', 'lib/tutor-auth.js', 'supabase/functions/auth/index.ts', 'supabase/migrations/auth.sql', 'tools/key-management.py']) {
    assert.equal(textPolicy(source, implementation), null, source);
  }
  for (const source of ['auth.json', 'secrets/api.json', 'credentials.json', 'tokens.json', '.env', 'private.pem']) {
    assert.equal(textPolicy(source, implementation), 'credential-path', source);
  }
  assert.equal(textPolicy('auth.js', Buffer.from('const api_' + 'key = "synthetic-secret-value";')), 'secret-literal');
});

test('동적 Bearer 접두사와 상태 문구는 허용하고 고정 인증값은 계속 막는다', () => {
  const allowed = [
    "headers = { Authorization: 'Bearer ' + token };",
    "headers = { 'Authorization': 'Bearer ' + getToken() };",
    "headers = { Authorization: 'Bearer ' + p.getProperty('SYNK_TOKEN') };",
    "add(ai.hasKey, 'CLAUDE_API_KEY: ' + (ai.hasKey ? '설정됨' : '없음'));",
  ];
  for (const code of allowed) assert.equal(textPolicy('engine.js', Buffer.from(code)), null);
  const blocked = [
    "headers = { Author" + "ization: 'Bearer synthetic-token-value' };",
    "headers = { Author" + "ization: 'Bearer ' + 'synthetic-token-value' };",
    "headers = { Author" + "ization: 'Bearer ' + String('synthetic-token-value') };",
    "headers = { Author" + "ization: 'Bearer ' + token + 'synthetic-token-value' };",
    "const CLAUDE_API_" + "KEY = 'synthetic-secret-value';",
    "const config = { 'CLAUDE_API_" + "KEY': 'synthetic-secret-value' };",
    "const headers = { 'x-service-api-" + "key': 'synthetic-secret-value' };",
    'const config = { clientApi' + 'Key: "synthetic-secret-value" };',
    JSON.stringify({ ['author' + 'ization']: "synthetic-token-with-an'apostrophe" }),
    JSON.stringify({ ['pass' + 'word']: 'synthetic-token-with-a"quote' }),
    "const pass" + "word = '123456';",
    '{"api_' + 'key":"synthetic-secret-value"}',
  ];
  for (const code of blocked) assert.equal(textPolicy('engine.js', Buffer.from(code)), 'secret-literal');
  assert.equal(textPolicy('settings.yaml', Buffer.from('password: 123456\n')), 'secret-literal');
});

test('내용 없는 data 주소 설명·실행 중 조립은 허용하고 실제로 담긴 자료는 계속 막는다(10-19)', () => {
  const allowed = [
    ['docs/현장노트/브라우저_게시.md', '- 다시 확인: 견본 미리보기에 `data:image/png` 그림이 있는지 본다.'],
    ['tests/path-travel-server.test.mjs', "const m = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);"],
    ['engine.js', "img.src = 'data:image/png;base64,' + encoded;"],
    ['engine.js', "const url = 'data:image/' + type + ';base64,' + body;"],
  ];
  for (const [name, code] of allowed) assert.equal(textPolicy(name, Buffer.from(code)), null, code);
  const uri = (...parts) => ['data', parts.join('')].join(':');
  const blocked = [
    ['docs/guide.md', '![견본](' + uri('image/png;base64,', 'AAAA') + ')'],
    ['site/style.css', 'li::before{background:url("' + uri('image/svg+xml,', "%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E") + '")}'],
    ['engine.js', "const font = '" + uri('font/woff2;base64,', 'd09GMgABAAAAAAQ') + "';"],
    ['engine.js', "const blob = '" + uri('application/octet-stream;base64,', 'QUJDREVGR0hJSktMTU5PUA==') + "';"],
    ['engine.js', 'const img = `' + uri('image/png;base64,\n', 'iVBORw0KGgoAAAANSUhEUg') + '`;'],
  ];
  for (const [name, code] of blocked) assert.equal(textPolicy(name, Buffer.from(code)), 'embedded-media-or-base64', code);
});

test('검토한 오탐 값은 그 경로의 그 값에만 허용한다(10-19)', t => {
  const ternary = "<input type=\"${secret ? 'pass" + "word' : 'text'}\">";
  assert.equal(textPolicy('tools/lib/sns-publisher.js', Buffer.from(ternary)), null);
  assert.equal(textPolicy('tools/lib/other-form.js', Buffer.from(ternary)), 'secret-literal');
  assert.equal(textPolicy('tools/lib/sns-publisher.js', Buffer.from("const pass" + "word = 'synthetic-live-value';")), 'secret-literal');
  const company = 'docs/마케팅/온라인마케팅지도/engagement/company/';
  for (const relative of [...['server-publication.test.mjs', 'server-publication-links.test.mjs', 'server-publication-workflow.test.mjs',
    'server-publication-learning.test.mjs'].map(name => company + name), 'tests/hermes-synk-overview.test.cjs']) {
    const source = path.join(__dirname, '..', relative), name = path.basename(relative);
    if (!fs.existsSync(source)) { t.diagnostic('없는 시험 파일: ' + name); continue; }
    const data = fs.readFileSync(source);
    if (textPolicy(relative, data) !== null) { t.diagnostic('검토 뒤 값이 바뀐 시험 파일: ' + name); continue; }
    assert.equal(textPolicy('docs/elsewhere/' + name, data), 'secret-literal', name);
  }
});

test('검토한 긴 base64는 그 경로의 그 값만 내장 자료 검사에서 빼고, 다른 경로·바뀐 값·data 주소·비밀값은 그대로 막는다(10-20)', t => {
  const crypto = require('node:crypto');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-encoded-review-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const tools = path.join(__dirname, '..', 'tools');
  // 풀면 정규식 글인 긴 base64(공개.js 도구 이름 목록과 같은 꼴). 합성 값이라 실제 목록과 따로 잰다.
  const encoded = Buffer.from(Array.from({ length: 48 }, (_, i) => 'word' + i).join('|')).toString('base64');
  assert.ok(encoded.length > 256);
  const listed = JSON.parse(fs.readFileSync(path.join(tools, 'github-backup-reviewed-literals.json'), 'utf8'));
  listed.entries.push({ path: 'tools/sample.js', sha256: crypto.createHash('sha256').update(encoded).digest('hex'), kind: 'encoded-text', reason: 'Synthetic.' });
  fs.writeFileSync(path.join(dir, 'github-backup-reviewed-literals.json'), JSON.stringify(listed));
  fs.copyFileSync(path.join(tools, 'onedrive-reviewed-literals.json'), path.join(dir, 'onedrive-reviewed-literals.json'));
  fs.copyFileSync(path.join(tools, '이어하기꾸러미.js'), path.join(dir, 'policy.js'));
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.copyFileSync(path.join(tools, 'lib/공용작업본.js'), path.join(dir, 'lib/공용작업본.js'));
  const reviewed = require(path.join(dir, 'policy.js')).textPolicy;
  const code = "const list = '" + encoded + "';\n";
  const flipped = encoded.slice(0, 100) + (encoded[100] === 'A' ? 'B' : 'A') + encoded.slice(101);
  assert.equal(textPolicy('tools/sample.js', Buffer.from(code)), 'embedded-media-or-base64', '검토 줄이 없으면 막는다');
  assert.equal(reviewed('tools/sample.js', Buffer.from(code)), null);
  assert.equal(reviewed('tools/sample.js', Buffer.from(code.replace(/\n/g, '\r\n'))), null, 'CRLF 사본도 같은 값이다');
  const blocked = [
    ['tools/other.js', code, '같은 값이라도 다른 경로'],
    ['tools/sample.js', "const list = '" + flipped + "';\n", '한 글자 바뀐 값'],
    ['tools/sample.js', code + "const blob = '" + ['data', 'application/octet-stream;base64,'].join(':') + encoded + "';\n", 'data 주소에 붙은 검토 값'],
    ['tools/sample.js', code + "const more = '" + 'QUJD'.repeat(70) + "';\n", '검토 값 옆의 다른 긴 base64'],
    ['tools/sample.js', code + "const png = '" + 'iVBORw0K' + "GgoAAAANSUhEUgAAAAEAAAAB';\n", '검토 값 옆의 그림 머리말'],
  ];
  for (const [name, body, why] of blocked) assert.equal(reviewed(name, Buffer.from(body)), 'embedded-media-or-base64', why);
  assert.equal(reviewed('tools/sample.js', Buffer.from(code + "const api" + "Key = 'live-value-123456';\n")), 'secret-literal', '비밀값 검사는 원문 그대로');
  // 창고 보존 사본은 색인이 그 경로를 가리킬 때만 넘긴다. 색인에 기댄 결과라 읽기 기록에 남기지 않는다.
  const info = {}, preserved = '작업문서_미통합_자동/files/' + crypto.createHash('sha256').update(code).digest('hex') + '.js';
  assert.equal(reviewed(preserved, Buffer.from(code), info), 'embedded-media-or-base64');
  assert.equal(info.dependsOnIndex, true);
  const plain = {};
  assert.equal(reviewed('tools/other.js', Buffer.from("const list = '" + 'QUJD'.repeat(70) + "';\n"), plain), 'embedded-media-or-base64');
  assert.equal(plain.dependsOnIndex, undefined, '검토 값이 아닌 긴 base64는 색인을 보지 않는다');
});

test('공개 도구 목록을 갱신해도 이전 OneDrive 사본의 정확한 검토 값은 계속 인정한다(10-23)', () => {
  const crypto = require('node:crypto');
  const original = String.raw`suno|higgsfield|nano banana|midjourney|gpt[- ]image|edge[-_ ]tts|elevenlabs|typecast|gemini-[0-9][\w.-]*tts|ko-KR-[A-Za-z]+Neural|made with (suno|udio)|gpt[- ]?이미지|지피티|codex|seedance|\bkling|demucs|타입캐스트|힉스필드|나노 ?바나나|synk-vendor|(?<![\w.-])\.tmp[\\/]|(?<![가-힣])(?:클로드|제미나이|수노)`;
  const current = original.replace('클로드|제미나이|수노)', '클로드|제미나이|수노|페이블|아르곤|아스트라)') + String.raw`|\b(?:fable|argon)\b`;
  const versions = [
    [original, 'cac85f630fba0eb4112b0c287214b23d73b945ba6b2795a6391b17ca6269883e'],
    [current, 'a3bab97897fce3fde7115c380ebee218fff4d21f5d690ab923b15a48d4ab5139'],
  ];
  for (const [pattern, expected] of versions) {
    const encoded = Buffer.from(pattern).toString('base64');
    assert.equal(crypto.createHash('sha256').update(encoded).digest('hex'), expected, '검토한 실제 값 그대로 재현한다');
    const code = Buffer.from("const pattern = '" + encoded + "';\n");
    assert.equal(textPolicy('tools/공개.js', code), null, '새 목록과 이전 안전 사본 모두 인정한다');
    assert.equal(textPolicy('tools/unreviewed-deploy.js', code), 'embedded-media-or-base64', '다른 경로는 인정하지 않는다');
    const unreviewed = Buffer.from(pattern + '|unreviewed-producer').toString('base64');
    assert.equal(textPolicy('tools/공개.js', Buffer.from("const pattern = '" + unreviewed + "';")), 'embedded-media-or-base64', '검토하지 않은 다른 값은 막는다');
    assert.equal(textPolicy('tools/공개.js', Buffer.concat([code, Buffer.from("const api" + "Key = 'live-value-123456';")])), 'secret-literal', '비밀값 차단을 유지한다');
  }
});

test('운영 사본에서도 공용 작업본의 보존 색인으로 정확히 검토한 경로와 값만 인정한다(10-23)', t => {
  const crypto = require('node:crypto');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preserved-review-root-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const main = path.join(dir, 'Documents/SYNK-appsscript');
  const worktree = path.join(dir, 'ops/SYNK-appsscript');
  const gitdir = path.join(main, '.git/worktrees/ops');
  const vault = path.join(dir, 'Documents/SYNK_원본창고/작업문서_미통합_자동');
  const encoded = Buffer.from(Array.from({ length: 48 }, (_, i) => 'reviewedWord' + i).join('|')).toString('base64');
  const code = Buffer.from("const list = '" + encoded + "';\n");
  const digest = data => crypto.createHash('sha256').update(data).digest('hex');
  const preservedFile = 'files/' + digest(code) + '.js';
  fs.mkdirSync(gitdir, { recursive: true });
  fs.writeFileSync(path.join(gitdir, 'commondir'), '../..\n');
  fs.mkdirSync(path.join(worktree, 'tools/lib'), { recursive: true });
  fs.writeFileSync(path.join(worktree, '.git'), 'gitdir: ' + gitdir + '\n');
  fs.mkdirSync(path.join(vault, 'sources'), { recursive: true });
  fs.writeFileSync(path.join(vault, 'index.json'), JSON.stringify({ manifests: [] }));
  const identity = path.join(vault, 'sources/ab.json');
  fs.writeFileSync(identity, JSON.stringify({ files: { [preservedFile]: [{ relativePath: 'tools/reviewed.js' }] } }));
  const tools = path.join(__dirname, '../tools');
  for (const name of ['이어하기꾸러미.js', 'onedrive-reviewed-literals.json', 'lib/공용작업본.js'])
    fs.copyFileSync(path.join(tools, name), path.join(worktree, 'tools', name));
  fs.writeFileSync(path.join(worktree, 'tools/github-backup-reviewed-literals.json'), JSON.stringify({ entries: [
    { path: 'tools/reviewed.js', sha256: digest(encoded), kind: 'encoded-text', reason: 'Synthetic reviewed text.' },
  ] }));
  const file = path.join(worktree, 'tools/이어하기꾸러미.js');
  const load = () => { delete require.cache[require.resolve(file)]; return require(file).textPolicy; };
  const reviewed = load(), relative = '작업문서_미통합_자동/' + preservedFile, info = {};
  assert.equal(reviewed(relative, code, info), null, '운영 사본 옆에는 창고가 없어도 본진의 정확한 색인을 읽는다');
  assert.equal(info.dependsOnIndex, true);
  assert.equal(reviewed('tools/elsewhere.js', code), 'embedded-media-or-base64');
  assert.equal(reviewed(relative, Buffer.concat([code, Buffer.from('// changed')])), 'embedded-media-or-base64', '색인이 있어도 파일 내용 SHA가 다르면 거절한다');
  assert.equal(reviewed('tools/reviewed.js', Buffer.concat([code, Buffer.from("const api" + "Key = 'live-value-123456';\n")])), 'secret-literal');
  fs.writeFileSync(identity, JSON.stringify({ files: { [preservedFile]: [{ relativePath: 'tools/elsewhere.js' }] } }));
  assert.equal(load()(relative, code), 'embedded-media-or-base64', '검토하지 않은 원래 경로는 예외가 아니다');
  fs.writeFileSync(identity, '{broken');
  assert.equal(load()(relative, code), 'embedded-media-or-base64', '색인 오류는 계속 차단한다');
});

test('검토한 문서 예제 예외는 정확한 경로와 원문 SHA에만 적용한다', () => {
  // 12-01 `6b9dc651b9`가 Higgsfield 스킬을 지우면서 이 시험이 읽던 원문(.agents/skills/…/security.md)도 사라졌다. 원문이 없으면
  // 건너뛰던 탓에, 등록된 조건부 시험(S113)이 그 뒤 로컬 검증마다 「건너뜀」으로 떨어졌다. 이제 저장소 밖 파일에 기대지 않는다.
  // 예외 표에 합성 문서 줄을 잠깐 올려 같은 길(경로 + 전체 SHA + 적힌 그 한 줄)을 보고, 표를 원래대로 돌려놓는다.
  const { REVIEWED_DOCUMENT_EXAMPLES: rules } = require('../tools/이어하기꾸러미.js');
  const sha = data => require('node:crypto').createHash('sha256').update(data).digest('hex');
  const example = 'const client = create({ api' + 'Key: "live-looking-value-123456" });';
  const original = Buffer.from(['# 합성 참고 문서', '', '아래 줄은 예제다.', example, ''].join('\n'));
  const elsewhere = Buffer.from(['# 합성 참고 문서 둘', '', '검토한 줄은 셋째 줄이다.', '', example, ''].join('\n'));
  const digest = sha(original), relative = '.agents/skills/synthetic-reviewed/references/security.md';
  const second = '.agents/skills/synthetic-reviewed/references/other.md';
  const before = JSON.stringify(rules);
  rules.push({ suffix: 'synthetic-reviewed/references/security.md', sha256: digest, line: 4, kind: 'secret-example' },
    { suffix: 'synthetic-reviewed/references/other.md', sha256: sha(elsewhere), line: 3, kind: 'secret-example' });
  try {
    assert.equal(textPolicy(relative, original), null);
    assert.equal(textPolicy('docs/another.md', original), 'secret-literal');
    assert.equal(textPolicy(relative, Buffer.concat([original, Buffer.from('\n수정됨')])), 'secret-literal');
    assert.equal(textPolicy('작업문서_미통합_20261018/files/' + digest + '.md', original), null);
    assert.equal(textPolicy('작업문서_미통합_20261018/files/' + 'a'.repeat(64) + '.md', original), 'secret-literal', '보존 사본도 이름의 SHA가 원문과 같아야 한다');
    assert.equal(textPolicy(second, elsewhere), 'secret-literal', '검토한 줄 밖의 값은 계속 막는다');
  } finally { rules.splice(-2, 2); }
  assert.equal(JSON.stringify(rules), before, '표를 원래대로 돌려놓았다');
  assert.equal(textPolicy(relative, original), 'secret-literal', '표에서 내린 뒤에는 예외가 아니다');
  // 표에 실제로 적힌 줄의 꼴: 문서 경로, 전체 SHA-256, 줄 번호, 아는 종류
  assert.ok(rules.length >= 1);
  for (const rule of rules) {
    assert.match(rule.suffix, /\.md$/); assert.match(rule.sha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isInteger(rule.line) && rule.line >= 1); assert.ok(['secret-example', 'data-format'].includes(rule.kind));
  }
});

test('세 저장소 소스와 창고 운영 스크립트를 원래 구조로 모은다', t => {
  const f = fixture(t), { execFileSync } = require('node:child_process');
  for (const name of ['SYNK-appsscript', 'SYNK-talk', 'SYNK-website']) {
    const root = path.join(f.dir, name);
    fs.mkdirSync(root, { recursive: true });
    execFileSync('git', ['init', '-q'], { cwd: root });
    fs.writeFileSync(path.join(root, '.gitignore'), 'ignored.js\n');
    fs.writeFileSync(path.join(root, 'tracked.js'), 'const tracked = true;\n');
    execFileSync('git', ['add', '.gitignore', 'tracked.js'], { cwd: root });
    fs.writeFileSync(path.join(root, 'new.md'), '# 미추적 원문\n');
    fs.writeFileSync(path.join(root, 'ignored.js'), 'ignored');
  }
  const vault = path.join(f.dir, 'SYNK_원본창고');
  fs.mkdirSync(path.join(vault, 'media'), { recursive: true });
  fs.writeFileSync(path.join(vault, 'README.md'), '# 창고');
  fs.writeFileSync(path.join(vault, 'backup.py'), 'print("backup")');
  fs.writeFileSync(path.join(vault, 'state.json'), '{}');
  fs.writeFileSync(path.join(vault, 'media/nested.py'), 'not included');
  const rows = 시스템목록(f.root), plan = oneDrivePlan(f.root, rows);
  assert.equal(rows.scopes.filter(scope => scope.status === 'available').length, 4);
  assert.equal(plan.selected.length, 11);
  assert.ok(!rows.some(row => /ignored|state|nested/.test(row.source)));
  assert.equal(copy(f.root, f.dest, rows).written, 11);
  assert.ok(fs.readFileSync(path.join(f.dest, 'SYNK/시스템/SYNK-talk/new.md')).equals(fs.readFileSync(path.join(f.dir, 'SYNK-talk/new.md'))));
  assert.equal(copy(f.root, path.join(f.dir, 'google'), rows, { google: true }).written, 0);
  assert.throws(() => copy(f.root, f.dest, [{ ...rows[0], sourceScope: 'outside' }]));
  assert.equal(textPolicy('good.js', Buffer.from('const key = process.env.API_KEY;')), null);
});

test('git 무시·QA·미디어 폴더의 작업 MD와 창고 복원 목록을 보존하고 의존성·빌드는 제외한다', t => {
  const f = fixture(t), { execFileSync } = require('node:child_process');
  execFileSync('git', ['init', '-q'], { cwd: f.root });
  f.put('.gitignore', 'ignored/\n');
  for (const name of ['ignored/콘티.md', 'qa/README.md', 'assets/media/제작규칙.md', 'desktop/AUTH.md']) f.put(name, '# 작업 문서');
  for (const name of ['node_modules/pkg/README.md', 'build/README.md', '.tmp/note.md', '.claude/worktrees/task/plan.md']) f.put(name, '# 재생성·별도 보존');
  const vault = path.join(f.dir, 'SYNK_원본창고');
  const add = (base, rel, body) => {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.writeFileSync(path.join(base, rel), body);
  };
  add(vault, '복원검증_20261017/storyboard/콘티.md', '# 보존 원문');
  add(vault, '상태/Videos/upload-done.jsonl', '{"id":"file-id","sha256":"abc"}\n');
  add(vault, 'backup-monitor-config.json', '{"hour":5}');
  add(vault, 'OneDrive_이관_20261018/복원목록.json', '{"files":[]}');
  add(vault, '작업문서_미통합_20261018/index.json', '{"files":[]}');
  add(vault, '문서_안전사본_20261018/원본복원목록.json', '{"files":[]}');
  add(vault, '문서_안전사본_20261018/변환manifest.json', '{"files":[]}');
  add(vault, '문서_안전사본_20261018/arbitrary.json', '{"not":"approved metadata"}');
  add(vault, '문서_안전사본_20261019/원본복원목록.json', '{"not":"approved date"}');
  add(path.join(f.dir, 'PC_백업_20261003'), '복원목록_최소.json', '{"files":[]}');
  add(vault, 'state.json', '{"not":"approved metadata"}');
  add(vault, '복원검증_20261017/credentials.json', '{"pass' + 'word":"synthetic-secret"}');
  add(path.join(f.dir, 'Videos'), '한강/media/콘티.md', '# 영상 원문');
  add(path.join(f.dir, 'Videos'), '한강/movie.mp4', 'not copied');
  add(path.join(f.dir, '.agents/skills'), 'my-skill/SKILL.md', '# 작업 규칙');
  const rows = 시스템목록(f.root), plan = oneDrivePlan(f.root, rows);
  const included = new Set(plan.selected.map(x => x.sourceScope + '/' + x.source));
  for (const name of ['ignored/콘티.md', 'qa/README.md', 'assets/media/제작규칙.md', 'desktop/AUTH.md'])
    assert.ok(included.has('SYNK-appsscript/' + name), name);
  assert.ok(included.has('SYNK_원본창고/복원검증_20261017/storyboard/콘티.md'));
  assert.ok(included.has('SYNK_원본창고/상태/Videos/upload-done.jsonl'));
  assert.ok(included.has('SYNK_원본창고/backup-monitor-config.json'));
  assert.ok(included.has('SYNK_원본창고/OneDrive_이관_20261018/복원목록.json'));
  assert.ok(included.has('SYNK_원본창고/작업문서_미통합_20261018/index.json'));
  assert.ok(included.has('SYNK_원본창고/문서_안전사본_20261018/원본복원목록.json'));
  assert.ok(included.has('SYNK_원본창고/문서_안전사본_20261018/변환manifest.json'));
  assert.ok(!included.has('SYNK_원본창고/문서_안전사본_20261018/arbitrary.json'));
  assert.ok(!included.has('SYNK_원본창고/문서_안전사본_20261019/원본복원목록.json'));
  assert.ok(included.has('PC_백업_20261003/복원목록_최소.json'));
  assert.ok(included.has('Videos/한강/media/콘티.md'));
  assert.ok(included.has('개인작업규칙/my-skill/SKILL.md'));
  for (const name of included) assert.doesNotMatch(name, /node_modules|\/build\/|\.tmp\/|worktrees\/|state\.json|credentials\.json|movie\.mp4/);
  assert.equal(textPolicy('docs/auth-design.md', Buffer.from('# 인증 설계')), null);
  assert.equal(textPolicy('docs/schema-primary-keys.md', Buffer.from('# 기본키 설명')), null);
  assert.equal(textPolicy('docs/auth-design.md', Buffer.from('password: "synthetic-secret"')), 'secret-literal');
  assert.equal(textPolicy('secrets/README.md', Buffer.from('# 비밀 메모')), 'credential-path');
  assert.equal(copy(f.root, f.dest, plan.selected).written, plan.selected.length);
  assert.equal(fs.readFileSync(path.join(f.dest, 'SYNK/시스템/Videos/한강/media/콘티.md'), 'utf8'), '# 영상 원문');
});

test('작업문서 보존 폴더는 지금 색인이 가리키는 판과 조각만 OneDrive에 담고, 색인을 못 읽으면 예전처럼 모두 담는다(11-16)', t => {
  const f = fixture(t), vault = path.join(f.dir, 'SYNK_원본창고'), base = path.join(vault, '작업문서_미통합_자동');
  require('node:child_process').execFileSync('git', ['init', '-q'], { cwd: f.root });
  const add = (rel, body) => { fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true }); fs.writeFileSync(path.join(base, rel), body); };
  const sha = text => require('node:crypto').createHash('sha256').update(text).digest('hex');
  const current ='files/' + sha('# 지금 판') + '.md', old = 'files/' + sha('# 옛 판') + '.md', oldCode = 'files/' + sha('옛 코드') + '.js';
  add(current, '# 지금 판'); add(old, '# 옛 판'); add(oldCode, '옛 코드');
  add('manifests/aa-0.json', JSON.stringify({ entries: [{ relativePath: 'doc.md', sameAsPrimary: false, preservedFile: current }, { relativePath: 'same.md', sameAsPrimary: true }] }));
  add('manifests/bb-0.json', JSON.stringify({ entries: [{ relativePath: 'doc.md', preservedFile: old }, { relativePath: 'a.js', preservedFile: oldCode }] }));
  add('sources/ab.json', '{}');
  add('excluded-protected-manifest.json', JSON.stringify({ rejected: [] }));
  add('index.json', JSON.stringify({ manifests: [{ file: 'manifests/aa-0.json' }] }));
  const listed = () => new Set(시스템목록(f.root).filter(row => row.sourceScope === 'SYNK_원본창고').map(row => row.source));
  const rows = listed();
  for (const rel of [current, 'manifests/aa-0.json', 'sources/ab.json', 'index.json', 'excluded-protected-manifest.json'])
    assert.ok(rows.has('작업문서_미통합_자동/' + rel), rel);
  for (const rel of [old, oldCode, 'manifests/bb-0.json']) assert.ok(!rows.has('작업문서_미통합_자동/' + rel), rel);
  // 색인이 깨졌거나 가리키는 조각이 없으면 덤 사본에서 빠뜨리지 않는다.
  add('index.json', '{"manifests": [');
  assert.ok(listed().has('작업문서_미통합_자동/' + old));
  add('index.json', JSON.stringify({ manifests: [{ file: 'manifests/cc-0.json' }] }));
  const missingShard = listed();
  assert.ok(missingShard.has('작업문서_미통합_자동/' + old) && missingShard.has('작업문서_미통합_자동/manifests/bb-0.json'));
});

test('공간 지킴이 장부(이어 쓴 조각 포함)·마지막 점검·Drive에 없는 목록은 담고 다른 상태 파일은 계속 뺀다(10-19)', t => {
  const f = fixture(t), { execFileSync } = require('node:child_process');
  execFileSync('git', ['init', '-q'], { cwd: f.root });
  const vault = path.join(f.dir, 'SYNK_원본창고');
  // 실제 장부와 같은 꼴이다: 원래 경로·크기·해시·Drive 계정과 ID만 있고 비밀값은 없다.
  const ledger = JSON.stringify({ at: '2026-10-19T08:45:59Z', source: '서버백업', path: 'company/production/recovery.tar.gz.enc',
    abs: 'C:\\Users\\me\\Documents\\SYNK_원본창고\\서버백업\\company\\production\\recovery.tar.gz.enc', bytes: 173218971,
    md5: 'b'.repeat(32), sha256: 'c'.repeat(64), kind: 'staging', event: 'offloaded', driveAccount: 'archive@example.com',
    driveFileId: '1SyntheticDriveFileId000000000ab' }) + '\n';
  const kept = {
    '상태/공간지킴이/내려놓은목록.jsonl': ledger,
    // 지킴이는 OneDrive 10MiB 한도 전에 4MiB마다 다음 조각에 이어 쓴다(공간지킴이.py ledger_parts).
    '상태/공간지킴이/내려놓은목록-002.jsonl': ledger.replace('"offloaded"', '"restored"'),
    '상태/공간지킴이/내려놓은목록-1000.jsonl': ledger,
    '상태/공간지킴이/latest.json': '{"schemaVersion":1,"status":"ok","freeAfter":386395611136}\n',
    '상태/공간지킴이/SYNK이전_원드라이브_Drive에없음.json': '{"files":1,"paths":[["Desktop/a.lnk",2301]]}\n',
  };
  const left = {
    '상태/공간지킴이/내려놓은목록-02.jsonl': ledger,
    '상태/공간지킴이/내려놓은목록-새.jsonl': ledger,
    '상태/공간지킴이/점검.log': '{"check":"ok"}\n',
    '상태/공간지킴이/예약-이전-20261019-120000.xml': '<Task/>\n',
    '상태/공간지킴이/중간결과.json': '{}\n',
    '상태/공간지킴이/하위/latest.json': '{}\n',
    '상태/OneDrive/latest.json': '{"status":"healthy"}\n',
    '상태/알림/event.json': '{}\n',
  };
  for (const [rel, body] of Object.entries({ ...kept, ...left })) {
    fs.mkdirSync(path.dirname(path.join(vault, rel)), { recursive: true });
    fs.writeFileSync(path.join(vault, rel), body);
  }
  const rows = 시스템목록(f.root), plan = oneDrivePlan(f.root, rows);
  const included = new Set(plan.selected.filter(x => x.sourceScope === 'SYNK_원본창고').map(x => x.source));
  for (const rel of Object.keys(kept)) assert.ok(included.has(rel), rel);
  for (const rel of Object.keys(left)) assert.ok(!included.has(rel), rel);
  // 되살리기의 근거라 바이트 그대로 복사한다.
  const selected = plan.selected.filter(x => x.sourceScope === 'SYNK_원본창고' && x.source.startsWith('상태/'));
  assert.equal(copy(f.root, f.dest, selected).written, Object.keys(kept).length);
  for (const [rel, body] of Object.entries(kept))
    assert.equal(fs.readFileSync(path.join(f.dest, 'SYNK/시스템/SYNK_원본창고', rel), 'utf8'), body);
});

// A help/typo request must never reach the synchronizer or either cloud copy.
test('검토한 실행 소스 예외는 전체 SHA를 고정하고 변경·서명 비밀은 막는다', () => {
  const fs = require('node:fs');
  const name = 'docs/마케팅/온라인마케팅지도/engagement/company/deploy/company-backup.sh';
  const data = fs.readFileSync(path.join(__dirname, '..', name));
  assert.equal(textPolicy(name, data), null);
  assert.equal(textPolicy(name, Buffer.concat([data, Buffer.from('\n# changed')])), 'secret-literal');
  assert.equal(textPolicy('other.sh', data), 'secret-literal');
  assert.equal(textPolicy(name, Buffer.concat([data, Buffer.from('\n' + 'ghp_' + 'X'.repeat(30))])), 'secret-signature');
  assert.equal(textPolicy('runtime.js', Buffer.from("headers = {author" + "ization: 'Bearer '.concat(token)};")), null);
  assert.equal(textPolicy('runtime.js', Buffer.from("headers = {author" + "ization: 'Bearer '.concat('actual-literal-secret')};")), 'secret-literal');
});

test('도움말과 잘못된 옵션은 공유 사본을 쓰지 않는다', t => {
  const fs = require('node:fs'), os = require('node:os');
  const {spawnSync} = require('node:child_process');
  const tempBase = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tempBase, 'synk-copy-cli-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(dir)), tempBase);
    assert.ok(path.basename(dir).startsWith('synk-copy-cli-'));
    fs.rmSync(dir, {recursive:true, force:true});
  });
  const tool = path.join(dir, 'tool.js');
  fs.copyFileSync(path.join(__dirname, '../tools/이어하기꾸러미.js'), tool);
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.copyFileSync(path.join(__dirname, '../tools/lib/공용작업본.js'), path.join(dir, 'lib/공용작업본.js'));
  for (const name of ['github-backup-reviewed-literals.json', 'onedrive-reviewed-literals.json'])
    fs.copyFileSync(path.join(__dirname, '../tools', name), path.join(dir, name));
  const marker = path.join(dir, 'side-effect.txt');
  fs.writeFileSync(path.join(dir, '비전동기화.js'),
    'exports.syncVisionSources=()=>require("node:fs").writeFileSync('+JSON.stringify(marker)+',"unexpected");');
  for (const flag of ['--help', '-h', '--unknown']) {
    const result = spawnSync(process.execPath, [tool, flag], {encoding:'utf8'});
    assert.equal(result.status, flag==='--unknown' ? 1 : 0, result.stderr);
    assert.equal(fs.existsSync(marker), false);
  }
});
