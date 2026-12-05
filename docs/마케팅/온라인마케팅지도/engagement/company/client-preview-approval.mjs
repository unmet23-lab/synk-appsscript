// The customer receives this decision, never the internal workflow or its notes.
// Keep the API approval guard and the rendered action based on this same record.
export function buildCustomerPreviewApproval(row){
  const latest=(row.versions||[]).filter(version=>version.kind==='preview').at(-1);
  const decision=(status,reason,waitingFor=null)=>({versionId:latest?.id||null,canApprove:status==='ready',status,reason,waitingFor});
  if(!latest)return decision('unavailable','확인할 시안을 준비하고 있어요.','team');
  if(row.stage==='archived')return decision('unavailable','보관된 프로젝트예요.');
  if(latest.approvedAt)return decision('approved','이 시안의 승인을 마쳤어요.');
  const unresolved=(row.messages||[]).filter(message=>message.author==='customer'&&message.action==='feedback'&&!message.resolved);
  // A newly uploaded preview is visible immediately, but every previous request
  // must be linked and reviewed for that exact preview before it can be approved.
  const settled=unresolved.some(message=>message.versionId===latest.id)?decision('feedback_pending','이 시안에 보낸 수정 의견이 있어요. 수정본이 오면 그때 승인해 주세요.','team')
    :unresolved.some(message=>message.workflow?.status!=='waiting_customer'||message.workflow.resultVersionId!==latest.id)?decision('team_review','보낸 의견이 이번 수정본에 잘 들어갔는지 제작팀이 보고 있어요. 끝나면 승인할 수 있어요.','team')
    :decision('ready','시안이 마음에 들면 승인해 주세요. 이 시안으로 최종본을 만들어요.','customer');
  // Newer notes on this preview make the decision feedback_pending, yet notes sent on an
  // earlier preview may still be under the team's check. `checking` keeps that sent-note
  // heading saying so instead of turning it into "applied" the moment newer notes are sent.
  const checking=settled.status==='feedback_pending'&&unresolved.some(message=>message.versionId!==latest.id&&(message.workflow?.status!=='waiting_customer'||message.workflow.resultVersionId!==latest.id)),mark=checking?{checking:true}:{};
  // Unsent draft notes block approval first, but they do not change whether the
  // team is still revising or checking. `underlying` carries that decision so the
  // turn and the sent-note headings keep saying it while the customer drafts.
  if((row.studio?.feedbackRounds?.drafts||[]).some(draft=>draft.versionId===latest.id&&draft.items?.length))return {...decision('draft_pending','모은 수정 의견을 먼저 보내거나 초안에서 지운 뒤 승인해 주세요.','customer'),underlying:settled.status,...mark};
  return {...settled,...mark};
}
