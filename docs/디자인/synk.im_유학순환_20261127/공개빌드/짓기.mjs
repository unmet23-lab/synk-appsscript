#!/usr/bin/env node
// 한국 유학 다섯 쪽(한 · 영 열 쪽)의 위쪽 메뉴를 「다섯 장면」으로 바꾼 공개 꼴을 짓는다(2026-11-27, 유호님이 시안 C를 고르심).
//   node docs/디자인/synk.im_유학순환_20261127/공개빌드/짓기.mjs [<출력 폴더>]   (기본 <공용 작업본>/.tmp/yuhak-menu-c/out)
// 공개본(도구 전용 bare 사본의 origin/main — 먼저 fetch한다)에서 열 쪽을 읽고, 쪽마다 <nav class="rail">만 바꾸고 이 메뉴의 CSS · JS 두 줄을 머리에 더한다.
// 새 파일은 /assets/v11/loop-20261127/ 아래(loop.css · loop.js · s-1~5.webp)이고 ?v=는 파일 sha256 앞 12자다.
// 출력 폴더의 「기준.txt」가 읽은 공개 커밋이다 — 공개 도구에 --기준 <커밋>으로 준다.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '.tmp/yuhak-menu-c/out'));
const GIT = process.env.SYNK_PUBLISH_GIT || path.join(process.env.USERPROFILE || process.env.HOME, 'Documents/synk-vendor/synk-policy-publish.git');
const git = (...a) => execFileSync('git', ['--git-dir', GIT, ...a], { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, GIT_NO_LAZY_FETCH: '0' } });
const BASE = git('rev-parse', 'origin/main').trim();
const show = p => git('show', `${BASE}:${p}`);

const PAGES = ['korean', 'classroom', 'study-abroad', 'job', 'community'];
const ASSET = '/assets/v11/loop-20261127';
// 정거장마다: 이름 · 어디서(쪽 머리의 꼬리표) · 아래 줄 한 줄 · 그 한 줄이 그 쪽 글에서 왔는지 볼 조각 · 장면 조각의 학생 자리(가로)
// 첫 칸 이름은 「한국어」에서 「TOPIK 4급 관리」로 바꿨다(유호님 11-27 「뭘 하는곳인지 "한국어"만 써있으니 이해가 안가」). 그 쪽 머리의 큰 이름과 쪽 제목도 맞춘다
const STOPS = {
  ko: [
    ['TOPIK 4급 관리', '집에서', '틀린 곳은 모국어로 짚고, 3일 뒤 다른 장면에서 다시 물어 굳힙니다', '3일 뒤 다른 장면에서 다시 묻습니다', '57% 50%'],
    ['교실', '우리 동네에서', '과정 뒤 첫 TOPIK에서 4급에 못 미치면, 앱 계정을 6개월 연장해 드립니다', '4급에 못 미치면 앱 계정을 6개월 연장합니다', '50% 50%'],
    ['유학', '한국으로', '등록금 · 한국어 조건 · 원서 일정까지, 내 조건에 맞는 대학을 한눈에 봅니다', '등록금, 한국어 조건, 원서 일정을 대학 모집 요강에서 옮겼습니다', '50% 50%'],
    ['취업', '한국에서', '막막한 취업 준비가 오늘 할 일 한 줄로 줄어듭니다', '오늘 할 일이 한 줄로 보이', '50% 50%'],
    ['모임', '함께', '첫 30일, 집 계약부터 외국인등록까지 한국인 멘토가 같이 끝냅니다', '전담 멘토가 같이 끝냅니다', '50% 50%'],
  ],
  en: [
    ['TOPIK Level 4', 'At home', 'Mistakes are explained in your own language, then asked again in a new scene three days later', 'comes back three days later in another scene', '57% 50%'],
    ['Classroom', 'In the neighbourhood', 'Fall short of Level 4 on your first TOPIK after the course, and you get six more months of the app', 'we extend your app account by 6 months', '50% 50%'],
    ['Study in Korea', 'To Korea', 'Tuition, Korean requirements and deadlines: see the universities that fit you at a glance', 'Tuition, Korean requirements and application dates', '50% 50%'],
    ['Work in Korea', 'In Korea', 'Overwhelming job preparation shrinks to one line: today’s task', 'Today’s task shows in one line', '50% 50%'],
    ['Community', 'Together', 'In your first 30 days, a Korean mentor gets housing, registration and banking done with you', 'gets them done with you', '50% 50%'],
  ],
};
const WORD = {
  ko: { aria: '한 사람이 지나는 다섯 곳', now: '지금 여기', next: '다음', again: '다시 처음' },
  en: { aria: 'The five places one person passes through', now: 'You are here', next: 'Next', again: 'Back to the start' },
};
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const href = (lang, k) => (lang === 'en' ? '/en/' : '/') + k + '/';
const sha = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 12);

// 새 파일과 ?v= 토큰
const files = { 'loop.css': fs.readFileSync(path.join(HERE, 'loop.css')), 'loop.js': fs.readFileSync(path.join(HERE, 'loop.js')) };
for (let n = 1; n <= 5; n++) files[`s-${n}.webp`] = fs.readFileSync(path.join(HERE, '장면', `s-${n}.webp`));
const url = f => `${ASSET}/${f}?v=${sha(files[f])}`;

