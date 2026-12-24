/* 솔리오의 자리 셋(2026-12-15 한 목록 판 1, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4절). DOM이 없다.
   머리의 탭은 오늘, 사무실, 내 가게다(2026-12-17 사무실 설계 3절, docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md). 사무실은 옛 더 보기 자리라 열쇠는 more 그대로이고,
   방 열쇠 office(AI 직원 방)와 부딪히지 않는다. 옛 자리(내 AI 세팅, 사업계획서, 가게 숏폼)와 옛 축(점검실, 옛 사무실 축, 디자인실, 커스텀)으로 오던 이동은 이 표로 한 번만 푼다.
   새 기능은 자리를 만들지 않는다. 오늘의 줄로 들어오고(6-1절), 안쪽의 방과 기능은 오늘의 줄과 사무실 발치 줄, Ctrl K로 연다.
   화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */

/* 머리의 탭 셋. 적힌 차례가 Ctrl 1, 2, 3이다. 넷째를 만들지 않는다(tests/solio-today-entry.test.mjs가 지킨다) */
export const PLACES = Object.freeze([
  Object.freeze({ key: 'oneclick', label: '오늘' }),
  Object.freeze({ key: 'more', label: '사무실' }),
  Object.freeze({ key: 'setup', label: '내 가게' }),
]);
export const PLACE_LABEL = Object.freeze(Object.fromEntries(PLACES.map(p => [p.key, p.label])));

/* 내 가게의 방 다섯(옛 디자인실 방 넷과 사업계획서 심사)과 창 둘. 창은 지금 방 위에 뜨는 덮개라 고른 표시가 없다(4-2절) */
export const SETUP_ROOMS = Object.freeze(['design-canon', 'design-brand', 'bizplan', 'design-refs', 'design-mcp']);
export const SETUP_WINDOWS = Object.freeze(['motif', 'export']);
export const SETUP_FIRST = 'design-canon';
/* 내 가게 자리의 첫 화면(요약 한 장, solio-shop-view.mjs). 방은 여기서 열고 여기로 돌아온다 */
export const SHOP = 'shop';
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

/* 안쪽 방. 오늘의 괜찮은 것과 줄, 사무실 발치 줄, 찾기의 「안쪽 방」이 연다. todo는 처음 안내의 그릇이다(3-7절) */
export const DETAIL_LABEL = Object.freeze({
  pc: '내 PC 진단', backup: '업무 백업', subs: '구독과 정산', workflows: '협업 흐름', todo: '처음 안내',
  status: '현황', health: 'SNS 상태', visits: '방문자와 사이트', rsi: '시스템 건강', office: 'AI 직원', chief: '솔리오 치프', ledger: '장부', work: '가게 업무',
});

/* 주문, 돈, 자주 하는 일, 자료(2026-12-22, solio-work-room.mjs). 오늘의 줄과 내 가게가 열고, 연 곳으로 돌아간다 */
export const WORK = 'work';

/* 가게의 거래와 달마다 손익(2026-12-19, solio-tax-book-view.mjs). 오늘의 줄과 내 가게가 열고, 연 곳으로 돌아간다 */
export const LEDGER = 'ledger';

/* 지금 방 위에 떠서, 닫으면 바로 밑의 것이 그대로 보이는 것들. 돌아가기는 자리가 아니라 그 밑의 것을 부른다 */
export const OVER_ROOMS = Object.freeze(['pc', 'manage', 'settings', 'account', 'inbox', 'community']);
/* 방과 그 위에 뜨는 것의 이름. 머리 아래 한 줄이 지금 방과 돌아갈 곳을 이 이름으로 말한다 */
export const ROOM_LABEL = Object.freeze({ ...DETAIL_LABEL, ...SETUP_LABEL, manage: '연결한 계정', settings: '설정', account: '내 계정', inbox: '알림', community: '커뮤니티' });

/* 지금 자리와 맨 위에 선 방, 그 바로 밑의 것(4-4절). 밑에 방이 없으면 under는 null이고 돌아갈 곳은 자리 자신이다.
   안쪽 방은 연 곳(from: 오늘이나 사무실)의 안이다. 위에 뜨는 것은 연 자리에 그대로 서 있다. 오늘의 「시각 바꾸기」로 연 설정은 오늘로 돌아간다.
   parent: 다른 곁방에서 연 곁방이면 그 곁방(설정에서 연 내 PC 진단). resume: 알림에서 연 설정이라 닫으면 알림으로 돌아온다.
   대화 창(숏폼, 치프, 모티프, 내보내기, 서재)은 자리를 바꾸지 않는다 */
