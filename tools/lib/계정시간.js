'use strict';
/* 계정 시간대 · 하루 칸(2026-11-10 LAB 하루 두 편 · 39계정 — 설계 1, docs/마케팅/LAB_하루두편_설계_20261110/README.md).
 *
 * sns-계정.json 계정 칸:
 *   timeZone      IANA 시간대(서머타임 포함, 없으면 Asia/Seoul — 11-10 앞의 계정은 모두 한국 시각으로 적혀 있었다)
 *   dailyTimes    그 시간대의 현지 시각 목록(「HH:MM」, 이른 것부터). 칸마다 따로 센다(tools/예약큐.js)
 *   dailyFormats  dailyTimes와 같은 순서의 칸 형식(13:00 「이야기」 · 21:00 「노래」 — 11-10 밤 21:00 칸이 퀴즈에서 노래로 바뀌었고 「퀴즈」는 예비 형식)
 *                 — 돌림표(tools/돌림표.js)가 칸마다 맞는 원본을 고른다
 *   dailyTimesFrom 그날(현지 날짜)부터 앞 칸들이 열린다(그 앞은 맨 끝 칸 하나만)
 *   dailyFrom     그날(현지 날짜)부터 그 계정 줄이 열린다 — 앞 날은 모든 칸이 「시작 전」이라 비축 · 빈 칸 · 알림에 안 든다
 *   dailyFormatsFrom 형식마다 여는 날({"노래": "미정"}) — 열쇠는 그 계정 dailyFormats의 형식 글자 그대로
 *   dailyFormatKinds 그 형식 칸에 전용 편틀이 세울 수 있는 포맷({"참여그래픽": ["생일한국이름"]}). 없으면 틀의 모든 포맷을 돌려 쓴다(2026-12-22)
 * 날짜는 모두 그 계정의 현지 날짜다(나라 · 언어 · 계정은 서로 다른 단위 — 설계 1). 여는 날은 「YYYY-MM-DD」 또는 「미정」이다 —
 * 꼴이 틀리면(「2026-11-3」 · 열쇠 「노래 」) 글자 비교라 조용히 칸이 닫히거나 열리므로 checkLedger로 원장을 먼저 본다(11-11 Fable 5.2 P2-13).
 */
const DEFAULT_TZ = 'Asia/Seoul';
const formatters = new Map();

function formatter(tz) {
  if (!formatters.has(tz)) {
    formatters.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }));
  }
  return formatters.get(tz);
}

function parts(ms, tz = DEFAULT_TZ) {
  const out = {};
  for (const p of formatter(tz).formatToParts(new Date(ms))) out[p.type] = p.value;
  if (out.hour === '24') out.hour = '00';
  return out;
}

// 시간대 이름이 Intl에 있는지(오타면 RangeError).
function validZone(tz) {
  try { formatter(tz); return true; } catch { return false; }
}

const tzOf = (account) => (account && account.timeZone) || DEFAULT_TZ;
function localDate(ms, tz = DEFAULT_TZ) { const p = parts(ms, tz); return `${p.year}-${p.month}-${p.day}`; }
function localMinute(ms, tz = DEFAULT_TZ) { const p = parts(ms, tz); return Number(p.hour) * 60 + Number(p.minute); }
function localTime(ms, tz = DEFAULT_TZ) { const p = parts(ms, tz); return `${p.hour}:${p.minute}`; }

// 그 순간 그 시간대가 UTC보다 몇 분 앞서는지(서울 +540, 뉴욕 여름 −240).
function offsetMinutes(ms, tz = DEFAULT_TZ) {
  const p = parts(ms, tz);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

// 현지 날짜 + 현지 시각 → 그 순간(ms). 서머타임 경계를 넘을 수 있어 두 번 맞춘다.
function zonedMs(day, hhmm, tz = DEFAULT_TZ) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const guess = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h, m);
  let ms = guess - offsetMinutes(guess, tz) * 60000;
  ms = guess - offsetMinutes(ms, tz) * 60000;
  return ms;
}

