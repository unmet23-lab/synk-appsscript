// 회원 이해 엔진. 앱이 부르는 것은 넷뿐이고, 쓰는 순간에는 AI를 부르지 않는다.
//
//   note   방금 한 일을 적는다          fit    이 앱의 빈칸을 채운다
//   next   다음에 열 하나를 권한다       answer 그대로 쓰심, 되돌리심을 받는다
//
// 상자에는 「한 일」의 원본이 없다. 축과 앱마다 작은 합계 하나만 남는다.
// 그래서 다른 앱으로 넘어가는 것은 기록이 아니라 값 하나이고, 기기 두 대의 상자는 저절로 합쳐진다.
//
// 한 일 한 줄: { at, app, act, thing, result, ms, expect, help, hour, by }
//   by가 'said'면 본인이 말하거나 고른 것, 없으면 행동에서 본 것이다. 담거나 찜한 것처럼 하신 일이 곧 말씀인 것은 표의 줄(said)이 정한다.
//   「오늘은 일식」처럼 그날치로 고르신 것은 by 없이 적는다. 한 번 본 것일 뿐이라 되풀이되어야 다른 앱으로 건너간다.
//
// 표(tables)는 다섯이다: kind 앱의 무리(study play trip rest work), axes 아는 것, needs 앱마다 필요한 칸,
//   calls 언제 무엇을 권하나, bridges 앱에서 앱으로 옮겨도 맞는 정도. 앱마다 다른 값은 dialects(값.mjs)가 맞춘다.
//
// 상자를 브라우저에 두고 꺼내는 일은 shelf가 맡는다. 앱은 상자를 직접 고치지 않는다.

export const DAY = 86400000;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const time = (v) => (typeof v === 'number' ? v : Date.parse(v));
const fade = (age, half) => (half ? 2 ** (-Math.max(0, age) / (half * DAY)) : 1);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const copy = (x) => JSON.parse(JSON.stringify(x)); // 몽골에는 iOS 15에서 멈춘 아이폰이 남아 있다. 그 사파리에 없는 structuredClone을 쓰지 않는다
// 둘 가운데 나중 것. 같은 때면 더 많이 센 것, 그것도 같으면 글자 차례라 어느 쪽에서 합쳐도 같다
const later = (a, b) => (!a ? b : !b ? a : (b.at - a.at || (b.n ?? 0) - (a.n ?? 0) || (JSON.stringify(b) > JSON.stringify(a) ? 1 : -1)) > 0 ? b : a);
const both = (a, b, pick) => Object.fromEntries([...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].map((k) => [k, pick(a?.[k], b?.[k])]));

// dev는 상자의 번호다. 한 줄은 「아는 것 | 앱 | 상자」마다 하나라, 상자 둘을 합쳐도 두 번 세지 않는다
export const empty = (dev = '') => ({ v: 1, dev, rows: {}, words: {}, never: {}, fixed: {}, off: {}, told: {}, cut: {}, open: null });

/* ── 0. 앱마다 다른 값을 한 벌로 맞춘다. 짝이 없는 값은 undefined라 적히지도 들어가지도 않는다 ── */

const pairsOf = ({ dialects = {} }, axis, app, slot) => dialects[axis]?.[`${app}.${slot}`] ?? dialects[axis]?.[app];
function through(pairs, v, from, skip) {
  if (!pairs || v === undefined || v === null) return v;
  if (Array.isArray(v)) { const l = [...new Set(v.map((x) => through(pairs, x, from, skip)).filter((x) => x !== undefined))]; return l.length || !v.length ? l : undefined; } // 모두 끄신 빈 목록은 빈 목록 그대로 말씀이다
  return pairs.find((p) => p[from] === v && p[2] !== skip)?.[1 - from];
}
export const ours = (tables, axis, app, v) => through(pairsOf(tables, axis, app), v, 1, '>');
export const theirs = (tables, axis, app, v, slot) => through(pairsOf(tables, axis, app, slot), v, 0, '<');

/* ── 1. 방금 한 일을 적는다 ── */

function matches(rule, e) {
  if (rule.app && ![rule.app].flat().includes(e.app)) return false;
  if (rule.act && rule.act !== e.act) return false;
  return Object.entries(rule.if ?? {}).every(([k, want]) => [want].flat().includes(e[k]));
}
function reading(rule, e) {
  if ('value' in rule) return rule.value;
  // 앱마다 한 문제의 길이가 다르다. 그 앱에서 보통 걸리는 시간과 견준 값만 상자에 들어간다
  if (rule.of === 'pace') return e.ms > 0 && e.expect > 0 ? clamp(Math.log(e.ms / e.expect), -1.5, 1.5) : undefined;
  if (rule.of === 'minutes') return e.ms > 0 ? e.ms / 60000 : undefined;
  if (rule.of === 'hour') return Math.floor((e.hour ?? new Date(time(e.at)).getHours()) / 3); // 하루를 여덟으로 나눈 때
  if (rule.day && e[rule.of] !== null && !/^\d{4}-\d{2}-\d{2}$/.test(e[rule.of])) return undefined; // 날까지 정하신 것만 적는다. 달만 고르신 것으로 며칠 남았다고 세지 않는다
  return e[rule.of];
}
// 갈래의 이름표. 숫자와 참거짓은 #을 붙여 두었다가 읽을 때 원래 꼴로 돌린다
const tag = (v) => (typeof v === 'string' && v[0] !== '#' ? v : `#${JSON.stringify(v)}`);
const untag = (k) => (k[0] === '#' ? JSON.parse(k.slice(1)) : k);
const STEPS = [4, 8, 16, 32, Infinity], MIDS = [3, 6, 12, 24, 45]; // 한 번에 쓰는 시간(분)의 다섯 칸과 그 칸의 대푯값
const PARTS = {
  share: (v, w) => ({ y: w * Number(v), n: w * (1 - Number(v)) }),
  pace: (v, w) => ({ s: w * v, n: w }),
  middle: (v, w) => ({ [STEPS.findIndex((s) => v < s)]: w }),
  liked: (v, w) => Object.fromEntries([v].flat().map((k) => [tag(k), w])),
  latest: (v, w) => ({ [tag(v)]: w }),
};
const MOST = 40; // 한 줄에 두는 갈래의 끝

