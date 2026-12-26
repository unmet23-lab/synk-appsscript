// 2화부터 7화 재생기를 실제 브라우저에서 눌러 보는 무대(시험 story.browser.test.mjs, story-ep03.browser.test.mjs, story-ep04-05.browser.test.mjs, story-ep06.browser.test.mjs, story-ep07.browser.test.mjs와 캡처 shots.mjs가 함께 쓴다).
// 공개판에는 싣지 않는다.
// 앱과 같은 꼴이다: 같은 출처 부모 창이 가짜 이야기 통로(fake-host.mjs), 말하기 통로, 학습 기록 문을 두고 재생기를 틀로 띄운다. 운영 계정이나 서버를 부르지 않는다.
//  · 포트를 열지 않는다. 주소(https://drama.test/)로 온 요청에 저장소 파일을 그대로 낸다. 1화의 소리와 사진은 git 밖이라 공용 작업본의 것을 읽는다.
//  · 판정은 말하기 서버와 같은 규칙(tools/lib/드라마판정.mjs)이고, 받아 적은 글만 시험이 정한다(hear). 마이크는 브라우저의 가짜 장치다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { judgeLine, nextTake } from '../../../../../tools/lib/드라마판정.mjs';
import { dramaLines, readEpisodes } from '../../../../../tools/build-world-speaking-talk.mjs';
import * as ep02 from '../../_src/content-ep02.mjs';
import * as ep03 from '../../_src/content-ep03.mjs';

export const ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));
const SHARED = path.join(os.homedir(), 'Documents', 'SYNK-appsscript');
const PILOT = 'experiences/drama/pilot/';
const require = createRequire(import.meta.url);
const chromium = [process.env.SYNK_PLAYWRIGHT, 'playwright', path.join(SHARED, 'node_modules/playwright')].filter(Boolean)
  .reduce((found, name) => { if (found) return found; try { return require(name).chromium; } catch { return null; } }, null);
export const lessonFile = (ep = 's1e02') => JSON.parse(fs.readFileSync(path.join(ROOT, PILOT, `world-lesson-${ep}.json`), 'utf8'));
/** 그 화의 강의 파일이 있는지(4화와 5화는 빌드 전에는 없다). */
export const hasLesson = (ep) => fs.existsSync(path.join(ROOT, PILOT, `world-lesson-${ep}.json`));

const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const pause = (ms) => new Promise((res) => { setTimeout(res, ms); });
// 재생 사본(media/, git 밖)을 만들지 않은 검사 환경에서는 강의가 지정한 저장소 원본을 낸다.
// 4화부터의 강의 원천은 만드는 중일 수 있어 읽히는 것만 쓴다. 5화 방의 멤버 얼굴(F12 등)은 화면조각의 얼굴 원본이다.
const later = [];
for (const name of ['content-ep04.mjs', 'content-ep05.mjs', 'content-ep06.mjs', 'content-ep07.mjs', 'content-ep08.mjs']) {
  try { later.push(await import(`../../_src/${name}`)); } catch { /* 아직 없는 원천 */ }
}
const SEASON = path.join(ROOT, 'experiences/drama/s1');
const FACE_DIR = path.join(SEASON, '화면조각/얼굴');
const ORIGINALS = new Map([['taeo-still.webp', path.join(ROOT, PILOT, 'story/fixtures/taeo-still.webp')]]);
for (const { BACKDROP, STILLS, stillFile, stillSource, storySounds, PICTURES = [] } of [...later.reverse(), ep03, ep02]) {
  for (const [file, { source, from }] of storySounds()) {
    ORIGINALS.set(file, from ? path.join(ROOT, from) : path.join(SEASON, '소리', source));
  }
  for (const n of STILLS) ORIGINALS.set(stillFile(n), path.join(SEASON, '사진', stillSource(n)));
  ORIGINALS.set(BACKDROP.file, path.join(SEASON, '사진', stillSource(BACKDROP.from)));
  for (const [file, source] of PICTURES) ORIGINALS.set(file, path.join(ROOT, source));
}
if (fs.existsSync(FACE_DIR)) {
  for (const file of fs.readdirSync(FACE_DIR)) if (file.endsWith('.webp')) ORIGINALS.set(file, path.join(FACE_DIR, file));
}
// media/를 만들지 않은 검사 사본에서는 build-drama-pilot-assets.mjs에 쓰는 원본 글꼴을 읽는다.
const FONT_SOURCES = new Map([
  ['SUIT-Variable.woff2', 'SUIT/SUIT-Variable.woff2'],
  ['InterTight-Medium.woff2', 'InterTight/InterTight-Medium.ttf'],
  ['InterTight-Bold.woff2', 'InterTight/InterTight-Bold.ttf'],
  ['DMMono-Regular.woff2', 'DM_Mono/DMMono-Regular.ttf'],
  ['DMMono-Medium.woff2', 'DM_Mono/DMMono-Medium.ttf'],
]);
const original = (rel) => {
  const font = FONT_SOURCES.get(rel.slice(`${PILOT}media/`.length));
  if (font) return path.join(ROOT, 'docs/브랜드_폰트', font);
  return ORIGINALS.get(path.posix.basename(rel));
};
// 그리지 않는 구. 구는 보이기만 하고 일은 #orbBtn이 하므로, 구의 그림을 보지 않는 시험은 이것으로 가볍게 돈다.
const PLAIN_ORB = 'export const createOrbTheme = (x) => x;\nexport const createOrb = () => ({ setState() {}, setAudioLevel() {}, attachAudioSource: () => () => {} });\n';

