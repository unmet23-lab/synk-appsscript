/* 솔리오 오늘 점검의 「매일 정한 시각」(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 5절, 첫 판은 솔리오_메뉴정리_2단계_구현설계_20261214.md 2절).
   계정마다 화면 저장소 synk.solio.today.<계정 열쇠>에 켬, 시각, 사람이 시각을 골랐는가(picked), 9시에서 옮길지 물을 계정인가(ask), 처음 본 때(since),
   시각을 마지막으로 바꾸거나 꺼 둔 것을 다시 켠 때(timeAt), 마지막으로 끝까지 돈 회차, 연달아 버려진 저절로 회차의 수, 그리고 그 몫의 줄 장부(book)를 둔다.
   몫은 지금보다 앞선 가장 가까운 정한 시각이다(slotOf). 밤 11시 몫은 다음 날 밤 11시 전까지 이어진다. 장부는 읽지 못한 줄을 줄마다 센다.
   사무실의 점검 봇(docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md 6-2)은 업무 강도(lv)와 더하는 회차의 끝(extra)을 같은 저장 판에 더한다.
   여기에는 셈과 글만 둔다. 언제 돌릴지 확인하고 회차를 띄우는 일은 orb-face.mjs가 한다 */
export const TODAY_SCHEDULE_KEY = 'synk.solio.today.';
export const TODAY_SCHEDULE_TIMING = Object.freeze({
  tick: 60_000,          // 확인 간격(창이 숨어도 돈다)
  settle: 120_000,       // 회원 판정 뒤 첫 읽기를 기다리는 가장 긴 때
  retry: 15 * 60_000,    // 버려진 회차를 다시 띄우기까지
  reread: 60 * 60_000,   // 읽지 못한 줄을 다시 보기까지
  near: 60 * 60_000,     // 다음 정한 시각까지 이만큼이 남지 않았으면 지난 몫도 다시 보기도 돌리지 않고 그 시각을 기다린다
  tries: 3,              // 정한 시각 몫마다 연달아 버려진 저절로 회차의 한도
  rowTries: 3,           // 줄마다 저절로 회차에서 읽지 못한 한도
  skew: 5 * 60_000,      // 이만큼 넘게 미래인 저장값은 시계가 틀렸던 것으로 보고 버린다
});
const T = TODAY_SCHEDULE_TIMING;
const DEFAULT_TIME = '23:00';
const OLD_TIME = '09:00';   // 첫 판(v1)의 기본값. 저장값으로는 사람이 고른 9시와 가를 수 없어 옮길지 묻는다(5-1)
const ROW_KEY = /^[a-z]{2,12}$/;
const WHY = new Set(['timeout', 'error', 'none']);
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/* 'HH:MM' → {h, m}. 틀린 글은 null */
export function parseTime(text) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(text ?? '').trim());
  return m ? { h: Number(m[1]), m: Number(m[2]) } : null;
}
/* 저장된 값을 읽는다. 깨졌거나 모르는 값은 기본값(밤 11시, 고르지 않음)으로, 미래로 저장된 때(시계가 앞서 있던 때)는 버린다.
   v1에서 옮길 때 9시가 아닌 시각은 사람이 고른 것이고, 9시는 고른 것인지 알 수 없어 그대로 두고 옮길지 묻는다(5-1).
   묻기는 9시 그대로이고 매일 점검이 켜져 있는 동안에만 선다. 꺼 둔 9시 계정에는 묻지 않는다.
   장부에서 때가 깨졌거나 미래인 줄은 그 줄만 지운다(다시 보기 한 번을 잃을 뿐이다) */
