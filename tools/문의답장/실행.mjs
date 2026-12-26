// 문의 답장의 두 회차(2026-12-12).
//   초안회차: 답할 묶음마다 맥락을 찾아 초안을 쓰고 운영 승인함 카드로 올린다. 메일은 보내지 않는다.
//   결정회차: 승인함에서 「보내지 않기」한 카드는 정리하고, 승인 결정이 남은 카드(견적 답장, 메일 중계가 꺼져 있던 답장)만 문의 접수의 직접 메일 보내기로 보낸다. 보통 답장의 「이대로 보내기」는 회사 서버가 바로 보내 결정이 남지 않는다(12-26).
//            카드마다 보내기 직전에 문의를 새로 읽어 이미 답장했거나, 같은 분의 새 문의가 더 들어왔거나, 글이나 분류가 바뀌었거나,
//            원장 초안이 카드와 다르거나, 운영 승인함에서 승인한 카드가 아니면 보내지 않는다.
//            함께 답한 다른 행은 「답장함」으로 옮긴다(닫지 않는다. 닫으면 사전예약 집계에서 빠진다).
// 수명 표(12-13 4회차 설계, Fable 검토): 원장 카드와 승인 버스 항목의 상태는 핵심.mjs 수명판정 한 곳에서 맞춘다. 앞일맞추기, 초안 회차의
//   대기 건너뜀(묶음판단), 결정 회차의 머리 검사가 모두 그 표만 본다.
// 두 통 막기(12-12 GPT GA1 · GA2 · GA5, 카본 A3, 12-13 가): 보내기를 시작한 카드는 sending으로 적고 보낸 행(sendRowId)을 고정한다.
//   결과를 모르는 시도(끊김, 5xx, 확인 못 한 응답, 보내다 끊긴 회차)가 한 번이라도 있으면 maybeSent로 적고, 그 뒤로는 같은 행에 같은
//   제목과 본문으로만 다시 보낸다(서버 중계 열쇠가 같아 두 번 나가지 않는다). 그렇게 할 수 없으면 uncertain(나갔는지 모름)으로 둔다.
//   uncertain은 닫지 않는 상시 상태다. 그 카드의 행이 지금 답할 행과 겹치는 동안 그 분께 새 초안과 다른 카드의 보내기를 막고(막힌카드),
//   사람이 그 문의를 답변 완료나 종결로 옮기면 풀리며, 그 행이 다시 답할 문의가 되면 다시 막힌다. uncertain을 끝내는 길은 나간 흔적(→ sent)과
//   사람의 풀기(cli.mjs 풀기, → failed) 둘뿐이다.
import { 답장언어문제, 종류, 승인글, 거절글, 답할상태, 묶기, 묶음서명, 묶음열쇠, 기다린날, 기다린시간, 대표행, 맥락만들기, 카드지문, 카드머리, 카드준비, 손님이름들, 행지문, 행글지문, 답할행인가, 필수글, 승인함보임, 거절서명, 수명판정, 버스산것, 가림, 시각읽기, 감시id, 손님글다듬기 } from './핵심.mjs';
import { 원장읽기, 원장쓰기, 운영원장인가 } from './원장.mjs';
import { quoteBodyEnd, shownMailHash, quoteData, quoteHash, quoteBinding, quoteFingerprint, checkBaseReply, sentByHand } from '../../docs/마케팅/온라인마케팅지도/engagement/company/inquiry-quote.mjs';
import { 본문끝, 견적상품 } from './핵심.mjs';
import { 견적대상, 견적안내, 견적준비, 견적붙이기, 견적보관, 권리경고 } from './견적.mjs';
import { 세가지안내, 세가지검사, 세가지한도ms } from './세가지.mjs';
import { 말검사필요 } from './초안.mjs';
import { 정한것대조 } from './정한것대조.mjs';
import crypto from 'node:crypto';

const 분 = 60_000;
const 실패쉼ms = 2 * 60 * 분;
// 모델이 답하지 못한 실패(시간 넘김, 서비스 막힘)는 글 탓이 아니니 두 번까지는 바로 다음 회차에 다시 쓴다. PC가 붐벼 6분 한도에 한 번 걸리면 손님 답장이 두 시간 밀렸다(12-26)
const 바로다시 = 2;
// 이만큼 남은 회차에서 시작하고도 시간이 모자랐으면 회차가 짧아서가 아니라 모델이 늦은 것이다. 실패로 세지 않으면 같은 묶음을 끝없이 다시 쓴다
const 온전한회차ms = 20 * 분;
// 한국어와 영어가 아닌 답장을 모델이 한 번에 쓰는 한도. 몽골어 이름 선물 견적은 348~438초가 걸려 6분 한도에 자주 끊겼다(12-25, 12-26 실측)
const 다른말한도ms = 12 * 분;
// 새 묶음의 초안을 시작하려면 회차 마감까지 이만큼은 남아야 한다. 모델 한 번 한 번은 초안.mjs가 마감 안으로 줄이고,
// 모자라면 시간부족으로 멈춰 원장에 쉬는 시각을 남긴다(예약 시간 제한에 걸려 원장 없이 끊기지 않게)
export const 초안최소남은ms = 8 * 분;
const 재시도틀 = Object.freeze({ RELAY_OFF: { 간격: 30 * 분, 상한: 8 }, 기본: { 간격: 10 * 분, 상한: 4 } });
// 보낸 뒤 함께 답한 행을 답장함으로 옮기는 시도 상한(넘으면 원장이 그 행을 답한 것으로 기억만 한다)
const 옮김상한 = 6;
const 짧게 = (refId) => String(refId || '').slice(0, 16);
const 때 = (ms) => new Date(ms).toISOString();
// 원장과 출력에 남기는 오류 글: 메일, 전화, 비밀값을 가리고 줄인다(모델이나 서버 오류 글에 연락처가 섞여 올 수 있다, 12-13 GPT GB9)
// 원장 lastError와 출력의 둘째 받침이다. 이름은 모르므로 메일, 전화, 비밀값만 가린다. 이름과 연락처를 가리는 첫 문은
// 초안쓰기의 내보내기(초안.mjs)와 카드준비(핵심.mjs)이고 둘 다 글가림을 쓴다(12-13 5회차 Fable 설계 검토 3)
export const 오류글 = (x, 최대 = 300) => {
  let s = Array.isArray(x) ? x.map(String).join(' / ') : String(x ?? '');
  try { s = 가림(s); } catch { s = s.replace(/[^\s@]+@[^\s@]+/g, '[가림]').replace(/\+?\d[\d\s-]{6,}\d/g, '[가림]'); }
  return s.slice(0, 최대);
};

/**
 * 그 분께 새 초안이나 다른 카드의 보내기를 막는 카드(없으면 null). g: { refId, rows(지금 답할 행) }. 빼기: 이 지문의 카드는 보지 않는다.
 *   sending: 보내는 중인 카드는 그 분 전체를 막는다(같은 묶음 열쇠이거나 행이 겹치면).
 *   uncertain: 나갔는지 모르는 카드는 그 카드의 행이 지금 답할 행과 하나라도 겹칠 때마다 막는다(닫지 않고 매번 계산한다, 12-13 가).
 */
export function 막힌카드(원장, g, 빼기 = '') {
  const ids = new Set((g?.rows || []).map((r) => r?.id));
  for (const [fp, c] of Object.entries(원장?.cards || {})) {
    if (fp === 빼기 || !c) continue;
    const 겹침 = Array.isArray(c.rowIds) && c.rowIds.some((id) => ids.has(id));
    if (c.state === 'sending' && (c.refId === g?.refId || 겹침)) return c;
    if (c.state === 'uncertain' && 겹침) return c;
  }
  return null;
}
// 발송 표시가 없어도 메일이 나갔을 수 있다(중계가 보낸 뒤 기록을 남기기 전에 끊긴 경우). 보낸 편지함에서 이 답장이 없는 것을 본 뒤에만 다시 답장하게 한다(12-14 GPT GD10)
export const 모름글 = '메일이 나갔는지 확인하지 못했어요. 문의 접수에서 이 분의 문의를 열어 「메일 발송됨」 표시를 봐 주세요. 표시가 있으면 답변 완료로 바꿔 주세요. 표시가 없어도 메일이 나갔을 수 있으니, 회사 메일의 보낸 편지함에서 이 답장이 없는 것을 확인한 뒤에만 다시 답장하거나 종결해 주세요. 이 답장이 맡은 문의가 모두 답변 완료나 종결이 되기 전까지는 이 분께 새 초안을 올리지 않아요.';
const 못옮김글 = (n) => (n ? [`함께 답한 ${n}건은 아직 답장함으로 옮기지 못했어요. 다음 회차에 다시 옮겨 볼게요.`] : []);
// 함께 답했지만 사람이 다른 초안을 적어 둔 행은 덮지 않고 두었다. 그 수를 옮긴 수에서 빼고 따로 알린다(12-14 카본 D3)
const 쥔행글 = (n) => (n ? [`다른 초안이 적혀 있던 ${n}건은 덮지 않고 그대로 두었어요. 문의 접수에서 그 문의를 확인해 마무리해 주세요.`] : []);
// 함께 답했지만 보낼 때 본 글과 달라졌거나 같은 글인지 알 수 없어(글 지문이 없는 옛 카드) 옮기지 않은 행. 옮긴 수에 넣지 않고 따로 알린다(11회차 GPT)
const 안옮김글 = (n) => (n ? [`보낼 때 본 글과 달라졌거나 같은 글인지 확인할 수 없는 ${n}건은 옮기지 않았어요. 다음 회차에 새 문의로 다시 살펴볼게요.`] : []);
// 보낸 행에 사람이 적어 둔 다른 초안이 보낸 본문으로 바뀌었는가를 보냄을 적을 때 한 번 카드에 적고 센다. 서버가 그 행의 답 칸을 고쳤을 때만이다
// (응답을 잃은 뒤 흔적으로 보냄을 적는 길에서도 알리게, 12회차 GPT)
const 덮음적기 = (c, 서버가고침) => { c.draftOverwritten = Boolean(c.sendRowHadDraft) && Boolean(서버가고침); return c.draftOverwritten ? 1 : 0; };
const 덮음글 = (c) => (c?.draftOverwritten ? ['보낸 문의에 적혀 있던 다른 초안은 보낸 본문으로 바뀌었어요.'] : []);
/** 원장 열쇠가 카드 내용으로 다시 잰 지문과 같은가(열쇠를 만든 뒤 본문이나 행이 바뀌지 않았다) */
export function 카드맞음(fp, c) {
  if (!c?.draft || !Array.isArray(c.rowIds)) return false;
  const base = 카드지문({ refId: c.refId, test: c.test, rowIds: c.rowIds, subject: c.draft.subject, body: c.draft.body, n: c.n });
  try { return (c.quote ? quoteFingerprint(base, c.quote) : base) === fp; } catch { return false; }
}

// 내부 계산 자료 중 고객에게 필요한 고정 필드만 꺼낸다. 미입력 수량, 시간, 인원은 기본 조건을 명시한다.
function 고객견적(group, draft, q, prev, base) {
  const count = group.rows.filter(견적상품).length;
  if (group.test || !count) {
    if (prev || q) throw Error('QUOTE_GROUP');
    return null;
  }
  const items = 견적대상(group);
  if (items.length !== count || 권리경고(draft)) throw Error('QUOTE_REVIEW');
  checkBaseReply(draft.subject,draft.body);
  let binding;
  try { binding = quoteBinding(group.rows[0].email, draft.subject, draft.body, group.rows, 감시id(group)); }
  catch { throw Error('QUOTE_ROWS'); }
  if (prev) {
    if (prev.binding !== binding || prev.lines.length !== count) throw Error('QUOTE_CHANGED');
    return quoteData(prev);
  }
  if (q?.error) throw Error('QUOTE_RATE');
  if (!q?.doc || q.doc.sample || q.doc.quotes.length !== count) throw Error('QUOTE_COUNT');
  const lines = items.map(({kind,qty,people,minutes},i) => {
    const row = q.doc.quotes[i];
    if (row.kind !== kind) throw Error('QUOTE_ORDER');
    return {kind, qty:qty||0, people:people||0, minutes:minutes||0, amount:row.amount};
  });
  const number = 'SQ-'+quoteHash([base,binding,q.doc.date,lines]).slice(0,12).toUpperCase();
  const lang = ['ko','en','mn','ru'].includes(draft.language) ? draft.language : 'en';
  return quoteData({v:1,number,date:q.doc.date,lang,binding,lines});
}

export async function 문의목록(ws) {
  const r = await ws.get('/api/website-inquiries');
  if (!r || !Array.isArray(r.items)) throw Object.assign(new Error('문의 목록 꼴이 다르다'), { code: 'LIST_SHAPE' });
  return r.items;
}

/**
 * 문의 접수의 실제 발송 기록(직접 메일 보내기가 중계로 보낸 뒤 남기는 replySentAt, replySubject) → Map(문의 id → { at, subject }).
 * 나간 흔적은 이 기록이 있어야 인정한다(초안 칸에 붙여 두고 보내지 않은 채 닫은 문의를 보낸 것으로 보지 않게, 12-13 GPT GC1)
 */
export async function 발송기록(ws) {
  const r = await ws.get('/api/crm/inquiry-meta');
  // 배열은 꼴이 다른 것으로 본다(빈 배열을 「발송 기록 없음」으로 읽고 흔적과 남의 발송을 놓치지 않게, 12-13 GPT GC6)
  if (!r || typeof r.byId !== 'object' || r.byId === null || Array.isArray(r.byId)) throw Object.assign(new Error('발송 기록 꼴이 다르다'), { code: 'META_SHAPE' });
  const m = new Map();
  // 발송 시각은 숫자 ms와 ISO 글을 같은 함수로 읽는다(맥락의 메일 답장 견주기와 같은 잣대, 12-14 GPT GD6)
  for (const [id, v] of Object.entries(r.byId)) {
    const 값 = v?.replySentAt;
    const at = 시각읽기(값);
    // 기록은 있는데 읽을 수 없는 시각은 「발송 없음」으로 보지 않는다. 이미 나간 메일 위에 또 보낼 수 있어 꼴이 다른 것으로 보고 회차를 멈춘다
    // (서버도 같은 기록 앞에서 보내지 않는다, 12회차 GPT). 값이 없거나 null이거나 빈 글이면 기록이 없는 것이다
    if (at === null && 값 !== undefined && 값 !== null && 값 !== '') throw Object.assign(new Error('발송 기록 꼴이 다르다(읽을 수 없는 발송 시각)'), { code: 'META_SHAPE' });
    // print: 나간 제목과 본문의 지문(서버 발송 열쇠의 끝). 답 칸의 글이 정말 나간 글인지 가른다(나간글적기)
    const print = /:([0-9a-f]{12})$/.exec(String(v?.replyKey || ''))?.[1];
    if (at !== null) m.set(id, { at, subject: String(v?.replySubject || ''), ...(print ? { print } : {}) });
  }
  return m;
}
// 서버는 보낸 제목을 한 줄로 다듬어 앞 120자만 적는다
const 제목꼴 = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 120);
// 발송 기록의 시각은 서버 시계다. 이 PC 시계와 어긋날 수 있어 조금 앞선 기록까지 받는다. 카드를 만든 뒤의 기록인가는 넉넉히(1시간),
// 이 카드의 첫 보내기 시도 뒤의 기록인가는 좁게(10분) 본다(12-13 GPT GC2)
const 시계어긋남ms = 60 * 분;
const 시도어긋남ms = 10 * 분;
const 본기록있나 = (c, id) => Boolean(c?.sendSeen) && typeof c.sendSeen === 'object' && Object.hasOwn(c.sendSeen, id);
/**
 * 이 카드의 첫 보내기 시도 뒤(10분 어긋남까지)에 이 제목으로 보낸 행(sendRowId)에 남은 발송 기록인가. 보내기를 시도한 적 없는 카드는 거짓이다.
 * 카드를 쓸 때 이미 본 그 행의 기록(sendSeen)은 시도 앞의 기록이라 받지 않는다. 사람이 같은 제목으로 먼저 답하고 다시 연 문의의 새 카드가
 * 10분 어긋남 안에 든 그 기록 때문에 다시 보내지 못하고 멈추지 않게 한다(12-13 GPT GA1 · GA4)
 */
