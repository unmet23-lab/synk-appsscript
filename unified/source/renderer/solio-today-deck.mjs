/* 솔리오 「오늘」의 한 장씩 보기(2026-12-23 유호님 「마치 자동사냥하는것처럼 … 성취감이나 뿌듯함만 느낄수있으면」). DOM이 없다.
   오늘 목록(solio-today-list.mjs)이 지은 장면과 사무실 장면을 받아, 친구들이 준비한 일을 카드 한 장씩 내미는 하루의 차례를 짓는다.
   인사(hello), 한 장씩(card), 끝낸 순간(cheer), 다 끝낸 저녁(night)이고, 처음부터 할 일이 없으면 낮(day), 점검이 돌면 점검(run)이다.
   받은 문의 하나로 답장과 견적을 만드는 카드(ask)는 solio-today-ask.mjs가 짓고, 여기서는 언제 내밀지만 정한다: 처음 켠 날의 첫 카드이거나, 낮과 저녁에 사장님이 눌렀을 때이거나, 복사해 오신 문의가 들어왔을 때다.
   복사해 오신 문의는 하시던 자리를 적어 두고 먼저 내민 뒤, 마치면 그 자리로 돌아간다(caught, home).
   줄, 자세히, 단추와 그 일은 모두 오늘 목록의 것이다. 이 모듈은 어느 카드를 지금 내밀지와 친구의 말만 정한다.
   수와 말은 지금 들고 있는 값에서만 낸다. 하지 않은 일을 했다고 말하지 않고, 점수와 레벨과 출석은 두지 않는다.
   카드가 없어진 것만으로 끝냈다고 하지 않는다. 다른 방에서 취소하거나 날짜를 옮겨도 카드는 없어진다. 가게 장부의 셈이 늘었을 때만 끝낸 것이다(solio-today-done.mjs).
   선반의 물건은 사장님이 실제로 해낸 일의 날짜에서만 놓이고, 그 일이 지워지거나 되돌려지면 함께 걷힌다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { BOT_ORDER, PAL, faceSrc, isBot } from './solio-office-model.mjs';
import { countWords } from './solio-today-oneclick.mjs';
import { doneSince } from './solio-today-done.mjs';
import { replySay } from './solio-today-reply.mjs';

export const LOOK_KEY = 'synk.solio.today.look.';   // 한 장씩(deck)과 목록(list). 계정마다 고른 보기
export const DAY_KEY = 'synk.solio.today.day.';     // 오늘 하루의 기록: 인사를 했는지, 오늘 끝낸 일
export const KEEP_KEY = 'synk.solio.keeps.';        // 이 PC가 아는 처음 해낸 일의 날짜와, 이미 보여 드린 물건
export const DAY_MAX = 60;
export const HELLO_FIRST_MS = 900;
export const HELLO_BEAT_MS = 1500;
export const FIRST_BEAT_MS = 1150;
export const CHEER_MS = 1900;
export const CHEER_MONEY_MS = 2700;
export const KEEP_MS = 2900;
export const POKE_MS = 3800;
export const DONE_LINES = 4;
/* 앱을 켠 뒤 여러 곳을 다 읽기를 기다리는 때. 이만큼 지나면 모인 것부터 인사한다 */
export const BOOT_MS = 6000;
/* 끝낸 순간이 지나고 다음 카드가 뜬 뒤에도 되돌릴 틈을 남긴다 */
export const DECK_TOAST_MS = 10000;
/* 앱을 켜 둔 채 날이 바뀌었을 때, 이만큼 손대지 않았으면 그날의 인사부터 다시 한다. 자정을 넘겨 일하는 사람의 카드는 걷지 않는다 */
export const AWAY_MS = 2 * 36e5;
/* 되돌린 줄이 다시 서기를 기다리는 때 */
export const BACK_MS = 15e3;
/* 처음 켠 날에는 첫 문의를 받을 가게 본체가 설 때까지 조금 더 기다린다 */
export const BOOT_FIRST_MS = 20000;
export const lookOf = v => (v === 'list' ? 'list' : 'deck');

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const pad = n => String(n).padStart(2, '0');
export const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayWords = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(d)); return m ? `${+m[1]}년 ${+m[2]}월 ${+m[3]}일` : ''; };

/* ── 선반의 물건 여덟. 차례는 선반의 왼쪽부터다(블렌더 shelf.py ORDER). when은 그날이 어떤 날이었는지, how는 어떻게 하면 놓이는지 ── */
const keep = (id, thing, when, how) => Object.freeze({ id, thing, when, how });
export const KEEPS = Object.freeze([
  keep('reply', '편지', '첫 답장을 보낸 날', '첫 답장을 보내면'),
  keep('back', '새싹 화분', '손님이 다시 주문한 날', '손님이 다시 주문하면'),
  keep('quote', '견적서', '첫 견적을 보낸 날', '첫 견적을 보내면'),
  keep('hand', '선물 상자', '첫 주문을 건넨 날', '첫 주문을 건네면'),
  keep('paid', '저금통', '첫 입금을 받은 날', '첫 입금을 적으면'),
  keep('post', '확성기', '노야와 첫 일을 끝낸 날', '노야가 준비한 일을 끝내면'),
  keep('ten', '가게 종', '열 번째 주문을 받은 날', '열 번째 주문을 받으면'),
  keep('safe', '자물쇠', '내 PC 점검을 마친 날', '첫 점검을 마치면'),
]);
export const KEEP_IDS = Object.freeze(KEEPS.map(k => k.id));
/* 다음에 놓일 물건은 가까운 일부터 하나만 말한다 */
const NEXT_KEEP = Object.freeze(['safe', 'reply', 'quote', 'paid', 'hand', 'post', 'back', 'ten']);
/* 이 PC의 장부가 아는 것. 나머지는 가게 본체의 기록이 날짜를 안다 */
const LOCAL_KEEPS = Object.freeze(['reply', 'post', 'safe']);

/* ── 친구가 카드를 내밀 때의 말(친구의 말버릇, 캐릭터 정본) ──
   무엇을 준비했는지는 줄의 열쇠로 안다. 알아보지 못한 줄에는 그 친구의 두루 쓰는 말을 쓴다 */
