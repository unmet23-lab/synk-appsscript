/* 솔리오가 정해진 때에 스스로 한 일을 화면의 글로 옮긴다(2026-12-17). DOM이 없다.
   본체(solio-bots.cjs)의 판 하나가 원천이다. 오늘 목록의 줄과 「내 가게」의 한 구역에 쓸 글과 동작만 정하고,
   줄 계약의 꼴로 세우는 일은 solio-today-list.mjs의 fromBots가, 구역을 그리는 일은 solio-shop-view.mjs가 한다.
   이 모듈의 고정 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { clockWords } from './solio-today-schedule.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

/* 켤 때 본 안내의 판. 보내는 글이나 받는 곳이 바뀌면 올린다. 본체의 값과 같아야 켜진다(tests/solio-bots-model.test.mjs) */
export const BOT_CONSENT = 1;
export const BOT_PLACES = Object.freeze(['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']);
/* 오늘 목록의 입력 카드가 쓰는 칸. 조정기는 이 열쇠만 받는다 */
export const BOT_FIELD_MAX = Object.freeze({ 'bot.sido': 10, 'bot.sigungu': 20 });
/* 한 번에 세울 줄. 넘기면 다음 것이 올라온다 */
export const BOT_ROWS = 3;
const SOON_DAYS = 14;      // 마감이 이 안이면 가까운 순으로 먼저 세운다
const OPEN_END_DAYS = 14;  // 마감을 모르는 공고가 서 있는 날

export const BOT_TEXT = Object.freeze({
  name: '지원사업 찾기',
  first: '지원사업 찾기 켜기', firstLine: '새 공고를 대신 읽어 드립니다.',
  firstLead: '새로 나온 지원사업 공고를 대신 읽고, 우리 가게가 살펴볼 만한 것만 오늘 목록에 올립니다.',
  again: '지원사업 찾기 다시 켜기', againLine: '글을 받는 곳이 바뀌었습니다.',
  againLead: '글을 받는 곳이 바뀌어 잠시 멈췄습니다. 아래를 확인하고 다시 켜 주세요.',
  sido: '가게가 있는 시도', sigungu: '시군구', pick: '고르기', sigunguHint: '예: 수원시',
  when: '찾는 때', missed: 'PC가 꺼져 있었으면 다음에 켰을 때 합니다.',
  sent: '보내는 글', sentLine: '하는 일, 업종, 사업 단계, 상품, 손님, 강점과 가게가 있는 곳',
  to: '받는 곳', toLine: 'SYNK 서버와 AI 회사 세 곳(OpenAI, DeepSeek, Anthropic)',
  keep: '글의 보관', keepLine: 'SYNK 서버는 남기지 않습니다. AI 회사는 저마다 정한 기간 동안 보관할 수 있습니다.',
  confirm: '이대로 켜기', save: '저장하기', off: '끄기', open: '켜기', edit: '바꾸기', close: '닫기', write: '적기',
  onSaid: '지원사업 찾기를 켰습니다. 지금 한 번 찾아봅니다.', offSaid: '지원사업 찾기를 껐습니다.', placeSaid: '가게가 있는 곳을 바꿨습니다. 그 지역으로 다시 찾아봅니다.',
  source: '원문 열기', opened: '브라우저에서 원문을 열었습니다.', skip: '이번 공고는 넘기기', skipped: '이번 공고는 넘겼습니다.',
  deadline: '마감', period: '신청 기간', why: '맞는 까닭', check: '먼저 확인할 것', ready: '준비할 것', today: '오늘 마감',
  note: '지원할 수 있는지는 공고 원문의 자격 조건에서 직접 확인해 주세요.',
  later: '지원사업 찾기는 {when} 이어서 합니다', laterLead: '이번에 읽을 수 있는 공고를 다 읽었습니다. 남은 공고는 {when} 이어서 봅니다.',
  laterNote: '앞서 올린 공고는 그대로 있습니다.',
  failed: '이번에는 지원사업 공고를 읽지 못했습니다', failedLead: '다음 차례에 다시 찾아봅니다. 앞서 올린 공고는 그대로 있습니다.',
  seen: '확인했어요', seenSaid: '확인한 것으로 적었습니다.',
  place: '가게가 있는 곳', last: '최근에 찾아본 때',
  // 찾는 때는 사무실의 기획 봇 업무 강도가 정한다(2026-12-17 사무실 설계 8절)
  whenGo: '사무실에서 바꾸기', whenGoName: '찾는 때를 사무실에서 바꾸기',
  shopInfo: '하는 일과 상품', shopBlank: '비어 있습니다',
  shopOff: '꺼져 있습니다. 켜면 새로 나온 공고를 대신 읽고, 살펴볼 만한 것만 오늘 목록에 올립니다.',
  shopEmpty: '하는 일이나 상품을 적으면 켤 수 있습니다.', shopRest: '지금은 쉬고 있습니다.', shopRun: '지금 새 공고를 읽고 있습니다.',
  shopPaused: '하는 일과 상품이 비어 있어 쉬고 있습니다. 하나라도 적으면 다음 차례부터 다시 찾습니다.',
  shopFailed: '이번에는 공고를 읽지 못했습니다. 다음 차례에 다시 찾아봅니다.', shopLost: '지원사업 찾기의 기록을 읽지 못했습니다.',
  noPlace: '가게가 있는 시도를 먼저 골라 주세요.', badPlace: '시군구는 한글로 스무 자까지 적을 수 있습니다.',
});
/* 본체가 거절한 까닭 */
const SIGNED_OUT = '로그인이 풀렸습니다. 다시 로그인해 주세요.';
const FAIL = Object.freeze({
  CLOSED: '지금은 켤 수 없습니다. 잠시 뒤 다시 눌러 주세요.',
  EMPTY: '하는 일이나 상품을 먼저 적어 주세요.',
  LOGIN: SIGNED_OUT, SIGN_IN_REQUIRED: SIGNED_OUT,
  AUTH_CHANGED: '로그인한 계정이 바뀌어 저장하지 않았습니다.',
  STORAGE: '이 PC에 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  SOURCE: '원문을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});
