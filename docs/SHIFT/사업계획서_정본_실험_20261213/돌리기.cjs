'use strict';
// 사업계획서 정본 실험: 정본 세 판(A 얕음, B 지금 하네스까지 닿는 칸만, C 전체) x 과제 넷을
// 같은 지시로 네온(gemini-4-neon)에 한 번씩 묻고 답의 글만 결과/<조건>_<과제>.txt에 남긴다.
// 사용(공용 작업본에서): node docs/SHIFT/사업계획서_정본_실험_20261213/돌리기.cjs <저장소 경로>
// 이미 있는 결과는 건너뛴다. 다시 돌리려면 결과 파일을 지운다.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const 바탕 = __dirname;
const 저장소 = process.argv[2];
if (!저장소) throw new Error('저장소 경로가 필요하다');
const 읽기 = f => fs.readFileSync(path.join(바탕, f), 'utf8').trim();
const 공통 = 읽기('공통지시.txt');
const 일 = [];
for (const c of ['A', 'B', 'C']) for (const t of [1, 2, 3, 4]) 일.push({ c, t });
fs.mkdirSync(path.join(바탕, '결과'), { recursive: true });

function 하나({ c, t }) {
  const out = path.join(바탕, '결과', `${c}_${t}.txt`);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return Promise.resolve({ c, t, 건너뜀: true });
  const 날것 = path.join(os.tmpdir(), `정본실험_${process.pid}_${c}_${t}.json`);
  const prompt = [공통, 읽기(`정본_${c}.txt`), 읽기(`과제_${t}.txt`)].join('\n\n') + '\n';
  const 시작 = Date.now();
  return new Promise(res => {
    const p = spawn(process.execPath, [path.join(저장소, 'tools/lib/제미나이구독호출.js'), '--model', 'gemini-4-neon', '-o', 날것, '--timeout', '400000'],
      { cwd: 저장소, stdio: ['pipe', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.stdout.on('data', () => {});
    p.on('close', code => {
      let 글 = '';
      try { 글 = String(JSON.parse(fs.readFileSync(날것, 'utf8')).text || '').trim(); } catch { /* 아래에서 실패로 남긴다 */ }
      if (글) fs.writeFileSync(out, 글.replace(/\r\n/g, '\n') + '\n');
      fs.rmSync(날것, { force: true });
      res({ c, t, code, 글자: 글.length, 초: Math.round((Date.now() - 시작) / 1000), err: 글 ? '' : err.slice(-300) });
    });
    p.stdin.end(prompt);
  });
}

(async () => {
  let i = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (i < 일.length) console.log(JSON.stringify(await 하나(일[i++])));
  }));
  console.log('끝');
})();