let opened = null;
// 분리된 Windows 시험에서만 등록된 SSD에 새 프로필을 만든다. 캡처와 직접 실행은 원래 환경을 쓴다.
async function launchWithProfile(options) {
  if (process.platform !== 'win32' || process.env.NODE_TEST_CONTEXT !== 'child-v8') return chromium.launch(options);
  let withBrowserTemp;
  try { ({ withBrowserTemp } = require('../../../../../tests/lib/시험임시폴더.cjs')); }
  catch { return chromium.launch(options); } // 시험 보조 파일이 없는 사본도 원래대로 실행한다.
  let redirected = false;
  try {
    return await withBrowserTemp(env => {
      redirected = Boolean(env);
      return chromium.launch(env ? { ...options, env } : options);
    });
  } catch (error) {
    if (!redirected) throw error;
    // 임시 경로 문제로 설치된 브라우저를 건너뛰지 않도록 같은 선택을 원래 경로에서 다시 시도한다.
    return chromium.launch(options);
  }
}
// 깔린 Edge와 크롬, 받아 둔 Chromium 차례로 띄운다. 다른 자리의 브라우저는 SYNK_CHROMIUM=<실행 파일>로 준다.
// 리눅스에서는 크롬이 먼저다. GitHub 기계의 Edge는 제 AI 기능을 재느라 코어 넷 가운데 둘을 수십 초 가져가, 함께 도는 다른 화면 시험이 늦어진다(12-26).
const installed = process.platform === 'win32' ? [{ channel: 'msedge' }, { channel: 'chrome' }] : [{ channel: 'chrome' }, { channel: 'msedge' }];
async function launch() {
  let last = new Error('Playwright가 없다');
  for (const how of chromium ? [process.env.SYNK_CHROMIUM && { executablePath: process.env.SYNK_CHROMIUM }, ...installed, {}].filter(Boolean) : []) {
    try { return await launchWithProfile({ headless: true, ...how, args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }); } catch (error) { last = error; }
  }
  throw last;
}
// 여럿이 함께 불러도 하나만 띄운다
const browser = () => (opened ??= launch());
/** 브라우저를 실제로 띄워 본다. 뜨면 false이고 무대가 그것을 쓴다. 못 띄우는 자리(모듈만 있고 브라우저가 없는 시험 서버)에서는 시험을 건너뛸 까닭이다. */
export async function noBrowser() {
  try { await browser(); return false; } catch (error) { opened = null; return `띄울 브라우저가 없다: ${String(error?.message ?? error).split('\n')[0]}`; }
}
export async function closeBrowser() { const last = opened; opened = null; await (await last)?.close(); }

const bank = new Map();
async function speakingBank() { if (!bank.size) for (const line of dramaLines(await readEpisodes())) bank.set(line.id, line); return bank; }

/**
 * 재생기 틀 하나를 읽고 누르는 손. 앱 안에서 뜬 틀에도 그대로 쓴다(walk와 flaws에 이것을 넘기면 된다).
 * frame은 Playwright의 틀이다. 닫고 다시 여는 자리에서는 지금 틀을 돌려주는 함수를 준다.
 */
