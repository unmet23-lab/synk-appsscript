/* 솔리오 「오늘」 한 목록(2026-12-15, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3절과 6절). DOM이 없다.
   다섯 원천(점검 결과, 일감, 가게 업무, 모은 자료, 처음 할 일)을 줄 계약 하나로 옮기고, 겹침을 지우고, 묶음과 차례를 정하고,
   머리 글과 화면에 설 단추 목록(controls)을 짓는다. 뷰는 controls에 있는 단추만 그린다(6-2 3번).
   새 기능은 원천에서 계약을 지키는 줄을 내는 것으로만 오늘에 들어온다. 오늘 화면과 조정기의 오늘 장면에 기능 전용 단추, 칸, 문장을 더하지 않는다(6-1).
   이 모듈의 고정 글에는 가운뎃점과 줄표를 쓰지 않는다. 바깥에서 온 이름은 고치지 않고 길이만 맞춘다(3-2) */
import { TODAY_GROUPS, TODAY_ROW_NAME, TODAY_PICK_ORDER, TODAY_CTA, openLabel, countWords, dateWords, nameWord } from './solio-today-oneclick.mjs';
import { contestItems } from './office-contests-model.mjs';
import { FIRSTRUN_PLAN_KEY, FIRSTRUN_ASK_KEY } from './solio-firstrun.mjs';
import { whyLine, whyWord, whyBits } from './solio-oneclick-hub.mjs';
import { SOLIO_SEAT } from './solio-places.mjs';
import { collectSourceArgs } from './solio-collect-model.mjs';
import { dayWords, opsTask, opsDataError, readOps, OPS_DRAFT } from './solio-today-ops.mjs';
import { readMoney, trimDues } from './solio-today-money.mjs';
import { readBots } from './solio-bots-model.mjs';
import { replyAsk, replyKey, replyOrder, replyTally } from './solio-today-reply.mjs';
import { callsTodayRow, CALLS_TEXT } from './solio-calls-model.mjs';
import { readStandard } from './solio-std-view.mjs';
import { clockKo, workPack } from './solio-today-work.mjs';
import { BOT_ORDER, SOLIO_FACE, checkBot, bizBots, queueBot, opsBot, setupBot, friendOf } from './solio-office-model.mjs';
export { dayWords };

/* ── 계약 ── */
export const TODAY_SOURCES = Object.freeze(['check', 'queue', 'ops', 'collect', 'setup']);
export const LIST_BANDS = Object.freeze(['setup', 'now', 'week']);
export const ACT_KINDS = Object.freeze(['do', 'copy', 'open', 'mark', 'skip']);
/* work는 조각(blocks)으로 짓는 자세히다. 조각의 꼴은 BLOCK_KINDS뿐이고, 조각 안에서 누를 것도 acts에 block: true로 함께 싣는다(단추는 늘 acts에서만 나온다) */
export const DETAIL_KINDS = Object.freeze(['card', 'reply', 'form', 'work']);
export const BLOCK_KINDS = Object.freeze(['say', 'drop', 'sums', 'merge', 'toggle', 'big', 'picks', 'bars', 'alerts', 'choice', 'fields', 'table', 'draft', 'files', 'cells', 'months', 'sheet', 'list', 'photo']);
export const CONTROL_SLOTS = Object.freeze(['row', 'act', 'open', 'fixed', 'menu']);
export const FINE_STATES = Object.freeze(['ok', 'unsure', 'listed']);
export const ITEM_ID = /^(check|queue|ops|collect|setup):[\w:.\-]{1,120}$/;
export const TITLE_MAX = 60;
export const ACTS_MAX = 4;
export const BLOCK_ACTS_MAX = 60;
export const LEDGER_DAYS = 30;
export const LEDGER_MAX = 200;
export const COPY_GUARD_MS = 600;
/* 오늘 장면의 칸. 조정기가 짓는 오늘 장면의 열쇠가 이것과 같아야 한다(6-2 4번) */
export const LIST_SCENE_KEYS = Object.freeze(['visible', 'phase', 'date', 'head', 'note', 'bands', 'fine', 'sel', 'detail', 'run', 'foot', 'toast', 'menu', 'open', 'narrow', 'count', 'controls']);
/* 고정 단추 표와 메뉴 표(6-2 3번). 열쇠마다 서는 조건(when)과 글(text)을 정한 자료다. 시험이 두 표 전체를 정확값으로 들고 있다.
   글의 {w}, {ok}, {unsure}, {cta}는 장면의 수와 점검 단추 글로 채운다 */
const frozen = rows => Object.freeze(rows.map(r => Object.freeze(r)));
export const LIST_FIXED = frozen([
  { id: 'week', when: 'week', text: '이번 주 안에 할 일 {w}' },
  { id: 'fine', when: 'fine', text: '괜찮은 것 {ok}가지{unsure}' },
  { id: 'reread', when: 'failed', text: '다시 읽기' },
  { id: 'time', when: 'time', text: '시각 바꾸기' },
  { id: 'ask-move', when: 'ask', text: '밤 11시로 옮기기' },
  { id: 'ask-keep', when: 'ask', text: '9시 그대로' },
  { id: 'sweep', when: 'sweep', text: '{cta}' },
  { id: 'undo', when: 'undo', text: '되돌리기' },
  { id: 'back', when: 'sheet', text: '목록' },
  { id: 'prev', when: 'sheet', text: '앞 일' },
  { id: 'next', when: 'sheet', text: '다음 일' },
]);
export const LIST_MENU = frozen([
  { id: 'menu-open', when: 'any', text: '자세히 열기' },
  { id: 'menu-orig', when: 'open', text: '원래 화면에서 보기' },
  { id: 'menu-copy', when: 'draft', text: '초안 복사' },
  { id: 'menu-skip', when: 'skip', text: '넘기기' },
]);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
/* 바깥 글: 줄바꿈과 겹친 빈칸만 접는다. 가운뎃점 같은 글자는 고치지 않는다 */
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const lines = v => str(v).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
/* 문장으로 끝난 글에만 마침표를 찍는다(점검 줄의 글은 명사 조각과 문장이 섞여 있다) */
const stop = v => { const t = flat(v); return /(?:니다|세요|어요)$/.test(t) ? t + '.' : t; };
const PLACE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
export const placeWords = n => (Number.isInteger(n) && n > 0 && n < PLACE.length ? `${PLACE[n]} 곳` : `${Math.max(0, Math.trunc(Number(n) || 0))}곳`);

/* 짧은 해시(FNV-1a 32비트). 지문과 꼴 밖 열쇠에 쓴다. 같은 글은 늘 같은 값이다 */
export function hashText(v) {
  const t = str(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36).padStart(7, '0');
}
const fpOf = (...parts) => hashText(parts.map(str).join('\u0001'));
/* 원천 안 열쇠: 꼴 밖 글자(한글, 주소 기호)가 있으면 그 열쇠의 짧은 해시를 쓴다(3-2) */
export function safeKey(raw) {
  const s = str(raw);
  return /^[\w:.\-]{1,100}$/.test(s) ? s : 'h' + hashText(s);
}
/* 제목 한 줄: 60자를 넘으면 낱말 경계에서 자르고 「…」 */
export function cutTitle(text, max = TITLE_MAX) {
  const t = flat(text);
  if (t.length <= max) return t;
  let cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  if (sp >= Math.floor(max / 2)) cut = cut.slice(0, sp);
  return cut.replace(/[\s,.]+$/, '') + '…';
}

/* 계약 검사(3-2). 문제가 없으면 빈 배열이다. 시험에서는 어긴 줄이 실패이고, 실제 앱에서는 degradeItem으로 낮춰 보인다 */
export function validateItem(item) {
  const bad = [];
  if (!isObj(item)) return ['줄이 아니다'];
  if (typeof item.id !== 'string' || !ITEM_ID.test(item.id)) bad.push('열쇠 꼴');
  if (!TODAY_SOURCES.includes(item.src) || (typeof item.id === 'string' && !item.id.startsWith(item.src + ':'))) bad.push('원천');
  if (!LIST_BANDS.includes(item.band)) bad.push('묶음');
  if (typeof item.title !== 'string' || item.title.length < 1 || item.title.length > TITLE_MAX) bad.push('제목 길이');
  if (typeof item.line !== 'string' || typeof item.meta !== 'string' || typeof item.fp !== 'string' || !item.fp) bad.push('글 칸');
  if (!isObj(item.detail) || !DETAIL_KINDS.includes(item.detail.kind)) bad.push('자세히 종류');
  const groups = item.detail?.kind === 'reply' ? (Array.isArray(item.detail.asks) ? item.detail.asks.map(a => a?.acts) : [null]) : [item.detail?.acts];
  for (const acts of groups) {
    if (!Array.isArray(acts)) { bad.push('동작 목록'); continue; }
    if (acts.filter(a => a?.block !== true).length > ACTS_MAX || acts.length > ACTS_MAX + BLOCK_ACTS_MAX) bad.push('동작 넷까지');
    if (acts.filter(a => a?.go === true).length > 1) bad.push('노란 단추 하나까지');
    for (const a of acts) {
      if (!isObj(a) || typeof a.id !== 'string' || !/^[\w.\-]{1,40}$/.test(a.id) || !ACT_KINDS.includes(a.kind) || typeof a.label !== 'string' || !a.label || !isObj(a.run)) bad.push('동작 꼴');
    }
    if (new Set(acts.map(a => a?.id)).size !== acts.length) bad.push('동작 열쇠 겹침');
  }
  // 조각 안의 단추는 조각으로 짓는 자세히에만 있고, 동의 글을 펼치지 않는다
  if (groups.some(acts => Array.isArray(acts) && acts.some(a => a?.block === true && (item.detail?.kind !== 'work' || a.consent)))) bad.push('조각의 동작');
  // 조각이 부르는 동작은 acts의 block 동작과 꼭 한 번씩 맞아야 한다. 어긋나면 그린 단추와 장면의 단추가 달라진다
  if (item.detail?.kind === 'work') {
    const blocks = item.detail.blocks;
    if (!Array.isArray(blocks) || blocks.some(b => !isObj(b) || !BLOCK_KINDS.includes(b.t))) bad.push('조각 꼴');
    else {
      const want = (Array.isArray(item.detail.acts) ? item.detail.acts : []).filter(a => a?.block === true).map(a => a.id).sort(), got = blockActs(blocks).sort();
      if (want.length !== got.length || want.some((x, i) => x !== got[i])) bad.push('조각의 동작');
    }
  }
  return bad;
}
/* 조각이 그리는 동작의 열쇠: 조각 자신이나 그 안의 줄에 적은 act, a, b, acts */
export function blockActs(blocks) {
  const out = [];
  for (const b of blocks) for (const x of [b, ...(Array.isArray(b.rows) ? b.rows : [])]) {
    for (const k of ['act', 'a', 'b']) if (isObj(x) && typeof x[k] === 'string' && x[k] && (k === 'act' || b.t === 'picks')) out.push(x[k]);
    if (isObj(x) && Array.isArray(x.acts)) out.push(...x.acts);
  }
  return out;
}
/* 줄의 봇 칸(사무실 5절): bot은 그 줄을 올린 봇(없으면 null), bots는 두 봇의 수에 드는 줄, failed는 원천이 실패를 알리려고 세운 줄, later는 다음 때를 알리는 줄이다.
   failed와 later는 사무실의 「오늘 목록에 올린 일」에 세지 않는다 */
const botPart = item => ({ bot: item?.bot ?? null, ...(Array.isArray(item?.bots) && item.bots.length > 1 ? { bots: [...item.bots] } : {}), ...(item?.failed === true ? { failed: true } : {}), ...(item?.later === true ? { later: true } : {}) });
/* 계약을 어긴 줄은 버리지 않고 제목과 여는 곳만 남긴 줄로 낮춘다(실제 앱) */
export function degradeItem(item) {
  const src = TODAY_SOURCES.includes(item?.src) ? item.src : 'check';
  const id = typeof item?.id === 'string' && ITEM_ID.test(item.id) && item.id.startsWith(src + ':') ? item.id : `${src}:h${hashText(item?.id)}`;
  const open = (Array.isArray(item?.detail?.acts) ? item.detail.acts : []).find(a => isObj(a) && a.kind === 'open' && typeof a.label === 'string' && a.label && isObj(a.run));
  const title = cutTitle(item?.title || '확인할 일') || '확인할 일';
  return { id, src, band: LIST_BANDS.includes(item?.band) ? item.band : 'now', rank: Number.isFinite(item?.rank) ? item.rank : 999,
    title, line: '', meta: '', fp: typeof item?.fp === 'string' && item.fp ? item.fp : hashText(id), group: null, row: item?.row || null, ...botPart(item),
    detail: { kind: 'card', head: title, lead: '', table: [], draft: null, note: '', acts: open ? [act('open', flat(open.label), 'open', { go: true, run: open.run })] : [] } };
}

function act(id, label, kind, more = {}) { return { id, label, kind, go: false, consent: null, ends: false, undo: false, busy: false, disabled: false, run: {}, ...more }; }
/* 오늘은 넘기기. 바로 끝낼 수 없는 일(PC 점검, 일정, 답을 더 생각할 문의)이 하루를 붙잡지 않게 직접 하실 일에는 모두 이 단추가 있다.
   원천이 제 넘기기를 냈으면 그것을 쓰고, 없으면 목록이 맨 끝에 하나 단다(원천이 내는 동작 넷에는 세지 않는다). 남아 있으면 다음 날 다시 선다 */
const passAct = () => act('skip', '오늘은 넘기기', 'skip', { ends: true, undo: true, said: '오늘은 넘겼습니다.', run: { ledger: 'today' } });
const canPass = acts => (acts.some(a => a.kind === 'skip') ? acts : [...acts, passAct()]);
/* 노란 단추: 정한 하나에만. 없으면 맨 앞(끝냄 표시와 넘기기는 빼고) */
function goOne(acts, pick = null) {
  const out = acts.slice(0, ACTS_MAX).map(a => ({ ...a, go: false }));
  const i = pick ? out.findIndex(pick) : -1;
  const j = i >= 0 ? i : out.findIndex(a => a.kind !== 'mark' && a.kind !== 'skip');
  if (j >= 0) out[j].go = true;
  return out;
}
const runRank = key => { const i = TODAY_PICK_ORDER.indexOf(key); return i < 0 ? TODAY_PICK_ORDER.length : i; };

/* ── ① 점검 결과(check) ── */
/* 마지막으로 정해진 판정(경고나 양호)을 줄마다 기억한다(3-3 ①). 조정기가 렌더마다 부르고 결과를 계정마다 쥔다.
   본체의 결과가 비었거나 일부만 온 줄(unread)의 판정은 온전하지 않으니 기억을 덮지 않는다. 다 읽고도 판정이 없는 남기는 줄(KEPT_ROWS)은 앞의 판정이 지금 것이 아니므로 잊는다 */
export function rememberCheck(memory, checkup, office) {
  const next = isObj(memory) ? { ...memory } : {};
  for (const sc of [checkup, office]) {
    if (!isObj(sc) || !Array.isArray(sc.rows)) continue;
    for (const raw of sc.rows) {
      const r = isObj(raw) ? settled(raw) : null;
      if (!r || typeof r.key !== 'string' || r.unread === true) continue;
      if (r.tone === 'warn' || r.tone === 'ok') next[r.key] = r;
      else if (r.tone === 'idle' && KEPT_ROWS.includes(r.key)) delete next[r.key];
    }
  }
  return next;
}
/* 보안과 시작 앱은 모두 괜찮고 비밀키를 점검할 폴더만 없는 PC다. 허브는 「모두 최신」에 넣지 않으려 확인 전에 두지만, 목록에서는 괜찮은 것이다 */
const settled = r => (r.key === 'pc' && r.tone === 'idle' && flat(r.word) === '폴더 없음' ? { ...r, tone: 'ok', word: '양호' } : r);
/* 본체가 결과를 메모리에만 두어 앱을 다시 켜면 잊는 점검 줄(3-3 ①). 허브는 그때 이 줄들에 unread를 단다. 조정기가 마지막 판정을 계정마다 저장해 두고,
   지금 몫 안에서 끝까지 돈 회차가 그 줄을 읽었을 때만 다시 쓴다. 그래서 어젯밤에 찾은 경고가 앱을 다시 켰다고 사라지지 않는다 */