// 합계 한 줄에 하나를 더한다. 늦게 닿은 일도 제때 적은 것과 같아지도록 서로의 때에 맞춰 옅게 한다
function add(r, parts, at, half) {
  const old = fade(at - r.at, half), late = fade(r.at - at, half);
  for (const k of Object.keys(r.sums)) r.sums[k] *= old;
  for (const [k, w] of Object.entries(parts)) r.sums[k] = (r.sums[k] ?? 0) + w * late;
  const rest = Object.keys(r.sums).filter((k) => !(k in parts)); // 방금 적은 갈래는 빼지 않는다
  for (const k of rest.sort((x, y) => r.sums[x] - r.sums[y]).slice(0, Math.max(0, Object.keys(r.sums).length - MOST))) delete r.sums[k];
  r.at = Math.max(r.at, at);
}
const recent = (o) => Object.keys(o).sort((x, y) => o[y] - o[x] || x.localeCompare(y));
// 취향처럼 여럿을 고를 수 있는 것은 하나씩 더하고, 목록째 주시면 그 목록으로 바꾼다. 고르신 것마다 언제였는지 두고, base보다 앞선 것은 바꾸시기 전의 것이다.
// 목록은 적힌 차례도 말씀이라, 앞의 것이 천분의 일 밀리초씩 늦은 셈으로 적어 차례를 지킨다
const tidy = (s) => ({ ...s, v: Object.fromEntries(recent(s.v).filter((k) => s.v[k] >= s.base).slice(0, MOST).map((k) => [k, s.v[k]])) });
function chosen(said, v, at) {
  const s = said ?? { v: {}, at, base: 0 }, list = [v].flat().slice(0, MOST), nth = (i) => at - i / 1000;
  return talk(s, { v: Object.fromEntries(list.map((k, i) => [tag(k), nth(i)])), at, base: Array.isArray(v) ? nth(Math.max(0, list.length - 1)) : 0 });
}
const most = (x = 0, y = 0) => Math.max(x, y);
const talk = (x, y) => (x && y && 'base' in x ? tidy({ v: both(x.v, y.v, most), at: most(x.at, y.at), base: most(x.base, y.base) }) : later(x, y));
const saidAt = (box, id) => Object.entries(box.rows).reduce((t, [k, r]) => (r.said && k.startsWith(`${id}|`) ? most(t, r.said.at) : t), box.fixed[id]?.at ?? 0);

export function note(box, tables, e, dev = box.dev) {
  const { axes, kind = {} } = tables, at = time(e.at);
  if (at <= cutOf(box, e.app)) return box; // 지우신 때보다 앞선 일은 늦게 와도 적지 않는다
  // 싫다고 하신 것은 점수를 깎지 않고 따로 적어 둔다. 다시 고르시면 풀린다
  if (e.act === 'hide' || e.act === 'show') { const n = (box.never[e.pick] ??= {}); n[e.app] = later(n[e.app], { v: e.act === 'hide', at }); return box; }
  for (const axis of axes) {
    if (axis.how === 'words' || axis.how === 'never') continue;
    for (const rule of axis.from) {
      if (!matches(rule, e)) continue;
      const v = ours(tables, axis.id, e.app, reading(rule, e));
      if (v === undefined || (v === null && !(e.by === 'said' && axis.how === 'latest'))) continue; // 고르신 것을 비우시면 null이 적히고, 새로 고르시기 전까지 어디서나 빈칸이다
      const row = (box.rows[`${axis.id}|${e.app}|${dev}`] ??= { at, since: at, n: 0, sums: {} }), said = e.by === 'said' || rule.said;
      const parts = said ? {} : PARTS[axis.how](v, rule.weight ?? 1), last = !said && axis.same && saidAt(box, axis.id);
      row.since = Math.min(row.since, at);
      add(row, parts, at, axis.half);
      // 말씀은 합계에 섞지 않고 따로 둔다
      if (said) { row.said = axis.how === 'liked' ? chosen(row.said, v, at) : later(row.said, { v, at }); continue; }
      row.n += 1;
      if (axis.until) for (const k of Object.keys(parts)) (row.when ??= {})[k] = most(row.when?.[k], at); // 어제 고르신 것이 오늘 다른 것을 고르시는 순간 되살아나지 않게 갈래마다 때를 둔다
      // 말씀과 어긋나는지는 그 말씀 뒤의 행동만 놓고 본다. 말씀하시기 전의 버릇으로 되묻지 않는다
      if (last && at > last) { if (row.tail?.from !== last) row.tail = { from: last, at, sums: {} }; add(row.tail, parts, at, axis.half); }
    }
  }
  // 말 대장은 앱을 열 때 비운다. 한 번도 놓치지 않은 말은 한 달, 놓쳤다가 문제로 확인한 말은 넉 달만 둔다
  if (e.act === 'open') for (const [id, cells] of Object.entries(box.words)) if (faded(gather(cells), at)) delete box.words[id];
  if (e.thing && (e.result === 'right' || e.result === 'wrong')) {
    // 칸마다 「마지막으로 언제」만 둔다. 도움을 보고 맞힌 것은 맞힌 것으로 치지 않는다
    const c = ((box.words[e.thing] ??= {})[`${e.app}|${dev}`] ??= {}), mark = (k) => { c[k] = Math.max(c[k] ?? 0, at); };
    if (e.result === 'wrong') { c.wrong = (c.wrong ?? 0) + 1; if (at >= (c.miss ?? 0)) { if (e.why) c.why = e.why; else delete c.why; } mark('miss'); } else if (e.help > 0) mark('peek'); else mark(kind[e.app] === 'study' ? 'proof' : 'play');
  }
  return box;
}
// 말 대장은 번호마다, 그 안에서 다시 앱과 상자마다 한 칸이다. 그래야 한 앱의 것만 읽고, 한 앱의 것만 지우고, 합쳐도 두 번 세지 않는다
const MARKS = ['miss', 'peek', 'play', 'proof'];
function gather(cells, ok = () => true) {
  const out = { wrong: 0 };
  for (const [k, c] of Object.entries(cells)) {
    const app = k.split('|')[0]; if (!ok(app)) continue;
    out.wrong += c.wrong ?? 0;
    for (const m of MARKS) if (c[m] && (!out[m] || c[m] > out[m].at || (c[m] === out[m].at && app < out[m].app))) out[m] = { at: c[m], app, ...(m === 'miss' && c.why ? { why: c.why } : {}) };
  }
  return out;
}
function faded(w, now) {
  const t = (k) => w[k]?.at ?? 0, bad = Math.max(t('miss'), t('peek'));
  return bad ? t('proof') > bad && now - t('proof') > 120 * DAY : now - Math.max(t('play'), t('proof')) > 30 * DAY;
}

