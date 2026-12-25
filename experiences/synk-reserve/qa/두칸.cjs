'use strict';
/* 사전예약 첫 쪽(12-07 두 칸 판) 화면 점검. 빌드한 dist를 서버 없이 가짜 주소(http://reserve.test)로 열어 찍고 잰다.
 *   node experiences/synk-reserve/build.mjs
 *   node experiences/synk-reserve/qa/두칸.cjs <찍을 폴더> [--폭 1440x900,390x844] [--언어 ko,en,mn] [--판 two|guide|both]
 * 보는 것
 *   가로 넘침(visualViewport 폭), 위 줄 글자끼리 · 위 줄과 칸 제목이 겹치는지, 빠진 파일(404).
 *   칸 글이 그림의 주인공을 덮는지: WORLD는 두 배우(촬영 장면의 가로 23~77%, 세로 46~72%: 우산 위끝부터 가슴께까지), 몽글은 간판 판(그림의 가로 55.7~98%,
 *   세로 25.7~41.8%)과 몽글. 글 자리는 요소 상자가 아니라 실제 글줄(Range)로 잰다. 두 배우가 칸 밖으로 잘리는지, WORLD 그림이 열리는지,
 *   WORLD 글이 밝은 촬영 조명(가로 0~11%, 세로 38.5~53%)이나 붐 마이크 머리(가로 52~62%, 세로 34~44%)에 얹히는지도 본다.
 *   앱 고르기 칸의 앱 이름이 두 줄로 꺾이는지(430px 이하 폰에서는 긴 이름이 꺾여도 된다), 젤리가 고른 칸 밑에 있는지.
 *   흐름(한국어 1440 · 390): 칸을 누르면 그 앱이 골라지며 폼으로 가는지, 빈 폼 오류, 보내기(구글 폼 주소는 가로채 실제로 보내지 않는다)
 *   뒤 완료 글과 보낸 네 줄, 완료 뒤 1화 링크가 하나만 보이는지.
 *   움직임 줄이기면 간판이 켜진 채인지, ?notice=topik4 안내 띠가 보이는지.
 *   몽골어 인스타그램 방문은 이름 카드 칸의 자리, 언어 전환, 뒤로 가기와 탭당 한 번 전송을 본다. synk.im 주소도 가로채 빌드와 가짜 방문 자산만 쓴다.
 *   앱을 고르고 온 사람(?app=world|mongle, synk.im/level/의 메일 단추): 묻지 않고 그 앱이 골라진 폼부터 서는지, 이메일 칸이 첫 화면 안에 있는지, 초점이 폼에 있는지.
 * 솔리오 안내(12-07, 기본으로 켜짐 — 두 칸 판은 ?guide=0으로 따로 잰다)
 *   첫 화면(묻는 동안은 솔리오 칸 하나, 12-07 유호님 「아예 마스코트만 꽉 채워서」): 앱 칸 둘이 숨었는지, 솔리오 칸이 넓은 화면은 폭을,
 *   휴대폰 · 태블릿 세로는 첫 화면 높이를 채우는지, 솔리오가 충분히 큰지(넓은 화면 220px · 휴대폰 120px 넘게), 대답 줄과 「질문 없이 볼게」가
 *   스크롤 없이 보이는지, 넓은 화면 위 줄 언어 단추가 검은 칸 위에서 흰색인지. 솔리오 칸의 이름 · 말 · 대답 칸 · 아래 단추가 솔리오 몸에 닿거나
 *   칸 밖으로 나가지 않는지.
 *   대답 두 번(크기마다 몽글 길 t0·kr과 WORLD 길 t4·soon을 번갈아) 뒤: 추천한 앱이 맞는지, 그 칸에만 「너에겐 이게 맞아」 표가 보이는지,
 *   넓은 화면은 추천 칸이 다른 앱 칸보다 넓은지, 휴대폰 · 태블릿 세로는 추천 칸이 솔리오 칸 바로 아래 줄의 첫(왼쪽) 자리에 오는지
 *   (12-07부터 두 앱 칸이 한 줄에 나란하다: 나란한 두 칸은 높이가 같아야 한다), 폼의 앱 고르기가 추천 앱으로 미리 골라졌는지,
 *   추천 표와 칸 글이 그림 주인공에 닿지 않는지, 추천 표가 위 줄 단추에 닿지 않는지. 움직임 줄이기에서도 묻고 답하기가 되는지,
 *   「질문 없이 볼게」를 누르면 두 칸 판이 되는지. 추천 뒤와 건너뛴 뒤도 첫 화면과 같은 넘침 · 겹침 · 잘림 잣대로 본다.
 *   건너뛴 뒤 빈 폼을 보내면 앱 고르기 오류가 라디오 단추에 걸리는지. 다시 묻기(1440 · 390): 「이 앱 소식 받기」로 폼에 갔다가 「다시 물어보기」로
 *   다른 앱을 추천받으면 폼도 따라가는지, 키보드로만 대답해도 추천 뒤 초점이 「이 앱 소식 받기」에 오는지, 언어를 바꾸면 낭독 글이 바뀌는지. */
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const REPO = path.resolve(__dirname, '../../..');
const { chromium } = require(path.join(REPO, 'node_modules/playwright'));
const { 화면시험, 닫기 } = require(path.join(REPO, 'tools/lib/화면시험.cjs'));

const C = require('../src/copy.js');
const DIST = path.join(__dirname, '../dist');
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const OUT = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(require('node:os').tmpdir(), 'synk-reserve-두칸'));
const SIZES = arg('--폭', '1440x900,1920x1080,1536x730,1366x657,1280x600,1024x768,960x1000,820x1180,600x960,430x932,390x844,360x740').split(',').map(s => s.split('x').map(Number));
const LANGS = arg('--언어', 'ko,en,mn').split(',');
const FLOW_W = [1440, 390];
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', webp: 'image/webp', mp4: 'video/mp4', woff2: 'font/woff2', jpg: 'image/jpeg', png: 'image/png', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', ico: 'image/x-icon' };

