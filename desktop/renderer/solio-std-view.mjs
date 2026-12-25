/* 솔리오 표준의 얼굴을 화면의 글로 바꾸는 자리(2026-12-24). DOM이 없다.
   본체가 주는 얼굴은 기능이 몇이든 한 꼴이라, 여기 한 곳이 모든 기능을 읽는다. 오늘 목록의 줄과 「괜찮은 것」 판(readStandard), 사무실의 때(stdSources),
   방의 판(stdHead, stdLines), 누르신 뒤의 말(stdReply)이 모두 여기서 나온다. 새 기능이 와도 이 파일은 그대로이고, 새 방을 여는 카드일 때만 DOORS에 한 줄을 더한다.
   멈춘 까닭의 문장은 본체(solio-why.cjs)가 준 것을 그대로 보인다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { clockWords } from './solio-today-schedule.mjs';
import { clockAhead } from './solio-office-model.mjs';
import { josa } from './solio-today.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const facesOf = snap => (Array.isArray(snap?.faces) ? snap.faces : []).filter(f => isObj(f) && f.name && f.place !== 'hidden' && Array.isArray(f.items));
const LATE = 2 * 60_000; // 본체의 시계는 1분마다 돈다. 이만큼 지나도록 돌지 않았을 때만 「다시 볼 차례」다
const HOUR = 60 * 60_000;

/* 여는 자리. 카드의 door와, 누르신 답의 to가 이 이름을 쓴다. 표에 없는 이름은 열지 않는다 */
const DOORS = Object.freeze({
  visits: Object.freeze({ kind: 'room', key: 'visits' }),
  settings: Object.freeze({ kind: 'aside', key: 'settings' }),
  plan: Object.freeze({ kind: 'shop-plan' }),
});
export function stdDoor(to, at = null) {
  if (typeof to !== 'string' || !Object.hasOwn(DOORS, to)) return null;
  return { ...DOORS[to], ...(to === 'settings' && at ? { focus: at } : {}) };
}

/* 사장님이 풀어 주셔야 하는 멈춤인가. 기다리면 저절로 풀리는 것과 앱을 닫는 중인 것은 아니다 */
const halted = f => !!f.why && !f.why.waits && f.why.turn !== 'wait';
/* 보았고 괜찮았던 것의 수. 넘겨 두신 것과 점검으로 볼 수 없는 것은 괜찮다고 세지 않는다 */
const wellOf = f => f.items.length - (f.passed || 0) - (f.blind || 0);
/* 얼굴 하나가 지금 어느 때인가. 위에서부터 먼저 맞는 것 하나다 */
export function stdMood(f, now = Date.now()) {
  if (halted(f)) return 'stop';
  if (f.left) return 'call';
  if (f.state === 'working' && !f.at) return 'work';
  if (f.need) return 'need'; // 아직 적으신 것이 없으면 쉬는 중에도 그 말이 먼저다
  if (f.rest) return 'rest';
  if (f.why) return 'wait';
  if (f.missed) return 'miss';
  if (!f.at) return 'never';
  if (f.next && now - f.next > LATE) return 'due';
  return f.passed ? 'pass' : f.blind && !wellOf(f) ? 'blind' : 'ok';
}