const KIND = Object.freeze([
  [/^queue:replies$/, 'reply'], [/^queue:accounts$/, 'account'], [/^ops:order-mail-lost$/, 'cut'], [/^ops:day-hand-/, 'hand'], [/^ops:day-eve-/, 'eve'], [/^ops:day-(?:change|reply)-/, 'heard'], [/^ops:day-money-|^ops:money-/, 'paid'],
  [/^ops:tax-files$/, 'files'], [/^ops:tax-asks$/, 'asks'], [/^ops:tax-(?:vat|file)$/, 'vat'], [/^ops:tax-pay-/, 'pay'], [/^ops:tax-income-/, 'income'],
  [/^ops:tax-receipt-/, 'slip'], [/^ops:tax-wage-pay-/, 'wage'], [/^ops:tax-wage-/, 'staff'], [/^ops:tax-bill-list$/, 'bill'], [/^ops:tax-bill-cash$/, 'cashbill'], [/^ops:tax-bill-due-/, 'owed'],
  [/^ops:tax-year-hold-/, 'taxed'], [/^ops:tax-year-pre-/, 'pre'], [/^ops:tax-year-shop-/, 'report'], [/^ops:tax-year-short$/, 'short'], [/^ops:tax-year-rest-/, 'rest'],
  [/^ops:day-quiet-/, 'quiet'], [/^ops:day-send-/, 'send'], [/^ops:day-cash-/, 'cash'], [/^ops:day-job-/, 'job'], [/^ops:sales-balance-/, 'due'], [/^ops:sales-wait-/, 'slot'],
  [/^collect:/, 'found'], [/^check:/, 'look'], [/^setup:copy$/, 'copy'], [/^setup:/, 'setup'],
]);
export const kindOf = id => KIND.find(([re]) => re.test(str(id)))?.[1] || '';
const GIVE = Object.freeze({
  reply: { guest: n => replySay(n) },
  hand: { guest: () => '건넬 주문 챙겨 뒀어!' },
  eve: { guest: () => '곧 건넬 주문, 확인 글 써 뒀어!' },
  heard: { guest: () => '손님한테 답이 왔어!' },
  quiet: { guest: () => '답이 없는 손님이 있어. 같이 연락해 보자!' },
  send: { guest: () => '견적 다 만들어 뒀어! 보내기만 하면 돼!' },
  slot: { guest: () => '빈자리가 났어! 안내 글 써 뒀어!' },
  paid: { money: () => '받을 돈이 있어요. 같이 확인해요.' },
  due: { money: () => '남은 돈 안내, 써 두었어요.' },
  cash: { money: () => '나갈 돈을 미리 봐 두었어요.' },
  files: { money: () => '장부 파일을 같이 봐요.' },
  asks: { money: () => '모르는 거래만 모아 두었어요.' },
  vat: { money: () => '낼 부가세를 미리 세어 두었어요.' },
  pay: { money: () => '보낼 돈, 세금까지 떼어 보았어요.' },
  taxed: { money: () => '떼어 둔 세금을 낼 때예요.' },
  income: { money: () => '종합소득세를 미리 세어 두었어요.' },
  slip: { money: () => '영수증에서 읽은 것, 맞는지 봐 주세요.' },
  wage: { money: () => '직원 월급을 계산해 두었어요.' },
  staff: { money: () => '직원 일로 챙길 것을 모아 두었어요.' },
  bill: { money: () => '세금계산서 끊을 것을 모아 두었어요.' },
  cashbill: { money: () => '현금영수증 끊을 것을 찾아 두었어요.' },
  owed: { money: () => '아직 못 받은 돈을 찾아 두었어요.' },
  pre: { money: () => '미리 낼 세금을 챙겨 두었어요.' },
  report: { money: () => '신고에 적을 숫자를 세어 두었어요.' },
  short: { money: () => '통장이 빠듯해질 날을 미리 보았어요.' },
  rest: { money: () => '남은 세금이 있는지 같이 봐요.' },
  job: { guard: () => '오늘 하실 일을 챙겨 두었습니다.' },
  account: { guard: () => '다시 로그인할 곳이 있습니다.' },
  cut: { guest: () => '편지함이 잠겨서 못 읽고 있어!' },
  copy: { guest: () => '복사만 해 와! 답장은 내가 쓸게!' },
  found: { grant: () => '삐빅! 새 공고 찾았어!', mkt: () => '음… 볼 만한 게 있더라.' },
  look: { guard: () => '살펴보실 곳이 있습니다.', mkt: () => '음… 손볼 데가 하나 보여.', guest: () => '봐야 할 게 하나 있어!', grant: () => '삐빅! 확인할 것 발견!' },
  setup: { guard: () => '먼저 해 두면 좋은 일입니다.', grant: () => '이것부터 채우면 출발 준비 끝!', guest: () => '손님 편지는 내가 먼저 읽을게!' },
});
/* 오늘 하실 일은 없고 이번 주에 볼 것만 챙겨 둔 친구의 말. 카드는 내밀지 않는다 */
const WEEK = Object.freeze({
  guest: () => '이번 주에 챙길 것도 봐 뒀어!', money: () => '이번 주에 볼 돈도 적어 두었어요.', mkt: () => '음… 이번 주에 볼 것도 있어.', design: () => '저… 이번 주 것도 있어요.',
  grant: (n, kind) => (kind === 'found' ? `삐빅! 공고 ${n}개 찾아 뒀어! 이번 주에 보면 돼.` : '삐빅! 이번 주에 볼 것도 있어!'), guard: () => '이번 주에 살펴보실 것도 있습니다.',
});
const GIVE_ANY = Object.freeze({ guest: '챙겨 둔 게 있어!', money: '확인하실 게 있어요.', mkt: '음… 하나 챙겨 뒀어.', design: '저… 하나 해 봤어요.', grant: '삐빅! 하나 찾았어!', guard: '확인하실 것이 있습니다.' });
const GIVE_NEXT = Object.freeze({ guest: '다음은 이거야!', money: '이것도 같이 봐요.', mkt: '음… 이것도 있어.', design: '저… 이것도요.', grant: '다음 카드 나간다!', guard: '다음은 이것입니다.' });
const GIVE_LAST = Object.freeze({ guest: '이게 마지막이야!', money: '이것만 하면 끝이에요.', mkt: '후후, 마지막이네.', design: '마, 마지막이에요!', grant: '마지막 카드! 삐빅!', guard: '이것이 마지막입니다.' });
export const giveSay = (b, kind, n = 1) => GIVE[kind]?.[b]?.(n) || GIVE_ANY[b] || '';

/* 처음 켠 날의 첫인사. 여섯 친구가 무엇을 맡았는지 한 사람씩 말한다. 아직 정해진 일이 없는 모루는 그렇다고 말한다 */
const FIRST = Object.freeze({ guest: '손님 답장은 내가 써 둘게!', money: '돈 계산은 제가 해 둘게요.', mkt: '음… 홍보는 내가 살필게.', design: '저… 그림은 제가 그릴게요!', grant: '삐빅! 지원금은 내가 찾아!', guard: '저는 매일 점검을 맡습니다.' });
const FIRST_OFF = Object.freeze({ design: '저… 그림을 연습하고 있어요!' });
export const firstSay = (b, state) => (state === 'off' && FIRST_OFF[b]) || FIRST[b] || '';

/* 내밀 카드가 없는 친구를 불렀을 때의 대답. 하고 있지 않은 일을 한다고 말하지 않는다. 저녁에는 잠든 채로 웅얼거린다 */
const POKE = Object.freeze({
  guest: ['응! 나 불렀어?', '문의가 오면 바로 알려 줄게!'], money: ['네, 여기 있어요.', '받을 날이 되면 말씀드릴게요.'], mkt: ['음… 지켜보고 있어.', '후후, 급할 것 없어.'],
  design: ['네, 네! 부르셨어요?', '저… 여기 있어요.'], grant: ['삐빅! 비토 대기 중!', '삐빅! 스캔할 거 있어?'], guard: ['부르셨습니까.', '별일 없으면 쉬셔도 됩니다.'],
});
const NAP = Object.freeze({ guest: '음냐… 내일 봐…', money: '쿨… 푹 쉬세요…', mkt: '음… 조금만 더 잘래…', design: '저… 자고 있어요…', grant: '절전 모드… 삐…', guard: '내일 뵙겠습니다…' });
export const pokeSay = (b, i = 0, { night = false, state = '', week = 0, kind = '', first = false } = {}) => (night ? NAP[b] : first ? firstSay(b, state) : week ? WEEK[b]?.(week, kind) : (state === 'off' && FIRST_OFF[b]) || POKE[b]?.[Math.abs(Math.trunc(i)) % 2]) || '';

/* 끝냈을 때 그 친구의 한마디. 잇달아 같은 말을 하지 않게 차례로 돈다 */
const CHEER = Object.freeze({
  guest: ['우와, 하나 끝!', '응! 하나 끝났다!', '최고야! 벌써 끝났어!'],
  money: ['다 됐어요. 잘하셨어요.', '하나 끝났어요. 한결 가볍죠?', '맞춰 두었어요. 고마워요.'],
  mkt: ['후후, 됐네.', '음, 아주 좋아.', '후후, 하나 끝.'],
  design: ['다, 다 됐어요!', '고마워요! 예쁘게 됐어요!', '네, 네! 끝났어요!'],
  grant: ['삐빅! 하나 완료!', '임무 완료! 삐빅!', '스캔 종료! 완벽해!'],
  guard: ['끝났습니다. 든든하죠.', '확인했습니다.', '하나 마쳤습니다.'],
});
/* 몽글은 실제로 한 일(how)을 말한다. 무엇을 했는지 모르면 두루 쓰는 말이다 */
const CHEER_DID = Object.freeze({
  sent: ['보냈다! 최고야!', '응! 이제 손님도 안심이야!', '우와, 답장 하나 끝!'],
  send: ['보낸다! 최고야!', '응! 답장 나간다!', '우와, 답장 출발!'],   // 되돌릴 틈이 남아 있어 아직 보냈다고 하지 않는다
  hand: ['건넸다! 손님이 좋아하겠다!', '우와, 무사히 건넸다!'],
  again: ['다시 연락했다! 답이 오면 좋겠다!', '응! 잊지 않고 챙겼다!'],
  eve: ['약속 확인 끝! 든든하다!', '응! 이제 안 잊으실 거야!'],
  book: ['예약 확정! 우와!', '손님이 하기로 했다! 최고야!'],
});
/* 받은 돈이 늘었을 때. 몽글은 건네며 받았을 때만 함께 말한다 */
const CHEER_PAID = Object.freeze({ money: ['받았어요! 장부에도 적어 두었어요.', '들어왔어요. 잘하셨어요.'], guest: ['건넸다! 돈도 받았어!', '우와, 돈까지 받았다!'] });
const CHEER_LAST = Object.freeze({ guest: '다 끝났다! 고생했어!', money: '오늘 일은 다 끝났어요. 푹 쉬어요.', mkt: '후후, 다 끝났네. 쉬자.', design: '다 끝났어요! 고, 고생하셨어요!', grant: '전부 완료! 절전 모드 준비!', guard: '모두 마쳤습니다. 이제 쉬시죠.' });
export function cheerSay(b, i = 0, { paid = false, last = false, how = '' } = {}) {
  if (last) return CHEER_LAST[b] || '';
  const mine = b === 'guest', set = (paid && (!mine || how === 'hand') && CHEER_PAID[b]) || (mine && CHEER_DID[how]) || CHEER[b] || [''];
  return set[Math.abs(Math.trunc(i)) % set.length];
}

