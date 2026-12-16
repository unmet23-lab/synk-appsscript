// 야간 QA(tools/야간QA.mjs) · 아침 점검 판정(tools/lib/야간QA점검.js) · 서버 nightly-qa 단위(bin/실행.mjs) ·
// 내보내기읽기.py의 qa/ 칸 · PC 받기의 qa/ 회수 시험(2026-12-07). 네트워크에 나가지 않는다(fetch · DNS · 브라우저를 바꿔 끼운다).
// 실제 브라우저 시험은 로컬 임시 HTML로만 하고, 이 PC에서 브라우저를 못 띄우면 그 시험만 건너뛴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  인자읽기, 성능정리, 느림판정, 헬스판정, 요약만들기, 원자쓰기JSON, 엔드포인트보기, CDN보기, 야간QA실행, main, 화면보기, 화면주소, 엔드포인트주소, 진입주소, 스키마, chromium불러오기,
} from '../tools/야간QA.mjs';
import { 대상주소 as 체험주소, 정적서버, 브라우저열기 } from '../tools/체험스모크.mjs';
import { 야간QA실행 as 서버야간QA실행, 야간QA칸 } from '../tools/자동화서버/bin/실행.mjs';

const require = createRequire(import.meta.url);
const { 야간QA점검 } = require('../tools/lib/야간QA점검.js');
const 받기모듈 = require('../tools/자동화서버/받기.cjs');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUTO = path.join(REPO, 'tools', '자동화서버');
const tmp = (t, name) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `synk-nqa-${name}-`))); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return d; };
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const 읽 = (f) => fs.readFileSync(f, 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const 지금ms = Date.parse('2026-12-07T18:30:00Z'); // 12-08 03:30 KST

/* ── 인자 · 순수 판정 ──────────────────────────────────────────────── */

test('인자: 기본은 화면 11종 · 엔드포인트 2종 · cdn-probe(cdn.synk.im) · PC와 모바일, --빠르게는 모바일만 · 5초', () => {
  const o = 인자읽기([]);
  assert.deepEqual(o.화면, Object.keys(화면주소));
  assert.equal(o.화면.length, 11);
  for (const n of [...Object.keys(체험주소), 'home', 'korean', 'studio', 'path-workday', 'path-interview', 'path-interview-study']) assert.ok(o.화면.includes(n), n);
  assert.deepEqual(o.엔드포인트, ['workspace-health', 'edge-gateway']);
  assert.equal(o.cdn, 'cdn.synk.im');
  assert.deepEqual(o.뷰포트, ['desktop', 'mobile']);
  assert.deepEqual([o.한도초, o.엔드포인트한도ms, o.느림실패, o.json, o.출력], [600, 10000, false, false, null]);
  const 빠름 = 인자읽기(['--빠르게', '--대상', 'home,edge-gateway', '--느림실패', '--json', '--출력', 'x.json', '--시간', '30', '--cdn도메인', 'Cdn.Example.com']);
  assert.deepEqual([빠름.화면, 빠름.엔드포인트, 빠름.cdn, 빠름.뷰포트, 빠름.엔드포인트한도ms, 빠름.느림실패, 빠름.json, 빠름.출력, 빠름.한도초], [['home'], ['edge-gateway'], null, ['mobile'], 5000, true, true, 'x.json', 30]);
  assert.equal(인자읽기(['--대상', 'cdn-probe', '--cdn도메인', 'cdn.example.com']).cdn, 'cdn.example.com');
  assert.throws(() => 인자읽기(['--대상', '없는것']), /--대상은/);
  assert.throws(() => 인자읽기(['--대상', ',']), /비었다/);
  assert.throws(() => 인자읽기(['--시간', '0']), /1~3600/);
  assert.throws(() => 인자읽기(['--cdn도메인', 'http://x/y']), /호스트 이름/);
  assert.throws(() => 인자읽기(['--출력']), /값을 준다/);
  assert.throws(() => 인자읽기(['--모름']), /모르는 인자/);
});

test('주소: 진입 화면 6종과 헬스 엔드포인트가 정한 주소다', () => {
  assert.deepEqual(진입주소, { home: 'https://synk.im/', korean: 'https://synk.im/korean/', studio: 'https://synk.im/studio/', 'path-workday': 'https://synk.im/path/workday/', 'path-interview': 'https://synk.im/path/interview/film/rehearsal.html', 'path-interview-study': 'https://synk.im/path/interview/study/' });
  assert.deepEqual(엔드포인트주소, { 'workspace-health': 'https://workspace.synk.im/api/health', 'edge-gateway': 'https://synk-edge-gateway-m7mjzenl4q-du.a.run.app/health' });
});

test('성능 · 느림: navigation 항목을 ms로 정리하고, ttfb 3초 · load 10초를 넘으면 느림 까닭을 낸다', () => {
  assert.deepEqual(성능정리({ startTime: 0, responseStart: 120.4, domContentLoadedEventEnd: 800.6, loadEventEnd: 1500 }), { ttfbMs: 120, domContentLoadedMs: 801, loadMs: 1500 });
  assert.deepEqual(성능정리({ startTime: 0, responseStart: 100, domContentLoadedEventEnd: 0, loadEventEnd: 0 }), { ttfbMs: 100, domContentLoadedMs: null, loadMs: null }, '아직 안 끝난 값은 null');
  assert.deepEqual(성능정리(null), { ttfbMs: null, domContentLoadedMs: null, loadMs: null });
  assert.equal(느림판정({ ttfbMs: 3000, loadMs: 10000 }), null);
  assert.match(느림판정({ ttfbMs: 3001, loadMs: 100 }), /첫 바이트 3001ms/);
  assert.match(느림판정({ ttfbMs: 10, loadMs: 12000 }), /로드 12000ms/);
  assert.equal(느림판정({ ttfbMs: null, loadMs: null }), null);
});

test('헬스 판정: HTTP 200이고 JSON ok: true일 때만 통과', () => {
  assert.equal(헬스판정({ status: 200, body: '{"ok":true,"v":1}' }), null);
  assert.equal(헬스판정({ status: 503, body: '{"ok":true}' }), 'HTTP 503');
  assert.match(헬스판정({ status: 200, body: '<html>' }), /JSON이 아니다/);
  assert.match(헬스판정({ status: 200, body: '{"ok":"true"}' }), /ok: true/);
  assert.match(헬스판정({ status: 200, body: 'null' }), /ok: true/);
});

test('요약: 건너뜀은 통과 · 실패에 넣지 않고, 느림은 기본 경고 · --느림실패면 실패다', () => {
  const ep = [{ target: 'a', ok: true }, { target: 'b', ok: false, error: 'HTTP 500' }, { target: 'cdn-probe', ok: false, skipped: 'DNS_NOT_READY' }];
  const pg = [{ target: 'home', viewport: 'mobile', defects: [], slow: '로드 12000ms > 10000ms' }, { target: 'studio', viewport: 'desktop', defects: [{ 종류: '런타임', 글: 'pageerror: x' }], slow: null }];
  const r = 요약만들기(ep, pg);
  assert.deepEqual(r.summary, { total: 5, passed: 2, failed: 2, slowCount: 1, skipped: 1 });
  assert.deepEqual(r.failures.map((f) => [f.kind, f.target]), [['endpoint', 'b'], ['page', 'studio']]);
  assert.match(r.failures[1].reason, /\[런타임\] pageerror: x/);
  const 엄격 = 요약만들기(ep, pg, { 느림실패: true });
  assert.deepEqual([엄격.summary.failed, 엄격.summary.passed], [3, 1]);
  assert.match(엄격.failures.find((f) => f.target === 'home').reason, /^느림:/);
});

test('원자 쓰기: .tmp.<pid>를 남기지 않고 바꾼다', (t) => {
  const d = tmp(t, 'atomic');
  const f = path.join(d, 'qa', 'latest.json');
  원자쓰기JSON(f, { a: 1 });
  원자쓰기JSON(f, { a: 2 });
  assert.deepEqual(JSON.parse(읽(f)), { a: 2 });
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['latest.json']);
});

