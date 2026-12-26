/* 숫자를 적는 칸의 쉼표. 첫 문의 카드(solio-today-ask-view.mjs)와 답장의 값 칸(solio-today-reply-view.mjs)이 같이 쓴다 */
export const comma = v => digits(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/* 칸에 보일 글. 숫자로 읽지 못한 말은 적으신 그대로 둔다. 말없이 지우면 무엇을 적으셨는지 사라진다 */
export const shown = v => comma(v) || String(v ?? '');

/* 칸에 적으신 글을 숫자로 읽는다. 「4만5천」, 「3만8천원」, 「4.5만」에서 숫자만 남기면 45나 38이 되므로 만, 천, 백은 셈한다. 끝에 하나만 적으신 수는 바로 아래 자리다(「4만5」는 4만5천).
   하나로 읽지 못하는 말이면 비워 둔다(「3~4만」, 「4,5만」, 만 없이 적으신 「4.5」). 숫자만 골라 남기면 34만이나 45만이 된다. 세 자리마다 찍은 점(「45.000」)은 쉼표로 본다.
   띄어 적은 두 수나 「원」 뒤에 이어진 수도 한 값이 아니다. 빈칸과 「원」부터 지우면 「45000원 2개」가 450,002가 된다 */
const UNIT = /[억만천백]/, APART = /원\s*\d|\d\s+\d/, RANGE = /^(?:대|부터|까지|에서|이상|이하|미만|초과|안팎|내외|전후|넘|보다|더|덜|추가|할인|세일|빼|뺀|깎|안[되돼])/;
export function digits(v) {
  const said = String(v ?? '').normalize('NFKC'), raw = said.replace(/[\s원]/g, '').replace(/^[약₩\\]+|(?:정도|쯤|가량|짜리)$/g, '').replace(/,$/, ''), s = raw.replace(/,/g, '');
  if (APART.test(said) || (raw.match(/[\d,]+/g) || []).some(x => x.includes(',') && !/^\d{1,3}(?:,\d{3})+$/.test(x))) return '';
  if (!UNIT.test(s)) { const m = /^(\d{1,3}(?:\.\d{3})+|\d+)\.?((?:[^\da-z.~%-][^\d]*)?)$/i.exec(s); return m && !RANGE.test(m[2]) ? m[1].replace(/\./g, '').replace(/^0+(?=\d)/, '') : ''; }
  const m = /^(?:(\d{0,5}(?:\.\d{1,4})?)만)?(?:(\d?(?:\.\d{1,3})?)천)?(?:(\d?)백)?(\d{0,4})(?:이?요|입니다|이에요|예요)?$/.exec(s), of = (n, unit) => (n === undefined ? 0 : n === '' ? unit : Number(n) * unit);
  if (!m || /\.\d+만./.test(s)) return '';
  return String(Math.round(of(m[1], 10000) + of(m[2], 1000) + of(m[3], 100) + Number(m[4] || 0) * (m[4].length === 1 ? (m[3] !== undefined ? 10 : m[2] !== undefined ? 100 : 1000) : 1)));
}

/* 세 자리마다 쉼표를 찍는다. 커서는 뒤에서 센 자리에 두고, 쉼표에 닿으면 그 앞에 둔다(뒤쪽을 지우던 중이면 뒤에). 그래야 쉼표를 넘어 계속 지워진다 */
export function tidy(input, how) {
  const raw = input.value, tail = raw.endsWith('원') ? '원' : '', body = tail ? raw.slice(0, -1) : raw;
  // 숫자와 쉼표만 있거나 끝에 「원」까지 적으셨을 때 고쳐 찍는다. 다른 글자가 섞였거나 쉼표를 손으로 찍으시는 중이면 다 적으실 때까지 그대로 둔다. 「4.5만」을 적는 중에 점부터 지우면 45만이 된다. 칸을 떠나시면 숫자로 바꿔 보인다(settle)
  if (/[^\d,]/.test(body) || /^insert/.test(how || '') && /,\d{0,2}(?:,|$)/.test(body)) return;
  const next = comma(body.replace(/,/g, '')) + tail;
  if (raw === next) return;
  const after = raw.slice(input.selectionStart ?? raw.length), back = after.replace(/[^\d]/g, '').length;
  input.value = next;
  let i = next.length - (tail && after ? 1 : 0);
  for (let left = back; left > 0 && i > 0; i--) if (/\d/.test(next[i - 1])) left--;
  if (next[i - 1] === ',' && how !== 'deleteContentForward') i--;
  try { input.setSelectionRange(i, i); } catch { /* 커서를 옮기지 못하는 칸이면 끝에 둔다 */ }
}
export function settle(input) {
  const next = comma(input.value);
  if (next && next !== input.value) input.value = next;
}
