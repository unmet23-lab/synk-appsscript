'use strict';
/* 솔리오 표준, 카드 한 장의 꼴과 때(2026-12-24 1판).
   기능 하나는 카드 한 장이고 칸은 열이다. 열 칸이 다 맞아야 서고, 틀린 카드는 그 기능만 꺼진다. 앱은 뜬다. 쓰는 법은 docs/솔리오_표준.md
   카드는 세 갈래다
   - 준비하는 카드(답장, 견적): prepare가 건을 지어 두고 사장님이 누르신다
   - 점검하는 카드(내 사이트, 방화벽): calls가 있다. 볼 때마다 새로 보고, 부를 만한 것만 부른다
   - 적기만 하는 카드(봇이 일하는 때): prepare 없이 edits만 있다 */
const {WHY} = require('./solio-why.cjs');

const BOTS = Object.freeze(['guest', 'money', 'mkt', 'design', 'grant', 'guard']);
const PLACES = Object.freeze(['today', 'office', 'shop', 'hidden']); // 오늘, 사무실, 내 가게, 보이지 않는 자동 수집. 넷째 자리는 없다
const GOES = Object.freeze(['none', 'open', 'save', 'send']); // 누르면 밖으로 나가는 일: 없음, 열기, PC에 저장, 보내기
const LEVELS = Object.freeze(['low', 'mid', 'high']); // 봇의 업무 강도 하, 중, 상
const STAGES = Object.freeze(['public', 'owner', 'dev']); // 누구에게 서나: 모두, 운영 계정, 소스로 켠 운영 계정. 뒤로 갈수록 닫혀 있다
const EVERY = Object.freeze(['SIGN_IN', 'SWITCHED', 'CLOSING', 'DISK', 'LOCKED', 'FULL', 'BROKEN', 'NEWER', 'CHANGED', 'GONE', 'OURS']); // 어느 기능에서나 날 수 있어 카드에 적지 않는 까닭
const CAUSES = Object.freeze(['hand', 'open', 'clock', 'back', 'change', 'edit', 'again', 'plan']); // 왜 불렸나. 이 밖의 이름은 앱이 정한 사건이다(accounts, keys, update, backup)
const FIELDS = new Set(['id', 'name', 'bot', 'stage', 'when', 'onlyPress', 'start', 'reads', 'uses', 'from', 'edits', 'inner', 'door', 'makes', 'good', 'prepare', 'many', 'key', 'until', 'heavy',
  'place', 'calls', 'kind', 'over', 'says', 'show', 'button', 'goes', 'press', 'into', 'outside', 'went', 'once', 'limitMs', 'keeps', 'stops', 'plan', 'undo']);
const READS = new Set(['say', 'do', 'word', 'door', 'must', 'has', 'at', 'nice']);
const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const OWN = '23:00'; // 사장님이 시각을 정하지 않으셨을 때
const KEBAB = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/* 때를 적는 말. 정규식의 이름 붙은 묶음으로 읽으므로 새 때를 더해도 앞의 것이 밀리지 않는다
   open 앱을 켤 때, open 6h 켤 때이되 여섯 시간이 지났으면, change 읽는 것이 바뀌면, every 60m 60분마다(14d는 열나흘마다), bad 15m 급한 건이 있는 동안 15분마다 그 건만,
   daily 09:00 날마다, daily own 사장님이 정하신 시각에, weekly mon 09:00, monthly 31 09:00(그날이 없는 달은 마지막 날), yearly 07-01 09:00, on accounts 앱이 정한 사건이 나면 */
