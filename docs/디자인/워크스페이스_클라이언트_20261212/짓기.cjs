#!/usr/bin/env node
'use strict';
// 워크스페이스 클라이언트 시안을 한 폴더로 모은다. 로컬 캡처와 비공개 시안 공개에 쓴다.
//   node docs/디자인/워크스페이스_클라이언트_20261212/짓기.cjs <출력 폴더> [--참고 <참고 그림 폴더>]
// 참고 그림(Linear, 채널톡 같은 남의 화면 캡처)은 공개 저장소에 두지 않는다. 보관함에서 잘라 둔 폴더를 --참고로 넘긴다.
const fs = require('fs');
const path = require('path');

const here = __dirname;
const D = path.join(here, '..');
const args = process.argv.slice(2);
const out = args.find((a, k) => !a.startsWith('--') && args[k - 1] !== '--참고');
if (!out) {
  console.error('출력 폴더를 주세요. 예: node 짓기.cjs ../../../.tmp/ws-client');
  process.exit(1);
}
const refAt = args.indexOf('--참고');
const refDir = refAt > -1 ? args[refAt + 1] : null;

const home = path.join(D, 'synk.im_두줄기_리디자인_20261208', '시안');
const covers = path.join(D, '워크스페이스_다시짓기_20261124', '시안', 'img');
const logos = path.join(D, '브랜드로고_정본_20261209', 'svg');
const files = {
  'index.html': path.join(here, '앱.html'),
  'fonts/SUIT.woff2': path.join(home, 'fonts', 'SUIT.woff2'),
  'fonts/InterTight.woff2': path.join(home, 'fonts', 'InterTight.woff2'),
  'img/ad-hotel.webp': path.join(home, 'img', 'ent-hotel.webp'),
  'img/shift-solio-studio.webp': path.join(home, 'img', 'shift-solio-studio.webp'),
  'img/cover-lab-deopda.jpg': path.join(covers, 'cover-lab-deopda.jpg'),
  'img/cover-lab-geojeol.jpg': path.join(covers, 'cover-lab-geojeol.jpg'),
  'img/cover-brief-privacy.jpg': path.join(covers, 'cover-brief-privacy.jpg'),
  'img/synk-master-white.svg': path.join(logos, 'synk-master-white.svg'),
  'img/synk-master-dark.svg': path.join(logos, 'synk-master-dark.svg'),
  'now/office.jpg': path.join(here, '캡처', '지금_사무실.jpg'),
  'now/messenger.jpg': path.join(here, '캡처', '지금_메신저.jpg'),
  'now/sheet.jpg': path.join(here, '캡처', '지금_열두화면.jpg'),
};
if (refDir) {
  for (const name of ['linear', 'channeltalk', 'raycast', 'axiom', 'sidebar']) {
    files[`ref/${name}.jpg`] = path.join(refDir, `${name}.jpg`);
  }
}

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
console.log(`${Object.keys(files).length}개 파일을 ${path.resolve(out)}에 모았습니다${refDir ? '' : ' (참고 그림 없이)'}`);