// 창 아래 이름: 영어의 긴 한 낱말은 좁은 창에서 넘쳐 줄표 자리(&shy;)를 넣는다(윈도 크롬은 hyphens:auto로 나누지 않았다)
const tileName = (lang, s) => (lang === 'en' ? esc(s).replace('Classroom', 'Class&shy;room').replace('Community', 'Com&shy;mu&shy;ni&shy;ty') : esc(s));
function nav(lang, cur) {
  const S = STOPS[lang], W = WORD[lang], n = (cur + 1) % 5;
  const lis = S.map((s, i) => `<li${i === cur ? ' class="now"' : ''} data-name="${esc(s[0])}" data-line="${esc(s[2])}"><a href="${href(lang, PAGES[i])}"${i === cur ? ' aria-current="page"' : ''}><span class="lc-win" aria-hidden="true"><img src="${url(`s-${i + 1}.webp`)}" alt="" width="400" height="300" style="object-position:${s[4]}" decoding="async"></span><b>${tileName(lang, s[0])}</b> <small>${esc(i === cur ? W.now : s[1])}</small></a></li>`).join('');
  const next = `<a class="lp-next" href="${href(lang, PAGES[n])}"><span class="k">${n === 0 ? W.again : W.next}</span> <b>${esc(S[n][0])}</b> <span class="t">${esc(S[n][2])}</span> <span class="arr" aria-hidden="true">→</span></a>`;
  return `<nav class="loop" aria-label="${W.aria}" data-cur="${cur}" data-lang="${lang}"><ol>${lis}</ol><p class="lp-say">${next}</p></nav>`;
}

const once = (h, re, to, what) => { const m = typeof re === 'string' ? (h.includes(re) ? [re] : null) : h.match(re); if (!m) throw new Error(`${what}: 자리를 못 찾음`); if (h.split(m[0]).length !== 2) throw new Error(`${what}: 자리가 여럿`); return h.replace(m[0], typeof to === 'function' ? to(m[0]) : to); };

fs.rmSync(OUT, { recursive: true, force: true });
const made = [];
for (const lang of ['ko', 'en']) {
  PAGES.forEach((k, cur) => {
    const rel = (lang === 'en' ? 'en/' : '') + k + '/index.html';
    let h = show(rel);
    // 아래 줄의 한 줄이 그 쪽 글에 아직 있는지 본다(쪽 글이 바뀌면 멈춘다)
    STOPS[lang].forEach((s, i) => { if (i === cur && !h.includes(s[3])) throw new Error(`${rel}: 아래 줄 「${s[2]}」의 근거 「${s[3]}」가 이 쪽 글에 없다`); });
    if (k === 'korean') {
      // 쪽 머리의 큰 이름과 쪽 제목을 첫 칸 이름에 맞춘다. 큰 이름은 두 덩어리가 한 줄씩 서게 나눈다(줄바꿈 자리를 고정)
      const [old, now, a, b] = lang === 'en' ? ['Korean', 'TOPIK Level 4', 'TOPIK', 'Level 4'] : ['한국어', 'TOPIK 4급 관리', 'TOPIK', '4급 관리'];
      h = once(h, `<title>${old} — `, `<title>${now} — `, `${rel} 제목`);
      h = once(h, `<meta property="og:title" content="${old} — `, `<meta property="og:title" content="${now} — `, `${rel} 공유 제목`);
      h = once(h, `<article id="korean" data-title="${old}">`, `<article id="korean" data-title="${now}">`, `${rel} 글 이름`);
      h = once(h, `<h1>${old}</h1>`, `<h1><span class="nw">${a}</span> <span class="nw">${b}</span></h1>`, `${rel} 큰 이름`);
    }
    h = once(h, /<nav class="rail"[^>]*>[\s\S]*?<\/nav>/, nav(lang, cur), `${rel} 메뉴`);
    // 윗줄 메뉴 「한국어와 유학」은 홈의 #road로 가서 홈으로 튕겼다(유호님 11-27 「버그」) — 다섯 곳 가운데 유학 쪽으로 보낸다
    h = once(h, lang === 'en' ? /<a data-g="road" href="\/en\/#road">/ : /<a data-g="road" href="\/#road">/, `<a data-g="road" href="${href(lang, 'study-abroad')}">`, `${rel} 윗줄 한국어와 유학`);
    h = once(h, /<link rel="stylesheet" href="\/assets\/v11\/detail\.css[^"]*">/, m => `${m}\n<link rel="stylesheet" href="${url('loop.css')}">\n<script src="${url('loop.js')}" defer></script>`, `${rel} detail.css 줄`);
    fs.mkdirSync(path.join(OUT, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(OUT, rel), h);
    made.push(rel);
  });
}
fs.mkdirSync(path.join(OUT, ASSET.slice(1)), { recursive: true });
for (const [f, b] of Object.entries(files)) { fs.writeFileSync(path.join(OUT, ASSET.slice(1), f), b); made.push(`${ASSET.slice(1)}/${f}`); }
fs.writeFileSync(path.join(OUT, '기준.txt'), BASE + '\n');
console.log(`공개 커밋 ${BASE} 위에 ${made.length}개를 지었다: ${OUT}`);
console.log(made.join(' '));
