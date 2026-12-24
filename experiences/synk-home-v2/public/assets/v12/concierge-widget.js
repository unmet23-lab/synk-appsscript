// SYNK AI 컨시어지 위젯 로더 · 솔리오(Solio) 마스코트 정본 규격(orb-face.css .ofc-orb)
// 초기 페이지 로딩에는 외부 스크립트를 불러오지 않고, 사람이 누를 때만 공식 위젯을 마운트한다.
// 꼬리말에 문의 줄(.foot .ask .go)이 있는 쪽은 그 줄에 단추 하나로 들어간다. 떠 있던 솔리오 구슬이 휴대폰에서 본문을 가려서다(2026-12-25).
// 꼬리말이 없는 쪽만 예전처럼 오른쪽 아래에 뜬다.
const AGENT_ID = 'agent_1101m98f053qfbzs7t3k1epcyb0r';
const EMBED_SRC = 'https://unpkg.com/@elevenlabs/convai-widget-embed';
const SOLIO_AVATAR_URL = 'https://synk.im/assets/v12/solio-mascot.png';
const SESSION_KEY = 'synk_ai_concierge_active_v1';
const LOAD_TIMEOUT_MS = 12000;

const COPY = {
  ko: {
    now: 'AI에게 지금 물어보기',
    tip: 'AI 상담',
    loading: '연결 중…',
    aria: 'SYNK AI 컨시어지 열기',
    errTitle: 'AI 상담을 불러오지 못했습니다',
    errBody: '네트워크나 차단 확장 프로그램 영향일 수 있습니다. 아래에서 바로 문의하실 수 있습니다.',
    retry: '다시 시도',
    email: 'hello@synk.im 메일 문의',
    fit: '60초 광고 방향과 견적 진단',
    fitHref: '/studio/fit/',
    close: '닫기',
  },
  en: {
    now: 'Ask our AI now',
    tip: 'Ask SYNK',
    loading: 'Connecting…',
    aria: 'Open SYNK AI Concierge',
    errTitle: 'Could not load AI Concierge',
    errBody: 'A network issue or blocker may be active. You can still reach us directly below.',
    retry: 'Try again',
    email: 'Email hello@synk.im',
    fit: '60-sec free ad diagnosis',
    fitHref: '/en/studio/fit/',
    close: 'Close',
  },
  mn: {
    now: 'AI-аас одоо асуух',
    tip: 'AI зөвлөх',
    loading: 'Холбогдож байна…',
    aria: 'SYNK AI зөвлөх нээх',
    errTitle: 'AI зөвлөх ачаалж чадсангүй',
    errBody: 'Сүлжээ эсвэл хөтчийн хориглолт нөлөөлсөн байж магадгүй. Доорх холбоосоор шууд холбогдоорой.',
    retry: 'Дахин оролдох',
    email: 'hello@synk.im имэйл',
    fit: '60 секундийн үнэгүй шалгалт',
    fitHref: '/en/studio/fit/',
    close: 'Хаах',
  },
};

function detectLang() {
  const htmlLang = (document.documentElement.lang || '').trim().toLowerCase();
  const path = (location.pathname || '').toLowerCase();
  if (htmlLang.startsWith('mn') || path.startsWith('/ub/') || path.includes('/mn/')) return 'mn';
  if (htmlLang.startsWith('en') || path.startsWith('/en/') || path.includes('/en/')) return 'en';
  return 'ko';
}

function hasBottomDock() {
  return Boolean(document.querySelector('.ub-dock, .ck-dock, .ck-bar, [data-mobile-dock]'));
}

function loadEmbedScript() {
  if (customElements.get('elevenlabs-convai')) return Promise.resolve();
  const existing = document.querySelector(`script[src="${EMBED_SRC}"]`);
  if (existing) {
    return Promise.race([
      customElements.whenDefined('elevenlabs-convai'),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), LOAD_TIMEOUT_MS)),
    ]);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS);
    const s = document.createElement('script');
    s.src = EMBED_SRC;
    s.async = true;
    s.onload = () => {
      customElements.whenDefined('elevenlabs-convai').then(() => {
        clearTimeout(timer);
        resolve();
      });
    };
    s.onerror = () => {
      clearTimeout(timer);
      s.remove(); // 남겨 두면 「다시 시도」가 새로 받지 않고 12초를 기다리다 또 실패한다
      reject(new Error('script_error'));
    };
    document.head.appendChild(s);
  });
}

