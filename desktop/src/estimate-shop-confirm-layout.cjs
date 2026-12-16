'use strict';

// 고객에게 전달하는 주문 확인서 한 장. 허용 필드만 꺼내 쓰며 diff 등 나머지 값은 읽지 않는다.
// 확정 문구표에 없는 표기는 '과납' 하나이며 잔액이 음수일 때만 쓴다.
const WEEK = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const GUIDE = [
  '날짜와 시각, 디자인과 레터링을 다시 확인해 주세요',
  '수정은 주문하신 대화창으로 알려 주세요',
  '변경과 취소는 위 기준에 따릅니다',
];
const LIMIT = 1096; // 1120px 종이에서 남겨 두는 안전 여백까지 뺀 높이
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => s.replace(/[&<>"']/g, (c) => ESC[c]);

const text = (v) => {
  if (typeof v !== 'string' && !Number.isFinite(v)) throw new TypeError('confirm_sheet_text');
  return String(v).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() || '미확인';
};
// 레터링은 앞뒤 공백까지 원문 그대로 찍고, 공백뿐이면 만들지 않는다.
const letterText = (v) => {
  if (typeof v !== 'string' || !v.trim()) throw new TypeError('confirm_sheet_letter');
  return v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ');
};
const won = (v) => {
  if (v === null) return '미확인';
  if (!Number.isSafeInteger(v)) throw new TypeError('confirm_sheet_money');
  return `${v.toLocaleString('ko-KR')}원`;
};
const dayText = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = m && new Date(`${v}T00:00:00Z`);
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new TypeError('confirm_sheet_day');
  return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일 ${WEEK[d.getUTCDay()]}`;
};
const timeText = (v) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);
  if (!m) throw new TypeError('confirm_sheet_time');
  const h = Number(m[1]);
  const min = Number(m[2]);
  return `${h < 12 ? '오전' : '오후'} ${h > 12 ? h - 12 : h}시${min ? ` ${min}분` : ''}`;
};

// 글자 폭을 넉넉하게 어림하고 실제 줄바꿈처럼 낱말 단위로 줄 수를 센다.
const units = (s) => Array.from(s).reduce((sum, c) => {
  if (/[\p{M}\u200d]/u.test(c)) return sum;
  if (/\p{Extended_Pictographic}/u.test(c)) return sum + 1.4;
  if (/[A-Zmw@%&]/.test(c)) return sum + 0.92;
  return sum + (c.charCodeAt(0) < 128 ? 0.62 : 1);
}, 0);
const lines = (s, size, width) => {
  const max = width / size;
  let count = 1;
  let used = 0;
  for (const [i, word] of s.split(/\s/).entries()) {
    const w = units(word);
    if (used && used + 0.35 + w > max) { count += 1; used = 0; } else if (i) used += 0.35;
    used += w;
    while (used > max) { count += 1; used -= max * 0.94; }
  }
  return count;
};

const cellHeight = (k, s, width, size = 20, lh = 1.35) => k * 24.5 + lines(s, size * k, width) * size * lh * k;
const bandHeight = (k, cells) => k * 40 + Math.max(...cells.map(([s, w, size, lh]) => cellHeight(k, s, w, size, lh)));
const rowHeight = (k, s, size = 16, lh = 1.55) => k * 20 + lines(s, size * k, 522) * size * lh * k;
const extrasHeight = (k, list) => {
  let sum = k * 20;
  for (let i = 0; i < list.length; i += 3) {
    sum += k * 2 + Math.max(...list.slice(i, i + 3).map((s) => lines(s, 16 * k, 163))) * 24.8 * k;
  }
  return sum;
};
const pageHeight = (k, d) => 120
  + k * 28 + Math.max(k * 62, cellHeight(k, d.number, 132), cellHeight(k, d.seq, 132))
  + bandHeight(k, [[d.day, 350, 30, 1.25], [d.time, 288, 30, 1.25]])
  + k * 22 + cellHeight(k, d.place, 662, 24, 1.3)
  + bandHeight(k, [[d.flavor, 350], [d.size, 132], [d.count, 132]])
  + 3 + k * 40 + Math.max(k * 32 + (lines(d.total, 17 * k, 220) + lines(d.received, 17 * k, 220)) * 23.8 * k, cellHeight(k, d.balance, 319, 40, 1.15))
  + extrasHeight(k, d.extras) + rowHeight(k, '포함')
  + (d.letter === null ? 0 : rowHeight(k, d.letter, 24, 1.4))
  + rowHeight(k, d.design) + rowHeight(k, d.policy)
  + k * 36 + GUIDE.length * 21.45 * k;

const css = (font, k, air) => `
@font-face{font-family:SUIT;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900;font-display:block}
@page{size:A4;margin:0}
:root{--k:${k.toFixed(2)};--air:${air.toFixed(1)}px}
*{box-sizing:border-box;margin:0;padding:0}
html,body{margin:0;background:#fff}
body{color:#111;font:500 calc(var(--k)*16px)/1.55 SUIT,"Malgun Gothic","Segoe UI Emoji",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
ul{list-style:none}
.page{display:flex;flex-direction:column;justify-content:space-between;width:100%;max-width:790px;min-height:1120px;margin:0 auto;padding:56px 64px 30px}
.band{display:grid;grid-template-columns:minmax(0,350fr) minmax(0,132fr) minmax(0,132fr);column-gap:24px;padding:calc(var(--k)*20px + var(--air)) 0}
header.band{align-items:end;align-items:last baseline;padding:0 0 calc(var(--k)*20px);border-bottom:3px solid #111}
header dl{display:contents}
h1{font-size:calc(var(--k)*56px);font-weight:800;line-height:1.1;letter-spacing:-.015em}
dt,h2{color:#555;font-size:calc(var(--k)*13px);font-weight:600;line-height:1.5}
.band dt{margin-bottom:calc(var(--k)*5px)}
.band dd{font-size:calc(var(--k)*20px);font-weight:650;line-height:1.35;letter-spacing:-.015em}
.pickup dd{font-size:calc(var(--k)*30px);font-weight:750;line-height:1.25;letter-spacing:-.03em}
.wide{grid-column:2/-1}
.rule{border-top:1px solid #111}
.row{display:grid;grid-template-columns:124px minmax(0,1fr);column-gap:16px;align-items:baseline;padding:calc(var(--k)*10px + var(--air)) 0;border-top:1px solid #c8c8c8}
.letter dd{font-size:calc(var(--k)*24px);font-weight:750;line-height:1.4;letter-spacing:-.01em;white-space:pre-wrap}
.extras{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:calc(var(--k)*2px) 16px}
.mark{padding:0 0 calc(var(--k)*22px + var(--air))}
.mark dt{margin-bottom:calc(var(--k)*5px)}
.mark dd{font-size:calc(var(--k)*24px);font-weight:750;line-height:1.3;letter-spacing:-.02em}
.money{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto auto;column-gap:24px;align-items:end;padding:calc(var(--k)*16px + var(--air)) 0 calc(var(--k)*24px + var(--air));border-top:3px solid #111}
.paid{grid-column:1;display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:12px;align-items:baseline;padding:calc(var(--k)*8px) 0}
.paid+.paid{border-top:1px solid #c8c8c8}
.paid dt{white-space:nowrap}
.paid dd{font-size:calc(var(--k)*17px);font-weight:650;line-height:1.4;text-align:right;font-variant-numeric:tabular-nums}
.due{grid-column:2;grid-row:1/span 2;align-self:end;text-align:right}
.due dt{margin-bottom:calc(var(--k)*5px);color:#111;font-weight:750}
.due dd{font-size:calc(var(--k)*40px);font-weight:800;line-height:1.15;letter-spacing:-.035em;font-variant-numeric:tabular-nums}
.guide{padding:calc(var(--k)*18px + var(--air)) 0 0}
.guide h2,.guide li{font-size:calc(var(--k)*13px);line-height:1.65}
.guide li:first-child{font-weight:700}
@media print{html,body{width:210mm}.page{break-inside:avoid}}`;

const cell = (label, value, name = '') => `<div${name && ` class="${name}"`}><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
const row = (label, value, name = '') => cell(label, value, `row${name && ` ${name}`}`);

exports.html = ({ sheet, font }) => {
  if (typeof font !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(font)) throw new TypeError('confirm_sheet_font');
  if (!Array.isArray(sheet.extras) || typeof sheet.lettering !== 'boolean') throw new TypeError('confirm_sheet_shape');
  const over = sheet.balance !== null && sheet.balance < 0;
  const d = {
    number: text(sheet.number), seq: text(sheet.seq), day: dayText(sheet.day), time: timeText(sheet.time),
    flavor: text(sheet.flavor), size: text(sheet.size), count: `${text(sheet.count)}개`,
    extras: sheet.extras.length ? sheet.extras.map(text) : ['추가 구성 없음'],
    place: text(sheet.fields.place), design: text(sheet.fields.design), policy: text(sheet.fields.policy),
    letter: sheet.lettering ? letterText(sheet.fields.letter) : null,
    total: won(sheet.total), received: won(sheet.received), balance: won(over ? -sheet.balance : sheet.balance),
  };
  let k = 1;
  while (pageHeight(k, d) > LIMIT) {
    k -= 0.02;
    if (k < 0.6) throw new RangeError('confirm_sheet_overflow'); // 잘라 내거나 두 쪽으로 넘기지 않는다
  }
  const air = Math.min(24, (LIMIT - pageHeight(k, d)) / 20);
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:">
<meta name="viewport" content="width=794"><title>주문 확인서</title><style>${css(font, k, air)}</style></head>
<body><main class="page">
<header class="band"><h1>주문 확인서</h1><dl>${cell('주문 번호', d.number)}${cell('견적 회차', d.seq)}</dl></header>
<dl class="band pickup">${cell('픽업 날짜', d.day)}${cell('픽업 시각', d.time, 'wide')}</dl>
<dl class="mark">${cell('픽업 장소', d.place)}</dl>
<dl class="band rule">${cell('맛', d.flavor)}${cell('크기', d.size)}${cell('수량', d.count)}</dl>
<dl><div class="row"><dt>추가 구성</dt><dd><ul class="extras">${d.extras.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></dd></div>
${row('레터링', sheet.lettering ? '포함' : '미포함')}${d.letter === null ? '' : row('레터링 문구', d.letter, 'letter')}
${row('디자인 안내', d.design)}${row('변경 취소 기준', d.policy)}</dl>
<dl class="money">${cell('총 금액', d.total, 'paid')}${cell('입금 확인액', d.received, 'paid')}${cell(over ? '과납' : '잔액', d.balance, 'due')}</dl>
<section class="row guide"><h2>이용 안내</h2><ul>${GUIDE.map((s) => `<li>${s}</li>`).join('')}</ul></section>
</main></body></html>`;
};
