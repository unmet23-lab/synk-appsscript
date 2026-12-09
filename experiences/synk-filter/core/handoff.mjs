// SYNK Filter → Think 넘김과 할 일 문장 복사 (WaveC v0.6 3.4절, 3.5절)
// - 기본 순수 메모리 모드(persistLocal: false)나 Think 수신 미배포(ENABLE_THINK_HANDOFF = false)에서는
//   localStorage['synk.handoff.v1']에 1바이트도 쓰지 않고, 정리 문구를 클립보드에 복사한다.
// - Opt-in + 개통 뒤에만 공용 Web Locks 'synk.handoff.v1.write' 안에서 1회용 꾸러미를 쓴다:
//   UTF-8 2KB 상한, 10분 만료, 대기 3개, sources 최대 1건, 512자 넘는 URL은 자르지 않고 url: null + urlOmittedTooLong: true,
//   thirdParty는 카드의 실제 불리언 그대로, sensitive_raw는 넘기지 않음, 창이 열린 뒤에만 쓰므로 팝업 차단이면 저장값 변화 0, 깨진 공용 열쇠는 STORAGE_LOCKED로 덮어쓰지 않음
// - 받는 쪽(Think)은 v · handoffId · expiresAt · thirdParty · subjectId 일치를 검사하고 모두 맞을 때만 한 번 꺼낸 뒤 그 항목만 지운다(takeHandoff).
// DOM 의존 없음(storage · locks · openWindow · clipboard 주입).

import { FILTER_COPY } from './copy.mjs';
import { todoLine } from './brief-script.mjs';
import { STORE } from './storage.mjs';

export const ENABLE_THINK_HANDOFF = false;
export const HANDOFF = Object.freeze({ KEY: 'synk.handoff.v1', LOCK: 'synk.handoff.v1.write', MAX_BYTES: 2048, TTL_MS: 10 * 60 * 1000, MAX_PENDING: 3, URL_MAX: 512, THINK_URL: 'https://synk.im/think/' });
const PRESET = Object.freeze({ opportunity: '새 기획 세우기', risk: '어려운 결정 내리기', evidence: '자유 정리', none: '자유 정리' });
const utf8Bytes = (s) => new TextEncoder().encode(String(s)).length;
const randHex = (rng, n) => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join('');

/** Think에 바로 붙여 넣을 정리 문구(제목 · 왜 · 사실 · 출처) */
export function thinkText(card) {
  const lines = [card.title, card.why, ...(card.facts || [])];
  if (card.siteName || card.sourceUrl) lines.push([card.siteName, card.sourceUrl].filter(Boolean).join(' '));
  return lines.filter(Boolean).join('\n');
}

/** 공용 열쇠 읽기. 비었으면 [], 깨졌거나 배열이 아니면 null(다른 앱 자료일 수 있으니 덮어쓰지 않는다). */
function readList(storage) {
  const raw = storage.getItem(HANDOFF.KEY);
  if (raw == null || raw === '') return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : null; } catch { return null; }
}
function writeList(storage, list) {
  if (list.length) storage.setItem(HANDOFF.KEY, JSON.stringify(list)); else storage.removeItem(HANDOFF.KEY);
}
const LOCKED = Object.freeze({ ok: false, code: 'STORAGE_LOCKED' });
/** 만료 시각이 읽히고 아직 지나지 않았는가 */
const expiryOf = (x) => (typeof x?.expiresAt === 'string' ? Date.parse(x.expiresAt) : NaN); // 글자가 아니면([1] 등) 깨진 값이다
const alive = (x, now) => { const exp = expiryOf(x); return Number.isFinite(exp) && exp >= now; };

/** 다른 앱 항목의 만료 시각이 깨졌는가(지우지 않고 잠근다) */
const foreignBroken = (list) => list.some((x) => x?.source !== 'filter' && !Number.isFinite(expiryOf(x)));
const validSubject = (s) => typeof s === 'string' && s.length > 0;
const SENS_RANK = Object.freeze(['daily_taste', 'work_strength', 'sensitive_derived', 'sensitive_raw']);
/** 카드와 목표 가운데 더 엄격한 민감 등급. 모르는 등급이면 null */
function strictest(card) {
  const ranks = [card.sensitivity, card.goalSensitivity].map((s) => SENS_RANK.indexOf(s ?? 'daily_taste'));
  return ranks.includes(-1) ? null : SENS_RANK[Math.max(...ranks)];
}
/** 세대를 따로 주지 않으면 기기의 Filter meta에서 읽는다(없으면 null) */
function diskGeneration(storage) {
  try { const m = JSON.parse(storage.getItem(STORE.META_KEY)); return m ? { subjectId: m.subjectId, wipeEpoch: m.wipeEpoch } : null; } catch { return null; }
}

