'use strict';
/* Pages 배포 유실(11-10) 시험의 판이다. 공용 판(공개판.cjs)에 Pages 실행의 작업 셋과 deploy 로그 꼴을 더한다. tests/공개_배포유실*.test.js 네 파일이 쓴다. */
const { 글 } = require('./공개판.cjs');

/** Pages 실행의 작업 셋 — deploy 작업 id는 실행 id × 10 + 1 */
const 페이지작업 = (id, deploy결론, deploy상태 = 'completed') => [
  { id: id * 10, name: 'build', status: 'completed', conclusion: 'success' },
  { id: id * 10 + 2, name: 'report-build-status', status: 'completed', conclusion: 'success' },
  { id: id * 10 + 1, name: 'deploy', status: deploy상태, conclusion: deploy상태 === 'completed' ? deploy결론 : null },
];

/** deploy 작업 로그 — 11-10 실측 로그(qa/pages-배포유실-20261110)의 줄 꼴을 줄인 것 */
const 로그줄 = (...줄) => `\uFEFF${줄.map((x, i) => `2026-11-09T20:${String(30 + i).padStart(2, '0')}:00.0000000Z ${x}`).join('\n')}\n`;
const 배포로그 = {
  // 첫 시도: syncing_files를 되풀이하다 시간 초과 직전에 빈칸 한 줄(b2e8f31f 1번째 시도)
  빈칸: 로그줄('Created deployment for b2e8f31f, ID: b2e8f31f', 'Current status: deployment_queued', 'Current status: syncing_files', 'Getting Pages deployment status...',
    'Current status: syncing_files', 'Getting Pages deployment status...', 'Current status: ', '##[error]Timeout reached, aborting!', 'Canceling Pages deployment...', 'Canceled deployment with ID b2e8f31f'),
  // 같은 커밋으로 다시 건 회차: 처음부터 빈칸(POST pages/builds 회차)
  빈칸다시: 로그줄('Created deployment for b2e8f31f, ID: b2e8f31f', 'Current status: ', 'Current status: ', 'Current status: ', '##[error]Timeout reached, aborting!', 'Canceled deployment with ID b2e8f31f'),
  // 멈춤: 빈칸 없이 syncing_files에서 10분(9bb747da 1번째 시도)
  멈춤: 로그줄('Created deployment for 9bb747da, ID: 9bb747da', 'Current status: deployment_queued', 'Current status: syncing_files', 'Current status: syncing_files',
    '##[error]Timeout reached, aborting!', 'Canceling Pages deployment...', 'Canceled deployment with ID 9bb747da'),
  // 겹침: 앞 배포가 진행 중이라 만들기부터 거절(b78bdd6a)
  겹침: 로그줄('##[error]Creating Pages deployment failed',
    '##[error]HttpError: Deployment request failed for b78bdd6a due to in progress deployment. Please cancel 65b0a028 first or wait for it to complete.'),
  성공: 로그줄('Created deployment for 5663f740, ID: 5663f740', 'Current status: deployment_in_progress', 'Current status: syncing_files', 'Reported success!'),
  취소: 로그줄('Created deployment for 6817f379, ID: 6817f379', 'Current status: deployment_in_progress', 'Current status: syncing_files', 'Canceling Pages deployment...', 'Canceled deployment with ID 6817f379'),
};

const 옛판 = async () => ({ 상태: 200, 버퍼: 글('옛\n'), 머리: '' }); // 사라진 배포 — 공개 주소는 앞 판 그대로
const 유실옵션 = (덧) => ({ 기다림: 0.01, 간격: 0.05, 살핌기다림: 0.01, 다시걸기안함: false, ...덧 });

module.exports = {
  페이지작업, 로그줄, 배포로그, 옛판, 유실옵션,
};
