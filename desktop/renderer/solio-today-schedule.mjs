/* 솔리오 오늘 점검의 「매일 정한 시각」(docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 2절).
   계정마다 화면 저장소 synk.solio.today.<계정 열쇠>에 켬, 시각, 처음 본 때, 마지막으로 끝까지 돈 회차, 연달아 버려진 저절로 회차의 수,
   그리고 그 시각 몫의 줄 장부(book)를 둔다. 장부는 읽지 못한 줄을 줄마다 센다(3회차 멈춤 뒤 Fable 설계 검토의 A2).
   여기에는 셈만 둔다. 언제 돌릴지 확인하고 회차를 띄우는 일은 orb-face.mjs가 한다 */
export const TODAY_SCHEDULE_KEY = 'synk.solio.today.';
export const TODAY_SCHEDULE_TIMING = Object.freeze({
  tick: 60_000,          // 확인 간격(창이 숨어도 돈다)
  settle: 120_000,       // 회원 판정 뒤 첫 읽기를 기다리는 가장 긴 때
  retry: 15 * 60_000,    // 버려진 회차를 다시 띄우기까지
  reread: 60 * 60_000,   // 읽지 못한 줄을 다시 보기까지
  tries: 3,              // 정한 시각 몫마다 연달아 버려진 저절로 회차의 한도
  rowTries: 3,           // 줄마다 저절로 회차에서 읽지 못한 한도
  skew: 5 * 60_000,      // 이만큼 넘게 미래인 저장값은 시계가 틀렸던 것으로 보고 버린다
});
const T = TODAY_SCHEDULE_TIMING;
const DEFAULT_TIME = '09:00';
const ROW_KEY = /^[a-z]{2,12}$/;
const WHY = new Set(['timeout', 'error', 'none']);
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/* 'HH:MM' → {h, m}. 틀린 글은 null */
export function parseTime(text) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(text ?? '').trim());
  return m ? { h: Number(m[1]), m: Number(m[2]) } : null;
}
/* 저장된 값을 읽는다. 깨졌거나 모르는 값은 기본값으로, 미래로 저장된 시각(시계가 앞서 있던 때)은 버린다.
   장부에서 때가 깨졌거나 미래인 줄은 그 줄만 지운다(다시 보기 한 번을 잃을 뿐이다) */
export function normalizeSchedule(raw, now = Date.now()) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const o = isObj(v) ? v : {};
  const ahead = at => at > now + T.skew;
  const on = typeof o.on === 'boolean' ? o.on : true;
  const time = parseTime(o.time) ? String(o.time).trim() : DEFAULT_TIME;
  const since0 = num(o.since);
  const since = since0 != null && since0 > 0 && !ahead(since0) ? since0 : now;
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
  return { v: 1, on, time, since, last, tries, book };
}
/* 오늘 그 시각(이 PC의 지역 시각) */
export function slotAt(time, now) {
  const t = parseTime(time) || parseTime(DEFAULT_TIME);
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.h, t.m, 0, 0).getTime();
}
const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };
/* 지금 시각 몫의 장부. 시각을 바꿨거나 날이 바뀌었으면 앞 몫의 장부는 쓰지 않는다 */
const bookOf = (s, now) => (s?.book && s.book.slot === slotAt(s.time, now) ? s.book : null);
/* 읽지 못한 채 남은 줄(읽음으로 닫힌 줄은 때가 null이다) */
const openRows = (s, now) => Object.entries(bookOf(s, now)?.rows || {}).filter(([, r]) => r.at !== null);
/* 다시 볼 줄: 읽지 못한 채 남았고 저절로 회차에서 세 번을 채우지 않았으며, 한 시간 뒤가 그날 안인 줄.
   그날 몫의 장부는 자정에 끝나 다시 보지 않으므로, 밤 11시 넘어 읽지 못한 줄은 다시 본다고 약속하지 않는다(카본 화면 검수 F1) */
const rereadable = (r, now) => r.n < T.rowTries && sameDay(r.at + T.reread, now);
export const retryRows = (s, now) => openRows(s, now).filter(([, r]) => rereadable(r, now)).map(([key, r]) => ({ key, ...r }));
/* 다음에 다시 보는 때: 다시 볼 줄 가운데 가장 이른 때에 한 시간을 더한다. 없으면 null */
export function nextRetryAt(s, now) {
  const list = retryRows(s, now);
  return list.length ? Math.min(...list.map(r => r.at)) + T.reread : null;
}
/* 오늘 몫이 남았는가. 정한 시각 뒤에 시작해 끝까지 돈 회차가 있으면 끝이다. 정한 시각 전에 시작한 회차는 뒤에 끝나도 치지 않는다.
   끝난 뒤에도 장부에 다시 볼 줄이 있고 그 때가 되었으면 다시 띄운다 */
