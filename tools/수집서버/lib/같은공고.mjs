// 같은 공고로 걸러진 카드의 뒤처리(2026-12-25). 판정은 같은 공고가 이미 있는 카드를 거르면서 남길 카드(dupOf)를 가리킨다.
// 그 남길 카드마저 나중에 다른 카드와 같다며 걸러지면, 서로를 가리킨 채 한 장도 화면에 남지 않는다(12-25에 마감이 남은 공모 열여섯 건이
// 이렇게 사라져 있었다). 그래서 가리킨 카드를 끝까지 따라가 화면에 남은 카드가 있을 때만 거르고, 없으면 한 장을 되살린다.
// 기준(조건표)이 바뀌었을 때 통과 카드를 하루 몇 장씩 다시 심사하는 것도 여기서 고른다.
import { 서울날 } from './바탕.mjs';
import { 따라가기 } from './맞추기.mjs';

const 앞까닭짝 = / ?\(같은 공고로 보이는 카드: ([\s\S]+?)\)?$/;

/**
 * 거른 까닭이 「같은 공고가 이미 있어요」처럼 겹침을 말하는가. 첫 문장만 본다. 다른 까닭(접수 마감 등)을 먼저 말하고 겹친다는 말을 덧붙인 답은
 * 그 까닭으로 거른다. 짝(dupOf)을 함께 적은 답은 같다는 말이 어디에 있어도 겹침으로 본다. 잘못 보아도 한 장이 더 보일 뿐이지만, 놓치면 서로를
 * 가리킨 두 장이 함께 사라진다. 짝이 없으면 「같은 무엇이 있다」고 말할 때만 겹침이다(「같은 소재로 만든 영상이 많아요」는 아니다).
 */
export function 겹침까닭인가(이유, 짝있음 = false) {
  const 말 = String(이유 || '').replace(앞까닭짝, '').replace(/^\[[^\]]{0,80}\]\s*/, '').split(/[.!?](?:\s|$)/)[0].trim();
  if (짝있음) return /같[은이아습다]|동일|중복|겹[치쳐침]|이미 (?:있|모|올|실|등록)|살아 있는 카드/.test(말);
  return /(?:^|\s)(?:같은|동일한?|중복된?)\s*\S{1,12}(?:\s+(?:이미\s+)?(?:있|모았|올라)|$)/.test(말);
}

/**
 * 카드가 가리키는 남길 카드를 끝까지 따라간다 → { 끝, 카드, 표 }. 끝은 여섯 가지다.
 * 산(화면에 있다) · 안 씀(사람이 안 쓴다고 골랐다) · 까닭(그 카드 스스로의 까닭으로 걸러졌다) · 지남(마감이 지났다) ·
 * 되돌이(돌고 돌아 자기들끼리 가리킨다) · 없음(가리킨 카드가 사라졌다). 표는 살릴 때 한 묶음으로 셀 열쇠다.
 * 지남은 카드에 적힌 마감으로도 본다. 원문에서 마감을 확인하지 못한 카드는 지나도 통과로 남고, 판정이 마감으로 거른 카드도 있어, 그것을 가리킨
 * 연장 공고까지 함께 빠지기 때문이다.
 * 자기를 주면 그 카드로 되돌아온 것도 되돌이로 본다(지금 답을 받는 카드는 아직 걸러지지 않아 산 카드로 보이기 때문이다).
 */
export function 대표찾기(cards, aliases, id, 오늘, 자기 = null) {
  const 지난길 = [];
  let 이번 = id ? 따라가기(aliases, id) : null;
  while (이번) {
    const card = cards[이번];
    if (!card) return { 끝: '없음', 카드: null, 표: '없음:' + 이번 };
    if (card === 자기 || 지난길.includes(이번)) {
      const 고리 = card === 자기 ? [...지난길, 이번] : 지난길.slice(지난길.indexOf(이번));
      return { 끝: '되돌이', 카드: null, 표: '되돌이:' + [...고리].sort()[0] };
    }
    if (card.decision) return { 끝: card.decision.status === '안 씀' ? '안 씀' : '산', 카드: card, 표: 이번 };
    const 거름 = card.screen?.status === 'filtered', 다음 = 거름 ? card.rejectedLike || card.dupOf : null;
    if (!다음) {
      const 지남 = card.screen?.status === 'expired' || (card.deadline && card.deadline < 오늘 && (!거름 || /마감|지났|지남|끝났|종료/.test(card.screen.reason)));
      return 지남 ? { 끝: '지남', 카드: card, 표: '지남:' + 이번 } : { 끝: 거름 ? '까닭' : '산', 카드: card, 표: 이번 };
    }
    지난길.push(이번);
    이번 = 따라가기(aliases, 다음);
  }
  return { 끝: '없음', 카드: null, 표: '없음:' };
}

