'use strict';

// 이 PC의 일반 시험과 자동 워커만 대상으로 한다. 서버 전용 작업과 진행 중인 일은 건드리지 않는다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function PC우선(env = process.env, { 지금 = Date.now(), 홈, 플랫폼 = process.platform } = {}) {
  if (플랫폼 !== 'win32' || env.SYNK_WORKER_REMOTE === '1' || env.NODE_TEST_CONTEXT
      || (!홈 && process.env.NODE_TEST_CONTEXT)) return false;
  const 파일 = path.join(홈 || os.homedir(), '.synk-worker-pc-first.json');
  try {
    const { from } = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, ''));
    if (typeof from === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$/.test(from)
        && Number.isFinite(Date.parse(from))) return 지금 >= Date.parse(from);
  } catch (e) {
    if (e.code === 'ENOENT') return false;
  }
  // 설정 파일을 만든 뒤에는 파일이 손상돼도 자동 호출로 원격 서버를 켜지 않는다.
  console.warn('[일꾼] .synk-worker-pc-first.json의 from 시각을 확인하세요. 이 PC에서 실행합니다.');
  return true;
}

module.exports = { PC우선 };