const 시도뒤기록 = (c, 보냄) => {
  const 시도때 = Date.parse(c?.sendAttemptedAt || '');
  return Boolean(보냄) && Number.isFinite(시도때) && 보냄.at >= 시도때 - 시도어긋남ms && 보냄.subject === 제목꼴(c?.draft?.subject)
    && !(본기록있나(c, c.sendRowId) && c.sendSeen[c.sendRowId] === 보냄.at);
};
// 그 행의 발송 기록의 서버 시각(ISO). 흔적으로 보냄을 적을 때 이 시각을 우리 보내기의 기록 시각으로 적는다
const 기록때 = (기록, id) => { const b = 기록?.get?.(id); return b && Number.isFinite(b.at) ? new Date(b.at).toISOString() : null; };

// 행 번호(revision): 문의 접수는 행을 고칠 때마다 그 행의 번호를 하나 올린다. 보내기는 우리가 준 번호가 그 행의 지금 번호일 때만 메일을 보내고,
// 보낸 뒤 그 행을 꼭 한 번 고친다(답변 완료, 보낸 본문, 번호 하나 올림). 보내기를 시도할 때마다 준 번호를 카드에 적어 두면(sendRevisions)
// 그 뒤에 그 행이 몇 번 고쳐졌는지 시계 없이 안다. 사람이 같은 제목으로 다른 답을 보낸 뒤 몇 초 만에 우리 본문을 붙여도 번호가 둘 올라
// 우리 보내기와 가른다(12-13 GPT GA3 · GA6). 번호는 행마다 따로 적는다({ 행 id: [번호…] }). 보낼 행이 바뀐 카드가 앞 행에 준 번호로
// 새 행의 두 번 고침을 한 번으로 읽지 않게 한다(12-13 GPT GA1 · GA5 · GA7)
const 시도번호들 = (c, id) => {
  const m = c?.sendRevisions;
  const 줄 = m && typeof m === 'object' && !Array.isArray(m) && Object.hasOwn(m, id) ? m[id] : null;
  return Array.isArray(줄) ? 줄.filter(Number.isSafeInteger) : [];
};
/** 그 행이 그 행에 한 우리 보내기 시도 하나 뒤로 꼭 한 번(서버가 보낸 뒤 고친 것) 고쳐졌는가 */
const 시도뒤한번 = (c, r) => Number.isSafeInteger(r?.revision) && 시도번호들(c, r.id).includes(r.revision - 1);
/** 그 행이 그 행에 한 우리 보내기 시도 하나 때 그대로인가(그 시도 뒤로 아무도 그 행을 고치지 않았다) */
const 시도때그대로 = (c, r) => Number.isSafeInteger(r?.revision) && 시도번호들(c, r.id).includes(r.revision);

// 보낸 카드가 그 행에 답한 것으로 보는가: 그 분의 문의(묶음 열쇠가 같다)이고 보낼 때 본 글 지문과 지금 글이 같아야 한다(보낸 뒤 손님 글이나 주소가
// 바뀐 행은 새 문의로 본다, 12-12 GPT GA4). 글 지문이 없는 카드나 그 행의 지문이 없는 카드는 같은 글인지 알 수 없으니 답한 것으로 보지 않는다
// (주소를 다른 분 것으로 고친 행에 앞 손님께 보낸 본문을 덧씌우거나 옮기지 않게, 12-14 GPT GD3)
const 같은글 = (c, r) => Boolean(r) && 묶음열쇠(r.email) === c?.refId && Boolean(c.rowTexts) && typeof c.rowTexts === 'object'
  && Object.hasOwn(c.rowTexts, r.id) && c.rowTexts[r.id] === 행글지문(r);

/**
 * 원장에서 이미 보낸 카드의 행은 서버 상태가 늦거나 옮기지 못했어도 답한 것으로 본다(같은 분께 두 통이 나가지 않게).
 * 그 행은 보낸 본문을 답으로 단 「답장함」 행처럼 다뤄 다음 초안의 맥락(같은 주소의 다른 기록)에만 들어간다.
 * 보낸 뒤 글이나 주소가 바뀐 행은 덧씌우지 않는다. 맥락에 줄 우리 답(sentByUs)은 우리 원장이 아는 것(그 카드의 본문, 제목, 보낸 때)만이고,
 * 그 행의 지금 답 칸이나 문의 접수의 마지막 발송 기록과 잇지 않는다(그 뒤에 다른 답이 나갔을 수 있다, 12-13 GPT GA3 · GA6)
 */
// 앞 회차가 남긴 일을 맞출 카드: 보내는 중이거나 나갔는지 모르는 카드와, 옮길 행이나 사람이 쥔 행이 남은 보낸 카드. 회차 끝의 미확인 판정도 같은
// 잣대를 쓴다(쥔 행만 남은 카드를 확인하지 못한 채 성공으로 끝내지 않게, 13회차 GPT)
const 맞출카드인가 = (c) => Boolean(c) && !c.test && (['sending', 'uncertain'].includes(c.state)
  || (c.state === 'sent' && ((Array.isArray(c.unmoved) && c.unmoved.length > 0) || (Array.isArray(c.held) && c.held.length > 0))));
// 보낸 때는 숫자 ms와 ISO 글 둘 다 읽는다(원장 정리와 같은 잣대. 숫자로 적힌 카드를 0으로 읽어 더 옛 답장을 맥락에 싣지 않게, 12회차 GPT). 못 읽으면 0이다
const 보낸때ms = (c) => { const v = c?.sentAt; const ms = typeof v === 'number' ? v : Date.parse(typeof v === 'string' ? v : ''); return Number.isFinite(ms) ? ms : 0; };
/** 원장에 적힌 「보내지 않기」까지 보고 묶는다. 초안 회차, 결정 회차, 목록, 사람이 고친 초안 올리기가 모두 이것으로 묶어야 같은 문의를 본다 */
export const 원장묶기 = (목록, 원장, 옵션 = {}) => 묶기(목록, { ...옵션, 거절된: (refId, rows) => (원장?.groups?.[refId]?.rejected || []).includes(거절서명(rows)) });
export function 보낸행덧씌우기(목록, 원장) {
  const 보냄 = new Map();
  for (const [fp, c] of Object.entries(원장?.cards || {})) {
    if (c?.state !== 'sent' || !Array.isArray(c.rowIds)) continue;
    // 원장 열쇠와 카드 내용으로 다시 잰 지문이 다른 보낸 카드는 보낸 근거(답장함 표시, 보낸 본문)로 쓰지 않는다. 앞일 맞추기가 틀린 카드로 센다(13회차 GPT)
    if (!카드맞음(fp, c)) continue;
    // 한 행을 맡은 보낸 카드가 둘이면 나중에 보낸 카드로 본다
    for (const id of c.rowIds) { const 앞 = 보냄.get(id); if (!앞 || 보낸때ms(c) >= 보낸때ms(앞)) 보냄.set(id, c); }
  }
  if (!보냄.size) return 목록;
  return 목록.map((r) => {
    const c = 보냄.get(r?.id);
    if (!c || !같은글(c, r)) return r;
    // 견적 카드에서 답장 글을 고쳐 보냈으면 실제로 나간 글(sentBody)이 우리 답이다
    const 본문 = String(c.sentBody || c.draft?.body || '').trim();
    const 우리 = 본문 ? { sentByUs: { body: 본문, subject: String(c.draft?.subject || ''), at: c.sentAt || null, recordAt: c.sentRecordAt || null } } : {};
    // 우리 옮기기가 이 행을 답장함으로 옮긴 판 번호. 맥락에는 싣지 않고 다른 카드의 닫힘 검사만 쓴다(15회차 GPT GA1 · 카본 A1)
    const 옮긴판 = Number.isSafeInteger(c.movedRevs?.[r.id]) ? { movedRevByUs: c.movedRevs[r.id] } : {};
    if (!답할상태.includes(r.status)) return { ...r, ...우리, ...옮긴판 };
    // 맥락에는 실제로 보낸 본문을 싣는다(그 행에 남은 옛 초안이 아니라, 12-13 GPT GC6). 덧씌우기 전의 실제 상태(rawStatus)도 남긴다.
    // 카드가 본 다른 문의의 상태는 실제 상태로 적고 견준다(덧씌운 답장함끼리 견주면 사람이 쥔 문의를 답장함으로 바꾼 것을 놓친다, 14회차 GPT)
    return { ...r, status: 'replied', rawStatus: String(r.status ?? ''), replyDraft: String(c.sentBody || c.draft?.body || r.replyDraft || ''), ...우리 };
  });
}

/**
 * 이 카드의 본문이 이미 나간 흔적: 이 카드가 보내기를 시도한 행이 같은 주소, 같은 글 그대로이고 답변 완료나 종결이며 이 본문을 답으로 달았고,
 * 문의 접수에 그 첫 시도 뒤 이 제목으로 보낸 발송 기록이 있다. 초안 칸에 붙여 저장만 한 글(새 문의, 확인 중)이나, 붙여 두고 보내지 않은 채 닫은 문의,
 * 주소가 바뀐 행은 흔적으로 보지 않는다(12-13 GPT GB4 · GC1, Fable 다). 보내기를 시도하지 않은 카드는 흔적을 보지 않는다. 옛 발송 기록이 있는 행에
 * 본문만 붙여 둔 것을 보낸 것으로 보지 않게 하고, 사람이 이 본문을 직접 보냈으면 아래 답한 행 검사가 보내지 않고 닫는다(12-13 GPT GC2).
 * 서버의 보내기는 발송 기록, 답변 완료, 보낸 본문을 함께 적으므로 정상 경로의 흔적은 잃지 않는다. 기록: 발송기록(ws)의 Map. 없으면(못 읽음) 흔적이 없다.
 * 그 행은 우리 보내기 시도 하나 뒤로 꼭 한 번(서버가 보낸 뒤 고친 것)만 고쳐졌어야 한다(행 번호). 그 뒤에 누가 또 고친 행, 사람이 같은 제목으로
 * 다른 답을 보낸 뒤 몇 초 만에라도 이 본문을 답 칸에 붙인 행은 우리가 보낸 것으로 적지 않는다(12-13 GPT GA6 · GA3).
 * 시도 표시(행 번호, 첫 시도 때)는 나갔을 수 있는 시도의 것만 남는다. 나가지 않았음이 확정된 시도(보내기 전 거절, 중계 꺼짐)의 표시는 지우므로,
 * 그 뒤 사람이 같은 본문을 직접 보낸 것을 우리 보내기로 적지 않는다(12-13 카본 D3)
 */
const 보낸흔적 = (c, 행표, 기록) => {
  const 본문 = String(c?.draft?.body || '').trim();
  if (!본문 || !기록 || !c.sendRowId) return false;
  const r = 행표.get(c.sendRowId);
  return Boolean(r) && ['replied', 'closed'].includes(r.status) && 묶음열쇠(r.email) === c.refId && 같은글(c, r) && String(r.replyDraft || '').trim() === 본문
    && 시도뒤기록(c, 기록.get(r.id)) && 시도뒤한번(c, r);
};
/**
 * 카드의 문의에 이 카드를 쓴 뒤 우리 시도가 아닌 발송 기록이 새로 남았는가. 우리 시도는 보낸 행에 첫 시도 뒤 이 제목으로 남은 기록이다.
 * 사람이 다른 답을 보내고 닫은 문의가 섞인 카드를 남은 문의로 보내 같은 분께 두 통이 가지 않게 한다(12-13 GPT GC3).
 * 카드를 쓸 때 본 발송 기록(sendSeen, 서버 시각)과 견줘 그 뒤에 바뀐 기록만 본다. 쓰기 전에 사람이 보낸 답은 그 카드가 맥락으로 읽고 썼으니
 * 다시 연 문의의 새 카드를 막지 않는다(12-13 GPT GA1). 본 기록이 없는 카드는 카드를 만든 때(1시간 어긋남까지) 뒤의 기록으로 본다
 */
const 남의발송 = (c, r, 기록) => {
  const 보냄 = 기록?.get(r.id);
  // 우리 시도의 기록일 수 있는 것은 나갔을 수 있는 카드(응답을 잃음)의 보낸 행뿐이다. 중계가 꺼져 나가지 않은 시도 뒤의 같은 제목 기록은 사람이 보낸 답이다(12-13 GPT GA6)
  if (보냄 && r.id === c.sendRowId && c.maybeSent && 시도뒤기록(c, 보냄)) return false;
  // 카드를 쓸 때 기록을 본 문의는 지금 기록이 없어졌어도 견준다(그때 본 시각과 지금 없음이 다르면 바뀐 것이다, 12회차 GPT)
  if (본기록있나(c, r.id)) return (보냄?.at ?? null) !== c.sendSeen[r.id];
  if (!보냄) return false;
  const 만든때 = Date.parse(c.createdAt || '');
  return !(Number.isFinite(만든때) && 보냄.at < 만든때 - 시계어긋남ms);
};
/**
 * 같은 분의 다른 문의(카드 밖)에 카드를 쓴 뒤 메일이 나갔는가(사람이 다른 문의로 그 분께 답장했다, 같은 분께 두 통 막기).
 * 카드를 쓸 때 본 문의(sendSeen)는 그때 본 기록과 견주고, 지금 그 분의 문의(답할 문의와 다른 기록) 가운데 카드를 쓸 때 보지 못한 문의는
 * 카드를 만든 뒤의 발송 기록이 있으면 막는다. 카드를 쓴 뒤 들어와 사람이 바로 답한 문의는 답할 문의가 아니라 새 문의 검사에 걸리지 않는다(12-13 카본 D2)
 */
