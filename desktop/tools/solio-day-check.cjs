'use strict';
/* 솔리오의 하루(한 장씩 보기)를 실제 브라우저에서 끝까지 눌러 본다(2026-12-24). 화면과 가게 본체는 solio-day-preview.cjs가 세운 진짜이고, 가게와 손님, 금액은 모두 지어낸 것이다.
     node desktop/tools/solio-day-check.cjs <결과 폴더> [usual,first,quiet,busy] [1440,1180,960,390] [dark,light]. 1180은 낮은 창이다.
   911, 768, 640은 노트북이나 가장 작은 창에서 앱의 화면 크기를 125%나 150%로 키운 때다
   usual은 아침 인사부터 카드를 하나씩 끝내 저녁을 맞고 사무실까지 다녀온다. first는 가게를 처음 켠 날 받은 문의 하나로 답장을 만들어 보내고 되돌린다.
   quiet는 할 일이 없는 날이고, busy는 일이 많이 쌓인 날을 다른 방에 다녀오거나 넘기며 끝까지 간다.
   장면마다 가로 넘침, 잘린 글, 가려진 단추, 화면에 나오면 안 되는 글, 노란 단추의 수를 재고, 아침 인사의 큰 단추는 장면 사이에도 줄곧 지켜본다. 그림을 <결과 폴더>/후/<폭>/에, 잰 것을 capture-report.json에 남긴다. 걸린 것이 하나라도 있으면 끝 코드는 1이다.
   그림에는 화면 전체가 보이므로 결과 폴더는 .tmp나 git이 무시하는 자리에 둔다. playwright는 저장소 뿌리의 것을 쓴다(작업 사본이면 SYNK_ROOT로 공용 작업본을 가리킨다) */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { spawn } = require('node:child_process');
const main = process.env.SYNK_ROOT || path.resolve(__dirname, '../..');
const { 화면시험, 닫기 } = require(path.join(main, 'tools/lib/화면시험.cjs'));
const { chromium } = require(path.join(main, 'node_modules/playwright'));
const list = (v, all) => (v ? v.split(',').map(s => s.trim()).filter(Boolean) : all);
const out = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'solio-day-check'));
const PARTS = list(process.argv[3], ['usual', 'first', 'quiet', 'busy']), SIZES = list(process.argv[4], ['1440', '390']).map(Number), THEMES = list(process.argv[5], ['dark', 'light']);
const HEIGHT = { 1440: 900, 1180: 600, 960: 680, 390: 844, 911: 485, 768: 544, 640: 453 }, BASE = Number(process.env.SYNK_DAY_CHECK_PORT || 5531);
const rows = [], bad = [];

