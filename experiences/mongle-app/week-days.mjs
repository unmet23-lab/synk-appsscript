// 미리 서울 — 새 한글 주의 하루들 (2026-12-15)
//
// 하루는 자료다. 그림에는 글자가 없고, 낱말은 앱이 빈 판 위에 그린다. 그래서 새 Day는 이 표에 걸음을 적고 그림 한두 장을 더하면 된다.
// 걸음의 꼴:
//   morning 아침 길. 어제까지의 글자로 읽는 낱말을 다른 자리에서 만난다(낱말 → 그 낱말이 적혀 있을 만한 그림. 무엇을 만날지는 새 엔진이 고른다)
//   decode  꺼진 간판을 낱자부터 풀어 읽는다(모르는 낱자만 새로 만난다). 다 읽으면 불이 켜진다
//   write   소리를 듣고 앱 안 한글 자판으로 낱말을 친다(배운 글자의 글쇠만 켜져 있다)
//   swap    글자 하나만 바꿔 다른 낱말을 만든다
//   turn    규칙 하나를 여러 글자에서 한꺼번에 만난다(획 더하기, 겹치기, 두 모음 합치기, 같은 소리로 멈추는 받침)
//   puff    휴지 한 장으로 된소리의 숨을 본다
//   link    받침이 빈 ㅇ 자리로 넘어가는 낱말을 읽는다
//   stops   네 자리 가운데 내 자리를 읽어 고른다(노선도의 역, 터미널의 버스)
//   rows    전광판, 메뉴판, 주문 화면에서 찾던 줄을 고른다
//   what    판의 낱말을 읽고 네 소리 가운데 고른다
//   hear    소리를 듣고 네 낱말 가운데 고른다
//   ladder  한 글자씩 바꾸어 간다. 낱말이 바뀔 때마다 진열창이나 액자 속 그림이 통째로 바뀐다
//   read    먼저 스스로 읽고, 눌러서 소리로 맞춰 본다
//   reply   친구 문자에 자판으로 답을 쳐 보낸다(words가 둘이면 할 말을 먼저 고른다)
//   called  문자에 내 이름이 한글로 왔다
//   street  거리의 간판 일곱을 혼자 다 찾아 읽는다
//   rest    하루의 가운데. 쉬었다 이어도 된다
//   name    내 이름을 한글로 쓴 간판. 배운 글자만큼 불이 켜진다
//   close   하루 끝
import { isSyllable, join, split, strokesOf, typedAt } from './lib/compose.mjs';
import { KEYS } from './keys.mjs';
import { readOrder } from './lib/order.mjs';
import { OWN } from './week-copy.mjs';
import { OB, POSE, STREET_DAYS, STREET_PICS, STREET_SAID, STREET_SIGNS, cardSay, endingSay, hourSay, isOrder, joinTiles, linesIn, meanOf, ordersFrom, placeSay, placeShort, priceLine, rowSay, sayPrice, saysOf, sino, topicOf, totalsOf, wordsMet } from './street-days.mjs';
import { fileOf } from './sound.mjs';
import { fileOfLine } from './lib/voice-key.mjs';
import { MEMO } from './street-8.mjs';

export const BUILT = 56; // 지금 걸을 수 있는 마지막 Day
// 다음 거리가 열리는 날(YYYY-MM-DD). 날짜가 정해진 때만 적는다. 비어 있으면 화면은 「다음 거리를 짓고 있어요」만 적는다(1년 설계 「따라잡혔을 때」)
export const NEXT_STREET = null;
// 지은 거리를 다 걸은 사람에게 권하는 TOPIK 기초의 공식 소개 쪽. 12-18에 다시 봤다: TOPIK I보다 쉬운 기초 단계, PC로 어디서나, 무료.
// 처음 들어온 사람(누리집 세션 없음)은 누리집 첫 화면으로 넘어가므로 링크 글은 「TOPIK 누리집」이다(street-copy topikGo)
export const TOPIK_BASIC = 'https://www.topik.go.kr/TWSTDY/TWSTDY0110.do';
export const WEEK = 7; // 한글 한 주. 그다음부터는 거리마다 이레씩이다
export const streetOf = (day) => Math.ceil(day / WEEK);

