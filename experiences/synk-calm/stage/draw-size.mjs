// 느린 기기에서는 그리는 크기를 줄여 움직임을 지킨다. 한 단계씩 줄여 보며 빠르기를 재고,
// 끝까지 줄여도 빨라지지 않으면 본디 크기로 돌아간다. 절전 모드처럼 화면이 1초에 30번으로 묶인 기기에서 괜히 흐려지지 않는다.
const STEPS = [1, 0.8, 0.64, 0.5]; // 화면의 한 변에 대한 비
const SLOW = 24; // 한 장에 이보다 오래 걸리면 느린 것으로 본다(ms)
const WINDOW = 50; // 이만큼 모아서 한 번 셈한다(장)
const NEAR = 1.12; // 가장 빠른 것과 이만큼 안쪽이면 같은 빠르기로 본다

export function createQuality() {
  const seen = []; // 단계마다 잰 한 장의 시간
  let step = 0;
  let late = 0;
  let count = 0;
  let sum = 0;
  let settled = false;
  return {
    /** 화면의 한 변에 대한 그리는 크기의 비 */
    get scale() { return STEPS[step]; },
    /** 앞 장과의 간격(ms)을 넣는다. 그리는 크기가 바뀌면 true */
    tell(gap) {
      if (settled || gap >= 200) return false;
      count += 1;
      sum += gap;
      if (count < WINDOW) return false;
      const mean = sum / count;
      count = 0;
      sum = 0;
      late = mean > SLOW ? late + 1 : 0;
      if (late < (step ? 1 : 2)) return false; // 막 열려 잠깐 버벅인 것으로는 줄이지 않는다
      const was = step;
      seen[step] = mean;
      if (step < STEPS.length - 1) step += 1;
      else {
        settled = true;
        const best = Math.min(...seen);
        step = seen.findIndex((ms) => ms <= best * NEAR); // 빠르기가 같으면 가장 또렷한 쪽
      }
      return step !== was;
    },
  };
}
