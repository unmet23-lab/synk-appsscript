/* 하루를 언제 시작하고 마칠 수 있는가, 그리고 켜 둔 채 시간이 흐르면 어디로 옮기는가 */
import { now, plus } from './calendar.mjs';

/* 시각은 30분 자리마다 고른다. 시작은 6시부터 22시까지, 끝은 다음 날 2시까지고, 그 사이는 적어도 한 시간이다 */
export const STEP = 30, FIRST = 360, LATEST = 1320, END = 1560, LEAST = 60;
/* 이만큼까지는 지난 것으로 보지 않는다 */
export const GRACE = 10;

/* 저녁 여섯 시가 지났으면 내일 하루를 먼저 짠다 */
export const firstDay = ({ date, minute } = now()) => minute > 1080 ? plus(date, 1) : date;
/* 지금 나서서 닿을 수 있는 가장 이른 시작 */
export const soon = ({ minute } = now()) => Math.ceil((minute + 20) / STEP) * STEP;
/* 오늘이 아직 하루를 시작할 수 있는 날인가 */
export const early = at => soon(at) <= LATEST;

/* 지금이 그 날짜의 몇 분째인가. 자정을 넘긴 새벽은 앞날에 이어 센다. 아직 그날이 아니면 음수, 다 지났으면 아주 큰 수다 */
export function since(date, at = now()) {
  if (at.date === date) return at.minute;
  if (at.date === plus(date, 1) && at.minute < 360) return at.minute + 1440;
  return at.date < date ? -1 : 9999;
}

/* 고르시던 사이에 지난 날짜와 시작 시각을 앞으로 옮긴 답지. 그대로 두어도 되면 null이다.
   남은 시간이 한 시간도 안 되면 시각은 그대로 두고 다음 날로 옮긴다 */
export function forward(t, at = now()) {
  if (t.date > at.date || (t.date === at.date && t.from >= at.minute - GRACE)) return null;
  const date = t.date < at.date ? firstDay(at) : at.date, from = date === at.date ? Math.max(t.from, soon(at)) : t.from;
  return from > LATEST || t.to - from < LEAST ? { ...t, date: plus(at.date, 1) } : { ...t, date, from };
}