// 상자 둘을 합친다. 어느 쪽에서 합쳐도 같다. 같은 줄의 두 때라면 본 것은 더 많이 센 쪽이 나중 것이고, 말씀은 따로 합친다.
// 한쪽에서 지우신 것은 합치기 전에 양쪽에서 먼저 뺀다. 합친 뒤에 빼면 지우신 뒤에 새로 하신 일까지 옛 줄에 묻혀 사라진다
export function merge(a, b) {
  const cut = both(a.cut, b.cut, most), clean = (box) => sweep({ ...copy(box), cut }, (app, t) => t <= cutOf({ cut }, app));
  const x = clean(a), y = clean(b), who = a.who ?? b.who, out = { ...empty(a.dev), ...(who && { who }) };
  const line = (x, y) => { if (!x || !y) return x ?? y; const said = talk(x.said, y.said); return { ...((y.n - x.n || y.at - x.at || (JSON.stringify(y) > JSON.stringify(x) ? 1 : -1)) > 0 ? y : x), since: Math.min(x.since, y.since), ...(said ? { said } : {}) }; };
  const why = (x, y) => (most(x.miss) === most(y.miss) ? [x.why, y.why].filter(Boolean).sort()[0] : (most(y.miss) > most(x.miss) ? y : x).why); // 나중에 놓치신 쪽의 까닭. 까닭 없이 놓치셨으면 비운다
  const cell = (x = {}, y = {}) => ({ ...(why(x, y) && { why: why(x, y) }), ...Object.fromEntries(['wrong', ...MARKS].map((k) => [k, most(x[k], y[k])]).filter(([, v]) => v)) });
  const pick = { rows: line, words: (x, y) => both(x, y, cell), never: (x, y) => both(x, y, later), fixed: later, off: later, told: most, cut: most };
  for (const [k, f] of Object.entries(pick)) out[k] = both(x[k], y[k], f);
  out.open = later(x.open, y.open) ?? null;
  return out;
}
// 계정으로 올릴 것. 이 기기에만 두기로 한 것(한글 이름 카드)은 빼고 올린다
export const carry = (box, { axes }) => {
  const local = axes.filter((a) => a.local).map((a) => a.id), keep = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !local.includes(k.split('|')[0])));
  return { ...copy(box), rows: keep(box.rows), fixed: keep(box.fixed) };
};
// 한 앱에서 온 것을 모두 지운다. app이 '*'면 전부다. 지운 때(cut)가 남아서, 다른 기기나 계정에 있던 옛 상자와 합쳐도 되살아나지 않는다.
// 되돌리신 자리(off)는 한 앱만 지우실 때는 남긴다. 지웠다고 싫다고 하신 맞춤이 돌아오면 안 된다
export function forget(box, app, now = Date.now()) { box.cut[app] = most(box.cut[app], now); return sweep(box, (from) => app === '*' || from === app); }
const cutOf = (box, app) => most(box.cut[app], box.cut['*']);
function sweep(box, gone) {
  const drop = (o, bad) => { for (const [k, x] of Object.entries(o)) if (bad(k, x)) delete o[k]; }, none = (o) => !Object.keys(o).length;
  for (const [k, r] of Object.entries(box.rows)) {
    const app = k.split('|')[1], said = r.said;
    if (!gone(app, r.since)) continue;
    if (!said || gone(app, said.at)) { delete box.rows[k]; continue; }
    if ('base' in said) drop(said.v, (_, t) => gone(app, t)); // 지우신 뒤에 새로 하신 말씀만 남긴다
    box.rows[k] = { at: said.at, since: said.at, n: 0, sums: {}, said };
  }
  drop(box.words, (_, cells) => {
    drop(cells, (k, c) => {
      const app = k.split('|')[0], old = MARKS.filter((m) => c[m] && gone(app, c[m])); if (!old.length) return false;
      for (const m of old) delete c[m];
      if (c.miss) c.wrong = 1; else { delete c.wrong; delete c.why; }
      return !MARKS.some((m) => c[m]);
    });
    return none(cells);
  });
  drop(box.never, (_, by) => { drop(by, (app, x) => gone(app, x.at)); return none(by); });
  for (const o of [box.fixed, box.off, box.told]) drop(o, (_, x) => gone('*', x.at ?? x));
  if (box.open && gone('*', box.open.at)) box.open = null;
  return box;
}

/* ── 2. 축마다 한 칸으로 읽는다 ── */

const total = (s) => Object.values(s).reduce((x, y) => x + y, 0), top = (s) => Math.max(0, ...Object.values(s));
const HOW = {
  share: { weigh: (s) => (s.y ?? 0) + (s.n ?? 0), read: (s, [y, n] = [1, 1]) => (y + (s.y ?? 0)) / (y + n + (s.y ?? 0) + (s.n ?? 0)) }, // 어느 쪽인가 (0에서 1)
  pace: { weigh: (s) => s.n ?? 0, read: (s, _, need) => Math.exp((s.s ?? 0) / ((s.n ?? 0) + need)) }, // 보통과 견준 빠르기 (1이 보통, 1.4면 네 할 더 걸림)
  middle: { weigh: total, read: (s) => { const half = total(s) / 2; let run = 0; for (let i = 0; i < MIDS.length; i += 1) if ((run += s[i] ?? 0) >= half) return MIDS[i]; return undefined; } }, // 가운데 값
  liked: { named: (v) => v, weigh: top, read: (s) => recent(s).filter((k) => s[k] >= top(s) / 2).map(untag) }, // 자주 고른 차례. 셋을 한 번씩 고르신 것은 하나를 세 번 고르신 것이 아니라서, 맨 위의 것이 몇 번인지로 믿고 어쩌다 한 번인 것은 뺀다
  latest: { named: (v) => [v], weigh: top, sure: (s, need) => top(s) / (total(s) + need), read: (s) => untag(recent(s)[0]) }, // 늘 같은 때 여시는 분과 아무 때나 여시는 분은 횟수가 같아도 다르다
};