/** 넘김 꾸러미 만들기(2KB 안에 들 때까지 사실을 덜어 낸다. 그래도 넘치면 null) */
export function buildPackage(card, { subjectId, now, rng }) {
  const sensitivity = strictest(card);
  if (!validSubject(subjectId) || !sensitivity) return null;
  const createdAt = new Date(now).toISOString();
  const url = card.sourceUrl && /^https:\/\//.test(card.sourceUrl) ? card.sourceUrl : null;
  const sources = !url ? [] : [url.length > HANDOFF.URL_MAX ? { url: null, siteName: card.siteName || '', urlOmittedTooLong: true } : { url, siteName: card.siteName || '', urlOmittedTooLong: false }];
  const pkg = {
    v: 1, source: 'filter', kind: 'filter_card', handoffId: `h_${randHex(rng, 12)}`, subjectId, createdAt, expiresAt: new Date(now + HANDOFF.TTL_MS).toISOString(), compartmentId: 'personal',
    topic: String(card.title || '').slice(0, 80), why: String(card.why || '').slice(0, 90), facts: (card.facts || []).slice(0, 2).map((f) => String(f).slice(0, 60)), sources,
    suggestedPreset: PRESET[card.kind] || PRESET.none, sensitivity, thirdParty: card.thirdParty === true,
  };
  while (utf8Bytes(JSON.stringify(pkg)) > HANDOFF.MAX_BYTES && pkg.facts.length) pkg.facts.pop();
  if (utf8Bytes(JSON.stringify(pkg)) > HANDOFF.MAX_BYTES) return null;
  return pkg;
}

/** 만료 청소(공용 락 안) */
export async function cleanupExpired({ storage, locks, now = Date.now() }) {
  if (!storage || !locks) return { removed: 0 };
  return locks.request(HANDOFF.LOCK, async () => {
    const list = readList(storage);
    if (!list || foreignBroken(list)) return { ...LOCKED, removed: 0 };
    const keep = list.filter((x) => alive(x, now));
    if (keep.length !== list.length) writeList(storage, keep);
    return { removed: list.length - keep.length };
  });
}

/** 기록 지우기 · 로그아웃 · 계정 전환: Filter가 쓴 현재 주체 항목만 지운다(Think 등 다른 항목은 그대로). */
export async function removeFilterItems({ storage, locks, subjectId }) {
  if (!storage || !locks) return { removed: 0 };
  return locks.request(HANDOFF.LOCK, async () => {
    const list = readList(storage);
    if (!list) return { ...LOCKED, removed: 0 };
    if (!list.length) return { removed: 0 };
    const keep = list.filter((x) => !(x?.source === 'filter' && x?.subjectId === subjectId));
    if (keep.length !== list.length) writeList(storage, keep);
    return { removed: list.length - keep.length };
  });
}

/**
 * handoffToThink({ card, subjectId, persistLocal, enabled, storage, locks, openWindow, clipboard, now, rng, getGeneration, wipeEpoch })
 * 시작 때의 세대(getGeneration · wipeEpoch, 없으면 기기 meta)가 최종 쓰기 잠금 안에서 바뀌었으면 저장하지 않는다.
 * getGeneration을 주어도 기기 meta를 함께 대조한다(다른 탭의 삭제 · 계정 전환은 이 탭의 메모리 세대에 보이지 않는다).
 * → { mode: 'copy' | 'handoff', ok, notice, code? }
 */
