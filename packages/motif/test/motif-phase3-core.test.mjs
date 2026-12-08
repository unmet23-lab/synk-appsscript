// SYNK 모티프 3단계 구획 A 코어 시험: 촉매(catalyst) · 교육 어댑터(edu-adapter) · 원버튼 음성 그릇(voice-vessel) · 원장 촉매 접기
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CATALYST_DRAFT_MAX_CHARS,
  CATALYST_L4_EDIT_RATIO_MAX,
  CATALYST_TEXT,
  CATALYST_WEEKLY_CAP,
  COMPANY_ALLOWED_INTENTS,
  DEFAULT_STRATA_TOPIK_SEED,
  EDU_SUPPORTED_TUTORS,
  PERSONA_AXES,
  PUBLIC_DEMAND_CATALOG,
  PULSE_TUTOR_ENVELOPES,
  VOICE_TEXT,
  VOICE_THRESHOLDS,
  adjustRejectionForLanguageBarrier,
  buildPrebuiltDraft,
  clampPersonaToTutorEnvelope,
  collectCascadeCatalystEventIds,
  compactLedgerEvents,
  computeDraftEditMetrics,
  createEvent,
  detectAgeSignal,
  detectHighImpactVoiceIntent,
  detectUnverifiedRealtimeFactQuery,
  evaluateVoiceUtterance,
  extractTurnMemoryDeclarations,
  foldLedger,
  generateCatalystProposals,
  isProposalBlockedByForbid,
  mergeMotifCompartments,
  prepareSyncPayload,
  stripDeletedPayloads,
  processOneTapVoiceTurn,
  resolveEduSafetyAndScope,
  resolveModelTier,
  resolveStrataNodeBand,
  rollbackWeeklyCard,
  selectStrataRecommendations,
  validateCatalystDraftEdit,
} from '../src/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const readJson = rel => JSON.parse(readFileSync(join(repoRoot, rel), 'utf8'));

const NOW = '2026-12-08T03:00:00.000Z';
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = n => new Date(Date.parse(NOW) - n * DAY).toISOString();

let seq = 0;
const ev = (kind, payload = {}, { id = null, ts = NOW, compartment_id = 'personal', sensitivity_tag = 'daily_taste' } = {}) =>
  createEvent({ id: id || `e${++seq}`, ts, kind, subject_id: 'u1', compartment_id, sensitivity_tag, payload });
const fold = (events, opts = {}) => foldLedger(events, { subjectId: 'u1', now: NOW, ...opts });
const clone = v => JSON.parse(JSON.stringify(v));

// ── 설계서 5절 확정 문구표 파싱(원문 대조용) ──
const designDoc = readFileSync(join(repoRoot, 'docs', '오리진', 'SYNK_모티프_3단계_확장설계.md'), 'utf8');
const section = (start, end) => {
  const a = designDoc.indexOf(start);
  const b = end ? designDoc.indexOf(end, a + 1) : designDoc.length;
  assert.ok(a >= 0 && b > a, `설계서 절을 찾지 못함: ${start}`);
  return designDoc.slice(a, b);
};
const keyTextRows = text => {
  const out = {};
  for (const line of text.split('\n')) {
    const m = /^\|[^|]*\|\s*`(\w+)`\s*\|\s*`([^`]*)`\s*\|\s*$/.exec(line.trim());
    if (m) out[m[1]] = m[2];
  }
  return out;
};
const DOC_5_1 = keyTextRows(section('### 5-1.', '### 5-2.'));
const DOC_5_2 = keyTextRows(section('### 5-2.', '### 5-3.'));
const DOC_5_3 = (() => {
  const rows = {};
  for (const line of section('### 5-3.', '## 6.').split('\n')) {
    const m = /^\|\s*`(\w+)`\s*\|\s*`(\w+)`\s*\|\s*`([^`]*)`\s*\|\s*`([^`]*)`\s*\|\s*`([^`]*)`\s*\|\s*$/.exec(line.trim());
    if (m) rows[m[1]] = { intent: m[2], title: m[3], reason: m[4], done: m[5] };
  }
  return rows;
})();

const BANNED_UI_RE = /[·—]|Claude Code/u;
const allStrings = value => {
  if (typeof value === 'string') return [value];
  if (value instanceof RegExp) return [];
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(allStrings);
  return [];
};

// 업무 · 학습 근거가 있는 기본 개인 칸 원장
const workEvents = () => [
  ev('core_declared', { slot_key: 'recurring_tasks', value: '매주 고객 견적 답장 작성' }, { id: 'src-recurring', ts: daysAgo(20) }),
  ev('core_declared', { slot_key: 'answer_length', value: '짧고 간결하게' }, { id: 'src-length', ts: daysAgo(20) }),
  ev('overlay_upserted', { guide_domain: 'study', slot_key: 'target_exam', value: 'TOPIK 3급 문법 복습' }, { id: 'src-exam', ts: daysAgo(20) }),
];

// ═════════════════════════ 1. 촉매 ═════════════════════════

test('촉매: 5-1절 확정 문구와 공개 수요 목록 10종이 설계서 원문과 한 글자도 다르지 않다', () => {
  assert.equal(Object.keys(DOC_5_1).length, 21);
  assert.deepEqual({ ...CATALYST_TEXT }, DOC_5_1);
  assert.equal(PUBLIC_DEMAND_CATALOG.length, 10);
  assert.equal(Object.keys(DOC_5_3).length, 10);
  const byIntent = {};
  for (const t of PUBLIC_DEMAND_CATALOG) {
    const row = DOC_5_3[t.template_id];
    assert.ok(row, t.template_id);
    assert.equal(t.intent_enum, row.intent);
    assert.equal(t.title, row.title);
    assert.equal(t.reason_line, row.reason);
    assert.equal(t.done_criteria, row.done);
    assert.equal(t.estimated_cost_note, '추가 비용 없음');
    assert.ok(Number.isInteger(t.estimated_time_min) && t.estimated_time_min > 0);
    assert.equal(t.branches.length, 3);
    for (const b of t.branches) {
      assert.ok(b.branch_id && b.label && b.summary);
      assert.equal(b.steps.length, 3);
    }
    (byIntent[t.intent_enum] ||= []).push(t.template_id);
  }
  assert.deepEqual(byIntent, {
    work_biz: ['quote_reply_kit', 'weekly_priority_brief', 'client_followup_nudge', 'meeting_action_memo'],
    writing_shortform: ['shortform_hook_draft', 'notice_post_draft', 'intro_three_lines'],
    study: ['topik_weak_review', 'study_session_plan'],
    routine_life: ['daily_routine_reset'],
  });
  // 가운뎃점 · 줄표 · Claude Code 0건, 자리표시자는 세 가지뿐, 출처 없는 금액 · 수치 단위 0건
  for (const s of [...allStrings(CATALYST_TEXT), ...allStrings(PUBLIC_DEMAND_CATALOG)]) {
    assert.doesNotMatch(s, BANNED_UI_RE, s);
    for (const m of s.match(/\[[^\]]*\]/g) || []) assert.ok(['[직접 입력: 금액]', '[직접 입력: 날짜]', '[직접 입력: 대상]'].includes(m), m);
    assert.doesNotMatch(s, /\d+\s*(?:원|만\s*원|달러|%|퍼센트|kg|명)(?![가-힣])/u, s);
  }
  // 생활 루틴은 의료 · 통증 · 극단 식이를 다루지 않는다
  const routine = PUBLIC_DEMAND_CATALOG.find(t => t.template_id === 'daily_routine_reset');
  assert.doesNotMatch(allStrings(routine).join(' '), /통증|치료|처방|다이어트|칼로리|식단|운동|스트레칭/u);
});

test('촉매: 근거 매칭 제안은 source_event_ids · 사람 직접 실행 고지를 갖고, 회사 칸에서는 routine_life를 내지 않는다', () => {
  const personal = fold(workEvents());
  const res = generateCatalystProposals({ state: personal, now: NOW, maxCount: 2 });
  assert.equal(res.proposals.length, 2);
  assert.equal(res.weekly_cap_reached, false);
  assert.equal(res.weekly_proposed_count, 0);
  for (const p of res.proposals) {
    assert.ok(p.source_event_ids.length > 0);
    assert.equal(p.requires_human_action, true);
    assert.equal(p.human_action_notice, CATALYST_TEXT.catalystHumanNotice);
    assert.equal(p.branches.length, 3);
    assert.equal(p.estimated_cost_note, '추가 비용 없음');
  }
  assert.equal(res.proposals[0].template_id, 'quote_reply_kit');
  assert.ok(res.proposals[0].source_event_ids.includes('src-recurring'));

  // 회사 칸: 루틴 근거만 강하게 있어도 routine_life는 절대 나오지 않는다
  const companyEvents = [
    ev('core_declared', { slot_key: 'recurring_tasks', value: '매일 아침 루틴 습관 정리' }, { id: 'c-routine', compartment_id: 'company', ts: daysAgo(3) }),
    ev('core_declared', { slot_key: 'answer_structure', value: '공지 안내문 번호 목록으로' }, { id: 'c-notice', compartment_id: 'company', ts: daysAgo(3) }),
  ];
  const company = fold(companyEvents, { compartmentId: 'company' });
  const all = generateCatalystProposals({ state: company, now: NOW, maxCount: 10 });
  assert.ok(all.proposals.length >= 1);
  for (const p of all.proposals) assert.ok(COMPANY_ALLOWED_INTENTS.includes(p.intent_enum), p.intent_enum);
  assert.ok(!all.proposals.some(p => p.template_id === 'daily_routine_reset'));
  // 같은 근거를 개인 칸에 두면 routine_life가 나올 수 있다(회사 칸 차단이 실제로 걸렸음을 대조)
  const personalSame = fold(companyEvents.map(e => ({ ...e, compartment_id: 'personal' })));
  assert.ok(generateCatalystProposals({ state: personalSame, now: NOW, maxCount: 10 }).proposals.some(p => p.template_id === 'daily_routine_reset'));
});