const 다른문의발송 = (c, 지금묶음, 기록) => {
  const 안 = new Set(c.rowIds || []);
  const 본 = c?.sendSeen && typeof c.sendSeen === 'object' ? c.sendSeen : {};
  if (Object.entries(본).some(([id, 본때]) => !안.has(id) && (기록?.get(id)?.at ?? null) !== 본때)) return true;
  return 감시id(지금묶음).some((id) => !안.has(id) && !Object.hasOwn(본, id) && 남의발송(c, { id }, 기록));
};
/**
 * 같은 분의 다른 문의(카드 밖 기록)가 카드를 쓴 뒤 답장함이나 닫음이 되었는가(메일 기록 없이 사람이 다른 길로 답하고 닫았을 수 있다).
 * 카드를 쓸 때 상태를 본 문의(statusSeen)는 그때와 상태가 다르고 지금 답할 상태가 아니면 막는다. 열려 있던 대기 명단 등록이 닫혔거나 닫혀 있던 문의가
 * 답장함으로 바뀐 경우다(12회차 카본 E). 카드를 쓸 때 보지 못한 문의는 이미 답장함이나 닫음이면 막는다. 카드를 쓸 때 본 기록(sendSeen)이 없는 옛 카드는
 * 새로 들어온 문의를 가를 수 없어 그 검사를 하지 않는다(12-13 카본 D2)
 */
// 덧씌우기 전의 실제 상태(보낸 카드가 덮지 않은 행은 그 상태 그대로). 보낸 카드가 함께 답했지만 사람이 쥔 문의는 실제로는 답할 상태다(14회차 GPT)
const 실제상태 = (r) => String(r?.rawStatus ?? r?.status ?? '');
// 카드를 쓸 때 답할 상태로 본 행을 우리 보낸 카드의 남은 행 옮기기가 보낸 본문으로 답장함에 옮겼고, 그 뒤 아무도 고치지 않았다(옮긴 판 번호 그대로).
// 사람이 닫은 것이 아니다(14회차 GPT). 답 칸에 보낸 본문이 남은 것만으로는 우리 옮김으로 보지 않는다. 옮긴 뒤 사람이 닫거나, 닫았다 답장함으로
// 되돌리거나, 닫혀 있던 문의를 답장함으로 바꾼 것은 판 번호가 달라 막는다(15회차 GPT GA1 · 카본 A1)
const 우리가옮김 = (본, r) => 답할상태.includes(String(본 ?? '')) && 실제상태(r) === 'replied'
  && Number.isSafeInteger(r?.movedRevByUs) && r.revision === r.movedRevByUs
  && Boolean(r?.sentByUs?.body) && String(r.replyDraft || '').trim() === r.sentByUs.body;
const 다른문의닫힘 = (c, 지금묶음) => {
  const 본 = c?.sendSeen && typeof c.sendSeen === 'object' ? c.sendSeen : null;
  const 본상태 = c?.statusSeen && typeof c.statusSeen === 'object' ? c.statusSeen : null;
  const 안 = new Set(c?.rowIds || []);
  return (지금묶음?.history || []).some((r) => {
    const 지금 = 실제상태(r);
    if (안.has(r.id) || 답할상태.includes(지금)) return false;
    if (본상태 && Object.hasOwn(본상태, r.id)) return 본상태[r.id] !== 지금 && !우리가옮김(본상태[r.id], r);
    return Boolean(본) && !Object.hasOwn(본, r.id);
  });
};
// 함께 답한 것으로 옮겨도 되는 행: 아직 답장 대상이고(개인정보 요청 등이 아니고) 보낼 때 본 글 그대로다(12-12 GPT GA3)
const 옮겨도되나 = (c, r) => Boolean(r) && 답할상태.includes(r.status) && 답할행인가(r) && 같은글(c, r);
// 답 초안 칸의 지문. 옮기기 전에 사람이 그 행에 다른 초안을 적었으면 덮지 않는다(12-13 GPT GC2)
const 초안지문 = (r) => crypto.createHash('sha256').update(String(r?.replyDraft || '').trim()).digest('hex').slice(0, 16);
// 사람이 적어 둔 답 초안인가: 문의 접수가 그 칸을 고쳤다고 적었고(draftEdited) 비어 있지 않으며, 보낼 본문과도 분류기가 채운 기본 초안과도 다르다.
// 이런 행은 함께 답했어도 보낸 본문으로 덮지 않고 사람이 쥔 행으로 남기며, 보낼 행으로 먼저 고르지 않는다(12-14 Fable 설계 검토 4-1)
const 사람초안 = (r, 본문) => {
  const 칸 = String(r?.replyDraft || '').trim();
  return r?.draftEdited === true && Boolean(칸) && 칸 !== String(본문 || '').trim() && 칸 !== String(r?.classification?.draft || '').trim();
};

/** 보낸 카드로 적고 옮길 행을 먼저 적는다(옮기다 끊겨도 다음 회차가 이어서 옮긴다, 12-12 GPT GA12 · 카본 A2). 옮길 행마다 첫 보내기 시도 때의 답 초안 지문도 적는다 */
function 보냄적기(c, 행표, { now, sentAt = null, 뺄행 = '' } = {}) {
  c.state = 'sent';
  c.result = 'SENT';
  c.sentAt = c.sentAt || sentAt || 때(now);
  // 우리 보내기가 남긴 발송 기록의 서버 시각(보낸 응답의 sentAt이나 흔적의 기록 시각). 문의 접수의 발송 기록은 문의마다 마지막 하나라, 맥락이 이 시각과
  // 맞대어 그 문의의 마지막 메일이 우리 답장인지, 우리 답장 뒤에 따로 나간 메일인지 가른다(12-13 GPT GA3 · GA6)
  if (!c.sentRecordAt && sentAt) c.sentRecordAt = sentAt;
  c.closedAt = 때(now);
  c.maybeSent = false;
  c.inFlight = false;
  c.unmoved = (c.rowIds || []).filter((id) => id !== 뺄행 && 옮겨도되나(c, 행표.get(id)));
  // 옮길 행의 답 초안 지문은 첫 보내기 시도 때 적어 둔 것을 쓴다. 응답을 잃은 뒤 다음 회차가 흔적으로 보냄을 적을 때, 그사이 사람이 고친 초안을
  // 「보낼 때 본 초안」으로 삼아 덮지 않게 한다(12-13 GPT GC1). 그때 지문이 없는 행은 옮기지 않고 사람이 쥔 행으로 둔다
  c.unmovedDrafts = Object.fromEntries(c.unmoved.filter((id) => c.sendDrafts?.[id]).map((id) => [id, c.sendDrafts[id]]));
  c.moveTries = 0;
}

/**
 * 원장에 적힌 옮길 행(unmoved)을 답장함으로 옮긴다 → 못 옮긴 수. 없어졌거나, 이미 옮겼거나, 그사이 글이 바뀐 행은 건드리지 않고 목록에서 뺀다.
 * 첫 보내기 시도 때 본 답 초안과 다른 초안을 사람이 적은 행(보낸 본문과 같은 것은 빼고)은 덮지 않고 사람이 쥔 행(held)으로 적는다(12-13 GPT GC2).
 * 쥔 행은 이 카드가 답한 것으로 남아 새 초안을 막고, 원장 정리도 그 카드를 지우지 않는다(12-13 GPT GC4)
 */
async function 남은행옮기기(c, 행표, ws, 저장) {
  const 못 = [];
  const 쥔 = new Set(Array.isArray(c.held) ? c.held : []);
  let 새로쥠 = 0;
  let 옮김 = 0;
  const 본문 = String(c.sentQuoteBody || c.draft?.body || '').trim();
  for (const id of c.unmoved || []) {
    const r = 행표.get(id);
    if (!옮겨도되나(c, r)) continue;
    const 그때 = c.unmovedDrafts?.[id];
    if (!그때 || (초안지문(r) !== 그때 && String(r.replyDraft || '').trim() !== 본문)) { if (!쥔.has(id)) 새로쥠 += 1; 쥔.add(id); continue; }
    // 번호를 읽을 수 없는 행은 바뀜 확인 없이 고치게 되니 옮기지 않고 다음 회차에 다시 본다(12회차 GPT)
    if (!Number.isSafeInteger(r.revision)) { 못.push(id); continue; }
    // 서버가 고친 문의를 돌려준 답만 옮긴 것으로 센다. 그 밖의 답(빈 답, 실패 답)은 옮기지 못한 행으로 남긴다(12회차 GPT)
    try {
      const 답 = await ws.post(`/api/website-inquiries/${encodeURIComponent(r.id)}`, { revision: r.revision, status: 'replied', replyDraft: c.sentQuoteBody || c.draft.body });
      // 돌려준 문의가 이 문의이고 답장함 상태일 때만이다(실패 답에 문의가 실려 와도 옮긴 것으로 세지 않게, 13회차 GPT)
      if (답 && typeof 답 === 'object' && 답.ok !== false && 답.item && typeof 답.item === 'object' && 답.item.id === r.id && 답.item.status === 'replied') {
        옮김 += 1;
        // 옮긴 뒤 서버가 돌려준 판 번호를 적는다. 다른 카드는 이 행이 그 판 그대로일 때만 상태 바뀜을 우리 옮김으로 본다(15회차 GPT GA1 · 카본 A1)
        if (Number.isSafeInteger(답.item.revision)) c.movedRevs = { ...(c.movedRevs && typeof c.movedRevs === 'object' ? c.movedRevs : {}), [id]: 답.item.revision };
      } else 못.push(id);
    } catch { 못.push(id); }
  }
  c.unmoved = 못;
  if (쥔.size) c.held = [...쥔];
  if (못.length) c.moveTries = (Number(c.moveTries) || 0) + 1;
  저장();
  return { 못: 못.length, 쥠: 새로쥠, 옮김 };
}
const 옮김다함 = (c) => (Number(c?.moveTries) || 0) >= 옮김상한;
/** 옮기기 시도 상한에 닿은 카드의 남은 행 가운데 사람이 답하거나 닫았거나 글이 바뀐 행을 뺀다 → 바뀌었나. 남은 행은 사람이 옮겨야 한다 */
function 다한옮김정리(c, 행표) {
  const 남김 = (c.unmoved || []).filter((id) => 옮겨도되나(c, 행표.get(id)));
  if (남김.length === (c.unmoved || []).length) return false;
  c.unmoved = 남김;
  return true;
}
/**
 * 보낸 카드 가운데 함께 답한 행을 아직 답장함으로 옮기지 못한 것 → { 다시: 다음 회차가 다시 옮길 행 수, 손: 사람이 옮겨야 할 카드들,
 * 쥠: 사람이 다른 초안을 적어 두어 덮지 않고 둔 행이 있는 카드들 }. 쥔 행도 사람이 마무리할 일이라 결정 회차 결과와 목록에 보인다(11회차 GPT).
 * 행표(지금 문의 접수의 행, 덧씌우기 전)를 주면 그사이 사람이 답하거나 닫았거나 글이 바뀐 행은 세지 않는다(목록이 읽기만 하고 원장은 고치지 않는다, 11회차 GPT)
 */
export function 못옮긴행들(원장, 행표 = null) {
  const out = { 다시: 0, 손: [], 쥠: [] };
  const 아직 = (c, ids) => (Array.isArray(ids) ? ids : []).filter((id) => !행표 || 옮겨도되나(c, 행표.get(id)));
  for (const c of Object.values(원장?.cards || {})) {
    if (!c || c.test || c.state !== 'sent') continue;
    const 쥔 = 아직(c, c.held);
    if (쥔.length) out.쥠.push({ ref: 짧게(c.refId), rows: 쥔.length });
    const 못 = 아직(c, c.unmoved);
    if (!못.length) continue;
    if (옮김다함(c)) out.손.push({ ref: 짧게(c.refId), rows: 못.length });
    else out.다시 += 못.length;
  }
  return out;
}
/** 사람이 쥔 행을 놓는다 → 바뀌었나. 그 행이 답장 대상에서 벗어났거나(사람이 답하거나 닫음) 없어졌거나 글이 바뀌었으면 이 카드가 막을 까닭이 없다 */
function 쥔행놓기(c, 행표) {
  if (!Array.isArray(c.held) || !c.held.length) return false;
  const 남김 = c.held.filter((id) => 옮겨도되나(c, 행표.get(id)));
  if (남김.length === c.held.length) return false;
  c.held = 남김;
  return true;
}

/** 승인 버스 항목을 지문별로(같은 지문이 여럿이면 마지막 항목) */
const 지문별버스 = (items) => { const m = new Map(); for (const it of items || []) if (it?.kind === 종류 && it.fingerprint) m.set(it.fingerprint, it); return m; };
/** 초안 회차와 목록이 보는 승인 버스(읽기만 한다). 못 읽으면 null(대기 카드를 산 것으로 본다) */
export function 버스읽기(액션, 액션옵션 = {}) {
  try { return 지문별버스(액션.목록({ ...액션옵션, 읽기전용: true })); } catch { return null; }
}
// 수명 표가 정한 닫기(sent 말고)를 카드와 묶음에 적는다. 거절과 다시 쓰기는 그 묶음의 지금 카드일 때만 묶음에 남긴다
function 판적용(원장, fp, c, 판, now) {
  c.state = 판.상태; c.result = 판.까닭; c.closedAt = 때(now);
  if (판.상태 === 'uncertain') { c.maybeSent = true; c.inFlight = false; }
  const gi = 원장.groups[c.refId];
  if (!gi || gi.fingerprint !== fp) return;
  if (판.거절기록 && c.rejectSig) gi.rejected = [...new Set([...(gi.rejected || []), c.rejectSig])].slice(-20);
  if (판.다시쓰기 && gi.state === 'posted') { gi.state = 'redraft'; gi.updatedAt = 때(now); }
}

/**
 * 앞 회차가 남긴 일을 수명 표로 맞춘다 → { n: 정리한 카드 수, 새로쥠: 옮기다 새로 찾은 사람이 쥔 행 수, 덮음: 흔적으로 보냄을 적으며 사람 초안이
 *   보낸 본문으로 바뀐 카드 수, 틀린카드: 열쇠와 내용이 맞지 않아 건드리지 않은 카드 수, 못본: 목록이나 발송 기록을 못 읽어 보지 못한 카드 열쇠들 }.
 *   ① 승인함 대기 카드는 승인 버스만 보고 맞춘다(버스에서 끝났거나 없어진 카드는 나간 메일 없이 닫는다. 지금 카드면 다음 초안 회차가 새로 쓴다).
 *   ② 보내던 카드와 나갔는지 모르는 카드는 문의 목록에서 나간 흔적을 보고, 보던 버스가 끝난 보내던 카드는 나갔는지 모름으로 둔다.
 *      보낸 카드의 못 옮긴 행은 다시 옮긴다.
 */
