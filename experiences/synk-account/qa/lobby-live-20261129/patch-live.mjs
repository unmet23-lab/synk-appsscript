#!/usr/bin/env node
// 노랑 로비(내 홈 카드 한 벌 · 웹 입구 출입증 · SYNK ID 양식 겉 · 영어 판)의 공개 후보를 짓는다(2026-11-29).
// 공개본의 account/dist/platform.js · client.js · id/dist/app.js는 master 빌드와 구성이 달라 통째로 덮지 않는다(현장 노트 배포_공개
// 「공개본 account/dist/platform.js를 master 빌드로 덮으면」). 이 작업이 바꾼 조각만 공개본에 얹는다.
//   node patch-live.mjs <공개본 폴더(account/ · id/ 가 든 곳)> <후보 폴더> [바탕 커밋=4fca907615]
// 얹는 것
//   platform.js : 새 모듈 둘(english-overlay · platform-lobby)을 따로 묶은 덩어리 + 내 홈 그리기 구역(이 가지의 새 빌드에서 그대로 뜸) + 한 줄짜리 넷
//   client.js   : 영어 판 덩어리(플랫폼 연결 화면에서만)      id/dist/app.js : 영어 판 + 양식 옆의 구
//   platform.css · id.css : 이 가지가 끝에 더한 줄만 공개본 끝에      HTML 셋 : 로고, 입구의 data-lobby
// 단언: 얹는 자리마다 공개본에서 한 번만 맞고, 새 빌드가 쓰는 이름이 공개본에서도 같은 이름이고(같은 함수 여섯을 글자까지 대조),
//       되돌리면 공개본과 바이트까지 같고, 묶음이 문법상 읽힌다.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const [live, out, base = '4fca907615'] = process.argv.slice(2);
if (!out) { console.error('쓰기: node patch-live.mjs <공개본 폴더> <후보 폴더> [바탕 커밋]'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url)), account = path.resolve(here, '../..'), repo = path.resolve(account, '../..');
const lf = text => text.replace(/\r\n/g, '\n');
const read = file => lf(fs.readFileSync(file, 'utf8')), pub = rel => read(path.join(live, rel)), mine = rel => read(path.join(account, rel));
const old = rel => lf(execFileSync('git', ['-C', repo, 'show', `${base}:experiences/synk-account/${rel}`], { encoding: 'utf8', maxBuffer: 1 << 28 }));
const once = (text, needle, what) => { assert.equal(text.split(needle).length, 2, `한 번만 맞아야: ${what || needle.slice(0, 70)}`); return text.indexOf(needle); };
const cut = (text, from, to) => { const i = once(text, from), j = text.indexOf(to, i + from.length); assert.ok(j > i, `끝을 못 찾음: ${to}`); return text.slice(i, j); };
const write = (rel, content) => { const target = path.join(out, rel); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, content); console.log(rel, typeof content === 'string' ? content.length : content.byteLength); };
const esbuild = createRequire(path.join(account, 'package.json'))('esbuild');
const bundle = (code, globalName) => esbuild.buildSync({ stdin: { contents: code, resolveDir: path.join(account, 'src'), sourcefile: 'lobby-live-entry.mjs' }, bundle: true, write: false, platform: 'browser', format: 'iife', globalName, target: ['es2022'], charset: 'utf8', minifyWhitespace: true }).outputFiles[0].text.trim();

