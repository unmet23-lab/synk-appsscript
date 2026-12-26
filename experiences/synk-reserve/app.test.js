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

// 홈페이지 문의 구글 폼의 주소와 질문 번호. 폼을 새로 만들지 않는 한 바뀌지 않고, 하나라도 다르면 등록이 조용히 거절된다.
const FORM_FIELDS = {
  action: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse',
  email: 'emailAddress',
  type: 'entry.1425474537',
  body: 'entry.1372278933',
  consent: 'entry.1000387687',
  consentValue: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
};
const FORM_PAGE_OPTIONS = {
  // 홈페이지 문의 구글 폼(2026-10-23 현행 분류)의 최종 선택지 글.
  type: ['LAB · 한국어 교육', 'SHIFT · 학교·기업·기관 AI 강의', 'SHIFT · AI 강사·진로 강사 에이전시', 'SHIFT · AI 업무 자동화', 'PATH · 유학·취업 연계', 'PULSE · 제작 협업·작품 이용·광고', '출시 소식 문의'],
  consent: ['위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'],
};

test('폼 고정 값은 구글 폼 선택지 글과 같고, 주소와 질문 번호는 홈페이지 문의 폼 그대로다', () => {
  assert.ok(FORM_PAGE_OPTIONS.type.includes(C.FORM.typeValue));
  assert.ok(FORM_PAGE_OPTIONS.consent.includes(C.FORM.consentValue));
  // 화면 동의 글은 이 쪽의 목적(출시 안내)을 밝히고, 기록은 폼의 고정 선택지 글이다.
  assert.match(C.ko.consent, /출시 안내를 위한 개인정보 수집·이용에 동의합니다/);
  assert.ok(!/문의 답변/.test(C.ko.consent));
  for (const [k, value] of Object.entries(FORM_FIELDS)) assert.equal(C.FORM[k], value, k);
});

/** 앱 이름을 뺀 글(이름 속 숫자를 약속으로 읽지 않게). */
const withoutNames = text => [C.NAMES.mongle, C.NAMES.world].flatMap(n => [n.ko, n.en, ...Object.values(n.mn)]).reduce((t, n) => t.split(n).join(''), String(text));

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
  // 몽글은 2027년 2월 출시(12-07 유호님 「27년 2월」, 앱 전략 세션이 결정에 적음), SYNK LEVEL은 2027년 2월 정식 출시(결정 11-21 · 12-04)이고 4급 과정의 첫 두 주는 synk.im/level/에서 먼저 열었다(12-22 재설계).
  // 앱 이름 「SYNK HANGUL 365」의 365는 약속이 아니라 이름이라 빼고 본다(12-17).
  for (const l of C.LANGS) {
    for (const k of ['mongleSay', 'doneMongle', 'doneBoth', 'signLead']) assert.ok(!/20\d\d|365|1년|one year|a year|нэг жил/i.test(withoutNames(C[l][k])), `${l}.${k}: ${C[l][k]}`);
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
    'name-card-mn.webp': [1080, 684],
    'world-drama.webp': [1296, 1728], 'mg-street.webp': [1024, 1536], 'mg-ga.webp': [183, 216], 'mg-bang.webp': [174, 216], 'mg-mongle.webp': [348, 355], 'solio-orb.webp': [576, 576],
    // 몽글의 하루 띠의 동네 길(panels/mongle-street.py)
    'ms-street.webp': [900, 1350], 'ms-mongle.webp': [158, 132], 'ms-ga.webp': [124, 114], 'ms-bang.webp': [121, 123], 'ms-ppang.webp': [115, 106], 'ms-kkot.webp': [104, 111],
    'ms-keopi.webp': [160, 90], 'ms-ramyeon.webp': [160, 92], 'ms-chaek.webp': [99, 98], 'ms-hakgyo.webp': [138, 81],
  };
  for (const [f, wh] of Object.entries(sizes)) assert.deepEqual(webpSize(path.join(__dirname, 'src/img', f)), wh, f);
  for (const m of html.matchAll(/<img [^>]*src="img\/([^"]+)" width="(\d+)" height="(\d+)"/g)) assert.deepEqual(sizes[m[1]], [+m[2], +m[3]], `${m[1]} 크기 속성`);
  for (const m of html.matchAll(/"img\/([^"]+)"/g)) assert.ok(sizes[m[1]], `부르는 그림 ${m[1]}`);
  assert.ok(fs.statSync(path.join(__dirname, 'src/img/ms-street.webp')).size < 180 * 1024, 'ms-street.webp 크기');
  // 두 칸의 소개 줄은 휴대폰에서 flex다. 글을 안쪽 span 하나에 담아야 몽골어의 「4-р」 묶음이 따로 칸이 되어 소개가 세 토막으로 갈리지 않는다(12-25).
  assert.equal((html.match(/<small><span data-t="(?:world|mongle)Kicker">[^<]+<\/span><\/small>/g) || []).length, 2);
  assert.ok(fs.statSync(path.join(__dirname, 'src/img/name-card-mn.webp')).size < 60 * 1024, 'name-card-mn.webp 크기');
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