/* ── 누르실 것 ── */
/* 깨진 자료를 두고 빈 채로 시작하기. 누르시기 전에 한 번 여쭙는다 */
export const STD_RESTART = Object.freeze({
  head: '새로 시작하면 여기에 적어 두신 것이 빈 채로 시작합니다.', list: Object.freeze([]), market: '깨진 파일은 지우지 않고 이 PC에 따로 둡니다.', confirm: '새로 시작', cancel: '그만두기',
});
/* 까닭을 풀어 주는 단추 하나. 자리를 열어야 풀리는 까닭(SEAT)인데 열 자리가 없으면 다시 해 보는 단추다. 누르실 것이 없는 줄은 없다 */
const SEAT = Object.freeze(['login', 'fill', 'pick', 'connect', 'sent']);
export function stdCure(f, why, { seen = null, asking = false } = {}) {
  const std = (what, more = {}) => ({ kind: 'do', run: { std: { do: 'answer', what, id: f.id, ...(seen ? { seen } : {}), ...more } } });
  const door = why.does === 'update' ? stdDoor('settings', 'update') : why.does === 'plan' ? stdDoor('plan') : SEAT.includes(why.does) ? stdDoor(why.door || f.door) : null;
  const act = why.does === 'restart' ? { ...std('restart', { ask: true }), consent: asking ? STD_RESTART : null } : door ? { kind: 'open', run: { open: door } } : std('retry');
  return { id: 'cure', label: why.button || '다시 하기', ...act };
}
/* 건 하나에 서는 단추. 맨 앞이 그 건을 푸는 단추이고, 넘기기는 본체가 기억한다 */
function actsOf(f, i) {
  const answer = (id, label, more = {}) => ({ id, label, kind: 'do', run: { std: { do: 'answer', what: id, id: f.id, seen: i.mark } }, ...more });
  const pass = answer('skip', '이 문제는 넘기기', { kind: 'skip', ends: true, undo: true, disabled: i.state === 'doing' });
  if (i.state === 'unsure') return [answer('went', '나갔습니다', { ends: true }), answer('not-went', '나가지 않았습니다')];
  if (i.state === 'doing') return [{ id: 'press', label: '하는 중', kind: 'do', busy: true, run: {} }, pass];
  if (i.button) return [{ id: 'press', label: i.button, kind: 'do', run: { std: { do: 'press', id: f.id, seen: i.mark } } }, pass];
  if (i.why) return [stdCure(f, i.why, { seen: i.mark }), pass];
  const door = stdDoor(f.door);
  return [...(door ? [{ id: 'door', label: '자세히 보기', kind: 'open', run: { open: door } }] : []), pass];
}

/* ── 오늘 목록 ── */
/* 급한 것은 문의에 답하기보다도 앞이다. 손님이 들어올 문이 닫힌 셈이라서다. 나머지는 매일 점검의 경고 줄과 같은 자리에 선다 */
const RANK = Object.freeze({ urgent: 95, call: 606, stop: 607 });
const seenAt = (at, now) => (at ? [`${clockWords(at, now)}에 마지막으로 확인했습니다.`] : []);
const lineOf = (f, key) => ({ id: f.id, key, bot: f.bot, door: f.door });
function rowsOf(f, now, ask) {
  const rows = [];
  // 나갔는지 모르는 건은 그 건의 줄이 스스로 여쭙는다. 같은 까닭으로 두 줄을 세우지 않는다
  if (halted(f) && !f.items.some(i => i.state === 'unsure')) {
    // 점검 봇의 일은 모두 점검이다. 「업무 폴더 백업이 멈춰 있습니다」라고 하면 백업이 멈춘 것으로 읽힌다
    rows.push({ ...lineOf(f, 'stop'), rank: RANK.stop, title: `${f.bot === 'guard' ? `${f.name} 점검이` : josa(f.name, ['이', '가'])} 멈춰 있습니다`, line: f.why.say, table: [], facts: seenAt(f.at, now), note: f.note || '',
      fp: [f.id, 'stop', f.why.key], acts: [stdCure(f, f.why, { asking: ask === f.id })] });
  }
  for (const i of f.place === 'today' ? f.items : []) {
    if (!i.needs) continue;
    const say = i.say || { title: f.name, line: null, rows: [] }, why = i.why?.say || '';
    rows.push({ ...lineOf(f, i.key), rank: i.call === 2 || i.state === 'unsure' ? RANK.urgent : RANK.call, title: say.title, line: say.line || why, table: say.rows, facts: seenAt(i.at, now),
      note: [i.note, say.line && why].filter(Boolean).join(' '), fp: [f.id, i.key, i.call, i.state === 'unsure' ? 'unsure' : '', i.why?.key || ''], acts: actsOf(f, i) });
  }
  return rows;
}
/* 「괜찮은 것」 판의 줄 하나. say는 오른쪽의 짧은 말, more는 이름 아래의 한 문장이다. say가 비면 판의 고정 말(괜찮음, 확인하지 못함, 오늘 목록에 있습니다)이 선다.
   오늘 목록에 선 것과 아직 시작하지 않은 것(unset)은 괜찮은 것의 수에 세지 않는다 */
