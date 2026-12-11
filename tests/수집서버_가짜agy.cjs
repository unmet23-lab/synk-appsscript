'use strict';
// 수집 서버 agy 시험용 가짜 agy(12-11). 시험이 이 파일을 시험 폴더에 베껴 부른다(부르기agy가 .cjs를 node로 감싼다).
// agy는 환경을 처음부터 만들어 부르므로 할 일은 옆의 agy.json에서 계정 이름(HOME 끝 이름의 synk-argon- 뒤)으로 고른다:
//   { "<계정>": { "usage": { "weekly": 0~1, "h5": 0~1, "h5disabled": bool, "weeklyReset": ISO, "h5Reset": ISO } | "login" | "quota",
//                 "run": "ok" | "quota" | "login" | "model" | "bad" | "hang" | "text" | "no-init" | "deadline" | "printtimeout" | "slowfail" | "orphan",
//                 "answer": {…} } }
//   no-init: init 사건 없이 답만 · deadline: DEADLINE_EXCEEDED 결과 · printtimeout: --print-timeout만큼 기다린 뒤 결과 없이 시간 끝 글로 종료 ·
//   slowfail: --print-timeout만큼 기다린 뒤 가를 글 없이 종료 · orphan: 묶음 밖 손주가 stdout을 물고 버티고 자신도 답 없이 버틴다(손주 pid는 기록).
// 부를 때마다 agy.log.jsonl에 { mode, name, args, envKeys, home, cwd, input }을 한 줄 적는다. 진짜 agy · 바깥 인터넷은 쓰지 않는다.
const fs = require('node:fs');
const path = require('node:path');

const 설정 = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'agy.json'), 'utf8')); } catch { return {}; } })();
const 이름 = path.basename(process.env.HOME || '').replace(/^synk-argon-/, '');
const 할일 = 설정[이름] || {};
const args = process.argv.slice(2);
const 적기 = (mode, input = null) => fs.appendFileSync(path.join(__dirname, 'agy.log.jsonl'), JSON.stringify({
  mode, name: 이름, args, envKeys: Object.keys(process.env).sort(), home: process.env.HOME, cwd: process.cwd(), input,
}) + '\n');

if (args.includes('/usage')) {
  적기('usage');
  if (할일.usage === 'login' || !할일.usage) { process.stderr.write('Error: not logged in — run agy to sign in\n'); process.exit(1); }
  if (할일.usage === 'quota') { process.stderr.write('Error: RESOURCE_EXHAUSTED: Gemini usage limit reached (429)\n'); process.exit(1); }
  const u = 할일.usage;
  const buckets = [{ id: 'gemini-weekly', remaining_fraction: u.weekly, reset_time: u.weeklyReset || '2026-12-14T00:00:00Z' }];
  if (u.h5 !== undefined) buckets.push({ id: 'gemini-5h', remaining_fraction: u.h5, reset_time: u.h5Reset || '2026-12-11T05:00:00Z', ...(u.h5disabled ? { disabled: true } : {}) });
  process.stdout.write('잡음 한 줄\n' + JSON.stringify({ status: 'SUCCESS', command: { data: { groups: [
    { name: 'Claude and GPT Models', buckets: [{ id: 'other-weekly', remaining_fraction: 0.01 }] },
    { name: 'Gemini Models', buckets },
  ] } } }) + '\n');
  process.exit(0);
}

let 입력 = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { 입력 += d; });
process.stdin.on('end', () => {
  적기('run', 입력);
  const 모델 = args[args.indexOf('--model') + 1];
  const 줄 = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const run = 할일.run || 'ok';
  if (run === 'login') { process.stderr.write('Error: UNAUTHENTICATED (401) authentication failed\n'); process.exit(1); }
  const 한도초 = Number(String(args[args.indexOf('--print-timeout') + 1] || '1s').replace(/s$/, '')) || 1;
  if (run === 'printtimeout') { setTimeout(() => { process.stderr.write(`Error: print timeout reached after ${한도초}s\n`); process.exit(1); }, 한도초 * 1000 + 50); return; }
  if (run === 'slowfail') { setTimeout(() => { process.stderr.write('aborted\n'); process.exit(1); }, 한도초 * 1000 + 50); return; }
  if (run === 'orphan') {
    const { spawn } = require('node:child_process');
    const 손주 = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] });
    fs.appendFileSync(path.join(__dirname, 'agy.log.jsonl'), JSON.stringify({ mode: 'grandchild', name: 이름, pid: 손주.pid }) + '\n');
    손주.unref();
    process.on('SIGTERM', () => {}); // SIGTERM을 받고도 버틴다(SIGKILL로만 끝난다)
    setInterval(() => {}, 1000);
    return;
  }
  if (run !== 'no-init') 줄({ event: 'init', init: { model: run === 'model' ? 'gemini-4-hydrogen-low' : 모델 } });
  if (run === 'deadline') { 줄({ event: 'result', result: { status: 'ERROR', error: 'DEADLINE_EXCEEDED: context deadline exceeded' } }); process.exit(0); }
  if (run === 'quota') { 줄({ event: 'result', result: { status: 'ERROR', error: 'RESOURCE_EXHAUSTED: Gemini usage limit reached (429)' } }); process.exit(0); }
  if (run === 'bad') { 줄({ event: 'result', result: { status: 'SUCCESS', response: '카드 없이 끝냈습니다' } }); process.exit(0); }
  const 답 = 할일.answer || { report: '가짜 agy 조사', unavailable: [], cards: [] };
  const usage = { input_tokens: 1200, output_tokens: 340 };
  if (run === 'text') { 줄({ event: 'result', result: { status: 'SUCCESS', response: '결과입니다.\n```json\n' + JSON.stringify(답) + '\n```', usage } }); process.exit(0); }
  줄({ event: 'result', result: { status: 'SUCCESS', structured_output: 답, usage } });
  // hang: 답을 낸 뒤에도 끝나지 않는다(부르는 쪽이 여유 뒤 묶음째 꺼야 한다)
  if (run === 'hang') setInterval(() => {}, 1000); else process.exit(0);
});