export const KEPT_ROWS = Object.freeze(['pc', 'runtime']);
const AGO_BIT = /^확인 (?:방금|\d+(?:분|시간|일) 전)$/;   // 때가 지나면 틀리는 조각이라 남기지 않는다
export function keptVerdicts(raw) {
  const out = {};
  for (const key of KEPT_ROWS) {
    const r = isObj(raw) ? raw[key] : null;
    if (!isObj(r) || (r.tone !== 'warn' && r.tone !== 'ok') || !flat(r.word)) continue;
    const bits = (Array.isArray(r.bits) ? r.bits : []).filter(b => isObj(b) && flat(b.text) && !AGO_BIT.test(flat(b.text))).slice(0, 12).map(b => ({ text: flat(b.text).slice(0, 200), bad: b.bad === true }));
    // PC의 남은 공간(value)은 켤 때마다 새로 읽으므로 남기지 않는다
    out[key] = { tone: r.tone, word: flat(r.word).slice(0, 40), line: bits.map(b => b.text).join(', '), bits };
  }
  return out;
}
/* 저장해 둔 판정을 쓸 줄인가. 일부만 읽은 지금 판이 새 경고를 말하는데 앞의 판정이 괜찮음이면 새 경고가 맞다 */
const forgot = (r, held) => r.unread === true && !isObj(r.setup) && !(r.tone === 'warn' && held.tone === 'ok');
/* 아직 시작하지 않은 것의 낱말. 확인하지 못한 것이 아니므로 세지 않고 그 낱말을 그대로 보인다 */
export const UNSET_WORDS = Object.freeze({ backup: Object.freeze(['첫 백업 전']), ai: Object.freeze(['연결 전']), update: Object.freeze(['직접 관리']), sns: Object.freeze(['진단 전']),
  biz: Object.freeze(['조사 전', '심사 중', '내 가게 정보 비어 있음', '자료 모으기 꺼짐', '다시 켜야 함', '나라 고르기 전']), rsi: Object.freeze(['잰 적 없음']) });
const ran = x => (typeof x.result === 'string' ? x.result === 'done' || x.result === 'warn' : x.checked === true);
const passed = x => (typeof x.result === 'string' ? ['done', 'warn', 'skip'].includes(x.result) : x.checked === true);
function checkRows(check) {
  const on = sc => isObj(sc) && sc.visible === true && Array.isArray(sc.rows);
  return [...(on(check?.checkup) ? check.checkup.rows.map(r => ({ r, from: 'checkup' })) : []), ...(on(check?.office) ? check.office.rows.map(r => ({ r, from: 'office' })) : [])]
    .filter(({ r }) => isObj(r) && typeof r.key === 'string' && r.tone !== 'off');
}
/* 어떤 일감이 대기열이나 미룸에 있는가(3-3 ① 조건 단위 겹침). 구독은 구독 줄의 열쇠(svc)로 맞춘다.
   live는 대기열(오늘 목록에 서는 일감)만 본다. 미룸에만 있으면 괜찮은 것 판에서 「미뤄 두었습니다」다.
   past는 사람이 「봤어요」로 넘긴 일감이다. 같은 소식을 점검 줄로 다시 세우지 않는다 */
function queueHolds(queue, collectRows = null) {
  const keyed = v => (Array.isArray(v) ? v : []).filter(c => isObj(c) && typeof c.key === 'string');
  const live = keyed(queue?.queue), all = [...live, ...keyed(queue?.later)], past = (Array.isArray(queue?.past) ? queue.past : []).filter(k => typeof k === 'string');
  const anyIn = (list, prefix) => list.some(c => c.key.startsWith(prefix));
  const svcIn = (list, prefix, svc) => typeof svc === 'string' && !!svc && list.some(c => c.key === prefix + svc || (c.key.startsWith(prefix) && c.svc === svc));
  const n = v => (Number.isSafeInteger(v) && v > 0 ? v : 0);
  return { any: p => anyIn(all, p), svc: (p, v) => svcIn(all, p, v), liveAny: p => anyIn(live, p), liveSvc: (p, v) => svcIn(live, p, v), past: p => past.some(k => k.startsWith(p)),
    wait: f => (Array.isArray(queue?.checking) ? queue.checking.includes(f) : queue?.state === 'loading'), collect: { live: n(collectRows?.live), skipped: n(collectRows?.skipped), wait: collectRows?.state === 'loading' } };
}
/* 솔리오 자리에서 모은 소식(3-3 ①)이 간 곳. 경쟁사 변동은 그 자리의 일감 카드로, 마감 임박 공고는 모은 자료 줄로 선다.
   그 줄이 오늘 목록에 섰거나 미뤄 두었거나 넘겼으면 그곳(list, later, seen)이고, 서지 않았으면(모은 자료를 읽지 못했거나 카드가 아직 없으면) ''다.
   ''인 조건은 점검 줄이 그대로 말한다. 서지 않은 줄을 「오늘 목록에 있습니다」라고 하지 않는다(카본 화면 검수 E1).
   그 원천을 아직 읽는 중이면 줄이 곧 서므로 list로 본다. 점검 줄을 잠깐 세웠다 지우지 않는다.
   일감은 그 카드를 내는 기능 판(checking의 그 이름)을 읽는 동안만 기다린다. 상관없는 방을 읽는 동안 점검 줄이 빠지지 않게(Fable 화면 검수 2회차 FA1) */
const SEAT_CARD = Object.freeze({ competitors: `competitors:${SOLIO_SEAT}:read:` });
function seatWhere(w, hold) {
  if (w.from !== 'solio') return '';
  if (w.c === 'contests') return hold.collect.live ? 'list' : hold.collect.skipped ? 'seen' : hold.collect.wait ? 'list' : '';
  const p = SEAT_CARD[w.c];
  return !p ? '' : hold.liveAny(p) ? 'list' : hold.any(p) ? 'later' : hold.past(p) ? 'seen' : hold.wait(w.c) ? 'list' : '';
}
/* 점검 줄의 남은 조건. 조건 표가 없는 판이면 null(줄 전체를 그대로 쓴다) */
function keptWhy(row, hold) {
  if (!Array.isArray(row.why)) return null;
  const why = row.why.filter(w => isObj(w) && typeof w.c === 'string');
  if (row.key === 'ai') return why.filter(w => !((w.c === 'relogin' && hold.svc('login:', w.svc)) || (w.c === 'error' && hold.svc('read:', w.svc))));
  if (row.key === 'biz') return why.filter(w => !(w.c === 'first' || seatWhere(w, hold) || (str(w.card) && (hold.any(w.card) || hold.past(w.card)))));
  return why;
}
/* 빠진 조건이 간 곳. ai는 대기열(오늘 목록)에 선 일감이 하나라도 있으면 list, 모두 미룸에만 있으면 later다.
   biz는 소식마다 간 곳(솔리오 자리 소식은 seatWhere, 부서 소식은 그 일감 카드)을 보고 하나라도 서 있으면 list, 미룸에만 있으면 later, 「봤어요」나 넘기기로 넘겼으면 seen,
   처음 설정만 빠졌으면 setup(처음 할 일)이다 */
function heldOf(row, kept, hold) {
  const gone = row.why.filter(w => isObj(w) && typeof w.c === 'string' && !kept.includes(w));
  if (row.key === 'ai') return gone.some(w => (w.c === 'relogin' && hold.liveSvc('login:', w.svc)) || (w.c === 'error' && hold.liveSvc('read:', w.svc))) ? 'list' : 'later';
  const news = gone.filter(w => w.c !== 'first');
  if (!news.length) return 'setup';
  const went = news.map(w => seatWhere(w, hold) || (hold.liveAny(w.card) ? 'list' : hold.any(w.card) ? 'later' : 'seen'));
  return went.includes('list') ? 'list' : went.includes('later') ? 'later' : 'seen';
}
/* 점검 경고의 제목과 까닭(2026-12-15). 허브의 판정 낱말(word)마다 사장님이 할 일의 이름으로 말한다. line은 둘째 줄에 까닭 조각 대신 세울 글이다.
   표에 없는 낱말은 「줄 이름 낱말」로 선다. 새 낱말이 생기면 여기에 한 줄을 더한다(시험이 허브의 모든 경고 낱말을 이 표와 대 본다) */
const say = (title, line = '') => Object.freeze({ title, line });
export const CHECK_SAY = Object.freeze({
  pc: Object.freeze({ '확인 필요': say('내 PC 보안 확인하기'), '일부 미확인': say('내 PC 다시 점검하기') }),
  backup: Object.freeze({ '시작 전': say('업무 파일 백업 시작하기'), '설치 필요': say('업무 파일 백업 설치하기'), '확인 필요': say('업무 파일 백업 확인하기'), '업데이트 필요': say('자동 백업 업데이트하기'),
    '멈춤': say('멈춘 백업 다시 시작하기'), '꺼짐': say('자동 백업 켜기'), '옮겨 감': say('옮겨 간 백업 확인하기') }),
  ai: Object.freeze({ '재로그인': say('AI 구독에 다시 로그인하기'), '한도 적음': say('얼마 남지 않은 AI 사용량 확인하기', '다 쓰면 다시 채워질 때까지 그 AI를 쓸 수 없습니다.'),
    '곧 소진': say('곧 바닥나는 AI 사용량 확인하기', '지금 속도로 쓰면 이틀 안에 다 씁니다.'), '확인 필요': say('AI 구독 사용량 다시 읽기', '남은 양을 새로 읽지 못했습니다.'),
    '결제 실패': say('결제에 실패한 구독 확인하기'), '체험 종료': say('체험이 끝나는 구독 정하기'), '영수증 확인': say('맞지 않는 영수증 확인하기') }),
  runtime: Object.freeze({ '설치 필요': say('AI 도구 설치하기'), '재로그인': say('AI 도구에 다시 로그인하기'), '확인 못함': say('AI 도구 연결 확인하기'), '확인 필요': say('AI 도구 확인하기') }),
  update: Object.freeze({ '업데이트 필요': say('솔리오 새 판 설치하기'), '확인 실패': say('솔리오 새 판 다시 확인하기'), '확인 필요': say('솔리오 새 판 다시 확인하기') }),
  sns: Object.freeze({ '읽지 못함': say('SNS 계정 진단 다시 읽기'), '오래됨': say('SNS 계정 다시 진단하기'), '확인 필요': say('SNS 계정 상태 확인하기'), '지켜볼 것': say('지켜볼 SNS 계정 확인하기') }),
  site: Object.freeze({ '읽지 못함': say('사이트 방문자 숫자 다시 읽기'), '오래됨': say('사이트 방문자 숫자 다시 모으기'), '확인 필요': say('사이트 방문자 확인하기') }),
  biz: Object.freeze({ '마감 임박': say('마감이 가까운 공모전 보기'), '변동 있음': say('경쟁사 새 소식 보기'), '확인 필요': say('사업 조사 다시 확인하기') }),
  rsi: Object.freeze({ '읽지 못함': say('시스템 건강 기록 다시 읽기'), '멈춤': say('멈춘 자동 개선 확인하기'), '끊김': say('끊긴 무인 실행 확인하기'), '확인 필요': say('시스템 건강 확인하기'), '결정 대기': say('자동 개선 제안 정하기') }),
});
/* 줄 오른쪽의 값은 그 숫자가 할 일의 까닭일 때만 세운다(남은 사용량, 새 소식과 제안의 수). 나머지 숫자는 자세히의 표로 간다 */
const LEFT_CELL = Object.freeze({ '한도 적음': 'low', '곧 소진': 'depleting' });
const CHECK_META = Object.freeze({
  // 낱말을 정한 조건의 서비스 가운데 남은 양이 가장 적은 하나. %로 아는 것을 크레딧보다 먼저 본다
  ai: (x, word, cells) => { const of = (cells || []).filter(w => isObj(w) && w.c === LEFT_CELL[word] && flat(w.name) && flat(w.left)).sort((a, b) => !a.left.endsWith('%') - !b.left.endsWith('%') || parseFloat(a.left) - parseFloat(b.left))[0]; return of ? `${flat(of.name)} ${flat(of.left)}` : ''; },
  biz: x => (str(x.value) ? `${x.value}건` : ''),
  rsi: x => (str(x.value) ? `${x.value}건` : ''),
});
/* 자세히의 표: 계기판이 재어 둔 숫자를 이름과 값으로 */
function checkTable(x) {
  const g = isObj(x.gauge) ? x.gauge : null, v = str(x.value);
  if (x.key === 'pc') return v ? [[/^([A-Z] 드라이브)/.exec(str(g?.label))?.[1] || '남은 공간', [/전체 (.+)$/.exec(str(g?.label))?.[1], `${v}GB 여유`].filter(Boolean).join(' 가운데 ')]] : [];
  if (x.key === 'ai') return (Array.isArray(g?.items) ? g.items : []).filter(i => isObj(i) && flat(i.name)).map(i => [flat(i.name), i.relogin ? '다시 로그인 필요' : i.pct !== null && Number.isFinite(i.pct) ? `${Math.round(i.pct)}% 남음` : i.credit && Number.isFinite(i.credits) ? `${i.credits.toLocaleString('ko-KR')} 크레딧` : '확인 전']);
  if (x.key === 'update') return Array.isArray(x.fresh) && x.fresh.length ? x.fresh.filter(Array.isArray).map(([of, now, next]) => [flat(of), [flat(now) ? `지금 ${flat(now)}` : '', flat(next) ? `새 판 ${flat(next)}` : ''].filter(Boolean).join(', ')]).filter(r => r[1]) : v ? [['지금 판', v]] : [];
  if (x.key === 'backup') return v ? [['지키는 폴더', `${v}개`]] : [];
  return [];
}
/* 점검 줄을 옮긴다. rows는 괜찮은 것 판의 줄(off가 아닌 모든 줄)이고 kind는 ok, unsure, item(경고 줄이 섬), covered(조건이 모두 다른 줄로 감), todo, setup이다.
   covered의 held는 조건이 간 곳(list 오늘 목록, later 미룸뿐, seen 사람이 봤다고 넘김)이고 warn은 줄의 판정이 경고였는지, unset은 아직 시작하지 않은 것인지다.
   officeTrust는 지금 몫 안에서 끝까지 돈 회차가 있는지, unread는 그 회차가 읽지 못한 줄이다 */