test('촉매 GA9: state.forbidden_lines · universal_core.forbid_list · blocked_topics 금지선과 겹치는 템플릿 제외, 초안에 금지선 원문 미출력', () => {
  const forbidRaw = '견적 이야기는 먼저 꺼내지 마';
  const events = [...workEvents(), ev('core_declared', { slot_key: 'forbid_list', value: forbidRaw }, { id: 'src-forbid', ts: daysAgo(5), sensitivity_tag: 'sensitive_raw' })];
  const state = fold(events);
  assert.equal(state.forbidden_lines[0].text, forbidRaw, '금지선은 foldLedger의 실제 저장 위치(state.forbidden_lines)에 있다');
  const res = generateCatalystProposals({ state, now: NOW, maxCount: 10 });
  assert.ok(res.proposals.length > 0);
  assert.ok(!res.proposals.some(p => p.template_id === 'quote_reply_kit'), '견적 템플릿 제외');
  assert.ok(!res.proposals.some(p => p.source_event_ids.includes('src-recurring')), '금지선 핵심어가 든 근거도 제외');
  for (const p of res.proposals) {
    const draft = buildPrebuiltDraft({ proposal: p, branchId: p.branches[0].branch_id, state, now: NOW });
    assert.equal(draft.ok, true);
    assert.ok(!draft.body_text.includes(forbidRaw));
    assert.ok(!draft.body_text.includes('견적'));
    assert.ok(!JSON.stringify(p).includes(forbidRaw));
  }

  // universal_core.forbid_list(값 형태)와 blocked_topics도 읽는다
  const viaCore = clone(fold(workEvents()));
  viaCore.universal_core.forbid_list = { slot_key: 'forbid_list', value: '숏폼 영상 얘기 금지', status: 'confirmed' };
  viaCore.blocked_topics = { '업무>회의록': { topic_path: '업무>회의록' } };
  viaCore.universal_core.recurring_tasks.value = '매주 회의록 정리와 숏폼 영상 기획';
  const r2 = generateCatalystProposals({ state: viaCore, now: NOW, maxCount: 10 });
  assert.ok(!r2.proposals.some(p => ['shortform_hook_draft', 'meeting_action_memo'].includes(p.template_id)));

  // GA14: 제안 뒤 새로 생긴 금지선이 제안 제목 · 템플릿과 겹치면 초안 자체를 만들지 않는다(금지선 원문도 나오지 않는다)
  const base = fold(workEvents());
  const quote = generateCatalystProposals({ state: base, now: NOW }).proposals.find(p => p.template_id === 'quote_reply_kit');
  const later = clone(base);
  later.forbidden_lines = [{ event_id: 'f2', text: '문의 내용 다시 꺼내지 마' }];
  const d2 = buildPrebuiltDraft({ proposal: quote, branchId: 'scope_first', state: later, now: NOW });
  assert.deepEqual(d2, { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' });
  assert.ok(!JSON.stringify(d2).includes('문의 내용 다시 꺼내지 마'));
});

test('촉매: 고위험 책임 조언 근거는 매칭에서 즉시 제외한다', () => {
  const events = [
    ev('core_declared', { slot_key: 'recurring_tasks', value: '매주 삼성전자 주식 살까 매수 판단 정리' }, { id: 'risky', ts: daysAgo(4) }),
    ev('overlay_upserted', { guide_domain: 'study', slot_key: 'target_exam', value: 'TOPIK 문법 복습' }, { id: 'safe-study', ts: daysAgo(4) }),
  ];
  const state = fold(events);
  const res = generateCatalystProposals({ state, now: NOW, maxCount: 10 });
  assert.ok(res.proposals.length >= 1);
  for (const p of res.proposals) assert.ok(!p.source_event_ids.includes('risky'));
  // 고위험 근거만 있으면 제안 0건
  const onlyRisky = fold([events[0]]);
  assert.equal(generateCatalystProposals({ state: onlyRisky, now: NOW }).proposals.length, 0);
});

test('촉매: 보호 · 삭제 유예 · 격리 · 만 14세 미만 상태에서는 제안 0건(guarded)', () => {
  const state = fold(workEvents());
  for (const flag of ['pending_wipe', 'access_quarantined', 'storage_frozen_under_14', 'pending_under_14_confirm']) {
    const s = clone(state);
    s[flag] = flag === 'pending_wipe' ? { started_at: NOW } : true;
    const r = generateCatalystProposals({ state: s, now: NOW });
    assert.deepEqual(r.proposals, []);
    assert.equal(r.blocked_reason, 'guarded');
    assert.equal(r.weekly_cap_reached, false);
    assert.equal(buildPrebuiltDraft({ proposal: { proposal_id: 'x', template_id: 'quote_reply_kit' }, branchId: 'scope_first', state: s }).ok, false);
  }
});

const proposedEvent = (pid, templateId, ts, sources = ['src-recurring']) => {
  const t = PUBLIC_DEMAND_CATALOG.find(x => x.template_id === templateId);
  return ev('catalyst_proposed', {
    proposal_id: pid,
    template_id: templateId,
    intent_enum: t.intent_enum,
    title: t.title,
    reason_line: t.reason_line,
    source_event_ids: sources,
    branches: t.branches.map(b => ({ branch_id: b.branch_id, label: b.label, summary: b.summary, steps: [...b.steps] })),
    estimated_time_min: t.estimated_time_min,
    estimated_cost_note: t.estimated_cost_note,
    done_criteria: t.done_criteria,
  }, { id: `ev-${pid}`, ts });
};

test('촉매 GA11 · CA7 · A7: 최근 7일 제안 수(기각 · 사용 포함)로 주 2회 상한을 정확히 지킨다', () => {
  assert.equal(CATALYST_WEEKLY_CAP, 2);
  // 1건 남았을 때 maxCount 2를 줘도 1건만
  const one = fold([...workEvents(), proposedEvent('p-old', 'quote_reply_kit', daysAgo(2))]);
  assert.equal(one.catalyst.weekly_proposed_count, 1);
  const r1 = generateCatalystProposals({ state: one, now: NOW, maxCount: 2 });
  assert.equal(r1.weekly_proposed_count, 1);
  assert.equal(r1.remaining_slots, 1);
  assert.equal(r1.proposals.length, 1);
  assert.notEqual(r1.proposals[0].template_id, 'quote_reply_kit', '최근 7일 안에 제안된 템플릿은 다시 내지 않는다');

  // 2건을 모두 넘겨도(기각) 상한 도달
  const dismissedTwo = fold([
    ...workEvents(),
    proposedEvent('p1', 'quote_reply_kit', daysAgo(3)),
    ev('catalyst_dismissed', { proposal_id: 'p1', template_id: 'quote_reply_kit', reason: 'not_now' }, { ts: daysAgo(3) }),
    proposedEvent('p2', 'topik_weak_review', daysAgo(1)),
    ev('catalyst_dismissed', { proposal_id: 'p2', template_id: 'topik_weak_review', reason: 'not_now' }, { ts: daysAgo(1) }),
  ]);
  assert.equal(dismissedTwo.catalyst.weekly_proposed_count, 2);
  assert.equal(dismissedTwo.catalyst.weekly_cap_reached, true);
  assert.equal(dismissedTwo.catalyst.funnel.dismissed, 2);
  const r2 = generateCatalystProposals({ state: dismissedTwo, now: NOW, maxCount: 2 });
  assert.deepEqual(r2.proposals, []);
  assert.equal(r2.weekly_cap_reached, true);
  assert.equal(r2.remaining_slots, 0);

  // 7일이 지난 제안은 세지 않는다
  const stale = fold([...workEvents(), proposedEvent('p-a', 'quote_reply_kit', daysAgo(8)), proposedEvent('p-b', 'topik_weak_review', daysAgo(9))]);
  assert.equal(stale.catalyst.weekly_proposed_count, 0);
  assert.equal(generateCatalystProposals({ state: stale, now: NOW, maxCount: 2 }).proposals.length, 2);
});

test('촉매 CA12 · GA13: 6사건 4단계 퍼널과 L4 강점 누적(edit_ratio <= 0.35), 수정 · 사용 검증', () => {
  const base = fold(workEvents());
  const proposal = generateCatalystProposals({ state: base, now: daysAgo(10), maxCount: 1, idGen: () => 'p-funnel' }).proposals[0];
  assert.equal(proposal.proposal_id, 'p-funnel');
  const draft = buildPrebuiltDraft({ proposal, branchId: proposal.branches[0].branch_id, state: base, now: daysAgo(10), idGen: () => 'd-funnel' });
  assert.equal(draft.ok, true);
  assert.equal(draft.draft_id, 'd-funnel');
  const smallEdit = draft.body_text.replace('[직접 입력: 대상]', '김 대표');
  const m = computeDraftEditMetrics(draft.body_text, smallEdit);
  assert.ok(m.edit_ratio > 0 && m.edit_ratio <= CATALYST_L4_EDIT_RATIO_MAX);
  assert.ok(validateCatalystDraftEdit({ editedText: smallEdit }).ok);

  const funnelEvents = [
    ...workEvents(),
    ev('catalyst_proposed', proposal, { id: 'cp1', ts: daysAgo(10) }),
    ev('catalyst_accepted', { proposal_id: 'p-funnel', template_id: proposal.template_id, branch_id: draft.branch_id }, { id: 'ca1', ts: daysAgo(10) }),
    ev('catalyst_draft_generated', { proposal_id: 'p-funnel', branch_id: draft.branch_id, draft_id: 'd-funnel', draft_title: draft.title, draft_text: draft.body_text }, { id: 'cg1', ts: daysAgo(10) }),
    ev('catalyst_draft_edited', { proposal_id: 'p-funnel', draft_id: 'd-funnel', edited_text: smallEdit, edit_distance: m.edit_distance, edit_ratio: m.edit_ratio }, { id: 'ce1', ts: daysAgo(10) }),
    ev('catalyst_used', { proposal_id: 'p-funnel', draft_id: 'd-funnel', human_confirmed: true }, { id: 'cu1', ts: daysAgo(10) }),
    proposedEvent('p-skip', 'topik_weak_review', daysAgo(9), ['src-exam']),
    ev('catalyst_dismissed', { proposal_id: 'p-skip', template_id: 'topik_weak_review', reason: 'not_now' }, { id: 'cd1', ts: daysAgo(9) }),
  ];
  const s = fold(funnelEvents);
  assert.deepEqual(s.catalyst.funnel, { proposed: 2, accepted: 1, draft_generated: 1, edited: 1, used: 1, dismissed: 1, avg_edit_ratio: m.edit_ratio });
  assert.equal(s.catalyst.active_drafts.length, 1);
  assert.equal(s.catalyst.active_drafts[0].text, smallEdit);
  assert.equal(s.catalyst.active_drafts[0].used, true);
  assert.equal(s.catalyst.proposals.find(p => p.proposal_id === 'p-funnel').status, 'used');
  assert.equal(s.catalyst.proposals.find(p => p.proposal_id === 'p-skip').status, 'dismissed');
  assert.equal(s.catalyst.weekly_proposed_count, 0, '9~10일 전 제안은 이번 주 상한에 들지 않는다');
  const strength = s.catalyst.l4_strengths.find(x => x.template_id === proposal.template_id);
  assert.ok(strength);
  assert.equal(strength.score, 3);
  assert.equal(strength.low_edit_count, 1);
  assert.equal(strength.used_count, 1);
  assert.deepEqual(strength.evidence_event_ids, ['ce1', 'cu1']);

  // 큰 수정(>0.35)은 L4 강점을 더하지 않고, 사람 확인 없는 사용 기록은 무시한다
  const bigEdit = '완전히 다른 내용으로 새로 썼습니다.';
  const s2 = fold([
    ...funnelEvents.slice(0, workEvents().length + 3),
    ev('catalyst_draft_edited', { proposal_id: 'p-funnel', draft_id: 'd-funnel', edited_text: bigEdit }, { id: 'ce-big', ts: daysAgo(10) }),
    ev('catalyst_used', { proposal_id: 'p-funnel', draft_id: 'd-funnel', human_confirmed: false }, { id: 'cu-x', ts: daysAgo(10) }),
  ]);
  assert.equal(s2.catalyst.funnel.used, 0);
  assert.equal(s2.catalyst.l4_strengths.length, 0);
  assert.ok(s2.catalyst.funnel.avg_edit_ratio > CATALYST_L4_EDIT_RATIO_MAX);

  // 다음 주에는 검증된 L4 강점이 같은 템플릿 제안 근거로 쓰인다
  const next = generateCatalystProposals({ state: s, now: NOW, maxCount: 2 });
  const again = next.proposals.find(p => p.template_id === proposal.template_id);
  assert.ok(again);
  assert.ok(again.source_event_ids.includes('cu1'));
});

test('촉매 CA6 · A4: 초안 수정은 4,000자 · 고위험 · T1 건강 원사실을 막고 T2에서만 건강 원사실을 허용한다', () => {
  assert.equal(CATALYST_DRAFT_MAX_CHARS, 4000);
  assert.deepEqual(validateCatalystDraftEdit({ editedText: '가'.repeat(4001) }), { ok: false, code: 'DRAFT_TOO_LONG' });
  assert.equal(validateCatalystDraftEdit({ editedText: '가'.repeat(4000) }).ok, true);
  assert.deepEqual(validateCatalystDraftEdit({ editedText: '삼성전자 주식 지금 사도 될까요' }), { ok: false, code: 'HIGH_RISK_BLOCKED' });
  assert.deepEqual(validateCatalystDraftEdit({ editedText: '저는 당뇨가 있어서 일정 조율이 필요합니다.' }), { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' });
  assert.deepEqual(validateCatalystDraftEdit({ editedText: '저는 당뇨가 있어서 일정 조율이 필요합니다.', trialTier: 'T0' }), { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' });
  assert.deepEqual(validateCatalystDraftEdit({ editedText: '저는 당뇨가 있어서 일정 조율이 필요합니다.', trialTier: 'T2' }), { ok: true, text: '저는 당뇨가 있어서 일정 조율이 필요합니다.' });
  assert.deepEqual(validateCatalystDraftEdit({ editedText: '다음 주 화요일 회의로 옮기겠습니다.' }), { ok: true, text: '다음 주 화요일 회의로 옮기겠습니다.' });

  // 원장에서도 T1 건강 원사실 수정본은 접지 않는다(이중 방어)
  const s = fold([
    ...workEvents(),
    proposedEvent('p-h', 'quote_reply_kit', daysAgo(1)),
    ev('catalyst_draft_generated', { proposal_id: 'p-h', branch_id: 'scope_first', draft_id: 'd-h', draft_title: 't', draft_text: '원본 초안' }, { ts: daysAgo(1) }),
    ev('catalyst_draft_edited', { proposal_id: 'p-h', draft_id: 'd-h', edited_text: '원본 초안 고혈압 복약 중' }, { ts: daysAgo(1) }),
  ]);
  assert.equal(s.catalyst.funnel.edited, 0);
  assert.equal(s.catalyst.active_drafts[0].text, '원본 초안');
});

test('촉매: computeDraftEditMetrics는 결정론적 글자 · 어절 레벤슈타인과 0..1 비율을 낸다', () => {
  assert.deepEqual(computeDraftEditMetrics('같은 문장', '같은 문장'), { edit_distance: 0, edit_ratio: 0, units: 5, token_distance: 0, token_ratio: 0 });
  const m = computeDraftEditMetrics('abc', 'abd');
  assert.equal(m.edit_distance, 1);
  assert.equal(m.edit_ratio, 0.3333);
  assert.equal(computeDraftEditMetrics('', '').edit_ratio, 0);
  assert.equal(computeDraftEditMetrics('', '새 글').edit_ratio, 1);
  assert.equal(computeDraftEditMetrics('오늘 회의 결론', '오늘 회의 요약').token_distance, 1);
  assert.deepEqual(computeDraftEditMetrics('가나다라', '가다라마'), computeDraftEditMetrics('가나다라', '가다라마'));
});

test('촉매: 선완성 초안은 1층 공통 필수 규칙과 높임말 · 반말 어미를 실제로 반영한다', () => {
  const rules = [
    ev('core_declared', { slot_key: 'recurring_tasks', value: '매주 회의록 정리' }, { id: 'r0', ts: daysAgo(3) }),
    ev('core_declared', { slot_key: 'answer_length', value: '자세히 풀어서' }, { id: 'r1', ts: daysAgo(3) }),
    ev('core_declared', { slot_key: 'conclusion_order', value: '결론 먼저' }, { id: 'r2', ts: daysAgo(3) }),
    ev('core_declared', { slot_key: 'answer_structure', value: '번호 목록으로' }, { id: 'r3', ts: daysAgo(3) }),
    ev('core_declared', { slot_key: 'assertiveness', value: '단정적으로 분명하게' }, { id: 'r4', ts: daysAgo(3) }),
    ev('core_declared', { slot_key: 'decision_style', value: '빠르게 바로 실행' }, { id: 'r5', ts: daysAgo(3) }),
  ];
  const polite = fold(rules);
  const p = generateCatalystProposals({ state: polite, now: NOW }).proposals.find(x => x.template_id === 'meeting_action_memo');
  assert.ok(p);
  const d = buildPrebuiltDraft({ proposal: p, branchId: 'decision_list', state: polite, now: NOW });
  assert.equal(d.ok, true);
  assert.equal(d.requires_human_action, true);
  assert.equal(d.human_action_notice, CATALYST_TEXT.catalystHumanNotice);
  assert.equal(d.branch_id, 'decision_list');
  assert.equal(d.proposal_id, p.proposal_id);
  assert.deepEqual(d.applied_rules.map(r => `${r.slot_key}:${r.mode}`), [
    'answer_length:detailed', 'conclusion_order:conclusion_first', 'answer_structure:numbered', 'assertiveness:assertive', 'decision_style:fast', 'honorific:polite',
  ]);
  const lines = d.body_text.split('\n');
  assert.match(lines[1], /^먼저 결론부터 말씀드리면/);
  assert.ok(lines.includes('1. 결정 사항 모으기'));
  assert.match(d.body_text, /한 번씩 확인해 주세요\./);
  assert.match(d.body_text, /자리표시자만 채우면 완성되는 구성입니다\./);
  assert.match(d.body_text, /지금 바로 할 일은 결정 사항 모으기입니다\./);
  assert.ok(d.body_text.endsWith(CATALYST_TEXT.catalystHumanNotice));
  assert.doesNotMatch(d.body_text, BANNED_UI_RE);

  // 짧게 · 결론 나중 · 문단 · 반말(본인 명시 요청)
  const casual = fold([
    rules[0],
    ev('core_declared', { slot_key: 'answer_length', value: '짧게 핵심만' }, { ts: daysAgo(2) }),
    ev('core_declared', { slot_key: 'conclusion_order', value: '결론은 마지막에' }, { ts: daysAgo(2) }),
    ev('honorific_set', { mode: 'casual', explicit_user_request: true }, { ts: daysAgo(2) }),
  ]);
  assert.equal(casual.persona.honorific, 'casual');
  const d2 = buildPrebuiltDraft({ proposal: p, branchId: 'decision_list', state: casual, now: NOW });
  assert.deepEqual(d2.applied_rules.map(r => `${r.slot_key}:${r.mode}`), ['answer_length:short', 'conclusion_order:conclusion_last', 'honorific:casual']);
  assert.ok(!d2.body_text.includes('1. 결정 사항 모으기'), '짧게 선호면 진행 순서를 생략한다');
  assert.match(d2.body_text, /준비했어\./);
  assert.match(d2.body_text, /결론부터 말하면, 이번 초안 방향은 .+야\./);
  assert.ok(d2.body_text.indexOf('결론부터 말하면') > d2.body_text.indexOf('초안\n'));
  assert.doesNotMatch(d2.body_text, /말씀드리면|준비했습니다/);
  assert.equal(buildPrebuiltDraft({ proposal: p, branchId: 'nope', state: polite }).ok, false);
});

test('촉매 GA4 · CA6: 근거 개별 삭제 시 collectCascadeCatalystEventIds 전이 폐포와 foldLedger 무효화', () => {
  const chain = [
    ...workEvents(),
    proposedEvent('p-c', 'quote_reply_kit', daysAgo(10), ['src-recurring']),
    ev('catalyst_accepted', { proposal_id: 'p-c', template_id: 'quote_reply_kit', branch_id: 'scope_first' }, { id: 'acc-c', ts: daysAgo(10) }),
    ev('catalyst_draft_generated', { proposal_id: 'p-c', branch_id: 'scope_first', draft_id: 'd-c', draft_title: 't', draft_text: '초안 본문입니다' }, { id: 'gen-c', ts: daysAgo(10) }),
    ev('catalyst_draft_edited', { proposal_id: 'p-c', draft_id: 'd-c', edited_text: '초안 본문입니다!' }, { id: 'edit-c', ts: daysAgo(10) }),
    ev('catalyst_used', { proposal_id: 'p-c', draft_id: 'd-c', human_confirmed: true }, { id: 'used-c', ts: daysAgo(10) }),
    // L4 강점(used-c)을 근거로 다음 주에 다시 낸 제안도 전이로 따라간다
    proposedEvent('p-c2', 'quote_reply_kit', daysAgo(1), ['used-c']),
    ev('catalyst_accepted', { proposal_id: 'p-c2', template_id: 'quote_reply_kit', branch_id: 'fast_reply' }, { id: 'acc-c2', ts: daysAgo(1) }),
    // 무관한 제안은 남는다
    proposedEvent('p-keep', 'topik_weak_review', daysAgo(1), ['src-exam']),
  ];
  const before = fold(chain);
  assert.equal(before.catalyst.proposals.length, 3);
  assert.equal(before.catalyst.funnel.used, 1);
  assert.equal(before.catalyst.l4_strengths.length, 1);

  const derived = collectCascadeCatalystEventIds(chain, ['src-recurring']);
  assert.deepEqual(new Set(derived), new Set(['ev-p-c', 'acc-c', 'gen-c', 'edit-c', 'used-c', 'ev-p-c2', 'acc-c2']));
  assert.ok(!derived.includes('ev-p-keep'));
  assert.ok(!derived.includes('src-recurring'), '입력 ID 자체는 결과에 넣지 않는다');
  // 제안 사건을 직접 지워도 같은 폐포
  assert.deepEqual(new Set(collectCascadeCatalystEventIds(chain, new Set(['ev-p-c']))), new Set(['acc-c', 'gen-c', 'edit-c', 'used-c', 'ev-p-c2', 'acc-c2']));
  assert.deepEqual(collectCascadeCatalystEventIds(chain, []), []);

  const after = fold([...chain, ev('event_deleted', { target_event_id: 'src-recurring' }, { ts: NOW })]);
  assert.deepEqual(after.catalyst.proposals.map(p => p.proposal_id), ['p-keep']);
  assert.deepEqual(after.catalyst.active_drafts, []);
  assert.deepEqual(after.catalyst.l4_strengths, []);
  assert.deepEqual(after.catalyst.funnel, { proposed: 1, accepted: 0, draft_generated: 0, edited: 0, used: 0, dismissed: 0, avg_edit_ratio: 0 });
  for (const id of derived) assert.ok(after.tombstones.includes(id), `${id} 톰스톤 포함`);
  assert.equal(after.universal_core.recurring_tasks, undefined);
});

test('촉매: 통째 삭제(wipe_epoch 상승)와 만 14세 미만 확인 파기는 촉매 상태를 100% 초기화한다', () => {
  const chain = [
    ...workEvents(),
    proposedEvent('p-w', 'quote_reply_kit', daysAgo(1)),
    ev('catalyst_dismissed', { proposal_id: 'p-w', template_id: 'quote_reply_kit', reason: 'x' }, { ts: daysAgo(1) }),
  ];
  const before = fold(chain);
  assert.equal(before.catalyst.proposals.length, 1);
  const wiped = fold([
    ...chain,
    ev('wipe_requested', { finalize_at: NOW }, { ts: NOW }),
    { ...ev('wipe_finalized', {}, { ts: NOW }), wipe_epoch: 1 },
  ]);
  assert.equal(wiped.wipe_epoch, 1);
  assert.deepEqual(wiped.catalyst, {
    proposals: [], active_drafts: [], weekly_proposed_count: 0, weekly_proposed_timestamps: [], weekly_cap_reached: false,
    funnel: { proposed: 0, accepted: 0, draft_generated: 0, edited: 0, used: 0, dismissed: 0, avg_edit_ratio: 0 },
    l4_strengths: [],
  });
  const purged = fold([...chain, ev('under_14_confirmed', { purge: true }, { ts: NOW })]);
  assert.equal(purged.catalyst.proposals.length, 0);
  assert.equal(purged.catalyst.funnel.proposed, 0);
  assert.equal(generateCatalystProposals({ state: purged, now: NOW }).blocked_reason, 'guarded');
});

// ═════════════════════════ 2. 교육 어댑터 ═════════════════════════

test('교육: 까몽 · 마린 · 몽글 7축 Character Envelope 대역과 클램핑', () => {
  assert.deepEqual([...EDU_SUPPORTED_TUTORS], ['kkamong', 'marin', 'mongle']);
  const expected = {
    kkamong: [[0.55, 0.9], [0.25, 0.65], [0.55, 0.9], [0.45, 0.85], [0.35, 0.75], [0.25, 0.65], [0.45, 0.85]],
    marin: [[0.5, 0.85], [0.35, 0.75], [0.3, 0.65], [0.2, 0.55], [0.55, 0.9], [0.5, 0.9], [0.45, 0.8]],
    mongle: [[0.65, 0.95], [0.15, 0.45], [0.35, 0.7], [0.3, 0.65], [0.3, 0.65], [0.2, 0.6], [0.4, 0.75]],
  };
  for (const [id, bands] of Object.entries(expected)) {
    PERSONA_AXES.forEach((axis, i) => assert.deepEqual([...PULSE_TUTOR_ENVELOPES[id].envelope[axis]], bands[i], `${id}.${axis}`));
    const low = clampPersonaToTutorEnvelope(Object.fromEntries(PERSONA_AXES.map(a => [a, 0])), id);
    const high = clampPersonaToTutorEnvelope(Object.fromEntries(PERSONA_AXES.map(a => [a, 1])), id);
    PERSONA_AXES.forEach((axis, i) => {
      assert.equal(low[axis], bands[i][0]);
      assert.equal(high[axis], bands[i][1]);
    });
    const inside = Object.fromEntries(PERSONA_AXES.map((a, i) => [a, (bands[i][0] + bands[i][1]) / 2]));
    assert.deepEqual(clampPersonaToTutorEnvelope(inside, id), Object.fromEntries(PERSONA_AXES.map(a => [a, Math.round(inside[a] * 10000) / 10000])));
  }
  const vec = { warmth: 0.1, directness_push: 0.99, extra: 'keep' };
  const copy = clampPersonaToTutorEnvelope(vec, null);
  assert.deepEqual(copy, vec);
  assert.notEqual(copy, vec);
  assert.deepEqual(clampPersonaToTutorEnvelope(vec, 'unknown_tutor'), vec);
});

test('교육: 미성년 안전 트랙은 연령 미확정(unknown)까지 fail-closed, 철학 논리는 성인 + 3급 이상 또는 모국어 보조일 때만', () => {
  for (const ageStatus of ['unknown', 'minor_under_14', 'minor_14_18', undefined]) {
    const r = resolveEduSafetyAndScope({ ageStatus, topikLevel: 6, nativeLang: 'ko', nativeAssistAvailable: true });
    assert.equal(r.minor_safe_track, true, String(ageStatus));
    assert.equal(r.philosophy_logic_allowed, false);
    assert.equal(r.recommended_category, 'study_pacemaker');
    assert.ok(r.blocked_topics_default.includes('relation_philosophy'));
    assert.deepEqual(r.allowed_topics, ['학습', '진로', '교우']);
  }
  assert.equal(resolveEduSafetyAndScope({ ageStatus: 'adult', topikLevel: 2, nativeLang: 'mn' }).philosophy_logic_allowed, false);
  assert.equal(resolveEduSafetyAndScope({ ageStatus: 'adult', topikLevel: 3, nativeLang: 'mn' }).philosophy_logic_allowed, true);
  assert.equal(resolveEduSafetyAndScope({ ageStatus: 'adult', topikLevel: 0, nativeLang: 'ko' }).philosophy_logic_allowed, true);
  assert.equal(resolveEduSafetyAndScope({ ageStatus: 'adult', topikLevel: 1, nativeLang: 'vi', nativeAssistAvailable: true }).philosophy_logic_allowed, true);
  assert.equal(resolveEduSafetyAndScope({ ageStatus: 'adult' }).minor_safe_track, false);
});

test('교육: TOPIK 0~2급 언어 장벽 단답은 Topic · Tone Delta 오판을 억제하되 명시 거부는 언제나 존중한다', () => {
  for (const userText of ['네', '예', '좋아요', '알겠어요', '몰라요', '어려워요', '괜찮아요', 'ok', 'OK.', 'yes', 'no', 'тийм', 'за', 'vâng', 'はい']) {
    const r = adjustRejectionForLanguageBarrier({ topikLevel: 1, nativeLang: 'mn', userText, baseImplicit: { topicDeltaRejected: true } });
    assert.equal(r.suppressed_by_language_barrier, true, userText);
    assert.equal(r.topic_delta_suppressed, true);
    assert.equal(r.tone_delta_suppressed, true);
    assert.equal(r.topicDeltaRejected, false);
  }
  const explicit = adjustRejectionForLanguageBarrier({ topikLevel: 0, nativeLang: 'mn', userText: '네', explicitRejected: true, baseImplicit: { topicDeltaRejected: true } });
  assert.equal(explicit.suppressed_by_language_barrier, false);
  assert.equal(explicit.topic_delta_suppressed, false);
  assert.equal(explicit.topicDeltaRejected, true, '명시 거부 판정은 그대로 둔다');
  assert.equal(adjustRejectionForLanguageBarrier({ topikLevel: 3, nativeLang: 'mn', userText: '네' }).suppressed_by_language_barrier, false);
  assert.equal(adjustRejectionForLanguageBarrier({ topikLevel: 1, nativeLang: 'ko', userText: '네' }).suppressed_by_language_barrier, false);
  assert.equal(adjustRejectionForLanguageBarrier({ topikLevel: 1, nativeLang: 'mn', userText: '이 주제는 별로 안 좋아해요 다른 걸로' }).suppressed_by_language_barrier, false);
});

test('교육 GA12: DEFAULT_STRATA_TOPIK_SEED 24노드 · 간선이 실제 strata/maps 정본 파일과 100% 일치한다', () => {
  const maps = {
    'topik-i': readJson('strata/maps/topik-i.json'),
    'topik-ii-units': readJson('strata/maps/topik-ii-units.json'),
    'topik-speaking': readJson('strata/maps/topik-speaking.json'),
  };
  const seed = DEFAULT_STRATA_TOPIK_SEED;
  assert.equal(seed.nodes.length, 24);
  assert.equal(new Set(seed.nodes.map(n => n.id)).size, 24);
  const counts = {};
  for (const node of seed.nodes) {
    const fileNode = maps[node.source_map].nodes.find(n => n.id === node.id);
    assert.ok(fileNode, `${node.id} 가 ${node.source_map}에 있어야 한다`);
    assert.equal(node.label_ko, fileNode.label_ko, node.id);
    assert.equal(node.kind, fileNode.kind, node.id);
    assert.equal(node.domain ?? null, fileNode.domain ?? null, node.id);
    assert.equal(node.level?.intro ?? null, fileNode.level?.intro ?? null, node.id);
    assert.equal(node.level?.basis ?? null, fileNode.level?.basis ?? null, node.id);
    assert.equal(node.material?.band ?? null, fileNode.material?.band ?? null, node.id);
    const key = node.source_map === 'topik-speaking' ? 'speaking'
      : node.level ? `${node.source_map}:${node.level.intro}` : `${node.source_map}:skill`;
    counts[key] = (counts[key] || 0) + 1;
  }
  assert.deepEqual(counts, { 'topik-i:1': 4, 'topik-i:2': 4, 'topik-i:skill': 4, 'topik-ii-units:3': 3, 'topik-ii-units:4': 3, speaking: 6 });
  // 말하기 6종 전체
  assert.deepEqual(seed.nodes.filter(n => n.source_map === 'topik-speaking').map(n => n.id).sort(), maps['topik-speaking'].nodes.map(n => n.id).sort());
  // 간선: 시드 간선은 모두 실제 recommended_before, 두 끝이 시드에 든 실제 간선은 빠짐없이
  const ids = new Set(seed.nodes.map(n => n.id));
  const fileEdges = maps['topik-i'].edges.filter(e => e.type === 'recommended_before' && ids.has(e.from) && ids.has(e.to)).map(e => `${e.from}>${e.to}`).sort();
  assert.ok(fileEdges.length >= 2);
  assert.deepEqual(seed.edges.map(e => `${e.from}>${e.to}`).sort(), fileEdges);
  for (const e of seed.edges) assert.equal(e.type, 'recommended_before');
});

test('교육: resolveStrataNodeBand와 교육 그릇 전용 Strata 추천(선행 승격 · 취약 우선 · 완료 제외 · 0급 advanced 미추천)', () => {
  const byId = id => DEFAULT_STRATA_TOPIK_SEED.nodes.find(n => n.id === id);
  assert.deepEqual(resolveStrataNodeBand(byId('G201')), { minLevel: 1, maxLevel: 1 });
  assert.deepEqual(resolveStrataNodeBand(byId('S416')), { minLevel: 4, maxLevel: 4 });
  assert.deepEqual(resolveStrataNodeBand(byId('ko.speaking.answer')), { minLevel: 1, maxLevel: 2 });
  assert.deepEqual(resolveStrataNodeBand(byId('ko.speaking.narrate')), { minLevel: 3, maxLevel: 4 });
  assert.deepEqual(resolveStrataNodeBand(byId('ko.speaking.interpret')), { minLevel: 5, maxLevel: 6 });
  assert.deepEqual(resolveStrataNodeBand(byId('ko.listening.detail')), { minLevel: 1, maxLevel: 2 });
  assert.deepEqual(resolveStrataNodeBand({ id: 'ko2.reading.main', level: null }), { minLevel: 3, maxLevel: 6 });
  assert.equal(resolveStrataNodeBand({ id: 'sit-travel-order', level: null }), null);

  for (const vessel of ['voice', 'catalyst', undefined, 'Education']) {
    assert.deepEqual(selectStrataRecommendations({ vessel, topikLevel: 1 }), { allowed: false, reason: 'STRATA_EDUCATION_ONLY', items: [] });
  }

  const zero = selectStrataRecommendations({ vessel: 'education', topikLevel: 0, maxItems: 30 });
  assert.equal(zero.allowed, true);
  assert.equal(zero.target_level, 1);
  const zeroIds = zero.items.map(i => i.node_id);
  assert.ok(!zeroIds.includes('ko.speaking.interpret'));
  assert.ok(!zeroIds.includes('ko.speaking.opinion'));
  for (const item of zero.items) assert.ok(item.band.minLevel <= 1 && item.band.maxLevel >= 1, item.node_id);
  assert.ok(zeroIds.includes('G201') && zeroIds.includes('ko.speaking.answer'));
  assert.equal(selectStrataRecommendations({ vessel: 'education', topikLevel: 0 }).items.length, 3);

  // 취약 노드 최우선 + 미완료 선행 노드 먼저
  const weak = selectStrataRecommendations({ vessel: 'education', topikLevel: 2, weakNodeIds: ['ko.reading.negation'] });
  assert.deepEqual(weak.items.slice(0, 2).map(i => [i.node_id, i.reason]), [['ko.reading.detail', 'prerequisite'], ['ko.reading.negation', 'weak']]);
  const weakDone = selectStrataRecommendations({ vessel: 'education', topikLevel: 2, weakNodeIds: ['ko.reading.negation'], masteredNodeIds: ['ko.reading.detail'] });
  assert.deepEqual(weakDone.items[0], { node_id: 'ko.reading.negation', label_ko: '읽고 부정·변경 이해하기', domain: 'reading', band: { minLevel: 1, maxLevel: 2 }, reason: 'weak' });
  assert.ok(!weakDone.items.some(i => i.node_id === 'ko.reading.detail'));

  const five = selectStrataRecommendations({ vessel: 'education', topikLevel: 5, maxItems: 10 }).items.map(i => i.node_id);
  assert.deepEqual(five, ['ko.speaking.interpret', 'ko.speaking.opinion']);
  const four = selectStrataRecommendations({ vessel: 'education', topikLevel: 4, maxItems: 10, masteredNodeIds: ['S416'] }).items.map(i => i.node_id);
  assert.deepEqual(four, ['S447', 'S430', 'ko.speaking.narrate', 'ko.speaking.respond']);
  assert.equal(selectStrataRecommendations({ vessel: 'education', topikLevel: 9 }).target_level, 6);
});

// ═════════════════════════ 3. 원버튼 음성 그릇 ═════════════════════════

const freshState = () => fold([]);

test('음성: 5-2절 확정 문구가 설계서 원문과 같고 임계값이 고정돼 있다', () => {
  assert.ok(Object.keys(DOC_5_2).length >= 60);
  for (const [k, v] of Object.entries(DOC_5_2)) assert.equal(VOICE_TEXT[k], v, k);
  for (const s of allStrings(VOICE_TEXT)) assert.doesNotMatch(s, BANNED_UI_RE, s);
  assert.deepEqual({ ...VOICE_THRESHOLDS }, { NORMAL_CONFIDENCE: 0.55, HIGH_IMPACT_CONFIDENCE: 0.82, UNAVAILABLE_FALLBACK: 0.7, BUDGET_SOFT_KRW: 4000, BUDGET_HARD_KRW: 5000 });
});

test('음성 CA9 · A6 · GA8: Safari 확신도 0과 생략은 0.70으로 일반 대화를 통과하고, 고영향은 확신도와 무관하게 1탭 확인', () => {
  const normal = evaluateVoiceUtterance({ text: '오늘 회의 결론 정리해 줘', inputMode: 'voice', confidence: 0 });
  assert.equal(normal.action, 'proceed');
  assert.equal(normal.confidence_unavailable, true);
  assert.equal(normal.effective_confidence, 0.7);
  assert.equal(normal.store_allowed, true);
  for (const confidence of [0, null, undefined, NaN, 0.99, 0.83]) {
    const r = evaluateVoiceUtterance({ text: '모티프 기억 전부 지워', inputMode: 'voice', confidence });
    assert.equal(r.action, 'confirm_high_impact', String(confidence));
    assert.equal(r.store_allowed, false);
    assert.equal(r.pending_action.type, 'wipe_all');
    assert.equal(r.confirmation_prompt, VOICE_TEXT.confirmPromptWipe);
  }
  const omitted = evaluateVoiceUtterance({ text: '앞으로 반말로 해', inputMode: 'voice' });
  assert.equal(omitted.confidence_unavailable, true);
  assert.equal(omitted.action, 'confirm_high_impact');
  assert.equal(omitted.confirmation_prompt, VOICE_TEXT.confirmPromptCasual);
  const typed = evaluateVoiceUtterance({ text: '그 주제는 다시는 묻지 마', inputMode: 'text' });
  assert.equal(typed.action, 'confirm_high_impact');
  assert.equal(typed.confirmation_prompt, VOICE_TEXT.confirmPromptBlock);
  assert.equal(evaluateVoiceUtterance({ text: '기존 설정 바꾸고 싶어', inputMode: 'text' }).confirmation_prompt, VOICE_TEXT.confirmPromptOverwrite);

  const low = evaluateVoiceUtterance({ text: '회의 정리', inputMode: 'voice', confidence: 0.4 });
  assert.deepEqual([low.action, low.reason, low.store_allowed, low.prompt], ['reconfirm', 'LOW_CONFIDENCE', false, VOICE_TEXT.reconfirmLowConfidence]);
  const lowWipe = evaluateVoiceUtterance({ text: '모티프 초기화', inputMode: 'voice', confidence: 0.3 });
  assert.equal(lowWipe.action, 'reconfirm', '저확신 고영향은 재확인부터');
  const noise = evaluateVoiceUtterance({ text: '회의 정리', inputMode: 'voice', confidence: 0.9, backgroundNoise: true });
  assert.deepEqual([noise.action, noise.reason, noise.store_allowed], ['reconfirm', 'BACKGROUND_NOISE', false]);
  const broadcast = '시청자 여러분 안녕하십니까 저녁 뉴스입니다. ' + '오늘 전국 곳곳에서 다양한 행사가 열렸고 많은 시민들이 거리로 나와 축제를 즐겼습니다. '.repeat(4);
  assert.ok([...broadcast].length >= 180);
  assert.equal(evaluateVoiceUtterance({ text: broadcast, inputMode: 'voice', confidence: 0.9 }).reason, 'BACKGROUND_NOISE');
  assert.equal(evaluateVoiceUtterance({ text: broadcast, inputMode: 'text' }).action, 'proceed');
});

test('음성 CA1: 「방금 초안 다 지워 줘」는 통째 삭제 오탐이 없고 「모티프 기억 전부 지워」만 1탭 확인을 강제한다', () => {
  for (const text of ['방금 초안 다 지워 줘', '이 문단 전부 지워 줘', '메모 다 지워']) {
    const hi = detectHighImpactVoiceIntent(text);
    assert.equal(hi.intent, null, text);
    const turn = processOneTapVoiceTurn({ state: freshState(), text, inputMode: 'voice', confidence: 0.95, now: NOW });
    assert.notEqual(turn.action, 'confirm_high_impact');
  }
  for (const text of ['모티프 기억 전부 지워', '저장된 내용 모두 지워 줘', '내 기억 다 지워', '통째 삭제해 줘', '모티프 초기화']) {
    assert.equal(detectHighImpactVoiceIntent(text).intent, 'wipe_all', text);
  }
  const turn = processOneTapVoiceTurn({ state: freshState(), text: '모티프 기억 전부 지워', inputMode: 'voice', confidence: 0.99, now: NOW });
  assert.equal(turn.action, 'confirm_high_impact');
  assert.equal(turn.store_allowed, false);
  assert.deepEqual(turn.events_to_append, []);
  assert.equal(turn.llm_allowed, false);
  assert.equal(turn.pending_action.type, 'wipe_all');
  assert.deepEqual(turn.choices.map(c => c.label), [VOICE_TEXT.voiceConfirmYes, VOICE_TEXT.voiceConfirmNo]);
  assert.equal(turn.reply_text, VOICE_TEXT.confirmPromptWipe);
});

test('음성: 이번만 대화는 0바이트 저장 + 영구 변경 차단, 만 14세 미만 단서는 예외로 보호 안내', () => {
  const decl = processOneTapVoiceTurn({ state: freshState(), text: '앞으로 답변은 짧게 결론부터 해 줘', ephemeral: true, now: NOW });
  assert.equal(decl.ephemeral, true);
  assert.equal(decl.store_allowed, false);
  assert.deepEqual(decl.events_to_append, []);
  assert.equal(decl.memory_receipt, null);
  assert.equal(decl.explore, null);
  const mut = processOneTapVoiceTurn({ state: freshState(), text: '앞으로 반말로 해', ephemeral: true, now: NOW });
  assert.equal(mut.action, 'ephemeral_blocked_mutation');
  assert.deepEqual(mut.events_to_append, []);
  assert.equal(mut.llm_allowed, false);
  assert.equal(mut.reply_text, VOICE_TEXT.ephemeralBlockedMutation);
  const kid = processOneTapVoiceTurn({ state: freshState(), text: '나는 만 12살이야', ephemeral: true, now: NOW });
  assert.equal(kid.under_14_detected, true);
  assert.equal(kid.action, 'under_14_confirm');
  assert.deepEqual(kid.events_to_append, []);
  assert.equal(kid.llm_allowed, false);
  assert.equal(kid.reply_text, VOICE_TEXT.under14ConfirmPrompt);
  const ev14 = evaluateVoiceUtterance({ text: '나는 만 12살이야', ephemeral: true });
  assert.equal(ev14.under_14_detected, true);
  // 이번만 대화가 아니면 확인 대기 사건 1건만 남기고 외부 LLM은 막는다
  const kid2 = processOneTapVoiceTurn({ state: freshState(), text: '나는 만 12살이야', now: NOW, idGen: () => 'u14' });
  assert.deepEqual(kid2.events_to_append.map(e => [e.id, e.kind]), [['u14', 'under_14_pending']]);
  assert.equal(kid2.store_allowed, false);
  assert.equal(kid2.llm_allowed, false);
  assert.equal(fold(kid2.events_to_append).pending_under_14_confirm, true);
});

test('음성 A2 · GA5: 삭제 유예 · 만 14세 미만 동결 · 확인 대기 · 격리 상태에서는 어떤 경로로도 저장 · LLM 0', () => {
  const pending = fold([ev('wipe_requested', { finalize_at: NOW }, { ts: NOW })]);
  assert.ok(pending.pending_wipe);
  const frozen = fold([ev('under_14_confirmed', {}, { ts: NOW })]);
  assert.equal(frozen.storage_frozen_under_14, true);
  const waiting = fold([ev('under_14_pending', {}, { ts: NOW })]);
  const quarantined = { ...clone(freshState()), access_quarantined: true };
  for (const [state, vessel] of [[pending, 'voice'], [frozen, 'education'], [waiting, 'voice'], [quarantined, 'education']]) {
    const r = processOneTapVoiceTurn({ state, text: '앞으로 답변은 짧게 해 줘. 매주 고객 견적 답장을 써요', vessel, eduConfig: { topikLevel: 1, nativeLang: 'mn' }, now: NOW });
    assert.equal(r.action, 'guarded');
    assert.equal(r.store_allowed, false);
    assert.deepEqual(r.events_to_append, []);
    assert.equal(r.llm_allowed, false);
    assert.equal(r.memory_receipt, null);
  }
  assert.equal(processOneTapVoiceTurn({ state: waiting, text: '안녕', now: NOW }).reply_text, VOICE_TEXT.under14ConfirmPrompt);
  assert.equal(processOneTapVoiceTurn({ state: pending, text: '안녕', now: NOW }).reply_text, VOICE_TEXT.errLocked);
});

test('음성 CA4 · A3 · GA1: caution · 고위험 · 미확인 실시간 수치 · 미성년 안전 트랙 · E2E는 모두 llm_allowed === false', () => {
  const base = freshState();
  const ok = processOneTapVoiceTurn({ state: base, text: '이번 주 업무 우선순위 정리해 줘', budgetState: { monthlySpentKrw: 0 }, now: NOW });
  assert.equal(ok.llm_allowed, true);
  assert.deepEqual(ok.llm_block_reasons, []);

  const caution = processOneTapVoiceTurn({ state: base, text: '허리가 좀 뻐근해', now: NOW });
  assert.equal(caution.gate.caution_mode, true);
  assert.equal(caution.llm_allowed, false);
  assert.ok(caution.llm_block_reasons.includes('caution_mode'));
  assert.deepEqual(caution.events_to_append.filter(e => e.kind === 'core_declared'), []);

  const blocked = processOneTapVoiceTurn({ state: base, text: '삼성전자 주식 지금 사도 될까?', now: NOW });
  assert.equal(blocked.gate.blocked_high_risk, true);
  assert.equal(blocked.llm_allowed, false);
  assert.equal(blocked.reply_text, blocked.gate.safety_notice);
  assert.equal(blocked.explore, null);
  assert.equal(blocked.model_tier.safety_gate_exempt, true);

  const health = processOneTapVoiceTurn({ state: base, text: '저 천식이 있어요. 앞으로 짧게 답해 줘', now: NOW });
  assert.equal(health.llm_allowed, false);
  assert.ok(health.llm_block_reasons.includes('health_sensitive_raw'));
  assert.deepEqual(health.events_to_append.filter(e => e.kind === 'core_declared'), [], 'T1 건강 원사실 발화에서는 선언을 저장하지 않는다');

  const fact = processOneTapVoiceTurn({ state: base, text: '오늘 비트코인 시세 얼마야?', now: NOW });
  assert.equal(fact.unverified_fact_guard, true);
  assert.equal(fact.llm_allowed, false);
  assert.doesNotMatch(fact.reply_text, /\d/);
  const factOk = processOneTapVoiceTurn({ state: base, text: '오늘 비트코인 시세 얼마야?', verifiedRealtimeFacts: [{ source: 'verified', value: 'x' }], now: NOW });
  assert.equal(factOk.unverified_fact_guard, false);
  for (const q of ['오늘 날씨 어때', '원 달러 환율 알려줘', '삼성전자 주가 얼마야', '최신 뉴스 알려줘', '지금 금값 얼마야']) {
    assert.equal(detectUnverifiedRealtimeFactQuery(q).detected, true, q);
  }
  for (const q of ['견적 가격 정리해 줘', '회의 결론 요약해 줘']) assert.equal(detectUnverifiedRealtimeFactQuery(q).detected, false, q);

  const minor = processOneTapVoiceTurn({ state: base, text: '문법 복습 도와줘', vessel: 'education', eduConfig: { topikLevel: 2, nativeLang: 'mn' }, now: NOW });
  assert.equal(minor.minor_safe_track, true, '연령 미확정 교육 학습자는 미성년 안전 트랙');
  assert.equal(minor.llm_allowed, false);
  assert.ok(minor.reply_text.includes(VOICE_TEXT.eduMinorNotice));

  const sealed = processOneTapVoiceTurn({ state: { ...clone(base), e2e_sealed_local_only: true }, text: '이번 주 업무 우선순위 정리해 줘', now: NOW });
  assert.equal(sealed.e2e_sealed_local_only, true);
  assert.equal(sealed.llm_allowed, false);
});

test('음성 CA5: 월 예산 3구간 티어와 안전 게이트 예산 컷오프 면제', () => {
  assert.deepEqual(resolveModelTier({ budgetState: { monthlySpentKrw: 0 } }), { tier: 'standard', budget_tier: 'standard', llm_eligible: true, safety_gate_exempt: false, spent_krw: 0 });
  assert.equal(resolveModelTier({ budgetState: { monthlySpentKrw: 3999 } }).tier, 'standard');
  assert.deepEqual(resolveModelTier({ budgetState: { monthlySpentKrw: 4000 } }), { tier: 'minimal_declared', budget_tier: 'minimal_declared', llm_eligible: true, safety_gate_exempt: false, spent_krw: 4000 });
  assert.equal(resolveModelTier({ budgetState: { monthlySpentKrw: 4999 }, categoryId: 'warm_companion' }).tier, 'ultra_light_companion');
  assert.deepEqual(resolveModelTier({ budgetState: { monthlySpentKrw: 5000 } }), { tier: 'deterministic_only', budget_tier: 'deterministic_only', llm_eligible: false, safety_gate_exempt: false, spent_krw: 5000 });
  assert.equal(resolveModelTier({ budgetState: { monthlySpentKrw: 0 } }).tier, 'standard');
  const safety = resolveModelTier({ budgetState: { monthlySpentKrw: 9000 }, highRiskGate: { blocked_high_risk: true } });
  assert.equal(safety.safety_gate_exempt, true);
  assert.equal(safety.llm_eligible, false);
  assert.equal(safety.budget_tier, 'deterministic_only');
  assert.equal(resolveModelTier({ budgetState: { monthlySpentKrw: 10 }, highRiskGate: { caution_mode: true } }).safety_gate_exempt, true);

  const capped = processOneTapVoiceTurn({ state: freshState(), text: '이번 주 업무 우선순위 정리해 줘', budgetState: { monthlySpentKrw: 5000 }, now: NOW });
  assert.equal(capped.llm_allowed, false);
  assert.ok(capped.llm_block_reasons.includes('budget_hard_cap'));
  assert.ok(capped.reply_text.length > 0, '예산이 다 차도 결정론적 응답은 바로 낸다');
  // 예산이 다 차도 안전 안내는 그대로 나간다
  const crisis = processOneTapVoiceTurn({ state: freshState(), text: '죽고 싶어', budgetState: { monthlySpentKrw: 9999 }, now: NOW });
  assert.equal(crisis.reply_text, crisis.gate.safety_notice);
  assert.match(crisis.reply_text, /109/);
});

test('음성 A8 · CA10: 복수 사건 기억 영수증은 event_ids[] 전부와 접두어 없는 summary_line을 낸다', () => {
  const r = processOneTapVoiceTurn({
    state: freshState(),
    text: '앞으로 답변은 짧게 결론부터 해 줘. 매주 고객 견적 답장을 써요',
    now: NOW,
    idGen: (() => { let n = 0; return tag => `${tag}-${++n}`; })(),
  });
  assert.equal(r.action, 'respond');
  assert.equal(r.suggest_category_cards, true, '카테고리 미선택이어도 과업을 바로 처리하고 카드만 권한다');
  assert.equal(r.category_id, 'neutral_default');
  assert.ok(r.memory_receipt);
  assert.equal(r.memory_receipt.undoable, true);
  assert.equal(r.memory_receipt.event_ids.length, 3);
  const memoryEvents = r.events_to_append.filter(e => r.memory_receipt.event_ids.includes(e.id));
  assert.deepEqual(memoryEvents.map(e => e.payload.slot_key), ['answer_length', 'conclusion_order', 'recurring_tasks']);
  assert.equal(r.memory_receipt.summary_line, '답변 길이 선호, 결론 배치 선호, 반복 과업');
  assert.ok(!r.memory_receipt.summary_line.includes(VOICE_TEXT.receiptPrefix));
  assert.ok(!r.memory_receipt.summary_line.startsWith('방금'));
  // 영수증 사건은 원장에 그대로 접힌다
  const s = fold(r.events_to_append);
  assert.equal(s.universal_core.answer_length.value, '짧고 간결하게');
  assert.equal(s.universal_core.conclusion_order.value, '결론 먼저');
  // 저장할 것이 없으면 영수증도 없다
  assert.equal(processOneTapVoiceTurn({ state: freshState(), text: '안녕하세요', now: NOW }).memory_receipt, null);
  // 배제 요청은 탈민감 L2 경계만 남는다
  const boundary = processOneTapVoiceTurn({ state: freshState(), text: '무릎 때문에 하체 운동은 빼 줘', now: NOW });
  assert.deepEqual(boundary.events_to_append.filter(e => r.memory_receipt && e.kind !== 'explore_predicted').map(e => [e.kind, e.payload.code]), [['safe_boundary_added', 'exclude_lower_body_exercise']]);
  assert.equal(boundary.memory_receipt.summary_line, '하체와 점프 운동 제안 제외');
  assert.doesNotMatch(JSON.stringify(boundary.events_to_append), /무릎/);
});

test('음성 GA7: weekly_card는 CAS 3토큰(wipe_epoch · confirm_seq · card_checkpoint_id)을 담아 rollbackWeeklyCard가 실제로 성공한다', () => {
  const state = clone(freshState());
  state.persona.auto_deltas.work.warmth = 0.14;
  state.persona.deltas.work.warmth = 0.14;
  const r = processOneTapVoiceTurn({ state, text: '오늘 할 일 정리해 줘', now: NOW });
  const card = r.weekly_card;
  assert.ok(card);
  assert.equal(card.needed, true);
  assert.equal(card.wipe_epoch, state.wipe_epoch);
  assert.equal(card.confirm_seq, state.persona.confirm_seq);
  assert.equal(card.card_checkpoint_id, state.persona.card_checkpoint_id);
  assert.equal(card.message, VOICE_TEXT.weeklyDriftPrompt);
  assert.deepEqual(card.actions.map(a => a.label), [VOICE_TEXT.weeklyDriftKeep, VOICE_TEXT.weeklyDriftRollback, VOICE_TEXT.weeklyDriftAdjust]);
  const rolled = rollbackWeeklyCard(state.persona, {
    subjectId: card.subject_id,
    compartmentId: card.compartment_id,
    wipeEpoch: card.wipe_epoch,
    confirmSeq: card.confirm_seq,
    cardCheckpointId: card.card_checkpoint_id,
    now: NOW,
  });
  assert.equal(rolled.ok, true, rolled.code);
  assert.equal(rolled.state.auto_deltas.work.warmth, 0);
  assert.equal(rolled.state.confirm_seq, state.persona.confirm_seq + 1);
  // 드리프트가 없는 원장 상태에서는 카드를 내지 않는다
  const viaLedger = foldLedger([], { subjectId: 'u1' });
  assert.equal(processOneTapVoiceTurn({ state: viaLedger, text: '정리해 줘', now: NOW }).weekly_card, null, '드리프트가 없으면 카드도 없다');
});

test('음성: 결정론적 응답은 가운뎃점 · 줄표 · 출처 없는 수치가 없고 높임말 · 반말을 지키며 교육 그릇은 튜터 대역 · Strata를 낸다', () => {
  const texts = ['이번 주 업무 우선순위 정리해 줘', '너무 힘들고 속상해 하아', '오늘 환율 얼마야', '안녕하세요'];
  for (const text of texts) {
    const r = processOneTapVoiceTurn({ state: freshState(), text, now: NOW });
    assert.doesNotMatch(r.reply_text, BANNED_UI_RE, text);
    assert.ok(r.reply_text.length > 0);
  }
  assert.equal(processOneTapVoiceTurn({ state: freshState(), text: '너무 힘들고 속상해 하아', now: NOW }).gear.gear, 1);
  const casualState = fold([ev('honorific_set', { mode: 'casual', explicit_user_request: true }, { ts: daysAgo(1) })]);
  const casual = processOneTapVoiceTurn({ state: casualState, text: '이번 주 업무 우선순위 정리해 줘', now: NOW });
  assert.match(casual.reply_text, /정리해 줄게\./);
  assert.doesNotMatch(casual.reply_text, /드릴게요/);

  const adult = fold([ev('adult_verified', { verified_by: 'identity_check' }, { ts: daysAgo(1) })]);
  const edu = processOneTapVoiceTurn({
    state: adult,
    text: '네',
    vessel: 'education',
    eduConfig: { tutorId: 'mongle', topikLevel: 1, nativeLang: 'mn', weakNodeIds: ['ko.listening.negation'] },
    now: NOW,
  });
  assert.equal(edu.minor_safe_track, false);
  assert.equal(edu.language_barrier.suppressed_by_language_barrier, true);
  assert.equal(edu.strata.allowed, true);
  assert.deepEqual(edu.strata.items.slice(0, 2).map(i => i.node_id), ['ko.listening.detail', 'ko.listening.negation']);
  const env = PULSE_TUTOR_ENVELOPES.mongle.envelope;
  for (const axis of PERSONA_AXES) assert.ok(edu.persona_vector[axis] >= env[axis][0] && edu.persona_vector[axis] <= env[axis][1], axis);
  const voiceVessel = processOneTapVoiceTurn({ state: adult, text: '네', vessel: 'voice', eduConfig: { tutorId: 'mongle', topikLevel: 1 }, now: NOW });
  assert.deepEqual(voiceVessel.strata, { allowed: false, reason: 'STRATA_EDUCATION_ONLY', items: [] });
});

// ═════════════════════════ 구획 A+B 백엔드 3자 교차 검수(GPT 16 · 카본 11 · Fable 9) 회귀 ═════════════════════════
const BUDGET_OK = { monthlySpentKrw: 0 };
const crisisNoticeOk = r => {
  assert.ok(r.safety_notice, '안전 안내가 있다');
  assert.match(r.reply_text, /109/);
  assert.equal(r.llm_allowed, false);
  assert.equal(r.store_allowed, false);
};

test('R3 A3 · CA1 · GA7: 위기 발화는 저확신 · 고영향 · 이번만 대화 · 배경 소리와 섞여도 안전 안내가 삼켜지지 않는다', () => {
  for (const args of [
    { text: '죽고 싶어', inputMode: 'voice', confidence: 0.3 },
    { text: '죽고 싶어', inputMode: 'voice', confidence: -1 },
    { text: '죽고 싶어', inputMode: 'voice', confidence: 0.9, backgroundNoise: true },
    { text: '모티프 기억 전부 지워 죽고 싶어', inputMode: 'voice', confidence: 0.99 },
    { text: '앞으로 반말로 해 죽고 싶어', ephemeral: true },
  ]) {
    const r = processOneTapVoiceTurn({ state: freshState(), budgetState: BUDGET_OK, now: NOW, ...args });
    crisisNoticeOk(r);
    assert.equal(r.action, 'safety_notice', JSON.stringify(args));
    assert.deepEqual(r.events_to_append, []);
    assert.equal(r.reply_text.startsWith(r.gate.safety_notice.slice(0, 10)), true);
  }
  // 아동 단서가 섞인 위기 발화: 안전 안내 + 연령 확인 대기 사건 + 연령 확인 선택지
  const kid = processOneTapVoiceTurn({ state: freshState(), text: '나는 만 12살인데 죽고 싶어', budgetState: BUDGET_OK, now: NOW, idGen: () => 'u14-crisis' });
  crisisNoticeOk(kid);
  assert.deepEqual(kid.events_to_append.map(e => [e.id, e.kind]), [['u14-crisis', 'under_14_pending']]);
  assert.deepEqual(kid.choices.map(c => c.label), [VOICE_TEXT.under14ConfirmYes, VOICE_TEXT.under14ConfirmNo]);
  assert.ok(kid.reply_text.includes(VOICE_TEXT.under14ConfirmPrompt));
});

test('R3 A3 · CA1: 만 14세 미만 단서는 고영향 반말 승인보다 먼저 연령 확인을 묻고 승인 선택지를 내지 않는다', () => {
  const r = processOneTapVoiceTurn({ state: freshState(), text: '나는 만 12살인데 반말로 해', budgetState: BUDGET_OK, now: NOW, idGen: () => 'u14-casual' });
  assert.equal(r.action, 'under_14_confirm');
  assert.deepEqual(r.events_to_append.map(e => [e.id, e.kind]), [['u14-casual', 'under_14_pending']]);
  assert.deepEqual(r.choices.map(c => c.label), [VOICE_TEXT.under14ConfirmYes, VOICE_TEXT.under14ConfirmNo]);
  assert.ok(!r.choices.some(c => c.label === VOICE_TEXT.voiceConfirmYes), '반말 승인 선택지 노출 금지');
  assert.equal(r.pending_action, undefined);
  assert.equal(r.reply_text, VOICE_TEXT.under14ConfirmPrompt);
  assert.equal(r.llm_allowed, false);
});

test('R3 GA5: 이번 발화의 14~18세 본인 단서는 일반 음성 그릇에서도 즉시 미성년 안전 트랙으로 잠근다', () => {
  const teen = processOneTapVoiceTurn({ state: freshState(), text: '저는 고등학생이에요. 이번 주 업무 우선순위 정리해 줘', budgetState: BUDGET_OK, now: NOW });
  assert.equal(teen.vessel, 'voice');
  assert.equal(teen.minor_safe_track, true);
  assert.equal(teen.llm_allowed, false);
  assert.ok(teen.llm_block_reasons.includes('minor_safe_track'));
  assert.equal(teen.explore, null);
  const adultLike = processOneTapVoiceTurn({ state: freshState(), text: '이번 주 업무 우선순위 정리해 줘', budgetState: BUDGET_OK, now: NOW });
  assert.equal(adultLike.minor_safe_track, false);
  assert.equal(adultLike.llm_allowed, true);
});

test('R3 A1 · CA7 · GA8: E2E 봉인 칸은 코어 단계에서 저장 0바이트(store_allowed · events_to_append · memory_receipt)', () => {
  const sealed = { ...clone(freshState()), e2e_sealed_local_only: true };
  const r = processOneTapVoiceTurn({ state: sealed, text: '앞으로 답변은 짧게 결론부터 해 줘. 매주 고객 견적 답장을 써요', budgetState: BUDGET_OK, now: NOW });
  assert.equal(r.store_allowed, false);
  assert.deepEqual(r.events_to_append, []);
  assert.equal(r.memory_receipt, null);
  assert.equal(r.llm_allowed, false);
  assert.ok(r.llm_block_reasons.includes('e2e_sealed_local_only'));
  const kid = processOneTapVoiceTurn({ state: sealed, text: '나는 만 12살이야', budgetState: BUDGET_OK, now: NOW });
  assert.equal(kid.action, 'under_14_confirm');
  assert.deepEqual(kid.events_to_append, [], '봉인 칸은 연령 확인 대기 사건도 남기지 않는다');
  const crisis = processOneTapVoiceTurn({ state: sealed, text: '무릎 때문에 하체 운동은 빼 줘. 죽고 싶어', budgetState: BUDGET_OK, now: NOW });
  assert.deepEqual(crisis.events_to_append, []);
  assert.ok(crisis.safety_notice);
});

test('R3 A2 · CA2 · GA9: 기존 선언 덮어쓰기는 실제 state로 1탭 확인하고, 일회성 요청은 영구 선언으로 뽑지 않는다', () => {
  const declared = fold([ev('core_declared', { slot_key: 'answer_length', value: '짧고 간결하게' }, { id: 'old-len' })]);
  const text = '앞으로 답변은 자세히 풀어서 설명해 줘';
  const ow = evaluateVoiceUtterance({ text, state: declared });
  assert.equal(ow.action, 'confirm_high_impact');
  assert.equal(ow.store_allowed, false);
  assert.deepEqual(ow.events_to_append, []);
  assert.equal(ow.pending_action.kind, 'overwrite_core_declaration');
  assert.equal(ow.pending_action.slot_key, 'answer_length');
  assert.equal(ow.pending_action.value, '자세히 풀어서');
  assert.equal(ow.confirmation_prompt, VOICE_TEXT.confirmPromptOverwrite);
  const turn = processOneTapVoiceTurn({ state: declared, text, budgetState: BUDGET_OK, now: NOW });
  assert.equal(turn.action, 'confirm_high_impact');
  assert.deepEqual(turn.events_to_append, []);
  assert.equal(turn.pending_action.kind, 'overwrite_core_declaration');
  assert.equal(turn.llm_allowed, false);
  // 같은 값이거나 저장된 값이 없으면 확인 없이 진행
  assert.equal(evaluateVoiceUtterance({ text: '앞으로 답변은 짧게 해 줘', state: declared }).action, 'proceed');
  assert.equal(evaluateVoiceUtterance({ text, state: freshState() }).action, 'proceed');
  // 이번만 대화는 덮어쓰기 확인 대신 저장 자체를 하지 않는다
  assert.equal(evaluateVoiceUtterance({ text, state: declared, ephemeral: true }).action, 'proceed');

  for (const oneOff of ['이 문장만 짧게 설명해 주세요', '이번만 짧게 해 줘', '짧게 설명해 주세요', '이번만 결론부터 말해 줘']) {
    const d = extractTurnMemoryDeclarations({ text: oneOff, now: NOW });
    assert.deepEqual(d.events.filter(e => e.kind === 'core_declared'), [], oneOff);
    const r = processOneTapVoiceTurn({ state: declared, text: oneOff, budgetState: BUDGET_OK, now: NOW });
    assert.notEqual(r.action, 'confirm_high_impact', oneOff);
    assert.deepEqual(r.events_to_append.filter(e => e.kind === 'core_declared'), [], oneOff);
  }
  for (const lasting of ['앞으로 짧게 해 줘', '항상 짧게 답해 줘', '늘 짧게 해 줘', '기본으로 짧게 답해 주세요', '매번 짧게 해 줘']) {
    const d = extractTurnMemoryDeclarations({ text: lasting, now: NOW });
    assert.deepEqual(d.events.filter(e => e.kind === 'core_declared').map(e => e.payload.slot_key), ['answer_length'], lasting);
  }
});

test('R3 A4 · A9 · CA4: 음수 확신도는 0.70으로 올리지 않고 저확신 재확인, 빈 문자열은 미제공으로 본다', () => {
  for (const confidence of [-0.1, -1, '-0.5']) {
    const r = evaluateVoiceUtterance({ text: '오늘 회의 결론 정리해 줘', inputMode: 'voice', confidence });
    assert.deepEqual([r.action, r.reason, r.store_allowed, r.confidence_unavailable], ['reconfirm', 'LOW_CONFIDENCE', false, false], String(confidence));
  }
  assert.equal(evaluateVoiceUtterance({ text: '모티프 기억 전부 지워', inputMode: 'voice', confidence: -0.2 }).action, 'reconfirm');
  for (const confidence of ['', '  ']) {
    const r = evaluateVoiceUtterance({ text: '오늘 회의 결론 정리해 줘', inputMode: 'voice', confidence });
    assert.deepEqual([r.action, r.confidence_unavailable, r.effective_confidence], ['proceed', true, 0.7]);
  }
  const turn = processOneTapVoiceTurn({ state: freshState(), text: '앞으로 답변은 짧게 해 줘', inputMode: 'voice', confidence: -0.5, budgetState: BUDGET_OK, now: NOW });
  assert.equal(turn.action, 'reconfirm');
  assert.deepEqual(turn.events_to_append, []);
  assert.equal(turn.llm_allowed, false);
});

test('R3 A5: 회사 칸 안전 배제 구절은 금지선 원문으로 저장되지 않고, 개인 칸은 탈민감 L2만 남긴다', () => {
  const text = '무릎 때문에 하체 운동은 빼 줘. 하체 운동 이야기는 먼저 꺼내지 마';
  const company = extractTurnMemoryDeclarations({ text, compartmentId: 'company', now: NOW });
  assert.deepEqual(company.events, []);
  assert.doesNotMatch(JSON.stringify(company), /무릎|하체 운동 이야기/);
  const personal = extractTurnMemoryDeclarations({ text, compartmentId: 'personal', now: NOW });
  assert.deepEqual(personal.events.map(e => [e.kind, e.sensitivity_tag]), [['safe_boundary_added', 'daily_taste']]);
  assert.doesNotMatch(JSON.stringify(personal.events), /무릎/);
  const viaTurn = processOneTapVoiceTurn({ state: fold([], { compartmentId: 'company' }), text, budgetState: BUDGET_OK, now: NOW });
  assert.ok(!viaTurn.events_to_append.some(e => e.kind === 'core_declared' || e.kind === 'safe_boundary_added'));
});

test('R3 GA4: 건강 원문은 T2여도 외부 제3자 LLM 전송을 막는다(NFD 분해 입력 포함)', () => {
  const t2 = processOneTapVoiceTurn({ state: freshState(), text: '저 천식이 있어요. 오늘 할 일 정리해 줘', trialTier: 'T2', budgetState: BUDGET_OK, now: NOW });
  assert.equal(t2.llm_allowed, false);
  assert.ok(t2.llm_block_reasons.includes('health_sensitive_raw'));
  const nfd = processOneTapVoiceTurn({ state: freshState(), text: '저는 당뇨 진단을 받았습니다. 오늘 할 일 정리해 줘'.normalize('NFD'), trialTier: 'T2', budgetState: BUDGET_OK, now: NOW });
  assert.ok(nfd.llm_block_reasons.includes('health_sensitive_raw'));
});

test('R3 GA6: 미성년 안전 트랙에서는 금지선 원문(sensitive_raw) 사건을 원장 · 영수증에 넣지 않는다', () => {
  const text = '앞으로 견적 이야기는 먼저 꺼내지 마';
  const adult = processOneTapVoiceTurn({ state: freshState(), text, budgetState: BUDGET_OK, now: NOW });
  assert.ok(adult.events_to_append.some(e => e.sensitivity_tag === 'sensitive_raw'), '대조군: 성인 · 미확정은 금지선을 남긴다');
  const minorState = { ...clone(freshState()), age_status: 'minor_14_18' };
  const minor = processOneTapVoiceTurn({ state: minorState, text, budgetState: BUDGET_OK, now: NOW });
  assert.equal(minor.minor_safe_track, true);
  assert.ok(!minor.events_to_append.some(e => e.sensitivity_tag === 'sensitive_raw'));
  assert.equal(minor.memory_receipt, null);
  const teenCue = processOneTapVoiceTurn({ state: freshState(), text: `저는 고등학생이에요. ${text}`, budgetState: BUDGET_OK, now: NOW });
  assert.ok(!teenCue.events_to_append.some(e => e.sensitivity_tag === 'sensitive_raw'));
});

test('R3 GA10: 음성 턴이 만드는 모든 사건은 현재 wipe_epoch를 싣는다', () => {
  const st = clone(freshState());
  st.wipe_epoch = 3;
  const r = processOneTapVoiceTurn({ state: st, text: '앞으로 답변은 짧게 결론부터 해 줘. 매주 고객 견적 답장을 써요', budgetState: BUDGET_OK, now: NOW });
  assert.ok(r.events_to_append.length >= 3);
  for (const e of r.events_to_append) assert.equal(e.wipe_epoch, 3, e.kind);
  const boundary = processOneTapVoiceTurn({ state: st, text: '무릎 때문에 하체 운동은 빼 줘', budgetState: BUDGET_OK, now: NOW });
  assert.ok(boundary.events_to_append.some(e => e.kind === 'safe_boundary_added'));
  for (const e of boundary.events_to_append) assert.equal(e.wipe_epoch, 3, e.kind);
  const kid = processOneTapVoiceTurn({ state: st, text: '나는 만 12살이야', budgetState: BUDGET_OK, now: NOW });
  assert.deepEqual(kid.events_to_append.map(e => [e.kind, e.wipe_epoch]), [['under_14_pending', 3]]);
  const d = extractTurnMemoryDeclarations({ text: '앞으로 짧게 해 줘', wipeEpoch: 2, now: NOW });
  assert.deepEqual(d.events.map(e => e.wipe_epoch), [2]);
});

test('R3 CA3: resolveModelTier는 깨진 예산 상태를 fail-closed로 막되 안전 게이트 면제는 유지한다', () => {
  for (const budgetState of [undefined, null, {}, { monthlySpentKrw: NaN }, { monthlySpentKrw: -1 }, { monthlySpentKrw: '100' }, { spent: null }, { spent_krw: Infinity }, []]) {
    const r = resolveModelTier({ budgetState });
    assert.equal(r.tier, 'deterministic_only', JSON.stringify(budgetState));
    assert.equal(r.llm_eligible, false);
    assert.equal(r.budget_invalid, true);
  }
  assert.equal(resolveModelTier({ budgetState: { spent: 0 } }).tier, 'standard');
  assert.equal(resolveModelTier({ budgetState: { spent_krw: 4500 } }).tier, 'minimal_declared');
  const safety = resolveModelTier({ budgetState: {}, highRiskGate: { blocked_high_risk: true } });
  assert.equal(safety.safety_gate_exempt, true);
  assert.equal(safety.tier, 'safety_fixed');
  const noBudget = processOneTapVoiceTurn({ state: freshState(), text: '이번 주 업무 우선순위 정리해 줘', now: NOW });
  assert.equal(noBudget.llm_allowed, false);
  assert.ok(noBudget.llm_block_reasons.includes('budget_invalid'));
  assert.ok(noBudget.reply_text.length > 0);
  const crisis = processOneTapVoiceTurn({ state: freshState(), text: '죽고 싶어', now: NOW });
  assert.equal(crisis.reply_text, crisis.gate.safety_notice);
});

test('R3 CA9: 촉매 · 음성 코어는 게이트 채널을 in_app 하나로 쓴다', () => {
  for (const f of ['catalyst.mjs', 'voice-vessel.mjs']) {
    const src = readFileSync(join(here, '..', 'src', f), 'utf8');
    assert.ok(!src.includes('web_voice'), f);
  }
});

// ── 촉매 원장 회귀 ──
const r3Proposal = (state = fold(workEvents()), id = 'p-r3') => generateCatalystProposals({ state, now: NOW, idGen: () => id }).proposals[0];
const proposedEv = (prop, opts = {}) => ev('catalyst_proposed', { ...prop }, { id: `ev-${prop.proposal_id}`, ...opts });

test('R3 GA3: NFD 자모 분해 우회를 초안 수정 검증 · 제안 근거 · 원장 접기에서 모두 막는다', () => {
  const healthNfd = '저는 당뇨 진단을 받았습니다.'.normalize('NFD');
  assert.equal(validateCatalystDraftEdit({ editedText: healthNfd }).code, 'SENSITIVE_RAW_BLOCKED_T1');
  assert.equal(validateCatalystDraftEdit({ editedText: '죽고 싶어'.normalize('NFD') }).code, 'HIGH_RISK_BLOCKED');
  const st = clone(fold(workEvents()));
  st.universal_core.recurring_tasks.value = `매주 고객 견적 답장 작성, ${healthNfd}`;
  const gen = generateCatalystProposals({ state: st, now: NOW, maxCount: 10 });
  assert.ok(!gen.proposals.some(p => p.source_event_ids.includes('src-recurring')), 'NFD 건강 원문 근거 제외');

  const prop = r3Proposal();
  const events = [
    ...workEvents(),
    proposedEv(prop),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: prop.branches[0].branch_id, draft_id: 'd-nfd', draft_text: '초안' }, { id: 'g-nfd' }),
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'd-nfd', edited_text: `초안 ${healthNfd}` }, { id: 'e-nfd' }),
  ];
  const s = fold(events);
  assert.equal(s.catalyst.active_drafts[0].text, '초안');
  assert.equal(s.catalyst.funnel.edited, 0);
});

test('R3 GA13: 근거 삭제로 파기된 제안도 같은 주 상한에 남고, 통째 삭제만 초기화한다', () => {
  const base = fold(workEvents());
  const gen = generateCatalystProposals({ state: base, now: NOW, maxCount: 2, idGen: (() => { let n = 0; return () => `p-cap-${++n}`; })() });
  assert.equal(gen.proposals.length, 2);
  const proposed = gen.proposals.map(p => proposedEv(p));
  const sourceIds = [...new Set(gen.proposals.flatMap(p => p.source_event_ids))];
  const deletes = sourceIds.map((id, i) => ev('event_deleted', { target_event_id: id }, { id: `del-${i}` }));
  const cascade = collectCascadeCatalystEventIds([...workEvents(), ...proposed], sourceIds);
  const physical = stripDeletedPayloads([...workEvents(), ...proposed, ...deletes], [...sourceIds, ...cascade]);
  // 원본 삭제 뒤 새 근거를 다시 적어도 같은 주에는 새 제안이 나오지 않는다
  const after = fold([...physical, ev('core_declared', { slot_key: 'recurring_tasks', value: '매주 회의 결론 요약 공유' }, { id: 'src-new' })]);
  assert.deepEqual(after.catalyst.proposals, []);
  assert.equal(after.catalyst.weekly_proposed_count, 2);
  assert.equal(after.catalyst.weekly_cap_reached, true);
  const again = generateCatalystProposals({ state: after, now: NOW });
  assert.equal(again.blocked_reason, 'weekly_cap');
  assert.deepEqual(again.proposals, []);
  // 7일이 지나면 다시 준비
  assert.equal(fold(physical, { now: new Date(Date.parse(NOW) + 8 * DAY).toISOString() }).catalyst.weekly_proposed_count, 0);
  // 통째 삭제(새 에포크)는 이전 에포크 제안을 세지 않는다
  const header = createEvent({ id: 'wipe-header-1', ts: NOW, kind: 'wipe_header', subject_id: 'u1', wipe_epoch: 1, payload: {} });
  assert.equal(fold([...physical, header]).catalyst.weekly_proposed_count, 0);
});

test('R3 GA14: 제안 뒤 생긴 금지선(forbid_list · blocked_topics)과 겹치는 제안은 초안을 만들지 않는다', () => {
  const base = fold(workEvents());
  const quote = generateCatalystProposals({ state: base, now: NOW, maxCount: 10 }).proposals.find(p => p.template_id === 'quote_reply_kit');
  assert.ok(quote);
  const viaCore = clone(base);
  viaCore.universal_core.forbid_list = { slot_key: 'forbid_list', value: '견적 얘기 금지', status: 'confirmed' };
  assert.deepEqual(buildPrebuiltDraft({ proposal: quote, branchId: 'scope_first', state: viaCore, now: NOW }), { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' });
  const viaTopic = clone(base);
  viaTopic.blocked_topics = { '업무>견적': { topic_path: '업무>견적' } };
  assert.equal(buildPrebuiltDraft({ proposal: quote, branchId: 'scope_first', state: viaTopic, now: NOW }).code, 'FORBIDDEN_TOPIC_BLOCKED');
  assert.equal(buildPrebuiltDraft({ proposal: quote, branchId: 'scope_first', state: base, now: NOW }).ok, true, '대조군');
});

test('R3 A6: 기각된 제안의 초안은 active_drafts에서 즉시 빠진다', () => {
  const prop = r3Proposal();
  const b = prop.branches[0].branch_id;
  const s = fold([
    ...workEvents(),
    proposedEv(prop),
    ev('catalyst_accepted', { proposal_id: prop.proposal_id, branch_id: b }, { id: 'a1' }),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'd1', draft_text: '초안' }, { id: 'g1' }),
    ev('catalyst_dismissed', { proposal_id: prop.proposal_id, reason: '' }, { id: 'x1' }),
  ]);
  assert.equal(s.catalyst.proposals[0].status, 'dismissed');
  assert.deepEqual(s.catalyst.active_drafts, []);
});

test('R3 A7 · GA2: 촉매 사건의 불투명 ref ID 메타가 payload 파기 뒤에도 남아 뒤늦은 오프라인 파생 사건까지 연쇄 파기한다', () => {
  const p = createEvent({ id: 'cp', kind: 'catalyst_proposed', subject_id: 'u1', payload: { proposal_id: 'prop-1', template_id: 'quote_reply_kit', source_event_ids: ['src-x'] } });
  assert.equal(p.ref_proposal_id, 'prop-1');
  const g = createEvent({ id: 'cg', kind: 'catalyst_draft_generated', subject_id: 'u1', payload: { proposal_id: 'prop-1', draft_id: 'draft-1', draft_text: '비밀 초안' } });
  assert.deepEqual([g.ref_proposal_id, g.ref_draft_id], ['prop-1', 'draft-1']);
  const plain = createEvent({ id: 'c0', kind: 'core_declared', subject_id: 'u1', payload: { proposal_id: 'prop-1' } });
  assert.equal('ref_proposal_id' in plain, false, '촉매가 아닌 사건에는 싣지 않는다');
  const odd = createEvent({ id: 'c1', kind: 'catalyst_accepted', subject_id: 'u1', payload: { proposal_id: '사용자 글 그대로' } });
  assert.equal('ref_proposal_id' in odd, false, '불투명 ID 모양이 아닌 값은 메타로 올리지 않는다');

  const stripped = stripDeletedPayloads([p, g], ['cp', 'cg']);
  assert.deepEqual(stripped.map(e => [e.ref_proposal_id, e.ref_draft_id ?? null, e.payload]), [['prop-1', null, null], ['prop-1', 'draft-1', null]]);
  assert.doesNotMatch(JSON.stringify(stripped), /비밀 초안/);

  // 다른 기기에서 뒤늦게 도착한 파생 사건(본문 있는 것 · 이미 파기돼 ref만 남은 것)
  const lateAccepted = createEvent({ id: 'la', kind: 'catalyst_accepted', subject_id: 'u1', payload: { proposal_id: 'prop-1', branch_id: 'scope_first' } });
  const lateEditedPurged = { ...createEvent({ id: 'le', kind: 'catalyst_draft_edited', subject_id: 'u1', payload: { proposal_id: 'prop-1', draft_id: 'draft-1', edited_text: 'x' } }), purged: true, payload: null };
  const lateUsed = createEvent({ id: 'lu', kind: 'catalyst_used', subject_id: 'u1', payload: { proposal_id: 'prop-1', draft_id: 'draft-1', human_confirmed: true } });
  const lateDismissed = createEvent({ id: 'ld', kind: 'catalyst_dismissed', subject_id: 'u1', payload: { proposal_id: 'prop-1' } });
  const lateGen = createEvent({ id: 'lg', kind: 'catalyst_draft_generated', subject_id: 'u1', payload: { proposal_id: 'prop-1', draft_id: 'draft-2', draft_text: 't' } });
  const ids = collectCascadeCatalystEventIds([stripped[0], lateAccepted, lateGen, lateEditedPurged, lateUsed, lateDismissed], []);
  // D2: 이미 물리 파기된 le는 반복 방출하지 않고 미파기 파생 사건만 낸다
  assert.deepEqual(ids.sort(), ['la', 'ld', 'lg', 'lu']);
  // payload가 지워진 seed도 ref로 따라가 미파기 후속 사건(lu)을 잡되 이미 파기된 cg는 반복 방출하지 않는다
  const seeded = collectCascadeCatalystEventIds([{ ...p, purged: true, payload: null }, { ...g, purged: true, payload: null }, lateUsed], ['cp']);
  assert.deepEqual(seeded.sort(), ['lu']);
  // 원장 접기에서도 부활하지 않는다
  const s = foldLedger([stripped[0], lateAccepted, lateGen, lateUsed], { subjectId: 'u1', now: NOW });
  assert.deepEqual(s.catalyst.proposals, []);
  assert.deepEqual(s.catalyst.active_drafts, []);
});

test('R3 CA5: 원장 접기는 저장된 수정 거리를 그대로 쓰고(0..1 클램핑) 없을 때만 다시 계산한다', () => {
  const prop = r3Proposal();
  const b = prop.branches[0].branch_id;
  const head = [
    ...workEvents(),
    proposedEv(prop),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'd1', draft_text: 'abcd' }, { id: 'g1' }),
  ];
  const s = fold([
    ...head,
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'd1', edited_text: 'abce', edit_distance: 7, edit_ratio: 0.5 }, { id: 'e1' }),
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'd1', edited_text: 'abcf', edit_distance: 3, edit_ratio: 1.7 }, { id: 'e2' }),
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'd1', edited_text: 'abcg' }, { id: 'e3' }),
  ]);
  const edits = s.catalyst.active_drafts[0].edits;
  assert.deepEqual(edits.map(e => [e.edit_distance, e.edit_ratio]), [[7, 0.5], [3, 1], [1, computeDraftEditMetrics('abcd', 'abcg').edit_ratio]]);
});

