// 참여그래픽 시간표 — 장면 차례는 plan.ts, 문구는 copy.ts, 편 내용은 config.ts(새편.mjs가 찍는다).
// 한글 획순은 src/film/hangul.ts(손글씨이름 틀과 같은 11,172음절 엔진 — 새편.mjs가 docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/film/에서 복사한다).
import { nameStrokes } from '../film/hangul';
import { at, fr, len } from '../film/timeline';
import type { Timed } from '../film/timeline';
import { CONFIG } from './config';
import { INTERACTIVE_COPY } from './copy';
import type { Lang, PlayCopy, PlayFormat } from './copy';
import { SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920, 오른쪽 SNS 단추 안전선 x <= 908, 위 y >= 150, 아래 y <= 1580
export const SAFE = { left: 72, right: 908, top: 150, bottom: 1580 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 색 — 순수 흑 ↔ 에디토리얼 종이, 글은 순백 · 순흑 단색, 포인트 #E11D48는 시간(진행 줄 · 3초 막대)과 생일한국이름 예시 칸 표시에만
export const INK = '#0A0A0A';
export const PAPER = '#FAF8F4';
export const WHITE = '#FFFFFF';
export const ACCENT = '#E11D48';

const copyTable = INTERACTIVE_COPY[CONFIG.format as PlayFormat];
if (!copyTable || !copyTable[CONFIG.lang as Lang]) throw new Error(`copy.ts에 없는 포맷 · 언어: ${CONFIG.format} · ${CONFIG.lang}`);
export const COPY: PlayCopy = copyTable[CONFIG.lang as Lang];
const plan = SCENE_PLAN[CONFIG.format];
if (!plan) throw new Error(`plan.ts에 없는 포맷: ${CONFIG.format}`);

const dayIndex = (() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(CONFIG.slotDate);
  return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : 0;
})();
const START = ((((typeof CONFIG.theme === 'number' ? Math.trunc(CONFIG.theme) : dayIndex) % 2) + 2) % 2);

export type Scene = { i: number; kind: SceneKind; from: number; to: number; dark: boolean };
let cursor = 0;
export const SCENES: Scene[] = plan.map((s, i) => {
  const out = { i, kind: s.kind, from: cursor, to: cursor + s.sec, dark: (i + START) % 2 === 0 };
  cursor += s.sec;
  return out;
});
export const TOTAL = Math.round(cursor * 100) / 100;
export const TOTAL_FRAMES = fr(TOTAL);
export const sceneOf = (kind: SceneKind) => SCENES.find((s) => s.kind === kind) ?? null;

// 생일한국이름 표 — monthPairs(두 달 묶음 성 6칸) · dayDigits(끝자리 이름 10칸)가 있으면 그것을, 없으면 옛 months 12칸 · days 31칸을 쓴다
const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
const slotMD = (() => {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(CONFIG.slotDate);
  return m ? { month: Number(m[1]), day: Number(m[2]) } : { month: 1, day: 1 };
})();
export const MONTH_PAIRS = CONFIG.monthPairs && CONFIG.monthPairs.length ? CONFIG.monthPairs : null;
export const DAY_DIGITS = CONFIG.dayDigits && CONFIG.dayDigits.length ? CONFIG.dayDigits : null;
/** 그 달이 든 성 칸 번호 — 칸 이름(01 · 07)의 숫자로 찾고, 못 찾으면 두 달 묶음 차례((월 - 1) % 칸 수) */
const monthPick = (month: number) => {
  if (!MONTH_PAIRS) return month - 1;
  const k = MONTH_PAIRS.findIndex((c) => (c.label.match(/\d+/g) || []).map(Number).indexOf(month) >= 0);
  return k >= 0 ? k : (month - 1) % MONTH_PAIRS.length;
};
/** 그 날의 끝자리 이름 칸 번호 — digit로 찾고, 못 찾으면 (날 - 1) % 칸 수(1 · 2 … 9 · 0 차례) */
const dayPick = (day: number) => {
  if (!DAY_DIGITS) return day - 1;
  const k = DAY_DIGITS.findIndex((c) => c.digit === String(day % 10));
  return k >= 0 ? k : (day - 1) % DAY_DIGITS.length;
};
// 예시 생일 — config.example이 있으면 그 값(읽기 · 뜻까지), 없으면 슬롯 날짜의 달 · 날로 표에서 고른다
export type ExampleView = { month: number; day: number; family: string; given: string; name: string; familyReading: string; givenReading: string; reading: string; meaning: string; monthPick: number; dayPick: number };
export const EXAMPLE: ExampleView = (() => {
  const ex = CONFIG.example;
  const month = ex ? ex.month : slotMD.month;
  const day = ex ? ex.day : slotMD.day;
  const mp = monthPick(month);
  const dp = dayPick(day);
  const mc = MONTH_PAIRS ? MONTH_PAIRS[mp] : null;
  const dc = DAY_DIGITS ? DAY_DIGITS[dp] : null;
  const family = ex ? ex.surnameKo : mc ? mc.ko : CONFIG.months[month - 1] ?? '';
  const given = ex ? ex.givenKo : dc ? dc.ko : CONFIG.days[day - 1] ?? '';
  const familyReading = mc && mc.ko === family ? mc.reading : '';
  const givenReading = dc && dc.ko === given ? dc.reading : '';
  const reading = ex ? ex.reading : familyReading && givenReading ? `${familyReading} ${givenReading}` : '';
  const meaning = ex ? ex.meaning : dc ? dc.meaning : '';
  return { month, day, family, given, name: `${family}${given}`, familyReading, givenReading, reading, meaning, monthPick: mp, dayPick: dp };
})();
export const EXAMPLE_DATE = `${pad(EXAMPLE.month)} · ${pad(EXAMPLE.day)}`;

// 한글 글귀 획 — 한 줄에 다 들어가면 한 줄(낱말 사이 칸 넓힘), 아니면 낱말마다 한 줄.
// 어절은 자르지 않는다 — 획순과 완성 문구(KOREAN_TEXT)가 어절 전체로 같다(2026-12-09 GB11). 총 음절 수만 MAX_SYL로 막는다.
const HANGUL = /[가-힣]/;
const GAP = 14;
export const MAX_SYL = 24;
// 낱말마다 한 줄로 쓸 때 글귀 전체 높이 상한(세 줄 × 최대 180px 칸 × 줄 간격 1.22 — 넷 이상이면 칸을 줄여 이 안에 넣는다)
const MAX_H = 3 * 180 * 1.22;
export type Phrase = { strokes: Timed[]; sylX: number[]; sylY: number[]; s: number; end: number };
const strokeDur = (d: string) => Math.min(0.2, Math.max(0.08, len(d) / 1350));
const moveDur = (a: string, b: string) => {
  const p = at(a, 1), q = at(b, 0);
  return Math.min(0.11, Math.max(0.04, Math.hypot(q[0] - p[0], q[1] - p[1]) / 3000));
};
export const phrase = (text: string, cy: number, start: number, budget: number, maxS = 180): Phrase | null => {
  const words = text.split(/\s+/).map((w) => [...w].filter((c) => HANGUL.test(c)).join('')).filter(Boolean);
  if (!words.length) return null;
  const chars = words.reduce((n, w) => n + w.length, 0);
  if (chars > MAX_SYL) throw new Error(`한글 글귀는 ${MAX_SYL}음절 이하여야 합니다(${chars}음절): ${text}`);
  const space = (s: number) => s * 0.45;
  const one = Math.min(maxS, Math.floor((COL - (chars - 1) * GAP - (words.length - 1) * maxS * 0.45) / chars));
  const raw: { d: string; syl: number }[] = [];
  const sylX: number[] = [];
  const sylY: number[] = [];
  let s: number;
  if (one >= 110 || words.length === 1) {
    s = Math.min(maxS, Math.floor((COL - (chars - 1) * GAP - (words.length - 1) * space(one)) / chars));
    const total = chars * s + (chars - 1) * GAP + (words.length - 1) * space(s);
    let x = CX - total / 2;
    words.forEach((w, k) => {
      const wTotal = w.length * s + (w.length - 1) * GAP;
      const n = nameStrokes(w, x + wTotal / 2, cy, s, GAP, `p${k}-${w}`);
      n.strokes.forEach((st) => raw.push({ d: st.d, syl: sylX.length + st.syl }));
      n.sylX.forEach((sx) => { sylX.push(sx); sylY.push(cy); });
      x += wTotal + GAP + space(s);
    });
  } else {
    const longest = Math.max(...words.map((w) => w.length));
    s = Math.min(maxS, Math.floor((COL - (longest - 1) * GAP) / longest), Math.floor(MAX_H / (words.length * 1.22)));
    const lineH = s * 1.22;
    words.forEach((w, k) => {
      const y = cy + (k - (words.length - 1) / 2) * lineH;
      const n = nameStrokes(w, CX, y, s, GAP, `p${k}-${w}`);
      n.strokes.forEach((st) => raw.push({ d: st.d, syl: sylX.length + st.syl }));
      n.sylX.forEach((sx) => { sylX.push(sx); sylY.push(y); });
    });
  }
  // 획 시간 — 자연 속도로 짜고, 장면 예산을 넘으면 같은 비율로 줄인다
  const natural: [number, number][] = [];
  let t = 0;
  raw.forEach((st, i) => {
    if (i > 0) t += moveDur(raw[i - 1].d, st.d) + (st.syl !== raw[i - 1].syl ? 0.16 : 0);
    natural.push([t, t + strokeDur(st.d)]);
    t += strokeDur(st.d);
  });
  const k = t > budget ? budget / t : 1;
  const strokes: Timed[] = raw.map((st, i) => ({ ...st, t: [start + natural[i][0] * k, start + natural[i][1] * k] as const }));
  return { strokes, sylX, sylY, s, end: start + t * k };
};

// 화면에 보이는 한국어 글 — 획순(phrase)에는 한글 음절만 넘기지만, 완성 문구는 「괜찮아요?」 · 「괜찮아요.」처럼 문장부호까지 원문 그대로 보인다(2026-12-09 GPT r1 GB8)
export const KOREAN_TEXT = CONFIG.korean.trim();
const writeScene = sceneOf('write') ?? sceneOf('example');
const writeText = CONFIG.format === '생일한국이름' ? EXAMPLE.name : CONFIG.korean;
const BIRTH = CONFIG.format === '생일한국이름';
// 12-13: 획순 가운데 780 · 0.3초에 시작 · 예산 장면 길이 - 2.6초(≈ 2.9초, 끝 ≈ 9.2초) — 다 쓴 글귀 · 읽기 · 뜻이 장면 끝까지 2초 넘게 머문다(화면글검사 2.0초 기준)
export const WRITE = writeScene ? phrase(writeText, BIRTH ? 900 : 780, writeScene.from + (BIRTH ? 1.0 : 0.3), Math.max(1, writeScene.to - writeScene.from - 2.6), BIRTH ? 250 : 180) : null;
// 이름(글귀)을 다 쓴 때 — 읽기 · 뜻이 뜨고 소리가 붙는 기준
export const WRITE_DONE = WRITE ? WRITE.end + 0.05 : 0;
// 정지 0% 미세 흐름 — 글 층은 장면 가운데 때에 제 자리를 지나도록 일정한 빠르기(초당 px)로 위로 흐른다.
// 가장 긴 장면(7.2초 × 15px/s)에서도 ±54px 안이라 안전선 y 150~1580을 넘지 않는다(머리글 270 → 216 이상). 0.5초 평균 움직임이 정지 구간 검사 문턱(0.15)을 넘는 크기다.
// 글이 적은 인용 · 획순 장면은 머리글(훅 문구)과 자리 잡기(Film.tsx Settle)를 더해 짧은 댓글 원문에서도 0%를 지킨다(2026-12-10 실측 최저 칸 0.18).
export const DRIFT: Record<SceneKind, number> = { hook: 10, months: 11, days: 10, example: 14, quote: 15, write: 15, options: 13, countdown: 12, note: 13, cta: 12 };
// 예시 칸 표시(포인트 색 막대)가 켜지는 때 — 장면 끝 0.9초 전(첫 편 5.55 · 10.15초와 같은 자리)
export const markAt = (s: Scene) => Math.max(s.from + 0.6, s.to - 0.9);