// 빌드 밖의 synk.im 뿌리 파일(/assets/의 파비콘 등)은 공개본 git(origin/main)에서 꺼내 준다. 거기에도 없으면 빠진 파일이다.
const PUBLISH_GIT = process.env.SYNK_PUBLISH_GIT || path.join(require('node:os').homedir(), 'Documents/synk-vendor/synk-policy-publish.git');
const fromPublish = rel => { const r = require('node:child_process').spawnSync('git', ['--git-dir', PUBLISH_GIT, 'show', `origin/main:${rel}`], { encoding: 'buffer', maxBuffer: 1 << 26 }); return r.status === 0 ? r.stdout : null; };

const CARD_URL = 'https://synk.im/korean/name/';
const mockVisit = `
  export const FORM = { action: 'https://synk.im/qa-name-card', record: 'entry.test' };
  export const pageOf = href => new URL(href).pathname;
  export const counting = () => true;
`;

async function serve(page, posts, missing, ig) {
  await page.route(ig ? '**/*' : 'http://reserve.test/**', r => {
    const req = r.request(), url = new URL(req.url());
    let u = decodeURIComponent(url.pathname);
    if (ig) {
      if (url.origin !== 'https://synk.im') return r.abort();
      if (u === '/assets/v10/visit-count.js') {
        ig.loads++;
        return r.fulfill({ status: ig.fail ? 500 : 200, contentType: 'text/javascript', body: ig.fail ? '' : mockVisit });
      }
      if (u === '/qa-name-card') {
        ig.posts.push({ method: req.method(), body: req.postData() });
        return r.fulfill({ status: 204 });
      }
      if (u === '/korean/name/') return r.fulfill({ contentType: 'text/html', body: '<title>Card</title>' });
    }
    if (u.endsWith('/')) u += 'index.html';
    const f = path.join(DIST, u);
    if (!u.startsWith('/reserve/') && !u.startsWith('/lab/')) {
      const body = fromPublish(u.slice(1));
      if (body) return r.fulfill({ body, headers: { 'content-type': TYPE[path.extname(u).slice(1)] || 'application/octet-stream' } });
    }
    if (!f.startsWith(DIST) || !fs.existsSync(f)) { missing.push(u); return r.fulfill({ status: 404, body: '' }); }
    return r.fulfill({ body: fs.readFileSync(f), headers: { 'content-type': TYPE[path.extname(f).slice(1)] || 'application/octet-stream' } });
  });
  // 실제 구글 폼으로 보내지 않는다.
  await page.route('https://docs.google.com/**', r => { posts.push(r.request().postData() || ''); return r.fulfill({ status: 200, body: '' }); });
}

