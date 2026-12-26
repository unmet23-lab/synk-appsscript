/* 솔리오 사무실(2026-12-17, docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md 4절에서 6절). DOM이 없다.
   봇 여섯과 맡은 친구, 오늘 목록 줄마다의 봇, 봇의 상태와 표정과 한마디, 업무 강도 칸, 사무실 일지 장부를 짓는다.
   봇이 무엇을 지원하는지의 목록은 여기에 두지 않는다. 개발판에서만 본체가 개발 PC의 파일을 읽어 넘기고(7절), 이 모듈은 받은 자료를 제자리에 놓기만 한다.
   수와 때는 오늘 목록과 각 일의 판이 지금 들고 있는 값에서만 센다. 하지 않은 일을 했다고 말하지 않는다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { timeWords, clockWords } from './solio-today-schedule.mjs';
import { callsJournalText } from './solio-calls-model.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

/* ── 이 PC의 일지 장부. 계정마다 둔다(4-4) ── */
export const OFFICE_KEY = 'synk.solio.office.';
export const OFFICE_KEEP_MS = 7 * 864e5;
export const OFFICE_MAX = 120;
/* 업무 강도를 바꾼 뒤 그 대답을 하는 때, 「방금 끝냄」으로 웃는 때 */
export const SAY_MS = 6000;
export const JUST_MS = 30 * 60e3;
const SKEW = 5 * 60e3;

/* ── 봇 여섯과 맡은 친구(유호님 12-16, 12-17) ── */
export const BOT_ORDER = Object.freeze(['guest', 'money', 'mkt', 'design', 'grant', 'guard']);
/* pub은 출시판의 넓은 한 줄이다. 무엇을 지원하는지 말하지 않는다 */
export const BOTS = Object.freeze({
  guest: Object.freeze({ name: '영업 봇', pub: '손님 일을 처음부터 끝까지 챙깁니다.' }),
  money: Object.freeze({ name: '회계 봇', pub: '가게의 돈을 장부에 맞춥니다.' }),
  mkt: Object.freeze({ name: '마케팅 봇', pub: '가게를 알리고 손님을 부릅니다.' }),
  design: Object.freeze({ name: '디자인 봇', pub: '가게가 보이는 모습을 한결같이 챙깁니다.' }),
  grant: Object.freeze({ name: '기획 봇', pub: '가게의 다음 걸음을 준비합니다.' }),
  guard: Object.freeze({ name: '점검 봇', pub: '가게 일이 멈추지 않게 살핍니다.' }),
});
/* 봇마다 맡은 친구. 친구 하나가 봇 하나를 맡는다(여섯째 친구 모루가 디자인을 맡았다, 12-20 「시작해 줘」).
   얼굴 번호는 정본 표정컷 번호다(1 기본, 2 기쁨, 3 놀람, 4 졸림, 5 몰두). work는 일하는 중의 표정, lv는 업무 강도 하, 중, 상을 막 고른 때의 표정 */
const pal = (c, nick, work, lv) => Object.freeze({ c, nick, work, lv: Object.freeze(lv) });
export const PAL = Object.freeze({
  guest: pal('mongle', '몽글', 1, [4, 1, 2]),
  money: pal('yuzu', '유주', 1, [4, 1, 2]),
  mkt: pal('noya', '노야', 5, [4, 1, 2]),
  design: pal('moru', '모루', 5, [4, 1, 2]),
  grant: pal('bito', '비토', 5, [4, 1, 2]),
  guard: pal('solio', '솔리오', 5, [4, 1, 5]),
});
export const FACE_WORD = Object.freeze(['', '기본 표정', '기쁜 얼굴', '놀란 얼굴', '조는 얼굴', '몰두한 얼굴']);
/* 앱 안 주소. /assets/는 desktop/assets로 풀린다(src/native-content.cjs) */
/* 기쁨(2)에 눈을 뜬 정본 컷을 쓰는 친구. 웃는 반달눈은 유주만 쓴다(여섯 친구 정본, 12-19). 나머지는 몸짓으로 기뻐한다 */
const GLAD = Object.freeze({ mongle: 3, noya: 5, solio: 1 });
export const faceSrc = (c, n, full = false) => `/assets/friends/${c}_${(n === 2 && GLAD[c]) || n}${full ? '_full' : ''}.webp`;
/* 3D 보기의 그림과 영상(solio-office-room3d.mjs). 얼굴은 방 안의 친구를 그대로 잘라 쓴다 */
export const roomSrc = name => `/assets/office3d/${name}`;
export const roomFace = (c, n) => roomSrc(`face_${c}_${n}.webp`);
/* 사무실을 보는 두 가지: 3D 사무실(방 안에서 일하는 친구들), 간략히(봇 여섯 줄). 고른 보기는 계정마다 이 PC에 둔다 */
export const VIEW_KEY = 'synk.solio.officeview.';
export const viewOf = v => (v === 'brief' ? 'brief' : 'room');
export const isBot = b => typeof b === 'string' && Object.hasOwn(BOTS, b);
export const fullName = b => (isBot(b) ? `${BOTS[b].name} ${PAL[b].nick}` : '');
/* 오늘 목록 줄의 친구(5절). 봇이 없는 줄은 null이고, 오늘 목록은 그 줄을 솔리오 얼굴로 세운다(SOLIO_FACE) */
export const friendOf = b => (isBot(b) ? { bot: b, nick: PAL[b].nick, src: faceSrc(PAL[b].c, 1), word: `${fullName(b)}, ${FACE_WORD[1]}` } : null);
export const SOLIO_FACE = Object.freeze({ bot: null, nick: PAL.guard.nick, src: faceSrc(PAL.guard.c, 1), word: `${PAL.guard.nick}, ${FACE_WORD[1]}` });

/* ── 줄마다의 봇(5절) ──
   null은 어느 봇의 일도 아닌 줄(AI 직원의 일, 처음 안내 같은 팀 전체의 일)이다. undefined는 표에 없는 새 꼴이라 시험이 알린다 */
