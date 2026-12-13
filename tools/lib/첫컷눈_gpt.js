#!/usr/bin/env node
'use strict';
/* 첫컷검사의 다른 눈 — GPT(구독 Codex, 돈 안 나감). tools/첫컷검사.py가 부른다(2026-11-18 유호님 「응, 고쳐」).
 *
 * 컷연결.jpg와 초_*.jpg를 첨부한다. 구간.mp4가 있으면 아스트라로 직접 보고 듣고, 정지 전용은 그림눈으로 본다.
 * 끝 코드: 0 답 받음 · 3 쓸 수 있는 GPT 계정 없음 · 1 그 밖에 막힘.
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
  const 구간경로 = path.resolve('구간.mp4');
  const 영상 = !process.env.SYNK_CODEX_ROTATE && process.env.SYNK_FIRSTCUT_STILL_ONLY !== '1'
    && fs.statSync(구간경로, { throwIfNoEntry: false })?.size > 0;
  if (!영상 && process.env.NODE_TEST_CONTEXT && !process.env.SYNK_CODEX_ROTATE) {
    throw new Error('시험에서 정지 그림을 보려면 SYNK_CODEX_ROTATE를 주입한다');
  }
  const r = 영상
    ? await require('./아스트라영상눈.js').아스트라영상묻기({
      영상들: [{ 경로: 구간경로, 이름: '구간.mp4' }], 그림들, 글, 검수설정: GPT검수, 시간: 15 * 60 * 1000,
    })
    : await GPT묻기({ 그림들, 글, 답파일, 시간: 15 * 60 * 1000 });
  // Windows에서는 답을 쓴 직후 백신이나 남은 codex가 파일을 잡고 있어 지우기가 EPERM으로 실패할 수 있다.
  // 이미 받은 답을 버리지 않도록 지우기 실패는 넘긴다(11-30 첫 컷 판정이 이 오류로 한 번 사라졌다).
  try { fs.rmSync(답파일, { force: true }); } catch { /* 임시 파일은 남아도 된다 */ }
  if (r.결과 !== '받음') {
    process.stderr.write(`[첫컷눈] GPT 막힘(${r.꼴}): ${r.첫줄}\n`);
    process.exit(r.꼴 === '계정 없음' ? 3 : 1);
  }
  process.stderr.write(`[첫컷눈] 경로=${영상 ? 'GPT-video' : 'GPT'}(${GPT검수.모델}·${GPT검수.추론}) ${r.초}초\n`);
  process.stdout.write(r.답);
})().catch((e) => {
  process.stderr.write(`[첫컷눈] ${e.message}\n`);
  process.exit(1);
});
