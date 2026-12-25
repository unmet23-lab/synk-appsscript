// synk.im v13 공용 동작: 휴대폰 메뉴, 6단계 투어 단추, 주소 복사.
(() => {
  const lang = (document.documentElement.lang || '').toLowerCase(), en = lang.startsWith('en');
  const words = lang.startsWith('mn') ? { open: 'Цэс', close: 'Хаах', copied: 'Хууллаа', manual: 'Гараар хуулна уу: ' } : en ? { open: 'Menu', close: 'Close', copied: 'Copied', manual: 'Copy this: ' } : { open: '메뉴', close: '닫기', copied: '복사했습니다', manual: '직접 복사: ' };

  // 휴대폰 메뉴: 단추로 열고 닫고, ESC와 링크 누름, 넓은 화면으로 바뀌면 닫는다
  const top = document.querySelector('.top');
  const btn = top && top.querySelector('.menu');
  const nav = top && top.querySelector('nav');
  if (btn && nav) {
    let openedAt = 0;
    const set = (open, focusBack) => {
      if (open) openedAt = Date.now();
      top.classList.toggle('open', open);
      document.documentElement.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? words.close : words.open;
      if (open) { const first = nav.querySelector('a'); if (first) first.focus({ preventScroll: true }); }
      else if (focusBack) btn.focus({ preventScroll: true });
    };
    // 두 번 빠르게 누른 손님의 둘째 누름이 막 연 메뉴를 닫지 않게 한다
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') === 'true';
      if (!(open && Date.now() - openedAt < 600)) set(!open);
    });
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', (e) => {
      if (btn.getAttribute('aria-expanded') !== 'true') return;
      if (e.key === 'Escape') { set(false, true); return; }
      if (e.key === 'Tab') {
        const focusables = [btn, ...nav.querySelectorAll('a[href], button:not([disabled])')].filter((el) => el.offsetParent !== null || getComputedStyle(el).visibility === 'visible');
        if (focusables.length < 2) return;
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    const wide = matchMedia('(min-width: 861px)');
    const onWide = () => { if (wide.matches && btn.getAttribute('aria-expanded') === 'true') set(false); };
    if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide);
    addEventListener('resize', onWide, { passive: true });
  }

  // 6단계 투어: [data-tour] 안의 role=tab 단추가 같은 번호의 tabpanel을 연다(화살표, Home, End 지원)
  document.querySelectorAll('[data-tour]').forEach((tour) => {
    const tabs = [...tour.querySelectorAll('[role=tab]')];
    const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));
    if (!tabs.length || panels.some((p) => !p)) return;
    const pick = (i, focus) => {
      tabs.forEach((t, k) => {
        const on = k === i;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        panels[k].hidden = !on;
      });
      if (focus) tabs[i].focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => pick(i));
      t.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(e.key === 'Home' ? 0 : tabs.length - 1, true); return; }
        if (step) { e.preventDefault(); pick((i + step + tabs.length) % tabs.length, true); }
      });
    });
    const start = Math.max(0, tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
    pick(start);
  });

  // 스테이지 레일: [data-stage] 안의 [data-stage-btn]이 배경 사진, 팀 로고, 한 줄 설명과 aria-pressed를 바꾼다(누름, 좌우 화살표)
  document.querySelectorAll('[data-stage]').forEach((stage) => {
    const btns = [...stage.querySelectorAll('[data-stage-btn]')];
    const img = stage.querySelector('.stage-img'), mark = stage.querySelector('[data-stage-logo]'), note = stage.querySelector('[data-stage-note]');
    const pick = (i, focus) => {
      const d = btns[i].dataset;
      btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      if (img && d.img) { img.src = d.img; img.alt = d.alt || ''; img.className = 'stage-img' + (d.fit ? ' ' + d.fit : ''); }
      if (mark) { let m = mark.querySelector('img'); if (d.logo) { if (!m) { mark.textContent = ''; m = document.createElement('img'); mark.append(m); } m.src = d.logo; m.alt = d.logoAlt || ''; } else if (d.logoAlt) mark.textContent = d.logoAlt; }
      if (note && d.note) note.textContent = d.note;
      if (focus) btns[i].focus();
    };
    btns.forEach((b, i) => {
      b.addEventListener('click', () => pick(i));
      b.addEventListener('keydown', (e) => { const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (step) { e.preventDefault(); pick((i + step + btns.length) % btns.length, true); } });
    });
  });

  // 주소 복사: <button data-copy="hello@synk.im">
  document.querySelectorAll('button[data-copy]').forEach((b) => {
    const idle = b.textContent;
    let timer = 0;
    b.addEventListener('click', async () => {
      const text = b.dataset.copy;
      let ok = false;
      try { await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 1200))]); ok = true; } catch {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.append(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch { /* 직접 복사 안내로 넘어간다 */ }
        ta.remove();
      }
      b.textContent = ok ? words.copied : words.manual + text;
      clearTimeout(timer);
      timer = setTimeout(() => { b.textContent = idle; }, ok ? 2200 : 3200);
    });
  });
})();