// 그 순간을 그 시간대의 「YYYY-MM-DDTHH:MM:00+hh:mm」로(판 「시각」 꼴).
function isoAt(ms, tz = DEFAULT_TZ) {
  const p = parts(ms, tz);
  const off = offsetMinutes(ms, tz);
  const a = Math.abs(off);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00${off < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

const minuteOf = (t) => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
const isTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ''));

/* 요일별 칸 형식(12-09 유호님 확정 — 「1, 2 둘 다 진행하자」). 원장 계정 칸(또는 dailyHistory 항목) dailyWeekdayFormats:
 *   { "mon": [...], "tue": [...], … } — 열쇠는 WEEKDAYS, 값은 dailyTimes와 같은 길이의 형식 목록. 그 요일(현지 날짜)의 dailyFormats를 갈아 끼운다.
 * 요일 목록의 null은 그 시각만 쉰다. 요일 열쇠가 없는 날은 dailyFormats 그대로다. dailyFormatsFrom 열쇠는 dailyFormats 또는 이 목록에 나오는 형식이면 된다. */
const WEEKDAYS = Object.freeze(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
function weekdayOf(day) {
  return isDay(day) ? WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] : null;
}

/* 시간표 전환 이력(12-07 GA1 · GB1 — 몽골 네 계정이 12-08부터 하루 3칸으로 바뀌자 12-07 앞 울란바토르 12:00 칸이 원장에서 사라져
 * 지난 성과가 20:00 칸으로 옮겨지고, 12-07 13시 · 21시 예약이 한 칸 두 편으로 합쳐졌다). 원장 계정 칸 dailyHistory:
 *   [{ "before": "YYYY-MM-DD", "dailyTimes": [...], "dailyFormats": [...], "dailyTimesFrom"?: …, "dailyFormatsFrom"?: {…} }]
 * 현지 날짜 day가 entry.before 앞이면(before 오름차순 첫 항목) 그 항목의 시간표가 그날의 칸이다. dailyTimesFrom은 항목에 없으면 지금 값을
 * 물려받지만, dailyFormatsFrom은 물려받지 않는다(지금 칸의 「새 형식 여는 날」이 옛 칸을 닫지 않게 — 항목에 적은 것만 쓴다). */
/* D1(12-09 핵심 등급 검수): accountOn이 요일 목록으로 dailyFormats를 갈아 끼운 객체를 다시 accountOn(다른 요일)에 넣어도
 * 그 요일이 요일 목록에 없으면 원래 기본 dailyFormats로 돌아오게, 갈아 끼우기 전 기본 형식을 이 열쇠(기호 — JSON에 새지 않는다)에 둔다.
 * dailyWeekdayFormats는 그대로 남긴다 — slotKey(scheduleOn)가 요일마다 바뀌는 칸인지 볼 때 쓴다. */
const BASE_FORMATS = Symbol('요일 목록으로 갈아 끼우기 전 dailyFormats');
const baseFormatsOf = (sched) => (sched && Object.prototype.hasOwnProperty.call(sched, BASE_FORMATS) ? sched[BASE_FORMATS] : sched?.dailyFormats);

// 그날의 시간표(dailyHistory 항목 반영) — 요일별 형식(dailyWeekdayFormats)으로 dailyFormats를 갈아 끼우기 전
function scheduleOn(account, day) {
  if (!account || !isDay(day)) return account;
  let base = account;
  if (Array.isArray(account.dailyHistory) && account.dailyHistory.length) {
    const list = account.dailyHistory.filter((e) => e && isDay(e.before)).sort((x, y) => x.before.localeCompare(y.before));
    const entry = list.find((e) => day < e.before);
    // 옛 시간표 항목의 요일별 형식(dailyWeekdayFormats)도 dailyFormatsFrom처럼 물려받지 않는다 — 항목에 적은 것만 쓴다
    if (entry) {
      base = { ...account, dailyTimes: entry.dailyTimes, dailyFormats: entry.dailyFormats,
        dailyTimesFrom: entry.dailyTimesFrom ?? account.dailyTimesFrom, dailyFormatsFrom: entry.dailyFormatsFrom };
      // 옛 시간표 항목의 dailyFormats가 그날의 기본 형식이다 — accountOn이 남긴 지금 시간표의 기본 형식(BASE_FORMATS)은 버린다
      delete base[BASE_FORMATS];
      if (entry.dailyWeekdayFormats !== undefined) base.dailyWeekdayFormats = entry.dailyWeekdayFormats;
      else delete base.dailyWeekdayFormats;
    }
  }
  return base;
}