/* ── 엔드포인트 ────────────────────────────────────────────────────── */

const 응답 = (status, body) => ({ status, text: async () => body, arrayBuffer: async () => new ArrayBuffer(0) });

test('엔드포인트: GET만 보내고 200 + ok:true면 통과, 5xx · 타임아웃 · 연결 실패는 까닭과 함께 실패', async () => {
  const 본 = [];
  const f = async (url, o) => { 본.push([url, o.method]); return 응답(200, '{"ok":true}'); };
  const ok = await 엔드포인트보기('workspace-health', 'https://workspace.synk.im/api/health?token=abc', { fetch: f });
  assert.deepEqual([ok.ok, ok.status, ok.error, ok.url], [true, 200, null, 'https://workspace.synk.im/api/health']);
  assert.deepEqual(본, [['https://workspace.synk.im/api/health?token=abc', 'GET']]);
  const 나쁨 = await 엔드포인트보기('x', 'https://a.example/h', { fetch: async () => 응답(500, '{"ok":false}') });
  assert.deepEqual([나쁨.ok, 나쁨.error], [false, 'HTTP 500']);
  const 늦음 = await 엔드포인트보기('x', 'https://a.example/h', { fetch: async () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); }, 한도ms: 10000 });
  assert.match(늦음.error, /시간\(10초\) 안에 답이 없다/);
  const 끊김 = await 엔드포인트보기('x', 'https://a.example/h', { fetch: async () => { throw new Error('fetch failed https://a.example/h?secret=1'); } });
  assert.doesNotMatch(끊김.error, /secret/);
});

