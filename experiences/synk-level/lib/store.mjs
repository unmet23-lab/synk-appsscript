// 이 기기의 기록 하나(synk.level.v1). 바깥으로 보내지 않는다.
//   done   끝낸 15분 공부의 모음('u13-01' ~ 'u13-24'). 늘기만 한다
//   plan   고른 시험, 시작한 날, 하루 몇 개, 바꾼 때. given은 다른 SYNK 앱에서 정하신 날에 맞춰 골라만 둔 것이라, 직접 고르시거나 시작하시기 전에는 열 때마다 다시 본다
//   seat   시작할 자리(0 한글, 1 첫 말, 2 2급, 3 3급, 4 4급, 5 모의시험), 어디서 나왔는지, 정한 때
//   scores 넣은 점수. 이어 하기 주소에 싣지 않는다
//   check  하던 10분 확인. 이어 하기 주소에 싣지 않는다
//   missed 단원마다 틀린 문항. 이어 하기 주소에 싣지 않는다
//   day    오늘의 칸을 세는 날과 그날 처음 연 때 남아 있던 공부의 수(lib/unit.mjs의 todayOf)
//   now    하던 15분 공부 하나: 어디까지 했는지, 맞힌 수, 쓰던 글. 끝내면 비운다. 이어 하기 주소에 싣지 않는다
//   moved  다른 기기에서 옮겨 온 단원. 틀린 기록은 따라오지 않으니 그 단원의 6일을 시작하기 전에 알린다. 이어 하기 주소에 싣지 않는다
//   going  열린 단원을 다 끝내고 「계속하고 싶어요」를 눌렀는지. 연결이 없어 못 보냈으면 다음에 열 때 보낸다(lib/level-action.mjs의 dueOf)
//   sent   이미 보낸 익명 행동 이름
export const KEY = 'synk.level.v1';
export const BLOCK = /^u\d{2}-(0[1-9]|1\d|2[0-4])$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const obj = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null);
const list = (v, ok) => [...new Set((Array.isArray(v) ? v : []).filter(ok))];
const text = (v) => typeof v === 'string' && v.length > 0 && v.length < 60;
const time = (v) => Number.isFinite(v) && v > 0;
const point = (v) => (Number.isInteger(v) && v >= 0 && v <= 100 ? v : null);