const sure1 = (value, at, by) => ({ value, sure: 1, n: 1, by, said: true, at });
// ok(축, 앱)이 아니라고 하는 앱의 것은 아예 없는 셈 치고 읽는다
export function read(box, { axes }, now, ok = () => true) {
  const me = {}, lines = Object.entries(box.rows).sort(([x], [y]) => (x < y ? -1 : 1)); // 늘 같은 차례로 읽어야 합친 차례에 답이 흔들리지 않는다
  for (const axis of axes) {
    if (axis.how === 'never') {
      // 어느 앱에서든 마지막에 하신 말씀을 따른다
      const on = Object.entries(box.never).map(([id, by]) => ({ id, ...Object.entries(by).filter(([app]) => ok(axis, app)).map(([app, x]) => ({ app, ...x })).reduce(later, null) })).filter((x) => x.v);
      if (on.length) me[axis.id] = sure1(on.map((x) => x.id).sort(), Math.max(...on.map((x) => x.at)), Object.fromEntries(on.map((x) => [x.app, 1])));
      continue;
    }
    if (axis.how === 'words') { const list = book(box, now, (from) => ok(axis, from)); if (list.length) me[axis.id] = { ...sure1(list, Math.max(...list.map((w) => w.last)), byApp(list)), n: list.length }; continue; }
    const fix = box.fixed[axis.id];
    const rows = lines.filter(([k]) => k.startsWith(`${axis.id}|`)).map(([k, r]) => ({ app: k.split('|')[1], ...r })).filter((r) => ok(axis, r.app));
    const told = rows.filter((r) => r.said).sort((x, y) => y.said.at - x.said.at), said = told[0];
    if (axis.how === 'liked' && (said || fix)) {
      // 앱마다 고르신 것을 모은다. 내 정보 화면에서 고치셨으면 그 목록에, 그 뒤에 새로 고르신 것만 앞에 더한다
      const at = {}, by = {}, whose = {}, base = told.reduce((o, r) => ({ ...o, [r.app]: most(o[r.app], r.said.base) }), {}); // 한 앱에서 목록째 바꾸시면 다른 기기에 남은 그 앱의 옛 목록도 물러난다
      for (const r of told) for (const [k, t] of Object.entries(r.said.v)) if (t >= base[r.app] && (!fix || t > fix.at)) { if (!(at[k] >= t)) { at[k] = t; whose[k] = r.app; } by[r.app] = 1; }
      const list = [...new Set([...recent(at).map(untag), ...(fix?.v ?? [])])];
      if (list.length) me[axis.id] = { ...sure1(list, Math.max(...Object.values(at), fix?.at ?? 0), fix?.v?.length ? { ...by, 본인: 1 } : by), whose: list.map((v) => whose[tag(v)] ?? '본인') }; // whose는 목록의 하나하나를 마지막으로 고르신 앱
      continue;
    }
    // 가장 나중 말씀 하나만 본다. 내 정보 화면에서 고치신 것도 말씀이다. 지우셨거나 그날이 지났으면 새로 말씀하시기 전까지 비워 둔다. 바꾸시기 전의 말씀으로 돌아가지 않는다
    const mine = fix && !(said && said.said.at > fix.at), last = mine ? fix : said?.said;
    if (last) { if (last.v !== null && !axis.until?.(last.v, now, last.at)) me[axis.id] = sure1(last.v, last.at, { [mine ? '본인' : said.app]: 1 }); continue; }
    const sums = {}, by = {}, how = HOW[axis.how], need = axis.need ?? 4;
    const parts = rows.map((r) => {
      const k = fade(now - r.at, axis.half), s = Object.fromEntries(Object.entries(r.sums).filter(([key]) => !axis.until?.(untag(key), now, r.when?.[key] ?? r.at)).map(([key, w]) => [key, w * k])); // 행동에서 본 날짜도 지나면 빠진다
      for (const [key, w] of Object.entries(s)) sums[key] = (sums[key] ?? 0) + w;
      return [r, s];
    });
    const w = how.weigh(sums); if (!(w > 0)) continue;
    const value = how.read(sums, axis.prior, need);
    let n = 0;
    // 온 곳은 지금 쓰는 값에 보탠 만큼만 센다. 골라 온 것이 여럿이면 뽑힌 것을 고르신 앱만 남는다
    for (const [r, s] of parts) { const x = how.named ? how.named(value).reduce((t, v) => t + (s[tag(v)] ?? 0), 0) : how.weigh(s); if (x > 0) { by[r.app] = (by[r.app] ?? 0) + x; n += r.n; } }
    me[axis.id] = { value, sure: how.sure?.(sums, need) ?? w / (w + need), n, by, said: false, at: Math.max(...rows.map((r) => r.at)) };
  }
  return me;
}
// 말씀과 요즘 행동이 어긋나면 바꾸지 않고 여쭐 거리만 낸다
export function doubt(box, axis, now, { enough = 5 } = {}) {
  if (!axis.same) return null;
  const rows = Object.entries(box.rows).filter(([k]) => k.startsWith(`${axis.id}|`)).map(([, r]) => r);
  const said = later(rows.map((r) => r.said).reduce((x, y) => later(x, y), null), box.fixed[axis.id]);
  if (!said || said.v === null) return null;
  const since = rows.map((r) => r.tail).filter((t) => t?.from === said.at), sums = {};
  for (const r of since) for (const [k, w] of Object.entries(r.sums)) sums[k] = (sums[k] ?? 0) + w * fade(now - r.at, axis.half);
  if (HOW[axis.how].weigh(sums) < enough || (HOW[axis.how].sure && top(sums) <= total(sums) / 2)) return null; // 아무 때나 여시는 분께 때가 바뀌었느냐고 묻지 않는다
  const seen = HOW[axis.how].read(sums, axis.prior, axis.need ?? 4);
  return axis.same(said.v, seen) ? null : { axis: axis.id, said: said.v, seen };
}

