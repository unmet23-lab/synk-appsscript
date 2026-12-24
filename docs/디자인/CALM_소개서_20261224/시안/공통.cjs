'use strict';
// 소개서 쪽들이 같이 쓰는 것: 문구, 글꼴, 로고, 큰 한 줄, 글 칸, 그림 칸
const fs = require('fs'), path = require('path');
const D = __dirname;
const 읽기 = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
const T = 읽기('문구.json');
const 재 = fs.existsSync(path.join(D, '맞춤.json')) ? 읽기('맞춤.json') : {};
const 옆 = 32, 위 = 36;
const 기본 = `
@font-face{font-family:'Inter Tight';src:url('글꼴/InterTight-라틴.woff2') format('woff2');font-weight:100 900}
@font-face{font-family:'SUIT';src:url('../../../브랜드_폰트/SUIT/SUIT-Variable.woff2') format('woff2');font-weight:100 900}
@page{size:338.667mm 190.5mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#8a8a8a}
body{font-family:'Inter Tight','SUIT',sans-serif;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision;word-break:keep-all;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sl{position:relative;width:1280px;height:720px;overflow:hidden;break-after:page;page-break-after:always;background:#0a0a0a;color:#fff}
.sl:last-child{break-after:auto;page-break-after:auto}
.낮{background:#fff;color:#0a0a0a}
.ab{position:absolute}
img,svg{display:block}
p{text-wrap:balance}
a{color:inherit;text-decoration:none}
.h{font:700 19px/1.35 'Inter Tight','SUIT';letter-spacing:-.025em}
.d{font:500 16px/1.45 'Inter Tight','SUIT';letter-spacing:-.015em;color:#b9b9b9}
.f{font:600 19px/1.42 'Inter Tight','SUIT';letter-spacing:-.025em}
.낮 .d{color:#5a5a5a}
.로고{display:inline-flex;align-items:center;white-space:nowrap}
`;
/** 큰 한 줄: 글자의 실제 잉크 폭이 w가 되도록 크기를 맞추고, 왼쪽 끝을 x에 붙인다. */
const 줄 = (k, { x = 옆, w = 640, y = 위, fill = '#fff' } = {}) => {
  const m = 재[k], f = w / m.폭;
  return `<svg class="ab" style="left:0;top:0;width:1280px;height:720px;z-index:5" viewBox="0 0 1280 720"><text x="${(x - m.왼 * f).toFixed(2)}" y="${(y + m.위 * f).toFixed(2)}" fill="${fill}" xml:space="preserve" style="font-family:'Inter Tight','SUIT';font-size:${f.toFixed(2)}px;letter-spacing:-.055em;word-spacing:.07em">${m.부.map(([t, g]) => `<tspan style="font-weight:${g}">${t}</tspan>`).join('')}</text></svg>`;
};
const p = (x, y, w, cls, t, 더 = '') => `<p class="ab ${cls}" data-t style="left:${x}px;top:${y}px;width:${w}px;${더}">${t}</p>`;
/** 그림을 칸에 꽉 채운다 */
const 칸 = (x, y, w, h, img, 자리 = '50% 50%', 더 = '') => `<img class="ab" src="그림/${img}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover;object-position:${자리};${더}" alt="">`;
/** 앱 화면의 한 부분을 오려 놓는다. 오릴 곳은 화면의 px(1280×720 또는 390×844)로 준다 */
const 오림 = (img, 화면폭, [sx, sy, sw, sh], x, y, w, alt = '', 더 = '') => { const k = w / sw; return `<div class="ab" style="left:${x}px;top:${y}px;width:${w}px;height:${(sh * k).toFixed(2)}px;overflow:hidden;${더}"><img class="ab" src="그림/${img}" style="left:${(-sx * k).toFixed(2)}px;top:${(-sy * k).toFixed(2)}px;width:${(화면폭 * k).toFixed(2)}px" alt="${alt}"></div>`; };
/** SYNK Calm 이름표. 앱 왼쪽 위와 같은 비율(로고 26, 글자 21, 사이 11) */
const 로고 = (x, y, h, 더 = '') => `<span class="ab 로고" style="left:${x}px;top:${y}px;gap:${(h * 11 / 26).toFixed(2)}px;${더}"><img src="../../브랜드로고_정본_20261209/svg/synk-master-white.svg" style="height:${h}px;width:auto" alt="SYNK"><span style="font:300 ${(h * 21 / 26).toFixed(2)}px/1 'Inter Tight';letter-spacing:-.035em;transform:translateY(${(-h * .5 / 26).toFixed(2)}px)">Calm</span></span>`;
/** 앱 아이콘 정본 */
const 아이콘 = (x, y, w = 64) => `<img class="ab" src="../../앱아이콘_20261218/svg/calm/calm-dark.svg" style="left:${x}px;top:${y}px;width:${w}px;height:${w}px" alt="SYNK Calm 앱 아이콘">`;
const 쪽 = (cls, 안, 이름) => `<section class="sl ${cls}" aria-label="${이름}">${안}</section>`;
const 내기 = (이름, 제목, css, 쪽들) => fs.writeFileSync(path.join(D, `${이름}.html`), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${제목}</title><style>${기본}${css}</style></head><body>${쪽들.join('\n')}</body></html>`);
module.exports = { T, 재, 읽기, 옆, 위, 줄, p, 칸, 오림, 로고, 아이콘, 쪽, 내기 };
