// 「공식 안내와 하루 두 번 대조해요」 줄(2026-11-27, docs/디자인/PATH_유학앱_20261120/자료갱신_설계.md 「화면」).
// 날짜는 그 화면에 실린 항목의 확인일(checkedAt) 가운데 가장 이른 날이다. 원문을 못 받아 확인일이 오르지 않은 항목이 있으면
// 그 날이 그대로 보인다(설계 검토 D5). 가장 이른 확인일이 어제(한국 날짜)보다 이르면 「하루 두 번」을 말하지 않는다.
// 순수 함수만 둔다(창, DOM, 저장소를 쓰지 않는다).
import { monthDay } from './channel-data.mjs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000;

/** 한국 날짜로 오늘과 그날 사이의 날 수(그날이 오늘이면 0). */
const daysAgo = (date, now) => Math.floor((now + 9 * 3600000) / DAY) - Date.parse(date + 'T00:00:00Z') / DAY;

/** 항목들의 확인일 범위. 확인일이 없으면 null. */
export function checkedRange(items) {
  const dates = (items || []).map((x) => x && x.checkedAt).filter((d) => typeof d === 'string' && DATE_RE.test(d)).sort();
  return dates.length ? { oldest: dates[0], newest: dates[dates.length - 1] } : null;
}

/**
 * 화면 한 줄의 글({ ko, en }). 항목이 없으면 null.
 * fresh: 가장 이른 확인일이 어제나 오늘 → 「하루 두 번 대조해요」와 그 날. 아니면 가장 오래된 확인일만 말한다.
 */
export function freshText(items, now = new Date()) {
  const r = checkedRange(items);
  if (!r) return null;
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const year = Number(new Date(t + 9 * 3600000).toISOString().slice(0, 4));
  const ko = monthDay(r.oldest, false, year), en = monthDay(r.oldest, true, year);
  if (daysAgo(r.oldest, t) <= 1) {
    const same = r.oldest === r.newest;
    return {
      fresh: true,
      ko: `공식 안내와 하루 두 번 대조해요. 이 목록의 자료는 모두 ${ko}${same ? '에' : ' 이후에'} 다시 확인했어요.`,
      en: `We check these against the official sources twice a day. Everything in this list was rechecked ${same ? 'on' : 'on or after'} ${en}.`
    };
  }
  return {
    fresh: false,
    ko: `이 목록에서 가장 오래전에 확인한 자료는 ${ko}에 확인했어요.`,
    en: `The oldest check in this list is from ${en}.`
  };
}
