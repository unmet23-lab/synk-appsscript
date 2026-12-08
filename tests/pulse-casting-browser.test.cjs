'use strict';
// PULSE 캐스팅북 실제 Chrome 회귀 — 12-08 리디자인(승인 시안 docs/디자인/PULSE_캐스팅북_리디자인_20261208 이식) 판.
// 10-18에 만든 공유 · 문의 회귀(11-06 지금 원고에 맞춤)를 이어받아, 3축 로스터(버추얼 아이돌 4팀 16명 · 오리지널 캐릭터 5종 · 브랜드 맞춤 제작),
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
const ROOT = path.resolve(__dirname, '..');
const REL = 'docs/마케팅/PULSE_AI모델_캐스팅_20260930';
const DIR = path.join(ROOT, REL);
const CHAR_DIR = path.join(ROOT, 'docs/캐릭터/오리지널5종_화보_20261208');
// 02 오리지널 캐릭터 5종: 원고 차례와 이름, 영문(문의 글과 메일 제목이 이 이름을 쓴다)
// 합성 시험용 16×16 0.1초 무음 H.264 MP4(1.5KB) — git에 없는 char-*.mp4 · media/*.mp4를 원격·CI 클린 체크아웃에서도 HTTP 200으로 재생 검증한다
const TINY_MP4 = Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMUbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAGQAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAj90cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAGQAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAABkAAAAAAABAAAAAAG3bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAABABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABYm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASJzdGJsAAAAvnN0c2QAAAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMiBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAFA8SJZYAQAGaOvjyyLA/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAN2QAAAAAAAAABhzdHRzAAAAAAAAAAEAAAABAAAEAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAALFAAAAAQAAABRzdGNvAAAAAAAAAAEAAANEAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2My4xLjEwMgAAAAhmcmVlAAACzW1kYXQAAAKuBgX//6rcRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY1IHIzMjIzIDA0ODBjYjAgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDI1IC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MyBkZWJsb2NrPTE6MDowIGFuYWx5c2U9MHgzOjB4MTEzIG1lPWhleCBzdWJtZT03IHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MTYgY2hyb21hX21lPTEgdHJlbGxpcz0xIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MSBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTMgYl9weXJhbWlkPTIgYl9hZGFwdD0xIGJfYmlhcz0wIGRpcmVjdD0xIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MTAgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAAPZYiEADf//vbw/gU2VgTB', 'base64');
// 합성 시험용 1×1 무해 WebP · 무음 MP3 프레임 — git 밖(마케팅 편 미디어 제외) bespoke-media가 없는 원격·CI에서도 HTTP 200으로 검증한다
const TINY_WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');
const TINY_MP3 = Buffer.from('//uQxAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAACAAABIADAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMD/////////////////////////////////////////////////////////////////', 'base64');
const CHARS = [['mongle', '몽글', 'MONGLE'], ['solio', '솔리오', 'SOLIO'], ['noya', '노야', 'NOYA'], ['yuzu', '유주', 'YUZU'], ['bito', '비토', 'BITO']];
const charsReady = CHARS.every(([id]) => fs.existsSync(path.join(CHAR_DIR, `${id}-studio-169.webp`)));
const read = file => fs.readFileSync(path.join(DIR, file), 'utf8');
const roster = JSON.parse(read('roster-v2.json')).models;
const catalog = JSON.parse(read('catalog.json'));
const L = require(path.join(DIR, 'site-src/casting-logic.js'));
// 11-03 전에 나간 공유 주소는 셋째 자리에 목소리 번호가 있다. 지금 화면은 그 자리를 읽지 않고, 다시 공유하면 0으로 적는다.
const sharedHash = '#p-F08.1.0~F12.0.2';
const reshared = '#p-F08.1.0~F12.0.0';
const sharedInq = reshared + '-inq';
const TEAMS = ['OPALIN', 'RIVET', 'SWELL', 'NOCTIN'];
const membersOf = id => catalog.groups.find(g => g.id === id).members.map(x => x.code);
const MEMBERS = catalog.groups.flatMap(g => g.members.map(x => x.code));
const nameOf = code => roster.find(m => m.code === code).name;
const VOICE_LINE = '목소리는 캠페인 장면과 언어에 맞춰 연기로 제작하며 시안 단계에서 직접 확인하실 수 있습니다.';
// PULSE_QA_CPU=<배율>(예: 6)이면 CDP로 브라우저 CPU를 그만큼 늦춰 돌고, 시간 제한도 그 배율만큼 늘린다(11-15, 현장 노트 「page.goto가 #만 바꾸면」).
const CPU = Math.max(1, Number(process.env.PULSE_QA_CPU) || 1);