/* ── 하루의 기록 ── { v, d: 날, hi: 인사를 했는지, done: [{ k: 임자, b: 봇, t: 한 일, at }] }. 날이 바뀌면 새로 시작한다 */
export function dayRead(raw, now = Date.now()) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const d = dayOf(now);
  if (!isObj(v) || v.v !== 1 || v.d !== d) return { v: 1, d, hi: false, done: [] };
  const done = (Array.isArray(v.done) ? v.done : []).filter(x => isObj(x) && str(x.k) && isBot(x.b) && flat(x.t) && Number.isFinite(x.at)).slice(-DAY_MAX).map(x => ({ k: x.k.slice(0, 160), b: x.b, t: flat(x.t).slice(0, 80), at: x.at }));
  return { v: 1, d, hi: v.hi === true, done };
}
/* 이 PC가 아는 처음 해낸 일과 보여 드린 물건. seen이 없으면 이 PC에서 선반을 처음 여는 것이고, shop이 거짓이면 가게의 기록을 아직 한 번도 읽지 못한 것이다: 그때 이미 놓인 물건은 새로 놓이는 장면 없이 서 있다 */
export function keepRead(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const ok = isObj(v) && v.v === 1;
  const at = Object.fromEntries(LOCAL_KEEPS.filter(k => ok && DAY.test(str(v.at?.[k]))).map(k => [k, v.at[k]]));
  return { v: 1, at, seen: ok && Array.isArray(v.seen) ? KEEP_IDS.filter(k => v.seen.includes(k)) : null, shop: ok && v.shop === true };
}
/* 지금 선반에 놓일 물건. firsts는 가게 본체가 제 기록에서 센 날짜다 */
export function keepsOf(local, firsts) {
  const own = isObj(local) ? local : {}, shop = isObj(firsts) ? firsts : {};
  return KEEPS.map(k => ({ ...k, at: LOCAL_KEEPS.includes(k.id) ? str(own[k.id]) : str(shop[k.id]) })).filter(k => DAY.test(k.at));
}
const iga = w => { const c = w.charCodeAt(w.length - 1); return `${w}${c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가'}`; };
export const nextKeep = have => { const id = NEXT_KEEP.find(x => !have.some(k => k.id === x)), k = KEEPS.find(x => x.id === id); return k ? `${k.how} ${iga(k.thing)} 놓입니다.` : ''; };

/* ── 머리 글 ── */
export function helloHead(kind, n, now = Date.now()) {
  const N = countWords(n), h = new Date(now).getHours();
  if (kind === 'first') return { l1: '반갑습니다.', l2: '오늘부터 함께 일합니다.', sub: '받은 문의 하나만 넣어 보세요. 답장과 견적이 바로 나옵니다.' };
  if (kind === 'again') return { l1: '남은 일은', l2: `${N}입니다.` };
  if (kind === 'new') return { l1: '새로 들어온 일이', l2: `${N} 있습니다.` };
  if (kind === 'check') return { l1: '점검을 마쳤습니다.', l2: `${N}를 준비해 뒀습니다.` };
  return { l1: h >= 5 && h < 11 ? '좋은 아침입니다.' : h >= 11 && h < 17 ? '안녕하세요.' : '좋은 저녁입니다.', l2: `${N}를 준비해 뒀습니다.` };
}

/* 직접 하실 일이 먼저고 처음 한 번 할 일이 그다음이다. 누구에게나 서는 「처음 넣기」 줄(starting)은 맨 뒤에 선다: 처음 켠 날에는 가게 정보부터 채우신다 */
const lined = (sc, starting = null) => { const b = sc?.bands || {}, now = b.now?.rows || [], first = r => starting?.has(r.id) === true; return [...now.filter(r => !first(r)), ...(b.setup?.rows || []), ...now.filter(first)]; };
const botOfRow = r => (isBot(r?.friend?.bot) ? r.friend.bot : 'guard');
/* 품목이나 손님을 아는 일을 끝냈을 때 그 일의 이름. how는 누른 단추나 가게 장부가 말한, 실제로 한 일이다 */
const DID = Object.freeze({ sent: ' 견적 보내기', again: ' 다시 연락하기', eve: ' 확인 글 보내기', hand: ' 건네기', paid: ' 받은 돈 적기', book: ' 예약 확정하기', left: ' 그대로 두기' });
const didOf = (who, kind, how = '') => {
  const w = flat(who);
  if (kind === 'account') return w.endsWith('기') ? w : `${w} 확인하기`;   // 계정 줄의 이름은 이미 할 일이다
  return w + (kind === 'reply' ? (how === 'sent' || how === 'send' ? '에 답하기' : how === 'seen' ? ' 확인하기' : ' 챙기기') : DID[how] || ' 끝내기');
};
/* 품목이나 손님을 모르는 일을 확인만 했으면(「확인했어요」, 「봤어요」) 그 할 일을 했다고 하지 않는다: 「오픈소스 조사 다시 하기」는 「오픈소스 조사 확인하기」로,
   「김서연님 문의에 답하기」는 「김서연님 문의 확인하기」로 남는다. 할 일의 이름(「~기」)이 아닌 제목은 그대로 둔다 */
const seenOf = t => {
  const m = /(?:확인하|보|읽)기$/.test(t) ? null : /^(.+?)에?(?:\s+다시)?\s+(?:(\S{2,})하기|\S*기)$/.exec(t);
  return m ? `${m[1].replace(/님께(?=\s|$)/, '님')}${m[2] ? ' ' + m[2] : ''} 확인하기` : t;
};
const repliesIn = title => Number(/(\d+)건/.exec(str(title))?.[1]) || 1;
/* 문의 묶음을 말할 때 쓰는 값. 메일함이 센 것이 있으면 그것, 없으면 묶음의 이름에 적힌 수다 */
const mailOf = (mail, title) => (mail?.n > 0 ? mail : repliesIn(title));
/* 카드에서는 접어 두는 글: 묶음마다 붙는 건번호와, 어느 문의에나 서는 안내. 건번호는 「원래 화면에서 보기」에 있고 안내는 「더 하기」에서 편다 */
const REF_LINE = /^(?:건번호|자리번호) /, TIP_LINE = /^견적 비서에서 마지막으로 동기화한 메일입니다/;
/* 묶음에서 지금 펼친 가게 일은 품목 이름이 아니라 할 일로 부른다. 그 옆의 작은 때와 금액은 아래 표가 말한다 */
const plainAsk = (a, cur) => (a.key === cur && a.title ? { ...a, who: a.title, when: a.table.length ? '' : a.when } : REF_LINE.test(a.when) ? { ...a, when: '' } : a);
const plainAsks = t => (t.detail?.asks ? { ...t, detail: { ...t.detail, asks: t.detail.asks.map(a => plainAsk(a, t.detail.cur)) } } : t);
const nextSay = x => (x?.kind === 'soon' ? '잠시 뒤 다시 챙겨 두겠습니다.' : x?.kind === 'at' && flat(x.words) ? `${flat(x.words)} 다시 챙겨 두겠습니다.` : '');

/* 조정기. 오늘 목록의 조정기 옆에 서서, 그 장면(today)에서 지금 내밀 카드를 정한다.
   store, setTimer, render, account, now는 목록 조정기와 같은 것이다. run.list는 목록으로 바꿀 때 펼쳐 둔 자세히를 닫고, run.week는 이번 주 할 일을 펼친다.
   run.next는 복사해 오신 문의가 더 있으면 이어서 열고 참을 준다.
   ask는 첫 문의의 조정기(createTodayAskCtl)다. 없으면 그 길이 서지 않는다.
   mode: boot(다 읽기를 기다린다) → hello(인사) → go(한 장씩) → rest(다 끝났다). wait는 점검이 도는 동안, ask는 첫 문의를 넣는 동안이다 */
