'use strict';
// 솔리오 「내 모티프」 3단계 구획 B: 5단계 선제적 촉매 데스크톱 연동 시험.
// 설계 정본: docs/오리진/SYNK_모티프_3단계_확장설계.md 2절 · 1절 5항(GA4 · CA6) · 5-1절.
// 모든 파일은 임시 디렉터리에서만 만들고 지운다(실제 PC 홈 디렉터리 미접촉).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const { createDesktopSolioMotif, subjectHashOf } = require('../src/solio-motif-desktop.cjs');

const CATALYST_KINDS = ['catalyst_proposed', 'catalyst_accepted', 'catalyst_draft_generated', 'catalyst_draft_edited', 'catalyst_used', 'catalyst_dismissed'];
const DAY = 24 * 60 * 60 * 1000;

async function makeHost({ userId = 'user-cat', ageStatus = 'adult' } = {}) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'synk-motif-catalyst-'));
  const userData = path.join(root, 'userData');
  const homeDir = path.join(root, 'home');
  const appDataDir = path.join(root, 'appData');
  for (const d of [userData, homeDir, appDataDir]) await fsp.mkdir(d, { recursive: true });
  const clock = { ms: Date.parse('2026-12-08T09:00:00.000Z') };
  const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: userId, is_adult_verified: ageStatus === 'adult' } };
  const motif = createDesktopSolioMotif({
    userData,
    homeDir,
    appDataDir,
    platform: process.platform,
    getAuthState: () => auth,
    now: () => new Date(clock.ms).toISOString(),
  });
  const dirOf = comp => path.join(userData, 'motif', subjectHashOf(userId), comp);
  const readLedger = async (comp = 'personal') => (await fsp.readFile(path.join(dirOf(comp), 'ledger.jsonl'), 'utf8'))
    .split('\n').filter(Boolean).map(line => JSON.parse(line));
  const readMeta = async (comp = 'personal') => JSON.parse(await fsp.readFile(path.join(dirOf(comp), 'meta.json'), 'utf8'));
  return {
    motif,
    clock,
    auth,
    readLedger,
    readMeta,
    async cleanup() {
      motif.dispose();
      await fsp.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}

const activeProposals = snap => snap.catalyst.proposals.filter(p => ['proposed', 'accepted', 'drafted'].includes(p.status));

test('촉매 전체 흐름: 선언 → 제안(3갈래) → 수락 + 초안 생성 → 수정(edit_ratio, L4) → 실제 사용 → 넘기기', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    let snap = await motif.snapshot();
    assert.equal(snap.ok, true);
    // 빈 원장도 촉매 상태를 안전하게 돌려준다
    assert.deepEqual(snap.catalyst.proposals, []);
    assert.deepEqual(snap.catalyst.active_drafts, []);
    assert.equal(snap.catalyst.weekly_cap_reached, false);
    assert.equal(snap.catalyst.funnel.proposed, 0);

    snap = await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장과 회의 결론 요약 공유' });
    assert.equal(snap.ok, true);
    const declId = snap.universal_core.recurring_tasks.event_id;
    assert.ok(declId);

    snap = await motif.generateCatalyst({});
    assert.equal(snap.ok, true, JSON.stringify(snap));
    assert.equal(snap.catalyst_result.generated, 2);
    assert.equal(snap.catalyst.proposals.length, 2);
    assert.equal(snap.catalyst.funnel.proposed, 2);
    assert.equal(snap.catalyst.weekly_cap_reached, true);
    for (const p of snap.catalyst.proposals) {
      assert.equal(p.branches.length, 3, '3갈래 마인드맵');
      assert.ok(p.source_event_ids.includes(declId), '근거 사건 연결');
      assert.ok(p.title && p.reason_line && p.done_criteria);
      assert.ok(Number.isFinite(p.estimated_time_min));
    }
    const ledger1 = await h.readLedger();
    assert.equal(ledger1.filter(e => e.kind === 'catalyst_proposed').length, 2);

    const [first, second] = snap.catalyst.proposals;
    const branchId = first.branches[1].branch_id;
    snap = await motif.acceptCatalyst({ proposalId: first.proposal_id, branchId });
    assert.equal(snap.ok, true, JSON.stringify(snap));
    assert.equal(snap.catalyst_result.draft_generated, true);
    const ledger2 = await h.readLedger();
    const accepted = ledger2.filter(e => e.kind === 'catalyst_accepted');
    const generated = ledger2.filter(e => e.kind === 'catalyst_draft_generated');
    assert.equal(accepted.length, 1);
    assert.equal(generated.length, 1);
    assert.equal(accepted[0].payload.branch_id, branchId);
    assert.equal(generated[0].payload.proposal_id, first.proposal_id);
    assert.equal(snap.catalyst.funnel.accepted, 1);
    assert.equal(snap.catalyst.funnel.draft_generated, 1);
    const draft = snap.catalyst.active_drafts[0];
    assert.equal(draft.branch_id, branchId);
    assert.ok(draft.text.includes('[직접 입력:'), '자리표시자만 쓴다');

    // 같은 갈래를 다시 눌러도 퍼널이 부풀지 않는다
    snap = await motif.acceptCatalyst({ proposalId: first.proposal_id, branchId });
    assert.equal(snap.ok, true);
    assert.equal(snap.catalyst.funnel.accepted, 1);
    assert.equal(snap.catalyst.active_drafts.length, 1);

    // 작은 수정(비율 0.35 이하)은 L4 강점 행동 증거로 쌓인다
    const edited = `${draft.text}\n감사합니다.`;
    snap = await motif.editCatalystDraft({ proposalId: first.proposal_id, draftId: draft.draft_id, editedText: edited });
    assert.equal(snap.ok, true, JSON.stringify(snap));
    assert.equal(snap.catalyst_result.edited, true);
    assert.ok(snap.catalyst_result.edit_ratio > 0 && snap.catalyst_result.edit_ratio <= 0.35);
    assert.equal(snap.catalyst.funnel.edited, 1);
    assert.ok(snap.catalyst.funnel.avg_edit_ratio > 0);
    assert.equal(snap.catalyst.active_drafts[0].text, edited);
    const l4 = snap.catalyst.l4_strengths.find(s => s.template_id === first.template_id);
    assert.ok(l4, 'L4 강점 누적');
    assert.equal(l4.low_edit_count, 1);
    const editEv = (await h.readLedger()).find(e => e.kind === 'catalyst_draft_edited');
    assert.equal(editEv.payload.edited_text, edited);
    assert.equal(typeof editEv.payload.edit_distance, 'number');
    assert.equal(typeof editEv.payload.edit_ratio, 'number');

    // 사람 직접 확인 없이는 실제 사용을 기록하지 않는다
    const noConfirm = await motif.markCatalystUsed({ proposalId: first.proposal_id, draftId: draft.draft_id });
    assert.deepEqual(noConfirm, { ok: false, code: 'HUMAN_CONFIRM_REQUIRED' });
    const noConfirm2 = await motif.markCatalystUsed({ proposalId: first.proposal_id, draftId: draft.draft_id, humanConfirmed: 'true' });
    assert.equal(noConfirm2.code, 'HUMAN_CONFIRM_REQUIRED');
    snap = await motif.markCatalystUsed({ proposalId: first.proposal_id, draftId: draft.draft_id, humanConfirmed: true });
    assert.equal(snap.ok, true, JSON.stringify(snap));
    assert.equal(snap.catalyst.funnel.used, 1);
    assert.equal(snap.catalyst.proposals.find(p => p.proposal_id === first.proposal_id).status, 'used');
    const l4b = snap.catalyst.l4_strengths.find(s => s.template_id === first.template_id);
    assert.equal(l4b.used_count, 1);
    assert.ok(l4b.score >= 3);
    const usedEv = (await h.readLedger()).find(e => e.kind === 'catalyst_used');
    assert.equal(usedEv.payload.human_confirmed, true);
    // 사용 뒤 같은 초안 재사용 · 수정은 막는다
    assert.equal((await motif.markCatalystUsed({ proposalId: first.proposal_id, draftId: draft.draft_id, humanConfirmed: true })).ok, false);
    assert.equal((await motif.editCatalystDraft({ proposalId: first.proposal_id, draftId: draft.draft_id, editedText: 'x' })).ok, false);

    // 넘기기: 사유 160자 이하
    assert.equal((await motif.dismissCatalyst({ proposalId: second.proposal_id, reason: '가'.repeat(161) })).code, 'VALUE');
    snap = await motif.dismissCatalyst({ proposalId: second.proposal_id, reason: '이번 주는 바빠요' });
    assert.equal(snap.ok, true, JSON.stringify(snap));
    assert.equal(snap.catalyst.funnel.dismissed, 1);
    assert.equal(snap.catalyst.proposals.find(p => p.proposal_id === second.proposal_id).status, 'dismissed');
    const dismissEv = (await h.readLedger()).find(e => e.kind === 'catalyst_dismissed');
    assert.equal(dismissEv.payload.template_id, second.template_id);
    assert.equal(dismissEv.payload.reason, '이번 주는 바빠요');
    // 넘긴 제안은 다시 수락할 수 없다
    assert.equal((await motif.acceptCatalyst({ proposalId: second.proposal_id, branchId: second.branches[0].branch_id })).code, 'PROPOSAL_NOT_FOUND');
    assert.equal((await motif.acceptCatalyst({ proposalId: 'cat-missing', branchId: 'x' })).code, 'PROPOSAL_NOT_FOUND');
    assert.equal(activeProposals(snap).length, 0);
    assert.equal(snap.catalyst.weekly_cap_reached, true, '모두 넘기거나 쓴 뒤에도 주간 상한 유지');
  } finally {
    await h.cleanup();
  }
});