test('CDN 탐침: DNS에 없으면 실패가 아니라 DNS_NOT_READY로 건너뛰고, 있으면 5xx만 실패', async () => {
  const 없음 = await CDN보기('cdn.synk.im', { lookup: async () => { throw Object.assign(new Error('nf'), { code: 'ENOTFOUND' }); }, fetch: async () => { throw new Error('부르면 안 됨'); } });
  assert.equal(없음.skipped, 'DNS_NOT_READY');
  const 됨 = await CDN보기('cdn.synk.im', { lookup: async () => ({ address: '1.2.3.4' }), fetch: async () => 응답(404, '') });
  assert.deepEqual([됨.ok, 됨.status, 됨.skipped], [true, 404, undefined]);
  const 죽음 = await CDN보기('cdn.synk.im', { lookup: async () => ({}), fetch: async () => 응답(502, '') });
  assert.deepEqual([죽음.ok, 죽음.error], [false, 'HTTP 502']);
  const 이상 = await CDN보기('cdn.synk.im', { lookup: async () => { throw Object.assign(new Error('x'), { code: 'ESERVFAIL' }); } });
  assert.match(이상.error, /DNS 오류 ESERVFAIL/);
});

test('CDN 탐침: HTTP 200 뒤 본문 읽기가 끊기거나 시간을 넘기면 실패로 잡는다', async () => {
  const 끊김 = await CDN보기('cdn.synk.im', { lookup: async () => ({}), fetch: async () => ({ status: 200, arrayBuffer: async () => { throw new TypeError('terminated'); } }) });
  assert.equal(끊김.ok, false);
  assert.match(끊김.error, /terminated/);
  const 늦음 = await CDN보기('cdn.synk.im', { lookup: async () => ({}), fetch: async () => ({ status: 200, arrayBuffer: async () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); } }) });
  assert.equal(늦음.ok, false);
  assert.match(늦음.error, /시간/);
});

/* ── 회차 전체(주입) ───────────────────────────────────────────────── */

const 가짜브라우저 = () => ({ browser: { close: async () => {} }, 이름: '가짜' });
const 덧기본 = (o = {}) => ({
  fetch: async () => 응답(200, '{"ok":true}'),
  lookup: async () => { throw Object.assign(new Error('nf'), { code: 'ENOTFOUND' }); },
  chromium: {}, 브라우저열기: async () => 가짜브라우저(),
  화면보기: async (b, { 대상, 뷰포트, 주소 }) => ({ target: 대상, viewport: 뷰포트, url: 주소, ok: true, defects: [], notes: [], perf: { ttfbMs: 100, domContentLoadedMs: 300, loadMs: 600 }, slow: null }),
  ...o,
});

test('회차: 영수증 스키마와 요약 — 화면마다 두 뷰포트, 공개 주소에 nocount=1, cdn은 건너뜀', async () => {
  const 본주소 = [];
  const { 영수증, 끝코드 } = await 야간QA실행(인자읽기([]), 덧기본({ 화면보기: async (b, a) => { 본주소.push(a.주소); return 덧기본().화면보기(b, a); } }));
  assert.equal(끝코드, 0);
  assert.equal(영수증.schema, 스키마);
  assert.equal(영수증.schema, 'synk-nightly-qa/v1');
  for (const k of ['ranAt', 'durationMs', 'host', 'summary', 'endpoints', 'pages', 'failures']) assert.ok(k in 영수증, k);
  assert.ok(Number.isFinite(Date.parse(영수증.ranAt)));
  assert.deepEqual(영수증.summary, { total: 25, passed: 24, failed: 0, slowCount: 0, skipped: 1, targetFailed: 0, infraErrors: 0 });
  assert.equal(영수증.pages.length, 22);
  assert.ok(본주소.every((u) => /[?&]nocount=1/.test(u)), '방문 집계를 늘리지 않는다');
  assert.deepEqual(영수증.endpoints.map((e) => e.target), ['workspace-health', 'edge-gateway', 'cdn-probe']);
});