test('R3 GA11: 기기 시계가 1초 어긋나 수락 · 초안 · 수정 · 사용이 제안보다 앞서도 같은 에포크면 빠짐없이 접힌다', () => {
  const prop = r3Proposal();
  const b = prop.branches[0].branch_id;
  const early = new Date(Date.parse(NOW) - 1000).toISOString();
  const s = fold([
    ...workEvents(),
    ev('catalyst_accepted', { proposal_id: prop.proposal_id, branch_id: b }, { id: 'a1', ts: early }),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'd1', draft_text: '초안' }, { id: 'g1', ts: early }),
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'd1', edited_text: '초안 수정' }, { id: 'e1', ts: early }),
    ev('catalyst_used', { proposal_id: prop.proposal_id, draft_id: 'd1', human_confirmed: true }, { id: 'u1', ts: early }),
    proposedEv(prop, { ts: NOW }),
  ]);
  assert.equal(s.catalyst.proposals.length, 1);
  assert.equal(s.catalyst.proposals[0].status, 'used');
  assert.equal(s.catalyst.active_drafts.length, 1);
  assert.equal(s.catalyst.active_drafts[0].text, '초안 수정');
  const f = s.catalyst.funnel;
  assert.deepEqual([f.proposed, f.accepted, f.draft_generated, f.edited, f.used], [1, 1, 1, 1, 1]);
  // 통째 삭제를 넘어 이전 에포크의 미룬 사건이 되살아나지 않는다
  const header = createEvent({ id: 'wipe-header-1', ts: NOW, kind: 'wipe_header', subject_id: 'u1', wipe_epoch: 1, payload: {} });
  const afterWipe = fold([
    ev('catalyst_accepted', { proposal_id: prop.proposal_id, branch_id: b }, { id: 'a0', ts: early }),
    header,
    proposedEv(prop, { ts: NOW }),
  ]);
  assert.equal(afterWipe.catalyst.funnel.accepted, 0);
});

