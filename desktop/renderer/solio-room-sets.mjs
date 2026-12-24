// 솔리오 사무실의 방과 친구 옷 고르기(화면 쪽). 저장과 가진 것 가르기는 본체(src/solio-room-sets.cjs)가 하고, 여기서는 읽고 고르고 그림 이름을 짓는다.
// 쓰는 법: let sets = createRoomSets({api: bridge.solioPrefs, onChange: draw}); draw(); sets.room, sets.wear, sets.rooms, await sets.pick('walnut')
const BASE = 'oak';
const FIRST = Object.freeze({ room: BASE, wear: BASE, rooms: Object.freeze([]) });
const NAME = /^[a-z][a-z0-9-]{0,23}$/;
const nameOf = id => (typeof id === 'string' && NAME.test(id) ? id : BASE);

/* 방과 친구의 그림 이름. 기본 옷에는 이름을 붙이지 않는다 */
export const roomFile = (room, evening = false) => `room_${nameOf(room)}${evening ? '_eve' : ''}.webp`;
export const friendFile = (friend, pose, wear = BASE, still = false) => `${friend}_${pose}${nameOf(wear) === BASE ? '' : '.' + wear}.${still ? 'webp' : 'webm'}`;

/*
 * api: window.synkDesktop.solioPrefs(snapshot, update, onChanged). 없으면 기본 방이고 고를 수 없다
 * onChange(now): 보이는 것이 바뀔 때만 부른다. now는 {room, wear, rooms}. 저장되면 스스로 다시 읽는다
 * 하나는 로그인한 한 사람의 것이다. 화면은 accountLifecycle의 onAccountChange에서
 *   사람이 바뀌었으면(ownerChanged, 로그아웃도) close()하고 새로 만든 뒤 곧바로 한 번 그린다. 새것은 기본 방에서 시작하고, 읽지 못하면 onChange가 오지 않는다
 *   같은 사람의 로그인이 새로 고쳐졌으면 read()만 부른다
 */
export function createRoomSets({ api = null, onChange = () => {} } = {}) {
  let now = FIRST, turn = 0, closed = false;
  const ask = async call => { try { return await call(); } catch { return null; } };
  const show = next => { if (closed || JSON.stringify(next) === JSON.stringify(now)) return; now = next; onChange(now); };
  /* 보이는 방은 언제나 가장 나중에 물은 읽기의 답이고, 읽지 못하면 기본 방이다 */
  async function read() {
    if (closed) return;
    const mine = ++turn, res = await ask(() => api?.snapshot?.());
    const saved = res?.ok ? res.preferences : null;
    if (mine === turn) show(Array.isArray(saved?.rooms) ? { room: nameOf(saved.room), wear: nameOf(saved.wear), rooms: saved.rooms } : FIRST);
  }
  /* 한 벌을 고르고 다시 읽는다. part가 'room'이나 'wear'면 그것만 바꾼다. 답은 {ok, code}이고, 가지지 않은 것은 LOCKED다 */
  async function pick(id, part = null) {
    if (closed) return { ok: false, code: 'CLOSED' };          // 화면이 앞 사람의 것을 쥔 채 누른 고르기가 다음 사람에게 저장되지 않게
    if (typeof api?.update !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
    const res = await ask(() => api.update(part === 'room' ? { room: id } : part === 'wear' ? { wear: id } : { room: id, wear: id }));
    if (res?.code === 'AUTH_CHANGED' || res?.code === 'SIGN_IN_REQUIRED') show(FIRST);          // 화면보다 먼저 알았다. 새로 읽기를 기다리지 않고 앞 사람의 방부터 치운다
    await read();
    return res?.ok ? { ok: true, code: null } : { ok: false, code: res?.code || 'STORAGE' };
  }
  const off = typeof api?.onChanged === 'function' ? api.onChanged(() => { void read(); }) : null;
  void read();
  return {
    get room() { return now.room; }, get wear() { return now.wear; }, get rooms() { return now.rooms; },
    pick, read, close() { closed = true; if (typeof off === 'function') off(); },
  };
}
