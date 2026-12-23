// 발표일 하나에서 화면에 보일 답을 짓는다. 오늘은 늘 밖에서 받는다('YYYY-MM-DD', 한국 날짜).
// 셈은 engine.mjs(앱과 같은 computeKeepLevel4 · keep4Plan)에 맡기고, 여기서는 시험장 바꾸기와 달력에 넣을 날만 정한다.
import { keepInput, keep4Plan, addDays } from './engine.mjs';

export const SITES = Object.freeze(['kr', 'mn']);
/** 12월 24일 전의 화면이 부르던 이름. 새 판을 올린 뒤 10분쯤 브라우저에 남은 옛 화면이 깨지지 않게 두고, 다음에 고칠 때 지운다. */
export const reserveUrl = lang => `/reserve/?from=topik-expiry&lang=${lang}`;

/** 몽골 시험장 날짜가 확인된 회차가 하나라도 있는가. */
export const hasMongolia = calendar => Boolean(calendar?.pbt?.some(row => row.abroadMN));

/**
 * 고른 시험장의 날짜로 바꾼 달력. 발표일은 국내와 같다. 몽골은 날짜가 확인된 회차만 남긴다.
 * 아직 치르지 않았는데 몽골 날짜를 모르는 첫 회차의 발표 전날까지만 「모두 안다」고 본다. 그 뒤를 시험이 없다고 말하지 않게.
 */
export function calendarFor(calendar, site, today) {
  if (site !== 'mn' || !calendar?.pbt) return calendar ?? null;
  const unknown = calendar.pbt.filter(row => !row.abroadMN && row.exam >= today).map(row => addDays(row.announce, -1));
  return { ...calendar, coveredUntil: [calendar.coveredUntil, ...unknown].sort()[0], pbt: calendar.pbt.filter(row => row.abroadMN).map(({ abroadMN, ...row }) => ({
    ...row, registerStart: abroadMN.receiptStart, registerEnd: abroadMN.receiptEnd, exam: abroadMN.exam, source: abroadMN.source, checkedAt: abroadMN.checked,
  })) };
}

/** 달력에 넣을 날. 오늘과 지난 날은 넣지 않으므로 이미 끝난 성적이면 하나도 없다. */
export function calendarDays(plan, today) {
  if (!plan?.ok) return [];
  const row = plan.recommended;
  return [
    ...(row ? [
      { kind: 'registerSoon', day: addDays(row.registerStart, -3), round: row.round },
      { kind: 'registerStart', day: row.registerStart, round: row.round },
      { kind: 'registerEnd', day: row.registerEnd, round: row.round },
    ] : []),
    { kind: 'check', day: plan.checkFrom },
    { kind: 'expires', day: plan.expires },
  ].filter(x => x.day > today).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/**
 * answer({ value, partial, today, calendar, site })
 * calendar: undefined = 아직 읽는 중, null = 읽지 못함.
 * → { kind: 'empty' | 'partial' | 'future' | 'date' } 또는
 *   { kind: 'ok' | 'ended', expires, checkFrom, phase, lastDay, loading, round, notice, home, days }
 */
export function answer({ value = '', partial = false, today, calendar, site = 'kr' }) {
  const kind = keepInput(value, today, { partial });
  if (kind !== 'ok') return { kind };
  const at = hasMongolia(calendar) && site === 'mn' ? 'mn' : 'kr';
  const table = calendarFor(calendar, at, today);
  const plan = keep4Plan({ announced: value, calendar: table, today });
  const row = plan.recommended && table.pbt.find(r => r.round === plan.recommended.round);
  const loading = calendar === undefined && !plan.ended;
  return {
    kind: plan.ended ? 'ended' : 'ok', site: at, expires: plan.expires, checkFrom: plan.checkFrom, phase: plan.keep.phase,
    lastDay: plan.expires === today, loading, notice: loading ? null : plan.notice, home: plan.home, coveredUntil: plan.coveredUntil,
    round: row ? { ...plan.recommended, source: row.source, checkedAt: row.checkedAt } : null,
    days: loading ? [] : calendarDays(plan, today),
  };
}

/** 내려받기를 못 하는 앱 안 창(Instagram · Facebook · KakaoTalk · LINE). */
export const inAppWindow = userAgent => /Instagram|FBAN|FBAV|KAKAOTALK|\bLine\//i.test(String(userAgent ?? ''));

/** 주소 조각(#mn)이 먼저고, 없으면 기기 언어, 그것도 없으면 영어. */
export function pickLang(hash, languages) {
  const known = tag => ['ko', 'en', 'mn'].find(lang => lang === String(tag ?? '').trim().toLowerCase().split(/[-_]/)[0]);
  const fromHash = /^#(ko|en|mn)$/i.exec(String(hash ?? ''));
  if (fromHash) return fromHash[1].toLowerCase();
  for (const tag of languages ?? []) if (known(tag)) return known(tag);
  return 'en';
}