const CHECK_BOT = Object.freeze({ pc: 'guard', backup: 'guard', update: 'guard', ai: 'guard', runtime: 'guard', rsi: 'guard', site: 'guard', todo: 'guest', sns: 'mkt', biz: 'grant' });
export const checkBot = key => (Object.hasOwn(CHECK_BOT, key) ? CHECK_BOT[key] : undefined);
/* 매일 점검의 단계마다의 봇. 단계 열쇠는 점검 줄 열쇠와 같다 */
export const stepBot = checkBot;
/* 점검 줄 biz에 남은 조건으로 봇을 정한다. 섞였으면 얼굴은 기획 봇이고 수는 두 봇 모두에 든다.
   알림 조각(info)과 처음 할 일(first)은 조건이 아니다(solio-today-list.mjs fromCheck와 같다) */
const BIZ_COND = Object.freeze({ competitors: 'mkt', 'market-demand': 'mkt', market: 'mkt' });
export function bizBots(why) {
  const set = new Set();
  for (const w of Array.isArray(why) ? why : []) if (isObj(w) && typeof w.c === 'string' && w.info !== true && w.c !== 'first') set.add(BIZ_COND[w.c] || 'grant');
  if (!set.size) set.add('grant');
  const bots = BOT_ORDER.filter(b => set.has(b));
  return { bot: set.has('grant') ? 'grant' : bots[0], bots };
}
/* 일감 카드 열쇠의 앞말(solio-queue.mjs, 대기열에 들어오는 다른 모델의 카드) */
const QUEUE_BOT = Object.freeze([
  ['quote', 'guest'], ['agenda-', 'guest'],
  ['login:', 'guard'], ['read:', 'guard'], ['until:', 'guard'], ['backup:', 'guard'],
  ['bizplan:', 'grant'], ['oss:', 'grant'], ['competitors:', 'mkt'],
  ['firstrun:', null], ['task:', null], ['staff:', null], ['ask:', null], ['done:', null],
]);
export function queueBot(key) {
  const k = str(key);
  for (const [p, b] of QUEUE_BOT) if (k.startsWith(p)) return b;
  return undefined;
}
/* 가게 업무 카드: 종류로 가르고, 여러 일이 섞인 업무 카드(work)는 카드 번호의 앞말로 가른다 */
const OPS_KIND_BOT = Object.freeze({ lead: 'guest', wait: 'guest', delivery: 'guest', balance: 'money', tax: 'money', shop: 'mkt', faq: 'mkt' });
const WORK_BOT = Object.freeze([
  ['order-notice-', 'grant'], ['order-rival-', 'mkt'], ['order-demand', 'mkt'], ['order-promo', 'mkt'], ['order-finance', 'money'],
  ['order-', 'guest'], ['work-2', 'money'], ['work-', 'guest'], ['day-', 'guard'],
]);
export function opsBot(kind, id) {
  if (kind === 'work') {
    const k = str(id);
    for (const [p, b] of WORK_BOT) if (k.startsWith(p)) return b;
    return undefined;
  }
  return Object.hasOwn(OPS_KIND_BOT, kind) ? OPS_KIND_BOT[kind] : undefined;
}
/* 처음 할 일 줄: 점검 줄이 넘긴 설정은 그 점검 줄의 봇이고, 나머지는 열쇠로 정한다 */
const SETUP_BOT = Object.freeze({ collect: 'grant', canon: 'grant', 'bot-plan': 'grant', mail: 'guest', copy: 'guest', 'ops-folder': null, firstrun: null });
export function setupBot(key, row = null) {
  if (row) return checkBot(row);
  return Object.hasOwn(SETUP_BOT, key) ? SETUP_BOT[key] : undefined;
}
/* 모은 자료의 종류 */
const COLLECT_BOT = Object.freeze({ contests: 'grant', oss: 'grant', competitors: 'mkt', 'market-demand': 'mkt' });
export const collectBot = feature => (Object.hasOwn(COLLECT_BOT, feature) ? COLLECT_BOT[feature] : undefined);
/* 알림 기록의 열쇠 앞말(solio-inbox.mjs). 봇에 걸리지 않는 알림은 알림 방에만 있다 */
const INBOX_BOT = Object.freeze([
  ['login:', 'guard'], ['read:', 'guard'], ['out:', 'guard'], ['low:', 'guard'], ['credit:', 'guard'], ['stuck:', 'guard'],
  ['bk:', 'guard'], ['proof:', 'guard'], ['ver:', 'guard'], ['biz:', 'grant'], ['bizfail:', 'grant'],
]);
export function inboxBot(key) {
  const k = str(key);
  for (const [p, b] of INBOX_BOT) if (k.startsWith(p)) return b;
  return null;
}

/* ── 업무 강도(6절) ── */
export const LV_NAMES = Object.freeze(['하', '중', '상']);
const jong = w => { const c = str(w).trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0; };
const wa = w => `${w}${jong(w) ? '과' : '와'}`;
const ro = w => { const j = jong(w); return `${w}${j && j !== 8 ? '으로' : '로'}`; };
/* 기획 봇: 회사 서버의 세기 1, 2, 3이 하, 중, 상이다(solio-bots-model.mjs의 whenWords와 같은 때) */
const GRANT_WHEN = Object.freeze(['매주 월요일 아침 7시', '매일 밤 11시', '아침 7시, 낮 1시, 밤 11시']);
export const grantWhen = v => GRANT_WHEN[v] || GRANT_WHEN[0];
/* 점검 봇: 사장님이 정한 시각으로 적는다. 상의 부담을 재서 낮춘 계정(slow)은 세 시간마다다 */
export function guardWhen(v, time, slow = false) {
  const t = timeWords(time);
  return v === 2 ? `${wa(t)} ${slow ? '세 시간마다' : '한 시간마다'}` : v === 1 ? `${wa(t)} 켤 때` : `매일 ${t}`;
}
/* 저장한 강도를 읽는다. 0, 1, 2만 받고 나머지는 하 */
export const lvOf = v => (v === 0 || v === 1 || v === 2 ? v : 0);

