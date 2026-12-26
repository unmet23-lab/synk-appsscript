'use strict';
// PULSE 캐스팅북 실제 Chrome 회귀 — 12-08 리디자인(승인 시안 docs/디자인/PULSE_캐스팅북_리디자인_20261208 이식) 판.
// 10-18에 만든 공유 · 문의 회귀(11-06 지금 원고에 맞춤)를 이어받아, 3축 로스터(버추얼 아이돌 2팀 8명 · 전속 솔로 2명 · 오리지널 캐릭터 6종 · 브랜드 맞춤 제작),
// 4팀 스위처와 화보 전환, 광고 맞춤 찾기, 아티스트 상세 북(2장 펼침 · 탭 · 라이트박스), 구판 주소(#g- · #m-…-motion) 호환,
// 받은 공유 조합의 문의 길, 휴대폰 첫 화면 가로 넘침을 원고 그대로 실제 브라우저에서 돌려 본다.
// 리디자인에서 「넘기며 고르기」(#swipe)와 보드 질문 칸 · 영상으로 보기(#row)는 화면에서 빠졌다 — 그 주소는 로스터 · 전체 보기로 열린다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { createQaRun } = require('./lib/pulse-qa-evidence.cjs');
const 브랜드폰트 = require('../tools/lib/브랜드폰트.js');
const ROOT = path.resolve(__dirname, '..');
const REL = 'docs/마케팅/PULSE_AI모델_캐스팅_20260930';
const DIR = path.join(ROOT, REL);
const CHAR_DIR = path.join(ROOT, 'docs/캐릭터/오리지널5종_화보_20261208');
// 02 오리지널 캐릭터 6종: 원고 차례와 이름, 영문(문의 글과 메일 제목이 이 이름을 쓴다)
// 합성 시험용 16×16 0.1초 무음 H.264 MP4(1.5KB) — git에 없는 char-*.mp4 · media/*.mp4를 원격·CI 클린 체크아웃에서도 HTTP 200으로 재생 검증한다
const TINY_MP4 = Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMUbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAGQAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAj90cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAGQAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAABkAAAAAAABAAAAAAG3bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAABABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABYm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASJzdGJsAAAAvnN0c2QAAAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMiBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAFA8SJZYAQAGaOvjyyLA/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAN2QAAAAAAAAABhzdHRzAAAAAAAAAAEAAAABAAAEAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAALFAAAAAQAAABRzdGNvAAAAAAAAAAEAAANEAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2My4xLjEwMgAAAAhmcmVlAAACzW1kYXQAAAKuBgX//6rcRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY1IHIzMjIzIDA0ODBjYjAgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDI1IC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MyBkZWJsb2NrPTE6MDowIGFuYWx5c2U9MHgzOjB4MTEzIG1lPWhleCBzdWJtZT03IHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MTYgY2hyb21hX21lPTEgdHJlbGxpcz0xIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MSBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTMgYl9weXJhbWlkPTIgYl9hZGFwdD0xIGJfYmlhcz0wIGRpcmVjdD0xIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MTAgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAAPZYiEADf//vbw/gU2VgTB', 'base64');
// 합성 시험용 1×1 무해 WebP · 무음 MP3 프레임 — git 밖(마케팅 편 미디어 제외) bespoke-media가 없는 원격·CI에서도 HTTP 200으로 검증한다
const TINY_WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');
const TINY_MP3 = Buffer.from('//uQxAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAACAAABIADAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMD/////////////////////////////////////////////////////////////////', 'base64');
const CHARS = [['mongle', '몽글', 'MONGLE'], ['solio', '솔리오', 'SOLIO'], ['noya', '노야', 'NOYA'], ['yuzu', '유주', 'YUZU'], ['bito', '비토', 'BITO'], ['moru', '모루', 'MORU']];
// 여섯 캐릭터의 5초 스튜디오 모션. 유주, 비토, 모루는 12-27에 새 모습의 3D로 만들었고, 옛 모습이 담긴 char-yuzu.mp4와 char-bito.mp4는 쓰지 않는다.
const CHAR_MOTION = { mongle: 'char-mongle.mp4', solio: 'char-solio.mp4', noya: 'char-noya.mp4', yuzu: 'char-yuzu-3d.mp4', bito: 'char-bito-3d.mp4', moru: 'char-moru-3d.mp4' };
// 오리지널 5종 공식 쇼츠(시즌 1 전 6편, 12-10 확정 문구표): #character 안 .char-grid 바로 아래 · .bes-bridge 바로 위. 언어별로 채널과 쇼츠 주소가 다르다.
const SHORTS = {
  ko: { h: '오리지널 5종 공식 단편', lede: '다섯 캐릭터가 한 스튜디오에서 함께 호흡하는 60fps 3D 스톱모션 시즌 1 전 6편입니다.',
    ch: 'SYNK Originals 유튜브 보기', chUrl: 'https://www.youtube.com/@synkoriginals', watch: '공식 쇼츠 보기',
    cards: [
      ['EP.01 / 30초', '새 에스프레소 머신이 들어온 날', 'Tz-cBcJ5NVY'],
      ['EP.02 / 25초', '비토의 매뉴얼 패스 대참사', 'e1Ma24k_BLg'],
      ['EP.03 / 20초', '오후 4시, 노야가 사실 제일 먼저 챙기는 것', 'tm6LAbUShXY'],
      ['EP.04 / 30초', '솔리오의 비밀 폴더가 들킨 날', 'JkPaprntcV0'],
      ['EP.05 / 20초', '몽글의 매운 라면 10초 챌린지', 'gjfkfYDmxok'],
      ['EP.06 / 37초', '밤 11시, 웃는 얼굴의 절대 권력자 유주', 'ce-xSr4AIAw'],
    ] },
  en: { h: 'SYNK Original 5 Shorts', lede: 'All six Season 1 unbroken 60fps 3D stop-motion shorts starring all five workshop characters together.',
    ch: 'Visit SYNK PULSE on YouTube', chUrl: 'https://www.youtube.com/@synkpulse', watch: 'Watch Official Short',
    cards: [
      ['EP.01 / 30s', 'When You Press the Biggest Button First', 'vrYPMvltpPY'],
      ['EP.02 / 25s', 'When You Skip the Manual and Spawn 9 Pop-Ups', '2oJo5yFe7-c'],
      ['EP.03 / 20s', '4:00 PM: When the Coolest Cat Gets Caught Being Kind', 'MV331sLDp5I'],
      ['EP.04 / 30s', 'When the Coldest One Keeps Every Memory', '-5XWBU77yD4'],
      ['EP.05 / 20s', "Mongle's 10-Second Spicy Ramen Dare", 'WF_rmV5OmtY'],
      ['EP.06 / 37s', '11:00 PM: When the Sweetest One Runs the House', 'EcYpbgw2nTo'],
    ] },
};
// 공식 쇼츠 판: 자리, 문구, 바깥 링크(새 창 · noopener noreferrer · 접근 이름), 카드 열 수(데스크톱 3열 2행 · 390px 1열 6행), 같은 행 버튼 줄 맞음, 가로 넘침 0
async function checkShorts(page, lang, cols) {
  const S = SHORTS[lang], box = page.locator('#character .shorts');
  await box.waitFor();
  assert.deepEqual(await page.evaluate(() => { const el = document.querySelector('#character .shorts'); return [el.previousElementSibling?.className, el.nextElementSibling?.className]; }),
    ['char-grid', 'bes-bridge'], '공식 쇼츠는 캐릭터 격자 아래, 3D IP 배너 위');
  assert.equal(await page.getByRole('region', { name: S.h }).count(), 1, '쇼츠 판은 제목으로 이름 붙은 영역');
  assert.equal((await box.locator('.sh-k').innerText()).trim().toUpperCase(), 'OFFICIAL SHORTS');
  assert.equal((await box.locator('h3').innerText()).trim(), S.h);
  assert.equal((await box.locator('.sh-lede').innerText()).trim(), S.lede);
  const links = await box.locator('a').evaluateAll(els => els.map(a => [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel'), a.textContent.replace(/↗/g, '').trim(),
    (a.getAttribute('aria-describedby') || '').split(' ').map(id => document.getElementById(id)?.textContent.trim() || '').join(' ')]));
  assert.deepEqual(links, [
    [S.chUrl, '_blank', 'noopener noreferrer', S.ch, ''],
    ...S.cards.map(([, title, id]) => [`https://www.youtube.com/shorts/${id}`, '_blank', 'noopener noreferrer', S.watch, title]),
  ], lang + ' 공식 쇼츠 링크');
  assert.deepEqual(await box.locator('.sh-card').evaluateAll(els => els.map(el => [el.querySelector('.sh-meta').textContent.trim(), el.querySelector('.sh-t').textContent.trim()])),
    S.cards.map(([meta, title]) => [meta, title]));
  const rects = await box.locator('.sh-card').evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.top), r.left, r.right, el.querySelector('.sh-link').getBoundingClientRect().bottom]; }));
  // 줄 위치가 2px 안이면 같은 행으로 묶는다
  const rows = [];
  for (const r of rects) { const last = rows.at(-1); if (last && Math.abs(last[0][0] - r[0]) <= 2) last.push(r); else rows.push([r]); }
  assert.deepEqual(rows.map(row => row.length), Array(S.cards.length / cols).fill(cols), `카드 ${cols}열 ${S.cards.length / cols}행`);
  assert.ok(rows.every(row => row.every(r => Math.abs(r[3] - row[0][3]) <= 2)), '같은 행의 쇼츠 버튼이 한 줄에 선다');
  const vw = await page.evaluate(() => document.documentElement.clientWidth);
  assert.ok(rects.every(([, l, r]) => l >= 0 && r <= vw + 0.5), '카드가 화면 안');
  assert.equal(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth), 0, '가로 넘침 0');
}
const charsReady = CHARS.every(([id]) => fs.existsSync(path.join(CHAR_DIR, `${id}-studio-169.webp`)));
const read = file => fs.readFileSync(path.join(DIR, file), 'utf8');
const roster = JSON.parse(read('roster-v2.json')).models;
const catalog = JSON.parse(read('catalog.json'));
const L = require(path.join(DIR, 'site-src/casting-logic.js'));
// 11-03 전에 나간 공유 주소는 셋째 자리에 목소리 번호가 있다. 지금 화면은 그 자리를 읽지 않고, 다시 공유하면 0으로 적는다.
const sharedHash = '#p-F08.1.0~F12.0.2';
const reshared = '#p-F08.1.0~F12.0.0';
const sharedInq = reshared + '-inq';
const TEAMS = ['RIVET', 'NOCTIN'];
const TEAM_TEASERS = {
  RIVET: 'https://www.youtube.com/shorts/1rNS1YeGMmg',
  NOCTIN: 'https://www.youtube.com/shorts/QU87uNftasY',
};
async function checkTeamTeaser(page, id, lang) {
  const link = page.locator('#stage-cap a.cap-teaser');
  const group = catalog.groups.find(g => g.id === id);
  const label = lang === 'en' ? 'Watch latest film (EP.05)' : '최신 필름 보기 (EP.05)';
  const aria = lang === 'en' ? `${label}: ${group.name} (opens in a new tab)` : `${label}: ${group.nameKo} (새 탭)`;
  await link.waitFor({ state: 'visible' });
  assert.equal(await link.getAttribute('href'), TEAM_TEASERS[id], `${lang} #g-${id}`);
  assert.equal((await link.innerText()).replace(/↗$/, '').trim(), label, `${lang} #g-${id}`);
  assert.equal(await link.getAttribute('aria-label'), aria, `${lang} #g-${id}`);
}
const SOLOS = (catalog.solos || []).map(s => s.code);
const RETIRED = ['F09', 'F10', 'F11', 'F15', 'M09', 'M10'];
const membersOf = id => catalog.groups.find(g => g.id === id).members.map(x => x.code);
const MEMBERS = [...catalog.groups.flatMap(g => g.members.map(x => x.code)), ...SOLOS];
const nameOf = code => roster.find(m => m.code === code).name;
const VOICE_LINE = '목소리는 캠페인 장면과 언어에 맞춰 연기로 제작하며 시안 단계에서 직접 확인하실 수 있습니다.';
// PULSE_QA_CPU=<배율>(예: 6)이면 CDP로 브라우저 CPU를 그만큼 늦춰 돌고, 시간 제한도 그 배율만큼 늘린다(11-15, 현장 노트 「page.goto가 #만 바꾸면」).
const CPU = Math.max(1, Number(process.env.PULSE_QA_CPU) || 1);

