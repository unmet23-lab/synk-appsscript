// 가면 토론 여섯째 장면 — 경기장 흑백 화면 컷(M2~M8 · M10 · M11)을 경기장.html로 찍어 편집/그래픽/<컷>.mp4로 묶는다. 판 길이 합은 컷표 dur와 같다.
// 사용: node 경기장그리기.mjs <편 폴더>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { createRequire } from 'node:module'; import { spawnSync } from 'node:child_process';
const 뿌리 = 'C:/Users/q1212/Documents/SYNK-appsscript'; const 편 = path.resolve(process.argv[2]);
const 밖 = path.join(편, '편집', '그래픽'); fs.mkdirSync(밖, { recursive: true });
const 글꼴 = pathToFileURL(path.join(뿌리, 'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts')).href;
const html = fs.readFileSync(path.join(뿌리, 'tools/가면토론/경기장.html'), 'utf8').replaceAll('../../docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts', 글꼴)
  .replace('</style>', `
/* 장면판에서 더한 것: 칸 안의 답 한 줄과 전면 큰 글자 */
.tile .tag{left:20px;right:auto;top:auto;bottom:18px;font-size:27px;font-weight:700;letter-spacing:-.03em;color:var(--paper)}
.tile.on .tag{color:var(--ink)} .tile.out .tag{color:var(--faint)}
.big.three{gap:230px}.big.three b{font-size:470px}
.big{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:150px}
.big div{display:flex;flex-direction:column;align-items:flex-start}
.big b{font-family:var(--mix);font-size:560px;font-weight:800;line-height:.78;letter-spacing:-.07em}
.big span{font-size:56px;font-weight:700;letter-spacing:-.04em;margin-top:64px}
.big .hide{visibility:hidden} .big .dim{color:var(--faint)}
.say,.say.long{font-size:84px;font-weight:800;letter-spacing:-.05em;line-height:1.3;margin-top:64px}
.say.huge{font-size:230px;letter-spacing:-.07em;line-height:1;margin-top:120px}
.say em{font-style:normal;color:var(--faint)}
.who .role{font-size:36px}.who .role span{font-size:28px}
.inner{top:250px;bottom:auto;padding:48px 52px 60px}.inner .k{font-size:30px}.inner p{font-size:76px;font-weight:800;letter-spacing:-.05em;line-height:1.3;margin-top:36px}
.qcard .k{font-size:28px}
.full .name{letter-spacing:-.045em;word-spacing:.06em}.full .co{font-size:64px;margin-top:36px}.full .co2{font-size:48px;font-weight:500;margin-top:22px}
.full.inv .co2{color:rgba(10,10,10,.62)}.full .k{font-size:40px}
.qcard h2{white-space:pre-line}
.big i{font-style:normal;font-weight:300;font-size:120px;color:var(--dim);align-self:center}
</style>`);
const 임시 = path.join(밖, '_경기장.html'); fs.writeFileSync(임시, html);
const 글자들 = 'ABCDEFGH'.split('');
const 타일 = (f) => 글자들.map((g) => ({ 글자: g, 말함: false, 탈락: false, 공개: null, 고름: false, 꼬리: '', ...f(g) }));
const 큰 = (h, 셋) => ({ html: `<div class="big${셋 ? ' three' : ''}">${h}</div>` });
const 바탕 = { 회차번호: '01', 미션번호: '', 미션이름: '정체 공개' };
const 정체 = { G: { 이름: 'gpt-oss 120B', 계급: '흑' }, F: { 이름: 'DeepSeek V4.1 Flash', 계급: '흑' }, H: { 이름: 'Grok 4.7', 계급: '백' }, B: { 이름: 'Gemma 4 26B', 계급: '흑' }, C: { 이름: 'GPT 6.3 Astra', 계급: '백' } };
const 검은 = (g) => [{ ...바탕, 본판: { 종류: '공개', 머리: `${g}의 정체는`, 글자: g }, 타일: [] }];
const 흰 = (g, 회사, 덧말) => [{ ...바탕, 본판: { 종류: '공개', 반전: true, 머리: `${g}의 정체는`, 글자: g, 이름: 정체[g].이름, 회사, 계급: 정체[g].계급, 덧말 }, 타일: [] }];
const 남은판 = { 종류: '미션', 머리: '일대일 맞장 끝', 제목: '떨어진 다섯 가운데\n둘은 유료 AI였습니다', 글: '남은 E, D, A가 결승에 오릅니다' };
const 칸 = (켬) => 타일((g) => (정체[g] ? { 탈락: true, 공개: 정체[g] } : { 말함: 켬 }));
const 컷 = {
  M2: [[큰('<div><b>H</b><span>38점</span></div><div><b>B</b><span>39점</span></div><div><b>C</b><span>43점</span></div>', true), 1.0],
    [큰('<div class="dim"><b>H</b><span>탈락</span></div><div class="dim"><b>B</b><span>탈락</span></div><div class="dim"><b>C</b><span>탈락</span></div>', true), 1.8]],
  M3: [[...검은('H'), 1.4]],
  M4: [[...흰('H', 'xAI', '일론 머스크가 세운 회사입니다'), 4.8]],
  M5: [[...검은('B'), 1.2]],
  M6: [[...흰('B', 'Google', '구글이 누구나 쓰도록 풀어 둔 AI입니다'), 4.6]],
  M7: [[...검은('C'), 3.4]],
  M8: [[...흰('C', 'OpenAI', '챗GPT를 만든 회사의 최상위 모델입니다'), 4.8]],
  M10: [[{ ...바탕, 본판: { ...남은판 }, 타일: 칸(false) }, 2.8], [{ ...바탕, 본판: { ...남은판 }, 타일: 칸(true) }, 2.0]],
  M11: [[큰('<div><b>E</b><span>결승</span></div><div><b>D</b><span>결승</span></div><div><b>A</b><span>결승</span></div>', true), 4.9]],
};
const { chromium } = createRequire(뿌리 + '/package.json')('playwright');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--force-color-profile=srgb'] });
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(임시).href);
  for (const [이름, 판들] of Object.entries(컷)) {
    const 줄 = [];
    for (const [i, [s, 초]] of 판들.entries()) {
      await page.evaluate((x) => { if (x.html) { document.getElementById('stage').innerHTML = x.html; return document.fonts.ready.then(() => 1); } return window.그리기(x).then(() => { const e = document.querySelector('.say'); if (e && x.본판.큼) e.className = 'say huge'; if (e && x.본판.켬) { const [a, b] = x.본판.글.split(x.본판.켬); e.innerHTML = `<em>${a}</em>${x.본판.켬}<em>${b}</em>`; } }); }, s);
      await page.waitForTimeout(120);
      await page.screenshot({ path: path.join(밖, `${이름}_${i}.png`) }); 줄.push(`file '${이름}_${i}.png'\nduration ${초}`);
    }
    const 끝 = 판들.length - 1; 줄.push(`file '${이름}_${끝}.png'`);
    fs.copyFileSync(path.join(밖, `${이름}_${끝}.png`), path.join(편, '시안', `${이름}.png`));
    fs.writeFileSync(path.join(밖, `${이름}.txt`), 줄.join('\n') + '\n');
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(밖, `${이름}.txt`), '-vf', 'fps=24,format=yuv420p', '-c:v', 'libx264', '-crf', '12', path.join(밖, `${이름}.mp4`)]);
    if (r.status) throw new Error(`${이름} ${r.stderr}`);
    console.log(이름, 판들.length);
  }
} finally { await b.close(); }
