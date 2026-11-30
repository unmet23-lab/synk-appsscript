// 3판(패치 노트)을 한 파일로 짓는다(2026-12-01): SUIT · DM Mono를 쓰인 글자로 줄여 심고, 그림/의 책 아이콘을 심는다.
//   node "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가3판/짓기.mjs" [나갈 html=가3판.html] [--참고 <참고 그림을 넣은 판을 쓸 곳>]
// SUIT는 예약 이름을 바꾸는 font.py로, DM Mono도 font.py로 줄인다. 책 아이콘은 가2판/블렌더/책.py가 구운 세로 사진에서 잘랐다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const FONTS = path.join(REPO, 'docs/브랜드_폰트');
const FONTPY = path.join(REPO, 'experiences/synk-ai-manual/font.py');
const run = args => { const r = spawnSync('python', args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }); if (r.status !== 0) throw new Error(r.stderr || r.stdout); return r.stdout; };

const src = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-a3-'));
fs.writeFileSync(path.join(tmp, 'chars.txt'), src, 'utf8');
run([FONTPY, 'sans', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), path.join(tmp, 'chars.txt'), path.join(tmp, 'sans.woff2')]);
run([FONTPY, 'mono', path.join(FONTS, 'DM_Mono/DMMono-Medium.ttf'), path.join(tmp, 'mono.woff2')]);
const b64 = f => fs.readFileSync(path.join(tmp, f)).toString('base64');
const faces = [
  `@font-face{font-family:'SYNK Sans';src:url(data:font/woff2;base64,${b64('sans.woff2')}) format('woff2');font-weight:100 900;font-display:swap}`,
  `@font-face{font-family:'SYNK Mono';src:url(data:font/woff2;base64,${b64('mono.woff2')}) format('woff2');font-weight:500;font-display:swap}`,
].join('\n');
const imgs = {};
for (const f of fs.readdirSync(path.join(HERE, '그림')).filter(n => n.endsWith('.webp')))
  imgs[f.replace(/\.webp$/, '')] = 'data:image/webp;base64,' + fs.readFileSync(path.join(HERE, '그림', f)).toString('base64');
const out = src.replace('/*FONTS*/', () => faces).replace('<!--IMGS-->', () => `<script>window.IMGS=${JSON.stringify(imgs)}</script>`);
const target = process.argv[2] && !process.argv[2].startsWith('--') ? path.resolve(process.argv[2]) : path.join(HERE, '가3판.html');
fs.writeFileSync(target, out, 'utf8');
console.log(`${path.basename(target)} ${Math.round(Buffer.byteLength(out) / 1024)}KB · 글꼴 ${Math.round(fs.statSync(path.join(tmp, 'sans.woff2')).size / 1024)}KB`);
const i = process.argv.indexOf('--참고');
if (i > 0) {   // 참고 그림을 넣은 판은 저장소 밖에 쓴다(공개 저장소에 남의 화면을 넣지 않는다)
  const REF = path.join(os.homedir(), 'Documents/SYNK-보관함/조사/디자인참고_20261106/패치노트_20261201/shots');
  const pick = [['raycast-1440-0.jpg', 'Raycast — 검정, 버전 꼬리표와 날짜, 큰 글 제목'], ['raycast-1440-1.jpg', 'Raycast — 굵은 머리말로 시작하는 목록'], ['linear-1440-1.jpg', 'Linear — 날짜 단, 접히는 Fixes · Improvements'], ['vercel-1440-0.jpg', 'Vercel — 밝은 판, 날짜 단과 세로선'], ['github-1440-0.jpg', 'GitHub — 갈래 거르개, 달 머리글, 갈래 꼬리표'], ['lol-1440-2.jpg', 'LoL 패치 노트 — 버전 번호, 패치 하이라이트'], ['overwatch-1440-1.jpg', '오버워치 패치 노트 — 날짜 제목, 묶음별 목록'], ['notion-1440-0.jpg', 'Notion 새로운 기능 — 날짜 단, 화살표 목록']];
  const R = pick.filter(([f]) => fs.existsSync(path.join(REF, f))).map(([f, cap]) => {
    const small = path.join(tmp, 'r-' + f);
    run(['-c', ['import sys', 'from PIL import Image', 'im=Image.open(sys.argv[1]).convert("RGB"); im.thumbnail((960,960)); im.save(sys.argv[2],quality=72)'].join(String.fromCharCode(10)), path.join(REF, f), small]);
    return { src: 'data:image/jpeg;base64,' + fs.readFileSync(small).toString('base64'), cap };
  });
  const withRefs = out.replace('<!--REFS-->', () => `<script>window.REFS=${JSON.stringify(R)}</script>`);
  fs.writeFileSync(process.argv[i + 1], withRefs, 'utf8');
  console.log(`참고 포함 판 ${process.argv[i + 1]} ${Math.round(Buffer.byteLength(withRefs) / 1024)}KB`);
}
fs.rmSync(tmp, { recursive: true, force: true });
