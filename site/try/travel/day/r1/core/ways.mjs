/* 장소 사이의 길. 진짜 길 자료가 오기 전까지 쓰는 자리 모듈이라 이름과 꼴만 맞고 값은 직선 거리 어림이다 */
import { PLACE } from './places.mjs';
const KX = 88.2, KY = 110.98, km = (a, b) => Math.hypot((a.lat - b.lat) * KY, (a.lon - b.lon) * KX);
export const credit = '';
export const approx = true;
export async function load() { return true; }
export function how(a, b) { const d = km(PLACE[a], PLACE[b]); return d < 1.5 ? 'walk' : d > 2.6 ? 'subway' : 'bus'; }
export function minutes(a, b) {
  if (a === b) return 0;
  const d = km(PLACE[a], PLACE[b]), kind = how(a, b);
  return kind === 'walk' ? Math.max(2, Math.round(d * 1.3 / 4 * 60)) : kind === 'bus' ? Math.round(9 + d * 3.4) : Math.round(14 + d * 2.2);
}
export function path(a, b) {
  const p = PLACE[a], q = PLACE[b], line = [[p.lon, p.lat], [q.lon, q.lat]], m = minutes(a, b), kind = how(a, b);
  return { minutes: m, meters: Math.round(km(p, q) * 1300), legs: [kind === 'walk' ? { kind, minutes: m, meters: Math.round(km(p, q) * 1300), line, stairs: 0, from: p.name, to: q.name } : { kind: 'bus', minutes: m, approx: true, path: line }] };
}
/* 지금 선 자리에서 b까지 */
export function near([lon, lat], b) { const d = km({ lon, lat }, PLACE[b]); return { minutes: Math.max(1, Math.round(d < 1.5 ? d * 1.3 / 4 * 60 : 14 + d * 2.2)), meters: Math.round(d * 1300), approx: true, legs: [] }; }
