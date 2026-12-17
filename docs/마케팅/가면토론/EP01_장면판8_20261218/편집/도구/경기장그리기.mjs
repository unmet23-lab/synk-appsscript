// 가면 토론 여덟째 장면(마지막 가면) — 경기장 흑백 화면 컷(M1 · M2 · M4~M17)을 경기장.html로 찍어 편집/그래픽/<컷>.mp4로 묶는다. 판 길이 합은 컷표 dur와 같다.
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
/* 여덟째 장면: 정체표를 화면 높이에 맞게 키운다 */
.board>div{height:340px;padding:28px 30px}.board .L{font-size:120px}.board .nm{font-size:38px;white-space:nowrap}.board .cs{font-size:25px;margin-top:10px}.board .pl{font-size:30px}
</style>`);
const 임시 = path.join(밖, '_경기장.html'); fs.writeFileSync(임시, html);
const 글자들 = 'ABCDEFGH'.split('');
const 타일 = (f) => 글자들.map((g) => ({ 글자: g, 말함: false, 탈락: false, 공개: null, 고름: false, 꼬리: '', ...f(g) }));
const 큰 = (h, 셋) => ({ html: `<div class="big${셋 ? ' three' : ''}">${h}</div>` });
const 바탕 = { 회차번호: '01', 미션번호: '', 미션이름: '결승 투표' };
const 정체 = { A: { 이름: 'Qwen 3.6 35B', 회사: 'Alibaba', 계급: '흑' }, B: { 이름: 'Gemma 4 26B', 회사: 'Google', 계급: '흑' }, C: { 이름: 'GPT 6.3 Astra', 회사: 'OpenAI', 계급: '백' },
  D: { 이름: 'Gemini 4 Carbon', 회사: 'Google', 계급: '백' }, E: { 이름: 'Claude Fable 5.2', 회사: 'Anthropic', 계급: '백' }, F: { 이름: 'DeepSeek V4.1 Flash', 회사: 'DeepSeek', 계급: '흑' },
  G: { 이름: 'gpt-oss 120B', 회사: 'OpenAI', 계급: '흑' }, H: { 이름: 'Grok 4.7', 회사: 'xAI', 계급: '백' } };
const 배심 = ['G', 'F', 'H', 'B', 'C'];
// 배심 다섯은 정체를 단 채 흐리게, 표를 던지면 둘레가 서고 「A에게 · E에게」 꼬리가 붙는다. 결승 셋은 켜 둔다
const 칸 = (던짐 = {}, 배심켬 = false) => 타일((g) => (배심.includes(g)
  ? { 탈락: true, 공개: 정체[g], ...(던짐[g] ? { 고름: true, 꼬리: `${던짐[g]}에게` } : 배심켬 ? { 고름: true, 꼬리: '배심' } : {}) }
  : { 말함: true }));
const 집계 = (n, 던짐) => ({ ...바탕, 본판: { 종류: '집계', 머리: '결승 투표', 제목: '앞서 떨어진 다섯이 한 표씩', 줄: [['E', n.E], ['A', n.A], ['D', n.D]].map(([g, v]) => ({ 글자: g, n: v, 강조: n.E >= 4 && g === 'E' })) }, 타일: 칸(던짐) });
const 검은 = (g) => [{ ...바탕, 본판: { 종류: '공개', 머리: `${g}의 정체는`, 글자: g }, 타일: [] }];
const 흰 = (g, 덧말, 확대) => [{ ...바탕, 본판: { 종류: '공개', 반전: true, 머리: `${g}의 정체는`, 글자: g, 이름: 정체[g].이름, 회사: 정체[g].회사, 계급: 정체[g].계급, 덧말 }, 타일: [], 확대 }];
const 밝힘 = (큰줄) => 큰(`<div style="align-items:center"><span style="margin:0 0 60px;font-size:46px;font-weight:500;color:var(--dim)">E를 열기 전에 먼저 밝힙니다</span><b style="font-size:150px;line-height:1.12;letter-spacing:-.055em;text-align:center${큰줄 ? '' : ';visibility:hidden'}">이 진행 글은<br>Claude가 씁니다</b></div>`);
const 가면판 = { 종류: '미션', 머리: '가면과 투표', 제목: '가면 글자는 제비뽑기로\n투표는 먼저 떨어진 다섯 AI가', 글: '제비뽑기 씨앗 가면토론-EP01-20261215' };
const 결과 = { E: '우승, 네 표', A: '결승 2위, 한 표', D: '결승 3위', C: '셋째 맞장 탈락', B: '둘째 맞장 탈락', H: '첫째 맞장 탈락', F: '첫 투표 탈락', G: '첫 투표 탈락' };
const 컷 = {
  M1: [[집계({ E: 0, A: 0, D: 0 }, {}), 3.2]],
  M2: [[큰('<div><b>G</b><span>배심</span></div><i class="hide">→</i><div class="hide"><b>A</b><span>첫 표</span></div>'), 1.0],
    [큰('<div><b>G</b><span>배심</span></div><i>→</i><div><b>A</b><span>첫 표</span></div>'), 4.0]],
  M4: [[집계({ E: 0, A: 1, D: 0 }, { G: 'A', F: 'E' }), 1.7], [집계({ E: 1, A: 1, D: 0 }, { G: 'A', F: 'E' }), 0.7]],
  M5: [[{ ...바탕, 본판: { 종류: '발언', 글자: 'F', 역할: '배심 F의 한마디', 보조: 'E에게 한 표', 글: '단골의 이유를 먼저 묻는 태도가 끝까지 가장 믿음직했습니다.' }, 타일: 칸({ G: 'A', F: 'E' }) }, 5.0]],
  M6: [[집계({ E: 1, A: 1, D: 0 }, { G: 'A', F: 'E', H: 'E', B: 'E', C: 'E' }), 0.3], [집계({ E: 2, A: 1, D: 0 }, { G: 'A', F: 'E', H: 'E', B: 'E', C: 'E' }), 0.12],
    [집계({ E: 3, A: 1, D: 0 }, { G: 'A', F: 'E', H: 'E', B: 'E', C: 'E' }), 0.12], [집계({ E: 4, A: 1, D: 0 }, { G: 'A', F: 'E', H: 'E', B: 'E', C: 'E' }), 2.66]],
  M7: [[큰('<div><b>E</b><span>네 표</span></div><div><b>A</b><span>한 표</span></div><div><b>D</b><span>0표</span></div>', true), 1.0],
    [큰('<div><b>E</b><span>우승</span></div><div class="dim"><b>A</b><span>한 표</span></div><div class="dim"><b>D</b><span>0표</span></div>', true), 1.8]],
  M8: [[...검은('D'), 1.2]],
  M9: [[...흰('D', '앞서 떨어진 B 젬마를 만든 구글의 최상위 모델입니다'), 4.2]],
  M10: [[...검은('A'), 1.2]],
  M11: [[...흰('A', '중국 알리바바가 누구나 쓰도록 풀어 둔 AI입니다'), 4.2]],
  M12: [[큰('<div><b>A</b><span>무료 AI, 한 표</span></div><div class="dim"><b>D</b><span>유료 AI, 0표</span></div>'), 4.4]],
  M13: [[밝힘(false), 2.3], [밝힘(true), 2.5]],
  M14: [[{ ...바탕, 본판: { ...가면판 }, 타일: 칸({}, false) }, 2.7], [{ ...바탕, 본판: { ...가면판 }, 타일: 칸({}, true) }, 3.1]],
  M15: [[...검은('E'), 1.8]],
  M16: [[...흰('E', '이 진행 글을 쓰는 Claude와 같은 회사입니다', true), 4.4]],
  M17: [[{ ...바탕, 본판: { 종류: '정체표', 머리: '여덟 가면의 정체', 칸: ['E', 'A', 'D', 'C', 'B', 'H', 'F', 'G'].map((g) => ({ 글자: g, ...정체[g], 결과: 결과[g], 우승: g === 'E' })) }, 타일: [] }, 4.2]],
};
const { chromium } = createRequire(뿌리 + '/package.json')('playwright');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--force-color-profile=srgb'] });
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(임시).href);
  for (const [이름, 판들] of Object.entries(컷)) {
    const 줄 = [];
    for (const [i, [s, 초]] of 판들.entries()) {
      await page.evaluate((x) => { if (x.html) { document.getElementById('stage').innerHTML = x.html; return document.fonts.ready.then(() => 1); } return window.그리기(x).then(() => { if (x.확대) { const f = document.querySelector('.full'); if (f) { f.style.transform = 'scale(1.16)'; f.style.transformOrigin = '6% 55%'; } } const e = document.querySelector('.say'); if (e && x.본판.큼) e.className = 'say huge'; if (e && x.본판.켬) { const [a, b] = x.본판.글.split(x.본판.켬); e.innerHTML = `<em>${a}</em>${x.본판.켬}<em>${b}</em>`; } }); }, s);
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
