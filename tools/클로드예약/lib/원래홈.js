'use strict';

// 계정 폴더로 로그인한 agy는 HOME과 USERPROFILE이 그 폴더여야 돈다(desktop/src/agy-file-login.cjs의 fileEnv).
// 그 값이 회차가 부른 명령까지 내려가면 git은 작성자와 GitHub 열쇠를 못 찾고, 우리 도구는 계정 폴더를 사용자 홈으로 읽는다.
// 2026-12-23 회고와 구현 회차가 이것으로 커밋과 올리기에서 멈췄고, 회고는 기다리는 기록 270개를 0개로 읽었다.
// 그래서 agy에는 계정 폴더를 그대로 주고, git에는 원래 홈의 설정과 열쇠 자리를 알려 주며, Node 도구는 이 파일을 먼저 읽어 원래 환경으로 되돌아간다.
// 회차가 직접 부른 파이썬 도구는 되돌리지 못한다. 홈의 파일이 필요한 파이썬은 Node 도구를 거쳐 부른다.
const os = require('node:os');
const path = require('node:path');

const 표식 = 'SYNK_NEON_TOOL_ENV';

/** agy에 줄 환경. 계정이 홈을 바꾸지 않으면(이 PC의 기본 로그인) 아무것도 더하지 않는다. */
function 씌우기(env, 계정환경) {
  if (!계정환경.USERPROFILE && !계정환경.HOME) return { ...env, ...계정환경 };
  const 홈 = env.USERPROFILE || env.HOME || os.homedir();
  const 홈파일 = (...칸) => path.join(홈, ...칸).replace(/\\/g, '/');
  // Git의 ssh는 HOME을 바꿔 불러도 처음 받은 홈을 계속 쓴다(12-23 실측). 그래서 파일 자리를 바로 준다.
  const 준것 = {
    ...계정환경,
    GIT_CONFIG_GLOBAL: env.GIT_CONFIG_GLOBAL || 홈파일('.gitconfig'),
    GIT_SSH_COMMAND: env.GIT_SSH_COMMAND ||
      `ssh -o 'UserKnownHostsFile="${홈파일('.ssh', 'known_hosts')}"' -o 'IdentityFile="${홈파일('.ssh', 'id_ed25519')}"'`,
    NODE_OPTIONS: [env.NODE_OPTIONS, `--require "${__filename.replace(/\\/g, '/')}"`].filter(Boolean).join(' '),
  };
  const 원래 = Object.fromEntries(Object.keys(준것).map((이름) => [이름, env[이름] ?? null]));
  return { ...env, ...준것, [표식]: JSON.stringify({ 준것, 원래 }) };
}

/** 더한 것만 걷는다. 그 뒤에 띄우는 프로그램은 원래 환경을 받고, 시험이 일부러 바꾼 홈은 그대로 남는다. */
function 되돌리기(env) {
  try {
    const { 준것, 원래 } = JSON.parse(env[표식]);
    delete env[표식];
    for (const [이름, 값] of Object.entries(준것)) {
      if (env[이름] !== 값) continue;
      if (원래[이름] === null) delete env[이름]; else env[이름] = 원래[이름];
    }
  } catch { /* 표식이 깨졌으면 받은 환경 그대로 돈다 */ }
}

if (process.env[표식]) 되돌리기(process.env);

module.exports = { 씌우기 };