/* 못 본 것을 언제 다시 보나. 쉬는 중이거나 누르실 때만 도는 기능이면 기다리셔도 저절로 보지 않는다(본체가 다음 때를 주지 않는다). 한참 뒤면 그 때를 말한다 */
const againOf = (f, now) => (!f.next ? '다시 점검하시면 그때 봅니다.' : f.next - now > HOUR ? `${clockAhead(f.next, now)}에 저절로 다시 봅니다.` : '잠시 뒤 저절로 다시 봅니다.');
const lostOf = f => (f.items.length > 1 ? `${f.missed}가지를 보지 못했습니다.` : '이번에는 보지 못했습니다.');
const FINE = Object.freeze({
  stop: () => ({ state: 'listed' }), call: () => ({ state: 'listed' }),
  work: () => ({ state: 'unset', say: '확인하는 중' }), rest: (f, now) => ({ state: 'unset', say: '쉬는 중', more: f.why ? f.why.say : f.missed ? `${lostOf(f)} ${againOf(f, now)}` : '' }), // 쉬는 중에 손수 누르셨다가 보지 못한 것
  need: f => ({ state: 'unset', say: f.need.word }), never: () => ({ state: 'unset', say: '점검 전' }), due: () => ({ state: 'unset', say: '다시 볼 차례' }),
  wait: f => ({ state: 'unsure', more: f.why.say }), miss: (f, now) => ({ state: 'unsure', more: `${f.items.length > 1 ? `${lostOf(f)} ` : ''}${againOf(f, now)}` }),
  pass: f => ({ state: 'listed', say: `넘겨 두신 것 ${f.passed}` }), blind: () => ({ state: 'unset', say: '볼 수 없음' }), ok: f => ({ state: 'ok', more: f.blind ? `${f.blind}가지는 점검으로 볼 수 없습니다.` : '' }),
});
/* 저장 파일의 소식(되살렸습니다, 읽지 못한 것을 따로 두었습니다)도 이름 아래에 함께 선다. 방을 여시지 않으면 모르고 지나가신다. 멈춘 기능의 소식은 오늘 목록의 줄이 한다 */
const fineOf = (f, now) => {
  const mood = stdMood(f, now), x = FINE[mood](f, now);
  return { key: f.id, name: f.name, bot: f.bot, say: '', ...x, more: [x.more, mood === 'stop' ? '' : f.note].filter(Boolean).join(' '), open: stdDoor((mood === 'need' && f.need.door) || f.door) };
};
/* 본체의 답({ok, faces}) → 오늘 목록의 줄(rows)과 「괜찮은 것」 판의 줄(fine). 줄의 꼴은 solio-today-list.mjs의 fromStandard가 계약에 맞춘다.
   ask는 새로 시작할지 여쭙고 있는 기능이다. well은 이제 괜찮은 것([기능, 건])이고, 한 장씩 보기가 정말 끝내신 것인지를 이것으로 안다 */