/* ── 3. 말 대장. 모든 앱이 같은 번호로 적는 말과 문형 ── */

// 놀다가 알아들으면 복습을 사흘 미루고, 지우는 것은 문제로 확인했을 때다
const REST = 3 * DAY;
const ORDER = { stuck: 0, eased: 1, shaky: 3, known: 5 };
const byApp = (list) => list.reduce((o, w) => ({ ...o, [w.app]: (o[w.app] ?? 0) + 1 }), {});
export function book(box, now, ok = () => true) {
  return Object.entries(box.words).map(([thing, cells]) => [thing, gather(cells, ok)]).filter(([, w]) => MARKS.some((k) => w[k]) && !faded(w, now)).map(([thing, w]) => {
    const at = (k) => w[k]?.at ?? 0, missed = at('miss');
    const state = missed ? (at('proof') > missed ? 'known' : at('play') > missed ? 'eased' : 'stuck') : at('proof') > at('peek') ? 'known' : 'shaky';
    const from = { stuck: w.miss, eased: w.play, known: w.proof, shaky: w.peek ?? w.play }[state];
    return { thing, state, app: from.app, at: from.at, wrong: w.wrong, why: w.miss?.why, rest: state === 'eased' && now - at('play') < REST, last: Math.max(at('miss'), at('peek'), at('play'), at('proof')) };
  }).sort((x, y) => ORDER[x.state] + x.rest - ORDER[y.state] - y.rest || y.wrong - x.wrong || y.last - x.last || x.thing.localeCompare(y.thing));
}

/* ── 4. 앱이 적어 둔 빈칸만 채운다. 자료를 뒤져 쓸 것을 찾지 않는다 ── */

// 다리: 이 축을 저 앱에서 이 앱으로 옮겨도 맞더라는 믿음. 처음 값은 사람이 정하고 되돌리심과 그대로 쓰심이 고친다.
// 앱 한 쌍의 답은 드물게 모이므로 같은 무리(놀이에서 놀이로)의 답을 함께 본다. 그 쌍의 답이 쌓이면 그쪽을 더 믿는다
const STRONG = 5, SHARE = 0.5; // 무리의 답이 앱 한 쌍에 미치는 힘의 끝, 한 쌍의 답이 무리로 번지는 몫
const kin = (kind, axis, from, to) => `${axis}|${kind[from]}|${kind[to]}`;
const human = (bridges, axis) => bridges[`${axis}|*|*`] ?? { good: 2, bad: 2 };
export function bridge({ bridges, kind = {} }, axis, from, to) {
  if (from === to || from === '본인') return 1;
  const own = bridges[`${axis}|${from}|${to}`] ?? { good: 0, bad: 0 };
  const all = bridges[kin(kind, axis, from, to)] ?? human(bridges, axis);
  const good = Math.max(0, all.good - own.good * SHARE), sum = good + Math.max(0, all.bad - own.bad * SHARE), k = sum ? Math.min(sum, STRONG) / sum : 0; // 제 답은 빼고 본다
  const every = sum * k + own.good + own.bad;
  return every ? (good * k + own.good) / every : 0.5;
}
// 이 축이 저 앱에서 이 앱으로 건너가도 되는가
export function may(axis, from, to, { open, kind = {} }) {
  if (from === to || from === '본인') return true;
  if (axis.cross === 'stay') return false; // 그 앱 안에서만 쓰기로 한 것
  if (axis.cross === 'free') return true; // 말, 소리, 글자 크기처럼 고른 순간 어디서나 쓰는 설정
  if ((kind[from] === 'work') !== (kind[to] === 'work')) return false; // 배우고 쉬고 여행하는 나와 일하는 나는 섞지 않는다
  return open; // 그 밖은 「앱끼리 함께 쓰기」를 켜신 뒤에만
}
export function fit(app, tables, box, now) {
  const { axes, needs, kind } = tables, open = box.open?.v === true;
  // 건너와도 되는 앱의 것만 놓고 읽는다. 막힌 앱의 것이 합계에 섞이지도, 이 앱에서 하신 말씀을 가리지도 않는다
  const me = read(box, tables, now, (axis, from) => may(axis, from, app, { open, kind }));
  return needs.filter((n) => n.app === app).map((need) => {
    const axis = axes.find((a) => a.id === need.axis), all = me[need.axis], own = need.risk === 'skip' && all && !all.said;
    // 묻지 않고 건너뛰거나 빼는 일은 본인이 말씀하신 것과 이 앱에서 본 것으로만 한다
    const cell = own ? read(box, { axes: [axis] }, now, (_, from) => from === app)[need.axis] : all;
    const base = { app, slot: need.slot, axis: need.axis, need, value: need.plain, used: false, changed: false, from: [], trust: 0 };
    if (!axis) return { ...base, why: 'unknown' };
    if (box.off[`${app}|${need.slot}`]?.v) return { ...base, why: 'undone' };
    if (!cell) return { ...base, why: own ? 'unsure' : read(box, { axes: [axis] }, now)[axis.id] ? 'closed' : 'empty' };
    const roads = Object.entries(cell.by), sum = total(cell.by) || 1;
    // 본인이 말씀하신 값은 어느 앱에서 말씀하셨든 그대로 믿는다. 행동에서 본 값만 다리의 믿음을 곱한다
    const trust = cell.sure * roads.reduce((s, [from, w]) => s + (w / sum) * (cell.said ? 1 : bridge(tables, need.axis, from, app)), 0);
    const from = roads.map(([f]) => f).filter((f) => f !== app);
    const word = theirs(tables, need.axis, app, cell.value, need.slot); // 그 앱이 아는 값으로 바꾼다
    if (word === undefined) return { ...base, trust, from, why: 'word' };
    const value = need.use ? need.use(word, me, now) : word;
    if (value === undefined || trust < need.floor) return { ...base, trust, from, why: 'unsure' };
    // 여럿 가운데 뽑아 넣은 것은 그것이 온 곳만 센다. 공부에서 다 맞히고 게임에서 놓치신 말을 「공부에서 놓치신 말」이라고 하지 않고, 모의시험에서 나온 약한 영역을 LEVEL에서 나온 것이라고 하지 않는다
    const put = [value].flat(), rows = axis.how === 'words' ? cell.value.filter((w) => put.includes(w.thing)) : (cell.whose ?? []).filter((_, i) => put.includes(theirs(tables, need.axis, app, cell.value[i], need.slot))).map((from) => ({ app: from })), by = rows.length ? byApp(rows) : cell.by;
    return { ...base, value, trust, from: Object.keys(by).filter((f) => f !== app), used: true, changed: !same(value, need.plain), why: 'fit', cell: { ...cell, by } };
  });
}
// 싫다고 하신 것은 점수를 깎지 않고 아예 뺀다. 모두 빠지면 원래 목록을 돌려준다
export function without(list, never = []) {
  const left = list.filter((x) => !never.includes(x.id ?? x));
  return left.length ? left : list;
}

