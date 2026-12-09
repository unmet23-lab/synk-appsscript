/* 영문 60초 광고 견적 진단: 고른 네 가지로 추천 구성, 정가, 확인 사항, 준비 메모를 결정적으로 계산한다.
   결정표와 이유 규칙은 한국어 experiences/studio-fit/core.mjs와 같다(core.test.mjs가 전 조합을 대조한다). */
import {
  STORE_KEY, REQUEST_URL, CATEGORIES, INDUSTRIES, DEFAULT_INDUSTRY, PLACES, BUDGETS, FEELS,
  PRODUCTS, DIRECTIONS, DISPLAY_DIRECTIONS, PHOTO_DIRECTIONS, MATERIALS, WARNINGS, NOTICES, REASONS, CAT_REASONS,
  BUDGET_SHORT_TARGETS, BUDGET_SHORT_TAILS, PRICE_NOTE, LEGACY_BUDGETS, MEMO_LABELS,
} from './data.mjs?v=1';
import { auditText } from './audit.mjs?v=1';

const ids = (list) => list.map((x) => x.id);
export const labelOf = (list, id) => list.find((x) => x.id === id)?.label || '';
const BIG_BUDGETS = ['b59', 'b149', 'b250'];
const HANDOFF_CODE_RE = /^(SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}|LOCAL-[A-F0-9]{1,12})$/;

/** 예전 판의 예산 칸 이름은 같은 자리의 지금 칸으로 옮긴다 */
export const migrateBudget = (v) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_BUDGETS, v) ? LEGACY_BUDGETS[v] : v);

/** 고른 값 정리: 모르는 값은 버리고, 제품 광고의 업종은 기본값 etc로 채운다 */
export function cleanPick(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const ok = (v, list) => (ids(list).includes(v) ? v : null);
  return {
    cat: ok(p.cat, CATEGORIES),
    ind: ok(p.ind, INDUSTRIES) || DEFAULT_INDUSTRY,
    place: ok(p.place, PLACES),
    budget: ok(migrateBudget(p.budget), BUDGETS),
    feel: ok(p.feel, FEELS),
  };
}

export const isComplete = (p) => Boolean(p.cat && p.place && p.budget && p.feel);
/** 제품 광고가 아니면 사진 예산 칸은 흐리게 둔다(고를 수는 있고, 고르면 제품 전용임을 알린다) */
export const isDimBudget = (cat, budget) => budget === 'b99' && Boolean(cat) && cat !== 'product';

/** 추천 결정표: 주 추천, 대안, 안내 열쇠 목록 */
export function decide({ cat, place, budget }) {
  const prod = cat === 'product';
  let main; let alt; const notices = [];
  if (budget !== 'unknown') {
    if (budget === 'b99') {
      if (prod) { main = 'photo'; alt = 's15'; } else { main = 's15'; alt = 'd30'; notices.push('photoOnly'); }
    } else if (budget === 'b29') { main = 's15'; alt = prod ? 'photo' : 'd30'; }
    else if (budget === 'b59') { main = 'd30'; alt = 's15'; }
    else if (budget === 'b149') { main = 'p60'; alt = 'd30'; }
    else { main = 'corp'; alt = 'p60'; }
    if (place === 'photo' && BIG_BUDGETS.includes(budget) && prod) { alt = 'photo'; notices.push('mixed'); }
  } else if (place === 'photo') {
    if (prod) { main = 'photo'; alt = 's15'; } else { main = 's15'; alt = 'd30'; notices.push('photoOnly'); }
  } else if (place === 'short') { main = 's15'; alt = prod ? 'photo' : 'd30'; }
  else if (place === 'wide') { if (cat === 'brand') { main = 'corp'; alt = 'p60'; } else { main = 'd30'; alt = 's15'; } }
  else if (cat === 'brand') { main = 'corp'; alt = 'p60'; }
  else { main = 'p60'; alt = 'd30'; }
  return { main, alt, notices };
}

/** 추천 1순위와 대안만 정가와 함께(느낌 칸 없이도). 갈래, 올릴 곳, 예산이 모자라면 null */
export function recommend(raw) {
  const pick = cleanPick(raw);
  if (!pick.cat || !pick.place || !pick.budget) return null;
  const d = decide(pick);
  return { main: { code: d.main, ...PRODUCTS[d.main] }, alt: { code: d.alt, ...PRODUCTS[d.alt] }, notices: [...d.notices] };
}

/** 고른 이유 한 줄 */
export function reasonOf(pick, d) {
  if (d.notices.includes('photoOnly')) return REASONS.photoOnly;
  const tail = BUDGET_SHORT_TAILS[pick.place]?.[d.alt];
  if (d.main === 's15' && pick.budget !== 'unknown' && pick.place !== 'short' && tail) {
    return `To fit your selected budget, we recommend starting light with a 15-second vertical ad focused on ${BUDGET_SHORT_TARGETS[pick.cat]}. ${tail}`;
  }
  return CAT_REASONS[pick.cat]?.[d.main] || REASONS[d.main];
}

/** 사진 구성이 주 추천일 때만 쓰는 사진용 연출 방향(없으면 null) */
const photoDirectionOf = (pick, d) => (d?.main === 'photo' ? PHOTO_DIRECTIONS[pick.feel] || null : null);

/** 의뢰서 메모의 연출 방향 */
export function directionOf(pick, d = decide(pick)) {
  return photoDirectionOf(pick, d)?.direction || DIRECTIONS[pick.feel];
}

/** 화면 결과 카드의 연출 방향 */
export function displayDirectionOf(pick, d = decide(pick)) {
  return photoDirectionOf(pick, d)?.displayDirection
    || (DISPLAY_DIRECTIONS[pick.cat] || DISPLAY_DIRECTIONS.product)[pick.feel];
}

