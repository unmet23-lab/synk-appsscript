// 긴 말을 여러 줄로 세울 때 어디서 꺾는가. 한 덩이로 읽히는 말(빼 주시는 게, 두 개만, 안 매운데요)은 갈라놓지 않는다.
// 줄이 꺾인 자리가 곧 말의 토막이라, 처음 듣는 사람도 어디까지가 한 뜻인지 눈으로 따라온다

const COUNT = /^(한|두|세|네|다섯|여섯|일곱|여덟|이십|몇)$/, BEFORE = /^(안|못|잘|더|덜|다|딱|꼭|좀|막|왜|박|그|제|저|이|한|바로|매운|다른|이렇게|조금도|하나도|사람|혼자)$/, NEAR = /^(많이|조금|따로|같이|그냥|깜짝|처음|절반만|하나만|이제|옆자리|내일|국제학부|오늘은|오늘도)$/;
/** 앞말에 기대는 이름: 주시는 게, 갈 거라서, 매운 걸, 많을 줄은, 끝나는 대로 */
const LEAN = /^(게|거|거라서|거니까|건데요|걸|건|것|수대로|수|줄은|줄|적|대로|대신|반면|결과|만큼|몫만큼|뻔했어요|때)$/;
/** 앞말의 뜻을 거드는 말: 넣어 주세요, 담겨 있어서, 달라고 했는데, 먹어도 되겠어요 */
const HELP = /^(주[세시실셔]|드[리릴려렸]|있|없는|돼|되|됐|보[고세]|버[리려]|같아|했|달라|나눠|싶|않)/;
const open = (w) => { const c = w.charCodeAt(w.length - 1) - 0xAC00; if (c < 0 || c > 11171 || c % 28) return false; return [0, 1, 4, 5, 6, 7, 9, 10, 14, 15].includes(Math.floor((c % 588) / 28)); };          // ㅏ ㅐ ㅓ ㅔ ㅕ ㅖ ㅘ ㅙ ㅝ ㅞ로 끝난 말

/** 두 낱말 사이를 끊으면 얼마나 어색한가. 0보다 작으면 쉬어 가는 자리이고 10이면 한 덩이다 */
export function tie(a, b) {
  if (/[,.?!…]$/.test(a)) return -4;
  if (COUNT.test(a) || LEAN.test(b) || (/야$/.test(a) && /^하/.test(b))) return 10;
  if (HELP.test(b) && (open(a) || /(라고|다고|기로|면|도|것|어서)$/.test(a))) return 10;
  if (BEFORE.test(a) || (a === '하나' && b === '더')) return 9;
  if (/^하나/.test(b) && !/[을를이가은는에다]$/.test(a)) return 8;
  if (NEAR.test(a) || /의$/.test(a)) return 7;
  if (/(니까|는데|지만|서|면|고)$/.test(a)) return -3;
  if (/^[가-힣]{1,3}[은는]$/.test(b)) return 1;          // 새 화제가 시작되기 앞은 쉬기 좋다
  if (/([은는보에]|보다|에서|한테|까지)$/.test(a)) return 3;
  if (/[을를이가]$/.test(a)) return /^(하나|한|두|세|네|따로|같이|이렇게|왜)/.test(b) ? 3 : 5;
  return 4;
}
const cost = (t) => Math.sign(t) * t * t / 25;

/**
 * 낱말의 너비(w)를 너비 room 안에 줄로 나눈다. at은 새 줄이 시작되는 낱말의 차례, c는 그 모양의 흠이다.
 * 줄 수는 적을수록 좋지만, 한 덩이를 갈라야만 하면 한 줄을 더 쓴다
 */
export function breaks(words, w, space, room) {
  const n = words.length, sum = w.reduce((a, x) => a + x, 0) + space * (n - 1), len = (i, j) => { let s = -space; for (let k = i; k < j; k++) s += w[k] + space; return s; };
  if (sum <= room) return { at: [], c: 0 };
  let least = 1, x = 0; for (let i = 0; i < n; i++) { if (x && x + space + w[i] > room) { least++; x = w[i]; } else x += (x ? space : 0) + w[i]; }
  let best = { at: [], c: Infinity }; for (let L = least; L <= Math.min(n, least + 1); L++) {
    const T = sum / L, C = [[{ c: 1.6 * (L - 1), at: [] }]]; for (let k = 1; k <= L; k++) { C[k] = []; for (let j = k; j <= n; j++) for (let i = k - 1; i < j; i++) { const p = C[k - 1][i], s = len(i, j); if (!p || s > room) continue; const c = p.c + 6 * ((s - T) / room) ** 2 + (i ? cost(tie(words[i - 1], words[i])) : 0); if (!C[k][j] || c < C[k][j].c) C[k][j] = { c, at: i ? [...p.at, i] : p.at }; } }
    const r = C[L][n]; if (r && r.c < best.c) best = r;
  }
  return best;
}

/**
 * 문장들(p: 낱말, w: 낱말의 너비, gap: 낱말 사이)을 너비 room, 높이 tall인 자리에 세운다. fs는 본디 글자 크기, lead는 줄과 줄 사이(글자 크기의 몇 배), together는 문장을 한꺼번에 세우는가다.
 * 글자를 줄이는 흠과 한 덩이를 가르는 흠을 견주어, 고른 크기의 배수 k와 문장마다의 줄 R, 함께 서는 줄 수 rows를 돌려준다
 */
export function stack(M, { fs, room, tall, lead, together = false }) {
  let best = null;
  for (let i = 0; i < 9; i++) {
    const k = 0.94 ** i, R = M.map((m) => breaks(m.p, m.w.map((x) => x * k), m.gap * k, room)), n = R.map((r) => r.at.length + 1), rows = together ? n.reduce((a, x) => a + x, 0) : Math.max(...n);
    const c = R.reduce((a, r) => a + r.c, 0) + 0.9 * i * R.length + (rows * fs * k * lead > tall + 1 ? 1e4 : 0); if (!best || c < best.c) best = { R, k, c, rows };
  }
  return best;
}
