// 이어 하기 주소(순수 셈). 끝낸 공부, 계획, 시작할 자리, 이미 보낸 행동 이름만 짧은 글자열로 만들어 주소의 # 뒤에 붙인다.
// 점수, 답, 틀린 문항은 싣지 않는다. # 뒤는 서버로 가지 않는다.
// 붙이는 때는 학생이 옮기겠다고 누를 때뿐이고, 받는 쪽은 언제나 한 번 묻고 주소에서 지운다(app.mjs).
import { cleanPlan, cleanSeat, keptPlan, union } from './store.mjs';

export const MARK = '#c=';
export const ACTIONS = Object.freeze(['level_seat', 'level_first_block', 'level_second_unit', 'level_keep_going']);
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// 잘리거나 고쳐진 글자열을 가려내는 짧은 셈(FNV-1a)
function sum(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }

// 단원마다 두 자리 번호와 네 글자(24칸을 여섯 칸씩)
function packDone(done) {
  const units = new Map();
  for (const id of done) { const u = id.slice(1, 3), n = Number(id.slice(4)) - 1; units.set(u, (units.get(u) ?? 0) | (1 << n)); }
  return [...units].sort().map(([u, bits]) => u + [0, 6, 12, 18].map((s) => A64[(bits >>> s) & 63]).join('')).join('');
}
function openDone(s) {
  if (s.length % 6) return null;
  const out = [];
  for (let i = 0; i < s.length; i += 6) {
    const u = s.slice(i, i + 2), chars = [...s.slice(i + 2, i + 6)].map((c) => A64.indexOf(c));
    if (!/^\d{2}$/.test(u) || chars.includes(-1)) return null;
    const bits = chars.reduce((b, c, k) => b | (c << (k * 6)), 0);
    for (let n = 0; n < 24; n += 1) if (bits & (1 << n)) out.push(`u${u}-${String(n + 1).padStart(2, '0')}`);
  }
  return out;
}

/** 기록 → 글자열. 골라만 둔 시험은 싣지 않는다. 실으면 옮긴 브라우저에서 정하신 시험으로 바뀐다 */
export function pack({ done = [], plan: noted = null, seat = null, sent = [], now = null } = {}) {
  const plan = keptPlan({ plan: noted, done, now });
  const body = ['1', packDone(done),
    plan ? [plan.round, plan.start.replaceAll('-', ''), plan.blocks, plan.at.toString(36)].join('_') : '',
    seat ? [seat.at, seat.when.toString(36)].join('_') : '',
    ACTIONS.map((name, i) => (sent.includes(name) ? i : '')).join('')].join('.');
  return `${body}.${sum(body)}`;
}

/** 글자열 → 기록. 하나라도 어긋나면 null이고, 그때는 아무것도 바꾸지 않는다 */
export function open(text) {
  const parts = String(text ?? '').split('.');
  if (parts.length !== 6 || parts[0] !== '1' || sum(parts.slice(0, 5).join('.')) !== parts[5]) return null;
  const done = openDone(parts[1]);
  if (!done) return null;
  let plan = null, seat = null;
  if (parts[2]) {
    const m = /^(\d{1,3})_(\d{4})(\d{2})(\d{2})_(\d)_([0-9a-z]+)$/.exec(parts[2]);
    plan = m && cleanPlan({ round: +m[1], start: `${m[2]}-${m[3]}-${m[4]}`, blocks: +m[5], at: parseInt(m[6], 36) });
    if (!plan) return null;
  }
  if (parts[3]) {
    const m = /^(\d)_([0-9a-z]+)$/.exec(parts[3]);
    seat = m && cleanSeat({ at: +m[1], from: 'carry', when: parseInt(m[2], 36) });
    if (!seat) return null;
  }
  if (!/^[0-3]*$/.test(parts[4])) return null;
  return { done, plan, seat, sent: [...new Set(parts[4])].map((i) => ACTIONS[i]) };
}

// 10분 확인에 서서 옮겼다는 표. 기록이 아직 없는 사람도 옮긴 브라우저에서 고르던 것을 다시 고르지 않는다. 잘리면 첫 화면이나 기록이 가리키는 화면에 선다
const CHECK = '&check';
/** 주소에서 이어 하기 글자열을 찾는다. 없으면 undefined, 있는데 못 읽으면 null */
export function readHash(hash) { return String(hash ?? '').startsWith(MARK) ? open(String(hash).slice(MARK.length).split('&')[0]) : undefined; }
/** 지금 주소에 이어 하기 글자열을 붙인 주소. check는 10분 확인에 서 있을 때다 */
export function linkOf(href, data, check = false) { const u = new URL(href); u.hash = MARK.slice(1) + pack(data) + (check ? CHECK : ''); return u.href; }
/** 10분 확인에 서서 옮긴 주소인지 */
export const atCheck = (hash) => String(hash ?? '').startsWith(MARK) && String(hash).endsWith(CHECK);

const later = (mine, theirs, when) => (!theirs ? mine : !mine || theirs[when] > mine[when] ? theirs : mine);
/** 받은 기록을 이 기기의 기록에 합친 것. 끝낸 공부는 더하기만 하고, 계획과 자리는 바꾼 때가 늦은 쪽을 남긴다. 이 기기가 골라만 둔 시험은 받은 계획보다 앞서지 않는다. news가 거짓이면 이미 다 있는 것이라 묻지 않는다 */
export function merge(mine, theirs) {
  const plan = later(keptPlan(mine), theirs.plan, 'at') ?? mine.plan, seat = later(mine.seat, theirs.seat, 'when'), done = union(mine.done, theirs.done);
  return { news: done.length > mine.done.length || plan !== mine.plan || seat !== mine.seat, data: { done, plan, seat, sent: union(mine.sent, theirs.sent) } };
}