export function warningsOf(pick) {
  const out = [...WARNINGS.base];
  if (pick.cat === 'product' && pick.ind === 'food') out.push(WARNINGS.food);
  return out;
}

/** 결과 한 벌: 화면과 메모가 같은 값을 쓴다 */
export function resultOf(raw) {
  const pick = cleanPick(raw);
  if (!isComplete(pick)) return null;
  const d = decide(pick);
  return {
    pick,
    main: { code: d.main, ...PRODUCTS[d.main] },
    alt: { code: d.alt, ...PRODUCTS[d.alt] },
    reason: reasonOf(pick, d),
    notices: d.notices.map((k) => NOTICES[k]),
    direction: directionOf(pick, d),
    displayDirection: displayDirectionOf(pick, d),
    warnings: warningsOf(pick),
    materials: MATERIALS[pick.cat],
    priceNote: PRICE_NOTE,
  };
}

export function whatLabel(pick) {
  const cat = labelOf(CATEGORIES, pick.cat);
  return pick.cat === 'product' ? `${cat} (${labelOf(INDUSTRIES, pick.ind)})` : cat;
}

/** 의뢰서에 그대로 붙여 넣을 한 장 준비 메모 */
export function memoOf(r) {
  const L = MEMO_LABELS;
  return [
    L.title,
    `${L.focus}: ${whatLabel(r.pick)}`,
    `${L.channel}: ${labelOf(PLACES, r.pick.place)}`,
    `${L.budget}: ${labelOf(BUDGETS, r.pick.budget)}`,
    `${L.main}: ${r.main.name}`,
    `${L.price}: ${r.main.price} (${L.alt}: ${r.alt.name}, ${r.alt.price})`,
    `${L.direction}: ${r.direction}`,
    `${L.materials}:`,
    ...r.materials.map((m, i) => `${i + 1}. ${m}`),
    `${L.request}: ${REQUEST_URL}`,
  ].join('\n');
}

/** 진단서로 의뢰서를 열 때 복사할 글: 진단서와 준비 메모를 한 번에 */
export function auditRequestText(audit, r) {
  return r ? `${auditText(audit)}\n\n${memoOf(r)}` : auditText(audit);
}

/* 의뢰서(pulse-app)가 받는 미리 채움 이름표. 한국어 화면과 같은 값(시험이 전 조합을 대조한다) */
const FIT_KIND_MAP = {
  product: { food: 'food', beauty: 'beauty', living: 'living' },
  space: 'place',
  app: 'app',
  brand: 'brand',
};
const FIT_CHANNEL_MAP = { short: 'shorts', wide: 'youtube', photo: 'store', multi: 'shorts,youtube' };
const FIT_PKG_MAP = { photo: 'photo', s15: 's15', d30: 's30', p60: 's60', corp: 'corp' };
const FIT_WIN_MAP = { story: 'story', hook: 'impact', fun: 'laugh' };

/** 결과를 PULSE 의뢰서 미리 채움 쿼리(fit_*)로 붙인 주소. 고른 값 4종만 싣고, 손님이 직접 적은 글(제품 이름, 설명, 훅)은 주소에 싣지 않는다 */
export function requestUrlOf(r) {
  const url = new URL(REQUEST_URL);
  if (r?.pick) {
    const { cat, ind, place, feel } = r.pick;
    const kind = cat === 'product' ? (FIT_KIND_MAP.product[ind] || '') : (FIT_KIND_MAP[cat] || '');
    if (kind) url.searchParams.set('fit_kind', kind);
    else if (cat === 'product') url.searchParams.set('fit_group', 'product');
    const channel = FIT_CHANNEL_MAP[place] || '';
    if (channel) url.searchParams.set('fit_channel', channel);
    const pkg = FIT_PKG_MAP[r.main?.code] || '';
    if (pkg) url.searchParams.set('fit_pkg', pkg);
    const win = FIT_WIN_MAP[feel] || '';
    if (win) url.searchParams.set('fit_win', win);
  }
  return url.toString();
}

/** 고른 값 저장. sessionStorage가 막힌 브라우저에서는 메모리에만 두고 ok=false */
export function makeStore(getStorage, key = STORE_KEY) {
  let storage = null;
  try { storage = typeof getStorage === 'function' ? getStorage() : getStorage; } catch { storage = null; }
  let memory = null;
  let ok = Boolean(storage);
  if (storage) {
    try {
      const probe = `${key}.probe`;
      storage.setItem(probe, '1');
      storage.removeItem(probe);
    } catch { ok = false; }
  }
  return {
    get ok() { return ok; },
    load() {
      if (ok) {
        try {
          const saved = JSON.parse(storage.getItem(key) || 'null');
          if (saved) {
            const pick = cleanPick(saved.pick);
            const out = { pick, screen: saved.screen === 'result' && isComplete(pick) ? 'result' : 'pick' };
            // 진단 인계로 채운 값이면 그 코드(철회되면 이 값을 지운다)
            if (HANDOFF_CODE_RE.test(saved.sourceHandoffCode || '')) out.sourceHandoffCode = saved.sourceHandoffCode;
            return out;
          }
        } catch { /* 깨진 기록은 새로 시작 */ }
      }
      return memory ? JSON.parse(JSON.stringify(memory)) : { pick: cleanPick(null), screen: 'pick' };
    },
    save(state) {
      memory = JSON.parse(JSON.stringify(state));
      if (!ok) return false;
      try { storage.setItem(key, JSON.stringify(state)); return true; } catch { ok = false; return false; }
    },
  };
}