export function fromCheck({ checkup = null, office = null, run = null, fixes = null, memory = null, running = false, officeTrust = false, unread = [], queue = null, collectRows = null } = {}) {
  const items = [], setups = [], rows = [];
  const hold = queueHolds(queue, collectRows);
  const officeStarted = isObj(run) && run.officeStarted === true;
  const unreadSet = new Set(Array.isArray(unread) ? unread : []);
  for (const { r: raw, from } of checkRows({ checkup, office })) {
    const r = settled(raw), held = isObj(memory?.[r.key]) ? memory[r.key] : null, trusted = officeTrust === true && !unreadSet.has(r.key);
    // 도는 동안에는 이번 실행의 판정으로, 앱을 다시 켜 본체가 잊은 줄은 저장해 둔 판정으로 세운다. 저장한 판정은 지금 몫의 회차가 읽은 것만 믿는다
    const gap = running && (r.tone === 'idle' || r.tone === 'run') && (held?.key === r.key || trusted);
    const x = held && (gap || (trusted && forgot(r, held))) ? { ...r, ...held } : r;
    const name = TODAY_ROW_NAME[x.key] || flat(x.title) || x.key;
    // 일감 자리는 이 목록 자신이라 「열기」를 세우지 않는다(4-4)
    const here = isObj(x.open) && x.open.kind === 'room' && x.open.key === 'todo';
    const base = { key: x.key, name, word: flat(x.word), open: isObj(x.open) && !here ? { ...x.open } : null, warn: x.tone === 'warn', unset: x.tone === 'idle' && x.unread !== true && UNSET_WORDS[x.key]?.includes(flat(x.word)) === true };
    if (isObj(x.setup)) setups.push({ key: x.key, setup: x.setup });
    if (x.tone === 'warn') {
      if (x.key === 'todo') {
        // 일감은 대기열이 줄마다 세운다. 자동 답장 비서가 써 둔 초안만 대기열에 없어 여기서 한 줄로 세운다
        const n = isObj(x.replies) && Number.isFinite(x.replies.n) ? x.replies.n : 0, to = n > 0 && flat(x.replies.deptId) ? { kind: 'office-feature', feature: 'auto-reply', deptId: x.replies.deptId } : null;
        if (!to) { rows.push({ ...base, kind: 'todo' }); continue; }
        const head = `답장 초안 ${n}건 확인하고 보내기`, lead = '자동 답장 비서가 써 두었습니다. 읽어 보고 보내면 목록에서 빠집니다.';
        items.push({ id: 'check:todo', src: 'check', band: 'now', rank: 105, title: head, line: firstSay(lead), meta: '', fp: fpOf('todo', head), group: null, row: 'todo', bot: checkBot('todo'),
          detail: { kind: 'card', head, lead, table: [], draft: null, facts: [], note: '', fail: false, acts: goOne([act('open', openLabel(to), 'open', { run: { open: to } })]) } });
        rows.push({ ...base, kind: 'item' });
        continue;
      }
      if (x.key === 'backup' && hold.any('backup:')) { rows.push({ ...base, kind: 'covered', held: hold.liveAny('backup:') ? 'list' : 'later' }); continue; }
      // 다른 원천으로 간 조건을 빼고, 남은 조건(알림 조각 info는 조건이 아니다)이 없으면 줄을 세우지 않는다.
      // 뺀 조건이 없으면 줄을 그대로 쓴다(조건 표가 비었거나 알림 조각뿐인 경고도 지우지 않는다). 뺐으면 남은 조건으로 낱말과 둘째 줄을 허브의 셈으로 다시 짓는다
      const kept = keptWhy(x, hold);
      const changed = !!kept && kept.length !== x.why.filter(w => isObj(w) && typeof w.c === 'string').length;
      if (changed && !whyLine(x.key, kept)) { rows.push({ ...base, kind: isObj(x.setup) ? 'setup' : 'covered', held: heldOf(x, kept, hold) }); continue; }
      const word = changed ? whyWord(x.key, kept) || '확인 필요' : flat(x.word);
      // 줄에는 까닭만 말하고, 함께 확인한 것(괜찮은 조각과 알림)은 자세히의 「확인한 내용」에 둔다. 조각이 없는 판은 줄 글을 그대로 쓴다
      const bits = (kept?.length ? whyBits(kept) : Array.isArray(x.bits) ? x.bits : []).filter(b => isObj(b) && flat(b.text));
      const need = bits.filter(b => b.bad === true).map(b => stop(b.text)), rest = bits.filter(b => b.bad !== true).map(b => stop(b.text));
      const named = CHECK_SAY[x.key]?.[word] || null;
      const line = named?.line || need.join(', ') || stop(changed ? whyLine(x.key, kept) : x.line);
      const facts = [...(named?.line ? need : []), ...(bits.length ? rest : [])];
      const bizN = x.key === 'biz' && changed ? kept.filter(w => ['competitors', 'contests', 'oss'].includes(w.c)).reduce((s, w) => s + (Number.isFinite(w.n) ? w.n : 0), 0) : null;
      const meta = CHECK_META[x.key] ? CHECK_META[x.key](bizN === null ? x : { ...x, value: bizN ? String(bizN) : '' }, word, kept) : '';
      // 「자료 모으기 켜기」는 처음 할 일 줄의 단추다. 경고인 biz 줄은 그 켜기를 집어 들지 않는다(Fable 화면 검수 F4)
      const f = isObj(fixes) && isObj(fixes[x.key]) && !(x.key === 'biz' && fixes[x.key].id === 'collect-on') ? fixes[x.key] : null;
      const acts = [];
      if (f && f.label && typeof f.id === 'string') acts.push(act('fix', flat(f.label), 'do', { busy: f.busy === true, consent: isObj(f.consent) ? { ...f.consent } : null, run: { fix: { key: x.key, id: f.id } } }));
      if (f && f.fail === true && isObj(f.failOpen) && f.failLabel) acts.push(act('failopen', flat(f.failLabel), 'open', { run: { open: { ...f.failOpen } } }));
      if (isObj(x.open)) acts.push(act('open', openLabel(x.open), 'open', { run: { open: { ...x.open } } }));
      // 줄이 제 할 일의 이름(todo)을 실었으면 그것이 제목이다(새 판이 자동 백업뿐일 때)
      const title = cutTitle(flat(x.todo) || named?.title || nameWord(name, word));
      // 가게 업무 줄은 남은 조건으로 봇을 정한다(사무실 5절). 섞였으면 얼굴은 기획 봇이고 두 봇의 수에 든다
      const bb = x.key === 'biz' ? bizBots(kept ?? x.why) : null;
      items.push({ id: 'check:' + x.key, src: 'check', band: 'now', rank: 600 + runRank(x.key), title, line, meta, fp: fpOf(x.key, word, need.join('\n') || line), group: null, row: x.key, ...(ACCOUNT_ROWS.includes(x.key) ? { acct: true } : {}),
        bot: bb ? bb.bot : checkBot(x.key), ...(bb && bb.bots.length > 1 ? { bots: bb.bots } : {}),
        detail: { kind: 'card', head: title, lead: line, table: checkTable(x), draft: null, facts, note: f ? flat(f.note) : '', fail: f?.fail === true, acts: goOne(acts, a => a.id === 'fix') } });
      rows.push({ ...base, kind: 'item' });
      continue;
    }
    const okNow = x.tone === 'ok' && (from === 'checkup' || (isObj(run) && ran(x) && officeStarted) || trusted);
    rows.push({ ...base, kind: okNow ? 'ok' : isObj(x.setup) ? 'setup' : 'unsure' });
  }
  return { items, setups, rows };
}

/* AI 계정 이야기인 점검 줄과 일감(곧 바닥남, 쓸 곳이 빈 단계, 다시 로그인, 연결 확인). 둘부터는 한 줄로 묶는다(buildTodayModel) */
const ACCOUNT_ROWS = Object.freeze(['ai', 'runtime']);
const ACCOUNT_CARD = /^(?:login|read|until):/;

