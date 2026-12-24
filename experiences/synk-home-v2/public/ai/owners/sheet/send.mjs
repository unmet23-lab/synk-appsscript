/* 「오늘 세 가지」 접수: 적은 한 장과 메일 주소를 홈페이지 문의 양식으로 보낸다.
 * 보내는 길, 양식 칸, 유형, 동의 글, 이메일 확인은 솔리오 상담(shift/solio/ask.mjs)의 것을 그대로 쓴다. 회사 문의 접수가 같은 글로 읽는다.
 * 받는 쪽: tools/문의답장/핵심.mjs가 첫 줄 표시로 이 문의를 알아보고 세 가지를 쓴다. 첫 줄 표시와 줄 이름은 받는 쪽과 함께 고친다.
 * 첫 줄 이름이 「이름」이 아니라 「가게 이름」인 까닭: 받는 쪽은 「이름:」 줄을 사람 이름으로 보고 답장에서 지운다. */
import { FORM, WAIT_MS, validEmail, snsFrom } from '../../../shift/solio/ask.mjs';
import { LINES, cleanSheet, countLines } from './shop-sheet.mjs';

export { validEmail, snsFrom };
export const MARKER = '[오늘 세 가지]';
export const FROM = 'sheet';
/** 세 가지를 쓰는 데 꼭 있어야 하는 줄. 나머지는 비어 있어도 보낸다 */
export const NEED = Object.freeze(['name', 'goods']);

const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const fromKey = (search) => {
  const raw = String(new URLSearchParams(search || '').get('from') || '').trim().toLowerCase();
  return KEY.test(raw) ? raw : FROM;
};
const flat = (v) => String(v ?? '').split('\n').map(x => x.trim()).filter(Boolean).join(' / ');

/** 문의 내용 */
export function bodyOf({ sheet, from, sns, again } = {}) {
  const s = cleanSheet(sheet), rows = [MARKER];
  for (const l of LINES) if (s[l.id]) rows.push(`${l.id === 'name' ? '가게 이름' : l.label}: ${flat(s[l.id])}`);
  // 메뉴에 외국어가 섞여도 한국어로 답하게 마지막에 적는다
  rows.push(`들어온 곳: ${KEY.test(String(from || '')) ? from : FROM} · 화면 언어 한국어 · 한국어로 답장`);
  if (KEY.test(String(sns || ''))) rows.push(`[SYNK SNS ${sns}]`);
  if (again) rows.push('다시 보냄: 앞서 보낸 한 장을 고쳐 다시 보냄');
  return rows.join('\n');
}

/** 보내기 전 확인. 맞으면 null, 아니면 'need' | 'email' | 'agree' */
export function check({ sheet, email, agree } = {}) {
  const s = cleanSheet(sheet);
  if (!countLines(s) || NEED.some(id => !s[id])) return 'need';
  if (!validEmail(email)) return 'email';
  if (agree !== true) return 'agree';
  return null;
}

export function payloadOf(v = {}) {
  return new URLSearchParams([[FORM.email, String(v.email || '').trim()], [FORM.type, FORM.typeValue], [FORM.body, bodyOf(v)], [FORM.consent, FORM.consentValue]]);
}

/** 요청이 끝나면 true, 끊기거나 기다려도 끝나지 않으면 false. 동의하지 않았거나 빠진 것이 있으면 보내지 않는다 */
export async function send(v, { post = globalThis.fetch, wait = WAIT_MS } = {}) {
  if (check(v)) return false;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait);
  try { await post(FORM.action, { method: 'POST', mode: 'no-cors', body: payloadOf(v), signal: stop.signal }); return true; }
  catch { return false; }
  finally { clearTimeout(timer); }
}
