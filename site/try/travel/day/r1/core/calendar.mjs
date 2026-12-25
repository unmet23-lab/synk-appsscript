/* 서울의 날짜와 공휴일. 날짜는 '2026-12-26' 꼴의 글로 다루고, 기기의 시간대와 상관없이 서울 시각으로 센다.
   공휴일은 우주항공청이 낸 2026년과 2027년 월력요항에서 옮겼고 대체공휴일까지 들어 있다(2026-12-25에 확인).
   임시공휴일이 새로 정해지면 아래 표에 한 줄을 더한다 */
export const through = '2027-12-31';

/* 날짜: [이름, 갈래, 명절 당일인가]. 앞뒤 연휴에는 여는 곳이 많아 당일과 갈라 둔다 */
const HOLIDAYS = {
  '2026-12-25': ['성탄절', 'red', false],
  '2027-01-01': ['새해 첫날', 'newyear', true],
  '2027-02-06': ['설 연휴', 'seollal', false],
  '2027-02-07': ['설날', 'seollal', true],
  '2027-02-08': ['설 연휴', 'seollal', false],
  '2027-02-09': ['설날 대체공휴일', 'seollal', false],
  '2027-03-01': ['삼일절', 'red', false],
  '2027-05-01': ['노동절', 'red', false],
  '2027-05-03': ['노동절 대체공휴일', 'red', false],
  '2027-05-05': ['어린이날', 'red', false],
  '2027-05-13': ['부처님오신날', 'red', false],
  '2027-06-06': ['현충일', 'red', false],
  '2027-07-17': ['제헌절', 'red', false],
  '2027-07-19': ['제헌절 대체공휴일', 'red', false],
  '2027-08-15': ['광복절', 'red', false],
  '2027-08-16': ['광복절 대체공휴일', 'red', false],
  '2027-09-14': ['추석 연휴', 'chuseok', false],
  '2027-09-15': ['추석', 'chuseok', true],
  '2027-09-16': ['추석 연휴', 'chuseok', false],
  '2027-10-03': ['개천절', 'red', false],
  '2027-10-04': ['개천절 대체공휴일', 'red', false],
  '2027-10-09': ['한글날', 'red', false],
  '2027-10-11': ['한글날 대체공휴일', 'red', false],
  '2027-12-25': ['성탄절', 'red', false],
  '2027-12-27': ['성탄절 대체공휴일', 'red', false],
};

const noon = (date, days = 0) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12));
};

/* 일요일 0에서 토요일 6까지 */
export const weekday = date => noon(date).getUTCDay();

export const plus = (date, days) => noon(date, days).toISOString().slice(0, 10);

export function now(at = Date.now()) {
  const seoul = new Date(at + 9 * 3600e3);
  return { date: seoul.toISOString().slice(0, 10), minute: seoul.getUTCHours() * 60 + seoul.getUTCMinutes() };
}

export function holiday(date) {
  const row = HOLIDAYS[date];
  return row ? { name: row[0], kind: row[1], day: row[2] } : null;
}