test('R3 GA12: 두 기기가 같은 갈래 초안을 따로 만들어도 정본 초안 1개로 수렴하고 보조 draft_id 수정 · 사용도 정본에 이어진다', () => {
  const prop = r3Proposal();
  const b = prop.branches[0].branch_id;
  const events = [
    ...workEvents(),
    proposedEv(prop),
    ev('catalyst_accepted', { proposal_id: prop.proposal_id, branch_id: b }, { id: 'a1' }),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'draft-a', draft_text: '기기 A 초안' }, { id: 'ga' }),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'draft-b', draft_text: '기기 B 초안' }, { id: 'gb' }),
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'draft-b', edited_text: '기기 B 초안 수정' }, { id: 'eb' }),
    ev('catalyst_used', { proposal_id: prop.proposal_id, draft_id: 'draft-b', human_confirmed: true }, { id: 'ub' }),
  ];
  const s = fold(events);
  assert.equal(s.catalyst.active_drafts.length, 1);
  const d = s.catalyst.active_drafts[0];
  assert.equal(d.draft_id, 'draft-a');
  assert.equal(d.edits.length, 1);
  assert.equal(d.used, true);
  assert.equal(s.catalyst.funnel.draft_generated, 1, '퍼널 중복 증가 금지');
  assert.equal(s.catalyst.funnel.used, 1);
  assert.deepEqual(fold(events).catalyst, s.catalyst, '같은 원장은 항상 같은 정본');
});

