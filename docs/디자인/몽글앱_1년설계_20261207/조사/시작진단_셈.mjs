// 미리 서울 시작 진단의 셈(설계 근거, 제품 코드가 아니다).
// 장: docs/오리진/판/261214-LIFE-miri-start-check.md 「셈」 절.
// 돌리기: node docs/디자인/몽글앱_1년설계_20261207/조사/시작진단_셈.mjs [읽는 빠르기(글자/초), 기본 3]
// 같은 씨앗을 쓰므로 같은 은행이면 같은 숫자가 나온다.
import { PUBLISHED } from '../../../../experiences/topik-items/bank.mjs';

const SPEED = Number(process.argv[2] || 3); // 1초에 읽는 글자 수. 경계에 선 학습자를 느리게 잡는다.
const GAP = 4; // 답을 고르고 넘기는 몫(초)
const FIXED = 90; // 소리 확인, 보기 문항 하나, 결과 화면 몫(초)
const CAP = 1200; // 20분 상한(초)
const RUNS = 20000;

// 단계 규칙: 10문항 가운데 8을 맞히면 통과, 3개를 틀리면 탈락, 처음 6개를 다 맞히면 통과
const RULES = {
  '10문항 8 통과 · 처음 6 통과': { n: 10, c: 8, early: 6 },
  '10문항 8 통과': { n: 10, c: 8, early: 0 },
  '8문항 6 통과': { n: 8, c: 6, early: 0 },
};

// 문항 하나에 드는 시간
const text = x => [x.passage || '', x.question || '', ...(x.choices || [])].join('').length;
const askText = x => [x.question || '', ...(x.choices || [])].join('').length;
const secondsOf = x =>
  x.section === 'listening'
    ? x.audio.plays * x.audio.seconds + askText(x) / SPEED + GAP
    : text(x) / SPEED + GAP;

// 고를 수 있는 문항: 낱문항, 소리가 준비된 듣기, 4급 문형 연습 묶음(tii-g4-*)은 뺀다
const pool = PUBLISHED.filter(
  x => !String(x.batch).startsWith('tii-g4-') && !x.set && (x.section === 'reading' || x.audio?.status === 'ready'),
);
const GATES = {
  1: { exam: 'topik-i', grade: 1, L: ['TI-L-01', 'TI-L-05', 'TI-L-07', 'TI-L-11'], R: ['TI-R-31', 'TI-R-40', 'TI-R-43'] },
  2: { exam: 'topik-i', grade: 2, L: ['TI-L-01', 'TI-L-05', 'TI-L-07', 'TI-L-11'], R: ['TI-R-34', 'TI-R-40', 'TI-R-43', 'TI-R-57'] },
  3: { exam: 'topik-ii', grade: 3, L: ['TII-L-04', 'TII-L-09', 'TII-L-13', 'TII-L-17'], R: ['TII-R-01', 'TII-R-03', 'TII-R-05'] },
};
const TIMES = {};
const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
console.log(`읽는 빠르기 1초에 ${SPEED}글자`);
for (const [g, t] of Object.entries(GATES)) {
  const of = side => pool.filter(x => x.exam === t.exam && x.targetGrade === t.grade && t[side].includes(x.officialType)).map(secondsOf);
  TIMES[g] = { L: of('L'), R: of('R') };
  console.log(`단계 ${g}: 듣기 ${TIMES[g].L.length}개 평균 ${avg(TIMES[g].L).toFixed(0)}초, 읽기 ${TIMES[g].R.length}개 평균 ${avg(TIMES[g].R).toFixed(0)}초`);
}

// 맞힐 확률: 아는 몫 θ, 모르는 문항은 넷 가운데 하나를 골라 1/4로 맞힌다
const P = theta => theta + (1 - theta) / 4;

