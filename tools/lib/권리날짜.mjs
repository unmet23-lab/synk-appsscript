// 권리 점검 도구(패러디권리규칙 · 인물권리원장규칙) 공용 날짜 해석. 순수 함수만.
// - 달력에 없는 날(2026-11-31, 2026-02-30)은 JS Date의 자동 이월로 통과시키지 않는다.
// - 시간대가 없는 날짜·시각은 한국 시각(+09:00)으로 읽는다.
// - 날짜만 적힌 값은 쓰임에 따라 한국 날짜의 시작(사건이 일어난 날) 또는 끝(만료일·기준일)으로 읽는다.

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/;

export const KST_OFFSET = '+09:00';

/** 연·월·일이 실제 달력에 있는 날인지 본다(윤년 포함). */
export function isRealCalendarDate(y, m, d) {
  if (![y, m, d].every(Number.isInteger)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** 'YYYY-MM-DD'만 받는다. 달력에 없는 날이면 null. */
export function parseDateOnly(s) {
  if (typeof s !== 'string') return null;
  const m = DATE_ONLY.exec(s.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return isRealCalendarDate(y, mo, d) ? { y, m: mo, d, text: `${m[1]}-${m[2]}-${m[3]}` } : null;
}

/**
 * 날짜 또는 ISO 날짜·시각을 Date로 엄격하게 읽는다.
 * @param {string} s
 * @param {{ dateOnly?: 'start'|'end', allowTime?: boolean }} opts
 *   dateOnly: 날짜만 적힌 값을 한국 날짜의 시작(start, 00:00:00.000 KST) 또는 끝(end, 23:59:59.999 KST)으로 읽는다.
 *   allowTime: false면 'YYYY-MM-DD'만 받는다.
 * @returns {Date|null}
 */
export function parseRightsDate(s, { dateOnly = 'start', allowTime = true } = {}) {
  if (typeof s !== 'string') return null;
  const str = s.trim();
  const only = parseDateOnly(str);
  if (only) {
    const time = dateOnly === 'end' ? 'T23:59:59.999' : 'T00:00:00.000';
    return new Date(`${only.text}${time}${KST_OFFSET}`);
  }
  if (!allowTime) return null;
  const m = DATE_TIME.exec(str);
  if (!m) return null;
  const [y, mo, d, hh, mi] = [m[1], m[2], m[3], m[4], m[5]].map(Number);
  const ss = m[6] === undefined ? 0 : Number(m[6]);
  if (!isRealCalendarDate(y, mo, d) || hh > 23 || mi > 59 || ss > 59) return null;
  let zone = m[8] ?? KST_OFFSET;
  if (zone !== 'Z') {
    const z = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
    if (!z || Number(z[2]) > 14 || Number(z[3]) > 59) return null;
    zone = `${z[1]}${z[2]}:${z[3]}`;
  }
  const frac = m[7] === undefined ? '000' : m[7].padEnd(3, '0');
  const out = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${String(ss).padStart(2, '0')}.${frac}${zone}`);
  return Number.isNaN(out.getTime()) ? null : out;
}
