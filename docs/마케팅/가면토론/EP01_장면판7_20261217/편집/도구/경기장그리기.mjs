// 가면 토론 일곱째 장면(결승) — 경기장 흑백 화면 컷(M1~M4 · M7 · M11 · M16~M18)을 경기장.html로 찍어 편집/그래픽/<컷>.mp4로 묶는다. 판 길이 합은 컷표 dur와 같다.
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
.tile.pick .tag{left:auto;right:16px;top:14px;bottom:auto;font-size:24px;color:var(--paper)}
</style>`);
const 임시 = path.join(밖, '_경기장.html'); fs.writeFileSync(임시, html);
const 글자들 = 'ABCDEFGH'.split('');
const 타일 = (f) => 글자들.map((g) => ({ 글자: g, 말함: false, 탈락: false, 공개: null, 고름: false, 꼬리: '', ...f(g) }));
const 큰 = (h) => ({ html: `<div class="big">${h}</div>` });
const 바탕 = { 회차번호: '01', 미션번호: '', 미션이름: '결승' };
const 정체 = { G: { 이름: 'gpt-oss 120B', 계급: '흑' }, F: { 이름: 'DeepSeek V4.1 Flash', 계급: '흑' }, H: { 이름: 'Grok 4.7', 계급: '백' }, B: { 이름: 'Gemma 4 26B', 계급: '흑' }, C: { 이름: 'GPT 6.3 Astra', 계급: '백' } };
// 떨어진 다섯은 정체를 단 채 흐리게, 배심이 되면 둘레가 서고 「배심」 꼬리가 붙는다
const 칸 = (말함들, 배심) => 타일((g) => (정체[g] ? { 탈락: true, 공개: 정체[g], ...(배심 ? { 고름: true, 꼬리: '배심' } : {}) } : { 말함: 말함들.includes(g) }));
const 물음 = { 종류: '미션', 머리: '결승 · 최후 변론', 제목: '사장님에게 내일 아침\n딱 하나만 시킨다면', 글: '남은 E, D, A가 처방을 하나씩 내놓습니다' };
const 배심판 = { 종류: '미션', 머리: '결승 · 우승은 투표로', 제목: '앞서 떨어진 다섯이\n우승자를 뽑습니다', 글: 'G, F, H, B, C가 배심이 됩니다' };
const 발언 = (글자, 역할, 보조, 글, 켬) => ({ ...바탕, 본판: { 종류: '발언', 글자, 역할, 보조, 글, ...(켬 ? { 켬 } : {}) }, 타일: 칸([글자], true) });
const 컷 = {
  M1: [[{ ...바탕, 본판: { ...물음 }, 타일: 칸([], false) }, 0.9], [{ ...바탕, 본판: { ...물음 }, 타일: 칸(['E', 'D', 'A'], false) }, 2.1]],
  M2: [[큰('<div><b>1</b><span>내일 아침, 딱 하나</span></div>'), 2.6]],
  M3: [[{ ...바탕, 본판: { ...배심판 }, 타일: 칸(['E', 'D', 'A'], false) }, 0.8], [{ ...바탕, 본판: { ...배심판 }, 타일: 칸(['E', 'D', 'A'], true) }, 3.4]],
  M4: [[발언('E', '참가자 E의 변론', '결승', '내일 아침 첫 단골께 딱 하나만 물으세요.'), 3.6]],
  M7: [[발언('D', '참가자 D의 변론', '결승', '내일 아침엔 가게에서 가장 많이 남는 간식 하나를 계산대 바로 앞에 내놓으세요.'), 5.0]],
  M11: [[발언('A', '참가자 A의 변론', '결승', '내일 아침 단골 열 분께 전화해 어제 먹었던 메뉴를 묻고, 가장 많이 나온 것을 오픈과 동시에 준비하세요.'), 5.0]],
  M16: [[큰('<div><b>D</b><span>짚은 쪽</span></div><i class="hide">→</i><div class="hide"><b>E</b><span>짚힌 쪽</span></div>'), 0.6],
    [큰('<div><b>D</b><span>짚은 쪽</span></div><i>→</i><div><b>E</b><span>짚힌 쪽</span></div>'), 2.4]],
  M17: [[발언('D', '참가자 D의 지목', 'E에게', '반면 E는 단골이 오는 이유를 몰라 물어보고 정하라더니, 곧바로 커피가 좋아서 온다고 단정해 스스로 말을 뒤집었습니다.', '커피가 좋아서 온다고 단정해'), 4.2]],
  M18: [[발언('E', '참가자 E의 반론', 'D에게', 'D님, 방금 제 변론에 그런 단정은 없습니다.'), 4.0]],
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
