// 구운 그림의 이름과 창고. 무대가 쓰는 한 벌과 소리의 젤리 막대, 흰 구슬이 있다.
import { FLOOR_ROWS, SHAPE, SHEET_ROWS } from './shape.mjs';

const SCENE_IDS = Object.keys(SHAPE.scenes);
const RUNS = ['reset-a', 'reset-b', 'focus', 'recover', 'sleep'];
/** 무대가 쓰는 한 벌: 한 덩이, 이어지는 한 주기, 끝 화면의 비탈 */
export const SHEETS = [...SCENE_IDS.map((s) => `one-${s}`), ...RUNS.map((r) => `run-${r}`), ...SCENE_IDS.map((s) => `hill-${s}`)];
/** 구슬 그림에서 그 장면의 칸 */
export const cellOf = (scene) => Math.max(0, SCENE_IDS.indexOf(scene));

const LATE = 3000; // 이만큼 기다려도 안 오면 민짜 그림부터 보인다(ms)
const AGAIN = [400, 1200, 3000, 8000, 20000]; // 못 받으면 이만큼씩 쉬었다 다시 받는다(ms)
const kept = new Map();
/** 그림 한 장을 받는다. 한 번 받은 것은 붓들이 나눠 쓴다 */
function receive(url) {
  if (!kept.has(url)) {
    const ask = () => new Promise((res, rej) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => res(im);
      im.onerror = () => rej(new Error(`그림을 받지 못했다: ${String(url).slice(0, 80)}`));
      im.src = url;
    });
    const got = AGAIN.reduce((last, ms) => last.catch(() => new Promise((go) => { setTimeout(go, ms); }).then(ask)), ask());
    kept.set(url, got);
    got.catch(() => kept.delete(url)); // 다음에 찾을 때 처음부터 다시 받는다
  }
  return kept.get(url);
}

/** 장면마다의 빛깔: 몸, 밑동, 바닥에 번진 빛 */
const HUES = {
  reset: ['#24899e', '#2da4ba', '#011f24'], focus: ['#6d8a9c', '#85a4b6', '#021318'],
  recover: ['#4c8c7d', '#62a898', '#021916'], sleep: ['#9e798c', '#b0869b', '#12030b'],
};
/** 구운 그림 대신 쓰는 민짜 그림. 빛깔만 있고 결은 없다 */
function plain(name, wide) {
  const pad = document.createElement('canvas');
  const pen = pad.getContext('2d');
  const fill = (from, to, stops) => {
    const hue = pen.createLinearGradient(0, from, 0, to);
    for (const [at, color] of stops) hue.addColorStop(at, color);
    pen.fillStyle = hue;
    pen.fillRect(0, from, pad.width, to - from);
  };
  if (name === 'ball') {
    [pad.width, pad.height] = [1024, 256]; // 장면 넷의 구슬이 나란히 있다
    fill(0, 256, [[0, '#f3f6f7'], [0.5, '#ecf0f2'], [1, '#d2dde1']]);
    return pad;
  }
  [pad.width, pad.height] = [wide, SHEET_ROWS];
  const [body, foot, floor] = HUES[name.split('-')[1]];
  fill(0, SHEET_ROWS, [[0, body], [0.68, body], [FLOOR_ROWS[0] - 0.02, foot], [FLOOR_ROWS[0] - 0.01, floor], [1, floor]]);
  if (!name.startsWith('run')) { // 바닥에 번진 빛은 양 끝에서 스러진다. 되풀이되는 숨은 가로로 이어지므로 그대로 둔다
    const dim = pen.createLinearGradient(0, 0, wide, 0);
    for (const [at, color] of [[0, '#000'], [0.14, '#0000'], [0.86, '#0000'], [1, '#000']]) dim.addColorStop(at, color);
    pen.fillStyle = dim;
    pen.fillRect(0, (FLOOR_ROWS[0] - 0.01) * SHEET_ROWS, wide, SHEET_ROWS);
  }
  return pad;
}

/** 그림 한 장을 받아 put에 넘긴다. 망이 느리거나 끊겨 늦으면 민짜 그림을 먼저 넘기고, 진짜가 오면 다시 넘긴다.
 * 그래서 시작 단추인 구슬은 늘 보인다. patient면 진짜만 기다린다 */
export function picture(art, name, wide, put, patient = false) {
  const real = receive(art(name));
  if (patient) return real.then(put);
  return new Promise((done) => {
    const late = setTimeout(() => { put(plain(name, wide)); done(); }, LATE);
    real.then((im) => { clearTimeout(late); put(im); done(); }, () => {});
  });
}
