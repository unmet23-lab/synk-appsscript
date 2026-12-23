(function () {
  'use strict';
  const KINDS = { solio: 1, artist: 1, gift: 1, hotel: 1 };
  let mountedKind = '', mountedRoot = null, inGesture = false;
  ['click', 'keydown'].forEach((ev) => document.addEventListener(ev, (e) => {
    if (ev !== 'keydown' || e.key === 'Enter' || e.key === ' ') { inGesture = true; setTimeout(() => { inGesture = false; }, 0); }
  }, true));
  const isEn = () => ((document.documentElement && document.documentElement.lang) || '').toLowerCase().startsWith('en');
  const motion = () => (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  function el(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== '' && text != null) node.textContent = String(text);
    return node;
  }
  function btn(label, onClick, className = 'sf-btn') {
    const node = Object.assign(el('button', className || 'sf-btn', label), { type: 'button' });
    if (typeof onClick === 'function') node.addEventListener('click', onClick);
    return node;
  }
  function copy(text, parent) {
    const val = String(text == null ? '' : text), en = isEn();
    let box = parent && parent.nodeType === 1 ? parent : mountedRoot;
    if (box && /^(BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(box.tagName)) box = box.parentElement || mountedRoot;
    let status = box ? Array.from(box.children).find((c) => c.hasAttribute('data-sf-copy')) : null;
    if (!status && box) {
      status = box.appendChild(el('div', 'sf-note'));
      [['data-sf-copy', '1'], ['role', 'status'], ['aria-live', 'polite']].forEach(([k, v]) => status.setAttribute(k, v));
    }
    const active = inGesture || !!(navigator.userActivation && navigator.userActivation.isActive);
    const fallback = () => {
      if (!status) return false;
      status.textContent = '';
      status.appendChild(el('p', 'sf-note', en ? 'Select and copy the text below.' : '아래 문구를 선택해 복사해 주세요.'));
      const ta = status.appendChild(Object.assign(el('textarea', 'sf-result'), { readOnly: true, rows: val.includes('\n') ? 3 : 2, value: val }));
      ta.setAttribute('aria-label', en ? 'Copyable text' : '복사할 문구');
      ta.addEventListener('click', () => ta.select());
      if (active) { ta.focus(); ta.select(); }
      return false;
    };
    if (!active || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return Promise.resolve(fallback());
    return navigator.clipboard.writeText(val).then(() => { if (status) status.textContent = en ? 'Copied.' : '복사되었습니다.'; return true; }, fallback);
  }
  function jumpLink(cls, txt, id, dest) {
    const a = Object.assign(el('a', cls, txt), { href: '#' + id });
    a.addEventListener('click', (e) => {
      if (!dest || !dest.isConnected) return;
      e.preventDefault();
      if (!dest.hasAttribute('tabindex')) dest.setAttribute('tabindex', '-1');
      try { dest.focus({ preventScroll: true }); } catch (_) {}
      if (dest.scrollIntoView) dest.scrollIntoView({ behavior: motion(), block: 'start' });
      if (window.history && history.replaceState) history.replaceState(null, '', '#' + id);
    });
    return a;
  }
  // 칸이 놓인 자리의 바탕이 어두우면 같은 결로 보이도록 표시만 단다.
  function toneOf(node) {
    try {
      for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
        const m = (getComputedStyle(n).backgroundColor || '').match(/[\d.]+/g);
        if (m && m.length >= 3 && (m.length < 4 || Number(m[3]) > 0.5)) {
          return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 < 0.4 ? 'dark' : 'light';
        }
      }
    } catch (_) {}
    return 'light';
  }
  const makeFeedback = (base) => (kind) => {
    try {
      const n = typeof window.synkReflection === 'function' ? window.synkReflection(kind || base) : null;
      if (n && (n.nodeType === 1 || n.nodeType === 11)) return n;
    } catch (_) {}
    return Object.assign(el('div'), { hidden: true });
  };
  function setupSolioLink(root, en) {
    if (document.querySelector('a[href="#sf-solio"]')) return;
    const list = Array.from(document.querySelectorAll('a[href^="/shift/ai-one-task"]')).filter((a) => {
      for (let c = a; c && c !== document.body; c = c.parentElement) {
        if (/^(DETAILS|DL|DD)$/.test(c.tagName) || /faq/i.test((c.id || '') + ' ' + (c.getAttribute('class') || ''))) return false;
      }
      const p = a.parentElement;
      if (!p || !/^(P|LI|BLOCKQUOTE)$/.test(p.tagName)) return true;
      let rest = p.textContent || '';
      p.querySelectorAll('a').forEach((x) => { rest = rest.replace(x.textContent || '', ''); });
      return rest.trim().length <= 8;
    });
    const rep = list.find((a) => /btn|button|cta/i.test(a.getAttribute('class') || '')) || list[0];
    if (!rep) return;
    rep.before(jumpLink(rep.getAttribute('class') || 'sf-link', en ? 'Try order response' : '주문 응대 체험', 'sf-solio', root), ' ');
    rep.textContent = en ? 'AI request practice (Korean)' : 'AI 요청문 연습';
  }
  function mount(kind) {
    const en = isEn(), baseFeedback = makeFeedback(kind); let topReview = null, feedback = baseFeedback; const prepareTopReview = () => { if (kind !== 'solio' && kind !== 'hotel') return; try { const raw = localStorage.getItem('synk_ref_1_' + kind), rec = raw ? JSON.parse(raw) : null; if (!rec || typeof rec !== 'object' || Array.isArray(rec) || (rec.m !== 'A' && rec.m !== 'B' && rec.m !== 'N') || typeof rec.d !== 'number' || !Number.isFinite(rec.d)) return; const age = Date.now() - rec.d; if (age < 7 * 86400000 || age >= 30 * 86400000) return; const node = baseFeedback(kind); if (node && !node.hidden && (node.nodeType !== 11 || node.childNodes.length > 0)) { topReview = node; feedback = () => Object.assign(el('div'), { hidden: true }); } } catch (_) {} }, api = (root) => ({ root, en, btn, el, copy, feedback });
    try {
      if (!KINDS[kind]) return api(null);
      if (mountedRoot && mountedRoot.isConnected) return api(mountedKind === kind ? mountedRoot : null);
      const sfId = 'sf-' + kind, root = Object.assign(el('div', 'sf'), { id: sfId });
      if (kind === 'solio') {
        const slot = document.querySelector('[data-sf-slot="solio"]');      // 줄을 눌러 펼치는 쪽은 그 안에 자리를 마련해 둔다
        const t = slot ? null : document.querySelector(en ? 'section#platform, section#features' : 'section#features, section#platform');
        if (slot) slot.appendChild(root);
        else if (t) t.before(root);
        else {
          const main = document.getElementById('main') || document.querySelector('main');
          if (!main) return api(null);
          const sec = Array.from(main.children).filter((c) => c.tagName === 'SECTION')[1];
          sec ? sec.before(root) : main.firstElementChild ? main.firstElementChild.after(root) : main.appendChild(root);
        }
        if (!slot) setupSolioLink(root, en);
      } else if (kind === 'artist') {
        const t = document.querySelector('section#rivet') || document.getElementById('rivet');
        if (!t) return api(null);
        t.before(root);
      } else {
        const tid = kind === 'gift' ? 'name-gift' : 'hotel-team', t = document.getElementById(tid);
        if (!t) return api(null);
        let spot = t;
        while (spot.parentElement && !/^(MAIN|BODY|HTML)$/.test(spot.parentElement.tagName)) {
          const cs = window.getComputedStyle ? getComputedStyle(spot.parentElement) : null, d = cs ? cs.display : '';
          if (d.includes('grid') || (d.includes('flex') && !cs.flexDirection.startsWith('column'))) spot = spot.parentElement; else break;
        }
        spot.before(root);
        if (!t.querySelector('[data-sf-jump]')) {
          const wrap = t.insertBefore(el('p', 'sf-row'), t.firstChild);
          wrap.setAttribute('data-sf-jump', '1');
          wrap.appendChild(jumpLink('sf-btn sf-alt sf-link', kind === 'gift' ? (en ? '↑ Go to Hangul name poster and tracing card sample above' : '↑ 위에서 이름 포스터와 따라쓰기 카드 미리 보기') : (en ? '↑ Go to free hotel guest service practice above' : '↑ 위에서 호텔 응대 무료로 연습하기'), sfId, root));
        }
        Promise.resolve().then(() => {
          if (root.children.length && !root.querySelector('a[href="#' + tid + '"]')) root.appendChild(el('p', 'sf-note')).appendChild(jumpLink('sf-link', en ? '↓ Jump to free quote' : '↓ 무료 견적 안내 보기', tid, t));
        });
        if (location.hash === '#' + tid && t.scrollIntoView) requestAnimationFrame(() => t.scrollIntoView({ block: 'start' }));
      }
      root.setAttribute('data-tone', toneOf(root.parentElement));
      if (location.hash === '#' + sfId && root.scrollIntoView) requestAnimationFrame(() => root.scrollIntoView({ block: 'start' }));
      prepareTopReview();
      const fold = topReview && root.closest('details'); if (fold) fold.open = true;      // 다시 물을 후기가 있으면 접힌 줄을 열어 둔다
      if (topReview) Promise.resolve().then(() => { try { root.prepend ? root.prepend(topReview) : root.insertBefore(topReview, root.firstChild); } catch (_) {} }); mountedKind = kind; mountedRoot = root; return api(root);
    } catch (_) { return api(null); }
  }
  window.SynkFirst = { mount, el, btn, copy, feedback: makeFeedback('') };
})();