function mountConvaiWidget(lang, { expand = true } = {}) {
  let widget = document.querySelector('elevenlabs-convai');
  if (!widget) {
    widget = document.createElement('elevenlabs-convai');
    widget.setAttribute('agent-id', AGENT_ID);
    widget.setAttribute('override-language', lang);
    widget.setAttribute('language', lang);
    widget.setAttribute('variant', 'compact');
    widget.setAttribute('placement', 'bottom-right');
    widget.setAttribute('avatar-image-url', SOLIO_AVATAR_URL);
    widget.setAttribute('markdown-link-allowed-hosts', 'synk.im');
    widget.setAttribute('markdown-link-include-www', 'true');
    widget.setAttribute('mobile-fullscreen', 'true');
    widget.setAttribute('transcript', 'true');
    widget.setAttribute('text-input', 'true');
    widget.setAttribute('mic-muting', 'true');
    widget.setAttribute('persistent-session', 'true');
    // 상담원 설정이 휴대폰에서는 접힌 채 뜨게 되어 있다. 단추를 누른 사람에게는 바로 펼치고, 이용 안내에 동의하지 않아도 닫을 수 있게 한다
    widget.setAttribute('dismissible', 'true');
    if (expand) {
      widget.setAttribute('default-expanded', 'true');
      widget.setAttribute('start-collapsed', 'never');
    }
    document.body.appendChild(widget);
  }
  return widget;
}

function init() {
  if (document.getElementById('synk-ai-concierge-root') || document.querySelector('elevenlabs-convai')) return;
  const lang = detectLang();
  const t = COPY[lang] || COPY.ko;
  const dockOffset = hasBottomDock();

  try {
    if (sessionStorage.getItem(SESSION_KEY) === '1') {
      loadEmbedScript()
        .then(() => mountConvaiWidget(lang, { expand: false }))
        .catch(() => place(lang, t, dockOffset));
      return;
    }
  } catch {
    /* sessionStorage 차단 환경 무시 */
  }
  place(lang, t, dockOffset);
}

function place(lang, t, dockOffset) {
  const row = document.querySelector('.foot .ask .go');
  if (row) renderFooterAsk(row, lang, t, dockOffset);
  else renderLauncher(lang, t, dockOffset);
}

/** 꼬리말 문의 줄에 넣는 단추. 못 불러오면 그때만 오른쪽 아래에 다른 문의 길을 띄운다. */
function renderFooterAsk(row, lang, t, dockOffset) {
  if (row.querySelector('[data-synk-ask]')) return;
  const ask = document.createElement('button');
  ask.type = 'button';
  ask.dataset.synkAsk = '';
  ask.setAttribute('data-measure', 'AI 컨시어지 열기');
  ask.textContent = t.now;
  // 옆 링크와 같은 모양(글자만, 지나가면 옅어짐)
  ask.style.cssText = 'padding:0;text-align:left;transition:opacity .2s';
  ask.addEventListener('pointerenter', () => { ask.style.opacity = '.6'; });
  ask.addEventListener('pointerleave', () => { ask.style.opacity = ''; });
  ask.addEventListener('click', async () => {
    if (ask.getAttribute('aria-busy') === 'true') return;
    ask.setAttribute('aria-busy', 'true');
    ask.textContent = t.loading;
    try {
      await openConsult(lang);
      ask.remove();
      document.getElementById('synk-ai-concierge-root')?.remove(); // 앞서 못 불러와 뜬 안내 상자
    } catch {
      ask.removeAttribute('aria-busy');
      ask.textContent = t.now;
      renderLauncher(lang, t, dockOffset, { failed: true });
    }
  });
  row.prepend(ask);
}

async function openConsult(lang) {
  await loadEmbedScript();
  mountConvaiWidget(lang, { expand: true });
  try {
    sessionStorage.setItem(SESSION_KEY, '1');
  } catch {
    /* noop */
  }
}