export function normalizeSchedule(raw, now = Date.now()) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const o = isObj(v) ? v : {};
  const ahead = at => at > now + T.skew;
  const v2 = o.v === 2;
  const on = typeof o.on === 'boolean' ? o.on : true;
  const timeOk = !!parseTime(o.time);
  const time = timeOk ? String(o.time).trim() : DEFAULT_TIME;
  const picked = timeOk && (v2 ? o.picked === true : time !== OLD_TIME);
  const ask = on && timeOk && !picked && time === OLD_TIME && (v2 ? o.ask === true : true);
  const since0 = num(o.since);
  const since = since0 != null && since0 > 0 && !ahead(since0) ? since0 : now;
  const timeAt0 = v2 ? num(o.timeAt) : null;
  const timeAt = timeAt0 != null && timeAt0 > 0 && !ahead(timeAt0) ? timeAt0 : null;
  let last = null;
  if (isObj(o.last)) {
    const s = num(o.last.startedAt), d = num(o.last.doneAt);
    if (s != null && d != null && s > 0 && d >= s && !ahead(d)) last = { startedAt: s, doneAt: d, auto: o.last.auto === true };
  }
  let tries = null;
  if (isObj(o.tries)) {
    const slot = num(o.tries.slot), n = num(o.tries.n), at = num(o.tries.at);
    if (slot != null && n != null && n >= 0 && at != null && at > 0 && !ahead(at) && !ahead(slot)) tries = { slot, n: Math.min(Math.trunc(n), 99), at };
  }
  let book = null;
  if (isObj(o.book)) {
    const slot = num(o.book.slot);
    if (slot != null && slot > 0 && !ahead(slot)) {
      const rows = {};
      for (const [k, r] of Object.entries(isObj(o.book.rows) ? o.book.rows : {}).slice(0, 16)) {
        if (!ROW_KEY.test(k) || !isObj(r)) continue;
        const n = num(r.n), at = r.at === null ? null : num(r.at);
        if (n == null || n < 0) continue;
        if (r.at !== null && (at == null || at <= 0 || ahead(at))) continue;
        rows[k] = { n: Math.min(Math.trunc(n), 99), at, why: WHY.has(r.why) ? r.why : 'none' };
      }
      book = { slot, rows, said: o.book.said === true };
    }
  }
  // 점검 봇의 업무 강도와 더하는 회차(6-2). 옛 판에는 칸이 없으니 하로 읽고, 하이거나 비었으면 칸을 두지 않는다
  const lv = o.lv === 1 || o.lv === 2 ? o.lv : 0;
  let extra = null;
  if (isObj(o.extra)) {
    const s = num(o.extra.startedAt), d = num(o.extra.doneAt);
    if (s != null && d != null && s > 0 && d >= s && !ahead(d)) extra = { startedAt: s, doneAt: d };
  }
  return { v: 2, on, time, picked, ask, since, timeAt, last, tries, book, ...(lv ? { lv } : {}), ...(extra ? { extra } : {}), ...(lv === 2 && o.slow === true ? { slow: true } : {}) };
}
/* at의 날짜에서 days만큼 옮긴 날의 정한 시각(이 PC의 지역 시각) */
function slotDay(time, at, days = 0) {
  const t = parseTime(time) || parseTime(DEFAULT_TIME);
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, t.h, t.m, 0, 0).getTime();
}
/* 몫: 지금보다 앞선 가장 가까운 정한 시각. 오늘의 시각이 지났으면 오늘 것, 아니면 어제 것이다(5-2) */
export function slotOf(time, now) {
  const today = slotDay(time, now);
  return now >= today ? today : slotDay(time, now, -1);
}
const nextSlot = (time, now) => slotDay(time, slotOf(time, now), 1);
/* 처음 본 때와 시각을 바꾸거나 다시 켠 때 가운데 늦은 때. 이보다 앞선 몫은 몫이 아니다(5-2).
   처음 본 날의 처음 안내 규칙(firstDay)은 바꾼 때가 아니라 처음 본 때(since)만 본다 */
const floorOf = s => Math.max(num(s?.since) || 0, num(s?.timeAt) || 0);
const live = (s, now) => slotOf(s.time, now) >= floorOf(s);
/* 다음 정한 시각까지 한 시간이 남지 않았다. 지난 몫도 다시 보기도 돌리지 않고 그 시각을 기다린다(밤 10시 반에 열어 11시에 다시 돌지 않게) */
const near = (s, now) => nextSlot(s.time, now) - now < T.near;
const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };
/* 지금 몫의 장부. 시각을 바꿨거나 다음 몫이 왔으면 앞 몫의 장부는 쓰지 않는다 */
const bookOf = (s, now) => (s?.book && s.book.slot === slotOf(s.time, now) ? s.book : null);
/* 읽지 못한 채 남은 줄(읽음으로 닫힌 줄은 때가 null이다) */
const openRows = (s, now) => Object.entries(bookOf(s, now)?.rows || {}).filter(([, r]) => r.at !== null);
/* 다시 볼 줄: 읽지 못한 채 남았고 저절로 회차에서 세 번을 채우지 않았으며, 다시 볼 때(한 시간 뒤)가 다음 정한 시각 한 시간 전까지 드는 줄.
   밤 11시 몫은 자정을 넘겨도 다음 날 밤 11시까지가 그 몫이다. 그 안에 들지 않거나 그때를 넘겼으면 다시 보지 않고 다음 시각의 회차가 함께 본다.
   처음 본 때나 시각을 바꾼 때보다 앞선 몫에서는 저절로 돌지 않으므로 다시 보지도 않는다(5-2) */
