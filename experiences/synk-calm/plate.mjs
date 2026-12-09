// 사진 판. 셰이더 없이 사진 넉 장과 검은 가림막 한 겹만 쓴다.
// 숨은 사진의 노출로 보인다: 들숨에 가림막이 걷히고 날숨에 덮인다(합성 층의 투명도만 바뀌어 화면을 다시 그리지 않는다).

// 사진마다 주인공이 선 자리(가로, 세로 %). 판이 세로로 길어져도 주인공이 잘리지 않게 잡는다.
const FOCAL = ['50% 46%', '33% 50%', '50% 54%', '29% 44%'];
// 주인공이 작고 아래가 비는 사진은 주인공을 중심으로 키워 판의 아래 선까지 내용이 닿게 한다: [배율, 아래로 내리는 양 %, 중심 가로 %, 중심 세로 %]
const FRAME = [[1.34, 8, 50, 47], [1, 0, 50, 50], [1.22, 5, 50, 54], [1, 0, 50, 50]];

export function createPlateEngine(host, assets) {
  const plate = document.createElement('div');
  plate.className = 'k-plate';
  plate.setAttribute('aria-hidden', 'true');
  const imgs = assets.plates.small.map((src, i) => {
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.srcset = `${src} 1440w, ${assets.plates.large[i]} 2048w`;
    img.sizes = '(max-width: 860px) 150vw, 100vw';
    img.src = src;
    img.style.objectPosition = FOCAL[i] || '50% 50%';
    const [s, dy, ox, oy] = FRAME[i] || [1, 0, 50, 50];
    img.style.transformOrigin = `${ox}% ${oy}%`;
    img.style.transform = `translateY(${dy}%) scale(${s})`;
    plate.append(img);
    return img;
  });
  const shade = document.createElement('i');
  shade.className = 'k-shade';
  plate.append(shade);
  host.prepend(plate);

  let world = 0;
  let inSession = false;
  let done = false;
  let lift = 0.42;
  let breath = 0;
  let fade = 1;
  let shown = -1;
  let frames = 0;
  let loaded = 0;
  let raf = 0;
  let last = 0;
  let alive = true;
  for (const img of imgs) {
    if (img.complete && img.naturalWidth) loaded += 1;
    else img.addEventListener('load', () => { loaded += 1; }, { once: true });
  }

  function computeTarget() {
    if (done) return 0.62 - 0.54 * lift;
    if (inSession) {
      // 곁눈으로도 숨이 보이게 사진 판 전체가 들숨에 밝아지고 날숨에 어두워진다
      const open = (0.38 + 0.52 * breath) * (0.22 + 0.78 * fade);
      return 1 - open;
    }
    return 0.10;
  }

  function tick(now) {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    frames += 1;
    const target = computeTarget();
    // 숨은 엔진이 이미 부드럽게 준다. 여기서는 화면이 바뀌는 순간만 눌러 준다.
    const k = 1 - Math.exp(-dt * 7);
    const next = shown < 0 ? target : shown + (target - shown) * k;
    if (Math.abs(next - shown) > 0.002) {
      shown = next;
      shade.style.opacity = shown.toFixed(3);
    }
  }
  raf = requestAnimationFrame(tick);

  function showWorld(idx, immediate) {
    world = idx;
    imgs.forEach((img, i) => {
      if (immediate) img.style.transition = 'none';
      img.classList.toggle('is-on', i === idx);
      if (immediate) { void img.offsetWidth; img.style.transition = ''; }
    });
  }

  return {
    setWorld(idx, { immediate = false } = {}) { showWorld(idx, immediate); },
    setSessionPresence(on, { immediate = false } = {}) { inSession = Boolean(on); if (immediate) shown = -1; },
    setDone(on, { immediate = false } = {}) { done = Boolean(on); if (immediate) shown = -1; },
    setLift(v) { lift = Math.min(1, Math.max(0, Number(v) || 0)); },
    updateSession({ breathValue = 0, fadeGain = 1 } = {}) { breath = breathValue; fade = fadeGain; },
    getLoadedCount: () => loaded,
    getFrameCount: () => frames,
    getWorld: () => world,
    getShade: () => shown,
    destroy() { alive = false; cancelAnimationFrame(raf); plate.remove(); },
  };
}
