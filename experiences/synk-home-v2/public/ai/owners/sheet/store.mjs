/* 사장님이 적은 「우리 가게 한 장」을 이 기기에 두고 꺼낸다.
 * synk.im의 다른 화면(사장님 업무실, 60초 견적 진단)도 이 파일로 같은 한 장을 읽는다. 열쇠와 꼴을 바꾸면 그 화면들도 함께 고친다.
 * 이 기기에만 둔다. 어디로도 보내지 않는다. */
import { cleanSheet, countLines, sheetFrom } from './shop-sheet.mjs';

export const KEY = 'synk_shop_sheet_v1';
/* 저장을 막아 둔 브라우저에서는 저장소를 부르기만 해도 오류가 난다. 그때는 저장소가 없는 것으로 친다 */
const store = name => { try { return globalThis[name]; } catch { return null; } };

/** { sheet, at, sent } 또는 null. at은 마지막으로 적은 때(ms), sent는 마지막으로 보낸 때와 그때의 한 장 */
export function loadSheet(box = store('localStorage')) {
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
export function saveSheet({ sheet, sent = null, at = Date.now() }, box = store('localStorage')) {
  try { box.setItem(KEY, JSON.stringify({ v: 1, sheet: cleanSheet(sheet), at, ...(sent ? { sent: { at: sent.at, sheet: cleanSheet(sent.sheet) } } : {}) })); return true; }
  catch { return false; }
}
/** 한 장을 지운다. 글은 남기지 않고 지웠다는 표시만 두어, 다음에 열 때 업무실의 글로 저절로 다시 채우지 않는다 */
const WIPED = 'synk_shop_sheet_wiped';
export function forgetSheet(box = store('localStorage')) { try { box.removeItem(KEY); box.setItem(WIPED, '1'); return true; } catch { return false; } }
export const wiped = (box = store('localStorage')) => { try { return box.getItem(WIPED) === '1'; } catch { return false; } };
/** 이 브라우저가 글을 남겨 주는가. 저장을 막아 두었으면 false */
export function canKeep(box = store('localStorage')) { try { box.setItem(`${KEY}_try`, '1'); box.removeItem(`${KEY}_try`); return true; } catch { return false; } }

/** 이 화면에서 고친 줄만 저장본에 얹는다. 두 창에서 함께 적어도 서로가 적은 줄을 지우지 않는다.
 *  sheet: 이 화면의 한 장, edits: 고친 줄 { id: 글, 지웠으면 '' }, sent: 이 화면이 아는 마지막 보냄 → { sheet, sent, saved }. 저장하지 못하면 sheet는 이 화면의 글 그대로다 */
export function putSheet({ sheet, edits = {}, sent = null }, box = store('localStorage')) {
  const was = loadSheet(box), all = cleanSheet({ ...(was?.sheet ?? (wiped(box) ? {} : sheet)), ...edits });
  const last = [was?.sent, sent].filter(Boolean).sort((a, b) => b.at - a.at)[0] ?? null;
  const saved = countLines(all) ? saveSheet({ sheet: all, sent: last }, box) : forgetSheet(box);
  return { sheet: saved ? all : sheet, sent: last, saved };
}

/* 아직 고르지 않은 글: 다른 화면이 넘겼거나 붙여 넣은 한 장이 이미 적힌 글과 다를 때, 고르기 전에 새로 고쳐도 잃지 않게 이 창에만 맡겨 둔다 */
const HELD = 'synk_shop_sheet_in';
export function holdSheet(sheet, box = store('sessionStorage')) {
  try { if (countLines(sheet)) box.setItem(HELD, JSON.stringify(cleanSheet(sheet))); else box.removeItem(HELD); } catch {}
}
export function heldSheet(box = store('sessionStorage')) {
  try { const sheet = cleanSheet(JSON.parse(box.getItem(HELD))); return countLines(sheet) ? sheet : null; } catch { return null; }
}

/** 업무실의 영업시간, 규칙, 위치 세 칸은 한 장의 운영 조건 한 줄로 잇는다. 업무실(desk/start.js)도 이 글로 견주어, 고치지 않은 칸을 다르다고 하지 않는다 */
export const deskTerms = p => [p.hours && `영업시간: ${p.hours}`, p.rules, p.region && `위치: ${p.region}`].filter(Boolean).join('\n');
/** 사장님 업무실의 가게 비서에 저장해 둔 가게 정보를 한 장으로 읽는다. 한 장이 아직 없을 때 다시 묻지 않으려고 쓴다. 없으면 null */
export function fromDesk(box = store('localStorage')) {
  try {
    const p = JSON.parse(box.getItem('synk_owners_desk_v1')).state.profile;
    const sheet = sheetFrom('desk', { ...p, rules: deskTerms(p) });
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