export function placeOf({ prog = 'oneclick', todoOpen = false, aside = null, parent = null, inbox = false, resume = false, from = 'oneclick' } = {}) {
  const key = placeKey(prog);
  const base = key === 'oneclick' || !key ? { place: 'oneclick', room: null } : key === 'more' ? { place: 'more', room: null } : key === SHOP ? { place: 'setup', room: null }
    : SETUP_ROOMS.includes(key) ? { place: 'setup', room: key } : { place: from === 'more' ? 'more' : (key === LEDGER || key === WORK) && from === 'setup' ? 'setup' : 'oneclick', room: key };
  const stack = [todoOpen ? 'todo' : base.room, aside && resume ? 'inbox' : null, aside && parent !== aside ? parent : null, aside, inbox ? 'inbox' : null].filter(Boolean);
  return { place: todoOpen ? 'oneclick' : base.place, room: stack.at(-1) || null, under: stack.at(-2) || null };
}

/* 머리의 탭 셋(4-1절). place: 지금 자리. count: 오늘 할 일 수. 오늘 자리에 있으면 세지 않는다(목록이 이미 보인다) */
export function placeTabs({ place = 'oneclick', count = 0 } = {}) {
  const n = Number.isSafeInteger(count) && count > 0 && place !== 'oneclick' ? count : 0;
  return PLACES.map(({ key, label }) => {
    const c = key === 'oneclick' ? n : 0;
    return { key, label, current: key === place, count: c, name: c ? `${label}, 할 일 ${c}건` : label };
  });
}

/* 머리줄 아래 한 줄: 「‹ 돌아갈 곳 | 지금 방」. 자리 셋의 첫 화면에는 서지 않는다. 방마다 따로 달던 「돌아가기」를 이 한 줄로 모았다(4-3절 판 2) */
export function placeBar({ place, room = null, under = null } = {}) {
  if (!room || !PLACE_LABEL[place]) return null;
  return { back: { key: OVER_ROOMS.includes(room) ? 'over' : place, label: under ? ROOM_LABEL[under] || PLACE_LABEL[place] : PLACE_LABEL[place] }, here: ROOM_LABEL[room] || '' };
}

/* 사무실 발치의 줄(옛 더 보기의 줄, 사무실 설계 3-2절). 줄마다 이름과 한 줄 설명이 있고, 알림 모두 보기는 새 알림 수를 함께 든다. 열 수 없는 것은 세우지 않는다.
   이름과 설명, 서는 조건, 여는 길은 옛 더 보기 그대로이고 자리만 사무실 목록 아래로 옮겼다. 가게 업무와 장부는 내 가게와 오늘의 줄이 열고, 찾기에서도 찾아진다 */
export function moreItems({ shortform = false, office = false, books = false, community = false, calm = false, account = false, inboxCount = 0 } = {}) {
  const n = Number.isSafeInteger(inboxCount) && inboxCount > 0 ? inboxCount : 0;
  return [
    ...(shortform ? [{ key: 'shortform', label: '가게 숏폼', line: '15초 세로 홍보 영상', count: 0 }] : []),
    ...(office ? [{ key: 'office', label: 'AI 직원', line: '맡겨 둔 일과 기록', count: 0 }] : []),
    { key: 'inbox', label: '알림 모두 보기', line: n ? `새 알림 ${n}건` : '지난 7일 동안 일어난 일', count: n },
    ...(books ? [{ key: 'books', label: 'SYNK 서재', line: '실전 AI 매뉴얼과 작업 폴더', count: 0 }] : []),
    ...(community ? [{ key: 'community', label: '커뮤니티', line: '다른 사장님들의 질문과 답', count: 0 }] : []),
    ...(calm ? [{ key: 'calm', label: 'SYNK Calm', line: '숨 곡선과 섞어 들려주는 소리', count: 0 }] : []),
    { key: 'settings', label: '설정', line: '매일 점검 시각, 알림, 테마, 업데이트', count: 0 },
    ...(account ? [{ key: 'account', label: '내 계정', line: '로그인과 계정 정보', count: 0 }] : []),
  ];
}

/* 「SOLIO」 펼침의 자리 목록. 머리의 탭과 같은 셋이다(4-1절) */
export function fanPlaces({ place = 'oneclick', warns = 0 } = {}) {
  const w = Number.isSafeInteger(warns) && warns > 0 ? warns : 0;
  const desc = { oneclick: w ? `할 일 ${w}건` : '점검과 오늘 할 일', more: '봇 여섯이 한 일', setup: '가게 정보와 AI 심사' };
  return PLACES.map(({ key, label }) => ({ key, go: key, label, desc: desc[key], current: place === key }));
}