// 그림의 주인공 자리와 칸 글 자리를 잰다(페이지 안에서 돈다).
// 부드러운 스크롤이 멈출 때까지 기다린다(고정 시간 대신: 페이지가 바쁘면 1.2초 안에 다 내려가지 못한다).
const settle = async page => { let last = -1, same = 0; for (let i = 0; i < 40 && same < 3; i++) { await page.waitForTimeout(100); const y = await page.evaluate(() => scrollY); same = y === last ? same + 1 : 0; last = y; } };
const measure = () => {
  const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  // 글 자리: 요소 상자(블록은 칸 폭 전체)가 아니라 실제 글줄을 합친 상자
  const ink = el => {
    const rg = document.createRange(); rg.selectNodeContents(el);
    const rs = [...rg.getClientRects()].filter(q => q.width > 0.5 && q.height > 0.5);
    if (!rs.length) return null;
    return { x: Math.min(...rs.map(q => q.left)), y: Math.min(...rs.map(q => q.top)), r: Math.max(...rs.map(q => q.right)), b: Math.max(...rs.map(q => q.bottom)),
      lines: rs.map(q => ({ x: q.left, y: q.top, r: q.right, b: q.bottom })) };
  };
  const hit = (a, z, pad = 0) => a.x < z.r + pad && a.r > z.x - pad && a.y < z.b + pad && a.b > z.y - pad;
  // 글줄 하나하나로 본다: 합친 상자는 짧은 끝줄 오른쪽 빈 모서리까지 글로 쳐서 그 자리의 붐 마이크를 닿았다고 잡았다(12-07 qa32)
  const hitInk = (t, z, pad = 0) => (t.lines || [t]).some(q => hit(q, z, pad));
  const out = { vw: visualViewport.width, sw: document.documentElement.scrollWidth, panels: [] };
  for (const pn of document.querySelectorAll('.tri > .pn:not(.pn-s)')) {
    if (!pn.getClientRects().length) continue; // 묻는 동안 숨은 앱 칸
    const p = box(pn);
    const parts = [...pn.querySelectorAll('.pn-pick:not([hidden]), .pn-in small, .pn-in b, .pn-say, .pn-when')].map(el => ({ k: el.className || el.tagName.toLowerCase(), ...ink(el) })).filter(t => t.x != null);
    const textBottom = Math.max(...parts.map(t => t.b));
    const row = { cls: pn.className, p, textBottom, textBottomPct: (textBottom - p.y) / p.h, parts };
    if (pn.classList.contains('pn-m')) {
      const mg = box(pn.querySelector('.mg'));
      row.sign = { x: mg.x + mg.w * 0.557, r: mg.x + mg.w * 0.98, y: mg.y + mg.h * 0.257, b: mg.y + mg.h * 0.418 };
      row.mongle = box(pn.querySelector('.mg-mo'));
      row.overSign = parts.filter(t => hit(t, row.sign, 8)).map(t => t.k);
      row.overMongle = parts.filter(t => hit(t, row.mongle, 8)).map(t => t.k);
      row.mongleCut = row.mongle.b > p.b + 1 || row.mongle.y < p.y || row.mongle.r > p.r + 1;
    } else {
      // 그림 상자 안에서 object-fit: cover로 놓인 촬영 장면(1296×1728)의 자리. 두 배우는 우산 위끝부터 가슴께까지(가로 23~77%, 세로 46~72%).
      const v = pn.querySelector('.pn-w-shot'), vb = box(v), cs = getComputedStyle(v);
      const [px, py] = cs.objectPosition.split(' ').map(s => parseFloat(s) / 100);
      const s = Math.max(vb.w / 1296, vb.h / 1728), fw = 1296 * s, fh = 1728 * s;
      const fx = vb.x + (vb.w - fw) * px, fy = vb.y + (vb.h - fh) * py;
      row.stars = { x: fx + fw * 0.23, r: fx + fw * 0.77, y: fy + fh * 0.46, b: fy + fh * 0.72 };
      const clipX = Math.max(p.x, vb.x), clipR = Math.min(p.r, vb.r), clipB = Math.min(p.b, vb.b);
      row.starsCut = row.stars.x < clipX - 1 || row.stars.r > clipR + 1 || row.stars.b > clipB + 1;
      row.starsGap = Math.round(row.stars.y - textBottom);
      row.overStars = parts.filter(t => hit(t, row.stars, 12)).map(t => t.k);
      row.shot = { src: v.currentSrc, ok: v.complete && v.naturalWidth === 1296 };
      // 밝은 촬영 조명 판(왼쪽 끝)과 붐 마이크 머리: 흰 글이 그 위에 얹히면 묻히거나 붐빈다(12-07 qa30)
      row.light = { x: fx, r: fx + fw * 0.11, y: fy + fh * 0.385, b: fy + fh * 0.53 };
      row.mic = { x: fx + fw * 0.52, r: fx + fw * 0.62, y: fy + fh * 0.34, b: fy + fh * 0.44 };
      row.overLight = parts.filter(t => hitInk(t, row.light, 6)).map(t => t.k);
      row.overMic = parts.filter(t => hitInk(t, row.mic, 6)).map(t => t.k);
    }
    out.panels.push(row);
  }
  const nav = document.querySelector('.rs-nav'), nb = box(nav);
  out.nav = nb;
  const items = [...nav.querySelectorAll('.rs-logo, .rs-where, .rs-langs button')].filter(el => el.offsetParent).map(box);
  out.navCrowd = items.some((a, i) => items.some((z, j) => j > i && a.x < z.r - 1 && a.r > z.x + 1 && a.y < z.b && a.b > z.y));
  out.navOut = Math.round(Math.max(...items.map(i => i.r)) - nb.r);
  const titles = [...document.querySelectorAll('.pn-in small, .pn-s:not([hidden]) .s-name')].map(ink).filter(Boolean);
  out.navOverTitle = titles.some(t => items.some(i => hit(t, i)));
  // 「너에겐 이게 맞아」 표는 넓은 화면에서 위 줄 높이에 붙어 언어 단추와 같은 줄을 쓴다. 글줄이 아니라 표 상자 전체로 4px 틈까지 잰다(검수 reserve-solio-screen 카본 A3).
  out.navOverPick = [...document.querySelectorAll('.pn-pick:not([hidden])')].filter(el => el.offsetParent).map(box).some(t => items.some(i => hit(t, i, 4)));
  // 몽글 간판 판이 위 줄 밑에서 시작하는지(위가 잘리거나 언어 단추가 간판 위에 얹히지 않게)
  for (const pn of out.panels) if (pn.sign) {
    pn.signCut = pn.sign.y < pn.p.y + 70;
    pn.navOverSign = items.some(i => hit(i, pn.sign));
  }
  // 앱 고르기 칸: 두 줄로 꺾인 칸, 젤리와 고른 칸의 어긋남
  out.appWrap = [...document.querySelectorAll('.rs-app > span[data-app-name]')].filter(s => s.getBoundingClientRect().height > parseFloat(getComputedStyle(s).lineHeight) * 1.5).map(s => s.textContent);
  const on = document.querySelector('.rs-app.on'), jelly = document.querySelector('.rs-apps .jelly');
  out.jellyOff = on && jelly ? Math.round(Math.abs(box(on).x - box(jelly).x) + Math.abs(box(on).w - box(jelly).w)) : null;
  // 솔리오 칸: 글과 단추가 솔리오 몸(가장자리 6%는 빼고)에 닿는지, 칸 밖으로 나가는지
  const s = document.querySelector('.pn-s:not([hidden])');
  if (s) {
    const p = box(s), o = box(s.querySelector('.s-orbw')), k = o.w * 0.06;
    const body = { x: o.x + k, r: o.r - k, y: o.y + k, b: o.b - k };
    const els = [...s.querySelectorAll('.s-name, .s-say, .s-why:not([hidden]), .s-opt, .s-acts button:not([hidden])')];
    const boxes = els.map(el => ({ k: el.className.split(' ')[0], ...(el.matches('.s-opt, button') ? box(el) : ink(el)) })).filter(t => t.x != null);
    out.solio = {
      p, orb: Math.round(o.w), step: document.querySelector('.tri').dataset.step || '',
      overOrb: boxes.filter(t => hit(t, body, 4)).map(t => t.k),
      outside: boxes.filter(t => t.x < p.x - 1 || t.r > p.r + 1 || t.b > p.b + 1).map(t => t.k),
      orbOut: o.b > p.b + 1 || o.y < p.y - 1 || o.x < p.x - 1 || o.r > p.r + 1,
      // 스크롤 없이 닿는지: 대답 줄 · 아래 단추의 아래끝(문서 맨 위에서)
      reach: Math.round(Math.max(0, ...[...s.querySelectorAll('.s-opt, .s-acts button:not([hidden])')].map(el => el.getBoundingClientRect().bottom + scrollY))),
    };
  }
  const tri = document.querySelector('.tri');
  out.guide = { on: tri.classList.contains('g'), pick: tri.dataset.pick || '', radio: document.querySelector('input[name="app"]:checked')?.value || '',
    badges: [...document.querySelectorAll('.tri > .pn')].filter(pn => { const b = pn.querySelector('.pn-pick'); return b && !b.hidden && b.getBoundingClientRect().width > 0; }).map(pn => pn.classList.contains('pn-w') ? 'world' : 'mongle'),
    widths: Object.fromEntries([...document.querySelectorAll('.tri > .pn:not([hidden])')].map(pn => [pn.classList[1], Math.round(pn.getBoundingClientRect().width)])),
    tops: Object.fromEntries([...document.querySelectorAll('.tri > .pn:not([hidden])')].map(pn => [pn.classList[1], Math.round(pn.getBoundingClientRect().top + scrollY)])),
    lefts: Object.fromEntries([...document.querySelectorAll('.tri > .pn:not([hidden])')].map(pn => [pn.classList[1], Math.round(pn.getBoundingClientRect().left)])),
    heights: Object.fromEntries([...document.querySelectorAll('.tri > .pn:not([hidden])')].map(pn => [pn.classList[1], Math.round(pn.getBoundingClientRect().height)])),
    live: (document.querySelector('#s-live')?.textContent || '').length,
    shown: [...document.querySelectorAll('.tri > .pn')].filter(pn => pn.getClientRects().length).map(pn => pn.classList[1]),
    ask: document.documentElement.classList.contains('g-ask'),
    langColor: getComputedStyle(document.querySelector('.rs-langs button')).color };
  out.vh = innerHeight;
  out.notice = !document.querySelector('#notice').hidden;
  // 몽골어 화면 맨 위의 이름 카드 띠(44px과 위 틈 12px). 솔리오 칸은 그만큼 낮게 첫 화면을 채운다
  const visible = el => !!el && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const card = document.querySelector('#rs-name-card');
  out.card = visible(card) && box(card).h > 0 ? Math.round(box(card).b + scrollY) : 0;
  const panel = document.querySelector('#rs-name-card-panel');
  if (panel) {
    const p = box(panel), img = panel.querySelector('.rs-nc-img');
    const first = [...tri.querySelectorAll(':scope > .pn')].find(el => el.getClientRects().length);
    const inside = b => b && b.x >= p.x && b.r <= p.r && b.y >= p.y && b.b <= p.b;
    const clickable = el => {
      if (!visible(el) || el.disabled) return false;
      const b = box(el);
      return b.w > 0 && b.h > 0 && b.y >= p.b && b.b <= innerHeight && b.x >= 0 && b.r <= out.vw &&
        el.contains(document.elementFromPoint(b.x + b.w / 2, b.y + b.h / 2));
    };
    const text = selector => {
      const el = panel.querySelector(selector), t = el && ink(el);
      return visible(el) && inside(t) ? el.textContent.trim() : '';
    };
    const logo = nav.querySelector('.rs-logo'), mark = logo?.querySelector('img');
    const buttons = [...nav.querySelectorAll('.rs-langs button')], ib = img && box(img);
    // 그림에서 두 이름이 있는 높이(168~515)가 칸에 다 들어오는지
    const k = img && Math.max(img.clientWidth / 1080, img.clientHeight / 684), off = img && (684 * k - img.clientHeight) / 2;
    const namesIn = !!img && 168 * k >= off && 515 * k - off <= img.clientHeight;
    out.nameCardPanel = {
      shown: visible(panel) && p.w > 0 && p.h > 0, box: p, bottom: p.b + scrollY,
      radius: getComputedStyle(panel).borderRadius, gapToTri: first ? box(first).y - p.b : null,
      imgOk: visible(img) && img.complete && img.naturalWidth === 1080 && img.naturalHeight === 684 && ib.w > 0 && ib.h > 0 && inside(ib) && namesIn,
      imgWidth: ib?.w || 0, name: text('.rs-nc-k > span:first-child'), title: text('.rs-nc-t'), arrow: text('.rs-nc-k .arr'),
      navBelow: nb.y >= p.b && clickable(logo) && visible(mark) && mark.naturalWidth > 0,
      langBtnsClickable: buttons.length === 3 && buttons.every(clickable),
    };
  }
  return out;
};