test('회차: 결함이 있으면 1, 브라우저를 못 띄우면 엔드포인트 결과를 남긴 채 2', async () => {
  const 결함 = await 야간QA실행(인자읽기(['--대상', 'home,workspace-health']), 덧기본({
    화면보기: async (b, { 대상, 뷰포트 }) => ({ target: 대상, viewport: 뷰포트, ok: false, defects: [{ 종류: '네트워크', 글: '404 script https://synk.im/a.js' }], notes: [], perf: {}, slow: null }),
  }));
  assert.equal(결함.끝코드, 1);
  assert.deepEqual(결함.영수증.failures.map((f) => [f.target, f.viewport]), [['home', 'desktop'], ['home', 'mobile']]);
  const 없음 = await 야간QA실행(인자읽기(['--대상', 'home,workspace-health']), 덧기본({ 브라우저열기: async () => { throw new Error('브라우저를 띄우지 못했다'); } }));
  assert.equal(없음.끝코드, 2);
  assert.equal(없음.영수증.endpoints[0].ok, true);
  assert.deepEqual(없음.영수증.failures.map((f) => f.kind), ['browser']);
  assert.equal(없음.영수증.summary.failed, 1);
});

test('회차: 브라우저 기동 실패는 대상 실패가 아니라 실행 오류로 요약하고 CLI도 나눠 적는다', async (t) => {
  const 덧 = 덧기본({ 브라우저열기: async () => { throw new Error('브라우저를 띄우지 못했다'); } });
  const { 영수증 } = await 야간QA실행(인자읽기(['--대상', 'home,workspace-health']), 덧);
  assert.equal(영수증.summary.infraErrors, 1);
  assert.equal(영수증.summary.targetFailed, 0);
  assert.equal(영수증.summary.failed, 1);
  const 줄 = [];
  t.mock.method(console, 'log', (m) => 줄.push(String(m)));
  t.mock.method(console, 'error', () => {});
  const 코드 = await main(['--대상', 'home,workspace-health'], 덧);
  assert.equal(코드, 2);
  assert.match(줄[0], /대상 \d+건 중 통과 \d+ · 대상 실패 0 · 실행 오류 1/);
});

test('회차: 전체 시간 한도를 넘으면 그때까지 본 것과 시간 한도 실패로 영수증을 낸다', async () => {
  const o = { ...인자읽기(['--대상', 'home']), 한도초: 0.2 };
  const { 영수증, 끝코드 } = await 야간QA실행(o, 덧기본({ 화면보기: () => new Promise(() => {}) }));
  assert.equal(끝코드, 1);
  assert.deepEqual(영수증.failures.map((f) => f.kind), ['timeout']);
});

test('main: --출력에 영수증을 원자적으로 쓰고, 쓰는 법이 틀리면 2', async (t) => {
  const d = tmp(t, 'main');
  const f = path.join(d, 'exports', 'qa', '2026-12-08.json');
  const 원래 = console.log; console.log = () => {};
  try {
    assert.equal(await main(['--대상', 'home,edge-gateway', '--출력', f, '--json'], 덧기본()), 0);
  } finally { console.log = 원래; }
  const v = JSON.parse(읽(f));
  assert.deepEqual([v.schema, v.summary.total, v.summary.failed], ['synk-nightly-qa/v1', 3, 0]);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['2026-12-08.json']);
  const 원래e = console.error; console.error = () => {};
  try { assert.equal(await main(['--대상', '없음']), 2); } finally { console.error = 원래e; }
});

/* ── 실제 브라우저(로컬 HTML) ───────────────────────────────────────── */

