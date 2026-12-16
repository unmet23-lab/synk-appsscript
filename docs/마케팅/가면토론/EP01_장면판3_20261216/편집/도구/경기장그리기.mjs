// 가면 토론 셋째 장면 — 경기장 흑백 화면 컷(M1 M2 M3 M7 M11 M17~M20)을 경기장.html로 찍어 편집/그래픽/<컷>.mp4로 묶는다. 판 길이 합은 컷표 dur와 같다.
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
.tile .meta{display:none}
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
.big i{font-style:normal;font-weight:300;font-size:120px;color:var(--dim);align-self:center}
</style>`);
const 임시 = path.join(밖, '_경기장.html'); fs.writeFileSync(임시, html);
const 글자들 = 'ABCDEFGH'.split('');
const 타일 = (f) => 글자들.map((g) => ({ 글자: g, 말함: false, 탈락: false, 공개: null, 고름: false, 꼬리: '', ...f(g) }));
const 큰 = (h) => ({ html: `<div class="big">${h}</div>` });
const 바탕 = { 회차번호: '01', 미션번호: '', 미션이름: '일대일 맞장' };
const 떨어짐 = (g) => g === 'G' || g === 'F';
const 기본 = (g) => ({ 탈락: 떨어짐(g), 꼬리: g === 'H' ? '찬성' : g === 'E' ? '반대' : '' });
const 주제 = { 종류: '미션', 머리: '일대일 맞장 첫 판', 제목: '2,000원짜리 포장 전용 아메리카노를 따로 내놓아야 할까', 글: '가게 안 아메리카노는 4,500원\n길 건너 커피는 1,500원' };
const 발언 = (글자, 역할, 보조, 글) => ({ ...바탕, 본판: { 종류: '발언', 글자, 역할, 보조, 글 }, 타일: 타일((g) => ({ ...기본(g), 말함: g === 글자 })) });
const 점수 = { A: [7, 8], B: [7, 9], C: [7, 9], D: [7, 9], F: [6, 8], G: [4, 8] };
const 점수판 = (n, 합) => ({ ...바탕, 본판: { 종류: '점수표', 머리: '점수', 제목: '심사위원 여섯이 매긴 점수', 선수: [{ 말: 'H 찬성' }, { 말: 'E 반대' }],
  줄: Object.entries(점수).slice(0, n).map(([g, v]) => ({ 글자: g, 점수: v, 강조: 떨어짐(g) })), 합계: 합 ? [38, 51] : null }, 타일: 타일((g) => ({ ...기본(g), 말함: g === 'H' || g === 'E' })) });
const 컷 = {
  M1: [[{ ...바탕, 본판: { ...주제 }, 타일: 타일((g) => ({ 탈락: 떨어짐(g) })) }, 2.6],
    [{ ...바탕, 본판: { ...주제, 대진: [{ 말: '찬성', 글자: 'H' }, { 말: '반대', 글자: 'E' }] }, 타일: 타일((g) => ({ ...기본(g), 말함: g === 'H' || g === 'E' })) }, 2.4]],
  M2: [[큰('<div><b>H</b><span>찬성</span></div><i class="hide">대</i><div class="hide"><b>E</b><span>반대</span></div>'), 0.9],
    [큰('<div><b>H</b><span>찬성</span></div><i>대</i><div><b>E</b><span>반대</span></div>'), 3.0]],
  M3: [[발언('H', '참가자 H의 주장', '찬성', '사장님은 2,000원짜리 포장 전용 아메리카노를 따로 내놓아야 합니다.'), 5.0]],
  M7: [[발언('E', '참가자 E의 주장', '반대', '사장님은 2,000원짜리 포장 커피를 내놓으면 안 됩니다.'), 3.9]],
  M11: [[발언('E', '참가자 E의 반박', '반대', '단골이 길을 안 건넌 건 값이 아니라 이 집 커피가 좋아서입니다.'), 3.05]],
  M17: [[점수판(0, false), 0.4], ...[1, 2, 3, 4].map((n) => [점수판(n, false), 0.6]), [점수판(4, false), 0.6]],
  M18: [[점수판(4, false), 0.3], [점수판(5, false), 0.6], [점수판(6, false), 0.7], [점수판(6, true), 1.8]],
  M19: [[큰('<div><b>51</b><span>E 반대</span></div><i class="hide">대</i><div class="hide"><b>38</b><span>H 찬성</span></div>'), 0.7],
    [큰('<div><b>51</b><span>E 반대</span></div><i>대</i><div class="dim"><b>38</b><span>H 찬성</span></div>'), 4.1]],
  M20: [[{ ...바탕, 본판: { 종류: '미션', 머리: '일대일 맞장 첫 판', 제목: 'E가 이기고 H가 떨어집니다', 글: 'H가 어떤 AI인지는 대결이 다 끝난 뒤에 공개합니다' }, 타일: 타일((g) => ({ ...기본(g), 말함: g === 'E' })) }, 0.1],
    [{ ...바탕, 본판: { 종류: '미션', 머리: '일대일 맞장 첫 판', 제목: 'E가 이기고 H가 떨어집니다', 글: 'H가 어떤 AI인지는 대결이 다 끝난 뒤에 공개합니다' }, 타일: 타일((g) => ({ ...기본(g), 탈락: 떨어짐(g) || g === 'H', 말함: g === 'E' })) }, 4.9]],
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