// 빌드(build-site.cjs)의 정제 표(EN_NAME · CLEAN_GROUPS)를 그대로 읽는다 — 시험 자료가 빌드와 따로 놀지 않게.
function buildTables() {
  const src = read('build-site.cjs');
  const a = src.indexOf('const EN_NAME'), b = src.indexOf('const noDot');
  assert.ok(a > 0 && b > a, 'build-site.cjs의 EN_NAME · CLEAN_GROUPS');
  return new Function(src.slice(a, b) + '; return { EN_NAME, CLEAN_GROUPS };')();
}

// 원고 그대로 실행한다. build-site.cjs가 만드는 자료 꼴(4팀 16명 + 정제 칸)을 따르되 사진은 무해한 SVG로 바꾸고, 실제 계정 · 바깥 주소는 쓰지 않는다.
function fixture() {
  const wallBook = JSON.parse(read('wall.json'));
  const { EN_NAME, CLEAN_GROUPS } = buildTables();
  const noDot = s => String(s ?? '').replace(/\s*·\s*/g, ', ');
  const svg = (w, h, fill) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`);
  const image = svg(30, 40, '#ddd'), wide = svg(160, 90, '#bbb'), logo = svg(120, 24, '#fff');
  const shots = ['hero', 'angle-front', 'angle-left', 'angle-right', 'angle-back', 'exp-smile', 'exp-angry', 'exp-surprised', 'hair-1', 'hair-2', 'hair-3', 'fullbody', 'look-1', 'look-2', 'skin', 'hands', 'context'];
  const memberOf = {};
  const groups = catalog.groups.map(g => {
    const c = CLEAN_GROUPS[g.id];
    const members = g.members.map(({ code, position, color, hex }) => { memberOf[code] = { group: g.id, position, memberColor: { label: color, hex } }; return { code, position, color, hex, positionClean: noDot(position) }; });
    return { id: g.id, name: g.name, nameKo: g.nameKo || '', hanja: g.hanja || '', kind: c.kind, kindEn: c.kindEn, stagePos: c.stagePos, line: c.line, why: c.why, look: c.look,
      logo: g.id === 'RIVET' ? '' : logo, members, cuts: (g.cuts || []).map((x, i) => ({ s: wide, l: wide, place: x.place || '', label: x.label || `${i + 1}` })) };
  });
  const models = roster.filter(m => memberOf[m.code]).map(m => {
    const extra = (catalog.models || {})[m.code] || {};
    const pub = { ...m, hair: m.hair.map(h => ({ label: h.label })), looks: m.looks.map(l => ({ label: l.label })),
      hero: { s: image, l: image, label: '기본', en: 'NEUTRAL' }, alt: null, shots: Object.fromEntries(shots.map(k => [k, { s: image, l: image, label: k, en: k.toUpperCase() }])),
      scenes: [], loop: null, stand: { src: image, ratio: 0.36 }, body: { heads: 8.2 }, colors: [{ label: '머리', hex: '#222222' }, { label: '피부', hex: '#E8C4A8' }, { label: '입술', hex: '#C46A6A' }],
      tagged: [], face: extra.face || null, direction: extra.direction || null, bodyNote: extra.bodyNote || '', spec: false, shotCount: shots.length - 1,
      ...memberOf[m.code], nameEn: EN_NAME[m.code], positionClean: noDot(memberOf[m.code].position), fitsClean: (m.fits || []).map(noDot), rolesClean: (m.roles || []).map(noDot),
      wall: { src: null, poster: image, line: wallBook.lines[m.code] || '' } };
    return Object.assign(pub, L.tagModel(pub, catalog));
  });
  const data = { updated: catalog.updated, industries: catalog.industries, moods: catalog.moods, genderWords: catalog.genderWords || {}, compareShots: catalog.compareShots,
    shareBase: '', groups, models, wallOrder: wallBook.order.filter(c => memberOf[c]), wallFirst: wallBook.first };
  const rep = { DATA: JSON.stringify(data).replace(/</g, '\\u003c'), LOGIC: read('site-src/casting-logic.js'), APP: read('site-src/app.js'),
    STYLE: read('site-src/style.css'), FONTS: '', FAVICON: image, LOGO: logo };
  return { data, html: '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    read('site-src/template.html').replace(/@@([A-Z]+)@@/g, (_, key) => rep[key]) + '</html>' };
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
    const types = { '.webp': 'image/webp', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg' };
    if (built) {
      const file = path.resolve(DIR, 'site', '.' + pathname);
      if (file.startsWith(path.join(DIR, 'site') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }); return fs.createReadStream(file).pipe(res);
      }
    } else {
      // 원고의 오리지널 캐릭터 5종 화보(빌드가 정본 폴더에서 site/img로 복사하는 파일)
      const hit = pathname.match(/^\/img\/((?:mongle|solio|noya|yuzu|bito)-studio-169\.webp)$/);
      if (hit) {
        const file = path.join(CHAR_DIR, hit[1]);
        const alt = hit[1] === 'noya-studio-169.webp' ? path.join(CHAR_DIR, 'nero-studio-169.webp') : '';
        const picked = fs.existsSync(file) ? file : (alt && fs.existsSync(alt) ? alt : '');
        if (picked) { res.writeHead(200, { 'content-type': 'image/webp' }); return fs.createReadStream(picked).pipe(res); }
        res.writeHead(200, { 'content-type': 'image/webp', 'content-length': TINY_WEBP.length }); return res.end(TINY_WEBP);
      }
      // 03 브랜드 맞춤 전속 프로덕션 & 10대 특전 미디어(bespoke-media/, CI 등 git 밖 미디어 부재 시 합성 스텁)
      const bmHit = pathname.match(/^\/media\/([^/]+\.(webp|mp4|mp3))$/);
      if (bmHit) {
        const bmFile = path.resolve(DIR, 'bespoke-media', bmHit[1]);
        const ext = '.' + bmHit[2];
        if (bmFile.startsWith(path.join(DIR, 'bespoke-media') + path.sep) && fs.existsSync(bmFile) && fs.statSync(bmFile).isFile()) {
          res.writeHead(200, { 'content-type': types[ext], 'content-length': fs.statSync(bmFile).size });
          return fs.createReadStream(bmFile).pipe(res);
        }
        const stub = ext === '.mp4' ? TINY_MP4 : ext === '.mp3' ? TINY_MP3 : TINY_WEBP;
        res.writeHead(200, { 'content-type': types[ext], 'content-length': stub.length });
        return res.end(stub);
      }
      const biHit = pathname.match(/^\/img\/bespoke\/([^/]+\.webp)$/);
      if (biHit) {
        const biFile = path.resolve(DIR, 'bespoke-media', 'bespoke', biHit[1]);
        if (biFile.startsWith(path.join(DIR, 'bespoke-media', 'bespoke') + path.sep) && fs.existsSync(biFile) && fs.statSync(biFile).isFile()) {
          res.writeHead(200, { 'content-type': 'image/webp', 'content-length': fs.statSync(biFile).size });
          return fs.createReadStream(biFile).pipe(res);
        }
        res.writeHead(200, { 'content-type': 'image/webp', 'content-length': TINY_WEBP.length });
        return res.end(TINY_WEBP);
      }
      const vhit = pathname.match(/^\/video\/(char-(?:mongle|solio|noya|yuzu|bito)\.mp4)$/);
      if (vhit) {
        const localMp4 = [path.join(DIR, 'wall', vhit[1]), path.join(DIR, 'site/video', vhit[1])].find(p => fs.existsSync(p));
        if (localMp4) { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': fs.statSync(localMp4).size }); return fs.createReadStream(localMp4).pipe(res); }
        res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': TINY_MP4.length }); return res.end(TINY_MP4);
      }
    }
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
      assert.deepEqual(await cards(page), ['F08'], '16명 밖 옛 코드(M01)는 내 목록에서 걸러진다');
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

  await check('4팀 스위처 · 화보 1/2 전환 · 팀 4명 담기, 구판 #g-<팀> 주소는 로스터의 그 팀으로 연다', async () => {
    await withPage([], async page => {
      await page.goto(url);
      await page.locator('#teams .team').first().waitFor();
      assert.deepEqual(await page.locator('#teams .team').allInnerTexts(), TEAMS);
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
    for (const [hash, id] of [['#g-RIVET', 'RIVET'], ['#g-NOCTIN', 'NOCTIN'], ['#g-SWELL', 'SWELL'], ['#g-OPALIN', 'OPALIN'], ['#g-O' + 'FALIN', 'OPALIN'], ['#g-O' + 'PALINE', 'OPALIN']]) await withPage([], async page => {
      await page.goto(url + '#g-RIVET');
      await page.locator('#teams .team[data-team="RIVET"][aria-pressed="true"]').waitFor();
      await page.goto(url + hash);
      await page.locator(`#teams .team[data-team="${id}"][aria-pressed="true"]`).waitFor();
      assert.equal(await page.evaluate(() => document.body.dataset.view), 'roster', hash);
      assert.deepEqual(await page.locator('#team-grid .pf').evaluateAll(els => els.map(el => el.dataset.code)), membersOf(id), hash);
    });
    for (const [hash, view] of [['#board', 'roster'], ['#swipe', 'roster'], ['#row', 'all'], ['#row-F09', 'model']]) await withPage([], async page => {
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
      assert.equal(await page.locator('#mb-lu .lu-fig').count(), 4, '같은 팀 4명');
      assert.equal(await page.locator('#mb-lu .lu-fig.on').count(), 1);
      await page.locator('[data-role="mb-lu"] button[data-v="all"]').click();
      assert.deepEqual(await page.locator('#mb-lu .lu-fig').evaluateAll(els => els.map(el => el.getAttribute('href').slice(3)).sort()), [...MEMBERS].sort(), '전체 16명 코드 일치');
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

  await check('3축: 오리지널 캐릭터 5종 화보와 라이트박스, 협업 문의, 브랜드 맞춤 전속 제작 탭이 문의 글에 그대로 들어간다', async () => {
    const near = (a, b) => Math.abs(a - b) < 1.5;
    const charInq = (name, en) => `안녕하세요. SYNK PULSE 캐스팅북을 보고 문의합니다.\n\n[${name} 협업 문의]\n캐릭터: ${name} ${en}\n\n상담에서 함께 정하고 싶은 것: 협업 분야와 사용 매체, 기간, 제작 수량`;
    // 몽글 문의 글은 5종 확장 전과 한 글자도 같아야 한다
    const MONGLE_INQ = '안녕하세요. SYNK PULSE 캐스팅북을 보고 문의합니다.\n\n[몽글 협업 문의]\n캐릭터: 몽글 MONGLE\n\n상담에서 함께 정하고 싶은 것: 협업 분야와 사용 매체, 기간, 제작 수량';
    await withPage([], async page => {
      await page.goto(url + '#character');
      await page.locator('#character .char-fig').first().waitFor();
      assert.equal(await page.locator('#character .char-fig').count(), 5, '오리지널 캐릭터 5종');
      assert.deepEqual(await page.locator('#character .char-fig').evaluateAll(els => els.map(el => [el.dataset.char, el.querySelector('.char-shot').dataset.i, el.querySelector('img').getAttribute('src'), el.querySelector('[data-inq]').dataset.inq])),
        CHARS.map(([id], i) => [id, String(i), `img/${id}-studio-169.webp`, id]), '원고 차례와 화보 주소, 문의 단추');
      assert.equal(await page.locator('#next-ip, #character .next').count(), 0, 'UPCOMING 준비 중 칸은 빠졌다');
      if (charsReady || built) for (const [id] of CHARS) {
        const sel = `#character .char-fig[data-char="${id}"] img`;
        await page.locator(sel).scrollIntoViewIfNeeded();
        await page.waitForFunction(s => { const img = document.querySelector(s); return img.complete && img.naturalWidth > 0; }, sel);
      }
      // 데스크톱 6칸 격자: 대표 둘(몽글, 솔리오)은 윗줄 넓게, 새 셋은 아랫줄 한 줄. 같은 줄의 문의 단추는 바닥 선이 같다. 각진 사진과 그림자 0.
      const box = await page.locator('#character .char-fig').evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect(), b = el.querySelector('.btn').getBoundingClientRect(), img = el.querySelector('img'), cs = getComputedStyle(img);
        return { y: r.top + scrollY, w: r.width, btn: b.bottom + scrollY, radius: cs.borderRadius, shadow: getComputedStyle(el).boxShadow + cs.boxShadow };
      }));
      assert.ok(near(box[0].y, box[1].y), '몽글과 솔리오는 같은 줄');
      assert.ok(box[2].y > box[0].y && near(box[2].y, box[3].y) && near(box[3].y, box[4].y), '노야, 유주, 비토는 아랫줄 한 줄');
      assert.ok(box[0].w > box[2].w * 1.3, '대표 둘이 더 넓다');
      assert.ok(near(box[0].btn, box[1].btn) && near(box[2].btn, box[3].btn) && near(box[3].btn, box[4].btn), '같은 줄의 문의 단추는 바닥 선이 같다');
      assert.ok(box.every(x => x.radius === '0px' && x.shadow === 'nonenone'), '각진 사진, 그림자 0');
      await page.locator('#character').screenshot({ path: path.join(run.out, 'character-desktop.png') });
      // 화보를 누르면 5종 모션 라이트박스가 그 캐릭터부터 열리고 좌우로 넘긴다
      const lbPoster = () => page.locator('#lightbox .lb-body video').getAttribute('poster');
      const lbVid = () => page.locator('#lightbox .lb-body video').getAttribute('src');
      await page.locator('#character .char-shot[data-i="0"]').click();
      await page.waitForFunction(() => document.querySelector('#lightbox').open);
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '01 / 05');
      assert.equal(await page.locator('#lightbox .lb-top .t').innerText(), '오리지널 캐릭터 MONGLE');
      assert.equal(await lbPoster(), 'img/mongle-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-mongle.mp4');
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '02 / 05');
      assert.equal(await lbPoster(), 'img/solio-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-solio.mp4');
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '05 / 05');
      assert.equal(await lbPoster(), 'img/bito-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-bito.mp4');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#lightbox').open);
      await page.locator('#character .char-shot[data-i="2"]').click();
      await page.waitForFunction(() => document.querySelector('#lightbox').open);
      assert.equal(await page.locator('#lightbox .vw-count').innerText(), '03 / 05', '노야 화보는 노야부터');
      assert.equal(await lbPoster(), 'img/noya-studio-169.webp');
      assert.equal(await lbVid(), 'video/char-noya.mp4');
      await page.locator('#lightbox [data-act="lb-close"]').click();
      await page.waitForFunction(() => !document.querySelector('#lightbox').open);
      // 다섯 캐릭터의 협업 문의: 문의 글과 메일 제목이 그 캐릭터 이름으로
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
    await withPage(['F09'], async page => {
      await page.goto(url + sharedHash);
      await page.locator('#view-pkg .cc').first().waitFor();
      await imagesDone(page);
      assert.equal(await page.locator('.hd-cta').getAttribute('href'), sharedInq);
      await page.locator('.pk-head a[data-inq]').click();
      await inquiryVisible(page);
      assert.equal(await hashOf(page), sharedHash, '받은 조합 화면 안에서 문의 글로 내려간다');
      let inquiry = await page.locator('#inq-text').inputValue();
      assert.match(inquiry, /F08/); assert.match(inquiry, /F12/); assert.doesNotMatch(inquiry, /F09/);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.locator('.hd-cta').click();
      await inquiryVisible(page);
      assert.equal(await hashOf(page), sharedHash);
      inquiry = await page.locator('#inq-text').inputValue();
      assert.match(inquiry, /F08/); assert.match(inquiry, /F12/); assert.doesNotMatch(inquiry, /F09/);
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
      assert.match(inquiry, /F09/); assert.doesNotMatch(inquiry, /F08|F12/);
    });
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
      await page.locator('.m-filter button[data-v="character"]').click();
      assert.ok(await page.locator('#character').isVisible());
      assert.ok(!(await page.locator('#idol').isVisible()));
      // 캐릭터 5종은 휴대폰에서 한 줄에 하나씩, 가로 넘침 없이
      const cols = await page.locator('#character .char-fig').evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.left, r.width]; }));
      assert.equal(cols.length, 5);
      assert.ok(cols.every(([l, w]) => Math.abs(l - cols[0][0]) < 1 && Math.abs(w - cols[0][1]) < 1), '휴대폰 캐릭터 1열');
      assert.equal(await overflow(page), 0, '캐릭터 구역 가로 넘침');
      await page.locator('#character .char-fig[data-char="mongle"]').screenshot({ path: path.join(run.out, 'character-mobile.png') });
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
      await page.goto(url + '#p-M01.0.0');
      await page.getByRole('heading', { name: '조회할 수 없는 공유 조합입니다' }).waitFor();
      assert.equal(await page.locator('#view-pkg .cc').count(), 0);
      const inquiry = await page.locator('#inq-text').inputValue();
      assert.doesNotMatch(inquiry, /F08|윤슬/, '내 목록 모델이 미조회 공유 문의에 섞이지 않는다');
    });
  });
});