async function checkNameCard(page, ig, errors, missing) {
  const startUrl = page.url();
  const checkState = async (at, lang) => {
    const panel = await page.locator('#rs-name-card-panel').isVisible();
    const ribbon = await page.locator('#rs-name-card').isVisible();
    const selected = await page.locator(`.rs-langs button[data-lang="${lang}"]`).getAttribute('aria-pressed');
    if (selected !== 'true' || panel !== (lang === 'mn') || ribbon) errors.push(`${at} 언어 ${lang} 선택 ${selected}, 칸 ${panel}, 띠 ${ribbon}`);
  };
  const open = async tab => {
    await tab.locator('#rs-name-card-panel').click({ timeout: 30000 });
    await tab.waitForURL(CARD_URL, { timeout: 30000 });
    await tab.waitForLoadState('networkidle', { timeout: 30000 });
  };
  await page.click('.rs-langs button[data-lang="ko"]', { timeout: 30000 });
  await checkState('한국어로 전환', 'ko');
  await page.click('.rs-langs button[data-lang="mn"]', { timeout: 30000 });
  await checkState('몽골어로 복귀', 'mn');
  if (!ig.loads || ig.posts.length) errors.push('누르기 전 방문 자산이 없거나 이미 전송함');
  await open(page);
  if (ig.posts.length !== 1) errors.push(`첫 누름 전송 ${ig.posts.length}회`);
  await page.goBack({ waitUntil: 'load' });
  await settle(page);
  await checkState('뒤로 가기', 'mn');
  await open(page);
  const first = ig.posts[0], body = new URLSearchParams(first?.body);
  const expected = { 판: 'action-v1', 쪽: '/reserve/', 행동: 'reserve_name_card_open' };
  if (ig.posts.length !== 1 || first.method !== 'POST' || body.size !== 1 || !isDeepStrictEqual(JSON.parse(body.get('entry.test')), expected))
    errors.push(`같은 탭에서 두 번 누른 뒤 이름 카드 전송 오류(${ig.posts.length}회)`);

  // 첫 탭의 전송 표시가 없는 새 탭에서 방문 자산만 실패시킨다.
  const offline = await page.context().newPage();
  const failed = { fail: true, loads: 0, posts: [] };
  offline.on('pageerror', e => errors.push('방문 자산 실패 때 ' + e.message));
  await serve(offline, [], missing, failed);
  await offline.goto(startUrl, { waitUntil: 'load' });
  await open(offline);
  if (!failed.loads || failed.posts.length) errors.push('방문 자산 500 응답을 거치지 않았거나 전송함');
}

