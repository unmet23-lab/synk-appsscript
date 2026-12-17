// 렌더러 방 등록부(솔리오 통합 합류 설계 5-6절). 제품은 {key, slot, able(state), mount({doc, api, onClose}), keywords} 한 벌로 붙는다.
// - 자리는 대화 창(talk)과 오버레이(overlay)가 따로이고, 자리마다 동시에 하나만 연다. 축 방(axis)의 묶음과 옛 열쇠 별칭은 축 목록(solio-oneclick-hub.mjs)이 정한다.
// - api는 방을 여는 순간의 계정 열쇠로 묶어 만든다. 닫으면 끊어서, 닫힌 방이 남긴 예약 콜백이 불려도 메인으로 가지 않는다.
// - 화면(orb-face.mjs)은 이 모듈에 열기, 닫기, 계정 열쇠와 꺼진 제품만 알린다
import { PRODUCT_ROOMS } from './products/index.mjs';
import { PRODUCT_MENU_ITEMS } from './products/menu.generated.mjs';

// 사무실 「현황」 방의 옛 열쇠 별칭은 축 목록과 한자리에서 정한다(solio-oneclick-hub.mjs)
export { STATUS_ROOM, STATUS_CELLS, axisRoomOf } from './solio-oneclick-hub.mjs';

export const ROOM_SLOTS = Object.freeze(['talk', 'overlay']);
const SLOTS = Object.freeze(['talk', 'overlay', 'axis']);
const KEY = /^[a-z][a-z0-9-]{0,31}$/;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/* 계정 열쇠: auth의 세대와 그 세대에서 정착한 회원. 정착하기 전이면 member가 null이다. 꼴이 아니면 null */
export function readAuthKey(v) {
  if (!isObj(v)) return null;
  return Object.freeze({ generation: v.generation ?? null, member: typeof v.member === 'string' && v.member ? v.member : null });
}
export const sameAuthKey = (a, b) => !!a && !!b && a.generation === b.generation && a.member === b.member;

const ROOM_CLOSED = () => Promise.resolve({ ok: false, code: 'ROOM_CLOSED' });
/* 방에 넘기는 api. 닫은 뒤의 부름은 메인으로 보내지 않고, 방이 넘긴 콜백도 닫은 뒤에는 부르지 않으며, 걸어 둔 구독은 닫을 때 푼다 */
export function gateApi(source) {
  const gate = { open: true, offs: new Set() };
  const wrapFn = fn => (...args) => {
    if (!gate.open) return ROOM_CLOSED();
    const out = fn(...args.map(a => (typeof a === 'function' ? (...v) => (gate.open ? a(...v) : undefined) : a)));
    if (typeof out !== 'function') return out;
    // 구독을 거는 순간 온 알림에서 방이 스스로 닫혔으면 바로 푼다
    if (!gate.open) { try { out(); } catch { /* 이미 풀렸다 */ } return () => {}; }
    const off = () => { if (!gate.offs.delete(off)) return; out(); };
    gate.offs.add(off);
    return off;
  };
  const wrap = v => Object.freeze(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'function' ? wrapFn(x) : isObj(x) ? wrap(x) : x])));
  return {
    api: wrap(isObj(source) ? source : {}),
    cut() { if (!gate.open) return; gate.open = false; for (const off of [...gate.offs]) { try { off(); } catch { /* 이미 풀렸다 */ } } gate.offs.clear(); },
  };
}