test('초안 수정 검증: T1 건강 원사실 거부, 4,000자 초과 거부, 갈래 오류, 수정 10건 초과 시 오래된 본문 압축', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    let snap = await motif.generateCatalyst({ maxCount: 1 });
    assert.equal(snap.catalyst_result.generated, 1);
    const p = snap.catalyst.proposals[0];
    assert.equal((await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId: 'no_such_branch' })).code, 'BRANCH_NOT_FOUND');
    snap = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId: p.branches[0].branch_id });
    const d = snap.catalyst.active_drafts[0];

    const health = await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: d.draft_id, editedText: `${d.text}\n저는 당뇨 진단을 받았습니다.` });
    assert.deepEqual(health, { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' });
    const tooLong = await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: d.draft_id, editedText: '가'.repeat(4001) });
    assert.deepEqual(tooLong, { ok: false, code: 'DRAFT_TOO_LONG' });
    const exact = await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: d.draft_id, editedText: '가'.repeat(4000) });
    assert.equal(exact.ok, true, '4,000자는 허용');
    let ledger = await h.readLedger();
    assert.ok(!JSON.stringify(ledger).includes('당뇨'), '거부한 원사실은 원장 디스크에 0바이트');
    assert.equal((await motif.dismissCatalyst({ proposalId: p.proposal_id, reason: '고혈압 때문에 쉬어요' })).code, 'SENSITIVE_RAW_BLOCKED_T1');

    // 수정 11건 더(총 12건) → 오래된 2건은 본문 없이 메타와 비율만 남는다
    for (let i = 1; i <= 11; i++) {
      const r = await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: d.draft_id, editedText: `${d.text}\n추가 메모 ${i}` });
      assert.equal(r.ok, true, JSON.stringify(r));
    }
    ledger = await h.readLedger();
    const edits = ledger.filter(e => e.kind === 'catalyst_draft_edited');
    assert.equal(edits.length, 12);
    const compressed = edits.filter(e => e.payload.compressed === true);
    assert.equal(compressed.length, 2);
    for (const e of compressed) {
      assert.equal('edited_text' in e.payload, false);
      assert.equal(typeof e.payload.edit_ratio, 'number');
      assert.equal(e.payload.draft_id, d.draft_id);
    }
    assert.equal(edits.filter(e => typeof e.payload.edited_text === 'string').length, 10);
    snap = await motif.snapshot();
    assert.equal(snap.catalyst.active_drafts[0].text, `${d.text}\n추가 메모 11`, '최신 본문은 그대로');
  } finally {
    await h.cleanup();
  }
});