test('화면보기: 로컬 진입 화면에서 navigation 성능을 재고, 결함이 없으면 통과 · POST는 막는다', async (t) => {
  let chromium;
  try { chromium = await chromium불러오기(); } catch (e) { t.skip(`playwright 없음: ${e.message}`); return; }
  let 열림;
  try { 열림 = await 브라우저열기(chromium); } catch (e) { t.skip(`브라우저를 못 띄움: ${String(e.message).split('\n')[0]}`); return; }
  const d = tmp(t, 'page');
  write(path.join(d, 'index.html'), `<!doctype html><html lang="ko"><meta charset="utf-8"><title>t</title><body><main><h1>SYNK 시험 화면</h1><p>본문 글이 충분히 들어 있는 진입 화면입니다.</p><a href="/x/">다음</a></main>
<script>fetch('/api', { method: 'POST', body: 'x' }).catch(() => {});</script></body></html>`);
  write(path.join(d, 'broken', 'index.html'), '<!doctype html><meta charset="utf-8"><body><p>본문 글이 충분히 들어 있는 고장 난 화면입니다.</p><a href="/">처음</a><script>null.x()</script></body>');
  const 서버 = await 정적서버(d);
  try {
    const r = await 화면보기(열림.browser, { 대상: 'home', 뷰포트: 'desktop', 주소: 서버.url });
    assert.equal(r.ok, true, JSON.stringify(r.defects));
    assert.ok(Number.isFinite(r.perf.ttfbMs) && Number.isFinite(r.perf.loadMs) && Number.isFinite(r.perf.domContentLoadedMs), JSON.stringify(r.perf));
    assert.equal(r.slow, null);
    assert.ok(r.notes.some((n) => n.종류 === '차단' && /^POST /.test(n.글)), 'POST는 브라우저 밖으로 나가지 않는다');
    const 고장 = await 화면보기(열림.browser, { 대상: 'korean', 뷰포트: 'mobile', 주소: `${서버.url}broken/` });
    assert.equal(고장.ok, false);
    assert.ok(고장.defects.some((x) => x.종류 === '런타임'), JSON.stringify(고장.defects));
  } finally {
    await 서버.닫기();
    await 열림.browser.close();
  }
});

/* ── 아침 점검 판정 ────────────────────────────────────────────────── */

const 영수증글 = (o = {}) => JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: new Date(지금ms - 3 * 3600e3).toISOString(), durationMs: 1, host: 'synk-auto-1', summary: { total: 23, passed: 22, failed: 0, slowCount: 0, skipped: 1 }, endpoints: [], pages: [], failures: [], ...o });

test('야간QA점검: 없으면 미실행(거짓 경보 없음), 정상은 무음, 오래됨 · 실패 · 느림 3건 이상만 한 줄씩', (t) => {
  const d = tmp(t, 'check');
  const f = path.join(d, 'nightly-qa', 'latest.json');
  assert.deepEqual(야간QA점검({ 경로: f, 지금: 지금ms }), { 상태: '미실행', 문제: [] });
  write(f, 영수증글());
  const 정상 = 야간QA점검({ 경로: f, 지금: 지금ms });
  assert.deepEqual([정상.상태, 정상.문제], ['정상', []]);
  write(f, 영수증글({ ranAt: new Date(지금ms - 40 * 3600e3).toISOString() }));
  assert.deepEqual(야간QA점검({ 경로: f, 지금: 지금ms }).문제, ['야간 QA 마지막 실행이 40시간 전입니다']);
  assert.deepEqual(야간QA점검({ 경로: f, 지금: 지금ms, 최대경과시간: 48 }).문제, []);
  write(f, 영수증글({ summary: { total: 23, passed: 20, failed: 3, slowCount: 2, skipped: 0 }, failures: [{ target: 'home', viewport: 'mobile' }, { target: 'home', viewport: 'desktop' }, { target: 'edge-gateway' }] }));
  assert.deepEqual(야간QA점검({ 경로: f, 지금: 지금ms }).문제, ['야간 QA 실패 3건(home, edge-gateway)']);
  write(f, 영수증글({ summary: { total: 23, passed: 23, failed: 0, slowCount: 3, skipped: 0 } }));
  assert.deepEqual(야간QA점검({ 경로: f, 지금: 지금ms }).문제, ['야간 QA 응답 지연 3건']);
  write(f, '{깨짐');
  assert.equal(야간QA점검({ 경로: f, 지금: 지금ms }).상태, '깨짐');
  write(f, JSON.stringify({ schema: 'other' }));
  assert.equal(야간QA점검({ 경로: f, 지금: 지금ms }).문제.length, 1);
});