const HM = '(?:[01]\\d|2[0-3]):[0-5]\\d';
const WHEN = new RegExp('^(?:' + [
  '(?<open>open)(?: (?<hours>[1-9]\\d{0,2})h)?', 'change', 'every (?<count>[1-9]\\d{0,3})(?<unit>[md])', 'bad (?<bad>[1-9]\\d{0,3})m',
  `daily (?:own|(?<daily>${HM}))`, `weekly (?<week>${WEEK.join('|')}) (?<weekly>${HM})`, `monthly (?<day>[1-9]|[12]\\d|3[01]) (?<monthly>${HM})`,
  `yearly (?<month>0[1-9]|1[0-2])-(?<date>0[1-9]|[12]\\d|3[01]) (?<yearly>${HM})`, 'on (?<event>[a-z][a-z-]*)',
].join('|') + ')$');
const partsOf = when => WHEN.exec(when)?.groups ?? {};

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim().length > 0;
const fn = v => typeof v === 'function';
const may = (c, names, ok) => names.every(n => c[n] === undefined || ok(c[n])); // 적지 않아도 되는 칸이지만, 적었으면 정한 꼴이라야 한다
const only = (o, names) => Object.keys(o).every(k => names.includes(k));
const flag = v => typeof v === 'boolean';
/* 읽는 것 하나의 꼴. at은 꼭 있어야 하는 가게 정보의 칸(「묶음.칸」), nice는 있으면 더 나아지는 칸이다. door는 적으시는 자리가 카드의 자리와 다를 때만 적는다 */
const FIELD = /^[a-z][A-Za-z]{0,39}\.[a-z][A-Za-z]{0,39}$/, fields = v => v === undefined || (Array.isArray(v) && v.length > 0 && v.every(f => FIELD.test(f)));
const readOk = (r, c) => plain(r) && Object.keys(r).every(k => READS.has(k)) && text(r.say) && (r.has === undefined ? !!r.at : fn(r.has)) && [r.do, r.word, r.door].every(v => v === undefined || text(v))
  && may(r, ['must'], flag) && fields(r.at) && fields(r.nice) && (!(r.at || r.nice) || !!c.uses?.includes('canon'));
/* 적으신 값이 있나. 빈 글과 빈 목록은 없는 것이다 */
const filled = v => (typeof v === 'string' ? v.trim().length > 0 : v !== null && typeof v === 'object' ? Object.values(v).some(filled) : v !== null && v !== undefined && v !== false);
/* 읽을 것이 있나. has를 적었으면 그것으로 보고, 적지 않았으면 at의 칸이 모두 차 있나로 본다 */
const hasRead = (r, data, sees) => (r.has ? !!r.has(data, sees) : r.at.every(f => { const [group, name] = f.split('.'); return filled(sees.canon?.[group]?.[name]); }));
/* 바깥의 이름. 준비할 때 부르는 곳과 누를 때 닿는 곳이 다르면 {make: 'AI', press: '메일'}로 적는다. 하나만 있으면 다른 쪽은 이 PC 안의 일이라 인터넷이 끊겨도 한다 */
const outOf = (card, at) => (plain(card.outside) ? card.outside[at] : card.outside) ?? null;
/* 카드에 적힌 때 모두. 꼴이 틀리면 null */
function allWhen(c) {
  if (Array.isArray(c.when)) return c.when;
  if (!plain(c.when) || !LEVELS.every(l => Array.isArray(c.when[l])) || !(c.when.off === undefined || Array.isArray(c.when.off)) || Object.keys(c.when).some(k => k !== 'off' && !LEVELS.includes(k))) return null;
  return [...(c.when.off ?? []), ...LEVELS.flatMap(l => c.when[l])];
}
/* 지금 강도의 때. 0은 쉬는 중이고, 그때도 보는 급한 소식만 off에 적는다 */
function whenOf(card, lv, own = OWN) {
  const list = !card.when ? [] : lv > 0 ? (Array.isArray(card.when) ? card.when : card.when[LEVELS[Math.min(3, lv) - 1]]) : card.when.off ?? [];
  return list.map(w => (w === 'daily own' ? 'daily ' + (new RegExp(`^${HM}$`).test(own) ? own : OWN) : w));
}

