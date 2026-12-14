#!/usr/bin/env node
'use strict';
// PULSE 새 의뢰서 시안을 한 폴더로 모은다. 로컬에서 띄워 눌러 보고 캡처할 때 쓴다.
//   node docs/디자인/PULSE_의뢰서_제작카드_20261214/짓기.cjs <출력 폴더>
// 예시 제품은 10-29 리허설 때 만든 가상 브랜드 오미톡이다. 실제 손님 자료는 넣지 않는다.
const fs = require('fs');
const path = require('path');

const here = __dirname;
const D = path.join(here, '..');
const root = path.join(here, '..', '..', '..');
const out = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!out) {
  console.error('출력 폴더를 주세요. 예: node 짓기.cjs .tmp/pulse-intake-sian');
  process.exit(1);
}

const home = path.join(D, 'synk.im_두줄기_리디자인_20261208', '시안');
const app = path.join(root, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'public', 'pulse-app', 'assets');
const logos = path.join(D, '브랜드로고_정본_20261209', 'svg');
const files = {
  'index.html': path.join(here, '시안.html'),
  'fonts/SUIT.woff2': path.join(home, 'fonts', 'SUIT.woff2'),
  'fonts/InterTight.woff2': path.join(home, 'fonts', 'InterTight.woff2'),
  'img/can-front.webp': path.join(app, 'request', 'demo-can-front.webp'),
  'img/can-side.webp': path.join(app, 'request', 'demo-can-side.webp'),
  'img/can-back.webp': path.join(app, 'request', 'demo-can-back.webp'),
  'img/found-logo.png': path.join(here, '예시찾은로고.png'),
  'img/m07.webp': path.join(app, 'casting', 'm07.webp'),
  'img/m07l.webp': path.join(app, 'casting', 'photos', 'm07-look-1.webp'),
  'img/f08l.webp': path.join(app, 'casting', 'photos', 'f08-look-2.webp'),
  'img/can-front-thumb.webp': path.join(here, '예시캔썸네일.webp'),
  'img/f15l.webp': path.join(app, 'casting', 'photos', 'f15-look-2.webp'),
  'img/f08.webp': path.join(app, 'casting', 'f08.webp'),
  'img/f15.webp': path.join(app, 'casting', 'f15.webp'),
  'img/noya.webp': path.join(app, 'casting', 'ip', 'noya-studio-169.webp'),
  'img/synk-pulse-dark.svg': path.join(logos, 'synk-pulse-dark.svg'),
  'img/logo-original.png': path.join(here, '예시원본로고.png'),
  'now/1440.jpg': path.join(here, '캡처', '지금_1440.jpg'),
  'now/390.jpg': path.join(here, '캡처', '지금_390.jpg'),
};

const missing = Object.values(files).filter((f) => !fs.existsSync(f));
if (missing.length) {
  console.error('없는 파일:\n' + missing.join('\n'));
  process.exit(1);
}
for (const [to, from] of Object.entries(files)) {
  const dst = path.join(out, to);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(from, dst);
}
console.log(`${Object.keys(files).length}개 파일을 ${path.resolve(out)}에 모았습니다`);