async function 앞일맞추기({ ws, 원장, 저장, now, 액션, 시각옵션 }) {
  const 버스 = 지문별버스(액션.목록(시각옵션));
  let n = 0;
  for (const [fp, c] of Object.entries(원장.cards)) {
    if (!c || c.test || c.state !== 'pending') continue;
    const gi = 원장.groups[c.refId] || {};
    const 지금카드 = gi.fingerprint === fp;
    const 판 = 수명판정({ 카드: c, 버스: 버스.get(fp)?.status ?? null, 지금카드, 올림대기: ['post-failed', 'drafted'].includes(gi.state) });
    if (!판.상태) continue;
    판적용(원장, fp, c, 판, now); 저장(); n++;
  }
  // 옮길 행이 남은 보낸 카드는 시도 상한에 닿았어도 본다. 상한에 닿은 카드는 옮기지 않고 사람이 답하거나 닫은 행만 목록에서 빼며, 남은 행은
  // 결정 회차 결과(stuck)로 알린다(12-14 GPT GD9)
  const 옮길것 = (c) => Array.isArray(c.unmoved) && c.unmoved.length > 0;
  // 사람이 쥔 행이 남은 보낸 카드도 본다(그 행이 답장 대상에서 벗어나면 놓는다, 12-13 GPT GC4)
  const 할 = Object.entries(원장.cards).filter(([, c]) => 맞출카드인가(c));
  let 새로쥠 = 0;
  let 덮음 = 0;
  // 원장 열쇠와 카드 내용으로 다시 잰 지문이 다른 카드(원장이 깨졌거나 누가 고쳤다)는 그 본문으로 문의를 고치거나 보냄을 적지 않고 그 수만 센다(12회차 GPT)
  const 볼 = 할.filter(([fp, c]) => 카드맞음(fp, c));
  // 맞출 일이 없는 보낸 카드도 열쇠가 맞지 않으면 센다. 그 카드는 보낸 근거로 쓰지 않으니 사람이 확인하게 알린다(13회차 GPT)
  const 할지문 = new Set(할.map(([fp]) => fp));
  const 틀린보냄 = Object.entries(원장.cards).filter(([fp, c]) => c && !c.test && c.state === 'sent' && !할지문.has(fp) && !카드맞음(fp, c)).length;
  const 틀린카드 = 할.length - 볼.length + 틀린보냄;
  // 문의 목록이나 발송 기록을 못 읽어 보지 못한 카드(이 회차 끝에도 맞추지 못한 채면 결정 회차가 실패로 알린다, 12회차 GPT)
  const 못본 = [];
  if (!볼.length) return { n, 새로쥠, 덮음, 틀린카드, 못본 };
  let 목록;
  try { 목록 = await 문의목록(ws); } catch { return { n, 새로쥠, 덮음, 틀린카드, 못본: 볼.map(([fp]) => fp) }; }
  const 행표 = new Map(목록.map((r) => [r.id, r]));
  // 발송 기록을 못 읽으면 보내던 카드와 나갔는지 모르는 카드는 이번 회차에 손대지 않는다(흔적을 확인하지 못한 채 상태를 바꾸지 않게)
  let 기록 = null;
  try { 기록 = await 발송기록(ws); } catch { 기록 = null; }
  for (const [fp, c] of 볼) {
    if (c.state !== 'sent') {
      if (!기록) { 못본.push(fp); continue; }
      const 판 = 수명판정({ 카드: c, 버스: 버스.get(fp)?.status ?? null, 흔적: 보낸흔적(c, 행표, 기록) });
      // 흔적은 보낸 행의 답 칸이 이 본문일 때만이라, 사람 초안이 있던 행으로 보냈으면 그 초안은 보낸 본문으로 바뀌었다
      if (판.상태 === 'sent') { 보냄적기(c, 행표, { now, sentAt: 기록때(기록, c.sendRowId) }); 덮음 += 덮음적기(c, true); 저장(); n++; }
      else { if (판.상태) { 판적용(원장, fp, c, 판, now); 저장(); n++; } continue; }
    }
    if (옮길것(c)) {
      if (!옮김다함(c)) 새로쥠 += (await 남은행옮기기(c, 행표, ws, 저장)).쥠;
      else if (다한옮김정리(c, 행표)) 저장();
    }
    if (쥔행놓기(c, 행표)) 저장();
  }
  return { n, 새로쥠, 덮음, 틀린카드, 못본 };
}

/**
 * 묶음 하나를 이번 초안 회차에 어떻게 할지(초안 회차와 목록이 같이 쓴다) → { why: 건너뛸 까닭 또는 null, repost: 다시 올릴 카드 또는 null }
 *   held: 보내는 중이거나 나갔는지 모르는 카드가 이 행들과 겹친다. rejected: 같은 행과 글로 보내지 않기로 했다(거절 서명).
 *   posted: 승인함에서 결정을 기다리는 산 카드가 있고 그 카드를 쓸 때 본 문의 그대로다(문의가 바뀌었거나 버스에서 끝난 카드면 새로 쓴다, 12-13 카본 B2).
 *   resting: 초안 실패로 쉬는 중. repost: 원장에 적고 못 올린 카드를 같은 번호로 다시 올린다. 시험 묶음은 늘 새로 쓴다.
 */
export function 묶음판단({ g, 원장, 버스 = null, now = Date.now(), 기록 = null }) {
  if (g.test) return { why: null, repost: null };
  // 나갔는지 모르는 카드가 막고 있으면 사람이 확인해 풀 때까지 그 회차를 실패로 알리게 표시한다(12-14 Fable 설계 검토 4-3).
  // 100건 상한보다 먼저 본다. 상한에 걸려 「직접 답할 문의」로만 보이면 나갔는지 모르는 답장 위에 사람이 또 보낼 수 있다(13회차 GPT)
  const 막 = 막힌카드(원장, g);
  if (막) return { why: 'held', repost: null, ...(막.state === 'uncertain' ? { uncertain: true } : {}) };
  // 서버가 받는 발송 기록 확인 값은 100건까지라, 문의와 기록이 100건을 넘는 분은 자동으로 쓰거나 보내지 않는다(사람이 직접 답한다, 11회차 GPT)
  if (감시id(g).length > 100) return { why: 'too-many', repost: null };
  const gi = 원장.groups[g.refId] || {};
  if ((gi.rejected || []).includes(거절서명(g.rows))) return { why: 'rejected', repost: null };
  if (gi.signature !== 묶음서명(g)) return { why: null, repost: null };
  const 카드 = 원장.cards[gi.fingerprint];
  const 그대로 = 카드?.state === 'pending' && g.rows.every((r) => 카드.rowSigs?.[r.id] === 행지문(r));
  if (그대로 && gi.state === 'posted') {
    const 판 = 버스 ? 수명판정({ 카드, 버스: 버스.get(gi.fingerprint)?.status ?? null, 지금카드: true }) : null;
    // 승인을 기다리는 카드가 그 뒤 이 분께 나간 메일이나 닫힌 문의를 읽지 못한 초안이면 새로 써서 그 카드를 밀어낸다(그대로 두면 승인해도
    // 보내기 전 검사에 걸려 멈추기만 한다, 12-14 카본 D1). 발송 기록을 읽지 못한 회차는 그대로 둔다
    if (판?.대기 && 기록 && 남은카드낡음(카드, g, 기록) === true) return { why: null, repost: null, stale: true };
    if (!판 || 판.대기 || 판.보내기) return { why: 'posted', repost: null };
  }
  // 원장 열쇠와 카드 내용이 맞는 카드만 같은 번호로 다시 올린다. 맞지 않으면 그 본문을 쓰지 않고 새로 쓴다(새 카드가 그 카드를 밀어낸다, 13회차 GPT)
  if (그대로 && ['post-failed', 'drafted'].includes(gi.state) && 카드.draft && 카드맞음(gi.fingerprint, 카드)) return { why: null, repost: 카드 };
  if (gi.state === 'draft-failed' && Date.parse(gi.nextTryAt || '') > now) return { why: 'resting', repost: null };
  return { why: null, repost: null };
}

/**
 * 남은 카드(원장에 적고 못 올린 카드)가 그 뒤 그 분께 나간 메일을 읽지 못한 낡은 초안인가 → true(새로 쓴다), false(그대로 다시 올린다),
 * null(발송 기록을 못 읽어 모른다). 카드를 쓸 때 본 발송 기록(sendSeen)이 없는 옛 카드는 새로 쓴다. 초안 회차와 목록이 같이 쓴다(12-13 카본 D4, 12-14 GPT GC5)
 */
export function 남은카드낡음(카드, g, 기록) {
  const 본 = 카드?.sendSeen && typeof 카드.sendSeen === 'object' ? 카드.sendSeen : null;
  if (!본) return true;
  if (!기록) return null;
  // 승인했을 때 결정 회차가 보내기 전에 멈출 카드인지를 같은 판정으로 본다. 카드의 문의에 그 뒤 남은 발송 기록, 카드를 쓸 때 본 그 분의 문의 전부
  // (묶음의 이력 상한 밖으로 밀린 문의도)의 발송 기록 변화, 카드를 쓸 때 보지 못한 문의에 남은 발송 기록이나 답장함과 닫음(12-14 카본 D2)
  const 안 = new Set(카드.rowIds || []);
  return (g?.rows || []).some((r) => 안.has(r.id) && 남의발송(카드, r, 기록)) || 다른문의발송(카드, g, 기록) || 다른문의닫힘(카드, g);
}

/**
 * 카드 한 장을 원장에 먼저 적고 운영 승인함(액션 버스의 워크스페이스 채널)에 올린다. 같은 묶음의 앞선 대기 카드는 버스가 superseded로 밀어낸다.
 *   올리기 직전에 카드 준비(검사, 선택 칸 가림, 다시 검사, 카드 자리)를 한 번 더 한다. 원장에는 가린 초안만 적는다.
 *   그 분께 보내는 중이거나 나갔는지 모르는 카드가 이 행들과 겹치면 올리지 않는다. 같은 지문의 닫힌 카드는 덮지 않는다.
 *   n: 그 묶음에서 몇 번째 카드인지. 다시 올리기(같은 초안)는 앞 번호를 그대로 주고, 새 초안은 비워 다음 번호를 쓴다
 */
export async function 카드올리기({ group, draft, review = null, dir, 원장, 액션, 액션옵션 = {}, now = Date.now(), 손초안 = false, n: 준번호 = null, 본기록 = null, 견적 = null, 이전견적 = null }) {
  const rowIds = group.rows.map((r) => r.id);
  // 쓰기전: 원장에 아무것도 적기 전에 멈췄다(초안 회차가 그 묶음을 쉬게 하거나 새로 쓰게 적는다)
  if (!group.test && 막힌카드(원장, group)) return { ok: false, 쓰기전: true, 막힘: true, error: 'HELD: 이 분께 보내던 답장이 나갔는지 아직 확인하지 못했다' };
  // 먼저 파일이 없는 경우에도 읽을 수 있는 안내를 원장에 적는다.
  let 준비 = 카드준비({ group, draft: 견적붙이기(draft, 견적), review, now });
  if (!준비.ok) return { ok: false, 쓰기전: true, error: 오류글(`${준비.code}: ${준비.problems.join(' / ')}`) };
  const 머리 = 카드머리({ group, draft: 준비.draft, now });
  const signature = 묶음서명(group);
  const 앞 = 원장.groups[group.refId] || {};
  const n = Number.isSafeInteger(준번호) && 준번호 > 0 ? 준번호 : (Number(앞.posts) || 0) + 1;
  const base = 카드지문({ refId: group.refId, test: group.test, rowIds, subject: 준비.draft.subject, body: 준비.draft.body, n });
  let quote;
  try {
    quote = 고객견적(group, 준비.draft, 견적, 이전견적, base);
    if (quote) shownMailHash(승인함보임(준비.text.replace(본문끝, quoteBodyEnd)));
  }
  catch (e) {
    const reason = {
      QUOTE_ROWS:'묶인 문의의 주소, 문의 번호와 변경 이력을 다시 확인해 주세요.',
      QUOTE_RATE:'비공개 산정기준의 상품별 단가를 확인해 주세요.',
      QUOTE_REVIEW:'모든 문의의 견적 동의와 개인정보 처리 요청 여부를 확인해 주세요.',
      QUOTE_CHANGED:'문의 내용이 달라졌어요. 견적을 다시 계산해 주세요.',
      SYNK_QUOTE_INVALID:'초안의 가격 표현, 길이, 견적 건수와 금액 범위를 확인해 주세요.',
    }[e?.code || e?.message];
    return {ok:false, 쓰기전:true, error:'QUOTE_REVIEW: '+(reason || '견적 항목의 누락과 순서를 확인해 주세요.')};
  }
  const fingerprint = quote ? quoteFingerprint(base, quote) : base;
  const 옛 = 원장.cards[fingerprint];
  // 같은 지문의 닫힌 카드는 덮지 않는다(대기 카드만 같은 번호로 다시 올린다). 번호를 올려 두어 다음 회차가 새 번호로 쓴다(12-13 라)
  if (옛 && 옛.state !== 'pending') {
    원장.groups[group.refId] = { ...앞, posts: Math.max(Number(앞.posts) || 0, n), state: 'redraft', updatedAt: 때(now) };
    원장쓰기(dir, 원장, { now });
    return { ok: false, 쓰기전: true, 번호겹침: true, error: 'CARD_EXISTS: 같은 지문의 카드가 이미 닫혀 있어 다음 회차에 새 번호로 쓴다' };
  }
  const 앞카드 = 앞.fingerprint && 앞.fingerprint !== fingerprint ? 원장.cards[앞.fingerprint] : null;
  if (앞카드 && 앞카드.state === 'pending') { 앞카드.state = 'superseded'; 앞카드.result = 'SUPERSEDED'; 앞카드.closedAt = 때(now); }
  const 거절 = 거절서명(group.rows);
  원장.cards[fingerprint] = {
    refId: group.refId, signature, rejectSig: 거절, rowIds, n, primaryId: 대표행(group.rows).id, test: Boolean(group.test),
    ...(quote ? { quote } : {}),
    rowSigs: Object.fromEntries(group.rows.map((r) => [r.id, 행지문(r)])),
    rowTexts: Object.fromEntries(group.rows.map((r) => [r.id, 행글지문(r)])),
    ...(손초안 ? { manual: true } : {}), draft: 준비.draft, review: 준비.review, createdAt: 옛?.createdAt || 때(now), state: 'pending',
    // 이 카드를 쓸 때 본 그 분의 모든 문의(답할 문의와 다른 기록)의 발송 기록(서버 시각, 없으면 null). 같은 카드를 다시 올릴 때는 처음 본 기록을 둔다(12-13 GPT GA1)
    ...(옛?.sendSeen ? { sendSeen: 옛.sendSeen }
      : 본기록 ? { sendSeen: Object.fromEntries(감시id(group).map((id) => [id, 본기록.get(id)?.at ?? null])) } : {}),
    // 이 카드를 쓸 때 본 그 분의 다른 문의(카드 밖 기록)의 상태. 그 뒤 답장함이나 닫음으로 바뀌면 사람이 메일 기록 없이 다른 길로 답했을 수 있어
    // 보내지 않고 다시 쓴다. 같은 카드를 다시 올릴 때는 처음 본 상태를 두고, 그것이 없는 옛 카드에는 새로 적지 않는다(12회차 카본 E).
    // 보낸 카드가 덮은 행도 덧씌우기 전의 실제 상태로 적는다(14회차 GPT)
    ...(옛 ? (옛.statusSeen ? { statusSeen: 옛.statusSeen } : {})
      : { statusSeen: Object.fromEntries((group.history || []).map((r) => [r.id, 실제상태(r)])) }),
  };
  // 사람이 이 묶음에 손초안을 올리면 같은 행들로 거절한 서명을 글이 바뀌었어도 모두 푼다(사람이 그 문의를 다시 맡았다.
  // 그 손초안이 실패해 다시 쓸 때 자동 초안을 막지 않게, 12-12 카본 A5)
  const 행열쇠 = 거절.split('#')[0];
  const 거절들 = (앞.rejected || []).filter((s) => !(손초안 && String(s).split('#')[0] === 행열쇠));
  원장.groups[group.refId] = { rejected: 거절들, signature, fingerprint, posts: Math.max(Number(앞.posts) || 0, n), state: 'drafted', failures: 0, updatedAt: 때(now) };
  원장쓰기(dir, 원장, { now });
  // 원장 쓰기와 카드 검사를 통과한 초안만 보관한다. 파일명은 내부 안내에만 추가한다.
  if (견적?.pdf && !group.test && !권리경고(draft)) {
    const 완성 = 카드준비({ group, draft: 견적붙이기(draft, 견적, true), review, now });
    if (완성.ok && 완성.draft.subject === 준비.draft.subject && 완성.draft.body === 준비.draft.body &&
        완성.text.includes(견적.id+'.pdf') && 견적보관(견적)) {
      준비 = 완성;
      원장.cards[fingerprint].draft = 준비.draft;
      원장쓰기(dir, 원장, { now });
    }
  }
  const r = await 액션.보내기({
    kind: 종류, refId: group.refId, fingerprint, text: quote ? 준비.text.replace(본문끝, quoteBodyEnd) : 준비.text, okLabel: quote ? '최종 확인하기' : 승인글, noLabel: 거절글,
    // 원문 행 번호, 내부 단가와 산출서는 승인함 메타데이터에 포함하지 않는다.
    meta: { cardTitle: 머리.제목, cardSummary: quote ? '금액을 확인하고 승인하면 고객용 견적서와 답장을 한 통으로 보냅니다.' : 머리.요약, ...(quote ? {quote} : {}), waitingDays: 기다린날(group, now), signature, rowIds, ...(group.test ? { test: true } : {}) },
    ...액션옵션,
    // 문의 답장은 다른 종류의 채널 설정(SYNK_OPS_APPROVAL_CHANNEL)과 상관없이 운영 승인함에만 올린다(12-12 GPT GA15)
    env: { ...(액션옵션.env || process.env), SYNK_OPS_APPROVAL_CHANNEL: 'workspace' },
  });
  const 카드 = 원장.cards[fingerprint];
  const gi = 원장.groups[group.refId];
  // 같은 지문의 항목이 버스에서 이미 끝났으면(중복으로 돌아온 닫힌 항목) 승인함에 보이지 않는다. 카드를 닫고 다음 회차가 새 번호로 쓴다
  const 버스닫힘 = Boolean(r?.ok && r.duplicate) && !버스산것.includes(r.status);
  const 올림 = Boolean(r?.ok) && (r.channel === 'workspace' || r.item?.channel === 'workspace') && !버스닫힘;
  if (버스닫힘) {
    Object.assign(카드, { state: 'failed', result: 'BUS_CLOSED', closedAt: 때(now) });
    Object.assign(gi, { state: 'redraft', lastError: '같은 카드가 승인함에서 이미 끝나 있어 다음 회차에 새로 써요' });
  } else {
    gi.state = 올림 ? 'posted' : 'post-failed';
    if (!올림) gi.lastError = 오류글(r?.error || '승인함에 올리지 못했어요', 200);
  }
  원장쓰기(dir, 원장, { now });
  // 버스 토큰은 승인함 항목 id(act:<토큰>)다. 운영 승인함 반영을 그 카드가 실제로 판에 실렸는지로 확인하는 데 쓴다(12-13 GPT GC5)
  return { ok: 올림, fingerprint, ...(올림 && /^[0-9a-f]{10}$/.test(String(r?.token || '')) ? { token: r.token } : {}), duplicate: Boolean(r?.duplicate), superseded: r?.superseded || [], ...(올림 ? {} : { error: 버스닫힘 ? 'BUS_CLOSED' : 오류글(r?.error || 'POST_FAILED') }) };
}