test('주 2회 상한: 2건을 모두 넘겨도 3건째는 생성되지 않고, 7일이 지나면 다시 준비한다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장, 회의 결론 요약 공유, 공지 안내문 작성' });
    let snap = await motif.generateCatalyst({ maxCount: 2 });
    assert.equal(snap.catalyst_result.generated, 2);
    for (const p of snap.catalyst.proposals) {
      snap = await motif.dismissCatalyst({ proposalId: p.proposal_id });
      assert.equal(snap.ok, true);
    }
    h.clock.ms += 60_000;
    snap = await motif.generateCatalyst({ maxCount: 2 });
    assert.equal(snap.ok, true);
    assert.equal(snap.catalyst_result.generated, 0);
    assert.equal(snap.catalyst_result.weekly_cap_reached, true);
    assert.equal(snap.catalyst.proposals.length, 2, '3건째 없음');
    assert.equal(activeProposals(snap).length, 0);
    assert.equal(snap.catalyst.weekly_proposed_count, 2);
    const ledger = await h.readLedger();
    assert.equal(ledger.filter(e => e.kind === 'catalyst_proposed').length, 2);

    h.clock.ms += 8 * DAY;
    snap = await motif.generateCatalyst({ maxCount: 1 });
    assert.equal(snap.catalyst_result.generated, 1, '7일 창이 지나면 다시 준비');
    const before = new Set((await h.readLedger()).filter(e => e.kind === 'catalyst_proposed').slice(0, 2).map(e => e.payload.template_id));
    const fresh = snap.catalyst.proposals.at(-1);
    assert.ok(fresh.template_id);
    assert.equal(before.size, 2);
  } finally {
    await h.cleanup();
  }
});

test('회사 칸은 routine_life 제안을 만들지 않고, 개인 칸은 같은 선언으로 생활 루틴 제안을 만든다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    const value = '아침 루틴 정리와 생활 습관 재시작';
    let snap = await motif.declareCore({ slotKey: 'recurring_tasks', value, compartmentId: 'company' });
    assert.equal(snap.ok, true, JSON.stringify(snap));
    snap = await motif.generateCatalyst({ compartmentId: 'company' });
    assert.equal(snap.ok, true);
    assert.equal(snap.compartment_id, 'company');
    assert.ok(snap.catalyst.proposals.every(p => p.intent_enum !== 'routine_life'), '회사 칸 routine_life 제외');
    assert.equal(snap.catalyst.proposals.length, 0);

    await motif.declareCore({ slotKey: 'recurring_tasks', value, compartmentId: 'personal' });
    snap = await motif.generateCatalyst({ compartmentId: 'personal' });
    assert.ok(snap.catalyst.proposals.some(p => p.template_id === 'daily_routine_reset'), '개인 칸은 생활 루틴 제안');
  } finally {
    await h.cleanup();
  }
});

test('삭제 유예(pending_wipe) 중에는 제안 생성 · 수락 · 수정 · 사용 · 넘기기를 모두 막고 빈 촉매 상태만 보인다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    let snap = await motif.generateCatalyst({ maxCount: 1 });
    const p = snap.catalyst.proposals[0];
    snap = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId: p.branches[0].branch_id });
    const d = snap.catalyst.active_drafts[0];
    const before = (await h.readLedger()).length;

    const req = await motif.requestWipe({});
    assert.equal(req.ok, true, JSON.stringify(req));
    assert.ok(req.pending_wipe);
    assert.deepEqual(req.catalyst.proposals, [], '보호 스냅샷은 원장을 읽지 않는다');

    assert.equal((await motif.generateCatalyst({})).code, 'MOTIF_LOCKED');
    assert.equal((await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId: p.branches[1].branch_id })).code, 'MOTIF_LOCKED');
    assert.equal((await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: d.draft_id, editedText: 'x' })).code, 'MOTIF_LOCKED');
    assert.equal((await motif.markCatalystUsed({ proposalId: p.proposal_id, draftId: d.draft_id, humanConfirmed: true })).code, 'MOTIF_LOCKED');
    assert.equal((await motif.dismissCatalyst({ proposalId: p.proposal_id })).code, 'MOTIF_LOCKED');
    const ledger = await h.readLedger();
    assert.equal(ledger.filter(e => CATALYST_KINDS.includes(e.kind)).length, 3, '촉매 사건 증가 0건');
    assert.ok(ledger.length <= before + 1, '유예 표식 외 새 사건 0건');

    const cancel = await motif.cancelWipe({});
    assert.equal(cancel.ok, true);
    assert.equal(activeProposals(cancel).length, 1, '유예 취소 뒤 그대로 복원');
  } finally {
    await h.cleanup();
  }
});

