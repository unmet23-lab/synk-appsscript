// SYNK Calm 실행 맥락 감지. 웹 플랫폼, PC 런처, 단독 실행을 안전하게 구분한다.

export const PLATFORM_HOSTS = Object.freeze(['synk.im', 'www.synk.im']);
export const PLATFORM_HOME = '/';

const safe = (fn, fallback) => {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch (_) {
    return fallback;
  }
};

function parseQuery(search) {
  if (typeof search !== 'string' || !search) return new Map();
  const out = new Map();
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    for (const [k, v] of params) if (!out.has(k)) out.set(k, v);
  } catch (_) { /* 무시 */ }
  return out;
}

function hostOf(url) {
  if (typeof url !== 'string' || !url) return '';
  try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; }
}

const isPlatformHost = (host) => PLATFORM_HOSTS.includes(host) || host.endsWith('.synk.im');

/** 같은 출처 내부 경로만 허용한다. 외부 주소, 프로토콜 상대 주소, 스크립트 주소는 거부. */
export function sanitizeBackPath(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return null;
  if (/[\u0000-\u001f]/.test(v)) return null;
  return v;
}

export function detectPlatformContext(win = typeof window !== 'undefined' ? window : undefined) {
  const w = win && typeof win === 'object' ? win : {};
  const search = safe(() => w.location && w.location.search, '');
  const selfHost = safe(() => (w.location && w.location.hostname ? String(w.location.hostname).toLowerCase() : ''), '');
  const referrer = safe(() => (w.document && typeof w.document.referrer === 'string' ? w.document.referrer : ''), '');
  const desktopBridge = safe(() => w.synkDesktop, undefined);

  const query = parseQuery(search);
  const fromParam = (query.get('from') || '').toLowerCase();
  const isDesktop = Boolean(desktopBridge) || fromParam === 'desktop';
  const refHost = hostOf(referrer);
  const fromPlatformQuery = fromParam === 'platform';
  const fromPlatformReferrer = Boolean(refHost) && (isPlatformHost(refHost) || (selfHost && refHost === selfHost));
  const inPlatform = isDesktop || fromPlatformQuery || fromPlatformReferrer;

  let backHref = null;
  let backLabel = null;
  if (inPlatform) {
    const desktopHref = safe(() => (desktopBridge && typeof desktopBridge.backHref === 'string' ? desktopBridge.backHref : null), null);
    backHref = sanitizeBackPath(query.get('back')) || sanitizeBackPath(desktopHref) || PLATFORM_HOME;
    backLabel = isDesktop ? 'SYNK' : 'synk.im';
  }

  return { inPlatform, isDesktop, backHref, backLabel };
}
