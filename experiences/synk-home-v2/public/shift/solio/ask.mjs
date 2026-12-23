/* 솔리오 유료 맞춤 설정 상담: 화면을 떠나지 않고 접수한다.
 * 원본: SYNK-appsscript/experiences/synk-home-v2/public/shift/solio/ask.mjs (공개 주소 https://synk.im/shift/solio/)
 * 보내기: 홈페이지 문의 구글 폼의 formResponse에 바로 보낸다. 사전예약(experiences/path-reserve/app.mjs)과 같은 길이다.
 *   no-cors라 답을 읽지 못한다. 요청이 끝나면 접수로 보고, 끊기거나 20초가 지나면 보내지 못한 것으로 본다.
 * 받는 쪽: website-inquiry-service.mjs가 유형으로 「AI 업무 자동화」에 담고, tools/문의답장/핵심.mjs의 사실표가 첫 줄 표시로
 *   이 화면이 약속한 것을 찾는다. 칸 이름, 유형, 동의 글, 첫 줄 표시는 한 글자라도 바꾸면 받는 쪽이 못 읽으니 함께 고친다.
 * 문의 내용:
 *   [솔리오 맞춤 설정 상담]
 *   맡길 주문 업무: ...            (적은 때만)
 *   함께 보낸 견적: ...            (견적을 만들고 함께 보내기를 켠 때만)
 *   들어온 곳: <from> · 화면 언어 한국어
 *   [SYNK SNS <계정>]              (SNS 계정 링크로 들어온 탭일 때만)
 *   다시 신청: ...                 (고쳐서 다시 보낸 때만)
 * 이 기기에는 아무것도 남기지 않는다. */

export const FORM = Object.freeze({
  action: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse',
  email: 'emailAddress',
  type: 'entry.1425474537',
  body: 'entry.1372278933',
  consent: 'entry.1000387687',
  typeValue: 'SHIFT · AI 업무 자동화',
  consentValue: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
  marker: '[솔리오 맞춤 설정 상담]',
});
export const FROM = 'solio';
export const MIN_FILL_MS = 2000, WAIT_MS = 20000, MAX = 200;

const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** 들어온 곳(?from): 영소문자, 숫자, 하이픈 40자까지만 받고, 아니면 solio */
export function fromKey(search) {
  const raw = String(new URLSearchParams(search || '').get('from') || '').trim().toLowerCase();
  return KEY.test(raw) ? raw : FROM;
}

/** SNS 계정 링크로 들어온 탭이면 그 계정. 문의 양식으로 가는 다른 링크에 붙는 것과 같은 표시다.
 *  남기고 지우는 일은 방문 기록(assets/v10/visit-count.js, 원본 tools/SNS전환/관측.cjs)이 하고 여기서는 읽기만 한다.
 *  하루가 지났거나 방문 통계를 끈 브라우저면 싣지 않는다 */
export function snsFrom(win = globalThis, now = Date.now()) {
  try {
    if (win.navigator?.globalPrivacyControl || win.localStorage.getItem('synk.count.off') === '1' || win.sessionStorage.getItem('synk.visit.skip') === '1') return '';
    const { v, at } = JSON.parse(win.sessionStorage.getItem('synk.sns.source.1'));
    return KEY.test(v) && at <= now && now - at < 86400000 ? v : '';
  } catch { return ''; }
}

/** 이메일: 구글 폼이 거절할 꼴을 미리 막는다. 답을 읽지 못하니 거절되면 접수된 줄 안다. 사전예약과 같은 식이다(시험이 견준다) */
export function validEmail(s) {
  const v = String(s || '').trim();
  const m = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9]{2,59}))$/i.exec(v);
  if (!m || v.length > 254) return false;
  return !/^\.|\.$|\.\./.test(m[1]);
}

/** 보내기 전 확인. 맞으면 null, 아니면 'empty' | 'email' | 'agree' | 'fast' */
export function check({ email, agree, openedAt, now } = {}) {
  if (!String(email || '').trim()) return 'empty';
  if (!validEmail(email)) return 'email';
  if (agree !== true) return 'agree';
  if (typeof openedAt === 'number' && typeof now === 'number' && now - openedAt < MIN_FILL_MS) return 'fast';
  return null;
}

// 손님이 적은 글은 한 줄로 편다. 제어 문자가 섞이면 받는 쪽이 그 응답을 읽지 못한다
const line = (v) => [...String(v ?? '').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX).join('');

/** 문의 내용 */
export function bodyOf({ email, memo, quote, from, sns, again, before } = {}) {
  const rows = [FORM.marker];
  if (line(memo)) rows.push(`맡길 주문 업무: ${line(memo)}`);
  if (line(quote)) rows.push(`함께 보낸 견적: ${line(quote)}`);
  rows.push(`들어온 곳: ${KEY.test(String(from || '')) ? from : FROM} · 화면 언어 한국어`);
  if (KEY.test(String(sns || ''))) rows.push(`[SYNK SNS ${sns}]`);
  if (again) {
    const old = String(before || '').trim(), same = !old || old.toLowerCase() === String(email || '').trim().toLowerCase();
    rows.push(`다시 신청: 앞서 ${same ? '같은 이메일' : line(old)}로 보낸 신청을 고쳐 다시 보냄`);
  }
  return rows.join('\n');
}

/** 구글 폼에 보낼 값. 동의한 때만 부른다(check가 먼저 막는다) */
export function payloadOf(v = {}) {
  return new URLSearchParams([[FORM.email, String(v.email || '').trim()], [FORM.type, FORM.typeValue], [FORM.body, bodyOf(v)], [FORM.consent, FORM.consentValue]]);
}

/** 보낸다. 요청이 끝나면 true, 끊기거나 기다려도 끝나지 않으면 false */
export async function ask(v, { send = globalThis.fetch, wait = WAIT_MS } = {}) {
  if (v?.agree !== true) return false;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait);
  try { await send(FORM.action, { method: 'POST', mode: 'no-cors', body: payloadOf(v), signal: stop.signal }); return true; }
  catch { return false; }
  finally { clearTimeout(timer); }
}
