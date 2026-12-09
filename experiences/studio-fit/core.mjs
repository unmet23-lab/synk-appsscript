/* 내 가게 60초 광고 진단: 고른 네 가지로 추천 구성 · 정가 · 주의 · 준비 메모를 결정적으로 계산한다 */
import {
  STORE_KEY, REQUEST_URL, CATEGORIES, INDUSTRIES, DEFAULT_INDUSTRY, PLACES, BUDGETS, FEELS,
  PRODUCTS, DIRECTIONS, DISPLAY_DIRECTIONS, PHOTO_DIRECTIONS, MATERIALS, WARNINGS, NOTICES, REASONS, CAT_REASONS,
  BUDGET_SHORT_TARGETS, BUDGET_SHORT_TAILS, PRICE_NOTE, LEGACY_BUDGETS,
} from './data.mjs?v=5';
import { auditText } from './audit.mjs?v=5';

const ids = (list) => list.map((x) => x.id);
const labelOf = (list, id) => list.find((x) => x.id === id)?.label || '';
const BIG_BUDGETS = ['b59', 'b149', 'b250'];

/** 예전 판의 예산 칸 이름은 같은 자리의 지금 칸으로 옮긴다(이 창에 남은 예전 기록이 깨지지 않게). */
export const migrateBudget = (v) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_BUDGETS, v) ? LEGACY_BUDGETS[v] : v);

/** 고른 값 정리: 예전 예산 칸은 지금 칸으로 옮기고, 모르는 값은 버리고, 제품 광고의 업종은 기본값 「기타」로 채운다. */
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
/** 제품 광고가 아니면 사진 예산 칸은 흐리게 둔다(고를 수는 있고, 고르면 제품 전용임을 알린다). */
export const isDimBudget = (cat, budget) => budget === 'b99' && Boolean(cat) && cat !== 'product';

/** 추천 결정표: [주, 대안, 안내 열쇠 목록, 이유 종류]. */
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

/**
 * 추천 1순위 · 대안만 정가와 함께(느낌 칸 없이도). 고른 값 정리 규칙을 거친 뒤 갈래 · 올릴 곳 · 예산이 모두 있어야 결과가 나온다.
 * 60초 통합 진단 준비서가 이 결과와 같은지 테스트가 대조한다.
 */
export function recommend(raw) {
  const pick = cleanPick(raw);
  if (!pick.cat || !pick.place || !pick.budget) return null;
  const d = decide(pick);
  return { main: { code: d.main, ...PRODUCTS[d.main] }, alt: { code: d.alt, ...PRODUCTS[d.alt] }, notices: [...d.notices] };
}

/** 고른 이유 한 줄: 방금 고른 예산 숫자를 되풀이하지 않고, 이 구성이 목적과 올릴 곳에 왜 맞는지 말한다. */
export function reasonOf(pick, d) {
  if (d.notices.includes('photoOnly')) return REASONS.photoOnly;
  // 숏폼이 아닌 곳을 골랐는데 예산 때문에 15초 세로 광고가 먼저 나온 경우: 그 까닭과 함께,
  // 대안이 고른 형식을 실제로 지원할 때만 대안을 가리키고 아니면 제공 가능한 구성을 말한다
  const tail = BUDGET_SHORT_TAILS[pick.place]?.[d.alt];
  if (d.main === 's15' && pick.budget !== 'unknown' && pick.place !== 'short' && tail) {
    return `고른 예산에 맞춰 ${BUDGET_SHORT_TARGETS[pick.cat]}을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안합니다. ${tail}`;
  }
  return CAT_REASONS[pick.cat]?.[d.main] || REASONS[d.main];
}

/** 사진 구성이 주 추천일 때만 쓰는 사진용 연출 방향(없으면 null). */
const photoDirectionOf = (pick, d) => (d?.main === 'photo' ? PHOTO_DIRECTIONS[pick.feel] || null : null);

