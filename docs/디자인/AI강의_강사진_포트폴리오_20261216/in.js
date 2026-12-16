// 강사진 줄: 누르면 그 자리에서 포트폴리오가 펼쳐진다. 한 번에 한 사람만 열린다.
// 다른 줄을 열 때 위에서 닫히는 칸 때문에 누른 줄이 화면에서 튀지 않게 그 줄의 화면 위치를 그대로 지킨다.
(() => {
  if (typeof document === 'undefined') return;
  const items = [...document.querySelectorAll('.ip-item')];
  if (!items.length) return;
  const set = (target) => items.forEach((it) => {
    const open = it === target;
    it.classList.toggle('is-open', open);
    it.querySelector('.ip-row').setAttribute('aria-expanded', String(open));
    const panel = it.querySelector('.ip-panel');
    panel.hidden = !open;
    if (!open) panel.querySelectorAll('video').forEach((v) => v.pause());
  });
  items.forEach((it) => {
    const row = it.querySelector('.ip-row');
    row.addEventListener('click', () => {
      const before = row.getBoundingClientRect().top;
      set(it.classList.contains('is-open') ? null : it);
      const after = row.getBoundingClientRect().top;
      if (Math.abs(after - before) > 1) window.scrollBy(0, after - before);
    });
  });
  const fromHash = items.find((it) => '#' + it.id === location.hash);
  if (fromHash) set(fromHash);
})();
