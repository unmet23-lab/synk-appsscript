// 시안을 실제로 눌러 본다. node try.cjs <이름> <너비x높이> <할 일…>
//   할 일: room:walnut wear:bakery use quit undo open near:노야 far shot:<이름> wait:<ms> today
const R = 'C:/Users/q1212/Documents/SYNK-appsscript', S = 'D:/SYNK_tmp/solio-roomset-20261224';
const { chromium } = require(R + '/node_modules/playwright'), fs = require('fs');
const { 화면시험, 닫기 } = require(R + '/tools/lib/화면시험.cjs');
const [, , name, size, ...todo] = process.argv, [W, H] = size.split('x').map(Number);
화면시험({ 초: 90 }, async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const c = await b.newContext({ viewport: { width: W, height: H }, colorScheme: 'light', deviceScaleFactor: 2 }), p = await c.newPage(), err = [], bad = [];
    p.on('pageerror', e => err.push(e.message.slice(0, 160))); p.on('console', m => m.type() === 'error' && err.push('콘솔 ' + m.text().slice(0, 160)));
    p.on('response', r => r.status() >= 400 && bad.push(r.status() + ' ' + r.url().slice(-70)));
    await p.goto('http://127.0.0.1:5871/', { waitUntil: 'load', timeout: 40000 });
    await p.waitForSelector('.dr-band', { timeout: 30000 });
    await p.waitForFunction(() => /7가지/.test(document.querySelector('.room-more')?.innerText || ''), null, { timeout: 25000 }).catch(() => {});
    await p.waitForTimeout(900);
    for (const t of todo) {
      const [k, v] = t.split(':');
      const at = async s => { const x = p.locator(s).first(), q = await x.boundingBox(); if (!q) throw Error('자리가 없음 ' + s); await p.mouse.click(q.x + q.width / 2, q.y + q.height / 2); };
      if (k === 'room' || k === 'wear') await at(`.dr-group:nth-of-type(${k === 'room' ? 1 : 2}) .dr-pick[data-id="${v}"]`);
      else if (k === 'use') await at('.dr-use'); else if (k === 'quit') await at('.dr-quit'); else if (k === 'undo') await at('.dr-undo'); else if (k === 'open') { if (!await p.locator('.dr-open-btn').count()) { await at('.room-more button[aria-label^="모루"]:visible'); await p.waitForTimeout(900); } await at('.dr-open-btn'); }
      else if (k === 'key') await p.keyboard.press(v);
      else if (k === 'near') await at(`.room-more button[aria-label^="${v}"]:visible`);
      else if (k === 'today') await p.evaluate(() => [...document.querySelectorAll('.places .place')].find(b => (b.getAttribute('aria-label') || b.innerText).trim().startsWith('오늘') && b.getClientRects().length).click());
      else if (k === 'wait') { await p.waitForTimeout(+v); continue; }
      else if (k === 'shot') { fs.mkdirSync(S + '/shots', { recursive: true }); await p.screenshot({ path: `${S}/shots/${name}_${v}.png` }); continue; }
      else if (k === 'say') { console.log(v, await p.evaluate(() => { const o = document.querySelector('.room-more .of'), w = o.querySelector('.or-world'), q = e => { const r = e?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height].map(Math.round).join(','); }; return JSON.stringify({ now: window.__dress.now, open: o.classList.contains('dr-open'), on: w.classList.contains('dr-on'), layers: ['room', 'shade', 'who'].map(k => w.querySelector('.dr-' + k)?.childElementCount), focus: document.activeElement?.className + ' ' + (document.activeElement?.innerText || '').slice(0, 12), stage: q(o.querySelector('.or-stage')), band: q(o.querySelector('.dr-band')), over: document.documentElement.scrollWidth - innerWidth, checked: [...o.querySelectorAll('[role=radio][aria-checked=true].dr-pick')].map(b => b.innerText), video: [...w.querySelectorAll('.or-who video')].filter(v => getComputedStyle(v).visibility !== 'hidden' && !v.paused).length, toast: o.querySelector('.dr-toast')?.innerText }); })); continue; }
      await p.waitForTimeout(750);
    }
    console.log(name, size, '오류', err.length, [...new Set(err)].slice(0, 3).join(' / '), '못 받음', bad.length, bad.slice(0, 3).join(' '));
  } finally { await 닫기(b); }
});