export function hands(frame) {
  const at = () => (typeof frame === 'function' ? frame() : frame);
  // 지금 화면: 누를 수 있는 단추 이름, 구의 일, 대화창, 지원서
  const look = () => at().evaluate(() => {
    const on = (el) => !!el && el.getClientRects().length > 0 && !el.disabled && !el.closest('[inert]');
    const box = document.querySelector('dialog[open]') ?? document, apply = document.querySelector('.apply-sheet section');
    const mic = document.querySelector('#mic'), orb = document.querySelector('#orbBtn');
    return { gos: [...box.querySelectorAll('[data-go]')].filter(on).map((el) => el.dataset.go), dialog: box !== document,
      orb: box === document && mic && !mic.hidden && on(orb) ? document.querySelector('#mstate').textContent : null,
      apply: apply ? { state: apply.dataset.state, can: [...apply.querySelectorAll('[data-act]')].filter((el) => on(el) && el.getAttribute('aria-disabled') !== 'true').map((el) => `${el.dataset.act}${el.dataset.arg ? `:${el.dataset.arg}` : ''}`) } : null,
      tag: document.querySelector('#epTag').dataset.tag ?? document.querySelector('#epTag').textContent, title: document.querySelector('#panel h2')?.textContent ?? '', view: document.querySelector('.story-layer')?.dataset.view ?? null,
      wrap: !!document.querySelector('.today'), subs: document.querySelector('#subs').textContent,
      // 휴대폰의 방과 표지: 단추와 자막이 같아도 방(1:1 문자)이나 표지(해 보는 30초)가 바뀌면 다른 화면이다
      room: document.querySelector('.glass .room b')?.textContent ?? null, slate: document.querySelector('#slate:not([hidden])')?.textContent ?? null };
  });
  const click = (go) => at().locator(`[data-go="${go}"]:visible`).first().click({ timeout: 8000 });
  const act = (name, arg = null) => at().locator(`.apply-sheet [data-act="${name}"]${arg ? `[data-arg="${arg}"]` : ''}`).click({ timeout: 8000 });
  // 말하기 한 번: 구를 눌러 녹음을 열고, 너무 짧지 않게 말한 뒤 다시 누른다.
  async function speak(ms = 800) {
    await at().locator('#orbBtn').click({ timeout: 8000 });
    await at().waitForFunction(() => document.body.classList.contains('is-recording'), null, { timeout: 8000 });
    await pause(ms);
    await at().locator('#orbBtn').click({ timeout: 8000 });
  }
  async function waitFor(test, { limit = 20000, what = '기다린 화면' } = {}) {
    const end = Date.now() + limit;
    for (;;) {
      const now = await look();
      if (test(now)) return now;
      if (Date.now() > end) throw new Error(`${what}이 ${limit / 1000}초 안에 오지 않았다: ${JSON.stringify(now)}`);
      await pause(60);
    }
  }
  return { frame, look, click, act, speak, waitFor };
}

/**
 * 무대를 연다.
 * ep 's1e02'(기본) | 's1e03' | 's1e04' | 's1e05' | 's1e06' | 's1e07' · lesson 강의 파일 대신 낼 강의(시험용 강의, qa/sample-lessons.mjs) · size [너비, 높이] · lang 화면 언어 · motion 움직임을 보일지(기본은 줄인다) · host createFakeHost에 줄 값, null이면 이야기 통로가 없다
 * speaking false면 말하기 통로가 없다. { hear(줄 이름, 몇 번째) → 받아 적은 글, status: {…덮을 값}, limit: 오늘 받아 적을 수 있는 횟수 } · mic false면 마이크를 거절한다
 * atlas false면 학습 기록 문이 없다. { seen: [줄 이름…] } 전에 본 줄 · sound 'all'(강의 그대로) | 'none'(주소를 모두 비운다) | 'broken'(주소는 있는데 받지 못한다)
 * patch(강의 파일)로 강의를 고쳐 낸다 · miss { 주소의 끝: 몇 번 } 처음 몇 번은 못 받게 한다 · orb false면 구를 그리지 않는다
 */
