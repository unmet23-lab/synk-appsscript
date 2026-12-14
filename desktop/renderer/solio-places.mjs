/* 솔리오의 다섯 자리(2026-12-13 메뉴 정리 1단계, docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3-1절 · 3-4절 · 3-5절 · 4-2절). DOM이 없다.
   첫 화면 「오늘」, 내 AI 세팅, 가게 숏폼, 사업계획서, 더 보기. 옛 축(점검실, 사무실, 디자인실, 커스텀)으로 오던 이동은 이 표로 한 번만 푼다.
   안쪽의 방과 기능은 지우지 않는다. 문만 줄이고, 줄인 문 뒤의 방은 오늘의 결과 줄과 Ctrl K로 연다.
   화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */

export const PLACE_LABEL = Object.freeze({ oneclick: '오늘', setup: '내 AI 세팅', shortform: '가게 숏폼', bizplan: '사업계획서', more: '더 보기' });

/* 내 AI 세팅의 방 넷(옛 디자인실 방 가운데 남는 것)과 창 둘. 창은 지금 방 위에 뜨는 덮개라 고른 표시가 없다(설계 3-5절) */
export const SETUP_ROOMS = Object.freeze(['design-canon', 'design-brand', 'design-refs', 'design-mcp']);
export const SETUP_WINDOWS = Object.freeze(['motif', 'export']);
export const SETUP_FIRST = 'design-canon';
/* 솔리오가 사업계획서 정본으로 자료를 모으는 가상 자리(2026-12-14 메뉴 정리 2단계 3-1절). 사람이 만든 부서 번호는 무작위 12자라 겹치지 않는다.
   이 자리의 업무와 결과는 AI 직원 방에 서지 않고, 내 AI 세팅의 정본 방 아래 「모은 자료」가 보인다 */
export const SOLIO_SEAT = 'solio';
export const isSolioTask = t => !!t && typeof t === 'object' && t.departmentId === SOLIO_SEAT;
export const COLLECT_NAME = Object.freeze({ contests: '지원사업과 공모전', competitors: '경쟁사 소식', 'market-demand': '시장 수요', oss: '쓸 만한 오픈소스' });
/* 메뉴와 찾기에서 뺀 옛 디자인실 방. 코드와 자료는 그대로이고, 그 열쇠로 오면 사업계획서 정본으로 간다 */
export const SETUP_DROPPED = Object.freeze(['design-studio', 'design-pack']);
export const SETUP_LABEL = Object.freeze({
  'design-canon': '사업계획서 정본', 'design-brand': '브랜드 키트', 'design-refs': '참고 디자인', 'design-mcp': '외부 도구 연결',
  motif: '내 모티프', export: '설정 내보내기',
});

/* 옛 방 열쇠 → 새 자리(roomGoHere 맨 앞에서 한 번 푼다) */
export const PLACE_ALIAS = Object.freeze({
  'office-oneclick': 'oneclick', 'office-axis': 'oneclick', custom: 'oneclick',
  'design-studio': SETUP_FIRST, 'design-pack': SETUP_FIRST,
});
export const placeKey = key => (typeof key === 'string' && Object.prototype.hasOwnProperty.call(PLACE_ALIAS, key) ? PLACE_ALIAS[key] : key);
/* 옛 축 열쇠(머리 젤리 탭과 찾기의 nav) → 새 자리. design은 내 AI 세팅의 마지막 방, work와 todo는 일감 카드다 */
export const AXIS_ALIAS = Object.freeze({ oneclick: 'oneclick', office: 'oneclick', custom: 'oneclick', design: 'design', work: 'todo', todo: 'todo' });

/* 오늘의 자세히 방. 오늘 줄과 묶음 시트, 찾기의 「안쪽 방」이 연다 */
export const DETAIL_LABEL = Object.freeze({
  pc: '내 PC 진단', backup: '업무 백업', subs: '구독과 정산', workflows: '협업 흐름', todo: '일감 확인',
  status: '현황', health: 'SNS 상태', visits: '방문자와 사이트', rsi: '시스템 건강', office: 'AI 직원', chief: '솔리오 치프',
});

/* 지금 자리와 그 안의 방(설계 3-1절).
   일감 카드가 서 있거나 내 PC 진단, 구독 관리 곁방이 열려 있으면 오늘의 자세히로 본다. 설정과 내 계정 곁방은 더 보기다.
   대화 창(숏폼, 치프, 모티프, 내보내기, 서재)과 커뮤니티는 지금 방 위에 뜨는 덮개라 자리를 바꾸지 않는다 */