export function readStandard(snap, { now = Date.now(), ask = null } = {}) {
  const faces = facesOf(snap);
  return { rows: faces.flatMap(f => rowsOf(f, now, ask)), fine: faces.filter(f => f.place === 'today').map(f => fineOf(f, now)),
    well: faces.flatMap(f => [...f.items.filter(i => i.state === 'fine').map(i => [f.id, i.key]), ...(f.at && !f.why ? [[f.id, 'stop']] : [])]) };
}
/* 기능 하나를 낱말 하나로(「현황」의 칸). 읽지 못했으면 null. 여기에 없는 때의 낱말은 「괜찮은 것」 판과 같다(쉬는 중, 다시 볼 차례). 같은 때를 두 자리가 다르게 말하지 않는다 */
const MARK = Object.freeze({ stop: '확인 필요', call: '확인 필요', ok: '괜찮음', pass: '넘겨 두심', wait: '확인하지 못함', miss: '확인하지 못함', never: '확인 전' });
export function stdMark(snap, id, now = Date.now()) {
  const f = facesOf(snap).find(x => x.id === id), mood = f && stdMood(f, now);
  return f ? { tone: ['stop', 'call'].includes(mood) ? 'warn' : mood === 'ok' ? 'ok' : 'idle', word: MARK[mood] || FINE[mood](f, now).say } : null;
}
/* 현황의 한 칸에 옛 줄(row)과 표준의 기능(mark)이 함께 설 때. 더 나쁜 쪽을 말하고, 같으면 기능의 말이다. 아직 읽지 않은 것을 괜찮다고 하지 않는다 */
const TONES = ['ok', 'idle', 'warn'];
export const stdWorse = (row, mark) => (row && mark ? (TONES.indexOf(mark.tone) < TONES.indexOf(row.tone) ? row : mark) : mark || row || null);
/* 사무실: 그 봇이 맡은 기능의 마지막으로 본 때, 다음 때, 지금 도는가. 쉬는 것과 아직 시작하지 않은 것은 뺀다.
   well은 본 것이 모두 괜찮았는가이다. 넘겨 두신 것, 점검으로 볼 수 없는 것, 다시 볼 차례인 것이 있으면 봇도 모두 괜찮다고 하지 않는다 */
export const stdSources = (snap, bot, now = Date.now()) => facesOf(snap).filter(f => f.bot === bot && !f.rest && !f.need)
  .map(f => ({ kind: 'std', next: f.next, last: f.at, run: f.state === 'working', fail: false, well: stdMood(f, now) === 'ok' && !f.blind }));

/* ── 누르신 뒤의 말 ── */
const RECHECK = '로그인을 확인하는 중이라 아직 하지 않았습니다. 잠시 뒤 다시 눌러 주세요.';
const REFUSED = Object.freeze({ SIGN_IN_REQUIRED: RECHECK, AUTH_CHANGED: RECHECK, ACCOUNT_SWITCHING: '계정을 바꾸는 중이라 하지 않았습니다.', DATA_DELETING: '자료를 지우는 중이라 하지 않았습니다.' });
const CANT = '지금은 할 수 없습니다. 잠시 뒤 다시 눌러 주세요.';
const SAID = Object.freeze({
  skip: '넘겼습니다. 다시 생기거나 더 나빠지면 그때 알려 드립니다.', retry: '다시 확인하고 있습니다.', restart: '빈 채로 새로 시작했습니다.',
  went: '보낸 것으로 적어 두었습니다.', 'not-went': '나가지 않은 것으로 돌려 두었습니다. 다시 누르시면 그때 나갑니다.',
});
/* 이번에 부르신 일이 됐는가. 다른 건이 나갔는지 몰라 서 있는 멈춤은 이번 일의 실패가 아니다 */
export const stdDone = (f, seen = null) => f?.ok === true || (f?.why?.key === 'UNSURE' && !f.items.some(i => i.state === 'unsure' && i.mark === seen));
/* p는 누르신 것({do, id, what, seen}), f는 본체의 답(얼굴이거나 {ok: false, code}). 오늘 목록의 조정기와 방의 판이 함께 쓴다. open은 이어서 열 자리, at은 거기서 볼 것이다.
   얼굴의 note(되살렸습니다)는 누르신 일의 답이 아니라 저장 파일의 소식이라 여기서 말하지 않는다. 방의 판이 한 번 보여 드린다 */
