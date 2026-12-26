// 상세 쪽의 차례 띠: 첫 화면을 지나면 나타나고, 지금 보는 구역의 바탕(검정이나 흰색)과 이름을 따라간다
// 휴대폰 글자 크기 설정이 글자를 키운 배율(--tz). 그림 위에 얹은 큰 글자는 이 값으로 나눠 제자리에 맞춘다
(() => {
  const s = document.createElement('span'), c = document.createElement('canvas').getContext('2d');
  s.textContent = '0000000000'; s.setAttribute('aria-hidden', 'true');
  s.style.cssText = 'position:absolute;left:0;top:-999px;visibility:hidden;white-space:nowrap;letter-spacing:normal;font:100px/1 sans-serif';
  document.body.append(s); c.font = '100px sans-serif';
  const z = s.getBoundingClientRect().width / c.measureText(s.textContent).width;
  s.remove();
  if (z <= 1.02) return;
  document.documentElement.style.setProperty('--tz', z.toFixed(3)); document.documentElement.classList.add('big'); if (z > 1.55) document.documentElement.classList.add('huge');
  // 글자가 커진 만큼 화면은 좁아진 셈이다. 눕힌 태블릿도 그 배율이면 눕힌 휴대폰의 배치로 바꿔, 큰 글자가 옆 칸을 덮지 않게 한다
  for (const f of document.styleSheets) {
    let rules = []; try { rules = f.cssRules; } catch { /* 다른 곳의 스타일은 읽을 수 없다 */ }
    for (const r of rules) if (r.media && !/portrait/.test(r.media.mediaText)) r.media.mediaText = r.media.mediaText.replace(/(m(?:in|ax)-width: ?)(1[0-4]\d\d)px/g, (m, k, n) => `${k}${Math.round(n * z)}px`);
  }
})();

(() => {
  const bar = document.querySelector('.pnav');
  if (!bar) return;
  const parts = [...document.querySelectorAll('main>section,main>.tale>section,main>div:not(.anchor,.tale),footer.end')], links = [...bar.querySelectorAll('nav a')];
  const shade = (el) => {
    for (; el; el = el.parentElement) {
      const c = (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) || []).map(Number);
      if (c.length && c[3] !== 0) return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 110;
    }
    return false;
  };
  const dark = parts.map(shade), goal = links.map((a) => document.getElementById(a.hash.slice(1))), foot = parts.findIndex((p) => p.tagName === 'FOOTER');
  let queued = false;
  const paint = () => {
    queued = false;
    const h = bar.offsetHeight, top = parts.map((p) => p.getBoundingClientRect());
    // 맨 아래 네 칸에 닿으면 비켜 준다. 끝까지 내린 자리에서 첫 줄의 큰 글자를 가리지 않게 한다
    bar.classList.toggle('on', top[0].bottom <= h + 1 && !(foot >= 0 && top[foot].top < h));
    const i = top.findIndex((r) => r.top <= h && r.bottom > h);
    if (i >= 0) bar.classList.toggle('dark', dark[i]);
    // 화면 위쪽 셋에 하나를 지난 구역 가운데 마지막 것이 지금 자리다
    let at = -1;
    goal.forEach((g, k) => { if (g && g.getBoundingClientRect().top <= innerHeight * 0.34) at = k; });
    // 차례에 이름이 없는 구역(data-alone)과 바닥글을 보는 동안에는 앞 이름을 굵게 두지 않는다
    const on = top.find((r) => r.top <= innerHeight * 0.34 && r.bottom > innerHeight * 0.34);
    if (on) { const p = parts[top.indexOf(on)]; if ('alone' in p.dataset || p.tagName === 'FOOTER') at = -1; }
    links.forEach((a, k) => { if (k === at) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); addEventListener('load', ask);
  paint();
})();
