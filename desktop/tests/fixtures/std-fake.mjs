/* 솔리오 표준의 화면 다리 흉내(renderer/solio-std-bridge.mjs의 꼴). 준 얼굴을 돌려주고, 보기 말고 부른 것을 calls에 적는다.
   진짜 엔진을 태우는 시험은 tests/standard/세상.cjs를 쓴다 */
export const stdFace = (more = {}) => ({ id: 'site-watch', name: '내 사이트', bot: 'guard', place: 'today', ok: true, state: 'ready', why: null, note: '', need: null, door: 'visits', reads: [], progress: null,
  start: '지금 모두 점검', mine: null, rev: 0, back: null, items: [], left: 0, missed: 0, passed: 0, blind: 0, at: null, day: '', next: null, rest: false, open: null, ...more });
/* 문제가 난 주소 한 건 */
export const stdItem = (more = {}) => ({ key: 'shop', mark: 'a'.repeat(20), state: 'ready', call: 1, needs: true, say: { title: '내 가게가 열리지 않습니다', line: '서버가 오류로 답합니다', rows: [['주소', 'shop.example.com']] },
  value: null, at: 1, yours: false, note: '', why: null, button: { name: '사이트 열기', does: 'press', open: false }, undo: null, ...more });

export function fakeStd(faces = [], doors = {}) {
  const calls = [], hears = new Set(), keys = [];
  const find = id => faces.find(f => f.id === id) || { ok: false, code: 'VALUE' };
  const said = (verb, answer) => async (...args) => { calls.push([verb, ...args]); return (doors[verb] || answer)(...args); };
  return {
    calls, keys, faces, tell(ids = []) { for (const hear of [...hears]) hear({ ids }); },
    look: async id => (doors.look ? doors.look(id) : id === '*' ? { ok: true, faces: faces.filter(f => f.place !== 'hidden') } : find(id)),
    turn: said('turn', async id => (id === '*' ? { ok: true, did: faces.map(f => f.id) } : find(id))),
    ...Object.fromEntries(['press', 'undo', 'edit', 'answer'].map(verb => [verb, said(verb, async id => find(id))])),
    onChanged(hear) { hears.add(hear); return () => { hears.delete(hear); }; }, setKey(next) { keys.push(next); }, dispose() { hears.clear(); },
  };
}
