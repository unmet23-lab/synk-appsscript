'use strict';
/* 솔리오 표준, 한 길(2026-12-24 1판). 이 파일을 고친 분은 node desktop/tests/standard/모두.cjs 를 돌린다(긴 흔들기와 일부러 망가뜨리기. npm test에는 들지 않는다)
   기능은 「카드 한 장(열 칸)」과 「준비하기(prepare)」, 「누르면 하기(press)」만 낸다.
   로그인, 계정 바뀜, 요금제와 한도, 두 번 누름, 꺼짐, 인터넷, 깨진 파일, 공간, 옛 판과 새 판, 날짜, 기록은 이 길이 한 번만 맡는다.
   그래서 이 길을 고치면 모든 기능이 함께 고쳐지고, 기능 파일에는 그 기능이 하는 일만 남는다.

   문은 여섯이다. look 보기, turn 준비하기, press 누르기, undo 되돌리기, edit 손님이 적거나 고르거나 초안을 고치기, answer 멈춘 일에 답하기
   얼굴은 다섯이다. first 아직 없음, working 준비 중, ready 준비됨, done 남은 일 없음, stopped 멈춤(까닭 하나와 할 일 하나)
   여섯 문은 던지지 않는다. 무엇이 일어나도 다섯 얼굴 가운데 하나로 답한다.

   준비한 것은 늘 「건」의 목록이다. 건마다 이름(key, 그 문의나 그 영수증), 표(mark, 내용이 바뀌면 달라짐), 바탕(src, 무엇을 보고 지었나)이 있다.
   - 바탕이 그대로면 다시 짓지 않는다. AI를 두 번 부르지 않는다
   - 바탕이 바뀌었으면 누르지 못한다. 옛 가격으로 나가지 않는다
   - 보내는 기능은 글이 달라져도 같은 이름의 건을 두 번 보내지 않는다
   사장님이 적으시는 것(edits)에는 판(rev)이 있다. 화면이 본 판에만 적고, 같은 화면에서 똑같은 것을 또 누르면 한 번만 적고, 방금 적은 것은 되돌린다

   준비하는 카드(답장, 견적)의 건은 사장님이 누르실 때까지 서 있다. 치우신 건은 바탕이 바뀌면(손님이 다시 물으면) 다시 선다.
   점검하는 카드(내 사이트, 방화벽)는 이렇게 돈다.
   - 볼 때마다 새로 본다. 괜찮은 것은 부르지 않고, 풀린 것은 저절로 내려간다. 밖으로 보내지 않는다
   - 이번에 보지 못한 건은 풀린 것이 아니다. 앞서 본 것과 그때를 보이고, 5분, 10분, 20분으로 쉬며 그 건만 다시 본다. 넘기신 건도 보지 못하고 있으면 그렇게 본다
   - 한 건만 다시 본 회차(only)는 그 건과, 카드가 보는 김에 제대로 보아 돌려준 건만 바꾼다. 나머지 건과 넘김, 모두 본 때는 그대로다
   - 앱의 사건으로 돈 회차(on accounts)는 알려 온 것만 가볍게 본다. 무거운 줄에 서지 않고, 정해 둔 때도, 그대로인 건을 본 때와 다시 볼 때도 미루지 않는다. 때가 되면 다시 하기로 한 멈춤도 그대로 둔다
   - 넘기신 건은 그 문제가 풀렸다가 다시 생기거나, 더 나빠지거나, 없던 종류의 문제(kind)가 새로 생길 때만 다시 선다. 여러 문제 가운데 몇이 풀린 것은 나아진 것이다 */
const {createLogin, createLine, fsp} = require('../solio-member-file.cjs');
const {WHY, why, toWhy, sayOf} = require('./solio-why.cjs');
const {STAGES, EVERY, CAUSES, OWN, plain, text, outOf, allWhen, whenOf, partsOf, hasRead, cardProblem, isDue, nextOf, dayOf} = require('./solio-card.cjs');
const {createKeep, hash} = require('./solio-keep.cjs');

const ALONE = Object.freeze(['OURS', 'REFUSED', 'SLOW', 'GONE', 'BAD_FILE', 'BAD_VALUE', 'NEED', 'CHANGED']); // 여러 건 가운데 그 한 건만의 일일 수 있는 까닭
const ANSWERS = Object.freeze(['stop', 'skip', 'retry', 'went', 'not-went', 'restart', 'seen']);
const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const KEEP_ACTS = 3000, KEEP_TOOK = 5000, KEEP_MS = 400 * DAY; // 목록에서 이미 사라진 건에 한 일을 얼마나 더 기억하나
const AT_ONCE = 3, SURE_MS = 2 * MIN; // 한꺼번에 도는 수, 「안 나감」을 믿기까지
const TWICE_MS = 700; // 이 안에 같은 것을 또 여시면 두 번 누르신 것으로 본다
const BRIEF_MS = 1500, ASK_MS = 1e4; // 여는 단추가 함께 읽는 것을 기다려 주는 동안, 한 기능에 지금 할 일이 있는지 묻는 동안
const COMMON = Object.freeze(['SIGN_IN', 'SWITCHED', 'CLOSING', 'DISK', 'LOCKED', 'OFFLINE', 'SLOW', 'LIMIT', 'CHANGED']); // 어느 기능의 탈인지 가릴 것 없이 그대로 말해도 되는 까닭
const WEEK_MS = 7 * DAY, TIMES_MS = 6 * HOUR, BACK_MS = HOUR, BACK_GAP = 3e4, OPEN_GAP = 10 * MIN; // 넘기신 급한 것을 잊는 사이, 못 본 횟수를 이어 세는 사이, 열어 드린 뒤 다시 보는 동안과 간격, 켤 때 다시 보지 않는 사이
/* 거듭 안 되면 5분, 10분, 20분으로 쉬는 시간을 두 배씩 늘린다(길어야 하루). 곧 풀리는 까닭(인터넷, 잠긴 파일)은 1분부터 늘리고, 한도는 저쪽이 풀어 주는 것이라 늘리지 않고 열두 시간을 쉰다. 기능 전체가 인터넷이나 잠긴 파일로 멈췄을 때만 늘리지 않고 1분마다 본다. 이어지면 바로 다시 해야 하고 보는 값도 들지 않는다 */
const steps = stop => !(WHY[stop].again > 5);
const restOf = (stop, times) => (steps(stop) ? Math.min(1440, (WHY[stop].again ?? 5) * 2 ** (Math.max(1, times) - 1)) : WHY[stop].again) * MIN;
/* 쉬는 시간의 계단. 쉴 만큼 쉬고 다시 한 것(over)만 한 칸 오르고, 까닭이 바뀌어도 이어서 센다. 손수 하신 것은 처음부터 세고, 그 밖에 일찍 다시 한 것은 그대로 둔다. 그래서 거듭 누르셨다고 반나절을 쉬지 않고, 까닭이 번갈아 바뀐다고 5분마다 부르지도 않는다 */
const climb = (was, up, hand, over) => (hand ? 0 : was) + (up && (hand || !was || over) ? 1 : 0);
const code = (c, say) => Object.assign(new Error(say), {code: c});
const none = v => v === null || v === undefined;
const once = card => card.goes === 'send' || !!card.into; // 글이 달라져도 같은 이름의 건은 한 번만 하는 기능
const isEvent = cause => !CAUSES.includes(cause); // 앱이 정한 사건(accounts, keys, update, backup)
const byHand = cause => cause === 'hand' || cause === 'edit';
const yours = stop => !!stop && WHY[stop].turn === 'you'; // 사장님이 풀어 주셔야 하는 까닭
/* 정한 동안만 기다린다. 그 안에 끝나지 않으면 null이고, 하던 일은 뒤에서 이어진다 */
const soon = (p, ms) => { let timer; return Promise.race([p, new Promise(r => { timer = setTimeout(r, ms, null); })]).finally(() => clearTimeout(timer)); };
/* 종류(kind)는 빈칸으로 나눈 문제들의 묶음이다(「shut SSL_EXPIRING」). 이번 것이 모두 앞의 것 안에 있나. 「more:5」처럼 끝이 수인 것은 그 수까지 안에 든다 */
const countOf = k => /^(.+):(\d+)$/.exec(k);
const inside = (kind, was) => { const had = String(was).split(' '); return kind.split(' ').every(k => had.includes(k) || had.some(h => { const [a, b] = [countOf(k), countOf(h)]; return !!a && !!b && a[1] === b[1] && +a[2] <= +b[2]; })); };

/* 줄. size개씩만 한꺼번에 하고, front는 맨 앞에 선다 */
function laneOf(size) {
  const first = [], rest = []; let busy = 0;
  return async (fn, front = false) => {
    if (busy < size) busy++; else await new Promise(r => (front ? first : rest).push(r));
    try { return await fn(); } finally { const next = first.shift() ?? rest.shift(); if (next) next(); else busy--; }
  };
}

/* cards 카드들. 앱은 아래 것만 한 번 이어 준다(desktop/src/standard/host.cjs).
   shared 여럿이 함께 읽는 것({canon: 가게 정보 읽기, …}). 다른 기능이 준비한 것은 이름(id)으로 바로 읽는다
   online(sure) 이 PC의 인터넷이 이어져 있나. sure면 외우지 않고 정말 되는지 본다. level(bot) 업무 강도 1, 2, 3(0은 쉬는 중). clock(bot) 사장님이 정해 주신 시각 「HH:MM」
   stages() 이 PC에 여는 단계들. env {version, platform, packaged}. allow({card, bot, plan, at}) 요금제나 한도에 걸리면 {key: 'PLAN'이나 'LIMIT', until}
   log(한 줄) 기록. onChanged(id) 화면에 새로 읽으라고 알림 */