// 빌드(build-site.cjs)의 정제 표(EN_NAME · CLEAN_GROUPS · CLEAN_SOLOS)를 그대로 읽는다 — 시험 자료가 빌드와 따로 놀지 않게.
function buildTables() {
  const src = read('build-site.cjs');
  const a = src.indexOf('const EN_NAME'), b = src.indexOf('const noDot');
  assert.ok(a > 0 && b > a, 'build-site.cjs의 EN_NAME · CLEAN_GROUPS · CLEAN_SOLOS');
  return new Function(src.slice(a, b) + '; return { EN_NAME, CLEAN_GROUPS, CLEAN_SOLOS };')();
}

// 원고 그대로 실행한다. build-site.cjs가 만드는 자료 꼴(2팀 8명 + 솔로 2명 = 10명 + 정제 칸)을 따르되 사진은 무해한 SVG로 바꾸고, 실제 계정 · 바깥 주소는 쓰지 않는다.
function fixture() {
  const wallBook = JSON.parse(read('wall.json'));
  const { EN_NAME, CLEAN_GROUPS, CLEAN_SOLOS } = buildTables();
  const noDot = s => String(s ?? '').replace(/\s*·\s*/g, ', ');
  const svg = (w, h, fill) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`);
  const image = svg(30, 40, '#ddd'), wide = svg(160, 90, '#bbb'), logo = svg(120, 24, '#fff');
  const shots = ['hero', 'angle-front', 'angle-left', 'angle-right', 'angle-back', 'exp-smile', 'exp-angry', 'exp-surprised', 'hair-1', 'hair-2', 'hair-3', 'fullbody', 'look-1', 'look-2', 'skin', 'hands', 'context'];
  const memberOf = {}, soloOf = {};
  const groups = catalog.groups.map(g => {
    const c = CLEAN_GROUPS[g.id];
    const members = g.members.map(({ code, position, color, hex }) => { memberOf[code] = { group: g.id, position, memberColor: { label: color, hex } }; return { code, position, color, hex, positionClean: noDot(position) }; });
    return { id: g.id, name: g.name, nameKo: g.nameKo || '', hanja: g.hanja || '', kind: c.kind, kindEn: c.kindEn, stagePos: c.stagePos, line: c.line, why: c.why, look: c.look,
      teaserUrl: c.teaserUrl || '', logo: g.id === 'RIVET' ? '' : logo, members, cuts: (g.cuts || []).map((x, i) => ({ s: wide, l: wide, place: x.place || '', label: x.label || `${i + 1}` })) };
  });
  const solos = (catalog.solos || []).map(s => {
    const c = CLEAN_SOLOS[s.code];
    soloOf[s.code] = { solo: true, position: c.role || s.role, memberColor: { label: s.color, hex: s.hex }, soloTagline: c.tagline };
    return { code: s.code, role: c.role || s.role, color: s.color, hex: s.hex };
  });
  const rosterRank = new Map([...groups.flatMap(g => g.members.map(x => x.code)), ...solos.map(s => s.code)].map((code, i) => [code, i]));
  const models = roster.filter(m => memberOf[m.code] || soloOf[m.code]).sort((a, b) => rosterRank.get(a.code) - rosterRank.get(b.code)).map(m => {
    const extra = (catalog.models || {})[m.code] || {};
    const sm = soloOf[m.code] || null;
    const pub = { ...m, tagline: (sm && sm.soloTagline) || m.tagline || '', hair: m.hair.map(h => ({ label: h.label })), looks: m.looks.map(l => ({ label: l.label })),
      hero: { s: image, l: image, label: '기본', en: 'NEUTRAL' }, alt: null, shots: Object.fromEntries(shots.map(k => [k, { s: image, l: image, label: k, en: k.toUpperCase() }])),
      scenes: [], loop: null, stand: { src: image, ratio: 0.36 }, body: { heads: 8.2 }, colors: [{ label: '머리', hex: '#222222' }, { label: '피부', hex: '#E8C4A8' }, { label: '입술', hex: '#C46A6A' }],
      tagged: [], face: extra.face || null, direction: extra.direction || null, bodyNote: extra.bodyNote || '', spec: false, shotCount: shots.length - 1,
      ...(memberOf[m.code] || (sm ? { solo: true, position: sm.position, memberColor: sm.memberColor } : {})), nameEn: EN_NAME[m.code], positionClean: noDot((memberOf[m.code] || sm).position), fitsClean: (m.fits || []).map(noDot), rolesClean: (m.roles || []).map(noDot),
      wall: { src: null, poster: image, line: wallBook.lines[m.code] || '' } };
    return Object.assign(pub, L.tagModel(pub, catalog));
  });
  const data = { updated: catalog.updated, industries: catalog.industries, moods: catalog.moods, genderWords: catalog.genderWords || {}, compareShots: catalog.compareShots,
    shareBase: '', groups, solos, models, wallOrder: wallBook.order.filter(c => memberOf[c] || soloOf[c]), wallFirst: wallBook.first };
  const rep = { DATA: JSON.stringify(data).replace(/</g, '\\u003c'), LOGIC: read('site-src/casting-logic.js'), APP: read('site-src/app.js'),
    STYLE: read('site-src/style.css'), FONTS: '', FAVICON: image, LOGO: logo, UPDATED: String(catalog.updated || '') };
  return { data, html: '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    read('site-src/template.html').replace(/@@([A-Z]+)@@/g, (_, key) => rep[key]) + '</html>' };
}

// 영문판(12-08): build-site.cjs의 영문판 경로 묶음(EN_ASSET · enAssetPaths · enStylePaths · enHtmlOpen)을 그대로 읽는다.
function enTables() {
  const src = read('build-site.cjs');
  const a = src.indexOf('const EN_ASSET'), b = src.indexOf('// 영문판 경로 끝');
  assert.ok(a > 0 && b > a, 'build-site.cjs의 영문판 경로 묶음');
  return new Function(src.slice(a, b) + '; return { EN_ASSET, enAssetPaths, enStylePaths, enHtmlOpen };')();
}
// 영문판 시험 문서: 한국어판 시험 자료에 고정 문구표(i18n-en.json)를 싣고 template-en.html 원고를 빌드와 같은 경로 규칙으로 채운다.
function fixtureEn(fx) {
  const { enAssetPaths, enStylePaths, enHtmlOpen } = enTables();
  const i18n = JSON.parse(read('site-src/i18n-en.json'));
  const data = { ...fx.data, shareBase: 'https://synk.im/en/pulse/casting/', i18n };
  const svg = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="40"><rect width="30" height="40" fill="#ddd"/></svg>');
  const rep = { DATA: JSON.stringify(data).replace(/</g, '\\u003c'), LOGIC: read('site-src/casting-logic.js'), APP: read('site-src/app.js'),
    STYLE: enStylePaths(read('site-src/style.css')), FONTS: '', FAVICON: svg, LOGO: svg, UPDATED: String(fx.data.updated || '') };
  return { data, i18n, html: '<!doctype html>' + enHtmlOpen + '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    enAssetPaths(read('site-src/template-en.html')).replace(/@@([A-Z]+)@@/g, (_, key) => rep[key]) + '</html>' };
}
// 영문 검색어 → 한국어 추천 낱말(app.js enBrief와 같은 규칙: 긴 별칭부터 한 번씩)
function enBriefOf(q, aliases) {
  let rest = ' ' + String(q).toLowerCase().replace(/\s+/g, ' ') + ' ';
  const out = [];
  for (const k of Object.keys(aliases).sort((a, b) => b.length - a.length)) {
    const key = k.toLowerCase();
    if (key && rest.includes(key)) { out.push(aliases[k]); rest = rest.split(key).join(' '); }
  }
  return out.length ? `${out.join(' ')} ${q}` : q;
}

// 사이트 공용 파비콘(/assets/brand/favicon.svg) — 템플릿 두 장이 사이트 뿌리 기준 절대 경로로 건다.
// built면 site/에 든 파일을 먼저 보고, 없으면 사이트 뿌리 정본을 준다. 둘 다 없으면 false — 서버가 404를 내려 HTTP 오류 검사에 잡힌다.
const FAVICON_FILE = path.join(ROOT, 'docs', '디자인', '브랜드로고_정본_20261209', 'svg', 'favicon.svg');
function serveFavicon(pathname, res, built) {
  // 빌드가 원고의 옛 주소를 홈페이지 정본 주소(/assets/v13/…)로 바꾼다(build-site.cjs svgFavicon)
  if (!['/assets/brand/favicon.svg', '/assets/v13/img/favicon.svg'].includes(pathname)) return false;
  const file = [built && path.join(DIR, 'site', 'assets', 'brand', 'favicon.svg'), FAVICON_FILE].find(f => f && fs.existsSync(f));
  if (!file) return false;
  res.writeHead(200, { 'content-type': 'image/svg+xml' });
  res.end(fs.readFileSync(file));
  return true;
}

// 미디어 요청(문서 기준 상대 경로 /img · /media · /video · /assets)을 돌려준다. built면 site/ 파일, 아니면 원고 시험용 정본 · 합성 스텁.
function serveMedia(pathname, res, built) {
  const types = { '.webp': 'image/webp', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg' };
  if (built) {
    const file = path.resolve(DIR, 'site', '.' + pathname);
    if (file.startsWith(path.join(DIR, 'site') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res); return true;
    }
  } else {
    // 원고의 오리지널 캐릭터 6종 화보(빌드가 정본 폴더에서 site/img로 복사하는 파일)
    const hit = pathname.match(/^\/img\/((?:mongle|solio|noya|yuzu|bito|moru)-studio-169\.webp)$/);
    if (hit) {
      const file = path.join(CHAR_DIR, hit[1]);
      const alt = hit[1] === 'noya-studio-169.webp' ? path.join(CHAR_DIR, 'nero-studio-169.webp') : '';
      const picked = fs.existsSync(file) ? file : (alt && fs.existsSync(alt) ? alt : '');
      if (picked) { res.writeHead(200, { 'content-type': 'image/webp' }); fs.createReadStream(picked).pipe(res); return true; }
      res.writeHead(200, { 'content-type': 'image/webp', 'content-length': TINY_WEBP.length }); res.end(TINY_WEBP); return true;
    }
    // 03 브랜드 맞춤 전속 프로덕션 & 10대 특전 미디어(bespoke-media/, CI 등 git 밖 미디어 부재 시 합성 스텁)
    const bmHit = pathname.match(/^\/media\/([^/]+\.(webp|mp4|mp3))$/);
    if (bmHit) {
      const bmFile = path.resolve(DIR, 'bespoke-media', bmHit[1]);
      const ext = '.' + bmHit[2];
      if (bmFile.startsWith(path.join(DIR, 'bespoke-media') + path.sep) && fs.existsSync(bmFile) && fs.statSync(bmFile).isFile()) {
        res.writeHead(200, { 'content-type': types[ext], 'content-length': fs.statSync(bmFile).size });
        fs.createReadStream(bmFile).pipe(res); return true;
      }
      const stub = ext === '.mp4' ? TINY_MP4 : ext === '.mp3' ? TINY_MP3 : TINY_WEBP;
      res.writeHead(200, { 'content-type': types[ext], 'content-length': stub.length });
      res.end(stub); return true;
    }
    const biHit = pathname.match(/^\/img\/bespoke\/([^/]+\.webp)$/);
    if (biHit) {
      const biFile = path.resolve(DIR, 'bespoke-media', 'bespoke', biHit[1]);
      if (biFile.startsWith(path.join(DIR, 'bespoke-media', 'bespoke') + path.sep) && fs.existsSync(biFile) && fs.statSync(biFile).isFile()) {
        res.writeHead(200, { 'content-type': 'image/webp', 'content-length': fs.statSync(biFile).size });
        fs.createReadStream(biFile).pipe(res); return true;
      }
      res.writeHead(200, { 'content-type': 'image/webp', 'content-length': TINY_WEBP.length });
      res.end(TINY_WEBP); return true;
    }
    const vhit = pathname.match(/^\/video\/(char-(?:mongle|solio|noya|yuzu-3d|bito-3d|moru-3d)\.mp4)$/);
    if (vhit) {
      const localMp4 = [path.join(DIR, 'wall', vhit[1]), path.join(DIR, 'site/video', vhit[1])].find(p => fs.existsSync(p));
      if (localMp4) { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': fs.statSync(localMp4).size }); fs.createReadStream(localMp4).pipe(res); return true; }
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': TINY_MP4.length }); res.end(TINY_MP4); return true;
    }
  }
  return false;
}

async function launch(chromium) {
  try { return await chromium.launch({ channel: 'chrome', headless: true }); }
  catch (error) {
    // Chrome이 없는 서버(리눅스 작업 자리)에서는 설치된 Chromium으로 돈다
    const exe = [process.env.PULSE_QA_CHROME, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p));
    if (!exe) throw error;
    return chromium.launch({ executablePath: exe, headless: true });
  }
}

test('PULSE: 리디자인 캐스팅북 실제 Chrome 회귀', { timeout: 180_000 * CPU }, async t => {
  const { chromium } = require(require.resolve('playwright', { paths: [ROOT, path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules')] }));
  // 빌드 뒤에는 같은 동작을 생성된 HTML에서도 확인할 수 있다(site/는 git 밖 — 빌드한 작업본에서).
  const built = process.env.PULSE_QA_PAGE || '';
  assert.ok(['', 'index.html', 'artifact.html'].includes(built));
  const fx = fixture();
  const rawHtml = built ? read('site/' + built) : fx.html;
  // artifact.html은 claude.ai 호스트가 껍데기(doctype · viewport)를 씌워 여는 조각이다
  const html = built === 'artifact.html' && !/name="viewport"/i.test(rawHtml)
    ? '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + rawHtml + '</html>'
    : rawHtml;
  const data = built ? JSON.parse(html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1]) : fx.data;
  const TAX = { industries: data.industries, moods: data.moods, genderWords: data.genderWords };
  const run = createQaRun({ root: ROOT, label: 'pulse-casting-browser',
    sources: [REL + '/site-src', REL + '/roster-v2.json', REL + '/catalog.json', REL + '/wall.json', REL + '/build-site.cjs', 'tests/pulse-casting-browser.test.cjs', ...(built ? [REL + '/site/' + built] : [])],
    target: { product: 'PULSE casting', page: built || 'current source with inert media' }, synthetic: true });
  const checks = [];
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://local').pathname;
    if (pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(html); }
    if (serveFavicon(pathname, res, built)) return;
    if (serveMedia(pathname, res, built)) return;
    res.writeHead(404); res.end();
  });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    run.finish({ ok: checks.length > 0 && checks.every(check => check.ok), checks });
    console.log('PULSE 브라우저 근거: ' + path.relative(ROOT, run.manifestPath));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  browser = await launch(chromium);
  run.update({ target: { url }, runtime: { browser: browser.version() } });

  // 저장값은 구판(pulse-casting-v3) 꼴로 넣는다 — 구판의 ask · 16명 밖 옛 코드(M01)를 새 화면이 이어받고 거르는지도 같이 본다
  async function withPage(pkg, fn, options = {}, ask = '') {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference', ...options });
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(5000 * CPU);
    if (CPU > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', req => {
      if (req.url().startsWith(url) && !(req.resourceType() === 'media' && req.failure()?.errorText === 'net::ERR_ABORTED')) {
        errors.push(`requestfailed ${req.url()}: ${req.failure()?.errorText || ''}`);
      }
    });
    page.on('response', res => { if (res.url().startsWith(url) && res.status() >= 400) errors.push(`http ${res.status()} ${res.url()}`); });
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await context.route('**/*', route => route.request().url().startsWith(url) || route.request().url().startsWith('data:') ? route.continue() : route.abort());
    await page.addInitScript(({ pkg, ask }) => {
      if (!sessionStorage.getItem('qa-seeded')) {
        localStorage.setItem('pulse-casting-v3', JSON.stringify({ pkg, sel: { F08: { hair: 2 }, M01: { hair: 1 } }, ask }));
        sessionStorage.setItem('qa-seeded', '1');
      }
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.__copied = text; } } });
    }, { pkg, ask });
    try { await fn(page); assert.deepEqual(errors, [], '브라우저 실행 오류가 없어야 한다'); }
    finally { await context.close(); }
  }
  async function check(name, fn) {
    await t.test(name, async () => {
      try { await fn(); checks.push({ name, ok: true }); }
      catch (error) { checks.push({ name, ok: false, error: error.message }); throw error; }
    });
  }
  const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('pulse-casting-v3') || '{}'));
  const copiedHash = page => page.evaluate(() => new URL(window.__copied).hash);
  const hashOf = page => page.evaluate(() => location.hash);
  const cards = page => page.locator('#view-pkg .cc').evaluateAll(els => els.map(el => el.dataset.code));
  // 화면 안(지연 불러오기 말고 지금 보이는) 그림이 다 들어왔는지
  const imagesDone = page => page.waitForFunction(() => [...document.images].filter(img => { const r = img.getBoundingClientRect(); return img.offsetParent && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; }).every(img => img.complete && img.naturalWidth > 0));
  // 부드러운 스크롤이 끝까지 가서 문의 글이 머리 막대 아래에 섰는지(scroll-margin-top 76px, 문서 끝이면 끝까지)
  const inquiryVisible = page => page.waitForFunction(() => {
    const el = document.querySelector('#inq'), r = el && el.getBoundingClientRect();
    if (!r || !el.offsetParent) return false;
    const end = document.documentElement.scrollHeight - innerHeight, target = Math.min(r.top + scrollY - 76, end);
    // 문서 끝까지 내려간 경우, 새로 연 문서는 스크롤 뒤 글꼴 · 탭 표시가 자리 잡으며 몇 px 늘 수 있다 — 끝 근처면 된다
    const settled = Math.abs(scrollY - target) < 3 || (target === end && end - scrollY < 24);
    return r.top >= 0 && r.top < innerHeight - 100 && settled;
  });
  const overflow = page => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth);

  await check('받은 공유 링크는 모델 · 헤어를 보이고, 셋째 자리를 0으로 맞춰 다시 공유하며, 내 목록 공유는 담은 모델 · 헤어를 담는다', async () => {
    await withPage(['F08', 'M01'], async page => {
      await page.goto(url + sharedHash);
      await page.locator('#view-pkg .cc').first().waitFor();
      assert.deepEqual(await cards(page), ['F08', 'F12']);
      assert.match(await page.locator('.cc[data-code="F08"] .cc-pick').innerText(), /헤어 시안\s+02 /);
      assert.equal(await page.locator('[data-act="take-share"]').count(), 1, '받은 조합은 「내 목록으로 가져오기」가 있다');
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), sharedInq, '상단 섭외 문의도 받은 조합의 문의 글');
      assert.equal(await page.locator('.pk-head a[data-inq]').getAttribute('href'), sharedInq);
      await page.locator('[data-act="share-link"]').click();
      assert.equal(await copiedHash(page), reshared, '받은 조합 재공유는 셋째 자리를 0으로');
      await page.locator('#sl-link').click();
      // hashchange는 클릭 뒤 따로 온다 — 받은 조합 표시(가져오기 단추)가 사라질 때까지
      await page.waitForFunction(() => location.hash === '#pkg' && !document.querySelector('[data-act="take-share"]'));
      assert.deepEqual(await cards(page), ['F08'], '10명 밖 옛 코드(M01)는 내 목록에서 걸러진다');
      assert.match(await page.locator('.pk-sub').innerText(), /종료된 코드\(M01\)는 담은 목록에서 제외했습니다/);
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), '#pkg-inq');
      await page.locator('[data-act="share-link"]').click();
      assert.equal(await copiedHash(page), '#p-F08.2.0');
      assert.deepEqual((await stored(page)).pkg, ['F08']);
    });
  });

  await check('받은 공유 링크에서 빈 내 목록(#pkg)으로 가면 받은 모델이 문의 글에 섞이지 않는다', async () => {
    await withPage([], async page => {
      await page.goto(url + sharedHash);
      await page.locator('#view-pkg .cc').first().waitFor();
      await page.locator('#sl-link').click();
      await page.getByRole('heading', { name: '아직 담은 모델이 없습니다' }).waitFor();
      assert.equal(await page.locator('#view-pkg .cc').count(), 0);
      const inquiry = await page.locator('#inq-text').inputValue();
      assert.doesNotMatch(inquiry, /F08|F12|윤슬|카린/);
      assert.match(inquiry, /^안녕하세요\. SYNK PULSE 캐스팅북을 보고 문의합니다\./);
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), '#pkg-inq');
      await page.locator('[data-act="share-link"]').count().then(n => assert.equal(n, 0, '빈 목록은 공유 링크 단추가 없다'));
      assert.deepEqual((await stored(page)).pkg, []);
    });
  });

  await check('2팀 스위처 · 화보 1/2 전환 · 솔로 2인 섹션 · 팀 4명 담기, 해체 팀 #g-OPALIN/#g-SWELL은 안전하게 로스터로 연다', async () => {
    await withPage([], async page => {
      await page.goto(url);
      await page.locator('#teams .team').first().waitFor();
      assert.deepEqual(await page.locator('#teams .team').allInnerTexts(), TEAMS);
      assert.deepEqual(await page.locator('#solo-grid .pf').evaluateAll(els => els.map(el => el.dataset.code)), SOLOS, '솔로 모델 2인');
      for (const r of RETIRED) assert.equal(await page.locator(`.pf[data-code="${r}"]`).count(), 0, `${r} 퇴역 모델 미노출`);
      assert.equal(await page.evaluate(() => document.body.dataset.view), 'roster');
      for (const id of TEAMS) {
        await page.locator(`#teams .team[data-team="${id}"]`).click();
        assert.equal(await page.locator(`#teams .team[data-team="${id}"]`).getAttribute('aria-pressed'), 'true');
        assert.deepEqual(await page.locator('#team-grid .pf').evaluateAll(els => els.map(el => el.dataset.code)), membersOf(id), id + ' 멤버 넷');
        assert.deepEqual(await page.locator('.stage-ph.on').evaluateAll(els => els.map(el => el.dataset.g + ':' + el.dataset.i)), [id + ':0'], id + ' 화보 1');
        assert.match(await page.locator('#stage-cap').innerText(), new RegExp(data.groups.find(g => g.id === id).kind));
      }
      await page.locator('#cut-pick button[data-v="1"]').click();
      assert.deepEqual(await page.locator('.stage-ph.on').evaluateAll(els => els.map(el => el.dataset.g + ':' + el.dataset.i)), ['NOCTIN:1'], '화보 2');
      assert.equal(await page.locator('#cut-pick button[data-v="1"]').getAttribute('aria-pressed'), 'true');
      await page.locator('#teams .team[data-team="RIVET"]').click();
      assert.equal(await page.locator('#cut-pick button[data-v="0"]').getAttribute('aria-pressed'), 'true', '팀을 바꾸면 화보 1부터');
      await page.locator('[data-act="team-add"]').click();
      assert.deepEqual((await stored(page)).pkg, membersOf('RIVET'));
      assert.equal(await page.locator('#sl-count').innerText(), '4');
      assert.equal(await page.locator('[data-act="team-add"]').innerText(), '담은 모델에서 비교');
      await page.screenshot({ path: path.join(run.out, 'roster-desktop.png') });
    });
    for (const [hash, id] of [['#g-RIVET', 'RIVET'], ['#g-NOCTIN', 'NOCTIN']]) await withPage([], async page => {
      const startTeam = id === 'NOCTIN' ? 'RIVET' : 'NOCTIN';
      await page.goto(url + '#g-' + startTeam);
      await page.locator(`#teams .team[data-team="${startTeam}"][aria-pressed="true"]`).waitFor();
      await page.goto(url + hash);
      await page.locator(`#teams .team[data-team="${id}"][aria-pressed="true"]`).waitFor();
      assert.equal(await page.evaluate(() => document.body.dataset.view), 'roster', hash);
      assert.deepEqual(await page.locator('#team-grid .pf').evaluateAll(els => els.map(el => el.dataset.code)), membersOf(id), hash);
      await checkTeamTeaser(page, id, 'ko');
    });
    // 해체된 팀(#g-OPALIN · #g-SWELL)은 솔로 구역(#solo)으로 안내 토스트와 함께 열고, 퇴역 코드(#m-F09 · #m-F10)는 로스터로 안전 폴백
    for (const hash of ['#g-OPALIN', '#g-SWELL', '#g-O' + 'FALIN', '#g-O' + 'PALINE']) await withPage([], async page => {
      await page.goto(url + hash);
      await page.waitForFunction(() => document.body.dataset.view === 'roster' && !document.querySelector('#view-roster').hidden);
      await page.waitForFunction(() => document.querySelector('#toast')?.classList.contains('on'));
      assert.match(await page.locator('#toast').innerText(), /윤슬은 RIVET에 합류했고, 노아와 시우가 전속 솔로 모델로 활동합니다/, hash + ' 개편 안내 토스트');
      assert.equal(await page.locator('.rail [data-rail="idol"]').getAttribute('aria-current'), 'true', hash + ' 레일 강조');
    });
    for (const hash of ['#m-F09', '#m-F10']) await withPage([], async page => {
      await page.goto(url + hash);
      await page.waitForFunction(() => document.body.dataset.view === 'roster' && !document.querySelector('#view-roster').hidden);
    });
    // 12-15 퇴역한 F15 보니도 같은 안내로 걸러진다
    await withPage(['F15', 'F08'], async page => {
      await page.goto(url + '#pkg');
      await page.locator('#view-pkg .cc').first().waitFor();
      assert.deepEqual(await cards(page), ['F08']);
      assert.match(await page.locator('.pk-sub').innerText(), /종료된 코드\(F15 보니\)는 담은 목록에서 제외했습니다/);
    });
    // 담은 목록에 퇴역 모델(F09 세린)이 있던 손님이 로스터에서 팀을 바꾼 뒤 새로고침해도 #pkg 방문 전까지 제외 안내가 유지된다
    await withPage(['F09', 'F12'], async page => {
      await page.goto(url);
      await page.locator('#teams .team[data-team="NOCTIN"]').click();
      await page.reload();
      await page.goto(url + '#pkg');
      await page.locator('#view-pkg .cc').first().waitFor();
      assert.deepEqual(await cards(page), ['F12']);
      assert.match(await page.locator('.pk-sub').innerText(), /종료된 코드\(F09 세린\)는 담은 목록에서 제외했습니다/);
    });
    for (const [hash, view] of [['#board', 'roster'], ['#swipe', 'roster'], ['#row', 'all'], ['#row-F08', 'model'], ['#row-F09', 'all']]) await withPage([], async page => {
      await page.goto(url + hash);
      await page.waitForFunction(view => document.body.dataset.view === view && !document.querySelector('#view-' + view).hidden, view);
    });
  });

  await check('상단 「광고 맞춤 찾기」를 열고 「하이엔드 향수」를 고르면 어울리는 아티스트가 앞에 서고, 초기화하면 돌아온다', async () => {
    await withPage([], async page => {
      await page.goto(url);
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await page.locator('#brief').getAttribute('inert'), '');
      await page.locator('#find-toggle').click();
      await page.waitForFunction(() => document.querySelector('#brief').classList.contains('open') && !document.querySelector('#brief').hasAttribute('inert'));
      assert.equal(await page.locator('#find-toggle').getAttribute('aria-expanded'), 'true');
      await page.locator('.chip[data-chip="하이엔드 향수"]').click();
      await page.waitForFunction(() => location.hash === '#all' && document.querySelector('#view-all .grid .pf'));
      assert.equal(await page.locator('.chip[data-chip="하이엔드 향수"]').getAttribute('aria-pressed'), 'true');
      const recs = L.recommend(data.models, { product: '하이엔드 향수', industry: '', moods: [] }, TAX, data.models.length).map(r => r.model.code);
      assert.ok(recs.length > 0, '하이엔드 향수에 맞는 아티스트가 있다');
      const order = await page.locator('#view-all .grid .pf').evaluateAll(els => els.map(el => [el.dataset.code, el.classList.contains('dim'), !!el.querySelector('.pf-why')]));
      assert.deepEqual(order.slice(0, recs.length).map(x => x[0]), recs, '추천 순서대로 앞에');
      assert.ok(order.slice(0, recs.length).every(x => !x[1] && x[2]), '앞에 선 아티스트는 흐리지 않고 이유가 붙는다');
      assert.ok(order.slice(recs.length).every(x => x[1]), '나머지는 흐리게');
      assert.match(await page.locator('#brief-res').innerText(), new RegExp(`${recs.length}명을 먼저 정렬했습니다`));
      assert.equal((await stored(page)).q, '하이엔드 향수');
      await page.locator('#brief-clear').click();
      await page.waitForFunction(() => !document.querySelector('#view-all .pf.dim') && !document.querySelector('#view-all .v-note'));
      assert.equal(await page.locator('#brief-res').innerText(), '');
      assert.equal((await stored(page)).q, '');
      assert.equal(await page.locator('#view-all .grid .pf').count(), data.models.length);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#brief').classList.contains('open'));
    });
    // 구판 광고 내용 칸(ask)은 찾기 바로 이어받는다
    await withPage([], async page => {
      await page.goto(url + '#all');
      await page.locator('#view-all .v-note').waitFor();
      assert.equal(await page.locator('#brief-q').inputValue(), '하이엔드 향수');
    }, {}, '하이엔드 향수');
  });

  await check('아티스트 상세 북: 2장 펼침, 표정과 각도 · 헤어 시안 · 키 비교 탭, 라이트박스, 구판 #m-…-motion은 화보 탭', async () => {
    await withPage([], async page => {
      await page.goto(url + '#m-F08');
      await page.locator('.vw-spread').waitFor();
      assert.equal(await page.locator('.mb-name').innerText(), nameOf('F08'));
      assert.equal(await page.locator('.mb-en').innerText(), 'YUNSEUL');
      assert.equal(await page.locator('.vw-spread .vw-frame').count(), 2, '잡지 펼침면 2장');
      assert.equal(await page.locator('#mbt-photo').getAttribute('aria-selected'), 'true');
      assert.equal(await page.locator('#vw-count').innerText(), '01 / 08');
      await page.locator('[data-act="vw-next"]').click();
      await page.waitForFunction(() => document.querySelector('#vw-count').textContent === '02 / 08');
      await page.locator('#mbt-digital').click();
      assert.match(await page.locator('#mbt-digital').innerText(), /표정과 각도/);
      await page.locator('.vw-spread').waitFor();
      assert.equal(await page.locator('#vw-count').innerText(), '01 / 09');
      await page.locator('#mbt-hair').click();
      assert.match(await page.locator('#mbt-hair').innerText(), /헤어 시안/);
      assert.equal(await page.locator('.hair-opt').count(), roster.find(m => m.code === 'F08').hair.length);
      await page.locator('.hair-opt[data-i="1"]').click();
      assert.equal(await page.locator('.hair-opt[data-i="1"]').getAttribute('aria-pressed'), 'true');
      assert.equal((await stored(page)).sel.F08.hair, 1);
      assert.equal(await page.locator('.voice p:not(.field-lab)').innerText(), VOICE_LINE);
      await page.locator('#mbt-height').click();
      assert.match(await page.locator('#mbt-height').innerText(), /키 비교/);
      assert.equal(await page.locator('#mb-lu .lu-fig').count(), 4, '같은 팀 4명(RIVET)');
      assert.equal(await page.locator('#mb-lu .lu-fig.on').count(), 1);
      await page.locator('[data-role="mb-lu"] button[data-v="all"]').click();
      assert.deepEqual(await page.locator('#mb-lu .lu-fig').evaluateAll(els => els.map(el => el.getAttribute('href').slice(3)).sort()), [...MEMBERS].sort(), '전체 10명 코드 일치');
      await page.locator('#mbt-photo').click();
      await page.locator('.vw-frame').first().click();
      await page.waitForFunction(() => document.querySelector('#lightbox').open);
      assert.match(await page.locator('#lightbox .vw-count').innerText(), /^01 \/ 08$/);
      await page.keyboard.press('ArrowRight');
      assert.match(await page.locator('#lightbox .vw-count').innerText(), /^02 \/ 08$/);
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
      assert.match(await page.locator('#lightbox .vw-count').innerText(), /^08 \/ 08$/);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#lightbox').open);
      await page.locator('.mb-toggle').click();
      assert.deepEqual((await stored(page)).pkg, ['F08']);
      await page.screenshot({ path: path.join(run.out, 'model-book-desktop.png') });
    });
    for (const [hash, tab] of [['#m-F08-motion', 'photo'], ['#m-F08-book', 'photo'], ['#m-F08-dig', 'digital'], ['#m-F08-hair', 'hair'], ['#m-F08-prof', 'height'], ['#F08', 'photo']]) await withPage([], async page => {
      await page.goto(url + hash);
      await page.locator(`#mbt-${tab}[aria-selected="true"]`).waitFor();
      assert.equal(await page.evaluate(() => document.body.dataset.view), 'model', hash);
    });
  });

  await check('3축: 오리지널 캐릭터 6종 화보와 라이트박스, 협업 문의, 브랜드 맞춤 전속 제작 탭이 문의 글에 그대로 들어간다', async () => {
    const near = (a, b) => Math.abs(a - b) < 1.5;
    const charInq = (name, en) => `안녕하세요. SYNK PULSE 캐스팅북을 보고 문의합니다.\n\n[${name} 협업 문의]\n캐릭터: ${name} ${en}\n\n상담에서 함께 정하고 싶은 것: 협업 분야와 사용 매체, 기간, 제작 수량`;
    // 몽글 문의 글은 캐릭터가 늘기 전과 한 글자도 같아야 한다
    const MONGLE_INQ = '안녕하세요. SYNK PULSE 캐스팅북을 보고 문의합니다.\n\n[몽글 협업 문의]\n캐릭터: 몽글 MONGLE\n\n상담에서 함께 정하고 싶은 것: 협업 분야와 사용 매체, 기간, 제작 수량';
    await withPage([], async page => {
      await page.goto(url + '#character');
      await page.locator('#character .char-fig').first().waitFor();
      assert.equal(await page.locator('#character .char-fig').count(), 6, '오리지널 캐릭터 6종');
      assert.deepEqual(await page.locator('#character .char-fig').evaluateAll(els => els.map(el => [el.dataset.char, el.querySelector('.char-shot').dataset.i, el.querySelector('img').getAttribute('src'), el.querySelector('[data-inq]').dataset.inq])),
        CHARS.map(([id], i) => [id, String(i), `img/${id}-studio-169.webp`, id]), '원고 차례와 화보 주소, 문의 단추');
      assert.deepEqual(await page.locator('#character .char-shot').evaluateAll(els => els.map(el => [el.dataset.video || '', !!el.querySelector('.char-motion-tag')])), CHARS.map(([id]) => [`video/${CHAR_MOTION[id]}`, true]), '여섯 캐릭터 모두 MOTION 표시와 제 영상을 단다');
      assert.equal(await page.locator('#next-ip, #character .next').count(), 0, 'UPCOMING 준비 중 칸은 빠졌다');
      if (charsReady || built) for (const [id] of CHARS) {
        const sel = `#character .char-fig[data-char="${id}"] img`;
        await page.locator(sel).scrollIntoViewIfNeeded();
        await page.waitForFunction(s => { const img = document.querySelector(s); return img.complete && img.naturalWidth > 0; }, sel);
      }
      // 데스크톱 6칸 격자: 셋씩 두 줄, 칸 폭이 모두 같다. 같은 줄의 문의 단추는 바닥 선이 같다. 각진 사진과 그림자 0.
      const box = await page.locator('#character .char-fig').evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect(), b = el.querySelector('.btn').getBoundingClientRect(), img = el.querySelector('img'), cs = getComputedStyle(img);
        return { y: r.top + scrollY, w: r.width, btn: b.bottom + scrollY, radius: cs.borderRadius, shadow: getComputedStyle(el).boxShadow + cs.boxShadow };
      }));
      assert.ok(near(box[0].y, box[1].y) && near(box[1].y, box[2].y), '몽글, 솔리오, 노야는 윗줄 한 줄');
      assert.ok(box[3].y > box[0].y && near(box[3].y, box[4].y) && near(box[4].y, box[5].y), '유주, 비토, 모루는 아랫줄 한 줄');
      assert.ok(box.every(x => near(x.w, box[0].w)), '여섯 칸의 폭이 같다');
      assert.ok(near(box[0].btn, box[1].btn) && near(box[1].btn, box[2].btn) && near(box[3].btn, box[4].btn) && near(box[4].btn, box[5].btn), '같은 줄의 문의 단추는 바닥 선이 같다');
      assert.ok(box.every(x => x.radius === '0px' && x.shadow === 'nonenone'), '각진 사진, 그림자 0');
      await page.locator('#character').screenshot({ path: path.join(run.out, 'character-desktop.png') });
      // 화보를 누르면 라이트박스가 그 캐릭터부터 열리고 좌우로 넘긴다
      const lbPoster = () => page.locator('#lightbox .lb-body video').getAttribute('poster');
      const lbVid = () => page.locator('#lightbox .lb-body video').getAttribute('src');
      await page.locator('#character .char-shot[data-i="0"]').click();
      await page.waitForFunction(() => document.querySelector('#lightbox').open);
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '01 / 06');
      assert.equal(await page.locator('#lightbox .lb-top .t').innerText(), '오리지널 캐릭터 MONGLE');
      assert.equal(await lbPoster(), 'img/mongle-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-mongle.mp4');
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '02 / 06');
      assert.equal(await lbPoster(), 'img/solio-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-solio.mp4');
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '06 / 06');
      // 모루도 확대 보기에서 제 영상이 돈다
      assert.equal(await lbPoster(), 'img/moru-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-moru-3d.mp4');
      assert.ok(await page.locator('#lightbox .lb-body video').isVisible());
      assert.ok(!(await page.locator('#lightbox .lb-body img').isVisible()));
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#lightbox').open);
      await page.locator('#character .char-shot[data-i="2"]').click();
      await page.waitForFunction(() => document.querySelector('#lightbox').open);
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '03 / 06', '노야 화보는 노야부터');
      assert.equal(await lbPoster(), 'img/noya-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-noya.mp4');
      await page.locator('#lightbox [data-act="lb-close"]').click();
      await page.waitForFunction(() => !document.querySelector('#lightbox').open);
      // 여섯 캐릭터의 협업 문의: 문의 글과 메일 제목이 그 캐릭터 이름으로
      for (const [id, name, en] of CHARS) {
        if (id !== 'mongle') {
          await page.evaluate(() => { location.hash = '#character'; });
          await page.waitForFunction(() => document.body.dataset.view === 'roster' && !document.querySelector('#view-roster').hidden);
        }
        await page.locator(`#character [data-inq="${id}"]`).click();
        await page.waitForFunction(() => location.hash === '#pkg-inq');
        await inquiryVisible(page);
        assert.equal(await page.locator('#inq-text').inputValue(), id === 'mongle' ? MONGLE_INQ : charInq(name, en), id + ' 문의 글');
        assert.match(decodeURIComponent(await page.locator('#inq-mail').getAttribute('href')), new RegExp(`subject=\\[SYNK PULSE\\] ${name} 협업 문의&body=`), id + ' 메일 제목');
        assert.equal((await stored(page)).inqMode, id);
      }
      let inquiry;
      await page.goto(url + '?fresh#bespoke');
      await page.locator('#bt-mascot').click();
      assert.equal(await page.locator('#bt-mascot').getAttribute('aria-selected'), 'true');
      assert.ok(await page.locator('#bp-mascot').isVisible());
      assert.ok(!(await page.locator('#bp-brand').isVisible()));
      await page.locator('#bt-mascot').focus();
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#bt-brand').getAttribute('aria-selected'), 'true', '방향키로 탭을 옮긴다');
      assert.ok(await page.locator('#bp-brand').isVisible());
      // 10대 특전 체험 탭 10개 확인 및 마지막 탭 전환
      assert.equal(await page.locator('#bespoke-extras .bx-tabs [role="tab"]').count(), 10, '10대 특전 탭 10개');
      await page.locator('#bxt-rulebook').click();
      assert.equal(await page.locator('#bxt-rulebook').getAttribute('aria-selected'), 'true');
      assert.ok(await page.locator('#bxp-rulebook').isVisible());
      await page.locator('#bt-mascot').click();
      await page.locator('.bes-go').click();
      await page.waitForFunction(() => location.hash === '#pkg-inq');
      await inquiryVisible(page);
      inquiry = await page.locator('#inq-text').inputValue();
      assert.match(inquiry, /\[브랜드 맞춤 전속 프로덕션 문의\]\n- 업종: .+\n- 희망 구성: 3D 오리지널 IP와 마스코트/);
      assert.equal((await stored(page)).besType, '3D 오리지널 IP와 마스코트');
    });
    // 옛 「다음 캐릭터 준비 중」 칸 주소(#next-ip)는 오리지널 캐릭터 구역으로 열리고 목차도 그 구역을 가리킨다
    await withPage([], async page => {
      await page.goto(url + '#next-ip');
      await page.waitForFunction(() => document.body.dataset.view === 'roster' && Math.abs(document.querySelector('#character').getBoundingClientRect().top - 76) < 4
        && document.querySelector('.rail [data-rail="character"]').getAttribute('aria-current') === 'true');
    });
  });

  await check('상단 「섭외 문의」와 받은 조합의 「문의 글로 이동」: 문의 글로 이동, 주소 전환, 같은 주소 반복 클릭', async () => {
    await withPage(MEMBERS, async page => {
      await page.goto(url + '#pkg-inq');
      await imagesDone(page);
      await inquiryVisible(page);
      await page.screenshot({ path: path.join(run.out, 'inquiry-own.png') });
      await page.locator('.hd-nav [data-nav="roster"]').click();
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), '#pkg-inq');
      await page.locator('.hd-cta').click();
      await inquiryVisible(page);
      assert.equal(await hashOf(page), '#pkg-inq');
      // 같은 주소(#pkg-inq)에서 다시 눌러도 문의 글로
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.locator('.hd-cta').click();
      await inquiryVisible(page);
      assert.equal(await hashOf(page), '#pkg-inq');
    });
    await withPage(['M11'], async page => {
      await page.goto(url + sharedHash);
      await page.locator('#view-pkg .cc').first().waitFor();
      await imagesDone(page);
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), sharedInq);
      await page.locator('.pk-head a[data-inq]').click();
      await inquiryVisible(page);
      assert.equal(await hashOf(page), sharedHash, '받은 조합 화면 안에서 문의 글로 내려간다');
      let inquiry = await page.locator('#inq-text').inputValue();
      assert.match(inquiry, /F08/); assert.match(inquiry, /F12/); assert.doesNotMatch(inquiry, /M11/);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.locator('.hd-cta').click();
      await inquiryVisible(page);
      assert.equal(await hashOf(page), sharedHash);
      inquiry = await page.locator('#inq-text').inputValue();
      assert.match(inquiry, /F08/); assert.match(inquiry, /F12/); assert.doesNotMatch(inquiry, /M11/);
      await page.screenshot({ path: path.join(run.out, 'inquiry-shared.png') });
      // 받은 조합의 문의 글 주소를 새로 열어도 그 조합 — 다른 화면으로 나가면 상단 섭외 문의는 내 문의 글로 돌아온다
      await page.goto(url + '?fresh' + sharedInq);
      await imagesDone(page);
      await inquiryVisible(page);
      assert.match(await page.locator('#inq-text').inputValue(), /F08/);
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), sharedInq);
      await page.locator('.hd-nav [data-nav="roster"]').click();
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), '#pkg-inq');
      await page.locator('.hd-cta').click();
      await inquiryVisible(page);
      inquiry = await page.locator('#inq-text').inputValue();
      assert.match(inquiry, /M11/); assert.doesNotMatch(inquiry, /F08|F12/);
    });
  });

  await check('오리지널 5종 공식 쇼츠(한국어): 시즌 1 전 6편(EP.01~06) 한국어 쇼츠와 @synkoriginals 채널이 새 창 링크로, 데스크톱 3열 · 390px 1열에 가로 넘침 0', async () => {
    await withPage([], async page => { await page.goto(url + '#character'); await checkShorts(page, 'ko', 3); });
    await withPage([], async page => {
      await page.goto(url + '#character'); await checkShorts(page, 'ko', 1);
      await page.locator('#character .shorts').screenshot({ path: path.join(run.out, 'shorts-mobile.png') });
    }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  });

  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  await check('휴대폰(390×844) 첫 화면과 모델 북 · 담은 모델에 가로 넘침이 없고, 첫 화면에 팀 화보와 멤버가 보인다', async () => {
    await withPage(['F08', 'F12'], async page => {
      await page.goto(url);
      await page.locator('#teams .team').first().waitFor();
      await imagesDone(page);
      assert.equal(await overflow(page), 0, '첫 화면 가로 넘침');
      assert.ok(await page.locator('.m-filter').isVisible(), '상단 4분류 탭');
      assert.ok(!(await page.locator('.rail').isVisible()), '휴대폰에서는 목차 레일을 숨긴다');
      const stage = await page.locator('.stage-ph.on').boundingBox();
      assert.ok(stage && stage.y < 844 && stage.width <= 390, '팀 화보가 첫 화면에');
      assert.equal(await page.locator('#team-grid .pf').count(), 4);
      const firstPf = await page.locator('#team-grid .pf').first().boundingBox();
      assert.ok(firstPf && firstPf.y < 844, '첫 멤버 카드가 첫 화면 뷰포트와 겹친다');
      await page.screenshot({ path: path.join(run.out, 'roster-mobile.png') });
      await page.locator('#solo').scrollIntoViewIfNeeded();
      await imagesDone(page);
      await page.locator('#solo').screenshot({ path: path.join(run.out, 'solo-mobile.png') });
      await page.locator('.m-filter button[data-v="character"]').click();
      assert.ok(await page.locator('#character').isVisible());
      assert.ok(!(await page.locator('#idol').isVisible()));
      // 캐릭터 6종은 휴대폰에서 한 줄에 하나씩, 가로 넘침 없이
      const cols = await page.locator('#character .char-fig').evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.left, r.width]; }));
      assert.equal(cols.length, 6);
      assert.ok(cols.every(([l, w]) => Math.abs(l - cols[0][0]) < 1 && Math.abs(w - cols[0][1]) < 1), '휴대폰 캐릭터 1열');
      assert.equal(await overflow(page), 0, '캐릭터 구역 가로 넘침');
      await page.locator('#character .char-fig[data-char="mongle"]').screenshot({ path: path.join(run.out, 'character-mobile.png') });
      // 캐릭터를 크게 볼 때 제목이 길어도 닫기 단추가 화면 안에 있고, 이름이 잘리지 않는다(12-27 전에는 단추가 오른쪽으로 밀려났다)
      for (const [i, [, , en]] of CHARS.entries()) {
        await page.locator(`#character .char-shot[data-i="${i}"]`).tap();
        await page.waitForFunction(() => document.querySelector('#lightbox').open);
        const lb = await page.evaluate(() => { const d = document.querySelector('#lightbox'), t = d.querySelector('.lb-top .t'); return { over: d.scrollWidth - d.clientWidth, close: d.querySelector('[data-act="lb-close"]').getBoundingClientRect().right, cut: t.scrollHeight - t.clientHeight, text: t.innerText }; });
        assert.equal(lb.over, 0, en + ' 크게 보기 가로 넘침');
        assert.ok(lb.close <= 390, `${en} 닫기 단추 오른쪽 ${lb.close}`);
        assert.ok(lb.cut <= 1 && lb.text.endsWith(en), `${en} 이름이 잘렸다: ${lb.text}`);
        await page.locator('#lightbox [data-act="lb-close"]').tap();
        await page.waitForFunction(() => !document.querySelector('#lightbox').open);
      }
      const routes = [['#m-F08', 'model'], ['#pkg', 'pkg'], ['#all', 'all'], ['#lineup', 'lineup']];
      for (let idx = 0; idx < routes.length; idx++) {
        const [hash, expectedView] = routes[idx];
        await page.goto(url + `?fresh-${idx}` + hash);
        await page.waitForFunction(v => document.body.dataset.view === v && !document.querySelector('#view-' + v).hidden, expectedView);
        await imagesDone(page);
        await page.waitForTimeout(120);
        assert.equal(await overflow(page), 0, hash + ' 가로 넘침');
        if (hash === '#m-F08') await page.screenshot({ path: path.join(run.out, 'model-book-mobile.png') });
      }
    }, phone);
  });

  await check('본문 건너뛰기(.skip)는 현재 뷰를 유지하고, 로스터 밖 모델만 담긴 구판 공유 링크는 내 목록과 섞이지 않는다', async () => {
    await withPage(['F08'], async page => {
      await page.goto(url + '#all');
      await page.waitForFunction(() => document.body.dataset.view === 'all');
      await page.locator('a.skip').focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => document.body.dataset.view), 'all', 'skip 클릭이 홈으로 이탈하지 않는다');
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'main');
      await page.goto(url + '#p-F09.0.0~M01.0.0');
      await page.getByRole('heading', { name: '조회할 수 없는 공유 조합입니다' }).waitFor();
      assert.equal(await page.locator('#view-pkg .cc').count(), 0);
      const inquiry = await page.locator('#inq-text').inputValue();
      assert.doesNotMatch(inquiry, /F08|윤슬/, '내 목록 모델이 미조회 공유 문의에 섞이지 않는다');
    });
  });
});