function accountOn(account, day) {
  if (!account || !isDay(day)) return account;
  const base = scheduleOn(account, day);
  const byWeekday = base.dailyWeekdayFormats;
  const wd = weekdayOf(day);
  const own = baseFormatsOf(base);
  if (byWeekday && typeof byWeekday === 'object' && !Array.isArray(byWeekday) && Array.isArray(byWeekday[wd])) return { ...base, dailyFormats: byWeekday[wd], [BASE_FORMATS]: own };
  // 앞서 다른 요일로 갈아 끼운 객체(accountOn(accountOn(a, 화), 수))면 기본 형식으로 되돌린다
  if (Object.prototype.hasOwnProperty.call(base, BASE_FORMATS)) {
    const out = { ...base, dailyFormats: own };
    delete out[BASE_FORMATS];
    return out;
  }
  return base;
}

// 그 계정의 하루 칸 전부(현지 시각 · 형식). dailyTimes가 없으면 칸 하나(형식 없음). day(현지 날짜)를 주면 그날의 시간표(dailyHistory).
function allSlots(account, day) {
  if (day !== undefined) account = accountOn(account, day);
  const times = Array.isArray(account?.dailyTimes) && account.dailyTimes.length ? account.dailyTimes : null;
  if (!times) return [{ time: null, format: Array.isArray(account?.dailyFormats) ? account.dailyFormats[0] || null : null }];
  // 명시한 휴무만 뺀다. 형식 목록이 없는 계정의 무형식 칸은 계속 센다.
  const formats = Array.isArray(account.dailyFormats) ? account.dailyFormats : [];
  return times.flatMap((time, i) => formats[i] === null ? [] : [{ time, format: formats[i] || null }]);
}

// 지금 시간표와 dailyHistory 옛 시간표의 칸을 모두(시각마다 하나 — 같은 시각이면 지금 칸이 먼저, 이른 시각부터). 지난 판을 칸별로 묶는
// 표(성과 표 등)가 옛 칸(몽골 12-07 앞 울란바토르 12:00)을 잃지 않게 쓴다.
function everySlots(account) {
  // 마지막 날이 휴무여도 앞선 요일에 열린 옛 칸은 성과 표에 남긴다.
  const out = [];
  const add = (s) => { if (!out.some((o) => o.time === s.time)) out.push(s); };
  const history = (Array.isArray(account?.dailyHistory) ? account.dailyHistory : [])
    .filter((e) => isDay(e?.before)).sort((a, b) => a.before.localeCompare(b.before));
  const current = { ...account, dailyFormats: baseFormatsOf(account) };
  const weekdays = current.dailyWeekdayFormats;
  for (const s of allSlots(current)) {
    const i = current.dailyTimes?.indexOf(s.time);
    if (!WEEKDAYS.every((wd) => weekdays?.[wd]?.[i] === null)) add(s);
  }
  for (const [i, entry] of history.entries()) {
    const hasRest = Object.values(entry.dailyWeekdayFormats || {}).some((list) => Array.isArray(list) && list.includes(null));
    for (let n = 1; n <= (hasRest ? 7 : 1); n++) {
      const day = addDay(entry.before, -n);
      if (i > 0 && day < history[i - 1].before) break;
      for (const s of allSlots(account, day)) add(s);
    }
  }
  return out.every((s) => isTime(s.time)) ? out.sort((x, y) => minuteOf(x.time) - minuteOf(y.time)) : out;
}

// 「미정」은 아직 안 연 칸(여는 날 날짜로 바꾼다 — 11-15부터 비축을 기다리지 않는다, sns-계정.json labRotation.시작).
const PENDING = '미정';
const before = (day, from) => Boolean(from) && (from === PENDING || day < from);
const notStarted = (account) => account?.dailyFrom === PENDING;