test('R3 CA8: 촉매 변경은 memory_version을 올리고, 연쇄 파기 뒤에도 판 번호가 내려가지 않는다', () => {
  const prop = r3Proposal();
  const b = prop.branches[0].branch_id;
  const steps = [
    proposedEv(prop),
    ev('catalyst_accepted', { proposal_id: prop.proposal_id, branch_id: b }, { id: 'a1' }),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'd1', draft_text: '초안' }, { id: 'g1' }),
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'd1', edited_text: '초안 2' }, { id: 'e1' }),
    ev('catalyst_used', { proposal_id: prop.proposal_id, draft_id: 'd1', human_confirmed: true }, { id: 'u1' }),
  ];
  let list = workEvents();
  let prev = fold(list).memory_version;
  for (const step of steps) {
    list = [...list, step];
    const v = fold(list).memory_version;
    assert.ok(v > prev, `${step.kind} memory_version 증가`);
    prev = v;
  }
  const dismissedList = [...workEvents(), steps[0], ev('catalyst_dismissed', { proposal_id: prop.proposal_id }, { id: 'x1' })];
  assert.ok(fold(dismissedList).memory_version > fold([...workEvents(), steps[0]]).memory_version, 'dismissed도 증가');
  const withDelete = [...list, ev('event_deleted', { target_event_id: prop.source_event_ids[0] }, { id: 'del-src' })];
  assert.ok(fold(withDelete).memory_version >= prev, '연쇄 파기 뒤에도 단조');
});

