/* 화면에 나오는 말은 모두 여기에 있다. 카본이 쓴 후보에서 골랐고, 줄바꿈은 넓은 화면에서만 쓴다 */
export const KOREAN = 'https://synk.im/korean/';

export const ALL = {
  soundOn: '소리 켜기', soundOff: '소리 끄기', shut: '첫 화면으로', korean: '한국어 학습하기',
  noGlBold: '화면이 안 나오니', noGlLight: '다른 브라우저나 기기에서 열어 주세요',
  bothBold: '잔도 렌즈도 내게 맞춰졌어요',
};

/* 한 잔 */
export const CUP = {
  first: '흰 선까지\n채워요', how: '꾹 누르면 차고\n떼면 멈춰요', now: '흰 선에 닿으면\n손 떼세요',
  hit: '선에 딱\n맞았어요', hitAgain: '이번에도\n딱 맞았어요', over: '넘었어요', under: '모자라요',
  wider: '다음 잔은\n폭이 더 넓어요', narrower: '잘 맞아서 다음\n잔은 더 좁아요', slower: '다음 잔은 더\n천천히 차올라요', faster: '다음 잔은 더\n빠르게 차올라요', lineMore: '다음 잔은 흰 선이\n더 오래 보여요', lineLess: '다음 잔은 흰 선이\n일찍 사라져요',
  keepHit: '잘 맞아서 다음\n잔도 똑같아요', keepMiss: '같은 잔에\n한 번 더 따라요',
  endBold: '내게 꼭 맞는 잔이 됐어요', endLight: 'SYNK 학습 앱도 문제와 시간을 맞춰 줘요', other: '사진도 찍어 보기',
  others: '일곱 사람의 잔 보기', othersBold: '다른 일곱 명도\n첫 잔은 같았어요', othersLight: '끝에는 저마다\n다른 잔이 됐어요', othersNote: '컴퓨터로 미리 돌려 본 가상의 일곱 명이에요', mine: '내 여덟 잔 보기', again: '다시 채우기', me: '방금\n해 본 나',
};
export const PACE = ['아주 천천히', '천천히', '보통으로', '빠르게', '더 빠르게', '아주 빠르게'];

/* 한 컷 */
export const CUT = {
  first: '눈이 또렷해질 때', how: '화면을 누르세요', now: '눈이 또렷해질 때 누르세요',
  hit: '눈이 또렷하게 찍혔어요', hitAgain: '이번에도 잘 찍혔어요',
  wideMiss: '다음엔 또렷한 범위를 넓혀요', wideCalm: '여유 있게 또렷한 범위를 넓혀요', narrow: '잘 찍어서 또렷한 범위를 좁혀요',
  slow: '다음엔 초점이 더 천천히 지나가요', fast: '다음엔 초점이 더 빠르게 지나가요',
  markMore: ['노란 네모가 눈까지 계속 따라가요', '노란 네모가 코까지 따라가요'], markLess: ['노란 네모가 코까지만 따라가요', '이제 노란 네모 없이 찍어요'],
  keepHit: '잘 맞아서 렌즈는 그대로 둘게요', keepMiss: '바꾸지 않고 한 번 더 찍어 볼게요',
  endBold: '렌즈가 나에게 맞춰졌어요', endLight: 'SYNK 학습 앱도 문제와 시간을 맞춰 줘요', other: '우유도 채워 보기',
  sameBold: '처음 렌즈가 이미 잘 맞아요', sameLight: '바꿀 곳 없이 처음 그대로예요',
  peopleMe: '나에게 맞춰진 렌즈', peopleSuffix: '사람의 렌즈', peopleNote: '모두 같은 렌즈로 시작했어요. 컴퓨터로 미리 돌려 본 가상의 일곱 명이에요.',
  than: '처음보다', width2: '범위는 훨씬 넓게', width1: '범위는 조금 넓게', width0: '범위는 더 좁게', time2: '시간은 아주 길게', time1: '시간은 조금 길게', time0: '시간은 더 짧게', mark1: '노란 네모는 눈까지', mark0: '노란 네모는 없이', allSame: '셋 다 처음 그대로',
  others: '일곱 사람의 렌즈 보기', mine: '내 여덟 장 보기', me: '방금 해 본 나',
  hint: '눈이 또렷해지면 화면 아무 데나 눌러요', again: '다시 찍기', nth: n => `${n}번째 사진 크게 보기`,
};
/* 빗나갔을 때: 빨랐는지 늦었는지와 초점이 맞은 자리 */
export const MISS = { early: '조금 일찍 눌러서', late: '조금 늦게 눌러서', end: '맞았어요', none: '누르지 않아 초점이 지나갔어요' };
export const SPOT = {
  nose: '코에', lips: '입술에', bang: '앞머리에', shoulder: '어깨에', collar: '옷깃에', hand: '손에', sleeve: '소매에', glasses: '안경테에', ear: '귀에', hair: '머리카락에',
  neck: '목에', earring: '귀걸이에', headphone: '헤드폰에', behind: '뒤쪽 벽에', early: '어깨 앞에', after: '머리 뒤에',
};
export const TAG = { width: '또렷한 범위', time: '지나가는 시간', mark: '노란 네모' };
export const WIDTH = ['아주 넓게', '넓게', '보통', '좁게', '아주 좁게'];
export const MARK = ['눈까지 보임', '코까지만 보임', '안 보임'];

/* 가상의 일곱 사람이 여덟 번 해 본 뒤의 자리: [너비, 빠르기, 도움]. 같은 엔진으로 200번씩 돌려 그 사람의 평균에 가장 가까운 한 번을 골랐다.
 * tests/atlas-lab-plays.test.js가 엔진으로 다시 돌려 이 값과 대 본다 */
export const SEVEN = { 'new-careful': [1, 0, 1], 'quick-slips': [1, 3, 1], experienced: [3, 3, 1], 'steady-growth': [0, 1, 0], 'knows-but-rushed': [2, 0, 1], returning: [3, 2, 1], struggling: [0, 0, 0] };
export const PEOPLE = {
  'new-careful': '느리지만\n정확한', 'quick-slips': '빠른데\n실수하는', experienced: '이미\n익숙한', 'steady-growth': '할수록\n잘 느는',
  'knows-but-rushed': '시간에\n쫓기는', returning: '오랜만에\n돌아온', struggling: '차근차근\n익히는',
};