test('GA4 · CA6 연쇄 물리 파기: 원본 선언 삭제 시 파생 제안 · 수락 · 초안 · 수정 · 사용 · 기각 사건이 디스크에서 모두 파기된다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    let snap = await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장과 회의 결론 요약 공유' });
    const declId = snap.universal_core.recurring_tasks.event_id;
    snap = await motif.generateCatalyst({});
    assert.equal(snap.catalyst.proposals.length, 2);
    const [a, b] = snap.catalyst.proposals;
    snap = await motif.acceptCatalyst({ proposalId: a.proposal_id, branchId: a.branches[0].branch_id });
    const d = snap.catalyst.active_drafts[0];
    const secretEdit = `${d.text}\n파기확인용 문장`;
    snap = await motif.editCatalystDraft({ proposalId: a.proposal_id, draftId: d.draft_id, editedText: secretEdit });
    assert.equal(snap.ok, true);
    snap = await motif.markCatalystUsed({ proposalId: a.proposal_id, draftId: d.draft_id, humanConfirmed: true });
    assert.equal(snap.ok, true);
    snap = await motif.dismissCatalyst({ proposalId: b.proposal_id, reason: '다음에 볼게요' });
    assert.equal(snap.ok, true);

    const pre = await h.readLedger();
    const derived = pre.filter(e => CATALYST_KINDS.includes(e.kind));
    assert.equal(derived.length, 7, '제안 2건 + 수락 + 초안 생성 + 수정 + 사용 + 기각');
    assert.deepEqual([...new Set(derived.map(e => e.kind))].sort(), [...CATALYST_KINDS].sort(), '6종 모두 포함');

    snap = await motif.deleteEvent({ eventId: declId });
    assert.equal(snap.ok, true, JSON.stringify(snap));
    assert.deepEqual(snap.catalyst.proposals, []);
    assert.deepEqual(snap.catalyst.active_drafts, []);
    assert.deepEqual(snap.catalyst.l4_strengths, []);
    assert.equal(snap.catalyst.funnel.proposed, 0);

    const post = await h.readLedger();
    const byId = new Map(post.map(e => [e.id, e]));
    for (const ev of [...derived, pre.find(e => e.id === declId)]) {
      const now = byId.get(ev.id);
      assert.ok(now, `${ev.kind} 메타는 남는다`);
      assert.equal(now.purged, true, `${ev.kind} purged`);
      assert.equal(now.payload, null, `${ev.kind} payload null`);
    }
    const raw = JSON.stringify(post);
    assert.ok(!raw.includes('파기확인용 문장'), '수정 본문 원문 0바이트');
    assert.ok(!raw.includes('다음에 볼게요'), '기각 사유 원문 0바이트');
    assert.ok(!raw.includes(d.text.slice(0, 20)), '초안 본문 0바이트');
    // 파생 사건마다 event_deleted 톰스톤이 남는다
    const deletedTargets = new Set(post.filter(e => e.kind === 'event_deleted').map(e => e.payload.target_event_id));
    for (const ev of derived) assert.ok(deletedTargets.has(ev.id), `${ev.kind} 톰스톤`);
    const meta = await h.readMeta();
    for (const ev of derived) assert.ok(meta.tombstones.includes(ev.id), `${ev.kind} meta 톰스톤`);

    // 다시 접어도 부활 0건
    const again = await motif.snapshot();
    assert.deepEqual(again.catalyst.proposals, []);
    assert.deepEqual(again.catalyst.active_drafts, []);
  } finally {
    await h.cleanup();
  }
});

test('연쇄 파기는 동기화 톰스톤 대기열(pending_cascade_ids)에도 파생 촉매 사건을 함께 싣는다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    let snap = await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    const declId = snap.universal_core.recurring_tasks.event_id;
    snap = await motif.generateCatalyst({ maxCount: 1 });
    const p = snap.catalyst.proposals[0];
    await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId: p.branches[0].branch_id });
    // 동기화를 한 번이라도 쓴 칸처럼 표시한다(서버 호출 없이 대기열만 확인)
    const dir = path.join(h.motif.storeDir, subjectHashOf('user-cat'), 'personal');
    const syncFile = path.join(dir, 'sync.json');
    let doc = {};
    try { doc = JSON.parse(await fsp.readFile(syncFile, 'utf8')); } catch { doc = {}; }
    await fsp.writeFile(syncFile, JSON.stringify({ ...doc, v: 1, enabled: false, revision: 3, sync_attempted: true, pending_cascade_ids: [] }));
    const derivedIds = (await h.readLedger()).filter(e => CATALYST_KINDS.includes(e.kind)).map(e => e.id);
    assert.equal(derivedIds.length, 3);
    snap = await motif.deleteEvent({ eventId: declId });
    assert.equal(snap.ok, true, JSON.stringify(snap));
    const after = JSON.parse(await fsp.readFile(syncFile, 'utf8'));
    for (const id of [declId, ...derivedIds]) assert.ok(after.pending_cascade_ids.includes(id), id);
  } finally {
    await h.cleanup();
  }
});