/**
 * 「같은 공고」라는 답을 받은 카드를 어떻게 둘까 → { 거름, dupOf, 이유 }. 화면에 남은 카드가 있거나 그 공고가 진짜 까닭으로 걸러졌으면 거르고,
 * 되돌아오거나 사라졌거나 지난 카드를 가리켰으면(이 카드의 마감은 남았을 때) 거르지 않는다.
 */
export function 겹침처리(cards, aliases, card, dupOf, now) {
  const 오늘 = 서울날(now), 대표 = 대표찾기(cards, aliases, dupOf, 오늘, card);
  if (대표.끝 === '산' || 대표.끝 === '안 씀') return { 거름: true, dupOf: 대표.카드.id, 이유: null };
  if (대표.끝 === '까닭') return { 거름: true, dupOf: 대표.카드.id, 이유: String(대표.카드.screen.reason || '').replace(앞까닭짝, '') || null };
  if (대표.끝 === '지남' && !(card.deadline >= 오늘)) return { 거름: true, dupOf: 대표.카드.id, 이유: null };
  return { 거름: false, dupOf: null, 이유: null };
}

/**
 * dupOf를 적기 전(12-25 앞)에 걸러진 카드는 까닭 글에 짝의 제목만 남아 있다. 제목으로 짝을 찾아 dupOf를 채운다 → 채운 수.
 * 까닭 글은 200자에서 잘려 제목이 끊겼을 수 있어, 똑같은 제목이 없으면 앞부분이 맞는 카드를 본다. 여럿이면 화면에 남은 카드가 먼저다.
 * 그 제목의 카드가 이제 없으면(합쳐져 이름이 바뀌었거나 지워졌다) 제목을 그대로 적는다. 대표찾기가 「없음」으로 보아 한 장을 되살린다.
 */
export function 앞겹침잇기(cards) {
  const 볼것 = Object.values(cards).filter((c) => !c.decision && !c.dupOf && !c.rejectedLike && c.screen?.status === 'filtered'
    && 앞까닭짝.test(c.screen.reason) && 겹침까닭인가(c.screen.reason, true));
  if (!볼것.length) return 0;
  const 모두 = Object.values(cards), 제목별 = new Map();
  for (const c of 모두) 제목별.set(c.title, [...(제목별.get(c.title) || []), c]);
  let 채움 = 0;
  for (const card of 볼것) {
    const 제목 = 앞까닭짝.exec(card.screen.reason)[1];
    let 짝들 = (제목별.get(제목) || []).filter((c) => c !== card);
    if (!짝들.length && 제목.length >= 20) 짝들 = 모두.filter((c) => c !== card && typeof c.title === 'string' && c.title.startsWith(제목));
    const 산것 = (c) => (c.decision || !['filtered', 'expired'].includes(c.screen?.status) ? 0 : 1);
    card.dupOf = 짝들.sort((a, b) => 산것(a) - 산것(b) || a.id.localeCompare(b.id))[0]?.id ?? 제목;
    채움 += 1;
  }
  return 채움;
}

const 확인된수 = (c) => (c.facts || []).filter((f) => f?.check === '확인됨').length;

/**
 * 같은 공고라며 걸러졌는데 화면에 남은 카드가 하나도 없는 묶음마다 한 장을 되살린다 → 되살린 카드들.
 * 마감이 남은 카드 가운데 원문에서 확인된 사실이 많은 것을 고르고, 나머지는 그 카드를 가리키게 해 둔다. 되살린 카드는 판정을 다시 받는다
 * (판정이 또 같은 묶음을 가리키면 겹침처리가 그대로 남기므로 되살리기와 거르기를 되풀이하지 않는다).
 * 마감이 모두 지난 묶음은 두고, 마감이 적히지 않은 카드는 같은 묶음의 다른 카드에도 마감이 없을 때만 열린 것으로 본다.
 * 최근(ms)을 주면 마감 없는 카드는 그 안에 다시 본 것만 살린다(소식과 소재는 묵은 것이 돌아와도 쓸 데가 없다).
 */
