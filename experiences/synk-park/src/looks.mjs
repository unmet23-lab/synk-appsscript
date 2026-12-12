// SYNK PARK 입구 시안(2026-12-12): 세 결, 네 구역, 다섯 캐릭터, 일터 거리 목록.
// 각도는 360도 그림 기준이다. 경도(lon)는 정면 0도에서 오른쪽이 +, 위도(lat)는 눈높이 0도에서 위가 +.
// 캐릭터 상자는 tools/깊이굽기.py가 만든 depth.bin에서 「같은 위도의 바닥보다 확실히 가까운 덩어리」로 뽑아 2도씩 넓혔다.
// 화면 문구는 시안용 임시 문구다. 손님에게 내기 전에 네온이 다듬는다.

export const CHARACTERS = Object.freeze([
  { id: 'mongle', name: '몽글', sound: 'assets/sound/mongle_hello.mp3' },
  { id: 'solio', name: '솔리오', sound: 'assets/sound/solio_hello.mp3' },
  { id: 'noya', name: '노야', sound: 'assets/sound/noya_hello.mp3' },
  { id: 'yuzu', name: '유주', sound: 'assets/sound/yuzu_hello.mp3' },
  { id: 'bito', name: '비토', sound: 'assets/sound/bito_hello.mp3' }
]);

// 상자: [왼 경도, 오른 경도, 아래 위도, 위 위도]
export const LOOKS = Object.freeze([
  {
    id: 'A', name: '볕 드는 공원', short: '낮',
    note: '늦은 아침 햇볕 아래 한옥 대문과 석회암 광장',
    dir: 'assets/looks/A/',
    chars: { mongle: [-58, -35, -36, -10], solio: [-35, -11, -36, -7], noya: [-13, 10, -37, 0], yuzu: [13, 33, -37, -3], bito: [34, 56, -38, -6] },
    lands: { stage: [-96, 22], village: [0, 4], work: [102, 18], river: [-148, 9] }
  },
  {
    id: 'B', name: '서울 밤거리', short: '밤',
    note: '해 진 직후 푸른 하늘, 처마 등이 켜진 한옥 거리',
    dir: 'assets/looks/B/',
    chars: { mongle: [-51, -31, -33, -10], solio: [-30, -11, -34, -8], noya: [-10, 10, -35, -2], yuzu: [14, 31, -35, -5], bito: [32, 51, -35, -6] },
    lands: { stage: [-95, 24], village: [0, 4], work: [116, 20], river: [-153, 9] }
  },
  {
    id: 'C', name: '흰 전시관', short: '흰',
    note: '흐린 낮의 하얀 건축, 색은 캐릭터만',
    dir: 'assets/looks/C/',
    chars: { mongle: [-43, -27.5, -30, -11], solio: [-27.5, -10.5, -30, -8], noya: [-8, 7.5, -31, -3], yuzu: [11, 25, -31, -5], bito: [26.5, 42, -31, -7] },
    lands: { stage: [-97, 24], village: [0, 4], work: [93, 15], river: [-162, 3] }
  }
]);

export const LANDS = Object.freeze([
  {
    id: 'stage', no: '01', name: '무대', line: '가상 아이돌 공연과 퍼레이드',
    body: '정해진 시간에 모두가 한자리에 모여 같은 공연을 봅니다. 집에서 링크로 온 사람과 매장에서 장비를 쓴 사람이 같은 객석에 앉습니다.',
    now: '준비 중입니다. 첫 무대는 PULSE의 NOCTIN과 RIVET이 엽니다.'
  },
  {
    id: 'village', no: '02', name: '캐릭터 마을', line: '다섯 친구가 사는 마을',
    body: '몽글, 솔리오, 노야, 유주, 비토의 집이 대문 너머에 있습니다. 집마다 들어가 인사하고 사진을 남기는 곳으로 짓습니다.',
    now: '광장에 나와 있는 다섯 친구를 눌러 먼저 인사해 보세요.'
  },
  {
    id: 'work', no: '03', name: '일터 거리', line: '실사 VR로 미리 겪는 한국의 일터',
    body: '호텔 프런트부터 인천공항 체크인까지, 화면 속 손님과 동료를 마주 보고 한국어로 직접 응대해 봅니다.',
    now: '여덟 곳 모두 지금 바로 열립니다.'
  },
  {
    id: 'river', no: '04', name: '한강 쉼터', line: '강가에서 쉬어 가는 자리',
    body: '둘러보다 지치면 강가 정자에 앉아 쉬어 갑니다. 그날 배운 한국어 한마디를 캐릭터와 다시 말해 보는 자리로 짓습니다.',
    now: '준비 중입니다.'
  }
]);

// 지금 synk.im에서 열리는 실사 VR 일터 여덟 곳(experiences/path-vr-hub/copy.mjs의 CARDS와 같은 순서)
export const WORKPLACES = Object.freeze([
  { id: 'hotel', name: '호텔 프런트', href: 'https://synk.im/path/workday/' },
  { id: 'trade', name: '해외영업과 무역', href: 'https://synk.im/path/trade/' },
  { id: 'medical', name: '의료 코디네이터', href: 'https://synk.im/path/medical/' },
  { id: 'kbeauty', name: 'K-뷰티 어드바이저', href: 'https://synk.im/path/kbeauty/' },
  { id: 'cafe', name: '카페 바리스타', href: 'https://synk.im/path/cafe/' },
  { id: 'startup', name: 'IT 스타트업 오피스', href: 'https://synk.im/path/startup/' },
  { id: 'airport', name: '인천공항 체크인', href: 'https://synk.im/path/airport/' },
  { id: 'care', name: '요양보호사 지원 면접', href: 'https://synk.im/path/interview/film/rehearsal.html' }
]);
