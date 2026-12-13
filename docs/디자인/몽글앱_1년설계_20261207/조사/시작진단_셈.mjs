// 미리 서울 시작 진단의 셈(설계 근거, 제품 코드가 아니다).
// 장: docs/오리진/판/261214-LIFE-miri-start-check.md 「셈」 절.
// 돌리기: node docs/디자인/몽글앱_1년설계_20261207/조사/시작진단_셈.mjs [읽는 빠르기(글자/초) 여럿, 기본 2 3 5]
// 같은 씨앗을 쓰므로 같은 은행이면 같은 숫자가 나온다.
// 판 A·B를 정하기 전의 셈이다. 사람마다 후보에서 판을 새로 뽑아(한 판 안에서는 겹치지 않게) 여러 판의 평균을 본다.
// 판 A·B가 정해지면 그 두 판으로 다시 돌린다(장의 완료 조건).
import { REVIEWED_ITEMS } from '../../../../experiences/topik-items/bank.mjs';
import { isHeldout } from '../../../../experiences/topik-items/holdout.mjs';
import { worldMap } from '../../../../experiences/synk-world-app/world-learning-map.mjs';
import supply from '../../../../experiences/korean-rhythm/supplemental.json' with { type: 'json' };

const SPEEDS = process.argv.slice(2).map(Number).filter(v => v > 0);
if (!SPEEDS.length) SPEEDS.push(2, 3, 5); // 1초에 읽는 글자 수
const GAP = 4; // 답을 고르고 넘기는 몫(초)
const FIXED = 90; // 소리 확인, 보기 문항 하나, 결과 화면 몫(초)
const CAP = 1200; // 20분 상한(초)
const RUNS = 20000;
const PER_SIDE = 5; // 한 판의 단계마다 듣기 5, 읽기 5
const NEED = 2 * PER_SIDE + 1; // 판 A·B와 두 판이 함께 쓰는 예비 하나(듣기, 읽기마다)
const CELL_FLOOR = 4; // 일반 연습에 능력과 난도 칸마다 남길 수
const TYPE_FLOOR = 2; // 일반 연습에 공식 유형마다 남길 수

// 단계 규칙: 10문항 가운데 8을 맞히면 통과, 3개를 틀리면 탈락, 처음 6개를 다 맞히면 통과
const RULES = {
  '10문항 8 통과 · 처음 6 통과': { n: 10, c: 8, early: 6 },
  '10문항 8 통과': { n: 10, c: 8, early: 0 },
  '8문항 6 통과': { n: 8, c: 6, early: 0 },
};
const RULE = RULES['10문항 8 통과 · 처음 6 통과'];
// 20분이 되면 보던 단계는 그때까지의 답으로 가른다: 5문항 이상 답했고 틀린 것이 하나 이하면 통과
const capPass = (answered, wrong) => answered >= 5 && wrong <= 1;

// 일반 연습 재고: 나의 서울 드라마 문항 묶음(tools/build-world-topik-items.mjs의 publicTopikBank)과 같은 조건으로 센다.
// 보관 문항이 아니고, AI 2중 검수를 통과했고, 듣기는 소리 파일까지 준비됐고, 능력이 지도에 있는 문항.
const practice = x =>
  x.reviewStatus === 'ai-reviewed' &&
  (x.section !== 'listening' || (x.audio?.status === 'ready' && typeof x.audio.file === 'string')) &&
  worldMap.getNode(x.skillId)?.kind === 'skill';
const open = REVIEWED_ITEMS.filter(x => !isHeldout(x) && practice(x));