export async function handoffToThink({ card, subjectId, persistLocal = false, enabled = ENABLE_THINK_HANDOFF, storage = null, locks = null, openWindow = null, clipboard = null, now = Date.now(), rng = Math.random, getGeneration = () => diskGeneration(storage), wipeEpoch = null }) {
  const copyFallback = async (code = null) => {
    const copied = await writeClipboard(clipboard, thinkText(card));
    if (!copied) return { mode: 'copy', ok: false, copied: false, code: code || 'VALUE', notice: FILTER_COPY.errors[code] || FILTER_COPY.errors.VALUE };
    return { mode: 'copy', ok: true, copied: true, code, notice: FILTER_COPY.settings.copiedForThink };
  };
  if (!persistLocal || !enabled || !storage || !locks || typeof openWindow !== 'function') return copyFallback();
  if (!strictest(card) || strictest(card) === 'sensitive_raw') return copyFallback('SENSITIVE_BLOCKED');
  const start = getGeneration(), startDisk = diskGeneration(storage);
  const matches = (g) => g.subjectId === subjectId && g.wipeEpoch === (wipeEpoch ?? start?.wipeEpoch ?? startDisk?.wipeEpoch);
  const sameGen = () => {
    const g = getGeneration(), disk = diskGeneration(storage);
    if (disk ? !matches(disk) : startDisk) return false; // 시작 때 있던 기기 meta가 사라졌으면 다른 탭이 지운 것이다
    return g ? matches(g) : !start && wipeEpoch === null;
  };
  const cancelled = { mode: 'copy', ok: false, copied: false, code: 'AUTH_CHANGED', notice: FILTER_COPY.errors.AUTH_CHANGED };
  if (!sameGen()) return cancelled;
  const pkg = buildPackage(card, { subjectId, now, rng });
  if (!pkg) return copyFallback('VALUE');
  // 공용 열쇠가 깨져 있으면 창을 열지도, 덮어쓰지도 않는다.
  const readable = await locks.request(HANDOFF.LOCK, async () => { const l = readList(storage); return !!l && !foreignBroken(l); });
  if (!readable) return copyFallback('STORAGE_LOCKED');
  // 창이 열린 뒤에만 오래된 대기 항목을 덜어 내고 새 꾸러미를 쓴다(팝업 차단이면 저장값은 그대로).
  const win = openWindow(`${HANDOFF.THINK_URL}#from=filter&h=${pkg.handoffId}`);
  if (win === null || win === undefined) return copyFallback('POPUP_BLOCKED');
  const saved = await locks.request(HANDOFF.LOCK, async () => {
    const cur = readList(storage);
    if (!cur || foreignBroken(cur)) return false;
    if (!sameGen()) return 'stale';
    const list = cur.filter((x) => alive(x, now));
    const mine = list.filter((x) => x?.source === 'filter' && x?.subjectId === subjectId);
    while (mine.length >= HANDOFF.MAX_PENDING) { const old = mine.shift(); list.splice(list.indexOf(old), 1); }
    list.push(pkg);
    writeList(storage, list);
    return true;
  });
  if (saved === 'stale') return cancelled;
  if (!saved) return copyFallback('STORAGE_LOCKED');
  return { mode: 'handoff', ok: true, handoffId: pkg.handoffId };
}

/** 받는 쪽 도우미: 판본 · ID · 만료 · 주체가 모두 맞을 때만 꺼내고 그 항목만 지운다. 안 맞으면 남의 항목을 건드리지 않는다. */
export async function takeHandoff({ storage, locks, handoffId, subjectId, now = Date.now() }) {
  if (!storage || !locks || !validSubject(subjectId)) return { ok: false, code: 'VALUE' };
  return locks.request(HANDOFF.LOCK, async () => {
    const list = readList(storage);
    if (!list) return { ...LOCKED };
    const idx = list.findIndex((x) => x?.handoffId === handoffId);
    if (idx < 0) return { ok: false, code: 'RELAY_EXPIRED' };
    const x = list[idx];
    if (x.subjectId !== subjectId || x.source !== 'filter') return { ok: false, code: 'VALUE' };
    if (x.v !== 1 || typeof x.thirdParty !== 'boolean' || !/^h_[0-9a-f]{12}$/.test(String(x.handoffId))) return { ok: false, code: 'VALUE' };
    const exp = expiryOf(x);
    if (!Number.isFinite(exp) || exp < now) {
      // 만료되었거나 만료 시각이 깨진 그 항목만 바로 지운다(다른 항목은 그대로).
      list.splice(idx, 1);
      writeList(storage, list);
      return { ok: false, code: 'RELAY_EXPIRED' };
    }
    list.splice(idx, 1);
    writeList(storage, list);
    return { ok: true, item: x };
  });
}

/** 클립보드 쓰기. writeText가 없거나 거절되면 false */
async function writeClipboard(clipboard, text) {
  if (typeof clipboard?.writeText !== 'function') return false;
  try { await clipboard.writeText(text); return true; } catch { return false; }
}

/** 할 일 문장 복사(웹 1단계). 일감 연결은 7단계 전까지 RELAY_ROUTE로 닫혀 있다. */
export async function copyTodo(card, clipboard) {
  const line = todoLine(card);
  if (!(await writeClipboard(clipboard, line))) return { ok: false, code: 'VALUE', line };
  return { ok: true, line };
}
export const sendToTasks = () => ({ ok: false, code: 'RELAY_ROUTE' });
