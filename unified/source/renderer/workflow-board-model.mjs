// 솔리오 「워크플로우」(2026-12-02)의 방을 본체의 답 한 장에서 만든다. DOM이 없다.
// 본체(desktop/src/workflow-board.cjs status)는 볼 계정이고 이 PC에 계기판 파일이 있을 때만 available:true로 답한다.
// 계기판 자체는 본체가 방 안의 격리된 자리(workflow-board-view.cjs)에 띄운다. 이 방의 글은 그 자리가 뜨기 전과 뜨지 못했을 때 보인다.
// 돌려주는 꼴은 다른 읽기 프로그램(site-visits-model.mjs)과 같다: { visible, say, then, when, scope, rows }에 ready가 더 있다.
// 화면 글에는 가운뎃점과 줄표를 쓰지 않는다. 시험: desktop/tests/workflow-board.test.cjs.
import { stamp } from './site-visits-model.mjs';

export const WORKFLOW_BOARD_NAME = '워크플로우';

const count = value => (Number.isSafeInteger(value) && value >= 0 ? value : null);

/**
 * @param result 본체의 답 { ok, available, ready, summary, scannedAt }
 * @returns { visible:false } 또는 { visible:true, ready, say, then, when, scope, rows:[] }
 */
export function workflowBoardView(result) {
  if (!result || typeof result !== 'object' || result.ok !== true || result.available !== true) return { visible: false };
  const ready = result.ready === true;
  const summary = result.summary && typeof result.summary === 'object' && !Array.isArray(result.summary) ? result.summary : null;
  const total = count(summary?.totalWorkflows), active = count(summary?.activeWorkflows);
  const scanned = typeof result.scannedAt === 'string' ? stamp(result.scannedAt) : '';
  return {
    visible: true,
    ready,
    say: ready ? '워크플로우 계기판을 여는 중입니다.' : '워크플로우 계기판을 준비하는 중입니다.',
    then: '이 PC의 예약 작업과 AI 에이전트, GitHub 도구, 허깅페이스 모델을 한 화면에서 봅니다.',
    when: scanned ? `마지막 스캔 ${scanned}` : '',
    scope: total === null ? '' : `워크플로우 ${total}개, 지금 도는 것 ${active ?? 0}개`,
    rows: [],
  };
}
