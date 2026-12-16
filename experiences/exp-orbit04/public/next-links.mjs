// 대기 줄 AR · 체험 후속 입구가 함께 쓰는 「다음 팝업 사전 알림」 주소 고르기.
// ?booking= 으로 다른 주소를 받을 수 있지만, 아래 허용 출처와 정확히 같은 출처일 때만 따른다(오픈 리다이렉트 방지).
// 브라우저와 Node 시험이 같은 함수를 쓴다. 외부로 아무 요청도 보내지 않는다.

export const BOOKING_ORIGINS = Object.freeze(['http://127.0.0.1:4175', 'http://localhost:4175', 'https://synk.im']);
// 개발 노트북에서는 같은 기계의 가견적·사전 알림 서버(4175) 사전 알림 탭으로 보낸다
export const LOCAL_WAITLIST = 'http://127.0.0.1:4175/?view=waitlist';
// 인터넷 없는 현장 LAN에서는 같은 서버의 후속 입구 안내로 보낸다
export const FIELD_WAITLIST = '/after.html#waitlist-guide';

/** 허용 출처로 시작하는 절대 주소면 정리한 주소를, 아니면 null을 돌려준다. */
export function safeBookingUrl(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text || text.length > 512) return null;
  // 「https://synk.im.evil.example」, 「https://synk.im@evil.example」처럼 앞만 같은 주소를 막으려고 출처 뒤 첫 글자까지 본다
  if (!BOOKING_ORIGINS.some((o) => text === o || (text.startsWith(o) && ['/', '?', '#'].includes(text.charAt(o.length))))) return null;
  let u;
  try { u = new URL(text); } catch { return null; }
  if (!BOOKING_ORIGINS.includes(u.origin) || u.username || u.password) return null;
  return u.href;
}

export function isLoopbackHost(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

/**
 * @param {string} search location.search
 * @param {{ hostname: string }} loc location
 * @param {{ offlineHref?: string }} opts 현장 LAN에서 보낼 주소. 대기 줄 화면은 제자리 안내(#ar-offline)를 넘긴다
 * @returns {{ href: string, offline: boolean }} offline이면 현장 LAN 안내로 보낸다
 */
export function waitlistTarget(search, loc, { offlineHref = FIELD_WAITLIST } = {}) {
  let raw = null;
  try { raw = new URLSearchParams(search || '').get('booking'); } catch { raw = null; }
  const safe = safeBookingUrl(raw);
  if (safe) return { href: safe, offline: false };
  if (isLoopbackHost(loc?.hostname)) return { href: LOCAL_WAITLIST, offline: false };
  return { href: offlineHref, offline: true };
}
