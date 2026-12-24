'use strict';
/* 창 안팎이 함께 보는 잠금과 표시의 자리(2026-12-25).
 * Claude 창과 그 창이 부른 명령은 임시 폴더가 D:이고(사용자 환경 변수 CLAUDE_CODE_TMPDIR), 윈도우 예약과 GPT 창은 C:다.
 * 그래서 os.tmpdir()에 둔 잠금은 서로 못 본다. 이 함수는 어느 쪽에서 불러도 윈도우 사용자 임시 폴더를 준다. 지금까지 쓰던 자리라 옛 사본의 도구와도 맞는다.
 * 혼자 쓰고 버리는 임시 파일은 os.tmpdir()를 그대로 쓴다. */
const os = require('node:os');
const path = require('node:path');

function 공용임시(env = process.env) {
  return process.platform === 'win32' && env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Temp') : os.tmpdir();
}

module.exports = { 공용임시 };
