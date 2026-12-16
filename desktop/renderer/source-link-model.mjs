/* 원문 열기 단추를 세울 주소인가(12-16). 본체 desktop/src/notice-link.cjs의 parsed · hostKey와 같은 규칙이다.
   앱 창은 바깥 주소를 열지 않아, 원문은 본체가 자기 기록에서 주소를 다시 꺼내 이 규칙으로 거른 뒤 기본 브라우저로 넘긴다.
   화면은 본체가 막을 주소에 단추를 세우지 않으려고 같은 규칙을 여기에 둔다. 여는 일과 마지막 확인은 본체가 한다.
   렌더러는 desktop/src를 읽지 못한다. 두 규칙이 같은 답을 내는지는 desktop/tests/feature-source-open.test.cjs가 본다. DOM이 없다 */

/* 보이지 않는 글자와 빈칸이 든 주소는 열지 않는다(보이는 주소와 여는 주소가 달라질 수 있다) */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Z}͏ᅟᅠ឴឵᠋-᠏ㅤ︀-️ﾠ\u{e0100}-\u{e01ef}]/u;
const MAX = 2048;

/* 도메인 열쇠: 소문자로, 끝 점과 맨 앞 www. 하나를 뗀다. 다른 하위 도메인은 같은 곳으로 치지 않는다 */
export function linkHost(host) {
  if (typeof host !== 'string') return '';
  const h = host.toLowerCase().replace(/\.$/, '');
  return h.startsWith('www.') ? h.slice(4) : h;
}

/* 본체가 받는 꼴이면 URL, 아니면 null: https, 계정 정보 없음, 기본 포트, 점이 있는 이름, IP 주소 아님.
   URL은 IPv4를 점 넷의 숫자로 바꿔 두고 IPv6는 대괄호로 둔다 */
export function linkUrl(value) {
  if (typeof value !== 'string' || !value || value.length > MAX || HIDDEN.test(value)) return null;
  let u;
  try { u = new URL(value); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const h = u.hostname;
  if (!h.includes('.') || h.startsWith('[') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) return null;
  return u;
}

/* 원문 열기 단추를 세울 주소인가. hosts(도메인 목록)를 주면 그 도메인과 www 짝일 때만 */
export function linkOpenable(value, hosts = null) {
  const u = linkUrl(value);
  if (!u) return false;
  return !hosts || hosts.some(h => linkHost(h) === linkHost(u.hostname));
}

/* 같은 사이트인가(www 짝은 같은 사이트). 주소가 아니면 거짓 */
export function linkSameSite(a, b) {
  let x = '', y = '';
  try { x = linkHost(new URL(a).hostname); y = linkHost(new URL(b).hostname); } catch { return false; }
  return x !== '' && x === y;
}

/* 원문을 여는 짧은 틈에 다른 원문을 누르면 보내지 않고 그 줄에 두는 글(12-16 Fable 다시 검수 FA1). 같은 원문을 거듭 누른 것은 말없이 앞의 답을 기다린다 */
export const LINK_WAIT_SAY = '앞서 누른 페이지를 여는 중입니다. 잠시 뒤 다시 눌러 주세요.';
