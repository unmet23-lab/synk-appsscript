'use strict';
const os = require('node:os');
const path = require('node:path');

// 쓰는 예약과 읽는 운영 도구가 같은 사본을 찾도록 한 곳에서 정한다.
function 기본점검방(환경 = process.env) {
  if (환경.SYNK_MORNING_DIR) return 환경.SYNK_MORNING_DIR;
  const 로컬 = 환경.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(로컬, 'synk', '아침점검');
}

module.exports = { 기본점검방 };