test('야간QA점검: 기본 경로는 %LOCALAPPDATA%\\synk\\nightly-qa\\latest.json', (t) => {
  const d = tmp(t, 'default');
  const 옛 = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = d;
  try {
    write(path.join(d, 'synk', 'nightly-qa', 'latest.json'), 영수증글({ summary: { failed: 1, slowCount: 0 }, failures: [{ target: 'studio' }] }));
    assert.deepEqual(야간QA점검({ 지금: 지금ms }).문제, ['야간 QA 실패 1건(studio)']);
  } finally { if (옛 === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = 옛; }
});

/* ── 서버 단위 ─────────────────────────────────────────────────────── */

test('목록 · 단위: nightly-qa는 synk-auto로 매일 03:30 KST, 자격 없이 exports/qa와 exports/telemetry에 쓰고 Playwright 자리를 받는다', async () => {
  const u = JSON.parse(읽(path.join(AUTO, '목록.json'))).units.find((x) => x.id === 'nightly-qa');
  assert.deepEqual(u, { id: 'nightly-qa', unit: 'synk-auto-nightly-qa', title: '클라우드 야간 공개 화면 QA', user: 'synk-auto', kst: '매일 03:30', calendar: ['*-*-* 03:30:00 Asia/Seoul'], timeoutMin: 15, memoryMax: '2G', credentials: [], maxAgeHours: 36, exports: ['qa/', 'telemetry/'], replaces: [] });
  const { 단위들 } = await import(new URL('../tools/자동화서버/단위만들기.mjs', import.meta.url).href);
  const files = 단위들();
  const s = files['synk-auto-nightly-qa.service'];
  assert.match(s, /^User=synk-auto$/m);
  assert.match(s, /^ExecStart=\/opt\/synk-auto\/bin\/node \/opt\/synk-auto\/app\/tools\/자동화서버\/bin\/실행\.mjs nightly-qa$/m);
  assert.match(s, /^ReadWritePaths=\/srv\/synk-auto\/state \/srv\/synk-auto\/repo \/srv\/synk-auto\/exports\/qa \/srv\/synk-auto\/exports\/telemetry$/m);
  assert.match(s, /^Environment=PLAYWRIGHT_BROWSERS_PATH=\/opt\/synk-auto\/playwright$/m);
  assert.doesNotMatch(s, /LoadCredential/);
  assert.match(files['synk-auto-nightly-qa.timer'], /^OnCalendar=\*-\*-\* 03:30:00 Asia\/Seoul$/m);
  assert.equal(읽(path.join(AUTO, 'systemd', 'synk-auto-nightly-qa.service')), s);
  assert.match(읽(path.join(AUTO, '서버준비.sh')), /^d \$ROOT\/exports\/qa 2750 \$BASE \$EXPORT_GROUP 60d$/m);
});

async function 서버자리(t) {
  const d = tmp(t, 'srv');
  const p = (await import(new URL('../tools/자동화서버/lib/공통.mjs', import.meta.url).href)).경로({ SYNK_AUTO_ROOT: path.join(d, 'srv'), SYNK_AUTO_ETC: path.join(d, 'etc') });
  for (const x of [p.runs, p.exports, p.etc, p.repo]) fs.mkdirSync(x, { recursive: true });
  return { d, p };
}
const 서버덧 = (p, run, o = {}) => ({ p, env: {}, now: () => Date.now(), log: () => {}, heavyWaitMs: 0, sync: () => ({ ok: true, head: 'abc', warning: null }), run, ...o });
const 도구흉내 = (summary, code = 0) => async (cmd, args, o) => {
  const 출력 = args[args.indexOf('--출력') + 1];
  write(출력, JSON.stringify({ schema: 'synk-nightly-qa/v1', ranAt: new Date().toISOString(), durationMs: 5, host: 'h', summary, endpoints: [], pages: [], failures: [] }));
  도구흉내.본 = { cmd, args, env: o.env, cwd: o.cwd };
  return { code, out: '야간 QA: 끝', err: '', ms: 1, timedOut: false };
};

test('서버 nightly-qa: 리포의 야간QA.mjs를 Playwright 자리와 함께 돌리고 qa/<날짜>.json · latest.json을 남기며 상태를 적는다', async (t) => {
  const { p } = await 서버자리(t);
  const r = await 서버야간QA실행({}, 서버덧(p, 도구흉내({ total: 23, passed: 23, failed: 0, slowCount: 0, skipped: 0 })));
  assert.deepEqual([r.끝코드, r.결과.status, r.결과.code], [0, 'ok', null]);
  assert.equal(도구흉내.본.args[0], path.join(p.repo, 'tools', '야간QA.mjs'));
  assert.equal(도구흉내.본.cwd, p.repo);
  assert.equal(도구흉내.본.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/synk-auto/playwright');
  assert.equal(도구흉내.본.env.NODE_PATH, '/opt/synk-auto/cli/node_modules');
  const 안쪽초 = Number(도구흉내.본.args[도구흉내.본.args.indexOf('--시간') + 1]);
  assert.ok(안쪽초 >= 60 && 안쪽초 < 15 * 60, String(안쪽초));
  const 이름들 = fs.readdirSync(path.join(p.exports, 'qa')).sort();
  assert.equal(이름들.length, 2);
  assert.ok(이름들.every((n) => 야간QA칸.test(n)), 이름들.join(','));
  assert.ok(이름들.includes('latest.json'));
  const 상태 = JSON.parse(읽(path.join(p.runs, 'nightly-qa.json')));
  assert.deepEqual([상태.lastStatus, 상태.consecutiveFailures, Boolean(상태.lastHealthyAt)], ['ok', 0, true]);
  assert.ok(!fs.existsSync(path.join(p.state, 'nightly-qa.lock')) && !fs.existsSync(path.join(p.state, 'heavy.lock')), '잠금을 푼다');
});

test('서버 nightly-qa: 결함(끝 코드 1)은 영수증이 있으면 제대로 돈 회차, 영수증이 없거나 도구가 못 돌면 실패 · 일시정지는 3', async (t) => {
  const { p } = await 서버자리(t);
  const 결함 = await 서버야간QA실행({}, 서버덧(p, 도구흉내({ total: 23, passed: 21, failed: 2, slowCount: 0, skipped: 0 }, 1)));
  assert.deepEqual([결함.끝코드, 결함.결과.status, 결함.결과.code, 결함.결과.detail.failed], [0, 'ok', 'DEFECTS', 2]);
  const 없음 = await 서버야간QA실행({}, 서버덧(p, async () => ({ code: 1, out: '', err: 'boom', ms: 1, timedOut: false }), { now: () => Date.now() + 86_400_000 }));
  assert.deepEqual([없음.끝코드, 없음.결과.status, 없음.결과.code], [1, 'failed', 'REPORT_MISSING']);
  const 브라우저 = await 서버야간QA실행({}, 서버덧(p, 도구흉내({ total: 1, passed: 0, failed: 1, slowCount: 0, skipped: 0 }, 2)));
  assert.deepEqual([브라우저.끝코드, 브라우저.결과.code], [1, 'EXIT_2']);
  const 늦음 = await 서버야간QA실행({}, 서버덧(p, async () => ({ code: 143, out: '', err: '', ms: 1, timedOut: true })));
  assert.equal(늦음.결과.code, 'TIMEOUT');
  const 상태 = JSON.parse(읽(path.join(p.runs, 'nightly-qa.json')));
  assert.equal(상태.consecutiveFailures, 3, '건강 점검이 잇단 실패를 잡는다');
  const 목록 = { units: JSON.parse(읽(path.join(AUTO, '목록.json'))).units.map((u) => (u.id === 'nightly-qa' ? { ...u, paused: true, pauseReason: '시험' } : u)) };
  const 멈춤 = await 서버야간QA실행({}, 서버덧(p, async () => { throw new Error('부르면 안 됨'); }, { 목록 }));
  assert.deepEqual(멈춤, { 끝코드: 3, 결과: { status: 'paused', code: 'PAUSED' } });
  write(path.join(p.etc, 'off'), '');
  const 꺼짐 = await 서버야간QA실행({}, 서버덧(p, async () => { throw new Error('부르면 안 됨'); }));
  assert.equal(꺼짐.결과.code, 'off');
});

test('실행.mjs: 쓰는 법 검사는 그대로다(nightly-qa에도 --강제와 --정리를 함께 받지 않는다)', () => {
  const r = spawnSync(process.execPath, [path.join(AUTO, 'bin', '실행.mjs'), 'nightly-qa', '--강제', '--정리'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});

/* ── 내보내기읽기.py · PC 받기 ─────────────────────────────────────── */

function 파이썬찾기() {
  return ['python3', 'python'].find((x) => spawnSync(x, ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'], { windowsHide: true }).status === 0);
}

test('내보내기읽기.py: qa/는 latest.json과 <YYYY-MM-DD>.json만 목록에 내고 읽는다', (t) => {
  const python = 파이썬찾기();
  assert.ok(python, '이 시험에는 python이 있어야 한다');
  const d = tmp(t, 'py'), 뿌리 = path.join(d, 'exports');
  const 읽기 = (입력) => {
    const r = spawnSync(python, ['-I', path.join(AUTO, 'bin', '내보내기읽기.py')], { input: JSON.stringify(입력), encoding: 'utf8', env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: 뿌리 } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  write(path.join(뿌리, 'qa', 'latest.json'), '{"a":1}');
  write(path.join(뿌리, 'qa', '2026-12-08.json'), '{"b":2}');
  for (const n of ['evil.sh', 'latest.json.bak', '2026-12-8.json', 'x.json']) write(path.join(뿌리, 'qa', n), 'x');
  write(path.join(뿌리, 'qa', '깊은', 'latest.json'), 'x');
  const 목 = 읽기({ mode: 'list' });
  assert.deepEqual(목.entries.map((e) => e.rel).sort(), ['qa/2026-12-08.json', 'qa/latest.json']);
  const 답 = 읽기({ mode: 'read', rels: ['qa/latest.json', 'qa/evil.sh', 'qa/x.json', 'qa/깊은/latest.json', 'qa/../qa/latest.json', 'qa/latest.json\n'] }).files;
  assert.equal(Buffer.from(답[0].body, 'base64').toString(), '{"a":1}');
  assert.deepEqual(답.slice(1).map((x) => x.error), ['BAD_PATH', 'BAD_PATH', 'BAD_PATH', 'BAD_PATH', 'BAD_PATH']);
});

test('받기: qa/ 칸은 엄격하고, %LOCALAPPDATA%\\synk\\nightly-qa\\로 받아 서버가 더 새로우면 원자적으로 바꾼다', async (t) => {
  const { 받을칸인가, QA칸, 받기 } = 받기모듈;
  for (const ok of ['qa/latest.json', 'qa/2026-12-08.json']) assert.equal(받을칸인가(ok), true, ok);
  for (const bad of ['qa/evil.sh', 'qa/../x.json', 'qa/latest.json.bak', 'qa/a/latest.json', 'qa/2026-12-8.json', 'qa/latest.json\n']) assert.equal(받을칸인가(bad), false, bad);
  assert.ok(QA칸 instanceof RegExp);
  const d = tmp(t, 'pull');
  const 서버 = path.join(d, 'srv');
  write(path.join(서버, 'qa', 'latest.json'), '{"n":1}');
  write(path.join(서버, 'qa', '2026-12-08.json'), '{"n":1}');
  const 읽기 = (짐) => {
    if (짐.mode === 'list') return { present: true, entries: ['qa/latest.json', 'qa/2026-12-08.json', 'qa/evil.sh'].map((rel) => { const f = path.join(서버, ...rel.split('/')); return fs.existsSync(f) ? { rel, size: fs.statSync(f).size, mtime: Math.floor(fs.statSync(f).mtimeMs) } : { rel, size: 1, mtime: 1 }; }) };
    return { files: 짐.rels.map((rel) => { const f = path.join(서버, ...rel.split('/')); const b = fs.readFileSync(f); return { rel, size: b.length, mtime: Math.floor(fs.statSync(f).mtimeMs), sha256: sha(b), body: b.toString('base64') }; }) };
  };
  const 옵션 = { 작업본: path.join(d, 'pc'), 집: path.join(d, 'home'), 로컬: path.join(d, 'local'), 읽기, 알림: () => ({ ok: true }), 올리기: () => { throw new Error('올리기 금지'); }, 대기패치안함: true };
  const r = await 받기(옵션);
  assert.equal(r.코드, 0, JSON.stringify(r));
  const 방 = path.join(d, 'local', 'synk', 'nightly-qa');
  assert.deepEqual(fs.readdirSync(방).sort(), ['2026-12-08.json', 'latest.json']);
  assert.equal(읽(path.join(방, 'latest.json')), '{"n":1}');
  // 다음 밤: 서버 latest.json이 새로워지면 바꾼다
  write(path.join(서버, 'qa', 'latest.json'), '{"n":2}');
  const 뒤 = new Date(Date.now() + 60_000); fs.utimesSync(path.join(서버, 'qa', 'latest.json'), 뒤, 뒤);
  await 받기(옵션);
  assert.equal(읽(path.join(방, 'latest.json')), '{"n":2}');
  assert.deepEqual(fs.readdirSync(방).sort(), ['2026-12-08.json', 'latest.json'], '임시 파일을 남기지 않는다');
});