// 정적 페이지 탐색 준비: 허용된 내부 링크 의도와 유휴 시간에 HTML, 전용 CSS만 저우선 캐시 준비
(() => {
  try {
    if (!/^https?:$/.test(location.protocol) || typeof fetch !== 'function') return;
    const KO_ONLY = new Set(['/shift/solio/', '/shift/motif/', '/shift/shortform/']), ALLOW = new Set(KO_ONLY);
    ['', 'entertainment/', 'shift/', 'founder/', 'korean/', 'ai/', 'studio/', 'study-abroad/', 'job/', 'community/', 'guides/',
      'entertainment/artist/', 'entertainment/contents/', 'entertainment/life/', 'entertainment/marketing/',
      'guides/ai-video-ad-cost/', 'guides/company-ai-training/', 'guides/solo-ai-automation/',
      'guides/topik-4-study-roadmap/', 'guides/korea-study-cost-checklist/'
    ].forEach((s) => { ALLOW.add('/' + s); ALLOW.add('/en/' + s); });

    const here = location.pathname;
    if (!ALLOW.has(here)) return;
    const isEn = here.startsWith('/en/'), twin = isEn ? here.slice(3) || '/' : '/en' + here;
    const MAX_TOTAL = 12, MAX_ACTIVE = 2, HOVER_MS = 75;
    const started = new Set(), seenCss = new Set(), inflight = new Map(), queue = [];
    let sent = 0, hoverEl = null, hoverTimer = 0, idleId = 0, navTimer = 0, paused = false;

    document.querySelectorAll('link[rel="stylesheet"][href]').forEach((l) => {
      try { const u = new URL(l.getAttribute('href'), location.href); if (u.origin === location.origin) seenCss.add(u.pathname + u.search); } catch {}
    });
    const canRun = () => {
      if (paused || document.hidden || document.visibilityState === 'hidden' || navigator.onLine === false) return false;
      const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      return !(c && (c.saveData || /^(slow-2g|2g|3g)$/i.test(c.effectiveType || '')));
    };
    const okCss = (h) => /^\/shift\/solio\/consult\.css(?:\?v=[a-z0-9._-]+)?$/i.test(h) || /^\/assets\/v13\/[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.css(?:\?v=[a-z0-9._-]+)?$/i.test(h);
    const pickPath = (a) => {
      if (!a || a.tagName !== 'A' || a.hasAttribute('download') || a.hasAttribute('target') || (a.target && a.target !== '_self')) return '';
      const raw = (a.getAttribute('href') || '').trim();
      if (!raw || raw.includes('?') || raw.includes('#')) return '';
      try { const u = new URL(raw, location.href); return u.origin === location.origin && !u.search && !u.hash && u.pathname !== here && ALLOW.has(u.pathname) ? u.pathname : ''; }
      catch { return ''; }
    };
    const isLang = (a, p) => p === twin || (isEn ? !p.startsWith('/en/') && !KO_ONLY.has(p) : p.startsWith('/en/')) || a.hasAttribute('hreflang') || a.hasAttribute('lang') || /\blang\b/i.test(a.className);
    const lowGet = (url, ctrl) => fetch(url, Object.assign({ credentials: 'same-origin', mode: 'same-origin', redirect: 'error', priority: 'low' }, ctrl ? { signal: ctrl.signal } : null));

    const runTask = async (path) => {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch {} }, 8000) : 0;
      let done = false;
      inflight.set(path, ctrl);
      try {
        const res = await lowGet(path, ctrl), ct = (res.headers && res.headers.get('content-type')) || '';
        if (!res.ok || res.redirected || (ct && !/text\/html/i.test(ct))) return;
        const html = await res.text(), end = html.search(/<\/head\s*>/i);
        if (end < 0) return;
        const head = html.slice(0, end).replace(/<!--[\s\S]*?-->/g, ''), re = /<link\s+rel="stylesheet"\s+href="([^"'\s<>]+)"\s*\/?>/gi, cssList = [];
        for (let m; cssList.length < 5 && (m = re.exec(head)); ) if (okCss(m[1]) && !seenCss.has(m[1]) && !cssList.includes(m[1])) cssList.push(m[1]);
        for (const css of cssList) {
          if (seenCss.has(css)) continue;
          if (!canRun()) return;
          seenCss.add(css);
          let cssOk = false;
          try {
            const r2 = await lowGet(css, ctrl), c2 = (r2.headers && r2.headers.get('content-type')) || '';
            if (r2.ok && !r2.redirected && (!c2 || /text\/css/i.test(c2))) { await r2.text(); cssOk = true; }
          } finally { if (!cssOk) seenCss.delete(css); }
          if (!cssOk) return;
        }
        done = true;
      } catch {} finally { if (timer) clearTimeout(timer); inflight.delete(path); if (!done) started.delete(path); pump(); }
    };
    const pump = () => {
      if (!canRun()) return;
      while (inflight.size < MAX_ACTIVE && queue.length && sent < MAX_TOTAL) { const next = queue.shift(); if (!started.has(next)) { started.add(next); sent++; runTask(next); } }
    };
    const enqueue = (path, urgent) => {
      if (!path || started.has(path) || sent >= MAX_TOTAL || !canRun()) return;
      const i = queue.indexOf(path);
      if (i >= 0) { if (urgent && i > 0) { queue.splice(i, 1); queue.unshift(path); } }
      else if (urgent) queue.unshift(path);
      else if (sent + queue.length < MAX_TOTAL) queue.push(path);
      pump();
    };
    const clearHover = () => { clearTimeout(hoverTimer); hoverTimer = 0; hoverEl = null; };
    const clearPending = (keep) => {
      clearHover();
      if (idleId) { (typeof cancelIdleCallback === 'function' ? cancelIdleCallback : clearTimeout)(idleId); idleId = 0; }
      queue.length = 0;
      inflight.forEach((ctrl, p) => { if (p !== keep && ctrl) try { ctrl.abort(); } catch {} });
    };

    const findA = (e) => (e.target && e.target.closest ? e.target.closest('a[href]') : null);
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const a = findA(e);
      if (!a) { if (hoverEl) clearHover(); return; }
      if (a === hoverEl || (e.relatedTarget && a.contains(e.relatedTarget))) return;
      clearHover(); hoverEl = a;
      const p = pickPath(a);
      if (p) hoverTimer = setTimeout(() => { hoverTimer = 0; if (hoverEl === a) enqueue(p, true); }, HOVER_MS);
    }, { passive: true });
    document.addEventListener('pointerout', (e) => { if (hoverEl && findA(e) === hoverEl && !(e.relatedTarget && hoverEl.contains(e.relatedTarget))) clearHover(); }, { passive: true });
    document.addEventListener('focusin', (e) => { const a = findA(e); if (a && !(e.relatedTarget && a.contains(e.relatedTarget))) enqueue(pickPath(a), true); }, { passive: true });
    document.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') enqueue(pickPath(findA(e)), true); }, { passive: true });
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = findA(e), raw = a && !a.hasAttribute('download') && !a.hasAttribute('target') && (!a.target || a.target === '_self') ? (a.getAttribute('href') || '').trim() : '';
      if (!raw || raw[0] === '#') return;
      try {
        const u = new URL(raw, location.href);
        if (!/^https?:$/.test(u.protocol) || (u.origin === location.origin && u.pathname === here && u.search === location.search && u.hash)) return;
        paused = true; clearPending(u.origin === location.origin ? u.pathname : '');
        clearTimeout(navTimer); navTimer = setTimeout(() => { paused = false; }, 1500);
      } catch {}
    }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearPending(''); }, { passive: true });
    addEventListener('pageshow', () => { paused = false; }, { passive: true });

    const collect = (els, max, out) => {
      const add = (a) => { if (out.length >= max) return false; const p = pickPath(a); return p && !isLang(a, p) && !out.includes(p) ? (out.push(p), true) : false; };
      els.forEach((el) => { if (out.length < max) { if (el.tagName === 'A') add(el); else for (const a of el.querySelectorAll('a[href]')) if (add(a)) break; } });
      if (out.length < max) els.forEach((el) => { if (el.tagName !== 'A') el.querySelectorAll('a[href]').forEach(add); });
    };
    const runIdle = () => {
      idleId = 0; if (!canRun()) return;
      const gnb = [...document.querySelectorAll('#gnb > a[href]')], picks = [];
      if (here === '/' || here === '/en/') { collect([...document.querySelectorAll('.service')], 3, picks); collect(gnb, picks.length + 3, picks); }
      else {
        const subs = [...document.querySelectorAll('.dv-subnav')];
        if (subs.length) {
          for (const s of subs) { if (picks.length >= 3) break; collect([...s.querySelectorAll('a[href]')], picks.length + 1, picks); }
          collect(gnb, picks.length + 2, picks);
        } else collect(gnb, 3, picks);
      }
      picks.slice(0, 6).forEach((p) => enqueue(p, false));
    };
    const scheduleIdle = () => { idleId = (typeof requestIdleCallback === 'function' ? (fn) => requestIdleCallback(fn, { timeout: 1200 }) : (fn) => setTimeout(fn, 250))(runIdle); };
    if (document.readyState === 'complete') scheduleIdle(); else addEventListener('load', scheduleIdle, { once: true, passive: true });
  } catch {}
})();