const rereadable = (s, r, now) => {
  const end = nextSlot(s.time, now) - T.near;
  return r.n < T.rowTries && r.at + T.reread <= end && now <= end && live(s, now);
};
export const retryRows = (s, now) => openRows(s, now).filter(([, r]) => rereadable(s, r, now)).map(([key, r]) => ({ key, ...r }));
/* 다음에 다시 보는 때: 다시 볼 줄 가운데 가장 이른 때에 한 시간을 더한다. 없으면 null */
export function nextRetryAt(s, now) {
  const list = retryRows(s, now);
  return list.length ? Math.min(...list.map(r => r.at)) + T.reread : null;
}
/* 지금 몫이 남았는가. 몫의 시각 뒤에 시작해 끝까지 돈 회차가 있으면 끝이다. 몫의 시각 전에 시작한 회차는 뒤에 끝나도 치지 않는다.
   아직 돌지 않은 몫도 다음 시각이 한 시간 안이면 그 시각을 기다린다. 끝난 뒤에도 장부에 다시 볼 줄이 있고 그 때가 되었으면 다시 띄운다 */
export function isDue(s, now) {
  if (!s?.on || !live(s, now)) return false;
  const l = s.last;
  if (!l || l.startedAt < slotOf(s.time, now)) return !near(s, now);
  const next = nextRetryAt(s, now);
  return next != null && now >= next;
}
/* 이번 몫으로 저절로 더 띄울 수 있는가(연달아 버려진 것이 세 번 미만이고, 앞 시도에서 15분 뒤) */
export function canTry(s, now) {
  const slot = slotOf(s.time, now), t = s.tries;
  if (!t || t.slot !== slot) return true;
  return t.n < T.tries && now - t.at >= T.retry;
}
const triedOut = (s, now) => { const t = s.tries; return !!t && t.slot === slotOf(s.time, now) && t.n >= T.tries; };
/* 처음 안내가 남은 계정은 이 PC에서 처음 본 날에는 저절로 돌리지 않는다. 처음 안내보다 점검이 먼저 화면을 덮지 않게 한다 */
export const firstDay = (s, now, firstrun) => firstrun === true && sameDay(s.since, now);
/* 지금 저절로 띄워도 되는가. 화면 쪽 조건(솔리오 공간, 회원, 첫 읽기, 다른 회차)은 부르는 쪽이 본다 */
export function shouldAutoRun(s, now, { firstrun = false } = {}) {
  return isDue(s, now) && canTry(s, now) && !firstDay(s, now, firstrun);
}
/* 저절로 띄울 때 시도를 센다. 끝까지 돈 회차가 0으로 되돌리므로, 이 수는 연달아 버려진 회차의 수다 */
export function noteAutoStart(s, now) {
  const slot = slotOf(s.time, now), t = s.tries;
  return { ...s, tries: { slot, n: t && t.slot === slot ? t.n + 1 : 1, at: now } };
}
/* 끝까지 돈 회차를 적는다. 버려진 회차는 부르는 쪽이 적지 않는다.
   read: 이번에 읽은 줄(끝냄과 경고), unread: 읽지 못한 줄, why: 줄마다 까닭(timeout, error, none).
   회차의 종류(사람이 눌렀든 저절로든, 다음 날 아침에 다시 돌렸든)와 상관없이 늘 last를 적는다(5-2).
   시각을 바꾼 뒤에 시작한 회차는 시작한 때의 몫 장부를 고친다. 장부의 줄은 셋 가운데 하나로 반드시 옮긴다.
   읽었으면 시도 수를 지킨 채 읽음으로 닫고(같은 몫에서 다시 실패하면 이어 센다), 읽지 못했으면 때와 까닭을 고치며,
   이번 회차가 돌지 않았거나 건너뛴 줄은 지운다. 줄의 시도 수는 저절로 회차의 실패만 센다.
   저절로 끝났고 읽지 못한 줄이 없으면 그 몫의 「마쳤습니다」를 적는다(said). 끝까지 돌았으므로 버려진 회차의 셈은 0으로 되돌린다 */
