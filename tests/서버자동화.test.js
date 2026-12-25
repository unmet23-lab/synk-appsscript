'use strict';
// 서버 운영 자동화(tools/서버자동화)와 서버용으로 보강한 PC 도구 다섯 곳의 시험. 실제 임시 폴더와 가짜 명령으로 돈다(네트워크 · SSH 없음).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const OPS = path.join(REPO, 'tools', '서버자동화');
const imp = (rel) => import(require('node:url').pathToFileURL(path.join(REPO, rel)).href);
const tmp = (t, name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `synk-ops-${name}-`)); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
// 가짜 명령(fakegit · systemctl · sleep · flock …)은 실행 권한을 준다 — 리눅스 bash가 PATH에서 실행하지 못해 성공 경로가 깨지지 않게(GPT GA5).
const 실행파일 = (file, text) => { write(file, text); fs.chmodSync(file, 0o755); return file; };

function withEnv(vars, fn) {
  const old = {};
  for (const k of Object.keys(vars)) { old[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  const restore = () => { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } };
  try {
    const r = fn();
    if (r && typeof r.then === 'function') return r.finally(restore);
    restore();
    return r;
  } catch (e) { restore(); throw e; }
}

// ---------- 1. 기존 도구 보강 ----------

test('작업실예약: SYNK_WORKSPACE_CREDENTIAL_FILE · CREDENTIALS_DIRECTORY의 JSON 자격을 읽고, 틀린 파일은 값 없이 거절한다', (t) => {
  const 예약 = require('../tools/작업실예약.js');
  const d = tmp(t, 'cred');
  const good = write(path.join(d, 'good.json'), JSON.stringify({ email: ' ops@example.invalid ', password: 'pw-SECRET-1' }));
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: good, CREDENTIALS_DIRECTORY: undefined }, () => {
    assert.deepEqual(예약.readCredential(), { email: 'ops@example.invalid', password: 'pw-SECRET-1' });
  });
  const credDir = path.join(d, 'creds');
  write(path.join(credDir, 'workspace.json'), JSON.stringify({ email: 'a@example.invalid', password: 'pw-SECRET-2' }));
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: undefined, CREDENTIALS_DIRECTORY: credDir }, () => {
    assert.equal(예약.credentialFile(), path.join(credDir, 'workspace.json'));
    assert.equal(예약.readCredential().password, 'pw-SECRET-2');
  });
  const broken = write(path.join(d, 'broken.json'), '{"email":"x@example.invalid","password":"pw-SECRET-3"');
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: broken }, () => {
    assert.throws(() => 예약.readCredential(), (e) => /JSON 아님/.test(e.message) && !e.message.includes('pw-SECRET-3'));
  });
  const empty = write(path.join(d, 'empty.json'), JSON.stringify({ email: 'x@example.invalid', password: '' }));
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: empty }, () => {
    assert.throws(() => 예약.readCredential(), /이메일·비밀번호가 없습니다/);
  });
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: path.join(d, 'none.json') }, () => {
    assert.throws(() => 예약.readCredential(), /파일 없음/);
  });
  // CREDENTIALS_DIRECTORY에 workspace.json이 없으면 파일 길로 가지 않는다(기존 Windows 보관소 길 그대로)
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: undefined, CREDENTIALS_DIRECTORY: d }, () => { assert.equal(예약.credentialFile(), null); });
});

test('반응리포트: 랜딩 토큰은 SYNK_CLARITY_TOKEN_DIR · CREDENTIALS_DIRECTORY를 먼저 보고, 리포트 바탕은 SYNK_REACTION_REPORT_ROOT를 따른다', (t) => {
  const 랜딩 = require('../tools/반응리포트/랜딩.js');
  const 리포트 = require('../tools/반응리포트/리포트.js');
  const d = tmp(t, 'clarity');
  write(path.join(d, 'tok', 'clarity_proj1.txt'), 'TOKEN-ABC\n');
  write(path.join(d, 'cred', 'clarity_proj1.txt'), 'TOKEN-CRED\n');
  withEnv({ SYNK_CLARITY_TOKEN_DIR: path.join(d, 'tok'), CREDENTIALS_DIRECTORY: path.join(d, 'cred') }, () => {
    assert.equal(랜딩.열쇠자리('proj1'), path.join(d, 'tok', 'clarity_proj1.txt'));
    assert.equal(랜딩.열쇠읽기('proj1'), 'TOKEN-ABC');
  });
  withEnv({ SYNK_CLARITY_TOKEN_DIR: undefined, CREDENTIALS_DIRECTORY: path.join(d, 'cred') }, () => {
    assert.equal(랜딩.열쇠읽기('proj1'), 'TOKEN-CRED');
  });
  withEnv({ SYNK_CLARITY_TOKEN_DIR: path.join(d, 'empty'), CREDENTIALS_DIRECTORY: undefined }, () => {
    assert.equal(랜딩.열쇠자리('proj1'), path.join(os.homedir(), 'SYNK_보안', 'clarity_proj1.txt'));
  });
  withEnv({ SYNK_REACTION_REPORT_ROOT: path.join(d, 'rr') }, () => {
    assert.equal(리포트.바탕폴더(), path.join(d, 'rr'));
    assert.equal(리포트.하루장부경로('z67ez8kfp3'), path.join(d, 'rr', '_clarity', 'z67ez8kfp3.jsonl'));
  });
  withEnv({ SYNK_REACTION_REPORT_ROOT: undefined }, () => { assert.match(리포트.바탕폴더(), /[\\/]\.tmp[\\/]반응리포트$/); });
});

test('게시성과: --안올림 · SYNK_POST_PERF_NO_PUSH=1이면 장부 · 요약은 쓰고 올리기(장부올리기)는 부르지 않는다', async (t) => {
  const 도구 = require('../tools/게시성과.js');
  assert.equal(도구.인자(['--실행', '--안올림']).안올림, true);
  assert.equal(withEnv({ SYNK_POST_PERF_NO_PUSH: undefined }, () => 도구.인자(['--실행']).안올림), false);
  assert.equal(withEnv({ SYNK_POST_PERF_NO_PUSH: '1' }, () => 도구.인자(['--실행']).안올림), true);
  const 올리기 = require('../tools/lib/장부올리기.js');
  const orig = 올리기.장부올리기;
  let called = 0;
  올리기.장부올리기 = async () => { called += 1; return { 결과: '올림' }; };
  t.after(() => { 올리기.장부올리기 = orig; });
  const dir = tmp(t, 'postperf-nopush');
  const data = { checkedAt: new Date().toISOString(), channels: [], entries: [], posts: [], snapshots: [] };
  const report = await 도구.run({ 실행: true, 저장소: dir, 값들: [], 안올림: true }, { now: Date.now(), data, shorts: new Map() });
  assert.ok(fs.existsSync(path.join(dir, 'docs', '마케팅', '게시성과.md')), '요약은 쓴다');
  assert.match(String(report.올리기), /올리지 않음/);
  await withEnv({ SYNK_POST_PERF_NO_PUSH: '1' }, async () => {
    fs.rmSync(path.join(dir, 'docs', '마케팅', '게시성과.md'));
    const r2 = await 도구.run({ 실행: true, 저장소: dir, 값들: [] }, { now: Date.now(), data, shorts: new Map() });
    assert.match(String(r2.올리기), /올리지 않음/);
  });
  assert.equal(called, 0);
});

test('제미나이구독호출 · agy계정: SYNK_AGY_SINGLE_ACCOUNT=1이면 장부 없이 지금 HOME의 기본 로그인 하나를 쓴다', () => {
  const 호출 = require('../tools/lib/제미나이구독호출.js');
  const agy계정 = require('../tools/lib/agy계정.js');
  const 단일 = { 이름: '기본', 집: null, 몫: null, 까닭: '단일계정' };
  withEnv({ SYNK_AGY_SINGLE_ACCOUNT: '1', SYNK_AGY_BIN: '/opt/synk-argon-77yuhbs/bin/agy', SYNK_AGY_ACCOUNT: 'someone' }, () => {
    assert.deepEqual(호출.계정고르기(() => { throw new Error('고르기를 부르면 안 된다'); }), 단일);
    assert.deepEqual(agy계정.고르기({ 목록: [], 읽기: () => { throw new Error('x'); }, 확인하기: () => { throw new Error('x'); }, 기본있음: () => false }), 단일);
  });
  // 끄면 기존 길 그대로(받은 고르기를 부른다)
  withEnv({ SYNK_AGY_SINGLE_ACCOUNT: undefined, SYNK_AGY_BIN: '/opt/x/agy', SYNK_AGY_ACCOUNT: undefined }, () => {
    assert.deepEqual(호출.계정고르기(() => ({ 이름: '골랐음' })), { 이름: '골랐음' });
  });
});

test('오픈소스조사 올리기: 파싱하고, 이미 만든 보고로 워크스페이스 · 알림만 한다(AI 호출 없음)', async (t) => {
  const 조사 = require('../tools/수집/오픈소스조사.js');
  const d = tmp(t, 'oss');
  const o = 조사.인자(['올리기', '--날짜', '2026-12-01', '--보관함', d, '--워크스페이스', '--알림']);
  assert.equal(o.명령, '올리기');
  assert.equal(o.날짜, '2026-12-01');
  assert.equal(o.워크스페이스, true);
  assert.equal(o.알림, true);
  assert.ok(조사.명령들.includes('올리기'));
  const log = t.mock.method(console, 'log', () => {});
  // 보고가 없으면 2
  assert.equal(await 조사.명령_올리기(o, {}), 2);
  write(path.join(d, '2026-12-01', '합침.json'), JSON.stringify({ fit: [{ id: 'gh:a/b', 의견: [{ where: '자막' }] }], hot: [], extra: [] }));
  write(path.join(d, '2026-12-01', '보고.md'), '# 보고\n');
  const 올림 = [];
  const 워크스페이스 = { 오픈소스판: () => ({ rows: [{ id: 1 }] }), 올리기: async (칸, rows) => { 올림.push([칸, rows.length]); return { changed: true, decisions: [] }; }, 판단쓰기: () => {} };
  const 알림 = [];
  const 알리기 = (oo, r, 모은) => { 알림.push([r.합침.fit.length, path.basename(r.보고파일), 모은.후보.length]); return '보냄'; };
  assert.equal(await 조사.명령_올리기(o, { 워크스페이스, 알리기 }), 0);
  assert.deepEqual(올림, [['opensource', 1]]);
  assert.deepEqual(알림, [[1, '보고.md', 0]]);
  const 실패 = { ...워크스페이스, 올리기: async () => { throw new Error('NO_CREDENTIAL'); } };
  assert.equal(await 조사.명령_올리기(o, { 워크스페이스: 실패, 알리기 }), 3);
  assert.equal(await 조사.main(['올리기', '--날짜', '2026-12-01', '--보관함', d, '--알림'], { 알리기: () => '못 보냄: x' }), 3);
  log.mock.restore();
});

// ---------- 2. 공통 ----------

test('공통: 잠금은 하나만 잡히고, 죽은 PID의 잠금은 치운다', async (t) => {
  const { 잠그기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'lock');
  const f = path.join(d, 'state', 'x.lock');
  const 풀기 = 잠그기(f);
  assert.ok(풀기);
  assert.equal(잠그기(f), null);
  풀기();
  assert.equal(fs.existsSync(f), false);
  fs.writeFileSync(f, JSON.stringify({ pid: 2147483646, at: new Date().toISOString(), token: 'old' }));
  const 다시 = 잠그기(f);
  assert.ok(다시, '죽은 PID 잠금은 회수한다');
  다시();
  fs.writeFileSync(f, JSON.stringify({ pid: process.pid, at: new Date(Date.now() - 10 * 3600_000).toISOString(), token: 'old' }));
  assert.ok(잠그기(f, { maxAgeMs: 3600_000 }), '오래된 잠금은 회수한다');
});

test('공통: off · off.install이 있으면 꺼짐이고, 실행은 아무것도 돌리지 않는다', async (t) => {
  const { 꺼짐, 경로 } = await imp('tools/서버자동화/lib/공통.mjs');
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const d = tmp(t, 'off');
  const p = 경로({ SYNK_OPS_ROOT: path.join(d, 'srv'), SYNK_OPS_ETC: path.join(d, 'etc') });
  assert.equal(꺼짐(p), null);
  write(path.join(d, 'etc', 'off.install'), '');
  assert.equal(꺼짐(p), 'off.install');
  write(path.join(d, 'etc', 'off'), '');
  assert.equal(꺼짐(p), 'off');
  let ran = 0;
  const r = await 실행('contest-map', {}, { p, env: {}, run: async () => { ran += 1; return { code: 0, out: '', err: '' }; }, log: () => {} });
  assert.equal(r.결과.status, 'off');
  assert.equal(ran, 0);
  assert.equal(fs.existsSync(path.join(p.runs, 'contest-map.json')), false);
});

test('공통: 비밀값 가리기 — 토큰 · 비밀번호 · 키 꼴을 가린다', async () => {
  const { 가리기, 깊이가리기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const 원문 = [
    'bot 123456789:AAH-abcdefghijklmnopqrstuvwxyz012345 failed',
    'Authorization: Bearer ya29.a0AfH6SMBxxxxxxxxxxxxxxxx',
    '{"password":"hunter2-SECRET","email":"a@b.c"}',
    'key=AIzaSyA1234567890abcdefghijklmnopq',
    'sk-proj-ABCDEFGHIJKLMNOP ghp_abcdefghijklmnopqrstuvwxyz0123',
    'https://x/?token=SECRETTOKEN&a=1',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXNpZw',
    '-----BEGIN PRIVATE KEY-----\nMIIEv\n-----END PRIVATE KEY-----',
  ].join('\n');
  const s = 가리기(원문);
  for (const 비밀 of ['AAH-abcdefghijklmnopqrstuvwxyz012345', 'ya29.a0AfH6', 'hunter2-SECRET', 'AIzaSyA123', 'sk-proj-ABCDEFG', 'ghp_abcdefghij', 'SECRETTOKEN', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIi', 'MIIEv']) {
    assert.ok(!s.includes(비밀), `가려야 한다: ${비밀}`);
  }
  assert.ok(s.includes('a@b.c'));
  assert.deepEqual(깊이가리기({ token: 'abc', nested: { note: 'password=xyz1234' }, n: 3 }), { token: '[가림]', nested: { note: 'password=[가림]' }, n: 3 });
});

test('공통: 수집 서버 공모 보고서를 본문 sha256 이름으로 한 번만 합친다', async (t) => {
  const { 공모보고서합치기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'contest');
  const src = path.join(d, 'collect');
  const body = JSON.stringify({ reportId: '2026-12-04_0900-grok', items: [{ title: 'A' }] });
  write(path.join(src, 'report-20261204-0900-server-grok.json'), body);
  write(path.join(src, 'report-20261204-0900-server-grok-2.json'), body); // 같은 본문
  write(path.join(src, 'report-20261204-1000-server-gpt.json'), JSON.stringify({ reportId: 'x', items: [] }));
  write(path.join(src, 'report-bad.json'), '{not json');
  write(path.join(src, 'report-noitems.json'), JSON.stringify({ a: 1 }));
  write(path.join(src, 'notes.txt'), 'x');
  const contest = path.join(d, 'contest');
  const r = 공모보고서합치기(src, contest);
  assert.deepEqual(r, { 받음: 2, 이미있음: 1, 건너뜀: 2, 없음: false });
  const hash = crypto.createHash('sha256').update(body).digest('hex');
  assert.ok(fs.existsSync(path.join(contest, '그록공모전', `report-${hash}.json`)));
  assert.equal(fs.readdirSync(path.join(contest, '그록공모전')).length, 2);
  assert.deepEqual(공모보고서합치기(src, contest), { 받음: 0, 이미있음: 3, 건너뜀: 2, 없음: false });
  assert.equal(공모보고서합치기(path.join(d, 'none'), contest).없음, true);
});

// ---------- 3. 실행(가짜 환경) ----------

async function 환경(t, name) {
  const { 경로 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, name);
  const env = { SYNK_OPS_ROOT: path.join(d, 'srv'), SYNK_OPS_ETC: path.join(d, 'etc'), CREDENTIALS_DIRECTORY: path.join(d, 'cred'), SYNK_OPS_TEST_FAST: '1', HOME: path.join(d, 'home') };
  const p = 경로(env);
  for (const n of ['telegram.env', 'workspace.json']) write(path.join(p.cred, n), n === 'workspace.json' ? '{"email":"a@b.c","password":"p"}' : 'TELEGRAM_BOT_TOKEN=x\n');
  fs.mkdirSync(path.join(p.repo, '.git'), { recursive: true });
  const sent = [];
  const deps = { p, env, log: () => {}, sync: () => ({ ok: true, head: 'abc', warning: null }), revert: () => true, send: async (text) => { sent.push(text); return { ok: true }; } };
  return { d, p, env, deps, sent };
}

test('실행 health: 잇단 실패 2회 · 기한 초과 · 한 번도 안 돔(유예 뒤)만 한 통으로 알리고, 문제가 없으면 보내지 않는다', async (t) => {
  const { 실행, 건강판정 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 상태기록 } = await imp('tools/서버자동화/lib/공통.mjs');
  const units = JSON.parse(fs.readFileSync(path.join(OPS, '목록.json'), 'utf8')).units;
  const now = Date.parse('2026-12-04T00:05:00Z');
  const H = 3600_000;
  const iso = (ms) => new Date(ms).toISOString();
  // 순수 판정
  const 모두좋음 = Object.fromEntries(units.map((u) => [u.id, { lastSuccessAt: iso(now - H), consecutiveFailures: 0, firstRunAt: iso(now - 100 * H) }]));
  assert.deepEqual(건강판정(units, 모두좋음, {}, now).걸림, []);
  const 나쁨 = { ...모두좋음,
    'contest-alert': { lastSuccessAt: iso(now - 4 * H), consecutiveFailures: 0 },
    analytics: { lastSuccessAt: iso(now - 2 * H), consecutiveFailures: 2, lastCode: 'EXIT_1', lastError: 'boom' },
    'opensource-collect': { lastSuccessAt: iso(now - 90 * H), consecutiveFailures: 0 },
  };
  delete 나쁨['path-expiry'];
  const r1 = 건강판정(units, 나쁨, {}, now);
  assert.deepEqual(r1.걸림.map((x) => x.id).sort(), ['analytics', 'contest-alert']);
  const r2 = 건강판정(units, 나쁨, r1.firstSeen, now + 37 * H);
  assert.ok(r2.걸림.some((x) => x.id === 'path-expiry' && /한 번도 돌지 않았/.test(x.까닭)), '처음 본 뒤 유예가 지나면 알린다');
  const 멈춤 = [{ id: '가', maxAgeHours: 1, paused: true }, { id: '나', maxAgeHours: 1 }];
  assert.deepEqual(건강판정(멈춤, {}, { 가: iso(now - 99 * H), 나: iso(now - 99 * H) }, now).걸림.map((x) => x.id), ['나'], '일시정지한 단위는 알리지 않는다');
  // 실제 실행: 상태 파일을 읽어 문제 있을 때만 한 통
  const { p, deps, sent } = await 환경(t, 'health');
  for (const u of units.filter((x) => x.id !== 'health')) 상태기록(p, u.id, { status: 'ok', startedAt: iso(now - 60_000), endedAt: iso(now - 30_000) });
  const 좋음 = await 실행('health', {}, { ...deps, now: () => now });
  assert.equal(좋음.결과.status, 'ok');
  assert.equal(sent.length, 0);
  상태기록(p, 'post-perf', { status: 'failed', code: 'EXIT_1', error: 'token=SECRET123 x', startedAt: iso(now), endedAt: iso(now) });
  // 마지막 실패(알림에 실리는 lastError)에 비밀값을 넣는다 — 가리기가 실제로 돌아야만 아래 단언이 통과한다(GPT GA14).
  상태기록(p, 'post-perf', { status: 'failed', code: 'EXIT_1', error: 'login failed password=SECRET123 again', startedAt: iso(now), endedAt: iso(now) });
  assert.ok(!JSON.parse(fs.readFileSync(path.join(p.runs, 'post-perf.json'), 'utf8')).lastError.includes('SECRET123'), '상태 파일에도 가려 둔다');
  const 걸림 = await 실행('health', {}, { ...deps, now: () => now });
  assert.equal(걸림.결과.code, 'NOTIFIED');
  assert.equal(sent.length, 1);
  assert.match(sent[0], /post-perf: 2번 잇달아 실패/);
  assert.match(sent[0], /password=\[가림\] again/, '마지막 오류가 알림에 실린다');
  assert.ok(!sent.join('\n').includes('SECRET123'));
  const runs = JSON.parse(fs.readFileSync(path.join(p.runs, 'post-perf.json'), 'utf8'));
  assert.equal(runs.consecutiveFailures, 2);
  assert.ok(fs.readFileSync(p.history, 'utf8').trim().split('\n').length >= 13);
});

test('실행 opensource: 수집은 3일 간격(--강제면 지금), 상태는 수집 · 올리기가 따로 쓰고, 내보내기는 올리기(synk-ops)가 한다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 원자JSON } = await imp('tools/서버자동화/lib/공통.mjs');
  const { p, deps } = await 환경(t, 'oss');
  const now = Date.parse('2026-12-04T22:35:00Z'); // KST 12-05 07:35
  const 오늘 = '2026-12-05';
  const calls = [];
  let synced = 0;
  const run = async (cmd, args, opts) => {
    calls.push([path.basename(args[0]), ...args.slice(1)]);
    const 보관함 = args[args.indexOf('--보관함') + 1];
    const 날 = args[args.indexOf('--날짜') + 1];
    if (args[1] === '보고') { await new Promise((r) => setTimeout(r, 5)); write(path.join(보관함, 날, '보고.md'), '# r'); write(path.join(보관함, 날, '합침.json'), '{"fit":[],"hot":[]}'); }
    if (args[1] === '조사') assert.equal(opts.env.SYNK_AGY_SINGLE_ACCOUNT, '1');
    if (args[1] === '올리기') { assert.ok(opts.env.SYNK_WORKSPACE_CREDENTIAL_FILE.endsWith('workspace.json')); assert.ok(opts.env.SYNK_TELEGRAM_ENV.endsWith('telegram.env')); }
    return { code: 0, out: '', err: '' };
  };
  const d2 = { ...deps, sync: () => { synced += 1; return { ok: true, head: 'abc', warning: null }; } };
  // 옛 판 상태(opensource-last.json)도 읽는다
  원자JSON(path.join(p.state, 'opensource-last.json'), { collectedDate: '2026-12-03', uploadedDate: '2026-12-03' });
  const 이르다 = await 실행('opensource', { mode: '수집' }, { ...d2, run, now: () => now });
  assert.equal(이르다.결과.code, 'NOT_DUE');
  assert.equal(calls.length, 0);
  const 강제 = await 실행('opensource', { mode: '수집', force: true }, { ...d2, run, now: () => now });
  assert.equal(강제.결과.status, 'ok', JSON.stringify(강제.결과));
  assert.deepEqual(calls.map((c) => c[1]), ['모으기', '조사', '보고']);
  assert.equal(synced, 0, '수집(synk-argon-ultra)은 리포 git fetch · reset을 부르지 않는다(GB5)');
  assert.equal(fs.existsSync(path.join(p.exports, 'opensource', 오늘, '보고.md')), false, '수집은 exports에 쓰지 않는다(GA1)');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-collected.json'), 'utf8'))).sort(), ['collectedAt', 'collectedDate', 'runId']);
  assert.match(JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-collected.json'), 'utf8')).runId, new RegExp(`^${오늘}@.+@[0-9a-f]{12}$`));
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-collected.json'), 'utf8')).collectedDate, 오늘);
  assert.equal(fs.existsSync(path.join(p.state, 'opensource-uploaded.json')), false, '수집은 올림 상태를 쓰지 않는다(GA8)');
  calls.length = 0;
  const 올림 = await 실행('opensource', { mode: '올리기' }, { ...d2, run, now: () => now + 40 * 60_000 });
  assert.equal(올림.결과.status, 'ok');
  assert.deepEqual(calls.map((c) => c[1]), ['올리기']);
  assert.ok(calls[0].includes(오늘));
  assert.ok(fs.existsSync(path.join(p.exports, 'opensource', 오늘, '보고.md')), '올리기가 수집한 날의 보고를 내보낸다');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-uploaded.json'), 'utf8'))).sort(), ['uploadedAt', 'uploadedDate', 'uploadedRunId']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-uploaded.json'), 'utf8')).uploadedRunId, JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-collected.json'), 'utf8')).runId);
  const 또 = await 실행('opensource', { mode: '올리기' }, { ...d2, run, now: () => now + 50 * 60_000 });
  assert.equal(또.결과.code, 'ALREADY_UPLOADED');
  assert.equal(calls.length, 1);
  for (const 시각 of ['05:05', '10:05']) {
    const 낮저녁 = Date.parse(`${오늘}T${시각}:00Z`);
    const 수집 = await 실행('opensource', { mode: '수집' }, { ...d2, run, now: () => 낮저녁 });
    const 올리기 = await 실행('opensource', { mode: '올리기' }, { ...d2, run, now: () => 낮저녁 + 3600_000 });
    assert.equal(수집.결과.code, 'NOT_DUE');
    assert.equal(올리기.결과.code, 'ALREADY_UPLOADED');
    assert.equal(calls.length, 1, '이미 끝난 날에는 조사나 업로드를 다시 호출하지 않는다');
  }
  // 3일 지나면 다시 모은다
  calls.length = 0;
  const 사흘뒤 = await 실행('opensource', { mode: '수집' }, { ...d2, run, now: () => now + 3 * 86_400_000 });
  assert.equal(사흘뒤.결과.status, 'ok', JSON.stringify(사흘뒤.결과));
  assert.equal(calls.length, 3);
});

test('실행 opensource 수집: 보고가 실패하거나 새로 쓰이지 않으면 지난 보고를 내보내지 않고 성공도 적지 않는다(GA7)', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'oss-fail');
  const now = Date.parse('2026-12-04T22:35:00Z');
  const 오늘 = '2026-12-05';
  const 날폴더 = path.join(p.data, 'opensource', 오늘);
  // 같은 날 지난 회차의 보고가 남아 있다
  write(path.join(날폴더, '보고.md'), '# old');
  write(path.join(날폴더, '합침.json'), '{"fit":[]}');
  const old = new Date(now - 3600_000);
  for (const f of ['보고.md', '합침.json']) fs.utimesSync(path.join(날폴더, f), old, old);
  let 보고코드 = 1;
  const run = async (cmd, args) => ({ code: args[1] === '보고' ? 보고코드 : 0, out: '', err: args[1] === '보고' ? 'report failed' : '' });
  const 실패 = await 실행('opensource', { mode: '수집', force: true }, { ...deps, run, now: () => now });
  assert.equal(실패.결과.status, 'failed');
  assert.equal(실패.결과.detail.step, '보고');
  assert.equal(fs.existsSync(path.join(p.state, 'opensource-collected.json')), false, '실패 회차는 수집 성공을 적지 않는다');
  assert.equal(fs.existsSync(path.join(p.exports, 'opensource', 오늘)), false, '지난 보고를 내보내지 않는다');
  // 보고가 0으로 끝나도 파일을 새로 쓰지 않았으면 실패
  보고코드 = 0;
  const 안씀 = await 실행('opensource', { mode: '수집', force: true }, { ...deps, run, now: () => now });
  assert.equal(안씀.결과.code, 'REPORT_NOT_WRITTEN');
  assert.equal(fs.existsSync(path.join(p.state, 'opensource-collected.json')), false);
  // 조사(carbon)가 실패하면 보고까지 가지 않는다
  const 조사실패 = await 실행('opensource', { mode: '수집', force: true }, { ...deps, run: async (cmd, args) => ({ code: args[1] === '조사' ? 3 : 0, out: '', err: '' }), now: () => now });
  assert.equal(조사실패.결과.detail.step, '조사 carbon');
});

test('실행 opensource: 수집과 올리기가 겹쳐도 서로의 상태 날짜를 되돌리지 않는다(GA8)', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 원자JSON } = await imp('tools/서버자동화/lib/공통.mjs');
  const { p, deps } = await 환경(t, 'oss-race');
  const now = Date.parse('2026-12-04T23:15:00Z');
  원자JSON(path.join(p.state, 'opensource-collected.json'), { collectedDate: '2026-12-02', collectedAt: 'x' });
  write(path.join(p.data, 'opensource', '2026-12-02', '보고.md'), '# r');
  write(path.join(p.data, 'opensource', '2026-12-02', '합침.json'), '{"fit":[]}');
  // 올리기가 상태를 읽은 뒤(지난 날짜) 도는 사이에 수집이 오늘 날짜를 적는다
  const run = async (cmd, args) => {
    if (args[1] === '올리기') {
      write(path.join(p.data, 'opensource', '2026-12-05', '보고.md'), '# r5');
      write(path.join(p.data, 'opensource', '2026-12-05', '합침.json'), '{"fit":[5]}');
      원자JSON(path.join(p.state, 'opensource-collected.json'), { collectedDate: '2026-12-05', collectedAt: 'y' });
    }
    return { code: 0, out: '', err: '' };
  };
  const r = await 실행('opensource', { mode: '올리기' }, { ...deps, run, now: () => now });
  assert.equal(r.결과.status, 'ok');
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-collected.json'), 'utf8')).collectedDate, '2026-12-05', '올리기가 수집 날짜를 되돌리지 않는다');
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.state, 'opensource-uploaded.json'), 'utf8')).uploadedDate, '2026-12-02');
  // 다음 올리기는 오늘 것을 올린다
  const seen = [];
  await 실행('opensource', { mode: '올리기' }, { ...deps, run: async (cmd, args) => { seen.push(args[args.indexOf('--날짜') + 1]); return { code: 0, out: '', err: '' }; }, now: () => now + 60_000 });
  assert.deepEqual(seen, ['2026-12-05']);
});

test('실행 path-watch 만료확인: 새로 걸린 항목만 한 번 알리고, 풀린 항목 기록은 지운다', async (t) => {
  const { 실행, 만료새것 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps, sent } = await 환경(t, 'path');
  assert.deepEqual(만료새것([{ 열쇠: 'a' }], { a: 't', z: 't' }), { 새것: [], 알린: { a: 't' } });
  let 걸림 = [{ 열쇠: 'a', id: 'A' }, { 열쇠: 'b', id: 'B' }];
  const 모듈 = { 오늘KST: () => '2026-12-04', 기본문턱: 14, 만료확인: async ({ 뿌리들 }) => { assert.deepEqual(뿌리들, [p.repo]); return { 오늘: '2026-12-04', 문턱: 14, 걸림 }; }, 알림글: (r, 새것) => `새로 ${새것.map((x) => x.id).join(',')}` };
  const d2 = { ...deps, importExpiry: async () => 모듈, now: () => Date.parse('2026-12-04T01:40:00Z') };
  assert.equal((await 실행('path-watch', { mode: '만료확인' }, d2)).결과.code, 'NOTIFIED');
  assert.deepEqual(sent, ['새로 A,B']);
  await 실행('path-watch', { mode: '만료확인' }, d2);
  assert.equal(sent.length, 1, '같은 항목은 다시 알리지 않는다');
  걸림 = [{ 열쇠: 'b', id: 'B' }, { 열쇠: 'c', id: 'C' }];
  await 실행('path-watch', { mode: '만료확인' }, d2);
  assert.deepEqual(sent, ['새로 A,B', '새로 C']);
  const 기록 = JSON.parse(fs.readFileSync(path.join(p.state, 'path-expiry-notified.json'), 'utf8'));
  assert.deepEqual(Object.keys(기록.알린).sort(), ['b', 'c']);
  // 보내기가 실패하면 기록하지 않고 실패로 남긴다(다음 회차에 다시)
  걸림 = [{ 열쇠: 'd', id: 'D' }];
  const 실패 = await 실행('path-watch', { mode: '만료확인' }, { ...d2, send: async () => ({ ok: false, error: 'x' }) });
  assert.equal(실패.결과.status, 'failed');
  assert.ok(!('d' in JSON.parse(fs.readFileSync(path.join(p.state, 'path-expiry-notified.json'), 'utf8')).알린));
  await assert.rejects(() => 실행('path-watch', {}, d2), /--모드가 필요하다/);
});

test('실행 path-watch 원문대조: 볼 것이 있을 때만 무음 한 통(같은 날 같은 묶음은 한 번)', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { deps, sent, p } = await 환경(t, 'diff');
  let 판정 = [{ id: 'r1', 같음: true }];
  const run = async (cmd, args, opts) => { assert.equal(opts.env.SYNK_PATH_REFRESH_ROOT, path.join(p.exports, 'path')); return { code: 0, out: JSON.stringify({ 파일: '/x/원문대조_0320.json', 판정 }, null, 1), err: '' }; };
  const d2 = { ...deps, run, now: () => Date.parse('2026-12-03T18:20:00Z') };
  assert.equal((await 실행('path-watch', { mode: '원문대조' }, d2)).결과.status, 'ok');
  assert.equal(sent.length, 0);
  판정 = [{ id: 'r1', 같음: true }, { id: 'p2', 종류: '과정', 같음: false, 까닭: ['본문 바뀜'] }];
  await 실행('path-watch', { mode: '원문대조' }, d2);
  await 실행('path-watch', { mode: '원문대조' }, d2);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /다시 볼 항목이 1건/);
  assert.match(sent[0], /\.tmp\/path자료\/2026-12-04\/원문대조_0320\.md/);
});

test('실행 post-perf: 리포 장부 + 서버 줄을 합쳐 판정하고, 새 줄만 extra · delta에 남긴 뒤 리포를 되돌린다', async (t) => {
  const { 실행, 장부합치기 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'pp');
  const ledger = write(path.join(p.repo, 'docs', '_ops', '게시성과.jsonl'), '{"o":1}\n{"o":2}\n');
  write(path.join(p.data, 'post-perf', 'extra.jsonl'), '{"o":2}\n{"x":1}\n{"x":1}\n');
  const now = Date.parse('2026-12-04T00:34:00Z');
  // 스냅샷이 없으면 건너뜀
  const 없음 = await 실행('post-perf', {}, { ...deps, now: () => now, run: async () => { throw new Error('돌리면 안 된다'); } });
  assert.deepEqual([없음.결과.status, 없음.결과.code], ['skipped', 'SNAPSHOT_MISSING']);
  const snap = { checkedAt: new Date(now - 4 * 60_000).toISOString(), channels: [], entries: [], posts: [], snapshots: [] };
  write(path.join(p.inbox, 'post-perf-snapshot.json'), JSON.stringify({ ...snap, checkedAt: new Date(now - 30 * 3600_000).toISOString() }));
  assert.equal((await 실행('post-perf', {}, { ...deps, now: () => now })).결과.code, 'SNAPSHOT_STALE');
  write(path.join(p.inbox, 'post-perf-snapshot.json'), JSON.stringify(snap));
  const seen = [];
  let reverted = 0;
  const run = async (cmd, args, opts) => {
    const tool = path.basename(args[0]);
    seen.push(tool);
    if (tool === '게시성과.js') {
      write(path.join(p.repo, 'docs', '마케팅', '게시성과.md'), '# 요약 새판\n');
      assert.ok(args.includes('--안올림') && args.includes('--실행') && args.includes('--캐시'));
      assert.equal(opts.env.SYNK_POST_PERF_NO_PUSH, '1');
      assert.equal(args[args.indexOf('--저장소') + 1], p.repo);
      assert.equal(fs.readFileSync(ledger, 'utf8'), '{"o":1}\n{"o":2}\n{"x":1}\n', '서버 줄을 합친 장부로 판정한다');
      assert.equal(JSON.parse(fs.readFileSync(args[args.indexOf('--캐시') + 1], 'utf8')).checkedAt, snap.checkedAt);
      fs.appendFileSync(ledger, '{"n":1}\n');
    }
    if (tool === '계정건강.js') {
      assert.equal(args[args.indexOf('--자리') + 1], path.join(p.exports, 'sns-health', 'summary.json'));
      assert.ok(fs.readFileSync(ledger, 'utf8').includes('{"n":1}'), '합친 장부 기준');
    }
    return { code: 0, out: '', err: '' };
  };
  const r = await 실행('post-perf', {}, { ...deps, run, revert: () => { reverted += 1; return true; }, now: () => now });
  assert.equal(r.결과.status, 'ok');
  assert.deepEqual(seen, ['게시성과.js', '계정건강.js']);
  assert.equal(reverted, 1);
  assert.equal(fs.readFileSync(path.join(p.exports, 'post-perf', '게시성과.md'), 'utf8'), '# 요약 새판\n', '요약도 내보낸다(GA6)');
  assert.equal(r.결과.detail.summaryExported, true);
  assert.equal(fs.readFileSync(path.join(p.data, 'post-perf', 'extra.jsonl'), 'utf8'), '{"x":1}\n{"n":1}\n');
  // delta는 이번 새 줄만이 아니라 아직 origin에 없는 서버 줄 전부(extra 전체)다 — PC가 앞 회차를 못 받아도 x가 빠지지 않는다(GA1)
  assert.equal(fs.readFileSync(path.join(p.exports, 'post-perf', 'delta.jsonl'), 'utf8'), '{"x":1}\n{"n":1}\n');
  assert.equal(r.결과.detail.deltaLines, 2);
  assert.equal(r.결과.detail.newLines, 1);
  assert.equal(r.결과.detail.synced, true);
  // origin이 서버 줄을 받아들이면 extra에서 걷는다(맞추기가 된 때만)
  fs.writeFileSync(ledger, '{"o":1}\n{"x":1}\n{"n":1}\n');
  const 그대로 = 장부합치기(ledger, path.join(p.data, 'post-perf', 'extra.jsonl'));
  assert.equal(그대로.pruned, 0, 'synced가 아니면 걷지 않는다');
  assert.equal(fs.readFileSync(path.join(p.data, 'post-perf', 'extra.jsonl'), 'utf8'), '{"x":1}\n{"n":1}\n');
  const m = 장부합치기(ledger, path.join(p.data, 'post-perf', 'extra.jsonl'), { synced: true });
  assert.equal(m.extra, 0);
  assert.equal(fs.readFileSync(path.join(p.data, 'post-perf', 'extra.jsonl'), 'utf8'), '');
  assert.equal(fs.existsSync(path.join(p.state, 'repo.lock')), false, '리포 잠금을 놓는다');
});

test('실행 media-gc: 설정을 만들거나 "지우기": false로 고정하고 미리 보기만 돌린다', async (t) => {
  const { 실행, 미디어설정맞추기, 미디어설정기본 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'gc');
  const cfg = path.join(p.data, 'media-gc', 'config.json');
  write(cfg, JSON.stringify({ projectNumber: '123456789', tokenCommand: ['a', 'b'], 지우기: true }));
  assert.deepEqual(미디어설정맞추기(cfg), { projectNumber: '123456789', tokenCommand: ['a', 'b'], 지우기: false });
  fs.rmSync(cfg);
  const run = async (cmd, args) => { assert.ok(!args.includes('--실행'), '지우기 실행은 붙이지 않는다'); return { code: 0, out: JSON.stringify({ status: 'preview', eligible: 0 }), err: '' }; };
  // 12-22부터 일시정지라 그냥 부르면 돌지도 적지도 않고 끝 코드 3이다. --강제로는 돈다.
  const 쉼 = await 실행('media-gc', {}, { ...deps, run: async () => assert.fail('일시정지한 작업을 돌렸다'), now: () => Date.now() });
  assert.deepEqual([쉼.끝코드, 쉼.결과.code, fs.existsSync(cfg)], [3, 'PAUSED', false]);
  const r = await 실행('media-gc', { force: true }, { ...deps, run, now: () => Date.now() });
  assert.equal(r.결과.status, 'ok');
  assert.deepEqual(JSON.parse(fs.readFileSync(cfg, 'utf8')), { ...미디어설정기본, tokenCommand: [...미디어설정기본.tokenCommand] });
  // 토큰 명령은 서버 자동화의 Node로 돈다(수집 서버 /opt/synk-collect와 무관, GA11)
  assert.deepEqual(JSON.parse(fs.readFileSync(cfg, 'utf8')).tokenCommand, ['/opt/synk-ops/bin/node', '/opt/synk-ops/app/tools/서버자동화/bin/gcs토큰.mjs']);
  assert.ok(!JSON.stringify(미디어설정기본).includes('synk-collect'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.exports, 'media-gc', 'latest.json'), 'utf8')).status, 'preview');
});

test('실행 contest-elig · contest-map: 수집 서버 보고서를 합치고 agy 단일 계정 · 내보내기 자리로 부른다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 경로 } = await imp('tools/서버자동화/lib/공통.mjs');
  const { d, env, deps } = await 환경(t, 'ce');
  const collect = path.join(d, 'collect-exports-contest');
  write(path.join(collect, 'report-20261204-0900-server-grok.json'), JSON.stringify({ items: [] }));
  const p = 경로({ ...env, SYNK_OPS_COLLECT_CONTEST: collect });
  write(path.join(p.contest, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {} }));
  const run = async (cmd, args, opts) => {
    if (path.basename(args[0]) === '공모자격.js') {
      assert.equal(opts.env.SYNK_AGY_SINGLE_ACCOUNT, '1');
      assert.equal(opts.env.SYNK_AGY_BIN, '/opt/synk-argon-77yuhbs/bin/agy');
      assert.ok(opts.env.SYNK_AGY_SETTINGS.endsWith(path.join('.gemini', 'antigravity-cli', 'settings.json')));
      assert.deepEqual(args.slice(1), ['--보관함', p.contest, '--분', '35']);
    }
    if (path.basename(args[0]) === '공모지도.js') write(args[args.indexOf('--출력') + 1], '<html></html>');
    return { code: 0, out: '', err: '' };
  };
  const r = await 실행('contest-elig', {}, { ...deps, p, run });
  assert.equal(r.결과.status, 'ok');
  assert.equal(r.결과.detail.reports.받음, 1);
  assert.equal(fs.existsSync(path.join(p.exports, 'contest', '자격판정.json')), false, '자격 확인(synk-argon-ultra)은 exports에 직접 쓰지 않는다(GA1)');
  const map = await 실행('contest-map', {}, { ...deps, p, run });
  assert.equal(map.결과.detail.reports.이미있음, 1);
  assert.equal(map.결과.detail.exported, true, 'contest-map(synk-ops)이 자격판정을 내보낸다');
  assert.ok(fs.existsSync(path.join(p.exports, 'contest', '자격판정.json')));
  assert.ok(fs.existsSync(path.join(p.exports, 'contest', '공모지도.html')));
  if (process.platform !== 'win32') {
    for (const f of ['자격판정.json', '공모지도.html']) assert.equal(fs.statSync(path.join(p.exports, 'contest', f)).mode & 0o777, 0o640, `${f}는 0640`);
  }
  fs.rmSync(path.join(p.exports, 'contest', '자격판정.json'));
  assert.equal((await 실행('contest-alert', {}, { ...deps, p, run })).결과.detail.exported, true, 'contest-alert도 베낀다');
});

test('실행 contest-alert: PC의 신청 장부로 맞춘 뒤 알리고, 알린 기록은 PC에, 신청할 수 없는 공고는 수집 서버 화면에 넘긴다(12-25)', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 경로 } = await imp('tools/서버자동화/lib/공통.mjs');
  const { d, env, deps } = await 환경(t, 'ca');
  const p = 경로({ ...env, SYNK_OPS_COLLECT_CONTEST: path.join(d, 'none') });
  const 본 = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const 판정 = (title, 더) => ({ title, status: '안 됨', reason: '신청자가 사는 곳이 달라 낼 수 없다', by: '카본', checkedAt: '2026-12-25T00:00:00Z', ...더 });
  write(path.join(p.contest, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {
    학생공모전: 판정('학생 공모전', { quote: '대학생만 낼 수 있습니다' }), 구절없는공모전: 판정('구절 없는 공모전'), 되는공모전: 판정('되는 공모전', { status: '됨', quote: '누구나' }),
    직접뺀공모전: 판정('직접 뺀 공모전', { by: '수동' }), 되살린공모전: 판정('되살린 공모전', { by: '수동', status: '됨' }), '제3회되살린공모전본선': 판정('제3회 되살린 공모전 본선', { quote: '학생만' }),
  } }));
  const 장부자리 = write(path.join(p.contest, '신청현황.json'), JSON.stringify({ items: [{ id: 'a', stage: '준비 중' }] }));
  const 서버알림 = { 알린단계: '2시간', 알린때: '2026-12-25T06:00:00.000Z' }, 앞마감알림 = { 알린단계: '2시간', 알린단계마감: '2026-12-24T09:00:00.000Z', 알린때: '2026-12-24T07:00:00.000Z' };
  write(path.join(p.contest, '멈춤감시.json'), JSON.stringify({ schema: 'synk-contest-stall-v1', sessions: { '급한공고:x': { 알린단계: '3일' }, 급한공고통: { 아침: '2026-12-25' }, local_1: { 깨운때: 'x' }, '접수:e': 서버알림, '접수:g': 앞마감알림 } }));
  const ledger = { items: [{ id: 'a', stage: '결과 기다림' }, { id: 'b', stage: '준비 중' }] };
  const 대신알림 = { 알린단계: '6시간', 알린단계마감: '2026-12-25T08:00:00.000Z', 알린때: '2026-12-25T02:00:00.000Z' };
  const body = JSON.stringify({ schema: 'synk-contest-ledger/v1', ledger, 접수: { b: { 준비끝: '2026-12-25T01:00:00.000Z' }, c: { 준비끝: '모름' }, d: 대신알림, e: 대신알림, g: 대신알림 },
    수동: { 피시에서뺀공모전: 판정('피시에서 뺀 공모전', { by: '수동' }) } });
  const 받은자리 = write(path.join(p.inboxPc, '신청현황.json'), body);
  let 코드 = 0, 알릴때장부 = null;
  const run = async () => { 알릴때장부 = 본(장부자리); return { code: 코드, out: '', err: '' }; };
  const 돌림 = async () => (await 실행('contest-alert', {}, { ...deps, p, run })).결과;
  assert.equal((await 돌림()).status, 'ok');
  assert.deepEqual(알릴때장부, ledger, '알리기 전에 새 장부로 맞춘다');
  const 넘긴자리 = path.join(p.exports, 'contest', '멈춤감시.json');
  const 넘긴 = 본(넘긴자리);
  assert.deepEqual([넘긴.schema, 넘긴.ledger], ['synk-contest-alerted/v1', crypto.createHash('sha256').update(body).digest('hex')]);
  assert.ok(Number.isFinite(Date.parse(넘긴.at)));
  assert.deepEqual(넘긴.sessions, { '급한공고:x': { 알린단계: '3일' }, 급한공고통: { 아침: '2026-12-25' }, '접수:e': 서버알림, '접수:g': 대신알림, '접수:b': { 준비끝: '2026-12-25T01:00:00.000Z' }, '접수:d': 대신알림 },
    'PC가 대신 알린 단계는 서버의 것보다 나중일 때만 얹고(마감이 늘었으면 새 마감의 단계다), 세션 기록과 시각이 아닌 준비 끝은 넘기지 않는다');
  const 못냄자리 = path.join(p.contestShare, '자격안됨.json');
  assert.deepEqual(본(못냄자리).items.map((x) => [x.title, x.quote || null, x.manual === true]), [['학생 공모전', '대학생만 낼 수 있습니다', false], ['제3회 되살린 공모전 본선', '학생만', false], ['피시에서 뺀 공모전', null, true]],
    'PC가 보낸 수동 판정이 있으면 서버에 남아 있던 옛 수동 줄은 쓰지 않는다');
  assert.equal(require('../tools/lib/contest-eligibility.cjs').판정읽기(p.contest).items.피시에서뺀공모전.by, '수동', '사람이 PC에서 뺀 공고는 서버의 알림도 따른다');
  assert.doesNotMatch(fs.readFileSync(못냄자리, 'utf8'), /사는 곳/, '신청자 조건이 드러나는 까닭 글은 싣지 않는다');
  if (process.platform !== 'win32') for (const f of [넘긴자리, 못냄자리]) assert.equal(fs.statSync(f).mode & 0o777, 0o640);
  // 다 보내지 못한 회차는 기록의 시각을 새로 적지 않아, 이어지면 PC가 맡는다. 일부는 나갔을 수 있어 알린 단계는 넘긴다
  코드 = 1;
  write(path.join(p.contest, '멈춤감시.json'), JSON.stringify({ sessions: { '접수:f': { 알린단계: '24시간' } } }));
  assert.equal((await 돌림()).status, 'failed');
  assert.deepEqual([본(넘긴자리).at, 본(넘긴자리).sessions['접수:f']], [넘긴.at, { 알린단계: '24시간' }]);
  fs.rmSync(넘긴자리);
  assert.equal((await 돌림()).status, 'failed');
  assert.equal(fs.existsSync(넘긴자리), false);
  // 받은 장부가 없거나 꼴이 틀리면 앞 장부로 알린다. 꼴이 틀린 것은 회차를 실패로 남겨 모르고 지나지 않게 한다
  코드 = 0;
  for (const [글, 끝] of [[null, 'ok'], ['{', 'failed'], ['', 'failed'], [JSON.stringify({ schema: 'synk-contest-ledger/v1', ledger: { items: [] } }), 'failed']]) {
    if (글 === null) fs.rmSync(받은자리); else write(받은자리, 글);
    assert.equal((await 돌림()).status, 끝, String(글));
    assert.deepEqual([알릴때장부, 본(넘긴자리).ledger], [ledger, null]);
  }
  // 받은 자리를 읽지 못하면 알림은 보내되 회차를 실패로 남긴다
  fs.rmSync(받은자리);
  fs.mkdirSync(받은자리);
  const 막힘 = await 돌림();
  assert.equal(막힘.status, 'failed');
  assert.match(막힘.error, /신청 장부를 맞추지 못했다/);
  assert.ok(fs.existsSync(넘긴자리));
});

test('gcs토큰: 메타데이터 헤더로 받고, 실패하면 토큰 없이 던진다', async () => {
  const { 토큰받기, 주소 } = await imp('tools/서버자동화/bin/gcs토큰.mjs');
  const seen = [];
  const ok = await 토큰받기({ fetchFn: async (u, o) => { seen.push([u, o.headers['Metadata-Flavor']]); return { ok: true, json: async () => ({ access_token: 'ya29.TOKEN', expires_in: 3599 }) }; } });
  assert.equal(ok, 'ya29.TOKEN');
  assert.deepEqual(seen, [[주소, 'Google']]);
  await assert.rejects(() => 토큰받기({ fetchFn: async () => ({ ok: false, status: 404 }) }), /METADATA_HTTP_404/);
  await assert.rejects(() => 토큰받기({ fetchFn: async () => ({ ok: true, json: async () => ({}) }) }), /METADATA_NO_TOKEN/);
});

// ---------- 4. 스냅샷 받기 ----------

function gitBash() {
  if (process.platform !== 'win32') return 'bash';
  for (const p of ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe']) if (fs.existsSync(p)) return p;
  return null;
}

test('스냅샷받기.sh: 꼴이 맞는 JSON만 inbox에 원자적으로 두고, 틀리거나 비밀 칸이 있거나 20MB를 넘으면 거절한다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const { 스냅샷검사 } = await imp('tools/서버자동화/lib/스냅샷.mjs');
  const d = tmp(t, 'ingest');
  const inbox = path.join(d, 'inbox');
  fs.mkdirSync(inbox);
  const sh = path.join(OPS, 'bin', '스냅샷받기.sh');
  // Git Bash에는 flock이 없다 — 시험용 가짜(실행 권한을 준다, GA5). 리눅스에서는 진짜 flock을 쓴다.
  const bin = path.join(d, 'bin');
  if (process.platform === 'win32') 실행파일(path.join(bin, 'flock'), '#!/bin/sh\nexit 0\n');
  const go = (input, env = {}) => spawnSync(gitBash(), [sh], { input, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, SYNK_OPS_INBOX: inbox.replace(/\\/g, '/'), SYNK_OPS_NODE: process.execPath.replace(/\\/g, '/'), ...env }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const good = { checkedAt: new Date().toISOString(), instanceId: '1', appRunning: true, channels: [{ id: 'c', platform: 'youtube' }], entries: [{ id: 'e', channelId: 'c', checkpoints: [] }], posts: [{ id: 'p', channelId: 'c' }], snapshots: [['p', 1, 2, null, null, null, null, null]] };
  assert.equal(스냅샷검사(good), null);
  const ok = go(JSON.stringify(good));
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^OK size=\d+ OK checkedAtMs=\d+ channels=1/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(inbox, 'post-perf-snapshot.json'), 'utf8')), good);
  const before = fs.readFileSync(path.join(inbox, 'post-perf-snapshot.json'), 'utf8');
  for (const [input, code] of [
    ['{not json', 'SNAPSHOT_NOT_JSON'],
    [JSON.stringify({ ...good, entries: 'x' }), 'SNAPSHOT_ENTRIES'],
    [JSON.stringify({ ...good, checkedAt: 'yesterday' }), 'SNAPSHOT_CHECKED_AT'],
    [JSON.stringify({ ...good, channels: [{ id: 'c', platform: 'youtube', credentials: { token: 'x' } }] }), 'SNAPSHOT_SECRET_FIELD'],
    ['', 'SNAPSHOT_EMPTY'],
  ]) {
    const r = go(input);
    assert.equal(r.status, 3, `${code}: ${r.stderr}`);
    assert.match(r.stderr, new RegExp(code));
  }
  const big = go(Buffer.alloc(20 * 1024 * 1024 + 10, 0x20));
  assert.equal(big.status, 4);
  assert.match(big.stderr, /SNAPSHOT_TOO_LARGE/);
  assert.equal(fs.readFileSync(path.join(inbox, 'post-perf-snapshot.json'), 'utf8'), before, '거절한 입력은 기존 스냅샷을 건드리지 않는다');
  assert.deepEqual(fs.readdirSync(inbox).filter((n) => n !== '.post-perf.lock'), ['post-perf-snapshot.json'], '임시 파일을 남기지 않는다');
  // GA2: 늦게 끝난 옛 회차(checkedAt이 더 이름)는 지금 스냅샷을 덮지 않는다
  const 새 = { ...good, checkedAt: new Date(Date.parse(good.checkedAt) + 60_000).toISOString() };
  assert.equal(go(JSON.stringify(새)).status, 0);
  const 옛 = go(JSON.stringify({ ...good, checkedAt: new Date(Date.parse(good.checkedAt) - 60_000).toISOString() }));
  assert.equal(옛.status, 0, 옛.stderr);
  assert.match(옛.stdout, /^OK skipped=older/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(inbox, 'post-perf-snapshot.json'), 'utf8')).checkedAt, 새.checkedAt, '더 새 스냅샷이 남는다');
  assert.deepEqual(fs.readdirSync(inbox).filter((n) => n !== '.post-perf.lock'), ['post-perf-snapshot.json'], '건너뛴 임시 파일도 지운다');
  // GA4: 검사 명령을 실행하지 못하면(127) 꼴 틀림(3)이 아니라 실행 오류(1)
  const 노드없음 = go(JSON.stringify(새), { SYNK_OPS_NODE: '/nonexistent/node' });
  assert.equal(노드없음.status, 1, 노드없음.stderr);
  assert.match(노드없음.stderr, /CHECK_FAILED rc=127/);
  // 잠금과 순서 비교가 스크립트에 있다(리눅스 flock)
  const 글 = fs.readFileSync(sh, 'utf8');
  assert.match(글, /flock -w \d+ 8/);
  assert.match(글, /\[ "\$newMs" -lt "\$curMs" \]/);
});

test('주 노드 post-perf-export.py는 게시성과읽기.cjs와 같은 칸을 내고, 파이썬 문법이 맞다', (t) => {
  const 읽기 = require('../tools/lib/게시성과읽기.cjs');
  const 원본 = 읽기.파이썬({ days: 45, perChannel: 80 });
  const py = fs.readFileSync(path.join(OPS, 'primary', 'post-perf-export.py'), 'utf8');
  const 칸 = (s, q) => new Set([...s.matchAll(new RegExp(`${q}([A-Za-z_][A-Za-z0-9_]{1,40})${q}`, 'g'))].map((m) => m[1]));
  const 빠짐 = [...칸(원본, "'")].filter((k) => !칸(py, '"').has(k) && !['__main__'].includes(k));
  assert.deepEqual(빠짐, [], `post-perf-export.py에 없는 칸: ${빠짐.join(', ')}`);
  for (const p of 읽기.PLATFORMS) assert.ok(py.includes(`"${p}"`), p);
  assert.match(py, /mode=ro/);
  assert.match(py, /PRAGMA query_only=ON/);
  assert.match(py, /DAYS = 45\nPER = 80/);
  const python = ['python3', 'python'].find((x) => spawnSync(x, ['--version'], { encoding: 'utf8' }).status === 0);
  if (!python) { t.diagnostic('python 없음 — 문법 검사 건너뜀'); return; }
  const r = spawnSync(python, ['-I', '-c', 'import ast,sys; ast.parse(open(sys.argv[1],encoding="utf-8").read())', path.join(OPS, 'primary', 'post-perf-export.py')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

// ---------- 5. 설치 ----------

test('설치: collectFiles는 서버 몫만 고르고(PC 전용 · primary 뺌), buildBundle은 sha256 · 권한 · LF를 지킨다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const files = 설치.collectFiles();
  for (const must of ['tools/서버자동화/bin/실행.mjs', 'tools/서버자동화/bin/스냅샷받기.sh', 'tools/서버자동화/bin/gcs토큰.mjs', 'tools/서버자동화/lib/공통.mjs', 'tools/서버자동화/lib/작업.mjs', 'tools/서버자동화/목록.json', 'tools/서버자동화/systemd/synk-ops.slice']) {
    assert.ok(files.includes(must), must);
  }
  for (const f of files) {
    assert.ok(f.startsWith('tools/서버자동화/') || f === 'tools/lib/원장스풀공유.mjs', f);
    assert.ok(!f.startsWith('tools/서버자동화/primary/'), f);
    assert.ok(!설치.PC_ONLY.has(f.slice('tools/서버자동화/'.length)), `PC 전용: ${f}`);
  }
  const bundle = JSON.parse(설치.buildBundle(files, 설치.REPO, 'abc'));
  assert.equal(bundle.schema, 'synk-ops-bundle/v1');
  for (const f of bundle.files) {
    const buf = Buffer.from(f.b64, 'base64');
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), f.sha256);
    assert.equal(f.mode, f.path.endsWith('.sh') ? 0o755 : 0o644);
  }
  const d = tmp(t, 'crlf');
  write(path.join(d, 'tools', '서버자동화', 'bin', 'x.sh'), 'echo a\r\n');
  assert.throws(() => 설치.buildBundle(['tools/서버자동화/bin/x.sh'], d), /CRLF/);
  const steps = [];
  const sha = 설치.installSteps({ prep: (a) => steps.push(a[0]), upload: (buf, remote) => { assert.match(remote, /^\/tmp\/synk-ops-bundle-[a-f0-9]{12}\.json$/); steps.push('upload'); } }, { bundle: '{"x":1}', enable: true });
  assert.equal(sha, crypto.createHash('sha256').update('{"x":1}').digest('hex'));
  // 묶음만 먼저 올리고, 설치 전체는 서버 deploy 한 번(설치 잠금 안)으로 한다(GC3)
  assert.deepEqual(steps, ['upload', 'deploy']);
  const s = 설치.scriptWithVars('echo hi\n', { SYNK_PY_B64: Buffer.from('print(1)') }).toString();
  assert.equal(s, `SYNK_PY_B64='${Buffer.from('print(1)').toString('base64')}'\necho hi\n`);
  assert.throws(() => 설치.scriptWithVars('x', { 'BAD;rm': 'x' }), /변수 이름/);
});

test('설치 자격 묶음: 정한 파일만 이름 · 크기로 모으고 값은 목록에 싣지 않으며, 그록 보고서는 60일 안의 것만', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const home = tmp(t, 'home');
  const local = path.join(home, 'AppData', 'Local');
  write(path.join(local, 'hermes', '.env'), 'TELEGRAM_BOT_TOKEN=1:x\n');
  write(path.join(home, 'SYNK_보안', 'clarity_z67ez8kfp3.txt'), 'tok');
  const 지원 = path.join(home, 'Documents', 'SYNK-보관함', '지원사업');
  write(path.join(지원, '신청현황.json'), '{"items":[]}');
  write(path.join(지원, '통합목록.json'), '{"items":[]}');
  const 새 = write(path.join(지원, '그록공모전', 'report-new.json'), '{"items":[1]}');
  const 옛 = write(path.join(지원, '그록공모전', 'report-old.json'), '{"items":[2]}');
  const old = new Date(Date.now() - 70 * 86_400_000);
  fs.utimesSync(옛, old, old);
  write(path.join(home, '.synk', 'account-metrics', 'config.json'), '{"a":1}');
  const { payload, 목록 } = 설치.credsPayload({ home, local, shared: home, youtube: () => null, workspace: () => Buffer.from('{"email":"e","password":"SECRET-PW"}') });
  const j = JSON.parse(payload.toString());
  assert.equal(j.schema, 'synk-ops-creds/v1');
  assert.deepEqual(Object.keys(j.etc).sort(), ['clarity_z67ez8kfp3.txt', 'telegram.env', 'workspace.json']);
  const reports = Object.keys(j.contest).filter((k) => k.startsWith('그록공모전/'));
  assert.deepEqual(reports, [`그록공모전/report-${crypto.createHash('sha256').update(fs.readFileSync(새)).digest('hex')}.json`]);
  assert.ok(j.contest['통합목록.json']);
  assert.ok(j.metricsConfig);
  assert.equal(j.opensourceSeen, null);
  assert.ok(!JSON.stringify(목록).includes('SECRET-PW'));
  assert.deepEqual(목록.find(([n]) => n === 'google-site-visits.json'), ['google-site-visits.json', 0]);
});

test('systemd: 목록.json과 같은 단위 · UTC 시각(KST 주석과 9시간 차) · LoadCredential · 꺼짐 조건 · 격리 · LF', async () => {
  const 목록 = JSON.parse(fs.readFileSync(path.join(OPS, '목록.json'), 'utf8'));
  const 만들기 = await imp('tools/서버자동화/단위만들기.mjs');
  const files = 만들기.단위들();
  const dir = path.join(OPS, 'systemd');
  assert.deepEqual(fs.readdirSync(dir).sort(), Object.keys(files).sort());
  for (const [n, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir, n), 'utf8'), text, `단위만들기.mjs로 다시 만든다: ${n}`);
  const slice = fs.readFileSync(path.join(dir, 'synk-ops.slice'), 'utf8');
  assert.match(slice, /^MemoryHigh=2G$/m);
  assert.match(slice, /^MemoryMax=3G$/m);
  assert.equal(목록.units.length, 17);
  assert.equal(Object.keys(files).length, 34);
  assert.deepEqual(목록.units.filter((u) => u.paused).map((u) => u.id), ['media-gc']);
  const 기대 = {
    'account-metrics': ['00:20', '12:20'], analytics: ['00,03,06,09,12,15,18,21:15'], 'post-perf': ['00,03,06,09,12,15,18,21:34'], 'media-gc': ['02:20'],
    'path-diff': ['18:20', '06:20'], 'path-expiry': ['01:40'], 'contest-alert': ['*:05', '*:35'], 'contest-elig': ['21:15', '03:10', '08:10', '13:10'],
    'contest-map': ['00:30', '06:30', '12:00'], 'contest-map-upload': ['00:35', '06:35', '12:05'],
    'opensource-collect': ['22:35', '05:05', '10:05'], 'opensource-upload': ['23:30', '00:00', '06:05', '11:05'], health: ['00:05'],
    'demand-scan': ['08:40'], 'tool-trends': ['22:10'], 'site-visits-ai': ['Sun *-*-* 19:15'], 'channel-followers': ['01:34'],
  };
  for (const u of 목록.units) {
    const svc = fs.readFileSync(path.join(dir, `${u.unit}.service`), 'utf8');
    if (u.paused) assert.ok(!fs.existsSync(path.join(dir, `${u.unit}.timer`)), `${u.id} 일시정지에는 타이머가 없다`);
    const tim = u.paused ? 만들기.타이머글(u, 목록.jobs[u.job].title) : fs.readFileSync(path.join(dir, `${u.unit}.timer`), 'utf8');
    assert.deepEqual(u.calendarUtc.map((c) => c.replace(/^\*-\*-\* /, '').replace(/:00$/, '')), 기대[u.id], u.id);
    assert.deepEqual([...tim.matchAll(/^OnCalendar=(.+)$/gm)].map((m) => m[1]), u.calendarUtc.map((c) => `${c} UTC`), u.id);
    // KST 주석의 시각은 UTC + 9시간이다(고정 시각인 단위)
    const kst = [...u.kst.matchAll(/(\d{2}):(\d{2})/g)].map((m) => `${m[1]}:${m[2]}`);
    if (kst.length && !/매/.test(u.kst)) {
      const fromUtc = u.calendarUtc.map((c) => { const m = /(\d{2}):(\d{2}):00$/.exec(c); return `${String((+m[1] + 9) % 24).padStart(2, '0')}:${m[2]}`; });
      assert.deepEqual(fromUtc.sort(), kst.sort(), `${u.id} KST ${u.kst}`);
    }
    assert.match(tim, new RegExp(`^Unit=${u.unit}\\.service$`, 'm'));
    assert.match(tim, /^# .*KST/m);
    assert.match(svc, new RegExp(`^User=${u.user}$`, 'm'));
    const groups = ['post-perf', 'contest-elig'].includes(u.id) ? 'synk-ops-shared synk-auto-spool' : 'synk-ops-shared';
    assert.deepEqual(svc.match(/^SupplementaryGroups=.*$/gm), ['SupplementaryGroups=' + groups]);
    if (['post-perf', 'contest-elig'].includes(u.id)) {
      const hidden = svc.split('\n').filter(line => line.startsWith('InaccessiblePaths='))
        .flatMap(line => line.slice('InaccessiblePaths='.length).split(' '));
      for (const other of ['agent', 'mail', 'collect', u.id === 'post-perf' ? 'argon' : 'ops']) {
        assert.ok(hidden.includes('-/srv/synk-auto/data/ledger-spool-' + other), u.id + ' 격리 ' + other);
      }
    }
    assert.match(svc, /^ConditionPathExists=!\/etc\/synk-ops\/off$/m);
    assert.match(svc, /^ConditionPathExists=!\/etc\/synk-ops\/off\.install$/m);
    for (const k of ['Slice=synk-ops.slice', 'NoNewPrivileges=yes', 'PrivateTmp=yes', 'ProtectSystem=strict', 'CapabilityBoundingSet=']) assert.match(svc, new RegExp(`^${k.replace('.', '\\.')}$`, 'm'), `${u.id} ${k}`);
    assert.match(svc, /^ReadWritePaths=\/srv\/synk-ops\/state/m);
    assert.doesNotMatch(svc, /LoadCredentialDirectory/, 'systemd에 없는 칸');
    assert.deepEqual([...svc.matchAll(/^MemoryMax=(.+)$/gm)].map((m) => m[1]), { 'demand-scan': ['1G'], 'tool-trends': ['512M'], 'site-visits-ai': ['768M'] }[u.id] || [], `${u.id} MemoryMax`);
    // 비밀 파일은 /etc/synk-ops/secrets/에서만 넘긴다(GA2)
    assert.deepEqual([...svc.matchAll(/^LoadCredential=([^:]+):\/etc\/synk-ops\/secrets\/(.+)$/gm)].map((m) => { assert.equal(m[1], m[2]); return m[1]; }), u.credentials, u.id);
    assert.equal([...svc.matchAll(/^LoadCredential=/gm)].length, u.credentials.length, `${u.id}: secrets 밖 LoadCredential 없음`);
    assert.match(svc, u.user === 'synk-argon-ultra' ? /^UMask=0007$/m : /^UMask=0027$/m, `${u.id} UMask`);
    const exec = /^ExecStart=\/opt\/synk-ops\/bin\/node \/opt\/synk-ops\/app\/tools\/서버자동화\/bin\/실행\.mjs (.+)$/m.exec(svc);
    assert.ok(exec, u.id);
    assert.equal(exec[1], [u.job, ...(u.mode ? ['--모드', u.mode] : [])].join(' '));
    if (u.user === 'synk-argon-ultra') {
      // AI 재기만 구글 읽기 열쇠와 무료 크레딧 키 묶음을 받는다
      assert.deepEqual(u.credentials, u.id === 'site-visits-ai' ? ['google-site-visits.json', 'claude-keys.json'] : [], 'AI 사용자에게는 자격을 넘기지 않는다');
      // off · off.install은 읽어야 하므로 비밀 칸만 막는다(GA2)
      assert.match(svc, /^InaccessiblePaths=-\/etc\/synk-ops\/secrets$/m);
      assert.doesNotMatch(svc, /^InaccessiblePaths=-\/etc\/synk-ops$/m);
      // 리포 · 내보내기에 쓰지 못한다(GB5 · GA1)
      const rw = [...svc.matchAll(/^ReadWritePaths=(.+)$/gm)].map((m) => m[1]).join(' ');
      assert.ok(!rw.includes('/srv/synk-ops/repo'), `${u.id}: repo 쓰기 금지`);
      assert.ok(!rw.includes('/srv/synk-ops/exports'), `${u.id}: exports 쓰기 금지`);
    }
  }
  assert.deepEqual(목록.units.filter((u) => u.user === 'synk-argon-ultra').map((u) => u.id).sort(), ['contest-elig', 'opensource-collect', 'site-visits-ai']);
  // 서버가 읽는 파일은 모두 LF
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(OPS).filter((x) => /\.(sh|py|service|timer|slice|mjs|cjs|json)$/.test(x))) assert.ok(!fs.readFileSync(f).includes(13), `CRLF: ${path.relative(REPO, f)}`);
  assert.match(fs.readFileSync(path.join(REPO, '.gitattributes'), 'utf8'), /^tools\/서버자동화\/\*\* text eol=lf$/m);
  // 주 노드 타이머: KST 매 3시간 :30 = UTC 00,03,…,21:30
  assert.match(fs.readFileSync(path.join(OPS, 'primary', 'synk-ops-post-perf-export.timer'), 'utf8'), /^OnCalendar=\*-\*-\* 00,03,06,09,12,15,18,21:30:00 UTC$/m);
});

test('서버준비.sh · 주노드준비.sh: bash 문법이 맞고, 수집 서버 경로를 건드리지 않는다', { skip: !gitBash() && 'bash 없음' }, () => {
  for (const f of ['서버준비.sh', 'primary/주노드준비.sh', 'bin/스냅샷받기.sh']) {
    const r = spawnSync(gitBash(), ['-n', path.join(OPS, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${f}: ${r.stderr}`);
  }
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.ok(!/\/srv\/synk-collect|\/etc\/synk-collect|synk-collect-lane/.test(prep), '수집 서버 자리를 쓰지 않는다');
  assert.match(prep, /from="%s",command="%s",restrict,no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty/);
  assert.match(prep, /PRIMARY_IP=10\.77\.0\.2/);
});

test('실행 contest-elig: 끝 코드 0이어도 로그인 중단 · 한 건도 못 물은 한도 중단은 실패로 남긴다(12-08 GA6)', async (t) => {
  const { 실행, 자격요약 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 경로 } = await imp('tools/서버자동화/lib/공통.mjs');
  const { d, env, deps } = await 환경(t, 'cs');
  const collect = path.join(d, 'collect-exports-contest');
  fs.mkdirSync(collect, { recursive: true });
  const p = 경로({ ...env, SYNK_OPS_COLLECT_CONTEST: collect });
  write(path.join(p.contest, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {} }));
  const 돌려 = async (요약) => {
    const out = `시작\n${JSON.stringify(요약)}\n판정: 안 됨 0 · 확인 필요 2 · 됨 0. 지도는 node tools/공모지도.js로 다시 만든다.\n`;
    const r = await 실행('contest-elig', {}, { ...deps, p, run: async () => ({ code: 0, out, err: '' }) });
    return r;
  };
  const 로그인 = await 돌려({ due: 5, checked: 4, asked: 0, stopped: 'login' });
  assert.equal(로그인.결과.status, 'failed');
  assert.equal(로그인.끝코드, 1);
  assert.match(로그인.결과.error, /카본 로그인 오류로 중단\(stopped: login\)/);
  const 한도0 = await 돌려({ due: 5, checked: 4, asked: 0, stopped: 'quota' });
  assert.equal(한도0.결과.status, 'failed');
  assert.match(한도0.결과.error, /카본 한도 오류로 한 건도 확인하지 못함\(stopped: quota\)/);
  const 한도2 = await 돌려({ due: 5, checked: 4, asked: 2, stopped: 'quota' });
  assert.equal(한도2.결과.status, 'ok', '일부라도 물었으면 성공으로 둔다');
  assert.deepEqual(한도2.결과.detail.elig, { due: 5, checked: 4, asked: 2, stopped: 'quota' });
  assert.equal((await 돌려({ due: 0, checked: 0, asked: 0, stopped: 'quota' })).결과.status, 'ok', '할 공고가 없으면 실패가 아니다');
  assert.deepEqual(자격요약('{"due":1}\n{"due":3,"asked":1}\n{깨짐}\n'), { due: 3, asked: 1 }, '마지막 요약 줄을 읽고 깨진 줄은 건너뛴다');
  assert.equal(자격요약(''), null);
});

test('받기: 서버의 카본 실패(확인 필요 · retry)는 시각이 더 새것이어도 PC의 확정 판정(됨 · 안 됨)을 덮지 않는다(12-08 GA1)', () => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const 로컬 = { schema: 'synk-contest-eligibility-v1', items: {
    a: { status: '안 됨', by: '카본', checkedAt: '2026-11-30T00:00:00Z' },
    b: { status: '됨', by: '카본', checkedAt: '2026-11-30T00:00:00Z' },
    c: { status: '확인 필요', by: '카본', checkedAt: '2026-11-30T00:00:00Z' },
    e: { status: '됨', by: '카본', checkedAt: '2026-11-30T00:00:00Z' },
  } };
  const 실패 = { status: '확인 필요', by: '카본', retry: true, reason: '카본 확인 실패: agy가 빈 답을 냈다', checkedAt: '2026-12-01T00:00:00Z' };
  const 서버 = { schema: 'synk-contest-eligibility-v1', items: {
    a: 실패, b: 실패, c: 실패, d: 실패,
    e: { status: '안 됨', by: '카본', checkedAt: '2026-12-01T00:00:00Z' },
  } };
  const r = 받기.자격합치기(로컬, 서버);
  assert.equal(r.값.items.a.status, '안 됨');
  assert.equal(r.값.items.b.status, '됨');
  assert.equal(r.값.items.c.retry, true, '로컬도 확인 필요면 서버 기록으로 갱신');
  assert.equal(r.값.items.d.retry, true, '로컬에 없으면 서버 기록을 넣는다');
  assert.equal(r.값.items.e.status, '안 됨', '서버의 새 확정 판정은 그대로 받는다');
  assert.equal(r.바뀜, 3);
});

// ---------- 6. PC 받기 ----------

test('받기: 자격판정은 by 수동을 늘 지키고 그 밖은 checkedAt이 새것, 요약은 서버가 더 새로울 때만, JSONL은 겹치지 않게', () => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const 로컬 = { schema: 'synk-contest-eligibility-v1', items: {
    a: { status: '안 됨', by: '수동', checkedAt: '2026-11-01T00:00:00Z' },
    b: { status: '됨', by: '카본', checkedAt: '2026-12-01T00:00:00Z' },
    c: { status: '됨', by: '카본', checkedAt: '2026-12-03T00:00:00Z' },
    d: { status: '됨', by: '카본', checkedAt: '2026-12-01T00:00:00Z' },
  } };
  const 서버 = { schema: 'synk-contest-eligibility-v1', items: {
    a: { status: '됨', by: '카본', checkedAt: '2026-12-04T00:00:00Z' },
    b: { status: '안 됨', by: '카본', checkedAt: '2026-12-04T00:00:00Z' },
    c: { status: '안 됨', by: '카본', checkedAt: '2026-12-02T00:00:00Z' },
    e: { status: '확인 필요', by: '카본', checkedAt: '2026-12-04T00:00:00Z' },
    f: { status: '안 됨', by: '수동', checkedAt: '2026-12-04T00:00:00Z' },
  } };
  const r = 받기.자격합치기(로컬, 서버);
  assert.equal(r.값.items.f, undefined, 'PC에서 거둔 수동 판정이 서버에서 되돌아오지 않는다');
  assert.equal(r.값.items.a.by, '수동');
  assert.equal(r.값.items.a.status, '안 됨');
  assert.equal(r.값.items.b.status, '안 됨');
  assert.equal(r.값.items.c.status, '됨');
  assert.equal(r.값.items.d.status, '됨');
  assert.equal(r.값.items.e.status, '확인 필요');
  assert.equal(r.바뀜, 2);
  assert.equal(받기.자격합치기(로컬, { schema: 'x' }).꼴틀림, true);
  const s = (t) => Buffer.from(JSON.stringify({ 판: 1, 만든때: t }));
  assert.equal(받기.요약판정(s('2026-12-04T01:00:00Z'), s('2026-12-04T00:00:00Z')), '바꿈');
  assert.equal(받기.요약판정(s('2026-12-03T01:00:00Z'), s('2026-12-04T00:00:00Z')), '그대로');
  assert.equal(받기.요약판정(s('2026-12-03T01:00:00Z'), null), '바꿈');
  assert.equal(받기.요약판정(Buffer.from('{}'), null), '꼴틀림');
  assert.equal(받기.요약판정(Buffer.from(JSON.stringify({ generatedAt: '2026-12-05T00:00:00Z' })), s('2026-12-04T00:00:00Z')), '바꿈');
  assert.deepEqual(받기.줄합치기('{"a":1}\n{"b":1}\n', '{"b":1}\n{"c":1}\n'), { 글: '{"a":1}\n{"b":1}\n{"c":1}\n', 더함: 1 });
  assert.equal(받기.받을칸인가('path/2026-12-04/원문대조_0320.json'), true);
  assert.equal(받기.받을칸인가('path/2026-12-04/../../x'), false);
  assert.equal(받기.받을칸인가('media-gc/latest.json'), false);
});

test('받기: site-visits 요약은 서버 AI 칸이 측정 전이거나 오래되면 PC의 AI 칸(상태 됨)을 지킨다', (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'visits-ai');
  const 자리 = path.join(d, 'synk', 'site-visits', 'summary.json');
  const c = { 자리: { 방문요약: 자리, 건강요약: path.join(d, 'synk', 'sns-health', 'summary.json') } };
  const 로컬AI = { 상태: '됨', 회차날: '2026-12-01', 서비스: [{ 이름: 'Claude', 언급: 2 }], AI방문: 0 };
  const 서버 = (AI) => ({ 판: 1, 만든때: '2026-12-04T03:00:00Z', 방문: { 상태: '됨', 사람: 9, AI방문: 3 }, 검색: { 상태: '됨', 클릭: 5 }, AI });
  const 계획 = (v) => 받기.계획('site-visits/summary.json', { buf: Buffer.from(JSON.stringify(v)) }, c);

  // 케이스 3: 로컬 파일이 없으면 서버 요약을 그대로 쓴다.
  const 없음 = 서버({ 상태: '측정 전', AI방문: 3 });
  const p0 = 계획(없음);
  assert.equal(p0.할일, '바꿈');
  assert.deepEqual(JSON.parse(p0.글.toString('utf8')), 없음);

  // 케이스 1: 서버가 --건너뛰기 AI로 측정 전이면 방문 · 검색은 서버 값, AI는 PC 것을 지키고 AI방문만 갱신한다.
  write(자리, JSON.stringify({ 판: 1, 만든때: '2026-12-01T03:00:00Z', 방문: { 상태: '됨', 사람: 1, AI방문: 0 }, 검색: { 상태: '됨', 클릭: 1 }, AI: 로컬AI }));
  const p1 = 계획(서버({ 상태: '측정 전', AI방문: 3 }));
  assert.equal(p1.할일, '바꿈');
  const 합 = JSON.parse(p1.글.toString('utf8'));
  assert.equal(합.만든때, '2026-12-04T03:00:00Z');
  assert.equal(합.방문.사람, 9);
  assert.equal(합.검색.클릭, 5);
  assert.equal(합.AI.상태, '됨');
  assert.equal(합.AI.회차날, '2026-12-01');
  assert.deepEqual(합.AI.서비스, 로컬AI.서비스);
  assert.equal(합.AI.AI방문, 3);

  // 서버 AI가 됨이어도 PC 회차가 더 새로우면 PC 것을 지킨다.
  const p1b = JSON.parse(계획(서버({ 상태: '됨', 회차날: '2026-11-24', 서비스: [], AI방문: 3 })).글.toString('utf8'));
  assert.equal(p1b.AI.회차날, '2026-12-01');

  // 케이스 2: 서버에 더 새 AI 측정이 있으면 서버 AI를 그대로 쓴다.
  const 새것 = 서버({ 상태: '됨', 회차날: '2026-12-08', 서비스: [{ 이름: 'Claude', 언급: 4 }], AI방문: 3 });
  const p2 = 계획(새것);
  assert.equal(p2.할일, '바꿈');
  assert.deepEqual(JSON.parse(p2.글.toString('utf8')), 새것);
});

test('받기: 가짜 서버로 정한 자리에만 원자적으로 두고, 미리 보기는 쓰지 않는다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv');
  const 작업본 = path.join(d, 'repo');
  const 집 = path.join(d, 'home');
  const 로컬 = path.join(d, 'local');
  const files = {
    'site-visits/summary.json': JSON.stringify({ 판: 1, 만든때: '2026-12-04T03:00:00Z' }),
    'sns-health/summary.json': JSON.stringify({ 판: 1, 만든때: '2026-12-01T03:00:00Z' }),
    'reaction-report/z67ez8kfp3.jsonl': '{"d":1}\n{"d":2}\n',
    'path/2026-12-04/원문대조_0320.json': '{"판정":[]}',
    'contest/자격판정.json': JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { x: { status: '됨', by: '카본', checkedAt: '2026-12-04T00:00:00Z' } } }),
    'contest/공모지도.html': '<html>new</html>',
    'opensource/2026-12-05/보고.md': '# r',
    'media-gc/latest.json': '{}',
  };
  const 읽기 = (짐) => {
    if (짐.mode === 'list') return { present: true, entries: Object.entries(files).map(([rel, b]) => ({ rel, size: Buffer.byteLength(b), mtime: Date.parse('2026-12-04T05:00:00Z') })) };
    return { files: 짐.rels.map((rel) => { const b = Buffer.from(files[rel]); return { rel, size: b.length, mtime: Date.parse('2026-12-04T05:00:00Z'), sha256: crypto.createHash('sha256').update(b).digest('hex'), body: b.toString('base64') }; }) };
  };
  write(path.join(로컬, 'synk', 'sns-health', 'summary.json'), JSON.stringify({ 판: 1, 만든때: '2026-12-02T00:00:00Z' }));
  write(path.join(작업본, '.tmp', '반응리포트', '_clarity', 'z67ez8kfp3.jsonl'), '{"d":1}\n');
  write(path.join(집, 'Documents', 'SYNK-보관함', '지원사업', '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { m: { status: '안 됨', by: '수동', checkedAt: '2026-01-01T00:00:00Z' } } }));
  const 옵션 = { 작업본, 집, 로컬, 읽기, 지원사업: path.join(집, 'Documents', 'SYNK-보관함', '지원사업') };
  const 미리 = await 받기.받기({ ...옵션, 미리보기: true });
  assert.equal(미리.코드, 0);
  assert.equal(fs.existsSync(path.join(로컬, 'synk', 'site-visits', 'summary.json')), false, '미리 보기는 쓰지 않는다');
  const r = await 받기.받기(옵션);
  assert.equal(r.코드, 0, r.알림.join(' '));
  assert.equal(JSON.parse(fs.readFileSync(path.join(로컬, 'synk', 'site-visits', 'summary.json'), 'utf8')).만든때, '2026-12-04T03:00:00Z');
  assert.equal(JSON.parse(fs.readFileSync(path.join(로컬, 'synk', 'sns-health', 'summary.json'), 'utf8')).만든때, '2026-12-02T00:00:00Z', '더 오래된 서버 요약은 두지 않는다');
  assert.equal(fs.readFileSync(path.join(작업본, '.tmp', '반응리포트', '_clarity', 'z67ez8kfp3.jsonl'), 'utf8'), '{"d":1}\n{"d":2}\n');
  assert.ok(fs.existsSync(path.join(작업본, '.tmp', 'path자료', '2026-12-04', '원문대조_0320.json')));
  const 자격 = JSON.parse(fs.readFileSync(path.join(집, 'Documents', 'SYNK-보관함', '지원사업', '자격판정.json'), 'utf8'));
  assert.deepEqual(Object.keys(자격.items).sort(), ['m', 'x']);
  assert.equal(자격.items.m.by, '수동');
  assert.equal(fs.readFileSync(path.join(집, 'Documents', 'SYNK-보관함', '지원사업', '공모지도.html'), 'utf8'), '<html>new</html>');
  assert.ok(fs.existsSync(path.join(집, 'Documents', 'SYNK-보관함', '오픈소스조사', '2026-12-05', '보고.md')));
  assert.ok(!r.요약.바꿈.some((x) => x.rel.startsWith('media-gc')), '정한 칸 밖은 받지 않는다');
  const 다시 = await 받기.받기(옵션);
  assert.equal(다시.요약.바꿈.length, 0, '두 번째는 바꿀 것이 없다');
  assert.equal(fs.existsSync(path.join(작업본, '.tmp', '서버자동화', '받기.lock')), false);
});

// ---------- 7. GPT 백엔드 교차 검수(server-ops-24h-20261204) 회귀 ----------

test('GA3 잠금: 본문을 다 쓴 임시 파일을 링크로 걸고, 빈 잠금은 5초 유예, 죽은 잠금을 동시에 치워도 하나만 잡힌다', async (t) => {
  const { 잠그기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'lock-race');
  const f = path.join(d, 'x.lock');
  // 잡은 순간 본문이 이미 차 있다(빈 파일 틈 없음)
  const 풀기 = 잠그기(f);
  const v = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.equal(v.pid, process.pid);
  assert.ok(v.token && v.at);
  assert.deepEqual(fs.readdirSync(d), ['x.lock'], '임시 파일을 남기지 않는다');
  풀기();
  // 막 만든 빈 잠금(다른 프로세스가 본문을 쓰기 전)은 죽은 것으로 보지 않는다
  fs.writeFileSync(f, '');
  assert.equal(잠그기(f), null, '5초 안의 빈 잠금은 잡지 않는다');
  const old = new Date(Date.now() - 10_000);
  fs.utimesSync(f, old, old);
  const 다시 = 잠그기(f);
  assert.ok(다시, '5초 지난 빈 잠금은 치운다');
  다시();
  // 경합 재현: A와 B가 같은 죽은 잠금을 봤다. A가 판단한 뒤 · 옮기기 전에 B가 먼저 치우고 새로 잡는다.
  fs.writeFileSync(f, JSON.stringify({ pid: 2147483646, at: new Date().toISOString(), token: 'dead' }));
  let B = null;
  const A = 잠그기(f, { 사이: () => { B = 잠그기(f); } });
  assert.ok(B, 'B는 죽은 잠금을 치우고 잡았다');
  assert.equal(A, null, 'A는 B의 새 잠금을 치우지 않고 물러난다(동시에 둘이 잡지 않음)');
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).pid, process.pid);
  assert.ok(fs.readdirSync(d).every((n) => n === 'x.lock'), '옮긴 파일 · 임시 파일을 남기지 않는다');
  assert.equal(잠그기(f), null, 'B의 잠금은 살아 있다');
  B();
  assert.equal(fs.existsSync(f), false);
  // 여러 번 겹쳐 불러도 잡힌 것은 늘 하나
  fs.writeFileSync(f, JSON.stringify({ pid: 2147483646, at: new Date().toISOString(), token: 'dead' }));
  const held = [];
  const 안쪽 = () => { const r = 잠그기(f); if (r) held.push(r); };
  const 바깥 = 잠그기(f, { 사이: 안쪽 });
  if (바깥) held.push(바깥);
  assert.equal(held.length, 1);
  held[0]();
});

test('GA2 꺼짐: off · off.install을 읽다가 권한 오류가 나면 없음이 아니라 etc-unreadable이고, 실행은 돌지 않고 실패로 끝난다', async (t) => {
  const { 꺼짐, 경로 } = await imp('tools/서버자동화/lib/공통.mjs');
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const d = tmp(t, 'off-eacces');
  const p = 경로({ SYNK_OPS_ROOT: path.join(d, 'srv'), SYNK_OPS_ETC: path.join(d, 'etc') });
  assert.equal(p.secrets, path.join(d, 'etc', 'secrets'));
  assert.equal(꺼짐(p), null, 'ENOENT는 없음');
  const orig = fs.statSync;
  const m = t.mock.method(fs, 'statSync', function (file, ...rest) {
    if (String(file).startsWith(path.join(d, 'etc'))) { const e = new Error('EACCES: permission denied'); e.code = 'EACCES'; throw e; }
    return orig.call(fs, file, ...rest);
  });
  assert.equal(꺼짐(p), 'etc-unreadable');
  let ran = 0;
  const r = await 실행('contest-map', {}, { p, env: {}, run: async () => { ran += 1; return { code: 0, out: '', err: '' }; }, log: () => {} });
  m.mock.restore();
  assert.equal(r.끝코드, 1, 'fail-closed');
  assert.equal(r.결과.code, 'etc-unreadable');
  assert.equal(ran, 0);
  const src = fs.readFileSync(path.join(OPS, 'lib', '공통.mjs'), 'utf8');
  assert.ok(!/existsSync\(path\.join\(p\.etc/.test(src), '꺼짐은 existsSync를 쓰지 않는다');
});

test('GA9 가리기: 자식 출력은 전체를 먼저 가린 뒤 끝을 자른다(password= 경계에서 값이 새지 않는다)', async () => {
  const { 결과로, 자식기록글 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 가리기, 가린끝 } = await imp('tools/서버자동화/lib/공통.mjs');
  const V = 'SuperSecretValue123';
  const 꼬리 = (n) => `${'a'.repeat(2000)} password=${V} ${'b'.repeat(n - V.length - 1)}`;
  const err800 = 꼬리(800);
  // 옛 순서(자른 뒤 가리기)는 값이 샌다 — 시험 꼴이 경계를 정확히 맞췄는지 확인
  assert.ok(가리기(err800.slice(-800)).includes(V), '시험 꼴: 옛 순서는 값이 남는다');
  assert.ok(!가린끝(err800, 800).includes(V));
  const 글 = 자식기록글('tools/x.js', ['a'], { code: 1, out: 꼬리(1500), err: err800, timedOut: false });
  assert.ok(!글.includes(V), '서비스 기록에 값이 없다');
  const r = 결과로({ code: 1, out: 꼬리(400), err: 꼬리(300), timedOut: false });
  assert.ok(!r.error.includes(V), '상태 lastError에 값이 없다');
  assert.ok(!r.detail.tail.includes(V), '상태 detail.tail에 값이 없다');
  assert.ok(r.error.length <= 300);
});

test('GA4 · GA5 post-perf: 맞추기(fetch)가 실패하면 extra를 걷지 않고, 서버 줄은 시각 순서로 끼워 최신 PC 판정을 덮지 않는다', async (t) => {
  const { 실행, 장부합치기 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'pp-sync');
  const L = (at, verdict) => JSON.stringify({ at, kind: '판정', post: 'youtube:A', point: '24h', verdict });
  const 최신PC = L('2026-12-03T10:00:00.000Z', '좋음');
  const 옛서버 = L('2026-12-02T10:00:00.000Z', '나쁨');
  const ledger = write(path.join(p.repo, 'docs', '_ops', '게시성과.jsonl'), `${L('2026-12-01T00:00:00.000Z', '첫')}\n${최신PC}\n`);
  const extraFile = write(path.join(p.data, 'post-perf', 'extra.jsonl'), `${옛서버}\n`);
  const m = 장부합치기(ledger, extraFile, { synced: true });
  const 줄 = fs.readFileSync(ledger, 'utf8').trim().split('\n');
  assert.deepEqual(줄.map((l) => JSON.parse(l).verdict), ['첫', '나쁨', '좋음'], '옛 서버 판정은 최신 PC 판정 앞에 든다');
  assert.equal(m.extra, 1);
  // 게시성과.js처럼 (게시물, 시점)마다 마지막 줄을 고르면 최신 판정이 남는다
  const 마지막 = new Map(줄.map((l) => JSON.parse(l)).map((v) => [`${v.post}|${v.point}`, v]));
  assert.equal(마지막.get('youtube:A|24h').verdict, '좋음');
  // GA4: 지난 회차에 합친 줄이 작업 사본에 남은 채 fetch가 실패 → extra를 지우지 않는다
  const 서버만 = L('2026-12-04T00:00:00.000Z', '서버만');
  write(ledger, `${최신PC}\n${서버만}\n`);
  write(extraFile, `${서버만}\n`);
  const run = async () => ({ code: 0, out: '', err: '' });
  write(path.join(p.inbox, 'post-perf-snapshot.json'), JSON.stringify({ checkedAt: new Date(Date.parse('2026-12-04T00:30:00Z')).toISOString(), channels: [], entries: [], posts: [], snapshots: [] }));
  const r = await 실행('post-perf', {}, { ...deps, run, now: () => Date.parse('2026-12-04T00:34:00Z'), sync: () => ({ ok: true, warning: 'FETCH_FAILED', head: 'old' }) });
  assert.equal(r.결과.detail.synced, false);
  assert.equal(r.결과.detail.extraPruned, 0);
  assert.equal(fs.readFileSync(extraFile, 'utf8'), `${서버만}\n`, 'fetch가 실패하면 extra.jsonl을 버리지 않는다');
  // fetch · reset이 된 깨끗한 원격 장부에 그 줄이 있을 때만 걷는다
  write(ledger, `${최신PC}\n${서버만}\n`);
  const r2 = await 실행('post-perf', {}, { ...deps, run, now: () => Date.parse('2026-12-04T00:34:00Z'), sync: () => ({ ok: true, warning: null, head: 'new' }) });
  assert.equal(r2.결과.detail.extraPruned, 1);
  assert.equal(fs.readFileSync(extraFile, 'utf8'), '');
});

test('장부병합: 기존 순서는 그대로, 새 줄은 자기 시각 자리에, 같은 줄은 한 번만', () => {
  const { 시간순병합, 글병합, 줄시각 } = require('../tools/서버자동화/lib/장부병합.cjs');
  const L = (at, n) => JSON.stringify({ at, n });
  const 기존 = [L('2026-12-01T00:00:00Z', 1), L('2026-12-03T00:00:00Z', 3)];
  const r = 시간순병합(기존, [L('2026-12-04T00:00:00Z', 4), L('2026-12-02T00:00:00Z', 2), 기존[0], 'not json']);
  assert.deepEqual(r.줄.map((l) => (l === 'not json' ? 'x' : JSON.parse(l).n)), [1, 2, 3, 4, 'x']);
  assert.equal(r.더함, 3);
  assert.equal(줄시각(JSON.stringify({ checkedAt: '2026-12-01T00:00:00Z' })), Date.parse('2026-12-01T00:00:00Z'));
  assert.deepEqual(글병합('', ''), { 글: '', 더함: 0 });
  // 새 줄이 모두 더 늦으면 덧붙이기와 같다(PC 장부 차이가 작다)
  assert.equal(글병합(`${기존.join('\n')}\n`, L('2026-12-05T00:00:00Z', 5)).글, `${기존.join('\n')}\n${L('2026-12-05T00:00:00Z', 5)}\n`);
});

test('GA12 · GB10 단위만들기: --검사가 통과하고, 목록에 없는 synk-ops 파일이 남으면 실패 · --쓰기는 지운다', async (t) => {
  const r = spawnSync(process.execPath, [path.join(OPS, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const 만들기 = await imp('tools/서버자동화/단위만들기.mjs');
  const files = 만들기.단위들();
  const d = tmp(t, 'units');
  for (const [n, text] of Object.entries(files)) write(path.join(d, n), text);
  assert.deepEqual(만들기.잉여단위(files, d), []);
  write(path.join(d, 'synk-ops-old-job.timer'), '[Timer]\n');
  write(path.join(d, 'synk-ops-old-job.service'), '[Service]\n');
  write(path.join(d, 'README.txt'), 'x');
  assert.deepEqual(만들기.잉여단위(files, d), ['synk-ops-old-job.service', 'synk-ops-old-job.timer']);
  const src = fs.readFileSync(path.join(OPS, '단위만들기.mjs'), 'utf8');
  assert.match(src, /목록\.json에 없는 단위가 남아 있다/);
  assert.match(src, /fs\.rmSync\(path\.join\(OUT, n\)/);
  // 서버 쪽도 옛 단위를 끄고 지운다
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /remove_stale_units\(\) \{[\s\S]*?systemctl disable --now "\$name"[\s\S]*?rm -f -- "\$f"[\s\S]*?daemon-reload/);
  assert.match(prep, /install_units\(\) \{[\s\S]*?remove_stale_units "\$src"/);
});

function bashFn(file, names) {
  const text = fs.readFileSync(file, 'utf8');
  // 한 줄 함수(say · die · timers)를 먼저 찾는다 — 여러 줄 꼴이 다음 함수까지 삼키지 않게
  return names.map((n) => { const m = new RegExp(`^${n}\\(\\) \\{.*\\}$`, 'm').exec(text) || new RegExp(`^${n}\\(\\) \\{\\n[\\s\\S]*?^\\}`, 'm').exec(text); assert.ok(m, n); return m[0]; }).join('\n');
}
// bash의 PATH는 C: 같은 드라이브 글자의 쌍점을 구분자로 읽는다 — Git Bash 꼴(/c/...)로 바꾼다
const 셸경로 = (p) => (process.platform === 'win32' ? p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, c) => `/${c.toLowerCase()}`) : p);

test('GB1 · GB2 서버준비.sh: 타이머가 하나도 없어도 timers()는 0으로 끝나고, pause는 도는 서비스가 끝나기를 기다리며 시한을 넘기면 실패한다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'prep-fn');
  const units = path.join(d, 'units');
  fs.mkdirSync(units);
  const fns = bashFn(path.join(OPS, '서버준비.sh'), ['say', 'timers', 'wait_services']);
  const bin = path.join(d, 'bin');
  // 가짜 systemctl: 처음 두 번은 도는 서비스가 있고 그 뒤는 없다 / sleep은 바로 끝난다
  실행파일(path.join(bin, 'systemctl'), `#!/bin/sh\nn=$(cat "${셸경로(d)}/n" 2>/dev/null || echo 0); n=$((n+1)); echo $n > "${셸경로(d)}/n"\nif [ "$BUSY" = always ] || [ $n -le 2 ]; then echo "synk-ops-contest-elig.service loaded activating start SYNK ops contest-elig"; fi\n`);
  실행파일(path.join(bin, 'sleep'), '#!/bin/sh\nexit 0\n');
  const go = (body, env = {}) => spawnSync(gitBash(), ['-c', `set -euo pipefail\nPATH="${셸경로(bin)}:$PATH"\nUNITS="${셸경로(units)}"\n${fns}\n${body}`], { encoding: 'utf8', env: { ...process.env, ...env } });
  const empty = go('t=$(timers); echo "[$t]"; echo done');
  assert.equal(empty.status, 0, empty.stderr);
  assert.match(empty.stdout, /^\[\]\ndone/m);
  write(path.join(units, 'synk-ops-b.timer'), '');
  write(path.join(units, 'synk-ops-a.timer'), '');
  write(path.join(units, 'other.timer'), '');
  assert.equal(go('timers').stdout.trim(), 'synk-ops-a.timer\nsynk-ops-b.timer');
  const wait = go('wait_services 600 && echo FINISHED');
  assert.equal(wait.status, 0, wait.stderr);
  assert.match(wait.stdout, /FINISHED/);
  fs.rmSync(path.join(d, 'n'), { force: true });
  const late = go('wait_services 4 || echo TIMEOUT', { BUSY: 'always' });
  assert.match(late.stdout, /아직 도는 단위: synk-ops-contest-elig\.service/);
  assert.match(late.stdout, /TIMEOUT/);
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /pause_install\(\) \{[\s\S]*?wait_services "\$\{SYNK_OPS_PAUSE_WAIT:-600\}" \|\| die[^\n]*off\.install은 그대로/);
});

test('GA1 · GA2 · GA10 · GB3 · GB5 서버준비.sh: exports · repo · /etc 권한, secrets 격리, parse5 설치 검증, PC 커밋 대조', () => {
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  // GA1: exports는 synk-ops:synk-ops-export 2750, other 0, 받기 전용 synk-ops-pull만 그룹에(GA6 — 관리 사용자 synk는 뺀다)
  assert.match(prep, /^EXPORT_GROUP=synk-ops-export$/m);
  assert.match(prep, /usermod -p '\*' -s \/bin\/sh -G "\$EXPORT_GROUP" "\$PULL_USER"/);
  assert.match(prep, /gpasswd -d "\$PC_READER" "\$EXPORT_GROUP"/);
  for (const sub of ['', '/site-visits', '/sns-health', '/reaction-report', '/post-perf', '/media-gc', '/path', '/contest', '/opensource', '/demand-scan', '/site-visits-ai']) {
    assert.match(prep, new RegExp(`^d \\$ROOT/exports${sub} 2750 synk-ops \\$EXPORT_GROUP`, 'm'), `exports${sub}`);
  }
  for (const m of prep.matchAll(/^d \$ROOT\/exports\S* (\d{4}) /gm)) assert.equal(m[1].slice(-1), '0', `exports other 권한 없음: ${m[0]}`);
  // 3차 GB3: 경로 chmod(find -exec) 대신 fd 기반 fchmod
  assert.doesNotMatch(prep, /find "\$ROOT\/exports" -type [fd] -exec chmod/);
  assert.match(prep, /os\.fwalk\(sys\.argv\[1\], follow_symlinks=False\)/);
  assert.match(prep, /os\.fchmod\(fd, mode\)/);
  // GB5: repo는 2750(그룹 쓰기 없음)
  assert.match(prep, /^d \$ROOT\/repo 2750 synk-ops \$SHARED -$/m);
  // 12-25: PC 받기 열쇠는 신청 장부를 두는 inbox-pc에만 쓰고, 수집 서버 화면은 contest-share만 읽는다
  assert.match(prep, /^d \$ROOT\/inbox-pc 2750 \$PULL_USER synk-ops -$/m);
  assert.equal([...prep.matchAll(/^d \S+ \d{4} \$PULL_USER /gm)].length, 1);
  assert.match(prep, /^d \$ROOT\/contest-share 2750 synk-ops \$screen_group -$/m);
  assert.match(prep, /chmod -R g-w,g\+rX,o-rwx "\$repo"/);
  assert.doesNotMatch(prep, /core\.sharedRepository group/);
  // GA2: /etc/synk-ops 0750 root:공유 그룹, secrets 0700 root, 꺼짐 표시 0644 root:root
  assert.match(prep, /^d \$ETC 0750 root \$SHARED -$/m);
  assert.match(prep, /^d \$SECRETS 0700 root root -$/m);
  assert.match(prep, /chown root:root "\$ETC\/\$f"; chmod 0644 "\$ETC\/\$f"/);
  assert.match(prep, /secretsPlan\.push\(\{ label: "etc\/secrets\/" \+ name, file: path\.join\(secrets, name\)/);
  assert.match(prep, /\[ -s "\$SECRETS\/\$n" \]/);
  // GA10: node_modules(parse5)를 root 0755/0644로 두고 같은 Node로 실제로 불러 본다
  assert.match(prep, /check_parse5\(\) \{ "\$OPT\/bin\/node" -e "import\('\$1\/parse5\/dist\/index\.js'\)\.then\(m => \{ if \(!m\.parse\) process\.exit\(1\); \}/);
  // GC11: 새 의존성은 교체 전에 임시 자리에서 먼저 불러 보고, 통과했을 때만 기존 것과 바꾼다
  assert.match(prep, /check_parse5 "\$new" \|\| \{[^\n]*die[^\n]*\n\s*\[ -e "\$nm" \] && mv -T "\$nm" "\$nm\.old"\n\s*mv -T "\$new" "\$nm"/);
  assert.match(prep, /^ROOT=\/srv\/synk-ops$/m);
  assert.match(prep, /^OPT=\/opt\/synk-ops$/m);
  assert.match(prep, /find "\$new" -type d -exec chmod 0755[\s\S]*?find "\$new" -type f -exec chmod 0644/);
  assert.match(prep, /chown -R root:root "\$new"/);
  // GB3: PC 커밋이 origin/master에 없으면 REPO_BEHIND_LOCAL로 멈춘다(ignore-remote만 경고)
  assert.match(prep, /merge-base --is-ancestor "\$commit" HEAD/);
  assert.match(prep, /die "REPO_BEHIND_LOCAL: 먼저 origin\/master에 push한 뒤 --실행하세요/);
  assert.match(prep, /\[ "\$ignore" = ignore-remote \]/);
  assert.match(prep, /init-repo\)\s+install_lock; init_repo "\$\{1:-\}" "\$\{2:-\}"/);
  assert.match(prep, /deploy_all\(\) \{[\s\S]*?init_repo "\$commit" "\$ignore"/);
  // run-now는 실패 코드를 돌려준다
  assert.match(prep, /run_now\(\) \{[\s\S]*?return "\$rc"\n\}/);
});

test('GB3 서버준비.sh check_commit: 가짜 git으로 push 전 커밋은 REPO_BEHIND_LOCAL로 멈추고, ignore-remote면 경고 뒤 잇는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'commit');
  const fns = bashFn(path.join(OPS, '서버준비.sh'), ['say', 'die', 'check_commit']);
  const bin = path.join(d, 'bin');
  // 가짜 git: HAS=1이면 커밋이 있고 조상이다
  실행파일(path.join(bin, 'fakegit'), '#!/bin/sh\ncase "$*" in *cat-file*|*merge-base*) [ "$HAS" = 1 ] && exit 0 || exit 1 ;; *) exit 0 ;; esac\n');
  const C = 'b'.repeat(40);
  const go = (args, env) => spawnSync(gitBash(), ['-c', `set -euo pipefail\nPATH="${셸경로(bin)}:$PATH"\n${fns}\ncheck_commit ${args} fakegit; echo CONTINUED`], { encoding: 'utf8', env: { ...process.env, ...env } });
  const behind = go(`${C} ""`, { HAS: '0' });
  assert.notEqual(behind.status, 0);
  assert.match(behind.stderr, /REPO_BEHIND_LOCAL: 먼저 origin\/master에 push한 뒤 --실행하세요/);
  assert.doesNotMatch(behind.stdout, /CONTINUED/);
  const ignored = go(`${C} ignore-remote`, { HAS: '0' });
  assert.equal(ignored.status, 0, ignored.stderr);
  assert.match(ignored.stdout, /경고 REPO_BEHIND_LOCAL[\s\S]*CONTINUED/);
  const ok = go(`${C} ""`, { HAS: '1' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /품는다[\s\S]*CONTINUED/);
});

test('GB4 주노드준비.sh run-now: 시작이 실패하면 상태와 기록을 보인 뒤 그 끝 코드로 끝나고, 설치는 시험 실행이 된 뒤에만 켠다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const d = tmp(t, 'primary');
  const bin = path.join(d, 'bin');
  실행파일(path.join(bin, 'id'), '#!/bin/sh\necho 0\n');
  // 가짜 systemctl: START 끝 코드와 show 결과(ConditionResult · Result · ExecMainStatus)를 환경으로 정한다
  실행파일(path.join(bin, 'systemctl'), '#!/bin/sh\nif [ "$1" = start ]; then [ "${START:-0}" = 0 ] || echo "start failed" >&2; exit "${START:-0}"; fi\nif [ "$1" = show ]; then printf "ConditionResult=%s\\nResult=%s\\nExecMainStatus=%s\\n" "${COND:-yes}" "${RES:-success}" "${ST:-0}"; exit 0; fi\necho "status line"\n');
  실행파일(path.join(bin, 'journalctl'), '#!/bin/sh\necho "ssh: Permission denied"\n');
  const etc = path.join(d, 'etc');
  write(path.join(etc, 'standby_ingest_key'), 'KEY');
  write(path.join(etc, 'known_hosts'), 'HOST');
  const sh = fs.readFileSync(path.join(OPS, 'primary', '주노드준비.sh'), 'utf8').replace(/^ETC=.*$/m, `ETC="${셸경로(etc)}"`);
  const go = (env = {}) => spawnSync(gitBash(), ['-s', '--', 'run-now'], { input: `PATH="${셸경로(bin)}:$PATH"\n${sh.replace(/^#!.*\n/, '')}`, encoding: 'utf8', env: { ...process.env, ...env } });
  const r = go({ START: '5' });
  assert.equal(r.status, 5, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /start 끝 코드 5/);
  assert.match(r.stdout, /Permission denied/, '기록 20줄을 먼저 보인다');
  // GB13: start가 0이어도 조건 불충족(건너뜀) · 결과 실패면 0이 아니다
  const 건너뜀 = go({ COND: 'no' });
  assert.notEqual(건너뜀.status, 0, 건너뜀.stdout);
  assert.match(건너뜀.stderr, /ConditionResult=no/);
  const 실패 = go({ RES: 'exit-code', ST: '1' });
  assert.notEqual(실패.status, 0);
  const 됨 = go();
  assert.equal(됨.status, 0, `${됨.stdout}\n${됨.stderr}`);
  assert.match(됨.stdout, /ConditionResult=yes · Result=success · ExecMainStatus=0/);
  // 키 · known_hosts가 없으면 시작하지 않고 실패한다
  fs.rmSync(path.join(etc, 'known_hosts'));
  const 키없음 = go();
  assert.notEqual(키없음.status, 0);
  assert.match(키없음.stderr, /known_hosts/);
  // GB12: verify 실패를 넘기지 않고 백업으로 되돌린다
  const 원문 = fs.readFileSync(path.join(OPS, 'primary', '주노드준비.sh'), 'utf8');
  assert.doesNotMatch(원문, /systemd-analyze verify[^\n]*\|\| true/);
  assert.match(원문, /vout=\$\(systemd-analyze verify [^\n]*\) \|\| vrc=\$\?\n\s*if \[ "\$vrc" != 0 \]; then[\s\S]*?fail_restore/);
  assert.match(원문, /backup_all "\$OPT\/post-perf-export\.py" "\$UNITS\/\$UNIT\.service" "\$UNITS\/\$UNIT\.timer" "\$ETC\/known_hosts"/);
  assert.match(원문, /restore_all\(\) \{[\s\S]*?systemctl daemon-reload/);
  const 설치글 = fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8');
  // GB2 뒤로 차례는 primaryInstallSteps에 있다(차례 자체는 GB2 시험이 실제로 돌려 본다).
  const i = 설치글.indexOf("run.primary(['run-now', 'clear-off'])");
  const j = 설치글.indexOf("run.primary(['enable'])");
  assert.ok(i > 0 && j > i, '시험 실행이 성공해야(prepOn이 던지지 않아야) 타이머를 켠다');
});

test('GB6 · GB11 · GB12 · GB3 설치: telegram.env는 두 키만, 지원사업은 SYNK_GRANTS_DIR 먼저, --지금실행 시한은 단위 시한 + 3분, 커밋을 넘긴다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const env = Buffer.from('\uFEFF# hermes\nOPENAI_API_KEY=sk-should-not-leave-1234567890\nTELEGRAM_BOT_TOKEN="123:abc"\nexport TELEGRAM_ALLOWED_USERS=42\nDB_PASSWORD=hunter2\nTELEGRAM_EXTRA=x\n');
  assert.equal(설치.telegramMinimal(env).toString(), 'TELEGRAM_BOT_TOKEN=123:abc\nTELEGRAM_ALLOWED_USERS=42\n');
  assert.equal(설치.telegramMinimal(Buffer.from('OPENAI_API_KEY=x\n')), null);
  const home = tmp(t, 'home2');
  const local = path.join(home, 'AppData', 'Local');
  write(path.join(local, 'hermes', '.env'), env.toString());
  const grants = path.join(home, 'elsewhere', '지원사업');
  write(path.join(grants, '신청현황.json'), '{"items":["지정"]}');
  write(path.join(home, 'Documents', 'SYNK-보관함', '지원사업', '신청현황.json'), '{"items":["옛"]}');
  const { payload } = withEnv({ SYNK_GRANTS_DIR: grants }, () => 설치.credsPayload({ home, local, shared: home, youtube: () => null, workspace: () => null }));
  const j = JSON.parse(payload.toString());
  const tg = Buffer.from(j.etc['telegram.env'], 'base64').toString();
  assert.equal(tg, 'TELEGRAM_BOT_TOKEN=123:abc\nTELEGRAM_ALLOWED_USERS=42\n');
  for (const leak of ['OPENAI_API_KEY', 'hunter2', 'TELEGRAM_EXTRA', 'sk-should-not-leave']) assert.ok(!tg.includes(leak), leak);
  assert.equal(Buffer.from(j.contest['신청현황.json'], 'base64').toString(), '{"items":["지정"]}', 'SYNK_GRANTS_DIR 폴더를 읽는다');
  // GB12
  const units = JSON.parse(fs.readFileSync(path.join(OPS, '목록.json'), 'utf8')).units;
  assert.deepEqual(설치.runNowTimeout('contest-elig', units), { ms: (45 * 60 + 180) * 1000 + 60_000, serverSec: 45 * 60 + 180 });
  assert.equal(설치.runNowTimeout('opensource-collect', units).serverSec, 60 * 60 + 180);
  assert.equal(설치.runNowTimeout('없는것', units).serverSec, 15 * 60 + 180);
  assert.ok(설치.runNowTimeout('contest-elig', units).ms > 설치.SSH_DEFAULT_MS);
  // GB3
  const steps = [];
  const commit = 'a'.repeat(40);
  const sha0 = crypto.createHash('sha256').update('{}').digest('hex');
  설치.installSteps({ prep: (a) => steps.push(a), upload: () => {} }, { bundle: '{}', commit, ignoreRemote: true, enable: true });
  assert.equal(steps.length, 1, 'SSH 설치 호출은 deploy 한 번(GC3)');
  assert.equal(steps[0][0], 'deploy');
  assert.match(steps[0][1], /^\/tmp\/synk-ops-bundle-[a-f0-9]{12}\.json$/);
  assert.deepEqual(steps[0].slice(2), [sha0, commit, 'enable', 'ignore-remote']);
  steps.length = 0;
  설치.installSteps({ prep: (a) => steps.push(a), upload: () => {} }, { bundle: '{}', commit });
  assert.deepEqual(steps[0].slice(2), [sha0, commit]);
  steps.length = 0;
  설치.installSteps({ prep: (a) => steps.push(a), upload: () => {} }, { bundle: '{}' });
  assert.deepEqual(steps[0].slice(2), [sha0, 'none']);
  assert.throws(() => 설치.installSteps({ prep: () => {}, upload: () => {} }, { bundle: '{}', commit: 'abc' }), /커밋 꼴/);
  const src = fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8');
  assert.match(src, /'rev-parse', 'HEAD'\]/, 'PC 커밋은 전체 SHA');
});

test('GA10 설치: parse5 · entities 실행 파일을 sha256과 함께 묶고, 그 자리에서 실제로 불러진다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  if (!설치.depsRoot()) { t.diagnostic('node_modules/parse5가 없음 — 건너뜀'); return; }
  const deps = 설치.collectDeps();
  const paths = deps.map((x) => x.path);
  for (const must of ['node_modules/parse5/package.json', 'node_modules/parse5/dist/index.js', 'node_modules/entities/package.json']) assert.ok(paths.includes(must), must);
  assert.ok(paths.every((p) => /^node_modules\/(parse5|entities)\/(package\.json|LICENSE|dist\/.+\.js)$/.test(p)), '실행 파일만');
  const bundle = JSON.parse(설치.buildBundle(['tools/서버자동화/목록.json'], 설치.REPO, 'c'.repeat(40), deps));
  assert.equal(bundle.deps.length, deps.length);
  const d = tmp(t, 'deps');
  for (const f of bundle.deps) {
    const buf = Buffer.from(f.b64, 'base64');
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), f.sha256);
    write(path.join(d, ...f.path.split('/')), buf);
  }
  // /srv/synk-ops/repo/tools/x.cjs에서 import('parse5')가 위쪽 node_modules를 찾는 것과 같은 꼴
  write(path.join(d, 'repo', 'tools', 'x.cjs'), "import('parse5').then((m) => { const doc = m.parse('<p>hi &amp; bye</p>'); process.stdout.write(doc.nodeName + ' ' + m.serialize(doc).includes('hi &amp; bye')); });");
  const r = spawnSync(process.execPath, [path.join(d, 'repo', 'tools', 'x.cjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '#document true');
  assert.throws(() => 설치.buildBundle([], 설치.REPO, null, [{ path: 'node_modules/evil/x.js', abs: deps[0].abs }]), /올리지 않는 의존 파일/);
});

test('GB9 받기: 요약 · 자격 · 지도 · 게시 성과 · 반응을 먼저, 보관 파일은 최근 날짜부터 받고, 이미 받은 보관 파일은 빼며, 누락이 있으면 1', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv-order');
  const 집 = path.join(d, 'home');
  const c = { 자리: { path: path.join(d, 'repo', '.tmp', 'path자료'), 오픈소스: path.join(집, 'Documents', 'SYNK-보관함', '오픈소스조사') } };
  const e = (rel, size = 10, mtime = 1000) => ({ rel, size, mtime });
  write(path.join(c.자리.오픈소스, '2026-11-01', '보고.md'), 'x'.repeat(10));
  const 목록 = [
    e('opensource/2026-11-01/보고.md'), e('opensource/2026-12-01/보고.md'), e('path/2026-11-20/원문대조_0320.json'), e('path/2026-12-03/원문대조_0320.json'),
    e('reaction-report/a.jsonl'), e('post-perf/delta.jsonl'), e('contest/공모지도.html'), e('contest/자격판정.json'), e('sns-health/summary.json'), e('site-visits/summary.json'),
  ];
  const r = 받기.받을목록(목록, c);
  assert.deepEqual(r.받을.map((x) => x.rel), [
    'site-visits/summary.json', 'sns-health/summary.json', 'contest/자격판정.json', 'contest/공모지도.html', 'post-perf/delta.jsonl', 'reaction-report/a.jsonl',
    'path/2026-12-03/원문대조_0320.json', 'opensource/2026-12-01/보고.md', 'path/2026-11-20/원문대조_0320.json',
  ]);
  assert.equal(r.이미, 1, '같은 크기 · 더 새로운 시각으로 있는 보관 파일은 다시 받지 않는다');
  const 작음 = 받기.받을목록([e('opensource/2026-12-01/보고.md', 60), e('site-visits/summary.json', 30), e('path/2026-12-03/원문대조_0320.json', 50), e('sns-health/summary.json', 999)], c, { 파일상한: 500, 예산: 100 });
  assert.deepEqual(작음.받을.map((x) => x.rel), ['site-visits/summary.json', 'path/2026-12-03/원문대조_0320.json']);
  assert.deepEqual(작음.누락, ['sns-health/summary.json(TOO_LARGE)', 'opensource/2026-12-01/보고.md(BUDGET)']);
  // 서버가 TOO_LARGE를 돌려주면 끝 코드 1이고 요약에 적는다
  const 읽기 = (짐) => (짐.mode === 'list'
    ? { present: true, entries: [e('site-visits/summary.json', 20)] }
    : { files: [{ rel: 'site-visits/summary.json', error: 'TOO_LARGE' }] });
  const out = await 받기.받기({ 작업본: path.join(d, 'repo'), 집, 로컬: path.join(d, 'local'), 읽기 });
  assert.equal(out.코드, 1);
  assert.deepEqual(out.요약.누락, ['site-visits/summary.json(TOO_LARGE)']);
  assert.ok(out.알림.some((x) => /받지 못한 파일 1개/.test(x)));
});

test('GB7 받기: 자격판정은 contest-eligibility와 같은 자격판정.lock을 잡고, 잠금 안에서 다시 읽어 그사이 저장한 수동 판정을 지킨다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv-elig');
  const 자리 = path.join(d, '지원사업', '자격판정.json');
  const 서버 = Buffer.from(JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { k: { status: '됨', by: '카본', checkedAt: '2026-12-04T00:00:00Z' }, n: { status: '됨', by: '카본', checkedAt: '2026-12-04T00:00:00Z' } } }));
  // 계획을 세운 뒤 · 쓰기 전에 사람이 k를 수동으로 저장했다
  write(자리, JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { k: { status: '안 됨', by: '수동', checkedAt: '2026-01-01T00:00:00Z', 까닭: '직접 제외' } } }));
  assert.equal(받기.자격쓰기(자리, 서버), '합침');
  const v = JSON.parse(fs.readFileSync(자리, 'utf8'));
  assert.equal(v.items.k.by, '수동');
  assert.equal(v.items.n.status, '됨');
  assert.equal(fs.existsSync(path.join(d, '지원사업', '자격판정.lock')), false, '잠금을 놓는다');
  // 자격 확인(contest-eligibility)이 잡고 있으면 쓰지 않는다
  const lock = write(path.join(d, '지원사업', '자격판정.lock'), JSON.stringify({ pid: 1, at: new Date().toISOString() }));
  fs.writeFileSync(자리, '{"schema":"synk-contest-eligibility-v1","items":{}}');
  assert.equal(받기.자격쓰기(자리, 서버), '잠김');
  assert.equal(fs.readFileSync(자리, 'utf8'), '{"schema":"synk-contest-eligibility-v1","items":{}}');
  fs.writeFileSync(lock, JSON.stringify({ pid: 1, at: new Date(Date.now() - 2 * 3600_000).toISOString() }));
  assert.equal(받기.자격쓰기(자리, 서버), '합침', '60분 넘은 잠금은 낡은 것');
  const src = fs.readFileSync(path.join(REPO, 'tools', 'lib', 'contest-eligibility.cjs'), 'utf8');
  assert.match(src, /path\.join\(folder, '자격판정\.lock'\)/, '같은 잠금 이름');
});

test('GB8 받기: 원격 읽기는 dir_fd로 한 단계씩 O_NOFOLLOW로 내려가 중간 심볼릭 링크로 빠져나가지 않는다', (t) => {
  // GA6 뒤로 서버 읽기는 받기.cjs의 원격 원문이 아니라 강제 명령 bin/내보내기읽기.py다(뿌리는 SYNK_OPS_EXPORTS_DIR, 시험만 바꾼다).
  const PY = path.join(OPS, 'bin', '내보내기읽기.py');
  const src = fs.readFileSync(PY, 'utf8');
  assert.match(src, /cur = open_dir\(ROOT\)/);
  assert.match(src, /nxt = open_dir\(x, cur\)/);
  assert.match(src, /fd = open_file\(parts\[-1\], cur\)/);
  assert.match(src, /return os\.open\(name, DIRFLAGS, dir_fd=at\)/);
  assert.match(src, /return os\.open\(name, FLAGS, dir_fd=at\)/);
  assert.match(src, /DIRFLAGS = os\.O_RDONLY \| getattr\(os, 'O_DIRECTORY', 0\) \| getattr\(os, 'O_NOFOLLOW', 0\)/);
});

test('GA5 · GB8 받기: 내보내기읽기.py를 실제로 돌리면 중간 심볼릭 링크 폴더는 NOT_FOLDER로 거절한다', (t) => {
  const python = ['python3', 'python'].find((x) => spawnSync(x, ['-I', '-c', 'import sys; sys.exit(0)'], { encoding: 'utf8' }).status === 0);
  if (!python) { t.skip('python 없음'); return; }
  if (process.platform === 'win32' || spawnSync(python, ['-I', '-c', 'import os,sys; sys.exit(0 if os.open in os.supports_dir_fd and hasattr(os, "O_DIRECTORY") else 1)'], { encoding: 'utf8' }).status !== 0) { t.skip('dir_fd를 쓰는 python 없음(서버 Debian 12에서 돈다)'); return; }
  const PY = path.join(OPS, 'bin', '내보내기읽기.py');
  const d = tmp(t, 'gb8');
  const root = path.join(d, 'exports');
  write(path.join(root, 'path', '2026-12-04', '원문대조_0320.json'), '{"ok":1}');
  write(path.join(d, 'secret', '원문대조_0320.json'), '{"secret":1}');
  fs.symlinkSync(path.join(d, 'secret'), path.join(root, 'path', '2026-12-05'));
  const run = (rels) => JSON.parse(spawnSync(python, ['-I', PY], { input: JSON.stringify({ mode: 'read', rels, fileLimit: 1 << 20, cap: 1 << 20 }), encoding: 'utf8', env: { ...process.env, SYNK_OPS_EXPORTS_DIR: root } }).stdout);
  const out = run(['path/2026-12-04/원문대조_0320.json', 'path/2026-12-05/원문대조_0320.json']);
  assert.equal(Buffer.from(out.files[0].body, 'base64').toString(), '{"ok":1}');
  assert.equal(out.files[1].error, 'NOT_FOLDER');
});

test('GA6 받기: post-perf delta를 게시성과.js 잠금 안에서 공용 작업본 장부에 시각 순서로 합치고, 새 줄이 있으면 요약을 다시 만든다(미리 보기는 쓰지 않음)', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv-pp');
  const 작업본 = path.join(d, 'repo');
  const L = (at, v) => JSON.stringify({ at, kind: '판정', post: 'youtube:A', point: '24h', verdict: v });
  const ledger = write(path.join(작업본, 'docs', '_ops', '게시성과.jsonl'), `${L('2026-12-01T00:00:00Z', '1')}\n${L('2026-12-03T00:00:00Z', 'PC최신')}\n`);
  const delta = `${L('2026-12-02T00:00:00Z', '서버옛')}\n${L('2026-12-04T00:00:00Z', '서버새')}\n${L('2026-12-01T00:00:00Z', '1')}\n`;
  const files = { 'post-perf/delta.jsonl': delta, 'post-perf/게시성과.md': '# 서버 요약\n' };
  const 읽기 = (짐) => (짐.mode === 'list'
    ? { present: true, entries: Object.entries(files).map(([rel, b]) => ({ rel, size: Buffer.byteLength(b), mtime: 5000 })) }
    : { files: 짐.rels.map((rel) => { const b = Buffer.from(files[rel]); return { rel, size: b.length, mtime: 5000, sha256: crypto.createHash('sha256').update(b).digest('hex'), body: b.toString('base64') }; }) });
  const 요약들 = [];
  const 올림 = [];
  const 옵션 = { 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기, 요약다시: (root) => { 요약들.push(root); return { ok: true }; }, 올리기: async (root, 경로들) => { 올림.push([root, 경로들]); return { 결과: '올림' }; } };
  const 미리 = await 받기.받기({ ...옵션, 미리보기: true });
  assert.equal(미리.코드, 0);
  assert.ok(미리.요약.바꿈.some((x) => x.rel === 'post-perf/delta.jsonl' && x.더함 === 2));
  assert.equal(요약들.length, 0, '미리 보기는 요약을 만들지 않는다');
  assert.ok(!fs.readFileSync(ledger, 'utf8').includes('서버새'), '미리 보기는 쓰지 않는다');
  // 게시성과.js가 돌고 있으면(잠금) 미룬다 — 잠금은 OS가 쥔다(12-13, lib/게시성과잠금.js). 남은 잠금 글만으로는 막히지 않는다
  const 게시잠금자리 = path.join(작업본, 'output', '게시성과', '잠금');
  write(게시잠금자리, 'other');
  const 판정잠금 = require('../tools/lib/게시성과잠금.js').잡기(게시잠금자리, { 누가: '판정' });
  assert.ok(판정잠금);
  let 막힘;
  try { 막힘 = await 받기.받기(옵션); } finally { 판정잠금.풀기(); }
  assert.ok(막힘.요약.미룸.some((x) => x.startsWith('post-perf/delta.jsonl')));
  assert.equal(요약들.length, 0);
  const r = await 받기.받기(옵션);
  assert.equal(r.코드, 0, r.알림.join(' '));
  assert.deepEqual(fs.readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l).verdict), ['1', '서버옛', 'PC최신', '서버새']);
  assert.deepEqual(요약들, [작업본], '새 줄이 들어오면 게시성과.js --요약을 부른다');
  assert.equal(r.요약.게시성과요약, '다시 만듦');
  assert.deepEqual(올림, [[작업본, ['docs/_ops/게시성과.jsonl']], [작업본, ['docs/_ops/게시성과.jsonl', 'docs/마케팅/게시성과.md']]], 'PC 판정 예약이 하던 올리기를 대신한다 — 장부부터 따로 올리고(12-12) 그다음 그 두 경로만');
  assert.equal(r.요약.장부올리기, '올림');
  const 풀린잠금 = require('../tools/lib/게시성과잠금.js').잡기(게시잠금자리, { 다시: 1 });
  assert.ok(풀린잠금, '받기는 잡은 잠금을 풀고 끝난다');
  풀린잠금.풀기();
  assert.equal(fs.readFileSync(path.join(작업본, '.tmp', '서버자동화', '게시성과_서버.md'), 'utf8'), '# 서버 요약\n');
  const 또 = await 받기.받기(옵션);
  assert.equal(요약들.length, 1, '새 줄이 없으면 다시 만들지 않는다');
  assert.equal(올림.length, 2);
  assert.equal(또.코드, 0);
  // README의 PC 예약 전환 정책
  const readme = fs.readFileSync(path.join(OPS, 'README.md'), 'utf8');
  assert.match(readme, /SYNK 게시 성과 판정/);
  assert.match(readme, /게시성과\.js --요약 --실행/);
});

test('GB13 오픈소스조사 올리기: --워크스페이스 · --알림이 둘 다 없으면 안내와 함께 2', async (t) => {
  const 조사 = require('../tools/수집/오픈소스조사.js');
  const d = tmp(t, 'oss-noflag');
  write(path.join(d, '2026-12-01', '합침.json'), JSON.stringify({ fit: [], hot: [] }));
  write(path.join(d, '2026-12-01', '보고.md'), '# 보고\n');
  const log = t.mock.method(console, 'log', () => {});
  const err = t.mock.method(console, 'error', () => {});
  let touched = 0;
  const 딸린 = { 워크스페이스: { 올리기: async () => { touched += 1; } }, 알리기: () => { touched += 1; return '보냄'; } };
  assert.equal(await 조사.main(['올리기', '--날짜', '2026-12-01', '--보관함', d], 딸린), 2);
  assert.equal(touched, 0);
  assert.ok(err.mock.calls.some((c) => /--워크스페이스나 --알림/.test(String(c.arguments[0]))));
  log.mock.restore(); err.mock.restore();
});

test('GA13 agy계정: 단일 계정 모드의 고르기()는 인자 없이 불러도 계정 폴더를 읽지 않는다', (t) => {
  const agy계정 = require('../tools/lib/agy계정.js');
  const d = tmp(t, 'agy-dir');
  const 읽음 = [];
  const orig = fs.readdirSync;
  const m = t.mock.method(fs, 'readdirSync', function (p, ...rest) { if (String(p).startsWith(d)) 읽음.push(p); return orig.call(fs, p, ...rest); });
  withEnv({ SYNK_AGY_SINGLE_ACCOUNT: '1', SYNK_AGY_ACCOUNTS_DIR: d }, () => {
    assert.deepEqual(agy계정.고르기(), { 이름: '기본', 집: null, 몫: null, 까닭: '단일계정' });
  });
  assert.deepEqual(읽음, [], '계정들()을 부르지 않는다');
  // 단일 모드가 아니면 계정 폴더를 읽는다(지연 평가가 그대로 돈다)
  withEnv({ SYNK_AGY_SINGLE_ACCOUNT: undefined, SYNK_AGY_ACCOUNTS_DIR: d, SYNK_AGY_ACCOUNT: undefined }, () => {
    try { agy계정.고르기({ 읽기: () => null, 확인하기: () => null, 기본있음: () => true }); } catch { /* 고르기 결과는 이 시험의 관심 밖 */ }
  });
  m.mock.restore();
  assert.ok(읽음.length >= 1);
});

// ---------- 8. GPT 2차 교차 검수(server-ops-24h-20261204-v2) 회귀 ----------

test('v2 GB1 원자복사: 원본이 심볼릭 링크 · 보통 파일이 아니면 거절하고, 없으면 false', async (t) => {
  const { 원자복사 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'copy-link');
  const secret = write(path.join(d, 'secret.txt'), 'DUMMY-ONLY-OPS-CAN-READ');
  const dest = path.join(d, 'exports', 'out.json');
  assert.equal(원자복사(path.join(d, 'none.json'), dest), false);
  fs.mkdirSync(path.join(d, 'dir.json'));
  assert.throws(() => 원자복사(path.join(d, 'dir.json'), dest), (e) => ['SOURCE_NOT_FILE', 'EISDIR', 'EPERM', 'EACCES'].includes(e.code));
  let linked = true;
  try { fs.symlinkSync(secret, path.join(d, 'link.json')); } catch { linked = false; }
  if (linked) {
    assert.throws(() => 원자복사(path.join(d, 'link.json'), dest), (e) => e.code === 'SOURCE_IS_SYMLINK');
    assert.equal(fs.existsSync(dest), false, '링크 너머 파일을 내보내지 않는다');
  }
  write(path.join(d, 'ok.json'), '{"a":1}');
  assert.equal(원자복사(path.join(d, 'ok.json'), dest), true);
  assert.equal(fs.readFileSync(dest, 'utf8'), '{"a":1}');
  const src = fs.readFileSync(path.join(OPS, 'lib', '공통.mjs'), 'utf8');
  assert.match(src, /fs\.openSync\(src, fs\.constants\.O_RDONLY \| \(fs\.constants\.O_NOFOLLOW \|\| 0\)\)/);
  assert.match(src, /if \(!fs\.fstatSync\(fd\)\.isFile\(\)\) throw/);
});

test('v2 GB2 원자쓰기: 이름 바꾸기가 실패하면 POSIX에서는 대체 쓰기 없이 던진다(Windows만 보통 파일일 때 제한적으로)', async (t) => {
  const { 원자쓰기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'atomic');
  const target = path.join(d, 'state.json');
  fs.mkdirSync(target);
  write(path.join(target, 'keep'), 'x');
  assert.throws(() => 원자쓰기(target, 'DATA'));
  assert.equal(fs.readFileSync(path.join(target, 'keep'), 'utf8'), 'x');
  assert.deepEqual(fs.readdirSync(d), ['state.json'], '임시 파일을 남기지 않는다');
  const src = fs.readFileSync(path.join(OPS, 'lib', '공통.mjs'), 'utf8');
  assert.match(src, /if \(process\.platform !== 'win32' \|\| !\['EPERM', 'EACCES'\]\.includes\(e\.code\)\) throw e;/);
  assert.match(src, /if \(!st\.isFile\(\) \|\| st\.isSymbolicLink\(\)\) throw e;/);
});

test('v2 GB3 가리기: Cookie · Set-Cookie · Authorization 헤더 줄은 세미콜론 뒤 값까지 통째로 가린다', async () => {
  const { 가리기, 가린끝 } = await imp('tools/서버자동화/lib/공통.mjs');
  const a = 가리기('GET /x\nCookie: preference=1; sid=DUMMY_SESSION\nHost: y');
  assert.ok(!a.includes('DUMMY_SESSION'), a);
  assert.match(a, /Cookie: \[가림\]\nHost: y/);
  const b = 가리기('set-cookie: a=1; sid=DUMMY_SET; HttpOnly\r\nauthorization: token DUMMY_AUTH_VALUE');
  assert.ok(!b.includes('DUMMY_SET') && !b.includes('DUMMY_AUTH_VALUE'), b);
  assert.ok(!가린끝(`${'x'.repeat(50)}\nCookie: p=1; sid=DUMMY_TAIL`, 30).includes('DUMMY_TAIL'));
});

test('v2 GB4 스냅샷: 깊이 상한(12)을 넘는 가지는 비밀값이 있는 것으로 보고 거절한다(fail-closed)', async () => {
  const { 스냅샷검사 } = await imp('tools/서버자동화/lib/스냅샷.mjs');
  const 깊게 = (n, leaf) => { let v = leaf; for (let i = 0; i < n; i += 1) v = { k: v }; return v; };
  const base = { checkedAt: new Date().toISOString(), channels: [], entries: [], posts: [], snapshots: [] };
  const ch = (extra) => ({ ...base, channels: [{ id: 'c', platform: 'youtube', extra }] });
  // 깊이 13의 객체 안에 token
  assert.equal(스냅샷검사(ch(깊게(12, { token: 'DUMMY' }))), 'SNAPSHOT_SECRET_FIELD');
  // 비밀 칸 이름이 없어도 상한을 넘으면 거절
  assert.equal(스냅샷검사(ch(깊게(14, { a: 1 }))), 'SNAPSHOT_SECRET_FIELD');
  // 얕은 정상 꼴은 통과
  assert.equal(스냅샷검사(ch(깊게(3, { a: 1 }))), null);
});

test('v2 GB6 · GB7 post-perf: delta 쓰기가 실패한 다음 회차에도 extra 전체가 나가고, 판정이 실패하면 요약을 내보내지 않는다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'pp-recover');
  const ledger = write(path.join(p.repo, 'docs', '_ops', '게시성과.jsonl'), '{"o":1}\n');
  const now = Date.parse('2026-12-04T00:34:00Z');
  write(path.join(p.inbox, 'post-perf-snapshot.json'), JSON.stringify({ checkedAt: new Date(now - 60_000).toISOString(), channels: [], entries: [], posts: [], snapshots: [] }));
  const deltaFile = path.join(p.exports, 'post-perf', 'delta.jsonl');
  const 요약자리 = path.join(p.exports, 'post-perf', '게시성과.md');
  let 줄 = '{"a":1}';
  let 판정코드 = 0;
  const run = async (cmd, args) => {
    if (path.basename(args[0]) === '게시성과.js') {
      write(path.join(p.repo, 'docs', '마케팅', '게시성과.md'), `# 요약 ${줄}\n`);
      if (줄) fs.appendFileSync(ledger, `${줄}\n`);
      return { code: 판정코드, out: '', err: 판정코드 ? 'judge failed' : '' };
    }
    return { code: 0, out: '', err: '' };
  };
  // 1회차: delta 자리가 막혀(폴더) 쓰기가 실패한다 — extra에는 a가 남는다
  fs.mkdirSync(deltaFile, { recursive: true });
  const 막힘 = await 실행('post-perf', {}, { ...deps, run, now: () => now });
  assert.equal(막힘.결과.status, 'failed');
  assert.equal(fs.readFileSync(path.join(p.data, 'post-perf', 'extra.jsonl'), 'utf8'), '{"a":1}\n');
  fs.rmSync(deltaFile, { recursive: true });
  fs.writeFileSync(ledger, '{"o":1}\n');
  // 2회차: 새 줄이 없어도 앞 회차의 a가 delta로 나간다(GB6)
  줄 = '';
  const 다음 = await 실행('post-perf', {}, { ...deps, run, now: () => now });
  assert.equal(다음.결과.status, 'ok', JSON.stringify(다음.결과));
  assert.equal(다음.결과.detail.newLines, 0);
  assert.equal(fs.readFileSync(deltaFile, 'utf8'), '{"a":1}\n');
  assert.equal(fs.readFileSync(요약자리, 'utf8'), '# 요약 \n');
  // 3회차: 판정이 실패하면 리포의(원격의 낡은) 요약으로 앞 회차가 낸 요약을 덮지 않는다(GB7)
  fs.writeFileSync(ledger, '{"o":1}\n');
  줄 = '{"b":2}'; 판정코드 = 1;
  const 실패 = await 실행('post-perf', {}, { ...deps, run, now: () => now });
  assert.equal(실패.결과.status, 'failed');
  assert.equal(실패.결과.detail.summaryExported, false);
  assert.equal(fs.readFileSync(요약자리, 'utf8'), '# 요약 \n', '앞 회차 요약이 남는다');
  assert.equal(fs.readFileSync(deltaFile, 'utf8'), '{"a":1}\n{"b":2}\n', '실패 회차에도 extra 전체는 다시 낸다');
  // origin이 다 받아들이면(맞추기 성공) extra가 비고 delta도 빈 파일이 된다
  fs.writeFileSync(ledger, '{"o":1}\n{"a":1}\n{"b":2}\n');
  줄 = ''; 판정코드 = 0;
  await 실행('post-perf', {}, { ...deps, run, now: () => now });
  assert.equal(fs.readFileSync(deltaFile, 'utf8'), '');
});

test('v2 GB8 줄읽기: 없음(ENOENT)만 빈 장부이고, 읽기 오류는 던져 종전 줄을 덮지 않는다', async (t) => {
  const { 줄읽기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'lines');
  assert.deepEqual(줄읽기(path.join(d, 'none.jsonl')), []);
  fs.mkdirSync(path.join(d, 'dir.jsonl'));
  assert.throws(() => 줄읽기(path.join(d, 'dir.jsonl')), (e) => ['EISDIR', 'EACCES', 'EPERM'].includes(e.code));
  write(path.join(d, 'a.jsonl'), '{"a":1}\r\n\n {"b":2} \n');
  assert.deepEqual(줄읽기(path.join(d, 'a.jsonl')), ['{"a":1}', '{"b":2}']);
});

test('v2 GB9 장부병합: 기존 장부가 시각순이 아니어도 같은 판정 열쇠의 가장 늦은 줄이 끝에 남는다', () => {
  const { 시간순병합, 줄열쇠 } = require('../tools/서버자동화/lib/장부병합.cjs');
  const L = (post, h, v) => JSON.stringify({ at: `2026-12-01T${h}:00:00Z`, kind: '판정', post, point: '24h', verdict: v });
  const A10 = L('A', '10', 'A10'), B08 = L('B', '08', 'B08'), A09 = L('A', '09', 'A09');
  const r = 시간순병합([A10, B08], [A09]).줄;
  const 마지막 = (rows, post) => JSON.parse(rows.filter((l) => JSON.parse(l).post === post).pop()).verdict;
  assert.equal(마지막(r, 'A'), 'A10', 'A의 마지막 줄은 여전히 10:00');
  assert.deepEqual(r.map((l) => JSON.parse(l).verdict), ['A09', 'A10', 'B08']);
  // 더 늦은 줄은 끝으로 간다
  assert.equal(마지막(시간순병합([A10, B08], [L('A', '11', 'A11')]).줄, 'A'), 'A11');
  assert.equal(줄열쇠(A10), '판정|A|24h');
  assert.equal(줄열쇠('{"at":"x","kind":"화면","post":"A"}'), '화면|A');
  assert.equal(줄열쇠('not json'), null);
});

test('v2 GB10 잠금: 회수는 .reap 메타 잠금 안에서만 하고, 그사이 새로 잡힌 살아 있는 잠금은 지우지 않는다', async (t) => {
  const { 잠그기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'reap');
  const f = path.join(d, 'repo.lock');
  const dead = () => fs.writeFileSync(f, JSON.stringify({ pid: 2147483646, at: new Date().toISOString(), token: 'dead' }));
  // A가 죽은 잠금을 본 뒤(사이) 다른 실행이 그 잠금을 치우고 새로 잡았다 → A는 그 새 잠금을 지우지 않는다
  dead();
  const A = 잠그기(f, { 사이: () => { fs.unlinkSync(f); fs.writeFileSync(f, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: 'B-live' })); } });
  assert.equal(A, null);
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).token, 'B-live');
  fs.unlinkSync(f);
  // 다른 실행이 회수 중(.reap을 쥠)이면 물러난다
  dead();
  fs.writeFileSync(`${f}.reap`, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: 'reaper' }));
  assert.equal(잠그기(f), null, '회수 메타 잠금이 잡혀 있으면 치우지 않는다');
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).token, 'dead');
  // 30초 넘은 .reap은 회수 도중 죽은 것 — 치우고 잡는다
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(`${f}.reap`, old, old);
  const 잡음 = 잠그기(f);
  assert.ok(잡음, '낡은 .reap을 치우고 죽은 잠금을 회수한다');
  assert.deepEqual(fs.readdirSync(d), ['repo.lock'], '.reap · 임시 파일을 남기지 않는다');
  잡음();
  const src = fs.readFileSync(path.join(OPS, 'lib', '공통.mjs'), 'utf8');
  // 3차 GA6: 치우기는 ino · dev 재확인 뒤 고유 이름으로 옮겨 지우고, 옮긴 것이 본 파일이 아니면 되돌린다
  assert.match(src, /fs\.renameSync\(file, grave\)/);
  assert.match(src, /fs\.renameSync\(reap, grave\)/);
  assert.doesNotMatch(src, /again\.dev === st\.dev\) fs\.unlinkSync\(reap\)/);
});

test('v2 GB11 opensource: 같은 날 다시 모은 보고도 회차(runId)가 다르면 다시 올린다', async (t) => {
  const { 실행, 이미올림 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'oss-runid');
  const now = Date.parse('2026-12-04T22:35:00Z');
  let 본문 = '# r1';
  const 올림 = [];
  const run = async (cmd, args) => {
    const 보관함 = args[args.indexOf('--보관함') + 1];
    const 날 = args[args.indexOf('--날짜') + 1];
    if (args[1] === '보고') { await new Promise((r) => setTimeout(r, 5)); write(path.join(보관함, 날, '보고.md'), 본문); write(path.join(보관함, 날, '합침.json'), '{"fit":[]}'); }
    if (args[1] === '올리기') 올림.push(날);
    return { code: 0, out: '', err: '' };
  };
  assert.equal((await 실행('opensource', { mode: '수집', force: true }, { ...deps, run, now: () => now })).결과.status, 'ok');
  assert.equal((await 실행('opensource', { mode: '올리기' }, { ...deps, run, now: () => now + 55 * 60_000 })).결과.status, 'ok');
  assert.equal((await 실행('opensource', { mode: '올리기' }, { ...deps, run, now: () => now + 85 * 60_000 })).결과.code, 'ALREADY_UPLOADED');
  // 같은 날 다시 모았다(08:20에 끝남) — 다음 올리기 회차가 다시 올린다
  본문 = '# r2';
  assert.equal((await 실행('opensource', { mode: '수집', force: true }, { ...deps, run, now: () => now + 45 * 60_000 })).결과.status, 'ok');
  const 다시 = await 실행('opensource', { mode: '올리기' }, { ...deps, run, now: () => now + 85 * 60_000 });
  assert.equal(다시.결과.status, 'ok', JSON.stringify(다시.결과));
  assert.deepEqual(올림, ['2026-12-05', '2026-12-05']);
  assert.equal(fs.readFileSync(path.join(p.exports, 'opensource', '2026-12-05', '보고.md'), 'utf8'), '# r2');
  // runId 없는 옛 상태는 날짜로 견준다
  assert.equal(이미올림({ date: 'd', runId: null }, { date: 'd', runId: null }), true);
  assert.equal(이미올림({ date: 'd', runId: 'r2' }, { date: 'd', runId: 'r1' }), false);
  // 낮과 저녁에는 수집 한 시간 뒤에 올리기를 재시도한다.
  const { units } = JSON.parse(fs.readFileSync(path.join(OPS, '목록.json'), 'utf8'));
  assert.deepEqual(units.find(u => u.id === 'opensource-collect').calendarUtc,
    ['*-*-* 22:35:00', '*-*-* 05:05:00', '*-*-* 10:05:00']);
  assert.deepEqual(units.find(u => u.id === 'opensource-upload').calendarUtc,
    ['*-*-* 23:30:00', '*-*-* 00:00:00', '*-*-* 06:05:00', '*-*-* 11:05:00']);
});

test('v2 GB14 단위만들기: 폴더 목록 읽기가 ENOENT 밖의 오류면 빈 목록으로 숨기지 않고 던진다', async (t) => {
  const 만들기 = await imp('tools/서버자동화/단위만들기.mjs');
  const d = tmp(t, 'units-err');
  assert.deepEqual(만들기.잉여단위({}, path.join(d, 'none')), []);
  const notDir = write(path.join(d, 'file'), 'x');
  assert.throws(() => 만들기.잉여단위({}, notDir), (e) => e.code === 'ENOTDIR');
});

test('v2 GC1 · GC4 서버준비.sh: off.install이 있으면 켜기를 거절하고, systemctl 목록 실패는 삼키지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'prep-v2');
  const etc = path.join(d, 'etc'), units = path.join(d, 'units'), bin = path.join(d, 'bin');
  fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true });
  write(path.join(units, 'synk-ops-a.timer'), '');
  실행파일(path.join(bin, 'systemctl'), `#!/bin/sh\necho "$*" >> "${셸경로(d)}/calls"\n[ "$1" = list-units ] && [ "$FAIL" = 1 ] && exit 1\nexit 0\n`);
  실행파일(path.join(bin, 'sleep'), '#!/bin/sh\nexit 0\n');
  const fns = bashFn(path.join(OPS, '서버준비.sh'), ['say', 'die', 'timers', 'enable_all', 'wait_services']);
  const go = (body, env = {}) => spawnSync(gitBash(), ['-c', `set -euo pipefail\nPATH="${셸경로(bin)}:$PATH"\nETC="${셸경로(etc)}"\nSECRETS="$ETC/secrets"\nUNITS="${셸경로(units)}"\nCRED_NAMES=(workspace.json)\n${fns}\n${body}`], { encoding: 'utf8', env: { ...process.env, ...env } });
  write(path.join(etc, 'off'), '');
  write(path.join(etc, 'off.install'), '');
  const 거절 = go('enable_all; echo ENABLED');
  assert.notEqual(거절.status, 0);
  assert.match(거절.stderr, /앞 설치가 끝나지 않았다/);
  assert.ok(fs.existsSync(path.join(etc, 'off.install')), 'off.install을 지우지 않는다');
  assert.ok(fs.existsSync(path.join(etc, 'off')));
  fs.rmSync(path.join(etc, 'off.install'));
  const 켬 = go('enable_all; echo ENABLED');
  assert.equal(켬.status, 0, 켬.stderr);
  assert.ok(!fs.existsSync(path.join(etc, 'off')));
  assert.match(fs.readFileSync(path.join(d, 'calls'), 'utf8'), /enable --now synk-ops-a\.timer/);
  const 목록실패 = go('wait_services 600; echo WAITED', { FAIL: '1' });
  assert.notEqual(목록실패.status, 0);
  assert.match(목록실패.stderr, /SYSTEMCTL_LIST_FAILED/);
  assert.doesNotMatch(목록실패.stdout, /WAITED/);
  // 끄기도 off.install을 지우지 않는다(끈 뒤 켜기로 끝나지 않은 설치를 넘어가지 않게)
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /disable_all\(\) \{\n(?:\s*#[^\n]*\n)*\s*mark_off off\n/);
});

test('v2 GC3 서버준비.sh: deploy 한 명령이 설치 잠금(flock) 안에서 멈춤부터 다시 켬까지 하고, 바꾸는 명령은 모두 잠금을 잡는다', () => {
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /install_lock\(\) \{\n\s*exec 9>\/run\/synk-ops-install\.lock\n\s*flock -w 30 9 \|\| die "INSTALL_LOCKED/);
  const body = /deploy_all\(\) \{[\s\S]*?\n\}/.exec(prep)[0];
  const 차례 = ['pause_install', 'ensure_users', 'ensure_dirs', 'ensure_node', 'install_app', 'install_units', 'init_repo', 'resume_install', 'enable_all'].map((x) => body.indexOf(x));
  assert.ok(차례.every((i, k) => i > 0 && (k === 0 || i > 차례[k - 1])), `deploy 차례: ${차례}`);
  for (const c of ['deploy', 'prepare', 'pause', 'resume', 'install-app', 'install-units', 'init-repo', 'install-creds', 'install-ingest-key', 'enable', 'disable']) {
    assert.match(prep, new RegExp(`^  ${c}\\)\\s+install_lock;`, 'm'), c);
  }
  assert.match(prep, /^  status\)\s+status_all ;;$/m, 'status는 잠그지 않는다');
});

test('v2 GC2 설치: 올릴 파일에 커밋하지 않은 수정 · 추적하지 않는 파일이 있으면 --실행을 멈춘다', async () => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const files = ['tools/서버자동화/bin/실행.mjs', 'tools/서버자동화/lib/공통.mjs', 'tools/서버자동화/lib/새것.mjs'];
  const 본문 = { [files[0]]: Buffer.from('a\n'), [files[1]]: Buffer.from('b\n'), [files[2]]: Buffer.from('c\n') };
  const readFile = (f) => 본문[f];
  const tree = files.slice(0, 2).map((f) => `100644 blob ${설치.깃blob(본문[f])}\t${f}`).join('\0') + '\0';
  const git = (st) => (args) => (args[0] === 'status' ? { code: 0, out: st } : args[0] === 'ls-tree' ? { code: 0, out: tree } : { code: 0, out: `${files.slice(0, 2).join('\0')}\0` });
  assert.deepEqual(설치.미커밋확인(files, { git: git(' M tools/서버자동화/bin/실행.mjs\n'), readFile }), ['tools/서버자동화/bin/실행.mjs', 'tools/서버자동화/lib/새것.mjs']);
  assert.deepEqual(설치.미커밋확인(files.slice(0, 2), { git: git(''), readFile }), []);
  // 3차 GB2: assume-unchanged · skip-worktree로 status가 비어도, 디스크 바이트의 blob이 HEAD와 다르면 걸린다
  assert.deepEqual(설치.미커밋확인(files.slice(0, 2), { git: git(''), readFile: (f) => (f === files[1] ? Buffer.from('숨긴 수정\n') : 본문[f]) }), [files[1]]);
  assert.equal(설치.깃blob(Buffer.from('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a', 'git hash-object와 같은 blob 해시');
  assert.throws(() => 설치.미커밋확인(files, { git: () => ({ code: 128, out: '' }) }), /git status/);
  const src = fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8');
  assert.match(src, /if \(!has\('--원격무시'\)\) \{\n\s*const 걸림 = 미커밋확인\(files\);\n\s*if \(걸림\.length\) throw Error\(`UNCOMMITTED_CHANGES: 먼저 커밋·push한 뒤 --실행하세요\(시험 시 --원격무시\)/);
  assert.ok(src.indexOf('미커밋확인(files)') < src.indexOf('buildBundle(files, REPO, commit, deps)'), '묶기 전에 확인한다');
});

test('v2 GC5 · GC6 · GC7 자격 넣기: 모두 먼저 검사해 하나라도 틀리면 한 파일도 쓰지 않고, 보존 파일은 원자적으로 없을 때만 만든다', (t) => {
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  const js = (name) => { const m = new RegExp(`^${name}='\\n([\\s\\S]*?)\\n'$`, 'm').exec(prep); assert.ok(m, name); return m[1]; };
  const credsJs = js('CREDS_JS');
  const sharedJs = js('CREDS_SHARED_JS');
  const d = tmp(t, 'creds');
  const root = path.join(d, 'srv'), etc = path.join(d, 'etc');
  for (const x of ['contest/그록공모전', 'data/opensource', 'home-metrics']) fs.mkdirSync(path.join(root, x), { recursive: true });
  fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true });
  const b = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64');
  const go = (payload) => spawnSync(process.execPath, ['--input-type=module', '-e', credsJs, root, etc, JSON.stringify([process.execPath]), sharedJs], { input: JSON.stringify(payload), encoding: 'utf8' });
  // GC7: 정상 신청현황 뒤에 JSON 아닌 신청자조건 → 실패, 아무것도 쓰지 않음
  const bad = go({ schema: 'synk-ops-creds/v1', etc: { 'workspace.json': b({ email: 'e', password: 'DUMMY-PW' }) }, contest: { '신청현황.json': b({ items: [1] }), '신청자조건.json': b('{not json') } });
  assert.equal(bad.status, 3, bad.stderr);
  assert.match(bad.stderr, /NOT_JSON 신청자조건\.json/);
  assert.ok(!bad.stderr.includes('DUMMY-PW'));
  assert.equal(fs.existsSync(path.join(root, 'contest', '신청현황.json')), false, '앞 항목도 쓰지 않는다');
  assert.equal(fs.existsSync(path.join(etc, 'secrets', 'workspace.json')), false, '비밀 파일도 쓰지 않는다');
  assert.equal(go({ schema: 'synk-ops-creds/v1', etc: { 'evil.json': b({}) } }).status, 3, '모르는 이름은 거절');
  assert.equal(go({ schema: 'synk-ops-creds/v1', contest: { '../x.json': b({}) } }).status, 3, '경로 탈출은 거절');
  // GC6: 서버에 이미 있는 보존 파일(본것 · 자격판정)은 그대로, 덮는 파일은 바꾼다
  write(path.join(root, 'data', 'opensource', '본것.json'), '{"server":true}');
  write(path.join(root, 'contest', '자격판정.json'), '{"server":true}');
  write(path.join(root, 'contest', '신청현황.json'), '{"old":true}');
  const ok = go({
    schema: 'synk-ops-creds/v1',
    etc: { 'workspace.json': b({ email: 'e', password: 'DUMMY-PW' }), 'telegram.env': b('TELEGRAM_BOT_TOKEN=x\n') },
    contest: { '신청현황.json': b({ items: ['new'] }), '자격판정.json': b({ pc: true }), '멈춤감시.json': b({ pc: true }) },
    metricsConfig: b({ m: 1 }),
    opensourceSeen: b({ pc: true }),
  });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(fs.readFileSync(path.join(root, 'data', 'opensource', '본것.json'), 'utf8'), '{"server":true}');
  assert.equal(fs.readFileSync(path.join(root, 'contest', '자격판정.json'), 'utf8'), '{"server":true}');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'contest', '멈춤감시.json'), 'utf8')), { pc: true }, '없던 보존 파일은 만든다');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'contest', '신청현황.json'), 'utf8')), { items: ['new'] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'home-metrics', '.synk', 'account-metrics', 'config.json'), 'utf8')), { m: 1 });
  assert.equal(fs.readFileSync(path.join(etc, 'secrets', 'telegram.env'), 'utf8'), 'TELEGRAM_BOT_TOKEN=x\n');
  assert.match(ok.stdout, /data\/opensource\/본것\.json 서버 것 둠/);
  assert.match(ok.stdout, /contest\/자격판정\.json 서버 것 둠/);
  assert.ok(!ok.stdout.includes('DUMMY-PW'));
  const 남은임시 = (dir) => fs.readdirSync(dir).filter((n) => n.endsWith('.tmp'));
  assert.deepEqual([...남은임시(path.join(root, 'contest')), ...남은임시(path.join(root, 'data', 'opensource')), ...남은임시(path.join(etc, 'secrets'))], []);
  // GC5: 공유 폴더 쓰기는 runuser로 synk-ops(공유 그룹)가 한다 · 보존은 linkSync(EEXIST면 둠) · 존재 검사 뒤 rename 길이 없다
  assert.match(prep, /runner=\$\(printf '\["runuser","-u","synk-ops","-g","%s","--","%s"\]' "\$SHARED" "\$OPT\/bin\/node"\)/);
  assert.match(sharedJs, /fs\.linkSync\(tmp, dest\)/);
  assert.match(sharedJs, /F\.O_WRONLY \| F\.O_CREAT \| F\.O_EXCL \| NOFOLLOW/);
  assert.doesNotMatch(prep, /keep && fs\.existsSync\(file\)/);
});

test('v2 GC8 받기 키 설치: sshd -t가 실패하면 authorized_keys와 sshd 설정을 모두 설치 전으로 되돌린다', () => {
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  const body = /install_ingest_key\(\) \{[\s\S]*?\n\}/.exec(prep)[0];
  assert.match(body, /for f in "\$ak" "\$conf"; do[\s\S]*?cp -a -- "\$f" "\$bk\/\$\(basename "\$f"\)"; else : > "\$bk\/\$\(basename "\$f"\)\.absent"/);
  assert.match(body, /restore_ingest\(\) \{[\s\S]*?\.absent" \]; then rm -f -- "\$f"[\s\S]*?mv -f -- "\$f\.restore" "\$f"/);
  assert.match(body, /sshd -t \|\| \{ restore_ingest; die/);
  assert.ok(body.indexOf('bk=$(mktemp') < body.indexOf('> "$ak.new"'), '바꾸기 전에 백업한다');
});

test('v2 GC9 · GC10 · GC13 받기: PC 파일 읽기 오류는 덮지 않고 실패, 남은 요약 · 올리기는 다음 회차가 잇고, 응답에 빠진 파일은 누락', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv-v2');
  const 작업본 = path.join(d, 'repo');
  const L = (at, v) => JSON.stringify({ at, kind: '판정', post: 'youtube:A', point: '24h', verdict: v });
  write(path.join(작업본, 'docs', '_ops', '게시성과.jsonl'), `${L('2026-12-01T00:00:00Z', '1')}\n`);
  let files = { 'post-perf/delta.jsonl': `${L('2026-12-02T00:00:00Z', '서버')}\n` };
  let 빠뜨림 = [];
  const 읽기 = (짐) => (짐.mode === 'list'
    ? { present: true, entries: Object.entries(files).map(([rel, b]) => ({ rel, size: Buffer.byteLength(b), mtime: 5000 })) }
    : { files: 짐.rels.filter((rel) => !빠뜨림.includes(rel)).map((rel) => { const b = Buffer.from(files[rel]); return { rel, size: b.length, mtime: 5000, sha256: crypto.createHash('sha256').update(b).digest('hex'), body: b.toString('base64') }; }) });
  let 요약됨 = true;
  let 올림결과 = '실패';
  const 요약들 = [], 올림 = [];
  const 지원사업 = path.join(d, 'grants');
  const 옵션 = {
    작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 지원사업, 읽기,
    요약다시: (root) => { 요약들.push(root); return 요약됨 ? { ok: true } : { ok: false, error: 'EXIT_1' }; },
    올리기: async (root, 경로들) => { 올림.push(경로들); return { 결과: 올림결과, 이유: 'push rejected' }; },
  };
  const 대기 = path.join(작업본, '.tmp', '서버자동화', 'post-perf-pending.json');
  // 1회차: 장부는 썼지만 장부 올리기가 실패 → 1, 남은 표시(요약 · 올리기 남음 — 12-12부터 장부를 먼저 따로 올리고 요약은 그 뒤에 만든다)
  const r1 = await 받기.받기(옵션);
  assert.equal(r1.코드, 1, r1.알림.join(' '));
  assert.equal(JSON.parse(fs.readFileSync(대기, 'utf8')).summaryPending, true);
  assert.equal(JSON.parse(fs.readFileSync(대기, 'utf8')).pushPending, true);
  assert.deepEqual(올림, [['docs/_ops/게시성과.jsonl']], '장부부터 따로 올린다');
  assert.equal(요약들.length, 0);
  // 2회차: 새 줄이 없어도(장부더함 0) 올리기를 다시 한다 → 장부 · 요약 · 두 경로 올리기가 되면 표시를 지운다
  올림결과 = '올림';
  const r2 = await 받기.받기(옵션);
  assert.equal(r2.코드, 0, r2.알림.join(' '));
  assert.equal(올림.length, 3, '남은 올리기를 다시 한다');
  assert.deepEqual(올림.slice(1), [['docs/_ops/게시성과.jsonl'], ['docs/_ops/게시성과.jsonl', 'docs/마케팅/게시성과.md']]);
  assert.equal(요약들.length, 1);
  assert.equal(fs.existsSync(대기), false);
  // 요약이 실패하면 올리기 전에 멈추고 다음 회차가 요약부터 다시 한다
  files = { 'post-perf/delta.jsonl': `${L('2026-12-02T00:00:00Z', '서버')}\n${L('2026-12-03T00:00:00Z', '서버2')}\n` };
  요약됨 = false;
  const r3 = await 받기.받기(옵션);
  assert.equal(r3.코드, 1);
  assert.equal(올림.length, 4, '요약이 안 되면 요약은 올리지 않는다 — 장부만 먼저 올린다');
  assert.deepEqual(올림.at(-1), ['docs/_ops/게시성과.jsonl']);
  assert.equal(JSON.parse(fs.readFileSync(대기, 'utf8')).summaryPending, true);
  assert.equal(JSON.parse(fs.readFileSync(대기, 'utf8')).ledgerPushed, true);
  요약됨 = true;
  const r4 = await 받기.받기(옵션);
  assert.equal(r4.코드, 0, r4.알림.join(' '));
  assert.equal(올림.length, 5, '이미 올린 장부는 따로 다시 올리지 않는다');
  assert.deepEqual(올림.at(-1), ['docs/_ops/게시성과.jsonl', 'docs/마케팅/게시성과.md']);
  assert.equal(fs.existsSync(대기), false);
  // 미리 보기는 남은 일을 하지 않는다
  write(대기, JSON.stringify({ summaryPending: true, pushPending: true }));
  const 미리 = await 받기.받기({ ...옵션, 미리보기: true });
  assert.equal(미리.요약.남은게시일, '있음(미리 보기라 하지 않음)');
  assert.equal(요약들.length, 3);
  fs.rmSync(대기);
  // GC9: PC 자격판정.json을 읽지 못하면(폴더 · 권한) 빈 목록에 합쳐 덮지 않고 실패로 남긴다
  fs.mkdirSync(path.join(지원사업, '자격판정.json'), { recursive: true });
  files = { 'contest/자격판정.json': JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { a: { checkedAt: '2026-12-01T00:00:00Z' } } }) };
  const r5 = await 받기.받기(옵션);
  assert.equal(r5.코드, 1);
  assert.ok(r5.요약.실패.some((x) => x.startsWith('contest/자격판정.json(')), JSON.stringify(r5.요약));
  assert.ok(fs.statSync(path.join(지원사업, '자격판정.json')).isDirectory(), '그 자리는 건드리지 않는다');
  // GC13: 요청한 파일이 응답에 빠지면 누락 · 1
  files = { 'sns-health/summary.json': '{"generatedAt":"2026-12-04T00:00:00Z"}', 'site-visits/summary.json': '{"generatedAt":"2026-12-04T00:00:00Z"}' };
  빠뜨림 = ['site-visits/summary.json'];
  const r6 = await 받기.받기(옵션);
  assert.equal(r6.코드, 1);
  assert.deepEqual(r6.요약.누락, ['site-visits/summary.json(NOT_RETURNED)']);
  // 서버 한 번 읽기 상한(2000개)을 넘는 고름은 처음부터 누락(COUNT)
  const 많음 = 받기.받을목록([0, 1, 2].map((i) => ({ rel: `reaction-report/r${i}.jsonl`, size: 1, mtime: 1 })), { 자리: {} }, { 파일수상한: 2 });
  assert.equal(많음.받을.length, 2);
  assert.deepEqual(많음.누락, ['reaction-report/r2.jsonl(COUNT)']);
  assert.equal(받기.기본.파일수상한, 2000);
});

test('v2 GA3 README: 옛 PC 예약을 끄기 전에 origin/master 반영까지 확인한다', () => {
  const readme = fs.readFileSync(path.join(OPS, 'README.md'), 'utf8');
  // 3차 GA9: 커밋 시각이 아니라 원격 파일 본문을 직접 본다
  assert.match(readme, /git fetch origin master && git show origin\/master:docs\/_ops\/게시성과\.jsonl \| tail -n 5/);
  assert.doesNotMatch(readme, /git log -1 [^\n`]*origin\/master -- docs\/_ops\/게시성과\.jsonl/);
  assert.match(readme, /post-perf-pending\.json/);
});

test('v2 GC16 작업실예약: 자격 파일 읽기 오류와 JSON 형식 오류를 나눠 알린다', (t) => {
  const 예약 = require('../tools/작업실예약.js');
  const d = tmp(t, 'cred-v2');
  fs.mkdirSync(path.join(d, 'dir.json'));
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: path.join(d, 'dir.json') }, () => {
    assert.throws(() => 예약.readCredential(), (e) => /읽기 (오류|권한 없음) E[A-Z]+/.test(e.message) && !/JSON 아님/.test(e.message));
  });
  const broken = write(path.join(d, 'broken.json'), '{"email":');
  withEnv({ SYNK_WORKSPACE_CREDENTIAL_FILE: broken }, () => { assert.throws(() => 예약.readCredential(), /JSON 아님/); });
  const src = fs.readFileSync(path.join(REPO, 'tools', '작업실예약.js'), 'utf8');
  assert.match(src, /code === 'EACCES' \|\| code === 'EPERM' \? `읽기 권한 없음 \$\{code\}`/);
});

// ---------- 3차 검수(server-ops-24h-20261204-v3) P1 회귀 ----------

const 셸함수 = (src, name) => new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?\\n\\}`, 'm').exec(src)[0];
const 원격본 = (files, mtime = 5000) => (짐) => (짐.mode === 'list'
  ? { present: true, entries: Object.entries(files).map(([rel, b]) => ({ rel, size: Buffer.byteLength(b), mtime: typeof mtime === 'function' ? mtime(rel) : mtime })) }
  : { files: 짐.rels.map((rel) => { const b = Buffer.from(files[rel]); return { rel, size: b.length, mtime: typeof mtime === 'function' ? mtime(rel) : mtime, sha256: crypto.createHash('sha256').update(b).digest('hex'), body: b.toString('base64') }; }) });

test('v3 GA1 post-perf delta: 4MB 넘으면 delta-NNN.jsonl 조각으로 나누고 남는 조각은 치우며, PC 받기는 조각을 순서대로 모두 합친다', async (t) => {
  const { 델타내보내기, 델타조각상한 } = await imp('tools/서버자동화/lib/작업.mjs');
  assert.equal(델타조각상한, 4 * 1024 * 1024);
  const d = tmp(t, 'delta-chunk');
  const extra = path.join(d, 'extra.jsonl');
  const out = path.join(d, 'exports', 'delta.jsonl');
  const L = (i) => JSON.stringify({ at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), kind: '판정', post: `youtube:${i}`, point: '24h', verdict: 'x'.repeat(40) });
  write(extra, Array.from({ length: 10 }, (_, i) => L(i)).join('\n') + '\n');
  // 작은 상한으로 나눔을 본다: 조각마다 상한 이하, 이어 붙이면 원래 줄 그대로
  assert.equal(델타내보내기(extra, out, 300), 10);
  const 조각 = fs.readdirSync(path.dirname(out)).sort();
  assert.ok(조각.length > 1 && 조각.every((f) => /^delta-\d{3}\.jsonl$/.test(f)), 조각.join(','));
  for (const f of 조각) assert.ok(fs.statSync(path.join(path.dirname(out), f)).size <= 300, f);
  assert.deepEqual(조각.map((f) => fs.readFileSync(path.join(path.dirname(out), f), 'utf8')).join('').trim().split('\n'), Array.from({ length: 10 }, (_, i) => L(i)));
  // 줄어 상한 안에 들면 delta.jsonl 하나만 남고 옛 조각은 치운다
  write(extra, `${L(0)}\n`);
  assert.equal(델타내보내기(extra, out, 300), 1);
  assert.deepEqual(fs.readdirSync(path.dirname(out)), ['delta.jsonl']);
  // 다시 커지면 delta.jsonl도 치운다
  write(extra, Array.from({ length: 10 }, (_, i) => L(i)).join('\n') + '\n');
  델타내보내기(extra, out, 300);
  assert.ok(!fs.readdirSync(path.dirname(out)).includes('delta.jsonl'));

  // PC 받기: delta-001 · delta-002를 모두 받아 장부에 합친다
  const 받기 = require('../tools/서버자동화/받기.cjs');
  assert.ok(받기.받을칸인가('post-perf/delta-001.jsonl') && 받기.받을칸인가('post-perf/delta.jsonl'));
  assert.ok(!받기.받을칸인가('post-perf/delta-x.jsonl'));
  const 작업본 = path.join(d, 'repo');
  const ledger = write(path.join(작업본, 'docs', '_ops', '게시성과.jsonl'), `${L(0)}\n`);
  const files = { 'post-perf/delta-001.jsonl': `${L(1)}\n${L(2)}\n`, 'post-perf/delta-002.jsonl': `${L(3)}\n` };
  const r = await 받기.받기({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기: 원격본(files), 요약다시: () => ({ ok: true }), 올리기: async () => ({ 결과: '올림' }) });
  assert.equal(r.코드, 0, r.알림.join(' '));
  assert.deepEqual(fs.readFileSync(ledger, 'utf8').trim().split('\n'), [L(0), L(1), L(2), L(3)]);
});

test('v3 GA2 · GA3 주노드준비.sh: 공개키만 없으면 개인키로 다시 만들고, 설치 중 어느 줄이 실패해도 되돌리며, clear-off는 키를 본 뒤에만 off를 지운다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const d = tmp(t, 'primary-v3');
  const bin = path.join(d, 'bin');
  const log = path.join(d, 'log.txt');
  실행파일(path.join(bin, 'id'), '#!/bin/sh\necho 0\n');
  실행파일(path.join(bin, 'hostname'), '#!/bin/sh\necho p\n');
  실행파일(path.join(bin, 'install'), '#!/bin/sh\nfor a; do last=$a; done\nmkdir -p "$last"\n');
  실행파일(path.join(bin, 'chown'), `#!/bin/sh\nif [ -n "$FAILCHOWN" ]; then case "$*" in *standby_ingest_key*) exit 1;; esac; fi\nexit 0\n`);
  실행파일(path.join(bin, 'python3'), '#!/bin/sh\nexit 0\n');
  실행파일(path.join(bin, 'systemd-analyze'), '#!/bin/sh\nexit 0\n');
  실행파일(path.join(bin, 'systemctl'), `#!/bin/sh\necho "systemctl $*" >> "${셸경로(log)}"\nexit 0\n`);
  실행파일(path.join(bin, 'ssh-keygen'), '#!/bin/sh\ncase " $* " in *" -y "*) echo "ssh-ed25519 AAAAREGENERATED";; *) exit 9;; esac\n');
  const opt = path.join(d, 'opt'), etc = path.join(d, 'etc'), units = path.join(d, 'units'), bk = path.join(d, 'bk');
  fs.mkdirSync(units, { recursive: true });
  fs.mkdirSync(bk);
  const sh = fs.readFileSync(path.join(OPS, 'primary', '주노드준비.sh'), 'utf8')
    .replace(/^OPT=.*$/m, `OPT="${셸경로(opt)}"`).replace(/^ETC=.*$/m, `ETC="${셸경로(etc)}"`).replace(/^UNITS=.*$/m, `UNITS="${셸경로(units)}"`)
    .replace('/root/.synk-ops-primary-backup.XXXXXXXX', `${셸경로(bk)}/b.XXXXXXXX`);
  const b64 = (s) => Buffer.from(s).toString('base64');
  const vars = { SYNK_PY_B64: b64('print(1)\n'), SYNK_SVC_B64: b64('[Service]\nNEW\n'), SYNK_TIMER_B64: b64('[Timer]\nNEW\n'), SYNK_KNOWN_B64: b64(`10.77.0.3 ssh-ed25519 ${'A'.repeat(68)}\n`) };
  const go = (args, env = {}) => spawnSync(gitBash(), ['-s', '--', ...args.split(' ')], { input: `PATH="${셸경로(bin)}:$PATH"\n${sh.replace(/^#!.*\n/, '')}`, encoding: 'utf8', env: { ...process.env, ...vars, ...env } });
  // 기존 설치(옛 단위) + 개인키만 되살림
  write(path.join(units, 'synk-ops-post-perf-export.service'), 'OLD-SVC\n');
  write(path.join(etc, 'standby_ingest_key'), 'PRIVATE');
  const 됨 = go('install');
  assert.equal(됨.status, 0, `${됨.stdout}\n${됨.stderr}`);
  assert.equal(fs.readFileSync(path.join(etc, 'standby_ingest_key.pub'), 'utf8').trim(), 'ssh-ed25519 AAAAREGENERATED', 'ssh-keygen -y로 공개키를 다시 만든다');
  assert.match(됨.stdout, /PUBKEY=ssh-ed25519 AAAAREGENERATED/);
  // 백업 뒤 중간 줄(키 chown)이 set -e로 실패 → 설치 전 파일로 되돌리고 daemon-reload 뒤 실패
  write(path.join(units, 'synk-ops-post-perf-export.service'), 'OLD-SVC\n');
  fs.rmSync(path.join(opt, 'post-perf-export.py'));
  fs.writeFileSync(log, '');
  const 실패 = go('install', { FAILCHOWN: '1' });
  assert.notEqual(실패.status, 0);
  assert.match(실패.stderr, /설치 중 실패[\s\S]*되돌렸다/);
  assert.equal(fs.readFileSync(path.join(units, 'synk-ops-post-perf-export.service'), 'utf8'), 'OLD-SVC\n', '바꾼 단위를 되돌린다');
  assert.equal(fs.existsSync(path.join(opt, 'post-perf-export.py')), false, '없던 파일은 다시 없앤다');
  assert.match(fs.readFileSync(log, 'utf8'), /systemctl daemon-reload/);
  assert.deepEqual(fs.readdirSync(bk), [], '백업 폴더를 남기지 않는다');
  // GA3: off가 있고 known_hosts가 없으면 clear-off 시험은 실패하고 off는 그대로다
  write(path.join(etc, 'off'), '');
  fs.rmSync(path.join(etc, 'known_hosts'), { force: true });
  const 시험 = go('run-now clear-off');
  assert.notEqual(시험.status, 0);
  assert.match(시험.stderr, /known_hosts/);
  assert.ok(fs.existsSync(path.join(etc, 'off')), '실패한 시험이 사람이 둔 꺼짐 표시를 지우지 않는다');
});

test('v3 GA4 · GA5 스냅샷: 10분 넘게 미래면 SNAPSHOT_FUTURE, 받을 자리가 일반 파일이 아니면 DEST_NOT_FILE, 미래로 오염된 기존 파일은 새 정상 파일로 바꾼다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const d = tmp(t, 'ingest-v3');
  const inbox = path.join(d, 'inbox');
  fs.mkdirSync(inbox);
  const check = path.join(OPS, 'bin', '스냅샷검사.mjs');
  const good = (at) => ({ checkedAt: new Date(at).toISOString(), appRunning: true, channels: [{ id: 'c', platform: 'youtube' }], entries: [], posts: [], snapshots: [] });
  const now = Date.parse('2026-12-04T00:00:00Z');
  const f = write(path.join(d, 's.json'), JSON.stringify(good(now + 11 * 60_000)));
  const 미래 = spawnSync(process.execPath, [check, f], { encoding: 'utf8', env: { ...process.env, SYNK_OPS_NOW: String(now) } });
  assert.equal(미래.status, 3);
  assert.match(미래.stderr, /SNAPSHOT_FUTURE/);
  write(f, JSON.stringify(good(now + 9 * 60_000)));
  assert.equal(spawnSync(process.execPath, [check, f], { env: { ...process.env, SYNK_OPS_NOW: String(now) } }).status, 0, '10분 안은 받는다');
  const 폴더 = spawnSync(process.execPath, [check, d], { encoding: 'utf8' });
  assert.equal(폴더.status, 5);
  assert.match(폴더.stderr, /SNAPSHOT_NOT_FILE/);

  const sh = path.join(OPS, 'bin', '스냅샷받기.sh');
  const bin = path.join(d, 'bin');
  if (process.platform === 'win32') 실행파일(path.join(bin, 'flock'), '#!/bin/sh\nexit 0\n');
  const go = (input) => spawnSync(gitBash(), [sh], { input, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, SYNK_OPS_INBOX: inbox.replace(/\\/g, '/'), SYNK_OPS_NODE: process.execPath.replace(/\\/g, '/') }, encoding: 'utf8' });
  const dest = path.join(inbox, 'post-perf-snapshot.json');
  // 주 노드 시계가 한 시간 앞섰을 때 들어온 파일 → 시계를 고친 뒤의 정상 파일이 덮는다
  write(dest, JSON.stringify(good(Date.now() + 3600_000)));
  const 정상 = good(Date.now());
  const r = go(JSON.stringify(정상));
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /skipped=older/);
  assert.equal(JSON.parse(fs.readFileSync(dest, 'utf8')).checkedAt, 정상.checkedAt);
  // 받을 자리가 디렉터리면 멈추고, 임시 파일을 그 안으로 옮기지 않는다
  fs.rmSync(dest);
  fs.mkdirSync(dest);
  const 막힘 = go(JSON.stringify(good(Date.now())));
  assert.equal(막힘.status, 1);
  assert.match(막힘.stderr, /DEST_NOT_FILE/);
  assert.deepEqual(fs.readdirSync(dest), []);
  assert.match(fs.readFileSync(sh, 'utf8'), /mv -fT -- "\$tmp" "\$DEST"/);
});

test('v3 GA6 잠금: 낡은 .reap · 죽은 잠금은 고유 이름으로 옮긴 뒤 같은 파일일 때만 지우고, 흔적을 남기지 않는다', async (t) => {
  const { 잠그기 } = await imp('tools/서버자동화/lib/공통.mjs');
  const d = tmp(t, 'reap-v3');
  const f = path.join(d, 'repo.lock');
  write(f, JSON.stringify({ pid: 2147483646, at: new Date().toISOString(), token: 'dead' }));
  write(`${f}.reap`, JSON.stringify({ pid: 2147483646, at: new Date().toISOString(), token: 'old-reaper' }));
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(`${f}.reap`, old, old);
  const 풀기 = 잠그기(f);
  assert.ok(풀기);
  assert.deepEqual(fs.readdirSync(d), ['repo.lock'], '.reap · .dead.* 무덤을 남기지 않는다');
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).pid, process.pid);
  풀기();
  assert.deepEqual(fs.readdirSync(d), []);
  const src = fs.readFileSync(path.join(OPS, 'lib', '공통.mjs'), 'utf8');
  assert.match(src, /const 무덤이름 = \(file\) => `\$\{file\}\.dead\.\$\{process\.pid\}\.\$\{crypto\.randomBytes\(6\)\.toString\('hex'\)\}`/);
  assert.match(src, /if \(moved\.ino === st\.ino && moved\.dev === st\.dev\) fs\.unlinkSync\(grave\);\n\s*else 되돌리기\(grave, reap\);/);
});

test('v3 GA7 opensource 올리기: runId와 본문 해시가 맞을 때만 그 바이트를 내보내고, 같은 날 재수집 보고는 PC가 최신으로 바꾼다', async (t) => {
  const { 실행, 수집회차 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 원자JSON } = await imp('tools/서버자동화/lib/공통.mjs');
  const { p, deps } = await 환경(t, 'oss-v3');
  const 날 = '2026-12-04';
  const 날폴더 = path.join(p.data, 'opensource', 날);
  write(path.join(날폴더, '보고.md'), '# 첫 보고');
  write(path.join(날폴더, '합침.json'), '{"fit":[1]}');
  const runId = 수집회차(날폴더, 날, '2026-12-04T22:40:00.000Z');
  원자JSON(path.join(p.state, 'opensource-collected.json'), { collectedDate: 날, collectedAt: 'x', runId });
  // 재수집이 새 보고를 썼지만 수집 상태는 아직 옛 runId → 엇갈림: 올리지도 내보내지도 않는다
  write(path.join(날폴더, '보고.md'), '# 재수집 보고');
  const calls = [];
  const run = async (cmd, args) => { calls.push(args[1]); return { code: 0, out: '', err: '' }; };
  const now = Date.parse('2026-12-04T23:30:00Z');
  const 엇갈림 = await 실행('opensource', { mode: '올리기' }, { ...deps, run, now: () => now });
  assert.equal(엇갈림.결과.status, 'skipped');
  assert.equal(엇갈림.결과.code, 'RUN_MISMATCH');
  assert.deepEqual(calls, []);
  assert.equal(fs.existsSync(path.join(p.exports, 'opensource', 날, '보고.md')), false);
  // 수집이 새 runId를 적은 뒤에는 그 본문 그대로 내보내고 올린다
  const runId2 = 수집회차(날폴더, 날, '2026-12-04T23:00:00.000Z');
  원자JSON(path.join(p.state, 'opensource-collected.json'), { collectedDate: 날, collectedAt: 'y', runId: runId2 });
  const 됨 = await 실행('opensource', { mode: '올리기' }, { ...deps, run, now: () => now + 60_000 });
  assert.equal(됨.결과.status, 'ok', JSON.stringify(됨.결과));
  assert.deepEqual(calls, ['올리기']);
  assert.equal(fs.readFileSync(path.join(p.exports, 'opensource', 날, '보고.md'), 'utf8'), '# 재수집 보고');

  // PC 받기: opensource/는 본문이 바뀌면 최신으로 바꾸고, path/는 기존을 지킨다
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'oss-recv-v3');
  const 집 = path.join(d, 'home');
  const 작업본 = path.join(d, 'repo');
  const pc보고 = write(path.join(집, 'Documents', 'SYNK-보관함', '오픈소스조사', 날, '보고.md'), '# 첫 보고');
  const pcPath = write(path.join(작업본, '.tmp', 'path자료', 날, '원문대조_0300.md'), 'PC 것');
  const files = { [`opensource/${날}/보고.md`]: '# 재수집 보고', [`path/${날}/원문대조_0300.md`]: '서버 것' };
  const 옵션 = { 작업본, 집, 로컬: path.join(d, 'local'), 읽기: 원격본(files, Date.now() + 60_000) };
  const r = await 받기.받기(옵션);
  assert.equal(r.코드, 0, r.알림.join(' '));
  assert.equal(fs.readFileSync(pc보고, 'utf8'), '# 재수집 보고', '같은 날 재수집 보고는 최신으로 바꾼다');
  assert.equal(fs.readFileSync(pcPath, 'utf8'), 'PC 것', 'path/는 기존을 지킨다');
  const 또 = await 받기.받기(옵션);
  assert.equal(또.요약.이미받음, 1, '바꾼 opensource 보고는 다시 받지 않는다(크기가 다른 path/ PC 파일은 받아도 지킨다)');
  assert.equal(fs.readFileSync(pcPath, 'utf8'), 'PC 것');
});

test('v3 GA8 장부 병합: 기존 줄의 완전 중복은 마지막 출현을 남겨 [A, B, A]의 승자 A를 지킨다', () => {
  const { 시간순병합 } = require('../tools/서버자동화/lib/장부병합.cjs');
  const A = JSON.stringify({ at: '2026-12-01T00:00:00Z', kind: '판정', post: 'youtube:P', point: '24h', verdict: 'A' });
  const B = JSON.stringify({ at: '2026-12-01T00:00:00Z', kind: '판정', post: 'youtube:P', point: '24h', verdict: 'B' });
  const C = JSON.stringify({ at: '2026-12-02T00:00:00Z', kind: '판정', post: 'youtube:Q', point: '24h', verdict: 'C' });
  const r = 시간순병합([A, B, A], [C]).줄;
  assert.deepEqual(r, [B, A, C]);
  const 마지막P = r.filter((l) => JSON.parse(l).post === 'youtube:P').pop();
  assert.equal(JSON.parse(마지막P).verdict, 'A');
});

test('v3 GA10 · GA11 가리기: 이스케이프한 따옴표 뒤까지 값을 가리고, 텔레그램 글은 보내기 전에 늘 가린다', async (t) => {
  const { 가리기 } = await imp('tools/서버자동화/lib/공통.mjs');
  assert.equal(가리기(String.raw`{"password":"a\" tail","x":1}`), '{"password":[가림],"x":1}');
  assert.equal(가리기(String.raw`token='a\' b' z`), 'token=[가림] z');
  const { 맥락, 텔레그램보내기 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, env } = await 환경(t, 'tg-v3');
  let 보낸글 = null;
  const c = 맥락({ p, env, log: () => {}, run: async (cmd, args) => { 보낸글 = fs.readFileSync(args[args.indexOf('--파일') + 1], 'utf8'); return { code: 0, out: '{"ok":true}\n', err: '' }; } });
  const r = await 텔레그램보내기(c, '· path-diff: 원문을 못 받음 https://x.example/a?token=SEKRET123&b=1');
  assert.equal(r.ok, true);
  assert.ok(보낸글 && !보낸글.includes('SEKRET123'), 보낸글);
  assert.match(보낸글, /token=\[가림\]/);
});

test('v3 GB1 서버준비.sh: 멈춤은 off 유무와 상관없이 off.install을 두고, 꺼져 있던 설치가 실패해도 켜기를 막으며, 다시 켬은 설치 전 꺼짐을 지킨다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  const d = tmp(t, 'pause-v3');
  const etc = 셸경로(path.join(d, 'etc'));
  const 틀 = [
    `ETC="${etc}"; SHARED=x; SECRETS="${etc}/secrets"; CRED_NAMES=()`,
    'say() { echo "$*"; }; die() { echo "ERROR $*" >&2; exit 1; }; timers() { echo t1; }; wait_services() { :; }',
    'getent() { :; }; groupadd() { :; }; chown() { :; }; install() { for a; do l=$a; done; mkdir -p "$l"; }; systemctl() { echo "systemctl $*"; }',
    ...['mark_off', 'pause_install', 'resume_install', 'enable_all'].map((n) => 셸함수(prep, n)),
  ].join('\n');
  const go = (body) => spawnSync(gitBash(), ['-c', `set -euo pipefail\n${틀}\n${body}`], { encoding: 'utf8' });
  // 꺼져 있던(off) 상태에서 설치가 멈춤 뒤 실패 → off.install이 남아 켜기가 막힌다
  fs.mkdirSync(path.join(d, 'etc'), { recursive: true });
  fs.writeFileSync(path.join(d, 'etc', 'off'), '');
  const 멈춤 = go('pause_install');
  assert.equal(멈춤.status, 0, 멈춤.stderr);
  assert.ok(fs.existsSync(path.join(d, 'etc', 'off.install')), 'off가 있어도 off.install을 둔다');
  const 켜기 = go('enable_all');
  assert.notEqual(켜기.status, 0);
  assert.match(켜기.stderr, /off\.install/);
  // 다시 하는 멈춤은 설치 전 상태(was-off)를 바꾸지 않고, 다시 켬은 off를 남긴 채 off.install만 지운다
  assert.equal(go('pause_install').status, 0);
  const 다시켬 = go('resume_install');
  assert.equal(다시켬.status, 0, 다시켬.stderr);
  assert.ok(fs.existsSync(path.join(d, 'etc', 'off')), '설치 전에 꺼져 있었으면 꺼진 채 둔다');
  assert.equal(fs.existsSync(path.join(d, 'etc', 'off.install')), false);
  assert.doesNotMatch(다시켬.stdout, /systemctl start/);
  // 켜져 있던 상태: 멈춤 → 다시 켬은 off · off.install을 모두 지우고 타이머를 다시 켠다
  fs.rmSync(path.join(d, 'etc', 'off'));
  assert.equal(go('pause_install').status, 0);
  assert.ok(fs.existsSync(path.join(d, 'etc', 'off')) && fs.existsSync(path.join(d, 'etc', 'off.install')));
  const 켬 = go('resume_install');
  assert.equal(켬.status, 0, 켬.stderr);
  assert.ok(!fs.existsSync(path.join(d, 'etc', 'off')) && !fs.existsSync(path.join(d, 'etc', 'off.install')));
});

test('v3 GB4 받기: 장부를 바꾸기 직전에 남은 일 표시를 먼저 적어, 장부 교체 직후 멈춰도 다음 회차가 요약 · 올리기를 다시 한다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'pending-v3');
  const 작업본 = path.join(d, 'repo');
  const L = (at, v) => JSON.stringify({ at, kind: '판정', post: 'youtube:A', point: '24h', verdict: v });
  const ledger = write(path.join(작업본, 'docs', '_ops', '게시성과.jsonl'), `${L('2026-12-01T00:00:00Z', '1')}\n`);
  const 대기 = path.join(작업본, '.tmp', '서버자동화', 'post-perf-pending.json');
  const c = { 자리: { 게시장부: ledger, 게시잠금: path.join(작업본, 'output', '게시성과', '잠금'), 게시대기: 대기 } };
  // 장부 교체(rename)가 일어나는 순간 이미 표시가 있어야 한다 — 그 순간에 멈춘 것으로 본다
  const rename = fs.renameSync;
  let 교체때표시 = null;
  t.after(() => { fs.renameSync = rename; });
  fs.renameSync = (a, b) => {
    if (b === ledger) { 교체때표시 = 받기.대기읽기(대기); rename(a, b); throw Object.assign(new Error('멈춤'), { code: 'EINTR' }); }
    return rename(a, b);
  };
  assert.throws(() => 받기.장부쓰기(c, Buffer.from(`${L('2026-12-02T00:00:00Z', '2')}\n`)), /멈춤/);
  fs.renameSync = rename;
  assert.equal(fs.readFileSync(ledger, 'utf8').trim().split('\n').length, 2, '실제 교체 직후 중단');
  assert.equal(교체때표시?.summaryPending, true);
  assert.equal(교체때표시?.pushPending, true);
  const 풀린잠금 = require('../tools/lib/게시성과잠금.js').잡기(path.join(작업본, 'output', '게시성과', '잠금'), { 다시: 1 });
  assert.ok(풀린잠금, '잠금은 풀린다');
  풀린잠금.풀기();
  // 다음 회차(받을 것 없음)가 표시를 보고 요약 · 올리기를 다시 한다
  const 요약들 = [], 올림 = [];
  const r = await 받기.받기({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기: 원격본({}), 요약다시: (root) => { 요약들.push(root); return { ok: true }; }, 올리기: async (root) => { 올림.push(root); return { 결과: '올림' }; } });
  assert.equal(r.코드, 0);
  assert.deepEqual(요약들, [작업본]);
  assert.deepEqual(올림, [작업본, 작업본], '장부를 먼저 따로 올리고 요약과 함께 한 번 더(12-12)');
  assert.equal(fs.existsSync(대기), false);
});

test('12-12 받기 남은일: 장부부터 따로 올리고, 생성물 바탕을 origin 판으로 맞추면 요약을 다시 만들어 올린다 · 못 맞추면 장부만 올리고 멈춘다 · 요약 잠김을 알린다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv-ledger-first');
  const 작업본 = path.join(d, 'repo');
  write(path.join(작업본, 'docs', '_ops', '게시성과.jsonl'), '');
  const 올림 = [], 요약들 = [], 맞춤 = [], 요약때 = [];
  let 맞춤결과 = { 결과: '바쁨', 바꿈: [], 건너뜀: [] };
  let 요약결과 = { ok: true };
  let 올림결과 = '올림';
  // 잠금은 OS가 쥔다(12-13) — 같은 프로세스가 한 번 더 잡아 보면 받기가 쥐었는지 안다
  const 잠금모듈 = require('../tools/lib/게시성과잠금.js');
  const 잠겼나 = () => { const l = 잠금모듈.잡기(c.자리.게시잠금, { 다시: 1 }); if (!l) return true; l.풀기(); return false; };
  const c = 받기.설정({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'),
    요약다시: (root, 덧) => { 요약들.push(root); 요약때.push({ 넘김: 덧?.잠금 ?? null, 잠김: 잠겼나() }); return 요약결과; },
    올리기: async (root, 경로들) => { 올림.push(경로들); return { 결과: 올림결과, 이유: 'origin 위에 얹지 못한 경로가 있다' }; },
    바탕맞추기: (root, 경로들, 지킬것) => { 맞춤.push({ root, 경로들, 지킬것, 잠금있음: 잠겼나() }); return 맞춤결과; } });
  const 장부 = ['docs/_ops/게시성과.jsonl'];
  const 두경로 = ['docs/_ops/게시성과.jsonl', 'docs/마케팅/게시성과.md'];
  const 실사 = 'docs/마케팅/제작양식/PULSE_실사학습.json';
  const 표시 = () => 받기.대기읽기(c.자리.게시대기);
  // 1) 장부 올리기가 실패하면 바탕 맞추기 · 요약까지 가지 않는다
  write(c.자리.게시대기, JSON.stringify({ summaryPending: false, pushPending: true, lines: 3 }));
  올림결과 = '멈춤';
  let 요약 = {}, 알림 = [];
  assert.equal(await 받기.남은일(c, 요약, 알림, 0), false);
  assert.deepEqual([올림, 맞춤.length, 요약들.length], [[장부], 0, 0]);
  assert.match(알림.join(' '), /게시 성과 장부를 origin에 올리지 못했습니다\(멈춤\(origin 위에 얹지 못한 경로가 있다\)\)/);
  assert.equal(표시().ledgerPushed, undefined);
  // 2) 장부는 올렸는데 바탕 맞추기가 바쁨 — 표시에 장부 올림을 적고 멈춘다(요약 · 생성물은 다음 회차)
  올림결과 = '올림';
  요약 = {}; 알림 = [];
  assert.equal(await 받기.남은일(c, 요약, 알림, 0), false);
  assert.deepEqual(올림, [장부, 장부]);
  assert.equal(맞춤.length, 1);
  assert.equal(맞춤[0].root, 작업본);
  assert.deepEqual(맞춤[0].경로들, ['docs/마케팅/게시성과.md', 실사]);
  assert.equal(맞춤[0].지킬것('docs/마케팅/게시성과.md', Buffer.from('x')), false, '요약은 늘 도구 몫');
  assert.equal(맞춤[0].지킬것(실사, Buffer.from('x')), true, '도구가 쓴 기록이 없는 실사 학습은 지킨다');
  assert.equal(맞춤[0].잠금있음, true, '바탕은 게시 성과 잠금 안에서 맞춘다(GPT GA1 · 카본 A1)');
  assert.equal(잠겼나(), false, '맞춘 뒤 잠금을 푼다');
  assert.equal(요약들.length, 0);
  assert.equal(표시().ledgerPushed, true);
  assert.equal(표시().summaryPending, true, '장부를 올렸으면 요약을 다시 만들 일로 적는다(GPT GA4)');
  assert.match(알림.join(' '), /바탕을 origin 판으로 맞추지 못했습니다\(바쁨\)/);
  // 3) 다음 회차: 장부는 따로 다시 올리지 않고, 바탕을 맞춰 바뀐 생성물이 있으면 요약이 이미 됐어도 다시 만든 뒤 올린다
  맞춤결과 = { 결과: '맞춤', 바꿈: ['docs/마케팅/게시성과.md'], 건너뜀: [] };
  요약 = {}; 알림 = [];
  assert.equal(await 받기.남은일(c, 요약, 알림, 0), true, 알림.join(' '));
  assert.deepEqual(올림, [장부, 장부, 두경로]);
  assert.deepEqual(요약들, [작업본], '옛 바탕 위에서 만든 요약을 origin 판 위에서 다시 만든다');
  assert.equal(요약.생성물바탕, '맞춤(docs/마케팅/게시성과.md)');
  assert.equal(표시(), null);
  // 바탕 맞추기부터 요약 다시 만들기까지 잠금 하나를 쥐고, 그 잠금(손잡이)을 자식에게 넘긴다(GPT GA6 — 사이에 풀면 남이 잡아 자식이 75로 끝났다)
  assert.match(String(요약때[0].넘김?.token), new RegExp(`^${process.pid}:\\d+:받기$`));
  assert.ok(Number.isInteger(요약때[0].넘김?.fd), '자식에게 넘길 손잡이');
  assert.equal(요약때[0].잠김, true, '요약을 만드는 동안 받기의 잠금이 그대로 있다');
  assert.equal(요약때[0].넘김.열림, false, '끝나면 받기가 잠금을 푼다');
  assert.equal(잠겼나(), false, '끝나면 잠금을 푼다');
  // 4) 요약이 잠금으로 건너뛰면(게시성과.js 종료 75 → LOCKED) 요약 · 생성물은 올리지 않고 잠김을 알린다 · 표시는 남는다
  맞춤결과 = { 결과: '그대로', 바꿈: [], 건너뜀: [] };
  요약결과 = { ok: false, error: 'LOCKED' };
  write(c.자리.게시대기, JSON.stringify({ summaryPending: true, pushPending: true, lines: 1 }));
  요약 = {}; 알림 = [];
  assert.equal(await 받기.남은일(c, 요약, 알림, 1), false);
  assert.deepEqual(올림, [장부, 장부, 두경로, 장부]);
  assert.match(요약.게시성과요약, /잠김/);
  assert.match(알림.join(' '), /요약을 다시 만들지 못했습니다\(잠김/);
  assert.equal(표시().summaryPending, true);
  // 6) 옛 판이 잠김을 「다시 만듦」으로 적고 남긴 표시({ summaryPending: false, pushPending: true })는 바탕이 이미 origin 판이어도
  //    장부를 올린 뒤 요약을 다시 만들어 올린다(GPT GA4 — 12-12 23:23 실제 표시가 이 꼴이었다)
  요약결과 = { ok: true };
  맞춤결과 = { 결과: '그대로', 바꿈: [], 건너뜀: [] };
  write(c.자리.게시대기, JSON.stringify({ summaryPending: false, pushPending: true, lines: 907, summaryAt: '2026-12-12T14:23:54.968Z' }));
  올림.length = 0; 요약들.length = 0;
  요약 = {}; 알림 = [];
  assert.equal(await 받기.남은일(c, 요약, 알림, 0), true, 알림.join(' '));
  assert.deepEqual(올림, [장부, 두경로]);
  assert.deepEqual(요약들, [작업본]);
  assert.equal(표시(), null);
  // 7) 다른 판정 실행이 게시 성과 잠금을 쥐고 있으면 바탕을 맞추지 않고(생성물을 덮지 않고) 바쁨으로 멈춘다(GPT GA1 · 카본 A1)
  write(c.자리.게시대기, JSON.stringify({ summaryPending: true, pushPending: true, lines: 1, ledgerPushed: true }));
  const 남의잠금 = 잠금모듈.잡기(c.자리.게시잠금, { 누가: '판정' });
  assert.ok(남의잠금);
  try {
    const 앞맞춤 = 맞춤.length;
    요약 = {}; 알림 = [];
    assert.equal(await 받기.남은일(c, 요약, 알림, 0), false);
    assert.equal(맞춤.length, 앞맞춤, '잠금을 못 잡으면 바탕 맞추기를 부르지 않는다');
    assert.match(요약.생성물바탕, /^바쁨/);
    assert.match(알림.join(' '), /바탕을 origin 판으로 맞추지 못했습니다\(바쁨/);
    assert.equal(남의잠금.열림, true);
    assert.equal(잠겼나(), true, '남의 잠금은 그대로');
    // 8) 요약만 남았을 때(올리기는 끝남)도 잠금을 못 잡으면 요약을 부르지 않고 잠김으로 멈춘다
    write(c.자리.게시대기, JSON.stringify({ summaryPending: true, pushPending: false, lines: 1 }));
    const 앞요약 = 요약들.length;
    요약 = {}; 알림 = [];
    assert.equal(await 받기.남은일(c, 요약, 알림, 0), false);
    assert.equal(요약들.length, 앞요약, '잠금을 못 잡으면 요약을 부르지 않는다');
    assert.match(요약.게시성과요약, /^못 만듦\(잠김/);
    assert.match(알림.join(' '), /요약을 다시 만들지 못했습니다\(잠김/);
    assert.equal(표시().summaryPending, true);
  } finally { 남의잠금.풀기(); }
  // 5) 채널 성과는 예전 흐름 그대로(장부를 따로 올리지 않고 바탕도 맞추지 않는다)
  const 채널올림 = [];
  const c2 = 받기.설정({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 채널요약다시: () => ({ ok: true }),
    올리기: async (root, 경로들) => { 채널올림.push(경로들); return { 결과: '올림' }; }, 바탕맞추기: () => { throw new Error('부르면 안 된다'); } });
  write(c2.자리.채널대기, JSON.stringify({ summaryPending: true, pushPending: true, lines: 1 }));
  assert.equal(await 받기.채널남은일(c2, {}, [], 1), true);
  assert.deepEqual(채널올림, [['docs/_ops/채널성과.jsonl', 'docs/마케팅/채널성과.md']]);
});

test('12-12 받기 생성물바탕맞추기 기본값: 공용 작업본이 아니거나 origin이 없으면 해당 없음, 게시성과요약은 운영 사본(받기와 같은 판)의 도구를 --안따라감으로 부르고 종료 75를 LOCKED로 본다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv-genbase-default');
  const 작업본 = path.join(d, 'repo');
  fs.mkdirSync(작업본, { recursive: true });
  const c = 받기.설정({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local') });
  assert.deepEqual(c.바탕맞추기(작업본, ['docs/마케팅/게시성과.md']), { 결과: '해당 없음', 바꿈: [], 건너뜀: [] }, 'git 저장소가 아니다');
  const g = (...args) => { const r = spawnSync('git', args, { cwd: 작업본, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stderr); };
  g('init', '-q');
  assert.deepEqual(c.바탕맞추기(작업본, ['docs/마케팅/게시성과.md']), { 결과: '해당 없음', 바꿈: [], 건너뜀: [] }, 'origin이 없다');
  const src = fs.readFileSync(path.join(REPO, 'tools', '서버자동화', '받기.cjs'), 'utf8');
  assert.match(src, /const 같은판 = path\.join\(저장소, 'tools', '게시성과\.js'\)/, '받기와 같은 판(운영 사본)의 도구를 먼저 쓴다');
  assert.match(src, /\.\.\.\(tool === 같은판 \? \['--안따라감'\] : \[\]\)/);
  assert.match(src, /if \(r\.status === 75\) return \{ ok: false, error: 'LOCKED' \}/);
  assert.match(src, /if \(원격\.error \|\| 원격\.status === null\) return \{ 결과: '실패'/, 'origin 주소를 못 읽으면(시간 초과) 해당 없음으로 넘기지 않는다(GPT GA11)');
});

test('v3 GB5 · GB6 받기: 깨진 PC 자격판정.json은 LOCAL_JSON_CORRUPT로 덮지 않고, 보존 파일은 그새 생긴 PC 파일을 덮지 않는다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'corrupt-v3');
  const 지원사업 = path.join(d, '지원사업');
  const 깨짐 = '{"schema":"synk-contest-eligibility-v1","items":{"a":{"by":"수동"';
  const 자리 = write(path.join(지원사업, '자격판정.json'), 깨짐);
  assert.throws(() => 받기.로컬JSON(자리), (e) => e.code === 'LOCAL_JSON_CORRUPT');
  write(path.join(d, '빈.json'), '  \n');
  assert.equal(받기.로컬JSON(path.join(d, '빈.json')), null, '빈 파일은 빈 장부');
  assert.equal(받기.로컬JSON(path.join(d, '없음.json')), null);
  const 서버 = JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { b: { checkedAt: '2026-12-04T00:00:00Z', ok: true } } });
  const r = await 받기.받기({ 작업본: path.join(d, 'repo'), 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 지원사업, 읽기: 원격본({ 'contest/자격판정.json': 서버 }) });
  assert.equal(r.코드, 1);
  assert.ok(r.요약.실패.some((x) => x === 'contest/자격판정.json(LOCAL_JSON_CORRUPT)'), JSON.stringify(r.요약));
  assert.equal(fs.readFileSync(자리, 'utf8'), 깨짐, '손상된 수동 판정 원문을 덮지 않는다');
  assert.throws(() => 받기.자격쓰기(자리, Buffer.from(서버)), /LOCAL_JSON_CORRUPT/);
  assert.equal(fs.existsSync(path.join(지원사업, '자격판정.lock')), false);
  // GB6: 보존 쓰기는 이미 있는 파일을 덮지 않는다(계획 뒤 PC가 만든 파일)
  const f = path.join(d, 'path자료', '2026-12-04', '원문대조_0300.md');
  assert.equal(받기.보존쓰기(f, Buffer.from('서버 1')), true);
  assert.equal(받기.보존쓰기(f, Buffer.from('서버 2')), false);
  assert.equal(fs.readFileSync(f, 'utf8'), '서버 1');
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['원문대조_0300.md'], '임시 파일을 남기지 않는다');
  const src = fs.readFileSync(path.join(OPS, '받기.cjs'), 'utf8');
  assert.match(src, /if \(p\.보존\) \{\n[^\n]*\n\s*if \(!보존쓰기\(p\.자리, p\.글\)\)/);
});

// ---------- 12-04 24시간 확장 ----------

const 유튜브값 = { clientId: 'ID-VALUE', clientSecret: 'SECRET-VALUE', refreshToken: 'REFRESH-VALUE' };
function 플랫폼(값, fn) {
  const 원래 = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...원래, value: 값 });
  try { return fn(); } finally { Object.defineProperty(process, 'platform', 원래); }
}
/** 도구를 새로 불러온다(불러올 때 환경변수를 읽는 도구용). */
function 새로부르기(rel) {
  const f = require.resolve(path.join(REPO, rel));
  delete require.cache[f];
  return require(f);
}

test('확장 sns-publisher: 서버 자격 파일에서 세 칸만 읽고, 틀리면 값 없이 던지며, 리눅스에서 없으면 null이다', (t) => {
  const { readCredential } = require('../tools/lib/sns-publisher.js');
  const d = tmp(t, 'yt');
  const a = write(path.join(d, 'a.json'), JSON.stringify({ ...유튜브값, migratedAt: 'x' }));
  withEnv({ SYNK_YOUTUBE_CREDENTIAL_FILE: a, CREDENTIALS_DIRECTORY: undefined }, () => assert.deepEqual(readCredential('lab-youtube'), 유튜브값));
  write(path.join(d, 'lab-youtube.json'), JSON.stringify(유튜브값));
  withEnv({ SYNK_YOUTUBE_CREDENTIAL_FILE: undefined, CREDENTIALS_DIRECTORY: d }, () => assert.deepEqual(readCredential('lab-youtube'), 유튜브값));
  for (const bad of ['{"clientId":"ID-VALUE"}', 'SECRET-VALUE{', 'null']) {
    write(a, bad);
    withEnv({ SYNK_YOUTUBE_CREDENTIAL_FILE: a }, () => assert.throws(() => readCredential('lab-youtube'), (e) => /lab-youtube/.test(e.message) && !/VALUE/.test(e.message)));
  }
  withEnv({ SYNK_YOUTUBE_CREDENTIAL_FILE: path.join(d, 'none.json'), CREDENTIALS_DIRECTORY: undefined }, () => 플랫폼('linux', () => {
    assert.equal(readCredential('lab-youtube', { allowLegacy: false }), null);
    assert.throws(() => readCredential('lab-instagram'), /Windows/, '다른 계정은 종전대로');
  }));
});

test('확장 수요수집 · 디자인참고: SYNK_YTDLP_BIN이 먼저, 리눅스는 번들 Chromium, 조사관은 고른 것만', () => {
  const { 부르개 } = require('../tools/수요스캔/수요수집.js');
  withEnv({ SYNK_YTDLP_BIN: '/v/yt-dlp', SYNK_YTDLP: 'old' }, () => assert.equal(new 부르개().ytdlp, '/v/yt-dlp'));
  withEnv({ SYNK_YTDLP_BIN: undefined, SYNK_YTDLP: 'old' }, () => assert.equal(new 부르개().ytdlp, 'old'));
  withEnv({ SYNK_YTDLP_BIN: undefined, SYNK_YTDLP: undefined }, () => assert.equal(new 부르개().ytdlp, 'yt-dlp'));
  const 디 = require('../tools/수집/디자인참고.js');
  const 서버 = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
  assert.deepEqual(디.브라우저옵션({}, 'win32'), { channel: 'chrome', headless: true });
  assert.deepEqual(디.브라우저옵션({}, 'linux'), 서버);
  assert.deepEqual(디.브라우저옵션({ SYNK_CHROMIUM_PATH: '/c' }, 'linux'), { executablePath: '/c', ...서버 });
  assert.deepEqual(디.조사관고르기({}), ['sol', 'carbon']);
  assert.deepEqual(디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'carbon' }), ['carbon']);
  assert.deepEqual(디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'none' }), []);
  assert.throws(() => 디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'grok' }), /SYNK_DESIGN_REVIEWERS/);
});

test('확장 팁장부동기: 설정 · 상태열쇠 · 상태 자리 · 즉시 판단을 서버 파일로 받고 값은 오류에 싣지 않는다', async (t) => {
  const d = tmp(t, 'tip');
  const 팁 = withEnv({ SYNK_TIP_SYNC_STATE: path.join(d, 'state') }, () => 새로부르기('tools/팁장부동기.js'));
  write(path.join(d, 'cred', 'tip-ledger.json'), '{}');
  withEnv({ CREDENTIALS_DIRECTORY: path.join(d, 'cred'), SYNK_TIP_LEDGER_CONFIG: undefined }, () => assert.equal(팁.설정파일(), path.join(d, 'cred', 'tip-ledger.json')));
  withEnv({ CREDENTIALS_DIRECTORY: path.join(d, 'cred'), SYNK_TIP_LEDGER_CONFIG: '/x.json' }, () => assert.equal(팁.설정파일(), '/x.json'));
  const 잠금 = 팁.잠그기();
  assert.ok(fs.existsSync(path.join(d, 'state')), '상태 자리를 따른다');
  if (typeof 잠금 === 'function') 잠금(); else 잠금?.풀기?.();
  const f = path.join(d, 'cred', 'tip-ledger-status.json');
  for (const [글, 값] of [['{"token":"TOK-1"}', 'TOK-1'], ['TOK-2\n', 'TOK-2']]) {
    write(f, 글);
    withEnv({ CREDENTIALS_DIRECTORY: path.join(d, 'cred') }, () => assert.equal(팁.상태열쇠읽기(), 값));
    withEnv({ CREDENTIALS_DIRECTORY: undefined, SYNK_TIP_LEDGER_STATUS_FILE: f }, () => assert.equal(팁.상태열쇠읽기(), 값));
  }
  for (const bad of ['{"token":""}', '{TOK-9', 'TOK-9 x\nTOK-9']) {
    write(f, bad);
    withEnv({ SYNK_TIP_LEDGER_STATUS_FILE: f }, () => assert.throws(() => 팁.상태열쇠읽기(), (e) => e.code === 'STATUS_KEY' && !/TOK-9/.test(e.message)));
  }
  const 깨움 = path.join(d, 'run', 'trigger');
  await withEnv({ SYNK_TIP_TRIGGER_FILE: 깨움 }, async () => assert.equal(await 팁.즉시판단실행({ spawnImpl: () => { throw new Error('부르면 안 됨'); } }), true));
  assert.ok(Number.isFinite(Date.parse(fs.readFileSync(깨움, 'utf8').trim())));
  assert.deepEqual(fs.readdirSync(path.join(d, 'run')), ['trigger'], '임시 파일이 남지 않는다');
  await withEnv({ SYNK_TIP_TRIGGER_FILE: path.join(깨움, 'no', 'x') }, async () => assert.equal(await 팁.즉시판단실행(), false));
  // 파이썬: 리눅스는 python3, Windows는 종전 자리
  for (const [p, 꼴] of [['linux', /^python3$/], ['win32', /python3\.12\.exe$/]]) {
    let 부른 = null;
    withEnv({ SYNK_TIP_PYTHON: undefined }, () => 플랫폼(p, () => { 팁.수집프로세스실행([], { spawnImpl: (cmd) => { 부른 = cmd; throw new Error('x'); } }); }));
    assert.match(부른, 꼴);
  }
});

test('확장 팁적용안: 카드 패치를 시트 기록보다 먼저 내보내고, 실패하면 한 줄도 적지 않는다', async (t) => {
  const d = tmp(t, 'tipjudge');
  write(path.join(d, 'docs', '참고카드', '카드', 'x.md'), '# x');
  const 줄 = (더 = {}) => ({ row: 7, 게시물ID: 'fixture-a', 종류: 'AI 작업 팁', 판단: '기록', 사유: 's', 카드: 'docs/참고카드/카드/x.md', ...더 });
  const go = (env, rows, 더 = {}) => withEnv({ SYNK_TIP_CACHE: path.join(d, 'cache'), SYNK_TIP_EXPORT_BEFORE_REVIEW: undefined, SYNK_TIP_NO_COMMIT: undefined, ...env }, async () => {
    const 순서 = [];
    const mod = 새로부르기('tools/크레딧작업/팁적용안.js');
    const ctx = { 루트: d, 경로: '크레딧', 알림: () => 순서.push('알림'), 실행: (_e, a) => { 순서.push(a[1] === 'review' ? 'review' : /커밋/.test(a[0]) ? '커밋' : path.basename(a[0])); return { code: 0, stdout: /커밋/.test(a[0]) ? '{"결과":"완료"}' : '[{"파일":"x.md"}]' }; }, ...더 };
    if (더.내보냄) ctx.패치내보내기 = async (x) => { 순서.push(`패치:${x.카드.join(',')}`); return 더.내보냄(); };
    let r = null, e = null;
    try { r = await mod.사후({ 글: JSON.stringify({ 줄: rows }) }, { 줄: [{ row: 7, 게시물ID: 'fixture-a' }] }, ctx); } catch (x) { e = x; }
    return { 순서, r, e };
  });
  const ok = await go({ SYNK_TIP_NO_COMMIT: '1' }, [줄()], { 내보냄: () => ({ ok: true }) });
  assert.deepEqual(ok.순서.filter((x) => /패치|review|알림|커밋/.test(x)), ['패치:docs/참고카드/카드/x.md', 'review', '알림']);
  assert.equal(ok.r.커밋, '건너뜀(서버모드)');
  for (const 실패 of [() => false, () => ({ ok: false }), () => { throw new Error('x'); }]) {
    const r = await go({}, [줄()], { 내보냄: 실패 });
    assert.ok(r.e);
    assert.ok(!r.순서.includes('review') && !r.순서.includes('알림'));
  }
  const 길없음 = await go({ SYNK_TIP_EXPORT_BEFORE_REVIEW: '1' }, [줄()]);
  assert.match(길없음.e.message, /적지 않았다/);
  assert.ok(!길없음.순서.includes('review'));
  const 카드없음 = await go({}, [줄({ 카드: 'docs/참고카드/카드/none.md' })], { 내보냄: () => true });
  assert.ok(!카드없음.순서.includes('review'), '카드가 없는 줄은 적지 않는다');
  const 기각 = await go({ SYNK_TIP_EXPORT_BEFORE_REVIEW: '1' }, [줄({ 판단: '기각', 카드: '' })]);
  assert.ok(기각.순서.includes('review'), '낼 카드가 없는 기각은 그대로 적는다');
  const PC = await go({}, [줄()]);
  assert.deepEqual(PC.순서.filter((x) => /review|알림|커밋/.test(x)), ['review', '알림', '커밋'], 'PC는 종전 순서');
});

test('확장 자기개선동기: 서버 토큰 파일(JSON · 한 줄)을 읽고, 틀리면 값 없이 NO_CREDENTIAL', (t) => {
  const { 업로드자격 } = require('../tools/크레딧작업/자기개선동기.js');
  const d = tmp(t, 'rsi');
  const tok = 'T'.repeat(40);
  const 없음 = () => null;
  const f = write(path.join(d, 'rsi-upload-token.json'), JSON.stringify({ origin: 'https://workspace.synk.im', token: tok }));
  assert.deepEqual(업로드자격({ env: { CREDENTIALS_DIRECTORY: d }, 자격읽기: 없음 }), { origin: 'https://workspace.synk.im', token: tok });
  write(f, tok + '\n');
  assert.equal(업로드자격({ env: { SYNK_RSI_UPLOAD_TOKEN_FILE: f }, 자격읽기: 없음 }).token, tok);
  write(f, `{"token":"${tok}`);
  assert.throws(() => 업로드자격({ env: { SYNK_RSI_UPLOAD_TOKEN_FILE: f }, 자격읽기: 없음 }), (e) => e.code === 'NO_CREDENTIAL' && !e.message.includes(tok));
});

test('확장 ig_fetch.py: 환경변수가 먼저이고, 모델은 쉼표로 나누며, 없으면 종전 값이다', (t) => {
  const py = ['python3', 'python'].find((x) => spawnSync(x, ['--version'], { windowsHide: true }).status === 0);
  if (!py) { t.skip('python 없음'); return; }
  const go = (env) => JSON.parse(spawnSync(py, ['-X', 'utf8', '-c', 'import sys,json;sys.path.insert(0,sys.argv[1]);sys.dont_write_bytecode=True;import ig_fetch as m;print(json.dumps([m.YTDLP,m.WHISPER,list(m.WHISPER_MODELS)]))', path.join(REPO, 'tools', '팁수집')], { encoding: 'utf8', env: { ...process.env, SYNK_YTDLP_BIN: '', SYNK_WHISPER_BIN: '', SYNK_WHISPER_MODELS: '', ...env } }).stdout);
  assert.deepEqual(go({ SYNK_YTDLP_BIN: '/v/y', SYNK_WHISPER_BIN: '/v/w', SYNK_WHISPER_MODELS: 'small' }), ['/v/y', '/v/w', ['small']]);
  const 기본 = go({});
  assert.deepEqual(기본[2], ['large-v3-turbo', 'small']);
  if (process.platform === 'win32') assert.match(기본[0], /\.local[\\/]bin[\\/]yt-dlp\.exe$/, 'PC는 PATH의 다른 판을 쓰지 않는다');
});

/** 지금 저장소의 설정 · 누적에 맞는 진짜 기획인계 한 벌을 dir에 만든다. */
function 인계한벌(dir, 날) {
  const 스캔 = require('../tools/수요스캔/스캔.js');
  const 인계 = require('../tools/수요스캔/기획인계.js');
  const o = 스캔.인자(['전부', '--누적안씀', '--기획인계', '--날짜', 날, '--출력', dir]);
  const 설정들 = {}, 기준 = {}, 결과 = {}, 브랜드 = {};
  for (const b of o.브랜드) {
    설정들[b] = 스캔.설정읽기(b).설정;
    결과[b] = 스캔.누적읽기(path.join(REPO, 'tools', '수요스캔', '누적'), b).누적;
    기준[b] = 인계.지문(결과[b]);
    const 댓글 = `댓글/${b}/우리_a-B_1.json`;
    브랜드[b] = { 표본: { 유튜브: { 대상: 1, 읽음: 1 }, 틱톡: { 대상: 0, 읽음: 0 } }, 새튄편: [], 우리: [{ 댓글: [{ 파일: 댓글 }] }] };
    write(path.join(dir, ...댓글.split('/')), '{"댓글":[]}');
    write(path.join(dir, '원자료', `${b}.json`), '{"채널":[],"검색":[],"틱톡":[]}');
  }
  write(path.join(dir, '요약.json'), JSON.stringify({ 날짜: 날, 브랜드 }));
  write(path.join(dir, '요약.md'), '# 요약\n');
  assert.equal(인계.인계저장(dir, 날, 인계.판지문(o, 설정들), 기준, 결과), true);
}

const 가짜서버 = (root) => (짐) => {
  const walk = (d, pre = '') => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), `${pre}${e.name}/`) : [`${pre}${e.name}`])) : []);
  const 읽기 = (rel) => fs.readFileSync(path.join(root, ...rel.split('/')));
  if (짐.mode === 'list') return { present: true, entries: walk(root).map((rel) => ({ rel, size: 읽기(rel).length, mtime: 1 })) };
  return { files: 짐.rels.map((rel) => { const b = 읽기(rel); return { rel, size: b.length, mtime: 1, sha256: crypto.createHash('sha256').update(b).digest('hex'), body: b.toString('base64') }; }) };
};

test('확장 demand-scan: 만들고 내보낸 기획인계를 PC가 받으면 19:30과 같은 검사를 통과해 유튜브 · 틱톡 단계를 건너뛴다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const 수요 = require('../tools/수집/수요원천수집.js');
  const { d, p, deps } = await 환경(t, 'demand');
  const now = () => Date.parse('2026-12-04T08:40:00Z');
  const 날 = '2026-12-04';
  assert.equal((await 실행('demand-scan', {}, { ...deps, now, run: async () => { throw new Error('부르면 안 됨'); } })).결과.code, 'CREDENTIAL_MISSING');
  const cred = write(path.join(p.cred, 'lab-youtube.json'), JSON.stringify(유튜브값));
  const ytdlp = write(path.join(d, 'yt-dlp'), '');
  const 부른 = [];
  const 명령 = (스캔코드) => async (_c, args, opts) => {
    const 이름 = path.basename(args[0]);
    부른.push([이름, args.slice(1)]);
    assert.equal(opts.env.SYNK_YOUTUBE_CREDENTIAL_FILE, cred);
    assert.equal(opts.env.SYNK_YTDLP_BIN, ytdlp);
    const 출 = args[args.indexOf('--출력') + 1];
    if (이름 === '스캔.js') { assert.equal(fs.existsSync(path.join(출, '기획인계.json')), false, '앞 회차 인계를 먼저 걷는다'); if (!스캔코드) 인계한벌(출, 날); return { code: 스캔코드, out: '', err: '' }; }
    // GA3 · CA1: 뜨는 원본이 도는 동안 1단계 결과가 이미 나가 있다
    const 먼저나간 = path.join(p.exports, 'demand-scan', 날);
    if (!스캔코드) for (const f of ['요약.md', '요약.json', '기획인계.json', '원자료__lab-en.json', '댓글__lab-en__우리_a-B_1.json']) assert.ok(fs.existsSync(path.join(먼저나간, f)), `먼저 ${f}`);
    assert.equal(fs.existsSync(path.join(먼저나간, '뜨는원본.json')), false);
    write(path.join(출, '뜨는원본.json'), '{}'); write(path.join(출, '뜨는원본.md'), '#');
    return { code: 0, out: '', err: '' };
  };
  const env = { ...deps.env, SYNK_OPS_YTDLP: ytdlp };
  const r = await 실행('demand-scan', {}, { ...deps, env, now, run: 명령(0) });
  assert.equal(r.결과.status, 'ok', JSON.stringify(r.결과));
  assert.equal(r.결과.detail.handoff, true);
  const 출 = path.join(p.data, 'demand-scan', 날);
  assert.deepEqual(부른, [['스캔.js', ['전부', '--누적안씀', '--기획인계', '--날짜', 날, '--출력', 출]], ['뜨는원본.js', ['--날짜', 날, '--출력', 출]]]);
  const 나간 = fs.readdirSync(path.join(p.exports, 'demand-scan', 날));
  for (const f of ['요약.md', '요약.json', '기획인계.json', '뜨는원본.json', '뜨는원본.md', '원자료__lab-en.json', '댓글__lab-en__우리_a-B_1.json']) assert.ok(나간.includes(f), f);
  for (const f of 나간) assert.ok(받기.받을칸인가(`demand-scan/${날}/${f}`), f);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(p.exports, 'demand-scan', 날, '요약.md')).mode & 0o777, 0o640);
  // PC가 받는다
  const 작업본 = path.join(d, 'pc');
  const 옵션 = { 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기: 가짜서버(p.exports) };
  const PC = path.join(작업본, '.tmp', '수요스캔', 날);
  assert.equal((await 받기.받기(옵션)).코드, 0);
  assert.ok(fs.existsSync(path.join(PC, '댓글', 'lab-en', '우리_a-B_1.json')));
  assert.equal(수요.인계쓸수있나(PC, 날), true);
  const 단계 = (더 = []) => 수요.단계만들기(수요.인자(['--날짜', 날, '--카본안함', ...더]), { 저장폴더: PC })[0];
  assert.equal(단계().건너뜀파일, path.join(PC, '기획인계.json'));
  assert.equal(단계(['--다시']).건너뜀파일, undefined);
  // 원자료가 하나라도 덜 왔으면 19:30이 못 쓰므로 건너뛰지 않는다
  fs.rmSync(path.join(PC, '원자료', 'lab-en.json'));
  assert.equal(단계().건너뜀파일, undefined);
  fs.writeFileSync(path.join(PC, '기획인계.json'), '{');
  assert.equal(단계().건너뜀파일, undefined);
  // r3 GA3: PC에서 손댄 날은 서버가 더 새로워도 덮지 않는다
  const 손댄 = await 받기.받기(옵션);
  assert.equal(손댄.요약.바꿈.length, 0);
  assert.equal(fs.readFileSync(path.join(PC, '기획인계.json'), 'utf8'), '{');
  // 서버에서 받은 그대로인데 하나가 없어졌으면 그날 전체를 다시 받아 한 세트가 된다
  fs.copyFileSync(path.join(p.exports, 'demand-scan', 날, '기획인계.json'), path.join(PC, '기획인계.json'));
  const r2 = await 받기.받기(옵션);
  assert.deepEqual(r2.요약.바꿈.map((x) => [path.posix.basename(x.rel), x.할일]), [['원자료__lab-en.json', '둠']]);
  assert.equal(fs.statSync(path.join(PC, '요약.md')).mtimeMs, 1, '서버 시각을 맞춘다');
  assert.equal(수요.인계쓸수있나(PC, 날), true);
  const r2c = await 받기.받기(옵션);
  assert.deepEqual([r2c.요약.바꿈.length, r2c.요약.그대로], [0, 0]);
  // 스캔이 실패한 회차는 실패로 적고 뜨는원본만 내보낸다
  fs.rmSync(p.exports, { recursive: true }); fs.rmSync(p.data, { recursive: true });
  const r3 = await 실행('demand-scan', {}, { ...deps, env, now, run: 명령(1) });
  assert.equal(r3.결과.code, 'SCAN_EXIT_1/RISING_OK');
  assert.deepEqual(fs.readdirSync(path.join(p.exports, 'demand-scan', 날)).sort(), ['뜨는원본.json', '뜨는원본.md'].sort());
});

test('확장 tool-trends: 도구 인기를 내보내고 다음 날 비교용으로 리포 .tmp에도 둔다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'trends');
  const run = (code) => async (_c, args) => { const 출 = args[args.indexOf('--출력') + 1]; write(path.join(출, '도구인기.json'), '{}'); write(path.join(출, '도구인기.md'), '#'); return { code, out: '', err: '' }; };
  const now = () => Date.parse('2026-12-03T22:10:00Z');
  assert.equal((await 실행('tool-trends', {}, { ...deps, now, run: run(3) })).결과.status, 'failed');
  assert.equal(fs.existsSync(path.join(p.exports, 'demand-scan')), false);
  const r = await 실행('tool-trends', {}, { ...deps, now, run: run(0) });
  assert.equal(r.결과.detail.exported, 2);
  assert.ok(fs.existsSync(path.join(p.exports, 'demand-scan', '2026-12-04', '도구인기.md')));
  assert.ok(fs.existsSync(path.join(p.repo, '.tmp', '수요스캔', '2026-12-04', '도구인기.json')));
});

const 키글 = (n) => Buffer.from(`sk-ant-dummy${n}\n`).toString('base64');
const 키묶음 = (더 = {}) => ({ schema: 'synk-claude-keys-bundle/v1', list: { 키: [{ 이름: 'a', 키파일: 'a.txt', 갱신일: null }] }, keys: { 'a.txt': 키글(1) }, ...더 });

test('확장 site-visits-ai: 키 묶음을 임시 폴더에 펴고 끝나면(실패해도) 지우며, analytics가 장부를 합치고 원문을 내보낸다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const { d, p, deps } = await 환경(t, 'ai');
  write(path.join(p.cred, 'google-site-visits.json'), '{}');
  const 묶음 = write(path.join(p.cred, 'claude-keys.json'), JSON.stringify(키묶음()));
  const 칸 = path.join(p.data, 'site-visits-ai');
  const 회차 = JSON.stringify({ 잰때: '2026-12-06T19:15:00Z', 날: '2026-12-07', 서비스: [] });
  const 본키 = [];
  const go = (무엇) => 실행('site-visits-ai', {}, { ...deps, sync: () => { throw new Error('리포를 맞추지 않는다'); }, run: async (_c, args, { env }) => {
    assert.deepEqual(args.slice(1), ['돌리기']);
    본키.push(path.dirname(env.SYNK_CLAUDE_KEYS));
    const list = JSON.parse(fs.readFileSync(env.SYNK_CLAUDE_KEYS, 'utf8'));
    assert.equal(fs.readFileSync(path.join(path.dirname(env.SYNK_CLAUDE_KEYS), list.키[0].키파일), 'utf8'), 'sk-ant-dummy1\n');
    assert.equal(env.SYNK_AGY_SINGLE_ACCOUNT, '1');
    for (const k of ['SYNK_CLAUDE_KEY_STATE', 'SYNK_CLAUDE_KEY_LEDGER', 'SYNK_SITE_VISITS_SUMMARY', 'SYNK_AI_QUESTIONS', 'SYNK_VAULT']) assert.equal(path.dirname(env[k]), 칸, k);
    assert.equal(env.SYNK_SITE_VISITS_LEDGER, 칸);
    return 무엇(env);
  } });
  const ok = await go((env) => {
    write(path.join(env.SYNK_SITE_VISITS_LEDGER, 'AI재기.jsonl'), 회차 + '\n');
    for (const s of ['Claude', 'Gemini']) write(path.join(env.SYNK_VAULT, 'PULSE_마케팅_내부검증', 'AI검색_기준선', '정기', '2026-12-07', s, 'K01.txt'), s);
    return { code: 0, out: '', err: '' };
  });
  assert.equal(ok.결과.status, 'ok', JSON.stringify(ok.결과));
  assert.equal(fs.existsSync(p.exports), false, 'AI 사용자는 exports에 쓰지 않는다');
  assert.equal((await go(() => ({ code: 0, out: 'AI 재기: 답을 하나도 받지 못해 회차로 남기지 않았다(Claude)\n', err: '' }))).결과.code, 'AI_NOT_MEASURED');
  assert.equal((await go(() => ({ code: 0, out: '서치콘솔: 노출 1\n', err: '' }))).결과.code, 'NOT_DUE');
  assert.equal((await go(() => { throw new Error('boom'); })).결과.status, 'failed');
  assert.equal(본키.length, 4);
  for (const k of 본키) assert.equal(fs.existsSync(k), false, '키 폴더가 남지 않는다');
  // 틀린 묶음은 돌지 않고 값도 싣지 않는다
  for (const bad of [키묶음({ schema: 'x' }), 키묶음({ list: { 키: [], 한도키: [] } }), 키묶음({ list: { 키: [{ 이름: 'a', 키파일: 'a.txt', 한도USD: 5 }] } }),
    키묶음({ list: { 키: [{ 이름: 'a', 키파일: '../a.txt' }] }, keys: { '../a.txt': 키글(1) } }), 키묶음({ keys: { 'a.txt': Buffer.from('SECRET-X').toString('base64') } }),
    ...['.free.txt', 'a..b.txt', '한/글.txt', 'a\\b.txt', '한\n글.txt', '목록.json', '', 'a'.repeat(121), '가'.repeat(100)].map((n) => 키묶음({ list: { 키: [{ 이름: 'a', 키파일: n }] }, keys: { [n]: 키글(1) } }))]) {
    write(묶음, JSON.stringify(bad));
    const r = await go(() => assert.fail('부르면 안 됨'));
    assert.equal(r.결과.code, 'CLAUDE_KEYS_INVALID');
    assert.ok(!/SECRET-X|sk-ant|dummy/.test(JSON.stringify(r.결과)));
  }
  // analytics: 방문 장부에 한 번만 합치고 원문을 두 겹으로 편다
  const 앞줄 = JSON.stringify({ 잰때: '2026-11-30T00:00:00Z', 날: '2026-11-30', 서비스: [] });
  write(path.join(p.data, 'site-visits', 'AI재기.jsonl'), 앞줄 + '\n');
  fs.appendFileSync(path.join(칸, 'AI재기.jsonl'), 'not json\n');
  let 지금 = Date.parse('2026-12-07T03:00:00Z');
  const 분석 = () => 실행('analytics', {}, { ...deps, now: () => 지금, run: async () => ({ code: 0, out: '', err: '' }) });
  assert.equal((await 분석()).결과.detail.aiRounds, 1);
  const 둘째 = await 분석();
  assert.equal(둘째.결과.detail.aiRounds, 0);
  assert.equal(둘째.결과.detail.aiRawFiles, 0);
  assert.equal(fs.readFileSync(path.join(p.data, 'site-visits', 'AI재기.jsonl'), 'utf8'), `${앞줄}\n${회차}\n`);
  assert.deepEqual(fs.readdirSync(path.join(p.exports, 'site-visits-ai', '2026-12-07')).sort(), ['Claude__K01.txt', 'Gemini__K01.txt']);
  const 집 = path.join(d, 'pchome');
  assert.equal((await 받기.받기({ 작업본: path.join(d, 'pc'), 집, 로컬: path.join(d, 'local'), 읽기: 가짜서버(p.exports) })).코드, 0);
  assert.equal(fs.readFileSync(path.join(집, 'Documents', 'SYNK-보관함', 'PULSE_마케팅_내부검증', 'AI검색_기준선', '정기', '2026-12-07', 'Claude', 'K01.txt'), 'utf8'), 'Claude');
  assert.equal(받기.받을칸인가('site-visits-ai/2026-12-07/Claude__../x.txt'), false);
  assert.equal(받기.받을칸인가('site-visits-ai/2026-12-07/GPT__K01.txt'), false);
  // GA4: 90일 정리로 지워진 날짜는 되살리지 않고, 그 안이면 다시 낸다
  const 낸방 = path.join(p.exports, 'site-visits-ai', '2026-12-07');
  for (const [일, 나옴] of [[89, true], [90, false], [91, false]]) {
    fs.rmSync(낸방, { recursive: true, force: true });
    지금 = Date.parse('2026-12-07T03:00:00Z') + 일 * 86_400_000;
    assert.equal((await 분석()).결과.detail.aiRawFiles, 나옴 ? 2 : 0, `${일}일`);
    assert.equal(fs.existsSync(낸방), 나옴, `${일}일`);
  }
  // 장부를 못 읽어도 방문 기록은 모으고, 끝에 실패로 알린다
  fs.rmSync(path.join(칸, 'AI재기.jsonl')); fs.mkdirSync(path.join(칸, 'AI재기.jsonl'));
  const 탈 = await 분석();
  assert.equal(탈.결과.status, 'failed');
  assert.match(탈.결과.code, /\/AI_/);
});

test('확장 설치 · 자격 넣기: 결제 수단 없는 키만 묶고, 새 자격은 검사한 뒤 넣으며, AI재기 장부는 서버 것을 지킨다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const home = tmp(t, 'home3');
  const 보안 = path.join(home, 'SYNK_보안');
  write(path.join(보안, 'a.txt'), 'sk-ant-FREE\n'); write(path.join(보안, 'b.txt'), 'sk-ant-PAID\n');
  write(path.join(보안, '클로드_키목록.json'), JSON.stringify({ 키: [{ 이름: 'a', 키파일: 'a.txt', 갱신일: 3, 메모: 'MEMO' }, { 이름: 'c', 키파일: 'none.txt' }], 한도키: [{ 이름: 'b', 키파일: 'b.txt', 한도USD: 5 }], 뺀키: [{ 이름: 'd', 키파일: 'b.txt' }] }));
  write(path.join(home, 'Documents', 'SYNK-보관함', 'PULSE_마케팅_내부검증', 'AI검색_기준선', '질문세트_v1.json'), '{"질문":[]}');
  write(path.join(home, '.tmp', '사이트방문', 'AI재기.jsonl'), '{"pc":1}\n');
  const { payload, 목록 } = 설치.credsPayload({ home, local: home, shared: home, workspace: () => null, youtube: () => Buffer.from(JSON.stringify(유튜브값)), grants: path.join(home, 'g') });
  const j = JSON.parse(payload.toString());
  const 묶음 = JSON.parse(Buffer.from(j.etc['claude-keys.json'], 'base64').toString());
  assert.deepEqual(묶음.list, { 키: [{ 이름: 'a', 키파일: 'a.txt', 갱신일: 3 }] });
  assert.deepEqual(Object.keys(묶음.keys), ['a.txt']);
  assert.ok(!/VALUE|sk-ant|MEMO/.test(JSON.stringify(목록)));
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  const js = (name) => new RegExp(`^${name}='\\n([\\s\\S]*?)\\n'$`, 'm').exec(prep)[1];
  const root = path.join(home, 'srv'), etc = path.join(home, 'etc');
  for (const x of [path.join(root, 'data'), path.join(etc, 'secrets')]) fs.mkdirSync(x, { recursive: true });
  const go = (v) => spawnSync(process.execPath, ['--input-type=module', '-e', js('CREDS_JS'), root, etc, JSON.stringify([process.execPath]), js('CREDS_SHARED_JS')], { input: JSON.stringify(v), encoding: 'utf8' });
  const b = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64');
  for (const bad of [{ 'lab-youtube.json': b({ clientId: 'VALUE' }) }, { 'claude-keys.json': b({ ...묶음, list: { ...묶음.list, 한도키: [] } }) },
    // GA2: 서버 검사도 풀기와 같은 이름 규칙이다(목록과 keys 양쪽)
    ...['.free.txt', 'a..b.txt', '한글.txt', '../a.txt'].flatMap((n) => [
      { 'claude-keys.json': b({ ...묶음, list: { 키: [{ 이름: 'a', 키파일: n }] }, keys: { [n]: 묶음.keys['a.txt'] } }) },
      { 'claude-keys.json': b({ ...묶음, keys: { ...묶음.keys, [n]: 묶음.keys['a.txt'] } }) }])]) {
    const r = go({ schema: 'synk-ops-creds/v1', etc: bad });
    assert.equal(r.status, 3);
    assert.ok(!/VALUE|sk-ant/.test(r.stderr + r.stdout));
  }
  const ok = go({ ...j, contest: {} });
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(fs.existsSync(path.join(etc, 'secrets', 'claude-keys.json')) && fs.existsSync(path.join(etc, 'secrets', 'lab-youtube.json')));
  assert.equal(fs.readFileSync(path.join(root, 'data', 'site-visits-ai', 'AI재기.jsonl'), 'utf8'), '{"pc":1}\n');
  assert.match(go({ ...j, contest: {}, siteVisitsAiLedger: b('{"new":1}\n') }).stdout, /AI재기\.jsonl 서버 것 둠/);
  assert.equal(go({ schema: 'synk-ops-creds/v1', siteVisitsAiLedger: b('깨짐') }).status, 3);
  assert.match(prep, /^d \$ROOT\/data\/site-visits-ai 2770 synk-ops \$SHARED -$/m);
  assert.match(prep, /pip" install .*'yt-dlp\[default,curl-cffi\]'/);
});

test('GA2 설치: 점으로 시작하거나 ..이 든 키 파일은 포장에서 거절하고, 한글 이름은 묶음 안에서만 영문으로 바꿔 서버 풀기까지 통과한다', async (t) => {
  const { claudeKeysBundle, 키이름맞나 } = await imp('tools/서버자동화/설치.mjs');
  const { 클로드키풀기 } = await imp('tools/서버자동화/lib/작업.mjs');
  const d = tmp(t, 'keyname');
  const 목록 = path.join(d, '클로드_키목록.json');
  const 담기 = (...이름들) => { for (const n of 이름들) write(path.join(d, n), `sk-ant-${n.length}\n`); write(목록, JSON.stringify({ 키: 이름들.map((n, i) => ({ 이름: `k${i}`, 키파일: n })) })); return claudeKeysBundle(목록); };
  for (const n of ['.free.txt', 'a..b.txt']) assert.throws(() => 담기(n), /키 파일 이름/);
  const buf = 담기('a.txt', '클로드_API.txt', '클로드_API_둘.txt');
  const j = JSON.parse(buf);
  assert.equal(new Set(Object.keys(j.keys)).size, 3);
  assert.ok(Object.keys(j.keys).every(키이름맞나) && j.list.키.every((k) => Object.hasOwn(j.keys, k.키파일)));
  const 풀 = path.join(d, 'out'); fs.mkdirSync(풀);
  const 나온 = JSON.parse(fs.readFileSync(클로드키풀기(write(path.join(d, 'b.json'), buf), 풀), 'utf8'));
  assert.equal(나온.키.length, 3);
  // r2 GA2: 앞판에서 올라간 한글 이름 묶음도 푼다
  for (const n of ['클로드_API.txt', '클로드 둘.txt']) {
    const 자리 = fs.mkdtempSync(path.join(d, 'old-'));
    const 앞판 = write(path.join(d, 'old.json'), JSON.stringify(키묶음({ list: { 키: [{ 이름: 'a', 키파일: n }] }, keys: { [n]: 키글(1) } })));
    assert.equal(JSON.parse(fs.readFileSync(클로드키풀기(앞판, 자리), 'utf8')).키[0].키파일, n);
    assert.equal(fs.readFileSync(path.join(자리, n), 'utf8'), 'sk-ant-dummy1\n');
  }
});

test('r2 GA6 서버준비.sh: claude-keys.json의 키 값 꼴을 풀기와 같은 규칙으로 보고, 틀리면 쓰지 않는다', (t) => {
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  const js = (name) => new RegExp(`^${name}='\\n([\\s\\S]*?)\\n'$`, 'm').exec(prep)[1];
  const d = tmp(t, 'keyval');
  const etc = path.join(d, 'etc'), 파일 = path.join(etc, 'secrets', 'claude-keys.json');
  fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true });
  const b = (v) => Buffer.from(v).toString('base64');
  const go = (값) => spawnSync(process.execPath, ['--input-type=module', '-e', js('CREDS_JS'), d, etc, JSON.stringify([process.execPath]), js('CREDS_SHARED_JS')], { encoding: 'utf8',
    input: JSON.stringify({ schema: 'synk-ops-creds/v1', etc: { 'claude-keys.json': b(JSON.stringify(키묶음({ keys: { 'a.txt': 키글(1), 'b.txt': 값 } }))) } }) });
  for (const 값 of ['eA==', '', null, 5, '!!', b('sk-ant-'), b('sk-ant-a b'), b('SECRET-X')]) {
    const r = go(값);
    assert.equal(r.status, 3, String(값));
    assert.match(r.stderr, /CLAUDE_KEYS_VALUE/);
    assert.ok(!/SECRET-X|sk-ant/.test(r.stderr + r.stdout));
    assert.equal(fs.existsSync(파일), false);
  }
  const ok = go(b('\uFEFFsk-ant-ok\n'));
  assert.equal(ok.status, 0, ok.stderr);
  // 두 파일이 같은 정규식을 쓴다
  for (const f of [prep, fs.readFileSync(path.join(OPS, 'lib', '작업.mjs'), 'utf8')]) assert.ok(f.includes('/^\\s*sk-ant-\\S+\\s*$/.test('));
});

test('r2 GA1 · GA5 받기: PC가 모은 스캔은 서버가 더 새로워도 덮지 않고, 그날 묶음이 하나라도 빠지면 아무것도 두지 않는다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'scanset');
  const 날 = '2026-12-04';
  const 칸 = (f, n = 날) => `demand-scan/${n}/${f}`;
  const PC = (f, n = 날) => path.join(d, 'pc', '.tmp', '수요스캔', n, ...f.split('/'));
  const 옵션 = (읽기) => ({ 작업본: path.join(d, 'pc'), 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기 });
  const 파일들 = { [칸('기획인계.json')]: 'S-인계', [칸('요약.md')]: 'S-요약', [칸('원자료__lab-en.json')]: 'S-원', [칸('뜨는원본.md')]: 'S-뜨', [칸('요약.md', '2026-12-03')]: 'S-어제' };
  const 두기 = (때) => { fs.rmSync(path.join(d, 'pc'), { recursive: true, force: true }); for (const f of ['기획인계.json', '요약.md', '원자료/lab-en.json']) { write(PC(f), 'PC'); fs.utimesSync(PC(f), new Date(때), new Date(때)); } };
  const 글 = () => ['기획인계.json', '요약.md', '원자료/lab-en.json'].map((f) => fs.readFileSync(PC(f), 'utf8'));
  // GA1
  for (const 때 of [9000, 5000, 1000]) {
    두기(때);
    assert.equal((await 받기.받기(옵션(원격본(파일들, 5000)))).코드, 0);
    assert.deepEqual(글(), ['PC', 'PC', 'PC']);
    assert.equal(fs.statSync(PC('요약.md')).mtimeMs, 때);
    assert.equal(fs.readFileSync(PC('뜨는원본.md'), 'utf8'), 'S-뜨', '스캔 묶음이 아닌 파일은 그대로 받는다');
  }
  const c = { 자리: { 수요: path.join(d, 'pc', '.tmp', '수요스캔'), AI원문: d } };
  // GA5
  const 뺄 = 칸('원자료__lab-en.json');
  const 탈들 = {
    NOT_RETURNED: (fs_) => fs_.filter((f) => f.rel !== 뺄),
    CHANGED: (fs_) => fs_.map((f) => (f.rel === 뺄 ? { ...f, sha256: 'x' } : f)),
    ...Object.fromEntries(['GONE', 'UNREADABLE', 'TOO_LARGE'].map((e) => [e, (fs_) => fs_.map((f) => (f.rel === 뺄 ? { rel: f.rel, error: e } : f))])),
  };
  // 앞 회차에 서버에서 받은 날(글은 'PC')을 새 회차로 바꾸려는 때
  const 앞회차 = Object.fromEntries(['기획인계.json', '요약.md', '원자료__lab-en.json'].map((f) => [칸(f), 'PC']));
  for (const [이름, 탈] of Object.entries(탈들)) {
    fs.rmSync(path.join(d, 'pc'), { recursive: true, force: true });
    assert.equal((await 받기.받기(옵션(원격본(앞회차, 1000)))).코드, 0);
    const 원 = 원격본(파일들, 5000);
    const r = await 받기.받기(옵션((짐) => (짐.mode === 'list' ? 원(짐) : { files: 탈(원(짐).files) })));
    assert.equal(r.코드, 1, 이름);
    assert.deepEqual(글(), ['PC', 'PC', 'PC'], 이름);
    for (const f of ['기획인계.json', '요약.md']) assert.ok(r.요약.누락.includes(`${칸(f)}(DAY_INCOMPLETE)`), `${이름} ${f}`);
    assert.ok(r.요약.누락.includes(`${뺄}(${이름})`), 이름);
    assert.equal(fs.readFileSync(PC('요약.md', '2026-12-03'), 'utf8'), 'S-어제', '다른 날짜는 그대로 받는다');
    assert.equal(fs.readFileSync(PC('뜨는원본.md'), 'utf8'), 'S-뜨');
  }
  // 목록 단계(상한 · 예산 · 개수)에서 걸리는 날은 묶음째 받지 않고, 예산을 축내지 않아 다른 날은 받는다
  fs.rmSync(path.join(d, 'pc'), { recursive: true, force: true });
  const 줄 = (rel, size) => ({ rel, size, mtime: 5000 });
  const 고름 = (한도) => 받기.받을목록([줄(칸('기획인계.json'), 10), 줄(뺄, 100), 줄(칸('요약.md', '2026-12-03'), 20)], { 자리: { ...c.자리 } }, 한도);
  for (const [한도, 남음] of [[{ 파일상한: 50 }, ['DAY_INCOMPLETE', 'TOO_LARGE']], [{ 예산: 105 }, ['BUDGET', 'BUDGET']], [{ 파일수상한: 1 }, ['COUNT', 'COUNT']]]) {
    const g = 고름(한도);
    assert.deepEqual(g.받을.map((e) => e.rel), [칸('요약.md', '2026-12-03')]);
    assert.deepEqual(g.누락, [`${칸('기획인계.json')}(${남음[0]})`, `${뺄}(${남음[1]})`]);
  }
});

test('r3 GA1 · GA3 · GA4 받기: 스캔 묶음은 날짜째로만 바꾸고, 서버에서 받은 그대로인 날만 바꾼다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'scansync');
  const 날 = '2026-12-04';
  const 칸 = (f) => `demand-scan/${날}/${f}`;
  const 방 = path.join(d, 'pc', '.tmp', '수요스캔', 날);
  const PC = (f) => path.join(방, ...f.split('/'));
  const 읽 = (f) => fs.readFileSync(PC(f), 'utf8');
  const 표식 = () => JSON.parse(읽('.server-sync.json'));
  const 옵션 = (읽기, 더 = {}) => ({ 작업본: path.join(d, 'pc'), 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기, ...더 });
  const 벌 = (v, 더 = {}) => Object.fromEntries(Object.entries({ '기획인계.json': `인계${v}`, '요약.md': `요약${v}`, '원자료__lab-en.json': `원${v}`, '댓글__lab-en__우리_a.json': `댓${v}`, ...더 }).map(([f, b]) => [칸(f), b]));
  const 자리들 = ['기획인계.json', '요약.md', '원자료/lab-en.json', '댓글/lab-en/우리_a.json'];
  const 글 = () => 자리들.map(읽);
  const 판 = (v) => [`인계${v}`, `요약${v}`, `원${v}`, `댓${v}`];
  const 처음 = async () => { fs.rmSync(path.join(d, 'pc'), { recursive: true, force: true }); assert.equal((await 받기.받기(옵션(원격본(벌(1), 1000)))).코드, 0); };
  // 미리 보기는 쓰지 않는다
  assert.equal((await 받기.받기(옵션(원격본(벌(1), 1000), { 미리보기: true }))).요약.바꿈.length, 4);
  assert.equal(fs.existsSync(방), false);
  await 처음();
  assert.deepEqual(글(), 판(1));
  assert.deepEqual(표식(), { schema: 'synk-ops-demand-sync/v1', files: Object.fromEntries(Object.entries(벌(1)).map(([rel, b]) => [path.posix.basename(rel), { sha256: crypto.createHash('sha256').update(b).digest('hex'), size: Buffer.byteLength(b), mtime: 1000 }])) });
  const 같음 = await 받기.받기(옵션(원격본(벌(1), 1000)));
  assert.deepEqual([같음.요약.이미받음, 같음.요약.바꿈.length], [4, 0]);
  // GA1 · GA4: 파일 하나만 새로워도 그날 전부를 요청하고 받는다. 나머지가 PC보다 오래된 시각이어도 같다
  const 본 = [];
  const 하나 = 원격본({ ...벌(2), }, (rel) => (rel.endsWith('기획인계.json') ? 2000 : 900));
  assert.equal((await 받기.받기(옵션((짐) => { if (짐.mode === 'read') 본.push(...짐.rels); return 하나(짐); }))).코드, 0);
  assert.equal(본.length, 4);
  assert.deepEqual(글(), 판(2));
  // 파일이 하나 늘어난 날, 같은 시각에 크기만 다른 날도 전부 받는다
  assert.equal((await 받기.받기(옵션(원격본(벌(2, { '요약.json': '{}' }), 900)))).요약.바꿈.length, 1);
  await 처음();
  assert.equal((await 받기.받기(옵션(원격본(벌('1길게'), 1000)))).요약.바꿈.length, 4);
  // 서버가 기한이 지나 일부를 치워도 PC 것은 남고, 그 뒤에도 서버 것으로 본다
  await 처음();
  const 줄인 = (v) => { const x = 벌(v); delete x[칸('댓글__lab-en__우리_a.json')]; return x; };
  assert.equal((await 받기.받기(옵션(원격본(줄인(1), 1000)))).요약.이미받음, 3);
  assert.equal((await 받기.받기(옵션(원격본(줄인(2), 2000)))).코드, 0);
  assert.equal((await 받기.받기(옵션(원격본(벌(3), 3000)))).코드, 0);
  assert.deepEqual(글(), 판(3));
  // GA3: PC가 고침 · 더함 · 표식 없음 · 표식 깨짐 — 서버가 훨씬 새로워도 한 파일도 바꾸지 않는다
  const 탈들 = {
    고침: () => fs.writeFileSync(PC('원자료/lab-en.json'), 'PC'),
    더함: () => write(PC('댓글/lab-ko/x.json'), 'PC'),
    표식없음: () => fs.rmSync(PC('.server-sync.json')),
    표식깨짐: () => fs.writeFileSync(PC('.server-sync.json'), '{'),
    다른판: () => fs.writeFileSync(PC('.server-sync.json'), JSON.stringify({ ...표식(), schema: 'x' })),
  };
  for (const [이름, 탈] of Object.entries(탈들)) {
    await 처음(); 탈();
    const 앞 = 글();
    const r = await 받기.받기(옵션(원격본(벌(2), 9e12)));
    assert.deepEqual([r.코드, r.요약.이미받음, r.요약.바꿈.length], [0, 4, 0], 이름);
    assert.deepEqual(글(), 앞, 이름);
  }
  // 본문을 읽는 사이에 PC가 모으기 시작해도 쓰기 직전에 다시 보고 멈춘다
  await 처음();
  const 새 = 원격본(벌(2), 2000);
  const 늦은 = await 받기.받기(옵션((짐) => { if (짐.mode === 'read') fs.writeFileSync(PC('요약.md'), 'PC'); return 새(짐); }));
  assert.deepEqual([늦은.요약.바꿈.length, 늦은.요약.그대로], [0, 4]);
  assert.deepEqual(글(), ['인계1', 'PC', '원1', '댓1']);
  // 목록을 본 뒤 서버가 다시 내보내면(시각이 다름) 섞지 않고 그날을 미룬다
  await 처음();
  const 바뀜 = await 받기.받기(옵션((짐) => { const v = 새(짐); if (짐.mode === 'read') v.files[1].mtime = 2001; return v; }));
  assert.equal(바뀜.코드, 1);
  assert.equal(바뀜.요약.누락.length, 4);
  assert.deepEqual(글(), 판(1));
  // 중간에 쓰기가 실패하면 바꾼 것을 되돌린다
  const 원래 = fs.renameSync;
  const 앞표식 = 표식();
  let n = 0;
  fs.renameSync = (a, b) => { if (String(b).startsWith(방) && !String(b).endsWith('.server-sync.json') && ++n === 3) throw Object.assign(new Error('막힘'), { code: 'EBUSY' }); return 원래(a, b); };
  let 막힘;
  try { 막힘 = await 받기.받기(옵션(새)); } finally { fs.renameSync = 원래; }
  assert.deepEqual([막힘.코드, 막힘.요약.실패], [1, [`demand-scan/${날}(EBUSY)`]]);
  assert.deepEqual([글(), 표식()], [판(1), 앞표식]);
  assert.deepEqual(fs.readdirSync(방, { recursive: true }).filter((f) => f.endsWith('.tmp')), []);
  // 쓰다가 꺼진 흔적(pending)은 PC 것으로 오인하지 않고 그날을 다시 받는다
  const h = (b) => ({ sha256: crypto.createHash('sha256').update(b).digest('hex'), size: Buffer.byteLength(b), mtime: 2000 });
  fs.writeFileSync(PC('.server-sync.json'), JSON.stringify({ ...앞표식, pending: Object.fromEntries(Object.entries(벌(2)).map(([rel, b]) => [path.posix.basename(rel), h(b)])) }));
  fs.writeFileSync(PC('요약.md'), '요약2');
  assert.equal((await 받기.받기(옵션(새))).코드, 0);
  assert.deepEqual([글(), 표식().pending], [판(2), undefined]);
  // 서버에 인계가 없는 날: 빈 날만 받고, 파일이 있으면 그날 전체를 건너뛴다
  const 인계없음 = (v) => { const x = 벌(v); delete x[칸('기획인계.json')]; return x; };
  assert.equal((await 받기.받기(옵션(원격본(인계없음(3), 9000)))).요약.이미받음, 3);
  assert.deepEqual(글(), 판(2));
  fs.rmSync(방, { recursive: true });
  assert.equal((await 받기.받기(옵션(원격본(인계없음(3), 9000)))).요약.바꿈.length, 3);
  assert.equal((await 받기.받기(옵션(원격본(인계없음(4), 9900)))).요약.이미받음, 3);
  assert.equal((await 받기.받기(옵션(원격본(벌(5), 9950)))).코드, 0);
  assert.deepEqual(글(), 판(5));
});

test('r3 GA5 서버준비.sh: 한도USD가 걸린 키는 자격 넣기에서 거절한다(작업.mjs LIMIT_KEY와 같음)', async (t) => {
  const { 클로드키풀기 } = await imp('tools/서버자동화/lib/작업.mjs');
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  const js = (name) => new RegExp(`^${name}='\\n([\\s\\S]*?)\\n'$`, 'm').exec(prep)[1];
  for (const [한도, 막나] of [[5, true], [0, true], ['', true], [null, false], [undefined, false]]) {
    const d = tmp(t, 'limit');
    const etc = path.join(d, 'etc');
    fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true });
    const 글 = JSON.stringify(키묶음({ list: { 키: [{ 이름: 'a', 키파일: 'a.txt', 한도USD: 한도 }] } }));
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', js('CREDS_JS'), d, etc, JSON.stringify([process.execPath]), js('CREDS_SHARED_JS')], { encoding: 'utf8', input: JSON.stringify({ schema: 'synk-ops-creds/v1', etc: { 'claude-keys.json': Buffer.from(글).toString('base64') } }) });
    assert.equal(r.status, 막나 ? 3 : 0, `${한도} ${r.stderr}`);
    if (막나) assert.match(r.stderr, /CLAUDE_KEYS_SHAPE/);
    assert.equal(fs.existsSync(path.join(etc, 'secrets', 'claude-keys.json')), !막나);
    const 풀기 = () => 클로드키풀기(write(path.join(d, 'b.json'), 글), write(path.join(d, 'out', 'x'), '') && path.join(d, 'out'));
    if (막나) assert.throws(풀기, /LIMIT_KEY/); else 풀기();
  }
});

test('CA4 설치: credsPayload는 기본 readYoutube(자격 파일)와 기본 공용 작업본 경로로도 묶음을 만든다', async (t) => {
  const { credsPayload, REPO: 뿌리 } = await imp('tools/서버자동화/설치.mjs');
  const { 공용작업본 } = require('../tools/lib/공용작업본.js');
  const home = tmp(t, 'home4');
  const f = write(path.join(home, 'yt.json'), JSON.stringify({ ...유튜브값, 남는칸: 'x' }));
  const { payload, 목록 } = withEnv({ SYNK_YOUTUBE_CREDENTIAL_FILE: f }, () => credsPayload({ home, local: home, workspace: () => null, grants: path.join(home, 'g') }));
  const j = JSON.parse(payload);
  assert.deepEqual(JSON.parse(Buffer.from(j.etc['lab-youtube.json'], 'base64')), 유튜브값);
  const 장부 = path.join(공용작업본(뿌리), '.tmp', '사이트방문', 'AI재기.jsonl');
  const 크기 = fs.existsSync(장부) ? fs.statSync(장부).size : 0;
  assert.equal(Object.fromEntries(목록)['data/site-visits-ai/AI재기.jsonl'], 크기);
});

test('CA2 서버준비.sh ensure_venv: 있으면 그대로 두고, SYNK_OPS_UPGRADE_YTDLP=1일 때만 올리며, 갱신이 실패하면 옛 판을 쓴다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'venv');
  const bin = path.join(d, 'venv', 'bin');
  const 판 = write(path.join(bin, 'ver'), 'OLD');
  실행파일(path.join(bin, 'yt-dlp'), '#!/bin/sh\ncat "$(dirname "$0")/ver"\n');
  실행파일(path.join(bin, 'python'), '#!/bin/sh\nexit 0\n');
  // python3 -m venv <자리>: 새 venv 흉내. 새 yt-dlp는 pip이 만든 것처럼 깐 자리의 절대 경로를 박아 둔다.
  const 가짜 = path.join(d, 'fake');
  실행파일(path.join(가짜, 'python3'), `#!/bin/sh
[ "$VENVFAIL" = 1 ] && exit 1
mkdir -p "$3/bin"
cp "$FAKE/newpy" "$3/bin/python"
cp "$FAKE/newpip" "$3/bin/pip"
`);
  실행파일(path.join(가짜, 'apt-get'), '#!/bin/sh\nexit 1\n');
  실행파일(path.join(가짜, 'newpip'), `#!/bin/sh
[ "$PIPFAIL" = 1 ] && exit 1
b=$(dirname "$0")
printf "$NEWVER" > "$b/ver"
{ echo '#!/bin/sh'; echo "$b/python -I && cat $b/ver"; } > "$b/yt-dlp"
chmod +x "$b/yt-dlp"
`);
  실행파일(path.join(가짜, 'newpy'), `#!/bin/sh
[ "$IMPORTFAIL" = 1 ] && case "$0" in *venv-releases*) exit 1;; esac
[ "$SWAPFAIL" = 1 ] && case "$0" in *venv/bin*) exit 1;; esac
exit 0
`);
  const fns = bashFn(path.join(OPS, '서버준비.sh'), ['say', 'die', 'venv_ok', 'venv_link_ok', 'venv_point', 'prune_venvs', 'stage_venv', 'ensure_venv']);
  // Git Bash에서도 진짜 심볼릭 링크를 만든다
  // Git Bash는 임시 폴더를 /c/…와 /tmp 두 이름으로 읽는다 — 링크가 읽히는 이름으로 맞춘다
  const 뿌리 = process.platform === 'win32' ? spawnSync(gitBash(), ['-c', 'cygpath -u "$1"', 'x', d], { encoding: 'utf8' }).stdout.trim() : fs.realpathSync(d);
  const 셸 = (env, 앞 = '') => spawnSync(gitBash(), ['-c', `set -euo pipefail\nOPT="${뿌리}"\nexport FAKE="$OPT/fake"; PATH="$FAKE:$PATH"\n${fns}\n${앞}\nensure_venv`], { encoding: 'utf8', env: { ...process.env, MSYS: 'winsymlinks:nativestrict', SYNK_OPS_UPGRADE_YTDLP: '', PIPFAIL: '', VENVFAIL: '', IMPORTFAIL: '', SWAPFAIL: '', NEWVER: 'NEW', ...env } });
  const go = (env, 앞) => { const r = 셸(env, 앞); assert.equal(r.status, 0, r.stderr); return [r.stdout, fs.readFileSync(판, 'utf8')]; };
  const 링크인가 = () => fs.lstatSync(path.join(d, 'venv')).isSymbolicLink();
  const 판들 = () => { try { return fs.readdirSync(path.join(d, 'venv-releases')).sort(); } catch { return []; } };
  assert.deepEqual(go({}), ['yt-dlp=OLD (이미 있음)\n', 'OLD']);
  assert.equal(링크인가(), false, '업그레이드가 아니면 정상인 옛 폴더를 그대로 둔다');
  // r2 GA3: 만들기 · 설치 · 확인 · 바꿔 넣기 어디서 실패해도 쓰던 venv는 한 글자도 안 바뀌고 임시 폴더는 남지 않는다
  const 지문 = () => fs.readdirSync(bin).sort().map((f) => [f, fs.readFileSync(path.join(bin, f), 'utf8'), fs.statSync(path.join(bin, f)).mtimeMs]);
  const 남음 = () => fs.readdirSync(d).filter((x) => x.startsWith('venv') && x !== 'venv-releases');
  const 실패들 = () => {
    const 앞 = 지문(), 앞판들 = 판들();
    for (const 탈 of ['VENVFAIL', 'PIPFAIL', ...(링크인가() ? [] : ['IMPORTFAIL', 'SWAPFAIL'])]) {
      assert.match(go({ SYNK_OPS_UPGRADE_YTDLP: '1', [탈]: '1' })[0], /갱신이 실패했다/, 탈);
      assert.deepEqual([지문(), 남음(), 판들()], [앞, ['venv'], 앞판들], 탈);
    }
  };
  실패들();
  // 옮기는 사이에 꺼져 venv.old만 남았으면 되돌린다
  fs.renameSync(path.join(d, 'venv'), path.join(d, 'venv.old'));
  assert.deepEqual(go({}), ['yt-dlp=OLD (이미 있음)\n', 'OLD']);
  // 처음 한 번: 진짜 폴더 → 고리
  assert.deepEqual(go({ SYNK_OPS_UPGRADE_YTDLP: '1' }), ['yt-dlp=OLD → NEW\n', 'NEW']);
  assert.deepEqual([링크인가(), 남음(), 판들().length], [true, ['venv'], 1]);
  assert.deepEqual(go({}), ['yt-dlp=NEW (이미 있음)\n', 'NEW']);
  실패들();
  // r3 GA2: 고리가 된 뒤에는 venv 자체를 옮기지 않고 mv -Tf로 고리만 바꾸며, 최신 두 판만 남긴다
  const 감시 = 'mv() { printf "MV %s\\n" "$*" >&2; [ -x "$OPT/venv/bin/yt-dlp" ] || exit 9; command mv "$@"; [ -x "$OPT/venv/bin/yt-dlp" ] || exit 9; }';
  for (const v of ['N2', 'N3', 'N4']) {
    fs.mkdirSync(path.join(d, 'venv-releases', '20260101T000000-꺼짐'), { recursive: true });
    const r = 셸({ SYNK_OPS_UPGRADE_YTDLP: '1', NEWVER: v }, 감시);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, `MV -Tf ${뿌리}/venv.new ${뿌리}/venv\n`);
    assert.equal(fs.readFileSync(판, 'utf8'), v);
    assert.deepEqual([남음(), 판들().length, 판들().includes('20260101T000000-꺼짐')], [['venv'], 2, false]);
  }
  // 바꾼 뒤 확인이 실패하면 앞 고리로 되돌린다
  const 앞가리킴 = fs.realpathSync(path.join(d, 'venv'));
  const 되 = 셸({ SYNK_OPS_UPGRADE_YTDLP: '1', NEWVER: 'BAD' }, 'venv_ok() { case "$1" in */venv) [ "$(cat "$1/bin/ver")" != BAD ];; esac; }');
  assert.match(되.stdout, /갱신이 실패했다/, 되.stderr);
  assert.deepEqual([fs.realpathSync(path.join(d, 'venv')), 남음(), 판들().length], [앞가리킴, ['venv'], 2]);
  // 판 폴더가 사라진 고리는 새로 깔고, 밖을 가리키는 고리는 손대지 않고 멈춘다
  fs.rmSync(앞가리킴, { recursive: true });
  assert.deepEqual(go({ NEWVER: 'N5' }), ['yt-dlp=N5\n', 'N5']);
  const 밖 = path.join(d, '밖');
  fs.mkdirSync(밖);
  const 막힘 = 셸({}, 'ln -sfn "$OPT/밖" "$OPT/venv.new" && mv -Tf "$OPT/venv.new" "$OPT/venv"');
  assert.equal(막힘.status, 1);
  assert.match(막힘.stderr, /밖을 가리키는 고리다/);
  assert.deepEqual(fs.readdirSync(밖), []);
  assert.ok(!/venv\.next"|sed -i/.test(셸함수(fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8'), 'stage_venv').replace('"$v.next"', '')));
  assert.match(fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8'), /^  upgrade-ytdlp\)\s+install_lock; SYNK_OPS_UPGRADE_YTDLP=1; ensure_venv ;;$/m);
  assert.match(fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8'), /has\('--ytdlp갱신'\)\) \{ prepOn\('standby', host, \['upgrade-ytdlp'\]\)/);
});

test('GB1 · GB2 · GB3 · CB1 · CB2 · CB3 팁적용안: 틀린 카드는 내보내지도 적지도 않고 알리며, { ok: true }만 성공이고, 선내보내기는 커밋하지 않는다', async (t) => {
  const d = tmp(t, 'tipgate');
  for (const n of ['good', 'bad']) write(path.join(d, 'docs', '참고카드', '카드', `${n}.md`), n);
  write(path.join(d, 'docs', '참고카드', 'README.md'), 'r');
  write(path.join(d, 'docs', '참고카드', '카드', '하위', 'z.md'), 'z');
  const 자리 = 'docs/참고카드/카드/';
  const 줄 = (카드, 더 = {}) => ({ row: 7, 게시물ID: 'fixture-a', 종류: 'AI 작업 팁', 판단: '기록', 사유: 's', 카드, ...더 });
  const go = (rows, { 답 = { ok: true }, 서버 = true, 표 = '[{"파일":"bad.md","오류":"머리 정보 없음"},{"파일":"good.md"}]' } = {}) => withEnv({ SYNK_TIP_CACHE: path.join(d, 'cache'), SYNK_TIP_EXPORT_BEFORE_REVIEW: undefined, SYNK_TIP_NO_COMMIT: undefined }, async () => {
    const o = { 낸: [], 적은: [], 알림: [], 커밋: 0, 목록갱신: 0, r: null, e: null };
    const mod = 새로부르기('tools/크레딧작업/팁적용안.js');
    const ctx = { 루트: d, 경로: '크레딧', 알림: (x) => o.알림.push(x), 실행: (_e, a) => {
      if (a[1] === 'review') o.적은.push(JSON.parse(fs.readFileSync(a[2], 'utf8')).row);
      if (/커밋/.test(a[0])) o.커밋 += 1;
      if (/참고카드_목록/.test(a[0]) && a.length === 1) o.목록갱신 += 1;
      return { code: 0, stdout: /커밋/.test(a[0]) ? '{"결과":"완료"}' : a[1] === '--json' ? 표 : '' };
    } };
    if (서버) ctx.패치내보내기 = async (x) => { o.낸.push(...x.카드); return typeof 답 === 'function' ? 답() : 답; };
    try { o.r = await mod.사후({ 글: JSON.stringify({ 줄: rows }) }, { 줄: [{ row: 7, 게시물ID: 'fixture-a' }, { row: 8, 게시물ID: 'fixture-b' }] }, ctx); } catch (x) { o.e = x; }
    return o;
  });
  const 둘째 = 줄(`${자리}good.md`, { row: 8, 게시물ID: 'fixture-b' });
  // GB1 · GB3: 걸린 줄만 빠지고 정상 줄은 그대로 간다
  for (const 카드 of [`${자리}bad.md`, 'docs/참고카드/README.md', `${자리}../README.md`, `${자리}하위/z.md`, `${자리}none.md`, '', undefined, 5, { a: 1 }, ['x'], true]) {
    const o = await go([줄(카드), 둘째]);
    assert.equal(o.e, null, String(카드));
    assert.deepEqual([o.낸, o.적은, o.커밋], [[`${자리}good.md`], [8], 0], String(카드));
    assert.ok(o.r.문제.some((x) => x.startsWith('7행')), String(카드));
  }
  assert.deepEqual((await go([줄(`${자리}good.md`)], { 표: '깨짐' })).적은, [], '목록을 못 읽으면 적지 않는다');
  // r2 GA7: 목록이 비었거나 그 카드가 빠져 있으면 내보내지도 적지도 않는다
  for (const 표 of ['[]', '[null]', '[{"파일":"other.md"}]']) {
    const o = await go([줄(`${자리}good.md`)], { 표 });
    assert.deepEqual([o.e, o.낸, o.적은], [null, [], []], 표);
    assert.ok(o.r.문제.some((x) => x.includes('카드 목록에 없음')), 표);
  }
  // r2 GA4: 선내보내기는 README를 고쳐 쓰는 인자 없는 목록 호출을 하지 않고, PC는 종전대로 한다
  assert.equal((await go([줄(`${자리}good.md`)])).목록갱신, 0);
  assert.equal((await go([줄(`${자리}good.md`)], { 서버: false })).목록갱신, 1);
  // GB3: PC 길도 멈추지 않는다
  const pc = await go([줄({ a: 1 }), 둘째], { 서버: false });
  assert.deepEqual([pc.e, pc.적은, pc.커밋], [null, [8], 1]);
  assert.deepEqual((await go([줄(3, { 판단: '기각' })])).적은, [7], '기각은 카드를 쓰지 않으므로 적는다');
  // CB2: { ok: true }만 성공
  for (const 답 of [undefined, null, false, true, {}, { ok: false }, { ok: 1 }, { skipped: 'PENDING' }]) {
    const o = await go([줄(`${자리}good.md`)], { 답: () => 답 });
    assert.match(String(o.e?.message), /적지 않았다/, JSON.stringify(답));
    assert.deepEqual([o.적은, o.알림], [[], []]);
  }
  // GB2
  const ok = await go([줄(`${자리}good.md`)]);
  assert.deepEqual([ok.적은, ok.커밋, ok.r.커밋], [[7], 0, '건너뜀(서버모드)']);
  // CB1: 적은 것이 없어도 서버는 알리고, PC는 종전대로 조용하다
  const 빈 = await go([줄(`${자리}bad.md`)]);
  assert.equal(빈.알림.length, 1);
  assert.match(빈.알림[0], /^\[판단 확인 필요\][\s\S]*확인할 것: .*bad\.md/);
  assert.deepEqual((await go([줄(undefined, { 판단: '지금' })], { 서버: false })).알림, []);
  // CB3
  const src = fs.readFileSync(path.join(REPO, 'tools', '크레딧작업', '팁적용안.js'), 'utf8');
  for (const [platform, 꼴] of [['linux', /^\/h\/\.local\/share\/synk\/tip-cache$/], ['win32', /^C:\/Users\/q1212\/AppData\/Local\/synk\/tip-cache$/]]) {
    const m = { exports: {} };
    require('node:vm').runInNewContext(src, { module: m, __dirname: path.dirname(path.join(REPO, 'tools', '크레딧작업', 'x')), process: { platform, env: {}, execPath: 'node' }, require: (id) => (id === 'path' ? path.posix : id === 'os' ? { homedir: () => '/h' } : fs) });
    const a = m.exports.인자({ 크레딧: true });
    assert.match(a[a.indexOf('--add-dir') + 1], 꼴);
  }
});

// ---------- 자동화 노드(synk-auto-1) 통합 · 채널 팔로워(channel-followers) · media-gc 서비스 계정 ----------

const AUTO1 = Object.freeze({ project: 'project-8e081299-8708-4cc1-9aa', zone: 'asia-northeast3-a', name: 'synk-auto-1', id: '2686786313402650558', ip: '34.47.95.47',
  hostKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJHx8dmsD1OQ39xcGOMH8pIXmKb6S7l5cDmTtIcsqJvb' });

function 가짜SA(t, d, extra = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const file = write(path.join(d, 'sa.json'), JSON.stringify({ type: 'service_account', project_id: 'p', client_email: 'media-gc@p.iam.gserviceaccount.com', private_key_id: 'k1', private_key: pem, ...extra }));
  return { file, publicKey, pem };
}

test('auto1 gcs토큰: 서비스 계정 JSON이 있으면 RS256 JWT로 devstorage.read_write 토큰을 받고, 없으면 SA_FILE_MISSING으로 멈추며(GA5) 키 · 토큰을 내지 않는다', async (t) => {
  const g = await imp('tools/서버자동화/bin/gcs토큰.mjs');
  const d = tmp(t, 'gcs-sa');
  const { file, publicKey, pem } = 가짜SA(t, d);
  const now = Date.parse('2026-12-04T02:20:00Z');
  const 요청 = [];
  const fetchFn = async (u, o) => { 요청.push([u, o]); return { ok: true, json: async () => ({ access_token: 'ya29.SA-TOKEN', expires_in: 3599 }) }; };
  assert.equal(await g.계정토큰받기(file, { fetchFn, now }), 'ya29.SA-TOKEN');
  const [u, o] = 요청[0];
  assert.equal(u, 'https://oauth2.googleapis.com/token');
  assert.equal(o.method, 'POST');
  const body = new URLSearchParams(o.body);
  assert.equal(body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  const [h, c, s] = body.get('assertion').split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'RS256', typ: 'JWT' });
  const claims = JSON.parse(Buffer.from(c, 'base64url'));
  assert.deepEqual(claims, { iss: 'media-gc@p.iam.gserviceaccount.com', scope: 'https://www.googleapis.com/auth/devstorage.read_write', aud: 'https://oauth2.googleapis.com/token', iat: now / 1000, exp: now / 1000 + 3600 });
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')), 'Node 내장 crypto.sign RS256 서명');
  // 자리 고르기: SYNK_GCS_CREDENTIAL_FILE → $CREDENTIALS_DIRECTORY/gcs-media-gc.json → 메타데이터
  const cred = path.join(d, 'cred');
  fs.copyFileSync(file, write(path.join(cred, 'gcs-media-gc.json'), ''));
  assert.equal(g.자격파일({ CREDENTIALS_DIRECTORY: cred }), path.join(cred, 'gcs-media-gc.json'));
  assert.equal(g.자격파일({ SYNK_GCS_CREDENTIAL_FILE: file, CREDENTIALS_DIRECTORY: cred }), file);
  assert.equal(g.자격파일({ CREDENTIALS_DIRECTORY: path.join(d, 'none') }), null);
  assert.throws(() => g.자격파일({ SYNK_GCS_CREDENTIAL_FILE: path.join(d, 'no.json') }), /SA_FILE_MISSING/, '준 자리가 없으면 메타데이터로 새지 않는다');
  요청.length = 0;
  assert.equal(await g.토큰({ env: { CREDENTIALS_DIRECTORY: cred }, fetchFn, now }), 'ya29.SA-TOKEN');
  assert.equal(요청[0][0], 'https://oauth2.googleapis.com/token');
  // GA5: 자격 파일이 없으면 메타데이터로 폴백하지 않고 SA_FILE_MISSING(자동화 노드에는 VM 서비스 계정이 없다)
  const 메타 = [];
  await assert.rejects(() => g.토큰({ env: {}, fetchFn: async (url, opt) => { 메타.push([url, opt.headers['Metadata-Flavor']]); return { ok: true, json: async () => ({ access_token: 'ya29.META' }) }; } }), /SA_FILE_MISSING/);
  assert.deepEqual(메타, [], '메타데이터 서버를 부르지 않는다');
  // 틀린 자격 · 실패 응답은 값 없이 코드만
  const bad = write(path.join(d, 'bad.json'), JSON.stringify({ type: 'authorized_user', client_email: 'x@y', private_key: pem }));
  await assert.rejects(() => g.계정토큰받기(bad, { fetchFn }), (e) => e.message === 'SA_SHAPE' && !e.message.includes('PRIVATE'));
  const uri = write(path.join(d, 'uri.json'), JSON.stringify({ type: 'service_account', client_email: 'x@y', private_key: pem, token_uri: 'https://evil.example/token' }));
  await assert.rejects(() => g.계정토큰받기(uri, { fetchFn }), /SA_TOKEN_URI/);
  await assert.rejects(() => g.계정토큰받기(file, { fetchFn: async () => ({ ok: false, status: 400 }) }), /SA_HTTP_400/);
  await assert.rejects(() => g.계정토큰받기(file, { fetchFn: async () => ({ ok: true, json: async () => ({ access_token: 'a b' }) }) }), /SA_NO_TOKEN/);
  // 직접 실행: 틀린 파일이면 끝 코드 1, 표준 오류에 까닭 코드 한 줄만(개인키 · 토큰 없음)
  const r = spawnSync(process.execPath, [path.join(OPS, 'bin', 'gcs토큰.mjs')], { encoding: 'utf8', env: { ...process.env, SYNK_GCS_CREDENTIAL_FILE: bad } });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr.trim(), 'SA_SHAPE');
});

test('auto1 media-gc: LoadCredential로 받은 gcs-media-gc.json이 있으면 SYNK_GCS_CREDENTIAL_FILE로 넘기고, 목록은 media-gc에만 그 자격을 준다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'gc-sa');
  const envs = [];
  const run = async (cmd, args, opts) => { envs.push(opts.env); return { code: 0, out: JSON.stringify({ status: 'preview' }), err: '' }; };
  await 실행('media-gc', { force: true }, { ...deps, run });
  assert.equal(envs[0].SYNK_GCS_CREDENTIAL_FILE, undefined, '자격이 없으면 경로를 넘기지 않는다(gcs토큰.mjs가 SA_FILE_MISSING으로 멈춘다)');
  write(path.join(p.cred, 'gcs-media-gc.json'), '{}');
  await 실행('media-gc', { force: true }, { ...deps, run });
  assert.equal(envs[1].SYNK_GCS_CREDENTIAL_FILE, path.join(p.cred, 'gcs-media-gc.json'));
  const 목록 = JSON.parse(fs.readFileSync(path.join(OPS, '목록.json'), 'utf8'));
  assert.deepEqual(목록.units.filter((u) => u.credentials.includes('gcs-media-gc.json')).map((u) => u.id), ['media-gc']);
  assert.deepEqual(목록.units.find((u) => u.id === 'media-gc').credentials, ['gcs-media-gc.json']);
});

test('auto1 설치 · 서버준비.sh: gcs_media_gc_standby.json은 형식을 본 뒤 gcs-media-gc.json(root 0600)으로만 넣고, 틀리면 값 없이 거절한다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const d = tmp(t, 'gcs-creds');
  const home = path.join(d, 'home');
  const { pem } = 가짜SA(t, d);
  write(path.join(home, 'SYNK_보안', 'gcs_media_gc_standby.json'), JSON.stringify({ type: 'service_account', client_email: 'media-gc@p.iam.gserviceaccount.com', private_key: pem, client_x509_cert_url: 'drop-me' }));
  const { payload, 목록 } = 설치.credsPayload({ home, local: path.join(d, 'local'), workspace: () => null, youtube: () => null, shared: path.join(d, 'shared'), grants: path.join(d, 'grants') });
  const j = JSON.parse(payload);
  const sa = JSON.parse(Buffer.from(j.etc['gcs-media-gc.json'], 'base64'));
  assert.deepEqual(Object.keys(sa).sort(), ['client_email', 'private_key', 'type'], '필요한 칸만 보낸다');
  assert.ok(목록.some(([n, size]) => n === 'gcs-media-gc.json' && size > 0));
  assert.ok(!JSON.stringify(목록).includes('PRIVATE'), '목록에는 값이 없다');
  write(path.join(home, 'SYNK_보안', 'gcs_media_gc_standby.json'), JSON.stringify({ type: 'service_account', client_email: 'x@y' }));
  assert.throws(() => 설치.credsPayload({ home, local: path.join(d, 'local'), workspace: () => null, youtube: () => null, shared: path.join(d, 'shared'), grants: path.join(d, 'grants') }), /GCS_SA_SHAPE/);
  // 서버준비.sh CREDS_JS: 같은 검사 · secrets/gcs-media-gc.json 0600
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /^CRED_NAMES=\(.* gcs-media-gc\.json\)$/m);
  const js = (name) => new RegExp(`^${name}='\\n([\\s\\S]*?)\\n'$`, 'm').exec(prep)[1];
  const root = path.join(d, 'srv'), etc = path.join(d, 'etc');
  fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true });
  fs.mkdirSync(root, { recursive: true });
  const b = (v) => Buffer.from(JSON.stringify(v)).toString('base64');
  const go = (payload) => spawnSync(process.execPath, ['--input-type=module', '-e', js('CREDS_JS'), root, etc, JSON.stringify([process.execPath]), js('CREDS_SHARED_JS')], { input: JSON.stringify(payload), encoding: 'utf8' });
  const 틀림 = go({ schema: 'synk-ops-creds/v1', etc: { 'gcs-media-gc.json': b({ type: 'authorized_user', client_email: 'x@y', private_key: pem }) } });
  assert.equal(틀림.status, 3, 틀림.stderr);
  assert.match(틀림.stderr, /GCS_SA_SHAPE/);
  assert.ok(!틀림.stderr.includes('PRIVATE KEY'));
  assert.equal(fs.existsSync(path.join(etc, 'secrets', 'gcs-media-gc.json')), false);
  const 됨 = go({ schema: 'synk-ops-creds/v1', etc: { 'gcs-media-gc.json': j.etc['gcs-media-gc.json'] } });
  assert.equal(됨.status, 0, 됨.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(etc, 'secrets', 'gcs-media-gc.json'), 'utf8')), sa);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(etc, 'secrets', 'gcs-media-gc.json')).mode & 0o777, 0o600);
  assert.ok(!됨.stdout.includes('PRIVATE KEY'));
});

test('auto1 실행 channel-followers: 리포 잠금 안에서 서버 줄을 합쳐 채널성과.js --재기 --안올림 --저장소로 재고, 새 줄만 extra · delta에, 성공 회차만 요약을 내보낸 뒤 되돌린다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'cf');
  write(path.join(p.cred, 'lab-youtube.json'), '{"clientId":"a","clientSecret":"b","refreshToken":"c"}');
  const A = (at, n) => JSON.stringify({ at, date: at.slice(0, 10), kind: 'account', account: 'lab-youtube', followers: n, source: 'youtube-api' });
  const ledger = write(path.join(p.repo, 'docs', '_ops', '채널성과.jsonl'), `${A('2026-12-01T01:34:00Z', 10)}\n${A('2026-12-02T01:34:00Z', 11)}\n`);
  const extraFile = write(path.join(p.data, 'channel-followers', 'extra.jsonl'), `${A('2026-12-02T01:34:00Z', 11)}\n${A('2026-12-03T01:34:00Z', 12)}\n`);
  const seen = [];
  let reverted = 0, 재기코드 = 0;
  const run = async (cmd, args, opts) => {
    const tool = path.basename(args[0]);
    seen.push(tool);
    if (tool === '채널성과.js') {
      assert.deepEqual(args.slice(1), ['--재기', '--안올림', '--저장소', p.repo]);
      assert.equal(opts.env.SYNK_CHANNEL_NO_PUSH, '1');
      assert.equal(opts.env.SYNK_YOUTUBE_CREDENTIAL_FILE, path.join(p.cred, 'lab-youtube.json'), 'measureYoutube가 읽을 자격 자리(자식에는 CREDENTIALS_DIRECTORY가 가지 않는다)');
      assert.equal(opts.env.SYNK_WORKSPACE_CREDENTIAL_FILE, path.join(p.cred, 'workspace.json'), '계정성과점검 → 작업실예약 connect가 읽을 자격 자리');
      assert.equal(opts.env.CREDENTIALS_DIRECTORY, undefined);
      assert.equal(fs.readFileSync(ledger, 'utf8').trim().split('\n').length, 3, '서버만 가진 줄을 끼운 장부로 잰다');
      assert.ok(fs.existsSync(path.join(p.state, 'repo.lock')), '리포 잠금을 쥔 채로 돈다');
      fs.appendFileSync(ledger, `${A('2026-12-04T01:34:00Z', 13)}\n`);
      write(path.join(p.repo, 'docs', '마케팅', '채널성과.md'), '# 채널 성과 새판\n');
      return { code: 재기코드, out: '', err: 재기코드 ? 'boom' : '' };
    }
    if (tool === '계정건강.js') {
      assert.deepEqual(args.slice(1), ['--요약쓰기', '--자리', path.join(p.exports, 'sns-health', 'summary.json'), '--저장소', p.repo]);
      assert.ok(fs.readFileSync(ledger, 'utf8').includes('"followers":13'), '새 팔로워 줄 기준으로 건강 요약');
    }
    return { code: 0, out: '', err: '' };
  };
  const r = await 실행('channel-followers', {}, { ...deps, run, revert: () => { reverted += 1; return true; } });
  assert.equal(r.결과.status, 'ok', JSON.stringify(r.결과));
  assert.deepEqual(seen, ['채널성과.js', '계정건강.js']);
  assert.equal(reverted, 1);
  assert.equal(fs.readFileSync(extraFile, 'utf8'), `${A('2026-12-03T01:34:00Z', 12)}\n${A('2026-12-04T01:34:00Z', 13)}\n`, '원격에 든 줄은 걷고(맞추기 성공) 새 줄만 더한다');
  assert.equal(fs.readFileSync(path.join(p.exports, 'channel-followers', 'delta.jsonl'), 'utf8'), fs.readFileSync(extraFile, 'utf8'), 'delta = extra 전체');
  assert.equal(fs.readFileSync(path.join(p.exports, 'channel-followers', '채널성과.md'), 'utf8'), '# 채널 성과 새판\n');
  assert.deepEqual([r.결과.detail.newLines, r.결과.detail.extraPruned, r.결과.detail.deltaLines, r.결과.detail.summaryExported], [1, 1, 2, true]);
  assert.equal(fs.existsSync(path.join(p.state, 'repo.lock')), false, '리포 잠금을 놓는다');
  // 재기가 실패하면 실패로 적고, 요약은 내보내지 않으며(앞 회차 요약을 지킨다) 그래도 되돌린다
  write(path.join(p.exports, 'channel-followers', '채널성과.md'), '# 앞 회차\n');
  fs.writeFileSync(ledger, `${A('2026-12-01T01:34:00Z', 10)}\n${A('2026-12-02T01:34:00Z', 11)}\n`); // 가짜 revert라 리포 장부를 손으로 되돌린다
  fs.writeFileSync(extraFile, `${A('2026-12-03T01:34:00Z', 12)}\n`);
  재기코드 = 1;
  const f = await 실행('channel-followers', {}, { ...deps, run, revert: () => { reverted += 1; return true; } });
  assert.equal(f.결과.status, 'failed');
  assert.match(f.결과.code, /^MEASURE_EXIT_1\/HEALTH_OK$/);
  assert.equal(f.결과.detail.summaryExported, false);
  assert.equal(fs.readFileSync(path.join(p.exports, 'channel-followers', '채널성과.md'), 'utf8'), '# 앞 회차\n');
  assert.equal(reverted, 2);
  // 자격이 없으면 재지 않고 실패(CREDENTIAL_MISSING), 리포는 되돌린다
  fs.rmSync(path.join(p.cred, 'lab-youtube.json'));
  const 없음 = await 실행('channel-followers', {}, { ...deps, run: async () => { throw new Error('돌리면 안 된다'); }, revert: () => { reverted += 1; return true; } });
  assert.deepEqual([없음.결과.status, 없음.결과.code], ['failed', 'CREDENTIAL_MISSING']);
  assert.equal(reverted, 3);
  // 맞추기가 실패한 회차는 extra를 걷지 않는다
  write(path.join(p.cred, 'lab-youtube.json'), '{"clientId":"a","clientSecret":"b","refreshToken":"c"}');
  재기코드 = 0;
  fs.writeFileSync(ledger, `${A('2026-12-03T01:34:00Z', 12)}\n`);
  fs.writeFileSync(extraFile, `${A('2026-12-03T01:34:00Z', 12)}\n`);
  const 낡음 = await 실행('channel-followers', {}, { ...deps, sync: () => ({ ok: true, head: 'x', warning: 'FETCH_FAILED' }), run: async () => ({ code: 0, out: '', err: '' }) });
  assert.equal(낡음.결과.status, 'ok', JSON.stringify(낡음.결과));
  assert.deepEqual([낡음.결과.detail.extraPruned, 낡음.결과.detail.synced], [0, false]);
  assert.ok(fs.readFileSync(extraFile, 'utf8').includes('"followers":12'));
});

test('auto1 목록 · 단위: channel-followers는 16번째 단위(KST 10:34 = UTC 01:34, synk-ops, workspace · lab-youtube 자격)이고 쓰기 자리는 리포 · 자기 칸 · sns-health뿐이다', async () => {
  const 목록 = JSON.parse(fs.readFileSync(path.join(OPS, '목록.json'), 'utf8'));
  const u = 목록.units.find((x) => x.id === 'channel-followers');
  assert.equal(목록.units.length, 17);
  assert.deepEqual(u, {
    id: 'channel-followers', unit: 'synk-ops-channel-followers', job: 'channel-followers', mode: null, user: 'synk-ops', kst: '10:34', calendarUtc: ['*-*-* 01:34:00'],
    credentials: ['workspace.json', 'lab-youtube.json'], timeoutMin: 25, maxAgeHours: 36,
    exports: ['channel-followers/delta.jsonl', 'channel-followers/delta-NNN.jsonl', 'channel-followers/채널성과.md', 'sns-health/summary.json'], replaces: ['SYNK 게시 성과 판정'],
  });
  assert.ok(목록.jobs['channel-followers']);
  const 만들기 = await imp('tools/서버자동화/단위만들기.mjs');
  assert.deepEqual(만들기.쓰기자리['channel-followers'], ['repo', 'data/channel-followers', 'exports/channel-followers', 'exports/sns-health']);
  const svc = fs.readFileSync(path.join(OPS, 'systemd', 'synk-ops-channel-followers.service'), 'utf8');
  assert.match(svc, /^ExecStart=\/opt\/synk-ops\/bin\/node \/opt\/synk-ops\/app\/tools\/서버자동화\/bin\/실행\.mjs channel-followers$/m);
  assert.match(fs.readFileSync(path.join(OPS, 'systemd', 'synk-ops-channel-followers.timer'), 'utf8'), /^OnCalendar=\*-\*-\* 01:34:00 UTC$/m);
  const r = spawnSync(process.execPath, [path.join(OPS, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  // 얇은 리포에 채널 재기가 읽는 파일이 들고, 서버 폴더가 준비된다
  const { SPARSE } = await imp('tools/서버자동화/lib/공통.mjs');
  for (const x of ['/docs/마케팅/온라인마케팅지도/engagement/company/account-catalog.mjs', '/docs/마케팅/온라인마케팅지도/engagement/analytics.mjs', '/docs/마케팅/sns-계정.json', '/docs/마케팅/채널성과.md', '/docs/_ops/채널성과.jsonl']) assert.ok(SPARSE.includes(x), x);
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /^d \$ROOT\/data\/channel-followers 0750 synk-ops synk-ops -$/m);
  assert.match(prep, /^d \$ROOT\/exports\/channel-followers 2750 synk-ops \$EXPORT_GROUP -$/m);
});

test('auto1 받기 channel-followers: delta를 채널 장부에 겹치지 않게 시각 순서로 합치고 요약 · 올리기를 하며, 실패는 channel-followers-pending.json으로 다음 회차가 잇는다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  assert.ok(받기.받을칸인가('channel-followers/delta.jsonl') && 받기.받을칸인가('channel-followers/delta-002.jsonl') && 받기.받을칸인가('channel-followers/채널성과.md'));
  assert.ok(!받기.받을칸인가('channel-followers/extra.jsonl'));
  assert.match(fs.readFileSync(path.join(OPS, 'bin', '내보내기읽기.py'), 'utf8'), /'channel-followers': 1/);
  const d = tmp(t, 'recv-cf');
  const 작업본 = path.join(d, 'repo');
  const A = (at, n) => JSON.stringify({ at, date: at.slice(0, 10), kind: 'account', account: 'lab-youtube', followers: n, source: 'youtube-api' });
  const ledger = write(path.join(작업본, 'docs', '_ops', '채널성과.jsonl'), `${A('2026-12-01T01:34:00Z', 10)}\n${A('2026-12-03T09:00:00Z', 12)}\n`);
  let files = { 'channel-followers/delta.jsonl': `${A('2026-12-02T01:34:00Z', 11)}\n${A('2026-12-01T01:34:00Z', 10)}\n${A('2026-12-04T01:34:00Z', 13)}\n`, 'channel-followers/채널성과.md': '# 서버 채널 요약\n' };
  const 읽기 = (짐) => (짐.mode === 'list'
    ? { present: true, entries: Object.entries(files).map(([rel, b]) => ({ rel, size: Buffer.byteLength(b), mtime: 5000 })) }
    : { files: 짐.rels.map((rel) => { const b = Buffer.from(files[rel]); return { rel, size: b.length, mtime: 5000, sha256: crypto.createHash('sha256').update(b).digest('hex'), body: b.toString('base64') }; }) });
  const 채널요약 = [], 게시요약 = [], 올림 = [];
  let 올림결과 = '실패', 요약됨 = true;
  const 옵션 = {
    작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 지원사업: path.join(d, 'grants'), 읽기,
    요약다시: (root) => { 게시요약.push(root); return { ok: true }; },
    채널요약다시: (root) => { 채널요약.push(root); return 요약됨 ? { ok: true } : { ok: false, error: 'EXIT_1' }; },
    올리기: async (root, 경로들, 메시지) => { 올림.push([root, 경로들, 메시지]); return { 결과: 올림결과, 이유: 'push rejected' }; },
  };
  const 대기 = path.join(작업본, '.tmp', '서버자동화', 'channel-followers-pending.json');
  // 미리 보기는 쓰지 않는다
  const 미리 = await 받기.받기({ ...옵션, 미리보기: true });
  assert.ok(미리.요약.바꿈.some((x) => x.rel === 'channel-followers/delta.jsonl' && x.더함 === 2));
  assert.ok(!fs.readFileSync(ledger, 'utf8').includes('"followers":13'));
  assert.equal(채널요약.length + 올림.length, 0);
  // 1회차: 합치고 요약은 되지만 올리기가 실패 → 1, 남은 표시(올리기 남음)
  const r1 = await 받기.받기(옵션);
  assert.equal(r1.코드, 1, r1.알림.join(' '));
  assert.deepEqual(fs.readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l).followers), [10, 11, 12, 13], '시각 순서로 끼우고 같은 줄은 한 번만');
  assert.deepEqual(채널요약, [작업본]);
  assert.deepEqual(게시요약, [], '게시 성과 요약은 건드리지 않는다');
  assert.deepEqual(올림.map((x) => x[1]), [['docs/_ops/채널성과.jsonl', 'docs/마케팅/채널성과.md']], '그 두 경로만 올린다');
  assert.match(올림[0][2], /채널 성과 — 서버 재기 2줄 받음/);
  assert.equal(r1.요약.채널성과요약, '다시 만듦');
  assert.match(r1.요약.채널장부올리기, /^실패/);
  assert.deepEqual([JSON.parse(fs.readFileSync(대기, 'utf8')).summaryPending, JSON.parse(fs.readFileSync(대기, 'utf8')).pushPending], [false, true]);
  assert.equal(fs.readFileSync(path.join(작업본, '.tmp', '서버자동화', '채널성과_서버.md'), 'utf8'), '# 서버 채널 요약\n');
  // 2회차: 새 줄이 없어도 남은 올리기를 다시 하고, 되면 표시를 지운다
  올림결과 = '올림';
  const r2 = await 받기.받기(옵션);
  assert.equal(r2.코드, 0, r2.알림.join(' '));
  assert.equal(올림.length, 2);
  assert.equal(채널요약.length, 1, '이미 된 요약은 다시 만들지 않는다');
  assert.equal(fs.existsSync(대기), false);
  // 3회차: 같은 delta면 아무것도 하지 않는다
  const r3 = await 받기.받기(옵션);
  assert.equal(r3.코드, 0);
  assert.equal(올림.length, 2);
  // 장부를 바꾸기 직전에 표시를 먼저 적는다 — 요약이 실패하면 올리지 않고 다음 회차가 요약부터 한다
  files = { 'channel-followers/delta.jsonl': `${A('2026-12-05T01:34:00Z', 14)}\n` };
  요약됨 = false;
  const r4 = await 받기.받기(옵션);
  assert.equal(r4.코드, 1);
  assert.equal(올림.length, 2, '요약이 안 되면 올리지 않는다');
  assert.equal(JSON.parse(fs.readFileSync(대기, 'utf8')).summaryPending, true);
  assert.ok(fs.readFileSync(ledger, 'utf8').includes('"followers":14'));
  요약됨 = true;
  const r5 = await 받기.받기(옵션);
  assert.equal(r5.코드, 0, r5.알림.join(' '));
  assert.equal(올림.length, 3);
  assert.equal(fs.existsSync(대기), false);
  // 미리 보기는 남은 일을 알리기만 한다
  write(대기, '{"summaryPending":false,"pushPending":true}');
  const 미리2 = await 받기.받기({ ...옵션, 미리보기: true });
  assert.match(미리2.요약.남은채널일, /있음/);
  assert.equal(올림.length, 3);
});

test('auto1 채널성과.js: --저장소의 계정 목록 · 장부 · 요약을 쓰고, --안올림 · SYNK_CHANNEL_NO_PUSH=1이면 올리지 않는다', async (t) => {
  const 채널 = require('../tools/채널성과.js');
  const d = tmp(t, 'channel-repo');
  write(path.join(d, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: { 'x-hand': { brand: 'SYNK', platform: 'threads', handle: '@x' } } }));
  const logs = [];
  const orig = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  try {
    await withEnv({ SYNK_CHANNEL_NO_PUSH: undefined }, () => 채널.main(['--적기', 'x-hand', '팔로워=5', '--저장소', d, '--안올림']));
    await withEnv({ SYNK_CHANNEL_NO_PUSH: '1' }, () => 채널.main(['--요약', '--저장소', d]));
  } finally { console.log = orig; }
  const rows = fs.readFileSync(path.join(d, 'docs', '_ops', '채널성과.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => [r.account, r.followers, r.source]), [['x-hand', 5, 'hand']]);
  assert.match(fs.readFileSync(path.join(d, 'docs', '마케팅', '채널성과.md'), 'utf8'), /x-hand/);
  assert.equal(logs.filter((l) => /올리지 않음\(--안올림\)/.test(l)).length, 2, '두 길 모두 올리지 않는다');
  assert.ok(logs.some((l) => l.includes('요약을 다시 만들었습니다: docs/마케팅/채널성과.md')));
  assert.deepEqual(채널.repoFiles(d), { repo: path.resolve(d), accounts: path.join(d, 'docs', '마케팅', 'sns-계정.json'), ledger: path.join(d, 'docs', '_ops', '채널성과.jsonl'), summary: path.join(d, 'docs', '마케팅', '채널성과.md') });
  await assert.rejects(() => 채널.main(['--요약', '--저장소']), /--저장소 뒤에 폴더/);
  // 기존 exports 유지
  for (const k of ['loadAccounts', 'readLedger', 'appendLedger', 'summarize', 'measureAll', 'serverEntries', 'unseenServerEntries', 'measureServer']) assert.equal(typeof 채널[k], 'function', k);
});

test('auto1 주노드준비.sh: known_hosts는 synk-auto-1 고정 주소(34.47.95.47)를 받고 다른 주소는 되돌리며, 설치.mjs가 그 줄을 만든다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  assert.equal(설치.primaryKnownLine(), `${AUTO1.ip} ${AUTO1.hostKey}\n`);
  assert.equal(설치.standbyHostKey(), AUTO1.hostKey);
  const d = tmp(t, 'primary-auto1');
  const bin = path.join(d, 'bin');
  실행파일(path.join(bin, 'id'), '#!/bin/sh\necho 0\n');
  실행파일(path.join(bin, 'hostname'), '#!/bin/sh\necho p\n');
  실행파일(path.join(bin, 'install'), '#!/bin/sh\nfor a; do last=$a; done\nmkdir -p "$last"\n');
  for (const n of ['chown', 'python3', 'systemd-analyze', 'systemctl']) 실행파일(path.join(bin, n), '#!/bin/sh\nexit 0\n');
  실행파일(path.join(bin, 'ssh-keygen'), '#!/bin/sh\ncase " $* " in *" -y "*) echo "ssh-ed25519 AAAAREGENERATED";; *) exit 9;; esac\n');
  const opt = path.join(d, 'opt'), etc = path.join(d, 'etc'), units = path.join(d, 'units'), bk = path.join(d, 'bk');
  fs.mkdirSync(units, { recursive: true });
  fs.mkdirSync(bk);
  write(path.join(etc, 'standby_ingest_key'), 'PRIVATE');
  const sh = fs.readFileSync(path.join(OPS, 'primary', '주노드준비.sh'), 'utf8')
    .replace(/^OPT=.*$/m, `OPT="${셸경로(opt)}"`).replace(/^ETC=.*$/m, `ETC="${셸경로(etc)}"`).replace(/^UNITS=.*$/m, `UNITS="${셸경로(units)}"`)
    .replace('/root/.synk-ops-primary-backup.XXXXXXXX', `${셸경로(bk)}/b.XXXXXXXX`);
  const b64 = (s) => Buffer.from(s).toString('base64');
  const go = (known) => spawnSync(gitBash(), ['-s', '--', 'install'], { input: `PATH="${셸경로(bin)}:$PATH"\n${sh.replace(/^#!.*\n/, '')}`, encoding: 'utf8',
    env: { ...process.env, SYNK_PY_B64: b64('print(1)\n'), SYNK_SVC_B64: b64('[Service]\n'), SYNK_TIMER_B64: b64('[Timer]\n'), SYNK_KNOWN_B64: b64(known) } });
  const 됨 = go(설치.primaryKnownLine());
  assert.equal(됨.status, 0, `${됨.stdout}\n${됨.stderr}`);
  assert.equal(fs.readFileSync(path.join(etc, 'known_hosts'), 'utf8'), 설치.primaryKnownLine());
  const 옛 = go(`10.77.0.3 ${AUTO1.hostKey}\n`);
  assert.equal(옛.status, 0, '옛 사설 주소도 받는다(시험 · 되돌리기)');
  const 남 = go(`1.2.3.4 ${AUTO1.hostKey}\n`);
  assert.notEqual(남.status, 0);
  assert.match(남.stderr, /자동화 노드 호스트 키 꼴이 틀리다/);
  assert.equal(fs.readFileSync(path.join(etc, 'known_hosts'), 'utf8'), `10.77.0.3 ${AUTO1.hostKey}\n`, '틀리면 설치 전 파일로 되돌린다');
  // 주 노드 내보내기의 기본 받는 곳은 synk-auto-1 고정 주소(환경변수로 바꿀 수 있다)
  const py = fs.readFileSync(path.join(OPS, 'primary', 'post-perf-export.py'), 'utf8');
  assert.match(py, /^STANDBY = os\.environ\.get\("SYNK_OPS_STANDBY", "34\.47\.95\.47"\)$/m);
});

test('auto1 서버준비.sh install_ingest_key: authorized_keys from=에 주 노드 사설 · 공인 주소(10.77.0.2,34.64.75.9)만 넣는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /^PRIMARY_PUBLIC_IP=34\.64\.75\.9$/m);
  assert.match(prep, /^INGEST_FROM="\$PRIMARY_IP,\$PRIMARY_PUBLIC_IP"$/m);
  const d = tmp(t, 'ingest');
  const bin = path.join(d, 'bin');
  for (const n of ['chown', 'sshd', 'systemctl']) 실행파일(path.join(bin, n), '#!/bin/sh\nexit 0\n');
  const ak = path.join(d, 'ingest', '.ssh', 'authorized_keys');
  fs.mkdirSync(path.dirname(ak), { recursive: true });
  const conf = path.join(d, 'sshd_config.d', '60-synk-ops-ingest.conf');
  fs.mkdirSync(path.dirname(conf), { recursive: true });
  const cmd = 실행파일(path.join(d, '스냅샷받기.sh'), '#!/bin/sh\nexit 0\n');
  const head = prep.slice(0, prep.indexOf('cmd=${1:-}')).replace(/^\[ "\$\(id -u\)" = 0 \].*$/m, '').replace(/^INGEST_CMD=.*$/m, `INGEST_CMD="${셸경로(cmd)}"`);
  const fn = /install_ingest_key\(\) \{[\s\S]*?\n\}/.exec(prep)[0]
    .replace('ak=/var/lib/synk-ops-ingest/.ssh/authorized_keys', `ak="${셸경로(ak)}"`)
    .replace('conf=/etc/ssh/sshd_config.d/60-synk-ops-ingest.conf', `conf="${셸경로(conf)}"`)
    .replace('[ -d /etc/ssh/sshd_config.d ]', `[ -d "${셸경로(path.dirname(conf))}" ]`)
    .replace('/root/.synk-ops-ingest-backup.XXXXXXXX', `${셸경로(d)}/bk.XXXXXXXX`);
  const pub = `ssh-ed25519 ${'B'.repeat(68)}`;
  const r = spawnSync(gitBash(), ['-c', `PATH="${셸경로(bin)}:$PATH"\n${head}\n${fn}\ninstall_ingest_key "${Buffer.from(pub).toString('base64')}"`], { encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.equal(fs.readFileSync(ak, 'utf8'), `from="10.77.0.2,34.64.75.9",command="${셸경로(cmd)}",restrict,no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ${pub} synk-ops-primary\n`);
  assert.match(r.stdout, /ingest key installed \(from=10\.77\.0\.2,34\.64\.75\.9\)/);
});

test('auto1 노드 정본: 설치 · 받기 · argon · 백업 · me2가 synk-auto-1(clasp · x-goog-user-project · synk_auto 열쇠 · synk-auto 별칭)을 가리킨다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  assert.deepEqual({ ...설치.STANDBY }, { name: AUTO1.name, project: AUTO1.project, zone: AUTO1.zone, id: AUTO1.id, staticIp: AUTO1.ip });
  assert.deepEqual({ ...설치.PRIMARY }, { name: 'synk-company-1', zone: 'asia-northeast3-a', id: '6695198820229895670', privateIp: '10.77.0.2', staticIp: '34.64.75.9' });
  assert.equal(path.basename(설치.sshKey('standby')), 'synk_auto');
  assert.equal(path.basename(설치.sshKey('primary')), 'synk_company_20261008');
  // 주소: 노드.mjs의 토큰 · currentAddress를 쓰고, 고정 주소가 아니면 멈춘다
  const 노드 = await imp('tools/자동화서버/노드.mjs');
  const 가짜 = (ip) => ({ PROJECT: 노드.PROJECT, NAME: 노드.NAME, ZONE: 노드.ZONE, KNOWN: path.join(os.tmpdir(), 'none-known'), 토큰: async () => 'tok', currentAddress: async ({ tok }) => { assert.equal(tok, 'tok'); return ip; } });
  // 설치는 고정 id(.id)가 정본과 같아야 한다(GB3) — 맞는 .id를 둔 자리로 본다.
  const 설치known = path.join(tmp(t, 'auto-std'), 'known');
  write(`${설치known}.id`, `${AUTO1.id}\n`);
  const 설치가짜 = (ip) => ({ ...가짜(ip), KNOWN: 설치known });
  assert.equal(await 설치.standbyAddress({ 노드: 설치가짜(AUTO1.ip) }), AUTO1.ip);
  await assert.rejects(() => 설치.standbyAddress({ 노드: 설치가짜('9.9.9.9') }), /NODE_MISMATCH/);
  await assert.rejects(() => 설치.standbyAddress({ 노드: { ...설치가짜(AUTO1.ip), NAME: 'other' } }), /STANDBY_NODE_MISMATCH/);
  await assert.rejects(() => 설치.standbyAddress({ 노드: 가짜(AUTO1.ip) }), /STANDBY_ID_MISMATCH/, '.id가 없으면 멈춘다');
  assert.deepEqual([노드.PROJECT, 노드.ZONE, 노드.NAME, 노드.ALIAS, path.basename(노드.KEY), path.basename(노드.KNOWN)], [AUTO1.project, AUTO1.zone, AUTO1.name, 'synk-auto', 'synk_auto', 'known_hosts_synk_auto']);
  // 받기.cjs 자동화노드 정본: 노드.mjs를 직접 쓰고 이름 · 고정 id · 고정 IP를 대조한다
  const 받기모듈 = require('../tools/서버자동화/받기.cjs');
  assert.deepEqual({ ...받기모듈.자동화노드 }, { name: AUTO1.name, project: AUTO1.project, zone: AUTO1.zone, id: AUTO1.id, staticIp: AUTO1.ip });
  assert.ok(Object.isFrozen(받기모듈.자동화노드));
  // 받기는 관리 열쇠 synk_auto가 아니라 받기 전용 열쇠 synk_ops_pull로 synk-ops-pull에 붙는다(GA6).
  assert.deepEqual([path.basename(받기모듈.KEY), path.basename(받기모듈.KNOWN), 받기모듈.ALIAS, 받기모듈.PULL_USER], ['synk_ops_pull', 'known_hosts_synk_auto', 'synk-auto', 'synk-ops-pull']);
  const d = tmp(t, 'auto-id');
  const known = path.join(d, 'known');
  assert.equal(await 받기모듈.자동화노드주소({ 노드: 가짜(AUTO1.ip) }), AUTO1.ip, '.id 파일이 없으면 노드.mjs가 판단한다');
  write(`${known}.id`, `${AUTO1.id}\n`);
  assert.equal(await 받기모듈.자동화노드주소({ 노드: { ...가짜(AUTO1.ip), KNOWN: known } }), AUTO1.ip);
  await assert.rejects(() => 받기모듈.자동화노드주소({ 노드: { ...가짜('9.9.9.9'), KNOWN: known } }), /STANDBY_IDENTITY_OR_STATE_MISMATCH/, '고정 IP가 아니면 멈춘다');
  await assert.rejects(() => 받기모듈.자동화노드주소({ 노드: { ...가짜(AUTO1.ip), KNOWN: known, NAME: 'other' } }), /STANDBY_IDENTITY_OR_STATE_MISMATCH/, '다른 노드 모듈은 쓰지 않는다');
  write(`${known}.id`, '123456\n');
  await assert.rejects(() => 받기모듈.자동화노드주소({ 노드: { ...가짜(AUTO1.ip), KNOWN: known } }), /STANDBY_IDENTITY_OR_STATE_MISMATCH/, '다른 인스턴스에 고정된 키는 쓰지 않는다');
  assert.doesNotMatch(fs.readFileSync(path.join(REPO, 'tools', '서버자동화', '받기.cjs'), 'utf8'), /scan-read/);
  // 백업 상태 읽기 · me2 일꾼이 쓰는 research 노드
  const { NODES } = require('../tools/server-backup/read-status.cjs');
  const research = NODES.find((n) => n.role === 'research');
  assert.deepEqual(research, { role: 'research', project: AUTO1.project, id: AUTO1.id, name: AUTO1.name, zone: AUTO1.zone, auth: 'clasp', alias: 'synk-auto', hostKey: AUTO1.hostKey, key: 'synk_auto' });
  assert.equal(research.privateIp, undefined);
  assert.equal(NODES.find((n) => n.role === 'company').id, '6695198820229895670');
  const rs = fs.readFileSync(path.join(REPO, 'tools', 'server-backup', 'read-status.cjs'), 'utf8');
  assert.match(rs, /'x-goog-user-project':n\.project\|\|PROJECT/);
  const me2 = fs.readFileSync(path.join(REPO, 'tools', 'me2-face-worker', '설치.mjs'), 'utf8');
  assert.match(me2, /node\.auth === 'clasp' \? await \(await import\('\.\.\/자동화서버\/노드\.mjs'\)\)\.토큰\(\)/);
  assert.match(me2, /projects\/\$\{project\}\/zones/);
  assert.match(me2, /'x-goog-user-project': project/);
});

test('GA3: post-perf와 channel-followers는 계정 건강 요약 전에 두 작업의 미반영 delta를 모두 리포 장부에 끼워 서로의 최신 측정 시각을 되돌리지 않는다', async (t) => {
  const { 실행, 미반영델타합치기 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'ga3');
  write(path.join(p.cred, 'lab-youtube.json'), '{"clientId":"a","clientSecret":"b","refreshToken":"c"}');
  const now = Date.parse('2026-12-04T03:34:00Z');
  const P = (at) => JSON.stringify({ at, kind: '판정', post: 'youtube:A', point: '24h', verdict: at });
  const C = (at) => JSON.stringify({ at, date: at.slice(0, 10), kind: 'account', account: 'lab-youtube', followers: Date.parse(at) % 1000, source: 'youtube-api' });
  const 게시장부 = path.join(p.repo, 'docs', '_ops', '게시성과.jsonl');
  const 채널장부 = path.join(p.repo, 'docs', '_ops', '채널성과.jsonl');
  const 원격 = () => { write(게시장부, `${P('2026-12-01T00:00:00Z')}\n`); write(채널장부, `${C('2026-12-01T01:34:00Z')}\n`); };
  원격();
  // 앞 회차들이 낸(아직 origin에 들지 않은) 두 작업의 delta
  write(path.join(p.exports, 'post-perf', 'delta.jsonl'), `${P('2026-12-03T21:34:00Z')}\n`);
  write(path.join(p.exports, 'channel-followers', 'delta-001.jsonl'), `${C('2026-12-03T01:34:00Z')}\n`);
  write(path.join(p.exports, 'channel-followers', 'delta-002.jsonl'), `${C('2026-12-04T01:34:00Z')}\n`);
  // 각 작업의 extra는 자기 delta와 같다(델타내보내기가 매 회차 extra 전체를 다시 쓴다)
  write(path.join(p.data, 'post-perf', 'extra.jsonl'), `${P('2026-12-03T21:34:00Z')}\n`);
  write(path.join(p.data, 'channel-followers', 'extra.jsonl'), `${C('2026-12-03T01:34:00Z')}\n${C('2026-12-04T01:34:00Z')}\n`);
  write(path.join(p.inbox, 'post-perf-snapshot.json'), JSON.stringify({ checkedAt: new Date(now - 60_000).toISOString(), channels: [], entries: [], posts: [], snapshots: [] }));
  const 건강때 = [];
  const run = async (cmd, args) => {
    if (path.basename(args[0]) === '계정건강.js') 건강때.push({ 게시: fs.readFileSync(게시장부, 'utf8'), 채널: fs.readFileSync(채널장부, 'utf8') });
    return { code: 0, out: '', err: '' };
  };
  const revert = () => { 원격(); return true; };
  const cf = await 실행('channel-followers', {}, { ...deps, run, revert, now: () => now });
  assert.equal(cf.결과.status, 'ok', JSON.stringify(cf.결과));
  assert.ok(건강때[0].게시.includes('2026-12-03T21:34:00Z'), 'channel-followers가 쓴 건강 요약에도 post-perf 최신 시각이 남는다');
  assert.ok(건강때[0].채널.includes('2026-12-04T01:34:00Z'));
  assert.equal(cf.결과.detail.deltaMerged['post-perf'], 1);
  const pp = await 실행('post-perf', {}, { ...deps, run, revert, now: () => now });
  assert.equal(pp.결과.status, 'ok', JSON.stringify(pp.결과));
  assert.ok(건강때[1].채널.includes('2026-12-04T01:34:00Z') && 건강때[1].채널.includes('2026-12-03T01:34:00Z'), 'post-perf가 쓴 건강 요약에도 channel-followers 최신 시각이 남는다');
  assert.ok(건강때[1].게시.includes('2026-12-03T21:34:00Z'));
  assert.equal(pp.결과.detail.deltaMerged['channel-followers'], 2);
  // 헬퍼 자체: 시각 순서로 끼우고, 두 번 불러도 같은 줄은 한 번만
  원격();
  미반영델타합치기({ p });
  const 둘째 = 미반영델타합치기({ p });
  assert.deepEqual(둘째, { 'post-perf': 0, 'channel-followers': 0 });
  assert.deepEqual(fs.readFileSync(채널장부, 'utf8').trim().split('\n').map((l) => JSON.parse(l).at), ['2026-12-01T01:34:00Z', '2026-12-03T01:34:00Z', '2026-12-04T01:34:00Z']);
});

// ---------- 교차 검수 consolidate-auto1-wave1 반영(GA2 · GA4 · GA5 · GA6 · GB1 · GB2 · GB3 · GB4 · GB6) ----------

const 채널계정 = { accounts: { 'lab-youtube': { brand: 'LAB', platform: 'youtube', handle: '@synk' }, 'mn-instagram': { brand: 'MN', platform: 'instagram', handle: '@mn' } } };

function 채널받기판(t, name, files) {
  const d = tmp(t, name);
  const 작업본 = path.join(d, 'repo');
  write(path.join(작업본, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify(채널계정));
  const 읽기 = (짐) => (짐.mode === 'list'
    ? { present: true, entries: Object.entries(files).map(([rel, b]) => ({ rel, size: Buffer.byteLength(b), mtime: 5000 })) }
    : { files: 짐.rels.map((rel) => { const b = Buffer.from(files[rel]); return { rel, size: b.length, mtime: 5000, sha256: crypto.createHash('sha256').update(b).digest('hex'), body: b.toString('base64') }; }) });
  return { d, 작업본, 읽기, ledger: path.join(작업본, 'docs', '_ops', '채널성과.jsonl') };
}

test('GA2 · GB1: 받기는 계획 뒤 --적기가 더한 손 줄을 채널 잠금 안에서 다시 읽어 지키고, 잠금이 잡혀 있으면 받기는 미루고 --적기는 쓰지 않고 멈춘다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const 채널 = require('../tools/채널성과.js');
  const A = (at, n) => JSON.stringify({ at, date: at.slice(0, 10), kind: 'account', account: 'lab-youtube', followers: n, source: 'youtube-api' });
  const delta = `${A('2026-12-03T01:34:00Z', 12)}\n${A('2026-12-04T01:34:00Z', 13)}\n`;
  const { d, 작업본, ledger } = 채널받기판(t, 'ga2', { 'channel-followers/delta.jsonl': delta });
  write(ledger, `${A('2026-12-01T01:34:00Z', 10)}\n`);
  const c = 받기.설정({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 채널잠금기다림ms: 0 });
  // 1. 받기가 기존 장부를 미리 읽어 계획을 세운다
  const p = 받기.계획('channel-followers/delta.jsonl', { buf: Buffer.from(delta), mtime: 5000 }, c);
  assert.equal(p.할일, '합침');
  assert.ok(!p.글.toString().includes('"source":"hand"'));
  // 2. 그사이 다른 프로세스가 --적기로 손 줄을 더한다(같은 잠금을 잡고 쓴다)
  const 적기 = spawnSync(process.execPath, [path.join(REPO, 'tools', '채널성과.js'), '--적기', 'mn-instagram', '팔로워=77', '--저장소', 작업본, '--안올림'], { encoding: 'utf8', env: { ...process.env, SYNK_CHANNEL_NO_PUSH: '1' } });
  assert.equal(적기.status, 0, 적기.stderr);
  // 3. 받기 쓰기는 잠금 안에서 장부를 다시 읽어 합치므로 손 줄이 사라지지 않는다
  const 됨 = 받기.채널장부쓰기(c, Buffer.from(delta));
  assert.deepEqual([됨.할일, 됨.더함], ['합침', 2]);
  const 줄 = fs.readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(줄.some((e) => e.source === 'hand' && e.account === 'mn-instagram' && e.followers === 77), '--적기 손 줄이 남는다');
  assert.deepEqual(줄.filter((e) => e.account === 'lab-youtube').map((e) => e.followers), [10, 12, 13]);
  assert.equal(fs.existsSync(채널.장부잠금자리(작업본)), false, '받기는 쓰고 나서 잠금을 푼다(요약 다시 만들기가 같은 잠금을 잡는다)');
  // 4. 잠금이 잡혀 있으면(살아 있는 다른 프로세스) 받기는 장부를 건드리지 않고 미룬다
  const 풀기 = 채널.장부잠금(작업본);
  t.after(() => 풀기());
  const 앞 = fs.readFileSync(ledger, 'utf8');
  assert.deepEqual(받기.채널장부쓰기(c, Buffer.from(`${A('2026-12-05T01:34:00Z', 14)}\n`)), { 할일: '잠김', 더함: 0 });
  assert.equal(fs.readFileSync(ledger, 'utf8'), 앞);
  // 5. --적기도 잠금을 못 잡으면 장부 · 요약을 쓰지 않고 CHANNEL_LEDGER_LOCKED로 끝난다
  const 막힘 = spawnSync(process.execPath, [path.join(REPO, 'tools', '채널성과.js'), '--적기', 'mn-instagram', '팔로워=78', '--저장소', 작업본, '--안올림'], { encoding: 'utf8', env: { ...process.env, SYNK_CHANNEL_NO_PUSH: '1', SYNK_CHANNEL_LOCK_WAIT_MS: '300' } });
  assert.equal(막힘.status, 1);
  assert.match(막힘.stderr, /CHANNEL_LEDGER_LOCKED/);
  assert.equal(fs.readFileSync(ledger, 'utf8'), 앞);
  // 6. 받기 전체 흐름(GA4): 잠금을 쥔 채 받기()를 부르면 채널장부 병합은 미룸으로 적히고 기존 장부 · 남은 일 표시는 그대로다
  // 3에서 직접 부른 채널장부쓰기가 남긴 표시는 이 흐름과 따로 보도록 치운다
  const 채널대기 = path.join(작업본, '.tmp', '서버자동화', 'channel-followers-pending.json');
  fs.rmSync(채널대기, { force: true });
  const 요약때잠금 = [];
  let 올린수 = 0;
  // 2에서 --적기가 현재 시각(new Date())으로 기록하므로, 시간순병합에서 기존 줄 뒤에 붙도록 그보다 늦은 시각을 쓴다(12-06 이후 고정 시각 2026-12-06T01:34:00Z가 과거가 되며 깨짐 방지).
  const 나중 = new Date(Date.now() + 60_000).toISOString();
  const 옵션 = { 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 채널잠금기다림ms: 0, 읽기: 채널받기판(t, 'ga2b', { 'channel-followers/delta.jsonl': `${A(나중, 15)}\n` }).읽기,
    채널요약다시: () => { 요약때잠금.push(fs.existsSync(채널.장부잠금자리(작업본))); return { ok: true }; }, 올리기: async () => { 올린수 += 1; return { 결과: '올림' }; } };
  const 잠긴회차 = await 받기.받기(옵션);
  assert.ok(잠긴회차.요약.미룸.some((x) => x.startsWith('channel-followers/delta.jsonl(')), JSON.stringify(잠긴회차.요약));
  assert.ok(잠긴회차.알림.some((x) => x.includes('미룬 파일')), '미룸을 알린다');
  assert.equal(fs.readFileSync(ledger, 'utf8'), 앞, '잠긴 동안 기존 장부는 그대로');
  assert.deepEqual([요약때잠금.length, 올린수], [0, 0], '병합이 없으면 요약 · 올리기도 없다');
  assert.equal(fs.existsSync(path.join(작업본, '.tmp', '서버자동화', 'channel-followers-pending.json')), false);
  // 7. 잠금을 풀고 다시 받기()를 부르면 병합과 요약 · 올리기가 끝나고, 요약 다시 만들기는 잠금 밖에서 부른다
  풀기();
  const r = await 받기.받기(옵션);
  assert.equal(r.코드, 0, r.알림.join(' '));
  assert.equal(r.요약.미룸.length, 0);
  assert.deepEqual(요약때잠금, [false], '요약은 잠금 밖에서(데드락 없음)');
  assert.equal(올린수, 1);
  assert.ok(fs.readFileSync(ledger, 'utf8').includes('"followers":15'));
  assert.ok(fs.readFileSync(ledger, 'utf8').startsWith(앞), '기존 줄은 앞에 그대로');
});

test('GB6: 채널 장부 병합은 같은 계정 · 같은 날 company-server 줄을 at이 달라도 한 줄만 남긴다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const S = (at, n, account = 'mn-instagram', date = '2026-12-04') => JSON.stringify({ at, date, kind: 'account', account, followers: n, source: 'company-server' });
  const Y = (at, n) => JSON.stringify({ at, date: at.slice(0, 10), kind: 'account', account: 'lab-youtube', followers: n, source: 'youtube-api' });
  // PC 10:34(KST)와 서버 10:34가 서로 다른 at으로 같은 날 같은 계정을 적었다
  const delta = `${S('2026-12-04T01:34:07Z', 501)}\n${S('2026-12-04T01:34:59Z', 502)}\n${S('2026-12-04T01:34:07Z', 30, 'other', '2026-12-04')}\n${Y('2026-12-04T01:34:10Z', 13)}\n`;
  const { d, 작업본, ledger } = 채널받기판(t, 'gb6', { 'channel-followers/delta.jsonl': delta });
  write(ledger, `${S('2026-12-04T01:34:41Z', 500)}\n`);
  const c = 받기.설정({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local') });
  const p = 받기.계획('channel-followers/delta.jsonl', { buf: Buffer.from(delta), mtime: 5000 }, c);
  assert.equal(p.더함, 2, '미리 보기도 의미 중복을 뺀다(other 서버 줄 · YouTube 줄만)');
  const 됨 = 받기.채널장부쓰기(c, Buffer.from(delta));
  assert.equal(됨.더함, 2);
  const 줄 = fs.readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(줄.filter((e) => e.account === 'mn-instagram' && e.date === '2026-12-04').map((e) => e.followers), [500], '같은 날 같은 계정 서버 줄은 PC 것 하나만');
  assert.ok(줄.some((e) => e.account === 'other') && 줄.some((e) => e.account === 'lab-youtube'));
  // 장부에 없던 날이면 delta 안에서 첫 줄만 남긴다
  assert.equal(받기.채널서버중복빼기('', `${S('a', 1, 'x', '2026-12-05')}\n${S('b', 2, 'x', '2026-12-05')}`).split('\n').length, 1);
  // 다음 날 서버 줄은 더한다
  assert.equal(받기.채널장부쓰기(c, Buffer.from(`${S('2026-12-05T01:34:07Z', 510, 'mn-instagram', '2026-12-05')}\n`)).더함, 1);
});

test('GA6: 받기는 synk-ops-pull · ~/.ssh/synk_ops_pull로 원격 명령 없이 순수 JSON 요청만 보내고, 서버 읽기 프로그램은 고정 뿌리의 정한 칸만 읽는다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  assert.equal(받기.PULL_USER, 'synk-ops-pull');
  assert.equal(path.basename(받기.PULL_KEY), 'synk_ops_pull');
  assert.equal(받기.KEY, 받기.PULL_KEY, '관리 열쇠 synk_auto를 쓰지 않는다');
  assert.equal(받기.원격원문, undefined, '원격 코드 문자열 주입은 없다');
  assert.equal(받기.원격요청({ mode: 'list', root: '/etc' }), '{"mode":"list"}', '뿌리 경로를 보내지 않는다');
  assert.deepEqual(JSON.parse(받기.원격요청({ mode: 'read', root: '/', rels: ['a/b'], fileLimit: 1, cap: 2, maxFiles: 3 })), { mode: 'read', rels: ['a/b'], fileLimit: 1, cap: 2, maxFiles: 3 });
  assert.throws(() => 받기.원격요청({ mode: 'exec', code: 'x' }), /BAD_REQUEST/);
  const args = 받기.ssh인자('34.47.95.47', { 열쇠: 'K', 알려진: 'N', 별칭: 'synk-auto' });
  assert.equal(args[args.length - 1], 'synk-ops-pull@34.47.95.47', '마지막 인자가 사용자@주소 — 원격 명령이 없다');
  assert.ok(!args.some((a) => /python|sudo|bash/.test(a)));
  // 실제 받기 흐름의 ssh 호출
  const d = tmp(t, 'ga6');
  const 열쇠 = write(path.join(d, 'k'), 'x'), 알려진 = write(path.join(d, 'n'), 'x');
  const 부름 = [];
  const 실행 = (cmd, a, o) => { 부름.push({ cmd, a, input: o.input }); return { status: 0, stdout: JSON.stringify({ present: false, entries: [] }) }; };
  const r = await 받기.받기({ 작업본: path.join(d, 'repo'), 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 주소: async () => '34.47.95.47', 열쇠: () => 열쇠, 알려진: () => 알려진, 별칭: () => 'synk-auto', 실행 });
  assert.equal(r.코드, 0, r.알림.join(' '));
  assert.equal(부름.length, 1);
  assert.equal(부름[0].cmd, 'ssh');
  assert.equal(부름[0].a[부름[0].a.length - 1], 'synk-ops-pull@34.47.95.47');
  assert.equal(부름[0].input, '{"mode":"list"}');
  // 서버 읽기 프로그램: 고정 뿌리 · 정한 칸 · 순수 JSON
  const py = fs.readFileSync(path.join(OPS, 'bin', '내보내기읽기.py'), 'utf8');
  assert.match(py, /^ROOT = os\.environ\.get\('SYNK_OPS_EXPORTS_DIR'\) or '\/srv\/synk-ops\/exports'$/m);
  assert.match(py, /'channel-followers': 1/);
  assert.doesNotMatch(py, /exec\(|eval\(|__PAYLOAD__|subprocess/);
  assert.ok(!py.includes('\r'), 'LF');
  // 서버준비.sh: 받기 전용 사용자 · 강제 명령 · sshd Match · synk는 그룹에서 뺌
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /^PULL_USER=synk-ops-pull$/m);
  assert.match(prep, /^PULL_HOME=\/var\/lib\/synk-ops-pull$/m);
  assert.match(prep, /^PULL_CMD="\/usr\/bin\/python3 -I \$OPT\/app\/tools\/서버자동화\/bin\/내보내기읽기\.py"$/m);
  assert.match(prep, /useradd --system --user-group --home-dir "\$PULL_HOME" --no-create-home --shell \/bin\/sh "\$PULL_USER"/);
  assert.match(prep, /usermod -p '\*' -s \/bin\/sh -G "\$EXPORT_GROUP" "\$PULL_USER"/);
  assert.match(prep, /gpasswd -d "\$PC_READER" "\$EXPORT_GROUP"/);
  assert.doesNotMatch(prep, /usermod -aG "\$EXPORT_GROUP" "\$PC_READER"/);
  assert.match(prep, /printf 'restrict,command="%s" %s\\n' "\$PULL_CMD" "\$key" > "\$ak\.new"/);
  assert.match(prep, /^PULL_SSHD_CONF=\/etc\/ssh\/sshd_config\.d\/61-synk-ops-pull\.conf$/m);
  for (const k of ['Match User \$PULL_USER', 'AllowTcpForwarding no', 'AllowAgentForwarding no', 'X11Forwarding no', 'PermitTTY no', 'ForceCommand \$PULL_CMD']) assert.ok(prep.includes(k.replace(/\\/g, '')), k);
  assert.match(prep, /^  install-pull-key\) install_lock; install_pull_key ;;$/m);
  assert.match(prep, /install_app "\$bundle" "\$sha" "\$commit"\n[^\n]*\n  if \[ -n "\$\{SYNK_PULL_PUBKEY_B64:-\}" \]; then install_pull_key; fi/);
  // 설치.mjs: 받기 공개키(없으면 ed25519로 만든다) · --실행에 함께 실음 · 묶음에 읽기 프로그램
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  assert.equal(설치.PULL_USER, 'synk-ops-pull');
  assert.equal(path.basename(설치.PULL_KEY), 'synk_ops_pull');
  const key = path.join(d, 'ssh', 'synk_ops_pull');
  const pub = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJHx8dmsD1OQ39xcGOMH8pIXmKb6S7l5cDmTtIcsqJvb synk-ops-pull';
  const keygen = [];
  assert.equal(설치.받기공개키({ key, run: (a) => { keygen.push(a); if (a[0] === '-y') return { status: 0, stdout: `${pub}\n` }; write(key, 'PRIVATE'); write(`${key}.pub`, `${pub}\n`); return { status: 0, stdout: '' }; } }), pub);
  assert.deepEqual(keygen.map((a) => a.slice(0, 2)), [['-t', 'ed25519'], ['-y', '-f']]);
  assert.equal(설치.받기공개키({ key, run: (a) => { assert.equal(a[0], '-y', '있으면 다시 만들지 않는다'); return { status: 0, stdout: `${pub}\n` }; } }), pub);
  const 부른 = [];
  설치.installSteps({ upload: () => {}, prep: (a, vars) => 부른.push([a[0], vars]) }, { bundle: '{}', commit: null, pullKey: pub });
  assert.deepEqual(부른, [['deploy', { SYNK_PULL_PUBKEY_B64: pub }]]);
  assert.throws(() => 설치.installSteps({ upload: () => {}, prep: () => {} }, { bundle: '{}', pullKey: 'ssh-rsa AAAA' }), /받기 공개키/);
  assert.ok(설치.collectFiles().includes('tools/서버자동화/bin/내보내기읽기.py'));
  const 설치글 = fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8');
  assert.match(설치글, /has\('--받기열쇠'\) && !has\('--실행'\)\) \{ prepOn\('standby', host, \['install-pull-key'\], \{ SYNK_PULL_PUBKEY_B64: 받기공개키\(\) \}\)/);
  assert.match(설치글, /pullKey: 받기공개키\(\)/);
});

test('GA5 · GA6 받기: 서버 읽기 프로그램(내보내기읽기.py)을 실제로 돌리면 정한 칸만 순수 JSON으로 읽는다', (t) => {
  const python = ['python3', 'python'].find((x) => spawnSync(x, ['-I', '-c', 'import sys; sys.exit(0)'], { encoding: 'utf8' }).status === 0);
  if (!python) { t.skip('python 없음'); return; }
  const d = tmp(t, 'pull-read');
  const root = path.join(d, 'exports');
  write(path.join(root, 'channel-followers', 'delta.jsonl'), '{"a":1}\n');
  write(path.join(root, 'path', '2026-12-04', '원문대조_0320.json'), '{"ok":1}');
  write(path.join(root, 'secret', 'x.json'), '{"no":1}');
  write(path.join(d, 'outside.json'), '{"no":2}');
  const go = (req) => JSON.parse(spawnSync(python, ['-I', path.join(OPS, 'bin', '내보내기읽기.py')], { input: typeof req === 'string' ? req : JSON.stringify(req), encoding: 'utf8', env: { ...process.env, SYNK_OPS_EXPORTS_DIR: root, SYNK_OPS_PC_INBOX: path.join(d, 'inbox-pc'), PYTHONUTF8: '1' } }).stdout);
  const 목록 = go({ mode: 'list', root: d });
  assert.deepEqual(목록.entries.map((e) => e.rel).sort(), ['channel-followers/delta.jsonl', 'path/2026-12-04/원문대조_0320.json'], '정한 칸만 · 요청의 root는 무시');
  const 본문 = go({ mode: 'read', rels: ['channel-followers/delta.jsonl', 'secret/x.json', '../outside.json', 'path/../../outside.json'] });
  assert.equal(Buffer.from(본문.files[0].body, 'base64').toString(), '{"a":1}\n');
  assert.deepEqual(본문.files.slice(1).map((f) => f.error), ['BAD_PATH', 'BAD_PATH', 'BAD_PATH']);
  assert.deepEqual(go('import os; os.system("x")'), { error: 'BAD_REQUEST' }, '코드는 받지 않는다');
  assert.deepEqual(go({ mode: 'exec' }), { error: 'BAD_REQUEST' });
  // 쓰는 것은 신청 장부 한 장뿐이다. 이름과 자리는 서버가 정하고, 꼴이 틀리면 앞 장부를 그대로 둔다(12-25)
  const 장부 = (ledger) => JSON.stringify({ schema: 'synk-contest-ledger/v1', ledger, 접수: {}, 수동: {} });
  const body = 장부({ items: [{ id: 'a', name: '가 공모' }] });
  assert.deepEqual(go({ mode: 'ledger', body }), { error: 'LEDGER_INBOX_MISSING' });
  fs.mkdirSync(path.join(d, 'inbox-pc'));
  assert.deepEqual(go({ mode: 'ledger', body, name: '../x.json', dir: d }), { size: Buffer.byteLength(body), sha256: crypto.createHash('sha256').update(body).digest('hex') });
  for (const 틀린 of ['{', '[]', 장부({ items: [] }), 장부({ items: [{ id: 'a' }, '글'] }), JSON.stringify({ ledger: { items: [{ id: 'a' }] } })]) assert.deepEqual(go({ mode: 'ledger', body: 틀린 }), { error: 'LEDGER_INVALID' }, 틀린);
  assert.deepEqual(go({ mode: 'ledger', body: { items: [] } }), { error: 'BAD_REQUEST' });
  assert.deepEqual(go({ mode: 'ledger', body: 장부({ items: [{ id: 'a', note: 'x'.repeat(2 * 1024 * 1024) }] }) }), { error: 'LEDGER_TOO_LARGE' });
  assert.deepEqual(fs.readdirSync(path.join(d, 'inbox-pc')), ['신청현황.json'], '임시 파일이 남지 않는다');
  assert.equal(fs.readFileSync(path.join(d, 'inbox-pc', '신청현황.json'), 'utf8'), body);
  assert.ok(go({ mode: 'ledger', body: 장부({ items: [{ id: 'a' }, { name: '번호 없음' }, { id: 3 }] }) }).sha256, '번호가 빠진 한 줄 때문에 장부 전체를 거절하지 않는다');
});

test('받기: 서버의 알린 기록을 두고, 신청 장부가 바뀌었을 때만 서버에 올려 둔다(12-25)', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'recv-contest');
  const 지원사업 = path.join(d, '지원사업');
  const 장부쓰기 = (items) => write(path.join(지원사업, '신청현황.json'), JSON.stringify({ items }));
  장부쓰기([{ id: 'a', name: '가 공모' }]);
  write(path.join(지원사업, '멈춤감시.json'), JSON.stringify({ sessions: { '접수:a': { 준비끝: '2026-12-25T01:00:00.000Z', 이름: '가 공모' }, '접수:b': { 알린단계: '24시간', 알린단계마감: '2026-12-26T01:00:00.000Z', 알린때: '2026-12-25T02:00:00.000Z', 알린점검: ['동의서 누락'] },
    '접수:c': { 세션글단계: '24시간' }, '급한공고:x': { 알린단계: '3일' } } }));
  const 뺀것 = { title: '직접 뺀 공모', status: '안 됨', by: '수동' };
  write(path.join(지원사업, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { 직접뺀공모: 뺀것, 자동: { title: '자동', status: '안 됨', by: '카본' } } }));
  const rel = 'contest/멈춤감시.json';
  const 서버 = { 있음: true, ledger: null, 답: null }, 올림 = [];
  const 읽기 = (짐) => {
    const buf = Buffer.from(JSON.stringify({ schema: 'synk-contest-alerted/v1', at: '2026-12-25T06:05:00.000Z', ledger: 서버.ledger, sessions: { '급한공고:x': { 알린단계: '1일' } } }));
    if (짐.mode === 'list') return { present: true, entries: 서버.있음 ? [{ rel, size: buf.length, mtime: 1 }] : [] };
    if (짐.mode === 'read') return { files: [{ rel, size: buf.length, mtime: 1, sha256: crypto.createHash('sha256').update(buf).digest('hex'), body: buf.toString('base64') }] };
    올림.push(JSON.parse(JSON.parse(받기.원격요청(짐)).body));
    서버.ledger = crypto.createHash('sha256').update(짐.body).digest('hex');
    return 서버.답 || { sha256: 서버.ledger };
  };
  const 돌림 = (더 = {}) => 받기.받기({ 작업본: path.join(d, 'repo'), 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 지원사업, 읽기, ...더 });
  assert.equal((await 돌림({ 미리보기: true })).요약.신청장부, '올려 둘 것');
  assert.equal(올림.length, 0, '미리 보기는 올리지 않는다');
  const r = await 돌림();
  assert.deepEqual([r.코드, r.요약.신청장부], [0, '올려 둠'], r.알림.join(' '));
  assert.deepEqual(올림, [{ schema: 'synk-contest-ledger/v1', ledger: { items: [{ id: 'a', name: '가 공모' }] },
    접수: { a: { 준비끝: '2026-12-25T01:00:00.000Z' }, b: { 알린단계: '24시간', 알린단계마감: '2026-12-26T01:00:00.000Z', 알린때: '2026-12-25T02:00:00.000Z' } }, 수동: { 직접뺀공모: 뺀것 } }]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(지원사업, '멈춤감시_서버.json'), 'utf8')).sessions['급한공고:x'].알린단계, '1일');
  assert.equal((await 돌림()).요약.신청장부, undefined, '서버가 같은 장부를 쓰면 다시 올리지 않는다');
  장부쓰기([{ id: 'a', name: '가 공모' }, { id: 'b', name: '나 공모' }]);
  서버.답 = { sha256: '다름' };
  const 틀림 = await 돌림();
  assert.equal(틀림.코드, 1);
  assert.match(틀림.알림.join(' '), /신청 장부를 서버에 올려 두지 못했습니다\(LEDGER_MISMATCH\)/);
  assert.equal(올림.length, 2);
  // 알린 기록을 내보내지 않는 옛 서버에는 올리지 않는다
  Object.assign(서버, { 있음: false, ledger: null, 답: null });
  장부쓰기([{ id: 'c', name: '다 공모' }]);
  assert.equal((await 돌림()).코드, 0);
  assert.equal(올림.length, 2);
});

test('GB2: --주노드설치는 자동화 노드 check-ingest를 먼저 통과해야 주 노드를 바꾸고, ingest 키가 실패하면 주 노드 내보내기를 끈 채 둔다', async () => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const pub = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJHx8dmsD1OQ39xcGOMH8pIXmKb6S7l5cDmTtIcsqJvb';
  const files = { py: Buffer.from('py'), svc: Buffer.from('svc'), timer: Buffer.from('timer') };
  const 판 = (실패 = {}) => {
    const 차례 = [];
    const 돌 = (who) => (args) => {
      차례.push(`${who}:${args[0]}`);
      if (실패[`${who}:${args[0]}`]) throw Error(`서버 명령 실패(${who} ${args[0]})`);
      if (args[0] === 'host-key') return `HOSTKEY=${설치.STANDBY_HOST_KEY}\n`;
      if (who === 'primary' && args[0] === 'install') return `PUBKEY=${pub}\n`;
      return '';
    };
    return { 차례, run: { standby: 돌('standby'), primary: 돌('primary') } };
  };
  const ok = 판();
  assert.equal(설치.primaryInstallSteps(ok.run, { files }), pub);
  assert.deepEqual(ok.차례, ['standby:host-key', 'standby:check-ingest', 'primary:snapshot-save', 'primary:install', 'standby:install-ingest-key', 'primary:run-now', 'primary:enable', 'primary:commit-backup']);
  // check-ingest가 실패하면 주 노드는 하나도 바뀌지 않는다
  const 사전 = 판({ 'standby:check-ingest': true });
  assert.throws(() => 설치.primaryInstallSteps(사전.run, { files }), /check-ingest/);
  assert.deepEqual(사전.차례, ['standby:host-key', 'standby:check-ingest']);
  assert.ok(!사전.차례.some((x) => x.startsWith('primary:')), '주 노드 미변경');
  // ingest 키가 실패하면 주 노드를 설치 전 설정 · 타이머 상태로 되살리고(GC1) 켜지 않는다
  const 키 = 판({ 'standby:install-ingest-key': true });
  assert.throws(() => 설치.primaryInstallSteps(키.run, { files }), /ingest 키 걸기에서 멈춰 주 노드를 설치 전 설정 · 타이머 상태로 되살렸다/);
  assert.deepEqual(키.차례, ['standby:host-key', 'standby:check-ingest', 'primary:snapshot-save', 'primary:install', 'standby:install-ingest-key', 'primary:restore']);
  // 호스트 키가 다르면 아무것도 하지 않는다
  const 다른키 = 판();
  assert.throws(() => 설치.primaryInstallSteps(다른키.run, { files, hostKey: 'ssh-ed25519 OTHER' }), /호스트 키/);
  assert.deepEqual(다른키.차례, ['standby:host-key']);
  // 서버준비.sh check-ingest
  const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
  assert.match(prep, /^  check-ingest\)   check_ingest ;;$/m);
  assert.match(prep, /id -u synk-ops-ingest >\/dev\/null 2>&1 \|\| die "INGEST_USER_MISSING/);
  assert.match(prep, /\[ -x "\$INGEST_CMD" \] \|\| die "INGEST_CMD_MISSING/);
  assert.match(fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8'), /primaryInstallSteps\(\{\n\s+standby:/);
});

test('GB3: standbyAddress는 고정 호스트 키의 인스턴스 id(.id)가 synk-auto-1 정본과 다르거나 없으면 멈춘다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const d = tmp(t, 'gb3');
  const known = path.join(d, 'known_hosts_synk_auto');
  let 토큰부름 = 0;
  const 가짜 = { PROJECT: 설치.STANDBY.project, NAME: 설치.STANDBY.name, ZONE: 설치.STANDBY.zone, KNOWN: known, 토큰: async () => { 토큰부름 += 1; return 'tok'; }, currentAddress: async () => 설치.STANDBY.staticIp };
  await assert.rejects(() => 설치.standbyAddress({ 노드: 가짜 }), /STANDBY_ID_MISMATCH/, '.id 파일이 없으면 멈춘다');
  write(`${known}.id`, '1234567890123456789\n');
  await assert.rejects(() => 설치.standbyAddress({ 노드: 가짜 }), /STANDBY_ID_MISMATCH/, '다른 VM id면 멈춘다');
  assert.equal(토큰부름, 0, 'id가 틀리면 토큰도 받지 않는다');
  write(`${known}.id`, `${설치.STANDBY.id}\n`);
  assert.equal(await 설치.standbyAddress({ 노드: 가짜 }), 설치.STANDBY.staticIp);
});

test('GB4: gcs-media-gc.json의 private_key는 PC · 서버 · 토큰 도구 모두 RSA로 파싱해 실제 서명까지 될 때만 받는다(빈 PEM 본문 거절)', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const g = await imp('tools/서버자동화/bin/gcs토큰.mjs');
  const d = tmp(t, 'gb4');
  const 빈 = '-----BEGIN PRIVATE KEY-----\n-----END PRIVATE KEY-----\n';
  const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const { pem } = 가짜SA(t, d);
  for (const [이름, key] of [['빈 PEM', 빈], ['EC 키', ec]]) {
    const v = { type: 'service_account', client_email: 'media-gc@p.iam.gserviceaccount.com', private_key: key };
    const home = path.join(d, 이름);
    write(path.join(home, 'SYNK_보안', 'gcs_media_gc_standby.json'), JSON.stringify(v));
    assert.throws(() => 설치.gcsCredential(path.join(home, 'SYNK_보안', 'gcs_media_gc_standby.json')), (e) => /GCS_SA_SHAPE/.test(e.message) && !e.message.includes('BEGIN'), `PC ${이름}`);
    const f = write(path.join(home, 'sa.json'), JSON.stringify(v));
    assert.throws(() => g.자격읽기(f), (e) => e.message === 'SA_SHAPE', `토큰 도구 ${이름}`);
    // 서버준비.sh CREDS_JS
    const prep = fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8');
    const js = (name) => new RegExp(`^${name}='\\n([\\s\\S]*?)\\n'$`, 'm').exec(prep)[1];
    const root = path.join(home, 'srv'), etc = path.join(home, 'etc');
    fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true });
    fs.mkdirSync(root, { recursive: true });
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', js('CREDS_JS'), root, etc, JSON.stringify([process.execPath]), js('CREDS_SHARED_JS')], { input: JSON.stringify({ schema: 'synk-ops-creds/v1', etc: { 'gcs-media-gc.json': Buffer.from(JSON.stringify(v)).toString('base64') } }), encoding: 'utf8' });
    assert.equal(r.status, 3, `서버 ${이름}: ${r.stderr}`);
    assert.match(r.stderr, /GCS_SA_SHAPE/);
    assert.ok(!r.stderr.includes('BEGIN'));
    assert.equal(fs.existsSync(path.join(etc, 'secrets', 'gcs-media-gc.json')), false);
  }
  assert.equal(설치.RSA키맞나(pem), true);
  assert.equal(g.RSA키맞나(pem), true);
  assert.equal(설치.RSA키맞나(빈), false);
  for (const src of [fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8'), fs.readFileSync(path.join(OPS, 'bin', 'gcs토큰.mjs'), 'utf8'), fs.readFileSync(path.join(OPS, '서버준비.sh'), 'utf8')]) {
    assert.match(src, /createPrivateKey/);
    assert.match(src, /asymmetricKeyType !== ['"]rsa['"]/);
    assert.match(src, /crypto\.sign\(['"]RSA-SHA256['"], Buffer\.from\(['"]synk-key-check['"]\)/);
    assert.doesNotMatch(src, /private_key\.includes\(['"]PRIVATE KEY['"]\)/);
  }
});

test('GA5: gcs토큰 토큰()은 자격 파일이 없으면 메타데이터로 새지 않고 SA_FILE_MISSING으로 멈추며, README에도 폴백 안내가 없다', async (t) => {
  const g = await imp('tools/서버자동화/bin/gcs토큰.mjs');
  const 부름 = [];
  const fetchFn = async (u) => { 부름.push(u); return { ok: true, json: async () => ({ access_token: 'ya29.X' }) }; };
  await assert.rejects(() => g.토큰({ env: {}, fetchFn }), /SA_FILE_MISSING/);
  await assert.rejects(() => g.토큰({ env: { CREDENTIALS_DIRECTORY: path.join(os.tmpdir(), 'synk-none-cred-dir') }, fetchFn }), /SA_FILE_MISSING/);
  assert.deepEqual(부름, [], '메타데이터 서버를 부르지 않는다');
  const r = spawnSync(process.execPath, [path.join(OPS, 'bin', 'gcs토큰.mjs')], { encoding: 'utf8', env: { ...process.env, SYNK_GCS_CREDENTIAL_FILE: '', CREDENTIALS_DIRECTORY: '' } });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr.trim(), 'SA_FILE_MISSING');
  const readme = fs.readFileSync(path.join(OPS, 'README.md'), 'utf8');
  assert.doesNotMatch(readme, /없으면 (옛 판처럼 )?GCE 메타데이터|메타데이터 (서버를 본다|토큰\))|메타데이터로 폴백/);
  assert.match(readme, /gcs-media-gc\.json\(필수/);
  assert.match(readme, /243\/CREDENTIALS/);
  assert.match(readme, /--자격올리기/);
});

test('GA7: README는 PC 「SYNK 게시 성과 판정」을 끄기 전에 게시 판정과 팔로워 두 쪽의 origin/master 반영과 남은 표시 없음을 함께 확인하게 한다', () => {
  const readme = fs.readFileSync(path.join(OPS, 'README.md'), 'utf8');
  const i = readme.indexOf('## PC 예약 끄기 전 확인');
  assert.ok(i > 0);
  const 절 = readme.slice(i);
  for (const k of ['docs/_ops/게시성과.jsonl', 'post-perf-pending.json', 'docs/_ops/채널성과.jsonl', 'channel-followers-pending.json', 'origin/master', '두 쪽이 모두', '한쪽만 확인됐으면 끄지 않는다']) assert.ok(절.includes(k), k);
  assert.equal((readme.match(/PC 「SYNK 게시 성과 판정」 예약을 끈다/g) || []).length, 1, '끄는 절차는 한 곳에만');
  assert.doesNotMatch(readme, /## 게시 성과 판정 전환|## 채널 팔로워 재기 전환/);
});

test('GA4: 백업 상태는 research(비 radio) 노드의 watch 하트비트가 없거나 2시간 넘게 낡았거나 남의 것이면 failed로 보고, watch.py는 logging-sa.json이 있으면 sa-token.mjs로 토큰을 받는다', async (t) => {
  const { healthOf } = require('../tools/server-backup/read-status.cjs');
  const now = Date.parse('2026-12-05T03:00:00Z');
  const iso = (ms) => new Date(ms).toISOString();
  const unit = { ActiveState: 'active', UnitFileState: 'enabled' };
  const base = (hb) => ({ current: { status: 'success', role: 'research' }, lastSuccess: { status: 'success', completedAt: iso(now - 3600_000), receipt: { remoteVerifiedAt: iso(now - 3600_000) } }, timer: unit, watchTimer: unit, ...(hb === undefined ? {} : { heartbeat: hb }) });
  const research = { role: 'research' };
  const beat = (ageSec, extra = {}) => ({ event: 'SYNK_SERVER_BACKUP_HEALTHY', role: 'research', checkedAt: iso(now - ageSec * 1000), ...extra });
  assert.equal(healthOf(research, base(beat(15 * 60)), now), 'healthy');
  assert.equal(healthOf(research, base(beat(2 * 3600)), now), 'healthy', '2시간까지는 허용');
  assert.equal(healthOf(research, base(undefined), now), 'failed', '하트비트가 없으면 failed');
  assert.equal(healthOf(research, base(null), now), 'failed');
  assert.equal(healthOf(research, base(beat(2 * 3600 + 1)), now), 'failed', '2시간 넘으면 failed');
  assert.equal(healthOf(research, base(beat(-120)), now), 'failed', '미래 시각은 failed');
  assert.equal(healthOf(research, base(beat(60, { role: 'company' })), now), 'failed', '남의 역할');
  assert.equal(healthOf(research, base(beat(60, { event: 'SYNK_SERVER_BACKUP_FAILED' })), now), 'failed');
  assert.equal(healthOf({ role: 'radio' }, base(undefined), now), 'healthy', 'radio는 하트비트를 보지 않는다');
  assert.equal(healthOf(research, { ...base(beat(60)), lastSuccess: null, current: { status: 'failed' } }, now), 'failed');
  // watch.py: logging-sa.json이 있으면 /opt/synk-auto/bin/node(없으면 node)로 sa-token.mjs, 없을 때만 메타데이터
  const watch = fs.readFileSync(path.join(REPO, 'tools', 'server-backup', 'watch.py'), 'utf8');
  assert.match(watch, /LOGGING_SA=pathlib\.Path\('\/etc\/synk-server-backup\/logging-sa\.json'\)/);
  assert.match(watch, /SA_TOKEN=pathlib\.Path\('\/opt\/synk-server-backup\/sa-token\.mjs'\)/);
  assert.match(watch, /node='\/opt\/synk-auto\/bin\/node' if os\.path\.exists\('\/opt\/synk-auto\/bin\/node'\) else 'node'/);
  assert.match(watch, / token=logging_token\(\)/);
  const 메타 = watch.indexOf("computeMetadata/v1/instance/service-accounts/default/token"), 파일 = watch.indexOf('if LOGGING_SA.exists():');
  assert.ok(파일 > 0 && 메타 > 파일, '파일이 있으면 먼저 sa-token, 없을 때만 메타데이터');
  // sa-token.mjs: logging.write 범위 RS256 JWT → access_token만 표준 출력, 오류는 값 없이
  const sa = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools', 'server-backup', 'sa-token.mjs')).href);
  assert.equal(sa.SA_FILE, '/etc/synk-server-backup/logging-sa.json');
  assert.equal(sa.SCOPE, 'https://www.googleapis.com/auth/logging.write');
  const d = tmp(t, 'ga4');
  const { file, publicKey } = 가짜SA(t, d);
  const 요청 = [];
  const tok = await sa.accessToken({ file, now, fetchFn: async (u, o) => { 요청.push([u, o]); return { ok: true, json: async () => ({ access_token: 'ya29.LOG' }) }; } });
  assert.equal(tok, 'ya29.LOG');
  const [h, c, s] = new URLSearchParams(요청[0][1].body).get('assertion').split('.');
  assert.equal(JSON.parse(Buffer.from(c, 'base64url')).scope, 'https://www.googleapis.com/auth/logging.write');
  assert.equal(JSON.parse(Buffer.from(h, 'base64url')).alg, 'RS256');
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')));
  const 빈 = write(path.join(d, 'empty.json'), JSON.stringify({ type: 'service_account', client_email: 'a@b', private_key: '-----BEGIN PRIVATE KEY-----\n-----END PRIVATE KEY-----\n' }));
  const r = spawnSync(process.execPath, [path.join(REPO, 'tools', 'server-backup', 'sa-token.mjs')], { encoding: 'utf8', env: { ...process.env, SYNK_LOGGING_SA_FILE: 빈 } });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr.trim(), 'SA_SHAPE');
  const 없음 = spawnSync(process.execPath, [path.join(REPO, 'tools', 'server-backup', 'sa-token.mjs')], { encoding: 'utf8', env: { ...process.env, SYNK_LOGGING_SA_FILE: path.join(d, 'none.json') } });
  assert.deepEqual([없음.status, 없음.stdout, 없음.stderr.trim()], [1, '', 'SA_FILE_MISSING']);
});

test('GB3: 채널장부합치기는 원격 장부에 같은 계정 · 같은 날 회사 서버 줄이 있으면 at · 수치가 달라도 extra에서 걷는다(받기.cjs와 같은 의미 키)', async () => {
  const { 채널장부합치기, 채널서버키 } = await imp('tools/서버자동화/lib/작업.mjs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gb3-'));
  try {
    const S = (at, followers, account = 'yt-main', date = '2026-12-04') => JSON.stringify({ at, kind: 'account', source: 'company-server', account, date, followers });
    const Y = (at, n) => JSON.stringify({ at, kind: 'account', source: 'youtube', account: 'yt-main', followers: n });
    const ledger = path.join(d, 'repo', '채널성과.jsonl');
    const extraFile = path.join(d, 'extra.jsonl');
    fs.mkdirSync(path.dirname(ledger), { recursive: true });
    // 원격: PC가 먼저 잰 회사 서버 줄(01:30). 서버 extra: 같은 계정 · 같은 날을 01:34에 다른 수치로 잰 줄 + 다른 날 줄 + YouTube 줄
    fs.writeFileSync(ledger, `${S('2026-12-04T01:30:00Z', 100)}\n`);
    const 다른날 = S('2026-12-05T01:34:00Z', 120, 'yt-main', '2026-12-05');
    fs.writeFileSync(extraFile, `${S('2026-12-04T01:34:00Z', 101)}\n${다른날}\n${Y('2026-12-04T01:34:00Z', 7)}\n`);
    assert.equal(채널서버키(S('x', 1)), 'yt-main|2026-12-04');
    assert.equal(채널서버키(Y('x', 1)), null);
    // 맞추기가 깨끗하지 않으면 파일은 두되, 장부에는 같은 키 줄을 끼우지 않는다
    let m = 채널장부합치기(ledger, extraFile, { synced: false });
    assert.equal(m.extra, 2);
    assert.equal(m.pruned, 0);
    assert.equal(fs.readFileSync(extraFile, 'utf8').trim().split('\n').length, 3);
    assert.equal(fs.readFileSync(ledger, 'utf8').split('\n').filter((l) => l.includes('"date":"2026-12-04"')).length, 1, '같은 계정 · 같은 날 서버 줄은 한 줄');
    // 맞춘 회차: 의미 키로 원격에 든 줄은 extra에서 걷는다
    fs.writeFileSync(ledger, `${S('2026-12-04T01:30:00Z', 100)}\n`);
    m = 채널장부합치기(ledger, extraFile, { synced: true });
    assert.equal(m.pruned, 1);
    assert.deepEqual(fs.readFileSync(extraFile, 'utf8').trim().split('\n'), [다른날, Y('2026-12-04T01:34:00Z', 7)]);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('GC5: 받기는 channel-followers/delta*.jsonl에 깨지거나 잘린 JSON 줄이 하나라도 있으면 채널성과.jsonl에 합치지 않고 INVALID_DELTA_JSONL로 거부한다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const A = (at, n) => JSON.stringify({ at, date: at.slice(0, 10), kind: 'account', account: 'lab-youtube', followers: n, source: 'youtube-api' });
  const 깨짐 = `${A('2026-12-05T01:34:00Z', 20)}\n{"at":"2026-12-05T01:35:00Z","kind":"acc\n`;
  const { d, 작업본, ledger, 읽기 } = 채널받기판(t, 'gc5', { 'channel-followers/delta.jsonl': 깨짐 });
  const 앞 = `${A('2026-12-01T01:34:00Z', 10)}\n`;
  write(ledger, 앞);
  assert.equal(받기.채널델타온전(Buffer.from(`${A('2026-12-05T01:34:00Z', 1)}\r\n\r\n`)), true, '빈 줄 · CRLF는 괜찮다');
  for (const 틀림 of [깨짐, 'not json\n', '[1,2]\n', 'null\n', '"글"\n']) assert.equal(받기.채널델타온전(Buffer.from(틀림)), false, 틀림);
  const c = 받기.설정({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 채널잠금기다림ms: 0 });
  assert.equal(받기.계획('channel-followers/delta.jsonl', { buf: Buffer.from(깨짐), mtime: 5000 }, c).할일, '꼴틀림');
  assert.deepEqual(받기.채널장부쓰기(c, Buffer.from(깨짐)), { 할일: '꼴틀림', 더함: 0, 코드: 'INVALID_DELTA_JSONL' });
  let 올린수 = 0;
  const r = await 받기.받기({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 채널잠금기다림ms: 0, 읽기,
    채널요약다시: () => ({ ok: true }), 올리기: async () => { 올린수 += 1; return { 결과: '올림' }; } });
  assert.ok(r.요약.꼴틀림.includes('channel-followers/delta.jsonl(INVALID_DELTA_JSONL)'), JSON.stringify(r.요약));
  assert.equal(fs.readFileSync(ledger, 'utf8'), 앞, '운영 장부는 그대로');
  assert.equal(올린수, 0);
  assert.equal(fs.existsSync(path.join(작업본, '.tmp', '서버자동화', 'channel-followers-pending.json')), false);
});

test('GC4: standbyAddress · 자동화노드주소는 currentAddress에 정본 id(expectedId)를 넘겨, 대조 뒤 .id가 바뀌는 레이스에도 다른 VM에 붙지 않는다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const 받기모듈 = require('../tools/서버자동화/받기.cjs');
  const d = tmp(t, 'gc4');
  const known = path.join(d, 'known_hosts_synk_auto');
  write(`${known}.id`, `${AUTO1.id}\n`);
  const 받은 = [];
  // 실제 currentAddress처럼 expectedId를 대조하는 가짜: 호출 사이에 .id가 다른 VM으로 바뀌었다
  const 레이스 = (meta) => ({ ...meta, KNOWN: known, 토큰: async () => 'tok', currentAddress: async ({ tok, expectedId }) => {
    받은.push(expectedId);
    assert.equal(tok, 'tok');
    write(`${known}.id`, '1111111111111111111\n');
    const id = fs.readFileSync(`${known}.id`, 'utf8').trim();
    if (expectedId == null || id !== String(expectedId)) throw new Error('NODE_MISMATCH');
    return AUTO1.ip;
  } });
  await assert.rejects(() => 설치.standbyAddress({ 노드: 레이스({ PROJECT: 설치.STANDBY.project, NAME: 설치.STANDBY.name, ZONE: 설치.STANDBY.zone }) }), /NODE_MISMATCH/);
  write(`${known}.id`, `${AUTO1.id}\n`);
  await assert.rejects(() => 받기모듈.자동화노드주소({ 노드: 레이스({ PROJECT: AUTO1.project, NAME: AUTO1.name, ZONE: AUTO1.zone }) }), /NODE_MISMATCH/);
  assert.deepEqual(받은, [AUTO1.id, AUTO1.id]);
});

test('GC3: 받기공개키는 디스크의 .pub를 믿지 않고 늘 개인키에서 ssh-keygen -y로 유도하며, 다르거나 없는 .pub는 유도한 공개키로 고친다', async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const d = tmp(t, 'gc3');
  const key = path.join(d, 'ssh', 'synk_ops_pull');
  const 진짜 = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJHx8dmsD1OQ39xcGOMH8pIXmKb6S7l5cDmTtIcsqJvb synk-ops-pull';
  const 엉뚱 = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIE1uuTot3Sx+b6VV+7YvI+9MztZOT8BTdvRHv8djNXBh other-pair';
  write(key, 'PRIVATE');
  write(`${key}.pub`, `${엉뚱}\n`);
  const 부른 = [];
  const run = (a) => { 부른.push(a); assert.deepEqual(a, ['-y', '-f', key]); return { status: 0, stdout: `${진짜}\n` }; };
  assert.equal(설치.받기공개키({ key, run }), 진짜, '다른 키쌍의 .pub가 아니라 개인키에서 유도한 공개키');
  assert.equal(fs.readFileSync(`${key}.pub`, 'utf8'), `${진짜}\n`, '.pub를 고친다');
  fs.rmSync(`${key}.pub`);
  assert.equal(설치.받기공개키({ key, run }), 진짜);
  assert.equal(fs.readFileSync(`${key}.pub`, 'utf8'), `${진짜}\n`, '없던 .pub를 만든다');
  assert.equal(부른.length, 2);
  assert.throws(() => 설치.받기공개키({ key, run: () => ({ status: 1, stderr: 'bad' }) }), /ssh-keygen 실패/);
});

test('GC2: --자격올리기는 gcs-media-gc.json이 PC에 없으면 --부분허용 없이 GCS_SA_MISSING으로 멈추고, 서버 enable도 그 파일 없이는 media-gc 타이머를 켜지 않는다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  assert.throws(() => 설치.자격필수확인([['workspace.json', 10], ['gcs-media-gc.json', 0]]), /^Error: GCS_SA_MISSING: ~\/SYNK_보안\/gcs_media_gc_standby\.json 없음/);
  assert.throws(() => 설치.자격필수확인([['workspace.json', 10]]), /GCS_SA_MISSING/);
  assert.doesNotThrow(() => 설치.자격필수확인([['gcs-media-gc.json', 0]], { 부분허용: true }));
  assert.doesNotThrow(() => 설치.자격필수확인([['gcs-media-gc.json', 2048]]));
  const 설치글 = fs.readFileSync(path.join(OPS, '설치.mjs'), 'utf8');
  const i = 설치글.indexOf("if (has('--자격올리기')) {");
  const 절 = 설치글.slice(i, 설치글.indexOf('return 0;', i));
  assert.ok(절.indexOf("자격필수확인(목록, { 부분허용: has('--부분허용') })") > 0 && 절.indexOf('자격필수확인') < 절.indexOf("prepOn('standby'"), '올리기 전에 확인한다');
  // 서버준비.sh enable_all: media-gc 타이머가 있는데 SA 파일이 없으면 off를 지우지도 켜지도 않고 멈춘다
  const d = tmp(t, 'gc2');
  const etc = path.join(d, 'etc'), units = path.join(d, 'units'), bin = path.join(d, 'bin');
  fs.mkdirSync(path.join(etc, 'secrets'), { recursive: true });
  write(path.join(units, 'synk-ops-a.timer'), '');
  write(path.join(units, 'synk-ops-media-gc.timer'), '');
  실행파일(path.join(bin, 'systemctl'), `#!/bin/sh\necho "$*" >> "${셸경로(d)}/calls"\nexit 0\n`);
  const fns = bashFn(path.join(OPS, '서버준비.sh'), ['say', 'die', 'timers', 'enable_all']);
  const go = (body) => spawnSync(gitBash(), ['-c', `set -euo pipefail\nPATH="${셸경로(bin)}:$PATH"\nETC="${셸경로(etc)}"\nSECRETS="$ETC/secrets"\nUNITS="${셸경로(units)}"\nCRED_NAMES=(gcs-media-gc.json)\n${fns}\n${body}`], { encoding: 'utf8' });
  write(path.join(etc, 'off'), '');
  const 막힘 = go('enable_all; echo ENABLED');
  assert.notEqual(막힘.status, 0);
  assert.match(막힘.stderr, /GCS_SA_MISSING/);
  assert.doesNotMatch(막힘.stdout, /ENABLED/);
  assert.ok(fs.existsSync(path.join(etc, 'off')), '꺼짐 표시를 지우지 않는다');
  assert.equal(fs.existsSync(path.join(d, 'calls')) && /enable/.test(fs.readFileSync(path.join(d, 'calls'), 'utf8')), false, '타이머를 켜지 않는다');
  write(path.join(etc, 'secrets', 'gcs-media-gc.json'), '{"type":"service_account"}');
  const 켬 = go('enable_all; echo ENABLED');
  assert.equal(켬.status, 0, 켬.stderr);
  assert.match(fs.readFileSync(path.join(d, 'calls'), 'utf8'), /enable --now .*synk-ops-media-gc\.timer/);
  assert.ok(!fs.existsSync(path.join(etc, 'off')));
});

test('GC1: --주노드설치는 설치 전 전송 설정 · 타이머 상태를 스냅샷하고, ingest 키나 시험 전송이 실패하면 restore로 그대로 되살리며, 성공한 뒤에만 백업을 치운다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const 설치 = await imp('tools/서버자동화/설치.mjs');
  const pub = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJHx8dmsD1OQ39xcGOMH8pIXmKb6S7l5cDmTtIcsqJvb';
  const files = { py: Buffer.from('py'), svc: Buffer.from('svc'), timer: Buffer.from('timer') };
  const 판 = (실패 = {}) => {
    const 차례 = [];
    const 돌 = (who) => (args) => {
      차례.push(`${who}:${args.join(' ')}`.replace(/install-ingest-key .*/, 'install-ingest-key'));
      if (실패[`${who}:${args[0]}`]) throw Error(`서버 명령 실패(${who} ${args[0]})`);
      if (args[0] === 'host-key') return `HOSTKEY=${설치.STANDBY_HOST_KEY}\n`;
      if (who === 'primary' && args[0] === 'install') return 실패.공개키없음 ? '' : `PUBKEY=${pub}\n`;
      return '';
    };
    return { 차례, run: { standby: 돌('standby'), primary: 돌('primary') } };
  };
  const 앞 = ['standby:host-key', 'standby:check-ingest', 'primary:snapshot-save', 'primary:install'];
  const 시험 = 판({ 'primary:run-now': true });
  assert.throws(() => 설치.primaryInstallSteps(시험.run, { files }), /시험 전송에서 멈춰 주 노드를 설치 전 설정 · 타이머 상태로 되살렸다/);
  assert.deepEqual(시험.차례, [...앞, 'standby:install-ingest-key', 'primary:run-now clear-off', 'primary:restore']);
  const 켜기 = 판({ 'primary:enable': true });
  assert.throws(() => 설치.primaryInstallSteps(켜기.run, { files }), /시험 전송/);
  assert.equal(켜기.차례.at(-1), 'primary:restore');
  const 공개키 = 판({ 공개키없음: true });
  assert.throws(() => 설치.primaryInstallSteps(공개키.run, { files }), /공개키를 읽지 못했다/);
  assert.deepEqual(공개키.차례, [...앞, 'primary:restore']);
  const 되살림실패 = 판({ 'standby:install-ingest-key': true, 'primary:restore': true });
  assert.throws(() => 설치.primaryInstallSteps(되살림실패.run, { files }), /되살리지 못했다\(snapshot-restore/);
  for (const x of [시험, 켜기, 공개키, 되살림실패]) assert.ok(!x.차례.includes('primary:commit-backup'), '실패하면 백업을 치우지 않는다');

  // 주노드준비.sh: snapshot-save → (새 설치 · 시험 전송이 off를 지우고 타이머를 끔) → restore가 파일 · off · 타이머 enabled/active를 그대로 되살린다
  const d = tmp(t, 'gc1');
  const bin = path.join(d, 'bin');
  const log = path.join(d, 'log.txt');
  const state = path.join(d, 'state');
  실행파일(path.join(bin, 'id'), '#!/bin/sh\necho 0\n');
  실행파일(path.join(bin, 'systemctl'), `#!/bin/sh
echo "systemctl $*" >> "${셸경로(log)}"
S="${셸경로(state)}"
case "$1" in
  is-enabled) cat "$S/en" 2>/dev/null || echo disabled; [ "$(cat "$S/en" 2>/dev/null)" = enabled ] ;;
  is-active) cat "$S/ac" 2>/dev/null || echo inactive; [ "$(cat "$S/ac" 2>/dev/null)" = active ] ;;
  enable) echo enabled > "$S/en" ;;
  disable) echo disabled > "$S/en" ;;
  start) echo active > "$S/ac" ;;
  stop) echo inactive > "$S/ac" ;;
esac
exit 0
`);
  fs.mkdirSync(state, { recursive: true });
  const opt = path.join(d, 'opt'), etc = path.join(d, 'etc'), units = path.join(d, 'units'), snap = path.join(d, 'snap');
  const sh = fs.readFileSync(path.join(OPS, 'primary', '주노드준비.sh'), 'utf8')
    .replace(/^OPT=.*$/m, `OPT="${셸경로(opt)}"`).replace(/^ETC=.*$/m, `ETC="${셸경로(etc)}"`).replace(/^UNITS=.*$/m, `UNITS="${셸경로(units)}"`)
    .replace(/^SNAP=.*$/m, `SNAP="${셸경로(snap)}"`);
  const go = (args) => spawnSync(gitBash(), ['-s', '--', ...args.split(' ')], { input: `PATH="${셸경로(bin)}:$PATH"\n${sh.replace(/^#!.*\n/, '')}`, encoding: 'utf8' });
  const 설정 = (en, ac) => { fs.writeFileSync(path.join(state, 'en'), `${en}\n`); fs.writeFileSync(path.join(state, 'ac'), `${ac}\n`); };
  const 읽기 = (f) => fs.readFileSync(f, 'utf8');
  // 1) 기존 전송이 켜져 돌던 주 노드(꺼짐 표시 없음): 옛 설정 → 실패 → 그대로
  write(path.join(opt, 'post-perf-export.py'), 'OLD-PY\n');
  write(path.join(units, 'synk-ops-post-perf-export.service'), 'OLD-SVC\n');
  write(path.join(units, 'synk-ops-post-perf-export.timer'), 'OLD-TIMER\n');
  write(path.join(etc, 'known_hosts'), '10.77.0.3 ssh-ed25519 OLD\n');
  설정('enabled', 'active');
  const 저장 = go('snapshot-save');
  assert.equal(저장.status, 0, 저장.stderr);
  assert.match(저장.stdout, /enabled=enabled active=active/);
  // 새 설치가 파일을 바꾸고, 시험 전송 전에 타이머가 꺼지고 off가 생긴 상태를 흉내 낸다
  write(path.join(opt, 'post-perf-export.py'), 'NEW-PY\n');
  write(path.join(units, 'synk-ops-post-perf-export.service'), 'NEW-SVC\n');
  write(path.join(etc, 'known_hosts'), '34.47.95.47 ssh-ed25519 NEW\n');
  write(path.join(etc, 'off'), '');
  설정('disabled', 'inactive');
  // 두 번째 snapshot-save는 앞 회차(설치 전) 스냅샷을 덮지 않는다
  assert.match(go('snapshot-save').stdout, /앞 회차 스냅샷을 그대로 둔다/);
  const 되살림 = go('restore');
  assert.equal(되살림.status, 0, 되살림.stderr);
  assert.equal(읽기(path.join(opt, 'post-perf-export.py')), 'OLD-PY\n');
  assert.equal(읽기(path.join(units, 'synk-ops-post-perf-export.service')), 'OLD-SVC\n');
  assert.equal(읽기(path.join(units, 'synk-ops-post-perf-export.timer')), 'OLD-TIMER\n');
  assert.equal(읽기(path.join(etc, 'known_hosts')), '10.77.0.3 ssh-ed25519 OLD\n');
  assert.equal(fs.existsSync(path.join(etc, 'off')), false, '없던 꺼짐 표시는 다시 없앤다');
  assert.deepEqual([읽기(path.join(state, 'en')).trim(), 읽기(path.join(state, 'ac')).trim()], ['enabled', 'active'], '타이머를 다시 켠다');
  assert.match(읽기(log), /systemctl daemon-reload/);
  assert.equal(fs.existsSync(snap), false, '되살린 뒤 스냅샷을 치운다');
  assert.notEqual(go('restore').status, 0, '스냅샷 없이 restore는 실패한다');
  // 2) 처음 설치(파일 없음 · 꺼짐 표시 있음 · 타이머 꺼짐): 실패하면 새 파일을 지우고 꺼진 채 둔다
  for (const f of [path.join(opt, 'post-perf-export.py'), path.join(units, 'synk-ops-post-perf-export.service'), path.join(units, 'synk-ops-post-perf-export.timer'), path.join(etc, 'known_hosts')]) fs.rmSync(f);
  write(path.join(etc, 'off'), '');
  설정('disabled', 'inactive');
  assert.equal(go('snapshot-save').status, 0);
  write(path.join(opt, 'post-perf-export.py'), 'NEW-PY\n');
  write(path.join(units, 'synk-ops-post-perf-export.timer'), 'NEW-TIMER\n');
  fs.rmSync(path.join(etc, 'off'));
  설정('enabled', 'active');
  assert.equal(go('snapshot-restore').status, 0);
  assert.equal(fs.existsSync(path.join(opt, 'post-perf-export.py')), false);
  assert.equal(fs.existsSync(path.join(units, 'synk-ops-post-perf-export.timer')), false);
  assert.ok(fs.existsSync(path.join(etc, 'off')), '있던 꺼짐 표시를 되살린다');
  assert.deepEqual([읽기(path.join(state, 'en')).trim(), 읽기(path.join(state, 'ac')).trim()], ['disabled', 'inactive']);
  // 3) 성공 확정: commit-backup이 스냅샷만 치우고 파일은 건드리지 않는다
  assert.equal(go('snapshot-save').status, 0);
  assert.ok(fs.existsSync(snap));
  const 확정 = go('commit-backup');
  assert.equal(확정.status, 0, 확정.stderr);
  assert.equal(fs.existsSync(snap), false);
  assert.ok(fs.existsSync(path.join(etc, 'off')));
});

test('12-07 v2 확인 검수 GC5 · CA6 — 남은일은 PULSE_실사학습.json이 도구가 쓴 그대로이고 HEAD와 다를 때만 올릴 경로에 더하고, 아니면 예전 두 경로만 올린다', async (t) => {
  const 받기 = require('../tools/서버자동화/받기.cjs');
  const 상태 = require('../tools/lib/실사학습상태.js');
  const d = tmp(t, 'recv-real');
  const 작업본 = path.join(d, 'repo');
  fs.mkdirSync(작업본, { recursive: true });
  const g = (...args) => { const r = spawnSync('git', args, { cwd: 작업본, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stderr); };
  g('init', '-q'); g('config', 'user.email', 't@example.invalid'); g('config', 'user.name', 't'); g('config', 'core.autocrlf', 'false');
  write(path.join(작업본, '.gitignore'), '/.tmp/\n');
  const 실사 = 'docs/마케팅/제작양식/PULSE_실사학습.json';
  const 파일 = write(path.join(작업본, 실사), '{"판":1,"자료있는편수":1}\n');
  write(path.join(작업본, 'docs', '_ops', '게시성과.jsonl'), '');
  g('add', '-A'); g('commit', '-q', '-m', 'init');
  const 두경로 = ['docs/_ops/게시성과.jsonl', 'docs/마케팅/게시성과.md'];
  const 올림 = [];
  const c = 받기.설정({ 작업본, 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 요약다시: () => ({ ok: true }), 올리기: async (root, 경로들) => { 올림.push(경로들); return { 결과: '올림' }; } });
  const 한번 = async () => {
    write(c.자리.게시대기, JSON.stringify({ summaryPending: false, pushPending: true, lines: 1 }));
    const 요약 = {}, 알림 = [];
    assert.equal(await 받기.남은일(c, 요약, 알림, 1), true, 알림.join(' '));
    return 올림.at(-1);
  };
  // 변경 없음(HEAD와 같음) — 기록이 있어도 두 경로만
  상태.마지막쓰기기록(작업본, 실사);
  assert.deepEqual(await 한번(), 두경로);
  // 도구가 쓴 변경(기록 해시와 같고 HEAD와 다름) → 더한다
  fs.writeFileSync(파일, '{"판":1,"자료있는편수":2}\n');
  상태.마지막쓰기기록(작업본, 실사);
  assert.equal(받기.실사학습도구변경인가(작업본), true);
  assert.deepEqual(await 한번(), [...두경로, 실사]);
  // 사람이 고친 변경(기록 해시와 다름) → 두 경로만
  fs.writeFileSync(파일, '{"판":1,"자료있는편수":2,"손":1}\n');
  assert.deepEqual(await 한번(), 두경로);
  // 기록이 없으면 두 경로만 · git 저장소가 아니어도 예외 없이 false
  fs.rmSync(path.join(작업본, 상태.쓰기파일), { force: true });
  assert.deepEqual(await 한번(), 두경로);
  assert.equal(받기.실사학습도구변경인가(path.join(d, '없는곳')), false);
});

test('실행 contest-map · contest-map-upload(12-08 r2 GA4): HTML 생성은 자격 없이 돌고, 워크스페이스 올리기는 별도 유닛이 workspace.json으로 돌린다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { p, deps } = await 환경(t, 'cmws');
  const 부름 = [];
  const run = async (cmd, args, opts) => {
    if (path.basename(args[0]) === '공모지도.js') {
      부름.push({ args: args.slice(1), env: opts.env || {} });
      const idx = args.indexOf('--출력');
      if (idx > 0) write(args[idx + 1], '<html></html>');
    }
    return { code: 0, out: '', err: '' };
  };
  // 1) workspace.json이 없어도 contest-map HTML 생성은 정상 성공한다
  fs.rmSync(path.join(p.cred, 'workspace.json'));
  const 지도결과 = await 실행('contest-map', {}, { ...deps, p, run });
  assert.equal(지도결과.결과.status, 'ok');
  assert.deepEqual(부름[0].args, ['--보관함', p.contest, '--출력', path.join(p.exports, 'contest', '공모지도.html')]);
  assert.equal(부름[0].env.SYNK_WORKSPACE_CREDENTIAL_FILE, undefined);

  // 2) contest-map-upload는 workspace.json이 있으면 --워크스페이스만으로 올리고, 없으면 실패한다
  const 없음 = await 실행('contest-map-upload', {}, { ...deps, p, run });
  assert.equal(없음.결과.status, 'failed');
  write(path.join(p.cred, 'workspace.json'), '{}');
  const 올림결과 = await 실행('contest-map-upload', {}, { ...deps, p, run });
  assert.equal(올림결과.결과.status, 'ok');
  assert.deepEqual(부름[1].args, ['--보관함', p.contest, '--워크스페이스만']);
  assert.equal(부름[1].env.SYNK_WORKSPACE_CREDENTIAL_FILE, path.join(p.cred, 'workspace.json'));

  // 3) systemd 단위 격리: contest-map은 LoadCredential 없음, contest-map-upload는 workspace.json 필수
  const 목록 = JSON.parse(fs.readFileSync(path.join(OPS, '목록.json'), 'utf8')).units;
  assert.deepEqual(목록.find((u) => u.id === 'contest-map').credentials, []);
  assert.deepEqual(목록.find((u) => u.id === 'contest-map-upload').credentials, ['workspace.json']);
  assert.doesNotMatch(fs.readFileSync(path.join(OPS, 'systemd', 'synk-ops-contest-map.service'), 'utf8'), /^LoadCredential=/m);
  assert.match(fs.readFileSync(path.join(OPS, 'systemd', 'synk-ops-contest-map-upload.service'), 'utf8'), /^LoadCredential=workspace\.json:\/etc\/synk-ops\/secrets\/workspace\.json$/m);
});

test('agy 다중 계정(12-11): 서버AGY홈은 SYNK_OPS_AGY_HOMES를 그대로 쓰고, 없으면 /var/lib/synk-argon-<이름>이 둘 이상 있을 때만 SYNK_AGY_HOMES를 만든다', async () => {
  const { 서버AGY홈, 기본AGY홈목록 } = await imp('tools/서버자동화/lib/작업.mjs');
  assert.deepEqual([...기본AGY홈목록], ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet']);
  const 있음 = (이름들) => (p) => 이름들.some((n) => p === `/var/lib/synk-argon-${n}`);
  assert.equal(서버AGY홈({ SYNK_OPS_AGY_HOMES: ' a=/x/y ' }, () => { throw new Error('준 값이 있으면 보지 않는다'); }), 'a=/x/y');
  assert.equal(서버AGY홈({}, 있음([])), '');
  assert.equal(서버AGY홈({}, 있음(['77yuhbs'])), '', '하나뿐이면 지금처럼 단일 계정');
  assert.equal(서버AGY홈({}, 있음(['unmet25', '77yuhbs', 'unmet29'])), '77yuhbs=/var/lib/synk-argon-77yuhbs,unmet25=/var/lib/synk-argon-unmet25,unmet29=/var/lib/synk-argon-unmet29');
  assert.equal(서버AGY홈({}, () => { throw new Error('EACCES'); }), '', '볼 수 없으면 없는 것으로');
});

test('agy 다중 계정(12-11): contest-elig · opensource-collect · site-visits-ai는 홈이 있으면 SYNK_AGY_HOMES를 더하고(단일 계정 폴백 유지), 없으면 지금 그대로 부른다 — 홈 조회를 주입해 호스트 /var/lib와 상관없다', async (t) => {
  const { 실행 } = await imp('tools/서버자동화/lib/작업.mjs');
  const { 경로 } = await imp('tools/서버자동화/lib/공통.mjs');
  const 홈들 = '77yuhbs=/var/lib/synk-argon-77yuhbs,unmet25=/var/lib/synk-argon-unmet25';
  const 본 = [];
  const run = async (cmd, args, opts) => {
    const 이름 = path.basename(args[0]);
    if (opts.env.SYNK_AGY_BIN) 본.push({ 이름, 단일: opts.env.SYNK_AGY_SINGLE_ACCOUNT, 홈들: opts.env.SYNK_AGY_HOMES, 키: Object.keys(opts.env).filter((k) => /API_KEY/.test(k)) });
    return { code: 1, out: '', err: '시험' };
  };
  // (준 값, 있는 홈, 기대) — 준 값이 없으면 주입한 홈 조회만 본다(실제 호스트 /var/lib를 보지 않는다)
  const 있음 = (이름들) => (p) => 이름들.some((n) => p === `/var/lib/synk-argon-${n}`);
  const 경우들 = [
    [홈들, [], 홈들],
    ['', [], undefined],
    ['', ['77yuhbs'], undefined],
    ['', ['unmet25', '77yuhbs'], 홈들],
  ];
  for (const [i, [줄, 있는홈, 기대]] of 경우들.entries()) {
    const { env, deps } = await 환경(t, `agyh${i}`);
    const env2 = { ...env, ...(줄 ? { SYNK_OPS_AGY_HOMES: 줄 } : {}), GEMINI_API_KEY: 'AIza-가짜' };
    const p = 경로(env2);
    write(path.join(p.cred, 'google-site-visits.json'), '{}');
    write(path.join(p.cred, 'claude-keys.json'), JSON.stringify(키묶음()));
    본.length = 0;
    const 덧 = { ...deps, env: env2, p, agy홈있나: 있음(있는홈) };
    await 실행('contest-elig', {}, { ...덧, run });
    await 실행('opensource-collect', { force: true }, { ...덧, run: async (c, a, o) => (path.basename(a[0]) === '오픈소스조사.js' && a[1] === '모으기' ? { code: 0, out: '', err: '' } : run(c, a, o)) });
    await 실행('site-visits-ai', {}, { ...덧, run });
    assert.deepEqual(본.map((x) => x.이름), ['공모자격.js', '오픈소스조사.js', '모으기.js'], JSON.stringify(본));
    for (const x of 본) {
      assert.equal(x.단일, '1', `${x.이름}: 단일 계정 폴백은 남긴다`);
      assert.equal(x.홈들, 기대, `${x.이름}: SYNK_AGY_HOMES (경우 ${i})`);
      assert.deepEqual(x.키, [], `${x.이름}: API 키를 넘기지 않는다`);
    }
  }
});

test('agy 다중 계정(12-11): argon 단위는 agy 계정 홈 여섯의 .gemini만 `-`로 쓰기 열고(홈 전체는 열지 않는다), 단위만들기 --검사가 지금 systemd 파일과 같다', () => {
  const r = spawnSync(process.execPath, [path.join(OPS, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const 기대 = 'ReadWritePaths=-/home/synk-argon-ultra -/var/lib/synk-argon-77yuhbs/.gemini -/var/lib/synk-argon-unmet25/.gemini -/var/lib/synk-argon-yuhobuilds/.gemini -/var/lib/synk-argon-unmet23/.gemini -/var/lib/synk-argon-unmet29/.gemini -/var/lib/synk-argon-77unmet/.gemini';
  for (const id of ['contest-elig', 'opensource-collect', 'site-visits-ai']) {
    const 글 = fs.readFileSync(path.join(OPS, 'systemd', `synk-ops-${id}.service`), 'utf8');
    assert.ok(글.split('\n').includes(기대), id);
    assert.match(글, /^User=synk-argon-ultra$/m);
    assert.doesNotMatch(글, /-\/var\/lib\/synk-argon-[a-z0-9]+(?:\s|$)/m, `${id}: 홈 전체를 쓰기로 열지 않는다`);
  }
  assert.ok(!fs.readFileSync(path.join(OPS, 'systemd', 'synk-ops-analytics.service'), 'utf8').includes('synk-argon-unmet25'), 'synk-ops 단위에는 열지 않는다');
});
test('받기예약.ps1(12-13): 숨김실행 한도는 올리기 두 번의 관련 시험을 덮고, 예약 한도보다 짧고, 예약 한도는 다음 회차(60분) 전에 끝난다', () => {
  // 받기는 장부와 생성물을 따로 올리고 올릴 때마다 관련 시험(자리 기다림 2분 · 시험 한도 15분)이 돈다. 12-13 04:23 회차는 요약 올리기의
  // 시험이 바쁜 PC에서 5분 걸린 뒤 origin이 움직여 다시 쌓다가 540초 한도에 끊겼다(0x7c). 시험 한 번의 한도(17분)보다 넉넉해야 한다.
  const 글 = fs.readFileSync(path.join(OPS, '받기예약.ps1'), 'utf8');
  const 한도 = Number((글.match(/-LimitSeconds (\d+)/) || [])[1]);
  const 예약분 = Number((글.match(/-ExecutionTimeLimit \(New-TimeSpan -Minutes (\d+)\)/) || [])[1]);
  const 간격분 = Number((글.match(/-RepetitionInterval \(New-TimeSpan -Minutes (\d+)\)/) || [])[1]);
  assert.ok(한도 >= 2 * (2 + 15) * 60, `숨김실행 한도 ${한도}초 — 올리기 두 번의 관련 시험(자리 2분 + 시험 15분)을 덮어야 한다`);
  assert.ok(예약분 * 60 > 한도, `예약 한도 ${예약분}분이 숨김실행 한도 ${한도}초보다 길어야 숨김실행이 먼저 끊고 기록을 남긴다`);
  assert.ok(예약분 < 간격분, `예약 한도 ${예약분}분은 회차 간격 ${간격분}분보다 짧아야 한다`);
  assert.match(글, /-MultipleInstances IgnoreNew/);
});
