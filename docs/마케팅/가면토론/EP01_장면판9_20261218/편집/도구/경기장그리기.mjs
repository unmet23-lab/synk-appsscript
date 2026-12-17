// 가면 토론 아홉째 장면(다음 날 아침) — 경기장 흑백 화면 컷(P8~P11)을 경기장.html로 찍어 편집/그래픽/<컷>.mp4로 묶는다. 판 길이 합은 컷표 dur와 같다.
// P8은 둘째 장면 첫 답 판(D1)과 같은 판에서 H 칸만 켜고, P9 · P10은 H의 첫 답 원문(EP01_장면판_결과.json 미션1, 고치지 않음)을 문단째 세운 뒤 한 문장만 남긴다. P11은 첫 장면 제목 카드(C9)에 SYNK 브리핑을 더한다.
// 사용: node 경기장그리기.mjs <편 폴더>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { createRequire } from 'node:module'; import { spawnSync } from 'node:child_process';
const 뿌리 = 'C:/Users/q1212/Documents/SYNK-appsscript'; const 편 = path.resolve(process.argv[2]);
const 밖 = path.join(편, '편집', '그래픽'); fs.mkdirSync(밖, { recursive: true });
const 글꼴 = pathToFileURL(path.join(뿌리, 'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts')).href;
const 결과 = JSON.parse(fs.readFileSync(path.join(뿌리, 'docs/마케팅/가면토론/EP01_장면판_결과.json'), 'utf8'));
const H답 = 결과.미션1.답.find((x) => x.글자 === 'H').원문;
const 한문장 = '옆집이 쉽게 못 베끼는 것은 익숙한 자리와 이름을 불러 주는 한마디다.';
if (!H답.includes(한문장)) throw new Error('H 원문에 그 문장이 없다');
const 제목그림 = pathToFileURL(path.join(뿌리, 'docs/마케팅/가면토론/EP01_장면판_20261215/정지/C9.png')).href;
const html = fs.readFileSync(path.join(뿌리, 'tools/가면토론/경기장.html'), 'utf8').replaceAll('../../docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts', 글꼴)
  .replace('</style>', `
/* 장면판에서 더한 것: 칸 안의 답 한 줄 */
.tile .tag{left:20px;right:auto;top:auto;bottom:18px;font-size:27px;font-weight:700;letter-spacing:-.03em;color:var(--paper)}
.tile.on .tag{color:var(--ink)} .tile.out .tag{color:var(--faint)}
.tile .meta{display:none}
/* 아홉째 장면: H의 첫 답 원문 판 */
.orig{position:absolute;inset:0;padding:150px 210px 0;transform-origin:50% 50%}
.orig .k{font-family:var(--mix);font-size:30px;font-weight:300;color:var(--dim);letter-spacing:.01em}
.orig .k b{font-weight:800;color:var(--paper);margin-right:18px;font-size:34px}
.orig p{margin-top:54px;font-size:47px;font-weight:500;line-height:1.62;letter-spacing:-.035em;color:var(--paper)}
.orig p span{transition:none}
.orig.dimmed p span{color:var(--faint)} .orig.dimmed p span.key{color:var(--paper);font-weight:700}
.orig.zoom .k{visibility:hidden}
.orig .foot2{position:absolute;left:210px;bottom:120px;font-size:30px;font-weight:500;color:var(--dim);letter-spacing:-.02em}
.orig .foot2 b{font-family:var(--mix);font-weight:700;color:var(--paper);margin-right:14px}
.title{position:absolute;inset:0;background:#0a0a0a url('${제목그림}') center/cover no-repeat}
.title .brand2{position:absolute;left:0;right:0;top:770px;text-align:center;font-size:44px;font-weight:600;color:rgba(255,255,255,.62);letter-spacing:-.02em}
.title .brand2 b{font-family:var(--logo);font-weight:700;letter-spacing:-.03em;margin-right:12px}
</style>`);
const 임시 = path.join(밖, '_경기장.html'); fs.writeFileSync(임시, html);
const 글자들 = 'ABCDEFGH'.split('');
const 타일 = (f) => 글자들.map((g) => ({ 글자: g, 말함: false, 탈락: false, 공개: null, 고름: false, 꼬리: '', ...f(g) }));
const 물음 = { 종류: '미션', 머리: '오늘의 질문', 제목: '가격을 올릴까, 내릴까, 그대로 둘까', 글: '동네 카페 6년 차 사장님의 고민\n길 건너 1,500원 커피가 생긴 뒤 평일 손님이 30% 줄었다' };
const 바탕 = { 회차번호: '01', 미션번호: '', 미션이름: '첫 답' };
const 답 = (g) => (g === 'G' ? '올린다' : '그대로 둔다');
const 문장들 = H답.split(/(?<=[.?!])\s+/);
const 원문판 = (흐림) => ({ html: `<div class="orig${흐림 ? ' dimmed' : ''}"><div class="k"><b>H</b>맨 처음 질문에 쓴 첫 답 · 원문 그대로</div>
<p>${문장들.map((s) => `<span class="${s === 한문장 ? 'key' : ''}">${s}</span>`).join(' ')}</p>
<div class="foot2"><b>H</b>Grok 4.7 · xAI · 세 번째로 떨어짐</div></div>`, 줌: 흐림 ? 1.22 : 0 });
const 컷 = {
  P8: [[{ ...바탕, 본판: 물음, 타일: 타일((g) => ({ 꼬리: 답(g) })) }, 0.6],
    [{ ...바탕, 본판: 물음, 타일: 타일((g) => ({ 꼬리: 답(g), 말함: g === 'H' })) }, 2.8]],
  P9: [[원문판(false), 2.2]],
  P10: [[{ ...원문판(false), 줌: 1.22 }, 0.3], [원문판(true), 4.7]],
  P11: [[{ html: `<div class="title"><div class="brand2"><b>SYNK</b>브리핑</div></div>` }, 4.6]],
};
const 어둡게 = { P11: [3.8, 0.8] };   // 끝 화면은 마지막 0.8초에 어두워진다
const { chromium } = createRequire(뿌리 + '/package.json')('playwright');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--force-color-profile=srgb'] });
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(임시).href);
  for (const [이름, 판들] of Object.entries(컷)) {
    const 줄 = [];
    for (const [i, [s, 초]] of 판들.entries()) {
      await page.evaluate(async (x) => {
        if (x.html) {
          document.getElementById('stage').innerHTML = x.html; await document.fonts.ready;
          const o = document.querySelector('.orig'); const k = o && o.querySelector('.key');
          if (o && k && x.줌) {   // 한 문장이 화면 가운데 오도록 당겨 든다
            const r = k.getBoundingClientRect(); const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
            o.classList.add('zoom'); o.style.transform = `translate(${960 - cx}px, ${540 - cy}px) scale(${x.줌})`; o.style.transformOrigin = `${cx}px ${cy}px`;
          }
          await new Promise((res) => document.querySelector('.title') ? new Image().decode().then(res, res) : res());
          return 1;
        }
        return window.그리기(x);
      }, s);
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(밖, `${이름}_${i}.png`) }); 줄.push(`file '${이름}_${i}.png'\nduration ${초}`);
    }
    const 끝 = 판들.length - 1; 줄.push(`file '${이름}_${끝}.png'`);
    fs.copyFileSync(path.join(밖, `${이름}_${끝}.png`), path.join(편, '시안', `${이름}.png`));
    fs.writeFileSync(path.join(밖, `${이름}.txt`), 줄.join('\n') + '\n');
    const vf = 'fps=24,format=yuv420p' + (어둡게[이름] ? `,fade=t=out:st=${어둡게[이름][0]}:d=${어둡게[이름][1]}` : '');
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(밖, `${이름}.txt`), '-vf', vf, '-c:v', 'libx264', '-crf', '12', path.join(밖, `${이름}.mp4`)]);
    if (r.status) throw new Error(`${이름} ${r.stderr}`);
    console.log(이름, 판들.length);
  }
} finally { await b.close(); }