// 그날(현지) 열린 칸 — dailyFrom 앞이면 없음, dailyTimesFrom 앞이면 맨 끝 칸만. 형식마다 여는 날(dailyFormatsFrom — {"노래": "미정"})이
// 있으면 그 형식의 칸은 그날 전에는 닫힌다(11-10: 나라별 계정은 13:00 이야기 칸부터 열고, 21:00 노래 칸은 노래 비축이 찬 뒤 —
// 11-10 밤 21:00 칸이 퀴즈에서 노래로 바뀌었다).
function slotsOn(account, day) {
  if (before(day, account?.dailyFrom)) return [];
  account = accountOn(account, day);
  let slots = allSlots(account);
  if (account?.dailyTimes?.length && before(day, account.dailyTimesFrom)) slots = slots.filter((s) => s.time === account.dailyTimes.at(-1));
  const byFormat = account?.dailyFormatsFrom;
  return byFormat && typeof byFormat === 'object' ? slots.filter((s) => !(s.format && before(day, byFormat[s.format]))) : slots;
}

// 판 시각이 그 계정의 어느 칸인지 — 현지 시각이 가장 가까운 칸.
// 선택 인자(성과 표 — 11-11 Fable 5.2 P2-12)를 주면 slotAt의 셈을 쓴다. 인자 없이 부르면 옛 셈 그대로다 — 돌림 셈 · 게시 장부 · 올리기 전 검사의
// 칸 열쇠(「현지 날짜|칸 시각」)가 이 결과에 기대므로 바꾸지 않는다.
function slotFor(timeIso, account, opts) {
  if (opts && typeof opts === 'object' && (opts.돌아서 || opts.열린칸만)) return slotAt(timeIso, account, opts).slot;
  const ms = Date.parse(timeIso || '');
  // 그 판의 현지 날짜 시간표(dailyHistory)에서 고른다 — 시각을 못 읽으면 지금 시간표
  const slots = Number.isFinite(ms) ? allSlots(account, localDate(ms, tzOf(account))) : allSlots(account);
  if (!Number.isFinite(ms) || slots.length === 1 || !slots[0].time) return slots[slots.length - 1];
  const m = localMinute(ms, tzOf(account));
  return slots.reduce((best, s) => (Math.abs(minuteOf(s.time) - m) < Math.abs(minuteOf(best.time) - m) ? s : best), slots[slots.length - 1]);
}