// 정확한 셈: 통과 확률과 평균 문항 수
function exact({ n, c, early }, p) {
  const lose = n - c + 1;
  const memo = new Map();
  const f = (a, b) => {
    if (early && a === early && b === 0) return [1, 0];
    if (a >= c) return [1, 0];
    if (b >= lose) return [0, 0];
    const key = `${a},${b}`;
    if (memo.has(key)) return memo.get(key);
    const [p1, e1] = f(a + 1, b);
    const [p2, e2] = f(a, b + 1);
    const v = [p * p1 + (1 - p) * p2, 1 + p * e1 + (1 - p) * e2];
    memo.set(key, v);
    return v;
  };
  return f(0, 0);
}
const THETAS = [0.2, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
console.log('\n아는 몫 θ        ' + THETAS.map(t => t.toFixed(1).padStart(6)).join(''));
for (const [name, rule] of Object.entries(RULES)) {
  const rows = THETAS.map(t => exact(rule, P(t)));
  console.log(`${name}`);
  console.log('  통과 확률       ' + rows.map(([pp]) => `${(pp * 100).toFixed(0)}%`.padStart(6)).join(''));
  console.log('  평균 문항 수    ' + rows.map(([, e]) => e.toFixed(1).padStart(6)).join(''));
}

// 모의: 씨앗 있는 난수(mulberry32)
let seed = 20261214;
const rand = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = a => a[Math.floor(rand() * a.length)];
function gate(g, theta, rule) {
  let a = 0, b = 0, secs = 0, i = 0;
  const p = P(theta), lose = rule.n - rule.c + 1;
  for (;;) {
    secs += pick(i % 2 === 0 ? TIMES[g].L : TIMES[g].R);
    i++;
    if (rand() < p) a++;
    else b++;
    if (rule.early && a === rule.early && b === 0) return { pass: true, secs };
    if (a >= rule.c) return { pass: true, secs };
    if (b >= lose) return { pass: false, secs };
  }
}
// 통과하면 한 단계 위, 떨어지면 한 단계 아래, 한 단계는 한 번. 20분이 되면 정해지지 않은 단계는 통과하지 못한 것으로 친다.
function run(profile, rule, start, top) {
  let g = start, secs = FIXED;
  const passed = new Set(), failed = new Set();
  while (g >= 1 && g <= top && !passed.has(g) && !failed.has(g)) {
    const r = gate(g, profile[g - 1], rule);
    secs += r.secs;
    if (secs >= CAP) { failed.add(g); secs = CAP; break; }
    if (r.pass) { passed.add(g); g++; } else { failed.add(g); g--; }
  }
  let high = 0;
  for (let k = 1; k <= top; k++) if (passed.has(k)) high = k;
  const lowFail = Math.min(...failed, top + 1);
  return { secs, chapter: Math.min(high, lowFail - 1) + 1 };
}
// 가상 손님: 단계 1, 2, 3 문항의 아는 몫과 맞는 장
const PROFILES = [
  ['한글만 뗀 사람', [0.3, 0.1, 0.05], 1],
  ['1급을 마친 사람', [0.9, 0.4, 0.15], 2],
  ['2급을 마친 사람', [0.95, 0.85, 0.35], 3],
  ['3급을 마친 사람', [0.97, 0.92, 0.85], 4],
  ['1급 경계에 선 사람', [0.6, 0.3, 0.1], null],
];
const PLANS = [
  ['첫 판(단계 1~2, 단계 1부터)', 1, 2],
  ['둘째 판(단계 1~3, 단계 2부터)', 2, 3],
  ['둘째 판을 늘 단계 1부터', 1, 3],
];
for (const [label, start, top] of PLANS) {
  console.log(`\n== ${label}`);
  for (const [name, rule] of Object.entries(RULES)) {
    console.log(` [${name}]`);
    for (const [who, profile, right] of PROFILES) {
      const secs = [];
      const at = new Array(top + 2).fill(0);
      let capped = 0;
      for (let k = 0; k < RUNS; k++) {
        const r = run(profile, rule, start, top);
        secs.push(r.secs);
        at[r.chapter]++;
        if (r.secs >= CAP) capped++;
      }
      secs.sort((x, y) => x - y);
      const goal = right == null ? null : Math.min(right, top + 1); // 첫 판에서 3급, 4급은 「TOPIK II 쪽」 하나다
      const hit = goal == null ? '' : ` · 맞는 장 ${((at[goal] / RUNS) * 100).toFixed(0)}%`;
      const spread = at.slice(1).map((v, i) => `${i + 1}:${((v / RUNS) * 100).toFixed(0)}%`).join(' ');
      console.log(
        `   ${who.padEnd(10)} 평균 ${(avg(secs) / 60).toFixed(1)}분 · 95번째 ${(secs[Math.floor(RUNS * 0.95)] / 60).toFixed(1)}분 · 20분 상한 ${((capped / RUNS) * 100).toFixed(1)}%${hit} · 장 ${spread}`,
      );
    }
  }
}