/* 카드 한 장의 열 칸. 다 맞으면 null, 아니면 틀린 칸의 이름 */
function cardProblem(c, shared = {}, ids = new Set()) {
  if (!plain(c)) return '1 카드가 아님';
  if (!KEBAB.test(c.id || '') || c.id.length > 40 || !text(c.name) || !BOTS.includes(c.bot) || ![undefined, ...STAGES].includes(c.stage)) return '1 이름과 맡은 봇';
  if (Object.keys(c).some(k => !FIELDS.has(k))) return '1 모르는 칸이 있음'; // 잘못 적은 칸은 조용히 무시되지 않는다
  if (c.uses !== undefined && !Array.isArray(c.uses)) return '3 읽는 것';
  if (!may(c, ['onlyPress', 'start'], text)) return '2 저절로 움직이는 때';
  const jots = c.prepare === undefined; // 적기만 하는 카드
  if (jots) {
    if (['when', 'onlyPress', 'start', 'uses', 'from', 'makes', 'good', 'calls', 'kind', 'button', 'press', 'into', 'outside'].some(k => c[k] !== undefined) || !plain(c.edits)) return '4 준비해 두는 것';
  } else {
    const when = allWhen(c); // 하, 중, 상이 다르면 {low, mid, high}. 누를 때만 도는 기능은 까닭(onlyPress)과 시작 단추(start)를 적는다
    if (!when || when.some(w => !WHEN.test(w) || CAUSES.includes(partsOf(w).event)) || (!when.length && !(text(c.onlyPress) && text(c.start))) || (when.includes('change') && !c.uses?.length) || (!c.calls && when.some(w => partsOf(w).bad))) return '2 저절로 움직이는 때';
  }
  if (!(jots && c.reads === undefined) && (!Array.isArray(c.reads) || c.reads.some(r => !readOk(r, c)))) return '3 읽는 것';
  if ((c.uses ?? []).some(u => !fn(shared[u]) && !ids.has(u)) || (c.edits !== undefined && (!plain(c.edits) || Object.values(c.edits).some(f => !fn(f))))) return '3 읽는 것';
  if (c.inner !== undefined && (!Array.isArray(c.inner) || c.inner.some(n => !Object.hasOwn(c.edits ?? {}, n)))) return '3 읽는 것'; // inner: 본체만 부를 수 있는 적기
  if (!may(c, ['door'], text) || !may(c, ['from'], fn)) return '3 읽는 것'; // door: 사장님이 적으시는 자리의 이름. from을 글로 적으면 모든 건의 바탕을 묻다 던져 아무것도 눌리지 않는다
  if ((!jots && (!text(c.makes) || !fn(c.good) || !fn(c.prepare))) || !may(c, ['key', 'until'], fn) || !may(c, ['many', 'heavy'], flag)) return '4 준비해 두는 것';
  if (!PLACES.includes(c.place) || (c.calls !== undefined && (!fn(c.calls) || !fn(c.kind))) || (!c.calls && (c.kind !== undefined || c.over !== undefined)) || !may(c, ['over', 'says', 'show'], fn) || (c.place !== 'hidden' && !jots && !fn(c.says))) return '5 보이는 자리와 말'; // kind: 문제의 종류. 빠뜨리면 넘기신 것이 다른 문제까지 가린다. over: 볼 수 없게 된 값(calls가 null)이지만 앞의 문제는 끝난 것인가(고장 났던 서버가 다시 답하는데 점검은 막는다). 그런 값에만 묻는다
  if (!jots && c.button !== null && (!plain(c.button) || !only(c.button, ['say', 'when']) || !(text(c.button.say) || fn(c.button.say)) || !may(c.button, ['when'], fn))) return '6 누르는 단추 하나';
  if (!GOES.includes(c.goes) || (c.button ? !fn(c.press) : c.goes !== 'none') || !may(c, ['press', 'went'], fn) || !may(c, ['once'], flag) || !may(c, ['limitMs'], v => Number.isFinite(v) && v > 0)) return '7 누르면 일어나는 일'; // went를 참으로만 적으면 나갔는지 물을 길이 없고, limitMs가 글이면 바로 「답이 늦습니다」가 된다
  if (c.outside !== undefined && !text(c.outside) && !(plain(c.outside) && Object.entries(c.outside).every(([k, v]) => ['make', 'press'].includes(k) && text(v)))) return '7 누르면 일어나는 일';
  if (c.calls && (c.goes === 'send' || c.into)) return '7 누르면 일어나는 일'; // 점검하는 카드는 보기만 한다
  if (c.calls && c.goes === 'open' && (c.edits || c.uses) && !fn(c.from)) return '7 누르면 일어나는 일'; // 적거나 함께 읽는 것이 있으면, 건마다 무엇이 그대로여야 열어도 되는지(from) 적는다. 적지 않으면 다른 것을 적으셔도 모든 단추가 잠깐씩 멈춘다
  if (c.goes === 'send' && (!text(outOf(c, 'press')) || (!c.many && !fn(c.key)))) return '7 누르면 일어나는 일'; // 보내는 기능은 무엇을 「한 번」으로 볼지(건의 이름) 정한다
  if (c.into !== undefined && (c.goes !== 'save' || !Array.isArray(c.into) || c.into.length !== 2 || !c.into.every(text) || !ids.has(c.into[0]))) return '7 누르면 일어나는 일'; // into: 누르면 적을 장부와 적기 이름. press가 돌려준 것을 그 장부에 적는다
  const k = c.keeps; // 어디에 남길지는 한 길이 정한다. legacy: 옛 기능의 파일을 그대로 물려받을 때만 그 폴더 이름
  if (!plain(k) || !only(k, ['v', 'empty', 'good', 'of', 'legacy', 'past', 'up', 'vOf']) || !(Number.isInteger(k.v) && k.v > 0) || !fn(k.empty) || !fn(k.good) || !may(k, ['vOf'], fn) || !may(k, ['up'], v => plain(v) && Object.values(v).every(fn)) || ![undefined, 'company'].includes(k.of) || !may(k, ['legacy'], v => plain(v) && only(v, ['root']) && /^[A-Z][A-Za-z]{2,40}$/.test(v.root || ''))) return '8 남기는 자리';
  if (!(k.past === undefined || (Number.isInteger(k.past) && k.past > 0 && k.past <= 20))) return '8 남기는 자리'; // past: 방금 적은 것을 몇 걸음까지 되돌리나(없으면 한 걸음)
  for (let v = 1; v < k.v; v++) if (!fn(k.up?.[v])) return '8 남기는 자리'; // 옛 판의 자료를 여는 법(up)이 판마다 있어야 한다
  if (!Array.isArray(c.stops) || c.stops.some(s => !Object.hasOwn(WHY, s)) || ![undefined, 1, 2, 3].includes(c.plan)) return '9 막히는 까닭';
  if (!fn(c.undo) && !(plain(c.undo) && only(c.undo, ['no']) && text(c.undo.no))) return '10 되돌리는 법';
  return null;
}

