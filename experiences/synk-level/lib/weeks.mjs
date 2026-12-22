// 열두 주의 상태(순수 셈). content/weeks.json 하나를 읽는다.
// 정말로 연 주만 열렸다고 말한다. 여는 날이 지났는데 아직 열지 못했으면 날짜를 말하지 않는다.
import { isCalendarDate } from '../../play-common/topik-calendar.mjs';

const STATES = ['open', 'dated', 'building', 'undecided'];

/** 열두 주가 차례대로 있고 상태가 정한 넷 가운데 하나인지 본다. 어긋나면 멈춘다(묶음을 지을 때와 시험에서 걸린다) */
export function readWeeks(raw) {
  if (raw?.version !== 1 || !Array.isArray(raw.weeks) || raw.weeks.length !== 12) throw new Error('weeks.json: 열두 주가 아니다');
  return Object.freeze(raw.weeks.map((w, i) => {
    if (w.week !== i + 1 || !STATES.includes(w.state)) throw new Error(`weeks.json: ${i + 1}주가 어긋난다`);
    if (w.state === 'dated' && !isCalendarDate(w.opens)) throw new Error(`weeks.json: ${i + 1}주의 여는 날이 없다`);
    if (['open', 'dated'].includes(w.state) && !/^u\d{2}$/.test(w.unit ?? '')) throw new Error(`weeks.json: ${i + 1}주의 단원이 없다`);
    return Object.freeze({ week: w.week, state: w.state, opens: w.state === 'dated' ? w.opens : null, unit: w.unit ?? null });
  }));
}

/**
 * 오늘 보이는 과정. open은 지금 열린 주의 수, soon은 곧 열 주의 수, opens는 그 주를 여는 날(없으면 null),
 * from은 계획을 세기 시작하는 날이다. 아직 아무 주도 안 열렸으면 여는 날부터, 열렸으면 오늘부터 센다.
 */
export function courseOf(weeks, now) {
  const open = weeks.filter((w) => w.state === 'open').length;
  const dates = weeks.filter((w) => w.state === 'dated' && w.opens >= now).map((w) => w.opens).sort();
  const opens = dates[0] ?? null;
  return { open, soon: opens ? weeks.filter((w) => w.opens === opens).length : 0, opens, from: !open && opens ? opens : now };
}