const FAIL_ELSE = '하지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
export const botFailSay = code => (typeof code === 'string' && Object.hasOwn(FAIL, code) ? FAIL[code] : FAIL_ELSE);

/* ── 때와 날짜 ── */
const WHEN = Object.freeze({ 1: '매주 월요일 아침 7시 무렵', 2: '매일 밤 11시 무렵', 3: '매일 아침 7시, 낮 1시, 밤 11시 무렵' });
export const whenWords = level => WHEN[level] || WHEN[1];
const midnight = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
/* 마감까지 남은 날. 날짜를 모르면 null */
export function daysLeft(deadline, now = Date.now()) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(str(deadline));
  return m ? Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - midnight(now)) / 864e5) : null;
}
const dateWords = (deadline, now) => { const [y, m, d] = deadline.split('-').map(Number); return `${y === new Date(now).getFullYear() ? '' : `${y}년 `}${m}월 ${d}일`; };
/* 이어서 할 때: 오늘, 내일, 그 뒤는 요일로 말한다. 이레 넘게 남으면 「다음 주」를 붙인다(월요일 아침에 닿은 상한은 다음 주 월요일 아침에 이어진다) */
export function laterWords(iso, now = Date.now()) {
  const t = Date.parse(str(iso));
  if (!Number.isFinite(t)) return '';
  // 밤 11시에 찾는 세기(2와 3)가 있으니 저녁과 밤을 따로 말한다(1단계 화면 검수 F5)
  const days = Math.round((midnight(t) - midnight(now)) / 864e5), d = new Date(t), h = d.getHours();
  const part = h < 5 ? '새벽에' : h < 12 ? '아침에' : h < 18 ? '오후에' : h < 21 ? '저녁에' : '밤에';
  const day = `${['일', '월', '화', '수', '목', '금', '토'][d.getDay()]}요일 ${part}`;
  return days <= 0 ? `오늘 ${part}` : days === 1 ? `내일 ${part}` : days >= 7 ? `다음 주 ${day}` : day;
}
/* 최근에 찾아본 때. 상태줄과 같은 글을 쓴다 */
const lastWords = (iso, now) => { const t = Date.parse(str(iso)); return Number.isFinite(t) && t <= now ? clockWords(t, now) : ''; };
const placeWords = p => [flat(p?.sido), flat(p?.sigungu)].filter(Boolean).join(' ');

