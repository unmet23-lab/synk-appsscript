#!/usr/bin/env node
// synk.im 한국 유학 다섯 쪽의 위쪽 순환 메뉴 시안을 짓는다(2026-11-27).
// 공개본(도구 전용 bare 사본의 origin/main)에서 다섯 쪽을 읽고, 메뉴만 판마다 바꿔 시안/<판>/에 쓴다.
// 그림 · 글꼴 · detail.css는 공개 주소(https://synk.im/assets/…)에서 그대로 부른다. 방문 기록 스크립트 둘은 뺀다.
//   node docs/디자인/synk.im_유학순환_20261127/짓기.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GIT = 'C:/Users/q1212/Documents/synk-vendor/synk-policy-publish.git';
const show = p => execFileSync('git', ['--git-dir', GIT, 'show', `origin/main:${p}`], { encoding: 'utf8', maxBuffer: 1 << 26 });

const PAGES = ['korean', 'classroom', 'study-abroad', 'job', 'community'];
// 정거장마다: 이름 · 어디서(쪽 머리의 꼬리표) · 한 줄(쪽 첫 문단에서 줄임) · 장면 그림 · 그림띠의 서 있는 칸 · 장면 창의 초점
const STOPS = {
  ko: [
    ['한국어', '집에서', '말해야 장면이 넘어갑니다', 'in-1', 0, '74% 28%'],
    ['교실', '우리 동네에서', '90분 가운데 30분은 함께 말합니다', 'in-2', 3, '50% 30%'],
    ['유학', '한국으로', '면접관 셋 앞에 먼저 앉아 봅니다', 'in-3', 6, '60% 40%'],
    ['취업', '한국에서', '오늘 할 일이 한 줄로 보입니다', 'in-4', 9, '58% 30%'],
    ['모임', '함께', '도착한 뒤 첫 30일을 함께합니다', 'in-5', 12, '46% 34%'],
  ],
  en: [
    ['Korean', 'At home', 'The scene moves on only when you speak', 'in-1', 0, '74% 28%'],
    ['Classroom', 'In the neighbourhood', '30 of every 90 minutes, speaking together', 'in-2', 3, '50% 30%'],
    ['Study in Korea', 'To Korea', 'Sit before three interviewers at home first', 'in-3', 6, '60% 40%'],
    ['Work in Korea', 'In Korea', 'Today’s task shows in one line', 'in-4', 9, '58% 30%'],
    ['Community', 'Together', 'Your first 30 days, together', 'in-5', 12, '46% 34%'],
  ],
};
const WORD = {
  ko: { aria: '한 사람이 지나는 다섯 곳', now: '지금 여기', next: '다음', again: '다시 처음', jump: '다섯 곳 가운데' },
  en: { aria: 'The five places one person passes through', now: 'You are here', next: 'Next', again: 'Back to the start', jump: 'One of five' },
};
const VARIANTS = {
  A: { name: '걷는 한 사람', en: 'One person walking' },
  B: { name: '다섯 모습', en: 'Five looks' },
  C: { name: '다섯 장면', en: 'Five scenes' },
};

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fileOf = (lang, key) => (lang === 'en' ? 'en-' : '') + key + '.html';

// 처음 그려 둘 줄(스크립트가 없어도 보인다): 다음 정거장으로 가는 링크
function invite(lang, cur) {
  const S = STOPS[lang], W = WORD[lang], n = (cur + 1) % 5;
  return `<a class="lp-next" href="${fileOf(lang, PAGES[n])}"><span class="k">${n === 0 ? W.again : W.next}</span> <b>${esc(S[n][0])}</b> <span class="t">${esc(S[n][2])}</span> <span class="arr" aria-hidden="true">→</span></a>`;
}
const liAttr = (lang, i, cur) => {
  const s = STOPS[lang][i];
  return `${i === cur ? ' class="now"' : ''} data-name="${esc(s[0])}" data-line="${esc(s[2])}" data-cell="${s[4]}"`;
};
const cur$ = (i, cur) => (i === cur ? ' aria-current="page"' : '');

