/* 솔리오의 자리 셋(2026-12-15 한 목록 판 1, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4절). DOM이 없다.
   머리의 탭은 오늘, 내 가게, 더 보기다. 옛 자리(내 AI 세팅, 사업계획서, 가게 숏폼)와 옛 축(점검실, 사무실, 디자인실, 커스텀)으로 오던 이동은 이 표로 한 번만 푼다.
   새 기능은 자리를 만들지 않는다. 오늘의 줄로 들어오고(6-1절), 안쪽의 방과 기능은 오늘의 줄과 더 보기, Ctrl K로 연다.
   화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */

/* 머리의 탭 셋. 적힌 차례가 Ctrl 1, 2, 3이다. 넷째를 만들지 않는다(tests/solio-today-entry.test.mjs가 지킨다) */
export const PLACES = Object.freeze([
  Object.freeze({ key: 'oneclick', label: '오늘' }),
  Object.freeze({ key: 'setup', label: '내 가게' }),
  Object.freeze({ key: 'more', label: '더 보기' }),
]);
export const PLACE_LABEL = Object.freeze(Object.fromEntries(PLACES.map(p => [p.key, p.label])));

/* 내 가게의 방 다섯(옛 디자인실 방 넷과 사업계획서 심사)과 창 둘. 창은 지금 방 위에 뜨는 덮개라 고른 표시가 없다(4-2절) */
export const SETUP_ROOMS = Object.freeze(['design-canon', 'design-brand', 'bizplan', 'design-refs', 'design-mcp']);
export const SETUP_WINDOWS = Object.freeze(['motif', 'export']);
export const SETUP_FIRST = 'design-canon';
/* 솔리오가 내 가게 정보로 자료를 모으는 가상 자리(2026-12-14 메뉴 정리 2단계 3-1절). 사람이 만든 부서 번호는 무작위 12자라 겹치지 않는다.
   이 자리의 업무와 결과는 AI 직원 방에 서지 않고, 내 가게 정보 방 아래 「모은 자료」가 보인다 */
export const SOLIO_SEAT = 'solio';
export const isSolioTask = t => !!t && typeof t === 'object' && t.departmentId === SOLIO_SEAT;
export const COLLECT_NAME = Object.freeze({ contests: '지원사업과 공모전', competitors: '경쟁사 소식', 'market-demand': '시장 수요', oss: '쓸 만한 오픈소스' });
/* 메뉴와 찾기에서 뺀 옛 디자인실 방. 코드와 자료는 그대로이고, 그 열쇠로 오면 내 가게 정보로 간다 */
export const SETUP_DROPPED = Object.freeze(['design-studio', 'design-pack']);
export const SETUP_LABEL = Object.freeze({
  'design-canon': '내 가게 정보', 'design-brand': '브랜드 키트', bizplan: 'AI 심사', 'design-refs': '참고 디자인', 'design-mcp': '외부 도구 연결',
  motif: '내 모티프', export: '설정 내보내기',
});

/* 옛 방 열쇠 → 새 자리(roomGoHere 맨 앞에서 한 번 푼다) */
export const PLACE_ALIAS = Object.freeze({
  'office-oneclick': 'oneclick', 'office-axis': 'oneclick', custom: 'oneclick',
  'design-studio': SETUP_FIRST, 'design-pack': SETUP_FIRST,
});
export const placeKey = key => (typeof key === 'string' && Object.prototype.hasOwnProperty.call(PLACE_ALIAS, key) ? PLACE_ALIAS[key] : key);
/* 옛 축 열쇠(머리 젤리 탭과 찾기의 nav) → 새 자리. setup과 design은 내 가게에서 마지막으로 본 방이다 */
export const AXIS_ALIAS = Object.freeze({ oneclick: 'oneclick', office: 'oneclick', custom: 'oneclick', work: 'oneclick', todo: 'oneclick', design: 'setup', setup: 'setup', more: 'more' });

/* 안쪽 방. 오늘의 괜찮은 것과 줄, 더 보기, 찾기의 「안쪽 방」이 연다. todo는 처음 안내의 그릇이다(3-7절) */
export const DETAIL_LABEL = Object.freeze({
  pc: '내 PC 진단', backup: '업무 백업', subs: '구독과 정산', workflows: '협업 흐름', todo: '처음 안내',
  status: '현황', health: 'SNS 상태', visits: '방문자와 사이트', rsi: '시스템 건강', office: 'AI 직원', chief: '솔리오 치프',
});

/* 지금 자리와 그 안의 방(4-4절).
   처음 안내가 서 있으면 오늘이다. 안쪽 방과 내 PC 진단, 구독 관리 곁방은 연 곳(from: 오늘이나 더 보기)의 안이고, 설정과 내 계정 곁방은 더 보기다.
   대화 창(숏폼, 치프, 모티프, 내보내기, 서재)과 커뮤니티는 지금 방 위에 뜨는 덮개라 자리를 바꾸지 않는다 */
