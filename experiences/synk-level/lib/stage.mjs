// 사진이 설 자리(순수 셈). 글은 언제나 캠퍼스의 지붕선과 나무 위, 하늘 안에 서고 위 띠에 닿지 않는다.
// 재는 일과 움직이는 일은 app.mjs의 place가 맡는다.
export const SHOT = Object.freeze({ ratio: 2048 / 1536, sky: 0.48 });  // sky: 글이 서는 왼쪽에서 하늘이 끝나는 높이의 비율
/** 공부 화면의 장소 사진(img/room-<이름>-….webp). 캠퍼스 사진과 같은 자리에 글이 서게 왼쪽 위가 비어 있다. 단원의 장면, 듣기, 말하기가 place로 부른다.
 * 값은 휴대폰에서 가운데에 올 가로 자리다. 그 장면의 이야기를 하는 물건(통화 중인 휴대폰, 동아리방의 샌드위치, 회의실의 노트북)이 잘리지 않게 한다. call은 전화, chat은 단체방이다 */
export const LOOK = Object.freeze({ counter: 0.42, board: 0.363, club: 0.37, professor: 0.44, call: 0.52, chat: 0.52, meeting: 0.42, office: 0.43, classroom: 0.36, department: 0.36, hallway: 0.383, library: 0.363 });
export const ROOMS = Object.freeze(Object.keys(LOOK));
/** 큰 화면의 판 뒤에 선 물건의 꼭대기(커피 기계, 교탁, 종이컵, 모니터, 휴대폰) */
export const TIP = Object.freeze({ counter: 0.485, classroom: 0.43, club: 0.478, department: 0.485, call: 0.49, chat: 0.49 });
const TREE = { from: 0.61, half: 0.74, top: 0.405 };                    // 오른쪽 큰 나무: 가지가 시작하는 곳, 반쯤 들어온 곳, 꼭대기(다섯 장이 같다)
const FEET = 0.885;                                                     // 손 흔드는 두 친구의 발 바로 아래. 낮은 창에서도 친구들이 잘리지 않게 여기까지 보인다
const ROAD = [[0.322, 0.69], [0.484, 0.724]];                           // 걸어가는 나의 머리 위와 손 흔드는 두 친구 사이(다섯 장이 같다)
const CAMPUS = 40;                                                      // 휴대폰에서 캠퍼스가 적어도 이만큼은 보인다

/**
 * w, h 화면 크기. seen 사진이 보이는 높이. need 글이 위 띠에 닿지 않으려면 지붕선이 적어도 내려와야 하는 높이.
 * 답은 사진의 왼쪽 위(x, y), 크기(long, high), 지붕선의 높이(sky)다.
 */
export function frame({ w, h, seen = h, need = 0, phone = false }) {
  const high = Math.max(seen, w / SHOT.ratio, need / SHOT.sky), long = high * SHOT.ratio;
  // 휴대폰에서 오른쪽 나무의 가지 끝만 걸치면 얼룩처럼 보인다. 그 앞에서 자르고, 화면이 넓어 못 자르면 반이 넘게 보인다
  const share = w / long, right = 0.3 + 0.7 * share;
  const edge = right <= TREE.from || right >= TREE.half ? right : share < TREE.from ? TREE.from : TREE.half;
  const x = phone ? w - edge * long : (w - long) / 2;
  const y = Math.min(0, phone ? Math.max(need, seen - CAMPUS) - high * SHOT.sky : Math.max(need - high * SHOT.sky, h - high * FEET));
  return { x, y, long, high, sky: y + high * SHOT.sky };
}
/** 휴대폰에서 장소 사진의 왼쪽 끝. 높이와 크기는 frame과 같다 */
export const across = ({ w, long }, look) => w - Math.min(1, Math.max(w / long, look + w / long / 2)) * long;
/**
 * 사진 속 길에 깃발 둘을 세울 자리(깃대의 발끝). right와 low는 판에 가리지 않는 오른쪽 끝과 아래 끝, wide는 깃발마다의 너비다.
 * 깃발은 깃대의 오른쪽으로 뻗는다. 하나라도 가리거나 앞 깃발이 뒤 깃대에 닿으면 null이다. 둘이 함께 보일 때만 뜻이 있다.
 */
export function road({ x, y, long, high }, { right, low, wide }) {
  const at = ROAD.map(([fx, fy]) => ({ x: x + fx * long, y: y + fy * high })), end = (i) => at[i].x + wide[i];
  const seen = at[0].x >= 6 && end(1) <= right - 6 && at.every((p) => p.y + high * 0.05 <= low);
  return seen && end(0) <= at[1].x - 4 ? at : null;
}
/** 큰 화면의 판: 윗변(top) 위로 나뭇가지나 물건의 끝(tip)만 삐져나오면 덮는다. 답은 판이 더 높아질 양 */
export function cover({ y, high }, top, tip = TREE.top) {
  const out = top - (y + high * tip);
  return out > -4 && out < 60 ? out + 10 : 0;
}
