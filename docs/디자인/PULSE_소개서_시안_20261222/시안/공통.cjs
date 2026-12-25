'use strict';
// 세 시안이 같이 쓰는 것: 문구, 글자 윤곽, 로고, 글꼴
const fs = require('fs');
const path = require('path');
const D = __dirname;
const T = JSON.parse(fs.readFileSync(path.join(D, '문구.json'), 'utf8'));
const G = JSON.parse(fs.readFileSync(path.join(D, '글꼴/inter.json'), 'utf8'));
const 로고 = (색) => fs.readFileSync(path.join(D, `그림/synk-pulse-${색 === '흰' ? 'white' : 'dark'}.svg`), 'utf8').replace(/<svg([^>]*?)width="[^"]*" height="[^"]*"/, '<svg$1');
const 팀 = (이름) => fs.readFileSync(path.join(D, `그림/word-${이름}.svg`), 'utf8').replace(/width="[^"]*" height="[^"]*"/, '');
/** 글자 하나를 대문자 높이 cap(px)로, 왼쪽 끝 x · 위 끝 y에 놓는다. */
const 글자 = (ch, { w = 700, x = 0, y = 0, cap = 1440, fill = '#fff', 더 = '' } = {}) => {
  const g = G[w].g[ch]; const s = cap / G[w].cap;
  return `<path d="${g.d}" fill="${fill}" transform="translate(${(x - g.b[0] * s).toFixed(2)} ${(y + cap).toFixed(2)}) scale(${s.toFixed(5)} ${(-s).toFixed(5)})" ${더}/>`;
};
const 기본 = `
@font-face{font-family:'Inter Tight';src:url('글꼴/InterTight-Variable.woff2') format('woff2');font-weight:100 900}
@font-face{font-family:'SUIT';src:url('글꼴/SUIT.woff2') format('woff2');font-weight:100 900}
@page{size:338.667mm 190.5mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#8a8a8a}
body{font-family:'Inter Tight','SUIT',sans-serif;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision;word-break:keep-all;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-feature-settings:'tnum' 0}
.sl{position:relative;width:1280px;height:720px;overflow:hidden;break-after:page;page-break-after:always}
.sl:last-child{break-after:auto;page-break-after:auto}
.ab{position:absolute}
img{display:block}
p{text-wrap:balance}
svg{display:block}
.lg svg{width:100%;height:auto}
`;
const 자리 = JSON.parse(fs.readFileSync(path.join(D, '자리.json'), 'utf8'));
/** 사진을 왼쪽 x, 위 y, 폭 w로 놓는다. */
const 사진 = (img, x, y, w, 더 = '') => `<img class="ab" src="그림/${img}" style="left:${x}px;top:${y}px;width:${w}px;${더}" alt="">`;
/** 떼어 낸 인물이나 제품을, 원본 사진이 (x, y, w)로 놓였을 때의 제자리에 다시 세운다. */
const 앞 = (k, x, y, w, 더 = '') => { const c = 자리[k], r = w / c.W; return `<img class="ab" src="그림/c-${k}.webp" style="left:${(x + c.x * r).toFixed(2)}px;top:${(y + c.y * r).toFixed(2)}px;width:${(c.w * r).toFixed(2)}px;${더}" alt="">`; };
const 쪽 = (cls, 안, 이름 = '') => `<section class="sl ${cls}"${이름 ? ` aria-label="${이름}"` : ''}>${안}</section>`;
const 내기 = (이름, 제목, css, 쪽들) => fs.writeFileSync(path.join(D, `${이름}.html`), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${제목}</title><style>${기본}${css}</style></head><body>${쪽들.join('\n')}</body></html>`);
const 값 = [['15초 세로 광고', '29만 원'], ['30초 광고와 편집본', '59만 원'], ['브랜드 필름 60초', '129만 원'], ['기업 홍보영상', '250만 원부터'], ['제품 광고 사진 5장', '9.9만 원']];
const 링크 = ['workspace.synk.im/pulse-app', 'synk.im/studio/fit', 'synk.im/pulse/casting', 'hello@synk.im'];
const 이력 = { 잠깐: ['2026 유스업 SDGs 공모전', '숏츠 부문 대상'], 잠깐주최: '한국지속가능발전학회', 다리: ['2026 서울로미디어캔버스', '단편 애니메이션 공모 당선'], 상영: ['2026년 12월부터 2027년 2월까지', '서울역 앞 만리동 광장 대형 전광판'] };
/** 앱 아이콘 정본(어두운 판). 64px 이상에서만 쓴다. */
const 아이콘 = (x, y, w = 72) => `<img class="ab" src="그림/pulse-icon.svg" style="left:${x}px;top:${y}px;width:${w}px;height:${w}px;z-index:4" alt="SYNK PULSE 앱 아이콘">`;
module.exports = { 아이콘, 자리, 사진, 앞, T, G, 로고, 팀, 글자, 쪽, 내기, 값, 링크, 이력 };
