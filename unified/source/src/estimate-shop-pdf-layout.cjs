'use strict';

const T = {
  title: '견적서',
  preview: '견적 미리보기',
  shop: '가게명',
  date: '저장일',
  number: '제작 번호',
  pickup: '픽업 예정',
  menu: '메뉴',
  size: '크기',
  count: '수량',
  base: '기본가(개당)',
  option: '선택 옵션(개당)',
  lettering: '레터링 추가(개당)',
  letters: '글자 수',
  free: '기본 포함',
  per: '초과 글자당',
  unit: '1개 가격',
  total: '견적 합계',
  account: '입금 계좌',
  memo: '안내 메모',
  won: '원',
  pieces: '개',
  chars: '자',
};

const WIDTH = 669;
const LIMIT = 1040;
const MM = 96 / 25.4;

const SCALES = [
  { top: 20, bottom: 18, title: 56, logo: 88, shop: 28, total: 56, spec: 22, text: 17, label: 15, row: 16, gap: 32, sub: 9, unit: 30, wrap: 'keep-all' },
  { top: 18, bottom: 16, title: 48, logo: 76, shop: 24, total: 54, spec: 20, text: 16, label: 14, row: 12, gap: 24, sub: 7, unit: 26, wrap: 'keep-all' },
  { top: 15, bottom: 13, title: 42, logo: 64, shop: 21, total: 50, spec: 18, text: 15, label: 13, row: 9, gap: 16, sub: 4, unit: 23, wrap: 'keep-all' },
  { top: 10, bottom: 10, title: 34, logo: 48, shop: 18, total: 44, spec: 16, text: 13, label: 12, row: 6, gap: 9, sub: 2, unit: 20, wrap: 'normal' },
];

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