export function createTodayDeckCtl({ now = Date.now, store = null, setTimer = null, clearTimer = null, render = () => {}, account = () => null, reduced = () => false, ask = null, run = {} } = {}) {
  let gen = 0;
  const fresh = acct => ({ account: acct, gen: ++gen, look: null, once: false, touched: now(), day: null, keeps: null, mode: 'boot', since: now(), kind: '', cur: null, order: [], rows: [], beats: [], turns: [], beat: 0, mail: null, timer: null, cheer: null, round: 0, seq: 0,
    said: new Set(), sayFor: '', sayBot: '', first: true, got: null, opened: null, ended: null, keep: null, poke: null, asks: null, known: new Map(), due: 0, picked: null, back: null, late: false,
    shop: null, told: new Set(), counted: new Set(), settled: [], from: null });   // 앞 장면의 가게 일, 그 뒤로 이 화면에서 끝낸 일, 카드 번호를 나아가게 한 일, 다른 방에 있는 동안 끝난 일감, 복사해 오신 문의를 내밀기 전에 보시던 자리
  let st = fresh(null), disposed = false;
  const read = key => { try { return st.account ? store?.get?.(key + st.account) || null : null; } catch { return null; } };
  const write = (key, v) => { try { return !!st.account && store?.set?.(key + st.account, typeof v === 'string' ? v : JSON.stringify(v)) === true; } catch { return false; } };
  const drop = s => { if (s.timer != null) { try { clearTimer?.(s.timer); } catch { /* 없어도 된다 */ } s.timer = null; } };
  function after(ms, fn) {
    drop(st);
    if (typeof setTimer !== 'function') return;
    const mine = st;
    const t = setTimer(() => { if (mine.timer === t) mine.timer = null; if (st !== mine || disposed) return; fn(); render(); }, ms);
    mine.timer = t;
  }
  function sync() {
    const acct = account() || null;
    if (acct === st.account) return;
    drop(st);
    st = fresh(acct);
  }
  const look = () => (st.look ??= lookOf(read(LOOK_KEY)));
  /* 이번만 목록으로 보인다. 고른 보기로 적어 두지 않고, 오늘을 떠나거나 새 날이 오면 고른 보기로 돌아간다 */
  const listOnce = () => { if (look() !== 'list') Object.assign(st, { look: 'list', once: true }); };
  const lookBack = () => { if (st.once) Object.assign(st, { look: null, once: false }); };
  const day = () => { const d = dayOf(now()); if (!st.day || st.day.d !== d) st.day = dayRead(read(DAY_KEY), now()); return st.day; };
  const keeps = () => (st.keeps ??= keepRead(read(KEEP_KEY)));
  const saveDay = () => write(DAY_KEY, day());
  const saveKeeps = () => write(KEEP_KEY, keeps());

  /* ── 인사: 카드를 준비한 친구마다 한 번. 카드가 서는 차례 그대로다. 이번 주에 볼 것만 챙겨 둔 친구는 그 뒤에 카드 없이 한마디 한다.
     turns는 말하는 차례이고 앞의 beat개는 이미 말했다. 남은 차례는 그때그때 지금 있는 일로 다시 세운다. 말한 뒤에 맨 앞 카드가 바뀌어 할 말이 달라진 친구(밤새 온 문의가 늦게 도착했다)는
     다른 친구들의 첫마디 뒤에 한 번 더 말한다. say는 지금 할 말이고, said와 top은 말풍선에 마지막으로 선 말과 그때의 맨 앞 카드다. 말풍선에는 지금도 있는 일만 선다 ── */
  const spoke = b => st.turns.slice(0, st.beat).includes(b), allSpoke = () => st.beats.every(x => spoke(x.bot));
  function addBeats(rows) {
    const had = new Map(st.beats.map(x => [x.bot, x])), has = new Map();
    for (const b of new Set(rows.map(botOfRow))) {
      const mine = rows.filter(r => botOfRow(r) === b), kind = kindOf(mine[0].id);
      has.set(b, { ids: mine.map(r => r.id), week: 0, say: giveSay(b, kind, kind === 'reply' ? mailOf(st.mail, mine[0].title) : mine.length) });
    }
    for (const b of BOT_ORDER) {
      const ids = st.put?.[b]?.ids;
      if (Array.isArray(ids) && ids.length && !has.has(b)) has.set(b, { ids: [], week: ids.length, say: WEEK[b](ids.length, kindOf(ids[0].id)) });
    }
    for (const [b, x] of had) {
      const y = has.get(b);
      if (y?.ids.includes(x.top)) continue;
      // 말한 카드가 없어졌다. 다시 서면 새 일로 보고, 말하던 친구는 그 자리에서 고쳐 말한다
      x.top = '';
      if (y && b === st.turns[st.beat - 1]) x.said = '';
    }
    const pick = fn => [...has.keys()].filter(b => fn(b, has.get(b), had.get(b)));
    st.turns = [...st.turns.slice(0, st.beat), ...pick((b, x) => !x.week && !spoke(b)), ...pick((b, x, was) => !x.week && spoke(b) && was.said && x.ids[0] !== was.top && x.say !== was.said), ...pick((b, x) => x.week && !spoke(b))];
    st.beats = [...new Set(st.turns)].map(b => ({ bot: b, said: had.get(b)?.said || '', top: had.get(b)?.top || '', ...(has.get(b) || { ids: [], week: 0, say: '' }) }));
  }
  /* n번째 차례까지 말한다. 차례가 온 친구의 말풍선은 지금 할 말로 새로 선다 */
  function speak(n) {
    for (const b of st.turns.slice(st.beat, n)) { const x = st.beats.find(y => y.bot === b); if (x) x.said = ''; }
    st.beat = n;
  }
  function startHello(kind, rows) {
    Object.assign(st, { mode: 'hello', kind, cur: null, beat: 0, round: 0, counted: new Set(), poke: null, said: new Set(), sayFor: '', sayBot: '', beats: [], turns: [], late: false });
    if (kind === 'first') Object.assign(st, { beats: BOT_ORDER.map(b => ({ bot: b })), turns: [...BOT_ORDER] }); else addBeats(rows);
    if (reduced()) speak(st.turns.length); else after(HELLO_FIRST_MS, tick);
  }
  function tick() {
    if (st.mode !== 'hello' || st.beat >= st.turns.length) return;
    speak(st.beat + 1);
    if (st.beat < st.turns.length) after(st.kind === 'first' ? FIRST_BEAT_MS : HELLO_BEAT_MS, tick);
  }
  /* 듣는 사이에 일이 바뀐 인사를 이어 간다. 말하던 친구의 일이 없어졌으면 기다리지 않고 다음 친구가 말하고, 남은 차례가 없으면 시계를 거둔다. 부른 친구가 대답하는 동안에는 그 대답이 끝난 뒤에 잇는다 */
  function carryOn(rows) {
    addBeats(rows);
    if (reduced()) speak(st.turns.length);
    else if (st.poke) return;
    else if (st.beat >= st.turns.length) drop(st);
    else if (st.beat && !st.beats.find(x => x.bot === st.turns[st.beat - 1]).say) { drop(st); tick(); }
    else if (st.timer == null) after(HELLO_BEAT_MS, tick);
  }
  function go(id = null) {
    drop(st);
    Object.assign(st, { mode: 'go', cheer: null, keep: null, poke: null, cur: id && st.order.includes(id) ? id : st.order[0] || null });
    greeted();
  }
  const greeted = () => { const d = day(); if (!d.hi) { d.hi = true; saveDay(); } };
  function openAsk() {
    drop(st);
    Object.assign(st, { mode: 'ask', from: null, cheer: null, keep: null, poke: null, cur: null });
    greeted();
    ask.open();
  }
  /* 받은 문의 카드를 마쳤다. 복사해 오신 문의가 더 있으면 이어서 열고, 없으면 하시던 자리로 돌아간다.
     인사를 다 못 들으셨으면 다시 인사하고, 카드를 보셨으면 그 카드, 목록을 보셨으면 목록이다 */
  function home() { if (run.next?.() !== true) goBack(); }
  function goBack() {
    if (!st.from) return;
    const { mode, cur } = st.from;
    lookBack();
    Object.assign(st, { from: null, ...(mode === 'boot' || mode === 'hello' ? { mode: 'boot', since: now(), cur: null } : { mode, cur }) });
  }
  /* 앞 차례에서 그 카드까지 가운데 아직 남은 것의 수. 그 카드가 없어졌으면 그 자리에 이어 설 카드의 차례다 */
  const past = (was, id, left) => was.slice(0, was.indexOf(id) + 1).filter(x => left.includes(x)).length;
  /* 카드 더미의 차례. 한 장씩 보는 동안에는 보던 차례를 지키고, 새로 온 일은 지금 카드 바로 뒤에 끼운다(보던 카드의 번호가 뛰지 않게). 그 밖에는 목록의 차례다.
     누구에게나 서는 「처음 넣기」 카드(last)는 늦게 와도 맨 뒤에 선다 */
  function pile(was, ids, last = null) {
    if (st.mode !== 'go' || !was.length) return ids;
    const kept = was.filter(id => ids.includes(id)), at = past(was, st.cur, ids), come = ids.filter(id => !was.includes(id)), end = id => last?.has(id) === true;
    return [...kept.slice(0, at), ...come.filter(id => !end(id)), ...kept.slice(at), ...come.filter(end)];
  }
  /* 끝낸 카드 다음에 내밀 카드: 그 자리에 이어 선 것, 없으면 맨 앞에 남은 것 */
  const nextOf = (was, id, left) => left[past(was, id, left)] || left[0] || null;

  /* ── 끝낸 순간 ── */
  /* 처음 해낸 일이면 친구가 다 뛴 뒤에 선반으로 옮겨 가 물건이 놓인다(stage). 한 번에 처음이 둘이면(첫 답장으로 첫 견적을 보냈다) 하나씩 놓인다. 그 밖에는 바로 다음 카드다 */
  function endCheer() {
    const c = st.cheer, id = c?.keeps.find(x => !keeps().seen.includes(x));
    if (id) { c.stage = id; showKeep(id); after(KEEP_MS, endCheer); return; }
    st.cheer = null;
    home();
  }
  /* 다른 카드를 보는 사이에 앞의 일이 끝났다는 소식이 왔으면, 함께 기뻐한 뒤 보던 카드로 돌아간다(stay) */
  function cheer(more) {
    st.cheer = { key: ++st.seq, bot: 'guard', item: '', title: '', how: '', to: undefined, stay: st.mode === 'go' && st.cur !== more.item ? st.cur : null, say: '', from: st.got, money: null, keeps: [], stage: '', ...more };
    after(reduced() ? 1300 : CHEER_MS, endCheer);
  }
  /* 새로 놓일 물건들. 선반을 처음 여는 PC에서는 이미 해낸 일이 처음부터 놓여 있다. 되돌려 걷힌 물건은 다시 해냈을 때 다시 놓인다.
     known은 가게의 기록을 읽었는지다. 앱을 켜고 읽기 전에는 가게가 아는 물건이 없어 보일 뿐이라, 걷지도 새로 세지도 않는다 */
  function freshKeeps(have, known) {
    const k = keeps(), own = id => LOCAL_KEEPS.includes(id);
    if (!k.seen || (known && !k.shop)) { k.seen = have.map(x => x.id).filter(id => !k.seen || k.seen.includes(id) || !own(id)); k.shop = known; saveKeeps(); }
    const left = k.seen.filter(id => have.some(x => x.id === id) || (!known && !own(id)));
    if (left.length !== k.seen.length) { k.seen = left; saveKeeps(); }
    return have.map(x => x.id).filter(id => !k.seen.includes(id));
  }
  const showKeep = id => { const k = keeps(); if (!k.seen.includes(id)) { k.seen = KEEP_IDS.filter(x => x === id || k.seen.includes(x)); saveKeeps(); } };

  /* 사무실의 여섯 줄에 이 장면의 말과 몸짓을 얹어 방에 준다. quiet면 방이 스스로 소식을 말하거나 카드를 날리지 않는다 */
  function roomOf(office, { focus = null, act = null, eve = false, speak = undefined, listed = 0, quiet = true, rows: over = {} } = {}) {
    const by = Object.fromEntries((Array.isArray(office?.rows) ? office.rows : []).map(r => [r.bot, r])), sel = focus || 'guest';
    // 다가간 친구만 고른 이름표를 단다. 모두 함께 서는 인사와 낮과 저녁에는 고른 친구가 없다
    return { rows: BOT_ORDER.map(b => ({ bot: b, name: '', nick: PAL[b].nick, word: '', lv: 0, state: 'off', say: '', ...by[b], n: 0, ...(over[b] || {}), sel: b === focus })), sel, listed, focus, act, eve, speak, quiet };
  }

  /* 카드 한 장을 다 끝냈다. 끝낸 카드도 번호에 남는다 */
  const count = key => { st.round++; st.counted.add(key); };
  /* 그 일을 되돌렸다: 오늘 끝낸 일과 카드의 번호와, 이 일로 처음 놓인 물건을 거둔다 */
  function takeBack(key) {
    const d = day(), e = st.ended;
    if (d.done.some(x => x.k === key)) { d.done = d.done.filter(x => x.k !== key); saveDay(); }
    if (st.counted.delete(key)) st.round = Math.max(0, st.round - 1);
    if (e?.key === key) { for (const id of e.kept) delete keeps().at[id]; if (e.kept.length) saveKeeps(); st.ended = null; }
  }
  /* 다른 방에 다녀온 사이에 가게 장부에 적힌 일을 오늘 끝낸 일로 옮겨 적는다. 이 화면에서 누른 일은 finished가 이미 적었다(told).
     다른 방에서 되돌린 일은 거둔다. 돌려주는 것은 새로 적은 일들이다. gone은 앞 장면에 있다가 없어진 카드인지다 */
  function shopNews(next, gone) {
    if (!next || next === st.shop) return [];
    const { done, back } = doneSince(st.shop, next, st.told), went = new Set();
    st.shop = next; st.told = new Set();
    for (const key of back) takeBack(key);
    // 다 끝낸 저녁에 되돌린 일은 새로 들어온 일처럼 인사하지 않고 그 카드를 바로 내민다
    if (back.length && st.mode === 'rest') st.back = { id: next.jobs.get(back[0]).item, until: now() + BACK_MS };
    return done.map(j => {
      // 부르는 이름이 없는 일(여섯을 넘긴 줄, 돈 일정)은 카드가 다 끝났을 때만 카드의 이름으로 말한다
      const t = j.who ? didOf(j.who, kindOf(j.item), j.how) : (gone(j.item) && st.known.get(j.item)?.t) || '';
      note({ id: j.key, b: j.bot, t });
      if (st.mode === 'go' && gone(j.item) && !went.has(j.item)) { went.add(j.item); count(j.key); }
      return { ...j, t };
    }).filter(j => j.t);
  }

  /* 지금 카드가 묶음이면 그 안의 일들을 알아 둔다. 하나만 끝냈는지, 묶음을 다 끝냈는지 이것으로 안다. 묶음이 하나로 줄면 그 하나가 그대로 카드다 */
  function seeAsks(d) {
    if (d?.kind === 'reply') {
      st.asks = { id: d.id, list: d.asks.map(a => ({ key: a.key, who: a.who })) };
      // 다른 방에서 끝낸 소식에는 그 일의 열쇠만 있다
      for (const a of d.asks) st.known.set(a.key, { b: st.known.get(d.id)?.b || 'guard', who: a.who, in: d.id });
    } else if (d && st.asks?.id === d.id) st.asks = null;
  }

  /* 장면. today는 오늘 목록의 장면이고 again(id)은 그 카드를 고른 장면을 다시 짓는 길이다. 돌려주는 것은 { today, deck }.
     extra: { office: 사무실 장면, got: 이번 달 받은 돈, firsts: 처음 해낸 날들, checked: 끝까지 돈 점검의 때, loading, halted, ranOnce, next: 다음 점검 때,
       off: 오늘은 넘겨 내일 다시 설 일의 수, starting: 가게를 처음 켠 사람 누구에게나 서는 줄의 열쇠, askable: 첫 문의를 받을 가게 본체가 섰는지, web: 웹에서 넘어온 가게 정보가 있는지,
       mail: 받은 문의의 셈(solio-today-reply.mjs의 replyTally), reading: 앱을 켠 뒤 첫 메일을 아직 읽는 중인지,
       put: 친구마다 오늘 목록에 올린 줄({ [봇]: { ids: [{ id, title }] } }), inside(id): 그 줄이 든 묶음의 열쇠(문의나 계정이나 주문이 모여 한 줄이 됐을 때),
       shop: 지금 카드에 선 가게 일과 장부의 셈(solio-today-done.mjs의 판), row(id): 그 줄을 세운 점검의 열쇠, cleared(id, row): 가게 일이 아닌 그 줄이 할 일을 마쳐서 없어진 것인지 } */
  function scene(today, extra = {}, again = null) {
    sync();
    if (disposed || !st.account || !today) return { today, deck: null };
    for (const x of st.settled.splice(0)) if (dayOf(x.at) === dayOf(now())) finish({ item: x.item });
    const rows = lined(today, extra.starting), was = st.order, ids = pile(was, rows.map(r => r.id), extra.starting), n = rows.length;
    const got = Number.isSafeInteger(extra.got) ? extra.got : null, loading = extra.loading === true, failed = (today.foot?.failed || 0) > 0;
    // 끝까지 돈 점검이 있으면 그날로 자물쇠가 놓인다
    if (Number.isFinite(extra.checked) && extra.checked > 0 && !keeps().at.safe) { keeps().at.safe = dayOf(extra.checked); saveKeeps(); }
    // 카드에서 보낸 첫 답장은 메일이 정말 나간 뒤에 본체의 답장 장부가 날짜를 말한다
    if (!keeps().at.reply && DAY.test(str(extra.firsts?.reply))) { keeps().at.reply = extra.firsts.reply; saveKeeps(); }
    const have = keepsOf(keeps().at, extra.firsts), d = day();
    st.rows = rows; st.order = ids;
    if (!d.hi && now() - st.touched > AWAY_MS) { lookBack(); if (st.mode === 'go' && !st.cheer) Object.assign(st, { mode: 'boot', since: now(), cur: null, round: 0, counted: new Set(), opened: null, ended: null }); }
    st.put = extra.put || null; st.mail = extra.mail || null; st.askable = !!ask && extra.askable === true;
    // 다른 길에서 연 것이 이번 주의 줄이면 카드가 없으니 목록으로 보인다. 다른 방에 있는 동안 새로 온 줄도 지금 장면에서 안다
    if (st.picked) { if (today.bands.week.ids?.includes(st.picked)) listOnce(); st.picked = null; }
    // 하나만 남아 묶음이 풀리면 남은 그 일이 제 이름으로 선다(AI 계정 묶음)
    const lone = new Map(ids.map(id => [st.known.get(id)?.in, id]).filter(([g]) => g && !ids.includes(g)));
    // 묶음의 하나만 끝낸 줄 알았는데 소식과 함께 묶음이 없어졌다: 나머지도 다른 방에서 끝냈으니 카드 하나를 끝낸 것이다
    const e = st.ended, mine = e?.fresh ? e.item : '';
    if (mine) { e.fresh = false; if (!e.whole && !ids.includes(mine) && !lone.has(mine)) { e.whole = true; count(e.key); } }
    // 줄이 사라진 뒤에 끝났다는 소식이 와도 누가 준비한 무슨 일이었는지 안다
    if (st.known.size > 400) st.known.clear();
    for (const r of rows) st.known.set(r.id, { b: botOfRow(r), t: r.title, row: str(extra.row?.(r.id)) });
    seeAsks(today.detail);
    const news = shopNews(extra.shop || null, id => id !== mine && was.includes(id) && !ids.includes(id));
    const base = { gen: st.gen, look: look(), seg: LOOK_NAMES, date: today.date };
    if (base.look === 'list') {
      // 목록으로 보는 동안에도 새로 해낸 일의 물건은 한 장씩으로 돌아왔을 때 놓인다
      st.got = got; st.cheer = null; drop(st);
      if (st.mode === 'hello') st.mode = 'boot';
      return { today, deck: { ...base, phase: 'list' } };
    }

    // 줄이 묶음에 들어갔으면 그 묶음을, 묶음이 풀렸으면 남은 그 일을 따라간다
    const into = id => { const g = id && !ids.includes(id) && typeof extra.inside === 'function' ? extra.inside(id) : null; return ids.includes(g) ? g : lone.get(id) || id; };
    // 없어진 것을 보고 스스로 기뻐한 일은 소식이 뒤늦게 와도 두 번 기뻐하지 않는다(auto)
    const joy = (x, title = x.t) => { st.ended = { key: x.key, item: x.item, kept: [], whole: true, auto: true }; cheer({ bot: x.bot, item: x.item, title, how: x.how, say: cheerSay(x.bot, d.done.length, { last: n === 0, how: x.how }) }); };
    const o = st.opened;
    if (o) o.id = into(o.id);
    if (news.length && st.mode === 'go' && !st.cheer) {
      // 다른 방에서 가게 일을 끝내고 돌아왔다. 보던 카드의 일을 먼저 말한다
      const x = news.find(j => j.item === st.cur) || news[0];
      joy(x, news.length > 1 ? `${x.t} 외 ${countWords(news.length - 1)}` : x.t);
    } else if (o?.at && st.mode === 'go' && !st.cheer && !loading && !failed && !ids.includes(o.id)) {
      // 단추를 누른 카드가 없어졌다. 할 일을 마쳐서 없어진 것일 때만(점검이 괜찮다고 했다, 처음 안내를 마쳤다) 끝낸 것이다. 아니면 조용히 다음 카드로 간다
      const fine = now() - o.at < 60 * 60e3 && extra.cleared?.(o.id, o.row) === true;
      o.at = 0;
      if (fine) { note(o); count(o.id); joy({ key: o.id, item: o.id, bot: o.b, t: o.t, how: '' }); }
    }
    st.cur = into(st.cur);
    // 되돌린 줄이 돌아왔다. 본체가 다시 세울 때까지 잠깐 장면에 없었을 수 있다
    const bk = st.back;
    if (bk && ids.includes(into(bk.id))) { st.back = null; if (!st.cheer && (st.mode === 'go' || st.mode === 'rest')) Object.assign(st, { mode: 'go', cur: into(bk.id) }); } else if (bk && now() > bk.until) st.back = null;

    const running = today.phase === 'running', idle = !n && !st.cheer, boot = st.mode === 'boot';
    // 앱을 막 켰다. 여러 곳을 다 읽을 때까지 잠깐 기다렸다가 함께 인사한다
    // 처음 켠 날: 가게 정보가 비어 있고 직접 하실 일도 해낸 일도 없다(누구에게나 서는 「처음 넣기」는 세지 않는다). 가게 정보부터 적는 대신 받은 문의 하나를 먼저 넣어 보게 한다
    const real = today.bands.now?.rows?.some(r => !extra.starting?.has(r.id)) === true, blank = (boot || st.late) && !!ask && !extra.web && !real && ask.due(extra.firsts), newcomer = blank && rows.some(r => r.id === 'setup:canon');
    const limit = boot && newcomer && !st.askable ? BOOT_FIRST_MS : BOOT_MS, first = newcomer && st.askable, soon = now() - st.since < limit;
    // 메일을 읽는 중이면(reading) 밤새 온 문의까지 함께 인사하게 그 안에서만 기다린다. 더 걸리면 모인 것부터 인사하고, 늦게 온 문의는 그 인사에 끼어든다
    const early = boot && ((loading && (!n || soon)) || (extra.reading === true && soon));
    let phase;
    // 저절로 도는 점검은 준비된 카드를 기다리게 하지 않는다. 카드는 바로 내밀고 점검은 아래 상태줄이 말한다.
    // 내밀 카드가 아직 없거나, 다 끝낸 뒤에 다시 돌린 점검이면 끝날 때까지 점검하는 모습을 보인다
    if (st.mode === 'ask' && ask) phase = 'ask';
    else if (running && (idle || early || st.mode === 'rest' || st.mode === 'wait')) { phase = 'run'; st.cur = null; if (!boot) st.mode = 'wait'; }
    else if (early) phase = 'loading';
    else if (loading && idle && st.mode === 'go') phase = 'loading';
    else if (idle) { phase = d.done.length && !failed && extra.halted !== true ? 'night' : 'day'; st.mode = 'rest'; st.cur = null; }
    else {
      if (st.mode === 'rest') startHello(d.hi ? 'new' : 'day', rows);
      else if (st.mode === 'wait') startHello(d.hi ? 'check' : 'day', rows);
      else if (st.mode === 'boot') { startHello(first ? 'first' : d.hi ? 'again' : 'day', rows); st.late = !first && (newcomer || (blank && loading)); }
      // 가게 본체나 가게 정보가 인사보다 늦게 섰다. 아직 아무것도 누르지 않았으면 첫날의 인사로 바꾼다
      else if (st.mode === 'hello' && st.late && first) startHello('first', rows);
      // 거꾸로 첫날의 인사를 듣는 사이 직접 하실 일이 늦게 왔으면 그 일부터 보인다
      else if (st.mode === 'hello' && st.kind === 'first' && real) startHello(d.hi ? 'again' : 'day', rows);
      else if (st.mode === 'hello' && st.kind !== 'first') carryOn(rows);
      phase = st.mode === 'hello' ? 'hello' : st.cheer ? 'cheer' : 'card';
    }

    // 기다릴 때가 짧아지면(가게 본체가 섰다) 앞서 길게 잡아 둔 것도 줄인다
    if (early && (n || !loading)) { const due = st.since + limit + 30; if (st.timer == null || due < st.due) { st.due = due; after(due - now(), () => {}); } }

    // 끝낸 순간: 받은 돈이 늘었으면 그만큼 올라가고, 처음 해낸 일이면 물건이 놓인다. 다른 때에는 바로 놓는다
    const c = phase === 'cheer' ? st.cheer : null, k = freshKeeps(have, isObj(extra.firsts));
    if (c) {
      if (!c.money && got != null && c.from != null && got > c.from) {
        c.money = { from: c.from, to: got, add: got - c.from };
        if (CHEER_PAID[c.bot]) c.say = cheerSay(c.bot, d.done.length, { paid: true, last: n === 0, how: c.how });
        after(reduced() ? 1800 : CHEER_MONEY_MS, endCheer);
      }
      c.keeps = k;
      const here = into(c.stay || c.item);
      if (ids.includes(here)) st.cur = here; else { if (c.to === undefined) c.to = nextOf(was, here, ids); st.cur = ids.includes(c.to) ? c.to : ids[0] || null; }
    } else if (phase !== 'card' && phase !== 'loading') k.forEach(showKeep);
    st.got = c ? st.got : got;

    // 지금 내밀 카드. 목록이 고른 줄이 다르거나 좁은 판에서 자세히가 닫혀 있으면 그 카드로 다시 짓는다
    if (phase === 'card') {
      if (!ids.includes(st.cur)) st.cur = nextOf(was, st.cur, ids);
      if (typeof again === 'function' && (today.sel !== st.cur || !today.detail || (today.narrow && !today.open))) { today = again(st.cur) || today; seeAsks(today.detail); }
      today = plainAsks(today);
    }

    const shown = have.filter(x => keeps().seen.includes(x.id));
    const deck = { ...base, phase, eve: phase === 'night', head: null, hello: null, card: null, cheer: null, end: null, run: null, keep: null, ask: null,
      keeps: shown.map(x => ({ id: x.id, thing: x.thing, when: x.when, date: dayWords(x.at) })), nextKeep: nextKeep(shown), room: null };
    if (st.keep && (phase === 'card' || phase === 'cheer' || phase === 'ask' || !shown.some(x => x.id === st.keep))) st.keep = null;
    if (st.keep) deck.keep = deck.keeps.find(x => x.id === st.keep);
    const nOf = b => rows.filter(r => botOfRow(r) === b).length;
    // 못 보낸 답장이 뒤에 있어도, 카드에 선 문의가 그것일 때만 그렇게 말한다
    const mailHere = title => { const m = mailOf(st.mail, title); return isObj(m) && m.stuck && !today.detail?.fail ? { ...m, stuck: 0 } : m; };
    // 부른 친구의 대답. 이번 주에 볼 것을 챙겨 둔 친구는 그 말을 한다
    const poke = st.poke && !st.poke.on && ['hello', 'day', 'night'].includes(phase) ? st.poke : null, pokeIds = poke && Array.isArray(st.put?.[poke.bot]?.ids) ? st.put[poke.bot].ids : [];
    const poked = poke ? { act: { key: `poke:${poke.key}`, bot: poke.bot, clip: 'alert' }, speak: poke.bot, say: pokeSay(poke.bot, poke.key, { night: phase === 'night', state: extra.office?.rows?.find(r => r.bot === poke.bot)?.state || '', week: pokeIds.length, kind: kindOf(pokeIds[0]?.id), first: phase === 'hello' && st.kind === 'first' }) } : null;
    if (phase === 'hello') {
      const on = {}, lines = [], first = st.kind === 'first';
      let listed = 0;
      st.beats.forEach(x => {
        if (first) {
          const say = spoke(x.bot) ? firstSay(x.bot, extra.office?.rows?.find(r => r.bot === x.bot)?.state) : '';
          on[x.bot] = { state: say ? 'check' : 'done', plain: true, n: 0, say };
          if (say) lines.push({ bot: x.bot, nick: PAL[x.bot].nick, face: faceSrc(PAL[x.bot].c, 1), say });
          return;
        }
        const left = x.ids.length;
        if (!spoke(x.bot)) { on[x.bot] = { state: 'work', n: 0, say: '' }; return; }
        // 한 번 더 말할 차례를 기다리는 동안 말풍선은 앞에서 한 말 그대로다. 적힌 말은 바로 바뀐다
        if (x.say && !(x.said && st.turns.includes(x.bot, st.beat))) Object.assign(x, { said: x.say, top: x.ids[0] || '' });
        listed += left;
        on[x.bot] = { state: 'check', n: left, say: x.say && x.said };
        if (x.say) lines.push({ bot: x.bot, nick: PAL[x.bot].nick, face: faceSrc(PAL[x.bot].c, 1), say: x.say });
      });
      deck.head = helloHead(st.kind, n, now());
      deck.hello = { go: first ? '첫 문의 넣어 보기' : '하나씩 보기', ready: allSpoke(), n, lines };
      if (poked) on[poke.bot] = { ...on[poke.bot], say: poked.say };
      deck.room = roomOf(extra.office, { rows: on, quiet: false, listed, act: poked?.act || null, speak: poked?.speak || st.turns.slice(0, st.beat).findLast(b => on[b].say) || null });
    } else if (phase === 'card') {
      const row = rows.find(r => r.id === st.cur), b = botOfRow(row), at = ids.indexOf(st.cur), kind = kindOf(st.cur);
      if (st.sayFor !== st.cur) { if (st.sayBot) st.said.add(st.sayBot); st.first = !st.said.has(b); st.sayFor = st.cur; st.sayBot = b; }
      const say = n === 1 && st.round > 0 ? GIVE_LAST[b] : st.first ? giveSay(b, kind, kind === 'reply' ? mailHere(row.title) : nOf(b)) : GIVE_NEXT[b];
      deck.card = { id: st.cur, bot: b, nick: PAL[b].nick, at: st.round + at + 1, total: st.round + n, left: n - 1, prev: at > 0, next: at < n - 1, tip: TIP_LINE.test(str(today.detail?.note)) };
      deck.room = roomOf(extra.office, { focus: b, listed: n, act: st.poke?.on === st.cur ? { key: `poke:${st.poke.key}`, bot: b, clip: 'joy' } : { key: `give:${st.cur}:${st.round}`, bot: b, clip: 'alert' }, rows: { [b]: { state: 'check', say } } });
    } else if (phase === 'ask') {
      const a = ask.scene();
      deck.ask = a;
      if (!a.sample && (a.step === 'ready' || a.step === 'made')) deck.head = { l1: '받은 문의에', l2: '답장을 써 두었습니다.', sub: '' };
      deck.room = roomOf(extra.office, { focus: 'guest', listed: n, act: { key: `ask:${a.key}:${a.step}`, bot: 'guest', clip: a.clip }, rows: { guest: { state: a.work ? 'work' : 'check', say: a.say } } });
    } else if (phase === 'cheer') {
      const kp = deck.keeps.find(x => x.id === c.stage) || null;
      deck.cheer = { key: c.key, item: c.item, title: c.title, money: c.money ? { ...c.money, label: `${new Date(now()).getMonth() + 1}월에 받은 돈` } : null, keep: kp };
      deck.keep = kp;
      deck.room = roomOf(extra.office, { focus: kp ? null : c.bot, listed: n, act: { key: `cheer:${c.key}`, bot: c.bot, clip: 'joy' }, speak: kp ? null : c.bot, rows: { [c.bot]: { state: 'done', say: c.say } } });
    } else if (phase === 'night') {
      const list = d.done, top = list.slice(-DONE_LINES);
      deck.head = { l1: '오늘 할 일을', l2: '모두 마쳤습니다.', sub: extra.off > 0 ? `넘긴 ${countWords(extra.off)}는 내일 다시 올려 둡니다.` : nextSay(extra.next) };
      deck.end = { rows: top.map(x => ({ bot: x.b, nick: PAL[x.b].nick, face: faceSrc(PAL[x.b].c, 1), text: x.t })), more: list.length > top.length ? `그 밖에 ${list.length - top.length}가지` : '', week: today.bands.week.n, ask: st.askable };
      deck.room = roomOf(extra.office, { eve: true, speak: poked?.speak || null, rows: Object.fromEntries(BOT_ORDER.map(b => [b, { state: 'rest', say: poke?.bot === b ? poked.say : '' }])) });
    } else if (phase === 'day') {
      const calm = !failed && extra.halted !== true && extra.ranOnce !== false;
      deck.head = !calm ? { ...today.head } : extra.off > 0 ? { l1: '오늘 할 일을', l2: '모두 넘겼습니다.', sub: '내일 다시 올려 둡니다.' } : { l1: '오늘은 직접 하실 일이', l2: '없습니다.', sub: '새 일이 생기면 카드로 올려 둡니다.' };
      deck.end = { rows: [], more: '', week: today.bands.week.n, ask: st.askable };
      deck.room = roomOf(extra.office, { act: poked?.act || null, speak: poked?.speak || null, rows: poked ? { [poke.bot]: { say: poked.say } } : {} });
    } else {
      // 다 모으기 전에 센 수는 곧 바뀐다. 인사할 때 한 번만 말한다
      deck.head = phase === 'loading' ? { l1: '오늘 할 일을', l2: '모으는 중입니다.', sub: '' } : { ...today.head, sub: '' };
      deck.run = phase === 'run' ? today.foot?.progress || null : null;
      deck.room = roomOf(extra.office, { speak: null, rows: phase === 'loading' ? Object.fromEntries(BOT_ORDER.map(b => [b, { state: 'done', say: '' }])) : {} });
    }
    return { today, deck };
  }

  /* 오늘 끝낸 일로 적는다. 저녁에 이 기록을 읽는다 */
  function note({ id, b, t }) {
    const d = day(), text = flat(t);
    if (!id || !isBot(b) || !text) return;
    d.done = [...d.done.filter(x => x.k !== id), { k: id, b, t: text.slice(0, 80), at: now() }].slice(-DAY_MAX);
    saveDay();
  }
  function mark(id) { const k = keeps(); if (k.at[id]) return false; k.at[id] = dayOf(now()); saveKeeps(); return true; }
  /* 가게의 장부에는 없고 이 PC만 아는 처음: 정말 보낸 첫 답장과, 노야가 준비한 첫 일. 이번에 처음 적은 것만 돌려준다 */
  const keepOwn = (item, b, how) => [...(item === 'queue:replies' && how === 'sent' && mark('reply') ? ['reply'] : []), ...(b === 'mkt' && mark('post') ? ['post'] : [])];

  /* 일 하나를 끝냈다: 오늘 끝낸 일로 적고, 카드를 보는 중이면 함께 기뻐한다 */
  function finish({ item = '', owner = '', how = '' }) {
    // 묶음 안의 일을 다른 방에서 끝냈으면 그 묶음의 일로 읽는다
    const held = st.known.get(item)?.in;
    if (held) { owner = item; item = held; }
    const key = owner || item, row = st.known.get(key) || st.known.get(item), b = row?.b || 'guard', e = st.ended;
    st.told.add(key);
    // 줄이 사라진 것을 보고 이미 함께 기뻐했다. 이 PC만 아는 첫 물건만 더 챙긴다. 그사이 다시 선 일이면 새로 끝낸 것이다
    if (e?.auto && e.key === key && !(owner ? st.shop?.jobs.has(key) : st.order.includes(item))) { st.ended = { ...e, kept: keepOwn(item, b, how), auto: false }; return; }
    const asks = st.asks?.id === item ? st.asks.list : [], whole = asks.length ? asks.length === 1 : !held;
    // 끝내면 같은 줄이 다음 상태의 이름으로 바뀌기도 한다(빈자리 안내 뒤의 답 기다리기). 품목이나 손님을 모르면 단추를 누를 때의 이름으로 말한다
    const who = asks.find(a => a.key === key)?.who || st.shop?.jobs.get(key)?.who || row?.who, name = (st.opened?.id === item && st.opened.t) || row?.t || '', title = who ? didOf(who, kindOf(item), how) : how === 'seen' && name ? seenOf(name) : name;
    note({ id: key, b, t: title });
    const kept = keepOwn(item, b, how);
    if (whole) count(key);
    Object.assign(st, { ended: { key, item, kept, whole, fresh: true }, opened: null });
    if (look() !== 'deck' || st.mode !== 'go') return;
    cheer({ bot: b, item, title, how, say: cheerSay(b, day().done.length, { last: !st.order.some(id => id !== item || !whole), how }) });
  }

  return {
    scene,
    get look() { sync(); return st.account ? look() : 'deck'; },
    /* 사람이 카드 하나를 끝냈다(목록 조정기의 finished). 넘기기와 나중에 하기는 오지 않는다. 문의 묶음은 문의 하나를 끝낼 때마다 온다.
       how는 누른 단추가 실제로 한 일이다: 보냄(sent), 이제 보냄(send. 되돌릴 틈이 지난 뒤에 나간다), 확인만 함(seen), 다시 연락함(again), 그대로 둠(left), 건넴(hand), 받음(paid). 모르면 비어 있다 */
    finished(rec) { sync(); if (disposed || !st.account || !rec?.item) return; st.touched = now(); finish(rec); },
    /* 다른 방에 있는 동안 그 일감이 끝났다. 오늘로 돌아온 장면에서 적고 함께 기뻐한다. 카드로 본 적이 없는 줄이면 말하지 않는다 */
    settled(item) { sync(); if (!disposed && st.account && st.known.has(item)) st.settled.push({ item, at: now() }); },
    /* 첫 문의 카드에서 답장을 보냈다. 목록의 단추를 거치지 않았을 뿐 같은 일이라 오늘 끝낸 일로 적고 함께 기뻐한다. 받은 문의에 답한 것이니 첫 답장이기도 하다 */
    asked({ item = '', owner = '', title = '' } = {}) {
      sync();
      if (disposed || !st.account || !item) return;
      const key = owner || item;
      note({ id: key, b: 'guest', t: title });
      st.told.add(key); count(key);
      Object.assign(st, { mode: 'go', cur: null, keep: null, opened: null, ended: { key, item, kept: mark('reply') ? ['reply'] : [], whole: true } });
      if (look() === 'deck') cheer({ bot: 'guest', item, title, how: 'sent', say: cheerSay('guest', day().done.length, { how: 'sent' }) }); else home();
    },
    /* 받은 문의를 나중에 하기로 했다. 남은 카드가 있으면 그 카드로, 없으면 낮이나 저녁으로 간다 */
    askLater() { sync(); if (st.mode !== 'ask') return; Object.assign(st, { mode: 'go', cur: null }); home(); },
    /* 복사해 오신 문의를 본체가 읽어 답장을 써 왔다(solio-copy-turn.mjs). 하시던 자리를 적어 두고 그 카드를 바로 내민다.
       듣던 인사는 마친 것으로 치지 않고, 목록으로 보시던 분께는 이번만 카드로 보인다 */
    caught() {
      sync();
      if (disposed || !st.account || !ask) return false;
      const from = st.from || (st.mode === 'ask' ? null : { mode: st.mode, cur: st.cheer?.stay || st.cur });
      st.cheer?.keeps.forEach(showKeep);
      drop(st);
      if (look() === 'list') Object.assign(st, { look: 'deck', once: true });
      Object.assign(st, { mode: 'ask', from, cheer: null, keep: null, poke: null, opened: null, cur: null, touched: now() });
      return true;
    },
    /* 지금 받은 문의 카드를 보이는지, 끝낸 순간을 보이는지. 복사해 오신 문의를 바로 열지 뒤에 이어서 열지 이것으로 가른다 */
    get asking() { sync(); return st.mode === 'ask' && look() === 'deck'; },
    get cheering() { sync(); return !!st.cheer; },
    /* 되돌렸다: 오늘 끝낸 일과 이 일로 처음 놓인 물건을 거두고, 그 카드를 다시 내민다 */
    undone({ item = '', owner = '' } = {}) {
      sync();
      if (disposed || !st.account) return;
      takeBack(owner || item);
      if (st.cheer) { st.cheer = null; drop(st); }
      if (st.mode === 'rest') st.mode = 'go';
      if (st.mode === 'go') st.cur = item;
      st.back = { id: item, until: now() + BACK_MS };
    },
    /* 보내기로 한 답장이 나가지 않고 돌아왔다: 오늘 끝낸 일에서 거둔다. 다 끝낸 저녁이면 새로 들어온 일처럼 인사하지 않고 그 카드를 바로 내민다 */
    returned(key) { sync(); if (disposed || !st.account || !key) return; takeBack(key); if (st.mode === 'rest') st.back = { id: 'queue:replies', until: now() + BACK_MS }; },
    /* 나중으로 넘겼다. 끝낸 일로 적지 않는다 */
    passed() { sync(); st.opened = null; },
    /* 지금 카드의 단추를 눌렀다. 그 일을 하러 다른 방으로 가기도 한다. 누를 때의 이름과, 그 줄을 세운 점검을 알아 둔다 */
    pressed() { sync(); st.touched = now(); st.back = null; const r = st.mode === 'go' && !st.cheer ? st.rows.find(x => x.id === st.cur) : null; if (r) st.opened = { id: r.id, b: botOfRow(r), t: r.title, at: now(), row: st.known.get(r.id)?.row || '' }; },
    /* 다른 길(알림함, 찾기, 사무실)에서 그 카드를 열었다 */
    pick(id) {
      sync();
      if (!st.account || typeof id !== 'string' || !id) return;
      drop(st);
      Object.assign(st, { mode: 'go', from: null, cheer: null, keep: null, cur: id, picked: id, back: null, touched: now() });
    },
    /* 뷰의 부탁: { act: 'deck', do, id } */
    handle(msg) {
      sync();
      if (disposed || !st.account || !isObj(msg)) return false;
      const done = () => { render(); return true; };
      st.touched = now(); st.back = null;
      // 다른 카드로 넘어갔으면 앞 카드가 뒤에 없어져도 그 단추로 끝낸 것인지 알 수 없다
      if (st.opened && ['prev', 'next', 'friend', 'look', 'ask'].includes(msg.do)) st.opened.at = 0;
      switch (msg.do) {
        case 'start': if (st.mode !== 'hello' || !st.order.length) return false; if (st.kind === 'first') openAsk(); else go(); return done();
        /* 낮과 저녁에도 받은 문의 하나로 답장을 만들 수 있다 */
        case 'ask': if (!st.askable || st.cheer) return false; openAsk(); return done();
        /* 방에서 친구를 눌렀다: 그 친구가 준비한 첫 카드를 내민다. 지금 카드의 친구는 제자리에서 반기고, 내밀 카드가 없는 친구는 한마디로 대답한다 */
        case 'friend': {
          if (st.mode === 'hello' && st.kind === 'first' && msg.id === 'guest') { openAsk(); return done(); }
          const r = st.mode === 'hello' || (st.mode === 'go' && !st.cheer) ? st.rows.find(x => botOfRow(x) === msg.id) : null;
          const here = st.mode === 'go' && !st.cheer ? st.rows.find(x => x.id === st.cur) : null;
          if (here && botOfRow(here) === msg.id) { st.poke = { key: ++st.seq, bot: msg.id, on: st.cur }; return done(); }
          if (r) { go(r.id); return done(); }
          if (!isBot(msg.id) || !(st.mode === 'rest' || (st.mode === 'hello' && allSpoke()))) return false;
          st.poke = { key: ++st.seq, bot: msg.id, on: '' };
          after(POKE_MS, () => { st.poke = null; });
          return done();
        }
        case 'look': {
          const v = lookOf(msg.id);
          if (v === look() && !st.once) return true;
          drop(st);
          Object.assign(st, { look: v, once: false, cheer: null, keep: null });
          write(LOOK_KEY, v);
          if (v === 'deck' && st.order.length && st.mode !== 'ask') Object.assign(st, { mode: 'go', cur: null });
          if (v === 'list' && typeof run.list === 'function') run.list();
          return done();
        }
        case 'prev': case 'next': {
          const i = st.mode === 'go' && !st.cheer ? st.order.indexOf(st.cur) : -1, to = i < 0 ? '' : st.order[i + (msg.do === 'next' ? 1 : -1)];
          if (!to) return false;
          st.cur = to;
          return done();
        }
        case 'skip':
          if (st.cheer) { drop(st); endCheer(); return done(); }
          if (st.mode === 'hello' && st.beat < st.turns.length) { drop(st); st.poke = null; speak(st.turns.length); return done(); }
          return false;
        case 'keep': st.keep = KEEP_IDS.includes(msg.id) && st.keep !== msg.id ? msg.id : null; return done();
        case 'week':
          drop(st);
          Object.assign(st, { cheer: null, keep: null });
          listOnce();
          if (typeof run.list === 'function') run.list();
          if (typeof run.week === 'function') run.week();
          return done();
        default: return false;
      }
    },
    /* 오늘을 떠난다. 인사와 끝낸 순간을 마치고, 다가간 물건에서 물러난다. 마치지 않은 문의 카드는 돌아와도 그대로 있다.
       문의를 마친 순간에 떠나시면 하시던 자리로 바로 돌려 둔다. 기다리던 문의는 오늘로 돌아오시면 이어서 열린다 */
    leave() {
      if (!st.account) return;
      if (st.mode !== 'ask' || !st.from) lookBack();
      const done = !!st.cheer;
      st.cheer?.keeps.forEach(showKeep); st.cheer = null; drop(st); st.keep = null; st.poke = null;
      if (done) goBack();
      if (st.mode === 'hello') speak(st.turns.length);
    },
    /* 사무실도 같은 선반을 본다 */
    keepsNow(firsts) { sync(); return st.account ? keepsOf(keeps().at, firsts).map(x => ({ id: x.id, thing: x.thing, when: x.when, date: dayWords(x.at) })) : []; },
    /* 되돌리기 알림을 두는 시간. 목록에서는 목록의 값을 그대로 쓴다 */
    toastMs() { return st.account && st.look === 'deck' ? DECK_TOAST_MS : 0; },
    peek() { return st; },
    dispose() { disposed = true; drop(st); },
  };
}
export const LOOK_NAMES = Object.freeze([Object.freeze({ id: 'deck', name: '한 장씩' }), Object.freeze({ id: 'list', name: '목록' })]);
