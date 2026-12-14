#!/usr/bin/env node
'use strict';
// PULSE 의뢰서 퀀텀점프 시안을 한 폴더로 모은다. 로컬에서 띄워 눌러 보고 캡처할 때 쓴다.
//   node docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/짓기.cjs <출력 폴더>
// 예시 손님은 처음 만드는 향수 브랜드 ONDO(지어낸 브랜드)다. 모델 사진은 라이브 PULSE 앱의 현역 로스터 사진을 그대로 쓰고,
// 소리 두 곡은 저장소 BGM 창고의 Suno 곡에서 20초씩 잘라 만든다(ffmpeg 필요).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const here = __dirname;
const D = path.join(here, '..');
const root = path.join(here, '..', '..', '..');
const out = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!out) {
  console.error('출력 폴더를 주세요. 예: node 짓기.cjs .tmp/pulse-qj-sian');
  process.exit(1);
}

const home = path.join(D, 'synk.im_두줄기_리디자인_20261208', '시안');
const app = path.join(root, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'public', 'pulse-app', 'assets');
const logos = path.join(D, '브랜드로고_정본_20261209', 'svg');
const pic = path.join(here, '그림');
const files = {
  'sian.html': path.join(here, '시안.html'),
  'fonts/SUIT.woff2': path.join(home, 'fonts', 'SUIT.woff2'),
  'fonts/InterTight.woff2': path.join(home, 'fonts', 'InterTight.woff2'),
  // 광고 속 문구(초안 위 한마디, 끝 화면 제품 이름)는 PULSE 앱이 제목에 쓰는 명조 300으로 쓴다.
  'fonts/NotoSerifKR-300.woff2': path.join(app, 'NotoSerifKR-300.woff2'),
  'img/pulse-white.svg': path.join(logos, 'synk-pulse-white.svg'),
  'img/pulse-dark.svg': path.join(logos, 'synk-pulse-dark.svg'),
};
if (fs.existsSync(path.join(here, '허브.html'))) files['index.html'] = path.join(here, '허브.html');
for (const f of fs.readdirSync(pic)) files[`img/${f}`] = path.join(pic, f);
// 현역 로스터(12-09): RIVET 넷, NOCTIN 넷, 솔로 셋. 장면 사진과 얼굴 가까운 사진.
for (const id of ['F12', 'F13', 'F14', 'F15', 'M11', 'M12', 'M13', 'M14', 'F08', 'M07', 'M08']) {
  const low = id.toLowerCase();
  files[`img/m/${id}.webp`] = path.join(app, 'request', `model-scene-${low}.webp`);
  files[`img/m/${id}-c.webp`] = path.join(app, 'casting', 'photos', `${low}-hair-2.webp`);
}
// 오리지널 캐릭터는 스튜디오 정본 그림 한 장을 두 컷에 나눠 쓴다.
for (const [id, file] of [['IP01', 'mongle'], ['IP04', 'yuzu'], ['IP03', 'noya']]) {
  files[`img/m/${id}.webp`] = path.join(app, 'casting', 'ip', `${file}-studio-169.webp`);
  files[`img/m/${id}-c.webp`] = path.join(app, 'casting', 'ip', `${file}-studio-169.webp`);
}
const capDir = path.join(here, '캡처');
if (fs.existsSync(capDir)) for (const f of fs.readdirSync(capDir)) files[`cap/${f}`] = path.join(capDir, f);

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

// 소리: 창고 곡에서 20초, 앞뒤를 부드럽게 열고 닫는다.
const bgm = path.join(root, 'docs', '홍보물', 'BGM');
const sounds = [
  ['snd/piano.mp3', path.join(bgm, '따뜻_118.wav'), 4],
  ['snd/night.mp3', path.join(bgm, 'PULSE_NOCTIN_미드나잇신스_187s_e09de7ff.mp3'), 28],
];
let made = 0;
for (const [to, from, start] of sounds) {
  const dst = path.join(out, to);
  if (fs.existsSync(dst)) { made++; continue; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(start), '-t', '20', '-i', from,
      '-af', 'afade=t=in:st=0:d=1.2,afade=t=out:st=17.5:d=2.5', '-ac', '2', '-b:a', '128k', dst]);
    made++;
  } catch (e) {
    console.error(`소리를 만들지 못했습니다(${to}): ${e.message.split('\n')[0]}`);
  }
}
console.log(`${Object.keys(files).length}개 파일과 소리 ${made}개를 ${path.resolve(out)}에 모았습니다`);