export function placeOf({ prog = 'oneclick', todoOpen = false, aside = null } = {}) {
  if (aside === 'settings' || aside === 'account') return { place: 'more', room: aside };
  if (todoOpen) return { place: 'oneclick', room: 'todo' };
  if (aside === 'pc') return { place: 'oneclick', room: 'pc' };
  if (aside === 'manage') return { place: 'oneclick', room: 'subs' };
  const key = placeKey(prog);
  if (key === 'bizplan') return { place: 'bizplan', room: null };
  if (SETUP_ROOMS.includes(key)) return { place: 'setup', room: key };
  if (key === 'oneclick' || !key) return { place: 'oneclick', room: null };
  return { place: 'oneclick', room: key };
}

/* 머리줄 아래 한 줄. 오늘이 아닌 곳에서는 「‹ 오늘」과 지금 자리 이름, 내 AI 세팅에서는 「‹ 오늘」 뒤에 작은 탭.
   can: { motif, export } 두 창을 열 수 있나. rooms: 사업계획서와 자세히 방의 이름(DETAIL_LABEL)을 덮어쓸 때 */
export function placeBar({ place, room = null, can = {}, label = '' } = {}) {
  if (place === 'setup') {
    const items = [...SETUP_ROOMS.map(key => ({ key, label: SETUP_LABEL[key], kind: 'room' })),
      ...SETUP_WINDOWS.filter(key => !!can[key]).map(key => ({ key, label: SETUP_LABEL[key], kind: 'window' }))];
    return { axis: 'setup', back: { label: PLACE_LABEL.oneclick }, here: PLACE_LABEL.setup, items, on: SETUP_ROOMS.includes(room) ? room : null };
  }
  if (place === 'bizplan') return { axis: 'bizplan', back: { label: PLACE_LABEL.oneclick }, here: PLACE_LABEL.bizplan, items: [], on: null };
  if (place === 'oneclick' && room) {
    const here = label || DETAIL_LABEL[room] || '';
    return { axis: 'detail', back: { label: PLACE_LABEL.oneclick }, here, items: [], on: null };
  }
  return null;
}

/* 더 보기 시트의 줄(설계 3-4절). 알림은 늘 맨 위에 서고, 새 알림 수를 함께 든다 */
export function moreItems({ books = false, community = false, calm = false, account = false, inboxCount = 0 } = {}) {
  const n = Number.isSafeInteger(inboxCount) && inboxCount > 0 ? inboxCount : 0;
  return [
    { key: 'inbox', label: '알림', line: n ? `새 알림 ${n}건` : '지난 7일 동안 일어난 일', count: n },
    ...(books ? [{ key: 'books', label: 'SYNK 서재', line: '실전 AI 매뉴얼과 작업 폴더', count: 0 }] : []),
    ...(community ? [{ key: 'community', label: '커뮤니티', line: '다른 사장님들의 질문과 답', count: 0 }] : []),
    ...(calm ? [{ key: 'calm', label: 'SYNK Calm', line: '호흡과 소리로 머리를 식힙니다', count: 0 }] : []),
    { key: 'settings', label: '설정', line: '알림, 테마, 업데이트', count: 0 },
    ...(account ? [{ key: 'account', label: '내 계정', line: '로그인과 계정 정보', count: 0 }] : []),
  ];
}
/* 「더 보기」 단추의 낭독 이름. 새 알림이 있으면 그 수를 함께 읽는다 */
export const moreLabel = n => (Number.isSafeInteger(n) && n > 0 ? `더 보기, 새 알림 ${n}건` : '더 보기');

/* 「SOLIO ⌄」 펼침의 방 목록(설계 3-1절). 오늘, 내 AI 세팅, 가게 숏폼(열 수 있을 때), 사업계획서 */
export function fanPlaces({ place = 'oneclick', shortform = false, warns = 0 } = {}) {
  const w = Number.isSafeInteger(warns) && warns > 0 ? warns : 0;
  return [
    { key: 'oneclick', go: 'oneclick', label: PLACE_LABEL.oneclick, desc: w ? `챙길 일 ${w}건` : '점검과 챙길 것', current: place === 'oneclick' },
    { key: 'setup', go: 'design', label: PLACE_LABEL.setup, desc: '사업계획서 정본과 브랜드', current: place === 'setup' },
    ...(shortform ? [{ key: 'shortform', go: 'shortform', label: PLACE_LABEL.shortform, desc: '15초 세로 홍보 영상', current: false }] : []),
    { key: 'bizplan', go: 'bizplan', label: PLACE_LABEL.bizplan, desc: 'AI 심사와 고칠 곳', current: place === 'bizplan' },
  ];
}