/* ── 켜기 ── */
/* 켜기를 권할 때인가. first: 처음이다, again: 안내가 바뀌어 다시 여쭙는다. 사장님이 끈 것은 다시 권하지 않는다(「내 가게」에서 켠다) */
export function botOffer(snap) {
  if (!isObj(snap) || snap.ok !== true || snap.open !== true || snap.ready !== true) return null;
  const seen = Number.isSafeInteger(snap.consent) ? snap.consent : 0;
  if (snap.on === true) return seen < BOT_CONSENT ? 'again' : null;
  return seen === 0 ? 'first' : null;
}
const valueOf = (snap, values, key) => (typeof values?.[`bot.${key}`] === 'string' ? values[`bot.${key}`] : str(snap?.place?.[key]));
function fieldsOf(snap, values) {
  return [
    { key: 'bot.sido', label: BOT_TEXT.sido, hint: '', value: BOT_PLACES.includes(valueOf(snap, values, 'sido')) ? valueOf(snap, values, 'sido') : '', max: BOT_FIELD_MAX['bot.sido'], other: '',
      options: [{ value: '', label: BOT_TEXT.pick }, ...BOT_PLACES.map(v => ({ value: v, label: v }))] },
    { key: 'bot.sigungu', label: BOT_TEXT.sigungu, hint: BOT_TEXT.sigunguHint, value: valueOf(snap, values, 'sigungu'), max: BOT_FIELD_MAX['bot.sigungu'], other: '' },
  ];
}
/* 켜기 전에 보이는 것: 언제 찾는지, 무엇을 어디에 보내는지, 그 글이 어떻게 되는지 */
const consentTable = snap => [[BOT_TEXT.when, `${whenWords(snap?.level)}. ${BOT_TEXT.missed}`], [BOT_TEXT.sent, BOT_TEXT.sentLine], [BOT_TEXT.to, BOT_TEXT.toLine], [BOT_TEXT.keep, BOT_TEXT.keepLine]];
/* 본체에 보낼 자리. 본체도 같은 꼴만 받는다 */
export function placeOf({ sido, sigungu }) {
  const a = flat(sido), b = flat(sigungu);
  if (!BOT_PLACES.includes(a)) return { ok: false, note: BOT_TEXT.noPlace };
  if (b && !/^[가-힣][가-힣 ]{0,19}$/.test(b)) return { ok: false, note: BOT_TEXT.badPlace };
  return { ok: true, sido: a, sigungu: b };
}

/* ── 오늘 목록의 줄 ──
   돌려주는 것은 계약 앞의 꼴이다: { src, key, band, rank, kind, title, line, meta, fp, head, lead, table, note, fields, acts }.
   동작의 run.bot은 본체에 보낼 부탁 그대로다. 넘기기는 목록 장부와 본체 둘 다에 적는다 */
