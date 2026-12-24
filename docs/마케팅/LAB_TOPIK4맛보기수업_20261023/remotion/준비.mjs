// 이 편이 쓰는 보유 자산을 public/ 에 복사한다: node 준비.mjs  (remotion 폴더에서)
// 원본은 고치지 않는다. public/ 은 언제든 이 스크립트로 다시 만들 수 있다(git 밖).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..', '..');
const OUT = path.join(HERE, 'public');

const 목록 = [
  // 서체(OFL): 한글 SUIT 가변, 몽골어(키릴)·라틴 Inter Tight, 영문 라벨 DM Mono — DESIGN §3
  ['docs/브랜드_폰트/SUIT/SUIT-Variable.woff2', 'fonts/SUIT-Variable.woff2'],
  ...['Regular', 'Medium', 'SemiBold', 'Bold'].map((w) => [`docs/브랜드_폰트/InterTight/InterTight-${w}.ttf`, `fonts/InterTight-${w}.ttf`]),
  ...['Regular', 'Medium'].map((w) => [`docs/브랜드_폰트/DM_Mono/DMMono-${w}.ttf`, `fonts/DMMono-${w}.ttf`]),
  // 배경음 후보(보유 곡, docs/홍보물/BGM) — 목소리보다 약 20dB 아래로 깐다
  ['docs/홍보물/BGM/따뜻_118.wav', 'music/warm-118.wav'],
];
// 신청 페이지(synk.im/lab/topik4)와 같은 펠트 물건과 로고. 마스코트가 아니라 재사용한다.
// 그 페이지 폴더는 12-24에 접었고 편 폴더의 새 그림은 Git에 넣지 않으므로, 접기 전 커밋에서 바로 꺼내 쓴다.
const 접기전 = '88aeea8efb6f7284a7897588b7603eb5ac3e1a71:experiences/lab-topik4';
const 기록에서 = [
  ...['grid', 'list', 'cap'].map((n) => [`src/art/topik4-art-${n}.webp`, `art/topik4-art-${n}.webp`]),
  ['dist/lab/topik4/assets/logo-lab.webp', 'art/logo-lab.webp'],
];
// 장면 10의 실제 WORLD 화면: experiences/lab-topik4/qa/맛보기화면.mjs 가 공용 작업본 .tmp에 찍었다(git 밖). 그 폴더는 12-24에 접었다 — 다시 찍으려면 git 기록 88aeea8ef에서 꺼낸다.
const SHOT = path.join(REPO, '.tmp/topik4-sample-class-20261023/world-shot/05-학생-첨삭보기-첫화면.png');
if (fs.existsSync(SHOT)) 목록.push([path.relative(REPO, SHOT), 'shots/world-homework.png']);
else console.log('실제 화면 캡처가 없다 — 장면 10은 자리만 보인다(찍던 도구는 git 기록 88aeea8ef의 experiences/lab-topik4/qa/맛보기화면.mjs)');

for (const [from, to] of 목록) {
  const dst = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(REPO, from), dst);
}
for (const [from, to] of 기록에서) {
  const dst = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, execFileSync('git', ['-C', REPO, 'cat-file', 'blob', `${접기전}/${from}`], { maxBuffer: 1 << 26 }));
}
console.log(`public/ 에 ${목록.length + 기록에서.length}개 복사`);
