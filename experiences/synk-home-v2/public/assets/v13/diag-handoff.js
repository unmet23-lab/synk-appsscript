// synk.im 60초 진단 이어받기: /ai/ 와 /shift/solio/ 가 주소 조각의 #handoff= 코드를 한 번 꺼내 진단 조건을 화면에 반영한다.
// 보안 규칙은 /studio/fit/ 의 handoff.mjs 와 같다.
//   SYNK 서버 코드: 서버에서 1회만 꺼낸다. 409, 410, 그 밖의 4xx 는 채우지 않는다.
//   서버에 닿지 못하면 같은 탭 기록으로 채우지 않는다(오프라인 이중 소비 차단). 주소의 #handoff= 도 남겨 두고 연결된 뒤 다시 꺼낸다.
//   LOCAL 임시 코드: 같은 탭 기록이 코드, 기한, 추천 경로와 맞을 때만 한 번 쓰고 바로 지운다.
//   진단 화면에서 철회한 코드(공용 기록 synk.handoff.revoked.v1)는 서버에 묻지 않고 막고, 이미 채운 값도 지운다.
// 화면 글은 모두 textContent 로만 넣는다.
(() => {
const HANDOFF_ENDPOINT = 'https://workspace.synk.im/api/public/handoff';
const HANDOFF_REDEEM_URL = 'https://workspace.synk.im/api/public/handoff/redeem';
const HANDOFF_REVOKED_KEY = 'synk.handoff.revoked.v1';
const DIAGNOSIS_HANDOFF_KEY = 'synk.handoff.v1';
const TARGET_STORE_KEYS = { academy: 'synk.aiHandoff.v1', shift: 'synk.solioHandoff.v1' };
const REDEEM_TIMEOUT_MS = 8000;
const MAX_AGE_MS = 7 * 86400000;
const SERVER_CODE_RE = /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const LOCAL_CODE_RE = /^LOCAL-[A-F0-9]{1,12}$/;

/** 진단이 보내는 칸과 알려진 값(그 밖의 키와 값은 버린다) */
const ALLOWED = {
  role: ['store', 'brand', 'solo', 'org'],
  bottleneck: ['ad', 'workflow', 'skill', 'growth'],
  mode: ['learn', 'diy', 'delegate', 'recommend'],
  budget: ['zero', 'mid', 'high', 'undecided'],
  path: ['academy', 'shift', 'marketing'],
  nextStep: ['academy-curriculum', 'solio-setup', 'studio-fit-quote'],
};

const LABELS = {
  role: { store: '매장 및 오프라인 사업', brand: '제품 및 커머스 브랜드', solo: '1인 기업 및 프리랜서', org: '기업 및 기관 실무 팀' },
  bottleneck: { ad: '광고와 홍보 콘텐츠 제작', workflow: '반복 업무와 고객 응대 자동화', skill: 'AI 실무 역량 강화', growth: '유입 구조와 판매 전환 개선' },
  budget: { zero: '월 10만원 미만', mid: '10만~150만원 미만', high: '150만원 이상', undecided: '아직 정하지 않음' },
};

/** /ai/ 커리큘럼 과정 제목(ai-courses.js 과정 표와 글자 그대로 같아야 문의 메일에 이어진다) */
const COURSE_TITLES = {
  talk: '비개발자를 위한 실전 AI 업무 활용',
  report: 'AI 문서와 보고서',
  automation: 'AI 업무 자동화 입문',
  maker: '코딩 없이 내 도구 만들기',
  video: 'AI 브랜드 광고 영상 제작',
  promo: '소상공인 AI 마케팅 콘텐츠 제작',
};

const SHIFT_TARGETS = {
  store: ['예약과 문의 답장 초안', '오늘의 메뉴나 공지 글', '가게 마스코트 15초 숏폼'],
  brand: ['상세페이지 문구 초안', '고객 후기 정리와 답글', '제품 소개 숏폼 대본과 장면'],
  solo: ['제안서와 견적서 초안', '상담 기록 정리', '서비스 소개 숏폼'],
  org: ['회의록과 할 일 정리', '자료 조사 요약 보고', '사내 공지와 교육 안내 글'],
};

const partsOf = (str, lead) => { const t = String(str || ''); return (t.startsWith(lead) ? t.slice(1) : t).split('&').filter(Boolean); };
const keyOf = (part) => { try { return decodeURIComponent(part.split('=')[0].replace(/\+/g, ' ')); } catch { return part.split('=')[0]; } };
const valueOf = (part) => { try { return decodeURIComponent((part.split('=')[1] || '').replace(/\+/g, ' ')); } catch { return ''; } };

/** 주소 조각(#handoff=) 먼저, 없으면 ?handoff= 를 읽는다. present: 인계 칸이 있었는지, code: 모양이 맞을 때만 */
function readHandoffCode({ hash = '', search = '' } = {}) {
  const fromHash = partsOf(hash, '#').find((x) => keyOf(x) === 'handoff');
  const fromSearch = partsOf(search, '?').find((x) => keyOf(x) === 'handoff');
  const part = fromHash !== undefined ? fromHash : fromSearch;
  if (part === undefined) return { present: false, code: '', from: '' };
  const raw = valueOf(part).trim().toUpperCase();
  const code = SERVER_CODE_RE.test(raw) || LOCAL_CODE_RE.test(raw) ? raw : '';
  return { present: true, code, from: fromHash !== undefined ? 'hash' : 'search' };
}

/** handoff 칸만 지운 주소. utm_*, askKind, askLabel 같은 다른 검색 칸과 다른 조각은 글자 그대로 둔다 */
function cleanHandoffUrl({ pathname = '/', search = '', hash = '' } = {}) {
  const keptS = partsOf(search, '?').filter((x) => keyOf(x) !== 'handoff');
  const keptH = partsOf(hash, '#').filter((x) => keyOf(x) !== 'handoff');
  return pathname + (keptS.length ? '?' + keptS.join('&') : '') + (keptH.length ? '#' + keptH.join('&') : '');
}

/** 진단 화면에서 철회한 코드인지(공용 기록 synk.handoff.revoked.v1) */
function isRevokedCode(storage, code) {
  if (!code || !storage || typeof storage.getItem !== 'function') return false;
  try {
    const list = JSON.parse(storage.getItem(HANDOFF_REVOKED_KEY) || '[]');
    return Array.isArray(list) && list.some((x) => x && x.code === code);
  } catch { return false; }
}

/** 허용 키의 알려진 값만 남긴다(모르는 키, 모르는 값, 글 조각은 모두 버린다) */
function sanitizePayload(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const key of Object.keys(ALLOWED)) {
    const v = Object.prototype.hasOwnProperty.call(src, key) ? src[key] : undefined;
    if (typeof v === 'string' && ALLOWED[key].includes(v)) out[key] = v;
  }
  return out;
}

const labelsOf = (p) => ({
  role: LABELS.role[p.role] || '',
  bottleneck: LABELS.bottleneck[p.bottleneck] || '',
  budget: LABELS.budget[p.budget] || '',
});

const shopLike = (role) => role === 'store' || role === 'brand';

/** 진단 조건으로 /ai/ 의 대상 단추, 먼저 볼 과정, 3분 체험 주소를 고른다(같은 값이면 늘 같은 결과) */
function recommendAcademy(payload) {
  const p = sanitizePayload(payload);
  const { role, bottleneck } = p;
  let tabId = 'cur-tab-all';
  let courseId = 'talk';
  let oneTaskHref = '/shift/ai-one-task/';
  if (bottleneck === 'ad') {
    courseId = role === 'store' ? 'promo' : 'video';
    tabId = shopLike(role) ? 'cur-tab-shop' : 'cur-tab-all';
    oneTaskHref = '/shift/ai-one-task/?role=shop&task=adCopy';
  } else if (bottleneck === 'workflow') {
    courseId = 'automation';
    tabId = role === 'org' ? 'cur-tab-company' : 'cur-tab-all';
    oneTaskHref = role === 'store' ? '/shift/ai-one-task/?role=shop&task=reply' : '/shift/ai-one-task/?role=office&task=table';
  } else if (bottleneck === 'skill') {
    courseId = role === 'org' ? 'report' : 'talk';
    tabId = role === 'org' ? 'cur-tab-company' : 'cur-tab-all';
    oneTaskHref = '/shift/ai-one-task/?role=office&task=report';
  } else if (bottleneck === 'growth') {
    courseId = shopLike(role) ? 'promo' : 'maker';
    tabId = shopLike(role) ? 'cur-tab-shop' : 'cur-tab-all';
    oneTaskHref = shopLike(role) ? '/shift/ai-one-task/?role=shop&task=promo' : '/shift/ai-one-task/?role=office&task=email';
  }
  return { tabId, courseId, courseTitle: COURSE_TITLES[courseId], oneTaskHref, labels: labelsOf(p) };
}

/** 진단 조건으로 /shift/solio/ 의 기능 단추, 첫 자동화 대상 3개, 3분 체험 주소를 고른다 */
function recommendSolio(payload) {
  const p = sanitizePayload(payload);
  const { role, bottleneck } = p;
  const tabId = bottleneck === 'ad' ? 'st-tab-2' : bottleneck === 'skill' ? 'st-tab-3' : 'st-tab-1';
  const oneTaskHref = role === 'store' ? '/shift/ai-one-task/?role=shop&task=reply'
    : role === 'brand' ? '/shift/ai-one-task/?role=shop&task=promo' : '/shift/ai-one-task/?role=office&task=report';
  return { tabId, targets: (SHIFT_TARGETS[role] || []).slice(), oneTaskHref, labels: labelsOf(p) };
}

const nowMs = (clock) => {
  const v = typeof clock === 'function' ? clock() : clock;
  const t = typeof v === 'number' ? v : Date.parse(v || '');
  return Number.isFinite(t) ? t : Date.now();
};

/** 같은 탭 기록이 이 코드의 것이면 지운다(다 쓴 기록, 거부된 기록, 기한 지난 기록) */
function consumeRecord(storage, code) {
  if (!code || !storage || typeof storage.getItem !== 'function') return;
  try {
    const rec = JSON.parse(storage.getItem(DIAGNOSIS_HANDOFF_KEY) || 'null');
    if (rec && rec.code === code) storage.removeItem(DIAGNOSIS_HANDOFF_KEY);
  } catch {
    try { storage.removeItem(DIAGNOSIS_HANDOFF_KEY); } catch { /* 막힌 저장소 */ }
  }
}

/** LOCAL 코드의 같은 탭 기록: 코드가 같고 기한 안이면 진단 값(거른 것)을, 아니면 null */
function readLocalPayload(storage, code, now) {
  if (!code || !storage || typeof storage.getItem !== 'function') return null;
  try {
    const rec = JSON.parse(storage.getItem(DIAGNOSIS_HANDOFF_KEY) || 'null');
    if (!rec || rec.code !== code) return null;
    const at = Date.parse(rec.expiresAt || '') || (Date.parse(rec.savedAt || '') + MAX_AGE_MS);
    if (!Number.isFinite(at) || now >= at) return null;
    return rec.payload && typeof rec.payload === 'object' ? sanitizePayload(rec.payload) : null;
  } catch { return null; }
}

/** 서버에 묻는다. 닿지 못하면(네트워크, 시간 초과, 넘겨받은 요청 함수 없음) null */
async function postJson(fetchImpl, url, body, timeoutMs) {
  if (typeof fetchImpl !== 'function') return null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch { json = null; }
    return { status: res.status, ok: res.ok === true, json };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 주소를 정리해도 되는 결과(network-error 는 남겨 두고 연결된 뒤 다시 꺼낸다) */
const SETTLED_STATUSES = ['redeemed', 'local', 'consumed', 'gone', 'rejected', 'invalid', 'local-missing'];

/**
 * 진단 이어받기 코드를 1회 꺼낸다. 인계 칸이 없으면 null.
 * 돌려주는 값: { code, status, source: 'server' | 'storage' | 'none', payload, settled }
 *   status: redeemed, local, consumed(409), gone(410 또는 철회 기록), rejected(그 밖의 4xx), invalid, local-missing, network-error
 */
async function redeemPageHandoff({
  targetService = '', hash = '', search = '', storage = null, revokedStorage = null, fetchImpl = null,
  endpoint = HANDOFF_ENDPOINT, clock = null, timeoutMs = REDEEM_TIMEOUT_MS,
} = {}) {
  const { present, code } = readHandoffCode({ hash, search });
  if (!present) return null;
  const done = (status, source = 'none', payload = null) => ({ code, status, source, payload, settled: SETTLED_STATUSES.includes(status) });
  if (!code) return { code: '', status: 'invalid', source: 'none', payload: null, settled: true };
  if (isRevokedCode(revokedStorage, code)) {
    consumeRecord(storage, code);
    return done('gone');
  }

  if (LOCAL_CODE_RE.test(code)) {
    const payload = readLocalPayload(storage, code, nowMs(clock));
    consumeRecord(storage, code);
    // 다른 경로를 추천받은 기록은 이 화면에서 쓰지 않는다
    const wantPath = targetService === 'academy' || targetService === 'shift' ? targetService : '';
    if (!payload || (wantPath && payload.path !== wantPath)) return done('local-missing');
    return done('local', 'storage', payload);
  }

  const url = endpoint ? String(endpoint).replace(/\/+$/, '') + '/redeem' : HANDOFF_REDEEM_URL;
  const res = await postJson(fetchImpl, url, { handoffCode: code, targetService }, timeoutMs);
  if (res && res.ok && res.json && res.json.ok === true && res.json.payload && typeof res.json.payload === 'object') {
    consumeRecord(storage, code);
    return done('redeemed', 'server', sanitizePayload(res.json.payload));
  }
  if (res && (res.status === 409 || res.status === 410)) {
    consumeRecord(storage, code);
    return done(res.status === 409 ? 'consumed' : 'gone');
  }
  if (res && res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
    consumeRecord(storage, code);
    return done('rejected');
  }
  // 서버에 닿지 못함(네트워크, 시간 초과, 5xx, JSON 이 아닌 답): 같은 탭 기록으로 채우지 않고 기록도 지우지 않는다
  return done('network-error');
}

if (typeof document === 'undefined') {
  if (typeof module !== 'undefined') {
    module.exports = {
      HANDOFF_ENDPOINT, HANDOFF_REDEEM_URL, HANDOFF_REVOKED_KEY, DIAGNOSIS_HANDOFF_KEY, TARGET_STORE_KEYS, REDEEM_TIMEOUT_MS,
      SETTLED_STATUSES, LABELS, COURSE_TITLES, SHIFT_TARGETS, ALLOWED,
      readHandoffCode, cleanHandoffUrl, isRevokedCode, sanitizePayload, recommendAcademy, recommendSolio, redeemPageHandoff,
    };
  }
  return;
}

/* ───────── 브라우저 동작 ───────── */
const main = document.querySelector('[data-handoff-target]');
const bar = document.getElementById('diagBanner');
const target = main && main.getAttribute('data-handoff-target');
if (!main || !bar || !Object.prototype.hasOwnProperty.call(TARGET_STORE_KEYS, target)) return;
const storeKey = TARGET_STORE_KEYS[target];
const safe = (name) => { try { return window[name] || null; } catch { return null; } };
const tabStore = safe('sessionStorage');
const sharedStore = safe('localStorage');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let active = '';

const el = (tag, attrs, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  if (text) n.textContent = text;
  return n;
};
const ai = () => (window.__synkAi && typeof window.__synkAi === 'object' ? window.__synkAi : null);

function forget() {
  try { if (tabStore) tabStore.removeItem(storeKey); } catch { /* 막힌 저장소 */ }
}
function readSaved() {
  try {
    const rec = JSON.parse((tabStore && tabStore.getItem(storeKey)) || 'null');
    if (!rec || typeof rec.code !== 'string' || !(SERVER_CODE_RE.test(rec.code) || LOCAL_CODE_RE.test(rec.code))) return null;
    return { code: rec.code, payload: sanitizePayload(rec.payload) };
  } catch { return null; }
}
function keep(code, payload) {
  try { if (tabStore) tabStore.setItem(storeKey, JSON.stringify({ code, payload })); } catch { /* 이 창에서만 반영한다 */ }
}

function hide() {
  bar.hidden = true;
  bar.classList.remove('is-err');
  bar.replaceChildren();
}
function closeBtn() {
  const b = el('button', { type: 'button', class: 'diag-close' }, '안내 닫기');
  b.addEventListener('click', revoke);
  return b;
}
function frame(label, text, actions, err, extra = null) {
  bar.classList.toggle('is-err', Boolean(err));
  const body = el('div', { class: 'diag-body' });
  body.append(el('span', { class: 'diag-label' }, label), el('p', { class: 'diag-text' }, text));
  if (extra) body.append(extra);
  const row = el('div', { class: 'diag-actions' });
  row.append(...actions, closeBtn());
  bar.replaceChildren(body, row);
  bar.hidden = false;
}

const NOTES = {
  consumed: '이미 사용한 진단 이어받기 코드입니다. 다시 진단하시려면 60초 맞춤 진단을 열어 주시기 바랍니다.',
  gone: '만료되었거나 동의가 철회된 코드입니다. 필요하시면 60초 맞춤 진단에서 새로 받으실 수 있습니다.',
  rejected: '이 페이지에서 사용할 수 없는 이어받기 코드입니다.',
  invalid: '이어받기 코드 형식을 확인하지 못했습니다.',
  'local-missing': '임시 저장된 진단 기록을 찾지 못했습니다. 60초 맞춤 진단에서 다시 진행해 주시기 바랍니다.',
  'network-error': '지금은 서버에 연결할 수 없어 진단 내용을 불러오지 못했습니다. 연결된 뒤 새로 고침해 주시기 바랍니다.',
};

function showError(status) {
  const go = el('a', { class: 'btn', href: '/diagnosis/' }, '60초 맞춤 진단으로 이동');
  frame('60초 진단 이어받기', NOTES[status] || NOTES.invalid, [go], true);
}

function condOf(labels) {
  const parts = [];
  if (labels.role) parts.push('업종: ' + labels.role);
  if (labels.bottleneck) parts.push('병목: ' + labels.bottleneck);
  if (labels.budget) parts.push('예산: ' + labels.budget);
  return parts.length ? '진단 조건(' + parts.join(', ') + ')' : '진단 조건';
}

function noteOf(labels) {
  const parts = [labels.role, labels.bottleneck, labels.budget ? '예산 ' + labels.budget : ''].filter(Boolean);
  return parts.length ? '60초 진단 조건: ' + parts.join(', ') : '';
}

function applyAcademy(payload) {
  const rec = recommendAcademy(payload);
  const hook = ai();
  if (hook) {
    if (typeof hook.selectCourse === 'function') hook.selectCourse(rec.tabId, rec.courseId);
    if (typeof hook.setDiagNote === 'function') hook.setDiagNote(noteOf(rec.labels));
  }
  const ask = el('button', { type: 'button', class: 'btn' }, '이 과정으로 출강 문의하기');
  ask.addEventListener('click', () => { const h = ai(); if (h && typeof h.askCourse === 'function') h.askCourse(rec.courseTitle); });
  const try3 = el('a', { class: 'btn ghost', href: rec.oneTaskHref }, '관련 업무 3분 체험하기');
  frame('60초 진단 이어받기', condOf(rec.labels) + '에 맞춰 「' + rec.courseTitle + '」 과정을 먼저 열어 두었습니다.', [ask, try3], false);
}

function applyShift(payload) {
  const rec = recommendSolio(payload);
  const tab = document.getElementById(rec.tabId);
  if (tab) tab.click();
  const list = rec.targets.length ? el('ul', { class: 'diag-list' }) : null;
  if (list) rec.targets.forEach((item) => list.append(el('li', {}, item)));
  const text = rec.targets.length
    ? condOf(rec.labels) + '에 맞춘 첫 자동화 추천 3가지입니다.'
    : '진단 조건에 맞는 솔리오 기능을 먼저 열어 두었습니다.';
  const get = el('a', { class: 'btn', href: '#platform' }, 'PC 앱 내려받기');
  const try3 = el('a', { class: 'btn ghost', href: rec.oneTaskHref }, '3분 웹 체험 먼저 해 보기');
  frame('60초 진단 이어받기', text, [get, try3], false, list);
}

function apply(code, payload, fresh) {
  active = code;
  if (target === 'academy') applyAcademy(payload); else applyShift(payload);
  if (fresh) bar.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
}

function revoke() {
  forget();
  active = '';
  hide();
  const hook = ai();
  if (hook && typeof hook.setDiagNote === 'function') hook.setDiagNote('');
}

// 이전에 이어받은 기록: 철회된 코드면 바로 지운다
const saved = readSaved();
if (saved && isRevokedCode(sharedStore, saved.code)) forget();

let running = false;
async function run() {
  if (running) return;
  running = true;
  try {
    const out = await redeemPageHandoff({
      targetService: target, hash: location.hash, search: location.search, storage: tabStore, revokedStorage: sharedStore,
      fetchImpl: typeof fetch === 'function' ? (url, init) => fetch(url, init) : null,
    });
    if (!out) {
      const back = readSaved();
      if (back) apply(back.code, back.payload, false);
      return;
    }
    if (out.settled) {
      try { history.replaceState(history.state, '', cleanHandoffUrl(location)); } catch { /* 주소만 그대로 둔다 */ }
    }
    if ((out.status === 'redeemed' || out.status === 'local') && out.payload) {
      if (isRevokedCode(sharedStore, out.code)) {
        revoke();
        showError('gone');
        return;
      }
      keep(out.code, out.payload);
      apply(out.code, out.payload, true);
      return;
    }
    showError(out.status);
    if (out.status === 'network-error') {
      addEventListener('online', function retry() { removeEventListener('online', retry); run(); });
    }
  } finally {
    running = false;
  }
}
run();
addEventListener('hashchange', () => {
  if (readHandoffCode(location).present) run();
});

// 진단 화면이 다른 탭에서 동의를 철회하면 이 화면에 반영한 조건과 세션 기록을 바로 지운다
addEventListener('storage', (e) => {
  if (e.key !== HANDOFF_REVOKED_KEY && e.key !== null) return;
  const stored = readSaved();
  if ((active && isRevokedCode(sharedStore, active)) || (stored && isRevokedCode(sharedStore, stored.code))) revoke();
});
})();