test('솔리오 안내(12-07, 갈래는 12-22): 3급부터는 SYNK LEVEL, 그 아래는 SYNK HANGUL 365를 추천하고, 세 언어에 묻고 답하는 글이 다 있다', () => {
  for (const [lv, pick] of [['t0', 'mongle'], ['t1', 'mongle'], ['t3', 'world'], ['t4', 'world'], ['', 'mongle']]) assert.equal(A.guidePick(lv), pick, lv);
  assert.equal(A.guideWhyKey('world', 't3', 'out'), 'world-t3');
  // 켜기: 첫 쪽에서만, ?guide=0이면 두 칸 판, ?guide=1이면 켬. 솔리오 쪽(/reserve/solio/)에는 없다.
  assert.equal(A.guideOn('?guide=0', 'main'), false);
  assert.equal(A.guideOn('?guide=1', 'main'), true);
  assert.equal(A.guideOn('', 'main'), Boolean(C.GUIDE.on));
  assert.equal(A.guideOn('?guide=1', 'solio'), false);
  // 앱을 고르고 온 사람(synk.im/level/)에게는 묻지 않고, 그 앱을 고른 채 폼부터 보인다. 모르는 값은 버린다.
  for (const [q, app] of [['?app=world', 'world'], ['?from=level-hangul&app=mongle&lang=mn', 'mongle'], ['?app=solio', ''], ['?app=both', ''], ['?app=', ''], ['', '']]) {
    assert.equal(A.wantedApp(q), app, q);
    assert.equal(A.guideOn(q, 'main'), app ? false : Boolean(C.GUIDE.on), q);
  }
  const whyKeys = new Set();
  for (const lv of ['t0', 't1', 't3', 't4']) for (const pl of ['kr', 'soon', 'out', '']) whyKeys.add(A.guideWhyKey(A.guidePick(lv), lv, pl));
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
    assert.ok(!/20\d\d|365|1년|one year|a year|нэг жил/i.test(withoutNames(all)), `${l}: 기간 · 날짜 약속`);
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

test('앱 이름은 copy.js NAMES 한 곳에서 바뀌고(12-07 「synk world 이름만 바꾸면 되겠다」 · 12-09 「미리 서울로 해」 · 12-17 SYNK HANGUL 365와 SYNK LEVEL), 기록 값과 주소는 그대로다', () => {
  // 회사 서버가 앱마다 세는 기록 값은 이름이 바뀌어도 그대로다.
  assert.deepEqual(C.APPS.map(a => [a.id, a.record]), [['mongle', '몽글 앱'], ['world', 'SYNK WORLD']]);
  for (const l of C.LANGS) for (const a of C.APPS) assert.equal(a[l], l === 'mn' ? C.NAMES[a.id].mn.base : C.NAMES[a.id][l], `${a.id}.${l}`);
  assert.equal(C.ko.h1, `한국어 학습 앱 ${C.nameIn('{mongle:과/와}', 'ko')} ${C.NAMES.world.ko} 사전예약`);
  // 한국어 조사는 이름의 받침을 따른다. 두 이름 모두 한글로 끝나지 않아 koFinal을 따른다(싱크 한글 삼육오 → 와 · 가 · 야, 싱크 레벨 → 과 · 이 · 이야).
  assert.equal(C.nameIn('{mongle:과/와} {mongle:이/가} {mongle:이야/야}', 'ko'), 'SYNK HANGUL 365와 SYNK HANGUL 365가 SYNK HANGUL 365야');
  assert.equal(C.nameIn('{world:과/와} {world:이/가} {world:이야/야}', 'ko'), 'SYNK LEVEL과 SYNK LEVEL이 SYNK LEVEL이야');
  assert.equal(C.NAMES.world.en, 'SYNK LEVEL');
  assert.equal(C.NAMES.mongle.en, 'SYNK HANGUL 365');
  assert.equal(C.nameIn('{world.acc} {world.gen}', 'mn'), 'SYNK LEVEL-ийг SYNK LEVEL-ийн');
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
    for (const name of new Set(['SYNK WORLD', '몽글 앱', '나의 서울 드라마', '미리 서울', C.NAMES.world.ko, C.NAMES.world.en, C.NAMES.mongle.ko, C.NAMES.mongle.en])) assert.ok(!body.includes(name), `${file}에 이름 글자 「${name}」`);
  }
  assert.match(og, /<b>\{world\}<\/b>[\s\S]*<b>\{mongle\}<\/b>/);
  assert.deepEqual([...og.matchAll(/<div class="when">([^<]*)<\/div>/g)].map(m => m[1]), [C.ko.worldWhen, C.ko.mongleWhen], '링크 미리보기의 여는 때가 쪽의 글과 같다');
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

test('이름 카드 칸은 머리말에서 로고 줄 바로 앞에 숨겨 두고 꼬리 없는 주소로 연결한다', () => {
  const html = readLf('src/index.html').replace(/<!--[\s\S]*?-->/g, '');
  const head = chunkIn(html, '<header class="rs-head">', '</header>');
  assert.ok(html.indexOf('</header>') < html.indexOf('<div class="tri">'));
  assert.equal(html.match(/id="rs-name-card-panel"/g)?.length, 1);
  const panel = head.match(/<a ([^>]*\bid="rs-name-card-panel"[^>]*)>([\s\S]*?)<\/a>\s*<div class="rs-nav">/);
  assert.ok(panel, '이름 카드 칸 바로 다음에 로고 줄이 온다');
  const [, attrs, body] = panel;
  assert.match(attrs, /\bclass="rs-nc"/); // .tri의 .pn으로 다루지 않는다.
  assert.match(attrs, /\bhref="https:\/\/synk\.im\/korean\/name\/"/);
  assert.match(attrs, /\blang="mn"/);
  assert.match(attrs, /(?:^|\s)hidden(?:\s|$)/);
  assert.match(body, /<span class="rs-nc-k">\s*<span>Хангыль нэрийн карт<\/span>\s*<span class="arr" aria-hidden="true">→<\/span>\s*<\/span>/);
  assert.match(body, /<strong class="rs-nc-t">Өөрийн нэрийг солонгос үсгээр<\/strong>/);
  assert.match(body, /<img class="rs-nc-img" src="img\/name-card-mn\.webp" width="1080" height="684" alt="" loading="lazy" decoding="async"/);
  const css = readLf('src/reserve.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/\.rs-nc\s*\{([^{}]*)\}/g)].map(m => m[1]).join('\n');
  assert.match(rules, /border-radius\s*:\s*26px\b/);
  assert.match(css, /\.rs-nc\[hidden\]\s*\{[^}]*display\s*:\s*none\b/);
  assert.doesNotMatch(rules, /animation|gradient|text-decoration\s*:\s*[^;]*underline/i);
});

test('이름 카드 그림은 어느 폭에서도 한글 이름과 몽골어 이름을 자르지 않는다', () => {
  // 그림(1080x684)에서 글자가 있는 높이는 168~515다. 폭에 맞춰 커지고 높이는 묶여 있어, 넓어질수록 위아래가 잘린다(태블릿 세로에서 이름이 반만 보였다)
  const css = readLf('src/reserve.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const img = css.match(/\n\.rs-nc-img\s*\{([^{}]*)\}/)?.[1] || '';
  const wide = css.match(/@media \(min-width: ([\d.]+)px\) \{\s*\.rs-nc \{[^{}]*display: grid;[\s\S]*?\.rs-nc-img \{([^{}]*)\}/);
  assert.ok(wide, '넓은 화면에서 그림을 글 옆에 두는 규칙');
  const px = (rule, key) => Number(rule.match(new RegExp(`(?:^|[\\s;])${key}:\\s*(\\d+)px`))?.[1]);
  const cut = (w, h) => {
    const k = Math.max(w / 1080, h / 684), off = (684 * k - h) / 2;
    return Math.max(0, off - 168 * k, 515 * k - off - h);
  };
  assert.equal(cut(px(wide[2], 'width'), px(wide[2], 'height')), 0);
  // 칸 바깥 여백 10px, 테두리 1px, 안쪽 여백 20px이 양쪽에 있다
  for (let vw = 320; vw < Number(wide[1]); vw++) assert.equal(cut(vw - 62, px(img, 'height') - 2), 0, `폭 ${vw}px`);
});

test('이름 카드 칸과 띠는 들어온 곳, 언어와 쪽에 따라 하나만 보이거나 둘 다 숨는다', () => {
  for (const [from, mnPanel, mnRibbon] of [
    ['ig-synkmn', true, false], ['ig-reels', true, false], ['ig-', true, false],
    ['direct', false, true], ['synk-mn', false, true], ['ig', false, true],
    ['other-ig-reels', false, true], [null, false, true], ['name-hangul', false, false],
  ]) {
    for (const lang of ['mn', 'ko', 'en']) for (const page of ['main', 'solio']) {
      const shown = [A.showNameCardPanel(lang, from, page), A.showNameCardRibbon(lang, from, page)];
      assert.deepEqual(shown, lang === 'mn' && page === 'main' ? [mnPanel, mnRibbon] : [false, false],
        [lang, from, page].join('/'));
    }
  }
});

function nameCardFixture({ href = 'https://synk.im/reserve/?from=ig-synkmn&lang=mn', doc = {}, storage, visit = {}, fail = false } = {}) {
  const loads = [], posts = [], data = new Map();
  storage ??= { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const win = { location: { href }, sessionStorage: storage };
  const visitAsset = '/assets/v10/visit-count.js?v=test';
  const mod = {
    FORM: { action: 'https://example.test/record', record: 'entry.test' },
    pageOf: url => new URL(url).pathname, counting: (w, d) => w === win && d === doc, ...visit,
  };
  const load = async url => {
    loads.push(url);
    if (fail) throw new Error('offline');
    return mod;
  };
  const post = async (url, options) => { posts.push({ url, options }); };
  const create = more => A.createNameCardTracker({
    doc, win, visitAsset, load, post, fetch: post, getHref: () => href, href, storage, sessionStorage: storage, ...more,
  });
  return { create, loads, posts, data, visitAsset };
}

// warm이 Promise를 돌려주지 않는 경우에도 load의 후속 처리가 끝난 뒤 판정한다.
async function finishWarm(...calls) {
  await Promise.all(calls);
  await new Promise(setImmediate);
}

test('synk.im 밖에서는 이름 카드 방문 자산을 받거나 누름을 보내지 않는다', async () => {
  for (const href of ['http://localhost/reserve/', 'https://evil-synk.im/reserve/']) {
    const f = nameCardFixture({ href }), tracker = f.create();
    await finishWarm(tracker.warm());
    assert.equal(tracker.send(), 'skip', href);
    assert.deepEqual(f.loads, []);
    assert.deepEqual(f.posts, []);
  }
});

test('이름 카드 방문 자산은 한 번만 받고 같은 탭에서 열기는 익명으로 한 번만 보낸다', async () => {
  const f = nameCardFixture(), tracker = f.create();
  assert.equal(tracker.send(), 'skip');
  assert.deepEqual(f.posts, []);
  await finishWarm(tracker.warm(), tracker.warm());
  assert.deepEqual(f.loads, [f.visitAsset]);
  assert.equal(tracker.send(), 'sent');
  assert.equal(f.posts.length, 1);
  const { url, options } = f.posts[0];
  assert.equal(url, 'https://example.test/record');
  const { body, ...request } = options;
  assert.deepEqual(request, { method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' });
  assert.ok(body instanceof URLSearchParams);
  assert.deepEqual([...body.keys()], ['entry.test']);
  assert.deepEqual(JSON.parse(body.get('entry.test')), { 판: 'action-v1', 쪽: '/reserve/', 행동: 'reserve_name_card_open' });
  assert.equal(f.data.get('synk.reserve.name_card_open.sent'), '1');
  assert.equal(tracker.send(), 'skip');
  const back = f.create();
  await finishWarm(back.warm());
  assert.equal(back.send(), 'skip');
  assert.equal(f.posts.length, 1);
});

test('등록을 마친 기록은 이름 카드 열기와 따로 한 번 가고, 이메일도 고른 앱도 싣지 않는다', async () => {
  const f = nameCardFixture(), card = f.create();
  const make = () => f.create({ action: 'reserve_signup_done', sentKey: 'synk.reserve.signup_done.sent' });
  const signup = make();
  await finishWarm(card.warm(), signup.warm());
  assert.deepEqual([card.send(), signup.send(), signup.send()], ['sent', 'sent', 'skip']);
  assert.deepEqual(f.posts.map(p => JSON.parse(p.options.body.get('entry.test'))), ['reserve_name_card_open', 'reserve_signup_done'].map(행동 => ({ 판: 'action-v1', 쪽: '/reserve/', 행동 })));
  for (const p of f.posts) assert.deepEqual([...p.options.body.keys()], ['entry.test']);
  const back = make();
  await finishWarm(back.warm());
  assert.equal(back.send(), 'skip', '같은 탭에서 두 번 세지 않는다');
  assert.equal(f.posts.length, 2);
});

test('탭 저장소를 읽거나 쓸 수 없어도 이름 카드 열기를 한 번 보낸다', async () => {
  const blocked = () => { throw new Error('blocked'); };
  const f = nameCardFixture({ storage: { getItem: blocked, setItem: blocked } }), tracker = f.create();
  await finishWarm(tracker.warm());
  assert.equal(tracker.send(), 'sent');
  assert.equal(tracker.send(), 'skip');
  assert.equal(f.posts.length, 1);
});

test('방문 자산을 받기 전이나 받지 못했을 때, 방문을 세지 않는 화면에서는 이름 카드 열기를 보내지 않는다', async () => {
  for (const opts of [
    { fail: true }, { doc: { prerendering: true } }, { visit: { counting: () => false } },
    { visit: { pageOf: () => '/korean/name/' } }, { visit: { FORM: { record: 'entry.test' } } },
    { visit: { FORM: { action: 'https://example.test/record' } } },
  ]) {
    const f = nameCardFixture(opts), tracker = f.create();
    await finishWarm(tracker.warm());
    if (opts.fail) assert.deepEqual(f.loads, [f.visitAsset]);
    assert.equal(tracker.send(), 'skip');
    assert.deepEqual(f.posts, []);
    assert.equal(f.data.size, 0);
  }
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
  // 계정 기능: 내 사진, 그리고 내 길의 「내 4급」 줄(학교를 여는 앱 전용 길 — 체험에는 학교가 없어 줄이 숨는다),
  // 내 길의 2화부터 5화 칸(로그인한 계정이나 로그인 안내가 있는 앱 전용 길이라 1화뿐인 체험에는 없다). roadName은 5화부터 7화를 하고 돌아온 뒤에만 읽는 지금 길 이름이다
  const account = ['photo', 'openPhoto', 'keep4', 'ep2', 'ep3', 'ep4', 'ep5', 'roadName'];
  // 이야기 틀이 부르는 통로 칸
  const asked = [...new Set([...read('seoul-arrival/app.mjs').matchAll(/HOST\??\.([A-Za-z][A-Za-z0-9]*)/g)].map(m => m[1]))];
  assert.ok(asked.length >= 8);
  for (const name of asked) assert.equal(has(block, name), !account.includes(name), `HOST.${name}`);
  // 앱 host에 있는 칸 = 이 쪽의 칸 + 계정 기능
  const entry = read('synk-world-app/seoul-entry.mjs');
  const app = entry.slice(entry.indexOf('const host=Object.freeze({'), entry.indexOf('function installHost'));
  for (const name of ['ready', 'reduced', 'insets', 'save', 'prepareEpisode', 'openEpisode', 'front', 'leave', ...account]) assert.ok(has(app, name), `앱 host.${name}`);
  // 두 틀이 부모에서 찾는 통로 이름 — 새 이름이 생기면 이 쪽에도 둘지 정한다(앞 셋은 계정 기록 · 동아리장 · 오늘 한 장이라, SYNKStoryHost는 2화의 저장 통로(로그인한 계정만)라 두지 않는다)
  const hooks = new Set();
  for (const rel of ['seoul-arrival/app.mjs', 'seoul-arrival/club-call.mjs', 'drama/pilot/pilot.mjs', 'drama/pilot/learning-entry.cjs', 'drama/pilot/today/gather.mjs', 'drama/pilot/today/screen.mjs', 'drama/pilot/story/screen.mjs'])
    for (const m of read(rel).matchAll(/parent\.(SYNK[A-Za-z]+)/g)) hooks.add(m[1]);
  assert.deepEqual([...hooks].sort(), ['SYNKDramaHost', 'SYNKFrontClub', 'SYNKLearningHost', 'SYNKSeoulHost', 'SYNKStoryHost', 'SYNKTodayHost']);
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
    const appNames = ['미리 서울', '몽글의 하루', '나의 서울 드라마', 'Mongle', 'Miri Seoul', 'Seoul Drama', C.NAMES.mongle.ko, C.NAMES.mongle.en, C.NAMES.world.ko, C.NAMES.world.en].filter(Boolean);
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
  for (const name of ['goPick', 'again', 'enter', 'syncRadios', 'appPick', 'formInput', 'submit', 'guideDone', 'mStep', 'mAnims', 'mPause', 'mResume', 'mStop', 'walkMongle']) assert.equal(fnIn(lf(crlf), name), fn(name), name);
  // GB1 · GA8: 보내는 동안, 이메일을 고치는 동안, 하나라도 접수한 뒤에는 솔리오 추천이 폼의 고름을 바꾸지 않는다.
  assert.match(fn('guideDone'), /if \(!state\.userPicked && !state\.done && !state\.sending && !state\.resubmit && !Object\.keys\(state\.submitted\)\.length\)/);
  // GB2: 이미 골라진 칸을 다시 눌러도(값이 같아 input · change가 안 난다) 사람이 고른 것으로 친다. 칸 누르기와 input · change는 모두 appPick을 거친다.
  assert.match(fn('start'), /\$\('\.rs-apps'\)[\s\S]*?addEventListener\('click', e => \{ const l = e\.target && e\.target\.closest && e\.target\.closest\('\.rs-app'\); if \(l\) appPick\(\$\('input', l\)\); \}\)/);
  assert.match(fn('start'), /addEventListener\('input', formInput\);\n\s*\$\('#form'\)\.addEventListener\('change', formInput\);/);
  assert.match(fn('appPick'), /if \(!r \|\| r\.name !== 'app' \|\| state\.sending \|\| r\.disabled\) return true;\n    state\.userPicked = true;/);
  // GB3: 날을 누르면 무대의 스크립트 움직임을 바로 끊는다. 멈추기 · 화면 밖은 끊지 않고 그 자리에 세운다(GA3 · GA6 · GA9, 아래 시험이 돌려 본다).
  const stop = fn('mStop');
  assert.match(stop, /clearTimeout\(M\.t\)/);
  assert.match(stop, /M\.walk = null;/);
  assert.match(stop, /if \(!mCss\(a\)\) \{ if \(a\.cancel\) a\.cancel\(\); continue; \}/);
  assert.match(stop, /if \(a\.playState === 'paused' && a\.play\) a\.play\(\);/);
  assert.ok(!stop.includes('.finish('), 'finish()는 다른 날을 누를 때 앞 목적지로 먼저 튀므로 쓰지 않는다');
  const walk = fn('walkMongle');
  assert.match(walk, /b\.addEventListener\('click', \(\) => \{ mStop\(\); mSet\(k \+ 1\)/, '날 누르기');
  assert.match(walk, /if \(paused\) mPause\(\); else mResume\(700\);/, '멈추기');
  assert.match(walk, /if \(!M\.seen\) mPause\(\); else if \(!M\.run && !M\.paused\) mResume\(\);/, '화면 밖');
  // mStop이 실제로 몽글 · 그 그림 · 간판의 스크립트 움직임을 모두 끊고, 무대의 CSS 전환(가게 둘레 빛)은 남기는지 돌려 본다.
  const cancelled = [];
  const anim = n => ({ cancel: () => cancelled.push(n) });
  const img = { getAnimations: () => [anim('img-hop')] };
  const M = { t: 0, walk: {}, ms: { getAnimations: () => [{ transitionProperty: '--sx', cancel: () => cancelled.push('ms-spot') }] }, mo: { getAnimations: () => [anim('mo-walk')] }, lits: { ga: { getAnimations: () => [anim('lit-pop')] } } };
  new Function('M', '$', `${chunkIn(app, '  function mAnims()', '  /** 멈추기 · 화면 밖')}\n  ${stop}\n  }\n  mStop();`)(M, () => img);
  assert.deepEqual(cancelled.sort(), ['img-hop', 'lit-pop', 'mo-walk']);
  assert.equal(M.walk, null);
  // GC1 · GA2 · GA4: 칸을 누르면 앱별 접수 기록으로 판단하고, 화면은 enter 하나로만 바꾼다. 접수한 앱이면 그 완료 판, 아니면 그 앱의 새 폼.
  const pick = fn('goPick');
  assert.match(pick, /if \(state\.sending\) \{ go\(null\); return; \}/);
  assert.match(pick, /const hit = interestsFor\(PAGE, pick\)\.find\(x => state\.submitted\[x\]\);\n    if \(hit\) \{ enter\('done', state\.submitted\[hit\]\); go\(\$\('#done-title'\)\); return; \}/);
  assert.ok(pick.indexOf("enter('form', pick);") > pick.indexOf('if (hit)'), '접수하지 않은 앱일 때만 새 폼을 연다');
  assert.ok(!/\.hidden\s*=|\.checked\s*=|state\.(done|share|resubmit|resubmitTarget|prevEmail|sendErr|errors)\s*=/.test(pick), 'goPick은 화면과 상태를 직접 바꾸지 않는다');
  assert.ok(!/elements\.email\.value\s*=/.test(pick), '이메일 칸 값은 그대로 둔다');
  // enter: 보내는 동안은 아무것도 바꾸지 않고, 화면마다 실패 안내 · 오류 · 정정 표시를 한꺼번에 정하며, 접수 뒤 새 폼은 동의를 푼다.
  const ent = fn('enter');
  assert.match(ent, /^function enter\(view, target\) \{\n    if \(state\.sending\) return;/);
  assert.equal((ent.match(/sendErr: ''/g) || []).length, 3, '세 화면 모두 실패 안내를 지운다');
  assert.ok(ent.includes('errors: fresh ? {} : state.errors'), '새 폼 전환 시 앞 화면에서 왔으면 오류를 지우고 같은 폼이면 남은 오류를 유지한다');
  assert.ok(ent.includes('if (fresh && f.elements && f.elements.consent) f.elements.consent.checked = false;'), '새 폼의 동의 풀기');
  assert.ok(ent.includes('f.elements.email.value = state.prevEmail;'), '정정 폼의 이메일 칸');
  assert.match(fn('again'), /if \(state\.sending \|\| !state\.done\) return;\n    enter\('fix', state\.done\);/);
  // 판정 자체: 고른 칸의 앱 가운데 이미 접수한 것이 하나라도 있는지(「둘 다」는 접수한 앱과 겹치면 새로 접수하지 않는다)
  const hitOf = (sub, p) => A.interestsFor('main', p).find(x => sub[x]);
  assert.equal(hitOf({ mongle: 1 }, 'mongle'), 'mongle');
  assert.equal(hitOf({ mongle: 1 }, 'world'), undefined);
  assert.equal(hitOf({ world: 1 }, 'both'), 'world');
  assert.equal(hitOf({}, 'both'), undefined);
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

/** 폼 흐름(values · syncRadios · enter · submit · again · goPick · appPick · formInput · guideDone)을 원본 그대로 가짜 화면 위에서 돌린다.
 *  보내기 응답은 net.mode로 고른다: ok(바로 접수) · fail(보내기 실패) · hold(붙잡아 두고 net.pending의 ok() · fail()로 손수 푼다).
 *  type · tick · clickRadio · tapAgain · press · settle · lang은 사람이 화면에서 하는 일 그대로다(숨은 폼 · 잠긴 칸은 누를 수 없다). */
function formFlow() {
  const app = readLf('src/app.js');
  const stateSrc = chunkIn(app, '  const state = {', '\n  };');
  assert.match(stateSrc, /\n    submitted: \{\},/, 'state.submitted');
  assert.match(stateSrc, /\n    resubmitTarget: null,/, 'state.resubmitTarget');
  const src = [
    chunkIn(app, '  function pickValue()', '  /** 고른 칸에 on을 달고'),
    chunkIn(app, '  async function submit(e)', '  async function share()'),
    chunkIn(app, '  function goPick(', '  /* ───────── 솔리오 안내'),
    chunkIn(app, '  function guideDone()', '  function guideClearPick()'),
  ].join('\n');
  const ui = { focused: null, scrolled: 0, sent: [], reqs: [], doneShown: null, signups: 0 };
  const net = { mode: 'ok', pending: [] };
  const node = (o = {}) => Object.assign({ hidden: false, focus() { ui.focused = this; }, select() {}, scrollIntoView() { ui.scrolled += 1; } }, o);
  // 라디오는 한 묶음이라 하나를 고르면 나머지가 풀린다.
  let picked = '';
  const radios = {};
  for (const v of ['world', 'mongle', 'both']) radios[v] = Object.defineProperty({ name: 'app', value: v, disabled: false }, 'checked', { get: () => picked === v, set: on => { if (on) picked = v; else if (picked === v) picked = ''; } });
  // 이메일 칸은 폼의 elements.email이자 #f-email이다(실제 화면처럼 한 칸).
  const email = node({ id: 'f-email', name: 'email', value: '', disabled: false, checkValidity() { return A.validEmail(this.value); } });
  const consent = node({ id: 'f-consent', name: 'consent', checked: false, disabled: false });
  const form = node({ elements: { email, consent } });
  const els = {
    '#signup': node(), '#form': form, '#done': node({ hidden: true }), '#done-title': node({ id: 'done-title' }), '#done-body': node({ textContent: '' }), '#f-email': email, '#f-consent': consent,
    '#sign-t': node({ id: 'sign-t' }), '.rs-sign-say .rs-try': node(), '#send-error': node({ hidden: true, textContent: '' }), '#f-submit': node({ disabled: false, textContent: '' }),
  };
  const $ = sel => {
    if (sel === 'input[name="app"]:checked') return Object.values(radios).find(r => r.checked) || null;
    const m = /^input\[name="app"\]\[value="([^"]+)"\]$/.exec(sel);
    return m ? radios[m[1]] || null : els[sel] || null;
  };
  const $$ = sel => (sel === 'input[name="app"]' ? Object.values(radios) : []);
  const fresh = () => ({ lang: 'ko', from: 'direct', notice: false, openedAt: 0, sending: false, errors: {}, sendErr: '', share: null, done: null, submitted: {}, resubmit: false, resubmitTarget: null, prevEmail: '', userPicked: false });
  const state = fresh();
  const G = { level: 't0', pick: '' };
  // 완료 판과 보내기 실패 줄은 원본(renderDone · render)처럼 state에서 그린다.
  const renderDone = () => { ui.doneShown = state.done; els['#done-body'].textContent = String(state.done.email || '').trim(); };
  const render = () => { const se = els['#send-error']; se.textContent = state.sendErr || ''; se.hidden = !state.sendErr; if (state.done) renderDone(); };
  const deps = {
    $, $$, state, G, C, PAGE: 'main', FIELDS: ['app', 'email', 'consent'], reduceMotion: true, matchMedia: () => ({ matches: true }),
    T: () => ({ sending: '보내는 중', submit: '보내기', errApp: 'errApp', errEmail: 'errEmail', errConsent: 'errConsent', errTooFast: 'errTooFast', errSend: 'errSend' }),
    interestsFor: A.interestsFor, validate: A.validate, buildPayload: A.buildPayload, guidePick: A.guidePick,
    fetch: async (url, opt) => {
      const p = new URLSearchParams(opt.body);
      ui.sent.push(p.get(C.FORM.body));
      ui.reqs.push({ email: p.get(C.FORM.email), body: p.get(C.FORM.body) });
      if (net.mode === 'fail') throw new Error('보내기 실패');
      if (net.mode === 'hold') await new Promise((ok, no) => net.pending.push({ ok, fail: () => no(new Error('보내기 실패')) }));
    },
    showErrors() {}, showShare() {}, markPicked() {}, focusField() {}, live() {}, render, renderDone,
    morph() {}, canMorph: () => false, signupTracker: { warm() {}, send() { ui.signups += 1; } },
  };
  const names = Object.keys(deps);
  const run = new Function(...names, `${src}\nreturn { values, syncRadios, enter, submit, again, goPick, appPick, formInput, guideDone };`)(...names.map(k => deps[k]));
  const fill = (v, ok = true) => { email.value = v; consent.checked = ok; };
  const send = () => run.submit({ preventDefault() {} });
  const checked = () => picked;
  const showing = () => (els['#done'].hidden ? 'form' : 'done');
  const view = () => (!els['#done'].hidden ? 'done' : state.resubmit ? 'fix' : 'form');
  // ── 사람이 하는 일 ──
  /** 폼의 앱 칸(label) 누르기: label 누르기가 .rs-apps로 올라가고, 잠기지 않았으면 라디오가 골라지며 라디오 누르기, 값이 바뀌었으면 input · change. */
  const clickRadio = v => {
    const r = radios[v];
    if (form.hidden) return;
    run.appPick(r);
    if (r.disabled) return;
    const changed = !r.checked;
    r.checked = true;
    run.appPick(r);
    if (changed) { run.formInput({ target: r }); run.formInput({ target: r }); }
  };
  const type = v => { if (form.hidden || email.disabled) return; email.value = v; run.formInput({ target: email }); };
  const tick = () => { if (form.hidden || consent.disabled || consent.checked) return; consent.checked = true; run.formInput({ target: consent }); };
  const tapAgain = () => { if (!els['#done'].hidden) run.again(); };
  let inflight = null;
  /** 보내기 단추: 응답을 붙잡아 두어 보내는 동안 다른 일을 해 볼 수 있다. 요청이 안 나갔으면(오류 · 관문) 끝까지 기다린다. */
  const press = async () => {
    if (form.hidden || els['#f-submit'].disabled) return;
    net.mode = 'hold';
    const n = ui.reqs.length;
    const p = send();
    if (ui.reqs.length > n) inflight = p; else await p;
  };
  const settle = async kind => { if (!inflight) return; const p = inflight; inflight = null; net.pending.shift()[kind](); await p; };
  const lang = () => { state.lang = state.lang === 'ko' ? 'en' : 'ko'; render(); };
  // ── 자동 탐색용: 처음으로 되돌리기와 상태 열쇠 ──
  const reset = () => {
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, fresh());
    picked = '';
    for (const r of Object.values(radios)) r.disabled = false;
    Object.assign(email, { value: '', disabled: false });
    Object.assign(consent, { checked: false, disabled: false });
    form.hidden = false;
    els['#done'].hidden = true;
    Object.assign(els['#send-error'], { hidden: true, textContent: '' });
    Object.assign(els['#f-submit'], { disabled: false, textContent: '' });
    els['#done-body'].textContent = '';
    els['.rs-sign-say .rs-try'].hidden = false;
    Object.assign(ui, { focused: null, scrolled: 0, doneShown: null, signups: 0 });
    ui.sent.length = 0; ui.reqs.length = 0;
    net.mode = 'ok'; net.pending.length = 0; inflight = null;
  };
  /** 화면과 상태를 한 줄로(화면 언어 · 연 시각 · 초점은 흐름에 상관없어 뺀다). 접수 기록은 가리키는 관계까지 담는다. */
  const key = () => {
    const recs = [];
    const ref = r => { if (!r) return -1; const i = recs.indexOf(r); return i >= 0 ? i : recs.push(r) - 1; };
    const s = state;
    const last = inflight ? ui.reqs[ui.reqs.length - 1] : null;
    const k = [form.hidden, els['#done'].hidden, ref(s.done), s.resubmit, ref(s.resubmitTarget), s.prevEmail, s.sendErr, Object.keys(s.errors).sort().join(), s.userPicked, s.sending,
      ref(s.submitted.mongle), ref(s.submitted.world), picked, Object.values(radios).map(r => +r.disabled).join(''), email.value, email.disabled, consent.checked, consent.disabled,
      els['#send-error'].hidden, els['#f-submit'].disabled, last ? [last.email, ...last.body.split('\n').filter(l => !l.startsWith('들어온 곳'))].join('|') : ''];
    return JSON.stringify([k, recs.map(r => [r.email, r.interests.join(), r.pick])]);
  };
  return { run, state, ui, net, G, els, radios, form, email, consent, fill, send, checked, showing, view, clickRadio, type, tick, tapAgain, press, settle, lang, reset, key, inflight: () => inflight };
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
  // 두 앱을 서로 다른 이메일로 접수했으면 「둘 다」는 이미 접수한 앱과 겹치니 새 폼을 열지 않고 첫 앱(몽글)의 완료 판으로 간다
  // (설계 검토 reserve-live-final-20261209 P1 · P3: 「둘 다」로 두 번째 접수가 나가 옛 줄이 명단에 남을 뻔했다). 「둘 다」 라디오는 잠겨 있다.
  run.goPick('both', true);
  assert.equal(f.showing(), 'done');
  assert.equal(state.done, state.submitted.mongle);
  assert.equal(f.radios.both.disabled, true);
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

/** 앱 라디오마다 [값, 잠김]. */
const locks = (f, ...keys) => keys.map(k => [k, f.radios[k].disabled]);

test('등록을 마친 수는 새로 접수된 때만 세고, 보내지 못했거나 이메일만 고쳐 다시 보낸 때는 세지 않는다', async () => {
  const f = formFlow();
  f.run.goPick('world', true);
  f.fill('first@x.com');
  f.net.mode = 'fail';
  await f.send();
  assert.deepEqual([f.showing(), f.ui.signups], ['form', 0]);
  f.net.mode = 'ok';
  await f.send();
  assert.deepEqual([f.showing(), f.ui.signups], ['done', 1]);
  f.run.again();
  f.fill('second@x.com');
  await f.send();
  assert.deepEqual([f.state.submitted.world.email, f.ui.signups], ['second@x.com', 1]);
});

test('설계 검토(reserve-live-final-20261209) GA1: 앱마다 다른 이메일로 접수한 뒤 그 완료 판에서 다시 적으면, 이메일 칸에 그 접수의 이메일이 돌아오고 정정도 그 접수와 짝지어 나간다', async () => {
  const f = formFlow();
  const { run, state, ui } = f;
  run.goPick('world', true); f.fill('a@x.com'); await f.send();
  run.goPick('mongle', true);
  assert.equal(f.email.value, 'a@x.com', '새 폼은 이메일 칸 값을 그대로 둔다(검수 GC1)');
  f.fill('b@x.com'); await f.send();
  // WORLD 칸 → WORLD 완료 판 → 다시 적기: 칸에는 마지막에 적은 b가 아니라 WORLD 접수의 a
  run.goPick('world', true);
  assert.equal(state.done, state.submitted.world);
  run.again();
  assert.equal(f.email.value, 'a@x.com');
  assert.deepEqual([state.prevEmail, state.resubmitTarget, f.checked(), f.consent.checked, ui.focused], ['a@x.com', state.submitted.world, 'world', false, f.email]);
  f.fill('a2@x.com'); await f.send();
  assert.match(ui.sent.at(-1), new RegExp(`관심: ${A.interestRecord(['world'])}\\n[\\s\\S]*다시 등록: 앞서 a@x\\.com로 보낸`));
  assert.deepEqual([state.submitted.world.email, state.submitted.mongle.email], ['a2@x.com', 'b@x.com']);
  // 몽글 완료 판에서 다시 적으면 몽글 접수의 b
  run.goPick('mongle', true);
  run.again();
  assert.equal(f.email.value, 'b@x.com');
  assert.equal(state.resubmitTarget, state.submitted.mongle);
});

test('설계 검토(reserve-live-final-20261209) GA2: 보내는 동안에는 칸 · 라디오 · 다시 적기가 화면과 상태를 바꾸지 않고 입력이 잠기며, 실패 안내는 다른 화면으로 옮기면 남지 않는다', async () => {
  const f = formFlow();
  const { run, state, ui, els, net } = f;
  run.goPick('world', true); f.fill('a@x.com'); await f.send();
  run.goPick('mongle', true); f.fill('b@x.com');
  net.mode = 'hold';
  const sending = f.send();
  assert.equal(state.sending, true);
  assert.equal(ui.reqs.length, 2);
  assert.deepEqual(locks(f, 'world', 'mongle', 'both'), [['world', true], ['mongle', true], ['both', true]]);
  assert.deepEqual([f.email.disabled, f.consent.disabled, els['#f-submit'].disabled], [true, true, true]);
  const look = f.key();
  const scrolled = ui.scrolled;
  run.goPick('world', true); // 이미 접수한 WORLD 칸
  run.goPick('mongle', true);
  run.again();
  f.clickRadio('world');
  run.formInput({ target: f.radios.both });
  run.enter('done', state.submitted.world);
  run.enter('form', 'world');
  assert.equal(f.key(), look, '보내는 동안은 아무것도 바뀌지 않는다');
  assert.equal(ui.scrolled, scrolled + 2, '칸은 폼으로 내려가기만 한다');
  net.pending.shift().ok();
  await sending;
  assert.deepEqual([state.sending, f.showing(), state.done, state.submitted.mongle.email, state.submitted.world.email], [false, 'done', state.submitted.mongle, 'b@x.com', 'a@x.com']);
  assert.deepEqual([f.email.disabled, f.consent.disabled, els['#f-submit'].disabled], [false, false, false]);
  assert.equal(ui.focused, els['#done-title']);
  // 실패: WORLD 접수 뒤 몽글 보내기가 실패하면 몽글 폼에 안내가 뜨고 잠금이 풀린다(「둘 다」만 잠긴 채)
  const g = formFlow();
  g.run.goPick('world', true); g.fill('a@x.com'); await g.send();
  g.run.goPick('mongle', true); g.fill('b@x.com');
  g.net.mode = 'hold';
  const p = g.send();
  g.run.goPick('world', true);
  assert.equal(g.showing(), 'form');
  g.net.pending.shift().fail();
  await p;
  assert.deepEqual([g.state.sendErr, g.els['#send-error'].hidden, g.showing(), g.checked(), g.state.submitted.mongle], ['errSend', false, 'form', 'mongle', undefined]);
  assert.deepEqual([g.email.disabled, g.consent.disabled, ...locks(g, 'world', 'mongle', 'both').map(x => x[1])], [false, false, false, false, true]);
  assert.equal(g.ui.focused, g.els['#f-submit']);
  // 그 뒤 WORLD 완료 판 → 다시 적기 → 몽글 새 폼 어디에도 몽글의 실패 안내가 남지 않는다(설계 검토 P1)
  g.run.goPick('world', true);
  assert.deepEqual([g.showing(), g.state.sendErr, g.els['#send-error'].hidden], ['done', '', true]);
  g.run.again();
  assert.deepEqual([g.view(), g.state.sendErr, g.els['#send-error'].hidden], ['fix', '', true]);
  g.run.goPick('mongle', true);
  assert.deepEqual([g.view(), g.state.sendErr, g.els['#send-error'].hidden, g.consent.checked], ['form', '', true, false]);
});

test('설계 검토(reserve-live-final-20261209) GA3 · GA7 · GA4: 이메일을 고치는 동안에는 그 접수의 앱만 고를 수 있고, 화면을 어떻게 건드려도 그 앱으로만 정정이 나가며, 같은 이메일로는 보내지 않는다', async () => {
  const f = formFlow();
  const { run, state, ui, radios } = f;
  run.goPick('world', true); f.fill('a@x.com'); await f.send();
  run.again();
  assert.deepEqual(locks(f, 'world', 'mongle', 'both'), [['world', false], ['mongle', true], ['both', true]]);
  // 잠긴 칸은 눌러도 그대로다
  f.clickRadio('mongle');
  assert.deepEqual([f.checked(), f.view()], ['world', 'fix']);
  // 개발자 도구로 몽글을 골라 두고 보내도 WORLD 정정으로 나간다(보내기 직전 관문)
  radios.mongle.checked = true;
  f.fill('c@x.com'); await f.send();
  assert.match(ui.sent.at(-1), new RegExp(`관심: ${A.interestRecord(['world'])}\\n[\\s\\S]*다시 등록: 앞서 a@x\\.com로 보낸`));
  assert.deepEqual([state.submitted.world.email, state.submitted.mongle], ['c@x.com', undefined]);
  // 같은 이메일(대소문자 · 앞뒤 칸만 다름)로 다시 적으면 보내지 않고 그 완료 판으로 돌아간다
  run.again();
  assert.equal(f.email.value, 'c@x.com');
  const n = ui.sent.length;
  f.fill(' C@X.com ');
  await f.send();
  assert.equal(ui.sent.length, n, '같은 이메일 정정은 보내지 않는다');
  assert.deepEqual([f.showing(), state.done, state.resubmit, state.resubmitTarget, ui.focused], ['done', state.submitted.world, false, null, f.els['#done-title']]);
  // 「둘 다」 접수 → 정정: 「둘 다」만 고를 수 있고, 정정 뒤에는 어느 앱으로 돌아와도 새 이메일이다
  const g = formFlow();
  g.run.goPick('both', true); g.fill('b@x.com'); await g.send();
  assert.equal(g.state.submitted.world, g.state.submitted.mongle);
  g.run.again();
  assert.deepEqual(locks(g, 'world', 'mongle', 'both'), [['world', true], ['mongle', true], ['both', false]]);
  g.fill('n@x.com'); await g.send();
  assert.match(g.ui.sent.at(-1), new RegExp(`관심: ${A.interestRecord(['mongle', 'world'])}\\n[\\s\\S]*다시 등록: 앞서 b@x\\.com로 보낸`));
  assert.equal(g.state.submitted.world, g.state.submitted.mongle);
  for (const p of ['world', 'mongle']) {
    g.run.goPick(p, true);
    assert.deepEqual([g.showing(), g.state.done.email, g.els['#done-body'].textContent], ['done', 'n@x.com', 'n@x.com'], p);
  }
  // 한 앱만 접수한 뒤: 「둘 다」는 잠기고, 이미 접수한 앱 라디오를 누르면 칸을 누를 때처럼 그 완료 판으로 간다(설계 검토 P1)
  const k = formFlow();
  k.run.goPick('world', true); k.fill('a@x.com'); await k.send();
  k.run.goPick('mongle', true);
  assert.deepEqual(locks(k, 'world', 'mongle', 'both'), [['world', false], ['mongle', false], ['both', true]]);
  k.clickRadio('both');
  assert.deepEqual([k.checked(), k.view()], ['mongle', 'form']);
  k.clickRadio('world');
  assert.deepEqual([k.view(), k.state.done, k.ui.focused], ['done', k.state.submitted.world, k.els['#done-title']]);
  // 개발자 도구로 잠긴 「둘 다」나 접수한 WORLD를 골라 보내도 새 접수는 나가지 않는다(보내기 직전 관문)
  for (const forced of ['both', 'world']) {
    k.run.goPick('mongle', true);
    k.fill('z@x.com');
    k.radios[forced].checked = true;
    const sent = k.ui.sent.length;
    await k.send();
    assert.equal(k.ui.sent.length, sent, forced);
    assert.deepEqual([k.view(), k.state.done], ['done', k.state.submitted.world], forced);
  }
  assert.equal(k.state.submitted.mongle, undefined);
});

test('설계 검토(reserve-live-final-20261209) GA5: 정정 폼이나 완료 판에서 아직 접수하지 않은 앱으로 가면 동의 · 오류 · 실패 안내 · 정정 표시가 모두 풀리고, 솔리오 추천도 그 폼을 건드리지 않는다', async () => {
  const f = formFlow();
  const { run, state, ui } = f;
  run.goPick('world', true); f.fill('a@x.com'); await f.send();
  run.again();
  f.fill('bad'); // 동의는 하고 이메일은 틀리게
  await f.send();
  assert.deepEqual([Object.keys(state.errors), f.consent.checked], [['email'], true]);
  run.goPick('mongle', true);
  assert.deepEqual([f.view(), f.checked(), f.consent.checked], ['form', 'mongle', false]);
  assert.deepEqual([state.errors, state.resubmit, state.resubmitTarget, state.prevEmail, state.sendErr], [{}, false, null, '', '']);
  assert.deepEqual(locks(f, 'world', 'mongle', 'both'), [['world', false], ['mongle', false], ['both', true]]);
  // 솔리오의 「이 앱 소식 받기」로 연 폼이어도, 하나라도 접수한 뒤에는 추천(4급 → WORLD)이 고름을 바꾸지 않는다
  run.goPick('mongle', true, true);
  assert.equal(state.userPicked, false);
  f.G.level = 't4';
  run.guideDone();
  assert.equal(f.checked(), 'mongle');
  // 그대로 몽글로 보내면 정정 표시 없는 새 접수
  f.fill('b@x.com'); await f.send();
  assert.ok(!/다시 등록/.test(ui.sent.at(-1)));
  assert.match(ui.sent.at(-1), new RegExp(`관심: ${A.interestRecord(['mongle'])}\\n`));
});

/* 폼 흐름 자동 탐색(설계 검토 8번): 사람이 할 수 있는 일을 깊이 5까지 모든 순서로 해 보며, 한 걸음마다 불변식을 본다.
 * 같은 화면 · 상태에 이르는 순서는 한 번만 더 파고든다(상태 열쇠). 세 회차 연속 P1이 나온 경로 찾기를 검수보다 먼저 한다. */
const FLOW_ACTIONS = {
  'WORLD 칸': h => h.run.goPick('world', true),
  '몽글 칸': h => h.run.goPick('mongle', true),
  'WORLD 라디오': h => h.clickRadio('world'),
  '몽글 라디오': h => h.clickRadio('mongle'),
  '둘 다 라디오': h => h.clickRadio('both'),
  'a 입력': h => h.type('a@x.com'),
  'b 입력': h => h.type('b@x.com'),
  'c 입력': h => h.type('c@x.com'),
  '동의': h => h.tick(),
  '다시 적기': h => h.tapAgain(),
  '보내기': h => h.press(),
  '응답 성공': h => h.settle('ok'),
  '응답 실패': h => h.settle('fail'),
  '언어 바꾸기': h => h.lang(),
};
const ID_OF = Object.fromEntries(C.INTERESTS.map(x => [x.record, x.id]));

/** 한 걸음 뒤의 불변식. before는 그 걸음 직전의 { path, reqs, sub, view, sending, key }. */
function flowInvariants(h, before, act) {
  const { state, els, radios, email, consent, ui } = h;
  const at = [...before.path, act].join(' → ');
  const sub = state.submitted;
  const mail = s => String(s || '').trim().toLowerCase();
  // 1. 나간 요청은 보내기 직전의 접수 기록과 맞는다: 새 접수는 접수한 앱과 겹치지 않고, 정정은 같은 관심의 지금 기록과 짝지으며 이메일이 바뀐다.
  assert.ok(ui.reqs.length - before.reqs <= 1, `${at}: 한 번에 요청 둘`);
  for (const req of ui.reqs.slice(before.reqs)) {
    const lines = req.body.split('\n');
    const ids = lines[1].replace(/^관심: /, '').split(' · ').map(x => ID_OF[x]);
    const fix = lines.find(l => l.startsWith('다시 등록: '));
    if (!fix) { for (const id of ids) assert.ok(!before.sub[id], `${at}: 이미 접수한 ${id}를 새 접수로 보냈다`); continue; }
    const rec = before.sub[ids[0]];
    assert.ok(rec, `${at}: 짝지을 앞 접수 없이 정정을 보냈다`);
    assert.deepEqual([...rec.interests].sort(), [...ids].sort(), `${at}: 앞 접수와 관심이 다른 정정`);
    for (const id of rec.interests) assert.equal(before.sub[id], rec, `${at}: 일부만 남은 기록의 정정`);
    assert.equal((/앞서 (.+)로 보낸/.exec(fix) || [])[1], rec.email, `${at}: 앞 이메일이 그 접수의 이메일이 아니다`);
    assert.notEqual(mail(req.email), mail(rec.email), `${at}: 같은 이메일로 정정을 보냈다`);
  }
  // 2. 화면은 폼과 완료 판 가운데 하나다.
  assert.notEqual(els['#form'].hidden, els['#done'].hidden, `${at}: 폼과 완료 판`);
  // 3. 완료 판은 그 앱들의 지금 접수 기록을 그 이메일로 그린다.
  if (!els['#done'].hidden) {
    assert.ok(state.done && !state.resubmit, `${at}: 완료 판의 기록`);
    assert.equal(els['#done-body'].textContent, state.done.email, `${at}: 완료 판의 이메일`);
    for (const id of state.done.interests) assert.equal(sub[id], state.done, `${at}: 완료 판이 ${id}의 지금 기록이 아니다`);
  } else assert.equal(state.done, null, `${at}: 숨은 완료 판의 기록`);
  // 4. 앱마다 기록 하나, 기록의 앱은 모두 그 기록을 가리킨다(두 앱이 한 기록이면 이메일 · 관심이 같다).
  for (const [id, rec] of Object.entries(sub)) {
    assert.ok(rec.interests.includes(id), `${at}: ${id} 기록의 관심`);
    for (const x of rec.interests) assert.equal(sub[x], rec, `${at}: ${id} · ${x}가 다른 기록`);
  }
  // 5. 잠금: 보내는 동안은 모두 잠기고 응답 말고는 아무것도 바꾸지 못한다. 정정 중에는 그 앱 하나, 새 폼에서는 접수 뒤 「둘 다」만 잠긴다.
  const view = h.view();
  if (before.sending && !act.startsWith('응답')) assert.equal(h.key(), before.key, `${at}: 보내는 중에 화면이나 상태가 바뀌었다`);
  if (state.sending) {
    assert.ok(Object.values(radios).every(r => r.disabled) && email.disabled && consent.disabled && view !== 'done', `${at}: 보내는 중 잠금`);
  } else {
    assert.ok(!email.disabled && !consent.disabled && !els['#f-submit'].disabled, `${at}: 잠금이 풀리지 않았다`);
    if (state.resubmit) {
      const t = state.resubmitTarget;
      assert.ok(t && t.interests.every(id => sub[id] === t), `${at}: 고치는 기록이 지금 기록이 아니다`);
      assert.equal(state.prevEmail, t.email, `${at}: 앞 이메일`);
      assert.equal(h.checked(), t.pick, `${at}: 정정 중 고른 앱`);
      for (const r of Object.values(radios)) assert.equal(r.disabled, r.value !== t.pick, `${at}: 정정 중 ${r.value} 잠금`);
    } else {
      assert.equal(state.resubmitTarget, null, `${at}: 정정 대상이 남았다`);
      const any = Object.keys(sub).length > 0;
      for (const r of Object.values(radios)) assert.equal(r.disabled, r.value === 'both' && any, `${at}: ${r.value} 잠금`);
      if (view === 'form' && h.checked()) assert.ok(!A.interestsFor('main', h.checked()).some(id => sub[id]), `${at}: 새 폼에 이미 접수한 앱이 골라져 있다`);
    }
  }
  // 6. 화면이 바뀌면 앞 화면의 실패 안내가 남지 않고, 접수 뒤에 연 새 폼과 정정 폼은 동의가 풀려 있으며, 정정 폼의 이메일 칸은 그 접수의 이메일이다.
  if (view !== before.view && view !== 'done') {
    assert.deepEqual([state.sendErr, els['#send-error'].hidden], ['', true], `${at}: 앞 화면의 실패 안내`);
    assert.equal(consent.checked, false, `${at}: 앞 접수의 동의가 남았다`);
  }
  if (view === 'fix' && before.view !== 'fix') assert.equal(email.value, state.resubmitTarget.email, `${at}: 정정 폼의 이메일 칸`);
}

test('설계 검토(reserve-live-final-20261209) 8번: 칸 · 라디오 · 입력 · 동의 · 다시 적기 · 보내기(성공 · 실패 · 보내는 중) · 언어 바꾸기를 깊이 5까지 모든 순서로 돌려도 불변식이 지켜진다', async () => {
  // 출발점마다 깊이 5를 훑는다. 접수가 여럿이거나 보내는 중 · 실패 뒤처럼 처음에서 깊이 5로는 닿지 않는 장면도 출발점으로 둔다.
  const W = ['WORLD 칸', 'a 입력', '동의', '보내기', '응답 성공'];
  const SEEDS = {
    처음: [[], []],
    'WORLD 접수': [W, ['world']],
    'WORLD · 몽글 따로 접수': [[...W, '몽글 칸', 'b 입력', '동의', '보내기', '응답 성공'], ['mongle', 'world']],
    '둘 다 접수': [['둘 다 라디오', 'c 입력', '동의', '보내기', '응답 성공'], ['mongle', 'world']],
    'WORLD 접수 · 몽글 보내는 중': [[...W, '몽글 칸', 'b 입력', '동의', '보내기'], ['world']],
    'WORLD 접수 · 몽글 실패': [[...W, '몽글 칸', 'b 입력', '동의', '보내기', '응답 실패'], ['world']],
    'WORLD 정정 보내는 중': [[...W, '다시 적기', 'b 입력', '동의', '보내기'], ['world']],
    'WORLD · 몽글 따로 접수 · WORLD 정정 중': [[...W, '몽글 칸', 'b 입력', '동의', '보내기', '응답 성공', 'WORLD 칸', '다시 적기'], ['mongle', 'world']],
  };
  const DEPTH = 5;
  const h = formFlow();
  const acts = Object.keys(FLOW_ACTIONS);
  const replay = async path => { h.reset(); for (const a of path) await FLOW_ACTIONS[a](h); };
  const started = Date.now();
  let edges = 0, states = 0;
  for (const [name, [seed, want]] of Object.entries(SEEDS)) {
    await replay(seed);
    assert.deepEqual(Object.keys(h.state.submitted).sort(), want, `${name} 준비`);
    const seen = new Set([h.key()]);
    let frontier = [seed];
    for (let d = 0; d < DEPTH; d += 1) {
      const next = [];
      for (const path of frontier) {
        for (const act of acts) {
          await replay(path);
          const before = { path: [name, ...path.slice(seed.length)], reqs: h.ui.reqs.length, sub: { ...h.state.submitted }, view: h.view(), sending: h.state.sending, key: h.key() };
          await FLOW_ACTIONS[act](h);
          edges += 1;
          flowInvariants(h, before, act);
          const k = h.key();
          if (!seen.has(k)) { seen.add(k); next.push([...path, act]); }
        }
      }
      frontier = next;
    }
    states += seen.size;
  }
  // 출발점 여덟 곳에서 경로 5천여 개 · 상태 5백여 개를 1초 안팎에 훑는다(12-09 잰 값 5,110 · 499). 수가 갑자기 줄면 탐색이 막힌 것이다.
  assert.ok(edges > 4000, `훑은 경로 ${edges}`);
  assert.ok(states > 400, `만난 상태 ${states}`);
  assert.ok(Date.now() - started < 5000, `탐색 시간 ${Date.now() - started}ms`);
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
  /** CSS 전환 하나(가게 둘레 빛 같은)를 무대에 둔다. 브라우저의 CSSTransition처럼 transitionProperty와 finish가 있다. */
  const cssAnim = (owner, prop, iterations = 1) => {
    const a = { owner, transitionProperty: prop, effect: { getTiming: () => ({ iterations }) }, playState: 'running', pause() { this.playState = 'paused'; }, play() { this.playState = 'running'; }, finish() { this.playState = 'finished'; }, cancel() { this.playState = 'idle'; } };
    anims.push(a);
    return a;
  };
  return { M, MS, clock, mo, ms, img, lits, days, anims, cssAnim, litOn, at, pause: p => toggle(p), see: v => io([{ isIntersecting: v }]) };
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

test('설계 검토(reserve-live-final-20261209) GA6: 몽글 띠를 멈추면 걷기 밖의 움직임(첫날 나타나기 · 첫날 폴짝 · 간판 팝 · 가게 둘레 빛)까지 그 자리에 서고, 이으면 거기서 잇고, 날을 누르면 스크립트 움직임을 모두 끊는다', () => {
  const h = mongleBand();
  const { M, clock } = h;
  const states = list => [...new Set(list.map(a => a.playState))].sort();
  const live = () => h.anims.filter(a => a.playState !== 'idle');
  const spot = h.cssAnim(h.ms, '--sx'); // 가게 둘레 빛(CSS 전환)
  h.see(true);
  clock.tick(500); // 첫날: 몽글이 정류장에 나타난다
  const fade = h.anims.find(a => a.owner === h.mo && a.frames[0].opacity === 0);
  assert.ok(fade && fade.playState === 'running');
  // 첫날 간판을 켜기 전에 멈추면 나타나기와 둘레 빛이 서고, 이으면 나타나기를 버리고 첫 아침부터 다시 시작한다(둘레 빛은 이어 간다)
  h.pause(true);
  assert.deepEqual([fade.playState, spot.playState], ['paused', 'paused']);
  h.pause(false);
  assert.deepEqual([fade.playState, spot.playState, M.d], ['idle', 'running', 0]);
  clock.tick(500 + 900);
  assert.equal(M.d, 1);
  // 첫날 간판 팝과 폴짝이 도는 중에 멈추면 무대의 움직임이 모두 선다
  const pops1 = h.anims.filter(a => h.lits.includes(a.owner) && a.playState === 'running');
  const hop1 = h.anims.find(a => a.owner === h.img && a.opts.iterations === 1);
  assert.equal(pops1.length, C.DAYS[0].lit.length);
  assert.ok(hop1 && hop1.playState === 'running');
  h.pause(true);
  assert.deepEqual(states(live()), ['paused'], '멈추면 모두 선다');
  clock.tick(5000);
  assert.equal(M.d, 1);
  h.pause(false);
  assert.deepEqual(states(live()), ['running'], '이으면 모두 그 자리에서 잇는다');
  assert.ok(pops1.every(a => a.playState === 'running') && hop1.playState === 'running');
  // 둘째 날 도착 직후(간판 팝 중) 화면 밖 → 다시 보임
  clock.tick(700);
  assert.equal(M.walk.d, 2);
  clock.tick(M.walk.left);
  assert.equal(M.walk, null);
  const pops2 = h.anims.filter(a => h.lits.includes(a.owner) && C.DAYS[1].lit.includes(a.owner.dataset.lit) && a.playState === 'running');
  assert.equal(pops2.length, C.DAYS[1].lit.length);
  h.see(false);
  assert.deepEqual(states(live()), ['paused'], '화면 밖이면 간판 팝도 선다');
  h.see(true);
  assert.deepEqual(states(live()), ['running']);
  // 날을 누르면 스크립트 움직임(걷기 · 폴짝 · 나타나기 · 간판 팝)은 모두 끊고, CSS 전환은 남긴다
  h.days[4].click();
  assert.deepEqual(live(), [spot], '날을 누르면 스크립트 움직임이 남지 않는다');
  assert.equal(M.d, 5);
  assert.ok([1, 2, 3, 4, 5].every(h.litOn));
});

test('재검수(reserve-live-final-20261209-r4 · r5) GA1 · GA2: 멈춘 채 날을 누르면 둘레 빛 전환을 앞 목적지로 튀기지 않고 현재 자리에서 풀고, 같은 폼에서 앱만 고르면 이메일 · 동의 오류가 남는다', async () => {
  // r4 · r5 GA1: 둘째 날로 걷는 중 멈추고 둘째 날을 누르면 --sx CSS 전환이 paused에 굳지 않고 현재 자리에서 이어서 풀린다(finish()로 튀지 않는다).
  const h = mongleBand();
  const { M, clock } = h;
  let finishedCalled = 0;
  const spot = h.cssAnim(h.ms, '--sx', 1);
  spot.finish = () => { finishedCalled += 1; spot.playState = 'finished'; };
  const inf = h.cssAnim(h.ms, '--pulse', Infinity);
  h.see(true);
  clock.tick(500 + 900 + 2200 + 300); // 둘째 날 걷기 중간
  assert.equal(M.walk.d, 2);
  h.pause(true);
  assert.deepEqual([spot.playState, inf.playState], ['paused', 'paused']);
  h.days[1].click(); // 2일째 다시 클릭
  assert.equal(M.walk, null);
  assert.equal(M.d, 2);
  assert.ok(h.litOn(2));
  assert.equal(h.mo.style.left, h.at(2));
  assert.equal(spot.playState, 'running', '멈춰 있던 둘레 빛 전환은 play로 풀어 2일째 조명으로 이어진다');
  assert.equal(inf.playState, 'running', '무한 CSS 애니메이션도 안전하게 풀린다');
  assert.equal(finishedCalled, 0, 'finish()를 부르지 않는다');

  // r5 GA1: 셋째 날로 걷는 중 멈추고 1일째를 눌러도 3일째 좌표로 finish() 튀지 않고 현재 자리에서 1일째로 돌아간다.
  h.pause(false);
  clock.tick(2600 + 300); // 날 클릭 뒤 mHold(2)=2600ms 머문 뒤 셋째 날 걷기 중간
  assert.equal(M.walk.d, 3);
  h.pause(true);
  assert.equal(spot.playState, 'paused');
  h.days[0].click(); // 1일째 클릭
  assert.equal(M.d, 1);
  assert.equal(h.ms.style['--sx'], `${h.MS.at[0][0]}%`);
  assert.equal(spot.playState, 'running');
  assert.equal(finishedCalled, 0, '1일째로 돌릴 때도 앞 목적지로 finish() 튀지 않는다');

  // r4 GA2: 앱 미선택 + 잘못된 이메일 + 미동의로 보내기를 누른 뒤 WORLD 칸을 누르면 app 오류만 풀리고 email · consent 오류는 남는다.
  const f = formFlow();
  f.fill('not-an-email', false);
  await f.send();
  assert.deepEqual(Object.keys(f.state.errors).sort(), ['app', 'consent', 'email']);
  f.run.goPick('world', true);
  assert.equal(f.checked(), 'world');
  assert.equal(f.state.errors.app, undefined);
  assert.equal(f.state.errors.email, 'errEmail');
  assert.equal(f.state.errors.consent, 'errConsent');
});

test('재검수(reserve-live-final-20261209-r2) GA1 · GA5: 빌드에 필요한 새 그림 17장과 화면 점검 스크립트 둘이 모두 존재하고 Git에 추적된다', () => {
  const build = readLf('build.mjs');
  const m = build.match(/const MEDIA = \[([^\]]+)\]/);
  assert.ok(m, 'build.mjs MEDIA 목록');
  const media = [...m[1].matchAll(/'([^']+)'/g)].map(x => `src/img/${x[1]}`);
  assert.equal(media.length, 17);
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
