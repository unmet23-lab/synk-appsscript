'use strict';

/* 복사해 두신 글이 받은 문의인지 가리는 점수표를 배운다(2026-12-24).
     node desktop/tools/solio-copy-learn.cjs            글 묶음으로 배워 src/solio-copy-model.json에 적고, 열 겹으로 나눠 잰 결과를 보인다
     node desktop/tools/solio-copy-learn.cjs --miss     틀린 글까지 보인다. 비슷한 글을 지어 묶음에 더할 때 본다
     node desktop/tools/solio-copy-learn.cjs --check    적혀 있는 점수표가 지금의 글 묶음과 표시, 배우는 설정에서 나온 그대로인지만 본다
   글 묶음(tests/fixtures/solio-copy-texts.json)은 모두 지어낸 글이다. 진짜 손님의 글을 넣지 않는다.
   시험지(tests/fixtures/solio-copy-exam.json)는 배우는 데도, 문턱을 고르는 데도 쓰지 않는다. 처음 보는 글에 얼마나 맞는지는 시험지가 말해 준다(tests/solio-copy-read.test.cjs).
   방법은 로지스틱 회귀다: 글의 토막과 표시마다 무게 하나를 배운다. 난수를 쓰지 않아 같은 글에서는 늘 같은 표가 나온다 */
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');

const TEXTS = path.join(__dirname, '../tests/fixtures/solio-copy-texts.json'), MODEL = path.join(__dirname, '../src/solio-copy-model.json');
const MIN = 3, L2 = 0.0001, STEPS = 400, RATE = 2, FOLDS = 10, KEEP = 0.92;
const mark = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
/* 글마다 배우는 데 쓰는 것(토막과 표시) */
function rowsOf(set) {
  const { readText } = require('../src/solio-copy-read.cjs');
  return [...set.ask.map(text => ({ text, y: 1 })), ...set.not.map(text => ({ text, y: 0 }))].map(r => ({ ...r, ...readText(r.text) }));
}
/* 배우는 데 들어간 것 모두의 지문과, 배워서 나온 것의 지문. 글이나 표시, 설정을 고치고 다시 배우지 않았거나 점수표를 손으로 고쳤으면 어긋난다.
   나온 것의 지문에는 들어간 것의 지문도 넣는다. 서로 다른 때 배운 것을 한 파일에 섞으면 여기서 걸린다 */
const hashOf = (set, rows = rowsOf(set)) => mark([[MIN, L2, STEPS, RATE, FOLDS, KEEP, require('../src/solio-copy-read.cjs').MARK], rows.map(r => [r.y, r.text, r.marks, r.pieces])]);
const sumOf = ({ v, from, cut, bias, marks, w }) => mark([v, from, cut, bias, marks, w]);