export function noteRunDone(s, { startedAt, doneAt, auto = false, read = [], unread = [], why = {} } = {}) {
  const st = num(startedAt), dn = num(doneAt);
  if (st == null || dn == null || dn < st) return s;
  const next = { ...s, last: { startedAt: st, doneAt: dn, auto: auto === true } };
  // 시각을 바꾸기 전에 시작한 회차의 결과는 바꾼 시각의 장부에 섞지 않는다
  if (st < (num(s.timeAt) || 0)) return next;
  const slot = slotOf(s.time, st);
  const keys = v => [...new Set((Array.isArray(v) ? v : []).filter(k => typeof k === 'string' && ROW_KEY.test(k)))].slice(0, 16);
  const got = new Set(keys(read)), missed = keys(unread).filter(k => !got.has(k));
  const prev = s.book && s.book.slot === slot ? s.book : { slot, rows: {}, said: false };
  const rows = {};
  for (const [k, r] of Object.entries(prev.rows)) if (got.has(k)) rows[k] = { ...r, at: null };
  for (const k of missed) {
    const r = prev.rows[k];
    rows[k] = { n: (r?.n || 0) + (auto === true ? 1 : 0), at: dn, why: WHY.has(why?.[k]) ? why[k] : 'none' };
  }
  next.book = { slot, rows, said: prev.said || (auto === true && missed.length === 0) };
  if (s.tries && s.tries.slot === slot) next.tries = { ...s.tries, n: 0 };
  return next;
}
/* 이번에 적은 회차로 「매일 점검을 마쳤습니다.」를 처음 남길 때인가(한 몫에 한 번) */
export const justSaid = (prev, next) => !!next?.book?.said && !(prev?.book && prev.book.slot === next.book.slot && prev.book.said);

/* 사람이 정한 것을 적는다. 사람이 고른 시각으로 적고 묻기를 지운다. 시각이 바뀌었을 때만 바꾼 때를 적고 앞 시각 몫의 장부와 시도 수를 버린다.
   그래서 바꾸자마자 지난 몫을 돌지 않고 다음 정한 시각에 돌며, 앞 시각으로 되돌려도 옛 장부가 되살아나지 않는다(5-1, 5-2, GPT 화면 검수 GB3) */
function withTime(s, time, now) {
  const next = { ...s, picked: true, ask: false };
  if (time !== s.time) Object.assign(next, { time, timeAt: now, book: null, tries: null });
  return next;
}
/* 설정의 「오늘 점검」 줄에서 켬이나 시각을 저장한다(5-1). patch는 { on, time } 가운데 준 것만 본다.
   어느 쪽이든 사람이 직접 고른 것이므로 picked를 적고 묻기를 지운다. 그래서 묻기에 답하지 않은 9시 계정이 설정에서 밤 11시를 저장한 뒤
   「9시 그대로」가 남아 9시로 되돌리는 일이 없다. 꺼 둔 것을 다시 켜면 그때를 바꾼 때로 적어, 낮에 켜자마자 어젯밤 몫을 돌지 않는다.
   틀린 시각이면 null, 준 것이 없으면 받은 값을 그대로 돌려준다 */
export function saveSettings(s, { on, time } = {}, now = Date.now()) {
  const hasOn = typeof on === 'boolean', hasTime = time !== undefined;
  if (!hasOn && !hasTime) return s;
  if (hasTime && !parseTime(time)) return null;
  let next = withTime(s, hasTime ? String(time).trim() : s.time, now);
  if (hasOn) {
    if (on && !s.on) next = { ...next, timeAt: now };
    next = { ...next, on };
  }
  return next;
}
/* ── 점검 봇의 업무 강도와 더하는 회차(사무실 설계 6-2) ──
   하는 정한 시각 회차 하나다. 중은 정한 시각과 앱을 켤 때, 상은 정한 시각과 한 시간마다 점검 봇의 일곱 줄만 다시 읽는다.
   더하는 회차는 정한 시각 회차와 따로 센다. 몫 장부와 last를 바꾸지 않고 extra(마지막으로 끝까지 돈 더하는 회차의 시작과 끝)만 적는다.
   상의 한 회차가 PC를 1분 넘게 붙잡았거나 바깥을 다섯 번 넘게 불렀으면 세 시간마다로 낮춘다(slow). 사장님이 강도를 다시 고르면 지운다 */