function renderLauncher(lang, t, dockOffset, { failed = false } = {}) {
  if (document.getElementById('synk-ai-concierge-root')) return;
  const host = document.createElement('div');
  host.id = 'synk-ai-concierge-root';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
      position: fixed;
      right: max(22px, env(safe-area-inset-right));
      bottom: max(22px, env(safe-area-inset-bottom));
      z-index: 2147482000;
      font-family: "SUIT Variable", "SUIT", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif;
      --gx: 0px;
      --gy: 0px;
    }
    @media (max-width: 640px) {
      :host {
        right: max(16px, env(safe-area-inset-right));
        bottom: ${dockOffset ? 'max(84px, calc(env(safe-area-inset-bottom) + 76px))' : 'max(16px, env(safe-area-inset-bottom))'};
      }
    }
    .wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
    }
    /* 조용한 페이퍼/잉크 힌트: 평소에는 숨어 있고 솔리오에 마우스를 올릴 때만 나타난다 */
    .tip {
      position: absolute;
      right: calc(100% + 10px);
      padding: 6px 12px;
      border-radius: 999px;
      background: rgba(12, 12, 11, 0.9);
      color: #F3F1EC;
      border: 1px solid rgba(243, 241, 236, 0.14);
      font-size: 12.5px;
      font-weight: 500;
      letter-spacing: -0.01em;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transform: translateX(6px);
      transition: opacity 0.2s ease, transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1);
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }
    .wrap:hover .tip,
    .solio:focus-visible + .tip,
    .wrap.is-loading .tip {
      opacity: 1;
      transform: translateX(0);
    }
    @media (hover: none) {
      .tip { display: none; }
      .wrap.is-loading .tip { display: block; }
    }
    /* 솔리오 마스코트 정본 구 (.ofc-orb: 34% 30% #3b3b38 → 46% #171716 → #050505 + 옅은 가장자리 빛 + 점 눈 둘) */
    .solio {
      appearance: none;
      position: relative;
      width: 56px;
      height: 56px;
      padding: 0;
      margin: 0;
      border: 0;
      border-radius: 50%;
      cursor: pointer;
      background: radial-gradient(circle at 34% 30%, #3b3b38 0%, #171716 46%, #050505 100%);
      box-shadow:
        inset 0 1px 1.5px rgba(243, 241, 236, 0.28),
        inset 0 0 0 1px rgba(243, 241, 236, 0.16),
        0 10px 26px -4px rgba(0, 0, 0, 0.48),
        0 2px 6px rgba(0, 0, 0, 0.26);
      transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.28s ease;
      -webkit-tap-highlight-color: transparent;
    }
    .solio:hover {
      transform: translateY(-2px) scale(1.045);
      box-shadow:
        inset 0 1px 2px rgba(243, 241, 236, 0.36),
        inset 0 0 0 1px rgba(243, 241, 236, 0.24),
        0 14px 32px -4px rgba(0, 0, 0, 0.56),
        0 3px 8px rgba(0, 0, 0, 0.3);
    }
    .solio:active {
      transform: scale(0.96);
    }
    .solio:focus-visible {
      outline: 2px solid #F3F1EC;
      outline-offset: 4px;
    }
    .solio[disabled] {
      cursor: wait;
    }
    .eyes {
      position: absolute;
      inset: 0;
      transform: translate3d(var(--gx), var(--gy), 0);
      transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
      pointer-events: none;
    }
    .eye {
      position: absolute;
      top: 47.9%;
      width: 7px;
      height: 7px;
      margin-top: -3.5px;
      margin-left: -3.5px;
      border-radius: 50%;
      background: #F3F1EC;
      opacity: 0.94;
      transform-origin: center;
      animation: solioBlink 5.4s ease-in-out infinite;
    }
    .eye.l { left: 39.6%; }
    .eye.r { left: 60.4%; }
    .wrap.is-loading .eye {
      animation: solioWait 0.9s ease-in-out infinite;
    }
    @keyframes solioBlink {
      0%, 92%, 100% { transform: scaleY(1); }
      95.5% { transform: scaleY(0.12); }
    }
    @keyframes solioWait {
      0%, 100% { opacity: 0.94; transform: scale(1); }
      50% { opacity: 0.38; transform: scale(0.84); }
    }
    @media (max-width: 640px) {
      .solio { width: 52px; height: 52px; }
      .eye { width: 6.5px; height: 6.5px; margin-top: -3.25px; margin-left: -3.25px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .solio, .tip, .eyes { transition: none; }
      .eye { animation: none; }
    }
    .fallback {
      width: min(300px, calc(100vw - 32px));
      padding: 16px;
      border-radius: 16px;
      border: 1px solid rgba(243, 241, 236, 0.16);
      background: rgba(12, 12, 11, 0.96);
      color: #F3F1EC;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.48);
      backdrop-filter: blur(14px);
    }
    .fb-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 8px;
    }
    .fb-title {
      font-size: 14px;
      font-weight: 600;
      margin: 0;
    }
    .fb-x {
      background: none;
      border: 0;
      color: rgba(243, 241, 236, 0.6);
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 4px;
    }
    .fb-body {
      font-size: 12.5px;
      line-height: 1.5;
      color: rgba(243, 241, 236, 0.72);
      margin: 0 0 12px;
    }
    .fb-links {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .fb-btn {
      display: block;
      text-align: center;
      padding: 9px 12px;
      border-radius: 10px;
      font-size: 12.5px;
      font-weight: 600;
      text-decoration: none;
      border: 1px solid rgba(243, 241, 236, 0.22);
      color: #F3F1EC;
      background: rgba(243, 241, 236, 0.06);
      cursor: pointer;
    }
    .fb-btn.primary {
      background: #F3F1EC;
      color: #0C0C0B;
      border-color: #F3F1EC;
    }
  `;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'solio';
  btn.setAttribute('aria-label', t.aria);
  btn.setAttribute('data-measure', 'AI 컨시어지 열기');

  const eyes = document.createElement('span');
  eyes.className = 'eyes';
  eyes.setAttribute('aria-hidden', 'true');
  const eyeL = document.createElement('span');
  eyeL.className = 'eye l';
  const eyeR = document.createElement('span');
  eyeR.className = 'eye r';
  eyes.append(eyeL, eyeR);
  btn.append(eyes);

  const tip = document.createElement('span');
  tip.className = 'tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.textContent = t.tip;

  wrap.append(btn, tip);

  // 커서가 솔리오 근처에 오면 눈동자가 살짝 시선을 맞춘다(reduced-motion 제외)
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const onPointerMove = (e) => {
    if (reduceMotion || !host.isConnected) return;
    const r = btn.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const dist = Math.hypot(dx, dy);
    if (dist > 280) {
      host.style.setProperty('--gx', '0px');
      host.style.setProperty('--gy', '0px');
      return;
    }
    const maxShift = 2.6;
    const ratio = dist > 1 ? Math.min(1, dist / 140) : 0;
    const gx = (dx / (dist || 1)) * maxShift * ratio;
    const gy = (dy / (dist || 1)) * maxShift * ratio;
    host.style.setProperty('--gx', `${gx.toFixed(2)}px`);
    host.style.setProperty('--gy', `${gy.toFixed(2)}px`);
  };
  const onPointerLeave = () => {
    host.style.setProperty('--gx', '0px');
    host.style.setProperty('--gy', '0px');
  };
  if (!reduceMotion && window.matchMedia?.('(hover: hover)').matches) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave, { passive: true });
  }
  const cleanupListeners = () => {
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('mouseleave', onPointerLeave);
  };

  const showFallback = () => {
    shadow.replaceChildren(style);
    const box = document.createElement('div');
    box.className = 'fallback';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', t.errTitle);

    const head = document.createElement('div');
    head.className = 'fb-head';
    const h = document.createElement('p');
    h.className = 'fb-title';
    h.textContent = t.errTitle;
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'fb-x';
    x.setAttribute('aria-label', t.close);
    x.textContent = '×';
    x.onclick = () => {
      if (failed) {
        cleanupListeners();
        host.remove();
        document.querySelector('[data-synk-ask]')?.focus({ preventScroll: true });
        return;
      }
      wrap.classList.remove('is-loading');
      tip.textContent = t.tip;
      btn.disabled = false;
      shadow.replaceChildren(style, wrap);
    };
    head.append(h, x);

    const body = document.createElement('p');
    body.className = 'fb-body';
    body.textContent = t.errBody;

    const links = document.createElement('div');
    links.className = 'fb-links';

    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'fb-btn primary';
    retry.textContent = t.retry;
    retry.onclick = () => {
      shadow.replaceChildren(style, wrap);
      openWidget();
    };

    const aEmail = document.createElement('a');
    aEmail.className = 'fb-btn';
    aEmail.href = 'mailto:hello@synk.im';
    aEmail.textContent = t.email;

    const aFit = document.createElement('a');
    aFit.className = 'fb-btn';
    aFit.href = t.fitHref || '/studio/fit/';
    aFit.textContent = t.fit;

    links.append(retry, aEmail, aFit);
    box.append(head, body, links);
    shadow.append(box);
    if (failed) retry.focus({ preventScroll: true }); // 단추는 꼬리말에, 상자는 화면 구석에 있어 자판 쓰는 분의 자리를 옮겨 준다
  };

  const openWidget = async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    wrap.classList.add('is-loading');
    tip.textContent = t.loading;
    try {
      await openConsult(lang);
      document.querySelector('[data-synk-ask]')?.remove();
      cleanupListeners();
      host.remove();
    } catch {
      btn.disabled = false;
      wrap.classList.remove('is-loading');
      tip.textContent = t.tip;
      showFallback();
    }
  };

  btn.addEventListener('click', openWidget);
  shadow.append(style, wrap);
  document.body.appendChild(host);
  if (failed) showFallback();
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}