/** 의뢰서 메모의 연출 방향: 영상 구성은 DIRECTIONS 원문 그대로, 사진 구성은 영상 지시가 섞이지 않는 문장. */
export function directionOf(pick, d = decide(pick)) {
  return photoDirectionOf(pick, d)?.direction || DIRECTIONS[pick.feel];
}

/** 화면 결과 카드의 연출 방향: 갈래와 느낌에 맞춘 문장(사진 구성은 사진 말로). */
export function displayDirectionOf(pick, d = decide(pick)) {
  return photoDirectionOf(pick, d)?.displayDirection
    || (DISPLAY_DIRECTIONS[pick.cat] || DISPLAY_DIRECTIONS.product)[pick.feel];
}

export function warningsOf(pick) {
  const out = [...WARNINGS.base];
  if (pick.cat === 'product' && pick.ind === 'food') out.push(WARNINGS.food);
  return out;
}

/** 결과 한 벌: 화면과 메모가 같은 값을 쓴다. */
export function resultOf(raw) {
  const pick = cleanPick(raw);
  if (!isComplete(pick)) return null;
  const d = decide(pick);
  const main = { code: d.main, ...PRODUCTS[d.main] };
  const alt = { code: d.alt, ...PRODUCTS[d.alt] };
  return {
    pick,
    main,
    alt,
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
  return pick.cat === 'product' ? `${cat}(${labelOf(INDUSTRIES, pick.ind)})` : cat;
}

/** 의뢰서에 그대로 붙여 넣을 한 장 준비 메모. 화면의 「의뢰 전에 알아 둘 것」은 되풀이하지 않고 꼭 필요한 일곱 칸과 의뢰서 주소만 담는다. */
export function memoOf(r) {
  const lines = [
    '광고 준비 메모',
    `알릴 것: ${whatLabel(r.pick)}`,
    `올릴 곳: ${labelOf(PLACES, r.pick.place)}`,
    `예산 감각: ${labelOf(BUDGETS, r.pick.budget)}`,
    `추천 구성: ${r.main.name}`,
    `예상 정가: ${r.main.price} (대안: ${r.alt.name}, ${r.alt.price})`,
    `추천 연출 방향: ${r.direction}`,
    '챙길 준비물:',
    ...r.materials.map((m, i) => `${i + 1}. ${m}`),
    `의뢰서: ${REQUEST_URL}`,
  ];
  return lines.join('\n');
}

/** 「이 내용으로 의뢰서 열기」에 붙일 글: 진단서와 준비 메모를 한 번에(진단 결과가 없으면 진단서만). */
export function auditRequestText(audit, r) {
  return r ? `${auditText(audit)}\n\n${memoOf(r)}` : auditText(audit);
}

const FIT_KIND_MAP = {
  product: { food: 'food', beauty: 'beauty', living: 'living' },
  space: 'place',
  app: 'app',
  brand: 'brand',
};
const FIT_CHANNEL_MAP = { short: 'shorts', wide: 'youtube', photo: 'store', multi: 'shorts,youtube' };
const FIT_PKG_MAP = { photo: 'photo', s15: 's15', d30: 's30', p60: 's60', corp: 'corp' };
const FIT_WIN_MAP = { story: 'story', hook: 'impact', fun: 'laugh' };

/** 60초 진단 결과를 PULSE 의뢰서 미리 채움 쿼리(fit_*)로 붙인 주소를 만든다. */
export function requestUrlOf(r, audit = null) {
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
  if (audit && typeof audit === 'object') {
    const clean = (v, max) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
    const name = clean(audit.productName, 80);
    const firstHook = Array.isArray(audit.hooks) && audit.hooks[0]?.line ? clean(audit.hooks[0].line, 180) : '';
    const note = firstHook || clean(audit.summary, 180);
    if (name) url.searchParams.set('fit_name', name);
    if (note) url.searchParams.set('fit_note', note);
  }
  return url.toString();
}

/**
 * 고른 값 저장. sessionStorage가 막힌 브라우저(사생활 보호 모드, 앱 안 브라우저 등)에서는 메모리에만 두고 ok=false.
 */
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

/* 60초 통합 진단(/diagnosis/)에서 넘어온 값 받기.
   주소: ?from=diagnosis&cat=…&place=…&budget=…&goal=… 또는 ?handoff=SYNK-XXXX-XXXX(임시 기록이면 LOCAL-…).
   같은 탭에 진단 화면이 남긴 기록(synk.handoff.v1)이 코드와 맞으면 그 값을 먼저 쓰고, 주소의 값을 위에 얹는다.
   이 화면의 칸 이름과 맞지 않는 값은 cleanPick 규칙대로 버린다. */
export const DIAGNOSIS_HANDOFF_KEY = 'synk.handoff.v1';
export const DIAGNOSIS_URL = '/diagnosis/';
const HANDOFF_CODE_RE = /^(SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}|LOCAL-[A-F0-9]{1,12})$/;
const HANDOFF_MAX_AGE_MS = 7 * 86400000;
/** 진단의 병목(goal)이 가리키는 올릴 곳 */
const GOAL_PLACE = { ad: 'short', growth: 'multi' };
const PICK_KEYS = ['cat', 'ind', 'place', 'budget', 'feel'];