// 12-08 영문판: /en/pulse/casting/(site/en/index.html 또는 원고 조립본)이 /pulse/casting/의 그림 · 영상 · 소리를 함께 쓰며
// 화면 문구를 고정 문구표(i18n-en.json) 그대로 보이는지, 한/영 전환 링크와 10대 특전 · 찾기 · 문의 글까지 실제 Chrome으로 돈다.
test('PULSE: 영문 캐스팅북(/en/pulse/casting/) 실제 Chrome 회귀', { timeout: 180_000 * CPU }, async t => {
  const { chromium } = require(require.resolve('playwright', { paths: [ROOT, path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules')] }));
  const built = process.env.PULSE_QA_PAGE === 'index.html' && fs.existsSync(path.join(DIR, 'site/en/index.html')) ? 'index.html' : '';
  const fx = fixture(), fe = fixtureEn(fx);
  const koHtml = built ? read('site/index.html') : fx.html;
  const enHtml = built ? read('site/en/index.html') : fe.html;
  const data = built ? JSON.parse(enHtml.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1]) : fe.data;
  const I = fe.i18n;
  const TAX = { industries: data.industries, moods: data.moods, genderWords: data.genderWords };
  const HANGUL = /[가-힣ㄱ-ㅎ]/;
  const run = createQaRun({ root: ROOT, label: 'pulse-casting-browser-en',
    sources: [REL + '/site-src', REL + '/roster-v2.json', REL + '/catalog.json', REL + '/build-site.cjs', 'tests/pulse-casting-browser.test.cjs', ...(built ? [REL + '/site/en/index.html'] : [])],
    target: { product: 'PULSE casting (en)', page: built ? 'site/en/index.html' : 'current source with inert media' }, synthetic: true });
  const checks = [], mediaHits = [];
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://local').pathname;
    const page = pathname === '/pulse/casting/' ? koHtml : pathname === '/en/pulse/casting/' ? enHtml : null;
    if (page) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page); }
    // 운영 도메인에서만 동작하는 공용 방문 모듈이다. 로컬 시안 서버에서는 계측하지 않는다.
    if (pathname === '/assets/v10/visit-count.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      return res.end('export {};');
    }
    // 사이트 공용 파비콘은 미디어가 아니다 — mediaHits에 넣지 않는다
    if (serveFavicon(pathname, res, built)) return;
    // 영문판 폴더에는 문서 한 장만 — 그림 · 영상 · 소리 · 글꼴은 /pulse/casting/ 아래에서만 받는다
    if (pathname.startsWith('/pulse/casting/')) { mediaHits.push(pathname); if (serveMedia(pathname.slice('/pulse/casting'.length), res, built)) return; }
    res.writeHead(404); res.end();
  });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    run.finish({ ok: checks.length > 0 && checks.every(check => check.ok), checks });
    console.log('PULSE 영문 브라우저 근거: ' + path.relative(ROOT, run.manifestPath));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const enUrl = origin + '/en/pulse/casting/', koUrl = origin + '/pulse/casting/';
  browser = await launch(chromium);
  run.update({ target: { url: enUrl }, runtime: { browser: browser.version() } });

  async function withPage(fn, options = {}, pkg = []) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference', ...options });
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(5000 * CPU);
    if (CPU > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
    page.on('pageerror', error => errors.push('pageerror ' + error.message));
    page.on('requestfailed', req => {
      if (req.url().startsWith(origin) && !(req.resourceType() === 'media' && req.failure()?.errorText === 'net::ERR_ABORTED')) errors.push(`requestfailed ${req.url()}: ${req.failure()?.errorText || ''}`);
    });
    page.on('response', res => { if (res.url().startsWith(origin) && res.status() >= 400) errors.push(`http ${res.status()} ${res.url()}`); });
    page.on('console', msg => { if (msg.type() === 'error') errors.push('console ' + msg.text()); });
    await context.route('**/*', route => route.request().url().startsWith(origin) || route.request().url().startsWith('data:') ? route.continue() : route.abort());
    await page.addInitScript(({ pkg }) => {
      if (!sessionStorage.getItem('qa-seeded')) { localStorage.setItem('pulse-casting-v3', JSON.stringify({ pkg, sel: {} })); sessionStorage.setItem('qa-seeded', '1'); }
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.__copied = text; } } });
    }, { pkg });
    try { await fn(page); assert.deepEqual(errors, [], '콘솔 오류 · 페이지 오류 · 실패한 요청이 없어야 한다'); }
    finally { await context.close(); }
  }
  async function check(name, fn) {
    await t.test(name, async () => {
      try { await fn(); checks.push({ name, ok: true }); }
      catch (error) { checks.push({ name, ok: false, error: error.message }); throw error; }
    });
  }
  const inquiryVisible = page => page.waitForFunction(() => { const el = document.querySelector('#inq'), r = el && el.getBoundingClientRect(); return !!r && !!el.offsetParent && r.top < innerHeight; });
  const brokenImages = page => page.evaluate(() => [...document.images].filter(img => img.getAttribute('src') && img.complete && img.naturalWidth === 0).map(img => img.getAttribute('src')));
  const visibleText = page => page.evaluate(() => document.body.innerText);
  const overflow = page => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth);

  await check('영문판 첫 화면: lang · data-asset-base, KO 전환 링크, 영문 그룹 문구, 깨진 그림 0, 미디어는 /pulse/casting/에서만', async () => {
    await withPage(async page => {
      await page.goto(enUrl);
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
      assert.equal(await page.evaluate(() => document.documentElement.dataset.assetBase), '/pulse/casting/');
      assert.equal(await page.locator('.hd-lang').getAttribute('href'), '/pulse/casting/');
      assert.equal((await page.locator('.hd-lang').innerText()).trim(), 'KO');
      // 그룹 머리: 영문 kind만(한국어 그룹 이름 중복 없음)
      for (const g of data.groups) {
        await page.locator(`#teams .team[data-team="${g.id}"]`).click();
        assert.equal((await page.locator('#stage-cap .cap-kind').innerText()).trim(), I.groups[g.id].kind, g.id);
        assert.equal((await page.locator('#stage-cap .cap-line').innerText()).trim(), I.groups[g.id].line, g.id);
        assert.deepEqual(await page.locator('#team-grid .pf b').allInnerTexts(), membersOf(g.id).map(c => I.models[c].name), g.id + ' 영문 이름');
      }
      assert.deepEqual(await page.locator('#solo-grid .pf b').allInnerTexts(), SOLOS.map(c => I.models[c].name), '솔로 2인 영문 이름');
      assert.equal((await page.locator('[data-act="team-add"]').innerText()).trim(), I.ui.teamAdd);
      // 끝까지 내려 지연 그림을 다 부른 뒤 깨진 그림이 없는지 (영상 Range 스트리밍이 있는 실빌드에서 networkidle이 5초를 넘길 수 있어 보이는 그림 완료로 잰다)
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < h; y += 700) { await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y); await page.waitForTimeout(40); }
      await page.waitForFunction(() => [...document.images].filter(i => i.getAttribute('src') && i.offsetParent !== null).every(i => i.complete && i.naturalWidth > 0), null, { timeout: 15000 });
      assert.deepEqual(await brokenImages(page), [], '깨진 그림 0');
      assert.ok(mediaHits.length > 0 && mediaHits.every(p => p.startsWith('/pulse/casting/')), '미디어는 한국어판 폴더에서 받는다');
      assert.doesNotMatch(await visibleText(page), HANGUL, '영문 첫 화면에 한글이 보이지 않는다');
      await page.screenshot({ path: path.join(run.out, 'en-roster-desktop.png') });
    });
  });

  await check('영문판에서 그룹별 주소를 열면 EP.05 링크가 보인다', async () => {
    await withPage(async page => {
      for (const id of TEAMS) {
        await page.goto(enUrl + '#g-' + id);
        await page.locator(`#teams .team[data-team="${id}"][aria-pressed="true"]`).waitFor();
        await checkTeamTeaser(page, id, 'en');
      }
    });
  });

  await check('한/영 전환: 한국어판 EN 링크는 /en/pulse/casting/, 영문판 KO 링크는 /pulse/casting/으로 오간다', async () => {
    await withPage(async page => {
      await page.goto(koUrl);
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await page.locator('.hd-lang').getAttribute('href'), '/en/pulse/casting/');
      assert.equal(await page.locator('.hd-lang').getAttribute('lang'), 'en');
      assert.equal((await page.locator('.hd-lang').innerText()).trim(), 'EN');
      await page.locator('.hd-lang').click();
      await page.waitForURL(enUrl);
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
      await page.locator('.hd-lang').click();
      await page.waitForURL(koUrl);
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'ko');
    });
  });

  await check('10대 특전(영문): 탭 10개 전환, 스티커 응대 문구, 컴플라이언스 4매체, 해외몰 3개 언어, 트윈 기본 영어', async () => {
    await withPage(async page => {
      await page.goto(enUrl + '#bespoke');
      await page.locator('#bespoke-extras .bx-tabs [role="tab"]').first().waitFor();
      const TABS = ['preset', 'hooks', 'cert', 'sound', 'ambassador', 'goods', 'stickers', 'compliance', 'global', 'rulebook'];
      assert.deepEqual(await page.locator('#bespoke-extras .bx-tabs [role="tab"]').evaluateAll(els => els.map(el => el.id)), TABS.map(k => 'bxt-' + k));
      for (const k of TABS) {
        await page.locator('#bxt-' + k).click();
        assert.equal(await page.locator('#bxt-' + k).getAttribute('aria-selected'), 'true', k);
        assert.ok(await page.locator('#bxp-' + k).isVisible(), k + ' 패널');
      }
      // QR 앰배서더 기본 질문은 영어 응답(q3)
      assert.equal(await page.locator('[data-amb="q3"]').getAttribute('aria-pressed'), 'true');
      // 스티커: 누르면 상담 창 말풍선이 그 문구로
      await page.locator('#bxt-stickers').click();
      const stickers = page.locator('#bespoke-extras .bx-stk-b');
      const n = await stickers.count();
      assert.ok(n >= 12);
      for (const i of [3, n - 1]) {
        await stickers.nth(i).click();
        assert.equal(await page.locator('#bx-chat-say').innerText(), await stickers.nth(i).getAttribute('data-say'));
        assert.equal(await stickers.nth(i).getAttribute('aria-pressed'), 'true');
      }
      // 가상인물 표시: 매체마다 견본의 표시 자리, 점검표, 넣을 문구와 그 자리
      await page.locator('#bxt-compliance').click();
      assert.deepEqual(await page.locator('#bespoke-extras [data-media]').evaluateAll(els => els.map(el => el.dataset.media)), ['meta', 'youtube', 'amazon', 'tiktok']);
      for (const k of ['meta', 'youtube', 'amazon', 'tiktok']) {
        await page.locator(`[data-media="${k}"]`).click();
        const m = I.media[k];
        assert.equal(await page.locator('#bx-cp-name').innerText(), m.name + I.ui.checkSuffix, k);
        assert.equal(await page.locator('#bx-end').getAttribute('data-pos'), m.pos, k);
        assert.deepEqual(await page.locator('#bx-cp-list li').allInnerTexts(), m.list, k);
        assert.equal(await page.locator('#bx-cp-where').innerText(), m.where, k);
        assert.equal(await page.locator('#bx-cp-notice').innerText(), m.notice, k);
      }
      // 복사한 직후 매체를 바꾸면 새 문구 옆에 앞 매체의 「복사 완료」가 남지 않는다
      const copyLabel = await page.locator('#bx-cp-copy').innerText();
      await page.locator('#bx-cp-copy').click();
      assert.notEqual(await page.locator('#bx-cp-copy').innerText(), copyLabel);
      await page.locator('[data-media="meta"]').click();
      assert.equal(await page.locator('#bx-cp-copy').innerText(), copyLabel);
      // 해외몰: 언어마다 카드 · 메모, 중국어는 음성 칸 숨김
      await page.locator('#bxt-global').click();
      for (const k of ['jp', 'zh', 'en']) {
        await page.locator(`[data-glb="${k}"]`).click();
        const g = I.glb[k];
        assert.equal(await page.locator('#bx-glb-mk').innerText(), g.mk, k);
        assert.equal(await page.locator('#bx-glb-title').innerText(), g.title, k);
        assert.equal(await page.locator('#bx-glb-memo').innerText(), g.memo, k);
        assert.equal(await page.locator('#bespoke-extras .bx-glb-ctl').isVisible(), !!g.audio, k + ' 음성 칸');
      }
      assert.equal(await page.locator('#glb-audio').getAttribute('src'), '/pulse/casting/' + I.glb.en.audio);
      // 다국어 트윈(대표님 트윈 탭): 영문판은 영어부터, 보조 설명은 고정 문구표
      await page.locator('#bt-founder').click();
      await page.locator('#twin').waitFor();
      assert.equal(await page.locator('[data-twin-lang="en"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#twin-tr').innerText(), I.twin.founder.en);
      assert.match(await page.locator('#twin-audio').getAttribute('src'), /^\/pulse\/casting\/media\/voice-founder-en\.mp3$/);
      await page.locator('[data-twin-speaker="model"]').click();
      assert.equal(await page.locator('#twin-tr').innerText(), I.twin.model.en);
      assert.equal(await page.locator('#twin-video').getAttribute('src'), '/pulse/casting/media/model-twin.mp4');
      // 3초 맞춤 찾기: 업종을 고르면 고정 문구표의 추천 한 줄
      await page.locator(`[data-sim-ind="${I.besInds[1]}"]`).click();
      assert.equal(await page.locator('#bes-sim-msg').innerText(), I.besNotes.mascot['1']);
      assert.deepEqual(await brokenImages(page), []);
      // 한국어: 매체를 바꿔도 점검 셋과 넣을 자리가 따라온다. 끝 화면이나 상세페이지 맨 아래에 두라던 옛 안내(2026-06-01 전 기준)는 돌아오지 않는다
      await page.goto(koUrl + '#bespoke');
      await page.locator('#bespoke-extras .bx-tabs [role="tab"]').first().waitFor();
      await page.locator('#bxt-compliance').click();
      for (const k of ['meta', 'naver', 'youtube', 'coupang']) {
        await page.locator(`[data-media="${k}"]`).click();
        assert.equal(await page.locator('#bx-cp-list li').count(), 3, k);
        assert.match(await page.locator('#bx-cp-where').innerText(), /넣는 문구$/, k);
        assert.match(await page.locator('#bx-cp-notice').innerText(), /가상인물/, k);
        assert.doesNotMatch(await page.locator('#bxp-compliance').innerText(), /ENDING|엔딩|하단 고지|AI 기본법|사용 경험 위주/, k);
      }
    });
  });

  await check('영문 찾기: 칩과 영어 검색어(Luxury fragrance · perfume · coffee …)로 추천이 앞에 서고 사유에 한글이 없다', async () => {
    await withPage(async page => {
      await page.goto(enUrl);
      await page.locator('#teams .team').first().waitFor();
      await page.locator('#find-toggle').click();
      await page.waitForFunction(() => document.querySelector('#brief').classList.contains('open'));
      for (const chip of ['Summer drink launch', 'Luxury fragrance', 'Streetwear', 'Tech & app']) {
        await page.locator(`.chip[data-chip="${chip}"]`).click();
        await page.waitForFunction(q => location.hash === '#all' && JSON.parse(localStorage.getItem('pulse-casting-v3')).q === q && document.querySelector('#view-all .grid .pf'), chip);
        await page.waitForFunction(() => document.querySelector('#brief-res').textContent.length > 0);
        const recs = L.recommend(data.models, { product: enBriefOf(chip, I.briefAliases), industry: '', moods: [] }, TAX, data.models.length).map(r => r.model.code);
        assert.ok(recs.length > 0, chip + ' 추천이 있다');
        const order = await page.locator('#view-all .grid .pf').evaluateAll(els => els.map(el => [el.dataset.code, el.classList.contains('dim'), (el.querySelector('.pf-why') || {}).textContent || '']));
        assert.deepEqual(order.slice(0, recs.length).map(x => x[0]), recs, chip + ' 추천 순서');
        assert.ok(order.slice(0, recs.length).every(x => !x[1] && x[2] && !HANGUL.test(x[2])), chip + ' 영문 사유');
        assert.equal(await page.locator('#brief-res').innerText(), I.ui.briefFound.replace('{count}', recs.length).replace('{words}', chip));
        assert.equal(await page.locator(`.chip[data-chip="${chip}"]`).getAttribute('aria-pressed'), 'true');
      }
      for (const q of ['perfume', 'coffee']) {
        await page.locator('#brief-q').fill(q);
        await page.waitForFunction(q => JSON.parse(localStorage.getItem('pulse-casting-v3')).q === q && document.querySelector('#view-all .v-note'), q);
        const recs = L.recommend(data.models, { product: enBriefOf(q, I.briefAliases), industry: '', moods: [] }, TAX, data.models.length).map(r => r.model.code);
        assert.ok(recs.length > 0, q + ' 추천이 있다');
        const order = await page.locator('#view-all .grid .pf').evaluateAll(els => els.map(el => el.dataset.code));
        assert.deepEqual(order.slice(0, recs.length), recs, q);
      }
      assert.doesNotMatch(await visibleText(page), HANGUL, '찾기 결과 화면에 한글이 없다');
    });
  });

  await check('영문 상세 북 · 담은 모델 · 문의 글: 영문 이름 · 헤어 · 메모, 캐릭터 협업, 맞춤 프로덕션(LoRA) 문의가 영어로', async () => {
    await withPage(async page => {
      await page.goto(enUrl + '#m-F08');
      await page.locator('.vw-spread').waitFor();
      assert.equal(await page.locator('.mb-name').innerText(), I.models.F08.name);
      assert.equal(await page.locator('.mb-tag').innerText(), I.models.F08.tagline);
      assert.match(await page.locator('#mbt-digital').innerText(), new RegExp(I.ui.tabDigital));
      await page.locator('#mbt-hair').click();
      assert.deepEqual((await page.locator('.hair-opt').allInnerTexts()).map(s => s.replace(/^\d+\s*/, '').trim()), I.models.F08.hair);
      await page.locator('.hair-opt[data-i="1"]').click();
      await page.locator('#memo').fill('Lighter bangs');
      await page.locator('#mbt-height').click();
      await page.locator('#mb-lu .lu-fig').first().waitFor();
      assert.doesNotMatch(await visibleText(page), HANGUL, '모델 북에 한글이 없다');
      await page.locator('[data-act="artist-inq"]').click();
      await page.waitForFunction(() => location.hash === '#pkg-inq');
      await inquiryVisible(page);
      let inquiry = await page.locator('#inq-text').inputValue();
      assert.ok(inquiry.startsWith(I.ui.hello), '영문 인사');
      assert.match(inquiry, /SYNK PULSE Casting Book/);
      assert.match(inquiry, new RegExp(`F08 ${I.models.F08.name}`));
      assert.match(inquiry, new RegExp(`Hair: 02 ${I.models.F08.hair[1]}`));
      assert.match(inquiry, /Notes: Lighter bangs/);
      assert.doesNotMatch(inquiry, HANGUL, '문의 글에 한글이 없다');
      assert.match(decodeURIComponent(await page.locator('#inq-mail').getAttribute('href')), new RegExp(`subject=\\[SYNK PULSE\\] Casting Inquiry ${I.models.F08.name}&body=`));
      assert.equal(await page.locator('#view-pkg .cc').count(), 1);
      assert.doesNotMatch(await visibleText(page), HANGUL, '담은 모델 · 문의 화면에 한글이 없다');
      await page.locator('[data-role="pk-mode"] button[data-v="cards"]').waitFor();
      await page.locator('[data-act="share-link"]').click();
      assert.equal(await page.evaluate(() => new URL(window.__copied).hash), '#p-F08.1.0');
      // 영문판 부분 퇴역 공유 링크(#p-F08.1.0~F09.0.0): F09 제외 사유를 명시하고 상단 문의 링크에도 F09를 보존
      await page.goto(enUrl + '?pm#p-F08.1.0~F09.0.0');
      await page.locator('#view-pkg .cc').first().waitFor();
      assert.match(await page.locator('.pk-sub').innerText(), /Excluded unavailable codes no longer on the active roster: F09 Serin\./);
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), '#p-F08.1.0~F09.0.0-inq');
      // 캐릭터 협업 문의
      await page.goto(enUrl + '?c#character');
      await page.locator('#character [data-inq="mongle"]').click();
      await page.waitForFunction(() => location.hash === '#pkg-inq');
      await inquiryVisible(page);
      inquiry = await page.locator('#inq-text').inputValue();
      assert.equal(inquiry.split('\n\n')[0], I.ui.hello);
      assert.match(inquiry, /\[MONGLE Collaboration Inquiry\]\nCharacter: MONGLE/);
      assert.doesNotMatch(inquiry, HANGUL);
      assert.equal(await page.locator('.inq-p').innerText(), I.ui.inqDescChar.replace('{name}', 'MONGLE'));
      // 캐릭터 라이트박스: 영상 · 화보는 /pulse/casting/에서
      await page.goto(enUrl + '?lb#character');
      await page.locator('#character .char-shot[data-i="1"]').click();
      await page.waitForFunction(() => document.querySelector('#lightbox').open);
      assert.equal(await page.locator('#lightbox .lb-top .t').innerText(), `${I.ui.charLightbox} SOLIO`);
      assert.equal(await page.locator('#lightbox .lb-body video').getAttribute('src'), '/pulse/casting/video/char-solio.mp4');
      await page.keyboard.press('Escape');
      // 브랜드 맞춤 프로덕션 문의(LoRA 납품 포함)
      await page.goto(enUrl + '?b#bespoke');
      await page.locator('#bt-mascot').click();
      await page.locator('.bes-go').click();
      await page.waitForFunction(() => location.hash === '#pkg-inq');
      await inquiryVisible(page);
      inquiry = await page.locator('#inq-text').inputValue();
      assert.match(inquiry, /^Hello, I am reaching out via the SYNK PULSE Casting Book\./);
      assert.match(inquiry, /LoRA/);
      assert.match(inquiry, new RegExp(`- Package: ${I.besTypes[1]}`));
      assert.doesNotMatch(inquiry, HANGUL);
      assert.match(decodeURIComponent(await page.locator('#inq-mail').getAttribute('href')), /subject=\[SYNK PULSE\] Bespoke Exclusive Production Inquiry&body=/);
      assert.equal((await page.locator('[data-act="copy-inq"]').innerText()).trim(), I.ui.inqCopy);
      await page.locator('[data-act="copy-inq"]').click();
      assert.equal(await page.locator('#toast').innerText(), I.ui.toastInqCopied);
    });
  });

  await check('오리지널 5종 공식 쇼츠(영문): 시즌 1 전 6편(EP.01~06) 영문 쇼츠와 @synkpulse 채널이 새 창 링크로, 데스크톱 3열 · 390px 1열에 가로 넘침 0', async () => {
    await withPage(async page => {
      await page.goto(enUrl + '#character'); await checkShorts(page, 'en', 3);
      assert.doesNotMatch(await page.locator('#character .shorts').innerText(), HANGUL, '영문 쇼츠 판에 한글 없음');
    });
    await withPage(async page => {
      await page.goto(enUrl + '#character'); await checkShorts(page, 'en', 1);
      await page.locator('#character .shorts').screenshot({ path: path.join(run.out, 'en-shorts-mobile.png') });
    }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  });

  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  await check('휴대폰(390×844): 영문판과 한국어판 머리 막대(KO · EN 전환 포함)에 가로 넘침이 없다', async () => {
    for (const u of [enUrl, koUrl]) await withPage(async page => {
      await page.goto(u);
      await page.locator('#teams .team').first().waitFor();
      assert.equal(await overflow(page), 0, u + ' 가로 넘침');
      const box = await page.locator('.hd-lang').boundingBox(), cta = await page.locator('.hd-cta').boundingBox();
      assert.ok(box && cta && box.x >= 0 && cta.x + cta.width <= 390 && box.x + box.width <= cta.x, u + ' 전환 링크와 섭외 문의가 화면 안에 나란히');
      assert.ok(box.height >= 38 && box.width >= 38, u + ' 전환 링크 누르기 크기');
      if (u === enUrl) await page.screenshot({ path: path.join(run.out, 'en-roster-mobile.png') });
      // 여기만 진짜 글꼴과 진짜 로고 비율(1031×144)로 잰다. 시험 문서는 글꼴을 싣지 않아 PC마다 대신 쓰는 글꼴의 너비가 다르다
      await page.addStyleTag({ content: 브랜드폰트.면() });
      assert.ok(await page.evaluate(async () => { for (const w of [500, 600, 700]) await document.fonts.load(`${w} 13px "SUIT Variable"`, 'Inquire 섭외'); return document.fonts.check('600 13px "SUIT Variable"', 'Inquire 섭외'); }), 'SUIT 글꼴이 실렸다');
      await page.locator('.hd-logo img').evaluate(img => new Promise(done => { img.onload = img.onerror = done; img.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1031" height="144"/>'); }));
      for (const width of [360, 412]) { // 갤럭시와 픽셀에 흔한 너비
        await page.setViewportSize({ width, height: 780 });
        assert.equal(await overflow(page), 0, `${u} ${width}px 가로 넘침`);
        assert.ok(await page.locator('.hd-cta').evaluate((e, w) => w - e.getBoundingClientRect().right, width) >= 12, `${u} ${width}px 섭외 문의 오른쪽 여백`);
      }
      await page.setViewportSize(phone.viewport);
      for (const hash of ['#m-F08', '#pkg', '#all']) {
        await page.goto(u + '?m' + hash);
        await page.waitForFunction(() => document.body.dataset.view !== 'roster');
        await page.waitForTimeout(120);
        assert.equal(await overflow(page), 0, u + hash + ' 가로 넘침');
      }
    }, phone, ['F08']);
  });
});
