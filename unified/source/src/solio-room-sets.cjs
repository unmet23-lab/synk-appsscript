'use strict';
// 솔리오 사무실의 방과 친구 옷(유호님 12-24 「이대로 준비해」): 호두나무 서재는 모두에게 무료, 동네 빵집은 나중에 팔 첫 상품이다.
// - 한 벌은 방 하나와 여섯 친구의 옷이다. 한 벌로 고르거나 방과 옷을 따로 고른다.
// - 고른 것은 회원 설정(solio-user-prefs.cjs)의 room과 wear 두 칸에 남는다. 산 기록은 여기 적지 않고 owned로 받는다.
// - 그림은 assets/office-mini/에 있다. 방 room_<id>.webp, 옷 <친구>_<몸짓>.<id>.webm. oak는 옷 이름을 붙이지 않는다.
// - free가 아닌 것은 파는 것이다. price가 null이면 아직 팔지 않으며, 가진 사람이 없으면 화면에 나오지 않는다.
const ROOM_SETS = Object.freeze([
  Object.freeze({id: 'oak', name: '참나무 사무실', free: true, price: null}),
  Object.freeze({id: 'walnut', name: '호두나무 서재', free: true, price: null}),
  Object.freeze({id: 'bakery', name: '동네 빵집', free: false, price: null}),
]);
const BASE_SET = 'oak';
/* 저장해 둘 수 있는 이름의 꼴. 이 판이 모르는 이름도 이 꼴이면 지우지 않고 둔다(새 판에서 고른 방을 옛 판이 지우지 않게) */
const SET_ID = /^[a-z][a-z0-9-]{0,23}$/;
const savedSet = value => (typeof value === 'string' && SET_ID.test(value) ? value : null);
const find = id => ROOM_SETS.find(set => set.id === id) || null;
const has = (set, owned) => !!set && (set.free || owned.includes(set.id));
/* 가진 상품의 이름 목록. 받은 것이 목록이 아니거나 읽다가 실패하면 무료만 준다 */
function ownedList(read) {
  let list = null;
  try { list = typeof read === 'function' ? read() : read; } catch { list = null; }
  return Array.isArray(list) ? list.filter(id => typeof id === 'string') : [];
}

/* 고칠 수 있는지. 되면 null, 아니면 VALUE(모르는 이름)나 LOCKED(가지지 않은 것) */
function pickProblem(id, owned = []) {
  const set = typeof id === 'string' ? find(id) : null;
  return !set ? 'VALUE' : has(set, owned) ? null : 'LOCKED';
}
/* 화면이 읽는 꼴. 가지지 않은 것이 저장돼 있으면 기본 방을 보이고 저장된 이름은 그대로 둔다 */
function roomView(saved = {}, owned = []) {
  const shown = id => (has(find(id), owned) ? id : BASE_SET);
  return {
    room: shown(saved.room), wear: shown(saved.wear),
    rooms: ROOM_SETS.filter(set => has(set, owned) || set.price !== null).map(set => ({id: set.id, name: set.name, owned: has(set, owned), price: set.price})),
  };
}

module.exports = {ROOM_SETS, BASE_SET, savedSet, ownedList, pickProblem, roomView};