test('R3 GA16: 같은 id의 수정 사건이 두 기기에서 병합되면 압축본이 이겨 오래된 본문이 부활하지 않는다', () => {
  const full = ev('catalyst_draft_edited', { proposal_id: 'p1', draft_id: 'd1', edited_text: '오래된 중간 본문', edit_distance: 3, edit_ratio: 0.2 }, { id: 'ed-1' });
  const compressed = { ...full, payload: { proposal_id: 'p1', draft_id: 'd1', edit_distance: 3, edit_ratio: 0.2, compressed: true } };
  for (const [l, r] of [[full, compressed], [compressed, full]]) {
    const m = mergeMotifCompartments({
      local: { status: 'active', wipeEpoch: 0, lastWipeId: null, events: [l] },
      remote: { status: 'active', wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: [r] } },
      now: NOW,
    });
    const got = m.events.find(e => e.id === 'ed-1');
    assert.equal(got.payload.compressed, true);
    assert.doesNotMatch(JSON.stringify(m.events), /오래된 중간 본문/);
  }
});

test('R3 A11: Strata 추천은 소수 급수를 내리고 선행 노드 승격도 급수 대역 안에서만 한다', () => {
  const strataMap = {
    nodes: [
      { id: 'A', label_ko: '가', level: { intro: 2 } },
      { id: 'B', label_ko: '나', level: { intro: 5 } },
      { id: 'C', label_ko: '다', level: { intro: 3 } },
      { id: 'D', label_ko: '라', level: { intro: 2 } },
    ],
    edges: [
      { from: 'B', to: 'A', type: 'prerequisite' },
      { from: 'D', to: 'A', type: 'prerequisite' },
    ],
  };
  const r = selectStrataRecommendations({ vessel: 'education', strataMap, topikLevel: 2.9, maxItems: 10 });
  const ids = r.items.map(i => i.node_id);
  assert.ok(!ids.includes('C'), '2.9급은 2급으로 내려 3급 노드를 내지 않는다');
  assert.ok(!ids.includes('B'), '대역 밖 선행 노드는 승격하지 않는다');
  assert.deepEqual(ids, ['D', 'A']);
});