export function readBots(snap, { values = {}, now = Date.now() } = {}) {
  const out = [];
  if (!isObj(snap) || snap.ok !== true) return out;
  const offer = botOffer(snap);
  if (offer) {
    const fields = fieldsOf(snap, values), place = placeOf({ sido: fields[0].value, sigungu: fields[1].value }), again = offer === 'again';
    out.push({ src: 'setup', key: 'bot-plan', band: 'setup', rank: 125, kind: 'form', title: again ? BOT_TEXT.again : BOT_TEXT.first, line: again ? BOT_TEXT.againLine : BOT_TEXT.firstLine, meta: '',
      fp: ['bot-plan', offer, BOT_CONSENT], head: again ? BOT_TEXT.again : BOT_TEXT.first, lead: again ? BOT_TEXT.againLead : BOT_TEXT.firstLead, fields, table: consentTable(snap),
      // 시도를 고르기 전에는 단추가 흐리다. 시군구가 어긋나면 그 까닭을 단추 아래에 적는다
      note: fields[0].value && !place.ok ? place.note : '',
      acts: [{ id: 'on', label: BOT_TEXT.confirm, kind: 'do', go: true, ends: true, disabled: !place.ok, run: { bot: { type: 'on', sido: place.ok ? place.sido : '', sigungu: place.ok ? place.sigungu : '', consent: BOT_CONSENT } } }, { later: true }] });
  }
  if (snap.on !== true) return out;
  for (const { r, d, rank } of pickNotices(snap.rows, now)) {
    const no = flat(r.no), full = flat(r.title), short = flat(r.name);
    out.push({ src: 'collect', key: 'bot-' + no, band: 'week', rank, kind: 'card', title: short || full, line: flat(r.agency), meta: d === null ? '' : d === 0 ? BOT_TEXT.today : `${d}일 남음`,
      fp: ['bot', no, str(r.deadline)], head: full, lead: flat(r.gain),
      table: [d === null ? [BOT_TEXT.period, flat(r.period)] : [BOT_TEXT.deadline, d === 0 ? `${dateWords(r.deadline, now)}, 오늘` : `${dateWords(r.deadline, now)}, ${d}일 남음`],
        [BOT_TEXT.why, flat(r.why)], [BOT_TEXT.check, flat(r.check)], [BOT_TEXT.ready, flat(r.ready)]].filter(x => x[1]),
      note: BOT_TEXT.note,
      acts: [{ id: 'source', label: BOT_TEXT.source, kind: 'open', go: true, run: { bot: { type: 'source', no } } },
        { id: 'skip', label: BOT_TEXT.skip, kind: 'skip', ends: true, undo: true, said: BOT_TEXT.skipped, run: { ledger: 'skip', bot: { type: 'skip', no } } }] });
  }
  const seen = { id: 'seen', label: BOT_TEXT.seen, kind: 'skip', go: true, ends: true, undo: true, said: BOT_TEXT.seenSaid, run: { ledger: 'skip' } };
  const later = laterWords(snap.later, now);
  if (later) {
    out.push({ src: 'collect', key: 'bot-later', band: 'week', rank: 498, kind: 'card', title: BOT_TEXT.later.replace('{when}', later), line: '', meta: '', fp: ['bot-later', str(snap.later)],
      head: BOT_TEXT.later.replace('{when}', later), lead: BOT_TEXT.laterLead.replace('{when}', later), table: [], note: BOT_TEXT.laterNote, acts: [seen] });
  } else if (snap.failed === true) {
    out.push({ src: 'collect', key: 'bot-fail', band: 'week', rank: 499, kind: 'card', title: BOT_TEXT.failed, line: '', meta: '', fp: ['bot-fail', str(snap.lastAt)],
      head: BOT_TEXT.failed, lead: BOT_TEXT.failedLead, table: [], note: '', acts: [seen] });
  }
  return out;
}
/* 세울 공고: 마감이 두 주 안인 것을 가까운 순으로, 그다음은 새로 찾은 순으로 셋. 마감을 모르는 공고는 두 주만 선다.
   오늘 목록의 차례(rank)도 이 차례를 따른다. 마감이 가까운 것은 남은 날로 다른 일과 섞여 서고, 나머지는 그 뒤에 새로 찾은 순으로 선다 */
function pickNotices(rows, now) {
  const list = (Array.isArray(rows) ? rows : []).filter(r => isObj(r) && /^[\w-]{1,60}$/.test(str(r.no)) && flat(r.title))
    .map(r => ({ r, d: daysLeft(r.deadline, now), at: Date.parse(str(r.found)) || 0 }))
    .filter(x => (x.d === null ? now - x.at <= OPEN_END_DAYS * 864e5 : x.d >= 0));
  const soon = list.filter(x => x.d !== null && x.d <= SOON_DAYS).sort((a, b) => a.d - b.d);
  const rest = list.filter(x => !soon.includes(x)).sort((a, b) => b.at - a.at);
  return [...soon.map(x => ({ ...x, rank: 400 + x.d })), ...rest.map((x, i) => ({ ...x, rank: 400 + SOON_DAYS + 1 + i }))].slice(0, BOT_ROWS);
}