export function placeOf({ prog = 'oneclick', todoOpen = false, aside = null, from = 'oneclick' } = {}) {
  const back = from === 'more' ? 'more' : 'oneclick';
  if (aside === 'settings' || aside === 'account') return { place: 'more', room: aside };
  if (todoOpen) return { place: 'oneclick', room: 'todo' };
  if (aside === 'pc') return { place: back, room: 'pc' };
  if (aside === 'manage') return { place: back, room: 'subs' };
  const key = placeKey(prog);
  if (key === 'more') return { place: 'more', room: null };
  if (SETUP_ROOMS.includes(key)) return { place: 'setup', room: key };
  if (key === 'oneclick' || !key) return { place: 'oneclick', room: null };
  return { place: back, room: key };
}

/* 머리의 탭 셋(4-1절). place: 지금 자리. count: 오늘 할 일 수. 오늘 자리에 있으면 세지 않는다(목록이 이미 보인다) */
export function placeTabs({ place = 'oneclick', count = 0 } = {}) {
  const n = Number.isSafeInteger(count) && count > 0 && place !== 'oneclick' ? count : 0;
  return PLACES.map(({ key, label }) => {
    const c = key === 'oneclick' ? n : 0;
    return { key, label, current: key === place, count: c, name: c ? `${label}, 할 일 ${c}건` : label };
  });
}

/* 머리줄 아래 한 줄. 내 가게에서는 작은 탭, 안쪽 방에서는 연 곳으로 돌아가는 단추와 그 방의 이름이다. 오늘과 더 보기 자신에는 서지 않는다.
   can: { motif, export } 두 창을 열 수 있나. label: 안쪽 방의 이름(DETAIL_LABEL)을 덮어쓸 때 */
export function placeBar({ place, room = null, can = {}, label = '' } = {}) {
  if (place === 'setup') {
    const items = [...SETUP_ROOMS.map(key => ({ key, label: SETUP_LABEL[key], kind: 'room' })),
      ...SETUP_WINDOWS.filter(key => !!can[key]).map(key => ({ key, label: SETUP_LABEL[key], kind: 'window' }))];
    return { axis: 'setup', back: null, here: PLACE_LABEL.setup, items, on: SETUP_ROOMS.includes(room) ? room : null };
  }
  if ((place === 'oneclick' || place === 'more') && room && room !== 'settings' && room !== 'account') {
    return { axis: 'detail', back: { key: place, label: PLACE_LABEL[place] }, here: label || DETAIL_LABEL[room] || '', items: [], on: null };
  }
  return null;
}

/* 더 보기의 줄(4-3절). 줄마다 이름과 한 줄 설명이 있고, 알림은 새 알림 수를 함께 든다. 열 수 없는 것은 세우지 않는다 */
export function moreItems({ shortform = false, ops = false, office = false, books = false, community = false, calm = false, account = false, inboxCount = 0 } = {}) {
  const n = Number.isSafeInteger(inboxCount) && inboxCount > 0 ? inboxCount : 0;
  return [
    ...(shortform ? [{ key: 'shortform', label: '가게 숏폼', line: '15초 세로 홍보 영상', count: 0 }] : []),
    ...(ops ? [{ key: 'ops', label: '사업 점검', line: '문의, 견적, 정산과 주문 자료', count: 0 }] : []),
    ...(office ? [{ key: 'office', label: 'AI 직원', line: '맡겨 둔 일과 기록', count: 0 }] : []),
    { key: 'inbox', label: '알림', line: n ? `새 알림 ${n}건` : '지난 7일 동안 일어난 일', count: n },
    ...(books ? [{ key: 'books', label: 'SYNK 서재', line: '실전 AI 매뉴얼과 작업 폴더', count: 0 }] : []),
    ...(community ? [{ key: 'community', label: '커뮤니티', line: '다른 사장님들의 질문과 답', count: 0 }] : []),
    ...(calm ? [{ key: 'calm', label: 'SYNK Calm', line: '호흡과 소리로 머리를 식힙니다', count: 0 }] : []),
    { key: 'settings', label: '설정', line: '매일 점검 시각, 알림, 테마, 업데이트', count: 0 },
    ...(account ? [{ key: 'account', label: '내 계정', line: '로그인과 계정 정보', count: 0 }] : []),
  ];
}

/* 「SOLIO」 펼침의 자리 목록. 머리의 탭과 같은 셋이다(4-1절) */
export function fanPlaces({ place = 'oneclick', warns = 0 } = {}) {
  const w = Number.isSafeInteger(warns) && warns > 0 ? warns : 0;
  const desc = { oneclick: w ? `할 일 ${w}건` : '점검과 오늘 할 일', setup: '가게 정보와 AI 심사', more: '알림과 설정, 그 밖의 기능' };
  return PLACES.map(({ key, label }) => ({ key, go: key, label, desc: desc[key], current: place === key }));
}