/* 앞선 걸음을 되짚는 경사 하강이다. 세 글보다 적게 나온 토막은 그 글만의 것이라 버리고, 두 갈래의 글 수가 달라도 한쪽으로 기울지 않게 무게를 준다 */
function fit(rows, MARK) {
  const seen = new Map(), at = new Map();
  for (const r of rows) for (const p of [...r.pieces, ...r.marks.map(k => '\n' + k)]) seen.set(p, (seen.get(p) || 0) + 1);
  for (const p of [...seen.keys()].sort()) if (seen.get(p) >= MIN) at.set(p, at.size);
  const X = rows.map(r => {
    const a = r.pieces.map(p => at.get(p)).filter(i => i !== undefined), m = r.marks.map(k => at.get('\n' + k)).filter(i => i !== undefined);
    return { ids: Int32Array.from([...a, ...m]), v: Float64Array.from([...a.map(() => 1 / Math.sqrt(a.length)), ...m.map(() => MARK)]), y: r.y };
  });
  const N = X.length, ones = X.filter(r => r.y).length, c = [N / 2 / (N - ones), N / 2 / ones], d = at.size, z = new Float64Array(d), g = new Float64Array(d);
  let w = new Float64Array(d), b = 0, zb = 0, t = 1;
  for (let k = 0; k < STEPS; k++) {
    let gb = 0;
    g.fill(0);
    for (const { ids, v, y } of X) {
      let s = zb;
      for (let j = 0; j < ids.length; j++) s += z[ids[j]] * v[j];
      const e = (1 / (1 + Math.exp(-s)) - y) * c[y] / N;
      gb += e;
      for (let j = 0; j < ids.length; j++) g[ids[j]] += e * v[j];
    }
    const next = new Float64Array(d), nb = zb - gb, nt = (1 + Math.sqrt(1 + 4 * t * t)) / 2, m = (t - 1) / nt;
    for (let i = 0; i < d; i++) { next[i] = z[i] - RATE * (g[i] + L2 * z[i]); z[i] = next[i] + m * (next[i] - w[i]); }
    zb = nb + m * (nb - b);
    w = next; b = nb; t = nt;
  }
  const out = { bias: Math.round(b * 100) / 100, marks: {}, w: {} };
  for (const [p, i] of at) { const n = Math.round(w[i] * 100); if (n) (p[0] === '\n' ? out.marks[p.slice(1)] = n : out.w[p] = n); }
  return out;
}
/* 문턱은 아닌 글을 이만큼(KEEP) 거르는 가장 낮은 자리다. 묶음의 아닌 글은 절반이 일부러 헷갈리게 지은 것이라, 실제로 복사하시는 글에서는 훨씬 더 걸러진다 */
function cutOf(held) {
  const not = held.filter(r => !r.y).map(r => r.s).sort((a, b) => a - b);
  return Math.round((not[Math.ceil(not.length * KEEP) - 1] + 0.005) * 100) / 100;
}
const rate = (held, cut) => ({ ask: held.filter(r => r.y && r.s > cut).length, asks: held.filter(r => r.y).length, not: held.filter(r => !r.y && r.s <= cut).length, nots: held.filter(r => !r.y).length });

function learn(set) {
  const { createCopyReader, MARK } = require('../src/solio-copy-read.cjs'), rows = rowsOf(set), held = [];
  // 글을 열로 나눠 아홉으로 배우고 나머지 하나를 잰다. 문턱은 이렇게 처음 보는 글로 잰 점수에서만 고른다
  for (let k = 0; k < FOLDS; k++) {
    const { score } = createCopyReader({ cut: 0, ...fit(rows.filter((_, i) => i % FOLDS !== k), MARK) });
    rows.forEach((r, i) => { if (i % FOLDS === k) held.push({ text: r.text, y: r.y, s: score(r.text) }); });
  }
  const cut = cutOf(held), from = hashOf(set, rows), made = { cut, ...fit(rows, MARK) };
  return { model: { v: 1, from, sum: sumOf({ v: 1, from, ...made }), ...made }, held, cut };
}

module.exports = { learn, hashOf, sumOf, rate, TEXTS, MODEL };

if (require.main === module) {
  const set = JSON.parse(fs.readFileSync(TEXTS, 'utf8'));
  if (process.argv.includes('--check')) {
    const model = JSON.parse(fs.readFileSync(MODEL, 'utf8')), same = model.v === 1 && model.from === hashOf(set) && model.sum === sumOf(model);
    console.log(same ? '점수표가 지금의 글 묶음과 표시, 설정에서 배운 그대로입니다.' : '글 묶음이나 표시, 설정, 점수표가 달라졌습니다. node desktop/tools/solio-copy-learn.cjs로 다시 배우게 해 주세요.');
    process.exitCode = same ? 0 : 1;
  } else {
    if (!fs.existsSync(MODEL)) fs.writeFileSync(MODEL, '{"v":1,"from":"","cut":0,"bias":0,"marks":{},"w":{}}\n');
    const { model, held, cut } = learn(set), r = rate(held, cut);
    fs.writeFileSync(MODEL, JSON.stringify(model).replace(',"marks":{', ',\n"marks":{').replace(',"w":{', ',\n"w":{') + '\n');
    console.log(`토막 ${Object.keys(model.w).length}개, 문턱 ${cut}. 열 겹으로 나눠 재면 받은 문의 ${r.ask}/${r.asks}, 그 밖의 글 ${r.not}/${r.nots}`);
    if (process.argv.includes('--miss')) for (const x of held.filter(x => (x.s > cut) !== !!x.y).sort((a, b) => b.s - a.s)) console.log(`${x.y ? '놓침' : '잘못 넣음'} ${x.s.toFixed(2)} ${x.text.replace(/\n/g, ' / ').slice(0, 160)}`);
  }
}
