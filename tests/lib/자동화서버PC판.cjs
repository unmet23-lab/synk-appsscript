'use strict';
/* 이 PC에서 도는 자동화서버 코드의 시험 판이다. 공용 판(tests/lib/자동화서버판.cjs)에 시험용 SSD, 빠른 git, Git Bash를 더한다.
 * PC가 서버로 올리는 쪽(설치.mjs · 단위만들기.mjs · 노드.mjs · 메일연결.mjs)과 Git Bash로 돌리는 서버준비.sh의 시험이 쓴다. 서버에서 받아 오는 쪽은
 * 자동화서버받기판.cjs, 디스크 정리는 자동화서버정리판.cjs가 이 판을 넓혀 쓴다.
 * 여기서 들여온 이름을 쓰는 시험은 관문(tools/lib/서버못본시험.cjs)이 이 PC에서도 이름으로 돌린다. 리눅스 서버에서만 도는 코드의 시험은
 * 공용 판을 바로 쓴다(나눈 까닭과 자리는 공용 판의 머리에 있다).
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 전용폴더 } = require('./시험임시폴더.cjs');
const 판 = require('./자동화서버판.cjs');
const { AUTO, write, 읽 } = 판;

판.자리.전용 = 전용폴더; // 기본판과 사본은 Windows에 등록한 시험용 SSD에 먼저 만든다(12-19 결정)

// Git for Windows의 cmd/git.exe는 매번 git.exe를 하나 더 띄운다. 이 시험 프로세스에서만 같은 설치본을 바로 찾게 한다.
if (process.platform === 'win32' && !process.env.GIT_EXEC_PATH) {
  const dir = spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true }).stdout?.trim();
  if (dir && path.isAbsolute(dir) && fs.existsSync(path.join(dir, 'git.exe'))) process.env.PATH = dir + path.delimiter + process.env.PATH;
}

const gitBash = () => {
  if (process.platform !== 'win32') return 'bash';
  return ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'].find((p) => fs.existsSync(p)) || null;
};

const 준비글 = () => 읽(path.join(AUTO, '서버준비.sh'));
/** 서버준비.sh에서 함수 하나의 글만 뽑는다. */
const 셸함수 = (n) => new RegExp(`^${n}\\(\\) \\{\\n[\\s\\S]*?^\\}`, 'm').exec(준비글())[0];
const 셸 = (d, 글) => { const f = write(path.join(d, `t-${crypto.randomBytes(3).toString('hex')}.sh`), `set -euo pipefail\nsay() { printf '%s\\n' "$*"; }\ndie() { printf 'ERROR %s\\n' "$*" >&2; exit 1; }\n${글}\n`); return spawnSync(gitBash(), [f.replaceAll('\\', '/')], { encoding: 'utf8' }); };

module.exports = { ...판, gitBash, 준비글, 셸함수, 셸 };