// 고를 수 있는 문항: 일반 연습 재고 가운데 낱문항. 4급 문형 연습 묶음(tii-g4-*)은 뺀다.
// 리듬 보충 듣기가 같은 대화로 O/X 문항을 내는 원문(korean-rhythm/supplemental.json의 sourceItemId)도 뺀다.
// 듣기는 재생 횟수와 소리 길이가 있어야 시간을 셀 수 있으니 없으면 뺀다.
// 시작 진단 목록으로 떼어 낸 뒤에도 같은 후보를 읽도록 PUBLISHED가 아니라 검수 문항에서 고른다.
const rhythmSources = new Set(supply.items.map(i => i.sourceItemId));
const timed = x => x.section !== 'listening' || (Number.isInteger(x.audio?.plays) && Number.isFinite(x.audio?.seconds) && x.audio.seconds > 0);
const pool = open.filter(x => !String(x.batch).startsWith('tii-g4-') && !x.set);
const GATES = {
  1: { exam: 'topik-i', grade: 1, L: ['TI-L-01', 'TI-L-05', 'TI-L-07', 'TI-L-11'], R: ['TI-R-31', 'TI-R-40', 'TI-R-43'] },
  2: { exam: 'topik-i', grade: 2, L: ['TI-L-01', 'TI-L-05', 'TI-L-07', 'TI-L-11'], R: ['TI-R-34', 'TI-R-40', 'TI-R-43', 'TI-R-57'] },
  3: { exam: 'topik-ii', grade: 3, L: ['TII-L-04', 'TII-L-09', 'TII-L-13', 'TII-L-17'], R: ['TII-R-01', 'TII-R-03', 'TII-R-05'] },
};
const CAND = {};
const dropped = { rhythm: 0, untimed: 0 };
for (const [g, t] of Object.entries(GATES)) {
  CAND[g] = {};
  for (const side of ['L', 'R']) {
    const list = pool
      .filter(x => x.exam === t.exam && x.targetGrade === t.grade && t[side].includes(x.officialType))
      .filter(x => {
        if (rhythmSources.has(x.id)) return dropped.rhythm++, false;
        if (!timed(x)) return dropped.untimed++, false;
        return true;
      });
    if (list.length < PER_SIDE) throw new Error(`단계 ${g} ${side === 'L' ? '듣기' : '읽기'} 후보가 ${list.length}개라 판 하나(${PER_SIDE}개)를 채우지 못한다`);
    CAND[g][side] = list;
  }
}
const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
// 정렬한 값의 95번째 백분위(가장 가까운 순위): 2만 명이면 19,000번째
const q95 = sorted => sorted[Math.ceil(sorted.length * 0.95) - 1];

// 재고와 바닥: 일반 연습에 칸과 유형마다 바닥을 남기고 단계마다 몇 개를 뗄 수 있는가
// 바닥은 4급 문형 연습 묶음(tii-g4-*)을 빼고 센다. 그 묶음은 4급 문형마다 연습 2개 이상을 지키는 몫이라 일반 연습 칸을 대신하지 않는다.
const cellOf = x => `${x.exam} ${x.skillId} d${x.difficulty}`;
const typeOf = x => `${x.exam} ${x.officialType} ${x.targetGrade}`;
const total = (key, val) => open.filter(x => !String(x.batch).startsWith('tii-g4-') && key(x) === val).length;
// 단계와 듣기·읽기 묶음끼리 칸이나 유형이 겹치면 묶음마다 따로 셀 수 없으니 멈춘다.
const owner = new Map();
for (const g of Object.keys(GATES))
  for (const side of ['L', 'R'])
    for (const x of CAND[g][side])
      for (const k of [`칸 ${cellOf(x)}`, `유형 ${typeOf(x)}`]) {
        const me = `단계 ${g} ${side === 'L' ? '듣기' : '읽기'}`, o = owner.get(k);
        if (o && o !== me) throw new Error(`${k}이(가) ${o}와 ${me}에 함께 있어 묶음마다 따로 셀 수 없다`);
        owner.set(k, me);
      }
// 칸과 유형마다 바닥을 지키며 뗄 수 있는 가장 많은 수. 최대 흐름(원천 → 칸 → 유형 → 끝)이라 문항 순서와 상관없다.
function maxTake(list) {
  const cells = [...new Set(list.map(cellOf))], types = [...new Set(list.map(typeOf))];
  const N = 2 + cells.length + types.length, S = 0, T = N - 1, ty = j => 1 + cells.length + j;
  const cap = Array.from({ length: N }, () => new Array(N).fill(0));
  cells.forEach((c, i) => (cap[S][1 + i] = Math.max(0, total(cellOf, c) - CELL_FLOOR)));
  types.forEach((t, j) => (cap[ty(j)][T] = Math.max(0, total(typeOf, t) - TYPE_FLOOR)));
  for (const x of list) cap[1 + cells.indexOf(cellOf(x))][ty(types.indexOf(typeOf(x)))]++;
  let flow = 0;
  for (;;) {
    const prev = new Array(N).fill(-1);
    prev[S] = S;
    const q = [S];
    while (q.length && prev[T] < 0) {
      const u = q.shift();
      for (let v = 0; v < N; v++) if (prev[v] < 0 && cap[u][v] > 0) (prev[v] = u), q.push(v);
    }
    if (prev[T] < 0) return flow;
    let f = Infinity;
    for (let v = T; v !== S; v = prev[v]) f = Math.min(f, cap[prev[v]][v]);
    for (let v = T; v !== S; v = prev[v]) (cap[prev[v]][v] -= f), (cap[v][prev[v]] += f);
    flow += f;
  }
}
console.log(`재고(칸마다 ${CELL_FLOOR}개, 유형마다 ${TYPE_FLOOR}개를 일반 연습에 남길 때, 단계와 듣기·읽기마다 ${NEED}개가 필요)`);
console.log(`  후보에서 뺀 것: 리듬 보충 듣기의 원문 ${dropped.rhythm}개, 소리 길이가 없는 듣기 ${dropped.untimed}개`);
for (const g of Object.keys(GATES)) {
  const row = ['L', 'R'].map(side => {
    const take = maxTake(CAND[g][side]);
    return `${side === 'L' ? '듣기' : '읽기'} 후보 ${CAND[g][side].length} · 뗄 수 있음 ${take}${take < NEED ? ` · 모자람 ${NEED - take}` : ''}`;
  });
  console.log(`  단계 ${g}: ${row.join(' | ')}`);
}