test('E2E 잠금(복구 암호 입력 대기) 칸에서는 새 제안을 만들지 않는다(E2E_MODE_LOCKED)', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    const syncFile = path.join(motif.storeDir, subjectHashOf('user-cat'), 'personal', 'sync.json');
    await fsp.writeFile(syncFile, JSON.stringify({ v: 1, enabled: true, revision: 2, mode: 'client_sealed', status: 'e2e_passphrase_required', pending_cascade_ids: [] }));
    const r = await motif.generateCatalyst({});
    assert.deepEqual(r, { ok: false, code: 'E2E_MODE_LOCKED' });
    assert.equal((await h.readLedger()).filter(e => e.kind === 'catalyst_proposed').length, 0);
  } finally {
    await h.cleanup();
  }
});

test('main.cjs SOLIO_MOTIF_ACTIONS와 preload.cjs가 촉매 5종을 엄격하게 다시 만든다', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const set = main.match(/const SOLIO_MOTIF_ACTIONS=new Set\(\[([^\]]*)\]\);/)?.[1] || '';
  for (const action of ['generateCatalyst', 'acceptCatalyst', 'editCatalystDraft', 'markCatalystUsed', 'dismissCatalyst']) {
    assert.ok(set.includes(`'${action}'`), `main ${action}`);
  }
  // 기존 액션 보존
  for (const action of ['deleteEvent', 'recordCopiedCard', 'setCloudSync', 'manageRemoteMcp']) assert.ok(set.includes(`'${action}'`), action);

  const preloadSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  const exposed = [];
  const calls = [];
  const ipcRenderer = { invoke: async (...a) => { calls.push(a); return { ok: true }; }, send: () => {}, on: () => {}, removeListener: () => {} };
  vm.runInNewContext(preloadSource, { require: () => ({ contextBridge: { exposeInMainWorld: (name, value) => exposed.push([name, value]) }, ipcRenderer, webUtils: { getPathForFile: () => '' } }), process: { argv: [] } });
  const motif = exposed.find(([name]) => name === 'synkDesktop')[1].solioMotif;
  const last = () => calls.at(-1);
  const pass = async (action, input, expected) => {
    const before = calls.length;
    const r = await motif.act(action, input);
    assert.equal(r.ok, true, `${action} 통과`);
    assert.equal(calls.length, before + 1);
    assert.equal(last()[1], action);
    assert.equal(JSON.stringify(last()[2]), JSON.stringify(expected));
  };
  const reject = async (action, input, label) => {
    const before = calls.length;
    const r = await motif.act(action, input);
    assert.notEqual(r?.ok, true, label);
    assert.equal(calls.length, before, `${label}: IPC 전에 거부`);
  };

  await pass('generateCatalyst', {}, {});
  await pass('generateCatalyst', { compartmentId: 'company', maxCount: 2 }, { compartmentId: 'company', maxCount: 2 });
  await pass('generateCatalyst', { maxCount: 1 }, { maxCount: 1 });
  await pass('generateCatalyst', { maxCount: 7, extra: 'x' }, {});
  await reject('generateCatalyst', { compartmentId: 'other' }, '칸 오류');

  await pass('acceptCatalyst', { proposalId: 'cat-1', branchId: 'scope_first', junk: 1 }, { proposalId: 'cat-1', branchId: 'scope_first' });
  await reject('acceptCatalyst', { proposalId: 'x'.repeat(81), branchId: 'b' }, '제안 ID 80자 초과');
  await reject('acceptCatalyst', { proposalId: 'cat-1', branchId: 'b'.repeat(41) }, '갈래 40자 초과');
  await reject('acceptCatalyst', { proposalId: 'cat-1' }, '갈래 없음');

  await pass('editCatalystDraft', { proposalId: 'cat-1', draftId: 'draft-1', editedText: '가'.repeat(4000) }, { proposalId: 'cat-1', draftId: 'draft-1', editedText: '가'.repeat(4000) });
  // A8 · GA15: preload는 UTF-16 길이 32,768까지만 거르고, 코드 포인트 4,000자 상한은 백엔드가 DRAFT_TOO_LONG으로 정확히 판정한다
  const emoji4000 = '😀'.repeat(4000);
  assert.equal(emoji4000.length, 8000);
  await pass('editCatalystDraft', { proposalId: 'cat-1', draftId: 'draft-1', editedText: emoji4000 }, { proposalId: 'cat-1', draftId: 'draft-1', editedText: emoji4000 });
  await pass('editCatalystDraft', { proposalId: 'cat-1', draftId: 'draft-1', editedText: '😀'.repeat(4001) }, { proposalId: 'cat-1', draftId: 'draft-1', editedText: '😀'.repeat(4001) });
  await reject('editCatalystDraft', { proposalId: 'cat-1', draftId: 'draft-1', editedText: 'x'.repeat(32769) }, 'UTF-16 32,768 초과');
  await reject('editCatalystDraft', { proposalId: 'cat-1', draftId: 'draft-1', editedText: 42 }, '문자열 아님');
  await reject('editCatalystDraft', { proposalId: 'cat-1', draftId: 'd'.repeat(81), editedText: 'x' }, '초안 ID 80자 초과');

  await pass('markCatalystUsed', { proposalId: 'cat-1', draftId: 'draft-1', humanConfirmed: true }, { proposalId: 'cat-1', draftId: 'draft-1', humanConfirmed: true });
  await reject('markCatalystUsed', { proposalId: 'cat-1', draftId: 'draft-1' }, 'humanConfirmed 없음');
  await reject('markCatalystUsed', { proposalId: 'cat-1', draftId: 'draft-1', humanConfirmed: 'true' }, 'humanConfirmed 문자열');
  await reject('markCatalystUsed', { proposalId: 'cat-1', draftId: 'draft-1', humanConfirmed: 1 }, 'humanConfirmed 숫자');

  await pass('dismissCatalyst', { proposalId: 'cat-1' }, { proposalId: 'cat-1' });
  await pass('dismissCatalyst', { proposalId: 'cat-1', reason: '가'.repeat(160) }, { proposalId: 'cat-1', reason: '가'.repeat(160) });
  await reject('dismissCatalyst', { proposalId: 'cat-1', reason: '가'.repeat(161) }, '사유 160자 초과');
  await reject('dismissCatalyst', { proposalId: 'cat-1', reason: 3 }, '사유 문자열 아님');
});