/* ── 일지 장부(4-4) ──
   줄은 { b: 봇, at: 때, k: 종류, n: 수, p: 앞 칸 } 만 적는다. 글은 화면이 종류와 수로 짓는다(가게 글이나 공고 원문을 적지 않는다) */
// calls: 영업 봇이 휴대폰 통화를 이 PC에서 받아쓴 회차(12-19, 개발판). n은 받아쓴 통 수다
export const JOURNAL_KINDS = Object.freeze(['check', 'check-fail', 'extra', 'extra-fail', 'grant', 'grant-fail', 'collect', 'collect-fail', 'calls', 'lv']);
export function officeLedgerRead(raw, now = Date.now()) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const rows = [];
  for (const r of Array.isArray(v?.rows) ? v.rows : []) {
    if (!isObj(r) || !isBot(r.b) || !JOURNAL_KINDS.includes(r.k)) continue;
    const at = num(r.at), n = num(r.n);
    if (at == null || at <= 0 || at > now + SKEW || now - at >= OFFICE_KEEP_MS || !Number.isFinite(new Date(at).getTime())) continue;
    rows.push({ b: r.b, at, k: r.k, n: n == null || n < 0 ? 0 : Math.min(Math.trunc(n), 999), ...(r.k === 'lv' ? { p: lvOf(r.p) } : {}) });
  }
  rows.sort((a, b) => b.at - a.at);
  return { v: 1, rows: rows.slice(0, OFFICE_MAX) };
}
/* 같은 봇, 같은 종류, 같은 끝 시각은 한 번만 적는다. 바뀌었으면 새 장부를, 그대로면 받은 장부를 돌려준다 */
export function officeLedgerAdd(ledger, row, now = Date.now()) {
  const cur = officeLedgerRead(ledger, now);
  const one = officeLedgerRead({ rows: [row] }, now).rows[0];
  if (!one) return cur;
  if (one.k !== 'lv' && cur.rows.some(r => r.b === one.b && r.k === one.k && r.at === one.at)) return cur;
  return officeLedgerRead({ rows: [one, ...cur.rows] }, now);
}

/* ── 친구의 한마디(4-3). 그 친구의 말버릇으로(캐릭터 바이블 정본), 수와 때는 봇이 실제로 한 것 그대로 ── */
const LV_SAY = Object.freeze({
  guest: ['응! 월요일 아침에 같이 몰아서 하자!', '좋아! 매일 밤 같이 챙길게!', '우와, 하루 세 번이나? 같이 신나게 해 보자!'],
  money: ['월요일 아침에 천천히 모아서 볼게요. 괜찮아요.', '매일 밤 차분히 맞춰 둘게요.', '하루 세 번 챙길게요. 그래도 밤 11시엔 꼭 쉬어요.'],
  mkt: ['음… 월요일에 한 번이면 충분하지. 대신 제대로 볼게.', '매일 밤 둘러볼게. 볼 만한 것만 골라 줄게.', '후후, 하루 세 번? 좋아, 하나하나 다듬어 둘게.'],
  design: ['저… 월요일 아침에 모아서 볼게요. 꼼꼼히 볼게요.', '네, 네! 그날 것은 그날 밤에 볼게요.', '하, 할 수 있어요! 나오면 바로 볼게요.'],
  grant: ['실험 12호, 절전 모드! 월요일 아침에 몰아서 스캔할게!', '삐빅! 매일 밤 스캔 모드 개시!', '삐빅! 하루 세 번 출동! 하나도 안 놓칠게!'],
});
function lvSay(b, v, time) {
  if (b === 'guard') {
    const t = timeWords(time);
    return v === 2 ? '한 시간마다 살피겠습니다. 멈추면 바로 알려 드리죠.' : v === 1 ? `${wa(t)} 켜실 때 확인하겠습니다.` : `하루 한 번으로 정리해 두었습니다. ${t}에 뵙죠.`;
  }
  return LV_SAY[b]?.[v] || '';
}
const SAY = Object.freeze({
  work: { guest: '오! 지금 같이 보는 중이야. 조금만 기다려 줘!', money: '지금 맞춰 보는 중이에요. 금방 끝나요.', mkt: '음… 지금 둘러보는 중이야.', design: '저… 지금 보고 있어요. 조금만요.', grant: '스캔! 지금 훑는 중!', guard: '지금 확인하는 중입니다.' },
  miss: { guest: '어? 이번엔 다 못 봤어. 다음에 다시 볼게!', money: '이번엔 다 확인하지 못했어요. 다음에 다시 볼게요.', mkt: '음… 이번엔 다 못 봤어. 다시 볼게.', design: '앗… 이번엔 다 못 봤어요. 다시 볼게요.', grant: '삐빅… 연결 실패! 다음에 재접속!', guard: '이번에는 다 확인하지 못했습니다. 다음 회차에 다시 보겠습니다.' },
  off: { guest: '지금은 쉬는 중이야. 일이 생기면 바로 올릴게!', money: '지금은 쉬어요. 일이 생기면 올려 둘게요.', mkt: '음… 지금은 볼 게 없네.', design: '저… 아직 맡은 일이 없어서 그림 연습하고 있어요.', grant: '절전 모드… 켜 주면 바로 출동!', guard: '매일 점검이 꺼져 있습니다. 켜시면 다시 살피겠습니다.' },
  done: { guest: '다 봤어! 지금은 올릴 게 없어!', money: '다 맞춰 봤어요. 지금은 괜찮아요.', mkt: '후후, 다 봤어. 지금은 조용해.', design: '다, 다 봤어요! 지금은 손볼 게 없어요.', grant: '스캔 완료! 지금은 새 소식 없음!', guard: '확인했습니다. 모두 괜찮습니다.' },
  // 끝냈지만 넘겨 두신 것이나 볼 수 없는 것이 있다. 올린 일이 없다고만 하고 모두 괜찮다고 하지 않는다
  plain: { guest: '다 봤어! 지금은 올릴 게 없어!', money: '다 맞춰 봤어요. 지금은 올릴 것이 없어요.', mkt: '후후, 다 봤어. 지금은 올릴 게 없어.', design: '다, 다 봤어요! 지금은 올릴 게 없어요.', grant: '스캔 완료! 지금은 올릴 소식 없음!', guard: '확인했습니다. 지금은 올릴 것이 없습니다.' },
});
function stateSay(b, st) {
  const n = st.n;
  if (st.state === 'check') {
    return { guest: `오늘 목록에 ${n}가지 올려 뒀어! 같이 보자!`, money: `오늘 목록에 ${n}가지 올려 두었어요. 천천히 같이 봐요.`, mkt: `후후, 오늘 목록에 ${n}가지 올려 뒀어.`,
      design: `저기… ${n}가지 골라서 올려 뒀어요.`, grant: `삐빅! ${n}가지 발견! 오늘 목록에 올려 뒀어!`, guard: `오늘 목록에 ${n}가지 올려 두었습니다.` }[b];
  }
  if (st.state === 'rest') {
    const w = st.nextWords;
    return { guest: w ? `${w}에 다시 볼게!` : '조금 쉬었다 볼게!', money: w ? `${w}에 다시 맞춰 볼게요.` : '조금 쉬었다 볼게요.', mkt: w ? `${w}에 다시 둘러볼게.` : '조금 쉬었다 볼게.',
      design: w ? `${w}에 다시 볼게요.` : '조금만 쉬었다 볼게요.', grant: w ? `충전 중… ${w}에 재접속!` : '충전 중… 곧 재접속!', guard: w ? `${w}에 다시 살피겠습니다.` : '곧 다시 살피겠습니다.' }[b];
  }
  return SAY[st.state === 'done' && st.plain ? 'plain' : st.state]?.[b] || SAY.done[b];
}