export function cleanPlan(v) {
  const p = obj(v);
  return p && Number.isInteger(p.round) && p.round > 0 && p.round < 1000 && YMD.test(p.start ?? '') && Number.isInteger(p.blocks) && p.blocks >= 2 && p.blocks <= 6 && time(p.at)
    ? { round: p.round, start: p.start, blocks: p.blocks, at: p.at, ...(p.given === true ? { given: true } : {}) } : null;
}
export function cleanSeat(v) {
  const s = obj(v);
  return s && Number.isInteger(s.at) && s.at >= 0 && s.at <= 5 && time(s.when) ? { at: s.at, from: text(s.from) ? s.from : 'pick', when: s.when, ...(Number.isInteger(s.unheard) && s.unheard > 0 ? { unheard: s.unheard } : {}) } : null;
}
function cleanScores(v) {
  const s = obj(v);
  if (!s || ![1, 2].includes(s.exam)) return null;
  return { exam: s.exam, listening: point(s.listening), writing: s.exam === 2 ? point(s.writing) : null, reading: point(s.reading) };
}
function cleanCheck(v) {
  const c = obj(v);
  if (!c || !text(c.rev) || !Array.isArray(c.answers) || c.answers.length > 12) return null;
  const answers = c.answers.filter((a) => obj(a) && text(a.id) && [1, 2, 3, 4].includes(a.level) && typeof a.ok === 'boolean').map((a) => ({ id: a.id, level: a.level, ok: a.ok, ...(a.swapped === true ? { swapped: true } : {}) }));
  return answers.length === c.answers.length ? { rev: c.rev, sound: c.sound !== false, lost: list(c.lost, text), answers } : null;
}
const count = (v, most) => Number.isInteger(v) && v >= 0 && v <= most;
function cleanDay(v) {
  const d = obj(v);
  return d && YMD.test(d.on ?? '') && count(d.left, 999) ? { on: d.on, left: d.left } : null;
}
const WRITING = 2000; // 한 칸에 쓰는 글의 끝. 53번 글이 300자다
function cleanNow(v) {
  const n = obj(v);
  if (!n || !BLOCK.test(n.id ?? '') || !count(n.at, 99) || !count(n.asked, 99) || !count(n.right, n.asked)) return null;
  const words = {};
  for (const [key, value] of Object.entries(obj(n.words) ?? {})) if (/^[a-z0-9-]{1,12}$/.test(key) && typeof value === 'string' && value) words[key] = value.slice(0, WRITING);
  const ids = list(n.ids, text);
  return { id: n.id, at: n.at, asked: n.asked, right: n.right, ...(ids.length ? { ids: ids.slice(0, 24) } : {}), ...(Object.keys(words).length ? { words } : {}), ...(count(n.left, 3600) ? { left: n.left } : {}) };
}
/** 저장된 값을 믿지 않고 칸마다 꼴을 본다. 어긋난 칸만 비운다 */
export function clean(raw) {
  const r = obj(raw) ?? {};
  const missed = {};
  for (const [unit, ids] of Object.entries(obj(r.missed) ?? {})) if (/^u\d{2}$/.test(unit)) missed[unit] = list(ids, text);
  return { v: 1, done: list(r.done, (x) => typeof x === 'string' && BLOCK.test(x)), plan: cleanPlan(r.plan), seat: cleanSeat(r.seat), scores: cleanScores(r.scores), check: cleanCheck(r.check), missed, day: cleanDay(r.day), now: cleanNow(r.now), moved: /^u\d{2}$/.test(r.moved) ? r.moved : null, going: r.going === true, sent: list(r.sent, text) };
}
export const union = (a, b) => [...new Set([...a, ...b])];
/** 정하신 시험. 다른 앱의 날에 맞춰 골라만 둔 것(given)은 공부를 시작하시기 전에는 정하신 것이 아니다 */
export const keptPlan = ({ plan, done = [], now }) => (plan?.given && !(done.length || now) ? null : plan ?? null);

/** 다시 왔을 때 설 화면. opened는 열린 단원이 있는지. 공부를 시작한 사람은 언제나 오늘부터 서고, 그다음은 하다 만 10분 확인, 4급이 아닌 자리, 고른 시험 차례다 */
export function homeOf({ plan, seat, check, done, now }, opened) {
  if (opened && (done.length || now)) return 'today';
  if (check) return 'check';
  if (seat && seat.at !== 4) return 'seat';
  if (plan) return 'plan';
  return seat ? 'seat' : 'ask';
}

const safeStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** kept가 거짓이면 이 브라우저가 저장을 막아 둔 것이다. 화면은 그대로 돌고 닫으면 사라진다 */
export function openStore(storage = safeStorage()) {
  let kept = true;
  const read = () => { try { const t = storage?.getItem(KEY); return clean(t ? JSON.parse(t) : null); } catch { return clean(null); } };
  const write = () => { try { storage.setItem(KEY, JSON.stringify(data)); kept = true; } catch { kept = false; } };
  let data = read();
  try { storage.setItem(`${KEY}.probe`, '1'); storage.removeItem(`${KEY}.probe`); } catch { kept = false; }
  return {
    get: () => data,
    get kept() { return kept; },
    /** 다른 창에서 바뀐 기록을 다시 읽는다. 바뀌었으면 참 */
    refresh() {
      if (!kept) return false;
      const last = read(), same = JSON.stringify(last) === JSON.stringify(data);
      if (!same) data = last;
      return !same;
    },
    set(patch) {
      const last = kept ? read() : data; // 다른 창이 그 사이 적은 것(쓰던 글, 틀린 기록, 바꾼 시험) 위에 이번에 바뀐 칸만 얹는다
      data = clean({ ...last, ...patch });
      data.done = union(last.done, data.done);
      data.sent = union(last.sent, data.sent);
      write();
      return data;
    },
    /** 기록을 지운다. 이미 보낸 익명 행동의 이름만 남긴다. 다시 시작해도 한 브라우저에서 두 번 세지 않는다 */
    clear() { data = clean({ sent: data.sent }); write(); return data; },
  };
}