export function createRoomRegistry({ products = PRODUCT_ROOMS, menu = PRODUCT_MENU_ITEMS, bridge = () => globalThis.window?.synkDesktop, getDoc = () => globalThis.document, onClosed = () => {}, log = (...a) => console.warn('[room-registry]', ...a) } = {}) {
  const byKey = new Map(), open = new Map();
  let disabled = new Set();
  for (const p of Array.isArray(products) ? products : []) {
    if (!isObj(p) || !KEY.test(p.key || '') || !SLOTS.includes(p.slot) || typeof p.mount !== 'function' || byKey.has(p.key)) { log('제품 줄이 틀려 뺀다', p?.key); continue; }
    byKey.set(p.key, p);
  }
  const find = key => (typeof key === 'string' && !disabled.has(key) ? byKey.get(key) || null : null);
  /* 이 제품의 다리(preload 생성 구역의 bind)가 있는가. 조각이 실행 중 오류를 내면 묶음이 빠져 여기서 걸린다 */
  const binder = p => { const b = bridge()?.[p.bridge || p.key]; return typeof b?.bind === 'function' ? b.bind : null; };
  function able(key, state) {
    const p = find(key);
    if (!p || !binder(p)) return false;
    try { return typeof p.able === 'function' ? p.able(state) === true : true; } catch { return false; }
  }
  function shut(slot, { quiet = false } = {}) {
    const room = open.get(slot);
    if (!room) return false;
    open.delete(slot);
    room.gate.cut();
    try { typeof room.handle === 'function' ? room.handle() : room.handle?.unmount?.(); } catch (error) { log(room.key, error?.message || 'unmount'); }
    if (!quiet) onClosed(slot, room.key);
    return true;
  }
  return {
    find,
    able,
    /* 명세로 붙은 제품의 열쇠인가(꺼져 있어도 참). 손으로 적은 방과 가르는 데 쓴다 */
    has: key => byKey.has(key),
    keys: () => [...byKey.keys()],
    openIn: slot => open.get(slot)?.key || null,
    /* 방을 연다. 열지 못하면 false이고 아무것도 남기지 않는다 */
    open(key, { state = null, authKey = null } = {}) {
      const p = find(key), who = readAuthKey(authKey);
      if (!p || !who?.member || open.has(p.slot) || !able(key, state)) return false;
      let api = null;
      try { api = binder(p)({ generation: who.generation, member: who.member }); } catch { api = null; }
      if (!isObj(api)) return false;
      const room = { key, authKey: who, gate: gateApi(api), handle: null };
      open.set(p.slot, room);
      const close = () => (open.get(p.slot) === room ? shut(p.slot) : false);
      try { room.handle = p.mount({ doc: getDoc(), api: room.gate.api, onClose: close }) || null; }
      catch (error) { log(key, error?.message || 'mount'); if (open.get(p.slot) === room) shut(p.slot, { quiet: true }); return false; }
      // 여는 도중에 스스로 닫은 방은 정리 함수를 이제야 받았다
      if (open.get(p.slot) !== room) { try { typeof room.handle === 'function' ? room.handle() : room.handle?.unmount?.(); } catch { /* 이미 닫혔다 */ } return false; }
      return true;
    },
    close: slot => shut(slot),
    closeAll() { let n = 0; for (const slot of [...open.keys()]) if (shut(slot)) n += 1; return n; },
    /* 계정 열쇠가 바뀌면 그 열쇠로 연 방을 닫는다. 같은 열쇠의 알림(토큰 갱신, 확인 중)에서는 그대로 둔다 */
    keyChanged(authKey) { const who = readAuthKey(authKey); for (const [slot, room] of [...open]) if (!who?.member || !sameAuthKey(room.authKey, who)) shut(slot); },
    /* 메인이 끈 제품. 메뉴에서 숨기고 열려 있으면 닫는다. 바뀌었으면 true */
    setDisabled(list) {
      const next = new Set((Array.isArray(list) ? list : []).filter(k => typeof k === 'string'));
      const same = next.size === disabled.size && [...next].every(k => disabled.has(k));
      if (same) return false;
      disabled = next;
      for (const [slot, room] of [...open]) if (disabled.has(room.key)) shut(slot);
      return true;
    },
    /* 커스텀 목록과 Ctrl+K에 설 항목(명세의 메뉴에서 생성). 지금 열 수 있는 것만 */
    items(state) {
      return menu.filter(m => able(m.product, state)).map(m => ({ ...m, keywords: [...new Set([...(m.keywords || []), ...(byKey.get(m.product)?.keywords || [])])] }));
    },
  };
}
