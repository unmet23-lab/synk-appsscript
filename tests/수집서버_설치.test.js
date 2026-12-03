'use strict';
// 수집 서버 설치(12-03) — 서버에 붙지 않는 부분만 본다: 올릴 파일 고르기, 묶음, systemd 단위의 권한 경계, 서버 준비 스크립트.
// 설계: docs/수집서버_24시간_설계.md 6-3 · 6-4 · 7절.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const REPO = path.resolve(__dirname, '..');
const DIR = path.join(REPO, 'tools', '수집서버');
const UNITS = path.join(DIR, 'systemd');
const 설치 = () => import(pathToFileURL(path.join(DIR, '설치.mjs')).href);

function unit(name) { return fs.readFileSync(path.join(UNITS, ...name.split('/')), 'utf8'); }
function values(text, key) {
  return text.split(/\r?\n/).filter((l) => l.startsWith(key + '=')).map((l) => l.slice(key.length + 1));
}
const services = () => fs.readdirSync(UNITS).filter((f) => f.endsWith('.service'));
// 서버 준비 스크립트는 이 PC에서 돌리지 않는다(문법 검사와 원문 검사만). 함수 하나의 원문을 꺼낸다.
const 준비글 = () => fs.readFileSync(path.join(DIR, '서버준비.sh'), 'utf8');
function 함수(name) {
  const text = 준비글();
  const start = text.indexOf(`\n${name}() {`);
  assert.ok(start >= 0, `${name} 함수가 없다`);
  return text.slice(start, text.indexOf('\n}\n', start) + 3);
}