// ═════════════════════════ 구획 A+B 백엔드 3자 교차 검수 회귀(데스크톱) ═════════════════════════

test('R3 A8 · GA15: 이모지 4,000코드포인트 초안은 저장되고 4,001코드포인트는 백엔드가 DRAFT_TOO_LONG으로 거절한다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    let snap = await motif.generateCatalyst({ maxCount: 1 });
    const p = snap.catalyst.proposals[0];
    snap = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId: p.branches[0].branch_id });
    const d = snap.catalyst.active_drafts[0];
    const ok = await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: d.draft_id, editedText: '😀'.repeat(4000) });
    assert.equal(ok.ok, true, JSON.stringify(ok).slice(0, 200));
    const tooLong = await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: d.draft_id, editedText: '😀'.repeat(4001) });
    assert.deepEqual(tooLong, { ok: false, code: 'DRAFT_TOO_LONG' });
  } finally {
    await h.cleanup();
  }
});

test('R3 A10 · GA14: 금지선 때문에 초안 생성이 실패한 수락을 다시 눌러도 catalyst_accepted가 쌓이지 않고 초안 생성만 다시 시도한다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    let snap = await motif.generateCatalyst({ maxCount: 1 });
    const p = snap.catalyst.proposals[0];
    assert.equal(p.template_id, 'quote_reply_kit');
    // 제안 뒤에 금지선이 생긴다(GA14) → 초안 생성 실패
    snap = await motif.declareCore({ slotKey: 'forbid_list', value: '견적 이야기는 먼저 꺼내지 마' });
    assert.equal(snap.ok, true, JSON.stringify(snap).slice(0, 200));
    const forbidId = (await h.readLedger()).find(e => e.kind === 'core_declared' && e.payload?.slot_key === 'forbid_list').id;
    const branchId = p.branches[0].branch_id;
    const first = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId });
    assert.equal(first.ok, false);
    assert.equal(first.code, 'DRAFT_GENERATION_FAILED');
    assert.equal(first.catalyst_result.code, 'FORBIDDEN_TOPIC_BLOCKED');
    const retry = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId });
    assert.equal(retry.code, 'DRAFT_GENERATION_FAILED');
    let ledger = await h.readLedger();
    assert.equal(ledger.filter(e => e.kind === 'catalyst_accepted').length, 1, '재시도해도 수락은 1건');
    assert.equal(ledger.filter(e => e.kind === 'catalyst_draft_generated').length, 0);
    assert.ok(!JSON.stringify(first).includes('견적 이야기는 먼저 꺼내지 마'), '금지선 원문 비노출');

    // 금지선을 지우면 재시도에서 초안만 새로 만든다
    snap = await motif.deleteEvent({ eventId: forbidId });
    assert.equal(snap.ok, true, JSON.stringify(snap).slice(0, 200));
    const third = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId });
    assert.equal(third.ok, true, JSON.stringify(third).slice(0, 300));
    assert.equal(third.catalyst_result.draft_generated, true);
    ledger = await h.readLedger();
    assert.equal(ledger.filter(e => e.kind === 'catalyst_accepted').length, 1);
    assert.equal(ledger.filter(e => e.kind === 'catalyst_draft_generated').length, 1);
    assert.equal(third.catalyst.funnel.accepted, 1);
  } finally {
    await h.cleanup();
  }
});

test('R3 CA8 · A7: 촉매 변경은 칸 잠금 안에서 동기화 상태를 dirty로 바꾸고 memory_version을 올리며, 사건에 불투명 ref ID 메타를 싣는다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    let snap = await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    const v0 = snap.memory_version;
    const syncFile = path.join(motif.storeDir, subjectHashOf('user-cat'), 'personal', 'sync.json');
    let doc = {};
    try { doc = JSON.parse(await fsp.readFile(syncFile, 'utf8')); } catch { doc = {}; }
    await fsp.writeFile(syncFile, JSON.stringify({ ...doc, v: 1, enabled: true, revision: 2, status: 'synced', last_synced_memory_version: v0, pending_cascade_ids: [] }));
    snap = await motif.generateCatalyst({ maxCount: 1 });
    assert.equal(snap.catalyst_result.generated, 1);
    assert.ok(snap.memory_version > v0, `memory_version ${v0} → ${snap.memory_version}`);
    const after = JSON.parse(await fsp.readFile(syncFile, 'utf8'));
    assert.notEqual(after.status, 'synced');
    assert.equal(after.last_synced_memory_version, null);

    const p = snap.catalyst.proposals[0];
    snap = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId: p.branches[0].branch_id });
    const ledger = await h.readLedger();
    for (const e of ledger.filter(x => CATALYST_KINDS.includes(x.kind))) assert.equal(e.ref_proposal_id, p.proposal_id, e.kind);
    const gen = ledger.find(e => e.kind === 'catalyst_draft_generated');
    assert.equal(gen.ref_draft_id, snap.catalyst.active_drafts[0].draft_id);
  } finally {
    await h.cleanup();
  }
});

