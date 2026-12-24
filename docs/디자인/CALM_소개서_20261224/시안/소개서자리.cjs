'use strict';
// node 소개서자리.cjs <안>  → _자리.json (소개서묶기.py가 부르고, 읽은 다음 지운다)
// 소개서를 파일 하나로 묶기 전에, 그림마다 실제로 보이는 자리와 글꼴 굵기마다 쓰인 글자를 잰다. 
const path = require('path');
const fs = require('fs');
let R = __dirname; while (!fs.existsSync(path.join(R, 'node_modules/playwright')) && path.dirname(R) !== R) R = path.dirname(R);
if (!fs.existsSync(path.join(R, 'node_modules/playwright'))) R = 'C:/Users/q1212/Documents/SYNK-appsscript';
const { chromium } = require(path.join(R, 'node_modules/playwright'));
const 안 = process.argv[2] || '소개서';

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    await p.goto('file:///' + path.join(__dirname, 안 + '.html').replace(/\\/g, '/'));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const 그림 = [...document.querySelectorAll('img')].map((e) => {
        const q = e.getBoundingClientRect(), st = getComputedStyle(e); let C = { x: q.x, y: q.y, w: q.width, h: q.height };
        if (st.objectFit === 'cover') {
          const k = Math.max(q.width / e.naturalWidth, q.height / e.naturalHeight), w = e.naturalWidth * k, h = e.naturalHeight * k;
          const [px, py] = st.objectPosition.split(' ').map((v) => parseFloat(v) / 100); C = { x: q.x + (q.width - w) * px, y: q.y + (q.height - h) * py, w, h };
        }
        let V = { l: Math.max(q.left, C.x), t: Math.max(q.top, C.y), r: Math.min(q.right, C.x + C.w), b: Math.min(q.bottom, C.y + C.h) };
        const 자름 = (t) => { V = { l: Math.max(V.l, t.l), t: Math.max(V.t, t.t), r: Math.min(V.r, t.r), b: Math.min(V.b, t.b) }; };
        const cp = /inset\(([^)]*)\)/.exec(st.clipPath);
        if (cp) { const v = cp[1].split(/\s+/).map((s) => (s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s))); const [t, rr = t, bb = t, l = rr] = v; const 폭 = (n, s, i) => (/%/.test(cp[1].split(/\s+/)[i] || '') ? n * s : n); 자름({ l: q.left + 폭(l, q.width, 3), t: q.top + 폭(t, q.height, 0), r: q.right - 폭(rr, q.width, 1), b: q.bottom - 폭(bb, q.height, 2) }); }
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflow !== 'visible') { const z = a.getBoundingClientRect(); 자름({ l: z.left, t: z.top, r: z.right, b: z.bottom }); }
        const o = e.offsetParent.getBoundingClientRect();
        return { src: decodeURIComponent(e.getAttribute('src')), alt: e.alt, C, V, 바탕: [o.left, o.top], nw: e.naturalWidth, nh: e.naturalHeight, z: st.zIndex };
      });
      const 글 = {}; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const n = w.currentNode, e = n.parentElement; if (/STYLE|SCRIPT/.test(e.tagName) || !n.data.trim()) continue; const k = getComputedStyle(e).fontWeight; 글[k] = 글[k] || ''; for (const c of n.data) if (!글[k].includes(c)) 글[k] += c; }
      return { 쪽: document.querySelectorAll('.sl').length, 그림, 글 };
    });
    fs.writeFileSync(path.join(__dirname, '_자리.json'), JSON.stringify(r));
    console.log(안, r.쪽 + '쪽', '그림', r.그림.length, '굵기', Object.entries(r.글).map(([k, v]) => `${k}:${v.length}자`).join(' '));
  } finally { await b.close(); }
})();