export const EXTRA_TIMING = Object.freeze({
  mid: 6 * 60 * 60_000,  // 중: 마지막 회차의 끝에서 이만큼 지난 뒤, 앱을 켤 때만
  high: 60 * 60_000,     // 상: 마지막 회차의 끝에서 이만큼마다
  slow: 3 * 60 * 60_000, // 부담을 재서 낮춘 상
  busy: 60_000,          // 한 회차가 PC를 이만큼 넘게 붙잡으면 무겁다
  calls: 5,              // 한 회차에 바깥 부름이 이만큼을 넘으면 무겁다
});
/* 저장한 업무 강도(0 하, 1 중, 2 상). 칸이 없거나 모르는 값은 하 */
export const scheduleLevel = s => (s?.lv === 1 || s?.lv === 2 ? s.lv : 0);
/* 사무실에서 고른 업무 강도를 적는다. 틀린 값이면 null, 같은 값이면 받은 값을 그대로 돌려준다. 바꾸면 낮춘 표시를 지운다 */
export function saveLevel(s, lv) {
  if (lv !== 0 && lv !== 1 && lv !== 2) return null;
  if (!s || scheduleLevel(s) === lv) return s;
  const next = { ...s };
  delete next.lv;
  delete next.slow;
  return lv ? { ...next, lv } : next;
}
/* 더하는 회차 사이의 간격. 하는 더하는 회차가 없다(null) */
export function extraGap(s) {
  const lv = scheduleLevel(s);
  return lv === 2 ? (s.slow === true ? EXTRA_TIMING.slow : EXTRA_TIMING.high) : lv === 1 ? EXTRA_TIMING.mid : null;
}
/* 마지막 회차의 끝: 정한 시각 회차와 사람이 돌린 회차(last), 더하는 회차(extra) 가운데 늦은 것. 없으면 null */
const lastEnd = s => Math.max(num(s?.last?.doneAt) || 0, num(s?.extra?.doneAt) || 0) || null;
/* 지금 더하는 회차를 띄워도 되는가. boot는 앱을 켠 뒤 처음으로 일정을 살피는 때다(중은 그때만 본다).
   정한 시각 회차가 남았거나(다시 보기 포함) 한 시간 안에 오면 그 회차에 맡긴다. 처음 안내가 남은 첫날에는 돌지 않는다.
   시각을 바꾸거나 다시 켠 직후의 막음(live)은 정한 시각 회차가 지난 때로 거슬러 돌지 않게 하는 막음이라 여기서는 보지 않는다.
   도는 회차가 없는지와 화면 쪽 조건(솔리오 공간, 회원, 첫 읽기)은 부르는 쪽이 본다 */
export function extraDue(s, now, { boot = false, firstrun = false } = {}) {
  const gap = extraGap(s);
  if (!s?.on || gap == null || firstDay(s, now, firstrun)) return false;
  if (scheduleLevel(s) === 1 && boot !== true) return false;
  if (isDue(s, now) || nextSlot(s.time, now) - now < T.near) return false;
  const end = lastEnd(s);
  return end == null || now - end >= gap;
}
/* 끝까지 돈 더하는 회차를 적는다. heavy는 이번 회차가 무거웠는가다(상이면 세 시간마다로 낮춘다). 버려진 회차는 부르는 쪽이 적지 않는다 */
export function noteExtraDone(s, { startedAt, doneAt, heavy = false } = {}) {
  const st = num(startedAt), dn = num(doneAt);
  if (!s || st == null || dn == null || dn < st) return s;
  const next = { ...s, extra: { startedAt: st, doneAt: dn } };
  if (heavy === true && scheduleLevel(s) === 2) next.slow = true;
  return next;
}
/* 점검 봇의 다음 때(사무실 상태 줄, 4-2): 정한 시각 회차와 상의 더하는 회차 가운데 이른 것. 중의 「켤 때」는 때가 아니라 세지 않는다.
   정한 시각 회차가 곧 돌거나(nextSlotWords의 「잠시 뒤」) 더하는 회차의 때가 이미 지났으면 다음 때를 말하지 않는다(null). 꺼져 있으면 null */