/**
 * 새 초안 회차 → { candidates, drafted, reposted, skipped, failed } (메일 주소 없이 묶음열쇠 앞 16자만).
 *   묶음판단이 건너뛰라는 묶음(막힘, 거절, 승인함 대기, 쉬는 중)은 건너뛰고, 원장에 적고 못 올린 카드는 다시 쓰지 않고 그대로 다시 올린다.
 *   실행이 아니면(미리보기) 모델, 원장, 승인함을 하나도 건드리지 않고 후보만 센다.
 *   마감(벽시계 ms)까지 초안최소남은ms가 남지 않으면 새 묶음을 시작하지 않는다(예약 시간 제한에 걸려 원장을 못 남기고 끊기지 않게).
 *   시험 회차(시험행)는 앞 시험 카드의 대기, 거절, 쉼과 상관없이 늘 새로 쓴다(같은 기능 점검 문의로 다시 시험할 수 있게, 12-12 카본 A4).
 */
export async function 초안회차({ ws, items, 액션, 액션옵션 = {}, dir, 초안쓰기, now = Date.now(), 최대 = 3, 실행 = false, 시험행 = '', 마감 = Infinity, 시계 = Date.now, 견적설정 }) {
  const out = { candidates: [], drafted: [], reposted: [], skipped: [], failed: [] };
  // 이 회차가 본 문의 접수의 발송 기록. 카드에 적어 그 뒤에 새로 남은 기록만 남의 발송으로 보고(12-13 GPT GA1), 메일을 보낸 기록이 있는 닫힌 문의의 답을
  // 맥락에 싣는다(GA3). 못 읽으면 이번 회차는 카드를 쓰거나 올리지 않는다(미리보기는 후보만 보인다).
  // 문의 목록보다 먼저 읽는다. 이 기록에 든 메일은 목록에도 답장함과 보낸 답으로 보이고, 목록을 읽은 뒤 나간 메일은 올리기 전 다시 읽기가 잡는다
  // (목록과 기록 사이에 나간 메일을 읽지 못한 채 본 것으로 카드에 적지 않게, 12-14 GPT GC1)
  let 본기록 = null;
  try { 본기록 = await 발송기록(ws); } catch { 본기록 = null; }
  // 문의 목록을 못 읽으면 던지지 않고 이번 회차는 초안을 쓰지 않는다. 명령줄이 앞서 처리한 결정의 뒤 동기화와 결과 글을 마치고 실패로 알린다(13회차 카본 E1)
  let 목록;
  try { 목록 = items || await 문의목록(ws); } catch { out.listFailed = true; return out; }
  const 원장 = 원장읽기(dir);
  const 버스 = 버스읽기(액션, { ...액션옵션, 지금: now });
  // 회차 안에서 흐른 시간(벽시계). 쉬는 시각을 회차 시작(now)에 흐른 시간을 더해 잰다
  const 시작시계 = Number(시계()) || 0;
  let 쓴수 = 0;
  for (const g of 원장묶기(보낸행덧씌우기(목록, 원장), 원장, { 시험행 })) {
    const sig = 묶음서명(g);
    const gi = 원장.groups[g.refId] || {};
    const 표 = { ref: 짧게(g.refId), rows: g.rows.length, waitingHours: 기다린시간(g, now), ...(g.test ? { test: true } : {}) };
    // 초안을 못 쓰거나 카드에 못 실은 묶음은 실패를 세어 쉬게 한다(같은 까닭으로 회차마다 모델을 다시 부르지 않게).
    // 회차 시간이 모자라 멈춘 것은 실패로 세지 않고 다음 회차까지만 쉰다(그사이 다른 묶음이 먼저 돈다)
    const 쉬게 = (problems, { 시간부족 = false, 모델탓 = false } = {}) => {
      const 지금gi = 원장.groups[g.refId] || gi;
      const 앞 = 지금gi.signature === sig ? 지금gi : {};
      const 실패 = (Number(앞.failures) || 0) + (시간부족 ? 0 : 1);
      const 모델실패 = (Number(앞.modelFailures) || 0) + (모델탓 ? 1 : 0);
      const 바로 = 모델탓 && 모델실패 <= 바로다시;
      // 글 탓과 모델 탓은 따로 세어 길게 쉰다(모델이 두 번 못 답한 뒤 글이 처음 걸려도 두 시간부터 쉰다)
      const 길게 = 모델탓 ? 모델실패 - 바로다시 : 실패 - 모델실패;
      const 쉼 = 시간부족 || 바로 ? 20 * 분 : 실패쉼ms * Math.min(길게, 6);
      // 쉬는 시각은 실제로 멈춘 때부터 잰다(모델을 기다리다 회차 끝 무렵 멈추면 회차 시작부터 잰 쉼은 이미 지나 있다, 12-13 GPT GC10).
      // 바로 다시 쓸 묶음만 회차 시작부터 잰다. 회차는 30분마다 도니, 12분을 기다리다 멈췄어도 바로 다음 회차를 건너뛰지 않는다(12-26)
      const 멈춘때 = 바로 ? now : now + Math.max(0, (Number(시계()) || 0) - 시작시계);
      원장.groups[g.refId] = {
        ...지금gi, signature: sig, state: 'draft-failed', failures: 실패, modelFailures: 모델실패, nextTryAt: 때(멈춘때 + 쉼),
        lastError: 오류글(problems.length ? problems : ['까닭 모름']), updatedAt: 때(now),
      };
      원장쓰기(dir, 원장, { now });
    };
    // 올리기 직전에 문의를 새로 읽어 지금 묶음으로 다시 본다. 모델을 기다리거나 앞 묶음을 처리하는 사이 나갔는지 모르는 카드의 문의가 다시 열렸거나
    // 문의가 바뀌었으면 올리지 않고 다음 회차에 맡긴다(12-13 GPT GC3) → { group } 또는 { why }
    const 올리기전 = async () => {
      let 새목록;
      try { 새목록 = await 문의목록(ws); } catch { return { why: 'list' }; }
      const 새 = 원장묶기(보낸행덧씌우기(새목록, 원장), 원장, { 시험행 }).find((x) => x.refId === g.refId);
      if (!새 || 묶음서명(새) !== sig || 새.rows.some((r) => 행지문(r) !== 행지문(g.rows.find((x) => x.id === r.id)))) return { why: 'changed' };
      // 쓰는 사이 그 분의 문의가 100건을 넘었으면 올리지 않는다(승인해도 보내기가 100건 상한에 멈춘다, 12회차 카본 E)
      if (감시id(새).length > 100) return { why: 'too-many' };
      // 쓰는 사이 그 분의 다른 기록(답장함, 닫음)이 새로 생기거나 상태나 글이 바뀌었으면, 모델이 읽지 않은 문의를 본 것으로 카드에 적지 않게 새로 쓴다(11회차 GPT)
      // 사람이 지난 기록에 적은 답 초안 칸(replyDraft)도 본다. 맥락에 싣는 답 칸이 쓰는 사이 바뀐 초안을 올리지 않게 한다(12회차 GPT)
      const 기록꼴 = (x) => new Map((x.history || []).map((r) => [r.id, JSON.stringify([r.status, 행지문(r), String(r.replyDraft || '').trim()])]));
      const 앞꼴 = 기록꼴(g);
      const 새꼴 = 기록꼴(새);
      if (앞꼴.size !== 새꼴.size || [...새꼴].some(([id, v]) => 앞꼴.get(id) !== v)) return { why: 'changed' };
      if (!새.test && 막힌카드(원장, 새)) return { why: 'held' };
      // 쓰는 사이 그 분의 문의에 메일이 나갔으면(사람이 직접 보냄) 그 답을 읽지 못한 초안이니 올리지 않는다(12-13 GPT GA1)
      let 새기록;
      try { 새기록 = await 발송기록(ws); } catch { return { why: 'list' }; }
      // 처음 읽은 묶음과 다시 읽은 묶음의 문의를 모두 본다. 쓰는 사이 주소가 바뀌거나 지워져 묶음에서 빠진 문의(기능 점검 행 같은 기록 밖 문의)에
      // 나간 메일도 놓치지 않는다(12회차 카본 E)
      if ([...new Set([...감시id(g), ...감시id(새)])].some((id) => (새기록.get(id)?.at ?? null) !== (본기록?.get(id)?.at ?? null))) return { why: 'changed' };
      return { group: 새 };
    };
    const 판단 = 묶음판단({ g, 원장, 버스, now, 기록: 본기록 });
    if (판단.why) { out.skipped.push({ ...표, why: 판단.why, ...(판단.uncertain ? { uncertain: true } : {}) }); continue; }
    if (실행 && !본기록) { out.skipped.push({ ...표, why: 'list' }); continue; }
    // 남은 카드를 쓸 때 본 발송 기록과 이 회차의 기록이 다르면(그 뒤 그 분께 메일이 나감) 남은 초안은 그 답을 읽지 못했으니 다시 올리지 않고 새로 쓴다.
    // 본 기록이 없는 옛 카드도 새로 쓴다(12-13 카본 D4)
    const 낡음 = 판단.repost ? 남은카드낡음(판단.repost, g, 본기록) : false;
    const 낡은카드 = 낡음 === true;
    if (판단.repost && !낡은카드) {
      const 남은카드 = 판단.repost;
      // 발송 기록을 읽지 못한 미리보기는 다시 올릴지 새로 쓸지 모른다고 보인다(12-14 카본 D2)
      if (!실행) { out.candidates.push({ ...표, repost: 낡음 === null ? null : true }); continue; }
      const 다시봄 = await 올리기전();
      if (!다시봄.group) { out.skipped.push({ ...표, why: 다시봄.why }); continue; }
      const r = await 카드올리기({ group: 다시봄.group, draft: 남은카드.draft, review: 남은카드.review || null, dir, 원장, 액션, 액션옵션, now, 손초안: Boolean(남은카드.manual), n: 남은카드.n, 이전견적: 남은카드.quote, 본기록 });
      // 남은 초안이 지금 검사를 못 지나면(이름이 새로 드러남 같은) 다시 올리지 않고 다음 회차가 새로 쓰게 한다
      if (!r.ok && r.쓰기전) { 원장.groups[g.refId] = { ...(원장.groups[g.refId] || gi), state: 'redraft', lastError: 오류글(r.error), updatedAt: 때(now) }; 원장쓰기(dir, 원장, { now }); }
      (r.ok ? out.reposted : out.failed).push({ ...표, ...(r.ok ? (r.token ? { token: r.token } : {}) : { why: [오류글(r.error)] }) });
      continue;
    }
    if (쓴수 >= 최대) { out.skipped.push({ ...표, why: 'limit' }); continue; }
    if (실행 && 마감 - 시계() < 초안최소남은ms) { out.skipped.push({ ...표, why: 'time' }); continue; }
    out.candidates.push(표);
    // 미리보기도 쓸 수를 센다(--최대가 실제 실행과 같은 후보만 보이게, 12-13 GPT GC11)
    쓴수++;
    if (!실행) continue;
    // 초안쓰기도 이 회차의 시계로 마감을 잰다(가상 시계로 시험할 때 회차와 초안쓰기가 남은 시간을 다르게 보지 않게, 12-13 GPT C1)
    const 대상 = 견적대상(g);
    const 맥락 = 맥락만들기(g, { now, 보낸기록들: 본기록 });
    if (대상.length) 맥락.견적안내 = 견적안내(대상);
    const 세가지 = 세가지안내(g);
    if (세가지) 맥락.세가지안내 = 세가지;
    // 가게 한 장은 그 한 장과, 나머지는 우리가 정해 둔 값과 조건에 견준다
    const 더검사 = (d) => (세가지 ? 세가지검사(d, g, 맥락) : 정한것대조(d, 맥락));
    const 온전함 = 마감 - 시계() >= 온전한회차ms;
    const r = await 초안쓰기(맥락, { 이름들: 손님이름들([...g.rows, ...g.history]), 마감, 시계, 더검사, ...(세가지 ? { 한번한도ms: 세가지한도ms } : 말검사필요(맥락.답장말짐작) ? { 한번한도ms: 다른말한도ms } : {}) });
    if (!r?.ok) {
      const 늦음 = Boolean(r?.시간부족) && 온전함;
      쉬게(r?.problems || [], { 시간부족: Boolean(r?.시간부족) && !늦음, 모델탓: Boolean(r?.modelError || r?.검사못함) || 늦음 });
      out.failed.push({ ...표, why: (r?.problems || []).slice(0, 3).map((x) => 오류글(x, 200)) });
      continue;
    }
    // 초안과 말 검사가 끝나야 단가를 읽고, 그 사이 바뀐 문의라면 PDF도 남기지 않는다.
    const 산출 = 대상.length && !권리경고(r.draft) && (운영원장인가(dir) || 견적설정?.folder)
      ? 견적준비(대상, sig, now, { 제한ms: Math.min(120_000, Math.max(35_000, 마감 - 시계())), ...견적설정 }) : null;
    const 다시봄 = await 올리기전();
    if (!다시봄.group) { out.skipped.push({ ...표, why: 다시봄.why }); continue; }
    if (산출 && JSON.stringify(견적대상(다시봄.group)) !== JSON.stringify(대상)) {
      out.skipped.push({ ...표, why: 'changed' }); continue;
    }
    const c = await 카드올리기({ group: 다시봄.group, draft: r.draft, 견적: 산출, review: r.review || null, dir, 원장, 액션, 액션옵션, now, 본기록 });
    if (!c.ok && c.쓰기전 && !c.막힘 && !c.번호겹침) 쉬게([String(c.error)]);
    (c.ok ? out.drafted : out.failed).push({ ...표, language: r.draft.language, verdict: r.review?.verdict || null, ...(c.ok ? (c.token ? { token: c.token } : {}) : { why: [오류글(c.error)] }) });
  }
  return out;
}