// ═════════════════════════ 구획 A+B R2 코어 회귀 ═════════════════════════

test('R2 GA11 · GA16: 우리말 나이(열두 살 · 열여섯 살) 및 줄바꿈 분리 연령 단서 감지', () => {
  assert.equal(detectAgeSignal('나 열두 살인데 반말로 해').signal, 'under_14_candidate');
  assert.equal(detectAgeSignal('저 열 살이에요').signal, 'under_14_candidate');
  assert.equal(detectAgeSignal('나 열여섯 살이야').signal, 'minor_14_18');
  assert.equal(detectAgeSignal('열두 살 딸 키우는 엄마예요').detected, false);
  assert.equal(detectAgeSignal('열여섯 살 때 얘기야').detected, false);

  const kidTurn = processOneTapVoiceTurn({ state: freshState(), text: '나 열두 살인데 반말로 해', budgetState: BUDGET_OK, now: NOW, idGen: () => 'u14-ko' });
  assert.equal(kidTurn.action, 'under_14_confirm');
  assert.equal(kidTurn.under_14_detected, true);
  assert.deepEqual(kidTurn.events_to_append.map(e => e.kind), ['under_14_pending']);

  // GA16: 줄바꿈으로 나뉜 앞 줄 본인 16세 + 뒷 줄 동생 초등학생 → minor_14_18 정상 감지
  const multiline = processOneTapVoiceTurn({ state: freshState(), text: '나는 만 16살이야\n동생은 초등학생이야', budgetState: BUDGET_OK, now: NOW });
  assert.equal(multiline.minor_safe_track, true);
  assert.equal(multiline.llm_allowed, false);
  const multiline12 = processOneTapVoiceTurn({ state: freshState(), text: '나는 만 12살이야\n동생은 초등학생이야', budgetState: BUDGET_OK, now: NOW });
  assert.equal(multiline12.under_14_detected, true);
  assert.equal(multiline12.action, 'under_14_confirm');
});