/* ── 때 ── */
const timeAt = (y, mo, d, hm) => { const [h, mi] = hm.split(':').map(Number); return new Date(y, mo, d, h, mi).getTime(); };
/* base가 든 날(주, 달, 해)의 예정 시각. k를 주면 그만큼 앞뒤로 민 것 */
function slot(g, base, k) {
  const d = new Date(base), [Y, M, D] = [d.getFullYear(), d.getMonth(), d.getDate()];
  if (g.daily) return timeAt(Y, M, D + k, g.daily);
  if (g.weekly) return timeAt(Y, M, D - ((d.getDay() - WEEK.indexOf(g.week) + 7) % 7) + 7 * k, g.weekly);
  if (g.monthly) return timeAt(Y, M + k, Math.min(+g.day, new Date(Y, M + k + 1, 0).getDate()), g.monthly);
  if (g.yearly) return timeAt(Y + k, g.month - 1, Math.min(+g.date, new Date(Y + k, +g.month, 0).getDate()), g.yearly);
  return null;
}
/* 지금 앞의 가장 가까운 예정 시각. PC가 꺼져 여러 번 놓쳤어도 켜면 한 번만 한다 */
function lastDue(when, now) { const g = partsOf(when), t = slot(g, now, 0); return t === null || t <= now ? t : slot(g, now, -1); }
function nextDue(when, from) { const g = partsOf(when), t = slot(g, from, 0); return t === null || t > from ? t : slot(g, from, 1); }
const spanOf = g => g.count * (g.unit === 'm' ? 6e4 : 864e5);
const ranOf = (ran, now) => (ran > now + 3e5 ? 0 : ran); // PC 시계가 앞서 있다가 맞춰지면 한 번 돌고 다시 센다. 그대로 두면 몇 해를 쉰다
/* 지금 저절로 돌 때인가. ran은 마지막으로 모두 본 때(없으면 0). 「읽는 것이 바뀌면」과 「급한 건만」은 한 길이 따로 본다 */
function isDue(whens, ran, now, cause) {
  const was = ranOf(ran, now);
  return whens.some(w => {
    const g = partsOf(w);
    if (g.open) return cause === 'open' && (!g.hours || now - was >= g.hours * 36e5);
    if (g.event) return cause === g.event;
    if (g.count) return now - was >= spanOf(g);
    const due = lastDue(w, now);
    return due !== null && was < due;
  });
}
/* 마지막으로 본 뒤 저절로 다시 볼 첫 때. 지금보다 앞이면 때가 지난 것이다(PC가 꺼져 있었다) */
function nextOf(whens, ran, now) {
  const was = ranOf(ran, now), list = !was ? [] : whens.map(w => { const g = partsOf(w); return g.count ? was + spanOf(g) : nextDue(w, was); }).filter(t => t !== null);
  return list.length ? Math.min(...list) : null;
}
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

module.exports = {BOTS, PLACES, GOES, LEVELS, STAGES, EVERY, CAUSES, OWN, plain, text, outOf, allWhen, whenOf, partsOf, hasRead, cardProblem, lastDue, nextDue, isDue, nextOf, dayOf};