function addDay(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* 판 시각 → { slot, day, rawDay, rawTime }(day = 그 칸의 현지 날짜, rawDay · rawTime = 판의 실제 현지 날짜 · 시각 「HH:MM」). 옵션:
 *   돌아서   자정을 넘긴다 — 앞 날 · 다음 날 칸까지 흐른 시간으로 견줘, 현지 01:55 판은 그날 13:00(11시간 뒤)이 아니라 앞 날 21:00 칸(5시간 전)이다.
 *            이웃 날 칸은 최대이웃분(기본 360분 = 6시간) 안일 때만 고른다(12-07 v2 확인 검수 GC3 · GD2) — 자정 넘겨 늦게 · 일찍 올린 판만 돌아서고,
 *            dailyFrom 앞 날에 손으로 올린 판이 다음 날(줄이 열리는 날) 칸을 차지하지 않게 한다.
 *   열린칸만 그날 열린 칸(slotsOn)만 고른다 — 앞 칸이 닫힌 날(dailyTimesFrom · dailyFormatsFrom 앞)의 판은 닫힌 칸으로 세지 않는다.
 *            고를 칸이 하나도 없으면(dailyFrom 앞에 손으로 올린 판 등) 돌아서와 함께 부를 때는 칸 없음({ time: null, format: null } · day = 판의 현지 날짜) —
 *            앞으로의 칸을 차지하지 않는다. 돌아서 없이 부르면 옛 셈대로 열림을 보지 않고 가장 가까운 칸이다.
 * 같은 거리면 판의 현지 날짜 · 늦은 칸이 먼저다. 시각을 못 읽거나 칸에 시각이 없으면 맨 끝 칸 · 판의 현지 날짜(못 읽으면 null).
 * 선택 인자 없이 부르면 slotFor의 옛 셈이 아니라 「돌아서도 열린칸만도 아닌」 셈(그날 칸 가운데 흐른 시간이 가장 가까운 칸)이다. */
function slotAt(timeIso, account, { 돌아서 = false, 열린칸만 = false, 최대이웃분 = 360 } = {}) {
  const ms = Date.parse(timeIso || '');
  const tz = tzOf(account);
  const today = Number.isFinite(ms) ? localDate(ms, tz) : null;
  const raw = { rawDay: today, rawTime: Number.isFinite(ms) ? localTime(ms, tz) : null };
  // 날마다 그날의 시간표(dailyHistory)로 견준다
  const slotsOf = (day) => (day ? allSlots(account, day) : allSlots(account));
  const slots = slotsOf(today);
  const last = slots[slots.length - 1];
  if (!Number.isFinite(ms) || !last.time) return { slot: last, day: today, ...raw };
  const days = 돌아서 ? [today, addDay(today, -1), addDay(today, 1)] : [today];
  const reach = Number.isFinite(Number(최대이웃분)) ? Number(최대이웃분) * 60000 : Infinity;
  const pick = (open) => {
    let best = null;
    for (const day of days) {
      const mine = slotsOf(day);
      const list = open ? mine.filter((s) => slotsOn(account, day).some((o) => o.time === s.time)) : mine;
      for (const s of [...list].reverse()) {
        if (!isTime(s.time)) continue;
        const gap = Math.abs(zonedMs(day, s.time, tz) - ms);
        // 이웃 날 칸은 최대이웃분 안만(그날 칸은 늘 견준다)
        if (day !== today && gap > reach) continue;
        if (!best || gap < best.gap) best = { slot: s, day, gap };
      }
    }
    return best;
  };
  let best;
  if (열린칸만) {
    best = pick(true);
    if (!best && 돌아서) return { slot: { time: null, format: null }, day: today, ...raw };
  }
  best = best || pick(false);
  return best ? { slot: best.slot, day: best.day, ...raw } : { slot: last, day: today, ...raw };
}

/* 원장 꼴 검사(11-11 Fable 5.2 P2-13). 여는 날 · 칸은 글자 그대로 견주므로 꼴이 틀리면 종료 0으로 조용히 칸이 닫히거나 열린다
 * (「2026-11-3」이면 칸 0, dailyFormatsFrom {"노래 ": "미정"}이면 노래 칸이 열림). LAB이고 dailyTimes가 있는 계정만 본다.
 *   checkAccount(key, account) → [「<계정>: …」 문제 글…] · checkLedger(accounts) → 원장 accounts(계정 키 → 값) 전체의 문제 글 */
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const isFrom = (v) => v === PENDING || isDay(v);
// GC3: 아는 칸 형식 — dailyWeekdayFormats의 형식 이름은 이 집합 또는 그 계정 dailyFormats에 들어야 한다(「댓글참여편」 같은 오타가 조용히 칸을 만들지 않게)
const KNOWN_FORMATS = new Set(['이야기', '노래', '퀴즈', '손글씨이름', 'PULSE실사', '오팔린실사', '참여그래픽', '댓글참여', '한줄']);
const shown = (v) => (typeof v === 'string' ? `「${v}」${v.trim() !== v ? `(${JSON.stringify(v)} — 앞뒤 빈칸)` : ''}` : JSON.stringify(v) ?? String(v));

function checkAccount(key, account) {
  // dailyTimes가 없어도 dailyHistory가 있으면 그 항목들은 본다(12-07 v2 확인 검수 GC10) — 옛 시간표만 적은 계정의 틀린 날짜 · 칸이 조용히 지나가지 않게
  // GC4: dailyTimes 없이 dailyFormats · dailyWeekdayFormats · dailyFormatsFrom만 남은 계정도 본다(dailyTimes 누락을 잡는다)
  // GD2: dailyTimesFrom만 남은 계정({ brand: 'LAB', dailyTimesFrom: '2026-12-1' })도 시간표 칸으로 보고 꼴 검사를 돌린다
  // GE2(2026-12-10): 상위 시간표 없이 dailyTimesFrom + dailyHistory만 있는 계정은 여는 날 꼴만 본다(dailyHistory도 없으면 예전처럼 시간표 칸으로 본다)
  // GE3: 시간표 칸이 없어도 dailyFrom이 있으면 그 날짜 꼴을 본다('2026-02-30' 같은 없는 날을 잡는다)
  const 상위칸 = ['dailyTimes', 'dailyFormats', 'dailyWeekdayFormats', 'dailyFormatsFrom'].some((f) => account?.[f] !== undefined);
  // r3 GA3: 그 예외는 dailyHistory가 비지 않은 배열일 때만 — dailyHistory: []면 시간표 칸으로 보고 누락을 잡는다
  const 시간표칸 = 상위칸 || (account?.dailyTimesFrom !== undefined && !(Array.isArray(account?.dailyHistory) && account.dailyHistory.length > 0));
  if (!account || typeof account !== 'object' || account.brand !== 'LAB' || (!시간표칸 && account.dailyHistory === undefined && account.dailyFrom === undefined && account.dailyTimesFrom === undefined)) return [];
  const out = [];
  const bad = (text) => out.push(`${key}: ${text}`);
  // 원래 순서(칸 시각 · 형식 → 여는 날 → 형식 여는 날)대로 글을 낸다
  const fromFields = () => {
    for (const field of ['dailyFrom', 'dailyTimesFrom']) {
      if (account[field] !== undefined && !isFrom(account[field])) bad(`${field} ${shown(account[field])} — 「YYYY-MM-DD」(있는 날짜) 또는 「${PENDING}」이어야 한다`);
    }
  };
  if (시간표칸) checkSchedule(account, bad, fromFields);
  else fromFields();
  checkKinds(account, bad);
  const history = account.dailyHistory;
  if (history !== undefined) {
    if (!Array.isArray(history)) bad(`dailyHistory ${shown(history)} — [{ before, dailyTimes, dailyFormats, … }] 목록이어야 한다`);
    else {
      history.forEach((entry, i) => {
        const at = `dailyHistory[${i}]`;
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { bad(`${at} ${shown(entry)} — { before, dailyTimes, dailyFormats } 객체여야 한다`); return; }
        if (!isDay(entry.before)) bad(`${at}.before ${shown(entry.before)} — 「YYYY-MM-DD」(있는 날짜)여야 한다(이 날 앞의 현지 날짜에 이 시간표를 쓴다)`);
        else if (i > 0 && isDay(history[i - 1]?.before) && entry.before <= history[i - 1].before) bad(`${at}.before ${shown(entry.before)} — 앞 항목(${history[i - 1].before})보다 늦은 날로, 겹치지 않게 오름차순으로 적는다`);
        checkSchedule(entry, (text) => bad(`${at}.${text}`));
        if (entry.dailyTimesFrom !== undefined && !isFrom(entry.dailyTimesFrom)) bad(`${at}.dailyTimesFrom ${shown(entry.dailyTimesFrom)} — 「YYYY-MM-DD」(있는 날짜) 또는 「${PENDING}」이어야 한다`);
      });
    }
  }
  if (account.timeZone !== undefined && !(typeof account.timeZone === 'string' && account.timeZone && validZone(account.timeZone))) bad(`timeZone ${shown(account.timeZone)} — Intl이 모르는 시간대 이름이다(IANA 이름, 예 Asia/Seoul)`);
  return out;
}

// 시간표 한 벌(계정 자신 또는 dailyHistory 항목)의 dailyTimes · dailyFormats · dailyFormatsFrom 꼴
function checkSchedule(account, bad, between = () => {}) {
  const times = account.dailyTimes;
  if (!Array.isArray(times) || !times.length) bad(`dailyTimes ${shown(times)} — 「HH:MM」 현지 시각 목록이어야 한다`);
  else {
    for (const t of times) if (!isTime(t)) bad(`dailyTimes ${shown(t)} — 「HH:MM」(00:00~23:59) 꼴이 아니다`);
    const ok = times.filter(isTime);
    if (ok.some((t, i) => i > 0 && minuteOf(t) <= minuteOf(ok[i - 1]))) bad(`dailyTimes ${times.join(' · ')} — 이른 것부터 겹치지 않게 적는다(맨 끝 칸이 dailyTimesFrom 앞에도 열리는 칸이다)`);
  }
  const formats = account.dailyFormats;
  if (!Array.isArray(formats)) bad(`dailyFormats ${shown(formats)} — dailyTimes와 같은 순서의 형식 목록이어야 한다`);
  else {
    if (Array.isArray(times) && formats.length !== times.length) bad(`dailyFormats ${formats.length}개 · dailyTimes ${times.length}개 — 칸마다 형식 하나씩 같은 길이여야 한다`);
    for (const f of formats) if (typeof f !== 'string' || !f.trim() || f.trim() !== f) bad(`dailyFormats ${shown(f)} — 앞뒤 빈칸 없는 형식 이름(이야기 · 노래 · 퀴즈)이어야 한다`);
  }
  const byWeekday = account.dailyWeekdayFormats;
  const weekdayFormats = [];
  if (byWeekday !== undefined) {
    if (!byWeekday || typeof byWeekday !== 'object' || Array.isArray(byWeekday)) bad(`dailyWeekdayFormats ${shown(byWeekday)} — {"mon": [...], …} 요일 열쇠(${WEEKDAYS.join(' · ')}) 객체여야 한다`);
    else {
      for (const [wd, list] of Object.entries(byWeekday)) {
        if (!WEEKDAYS.includes(wd)) bad(`dailyWeekdayFormats 열쇠 ${shown(wd)} — 요일 열쇠(${WEEKDAYS.join(' · ')})가 아니다`);
        if (!Array.isArray(list)) { bad(`dailyWeekdayFormats.${wd} ${shown(list)} — dailyTimes와 같은 순서의 형식 목록이어야 한다`); continue; }
        if (Array.isArray(times) && list.length !== times.length) bad(`dailyWeekdayFormats.${wd} ${list.length}개 · dailyTimes ${times.length}개 — 칸마다 형식 하나씩 같은 길이여야 한다`);
        if (list.every((f) => f === null)) bad(`dailyWeekdayFormats.${wd} — 요일마다 형식 이름을 하나 이상 적는다`);
        for (const f of list) {
          if (f === null) continue;
          if (typeof f !== 'string' || !f.trim() || f.trim() !== f) bad(`dailyWeekdayFormats.${wd} ${shown(f)} — 앞뒤 빈칸 없는 형식 이름이어야 한다`);
          else if (!KNOWN_FORMATS.has(f) && !(Array.isArray(formats) && formats.includes(f))) bad(`dailyWeekdayFormats.${wd} ${shown(f)} — 아는 칸 형식(${[...KNOWN_FORMATS].join(' · ')})도 이 계정 dailyFormats도 아니다(오타?)`);
          else weekdayFormats.push(f);
        }
      }
    }
  }
  between();
  const byFormat = account.dailyFormatsFrom;
  if (byFormat !== undefined) {
    if (!byFormat || typeof byFormat !== 'object' || Array.isArray(byFormat)) bad(`dailyFormatsFrom ${shown(byFormat)} — {"<형식>": "YYYY-MM-DD" | "${PENDING}"} 꼴이어야 한다`);
    else {
      for (const [f, from] of Object.entries(byFormat)) {
        if (!((Array.isArray(formats) && formats.includes(f)) || weekdayFormats.includes(f))) bad(`dailyFormatsFrom 열쇠 ${shown(f)} — 이 계정 dailyFormats(${Array.isArray(formats) ? formats.join(' · ') : '없음'})${weekdayFormats.length ? ' · dailyWeekdayFormats' : ''}에 없는 형식이라 어느 칸도 닫지 않는다`);
        if (!isFrom(from)) bad(`dailyFormatsFrom.${f} ${shown(from)} — 「YYYY-MM-DD」(있는 날짜) 또는 「${PENDING}」이어야 한다`);
      }
    }
  }
}

// 형식마다 세울 수 있는 포맷 — 열쇠는 이 계정 칸에 나오는 형식, 값은 비지 않은 포맷 이름 목록(틀린 열쇠면 막아 둔 포맷이 조용히 열린다)
function checkKinds(account, bad) {
  const kinds = account.dailyFormatKinds;
  if (kinds === undefined) return;
  if (!kinds || typeof kinds !== 'object' || Array.isArray(kinds)) { bad(`dailyFormatKinds ${shown(kinds)} — {"<형식>": ["<포맷>", …]} 꼴이어야 한다`); return; }
  const used = new Set([account.dailyFormats, ...Object.values(account.dailyWeekdayFormats || {})].filter(Array.isArray).flat());
  for (const [format, list] of Object.entries(kinds)) {
    if (!used.has(format)) bad(`dailyFormatKinds 열쇠 ${shown(format)} — 이 계정 칸에 나오는 형식이 아니다`);
    if (!Array.isArray(list) || !list.length || list.some((v) => typeof v !== 'string' || !v || v.trim() !== v)) bad(`dailyFormatKinds.${format} ${shown(list)} — 앞뒤 빈칸 없는 포맷 이름을 하나 이상 적은 목록이어야 한다`);
  }
}

function checkLedger(accounts) {
  if (!accounts || typeof accounts !== 'object' || Array.isArray(accounts)) return ['원장 accounts가 계정 키 → 값 객체가 아니다'];
  return Object.entries(accounts).flatMap(([key, a]) => checkAccount(key, a));
}

// 칸 이름 — 맨 끝 칸은 계정 이름 그대로, 앞 칸은 「<계정> <형식>」(형식이 없으면 「<계정> <시>시」).
function slotKey(key, account, slot, day) {
  const sched = day === undefined ? account : scheduleOn(account, day);
  const times = sched?.dailyTimes;
  if (!slot?.time || !Array.isArray(times) || times.length < 2 || slot.time === times.at(-1)) return key;
  // 마지막 칸이 하루 쉬어도 앞 칸의 키를 유지한다. 다른 시각이 일주일 내내 쉬면 한 칸 계정이다.
  const byWeekday = sched.dailyWeekdayFormats;
  if (byWeekday && times.every((time, i) => time === slot.time || WEEKDAYS.every((wd) => byWeekday[wd]?.[i] === null))) return key;
  // 요일마다 형식이 다른 칸(dailyWeekdayFormats)은 형식 이름이 날마다 틀리니 시각으로 적는다
  // GC5: 그 칸에 나오는 형식 전부(요일 목록 모두 + 요일 목록이 없는 날의 dailyFormats)가 둘 이상이면 어느 요일에 불러도 시각으로 적는다
  // 휴무를 뺀 뒤에도 요일 목록은 원래 시각 순서로 읽는다.
  const i = times.indexOf(slot.time);
  let varies = false;
  let fmt = slot?.format || null;
  if (i >= 0 && byWeekday && typeof byWeekday === 'object' && !Array.isArray(byWeekday)) {
    const kinds = new Set(Object.values(byWeekday).filter(Array.isArray).map((list) => list[i] || null));
    // D2 · GD3: 일곱 요일이 모두 요일 목록이면 기본 dailyFormats가 쓰이는 날이 없으니 견주지 않는다
    const everyDay = WEEKDAYS.every((wd) => Array.isArray(byWeekday[wd]));
    const own = baseFormatsOf(sched);
    if (!everyDay && Array.isArray(own)) kinds.add(own[i] || null);
    varies = kinds.size > 1;
    // 일곱 요일이 다 같은 형식이면 그 형식이 칸 이름이다(날짜 없이 불러 기본 dailyFormats 칸을 받아도 같은 이름)
    if (!varies && everyDay && kinds.size === 1 && [...kinds][0]) fmt = [...kinds][0];
  }
  if (fmt && !varies) return `${key} ${fmt}`;
  // GC6: 같은 시(13:00 · 13:30)에 칸이 둘 이상이거나 정시가 아니면 「HH:MM」으로 — 칸 이름이 겹쳐 앞 칸이 덮이지 않게
  const [hh, mm] = String(slot.time).split(':');
  const sameHour = times.filter((time) => String(time).slice(0, 2) === hh).length;
  return mm !== '00' || sameHour > 1 ? `${key} ${hh}:${mm}` : `${key} ${Number(hh)}시`;
}

module.exports = { DEFAULT_TZ, PENDING, KNOWN_FORMATS, WEEKDAYS, weekdayOf, tzOf, validZone, localDate, localMinute, localTime, offsetMinutes, zonedMs, isoAt, minuteOf, isTime, isDay, accountOn, allSlots, everySlots, slotsOn, slotFor, slotAt, slotKey, notStarted, checkAccount, checkLedger };
