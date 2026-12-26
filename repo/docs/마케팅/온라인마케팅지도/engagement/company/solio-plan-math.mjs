import { SOLIO_BILLING, SOLIO_CREDITS } from './solio-plans.mjs';

const HOUR = 3600000, DAY = 24 * HOUR;
const date = ms => new Date(ms).toISOString().slice(0, 10);

export const kstDay = ms => date(ms + 9 * HOUR);
export const atHour = (day, hour) => Date.parse(day) + (hour - 9) * HOUR;
export const addDays = (day, n) => date(Date.parse(day) + n * DAY);
export const dayDiff = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY;

export function nthDay(anchor, n) {
  const [year, month, day] = anchor.split('-').map(Number);
  // 전달의 말일을 쓰면 짧은 달이 지난 뒤에도 결제일이 앞당겨진다.
  const last = new Date(Date.UTC(year, month + n, 0)).getUTCDate();
  return date(Date.UTC(year, month - 1 + n, Math.min(day, last)));
}

export function refundOf({ price, fromDay, untilDay, paidDay, today, used = 0, review = 0, discount = 0, cancellable = price }) {
  const days = dayDiff(fromDay, untilDay);
  if (!(days > 0)) throw new RangeError('구독 기간을 확인해 주세요.');
  // 결제사가 적은 결제 시각이 서버 시계보다 조금 앞서 다음 날로 넘어간 때에도 셈이 어긋나지 않게, 기준일은 결제한 날과 기간 첫날보다 이르지 않게 둔다
  const day = [paidDay, fromDay].filter(Boolean).reduce((m, d) => (d > m ? d : m), today);
  const elapsed = dayDiff(paidDay, day);
  const whole = elapsed >= 0 && elapsed <= SOLIO_BILLING.full && !used && !discount && !review;
  const left = Math.max(0, dayDiff(day, untilDay) - 1);
  const value = whole ? price : Math.floor(price * left / days) - used * SOLIO_CREDITS.won - discount - review * SOLIO_BILLING.review;
  return { won: Math.max(0, Math.min(value, price, cancellable)), whole };
}
