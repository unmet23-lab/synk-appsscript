// node --test experiences/synk-reserve/app.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const C = require('./src/copy.js');
const A = require('./src/app.js');
const T4 = require('../lab-topik4/src/copy.js');

const FORM_PAGE_OPTIONS = {
  // 홈페이지 문의 구글 폼(2026-10-23 현행 분류)의 최종 선택지 글. experiences/lab-topik4/app.test.js · ub-korea/app.test.js와 같은 목록.
  type: ['LAB · 한국어 교육', 'SHIFT · 학교·기업·기관 AI 강의', 'SHIFT · AI 강사·진로 강사 에이전시', 'SHIFT · AI 업무 자동화', 'PATH · 유학·취업 연계', 'PULSE · 제작 협업·작품 이용·광고', '출시 소식 문의'],
  consent: ['위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'],
};

test('폼 고정 값은 구글 폼 선택지 글과 같고, 질문 번호는 같은 폼을 쓰는 쪽과 같다', () => {
  assert.ok(FORM_PAGE_OPTIONS.type.includes(C.FORM.typeValue));
  assert.ok(FORM_PAGE_OPTIONS.consent.includes(C.FORM.consentValue));
  // 화면 동의 글은 이 쪽의 목적(출시 안내)을 밝히고, 기록은 폼의 고정 선택지 글이다.
  assert.match(C.ko.consent, /출시 안내를 위한 개인정보 수집·이용에 동의합니다/);
  assert.ok(!/문의 답변/.test(C.ko.consent));
  for (const k of ['action', 'email', 'type', 'body', 'consent', 'consentValue']) assert.equal(C.FORM[k], T4.FORM[k], k);
});