/**
 * 사람이 초안을 고쳐 직접 보낸 답장이면 실제로 나간 글을 처음 초안 곁(c.sentByHand)에 적는다(2026-12-25). 처음 초안(c.draft)은 덮지 않는다.
 * 카드를 쓴 뒤부터 서버가 카드를 닫은 때(닫은때)까지의 발송 기록 가운데 가장 나중 것이 그 메일이다. 그 뒤에 나간 메일은 이 초안을 고친 글이 아니다.
 * 답 칸은 서버가 답변 완료로 바꾸며 나간 글로 갈아 둔 문의의 것만 읽는다. 상태를 바꾸지 못한 문의의 답 칸에는 다른 사람이 적던 글이 있을 수 있다.
 * 보낸 뒤 그 칸에 다음 글을 저장만 해 두었을 수도 있어, 서버가 남긴 나간 글의 지문과 맞을 때만 쓴다. 맞지 않으면 처음 초안이 그대로 나갔는지를 같은 지문으로 본다(12-26).
 * 이 원장에는 이름을 적지 않으니 그 분이 남긴 모든 문의에서 찾은 이름과 연락처를 가려 적는다 → 나간 글이 초안 그대로면 '그대로', 고친 글이면 '고침',
 * 적지 못했으면 ''(못 적어도 답장은 나갔고 카드는 닫혔다)
 */
async function 나간글적기(c, ws, 닫은때) {
  try {
    const 기록 = await 발송기록(ws);
    const 그분 = (await 문의목록(ws)).filter((r) => 묶음열쇠(r.email) === c.refId);
    const 끝 = Date.parse(닫은때 || '');
    const 나간 = 그분.filter((r) => (c.rowIds || []).includes(r.id) && ['replied', 'closed'].includes(r.status) && String(r.replyDraft || '').trim()
      && 기록.has(r.id) && !(기록.get(r.id).at > 끝) && 남의발송(c, r, 기록)).sort((가, 나) => 기록.get(나.id).at - 기록.get(가.id).at)[0];
    if (!나간) return '';
    // 발송 기록의 제목은 앞 120자까지다. 적힌 제목으로 맞지 않으면 처음 제목 전체로 한 번 더 견준다(서버는 겹친 빈칸을 한 칸으로 줄여 보낸다)
    const { at, subject: 적힌제목, print } = 기록.get(나간.id), 본문 = String(나간.replyDraft), 처음제목 = String(c.draft?.subject || '').replace(/\s+/g, ' ').trim();
    const 맞나 = (제목, 글) => crypto.createHash('sha256').update(`${제목}\0${글}`).digest('hex').slice(0, 12) === print;
    const 제목 = print ? [적힌제목, 처음제목].find((s) => 맞나(s, 본문)) : 제목꼴(처음제목) === 적힌제목 ? 처음제목 : 적힌제목;
    const 글 = 제목 ? { subject: 제목, body: 본문 } : 맞나(처음제목, c.draft?.body) ? { subject: 처음제목, body: c.draft.body } : null;
    if (!글) return '';
    const 가림글 = (s, 최대) => 손님글다듬기(s, 최대, 손님이름들(그분)).trim();
    c.sentByHand = { at: new Date(at).toISOString(), subject: 가림글(글.subject, 200), body: 가림글(글.body, 6000) };
    return c.sentByHand.subject === 가림글(처음제목, 200) && c.sentByHand.body === 가림글(c.draft?.body, 6000) ? '그대로' : '고침';
  } catch { return ''; }
}

