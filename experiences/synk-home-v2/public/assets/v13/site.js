// synk.im v13 공용 동작: 휴대폰 메뉴, 6단계 투어 단추, 주소 복사.
(() => {
  const en = (document.documentElement.lang || '').toLowerCase().startsWith('en');
  const words = en ? { open: 'Menu', close: 'Close', copied: 'Copied', manual: 'Copy this: ' } : { open: '메뉴', close: '닫기', copied: '복사했습니다', manual: '직접 복사: ' };

  // 휴대폰 메뉴: 단추로 열고 닫고, ESC와 링크 누름, 넓은 화면으로 바뀌면 닫는다
  const top = document.querySelector('.top');
  const btn = top && top.querySelector('.menu');
  const nav = top && top.querySelector('nav');
  if (btn && nav) {
    const set = (open, focusBack) => {
      top.classList.toggle('open', open);
      document.documentElement.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? words.close : words.open;
      if (open) { const first = nav.querySelector('a'); if (first) first.focus({ preventScroll: true }); }
      else if (focusBack) btn.focus({ preventScroll: true });
    };
    btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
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