export function 묶음살리기(cards, aliases, now, { 최근 = Infinity } = {}) {
  const 오늘 = 서울날(now), 묶음들 = new Map();
  for (const card of Object.values(cards)) {
    if (card.decision || card.screen?.status !== 'filtered' || card.rejectedLike || !card.dupOf) continue;
    const r = 대표찾기(cards, aliases, card.id, 오늘);
    if (!['되돌이', '없음', '지남'].includes(r.끝)) continue;
    const 묶음 = 묶음들.get(r.표) || { 끝: r.끝, 카드들: [] };
    묶음.카드들.push(card);
    묶음들.set(r.표, 묶음);
  }
  const 살림 = [];
  for (const { 끝, 카드들 } of 묶음들.values()) {
    const 마감모름 = 끝 !== '지남' && 카드들.every((c) => !c.deadline);
    const 열린 = 카드들.filter((c) => (c.deadline ? c.deadline >= 오늘 : 마감모름 && !(now - Date.parse(c.lastSeenAt || 0) > 최근)));
    if (!열린.length) continue;
    const [대표] = 열린.sort((a, b) => 확인된수(b) - 확인된수(a) || Number(Boolean(b.officialUrl)) - Number(Boolean(a.officialUrl))
      || String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')) || a.id.localeCompare(b.id));
    delete 대표.dupOf;
    대표.screen = { status: 'pending', reason: '', by: '', at: new Date(now).toISOString() };
    대표.judgedSha = null;
    for (const c of 카드들) if (c !== 대표) c.dupOf = 대표.id;
    살림.push(대표);
  }
  return 살림;
}

const 제목낱말 = (t) => new Set(String(t || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []);

/**
 * 이번 카드마다 제목이 닮은 카드를 몇 장씩 고른다. 스무 장 넘는 제목에 나오는 낱말(공모전 · 2027)은 세지 않고, 드문 낱말이 겹칠수록 앞선다.
 * 판정에는 최근에 본 150장만 보여, 오래된 카드를 되살리거나 다시 심사하면 이미 떠 있는 같은 공고를 모르고 또 통과시킨다
 * (12-25에 되살릴 열여섯 장 가운데 열 장은 같은 공모가 다른 이름으로 떠 있었다). 이미 보이는 카드(보인것)는 자리를 차지하지 않게 뺀다.
 */
export function 닮은카드(이번, 산것, 보인것 = [], 몇장 = 3) {
  const 낱말들 = 산것.map((c) => [c, 제목낱말(c.title)]), 나온수 = new Map(), 고름 = new Set(), 보임 = new Set(보인것);
  for (const [, 낱말] of 낱말들) for (const w of 낱말) 나온수.set(w, (나온수.get(w) || 0) + 1);
  for (const card of 이번) {
    const 내낱말 = [...제목낱말(card.title)].filter((w) => 나온수.get(w) <= 20);
    낱말들.filter(([c]) => !보임.has(c)).map(([c, 낱말]) => [c, 내낱말.reduce((점, w) => 점 + (낱말.has(w) ? 1 / 나온수.get(w) : 0), 0)])
      .filter(([, 점]) => 점 > 0).sort((a, b) => b[1] - a[1]).slice(0, 몇장).forEach(([c]) => 고름.add(c));
  }
  return [...고름];
}

/**
 * 판정에 보이는 견줄 카드 한 줄. 화면에서 이미 빠진 카드에는 filteredOut에 그 까닭을 적는다 — 판정이 빠진 카드와 같다는 까닭만으로
 * 새 카드를 거르지 않게(요청문/판정.md). 걸러졌어도 남은 카드로 이어지면(대표가 산 카드) 표시하지 않는다.
 */
export function 견줄줄(cards, aliases, c, 오늘) {
  const 줄 = { id: c.id, title: c.title, organizer: c.organizer, deadline: c.deadline };
  const r = 대표찾기(cards, aliases, c.id, 오늘);
  if (r.끝 === '산' || r.끝 === '안 씀') return 줄;
  return { ...줄, filteredOut: r.끝 === '지남' ? '마감이 지났어요' : r.끝 === '까닭' ? r.카드.screen.reason || '조건에 맞지 않아요' : '같은 공고끼리 서로 가리키다 빠졌어요' };
}

/**
 * 조건표가 크게 바뀐 칸의 통과 카드를 다시 심사한다. 판을 새 값으로 바꾸면 그 앞 판으로 통과한 카드(card.criteria가 다른 카드)를
 * 마감 가까운 것부터 하루 perDay장까지 다시 판정에 보낸다. 답이 올 때까지 화면에는 통과로 둔다.
 * 2026-12-25 공모 칸: 입찰을 받지 않고 「확인 필요」를 까닭 첫머리에 적게 바꿨다. 해외 의뢰(해외리드 · 용역)는 기준이 그대로라 뺀다.
 */
export const 재심사설정 = Object.freeze({ contest: Object.freeze({ 판: '20261225', perDay: 200, 뺄갈래: Object.freeze(['해외리드', '용역']) }) });
/** 다시 심사할 묶음은 새 카드의 판정을 밀어내지 않게 기다리는 묶음이 이보다 적을 때만 낸다. */
export const 재심사기다림 = 2;

export function 재심사감(cards, 설정, now) {
  if (!설정?.판) return [];
  const 오늘 = 서울날(now), 뺄 = new Set(설정.뺄갈래 || []);
  return Object.values(cards).filter((c) => !c.decision && !c.batch && c.screen?.status === 'pass' && c.screen.by !== '코드' && c.criteria !== 설정.판
    && c.judgedSha === c.contentSha && (!c.deadline || c.deadline >= 오늘) && !(c.facts || []).some((f) => f?.name === '갈래' && 뺄.has(f.value)))
    .sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')) || a.id.localeCompare(b.id));
}