// 맞힐 확률: 아는 몫 θ, 모르는 문항은 넷 가운데 하나를 골라 1/4로 맞힌다
const P = theta => theta + (1 - theta) / 4;

// 정확한 셈: 통과 확률과 평균 문항 수(읽는 빠르기와 상관없다)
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
// 겹치지 않게 k개 뽑기
const sample = (a, k) => {
  if (a.length < k) throw new Error(`후보 ${a.length}개에서 ${k}개를 뽑을 수 없다`);
  const c = a.slice();
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rand() * (c.length - i));
    [c[i], c[j]] = [c[j], c[i]];
  }
  return c.slice(0, k);
};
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
  ['둘째 판(단계 1~3, 단계 2부터: 시작 물음을 건너뛰었거나 「짧은 대화와 글」을 고름)', 2, 3],
  ['둘째 판(단계 1~3, 단계 1부터: 「한글을 읽기 시작했어요」를 고름)', 1, 3],
];
// 장: 1급 장 1, 2급 장 2, 3급 장 3, 4급 장 4. 첫 판에서 단계 2를 통과하면 3(「TOPIK II 쪽 장」 알림)이다.
// 장을 정한 단계는 장과 같은 번호의 단계다(2급 장이면 단계 2). 4급 장에는 그런 단계가 없다.
const chapterOf = (passed, failed, top) => {
  let high = 0;
  for (let k = 1; k <= top; k++) if (passed.has(k)) high = k;
  const lowFail = Math.min(...failed, top + 1);
  return Math.min(high, lowFail - 1) + 1;
};
// 단계 하나를 문항 줄로 본다: 통과면 true
function gate(p, n = Infinity) {
  let a = 0, b = 0, i = 0;
  for (;;) {
    if (i++ >= n) throw new Error('판 문항이 모자란다');
    if (rand() < p) a++;
    else b++;
    if (RULE.early && a === RULE.early && b === 0) return true;
    if (a >= RULE.c) return true;
    if (b >= RULE.n - RULE.c + 1) return false;
  }
}
function run(profile, start, top, secondsOf) {
  // 판을 새로 뽑는다: 단계마다 듣기 5, 읽기 5를 번갈아
  const form = {};
  for (const g of Object.keys(GATES)) {
    const L = sample(CAND[g].L, PER_SIDE), R = sample(CAND[g].R, PER_SIDE);
    form[g] = L.flatMap((x, i) => [x, R[i]]);
  }
  // 상한 없이 끝까지 본 길을 먼저 만든다
  const steps = []; // { g, ok, t, x }
  const passed = new Set(), failed = new Set();
  let g = start;
  while (g >= 1 && g <= top && !passed.has(g) && !failed.has(g)) {
    const p = P(profile[g - 1]);
    let a = 0, b = 0, i = 0, pass = null;
    while (pass == null) {
      const x = form[g][i++];
      const ok = rand() < p;
      steps.push({ g, ok, t: secondsOf(x), x });
      if (ok) a++;
      else b++;
      if (RULE.early && a === RULE.early && b === 0) pass = true;
      else if (a >= RULE.c) pass = true;
      else if (b >= RULE.n - RULE.c + 1) pass = false;
    }
    if (pass) { passed.add(g); g++; } else { failed.add(g); g--; }
  }
  const full = FIXED + steps.reduce((s, x) => s + x.t, 0);
  if (full <= CAP) { const c = chapterOf(passed, failed, top); return { full, chapter: c, after: c, capped: false, offered: false }; }
  // 상한: 끝내지 못한 문항부터 세지 않는다. 끝난 단계는 그대로, 보던 단계는 그때까지의 답으로 가른다
  const P2 = new Set(), F2 = new Set(), failedBeforeCap = new Set(), seen = new Set();
  const settle = k => { if (passed.has(k)) P2.add(k); else (F2.add(k), failedBeforeCap.add(k)); };
  let secs = FIXED, cur = null, ans = 0, wrong = 0;
  for (const s of steps) {
    // 단계가 바뀌었으면 먼저 넘어간다: 상한에 걸린 문항이 새 단계의 첫 문항이면 보던 단계는 새 단계다
    if (s.g !== cur) {
      if (cur != null) settle(cur);
      cur = s.g; ans = 0; wrong = 0;
    }
    seen.add(s.x.id); // 화면에 나온 문항은 답하지 않았어도 본 것이다
    if (secs + s.t > CAP) break;
    secs += s.t;
    ans++;
    if (!s.ok) wrong++;
  }
  // 마지막으로 보던 단계가 이미 끝났는지(마지막 문항까지 들어왔는지) 본다
  if (cur != null) {
    if (steps.filter(s => s.g === cur).length === ans) settle(cur);
    else (capPass(ans, wrong) ? P2 : F2).add(cur);
  }
  // 닿지 못한 단계 가운데 시작 단계보다 아래는 시작 물음의 답을 믿어 통과로, 위는 통과하지 못한 것으로 본다.
  for (let k = 1; k < start; k++) if (!P2.has(k) && !F2.has(k)) P2.add(k);
  const chapter = chapterOf(P2, F2, top);
  // 이어 보기: 장을 정한 단계가 상한 때문에 통과하지 못했을 때(보던 단계가 조건에 못 미쳤거나 닿지 못함)만 권한다.
  // 그 단계를 아직 보지 않은 문항으로 한 번 더 보고, 통과하면 한 장 위다. 상한 전에 떨어진 단계나 4급 장에는 없다.
  let after = chapter, offered = false;
  if (chapter <= top && !failedBeforeCap.has(chapter)) {
    offered = true;
    const L = sample(CAND[chapter].L.filter(x => !seen.has(x.id)), PER_SIDE);
    const R = sample(CAND[chapter].R.filter(x => !seen.has(x.id)), PER_SIDE);
    if (gate(P(profile[chapter - 1]), L.length + R.length)) after = chapter + 1;
  }
  return { full, chapter, after, capped: true, offered };
}