/** 결정 회차 → { sent, rejected, skipped, failed, retry, reconciled }. 거절을 먼저 정리하고, 앞 회차가 남긴 일을 맞춘 뒤 승인을 보낸다 */
export async function 결정회차({ ws, 액션, 액션옵션 = {}, dir, now = Date.now() }) {
  const out = { sent: [], rejected: [], skipped: [], failed: [], retry: [], reconciled: 0, unmoved: 0, stuck: [], held: [], newHeld: 0, overwrote: 0, badCards: 0, unchecked: 0 };
  const 시각옵션 = { ...액션옵션, 지금: now };
  const 원장 = 원장읽기(dir);
  const 저장 = () => 원장쓰기(dir, 원장, { now });

  // 보내지 않기: 수명 표대로 대기 카드를 거절로 닫고, 그 묶음의 지금 카드일 때만 거절 서명을 묶음에 적는다
  // (뒤에 손초안이나 새 카드가 올라왔으면 옛 거절이 새 카드의 묶음을 막지 않게, 12-13 GPT GB6, 카본 B3)
  for (const it of 액션.거절목록(종류, 시각옵션)) {
    const 클레임 = 액션.거절클레임(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, ...시각옵션 });
    if (!클레임?.ok) continue;
    const c = 원장.cards[it.fingerprint];
    // 서버가 「직접 보냄」으로 닫은 카드(ops-approvals.mjs closeByHand)는 답이 이미 나갔다. 보내지 말라는 뜻이 아니므로 거절로 기억하지 않는다.
    // 거절로 적으면 함께 답하지 않고 남은 문의나 다시 연 문의에 새 초안이 올라오지 않는다
    const 직접 = it.feedback === sentByHand;
    if (c && c.refId === it.refId) {
      const 판 = 수명판정({ 카드: c, 버스: 'done_rejected', 지금카드: 원장.groups[c.refId]?.fingerprint === it.fingerprint });
      if (판.상태) 판적용(원장, it.fingerprint, c, 직접 ? { ...판, 거절기록: false } : 판, now);
    }
    저장();
    const 적음 = 직접 && c?.refId === it.refId ? await 나간글적기(c, ws, it.decidedAt) : '';
    if (적음) 저장();
    await 액션.실행완료(it.token, { execId: 클레임.execId, status: 'done_rejected', summary: JSON.stringify({ code: 'REJECTED' }),
      replyText: 적음 === '그대로' ? '이 초안을 그대로 보내셨어요.' : 직접 ? '직접 보내신 답장이에요. ' + (적음 ? '이 초안은 보내지 않고 닫았어요.' : '이 초안은 닫았어요.') : '보내지 않았어요. 같은 문의로는 다시 묻지 않고, 새 문의가 오면 새 초안을 올릴게요.', ...액션옵션 });
    out.rejected.push({ ref: 짧게(it.refId), ...(직접 ? { byHand: true, kept: Boolean(적음) } : {}) });
  }

  // 앞 회차가 남긴 일을 맞추며 다른 초안이 새로 적힌 함께 답한 문의를 찾으면 그 수를 둔다(승인함 결과 글이 없는 복구 길이라 회차를 실패로 알린다, 12-14 Fable 설계 검토 4-3)
  const 맞춤 = await 앞일맞추기({ ws, 원장, 저장, now, 액션, 시각옵션 });
  out.reconciled = 맞춤.n;
  out.newHeld = 맞춤.새로쥠;
  // 사람 초안이 보낸 본문으로 바뀐 카드와 열쇠가 맞지 않아 건드리지 않은 카드는 회차를 실패로도 알린다(12회차 GPT)
  out.overwrote = 맞춤.덮음;
  out.badCards = 맞춤.틀린카드;

  for (const it of 액션.승인목록(종류, 시각옵션)) {
    const 클레임 = 액션.실행클레임(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, ...시각옵션 });
    if (!클레임?.ok) continue;
    const 표 = { ref: 짧게(it.refId) };
    const c = 원장.cards[it.fingerprint];
    // 앞 회차가 보내기 요청을 낸 채 끊겼다(결과를 남기지 못함): 그 요청이 나갔을 수 있다
    if (c?.inFlight) { c.maybeSent = true; c.inFlight = false; 저장(); }
    const 마감 = async (status, code, 글, 카드상태 = null) => {
      if (c && 카드상태) {
        c.state = 카드상태; c.closedAt = 때(now); c.result = code;
        if (카드상태 === 'uncertain') { c.maybeSent = true; c.inFlight = false; }
        저장();
      }
      await 액션.실행완료(it.token, { execId: 클레임.execId, status, summary: JSON.stringify({ code }), error: status === 'failed' ? code : '', replyText: 글, ...액션옵션 });
      (status === 'done' ? (code === 'SENT' ? out.sent : out.skipped) : out.failed).push({ ...표, code });
    };
    // 다시 쓰게: 이 카드가 그 묶음의 마지막 카드면 다음 초안 회차가 같은 서명으로도 새로 쓴다
    const 다시쓰게 = () => { const gi = 원장.groups[it.refId]; if (gi && gi.fingerprint === it.fingerprint) { gi.state = 'redraft'; gi.updatedAt = 때(now); } };
    // 멈춤: 보내지 않고 카드를 닫는다. 앞 시도가 나갔을 수 있으면(maybeSent) 나갔는지 모름으로 두고 그 행이 답할 문의인 동안 그 분께 새 초안을 막는다.
    //   아니면 묶음을 다시 쓰게 한다(같은 서명으로 돌아와도 새 카드가 올라오게, 12-12 GPT GA6)
    const 멈춤 = async (code, 글) => {
      if (c?.maybeSent) { await 마감('failed', 'UNCERTAIN', 모름글, 'uncertain'); return; }
      다시쓰게();
      await 마감('failed', code, 글, c ? 'failed' : null);
    };
    const 재시도 = async (code, 끝글) => {
      const 틀 = 재시도틀[code] || 재시도틀.기본;
      if ((Number(it.retryCount) || 0) + 1 >= 틀.상한) { await 멈춤(code, 끝글); return; }
      액션.실행재시도(it.token, { execId: 클레임.execId, error: code, maxRetries: 틀.상한, retryDelayMs: 틀.간격, ...시각옵션 });
      out.retry.push({ ...표, code });
    };

    if (!c || c.refId !== it.refId || !카드맞음(it.fingerprint, c)) {
      다시쓰게(); 저장();
      await 마감('failed', 'DRAFT_MISSING', '이 PC의 초안 기록이 승인하신 카드와 맞지 않아 보내지 않았어요. 다음 회차에 다시 써서 올릴게요.');
      continue;
    }
    if (c.test) { await 마감('done', 'TEST', '시험 문의라 메일은 보내지 않았어요. 문의 상태도 그대로 두었어요.', 'skipped'); continue; }
    if (c.quote && (!/^[0-9a-f-]{36}$/.test(it.decisionId || '') || c.test || !카드맞음(it.fingerprint, {...c,quote:it.meta?.quote}))) {
      await 멈춤('QUOTE_CHANGED', '승인한 견적과 일치하지 않아 보내지 않았어요.');
      continue;
    }
    // 수명 표의 머리 검사: 승인함에서 기다리던 그 묶음의 지금 카드나 보내던 카드만 보낸다(이 카드 뒤에 같은 분께 새 초안을 올렸으면 옛 카드는 보내지 않는다, 12-12 GPT GA11)
    const 판 = 수명판정({ 카드: c, 버스: 'executing', 지금카드: 원장.groups[c.refId]?.fingerprint === it.fingerprint });
    if (!판.보내기) {
      if (판.까닭 === 'SENT_EARLIER') await 마감('done', 'SENT_EARLIER', ['이 답장은 앞선 시도에서 이미 나가 다시 보내지 않았어요.', ...못옮김글(c.unmoved?.length || 0), ...쥔행글(c.held?.length || 0), ...덮음글(c)].join(' '));
      else if (판.까닭 === 'UNCERTAIN') await 마감('failed', 'UNCERTAIN', 모름글);
      else if (판.까닭 === 'SUPERSEDED') await 마감('failed', 'SUPERSEDED', '이 카드 뒤에 같은 분께 새 초안을 올려 옛 카드는 보내지 않았어요. 승인함의 새 카드를 봐 주세요.', 판.상태);
      else await 마감('failed', 'CLOSED', '이 카드는 앞서 정리되어 보내지 않았어요.');
      continue;
    }
    // 운영 승인함에 이 제목과 본문이 본문 끝 표시까지 다 보인 카드를, 운영 승인함에서 승인한 것만 보낸다(12-12 GPT GA7 · GA8 · GA13 · GA15).
    // 승인함이 보인 글은 카드 글이 승인 동기화의 모습(가림, 4,500자 한도)을 거친 글이다(카본 A7)
    if (it.channel !== 'workspace' || it.decidedSource !== 'workspace' || !승인함보임(String(it.displayText || '')).includes(c.quote ? 필수글(c.draft).replace(본문끝,quoteBodyEnd) : 필수글(c.draft))) {
      await 멈춤('NOT_SHOWN', '운영 승인함에서 이 답장 전체를 보고 승인한 카드가 아니라 보내지 않았어요. 다음 회차에 다시 올릴게요.');
      continue;
    }
    // 카드마다 목록과 발송 기록을 새로 읽는다(앞 카드를 처리하는 사이 같은 분의 새 문의가 들어올 수 있다, 12-12 GPT GA5).
    // 발송 기록을 못 읽으면 나간 흔적을 확인할 수 없으니 보내지 않고 다시 시도한다(12-13 GPT GC1)
    let 목록; let 기록;
    try { 목록 = await 문의목록(ws); 기록 = await 발송기록(ws); } catch {
      await 재시도('LIST_FAILED', '문의 목록이나 발송 기록을 여러 번 읽지 못해 보내지 못했어요. 문의 접수 화면에서 직접 확인해 주세요.');
      continue;
    }
    const 행표 = new Map(목록.map((r) => [r.id, r]));
    // 이 본문이 이미 나갔다(앞 시도의 응답만 잃었거나 같은 글을 직접 보냄): 다시 보내지 않고, 아직 답장 대상이며 글이 그대로인 행만 답장함으로 옮긴다
    if (보낸흔적(c, 행표, 기록)) {
      보냄적기(c, 행표, { now, sentAt: 기록때(기록, c.sendRowId) });
      out.overwrote += 덮음적기(c, true); 저장();
      const { 못, 쥠 } = await 남은행옮기기(c, 행표, ws, 저장);
      // 사람이 다른 초안을 적어 두어 덮지 않은 행은 결과 글과 함께 회차 실패로도 알린다(12회차 GPT)
      out.newHeld += 쥠;
      await 마감('done', 'SENT_EARLIER', ['이 답장은 앞선 시도에서 이미 나가 다시 보내지 않았어요.', ...못옮김글(못), ...쥔행글(쥠), ...덮음글(c)].join(' '));
      continue;
    }
    // 견적은 응답을 잃은 뒤에 승인을 다시 쓰지 않는다. 발송 흔적이 불분명하면 같은 문의가 섞인 새 초안도 막는다.
    if (c.quote && c.maybeSent) { await 마감('failed', 'UNCERTAIN', 모름글, 'uncertain'); continue; }
    // 나갔을 수 있는 카드의 보낸 행에 첫 시도 뒤 이 제목의 발송 기록이 있는데 흔적이 아니면, 그 행이 우리 시도 때 번호 그대로일 때(보내기가 행을
    // 고치지 못한 채 응답을 잃음)만 같은 행에 같은 글로 다시 보낸다(중계 열쇠가 같아 두 번 나가지 않는다, 12-13 GPT GB4). 시도 뒤에 행이 고쳐졌으면
    // 우리 메일인지 사람이 같은 제목으로 보낸 다른 답인지 가를 수 없고, 다시 보내면 두 통이 될 수 있으니 보내지 않고 나갔는지 모름으로 둔다(12-13 GPT GA6)
    const 보낸행기록 = 기록.get(c.sendRowId);
    if (c.maybeSent && 시도뒤기록(c, 보낸행기록) && !시도때그대로(c, 행표.get(c.sendRowId))) { await 멈춤('UNSURE_RECORD', 모름글); continue; }
    const 지금행 = c.rowIds.map((id) => 행표.get(id));
    if (지금행.some((r) => !r)) { await 멈춤('ROW_MISSING', '문의 기록 일부가 없어져 보내지 않았어요.'); continue; }
    if (지금행.some((r) => 묶음열쇠(r.email) !== c.refId)) { await 멈춤('EMAIL_CHANGED', '문의의 메일 주소가 달라져 보내지 않았어요. 다시 확인해 새 초안을 올릴게요.'); continue; }
    const 남은 = 지금행.filter((r) => 답할상태.includes(r.status));
    if (!c.quote && 남은.some(견적상품)) {
      await 멈춤('QUOTE_REQUIRED', '금액과 견적서가 없는 예전 카드여서 발송하지 않았어요. 새 견적을 확인해 주세요.');
      continue;
    }
    if (!남은.length) {
      if (c.maybeSent) { await 멈춤('ALREADY_REPLIED', '그사이 답장했거나 닫은 문의라 보내지 않았어요.'); continue; }
      await 마감('done', 'ALREADY_REPLIED', '그사이 답장했거나 닫은 문의라 보내지 않았어요.', 'skipped');
      continue;
    }
    // 지금도 답장 대상인지 초안 회차와 같은 눈으로 다시 본다(아래 검사들이 쓴다)
    const 지금묶음 = 원장묶기(보낸행덧씌우기(목록, 원장), 원장).find((g) => g.refId === c.refId);
    // 같은 분께 보내던 다른 카드가 있거나, 나갔는지 모르는 다른 카드가 이 카드의 행이나 그 분의 지금 답할 행과 겹치면 보내지 않는다
    // (목록을 읽은 뒤 지금 행으로 본다, 12-13 가)
    if (막힌카드(원장, { refId: c.refId, rows: [...남은, ...(지금묶음?.rows || [])] }, it.fingerprint)) { await 멈춤('HELD', '같은 분께 보내던 다른 답장이 나갔는지 아직 확인하지 못해 이 카드는 보내지 않았어요.'); continue; }
    // 일부에 다른 답장이 나갔으면 두 통이 되지 않게 멈춘다. 남은 문의는 그 답장까지 읽고 다시 쓴다. 닫기만 한 행은 빼고 보내되,
    // 이 카드를 만든 뒤 우리 시도가 아닌 발송 기록이 남은 행은 사람이 따로 답을 보내고 닫은 것으로 본다(12-13 GPT GC3)
    if (지금행.some((r) => r.status === 'replied' || 남의발송(c, r, 기록)) || 다른문의발송(c, 지금묶음, 기록)) { await 멈춤('PARTLY_REPLIED', '그사이 이 분께 다른 답장이 나가 보내지 않았어요. 남은 문의는 그 답장까지 읽고 새 초안을 올릴게요.'); continue; }
    // 카드를 쓴 뒤 들어온 그 분의 문의가 이미 답장함이나 닫음이거나, 카드를 쓸 때 본 그 분의 다른 문의가 그 뒤 답장함이나 닫음으로 바뀌었으면
    // 사람이 다른 길로 답했을 수 있으니 그 문의까지 읽고 다시 쓴다(12-13 카본 D2, 12회차 카본 E)
    if (다른문의닫힘(c, 지금묶음)) { await 멈춤('OTHER_CLOSED', '그사이 이 분의 다른 문의가 답장함이나 닫음으로 바뀌어 보내지 않았어요. 그 문의까지 읽고 새 초안을 올릴게요.'); continue; }
    // 개인정보 요청이 들어왔거나 분류가 바뀐 행이 있으면 멈춘다(12-12 GPT GA4)
    if (!지금묶음 || 남은.some((r) => !지금묶음.rows.some((x) => x.id === r.id))) {
      await 멈춤('NOT_ANSWERABLE', '그사이 개인정보 요청이 들어왔거나 답장 대상이 아니게 된 문의가 있어 보내지 않았어요. 문의 접수에서 직접 확인해 주세요.');
      continue;
    }
    if (지금묶음.rows.some((r) => !c.rowIds.includes(r.id))) { await 멈춤('NEW_INQUIRY', '그사이 같은 분의 문의가 더 들어와 보내지 않았어요. 새 문의까지 담아 다시 써서 올릴게요.'); continue; }
    // 답할 상태에서 벗어난(닫은) 행도 카드를 쓸 때 본 글 그대로여야 한다. 글이나 주소를 고친 뒤 메일 없이 닫은 행이 섞인 카드는 고치기 전 글로 쓴
    // 본문이라 보내지 않고 새로 쓴다. 상태와 분류만 바뀐 행은 그대로 빼고 보낸다(12-14 GPT GD1)
    const 닫은행바뀜 = 지금행.some((r) => !답할상태.includes(r.status)
      && !(c.rowTexts && typeof c.rowTexts === 'object' && Object.hasOwn(c.rowTexts, r.id) ? c.rowTexts[r.id] === 행글지문(r) : c.rowSigs?.[r.id] === 행지문(r)));
    if (닫은행바뀜 || 남은.some((r) => c.rowSigs?.[r.id] !== 행지문(r))) { await 멈춤('ROW_CHANGED', '그사이 문의 글이나 분류가 바뀌어 보내지 않았어요. 바뀐 내용으로 새 초안을 올릴게요.'); continue; }
    // 보낼 행: 앞서 보내기를 시작한 행이 있으면 그 행에만 보낸다. 나갔을 수도 있는 시도가 있었으면 다른 행으로 바꾸지 않는다(12-12 GPT GA2, 카본 A3)
    // 카드의 문의마다 번호가 있어야 서버가 줄에 선 뒤 바뀐 문의를 가른다. 번호가 없는 문의가 섞이면 보내지 않는다(12-14 Fable 설계 검토 4-4).
    // 카드 밖 그 분의 다른 문의(지켜볼 문의)도 같다. 번호 없는 문의를 확인 값에서 조용히 빼고 보내지 않는다(14회차 GPT)
    const 감시행 = 감시id(지금묶음).map((id) => 행표.get(id)).filter(Boolean);
    if ([...지금행, ...감시행].some((r) => !Number.isSafeInteger(r.revision))) { await 멈춤('NO_REVISION', '문의 기록의 번호를 읽지 못해 보내지 않았어요. 문의 접수 화면에서 직접 확인해 주세요.'); continue; }
    const 고정 = 남은.find((r) => r.id === c.sendRowId);
    // 새로 고를 때는 사람이 적어 둔 답 초안이 없는 행을 먼저 고른다. 보낸 행의 답 칸은 서버가 보낸 본문으로 바꾸기 때문이다. 나갔을 수 있는 시도가 없으면
    // 앞서 고른 행에 그사이 사람이 초안을 적었을 때도 다시 고른다(12-14 Fable 설계 검토 4-1)
    const 선택가능 = 남은.filter(row=>!답장언어문제({rows:[row]},c.draft));
    const 고를 = 선택가능.filter((r) => !사람초안(r, c.draft.body));
    const 후보 = 고를.length ? 고를 : 선택가능;
    // 앞서 고른 행은 사람 초안이 없을 때만 다시 쓴다. 모든 행에 사람 초안이 있으면 앞서 고른 행이 아니라 대표 행으로 보낸다(13회차 GPT)
    const 첫 = c.maybeSent ? 고정 : ((고정 && 고를.includes(고정) && 후보.includes(고정) ? 고정 : null) || 후보.find((r) => r.id === c.primaryId) || 대표행(후보));
    const 보낸행초안 = Boolean(첫) && 사람초안(첫, c.draft.body);
    if (!첫 && !c.maybeSent && !후보.length) { await 멈춤('LANGUAGE_REVIEW','답장 언어가 일치하는 문의를 찾지 못했습니다.'); continue; }
    if (!첫) { await 멈춤('SEND_ROW_GONE', '보낼 문의를 찾지 못해 보내지 않았어요.'); continue; }
    // 나갔을 수 있는 시도 뒤 보낼 행에 사람이 새로 답 초안을 적었으면 다시 보내지 않는다. 다른 행으로 바꾸면 두 통이 될 수 있고, 같은 행에 다시 보내면
    // 그 초안을 보낸 본문으로 덮는다. 나갔는지 모름으로 두고 사람이 확인하게 한다(13회차 GPT)
    if (c.maybeSent && 보낸행초안 && c.sendRowHadDraft === false) {
      await 마감('failed', 'UNCERTAIN', `${모름글} 그사이 보낼 문의에 사람이 다른 답 초안을 적어 다시 보내지 않았어요.`, 'uncertain');
      continue;
    }
    // 첫 시도 때는 모든 문의에 사람 초안이 있어 사람 초안이 있는 행으로 보냈는데 그사이 다른 문의의 사람 초안이 지워졌으면, 덮기 예외(모든 문의에
    // 사람 초안)가 더는 맞지 않는다. 나갔을 수 있는 시도라 다른 행으로 바꾸지도 못하니 다시 보내지 않고 나갔는지 모름으로 둔다(14회차 GPT)
    if (c.maybeSent && 보낸행초안 && c.sendRowHadDraft === true && 고를.length > 0) {
      await 마감('failed', 'UNCERTAIN', `${모름글} 그사이 함께 답할 문의의 답 초안이 바뀌어 다시 보내지 않았어요.`, 'uncertain');
      continue;
    }
    // 그 행의 사람 초안을 그사이 사람이 새로 고쳤어도 다시 보내지 않는다. 같은 행에 다시 보내면 첫 시도 뒤 새로 적은 사람 초안을 보낸 본문으로 덮는다.
    // 첫 시도 때 그 행의 답 초안 지문을 적어 두고 견준다(그 지문이 없는 옛 카드는 견주지 않는다, 14회차 카본 F2)
    if (c.maybeSent && 보낸행초안 && c.sendRowHadDraft === true && typeof c.sendRowDraftSig === 'string' && c.sendRowDraftSig !== 초안지문(첫)) {
      await 마감('failed', 'UNCERTAIN', `${모름글} 그사이 보낼 문의의 답 초안이 바뀌어 다시 보내지 않았어요.`, 'uncertain');
      continue;
    }
    // 나갔을 수 있는 첫 보내기 시도의 때는 한 번만 적는다(나간 흔적의 잣대, 12-13 GPT GC1). 카드 문의들의 답 초안 지문은 처음 시도 때 한 번만 적는다
    // (옮기기가 그 뒤 사람이 고친 초안을 덮지 않는 잣대, 12-13 GPT GC2)
    if (답장언어문제({rows:[첫]},c.draft) || 답장언어문제(지금묶음,c.draft)) {
      await 멈춤('LANGUAGE_REVIEW','문의와 답장 언어를 확인해야 해서 발송을 보류했습니다.'); continue;
    }
    if (!c.sendAttemptedAt) c.sendAttemptedAt = 때(now);
    // 사람이 적어 둔 답 초안이 있는 행은 지문을 적지 않는다. 그 행은 옮기지 않고 사람이 쥔 행으로 남아 결과 글로 알린다(12-14 Fable 설계 검토 4-1)
    if (!c.sendDrafts) c.sendDrafts = Object.fromEntries(c.rowIds.filter((id) => !사람초안(행표.get(id), c.draft.body)).map((id) => [id, 초안지문(행표.get(id))]));
    c.state = 'sending'; c.sendRowId = 첫.id; c.inFlight = true;
    // 이번 시도에 주는 행 번호를 보내기 전에 적는다(나간 흔적과 다시 보내기의 잣대, 12-13 GPT GA3 · GA6)
    const 새번호 = Number.isSafeInteger(첫.revision) && !시도번호들(c, 첫.id).includes(첫.revision);
    if (Number.isSafeInteger(첫.revision)) {
      const 앞 = c.sendRevisions && typeof c.sendRevisions === 'object' && !Array.isArray(c.sendRevisions) ? c.sendRevisions : {};
      c.sendRevisions = { ...앞, [첫.id]: [...new Set([...시도번호들(c, 첫.id), 첫.revision])].slice(-20) };
    }
    // 이번 시도가 나가지 않았음이 확정되면(보내기 전 거절, 중계 꺼짐) 이번 시도에 새로 준 행 번호를 지우고, 나갔을 수 있는 시도가 없는 카드는 시도 때도 지운다.
    // 시도 표시가 나갔을 수 있는 시도의 것만 남아, 그 뒤 사람이 같은 행에 보낸 메일이나 같은 번호로 남은 행을 우리 시도의 것으로 읽지 않는다(12-13 카본 D3)
    const 안나감 = () => {
      if (새번호) {
        const 남길 = 시도번호들(c, 첫.id).filter((x) => x !== 첫.revision);
        const { [첫.id]: _뺌, ...나머지 } = c.sendRevisions;
        c.sendRevisions = 남길.length ? { ...나머지, [첫.id]: 남길 } : 나머지;
      }
      // 나갔을 수 있는 시도가 없는 카드는 답 초안 지문도 지운다. 다음 시도가 그때의 답 칸으로 쥘 행과 옮길 행을 다시 정한다(12회차 카본 E)
      if (!c.maybeSent) { delete c.sendAttemptedAt; delete c.sendDrafts; }
    };
    // 이 분의 문의마다 마지막으로 읽은 발송 기록을 함께 보낸다. 서버는 같은 분께 가는 보내기를 한 줄로 세우고, 줄에 선 뒤 그 기록이 하나라도 바뀌었으면
    // (사람이 다른 문의로 먼저 답장함) 보내기 전에 409로 거절한다. 마지막으로 읽은 뒤 보내기까지의 틈에 두 통이 나가지 않게 한다(12-14 GPT GD2)
    const 본쪽 = c.sendSeen && typeof c.sendSeen === 'object' ? Object.keys(c.sendSeen) : [];
    const 그분id = [...new Set([...c.rowIds, ...본쪽, ...감시id(지금묶음)])];
    // 서버가 받는 확인 값은 100건까지다. 넘으면 일부 문의의 기록을 확인하지 못한 채 보내게 되니 보내지 않는다(초안 회차도 그런 분은 쓰지 않는다, 11회차 GPT)
    if (그분id.length > 100) {
      안나감(); c.inFlight = false; 저장();
      if (c.maybeSent) await 마감('failed', 'UNCERTAIN', 모름글, 'uncertain');
      else await 마감('failed', 'TOO_MANY', '이 분의 문의가 100건을 넘어 자동으로 보내지 않았어요. 문의 접수에서 직접 답장해 주세요.', 'failed');
      continue;
    }
    const expectSent = Object.fromEntries(그분id.map((id) => [id, 기록.get(id)?.at ?? null]));
    // 이 카드의 모든 문의의 번호도 함께 보낸다. 서버는 받는 분의 줄에 선 뒤 그 번호가 하나라도 바뀌었으면(목록을 읽은 뒤 사람이 함께 답할 다른 문의를
    // 고치거나 닫음) 보내지 않고 409로 돌려보낸다. 대표 행 말고 다른 행의 변화도 보내기 직전까지 막는다(11회차 GPT)
    // 카드 밖 그 분의 다른 문의(지켜볼 문의) 번호도 함께 보낸다. 다른 문의가 닫혔는지 본 뒤 보내기까지의 틈에 사람이 그 문의를 닫거나 고쳐도
    // 서버가 줄에 선 뒤 409로 돌려보낸다(13회차 GPT)
    const 확인행 = [...new Set([...c.rowIds, ...감시id(지금묶음)])].map((id) => 행표.get(id)).filter((r) => r && Number.isSafeInteger(r.revision));
    const expectRevisions = Object.fromEntries(확인행.map((r) => [r.id, r.revision]));
    // 사람이 적어 둔 답 초안이 있는 행으로 보내는지 보내기 전에 적는다(응답을 잃은 뒤 흔적으로 보냄을 적는 길에서도 그 초안이 바뀐 것을 알리게).
    // 나갔을 수 있는 앞 시도가 있으면 그때 적은 값을 둔다. 그 시도가 나갔으면 지금 답 칸은 이미 보낸 본문이다(12회차 GPT)
    if (!c.maybeSent || typeof c.sendRowHadDraft !== 'boolean') {
      c.sendRowHadDraft = 보낸행초안;
      // 사람 초안이 있는 행으로 보낼 때는 그 초안의 지문도 적는다(나갔는지 모르는 재시도 사이 사람이 그 초안을 고쳤는지 보는 잣대, 14회차 카본 F2)
      c.sendRowDraftSig = 보낸행초안 ? 초안지문(첫) : null;
    }
    저장();
    let 답;
    try {
      const route = c.quote ? 'send-quote-reply' : 'send-reply';
      const approval = c.quote ? {quoteApproval:{decisionId:it.decisionId, fingerprint:it.fingerprint, rowIds:c.rowIds}} : {};
      답 = await ws.post(`/api/website-inquiries/${encodeURIComponent(첫.id)}/${route}`, { subject: c.draft.subject, body: c.draft.body, confirmSend: true, revision: 첫.revision, expectSent, expectRevisions, ...approval });
    } catch (e) {
      const s = Number(e?.status) || 0;
      c.inFlight = false;
      // 400, 403, 404, 409는 서버가 보내기 전에 거절한 것이다(이번 시도는 나가지 않았다)
      if ([400, 403, 404, 409].includes(s)) 안나감();
      if (s === 409) {
        저장();
        // 앞 시도가 나갔을 수 있으면 다음 시도가 나간 흔적부터 다시 본다
        if (c.maybeSent) { await 재시도('CHANGED', 모름글); continue; }
        // 서버가 줄에 선 뒤 이 분의 발송 기록이 우리가 마지막으로 읽은 것과 달라 거절했다(그사이 이 분께 다른 답장이 나감, 12-14 GPT GD2)
        // 회사 서버의 일반 오류 응답은 SYNK_로 시작하는 코드만 싣는다(crm-hub.mjs sendInquiryReply의 그사이 발송 거절)
        if (e?.data?.code === 'SYNK_INQUIRY_SENT_MEANWHILE') { await 멈춤('PARTLY_REPLIED', '그사이 이 분께 다른 답장이 나가 보내지 않았어요. 남은 문의는 그 답장까지 읽고 새 초안을 올릴게요.'); continue; }
        await 멈춤('CHANGED', '그사이 문의가 바뀌어 보내지 않았어요. 다시 확인해 새 초안을 올릴게요.');
        continue;
      }
      if ([400, 403, 404].includes(s)) { 저장(); await 멈춤(`HTTP_${s}`, `문의 접수가 이 답장을 받지 않았어요(${s}). 문의 접수 화면에서 직접 확인해 주세요.`); continue; }
      // 502(중계 실패), 5xx, 끊김: 나갔는지 모른다. 같은 행에 같은 제목과 본문으로만 다시 보낸다(중계 열쇠가 같아 두 번 나가지 않는다).
      // 끝내 확인하지 못하면 나갔는지 모름으로 둔다(직접 다시 보내라고 하지 않는다, 12-12 GPT GA5)
      c.maybeSent = true; 저장();
      if (c.quote) { await 마감('failed', 'UNCERTAIN', 모름글, 'uncertain'); continue; }
      await 재시도(s ? `HTTP_${s}` : 'NETWORK', 모름글);
      continue;
    }
    c.inFlight = false;
    // 응답 꼴을 엄격히 읽는다. 중계 꺼짐은 ok가 false이고 relayOff가 true인 답뿐이고, 보냄은 ok가 true이고 relayOff가 true가 아닌 답뿐이다.
    // 그 밖의 꼴(글로 적힌 "false", 빈 답 등)은 나갔는지 모르는 것으로 둔다(12회차 GPT)
    if (답?.ok === false && 답?.relayOff === true) { 안나감(); 저장(); await 재시도('RELAY_OFF', c.quote ? '메일 중계 연결을 확인해 주세요. 견적은 보내지 않았어요.' : '회사 메일 중계가 꺼져 있어 보내지 못했어요. 문의 접수 화면의 직접 메일 보내기나 메일 앱으로 보내 주세요.'); continue; }
    if (답?.ok !== true || 답?.relayOff === true) {
      c.maybeSent = true; 저장();
      if (c.quote) await 마감('failed', 'UNCERTAIN', 모름글, 'uncertain');
      else await 재시도('SEND_UNKNOWN', 모름글);
      continue;
    }
    // 보낸 사실과 함께 옮길 행을 먼저 원장에 남긴다(옮기기 중에 끊겨도 다음 회차가 이 행들을 답한 것으로 보고 이어서 옮긴다).
    // 보낸 행은 서버가 답장함으로 옮겼다. 다른 변경과 겹쳐 서버가 상태를 덮지 못했으면(statusSyncPending) 그 행도 옮길 행에 둔다
    보냄적기(c, 행표, { now, sentAt: typeof 답.sentAt === 'string' ? 답.sentAt : null, 뺄행: 답.statusSyncPending ? '' : 첫.id });
    let 함께옮김 = 0;
    // 승인함에서 답장 글을 고쳤으면 서버가 고친 글(quoteReplyText)도 돌려준다. 처음 초안은 그대로 두고 그 글을 곁에 적는다
    const 나간답 = typeof 답.quoteReplyText === 'string' && 답.quoteReplyText.trim() ? 답.quoteReplyText.trim() : c.draft.body.trim();
    if (c.quote && typeof 답.quoteReplyBody === 'string' && 답.quoteReplyBody.startsWith(나간답+'\n\n')) {
      c.sentQuoteBody = 답.quoteReplyBody;
      if (나간답 !== c.draft.body.trim()) c.sentBody = 나간답;
      for (const moved of Array.isArray(답.quoteMoved) ? 답.quoteMoved : []) {
        if (!c.unmoved.includes(moved?.id) || !Number.isSafeInteger(moved.revision)) continue;
        c.movedRevs = {...c.movedRevs,[moved.id]:moved.revision};
        c.unmoved = c.unmoved.filter(id=>id!==moved.id);
        함께옮김++;
      }
    }
    // 서버가 보낸 행의 상태와 답 칸까지 고쳤으면(상태 맞추기가 밀리지 않음) 그 행에 사람이 적어 둔 다른 초안은 보낸 본문으로 바뀌었다
    out.overwrote += 덮음적기(c, !답.statusSyncPending);
    저장();
    const { 못, 쥠, 옮김 } = await 남은행옮기기(c, 행표, ws, 저장);
    // 사람이 다른 초안을 적어 두어 덮지 않은 행은 결과 글과 함께 회차 실패로도 알린다. 승인함 판이 넘치면 완료 카드의 결과 글이 판에서 빠질 수 있다(12회차 GPT)
    out.newHeld += 쥠;
    // 옮긴 수는 서버가 답장함으로 옮긴 보낸 행과 실제로 옮긴 행만 센다. 보낼 때 본 글과 달라졌거나 같은 글인지 알 수 없어(글 지문이 없는 옛 카드)
    // 옮기지 않은 행은 옮긴 것으로 세지 않고 따로 알린다(11회차 GPT)
    const 서버옮김 = (답.statusSyncPending ? 0 : 1) + 함께옮김;
    const 안옮김 = Math.max(0, 남은.length - 서버옮김 - 옮김 - 못 - 쥠);
    await 마감('done', 'SENT', [`보냈어요. 손님 메일로 나갔고 문의 ${서버옮김 + 옮김}건을 답장함으로 옮겼어요.`,
      ...(c.sentBody ? ['승인하실 때 고친 답장 글로 나갔어요. 위 「보낼 본문」은 처음 초안이고, 나간 글은 문의 접수에서 보실 수 있어요.'] : []), ...못옮김글(못), ...쥔행글(쥠), ...안옮김글(안옮김),
      // 모든 문의에 사람이 적은 초안이 있어 그런 행으로 보냈으면 그 행의 초안은 서버가 보낸 본문으로 바꿨다(한계, 화면의 직접 보내기와 같다). 그 일도 알린다
      ...덮음글(c)].join(' '));
  }
  // 함께 답한 행 가운데 아직 답장함으로 옮기지 못한 행: 다음 회차가 다시 옮길 수와, 시도 상한에 닿아 사람이 옮겨야 할 카드(12-14 GPT GD9)
  const 못 = 못옮긴행들(원장);
  out.unmoved = 못.다시;
  out.stuck = 못.손;
  out.held = 못.쥠;
  // 앞 회차 일을 맞추며 문의 목록이나 발송 기록을 읽지 못해 보지 못한 카드가 이 회차 끝에도 맞추지 못한 채면 그 수를 둔다(회차를 실패로 알린다, 12회차 GPT)
  out.unchecked = 맞춤.못본.filter((fp) => 맞출카드인가(원장.cards[fp])).length;
  return out;
}

