// 시험까지 하루 몇 분인지(순수 셈). 날짜는 모두 'YYYY-MM-DD' 글이고, 오늘은 한국 날짜다.
// 4급 과정은 열두 주, 15분짜리 공부 288개, 72시간이다. 공부하는 날은 일요일을 뺀 날이다.
export const COURSE = Object.freeze({ blocks: 288, weeks: 12, minutes: 15, least: 2, most: 6 });
const DAY = 86_400_000;
const ms = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (ymd, n) => new Date(ms(ymd) + n * DAY).toISOString().slice(0, 10);
export const weekday = (ymd) => new Date(ms(ymd)).getUTCDay();
/** 한국 날짜로 오늘 */
export const today = (now = Date.now()) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
/** 기기의 날짜로 오늘. 하루의 칸과 쉬는 날은 사는 곳의 날짜로 센다. 한국 날짜로 세면 몽골에서는 밤 11시에 칸이 비워진다 */
export const localDay = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
/** 과정이 열리기 전에 정한 계획은 여는 날부터 센다 */
export const startDay = (now, opens) => (now < opens ? opens : now);

/** 시작한 날부터 시험 전날까지 일요일을 뺀 날 수 */
export function studyDays(start, exam) {
  let n = 0;
  for (let t = ms(start), end = ms(exam); t < end; t += DAY) if (new Date(t).getUTCDay() !== 0) n += 1;
  return n;
}

/** 시작한 날과 시험일 → 하루 분량. fits가 거짓이면 하루 여섯 개(90분)로도 모자라 권하지 않는다 */
export function planOf(start, exam, left = COURSE.blocks) {
  const days = studyDays(start, exam);
  if (!days) return { days: 0, blocks: null, minutes: null, fits: false, full: null };
  const need = Math.ceil(left / days);
  const blocks = Math.max(COURSE.least, need);
  if (need > COURSE.most) return { days, blocks: need, minutes: need * COURSE.minutes, fits: false, full: null };
  return { days, blocks, minutes: blocks * COURSE.minutes, fits: true, full: fullDay(start, Math.ceil(left / blocks)) };
}

/** 공부하는 날 n번째 날짜(1부터). 셈과 시험에만 쓰고 화면에는 적지 않는다: 열두 주가 다 열리기 전에는 끝나는 날을 말하지 않는다 */
export function fullDay(start, n) {
  let t = ms(start), k = 0;
  for (;;) { if (new Date(t).getUTCDay() !== 0) { k += 1; if (k >= n) return new Date(t).toISOString().slice(0, 10); } t += DAY; }
}

/** 고를 시험 셋(시작한 날보다 뒤의 가까운 차례)과 저마다의 하루 분량. 권하는 것은 90분 안에 들고 한국 접수가 끝나지 않은 첫 시험이다. 접수가 끝난 시험도 이미 접수한 사람이 고를 수 있게 셋 안에 그대로 둔다.
 *  공부는 사는 곳의 날짜(now)로 세지만 접수는 한국 날짜(korea)로 끝난다 */
export function choicesOf({ now, opens, rounds, left = COURSE.blocks, korea = today() }) {
  const start = startDay(now, opens);
  const list = rounds.filter((r) => r.exam > start).slice(0, 3).map((r) => ({ round: r.round, exam: r.exam, registerStart: r.registerStart, registerEnd: r.registerEnd, ...planOf(start, r.exam, left) }));
  return { start, list, pick: (list.find((r) => r.fits && r.registerEnd >= korea) ?? list.find((r) => r.fits))?.round ?? null };
}
