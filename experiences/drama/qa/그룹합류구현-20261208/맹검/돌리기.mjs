// 맹검 시험지를 카본(agy 구독)과 GPT(codex 구독)에게 한꺼번에 보낸다. 소넷과 하이쿠는 세션의 Agent로 따로 돌린다.
//   node 돌리기.mjs <작업본> <밖> [번호…]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const [root, outDir, ...only] = process.argv.slice(2);
const 맵 = JSON.parse(fs.readFileSync(path.join(outDir, '맵.json'), 'utf8'));
const log = (s) => fs.appendFileSync(path.join(outDir, '돌림.log'), `${new Date().toISOString()} ${s}\n`);

function run(m) {
  return new Promise((resolve) => {
    const 시험지 = path.join(outDir, `시험지_${m.번호}.md`);
    const 답 = path.join(outDir, `답_${m.번호}.txt`);
    let args;
    if (m.모델 === '카본') {
      args = [path.join(root, 'tools/lib/제미나이구독호출.js'), '--model', 'gemini-4-carbon', '--thinking', 'high', '--역할', '맹검', '-o', 답, '--timeout', '900000'];
    } else {
      const 빈 = path.join(outDir, `빈_${m.번호}`);
      fs.mkdirSync(빈, { recursive: true });
      args = [path.join(root, 'tools/codex계정.js'), 'exec', '--skip-git-repo-check', '-C', 빈, '-s', 'read-only', '-o', 답, '-'];
    }
    const t0 = Date.now();
    const p = spawn(process.execPath, args, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', () => {});
    p.stdin.end(fs.readFileSync(시험지));
    p.on('close', (code) => {
      log(`${m.번호} ${m.모델} 종료 ${code} ${Math.round((Date.now() - t0) / 1000)}초 ${code ? err.slice(-400).replace(/\s+/g, ' ') : ''}`);
      resolve(code);
    });
  });
}

const 고른 = 맵.filter((m) => ['카본', 'GPT'].includes(m.모델) && (!only.length || only.includes(String(m.번호))));
log(`시작 ${고른.map((m) => m.번호 + m.모델).join(' ')}`);
const codes = await Promise.all(고른.map(run));
log(`끝 ${codes.join(',')}`);
console.log('끝', 고른.map((m, i) => `${m.번호}:${codes[i]}`).join(' '));