test('R3 GA1: 개인 원본 삭제로 회사 미러 사본이 지워지면 회사 칸 촉매 파생 사건도 함께 물리 파기 + 톰스톤된다', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.setCompanySync({ enabled: true });
    let snap = await motif.declareCore({ slotKey: 'conclusion_order', value: '결론 먼저' });
    const personalSrc = snap.universal_core.conclusion_order.event_id;
    await motif.declareCore({ slotKey: 'answer_structure', value: '번호 목록으로 정리' });
    snap = await motif.snapshot({ compartmentId: 'company' });
    assert.ok(snap.universal_core.conclusion_order, '회사 칸에 미러 사본이 있다');
    snap = await motif.generateCatalyst({ compartmentId: 'company', maxCount: 1 });
    assert.equal(snap.catalyst_result.generated, 1, JSON.stringify(snap.catalyst_result));
    const p = snap.catalyst.proposals[0];
    snap = await motif.acceptCatalyst({ compartmentId: 'company', proposalId: p.proposal_id, branchId: p.branches[0].branch_id });
    const d = snap.catalyst.active_drafts[0];
    const secret = `${d.text}\n회사칸파기확인`;
    snap = await motif.editCatalystDraft({ compartmentId: 'company', proposalId: p.proposal_id, draftId: d.draft_id, editedText: secret });
    assert.equal(snap.ok, true);
    const pre = (await h.readLedger('company')).filter(e => CATALYST_KINDS.includes(e.kind));
    assert.equal(pre.length, 4, '제안 + 수락 + 초안 + 수정');

    // 개인 칸으로 돌아가 원본 선언을 지운다
    await motif.setCompartment({ compartmentId: 'personal' });
    snap = await motif.deleteEvent({ eventId: personalSrc });
    assert.equal(snap.ok, true, JSON.stringify(snap).slice(0, 200));

    const post = await h.readLedger('company');
    const byId = new Map(post.map(e => [e.id, e]));
    const deletedTargets = new Set(post.filter(e => e.kind === 'event_deleted').map(e => e.payload.target_event_id));
    for (const ev of pre) {
      assert.equal(byId.get(ev.id).purged, true, `${ev.kind} purged`);
      assert.equal(byId.get(ev.id).payload, null, `${ev.kind} payload null`);
      assert.ok(deletedTargets.has(ev.id), `${ev.kind} 톰스톤`);
    }
    assert.ok(!JSON.stringify(post).includes('회사칸파기확인'), '회사 칸 수정 본문 0바이트');
    const company = await motif.snapshot({ compartmentId: 'company' });
    assert.deepEqual(company.catalyst.proposals, []);
    assert.deepEqual(company.catalyst.active_drafts, []);
    const meta = await h.readMeta('company');
    for (const ev of pre) assert.ok(meta.tombstones.includes(ev.id), `${ev.kind} meta 톰스톤`);
  } finally {
    await h.cleanup();
  }
});

test('R2 GA3 · GA18: 동시 생성 보조 draft_id로 수정 · 사용 가능, 금지선 추가 후 기존 초안 재사용 차단 및 스냅샷 필터링', async () => {
  const h = await makeHost();
  try {
    const { motif } = h;
    await motif.declareCore({ slotKey: 'recurring_tasks', value: '고객 견적 답장 작성' });
    let snap = await motif.generateCatalyst({ maxCount: 1 });
    const p = snap.catalyst.proposals[0];
    const branchId = p.branches[0].branch_id;
    snap = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId });
    const canonicalId = snap.catalyst.active_drafts[0].draft_id;
    // 다른 기기에서 같은 갈래로 동시에 만든 보조 초안 사건(draft-twin-b)을 원장에 직접 추가
    const ledgerPath = path.join(motif.storeDir, subjectHashOf('user-cat'), 'personal', 'ledger.jsonl');
    const twinEv = {
      id: 'ev-twin-b',
      ts: '2026-12-08T09:05:00.000Z',
      kind: 'catalyst_draft_generated',
      subject_id: 'user-cat',
      compartment_id: 'personal',
      sensitivity_tag: 'daily_taste',
      memory_version: 1,
      wipe_epoch: 0,
      ref_proposal_id: p.proposal_id,
      ref_draft_id: 'draft-twin-b',
      payload: { proposal_id: p.proposal_id, branch_id: branchId, draft_id: 'draft-twin-b', draft_title: 't', draft_text: '보조 초안' },
    };
    await fsp.appendFile(ledgerPath, JSON.stringify(twinEv) + '\n', 'utf8');

    // GA3: 보조 ID로 수정 요청해도 정본 초안으로 정상 반영
    const edited = await motif.editCatalystDraft({ proposalId: p.proposal_id, draftId: 'draft-twin-b', editedText: '보조 ID로 수정한 본문' });
    assert.equal(edited.ok, true, JSON.stringify(edited).slice(0, 200));
    assert.equal(edited.catalyst.active_drafts[0].draft_id, canonicalId);
    assert.equal(edited.catalyst.active_drafts[0].text, '보조 ID로 수정한 본문');

    // GA18: 금지선 추가 후 스냅샷에서 차단된 제안 · 초안이 숨겨지고, acceptCatalyst도 reused: true 대신 FORBIDDEN_TOPIC_BLOCKED 반환
    const afterForbid = await motif.declareCore({ slotKey: 'forbid_list', value: '견적 이야기는 먼저 꺼내지 마' });
    assert.equal(afterForbid.ok, true);
    assert.equal(afterForbid.catalyst.proposals.length, 0);
    assert.equal(afterForbid.catalyst.active_drafts.length, 0);
    const blockedAccept = await motif.acceptCatalyst({ proposalId: p.proposal_id, branchId });
    assert.deepEqual(blockedAccept, { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' });

    // 금지선 삭제 후 보조 ID로 실제 사용 완료
    const forbidId = (await h.readLedger()).find(e => e.kind === 'core_declared' && e.payload?.slot_key === 'forbid_list').id;
    await motif.deleteEvent({ eventId: forbidId });
    const used = await motif.markCatalystUsed({ proposalId: p.proposal_id, draftId: 'draft-twin-b', humanConfirmed: true });
    assert.equal(used.ok, true, JSON.stringify(used).slice(0, 200));
    assert.equal(used.catalyst.active_drafts[0].used, true);
  } finally {
    await h.cleanup();
  }
});

