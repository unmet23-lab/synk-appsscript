'use strict';
/* 화면 확인 — 폴더 하나를 127.0.0.1에 띄우는 serve와, 쪽 안에서 돌며 가로 넘침 · 글 잘림 · 화면 밖 · 가림을 세는 probe. 화면흐름.cjs가 쓴다.
 * 넘침은 visualViewport 폭으로, 가림은 elementFromPoint로 본다(현장 카드 OPS-TST-03). */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8' };

async function serve(root) {
  const base = path.resolve(root), shared = (await import('../../play-common/me/build.mjs')).files(); // SYNK 앱들이 함께 부르는 /assets/me/
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (rel.startsWith('/assets/me/') && shared[path.basename(rel)]) { res.writeHead(200, { 'content-type': TYPES[path.extname(rel).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(shared[path.basename(rel)]); return; }
    const file = path.resolve(base, '.' + rel);
    if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
    fs.stat(file, (err, st) => {
      const target = !err && st.isDirectory() ? path.join(file, 'index.html') : file;
      fs.readFile(target, (e, buf) => {
        if (e) { res.writeHead(404).end(); return; }
        res.writeHead(200, { 'content-type': TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(buf);
      });
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// 쪽 안에서 도는 검사. 돌려주는 값은 걸림 목록과 참고 값이다.
function probe(opts = {}) {
  const vw = window.visualViewport ? window.visualViewport.width : innerWidth;
  const vh = window.visualViewport ? window.visualViewport.height : innerHeight;
  const out = { overflow: 0, clipped: [], offscreen: [], covered: [] };
  out.overflow = Math.max(0, Math.round(document.documentElement.scrollWidth - vw));
  const name = el => {
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '';
    return `${el.tagName.toLowerCase()}${id}${cls}`;
  };
  const visible = el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const scrollParent = el => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) return p;
    }
    return null;
  };
  // 글이 있는 요소를 잘라내는 조상(overflow: hidden). 축마다 따로 본다: 그 축으로 굴려 볼 수 있는 상자를 만나면 그 축은 더 보지 않는다.
  const cutBy = (el, box) => {
    let x = true, y = true;
    for (let p = el.parentElement; p && p !== document.body && (x || y); p = p.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(p);
      const b = p.getBoundingClientRect();
      if (x && /(hidden|clip)/.test(overflowX) && (box.left < b.left - 2 || box.right > b.right + 2)) return p;
      if (y && /(hidden|clip)/.test(overflowY) && (box.top < b.top - 4 || box.bottom > b.bottom + 4)) return p;
      if (/(auto|scroll)/.test(overflowX)) x = false;
      if (/(auto|scroll)/.test(overflowY)) y = false;
    }
    return null;
  };
  // 화면 낭독기 전용 글(.sr: 1px로 잘라 둔 것)은 일부러 잘라 둔 것이라 뺀다.
  const srOnly = el => Boolean(el.closest('.sr, .sr-only, .visually-hidden'));
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el) || srOnly(el)) continue;
    const cs = getComputedStyle(el);
    const ownText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (ownText && el.tagName !== 'TEXTAREA') {
      const clips = /(hidden|clip)/.test(cs.overflowX) || /(hidden|clip)/.test(cs.overflowY) || cs.textOverflow === 'ellipsis';
      if (clips && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.clipped.push(`${name(el)} 「${el.textContent.trim().slice(0, 30)}」`);
      // 한 줄로 둔 글이 제 상자보다 넓은지(white-space: nowrap 따위로 밖으로 새는 글)
      const range = document.createRange(); range.selectNodeContents(el);
      const tr = range.getBoundingClientRect(), br = el.getBoundingClientRect();
      if (tr.width > br.width + 2 && !scrollParent(el)) out.clipped.push(`${name(el)} 글이 상자보다 넓음 「${el.textContent.trim().slice(0, 30)}」`);
      const cut = cutBy(el, tr);
      if (cut) out.clipped.push(`${name(el)} 글이 ${name(cut)} 밖으로 잘림 「${el.textContent.trim().slice(0, 30)}」`);
    }
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && cs.position !== 'fixed' && !scrollParent(el)) out.offscreen.push(`${name(el)} ${Math.round(r.left)}~${Math.round(r.right)}`);
  }
  for (const el of document.querySelectorAll('button, a[href], input, textarea, select, [role="button"], [tabindex]')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > vw || y > vh) continue;
    const hit = document.elementFromPoint(x, y);
    // 띠 · 막대 · 모달처럼 설계대로 덮는 것(그 덮개가 이 요소를 품지 않을 때)은 뺀다.
    const cover = opts.ignoreCover && hit ? hit.closest(opts.ignoreCover) : null;
    if (cover && !cover.contains(el)) continue;
    // 스크롤 상자 안에서 굴려 내려 보이지 않는 요소는 가림이 아니다.
    const sp = scrollParent(el);
    if (sp) {
      const box = sp.getBoundingClientRect();
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    }
    if (hit && hit !== el && !el.contains(hit)) out.covered.push(`${name(el)} ← ${name(hit)}`);
  }
  return out;
}

module.exports = { serve, probe };
