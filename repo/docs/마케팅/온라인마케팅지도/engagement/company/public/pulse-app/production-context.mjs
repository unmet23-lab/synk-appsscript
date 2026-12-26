import {esc,keepDots} from './api.mjs';
import {k} from './i18n.mjs';

// 승인 사유는 한국어 값으로 둔다(서버 client-preview-approval.mjs와 같은 문장). 그리는 자리(views.mjs 영상 확인 · app.mjs 알림)에서 t()로 옮긴다.
export const TEAM_REVIEW_REASON=k('보낸 의견이 이번 수정본에 잘 들어갔는지 제작팀이 보고 있어요. 끝나면 확정할 수 있어요.');
// 시안을 보낸 뒤에 고쳐 보낸 판이 있어 그 시안이 지난 판이 됐는지(12-19, 서버 짝은 client-preview-approval.mjs previewSuperseded와 같은 규칙).
export function previewSuperseded(p){
  const all=Array.isArray(p?.versions)?p.versions:[],at=all.findLastIndex(v=>v?.kind==='preview'),latest=all[at],r=p?.studio?.request,round=(Array.isArray(r?.rounds)?r.rounds:[]).at(-1);
  if(!latest||!r?.approvedAt||!Number.isInteger(r.approvedRound)||!(round?.round>=r.approvedRound))return false;
  if(all.some((v,i)=>v?.kind==='final'&&(v.approvedPreviewId?v.approvedPreviewId===latest.id:i>at))||p.stage==='delivered'&&!all.some(v=>v?.kind==='final'))return false;
  return [latest.createdAt,latest.approvedAt||latest.createdAt].every(at=>Date.parse(round.sentAt||'')>Date.parse(at||''));
}
export function previewApprovalState(project,{demo=false}={}){
  const latest=(project?.versions||[]).filter(version=>version.kind==='preview').at(-1);
  const decision=(status,reason,waitingFor=null)=>({versionId:latest?.id||null,canApprove:status==='ready',status,reason,waitingFor});
  if(!latest)return decision('unavailable',k('확인할 시안을 준비하고 있어요.'),'team');
  if(!demo&&previewSuperseded(project)){const round=project.studio.request.rounds.at(-1);return decision('superseded',k('이 시안을 보낸 뒤에 고친 판이 있어요. 그 판대로 만든 새 시안이 오면 확정해 주세요.'),round.approvedAt||round.feedbackAt?'team':'customer');}
  if(latest.approvedAt)return decision('approved',k('이 시안의 확정을 마쳤어요.'));
  // Live customer responses already contain the authoritative server decision.
  if(!demo&&latest.id&&project.previewApproval?.versionId===latest.id)return project.previewApproval;
  // Demo and staff views retain their local records. Missing live projection
  // cannot turn an unresolved earlier request into an enabled approval button.
  const pending=(project.messages||[]).filter(message=>message.author==='customer'&&message.action==='feedback'&&!message.resolved);
  const settled=pending.some(message=>message.versionId===latest.id)?decision('feedback_pending',k('이 시안에 보낸 수정 의견이 있어요. 수정본이 오면 그때 확정해 주세요.'),'team')
    :!demo&&pending.some(message=>message.workflow?.status!=='waiting_customer'||message.workflow.resultVersionId!==latest.id)?decision('team_review',TEAM_REVIEW_REASON,'team')
    :decision('ready',k('시안이 마음에 들면 확정해 주세요. 이 시안으로 완성본을 만들어요.'),'customer');
  // 이 시안에 새 의견이 와 판정이 feedback_pending이어도 앞 시안에 보낸 의견은 아직 확인하는 중일 수 있다 — 서버와 같은 checking을 싣는다(12-05 검수).
  const checking=!demo&&settled.status==='feedback_pending'&&pending.some(message=>message.versionId!==latest.id&&(message.workflow?.status!=='waiting_customer'||message.workflow.resultVersionId!==latest.id)),mark=checking?{checking:true}:{};
  // 초안은 승인부터 막지만 제작팀이 고치는 중인지 확인하는 중인지는 바꾸지 않는다 — 서버(client-preview-approval.mjs)와 같이 그 판정을 underlying에 싣는다.
  if((project.studio?.feedbackRounds?.drafts||[]).some(draft=>draft.versionId===latest.id&&draft.items?.length))return {...decision('draft_pending',k('모은 수정 의견을 먼저 보내거나 초안에서 지운 뒤 확정해 주세요.'),'customer'),underlying:settled.status,...mark};
  return {...settled,...mark};
}
// 초안을 빼고 본 판정. 차례 · 제목 · 보낸 의견의 머리(「확인하고 있어요 · 반영했어요」)는 이 값을 따르고, 승인 단추만 초안 판정(draft_pending)을 따른다(12-05 검수).
// 손님이 의견 초안을 적는 동안에도 고치는 중(feedback_pending) · 확인하는 중(team_review)이라고 그대로 말한다.
export const underlyingStatus=approval=>approval?.status==='draft_pending'&&approval.underlying||approval?.status;

// 이번 확인의 범위 — 옛 탭과 직원 화면만 그린다(의뢰 흐름 손님 화면에는 없다). 한국어 그대로.
// i18n-skip-start
export function confirmationScope(s){
  if(s.demo||!s.project)return '';
  const st=s.project.studio||{},strategy=st.strategy||{},confirmed=strategy.confirmation?.strategyRevision===strategy.revision&&strategy.revision>0;
  const scopes={
    strategy:['메시지·근거·행동과 납품 규격','확인한 내용은 기록에 남고, 바뀌면 다시 확인해요.','표현 예시와 콘셉트'],
    direction:['마음에 드는 표현 요소','색감·편집·자막처럼 마음에 드는 부분만 골라 주세요.','프로젝트에 맞춘 콘셉트'],
    concepts:['만들 콘셉트','이미지와 이야기의 방향을 정해요. 장면과 움직임은 다음 단계에서 봐요.','장면별 내용과 전체 흐름'],
    storyboard:['장면과 이야기 흐름','임시 소리로 흐름을 먼저 봐요.','완성 영상 시안'],
    review:['이번 시안의 수정·승인','바꾸고 싶은 점은 초안에 모아 한 번에 보내요.','수정본 또는 최종 파일'],
    history:['약속한 결과물과 사용 안내','받은 파일과 사용 안내를 확인해 주세요.','파일 수령과 남은 문의']
  };
  const scope=scopes[s.tab];if(!scope)return '';
  return `<section class="production-scope" aria-label="이번 확인의 범위"><div class="scope-now"><span class="scope-label">지금 확인할 것</span><strong>${keepDots(esc(scope[0]))}</strong></div><div class="scope-range"><span class="scope-label">확인 범위</span><p>${keepDots(esc(scope[1]))}</p>${confirmed?'<small>제작 설계 확인함</small>':'<small class="is-pending">제작 설계 확인 전</small>'}</div><div class="scope-next"><span class="scope-label">다음 확인</span><strong>${keepDots(esc(scope[2]))}</strong></div></section>`;
}
// i18n-skip-end