/* ── ② 일감(queue) ── */
const copyOf = card => { const a = (Array.isArray(card?.acts) ? card.acts : []).find(x => isObj(x) && x.kind === 'copy' && typeof x.run?.copy === 'string' && x.run.copy); return a ? a.run.copy : ''; };
/* 일감 카드의 지문: say, then, out과 복사할 초안 글(3-3 ②) */
export const queueFp = card => fpOf(card?.say, card?.then, card?.out, copyOf(card));
/* 일감의 open은 밖의 창을 여는 본체 일이다(터미널 열기, 백업 시작). 솔리오의 방을 여는 go와 달리 그 자리에서 하는 일(do)로 옮긴다 */
const QUEUE_KIND = Object.freeze({ go: 'open', copy: 'copy', mail: 'open', mark: 'mark', do: 'do', open: 'do' });
/* 동작의 열쇠: 계약의 꼴이 아니면(백업 동작의 「이름:인자」) 짧은 해시를 쓴다. 원래 열쇠는 run에 그대로 있다 */
const actKey = raw => { const s = str(raw); return /^[\w.\-]{1,40}$/.test(s) ? s : 'h' + hashText(s); };
const TIER_RANK = Object.freeze({ 1: 110, 2: 500, 3: 700, 4: 710 });
function queueActs(card) {
  const acts = (Array.isArray(card.acts) ? card.acts : []).filter(a => isObj(a) && typeof a.id === 'string' && QUEUE_KIND[a.kind] && typeof a.label === 'string' && a.label)
    .map(a => act(actKey(a.id), flat(a.label), QUEUE_KIND[a.kind], { ends: a.kind === 'mark', undo: a.kind === 'mark', ...(a.kind === 'mark' && flat(card.done) ? { said: flat(card.done) } : {}), run: { queue: { key: card.key, act: a.id, kind: a.kind } } }));
  // 노란 단추는 메일 열기가 있으면 그것, 없으면 맨 앞 동작(3-3 ②)
  return goOne(acts, acts.some(a => a.run.queue.kind === 'mail') ? a => a.run.queue.kind === 'mail' : (a, i) => i === 0);
}
/* 줄에는 첫 문장만 세우고 나머지는 자세히에서 읽는다 */
const firstSay = text => /^(.+?[.!?])\s+\S/.exec(text)?.[1] || text;
function agendaClockWords(at, now = Date.now()) {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '';
  const n = new Date(now);
  const h = d.getHours(), m = d.getMinutes();
  const ap = h < 12 ? '오전' : '오후', h12 = h % 12 === 0 ? 12 : h % 12;
  const clock = m > 0 ? `${ap} ${h12}시 ${m}분` : `${ap} ${h12}시`;
  if (Number.isFinite(n.getTime()) && d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return clock;
  const yr = Number.isFinite(n.getTime()) && d.getFullYear() !== n.getFullYear() ? `${d.getFullYear()}년 ` : '';
  return `${yr}${d.getMonth() + 1}월 ${d.getDate()}일 ${clock}`;
}
/* 일정에서 오는 줄. 말과 종류는 본체가 정한다(src/solio-agenda-model.cjs summary). 오늘 약속(go)은 알고 있으면 되는 일이라 「확인했어요」로 끝나고,
   준비(prep), 결과(result), 보낼 글(reply)은 방을 열지 않고 카드에서 답한다. 답은 일정에 적히고(orb-face/ops-agenda.mjs agendaAct) 되돌릴 수 있다 */
const AGENDA_TODO = Object.freeze({ prep: ' 준비하기', result: ' 결과 적기', reply: ' 자료 보내기' });
/* 준비는 셋까지 잇달아 선다. 이름이 같으면 방금 끝낸 카드가 되돌아온 것으로 보인다 */
const AGENDA_STEP = Object.freeze({ quote: ' 견적 준비하기', review: ' 자료 확인하기' });
/* 일정 줄은 셋까지만 세운다. 본체는 넉넉히 보내고 넘긴 줄을 거른 뒤에 자르므로, 하나를 넘기면 뒤에 있던 일이 선다. 오늘 약속(go)은 급한 일이 쌓여도 잘리지 않는다 */
const AGENDA_SHOWN = 3, isAgenda = i => i.id.startsWith('queue:agenda-');
const agendaCut = items => { const top = new Set(items.filter(isAgenda).sort((x, y) => !!y.go - !!x.go || x.rank - y.rank).slice(0, AGENDA_SHOWN)); return items.filter(i => !isAgenda(i) || top.has(i)); };
function agendaActs(raw, id) {
  const end = (name, label, said, input, back, more) => act(name, label, 'mark', { ends: true, undo: true, run: { agenda: { ...input, id, say: said, back: { ...back, id }, ...more } } });
  const result = (name, label, said, to, from = { action: 'result', result: 'pending' }, more) => end(name, label, said, { action: 'result', result: to }, from, more);
  const open = act('open', raw.kind === 'prep' ? '준비할 것 보기' : '일정 보기', 'open', { run: { open: { kind: 'room', key: 'chief', agenda: true, agendaId: id } } });
  if (raw.kind === 'go') return goOne([act('seen', '확인했어요', 'skip', { ends: true, undo: true, said: '확인한 것으로 적었습니다.', run: { ledger: 'known' } }), open], a => a.id === 'seen');
  if (raw.kind === 'prep' && raw.step) return goOne([end('ready', '챙겼어요', '챙긴 것으로 적었습니다.', { action: 'step', key: raw.step, done: true }, { action: 'step', key: raw.step, done: false }), open], a => a.id === 'ready');
  if (raw.kind === 'result') return goOne([result('done', '잘 마쳤어요', '잘 마친 것으로 적었습니다.', 'completed'), result('asked', '자료를 보내기로 했어요', '보낼 글을 써 두었습니다.', 'requested'),
    result('no', '거절하셨어요', '거절하신 것으로 적었습니다.', 'declined', { action: 'allow' }, { pass: true }), open], a => a.id === 'done');
  if (raw.kind === 'reply' && raw.draft) return goOne([act('copy', '보낼 글 복사', 'copy', { run: { agenda: { copy: raw.draft } } }), result('sent', '보냈어요', '보낸 것으로 적었습니다.', 'completed', { action: 'result', result: 'requested' }), open]);
  return goOne([open]);
}
function fromAgendaRow(raw, now, i) {
  if (!isObj(raw)) return null;
  const rawTitle = flat(raw.title), lead = flat(raw.detail) || '적어 둔 일정을 확인해 주세요.';
  if (!rawTitle && !flat(raw.detail)) return null;
  const rawId = flat(raw.id) || 'today', kind = /^[a-z]{1,8}$/.test(raw.kind) ? raw.kind : '', go = kind === 'go', urgent = raw.urgent === true, todo = (kind === 'prep' && AGENDA_STEP[raw.step]) || AGENDA_TODO[kind] || '';
  const at = [raw.start, raw.at].find(v => typeof v === 'number' && Number.isFinite(v) && v > 0) || 0;
  const title = cutTitle(rawTitle || '일정 확인하기', TITLE_MAX - todo.length) + todo;
  const then = (Array.isArray(raw.then) ? raw.then : []).filter(x => isObj(x) && flat(x.title) && Number.isFinite(x.start));
  return {
    id: 'queue:agenda-' + safeKey(rawId).slice(0, 96) + (kind && !go ? '-' + kind : ''), src: 'queue', band: 'now', rank: (urgent ? 108 : 180) - (go ? 1 : 0) + i / 1000,
    title, line: firstSay(lead), meta: !go || !urgent || at <= now ? '' : at - now <= 18e5 ? '곧 시작' : raw.leave > now ? '곧 출발' : '',
    // 확인한 약속은 시작이 가까워지면 한 번 다시 선다. 뒤의 약속이 늘거나 준비를 마친 것으로는 다시 서지 않는다
    fp: go ? fpOf('agenda', rawId, title, at, urgent ? '1' : '0') : fpOf('agenda', rawId, kind, title, lead),
    group: null, row: null, bot: queueBot('agenda-'), ...(go ? { go } : {}),
    detail: { kind: 'card', head: title, lead, draft: str(raw.draft) ? { label: '보낼 글', text: raw.draft } : null, facts: [], note: '',
      table: then.length ? [['그다음', `${agendaClockWords(then[0].start, now)} ${flat(then[0].title)}${then.length > 1 ? ` 외 ${then.length - 1}건` : ''}`]] : [],
      acts: agendaActs({ ...raw, kind }, str(raw.id)) },
  };
}
export function fromQueue(queue, now = Date.now()) {
  const out = [];
  [queue?.agenda].flat().forEach((raw, i) => { const ag = fromAgendaRow(raw, now, i); if (ag) out.push(ag); });
  (Array.isArray(queue?.queue) ? queue.queue : []).forEach((card, i) => {
    if (!isObj(card) || typeof card.key !== 'string' || !card.key) return;
    const setup = card.key.startsWith('firstrun:');
    // 제목은 할 일의 이름(todo)이고 까닭은 둘째 줄이 말한다. 이름이 없는 카드는 그 카드의 말(say)을 그대로 쓴다
    const named = flat(card.todo), title = cutTitle(named || card.say || '확인할 일') || '확인할 일', line = flat((named && card.todoLine) || card.then);
    const draft = copyOf(card), reply = card.key.startsWith('quote:'), acts = queueActs(card);
    out.push({ id: 'queue:' + safeKey(card.key), src: 'queue', band: setup ? 'setup' : 'now', rank: (setup ? 150 : TIER_RANK[card.tier] || 710) + i / 1000,
      title, line: firstSay(line), meta: '', fp: queueFp(card), group: reply ? 'reply' : null, row: null, bot: queueBot(card.key), ...(ACCOUNT_CARD.test(card.key) ? { acct: true } : {}),
      // 문의 묶음 안에서 쓸 이름과 손님 글. 일감의 문의는 메일 제목만 안다
      ...(reply ? { ask: { who: cutTitle(card.who || title), said: flat(card.subject) ? `「${flat(card.subject)}」` : flat(card.then), lead: flat(card.caution) } } : {}),
      // 쪽글은 나가는 것 한 줄이다. 누를 것이 없는 카드(Windows 확인 기다림)는 무엇을 하면 빠지는지를 대신 말한다
      detail: { kind: 'card', head: title, lead: line, table: [], draft: draft ? { text: draft } : null, note: flat(card.out) || (acts.length ? '' : flat(card.wait)), acts } });
  });
  return out;
}
/* 대기열을 세울 때 넘길 done(3-4): 장부에 지문이 있고 지금 카드와 다른 열쇠만 빼서 다시 서게 한다. 지문이 없는 done은 끝낸 일로 둔다 */
export function doneForQueue(done, ledger, cards) {
  const d = isObj(done) ? { ...done } : {};
  const rows = isObj(ledger?.rows) ? ledger.rows : {};
  for (const card of Array.isArray(cards) ? cards : []) {
    if (!isObj(card) || typeof card.key !== 'string' || typeof d[card.key] !== 'number') continue;
    const row = rows['queue:' + safeKey(card.key)];
    if (isObj(row) && typeof row.fp === 'string' && row.fp !== queueFp(card)) delete d[card.key];
  }
  return d;
}

/* ── ③ 가게 업무(ops) ── */
const OPS_NOW = Object.freeze(['balance', 'delivery', 'wait']);
const OPS_WEEK = Object.freeze(['shop', 'tax', 'faq', 'work']);
const DATED = /\d{4}-\d{2}-\d{2}/;
/* 지문(3-3 ③): 견적 비서 문의는 제목, detail, 초안. 다른 카드는 종류, 제목, 초안과 날짜가 든 줄을 뺀 detail */
export function opsFp(card) {
  if (card?.kind === 'lead') return fpOf(card.title, card.detail, card.draft);
  return fpOf(card?.kind, card?.title, card?.draft, lines(card?.detail).filter(s => !DATED.test(s)).join('\n'));
}
const ESTIMATE = '견적 비서에서 보기';
/* 이미 끝낸 것을 되돌리는 고르기(준비 표시 취소, 접수처 선택 해제, 새 메일 확인 중지, 처리 표시 지우기, 제안에서 빼기).
   목록에 두지 않는다. 되돌릴 때는 가게 업무에서 한다 */
const OPS_UNDO = /(?:취소|해제|중지|지우기|빼기|끄기)$/;
/* 그날 볼 것을 한 장으로 묶은 카드와, 메일 문의를 먼저 읽어 두는 일을 켜고 끄는 카드. 앞의 것은 목록이 곧 그 묶음이고,
   뒤의 것은 꺼져 있을 때만 처음 할 일로 선다(mailOff). 둘 다 업무 줄로 세우지 않는다 */
const OPS_DIGEST = Object.freeze(['order-day', 'order-watch']);
/* 메일 문의를 먼저 읽어 두는 일이 꺼져 있고 이 PC에서 켤 수 있는가. 이번에만 켜 두신 것도 켜진 것이다 */
export const mailOff = data => isObj(data) && data.mail?.on !== true && (Array.isArray(data.cards) ? data.cards : [])
  .some(c => c?.id === 'order-watch' && Array.isArray(c.choices) && c.choices.some(x => x?.id === 'on'));
/* 문의 묶음 안에서 쓸 이름: 「김서연님 문의에 답하기」의 뒷말을 뺀다(묶음 제목이 이미 답하기다) */
const askName = title => title.replace(/(문의|연락)에 (?:답하기|답변이 필요합니다\.?)$/, '$1').replace(/^(.+)님께 다시 연락하기$/, '$1님께 다시 연락');
/* 가게 업무의 줄(2026-12-22): 본체(src/solio-daily-brief.cjs)가 종류마다 하나씩 낸 카드이고, 여는 자리(open)가 있는 것이 이것이다. 첫 줄은 설명, 나머지 줄은 「이름  값」이다.
   끝내는 일은 그 방에서 하고, 끝나면 카드가 없어져 줄도 빠진다. 넘긴 줄은 카드 번호에 날짜가 있어 다음 날 남아 있으면 다시 선다.
   주문의 줄은 넘긴 날에도 새 주문이나 새 답이 더해지면 다시 선다(지문 뒤에 붙는 주문 번호) */
const WORK_RANK = Object.freeze({ hand: 107, change: 118, reply: 119, eve: 204, money: 205, quiet: 206, send: 207, cash: 208, job: 209, people: 390 });
function fromWork(c, at) {
  // 손님께 먼저 연락하는 일은 오늘이 아니라 이번 주의 일이다. 넘기면 그 주에는 다시 서지 않는다(번호가 주마다 바뀐다)
  const name = /^day-([a-z]+)-/.exec(c.id)?.[1], week = name === 'people';
  const [lead = '', ...rest] = lines(dayWords(str(c.detail), at)), title = cutTitle(dayWords(flat(c.title), at)) || '확인할 일';
  // 시각은 말하는 대로 읽는다. 사장님이 지은 이름(왼쪽)은 손대지 않는다
  const line = clockKo(flat(lead)), table = rest.map(s => { const i = s.indexOf('  '); return i < 0 ? [flat(s), ''] : [flat(s.slice(0, i)), clockKo(flat(s.slice(i)))]; });
  return { id: 'ops:' + safeKey(c.id), src: 'ops', band: week ? 'week' : 'now', rank: WORK_RANK[name] || 209, title, line, meta: '', fp: idsFp(fpOf(c.id), c.ids),
    group: null, row: null, bot: opsBot(str(c.kind), c.id),
    detail: { kind: 'card', head: title, lead: line, table, draft: null, facts: [], note: '', acts: goOne([
      act('panel', flat(c.label) || '자세히 보기', 'open', { run: { ops: { id: c.id, panel: true, open: { ...c.open } } } }),
      week ? act('skip', '이번 주는 넘기기', 'skip', { ends: true, undo: true, said: '이번 주는 넘겼습니다.', run: { ledger: 'skip' } }) : passAct()]) } };
}
/* 그 자리에서 끝낼 수 있는 가게 일(2026-12-23, solio-today-work.mjs). 본체가 주문을 함께 실어 준 카드다. 주문마다 제 단추와 지문을 갖고, 넘기기도 주문마다 적는다 */
function fromWorkPack(c, today, at) {
  const p = workPack(c, today);
  if (!p) return null;
  const row = fromWork(c, at), key = id => `${row.id}:${safeKey(id)}`;
  return { row, many: p.many, lead: p.lead, more: p.more, unit: p.unit, jobs: p.jobs.map(j => ({ ...j, key: key(j.key), title: cutTitle(j.title), who: cutTitle(j.who, 40), fp: fpOf(c.id, j.key, ...j.mark.map(String)),
    acts: goOne(j.acts.map(a => (a.kind === 'skip' ? passAct()
      : act(a.id, a.label, a.kind, { ends: a.ends === true, run: { ops: { id: c.id, ...a.run, ...(a.said ? { say: a.said } : {}) } } })))) })) };
}
/* 하나면 그 일이 그대로 카드이고, 여럿이면 문의 묶음처럼 한 줄에서 하나씩 펼친다. 줄의 열쇠는 하나만 남아도 그대로라 보던 자리를 잃지 않는다. 그래서 단추의 임자(owner)는 줄이 아니라 그 일이다 */
function packItem(p, jobs, ui) {
  const base = { ...p.row }, one = jobs.length === 1 ? jobs[0] : null, cur = jobs.find(j => j.key === ui.ask || j.key === ui.sel) || jobs[0];
  if (one) return { ...base, owner: one.key, title: one.title, line: one.lead, fp: one.fp, detail: { kind: 'card', head: one.title, lead: one.lead, table: one.table, draft: one.draft, facts: [], note: '', acts: one.acts } };
  const title = cutTitle(p.many(jobs.length, jobs));
  return { ...base, title, line: jobs.map(j => j.who).slice(0, 2).join(', '), fp: fpOf(...jobs.map(j => j.fp)),
    detail: { kind: 'reply', head: title, lead: p.lead, cur: cur.key, more: p.more, unit: p.unit,
      asks: jobs.map(j => ({ id: j.key, key: j.key, who: j.who, title: j.title, when: j.when, said: '', lead: j.lead, table: j.table, facts: [], draft: j.draft?.text || '', label: j.draft?.label || '', note: '', fail: false, fp: j.fp, acts: j.acts })) } };
}
/* 단추의 임자. 묶음이 하나로 줄어든 가게 일은 줄 열쇠와 임자가 다르다 */
const ownerOf = i => i.owner || i.id;
/* kept는 답장 조정기가 문의마다 쥔 것이다(적던 글과 값, 막 누른 것) */
export function fromOps(data, at = Date.now(), kept = null) {
  const items = [], asks = [], packs = [];
  for (const c of Array.isArray(data?.cards) ? data.cards : []) {
    // 본체가 답장까지 써 준 메일 문의. 글과 단추는 답장 모듈이 정하고 여기서는 줄 계약의 꼴로만 세운다. 보내는 중이면 세우지 않는다
    if (isObj(c) && isObj(c.reply)) {
      const p = replyAsk(c, kept?.get(replyKey(c)) || null, at);
      if (p) asks.push({ ...p, fp: fpOf(...p.fp), acts: goOne(p.acts.map(({ id, label, kind, ...more }) => act(id, label, kind, more)), a => a.id === p.go) });
      continue;
    }
    if (isObj(c) && isObj(c.open) && typeof c.id === 'string' && c.id) { const p = fromWorkPack(c, data.asOf, at); if (p) packs.push(p); else items.push(fromWork(c, at)); continue; }
    // 「찾은 것이 없다」, 「자료를 채워 달라」 같은 결과는 할 일이 아니다. 가게 업무에 그대로 있다
    if (!isObj(c) || typeof c.id !== 'string' || !c.id || OPS_DIGEST.includes(c.id) || !opsTask(c)) continue;
    const r = readOps(c, at);
    const id = 'ops:' + safeKey(c.id), title = cutTitle(r.title || '확인할 일') || '확인할 일', draft = flat(c.draft) && c.blocked !== true ? str(c.draft) : '';
    // 끊긴 메일함을 그대로 두면 문의가 없는 줄 아시게 된다. 지금 하실 일로 세우고, 단추는 다시 잇는 자리를 연다
    const fp = opsFp(c), kind = str(c.kind), lead = kind === 'lead', cut = c.id === 'order-mail-lost', now = cut || ((lead || OPS_NOW.includes(kind)) && !opsDataError(c));
    const run = more => ({ ops: { id: c.id, ...more } });
    const choices = (Array.isArray(c.choices) ? c.choices : []).filter(x => isObj(x) && typeof x.id === 'string' && x.id && flat(x.label));
    const forward = choices.filter(x => !OPS_UNDO.test(flat(x.label)));
    // 이번 주 카드에 되돌리는 고르기만 남았으면 이미 끝낸 일이다(서류 준비 표시 완료, 새 메일 확인 켜짐)
    if (!now && choices.length && !forward.length) continue;
    const copy = act('copy', kind === 'shop' ? '바꿀 글 복사' : '초안 복사', 'copy', { run: run({ copy: true }) });
    const panel = act('panel', '가게 업무에서 보기', 'open', { run: run({ panel: true }) });
    const estimate = act('estimate', ESTIMATE, 'open', { run: run({ estimate: true }) });
    const mark = (how, label) => act(how, label, 'mark', { ends: true, undo: true, run: run({ mark: how }) });
    const picks = n => forward.slice(0, n).map((x, i) => act('ch' + i, flat(x.label), 'do', { ends: true, run: run({ choose: x.id }) }));
    const skip = act('skip', '이번에는 넘기기', 'skip', { ends: true, undo: true, said: '이번에는 넘겼습니다.', run: { ledger: 'skip' } });
    // 만들어 둔 파일(납품 ZIP, 세무사께 드릴 엑셀, 발주서)을 업무 폴더에 저장한다. 초안을 복사하면 되는 카드와 점검 보고서뿐인 가게 안내에는 세우지 않는다
    const make = c.canExport === true && flat(c.label) && kind !== 'shop' && (!draft || kind === 'delivery') ? [act('make', flat(c.label), 'do', { run: run({ make: true }) })] : [];
    let acts;
    // 견적 비서에서 온 문의(열쇠가 inbox-)는 가게 업무가 끝냄을 모른다. 주문처럼 고르기가 달린 문의는 아래 길로 간다
    if (cut) acts = [act('estimate', '다시 잇기', 'open', { run: run({ estimate: true }) })];
    else if (lead && c.id.startsWith('inbox-') && !choices.length) acts = draft ? [copy, estimate, mark('sent', '보냈어요')] : c.blocked === true ? [estimate] : [estimate, mark('seen', '확인했어요')];
    // 초안이 있는 손님 일: 복사해 보내고 끝낸다. 문의와 빈자리의 고르기(이 연락은 처리했어요, 직접 연락했어요)는 가게 업무가 끝냄을 아는 길이라 보냈어요를 대신한다.
    // 파일을 함께 보내는 납품은 파일부터 만든다
    else if (now && draft) acts = (lead || kind === 'wait') && forward.length ? [copy, ...picks(2), panel] : [...make, copy, mark('sent', '보냈어요'), ...picks(1), panel];
    else acts = [...picks(draft ? 1 : now ? 3 : 2), ...make, ...(draft ? [copy] : []), ...(forward.length ? [] : [mark('seen', '확인했어요')]), panel, ...(!now && forward.length ? [skip] : [])];
    if (lead && draft) { asks.push({ id, key: id, who: askName(title), when: r.ref, said: r.said, draft, note: r.tip, fp, acts: goOne(acts, a => a.id === 'copy') }); continue; }
    // 이미 연락하고 손님의 답을 기다리는 줄은 지금 하실 일이 아니라 이번 주의 맨 위에 선다. 기한이 지나면 본체가 다른 이름으로 올려 오늘로 돌아온다
    const waits = kind === 'wait' && / 응답 대기$/.test(str(c.title)), band = now && !waits ? 'now' : 'week';
    const rank = waits ? 380 : now ? (lead ? 120 : 200 + OPS_NOW.indexOf(kind)) : 800 + (OPS_WEEK.includes(kind) ? OPS_WEEK.indexOf(kind) : OPS_WEEK.length);
    items.push({ id, src: 'ops', band, rank, title, line: r.line, meta: r.meta, fp, group: null, row: null, bot: opsBot(kind, c.id),
      detail: { kind: 'card', head: title, lead: r.lead, table: r.table, draft: draft ? { text: draft, label: OPS_DRAFT[kind] || '초안' } : null, facts: r.facts, preview: r.preview,
        note: '', acts: goOne(acts, now && draft ? a => a.id === (make.length ? 'make' : 'copy') : null) } });
  }
  return { items, asks, packs };
}

/* 돈 줄(2026-12-16, docs/디자인/솔리오_돈줄_20261216): 매출 장부의 요약에서 선다. 원천은 가게 업무(ops) 그대로이고 열쇠는 ops:money-로 시작한다.
   같은 건의 정산 카드가 이미 줄로 섰으면 새 줄을 세우지 않고 그 줄에 기한과 「받았어요」를 더한다(items를 고쳐 준다) */
export function fromMoney(money, { cards = [], shop = '', items = [] } = {}) {
  const standing = new Set(items.map(i => i.id));
  const shown = new Set((Array.isArray(cards) ? cards : []).filter(c => isObj(c) && standing.has('ops:' + safeKey(c.id))).map(c => c.id));
  const { rows, joins, gone } = readMoney(money, { cards, shop, shown });
  // 가게 업무 카드는 매출 장부에 적힌 입금을 모른다. 그 줄에서 받았다고 적으면 목록 장부에도 그 카드의 지문으로 끝냄을 적어 줄을 접는다(done)
  const actOf = (a, id, done = '') => act(a.id, a.label, a.kind, a.mark ? { ends: true, undo: true, run: { ops: { mark: a.mark } } } : { ends: a.ends === true, run: { ops: { money: { ...a.run, ...(a.say ? { row: id, say: a.say } : {}) } }, ...(done ? { done } : {}) } });
  const left = new Set([...gone].map(id => 'ops:' + safeKey(id)));
  const joined = items.filter(it => !left.has(it.id)).map(it => {
    const j = [...joins].find(([id]) => 'ops:' + safeKey(id) === it.id)?.[1];
    if (!j) return it;
    if (j.hold) {
      const rest = it.detail.acts.filter(a => a.kind !== 'copy' && a.kind !== 'mark').slice(0, ACTS_MAX - 1);
      const title = cutTitle(j.hold.title);
      return { ...it, fp: weekFp(it.fp, j.week), title, line: j.hold.line, meta: '', detail: { ...it.detail, head: title, lead: j.hold.line, draft: null, table: [...it.detail.table, j.table], note: j.note, acts: goOne([actOf(j.hold.act, it.id), ...rest], a => a.id === j.hold.act.id) } };
    }
    const acts = [...it.detail.acts];
    if (j.act && acts.length < ACTS_MAX) acts.splice(Math.max(1, acts.length - 1), 0, actOf(j.act, it.id, weekFp(it.fp, j.week)));
    return { ...it, fp: weekFp(it.fp, j.week), detail: { ...it.detail, table: j.table ? [...it.detail.table, j.table] : it.detail.table, note: it.detail.note || j.note, acts } };
  });
  return { items: joined, rows: rows.map(r => {
    const [head, sub] = r.key, id = `ops:${head}-${safeKey(sub)}`, title = cutTitle(r.title);
    return { id, src: 'ops', band: r.band, rank: r.rank, title, line: r.line, meta: r.meta, fp: fpOf(head, ...r.fp), group: null, row: null, bot: 'money',
      detail: { kind: 'card', head: title, lead: r.lead, table: r.table, draft: r.draft, facts: r.facts, preview: r.preview || null, note: r.note, acts: goOne(r.acts.map(a => actOf(a, id)), a => r.acts.find(x => x.go === true)?.id === a.id) } };
  }) };
}
/* 안내문에 쓸 가게 이름: 내 가게 정보의 이름, 없으면 짧은 하는 일(「망원동 1인 사진관」). 문장으로 적은 긴 글은 쓰지 않는다 */
function shopName(canon) {
  const doc = isObj(canon?.canon) ? canon.canon : null, name = flat(doc?.identity?.brandName), one = flat(doc?.identity?.oneLiner);
  return name || (one.length <= 24 && !/[.!?다요]$/.test(one) ? one : '');
}
/* 한 원천의 두 판(가게 업무와 매출 장부)의 읽은 상태를 하나로. 하나만 읽었으면 partial이라 읽은 줄은 서고 읽지 못한 곳으로 센다 */
export function joinStates(a, b) {
  const both = [a, b].filter(s => s && s !== 'none');
  if (!both.length) return 'none';
  if (both.includes('loading')) return 'loading';
  if (both.every(s => s === 'failed')) return 'failed';
  return both.some(s => s === 'failed' || s === 'partial') ? 'partial' : 'ready';
}

/* ── ④ 모은 자료(collect): 마감 7일 안 공모전만 ── */
export const collectFp = c => fpOf(c?.id, c?.deadline);
export function fromCollect(snap, now = Date.now()) {
  if (!isObj(snap) || snap.ok === false) return [];
  let list = [];
  try { list = contestItems(snap, 'fit', now); } catch { list = []; }
  return list.filter(i => Number.isInteger(i?.dday?.days) && i.dday.days >= 0 && i.dday.days <= 7).sort((a, b) => a.dday.days - b.dday.days).map(i => {
    const d = i.dday.days, title = cutTitle(i.title);
    // 노란 단추는 모은 자료의 그 공고다. 둘째 단추는 공고 원문이다. 앱 창은 SYNK 주소만 열어 링크로는 열리지 않으므로,
    // 번호 둘만 들고 가 본체가 기록의 주소를 출처 목록의 도메인인지 본 뒤 기본 브라우저로 연다(notice-link.cjs, 10절에서 푼 일).
    // 원문을 열거나 모은 자료를 펼치면 본 표시(seen)를 보낸다(3-3 ④, 3-4)
    const source = collectSourceArgs(snap, i.id);
    const acts = [act('look', '모은 자료에서 보기', 'open', { run: { open: { kind: 'collect' } } }),
      ...(source ? [act('source', '원문 열기', 'open', { run: { collect: source } })] : []),
      act('skip', '이번 공고는 넘기기', 'skip', { ends: true, undo: true, said: '이번 공고는 넘겼습니다.', run: { ledger: 'skip' } })];
    const table = [['마감', d === 0 ? `${i.deadlineText}, 오늘` : `${i.deadlineText}, ${d}일 남음`], ...(i.scale ? [['지원 규모', i.scale]] : []), ...(i.why ? [['맞는 까닭', i.why]] : [])];
    return { id: 'collect:' + safeKey(i.id), src: 'collect', band: 'week', rank: 400 + d, title, line: flat(i.organizer), meta: d === 0 ? '오늘 마감' : `${d}일 남음`,
      fp: collectFp(i), group: null, row: null, bot: 'grant', detail: { kind: 'card', head: title, lead: '모은 자료 가운데 내 가게와 맞는 공고입니다.', table, draft: null, note: '', acts: goOne(acts, a => a.id === 'look') } };
  });
}

/* ── ④-2 정해진 때에 솔리오가 스스로 한 일의 줄 ──
   모은 자료(fromCollect)와 섞지 않는다. 점검 줄은 모은 자료의 수를 세어 판정하므로, 여기서 낸 줄은 그 수(kLive)에 넣지 않는다.
   글과 차례는 solio-bots-model.mjs가 정하고 여기서는 줄 계약의 꼴로만 세운다 */
export function fromBots(bots, now = Date.now()) {
  return readBots(bots?.snap, { values: bots?.values, now }).map(r => {
    const head = cutTitle(r.head), acts = r.acts.map(a => (a.later ? later() : act(a.id, a.label, a.kind, { ends: a.ends === true, undo: a.undo === true, disabled: a.disabled === true, ...(a.said ? { said: a.said } : {}), run: a.run })));
    // 정해진 때에 스스로 한 일은 모두 기획 봇의 일이다. 끝내지 못함과 다음 때 줄은 찾은 것이 아니라 사무실의 수에 들지 않는다
    return { id: `${r.src}:${safeKey(r.key)}`, src: r.src, band: r.band, rank: r.rank, title: cutTitle(r.title), line: r.line, meta: r.meta, fp: fpOf(...r.fp), group: null, row: null,
      bot: r.src === 'setup' ? setupBot(r.key) : 'grant', ...(r.key === 'bot-fail' ? { failed: true } : {}), ...(r.key === 'bot-later' ? { later: true } : {}),
      detail: { kind: r.kind, head, lead: r.lead, table: r.table, draft: null, note: r.note, ...(r.fields ? { fields: r.fields, preview: null } : {}), acts: goOne(acts, a => r.acts.find(x => x.go === true)?.id === a.id) } };
  });
}

/* ── ④-3 휴대폰 통화 읽기의 점검 봇 줄(12-19) ──
   켜 둔 계정의 휴대폰이 보이지 않거나 받아쓸 수 없을 때만 하나 선다. 글은 solio-calls-model.mjs가 정한다 */
export function fromCalls(calls) {
  const r = callsTodayRow(calls?.snap);
  if (!r) return [];
  const title = cutTitle(r.title);
  const acts = [act('look', CALLS_TEXT.look, 'open', { run: { open: { kind: 'shop-calls' } } }), later()];
  return [{ id: 'setup:' + r.key, src: 'setup', band: 'setup', rank: 145, title, line: r.line, meta: '', fp: fpOf(...r.fp), group: null, row: null, bot: 'guard',
    detail: { kind: 'card', head: title, lead: r.lead, table: [], draft: null, note: '', acts: goOne(acts, a => a.id === 'look') } }];
}

/* ── ④-4 솔리오 표준의 기능(12-24) ──
   기능이 몇이든 본체의 얼굴 한 꼴에서 나온다(solio-std-view.mjs). 줄은 점검 원천의 것이고, 넘기신 것은 본체가 기억하므로 목록 장부에 적지 않는다.
   stay는 넘기기를 스스로 낸 줄이라는 표시다. 넘기기가 없는 줄(멈춘 기능)에 목록이 「오늘은 넘기기」를 달지 않는다.
   well은 이제 괜찮은 줄의 열쇠, fine은 괜찮은 것 판의 줄이다 */
const stdId = (id, key) => 'check:' + safeKey(`${id}:${safeKey(key)}`);
export function fromStandard(std, now = Date.now()) {
  const { rows, fine, well } = readStandard(std?.snap, { now, ask: std?.ask ?? null });
  return { fine, well: well.map(([id, key]) => stdId(id, key)), items: rows.map(r => {
    const id = stdId(r.id, r.key), title = cutTitle(r.title), line = flat(r.line);
    return { id, src: 'check', band: 'now', rank: r.rank, title, line, meta: '', fp: fpOf(...r.fp), group: null, row: id, bot: r.bot, stay: true, ...(r.door === 'subs' ? { acct: true } : {}),
      detail: { kind: 'card', head: title, lead: line, table: r.table, draft: null, facts: r.facts, note: r.note, fail: false, acts: goOne(r.acts.map(a => act(a.id, a.label, a.kind, a))) } };
  }) };
}

/* ── ⑤ 처음 할 일(setup) ── */
export const CANON_FIELDS = Object.freeze([
  Object.freeze({ key: 'oneLiner', path: Object.freeze(['identity', 'oneLiner']), label: '하는 일', hint: '예: 망원동 1인 사진관', max: 120 }),
  Object.freeze({ key: 'targetCustomers', path: Object.freeze(['audience', 'targetCustomers']), label: '손님', hint: '예: 돌잔치 앞둔 부모', max: 200 }),
  Object.freeze({ key: 'products', path: Object.freeze(['essence', 'products']), label: '상품', hint: '예: 가족사진, 웨딩 스냅', max: 300 }),
  Object.freeze({ key: 'pricing', path: Object.freeze(['essence', 'pricing']), label: '가격', hint: '예: 가족사진 25만 원', max: 300 }),
]);
export const canonValueAt = (obj, path) => path.reduce((o, k) => (isObj(o) ? o[k] : undefined), obj);
/* 웹에서 넣어 본 견적 한 건으로 미리 적을 칸(2026-12-23). 손님 칸은 웹이 묻지 않는 값이라 비워 둔다.
   가격은 앱의 다른 기능이 상품과 단가, 추가금으로 읽는 꼴이고, 케이크는 크기를 뺀 이름이 상품이다(주문 창구가 「…케이크」를 메뉴로 읽고 크기는 가격 줄에서 찾는다) */
const WEB_JOBS = Object.freeze({ cake: '케이크 공방', flower: '꽃집', nail: '네일샵', photo: '사진관', cup: '주문 제작 공방' });
export function canonFillOf(quote) {
  if (!isObj(quote) || !Object.hasOwn(WEB_JOBS, quote.industry)) return null;
  const product = str(quote.product).trim(), option = product ? str(quote.option).trim() : '';
  const won = n => `${n.toLocaleString('ko-KR')}원`, paid = n => Number.isSafeInteger(n) && n > 0;
  const menu = quote.industry === 'cake' ? product.replace(/(케이크)\s*(?:[1-6]\s*호|미니|도시락)$/, '$1') : product;
  const prices = [product && paid(quote.price) ? `${product} ${won(quote.price)}` : '', option && paid(quote.extra) ? `${option.replace(/\s*추가금$/, '')} 추가금 ${won(quote.extra)}` : ''];
  return { oneLiner: WEB_JOBS[quote.industry], products: [menu, option].filter(Boolean).join(', '), pricing: prices.filter(Boolean).join(', ') };
}
/* 앱에서 만든 첫 견적의 품목과 가격으로 미리 적을 칸. 적는 꼴은 웹에서 온 견적과 같다 */
export function quoteFillOf(o) {
  const item = str(o?.item).trim();
  if (!item || !Number.isSafeInteger(o.price) || o.price <= 0) return null;
  return { products: item.replace(/(케이크)\s*(?:[1-6]\s*호|미니|도시락)$/, '$1'), pricing: `${item} ${o.price.toLocaleString('ko-KR')}원` };
}
/* 미리 보기: 적는 대로 바뀌는 답장 초안 한 줄. 안 적은 칸은 흐린 보기 값이다 */
function canonPreview(values) {
  const slot = k => { const f = CANON_FIELDS.find(x => x.key === k), v = flat(values[k]); return v ? { text: v, filled: true } : { text: f.hint.replace(/^예: /, ''), filled: false }; };
  // 어느 업종이 적어도 말이 되는 글이다(적은 글 뒤에 조사가 갈리는 말을 붙이지 않는다)
  return { label: '문의가 오면 답장 초안을 이렇게 씁니다. 흐린 글은 적으신 말로 바뀝니다.', ask: '안녕하세요, 어떤 상품이 있고 가격은 얼마인가요?',
    parts: [{ text: '안녕하세요, ' }, slot('oneLiner'), { text: '입니다. 지금 ' }, slot('products'), { text: ' 문의를 받고 있고, 가격은 ' }, slot('pricing'), { text: '입니다. 편하신 시간을 알려 주세요.' }] };
}
/* said: 넘길 때 서는 되돌리기 알림의 글. 다시 할 자리가 처음 할 일 밖에만 있는 줄이 그 자리를 말한다(처음 안내는 설정 방, 3-3 ⑤) */
const later = (said = '') => act('later', '나중에 하기', 'skip', { ends: true, undo: true, run: { ledger: 'skip' }, ...(said ? { said } : {}) });
/* planHeld: 사업계획서 심사는 처음 안내가 물었거나 물을 일이다(안내가 남았다, 「계획서가 없어요」를 골랐다, 그 일감 카드가 이미 있다). 같은 일을 두 줄로 세우지 않는다 */
export function fromSetup({ setups = [], fixes = null, canon = null, form = null, mailOff = false, copyOff = false, opsNoFolder = false, firstrunDue = false, firstrunOpen = false, planHeld = false } = {}) {
  const out = [];
  // short는 줄에 설 짧은 글, line은 자세히에서 읽을 글이다. 짧은 글이 없으면 같은 글을 쓴다
  const card = (key, row, rank, title, short, line, acts, note = '', fail = false, said = '') => ({ id: 'setup:' + key, src: 'setup', band: 'setup', rank, title: cutTitle(title), line: stop(short || line), meta: '',
    fp: fpOf(key, title, line), group: null, row, bot: setupBot(key, row), detail: { kind: 'card', head: cutTitle(title), lead: stop(line), table: [], draft: null, note, fail, acts: goOne([...acts, later(said)]) } });
  const typing = isObj(form) && form.typing === true;
  for (const { key, setup } of setups) {
    if (!isObj(setup)) continue;
    const open = isObj(setup.open) ? { ...setup.open } : null;
    // biz 줄의 정본 채우기 설정은 내 가게 정보 채우기 폼이 대신한다(3-3 ⑤)
    if (key === 'biz' && open?.kind === 'nav' && open.target === 'design') {
      if (isObj(canon) && canon.ok === true) out.push(canonItem(canon, form));
      continue;
    }
    if (key === 'biz' && setup.fixable === 'collect-on') {
      const f = isObj(fixes?.biz) && fixes.biz.id === 'collect-on' ? fixes.biz : null;
      const acts = [];
      if (f && f.label) acts.push(act('fix', flat(f.label), 'do', { busy: f.busy === true, consent: isObj(f.consent) ? { ...f.consent } : null, run: { fix: { key: 'biz', id: f.id } } }));
      if (open) acts.push(act('open', flat(setup.label) || openLabel(open), 'open', { run: { open } }));
      out.push(card('collect', 'biz', 130, setup.title, setup.short, setup.line, acts, f ? flat(f.note) : '', f?.fail === true));
      continue;
    }
    if (key === 'biz' && open?.kind === 'room' && open.key === 'bizplan' && (planHeld === true || firstrunDue === true)) continue;
    const acts = open ? [act('open', flat(setup.label) || openLabel(open), 'open', { run: { open } })] : [];
    out.push(card(safeKey(key + '-' + (setup.title || 'setup')), key, 141, setup.title, setup.short, setup.line, acts));
  }
  // 적기 시작한 폼은 서는 조건이 풀려도 저장하거나 칸을 모두 비울 때까지 남는다(3-3 ⑤)
  if (typing && !out.some(i => i.id === 'setup:canon') && isObj(canon) && canon.ok === true) out.push(canonItem(canon, form));
  // 이은 메일함이 있으면 누른 자리에서 켜지고, 없으면 본체가 메일을 잇는 화면을 연다
  if (mailOff) out.push(card('mail', null, 110, '메일 문의 먼저 읽어 두기', '답장과 견적을 써 둡니다.', '켜 두시면 솔리오를 켤 때마다 문의 메일을 먼저 읽고 답장과 견적을 써 둡니다. 보내는 것은 사장님이 누르실 때만 합니다.',
    [act('on', '켜 두기', 'do', { run: { ops: { id: 'order-watch', choose: 'on', mail: true } } })], '', false, '가게 업무의 자료에서 언제든 켤 수 있습니다.'));
  // 문의를 손으로 넣어 답장까지 써 보신 뒤에 권한다. 메일을 먼저 권하는 동안에는 기다린다
  if (copyOff && !mailOff) out.push(card('copy', null, 115, '복사한 글 알아서 넣기', '복사만 해 오시면 답장을 써 둡니다.', '켜 두시면 카톡이나 문자에서 손님 글을 복사하고 솔리오를 앞으로 꺼내실 때 답장과 견적을 바로 써 둡니다. 솔리오가 앞으로 나온 그때 한 번만 보고, 문의가 아닌 글은 버립니다.',
    [act('on', '켜 두기', 'do', { run: { ops: { catch: true } } })], '', false, '설정에서 언제든 켤 수 있습니다.'));
  if (opsNoFolder) out.push(card('ops-folder', null, 120, '업무 폴더 고르기', '문의와 견적, 정산이 있는 폴더입니다.', '문의, 견적, 정산 자료가 있는 폴더를 고르면 솔리오가 매일 맞춰 봅니다.',
    [act('connect', '폴더 고르기', 'do', { run: { ops: { connect: true } } }), act('create', '새 폴더 만들기', 'do', { run: { ops: { create: true } } })]));
  if (firstrunDue === true && firstrunOpen !== true) out.push(card('firstrun', null, 160, '처음 안내 시작하기', 'AI 팀과 일하는 순서를 맞춥니다.', 'AI 팀과 일하는 순서를 한 번 맞춰 두면 매일 점검이 그대로 돕니다.',
    [act('start', '처음 안내 시작하기', 'open', { run: { firstrun: true } })], '', false, '처음 안내는 설정에서 언제든 다시 열 수 있습니다.'));
  return out;
}
const CANON_WEB = Object.freeze({ line: '웹에서 적은 내용을 확인합니다.', lead: '웹에서 적은 내용이 채워져 있습니다.', open: '비어 있는 손님 칸을 채우고 바꿀 곳을 고친 뒤 저장하면 됩니다.', ready: '바꿀 곳을 고친 뒤 저장하면 됩니다.' });
/* 방금 만든 견적의 상품과 가격이 미리 적혀 있을 때 */
const CANON_QUOTE = Object.freeze({ line: '방금 견적에 적은 내용을 확인합니다.', lead: '방금 견적에 적은 상품과 가격을 채워 두었습니다.', open: '비어 있는 칸만 적고 저장하면 됩니다.', ready: '바꿀 곳을 고친 뒤 저장하면 됩니다.' });
function canonItem(canon, form) {
  const doc = isObj(canon.canon) ? canon.canon : {};
  const values = {}, other = isObj(form?.other) ? form.other : {};
  for (const f of CANON_FIELDS) values[f.key] = isObj(form?.values) && typeof form.values[f.key] === 'string' ? form.values[f.key] : str(canonValueAt(doc, f.path));
  const any = CANON_FIELDS.some(f => flat(values[f.key]));
  const fields = CANON_FIELDS.map(f => ({ key: f.key, label: f.label, hint: f.hint, value: values[f.key], max: f.max, other: flat(other[f.key]) ? `다른 곳에서 적은 글: ${flat(other[f.key])}` : '' }));
  const save = act('save', '저장하기', 'do', { busy: form?.busy === true, disabled: !any, ends: true, run: { canon: true } });
  const title = '내 가게 정보 채우기', line = '네 칸만 적으면 됩니다.', web = form?.web === 'quote' ? CANON_QUOTE : form?.web === true ? CANON_WEB : null;
  // 웹에서 넣은 값이 미리 적혀 있어도 같은 줄이다. 지문은 그대로 두고 글만 바꾼다
  return { id: 'setup:canon', src: 'setup', band: 'setup', rank: 100, title, line: web ? web.line : line, meta: '',
    fp: fpOf('canon', title, line), group: null, row: 'biz', bot: setupBot('canon'),
    detail: { kind: 'form', head: '내 가게 정보 채우기', lead: web ? `${web.lead} ${str(canonValueAt(doc, ['audience', 'targetCustomers'])).trim() ? web.ready : web.open}` : '이 네 칸으로 솔리오가 답장 초안을 쓰고 맞는 자료를 모읍니다.', fields, preview: canonPreview(values),
      note: flat(form?.msg), fail: form?.fail === true, acts: goOne([save, later()], a => a.id === 'save') } };
}

/* ── 장부(3-4): 원천이 끝냄을 모르는 줄의 끝냄과 넘김 표시 ──
   today: 오늘은 넘긴 것. known: 확인한 오늘 약속. 둘 다 그날만 숨지만, 확인한 것은 넘긴 수에 들지 않는다 */
const DAY_MARKS = Object.freeze(['today', 'known']);
export function ledgerOf(raw) {
  const rows = {};
  if (isObj(raw) && raw.v === 1 && isObj(raw.rows)) {
    for (const [id, r] of Object.entries(raw.rows)) if (ITEM_ID.test(id) && isObj(r) && typeof r.fp === 'string' && Number.isFinite(r.at)) rows[id] = { fp: r.fp, at: r.at, how: str(r.how).slice(0, 20) };
  }
  return { v: 1, rows };
}
export function ledgerPrune(ledger, now = Date.now()) {
  const keep = Object.entries(ledgerOf(ledger).rows).filter(([, r]) => now - r.at <= LEDGER_DAYS * 864e5).sort((a, b) => b[1].at - a[1].at).slice(0, LEDGER_MAX);
  return { v: 1, rows: Object.fromEntries(keep) };
}
export const ledgerMark = (ledger, id, fp, how, now = Date.now()) => ledgerPrune({ v: 1, rows: { ...ledgerOf(ledger).rows, [id]: { fp: str(fp), at: now, how: str(how) } } }, now);
export const ledgerDrop = (ledger, id) => { const rows = { ...ledgerOf(ledger).rows }; delete rows[id]; return { v: 1, rows }; };
/* 합친 잔금 줄의 지문에는 기한이 지나고 흐른 주차가 붙는다. 끝낸 주차가 지나야 다시 서고, 매출 장부를 읽지 못해 주차를 모르는 동안에는 숨은 채로 있다 */
const weekFp = (fp, week) => (week ? `${fp}~w${week}` : fp);
/* 여러 주문을 묶은 줄의 지문에는 든 주문이 붙는다. 넘긴 뒤 처리해서 줄어든 것은 숨은 채로 있고, 새것이 더해지면 다시 선다 */
const idsFp = (fp, ids) => (Array.isArray(ids) && ids.length ? `${fp}~s${ids.map(hashText).sort().join('.')}` : fp);
const partsOfFp = fp => { const m = /^(.*?)(?:~s([a-z0-9.]+))?(?:~w(\d+))?$/.exec(str(fp)); return { head: m ? m[1] : str(fp), ids: m?.[2]?.split('.') || [], week: Number(m?.[3]) || 0 }; };
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const ledgerHides = (ledger, id, fp, at) => {
  const r = ledger?.rows?.[id];
  if (!isObj(r) || (DAY_MARKS.includes(r.how) && !sameDay(r.at, at))) return false;
  const was = partsOfFp(r.fp), now = partsOfFp(fp);
  return was.head === now.head && now.week <= was.week && now.ids.every(x => was.ids.includes(x));
};

/* ── 머리(3-1의 표 하나) ──
   first, next: 매일 점검 모듈의 몫 말 { kind: 'soon' | 'at' | 'off', words } */
export function listHead({ running = false, loading = false, failed = 0, halted = false, n = 0, setupOnly = false, fresh = false, w = 0, ranOnce = true, first = null, next = null } = {}) {
  const N = countWords(n);
  const when = (x, tail) => (x?.kind === 'soon' ? `잠시 뒤 ${tail}` : x?.kind === 'at' && flat(x.words) ? `${flat(x.words)} ${tail}` : '');
  let l1, l2, sub = '';
  if (running) { l1 = '오늘 할 일을'; l2 = '점검하는 중입니다.'; }
  else if (loading && !n) { l1 = '오늘 할 일을'; l2 = '모으는 중입니다.'; }
  else if (loading) { l1 = '오늘 직접 하실 일은'; l2 = `지금까지 ${N}입니다.`; }
  else if (n && setupOnly && fresh) { l1 = '반갑습니다.'; l2 = `${N}만 해 두세요.`; }
  else if (n) { l1 = '오늘 직접 하실 일은'; l2 = `${N}입니다.`; }
  else if (failed > 0) { l1 = '오늘 보이는 일은'; l2 = '없습니다.'; sub = `${placeWords(failed)}을 읽지 못해 다 확인하지는 못했습니다.`; }
  else if (halted) { l1 = '오늘 보이는 일은'; l2 = '없습니다.'; sub = '점검이 중간에 멈춰 다 확인하지는 못했습니다.'; }
  else if (!ranOnce) { l1 = '준비를 마쳤습니다.'; l2 = when(first, '첫 점검을 합니다.') || '아래 점검 단추를 누르면 첫 점검을 합니다.'; }
  else { l1 = '오늘 할 일은'; l2 = '다 끝났습니다.'; sub = when(next, '다시 점검하고, 새로 생긴 일만 여기에 올립니다.') || '다시 점검하면 새로 생긴 일만 여기에 올립니다.'; }
  if (!n && w > 0) sub = [sub, `이번 주 안에 할 일 ${countWords(w)}는 아래에 있습니다.`].filter(Boolean).join(' ');
  return { l1, l2, sub };
}

/* 점검 단추의 글(3-1): 지금의 TODAY_CTA 그대로. 이번 실행에 끝난 회차 뒤에만 「다시」이고, 저절로 돈 회차 뒤의 백업 단추는 「다시」를 붙이지 않는다 */
function ctaOf(check) {
  const a = isObj(check?.checkup?.actions) ? check.checkup.actions : {};
  const kind = a.free ? 'free' : a.backup ? 'backup' : 'plain';
  const r = isObj(check?.run) ? check.run : null;
  const rows = checkRows(check);
  const anyRan = !!r && rows.some(({ r: x, from }) => ran(x) && (from === 'checkup' || r.officeStarted === true));
  const done = !!r && (r.stage === 'done' || (r.stage === 'aborted' && anyRan));
  const again = done && (kind === 'plain' || r.auto !== true);
  return { label: TODAY_CTA[again ? `${kind}Again` : kind], off: rows.length === 0 };
}
/* 도는 차례(3-1): 네 묶음의 줄과 끝난 줄의 표시 */
function runOf(check) {
  const rows = checkRows(check);
  const order = TODAY_GROUPS.flatMap(g => g.rows);
  rows.sort((a, b) => order.indexOf(a.r.key) - order.indexOf(b.r.key));
  const started = check?.run?.officeStarted === true;
  const past = ({ r, from }) => passed(r) && (from === 'checkup' || started);
  const step = rows.filter(past).length, total = rows.length;
  let nowSeen = false;
  const steps = rows.map(x => {
    const state = past(x) ? 'on' : !nowSeen ? (nowSeen = true, 'now') : '';
    return { key: x.r.key, name: TODAY_ROW_NAME[x.r.key] || flat(x.r.title), state };
  });
  return { step, total, percent: total ? Math.round((step / total) * 100) : 0, steps };
}
const fill = (text, v) => text.replace(/\{(\w+)\}/g, (_, k) => str(v[k]));

/* ── 목록 장면 ──
   check: { checkup, office, run, fixes, memory, officeTrust, unread, state }   queue: { queue, later, state }   ops: { data, money, state }(money는 매출 장부의 오늘 요약)
   collect: { snap, state }   setup: { canon, form, mailOff, opsNoFolder, firstrunDue, firstrunOpen, state }
   bots: { snap, values }(정해진 때에 스스로 한 일의 판과 켜기 칸에 고른 값. 다섯 원천에 넣지 않으므로 읽지 못해도 「읽지 못한 곳」으로 세지 않는다)
   ledger: 목록 장부. sched: { ask, askSay, line, lineKind, ranOnce, first, next }(조정기가 매일 점검 모듈의 scheduleLine, askWords, nextSlotWords로 채운다)
   ui: { sel, week, open, narrow, menu, ask, toast: { text, undo }, busy: { '<임자>#<동작>': true }, notes: { '<임자>': { text, fail, copied } }, copied: { '<임자>': 때 }, wrote: { '<임자>': { id: '<동작 id>', text: textKey } }, next: { '<임자>': { id: '<동작 id>', fp, run } }, storeNote }
   임자는 줄 열쇠이고, 문의 묶음 안에서는 문의 열쇠다.
   std는 솔리오 표준의 판({ snap, ask, state }, fromStandard)이다. 점검 원천의 줄로 선다.
   state는 원천마다 ready, loading, failed, partial(일부만 읽음: 읽은 줄은 서고 읽지 못한 곳으로 센다), none(이 계정이 쓰지 않는 원천, 읽은 것으로 친다)
   돌려주는 것은 오늘 장면(scene)과 resolve(단추 열쇠 → 그 단추의 출처와 원래 동작)다. 장면에는 run이 없고, resolve만 run이 든 원래 동작을 준다.
   지금 장면에 없는 열쇠는 null이다(3-2, 3-5) */
const VERDICT = Object.freeze({ ok: '괜찮음', unsure: '확인하지 못함', notyet: '점검 전', listed: '오늘 목록에 있습니다', later: '미뤄 두었습니다', seen: '확인했습니다' });
const ACCOUNTS = 'queue:accounts';
/* 묶음에서 펼칠 것. 방금 찾아온 것(sel)이 앞서 펼쳐 둔 것(ask)보다 먼저다 */
const openAsk = (asks, u) => asks.find(a => a.key === u.sel) || asks.find(a => a.key === u.ask) || asks[0];
const BAND_K = Object.freeze({ setup: '처음 할 일', now: '직접 하실 일', week: '이번 주 안에' });
export const busyKey = (owner, actId) => `${owner}#${actId}`;
/* 복사하는 글의 지문. 견적 글은 날이 바뀌어도 같은 글이라 오늘(today)은 보지 않는다 */
export const textKey = a => JSON.stringify(a?.run ?? null, (k, v) => (k === 'today' ? undefined : v));
const ASK_SAY = '매일 점검을 밤 11시로 옮길까요? 아침에 열면 목록이 정리돼 있습니다.';
const HALTED_SAY = '점검이 중간에 멈췄습니다. 다시 점검하면 남은 것을 확인합니다.';
/* 켜기 전에 보이는 동의 글. 수집기가 준 모양(collectConsent: again, head, listTitle, list, market, confirm, cancel)을 자세히의 글 하나와 줄 목록으로 옮긴다 */
function consentOf(c, label) {
  if (!isObj(c)) return null;
  const list = (Array.isArray(c.list) ? c.list : []).map(flat).filter(Boolean);
  return { text: [flat(c.again), flat(c.head)].filter(Boolean).join(' '), points: [list.length ? `${flat(c.listTitle) || '보내는 내용'}: ${list.join(', ')}` : '', flat(c.market)].filter(Boolean),
    confirm: flat(c.confirm) || label, cancel: flat(c.cancel) || '닫기' };
}

export function buildTodayModel({ check = null, queue = null, ops = null, collect = null, setup = null, bots = null, calls = null, std = null, plan = null, reply = null, ledger = null, sched = null, ui = null, now = Date.now(), note = '' } = {}) {
  const u = isObj(ui) ? ui : {};
  const src = { check, queue, ops, collect, setup };
  const running = isObj(check?.run) && (check.run.stage === 'checkup' || check.run.stage === 'office');
  // 로그인이 끊기는 따위로 끝까지 돌지 못한 회차. 새로 돌 때까지 다 끝났다고 하지 않고 아래 줄이 멈췄다고 말한다
  const halted = isObj(check?.run) && check.run.stage === 'aborted';
  const states = Object.fromEntries(TODAY_SOURCES.map(s => [s, src[s]?.state || 'ready']));
  // 표준의 기능은 한 판으로 온다. 한 번도 읽지 못했으면 점검을 읽지 못한 것이다
  const lost = TODAY_SOURCES.filter(s => states[s] === 'failed' || states[s] === 'partial' || (s === 'check' && std?.state === 'failed'));
  const failed = lost.length;
  const loading = TODAY_SOURCES.some(s => states[s] === 'loading') || std?.state === 'loading';
  const ok = s => states[s] !== 'failed';

  // 모은 자료 줄을 먼저 짓는다. 솔리오 자리의 공고 조건은 그 줄이 실제로 섰거나 넘겼을 때만 점검 줄에서 뺀다(카본 화면 검수 E1)
  const k = ok('collect') ? fromCollect(collect?.snap, now) : [];
  // 오늘은 넘긴 것(off). 내일 남아 있으면 다시 서고, 다 끝낸 화면이 그 수를 말한다
  const off = new Set(), hides = (id, fp) => { const yes = ledgerHides(ledger, id, fp, now); if (yes && ledger.rows[id].how === 'today') off.add(id); return yes; };
  const kLive = k.filter(i => !hides(i.id, i.fp)).length;
  const c = ok('check') ? fromCheck({ ...(check || {}), running, queue, collectRows: { live: kLive, skipped: k.length - kLive, state: states.collect } }) : { items: [], setups: [], rows: [] };
  const q = ok('queue') ? fromQueue(queue, now) : [];
  const o = ok('ops') && isObj(ops?.data) ? fromOps(ops.data, now, reply) : { items: [], asks: [] };
  const m = fromMoney(ok('ops') ? ops?.money : null, { cards: ops?.data?.cards, shop: shopName(setup?.canon), items: o.items });
  // 처음 할 일 원천(정본, 업무 폴더, 처음 안내)을 읽지 못하면 그 줄은 빠지고, 점검 줄이 넘긴 설정은 점검 원천의 것이라 남는다
  const planHeld = setup?.planHeld === true || [...(Array.isArray(queue?.queue) ? queue.queue : []), ...(Array.isArray(queue?.later) ? queue.later : [])].some(x => x?.key === FIRSTRUN_PLAN_KEY || x?.key === FIRSTRUN_ASK_KEY);
  const s = fromSetup({ ...(ok('setup') ? setup || {} : {}), setups: c.setups, fixes: check?.fixes || null, planHeld });

  const z = fromStandard(std, now);
  const all = [...c.items, ...z.items, ...q, ...m.items, ...m.rows, ...k, ...fromBots(bots, now), ...fromCalls(calls), ...(Array.isArray(plan) ? plan : []), ...s];
  // 문의 묶음(3-3): 일감의 답장 초안과 견적 비서 문의를 한 줄로. 같은 원천 안에서는 열쇠로 겹침을 지운다
  const replyAsks = [...all.filter(i => i.group === 'reply').map(i => ({ id: i.id, key: i.id, who: i.ask?.who || i.title, when: '', said: i.ask?.said || i.line, lead: i.ask?.lead || '', draft: i.detail.draft?.text || '', note: i.detail.note, fp: i.fp, acts: i.detail.acts })), ...o.asks]
    .filter((a, i, arr) => arr.findIndex(b => b.id === a.id) === i)
    .filter(a => !hides(a.id, a.fp)).sort(replyOrder).map(a => ({ ...a, acts: canPass(a.acts) }));
  const checked = [], put = i => { const it = validateItem(i).length ? degradeItem(i) : i; checked.push(it.band === 'week' ? it : { ...it, detail: it.detail.kind === 'reply' ? { ...it.detail, asks: it.detail.asks.map(a => ({ ...a, acts: canPass(a.acts) })) } : { ...it.detail, acts: it.stay === true ? it.detail.acts : canPass(it.detail.acts) } }); };
  for (const it of trimDues(agendaCut(all.filter(i => i.group !== 'reply').filter(i => !hides(i.id, i.fp))), Number(ops?.money?.dueMore) || 0)) put(it);
  // 묶음 안에 든 줄 → 그 묶음. 알림함이나 다른 방이 그 줄의 열쇠로 찾아와도 묶음에서 그것을 펼친다
  const inside = new Map(replyAsks.map(a => [a.id, 'queue:replies']));
  for (const p of o.packs || []) {
    const jobs = p.jobs.filter(j => !hides(j.key, j.fp));
    if (!jobs.length) continue;
    for (const j of jobs) inside.set(j.key, p.row.id);
    put(packItem(p, jobs, u));
  }
  if (replyAsks.length) {
    const cur = openAsk(replyAsks, u), how = { send: '답장을 보내면', tell: '갔는지 알려 주시면' }[cur.way] || '초안을 보낸 뒤 끝냈다고 표시하면';
    checked.push({ id: 'queue:replies', src: 'queue', band: 'now', rank: 100, title: `문의 ${replyAsks.length}건에 답하기`, line: replyAsks.map(a => a.who).slice(0, 2).join(', '),
      meta: '', fp: fpOf(...replyAsks.map(a => a.fp)), group: null, row: null, bot: 'guest',
      detail: { kind: 'reply', head: `문의 ${replyAsks.length}건에 답하기`, lead: `${how} ${replyAsks.length > 1 ? '다음 문의가 펼쳐집니다.' : '목록에서 빠집니다.'}`, cur: cur.key, asks: replyAsks, more: '다음 문의', unit: '건' } });
  }
  // AI 계정 묶음(2026-12-22 정리): 다시 로그인할 계정, 연결을 볼 계정, 곧 바닥나는 계정, 쓸 곳이 빈 단계는 모두 계정 관리 한 곳에서 끝난다. 줄 넷이 가게 일을 밀어내지 않게 둘부터 한 줄로 묶는다
  const accounts = checked.filter(i => i.acct === true && i.band === 'now').sort((x, y) => x.rank - y.rank);
  if (accounts.length > 1) {
    for (const i of accounts) { inside.set(i.id, ACCOUNTS); checked.splice(checked.indexOf(i), 1); }
    const asks = accounts.map(i => ({ id: i.id, key: i.id, who: i.title, when: i.meta, said: '', lead: i.detail.lead, table: i.detail.table, facts: i.detail.facts, draft: '', note: i.detail.note, fail: i.detail.fail === true, fp: i.fp, acts: i.detail.acts }));
    const cur = openAsk(asks, u), title = `AI 계정에서 ${asks.length}가지 확인하기`;
    checked.push({ id: ACCOUNTS, src: 'queue', band: 'now', rank: accounts[0].rank, title, line: `${asks[0].who} 외 ${asks.length - 1}가지`, meta: '', fp: fpOf(...asks.map(a => a.fp)), group: null, row: null, bot: 'guard',
      checkOnly: accounts.every(i => i.src === 'check'),
      detail: { kind: 'reply', head: title, lead: '급한 것부터 하나씩 펼쳐 둡니다.', cur: cur.key, asks, more: '함께 확인할 것', unit: '가지' } });
  }
  // 고른 줄이 묶음에 들었거나, 하나만 남아 묶음이 풀렸으면 그 일을 그대로 따라간다
  const here = id => checked.some(i => i.id === id);
  const moved = typeof u.sel !== 'string' || here(u.sel) ? null : inside.has(u.sel) ? { sel: inside.get(u.sel), ask: u.sel } : u.sel === ACCOUNTS && accounts.length === 1 ? { sel: accounts[0].id, ask: null } : null;
  const byBand = b => checked.filter(i => i.band === b).sort((x, y) => x.rank - y.rank || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const bands = { setup: byBand('setup'), now: byBand('now'), week: byBand('week') };
  const n = bands.setup.length + bands.now.length, w = bands.week.length;
  const weekOpen = u.week === true && w > 0;
  const visible = [...bands.setup, ...bands.now, ...(weekOpen ? bands.week : [])];
  const items = new Map(checked.map(i => [i.id, i]));

  // 괜찮은 것 판(3-1): off가 아닌 모든 줄과 판정. 넘긴 처음 설정은 그 줄의 판정대로 선다. 아직 시작하지 않은 것(unset)은 제 낱말로 서고 세지 않는다.
  // 오늘은 넘긴 경고 줄과, 조건이 사람이 미뤄 둔 일감(미룸)에만 있는 경고 줄은 「미뤄 두었습니다」, 봤다고 넘긴 소식뿐이면 「확인했습니다」로 선다(판정은 listed, 셈에는 들지 않는다)
  const listedRows = new Set(checked.filter(i => i.row).map(i => i.row));
  const queueListed = checked.some(i => i.src === 'queue' && i.band === 'now' && i.checkOnly !== true && !i.id.startsWith('queue:agenda-'));
  // 미룸에 있거나, 문의와 할 일을 오늘은 모두 넘겼다
  const queueLater = (Array.isArray(queue?.later) && queue.later.some(x => isObj(x) && typeof x.key === 'string')) || [...q, ...o.asks].some(i => off.has(i.id) && !i.id.startsWith('queue:agenda-'));
  // 끝까지 돈 점검이 아직 없는 첫날에는 못 읽은 것이 아니라 아직 점검하지 않은 것이다. 고장처럼 읽히지 않게 「점검 전」이라고 말한다.
  // 솔리오 표준의 기능(bot이 있는 줄)은 매일 점검을 기다리지 않고 스스로 본다. 첫날에도 못 본 것은 못 본 것이다
  const notYet = sched?.ranOnce === false && !halted, early = r => r.state === 'unsure' && notYet && !r.bot;
  const checkFine = c.rows.map(r => {
    const held = off.has(`check:${r.key}`) ? 'later' : r.kind === 'covered' && (r.held === 'later' || r.held === 'seen') ? r.held : r.kind === 'todo' && !queueListed && queueLater ? 'later' : '';
    const rest = r.unset === true ? 'unset' : 'unsure';
    const state = held ? 'listed' : r.kind === 'ok' ? 'ok' : r.kind === 'unsure' ? rest : r.kind === 'todo' ? (queueListed ? 'listed' : 'unsure')
      : r.kind === 'item' || r.kind === 'covered' || r.held === 'list' || listedRows.has(r.key) ? 'listed' : rest;
    return { key: r.key, name: r.name, state, say: held ? VERDICT[held] : state === 'ok' ? r.word || VERDICT.ok : state === 'unset' ? r.word : state === 'unsure' && notYet ? VERDICT.notyet : VERDICT[state], open: r.open };
  });
  const fineRows = [...checkFine, ...z.fine.map(r => ({ ...r, say: r.say || VERDICT[r.state] }))];
  const okN = fineRows.filter(r => r.state === 'ok').length, unsureN = fineRows.filter(r => r.state === 'unsure').length;
  const fineOn = fineRows.length > 0;
  const earlyN = fineRows.filter(early).length;
  const vals = { w, ok: okN, unsure: [['확인하지 못한 것', unsureN - earlyN], ['점검 전', earlyN]].map(([say, c]) => (c ? `, ${say} ${c}가지` : '')).join(''), cta: '' };
  const fineLabel = fineOn ? fill(LIST_FIXED.find(f => f.id === 'fine').text, vals) : '';
  // 묶음 표에 아직 적지 않은 표준의 기능은 맡은 봇의 묶음 끝에 선다. 새 기능이 말없이 빠지지 않는다
  const known = new Set(TODAY_GROUPS.flatMap(g => g.rows)), groupOf = r => ({ guard: 'pc', grant: 'biz' }[r.bot] || 'work');
  const fineGroups = TODAY_GROUPS.map(g => ({ key: g.key, name: g.name, rows: [...g.rows.map(key => fineRows.find(r => r.key === key)).filter(Boolean), ...z.fine.length ? fineRows.filter(r => !known.has(r.key) && r.bot && groupOf(r) === g.key) : []] })).filter(g => g.rows.length);

  // 고른 줄(3-1): 보이는 줄이 아니면 보이는 첫 줄, 없으면 괜찮은 것. 도는 동안 고를 줄이 없으면 오른쪽에 도는 차례가 선다
  let sel = moved ? moved.sel : typeof u.sel === 'string' ? u.sel : null;
  if (sel !== 'fine' && !visible.some(i => i.id === sel)) sel = visible[0]?.id || (!running && fineOn ? 'fine' : null);
  else if (sel === 'fine' && !fineOn) sel = visible[0]?.id || null;
  const narrow = u.narrow === true;
  const open = narrow && u.open === true && !!sel;
  const showList = !open;
  const showDetail = !!sel && (!narrow || open);

  const head = listHead({ running, loading, failed, halted, n, setupOnly: n > 0 && bands.now.length === 0, fresh: setup?.firstrunDue === true || sched?.ranOnce === false,
    w, ranOnce: sched?.ranOnce !== false, first: sched?.first || null, next: sched?.next || null });
  const busy = isObj(u.busy) ? u.busy : {}, notes = isObj(u.notes) ? u.notes : {}, copied = isObj(u.copied) ? u.copied : {}, wrote = isObj(u.wrote) ? u.wrote : {}, nexts = isObj(u.next) ? u.next : {};
  const busyOf = id => Object.keys(busy).some(b => busy[b] === true && b.startsWith(id + '#'));
  let no = 0;
  // 하는 중은 조정기가 쥔 것(busy)과 원천이 동작에 달아 준 것(점검 줄의 다시 읽기, 내 가게 정보 저장) 둘이다
  // 봇의 일이 아닌 줄(처음 할 일, AI 직원의 일)은 솔리오 얼굴로 선다. 얼굴과 번호가 섞이지 않게 한다
  const row = i => ({ id: i.id, no: ++no, friend: friendOf(i.bot) || SOLIO_FACE, title: i.title, line: i.line, meta: busyOf(ownerOf(i)) || i.detail.acts?.some(a => a.busy === true) || (i.detail.kind === 'reply' && i.detail.asks.some(a => busyOf(a.key) || a.acts.some(x => x.busy === true))) ? '하는 중' : i.meta });
  const shown = { setup: bands.setup.map(row), now: bands.now.map(row), week: weekOpen ? bands.week.map(row) : [] };

  // 자세히. 동작은 장면에 run 없이 싣고, 원래 동작은 단추 열쇠 표(found)로만 쥔다
  let detail = null;
  const inner = [];
  // 복사한 뒤에 그 글이 달라졌다. 복사했다는 표시와 말은 앞 글의 것이라 거두고, 새 글을 다시 복사하시게 한다
  const rewrote = (acts, owner) => isObj(wrote[owner]) && acts.some(a => a.id === wrote[owner].id && textKey(a) !== wrote[owner].text);
  const noteAt = (acts, owner) => { const n = notes[owner]; return isObj(n) && !(n.copied === true && rewrote(acts, owner)) ? n : null; };
  // 방금 누르신 일의 답(복사했습니다)인지. 카드는 이 말이 단추에 가리면 보이는 데까지 데려온다(solio-today-deck-view.mjs)
  const answered = n => isObj(n) && n.fail !== true;
  // fp: 그 임자의 지문. 조정기가 끝냄과 넘기기를 장부에 적을 때 resolve가 함께 준다(3-4)
  const putActs = (acts, owner, fp) => {
    const consentOn = acts.some(a => isObj(a.consent));
    // 초안을 복사했거나 메일에 넣었으면 다음에 누를 것은 끝냄(보냈어요)이다. 단추 자리는 그대로 두고 노란색만 옮긴다(시안 그대로)
    const at = Number.isFinite(copied[owner]) && !rewrote(acts, owner) ? copied[owner] : null;
    const sentNext = at != null && now - at >= COPY_GUARD_MS ? acts.find(a => a.ends === true && a.kind === 'mark') || acts.find(a => a.ends === true && a.kind === 'do') || null : null;
    // 한 일을 마친 줄은 다음 단추로 노란색을 옮긴다(부가세 파일을 만든 뒤의 글 복사). 복사한 뒤의 보냈어요가 먼저다
    const nx = isObj(nexts[owner]) ? nexts[owner] : null;
    const goNext = !sentNext && nx && nx.fp === JSON.stringify(fp ?? null) ? acts.find(a => a.id === nx.id && JSON.stringify(a.run ?? null) === nx.run) || null : null;
    for (const a of acts) {
      const b = a.busy === true || busy[busyKey(owner, a.id)] === true;
      const off = b || a.disabled === true || (a.kind === 'mark' && at != null && now - at >= 0 && now - at < COPY_GUARD_MS);
      const cs = consentOf(a.consent, a.label);
      // 복사한 바로 뒤에는 방금 보낸 것이다. 가게 업무 방처럼 「이미」를 뗀다(solio-work-model.mjs)
      inner.push({ id: `${owner}:${a.id}`, label: a === sentNext ? a.label.replace(/^이미 /, '') : a.label, kind: a.kind, go: !consentOn && (sentNext ? a === sentNext : goNext ? a === goNext : a.go === true), off, busy: b, consent: cs, ...(a.block === true ? { block: true, on: a.on === true } : {}), ...(a.aside === true ? { aside: true } : {}), owner, fp, src: a });
    }
  };
  if (showDetail && sel === 'fine') {
    detail = { id: 'fine', kind: 'fine', k: flat(sched?.line), kn: '', head: fineLabel, lead: '달라지면 오늘 목록에 한 줄로 올라옵니다.',
      // 묶음 옆의 수도 제목처럼 괜찮음만 센다. 하나도 없으면 비운다(더하면 제목의 N이 된다)
      groups: fineGroups.map(g => ({ key: g.key, name: g.name, n: (k => (k ? `${k}가지` : ''))(g.rows.filter(r => r.state === 'ok').length), rows: g.rows.map(r => ({ key: r.key, name: r.name, state: r.state, say: r.say, ...(r.more ? { more: r.more } : {}), open: !!r.open })) })) };
  } else if (showDetail && items.has(sel)) {
    const it = items.get(sel);
    const pos = visible.findIndex(i => i.id === it.id), inBand = bands[it.band].findIndex(i => i.id === it.id);
    const nt = noteAt(it.detail.acts || [], ownerOf(it));
    detail = { id: it.id, kind: it.detail.kind, k: BAND_K[it.band], kn: !open && it.band !== 'week' && inBand >= 0 ? `${inBand + 1} / ${bands[it.band].length}` : '',
      pos: pos >= 0 ? pos + 1 : 0, of: visible.length, head: it.detail.head, lead: it.detail.lead || '', table: it.detail.table || [],
      draft: it.detail.draft?.text ? { text: it.detail.draft.text, label: it.detail.draft.label || '초안' } : null,
      facts: Array.isArray(it.detail.facts) ? it.detail.facts : [], show: it.detail.kind === 'card' && it.detail.preview ? it.detail.preview : null,
      note: isObj(nt) ? flat(nt.text) : it.detail.note || '', fail: isObj(nt) ? nt.fail === true : it.detail.fail === true, ...(answered(nt) ? { told: true } : {}),
      fields: it.detail.fields || null, preview: it.detail.kind === 'form' ? it.detail.preview || null : null, acts: [], asks: null, cur: null, ...(it.detail.kind === 'work' ? { blocks: it.detail.blocks } : {}) };
    if (it.detail.kind === 'reply') {
      const cur = it.detail.asks.find(a => a.key === it.detail.cur) || it.detail.asks[0];
      const cn = noteAt(cur.acts, cur.key);
      detail.cur = cur.key;
      detail.asks = it.detail.asks.map(a => ({ key: a.key, who: a.who, title: a.title || '', said: a.said, draft: a.draft, when: a.when, lead: a.lead || '', table: a.table || [], facts: a.facts || [] }));
      detail.draft = cur.draft ? { text: cur.draft, label: cur.label || '답장 초안' } : null;
      // 고쳐 적는 답장(solio-today-reply.mjs). 보내거나 새로 쓰는 동안에는 글 칸을 잠근다
      if (cur.write) detail.write = { ...cur.write, lock: cur.write.lock || cur.acts.some(a => a.kind === 'do' && busy[busyKey(cur.key, a.id)] === true) };
      detail.more = it.detail.more;
      detail.unit = it.detail.unit;
      // 누르기 전에는 나가는 것 한 줄(받는 사람과 첨부), 누른 뒤에는 그 결과다
      detail.note = isObj(cn) ? flat(cn.text) : cur.note || '';
      detail.fail = isObj(cn) ? cn.fail === true : cur.fail === true;
      if (answered(cn)) detail.told = true; else delete detail.told;
      putActs(cur.acts, cur.key, cur.fp);
    } else putActs(it.detail.acts, ownerOf(it), it.fp);
    detail.acts = inner.map(({ owner, fp: _fp, src: _src, ...rest }) => rest);
  }

  // 상태줄
  const cta = ctaOf(check);
  vals.cta = cta.label;
  const lineKind = str(sched?.lineKind);
  const askShown = sched?.ask === true && !running && !halted && lineKind !== 'unread' && lineKind !== 'stop';
  const runInfo = running ? { head: '지금 점검 중', ...runOf(check) } : null;
  const toast = isObj(u.toast) && flat(u.toast.text) ? { text: flat(u.toast.text), undo: u.toast.undo === true } : null;
  const menuItem = typeof u.menu === 'string' && showList && visible.some(i => i.id === u.menu) ? items.get(u.menu) : null;
  const menuActs = (!menuItem ? [] : menuItem.detail.kind === 'reply' ? (menuItem.detail.asks.find(a => a.key === menuItem.detail.cur) || menuItem.detail.asks[0]).acts : menuItem.detail.acts || []).filter(a => a.block !== true);
  const menuCur = menuItem?.detail.kind === 'reply' ? menuItem.detail.asks.find(a => a.key === menuItem.detail.cur) || menuItem.detail.asks[0] : null;
  const menuOwner = !menuItem ? '' : menuCur ? menuCur.key : ownerOf(menuItem), menuFp = !menuItem ? '' : menuCur ? menuCur.fp : menuItem.fp;
  const menuAct = { 'menu-open': null, 'menu-orig': menuItem && menuItem.detail.kind !== 'reply' ? menuActs.find(a => a.kind === 'open') || null : null,
    'menu-copy': menuActs.find(a => a.kind === 'copy') || null, 'menu-skip': menuItem && menuItem.detail.kind !== 'reply' ? menuActs.find(a => a.kind === 'skip') || null : null };
  const mcond = { any: !!menuItem, open: !!menuAct['menu-orig'], draft: !!menuAct['menu-copy'], skip: !!menuAct['menu-skip'] };

  // 단추 목록(6-2 3번): 다섯 출처. 출처마다 열쇠 하나에 할 일 하나를 적어 둔다
  const controls = [], found = new Map();
  const add = (slot, id, label, more, to) => { controls.push({ id, label, slot, go: false, off: false, ...more }); found.set(id, { slot, ...to }); };
  if (showList) for (const i of visible) add('row', 'row:' + i.id, i.title, {}, { item: i.id });
  if (detail && detail.kind !== 'fine') {
    for (const a of inner) {
      const to = { item: detail.id, owner: a.owner, fp: a.fp, act: a.src };
      if (a.consent) { add('act', 'ok:' + a.id, a.consent.confirm, { go: true, off: a.off }, { ...to, step: 'confirm' }); add('act', 'no:' + a.id, a.consent.cancel, {}, { ...to, step: 'cancel' }); }
      else add('act', 'act:' + a.id, a.label, { go: a.go, off: a.off }, { ...to, step: 'press' });
    }
    if (detail.kind === 'reply') for (const a of detail.asks) if (a.key !== detail.cur) add('act', 'ask:' + a.key, a.who, {}, { item: detail.id, pick: a.key });
  }
  if (detail?.kind === 'fine') for (const g of fineGroups) for (const r of g.rows) if (r.open) add('open', 'open:' + r.key, '열기', {}, { row: r.key, open: r.open });
  const cond = {
    week: showList && w > 0, fine: showList && fineOn, failed: !open && !running && failed > 0, time: !open && !running && !askShown && isObj(sched),
    ask: !open && askShown, sweep: !open && !running, undo: !!toast?.undo, sheet: open,
  };
  // 괜찮은 것은 목록의 맨 끝에 선다. 앞은 마지막 줄이고 다음은 없다
  const edge = detail?.kind === 'fine' ? { prev: !visible.length, next: true } : { prev: !detail || detail.pos <= 1, next: !detail || detail.pos >= detail.of };
  for (const f of LIST_FIXED) if (cond[f.when]) add('fixed', f.id, fill(f.text, vals), f.id === 'sweep' ? { off: cta.off } : f.id in edge ? { off: edge[f.id] } : {}, { fixed: f.id });
  const menu = menuItem ? { id: menuItem.id, items: LIST_MENU.filter(m => mcond[m.when]).map(m => m.id) } : null;
  if (menuItem) for (const m of LIST_MENU) if (mcond[m.when]) add('menu', m.id, m.text, {}, { menu: m.id, item: menuItem.id, owner: menuOwner, fp: menuFp, act: menuAct[m.id] });
  // 노랑은 화면 전체에 하나: 자세히의 노란 단추, 없으면 점검 단추(3-1)
  // 고르기가 여럿인 줄은 그 고르기가 지금 할 일이라, 점검 단추를 노랗게 켜지 않는다
  const goDetail = controls.some(x => x.slot === 'act' && x.go) || detail?.blocks?.some(b => b.t === 'picks') === true;
  for (const x of controls) if (x.slot === 'fixed') x.go = x.id === 'sweep' && !goDetail && !x.off;

  // 사무실의 수(사무실 4-2): 봇마다 오늘 목록에 올린 줄(m)과 괜찮다고 본 점검 줄(k), 읽지 못한 점검 줄(miss), 원천이 실패를 알린 줄(failed), 오늘은 넘기신 줄(held).
  // 두 봇에 드는 줄은 봇마다 센다. 다음 때를 알리는 줄과 실패를 알리는 줄은 올린 일이 아니다. 첫날 아직 점검하지 않은 줄은 읽지 못한 것이 아니다
  const per = Object.fromEntries(BOT_ORDER.map(b => [b, { m: 0, k: 0, miss: 0, failed: 0, held: 0, ids: [] }]));
  const botsOf = i => (Array.isArray(i.bots) && i.bots.length ? i.bots : [i.bot]).filter(b => typeof b === 'string' && Object.hasOwn(per, b));
  let fineN = 0;
  for (const i of all) if (off.has(i.id)) for (const b of botsOf(i)) per[b].held++;
  for (const i of [...bands.setup, ...bands.now, ...bands.week]) {
    const bs = botsOf(i);
    if (!bs.length || i.later === true) continue;
    if (i.failed === true) { for (const b of bs) per[b].failed++; continue; }
    for (const b of bs) { per[b].m++; per[b].ids.push({ id: i.id, title: i.title }); }
  }
  for (const r of fineRows) {
    const b = r.bot ?? checkBot(r.key);
    if (!b || !per[b]) continue;
    if (r.state === 'ok') { per[b].k++; fineN++; } else if (r.state === 'unsure' && !early(r)) per[b].miss++;
  }
  const nowStep = runInfo ? runInfo.steps.find(x => x.state === 'now') || null : null;
  // now와 week는 오늘 화면의 머리가 말하는 수 그대로다. 사무실도 이 수를 말한다(두 화면이 다른 수를 말하지 않게)
  const tally = { bots: per, total: { now: n, week: w, fine: fineN }, off: off.size, failedSrc: lost,
    run: nowStep ? { bot: checkBot(nowStep.key) ?? null, key: nowStep.key, label: nowStep.name } : null };

  const scene = {
    visible: true, phase: running ? 'running' : 'idle', date: dateWords(now), head, note: flat(note),
    bands: { setup: { name: BAND_K.setup, n: bands.setup.length, rows: shown.setup }, now: { n: bands.now.length, rows: shown.now }, week: { n: w, open: weekOpen, ids: bands.week.map(i => i.id), rows: shown.week } },
    fine: { on: fineOn, ok: okN, unsure: unsureN, label: fineLabel },
    sel, detail, run: runInfo,
    foot: { line: running || askShown ? '' : halted && lineKind !== 'stop' ? HALTED_SAY : flat(sched?.line), failed, failLine: failed > 0 && !running ? `${placeWords(failed)}을 읽지 못했습니다.` : '', ask: askShown,
      askLine: askShown ? flat(sched?.askSay) || ASK_SAY : '', store: flat(u.storeNote),
      progress: runInfo ? { n: runInfo.step, of: runInfo.total, percent: runInfo.percent, label: `점검 중 ${Math.min(runInfo.total, runInfo.step + 1)} / ${runInfo.total}` } : null },
    toast, menu, open, narrow, count: n, controls,
  };
  // 한 장씩 보기는 줄이 없어졌을 때 그 점검이 괜찮다고 했는지(fine)로 정말 끝낸 것인지 안다
  // 첫인사는 문의가 몇 건이고 그 가운데 답장과 견적을 써 둔 것이 몇인지 mail로 읽는다
  return { scene, mail: replyTally(replyAsks, now), resolve: id => (typeof id === 'string' && found.has(id) ? found.get(id) : null), tally, moved, inside,
    rowOf: new Map(visible.map(i => [i.id, i.row || ''])), fine: new Set([...fineRows.filter(r => r.state === 'ok').map(r => r.key), ...z.well]) };
}
export const buildTodayList = args => buildTodayModel(args).scene;

/* 끝낸 줄 다음에 고를 줄(3-4): 그 장면의 보이는 차례에서 바로 뒤, 마지막이면 바로 앞 */
export function nextAfter(scene, id) {
  const b = scene?.bands || {};
  const ids = [...(b.setup?.rows || []), ...(b.now?.rows || []), ...(b.week?.rows || [])].map(r => r.id);
  const i = ids.indexOf(id);
  return i < 0 ? null : ids[i + 1] || ids[i - 1] || null;
}