export async function openStage({ ep = 's1e02', lesson: given = null, size = [390, 844], lang = 'ko', home = lang, motion = false, host = {}, speaking = {}, mic = true, atlas = {}, sound = 'all', patch = null, miss = {}, orb = true, touch = size[0] < 700, scale = 1 } = {}) {
  const context = await (await browser()).newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: scale, hasTouch: touch, locale: { ko: 'ko-KR', en: 'en-US', mn: 'mn-MN' }[home], permissions: ['microphone'], reducedMotion: motion ? 'no-preference' : 'reduce' });
  const page = await context.newPage();
  const errors = [], missing = [], outside = [], asked = [], takes = [], lines = await speakingBank();
  page.on('pageerror', (error) => errors.push(`던짐 ${String(error).slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/u.test(m.text())) errors.push(`콘솔 ${m.text().slice(0, 300)}`); });

  page.on('request', (r) => { const url = r.url(); if (!/^(?:https:\/\/drama\.test\/|data:|blob:|about:)/u.test(url)) outside.push(url); });

  const heard = new Map(), left = { ...miss }, remaining = () => Math.max(0, (speaking.limit ?? 30) - takes.length);
  const version = (given ?? lessonFile(ep)).linesVersion;
  await page.exposeFunction('__status', () => ({ ok: true, dramaEnabled: true, dramaLimit: 30, dramaRemaining: remaining(), linesVersion: '279c34ccdf821cb8', linesVersions: ['279c34ccdf821cb8', version], ...speaking.status }));
  await page.exposeFunction('__take', (body) => {
    if (!remaining()) return { ok: true, status: 'limit' };
    const line = lines.get(body.line_id), n = heard.get(body.line_id) ?? 0;
    heard.set(body.line_id, n + 1);
    if (!line) return { ok: true, status: 'unavailable' };
    const transcript = speaking.hear?.(body.line_id, n, line.line) ?? line.line, seconds = Math.max(body.seconds, [...transcript].length * .12);
    const result = judgeLine(line.spec, { transcript, seconds, speechSeconds: transcript ? seconds : 0, language: '' }), gated = result.status !== 'ok';
    takes.push({ line: body.line_id, transcript, verdict: result.verdict, note: result.note?.kind ?? null, version: body.lines_version, seconds: body.seconds, keys: Object.keys(body) });
    return { ok: true, accountId: 'synthetic', status: 'ok', take: { lineId: line.id, lineKind: line.kind, status: result.status, verdict: result.verdict, note: result.note, sure: result.sure, heard: transcript,
      next: nextTake({ result, attempt: body.take.judged + (gated ? 0 : 1), unheard: gated ? body.take.unheard + 1 : 0 }) } };
  });
  await page.route('https://drama.test/**', (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    if (rel === 'parent.html') return route.fulfill({ status: 200, headers: { 'content-type': TYPES['.html'] }, body: '<!doctype html><html><body style="margin:0;background:#000"></body></html>' });
    asked.push(rel);
    if (!orb && rel === `${PILOT}orbloom.mjs`) return route.fulfill({ status: 200, headers: { 'content-type': TYPES['.mjs'] }, body: PLAIN_ORB });
    const media = rel.startsWith(`${PILOT}media/`);
    const gone = Object.keys(left).find((end) => rel.endsWith(end) && left[end] > 0);
    if (gone) { left[gone] -= 1; return route.fulfill({ status: 503, body: '' }); }
    if (media && sound === 'broken' && rel.endsWith('.mp3')) return route.fulfill({ status: 404, body: '' });
    const lessonAt = `${PILOT}world-lesson-${ep}.json`;
    const file = rel === lessonAt && given ? lessonAt : [path.resolve(ROOT, rel), ...(media ? [path.resolve(SHARED, rel), original(rel)] : [])].find((p) => p && fs.existsSync(p) && fs.statSync(p).isFile());
    if (!file) { missing.push(rel); return route.fulfill({ status: 404, body: '' }); }
    let body = rel === lessonAt && given ? Buffer.from(JSON.stringify(given)) : fs.readFileSync(file);
    if (rel === `${PILOT}index.html`) body = Buffer.from(body.toString('utf8').replace('<html lang="ko">', '<html lang="ko" data-drama="world">'));
    if (rel === lessonAt && (patch || sound === 'none')) {
      let lesson = JSON.parse(body.toString('utf8'));
      if (sound === 'none') lesson = JSON.parse(JSON.stringify(lesson, (key, v) => (key === 'audio' || key === 'modelAudio' ? null : v)));
      body = Buffer.from(JSON.stringify(patch?.(lesson) ?? lesson));
    }
    return route.fulfill({ status: 200, headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes' }, body });
  });
  // 틀 안에서 보인 글을 모은다: 지나간 자막과 말풍선까지 시험이 본다.
  await page.addInitScript(({ deny }) => {
    if (window === window.top) return;
    if (deny) navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
    const seen = window.__seen = {};
    const look = () => {
      for (const at of ['#subs .ko', '#subs .told', '#subs .mean', '#subs .who', '.bubble .ko', '.unread b', '.paper .ko', '.fridge .ko', '.fridge .pen', '#subs[data-call] .who', '#subs[data-far] .who', '.turn.self .cardline', '.form-line', '.cardline', '.heard-now .ko', '#panel .lead', '#panel h2', '#panel .mean', '#slate .t', '#epTag', '.said',
        '.glass.call .caller', '.glass.room .room b', '.glass.room .count', '.says .sys', '.notice-card .title', '.notice-card .ko', '.doc-card .title', '.say.member .name b', '.say.mine .ko', '.say.theirs .ko', '.says .day', '.choice .name', '.lookup.told', '.one-more .k b', '.sline.struck .ko', '.sline.revised .ko', '#subs .thought', '#subs .goal']) for (const el of document.querySelectorAll(at)) {
        // 회차 표는 보이는 글이 화면 말이라, 시험이 견주는 영문 꼬리표(data-tag)를 모은다
        const text = (at === '#epTag' ? el.dataset.tag ?? el.textContent : el.textContent).trim().replace(/\s+/gu, ' ');
        if (text && (seen[at] ||= []).at(-1) !== text) seen[at].push(text);
      }
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
  }, { deny: !mic });

  await page.goto('https://drama.test/parent.html');
  await page.evaluate(async ({ ep, host, speaking, atlas }) => {
    if (host) {
      const { createFakeHost } = await import('/experiences/drama/pilot/story/fake-host.mjs');
      window.fake = createFakeHost({ ep, ...host, onRoad: () => { document.querySelector('iframe')?.remove(); window.roads = (window.roads ?? 0) + 1; } });
      window.SYNKStoryHost = window.fake.host;
    }
    if (speaking) window.SYNKDramaHost = Object.freeze({ status: () => window.__status(), take: (body) => window.__take(body) });
    window.records = [];
    if (atlas) {
      const met = new Set(atlas.seen ?? []);
      let n = 0;
      window.SYNKAtlasGame = { open: async () => ({
        startSet: (x) => window.records.push({ set: x.length }),
        present: (x) => { met.add(x.familyKey); n += 1; window.records.push({ shown: x.familyKey, id: `p${n}`, difficulty: x.difficulty, skill: x.skillId }); return `p${n}`; },
        help: (id, kind) => { window.records.push({ help: kind, id }); return true; },
        answer: (id, result) => { window.records.push({ answer: id, ...result }); return { eventId: `${id}-${window.records.length}` }; },
        exclude: () => true, exposure: ({ familyKey }) => ({ seen: met.has(familyKey) }),
        summary: () => ({ storage: { available: true, base: true, waiting: false, generation: 1, guest: true } }), onRetired() {},
      }) };
    }
  }, { ep, host, speaking: !!speaking, atlas });

  const { look, click, act, speak, waitFor } = hands(() => stage.frame);
  const stage = {
    page, context, errors, missing, outside, asked, takes, size, look, click, act, speak, waitFor,
    frame: null,
    // 틀을 연다. 닫았다가 다시 부르면 같은 통로(저장된 자리)로 이어 연다.
    async enter(query = `ep=${ep}`) {
      await page.evaluate(({ query, lang, title }) => {
        document.querySelector('iframe')?.remove();
        const el = Object.assign(document.createElement('iframe'), { allow: 'autoplay; microphone', src: `/experiences/drama/pilot/index.html?${query}&lang=${lang}`, title });
        el.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
        document.body.append(el);
        return new Promise((res) => { el.addEventListener('load', () => res(), { once: true }); });
      }, { query, lang, title: `${Number(ep.at(-1))}화` });
      stage.frame = page.frames().find((x) => x !== page.mainFrame() && x.url().includes('index.html'));
      return stage;
    },
    leave: () => page.evaluate(() => document.querySelector('iframe')?.remove()),
    fake: () => page.evaluate(() => ({ calls: window.fake?.calls ?? [], state: window.fake?.state ?? null, roads: window.roads ?? 0 })),
    records: () => page.evaluate(() => window.records),
    seen: () => stage.frame.evaluate(() => window.__seen),
    close: () => context.close(),
  };
  return stage;
}

// 한 화면에서 할 일의 차례. 앞의 것이 있으면 그것부터 누른다.
const ORDER = ['dialog-yes', 'dialog-ok', 'finish', 'start', 'resume', 'go-on', 'again-start', 'pick-now', 'next', 'send', 'again-play', 'record-again'];
/**
 * 멈출 때(until)까지 학생처럼 누르며 간다. 바뀐 화면마다 each(지금 화면)를 부르고, each가 'stop'을 내면 멈춘다.
 * picks: 먼저 누를 이름들(예: ['pick-later', 'interp', 'skip']). call과 team은 지원서에 적을 값이다.
 */
export async function walk(stage, { until = (now) => now.wrap, picks = [], call = '누나', team = null, each = null, limit = 240000 } = {}) {
  const end = Date.now() + limit, path_ = [];
  let last = '', idle = 0;
  for (;;) {
    const now = await stage.look();
    const key = JSON.stringify([now.gos, now.orb, now.apply, now.title, now.view, now.tag, now.subs, now.room, now.slate]);
    if (key !== last && each && (await each(now)) === 'stop') return path_;
    last = key;
    if (until(now)) return path_;
    if (Date.now() > end) throw new Error(`여기서 멈췄다: ${JSON.stringify(now)} 지나온 길 ${path_.slice(-12).join(' > ')}`);
    const go = [...picks, ...ORDER].find((name) => now.gos.includes(name));
    try {
      if (now.apply) {
        const want = [`부르는말:${call}`, ...(team ? [`팀:${team}`] : [])];
        const step = now.apply.state === '낸' ? '다음' : want.find((x) => !path_.includes(x) && now.apply.can.includes(x)) ?? '내기';
        if (now.apply.can.includes(step)) { await stage.act(...step.split(':')); path_.push(step); idle = 0; }
        await pause(step === '다음' ? 450 : 80);             // 답이 온 바로 뒤의 누름은 조각이 두 번 누른 것으로 본다
        continue;
      }
      if (go && !(now.orb && go === 'next')) { await stage.click(go); path_.push(go); idle = 0; } else if (now.orb && !now.dialog && !/^Speaking/u.test(now.orb)) { await stage.speak(); path_.push('말하기'); idle = 0; } else idle += 1;
    } catch (error) {
      // 누르려는 사이에 화면이 저절로 넘어갔으면(지문, 대사 끝) 지금 화면을 다시 본다.
      if ((await stage.look().catch(() => null)) === null) throw error;
      const after = await stage.look();
      if (JSON.stringify(after.gos) === JSON.stringify(now.gos) && after.subs === now.subs) throw error;
    }
    await pause(idle ? 90 : 60);
  }
}

/** 지금 화면의 흠: 가로 넘침, 잘린 글, 화면 밖으로 나간 글과 단추, 깨진 그림, 겹친 자막과 알림, 어둠에 묻힌 마지막 말, 단추에 가린 쪽지와 냉장고 판, 같은 이름의 단추. 흠이 없으면 빈 목록이다. */
export const flaws = (stage) => stage.frame.evaluate(async () => {
  // 판이 바뀐 바로 뒤에는 높이를 재고 미는 일이 한 장면 늦게 온다. 붐비는 기계에서는 그 장면이 1초 가까이 밀리기도 하므로, 실제로 그려진 뒤에 잰다.
  // 5초는 그림이 아예 오지 않는 창에서 멈춰 있지 않으려는 대비다(전에는 250ms라 그려지기 전의 자리를 재고 깨졌다, 12-24)
  await Promise.race([new Promise((res) => { requestAnimationFrame(() => requestAnimationFrame(res)); }), new Promise((res) => { setTimeout(res, 5000); })]);
  const out = [], app = document.querySelector('#app').getBoundingClientRect(), root = document.scrollingElement;
  if (root.scrollWidth > root.clientWidth + 1) out.push(`가로 넘침 ${root.scrollWidth}/${root.clientWidth}`);
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  // 밀어서 볼 수 있는 상자 안의 글은 아래로 나가 있어도 흠이 아니다.
  const scrolls = (el) => { for (let x = el.parentElement; x && x.id !== 'app'; x = x.parentElement) if (/auto|scroll/u.test(getComputedStyle(x).overflowY)) return true; return false; };
  const says = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  for (const el of document.querySelectorAll('#app *, dialog[open] *')) {
    if (!shown(el) || el.closest('[hidden], .grain, svg, .pin')) continue;
    const name = `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} 「${el.textContent.trim().slice(0, 24)}」`;
    if (el.tagName === 'IMG' && el.getAttribute('src') && el.complete && !el.naturalWidth) out.push(`깨진 그림 ${el.getAttribute('src')}`);
    if (!says(el) && el.tagName !== 'BUTTON') continue;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (r.left < app.left - 1 || r.right > app.right + 1) out.push(`옆으로 나감 ${name} ${Math.round(r.left)}~${Math.round(r.right)}`);
    if (!scrolls(el) && (r.bottom > app.bottom + 1 || r.top < app.top - 1)) out.push(`위아래로 나감 ${name} ${Math.round(r.top)}~${Math.round(r.bottom)}`);
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible' && cs.display !== 'inline') out.push(`잘린 글 ${name}`);
  }
  const top = document.querySelector('.top').getBoundingClientRect(), dock = document.querySelector('.dock').getBoundingClientRect();
  const ko = document.querySelector('#subs .ko, #subs .told');
  if (ko && shown(ko) && getComputedStyle(document.querySelector('#subs')).opacity !== '0' && !document.querySelector('#app').classList.contains('crowded')) {
    const r = ko.parentElement.getBoundingClientRect(), k = ko.getBoundingClientRect();
    if (dock.height > 1 && r.bottom > dock.top + 1) out.push('자막이 판에 가렸다');
    if (k.top < top.bottom) out.push('자막이 위 띠에 닿았다');
    if (ko.matches('.ko') && !ko.matches('.thought') && Math.round(k.height / parseFloat(getComputedStyle(ko).lineHeight)) > 2) out.push(`자막이 세 줄이다 「${ko.textContent}」`);
  }
  if (dock.top < top.bottom - 1 && dock.height > 1) out.push('판이 위 띠를 덮었다');
  const win = document.querySelector('.story .win');                    // 2화에서만 본다: 1화의 알림은 늘 같은 높이에 뜬다
  if (win && shown(win)) {
    const w = win.getBoundingClientRect(), range = document.createRange();
    const rows = (el) => { range.selectNodeContents(el); return [...range.getClientRects()]; };
    const under = [...document.querySelectorAll('#panel *')].find((el) => says(el) && shown(el) && rows(el).some((r) => r.bottom > w.top + 1 && r.top < w.bottom - 1 && r.right > w.left && r.left < w.right));
    if (under) out.push(`「좋아요」가 글을 덮었다 「${under.textContent.trim().slice(0, 24)}」`);
  }
  const last = [...document.querySelectorAll('.story-layer[data-view="phone"] .bubble')].at(-1);
  // 어둠의 길이(--fade)는 화면 높이에 따라 다르다. 넉넉한 화면 114px에서 90px, 짧은 화면의 방 38px에서 30px 위까지가 읽히는 자리다
  const dark = last ? Math.min(90, parseFloat(getComputedStyle(last.closest('.story-layer')).getPropertyValue('--fade')) * .79 || 90) : 90;
  if (last && dock.height > 1 && shown(last) && last.getBoundingClientRect().bottom > dock.top - dark) out.push('휴대폰의 마지막 말이 단추 쪽 어둠에 묻혔다');
  const note = document.querySelector('.paper.postit');
  if (note && dock.height > 1 && shown(note) && note.getBoundingClientRect().bottom > dock.top) out.push('방문 쪽지가 단추에 가렸다');
  // 냉장고 판은 안에서 밀린다. 가장 나중에 붙은 쪽지는 밀지 않아도 다 보여야 한다.
  const door = document.querySelector('.fridge'), newest = [...document.querySelectorAll('.fridge .note')].at(-1);
  if (door && newest && dock.height > 1 && shown(newest)) {
    const d = door.getBoundingClientRect(), n = newest.getBoundingClientRect();
    if (d.bottom > dock.top + 1) out.push('냉장고 판이 단추에 가렸다');
    if (n.bottom > d.bottom + 1 || (n.top < d.top - 1 && n.height < d.height)) out.push('새로 붙은 쪽지가 냉장고 판 밖에 있다');
  }
  const gos = [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('[data-go]')].filter(shown).map((el) => el.dataset.go);
  for (const go of new Set(gos)) if (gos.filter((x) => x === go).length > 1) out.push(`같은 이름의 단추 ${go}`);
  return out;
});