export function stdReply(p, f) {
  if (!isObj(f) || !Array.isArray(f.items)) return { ok: false, note: REFUSED[f?.code] || CANT };
  if (f.cut) return { ok: true, note: '' }; // 하시다 그만두셨다. 하지 않은 일을 했다고도, 하지 못했다고도 하지 않는다
  if (!stdDone(f, p.seen)) return { ok: false, note: f.why?.say || CANT };
  if (p.do === 'answer') return { ok: true, say: SAID[p.what] || '', ...(p.what === 'skip' ? { pass: true, undo: { do: 'undo', id: p.id, seen: p.seen } } : {}) };
  if (p.do !== 'press') return { ok: true, note: '' };
  // 열어 드린 건은 고치고 돌아오실 때까지 목록에 서 있다. 화면이 열 자리면 open으로, 솔리오 밖을 이미 열었으면 말로 답한다
  const open = isObj(f.open) ? stdDoor(f.open.to, f.open.at) : null;
  if (open) return { ok: true, open, at: f.open.at ?? null };
  if (isObj(f.open)) return { ok: true, note: '열어 드렸습니다. 고치고 돌아오시면 바로 다시 확인합니다.' };
  // 해 드린 건은 여기서 끝난다. 아직 서 있으면 끝났다고 하지 않는다
  return f.items.some(i => i.mark === p.seen && i.needs) ? { ok: true, note: '' } : { ok: true, gone: true, say: '끝냈습니다.' };
}

/* ── 방의 판 ── */
const moodOf = (f, now) => (f.state === 'working' ? 'work' : stdMood(f, now));
/* 큰 말이 가리키는 것을 본 때. 보실 것이 서 있으면 그 건들이고, 아니면 점검으로 볼 수 없는 것 말고 모두다. 회차가 끝난 때(f.at)가 아니라 건마다의 때로 말한다. 하나도 보지 못한 회차도 끝나기는 한다.
   이번에 본 것이 있으면 그 가운데 가장 이른 때, 하나도 보지 못했으면 마지막으로 본 때이고, 한 번도 본 적이 없으면 말하지 않는다. 지금 멈춰 있거나 도는 중이면 앞서 본 때다 */