function comma(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function won(value) {
  return esc(comma(value)) + T.won;
}

function lines(text, size, width) {
  return String(text || '')
    .split(/\r\n|\r|\n/)
    .reduce((sum, part) => sum + Math.max(1, Math.ceil((Array.from(part).length * size) / (width * 0.88))), 0);
}

function estimateHeight(s, v) {
  const line = s.text * 1.5;
  const row = line + s.row * 2 + 1;
  let h = (s.top + s.bottom) * MM;

  h += Math.max(s.title * 1.2, v.logo ? s.logo : 0) + s.gap;

  const shopWidth = WIDTH - 32 - s.text * 15.5;
  h += Math.max(line + 4 + lines(v.shop, s.shop, shopWidth) * s.shop * 1.3, v.metaRows * (line + 4)) + s.gap;

  h += s.total * 1.15 + s.gap * 2 + 2;

  const specLines = Math.max(lines(v.flavor, s.spec, 320), lines(v.size, s.spec, 210));
  h += s.label * 1.5 + 4 + specLines * s.spec * 1.35 + s.gap * 2;

  h += row;

  if (v.extras.length) {
    const columns = v.two ? 2 : 1;
    const nameWidth = (v.two ? (WIDTH - 32) / 2 : WIDTH) - s.text * 6.6 - 12;
    h += row + s.row;
    for (let i = 0; i < v.extras.length; i += columns) {
      const most = Math.max(...v.extras.slice(i, i + columns).map((x) => lines(x.name, s.text, nameWidth)));
      h += most * s.text * 1.35 + s.sub * 2 + 1;
    }
  }

  if (v.lettering) h += row + s.text * 1.35 + s.sub * 2 + 1 + s.row;

  h += s.unit * 1.3 + s.row * 2 + 1;

  const footWidth = WIDTH - s.text * 6 - 16;
  if (v.account || v.memo) h += s.gap + 1;
  if (v.account) h += lines(v.account, s.text, footWidth) * line + s.row * 2;
  if (v.memo) h += lines(v.memo, s.text, footWidth) * line + s.row * 2;

  return h;
}

function css(s, font) {
  return `@font-face{font-family:SUIT;src:url("data:font/woff2;base64,${font}") format("woff2");font-weight:100 900}
@page{size:A4;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{margin:0;background:#fff}
body{color:#0a0a0a;font-family:SUIT,sans-serif;font-size:${s.text}px;font-weight:400;line-height:1.5;font-variant-numeric:tabular-nums;word-break:${s.wrap};overflow-wrap:anywhere;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{display:flex;flex-direction:column;width:209mm;min-height:294mm;padding:${s.top}mm 16mm ${s.bottom}mm}
ul{list-style:none}
.amount{flex:none;white-space:nowrap;text-align:right}
.text{white-space:pre-wrap}
.top{display:flex;justify-content:space-between;align-items:center;gap:32px;padding-bottom:${s.gap}px}
.top h1{flex:none;font-size:${s.title}px;font-weight:800;line-height:1.2;letter-spacing:-0.04em;white-space:nowrap}
.top img{display:block;width:auto;height:auto;max-width:64mm;max-height:${s.logo}px}
.meta{display:flex;justify-content:space-between;align-items:flex-start;gap:32px;padding-bottom:${s.gap}px}
.shop{flex:1 1 0;min-width:0}
.shop p:first-child{color:#555}
.shop .text{margin-top:4px;font-size:${s.shop}px;font-weight:700;line-height:1.3;letter-spacing:-0.02em}
.facts{flex:none;white-space:nowrap}
.facts div{display:flex;justify-content:space-between;gap:20px;padding-bottom:4px}
.facts dt{color:#555}
.facts dd{font-weight:600;text-align:right}
.total{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:${s.gap}px 0;border-top:1px solid #0a0a0a;border-bottom:1px solid #0a0a0a}
.total p{flex:none;font-size:${s.text + 1}px;font-weight:700;white-space:nowrap}
.total strong{font-size:${s.total}px;font-weight:800;line-height:1.15;letter-spacing:-0.03em}
.spec{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr) auto;gap:28px;padding:${s.gap}px 0}
.spec dt{color:#555;font-size:${s.label}px}
.spec dd{margin-top:4px;font-size:${s.spec}px;font-weight:700;line-height:1.35;letter-spacing:-0.01em}
.spec div:last-child{text-align:right;white-space:nowrap}
.group{border-top:1px solid #b8b8b8}
.detailed{padding-bottom:${s.row}px}
.row{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:${s.row}px 0}
.row span:first-child{font-weight:600}
.row .amount{font-weight:700}
.extras{display:grid;grid-template-columns:minmax(0,1fr);column-gap:32px;color:#444;line-height:1.35}
.extras.two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.extras li{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:${s.sub}px 0;border-top:1px solid #e2e2e2}
.extras li span:first-child{flex:1 1 0;min-width:0}
.lettering{display:flex;flex-wrap:wrap;column-gap:32px;padding:${s.sub}px 0;border-top:1px solid #e2e2e2;color:#444;line-height:1.35}
.lettering div{display:flex;gap:8px;white-space:nowrap}
.lettering dd{color:#0a0a0a;font-weight:600}
.unit{border-top:1px solid #0a0a0a}
.unit span:first-child{font-weight:700}
.unit .amount{font-size:${s.unit}px;font-weight:800;line-height:1.3;letter-spacing:-0.02em}
.foot{margin-top:auto;padding-top:${s.gap}px}
.foot dl{border-top:1px solid #0a0a0a}
.foot div{display:grid;grid-template-columns:6em minmax(0,1fr);column-gap:16px;padding:${s.row}px 0}
.foot div+div{border-top:1px solid #e2e2e2}
.foot dt{color:#555}
.foot .pay{font-weight:700}`;
}

function fact(label, value) {
  return `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
}

function html({ shop, account, memo, logo, date, number, pickup, estimate, font }) {
  const e = estimate;
  const extras = e.extras || [];
  const preview = number === null || number === undefined;
  const two = extras.length > 4;
  const lettering = !(Number(e.letters) === 0 && Number(e.letterWon) === 0);

  const facts = [fact(T.date, date)];
  if (!preview) {
    facts.push(fact(T.number, number));
    if (pickup) facts.push(fact(T.pickup, pickup));
  }

  const view = {
    shop,
    account,
    memo,
    logo,
    extras,
    two,
    lettering,
    flavor: e.flavor,
    size: e.size,
    metaRows: facts.length,
  };
  const scale = SCALES.find((s) => estimateHeight(s, view) <= LIMIT) || SCALES[SCALES.length - 1];

  const logoHtml = logo ? `<img src="${esc(logo)}" alt="">` : '';

  const optionHtml = extras.length
    ? `<div class="group detailed">
<div class="row"><span>${T.option}</span><span class="amount">${won(e.optionWon)}</span></div>
<ul class="extras${two ? ' two' : ''}">${extras
        .map((x) => `<li><span class="text">${esc(x.name)}</span><span class="amount">${won(x.price)}</span></li>`)
        .join('')}</ul>
</div>`
    : '';

  const letteringHtml = lettering
    ? `<div class="group detailed">
<div class="row"><span>${T.lettering}</span><span class="amount">${won(e.letterWon)}</span></div>
<dl class="lettering"><div><dt>${T.letters}</dt><dd>${esc(comma(e.letters))}${T.chars}</dd></div><div><dt>${T.free}</dt><dd>${esc(comma(e.free))}${T.chars}</dd></div><div><dt>${T.per}</dt><dd>${won(e.per)}</dd></div></dl>
</div>`
    : '';

  const footRows =
    (account ? `<div><dt>${T.account}</dt><dd class="text pay">${esc(account)}</dd></div>` : '') +
    (memo ? `<div><dt>${T.memo}</dt><dd class="text">${esc(memo)}</dd></div>` : '');
  const footHtml = footRows ? `<footer class="foot"><dl>${footRows}</dl></footer>` : '';

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<title>${T.title}</title>
<style>${css(scale, font)}</style>
</head>
<body>
<main>
<header class="top"><h1>${preview ? T.preview : T.title}</h1>${logoHtml}</header>
<section class="meta">
<div class="shop"><p>${T.shop}</p><p class="text">${esc(shop)}</p></div>
<dl class="facts">${facts.join('')}</dl>
</section>
<section class="total"><p>${T.total}</p><strong class="amount">${won(e.totalWon)}</strong></section>
<dl class="spec">
<div><dt>${T.menu}</dt><dd class="text">${esc(e.flavor)}</dd></div>
<div><dt>${T.size}</dt><dd class="text">${esc(e.size)}</dd></div>
<div><dt>${T.count}</dt><dd>${esc(comma(e.count))}${T.pieces}</dd></div>
</dl>
<section>
<div class="group"><div class="row"><span>${T.base}</span><span class="amount">${won(e.base)}</span></div></div>
${optionHtml}
${letteringHtml}
<div class="row unit"><span>${T.unit}</span><span class="amount">${won(e.unitWon)}</span></div>
</section>
${footHtml}
</main>
</body>
</html>`;
}

module.exports = { html };
