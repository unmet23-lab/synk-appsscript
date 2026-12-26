// 더보기 메뉴. 첫 화면과 세션에 하나씩 있고 한 번에 하나만 열린다.
export function createMenus(app, pairs) {
  let open = null;
  const items = (key) => Array.from(pairs[key].menu.querySelectorAll('button')).filter((b) => !b.hidden && b.offsetParent !== null);

  function show(key) {
    if (open === key) return;
    if (open) hide();
    const { btn, menu } = pairs[key];
    open = key;
    menu.hidden = false;
    menu.inert = false;
    btn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      if (open !== key) return;
      menu.classList.add('is-open');
      pairs[key].onOpen?.();
      if (document.activeElement === btn) items(key)[0]?.focus({ preventScroll: true });
    });
    app.hold();
    app.back?.sync();
  }

  function hide({ restoreFocus = false } = {}) {
    if (!open) return;
    const key = open;
    const { btn, menu } = pairs[key];
    open = null;
    btn.setAttribute('aria-expanded', 'false');
    menu.classList.remove('is-open');
    menu.inert = true; // 스러지는 동안 초점이 안으로 들어가지 않게 한다
    setTimeout(() => { if (open !== key) menu.hidden = true; }, 260);
    if (restoreFocus) btn.focus({ preventScroll: true });
    app.wake();
    app.back?.sync();
  }

  for (const key of Object.keys(pairs)) {
    const { btn, menu } = pairs[key];
    btn.addEventListener('click', () => (open === key ? hide() : show(key)));
    menu.addEventListener('keydown', (e) => {
      const list = items(key);
      const at = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); list[(at + 1) % list.length]?.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); list[(at - 1 + list.length) % list.length]?.focus(); } else if (e.key === 'Tab') hide({ restoreFocus: true }); // 여는 단추에서 앞이나 뒤로 이어 간다
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (open && !e.target.closest('.menu') && !pairs[open].btn.contains(e.target)) hide();
  }, true);

  return { show, hide, get open() { return open; }, openerOf: (node) => Object.values(pairs).find((p) => p.menu.contains(node))?.btn || node };
}
