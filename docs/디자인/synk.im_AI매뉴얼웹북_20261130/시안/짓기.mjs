// AI 매뉴얼 웹북 시안 셋을 한 파일로 짓는다(2026-11-30).
//   node docs/디자인/synk.im_AI매뉴얼웹북_20261130/시안/짓기.mjs [--참고 <나갈 html>]
// index.html의 /*FONTS*/ 자리에 쓰인 글자로 줄인 글꼴 셋을 base64로 심는다 → 시안.html(저장소에 둔다).
// --참고면 저장소 밖 보관함의 참고 그림(시안참고/shots)을 줄여 <!--REFS--> 자리에 심은 판을 그 경로에 따로 쓴다(공개 저장소에 남의 화면을 넣지 않는다).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const FONTS = path.join(REPO, 'docs/브랜드_폰트');
const FONTPY = path.join(REPO, 'experiences/synk-ai-manual/font.py');
const SERIF = path.join(REPO, 'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets/NotoSerifKR-300.woff2');
const REFDIR = path.join(os.homedir(), 'Documents/SYNK-보관함/조사/디자인참고_20261106/AI매뉴얼웹북_20261130/시안참고/shots');
const run = args => { const r = spawnSync('python', args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }); if (r.status !== 0) throw new Error(r.stderr || r.stdout); return r.stdout; };

const src = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-draft-'));
fs.writeFileSync(path.join(tmp, 'chars.txt'), src, 'utf8');
run([FONTPY, 'sans', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), path.join(tmp, 'chars.txt'), path.join(tmp, 'sans.woff2')]);
run([FONTPY, 'mono', path.join(FONTS, 'DM_Mono/DMMono-Medium.ttf'), path.join(tmp, 'mono.woff2')]);
// 명조는 쓰인 글자만 남긴다(이름 칸은 Noto라 예약 이름이 없다)
run(['-c', [
  'import sys', 'from fontTools import subset', 'from fontTools.ttLib import TTFont',
  'f=TTFont(sys.argv[1]); t=open(sys.argv[2],encoding="utf-8").read(); cm=f.getBestCmap()',
  'keep=sorted({ord(c) for c in t}|set(range(32,127)))', 'keep=[u for u in keep if u in cm]',
  'o=subset.Options(); o.flavor="woff2"; o.layout_features=["*"]; s=subset.Subsetter(o); s.populate(unicodes=keep); s.subset(f); f.flavor="woff2"; f.save(sys.argv[3])',
].join('\n'), SERIF, path.join(tmp, 'chars.txt'), path.join(tmp, 'serif.woff2')]);
const b64 = f => fs.readFileSync(path.join(tmp, f)).toString('base64');
const faces = [
  `@font-face{font-family:'SYNK Sans';src:url(data:font/woff2;base64,${b64('sans.woff2')}) format('woff2');font-weight:100 900;font-display:swap}`,
  `@font-face{font-family:'SYNK Serif';src:url(data:font/woff2;base64,${b64('serif.woff2')}) format('woff2');font-weight:300;font-display:swap}`,
  `@font-face{font-family:'SYNK Mono';src:url(data:font/woff2;base64,${b64('mono.woff2')}) format('woff2');font-weight:500;font-display:swap}`,
].join('\n');
const out = src.replace('/*FONTS*/', () => faces);
fs.writeFileSync(path.join(HERE, '시안.html'), out, 'utf8');
console.log(`시안.html ${Math.round(Buffer.byteLength(out) / 1024)}KB`);

const i = process.argv.indexOf('--참고');
if (i > 0) {
  const target = process.argv[i + 1];
  const pick = {
    a: [['stripe-press-1440-0.jpg', 'Stripe Press 첫 화면 — 책 한 권을 실물처럼, 가는 명조 제목 줄'], ['stripe-press-book-1440-0.jpg', 'Stripe Press 책 쪽 — 어두운 올리브 바탕, 대괄호 꼬리표, 크림색 글']],
    b: [['linear-changelog-1440-0.jpg', 'Linear 변경 기록 — 검정 바탕, 날짜 단과 세로선, 맨 위 주에만 색 점'], ['linear-changelog-390-0.jpg', 'Linear 변경 기록 휴대폰 폭'], ['readwise-reader-1440-0.jpg', 'Readwise Reader — 검정 바탕 위 번지는 빛 하나']],
    c: [['fin-1440-0.jpg', 'Fin — 100px · 굵기 300 명조 큰 제목과 실물 하나'], ['ramp-1440-0.jpg', 'Ramp — 큰 문장 아래 숫자 띠, 강조색 하나']],
  };
  const R = {};
  for (const [v, list] of Object.entries(pick)) {
    R[v] = list.map(([f, cap]) => {
      const p = path.join(REFDIR, f);
      if (!fs.existsSync(p)) return null;
      const small = path.join(tmp, 'r-' + f);
      run(['-c', 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB"); im.thumbnail((960,960)); im.save(sys.argv[2],quality=72)', p, small]);
      return { src: 'data:image/jpeg;base64,' + fs.readFileSync(small).toString('base64'), cap };
    }).filter(Boolean);
  }
  const withRefs = out.replace('<!--REFS-->', () => `<script>window.REFS=${JSON.stringify(R)}</script>`);
  fs.writeFileSync(target, withRefs, 'utf8');
  console.log(`참고 포함 판 ${target} ${Math.round(Buffer.byteLength(withRefs) / 1024)}KB`);
}
fs.rmSync(tmp, { recursive: true, force: true });
