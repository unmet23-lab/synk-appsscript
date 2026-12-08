// 2화 지원서의 팀 정하기(2026-12-08, 장 261207-ACADEMY-world-idol-joins-group · 설계 docs/WORLD_그룹합류_설계_20261207.md 3-2).
// 부르는 말(서하를 부른 말 call)과 고른 팀을 받아 낼 수 있는지, 저장할 team과 addr를 낸다. 설계 3-2의 열두 줄 표가 전부다.
// · 고른 팀은 부르는 말이 「선배」일 때만 읽는다. 「언니」는 늘 오팔린, 「누나」는 늘 스웰이고 그때 addr는 「형」이다.
// · 성별은 묻지 않고 부르는 말로 대신한다(11-02 확정). 얼굴 고르기(look)의 값은 읽지 않는다.
// · addr는 학생이 손위 멤버 셋(리더 · 비주얼 · 상대역)을 부르는 말이다. 막내는 두 팀 모두 동갑이라 addr를 쓰지 않는다.

export const 부르는말 = Object.freeze(['언니', '누나', '선배']);
const 못냄 = Object.freeze({ ok: false, team: null, addr: null });

/** @param {{call?: string|null, picked?: 'opalin'|'swell'|null}} 고름 */
export function 팀정하기({ call = '', picked = null } = {}) {
  if (call === '언니') return Object.freeze({ ok: true, team: 'opalin', addr: '언니' });
  if (call === '누나') return Object.freeze({ ok: true, team: 'swell', addr: '형' });
  if (call === '선배') {
    if (picked === 'opalin' || picked === 'swell') return Object.freeze({ ok: true, team: picked, addr: '선배' });
    return 못냄;
  }
  return 못냄;
}

/** 지원서 팀 칸의 상태: 부르는 말이 비면 닫힘, 언니 · 누나면 잠김(정해진 팀을 보임), 선배면 열림. */
export function 팀칸상태(call) {
  if (call === '언니') return Object.freeze({ 칸: '잠김', team: 'opalin' });
  if (call === '누나') return Object.freeze({ 칸: '잠김', team: 'swell' });
  if (call === '선배') return Object.freeze({ 칸: '열림', team: null });
  return Object.freeze({ 칸: '닫힘', team: null });
}

/** 부르는 말을 바꿀 때 고른 팀을 어떻게 할지. 「선배」에서 다른 말로 가면 버리고, 「선배」로 돌아오면 빈 채로 연다. */
export function 부르는말바꾸기(앞, 새말, picked) {
  if (새말 === '선배' && 앞 === '선배') return picked ?? null;
  return null;
}