function sawOf(f, mood, now) {
  const about = f.items.filter(i => i.at && (mood === 'call' ? i.needs : i.state !== 'blind')), seen = about.filter(i => !i.why).map(i => i.at);
  const at = seen.length ? Math.min(...seen) : about.length ? Math.max(...about.map(i => i.at)) : f.items.length ? 0 : f.at, last = !!f.why || mood === 'work' || (!seen.length && about.length > 0);
  return at ? `${mood === 'miss' && seen.length ? '나머지는 ' : ''}${clockWords(at, now)}에 ${last ? '마지막으로 ' : ''}확인했습니다.` : '';
}
/* 판의 큰 말(say)과 그 아래의 말(then). unit은 세는 말(곳, 가지), empty는 적으신 것이 없을 때만 주는 말로, 이 기능이 해 드리는 일이다. can은 판에 시작 단추가 서 있는가이다 */
export function stdHead(f, { now = Date.now(), unit = '가지', empty = '', can = true } = {}) {
  const all = f.items.length, well = wellOf(f), n = (k, pair) => (pair ? josa(k + unit, pair) : k + unit), EUL = ['을', '를'], EUN = ['은', '는'];
  const mood = moodOf(f, now), first = f.items.find(i => i.needs), why = f.why ? f.why.say.split(/(?<=\.) /) : [];
  const seen = () => `볼 수 있는 ${n(well, EUN)} ${well > 1 ? '모두 ' : ''}괜찮습니다.`;
  const say = {
    work: () => (f.progress?.of > 1 ? `${n(f.progress.of)} 가운데 ${n(f.progress.done, EUL)} 확인했습니다.` : '지금 확인하고 있습니다.'),
    stop: () => why[0], wait: () => why[0],
    call: () => (f.left > 1 ? (all > f.left ? `${n(all)} 가운데 ${n(f.left, EUL)} 확인해 주세요.` : `${n(all)} 모두 확인해 주세요.`) : `${(first?.say?.title || '한 번 확인해 주세요').replace(/\.$/, '')}.`),
    rest: () => `지금은 쉬고 있습니다.${can && f.start ? ' 누르시면 바로 한 번 봅니다.' : ''}`,
    need: () => `아직 ${josa(f.need.say, ['이', '가'])} 없습니다.`,
    miss: () => (f.missed < all ? `${n(f.missed, EUN)} 이번에 확인하지 못했습니다.` : '이번에는 확인하지 못했습니다.'),
    never: () => '아직 점검하지 않았습니다.', due: () => '다시 볼 차례입니다.',
    pass: () => (!f.blind ? (well ? `넘겨 두신 ${n(f.passed)} 말고는 모두 괜찮습니다.` : '넘겨 두신 것만 있습니다.') : well ? `넘겨 두신 ${n(f.passed)} 말고, ${seen()}` : `넘겨 두신 ${n(f.passed, ['과', '와'])} 볼 수 없는 ${n(f.blind)}만 있습니다.`),
    blind: () => `${all > 1 ? `${n(all)} 모두 ` : ''}점검으로는 볼 수 없습니다.`,
    ok: () => (f.blind ? seen() : all > 1 ? `${n(all)} 모두 괜찮습니다.` : '괜찮습니다.'),
  }[mood]();
  const then = [...(['need', 'never', 'rest'].includes(mood) && empty ? [empty] : [
    // 멈춤의 큰 말은 까닭의 첫 문장이다. 이미 찾은 문제가 서 있거나 쉬는 중이면 이번에 보지 못한 까닭을 여기서 다 말한다
    ...(['stop', 'wait'].includes(mood) ? why.slice(1) : why),
    sawOf(f, mood, now),
    !f.missed || !['call', 'rest'].includes(mood) ? '' : f.missed < all ? `${n(f.missed, EUN)} 확인하지 못했습니다.` : f.why ? '' : '이번에는 확인하지 못했습니다.', // 까닭이 서 있으면 같은 말이다
    f.blind && mood !== 'blind' && (well || mood !== 'pass') ? `${n(f.blind, EUN)} 점검으로 볼 수 없습니다.` : '',
    f.next && f.next > now && !['stop', 'work'].includes(mood) ? `다음은 ${clockAhead(f.next, now)}입니다.` : '',
  ]), f.note].filter(Boolean).join(' ');
  return { mood, say, then };
}
/* 판의 줄. tone은 bad 지금 보실 것, warn 확인하실 것, ok 괜찮음, idle 그 밖. say는 제목과 설명을 이은 말이고, 괜찮은 것과 이번에 보지 못한 것은 앞에서 본 말을 되풀이하지 않는다.
   보실 것이 하나뿐이면 그 제목이 판의 큰 말이므로 줄은 설명만 한다. back은 넘기셨거나 하신 일을 되돌리는 단추의 말이다 */
const WORD = Object.freeze({ fine: '괜찮음', blind: '볼 수 없음', stopped: '확인하지 못함', skip: '넘겨 두심', done: '마침', doing: '하는 중', unsure: '확인 필요' });
export const stdLines = (f, now = Date.now()) => f.items.map(i => {
  const title = i.say?.title || f.name, line = i.say?.line || '', told = i.needs && f.left === 1 && moodOf(f, now) === 'call';
  return {
    key: i.key, mark: i.mark, tone: i.needs ? (i.call === 2 ? 'bad' : 'warn') : i.state === 'fine' ? 'ok' : 'idle', word: WORD[i.state] || (i.call === 2 ? '지금 봐 주세요' : '확인해 주세요'),
    title, line, say: i.needs || !['fine', 'stopped'].includes(i.state) ? [told ? '' : `${title}.`, line].filter(Boolean).join(' ') : '', rows: i.say?.rows || [], note: [i.note, i.why?.say].filter(Boolean).join(' '),
    acts: i.needs ? actsOf(f, i) : [], back: !i.undo ? '' : i.state === 'skip' ? '다시 알리기' : '되돌리기',
  };
});
