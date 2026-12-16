'use strict';
/* 모은 공고의 원문 주소를 기본 브라우저로 넘기는 본체의 길(오늘 한 목록 설계 10절이 본체 작업으로 남긴 일, 12-16).
   앱 창은 바깥 주소 가운데 SYNK 주소만 연다(security.cjs의 externalDestination). 공고 사이트는 그 밖이라 창의 링크로는 열리지 않는다.
   그래서 화면은 주소 대신 공고 번호만 보내고, 본체가 자기 기록에서 주소를 꺼내 이 길로 연다(공고 보관함, 기회 판, 공모전 조사관).
   여기서는 마지막으로 https인지, 그 출처 목록의 도메인인지, 주소 안에 계정 정보나 다른 포트가 없는지를 보고서야 연다.
   그 밖의 바깥 주소는 이 길을 지나지 못하고, 창의 링크는 지금처럼 막힌다 */
const net = require('node:net');

/* 기업마당: 공고 보관함과 기회 판이 읽는 공개 공고 출처(solio-notice-source.cjs) */
const BIZINFO_SOURCES = Object.freeze(['https://www.bizinfo.go.kr/']);
/* 보이지 않는 글자와 빈칸이 든 주소는 받지 않는다(보이는 주소와 여는 주소가 달라질 수 있다) */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Z}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u3164\ufe00-\ufe0f\uffa0\u{e0100}-\u{e01ef}]/u;
const MAX = 2048;

const ipHost = host => net.isIP(String(host).replace(/^\[|\]$/g, '')) !== 0;
/* 도메인 열쇠: 소문자로, 끝 점과 맨 앞 www. 하나를 뗀다. 공고 사이트는 www가 붙든 떼든 같은 곳이다.
   다른 하위 도메인은 같은 곳으로 치지 않는다(출처가 mss.go.kr이어도 다른 *.go.kr은 열지 않는다) */
function hostKey(host) {
  if (typeof host !== 'string') return '';
  const h = host.toLowerCase().replace(/\.$/, '');
  return h.startsWith('www.') ? h.slice(4) : h;
}
/* 받는 주소의 꼴: https, 계정 정보 없음, 기본 포트, 이름 있는 공개 도메인. 맞으면 URL, 아니면 null */
function parsed(value) {
  if (typeof value !== 'string' || !value || value.length > MAX || HIDDEN.test(value)) return null;
  let u;
  try { u = new URL(value); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  if (!u.hostname.includes('.') || ipHost(u.hostname)) return null;
  return u;
}
/* 출처 주소 목록에서 허락할 도메인 열쇠의 모음. 꼴에 맞지 않는 출처는 넣지 않는다 */
function noticeHosts(sources) {
  const out = new Set();
  for (const s of Array.isArray(sources) ? sources : []) {
    const u = parsed(s);
    if (u) out.add(hostKey(u.hostname));
  }
  return out;
}
/* 열어도 되는 공고 주소면 고른 꼴(href)을, 아니면 null */
function noticeLink(value, sources) {
  const u = parsed(value);
  return u && noticeHosts(sources).has(hostKey(u.hostname)) ? u.href : null;
}
/* 본체가 하나 만들어 공고를 여는 곳들에 건넨다. 거른 뒤에만 openExternal(main.cjs에서는 shell.openExternal)을 부른다.
   거른 주소가 아니면 openExternal을 부르지 않고 code가 BLOCKED인 오류를 던진다 */
function createNoticeOpener({openExternal}) {
  if (typeof openExternal !== 'function') throw new TypeError('openExternal is required');
  return async function openNotice(value, sources) {
    const href = noticeLink(value, sources);
    if (!href) throw Object.assign(new Error('NOTICE_BLOCKED'), {code: 'BLOCKED'});
    await openExternal(href);
    return href;
  };
}

module.exports = {BIZINFO_SOURCES, hostKey, noticeHosts, noticeLink, createNoticeOpener};