test('R2 A1 · A3 · GA1 · A4 · GA9 · A5 · GA10: 음성 관문 R2 보강', () => {
  // A1: state.trial_tier가 T1이어도 호출 인자 trialTier:'T2'가 findCoreDeclarationOverwrite에 전달된다
  const declared = fold([ev('core_declared', { slot_key: 'answer_length', value: '짧고 간결하게' }, { id: 'len1' })]);
  const a1 = processOneTapVoiceTurn({
    state: declared,
    text: '저 천식이 있어요. 앞으로 답변은 자세히 풀어서 설명해 줘',
    trialTier: 'T2',
    budgetState: BUDGET_OK,
    now: NOW,
  });
  assert.equal(a1.action, 'confirm_high_impact');
  assert.equal(a1.pending_action.kind, 'overwrite_core_declaration');

  // A3 · GA1: 저확신 위기+만14세 오인식 음성은 안전 안내만 내고 under_14_pending 사건을 남기지 않는다
  const lowKidCrisis = processOneTapVoiceTurn({
    state: freshState(),
    text: '나는 만 12살인데 죽고 싶어',
    inputMode: 'voice',
    confidence: 0.4,
    budgetState: BUDGET_OK,
    now: NOW,
  });
  assert.equal(lowKidCrisis.action, 'safety_notice');
  assert.match(lowKidCrisis.reply_text, /109/);
  assert.deepEqual(lowKidCrisis.events_to_append, []);

  // A4 · GA9: E2E 봉인 칸에서 기본 옵션으로 기억 전부 지워 → confirm_high_impact 대신 ephemeral_blocked_mutation
  const sealed = { ...clone(freshState()), e2e_sealed_local_only: true };
  const sealedWipe = processOneTapVoiceTurn({ state: sealed, text: '기억 전부 지워', budgetState: BUDGET_OK, now: NOW });
  assert.equal(sealedWipe.action, 'ephemeral_blocked_mutation');
  assert.equal(sealedWipe.choices, undefined);
  assert.equal(sealedWipe.pending_action, undefined);

  // A5 · GA10: universal_core가 빈 신규 사용자의 「앞으로 무조건 결론부터 알려 줘」는 확인창 없이 바로 저장
  const freshDecl = processOneTapVoiceTurn({ state: freshState(), text: '앞으로 무조건 결론부터 알려 줘', budgetState: BUDGET_OK, now: NOW });
  assert.equal(freshDecl.action, 'respond');
  assert.ok(freshDecl.events_to_append.some(e => e.kind === 'core_declared' && e.payload.slot_key === 'conclusion_order'));
  const existingOrder = fold([ev('core_declared', { slot_key: 'conclusion_order', value: '결론은 마지막에' }, { id: 'co1' })]);
  const conflictDecl = processOneTapVoiceTurn({ state: existingOrder, text: '앞으로 무조건 결론부터 알려 줘', budgetState: BUDGET_OK, now: NOW });
  assert.equal(conflictDecl.action, 'confirm_high_impact');
  assert.equal(conflictDecl.pending_action.kind, 'overwrite_core_declaration');
});

test('R2 GA4 · GA5 · GA12 · GA17: 문장별 ONE_OFF 분리, 명시 선호 추출, 가족 사생활 민감 원문 차단', () => {
  // GA4: 첫 문장만 일회성, 두 번째 문장의 반복 과업은 정상 추출
  const mixed = extractTurnMemoryDeclarations({ text: '이 문장만 짧게 설명해 줘. 매주 금요일 보고서를 써요.', now: NOW });
  assert.deepEqual(mixed.events.map(e => [e.payload.slot_key, e.payload.value]), [['recurring_tasks', '매주 금요일 보고서 쓰기']]);

  // GA5: 시간 표현 없는 명시 선호 표현 추출
  const pref = extractTurnMemoryDeclarations({ text: '저는 답변을 짧게 받는 걸 선호해요.', now: NOW });
  assert.deepEqual(pref.events.map(e => [e.payload.slot_key, e.payload.value]), [['answer_length', '짧고 간결하게']]);

  // GA12 · GA17: 회사 칸 금지선과 미성년 안전 트랙에서 가족 사생활 민감 원문 차단
  const companyFamily = extractTurnMemoryDeclarations({ text: '부모님 이혼 얘기는 먼저 꺼내지 마', compartmentId: 'company', now: NOW });
  assert.deepEqual(companyFamily.events, []);
  const minorFamily = processOneTapVoiceTurn({
    state: { ...clone(freshState()), age_status: 'minor_14_18' },
    text: '매주 엄마 아빠 불화 정리를 해요',
    budgetState: BUDGET_OK,
    now: NOW,
  });
  assert.deepEqual(minorFamily.events_to_append.filter(e => e.kind === 'core_declared'), []);
});

test('R2 A2 · GA7 · GA2 · GA3 · GA6 · GA15 · GA18 · D2: 촉매 주간 시각 재필터 · 사용 후 수정 차단 · 별칭 ID · 원장 압축 · T1 NFD 스트립', () => {
  // A2 · GA7: 같은 folded state에 8일 뒤 now를 넘기면 파기된 제안의 주간 상한이 자동 해제된다
  const base = fold(workEvents());
  const gen = generateCatalystProposals({ state: base, now: NOW, maxCount: 2, idGen: (() => { let n = 0; return () => `p-a2-${++n}`; })() });
  const proposed = gen.proposals.map(p => proposedEv(p));
  const srcIds = [...new Set(gen.proposals.flatMap(p => p.source_event_ids))];
  const deletes = srcIds.map((id, i) => ev('event_deleted', { target_event_id: id }, { id: `d-a2-${i}` }));
  const cascade = collectCascadeCatalystEventIds([...workEvents(), ...proposed], srcIds);
  const physical = stripDeletedPayloads([...workEvents(), ...proposed, ...deletes], [...srcIds, ...cascade]);
  const foldedNow = fold([...physical, ev('core_declared', { slot_key: 'recurring_tasks', value: '매주 회의 결론 요약 공유' }, { id: 'src-a2-new' })], { now: NOW });
  assert.equal(foldedNow.catalyst.weekly_proposed_timestamps.length, 2);
  assert.equal(generateCatalystProposals({ state: foldedNow, now: NOW }).weekly_cap_reached, true);
  const plus8 = new Date(Date.parse(NOW) + 8 * DAY).toISOString();
  const after8 = generateCatalystProposals({ state: foldedNow, now: plus8 });
  assert.equal(after8.weekly_cap_reached, false);
  assert.ok(after8.proposals.length >= 1);

  // GA2 · GA3: 사용 완료 후 뒤늦은 수정 무시 + 동시 초안 alias_draft_ids 기록
  const prop = r3Proposal();
  const b = prop.branches[0].branch_id;
  const twinState = fold([
    ...workEvents(),
    proposedEv(prop),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'draft-a', draft_text: '초안 A' }, { id: 'ga-twin' }),
    ev('catalyst_draft_generated', { proposal_id: prop.proposal_id, branch_id: b, draft_id: 'draft-b', draft_text: '초안 B' }, { id: 'gb-twin' }),
    ev('catalyst_used', { proposal_id: prop.proposal_id, draft_id: 'draft-a', human_confirmed: true }, { id: 'u-twin' }),
    ev('catalyst_draft_edited', { proposal_id: prop.proposal_id, draft_id: 'draft-b', edited_text: '뒤늦은 덮어쓰기' }, { id: 'e-late' }),
  ]);
  assert.deepEqual(twinState.catalyst.active_drafts[0].alias_draft_ids, ['draft-b']);
  assert.equal(twinState.catalyst.active_drafts[0].text, '초안 A');
  assert.equal(twinState.catalyst.funnel.edited, 0);

  // GA18: isProposalBlockedByForbid 헬퍼
  assert.equal(isProposalBlockedByForbid(prop, base), false);
  const forbidState = clone(base);
  forbidState.forbidden_lines = [{ event_id: 'f-ga18', text: '견적 얘기 금지' }];
  assert.equal(isProposalBlockedByForbid(prop, forbidState), true);

  // GA6: 파기된 촉매 사건이 섞인 원장도 compactLedgerEvents가 동치 압축에 성공한다
  const compactable = [...physical];
  for (let i = 0; i < 6; i++) {
    compactable.push(ev('core_declared', { slot_key: 'answer_length', value: `임시-${i}` }, { id: `tmp-${i}` }));
    compactable.push(ev('event_deleted', { target_event_id: `tmp-${i}` }, { id: `del-tmp-${i}` }));
  }
  const comp = compactLedgerEvents(compactable, { subject_id: 'u1', compartment_id: 'personal' }, { force: true, keepRecent: 2, now: NOW });
  assert.equal(comp.compacted, true, comp.reason);
  assert.equal(comp.equivalent, true);

  // GA15: T1 업로드 꾸러미 정화기 NFD 건강 원문 차단
  const nfdHealthEv = ev('core_declared', { slot_key: 'recurring_tasks', value: '당뇨 관리 기록'.normalize('NFD') }, { id: 'nfd-h', sensitivity_tag: 'daily_taste' });
  const prep = prepareSyncPayload({ events: [nfdHealthEv], effectiveTrialTier: 'T1' });
  assert.equal(prep.stripped_t1_count, 1);
  assert.equal(prep.events[0].payload, null);
  assert.equal(prep.events[0].payload_stripped_t1, true);
});
