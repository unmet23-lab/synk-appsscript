// 솔리오 사무실의 방과 친구 옷 고르기(화면 쪽). 저장과 가진 것 가르기는 본체(src/solio-room-sets.cjs)가 하고, 여기서는 읽고 고르고 그림 이름을 짓는다.
// 쓰는 법: const sets = createRoomSets({api: bridge.solioPrefs, onChange}); sets.room, sets.wear, sets.rooms, await sets.pick('walnut')
const BASE = 'oak';
const FIRST = Object.freeze({ room: BASE, wear: BASE, rooms: Object.freeze([]) });
const NAME = /^[a-z][a-z0-9-]{0,23}$/;
const nameOf = id => (typeof id === 'string' && NAME.test(id) ? id : BASE);

/* 방과 친구의 그림 이름. 기본 옷에는 이름을 붙이지 않는다 */
export const roomFile = (room, evening = false) => `room_${nameOf(room)}${evening ? '_eve' : ''}.webp`;
export const friendFile = (friend, pose, wear = BASE, still = false) => `${friend}_${pose}${nameOf(wear) === BASE ? '' : '.' + wear}.${still ? 'webp' : 'webm'}`;

/*
 * api: window.synkDesktop.solioPrefs(snapshot, update, onChanged). 없으면 기본 방이고 고를 수 없다
 * onChange(now): 방이나 옷이 바뀔 때만 부른다. now는 {room, wear, rooms}
 */
export function createRoomSets({ api = null, onChange = () => {} } = {}) {
  let now = FIRST, reads = 0, picks = 0, busy = 0, again = false, closed = false;
  const same = (a, b) => a.room === b.room && a.wear === b.wear && JSON.stringify(a.rooms) === JSON.stringify(b.rooms);
  const ask = async call => { try { return await call(); } catch { return null; } };
  function take(preferences) {
    const list = Array.isArray(preferences?.rooms) ? preferences.rooms : [];
    const next = list.length ? { room: nameOf(preferences.room), wear: nameOf(preferences.wear), rooms: list } : FIRST;
    if (closed || same(now, next)) return;
    now = next;
    onChange(now);
  }
  /* 가장 나중에 물은 답만 쓴다. 고르는 중에 온 답은 앞의 것일 수 있어 고르기가 끝난 뒤에 다시 읽고, 물은 뒤에 고르기가 끝났으면 그쪽이 새것이라 버린다.
     로그인이 끝났거나 바뀌었으면 기본 방으로 돌아간다 */
  async function read() {
    const mine = ++reads, before = picks, res = await ask(() => api?.snapshot?.());
    if (mine !== reads || closed) return;
    if (busy) again = true;
    else if (before !== picks) return;
    else if (res?.ok) take(res.preferences);
    else if (res?.code === 'SIGN_IN_REQUIRED' || res?.code === 'AUTH_CHANGED') take(null);
  }
  /* 한 벌을 고른다. part가 'room'이나 'wear'면 그것만 바꾼다. 답은 {ok, code}이고, 가지지 않은 것은 LOCKED다. 실패하면 지금 저장된 것을 다시 읽어 맞춘다 */
  async function pick(id, part = null) {
    if (typeof api?.update !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
    const patch = part === 'room' ? { room: id } : part === 'wear' ? { wear: id } : { room: id, wear: id };
    const mine = ++picks;
    busy++;
    const res = await ask(() => api.update(patch));
    busy--;
    if (res?.ok && mine === picks) take(res.preferences);
    if (!res?.ok) again = true;
    if (again && !busy) { again = false; await read(); }
    return res?.ok ? { ok: true, code: null } : { ok: false, code: res?.code || 'STORAGE' };
  }
  const off = typeof api?.onChanged === 'function' ? api.onChanged(() => { void read(); }) : null;
  void read();
  return {
    get room() { return now.room; }, get wear() { return now.wear; }, get rooms() { return now.rooms; },
    pick, read, close() { closed = true; if (typeof off === 'function') off(); },
  };
}
