import { createHash } from 'node:crypto';

const HOUR = 3600000, DAY = 24 * HOUR, KST = 9 * HOUR;
const hours = { 1: [7], 2: [23], 3: [7, 13, 23] };
const midnight = at => Math.floor((at + KST) / DAY) * DAY - KST;
const local = at => new Date(at + KST);
const monday = at => midnight(at) - (local(at).getUTCDay() + 6) % 7 * DAY;

export function spreadMs(user) {
  return createHash('sha256').update(user.toLowerCase()).digest().readUInt32BE(0) % (25 * 60000);
}

// 먼저 계정마다 늦춘 시간을 빼야 예정 시각을 막 지난 때도 앞 회차로 돌아간다.
function schedule(level, at, spread) {
  const base = at - spread, start = level === 1 ? monday(base) : midnight(base);
  const step = level === 1 ? 7 * DAY : DAY;
  const slots = hours[level].map(hour => start + hour * HOUR);
  return {
    slot: slots.findLast(t => t <= base) ?? slots.at(-1) - step,
    next: (slots.find(t => t > base) ?? slots[0] + step) + spread,
  };
}

export function slotAt(level, at, spread = 0) {
  return local(schedule(level, at, spread).slot).toISOString().slice(0, 13);
}

export function nextAt(level, at, spread = 0) {
  return schedule(level, at, spread).next;
}

export function periodKey(per, at) {
  return local(per === 'week' ? monday(at) : at).toISOString().slice(0, per === 'month' ? 7 : 10);
}

export function resumeAt(per, at, spread = 0) {
  const d = local(at);
  const start = per === 'month' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - KST
    : per === 'week' ? monday(at) + 7 * DAY : midnight(at) + DAY;
  return start + 7 * HOUR + spread;
}

export function peakAt(at) {
  const d = local(at), day = d.getUTCDay(), hour = d.getUTCHours();
  return day >= 1 && day <= 5 && ((hour >= 10 && hour < 13) || (hour >= 15 && hour < 19));
}