test('첫 화면(12-07 두 칸 판): SYNK WORLD · 몽글 앱 두 칸이 폼으로 가며 그 앱을 고르고, 그림 · 영상 파일이 있다', () => {
  const html = fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, 'src/reserve.css'), 'utf8');
  const og = fs.readFileSync(path.join(__dirname, 'src/og.html'), 'utf8');
  // 두 칸: SYNK WORLD가 먼저(12-07 유호님 「한쪽은 SYNK WORLD 한쪾은 몽글 앱」). 칸 이름 링크가 폼으로 가며 그 앱을 고른다.
  // 솔리오 안내 칸(같은 날 유호님 생각)은 맨 앞에 숨은 채로 있고 스크립트가 켠다 — 스크립트가 없으면 두 칸 판 그대로다.
  // 첫 화면 칸과 폼 사이에는 두 앱 띠(12-07)만 있다.
  assert.match(html, /<div class="tri">\s*<article class="pn pn-s" id="guide" aria-labelledby="s-t" hidden>[\s\S]*?<\/article>\s*<article class="pn pn-w"[\s\S]*data-pick="world"[\s\S]*<article class="pn pn-m"[\s\S]*data-pick="mongle"[\s\S]*<\/article>\s*<\/div>\s*<!--[\s\S]*?-->\s*<section class="bd bd-w" id="world-in"[\s\S]*?<\/section>\s*<section class="bd bd-m" id="mongle-in"[\s\S]*?<\/section>\s*<section class="rs-sign" id="signup"/);
  assert.equal((html.match(/<a href="#signup" data-pick="(world|mongle)">/g) || []).length, 2);
  // 칸마다 누구를 위한 앱인지, 짧은 설명, 출시 때. 스크립트 전에도 한국어 글이 그대로 보인다.
  for (const k of ['worldKicker', 'worldSay', 'worldWhen', 'mongleKicker', 'mongleSay', 'mongleWhen']) assert.ok(html.includes(`data-t="${k}">${C.ko[k]}<`), k);
  // 화면이 부르는 글 키는 세 언어에 다 있다.
  // 키는 data-t-attr처럼 따옴표 안을 다 잡는다(h1처럼 숫자가 든 키도 빠뜨리지 않게, 검수 reserve-solio-screen 카본 A2).
  const keys = new Set([...html.matchAll(/data-t="([^"]+)"/g)].map(m => m[1]));
  for (const m of html.matchAll(/data-t-attr="([^"]+)"/g)) for (const pair of m[1].split(',')) keys.add(pair.split(':')[1]);
  for (const l of C.LANGS) for (const k of keys) assert.ok(C[l][k], `${l}.${k}`);
  // 앱 고르기: 위 두 칸과 같은 순서 + 둘 다. 값은 PICKS와 같다.
  const picks = [...html.matchAll(/<input type="radio" name="app" value="([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(picks, ['world', 'mongle', 'both']);
  assert.deepEqual(Object.keys(C.PICKS).sort(), [...picks].sort());
  // 아직 사실이 아닌 약속은 적지 않는다: 몽글 앱에 「1년이면 4급」 같은 기간 약속은 없다(12-07 결정). 출시 시기는 칸의 한 줄에만 적는다:
  // 몽글은 2027년 2월 출시(12-07 유호님 「27년 2월」, 앱 전략 세션이 결정에 적음), WORLD는 2027년 2월 정식 출시(결정 11-21 · 12-04).
  for (const l of C.LANGS) {
    for (const k of ['mongleSay', 'doneMongle', 'doneBoth', 'signLead']) assert.ok(!/20\d\d|365|1년|one year|a year|нэг жил/i.test(C[l][k]), `${l}.${k}: ${C[l][k]}`);
    assert.ok(!/365|1년|one year|a year|нэг жил/i.test(C[l].mongleWhen), `${l}.mongleWhen: ${C[l].mongleWhen}`);
  }
  assert.equal(C.ko.mongleWhen, '2027년 2월 출시');
  assert.equal(C.ko.worldWhen, '2027년 2월 정식 출시');
  assert.match(C.ko.doneWorld, /2027년 2월/);
  // 그림 · 영상: index.html이 부르는 img/ 파일이 모두 있고, 크기 속성이 그림 크기와 같다.
  const webpSize = f => {
    const b = fs.readFileSync(f), k = b.toString('ascii', 12, 16);
    assert.equal(b.toString('ascii', 0, 4) + b.toString('ascii', 8, 12), 'RIFFWEBP', `${path.basename(f)}는 webp`);
    if (k === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (k === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
    throw new Error(`${path.basename(f)}: 모르는 webp 머리 ${k}`);
  };
  const sizes = {
    'world-drama.webp': [1296, 1728], 'mg-street.webp': [1024, 1536], 'mg-ga.webp': [183, 216], 'mg-bang.webp': [174, 216], 'mg-mongle.webp': [348, 355], 'solio-orb.webp': [576, 576],
    // 몽글의 하루 띠의 동네 길(panels/mongle-street.py)
    'ms-street.webp': [900, 1350], 'ms-mongle.webp': [158, 132], 'ms-ga.webp': [124, 114], 'ms-bang.webp': [121, 123], 'ms-ppang.webp': [115, 106], 'ms-kkot.webp': [104, 111],
    'ms-keopi.webp': [160, 90], 'ms-ramyeon.webp': [160, 92], 'ms-chaek.webp': [99, 98], 'ms-hakgyo.webp': [138, 81],
  };
  for (const [f, wh] of Object.entries(sizes)) assert.deepEqual(webpSize(path.join(__dirname, 'src/img', f)), wh, f);
  for (const m of html.matchAll(/<img [^>]*src="img\/([^"]+)" width="(\d+)" height="(\d+)"/g)) assert.deepEqual(sizes[m[1]], [+m[2], +m[3]], `${m[1]} 크기 속성`);
  for (const m of html.matchAll(/"img\/([^"]+)"/g)) assert.ok(sizes[m[1]], `부르는 그림 ${m[1]}`);
  assert.ok(fs.statSync(path.join(__dirname, 'src/img/ms-street.webp')).size < 180 * 1024, 'ms-street.webp 크기');
  // WORLD 칸은 드라마 촬영 장면 한 장이다(12-07 유호님 「한눈에 k드라마 주인공이되어서 … 영화도 찍는 이런 컨셉」). 그림 설명은 화면 언어를 따라간다.
  assert.match(html, /<img class="pn-w-shot" src="img\/world-drama\.webp" width="1296" height="1728" alt="[^"]+" data-t-attr="alt:worldAlt"/);
  // 첫 화면 칸에는 영상이 없다(앱 녹화는 아래 WORLD 띠의 휴대폰 틀 하나에만).
  assert.doesNotMatch(html.slice(html.indexOf('<div class="tri">'), html.indexOf('<section class="bd bd-w"')), /<video/);
  assert.ok(fs.statSync(path.join(__dirname, 'src/img/world-drama.webp')).size < 160 * 1024, 'world-drama.webp 크기');
  for (const l of C.LANGS) assert.ok(C[l].worldAlt && !/어디에서 만날까요/.test(C[l].worldAlt), `${l}.worldAlt`);
  // 몽글 조각 자리: 화면(reserve.css)과 링크 미리보기(og.html)가 같은 자리를 쓴다(panels/mongle-panel.py의 mg.json).
  for (const [cls, ogc, box] of [['mg-ga', 'ga', 'left:59.961%;top:25.391%;width:17.871%'], ['mg-bang', 'bang', 'left:77.832%;top:25.391%;width:16.992%'], ['mg-mo', 'mo', 'left:16.016%;top:62.565%;width:33.984%']]) {
    assert.ok(css.includes(`.${cls}{${box}}`), `reserve.css .${cls}`);
    assert.ok(og.includes(`.${ogc}{${box}}`), `og.html .${ogc}`);
  }
  // 움직임 줄이기와 스크립트 없는 화면에서는 간판이 켜진 채로 있다(꺼 두는 규칙은 .js:not(.still)에만).
  assert.match(css, /\.js:not\(\.still\) \.pn-m:not\(\.run\) \.mg-ga/);
  // 발은 synk.im 홈 v12처럼 링크 줄과 그 아래 큰 synk.
  assert.match(html, /<footer class="rs-end">[\s\S]*<\/footer>\s*<div class="rs-mark" aria-hidden="true"><span>synk<\/span><\/div>/);
  // 11-26 판의 아래 단락(학생증 · 휴대폰 다섯 대 · 꿈 무대)과 첫 화면 마을 그림은 내렸다.
  for (const gone of ['rs-me', 'rs-phones', 'rs-stage', 'rs-cue', 'town-road', 'data-dream']) assert.ok(!html.includes(gone), gone);
});

test('솔리오 안내(12-07): 4급 이상이면 SYNK WORLD, 아니면 몽글 앱을 추천하고, 세 언어에 묻고 답하는 글이 다 있다', () => {
  for (const [lv, pick] of [['t0', 'mongle'], ['t1', 'mongle'], ['t3', 'mongle'], ['t4', 'world'], ['', 'mongle']]) assert.equal(A.guidePick(lv), pick, lv);
  // 켜기: 첫 쪽에서만, ?guide=0이면 두 칸 판, ?guide=1이면 켬. 솔리오 쪽(/reserve/solio/)에는 없다.
  assert.equal(A.guideOn('?guide=0', 'main'), false);
  assert.equal(A.guideOn('?guide=1', 'main'), true);
  assert.equal(A.guideOn('', 'main'), Boolean(C.GUIDE.on));
  assert.equal(A.guideOn('?guide=1', 'solio'), false);
  const whyKeys = new Set();
  for (const lv of ['t0', 't1', 't3', 't4']) for (const pl of ['kr', 'soon', 'out']) whyKeys.add(A.guideWhyKey(A.guidePick(lv), lv, pl));
  for (const l of C.LANGS) {
    const g = C.GUIDE[l];
    assert.ok(g, l);
    for (const k of ['hello', 'again', 'where', 'think']) assert.ok(typeof g[k] === 'string' && g[k].trim(), `${l}.${k}`);
    assert.deepEqual(g.levels.map(x => x.id), ['t0', 't1', 't3', 't4'], `${l} 수준`);
    assert.deepEqual(g.places.map(x => x.id), ['kr', 'soon', 'out'], `${l} 지내는 곳`);
    for (const x of [...g.levels, ...g.places]) assert.ok(x.label.trim() && x.say.trim(), `${l}.${x.id}`);
    for (const p of ['mongle', 'world']) assert.ok(g.found[p], `${l}.found.${p}`);
    for (const k of whyKeys) assert.ok(g.why[k], `${l}.why.${k}`);
    assert.deepEqual(Object.keys(g.why).sort(), [...whyKeys].sort(), `${l} 쓰지 않는 까닭 글이 없다`);
    // 아직 사실이 아닌 약속은 쓰지 않는다(「1년이면 4급」 · 몽글 앱 출시 날짜).
    const all = JSON.stringify(g);
    assert.ok(!/20\d\d|365|1년|one year|a year|нэг жил/i.test(all), `${l}: 기간 · 날짜 약속`);
    // 몽글 이름은 화면 이름 그대로(몽골어는 10-19 결정의 「Монгль」).
    assert.ok(g.found.mongle.includes(C.APPS[0][l]), `${l}.found.mongle에 ${C.APPS[0][l]}`);
  }
  // 대답은 보내지 않는다: 보내는 글은 네 줄 꼴 그대로이고, 개인정보 안내에 새 항목이 없다.
  assert.equal(A.buildBody({ interests: ['mongle'], from: 'direct', lang: 'ko' }), '[SYNK 사전예약]\n관심: 몽글 앱\n들어온 곳: direct · 화면 언어 한국어');
  const html = fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8');
  // 추천 표와 소식 받기 단추는 두 앱 칸에 하나씩 숨어 있고(추천한 칸에서만 보인다 — 12-07 맹검: 단추와 표가 다른 칸에 찢어져 있었다),
  // 솔리오 칸에는 대답 칸 · 건너뛰기 · 다시 묻기가 있다. 솔리오 몸은 구운 그림(src/solio-orb.py)이고 눈은 SVG 점이다.
  assert.equal((html.match(/<p class="pn-pick" hidden>/g) || []).length, 2);
  assert.equal((html.match(/<button class="pn-go" type="button" hidden>/g) || []).length, 2);
  assert.ok(!html.includes('class="s-go'), '소식 받기 단추는 솔리오 칸에 없다');
  for (const c of ['s-say', 's-why', 's-opts', 's-skip', 's-again', 's-orbw', 'so-eyes', 'so-body']) assert.ok(html.includes(`class="${c}`), c);
  assert.ok(fs.existsSync(path.join(__dirname, 'src/img/solio-orb.webp')), '구운 솔리오 몸 그림');
  assert.match(html, /<p class="sr" id="s-live" aria-live="polite"><\/p>/);
});

test('앱 이름은 copy.js NAMES 한 곳에서 바뀌고(12-07 유호님 「몽글의 하루」 · 「synk world 이름만 바꾸면 되겠다」), 기록 값과 주소는 그대로다', () => {
  // 회사 서버가 앱마다 세는 기록 값은 이름이 바뀌어도 그대로다.
  assert.deepEqual(C.APPS.map(a => [a.id, a.record]), [['mongle', '몽글 앱'], ['world', 'SYNK WORLD']]);
  for (const l of C.LANGS) for (const a of C.APPS) assert.equal(a[l], l === 'mn' ? C.NAMES[a.id].mn.base : C.NAMES[a.id][l], `${a.id}.${l}`);
  assert.equal(C.ko.h1, `${C.NAMES.mongle.ko}와 ${C.NAMES.world.ko} 사전예약`);
  // 한국어 조사는 이름의 받침을 따른다(몽글의 하루 → 와 · 가 · 야, 나의 서울 드라마 → 와 · 가 · 야). 라틴 글자로 끝나는 이름은 koFinal을 따른다.
  assert.equal(C.nameIn('{mongle:과/와} {mongle:이/가} {mongle:이야/야}', 'ko'), '몽글의 하루와 몽글의 하루가 몽글의 하루야');
  assert.equal(C.nameIn('{world:과/와} {world:이/가} {world:이야/야}', 'ko'), '나의 서울 드라마와 나의 서울 드라마가 나의 서울 드라마야');
  assert.equal(C.NAMES.world.en, 'My Seoul Drama');
  assert.equal(C.nameIn('{world.acc} {world.gen}', 'mn'), 'Миний Сөүлийн драмыг Миний Сөүлийн драмын');
  assert.throws(() => C.nameIn('{mongle.acc}', 'mn'), /이름 꼴/);
  // 채우지 못한 이름 자리가 글에 남지 않는다.
  const left = [];
  const walk = (o, at) => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'string') { if (/\{(world|mongle)/.test(v)) left.push(`${at}.${k}`); } else if (v && typeof v === 'object') walk(v, `${at}.${k}`); } };
  for (const l of C.LANGS) { walk(C[l], l); walk(C.GUIDE[l], `GUIDE.${l}`); }
  assert.deepEqual(left, []);
  // 쪽 원고(index.html · og.html)에는 이름 글자 대신 자리만 있다(주석 밖). 빌드가 한국어 이름으로 채운다.
  const html = fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8');
  const og = fs.readFileSync(path.join(__dirname, 'src/og.html'), 'utf8');
  for (const [file, text] of [['index.html', html], ['og.html', og]]) {
    const body = text.replace(/<!--[\s\S]*?-->/g, '');
    for (const name of new Set(['SYNK WORLD', '몽글 앱', C.NAMES.world.ko, C.NAMES.world.en, C.NAMES.mongle.ko, C.NAMES.mongle.en])) assert.ok(!body.includes(name), `${file}에 이름 글자 「${name}」`);
  }
  assert.match(og, /<b>\{world\}<\/b>[\s\S]*<b>\{mongle\}<\/b>/);
  // 빌드가 채운 정적 글은 스크립트가 쓰는 한국어 글과 같다(스크립트 없는 화면 · 링크 미리보기 · 검색 결과).
  const filled = C.nameIn(html, 'ko');
  assert.equal(filled.match(/<title>([^<]*)<\/title>/)[1], C.ko.title);
  assert.equal(filled.match(/<meta name="description" content="([^"]*)">/)[1], C.ko.description);
  assert.equal(filled.match(/<meta property="og:title" content="([^"]*)">/)[1], C.ko.title);
  assert.equal(filled.match(/<meta property="og:description" content="([^"]*)">/)[1], C.ko.description);
  for (const m of filled.matchAll(/data-app-name="(world|mongle)">([^<]*)</g)) assert.equal(m[2], C.APPS.find(a => a.id === m[1]).ko, `data-app-name ${m[1]}`);
  for (const m of filled.matchAll(/data-t="([^"]+)">([^<]*)</g)) assert.equal(m[2], C.ko[m[1]], `정적 글 ${m[1]}`);
  // 주소는 이름과 상관없다: 이 쪽은 /reserve/에 있고, 체험은 /reserve/play/다(사업계획서의 synk.im/world · synk.im/path/app은 이 쪽이 건드리지 않는다).
  assert.match(html, /<link rel="canonical" href="https:\/\/synk\.im\/reserve\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/synk\.im\/reserve\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/synk\.im\/reserve\/og\.jpg">/);
});

test('두 앱 띠(12-07 유호님 「지금 좀 단촐하고 좀 뭔가 아쉬워」): WORLD는 앱 녹화 넷, 몽글의 하루는 첫 7일 동네 길', () => {
  const html = fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, 'src/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, 'src/reserve.css'), 'utf8');
  // 자리: 첫 화면 칸 다음, 폼 앞. 띠마다 소식 받기 단추(그 앱을 고르며 폼으로)와 멈추기 단추, 만드는 중이라는 안내가 있다.
  assert.match(html, /<\/div>\s*<!--[\s\S]*?-->\s*<section class="bd bd-w" id="world-in"[\s\S]*<section class="bd bd-m" id="mongle-in"[\s\S]*<\/section>\s*<section class="rs-sign" id="signup"/);
  for (const [id, pick, note] of [['world-in', 'world', 'wiNote'], ['mongle-in', 'mongle', 'miNote']]) {
    const sec = html.slice(html.indexOf(`id="${id}"`), html.indexOf('</section>', html.indexOf(`id="${id}"`)));
    assert.match(sec, new RegExp(`<a class="bd-go" href="#signup" data-pick="${pick}">`), `${id} 소식 받기`);
    assert.match(sec, /<button class="bd-pause" type="button" aria-pressed="false" aria-label="[^"]+" hidden>/, `${id} 멈추기(스크립트가 움직일 때만 보인다)`);
    assert.ok(sec.includes(`data-t="${note}"`), `${id} 만드는 중 안내`);
  }
  // WORLD: 단계 넷 = app.js TOUR 넷, 녹화는 세 언어 모두 첫 장면(webp)이 있다. 휴대폰이 보일 때만 받는다(preload none).
  const tour = [...app.match(/const TOUR = \[([^\]]+)\]/)[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
  assert.deepEqual(tour, ['card-actor', 'talk', 'special', 'fans-actor']);
  assert.equal((html.match(/<button class="wi-step" type="button" data-step="\d"/g) || []).length, tour.length);
  for (const l of C.LANGS) for (const n of tour) assert.ok(fs.existsSync(path.join(__dirname, 'src/clips', l, `${n}.webp`)), `clips/${l}/${n}.webp`);
  assert.match(html, /<video class="wi-vid" muted playsinline preload="none" width="480" height="1046" poster="clips\/ko\/card-actor\.webp"/);
  // 몽글: 날 일곱 = copy.js DAYS(낱말 · 새 글자 · 켜지는 간판), 간판 조각은 DAYS가 켜는 것과 같다.
  const rows = [...html.matchAll(/<button class="mi-day" type="button" data-day="(\d)" data-lit="([a-z ]+)">[\s\S]*?<b lang="ko">([^<]+)<\/b>[\s\S]*?<span class="mi-nk">[^<]*<\/span> <span lang="ko">([^<]+)<\/span>/g)];
  assert.deepEqual(rows.map(m => [+m[1], m[2], m[3], m[4]]), C.DAYS.map((d, i) => [i + 1, d.lit.join(' '), d.word, d.letters]));
  const lits = [...html.matchAll(/<img class="ms-lit" data-lit="([a-z]+)"/g)].map(m => m[1]).sort();
  assert.deepEqual(lits, C.DAYS.flatMap(d => d.lit).sort());
  for (const l of C.LANGS) {
    const g = C[l].miGloss;
    if (l === 'ko') assert.equal(g, '-'); else assert.equal(g.split('|').length, C.DAYS.length, `${l}.miGloss`);
    assert.match(C[l].miDay, /\{n\}/, `${l}.miDay`);
    // 띠 글에도 기간 · 효과 약속은 없다.
    const band = Object.entries(C[l]).filter(([k]) => /^(wi|mi)/.test(k)).map(([, v]) => v).join(' ');
    assert.ok(!/365|1년|one year|a year|нэг жил|보장|guarantee/i.test(band), `${l} 띠 글`);
  }
  // 움직임 줄이기와 스크립트 없는 화면: 간판은 켜진 채(꺼 두는 규칙은 .js:not(.still)에만), 멈추기 단추는 스크립트가 움직일 때만 연다.
  assert.match(css, /\.js:not\(\.still\) \.ms-lit:not\(\.on\)\{opacity:0\}/);
  assert.match(app, /if \(reduceMotion \|\| !\('IntersectionObserver' in window\)\) \{\s*mSet\(7\);/);
  // 휴대폰에서 날을 누르면 무대가 올라온 뒤에야 보인다. 그때도 누른 날의 기다림(일곱째 날 3.8초)을 지켜야 다 켜진 길이 곧바로 첫날로 돌아가지 않는다.
  assert.match(app, /const mHold = d => \(d === 7 \? 3800 : 2600\);/);
  assert.match(app, /function mGo\(wait\) \{ if \(M\.paused \|\| !M\.seen\) \{ M\.hold = wait; return; \}/);
  assert.match(app, /mGo\(M\.hold \|\| \(M\.d === 7 \? mHold\(7\)/);
});

test('세 언어의 글 키가 같고 빈 글이 없다', () => {
  const keys = Object.keys(C.ko).sort();
  for (const l of C.LANGS) {
    assert.deepEqual(Object.keys(C[l]).sort(), keys, l);
    for (const [k, v] of Object.entries(C[l])) assert.ok(typeof v === 'string' && v.trim(), `${l}.${k}`);
  }
  for (const o of C.INTERESTS) for (const l of C.LANGS) assert.ok(o[l], `${o.id}.${l}`);
});

test('화면 언어: ?lang → 기기 언어(몽골어 · 한국어) → 영어', () => {
  assert.equal(A.pickLang('?lang=mn', ['ko-KR']), 'mn');
  assert.equal(A.pickLang('?lang=en', ['mn']), 'en');
  assert.equal(A.pickLang('?lang=es', ['ko']), 'ko');
  assert.equal(A.pickLang('', ['en-US', 'mn-MN']), 'mn');
  assert.equal(A.pickLang('', ['ko-KR', 'en']), 'ko');
  assert.equal(A.pickLang('', ['ru-RU']), 'en');
  assert.equal(A.pickLang('', []), 'en');
});

test('들어온 곳: 짧은 영소문자 이름만, 아니면 direct', () => {
  assert.equal(A.fromKey('?from=bar-try-entry-check'), 'bar-try-entry-check');
  assert.equal(A.fromKey('?from=Topik4-Univ-QR'), 'topik4-univ-qr');
  assert.equal(A.fromKey('?from=<script>'), 'direct');
  assert.equal(A.fromKey('?from=' + 'a'.repeat(41)), 'direct');
  assert.equal(A.fromKey(''), 'direct');
});

test('해 보기 단추는 1회용 체험으로 간다(11-25 유호님 「1회성으로 플레이할수있게」): 언어와 들어온 곳을 이어 주고 WORLD 앱으로 바로 보내지 않는다', async () => {
  assert.equal(A.playUrl('ko', 'direct'), '/reserve/play/?lang=ko');
  assert.equal(A.playUrl('mn', 'synk-mn'), '/reserve/play/?lang=mn&from=synk-mn');
  const html = fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8');
  // WORLD 띠의 「로그인 없이 1화 미리 해 보기」, 폼 곁의 「1화 먼저 해 보기」, WORLD를 고른 사람의 완료 판, 세 자리.
  assert.equal((html.match(/data-world href="\/reserve\/play\/\?lang=ko"/g) || []).length, 3);
  assert.match(html, /<a class="rs-try" id="done-go" data-world href="\/reserve\/play\/\?lang=ko" hidden>/);
  assert.ok(!/href="\/world\//.test(html), '로그인이 이어지는 /world/로 보내는 링크가 없다');
  const P = await import(pathToFileURL(path.join(__dirname, 'src/play/play.mjs')).href);
  for (const [q, navs] of [['?lang=mn', ['ko-KR']], ['?lang=es', ['ko']], ['', ['en-US', 'mn-MN']], ['', ['ru-RU']], ['', []]]) assert.equal(P.pickLang(q, navs), A.pickLang(q, navs), q);
  // 돌아가는 주소: 들어온 곳이 있으면 그대로, 없으면 이 체험에서 왔다고 적는다.
  assert.equal(P.reserveUrl('?lang=ko&from=synk-mn', 'ko'), '/reserve/?from=synk-mn&lang=ko');
  assert.equal(P.reserveUrl('?lang=ko', 'mn'), '/reserve/?from=play-ep1&lang=mn');
  assert.equal(P.reserveUrl('?from=<script>', 'en'), '/reserve/?from=play-ep1&lang=en');
});

test('1회용 체험은 로그인을 읽지 않고 이 기기에 저장하지 않는다', async () => {
  const src = fs.readFileSync(path.join(__dirname, 'src/play/play.mjs'), 'utf8');
  for (const word of ['localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'app-shell', 'seoul-entry.mjs\'', 'world-account', 'supabase']) assert.ok(!src.includes(word), word);
  assert.match(src, /save\(\) \{\}/, '틀이 넘기는 저장은 버린다');
  assert.match(src, /api\.start\(\{ at: 'title', arrival: null \}\)/, '늘 처음부터');
  assert.ok(!/SYNKLearningHost|SYNKFrontClub|SYNKPlayHost/.test(src), '계정 기록 통로를 두지 않는다');
  assert.match(src, /dramaEnabled: false/, '1화는 받아쓰기 서버를 부르지 않는 손님 통로');
});

test('1회용 체험의 부모 통로는 두 틀이 부르는 것을 모두 갖추고 계정 기능만 뺀다 — 앱의 통로가 바뀌면 여기서 걸린다', () => {
  const read = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
  const play = read('synk-reserve/src/play/play.mjs');
  const block = play.slice(play.indexOf('window.SYNKSeoulHost = Object.freeze({'), play.indexOf('const waiting'));
  const has = (text, name) => new RegExp(`(^|[\\s,{])${name}\\s*(\\(|:|,)`, 'm').test(text);
  const account = ['photo', 'openPhoto'];
  // 이야기 틀이 부르는 통로 칸
  const asked = [...new Set([...read('seoul-arrival/app.mjs').matchAll(/HOST\??\.([A-Za-z]+)/g)].map(m => m[1]))];
  assert.ok(asked.length >= 8);
  for (const name of asked) assert.equal(has(block, name), !account.includes(name), `HOST.${name}`);
  // 앱 host에 있는 칸 = 이 쪽의 칸 + 계정 기능
  const entry = read('synk-world-app/seoul-entry.mjs');
  const app = entry.slice(entry.indexOf('const host=Object.freeze({'), entry.indexOf('function installHost'));
  for (const name of ['ready', 'reduced', 'insets', 'save', 'prepareEpisode', 'openEpisode', 'front', 'leave', ...account]) assert.ok(has(app, name), `앱 host.${name}`);
  // 두 틀이 부모에서 찾는 통로 이름 — 새 이름이 생기면 이 쪽에도 둘지 정한다(앞 셋은 계정 기록 · 동아리장 · 오늘 한 장이라 두지 않는다)
  const hooks = new Set();
  for (const rel of ['seoul-arrival/app.mjs', 'seoul-arrival/club-call.mjs', 'drama/pilot/pilot.mjs', 'drama/pilot/learning-entry.cjs', 'drama/pilot/today/gather.mjs', 'drama/pilot/today/screen.mjs'])
    for (const m of read(rel).matchAll(/parent\.(SYNK[A-Za-z]+)/g)) hooks.add(m[1]);
  assert.deepEqual([...hooks].sort(), ['SYNKDramaHost', 'SYNKFrontClub', 'SYNKLearningHost', 'SYNKSeoulHost', 'SYNKTodayHost']);
  // 1화의 손님 통로는 앱의 손님 통로와 같은 꼴
  const flat = text => text.replace(/\s+/g, '');
  const guest = "Object.freeze({status:async()=>({ok:true,guest:true,dramaEnabled:false}),take:async()=>({ok:true,status:'off'})})";
  assert.ok(flat(read('synk-world-app/app-shell.mjs')).includes(guest), '앱 손님 통로');
  assert.ok(flat(play).includes(guest), '체험 손님 통로');
  assert.match(read('synk-world-app/seoul-watch.mjs'), /export const EPISODE=[\s\S]*export function watchEpisode\(/);
});

test('1회용 체험의 글은 앱의 1화 끝 글과 같다', async () => {
  for (const [name, value] of Object.entries({ location: { search: '', hostname: 'synk.im' } })) if (!(name in globalThis)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const { seoulText } = await import(pathToFileURL(path.join(__dirname, '../synk-world-app/seoul-entry.mjs')).href);
  const P = await import(pathToFileURL(path.join(__dirname, 'src/play/play.mjs')).href);
  for (const key of ['dramaTitle', 'trialEnd', 'trialMore', 'reserve', 'toCrowd', 'failed']) for (const l of P.LANGS) assert.equal(P.TEXT[key][l], seoulText(key, l), `${key}.${l}`);
  for (const [key, row] of Object.entries(P.TEXT)) for (const l of P.LANGS) assert.ok(typeof row[l] === 'string' && row[l].trim(), `${key}.${l}`);
});

test('이메일 미리 보기', () => {
  for (const ok of ['a@b.co', 'name.last+tag@example.mn']) assert.ok(A.validEmail(ok), ok);
  for (const bad of ['', 'a@b', 'a@@b.co', '.a@b.co', 'a..b@c.co', 'a@-b.co', 'a b@c.co', 'a@b.c', '홍길동@example.com', 'kimㅎ@example.com', 'аbc@example.com']) assert.ok(!A.validEmail(bad), bad);
  assert.deepEqual(A.validate({ email: 'a@b.co', consent: true }), {});
  assert.deepEqual(A.validate({ email: 'x', consent: false }), { email: 'errEmail', consent: 'errConsent' });
  // 사전예약 쪽은 앱을 골라야 보낸다(솔리오 쪽은 고르는 칸이 없다).
  assert.deepEqual(A.validate({ needApp: true, interests: [], email: 'a@b.co', consent: true }), { app: 'errApp' });
  assert.deepEqual(A.validate({ needApp: true, interests: ['world'], email: 'a@b.co', consent: true }), {});
  assert.deepEqual(A.validate({ needApp: false, interests: ['solio'], email: 'a@b.co', consent: true }), {});
});

test('앱 고르기와 완료 글: 고른 칸 → 관심 줄, 고른 앱에 맞는 완료 글', () => {
  assert.deepEqual(A.interestsFor('main', 'world'), ['world']);
  assert.deepEqual(A.interestsFor('main', 'mongle'), ['mongle']);
  assert.deepEqual(A.interestsFor('main', 'both'), ['mongle', 'world']);
  assert.deepEqual(A.interestsFor('main', ''), []);
  assert.deepEqual(A.interestsFor('main', 'toString'), [], '목록 밖 값은 버린다');
  assert.equal(A.interestRecord(A.interestsFor('main', 'both')), '몽글 앱 · SYNK WORLD');
  for (const l of C.LANGS) {
    const t = C[l];
    assert.equal(A.doneText(t, 'main', ['world'], ' a@b.co '), t.doneWorld.replace('{email}', 'a@b.co'));
    assert.equal(A.doneText(t, 'main', ['mongle'], 'a@b.co'), t.doneMongle.replace('{email}', 'a@b.co'));
    assert.equal(A.doneText(t, 'main', ['mongle', 'world'], 'a@b.co'), t.doneBoth.replace('{email}', 'a@b.co'));
    for (const k of ['doneWorld', 'doneMongle', 'doneBoth']) assert.ok(t[k].includes('{email}'), `${l}.${k}`);
  }
  assert.equal(A.doneText(C.ko, 'main', ['world'], '$&$$@x.co'), C.ko.doneWorld.replace('{email}', () => '$&$$@x.co'), '이메일 속 $ 글자를 치환 패턴으로 읽지 않는다');
  assert.equal(A.doneText(A.copyFor('ko', 'solio'), 'solio', ['solio'], 'a@b.co'), C.SOLIO.ko.doneBody.replace('{email}', 'a@b.co'));
});

test('문의 내용: 표식 · 관심 · 들어온 곳 줄(받는 쪽 약속)', () => {
  assert.equal(A.buildBody({ interests: ['world', 'mongle', 'nope'], from: 'synk-mn', lang: 'mn' }),
    '[SYNK 사전예약]\n관심: 몽글 앱 · SYNK WORLD\n들어온 곳: synk-mn · 화면 언어 몽골어');
  assert.equal(A.buildBody({ interests: [], from: '', lang: 'en' }),
    '[SYNK 사전예약]\n관심: (안 고름)\n들어온 곳: direct · 화면 언어 영어');
  const again = A.buildBody({ email: 'right@example.com', prevEmail: 'wrnog@example.com', interests: ['world'], from: 'friend', lang: 'ko', resubmit: true }).split('\n');
  assert.equal(again[1], '관심: SYNK WORLD');
  assert.equal(again[3], '다시 등록: 앞서 wrnog@example.com로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)', '앞 응답과 짝지을 수 있게 앞 이메일을 적는다');
  assert.match(A.buildBody({ email: 'a@b.co', prevEmail: 'A@B.co', interests: [], lang: 'ko', resubmit: true }), /다시 등록: 앞서 같은 이메일로/);
  const p = A.buildPayload({ email: ' a@b.co ', interests: [], from: 'direct', lang: 'ko' });
  assert.equal(p.get('emailAddress'), 'a@b.co');
  assert.equal(p.get(C.FORM.type), '출시 소식 문의');
  assert.equal(p.get(C.FORM.consent), C.FORM.consentValue);
});

test('회사 서버가 이 문의를 「SYNK 사전예약」으로 세고 답장 할 일을 만들지 않으며, 앱마다 따로 센다', async () => {
  const mod = path.join(__dirname, '../../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs');
  const { websiteInquiryRegistration, summarizeWebsiteRegistrations } = await import(pathToFileURL(mod).href);
  const rows = [];
  for (const pick of Object.keys(C.PICKS)) for (const lang of C.LANGS) {
    const message = A.buildBody({ interests: A.interestsFor('main', pick), from: 'bar-world', lang });
    const r = websiteInquiryRegistration({ type: C.FORM.typeValue, message });
    assert.ok(r, `${pick} · ${lang}: 등록으로 읽혀야 한다`);
    assert.equal(r.productId, 'app-reserve');
    assert.equal(r.waitlistOnly, true, `${pick} · ${lang}`);
    assert.equal(r.source, 'bar-world');
    rows.push({ email: `${pick}-${lang}@example.com`, type: C.FORM.typeValue, status: 'new', message });
  }
  // 관심별 수: 몽글 앱 = 몽글 + 둘 다, SYNK WORLD = WORLD + 둘 다(언어 셋씩).
  const app = summarizeWebsiteRegistrations(rows).products.find(p => p.id === 'app-reserve');
  const count = Object.fromEntries(app.interests.map(x => [x.label, x.records]));
  assert.equal(count['몽글 앱'], 6);
  assert.equal(count['SYNK WORLD'], 6);
  const again = websiteInquiryRegistration({ type: C.FORM.typeValue, message: A.buildBody({ interests: [], from: 'direct', lang: 'ko', resubmit: true }) });
  assert.equal(again.resubmitted, true);
});

test('솔리오 관심 칸(11-30): 넷째 칸으로 보내고, 회사 서버가 사전예약으로 센다', async () => {
  const solio = C.INTERESTS.find(o => o.id === 'solio');
  assert.ok(solio, '솔리오 칸이 있다');
  assert.equal(solio.record, '솔리오');
  // 몽골어 화면은 새 낱말 없이 상표만 쓴다(몽골어 문구는 대조를 거친 뒤에만 더한다).
  assert.equal(solio.mn, 'SOLIO');
  assert.equal(solio.mainHidden, true, '12-08: 메인 /reserve/ 관심 버튼에서는 숨긴다');
  assert.deepEqual(A.visibleInterests().map(o => o.id), ['mongle', 'world'], '메인 /reserve/ 관심은 두 앱만 노출되고 솔리오는 숨긴다');
  assert.equal(A.buildBody({ interests: ['solio'], from: 'ai-solio', lang: 'ko' }), '[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: ai-solio · 화면 언어 한국어');
  assert.equal(A.interestRecord(['solio', 'world', 'mongle']), '몽글 앱 · SYNK WORLD · 솔리오', '목록 순서를 따른다');
  const mod = path.join(__dirname, '../../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs');
  const { websiteInquiryRegistration } = await import(pathToFileURL(mod).href);
  for (const interests of [['solio'], ['mongle', 'solio'], ['mongle', 'world', 'solio']]) for (const lang of C.LANGS) {
    const r = websiteInquiryRegistration({ type: C.FORM.typeValue, message: A.buildBody({ interests, from: 'ai-solio', lang }) });
    assert.equal(r.productId, 'app-reserve');
    assert.equal(r.waitlistOnly, true, `${interests} · ${lang}: 사람이 읽을 등록으로 넘기지 않는다`);
  }
});

test('솔리오 사전예약 쪽(/reserve/solio/ — 11-30): 같은 폼에 솔리오 글을 얹고 관심은 솔리오 하나로 보낸다', () => {
  assert.equal(A.pageOf('solio'), 'solio');
  assert.equal(A.pageOf(undefined), 'main');
  assert.equal(A.pageLang('mn', 'solio'), 'en', '몽골어 글이 없어 영어로 연다');
  assert.equal(A.pageLang('mn', 'main'), 'mn');
  assert.deepEqual(A.interestsFor('solio', 'world'), ['solio']);
  assert.deepEqual(A.interestsFor('solio', ''), ['solio']);
  const solioHtml = fs.readFileSync(path.join(__dirname, 'src/solio/index.html'), 'utf8');
  const solioKeys = new Set([...solioHtml.matchAll(/data-t="([^"]+)"/g)].map(m => m[1]));
  for (const m of solioHtml.matchAll(/data-t-attr="([^"]+)"/g)) for (const pair of m[1].split(',')) solioKeys.add(pair.split(':')[1]);
  for (const l of ['ko', 'en']) {
    const t = A.copyFor(l, 'solio');
    // 12-07 두 칸 판부터 바탕 글은 두 앱 이야기라 솔리오 쪽 첫 화면 글(tag · lead · formTitle · imgAlt …)은 SOLIO에만 있다. 솔리오 쪽이 부르는 글은 다 있어야 한다.
    for (const k of [...solioKeys, 'doneBody']) assert.ok(typeof t[k] === 'string' && t[k].trim(), `${l}.${k}`);
    for (const k of Object.keys(C.SOLIO[l])) assert.equal(t[k], C.SOLIO[l][k]);
    assert.match(t.h1, /솔리오|SOLIO/);
    assert.match(t.lead, /2027/);
    // 솔리오 쪽 글 어디에도 바탕 쪽 이름(SYNK가 문을 연다 · SYNK launches)이 남지 않는다(검수 synkim-1130s Fable F1).
    for (const k of ['title', 'description', 'h1', 'lead', 'privacy', 'doneBody', 'shareText']) assert.ok(!/SYNK/.test(t[k]), `${l}.${k}: ${t[k]}`);
    // 바탕 쪽 앱 이름(이름표의 지금 이름과 옛 이름)도 솔리오 쪽 글에 새지 않는다(검수 CA2 · A1).
    const appNames = ['몽글의 하루', '나의 서울 드라마', 'Mongle', 'Seoul Drama', C.NAMES.mongle.ko, C.NAMES.mongle.en, C.NAMES.world.ko, C.NAMES.world.en].filter(Boolean);
    for (const k of ['title', 'description', 'h1', 'lead', 'privacy', 'doneBody', 'shareText']) for (const n of appNames) assert.ok(!String(t[k]).includes(n), `${l}.${k}에 바탕 앱 이름 「${n}」: ${t[k]}`);
  }
  assert.equal(A.copyFor('ko', 'main'), C.ko);
  // 개인정보 안내는 실제로 보내는 항목(솔리오 표시 · 들어온 링크 · 화면 언어 · 앞 이메일)과 Google Forms 보관을 밝힌다.
  assert.match(C.SOLIO.ko.privacy, /솔리오 사전예약이라는 표시, 이 쪽에 들어온 링크 표시와 화면 언어/);
  assert.match(C.SOLIO.ko.privacy, /앞서 적은 이메일/);
  assert.match(C.SOLIO.ko.privacy, /Google Forms로 접수·보관/);
  assert.match(C.SOLIO.en.privacy, /SOLIO pre-registration, which link brought you/);
  const html = fs.readFileSync(path.join(__dirname, 'src/solio/index.html'), 'utf8');
  assert.match(html, /<html lang="ko" data-page="solio">/);
  assert.ok(html.includes(C.SOLIO.ko.privacy), '자바스크립트 없이 보이는 한국어 안내도 같다');
  assert.ok(html.includes(C.SOLIO.ko.h1) && html.includes(C.SOLIO.ko.lead));
  assert.ok(!/data-lang="mn"/.test(html), '몽골어 단추가 없다');
  assert.ok(!/name="interest"|opt-interest/.test(html), '관심 고르기 칸이 없다');
  for (const f of ['../reserve.css', '../copy.js', '../app.js', '../img/solio-hero.webp']) assert.ok(html.includes(`"${f}"`), f);
  assert.match(html, /<link rel="canonical" href="https:\/\/synk\.im\/reserve\/solio\/">/);
  // 폼 · 완료 판 · 오류 줄은 바탕 쪽과 같은 id를 갖는다(app.js가 같은 자리를 찾는다).
  for (const id of ['form', 'f-email', 'err-email', 'f-consent', 'err-consent', 'f-submit', 'send-error', 'done', 'done-title', 'done-body', 'share', 'again', 'share-state', 'live']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(fs.existsSync(path.join(__dirname, 'src/img/solio-hero.webp')));
});

test('친구에게 보낼 주소: from=friend, 언어 유지, 안내 띠(notice) 빠짐', () => {
  assert.equal(A.shareUrl('https://synk.im/reserve/?from=topik4-x&lang=mn&notice=topik4#signup', 'mn'), 'https://synk.im/reserve/?from=friend&lang=mn');
});

test('철수한 /lab/topik4/: 들어온 곳에 topik4-를 붙여 사전예약으로 넘긴다', () => {
  const html = fs.readFileSync(path.join(__dirname, 'src/lab-topik4.html'), 'utf8');
  const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const go = search => {
    let to = '';
    vm.runInNewContext(code, { URLSearchParams, location: { search, replace: u => { to = u; } } });
    return to;
  };
  assert.equal(go('?from=univ-shinhan-qr&lang=mn'), '/reserve/?from=topik4-univ-shinhan-qr&lang=mn&notice=topik4');
  assert.equal(go(''), '/reserve/?from=lab-topik4&notice=topik4');
  assert.equal(go('?from=Bad%20Value&lang=ru'), '/reserve/?from=lab-topik4&notice=topik4');
  const long = go('?from=' + 'a'.repeat(30) + '-' + 'b'.repeat(9));
  assert.ok(new URLSearchParams(long.split('?')[1]).get('from').length <= 40);
  assert.match(new URLSearchParams(long.split('?')[1]).get('from'), /^[a-z0-9][a-z0-9-]{0,39}$/);
  assert.match(html, /http-equiv="refresh" content="3; url=\/reserve\/\?from=lab-topik4&amp;notice=topik4"/);
});

test('출시 안내 띠: 링크가 /reserve/로 가고 들어온 곳을 bar-<경로>로 적는다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../launch-notice/launch-notice.js'), 'utf8');
  const fromCode = src.match(/const fromKey = \(\) => \{([\s\S]*?)\n  \};/)[1];
  const key = pathname => new Function('location', fromCode)({ pathname });
  assert.equal(key('/try/entry-check/'), 'bar-try-entry-check');
  assert.equal(key('/world/'), 'bar-world');
  assert.equal(key('/'), 'bar-home');
  assert.equal(key('/path/interview/film/rehearsal.html'), 'bar-path-interview-film-rehearsal-html');
  assert.ok(key('/' + 'x'.repeat(80) + '/').length <= 40);
  assert.match(src, /link\.href = '\/reserve\/\?lang=' \+ RESERVE_LANG\[l\] \+ '&from=' \+ fromKey\(\);/);
  for (const l of ['ko', 'en', 'mn', 'es']) assert.match(src, new RegExp(`${l}: \\{ body: '[^']+', cta: '[^']+'`), l);
  // 데스크톱 앱 창은 /reserve/ 이동을 막으므로 그 창에서는 링크를 숨긴다.
  assert.match(src, /window\.synkDesktop \|\| window\.synkProduct/);
  assert.match(src, /link\.hidden = inDesktopApp\(\) \|\| hasOwnSignup\(\);/);
  // 자기 등록 폼이 있는 /ub/에서는 링크를 숨긴다.
  const own = new Function('location', 'return (' + src.match(/const hasOwnSignup = (\(\) => [^;]+);/)[1] + ')();');
  assert.equal(own({ pathname: '/ub/' }), true);
  assert.equal(own({ pathname: '/try/entry-check/' }), false);
});

test('폼은 스크립트가 붙기 전에 보내져도 이메일을 주소에 싣지 않는다(method=post)', () => {
  const html = fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8');
  assert.match(html, /<form id="form" method="post" action="#"/);
});

test('개인정보 안내가 실제로 보내는 항목(들어온 링크 · 화면 언어 · 앞 이메일)과 Google Forms 보관, 거절할 수 있음을 밝힌다', () => {
  // 12-07: 다섯 줄 문단을 받는 것 · 쓰는 곳 · 보관 세 줄과 거절 한 줄로 나눴다(맹검 「빽빽한 안내문」). 밝히는 항목은 그대로다.
  for (const l of C.LANGS) for (const k of ['privacyWhatK', 'privacyWhat', 'privacyUseK', 'privacyUse', 'privacyKeepK', 'privacyKeep', 'privacyNo']) assert.ok(C[l][k], `${l}.${k}`);
  assert.match(C.ko.privacyWhat, /들어온 링크 표시, 화면 언어/);
  assert.match(C.ko.privacyWhat, /앞서 적은 이메일/);
  assert.match(C.ko.privacyKeep, /Google Forms에 보관/);
  assert.match(C.ko.privacyNo, /동의하지 않으셔도/);
  assert.match(C.en.privacyWhat, /which link brought you/);
  assert.match(C.en.privacyKeep, /Google Forms/);
  assert.match(C.mn.privacyWhat, /орж ирсэн холбоос/);
  assert.match(C.mn.privacyKeep, /Google Forms/);
  for (const l of C.LANGS) assert.ok(!('privacy' in C[l]), `${l}: 옛 문단 키가 남지 않는다(솔리오 쪽은 SOLIO.privacy를 쓴다)`);
  const html = fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8');
  for (const k of ['privacyWhat', 'privacyUse', 'privacyKeep', 'privacyNo']) assert.ok(html.includes(`data-t="${k}">${C.ko[k]}<`), `자바스크립트 없이 보이는 한국어 안내도 같다: ${k}`);
  // 「확인 메일은 따로 보내지 않습니다」는 보낸 뒤(완료 판)에 알려 준다.
  assert.ok(html.indexOf('data-t="note"') > html.indexOf('id="done"'), '확인 메일 안내는 완료 판에');
});

// Windows에서 core.autocrlf=true로 받으면 원본이 CRLF다. 줄끝을 LF로 맞춘 뒤 잘라 읽는다(재검수 reserve-live-final-20261209-r2 GA4).
const lf = s => String(s).replace(/\r\n/g, '\n');
const readLf = rel => lf(fs.readFileSync(path.join(__dirname, rel), 'utf8'));
/** 원본에서 함수 하나(들여쓰기 2칸, 닫는 줄 「  }」)를 닫는 괄호 앞까지 잘라 낸다. */
const fnIn = (src, name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i >= 0, name); const j = src.indexOf('\n  }\n', i); assert.ok(j > i, `${name}의 끝`); return src.slice(i, j); };
/** 원본에서 from부터 to 앞까지 잘라 낸다(실제로 돌려 볼 덩어리). */
const chunkIn = (src, from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i + from.length); assert.ok(i >= 0 && j > i, `${from} … ${to}`); return src.slice(i, j); };

test('3자 교차 검수(reserve-live-final-20261209) 회귀: 보내는 중 추천 덮기 · 같은 칸 다시 누르기 · 몽글 걷기 끊기 · 완료 뒤 다른 앱', () => {
  const app = readLf('src/app.js');
  const fn = name => fnIn(app, name);
  // GA4: CRLF로 받은 원본에서도 같은 함수를 잘라 낸다. 줄끝을 맞추지 않으면 「\n  }\n」이 없어 함수 끝을 못 찾는다.
  const crlf = app.replace(/\n/g, '\r\n');
  assert.equal(crlf.indexOf('\n  }\n'), -1);
  for (const name of ['goPick', 'again', 'guideDone', 'mStep', 'mPause', 'mResume', 'mStop', 'walkMongle']) assert.equal(fnIn(lf(crlf), name), fn(name), name);
  // GB1 · GA8: 보내는 동안과 이메일을 고치는 동안에는 솔리오 추천이 폼의 고름을 바꾸지 않는다.
  assert.match(fn('guideDone'), /if \(!state\.userPicked && !state\.done && !state\.sending && !state\.resubmit\)/);
  // GB2: 이미 골라진 칸을 다시 눌러도(값이 같아 input · change가 안 난다) 사람이 고른 것으로 친다.
  assert.match(fn('start'), /\$\('\.rs-apps'\)[\s\S]*?addEventListener\('click', e => \{ if \(e\.target && e\.target\.closest && e\.target\.closest\('\.rs-app'\)\) state\.userPicked = true; \}\)/);
  // GB3: 날을 누르면 걷기 WAAPI를 바로 끊는다. 멈추기 · 화면 밖은 끊지 않고 그 자리에 세운다(GA3 · GA9, 아래 시험이 돌려 본다).
  const stop = fn('mStop');
  assert.match(stop, /clearTimeout\(M\.t\)/);
  assert.match(stop, /M\.walk = null;/);
  assert.match(stop, /M\.mo\.getAnimations\(\)\.forEach\(a => a\.cancel\(\)\)/);
  assert.match(stop, /im\.getAnimations\(\)\.forEach\(a => a\.cancel\(\)\)/);
  const walk = fn('walkMongle');
  assert.match(walk, /b\.addEventListener\('click', \(\) => \{ mStop\(\); mSet\(k \+ 1\)/, '날 누르기');
  assert.match(walk, /if \(paused\) mPause\(\); else mResume\(700\);/, '멈추기');
  assert.match(walk, /if \(!M\.seen\) mPause\(\); else if \(!M\.run && !M\.paused\) mResume\(\);/, '화면 밖');
  // mStop이 실제로 몽글과 그 그림의 애니메이션을 모두 끊는지 돌려 본다.
  const cancelled = [];
  const anim = n => ({ cancel: () => cancelled.push(n) });
  const img = { getAnimations: () => [anim('img-hop')] };
  const M = { t: 0, walk: {}, mo: { getAnimations: () => [anim('mo-walk')] } };
  new Function('M', '$', `${stop}\n  }\n  mStop();`)(M, () => img);
  assert.deepEqual(cancelled.sort(), ['img-hop', 'mo-walk']);
  assert.equal(M.walk, null);
  // GC1 · GA2: 완료 뒤 아직 접수하지 않은 앱 칸을 누르면 완료 판을 닫고 그 앱으로 폼을 다시 연다. 접수한 앱이면 그 완료 판으로 간다.
  const pick = fn('goPick');
  assert.match(pick, /if \(state\.done && want\.length && want\.every\(x => \(state\.done\.interests \|\| \[\]\)\.includes\(x\)\)\) \{ go\(\$\('#done-title'\)\); return; \}/);
  for (const piece of ["state.done = null; state.share = null; state.resubmit = false; state.prevEmail = '';", "$('#done').hidden = true;", "$('#form').hidden = false;", '$(\'#form\').elements.consent.checked = false;', 'state.errors = {};', 'showErrors();', 'showShare();']) assert.ok(pick.includes(piece), piece);
  assert.ok(pick.indexOf('state.done = null') < pick.indexOf('r.checked = true'), '폼을 연 뒤 그 앱을 고른다');
  assert.ok(!/elements\.email\.value\s*=/.test(pick), '이메일 칸 값은 그대로 둔다');
  // 판정 자체: 접수한 관심에 다 들었는지
  const covered = (done, p) => { const got = new Set(done); const want = A.interestsFor('main', p); return want.length > 0 && want.every(x => got.has(x)); };
  assert.equal(covered(['mongle'], 'mongle'), true);
  assert.equal(covered(['mongle'], 'world'), false);
  assert.equal(covered(['mongle', 'world'], 'world'), true);
  assert.equal(covered(['world'], 'both'), false);
  // B2 · B3 · GB5
  assert.match(fn('guideStep'), /!box\.contains\(ae\)\) G\.focusNext = false/);
  assert.match(fn('lookAt'), /^function lookAt\(el, ms\) \{\n    if \(!canMove\(\)\) return;/);
  assert.match(fn('guideAgain'), /gazeHold = 0;\n    eyesTo\(0, 0\);/);
  assert.match(app, /clearTimeout\(sLiveT\);/);
  // CC1 · C1: 넓은 화면의 몽글 무대는 격자 칸 폭을 넘지 않는다.
  const css = readLf('src/reserve.css');
  assert.match(css, /\.ms\{--mh:[^}]*width:calc\(var\(--mh\) \* 900 \/ 1350\);max-width:100%;height:auto;aspect-ratio:900\/1350;/);
  // A4: 공개본에서 꺼내는 녹화는 mp4뿐이다.
  const build = readLf('build.mjs');
  assert.match(build, /if \(ext === 'mp4' && fromPublish\(`reserve\/clips\//);
});

/** 폼 흐름(values · submit · again · goPick · guideDone)을 원본 그대로 가짜 화면 위에서 돌린다. */
function formFlow() {
  const app = readLf('src/app.js');
  assert.match(chunkIn(app, '  const state = {', '\n  };'), /\n    submitted: \{\},/, 'state.submitted');
  const src = [
    chunkIn(app, '  function pickValue()', '  /** 고른 칸에 on을 달고'),
    chunkIn(app, '  async function submit(e)', '  async function share()'),
    chunkIn(app, '  function goPick(', '  /* ───────── 솔리오 안내'),
    chunkIn(app, '  function guideDone()', '  function guideClearPick()'),
  ].join('\n');
  const ui = { focused: null, sent: [], doneShown: null };
  const node = (o = {}) => Object.assign({ hidden: false, focus() { ui.focused = this; }, select() {}, scrollIntoView() {} }, o);
  // 라디오는 한 묶음이라 하나를 고르면 나머지가 풀린다.
  let picked = '';
  const radios = {};
  for (const v of ['world', 'mongle', 'both']) radios[v] = Object.defineProperty({ value: v }, 'checked', { get: () => picked === v, set: on => { if (on) picked = v; else if (picked === v) picked = ''; } });
  const form = node({ elements: { email: { value: '' }, consent: { checked: false } } });
  const els = {
    '#signup': node(), '#form': form, '#done': node({ hidden: true }), '#done-title': node({ id: 'done-title' }), '#f-email': node({ id: 'f-email', checkValidity: () => true }),
    '#sign-t': node({ id: 'sign-t' }), '.rs-sign-say .rs-try': node(), '#send-error': node({ hidden: true }), '#f-submit': node({ disabled: false, textContent: '' }),
  };
  const $ = sel => {
    if (sel === 'input[name="app"]:checked') return Object.values(radios).find(r => r.checked) || null;
    const m = /^input\[name="app"\]\[value="([^"]+)"\]$/.exec(sel);
    return m ? radios[m[1]] || null : els[sel] || null;
  };
  const state = { lang: 'ko', from: 'direct', notice: false, openedAt: 0, sending: false, errors: {}, sendErr: '', share: null, done: null, submitted: {}, resubmit: false, prevEmail: '', userPicked: false };
  const G = { level: 't0', pick: '' };
  const deps = {
    $, state, G, C, PAGE: 'main', FIELDS: ['app', 'email', 'consent'], reduceMotion: true, matchMedia: () => ({ matches: true }),
    T: () => ({ sending: '보내는 중', submit: '보내기', errApp: 'errApp', errEmail: 'errEmail', errConsent: 'errConsent', errTooFast: 'errTooFast', errSend: 'errSend' }),
    interestsFor: A.interestsFor, validate: A.validate, buildPayload: A.buildPayload, guidePick: A.guidePick,
    fetch: async (url, opt) => { ui.sent.push(new URLSearchParams(opt.body).get(C.FORM.body)); },
    showErrors() {}, showShare() {}, markPicked() {}, focusField() {}, live() {}, render() {}, renderDone() { ui.doneShown = state.done; },
    morph() {}, canMorph: () => false,
  };
  const names = Object.keys(deps);
  const run = new Function(...names, `${src}\nreturn { values, submit, again, goPick, guideDone };`)(...names.map(k => deps[k]));
  const fill = (email, consent = true) => { form.elements.email.value = email; form.elements.consent.checked = consent; };
  const send = () => run.submit({ preventDefault() {} });
  const checked = () => picked;
  const showing = () => (els['#done'].hidden ? 'form' : 'done');
  return { run, state, ui, els, radios, form, fill, send, checked, showing };
}

test('재검수(reserve-live-final-20261209-r2) GA2 · GA10: 접수한 앱은 앱별로 보관하고, 다른 앱을 보다가 돌아오면 새 폼 대신 그 완료 판을 되살린다', async () => {
  const f = formFlow();
  const { run, state, ui, els } = f;
  // WORLD 접수
  run.goPick('world', true);
  assert.equal(f.checked(), 'world');
  f.fill('world@x.com');
  await f.send();
  assert.deepEqual(state.done, { email: 'world@x.com', interests: ['world'], pick: 'world' });
  assert.equal(state.submitted.world, state.done);
  assert.equal(state.submitted.mongle, undefined);
  assert.equal(f.showing(), 'done');
  assert.match(ui.sent[0], new RegExp(`관심: ${A.interestRecord(['world'])}\\n`));
  assert.ok(!/다시 등록/.test(ui.sent[0]));
  // 몽글 링크 → 몽글 신청 폼(동의는 풀고 이메일은 그대로)
  run.goPick('mongle', true);
  assert.equal(f.showing(), 'form');
  assert.equal(state.done, null);
  assert.equal(f.checked(), 'mongle');
  assert.equal(f.form.elements.consent.checked, false);
  assert.equal(f.form.elements.email.value, 'world@x.com');
  // 몽글을 보내지 않고 다시 WORLD 링크 → 새 WORLD 폼이 아니라 WORLD 완료 판
  run.goPick('world', true);
  assert.equal(f.showing(), 'done', '새 WORLD 폼을 열지 않는다');
  assert.equal(state.done, state.submitted.world);
  assert.equal(ui.doneShown, state.submitted.world);
  assert.equal(ui.focused, els['#done-title']);
  assert.equal(state.resubmit, false);
  // 다시 몽글 링크 → 몽글 접수 → 다시 WORLD 링크 → WORLD 완료 판(앞서 적은 WORLD 이메일 그대로)
  run.goPick('mongle', true);
  assert.equal(f.showing(), 'form');
  f.fill('mongle@x.com');
  await f.send();
  assert.equal(state.submitted.mongle.email, 'mongle@x.com');
  assert.equal(state.submitted.world.email, 'world@x.com');
  run.goPick('world', true);
  assert.equal(f.showing(), 'done');
  assert.equal(state.done, state.submitted.world);
  assert.equal(state.done.email, 'world@x.com');
  // 다시 몽글 링크 → 몽글 완료 판
  run.goPick('mongle', true);
  assert.equal(f.showing(), 'done');
  assert.equal(state.done, state.submitted.mongle);
  // 지금 열린 완료 판의 앱을 다시 누르면 그대로 완료 제목으로 간다
  ui.focused = null;
  run.goPick('mongle', true);
  assert.equal(state.done, state.submitted.mongle);
  assert.equal(ui.focused, els['#done-title']);
  // 두 앱을 서로 다른 이메일로 접수했으면 「둘 다」는 되살릴 완료 판이 하나가 아니니 폼을 연다
  run.goPick('both', true);
  assert.equal(f.showing(), 'form');
  assert.equal(f.checked(), 'both');
  // 「둘 다」 한 번에 접수하면 두 앱이 같은 완료 기록을 가리키고, 어느 앱으로 돌아와도 그 완료 판이다
  const g = formFlow();
  g.run.goPick('both', true);
  g.fill('both@x.com');
  await g.send();
  assert.equal(g.state.submitted.world, g.state.submitted.mongle);
  assert.deepEqual(g.state.done.interests, ['mongle', 'world']);
  g.state.done = null; g.els['#done'].hidden = true; g.els['#form'].hidden = false;
  g.run.goPick('world', true);
  assert.equal(g.showing(), 'done');
  assert.equal(g.state.done, g.state.submitted.mongle);
});

test('재검수(reserve-live-final-20261209-r2) GA8: 이메일을 고치는 동안 실제로 보낸 앱을 다시 골라 두고, 솔리오 추천이 그 고름을 덮지 못한다', async () => {
  const f = formFlow();
  const { run, state, ui } = f;
  run.goPick('world', true);
  f.fill('wrong@x.com');
  await f.send();
  // 몽글 폼을 열었다가(라디오가 몽글로 바뀜) 보내지 않고 WORLD 완료 판으로 돌아온다
  run.goPick('mongle', true);
  run.goPick('world', true);
  assert.equal(f.checked(), 'mongle', '되살린 완료 판 뒤 라디오는 아직 몽글');
  // 다시 적기: 실제로 보낸 WORLD를 다시 고르고, 사람이 고른 것으로 잠근다
  run.again();
  assert.equal(f.checked(), 'world');
  assert.equal(state.userPicked, true);
  assert.equal(state.resubmit, true);
  assert.equal(state.prevEmail, 'wrong@x.com');
  assert.equal(f.showing(), 'form');
  // 솔리오가 몽글을 추천해도(4급 아래) 고치는 중에는 고름을 바꾸지 않는다. userPicked가 풀려 있어도 resubmit만으로 막는다.
  state.userPicked = false;
  run.guideDone();
  assert.equal(f.checked(), 'world');
  // 고쳐 보내면 같은 WORLD로, 앞 이메일을 적어 보낸다
  f.fill('right@x.com');
  await f.send();
  const body = ui.sent[ui.sent.length - 1];
  assert.match(body, new RegExp(`관심: ${A.interestRecord(['world'])}\\n`));
  assert.match(body, /다시 등록: 앞서 wrong@x\.com로 보낸/);
  assert.equal(state.submitted.world.email, 'right@x.com');
  assert.equal(state.resubmit, false);
  assert.equal(state.prevEmail, '');
  // 고치던 중에 아직 접수하지 않은 다른 앱으로 가면 「다시 등록」 짝을 끊는다
  run.again();
  assert.equal(state.resubmit, true);
  run.goPick('mongle', true);
  assert.equal(state.resubmit, false);
  assert.equal(state.prevEmail, '');
  assert.equal(f.checked(), 'mongle');
  // 고치던 중에 같은 앱(이미 접수)을 누르면 고치기를 접고 그 완료 판을 되살린다
  run.goPick('world', true);
  run.again();
  run.goPick('world', true);
  assert.equal(f.showing(), 'done');
  assert.equal(state.resubmit, false);
  assert.equal(state.done.email, 'right@x.com');
});

/** 몽글 띠(MS · M · m* · walkMongle)를 원본 그대로 가짜 시계와 가짜 WAAPI 위에서 돌린다. */
function mongleBand() {
  const src = chunkIn(readLf('src/app.js'), '  const MS = {', '  /** 화면 언어가 바뀌면');
  let now = 1000, seq = 0;
  const timers = new Map();
  const clock = {
    setTimeout: (fn, ms) => { seq += 1; timers.set(seq, { at: now + (ms || 0), fn }); return seq; },
    clearTimeout: id => { timers.delete(id); },
    tick(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = end;
    },
  };
  const anims = [];
  const elem = (o = {}) => {
    const cls = new Set();
    const e = Object.assign({ style: { setProperty(k, v) { this[k] = v; } }, attrs: {}, cls, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } }, o);
    e.classList = { add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) };
    e.animate = (frames, opts) => { const a = { owner: e, frames, opts, playState: 'running', pause() { this.playState = 'paused'; }, play() { this.playState = 'running'; }, cancel() { this.playState = 'idle'; } }; anims.push(a); return a; };
    e.getAnimations = () => anims.filter(a => a.owner === e && a.playState !== 'idle');
    return e;
  };
  const img = elem(), mo = elem(), ms = elem(), box = elem();
  const days = Array.from({ length: 7 }, () => elem({ addEventListener(type, fn) { this.click = fn; } }));
  const lits = C.DAYS.flatMap(d => d.lit).map(k => elem({ dataset: { lit: k } }));
  const sel = { '#mongle-in': box, '.ms': ms, '.ms-mo': mo, '.bd-pause': elem() };
  let toggle = null, io = null;
  const deps = {
    $: s => (s === 'img' ? img : sel[s] || null), $$: s => (s === '.mi-day' ? days : s === '.ms-lit' ? lits : []), C, reduceMotion: false,
    window: { IntersectionObserver: true }, IntersectionObserver: class { constructor(cb) { io = cb; } observe() {} },
    pauseButton: (b, fn) => { toggle = fn; }, showStage() {}, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, Date: { now: () => now },
  };
  const names = Object.keys(deps);
  const { M, MS } = new Function(...names, `${src}\nwalkMongle();\nreturn { M, MS };`)(...names.map(k => deps[k]));
  const litOn = d => C.DAYS[d - 1].lit.every(k => lits.find(e => e.dataset.lit === k).cls.has('on'));
  const at = d => `${MS.mg[Math.max(1, d) - 1][0]}%`;
  return { M, MS, clock, mo, ms, days, litOn, at, pause: p => toggle(p), see: v => io([{ isIntersecting: v }]) };
}

test('재검수(reserve-live-final-20261209-r2) GA3 · GA9: 몽글은 멈추면 걷던 자리에 서고, 이으면 남은 길을 걷고, 날을 누르면 걷기를 끊고 그날로 간다', () => {
  const h = mongleBand();
  const { M, clock } = h;
  const SEG = 420;
  assert.equal(M.d, 0);
  assert.equal(h.mo.style.left, h.at(0));
  h.see(true); // 첫 아침에서 0.5초 뒤 첫날
  clock.tick(500);
  assert.equal(M.d, 0, '첫날 간판을 켜기 전까지는 첫 아침으로 둔다');
  // 첫날 간판을 켜기 전에 멈췄다 이어도 첫날 간판이 빠지지 않는다
  h.pause(true);
  clock.tick(5000);
  assert.equal(h.litOn(1), false);
  h.pause(false); // 첫 아침(mSet(0))에서 0.5초 뒤 첫날을 처음부터
  assert.equal(M.d, 0);
  clock.tick(500 + 900);
  assert.equal(M.d, 1);
  assert.ok(h.litOn(1));
  // 둘째 날 걷기: 도착점으로 미리 옮기지 않고, 끝 자리를 붙드는 걷기를 M.walk에 둔다
  clock.tick(2200);
  const w2 = M.walk;
  assert.ok(w2 && w2.d === 2);
  assert.equal(M.d, 2);
  assert.equal(h.mo.style.left, h.at(1), '걷기 전에 도착점으로 옮겨 두지 않는다');
  const dur2 = SEG * (h.MS.road[2].length - 1);
  assert.deepEqual([w2.anim.opts.duration, w2.anim.opts.fill], [dur2, 'forwards']);
  assert.ok(w2.hop && w2.hop.owner !== w2.anim.owner, '폴짝은 몽글 그림에');
  // 걷는 중 멈추기: 그 자리에 서고 남은 시간을 적어 둔다
  clock.tick(500);
  h.pause(true);
  assert.deepEqual([w2.anim.playState, w2.hop.playState], ['paused', 'paused']);
  assert.equal(w2.left, dur2 + 120 - 500);
  assert.equal(M.run, false);
  assert.equal(h.mo.style.left, h.at(1), '멈추면 도착점으로 순간이동하지 않는다');
  clock.tick(10000);
  assert.equal(M.walk, w2, '멈춘 동안 걷기를 끝내지 않는다');
  assert.equal(h.litOn(2), false);
  // 이어 보기: 남은 만큼만 더 걷고 도착한다
  h.pause(false);
  assert.deepEqual([w2.anim.playState, w2.hop.playState], ['running', 'running']);
  clock.tick(w2.left - 1);
  assert.equal(M.walk, w2);
  clock.tick(1);
  assert.equal(M.walk, null);
  assert.equal(h.mo.style.left, h.at(2), '도착하면 인라인 자리를 도착점에 둔다');
  assert.deepEqual([w2.anim.playState, w2.hop.playState], ['idle', 'idle'], '자리를 둔 뒤에 걷기를 끊는다');
  assert.ok(h.litOn(2));
  // 걷지 않는 사이에 멈췄다 풀면 0.7초 뒤 다음 날로 간다
  clock.tick(100);
  h.pause(true);
  h.pause(false);
  clock.tick(699);
  assert.equal(M.walk, null);
  clock.tick(1);
  // 셋째 날 걷기 중 화면 밖 → 다시 보임: 그 자리에서 이어 걷는다
  const w3 = M.walk;
  assert.equal(w3.d, 3);
  clock.tick(300);
  h.see(false);
  assert.equal(w3.anim.playState, 'paused');
  clock.tick(4000);
  assert.equal(M.walk, w3);
  h.see(true);
  assert.equal(w3.anim.playState, 'running');
  clock.tick(SEG * (h.MS.road[3].length - 1) + 120 - 300);
  assert.equal(M.walk, null);
  assert.ok(h.litOn(3));
  // 넷째 날 걷기 중 여섯째 날을 누르면 걷기를 끊고 바로 그날 모습으로 간다
  clock.tick(1900);
  const w4 = M.walk;
  assert.equal(w4.d, 4);
  clock.tick(200);
  h.days[5].click();
  assert.equal(M.walk, null);
  assert.deepEqual([w4.anim.playState, w4.hop.playState], ['idle', 'idle']);
  assert.equal(M.d, 6);
  assert.equal(h.mo.style.left, h.at(6));
  assert.ok([1, 2, 3, 4, 5, 6].every(h.litOn));
  assert.equal(h.days[5].attrs['aria-current'], 'true');
  clock.tick(2599);
  assert.equal(h.mo.style.left, h.at(6), '끊긴 걷기의 도착 타이머가 남지 않는다');
  assert.equal(M.walk, null);
  clock.tick(1);
  const w7 = M.walk;
  assert.equal(w7.d, 7);
  // 다 걸은(finished) 걷기는 멈추거나 다시 틀지 않는다 — 다시 틀면 처음 자리로 되감긴다
  const dur7 = SEG * (h.MS.road[7].length - 1);
  clock.tick(dur7);
  w7.anim.playState = 'finished';
  w7.hop.playState = 'finished';
  h.pause(true);
  h.pause(false);
  assert.deepEqual([w7.anim.playState, w7.hop.playState], ['finished', 'finished']);
  clock.tick(120);
  assert.equal(M.walk, null);
  assert.equal(h.mo.style.left, h.at(7));
  assert.ok(h.litOn(7));
  clock.tick(900);
  assert.ok(h.ms.cls.has('all'));
});

test('재검수(reserve-live-final-20261209-r2) GA1 · GA5: 빌드에 필요한 새 그림 16장과 화면 점검 스크립트 둘이 모두 존재하고 Git에 추적된다', () => {
  const build = readLf('build.mjs');
  const m = build.match(/const MEDIA = \[([^\]]+)\]/);
  assert.ok(m, 'build.mjs MEDIA 목록');
  const media = [...m[1].matchAll(/'([^']+)'/g)].map(x => `src/img/${x[1]}`);
  assert.equal(media.length, 16);
  const required = [...media, 'src/solio-orb.py', 'panels/README.md', 'qa/두칸.cjs', 'qa/띠.cjs'];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(__dirname, rel)), `파일 없음: ${rel}`);
  }
  const repoRoot = path.resolve(__dirname, '../..');
  if (fs.existsSync(path.join(repoRoot, '.git'))) {
    const repoPaths = required.map(rel => `experiences/synk-reserve/${rel}`);
    const r = spawnSync('git', ['ls-files', '--error-unmatch', '--', ...repoPaths], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(r.status, 0, `Git 미추적 파일 있음: ${(r.stderr || r.stdout || '').trim()}`);
  }
});