/* ── 5. 여럿이 달라져도 말은 한 번에 하나만 한다 ── */

export function say(filled, box) {
  const can = filled.filter((f) => f.used && f.changed && f.from.length && f.need.line?.(f) && !box.told[`${f.app}|${f.slot}`]);
  can.sort((x, y) => (y.need.glad ?? 1) * y.trust - (x.need.glad ?? 1) * x.trust || x.slot.localeCompare(y.slot));
  return can[0] ?? null;
}

/* ── 6. 다음에 열 하나. 까닭이 있을 때만 권한다 ── */

export function next(tables, box, now, { here } = {}) {
  // 권하는 말은 지금 있는 앱(here)에서 보이고 값은 열릴 앱으로 간다. 두 곳에 모두 써도 되는 것으로만 권한다
  const { kind } = tables, open = box.open?.v === true, seen = {}, score = {};
  const meet = (app) => (seen[app] ??= read(box, tables, now, (axis, from) => [app, here ?? app].every((to) => may(axis, from, to, { open, kind }))));
  for (const c of tables.calls) {
    const no = box.off[`next|${c.app}`]; if (c.app === here || (no?.v && no.at > now - 7 * DAY)) continue; // 「다른 것」을 누르신 앱은 이레 동안 권하지 않는다
    const me = meet(c.app), cell = me[c.axis];
    if (!cell) continue;
    const hit = c.when(cell.value, me, now);
    if (!hit) continue;
    const gain = c.weight * cell.sure, s = (score[c.app] ??= { app: c.app, score: 0, why: null, best: 0 });
    s.score += gain;
    if (gain > s.best) Object.assign(s, { best: gain, why: c.line(cell.value, hit, cell) });
  }
  // 오늘 이미 여신 앱은 지우지 않고 뒤로 보낸다. 방금 다녀온 곳을 또 권하지 않는다
  const day = new Date(now).toDateString(), been = (app) => Object.entries(box.rows).some(([k, r]) => k.startsWith(`gone|${app}|`) && new Date(r.at).toDateString() === day);
  return Object.values(score).map((s) => ({ ...s, been: been(s.app) })).sort((x, y) => x.been - y.been || y.score - x.score || x.app.localeCompare(y.app));
}

/* ── 7. 돌아온 답 ── */

// 바꿀 수 있는 자리를 보고도 그대로 쓰심은 반 표, 같은 값을 직접 고르심은 한 표, 되돌리심은 한 표
const VOTE = { kept: ['good', 0.5], chose: ['good', 1], undid: ['bad', 1] };
// 되돌리신 칸은 그분께 바로 닫는다. 표(votes)에는 사람이 없고 「어느 축이 어디서 어디로」만 있다
export function answer(box, filled, reaction, now) {
  const [side, vote] = VOTE[reaction], votes = [];
  for (const f of filled.filter((x) => x.used)) {
    if (reaction === 'undid') box.off[`${f.app}|${f.slot}`] = { v: true, at: now };
    if (!f.cell?.said) for (const from of f.from) votes.push({ axis: f.axis, from, to: f.app, side, vote });
  }
  return votes;
}
// 방금 하신 말씀을 그 앱의 「되돌리기」로 물리신다. 그 앱에서 하신 말씀만 빠지고, 다른 앱에서 하신 말씀이 다시 보인다. 그 전에 그 앱에서 하신 말씀(back)이 있었으면 그때의 것으로 돌아간다
export function unsay(box, axis, app, back) {
  for (const [k, r] of Object.entries(box.rows)) if (k.startsWith(`${axis}|${app}|`)) { delete r.said; if (!r.n) delete box.rows[k]; }
  if (back) (box.rows[`${axis}|${app}|${box.dev}`] ??= { at: back.at, since: back.at, n: 0, sums: {} }).said = back;
  return box;
}
// 되돌리신 자리를 「내 SYNK」에서 다시 켜신다. 나중에 하신 쪽이 이긴다
export const again = (box, app, slot, now) => { box.off[`${app}|${slot}`] = { v: false, at: now }; return box; };
// 밤에 모인 표로 다리를 고친다. 원래 표는 건드리지 않고 새 표를 낸다
export function learn({ bridges, kind = {} }, votes) {
  const out = copy(bridges);
  for (const v of votes) {
    (out[`${v.axis}|${v.from}|${v.to}`] ??= { good: 0, bad: 0 })[v.side] += v.vote;
    (out[kin(kind, v.axis, v.from, v.to)] ??= { ...human(out, v.axis) })[v.side] += v.vote * SHARE;
  }
  return out;
}
// 믿음 good:bad로 시작한 다리가 되돌리심 몇 번이면 닫히나 (확신 sure, 문턱 floor)
export function shutsAfter({ good, bad }, sure, floor) {
  let n = 0;
  while ((good / (good + bad + n)) * sure >= floor) n += 1;
  return n;
}

/* ── 8. 이미 쌓인 것에서 시작한다. 상자가 처음 생기는 날 한 번만 부른다 ── */