/* 정한 시각 회차의 다음 때. 더하는 회차는 점검 봇의 줄만 다시 읽으므로 사무실의 다른 봇이 말하는 다음 때는 이것이다(Fable 검수 F2) */
export function guardSlotNextAt(s, now, { firstrun = false } = {}) {
  if (!s?.on) return null;
  if (nextSlotWords(s, now, { firstrun }).kind === 'soon') return null;
  return nextSlot(s.time, now);
}
export function guardNextAt(s, now, { firstrun = false } = {}) {
  const slot = guardSlotNextAt(s, now, { firstrun });
  if (slot == null) return null;
  const gap = scheduleLevel(s) === 2 ? extraGap(s) : null;
  if (gap != null && !firstDay(s, now, firstrun)) {
    const end = lastEnd(s), at = end == null ? now : end + gap;
    // 더하는 회차는 정한 시각 한 시간 앞까지만 돈다(extraDue). 그 안쪽이면 밀린 회차가 돌지 않으니 정한 시각을 말한다(카본 검수 G1)
    if (at < slot - T.near && now <= slot - T.near) return at > now ? at : null;
  }
  return slot;
}

/* 9시에서 옮길지 묻는 계정의 답(5-1). 'move'는 밤 11시로 옮기고, 'keep'은 지금 시각 그대로 둔다. 어느 쪽이든 고른 것으로 적고 묻기를 지운다.
   바꾼 때는 시각이 바뀌는 「옮기기」만 적는다. 「그대로」는 오늘 아침 몫을 건드리지 않는다. 묻는 계정이 아니거나 모르는 답이면 받은 값을 그대로 돌려준다 */
export function answerAsk(s, choice, now = Date.now()) {
  if (!s?.ask || (choice !== 'move' && choice !== 'keep')) return s;
  return withTime(s, choice === 'move' ? DEFAULT_TIME : s.time, now);
}

const jong = word => { const c = String(word || '').trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0; };
const eul = word => `${word}${jong(word) ? '을' : '를'}`;
const ro = word => { const j = jong(word); return `${word}${j && j !== 8 ? '으로' : '로'}`; };
const h12 = h => (h % 12 === 0 ? 12 : h % 12);
const pad = n => String(n).padStart(2, '0');
/* '23:00' → 「밤 11시」, '15:30' → 「오후 3시 30분」, '02:00' → 「새벽 2시」. 21시부터 23시는 밤, 0시부터 4시는 새벽이다(5-3) */
export function timeWords(time) {
  const t = parseTime(time) || parseTime(DEFAULT_TIME);
  const half = t.h >= 21 ? '밤' : t.h < 5 ? '새벽' : t.h < 12 ? '오전' : '오후';
  return `${half} ${h12(t.h)}시${t.m ? ` ${t.m}분` : ''}`;
}
const hm = at => { const d = new Date(at), h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${h12(h)}:${pad(d.getMinutes())}`; };
/* 「오늘 오전 9:02」, 「어젯밤 11:02」(어제 21시 뒤), 「어제 오후 3:10」, 「12월 12일 오전 9:00」 */
export function clockWords(at, now = Date.now()) {
  const t = num(at);
  if (t == null || t <= 0) return '';
  if (sameDay(t, now)) return `오늘 ${hm(t)}`;
  const d = new Date(t), y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (sameDay(t, y.getTime())) return d.getHours() >= 21 ? `어젯밤 ${h12(d.getHours())}:${pad(d.getMinutes())}` : `어제 ${hm(t)}`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm(t)}`;
}
/* 9시에서 옮길지 묻는 글과 두 단추의 글({ say, move, keep }, 5-1). 묻는 계정이 아니거나 꺼져 있으면 null */
export function askWords(s) {
  if (!s?.on || !s.ask) return null;
  const to = ro(timeWords(DEFAULT_TIME)), t = parseTime(s.time) || parseTime(OLD_TIME);
  return { say: `매일 점검을 ${to} 옮길까요? 아침에 열면 목록이 정리돼 있습니다.`, move: `${to} 옮기기`, keep: `${h12(t.h)}시${t.m ? ` ${t.m}분` : ''} 그대로` };
}
/* 끝까지 돈 회차가 아직 없는가(머리의 「준비를 마쳤습니다.」, 3-1) */
export const neverRan = s => !s?.last;
/* 머리 글의 <첫 몫>과 <다음 몫>(3-1): 다음에 저절로 점검하는 때를 세 갈래로 말한다({ kind, words }).
   soon: 지난 몫을 따라잡을 조건이 서 있어 곧 돈다(「잠시 뒤」). at: 앞으로 올 정한 시각(「오늘 밤 11시에」, 「내일 오후 3시 30분에」). off: 꺼짐(빈 글, 부르는 쪽이 「다시 점검하면」으로 말한다).
   처음 본 때나 바꾼 때보다 앞선 몫, 한 시간 안에 다음 시각이 오는 몫, 세 번 버려진 몫, 처음 본 날 처음 안내에 막힌 몫은 다음 시각으로 말해 이미 지난 시각을 말하지 않는다.
   다시 보기는 몫이 아니라 세지 않는다 */