function createStandard({cards = [], shared = {}, userData, getAuthState, online = async () => true, allow = async () => null, level = async () => 2, clock = async () => OWN, stages = async () => ['public'],
  env = {}, now = Date.now, io = fsp, app = '0', settleMs, log: write = () => {}, onChanged = () => {}} = {}) {
  const auth = createLogin(getAuthState), line = createLine();
  // running 준비하는 중(줄에 선 것까지), going 누른 일을 하는 중(표마다), stops 멈춘 까닭, unread 보려다 파일을 읽지 못한 것과 다시 읽을 때, owed 이미 일어났는데 파일이 막혀 아직 적지 못한 것(건의 표마다 고치는 법), following 이어서 도는 중, opened 열어 드린 건. 모두 메모리에만 둔다
  const running = new Map(), going = new Map(), stops = new Map(), unread = new Map(), owed = new Map(), following = new Set(), opened = new Map();
  const lanes = {out: laneOf(AT_ONCE), heavy: laneOf(1), here: laneOf(AT_ONCE)}; // 바깥을 부르는 것, 무거운 것, 이 PC 안의 셈. 답장을 짓는 긴 일이 장부의 셈을 막지 않는다
  let tapped = null; // 방금 열어 드린 것 하나 {slot, at, got}
  const undone = new Set(); // 되돌려 드린 건들. 같은 화면에서 또 누르시면 이미 한 일로 답한다
  let closing = false, epoch = 0; // epoch: 계정이 바뀌거나 자료를 지울 때마다 오른다. 그 전에 시작한 읽기와 쓰기는 아무것도 남기지 못한다

  const login = () => { const held = auth.login(); return held && {...held, epoch}; };
  const live = held => !!held && held.epoch === epoch && auth.same(held);
  /* 회원이 달라졌으면 까닭을 다시 정한다. 같은 회원의 새 로그인은 「다른 계정」이 아니고, 회원도 로그인도 그대로면 자료를 지우는 중이다 */
  const lost = held => { if (closing) return 'CLOSING'; const at = auth.login(); return !at ? 'SIGN_IN' : at.id !== held?.id ? 'SWITCHED' : at.generation === held.generation ? 'CLOSING' : 'CHANGED'; };
  const keyOf = (held, id) => held.id + ':' + held.generation + ':' + id;
  const log = l => { try { write({at: now(), app, ...l}); } catch { /* 기록이 막혀도 일은 막히지 않는다 */ } };
  const changed = id => { try { onChanged(id); } catch { /* 알림이 막혀도 일은 끝난다 */ } };
  const keep = createKeep({io, userData, now, live, log, settleMs, tell: (held, id) => changed(id)});

  /* ── 카드를 세운다. 틀린 카드, 읽는 기능이 꺼졌거나 서로 물린 카드는 그 카드만 끈다 ── */
  const table = new Map(), rejected = [], fine = new Map(), ids = new Set(cards.map(c => c?.id));
  const turnDown = (card, problem) => { rejected.push({id: card?.id ?? null, problem}); log({id: card?.id ?? null, step: '카드', ok: false, why: 'OURS', raw: problem}); };
  for (const card of cards) {
    const taken = card?.keeps?.legacy?.root, problem = cardProblem(card, shared, ids) || (fine.has(card.id) ? '1 이름이 겹침' : null) || (taken && [...fine.values()].some(c => c.keeps.legacy?.root === taken) ? '8 남기는 자리가 겹침' : null);
    if (problem) turnDown(card, problem); else fine.set(card.id, card);
  }
  const rank = card => STAGES.indexOf(card.stage ?? 'public'), tried = new Map();
  function sound(id) {
    if (tried.has(id)) return tried.get(id) === true;
    tried.set(id, 'busy');
    const card = fine.get(id), {uses = [], into} = card, near = [...uses, ...(into ? [into[0]] : [])].filter(u => typeof shared[u] !== 'function');
    const ok = near.every(u => fine.has(u) && rank(fine.get(u)) <= rank(card) && sound(u)) && (!into || typeof fine.get(into[0])?.edits?.[into[1]] === 'function'); // 나보다 닫힌 카드를 읽으면 그 카드가 없는 PC에서 멈춘다
    tried.set(id, ok); return ok;
  }
  for (const [id, card] of fine) { if (sound(id)) table.set(id, keep.place(card)); else turnDown(card, '3 읽거나 적을 기능이 꺼졌거나 서로 물림'); }
  /* 이 PC에 선 카드. 닫힌 단계의 카드는 없는 카드와 같다 */
  const openTo = async () => { const now = new Set(await stages()); return card => now.has(card.stage ?? 'public'); };

  /* ── 자료 ── */
  /* 파일에 든 것에 외워 둔 것을 얹는다. 아직 적지 못했어도 화면과 다음 누름은 이미 한 일로 본다 */
  const plainly = async (e, held) => { let kept = await keep.load(e, held); for (const fix of owed.get(keyOf(held, e.card.id))?.values() ?? []) { const next = fix(kept); if (next) kept = {...kept, ...next}; } return kept; };
  /* 누르면 다른 기능의 장부에 적는 기능은 「했음」을 스스로 적지 않고 그 장부에서 읽는다. 적는 곳이 하나라, 적다가 꺼지거나 장부에서 되돌려도 둘이 어긋나지 않는다 */
  async function load(e, held) {
    const kept = await plainly(e, held);
    if (!e.card.into) return kept;
    let std;
    try { ({std} = await readOf(e.card.into[0], held, plainly)); } catch (error) { throw Object.assign(error, {own: {[e.card.id]: {...kept, shut: true}}}); } // 장부를 읽지 못한 것이지 이 기능의 자료를 잃은 것이 아니다. 앞서 준비한 것과 적으신 것은 그 까닭과 함께 보인다(enter). 무엇을 이미 넣으셨는지 모르는 동안(shut)에는 넣는 단추를 세우지 않는다
    const last = std.past?.at(-1)?.from, done = std.took.filter(x => x.from === e.card.id).map(x => ({key: x.key, state: 'done', at: x.at, ...(last?.from === x.from && last.key === x.key ? {back: std.n} : {})}));
    return {...kept, std: {...kept.std, acts: [...kept.std.acts.filter(a => a.state !== 'done'), ...done]}};
  }
  /* 적는다. 넘겨받는 것은 늘 load가 준 것을 고친 것이라, 외워 둔 것(owed)도 함께 두 벌에 적힌다 */
  async function put(e, held, data, std, both) { const k = keyOf(held, e.card.id), kept = await keep.put(e, held, data, std, owed.has(k) || both); owed.delete(k); changed(e.card.id); return kept; }
  /* 이미 일어난 일(나간 답장, 만든 파일, 지운 일정)을 적는다. 줄 안에서 부른다. 파일이 잠겨 지금 적지 못하면 외워 두고 적은 것으로 답한다. 「아직 하지 않았습니다」라고 하면 두 번 하시게 된다. 외워 둔 것은 1분마다(tick), 그리고 앱을 끄시는 길에(quit) 다시 적는다. 그래서 회원이 그대로면 끄시는 중에도 적거나 외운다.
     적기 전에 앱이 꺼져도 보내기는 「하는 중」이 두 벌에 남아 있어, 다음에 밖을 보거나 여쭙는다. fix는 {data, std}를 받아 고친 것을 주고(고칠 것이 없으면 null) 여러 번 해도 같다 */
  async function mend(e, t, mark, fix) {
    const k = keyOf(t.held, e.card.id), mine = () => { if (!live(t.held)) t.guard(); };
    for (let n = 0; ; n++) {
      mine();
      try { const cur = await load(e, t.held), next = fix(cur); if (next) t.keep(await put(e, t.held, next.data, next.std, true)); return; }
      catch (error) {
        mine();
        if (error.code === 'MOVED' && n < 3) continue;
        const list = owed.get(k) ?? new Map(), w = toWhy(error); list.delete(mark); owed.set(k, list.set(mark, fix));
        if (t.last()) t.keep(fix(t.last()) ?? t.last());
        log({id: e.card.id, step: '남기기', ok: true, why: w.key ?? 'OURS', raw: 'NOT_YET'}); changed(e.card.id); return;
      }
    }
  }
  /* 외워 둔 것을 다시 적는다. 1분마다, 그리고 앱이 꺼질 때 한 번 더. 아직 막혀 있으면 다음에 또 한다 */
  const settleOwed = held => Promise.all([...table].filter(([id]) => owed.has(keyOf(held, id))).map(([id, e]) => line(held.id + ':' + id, async () => { const kept = await load(e, held); if (live(held) && owed.has(keyOf(held, id))) await put(e, held, kept.data, kept.std, true); }).catch(() => {})));
  /* 다른 기능의 것을 그 기능의 줄에서 읽는다. 읽지 못하면 그 기능의 이름과 자리로 말한다. 진짜 까닭은 그 기능이 스스로 보인다. 잠김처럼 누구의 탓도 아닌 것은 그대로 던져, 잠시 뒤 저절로 다시 하게 한다 */
  async function readOf(name, held, how = load) {
    const from = table.get(name);
    try { return await line(held.id + ':' + name, () => how(from, held)); }
    catch (error) { throw COMMON.includes(toWhy(error).key) ? error : shut(from.card, error); }
  }
  const shut = (card, error) => why('NEED', {need: card.name, do: card.door ? card.name + ' 보기' : '다시 하기', door: card.door, shut: true}, error); // 열어 드릴 자리가 없는 기능이면 그 자리에서 다시 해 보신다
  /* 함께 읽는 것(가게 정보, 다른 기능이 준비한 것)과 그 판 */
  async function seesOf(card, held) {
    const value = {};
    for (const name of card.uses ?? []) {
      if (typeof shared[name] === 'function') { value[name] = await shared[name](held); continue; }
      const from = table.get(name), kept = await readOf(name, held);
      value[name] = (kept.std.made?.items ?? []).filter(i => !i.stop).map(i => { const act = actOf(from.card, kept.std, i); return {key: i.key, value: i.value, state: act?.state ?? 'ready', out: act?.out ?? null}; });
    }
    return {value, rev: card.uses?.length ? hash(value) : null};
  }

  /* ── 건: 이름, 표, 바탕 ── */
  /* 이 건이 무엇을 보고 지어졌나. 카드가 적지 않으면(from) 자료가 조금만 바뀌어도 바뀐 것으로 본다 */
  const srcOf = (card, key, kept, sees) => (card.from ? hash([card.from(key, kept.data, sees.value) ?? null]) : hash([kept.std.n, sees.rev]));
  /* 보내는 기능의 표에는 바탕도 들어간다. 받는 분이 바뀌면 옛 화면에서 누르신 것은 나가지 않는다. 점검하는 카드의 표는 본 값만으로 정한다 */
  const itemOf = (card, key, value, src, more = {}) => ({key, mark: hash([card.id, key, value, card.goes === 'send' || more.warn ? src : 0, card.calls ? 0 : more.stop ?? 0], 20), value, src, ...(card.until && !none(value) && card.until(value) ? {until: card.until(value)} : {}), ...more});
  /* 점검한 건이 사장님을 부르나. 0 괜찮음, 1 보실 것, 2 급한 것, null 볼 수 없음(권한이 없거나 막아 둔 것이라 다시 봐도 같다) */
  const judge = (card, item) => (none(item.value) ? 0 : card.calls(item.value, env));
  /* 준비하는 카드의 건은 늘 부른다. 이번에 보지 못한 건은 앞서 본 값으로 정하고, 사장님이 풀어 주셔야 보이는 것이면 부른다 */
  const callOf = (card, item) => (!card.calls ? 1 : Math.max(judge(card, item) ?? 0, yours(item.stop) ? 1 : 0));
  const blind = (card, item) => !!card.calls && !item.stop && judge(card, item) === null;
  const troubled = (card, item) => !!card.calls && judge(card, item) > 0; // 마지막으로 보았을 때 문제가 있던 건
  /* 문제의 종류. 앞서 본 문제가 없는데 부르는 건이면 못 본 까닭이 그 문제이고, 문제가 있던 건의 연결까지 풀렸으면 둘 다다. 다시 이으시기 전에는 더 나빠져도 알 길이 없으므로, 앞의 것을 넘기셨어도 따로 말씀드린다 */
  const kindOf = (card, item) => { const alone = none(item.value) || (item.stop && !troubled(card, item)); return [...(alone ? [] : [card.kind(item.value)]), ...(alone || yours(item.stop) ? ['stop:' + item.stop] : [])].join(' '); };
  /* 볼 수 없게 되었지만 앞의 문제는 끝난 것인가(고장 났던 서버가 다시 답하는데 점검은 막는다). 볼 수 없는 값(calls가 null)에만 카드의 over에 묻는다. 괜찮은 것은 물을 것 없이 끝난 것이고, 부르는 것은 끝난 것이 아니다 */
  const ended = (card, item) => blind(card, item) && card.over?.(item.value, env) === true;
  /* 문제가 있는지 이번에는 알 수 없는 건. 보기는 보았어도 그 문제를 본 것은 아니다 */
  const veiled = (card, item) => blind(card, item) && !ended(card, item);
  /* 이름은 같아도 다른 것이 되었나(주소를 바꾸심). 무엇을 보고 짓는지(from) 적은 카드만 안다 */
  const other = (card, old, src) => !!card.from && !!old && old.src !== src;
  /* 부르는 정도와 종류를 약속한 꼴로 말하나. 아니면 던진다 */
  function judged(card, item) { ended(card, item); if (![0, 1, 2, null].includes(judge(card, item)) || !text(kindOf(card, item))) throw code('BAD_CALL', '부르는 정도나 종류가 정한 꼴이 아님'); return item; }
  /* 그 건에 한 일. 보내는 기능은 글이 달라져도 같은 건이면 같은 일로 본다. 치우신 건은 준비하는 카드면 바탕이 바뀔 때 다시 선다. 점검하는 카드의 것은 새로 볼 때마다 forget이 정한다 */
  const actOf = (card, std, item) => std.acts.findLast(a => a.key === item.key && (a.state !== 'skip' ? once(card) || a.mark === item.mark : !!card.calls || a.src === item.src));
  const skipped = (card, std, item) => actOf(card, std, item)?.state === 'skip';
  /* 넘기신 급한 것을 다시 부를 때를 세는 자리. 마지막으로 본 때부터이고, 이레가 지난 뒤에 넘기셨거나 PC 시계가 앞서 있을 때 본 것이면 넘기신 때부터다 */
  const weekFrom = (seen, skipped, began) => (skipped - seen > WEEK_MS || seen > began + 5 * MIN ? skipped : seen);
  /* 준비하는 카드에서 치우신 건은 바탕이 바뀌면 다시 선다. 그때 치움도 잊는다. 남겨 두면 바탕이 처음으로 돌아온 날(고치신 가격을 되돌리심) 옛 치움이 되살아나, 다시 선 뒤에 손수 고치신 글까지 함께 내려간다 */
  const restood = (acts, items) => acts.filter(a => a.state !== 'skip' || !items.some(i => i.key === a.key && i.src !== a.src));
  /* 점검하는 카드를 새로 보고 나면(began) 앞서 한 일을 잊는다. 고치신 것은 새로 본 것이 답이고, 넘기신 것은 그 문제가 풀렸거나, 더 나빠졌거나, 다른 문제로 바뀌었을 때 잊는다. 그래서 다시 선 것은 풀리거나 또 넘기실 때까지 서 있다.
     보지 못했거나 볼 수 없는 건은 풀린 것이 아니다(카드가 over로 끝났다고 하면 풀린 것이다). 다만 고치신 뒤 세 번 이어서 보지 못했으면(고치시기 전에 못 본 횟수 a.row는 빼고 센다. PC를 재우셔서 횟수를 처음부터 다시 세면 뺄 것도 없다) 문제와 못 본 까닭을 다시 보이고, 넘기신 급한 것을 이레 넘게 보지 못했으면(볼 수 없던 동안도 못 본 것이다) 그동안 풀렸다 다시 생겼는지 알 수 없어 다시 부른다.
     몇 가지 문제 가운데 일부만 남았으면 넘김을 지키고, 적어 둔 정도와 종류를 남은 것으로 줄인다. 그래야 풀렸던 것이 다시 생기면 새 문제로 선다. had는 앞서 본 건들이다 */
  const forget = (card, acts, items, began, had, only) => (!card.calls ? restood(acts, items) : acts.flatMap(old => {
    const a = old.at > began + 5 * MIN ? {...old, at: began} : old; // PC 시계가 앞서 있을 때 하신 일이다. 그대로 두면 그날이 올 때까지 잊지 못한다
    if (only && !only.has(a.key)) return [a];
    const item = items.find(i => i.key === a.key), row = item?.stop ? item.row ?? item.times : 0;
    if (a.state !== 'skip') return a.at > began ? [a] : !row || row - (row >= a.row ? a.row : 0) >= 3 ? [] : [row < a.row ? {...a, row: 0} : a];
    if (!item || other(card, a, item.src) || ended(card, item)) return [];
    const call = callOf(card, item), last = had.get(a.key);
    if (call === 2 && began - weekFrom(last?.known ?? last?.seen ?? began, a.at, began) > WEEK_MS) return [];
    if (blind(card, item) || (item.stop && !yours(item.stop) && (!call || troubled(card, item)))) return [a];
    const kind = kindOf(card, item);
    if (!call || call > a.call || !inside(kind, a.kind)) return [];
    return [call < a.call || kind !== a.kind ? {...a, call, kind} : a];
  }));
  /* 한 일의 기록에서 묵은 것을 덜어 낸다. 앱의 소식으로 가볍게 돈 회차(light)는 목록을 다 보지 않았을 수 있어 하지 않는다. 하는 중인 것과 이번에 목록에서 본 건(here)은 아무리 오래됐어도 버리지 않는다. 버리면 이미 답한 손님께 또 보내시라고 한다 */
  function keepActs(acts, here) {
    const must = a => a.state === 'doing' || here.has(a.key), old = now() - KEEP_MS;
    return [...acts.filter(a => !must(a) && a.at > old).slice(-KEEP_ACTS), ...acts.filter(must)];
  }
  /* 어느 건을 장부에 넣었는지의 기록에 하나를 보탠다. 넣은 기능마다 따로 세고, 그 기능의 목록에 아직 있는 건(near)은 아무리 오래됐어도 버리지 않는다. 같은 영수증이 두 번 적히지 않는다 */
  function keepTook(took, one, near) {
    const gone = new Set(took.filter(x => x.from === one.from && !near.has(x.key)).slice(0, -KEEP_TOOK));
    return [...took.filter(x => !gone.has(x)), one];
  }
  /* 적기와 되돌리기는 화면이 본 판에만 한다. 옛 화면에서 누른 것은 하지 않고, 같은 화면에서 똑같은 것을 또 누른 것은 이미 한 일로 답한다. 그래서 같은 입금이 두 번 적히지 않는다 */
  function repeated(std, seen, sum) {
    if (seen === std.n) return false;
    if (std.last && std.last.seen === seen && std.last.sum === sum) return true;
    throw why('CHANGED');
  }

  /* ── 다섯 얼굴 ── */
  /* 건을 보이는 말. 카드의 says가 제목 하나, 한 줄, 이름과 값의 표를 준다. null이면 보일 것이 없는 건(방금 지우신 주소)이라 바로 내려간다. 잘못 적힌 카드라도 화면은 서고, 기능 이름으로 보이며 기록에 남는다 */
  function sayItem(card, kept, i) {
    if (!card.says) return null;
    try {
      const s = card.says(i.value, {key: i.key, data: kept.data, now: now(), name: i.name ?? null, env});
      if (s === null) return null;
      if (!plain(s) || !text(s.title) || !(none(s.line) || typeof s.line === 'string') || (s.rows ?? []).some(r => !Array.isArray(r) || r.length !== 2 || !r.every(x => typeof x === 'string'))) throw code('BAD_SAY', '보이는 말의 꼴이 아님');
      return {title: s.title, line: s.line ?? null, rows: s.rows ?? []};
    } catch (error) { const w = toWhy(error); log({id: card.id, step: '보기', ok: false, why: 'OURS', raw: w.raw ?? 'BAD_SAY', ...(w.at ? {file: w.at} : {})}); return {title: i.name ?? card.name, line: null, rows: []}; }
  }
  /* 저절로 도는 때가 적힌 기능인가. 누르실 때만 도는 기능과 적기만 하는 기능은 아니다 */
  const timed = card => !!card.prepare && allWhen(card).length > 0;
  /* 저절로 다시 하는가. 쉬게 하신 동안에는 아무것도 저절로 하지 않는다. 그때는 「저절로 다시 합니다」가 아니라 「다시 눌러 주세요」다. 쉬는 중에도 볼 때(켤 때, 몇 분마다)를 when.off에 적어 둔 카드만 하던 대로 하고, 소식만 적어 둔 카드는 소식만 따라간다 */
  const alone = (card, lv) => timed(card) && (lv !== 0 || whenOf(card, 0).some(w => w !== 'change' && !partsOf(w).event));
  /* 쉬게 하신 동안에 보이는 멈춤. 다시 할 때(until)는 기억해 두었다가 쉬기를 그만두시면 그때 한다 */
  const resting = (stop, rest) => (rest && stop.until !== null ? {...stop, tap: true, redo: true, until: null} : stop);
  /* 지금 화면에 보일 멈춤. 쉬게 하신 뒤에는 저절로 돌다 멈춘 것은 보이지 않고, 손수 누르셨다 막힌 것만 보인다 */
  const shown = (card, lv, stop) => { const rest = !alone(card, lv); return stop && (!rest || stop.hand || stop.until === null) ? resting(stop, rest) : null; };
  /* 급한 건을 다시 볼 사이. 적어 두지 않은 카드면 끝이 없다 */
  const badOf = whens => Math.min(...whens.map(w => partsOf(w).bad ?? Infinity)) * MIN;
  /* 저절로 다시 볼 첫 때. 못 본 건(넘기신 것도)과 급한 건은 정한 때보다 먼저 다시 본다. 이미 지났으면 곧 본다 */
  function nextLook(card, std, lv, own, t) {
    const whens = whenOf(card, lv, own), all = [nextOf(whens, std.ran, t)];
    if (alone(card, lv)) for (const i of std.made?.items ?? []) if (!skipped(card, std, i) || (card.calls && i.stop)) all.push(i.stop ? Math.max(t, i.tried + restOf(i.stop, i.times)) : card.calls && callOf(card, i) === 2 ? Math.max(t, (i.seen ?? 0) + badOf(whens)) : null);
    const near = Math.min(...all.map(x => x ?? Infinity)); return near === Infinity ? null : near;
  }
  function itemFace(card, kept, i, k, self) {
    const about = {key: i.key, data: kept.data}, act = actOf(card, kept.std, i), call = callOf(card, i), seen = !i.stop || troubled(card, i); // seen: 보여 드릴 것이 있다. 괜찮던 것을 이번에 보지 못했으면 보여 드릴 것은 못 본 까닭뿐이다
    const state = act?.state === 'done' ? 'done' : act?.state === 'skip' && call ? 'skip' : blind(card, i) ? 'blind' : !seen ? 'stopped' : going.has(k + i.mark) ? 'doing' : act?.state === 'doing' && !card.once ? 'unsure' : call ? 'ready' : 'fine';
    return {key: i.key, mark: i.mark, state, call, needs: call > 0 && !['done', 'skip', 'fine', 'blind'].includes(state), say: sayItem(card, kept, state === 'stopped' && call ? {...i, value: null} : i), value: i.value, at: i.seen ?? null, yours: i.by === 'you',
      note: i.warn ? `${i.by === 'you' ? '고치신' : '준비한'} 뒤에 바탕이 된 내용이 바뀌었습니다. 한 번 더 봐 주세요.` : null,
      why: i.stop && !['done', 'skip'].includes(state) ? sayOf({key: i.stop, words: {name: i.name ?? card.name, where: i.where ?? outOf(card, 'make') ?? '이 PC'}, tap: !self, redo: !self, until: yours(i.stop) || !self ? null : i.tried + restOf(i.stop, i.times)}) : null,
      button: state === 'ready' && !kept.shut && card.button && (card.button.when?.(i.value, env, about) ?? true) ? (typeof card.button.say === 'function' ? card.button.say(i.value, env, about) : card.button.say) : null, // 건마다 단추의 말이 다르면 함수로 적는다(「방화벽 열기」, 「업데이트 열기」)
      undo: state === 'skip' || (state === 'done' && (typeof card.undo === 'function' || act.back !== undefined))};
  }
  /* lv와 own은 지금 강도와 시각. mine이 거짓이면 사장님의 자료를 싣지 않는다(여럿을 한꺼번에 볼 때). open은 방금 누르셔서 열어 드린 것이다. 화면이 열 자리({to, at})이거나, 솔리오 밖을 이미 열었으면 {to: null} */
  function paint(card, held, kept, {stop = null, lv = null, own, mine = true, open = null} = {}) {
    const std = kept?.std, made = std?.made ?? null, k = held && keyOf(held, card.id), run = held ? running.get(k) ?? null : null, t = now();
    const self = alone(card, lv) && !(stop && !stop.tap && !stop.until && WHY[stop.key].again === null); // 기능 전체가 저절로 풀리지 않는 까닭(공간 없음)으로 멈췄으면 건마다도 「잠시 뒤 저절로 다시 합니다」라고 하지 않는다
    const items = !held || !made ? [] : made.items.filter(i => !(i.until <= t)).map(i => itemFace(card, kept, i, k, self)).filter(i => i.say || !card.says), count = f => items.filter(f).length;
    if (!stop && items.some(i => i.state === 'unsure')) stop = {key: 'UNSURE', words: {where: outOf(card, 'press')}};
    const bare = !!card.calls && !!made && !items.length && made.n !== std.n; // 보던 것을 모두 지우신 직후다. 새로 보기 전까지는 「괜찮습니다」가 아니라 아직 본 것이 없다
    const short = bare && !card.uses?.length ? card.reads.find(r => r.must && !hasRead(r, kept.data, {})) : null;
    const need = run ? null : short ? needOf({...short, do: short.do ?? short.say + ' 적기'}) : made?.need && made.n === std.n ? made.need : null; // 주소를 적으시면 「적기 전」은 바로 내려가고, 모두 지우시면 바로 선다
    const state = stop ? 'stopped' : run ? 'working' : need || !made || bare || (made.at === null && !items.length) ? 'first' : items.some(i => i.needs) ? 'ready' : 'done';
    const note = [...(std?.news ?? []).filter(x => t - x.at < WEEK_MS).map(x => x.say), ...(kept?.setAside ? [`읽지 못한 ${kept.setAside}건은 건드리지 않고 두었습니다.`] : [])].join(' ') || null;
    return {id: card.id, name: card.name, bot: card.bot, place: card.place, ok: !stop, state, why: stop && sayOf(stop), note, need, door: card.door ?? null, reads: (card.reads ?? []).filter(r => r.at || r.nice).map(({say, must, at = [], nice = []}) => ({say, must: !!must, at, nice})), progress: run?.of ? {done: run.done, of: run.of} : null, start: !run && card.start ? card.start : null,
      mine: kept && mine ? (card.show ? card.show(kept.data) : kept.data) : null, rev: std?.n ?? null, back: std?.past?.length ? {name: std.past.at(-1).name, at: std.past.at(-1).at} : null, items,
      left: count(i => i.needs), missed: count(i => i.state === 'stopped' && !i.needs), passed: count(i => i.state === 'skip'), blind: count(i => i.state === 'blind'),
      at: bare ? null : made?.at ?? null, day: bare ? null : made?.day ?? null, next: stop ? stop.until ?? null : lv === null || !std ? null : nextLook(card, std, lv, own, t), rest: timed(card) && !alone(card, lv), open};
  }
  /* 얼굴을 짓다 난 잘못(calls, kind, button, show)도 그 카드의 멈춤이다. 나머지 카드의 얼굴은 선다 */
  function face(card, held, kept, more) {
    try { return paint(card, held, kept, more); }
    catch (error) { const w = toWhy(error); log({id: card.id, step: '보기', ok: false, why: 'OURS', raw: w.raw, ...(w.at ? {file: w.at} : {})}); return paint(card, held, null, {...more, stop: {key: 'OURS'}}); }
  }
  const nowhere = (id, key) => ({id: String(id).slice(0, 64), name: null, bot: null, place: null, ok: false, state: 'stopped', why: sayOf({key}), note: null, need: null, door: null, reads: [], progress: null, start: null, mine: null, rev: null, back: null, items: [], left: 0, missed: 0, passed: 0, blind: 0, at: null, day: null, next: null, rest: false, open: null});

  /* ── 여섯 문이 모두 지나는 한 문. 로그인을 보고, 던져진 것을 까닭 하나로 바꾸고, 기록 한 줄을 남긴다 ── */
  async function enter(id, first, work, held = login(), mine = true) {
    const e = table.get(id), t0 = now();
    if (!e) { log({id: String(id).slice(0, 64), step: first, ok: false, why: 'OURS', raw: 'NO_CARD'}); return nowhere(id, 'OURS'); }
    const {card} = e;
    let step = first, kept = null, quiet = first === '보기';
    const t = {held, key: held && keyOf(held, id), lv: null, own: OWN, step: s => { step = s; }, keep: k => (kept = k), last: () => kept, hush: () => { quiet = true; },
      guard() { if (closing || !live(held)) throw why(lost(held)); },
      inLine: fn => line(held.id + ':' + id, async () => { // 읽은 뒤 파일이 바뀌었으면(백업을 되살리심) 새로 읽어 한 번 더 한다
        for (let n = 0; ; n++) { t.guard(); try { return await fn(); } catch (error) { if (error.code !== 'MOVED') throw error; if (n) throw why('CHANGED', {}, error); } }
      }),
      face: (k, more) => face(card, held, k, {lv: t.lv, own: t.own, mine, ...more})};
    // odd: 카드가 적어 두지 않은 까닭으로 멈춤. 우리가 가장 먼저 볼 줄이다
    const say = (ok, w) => log({id, step, ok, why: w?.key ?? null, ...(w?.raw ? {raw: w.raw} : {}), ...(w?.at ? {file: w.at} : {}), ...(w?.key && !EVERY.includes(w.key) && !card.stops.includes(w.key) ? {odd: true} : {}), ms: now() - t0});
    try {
      if (!held) throw why('SIGN_IN');
      t.guard();
      if (!(await openTo())(card)) return nowhere(id, 'GONE');
      try { if (card.prepare) [t.lv, t.own] = [await level(card.bot, held), await clock(card.bot, held)]; } // 적기만 하는 카드에는 때가 없다
      catch (error) { await t.inLine(async () => { kept = await load(e, held); }).catch(x => { kept = x.own?.[id] ?? null; }); throw error; } // 봇이 일하는 때를 읽지 못한 것이지 이 기능의 자료를 잃은 것이 아니다. 앞서 본 것을 그 까닭과 함께 보인다
      const out = await work(e, t);
      t.guard();
      if (!quiet) { say(true, null); changed(id); }
      return out;
    } catch (error) {
      const here = live(held) && !closing;
      let w = toWhy(error); kept ??= error?.own?.[id] ?? null; // 이 기능을 함께 읽던 다른 기능에도 같은 오류가 가므로 제 이름의 것만 본다
      if (w.key === null && here) { say(true, {raw: w.raw}); return Object.assign(t.face(kept), {cut: true}); } // 손님이 그만둔 것은 멈춤이 아니다. 하지도 않았으므로(cut) 화면은 했다고 말하지 않는다
      if (held && !here) { w = {...w, key: lost(held), until: null}; kept = null; }
      say(false, w); if (!quiet) changed(id);
      if (first === '보기' && here && WHY[w.key].again) { w.until ??= now() + WHY[w.key].again * MIN; unread.set(t.key, {at: now(), until: w.until}); }
      const tap = !['보기', '읽기'].includes(first), words = {name: card.name, where: outOf(card, ['하기', '되돌리기'].includes(first) ? 'press' : 'make') ?? '이 PC', ...w.words}; // 누르신 일은 저절로 다시 하지 않는다
      const f = here || !held ? t.face(kept, {stop: {key: w.key, words, tap, until: tap ? null : w.until}}) : face(card, null, null, {stop: {key: w.key, words, tap}});
      Object.defineProperties(f, {words: {value: words}, until: {value: w.until}}); // 화면으로는 나가지 않는다
      return f;
    }
  }
  /* 정한 시간 동안 아무 나아감이 없으면 멈춘다. hold.kick은 나아갔다고 알리기, hold.stop은 밖에서 그만두게 하기 */
  async function within(ms, fn, hold = {}) {
    const c = new AbortController(); let timer, no, over = false;
    const late = new Promise((_, r) => { no = r; });
    hold.halted = false;
    hold.stop = error => { if (!over) { hold.halted = true; no(error); c.abort(); } };
    hold.kick = () => { if (over) return; clearTimeout(timer); timer = setTimeout(() => hold.stop(why('SLOW')), ms); };
    hold.kick();
    try { return await Promise.race([Promise.resolve().then(() => fn(c.signal)), late]); }
    finally { over = true; clearTimeout(timer); }
  }
  async function allowed(card, held, at) {
    const no = await allow({card: card.id, bot: card.bot, plan: card.plan ?? 1, at, held});
    if (no) throw Object.assign(why(no.key), {until: no.until ?? null});
  }

  /* 1 보기. 읽기만 한다. 멈춘 일이 있으면 앞서 잘된 것과 까닭을 함께 보인다. 이름의 배열이나 '*'(모두)이면 {ok, faces}로 주고, 이때는 사장님의 자료와 숨은 카드를 뺀다 */
  function look(ids) {
    if (ids !== '*' && !Array.isArray(ids)) return lookOne(ids, true);
    return (async () => {
      const held = login();
      if (!held) return {ok: true, faces: []};
      const open = await openTo(), list = ids === '*' ? [...table.keys()] : ids;
      const faces = await Promise.all(list.filter(id => table.has(id) && table.get(id).card.place !== 'hidden' && open(table.get(id).card)).map(id => lookOne(id, false)));
      return {ok: true, faces: live(held) ? faces : []}; // 보는 사이 계정이 바뀌었으면 앞 회원의 것을 섞어 주지 않는다. 바뀌었다는 알림이 따로 가서 화면이 새로 읽는다
    })();
  }
  const lookOne = (id, mine) => enter(id, '보기', async (e, t) => {
    const kept = t.keep(await t.inLine(() => load(e, t.held)));
    return t.face(kept, {stop: running.has(t.key) ? null : shown(e.card, t.lv, stops.get(t.key))});
  }, login(), mine);

  /* ── 2 준비하기 ── */
  /* 앞에서 못 본 것이 이번과 이어지나. 어제 못 본 것과 오늘 못 본 것을 「이어서 두 번」으로 세지 않는다. 쉬는 시간이 그보다 길어진 건은 이어서 센다 */
  const lately = (i, t) => !!i?.stop && t - i.tried < Math.max(TIMES_MS, restOf(i.stop, i.times) + HOUR);
  /* 못 본 건을 다시 볼 때가 됐나. 켜거나 깨어난 때에는 한도가 아니면 10분만 지났어도 본다 */
  const rested = (i, t, cause) => ago(i.tried, t) >= Math.min(restOf(i.stop, i.times), cause === 'open' && i.stop !== 'LIMIT' ? OPEN_GAP : Infinity);
  /* 이번에 보지 못한 건. 앞서 본 것이 있으면 그것과 그때(seen)를 그대로 두고, 왜 못 보았는지만 붙인다. 이름은 같아도 다른 것이 되었으면 물려받지 않는다 */
  function unseen(card, key, src, stop, was, hand, more = {}) {
    const old = other(card, was, src) ? null : was, t = now(), near = lately(old, t); let value = old?.value ?? null;
    try { if (!none(value)) judged(card, old); } catch { value = null; } // 옛 판이 남긴 값을 지금 카드가 읽지 못한다
    // times 쉬는 시간의 계단, row 까닭을 가리지 않고 이어서 몇 번 못 보았나, streak 그 가운데 같은 까닭으로 몇 번인가. 뒤의 둘은 카드가 판단에 쓴다
    return itemOf(card, key, value, src, {stop, times: climb(near ? old.times : 0, steps(stop), hand, near && rested(old, t)), row: near ? (old.row ?? old.times) + 1 : 1, streak: near && old.stop === stop ? (old.streak ?? old.times) + 1 : 1, tried: t,
      ...(none(value) ? {} : {...(old.seen ? {seen: old.seen} : {}), ...(old.known ? {known: old.known} : {})}), ...['name', 'where'].reduce((o, k) => (text(more[k] ?? old?.[k]) ? {...o, [k]: more[k] ?? old[k]} : o), {})});
  }
  /* 준비한 것을 건의 목록으로. 준비하는 카드에서 정한 꼴이 아닌 건은 그 건만 빼고 기록에 남긴다(모두 꼴이 아니면 멈춘다).
     점검하는 카드에서는 꼴이 틀린 건도 「보지 못한 것」이다. 빼면 풀린 것이 되어 버린다. 이름조차 없으면 무엇을 못 보았는지 모르므로 그 회차를 멈춘다 */
  function sort(card, value, {kept, sees, made, only, began, had, hand}) {
    const watch = !!card.calls, list = card.many ? value : value === null ? [] : [{key: card.key && !value?.missed ? card.key(value) : 'one', ...(watch && value?.missed ? value : {value})}], items = [], keys = new Set(); let bad = 0;
    if (!Array.isArray(list)) throw code('BAD_RESULT', '목록이 아님');
    // 달라고 하지 않은 건(보는 김에 함께 본 것)은 제대로 보았을 때만 받는다
    const miss = (i, stop, raw, file) => { if (!only || only.has(i.key)) items.push(unseen(card, i.key, srcOf(card, i.key, kept, sees), stop, had.get(i.key), hand, i)); log({id: card.id, step: '준비', ok: false, why: stop, raw, ...(file ? {file} : {}), part: 1}); };
    for (const i of list) {
      if (!plain(i) || !text(i.key) || i.key.length > 200) { if (watch) throw code('BAD_RESULT', '이름 없는 건'); bad++; continue; }
      if (keys.has(i.key)) { bad++; continue; }
      keys.add(i.key);
      if (made.has(i)) { items.push(i); continue; }
      if (watch && i.missed !== undefined) { miss(i, Object.hasOwn(WHY, i.missed) ? i.missed : 'OURS', text(i.raw) ? i.raw : 'MISSED'); continue; }
      if (card.good(i.value) !== true) {
        if (watch) miss(i, 'OURS', 'BAD_RESULT');
        else { bad++; keys.delete(i.key); if (!items.some(x => x.key === i.key)) items.push({key: i.key, src: srcOf(card, i.key, kept, sees), lost: true}); } // lost: 사장님이 손수 고쳐 두신 건이면 그 글을 지킨다(settleOn)
        continue;
      }
      const item = itemOf(card, i.key, i.value, srcOf(card, i.key, kept, sees), watch ? {seen: began} : {});
      try { items.push(watch ? judged(card, item) : item); } catch (error) { const w = toWhy(error); miss(i, 'OURS', w.raw, w.at); }
    }
    const out = items.filter(i => !i.lost || !keys.has(i.key)); // 같은 이름으로 제대로 된 것이 또 왔으면 그것이다
    if (bad) { if (out.every(i => i.lost)) throw code('BAD_RESULT', '정한 꼴이 아님'); log({id: card.id, step: '준비', ok: false, why: 'OURS', raw: 'BAD_RESULT', part: bad}); }
    return out;
  }
  /* 여러 건을 하나씩 짓는다(카드가 ctx.each로 부른다). 바탕이 같은 건은 다시 짓지 않고, 한 건이 될 때마다 남긴다. 그래서 도중에 꺼져도 지은 것은 남고 AI를 두 번 부르지 않는다.
     한 건만 잘못되면 그 건에만 까닭을 붙여 보이고 나머지를 잇는다. 준비하는 카드에서 된 것 없이 처음 잘못된 건이 나오면 모두의 장애일 수 있어 기능 전체를 멈춘다. 그렇게 멈췄다가 다시 해 보아도 그 하나만 안 되면 그 한 건의 일이다 */
  const eachOf = (e, t, run, {kept, sees, made, only, began, near}) => async (entries, nameOf, make) => {
    const {card} = e, watch = !!card.calls, before = new Map((kept.std.made?.items ?? []).map(i => [i.key, i])), out = new Array(entries.length).fill(null), sorry = [];
    let done = 0, row = 0;
    const saveOne = item => t.inLine(async () => {
      if (run.halted) return;
      const cur = await load(e, t.held), was = cur.std.made ?? {at: null, day: null, n: -1, rev: null, items: []}, old = was.items.find(i => i.key === item.key);
      if (old?.by === 'you') return;
      t.keep(await put(e, t.held, cur.data, {...cur.std, acts: restood(cur.std.acts, [item]), made: {...was, items: old ? was.items.map(i => (i === old ? item : i)) : [...was.items, item]}}, false));
    });
    run.done = 0; run.of = entries.length;
    for (const [n, entry] of entries.entries()) {
      if (run.halted) throw code('CANCELLED', '이미 그만둔 일'); // 화면은 벌써 앞으로 갔다. 뒤에서 AI를 더 부르지 않는다
      const key = String(nameOf(entry)), src = srcOf(card, key, kept, sees), was = before.get(key), act = actOf(card, kept.std, was ? {...was, src} : {key, src, value: null, stop: null});
      near.add(key);
      if (only && !only.has(key)) continue;
      if (once(card) && act?.state === 'done') out[n] = card.into && was ? was : null; // 이미 한 건은 다시 짓지 않는다. 장부에 넣은 건은 되돌리실 수 있게 목록에 둔다
      else if (act?.state === 'skip' && !watch && (!was || was.src === src)) out[n] = was ?? null; // 치우신 건은 다시 짓지 않되, 되돌리실 수 있게 목록에 둔다
      else if (was?.by === 'you') out[n] = was.src === src ? was : itemOf(card, key, was.value, src, {by: 'you', warn: true}); // 손수 고치신 글은 덮지 않는다
      else if (was?.src === src && !was.stop && !watch) out[n] = was; // 점검은 바탕이 그대로여도 볼 때마다 새로 본다
      else if (was?.src === src && was.stop && !only && run.ask.cause !== 'hand' && !rested(was, now(), run.ask.cause)) { out[n] = was; run.passed = true; } // 누르셨거나 그 건을 볼 차례면 쉬는 시간을 보지 않는다
      else {
        try {
          const value = await make(entry);
          if (card.good(value) !== true) throw code('BAD_RESULT', '정한 꼴이 아님');
          out[n] = itemOf(card, key, value, src, watch ? {seen: began} : {}); if (watch) judged(card, out[n]); else await saveOne(out[n]); done++; row = 0;
        } catch (error) {
          t.guard();
          const w = toWhy(error); out[n] = null;
          if (w.key === null || !ALONE.includes(w.key) || error?.whole) throw error;
          const last = was?.src === src && was.stop ? was : null; // 앞에서도 되지 않던 건이다
          sorry.push({n, key, src, w, error, fresh: !last, times: climb(last?.times ?? 0, steps(w.key), byHand(run.ask.cause), !!last && rested(last, now()))});
          if (!last && ++row >= 2 && !done && !watch) throw error;
        }
      }
      if (out[n]) made.add(out[n]);
      run.done = n + 1; run.kick();
    }
    const first = sorry.find(s => s.fresh);
    if (first && !done && !watch && !stops.has(t.key)) throw first.error;
    for (const s of sorry) {
      out[s.n] = watch ? unseen(card, s.key, s.src, s.w.key, before.get(s.key), byHand(run.ask.cause), s.w.words) : itemOf(card, s.key, null, s.src, {stop: s.w.key, times: s.times, tried: now()}); made.add(out[s.n]);
      log({id: card.id, step: '준비', ok: false, why: s.w.key, raw: s.w.raw ?? null, ...(s.w.at ? {file: s.w.at} : {}), part: 1});
    }
    return out.filter(Boolean);
  };
  const needOf = r => ({say: r.say, do: r.do ?? null, word: r.word ?? r.say + ' 적기 전', door: r.door ?? null});
  /* 한 회차. 읽고, 준비하고, 남긴다. 하는 사이 사장님이 고치신 것이 있으면 새 자료로 다시 한다 */
  async function prepare(e, t, run) {
    const {card} = e, out = outOf(card, 'make'), watch = !!card.calls;
    if (!run.early) await Promise.race([settle(e, t), new Promise(r => { run.wake = r; })]); // 보낸 편지함이 답하지 않는 동안에도 그만두심은 바로 받는다. 묻던 것은 뒤에서 이어져 답이 오면 적힌다
    if (run.ask.cause === 'again' && !run.ask.only && !alone(card, t.lv)) return t.inLine(async () => { const cur = await load(e, t.held); return keep.hush(e, t.held, {data: cur.data, std: {...cur.std, ran: now()}}); }); // 쉬게 하신 동안에는 나갔는지만 묻고 새로 짓지 않는다
    for (let round = 0; ; round++) {
      t.step('읽기');
      const kept = t.keep(await t.inLine(() => load(e, t.held))), was = kept.std.made; run.n = kept.std.n; // 함께 읽는 것을 읽지 못해 멈춰도 무엇까지 보았는지는 남긴다
      const sees = await seesOf(card, t.held); run.rev = sees.rev;
      const only = watch && run.ask.only && was && was.at !== null ? new Set(run.ask.only) : null; // 앞서 본 것이 없으면 모두 본다
      const began = now(), day = dayOf(began), had = new Map((was?.items ?? []).map(i => [i.key, i])), made = new WeakSet(), near = new Set(), base = {kept, sees, made, only, began, had, near}; // near 이번에 목록에서 본 이름들. 이미 보낸 건은 화면에 세우지 않지만 여기에는 든다
      const short = card.reads.find(r => r.must && !hasRead(r, kept.data, sees.value));
      if (short && !watch) throw why('NEED', {need: short.say, do: short.do, door: short.door});
      let items = [], need = short ? needOf({...short, do: short.do ?? short.say + ' 적기'}) : null; // 점검할 것이 아직 없는 것은 멈춤이 아니라 「시작 전」이다
      if (!short) {
        await allowed(card, t.held, 'make');
        t.step('준비');
        const still = (key, i) => { try { return !other(card, i, srcOf(card, key, kept, sees)); } catch { return false; } }; // 지우신 건이면 바탕을 묻다가 던질 수 있다
        const old = new Map([...had].filter(([key, i]) => !watch || still(key, i)).map(([key, i]) => { const near = lately(i, began); return [key, {value: i.value, seen: i.seen ?? null, stop: i.stop ?? null, times: near ? i.streak ?? i.times : 0, row: near ? i.row ?? i.times : 0}]; }));
        const ctx = {now: began, day, sees: sees.value, level: t.lv, env, only: only && [...only], old, online: () => online(true), each: eachOf(e, t, run, base),
          progress(done, of) { run.done = done; run.of = of; run.kick(); changed(card.id); }};
        const makeIt = signal => card.prepare({...ctx, signal, get cause() { if (run.ask.cause !== 'hand') run.passed = true; run.light = isEvent(run.ask.cause); return run.ask.cause; }}, structuredClone(kept.data)); // 왜 불렸는지에 따라 달리 보는 카드인지는 카드가 그것을 읽는지로 안다(covers). 읽지 않는 카드는 앱의 소식에도 모두 새로 본다
        let value;
        try {
          if (out && !(await online(stops.get(t.key)?.key === 'OFFLINE'))) throw why('OFFLINE'); // 끊겨서 멈췄던 카드는 정말 이어졌는지부터 본다
          if (run.early) throw run.early;
          value = await within(card.limitMs ?? 60000, makeIt, run);
        } catch (error) {
          t.guard();
          if (toWhy(error).key === null) { run.dropped = true; return t.inLine(async () => { // 그만두신 일은 다음 차례에 한다. 한 건만 보던 것이나 앱의 소식이었거나 이미 멈춰 있던 기능이면 모두 보기로 한 때(ran)는 그대로다. 멈춘 까닭은 메모리에만 있어, 그대로 두지 않으면 앱을 껐다 켜신 뒤 못 한 것을 잊는다. 앞의 것이 이미 옛것이었으면(cut) 이것을 읽는 기능이 새것으로 알지 않게 적어 둔다
            const cur = await load(e, t.held), old = cur.std.made, cut = !old || !!old.cut || old.n !== cur.std.n || old.rev !== sees.rev;
            return put(e, t.held, cur.data, {...cur.std, ran: only || isEvent(run.ask.cause) || stops.has(t.key) ? cur.std.ran : began, made: {at: null, day: null, items: [], ...old, need: undefined, n: cur.std.n, rev: sees.rev, ...(cut ? {cut} : {})}}, false);
          }); }
          if (out && error?.why !== 'OFFLINE' && !(await online(true))) throw why('OFFLINE', {}, error);
          throw error;
        }
        t.guard();
        if (watch && plain(value) && plain(value.need)) { if (!text(value.need.say) || !text(value.need.word)) throw code('BAD_RESULT', '시작 전의 말이 없음'); need = needOf(value.need); }
        else items = sort(card, value, {...base, hand: byHand(run.ask.cause)});
        // 바깥을 본 점검에서 괜찮던 것이 그대로 괜찮은 것 말고 하나라도 있으면, 사이트 탓을 하거나 「이제 괜찮다」고 하기 전에 이 PC의 인터넷이 정말 되는지 본다. 카페 와이파이의 로그인 화면도 여기서 걸린다
        const calm = i => { const h = had.get(i.key); try { return !i.stop && !callOf(card, i) && !!h && !h.stop && !other(card, h, i.src) && judge(card, h) === judge(card, i); } catch { return false; } };
        if (watch && out && !items.every(calm) && !(await online(true))) throw why('OFFLINE');
      }
      t.step('남기기');
      const rev = card.uses?.length ? (await seesOf(card, t.held)).rev : null;
      const done = await t.inLine(async () => {
        const cur = await load(e, t.held);
        if ((cur.std.n !== kept.std.n || rev !== sees.rev) && round < 2) return null; // 하는 사이 바뀌었다. 세 번째에는 그대로 두고 다음 차례에 맡긴다(바뀐 건은 어차피 눌리지 않는다)
        return settleOn(e, t, cur, {items, need, only, began, day, n: kept.std.n, rev: sees.rev, light: run.light, near});
      });
      if (done) return done;
    }
  }
  /* 본 것을 남긴다. only로 돈 회차는 그 건과 함께 본 건만 제자리에서 바꾸고, 처음 보는 건은 뒤에 잇는다. 달라고 한 건을 돌려주지 않았으면 풀린 것이다.
     점검할 것이 아예 없어졌으면(need) 한 건만 보던 회차라도 모두에 대한 답이다. 사건으로 가볍게 돈 회차(light)는 이미 읽어 둔 것만 보았을 수 있다. 달라진 건만 이번에 본 것이고, 그대로인 건은 앞서 본 때와 다시 볼 때를 지킨다. 정해 둔 때와 모두 본 때도 미루지 않고, 새로 적으신 것까지 보았다고도 하지 않는다 */
  function settleOn(e, t, cur, {items, need, only, began, day, n, rev, light, near}) {
    const {card} = e, was = cur.std.made, had = new Map((was?.items ?? []).map(i => [i.key, i]));
    // 볼 수 없게 된 건에는 그 문제를 정말로 마지막으로 본 때(known)를 함께 남긴다
    const sure = (i, h) => (card.calls && h && !other(card, h, i.src) && veiled(card, i) ? {...i, known: h.known ?? h.seen ?? began} : i);
    let list = items.flatMap(i => { const y = had.get(i.key); return y?.by === 'you' ? [y.src === i.src ? y : itemOf(card, y.key, y.value, i.src, {by: 'you', warn: true})] : i.lost ? [] : [sure(i, y)]; }).filter(i => card.goes !== 'send' || actOf(card, cur.std, i)?.state !== 'done');
    const part = only && !need ? new Set([...only, ...list.map(i => i.key)]) : null;
    if (light) list = list.map(i => { const h = had.get(i.key); return h && h.mark === i.mark && h.src === i.src && (h.stop ?? null) === (i.stop ?? null) ? {...i, ...Object.fromEntries(['seen', 'known', 'tried', 'times', 'row', 'streak'].filter(k => k in h).map(k => [k, h[k]]))} : i; });
    if (part) list = [...was.items.flatMap(i => (part.has(i.key) ? list.filter(x => x.key === i.key) : [i])), ...list.filter(i => !had.has(i.key))];
    const stay = light && !!was?.at, next = part ? {...was, items: list} : {at: need ? null : stay ? was.at : began, day: need ? null : stay ? was.day : day, n: stay ? was.n : n, rev: stay ? was.rev : rev, items: list, ...(need ? {need} : {})}, ran = part || light ? cur.std.ran : began, acts = forget(card, cur.std.acts, list, began, had, part);
    watched(t.key, card, list);
    // 바뀐 것이 없으면 파일에 쓰지 않고 기억만 한다. 파일의 때가 한 시간 넘게 묵으면 쓴다. 한 건만 본 회차가 방금 적었어도 나머지의 때는 며칠 묵은 채일 수 있어, 파일에 든 것(file)과 하나씩 견준다
    const file = cur.file ?? cur.std, wrote = new Map((file.made?.items ?? []).map(i => [i.key, i.seen])), aged = [[ran, file.ran], [next.at, file.made?.at], ...list.map(i => [i.seen, wrote.get(i.key)])].some(([at, old]) => at != null && !(old <= at && at - old < HOUR));
    const same = was && !aged && !cur.setAside && was.n === next.n && was.rev === next.rev && !was.cut === !next.cut && (was.at === null) === (next.at === null) && JSON.stringify(was.need) === JSON.stringify(next.need)
      && was.items.length === list.length && list.every((i, x) => ['mark', 'src', 'stop', 'tried', 'name', 'where'].every(k => i[k] === was.items[x][k])) && acts.length === cur.std.acts.length && acts.every((a, x) => a === cur.std.acts[x]);
    if (same) return keep.hush(e, t.held, {data: cur.data, std: {...cur.std, made: next, ran}});
    const must = cur.std.at === null || acts.length !== cur.std.acts.length || acts.some((a, x) => a !== cur.std.acts[x]), found = !!card.calls && uneasy(card, list, need) !== uneasy(card, was?.items ?? [], was?.need);
    return put(e, t.held, cur.data, {...cur.std, made: next, ran, at: began, acts: light ? acts : keepActs(acts, new Set([...near, ...items.map(i => i.key), ...list.map(i => i.key)]))}, cur.setAside > 0 || ((must || found || (next.at === began && dayOf(file.made?.at ?? 0) !== day)) && 'found')); // 저절로 도는 준비는 우리가 모르는 짝(더 새 판이 적은 것)을 덮지 않는다. 달라진 것이 없어도 그날 처음 모두를 보았으면 짝에도 적는다. 본 때가 이레 넘게 묵은 짝으로 되살리면 넘기신 것을 잊는다
  }
  /* 괜찮지 않은 것(부르는 것, 볼 수 없는 것, 보지 못한 것, 시작 전이라는 말)들의 모습. 새로 생기거나, 풀리거나, 다른 문제나 까닭으로 바뀌면 달라지고, 그때는 짝에도 적는다. 그 뒤에 원본이 깨져도 찾은 문제를 잃지 않고 풀린 문제가 되살아나지 않는다 */
  const uneasy = (card, items, need) => hash([need ?? null, ...items.flatMap(i => { let call = null; try { call = judge(card, i); } catch { /* 옛 판이 남긴 값이다 */ } return call === 0 && !i.stop ? [] : [[i.key, i.mark, call, i.stop ?? null]]; })]);
  /* 열어 드린 건이 풀렸으면 더는 지켜보지 않는다 */
  function watched(k, card, items) {
    const list = opened.get(k);
    for (const key of list?.keys() ?? []) { const i = items.find(x => x.key === key); if (!i || (!i.stop && !callOf(card, i))) list.delete(key); }
  }

  /* 부탁 하나 {cause 왜, only 볼 건들이나 null(모두)}. 둘을 합치면 넓은 쪽이 되고, 누르신 것이 먼저다. 사건으로 도는 회차는 가볍게 보기도 하므로 다른 부탁과 만나면 다른 쪽이 된다 */
  const heavier = (a, b) => (a === 'hand' || b === 'hand' ? 'hand' : isEvent(b) && !isEvent(a) ? a : b);
  const merge = (a, b) => ({cause: heavier(a.cause, b.cause), only: a.only && b.only ? [...new Set([...a.only, ...b.only])] : null});
  /* 지금 도는 회차(run)가 새 부탁까지 답하나. 도는 사이 난 사건과 고치고 돌아오신 것은 지금 보는 것보다 나중 일이라 한 번 더 본다. 손수 누르셨는데 이 회차가 벌써 쉬는 건을 건너뛰었거나 저절로 도는 줄 알고 가볍게 보았으면(passed) 끝난 뒤 한 번 더 한다 */
  const covers = ({ask: now, passed}, ask) => !isEvent(ask.cause) && ask.cause !== 'back' && !isEvent(now.cause) && !(ask.cause === 'hand' && now.cause !== 'hand' && passed) && (!now.only || (!!ask.only && ask.only.every(k => now.only.includes(k))));
  /* 준비를 시작한다. 이미 하는 중이면 그 답을 함께 받거나, 끝난 뒤 한 번 이어서 한다. lane을 주면 줄을 선다. 사장님이 누르신 것은 줄을 서지 않는다 */
  function start(id, ask, lane = null, front = false) {
    const e = table.get(id), held = login(), k = held && keyOf(held, id), busy = k ? running.get(k) : null;
    if (!e) return enter(id, '읽기', async () => null);
    if (busy) {
      if (!busy.began) { // 아직 줄에 서 있으면 부탁을 합치고, 누르신 것이면 앞으로 나온다. 가벼운 소식으로 선 줄에서 무거운 일을 하지 않게, 일이 무거워졌으면 줄도 옮긴다
        busy.ask = merge(busy.ask, ask); const to = laneFor(e.card, busy.ask.cause);
        if (!lane) busy.go(); else if (front || to !== busy.lane) queue(busy, to, front);
        return busy.p;
      }
      if (covers(busy, ask)) { if (ask.cause === 'hand') busy.ask = {...busy.ask, cause: 'hand'}; return busy.p; } // 이제부터는 누르신 회차다
      busy.more = busy.more ? merge(busy.more, ask) : ask; busy.rush ||= !lane; // 누르신 일이 기다리는 것이면 이어서 돌 때도 줄을 서지 않는다
      return busy.next ??= busy.p.then(f => (live(held) && !closing && (!busy.quit || isEvent(busy.more.cause)) ? start(id, busy.more, busy.rush || busy.more.cause === 'hand' ? null : laneFor(e.card, busy.more.cause)) : f)); // 사장님이 그만두셨으면(quit) 이어서 하기로 한 것도 하지 않는다. 앱의 소식만은 놓치지 않는다
    }
    let go; const ready = new Promise(r => { go = r; });
    const run = {ask: k && stops.has(k) ? {...ask, only: null} : ask, began: false, passed: false, light: false, rush: false, done: 0, of: 0, early: null, wake: null, dropped: false, quit: false, more: null, next: null, kick() {}, stop(error) { run.early = error; run.go(); run.wake?.(); }, go() { if (!run.began) { run.began = true; go(); } }}; // 멈춰 있던 카드는 한 건이 아니라 모두 다시 본다
    run.p = ready.then(() => enter(id, '읽기', async (_, t) => ({kept: await prepare(e, t, run), lv: t.lv, own: t.own}), held)).then(out => {
      if (running.get(k) === run) running.delete(k);
      if (!k || !live(held)) return out;
      changed(id); // 화면이 「준비 중」에 머물지 않게 끝난 뒤에 한 번 더 알린다
      if (out.kept) { // 앱의 소식으로 가볍게 본 회차(light)는 알려 온 것만 보았을 수 있다. 때가 되면 저절로 다시 하기로 한 멈춤은 그대로 두고, 사장님이 풀어 주셔야 하는 멈춤은 풀린 것이다. 하시다 그만두신 회차(dropped)는 아무것도 풀지 못했다. 저절로 다시 할 때가 이미 지났으면 처음부터 다시 쉰다
        const left = stops.get(k), stay = left && (run.dropped || (run.light && left.until !== null)) ? left : null; if (!stay) stops.delete(k); else if (run.dropped && stay.until !== null && stay.until <= now()) Object.assign(stay, {at: now(), until: againAt(stay.key, stay.times)});
        cascade(id); return face(e.card, held, out.kept, {lv: out.lv, own: out.own, stop: shown(e.card, out.lv, stay)});
      }
      // 멈춤은 외워 두었다가 볼 때 함께 보이고, 정한 때에 저절로 다시 한다
      const key = out.why?.key;
      if (key && out.name && !['SWITCHED', 'SIGN_IN', 'UNSURE', 'CLOSING'].includes(key)) {
        const was = stops.get(k), {again} = WHY[key], self = timed(e.card), hand = byHand(run.ask.cause), times = climb(was?.times ?? 0, again === 5, hand, !!was && due(was, now())), told = out.until > now() ? out.until : null; // told 저쪽이 알려 준 때. PC 시계가 앞서 있어 이미 지난 때면 믿지 않는다
        const stop = {key, at: now(), words: out.words, tap: !self, redo: !self, times, n: run.n, rev: run.rev, hand, fixed: key === 'LIMIT' || !!told, until: !self ? null : told ?? againAt(key, times)}; // fixed: 저쪽이 정한 때라 켜거나 깨어났다고 앞당기지 않는다
        const wait = isEvent(run.ask.cause) && was?.until > now() ? was : null; if (wait?.until < stop.until) stop.until = wait.until; // 잇달아 오는 소식이 막힐 때마다 다시 할 때가 밀리지 않게 한다
        const next = wait?.fixed ? wait : stop, said = resting(next, out.rest); stops.set(k, next); Object.assign(out, {why: sayOf(said), next: said.until}); // 저쪽이 정한 때까지는 소식이 다른 까닭으로 막혀도 그대로 쉰다. 지금 드리는 답에도 저절로 다시 할 때를 싣는다
      }
      return out;
    });
    if (k) { running.set(k, run); changed(id); }
    if (lane) queue(run, lane, front); else run.go();
    return run.p;
  }
  /* 멈춘 기능 전체를 저절로 다시 할 때. 저절로 풀리지 않는 까닭이면 null */
  const againAt = (key, times) => { const {again} = WHY[key]; return again === null ? null : now() + (again === 5 ? restOf(key, times) : again * MIN); };
  const queue = (run, lane, front) => { run.lane = lane; void lane(async () => { if (run.lane !== lane) return; run.go(); await run.p; }, front); }; // 앞으로 다시 세워도 일은 한 번만 시작한다(go). 다른 줄로 옮겨 간 일은 앞의 줄에서 하지 않는다
  const laneFor = (card, cause) => (card.heavy && !isEvent(cause) ? lanes.heavy : outOf(card, 'make') ? lanes.out : lanes.here);
  /* 사장님이 누르신 준비. '*'이면 그 봇(없으면 모두)의 저절로 도는 점검을 줄 맨 앞에 세우고 바로 답한다. 결과는 끝나는 대로 알림으로 간다 */
  function turn(id, {bot = null} = {}) {
    if (id === '*') return tick('hand', {bot}).then(did => ({ok: true, did}));
    const e = table.get(id);
    return e && !e.card.prepare ? look(id) : start(id, {cause: 'hand', only: null});
  }

  /* ── 저절로 ── */
  /* 준비한 것이 바뀌면 그것을 읽는 기능이 이어서 돈다. 메일이 오면 답장이, 답장에 값을 적으면 견적이 따라온다 */
  function cascade(id) {
    const held = login();
    if (!held || closing) return;
    for (const [dep, e] of table) {
      if (e.card.into?.[0] === id) changed(dep); // 장부에서 되돌리시면 그 건이 다시 선다
      if (!e.card.uses?.includes(id)) continue;
      const p = follow(dep, e, held).catch(() => {}).finally(() => following.delete(p));
      following.add(p);
    }
  }
  /* 읽는 것이 지난번에 본 것과 다른가. 멈춰 있으면 멈출 때 본 것과 견준다. 그래야 바깥이 멈춘 동안 매분 다시 부르지 않는다. 함께 읽는 것을 읽지 못하면 한 번 돌아 그 까닭을 보이고, 이미 멈춰 있으면 다시 할 때를 기다린다 */
  async function moved(e, held, whens, std) {
    const stop = stops.get(keyOf(held, e.card.id)), last = stop ?? std.made, follows = whens.includes('change');
    if (!last) return follows;
    if (last.n !== undefined && last.n !== std.n) return true;
    if (!follows) return false;
    try { return last.rev !== (await seesOf(e.card, held)).rev; } catch { return !stop; }
  }
  async function follow(id, e, held) {
    if (!(await openTo())(e.card)) return;
    const whens = whenOf(e.card, await level(e.card.bot, held));
    if (whens.includes('change') && await moved(e, held, whens, (await line(held.id + ':' + id, () => load(e, held))).std) && live(held) && !closing) await start(id, {cause: 'change', only: null}, laneFor(e.card, 'change'));
  }
  const ago = (at, t) => (at > t + 3e5 ? Infinity : t - at); // PC 시계가 앞서 있다가 맞춰졌으면 오래된 것으로 본다
  const due = (o, t) => t >= o.until || ago(o.at, t) === Infinity; // 다시 할 때가 됐나. o.at은 그때를 정한 때다
  /* 이 카드가 지금 돌 때인가. 부탁 하나를 주거나 null */
  async function askOf(id, e, held, cause, bot) {
    const {card} = e, k = keyOf(held, id), t = now();
    if (!timed(card)) return null;
    if (cause === 'hand') return card.calls && card.place !== 'hidden' && (!bot || card.bot === bot) ? {cause, only: null} : null;
    if (cause === 'back') { // 단추로 열어 드린 건은 풀릴 때까지 돌아오실 때마다 본다. 설정을 고치고 돌아오시면 풀린 문제가 바로 내려간다. 열어 드리지 않은 문제도 본 지 10분이 넘었으면 함께 본다. 다른 길로 고치셨을 수 있다
      const mine = opened.get(k) ?? new Map(), only = new Set([...mine].filter(([, o]) => ago(o.looked, t) >= (ago(o.at, t) < BACK_MS ? BACK_GAP : OPEN_GAP)).map(([key]) => key));
      if (card.calls && !card.heavy && !running.has(k) && !stops.has(k) && alone(card, await level(card.bot, held))) {
        const {std} = await line(held.id + ':' + id, () => load(e, held));
        for (const i of std.made?.items ?? []) if (!i.stop && callOf(card, i) && !skipped(card, std, i) && ago(i.seen ?? 0, t) >= OPEN_GAP) only.add(i.key);
      }
      for (const key of only) if (mine.has(key)) mine.get(key).looked = t;
      return only.size ? {cause, only: [...only]} : null;
    }
    const lv = await level(card.bot, held), self = alone(card, lv), whens = whenOf(card, lv, await clock(card.bot, held)), stop = stops.get(k), event = isEvent(cause) && whens.includes('on ' + cause);
    if (event) return {cause, only: null};
    if (running.has(k) && !['open', 'plan'].includes(cause)) return null; // 이미 하는 중이다. 켬과 깨어남은 한 번뿐인 소식이라 버리지 않는다. 지금 도는 것이 한 건만 보고 있으면 끝난 뒤 이어서 모두 본다
    const std = await line(held.id + ':' + id, () => load(e, held)).then(kept => kept.std, () => null); // 읽지 못한 까닭은 준비하기가 적는다
    if (stop) {
      const again = stop.until === null ? ['open', 'plan'].includes(cause) || isDue(whens, Math.max(std?.ran ?? 0, stop.at), t, cause) : due(stop, t) || (cause === 'open' && !stop.fixed && ago(stop.at, t) >= OPEN_GAP);
      const back = !!std && stop.n === undefined; // 제 파일을 읽지 못해 멈췄는데 이제 읽힌다(백업에서 되살리셨다)
      return (self && (again || back)) || (std && await moved(e, held, whens, std)) ? {cause, only: null} : null;
    }
    if (!std) return self ? {cause, only: null} : null;
    if (card.went && std.acts.some(a => a.state === 'doing' && ago(a.at, t) >= SURE_MS && ago(std.ran, t) >= Math.min(HOUR, ago(a.at, t) / 2))) return {cause: 'again', only: null}; // 나갔는지 모르는 것은 오래될수록 뜸하게 본다
    if ((std.made?.n ?? 0) !== std.n) return {cause: 'edit', only: null}; // 손수 적으신 것은 쉬는 중에도 따라간다
    if (await moved(e, held, whens, std)) return {cause: 'change', only: null};
    if (isDue(whens, std.ran, t, cause)) return {cause, only: null};
    if (!self) return null;
    const all = std.made?.items ?? [], items = all.filter(i => !skipped(card, std, i)), again = (card.calls ? all : items).filter(i => i.stop && rested(i, t, cause)).map(i => i.key); // 넘기신 건도 보지 못하고 있으면 다시 본다. 그래야 그사이 더 나빠진 것을 안다
    if (!card.calls) return again.length ? {cause: cause === 'open' ? cause : 'again', only: null} : null;
    const bad = badOf(whens), wait = cause === 'open' ? OPEN_GAP : Infinity; // 급한 건은 정한 사이마다, 부르는 건은 켤 때 한 번 더
    const more = items.filter(i => !i.stop && ago(i.seen ?? 0, t) >= Math.min(callOf(card, i) === 2 ? bad : Infinity, callOf(card, i) ? wait : Infinity)).map(i => i.key);
    return again.length || more.length ? {cause: more.length ? cause : 'again', only: [...again, ...more]} : null;
  }
  /* 앱의 시계가 1분마다 부른다. 때가 된 기능만 줄을 서서 한다. cause: clock, open(켤 때와 깨어날 때), back(솔리오 창으로 돌아오심), change(가게 정보가 바뀜), edit(적으신 뒤), plan(요금제가 바뀜), 그 밖의 사건 이름 */
  async function tick(cause = 'clock', {bot = null} = {}) {
    const held = login();
    if (!held || closing) return [];
    const open = await openTo(), list = [...table].filter(([, e]) => open(e.card));
    for (const [id] of list) { const k = keyOf(held, id), late = unread.get(k); if (late && due(late, now())) { unread.delete(k); changed(id); } } // 「잠시 뒤 저절로 다시 합니다」가 적기만 하는 카드에서도 참이 되게, 화면에 다시 읽으라고 알린다
    await settleOwed(held);
    const asks = await Promise.all(list.map(async ([id, e]) => { // 한 기능의 대답이 늦어도 나머지는 기다리지 않는다. 늦은 대답은 버리지 않고 온 때에 시작한다. 켬과 깨어남은 한 번뿐인 소식이다
      let late = false; const p = askOf(id, e, held, cause, bot).then(ask => { if (late && ask && live(held) && !closing) void start(id, ask, laneFor(e.card, ask.cause)); return ask; });
      try { return await soon(p, ASK_MS); } catch (error) { const w = toWhy(error); log({id, step: '읽기', ok: false, why: w.key ?? 'OURS', raw: w.raw, ...(w.at ? {file: w.at} : {})}); return null; } finally { late = true; }
    }));
    if (!live(held) || closing) return [];
    const did = [], all = [];
    for (const [n, [id, e]] of list.entries()) if (asks[n]) { did.push(id); all.push(start(id, asks[n], laneFor(e.card, asks[n].cause), cause === 'hand')); }
    if (cause !== 'hand') await Promise.allSettled(all);
    return did;
  }

  /* ── 3 누르기 ── */
  /* 보낸 것이 정말 나갔는지 밖에서 본다(카드의 went). true 나감, false 안 나감, 그 밖은 모름.
     막 보낸 것은 보낸 편지함에 아직 안 보일 수 있다. 그래서 「안 나감」은 2분이 지난 뒤에만 믿고, 그 전에는 모름으로 둔다. more를 주면 편지함이 답하지 않았다고(mute) 적어, 여러 건을 누르신 날 건마다 15초씩 기다리시지 않게 한다 */
  const wentOf = (card, key, value, since, more = {}) => within(15000, signal => card.went({signal, now: now()}, key, structuredClone(value))).then(v => (v === true || (v === false && now() - since >= SURE_MS) ? v : null), () => { more.mute = true; return null; });
  /* 그 건에 한 일을 바꿔 적는 법. was를 주면 기록이 아직 그대로일 때만 고친다. 밖을 보는 몇 초 사이에 사장님이 먼저 답하셨거나 다시 보내셨을 수 있다 */
  function actFix(item, state, was = null) {
    const same = a => a.key === item.key && a.mark === item.mark, act = state && {key: item.key, mark: item.mark, at: now(), ...state};
    return ({data, std}) => (was && !std.acts.some(a => same(a) && a.state === was.state && a.at === was.at) ? null : {data, std: {...std, acts: [...std.acts.filter(a => !same(a)), ...(act ? [act] : [])]}});
  }
  const record = (e, t, item, state, was) => t.inLine(() => mend(e, t, item.mark, actFix(item, state, was)));
  /* 하다 끊긴 보내기가 있으면 밖을 보고 스스로 마무리한다. 모르겠으면 그대로 두고 사장님께 여쭌다. 물음은 한꺼번에 보낸다. 보낸 편지함이 답하지 않는 날에도 건마다 차례로 기다리지 않는다. pick은 마무리할 것을 고른다 */
  async function settle(e, t, pick = () => true, more) {
    if (e.card.goes !== 'send' || typeof e.card.went !== 'function') return;
    const {std} = await t.inLine(() => load(e, t.held)), acts = std.acts.filter(a => a.state === 'doing' && !going.has(t.key + a.mark) && pick(a));
    const found = await Promise.all(acts.map(a => wentOf(e.card, a.key, a.value ?? null, a.at, more)));
    for (const [n, act] of acts.entries()) if (found[n] !== null) await record(e, t, act, found[n] ? {state: 'done', out: null} : null, act);
  }
  /* 아직 쓰신 적이 없는 기능인가. 한 번도 끝까지 돌지 않았고(처음 도는 것을 그만두셨어도 그렇다) 자료도 비어 있다. 옛 기능의 파일을 막 물려받은 것은 자료가 들어 있으므로 아니다 */
  function unused(card, {data, std}) {
    const blank = card.keeps.empty();
    return (!std.made || (std.made.at === null && !!std.made.cut)) && [blank, card.keeps.good(structuredClone(blank))?.data].some(x => x && hash(x) === hash(data));
  }
  /* 읽는 기능 가운데 자료를 고치신 뒤 아직 새로 준비하지 않은 것 하나 {name, first}. 다 되어 있으면 null. 누르실 때만 도는 기능은 다시 누르시기 전까지 앞의 것이 맞다.
     아직 쓰신 적이 없는 기능(first)은 지금 돌고 있거나 읽을 것(가게 정보, 다른 기능이 준비한 것)이 있을 때만 센다. excused는 채우실 것, 요금제, 연결을 기다리는 줄 이미 안 것이다. ours는 이번 누름이 스스로 넣은(into) 장부의 판이라, 그것만으로는 뒤처진 것이 아니다. 여섯 장을 한꺼번에 넣으셔도 첫 장 때문에 나머지가 막히지 않는다 */
  async function behind(card, held, {excused, ours}) {
    for (const name of card.uses ?? []) {
      const e = table.get(name);
      if (!e || !timed(e.card)) continue;
      const deep = await behind(e.card, held, {excused, ours});
      if (deep) return deep;
      if (excused.has(name)) continue;
      const kept = await readOf(name, held), {made, n} = kept.std, first = unused(e.card, kept), own = ours.get(name);
      if (made && !made.cut && (made.n === n || (!!own && own.to === n && made.n >= own.from)) && made.rev === (await seesOf(e.card, held)).rev) continue;
      if (first && !running.has(keyOf(held, name)) && (await Promise.all((e.card.uses ?? []).map(async id => table.has(id) && !(await readOf(id, held)).std.made))).every(Boolean)) continue;
      return {name, first};
    }
    return null;
  }
  /* 뒤처진 것을 먼저 새로 준비하게 한다. 장부에 입금을 적자마자 옛 금액의 안내가 나가지 않는다. 새로 준비하지 못하면 어느 기능이 왜 그런지 말하고 멈춘다. 아직 쓰지 않으시는 기능 때문에 막지는 않는다. 그 셈을 사장님이 그만두시면 다시 돌리지 않고 누르신 일도 조용히 그만둔다 */
  async function freshen(card, held, more) {
    for (const tries = new Map(); ;) {
      const late = await behind(card, held, more);
      if (!late) return;
      const n = (tries.get(late.name) ?? 0) + 1, to = table.get(late.name).card; tries.set(late.name, n);
      if (n > 2) throw why('CHANGED'); // 새로 준비할 때마다 또 바뀐다
      const f = await start(late.name, {cause: 'change', only: null}), key = f.why?.key;
      if (f.ok || key === 'UNSURE') { if ((await readOf(late.name, held)).std.made?.cut) throw code('CANCELLED', '그만두심'); continue; }
      if (late.first && ['NEED', 'PLAN', 'RECONNECT'].includes(key)) { more.excused.add(late.name); continue; }
      if (COMMON.includes(key)) throw why(key, f.words);
      throw ['BROKEN', 'NEWER'].includes(key) ? shut(to) : why(key, {...f.words, via: to.name, door: f.why.door ?? to.door}); // 깨진 것은 그 기능이다. 누르신 기능을 새로 시작하시라고 하지 않는다
    }
  }
  /* seen은 화면이 본 건의 표다(여러 건이면 배열). 본 것과 지금 것이 다르면 하지 않는다. 여는 기능은 한 번에 한 건만 연다 */
  const press = (id, {seen} = {}) => pressAll(id, seen, {excused: new Set(), ours: new Map(), sure: null, mute: false, had: tapped});
  const pressAll = (id, seen, more) => enter(id, '하기', async (e, t) => {
    const {card} = e;
    if (!card.button) throw why('GONE');
    const marks = [seen].flat().filter(text).slice(0, card.goes === 'open' ? 1 : undefined), keys = [];
    if (!marks.length) throw why('CHANGED');
    await allowed(card, t.held, 'press');
    const {made} = t.keep(await t.inLine(() => load(e, t.held))).std, near = new Set((made?.items ?? []).filter(i => marks.includes(i.mark)).map(i => i.key)); // 하다가 그만두셔도 드릴 지금 화면
    await settle(e, t, a => marks.includes(a.mark) || near.has(a.key), more); // 다른 건의 마무리는 저절로 도는 때에 한다. 지금 누르신 손님을 기다리시게 하지 않는다
    let skip = null, stale = false, open = null;
    try {
      for (const mark of marks) {
        try { const got = await pressOne(e, t, mark, more); open ??= got?.open ?? null; if (got?.key) keys.push(got.key); }
        catch (error) { // 그 한 건만의 까닭이면 나머지를 잇고, 한도나 인터넷처럼 모두의 까닭이면 남은 건을 누르기 전 그대로 둔다
          stale ||= !!error.stale;
          if (marks.length === 1 || !['CHANGED', 'GONE', 'BAD_VALUE'].includes(toWhy(error).key)) throw error;
          skip ??= error;
        }
      }
    } finally { if (stale) await renew(e, t); else if (card.calls && card.goes === 'save' && keys.length) void start(id, {cause: 'hand', only: keys}); cascade(id); } // 점검하는 카드가 PC에 무엇을 고쳤으면 정말 고쳐졌는지 바로 다시 본다
    if (skip) { await latest(e, t); throw skip; }
    return t.face(await latest(e, t), {open});
  });
  /* 일을 마친 뒤 드릴 얼굴의 자료. 이미 해 드린 일이라, 그 순간 파일이 잠겨 있으면 알고 있는 것으로 답한다. 「아직 하지 않았습니다」라고 하지 않는다 */
  const latest = async (e, t) => { try { return t.keep(await t.inLine(() => load(e, t.held))); } catch (error) { t.guard(); if (!t.last()) throw error; return t.last(); } };
  /* 바탕이 바뀌어 누르지 못한 건은 그 자리에서 새로 준비한다. 한 주에 한 번 도는 기능이 다음 주까지 눌리지 않는 일이 없다.
     누르실 때만 도는 기능은 저절로 다시 짓지 않고, 바뀌었다고 적어 한 번 더 보시게 한 뒤 누르시게 한다 */
  async function renew(e, t) {
    if (allWhen(e.card).length) { void start(e.card.id, {cause: 'change', only: null}); return; }
    await t.inLine(async () => {
      const kept = await load(e, t.held), {made} = kept.std, sees = await seesOf(e.card, t.held);
      const items = made.items.map(i => { let src; try { src = srcOf(e.card, i.key, kept, sees); } catch { return i; } return i.stop || i.src === src ? i : /* 방금 지우신 주문은 바탕을 물으면 던지는 카드가 있다. 그 건 때문에 나머지가 막히지 않는다 */ itemOf(e.card, i.key, i.value, src, {...(i.by ? {by: i.by} : {}), warn: true}); });
      t.keep(await put(e, t.held, kept.data, {...kept.std, acts: restood(kept.std.acts, items), made: {...made, items}}, false));
    });
  }
  /* 한 건. more는 이번 누름 전체가 함께 쓴다. excused 연결을 기다리는 줄 이미 안 기능, ours 앞의 건이 넣은 장부 {from 그 전에 맞던 판, to 넣은 뒤의 판}, sure 처음 견줄 때 바탕이 그대로였던 건들(marks)과 그때의 장부 판(n)과 나머지 바탕(rest), mute 보낸 편지함이 답하지 않음, had 누르신 그때 마지막으로 열어 드린 것 */
  async function pressOne(e, t, mark, more) {
    const {card} = e, slot = t.key + mark, sends = card.goes === 'send', opens = card.goes === 'open', watch = !!card.calls, records = sends || (card.goes === 'save' && !card.into), book = card.into?.[0];
    /* 이 건의 바탕이 그대로인가. 지우신 주문의 바탕을 묻다 던지면 바뀐 것이다.
       여러 장을 장부에 넣으시는 중이면, 누르기 시작할 때 그대로였고 그 뒤로 바뀐 것이 우리가 넣은 것뿐이면 그대로다. 넣는 사이 시계가 와서 장부나 장부를 읽어 셈하는 것(합계)이 새로 되었어도 나머지 장이 막히지 않는다 */
    const still = async (item, kept, sees) => {
      const fits = i => { try { return srcOf(card, i.key, kept, sees) === i.src; } catch { return false; } };
      if (!book) return fits(item);
      const near = id => id === book || !!table.get(id)?.card.uses?.some(near), rest = hash([kept.std.n, Object.entries(sees.value).filter(([id]) => !near(id))]), own = more.ours.get(book), {n} = (await readOf(book, t.held)).std;
      more.sure ??= {n, rest, marks: new Set(kept.std.made.items.filter(fits).map(i => i.mark))};
      return fits(item) || (!!own && own.to === n && own.from <= more.sure.n && more.sure.rest === rest && more.sure.marks.has(item.mark));
    };
    /* 다른 PC에서 이미 보냈으면 또 보내지 않는다. 함께 읽는 것을 새로 준비하느라 기다린 뒤, 보내기 바로 앞에 묻는다. 늦게 온 답은 그사이 다른 누름이 적은 것을 덮지 않는다 */
    const sentElsewhere = async () => {
      if (!sends || !card.went || going.has(slot) || more.mute) return false;
      const {std} = await t.inLine(() => load(e, t.held)), item = std.made?.items.find(i => i.mark === mark);
      if (!item || item.stop || actOf(card, std, item) || await wentOf(card, item.key, item.value, now(), more) !== true) return false;
      const fix = actFix(item, {state: 'done', out: null}); await t.inLine(() => mend(e, t, mark, kept => (actOf(card, kept.std, item) ? null : fix(kept)))); return true;
    };
    const startIt = () => t.inLine(async () => {
      const kept = t.keep(await load(e, t.held)), {made, acts} = kept.std, item = made?.items.find(i => i.mark === mark);
      const act = acts.findLast(a => a.mark === mark && a.state !== 'skip') ?? (item && actOf(card, kept.std, item));
      if (going.has(slot)) return {wait: going.get(slot).wait}; // 두 번 누르면 처음 누른 일의 답을 함께 받는다
      if (tapped?.slot === slot && (tapped !== more.had || (now() >= tapped.at && now() - tapped.at < TWICE_MS))) return {wait: Promise.resolve(tapped)}; // 여는 일은 금세 끝나 뒤이은 누름이 따로 들어온다. 함께 읽는 것을 기다리는 사이 먼저 누르신 것이 열렸어도 그 답을 함께 받는다
      if (act?.state === 'done' && (once(card) || records)) return null; // 이미 보냈거나, 장부에 넣었거나, 저장한 건
      if (sends && act?.state === 'doing' && !card.once) throw why('UNSURE');
      if (!made) throw why('GONE');
      // 본 건이 바뀌었거나, 치우셨거나, 날짜가 지났거나, 바탕이 된 자료나 가게 정보가 바뀌었다
      if (!item || act?.state === 'skip' || item.until <= now()) throw why('CHANGED');
      if (card.says && !sayItem(card, kept, item)) throw why('GONE'); // 방금 지우신 것이라 화면에서 이미 내려간 건
      if (!opens && await behind(card, t.held, more)) return {late: true}; // 여기까지 오는 사이 읽는 자료를 또 고치셨다
      const sees = await seesOf(card, t.held);
      if (!(await still(item, kept, sees))) throw Object.assign(why('CHANGED'), {stale: true});
      if ((item.stop && !troubled(card, item)) || !(card.button.when?.(item.value, env, {key: item.key, data: kept.data}) ?? true)) throw why('GONE');
      if (outOf(card, 'press') && !(await online())) throw why('OFFLINE');
      t.guard();
      // 보내기 바로 앞에 「하는 중」과 그때의 내용을 두 벌로 적는다. 여기서 PC가 꺼져도 다음에 두 번 나가지 않고, 그 내용이 나갔는지로 확인한다
      if (sends) {
        t.keep(await put(e, t.held, kept.data, {...kept.std, acts: [...acts.filter(a => a !== act), {key: item.key, mark, state: 'doing', at: now(), value: item.value}]}, true));
        if (card.uses?.length) { // 적는 사이 입금을 적으셨으면 옛 금액으로 보내지 않는다. 그 장부가 잠겨 견주지 못했어도 아직 보내지 않은 것이라, 「하는 중」을 지워 나갔는지 여쭙지 않게 한다
          let late = true; try { late = !!(await behind(card, t.held, more)) || !(await still(item, kept, await seesOf(card, t.held))); } finally { if (late) await mend(e, t, mark, actFix(item, null)); }
          if (late) return {late: true};
        }
      }
      let settled; const hold = {stop() {}};
      going.set(slot, {wait: new Promise(r => { settled = r; }), stop: error => hold.stop(error)});
      return {item, settled, hold, sees, mine: kept.data, near: new Set(made.items.map(i => i.key)), since: now()};
    });
    let begin;
    for (let n = 0; ; n++) { // 여러 건을 잇달아 보내는 사이 적으신 것도 뒤의 건에 닿는다
      if (opens) await soon(freshen(card, t.held, more).catch(() => {}), BRIEF_MS); else await freshen(card, t.held, more); // 창 하나 여는 데 다른 기능의 인터넷이나 한도가 걸리지 않게, 여는 단추는 잠깐만 기다리고 지금 아는 것으로 연다
      if (await sentElsewhere()) return null;
      begin = await startIt(); if (!begin?.late) break; if (n > 1) throw why('CHANGED');
    }
    if (!begin) return null;
    if (begin.wait) { const {error, got} = await begin.wait; if (error) throw error; return got; }
    const {item, settled, hold} = begin, got = {key: item.key, open: null};
    let gone = false;
    try {
      t.guard();
      // once: 받는 쪽에 함께 보내는 「한 번 열쇠」. 같은 건이면 글이 달라도 같다
      const out = await within(card.limitMs ?? 60000, signal => card.press({signal, now: now(), day: dayOf(now()), once: hash([t.held.id, card.id, item.key], 32), mine: structuredClone(begin.mine), sees: begin.sees.value, env}, structuredClone(item.value), item.key), hold);
      gone = true;
      if (card.into) {
        const {n, made} = (await readOf(book, t.held)).std, own = more.ours.get(book), from = own?.to === n ? own.from : !made || made.n === n ? n : null; // 아직 한 번도 돌지 않은 장부(첫날)도 넣기 전의 판이 맞는 판이다
        t.guard(); // 이 앞에서 기다리는 사이 계정이 바뀌었으면 넣지 않는다. 다음 분의 장부에 적힌다
        const f = await jot(book, card.into[1], out, {from: {from: card.id, key: item.key}, near: begin.near});
        if (!f.ok && f.why.key !== 'UNSURE') throw why(f.why.key, f.words); // 장부에 「나갔는지 모르는 건」이 서 있어도 넣은 것은 넣은 것이다
        if (f.rev === n + 1 && from !== null) more.ours.set(book, {from, to: f.rev}); else if (f.rev !== n) more.ours.delete(book);
        const last = t.last(); if (last) t.keep({...last, std: {...last.std, acts: [...last.std.acts, {key: item.key, state: 'done', at: now()}]}});
      }
      if (records) await record(e, t, item, {state: 'done', out: out ?? null, ...(watch && item.stop ? {row: item.row ?? item.times} : {})}); // row 고치시기 전에 이미 이어서 못 본 횟수
      if (opens) { got.open = plain(out?.open) ? out.open : {to: null}; tapped = {slot, at: now(), got}; if (watch) opened.set(t.key, (opened.get(t.key) ?? new Map()).set(item.key, {at: now(), looked: 0})); }
      settled({got});
    } catch (error) {
      const w = toWhy(error);
      let last = error;
      if (sends) {
        // 나가지 않은 것이 확실할 때만 다시 누를 수 있게 푼다. 조금이라도 모르면 밖을 보고, 그래도 모르면 「하는 중」을 남기고 여쭌다
        const sure = !gone && (w.key === null || (error?.why ? WHY[error.why].sure : ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(w.raw) || ['LIMIT', 'RECONNECT', 'PLAN', 'BAD_VALUE', 'NEED', 'SIGN_IN'].includes(w.key)));
        const yes = sure || (card.once && !gone) ? false : gone ? true : card.went && live(t.held) && !closing ? await wentOf(card, item.key, item.value, begin.since) : null;
        if (yes !== null) await record(e, t, item, yes ? {state: 'done', out: null} : null).catch(() => {});
        if (yes === true && !gone) last = null;
        else if (yes === null && live(t.held)) last = why('UNSURE', {}, error);
      }
      settled({error: last, got});
      if (last) throw last;
    } finally { going.delete(slot); changed(card.id); }
    return got;
  }

  /* 4 되돌리기. seen이 건의 표면 그 건에 한 일을, 판(rev)이면 방금 적은 것을 되돌린다. 한 일은 카드가 되돌리는 법을 적은 기능만 된다. 치우신 건과 적으신 것은 어느 기능이든 되돌아온다.
     바깥의 일(카드의 undo)은 누르기처럼 줄 밖에서 하고 시간 제한이 있다. 상대가 답하지 않아도 그 기능의 보기와 앱의 시계가 서지 않는다 */
  const undo = (id, {seen} = {}) => enter(id, '되돌리기', async (e, t) => {
    const {card} = e, slot = t.key + '되돌리기' + seen, f = await t.inLine(async () => {
      const kept = t.keep(await load(e, t.held)), {past = [], took, made} = kept.std;
      if (typeof seen === 'number') {
        if (repeated(kept.std, seen, 'undo')) return t.face(kept);
        if (!past.length) throw why('GONE');
        stops.delete(t.key);
        const {data, from} = past.at(-1);
        return t.face(t.keep(await put(e, t.held, data, {...kept.std, n: kept.std.n + 1, last: {seen, sum: 'undo'}, past: past.slice(0, -1), took: from ? took.filter(x => !(x.from === from.from && x.key === from.key)) : took}, true)));
      }
      if (!text(seen)) throw why('CHANGED');
      if (going.has(slot)) return {wait: going.get(slot).wait}; // 두 번 누르면 처음 누른 것의 답을 함께 받는다
      const item = made?.items.find(i => i.mark === seen), act = kept.std.acts.findLast(a => a.mark === seen) ?? (item && actOf(card, kept.std, item));
      if (!act && undone.has(slot)) return t.face(kept); // 방금 되돌려 드렸다. 해 놓고 「찾을 수 없습니다」라고 하지 않는다
      if (act?.state === 'skip') { const f = t.face(t.keep(await put(e, t.held, kept.data, {...kept.std, acts: kept.std.acts.filter(a => a !== act)}, true))); undone.add(slot); return f; }
      if (act?.back === undefined && !(act?.state === 'done' && typeof card.undo === 'function')) throw why('GONE');
      let settled; const hold = {stop() {}};
      going.set(slot, {wait: new Promise(r => { settled = r; }), stop: error => hold.stop(error)});
      return {act, settled, hold, data: kept.data, n: kept.std.n};
    });
    if (f.wait) { const {error} = await f.wait; if (error) throw error; }
    if (f.act) {
      const {act} = f;
      try {
        t.guard();
        if (act.back !== undefined) { // 장부에 막 넣은 건이면 장부에서 되돌린다
          const back = await undo(card.into[0], {seen: act.back});
          if (!back.ok && back.why.key !== 'UNSURE') throw why(back.why.key, back.words);
          const last = t.last(); t.keep({...last, std: {...last.std, acts: last.std.acts.filter(a => a !== act)}});
        } else {
          const data = await within(card.limitMs ?? 60000, signal => card.undo({signal, now: now()}, structuredClone(f.data), act.out), f.hold);
          let good = null; if (data) { try { good = card.keeps.good(data); } catch { /* 꼴이 아니다 */ } if (!good) log({id, step: '되돌리기', ok: false, why: 'OURS', raw: 'BAD_UNDO'}); } // 적기와 똑같이 정한 꼴만 받는다
          await t.inLine(() => mend(e, t, '되돌리기' + act.mark, ({data: cur, std}) => { // 돌려준 자료는 그사이 적으신 것이 없을 때만 쓴다. 썼으면 앞의 옛 모습은 비운다. 그것까지 되돌리시면 방금 치운 것이 도로 적힌다
            const same = a => a.key === act.key && a.mark === act.mark && a.state === act.state && a.at === act.at, use = !!good && std.n === f.n;
            return std.acts.some(same) ? {data: use ? good.data : cur, std: {...std, ...(use ? {n: std.n + 1, past: []} : {}), acts: std.acts.filter(a => !same(a))}} : null;
          }));
        }
        undone.add(slot); f.settled({});
      } catch (error) { f.settled({error}); throw error; }
      finally { going.delete(slot); changed(id); }
    }
    cascade(id); return f.id ? f : t.face(await latest(e, t));
  });

  /* 5 손님이 적거나 고르기. 카드의 edits가 새 자료를 돌려준다. seen은 화면이 본 판(rev)이다. name이 item이면 준비된 초안 한 건을 손수 고친 것이고, 이때는 input.seen에 건의 표를 준다. 고친 뒤 앱이 tick을 부르면 저절로 다시 준비한다.
     적기 함수가 forget()을 부르면 이 걸음과 앞의 옛 모습을 되돌리기에 남기지 않는다. 비밀값이 든 자료를 지우실 때 쓴다 */
  const edit = (id, name, input, {seen} = {}) => jot(id, name, input, {seen, screen: true});
  /* from은 다른 기능의 단추가 이 장부에 적을 때의 건 이름이고 near는 그 기능의 목록에 지금 있는 이름들이다. 화면이 본 판 대신 이 이름으로 한 번만 적는다 */
  const jot = (id, name, input, {seen, from, near, screen = false} = {}) => enter(id, '적기', async (e, t) => {
    const {card} = e, fn = text(name) && Object.hasOwn(card.edits || {}, name) && !(screen && card.inner?.includes(name)) ? card.edits[name] : null;
    if (!fn && (name !== 'item' || card.calls || !card.prepare)) throw code('NO_EDIT', '없는 적기'); // 점검한 결과는 화면이 고쳐 쓰지 못한다
    const f = await t.inLine(async () => {
      const kept = t.keep(await load(e, t.held)), {made} = kept.std;
      if (!fn) {
        const old = made?.items.find(i => i.mark === input?.seen);
        if (!old && text(input?.seen) && made?.items.some(i => i.was === input.seen && hash(i.value) === hash(input.value ?? null))) return t.face(kept); // 같은 화면에서 똑같이 고치신 것을 또 누르셨다. 이미 고쳐 두었다
        if (!old || actOf(card, kept.std, old) || going.has(t.key + old.mark)) throw why('CHANGED');
        if (card.good(input.value) !== true) throw why('BAD_VALUE', {what: '고치신 내용'});
        const items = made.items.map(i => (i === old ? itemOf(card, i.key, structuredClone(input.value), i.src, {by: 'you', was: old.mark}) : i)); // was 고치시기 앞의 표
        return t.face(t.keep(await put(e, t.held, kept.data, {...kept.std, made: {...made, items}}, true)));
      }
      const sum = hash([name, input ?? null]), {took} = kept.std;
      if (from ? took.some(x => x.from === from.from && x.key === from.key) : repeated(kept.std, seen, sum)) return t.face(kept);
      let clear = false;
      const good = card.keeps.good(fn(structuredClone(kept.data), input, {now: now(), forget() { clear = true; }}));
      if (!good) throw code('BAD_EDIT', '고친 자료가 정한 꼴이 아님');
      if (!from && !clear && hash(good.data) === hash(kept.data)) return t.face(kept); // 달라진 것이 없으면(이미 있는 주소를 또 넣으심) 적은 것도 없다. 방금 지우신 것을 되돌릴 자리를 빼앗지 않는다
      stops.delete(t.key);
      const past = clear ? [] : [...(kept.std.past ?? []), {name, at: now(), data: kept.data, ...(from ? {from} : {})}].slice(-(card.keeps.past ?? 1));
      return t.face(t.keep(await put(e, t.held, good.data, {...kept.std, n: kept.std.n + 1, past, ...(from ? {took: keepTook(took, {...from, at: now()}, near)} : {last: {seen, sum}})}, true)));
    });
    cascade(id); return f;
  });
  /* 본체가 스스로 적는 것(카드의 inner). 깐 폴더처럼 사장님이 적으신 것이 아니라 일어난 일이다. 되돌리기 자리를 차지하지 않고, 앞의 옛 모습에도 함께 적어 사장님이 되돌리셔도 사라지지 않는다.
     달라진 것이 없으면 쓰지 않으므로 같은 것을 여러 번 불러도 된다 */
  const note = (id, name, input) => enter(id, '적기', async (e, t) => {
    const {card} = e;
    if (!card.inner?.includes(name)) throw code('NO_EDIT', '없는 적기');
    const apply = data => card.keeps.good(card.edits[name](structuredClone(data), input, {now: now(), forget() {}}))?.data ?? null;
    const f = await t.inLine(async () => {
      const kept = t.keep(await load(e, t.held)), next = apply(kept.data);
      if (!next) throw code('BAD_EDIT', '고친 자료가 정한 꼴이 아님');
      if (hash(next) === hash(kept.data)) { t.hush(); return t.face(kept); }
      const past = (kept.std.past ?? []).flatMap(p => { try { const data = apply(p.data); return data ? [{...p, data}] : []; } catch { return []; } });
      return t.face(t.keep(await put(e, t.held, next, {...kept.std, n: kept.std.n + 1, past}, true)));
    });
    cascade(id); return f;
  });

  /* 6 답하기. stop 하던 일 그만두기, skip 이 건 치우기(점검에서는 넘기기), retry 다시 하기(seen을 주면 그 건만 새로), went 나갔음, not-went 안 나갔음, restart 깨진 것을 두고 새로 시작, seen 알림을 보았음 */
  const answer = (id, what, {seen} = {}) => enter(id, '답하기', async (e, t) => {
    const {card} = e;
    if (!ANSWERS.includes(what)) throw code('NO_SUCH_ANSWER', '없는 답');
    if (what === 'stop') { const run = running.get(t.key); if (run) run.quit = true; run?.stop(code('CANCELLED', '그만둠')); await run?.p; return t.face(t.keep(await t.inLine(() => load(e, t.held)))); }
    let only = null;
    let f = await t.inLine(async () => {
      if (what === 'restart') {
        let kept = null;
        try { kept = await load(e, t.held); } catch (error) { if (error.why !== 'BROKEN') throw error; }
        if (!kept) { kept = await keep.restart(e, t.held); changed(id); }
        stops.delete(t.key);
        return t.face(t.keep(kept));
      }
      const kept = t.keep(await load(e, t.held)), {acts, made} = kept.std, item = made?.items.find(i => i.mark === seen), did = item && actOf(card, kept.std, item)?.state;
      const act = acts.findLast(a => a.state === 'doing' && (a.mark === seen || a.key === item?.key) && !going.has(t.key + a.mark)), sent = acts.some(a => a.state === 'done' && a.mark === seen);
      // 화면이 본 그 건이 이제 없거나, 그사이 이미 정해진 일이다. 하지 않은 것을 했다고 답하지 않는다
      if ({skip: !item || !callOf(card, item) || ['doing', 'done'].includes(did), retry: seen && !item, went: !act && !sent, 'not-went': !act && (!item || !!did)}[what]) throw why('CHANGED'); // 이미 「안 나감」으로 풀린 건에 또 답하신 것은 된 일이다
      let std = what === 'seen' && kept.std.news?.length ? {...kept.std, news: []} : null;
      if (what === 'skip' && did !== 'skip') std = {...kept.std, acts: [...acts.filter(a => !(card.calls && a.state === 'skip' && a.key === item.key)), {key: item.key, mark: item.mark, src: item.src, ...(card.calls ? {call: callOf(card, item), kind: kindOf(card, item)} : {}), state: 'skip', at: now()}]};
      if (what === 'retry' && item && card.calls) only = [item.key]; // 점검은 그 건만 다시 본다. 앞서 본 값과 그때는 남는다
      else if (what === 'retry' && item?.stop) std = {...kept.std, made: {...made, n: -1}}; // 손수 누르신 회차는 되지 않던 건도 다시 짓는다. 목록에서 빼지 않으므로, 또 안 되거나 그만두셔도 그 건은 까닭과 함께 제자리에 남는다
      if (['went', 'not-went'].includes(what) && act) std = {...kept.std, acts: [...acts.filter(a => a !== act), ...(what === 'went' ? [{key: act.key, mark: act.mark, at: act.at, state: 'done', out: null}] : [])]};
      return t.face(std ? t.keep(await put(e, t.held, kept.data, std, true)) : kept);
    });
    if (what === 'retry' && card.prepare) { void start(id, {cause: 'hand', only}); f = {...f, ok: true, state: 'working', why: null}; }
    cascade(id); return f;
  });

  /* 하던 일을 모두 놓는다. 누르신 일에도 멈춤 신호가 간다 */
  const letGo = key => { for (const run of [...running.values()]) run.stop(why(key)); for (const g of [...going.values()]) g.stop(why(key)); };
  const reset = key => { epoch++; letGo(key); running.clear(); going.clear(); stops.clear(); unread.clear(); owed.clear(); opened.clear(); undone.clear(); tapped = null; keep.clear(); for (const id of table.keys()) changed(id); };
  return {
    look, turn, press, undo, edit, answer, note, tick,
    cards: () => [...table.values()].map(e => e.card), rejected: () => rejected.slice(),
    /* 본체의 다른 기능이 이 카드의 자료와 본 것을 읽는다(강도와 시각, 가게 업무 봇의 사이트 목록). 로그인하지 않았거나 없는 카드면 null, 읽지 못하면 던진다 */
    async peek(id) {
      const e = table.get(id), held = login();
      if (!e || !held || closing || !(await openTo())(e.card)) return null;
      const {data, std} = await line(held.id + ':' + id, () => load(e, held));
      return live(held) ? {data, at: std.made?.at ?? null, items: (std.made?.items ?? []).map(({key, value, stop = null, seen = null}) => ({key, value, stop, seen}))} : null;
    },
    /* 돌고 있는 일과 누르신 일이 모두 끝날 때까지 */
    async idle() { for (let all; (all = [...[...running.values()].flatMap(r => [r.p, r.next].filter(Boolean)), ...following, ...[...going.values()].map(g => g.wait)]).length;) await Promise.allSettled(all); },
    accountChanged: () => reset('SWITCHED'), wiped: () => reset('CLOSING'),
    /* 앱이 꺼진다. 하던 일을 놓고, 누르신 일이 마저 적히기를 기다린 뒤, 적지 못해 외워 둔 것을 한 번 더 적어 본다 */
    async quit() {
      const held = login(), pressed = [...going.values()].map(g => g.wait); closing = true; letGo('CLOSING');
      if (held) { await Promise.all(pressed); await Promise.all([...table.keys()].map(id => line(held.id + ':' + id, async () => {}))); await settleOwed(held); }
    },
  };
}

module.exports = {createStandard};