async function run(browser, lang, [w, h], opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reduce ? 'reduce' : 'no-preference', locale: 'ko-KR', ...(opts.app && w < 900 ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000); // 다른 일로 CPU가 바쁠 때 캡처가 30초를 넘겨 멈추지 않게(12-07 qa11 · qa12)
  const errors = [], posts = [], missing = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('콘솔 ' + m.text().slice(0, 200)); });
  const ig = opts.igPanel ? { loads: 0, posts: [] } : null;
  await serve(page, posts, missing, ig);
  const q = new URLSearchParams({ from: opts.from || (opts.app ? 'level-plan' : 'qa-two'), lang, ...(opts.notice ? { notice: 'topik4' } : {}), ...(opts.guide === false ? { guide: '0' } : {}), ...(opts.app ? { app: opts.app } : {}) });
  if (opts.bare) q.delete('from');
  const origin = ig ? 'https://synk.im' : 'http://reserve.test';
  // 대답 줄이 솔리오의 말이 끝나기를 기다리지 않고 처음부터 보이는지(12-25): 처음 생긴 때 보이는 수를 적어 둔다.
  await page.addInitScript(() => { const t = setInterval(() => { const o = [...document.querySelectorAll('.s-opt')]; if (!o.length) return; clearInterval(t); globalThis.__early = { n: o.length, shown: o.filter(b => getComputedStyle(b).visibility === 'visible' && b.offsetHeight > 0).length }; }, 30); });
  await page.goto(`${origin}/reserve/?${q}`, { waitUntil: 'load' });
  await page.waitForTimeout(opts.wait ?? (opts.guide === false ? 2600 : 4000));
  const tag = `${lang}-${w}x${h}${opts.guide === false ? '-두칸' : ''}${opts.reduce ? '-still' : ''}${opts.notice ? '-notice' : ''}${opts.app ? `-고르고옴-${opts.app}` : ''}${ig ? '-ig-synkmn' : opts.bare ? '-직접' : ''}`;
  await page.screenshot({ path: path.join(OUT, `${tag}-첫화면.png`) });
  const m = await page.evaluate(measure);
  const early = await page.evaluate(() => globalThis.__early || null);
  const state = await page.evaluate(() => ({ gaOpacity: getComputedStyle(document.querySelector('.mg-ga')).opacity, notice: !document.querySelector('#notice').hidden }));
  const direct = opts.app ? await page.evaluate(() => { const r = document.querySelector('#f-email').getBoundingClientRect(); return { radio: document.querySelector('input[name="app"]:checked')?.value || '', top: Math.round(r.top), bottom: Math.round(r.bottom), focus: document.activeElement?.id || document.activeElement?.tagName || '', fine: matchMedia('(hover: hover) and (pointer: fine)').matches }; }) : null;
  let guide = null;
  if (opts.answers) {
    // 솔리오에게 두 번 대답하고 추천 판을 잰다
    const [lv, pl] = opts.answers;
    await page.click(`.s-opt[data-v="${lv}"]`);
    await page.waitForTimeout(opts.reduce ? 300 : 2800);
    await page.click(`.s-opt[data-v="${pl}"]`);
    await page.waitForTimeout(opts.reduce ? 900 : 5200);
    await page.screenshot({ path: path.join(OUT, `${tag}-추천.png`) });
    guide = { want: lv === 't3' || lv === 't4' ? 'world' : 'mongle', m: await page.evaluate(measure) };
  }
  let again = null;
  if (opts.again) {
    // 추천을 받아들여(「이 앱 소식 받기」) 폼까지 갔다가 「다시 물어보기」로 다른 앱을 추천받으면 폼도 따라가는지(검수 reserve-solio-screen 카본 B1).
    // 둘째 차례는 키보드(Enter)로만 대답해, 「음… 잠깐만」을 지나 추천 뒤 초점이 「이 앱 소식 받기」에 오는지(같은 검수 B2).
    // 끝으로 언어를 바꾸면 화면 낭독기 글이 바뀐 언어의 추천으로 바뀌는지(같은 검수 B3).
    await page.click('.tri > .pn.rec .pn-go');
    await settle(page);
    const first = await page.evaluate(() => document.querySelector('input[name="app"]:checked')?.value || '');
    await page.click('.s-again');
    await page.waitForTimeout(2600);
    const focusOf = () => page.evaluate(() => document.activeElement?.dataset?.v || document.activeElement?.className || document.activeElement?.tagName || '');
    const f1 = await focusOf();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2800);
    const f2 = await focusOf();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(5200);
    await page.screenshot({ path: path.join(OUT, `${tag}-다시추천.png`) });
    again = { first, f1, f2, ...await page.evaluate(() => ({ radio: document.querySelector('input[name="app"]:checked')?.value || '', pick: document.querySelector('.tri').dataset.pick || '', focus: document.activeElement?.className || '' })) };
    await page.click('.rs-langs button[data-lang="en"]');
    await page.waitForTimeout(400);
    again.live = await page.evaluate(() => ({ text: document.querySelector('#s-live').textContent, mode: document.querySelector('#s-live').getAttribute('aria-live') }));
  }
  if (opts.skip) {
    await page.click('.s-skip');
    // 건너뛰면 그 자리에 WORLD 칸이 들어와 마우스가 얹힌다(얹힌 칸이 넓어지는 것은 두 칸 판 그대로). 넓이는 마우스를 칸 밖으로 뺀 뒤 잰다.
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1300);
    await page.screenshot({ path: path.join(OUT, `${tag}-건너뜀.png`) });
    guide = { skip: true, m: await page.evaluate(measure) };
    // 앱을 안 고르고 보내면 오류 표시가 라디오 단추에 걸리는지(같은 검수 B4: 일반 div에는 aria-invalid가 먹지 않는다)
    await page.click('#f-submit');
    await page.waitForTimeout(300);
    guide.invalid = await page.evaluate(() => ({ radios: [...document.querySelectorAll('input[name="app"]')].map(r => r.getAttribute('aria-invalid')), box: document.querySelector('.rs-apps').getAttribute('aria-invalid'), err: !document.querySelector('#err-app').hidden }));
  }
  let flow = null;
  if (opts.flow) {
    // WORLD 칸을 누르면 WORLD가 골라지고 폼으로 간다.
    await page.click('.pn-w .pn-in a');
    await settle(page);
    flow = await page.evaluate(() => ({ picked: document.querySelector('input[name="app"]:checked')?.value, top: Math.round(document.querySelector('#signup').getBoundingClientRect().top) }));
    flow.form = await page.evaluate(measure).then(x => ({ appWrap: x.appWrap, jellyOff: x.jellyOff }));
    await page.screenshot({ path: path.join(OUT, `${tag}-폼.png`) });
    // 몽글 칸을 누르면 몽글로 바뀌고 젤리가 옮겨 간다.
    await page.evaluate(() => scrollTo(0, 0));
    await page.click('.pn-m .pn-in a');
    await settle(page);
    flow.picked2 = await page.evaluate(() => document.querySelector('input[name="app"]:checked')?.value);
    flow.jelly2 = (await page.evaluate(measure)).jellyOff;
    // 빈 이메일 · 동의 없이 보내기 → 오류 둘
    await page.waitForTimeout(1000);
    await page.click('#f-submit');
    await page.waitForTimeout(300);
    flow.errors = await page.evaluate(() => ['app', 'email', 'consent'].filter(k => !document.querySelector(`#err-${k}`).hidden));
    await page.screenshot({ path: path.join(OUT, `${tag}-오류.png`) });
    // 둘 다 + 이메일 + 동의 → 보내기
    await page.click('.rs-app:nth-of-type(3)');
    await page.fill('#f-email', 'qa-two@example.com');
    await page.check('#f-consent');
    await page.waitForTimeout(600);
    await page.click('#f-submit');
    await page.waitForTimeout(800);
    flow.done = await page.evaluate(() => ({
      shown: !document.querySelector('#done').hidden, body: document.querySelector('#done-body').textContent,
      mail: document.querySelector('#done-body .rs-mail')?.textContent || null,
      tries: [...document.querySelectorAll('.rs-sign .rs-try')].filter(a => a.offsetParent).map(a => a.id || 'left'),
      goHref: document.querySelector('#done-go').getAttribute('href'),
    }));
    flow.post = posts.map(p => Object.fromEntries(new URLSearchParams(p)))[0] || null;
    await page.screenshot({ path: path.join(OUT, `${tag}-완료.png`) });
  }
  if (opts.full) await page.screenshot({ path: path.join(OUT, `${tag}-전체.png`), fullPage: true });
  if (ig && w === 390 && h === 664) {
    try { await checkNameCard(page, ig, errors, missing); }
    catch (e) { errors.push('이름 카드 이동 ' + e.message.slice(0, 300)); }
  }
  await ctx.close();
  return { tag, lang, igPanel: !!ig, bare: !!opts.bare, errors, missing: [...new Set(missing)], m, early, state, flow, guide, again, direct: direct && { ...direct, app: opts.app } };
}