// 옛 칸에는 언제 고르셨는지가 없다. 칸끼리 같은 말을 할 때만 채우고, 서로 다르면 비워 둔다.
// 비워 두면 앱은 지금처럼 제 칸을 읽고, 다음에 한 번 고르시는 순간 그 값이 어디로나 간다
export function seed(box, tables, stores, get, now, ways = {}) {
  // 옛 칸은 적어 둔 축(to)만 채운다. 틀린 말 목록만 보고 「도움을 안 쓰신다」까지 셈하지 않는다
  const picks = {}, axesOf = (s) => tables.axes.filter((a) => s.to.includes(a.id)), put = (e, s) => note(box, { ...tables, axes: axesOf(s) }, { ...e, app: s.app }, `${box.dev}~old`);
  // 앱마다 다르게 적은 값을 한 벌로 옮긴 뒤에 견준다. 진단의 store와 견적의 space는 같은 말이다
  const means = (e, s) => axesOf(s).flatMap((a) => a.from.filter((r) => matches(r, { ...e, app: s.app })).map((r) => [a.id, ours(tables, a.id, s.app, reading(r, e)), r.of])).find(([, v]) => v !== undefined);
  const finer = (axis, x, y) => (same(x, y) || tables.inside?.[axis]?.[y] === x ? y : tables.inside?.[axis]?.[x] === y ? x : undefined); // 하나가 더 자세하면 자세한 쪽
  for (const s of stores) {
    if (!s.read) continue;
    let list;
    try { const raw = get(s.key); list = raw == null ? [] : [s.read(raw, { now, ...ways })].flat().filter((e) => e?.act); } catch { continue; } // 깨진 칸 하나가 나머지를 막지 않는다
    for (const e of list) {
      if (e.act !== 'pick' || e.at) { put({ ...e, at: e.at ?? now }, s); continue; }
      const [axis, v, of] = means(e, s) ?? []; // 모두의 값에 짝이 없는 말은 읽지 않는다
      if (axis) (picks[axis] ??= []).push({ e, s, v, of });
    }
  }
  for (const [axis, list] of Object.entries(picks)) {
    // 여럿을 고를 수 있는 것은 모은다. 목록째 적으면 한 앱의 옛 칸끼리 서로를 바꿔 버리므로, 적힌 차례를 지켜 하나씩 고르신 것으로 적는다
    if (tables.axes.find((a) => a.id === axis).how === 'liked') { let i = 0; for (const x of list) for (const one of [x.e[x.of]].flat()) put({ ...x.e, [x.of]: one, at: 1 - (i += 1) / 1e6 }, x.s); continue; }
    const v = list.reduce((x, y) => (x === undefined ? x : finer(axis, x, y.v)), list[0].v), one = v !== undefined && list.find((x) => same(x.v, v));
    if (one && !tables.given?.[axis]?.(v, ways)) put({ ...one.e, at: 1 }, one.s);
  }
  return box;
}

/* ── 9. 상자를 두는 자리. 한 기기를 여럿이 써도 섞이지 않고, 로그아웃해도 사라지지 않는다 ── */

// 지금 쓰시는 분의 상자는 늘 PLACE에 있고, 로그인하신 분의 것에는 이름표(who)가 달린다. 로그아웃하시면 옆에 치우고, 같은 분이 돌아오시면 그대로 연다.
// 계정에 사본이 생기기 전에는 비우면 되찾을 길이 없기 때문이다
const PLACE = 'synk.me.v1', GUEST = `${PLACE}:guest`, READ = `${PLACE}:read`, named = (who) => `${PLACE}:@${who}`;
const aside = ({ who, ...b }) => b; // 옆에 치울 때는 이름표를 뺀다. 칸 이름에 이미 있고, 그래야 꽉 찬 기기에서도 제자리를 비운 만큼 안에 들어간다
export function shelf(store, tables, { now = Date.now, id = () => Math.random().toString(36).slice(2, 10), stores = [], old = () => null, ways = {} } = {}) {
  // here는 저장하지 못한 것이다. 저장이 막혔거나 꽉 찼을 때, 그 자리에 새 판의 상자가 있어 덮으면 안 될 때 이 창에만 든다. 다른 창이 고친 것을 덮지 않도록 평소에는 비어 있다
  const here = {}, seen = {};
  const disk = (k) => { try { const v = JSON.parse(store.getItem(k)); return v && typeof v === 'object' ? v : null; } catch { return null; } };
  const newer = (k) => /^\{"v":(?!1[,}])/.test(store.getItem(k) ?? ''); // 새 판의 상자. 상자에는 v를 늘 맨 앞에 적는다
  const take = (k) => { if (k in here) return here[k]; const v = disk(k); return k === READ ? v : v?.v === 1 ? { ...empty(v.dev), ...v } : null; }; // 빠진 칸은 빈 것으로 채워, 깨진 상자가 앱마다 다시 멈추게 하지 않는다
  const keep = (k, v) => { try { if (newer(k)) return false; if (v) store.setItem(k, JSON.stringify(v)); else store.removeItem(k); return true; } catch { return false; } }; // 막혔거나 꽉 찼으면 false
  const put = (k, v) => { const ok = keep(k, v); if (ok) delete here[k]; else here[k] = v; return ok; };
  const move = (from, to) => { const v = take(from); put(from, null); return put(to, v); }; // 먼저 비우고 옮긴다. 꽉 찬 기기에서도 들어가고, 앞사람의 것이 남지 않는다
  const box = () => {
    const mine = take(PLACE), there = mine && PLACE in here ? disk(PLACE) : null;
    if (there?.v !== 1) return mine ?? empty(id());
    if (there.who === mine.who) return merge(mine, there); // 이 창에만 든 동안 다른 창이 적은 것은 합쳐서 본다
    // 그 사이 다른 창에서 쓰시는 분이 바뀌었다. 적혀 있는 것이 지금 쓰시는 분의 상자이고, 이 창에 들고 있던 것은 앞에 쓰시던 분이 치워 두신 상자에 더한다
    delete here[PLACE]; const k = mine.who ? named(mine.who) : GUEST, was = take(k); put(k, aside(was ? merge(was, mine) : mine));
    return take(PLACE);
  };
  // 고칠 때마다 다시 읽고 바로 적는다. 창을 둘 열어도 앞의 것이 남는다
  const change = (fn) => { const b = box(); fn(b); put(PLACE, b); return b; };

  // 옛 칸은 칸마다 한 번만 읽는다. 읽은 표시는 상자 밖에 있어, 상자가 바뀌거나 비워져도 앞사람의 점수를 다시 읽지 않는다
  const peek = (k) => { try { return old(k); } catch { return null; } };
  const filled = () => stores.filter((s) => s.read && peek(s.key) != null);
  const tick = (list) => put(READ, { ...take(READ), ...Object.fromEntries(list.map((s) => [s.key, now()])) });
  const catchUp = () => {
    const was = take(READ), fresh = filled().filter((s) => !was?.[s.key] && !seen[s.key]);
    if (!fresh.length) return box();
    // 이미 스스로 적기 시작한 앱의 칸은 읽지 않고 표시만 한다. 그 뒤에 생긴 칸이라 같은 일을 두 번 세게 된다
    const b = box(), cells = [...Object.keys(b.rows), ...Object.values(b.words).flatMap(Object.keys)], writes = (app) => cells.some((k) => `|${k}`.endsWith(`|${app}|${b.dev}`));
    tick(fresh); for (const s of fresh) seen[s.key] = 1;
    let out = null; try { out = change((x) => seed(x, tables, fresh.filter((s) => !writes(s.app)), peek, now(), ways)); } catch { /* 옛 칸을 못 읽어도 화면은 열린다 */ }
    if (!out || PLACE in here) put(READ, was); // 상자를 못 적었으면 표시도 물린다. 다음에 여실 때 다시 읽는다
    return out ?? box();
  };
  // 로그아웃. 이분이 쓰시는 동안 앱이 제 칸에 적은 것까지 이분의 상자에 담아 옆에 치운다. 다음 분의 상자로는 읽지 않는다. 옮겨 두지 못했으면 false
  const leave = () => {
    const b = catchUp(); if (!b.who) return true;
    const was = disk(PLACE); put(PLACE, null); const kept = put(named(b.who), aside(b));
    if (!kept && was?.v === 1 && was.who === b.who) keep(named(b.who), aside(was)); // 새로 더하신 것까지 적을 자리가 없으면 적혀 있던 것이라도 남긴다
    move(GUEST, PLACE); tick(filled()); return kept;
  };
  // 로그인. 화면을 열 때마다 불러도 된다. mine은 로그인 전에 이 기기에서 하신 것도 본인 것인지다. 아니면 그 상자는 로그아웃하실 때 제자리로 돌아간다
  const enter = (who, mine) => {
    const guest = catchUp(); if (guest.who === who) return guest;
    if (guest.who) leave(); // 로그아웃하지 않고 다른 계정으로 바꾸셨다
    const kept = take(named(who)); if (!mine) move(PLACE, GUEST);
    const b = Object.assign(!mine ? kept ?? empty(id()) : kept ? merge(kept, box()) : box(), { who });
    if (put(PLACE, b)) put(named(who), null); // 사본은 제자리에 적은 뒤에 지운다
    return b;
  };
  return { box, change, catchUp, leave, enter };
}

