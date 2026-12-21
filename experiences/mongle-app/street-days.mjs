// 미리 서울 — Day 8부터의 하루들 (2026-12-15)
//
// 한글 한 주(week-days.mjs)와 같은 약속이다. 하루는 자료이고, 그림에는 글자가 없다. 여기서는 낱말과 말, 물건, 값, 대화의 차례를 적는다.
// 하루의 차례: 아침 길(recall) → 장면(sign부터 voice까지) → 숙제(write, reading, listen, chat) → 밤 정리(night) → 오늘 할 수 있게 된 말(finish)
// 걸음의 꼴은 street-steps.mjs에 하나씩 있다. 글은 [몽골어, 영어]로 적는다.
// 거리마다의 하루들은 따로 둔다: street-2.mjs(카페 골목, Day 8~14), street-3.mjs(새 친구 거리, Day 15~21), street-4.mjs(편의점 골목, Day 22~28), street-5.mjs(분식집 거리, Day 29~35), street-6.mjs(고시원과 내 방, Day 36~42), street-7.mjs(지하철역, Day 43~49), street-8.mjs(시장, Day 50~56). 이 파일에는 그림, 물건, 뜻과 값을 짓는 셈이 있다.
// 이 파일은 week-days.mjs를 부르지 않는다(거꾸로 week-days.mjs가 이 자료를 합친다).
import { PARTS, readOrder } from './lib/order.mjs';
import { CAFE, CAFE_MEAN, CAFE_SAID } from './street-2.mjs';
import { AGE, COUNTRY, HOBBY, JOB, MEETUP, MEETUP_MEAN, PEOPLE } from './street-3.mjs';
import { MARKET, MARKET_MEAN, MARKET_SAID } from './street-4.mjs';
import { MEAL, MEAL_MEAN, MEAL_SAID } from './street-5.mjs';
import { HOME_DAYS, HOME_MEAN, HOME_OWNER, HOME_PLACE, HOME_SAID, HOME_THING } from './street-6.mjs';
import { RAIL_DAYS, RAIL_MEAN, RAIL_PLACE, RAIL_SAID } from './street-7.mjs';
import { MEMO, STALL_DAYS, STALL_MEAN, STALL_PLACE, STALL_SAID } from './street-8.mjs';

