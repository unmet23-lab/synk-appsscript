'use strict';
// 큰 한 줄이 정한 폭을 정확히 채우도록 글자의 실제 잉크 폭을 잰다. 결과는 맞춤.json(글자 크기 1 기준). 문구.json의 큰말을 바꾸면 다시 부른다.
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const { chromium } = require(path.join(__dirname, '../../../../node_modules/playwright'));
const T = JSON.parse(fs.readFileSync(path.join(__dirname, '문구.json'), 'utf8')), 자간 = -0.055, 표 = {};
for (const [k, v] of Object.entries(T)) if (v.큰말) 표[k] = [[v.큰말[0] + (v.붙임 ? '' : ' '), 300], [v.큰말[1], 800]];
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await b.newPage(), f = path.join(__dirname, '_재기.html');
    fs.writeFileSync(f, `<!doctype html><meta charset=utf-8><style>@font-face{font-family:'Inter Tight';src:url('글꼴/InterTight-라틴.woff2') format('woff2');font-weight:100 900}@font-face{font-family:'SUIT';src:url('../../../브랜드_폰트/SUIT/SUIT-Variable.woff2') format('woff2');font-weight:100 900}</style><p style="font:300 20px 'Inter Tight','SUIT'">가A1</p><p style="font:800 20px 'Inter Tight','SUIT'">가A1</p>`);
    await p.goto(pathToFileURL(f).href); await p.evaluate(() => document.fonts.ready);
    const r = await p.evaluate(({ 표, 자간 }) => {
      const c = document.createElement('canvas').getContext('2d'), S = 400, out = {};
      for (const [k, 부] of Object.entries(표)) {
        let x = 0, l = 1e9, rr = -1e9, up = 0, dn = 0;
        for (const [t, w] of 부) { c.font = `${w} ${S}px 'Inter Tight','SUIT'`; c.letterSpacing = (자간 * S) + 'px'; c.wordSpacing = (.07 * S) + 'px'; const m = c.measureText(t); l = Math.min(l, x - m.actualBoundingBoxLeft); rr = Math.max(rr, x + m.actualBoundingBoxRight); up = Math.max(up, m.actualBoundingBoxAscent); dn = Math.max(dn, m.actualBoundingBoxDescent); x += m.width; }
        out[k] = { 부, 왼: l / S, 폭: (rr - l) / S, 위: up / S, 아래: dn / S };
      }
      return out;
    }, { 표, 자간 });
    fs.writeFileSync(path.join(__dirname, '맞춤.json'), JSON.stringify(r, null, 1)); fs.unlinkSync(f);
    for (const [k, v] of Object.entries(r)) console.log(k, v.부.map((x) => x[0]).join('|'), '640px에 맞춘 크기', (640 / v.폭).toFixed(1), '글자 높이', ((v.위 + v.아래) * 640 / v.폭).toFixed(0));
  } finally { await b.close(); }
})();