export function nextSlotWords(s, now, { firstrun = false } = {}) {
  if (!s?.on) return { kind: 'off', words: '' };
  const l = s.last;
  if (live(s, now) && (!l || l.startedAt < slotOf(s.time, now)) && !near(s, now) && !triedOut(s, now) && !firstDay(s, now, firstrun)) return { kind: 'soon', words: '잠시 뒤' };
  return { kind: 'at', words: `${sameDay(nextSlot(s.time, now), now) ? '오늘' : '내일'} ${timeWords(s.time)}에` };
}
/* 오늘 상태줄의 매일 점검 한 줄({ kind, text, last }). names는 줄 열쇠 → 사람이 읽는 이름.
   kind는 off(꺼짐, 빈 글), firstrun(처음 본 날 처음 안내가 남음), stop(버려져 멈춤), wait(기다림), unread(읽지 못한 줄), auto(저절로 끝남), manual(사람이 돌림)이다.
   목록은 unread와 stop이면 이 글을 묻기 글보다 먼저 보인다. 모든 시각 말은 저장된 시각으로 만든다(5-3).
   버려져 멈춤, 다음 때가 있는 읽지 못함, 다음 시각에 함께 볼 읽지 못함, 세 번을 채운 읽지 못함, 끝남의 차례로 고른다.
   놓친 몫을 따로 말하지 않는다. 끝난 회차는 끝난 때를 그대로 말해(「어젯밤 11:02에」, 「오늘 오전 8:10에」) 틀린 날 말이 서지 않는다.
   last는 이 줄이 마지막 점검 때를 말하는가다. 말하면 오늘 오른쪽 머리 아래의 「마지막 점검 n분 전」을 되풀이하지 않는다 */
export function scheduleLine(s, now, { firstrun = false, names = {} } = {}) {
  const out = (kind, text, last = false) => ({ kind, text, last });
  if (!s?.on) return out('off', '');
  const every = `매일 ${timeWords(s.time)}에 저절로 점검합니다.`;
  if (firstDay(s, now, firstrun)) return out('firstrun', `처음 안내를 마치면 ${every}`);
  const l = s.last, from = Math.max(slotOf(s.time, now), floorOf(s));
  if (live(s, now) && triedOut(s, now)) return out('stop', '저절로 점검을 마치지 못했습니다. 한 번 직접 점검해 주세요.');
  if (!l) return out('wait', every);
  if (l.startedAt < from) return out('wait', `${every} 마지막 점검은 ${clockWords(l.doneAt, now)}입니다.`, true);
  // 이름은 둘까지 대고, 셋부터는 첫 이름과 남은 수로 줄인다(상태줄이 두 줄을 넘지 않게)
  const named = list => { const w = list.map(([k]) => names[k] || '').filter(Boolean); return w.length > 2 ? `${w[0]} 외 ${w.length - 1}가지를` : w.length ? eul(w.join(', ')) : '몇 가지를'; };
  const open = openRows(s, now), again = open.filter(([, r]) => rereadable(s, r, now));
  if (again.length) { const at = nextRetryAt(s, now); return out('unread', `${named(again)} 읽지 못해 ${at <= now ? '곧' : `${hm(at)}에`} 다시 봅니다.`); }
  if (open.length && open.every(([, r]) => r.n < T.rowTries)) return out('unread', `${named(open)} 읽지 못해 ${timeWords(s.time)} 점검 때 다시 봅니다.`);
  if (open.length) return out('unread', `${named(open)} 읽지 못했습니다. 다시 점검하면 한 번 더 봅니다.`);
  return l.auto ? out('auto', `${clockWords(l.doneAt, now)}에 저절로 점검했습니다.`, true) : out('manual', `마지막 점검 ${clockWords(l.doneAt, now)}`, true);
}
export const scheduleWords = (s, now, opts) => scheduleLine(s, now, opts).text;