화면시험({ 분: 30 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const rows = [];
  try {
    const ONLY = arg('--판', 'both');
    if (ONLY !== 'guide') {
      for (const lang of LANGS) for (const size of SIZES) {
        const flow = lang === 'ko' && FLOW_W.includes(size[0]);
        rows.push(await run(browser, lang, size, { guide: false, full: FLOW_W.includes(size[0]), flow }));
      }
      rows.push(await run(browser, 'ko', [1440, 900], { guide: false, reduce: true, wait: 800 }));
      rows.push(await run(browser, 'ko', [1440, 900], { guide: false, notice: true, wait: 800 }));
      rows.push(await run(browser, 'mn', [390, 844], { guide: false, notice: true, wait: 800 }));
      for (const [lang, size, app] of [['mn', [390, 844], 'world'], ['ko', [390, 844], 'mongle'], ['en', [360, 740], 'world'], ['mn', [1440, 900], 'world']]) rows.push(await run(browser, lang, size, { app, wait: 1800 }));
    }
    if (ONLY !== 'two') {
      for (const size of [[390, 664], [390, 844], [1440, 900]]) {
        rows.push(await run(browser, 'mn', size, { from: 'ig-synkmn', igPanel: true }));
        rows.push(await run(browser, 'mn', size, { bare: true }));
      }
      for (const lang of LANGS) for (const [i, size] of SIZES.entries()) {
        const answers = (i + LANGS.indexOf(lang)) % 2 ? ['t4', 'soon'] : ['t0', 'kr'];
        const flow = lang === 'ko' && FLOW_W.includes(size[0]);
        rows.push(await run(browser, lang, size, { answers, full: FLOW_W.includes(size[0]), flow }));
      }
      rows.push(await run(browser, 'ko', [1440, 900], { reduce: true, wait: 900, answers: ['t3', 'out'] }));
      rows.push(await run(browser, 'ko', [1440, 900], { skip: true }));
      rows.push(await run(browser, 'en', [390, 844], { skip: true }));
      rows.push(await run(browser, 'ko', [1440, 900], { notice: true, answers: ['t1', 'soon'] }));
      rows.push(await run(browser, 'ko', [1440, 900], { answers: ['t4', 'soon'], again: true }));
      rows.push(await run(browser, 'ko', [390, 844], { answers: ['t4', 'kr'], again: true }));
    }
  } finally { await 닫기(browser); }
  fs.writeFileSync(path.join(OUT, '잰값.json'), JSON.stringify(rows, null, 1), 'utf8');
  // 한 화면의 넘침 · 겹침 · 잘림. 첫 화면, 추천 뒤, 「질문 없이 볼게」 뒤를 같은 잣대로 본다(검수 reserve-solio-screen 카본 A4: 건너뛴 뒤에도 WORLD 칸이 위 줄 아래로 새로 올라온다).
  const screenNo = (m, at, no) => {
    if (m.sw > m.vw + 1) no.push(`${at}가로 넘침 ${m.sw}>${m.vw}`);
    if (m.navOverTitle) no.push(`${at}위 줄이 칸 제목과 겹침`);
    if (m.navOverPick) no.push(`${at}위 줄이 「너에겐 이게 맞아」 표와 겹침`);
    if (m.navCrowd || m.navOut > 0) no.push(`${at}위 줄이 비좁음(${m.navOut}px)`);
    for (const p of m.panels) {
      if (p.overSign?.length) no.push(`${at}몽글 칸 글이 간판에 닿음(${p.overSign})`);
      if (p.overMongle?.length) no.push(`${at}몽글 칸 글이 몽글에 닿음(${p.overMongle})`);
      if (p.mongleCut) no.push(`${at}몽글이 칸 밖으로 잘림`);
      if (p.signCut) no.push(`${at}간판 위가 위 줄에 걸리거나 잘림(${Math.round(p.sign.y - p.p.y)}px)`);
      if (p.navOverSign) no.push(`${at}위 줄이 간판 위에 얹힘`);
      if (p.overStars?.length) no.push(`${at}WORLD 글이 두 배우에 닿음(${p.overStars}, 틈 ${p.starsGap}px)`);
      if (p.starsCut) no.push(`${at}WORLD 두 배우가 칸 밖으로 잘림`);
      if (p.shot && !p.shot.ok) no.push(`${at}WORLD 그림이 안 열림(${p.shot.src})`);
      if (p.overLight?.length) no.push(`${at}WORLD 글이 촬영 조명에 닿음(${p.overLight})`);
      if (p.overMic?.length) no.push(`${at}WORLD 글이 붐 마이크에 닿음(${p.overMic})`);
    }
  };
  let bad = 0;
  for (const r of rows) {
    const no = [];
    if (r.errors.length) no.push('오류 ' + r.errors.join(' | '));
    if (r.missing.length) no.push('없는 파일 ' + r.missing.join(', '));
    if (r.early && r.early.shown !== r.early.n) no.push(`솔리오가 말하는 동안 대답 줄이 감춰짐(${r.early.shown}/${r.early.n})`);
    const nc = r.m.nameCardPanel;
    if (r.igPanel) {
      if (!nc?.shown || r.m.card !== 0) no.push('인스타그램 방문에서 이름 카드 칸만 보여야 함');
      if (nc?.shown) {
        if (nc.box.y < 0 || nc.bottom > 360 || nc.box.x < 0 || nc.box.r > r.m.vw) no.push(`이름 카드 칸 위치 ${JSON.stringify(nc.box)}`);
        if (nc.name !== 'Хангыль нэрийн карт' || nc.title !== 'Өөрийн нэрийг солонгос үсгээр' || nc.arrow !== '→') no.push('이름 카드 글이나 화살표가 다르거나 잘림');
        if (!nc.imgOk) no.push(`이름 카드 그림이 안 열리거나 잘림(폭 ${nc.imgWidth}px)`);
        if (nc.radius !== '26px') no.push(`이름 카드 둥글기 ${nc.radius}`);
        if (Math.abs(nc.gapToTri - (r.m.vw > 900 ? 12 : 10)) > 1) no.push(`이름 카드 아래 간격 ${nc.gapToTri}px`);
        if (!nc.navBelow || !nc.langBtnsClickable) no.push('이름 카드 아래 로고나 언어 단추 셋이 가려지거나 눌리지 않음');
      }
    } else {
      if (nc?.shown !== false) no.push('기본 화면에서 숨겨 둔 이름 카드 칸이 없거나 보임');
      if ((r.m.card > 0) !== (r.lang === 'mn')) no.push(`${r.lang} 화면 이름 카드 띠 높이 ${r.m.card}px`);
    }
    if (r.direct) {
      const d = r.direct;
      if (r.m.sw > r.m.vw + 1) no.push(`가로 넘침 ${r.m.sw}>${r.m.vw}`);
      if (r.m.guide.on || r.m.solio) no.push('앱을 고르고 왔는데 솔리오가 다시 물음');
      if (d.radio !== d.app) no.push(`골라진 앱 ${d.radio || '없음'} (바란 것 ${d.app})`);
      if (d.top < 0 || d.bottom > r.m.vh) no.push(`이메일 칸이 첫 화면 밖(${d.top}~${d.bottom}/${r.m.vh}px)`);
      if (d.focus !== (d.fine ? 'f-email' : 'sign-t')) no.push(`초점 ${d.focus}`);
    } else screenNo(r.m, '', no);
    // 앱 이름이 길어져(12-07 「나의 서울 드라마」 · 몽골어) 폰(430px 이하)에서는 고르기 칸 이름이 두 줄로 꺾여도 된다. 넘침은 위의 가로 넘침이 잡는다.
    if (r.m.appWrap.length && r.m.vw > 430) no.push(`고르기 칸 글이 꺾임(${r.m.appWrap})`);
    if (r.flow) {
      const f = r.flow;
      if (f.picked !== 'world' || f.picked2 !== 'mongle') no.push(`칸 누르기 고르기 ${f.picked}/${f.picked2}`);
      if (Math.abs(f.top) > 4) no.push(`폼으로 덜 내려감(${f.top}px)`);
      if (f.form.appWrap.length && r.m.vw > 430) no.push(`고르기 칸 글이 꺾임(${f.form.appWrap})`);
      if (f.form.jellyOff > 2 || f.jelly2 > 2) no.push(`젤리 어긋남 ${f.form.jellyOff}/${f.jelly2}px`);
      if (f.errors.join() !== 'email,consent') no.push(`빈 폼 오류 ${f.errors}`);
      if (!f.done.shown || f.done.mail !== 'qa-two@example.com') no.push(`완료 판 ${JSON.stringify(f.done)}`);
      if (f.done.tries.join() !== 'done-go' || !/from=qa-two/.test(f.done.goHref)) no.push(`완료 뒤 1화 링크 ${f.done.tries}`);
      if (!f.post || !/^\[SYNK 사전예약\]\n관심: 몽글 앱 · SYNK WORLD\n들어온 곳: qa-two · 화면 언어 한국어$/.test(f.post['entry.1372278933'] || '')) no.push('보낸 내용 ' + JSON.stringify(f.post));
    }
    if (r.tag.includes('-still') && r.state.gaOpacity !== '1') no.push(`움직임 줄이기: 간판 ${r.state.gaOpacity}`);
    const solioNo = (s, at) => {
      if (!s) return;
      if (s.overOrb.length) no.push(`${at} 솔리오 몸에 닿음(${s.overOrb})`);
      if (s.outside.length) no.push(`${at} 솔리오 칸 밖으로 나감(${s.outside})`);
      if (s.orbOut) no.push(`${at} 솔리오가 칸 밖으로 잘림`);
      if (s.orb < 70) no.push(`${at} 솔리오가 너무 작음(${s.orb}px)`);
    };
    // 휴대폰 · 태블릿 세로의 솔리오 안내: 한 줄에 나란한 두 앱 칸은 높이가 같다(글이 긴 칸에 맞춰 둘 다 는다)
    const pairNo = (m, at) => {
      const gm = m.guide;
      if (m.vw > 900 || !gm.on || gm.tops['pn-w'] !== gm.tops['pn-m']) return;
      if (Math.abs(gm.heights['pn-w'] - gm.heights['pn-m']) > 2) no.push(`${at}나란한 두 앱 칸 높이가 다름(${JSON.stringify(gm.heights)})`);
    };
    if (!r.direct && !r.tag.includes('-두칸')) {
      if (!r.m.guide.on || !r.m.solio) no.push('솔리오 안내가 안 켜짐');
      solioNo(r.m.solio, '첫 화면:');
      pairNo(r.m, '첫 화면: ');
      if (r.m.solio && r.m.solio.step !== 'level') no.push(`첫 화면 차례 ${r.m.solio.step}`);
      // 묻는 동안은 솔리오 칸 하나(12-07 유호님 「아예 마스코트만 꽉 채워서」)
      const fg = r.m.guide, fs0 = r.m.solio;
      if (fg.shown.join() !== 'pn-s') no.push(`첫 화면에 솔리오 칸 말고도 보임(${fg.shown})`);
      if (!fg.ask) no.push('첫 화면 g-ask 표시 없음');
      if (fs0) {
        if (r.m.vw > 900 && fs0.p.w < r.m.vw - 40) no.push(`첫 화면: 솔리오 칸이 폭을 다 쓰지 않음(${Math.round(fs0.p.w)}px)`);
        if (!r.igPanel && r.m.vw <= 900 && !r.m.notice && fs0.p.h < r.m.vh - r.m.card - 40) no.push(`첫 화면: 솔리오 칸이 높이를 채우지 않음(${Math.round(fs0.p.h)}/${r.m.vh}px)`);
        if (fs0.orb < (r.m.vw > 900 ? 220 : 120)) no.push(`첫 화면: 솔리오가 작음(${fs0.orb}px)`);
        if (!r.igPanel && !(r.bare && r.m.vh < 700) && fs0.reach > r.m.vh) no.push(`첫 화면: 대답 줄이나 「질문 없이 볼게」가 화면 밖(${fs0.reach}/${r.m.vh}px)`);
      }
      if (r.m.vw > 900 && fg.langColor !== 'rgb(255, 255, 255)') no.push(`첫 화면: 언어 단추 색 ${fg.langColor}`);
    } else if (!r.direct && (r.m.guide.on || r.m.solio)) no.push('?guide=0인데 솔리오 칸이 보임');
    const g = r.guide;
    if (g && g.want) {
      const gm = g.m.guide, other = g.want === 'world' ? 'pn-m' : 'pn-w', mine = g.want === 'world' ? 'pn-w' : 'pn-m';
      if (gm.pick !== g.want) no.push(`추천 ${gm.pick} (바란 것 ${g.want})`);
      if (gm.badges.join() !== g.want) no.push(`추천 표 ${gm.badges}`);
      if (gm.radio !== g.want) no.push(`폼 미리 고름 ${gm.radio}`);
      if (!gm.live) no.push('화면 낭독기 글이 빔');
      if (r.m.vw > 900 && !(gm.widths[mine] > gm.widths[other] * 1.3)) no.push(`추천 칸이 넓어지지 않음(${JSON.stringify(gm.widths)})`);
      // 휴대폰 · 태블릿 세로: 추천 칸이 솔리오 칸 아래 첫 줄에 오고, 다른 앱 칸과 한 줄이면 왼쪽(먼저 읽는 자리)에 온다
      const firstSlot = gm.tops[mine] > gm.tops['pn-s'] && (gm.tops[mine] < gm.tops[other] || (gm.tops[mine] === gm.tops[other] && gm.lefts[mine] < gm.lefts[other]));
      if (r.m.vw <= 900 && !firstSlot) no.push(`추천 칸이 솔리오 칸 바로 아래 첫 자리가 아님(${JSON.stringify({ tops: gm.tops, lefts: gm.lefts })})`);
      pairNo(g.m, '추천: ');
      solioNo(g.m.solio, '추천:');
      if (g.m.solio && g.m.solio.step !== 'done') no.push(`추천 차례 ${g.m.solio.step}`);
      screenNo(g.m, '추천: ', no);
    }
    if (g && g.skip) {
      const gm = g.m.guide;
      if (gm.on || g.m.solio) no.push('건너뛰었는데 솔리오 칸이 남음');
      const ws = Object.values(gm.widths);
      if (r.m.vw > 900 && (ws.length !== 2 || Math.abs(ws[0] - ws[1]) > 3)) no.push(`건너뛴 뒤 두 칸 넓이 ${JSON.stringify(gm.widths)}`);
      screenNo(g.m, '건너뜀: ', no);
      if (g.invalid && (!g.invalid.err || g.invalid.radios.some(v => v !== 'true') || g.invalid.box)) no.push(`건너뜀: 앱 오류 표시 ${JSON.stringify(g.invalid)}`);
    }
    if (r.again) {
      const a = r.again;
      if (a.first !== 'world') no.push(`다시: 「이 앱 소식 받기」 뒤 폼 ${a.first}`);
      if (a.f1 !== 't0' || a.f2 !== 'kr') no.push(`다시: 키보드 초점 ${a.f1} / ${a.f2}`);
      if (a.pick !== 'mongle' || a.radio !== 'mongle') no.push(`다시: 새 추천 ${a.pick}, 폼 ${a.radio}`);
      if (!/\bpn-go\b/.test(a.focus)) no.push(`다시: 추천 뒤 초점 ${a.focus || '없음'}`);
      if (!a.live.text.startsWith(`Got it! ${C.NAMES.mongle.en}`) || a.live.mode !== 'polite') no.push(`다시: 언어를 바꾼 뒤 낭독 글 ${JSON.stringify(a.live)}`);
    }
    if (r.tag.includes('-notice') && !r.state.notice) no.push('안내 띠가 안 보임');
    if (no.length) bad++;
    const gap = r.m.panels.find(p => p.starsGap != null)?.starsGap;
    const gap2 = r.guide?.m?.panels.find(p => p.starsGap != null)?.starsGap;
    // 솔리오 판 첫 화면에는 앱 칸이 없어 WORLD 틈을 잴 수 없다: 잰 값만 적는다
    const seen = [gap != null && `WORLD 글과 두 배우 틈 ${gap}px`, gap2 != null && `추천 뒤 ${gap2}px`, r.m.solio && `솔리오 ${r.m.solio.orb}px`].filter(Boolean);
    console.log(`${no.length ? '✗' : '○'} ${r.tag}${no.length ? '  ' + no.join(' / ') : ''}${seen.length ? `  (${seen.join(' · ')})` : ''}`);
  }
  console.log(`${rows.length}개 중 걸림 ${bad}개. 찍은 곳 ${OUT}`);
  process.exitCode = bad ? 1 : 0;
});
