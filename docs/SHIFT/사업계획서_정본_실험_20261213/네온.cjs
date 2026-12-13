'use strict';
// 실험 도구들이 함께 쓰는 네온(gemini-4-neon) 묻기. 공용 작업본의 tools/lib/제미나이구독호출.js를 부르고 답의 글만 돌려준다.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function 묻기(저장소, prompt, 이름) {
  const 날것 = path.join(os.tmpdir(), `정본실험_${process.pid}_${이름}.json`);
  const 시작 = Date.now();
  return new Promise(res => {
    const p = spawn(process.execPath, [path.join(저장소, 'tools/lib/제미나이구독호출.js'), '--model', 'gemini-4-neon', '-o', 날것, '--timeout', '400000'],
      { cwd: 저장소, stdio: ['pipe', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.stdout.on('data', () => {});
    p.on('close', code => {
      let 글 = '';
      try { 글 = String(JSON.parse(fs.readFileSync(날것, 'utf8')).text || '').trim(); } catch { /* 빈 글로 알린다 */ }
      fs.rmSync(날것, { force: true });
      res({ 이름, code, 글: 글.replace(/\r\n/g, '\n'), 초: Math.round((Date.now() - 시작) / 1000), err: 글 ? '' : err.slice(-300) });
    });
    p.stdin.end(prompt.endsWith('\n') ? prompt : prompt + '\n');
  });
}

// JSON만 달라고 해도 울타리(```json)가 붙어 올 수 있어 걷어 낸다.
function JSON뽑기(글) {
  const t = 글.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch { /* 아래에서 첫 괄호부터 다시 본다 */ }
  const 첫 = Math.min(...['{', '['].map(c => { const i = t.indexOf(c); return i < 0 ? Infinity : i; }));
  const 끝 = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (첫 === Infinity || 끝 < 첫) throw new Error('JSON을 찾지 못했다');
  return JSON.parse(t.slice(첫, 끝 + 1));
}

async function 차례로(일들, 동시 = 3) {
  const 결과 = [];
  let i = 0;
  await Promise.all(Array.from({ length: 동시 }, async () => {
    while (i < 일들.length) { const 일 = 일들[i++]; 결과.push(await 일()); }
  }));
  return 결과;
}

module.exports = { 묻기, JSON뽑기, 차례로 };
