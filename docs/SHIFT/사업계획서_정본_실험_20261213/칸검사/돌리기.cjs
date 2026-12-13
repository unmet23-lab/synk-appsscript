'use strict';
// 칸 검사 시범.
// 1) 시험칸.json이 없으면 네온이 다섯 업종 사장님 답 서른 개를 만든다(칸만들기지시.txt).
// 2) 정본 A, 정본 C, 한줌곡간 정본, 시험칸을 규칙검사로 보고 결과/규칙_<이름>.json에 남긴다.
// 3) 같은 넷을 네온이 기준.json으로 검사해 결과/AI_<이름>.json에 남긴다(검사지시.txt).
// 사용(공용 작업본에서): node docs/SHIFT/사업계획서_정본_실험_20261213/칸검사/돌리기.cjs <저장소 경로>
// 이미 있는 결과는 건너뛴다. 다시 돌리려면 결과 파일을 지운다.
const fs = require('fs');
const path = require('path');
const { 묻기, JSON뽑기, 차례로 } = require('../네온.cjs');
const { 검사, 정본읽기, 칸맞추기 } = require('./규칙검사.cjs');

const 바탕 = __dirname;
const 저장소 = process.argv[2];
if (!저장소) throw new Error('저장소 경로가 필요하다');
const 읽기 = f => fs.readFileSync(path.join(바탕, f), 'utf8').replace(/\r\n/g, '\n').trim();
const 쓰기 = (f, v) => fs.writeFileSync(path.join(바탕, f), JSON.stringify(v, null, 2) + '\n');
fs.mkdirSync(path.join(바탕, '결과'), { recursive: true });

const 기준 = JSON.parse(읽기('기준.json'));
const 기준글 = 기준.map(x => `- ${x.칸}: ${x.통과}`).join('\n');

function 정본항목(f) {
  const 글 = 읽기(f);
  const 업종 = (글.match(/^-\s*업종:\s*(.*)$/m) || [])[1] || '';
  return 정본읽기(글).map(x => ({ ...x, 업종 }));
}

async function 시험칸() {
  const f = path.join(바탕, '시험칸.json');
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const r = await 묻기(저장소, 읽기('칸만들기지시.txt'), '칸만들기');
  if (!r.글) throw new Error('시험칸을 받지 못했다: ' + r.err);
  const 값 = JSON뽑기(r.글).map((x, i) => ({ id: String(x.id ?? i + 1), 업종: x.업종, 칸: 칸맞추기(x.칸) || x.칸, 값: x.값 }));
  쓰기('시험칸.json', 값);
  console.log(JSON.stringify({ 시험칸: 값.length, 초: r.초 }));
  return 값;
}

async function AI검사(이름, 항목) {
  const out = path.join(바탕, '결과', `AI_${이름}.json`);
  if (fs.existsSync(out)) return { 이름, 건너뜀: true };
  const 입력 = 항목.map(x => `- id ${x.id} (업종: ${x.업종}) 칸 「${x.칸}」: ${x.값}`).join('\n');
  const prompt = `${읽기('검사지시.txt')}\n\n## 칸마다 통과 기준\n${기준글}\n\n## 검사할 칸\n${입력}\n`;
  const r = await 묻기(저장소, prompt, `검사_${이름}`);
  if (!r.글) return { 이름, code: r.code, err: r.err };
  try { fs.writeFileSync(out, JSON.stringify(JSON뽑기(r.글), null, 2) + '\n'); } catch { fs.writeFileSync(out.replace(/\.json$/, '.txt'), r.글 + '\n'); return { 이름, 초: r.초, 오류: 'JSON 아님, txt로 남김' }; }
  return { 이름, 초: r.초 };
}

// 공개 자료 실험에서 네온이 뽑은 초안도 같은 기준으로 본다(초안이 통과 기준까지 간 칸이 몇인지).
function 초안항목(f) {
  const j = JSON.parse(fs.readFileSync(path.join(바탕, f), 'utf8'));
  const 업종 = (j.칸.find(x => x.칸 === '업종') || {}).값 || '';
  return j.칸.map(x => ({ id: x.칸, 칸: 칸맞추기(x.칸) || x.칸, 값: String(x.값 || '').trim(), 업종 }));
}

(async () => {
  const 묶음 = { A: 정본항목('../정본_A.txt'), C: 정본항목('../정본_C.txt'), 한줌곡간: 정본항목('../공개자료/정본_한줌곡간.txt') };
  묶음.시험칸 = await 시험칸();
  for (const g of ['월목', '한줌곡간']) {
    const f = `../공개자료/결과/${g}.json`;
    if (fs.existsSync(path.join(바탕, f))) 묶음[`초안_${g}`] = 초안항목(f);
  }
  for (const [이름, 항목] of Object.entries(묶음)) 쓰기(`결과/규칙_${이름}.json`, 검사(항목));
  const 일 = Object.entries(묶음).map(([이름, 항목]) => () => AI검사(이름, 항목));
  for (const r of await 차례로(일, 2)) console.log(JSON.stringify(r));
  console.log('끝');
})();