export function isDue(s, now) {
  if (!s?.on) return false;
  const slot = slotAt(s.time, now);
  if (now < slot) return false;
  const l = s.last;
  if (!l || l.startedAt < slot) return true;
  const next = nextRetryAt(s, now);
  return next != null && now >= next;
}
/* 이번 시각 몫으로 저절로 더 띄울 수 있는가(연달아 버려진 것이 세 번 미만이고, 앞 시도에서 15분 뒤) */
export function canTry(s, now) {
  const slot = slotAt(s.time, now), t = s.tries;
  if (!t || t.slot !== slot) return true;
  return t.n < T.tries && now - t.at >= T.retry;
}
const triedOut = (s, now) => { const t = s.tries; return !!t && t.slot === slotAt(s.time, now) && t.n >= T.tries; };
/* 처음 안내가 남은 계정은 이 PC에서 처음 본 날에는 저절로 돌리지 않는다. 처음 안내보다 점검이 먼저 화면을 덮지 않게 한다 */
export const firstDay = (s, now, firstrun) => firstrun === true && sameDay(s.since, now);
/* 지금 저절로 띄워도 되는가. 화면 쪽 조건(솔리오 공간, 회원, 첫 읽기, 다른 회차)은 부르는 쪽이 본다 */
export function shouldAutoRun(s, now, { firstrun = false } = {}) {
  return isDue(s, now) && canTry(s, now) && !firstDay(s, now, firstrun);
}
/* 저절로 띄울 때 시도를 센다. 끝까지 돈 회차가 0으로 되돌리므로, 이 수는 연달아 버려진 회차의 수다 */
export function noteAutoStart(s, now) {
  const slot = slotAt(s.time, now), t = s.tries;
  return { ...s, tries: { slot, n: t && t.slot === slot ? t.n + 1 : 1, at: now } };
}
/* 끝까지 돈 회차를 적는다. 버려진 회차는 부르는 쪽이 적지 않는다.
   read: 이번에 읽은 줄(끝냄과 경고), unread: 읽지 못한 줄, why: 줄마다 까닭(timeout, error, none).
   정한 시각 뒤에 시작한 회차는 사람이 눌렀든 저절로든 그 몫의 장부를 고친다. 장부의 줄은 셋 가운데 하나로 반드시 옮긴다.
   읽었으면 시도 수를 지킨 채 읽음으로 닫고(같은 몫에서 다시 실패하면 이어 센다), 읽지 못했으면 때와 까닭을 고치며,
   이번 회차가 돌지 않았거나 건너뛴 줄은 지운다. 줄의 시도 수는 저절로 회차의 실패만 센다.
   저절로 끝났고 읽지 못한 줄이 없으면 그 몫의 「마쳤습니다」를 적는다(said). 끝까지 돌았으므로 버려진 회차의 셈은 0으로 되돌린다 */
export function noteRunDone(s, { startedAt, doneAt, auto = false, read = [], unread = [], why = {} } = {}) {
  const st = num(startedAt), dn = num(doneAt);
  if (st == null || dn == null || dn < st) return s;
  const next = { ...s, last: { startedAt: st, doneAt: dn, auto: auto === true } };
  const slot = slotAt(s.time, st);
  if (st < slot) return next;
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

const hasBatchim = word => { const c = String(word || '').trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : false; };
const eul = word => `${word}${hasBatchim(word) ? '을' : '를'}`;
/* '09:00' → 「오전 9시」, '15:30' → 「오후 3시 30분」 */
export function timeWords(time) {
  const t = parseTime(time) || parseTime(DEFAULT_TIME);
  const half = t.h < 12 ? '오전' : '오후', h = t.h % 12 === 0 ? 12 : t.h % 12;
  return `${half} ${h}시${t.m ? ` ${t.m}분` : ''}`;
}
const hm = at => { const d = new Date(at); const h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')}`; };
/* 「오늘 오전 9:02」, 「어제 오후 3:10」, 「12월 12일 오전 9:00」 */
export function clockWords(at, now = Date.now()) {
  const t = num(at);
  if (t == null || t <= 0) return '';
  if (sameDay(t, now)) return `오늘 ${hm(t)}`;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (sameDay(t, y.getTime())) return `어제 ${hm(t)}`;
  const d = new Date(t);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm(t)}`;
}
/* 오늘 왼쪽의 한 줄({ text, last }). 꺼져 있으면 빈 글이다(부르는 쪽이 지금 글을 쓴다). names는 줄 열쇠 → 사람이 읽는 이름.
   정한 시각 뒤에는 버려져 멈춤, 다음 때가 있는 읽지 못함, 세 번을 채운 읽지 못함, 끝남의 차례로 고른다.
   last는 이 줄이 마지막 점검 때를 말하는가다. 말하면 오늘 오른쪽 머리 아래의 「마지막 점검 n분 전」을 되풀이하지 않는다 */
export function scheduleLine(s, now, { firstrun = false, names = {} } = {}) {
  const out = (text, last = false) => ({ text, last });
  if (!s?.on) return out('');
  const every = `매일 ${timeWords(s.time)}에 저절로 점검합니다.`;
  if (firstDay(s, now, firstrun)) return out(`내일부터 ${every}`);
  const slot = slotAt(s.time, now), l = s.last;
  const waiting = l ? out(`${every} 마지막 점검은 ${clockWords(l.doneAt, now)}입니다.`, true) : out(every);
  if (now < slot) return waiting;
  if (triedOut(s, now)) return out('오늘 저절로 점검을 마치지 못했습니다. 한 번 직접 점검해 주세요.');
  if (!l || l.startedAt < slot) return waiting;
  const named = list => { const w = list.map(([k]) => names[k] || '').filter(Boolean); return w.length ? eul(w.join(', ')) : '몇 가지를'; };
  const open = openRows(s, now), again = open.filter(([, r]) => rereadable(r, now));
  if (again.length) { const at = nextRetryAt(s, now); return out(`${named(again)} 읽지 못해 ${at <= now ? '곧' : `${hm(at)}에`} 다시 봅니다.`); }
  if (open.length) return out(`${named(open)} 읽지 못했습니다. 다시 점검하면 한 번 더 봅니다.`);
  return out(l.auto ? `오늘 ${hm(l.doneAt)}에 저절로 점검했습니다.` : `마지막 점검 ${clockWords(l.doneAt, now)}`, true);
}
export const scheduleWords = (s, now, opts) => scheduleLine(s, now, opts).text;