function readHandoffRecord(storage, code, now) {
  if (!code || !storage || typeof storage.getItem !== 'function') return null;
  try {
    const rec = JSON.parse(storage.getItem(DIAGNOSIS_HANDOFF_KEY) || 'null');
    if (!rec || rec.code !== code) return null;
    const at = Date.parse(rec.expiresAt || '') || (Date.parse(rec.savedAt || '') + HANDOFF_MAX_AGE_MS);
    if (!Number.isFinite(at) || now >= at) return null;
    return rec.fit && typeof rec.fit === 'object' ? rec.fit : null;
  } catch { return null; }
}

/**
 * 진단에서 넘어온 값이 있으면 { code, source, pick } 을 돌려준다. pick에는 이 화면 규칙으로 맞는 칸만 담긴다.
 * 진단에서 온 주소가 아니면 null(기존 저장값과 흐름은 그대로).
 */
export function parseDiagnosisHandoff(search, storage = null, now = Date.now()) {
  let params;
  try { params = new URLSearchParams(typeof search === 'string' ? search : ''); } catch { return null; }
  const rawCode = String(params.get('handoff') || '').trim().toUpperCase();
  const code = HANDOFF_CODE_RE.test(rawCode) ? rawCode : '';
  if (!code && params.get('from') !== 'diagnosis') return null;
  const fromStore = readHandoffRecord(storage, code, now);
  const raw = { ...(fromStore || {}) };
  const goalPlace = GOAL_PLACE[params.get('goal')];
  if (goalPlace && !raw.place) raw.place = goalPlace;
  for (const k of PICK_KEYS) { const v = params.get(k); if (v) raw[k] = v; }
  const clean = cleanPick(raw);
  const pick = {};
  for (const k of PICK_KEYS) {
    if (k === 'ind' && raw.ind === undefined) continue;
    if (clean[k]) pick[k] = clean[k];
  }
  return { code, source: fromStore ? 'storage' : 'query', pick };
}

/** 넘어온 값을 지금 고른 값 위에 얹는다(넘어온 칸만 바꾸고 나머지는 그대로) */
export const applyDiagnosisHandoff = (pick, handoff) => cleanPick({ ...(pick || {}), ...(handoff?.pick || {}) });

export { CATEGORIES, INDUSTRIES, PLACES, BUDGETS, FEELS, PRODUCTS, REASONS, DIRECTIONS, DISPLAY_DIRECTIONS, REQUEST_URL, PRICE_NOTE, labelOf };
