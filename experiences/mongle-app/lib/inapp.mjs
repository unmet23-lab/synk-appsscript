// 미리 서울: 다른 앱 안의 브라우저로 열렸는지 가린다(2026-12-16)
//
// 유튜브, 인스타그램, 페이스북(메신저 포함), 틱톡의 링크를 누르면 그 앱 안의 브라우저가 열린다.
// 거기 둔 기록(진도, 이름 카드, 엔진 기록)은 그 앱이 저장소를 비우면 함께 사라지니, 첫 화면에서 한 번 기본 브라우저로 열라고 알린다.
// 가리는 것은 사용자 에이전트 문자열뿐이다. 서버로 아무것도 보내지 않는다.
// 안드로이드에서는 크롬으로 바로 여는 주소(intent:)를 줄 수 있고, 아이폰은 그 앱의 ⋯ 메뉴로 여는 길만 있다.

// 앱마다의 표지. 앞의 것이 먼저 맞는다(메신저는 페이스북 표지를 함께 쓴다)
const MARKS = [
  ['instagram', /Instagram/i],
  ['facebook', /FBAN|FBAV|FB_IAB|FBIOS|FB4A|\[FB|Messenger/i],
  ['tiktok', /musical_ly|TikTok|Bytedance|BytedanceWebview|trill_|aweme/i],
  ['youtube', /com\.google\.ios\.youtube|YouTube\/|\bYTWebView\b/i],
  ['kakaotalk', /KAKAOTALK/i],
  ['line', /\bLine\//],
  ['naver', /NAVER\(inapp/i],
  ['zalo', /Zalo/i],
];

/** 사용자 에이전트가 앱 안 브라우저면 그 앱의 이름을, 아니면 null을 낸다 */
export function inAppOf(ua = '') {
  const s = String(ua ?? '');
  for (const [name, re] of MARKS) if (re.test(s)) return name;
  return null;
}

export const isAndroid = (ua = '') => /Android/i.test(String(ua ?? ''));

/** 안드로이드에서 지금 쪽을 크롬으로 여는 주소. https 쪽만 만든다(다른 꼴은 null) */
export function chromeIntentOf(href = '') {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
}

/** 첫 화면에 안내를 보일지: 앱 안 브라우저이고 아직 보인 적이 없을 때만 */
export const inAppNoticeDue = (ua, shown = []) => Boolean(inAppOf(ua)) && !shown.includes('inapp');