test('올릴 파일: PC 전용(설치.mjs · 서버준비.sh · 받기.cjs)은 빼고, 상대 경로로 부르는 tools 안 파일은 따라가 넣는다', async () => {
  const { collectFiles } = await 설치();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-install-'));
  try {
    const base = path.join(tmp, 'tools', '수집서버');
    fs.mkdirSync(path.join(base, 'bin'), { recursive: true });
    fs.mkdirSync(path.join(base, 'lib'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'tools', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(base, 'bin', '줄.mjs'), "import { a } from '../lib/a.mjs';\n");
    fs.writeFileSync(path.join(base, 'lib', 'a.mjs'), "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nconst g = require('../../lib/grok-contests.cjs');\nexport const a = 1;\n");
    fs.writeFileSync(path.join(tmp, 'tools', 'lib', 'grok-contests.cjs'), "const x = require('./공개쪽읽기.js');\n");
    fs.writeFileSync(path.join(tmp, 'tools', 'lib', '공개쪽읽기.js'), "module.exports = {};\n");
    fs.writeFileSync(path.join(tmp, 'tools', 'lib', '안부름.js'), "module.exports = {};\n");
    for (const f of ['설치.mjs', '서버준비.sh', '받기.cjs', '목록.json']) fs.writeFileSync(path.join(base, f), '{}');
    const files = collectFiles(tmp);
    assert.deepEqual(files, [
      'tools/lib/grok-contests.cjs', 'tools/lib/공개쪽읽기.js',
      'tools/수집서버/bin/줄.mjs', 'tools/수집서버/lib/a.mjs', 'tools/수집서버/목록.json',
    ].sort());
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('올릴 파일: tools 밖을 부르면 멈춘다', async () => {
  const { collectFiles } = await 설치();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-install-'));
  try {
    const base = path.join(tmp, 'tools', '수집서버');
    fs.mkdirSync(base, { recursive: true });
    fs.mkdirSync(path.join(tmp, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'docs', 'x.js'), '');
    fs.writeFileSync(path.join(base, 'a.mjs'), "import '../../docs/x.js';\n");
    assert.throws(() => collectFiles(tmp), /tools 밖/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('묶음: 파일마다 sha256과 모드가 맞고 내용이 그대로 돌아온다', async () => {
  const { buildBundle } = await 설치();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-install-'));
  try {
    fs.mkdirSync(path.join(tmp, 'tools', '수집서버'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'tools', '수집서버', 'a.sh'), 'echo 1\n');
    fs.writeFileSync(path.join(tmp, 'tools', '수집서버', '한글.json'), '{"가":1}');
    const j = JSON.parse(buildBundle(['tools/수집서버/a.sh', 'tools/수집서버/한글.json'], tmp, 'abc'));
    assert.equal(j.schema, 'synk-collect-bundle/v1');
    assert.equal(j.commit, 'abc');
    for (const f of j.files) {
      const buf = Buffer.from(f.b64, 'base64');
      assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), f.sha256);
      assert.equal(buf.toString('utf8'), fs.readFileSync(path.join(tmp, ...f.path.split('/')), 'utf8'));
    }
    assert.equal(j.files[0].mode, 0o755);
    assert.equal(j.files[1].mode, 0o644);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('단위: 모든 서비스는 꺼짐 표시(/etc/synk-collect/off)가 있으면 돌지 않는다', () => {
  for (const s of services()) assert.ok(unit(s).includes('ConditionPathExists=!/etc/synk-collect/off'), s);
});

test('단위: 판 올리기 토큰은 올리기 서비스만 받고, 다른 서비스에서는 막혀 있다', () => {
  for (const s of services()) {
    const cred = values(unit(s), 'LoadCredential');
    if (s === 'synk-collect-push.service') assert.deepEqual(cred, ['push-token:/etc/synk-collect/push.token']);
    else assert.deepEqual(cred, [], s);
  }
  assert.ok(values(unit('synk-collect-lane@.service'), 'InaccessiblePaths').join(' ').includes('/etc/synk-collect/push.token'));
  const screen = values(unit('synk-collect-screen.service'), 'InaccessiblePaths').join(' ');
  assert.ok(screen.includes('/etc/synk-collect/push.token') && screen.includes('/run/credentials'));
});

test('단위: 줄마다 실행 사용자가 다르고, 남의 로그인 HOME과 남의 받은 편지함은 쓰지 못한다', () => {
  const lanes = { gpt: 'synk-collect-gpt', grok: 'synk-collect-grok', docs: 'synk-argon-ultra' };
  const homes = { gpt: '/var/lib/synk-collect-gpt', grok: '/var/lib/synk-collect-grok', docs: '/var/lib/synk-argon-77yuhbs' };
  for (const [lane, user] of Object.entries(lanes)) {
    const text = unit(`synk-collect-lane@${lane}.service.d/10-lane.conf`);
    assert.deepEqual(values(text, 'User'), [user]);
    const rw = values(text, 'ReadWritePaths').join(' ');
    const blocked = values(text, 'InaccessiblePaths').join(' ');
    assert.ok(rw.includes(`/srv/synk-collect/inbox/${lane}`), lane);
    for (const other of Object.keys(lanes).filter((x) => x !== lane)) {
      assert.ok(!rw.includes(`/srv/synk-collect/inbox/${other}`), `${lane}가 ${other} 편지함을 쓴다`);
      assert.ok(!rw.includes(homes[other]), `${lane}가 ${other} HOME을 쓴다`);
      assert.ok(blocked.includes(homes[other]), `${lane}에서 ${other} HOME이 막혀 있지 않다`);
    }
  }
});

test('단위: 줄 서비스는 API 키 환경을 지우고, 서버의 유료 API 길을 열지 않는다', () => {
  const unset = values(unit('synk-collect-lane@.service'), 'UnsetEnvironment').join(' ');
  for (const k of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'XAI_API_KEY', 'GEMINI_API_KEY']) assert.ok(unset.includes(k), k);
});

test('단위: 타이머 · 경로가 가리키는 서비스가 있고, 경로 단위는 세 받은 편지함을 본다', () => {
  for (const t of fs.readdirSync(UNITS).filter((f) => f.endsWith('.timer') || f.endsWith('.path'))) {
    const target = values(unit(t), 'Unit')[0];
    assert.ok(target, t);
    const file = target.replace(/@[^.]+\.service$/, '@.service').replace('%i', '');
    assert.ok(fs.existsSync(path.join(UNITS, file)), `${t} → ${target}`);
  }
  const watched = values(unit('synk-collect-screen.path'), 'PathChanged');
  assert.deepEqual(watched.sort(), ['/srv/synk-collect/inbox/docs', '/srv/synk-collect/inbox/gpt', '/srv/synk-collect/inbox/grok']);
});

test('서버 준비 스크립트: bash 문법이 맞고, 받은 스크립트를 실행하지 않으며 토큰 원문을 찍지 않는다', () => {
  const file = path.join(DIR, '서버준비.sh');
  const text = fs.readFileSync(file, 'utf8');
  const bash = spawnSync('bash', ['-n', file], { encoding: 'utf8' });
  if (!bash.error) assert.equal(bash.status, 0, bash.stderr);
  assert.ok(!/curl[^\n|]*\|\s*(ba)?sh/.test(text), '받은 스크립트를 바로 실행한다');
  assert.ok(!/cat\s+"?\$ETC\/push\.token/.test(text), '토큰 원문을 찍는다');
  assert.ok(/sha256sum < "\$ETC\/push\.token"/.test(text));
});

test('GPT 로그인 옮기기: 구독 로그인이고 메일이 장부의 그 계정일 때만 옮긴다', async () => {
  const { gptAuthProblem, idTokenEmail } = await 설치();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = (claims) => `${b64({ alg: 'none' })}.${b64(claims)}.sig`;
  const auth = (claims, more = {}) => JSON.stringify({ OPENAI_API_KEY: null, tokens: { id_token: jwt(claims), access_token: 'a', refresh_token: 'r'.repeat(40), account_id: 'x' }, last_refresh: '2026-12-03T00:00:00Z', ...more });
  assert.equal(idTokenEmail(jwt({ email: 'A@Example.test ' })), 'a@example.test');
  assert.equal(idTokenEmail(jwt({ 'https://api.openai.com/profile': { email: 'p@example.test' } })), 'p@example.test');
  assert.equal(idTokenEmail('not-a-jwt'), null);
  assert.equal(gptAuthProblem(auth({ email: 'bake@example.test' }), 'Bake@example.test'), null);
  assert.equal(gptAuthProblem(auth({ email: 'other@example.test' }), 'bake@example.test'), 'AUTH_OTHER_ACCOUNT');
  assert.equal(gptAuthProblem(auth({ email: 'bake@example.test' }, { OPENAI_API_KEY: 'sk-test' }), 'bake@example.test'), 'AUTH_HAS_API_KEY');
  assert.equal(gptAuthProblem(JSON.stringify({ tokens: { id_token: jwt({ email: 'bake@example.test' }) } }), 'bake@example.test'), 'AUTH_NO_TOKENS');
  assert.equal(gptAuthProblem(auth({ sub: 'x' }), 'bake@example.test'), 'AUTH_NO_EMAIL');
  assert.equal(gptAuthProblem('{', 'bake@example.test'), 'AUTH_NOT_JSON');
  assert.equal(gptAuthProblem(auth({ email: 'bake@example.test' }), undefined), 'AUTH_OTHER_ACCOUNT');
});

test('GPT 로그인 옮기기: 로그인 파일은 서버 /tmp나 명령 인자 없이 준비 글과 같은 표준 입력 한 줄로 간다', async () => {
  const { scriptWithAuth } = await 설치();
  const auth = Buffer.from(JSON.stringify({ OPENAI_API_KEY: null, tokens: { refresh_token: 'r'.repeat(60), id_token: 'h.p.s' }, pad: 'x'.repeat(80) }));
  const script = Buffer.from('#!/usr/bin/env bash\nset -euo pipefail\n');
  const out = scriptWithAuth(script, auth).toString('utf8');
  const [first, ...rest] = out.split('\n');
  const m = /^SYNK_AUTH_B64='([A-Za-z0-9+/]+={0,2})'$/.exec(first);
  assert.ok(m, '첫 줄은 내보내지 않는 셸 변수 한 줄');
  assert.deepEqual(Buffer.from(m[1], 'base64'), auth);
  assert.equal(rest.join('\n'), script.toString('utf8'), '준비 글은 그대로 뒤따른다');
  assert.throws(() => scriptWithAuth(script, Buffer.alloc(50)), /크기/);
  assert.throws(() => scriptWithAuth(script, Buffer.alloc(70000)), /크기/);

  const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  const pc = src.slice(src.indexOf('async function gptLoginOnPc('), src.indexOf('// ---------- 명령 ----------'));
  assert.ok(/prep\(host, \['install-gpt-auth', account\], buf\)/.test(pc), '로그인은 ssh 한 번(준비 글과 함께)으로 넣는다');
  assert.ok(!/upload\(/.test(pc) && !/synk-collect-auth-/.test(pc), '로그인 파일을 서버 /tmp에 따로 올리지 않는다');
});

test('서버 준비 스크립트: GPT 로그인은 줄 사용자 권한으로만 홈에 쓰고, 따로 둔 자리에서 검사한 뒤에만 옛 로그인과 바꾼다', () => {
  const fn = 함수('install_gpt_auth');
  assert.ok(!/\/tmp\b|shred/.test(fn), '서버 /tmp의 로그인 사본을 받지 않는다');
  assert.ok(/\$\{SYNK_AUTH_B64:-\}/.test(fn) && /unset SYNK_AUTH_B64/.test(fn), '표준 입력으로 온 로그인을 읽고 바로 지운다');
  // 홈 안의 경로(codex_home · GPT_STAGE)를 쓰거나 바꾸는 줄은 모두 as_gpt(runuser -u synk-collect-gpt)로 돈다.
  const 쓰는줄 = fn.split('\n').filter((l) => /\$(codex_home|GPT_STAGE)|\$\{?GPT_STAGE/.test(l) && /\b(install|mv|mkdir|cat|cp|rm|chmod|chown|ln|tee)\b/.test(l));
  assert.ok(쓰는줄.length >= 4, 쓰는줄.join('\n'));
  for (const l of 쓰는줄) assert.ok(/^\s*(as_gpt |printf '%s' "\$b64" \| base64 -d \| as_gpt )/.test(l), `root가 홈 안에 직접 쓴다: ${l.trim()}`);
  assert.ok(!/install -o synk-collect-gpt/.test(fn), 'root가 줄 사용자 소유로 홈 안에 만들지 않는다');
  assert.ok(/^as_gpt\(\) \{ runuser -u synk-collect-gpt -- "\$@"; \}$/m.test(준비글()));
  // 검사(login status, CODEX_HOME은 따로 둔 자리)가 바꾸기(이름 바꾸기 한 번)보다 먼저이고, 검사가 실패하면 바꾸지 않고 끝난다.
  const 검사 = fn.indexOf('login status'), 바꿈 = fn.indexOf('mv -fT "$GPT_STAGE/auth.json" "$codex_home/auth.json"');
  assert.ok(검사 > 0 && 바꿈 > 검사, '검사한 뒤에만 바꾼다');
  assert.ok(/CODEX_HOME="\$GPT_STAGE"/.test(fn), '검사는 새 로그인만 둔 자리에서 한다');
  assert.ok(/\|\| rc=\$\?/.test(fn.slice(0, 바꿈)) && /\[ "\$rc" = 0 \] \|\| die/.test(fn.slice(검사, 바꿈)), '검사 실패는 바꾸기 전에 멈춘다');
  assert.ok(/trap drop_gpt_stage EXIT/.test(fn), '어디서 끝나든 따로 둔 자리를 지운다');
  assert.ok(!/cat\s+"\$GPT_STAGE\/auth\.json"\s*$|echo\s+"\$b64"/m.test(fn), '토큰 원문을 찍지 않는다');
  assert.ok(/as_gpt install -d -m 0700 "\$codex_home"/.test(함수('login_gpt')), '기기 로그인 자리도 줄 사용자 권한으로 만든다');
});

test('서버 준비 스크립트: 설정은 허용한 키와 값 꼴만 받는다(검사 원문을 그대로 꺼내 돌린다)', () => {
  const m = /^CONFIG_CHECK_JS='\n([\s\S]*?)\n'$/m.exec(준비글());
  assert.ok(m, 'CONFIG_CHECK_JS가 없다');
  assert.ok(/"\$OPT\/bin\/node" -e "\$CONFIG_CHECK_JS" "\$src" \|\| rc=\$\?/.test(함수('install_config')));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-config-'));
  const 검사 = (body) => {
    const f = path.join(tmp, `c-${crypto.randomBytes(4).toString('hex')}.json`);
    fs.writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
    const r = spawnSync(process.execPath, ['-e', m[1], f], { encoding: 'utf8', windowsHide: true });
    return { code: r.status, err: r.stderr };
  };
  try {
    const 보기 = {
      workspaceUrl: 'https://workspace.synk.im', sections: ['contest', 'content', 'info', 'benchmark'],
      gpt: { accounts: ['bake1'] }, grok: { maxTurns: 40 }, gws: { bin: '/opt/synk-google-workspace-cli/0.22.5-musl/bin/gws' },
      docs: { 'contest-gemini': '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd', 'content-gemini-0600': 'DOC_content_gemini_00000001', pauseWindows: [['04:55', '06:00']] },
    };
    assert.equal(검사(보기).code, 0, 'README 「설정」의 예는 받는다');
    assert.equal(검사({}).code, 0, '빈 설정도 받는다(기본값으로 돈다)');
    const 갱신토큰 = 'rt_' + 'A1b2C3d4'.repeat(6);
    assert.deepEqual(검사({ ...보기, tokens: { refresh_token: 갱신토큰 } }), { code: 5, err: 'KEY=tokens\n' }, 'codex 로그인 꼴(tokens.refresh_token)은 모르는 키');
    assert.equal(검사({ ...보기, gpt: { accounts: ['bake1'], refresh_token: 갱신토큰 } }).code, 5);
    assert.equal(검사({ ...보기, docs: { ...보기.docs, 'contest-gemini': `eyJhbGciOi.${갱신토큰}.sig` } }).code, 6, '문서 id 자리에 토큰 꼴(점)');
    assert.equal(검사({ ...보기, workspaceUrl: 'http://workspace.synk.im' }).code, 6);
    assert.equal(검사({ ...보기, workspaceUrl: 'https://user:pw@workspace.synk.im' }).code, 6);
    assert.equal(검사({ ...보기, sections: ['contest', 'secret'] }).code, 6);
    assert.equal(검사({ ...보기, grok: { maxTurns: '40' } }).code, 6);
    assert.equal(검사({ ...보기, gws: { bin: '/opt/../tmp/gws' } }).code, 6);
    assert.equal(검사({ ...보기, docs: { ...보기.docs, pauseWindows: [['4:55', '06:00']] } }).code, 6);
    assert.equal(검사({ ...보기, apiKey: 'x' }).code, 4, '비밀값 꼴은 4');
    assert.equal(검사([보기]).code, 3);
    const 깨짐 = 검사(`{"workspaceUrl": "https://workspace.synk.im", "x": "${갱신토큰}"`);
    assert.equal(깨짐.code, 3, '깨진 JSON은 3');
    assert.ok(!깨짐.err.includes(갱신토큰), '깨진 JSON의 내용을 찍지 않는다');
    const 긴키 = 검사({ [갱신토큰]: 1 });
    assert.equal(긴키.code, 5);
    assert.ok(!긴키.err.includes(갱신토큰), '토큰처럼 긴 키 이름은 찍지 않는다');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('서버 준비 스크립트: 토큰은 늘 43자 base64url이고, 단위 검증 실패와 그록 받기 · --version 실패는 설치 실패다', () => {
  const token = 함수('ensure_token');
  assert.ok(/head -c 32 \/dev\/urandom \| base64 -w0 \| tr '\+\/' '-_' \| tr -d '=\\n'/.test(token), '글자를 지우지 않고 base64url로 바꾼다');
  assert.ok(/\[ \$\{#t\} -eq 43 \]/.test(token) && !/tr -d '=\+\//.test(token));
  assert.ok(/if \[ ! -s "\$ETC\/push\.token" \]/.test(token), '이미 있는 토큰은 건드리지 않는다');

  const units = 함수('install_units');
  assert.ok(/verify=\$\(systemd-analyze verify [^\n]*\) \|\| rc=\$\?/.test(units));
  assert.ok(/\[ "\$rc" = 0 \] \|\| die/.test(units) && !/systemd-analyze verify[^\n]*\|\| true/.test(units), '검증 실패를 성공으로 바꾸지 않는다');

  const grok = 함수('install_grok');
  assert.ok(/then got=1; break; fi/.test(grok) && /\[ "\$got" = 1 \] && \[ -s "\$tmp" \] \|\| \{ rm -f "\$tmp"; die/.test(grok), '두 주소 모두 실패하면 남은 조각으로 바꾸지 않는다');
  const 판확인 = grok.indexOf('"$dest/grok.new" --version'), 바꿈 = grok.indexOf('mv -f "$dest/grok.new" "$dest/grok"'), 고리 = grok.indexOf('ln -sfn "$dest"');
  assert.ok(판확인 > 0 && 바꿈 > 판확인 && 고리 > 바꿈, '받은 파일의 --version이 성공한 뒤에만 실행 파일과 고리를 바꾼다');
  assert.ok(/\|\| rc=\$\?\n\s*if \[ "\$rc" != 0 \]; then rm -f "\$dest\/grok\.new"; die/.test(grok), '--version 실패는 실패로 끝난다');
});

test('설치 --실행: 타이머를 멈춘 뒤 설정 · 코드 · 단위를 바꾸고, 단위까지 성공해야 다시 켠다. 중간에 실패하면 멈춘 채 끝난다', async () => {
  const { installSteps } = await 설치();
  const 돌림 = (실패 = null, 더 = {}) => {
    const calls = [];
    const run = {
      prep: (args) => { calls.push(args[0]); if (args[0] === 실패) throw Error(`서버 명령 실패(${실패})`); },
      upload: (buf, remote) => { calls.push('upload ' + remote.replace(/-[0-9a-f]{12}/, '-X')); },
    };
    let error = null;
    try { installSteps(run, { config: Buffer.from('{}'), bundle: '{"schema":"synk-collect-bundle/v1"}', ...더 }); } catch (e) { error = e; }
    return { calls, error };
  };
  assert.deepEqual(돌림().calls, ['prepare', 'pause', 'upload /tmp/synk-collect-config-X.json', 'install-config', 'upload /tmp/synk-collect-bundle-X.json',
    'install-app', 'install-units', 'resume', 'token-hash']);
  assert.deepEqual(돌림(null, { enable: true, config: null }).calls.filter((c) => !c.startsWith('upload')), ['prepare', 'pause', 'install-app', 'install-units', 'resume', 'enable', 'token-hash']);
  for (const 실패 of ['install-config', 'install-app', 'install-units']) {
    const r = 돌림(실패, { enable: true });
    assert.match(String(r.error?.message), new RegExp(실패));
    assert.equal(r.calls.at(-1), 실패, `${실패}에서 멈춘다`);
    assert.ok(!r.calls.includes('resume') && !r.calls.includes('enable'), `${실패}가 실패하면 다시 켜지 않는다`);
  }

  const text = 준비글();
  assert.ok(/^\s*pause\)\s+pause_install ;;$/m.test(text) && /^\s*resume\)\s+resume_install ;;$/m.test(text));
  assert.ok(/if \[ ! -e "\$ETC\/off" \]; then touch "\$ETC\/off\.install" "\$ETC\/off"; fi/.test(함수('pause_install')), '사람이 끈 꺼짐 표시는 설치 표시로 바꾸지 않는다');
  const resume = 함수('resume_install');
  assert.ok(/if \[ -e "\$ETC\/off\.install" \]; then\n\s*rm -f "\$ETC\/off" "\$ETC\/off\.install"/.test(resume), '설치가 만든 꺼짐 표시만 걷는다');
  assert.ok(/rm -f "\$ETC\/off" "\$ETC\/off\.install"/.test(함수('enable_all')) && /rm -f "\$ETC\/off\.install"/.test(함수('disable_all')), '켜기 · 끄기는 사람의 뜻이 앞선다');
});

test('codex 꾸러미: 기대 무결성 값은 npm 저장소의 dist.integrity이고, PC 파일이 그와 다르면 올리지 않는다', async () => {
  const { codexIntegrity } = await 설치();
  const buf = Buffer.from('공식 꾸러미 바이트');
  const 공식 = 'sha512-' + crypto.createHash('sha512').update(buf).digest('base64');
  const 받은주소 = [];
  const npm = (meta, status = 200) => async (url) => { 받은주소.push(url); return { ok: status === 200, status, json: async () => meta }; };
  const 맞음 = { name: '@openai/codex', version: '0.172.0-linux-x64', dist: { integrity: 공식 } };
  assert.equal(await codexIntegrity(buf, '0.172.0', npm(맞음)), 공식);
  assert.deepEqual(받은주소, ['https://registry.npmjs.org/@openai%2fcodex/0.172.0-linux-x64']);
  await assert.rejects(codexIntegrity(Buffer.from('바뀐 꾸러미 바이트'), '0.172.0', npm(맞음)), /공식 배포본.*다르다/, '파일 이름이 맞아도 바이트가 다르면 멈춘다');
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm({ ...맞음, version: '0.171.0-linux-x64' })), /무결성 값이 없다/);
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm({ ...맞음, name: 'codex' })), /무결성 값이 없다/);
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm({ ...맞음, dist: { shasum: 'abc' } })), /무결성 값이 없다/);
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm(맞음, 404)), /읽지 못했다\(404\)/);
  await assert.rejects(codexIntegrity(buf, '0.172', npm(맞음)), /판 꼴/);
  const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  assert.ok(/const integrity = await codexIntegrity\(buf, version\);/.test(src) && !/const integrity = 'sha512-' \+ crypto/.test(src), '올릴 때 PC 파일에서 기대 값을 셈하지 않는다');
});

test('서버 준비 스크립트: 폴더 권한을 걸기 전에 고리(심볼릭 링크)를 막고, codex는 GPT 줄 사용자로 --version이 된 뒤에만 바꾼다', () => {
  const 폴더 = 함수('ensure_dirs');
  const 막음 = 폴더.indexOf('[ -L "$p" ] && die');
  assert.ok(막음 > 0 && 막음 < 폴더.indexOf('install -d'), '권한을 걸기 전에 고리를 본다');
  for (const 자리 of ['"$ROOT/state"', '"$ROOT/inbox/gpt"', '"$ROOT/inbox/.ready"', '"$ETC"']) assert.ok(폴더.slice(0, 막음).includes(자리), 자리);
  assert.ok(/chown -h synk-collect:synk-collect-lanes "\$ROOT\/inbox\/\.ready"/.test(폴더), '.ready는 고리를 따라가지 않는다');
  const codex = 함수('install_codex');
  const 확인 = codex.indexOf('as_gpt env HOME=/tmp timeout 60 "$dest.tmp/bin/codex" --version');
  assert.ok(확인 > 0 && 확인 < codex.indexOf('mv "$dest.tmp" "$dest"'), '바꾸기 전에 줄 사용자로 돌려 본다');
  assert.ok(/\[ "\$rc" != 0 \]; then rm -rf "\$dest\.tmp";[^\n]*die/.test(codex), '실패하면 바꾸지 않고 멈춘다');
  assert.ok(!/"\$OPT\/codex\/bin\/codex" --version/.test(codex), 'root로 새 codex를 돌리지 않는다');
});