/* 폭마다 서버 하나. 같은 가게를 두 화면이 함께 누르지 않게 한다. 포트를 정해 두어 한 번 심은 가게를 다음에도 편다 */
function serve(port) {
  const child = spawn(process.execPath, [path.join(__dirname, 'solio-day-preview.cjs'), String(port)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let said = '';
  return new Promise((ok, no) => {
    const see = b => { said += b; if (said.includes('솔리오의 하루: http')) ok(child); };
    child.stdout.setEncoding('utf8').on('data', see);
    child.stderr.setEncoding('utf8').on('data', b => { said += b; process.stderr.write(b); });
    child.once('exit', code => no(Error(`미리 보기 서버가 서지 못했습니다(${code}): ${said.slice(-400)}`)));
  });
}

/* 지금 화면이 말하는 것 */
const read = () => {
  const q = s => document.querySelector(s), vis = b => !!b && !b.closest('[hidden],[inert]') && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden';
  const one = s => { const n = [...document.querySelectorAll(s)].find(vis); return n ? n.innerText.replace(/\s+/g, ' ').trim() : ''; };
  const host = q('[data-room="solio-oneclick"]'), tl = host?.querySelector('.tl');
  return {
    here: vis(host), deck: tl?.dataset.deck || '', look: tl?.dataset.look || '', head: one('.td-head'), title: one('.tl-detail .d-h') || one('.tl-detail .d-s b'), at: one('.dk-at'), big: one('.dk-bar .btn.big') || one('.d-consent .btn.go'),
    more: q('.dk-more')?.getAttribute('aria-expanded') || '', extra: [...document.querySelectorAll('.dk-bar .btn:not(.big)')].filter(vis).map(b => b.innerText.trim()), slip: one('.td-slip.on .td-did'), won: one('.td-slip.on .tl-nm'), add: one('.td-slip.on .td-add'),
    wait: [...document.querySelectorAll('.tl-detail:not(.ghost) [aria-busy="true"],.dk-bar [aria-busy="true"]')].some(vis), toast: one('.tl-toast'), foot: one('.tl-foot'), ran: window.__ran || '', badge: one('.places .place b'), office: one('.of-head'), room: one('dialog[open] .ag-detail-title'), week: one('.td-link[data-dk="week"]'), ask: tl?.querySelector('[data-ask]') ? [...document.querySelectorAll('[data-ask]')].filter(vis).map(b => b.dataset.ask) : [],
  };
};
/* 아침 인사의 큰 단추는 늘 방 아래쪽 제자리에 있고, 점검이 도는 동안 서는 상태줄에 덮이지 않는다. 장면 사이의 순간까지 그림마다 본다 */
const guard = () => {
  const off = (window.__off = new Set());
  const see = () => {
    // 느린 PC에서는 첫 눈길이 닿기 전에 점검이 끝나기도 한다. 섰던 상태줄의 글을 남겨 둔다
    if (!window.__ran) { const n = document.querySelector('.tl-foot'); if (n?.getClientRects().length) window.__ran = n.innerText.replace(/\s+/g, ' ').trim(); }
    const go = document.querySelector('.td-go'), td = go?.closest('.td'), a = go?.getBoundingClientRect();
    if (a?.height && getComputedStyle(go).visibility !== 'hidden') {
      const b = td.getBoundingClientRect(), f = document.querySelector('.tl-foot')?.getBoundingClientRect();
      if (a.top < b.top + b.height / 2 || a.bottom > b.bottom + 1) off.add(`큰 단추가 제자리를 벗어남: ${Math.round(a.top)}~${Math.round(a.bottom)} (방 ${Math.round(b.top)}~${Math.round(b.bottom)})`);
      if (f?.height && a.bottom > f.top + 1) off.add('상태줄이 큰 단추를 덮음');
    }
    requestAnimationFrame(see);
  };
  requestAnimationFrame(see);
};
/* 넘침, 잘림, 가려진 단추, 나오면 안 되는 글, 노란 단추의 수 */
const measure = () => {
  // 일정 방처럼 위에 뜬 창이 있으면 그 창을 잰다
  const seen = [...(window.__off || [])], root = document.querySelector('dialog[open]') || document.querySelector('#portal-entry .orb-stage'), W = document.documentElement.clientWidth, H = window.innerHeight;
  const vis = el => el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) && !el.closest('[hidden],[inert],[aria-hidden="true"],.vh,.sr');
  // 글의 폭만 잰다. 단추 위로 빛이 스치는 장식(::after)도 scrollWidth에 들어가서다
  const words = el => { const g = document.createRange(); g.selectNodeContents(el); return g.getBoundingClientRect().width; };
  if (document.documentElement.scrollWidth > W + 1) seen.push(`가로 넘침 ${document.documentElement.scrollWidth - W}px`);
  for (const el of root.querySelectorAll('p,span,b,h1,h2,h3,button,li,small,input,textarea')) {
    if (!vis(el) || el.closest('svg')) continue;
    const r = el.getBoundingClientRect(), css = getComputedStyle(el), own = [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim());
    if (!r.width || !r.height || r.bottom < 0 || r.top > H) continue;
    if (own && (r.right > W + 1 || r.left < -1)) seen.push(`밖으로 나감: ${el.tagName}.${el.className} ${Math.round(r.left)}~${Math.round(r.right)} 「${el.textContent.trim().slice(0, 24)}」`);
    if (own && el.tagName !== 'TEXTAREA' && css.textOverflow !== 'ellipsis' && /hidden|clip/.test(css.overflowX) && el.scrollWidth > el.clientWidth + 2 && words(el) > el.clientWidth + 1) seen.push(`글 잘림: ${el.tagName}.${el.className} 「${el.textContent.trim().slice(0, 24)}」`);
  }
  window.__off?.clear();
  // 방 위의 제목과 날짜, 보기 단추는 서로 겹치지 않는다
  const heads = [...root.querySelectorAll('.td-date,.td-seg,.td-l1,.td-l2,.td-sub,.td-far')].filter(vis).map(el => [el, el.getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
  heads.forEach(([a, x], i) => { for (const [b, y] of heads.slice(i + 1)) if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 6) seen.push(`겹침: ${a.className}와 ${b.className}`); });
  // 누를 단추의 한가운데가 다른 것에 덮이지 않았다
  for (const el of root.querySelectorAll('.td-go,.td-link,.dk-bar .btn,.dk-more,.dk-nav,.tl-toast button,.tl-foot button')) {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (!vis(el) || !r.height || x < 0 || y < 0 || x > W || y > H) continue;
    const hit = document.elementFromPoint(x, y), box = el.closest('.tl-detail,.td')?.getBoundingClientRect();
    if (hit && !el.contains(hit) && !(box && (y < box.top || y > box.bottom))) seen.push(`가려진 단추: 「${el.textContent.trim().slice(0, 16)}」 위에 ${hit.tagName}.${String(hit.className?.baseVal ?? hit.className).slice(0, 40)}`);
  }
  const bar = [...root.querySelectorAll('.dk-bar,.tk-bar')].find(vis)?.getBoundingClientRect();
  if (bar && bar.bottom > H + 1) seen.push(`단추 줄이 창 아래로 ${Math.round(bar.bottom - H)}px 나감`);
  const text = root.innerText;
  for (const w of ['undefined', 'null', 'NaN', '[object', '·', '—']) if (text.includes(w)) seen.push(`글에 ${w}: ${text.slice(Math.max(0, text.indexOf(w) - 24), text.indexOf(w) + 24).replace(/\s+/g, ' ')}`);
  const gold = [...root.querySelectorAll('button')].filter(b => vis(b) && getComputedStyle(b).backgroundColor === 'rgb(254, 208, 39)').map(b => b.textContent.trim());
  if (gold.length > 1) seen.push(`노란 단추 ${gold.length}개: ${gold.join(' / ')}`);
  return [...new Set(seen)];
};

async function walk(browser, port, width, theme) {
  const tag = `${width}${theme === 'light' ? ' 밝게' : ''}`, dir = path.join(out, '후', String(width)), base = `http://127.0.0.1:${port}`;
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width, height: HEIGHT[width] || 900 }, bypassCSP: true, colorScheme: theme, permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(30000);
  await ctx.addInitScript(guard);
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p), t0 = Date.now();
  let errs = [], no = 0, day = '';
  p.on('pageerror', e => errs.push(`페이지 오류: ${(e.stack || e.message).slice(0, 400)}`));
  p.on('console', m => { if (m.type() === 'error') errs.push(`콘솔 오류: ${m.text().slice(0, 300)}`); });
  p.on('request', r => { const u = r.url(); if (!u.startsWith(base) && !/^(data|blob):/.test(u)) errs.push(`바깥 요청: ${u.slice(0, 120)}`); });
  const st = () => p.evaluate(read);
  const until = async (f, why, ms = 40000) => { const end = Date.now() + ms; for (;;) { const s = await st(); if (f(s)) return s; if (Date.now() > end) throw Error(`${why}: 기다려도 오지 않았습니다 ${JSON.stringify(s)}`); await p.waitForTimeout(80); } };
  const calm = () => p.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming?.().endTime)).map(a => a.finished)), new Promise(ok => setTimeout(ok, 1800))]).then(() => 0));
  /* 장면 하나를 재고 찍는다. 이름에는 손님 이름 대신 차례를 쓴다 */
  async function look(name, rest = 0, still = true) {
    if (still) await calm();
    if (rest) await p.waitForTimeout(rest);
    const off = await p.evaluate(measure), file = `${day}-${String(++no).padStart(2, '0')}-${name}${theme === 'light' ? '-밝게' : ''}`;
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(dir, file + '.png'), Buffer.from(shot.data, 'base64'));
    const wide = off.filter(x => /넘침|나감|잘림/.test(x));
    rows.push({ 판: '후', 기기: String(width), 이름: file, 넘침: wide.length ? wide.join(' / ') : null, 오류: [...new Set(errs)] });
    for (const x of [...off, ...new Set(errs)]) bad.push(`${file} ${tag}: ${x}`);
    errs = [];
    console.log(`${tag} ${((Date.now() - t0) / 1000).toFixed(0)}초 ${file}${off.length ? '  걸림 ' + off.length : ''}`);
  }
  const start = async id => {
    day = id; no = 0;
    await p.goto(`${base}/${id === 'usual' ? '' : id}`, { waitUntil: 'load', timeout: 240000 });
    if (theme === 'light') await p.evaluate(() => { document.documentElement.dataset.theme = 'day'; });
  };
  const big = '.dk-bar .btn.big, .d-consent .btn.go', digits = s => Number(String(s).replace(/\D/g, '')) || 0;
  const goTo = name => p.evaluate(n => [...document.querySelectorAll('.places .place')].find(b => (b.getAttribute('aria-label') || b.innerText).trim().startsWith(n) && b.getClientRects().length)?.click(), name);
  /* 카드의 큰 단추. 막 나온 카드는 잠깐 받지 않고, 복사 바로 뒤에도 「보냈어요」를 잠깐 받지 않는다(solio-today-deck-view.mjs, solio-today-list-ctl.mjs) */
  const press = async () => { await p.waitForTimeout(900); await p.click(big); };
  const hello = async () => {
    await until(s => s.deck === 'hello', '아침 인사', 240000);
    await p.waitForFunction(() => document.querySelector('.td-go.ready'), null, { timeout: 60000 });
    await look('인사', 900);
    return st();
  };

  /* 약속의 준비와 결과는 카드에서 바로 답한다. 그 전에 일정 방에 한 번 다녀온다: 그 약속이 골라져 있고 그 단추가 눈에 보이며, 닫으면 보던 카드 그대로다 */
  const visit = async (s, n) => {
    if (s.more === 'false') await p.click('.dk-more');
    await p.locator('.dk-bar .btn:not(.big)', { hasText: /준비할 것 보기|일정 보기/ }).first().click();
    const r = await until(x => x.room, '일정 방');
    assert.ok(s.title.startsWith(r.room), `「${s.title}」 카드인데 방에는 「${r.room}」이 골라져 있습니다`);
    await look(`일정방${n}`, 400);
    const own = /(?:준비하기|자료 확인하기)$/.test(s.title) ? '.ag-step-btn' : '[data-ag-act="set-result"]';
    assert.ok(await p.evaluate(q => { const a = document.querySelector(`dialog[open] ${q}`)?.getBoundingClientRect(); return !!a && a.top >= 0 && a.bottom <= innerHeight; }, own), `「${s.title}」의 일정 방에서 누를 것이 보이지 않습니다`);
    await p.click('dialog[open] [data-fx-act="close"]');
    const back = await until(x => !x.room && x.deck === 'card', '방을 닫은 뒤');
    assert.equal(back.title, s.title, '일정 방에 다녀오니 카드가 바뀌었습니다');
  };
  const parts = {
    async usual() {
      await start('usual');
      // 아침 점검이 도는 동안에는 아래에 상태줄이 서고, 끝나면 걷힌다
      const run = await until(x => x.deck === 'hello' && x.ran, '점검이 도는 인사', 240000);
      assert.match(run.ran, /^점검 중/);
      if (run.foot) await look('점검중', 300, false);
      await until(x => !x.foot, '점검이 끝난 뒤', 60000);
      await hello();
      // 켜자마자 Enter만 눌러도 첫 카드가 나오고, 초점은 그 카드의 큰 단추에 있다
      await p.keyboard.press('Enter');
      let s = await until(x => x.deck === 'card', '첫 카드'), cards = 0, got = 0;
      assert.ok(await p.evaluate(sel => !!document.activeElement?.matches(sel), big), '첫 카드가 나왔는데 초점이 큰 단추에 없습니다');
      // 사무실과 머리의 숫자는 카드의 수와 같다. 다녀와도 보던 카드 그대로다
      const total = digits(s.at.split('/')[1]) || 1, first = s.title;   // 한 장뿐이면 번호가 서지 않는다
      await goTo('사무실');
      const o0 = await until(x => !x.here && x.office, '사무실');
      assert.deepEqual([digits(o0.office), digits(o0.badge)], [total, total], `카드는 ${total}장인데 사무실은 「${o0.office}」, 머리의 숫자는 ${o0.badge || '없음'}입니다`);
      await goTo('오늘');
      s = await until(x => x.here && x.deck === 'card', '다시 오늘');
      assert.equal(s.title, first, '사무실에 다녀오니 카드가 바뀌었습니다');
      for (let i = 0; i < 60; i++) {
        s = await until(x => ['card', 'night'].includes(x.deck), '다음 카드');
        if (s.deck === 'night') break;
        await calm();
        s = await st();
        await look(`카드${++cards}`);
        if (cards === 1) {
          assert.deepEqual([s.extra, s.more], [[], 'false'], '접어 둔 단추가 처음부터 보입니다');
          await p.click('.dk-more');
          const o = await st();
          assert.ok(o.more === 'true' && o.extra.length, '「더 하기」를 눌러도 나머지 단추가 펴지지 않습니다');
          await look('더하기');
          await p.click('.dk-more');
        }
        if (/(?:준비하기|자료 확인하기|결과 적기)$/.test(s.title)) await visit(s, cards);
        await press();
        const r = await until(x => x.deck !== 'card' || x.big !== s.big || x.title !== s.title || x.at !== s.at, `「${s.big}」를 누른 뒤`);
        if (r.deck !== 'cheer') continue;
        await p.waitForTimeout(1500);
        const c = await st();
        if (c.deck === 'cheer' && c.add) { got += digits(c.add); }
        await look(`끝낸순간${cards}`);
        await until(x => x.deck !== 'cheer', '끝낸 순간 뒤');
      }
      assert.equal(s.deck, 'night', '다 끝냈는데 저녁이 오지 않습니다');
      // 큰 단추만 눌러 왔으니 넘긴 것이 없다. 「확인했어요」가 넘긴 일로 세어지면 여기서 걸린다
      const said = await p.evaluate(() => document.querySelector('.tl .td')?.innerText || '');
      assert.ok(said && !/넘긴|넘겼/.test(said), `넘긴 일이 없는데 저녁이 「${said.replace(/\s+/g, ' ').slice(0, 80)}」라고 합니다`);
      assert.ok(got > 0, '받은 돈을 적은 카드가 있는데 금액이 올라가지 않았습니다');
      await look('저녁', 2600);
      await goTo('사무실');
      const o = await until(x => !x.here && x.office, '사무실');
      assert.doesNotMatch(o.office, /^오늘 하실 일/, `모두 끝냈는데 사무실은 「${o.office}」라고 합니다`);
      assert.equal(o.badge, '', `모두 끝냈는데 머리의 숫자가 ${o.badge}입니다`);
      await look('사무실', 2400);
      // 손님의 답을 기다리는 일은 이번 주에 있다. 누르면 목록이 펼쳐진다
      await goTo('오늘');
      s = await until(x => x.here && x.deck === 'night', '다시 오늘');
      if (s.week) { await p.click('.td-link[data-dk="week"]'); await until(x => x.look === 'list', '이번 주 목록'); await look('이번주'); }
    },
    async first() {
      // 첫 문의는 자판만으로도 끝까지 간다. 차례가 바뀔 때마다 초점이 다음에 할 자리로 가고, 그 자리가 카드의 머리나 아래 단추 뒤에 숨지 않는다
      const on = async (want, why) => {
        await calm();
        const [k, seen] = await p.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect(); return [a.dataset.af || a.dataset.ask || a.className || a.tagName, !!r.height && [r.top + 3, r.bottom - 3].every(y => a.contains(document.elementFromPoint(r.left + r.width / 2, y)))]; });
        assert.equal(k, want, `${why}: 초점이 엉뚱한 자리에 있습니다`);
        if (!seen) bad.push(`${day} ${tag}: ${why} 초점이 간 ${want} 자리가 가려졌습니다`);
      };
      await start('first');
      await hello();
      await p.keyboard.press('Enter');
      await until(s => s.deck === 'ask', '첫 문의 카드');
      await on('text', '카드를 연 뒤');
      await look('문의넣기', 500);
      await p.keyboard.type('안녕하세요! 이번 주 토요일 오후 3시에 레몬 케이크 2호 하나 될까요?');
      await p.keyboard.press('Control+Enter');
      await p.waitForSelector('[data-ask="make"]');
      await on('price', '글을 읽은 뒤');
      await look('읽은조건', 500);
      // 천 단위 쉼표 바로 뒤에서 지우면 커서가 쉼표를 넘어가 앞 숫자가 지워지고, 이어 적힌다
      await p.keyboard.type('48000');
      for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Backspace', 'Backspace']) await p.keyboard.press(k);
      assert.equal(await p.inputValue('[data-af="price"]'), '4,000');
      await p.keyboard.type('8');
      assert.equal(await p.inputValue('[data-af="price"]'), '48,000');
      await p.keyboard.press('Enter');
      await p.waitForSelector('[data-ask="copy"]');
      await on('copy', '답장을 만든 뒤');
      await look('답장과견적', 500);
      await p.keyboard.press('Enter');
      await p.waitForSelector('[data-ask="sent"]');
      await p.waitForTimeout(900);
      await on('sent', '답장을 복사한 뒤');
      await p.keyboard.press('Enter');
      await until(s => s.deck === 'cheer', '첫 답장을 보낸 순간');
      await look('끝낸순간', 500);
      // 처음 해낸 일이라 선반에 첫 물건이 놓인다. 다가가서 놓이고 그날이 적힐 때까지 기다려 찍는다
      await p.waitForSelector('.or-note.on');
      await look('첫물건');
      const s = await until(x => x.deck === 'card', '가게 정보 카드');
      assert.ok(s.toast, '보낸 뒤 되돌리기가 없습니다');
      await look('가게정보', 400);
      assert.ok((await st()).toast, '그림을 찍는 사이에 되돌리기 알림이 걷혔습니다. 이 PC에서 함께 도는 일을 줄이고 다시 돌립니다');
      await p.click('.tl-toast button');
      // 되돌린 카드가 돌아올 때까지 기다린다. 알림이 걷힌 것만 보고 넘기면, 늦게 돌아온 카드에서 다시 제자리로 온다
      await until(x => x.deck !== 'card' || x.title !== s.title, '되돌린 뒤');
      await look('되돌림', 900);
      // 자료가 없는 폴더를 고르면 까닭을 말하고, 일러 준 단추가 곧바로 보인다
      if ((await st()).deck === 'hello') { await p.click('.td-go'); await until(x => x.deck === 'ask', '첫 문의 카드'); }
      if ((await st()).deck === 'ask') await p.click('[data-ask="later"]');
      let f = await until(x => x.deck === 'card', '처음 할 일 카드');
      for (let i = 0; i < 6 && f.title !== '업무 폴더 고르기'; i++) { await p.waitForTimeout(700); await p.click('.dk-nav[data-dk="next"]'); f = await until(x => x.at !== f.at, '다음 카드'); }
      await press();
      await p.waitForFunction(() => /새 폴더 만들기/.test(document.querySelector('.tl-detail:not(.ghost) .d-note.fail')?.textContent || ''), null, { timeout: 15000 });
      f = await st();
      assert.ok(f.more === 'true' && f.extra.includes('새 폴더 만들기'), `일러 준 단추가 보이지 않습니다: ${f.extra.join(', ')}`);
      await look('빈폴더', 400);
    },
    async quiet() {
      await start('quiet');
      const s = await until(x => ['day', 'night'].includes(x.deck), '할 일이 없는 낮', 240000);
      assert.equal(s.deck, 'day');
      await look('한낮', 2400);
      await goTo('사무실');
      const o = await until(x => !x.here && x.office, '사무실');
      assert.doesNotMatch(o.office, /^오늘 하실 일/);
    },
    async busy() {
      await start('busy');
      await hello();
      await p.click('.td-go');
      const seen = new Set();
      let n = 0, s;
      for (let i = 0; i < 90; i++) {
        s = await until(x => ['card', 'night', 'day'].includes(x.deck), '다음 카드');
        if (s.deck !== 'card') break;
        await calm();
        s = await st();
        const key = `${s.title}|${s.big}`, again = seen.has(key);
        if (!again) { seen.add(key); await look(`카드${++n}`); }
        if (!again) {
          await press();
          // 본체가 답을 짓는 동안은 기다린다(바쁜 PC에서는 20초를 넘기도 한다). 일이 없는데 6초 동안 그대로면 그 자리에 머무는 단추다
          const moved = x => !x.here || x.deck !== 'card' || x.big !== s.big || x.title !== s.title || x.at !== s.at;
          let rest = Date.now();
          const now = await until(x => { if (x.wait) rest = Date.now(); return moved(x) || Date.now() - rest > 6000; }, '누른 뒤', 120000), r = moved(now) ? now : null;
          if (r && !r.here) {
            // 다른 방을 여는 단추다. 다녀오면 그 카드가 그대로 있다
            await p.waitForTimeout(600);
            await goTo('오늘');
            const back = await until(x => x.here && x.deck, '다시 오늘');
            if (back.deck === 'card') assert.equal(back.title, s.title, '다른 방에 다녀오니 카드가 바뀌었습니다');
            continue;
          }
          if (r?.deck === 'cheer') { await until(x => x.deck !== 'cheer', '끝낸 순간 뒤'); continue; }
          if (r) continue;
        }
        // 이미 눌러 본 카드다. 「더 하기」의 넘기기로 다음 카드로 간다
        if ((await st()).more === 'false') await p.click('.dk-more');
        await p.waitForTimeout(700);
        const o = await st(), skip = o.extra.find(t => /넘기기|이대로 두기/.test(t));
        assert.ok(skip, `「${s.title}」 카드에 넘기는 단추가 없습니다: ${o.extra.join(', ')}`);
        await p.locator('.dk-bar .btn:not(.big)', { hasText: skip }).first().click();
        await until(x => x.deck !== 'card' || x.title !== s.title || x.at !== s.at, '넘긴 뒤');
        if ((await st()).deck === 'cheer') await until(x => x.deck !== 'cheer', '끝낸 순간 뒤');
      }
      assert.notEqual(s.deck, 'card', '카드가 끝나지 않습니다');
      await look('끝', 2400);
    },
  };
  try {
    for (const id of PARTS) {
      // 되돌리기 알림은 몇 초면 걷힌다. 이 PC가 바빠 그림을 찍는 사이에 걷혔으면 그날만 한 번 더 걷는다
      for (let left = 1; ; left--) {
        try { await parts[id](); } catch (e) {
          if (left && /tl-toast|되돌리기 알림이 걷혔/.test(e.message)) { console.log(`${tag} ${id}: 되돌리기 알림이 먼저 걷혀 한 번 더 걷습니다`); continue; }
          bad.push(`${id} ${tag}: ${e.message.split('\n')[0]}`); await look('막힘').catch(() => null);
        }
        break;
      }
    }
  } finally { await ctx.close().catch(() => null); }
}

화면시험({ 분: 18 }, async () => {
  for (const id of PARTS) assert.ok(['usual', 'first', 'quiet', 'busy'].includes(id), `모르는 날입니다: ${id}`);
  fs.mkdirSync(out, { recursive: true });
  const servers = [], browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb'] });
  try {
    await Promise.all(SIZES.map(async (w, i) => {
      servers.push(await serve(BASE + i));
      for (const t of THEMES) await walk(browser, BASE + i, w, t);
    }));
  } finally {
    fs.writeFileSync(path.join(out, 'capture-report.json'), JSON.stringify({ 장들: rows }, null, 1));
    for (const c of servers) { c.removeAllListeners('exit'); c.kill(); }
    await 닫기(browser);
  }
  console.log(`\n장면 ${rows.length}개, 걸린 것 ${bad.length}개`);
  for (const x of new Set(bad)) console.log('  ' + x);
  if (bad.length) process.exitCode = 1;
});
