// 2026-11-30 재확인: 지금 자료에 적힌 출처 주소를 모두 모은다(장소별 · 중복 없이).
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const { SOURCES, TRAVEL_PLACES } = await import(pathToFileURL(path.join(root, 'places-v2.mjs')).href);
const { REAL_PLACES, REAL_CONDITION_CALENDAR } = await import(pathToFileURL(path.join(root, 'real-places.mjs')).href);
const { REAL_COURSE_RECHECKS, REAL_COURSE_PERIODS } = await import(pathToFileURL(path.join(root, 'real-course-data.mjs')).href);
const urls = new Map();
const add = (u, who) => { if (typeof u !== 'string' || !/^https?:/.test(u)) return; if (!urls.has(u)) urls.set(u, new Set()); urls.get(u).add(who); };
const walk = (v, who, key = '') => {
  if (Array.isArray(v)) v.forEach(x => walk(x, who, key));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, who, k);
  else if (typeof v === 'string' && /url$/i.test(key)) add(v, who);
};
for (const s of SOURCES) { add(s.url, s.id); add(s.coordinateSourceUrl, s.id); }
for (const p of [...REAL_PLACES, ...TRAVEL_PLACES]) walk(p, p.id);
add(REAL_CONDITION_CALENDAR.sourceUrl, 'calendar');
for (const r of REAL_COURSE_RECHECKS) for (const u of r.sourceUrls ?? []) add(u, r.placeId);
for (const r of REAL_COURSE_PERIODS) add(r.sourceUrl, r.id);
const out = [...urls].map(([u, w]) => ({ url: u, who: [...w].join(',') }));
console.log(JSON.stringify(out, null, 1));