const MARK = {
  // A: 선 하나 위를 한 사람이 걷는다. 정거장은 꽉 찬 작은 점과 이름
  A: (lang, cur) => {
    const S = STOPS[lang], W = WORD[lang];
    const lis = S.map((s, i) => `<li${liAttr(lang, i, cur)}><a href="${fileOf(lang, PAGES[i])}"${cur$(i, cur)}><span class="dot" aria-hidden="true"></span><b>${esc(s[0])}</b> <small>${esc(i === cur ? W.now : s[1])}</small></a></li>`).join('');
    return `<nav class="loop loop-a" aria-label="${W.aria}" data-cur="${cur}" data-lang="${lang}"><div class="la-stage" aria-hidden="true"><span class="la-line"></span><span class="la-me"><i></i><i></i></span></div><ol>${lis}</ol><p class="lp-say">${invite(lang, cur)}</p></nav>`;
  },
  // B: 다섯 단계의 모습이 나란히 서 있고, 이름은 회색 홈 하나 안에 있다. 지금 쪽 이름 밑에 젤리 알약
  B: (lang, cur) => {
    const S = STOPS[lang], W = WORD[lang];
    const lis = S.map((s, i) => `<li${liAttr(lang, i, cur)}><a href="${fileOf(lang, PAGES[i])}"${cur$(i, cur)}><span class="lb-fig" aria-hidden="true"><i style="background-position:${(s[4] / 15) * 100}% 0"></i></span><b>${esc(s[0])}</b></a></li>`).join('');
    return `<nav class="loop loop-b" aria-label="${W.aria}" data-cur="${cur}" data-lang="${lang}"><div class="lb-row"><span class="lb-groove" aria-hidden="true"><span class="lb-jelly"></span></span><ol>${lis}</ol></div><p class="lp-say">${invite(lang, cur)}</p></nav>`;
  },
  // C: 다섯 쪽의 첫 장면을 작은 창으로 나란히 둔다. 열린 창이 넓다
  C: (lang, cur) => {
    const S = STOPS[lang], W = WORD[lang];
    const lis = S.map((s, i) => `<li${liAttr(lang, i, cur)}><a href="${fileOf(lang, PAGES[i])}"${cur$(i, cur)}><span class="lc-win" aria-hidden="true"><img src="https://synk.im/assets/v11/${s[3]}.webp" alt="" style="object-position:${s[5]}" loading="eager" decoding="async"></span><b>${esc(s[0])}</b> <small>${esc(i === cur ? W.now : s[1])}</small></a></li>`).join('');
    return `<nav class="loop loop-c" aria-label="${W.aria}" data-cur="${cur}" data-lang="${lang}"><ol>${lis}</ol><p class="lp-say">${invite(lang, cur)}</p></nav>`;
  },
};

function build(v, lang, cur) {
  const src = lang === 'en' ? `en/${PAGES[cur]}/index.html` : `${PAGES[cur]}/index.html`;
  let h = show(src);
  const before = h.length;
  // 1. 방문 기록 · 가입 세기는 시안에서 돌리지 않는다
  h = h.replace(/<script type="module" src="\/assets\/v10\/visit-count\.js[^"]*"><\/script>\n?/, '').replace(/<script type="module" src="\/social-conversion\.js[^"]*"><\/script>\n?/, '');
  // 2. 메뉴만 바꾼다
  const rail = /<nav class="rail"[^>]*>[\s\S]*?<\/nav>/;
  if (!rail.test(h)) throw new Error(`${src}: rail을 못 찾음`);
  h = h.replace(rail, MARK[v](lang, cur));
  // 3. 다섯 쪽 사이의 링크는 같은 판의 시안 파일로, 한 · 영 바꾸기도 같은 판으로
  for (const k of PAGES) {
    h = h.replaceAll(`href="/${k}/"`, `href="${fileOf('ko', k)}"`).replaceAll(`href="/en/${k}/"`, `href="${fileOf('en', k)}"`);
  }
  // 4. 나머지 주소는 공개 주소로
  h = h.replace(/(src|href)="\/(?!\/)/g, '$1="https://synk.im/').replace(/url\(\/assets\//g, 'url(https://synk.im/assets/')
    .replace(/(["'`])\/assets\//g, '$1https://synk.im/assets/').replace(/data-anim="\/assets\//g, 'data-anim="https://synk.im/assets/');
  // 5. 시안 표시와 이 판의 스타일 · 스크립트
  h = h.replace(/<title>/, `<title>[시안 ${v}] `).replace(/<meta name="viewport"[^>]*>/, m => `${m}\n<meta name="robots" content="noindex">`);
  h = h.replace('</head>', `<link rel="stylesheet" href="../loop-common.css">\n<link rel="stylesheet" href="loop.css">\n</head>`);
  h = h.replace('</body>', `<script src="loop.js" defer></script>\n<script src="../bar.js" defer></script>\n</body>`);
  if (h.length < before * 0.9) throw new Error(`${src}: 너무 많이 줄었다`);
  return h;
}

let n = 0;
for (const v of Object.keys(VARIANTS)) {
  const dir = path.join(HERE, '시안', v);
  fs.mkdirSync(dir, { recursive: true });
  for (const lang of ['ko', 'en']) {
    PAGES.forEach((k, cur) => { fs.writeFileSync(path.join(dir, fileOf(lang, k)), build(v, lang, cur)); n++; });
  }
}
console.log(`시안 ${n}쪽을 지었다: ${path.join(HERE, '시안')}`);