/**
 * 사람의 풀기: 나갔는지 모르는 카드를 사람이 확인한 뒤 닫는다(→ failed, RELEASED_BY_HAND). 회사 메일의 보낸 편지함에서 이 답장이 없음을 확인했거나(「메일 발송됨」 표시만으로는 모른다),
 * 직접 답장한 뒤 그 문의를 다시 자동 초안에 맡길 때 쓴다. 앞자리: 묶음열쇠 앞자리(목록의 ref) 또는 카드 지문 앞자리 → 푼 카드 수
 */
export function 풀기({ 원장, 앞자리, now = Date.now() }) {
  const 앞 = String(앞자리 || '').trim();
  if (앞.length < 8) throw Object.assign(new Error('풀 카드의 묶음열쇠나 지문 앞자리를 8자 이상 준다'), { code: 'BAD_ARGS' });
  const 맞은 = Object.entries(원장?.cards || {}).filter(([fp, c]) => c?.state === 'uncertain' && (String(c.refId || '').startsWith(앞) || fp.startsWith(앞)));
  // 앞자리가 여러 분의 카드에 맞으면 하나도 풀지 않는다. 한 분의 보낸 편지함만 본 사람이 다른 분의 두 통 막기까지 풀지 않게 한다(14회차 GPT)
  if (new Set(맞은.map(([, c]) => String(c.refId || ''))).size > 1) {
    throw Object.assign(new Error('앞자리가 여러 분의 카드에 맞는다. 목록의 풀기 값(카드 지문 앞자리 12자)을 준다'), { code: 'AMBIGUOUS' });
  }
  for (const [, c] of 맞은) Object.assign(c, { state: 'failed', result: 'RELEASED_BY_HAND', closedAt: 때(now), releasedAt: 때(now) });
  return 맞은.length;
}
