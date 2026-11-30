#!/usr/bin/env node
'use strict';
/* 첫컷검사의 다른 눈 — GPT(구독 Codex, 돈 안 나감). tools/첫컷검사.py가 부른다(2026-11-18 유호님 「응, 고쳐」).
 *
 * 작업 폴더(첫컷검사가 만든 빈 임시 폴더)의 초_*.jpg를 첨부하고 표준입력의 글을 그대로 보인다. 답 글은 표준출력에 쓴다.
 * 모델과 추론은 GPT 검수와 같은 값(lib/GPT검수모델.js)이고, 계정 돌려쓰기 · 읽기 전용 · 도구 금지 머리는 lib/그림눈.js GPT묻기가 맡는다.
 * 끝 코드: 0 답 받음 · 3 쓸 수 있는 GPT 계정 없음 · 1 그 밖에 막힘. 첫컷검사는 0이 아니면 다음 눈(Claude)으로 넘어간다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { GPT묻기 } = require('./그림눈.js');
const { GPT검수 } = require('./GPT검수모델.js');

(async () => {
  const 글 = fs.readFileSync(0, 'utf8');
  const 그림들 = fs.readdirSync(process.cwd()).filter((f) => /^초_\d+\.jpg$/.test(f)).sort().map((f) => path.resolve(f));
  if (!그림들.length) {
    process.stderr.write('[첫컷눈] 작업 폴더에 초_*.jpg가 없다\n');
    process.exit(1);
  }
  const 연결판 = path.resolve('컷연결.jpg');
  if (fs.existsSync(연결판)) 그림들.unshift(연결판);
  const 답파일 = path.join(os.tmpdir(), `synk-firstcut-gpt-${process.pid}-${Date.now()}.md`);
  const r = await GPT묻기({ 그림들, 글, 답파일, 시간: 15 * 60 * 1000 });
  // Windows에서는 답을 쓴 직후 백신이나 남은 codex가 파일을 잡고 있어 지우기가 EPERM으로 실패할 수 있다.
  // 이미 받은 답을 버리지 않도록 지우기 실패는 넘긴다(11-30 첫 컷 판정이 이 오류로 한 번 사라졌다).
  try { fs.rmSync(답파일, { force: true }); } catch { /* 임시 파일은 남아도 된다 */ }
  if (r.결과 !== '받음') {
    process.stderr.write(`[첫컷눈] GPT 막힘(${r.꼴}): ${r.첫줄}\n`);
    process.exit(r.꼴 === '계정 없음' ? 3 : 1);
  }
  process.stderr.write(`[첫컷눈] 경로=GPT(${GPT검수.모델}·${GPT검수.추론}) ${r.초}초\n`);
  process.stdout.write(r.답);
})().catch((e) => {
  process.stderr.write(`[첫컷눈] ${e.message}\n`);
  process.exit(1);
});
