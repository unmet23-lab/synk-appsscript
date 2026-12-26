// 휴대폰의 글자 크기 설정이나 앱 안 화면이 글자를 키운 배율을 재서 --tz에 적는다.
// 화면 너비에 맞춘 큰 글자만 CSS에서 이 값으로 나눈다. 본문은 키우신 만큼 커지고, 키우지 않은 화면은 아무것도 바뀌지 않는다.
// 상세 쪽 다섯은 pagenav.js가 같은 값을 스스로 잰다.
(() => {
  const root = document.documentElement, s = document.createElement('span'), c = document.createElement('canvas').getContext('2d');
  if (!c) return;
  s.textContent = '0000000000'; s.setAttribute('aria-hidden', 'true');
  s.style.cssText = 'position:absolute;left:0;top:-999px;visibility:hidden;white-space:nowrap;letter-spacing:normal;font:100px/1 sans-serif';
  c.font = '100px sans-serif';
  const w = c.measureText(s.textContent).width;
  const set = () => {
    const z = s.getBoundingClientRect().width / w;
    if (z > 1.02) root.style.setProperty('--tz', z.toFixed(3)); else root.style.removeProperty('--tz');
  };
  document.body.append(s);
  set();
  // 화면을 연 채 글자 크기를 바꾸시면 다시 잰다
  if ('ResizeObserver' in window) new ResizeObserver(set).observe(s);
})();
