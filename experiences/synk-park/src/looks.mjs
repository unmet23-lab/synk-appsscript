// SYNK PARK 입구 시안(2026-12-12): 결, 네 구역, 다섯 캐릭터, 일터 거리 목록.
// 12-13 유호님이 세 결 가운데 「볕 드는 공원」(A)을 고르셨다. 서울 밤거리(B)와 흰 전시관(C)은 커밋 9c38f9d22에 남아 있다.
// 각도는 360도 그림 기준이다. 경도(lon)는 정면 0도에서 오른쪽이 +, 위도(lat)는 눈높이 0도에서 위가 +.
// 캐릭터 상자는 tools/고해상도굽기.py 합치기가 낸 캐릭터상자.json(캐릭터마다 누끼 모양의 경위도 범위)을 누르기 쉽게 1.5도씩 넓혀 옮겼다(12-13).
// 화면 문구는 시안용 임시 문구다. 손님에게 내기 전에 네온이 다듬는다.

export const CHARACTERS = Object.freeze([
  { id: 'mongle', name: '몽글', sound: 'assets/sound/mongle_hello.mp3' },
  { id: 'solio', name: '솔리오', sound: 'assets/sound/solio_hello.mp3' },
  { id: 'noya', name: '노야', sound: 'assets/sound/noya_hello.mp3' },
  { id: 'yuzu', name: '유주', sound: 'assets/sound/yuzu_hello.mp3' },
  { id: 'bito', name: '비토', sound: 'assets/sound/bito_hello.mp3' }
]);

// 상자: [왼 경도, 오른 경도, 아래 위도, 위 위도]
// portrait: 폰 세로 화면 첫 틀의 [왼 끝, 오른 끝] 경도 — 몽글과 솔리오, 유주와 비토 사이 빈틈의 가운데(tools/고해상도굽기.py 상자가 적는다)
export const LOOKS = Object.freeze([
  {
    id: 'A', name: '볕 드는 공원', short: '낮',
    note: '늦은 아침 햇볕 아래 한옥 대문과 석회암 광장',
    dir: 'assets/looks/A/', hi: 'scene_8k.webp',
    chars: { mongle: [-60.5, -34.5, -37, -10.5], solio: [-34.5, -13, -28, -4.5], noya: [-13, 11.5, -37.5, 0], yuzu: [11.5, 32.5, -37, -4.5], bito: [33.5, 57, -37.5, -6.5] },
    portrait: [-33.9, 32.4],
    lands: { stage: [-96, 22], village: [0, 4], work: [102, 18], river: [-148, 9] },
    // 일터 거리에 실제로 그려진 가게 셋(라운지, 카페 카운터, 여행 가방 놓인 데스크)의 차양 아랫변 가운데. 간판이 여기서 아래로 매달린다
    shops: { hotel: [67, 8.5], cafe: [99, 9.5], airport: [138, 12] }
  }
]);

export const LANDS = Object.freeze([
  {
    id: 'stage', no: '01', name: '무대', line: '버추얼 아티스트 공연',
    body: '정해진 시간에 모두가 한자리에 모여 같은 공연을 봅니다. 집에서 링크로 온 사람과 매장에서 장비를 쓴 사람이 같은 객석에 앉습니다.',
    now: '준비 중입니다. 첫 무대는 RIVET과 NOCTIN이 엽니다.'
  },
  {
    id: 'village', no: '02', name: '캐릭터 마을', line: '다섯 친구가 사는 마을',
    body: '몽글, 솔리오, 노야, 유주, 비토의 집이 대문 너머에 있습니다. 집마다 들어가 인사하고 사진을 남기는 곳으로 짓습니다.',
    now: '광장에 나와 있는 다섯 친구에게 먼저 인사해 보세요.'
  },
  {
    id: 'work', no: '03', name: '일터 거리', line: '실사 VR로 미리 겪는 한국의 일터',
    body: '호텔 프런트부터 인천공항 체크인까지, 화면 속 손님과 동료를 마주 보고 한국어로 직접 응대해 봅니다.',
    now: '일곱 곳 모두 지금 바로 열립니다.'
  },
  {
    id: 'river', no: '04', name: '한강 쉼터', line: '강가에서 쉬어 가는 자리',
    body: '둘러보다 지치면 강가 정자에 앉아 쉬어 갑니다. 그날 배운 한국어 한마디를 캐릭터와 다시 말해 보는 자리로 짓습니다.',
    now: '준비 중입니다.'
  }
]);

// 지금 synk.im에서 열리는 실사 VR 일터 일곱 곳. 12-14 새 기획의 LIFE 취업 쪽(synk-home-v2 public/job/, 「일곱 곳의 한국 일터」)과
// 같은 일곱 곳, 같은 이름(name)과 하는 일(task)이다. 그 쪽에 없는 요양보호사 지원 면접은 일터 거리에서 뺐다(사진 assets/work/care.webp는 쓰지 않는다).
// 안내판 사진은 tools/일터사진.py가 그 체험에서 카운터 너머 마주 보는 사람의 첫 장면을 잘라 줄인 것이다(본문 「마주 보고 응대」와 맞춘다).
// 비슷한 얼굴이 한 줄에 나란히 서지 않게 일터마다 나이, 성별, 생김새가 옆 칸과 겹치지 않는 차례로 둔다(12-13 여덟째 · 아홉째 맹검).
// 면접을 빼면 병원과 무역 오피스의 젊은 남자 둘이 한 줄에 붙어서, 병원 옆에 K뷰티 숍을 두고 무역 오피스를 마지막 줄로 보냈다.
// 광장에 가게가 그려진 호텔 · 카페 · 공항이 먼저 온다
export const WORKPLACES = Object.freeze([
  { id: 'hotel', name: '호텔 프런트', task: '체크인과 고객 응대', href: 'https://synk.im/path/workday/' },
  { id: 'cafe', name: '스페셜티 카페', task: '주문과 음료 추천', href: 'https://synk.im/path/cafe/' },
  { id: 'airport', name: '인천공항 체크인', task: '출입국과 탑승 수속', href: 'https://synk.im/path/airport/' },
  { id: 'startup', name: 'IT 스타트업', task: '팀 회의와 업무 보고', href: 'https://synk.im/path/startup/' },
  { id: 'medical', name: '병원 코디네이터', task: '접수와 진료 안내', href: 'https://synk.im/path/medical/' },
  { id: 'kbeauty', name: 'K뷰티 숍', task: '제품 추천과 매장 상담', href: 'https://synk.im/path/kbeauty/' },
  { id: 'trade', name: '무역 오피스', task: '해외 바이어와 발주', href: 'https://synk.im/path/trade/' }
]);