/* ── 상태(4-3). 위에서부터 먼저 맞는 것: 일하는 중, 확인하지 못함, 확인할 것, 꺼짐, 쉬는 중, 끝냄 ── */
export const STATES = Object.freeze(['work', 'miss', 'check', 'off', 'rest', 'done']);
/* 읽지 못한 원천이 걸치는 봇. 그 원천의 줄을 받을 수 있는 봇을 모두 적는다(checkBot, queueBot, opsBot, collectBot, setupBot과 같다. 카본 검수 D3) */
const SRC_BOTS = Object.freeze({ check: ['guard', 'guest', 'mkt', 'grant'], queue: ['guest', 'guard', 'grant', 'mkt'], ops: ['guest', 'money', 'mkt', 'grant', 'guard'], collect: ['grant', 'mkt'], setup: ['grant', 'guard', 'guest', 'mkt'] });
const COLLECT_RUN = new Set(['running', 'queued']);
/* 그 봇에 걸린 정해진 일(4-3의 표): 매일 점검(봇마다 그 단계, 회계는 점검이 함께 새로 읽는 가게 업무), 지원사업 찾기, 자료 모으기, 솔리오 표준의 기능(std는 봇마다 그 기능들의 때를 준다. solio-std-view.mjs의 stdSources) */
function sourcesOf(b, { guard, grant, collect, std }) {
  const out = std ? [...std(b)] : [];
  const daily = isObj(guard) && guard.on === true;
  // 더하는 회차는 점검 봇의 줄만 다시 읽는다. 다른 봇의 다음 때는 정한 시각 회차의 때다(slotNext를 주지 않은 호출은 next를 그대로 쓴다. Fable 검수 F2)
  const slotNext = isObj(guard) && Object.hasOwn(guard, 'slotNext') ? guard.slotNext : guard?.next;
  if (daily && b !== 'design') out.push({ kind: 'daily', next: num(b === 'guard' ? guard.next : slotNext), last: num(guard.last), extra: b === 'guard' ? num(guard.extraLast) : null });
  if (b === 'grant' && isObj(grant) && grant.ok === true && grant.open === true && grant.on === true) {
    const next = Date.parse(str(grant.next)), last = Date.parse(str(grant.lastAt)), later = Date.parse(str(grant.later));
    out.push({ kind: 'grant', next: Number.isFinite(later) ? later : Number.isFinite(next) ? next : null, last: Number.isFinite(last) ? last : null, held: Number.isFinite(later), run: grant.running === true, fail: grant.failed === true });
  }
  if ((b === 'grant' || b === 'mkt') && isObj(collect) && collect.ok !== false && collect.on === true) {
    for (const e of Array.isArray(collect.engines) ? collect.engines : []) {
      if (!isObj(e) || collectBot(e.feature) !== b || e.state === 'off') continue;
      out.push({ kind: 'collect', next: num(e.nextAt), last: num(e.lastDoneAt), run: COLLECT_RUN.has(e.state), fail: e.state === 'failed' });
    }
  }
  return out;
}
/* 봇 하나의 상태. tally는 오늘 목록이 낸 봇마다의 수, run은 지금 도는 매일 점검의 단계 봇이다 */
export function botState(b, { tally = null, guard = null, grant = null, collect = null, std = null, run = null, now = Date.now() } = {}) {
  const t = isObj(tally?.bots?.[b]) ? tally.bots[b] : { m: 0, k: 0, miss: 0, failed: 0 };
  const srcs = sourcesOf(b, { guard, grant, collect, std });
  const lasts = srcs.flatMap(s => [s.last, s.extra]).filter(x => x != null && x > 0 && x <= now + SKEW);
  const last = lasts.length ? Math.max(...lasts) : null;
  const nexts = srcs.map(s => s.next).filter(x => x != null && x > now);
  const next = nexts.length ? Math.min(...nexts) : null;
  const base = { n: t.m, k: t.k, last, next, nextWords: next ? clockAhead(next, now) : '', lastWords: last ? clockWords(last, now) : '' };
  const working = (isObj(run) && (run.bot === b || (b === 'guard' && run.extra === true))) || srcs.some(s => s.run === true);
  if (working) return { ...base, state: 'work' };
  const failedSrc = Array.isArray(tally?.failedSrc) ? tally.failedSrc : [];
  // 판을 읽지 못한 원천의 봇은 끝냈다고 말하지 않는다: 지원사업 찾기 판(기획 봇), 자료 모으기 판(기획 봇과 마케팅 봇)(카본 검수 D3)
  const unread = (b === 'grant' && isObj(grant) && grant.ok !== true) || ((b === 'grant' || b === 'mkt') && isObj(collect) && collect.ok === false);
  if (unread || t.miss > 0 || t.failed > 0 || srcs.some(s => s.fail === true) || failedSrc.some(s => SRC_BOTS[s]?.includes(b))) return { ...base, state: 'miss' };
  if (t.m > 0) return { ...base, state: 'check' };
  if (!srcs.length) return { ...base, state: 'off' };
  if (next != null && (last == null || srcs.some(s => s.held === true))) return { ...base, state: 'rest' };
  if (last != null) return { ...base, state: 'done', just: now - last < JUST_MS, plain: t.held > 0 || srcs.some(s => s.well === false) };
  return { ...base, state: 'rest' };
}
/* 앞으로 올 때: 「오늘 밤 11시」, 「내일 아침 7시」, 「12월 22일 오전 7시」 */
export function clockAhead(at, now) {
  const d = new Date(at), n = new Date(now);
  const day = (x, y) => x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
  const tm = timeWords(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  if (day(d, n)) return `오늘 ${tm}`;
  const t1 = new Date(now); t1.setDate(t1.getDate() + 1);
  if (day(d, t1)) return `내일 ${tm}`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${tm}`;
}
const STATE_WORD = Object.freeze({ work: '일하는 중', miss: '확인하지 못함', off: '정해진 일 없음', done: '끝냄' });
/* 디자인 봇은 꺼 둔 것이 아니라 아직 정해진 일이 없다. 모루는 자지 않고 자리에서 그림을 연습한다 */
const PRACTICE = '연습 중';
const practicing = (b, state) => b === 'design' && state === 'off';
export const dozing = (b, state) => state === 'rest' || (state === 'off' && !practicing(b, state));
export function stateWord(st, b = null) {
  if (practicing(b, st.state)) return PRACTICE;
  if (st.state === 'check') return `확인할 것 ${st.n}`;
  if (st.state === 'rest') return st.nextWords || '쉬는 중';
  return STATE_WORD[st.state] || '';
}
/* 표정. 업무 강도를 막 바꾼 봇은 6초 동안 그 강도의 표정이다 */
export function faceOf(b, st, say = null, now = Date.now()) {
  const p = PAL[b];
  if (isObj(say) && say.b === b && now - say.at < SAY_MS) return p.lv[lvOf(say.v)];
  if (st.state === 'work') return p.work;
  if (st.state === 'check' || st.state === 'miss') return 3;
  if (dozing(b, st.state)) return 4;
  if (st.state === 'done' && st.just) return 2;
  return 1;
}
export function sayOf(b, st, say = null, { time = '23:00', now = Date.now() } = {}) {
  if (isObj(say) && say.b === b && now - say.at < SAY_MS) return lvSay(b, lvOf(say.v), time);
  return stateSay(b, st);
}

/* ── 일지(4-4): 사무실 일지 장부와 알림 기록을 합친다 ── */
const pad = n => String(n).padStart(2, '0');
const dayStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
function dayName(at, now) {
  // 서머타임이 바뀌는 날은 하루가 23시간이나 25시간이라 날 수를 반올림한다(카본 검수 D6)
  const d = Math.round((dayStart(now) - dayStart(at)) / 864e5);
  if (d <= 0) return '오늘';
  if (d === 1) return '어제';
  const x = new Date(at);
  return `${x.getMonth() + 1}월 ${x.getDate()}일`;
}
/* 업무 강도를 바꾼 글. 일지와 되돌리기 알림이 함께 쓴다 */
export const lvChangeText = (p, n) => `업무 강도를 ${LV_NAMES[lvOf(p)]}에서 ${ro(LV_NAMES[lvOf(n)])} ${lvOf(n) > lvOf(p) ? '올렸습니다.' : '내렸습니다.'}`;
/* 매일 점검 줄은 정한 시각 회차와 사람이 누른 점검을 함께 적으므로 시각을 말하지 않는다. 줄 앞의 때가 그 회차가 끝난 때다 */
function journalText(r) {
  const put = r.n > 0 ? ` 오늘 목록에 ${r.n}가지를 올렸습니다.` : '';
  switch (r.k) {
    case 'check': return `매일 점검에서 살폈습니다.${put}`;
    case 'check-fail': return '매일 점검에서 다 확인하지 못했습니다. 다음 회차에 다시 봅니다.';
    case 'extra': return `더 자주 하는 점검에서 살폈습니다.${put}`;
    case 'extra-fail': return '더 자주 하는 점검에서 다 확인하지 못했습니다. 다음 회차에 다시 봅니다.';
    case 'grant': return `새 지원사업 공고를 찾아봤습니다.${put}`;
    case 'grant-fail': return '지원사업 공고를 읽지 못했습니다. 다음 차례에 다시 찾아봅니다.';
    case 'collect': return '자료를 모았습니다.';
    case 'collect-fail': return '자료를 모으지 못했습니다. 다음 차례에 다시 모읍니다.';
    case 'calls': return callsJournalText(r.n);
    case 'lv': return lvChangeText(r.p, r.n);
    default: return '';
  }
}
/* 알림 장면의 줄 가운데 일지에 들 것: 때가 바르고, 지난 7일 안이며, 이 PC 시계보다 앞서지 않은 것(일지 장부를 읽을 때와 같다. 카본 검수 D6) */
const toldRows = (inbox, now) => (Array.isArray(inbox) ? inbox : []).filter(r => isObj(r) && num(r.at) != null && r.at > 0 && r.at <= now + SKEW && now - r.at < OFFICE_KEEP_MS && Number.isFinite(new Date(r.at).getTime()));
/* 그 봇의 지난 7일 일지. 새것부터, 날로 묶는다. inbox는 알림 장면의 줄({ key, at, say, fresh })이다 */
export function journalOf(b, { ledger = null, inbox = [], time = '23:00', now = Date.now() } = {}) {
  const own = officeLedgerRead(ledger, now).rows.filter(r => r.b === b).map(r => ({ key: `o:${r.k}:${r.at}`, at: r.at, text: journalText(r), fresh: false }));
  const told = toldRows(inbox, now).filter(r => inboxBot(r.key) === b)
    .map(r => ({ key: `i:${r.key}`, inbox: r.key, at: r.at, text: flat(r.say), fresh: r.fresh === true }));
  const rows = [...own, ...told].filter(r => r.text).sort((x, y) => y.at - x.at || (x.key < y.key ? -1 : 1)).slice(0, 40);
  const groups = [];
  for (const r of rows) {
    const d = new Date(r.at), day = dayName(r.at, now), row = { ...r, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
    const g = groups.at(-1);
    if (g && g.day === day) g.rows.push(row); else groups.push({ day, rows: [row] });
  }
  return groups;
}

/* ── 업무 강도 칸(6-1, 6-2) ──
   돌려주는 것: { cur, cells: [{ v, name, when, can, why }], locked: { why, act } | null, note }. cur는 지금 실제로 도는 칸이다 */
const KST_OFFSET = -540;
const LOCKED = Object.freeze({
  later: '정해진 때에 하는 일이 생기면 업무 강도를 고르실 수 있습니다.',
  daily: '정해진 때에 알아서 일합니다. 업무 강도는 아직 고르실 수 없습니다.',
  guardOff: '매일 점검이 꺼져 있습니다.',
  wait: '확인하는 중입니다.',
  fail: '지금은 불러오지 못했습니다.',
  closed: '아직 이 계정에서 쓸 수 없습니다.',
  grantOff: '내 가게에서 지원사업 찾기를 켜면 고를 수 있습니다.',
});
/* 요금제가 막은 칸의 까닭과 요금제를 낮춘 뒤의 알림. 「여기까지」 대신 요금제의 끝 칸 이름을 말한다(카본 검수 D4) */
const topWhy = name => `지금 요금제에서는 ${name}까지 고르실 수 있습니다.`;
const loweredNote = name => `요금제를 바꿔 지금은 ${name}까지 돕니다. 요금제가 다시 오르면 고르신 칸으로 돌아갑니다.`;
export const allLockedWords = () => [...Object.values(LOCKED), ...LV_NAMES.map(topWhy), ...LV_NAMES.map(loweredNote)];
export function levelOf(b, { guard = null, grant = null, busy = false, tz = new Date().getTimezoneOffset() } = {}) {
  const cells = (when, can = () => true, why = '') => [0, 1, 2].map(v => ({ v, name: LV_NAMES[v], when: when(v), can: can(v), why: can(v) ? '' : why }));
  if (b === 'guard') {
    const time = str(guard?.time) || '23:00';
    const cur = lvOf(guard?.lv);
    if (!isObj(guard) || guard.on !== true) return { cur, cells: cells(v => guardWhen(v, time, guard?.slow === true), () => false, LOCKED.guardOff), locked: { why: LOCKED.guardOff, act: { label: '매일 점검 켜기', go: 'settings' } }, note: '' };
    return { cur, cells: cells(v => guardWhen(v, time, guard.slow === true)), locked: null, note: '' };
  }
  if (b === 'grant') {
    const kst = tz !== KST_OFFSET ? '한국 시각으로 ' : '';
    const when = v => `${kst}${grantWhen(v)}`;
    const s = grant;
    const want = Number.isInteger(s?.want) && s.want >= 1 && s.want <= 3 ? s.want - 1 : null;
    const run = Number.isInteger(s?.level) && s.level >= 1 && s.level <= 3 ? s.level - 1 : 0;
    // wait: 서버의 답을 기다리는 잠깐의 잠금(고른 직후, 켜자마자). 뷰는 이 잠금 동안에도 고른 칸으로 초점을 옮긴다
    const lock = (why, act = null, cur = want ?? run) => ({ cur, cells: cells(when, () => false, why), locked: { why, act, ...(why === LOCKED.wait ? { wait: true } : {}) }, note: '' });
    if (!isObj(s)) return lock(LOCKED.wait);
    if (s.ok !== true) return lock(LOCKED.fail);
    if (s.known !== true) return lock(LOCKED.wait);
    if (s.open !== true) return lock(busy ? LOCKED.daily : LOCKED.closed);
    if (s.on !== true) return lock(LOCKED.grantOff, { label: '내 가게에서 켜기', go: 'setup' });
    const top = Number.isInteger(s.top) && s.top >= 1 && s.top <= 3 ? s.top : 1;
    const end = LV_NAMES[top - 1];
    return { cur: Math.min(run, top - 1), cells: cells(when, v => v + 1 <= top, topWhy(end)), locked: null, note: want != null && want + 1 > top ? loweredNote(end) : '' };
  }
  // busy: 매일 점검이나 자료 모으기가 이 봇의 일을 이미 하고 있다. 다음 차례를 알려 준 바로 아래에서 정해진 일이 아직 없다고 말하지 않는다(Fable 검수 F3)
  const why = busy ? LOCKED.daily : LOCKED.later;
  return { cur: 0, cells: cells(() => '', () => false, why), locked: { why, act: null }, note: '' };
}

/* ── 사무실 장면(4-1) ──
   tally: 오늘 목록이 낸 봇마다의 수({ bots: { [봇]: { m, k, miss, failed, held, ids } }, total: { now, week, fine }, failedSrc }).
   guard: 매일 점검({ on, time, lv, next, last, extraLast }). grant: 지원사업 찾기 판. collect: 자료 모으기 판. run: 지금 도는 단계({ bot, extra, label }).
   ledger: 사무실 일지 장부. inbox: 알림 장면의 줄. dev: 개발판에서 본체가 넘긴 기능 목록(출시판과 「출시판으로 보기」에서는 쓰지 않는다).
   ui: { sel, narrow, open, say, toast, menu, release, bump, view } */
const STATE_LINE = Object.freeze({ work: '지금 일하는 중입니다.', miss: '지난 회차에서 다 확인하지 못했습니다.' });
function stateLine(b, st) {
  if (STATE_LINE[st.state]) return STATE_LINE[st.state];
  if (st.state === 'check') return `오늘 목록에 ${st.n}가지가 있습니다.`;
  if (st.state === 'off') return b === 'design' ? '아직 정해진 때에 하는 일이 없습니다.' : b === 'guard' ? '매일 점검이 꺼져 있습니다.' : '정해진 때에 하는 일이 꺼져 있습니다.';
  if (st.state === 'rest') return st.nextWords ? `${st.nextWords}에 다시 합니다.` : '다음 차례를 기다립니다.';
  return st.nextWords ? `${st.lastWords}에 끝냈습니다. 다음은 ${st.nextWords}입니다.` : `${st.lastWords}에 끝냈습니다.`;
}
/* 수는 지금 상태를 말한다(4-2). 지난 회차가 한 일의 수는 그때 적은 일지만 말한다. 줄 하나를 넘기면 여기 수는 바로 준다.
   did: 이 봇이 한 일이 있었는가(끝낸 때, 꺼 두기 전에 돈 매일 점검, 일지에 적은 일) */
function didLine(t, did) {
  const m = t?.m || 0, k = t?.k || 0;
  if (m && k) return `오늘 목록에 ${m}가지가 있고, ${k}가지는 괜찮습니다.`;
  if (m) return `오늘 목록에 ${m}가지가 있습니다.`;
  if (k) return `${k}가지는 괜찮습니다. 오늘 목록에 올린 일은 없습니다.`;
  return did ? '지금 오늘 목록에 올린 일은 없습니다.' : '아직 이 가게에서 한 일이 없습니다.';
}
/* 그 봇이 지금 오늘 목록에 올린 줄. 자세히의 「오늘 목록에 올린 일」과 오른쪽 클릭 메뉴의 「오늘 목록에서 보기」가 이 줄로 간다 */
const listedOf = t => (Array.isArray(t?.ids) ? t.ids : []).slice(0, 8).filter(isObj).map(x => ({ id: str(x.id), title: flat(x.title) })).filter(x => x.id && x.title);
export function officeScene({ tally = null, guard = null, grant = null, collect = null, std = null, run = null, ledger = null, inbox = [], dev = null, ui = {}, now = Date.now(), tz } = {}) {
  const u = isObj(ui) ? ui : {};
  const time = str(guard?.time) || '23:00';
  const ctx = { tally, guard, grant, collect, std, run, now };
  const states = Object.fromEntries(BOT_ORDER.map(b => [b, botState(b, ctx)]));
  const say = isObj(u.say) ? u.say : null;
  const levels = Object.fromEntries(BOT_ORDER.map(b => [b, levelOf(b, { guard, grant, busy: states[b].next != null || states[b].last != null, ...(tz === undefined ? {} : { tz }) })]));
  // 처음 열면 확인할 것이 가장 많은 봇, 모두 0이면 영업 봇
  const sel = isBot(u.sel) ? u.sel : BOT_ORDER.reduce((best, b) => (states[b].state === 'check' && states[b].n > (states[best].state === 'check' ? states[best].n : 0) ? b : best), 'guest');
  const rows = BOT_ORDER.map(b => {
    const st = states[b], f = faceOf(b, st, say, now);
    return { bot: b, name: BOTS[b].name, nick: PAL[b].nick, face: faceSrc(PAL[b].c, f), faceWord: `${PAL[b].nick}, ${FACE_WORD[f]}`, say: sayOf(b, st, say, { time, now }),
      state: st.state, n: st.n, word: stateWord(st, b), lv: levels[b].cur, locked: !!levels[b].locked, sel: b === sel };
  });
  const total = isObj(tally?.total) ? tally.total : null;
  // 머리는 지금 오늘 목록에 있는 봇의 일을 말한다. 없으면 숫자 문장을 쓰지 않고, 끝난 회차가 하나라도 있으면 올린 일이 없다고, 없으면 아직 확인한 것이 없다고 말한다(4-2)
  // 수는 오늘 화면의 머리와 같은 것을 쓴다: 오늘 하실 일(now)과 이번 주 안에 하실 일(week)
  const nowN = total?.now || 0, weekN = total?.week || 0, listed = nowN || weekN;
  // 한 일이 있었는가는 봇의 원천만이 아니라, 매일 점검을 꺼 두기 전에 돈 회차(꾸미기 봇은 매일 점검에 들지 않는다), 일지에 적은 일(강도를 바꾼 줄은 빼고),
  // 봇에 걸린 알림, 괜찮다고 본 것까지 본다. 꺼 둔 뒤에도 지난 일지가 남았는데 아직 한 일이 없다고 말하지 않는다(카본 검수 D1)
  const ledgerRows = officeLedgerRead(ledger, now).rows, dailyRan = (num(guard?.last) || 0) > 0;
  const told = new Set(toldRows(inbox, now).map(r => inboxBot(r.key)).filter(Boolean));
  const didOf = b => states[b].last != null || (b !== 'design' && dailyRan) || ledgerRows.some(r => r.b === b && r.k !== 'lv') || told.has(b);
  const head = !total ? '불러오는 중입니다' : nowN ? `오늘 하실 일 ${nowN}가지를 올려 두었습니다` : weekN ? `이번 주 안에 하실 일 ${weekN}가지를 올려 두었습니다` : (total.fine || 0) > 0 || BOT_ORDER.some(didOf) ? '지금 오늘 목록에 올린 일이 없습니다' : '아직 확인한 것이 없습니다';
  const st = states[sel], t = tally?.bots?.[sel] || null, f = faceOf(sel, st, say, now);
  const release = u.release === true || !isObj(dev);
  const mine = !release && isObj(dev?.bots?.[sel]) ? dev.bots[sel] : null;
  const level = levels[sel];
  const devLv = mine && Array.isArray(mine.lv) ? mine.lv : null;
  const detail = {
    bot: sel, name: BOTS[sel].name, nick: PAL[sel].nick, full: faceSrc(PAL[sel].c, f, true), inRoom: roomFace(PAL[sel].c, f), faceWord: `${PAL[sel].nick}, ${FACE_WORD[f]}`,
    state: st.state, stateLine: stateLine(sel, st), say: sayOf(sel, st, say, { time, now }),
    pub: mine && flat(mine.job) ? flat(mine.job) : BOTS[sel].pub, did: didLine(t, didOf(sel)),
    level: { ...level, cells: level.cells.map(c => ({ ...c, do: devLv && flat(devLv[c.v]) ? flat(devLv[c.v]) : '' })), bump: isObj(u.bump) && u.bump.b === sel ? u.bump.v : null },
    now: st.state !== 'work' ? '' : isObj(run) && (run.bot === sel || (sel === 'guard' && run.extra === true)) && flat(run.label) ? `지금 ${flat(run.label)} 차례입니다.` : '지금 일하는 중입니다.',
    listed: listedOf(t),
    journal: journalOf(sel, { ledger, inbox, time, now }),
    dev: mine ? { reads: (Array.isArray(mine.reads) ? mine.reads : []).map(flat).filter(Boolean), sees: flat(mine.sees),
      // 때가 업무 강도마다 다른 기능은 지금 고른 칸의 때를 쓴다
      caps: (Array.isArray(mine.caps) ? mine.caps : []).filter(isObj).map(c => ({ name: flat(c.name), when: Array.isArray(c.when) ? flat(c.when[lvOf(level.cur)]) : flat(c.when), where: flat(c.where) })).filter(c => c.name && c.when) } : null,
  };
  const d = new Date(now);
  return {
    date: `${d.getMonth() + 1}월 ${d.getDate()}일 ${['일', '월', '화', '수', '목', '금', '토'][d.getDay()]}요일`, head,
    stats: [{ k: 'now', label: '오늘 하실 일', n: nowN }, { k: 'week', label: '이번 주 안에', n: weekN }, { k: 'fine', label: '괜찮은 것', n: total?.fine || 0 }],
    rows, sel, detail, listed, view: u.view === 'room' ? 'room' : 'brief',
    narrow: u.narrow === true, open: u.narrow === true && u.open === true,
    toast: isObj(u.toast) && flat(u.toast.text) ? { text: flat(u.toast.text), undo: u.toast.undo === true } : null,
    // 오른쪽 클릭 메뉴: 그 봇이 오늘 목록에 올린 일이 있으면 「오늘 목록에서 보기」가 그 첫 줄로 간다(4-1)
    menu: isBot(u.menu) ? { bot: u.menu, level: levels[u.menu], first: listedOf(tally?.bots?.[u.menu])[0]?.id || null } : null,
    canRelease: isObj(dev), release: u.release === true,
  };
}
/* 사무실 화면의 붙박이 글. 뷰는 이 표와 장면의 글만 그린다. 기능 이름은 없다 */
export const OFFICE_TEXT = Object.freeze({
  list: '봇 여섯', detail: '자세히', back: '사무실',
  lv: '업무 강도', when: '일하는 때', does: '봇이 하는 일', sees: '보는 곳', reads: '읽는 내 가게 정보', readsNone: '읽지 않습니다', did: '지금',
  nowSec: '지금 하는 일', listed: '오늘 목록에 올린 일', journal: '일지', journalSub: '지난 7일', journalNone: '아직 적은 일지가 없습니다.',
  caps: '지원하는 기능', capsSub: '개발판에서만 보입니다',
  note: '봇에게 따로 시킬 일은 없습니다. 얼마나 자주 할지만 업무 강도로 고르시면, 봇이 내 가게 정보를 보고 알아서 하고 사장님이 보실 것만 오늘 목록에 올립니다.',
  dev: '개발판', toRelease: '출시판으로 보기', toDev: '개발판으로 보기', undo: '되돌리기', toList: '오늘 목록에서 보기',
  keys: 'J와 K로 봇을 고르고, 왼쪽과 오른쪽 화살표로 업무 강도를, V로 보기를 바꿉니다',
  views: '사무실 보기', brief: '간략히', room: '3D 사무실', stage: '봇 여섯이 일하는 사무실', put: '하실 일', more: '다른 메뉴', far: '전체 보기',
  keysRoom: '봇을 누르면 가까이 갑니다. J와 K로 봇을 고르고, V로 보기를 바꿉니다', keysNear: 'Esc로 사무실 전체를 봅니다. J와 K로 다른 봇에게 갑니다',
});
/* 화면 글 검사용(가운뎃점, 줄표) */
export const allOfficeStrings = () => [...Object.values(OFFICE_TEXT), ...Object.values(BOTS).flatMap(b => [b.name, b.pub]), ...Object.values(LV_SAY).flat(), ...Object.values(SAY).flatMap(o => Object.values(o)),
  ...allLockedWords(), ...GRANT_WHEN, ...Object.values(STATE_WORD), PRACTICE, ...Object.values(STATE_LINE)];