const pct = (n, d) => (d ? `${((n / d) * 100).toFixed(0)}%` : '-');
for (const SPEED of SPEEDS) {
  const text = x => [x.passage || '', x.question || '', ...(x.choices || [])].join('').length;
  const askText = x => [x.question || '', ...(x.choices || [])].join('').length;
  const secondsOf = x =>
    x.section === 'listening' ? x.audio.plays * x.audio.seconds + askText(x) / SPEED + GAP : text(x) / SPEED + GAP;
  console.log(`\n### 읽는 빠르기 1초에 ${SPEED}글자`);
  for (const g of Object.keys(GATES))
    console.log(`단계 ${g}: 듣기 평균 ${avg(CAND[g].L.map(secondsOf)).toFixed(0)}초, 읽기 평균 ${avg(CAND[g].R.map(secondsOf)).toFixed(0)}초`);
  for (const [label, start, top] of PLANS) {
    console.log(`== ${label}`);
    for (const [who, profile, right] of PROFILES) {
      const secs = [], fulls = [];
      const at = new Array(top + 2).fill(0), at2 = new Array(top + 2).fill(0);
      let capped = 0, offered = 0, cappedHit = 0, cappedHit2 = 0;
      const goal = right == null ? null : Math.min(right, top + 1); // 첫 판에서 3급, 4급은 「TOPIK II 쪽」 하나다
      for (let k = 0; k < RUNS; k++) {
        const r = run(profile, start, top, secondsOf);
        secs.push(r.capped ? CAP : r.full);
        fulls.push(r.full);
        at[r.chapter]++;
        at2[r.after]++;
        if (r.capped) {
          capped++;
          if (r.offered) offered++;
          if (r.chapter === goal) cappedHit++;
          if (r.after === goal) cappedHit2++;
        }
      }
      fulls.sort((x, y) => x - y);
      const hit = goal == null ? '' : ` · 맞는 장 ${pct(at[goal], RUNS)}${capped ? `(이어 보기 뒤 ${pct(at2[goal], RUNS)})` : ''}`;
      const capLine = capped
        ? ` · 상한에 걸린 사람 가운데 이어 보기를 권한 몫 ${pct(offered, capped)}${goal == null ? '' : `, 맞는 장 ${pct(cappedHit, capped)} → 이어 보기 뒤 ${pct(cappedHit2, capped)}`}`
        : '';
      const spread = at.slice(1).map((v, i) => `${i + 1}:${pct(v, RUNS)}`).join(' ');
      console.log(
        `   ${who.padEnd(10)} 평균 ${(avg(secs) / 60).toFixed(1)}분 · 상한 없이 95번째 ${(q95(fulls) / 60).toFixed(1)}분 · 상한에 걸림 ${((capped / RUNS) * 100).toFixed(1)}%${hit} · 장 ${spread}${capLine}`,
      );
    }
  }
}