test('R2 GA13 · GA14: 원격 personalDeletedSourceEventIds 수신과 병합 직후 파생 · 고아 촉매 사건이 로컬 원장에서 즉시 물리 파기된다', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'motif-cat-sync-'));
  const userData = path.join(root, 'userData');
  const homeDir = path.join(root, 'home');
  const appDataDir = path.join(root, 'appData');
  for (const d of [userData, homeDir, appDataDir]) await fsp.mkdir(d, { recursive: true });
  let remoteCompany = { status: 'empty', revision: 0, wipeEpoch: 0, lastWipeId: null, mode: 'server_encrypted', bundle: null, personalDeletedSourceEventIds: [] };
  let lastPushBody = null;
  const motif = createDesktopSolioMotif({
    userData,
    homeDir,
    appDataDir,
    platform: process.platform,
    getAuthState: () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-sync-cat', is_adult_verified: true } }),
    getAccessToken: async () => 'tok-test-sync',
    now: () => '2026-12-08T10:00:00.000Z',
    fetcher: async (url, init = {}) => {
      const u = String(url);
      const method = (init.method || 'GET').toUpperCase();
      const respond = obj => ({ ok: true, status: 200, text: async () => JSON.stringify({ version: 1, ...obj }) });
      if (u.includes('/mcp-token')) return respond({ compartmentId: 'company', items: [] });
      if (method === 'GET' && u.includes('/sync')) {
        const isComp = u.includes('compartment=company');
        return respond(isComp
          ? { compartmentId: 'company', ...remoteCompany }
          : { compartmentId: 'personal', status: 'empty', revision: 0, wipeEpoch: 0, lastWipeId: null, mode: 'server_encrypted', bundle: null });
      }
      if (method === 'POST' && u.includes('/sync')) {
        lastPushBody = JSON.parse(String(init.body || '{}'));
        return respond({ compartmentId: lastPushBody.compartmentId, mode: lastPushBody.mode, revision: (lastPushBody.expectedRevision || 0) + 1 });
      }
      return respond({ compartmentId: 'company', revision: 1 });
    },
  });
  try {
    await motif.setCompanySync({ enabled: true });
    const pSnap = await motif.declareCore({ slotKey: 'conclusion_order', value: '결론 먼저' });
    const personalSrcId = pSnap.universal_core.conclusion_order.event_id;
    await motif.declareCore({ slotKey: 'answer_structure', value: '번호 목록으로 정리' });
    await motif.generateCatalyst({ compartmentId: 'company', maxCount: 1 });
    let cSnap = await motif.snapshot({ compartmentId: 'company' });
    const prop = cSnap.catalyst.proposals[0];
    cSnap = await motif.acceptCatalyst({ compartmentId: 'company', proposalId: prop.proposal_id, branchId: prop.branches[0].branch_id });
    const draft = cSnap.catalyst.active_drafts[0];
    await motif.editCatalystDraft({ compartmentId: 'company', proposalId: prop.proposal_id, draftId: draft.draft_id, editedText: `${draft.text}\n원격삭제파기검증` });
    await motif.setCloudSync({ compartmentId: 'company', enabled: true });

    // 원격 서버가 personalDeletedSourceEventIds로 개인 원본 삭제를 알려 준다(GA13 · GA14)
    remoteCompany = {
      status: 'active',
      revision: 1,
      wipeEpoch: 0,
      lastWipeId: null,
      mode: 'server_encrypted',
      bundle: { meta: { tombstones: [] }, events: [] },
      personalDeletedSourceEventIds: [personalSrcId],
    };
    const synced = await motif.syncNow({ compartmentId: 'company' });
    assert.equal(synced.ok, true, JSON.stringify(synced).slice(0, 300));
    const ledgerPath = path.join(motif.storeDir, subjectHashOf('user-sync-cat'), 'company', 'ledger.jsonl');
    const rawLedger = await fsp.readFile(ledgerPath, 'utf8');
    assert.ok(!rawLedger.includes('원격삭제파기검증'), '로컬 회사 원장에서 파생 초안 수정 본문 즉시 제거');
    assert.ok(!JSON.stringify(lastPushBody || {}).includes('원격삭제파기검증'), '업로드 꾸러미에서도 수정 본문 0바이트');
    assert.equal(synced.catalyst.proposals.length, 0);
    assert.equal(synced.catalyst.active_drafts.length, 0);
  } finally {
    motif.dispose();
    await fsp.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
