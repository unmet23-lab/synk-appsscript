'use strict';
/**
 * LAB 참여그래픽 · 손글씨이름 편틀 공통 개인정보 꼴(2026-12-09 r3 A5~A8 · GA11~GA14).
 * 구조로 본다(TLD 목록은 대문자 문장 결합 예외를 좁힐 때만) — NFKC로 펴고(전각 영문 · 숫자 · ．· ＠ · ：／) 유니코드 십진 숫자(٠١٢ …)를 ASCII로 바꾼 뒤:
 *   이메일 · 스킴/www · 스킴 없는 도메인(synk.im만 허용, Hello.World · Dr.Kim 같은 대문자 문장 결합은 제외) · 앞이 영숫자가 아닌 @핸들 · 숫자 7개 이상 번호.
 */
// 유니코드 십진 숫자는 10개씩 이어진 블록이라 블록 첫 자리에서 센 거리 % 10이 그 값이다
const 숫자펴기 = (s) => s.replace(/\p{Nd}/gu, (c) => {
  let cp = c.codePointAt(0);
  let n = 0;
  while (/\p{Nd}/u.test(String.fromCodePoint(cp - 1))) { cp -= 1; n += 1; }
  return String(n % 10);
});
const 정규 = (글) => 숫자펴기(String(글 ?? '').normalize('NFKC'));

const 도메인꼴 = /(?<![A-Za-z0-9@])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,12}))(\/\S*|\b)/gi;
// r6 GA4: 흔한 TLD는 대문자로 적어도(Example.Com · Discord.Gg) 문장 결합이 아니라 도메인이다 — world · kim은 Hello.World · Dr.Kim 때문에 넣지 않는다
const 알려진TLD = new Set([
  'com', 'net', 'org', 'io', 'me', 'co', 'kr', 'jp', 'vn', 'mn', 'uz', 'br', 'gg', 'tv', 'ai', 'app', 'dev', 'xyz', 'info', 'biz', 'ly', 'gl', 'link',
  'site', 'page', 'shop', 'store', 'club', 'live', 'news', 'edu', 'gov', 'mil', 'us', 'uk', 'ca', 'de', 'fr', 'ru', 'cn', 'tw', 'hk', 'in', 'id',
  'th', 'ph', 'my', 'sg', 'au', 'nz', 'es', 'it', 'nl', 'pl', 'tr', 'mx', 'ar', 'cl', 'pe', 'cc', 'to', 'be', 'fm', 'sh', 'so', 'is', 'at', 'ch',
  'se', 'no', 'fi', 'dk', 'cz', 'ua', 'kz', 'kg', 'pro', 'top', 'vip', 'fun', 'online', 'tech', 'cloud', 'space', 'media', 'studio', 'design',
  'agency', 'digital', 'network',
]);
function 외부도메인(s) {
  if (/https?:\/\/|www\./i.test(s)) return true;
  for (const m of s.matchAll(도메인꼴)) {
    const 호스트 = m[1].toLowerCase();
    if (호스트 === 'synk.im' || 호스트.endsWith('.synk.im')) continue;
    // Hello.World · Dr.Kim — 문장 결합(앞 라벨이 모두 대문자 시작일 때만, example.Com은 도메인)
    if (!m[3] && !알려진TLD.has(m[2].toLowerCase()) && /^\p{Lu}\p{Ll}/u.test(m[2]) && m[1].split('.').slice(0, -1).every((x) => /^\p{Lu}/u.test(x))) continue;
    return true;
  }
  return false;
}

const 꼴 = (f) => Object.freeze({ test: (글) => f(정규(글)) });
const 개인정보꼴 = Object.freeze([
  ['이메일', 꼴((s) => /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(s))],
  ['링크', 꼴(외부도메인)],
  ['@핸들', 꼴((s) => /(?<![A-Za-z0-9])@[\p{L}\p{N}._]{2,}/u.test(s))],
  // 숫자 · 구분자(공백 · 괄호 · . · 모든 유니코드 대시 · _ · ー) 덩이에서 숫자가 7개 이상이면 전화번호 · 긴 번호
  ['전화번호 · 긴 숫자열', 꼴((s) => [...s.matchAll(/\+?\(?\d(?:[\s().\p{Pd}−_ー]{0,3}\d)+/gu)].some((m) => (m[0].match(/\d/g) || []).length >= 7))],
]);
/** 걸린 꼴 이름 또는 null */
const 개인정보찾기 = (글) => (개인정보꼴.find(([, re]) => re.test(글)) || [null])[0];

module.exports = { 개인정보꼴, 개인정보찾기, 정규 };
