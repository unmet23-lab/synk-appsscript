/* 사장님이 적은 「우리 가게 한 장」을 이 기기에 두고 꺼낸다.
 * synk.im의 다른 화면(사장님 업무실, 60초 견적 진단)도 이 파일로 같은 한 장을 읽는다. 열쇠와 꼴을 바꾸면 그 화면들도 함께 고친다.
 * 이 기기에만 둔다. 어디로도 보내지 않는다. */
import { cleanSheet, countLines, sheetFrom } from './shop-sheet.mjs';

export const KEY = 'synk_shop_sheet_v1';

/** { sheet, at, sent } 또는 null. at은 마지막으로 적은 때(ms), sent는 마지막으로 보낸 때와 그때의 한 장 */
export function loadSheet(box = globalThis.localStorage) {
  try {
    const raw = JSON.parse(box.getItem(KEY));
    if (!raw || raw.v !== 1) return null;
    const sheet = cleanSheet(raw.sheet);
    if (!countLines(sheet)) return null;
    const at = Number.isFinite(raw.at) ? raw.at : 0;
    const sent = raw.sent && Number.isFinite(raw.sent.at) ? { at: raw.sent.at, sheet: cleanSheet(raw.sent.sheet) } : null;
    return { sheet, at, sent };
  } catch { return null; }
}

/** 저장하면 true. 저장할 수 없는 브라우저(비공개 창, 꽉 찬 저장소)면 false */
export function saveSheet({ sheet, sent = null, at = Date.now() }, box = globalThis.localStorage) {
  try { box.setItem(KEY, JSON.stringify({ v: 1, sheet: cleanSheet(sheet), at, ...(sent ? { sent: { at: sent.at, sheet: cleanSheet(sent.sheet) } } : {}) })); return true; }
  catch { return false; }
}
export function forgetSheet(box = globalThis.localStorage) { try { box.removeItem(KEY); return true; } catch { return false; } }

/** 사장님 업무실의 가게 비서에 저장해 둔 가게 정보를 한 장으로 읽는다. 한 장이 아직 없을 때 다시 묻지 않으려고 쓴다. 없으면 null */
export function fromDesk(box = globalThis.localStorage) {
  try {
    const p = JSON.parse(box.getItem('synk_owners_desk_v1')).state.profile;
    const rules = [p.hours && `영업시간: ${p.hours}`, p.rules, p.region && `위치: ${p.region}`].filter(Boolean).join('\n');
    const sheet = sheetFrom('desk', { ...p, rules });
    return countLines(sheet) ? sheet : null;
  } catch { return null; }
}

export const sameSheet = (a, b) => JSON.stringify(cleanSheet(a)) === JSON.stringify(cleanSheet(b));

/** 새로 들어온 한 장을 합친다. 빈 줄만 채우고, 이미 다른 글이 있는 줄은 고르게 남긴다 → { sheet, filled: [id], clash: [{ id, mine, theirs }] } */
export function mergeSheet(mine, theirs) {
  const a = cleanSheet(mine), b = cleanSheet(theirs), sheet = { ...a }, filled = [], clash = [];
  for (const id of Object.keys(b)) {
    if (!a[id]) { sheet[id] = b[id]; filled.push(id); }
    else if (a[id] !== b[id]) clash.push({ id, mine: a[id], theirs: b[id] });
  }
  return { sheet: cleanSheet(sheet), filled, clash };
}