const S = [1024, 1536];
/* ── 그림 ── */
// spots: 진열장에 놓을 물건의 가운데(%). 선반이 둘이면 [가운데, 바닥 높이]로 적는다. shelf: 진열장 바닥 높이(%), base: 계산대 위에 물건이 서는 가장 낮은 자리(%)
// see: 넓은 화면에서 함께 보여야 하는 위아래 범위(%)
const COUNTER = { bw: 328, see: [9, 75] };
export const STREET_PICS = {
  sign8: { src: 'c-sign8', size: S, box: [14.45, 18.49, 71, 12.37], tone: 'dark', off: '#5C6A34' },
  sign9: { src: 'c-sign9', size: S, box: [11.33, 22.72, 77.25, 13.87], tone: 'dark', off: '#7C2A34' },
  sign10: { src: 'c-sign10', size: S, box: [10.84, 22.33, 78.12, 13.15], tone: 'dark', off: '#2F6A3B' },
  sign11: { src: 'c-sign11', size: S, box: [14.26, 22.14, 71.68, 12.37], tone: 'dark', off: '#6B4736' },
  sign12: { src: 'c-sign12', size: S, box: [14.06, 23.24, 71.78, 12.04], tone: 'dark', off: '#4A4340' },
  sign13: { src: 'c-sign13', size: S, box: [14.36, 22.46, 71.29, 12.3], tone: 'dark', off: '#6B3552' },
  sign14: { src: 'c-sign14', size: S, box: [13.87, 34.77, 72.75, 10.94], tone: 'dark', off: '#34406E', see: [12, 70] },
  counter8: { src: 'c-counter8', size: S, box: [8.79, 12.37, 82.57, 19.66], tone: 'dark', ...COUNTER },
  counter9: { src: 'c-counter9', size: S, box: [8.79, 14.26, 81.84, 16.8], tone: 'dark', ...COUNTER },
  counter10: { src: 'c-counter10', size: S, box: [7.52, 11.59, 84.67, 21.42], tone: 'dark', ...COUNTER },
  counter11: { src: 'c-counter11', size: S, box: [7.81, 11.85, 84.38, 17.77], tone: 'dark', ...COUNTER, spots: [14.3, 38.5, 62, 85.9], shelf: 49.2, small: .66, cards: [[5.86, 52.15, 16.8, 5.53], [30.08, 52.08, 16.8, 5.6], [53.52, 52.15, 16.89, 5.53], [77.54, 52.08, 16.7, 5.57]] },
  counter12: { src: 'c-counter12', size: S, box: [5.66, 14.06, 88.28, 20.83], tone: 'dark', ...COUNTER },
  counter13: { src: 'c-counter13', size: S, box: [8.2, 13.93, 83.3, 18.95], tone: 'dark', ...COUNTER, spots: [22, 50, 78], shelf: 46.4, small: .66 },
  counter14: { src: 'c-counter14', size: S, box: [9.18, 11.85, 81.15, 20.31], tone: 'dark', ...COUNTER },
  case8: { src: 'c-case8', size: S, box: [8.79, 11.39, 82.13, 20.12], tone: 'dark', ...COUNTER, spots: [23, 50, 77], shelf: 55.4, small: .74 },
  pickup: { src: 'c-pickup', size: S, box: [11.33, 11.85, 77.34, 20.9], tone: 'dark', bw: 310, see: [9, 75], slip: [33, 56, 34, 12.6] },
  menu9: { src: 'c-menu9', size: S, box: [7.42, 9.05, 85.1, 52.93], tone: 'dark', bw: 346, yc: 252, slots: [[0, 13.9], [21.9, 13.3], [43.5, 13.2], [64.4, 13.8], [86.2, 13.8]] },
  receipt: { src: 'c-receipt', size: S, box: [12.99, 4.36, 71.68, 58], tone: 'light', bw: 300, yc: 236, pad: 8 },
  terminal: { src: 'c-terminal', size: S, box: [14.75, 19.47, 69.82, 20.15], tone: 'light', bw: 300, yc: 170 },
  aboard: { src: 'c-aboard', size: S, box: [20.41, 13.54, 58.59, 49.41], tone: 'dark', bw: 262, yc: 240, pad: 7 },
  chat: { src: 'c-chat', size: S, box: [16.02, 4.23, 67.68, 66.21], tone: 'light', bw: 264, yc: 236 },
  table14: { src: 'c-table14', size: S, box: [12, 4, 76, 26], tone: 'dark', bw: 300, yc: 120, base: 80 },
  windows: { src: 'c-windows', size: S, box: [8.5, 7.3, 83, 61.4], tone: 'dark', bw: 330, yc: 236,
    panes: [[9.6, 8.2, 35.9, 11.6], [54.5, 8.2, 35.9, 11.6], [9.6, 24.4, 35.9, 11.6], [54.5, 24.4, 35.9, 11.6], [9.6, 40.5, 35.9, 11.6], [54.5, 40.5, 35.9, 11.6], [9.6, 56.5, 35.9, 11.6], [54.5, 56.5, 35.9, 11.6]] },
  street2: { src: 'c-street2', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  street3: { src: 'c-street3', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  // 셋째 거리: 간판, 모임 자리, 읽을 판. cards는 이름표, 꼬리표, 번호판의 자리(그림의 %)
  sign15: { src: 'c-sign15', size: S, box: [11.23, 19.92, 77.15, 12.43], tone: 'dark', off: '#2E6A6E' },
  sign16: { src: 'c-sign16', size: S, box: [14.55, 21.68, 70.7, 12.89], tone: 'dark', off: '#464961' },
  sign17: { src: 'c-sign17', size: S, box: [11.62, 24.09, 76.76, 12.24], tone: 'dark', off: '#4B584B' },
  sign18: { src: 'c-sign18', size: S, box: [13.77, 22.66, 72.36, 14.13], tone: 'dark', off: '#5C336E' },
  sign19: { src: 'c-sign19', size: S, box: [14.65, 22.66, 70.61, 11.78], tone: 'dark', off: '#5C5C61' },
  sign20: { src: 'c-sign20', size: S, box: [8.69, 23.76, 82.03, 12.7], tone: 'dark', off: '#68463C' },
  sign21: { src: 'c-sign21', size: S, box: [14.16, 25.26, 71.19, 13.15], tone: 'dark', off: '#383E55' },
  room15: { src: 'c-room15', size: S, box: [12.79, 17.38, 79.3, 15.49], tone: 'light', ...COUNTER },
  lounge16: { src: 'c-lounge16', size: S, box: [9.96, 10.61, 79.69, 21.16], tone: 'dark', ...COUNTER },
  desk17: { src: 'c-desk17', size: S, box: [9.08, 12.04, 81.84, 19.99], tone: 'dark', ...COUNTER },
  counter19: { src: 'c-counter19', size: S, box: [8.2, 15.23, 84.18, 20.18], tone: 'dark', ...COUNTER },
  karaoke: { src: 'c-karaoke', size: S, box: [8.98, 12.3, 81.93, 27.41], tone: 'dark', ...COUNTER },
  porch20: { src: 'c-porch20', size: S, box: [14.65, 5.34, 67.77, 61.46], tone: 'light', bw: 250, yc: 200 },
  notice21: { src: 'c-notice21', size: S, box: [15.14, 11.26, 68.26, 46.16], tone: 'light', bw: 280, yc: 250 },
  form17: { src: 'c-form17', size: S, box: [10.35, 11.26, 76.8, 45.1], tone: 'light', bw: 300, yc: 250, slots: [[0, 25.8], [27.6, 19.5], [48.9, 19.6], [70.4, 29.6]] },
  mytag: { src: 'c-mytag', size: S, box: [8.3, 33.98, 83.01, 21.09], tone: 'light', bw: 330, yc: 230, cards: [[8.3, 33.98, 83.01, 21.09]] },
  nametags: { src: 'c-nametags', size: S, box: [16.8, 12.89, 67, 42], tone: 'light', bw: 300, yc: 250, slots: [[0, 20.5], [26.7, 20.8], [53.5, 20.1], [80, 20]],
    cards: [[16.8, 12.89, 66.99, 8.59], [16.99, 24.09, 66.7, 8.72], [17.09, 35.35, 66.7, 8.46], [16.89, 46.48, 66.8, 8.4]] },
  lockers: { src: 'c-lockers', size: S, box: [6.25, 14.45, 88, 36.7], tone: 'light', bw: 340, yc: 220,
    cards: [[6.35, 14.45, 38.87, 8.27], [55.27, 14.45, 39.06, 8.27], [6.25, 42.84, 38.96, 8.27], [55.27, 42.84, 38.96, 8.27]] },
  luggage: { src: 'c-luggage', size: S, box: [13.87, 21.48, 72, 32.7], tone: 'light', bw: 300, yc: 230,
    cards: [[13.87, 21.48, 30.86, 7.29], [55.37, 21.55, 30.96, 7.23], [14.16, 46.88, 31.05, 7.16], [55.47, 47.01, 31.15, 7.1]] },
  // 넷째 거리: 가게 일곱의 간판과 계산대, 진열대, 매장 안내판, 할인 전단, 평상
  street4: { src: 'c-street4', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  sign22: { src: 'c-sign22', size: S, box: [13.57, 22.27, 72.75, 13.41], tone: 'dark', off: '#2A7684' },
  sign23: { src: 'c-sign23', size: S, box: [13.38, 22.4, 73.34, 13.35], tone: 'dark', off: '#B0474C' },
  sign24: { src: 'c-sign24', size: S, box: [14.94, 22.4, 70.21, 12.83], tone: 'dark', off: '#55743A' },
  sign25: { src: 'c-sign25', size: S, box: [13.48, 21.94, 73.14, 13.35], tone: 'dark', off: '#465680' },
  sign26: { src: 'c-sign26', size: S, box: [14.06, 22.01, 71.58, 13.09], tone: 'dark', off: '#7E3F5E' },
  sign27: { src: 'c-sign27', size: S, box: [12.89, 20.96, 74.12, 12.83], tone: 'dark', off: '#7A5347' },
  sign28: { src: 'c-sign28', size: S, box: [12.6, 25.72, 74.8, 12.43], tone: 'dark', off: '#667034' },
  counter22: { src: 'c-counter22', size: S, box: [6.64, 12.83, 86.62, 20.51], tone: 'dark', ...COUNTER },
  counter22b: { src: 'c-counter22b', size: S, box: [6.64, 12.83, 86.62, 20.51], tone: 'dark', ...COUNTER }, // 비가 그친 뒤의 같은 가게
  counter23: { src: 'c-counter23', size: S, box: [8.89, 12.89, 82.23, 18.82], tone: 'dark', ...COUNTER },
  counter24: { src: 'c-counter24', size: S, box: [8.01, 11.46, 83.98, 18.03], tone: 'dark', ...COUNTER },
  counter25: { src: 'c-counter25', size: S, box: [7.81, 14.78, 84.77, 17.9], tone: 'dark', ...COUNTER },
  counter26: { src: 'c-counter26', size: S, box: [5.57, 13.28, 88.67, 21.68], tone: 'dark', ...COUNTER },
  counter27: { src: 'c-counter27', size: S, box: [7.62, 12.57, 84.67, 20.31], tone: 'dark', ...COUNTER },
  counter28: { src: 'c-counter28', size: S, box: [9.57, 11.26, 81.35, 21.09], tone: 'dark', ...COUNTER },
  shelf22: { src: 'c-shelf22', size: S, box: [7.91, 10.42, 84.08, 19.01], tone: 'dark', ...COUNTER, spots: [[22, 46.6], [50, 46.6], [78, 46.6], [34, 61], [66, 61]], shelf: 46.6, small: .66 },
  shelf23: { src: 'c-shelf23', size: S, box: [9.18, 9.77, 81.35, 17.9], tone: 'dark', ...COUNTER, spots: [15.3, 38.5, 61.4, 84.5], shelf: 49.5, small: .66, cards: [[7.13, 51.5, 16.31, 6.05], [30.47, 51.56, 16.11, 5.99], [53.32, 51.56, 16.11, 5.99], [76.46, 51.5, 16.11, 5.99]] },
  shelf25: { src: 'c-shelf25', size: S, box: [7.91, 11.52, 83.98, 17.97], tone: 'dark', ...COUNTER, spots: [34, 66], shelf: 48.7, small: .74 },
  aisles23: { src: 'c-aisles23', size: S, box: [3.81, 12.11, 92.48, 38.94], tone: 'light', bw: 350, yc: 236, cards: [[3.91, 12.17, 42.19, 9.44], [54, 12.11, 42.29, 9.51], [3.81, 41.41, 42.19, 9.64], [54.1, 41.41, 42.19, 9.64]] },
  flyer26: { src: 'c-flyer26', size: S, box: [12.3, 8.92, 75.1, 50.78], tone: 'light', bw: 300, yc: 236, slots: [[0, 15.4], [21, 22], [46, 22], [71, 22]] },
  table28: { src: 'c-table28', size: S, box: [10, 8, 80, 17], tone: 'light', bw: 300, yc: 120, base: 84 },
  // 다섯째 거리: 끼니마다의 간판과 계산대, 벽의 차림표, 키오스크, 셀프 칸, 친구 넷이 앉은 상. alone: 몽글이 서지 않는다(상에 이미 친구들이 앉아 있거나, 몽글이 집에서 우유를 기다리는 동안 혼자 간 가게라서). seats: 친구마다의 자리(왼쪽부터 솔리오, 노야, 유주, 비토)
  street5: { src: 'c-street5', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  sign29: { src: 'c-sign29', size: S, box: [11.72, 19.01, 76.27, 13.22], tone: 'dark', off: '#C64A4E' },
  sign30: { src: 'c-sign30', size: S, box: [13.67, 22.01, 72.75, 12.76], tone: 'dark', off: '#48703A' },
  sign31: { src: 'c-sign31', size: S, box: [11.13, 21.29, 77.15, 13.09], tone: 'dark', off: '#465A86' },
  sign32: { src: 'c-sign32', size: S, box: [14.55, 22.66, 70.7, 11.85], tone: 'dark', off: '#BC6A33' },
  sign33: { src: 'c-sign33', size: S, box: [12.79, 19.73, 74.32, 14.45], tone: 'dark', off: '#7E5443' },
  sign34: { src: 'c-sign34', size: S, box: [11.72, 23.96, 76.46, 12.5], tone: 'dark', off: '#3A6EB4' },
  sign35: { src: 'c-sign35', size: S, box: [14.26, 18.1, 71.29, 14.26], tone: 'dark', off: '#524E58' },
  counter29: { src: 'c-counter29', size: S, box: [8.3, 12.76, 83.4, 19.27], tone: 'dark', ...COUNTER, alone: true },
  counter30: { src: 'c-counter30', size: S, box: [8.2, 11.98, 83.4, 20.44], tone: 'dark', ...COUNTER },
  counter31: { src: 'c-counter31', size: S, box: [8.98, 12.43, 82.42, 19.66], tone: 'dark', ...COUNTER, alone: true },
  counter33: { src: 'c-counter33', size: S, box: [9.67, 13.28, 80.47, 18.36], tone: 'dark', ...COUNTER, alone: true },
  counter34: { src: 'c-counter34', size: S, box: [8.59, 12.24, 82.71, 19.66], tone: 'dark', ...COUNTER },
  friends32: { src: 'c-friends32', size: S, box: [7.62, 11.72, 84.86, 17.58], tone: 'dark', ...COUNTER, alone: true, seats: [14, 38, 62, 86] },
  friends35: { src: 'c-friends35', size: S, box: [5.76, 12.89, 88.09, 18.68], tone: 'dark', ...COUNTER, alone: true, seats: [13.5, 37.5, 60.5, 84.5] },
  kiosk30: { src: 'c-kiosk30', size: S, box: [12.21, 8.79, 75.78, 47.79], tone: 'light', bw: 318, yc: 232, slot: [29, 62.6, 42] },
  kiosk34: { src: 'c-kiosk34', size: S, box: [11.82, 9.05, 75.49, 49.67], tone: 'light', bw: 318, yc: 232, slot: [32, 64.8, 36] },
  menu29: { src: 'c-menu29', size: S, box: [8.59, 11.52, 82.81, 52.28], tone: 'light', bw: 346, yc: 252, slots: [[0, 13.45], [21.67, 13.33], [43.1, 13.33], [64.77, 13.2], [86.55, 13.45]] },
  menu33: { gap: 1.15, src: 'c-menu33', size: S, box: [12.4, 7.81, 74.8, 53.71], tone: 'light', bw: 300, yc: 236, pad: 9 },
  self31: { src: 'c-self31', size: S, box: [7.71, 10.42, 84.38, 12.83], tone: 'dark', bw: 336, yc: 104, cards: [[5.27, 52.93, 18.07, 5.73], [29.49, 52.93, 17.77, 5.79], [53.22, 52.93, 17.87, 5.79], [77.25, 52.93, 18.16, 5.73]] },
  // 여섯째 거리: 관리실, 내 방, 창문, 열쇠 칸, 두 층의 문, 밤의 화장실, 부엌, 떡집, 부동산. 몽글은 내 가방 안에 있으므로 어디에도 서지 않는다(alone)
  //   zones: 누르는 자리(spot), plates: 문마다의 팻말, doors: 문짝(두드리면 얼굴이 나온다)
  //   places: 물건을 놓는 자리(place, put과 say의 on). x 가운데, base 바닥, tall 물건 크기의 배, room 넘으면 줄이거나 눕힐 높이, shade 그늘, front 그 앞을 가리는 사진 조각(다각형)
  street6: { src: 'c-street6', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  sign36: { src: 'c-sign36', size: S, box: [15.3, 19, 70, 14.4], tone: 'dark', off: '#4D6A90' },
  sign37: { src: 'c-door37', size: S, box: [15.3, 18.6, 69.2, 13.4], tone: 'dark', off: '#2F7775' },
  sign38: { src: 'c-sign38', size: S, box: [13.9, 18, 72.3, 13.5], tone: 'dark', off: '#3D5FA0' },
  sign39: { src: 'c-sign39', size: S, box: [13.3, 19.7, 73, 14.2], tone: 'dark', off: '#6C8836' },
  sign40: { src: 'c-sign40', size: S, box: [13.8, 21.7, 72.5, 13.5], tone: 'dark', off: '#A34A60' },
  sign41: { src: 'c-sign41', size: S, box: [12.9, 22.2, 74.3, 13.3], tone: 'dark', off: '#AE4A4D' },
  sign42: { src: 'c-sign42', size: S, box: [7.8, 14, 84.3, 14.5], tone: 'dark', off: '#74446C' },
  floors36: { src: 'c-floors36', size: S, box: [8.5, 12.2, 82, 48.9], tone: 'light', bw: 346, yc: 252, slots: [[0, 16.2], [27.4, 16.8], [55.4, 16.6], [84, 16]] },
  ads41: { src: 'c-ads41', size: S, box: [8.5, 11.3, 82.8, 45.5], tone: 'light', bw: 346, yc: 240, slots: [[0, 30.1], [34.9, 30.1], [69.9, 30.1]] },
  counter36: { src: 'c-counter36', size: S, box: [7.4, 12.6, 85.3, 20.6], tone: 'dark', ...COUNTER, alone: true },
  counter39: { src: 'c-counter39', size: S, box: [8.2, 12, 83.2, 19.9], tone: 'dark', ...COUNTER, alone: true },
  counter40: { src: 'c-counter40', size: S, box: [8, 12.8, 83.4, 19.1], tone: 'dark', ...COUNTER, alone: true },
  counter41: { src: 'c-counter41', size: S, box: [8.3, 12.2, 83.4, 19.6], tone: 'dark', ...COUNTER, alone: true },
  door37: { src: 'c-door37', size: S, box: [15.3, 18.6, 69.2, 13.4], tone: 'dark', bw: 316, see: [12, 82], alone: true },
  window36a: { src: 'c-window36a', size: S, box: [8, 10.6, 83.9, 15.2], tone: 'dark', ...COUNTER, alone: true, zones: { 창문: [14.6, 31.4, 70.6, 40.5] } },
  window36b: { src: 'c-window36b', size: S, box: [8, 10.6, 83.9, 15.2], tone: 'dark', ...COUNTER, alone: true },
  window42: { src: 'c-window42', size: S, box: [7.9, 10.8, 84, 15], tone: 'dark', ...COUNTER, alone: true },
  keys37: { src: 'c-keys37', size: S, box: [8.9, 8.1, 82, 11.1], tone: 'dark', bw: 330, yc: 96, cards: [[10, 36, 36.1, 7.8], [53.1, 36.1, 36.1, 7.8], [10, 60.2, 35.9, 7.9], [53.2, 60.2, 35.9, 7.9]] },
  fridge39: { src: 'c-fridge39', size: S, box: [9.6, 8.9, 80.7, 12.4], tone: 'dark', bw: 330, yc: 100, cards: [[10.1, 42.1, 35.3, 5.1], [54.5, 42.1, 35.2, 5.1], [10.1, 66.7, 35.4, 5.3], [54.4, 66.8, 35.3, 5.2]] },
  room36: { src: 'c-room36', size: S, box: [7.1, 10.2, 85.7, 16.7], tone: 'dark', bw: 328, see: [9, 88], alone: true,
    zones: { 침대: [2.1, 50, 53.2, 19.5], 책상: [57.9, 49.2, 40.5, 19.2], 창문: [36.5, 30, 27, 18.5], 가방: [26.6, 69.6, 46.3, 17.4] },
    places: {
      '침대 위': { x: 38, base: 55.6, room: 10.4, zone: [19.5, 44.5, 35.5, 13] }, '침대 아래': { x: 29, base: 67.8, room: 6, shade: .76, zone: [4, 60.5, 50, 9] },
      '책상 아래': { x: 69.5, base: 67.4, room: 11, wide: 17, shade: .8, zone: [60, 54, 37.5, 15] }, '가방 안': { x: 49, base: 79.6, tall: .64, zone: [26.6, 70.5, 46.3, 16.5], front: 'polygon(29.4% 71.2%, 31.6% 72.9%, 36% 73.6%, 50% 73.7%, 64% 73.6%, 68% 72.9%, 70% 71.2%, 74% 88%, 25% 88%)' },
      '책상 앞': { x: 87, base: 76, tall: 1 }, '책상 위': { x: 65.5, base: 51.8 }, '책상 가운데': { x: 79, base: 52 }, '책상 끝': { x: 92, base: 51.8 },
    } },
  floors40: { src: 'c-floors40', size: S, box: [5.5, 8.3, 88.7, 15.2], tone: 'dark', bw: 336, see: [6, 84], alone: true,
    zones: { '401호': [7.9, 30.2, 22.9, 22.6], '402호': [39.1, 30.2, 22.9, 22.6], '403호': [70.1, 30.2, 22.9, 22.6], '302호': [7.9, 58, 22.9, 22.6], 부엌: [39.1, 58, 22.9, 22.6], 화장실: [70.1, 58, 22.9, 22.6] },
    plates: { '401호': [7.9, 30.3, 22.9, 3.7], '402호': [39.1, 30.3, 22.9, 3.7], '403호': [70.1, 30.3, 22.9, 3.7], '302호': [7.9, 58.1, 22.9, 3.7], 부엌: [39.1, 58.1, 22.9, 3.7], 화장실: [70.1, 58.1, 22.9, 3.7] },
    doors: { '401호': [10.8, 36.1, 16.5, 16.2], '402호': [42, 36.1, 16.5, 16.2], '403호': [73.1, 36.1, 16.5, 16.2], '302호': [10.8, 63.9, 16.5, 16.2], 부엌: [42, 63.9, 16.5, 16.2], 화장실: [73.1, 63.9, 16.5, 16.2] } },
  bath38: { src: 'c-bath38', size: S, box: [8.5, 10.6, 82.8, 14.3], tone: 'dark', bw: 328, see: [9, 80], alone: true,
    zones: { 거울: [39.1, 29.2, 31.9, 22.7], 세탁기: [4.9, 48.7, 30.4, 26.7], 스위치: [76.5, 34.4, 12.8, 8.9], 세면대: [39, 53.2, 31, 14], 수건: [74.4, 45.4, 15.6, 21.6] },
    places: { 거울: { x: 54.8, base: 50.6, tall: 1 } } },
  friends42: { src: 'c-friends42', size: S, box: [7.1, 10.6, 85.7, 16.5], tone: 'dark', bw: 328, see: [9, 88], alone: true,
    zones: { 비토: [15.8, 40.2, 18.9, 21.3], 노야: [42.3, 35.3, 16.5, 14.3], 솔리오: [70, 38.4, 17.2, 11.7], 유주: [68.1, 52.9, 27, 27.7], 몽글: [37.7, 66.4, 20.1, 9.4] },
    places: { 선물: { x: 45, base: 58.8, tall: .78 } } },
  // 일곱째 거리: 역 앞, 승강장과 열차 안, 개찰구, 안내 창구와 시계 홀, 시청 앞 광장, 박물관 문, 몽골 거리. 여기서도 몽글은 내 가방 안이고 모루는 사진 속에 있다
  //   cards: 노선도의 이름표(tags와 map), dial: 앱이 눈금과 바늘을 그리는 시계판(왼쪽, 위, 너비, 높이), hands: 걸음이 따로 정하지 않을 때의 시각
  street7: { src: 'c-street7', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  sign43: { src: 'c-sign43', size: S, box: [12.5, 23.76, 75.2, 13.61], tone: 'dark', off: '#4A7030' },
  sign44: { src: 'c-sign44', size: S, box: [12.6, 21.74, 74.8, 14.65], tone: 'dark', off: '#3C5088' },
  sign45: { src: 'c-sign45', size: S, box: [13.67, 22.79, 72.17, 12.63], tone: 'dark', off: '#2F7F82' },
  sign46: { src: 'c-sign46', size: S, box: [14.06, 22.27, 71.68, 12.37], tone: 'dark', off: '#7A3A63' },
  sign47: { src: 'c-sign47', size: S, box: [13.96, 18.49, 71.97, 13.74], tone: 'dark', off: '#57524F', alone: true },
  sign48: { src: 'c-sign48', size: S, box: [12.01, 21.55, 75.78, 14.06], tone: 'dark', off: '#5597CE' },
  entry43: { src: 'c-entry43', size: S, box: [7.42, 18.16, 84.86, 12.43], tone: 'dark', bw: 333, see: [15, 73], alone: true },
  platform43: { src: 'c-platform43', size: S, box: [9.08, 12.83, 81.45, 11.59], tone: 'dark', bw: 328, see: [10, 70], alone: true },
  train43: { src: 'c-train43', size: S, box: [7.91, 12.63, 84.08, 13.22], tone: 'dark', bw: 330, see: [10, 72], alone: true },
  map43: { src: 'c-map43', size: S, box: [5, 11, 90, 52.5], tone: 'light', bw: 352, yc: 226, fill: .8, cards: [[35.55, 16.08, 28.61, 4.1], [67.38, 20.64, 24.9, 4.04], [7.23, 30.27, 23.63, 4.1], [69.14, 38.93, 23.73, 4.1], [35.64, 52.08, 28.52, 4.17]] },
  map44: { src: 'c-map44', size: S, box: [5, 11, 90, 52.5], tone: 'light', bw: 352, yc: 226, fill: .8, cards: [[35.55, 16.08, 28.61, 4.1], [67.38, 20.64, 24.9, 4.04], [7.23, 30.27, 23.63, 4.1], [69.14, 38.93, 23.73, 4.1], [35.64, 52.08, 28.52, 4.17], [37.79, 28.45, 24.32, 3.78]] },
  gate44a: { src: 'c-gate44a', size: S, box: [8.2, 13.41, 83.4, 11.78], tone: 'dark', bw: 328, see: [10, 73], alone: true, places: { 카드: { x: 64.7, base: 53.4, tall: .36 } } },
  gate44b: { src: 'c-gate44b', size: S, box: [8.3, 13.35, 83.3, 11.78], tone: 'dark', bw: 328, see: [10, 71], alone: true },
  train44: { src: 'c-train44', size: S, box: [15.72, 20.51, 68.26, 8.92], tone: 'light', bw: 282, see: [11, 69], alone: true },
  desk45: { src: 'c-desk45', size: S, box: [12.5, 20.7, 74.8, 9.38], tone: 'dark', bw: 328, see: [3, 75], alone: true },
  clock45a: { src: 'c-clock45a', size: S, box: [14.94, 17.19, 69.82, 7.94], tone: 'dark', bw: 340, yc: 92, see: [15, 79], alone: true, dial: [29, 28.55, 41.2, 27.5], hands: [2, 0] },
  clock45c: { src: 'c-clock45c', size: S, box: [14.94, 17.19, 69.82, 7.94], tone: 'dark', bw: 340, yc: 92, see: [15, 79], alone: true, dial: [29, 28.55, 41.2, 27.5], hands: [2, 0] },
  plaza45: { src: 'c-plaza45', size: S, box: [12.7, 9.96, 74.32, 8.4], tone: 'dark', bw: 322, yc: 80, see: [7, 79], alone: true, dial: [30.9, 22.62, 37, 24.9], hands: [2, 0] },
  door46a: { src: 'c-door46a', size: S, box: [5.76, 8.2, 88.28, 12.43], tone: 'dark', bw: 346, see: [6, 74], alone: true, zones: { 문: [25.6, 27.4, 48.3, 36.8] } },
  door46b: { src: 'c-door46b', size: S, box: [5.76, 8.2, 88.28, 12.43], tone: 'dark', bw: 346, see: [6, 74], alone: true },
  hours46: { src: 'c-hours46', size: S, box: [8, 10.2, 82.9, 54.2], tone: 'light', bw: 340, yc: 246, slots: [[.4, 11.7], [15.4, 11.4], [30.3, 11.3], [44.9, 11.2], [59.3, 11.3], [73.8, 11.3], [88.3, 11.2]] },
  train47: { src: 'c-train47', size: S, box: [7.91, 12.43, 84.08, 13.48], tone: 'dark', bw: 330, see: [10, 74], alone: true, zones: { 왼쪽: [0, 29.6, 13.6, 43.8], 오른쪽: [86, 29.6, 14, 43.8] } },
  platform47: { src: 'c-platform47', size: S, box: [8.98, 13.15, 81.74, 11.52], tone: 'dark', bw: 328, see: [10, 70], alone: true },
  plates47: { src: 'c-plates47', size: S, box: [9, 12.9, 82, 46.6], tone: 'light', bw: 340, yc: 240, slots: [[.4, 22.8], [38.1, 23], [76, 23.5]] },
  street48: { src: 'c-street48', size: S, box: [8.5, 21.74, 82.71, 11.72], tone: 'dark', bw: 328, see: [9, 68], alone: true },
  counter48: { src: 'c-counter48', size: S, box: [7.71, 14, 84.28, 19.27], tone: 'dark', bw: 328, see: [12, 78], alone: true },
  menu48: { src: 'c-menu48', size: S, box: [7.7, 10.4, 85, 49], tone: 'light', bw: 340, yc: 240, slots: [[.6, 17.8], [28.6, 17.5], [56, 17], [82.4, 17.3]] },
  table48: { src: 'c-table48', size: S, box: [6, 9.9, 87.8, 16.5], tone: 'dark', bw: 346, see: [8, 78], alone: true },
  // 일곱째 거리의 이레째: 닫힌 열차, 여는 때 안내판, 갈림길 둘, 유실물센터의 창구와 열린 가방
  //   zones: 듣고 갈 쪽(왼쪽, 앞, 오른쪽, 위, 아래), 계산대에 놓인 가방
  sign49: { src: 'c-sign49', size: S, box: [12.11, 22.92, 75.78, 12.5], tone: 'dark', off: '#A2534C' },
  platform49: { src: 'c-platform49', size: S, box: [8.98, 13.22, 81.74, 11.59], tone: 'dark', bw: 328, see: [9, 73], alone: true },
  hours49: { src: 'c-hours49', size: S, box: [9.28, 16.99, 81.25, 37.43], tone: 'light', bw: 340, yc: 240 },
  hall49: { src: 'c-hall49', size: S, box: [7.81, 13.35, 84.47, 14.19], tone: 'dark', bw: 328, see: [9, 70], alone: true, zones: { 왼쪽: [3, 36, 25.5, 30], 앞: [37, 36, 26, 31], 오른쪽: [71.5, 36, 26, 30] } },
  stairs49: { src: 'c-stairs49', size: S, box: [8.98, 11.78, 81.93, 13.35], tone: 'dark', bw: 328, see: [8, 71], alone: true, zones: { 위: [1, 29, 37, 38], 아래: [61.5, 34.5, 36.5, 33] } },
  desk49: { src: 'c-desk49', size: S, box: [6.54, 14.52, 86.82, 18.82], tone: 'dark', bw: 328, see: [11, 82], alone: true, zones: { 가방: [34, 52, 32, 26] } },
  bag49: { src: 'c-bag49', size: S, box: [7.32, 12.7, 85.55, 14.52], tone: 'dark', bw: 328, see: [9, 75], alone: true },
  // 여덟째 거리: 유주의 접힌 목록, 두 과일 가게, 채소 바구니, 김 서린 만두 유리, 생선 얼음 판, 양말 쟁반, 호떡 철판, 시장 안 길, 내 방의 저녁
  //   strip: 목록 종이(칸마다 잘라 보인다. r: 높이÷너비, folds: 접힌 선), stalls: 두 가게의 가운데(왼쪽, 오른쪽), shelf: 진열대 바닥, floor: 수레 바닥
  //   hold: 가를 물건이 나오는 자리, glass: 김이 끼는 유리, seats: 양말마다의 [가운데, 바닥, 기울기], hob: 호떡이 놓이는 철판 바닥
  street8: { src: 'c-street8', size: S, box: [2, 0, 98, 100], tone: 'dark' },
  sign50: { src: 'c-sign50', size: S, box: [10.06, 22.53, 79.59, 13.41], tone: 'dark', off: '#883F50' },
  sign51: { src: 'c-sign51', size: S, box: [14.26, 22.79, 71.48, 13.28], tone: 'dark', off: '#55724B' },
  sign52: { src: 'c-sign52', size: S, box: [15.82, 23.31, 67.87, 11.98], tone: 'dark', off: '#6C524C' },
  sign53: { src: 'c-sign53', size: S, box: [14.84, 18.55, 70.61, 14], tone: 'dark', off: '#3D6B78' },
  sign54: { src: 'c-sign54', size: S, box: [11.91, 20.57, 75.68, 13.09], tone: 'dark', off: '#7B4363' },
  sign55: { src: 'c-sign55', size: S, box: [15.53, 19.47, 68.75, 11.78], tone: 'dark', off: '#B7583E' },
  sign56: { src: 'c-sign56', size: S, box: [13.77, 20.77, 71.97, 14.58], tone: 'dark', off: '#3E5F5E', bw: 300, see: [8, 78], alone: true },
  memo: { src: 'c-memo', size: S, box: [8, 9, 50, 61], tone: 'light', bw: 195, yc: 250, see: [6, 74], alone: true, strip: { src: 'c-memostrip', r: 1.843, folds: [0, 15.7, 30.6, 44.2, 57.9, 71.9, 85.6, 100] } },
  cart50: { src: 'c-cart50', size: S, box: [10.94, 9.96, 78.12, 11.52], tone: 'dark', bw: 305, see: [7, 73], alone: true, stalls: [23.2, 76.9], shelf: 46, floor: 69, cards: [[13.38, 48.31, 18.95, 5.4], [67.19, 48.31, 18.85, 5.4]], zones: { 왼쪽: [1, 24, 44, 33], 오른쪽: [55, 24, 44, 33] } },
  fruit50: { src: 'c-fruit50', size: S, box: [8.59, 9.7, 82.62, 15.43], tone: 'dark', bw: 328, see: [7, 78], alone: true },
  bito51a: { src: 'c-bito51a', size: S, box: [8.79, 12.96, 82.23, 11.85], tone: 'dark', bw: 328, see: [9, 74], alone: true },
  bito51b: { src: 'c-bito51b', size: S, box: [8.79, 12.96, 82.23, 11.78], tone: 'dark', bw: 328, see: [9, 74], alone: true },
  stall51: { src: 'c-stall51', size: S, box: [7.81, 13.48, 84.57, 14.52], tone: 'dark', bw: 328, see: [9, 78], alone: true, base: 71.5, zones: { 고추: [.8, 34.5, 19.7, 18], 오이: [20.8, 34.5, 19.5, 18], 당근: [40.6, 34.5, 19.4, 18], 감자: [60.3, 34.5, 19.2, 18], 양파: [79.8, 34.5, 19.4, 18] } },
  glass52: { src: 'c-glass52', size: S, box: [11.23, 19.66, 77.44, 12.89], tone: 'dark', bw: 312, see: [8, 74], alone: true, glass: [4.2, 12.6, 92, 48.2], cards: [[8.3, 53.12, 23.14, 4.82], [39.16, 53.12, 22.95, 4.82], [69.63, 53.12, 21.88, 4.75]], zones: { 고기만두: [4, 36, 31, 23.5], 김치만두: [35.5, 36, 31, 23.5], 채소만두: [67, 36, 29.5, 23.5] } },
  steam52: { src: 'c-steam52', size: S, box: [10.06, 11.13, 79.49, 13.67], tone: 'dark', bw: 328, see: [8, 74], alone: true },
  fish53: { src: 'c-fish53', size: S, box: [6.84, 10.94, 86.23, 14.97], tone: 'dark', bw: 328, see: [7, 78], alone: true },
  sock54: { src: 'c-sock54', size: S, box: [7.32, 11.39, 85.35, 13.67], tone: 'dark', bw: 328, see: [8, 74], alone: true, base: 57 },
  moru54: { src: 'c-moru54', size: S, box: [8.69, 11.91, 82.52, 12.57], tone: 'dark', bw: 328, see: [8, 76], alone: true },
  flyer55: { src: 'c-flyer55', size: S, box: [10, 10, 80, 46], tone: 'light', bw: 340, yc: 240 },
  pan55: { src: 'c-pan55', size: S, box: [9.18, 9.83, 81.45, 17.77], tone: 'dark', bw: 328, see: [7, 74], alone: true, hob: 56, tall: 1, zones: { 호떡: [28, 39, 44, 24] } },
  late55: { src: 'c-late55', size: S, box: [7.71, 16.34, 84.18, 11.46], tone: 'dark', bw: 328, see: [12, 76], alone: true },
  shop56: { src: 'c-shop56', size: S, box: [10.35, 14.91, 79.1, 13.67], tone: 'dark', bw: 312, see: [9, 78], alone: true },
  lane56: { src: 'c-lane56', size: S, box: [2, 0, 96, 60], tone: 'dark', bw: 307, yc: 200, see: [8, 68], alone: true, cards: [[3.12, 14.26, 27.25, 9.7], [28.42, 27.02, 18.85, 5.66], [52.64, 27.02, 18.85, 5.66], [69.24, 14.26, 27.64, 9.7]], zones: { 양말: [.5, 13, 27.3, 51], 생선: [28, 26, 21, 30], 채소: [51.5, 26, 20, 30], 호떡: [72, 13, 27.5, 50] } },
  room56: { src: 'c-room56', size: S, box: [6.64, 9.96, 86.62, 16.73], tone: 'dark', bw: 328, see: [8, 80], alone: true },
};
// 거리마다의 간판(그림의 %): 왼쪽, 위, 너비, 높이. 하루에 하나씩이라 일곱이다
export const STREET_SIGNS = {
  2: [[54.3, 69.73, 40.62, 5.53], [6.25, 66.6, 33.59, 5.14], [58.59, 47.72, 30.57, 5.08], [7.71, 42.38, 32.52, 5.14], [61.52, 25.39, 32.13, 4.75], [13.38, 17.77, 29.2, 4.69], [62.3, 5.99, 31.15, 3.71]],
  3: [[62.79, 75.33, 30.76, 4.75], [8.2, 74.48, 24.71, 3.97], [59.08, 44.01, 30.37, 3.97], [7.23, 46.81, 23.93, 3.97], [58.69, 24.67, 33.79, 3.71], [14.65, 19.34, 25.29, 3.84], [59.86, 8.92, 24.61, 3.65]],
  4: [[54.79, 70.25, 40.43, 5.53], [6.35, 67.32, 33.79, 4.88], [58.59, 47.66, 33.5, 4.95], [7.91, 42.77, 32.03, 4.82], [60.74, 25.13, 33.01, 4.75], [12.4, 17.25, 30.27, 4.69], [61.91, 4.49, 31.64, 3.84]],
  5: [[51.76, 71.81, 42.48, 5.73], [7.23, 69.08, 31.74, 5.21], [56.54, 50.39, 34.18, 4.56], [7.52, 45.18, 33.11, 4.62], [60.84, 29.75, 33.11, 4.36], [11.43, 21.42, 31.84, 4.49], [62.21, 8.33, 29.0, 3.65]],
  6: [[54.9, 68.1, 37.8, 4.8], [6.1, 67.1, 34.1, 4.8], [58.6, 47.6, 31.5, 4.7], [7, 42.8, 33.1, 4.6], [61.3, 25.5, 32.8, 4.4], [12.1, 18.2, 31, 4.4], [62.3, 6.2, 31.4, 3.4]],
  7: [[56.84, 77.21, 33.11, 4.17], [9.28, 71.03, 31.54, 3.97], [57.32, 58.46, 30.76, 3.71], [10.64, 43.62, 29.88, 4.17], [59.28, 30.21, 31.15, 3.71], [16.31, 22.85, 25.68, 3.78], [63.48, 13.22, 22.56, 3.12]],
  8: [[54.39, 75.26, 38.38, 4.75], [5.57, 70.9, 34.38, 4.69], [56.93, 53.06, 36.33, 4.69], [6.35, 47.66, 32.23, 4.62], [59.47, 31.64, 34.38, 4.62], [10.84, 21.94, 31.35, 4.49], [60.16, 12.11, 32.91, 4.23]],
};

/* ── 물건 ── */
// 길에 함께 선 몽글의 몸짓(street-steps.mjs의 mate) → 물건 그림 이름
export const POSE = { look: 'mgside', hop: 'mghop', puzzled: 'mgtilt', front: 'mgfront', back: 'mgback', sleep: 'mgsleep' };
// h: 그림 높이의 몇 %로 서는지, r: 너비 ÷ 높이, name: 화면을 귀로 읽는 사람에게 들려줄 이름
export const OB = {
  hotame: { h: 17.5, r: .949, name: ['халуун американо', 'hot americano'] },
  hotlatte: { h: 17.5, r: .944, name: ['халуун латте', 'hot latte'] },
  iceame: { h: 21, r: .643, name: ['мөстэй американо', 'iced americano'] },
  icelatte: { h: 21, r: .642, name: ['мөстэй латте', 'iced latte'] },
  straw: { h: 24, r: .6, name: ['гүзээлзгэнийн жүүс', 'strawberry juice'] },
  mango: { h: 22.5, r: .682, name: ['мангоны жүүс', 'mango juice'] },
  kiwi: { h: 22, r: .644, name: ['кивиний жүүс', 'kiwi juice'] },
  water: { h: 24, r: .422, name: ['ус', 'water'] },
  cola: { h: 23, r: .686, name: ['кола', 'cola'] },
  bread: { h: 13, r: 1.565, name: ['талх', 'bread'] },
  cream: { h: 14.5, r: 1.128, name: ['кремтэй талх', 'cream bread'] },
  burger: { h: 19, r: .944, name: ['бургер', 'burger'] },
  sandwich: { h: 16.5, r: 1.222, name: ['сэндвич', 'sandwich'] },
  cake: { h: 20, r: .907, name: ['гүзээлзгэнэтэй бялуу', 'strawberry cake'] },
  choco: { h: 18.5, r: 1.03, name: ['шоколадтай бялуу', 'chocolate cake'] },
  cheese: { h: 16.5, r: 1.219, name: ['бяслагтай бялуу', 'cheesecake'] },
  tube: { h: 21, r: .431, name: ['соруул', 'straw'] },
  napkin: { h: 10, r: 1.734, name: ['салфетка', 'napkin'] },
  card: { h: 10.5, r: 1.594, name: ['карт', 'card'] },
  bag: { h: 24, r: .77, name: ['уут', 'bag'] },
  breadcup: { h: 23, r: .573, name: ['аяганд хийсэн талх', 'bread in a cup'] },
  cakecup: { h: 23, r: .557, name: ['аяганд хийсэн бялуу', 'cake in a cup'] },
  tray: { h: 8, r: 2.449, name: ['тавиур', 'tray'] },
  slip: { h: 17, r: .733, name: ['баримт', 'receipt'] },
  // 셋째 거리: 하는 일과 취미를 보여 주는 물건
  student: { h: 18, r: .941, name: ['оюутан', 'student'] },
  teacher: { h: 14, r: 1.256, name: ['багш', 'teacher'] },
  worker: { h: 13.5, r: 1.321, name: ['компанийн ажилтан', 'office worker'] },
  doctor: { h: 16, r: 1.062, name: ['эмч', 'doctor'] },
  guitar: { h: 24, r: .493, name: ['гитар', 'guitar'] },
  suitcase: { h: 21, r: .819, name: ['чемодан', 'suitcase'] },
  // 넷째 거리: 가게에서 사는 것
  umbrella: { h: 26, r: .273, name: ['шүхэр', 'umbrella'] },
  milk: { h: 17, r: .715, name: ['сүү', 'milk'] }, milk0: { h: 10, r: 1.648, name: ['сүүний хоосон хайрцаг', 'empty milk carton'] },
  snack: { h: 18, r: .855, name: ['жигнэмэг', 'snacks'] },
  cupnoodle: { h: 14, r: .661, name: ['аягатай гоймон', 'cup noodles'] },
  trigim: { h: 11, r: 1.051, name: ['гурвалжин кимбап', 'triangle gimbap'] },
  eggs: { h: 12, r: 1.013, name: ['өндөг', 'eggs'] },
  meat: { h: 9, r: 1.382, name: ['мах', 'meat'] },
  kimchi: { h: 15, r: .786, name: ['кимчи', 'kimchi'] },
  ramen: { h: 13, r: 1.051, name: ['рамён', 'ramyeon'] },
  pouch: { h: 21, r: .954, name: ['уут', 'shopping bag'] },
  apple: { h: 11, r: .886, name: ['алим', 'apple'] },
  pear: { h: 12, r: .97, name: ['лийр', 'pear'] },
  grapes: { h: 14, r: .779, name: ['усан үзэм', 'grapes'] },
  melon: { h: 17, r: 1.078, name: ['тарвас', 'watermelon'] },
  tangerine: { h: 9, r: 1.052, name: ['мандарин', 'tangerine'] },
  banana: { h: 12, r: 1.137, name: ['банан', 'banana'] },
  notebook: { h: 17, r: .802, name: ['дэвтэр', 'notebook'] },
  pen: { h: 17, r: .4, name: ['үзэг', 'pen'] },
  eraser: { h: 7, r: 1.807, name: ['баллуур', 'eraser'] },
  scissors: { h: 16, r: .549, name: ['хайч', 'scissors'] },
  pencil: { h: 18, r: .325, name: ['харандаа', 'pencil'] },
  toothpaste: { h: 17, r: .465, name: ['шүдний оо', 'toothpaste'] },
  toothbrush: { h: 19, r: .207, name: ['шүдний сойз', 'toothbrush'] },
  towel: { h: 9, r: 1.466, name: ['алчуур', 'towel'] },
  shampoo: { h: 20, r: .492, name: ['шампунь', 'shampoo'] },
  soap: { h: 6.5, r: 1.698, name: ['саван', 'soap'] },
  textbook: { h: 19, r: .822, name: ['солонгос хэлний ном', 'Korean book'] },
  comic: { h: 19, r: .74, name: ['комик ном', 'comic book'] },
  dictionary: { h: 17, r: .872, name: ['толь бичиг', 'dictionary'] },
  // 다섯째 거리: 먹고 마시는 것. 이름 끝의 0은 다 먹은 그릇이다(talk의 eat)
  tteok: { h: 12.5, r: 1.088, name: ['токпокки', 'tteokbokki'] }, tteok0: { h: 8, r: 1.703, name: ['хоосон таваг', 'empty plate'] },
  eomuk: { h: 17, r: .604, name: ['омүг', 'fish cake skewer'] },
  twigim: { h: 10.5, r: 1.355, name: ['шарсан зууш', 'fried snacks'] },
  gimbap: { h: 9.5, r: 1.489, name: ['кимбап', 'gimbap'] }, gimbap0: { h: 7.3, r: 1.946, name: ['хоосон таваг', 'empty board'] },
  tunagim: { h: 6.5, r: 2.542, name: ['тунатай кимбап', 'tuna gimbap'] },
  mandu: { h: 9, r: 1.508, name: ['бууз', 'dumplings'] },
  ramenpot: { h: 12, r: 1.315, name: ['рамён', 'ramyeon'] },
  noodle: { h: 15, r: .917, name: ['гоймон', 'noodles'] }, noodle0: { h: 11.4, r: 1.21, name: ['хоосон аяга', 'empty bowl'] },
  kimchidish: { h: 8, r: 1.353, name: ['кимчи', 'kimchi'] },
  waterjug: { h: 15, r: 1.008, name: ['ус', 'water'] },
  redchick: { h: 12, r: 1.236, name: ['соустай шарсан тахиа', 'chicken in sauce'] },
  goldchick: { h: 12, r: 1.233, name: ['соусгүй шарсан тахиа', 'plain fried chicken'] },
  halfchick: { h: 10, r: 1.932, name: ['тал нь соустай, тал нь соусгүй шарсан тахиа', 'half and half chicken'] },
  radish: { h: 8.5, r: 1.23, name: ['даршилсан цагаан манжин', 'pickled radish'] },
  bibim: { h: 12.5, r: 1.08, name: ['бибимбап', 'bibimbap'] },
  rice: { h: 13, r: .724, name: ['будаа', 'rice'] },
  soup: { h: 13, r: .807, name: ['шөл', 'soup'] },
  banchan: { h: 5, r: 3.065, name: ['хачир', 'side dishes'] }, banchan0: { h: 5.3, r: 2.876, name: ['хоосон таваг', 'empty dishes'] },
  spoon: { h: 16, r: .302, name: ['халбага', 'spoon'] },
  chopsticks: { h: 17, r: .17, name: ['савх', 'chopsticks'] },
  bingsu: { h: 23, r: 1.122, name: ['бинсү', 'bingsu'] }, bingsu0: { h: 17.6, r: 1.468, name: ['хоосон аяга', 'empty bowl'] },
  bingsuberry: { h: 23, r: 1.113, name: ['гүзээлзгэнэтэй бинсү', 'strawberry bingsu'] },
  // 고시원 거리의 물건. noyamirror는 거울 속에 비친 노야다
  key: { h: 16, r: .887, name: ['түлхүүр', 'key'] },
  chair: { h: 17.5, r: .839, name: ['сандал', 'chair'] },
  tteokbox: { h: 14.5, r: .969, name: ['будааны бялуу', 'rice cake'] }, tteokhalf: { h: 10.5, r: 1.62, name: ['будааны бялуу', 'rice cakes'] },
  catcup: { h: 14.5, r: 1.076, name: ['муур хэлбэртэй аяга', 'cat cup'] },
  steppe: { h: 12.5, r: 1.41, name: ['тал нутгийн зураг', 'picture of the steppe'] },
  noyamirror: { h: 19.9, r: .975, name: ['толинд туссан Ноя', 'Noya in the mirror'] },
  // 지하철역 거리의 물건. train과 train1은 노선도 위를 달리는 열차다(초록 2호선, 남색 1호선)
  mapfold: { h: 13, r: 1.595, name: ['метроны шугамын зураг', 'subway map'] },
  transit: { h: 10.5, r: 1.571, name: ['тээврийн карт', 'transit card'] },
  train: { h: 10, r: 2.097, name: ['2-р шугамын метро', 'Line 2 train'] }, train1: { h: 10, r: 2.065, name: ['1-р шугамын метро', 'Line 1 train'] },
  khuushuur1: { h: 8.5, r: 1.664, name: ['хуушуур', 'khuushuur'] },
  buuz1: { h: 9, r: 1.167, name: ['бууз', 'buuz'] },
  suutei: { h: 14, r: .849, name: ['сүүтэй цай', 'suutei tsai'] },
  // 유실물센터와 시장
  tote: { h: 20, r: .774, name: ['таны цүнх', 'your bag'] },
  cart: { h: 14, r: .650, name: ['түрдэг тэрэг', 'shopping cart'] },
  pepperred: { h: 9.2, r: .984, name: ['улаан чинжүү', 'red pepper'] }, peppergreen: { h: 9.2, r: .968, name: ['ногоон чинжүү', 'green pepper'] },
  cucumber: { h: 9, r: 1.045, name: ['өргөст хэмх', 'cucumber'] }, carrot: { h: 9.6, r: .866, name: ['лууван', 'carrot'] },
  potato: { h: 6.8, r: 1.268, name: ['төмс', 'potato'] }, onion: { h: 8, r: .915, name: ['сонгино', 'onion'] },
  mackerel: { h: 7.4, r: 2.691, name: ['макрель загас', 'mackerel'] },
  sockyellow: { h: 13, r: 1.020, name: ['шар оймс', 'yellow sock'] }, sockred: { h: 13, r: 1.029, name: ['улаан оймс', 'red sock'] }, sockblue: { h: 13, r: 1.026, name: ['цэнхэр оймс', 'blue sock'] }, sockblack: { h: 13, r: 1.038, name: ['хар оймс', 'black sock'] },
  dough: { h: 8.4, r: 1.009, name: ['зуурсан гурил', 'dough'] }, hotteokraw: { h: 8, r: 1.679, name: ['болоогүй хотток', 'uncooked hotteok'] }, hotteok: { h: 8, r: 1.634, name: ['хотток', 'hotteok'] },
  press: { h: 14, r: 1.025, name: ['хотток дарагч', 'press'] },
  eomukdish: { h: 10.4, r: 1.170, name: ['омүг, загасан зууш', 'fish cake'] },
};

/* ── 말과 뜻 ── */
// 첫 주의 낱말 뜻은 week-days.mjs에 있다. 새 낱말과 말의 뜻은 거리마다의 자료에 있고, 주문과 값의 뜻은 아래에서 조각으로 짓는다
export const MEAN = { ...CAFE_MEAN, ...MEETUP_MEAN, ...MARKET_MEAN, ...MEAL_MEAN, ...HOME_MEAN, ...RAIL_MEAN, ...STALL_MEAN };
export const STREET_SAID = { ...CAFE_SAID, ...MARKET_SAID, ...MEAL_SAID, ...HOME_SAID, ...RAIL_SAID, ...STALL_SAID };
// 뜻이 겹쳐 서로의 보기가 될 수 없는 말(「그리고」와 「하고」를 한 자리에 놓으면 답이 둘이다)
export const KIN = [['그리고', '하고', '이랑', '랑', '또', '더', '더 주세요', '반찬 더 주세요'], ['싸요', '싸요!'], ['없어요', '아니요, 없어요'], ['괜찮아요', '아니요, 괜찮아요'], ['저기', '저기 있어요'],
  ['맛있어요', '네, 맛있어요!'], ['매워요', '네, 매워요!', '뜨거워요'], ['달아요', '네, 달아요!'], ['배불러요', '아니요, 배불러요'], ['포장', '포장이에요'], ['매장', '여기서 드세요?'], ['한 명', '한 명이에요', '하나만 주세요'], ['김밥만', '김밥만 주세요'], ['같이', '같이 먹어요'], ['아침', '아침을 먹어요'], ['저녁', '저녁은 치킨이에요'], ['반반', '반반 하나 주세요'],
  // 지하철역 거리: 낱말과 그 낱말이 든 말, 뜻이 같은 만두와 보즈(бууз), 뜻풀이가 겹치는 역과 역 이름
  ['가요', '강남에 가요', '서울역에 가요', '몽골 거리에 가요'], ['타요', '지하철을 타요'], ['지하철', '지하철을 타요'], ['갈아타요', '시청에서 갈아타요'], ['만나요', '시청역에서 만나요', '두 시에 만나요'], ['내려요', '시청역에서 내려요'], ['쉬어요', '월요일에 쉬어요'], ['월요일', '월요일에 쉬어요'], ['자요', '모루가 자요'], ['오른쪽', '오른쪽에 있어요'], ['시청', '시청역에서 만나요', '시청역에서 내려요', '시청에서 갈아타요'], ['거리', '몽골 거리에 가요', '몽골 거리에서 먹어요'], ['같이', '친구하고 같이 먹어요'], ['같이 먹어요', '친구하고 같이 먹어요'], ['반', '반반', '두 시 반이에요'], ['만두', '보즈'], ['이번', '이거'], ['시', '몇 시예요?'],
  // 시장 거리: 낱말과 그 낱말이 든 말, 정도를 말하는 말
  ['안 매워요', '아니요, 안 매워요'], ['안 비싸요', '아니요, 안 비싸요'], ['조금 매워요', '조금', '매워요', '네, 매워요!'], ['너무', '아주', '많이', '많아요', '너무 많아요'], ['사과랑 배 주세요', '사과랑 배랑 귤이 있어요'],
  ['먹고 싶어요', '만두를 먹고 싶어요', '고기만두를 먹고 싶어요', '무슨 만두를 먹고 싶어요?', '고등어를 먹고 싶어요?', '무슨'], ['색', '무슨 색이에요?'], ['생선', '고등어', '고등어 두 마리 주세요'],
  ['노란색', '노란색이에요', '노란색 양말 일곱 개 주세요'], ['양말', '양말을 신어요', '양말이 너무 작아요', '노란색 양말 일곱 개 주세요'], ['신어요', '양말을 신어요'], ['발', '저도 발이 커요'], ['커요', '저도 발이 커요'], ['작아요', '양말이 너무 작아요'], ['끝나요', '여섯 시에 끝나요'], ['천천히', '천천히 먹어요']];
// 시킬 수 있는 것: [몽골어, 영어(하나), 영어(여럿), 영어 관사, 달라고만 하는 것인지, 두루 부르는 영어 이름(없으면 관사와 하나)]
export const THING = {
  커피: ['кофе', 'coffee', 'coffees', ''], 아메리카노: ['американо', 'americano', 'americanos', 'an'], 라테: ['латте', 'latte', 'lattes', 'a'], 아아: ['мөстэй американо', 'iced americano', 'iced americanos', 'an'],
  물: ['ус', 'water', 'waters', ''], 콜라: ['кола', 'cola', 'colas', ''], 주스: ['жүүс', 'juice', 'juices', ''],
  '딸기 주스': ['гүзээлзгэнийн жүүс', 'strawberry juice', 'strawberry juices', ''], '망고 주스': ['мангоны жүүс', 'mango juice', 'mango juices', ''], '키위 주스': ['кивиний жүүс', 'kiwi juice', 'kiwi juices', ''],
  빵: ['талх', 'bread', 'pieces of bread', ''], 크림빵: ['кремтэй талх', 'cream bun', 'cream buns', 'a'], 김밥: ['кимбап', 'gimbap', 'gimbaps', ''], 버거: ['бургер', 'burger', 'burgers', 'a'], 샌드위치: ['сэндвич', 'sandwich', 'sandwiches', 'a'],
  케이크: ['бялуу', 'cake', 'cakes', ''], '딸기 케이크': ['гүзээлзгэнэтэй бялуу', 'strawberry cake', 'strawberry cakes', ''], '초코 케이크': ['шоколадтай бялуу', 'chocolate cake', 'chocolate cakes', ''], '치즈 케이크': ['бяслагтай бялуу', 'cheesecake', 'cheesecakes', ''],
  빨대: ['соруул', 'straw', 'straws', 'a', 1], 휴지: ['салфетка', 'napkin', 'napkins', 'a', 1], 영수증: ['баримт', 'receipt', 'receipts', 'a', 1],
  // 편의점 골목에서 사는 것. 이름이 같은 첫 주 낱말(우산, 라면, 김치, 비누, 샴푸, 바나나)은 뜻도 첫 주와 같게 적는다
  우산: ['шүхэр', 'umbrella', 'umbrellas', 'an'], 우유: ['сүү', 'milk', 'cartons of milk', ''], 과자: ['жигнэмэг', 'snacks', 'bags of snacks', ''], 컵라면: ['аягатай гоймон', 'cup noodles', 'cup noodles', ''], 삼각김밥: ['гурвалжин кимбап', 'triangle gimbap', 'triangle gimbaps', 'a'], 라면: ['рамён', 'ramyeon', 'packs of ramyeon', ''],
  계란: ['өндөг', 'eggs', 'eggs', ''], 고기: ['мах', 'meat', 'packs of meat', ''], 채소: ['хүнсний ногоо', 'vegetables', 'vegetables', ''], 김치: ['кимчи', 'kimchi', 'packs of kimchi', ''], 봉투: ['уут', 'bag', 'bags', 'a', 1],
  사과: ['алим', 'apple', 'apples', 'an'], 배: ['лийр', 'pear', 'pears', 'a'], 포도: ['усан үзэм', 'grapes', 'bunches of grapes', ''], 수박: ['тарвас', 'watermelon', 'watermelons', 'a'], 귤: ['мандарин', 'tangerine', 'tangerines', 'a'], 바나나: ['банан', 'banana', 'bananas', 'a'],
  공책: ['дэвтэр', 'notebook', 'notebooks', 'a'], 볼펜: ['үзэг', 'pen', 'pens', 'a'], 지우개: ['баллуур', 'eraser', 'erasers', 'an'], 가위: ['хайч', 'scissors', 'pairs of scissors', ''],
  치약: ['шүдний оо', 'toothpaste', 'tubes of toothpaste', ''], 칫솔: ['шүдний сойз', 'toothbrush', 'toothbrushes', 'a'], 수건: ['алчуур', 'towel', 'towels', 'a'], 비누: ['саван', 'soap', 'bars of soap', ''], 샴푸: ['шампунь', 'shampoo', 'bottles of shampoo', ''],
  '한국어 책': ['солонгос хэлний ном', 'Korean book', 'Korean books', 'a'], 만화책: ['комик ном', 'comic book', 'comic books', 'a'], 사전: ['толь бичиг', 'dictionary', 'dictionaries', 'a'],
  // 분식집 거리에서 시키는 것
  떡볶이: ['токпокки', 'tteokbokki', 'plates of tteokbokki', ''], 어묵: ['омүг', 'fish cake', 'fish cake skewers', ''], 튀김: ['шарсан зууш', 'fried snacks', 'plates of fried snacks', ''], 만두: ['бууз', 'dumplings', 'plates of dumplings', ''], 참치김밥: ['тунатай кимбап', 'tuna gimbap', 'tuna gimbaps', ''],
  국수: ['гоймон', 'noodles', 'bowls of noodles', ''], 치킨: ['шарсан тахиа', 'fried chicken', 'boxes of fried chicken', ''], 양념: ['соустай шарсан тахиа', 'chicken in sauce', 'boxes of chicken in sauce', ''], 후라이드: ['соусгүй шарсан тахиа', 'plain fried chicken', 'boxes of plain fried chicken', ''],
  비빔밥: ['бибимбап', 'bibimbap', 'bowls of bibimbap', ''], 밥: ['будаа', 'rice', 'bowls of rice', ''], 국: ['шөл', 'soup', 'bowls of soup', ''], 반찬: ['хачир', 'side dishes', 'side dishes', ''], 숟가락: ['халбага', 'spoon', 'spoons', 'a', 1], 젓가락: ['савх', 'pair of chopsticks', 'pairs of chopsticks', 'a', 1],
  빙수: ['бинсү', 'bingsu', 'bingsu', ''], '딸기 빙수': ['гүзээлзгэнэтэй бинсү', 'strawberry bingsu', 'strawberry bingsu', ''],
  // 고시원 거리에서 시키는 것(뜻은 첫 주의 떡과 같다)
  떡: ['будааны бялуу', 'rice cake', 'rice cakes', 'a'],
  // 몽골 거리에서 시키는 것
  호쇼르: ['хуушуур', 'khuushuur', 'khuushuur', ''], 보즈: ['бууз', 'buuz', 'buuz', ''], 초이왕: ['цуйван', 'tsuivan', 'plates of tsuivan', ''], 수태차: ['сүүтэй цай', 'suutei tsai', 'cups of suutei tsai', ''],
};
// 그릇째 시키는 것은 몽골어로 ширхэг 없이 센다(хоёр гоймон). 「라면 두 개」는 편의점의 봉지 라면이라 여기 넣지 않는다(хоёр ширхэг рамён)
const BOWL = new Set(['떡볶이', '튀김', '만두', '국수', '치킨', '양념', '후라이드', '비빔밥', '밥', '국', '빙수', '김밥', '참치김밥']);
// 몽골어에서 따로 세는 것: 만두 하나는 한 접시(нэг порц бууз)이고 젓가락 두 개는 두 벌(хоёр хос савх)이다
const PORTION = { 만두: 'порц', 젓가락: 'хос' };
// 영어에서 하나로 세지 않는 것(Where is the soap?). 나머지는 여럿으로 묻는다(Where are the notebooks?)
const MASS = new Set(['우유', '고기', '김치', '치약', '비누', '샴푸', '라면', '물', '빵', '커피', '콜라', '주스', '떡볶이', '어묵', '치킨', '비빔밥', '밥', '국', '빙수']);
const DRINK = new Set(['커피', '아메리카노', '라테', '아아', '물', '콜라', '주스', '딸기 주스', '망고 주스', '키위 주스', '수태차']);
const COUNT_OF = { 한: 1, 두: 2, 세: 3, 네: 4, 하나: 1, 둘: 2, 셋: 3, 넷: 4 };
const N_MN = ['', 'нэг', 'хоёр', 'гурван', 'дөрвөн'], N_EN = ['', 'one', 'two', 'three', 'four'], N_THIS = ['', 'нэгийг', 'хоёрыг', 'гурвыг', 'дөрвийг'];
// 「아아 두 잔 그리고 케이크 하나 주세요」 → 두 말로 된 뜻. 주문이 아니면 null
// 몽골어는 「잔」이면 수사 뒤에 аяга, 「개」이면 ширхэг를 넣는다(수사 바로 뒤 -тай 꼴이 「얼음 한 개 든」으로 읽히지 않게). 「이거 두 개」는 Үүнээс хоёрыг
// 앞말에 붙은 「하고」는 떼어 「그리고」처럼 읽는다(「배 두 개하고 사과 하나 주세요」)
export function orderMean(text) {
  if (/만 주세요[.!]?$/.test(text)) { const m = orderMean(text.replace(/만 주세요/, ' 주세요')); return m && [`Зөвхөн ${m[0][0].toLowerCase()}${m[0].slice(1)}`, `Just ${m[1][0].toLowerCase()}${m[1].slice(1)}`]; }
  const ws = text.replace(/[.,!?]/g, '').replace(/(\S)하고(?= )/g, '$1 하고').split(' ').filter(Boolean);
  if (ws.length < 2 || ws.pop() !== '주세요') return null;
  const groups = []; let temp = null, g = null;
  for (let i = 0; i < ws.length; i += 1) {
    const w = ws[i], two = `${w} ${ws[i + 1] ?? ''}`;
    if (w === '그리고' || w === '하고') { g = null; continue; }
    if (w === '아이스' || w === '따뜻한') { temp = w; g = null; continue; }
    if (THING[two]) { g = { key: two, temp, n: 0 }; temp = null; groups.push(g); i += 1; continue; }
    if (THING[w] || w === '이거') { g = { key: w, temp, n: 0 }; temp = null; groups.push(g); continue; }
    if (COUNT_OF[w] && g && !g.n) { g.n = COUNT_OF[w]; if (['잔', '개'].includes(ws[i + 1])) { g.cup = ws[i + 1] === '잔' ? true : BOWL.has(g.key) ? null : false; i += 1; } continue; }
    return null;
  }
  if (!groups.length || temp) return null;
  const mn = groups.map(({ key, temp: h, n, cup }) => (key === '이거' ? (n ? `үүнээс ${N_THIS[n]}` : 'үүнийг') : [N_MN[n], n && PORTION[key] ? PORTION[key] : cup === true ? 'аяга' : cup === false ? 'ширхэг' : '', h ? (h === '아이스' ? 'мөстэй' : 'халуун') : '', THING[key][0]].filter(Boolean).join(' ')));
  const en = groups.map(({ key, temp: h, n, cup }) => {
    if (key === '이거') return n ? `${N_EN[n]} of these` : 'this one';
    const [, one, many, art] = THING[key], hot = h ? (h === '아이스' ? 'iced ' : 'hot ') : '';
    if (cup && !DRINK.has(key)) return `${N_EN[n]} cup${n > 1 ? 's' : ''} of ${one}`;
    if (!n) return `${art ? `${hot === 'iced ' ? 'an' : hot ? 'a' : art} ` : ''}${hot}${one}`;
    return `${N_EN[n]} ${hot}${n > 1 ? many : key === '빵' ? 'piece of bread' : /s$/.test(one) && / of /.test(many) ? many.replace(/(x|ch)es of | ?s of /, (_, x = '') => `${x} of `) : one}`;
  });
  const join = (xs, and, last) => (xs.length < 2 ? xs[0] : `${xs.slice(0, -1).join(', ')}${last}${and} ${xs.at(-1)}`), cap = (x) => x[0].toUpperCase() + x.slice(1);
  return [`${cap(join(mn, 'бас', ', '))} ${groups.every((x) => THING[x.key]?.[4]) ? 'өгнө үү.' : 'авъя.'}`, `${cap(join(en, 'and', ' '))}, please.`];
}
// 가게에서 오가는 말의 뜻: 「○○ 있어요?」, 「○○은 없어요」, 「○○ 어디 있어요?」, 「저도 ○○을 사요」, 「○○을 찾아요」, 「○○하고 ○○」, 「모두 ○○ 원이에요」. 아니면 null
// 밥상의 말도 여기서 짓는다: 「○○을 먹어요」, 「○○만 마셔요」, 「아침은 ○○을 먹어요」(끼니마다 먹는 것), 「○○도 드릴까요?」, 「○○은 괜찮아요」
// 둘을 이은 말은 몽골어에서 「алим, лийр хоёр」(둘)로 잇는다
const nameEn = (x) => THING[x][5] ?? `${THING[x][3] ? `${THING[x][3]} ` : ''}${THING[x][1]}`;
const stockEn = (x) => (THING[x][3] ? THING[x][2] : THING[x][1]), plural = (x) => !MASS.has(x), theEn = (x) => `the ${stockEn(x)}`;
// 물건 이름 하나나 「하고 / 과 / 와」로 이은 둘. 끝에 붙은 조사는 떼고 낸다. 과일 「사과」의 「과」처럼 이름의 끝 글자는 이름이 먼저다
function thingsIn(text, tails = []) {
  const one = (x) => (THING[x] ? x : tails.map((e) => (x.endsWith(e) ? x.slice(0, -e.length) : '')).find((y) => THING[y]) ?? null);
  if (one(text)) return [one(text)];
  for (const m of text.matchAll(/(하고|과|와) /g)) { const a = text.slice(0, m.index), b = one(text.slice(m.index + m[0].length)); if (THING[a] && b) return [a, b]; }
  return null;
}
const bothMn = (xs) => (xs.length > 1 ? `${THING[xs[0]][0]}, ${THING[xs[1]][0]} хоёр` : THING[xs[0]][0]), mealMn = (xs) => xs.map((x) => THING[x][0]).join(', '), bothEn = (xs) => xs.map(nameEn).join(' and ');
// 끝의 「도」가 조사인지 본다. 과일 「포도」의 「도」는 이름이다(「사과하고 포도 있어요?」)
const alsoIn = (text, xs) => Boolean(xs) && text.endsWith(`${xs.at(-1)}도`);
export function shopMean(text) {
  const ask = text.endsWith('?'), up = (x) => x[0].toUpperCase() + x.slice(1);
  let s = text.trim().replace(/[.!?]$/, ''), m;
  if ((m = /^모두 (.+)$/.exec(s))) { const n = numberMean(m[1]); return n && /원이에요$/.test(s) ? [`Нийт ${n[0]}`, `${n[0].replace(/ вон\.$/, '')} won in all.`] : null; }
  const pair = !/ (있어요|없어요|사요|찾아요|먹어요|마셔요|괜찮아요)$/.test(s) && !ask ? thingsIn(s) : null;
  if (pair?.length > 1) return [bothMn(pair), bothEn(pair)];
  if ((m = /^(.+) 어디 있어요$/.exec(s)) && ask) { const xs = thingsIn(m[1]); return xs && [`${up(bothMn(xs))} хаана байна вэ?`, `Where ${xs.length > 1 || plural(xs[0]) ? 'are' : 'is'} ${xs.map(theEn).join(' and ')}?`]; }
  if ((m = /^(.+) (있어요|없어요)$/.exec(s))) {
    const xs = thingsIn(m[1], ['도', '은', '는']), also = alsoIn(m[1], xs);
    if (!xs) return null;
    if (ask) return [`${up(bothMn(xs))} ${also ? 'бас ' : ''}байна уу?`, `Do you have ${xs.map(stockEn).join(' and ')}${also ? ', too' : ''}?`];
    return m[2] === '있어요' ? [`${up(bothMn(xs))} ${also ? 'бас ' : ''}байна.`, `We have ${xs.map(stockEn).join(' and ')}${also ? ', too' : ''}.`] : [`${up(bothMn(xs))} байхгүй.`, `We don’t have any ${xs.map(stockEn).join(' or ')}.`];
  }
  if ((m = /^(.+)도 (필요하세요|드릴까요)$/.exec(s)) && ask && THING[m[1]]) return [`Бас ${THING[m[1]][0]} авах уу?`, `Would you like ${nameEn(m[1])}, too?`];
  if ((m = /^(.+)(은|는) 괜찮아요$/.exec(s)) && !ask && THING[m[1]]) return [`${up(THING[m[1]][0])} хэрэггүй.`, `No ${THING[m[1]][1]}, thanks.`];
  if ((m = /^(아침|점심|저녁)은 (.+) 먹어요$/.exec(s)) && !ask) { const xs = thingsIn(m[2], ['을', '를']), at = { 아침: ['Өглөө', 'breakfast'], 점심: ['Өдөр', 'lunch'], 저녁: ['Орой', 'dinner'] }[m[1]]; return xs && [`${at[0]} ${mealMn(xs)} иддэг.`, `I have ${bothEn(xs)} for ${at[1]}.`]; }
  // 누가: 저는, 저도. 「저도」와 「○○도」는 몽골어 бас, 영어 too로 적는다
  let me = '', too = false;
  if ((m = /^저(는|도) (.+)$/.exec(s))) { me = 'Би '; too = m[1] === '도'; s = m[2]; }
  if ((m = /^(.+)만 (먹어요|마셔요)$/.exec(s)) && !ask && THING[m[1]]) return [`${me}${too ? 'ч бас ' : ''}${me ? 'зөвхөн' : 'Зөвхөн'} ${THING[m[1]][0]} ${m[2] === '먹어요' ? 'иднэ' : 'ууна'}.`, `I’ll just have ${nameEn(m[1])}${too ? ', too' : ''}.`];
  if ((m = /^(.+) (사요|찾아요|먹어요|마셔요)$/.exec(s)) && !ask) {
    const xs = thingsIn(m[1], ['을', '를', '도']), also = too || alsoIn(m[1], xs);
    if (!xs) return null;
    const meal = /먹어요|마셔요/.test(m[2]); // 먹고 마시는 것 둘은 쉼표로만 잇는다(хоёрыг를 넣으면 그 둘을 콕 집어 말하는 꼴이 된다)
    const mn = `${me}${too ? 'ч бас ' : ''}${meal ? mealMn(xs) : `${bothMn(xs)}${xs.length > 1 ? 'ыг' : ''}`}${also && !too ? ' бас' : ''}`, verb = { 사요: ['авч байна', 'buying'], 찾아요: ['хайж байна', 'looking for'], 먹어요: ['идэж байна', 'having'], 마셔요: ['ууж байна', 'drinking'] }[m[2]];
    return [`${up(mn)} ${verb[0]}.`, `I’m ${verb[1]} ${bothEn(xs)}${also ? ', too' : ''}.`];
  }
  return null;
}

// 새 엔진의 낱말, 문법, 생활 말의 이름
const WORD_ID = { 이거: 'w0290', 주세요: 'w0116', 네: 'w0302', 아니요: 'w0660', 커피: 'w0013', 주스: 'w0015', 물: 'w0011', 잔: 'w0452', 개: 'w2001', 하나: 'w0192', 둘: 'w0363', 셋: 'w0687', 원: 'w0165', 천: 'w0704', 만: 'w0718', 카드: 'w0643', 여기: 'w0208', 여기서: 'w0208',
  친구: 'w0101', 그리고: 'w0152', 이름: 'w0262', 사람: 'w0130', 한국: 'w0905', 학생: 'w0091', 빵: 'w0008', 우유: 'w0012', 메뉴: 'w0752', 콜라: 'w0768', 샌드위치: 'w0700', 햄버거: 'w0784', 버거: 'w0784', 얼마예요: 'w0322',
  저: 'w0155', 뭐예요: 'w0186', 반가워요: 'w0613', 나라: 'w0255', 어느: 'w0200', 미국: 'w0892', 선생님: 'w0092', 의사: 'w0536', 아니에요: 'w0133', 취미: 'w0681', 한국어: 'w0678', 음악: 'w0366', 여행: 'w0106', 노래: 'w0343', 테니스: 'w0065',
  살: 'w0365', 몇: 'w0232', 스물: 'w0837', 서른: 'w0850', 번호: 'w0730', 번: 'w0204', 잘: 'w0164', 모임: 'w1217', 도서관: 'w0600', 집: 'w0036',
  // 편의점 골목. 과일 배는 지도에 낱말이 없어(타는 배만 있다) 적지 않는다
  있어요: 'w0123', 없어요: 'w0128', 우산: 'w0025', 과자: 'w0732', 라면: 'w0674', 사요: 'w0100', 뭐: 'w0186', 또: 'w0147', 모두: 'w0209', 백: 'w0655', 계란: 'w0794', 고기: 'w0009', 김치: 'w0645', 봉투: 'w1995',
  과일: 'w0570', 사과: 'w0001', 포도: 'w0003', 수박: 'w0005', 바나나: 'w0002', 공책: 'w0760', 볼펜: 'w0835', 지우개: 'w0845', 저기: 'w0595', 어디: 'w0214',
  화장품: 'w1639', 치약: 'w0810', 칫솔: 'w0820', 수건: 'w0737', 비누: 'w0787', 싸요: 'w0648', 서점: 'w0762', 책: 'w0021', 만화책: 'w1677', 사전: 'w0798', 찾아요: 'w0234', 찾으세요: 'w0234', 필요하세요: 'w0265', 괜찮아요: 'w0437',
  // 분식집 거리. 떡볶이, 만두, 국수, 치킨, 얼음, 빙수, 분식, 어묵, 튀김, 셀프, 포장, 주문, 결제, 매장, 양념, 후라이드, 반찬은 지도에 낱말이 없다
  먹어요: 'w0083', 마셔요: 'w0084', 맛있어요: 'w0487', 매워요: 'w0777', 아침: 'w0066', 점심: 'w0067', 저녁: 'w0068', 김밥: 'w0812', 기다려요: 'w0105', 와요: 'w0082', 봐요: 'w0134', 휴지: 'w0781', 좋아해요: 'w0331', 야구: 'w0063', 반: 'w0442',
  식당: 'w0553', 명: 'w0168', 비빔밥: 'w0855', 밥: 'w0006', 국: 'w0007', 숟가락: 'w0807', 젓가락: 'w0740', 더: 'w0149', 달아요: 'w0749', 시원해요: 'w0610', 같이: 'w0240', 배불러요: 'w0822',
  // 고시원 거리. 고시원, 제, 떡집, 드세요는 지도에 낱말이 없다. 안은 자리를 말하는 안이다(「안 먹어요」의 안이 아니다)
  방: 'w0291', 층: 'w0459', 침대: 'w0057', 책상: 'w0587', 창문: 'w0059', 달: 'w0380', 호: 'w0575', 열쇠: 'w0728', 의자: 'w0056', 가방: 'w0023', 위: 'w0194', 아래: 'w0336', 안: 'w0148', 옆: 'w0334', 앞: 'w0162', 뒤: 'w0173',
  부엌: 'w0639', 화장실: 'w0619', 거울: 'w0635', 세탁기: 'w0824', 불: 'w0346', 냉장고: 'w0709', 컵: 'w0557', 식탁: 'w0696', 누구: 'w0188', 거: 'w0136', 떡: 'w0560', 이사: 'w1649', 선물: 'w0601', 누구세요: 'w0188', 들어오세요: 'w0269',
  부동산: 'w1514', 커요: 'w0086', 작아요: 'w0087', 조용해요: 'w0672', 깨끗해요: 'w0566', 아주: 'w0275', 좋아요: 'w0111', 파티: 'w0748',
  // 지하철역 거리. 시청, 노선도, 호선, 교통카드, 갈아타다, 타는 곳, 나가는 곳, 양고기와 몽골 음식은 지도에 낱말이 없다
  지하철: 'w0034', 역: 'w0725', 가요: 'w0081', 타요: 'w0271', 내려요: 'w0263', 만나요: 'w0102', 시: 'w0235', 지금: 'w0227', 다섯: 'w0805', 여섯: 'w0867', 일곱: 'w0869', 여덟: 'w0881', 아홉: 'w0851', 열: 'w0829',
  박물관: 'w0572', 쉬어요: 'w0479', 월요일: 'w0746', 화요일: 'w0858', 수요일: 'w0813', 목요일: 'w0844', 금요일: 'w0811', 토요일: 'w0651', 일요일: 'w0607', 이번: 'w0224', 다음: 'w0187', 왼쪽: 'w0609', 오른쪽: 'w0618', 자요: 'w0085',
  거리: 'w0527', 고향: 'w0369', 혼자: 'w0305', 음식: 'w0318',
  // 시장 거리. 고기만두, 김치만두, 채소만두, 고등어, 호떡, 호떡집, 유실물센터는 지도에 낱말이 없다
  시장: 'w0097', 오늘: 'w0069', 비싸요: 'w0608', 너무: 'w0254', 많이: 'w0182', 많아요: 'w0090', 고추: 'w1703', 오이: 'w0019', 당근: 'w0018', 감자: 'w0016', 양파: 'w0020', 조금: 'w0398',
  뜨거워요: 'w0516', 배고파요: 'w0773', 싶어요: 'w0178', 먹고: 'w0083', 무슨: 'w0251', 생선: 'w0010', 마리: 'w0514', 고양이: 'w0042', 팔아요: 'w0395', 일찍: 'w0518',
  양말: 'w0030', 신발: 'w0027', 신어요: 'w0685', 발: 'w0360', 색: 'w0549', 노란색: 'w0818', 빨간색: 'w0836', 파란색: 'w0853', 검은색: 'w0702', 설탕: 'w0647', 빨리: 'w0361', 천천히: 'w0593', 마지막: 'w0384', 끝나요: 'w0309' };
// 지도의 생활 단위는 표현 id다(greet-introduction은 레슨 기술 id라 지도에 없다). 반가워요와 잘 부탁해요에 맞는 표현은 없어 낱말 단위만 쓴다
const LIFE_ID = { 안녕하세요: 'greet-hello', 감사합니다: 'greet-thanks', '이거 얼마예요?': 'store-price', '모두 얼마예요?': 'store-price', '봉투도 주세요': 'store-bag', '화장실 어디 있어요?': 'directions-where', '부엌 옆에 있어요': 'directions-beside', '이거 강남에 가요?': 'transit-destination', '시청역에서 내려요': 'transit-alight', '어디에서 만나요?': 'plans-place', '유실물센터가 어디 있어요?': 'directions-where' };
// 앞말에 붙은 조각(은/는, 이/가, 도, 을/를, 과/와, 하고, 이랑/랑)을 떼고 낱말을 찾는다. 떼어 낸 조각이 이름, 아는 낱말, 하는 일(엔진에 낱말이 없는 회사원),
// 사는 물건(엔진에 낱말이 없는 컵라면, 귤), 친구 이름 뒤에 붙었을 때만 그 문법으로 센다. 「한 달에」의 에는 자리가 아니라 「-마다」라 세지 않는다
const PARTICLE = /^(.+?)(은|는|이랑|랑|이|가|도|을|를|하고|과|와|만|에서|에|의|부터|까지)$/;
// 「오이랑」은 오와 이랑이 아니라 오이와 랑이다. 이를 붙인 말이 아는 낱말이면 그쪽에서 자른다
const cutTail = (w) => { const m = PARTICLE.exec(w), whole = m?.[2] === '이랑' ? `${m[1]}이` : ''; return whole && (WORD_ID[whole] || THING[whole]) ? [w, whole, '랑'] : m; };
const GRAMMAR_OF = { 에: 'G206', 에서: 'G207', 부터: 'S104', 까지: 'S105', 의: 'S106', 만: 'S107', 도: 'S102', 은: 'G202', 는: 'G202', 을: 'G203', 를: 'G203', 과: 'G210', 와: 'G210', 하고: 'G210', 이랑: 'S103', 랑: 'S103' };
// 아요와 어요: 꼬리를 골라 짓는 문항(kind가 line)이거나 여러 낱말로 된 말의 끝에 올 때만 문법으로 센다. 낱말 하나의 뜻을 묻는 문항은 낱말로만 센다.
// 매워요와 배불러요, 커요는 줄기가 바뀌는 동사라 낱말로만 센다. 앞 거리에서 덩이로 배운 사요와 찾아요는 꼬리를 고르는 문항에서만 센다
const VERB = new Set(['먹어요', '마셔요', '맛있어요', '기다려요', '와요', '봐요', '좋아해요', '달아요', '시원해요', '작아요', '조용해요', '깨끗해요', '좋아요', '가요', '타요', '내려요', '갈아타요', '만나요', '쉬어요', '자요', '비싸요', '많아요', '팔아요', '신어요', '끝나요']);
export function unitsFor(text, kind = null) {
  const out = new Set(), plain = text.replace(/[?.!,]/g, '').replace('원 플러스 원', '1+1').trim(); // 「원 플러스 원」의 원은 돈이 아니라 영어 one이다
  if (LIFE_ID[text] ?? LIFE_ID[plain]) out.add(`ko.life.${LIFE_ID[text] ?? LIFE_ID[plain]}`);
  if (/(아메리카노|라테|커피|주스).*주세요$/.test(plain)) out.add(/두|세|네/.test(plain) ? 'ko.life.cafe-compose' : 'ko.life.cafe-order');
  // 이름 소개는 지도의 표현 단위 greet-name(「저는 수진이에요」)이다. 「저는」 뒤가 사람 이름이나 손님 이름 자리(○○) 하나일 때만이다
  // (「저는 몽골 사람이에요」, 「저는 회사원이에요」는 이름 소개가 아니다)
  const intro = /^저는 (\S+?)(이에요|예요)$/.exec(plain);
  if (intro && (PEOPLE[intro[1]] || intro[1] === '○○')) out.add('ko.life.greet-name');
  const ws = plain.split(' ');
  ws.forEach((w0, i) => {
    if (w0 === '안' && ws[i + 1]) { out.add('ko.grammar.G209'); return; } // 「안 매워요」의 안은 아니다, 「가방 안에」의 안은 안쪽이다
    const w = w0.replace(/(부터|까지)(이에요|예요)$/, '$1'), m = cutTail(w), // 「일요일까지예요」의 까지도 센다
       host = m?.[1], id = WORD_ID[w] ?? WORD_ID[w.replace(/(이에요|예요)$/, '')] ?? (host && WORD_ID[host]) ?? (/^스물/.test(w) ? 'w0837' : /^서른/.test(w) ? 'w0850' : null) ?? WORD_ID[/^\d+(층|호)$/.exec(w)?.[1]];
    if (id) out.add(`ko.word.${id}`);
    if (!m || WORD_ID[w] || THING[w] || !(WORD_ID[host] || PEOPLE[host] || HOME_OWNER[host] || JOB[host] || THING[host] || COUNT_OF[host] || RAIL_PLACE.has(host) || STALL_PLACE.has(host) || ['잔', '개', '마리'].includes(host))) return;
    if (m[2] === '에' && ['달', '개', '잔', '마리'].includes(host)) return; // 「세 개에 오천 원」의 에도 자리가 아니다
    out.add(`ko.grammar.${GRAMMAR_OF[m[2]] ?? (ws[i + 1] === '아니에요' ? 'S115' : 'G201')}`);
  });
  if (/(이에요|예요)$/.test(plain)) out.add('ko.grammar.G204');
  if (/고 싶어요$/.test(plain)) out.add('ko.grammar.G301');
  if (/(입니다|습니다)$/.test(plain)) out.add('ko.grammar.S111'); else if (/십시오$/.test(plain)) out.add('ko.grammar.S113'); // 안내 방송과 안내판의 말. 읽고 듣는 문항에만 나온다
  if (/(^| )(몇|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두) 시(?= |$|에|부터|까지|예요)/.test(plain)) out.add('ko.grammar.G212');
  if (ws.length > 1 ? VERB.has(ws.at(-1)) : kind === 'line' && (VERB.has(plain) || plain === '사요')) out.add('ko.grammar.G205');
  if ((plain !== '이사' && /^(모두 |한 달에 )?[일이삼사오육칠팔구십백천만 ]+(원|번)?(이에요|예요)?$/.test(plain)) || /^((제 )?\S+[은는] )?[일이삼사오육칠팔구십백천 ]+ (층|호)(이에요|예요)?$/.test(plain)) out.add('ko.grammar.G212');
  return [...out].slice(0, 8);
}

/* ── 수와 값 ── */
const DIGIT = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
// 한자말 수: 3000 → 삼천, 12 → 십이, 12000 → 만이천
export function sino(n) {
  if (n >= 10000) { const a = Math.floor(n / 10000); return `${a > 1 ? sino(a) : ''}만${n % 10000 ? sino(n % 10000) : ''}`; }
  return [[1000, '천'], [100, '백'], [10, '십'], [1, '']].map(([k, u]) => { const d = Math.floor(n / k) % 10; return d ? `${d > 1 || !u ? DIGIT[d] : ''}${u}` : ''; }).join('');
}
export const sayPrice = (n) => `${sino(n).replace(/만(?=.)/, '만 ')} 원`; // 만 단위에서 띄어 쓴다: 만 이천 원, 이만 이천 원

// 「만 이천 원이에요」 → 12000, 「이십칠 번」 → 27. 아니면 null
const SAID_NUM = new Map();
const numOf = (text) => { if (!SAID_NUM.size) { for (let n = 1; n < 1000; n += 1) SAID_NUM.set(sino(n), n); for (let n = 1000; n <= 60000; n += 100) SAID_NUM.set(sino(n), n); for (let n = 70000; n < 1000000; n += 10000) SAID_NUM.set(sino(n), n); } return SAID_NUM.get(text.replace(/ /g, '')) ?? null; };
// 번호는 「Дугаар 34」(번호 34)로 쓰고, 「번이에요」 문장은 「Дугаар нь 34.」(번호는 34다)로 쓴다.
// 「34 дугаар」는 서수 표지라 뒤에 꾸밈받을 말이 있어야 하고 모음조화(21 дүгээр)도 따라야 하며, 「Дугаар 21.」만 둔 문장은 직역투다(카본 2회차)
export function numberMean(text) {
  // 층은 「3 давхар」(차례수 꼴로 쓰지 않는다), 방 번호는 「302 тоот」, 달마다 내는 값은 「Сард 400,000 вон」
  const m = /^(한 달에 )?([일이삼사오육칠팔구십백천만 ]+) (원|번|층|호)(이에요|예요)?[.!?]?$/.exec(text), n = m ? numOf(m[2]) : null;
  if (n == null || (m[1] && m[3] !== '원')) return null;
  const w = n.toLocaleString('en-US'), end = Boolean(m[4]);
  if (m[3] === '번') return end ? [`Дугаар нь ${n}.`, `It’s number ${n}.`] : [`Дугаар ${n}`, `Number ${n}`];
  if (m[3] === '층') { const th = `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'} floor`; return end ? [`${n} давхар.`, `It’s the ${th}.`] : [`${n} давхар`, th]; }
  if (m[3] === '호') return end ? [`${n} тоот.`, `It’s room ${n}.`] : [`${n} тоот`, `Room ${n}`];
  if (m[1]) return [`Сард ${w} вон${end ? '.' : ''}`, end ? `It’s ${w} won a month.` : `${w} won a month`];
  return [`${w} вон${end ? '.' : ''}`, end ? `It’s ${w} won.` : `${w} won`];
}
/* ── 시각: 시는 한, 두, 세로 세고 정각과 반만 말한다 ── */
export const HOURS = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
export const hourSay = (h, m = 0) => `${HOURS[h]} 시${m === 30 ? ' 반' : ''}`;
// 「두 시」, 「두 시 반이에요」, 「열 시예요」. 조사가 붙은 말(「두 시에 만나요」)은 뜻표에 문장째 있다
function clockMean(text) {
  const m = /^(\S+) 시( 반)?(이에요|예요)?[.!]?$/.exec(text.trim()), h = m ? HOURS.indexOf(m[1]) : -1;
  if (h < 1) return null;
  const mn = `${h} цаг${m[2] ? ' хагас' : ''}`, en = m[2] ? `${h}:30` : `${h} o’clock`;
  return m[3] ? [`${mn} болж байна.`, `It’s ${en}.`] : [mn, en];
}
/* ── 값표: 한 거리에서는 같은 것이 늘 같은 값이다 ── */
export const PRICE = { hotame: 3000, iceame: 3000, hotlatte: 4000, icelatte: 4000, cake: 5000, choco: 5000, cheese: 5000, water: 1000, straw: 5000, mango: 5000, kiwi: 5000, bread: 2000, cream: 3000, sandwich: 4000, burger: 6000, cola: 2000,
  // 편의점 골목은 백 원 단위다
  umbrella: 7000, milk: 1200, snack: 1500, cupnoodle: 2000, trigim: 1500, ramen: 900, eggs: 6800, kimchi: 3500, pouch: 100, apple: 2500, pear: 4500, grapes: 6000, melon: 15000, tangerine: 1000,
  notebook: 1500, pen: 1200, eraser: 800, scissors: 3000, toothbrush: 2900, toothpaste: 2000, soap: 1500, towel: 5000, shampoo: 8900, textbook: 12000, comic: 5500,
  // 분식집 거리
  tteok: 4000, twigim: 4000, eomuk: 1000, gimbap: 3500, tunagim: 5000, mandu: 4500, ramenpot: 4500, noodle: 7000, redchick: 20000, goldchick: 19000, halfchick: 20000, bibim: 9000, bingsu: 12000, bingsuberry: 14000,
  // 고시원 거리
  tteokbox: 3000,
  // 몽골 거리의 식당
  khuushuur1: 3500, buuz1: 2500, suutei: 3000,
  // 시장. 과일은 가게마다 값을 부르므로 적지 않는다
  cucumber: 1000, potato: 800, mackerel: 4000, hotteok: 2000 };
// 잔에 담은 빵과 케이크(breadcup, cakecup)는 본래 물건(of)의 값이다
export const totalOf = (items) => items.reduce((s, { ob, n, of }) => s + (PRICE[ob] ?? PRICE[of] ?? 0) * n, 0);

/* ── 하루들 ── */
export const STREET_DAYS = { ...CAFE, ...MEETUP, ...MARKET, ...MEAL, ...HOME_DAYS, ...RAIL_DAYS, ...STALL_DAYS };

/* ── 자료에서 꺼내 쓰는 것 ── */
const days = () => Object.keys(STREET_DAYS).map(Number).sort((a, b) => a - b);
const meanPair = (ko) => { const bare = ko.replace(/[.!]$/, ''); return MEAN[ko] ?? MEAN[bare] ?? orderMean(ko) ?? numberMean(ko) ?? clockMean(ko) ?? (THING[bare] ? THING[bare].slice(0, 2) : null) ?? placeMean(ko) ?? shopMean(ko) ?? introMean(ko); };
// 문장이 끝난 곳에서 나눈다. 뒤돌아보기 식은 iOS 16.4보다 앞선 아이폰이 읽지 못해 앱이 아예 열리지 않으므로 화면 코드에 쓰지 않는다
const tales = (ko) => ko.replace(/([.?!])\s+/g, '$1\u0001').split('\u0001');
// 두 문장 이상이면(「안녕하세요. 저는 재영이에요.」) 문장마다 뜻을 지어 잇는다
export const meanOf = (ko, lang) => {
  const k = lang === 'mn' ? 0 : 1, parts = tales(ko), whole = parts.length > 1 ? MEAN[ko.replace(/[.!]$/, '')] : null;
  if (whole) return whole[k]; // 이어진 말 전체의 뜻을 따로 적은 것(앞말에 따라 뜻이 달라지는 대답)
  if (parts.length < 2) { const m = meanPair(ko); return m ? m[k] : null; }
  const all = parts.map((x) => [x, meanPair(x)]);
  if (all.some(([, m]) => !m)) return null;
  return all.map(([x, m]) => { const t = m[k][0].toUpperCase() + m[k].slice(1); return /[.?!]$/.test(t) ? t : `${t}${/\?$/.test(x) || (/ (уу|үү)$/.test(t) && !/ морилно (уу|үү)$/.test(t)) ? '?' : '.'}`; }).join(' ');
};

/* ── 자리와 임자를 말하는 말의 뜻(고시원 거리) ── */
// 「책은 침대 위에 있어요」, 「침대 위에 있어요」, 「방에 침대가 있어요」, 「화장실은 어디 있어요?」, 「몽글의 우유예요」, 「제 방은 사백일 호예요」.
// street-6.mjs의 세 표(있는 것, 자리, 임자)에 있는 말만 짓고 나머지는 다음 셈으로 넘긴다
const isAre = (en) => (/ and |noodles$/.test(en) ? 'are' : 'is');
function placeMean(ko) {
  const ask = /\?$/.test(ko), s = ko.trim().replace(/[.!?]$/, ''); let m;
  if (ask) {
    if (!(m = /^(.+?)(은|는|이|가)? 어디 있어요$/.exec(s)) || !HOME_THING[m[1]] || (!m[2] && THING[m[1]])) return null;
    const [mn, en] = HOME_THING[m[1]];
    return [`${upper(mn)} хаана байна вэ?`, `Where ${isAre(en)} ${en}?`];
  }
  if ((m = /^(.+?)에 (.+?)(이|가)? 있어요$/.exec(s))) { const p = HOME_PLACE[m[1]], x = HOME_THING[m[2]]; return p && x ? [`${upper(p[0])} ${x[0]} байна.`, `There’s ${x[2]} ${p[1]}.`] : null; }
  if ((m = /^(.+)에 있어요$/.exec(s))) {
    const j = /^(.+?)(은|는|이|가) (.+)$/.exec(m[1]), p = HOME_PLACE[j ? j[3] : m[1]];
    if (!p) return null;
    if (!j) return [`${upper(p[0])} байна.`, `It’s ${p[1]}.`];
    if (j[1] === '저') return [`Би ${p[0]} байна.`, `I’m ${p[1]}.`];
    const x = HOME_THING[j[1]];
    return x ? [`${upper(x[0])} ${p[0]} байна.`, `${upper(x[1])} ${isAre(x[1])} ${p[1]}.`] : null;
  }
  if ((m = /^(\S+?)의? (\S+?)(이에요|예요)$/.exec(s)) && HOME_OWNER[m[1]]) {
    const [mn, en] = HOME_OWNER[m[1]], x = m[2] === '선물' ? ['бэлэг', 'gift'] : HOME_THING[m[2]] ? [HOME_THING[m[2]][0], HOME_THING[m[2]][1].replace(/^the /, '')] : THING[m[2]];
    if (m[2] === '거') return [`${mn}х.`, `It’s ${en}.`];
    return x ? [`${mn} ${x[0]}.`, `It’s ${en} ${x[1]}.`] : null;
  }
  if ((m = /^제 방은 (.+ 호)예요$/.exec(s))) { const r = numberMean(m[1]); return r && [`Миний өрөө ${r[0]}.`, `My room is ${r[1].replace(/^Room /, '')}.`]; }
  if ((m = /^(.+?)(이|가)? 있어요$/.exec(s)) && HOME_THING[m[1]] && !THING[m[1]]) return [`${upper(HOME_THING[m[1]][0])} байна.`, `There’s ${HOME_THING[m[1]][2]}.`];
  return null;
}

/* ── 소개 말의 뜻: 이름, 나라, 하는 일, 취미, 나이 ── */
// 「저는 진희예요」, 「린은 베트남 사람이에요」, 「저도 취미가 음악이에요」, 「범수는 몇 살이에요?」, 「아니요, 학생이 아니에요」
// 주어가 없으면 나를 말한다. 「네, / 아니요, / 아,」로 시작하면 그 말을 앞에 붙인다
const LEAD = { 네: ['Тийм, ', 'Yes, '], 아니요: ['Үгүй, ', 'No, '], 아: ['Өө, ', 'Oh, '] };
const KEEP_CAP = new Set([...Object.values(PEOPLE).flatMap(([mn, en]) => [mn, en]), 'I', 'Wi-Fi', ...Object.values(COUNTRY).map(([, en]) => en)]);
const lead = (pair, word) => pair.map((x, i) => { const first = x.split(/[ ,.?!’]/)[0]; return LEAD[word][i] + (KEEP_CAP.has(first) ? x : x[0].toLowerCase() + x.slice(1)); });
const upper = (x) => x[0].toUpperCase() + x.slice(1);
function introMean(ko) {
  let s = ko.trim().replace(/[.!]$/, ''), m;
  const ask = s.endsWith('?');
  if (ask) s = s.slice(0, -1);
  if ((m = /^(네|아니요|아), (.+)$/.exec(s))) {
    // 「아, 학생이에요.」는 상대를 알게 된 말이다. 몽골어는 명사만 두지 않고 「юм байна」로 알아챔을 붙인다.
    // 말하는 사람이 누구를 두고 하는 말인지(나에게인지, 남을 두고인지) 한국어가 말하지 않으니 영어도 주어를 두지 않는다
    const j = /^(\S+?)(이에요|예요)$/.exec(m[2]), c = /^(\S+) 사람이에요$/.exec(m[2]);
    const found = m[1] === '아' && !ask ? (JOB[j?.[1]] ?? (COUNTRY[c?.[1]] && [`${COUNTRY[c[1]][0]} хүн`, COUNTRY[c[1]][1]])) : null;
    if (found) return [`Өө, ${found[0]} юм байна.`, `Oh, ${found[1]}.`];
    const core = meanPair(`${m[2]}${ask ? '?' : ''}`); return core ? lead(core, m[1]) : null;
  }
  // 주어: 저는, 저도, 이름+은/는/도
  let who = null, too = false;
  if ((m = /^(\S+?)(은|는|도) (.+)$/.exec(s)) && (m[1] === '저' || PEOPLE[m[1]])) { who = m[1] === '저' ? 'me' : m[1]; too = m[2] === '도'; s = m[3]; }
  const N = who && who !== 'me' ? PEOPLE[who] : null, also = (en) => (too ? `${en}, too` : en), ch = too ? ' ч бас' : '';
  // 이름: 저는 진희예요
  if ((m = /^(\S+?)(이에요|예요)$/.exec(s)) && PEOPLE[m[1]] && !N && !ask) return [`Намайг ${PEOPLE[m[1]][0]} гэдэг.`, `I’m ${PEOPLE[m[1]][1]}.`];
  // 나라: 몽골 사람이에요
  if ((m = /^(\S+) 사람이에요$/.exec(s)) && COUNTRY[m[1]]) {
    const [c, C] = COUNTRY[m[1]];
    if (ask) return N ? [`${N[0]} ${c} хүн үү?`, `Is ${N[1]} ${C}?`] : [`${upper(c)} хүн үү?`, `Are you ${C}?`];
    if (N) return [`${N[0]}${ch} ${c} хүн.`, `${N[1]} is ${also(C)}.`];
    return who ? [`Би${ch} ${c} хүн.`, `I’m ${also(C)}.`] : [`Би ${c} хүн.`, `I’m ${C}.`];
  }
  if (s === '어느 나라 사람이에요' && N) return [`${N[0]} аль улсын хүн бэ?`, `Where is ${N[1]} from?`];
  // 하는 일: 학생이에요, 학생이 아니에요
  if ((m = /^(\S+?)(이에요|예요)$/.exec(s)) && JOB[m[1]]) {
    const [j, a, q] = JOB[m[1]];
    if (ask) return N ? [`${N[0]} ${j} ${q}?`, `Is ${N[1]} ${a}?`] : [`${upper(j)} ${q}?`, `Are you ${a}?`];
    if (N) return [`${N[0]}${ch} ${j}.`, `${N[1]} is ${also(a)}.`];
    return who ? [`Би${ch} ${j}.`, `I’m ${also(a)}.`] : [`Би ${j}.`, `I’m ${a}.`];
  }
  if ((m = /^(\S+?)(이|가) 아니에요$/.exec(s)) && !ask) {
    if (JOB[m[1]]) { const [j, a] = JOB[m[1]]; return N ? [`${N[0]} ${j} биш.`, `${N[1]} isn’t ${a}.`] : who ? [`Би ${j} биш.`, `I’m not ${a}.`] : [`${upper(j)} биш.`, `I’m not ${a}.`]; }
    if (THING[m[1]]) return [`${upper(THING[m[1]][0])} биш.`, `It’s not ${THING[m[1]][1]}.`];
  }
  // 취미: 취미가 음악이에요, 음악이에요
  if ((m = /^(취미가 )?(\S+?)(이에요|예요)$/.exec(s)) && HOBBY[m[2]] && !ask && (m[1] || !who)) {
    const [h0, H0, hs, Hs] = HOBBY[m[2]], h = hs ?? h0, H = Hs ?? H0, bol = ch || ' бол';
    if (!m[1]) return [`${upper(h)}.`, `${upper(H)}.`];
    if (N) return [`${N[2]} хобби${bol} ${h}.`, `${N[3]} hobby is ${also(H)}.`];
    return [`Миний хобби${bol} ${h}.`, `My hobby is ${also(H)}.`];
  }
  // 나이: 스물두 살이에요, 범수는 몇 살이에요?
  if ((m = /^(\S+) 살이에요$/.exec(s)) && AGE[m[1]]) {
    const n = AGE[m[1]];
    if (ask) return N ? [`${N[0]} ${n} настай юу?`, `Is ${N[1]} ${n}?`] : [`${n} настай юу?`, `You’re ${n}?`];
    return N ? [`${N[0]} ${n} настай.`, `${N[1]} is ${n}.`] : [`${n} настай.`, `I’m ${n}.`];
  }
  if (s === '몇 살이에요' && N) return [`${N[0]} хэдэн настай вэ?`, `How old is ${N[1]}?`];
  return null;
}
// 앞말에 붙여 쓰는 조각(이에요, 은, 도, 을, 하고). 조각을 이을 때 앞에 빈칸을 두지 않는다
export const GLUE = new Set(['이에요', '예요', '은', '는', '이', '가', '도', '을', '를', '과', '와', '하고', '만', '에', '에서', '부터', '까지', '의', '예요?', '이 아니에요', '가 아니에요', '이랑', '랑']);
export const joinTiles = (list) => list.reduce((s, x) => (s && !GLUE.has(x) ? `${s} ${x}` : s + x), '');
// 소리로 낼 때: 두 가지를 잇달아 시키면 그 사이에서 쉰다(「버거 하나, 콜라 하나 주세요」). 「지우개」의 「개」처럼 낱말의 끝 글자는 세는 말이 아니다
export const spoken = (text) => text.replace(/(^|\s)(하나|둘|셋|넷|잔|개)(?= (?!그리고|주세요|더 )\S)/g, '$1$2,');
// 살림을 놓은 자리를 말하는 문장(place): 「책은 침대 위에 있어요」
export const topicOf = (w) => `${w}${(w.codePointAt(w.length - 1) - 0xac00) % 28 ? '은' : '는'}`;
export const placeSay = (w, at) => `${topicOf(w)} ${at}에 있어요`;
// 침대 위는 「침대에」, 가방 안은 「가방에」라고 줄여 말해도 맞다. 아래는 줄이지 못한다
export const placeShort = (at) => (/ (위|안)$/.test(at) ? [`${at.replace(/ (위|안)$/, '')}에 있어요`] : []);
// 그날까지 만난 새 낱말과, 할 수 있게 된 말
export const wordsMet = (day) => days().filter((d) => d <= day).flatMap((d) => STREET_DAYS[d].words ?? []);
export const saysOf = (day) => days().filter((d) => d <= day).flatMap((d) => STREET_DAYS[d].says ?? []);

// 조각으로 지을 수 있는 주문: (온도)? 물건 (개수)? 주세요. 조각 목록들을 낸다. pairs면 두 가지를 잇는 주문도 낸다
const TEMPS = ['아이스', '따뜻한'], COUNTS = ['한 잔', '두 잔', '세 잔', '네 잔', '한 개', '두 개', '세 개', '네 개', '하나', '둘', '셋', '넷'];
// 그 온도로 시킬 수 있는 것인지: 주문 판정(lib/order.mjs)의 temps를 그대로 따른다(따뜻한 물은 되고 아이스 물은 없다)
const takes = (x, h) => !h || [true, PARTS[h]?.v].includes(PARTS[x]?.temps);
export function ordersFrom(tiles, { pairs = false } = {}) {
  if (!tiles.includes('주세요')) return [];
  const temps = [null, ...TEMPS.filter((x) => tiles.includes(x))], things = [...new Set(tiles.filter((x) => THING[x] || x === '이거'))];
  const nums = ['한', '두', '세', '네'].filter((x) => tiles.includes(x)), units = ['잔', '개'].filter((x) => tiles.includes(x));
  const counts = [[], ...COUNTS.filter((x) => tiles.includes(x)).map((x) => [x]), ...nums.flatMap((n) => units.map((u) => [n, u]))];
  const groups = things.flatMap((x) => temps.flatMap((h) => (takes(x, h) ? counts.map((c) => [h, x, ...c].filter(Boolean)) : [])));
  const one = groups.map((g) => [...g, '주세요']);
  if (!pairs) return one;
  const and = ['그리고', '하고'].filter((x) => tiles.includes(x)).slice(0, 1);
  return [...one, ...groups.flatMap((g) => groups.filter((h) => h[0] !== g[0] && !h.some((x) => g.includes(x) && tiles.filter((y) => y === x).length < 2)).map((h) => [...g, ...and, ...h, '주세요']))];
}
// 그 조각으로 한 번에 시킬 수 있는 주문의 값들: 조각을 한 번씩만 써서 묶음을 셋까지 잇는다(Day 14에서 세 가지를 다 시켜도 점원이 값을 말한다).
// 「하고」가 셋 넘게 놓인 걸음(Day 28)은 그만큼 더 이을 수 있으므로 넷째 묶음까지 센다
export function totalsOf(tiles) {
  const most = Math.max(3, tiles.filter((x) => x === '하고' || x === '그리고').length + 1);
  const one = ordersFrom(tiles).map((x) => ({ used: x.slice(0, -1), n: totalOf(readOrder(x).items ?? []) })), out = new Set();
  const fits = (u) => u.every((x) => u.filter((y) => y === x).length <= tiles.filter((y) => y === x).length);
  const walk = (from, used, sum, k) => {
    if (k) out.add(sum);
    if (k < most) for (let i = from; i < one.length; i += 1) { const u = [...used, ...one[i].used]; if (fits(u)) walk(i + 1, u, sum + one[i].n, k + 1); }
  };
  walk(0, [], 0, 0);
  return out;
}
// 물건 하나의 값을 말로: 「사천 원이에요.」
export const priceLine = (n) => `${sayPrice(n)}이에요.`;
// 있는지 묻는 말의 맞는 답은 자료가 아니라 그림이 정한다. 답이 둘이면 [있다, 없다], 셋이면 [내 앞에 있다, 저쪽 선반에 있다, 없다] 차례다
// 있다고 답하면 그 손님이 물건을 가져가므로, 뒤의 손님이 같은 물건을 찾으면 없다. 손님 차례대로 맞는 답을 돌려준다.
// 파는지 묻는 말(Day 53)은 그림이 정하지 못하므로 판의 넷째 칸에 맞는 답을 적는다
export const haveRights = ({ shelf, near = [], answers, rounds }) => rounds.map(([, , ob, own], i) => own ?? (rounds.slice(0, i).some((r) => r[2] === ob) ? answers.at(-1) : near.includes(ob) ? answers[0] : shelf.includes(ob) ? answers.at(-2) : answers.at(-1)));
// 문자 답이 물건을 달라는 주문인지. goal은 다른 답(「사과하고 배를 사요」)에서는 곁에 보이는 그림일 뿐이다
export const isOrder = (r) => Boolean(r.free || (r.goal && /주세요$/.test(r.build)));
// 꼬리 고르기 한 줄의 말: 낱말, 꼬리, 뒷말(줄마다 다르면 own, 아니면 걸음의 after). merged는 만나서 줄어든 꼴이다(오 + 아요 → 와요)
export const endingSay = ({ after = '' }, w, e, own, merged = null) => (merged ?? w + e) + (own ?? after);
// 차림표 한 줄에서 읽는 말: 대개 왼쪽 이름이고, 줄에 say가 있으면 그것이다(「아침 | 국하고 밥」은 오른쪽을 읽는다)
export const rowSay = ([w, , o]) => o?.say ?? w;
// 걸음 하나에서 나는 말의 소리: [목소리, 말]
export function linesIn([kind, d]) {
  const out = [], me = (x) => { if (/[ ]/.test(x) || [...x].length > 5) out.push(['hana', spoken(x)]); }, by = (who, x) => out.push([who ?? 'hana', spoken(x)]);
  // 누르면 나는 낱말과 조각: 걸음(street-steps.mjs sayWord)이 글 그대로, 끝의 쉼표만 빼고 나의 말로 읽는다
  const one = (x) => { const w = String(x).replace(/,$/, ''); if (w) out.push(['hana', w]); };
  // 두 가지 넘게 잇는 주문은 걸음이 묶음마다 끊어 읽는다(street-steps.mjs sayOrder, lib/order.mjs groupsOf). 물건이 둘 넘게 놓인 걸음은 「주세요」 없는 앞 토막도 굽는다
  // 「하고」는 앞 토막에 붙으므로(「사과하고」) 하고 조각이 있으면 그 토막도 굽는다. 짧은 토막도 낱말 소리로 갈음하지 않는다
  const free = (tiles) => { const glue = tiles.includes('하고'), many = glue || tiles.includes('그리고') || new Set(tiles.filter((x) => THING[x] || x === '이거')).size > 1; ordersFrom(tiles).forEach((x) => { me(joinTiles(x)); if (!many || readOrder(x).why === 'unit') return; me(joinTiles(x.slice(0, -1))); if (glue) one(joinTiles([...x.slice(0, -1), '하고'])); }); };
  // 손님의 이름(@)이 든 말과 이름 조각은 소리가 없다. 이름은 기기 밖으로 나가지 않는다
  const said = (list) => list.filter((x) => !String(x).includes('@')), tilesOf = (t) => said(t.tiles ?? []);
  if (kind === 'say') by(d.who, d.text);
  if (kind === 'meet') d.words.forEach(([w]) => { me(w); one(w); });
  if (kind === 'count') { d.then.forEach(me); [...(d.first ?? []), ...d.then].forEach(one); }
  if (kind === 'sign') one(d.word);
  if (kind === 'menu') d.rows.forEach((r) => one(rowSay(r)));
  if (kind === 'digits') [...d.keys, ...(d.old ?? [])].forEach((k) => one(sino(k)));
  if (kind === 'talk') {
    let who = d.who, last = null; const staff = new Set([who]);
    for (const turn of d.turns) {
      if (turn.who) { who = turn.who; staff.add(who); }
      if (turn.s) by(who, turn.s); if (turn.hear) by(who, turn.hear);
      if (turn.line && turn.face) by('hana', turn.line); // 친구의 글은 스스로 읽은 뒤 나의 말로 맞춰 본다
      turn.pick?.forEach(me); if (turn.tap) { me(turn.word ?? '이거'); one(turn.word ?? '이거'); }
      if (turn.yn) { by(who, '이거요?'); one('네'); one('아니요'); }
      if (turn.tiles) { tilesOf(turn).forEach(me); tilesOf(turn).forEach(one); if (turn.order || turn.free) free(turn.tiles); }
      if (turn.free) last = turn.tiles;
      if (turn.order) [turn.order, ...(turn.also ?? [])].forEach(me); if (turn.build) said([turn.build, ...(turn.also ?? [])]).forEach(me);
      if (turn.total && last) totalsOf(last).forEach((n) => n && by(who, priceLine(n)));
    }
    if (d.who) staff.forEach((w) => { by(w, '네?'); by(w, '네!'); });
  }
  if (kind === 'frame') { d.chunks.forEach(one); [d.swap].flat().filter(Boolean).forEach((s) => s.words.forEach(one)); let now = [...d.chunks]; me(joinTiles(now)); for (const w of [d.swap].flat().filter(Boolean)) { const was = now; w.words.forEach((x) => { now = was.map((c, i) => (i === (w.at ?? 0) ? x : c)); me(joinTiles(now)); }); now = was; } if (Array.isArray(d.swap) && d.swap.length > 1) d.swap[0].words.forEach((x) => d.swap[1].words.forEach((y) => me(joinTiles(d.chunks.map((c, i) => (i === d.swap[0].at ? x : i === d.swap[1].at ? y : c)))))); }
  if (kind === 'serve') d.rounds.forEach(([who, x]) => by(who, x));
  if (kind === 'have') { d.rounds.forEach(([who, x]) => by(who, x)); d.answers.forEach(one); }
  if (kind === 'listen') d.talk.forEach(({ w, t }) => by(w, t));
  if (kind === 'voice') d.talk.forEach(({ me: mine, t }) => by(mine ? 'hana' : d.who, t));
  if (kind === 'call') d.rounds.forEach((r) => r.calls.forEach((c) => by(d.who, c.say)));
  if (kind === 'cards') d.cards.forEach((n) => me(sayPrice(n)));
  if (kind === 'asks') { me('이거 얼마예요?'); ['이거', '얼마예요?', '주세요', '네'].forEach(one); by(d.who, '네?'); d.prices.forEach((n) => by(d.who, priceLine(n))); }
  if (kind === 'ending') { d.rule.show.forEach(([w, e, own, merged]) => out.push(['hana', endingSay(d, w, e, own, merged)])); d.items.forEach(([w, e, , own, merged]) => out.push(['hana', endingSay(d, w, e, own, merged)])); }
  if (kind === 'kiosk') { [...d.where, ...d.list.map(([w]) => w), '주문', ...(d.pay ? ['결제'] : [])].forEach(one); if (d.push) { ['네', '아니요'].forEach(one); d.push.forEach((x) => by(d.who, x)); } }
  if (kind === 'share') d.rounds.forEach(([, x]) => by('hana', x));
  // 자리 찾기: 새 낱말, 듣고 찾는 말은 그 사람, 읽고 찾는 친구의 글과 문 앞에서 건네는 말은 나의 말. 살림 놓기: 물건, 놓은 자리마다의 문장, 짓는 답과 조각
  if (kind === 'spot') { (d.words ?? []).forEach(one); (d.finds ?? []).forEach((f) => { by(f.read ? 'hana' : f.who, f.say); if (f.gift) by('hana', f.gift); }); }
  if (kind === 'place') { d.things.forEach(([w]) => { one(w); d.spots.forEach((p) => by('hana', placeSay(w, p))); }); d.spots.forEach((p) => [`${p}에 있어요`, ...placeShort(p)].forEach((x) => by('hana', x))); d.asks.forEach((w) => by('hana', `${topicOf(w)} 어디 있어요?`)); d.tiles.forEach(one); }
  if (kind === 'chat' && d.reply) for (const r of [d.reply].flat()) { said([r.build, ...(r.also ?? [])]).forEach(me); tilesOf(r).forEach(me); tilesOf(r).forEach(one); if (isOrder(r)) free(r.tiles); }
  if (kind === 'tags') { if (d.title) one(d.title); d.cards.forEach((c) => { if (c !== '@') one(cardSay(c)); }); (d.rounds ?? []).forEach((r) => by(r.who, r.say)); }
  // 노선도의 이름표, 시계의 시각, 요일의 처음과 끝, 정거장의 방송(say)이나 이름판(show)
  if (kind === 'map') { d.cards.forEach(one); d.rounds.forEach((r) => by(r.who, r.say)); }
  if (kind === 'clock') for (let h = d.hours[0] - 1; h <= d.hours[1]; h += 1) one(hourSay(h));
  if (kind === 'span') d.rounds.forEach((r) => by(d.who, r.say));
  if (kind === 'ride') { d.stops.forEach((x) => (x.say ? by(d.who, x.say) : one(x.show))); [d.stay, d.off].forEach((x) => by('hana', x)); if (d.door) by(d.who, d.door.say); }
  if (kind === 'quiz') d.items.forEach((it) => (it.talk ?? []).forEach(({ w, t }) => by(w, t)));
  // 시장: 목록의 줄, 두 가게가 부르는 값과 싸요와 비싸요, 권하는 말과 나의 두 대답, 이름표와 친구의 글, 손의 빠르기. 길 묻기와 친구의 부탁에는 말 차례가 들어 있다
  if (kind === 'memo') one(MEMO[d.n - 1]);
  if (kind === 'cart') { d.rounds.forEach((r) => r.say.forEach((x, k) => by(d.who[k], x))); ['싸요', '비싸요'].forEach(one); }
  if (kind === 'offer') { d.rounds.forEach((r) => by(d.who, r.say)); d.answers.forEach((x) => by('hana', x)); }
  if (kind === 'wipe') { d.cards.forEach(one); d.rounds.forEach((r) => by('hana', r.say)); }
  if (kind === 'press') [d.first, ...d.learn, ...d.rounds].filter(Boolean).forEach((r) => by(d.who, r.say));
  if (kind === 'way') { out.push(...linesIn(['talk', { who: d.who, turns: [d.ask] }])); d.legs.forEach((l) => by(d.who, l.say)); }
  if (kind === 'errand') d.stops.forEach((s) => { by('hana', s.line); out.push(...linesIn(['talk', { who: s.who, turns: s.turns }])); });
  if (kind === 'night') d.list.forEach(me);
  if (kind === 'finish') said(d.says).forEach(me);
  return out;
}
// 이름표, 꼬리표, 번호판 한 칸을 읽는 말: 번호는 「십이 번」처럼 읽는다
// 방 번호 「302호」는 「삼백이 호」로 읽는다
export const cardSay = (c) => { const room = /^(\d+)(층|호)$/.exec(c); return typeof c === 'number' ? `${sino(c)} 번` : room ? `${sino(Number(room[1]))} ${room[2]}` : c; };
// 걸음에서 뜻을 보여 주는 말(뜻표에 빠진 것을 시험이 잡는다). 손님의 이름이 든 말(@)은 걸음이 따로 짓는다
export function shownIn([kind, d]) {
  if (kind === 'say') return [d.word ?? d.text];
  if (kind === 'meet') return d.words.map(([w]) => w);
  if (kind === 'menu') return d.rows.map(rowSay);
  if (kind === 'kiosk') return [...d.where, ...d.list.map(([w]) => w), ...(d.push ?? [])];
  if (kind === 'share') return d.rounds.map(([, x]) => x);
  if (kind === 'talk') return d.turns.filter((t) => t.line && (t.face || t.knock || t.by)).map((t) => t.line);
  if (kind === 'spot') return [...(d.words ?? []), ...(d.finds ?? []).flatMap((f) => [f.say, ...(f.knock && f.gift ? [f.asks ?? '누구세요?'] : []), ...(f.gift ? [f.gift] : [])])];
  if (kind === 'place') return [...d.things.map(([w]) => w), ...d.things.flatMap(([w]) => d.spots.map((p) => placeSay(w, p))), ...d.asks.map((w) => `${topicOf(w)} 어디 있어요?`), ...d.spots.map((p) => `${p}에 있어요`)];
  if (kind === 'listen') return d.talk.map((x) => x.t);
  if (kind === 'have') return [...d.rounds.map(([, x]) => x), ...d.answers];
  if (kind === 'voice') return d.talk.filter((x) => x.me).map((x) => x.t);
  if (kind === 'night') return d.list;
  if (kind === 'finish') return d.says.filter((x) => !x.includes('@'));
  if (kind === 'chat' && d.reply) return [d.reply].flat().filter((r) => !r.mine && !r.mean).flatMap((r) => [r.build, ...(r.also ?? [])]);
  if (kind === 'tags') return [...(d.title ? [d.title] : []), ...d.cards].filter((c) => c !== '@' && !PEOPLE[c]).map(cardSay); // 이름은 걸음이 PEOPLE로 보인다
  if (kind === 'map') return [...d.cards, ...d.rounds.map((r) => r.say)];
  if (kind === 'clock') return Array.from({ length: d.hours[1] - d.hours[0] + 2 }, (_, i) => hourSay(d.hours[0] - 1 + i));
  if (kind === 'span') return d.rounds.map((r) => r.say);
  if (kind === 'ride') return [...d.stops.map((x) => x.say ?? x.show), d.stay, d.off, ...(d.door ? [d.door.say] : [])];
  if (kind === 'memo') return [MEMO[d.n - 1]];
  if (kind === 'cart') return [...d.rounds.flatMap((r) => r.say), '싸요', '비싸요'];
  if (kind === 'offer') return [...d.rounds.map((r) => r.say), ...d.answers];
  if (kind === 'wipe') return [...d.cards, ...d.rounds.map((r) => r.say)];
  if (kind === 'press') return [d.first, ...d.learn, ...d.rounds].filter(Boolean).map((r) => r.say);
  if (kind === 'way') return d.legs.map((l) => l.say);
  if (kind === 'errand') return [...d.signs, ...d.stops.flatMap((s) => [s.line, ...shownIn(['talk', s])])];
  if (kind === 'sign') return [d.word];
  if (kind === 'write') return [d.word ?? d.words].flat().filter((x) => typeof x === 'string');
  if (kind === 'frame') return [d.swap].flat().filter(Boolean).flatMap(({ at = 0, words }) => words.map((w) => joinTiles(d.chunks.map((c, i) => (i === at ? w : c)))));
  return [];
}