// ── platform.js ──
{
  const rel = 'account/dist/platform.js', before = pub(rel), N = mine('dist/platform.js');
  // 새 빌드와 공개본이 같은 이름을 쓰는지: 내 홈 구역이 부르는 함수들을 글자까지 견준다
  for (const [from, to] of [['function openAction(', 'function recentRow('], ['function recentRow(', 'function recentSection('], ['function whoLine(', 'var deckFront='], ['function accountPanel(', 'function showBrowserAccount('], ['function companySpacesSection(', 'var insightIdentity='], ['function card(', 'function filters(']]) {
    assert.ok(before.includes(cut(N, from, to)), `공개본과 이름이 다른 자리: ${from}`);
  }
  const NAME = 'SYNK_ACCOUNT_LOBBY_20261129';
  for (const name of [NAME, 'accountLanguage', 'startEnglishOverlay', 'mountLanguageLinks', 'mountPlatformLobby', 'ENGLISH', 'deckFront', 'deckDealt', 'DECK_ART', 'DECK_TILE', 'deckCard', 'deckApp', 'deckSolio', 'deckLayout', 'navJelly', 'navJellyAt'])
    assert.ok(!new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(before), `공개본에 이미 있는 이름: ${name}`);
  const modules = bundle("export { accountLanguage, startEnglishOverlay, mountLanguageLinks } from './english-overlay.mjs';\nexport { mountPlatformLobby } from './platform-lobby.mjs';\n", NAME);
  assert.ok(modules.startsWith(`var ${NAME}=`) && modules.endsWith('})();'));
  const head = `${modules}var{accountLanguage,startEnglishOverlay,mountLanguageLinks,mountPlatformLobby}=${NAME};`;
  const english = cut(N, 'var ENGLISH=accountLanguage()==="en";', 'var esc');
  assert.equal(english, 'var ENGLISH=accountLanguage()==="en";if(ENGLISH)startEnglishOverlay();');
  const deck = cut(N, 'var deckFront=null;', 'function worldPhonePage(');
  const homeOld = cut(before, 'function homePage(', 'function worldPhonePage(');
  const hook = 'document.body.classList.toggle("is-home",page==="home");navJelly();';
  once(N, hook);
  const mount = cut(N, 'mountPlatformLobby({root:$("portal-entry")', 'render();');
  assert.ok(mount.endsWith(');') && mount.includes('mountLanguageLinks([') && !mount.includes('render()'), '입구 뒤에 붙는 두 문장');
  const steps = [];
  const put = (anchor, add, where) => { steps.push(where === 'replace' ? [anchor, add] : where === 'after' ? [anchor, anchor + add] : [anchor, add + anchor]); };
  put('root=$("page-content");', head + english, 'after');
  put(homeOld, deck, 'replace');
  put('else node.removeAttribute("aria-current")});', hook, 'after');
  const click = /const control=event\.target\.closest\("\[data-action\]"\);if\(!control\)return;const\{action,id(?::(\w+))?\}=control\.dataset;/.exec(before);
  assert.ok(click, '누름 처리 자리를 못 찾음');
  put(click[0], `if(action==="deck-front"){if(control.closest(".deck-card")?.hasAttribute("data-front"))return;deckFront=${click[1] || 'id'};deckLayout(true);return}`, 'after');
  // 입구를 세우는 문장 바로 뒤(문장의 끝은 새 빌드와 같은 글자인지 본다)
  const hostN = cut(N, 'portalHost=mountWebPortalHost(', mount), hostStart = once(before, 'portalHost=mountWebPortalHost(');
  assert.equal(before.slice(hostStart, hostStart + hostN.length), hostN, '입구를 세우는 문장이 공개본과 다름');
  put(hostN, mount, 'after');
  // 홈 고정 알림의 옛 이름 「선반」(검수 account-lobby-20261129 A3)
  put('"홈에 고정했어요. 내 홈 선반에 나와요.":had', '"홈에 고정했어요. 내 홈 카드에 나와요.":had', 'replace');
  put('<p>고정하면 내 홈 선반에 나와요.', '<p>고정하면 내 홈 카드에 나와요.', 'replace');
  let text = before;
  for (const [a, b] of steps) { once(text, a); text = text.replace(a, () => b); }
  let back = text;
  for (const [a, b] of [...steps].reverse()) { once(back, b); back = back.replace(b, () => a); }
  assert.equal(back, before, '되돌리면 공개본과 같아야');
  new Function(text);
  assert.ok(!/SYNK 앱과 솔리오,<br>/.test(text) && text.includes('<b data-deck-current></b>'));
  write(rel, text);
}
// ── client.js · id/dist/app.js: 끝에 덩어리 하나 ──
for (const [rel, code] of [
  ['account/dist/client.js', "import { accountLanguage, startEnglishOverlay } from './english-overlay.mjs';\nif (typeof location !== 'undefined' && (new URLSearchParams(location.search).get('product') || 'platform') === 'platform' && accountLanguage() === 'en') startEnglishOverlay();\n"],
  ['id/dist/app.js', "import { accountLanguage, startEnglishOverlay } from './english-overlay.mjs';\nimport { mountLobbyOrb } from './platform-lobby.mjs';\nif (accountLanguage() === 'en') startEnglishOverlay();\nif (typeof document !== 'undefined' && document.body) mountLobbyOrb(document.body);\n"],
]) {
  const before = pub(rel), tail = '})();\n'; assert.ok(before.endsWith(tail), rel);
  assert.ok(!before.includes('synk.account.lang'), `${rel}: 이미 얹혀 있음`);
  const add = bundle(code); assert.ok(add.startsWith('(()=>{') && add.endsWith('})();'));
  const text = before.slice(0, -tail.length) + add + tail;
  assert.equal(text.replace(add, ''), before); new Function(text.replace(/^\/\/.*\n/, ''));
  write(rel, text);
}
// ── CSS: 이 가지가 끝에 더한 줄만 ──
for (const [to, rel] of [['account/platform.css', 'platform.css'], ['id/id.css', 'id.css']]) {
  const was = old(rel).trimEnd(), now = mine(rel); assert.ok(now.startsWith(was), `${rel}: 끝에만 더했어야`);
  const before = pub(to); assert.ok(!before.includes('lobby-drop'), `${to}: 이미 얹혀 있음`);
  write(to, before.trimEnd() + now.slice(was.length));
}
// ── HTML: 로고(싱ㅋ → 영문 synk), 입구의 data-lobby ──
const logo = /<svg class="wordmark" viewBox="-8 26 169 82"[^>]*>(.*?)<\/svg>/s.exec(mine('platform.html'))[1];
for (const rel of ['account/platform.html', 'id/index.html', 'account/client.html']) {
  let text = pub(rel); const mark = /(<svg class="wordmark") viewBox="0 0 560 328"([^>]*)>.*?<\/svg>/s;
  assert.equal(text.split('<svg class="wordmark"').length, 2, `${rel}: 로고 한 곳`); assert.ok(mark.test(text), `${rel}: 옛 로고`);
  text = text.replace(mark, (_, a, b) => `${a} viewBox="-8 26 169 82"${b.replace('aria-label="싱ㅋ"', 'aria-label="SYNK"')}>${logo}</svg>`);
  if (rel === 'account/platform.html') { const entry = '<div id="portal-entry" data-portal-active="true">'; once(text, entry); text = text.replace(entry, '<div id="portal-entry" data-portal-active="true" data-lobby="yellow">'); }
  write(rel, text);
}
for (const file of ['home-solio.webp', 'home-path.webp', 'NotoSerifDisplay-Light-latin.woff2']) write(`account/assets/${file}`, fs.readFileSync(path.join(account, 'assets', file)));
console.log('후보를 지었습니다:', path.resolve(out));