// 그림마다 글자를 얹을 빈 판. box는 그림의 %(왼쪽, 위, 너비, 높이), tone은 판의 밝기(짙은 판에는 크림색 글자)
//   off: 아직 못 읽은 글자의 색. bw, yc: 판의 화면 너비와 가운데 높이. slots: 줄마다의 자리(판 높이의 %: 위, 높이)
const S = [1024, 1536], H = [936, 1404];
export const PICS = {
  sign1: { src: 'w-sign1', size: S, box: [18.7, 21.74, 75.63, 13.09], tone: 'dark', off: '#3A4468', see: [16, 80] },
  sign2: { src: 'w-sign2', size: S, box: [13.57, 23.76, 72.36, 16.28], tone: 'dark', off: '#2F6A4B' },
  sign3: { src: 'w-sign3', size: S, box: [11.62, 21.29, 76.66, 12.7], tone: 'dark', off: '#7C2A3D' },
  sign4: { src: 'w-sign4', size: S, box: [11.4, 26.5, 77.5, 14.1], tone: 'dark', off: '#6B4736' },
  sign5: { src: 'w-sign5', size: S, box: [11.62, 25.33, 76.76, 12.7], tone: 'dark', off: '#4A4340' },
  sign6: { src: 'w-sign6', size: S, box: [12.1, 26.3, 76.1, 14.3], tone: 'dark', off: '#2F7F7D' },
  sign7: { src: 'w-sign7', size: S, box: [14.84, 18.75, 70.21, 13.61], tone: 'dark', off: '#3B4A76' },
  board: { src: 'w-board', size: S, box: [6.25, 11.78, 87.3, 41.34], tone: 'dark', off: '#4A4442' },
  line: { src: 'w-line', size: S, box: [2.83, 20.7, 94.14, 17.12], tone: 'light', off: '#5B503E', bw: 372, yc: 196 },
  mango: { src: 'w-mango', size: S, box: [13.96, 27.99, 71.88, 18.62], tone: 'light', off: '#5B503E' },
  tag: { src: 'w-tag', size: S, box: [5.96, 36.91, 47.07, 18.88], tone: 'light', off: '#5F4F3E', bw: 214, yc: 214 },
  street: { src: 'w-street', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  shop: { src: 'hw-shopsign', size: S, box: [10.3, 40.3, 79.2, 13.7], tone: 'dark', off: '#3D4A70' },
  공: { src: 'win-ball', size: S, box: [9.77, 39.97, 80.18, 14.32], tone: 'dark' },
  곰: { src: 'win-bear', size: S, box: [9.57, 39.91, 80.37, 14.32], tone: 'dark' },
  금: { src: 'win-gold', size: S, box: [9.67, 39.91, 80.27, 14.32], tone: 'dark' },
  감: { src: 'win-gam', size: S, box: [9.67, 39.97, 80.27, 14.26], tone: 'dark' },
  강: { src: 'win-river', size: S, box: [9.86, 39.97, 79.98, 14.26], tone: 'dark' },
  name: { src: 'w-namesign1', size: [1122, 1402], box: [3.8, 37.6, 92.4, 18.4], tone: 'dark', off: '#4C4A66' },
  names: { src: 'w-namesign7', size: [1122, 1402], box: [3.8, 37.6, 92.4, 18.4], tone: 'dark', off: '#4C4A66' }, // 한 주를 마친 날에는 다섯 친구가 다 모인다
  // see: 보낸 친구의 이름(13.9%)부터 말풍선이나 답의 아래까지. 넓은 화면에서는 이 범위가 다 보여야 한다
  phone: { src: 'hw-phone', size: S, box: [27.5, 20, 44.5, 14], see: [12, 36], tone: 'light', off: '#5B503E' },
  reply: { src: 'hw-phone', size: S, box: [27.5, 33, 44.5, 14], see: [12, 49], tone: 'light', off: '#5B503E' },
  // 시내버스, 터미널, 공항
  bus: { src: 'w-bus', size: S, box: [12.3, 22.98, 76.46, 13.8], tone: 'dark', off: '#4A4744' },
  busticket: { src: 'w-busticket', size: S, box: [3.6, 30, 73.4, 19.8], tone: 'light', off: '#A88D68', bw: 290, yc: 206 },
  gates: { src: 'w-gates', size: S, box: [3.22, 30.1, 93.66, 7.62], tone: 'dark', off: '#34406E', bw: 366, yc: 232 },
  flights: { src: 'w-flights', size: S, box: [5.37, 14.39, 89.06, 37.17], tone: 'dark', off: '#4A4744', bw: 356, yc: 226, slots: [[0, 22.4], [26.2, 21.4], [52, 20.5], [77.6, 22.4]] },
  cola: { src: 'w-cola', size: S, box: [18.65, 25, 59.77, 24.48], tone: 'light', off: '#9C7444', bw: 262, yc: 214 },
  // 카페와 식당
  cafe: { src: 'w-cafe', size: S, box: [14.75, 22.27, 70.31, 12.43], tone: 'light', off: '#B08C68' },
  pizza: { src: 'w-pizza', size: S, box: [10.16, 14.19, 79.39, 51.69], tone: 'light', off: '#A88A58', bw: 316, yc: 236 },
  tv: { src: 'w-tv', size: S, box: [9.47, 21.94, 81.05, 26.95], tone: 'dark', off: '#8C2C50', bw: 326, yc: 218 },
  menu4: { src: 'w-menu4', size: S, box: [8.5, 11.52, 82.76, 49.1], tone: 'dark', off: '#6B4736', bw: 344, yc: 246, slots: [[0, 19.2], [27.3, 19.1], [54.1, 19], [80.9, 19.1]] },
  taxi: { src: 'w-taxi', size: S, box: [15.04, 27.08, 69.63, 15.59], tone: 'light', off: '#A8844A', bw: 300, yc: 206 },
  shampoo: { src: 'w-shampoo', size: S, box: [21.4, 32.4, 56.5, 23.8], tone: 'light', off: '#A88F76', bw: 252, yc: 222 },
  ticket: { src: 'w-ticket', size: S, box: [8.5, 25.39, 82.91, 24.15], tone: 'dark', off: '#7A3A90', bw: 332, yc: 214 },
  bunsik: { src: 'w-bunsik', size: S, box: [14.26, 20.83, 71.09, 13.54], tone: 'dark', off: '#B8393C' },
  gallery: { src: 'w-gallery', size: S, box: [18.65, 61.2, 62.4, 10.6], tone: 'dark', off: '#34406E', bw: 246, yc: 404, frame: [8.2, 19.5, 83.4, 31.8], see: [12, 75] },
  // 남산의 저녁과 거리
  wifi: { src: 'w-wifi', size: S, box: [7, 31.2, 87, 23.8], tone: 'light', off: '#A88D68', bw: 320, yc: 222 },
  restroom: { src: 'w-restroom', size: S, box: [5.37, 23.83, 89.06, 13.61], tone: 'dark', off: '#2E559C', bw: 340, yc: 196 },
  office: { src: 'w-office', size: S, box: [9.57, 19.53, 80.76, 14.65], tone: 'dark', off: '#565A6C' },
  menucard: { src: 'w-menucard', size: S, box: [10.64, 20.77, 66.4, 41.86], tone: 'dark', off: '#34406E', bw: 300, yc: 246, slots: [[0, 22.4], [25.8, 21.8], [51.5, 21.8], [77.1, 22.9]] },
  store: { src: 'w-store', size: S, box: [12.01, 22.92, 75.88, 12.63], tone: 'dark', off: '#47A035' },
  sale: { src: 'w-sale', size: S, box: [8.2, 24.8, 83.59, 12.76], tone: 'dark', off: '#E8605C' },
  sweater: { src: 'w-sweater', size: S, box: [4.3, 17.51, 91.31, 15.69], tone: 'dark', off: '#7E3F60' },
  umbrella: { src: 'w-umbrella', size: S, box: [6.64, 25.72, 86.62, 12.83], tone: 'dark', off: '#3A4E80' },
  reserve: { src: 'w-reserve', size: S, box: [7.71, 30.34, 84.08, 21.09], tone: 'light', off: '#A88D68', bw: 326, yc: 214 },
  puffbg: { src: 'w-puff', size: S, box: [30, 19, 40, 32], tone: 'light' },
  cheer: { src: 'w-cheer', size: S, box: [7.42, 25.52, 84.96, 19.14], tone: 'dark', off: '#B8323A' },
  music: { src: 'w-music', size: S, box: [12.21, 7.81, 76.17, 48.05], tone: 'dark', off: '#1F6F6C', bw: 296, yc: 240 },
  // 옛 앱의 숙제 그림(글자를 얹을 빈 판이 있는 것)
  ballcase: { src: 'w-ballcase', size: H, box: [17.2, 42.4, 65.8, 19.2], tone: 'light', off: '#A88D68', bw: 270, yc: 236 },
  fruit: { src: 'hw-fruit', size: H, box: [14.42, 30.13, 71.15, 19.09], tone: 'light', off: '#8A7350' },
  poster: { src: 'hw-poster', size: S, box: [20.6, 25.9, 58.2, 14.1], tone: 'light', off: '#A08A66', bw: 262, yc: 206 },
  kiosk: { src: 'hw-orderscreen', size: S, box: [17.5, 16.6, 64.3, 43.6], tone: 'light', off: '#8A8580', bw: 286, yc: 246, slots: [[0, 20], [20, 20], [40, 20], [60, 20], [80, 20]] },
  choco: { src: 'hw-choco', size: H, box: [21.15, 34.62, 58.65, 20.94], tone: 'light', off: '#8A7350', bw: 262, yc: 214 },
  breadbag: { src: 'hw-breadbag', size: H, box: [21, 33, 58, 34], tone: 'light', off: '#9A6A34', bw: 262, yc: 236 },
  flowersign: { src: 'hw-flowersign', size: H, box: [30, 23.2, 59.5, 20], tone: 'dark', off: '#3F5A2E', bw: 262, yc: 206 },
  exit: { src: 'hw-exit', size: H, box: [16.24, 30.7, 68.38, 21.72], tone: 'dark', off: '#3B5F2C', bw: 300, yc: 214 },
  martboard: { src: 'hw-martboard', size: S, box: [17.09, 31.18, 64.36, 29.1], tone: 'dark', off: '#3B5F2C', bw: 300, yc: 220 },
  twosigns: { src: 'hw-twosigns', size: H, box: [4.91, 30.06, 43.48, 12.25], tone: 'dark', off: '#33477A', bw: 262, yc: 206 },
  window: { src: 'hw-window', size: H, box: [14.21, 33.9, 71.9, 24.64], tone: 'light', off: '#A08456' },
  workshop: { src: 'hw-workshop', size: H, box: [9.08, 28.85, 81.41, 14.17], tone: 'dark', off: '#7C4330' },
  ...STREET_PICS,
};
// 함께 걷는 다섯 친구. 생김새와 말투의 정본은 docs/캐릭터/오리지널5종_화보_20261208/, 얼굴 사진은 assets/img/f-<이름>.webp
export const FRIENDS = { mongle: '몽글', noya: '노야', yuzu: '유주', bito: '비토', solio: '솔리오' };
// 거리에서 나중에 만난 친구: 얼굴 그림만 있다(이름 소리는 그 친구가 나오는 문장에 들어 있다)
const LATER = new Set(['moru']);
// 액자 속 그림
export const ART = { 눈: 'snow', 문: 'door', 물: 'water', 불: 'fire', 해: 'sun', 배: 'ship', 새: 'bird', 개: 'dog', 집: 'house', 짐: 'bags', 잠: 'sleep', 밤: 'night', 풀: 'grass', 뿔: 'horn', 꿀: 'honey' };
// 길 그림의 일곱 간판(Day 차례, 그림의 %)
export const SIGNS = [[59.96, 75.9, 34.6, 6.5], [9.38, 67.25, 27.15, 4.56], [63.18, 57.88, 22.46, 3.12], [10.5, 43.1, 27.1, 4.8], [63.5, 23.4, 25, 5.1], [16.99, 18.68, 24.61, 3.78], [65.2, 8.9, 25.6, 3.7]];
// 네 자리의 가운데(판 너비의 %): 노선도의 역, 터미널의 간판
export const STOPS = { line: [17.2, 39.2, 61, 82.8], gates: [11.2, 37.2, 63.1, 88.8] };

// 받침으로 오면 소리가 달라지는 낱자는 첫소리와 따로 배운다(ㅁ은 자리가 바뀌어도 같은 소리라 한 번만 배운다)
const TAILS = 'ㅇㄹㄴㄱㄷㅂㅅㅈㅊㅌㅋㅍㅎㄲㅆ';
export const unitOf = (jamo, part) => (part === 2 && TAILS.includes(jamo) ? `_${jamo}` : jamo);
export const unitsOfWord = (word) => [...word].filter(isSyllable).flatMap((ch) => split(ch).map((j, p) => unitOf(j, p)));
const ATLAS = { ㅏ: 'v-a', ㅓ: 'v-eo', ㅗ: 'v-o', ㅜ: 'v-u', ㅡ: 'v-eu', ㅣ: 'v-i', ㅑ: 'v-ya', ㅕ: 'v-yeo', ㅛ: 'v-yo', ㅠ: 'v-yu', ㅐ: 'v-ae', ㅔ: 'v-e', ㅘ: 'v-wa', ㅝ: 'v-wo', ㅟ: 'v-wi', ㅢ: 'v-ui', ㅚ: 'v-oe', ㅙ: 'v-wae', ㅞ: 'v-we', ㅖ: 'v-ye', ㅒ: 'v-yae',
  ㄱ: 'c-g', ㄴ: 'c-n', ㄷ: 'c-d', ㄹ: 'c-r', ㅁ: 'c-m', ㅂ: 'c-b', ㅅ: 'c-s', ㅇ: 'c-ng', ㅈ: 'c-j', ㅎ: 'c-h', ㅋ: 'c-k', ㅌ: 'c-t', ㅍ: 'c-p', ㅊ: 'c-ch', ㄲ: 'c-kk', ㄸ: 'c-tt', ㅃ: 'c-pp', ㅆ: 'c-ss', ㅉ: 'c-jj' };
const ATLAS_TAIL = { ㄱ: 'f-g', ㄴ: 'f-n', ㄷ: 'f-d', ㄹ: 'f-r', ㅁ: 'f-m', ㅂ: 'f-b', ㅅ: 'f-s', ㅇ: 'f-ng', ㅈ: 'f-j' };
// 낱말 → 엔진의 한글 지도 단위 이름(strata/hangul.json)
export const atlasUnits = (word) => [...new Set([...word].filter(isSyllable).flatMap((ch) => split(ch).map((j, p) => (p === 2 ? ATLAS_TAIL[j] : ATLAS[j])).filter(Boolean).map((u) => `ko.hangul.${u}`)))];

// 낱자마다 들려줄 소리(홀로 낼 수 없는 자음은 ㅡ를 붙여 낸다). 첫소리 ㅇ은 소리가 없다
export const SOUND = {
  ㅁ: '므', ㄱ: '그', ㄴ: '느', ㅅ: '스', ㅂ: '브', ㅋ: '크', ㄹ: '르', ㅎ: '흐', ㅌ: '트', ㅍ: '프', ㅊ: '츠', ㅈ: '즈', ㄷ: '드', ㄲ: '끄', ㄸ: '뜨', ㅃ: '쁘', ㅆ: '쓰', ㅉ: '쯔',
  ㅏ: '아', ㅗ: '오', ㅡ: '으', ㅓ: '어', ㅜ: '우', ㅣ: '이', ㅔ: '에', ㅐ: '애', ㅑ: '야', ㅕ: '여', ㅛ: '요', ㅠ: '유', ㅘ: '와', ㅝ: '워', ㅟ: '위', ㅢ: '의', ㅚ: '외', ㅙ: '왜', ㅞ: '웨', ㅖ: '예', ㅒ: '얘',
  _ㅇ: '앙', _ㄹ: '알', _ㄴ: '안', _ㄱ: '악', _ㅂ: '압', _ㅅ: '앋', _ㄷ: '앋', _ㅈ: '앋', _ㅊ: '앋', _ㅌ: '앋', _ㄲ: '악',
};

// 낱자의 내 글자. ㅅ은 ㅣ, ㅑ, ㅕ, ㅛ, ㅠ 앞에서 소리가 달라진다(샴푸는 syam이 아니라 sham)
const SHORT = { ㅑ: 'ㅏ', ㅕ: 'ㅓ', ㅛ: 'ㅗ', ㅠ: 'ㅜ' };
export function letterOf(lang, ch, p) {
  const ps = split(ch), u = unitOf(ps[p], p);
  if (u === 'ㅅ' && (ps[1] === 'ㅣ' || SHORT[ps[1]])) return lang === 'mn' ? 'ш' : 'sh';
  if (p === 1 && ps[0] === 'ㅅ' && SHORT[u]) return OWN[lang][SHORT[u]][0];
  return OWN[lang][u]?.[0] ?? '';
}
// 적힌 대로 소리 나지 않는 낱말: 받침이 넘어가거나 뒤 소리가 된소리로 바뀐다
export const SAID = { 한국어: '한구거', 음악: '으막', 할인: '하린', 편의점: '펴니점', 떡볶이: '떡뽀끼', 알아요: '아라요', 빵집: '빵찝', ...STREET_SAID };
// 낱말을 내 글자로 적은 소리. 글자 사이는 줄표로 나눈다
//   받침 ㄹ 뒤의 ㄹ은 혀를 떼지 않고 길게 l로 난다(콜라는 kol-ra가 아니라 kol-la)
export const soundOf = (word, lang) => [...(SAID[word] ?? word)].filter(isSyllable).map((ch, i, all) => split(ch).map((j, p) => (p === 0 && j === 'ㄹ' && i && split(all[i - 1])[2] === 'ㄹ' ? OWN[lang]._ㄹ[0] : letterOf(lang, ch, p))).join('')).join('-');

// 첫 주에 읽는 낱말의 뜻: [몽골어, 영어]
const MEANING = {
  몽골: ['Монгол', 'Mongolia'], 몽글: ['Монгль', 'Mongle'], 망고: ['манго', 'mango'], 강남: ['Каннам', 'Gangnam'], 골: ['гоол', 'goal'], 몰: ['молл', 'mall'], 말: ['морь', 'horse'],
  공: ['бөмбөг', 'ball'], 곰: ['баавгай', 'bear'], 금: ['алт', 'gold'], 강: ['гол', 'river'], 감: ['хурма', 'persimmon'], 나: ['би', 'me'], 나노: ['нано', 'nano'], 가나: ['Гана', 'Ghana'],
  // Day 2
  서울: ['Сөүл', 'Seoul'], 버스: ['автобус', 'bus'], 부산: ['Пусан', 'Busan'], 사우나: ['саун', 'sauna'], 소스: ['соус', 'sauce'], 손: ['гар', 'hand'], 스키: ['цана', 'skiing'], 콜라: ['кола', 'cola'], 코리아: ['Солонгос', 'Korea'],
  오사카: ['Осака', 'Osaka'], 시카고: ['Чикаго', 'Chicago'], 로마: ['Ром', 'Rome'], 러시아: ['Орос', 'Russia'], 바나나: ['банан', 'banana'], 바구니: ['сагс', 'basket'], 비누: ['саван', 'soap'],
  눈: ['цас', 'snow'], 문: ['хаалга', 'door'], 물: ['ус', 'water'], 불: ['гал', 'fire'], 분: ['минут', 'minute'], 굴: ['хясаа', 'oyster'],
  산: ['уул', 'mountain'], 방: ['өрөө', 'room'], 마스크: ['амны хаалт', 'mask'], 서비스: ['үйлчилгээ', 'service'], 우산: ['шүхэр', 'umbrella'], 버거: ['бургер', 'burger'],
  // Day 3
  호텔: ['зочид буудал', 'hotel'], 토마토: ['улаан лооль', 'tomato'], 테니스: ['теннис', 'tennis'], 토스트: ['шарсан талх', 'toast'], 테스트: ['тест', 'test'], 택시: ['такси', 'taxi'],
  한국: ['Солонгос', 'Korea'], 한강: ['Хан мөрөн', 'Han River'], 항공: ['агаарын тээвэр', 'airline'], 한글: ['солонгос үсэг', 'Hangul'],
  카페: ['кафе', 'café'], 커피: ['кофе', 'coffee'], 코코아: ['какао', 'cocoa'], 카페라테: ['латте', 'latte'], 초코: ['шоколад', 'chocolate'], 출구: ['метроны гарц', 'exit'], 네: ['тийм, за', 'yes'],
  해: ['нар', 'sun'], 배: ['усан онгоц', 'ship'], 새: ['шувуу', 'bird'], 개: ['нохой', 'dog'], 매: ['шонхор', 'hawk'],
  파리: ['Парис', 'Paris'], 피아노: ['төгөлдөр хуур', 'piano'], 소파: ['буйдан', 'sofa'], 책: ['ном', 'book'], 노래: ['дуу', 'song'], 하노이: ['Ханой', 'Hanoi'],
  // Day 4
  김밥: ['кимбап', 'gimbap'], 김치: ['кимчи', 'kimchi'], 김치김밥: ['кимчитэй кимбап', 'kimchi gimbap'], 치즈김밥: ['бяслагтай кимбап', 'cheese gimbap'], 참치김밥: ['тунатай кимбап', 'tuna gimbap'],
  피자: ['пицца', 'pizza'], 드라마: ['драма', 'drama'], 안녕: ['сайн уу', 'hi'], 샴푸: ['шампунь', 'shampoo'], 셔츠: ['цамц', 'shirt'], 쇼핑: ['шопинг', 'shopping'], 슈퍼: ['хүнсний дэлгүүр', 'grocery store'],
  티켓: ['тасалбар', 'ticket'], 메뉴: ['цэс', 'menu'], 라면: ['рамён', 'ramyeon'], 집: ['гэр', 'home'], 짐: ['ачаа', 'luggage'], 잠: ['нойр', 'sleep'], 밤: ['шөнө', 'night'], 진: ['жинс', 'jeans'], 점: ['цэг', 'dot'],
  제주: ['Чэжү', 'Jeju'], 주스: ['жүүс', 'juice'], 뉴욕: ['Нью-Йорк', 'New York'], 요가: ['йог', 'yoga'], 로봇: ['робот', 'robot'], 야구: ['бейсбол', 'baseball'],
  // Day 5
  짜장면: ['жажанмён', 'jajangmyeon'], 빵: ['талх', 'bread'], 떡: ['будааны бялуу', 'rice cake'], 딸기: ['гүзээлзгэнэ', 'strawberry'], 땀: ['хөлс', 'sweat'], 딸: ['охин', 'daughter'], 꽃: ['цэцэг', 'flower'],
  옷: ['хувцас', 'clothes'], 낮: ['өдөр', 'daytime'], 곧: ['удахгүй', 'soon'], 오빠: ['ах', 'older brother'], 아빠: ['аав', 'dad'], 어깨: ['мөр', 'shoulder'], 오리: ['нугас', 'duck'],
  풀: ['өвс', 'grass'], 뿔: ['эвэр', 'horn'], 꿀: ['зөгийн бал', 'honey'], 둘: ['хоёр', 'two'], 빵집: ['талхны дэлгүүр', 'bakery'], 토끼: ['туулай', 'rabbit'],
  // Day 6
  타워: ['цамхаг', 'tower'], 남산타워: ['Намсан цамхаг', 'Namsan Tower'], 화장실: ['ариун цэврийн өрөө', 'restroom'], 와이파이: ['Wi-Fi', 'Wi-Fi'], 회사: ['компани', 'company'], 회의: ['хурал', 'meeting'], 의사: ['эмч', 'doctor'], 병원: ['эмнэлэг', 'hospital'],
  와인: ['дарс', 'wine'], 위스키: ['виски', 'whisky'], 키위주스: ['киви жүүс', 'kiwi juice'], 샌드위치: ['сэндвич', 'sandwich'], 스웨터: ['ноосон цамц', 'sweater'], 스위스: ['Швейцар', 'Switzerland'], 스위치: ['унтраалга', 'switch'],
  키위: ['киви', 'kiwi'], 왜: ['яагаад', 'why'], 어디: ['хаана', 'where'],
  // Day 7
  한국어: ['солонгос хэл', 'Korean'], 음악: ['хөгжим', 'music'], 할인: ['хямдрал', 'sale'], 예약: ['захиалга', 'reservation'], 편의점: ['24 цагийн дэлгүүр', 'convenience store'], 떡볶이: ['токпокки', 'tteokbokki'], 알아요: ['мэднэ', 'I know'],
};
// 낱말 → 화면 언어마다 [내 글자로 읽은 소리, 뜻]
export const WORDS = Object.fromEntries(Object.entries(MEANING).map(([w, [mn, en]]) => [w, { mn: [soundOf(w, 'mn'), mn], en: [soundOf(w, 'en'), en] }]));

const closing = [['name', {}], ['close', {}]];
const VOWELS = ['ㅗ', 'ㅡ', 'ㅏ'], ENDS = ['ㅁ', 'ㅇ', 'ㄹ', 'ㄴ'];
const DAY1_LADDER = ['ladder', { from: '금', to: ['곰', '공', '강'], pieces: [VOWELS, ENDS, VOWELS] }];
// parts = 장면마다 걸음이 몇인지(맨 위 줄의 칸). rest = 쉬는 자리 뒤에 남은 시간(분)
export const DAYS = {
  1: {
    sign: { mn: '몽골', en: '망고' }, parts: [3, 2, 4, 4],
    mn: [
      ['decode', { pic: 'sign1', word: '몽골', first: true }],
      ['write', { word: '몽골', ghost: true }],
      ['swap', { from: '몽골', to: '몽글', tag: true }],
      ['decode', { pic: 'line', word: '강남', say: 'train', done: 'gangnam' }],
      ['stops', { pic: 'line', names: ['강변', '잠실', '강남', '사당'], right: '강남', say: 'stops', done: 'stops', rest: 6 }],
      ['what', { pic: 'shop', word: '몰', options: ['몰', '말', '골', '금'] }],
      ['write', { pic: 'mango', word: '망고', say: 'price' }],
      ['hear', { pic: '금', word: '금', options: ['곰', '공', '골', '금'] }],
      DAY1_LADDER,
      ['read', { pic: 'phone', who: 'mongle', word: '나 강남', say: 'text', done: 'text' }],
      ['reply', { pic: 'reply', who: 'mongle', word: '나 망고', friend: '나 강남', say: 'reply', done: 'reply' }],
      ...closing,
    ],
    en: [
      ['decode', { pic: 'sign1', word: '망고', first: true }],
      ['write', { word: '망고', ghost: true }],
      ['decode', { pic: 'tag', word: '몽글', say: 'tag', done: 'tag' }],
      ['decode', { pic: 'line', word: '강남', say: 'train', done: 'gangnam' }],
      ['stops', { pic: 'line', names: ['강변', '잠실', '강남', '사당'], right: '강남', say: 'stops', done: 'stops', rest: 6 }],
      ['what', { pic: 'shop', word: '몰', options: ['몰', '말', '골', '금'] }],
      ['write', { word: '몽골', say: 'mongolia' }],
      ['hear', { pic: '금', word: '금', options: ['곰', '공', '골', '금'] }],
      DAY1_LADDER,
      ['read', { pic: 'phone', who: 'mongle', word: '나 강남', say: 'text', done: 'text' }],
      ['reply', { pic: 'reply', who: 'mongle', word: '나 망고', friend: '나 강남', say: 'reply', done: 'reply' }],
      ...closing,
    ],
  },
  // 서울에서 맞는 첫 아침: 시내버스, 터미널, 공항 전광판
  2: {
    sign: '서울', parts: [1, 3, 3, 3, 3, 3],
    steps: [
      ['morning', { fresh: { 감: 'martboard', 골: 'tv', 나노: 'shampoo', 가나: 'tag' }, again: { 강남: 'restroom', 몽골: 'music', 공: 'ballcase', 금: 'shop', 망고: 'cafe' } }],
      ['decode', { pic: 'sign2', word: '서울' }],
      ['write', { word: '서울', say: 'dictate' }],
      ['what', { pic: 'workshop', word: '사우나', options: ['사우나', '서울', '소스', '손'] }],
      ['decode', { pic: 'bus', word: '버스', say: 'bus' }],
      ['decode', { pic: 'busticket', word: '부산', say: 'busticket', who: 'mongle' }],
      ['stops', { pic: 'gates', names: ['부천', '부평', '부산', '분당'], right: '부산', say: 'gates', who: 'mongle', done: 'gates', rest: 7 }],
      ['decode', { pic: 'poster', word: '스키', say: 'poster' }],
      ['decode', { pic: 'cheer', word: '코리아', say: 'team' }],
      ['rows', { pic: 'flights', rows: [['오사카', '07:40'], ['시카고', '08:15'], ['로마', '09:05'], ['러시아', '09:30']], asks: [['rome', ['로마'], 'noya'], ['chicago', ['시카고'], 'bito']], done: 'landed' }],
      ['hear', { pic: 'fruit', word: '바나나', options: ['바나나', '바구니', '비누', '버스'] }],
      ['ladder', { pic: 'gallery', from: '눈', to: ['문', '물', '불'], pieces: [['ㄴ', 'ㅁ', 'ㅂ', 'ㅋ', 'ㄹ'], ['ㄴ', 'ㄹ', 'ㅁ', 'ㅇ'], ['ㅁ', 'ㅂ', 'ㄴ', 'ㄱ']] }],
      ['read', { pic: 'phone', who: 'mongle', word: '나 부산', say: 'text', done: 'busan' }],
      ['reply', { pic: 'reply', who: 'mongle', word: '나 서울', friend: '나 부산', say: 'seoul', done: 'seoul' }],
      ...closing,
    ],
  },
  // 호텔에 짐을 풀고 택시를 타고 카페로
  3: {
    sign: '호텔', parts: [1, 3, 4, 3, 3, 3],
    steps: [
      ['morning', { fresh: { 버거: 'breadbag', 우산: 'umbrella', 비누: 'shampoo', 마스크: 'store', 서비스: 'wifi', 산: 'poster' }, again: { 서울: 'bus', 버스: 'restroom', 오사카: 'tag', 시카고: 'music', 로마: 'ticket' } }],
      ['decode', { pic: 'sign3', word: '호텔' }],
      ['write', { word: '호텔', say: 'dictate' }],
      ['what', { pic: 'martboard', word: '토마토', options: ['토마토', '테니스', '토스트', '테스트'] }],
      ['decode', { pic: 'taxi', word: '택시', say: 'taxi' }],
      ['write', { word: '한국', say: 'korea' }],
      ['hear', { pic: 'window', word: '한강', options: ['한강', '한국', '항공', '한글'] }],
      ['rest', { left: 8 }],
      ['decode', { pic: 'cafe', word: '카페', say: 'cafe' }],
      ['rows', { pic: 'kiosk', rows: [['커피', '2,500'], ['콜라', '2,000'], ['코코아', '3,000'], ['카페라테', '3,500'], ['토마토', '4,000']], asks: [['order', ['커피', '코코아']]], done: 'order' }],
      ['decode', { pic: 'choco', word: '초코', say: 'choco' }],
      ['ladder', { pic: 'gallery', from: '해', to: ['배', '새', '개'], pieces: [['ㅎ', 'ㅂ', 'ㄹ', 'ㅋ', 'ㅁ'], ['ㅂ', 'ㅅ', 'ㄹ', 'ㅋ', 'ㅁ'], ['ㅅ', 'ㄱ', 'ㅂ', 'ㅋ', 'ㅎ']] }],
      ['read', { pic: 'exit', word: '출구', say: 'exit', done: 'exit' }],
      ['read', { pic: 'phone', who: 'noya', word: '커피?', say: 'text', done: 'coffee' }],
      ['reply', { pic: 'reply', who: 'noya', word: '네, 카페라테', friend: '커피?', say: 'latte', done: 'latte' }],
      ...closing,
    ],
  },
  // 점심은 김밥집, 저녁은 공연
  4: {
    sign: '김밥', parts: [1, 3, 3, 3, 3, 4],
    steps: [
      ['morning', { fresh: { 파리: 'busticket', 피아노: 'music', 소파: 'twosigns', 책: 'window', 토스트: 'breadbag', 하노이: 'tag' }, again: { 커피: 'cola', 출구: 'restroom', 호텔: 'bus', 카페: 'shop' } }],
      ['decode', { pic: 'sign4', word: '김밥' }],
      ['write', { word: '김밥', say: 'dictate' }],
      ['decode', { pic: 'pizza', word: '피자', say: 'pizza' }],
      ['rows', { pic: 'menu4', rows: [['김밥', '3,500'], ['김치김밥', '4,000'], ['치즈김밥', '4,500'], ['참치김밥', '4,500']], asks: [['cheese', ['치즈김밥']], ['tuna', ['참치김밥'], 'noya']], done: 'lunch' }],
      ['decode', { pic: 'tv', word: '드라마', say: 'tv' }],
      ['rest', { left: 8 }],
      ['turn', { cells: [['ㅏ', 'ㅑ'], ['ㅓ', 'ㅕ'], ['ㅗ', 'ㅛ'], ['ㅜ', 'ㅠ']], say: 'stroke' }],
      ['read', { pic: 'phone', who: 'bito', word: '안녕', say: 'text', done: 'hello' }],
      ['what', { pic: 'shampoo', word: '샴푸', options: ['샴푸', '셔츠', '쇼핑', '슈퍼'] }],
      ['decode', { pic: 'ticket', word: '티켓', say: 'ticket' }],
      ['write', { word: '메뉴', say: 'dictate' }],
      ['ladder', { pic: 'gallery', from: '집', to: ['짐', '잠', '밤'], pieces: [['ㅂ', 'ㅁ', 'ㄴ', 'ㄷ'], ['ㅣ', 'ㅏ', 'ㅓ', 'ㅡ'], ['ㅈ', 'ㅂ', 'ㄱ', 'ㅋ']] }],
      ['read', { pic: 'phone', who: 'bito', word: '김밥? 라면?', say: 'text', done: 'eat' }],
      ['reply', { pic: 'reply', who: 'bito', words: ['김밥', '라면'], friend: '김밥? 라면?' }],
      ...closing,
    ],
  },
  // 저녁 골목: 짜장면집, 빵집, 꽃집, 야시장
  5: {
    sign: '짜장면', parts: [1, 3, 4, 3, 3, 3],
    steps: [
      ['morning', { fresh: { 제주: 'busticket', 주스: 'cola', 뉴욕: 'tag', 요가: 'poster', 로봇: 'shop', 야구: 'ticket' }, again: { 김치: 'martboard', 샴푸: 'store', 티켓: 'restroom', 메뉴: 'reserve' } }],
      ['decode', { pic: 'sign5', word: '짜장면' }],
      ['write', { word: '짜장면', say: 'shift' }],
      ['decode', { pic: 'breadbag', word: '빵', say: 'bag' }],
      ['puff', { pair: ['방', '빵'] }],
      ['turn', { cells: [['ㅈ', 'ㅉ'], ['ㄱ', 'ㄲ'], ['ㄷ', 'ㄸ'], ['ㅅ', 'ㅆ']], say: 'tense' }],
      ['what', { pic: 'bunsik', word: '떡', options: ['떡', '딸기', '땀', '딸'] }],
      ['rest', { left: 8 }],
      ['decode', { pic: 'flowersign', word: '꽃', say: 'flower' }],
      ['turn', { cells: [['옷', '옷'], ['낮', '낮'], ['꽃', '꽃'], ['곧', '곧']], say: 'ends' }],
      ['hear', { pic: 'tv', word: '오빠', options: ['오빠', '아빠', '어깨', '오리'] }],
      ['ladder', { pic: 'gallery', from: '풀', to: ['불', '뿔', '꿀'], pieces: [['ㅍ', 'ㅂ', 'ㅃ', 'ㄲ'], ['ㅂ', 'ㅃ', 'ㅍ', 'ㄲ'], ['ㅃ', 'ㄲ', 'ㄱ', 'ㅍ']] }],
      ['called', { who: 'yuzu' }],
      ['read', { pic: 'phone', who: 'noya', word: '떡? 빵?', say: 'text', done: 'snack' }],
      ['reply', { pic: 'reply', who: 'noya', words: ['떡', '빵'], friend: '떡? 빵?' }],
      ...closing,
    ],
  },
  // 남산에 올라 저녁까지
  6: {
    sign: '타워', parts: [1, 2, 3, 3, 3, 3],
    steps: [
      ['morning', { fresh: { 빵집: 'shop', 딸기: 'martboard', 토끼: 'poster', 아빠: 'tv' }, again: { 옷: 'twosigns', 떡: 'breadbag', 오빠: 'music', 빵: 'cafe' } }],
      ['decode', { pic: 'sign6', word: '타워' }],
      ['turn', { cells: [['ㅜㅓ', 'ㅝ'], ['ㅗㅏ', 'ㅘ'], ['ㅜㅣ', 'ㅟ'], ['ㅡㅣ', 'ㅢ']], say: 'fuse' }],
      ['write', { word: '타워', say: 'fuseKeys' }],
      ['read', { pic: 'wifi', who: 'solio', word: '와이파이', say: 'wifi', done: 'wifi' }],
      ['rest', { left: 7 }],
      ['turn', { cells: [['ㅗㅣ', 'ㅚ'], ['ㅗㅐ', 'ㅙ'], ['ㅜㅔ', 'ㅞ']], say: 'same' }],
      ['read', { pic: 'restroom', word: '화장실', say: 'restroom', done: 'restroom' }],
      ['what', { pic: 'office', word: '회사', options: ['회사', '회의', '의사', '화장실'] }],
      ['rows', { pic: 'menucard', rows: [['와인', '12,000'], ['위스키', '15,000'], ['키위주스', '7,000'], ['샌드위치', '9,000']], asks: [['bar', ['샌드위치', '키위주스']]], done: 'bar' }],
      ['hear', { pic: 'sweater', word: '스웨터', options: ['스웨터', '스위스', '스위치', '셔츠'] }],
      ['read', { pic: 'phone', who: 'mongle', word: '어디?', say: 'text', done: 'where' }],
      ['reply', { pic: 'reply', who: 'mongle', word: '나 남산타워', friend: '어디?', say: 'tower', done: 'tower' }],
      ...closing,
    ],
  },
  // 거리 전체를 혼자 읽는 날
  7: {
    sign: '한국어', parts: [1, 4, 4, 2, 2, 2],
    steps: [
      ['morning', { fresh: { 의사: 'tv', 병원: 'office', 키위: 'martboard' }, again: { 와인: 'shop', 스웨터: 'twosigns', 화장실: 'exit', 타워: 'bus', 샌드위치: 'breadbag' } }],
      ['link', { pic: 'sign7', word: '한국어', at: 1, rule: 'link' }],
      ['write', { word: '한국어', say: 'linkKeys' }],
      ['link', { pic: 'music', word: '음악', at: 0, say: 'music' }],
      ['link', { pic: 'sale', word: '할인', at: 0, say: 'sale' }],
      ['turn', { cells: [['ㅔ', 'ㅖ'], ['ㅐ', 'ㅒ']], say: 'stroke' }],
      ['read', { pic: 'reserve', word: '예약', say: 'reserve', done: 'reserve' }],
      ['link', { pic: 'store', word: '편의점', at: 0, say: 'store' }],
      ['rest', { left: 6 }],
      ['link', { pic: 'bunsik', word: '떡볶이', at: 1, rule: 'tense' }],
      ['street', {}],
      ['read', { pic: 'phone', who: 'yuzu', word: '한글 알아요?', say: 'text', done: 'know' }],
      ['reply', { pic: 'reply', who: 'yuzu', word: '네, 알아요', friend: '한글 알아요?', say: 'know', done: 'knowOk' }],
      ...closing,
    ],
  },
};
Object.assign(DAYS, STREET_DAYS);
// 첫 3주의 시작 단추에 적는 시간(분). 끝까지 걸어 잰 시간에 읽고 듣고 고르는 시간을 더한 가운데 어림을 올린 값이다(Day 22부터는 거리 자료의 mins)
[11, 13, 16, 15, 13, 11, 11, 15, 15, 15, 15, 16, 13, 13, 11, 11, 10, 10, 10, 10, 6].forEach((m, i) => { DAYS[i + 1].mins ??= m; });
export const signsOf = (street) => (street === 1 ? SIGNS : STREET_SIGNS[street]);
// 낱말이나 말의 뜻. 첫 주의 낱말과 그 뒤의 말을 한자리에서 찾는다
export const meaningOf = (text, lang) => WORDS[text]?.[lang][1] ?? meanOf(text, lang) ?? '';
export const stepsOf = (day, lang) => DAYS[day]?.[lang] ?? DAYS[day]?.steps ?? [];
// 더 하기: 그날을 닫은 뒤 하고 싶은 사람만 고르는 걸음(Day 22부터, week.mjs extras). 하루의 걸음 수와 진도에는 들지 않는다
export const moreOf = (day) => DAYS[day]?.more ?? [];
export const partsOf = (day, lang) => DAYS[day]?.parts ?? [stepsOf(day, lang).length];
// 걸음의 차례(기록 약속 개정안 5-4 차례 표, 앱의 차례 이름) — 하루 걷기가 이 차례가 바뀌는 자리에서 판을 닫고 연다.
//   확인하는 날(Day 21)은 모든 걸음이 확인이다. 아침 걸음(첫 주의 morning, 거리 날의 recall)은 아침 길이다.
//   거리 날(확인하는 날을 뺀 Day 8부터)의 걸음 묶음은 [아침 길, 장면, 장면, 숙제, 밤 정리]다(street-days.mjs 머리의 하루 차례). 그 밖은 장면이다.
//   Day 22부터는 밤 정리가 더 하기(moreOf)의 첫 줄이라 묶음이 넷이고, 마침 화면은 숙제 묶음의 끝이다.
//   마친 Day 다시 걷기와 더 하기(moreOf)는 모두 「더 하기」 차례이고, 하루 걷기가 정한다.
const STREET_ORDER = ['morning', 'scene', 'scene', 'homework', 'night'];
export function orderOf(day, k, lang) {
  const d = DAYS[day], steps = stepsOf(day, lang);
  if (!d || k < 0 || k >= steps.length) return null;
  if (d.set) return d.set;
  const kind = steps[k][0];
  if (kind === 'morning' || kind === 'recall') return 'morning';
  if (!d.street) return 'scene';
  let part = -1;
  for (let at = 0, i = 0; i < (d.parts ?? []).length; i += 1) { at += d.parts[i]; if (k < at) { part = i; break; } }
  return STREET_ORDER[part] ?? 'scene';
}
export const signOf = (day, lang) => { const s = DAYS[day]?.sign; return typeof s === 'string' ? s : s?.[lang]; };

// 글만 남긴다: 물음표와 쉼표는 낱말이 아니다
const bare = (text) => text.split(' ').map((w) => [...w].filter(isSyllable).join('')).filter(Boolean);
// Day 8부터의 걸음은 글자가 아니라 말을 다룬다(street-steps.mjs)
const STREET_KINDS = new Set(['recall', 'sign', 'say', 'meet', 'talk', 'spot', 'place', 'serve', 'share', 'kiosk', 'have', 'cards', 'count', 'frame', 'menu', 'reading', 'listen', 'chat', 'ending', 'call', 'voice', 'tags', 'map', 'clock', 'span', 'ride', 'memo', 'cart', 'offer', 'wipe', 'press', 'way', 'errand', 'quiz', 'digits', 'asks', 'table', 'night', 'finish']);
// 그 걸음에서 스스로 읽거나 지은 낱말
export const wordsIn = ([kind, d]) => {
  if (kind === 'swap') return [d.from, d.to];
  if (kind === 'ladder') return [d.from, ...d.to];
  if (kind === 'stops') return [d.right];
  if (kind === 'rows') return d.rows.map(([w]) => w);
  if (['morning', 'turn', 'puff'].includes(kind) || STREET_KINDS.has(kind)) return [];
  return (d.words ?? (d.word ? [d.word] : [])).flatMap(bare);
};
// 그 걸음이 새로 가르치는 낱자
export const teaches = (step) => {
  const [kind, d] = step;
  if (['decode', 'swap', 'link'].includes(kind)) return wordsIn(step).flatMap(unitsOfWord);
  if (kind === 'turn') return d.cells.flatMap(([, to]) => (isSyllable(to) ? unitsOfWord(to) : [to]));
  return [];
};
// Day의 걸음 k 앞까지 배운 낱자
export function knownBefore(day, k, lang) {
  const out = new Set();
  for (let n = 1; n <= day; n += 1) stepsOf(n, lang).slice(0, n < day ? undefined : k).forEach((s) => teaches(s).forEach((u) => out.add(u)));
  return out;
}
// 그날 스스로 읽거나 지은 낱말(되풀이 없이, 만난 차례대로)
export const wordsOf = (day, lang) => [...new Set(stepsOf(day, lang).flatMap(wordsIn))].filter((w) => WORDS[w]);
// 골목 읽기에 나오는 낱말: 그날까지 읽은 낱말과, 고르기에서 곁에 섰던 낱말
export const wordsUpTo = (day, lang) => [...new Set(Array.from({ length: day }, (_, i) => stepsOf(i + 1, lang).flatMap((s) => [...wordsIn(s), ...(['what', 'hear'].includes(s[0]) ? s[1].options : []), ...(s[0] === 'morning' ? Object.keys(s[1].fresh) : [])])).flat())].filter((w) => WORDS[w]);

// 낱말을 어떤 차례로 풀지: 모르는 낱자 → 지금까지 모인 글자 소리 내기 → … 아는 낱자로만 된 글자는 낱말 전체를 읽을 때 스스로 읽는다
export function planOf(word, known) {
  const seen = new Set(known), out = [];
  [...word].forEach((ch, i) => {
    const ps = split(ch);
    let fresh = 0;
    ps.forEach((j, p) => {
      const u = unitOf(j, p);
      if (!seen.has(u)) { seen.add(u); fresh += 1; out.push({ kind: 'letter', i, p, u, j }); }
      if (p === 1 && ps[2] && fresh) out.push({ kind: 'blend', i, upto: 1 });
      if (p === ps.length - 1 && fresh) out.push({ kind: 'blend', i, upto: p });
    });
  });
  return out;
}
// 거리 날의 아침 길(street-steps.mjs recall)이 고를 말: 어제까지 만난 말(met)과 첫 주 낱말(known). 모두 나의 말로 들려준다
// 아침 길에 세울 후보 수: 만난 말은 모두 넣고 첫 주 낱말을 서른여섯 더한다(Day 21까지는 120). 문항 은행(lib/bank.mjs)도 이 수로 센다
export const recallPool = (met) => Math.max(120, met.length + 36);
export const recallWords = (day, lang) => ({ met: [...new Set([...saysOf(day - 1), ...wordsMet(day - 1)])], known: wordsUpTo(Math.min(WEEK, day - 1), lang).filter((w) => meaningOf(w, lang)) });

/* ── 걸음이 부르는 소리: 굽기 도구(build/bake_lines.mjs)와 미리 받기(아래 assetsOf)가 함께 쓴다 ── */
// 지금 걸음(street-steps.mjs)이 부르는 말: sayMine(말)은 나의 말(hana), sayAs(누구, 말)은 그 사람의 말이다(누구가 없으면 나의 말).
// 누르는 조각, 새 낱말, 표지, 메뉴 줄, 숫자는 sayWord가 글 그대로(끝의 쉼표만 빼고) 나의 말로 읽는다. 말을 지으면 지은 말을 읽고 점원이 「네!」나 「네?」로 받는다.
// 지은 주문은 묶음 하나짜리 주문만 모은다. 두 가지 넘게 잇는 주문은 통째로 굽지 않는다. 걸음(sayOrder)이 묶음마다 끊은 토막(lib/order.mjs groupsOf)과 「그리고」를 차례로 읽고,
// 그 토막은 자료(street-days.mjs linesIn의 free)가 모은다. 내 상(table)은 지은 주문이 없을 때 자료의 주문을 통째로 읽는다.
// 걸음이 소리를 부르는 자리가 바뀌면 여기도 함께 고친다(빠진 것은 걷기 도구의 404로 드러난다)
// 손님의 이름(조각 '@')이 든 말은 소리가 없다(걸음이 부르지 않는다). 이름이 든 말을 틀리게 지으면 놓은 조각을 하나씩 읽는다
export function linesCalled([kind, d], day, lang) {
  const out = [], mine = (t) => { if (!String(t).includes('@')) out.push(['hana', t]); }, by = (who, t) => out.push([who || 'hana', t]), word = (t) => mine(String(t).replace(/,$/, ''));
  if (kind === 'say') by(d.who, d.text);
  if (kind === 'sign') word(d.word);
  if (kind === 'meet') d.words.forEach(([w]) => word(w));
  if (kind === 'count') [...(d.first ?? []), ...d.then].forEach(word);
  if (kind === 'digits') [...d.keys, ...(d.old ?? [])].forEach((k) => word(sino(k)));
  if (kind === 'menu') d.rows.forEach((r) => word(rowSay(r)));
  // 말이 오가는 차례는 걸음과 같은 차례로 읽는다. who가 오면 다음 손님이 말하고, total은 앞에서 시킨 것의 값을 점원이 말한다
  if (kind === 'talk') {
    let who = d.who, last = null;
    for (const t of d.turns) {
      if (t.s) by(who, t.s);
      else if (t.line && t.face) mine(t.line); // 친구의 글은 읽은 뒤 나의 말로 들려준다
      else if (t.hear) by(who, t.hear);
      else if (t.put || t.clear || t.tell || t.open || t.knock || t.clock) continue;
      else if (t.total) { if (last) totalsOf(last).forEach((n) => n && by(who, priceLine(n))); }
      else if (t.tap) mine(t.word ?? '이거');
      else if (t.yn) { by(who, '이거요?'); by(who, '네!'); word('네'); word('아니요'); }
      else if (t.order || t.free) {
        t.tiles.forEach(word); last = t.tiles; by(who, '네?'); by(who, '네!');
        if (typeof t.order === 'string') mine(t.order);
        if (t.free) ordersFrom(t.tiles).forEach((x) => mine(joinTiles(x)));
      } else if (t.build) { t.tiles.forEach(word); [t.build, ...(t.also ?? [])].forEach(mine); if (who) by(who, '네?'); }
      else if (t.pick) { t.pick.forEach(mine); if (who) by(who, '네?'); }
      else if (t.who) who = t.who;
    }
  }
  if (kind === 'serve') d.rounds.forEach(([who, t]) => by(who, t));
  // 사진 속에서 찾기와 살림 놓기(놓은 자리마다의 문장, 묻는 말, 짓는 답)
  if (kind === 'spot') { (d.words ?? []).forEach(word); (d.finds ?? []).forEach((f) => { if (f.read) mine(f.say); else by(f.who, f.say); if (f.gift) mine(f.gift); }); }
  if (kind === 'place') { d.things.forEach(([w]) => d.spots.forEach((p) => mine(placeSay(w, p)))); d.asks.forEach((w) => mine(`${topicOf(w)} 어디 있어요?`)); d.tiles.forEach(word); d.spots.forEach((p) => [`${p}에 있어요`, ...placeShort(p)].forEach(mine)); }
  // 친구의 글은 맞게 건넨 뒤 나의 말로 읽는다. 키오스크는 누른 칸을 나의 말로 읽고, 권하는 창은 그 목소리가 묻는다
  if (kind === 'share') d.rounds.forEach(([, t]) => mine(t));
  if (kind === 'kiosk') { [...d.where, ...d.list.map(([w]) => w), ...(d.push ? ['네', '아니요'] : []), '주문', ...(d.pay ? ['결제'] : [])].forEach(word); (d.push ?? []).forEach((t) => by(d.who, t)); }
  if (kind === 'have') { d.rounds.forEach(([who, t]) => by(who, t)); d.answers.forEach(mine); }
  if (kind === 'cards') d.cards.forEach((n) => mine(sayPrice(n)));
  if (kind === 'asks') { mine('이거 얼마예요?'); ['이거', '얼마예요?', '네', '주세요'].forEach(word); by(d.who, '네?'); d.prices.forEach((n) => by(d.who, priceLine(n))); }
  // 말의 뼈대: 바꿀 자리마다 고른 낱말이 남아 겹친다(자리가 둘이면 두 자리의 모든 짝)
  if (kind === 'frame') {
    d.chunks.forEach(word);
    // 바꿔 끼울 낱말도 하나씩 누르면 읽는다(street-steps.mjs의 frame이 sayWord로 부른다)
    [d.swap].flat().filter(Boolean).forEach((s) => s.words.forEach(word));
    const slots = [d.swap].flat().filter(Boolean).map((s) => ({ at: s.at ?? 0, words: [d.chunks[s.at ?? 0], ...s.words] }));
    let all = [[...d.chunks]];
    for (const { at, words } of slots) all = all.flatMap((x) => words.map((w) => x.map((c, i) => (i === at ? w : c))));
    all.forEach((x) => mine(joinTiles(x)));
  }
  if (kind === 'listen') d.talk.forEach(({ w, t }) => by(w, t));
  // 문자 답: free면 말이 되는 주문은 무엇이든 보낸다
  // 답이 여럿이면(Day 20) 하나씩 짓는다
  if (kind === 'chat' && d.reply) for (const r of [d.reply].flat()) { r.tiles.forEach(word); [r.build, ...(r.also ?? [])].forEach(mine); if (r.free) ordersFrom(r.tiles).forEach((x) => mine(joinTiles(x))); }
  if (kind === 'ending') { d.rule.show.forEach(([w, e, own, merged]) => mine(endingSay(d, w, e, own, merged))); d.items.forEach(([w, e, , own, merged]) => mine(endingSay(d, w, e, own, merged))); }
  // 이름표, 꼬리표, 번호판: 누르면 그 칸을 읽고(번호는 「십이 번」), 듣는 차례에는 그 사람의 말
  // 노선도: 이름표를 읽고 그 사람의 말을 듣는다. 시각 표: 나의 말. 열차: 방송(없으면 이름판을 나의 말로)과 내가 정한 말
  if (kind === 'map') { d.cards.forEach(word); d.rounds.forEach((r) => by(r.who, r.say)); }
  if (kind === 'clock') for (let h = d.hours[0]; h <= d.hours[1]; h += 1) word(hourSay(h));
  if (kind === 'span') d.rounds.forEach((r) => by(d.who, r.say));
  if (kind === 'ride') { if (d.first?.[2]) mine(d.first[2]); d.stops.forEach((s) => (s.say ? by(d.who, s.say) : word(s.show))); [d.stay, d.off].forEach(mine); if (d.door) by(d.who, d.door.say); }
  if (kind === 'tags') { if (d.title) word(d.title); d.cards.forEach((c) => word(cardSay(c))); (d.rounds ?? []).forEach((r) => by(r.who, r.say)); }
  // 확인 문항: 듣기 문항의 대화. 보기는 소리를 내지 않는다
  if (kind === 'quiz') d.items.forEach((it) => (it.talk ?? []).forEach(({ w, t }) => by(w, t)));
  if (kind === 'call') d.rounds.forEach((r) => r.calls.forEach((c) => by(d.who, c.say)));
  if (kind === 'voice') d.talk.forEach(({ me, t }) => by(me ? 'hana' : d.who, t));
  // 아침 길과 밤 정리는 뜻 고르기마다 그 말을 나의 말로 들려준다. 아침 길은 어제까지의 말과 첫 주 낱말에서 고른다
  if (kind === 'recall') Object.values(recallWords(day, lang)).flat().forEach(mine);
  if (kind === 'night') d.list.forEach(mine);
  if (kind === 'finish') d.says.forEach(mine);
  if (kind === 'table' && d.or) mine(d.or);
  // 시장: 목록의 줄은 펴질 때와 다시 누를 때, 두 가게의 값과 권하는 말은 그 목소리로, 이름표는 누르면, 친구의 글은 맞힌 뒤 나의 말로 읽는다. 길 묻기와 친구의 부탁에는 말 차례가 들어 있다
  if (kind === 'memo') word(MEMO[d.n - 1]);
  if (kind === 'cart') { d.rounds.forEach((r) => r.say.forEach((x, k) => by(d.who[k], x))); ['싸요', '비싸요'].forEach(word); }
  if (kind === 'offer') { d.rounds.forEach((r) => by(d.who, r.say)); d.answers.forEach(mine); }
  if (kind === 'wipe') { d.cards.forEach(word); d.rounds.forEach((r) => mine(r.say)); }
  if (kind === 'press') [d.first, ...d.learn, ...d.rounds].filter(Boolean).forEach((r) => by(d.who, r.say));
  if (kind === 'way') { out.push(...linesCalled(['talk', { who: d.who, turns: [d.ask] }], day, lang)); d.legs.forEach((l) => by(d.who, l.say)); }
  if (kind === 'errand') d.stops.forEach((s) => { mine(s.line); out.push(...linesCalled(['talk', { who: s.who, turns: s.turns }], day, lang)); });
  return out;
}
// sound.mjs는 한글만 든 열쇠를 낱말 소리 assets/voice/<글자마다 유니코드 번호(36진)>.mp3로 찾는다. 한글 한 주의 걸음은 모두 이 폴더를 부르고(known은 그 걸음 앞까지 배운 낱자), Day 8부터는 셋이다.
//   받아쓰기(week.mjs write): 듣기와 다 친 뒤에 그 낱말을 빈칸마다 나눠 읽고(speak), 치는 동안 글자가 하나 설 때마다 그 글자를 낸다. 마지막 글쇠는 글자 대신 낱말 전체를 낸다.
//   글쇠: 치는 동안 아직 글자가 아니거나 틀린 글쇠를 누르면 그 글쇠 소리(week-days.mjs SOUND)를 낸다.
//   대체: 지은 주문의 문장 소리가 없으면(틀리게 지은 주문) sayMine이 빈칸마다 나눠 낱말 소리로 읽는다. 주문을 짓는 조각과 문자 답의 조각을 빈칸마다 나눈 낱말을 모은다.
//     말 짓기(talk의 build)는 틀리게 지은 말을 통째로 부르지 않고 놓은 조각을 하나씩 문장 소리로 읽으므로(street-steps.mjs readTiles) 여기서 모으지 않는다.
//   간판: 하루를 마치고 집에 돌아오면 그날 간판이 켜지며 간판 낱말을 낱말 소리로 읽고(week.mjs speak), 한 주를 돌아보는 한 장도 간판을 누르면 그렇게 읽는다.
// 누르는 조각, 표지, 메뉴, 숫자처럼 sayWord로 읽는 것은 문장 소리(하나)로 구워 두었으므로 낱말 소리를 부르지 않는다.
// 두 가지 넘게 잇는 주문은 걸음이 묶음마다 끊은 토막(lib/order.mjs groupsOf)의 문장 소리로 읽는다(낱말 소리로 모으지 않는다).
export function wordsCalled(step, known = new Set()) {
  const [kind, d] = step, out = [], put = (group, w) => { if (w) out.push([group, w]); };
  // 한글 한 주: 낱말(말이면 낱말마다)과, 풀어 읽는 동안 새로 만나는 낱자와 붙여 읽는 글자(week.mjs decode, swap). 사다리에서 다른 글쇠로 지은 글자도 소리를 낸다
  if (['decode', 'swap', 'link', 'read'].includes(kind)) wordsIn(step).forEach((w) => put('읽기', w));
  if (kind === 'decode') for (const s of planOf(d.word, known)) { const ch = [...d.word][s.i]; put('읽기', s.kind === 'letter' ? SOUND[s.u] : s.upto === 1 ? join(...split(ch).slice(0, 2)) : ch); }
  if (kind === 'swap') [...d.to].forEach((ch, i) => { if (ch === [...d.from][i]) return; put('읽기', ch); split(ch).forEach((j, p) => put('읽기', SOUND[unitOf(j, p)])); });
  if (kind === 'ladder') { let cur = split(d.from); d.to.forEach((to, i) => { const next = split(to), slot = next.findIndex((j, p) => j !== cur[p]); d.pieces[i].forEach((j) => { const ps = [...cur]; ps[slot] = j; put('읽기', join(...ps)); }); cur = next; }); }
  if (kind === 'turn') d.cells.flat().forEach((x) => put('읽기', isSyllable(x) ? x : SOUND[x]));
  if (kind === 'called') put('읽기', '씨');
  if (d.friend) bare(d.friend).forEach((w) => put('읽기', w));
  if (kind === 'write' || kind === 'reply') {
    for (const W of [d.words ?? d.word].flat().filter((x) => typeof x === 'string')) {
      bare(W).forEach((w) => put('받아쓰기', w));
      const keys = strokesOf(W);
      for (let done = 1; done < keys.length; done += 1) {
        const j = keys[done - 1];
        if (j === '⇧') continue;
        const now = typedAt(W, done).filter((x) => /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(x)).at(-1);
        if (/[가-힣]/.test(now)) put('받아쓰기', now); else put('글쇠', SOUND[j]);
      }
    }
    KEYS.forEach((j) => { if (j !== '⇧') put('글쇠', SOUND[j]); }); // 틀린 글쇠
  }
  const tiles = (list) => list.filter((x) => x !== '@').flatMap(bare).forEach((w) => put('대체', w));
  if (kind === 'talk') d.turns.forEach((t) => { if (t.order || t.free) tiles(t.tiles); });
  // 문자 답은 받는 말(build, also)과 말이 되는 주문(isOrder)만 보내고 그 문장 소리를 굽는다. 주문을 받는 답만 낱말로 나눠 읽을 일이 있다
  if (kind === 'chat' && d.reply) [d.reply].flat().forEach((r) => { if (isOrder(r)) tiles(r.tiles); });
  if (kind === 'sign') bare(d.word).forEach((w) => put('간판', w));
  if (kind === 'asks') tiles(['이거', '얼마예요?', '네', '주세요']);
  return out;
}

/* ── 연결이 끊겨도 나오게 미리 넣어 둘 소리와 그림 (lib/offline.mjs, sw.js) ── */
// 자료에 이름을 적지 않고 걸음의 코드가 부르는 장면과 그림
const STAGE = { turn: ['board'], swap: ['board'], count: ['board'], quiz: ['board'], ending: ['board'], frame: ['board'], digits: ['terminal'], puff: ['puffbg'], called: ['phone'], street: ['street'], chat: ['chat'], night: ['windows'], memo: ['memo'], cart: ['cart'], press: ['press', 'dough', 'hotteokraw', 'hotteok'] };
// 그날 걸음 자료에 이름이 적힌 것(낱말과 글자의 소리, 낱말 그림, 장면 그림, 물건 그림, 친구의 얼굴과 이름, 거리 날의 대사)과 걸음의 코드가 부르는 소리(위 linesCalled, wordsCalled)와 그림(STAGE, 몽글의 몸짓)을 모은다.
// 걸음이 실제로 부른 것은 서비스 워커가 그때그때 넣어 두니, 이 목록은 아직 걷지 않은 다음 Day와 아침 길에 처음 나오는 말과 장면을 위한 것이다.
// 주소는 쪽 기준 상대 주소이고, 모두 실제 파일이 있다(tests/mongle-offline.test.mjs)
export function assetsOf(day, lang) {
  const out = new Set(), voice = (f) => f && out.add(`assets/voice/${f}`), pic = (src) => src && out.add(`assets/img/${src}.webp`);
  const seen = (x) => {
    if (typeof x === 'string') {
      pic(PICS[x]?.src); if (ART[x]) pic(`art-${ART[x]}`); if (OB[x]) pic(`ob-${x}`); if (FRIENDS[x]) { pic(`f-${x}`); voice(fileOf(FRIENDS[x])); } else if (LATER.has(x)) pic(`f-${x}`);
      if (SOUND[x]) voice(fileOf(SOUND[x])); else if (WORDS[x]) voice(fileOf(x));
    } else if (Array.isArray(x)) x.forEach(seen);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { seen(k); seen(v); }
  };
  const known = knownBefore(day, 0, lang);
  for (const step of [...stepsOf(day, lang), ...moreOf(day)]) {
    seen(step); seen(STAGE[step[0]]); if (step[0] === 'puff') pic('tissue'); if (step[0] === 'memo') pic(PICS.memo.strip.src);
    for (const [, w] of wordsCalled(step, known)) voice(fileOf(w));
    teaches(step).forEach((u) => known.add(u));
    if ([...(step[1].turns ?? []), ...(step[1].finds ?? [])].some((x) => x?.knock)) out.add('assets/voice/knock.wav');
    if (['map', 'ride'].includes(step[0])) out.add('assets/voice/chime.wav');
    if (STREET_DAYS[day]) for (const [who, text] of [...linesIn(step), ...linesCalled(step, day, lang)]) voice(fileOfLine(`${who}:${text}`));
    // 조각으로 지을 수 있는 주문마다 카운터에 놓이는 물건(케이크 두 잔처럼 시켜야 보이는 것까지)
    if (step[0] === 'talk') for (const t of step[1].turns) if (t.tiles) for (const x of ordersFrom(t.tiles)) (readOrder(x).items ?? []).forEach(({ ob }) => pic(`ob-${ob}`));
  }
  if (STREET_DAYS[day]) Object.values(POSE).forEach((x) => pic(`ob-${x}`));
  // 걸음 밖의 화면(week.mjs): 집의 거리 사진과 튜터 얼굴, 오늘 간판, 하루 끝이 보이는 내일 간판. 골목 읽기는 첫날을 마치면 한 주의 간판을 모두 쓴다
  const st = streetOf(day);
  pic(PICS[st === 1 ? 'street' : `street${st}`]?.src);
  ['yuzu', 'noya', 'both'].forEach((x) => pic(`f-${x}`));
  for (let n = 1; n <= (day === 1 ? 2 : WEEK); n += 1) pic(PICS[`sign${n}`]?.src);
  pic(PICS[`sign${day}`]?.src);
  return [...out];
}
export const assetsUpTo = (day, lang) => [...new Set(Array.from({ length: Math.max(0, Math.min(BUILT, day)) }, (_, i) => assetsOf(i + 1, lang)).flat())];
// 걸음 하나가 보일 장면 사진의 이름: 자료에 적힌 것(대화 중간에 바뀌는 사진, 아침 길의 그림까지)과 걸음의 코드가 스스로 부르는 것(STAGE).
// 하루를 시작할 때 미리 부른다(week.mjs walk). 빠뜨리면 느린 연결에서 그 장면이 검은 바탕으로 먼저 열린다(12-19 문자 화면)
export const scenesOf = ([kind, d]) => [...new Set([d?.pic, ...(d?.turns ?? []).flatMap((t) => [t.pic, t.open]), ...(d?.items ?? []).map((it) => it?.pic), ...[d?.rounds].flat().map((r) => r?.pic), ...(d?.legs ?? []).map((l) => l.pic), ...(d?.stops ?? []).flatMap((s) => [s.pic, ...(s.turns ?? []).flatMap((t) => [t.pic, t.open])]), ...Object.values({ ...d?.fresh, ...d?.again }), ...(d?.pic ? [] : STAGE[kind] ?? [])])].filter((x) => typeof x === 'string' && PICS[x]);
// 그날 놓일 물건과 친구 얼굴의 주소
export const smallPicsOf = (day, lang) => assetsOf(day, lang).filter((u) => /\/(ob|f)-[^/]+$/.test(u));

/* ── 읽기 고르기에 함께 놓을 소리 ── */
// 모양이 가까운 낱자. 하나만 바꾸면 읽어야만 가려지는 소리가 된다
const LIKE = { ㄱ: 'ㅋㄴ', ㅋ: 'ㄱㅌ', ㄴ: 'ㄷㄹㄱ', ㄷ: 'ㄴㅌㄹ', ㄹ: 'ㄷㅌㄴ', ㅌ: 'ㄷㄹㅋ', ㅁ: 'ㅂㅇ', ㅂ: 'ㅁㅍ', ㅍ: 'ㅂㅌ', ㅅ: 'ㅈㅊㄱ', ㅈ: 'ㅅㅊ', ㅊ: 'ㅈㅎㅅ', ㅇ: 'ㅎㅁ', ㅎ: 'ㅇㅊ', ㄲ: 'ㄱㄸ', ㄸ: 'ㄷㄲ', ㅃ: 'ㅂㄸ', ㅆ: 'ㅅㅉ', ㅉ: 'ㅈㅆ',
  ㅏ: 'ㅓㅣㅗ', ㅓ: 'ㅏㅜㅣ', ㅗ: 'ㅜㅏㅡ', ㅜ: 'ㅗㅡㅓ', ㅡ: 'ㅜㅗㅣ', ㅣ: 'ㅏㅓㅡ', ㅐ: 'ㅏㅓㅣ', ㅔ: 'ㅓㅣㅏ', ㅑ: 'ㅏㅕ', ㅕ: 'ㅓㅑ', ㅛ: 'ㅗㅠ', ㅠ: 'ㅜㅛ', ㅘ: 'ㅝㅗ', ㅝ: 'ㅘㅜ', ㅟ: 'ㅢㅜ', ㅢ: 'ㅟㅡ', ㅚ: 'ㅟㅗ', ㅙ: 'ㅘㅐ', ㅞ: 'ㅝㅔ', ㅖ: 'ㅔㅕ', ㅒ: 'ㅐㅑ' };
const LIKE_END = { ㅇ: 'ㅁㄴ', ㄴ: 'ㅇㄹㅁ', ㄹ: 'ㄴㅁㅇ', ㅁ: 'ㅇㅂㄴ', ㄱ: 'ㄴㅇ', ㅂ: 'ㅁㄹ', ㅅ: 'ㄴㄱ', ㅈ: 'ㄴㄱ', ㅊ: 'ㄴㄱ', ㅌ: 'ㄴㄱ', ㄲ: 'ㄴㅇ' };
// 두 낱말이 얼마나 닮았나
export function closeTo(a, b) {
  const x = unitsOfWord(a), y = unitsOfWord(b);
  return x.filter((u, i) => y[i] === u).length * 2 - Math.abs(x.length - y.length);
}
// 낱자를 바꾸다 우연히 욕이나 비하하는 말이 되는 소리는 놓지 않는다
const SHY = { en: /(^|-)(jap|shit|shi-t|tit|dik|kok|puk|sek|seks|nik-ga|ni-ga|neg-ro|pi-seu|ho-mo)(-|$)/, mn: /(^|-)(ху-и|хүй|пис|пи-сы|ба-аг|ги-чи|сэкс|сэг)(-|$)/ };
// 곁에 놓을 소리 셋: 홀소리 하나만 다른 것(첫 낱자가 같다), 닿소리 하나만 다른 것, 가장 닮은 진짜 낱말.
// 그래서 첫 글자만 보고는 고를 수 없다. 배운 낱자만 쓴다
export function nearSounds(word, words, lang, known, rand = Math.random) {
  const said = new Set([soundOf(word, lang)]), out = [], chars = [...word];
  const take = (w) => { const s = w && soundOf(w, lang); if (!s || said.has(s) || (!WORDS[w] && SHY[lang].test(s))) return false; said.add(s); out.push(w); return true; };
  const mix = (list) => [...list].map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const twist = (parts) => {
    const made = [];
    chars.forEach((ch, i) => { if (!isSyllable(ch)) return; const ps = split(ch); parts.forEach((p) => { if (!ps[p]) return; for (const j of (p === 2 ? LIKE_END : LIKE)[ps[p]] ?? '') if (known.has(unitOf(j, p))) { const q = [...ps]; q[p] = j; made.push(chars.map((c, k) => (k === i ? join(...q) : c)).join('')); } }); });
    return mix(made);
  };
  const real = words.filter((w) => w !== word && [...w].length === chars.length).sort((a, b) => closeTo(word, b) - closeTo(word, a));
  twist([1]).some(take);
  twist([0, 2]).some(take);
  real.some(take);
  for (const w of [...twist([0, 1, 2]), ...words]) { if (out.length >= 3) break; take(w); }
  return out.slice(0, 3);
}
