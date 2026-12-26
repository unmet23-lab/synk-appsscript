// 길잡이가 하는 말의 목록. 녹음도 놀이도 이 목록 하나를 쓴다. 한 줄이 한 숨에 읽는 한 덩이다(낱말을 이어 붙이지 않는다).
import { FORKS, RUNGS } from './calls.mjs';

const seen = (list) => Object.fromEntries(list.map((c) => [c.id, [c.ko]]));

// 앞길을 말하는 줄. 느긋한 판과 급한 판을 둘 다 녹음한다
export const CALLS = {
  ...seen(RUNGS.flat()), ...seen(FORKS),
  L: ['왼쪽!', '자, 왼쪽!', '왼쪽이요!'], R: ['오른쪽!', '자, 오른쪽!', '오른쪽이요!'],
  slow: ['천천히!', '천천히요!', '여기선 천천히!'], fast: ['빨리, 빨리!', '자, 빨리요!', '지금이에요, 빨리!'],
};
// 손이 안 움직일 때 한 번 더 부르는 줄
export const AGAIN = { L: '왼쪽이요, 왼쪽!', R: '오른쪽이요, 오른쪽!', slow: '천천히요, 천천히!', fast: '빨리요, 빨리!', ...Object.fromEntries(FORKS.map((c) => [c.id, c.again])) };
// 길 위에서 저절로 나오는 말. 꾸중은 없다
export const TALK = {
  go: ['출발!'], good: ['좋아요!', '딱이에요!', '우와, 잘한다!', '바로 그거예요!'], slip: ['어어, 미끄러져요!', '아이코!'], gentle: ['살살요, 살살!'],
  cat: ['어머, 노야다!'], catoff: ['노야, 잘 가요!'], train: ['전차 먼저 보내고 가요.'], away: ['어? 이쪽이 아닌데. 괜찮아요, 돌아가요!'],
  tunnel: ['터널이에요!'], bridge: ['와, 한강이다!'], river: ['강바람 좋다!'], town: ['시내로 들어왔어요!'], finish: ['도착! 다 왔어요!'],
  all: ['온 동네에 불이 켜졌어요!'], left: ['저기만 아직 깜깜하네요.'],
};
export const NOYA = { on: ['조금만 태워 줘.', '아, 자고 있었는데.'], off: ['잘 탔어.'] };
export const MONGLE = { boost: ['야호!', '신난다!'] };

/** 녹음할 줄 전부. calm은 느긋한 판, quick은 급한 판이다. */
export function lines() {
  const out = [], put = (id, text, tempo, character = '유주') => out.push({ id, text, tempo, character, ping: false });
  for (const [k, v] of Object.entries(CALLS)) v.forEach((t, i) => { put(`${k}.${i}.calm`, t, 0.94); put(`${k}.${i}.quick`, t, 1.16); });
  for (const [k, t] of Object.entries(AGAIN)) put(`${k}.again`, t, 1.08);
  for (const [k, v] of Object.entries(TALK)) v.forEach((t, i) => put(`${k}.${i}`, t, 1));
  for (const [k, v] of Object.entries(NOYA)) v.forEach((t, i) => put(`noya-${k}.${i}`, t, 1, '노야'));
  for (const [k, v] of Object.entries(MONGLE)) v.forEach((t, i) => put(`mongle-${k}.${i}`, t, 1, '몽글'));
  return out;
}

/** 앞길을 말하는 줄의 어느 녹음을 쓸지 고른다. 처음에는 가장 짧은 판부터 돌아가며 쓰고, 빠르게 달리거나 커브가 코앞이면 급한 판을 쓴다. */
export function taker(marks) {
  const said = new Map();
  return (g, call) => { let n = 0; while (marks[`${call.id}.${n}.calm`]) n++; if (!n) return null; const k = said.get(call.id) ?? 0; said.set(call.id, k + 1); return `${call.id}.${k % n}.${g.v > 33.5 || (call.parts[0].s0 - g.s) / Math.max(g.v, 1) < 3.3 ? 'quick' : 'calm'}`; };
}
/** 녹음의 어느 때에 이 자리의 말이 들리는가(말이 시작된 뒤 몇 초). 두 커브를 한 숨에 말하면 자리마다 다르다. */
export function wordAt(line, call, part) {
  const w = line?.w ?? []; if (!w.length) return 0.45; const nums = w.filter((q) => ['하나', '둘', '셋'].includes(q[0])), i = call.parts.indexOf(part); if (part.sized && nums[i]) return nums[i][2] * 0.96;
  const q = w.find((x) => x[0].includes(part.ids[0])); return q ? q[1] + (q[2] - q[1]) * 0.8 : w[0][2];
}
