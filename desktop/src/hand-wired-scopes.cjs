'use strict';
// 손 배선 채널마다 어느 제품의 어느 칸을 여는지(솔리오 통합 합류 설계 5-2절 「감싸개별 대조표」). 처리기 고리가 이 표로 삭제 세대를 잡고, 지우는 중이면 DATA_DELETING으로 돌려준다.
// 제품 이름은 저장 뿌리 표(storage-roots.cjs)의 product와 같다. 표에 없는 새 채널이 생기면 tests/merge-channels.test.mjs가 깨진다.
// compartment: 'company'(7단계 전의 사무실 자료), '-'(칸을 나누지 않는 회원 자료. 칸 삭제에 걸리지 않는다), 함수(화면이 건넨 칸. 모르면 null이라 모든 칸의 삭제에 걸린다)
const {NO_COMPARTMENT} = require('./write-guard.cjs');

const given = args => { for (const value of [args[0], args[0]?.compartment, args[0]?.compartmentId]) if (value === 'personal' || value === 'company') return value; return null; };
const SCOPES = Object.freeze([
  [/^synk:solio-chief-/, 'chief', given],
  [/^synk:solio-shortform-/, 'shortform', 'company'],
  [/^synk:solio-pick-/, 'pick', given],
  [/^synk:solio-motif-/, 'motif', given],
  [/^synk:solio-bizplan-/, 'bizplan', 'company'],
  [/^synk:solio-canon-/, 'canon', 'company'],
  [/^synk:solio-starter-run$/, 'canon', 'company'],
  [/^synk:solio-design-/, 'design', 'company'],
  [/^synk:solio-mentor-/, 'mentor', NO_COMPARTMENT],
  [/^synk:solio-prefs-/, 'prefs', NO_COMPARTMENT],
  [/^synk:solio-bots-/, 'bots', NO_COMPARTMENT],
  [/^synk:solio-calls-/, 'calls', NO_COMPARTMENT],
  [/^synk:solio-workflow-/, 'workflow', NO_COMPARTMENT],
  [/^synk:solio-export-/, null, 'company'], // 사무실, 정본, 사업계획서를 함께 읽어 내보낸다
  [/^synk:solio-ops-/, 'ops', NO_COMPARTMENT],
  [/^synk:site-probe-/, 'site-probe', NO_COMPARTMENT],
  [/^synk:office-idea-/, 'idea', 'company'],
  [/^synk:office-mail-/, 'mail', 'company'],
  [/^synk:office-handoff-/, 'handoff', 'company'],
  [/^synk:(?:office-|oneclick-refresh-office$|oneclick-inspect-|solio-collect-)/, 'office', 'company'], // 솔리오 정본 자동 수집기는 사무실 기능 저장소에 둔다
  [/^synk:chatgpt-/, 'chatgpt', NO_COMPARTMENT],
  [/^synk:billing-assistant-/, 'billing', NO_COMPARTMENT],
  [/^synk:solio-tax-/, 'billing', NO_COMPARTMENT], // 가게 장부는 매출과 결제 자료의 폴더(BillingAssistant) 안에 산다
  [/^synk:care-notifications-/, 'care', NO_COMPARTMENT],
  [/^synk:draft-recovery-/, 'draft', NO_COMPARTMENT],
  [/^synk:open-estimate$/, 'estimate', NO_COMPARTMENT],
  // 이 PC에 회원 자료를 두지는 않지만 로그인한 계정의 권한이나 이름으로 답하고 보낸다. 앞 화면의 부름이 다음 계정으로 처리되지 않게 열쇠를 대조한다
  [/^synk:(?:site-visits|sns-health|rsi-health|solio-feedback|solio-books|solio-plan|solio-hand)-/, null, NO_COMPARTMENT],
]);
/* 이 PC의 회원 자료 뿌리를 읽거나 쓰지 않는 채널. 삭제 명령 둘은 자기가 올린 세대와 스스로 대조한다 */
const NONE = /^synk:(?:environment|auth-|account-|company-|window-|orb-|data-wipe-|desktop-preferences|update-status|check-for-update|download-update|install-update|copy-platform-diagnostics|open-calm|open-public-app|open-portal-purpose|teacher-preview|product-preview|clients|prepare-client|install-client|cancel-preparation|open-installer|launch|pulse-|workspace-|card-reconciliation-|subscriptions-|solio-backup-|workflow-board-|solio-community|pc-audit-|pc-profile|pc-open-storage|open-client|uninstall-client|solio-open|client)/;

function handWiredScope(channel, args = []) {
  for (const [pattern, product, compartment] of SCOPES) if (pattern.test(channel)) return {product, compartment: typeof compartment === 'function' ? compartment(args) : compartment};
  return null;
}
module.exports = {handWiredScope, SCOPES, NONE};
