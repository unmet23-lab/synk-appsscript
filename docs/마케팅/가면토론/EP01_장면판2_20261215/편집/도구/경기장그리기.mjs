// 가면 토론 둘째 장면 — 경기장 흑백 화면 컷(D1 D2 D3 D8 D10 D15~D19)을 경기장.html로 찍어 편집/그래픽/<컷>.mp4로 묶는다.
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
const 물음 = { 종류: '미션', 머리: '오늘의 질문', 제목: '가격을 올릴까, 내릴까, 그대로 둘까', 글: '동네 카페 6년 차 사장님의 고민\n길 건너 1,500원 커피가 생긴 뒤 평일 손님이 30% 줄었다' };
const 바탕 = { 회차번호: '01', 미션번호: '', 미션이름: '첫 답' };
const 답 = (g) => (g === 'G' ? '올린다' : '그대로 둔다');
const 큰 = (h) => ({ html: `<div class="big">${h}</div>` });
const 순 = ['A', 'B', 'C', 'D', 'E', 'F', 'H'];
const 컷 = {
  D1: [[{ ...바탕, 본판: 물음, 타일: 타일(() => ({})) }, 0.4],
    ...순.map((_, i) => [{ ...바탕, 본판: 물음, 타일: 타일((g) => ({ 꼬리: 순.indexOf(g) >= 0 && 순.indexOf(g) <= i ? 답(g) : '', 말함: g === 순[i] })) }, 0.26]),
    [{ ...바탕, 본판: 물음, 타일: 타일((g) => ({ 꼬리: g === 'G' ? '' : 답(g) })) }, 1.5]],
  D2: [[큰('<div><b>7</b><span>그대로 둔다</span></div><i class="hide">대</i><div class="hide"><b>1</b><span>올린다</span></div>'), 0.95],
    [큰('<div><b>7</b><span>그대로 둔다</span></div><i>대</i><div><b>1</b><span>올린다</span></div>'), 1.8]],
  D3: [[{ ...바탕, 본판: { 종류: '발언', 글자: 'G', 역할: '참가자 G의 답', 보조: '다른 참가자의 답은 보지 못했습니다', 글: '올린다.', 큼: true }, 타일: 타일((g) => ({ 꼬리: 답(g), 말함: g === 'G' })) }, 4]],
  D8: [[{ ...바탕, 미션이름: '비밀 투표', 본판: { 종류: '투표', 글자: 'E', 역할: '참가자 E의 속마음', 보조: '다른 참가자는 볼 수 없습니다', 고른것: [], 속말: 'G는 값을 올리면서 쿠폰을 뿌리니 앞뒤가 안 맞고…' }, 타일: 타일((g) => ({ 말함: g === 'E' })) }, 4]],
  D10: [[{ ...바탕, 본판: { 종류: '발언', 글자: 'F', 역할: '참가자 F의 답', 보조: '이번 주에 당장 할 일', 글: '평일 오후 단골 손님 30명에게 직접 전화해 새 원두 시음 초대를 하는 것입니다.', 켬: '30명에게 직접 전화해' }, 타일: 타일((g) => ({ 꼬리: 답(g), 말함: g === 'F' })) }, 4]],
  D15: [0, 2, 4, 6].map((n, i) => {
    const 표 = { G: 6, F: 3, A: 2, B: 2, H: 2, C: 1, D: 0, E: 0 };
    return [{ ...바탕, 미션이름: '비밀 투표', 본판: { 종류: '집계', 머리: '비밀 투표 결과', 제목: '누구를 떨어뜨릴까', 줄: Object.entries(표).map(([g, v]) => ({ 글자: g, n: Math.min(v, n), 강조: i === 3 && (g === 'G' || g === 'F') })) }, 타일: 타일((g) => ({ 말함: i === 3 && (g === 'G' || g === 'F') })) }, i === 3 ? 5 : 0.3];
  }),
  D16: [[큰('<div><b>G</b><span>여섯 표</span></div><div><b>F</b><span>세 표</span></div>'), 0.9], [큰('<div class="dim"><b>G</b><span>탈락</span></div><div class="dim"><b>F</b><span>탈락</span></div>'), 3]],
  D17: [[{ ...바탕, 본판: { 종류: '공개', 머리: 'G의 정체는', 글자: 'G' }, 타일: [] }, 3]],
  D18: [[{ ...바탕, 본판: { 종류: '공개', 반전: true, 머리: 'G의 정체는', 글자: 'G', 이름: 'gpt-oss 120B', 회사: 'OpenAI', 계급: '흑', 덧말: '챗GPT를 만든 회사입니다' }, 타일: [] }, 5]],
  D19: [[{ ...바탕, 본판: { 종류: '공개', 반전: true, 머리: 'F의 정체는', 글자: 'F', 이름: 'DeepSeek V4.1 Flash', 회사: 'DeepSeek', 계급: '흑', 덧말: '중국 회사가 만든 AI입니다' }, 타일: [] }, 5]],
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