/* ── 「내 가게」의 한 구역 ──
   form: { open, busy, note, fail }. 열면 그 자리에서 고른다. 적는 글은 보기가 쥐고 있다가 누를 때 함께 보낸다 */
export function botSection(snap, { form = null, now = Date.now() } = {}) {
  if (!isObj(snap)) return null;
  const base = { key: 'bots', title: BOT_TEXT.name, rows: [], say: '', note: '', act: null, form: null };
  if (snap.ok !== true) return snap.code === 'STORAGE' ? { ...base, say: BOT_TEXT.shopLost } : null;
  const on = snap.on === true, again = botOffer(snap) === 'again';
  if (!on && snap.open !== true) return null;
  if (!on && snap.ready !== true) return { ...base, say: BOT_TEXT.shopEmpty, act: { label: BOT_TEXT.write, arg: 'field:identity.oneLiner', name: `${BOT_TEXT.name} ${BOT_TEXT.write}` } };
  const turnOn = !on || again;
  if (form?.open === true) {
    const busy = form.busy === true;
    return { ...base, say: again ? BOT_TEXT.againLead : '', act: { label: BOT_TEXT.close, arg: 'bot:close', name: `${BOT_TEXT.name} ${BOT_TEXT.close}` },
      form: { fields: fieldsOf(snap, null), table: turnOn ? consentTable(snap) : [], note: flat(form.note), fail: form.fail === true, busy,
        acts: [{ label: turnOn ? BOT_TEXT.confirm : BOT_TEXT.save, arg: turnOn ? 'bot:on' : 'bot:place', go: true }, ...(on ? [{ label: BOT_TEXT.off, arg: 'bot:off', go: false }] : [])] } };
  }
  const act = label => ({ label, arg: 'bot:open', name: `${BOT_TEXT.name} ${label}` });
  if (!on) return { ...base, say: BOT_TEXT.shopOff, act: act(BOT_TEXT.open) };
  if (again) return { ...base, say: BOT_TEXT.againLead, act: act(BOT_TEXT.open) };
  const later = laterWords(snap.later, now), last = lastWords(snap.lastAt, now);
  // 켜 둔 채 가게 정보가 비면 본체가 회차를 멈춘다. 끄기도 할 수 있게 바꾸기 칸을 두고, 적는 길은 그 줄 끝에 둔다(1단계 화면 검수 F4)
  if (snap.ready !== true) return { ...base, say: BOT_TEXT.shopPaused, act: act(BOT_TEXT.edit),
    rows: [{ k: 'place', label: BOT_TEXT.place, text: placeWords(snap.place) },
      { k: 'shop', label: BOT_TEXT.shopInfo, text: BOT_TEXT.shopBlank, go: { label: BOT_TEXT.write, arg: 'field:identity.oneLiner', name: `${BOT_TEXT.name} ${BOT_TEXT.shopInfo} ${BOT_TEXT.write}` } }].filter(r => r.text) };
  return { ...base, act: act(BOT_TEXT.edit),
    say: snap.open !== true ? BOT_TEXT.shopRest : snap.running === true ? BOT_TEXT.shopRun : later ? `${BOT_TEXT.later.replace('{when}', later)}.` : snap.failed === true ? BOT_TEXT.shopFailed : '',
    rows: [{ k: 'when', label: BOT_TEXT.when, text: whenWords(snap.level), go: { label: BOT_TEXT.whenGo, arg: 'office:grant', name: BOT_TEXT.whenGoName } }, { k: 'place', label: BOT_TEXT.place, text: placeWords(snap.place) }, ...(last ? [{ k: 'last', label: BOT_TEXT.last, text: last, dim: true }] : [])].filter(r => r.text) };
}

/* 화면 글 검사용(가운뎃점, 줄표, 「Claude Code」) */
export const allBotStrings = () => [...Object.values(BOT_TEXT), ...Object.values(FAIL), FAIL_ELSE, ...Object.values(WHEN)];