/* ── 10. 표가 스스로 살핀다 ── */

export function audit({ apps, axes, needs, calls = [], kind = {}, dialects = {} }) {
  const ids = apps.map((a) => a.id), axisOf = Object.fromEntries(axes.map((a) => [a.id, a]));
  const old = new Set(apps.filter((a) => a.into).map((a) => a.id)), shown = new Set(apps.filter((a) => a.open === '공개').map((a) => a.id));
  const writes = Object.fromEntries(axes.map((ax) => [ax.id, [...new Set((ax.from ?? []).flatMap((r) => (r.app ? [r.app].flat() : ids)))]]));
  const used = new Set([...needs, ...calls].map((n) => n.axis));
  // 보내는 앱의 값과 받는 앱의 값이 하나라도 만나야 이어진 것이다. 번역표가 없는 앱은 모두의 값을 그대로 쓴다
  const speaks = (pairs, skip) => (pairs ? new Set(pairs.filter((p) => p[2] !== skip).map((p) => p[0])) : null);
  const meets = (axis, from, to, slot) => { const a = speaks(pairsOf({ dialects }, axis, from), '>'), b = speaks(pairsOf({ dialects }, axis, to, slot), '<'); return !a || !b || [...a].some((x) => b.has(x)); };
  // 받는 자리: 다른 앱에서 온 값으로 달라지는 칸. feeds는 그 칸에 값을 보낼 수 있는 앱들이다
  const seats = needs.filter((n) => axisOf[n.axis]).map((n) => ({ ...n, feeds: writes[n.axis].filter((from) => from !== n.app && may(axisOf[n.axis], from, n.app, { open: true, kind }) && meets(n.axis, from, n.app, n.slot)) }));
  const reach = (pick) => Object.fromEntries(axes.map((a) => [a.id, seats.filter((s) => s.axis === a.id && pick(s)).length]));
  return {
    unread: axes.filter((a) => a.cross !== 'stay' && !used.has(a.id)).map((a) => a.id),
    unknown: [...needs, ...calls].filter((n) => !axisOf[n.axis]).map((n) => `${n.app}.${n.slot ?? 'next'}`),
    unfed: seats.filter((s) => !s.feeds.length && axisOf[s.axis].cross !== 'stay').map((s) => `${s.app}.${s.slot}`),
    leaks: needs.filter((n) => axisOf[n.axis]?.cross === 'stay' && writes[n.axis].some((w) => w !== n.app)).map((n) => `${n.app}.${n.slot}`),
    silent: seats.filter((s) => s.feeds.length && !s.line && axisOf[s.axis].cross !== 'free' && !s.quiet).map((s) => `${s.app}.${s.slot}`),
    strangers: [...new Set([...needs.map((n) => n.app), ...calls.map((c) => c.app), ...axes.flatMap((a) => (a.from ?? []).flatMap((r) => [r.app ?? []].flat()))])].filter((id) => !ids.includes(id)),
    seats: seats.filter((s) => s.feeds.length && !old.has(s.app)).length,
    today: seats.filter((s) => s.now).length,
    shown: seats.filter((s) => s.now && !s.shut && shown.has(s.app)).length, // 지금 손님이 열어 볼 수 있는 화면에서
    reach: reach((s) => s.feeds.length && !old.has(s.app)),
    reachToday: reach((s) => s.now === true), // 축 이름이 적힌 것은 지금은 다른 것을 보고 정하는 자리다
    apps: new Set(seats.filter((s) => s.feeds.length && !old.has(s.app)).map((s) => s.app)).size,
    appsToday: new Set(seats.filter((s) => s.now).map((s) => s.app)).size,
  };
}
