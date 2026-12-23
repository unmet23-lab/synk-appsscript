// 접힌 줄 펼치기: 주소의 자리표나 쪽 안의 링크가 접힌 칸 속을 가리키면, 그 줄을 펼치고 그 자리로 간다.
// 대본이 나중에 넣는 칸(주문 응대 연습 등)은 아직 자리가 없을 수 있어, data-holds에 그 아이디를 적어 둔 줄이 대신 받는다.
(() => {
  const find = (hash) => {
    let id = '';
    try { id = decodeURIComponent((hash || '').slice(1)); } catch { return null; }
    if (!id) return null;
    const el = document.getElementById(id), to = el && el.tagName === 'A' ? el.getAttribute('href') || '' : '';
    // 옛 자리표를 물려받은 링크면 그 링크가 가리키는 칸으로 간다
    return (to[0] === '#' && to.length > 1 && document.getElementById(to.slice(1))) || el || document.querySelector(`[data-holds~="${CSS.escape(id)}"]`);
  };
  // 접힌 질문 바로 앞에 세운 빈 자리표면 그 질문을 펼친다
  const open = (el) => { const q = el && el.classList.contains('anchor') && el.nextElementSibling; for (let n = q && q.tagName === 'DETAILS' ? q : el; n; n = n.parentElement) if (n.tagName === 'DETAILS') n.open = true; };

  // 쪽 안의 링크: 먼저 펼쳐 두면 브라우저가 그 자리로 옮긴다
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) open(find(a.getAttribute('href')));
  }, true);
  // 주소의 자리표가 바뀌면 펼친 뒤 그 자리로 옮긴다. 이미 펼쳐진 제자리면 브라우저가 옮긴 그대로 둔다
  addEventListener('hashchange', () => {
    const el = find(location.hash); if (!el) return;
    const moved = `#${el.id}` !== decodeURIComponent(location.hash) || el.closest('details:not([open])');
    open(el); if (moved) el.scrollIntoView({ block: 'start' });
  });

  // 자리표가 붙은 주소로 들어오면, 위쪽 칸이 늦게 지어져 자리가 밀려도 그 자리를 다시 맞춘다. 손님이 움직이면 그만둔다
  if (location.hash.length < 2) return;
  let mine = true;
  for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(t, () => { mine = false; }, { once: true, passive: true });
  const land = () => { const el = mine && find(location.hash); if (el) { open(el); el.scrollIntoView({ block: 'start', behavior: 'instant' }); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', land); else land();
  addEventListener('load', () => [0, 400, 1000, 1800, 2800].forEach((ms) => setTimeout(land, ms)));
})();
