// 모티프 2단계 r3 검수 지적(GA3 · GA4 · GA5 · GA31 · GA33 · GA34 · GA35 · CA2 · CA5 · CA6 · CA11) 회귀 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelCategorySwitch,
  compactLedgerEvents,
  createEvent,
  foldLedger,
  mergeMotifCompartments,
  resolveVirtualIndices,
  utf8JsonBytes,
} from '../src/index.mjs';

// 자료는 모두 지어낸 것이다
const NOW = '2026-12-07T08:00:00.000Z';
const ts = n => new Date(Date.parse('2026-11-01T00:00:00.000Z') + n * 60_000).toISOString();
const FOLD = { subjectId: 'u1', compartmentId: 'personal', now: NOW };
const ev = (id, n, kind, payload = {}, extra = {}) => createEvent({ id, ts: ts(n), kind, subject_id: 'u1', payload, ...extra });
const side = (extra = {}) => ({ status: 'active', wipeEpoch: 1, last_wipe_id: 'w1', events: [], tombstones: [], confirmSeq: 0, cardCheckpointId: null, age_status: 'unknown', ...extra });
const rside = (extra = {}) => ({ status: 'active', wipeEpoch: 1, lastWipeId: 'w1', confirmSeq: 0, cardCheckpointId: null, personalCascadeWipeIds: [], bundle: { meta: { tombstones: [], age_status: 'unknown' }, events: [] }, remoteQuarantine: [], ...extra });
const anchorWith = (id, keptById, compactedMeta, vEnd = 200, vStart = 0) => ({
  id, ts: ts(-100), kind: 'compacted_checkpoint', subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, memory_version: 0, wipe_epoch: 0,
  payload: { v: 2, original_count: vEnd - vStart, v_start: vStart, v_end: vEnd, kept_indices: Object.values(keptById).sort((a, b) => a - b), kept_index_by_id: keptById, compacted_ids: Object.keys(compactedMeta), compacted_meta: compactedMeta, memory_version_bumps: 0, compacted_count: Object.keys(compactedMeta).length, compacted_at: NOW },
});
const strictlyIncreasing = v => v.every((x, i) => i === 0 || x > v[i - 1]);

test('GA1 · GA15 · CA4: 원격 CAS 승리에도 로컬 wipe_cancelled는 버려지지 않아 취소된 삭제가 되살아나지 않는다', () => {
  const shared = ev('s1', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const req = ev('wr', 2, 'wipe_requested', { finalize_at: ts(5000), target_wipe_epoch: 2 });
  const cancel = ev('wc', 3, 'wipe_cancelled', {});
  const lwc = ev('lwc', 4, 'weekly_confirmed', { confirm_seq: 2, card_checkpoint_id: 'cp-l' });
  const rwc = ev('rwc', 5, 'weekly_confirmed', { confirm_seq: 3, card_checkpoint_id: 'cp-r' });
  const r = mergeMotifCompartments({
    local: side({ events: [shared, req, cancel, lwc], confirmSeq: 2, cardCheckpointId: 'cp-l' }),
    remote: rside({ confirmSeq: 3, cardCheckpointId: 'cp-r', bundle: { meta: {}, events: [shared, req, rwc] } }),
    now: NOW,
  });
  assert.equal(r.cas_winner, 'remote');
  assert.deepEqual(r.dropped_event_ids, ['lwc'], '확인 사건만 버린다');
  assert.ok(r.events.some(e => e.id === 'wc'), 'wipe_cancelled 보존');
  assert.equal(foldLedger(r.events, FOLD).pending_wipe, null, '취소된 삭제 유예가 되살아나지 않는다');
});

test('GA3 · GA32 · CA6: 연쇄 파기 ID [W1, W2]를 한꺼번에 받으면 W1 표식 사본은 보호되지 않고 W2로 제거된다', () => {
  const mk = (id, src, extra) => ({ ...createEvent({ id, ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: src, payload: { slot_key: 'answer_length', value: id } }), ...extra });
  const w1Copy = mk('m-w1', 'p1', { source_personal_wipe_id: 'W1' });
  const w2Copy = mk('m-w2', 'p2', { source_personal_wipe_id: 'W2' });
  for (const latest of [{ latestCascadeId: 'W2' }, {}]) {
    const r = mergeMotifCompartments({
      local: side({ compartmentId: 'company', events: [], personalCascadeWipeIds: [] }),
      remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], ...latest, bundle: { meta: { client_sealed: true }, events: [w1Copy, w2Copy] } }),
      now: NOW,
    });
    assert.deepEqual(r.cascade_purged_event_ids, ['m-w1'], JSON.stringify(latest));
    assert.equal(r.events.find(e => e.id === 'm-w1').payload, null);
    assert.ok(r.tombstones.includes('m-w1'));
    assert.equal(r.events.find(e => e.id === 'm-w2').payload.value, 'm-w2', '최신 W2 표식 사본은 보호');
  }
});

test('GA31 · CA11 · GF1: 시계 역전 로컬 철회는 시각이 영속 보정되어 두 번째 병합에서도 허용 뒤에 남는다', () => {
  const grant = ev('grant', 5, 'consent_updated', { destination_id: 'gemini', destination_consented: true });
  const revoke = ev('revoke', 2, 'consent_updated', { destination_id: 'gemini', destination_consented: false });
  const adult = ev('adult', 0, 'consent_updated', { age_status: 'adult', sensitive_derived_consent: true });
  const r1 = mergeMotifCompartments({ local: side({ events: [adult, revoke] }), remote: rside({ bundle: { meta: {}, events: [adult, grant] } }), now: NOW });
  assert.deepEqual(r1.events.map(e => e.id), ['adult', 'grant', 'revoke']);
  assert.equal(r1.events.find(e => e.id === 'revoke').ts, new Date(Date.parse(ts(5)) + 1).toISOString(), '철회 시각 영속 보정');
  assert.equal(revoke.ts, ts(2), '입력 사건은 바꾸지 않는다(얕은 복사)');
  // 로컬 결과를 올린 뒤(양쪽이 같은 원장) 다시 병합해도 순서 유지
  const r2 = mergeMotifCompartments({ local: side({ events: r1.events }), remote: rside({ bundle: { meta: {}, events: r1.events } }), now: NOW });
  assert.deepEqual(r2.events.map(e => e.id), ['adult', 'grant', 'revoke']);
  assert.equal(foldLedger(r1.events, FOLD).destination_sensitive_consents.gemini.consented, false);
  assert.equal(foldLedger(r2.events, FOLD).destination_sensitive_consents.gemini.consented, false);
});

test('GA4: 시계 역전 로컬 철회 뒤 다시 허용한 동의는 유지된다', () => {
  const grant = ev('grant', 5, 'consent_updated', { destination_id: 'gemini', destination_consented: true });
  const revoke = ev('revoke', 2, 'consent_updated', { destination_id: 'gemini', destination_consented: false });
  const regrant = ev('regrant', 3, 'consent_updated', { destination_id: 'gemini', destination_consented: true });
  const adult = ev('adult', 0, 'consent_updated', { age_status: 'adult', sensitive_derived_consent: true });
  const r = mergeMotifCompartments({ local: side({ events: [adult, revoke, regrant] }), remote: rside({ bundle: { meta: {}, events: [adult, grant] } }), now: NOW });
  assert.deepEqual(r.events.map(e => e.id), ['adult', 'grant', 'revoke', 'regrant']);
  assert.equal(r.events.find(e => e.id === 'revoke').ts, new Date(Date.parse(ts(5)) + 1).toISOString());
  // A3: 고정 shiftMs 미래 점프 없이 최소 단조 배치(허용 + 1ms, + 2ms)
  assert.equal(r.events.find(e => e.id === 'regrant').ts, new Date(Date.parse(ts(5)) + 2).toISOString());
  assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, true, '사용자가 다시 켠 동의 유지');
});

test('GA5: 보존 색인 재배정은 LIS를 고정해 옵션 A 전환이 압축된 성격 피드백 너머로 밀리지 않는다', () => {
  // sel=1, 전환 S=3, (압축된 성격 피드백 D=4), 역전 사건 X=5(시각이 S보다 이름), D 삭제 delD=6
  const anchor = anchorWith('cp', { sel: 1, S: 3, X: 5, delD: 6 }, { D: { kind: 'persona_feedback', index: 4, class: 'deleted' } }, 10);
  const sel = ev('sel', 0, 'category_selected', { category_id: 'work_chief' });
  const X = ev('X', 1, 'card_copied');
  const S = ev('S', 2, 'category_switched', { next_category_id: 'routine_coach', mode: 'A' });
  const delD = ev('delD', 3, 'event_deleted', { target_event_id: 'D' });
  const events = [anchor, sel, X, S, delD].map(e => ({ ...e, wipe_epoch: 0 }));
  const r = mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null, events }), remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events } }), now: NOW });
  assert.deepEqual(r.events.map(e => e.id), ['cp', 'sel', 'X', 'S', 'delD']);
  const map = r.events[0].payload.kept_index_by_id;
  assert.equal(map.sel, 1);
  assert.equal(map.S, 3, 'LIS 안 전환 색인은 움직이지 않는다');
  assert.equal(map.delD, 6);
  assert.ok(map.X > 1 && map.X < 2, `X는 sel 바로 위 빈 구간 ${map.X}`);
  const v = resolveVirtualIndices(r.events);
  assert.ok(strictlyIncreasing(v), v.join(','));
  const state = foldLedger(r.events, FOLD);
  assert.equal(state.persona.pre_switch_checkpoint?.valid, true, '전환 뒤 피드백 삭제는 전환 취소를 막지 않는다');
});

test('GA35: 두 기기가 같은 색인 100을 매긴 사건은 압축 색인을 넘지 않는 빈 구간으로 재배정된다', () => {
  const la = ev('la', 1, 'card_copied');
  const ra = ev('ra', 2, 'card_copied');
  const s = ev('s', 3, 'card_copied');
  const localAnchor = anchorWith('cp-local', { la: 100, s: 102 }, { c1: { kind: 'card_copied', index: 100.5 } }, 200);
  const remoteAnchor = anchorWith('cp-remote', { ra: 100, s: 102 }, {}, 150);
  const r = mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null, events: [localAnchor, la, s] }), remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: [remoteAnchor, ra, s] } }), now: NOW });
  const map = r.events.find(e => e.kind === 'compacted_checkpoint').payload.kept_index_by_id;
  assert.equal(map.la, 100);
  assert.equal(map.s, 102);
  assert.ok(map.ra > 100 && map.ra < 100.5, `압축 색인 100.5를 넘지 않는다 ${map.ra}`);
  assert.ok(strictlyIncreasing(resolveVirtualIndices(r.events)));
});

test('GA5 보강: 첫 보존 사건보다 앞에 놓인 역전 사건이 v_start보다 작으면 v_start를 낮춘다', () => {
  const anchor = anchorWith('cp', { a: 10, b: 11 }, {}, 20, 10);
  const a = ev('a', 2, 'card_copied');
  const b = ev('b', 1, 'card_copied');
  const r = mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null, events: [anchor, a, b] }), remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: [anchor, a, b] } }), now: NOW });
  const p = r.events[0].payload;
  assert.deepEqual(r.events.map(e => e.id), ['cp', 'b', 'a']);
  assert.ok(p.kept_index_by_id.b < 10 && p.kept_index_by_id.a === 10, JSON.stringify(p.kept_index_by_id));
  assert.ok(p.v_start <= p.kept_index_by_id.b, `v_start ${p.v_start}`);
  const v = resolveVirtualIndices(r.events);
  assert.ok(v[0] <= v[1] && strictlyIncreasing(v.slice(1)), v.join(','));
});

test('GA33: payload가 null인 원격 CAS 사건은 살아 있는 분기 사건으로 세지 않는다', () => {
  const shared = ev('s1', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const lwc = ev('lwc', 2, 'weekly_confirmed', { confirm_seq: 3, card_checkpoint_id: 'cp-local' });
  const nullRemote = { ...ev('rwc', 3, 'weekly_confirmed', { confirm_seq: 2 }), payload: null };
  const r = mergeMotifCompartments({ local: side({ events: [shared, lwc], confirmSeq: 3, cardCheckpointId: 'cp-local' }), remote: rside({ confirmSeq: 2, bundle: { meta: {}, events: [shared, nullRemote] } }) });
  assert.equal(r.cas_forked, false);
  assert.equal(r.cas_winner, 'local');
  assert.ok(r.events.some(e => e.id === 'lwc'));
});

test('CA5: 파기된 칸에서 wipe_epoch 없는 사건과 원격 검역소 제안은 wipe_header 뒤에 놓여 살아남는다', () => {
  const old = { ...ev('old', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' }), wipe_epoch: 0 };
  const header = { id: 'wipe-header-2', ts: ts(10), kind: 'wipe_header', subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, memory_version: 0, wipe_epoch: 2, purged: true, payload: {} };
  const noEpoch = ev('noepoch', 20, 'core_declared', { slot_key: 'answer_length', value: '길게' });
  delete noEpoch.wipe_epoch;
  const r = mergeMotifCompartments({
    local: side({ wipeEpoch: 2, last_wipe_id: 'w2', events: [old, header, noEpoch] }),
    remote: rside({ wipeEpoch: 2, lastWipeId: 'w2', bundle: { meta: {}, events: [old, header] }, remoteQuarantine: [{ id: 'q1', slot_key: 'tone', claim: '부드럽게', created_at: ts(30) }] }),
    now: NOW,
  });
  assert.deepEqual(r.events.map(e => e.id), ['old', 'wipe-header-2', 'noepoch', 'rq-q1']);
  assert.equal(r.events.find(e => e.id === 'rq-q1').wipe_epoch, 2);
  const state = foldLedger(r.events, FOLD);
  assert.equal(state.universal_core.answer_length?.value, '길게', '파기 뒤 사건이 헤더 앞으로 접히지 않는다');
  assert.ok(state.quarantine.some(q => q.proposal_id === 'q1' || q.id === 'q1' || q.claim === '부드럽게'), JSON.stringify(state.quarantine));
});

test('GA34: v_start와 첫 보존 색인이 같을 때 그 앞 미등록 사건은 첫 보존 색인보다 엄격히 작다', () => {
  const list = [anchorWith('cp', { a: 10, b: 11 }, {}, 20, 10), ev('x1', 1, 'card_copied'), ev('x2', 2, 'card_copied'), ev('a', 3, 'card_copied'), ev('b', 4, 'card_copied')];
  const v = resolveVirtualIndices(list);
  assert.equal(v[3], 10);
  assert.ok(v[1] < v[2] && v[2] < 10 && v[1] > 9, v.join(','));
  assert.ok(strictlyIncreasing(v.slice(1)), v.join(','));
});

test('CA2: 순서 어긋난 옛 원장(뒤 보존 색인이 더 작음)에서도 끼어든 사건이 v_end · 다른 보존 색인과 겹치지 않는다', () => {
  // b(11)가 a(15)보다 뒤에 놓인 옛 원장 + 그 사이와 꼬리에 미등록 사건
  const list = [anchorWith('cp', { a: 15, b: 11, c: 16 }, {}, 16), ev('a', 1, 'card_copied'), ev('x1', 2, 'card_copied'), ev('b', 3, 'card_copied'), ev('x2', 4, 'card_copied'), ev('c', 5, 'card_copied')];
  const v = resolveVirtualIndices(list);
  assert.ok(v[2] > 15 && v[2] < 16, `x1 ${v.join(',')}`);
  assert.ok(v[4] > 11 && v[4] < 12, `x2 ${v.join(',')}`);
  const kept = new Set([15, 11, 16]);
  assert.ok(!kept.has(v[2]) && !kept.has(v[4]));
  // GE7: 꼬리 미등록 사건은 마지막 보존 사건 c 뒤에 놓인다
  const withTail = [...list, ev('x3', 6, 'card_copied')];
  const vt = resolveVirtualIndices(withTail);
  assert.equal(vt[5], 16, 'c');
  assert.ok(vt[6] > vt[5], `꼬리 x3 ${vt.join(',')}`);
});

// ── 2단계 코어 패키지 전수 지적(GA1 · A5 · B1 · GB1~GB4 · B2 · B3 · B4 · GB6) 회귀 시험 ──

const cside = (events, extra = {}) => side({ wipeEpoch: 0, last_wipe_id: null, events, ...extra });
const crside = (events, extra = {}) => rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events }, ...extra });

test('GA1: 기본 압축 뒤 다른 기기 전환이 병합되어도 압축된 전환 뒤 성격 피드백보다 앞에 놓여 전환 취소가 성공한다', () => {
  const common = [ev('sel', 0, 'category_selected', { category_id: 'work_chief' })];
  for (let i = 1; i <= 3900; i++) common.push(ev(`cc${i}`, i, 'card_copied'));
  // 기기 B(오프라인): 전환 S(3950분)
  const S = ev('S', 3950, 'category_switched', { next_category_id: 'routine_coach', mode: 'A' });
  // 기기 A: S보다 늦은 성격 피드백 D(3960분) → 이후 브리프 350건 → D 삭제(최근 300건 안)
  const A = [...common, ev('D', 3960, 'persona_feedback', { axis: 'warmth', direction: 'up', scope: 'work' })];
  for (let i = 0; i < 350; i++) A.push(ev(`bd${i}`, 3970 + i, 'brief_delivered', { host_id: 'claude' }));
  A.push(ev('delD', 4400, 'event_deleted', { target_event_id: 'D' }));
  const B = [...common, S];
  const at = ts(4500);
  const compacted = compactLedgerEvents(A, { subject_id: 'u1', compartment_id: 'personal' }, { now: at });
  assert.equal(compacted.compacted, true, '기본 설정(4,000건 초과)에서 압축');
  assert.ok(compacted.events[0].payload.compacted_meta.D, 'D는 압축 앵커에 흡수');
  for (const [label, localEvents] of [['압축 전', A], ['압축 후', compacted.events]]) {
    const m = mergeMotifCompartments({ local: cside(localEvents), remote: crside(B), now: at });
    const state = foldLedger(m.events, { ...FOLD, now: at });
    const snap = state.persona.pre_switch_checkpoint;
    assert.equal(snap?.valid, true, `${label}: 전환 뒤 피드백 삭제는 복원 지점을 무효화하지 않는다`);
    const res = cancelCategorySwitch(state.persona, { subjectId: 'u1', compartmentId: 'personal', wipeEpoch: state.wipe_epoch, confirmSeq: state.persona.confirm_seq, switchId: snap.switch_id, now: at });
    assert.equal(res.ok, true, `${label}: ${res.code}`);
    const v = resolveVirtualIndices(m.events);
    const sIdx = v[m.events.findIndex(e => e.id === 'S')];
    if (label === '압축 후') assert.ok(sIdx < compacted.events[0].payload.compacted_meta.D.index, `S ${sIdx}는 압축된 D보다 앞`);
    assert.ok(strictlyIncreasing(v.slice(1)), label);
  }
});

test('A5: 첫 보존 사건 앞 소수 색인은 앞 블록 마지막 색인보다 작아지지 않는다', () => {
  const cp1 = anchorWith('cp1', { k1: 10.7 }, {}, 11, 10);
  const cp2 = anchorWith('cp2', { a: 11 }, {}, 12, 11);
  const list = [cp1, ev('k1', 1, 'card_copied'), cp2, ev('x', 2, 'card_copied'), ev('a', 3, 'card_copied')];
  const v = resolveVirtualIndices(list);
  assert.equal(v[1], 10.7);
  assert.equal(v[4], 11);
  assert.ok(v[3] > v[1] && v[3] < v[4], `out[i-1] < x < rawNext: ${v.join(',')}`);
  assert.ok(v[2] <= v[3], `앵커 색인도 단조: ${v.join(',')}`);
});

test('B1 · GA4 · GF1: 원격 최종 철회가 로컬 재허용보다 늦으면 고정 shiftMs로 재허용을 밀어 올리지 않고 철회가 유지된다', () => {
  const base = Date.parse('2026-12-07T10:00:00.000Z');
  const at = m => new Date(base + m * 60_000).toISOString();
  const cev = (id, m, consented) => createEvent({ id, ts: at(m), kind: 'consent_updated', subject_id: 'u1', payload: { destination_id: 'gemini', destination_consented: consented } });
  const adult = ev('adult', 0, 'consent_updated', { age_status: 'adult', sensitive_derived_consent: true });
  // B1: 기기 A(오프라인) 10:00 철회 → 10:10 재허용 / 기기 B(서버) 10:05 허용 → 10:12 최종 철회
  const r = mergeMotifCompartments({
    local: side({ events: [adult, cev('a-revoke', 0, false), cev('a-regrant', 10, true)] }),
    remote: rside({ bundle: { meta: {}, events: [adult, cev('b-grant', 5, true), cev('b-revoke', 12, false)] } }),
    now: NOW,
  });
  assert.equal(r.events.at(-1).id, 'b-revoke', r.events.map(e => `${e.id}@${e.ts}`).join(','));
  assert.ok(Date.parse(r.events.find(e => e.id === 'a-regrant').ts) < Date.parse(at(12)), '재허용이 원격 최종 철회를 넘지 않는다');
  assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, false, '최신 원격 철회 유지');
  const again = mergeMotifCompartments({ local: side({ events: r.events }), remote: rside({ bundle: { meta: {}, events: r.events } }), now: NOW });
  assert.equal(foldLedger(again.events, FOLD).destination_sensitive_consents.gemini.consented, false, '두 번째 병합에서도 철회');
  // GA4: 09:02 철회 → 09:03 재허용 vs 09:05 허용 → 재허용 유지
  const g = mergeMotifCompartments({
    local: side({ events: [adult, ev('revoke', 2, 'consent_updated', { destination_id: 'gemini', destination_consented: false }), ev('regrant', 3, 'consent_updated', { destination_id: 'gemini', destination_consented: true })] }),
    remote: rside({ bundle: { meta: {}, events: [adult, ev('grant', 5, 'consent_updated', { destination_id: 'gemini', destination_consented: true })] } }),
    now: NOW,
  });
  assert.deepEqual(g.events.map(e => e.id), ['adult', 'grant', 'revoke', 'regrant']);
  assert.equal(foldLedger(g.events, FOLD).destination_sensitive_consents.gemini.consented, true);
  // GF1: 09:02 철회 vs 09:05 허용 → 철회 영속 유지
  const f = mergeMotifCompartments({
    local: side({ events: [adult, ev('revoke', 2, 'consent_updated', { destination_id: 'gemini', destination_consented: false })] }),
    remote: rside({ bundle: { meta: {}, events: [adult, ev('grant', 5, 'consent_updated', { destination_id: 'gemini', destination_consented: true })] } }),
    now: NOW,
  });
  assert.deepEqual(f.events.map(e => e.id), ['adult', 'grant', 'revoke']);
  const f2 = mergeMotifCompartments({ local: side({ events: f.events }), remote: rside({ bundle: { meta: {}, events: f.events } }), now: NOW });
  assert.equal(foldLedger(f2.events, FOLD).destination_sensitive_consents.gemini.consented, false);
});

test('GB1: 취소된 삭제 유예의 미확정 에포크 1 허용은 확정 에포크 0의 더 최신 철회 뒤로 정렬되지 않는다', () => {
  const adult = { ...ev('adult', 0, 'consent_updated', { age_status: 'adult' }), wipe_epoch: 0 };
  const req = { ...ev('wr', 1, 'wipe_requested', { finalize_at: ts(5000), target_wipe_epoch: 1 }), wipe_epoch: 0 };
  const cancel = { ...ev('wc', 2, 'wipe_cancelled', {}), wipe_epoch: 1 };
  const grant = { ...ev('grant', 10, 'consent_updated', { sensitive_derived_consent: true }), wipe_epoch: 1 }; // 미확정 에포크 잔여
  const revoke = { ...ev('revoke', 20, 'consent_updated', { sensitive_derived_consent: false }), wipe_epoch: 0 };
  const shared = [adult, req, cancel, grant];
  const r = mergeMotifCompartments({ local: cside([...shared, revoke]), remote: crside(shared), now: NOW });
  const ids = r.events.map(e => e.id);
  assert.ok(ids.indexOf('revoke') > ids.indexOf('grant'), ids.join(','));
  assert.equal(foldLedger(r.events, FOLD).sensitive_derived_consent, false, '최신 철회 유지');
});

const mirror = (id, src, n, extra = {}) => ({ ...createEvent({ id, ts: ts(n), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: src, payload: { slot_key: 'answer_length', value: id } }), ...extra });
const companyOwn = createEvent({ id: 'c1', ts: ts(0), kind: 'core_declared', subject_id: 'u1', compartment_id: 'company', payload: { slot_key: 'recurring_tasks', value: '주간 보고' } });

test('GB2: 연쇄 파기 ID를 이미 기록한 기기가 봉인 회사 칸을 다음 회차에 열어도 표식 없는 옛 사본을 검사해 지운다', () => {
  const old = mirror('m-old', 'p1', 1);
  const fresh = mirror('m-new', 'p2', 3, { source_personal_wipe_id: 'W1' });
  const r = mergeMotifCompartments({
    local: side({ compartmentId: 'company', events: [companyOwn, old], personalCascadeWipeIds: ['W1'] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1'], bundle: { meta: { client_sealed: true }, events: [companyOwn, old, fresh] } }),
    now: NOW,
  });
  assert.deepEqual(r.new_personal_cascade_wipe_ids, []);
  assert.deepEqual(r.cascade_purged_event_ids, ['m-old']);
  assert.equal(r.events.find(e => e.id === 'm-old').payload, null);
  assert.equal(r.events.find(e => e.id === 'm-new').payload.value, 'm-new');
  // 이미 톰스톤된 사본은 중복 처리하지 않는다
  const again = mergeMotifCompartments({ local: side({ compartmentId: 'company', events: r.events, tombstones: r.tombstones, personalCascadeWipeIds: ['W1'] }), remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1'], bundle: { meta: {}, events: r.events } }), now: NOW });
  assert.deepEqual(again.cascade_purged_event_ids, []);
});

test('GB3: 확정 파기 W1 뒤에는 미확정 에포크 표식(source_personal_wipe_epoch 1)만 단 옛 사본이 살아남지 않는다', () => {
  const cancelledMark = mirror('m-cancelled', 'p1', 1, { source_personal_wipe_epoch: 1 });
  const fresh = mirror('m-w1', 'p2', 3, { source_personal_wipe_epoch: 1, source_personal_wipe_id: 'W1' });
  const r = mergeMotifCompartments({
    local: side({ compartmentId: 'company', events: [companyOwn] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1'], latestCascadeId: 'W1', personalWipeEpoch: 1, bundle: { meta: { client_sealed: true }, events: [companyOwn, cancelledMark, fresh] } }),
    now: NOW,
  });
  assert.deepEqual(r.cascade_purged_event_ids, ['m-cancelled']);
  assert.equal(r.events.find(e => e.id === 'm-w1').payload.value, 'm-w1');
});

test('GB4 · B2: 로컬이 최신 파기 W1 적용 뒤 새로 만든 정상 사본은 로컬 전용이어도 보존되고, 옛 파기 ID 사본만 지운다', () => {
  const localFresh = mirror('m-local-w2', 'p2', 3, { source_personal_wipe_id: 'W2' });
  const localOld = mirror('m-local-w1', 'p1', 2, { source_personal_wipe_id: 'W1' });
  const r = mergeMotifCompartments({
    local: side({ compartmentId: 'company', events: [companyOwn, localOld, localFresh], personalCascadeWipeIds: ['W1'] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: 'W2', bundle: { meta: {}, events: [companyOwn] } }),
    now: NOW,
  });
  assert.deepEqual(r.cascade_purged_event_ids, ['m-local-w1']);
  assert.equal(r.events.find(e => e.id === 'm-local-w2').payload.value, 'm-local-w2', '로컬 최신 표식 사본 보존');
  assert.ok(!r.tombstones.includes('m-local-w2'));
});

test('B3: 보존 색인 재배정은 앵커 v_end를 경계로 삼아 v_end 이상으로 넘어가지 않는다', () => {
  const anchor = anchorWith('cp', { a: 3, b: 9.5, c: 2 }, {}, 10, 0);
  const events = [anchor, ev('a', 1, 'card_copied'), ev('b', 2, 'card_copied'), ev('c', 3, 'card_copied'), ev('tail', 4, 'card_copied')].map(e => ({ ...e, wipe_epoch: 0 }));
  const r = mergeMotifCompartments({ local: cside(events), remote: crside(events), now: NOW });
  const map = r.events[0].payload.kept_index_by_id;
  assert.equal(map.a, 3);
  assert.equal(map.b, 9.5);
  assert.ok(map.c > 9.5 && map.c < 10, `c ${map.c}는 v_end(10) 미만`);
  assert.ok(strictlyIncreasing(resolveVirtualIndices(r.events).slice(1)));
});

test('B4: 병합 meta는 wipe_epoch · last_wipe_id와 병합 원장의 최신 동의 상태를 반영한다(구판 L.meta에 덮이지 않음)', () => {
  const adult = ev('adult', 0, 'consent_updated', { age_status: 'adult', sensitive_derived_consent: true, destination_id: 'gemini', destination_consented: true });
  const revoke = ev('revoke', 10, 'consent_updated', { sensitive_derived_consent: false, destination_id: 'gemini', destination_consented: false });
  const r = mergeMotifCompartments({
    local: side({ events: [adult], meta: { wipe_epoch: 0, last_wipe_id: 'old', sensitive_derived_consent: true, destination_sensitive_consents: { gemini: { consented: true } } } }),
    remote: rside({ bundle: { meta: {}, events: [adult, revoke] } }),
    now: NOW,
  });
  assert.equal(r.meta.wipe_epoch, 1);
  assert.equal(r.meta.last_wipe_id, 'w1');
  assert.equal(r.meta.sensitive_derived_consent, false);
  assert.equal(r.meta.destination_sensitive_consents.gemini.consented, false);
});

test('GB6: 건수 상한 초과가 아닌데 압축 후보가 오히려 UTF-8 바이트를 늘리면 압축을 거부한다', () => {
  const list = [ev('c0', 0, 'card_copied'), ev('c1', 1, 'card_copied'), ev('c2', 1, 'card_copied')];
  for (let i = 0; i < 300; i++) list.push(ev(`keep-${i}-${'x'.repeat(20)}`, 2 + i, 'core_declared', { slot_key: 'answer_length', value: 'v' }));
  const r = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' }, { force: true, keepRecent: 0, now: NOW });
  assert.equal(r.compacted, false, r.reason);
  assert.equal(r.reason, 'compaction_grows_bytes');
  assert.equal(r.events, list);
  assert.ok(utf8JsonBytes(r.events) === utf8JsonBytes(list));
});

// ── r3 최종(motif-p2-core-pkg-final-r2) 지적 A1 · A5 · GA3 · GA11 회귀 시험 ──

test('A1 · GA3: 소형 앵커 — 압축 피드백 D1(8, 3940분) 뒤 · 흡수 사건 D2(9, 3960분) 앞 전환 S(3950분)는 8 < S < 9를 받는다', () => {
  const meta = {};
  for (let i = 2; i <= 7; i++) meta[`cc${i}`] = { kind: 'card_copied', index: i, ts: ts(3890 + i) };
  meta.D1 = { kind: 'persona_feedback', index: 8, ts: ts(3940) };
  meta.D2 = { kind: 'persona_feedback', index: 9, ts: ts(3960) };
  const anchor = anchorWith('cp', { sel: 0, keep1: 1 }, meta, 10, 0);
  const sel = ev('sel', 0, 'category_selected', { category_id: 'work_chief' });
  const keep1 = ev('keep1', 1, 'card_copied');
  const S = ev('S', 3950, 'category_switched', { next_category_id: 'routine_coach', mode: 'A' });
  const list = [anchor, sel, keep1, S];
  const v = resolveVirtualIndices(list);
  assert.ok(v[3] > 8 && v[3] < 9, `8 < S < 9: ${v.join(',')}`);
  assert.ok(strictlyIncreasing(v.slice(1)), v.join(','));
  const at = ts(4500);
  const fold = extra => foldLedger([...list, ...extra], { ...FOLD, now: at }).persona.pre_switch_checkpoint;
  assert.equal(fold([]).valid, true);
  assert.equal(fold([ev('delD1', 4400, 'event_deleted', { target_event_id: 'D1' })]).valid, false, 'D1(전환 앞) 삭제는 복원 지점 무효화');
  assert.equal(fold([ev('delD2', 4400, 'event_deleted', { target_event_id: 'D2' })]).valid, true, 'D2(전환 뒤) 삭제는 유지');
  // 꼬리 여러 사건: 같은 (lo, up) 구간 공유 사건은 함께 나누고, 다른 구간은 따로 — 언제나 엄격 단조 증가
  const many = [anchor, sel, keep1, ev('x1', 3893, 'card_copied'), ev('x2', 3945, 'card_copied'), S, ev('x3', 3970, 'card_copied')];
  const vm = resolveVirtualIndices(many);
  assert.ok(strictlyIncreasing(vm.slice(1)), vm.join(','));
  assert.ok(vm[3] > 3 && vm[3] < 4, `x1(3893분)은 cc3(3893분) 뒤 cc4 앞: ${vm.join(',')}`);
  assert.ok(vm[4] > 8 && vm[5] > vm[4] && vm[5] < 9, vm.join(','));
  assert.equal(vm[6], 10, '늦은 꼬리는 v_end부터');
});

test('A1 · GA3: 기본 압축(4,000건 초과) — 압축 피드백 D1 뒤 · 흡수 사건 D2 앞 다른 기기 전환 S는 D1 삭제에만 무효화된다', () => {
  const common = [ev('sel', 0, 'category_selected', { category_id: 'work_chief' })];
  for (let i = 1; i <= 3900; i++) common.push(ev(`cc${i}`, i, 'card_copied'));
  const S = ev('S', 3950, 'category_switched', { next_category_id: 'routine_coach', mode: 'A' });
  const A = [...common, ev('D1', 3940, 'persona_feedback', { axis: 'warmth', direction: 'up', scope: 'work' }), ev('D2', 3960, 'persona_feedback', { axis: 'humor', direction: 'down', scope: 'work' })];
  for (let i = 0; i < 350; i++) A.push(ev(`bd${i}`, 3970 + i, 'brief_delivered', { host_id: 'claude' }));
  const at = ts(4500);
  for (const [target, expected] of [['D1', false], ['D2', true]]) {
    const local = [...A, ev(`del${target}`, 4400, 'event_deleted', { target_event_id: target })];
    const compacted = compactLedgerEvents(local, { subject_id: 'u1', compartment_id: 'personal' }, { now: at });
    assert.equal(compacted.compacted, true);
    const pl = compacted.events[0].payload;
    assert.ok(pl.compacted_meta[target], `삭제된 ${target}는 압축 앵커에 흡수`);
    const idxOf = id => (pl.compacted_meta[id] ? pl.compacted_meta[id].index : pl.kept_index_by_id[id]);
    const meta = { D1: { index: idxOf('D1') }, D2: { index: idxOf('D2') } };
    assert.ok(Number.isFinite(meta.D1.index) && Number.isFinite(meta.D2.index) && meta.D1.index < meta.D2.index);
    for (const [label, localEvents] of [['압축 전', local], ['압축 후', compacted.events]]) {
      const m = mergeMotifCompartments({ local: cside(localEvents), remote: crside([...common, S]), now: at });
      const v = resolveVirtualIndices(m.events);
      const sIdx = v[m.events.findIndex(e => e.id === 'S')];
      if (label === '압축 후') assert.ok(sIdx > meta.D1.index && sIdx < meta.D2.index, `${meta.D1.index} < S ${sIdx} < ${meta.D2.index}`);
      assert.ok(strictlyIncreasing(v.slice(1)), label);
      const snap = foldLedger(m.events, { ...FOLD, now: at }).persona.pre_switch_checkpoint;
      assert.equal(snap?.valid, expected, `${label}: ${target} 삭제 → valid ${expected}`);
    }
  }
});

test('A1 · GA11: 보존 사건 사이 구간도 compacted_meta 시각으로 (5, 8) 안에 둔다', () => {
  const anchor = anchorWith('cp', { a: 1, b: 10 }, { m5: { kind: 'card_copied', index: 5, ts: ts(100) }, m8: { kind: 'card_copied', index: 8, ts: ts(200) } }, 12, 0);
  const list = [anchor, ev('a', 1, 'card_copied'), ev('x', 150, 'card_copied'), ev('b', 300, 'card_copied')];
  const v = resolveVirtualIndices(list);
  assert.ok(v[2] > 5 && v[2] < 8, v.join(','));
  assert.deepEqual([v[1], v[3]], [1, 10]);
  assert.ok(strictlyIncreasing(v), v.join(','));
});

// ── r3 최종 지적 A2 · A3 · A4 · GA1 · GA2 · GA9 · GA10 회귀 시험 ──

const at10 = m => new Date(Date.parse('2026-12-07T10:00:00.000Z') + m * 60_000).toISOString();
const cons = (id, m, payload) => createEvent({ id, ts: at10(m), kind: 'consent_updated', subject_id: 'u1', payload });
const adultEv = ev('adult', 0, 'consent_updated', { age_status: 'adult' });

test('A3: 원격 허용만 있을 때(upperBound 없음) 로컬 철회 · 재허용은 고정 shiftMs로 미래 점프하지 않는다', () => {
  const grant = cons('g', 5, { destination_id: 'gemini', destination_consented: true });
  const adultEv = ev('adult', 0, 'consent_updated', { age_status: 'adult', sensitive_derived_consent: true });
  const r = mergeMotifCompartments({
    local: side({ events: [adultEv, cons('rv', 0, { destination_id: 'gemini', destination_consented: false }), cons('rg', 10, { destination_id: 'gemini', destination_consented: true })] }),
    remote: rside({ bundle: { meta: {}, events: [adultEv, grant] } }),
    now: NOW,
  });
  const byId = id => r.events.find(e => e.id === id);
  assert.equal(byId('rv').ts, '2026-12-07T10:05:00.001Z');
  assert.equal(byId('rg').ts, at10(10), '나중 재허용은 원래 시각 그대로');
  assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, true);
  // 로컬 철회 00:00 · 재허용 00:05(오프라인 기기 시계) → 10:05:00.001 · 10:05:00.002로만 이동
  const early = mergeMotifCompartments({
    local: side({ events: [adultEv, cons('rv', -600, { destination_id: 'gemini', destination_consented: false }), cons('rg', -595, { destination_id: 'gemini', destination_consented: true })] }),
    remote: rside({ bundle: { meta: {}, events: [adultEv, grant] } }),
    now: NOW,
  });
  assert.equal(early.events.find(e => e.id === 'rv').ts, '2026-12-07T10:05:00.001Z');
  assert.equal(early.events.find(e => e.id === 'rg').ts, '2026-12-07T10:05:00.002Z', '10시간 미래 점프 없음');
  assert.equal(foldLedger(early.events, FOLD).destination_sensitive_consents.gemini.consented, true);
});

test('GA1: 다중 대상 로컬 사건은 이미 원격 허용보다 늦으면 과거로 당겨지지 않아 원격 민감 재허용 뒤 민감 철회가 이긴다', () => {
  const remote = [adultEv,
    cons('r-sens', -10, { sensitive_derived_consent: true }),
    cons('r-dest', 5, { destination_id: 'gemini', destination_consented: true }),
    cons('r-sens2', 8, { sensitive_derived_consent: true }),
    cons('r-dest-rv', 12, { destination_id: 'gemini', destination_consented: false })];
  const local = [adultEv,
    cons('l-dest-rv', 0, { destination_id: 'gemini', destination_consented: false }),
    cons('l-mix', 10, { destination_id: 'gemini', destination_consented: true, sensitive_derived_consent: false })];
  const r = mergeMotifCompartments({ local: side({ events: local }), remote: rside({ bundle: { meta: {}, events: remote } }), now: NOW });
  const f = foldLedger(r.events, FOLD);
  assert.equal(f.destination_sensitive_consents.gemini.consented, false, r.events.map(e => `${e.id}@${e.ts}`).join(','));
  assert.equal(f.sensitive_derived_consent, false);
  assert.equal(r.events.find(e => e.id === 'l-mix').ts, at10(10), '이미 늦은 사건은 그대로');
  const again = mergeMotifCompartments({ local: side({ events: r.events }), remote: rside({ bundle: { meta: {}, events: r.events } }), now: NOW });
  assert.deepEqual(again.events.map(e => `${e.id}@${e.ts}`), r.events.map(e => `${e.id}@${e.ts}`), '두 번째 병합 멱등');
});

test('GA9: 한 사건의 { 목적지 철회, 민감 허용 } 가운데 시각 보정된 목적지만 떼어 내 민감 허용은 원래 시각을 지킨다', () => {
  const remote = [adultEv, cons('r-sens-rv', 3, { sensitive_derived_consent: false }), cons('r-dest', 5, { destination_id: 'gemini', destination_consented: true })];
  const local = [adultEv, cons('l-mix', 0, { destination_id: 'gemini', destination_consented: false, sensitive_derived_consent: true })];
  const r = mergeMotifCompartments({ local: side({ events: local }), remote: rside({ bundle: { meta: {}, events: remote } }), now: NOW });
  const f = foldLedger(r.events, FOLD);
  assert.equal(f.destination_sensitive_consents.gemini.consented, false, r.events.map(e => `${e.id}@${e.ts}`).join(','));
  assert.equal(f.sensitive_derived_consent, false);
  const orig = r.events.find(e => e.id === 'l-mix');
  const split = r.events.find(e => e.id === 'l-mix::consent:dest:gemini');
  assert.equal(orig.ts, at10(0));
  assert.deepEqual(orig.payload, { sensitive_derived_consent: true });
  assert.equal(split.ts, '2026-12-07T10:05:00.001Z');
  assert.deepEqual(split.payload, { destination_id: 'gemini', destination_consented: false });
  const again = mergeMotifCompartments({ local: side({ events: r.events }), remote: rside({ bundle: { meta: {}, events: r.events } }), now: NOW });
  assert.deepEqual(again.events.map(e => `${e.id}@${e.ts}`), r.events.map(e => `${e.id}@${e.ts}`), '두 번째 병합 멱등');
  // age_status와 함께 든 단일 대상 철회도 대상만 떼어 낸다
  const r2 = mergeMotifCompartments({
    local: side({ events: [cons('l-age', 0, { age_status: 'adult', destination_id: 'gemini', destination_consented: false })] }),
    remote: rside({ bundle: { meta: {}, events: [adultEv, cons('r-dest', 5, { destination_id: 'gemini', destination_consented: true })] } }),
    now: NOW,
  });
  assert.equal(r2.events.find(e => e.id === 'l-age').ts, at10(0));
  assert.deepEqual(r2.events.find(e => e.id === 'l-age').payload, { age_status: 'adult' });
  assert.ok(r2.events.find(e => e.id === 'l-age::consent:dest:gemini'));
});

test('GA1 극단: 원격 허용과 원격 철회 사이 빈 슬롯이 없으면 로컬 허용은 upperBound 이상으로 밀리지 않는다', () => {
  const g = createEvent({ id: 'g', ts: '2026-12-07T10:05:00.000Z', kind: 'consent_updated', subject_id: 'u1', payload: { destination_id: 'gemini', destination_consented: true } });
  const rv = createEvent({ id: 'rv', ts: '2026-12-07T10:05:00.001Z', kind: 'consent_updated', subject_id: 'u1', payload: { destination_id: 'gemini', destination_consented: false } });
  const r = mergeMotifCompartments({
    local: side({ events: [adultEv, cons('l-rv', 0, { destination_id: 'gemini', destination_consented: false }), cons('l-rg', 1, { destination_id: 'gemini', destination_consented: true })] }),
    remote: rside({ bundle: { meta: {}, events: [adultEv, g, rv] } }),
    now: NOW,
  });
  assert.ok(Date.parse(r.events.find(e => e.id === 'l-rg').ts) < Date.parse(rv.ts));
  assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, false);
});

test('A4 · GA2 · GA10: 연쇄 파기 ID는 원격 확정 순서를 앞세우고, 최신 ID는 상대가 모르는 ID를 가진 쪽을 따른다', () => {
  const run = (localIds, remoteIds, extraL = {}, extraR = {}) => mergeMotifCompartments({
    local: side({ compartmentId: 'company', personalCascadeWipeIds: localIds, ...extraL }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: remoteIds, ...extraR }),
    now: NOW,
  });
  assert.deepEqual(run(['W2'], ['W1', 'W2']).personalCascadeWipeIds, ['W1', 'W2']);
  // L=[W1] · latest W1, R=[W1, W2] · latest 없음 → W2 표식 사본만 보호
  const w1Copy = { ...createEvent({ id: 'c1', ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p1', payload: { slot_key: 'tone', value: 'W1' } }), source_personal_wipe_id: 'W1' };
  const w2Copy = { ...createEvent({ id: 'c2', ts: ts(2), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p2', payload: { slot_key: 'tone', value: 'W2' } }), source_personal_wipe_id: 'W2' };
  const r = mergeMotifCompartments({
    local: side({ compartmentId: 'company', personalCascadeWipeIds: ['W1'], latestCascadeId: 'W1', events: [] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: null, bundle: { meta: {}, events: [w1Copy, w2Copy] } }),
    now: NOW,
  });
  assert.deepEqual(r.cascade_purged_event_ids, ['c1'], '옛 W1이 아니라 W2가 최신');
  // 로컬만 새 ID를 가지면 로컬 최신 ID
  const r2 = mergeMotifCompartments({
    local: side({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: 'W2', events: [w1Copy, w2Copy] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1'], latestCascadeId: 'W1', bundle: { meta: {}, events: [] } }),
    now: NOW,
  });
  assert.deepEqual(r2.cascade_purged_event_ids, ['c1']);
});

test('A2: 병합 meta.last_wipe_id는 더 높은 wipe_epoch 쪽 ID를 따른다(같은 에포크면 원격 우선)', () => {
  const r = mergeMotifCompartments({ local: side({ wipeEpoch: 1, last_wipe_id: 'w1' }), remote: rside({ wipeEpoch: 1, lastWipeId: 'w1' }), now: NOW });
  assert.equal(r.meta.last_wipe_id, 'w1');
  assert.equal(r.lastWipeId, 'w1');
  assert.equal(r.meta.wipe_epoch, 1);
});

// ── r4 최종 마감 GA1 · GA6 · GA7 · GA9 · GA2 · GA3 · A1 회귀 시험 ──

test('r4 GA1 · GA6 · GA7 · GA9: 연쇄 파기 이력이 앞뒤로 겹치면 DAG 위상 정렬로 합쳐 유일한 싱크(W3)가 최신', () => {
  const copy = (id, wid) => ({ ...createEvent({ id, ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: `p-${id}`, payload: { slot_key: 'tone', value: wid } }), source_personal_wipe_id: wid });
  const w2Copy = copy('c-w2', 'W2');
  const w3Copy = copy('c-w3', 'W3');
  const cases = [
    { L: ['W2', 'W3'], Llatest: 'W3', R: ['W1', 'W2'], Rlatest: null },
    { L: ['W1', 'W2'], Llatest: 'W2', R: ['W2', 'W3'], Rlatest: null },
    { L: ['W1', 'W2'], Llatest: null, R: ['W2', 'W3'], Rlatest: 'W3' },
  ];
  for (const c of cases) {
    const r = mergeMotifCompartments({
      local: side({ compartmentId: 'company', personalCascadeWipeIds: c.L, latestCascadeId: c.Llatest, personalWipeEpoch: 2, events: [w2Copy] }),
      remote: rside({ compartmentId: 'company', personalCascadeWipeIds: c.R, latestCascadeId: c.Rlatest, personalWipeEpoch: 2, bundle: { meta: {}, events: [w2Copy, w3Copy] } }),
      now: NOW,
    });
    const label = JSON.stringify(c);
    assert.deepEqual(r.meta.personal_cascade_wipe_ids, ['W1', 'W2', 'W3'], label);
    assert.deepEqual(r.personalCascadeWipeIds, ['W1', 'W2', 'W3'], label);
    assert.deepEqual(r.cascade_purged_event_ids, ['c-w2'], `${label}: 옛 W2 사본만 톰스톤`);
    assert.equal(r.events.find(e => e.id === 'c-w3').payload.value, 'W3', `${label}: W3 표식 정상 사본 보존`);
    assert.equal(r.events.find(e => e.id === 'c-w2').payload, null, `${label}: W2 표식 옛 사본 제거`);
    assert.ok(r.meta.tombstones.includes('c-w2'), label);
  }
  // 앞선 예시: R=[W1, W2] + L=[W2] → [W1, W2] / R=[W1, W2] + L=[W1](latest W1) → [W1, W2], 최신 W2
  for (const L of [['W2'], ['W1']]) {
    const r = mergeMotifCompartments({
      local: side({ compartmentId: 'company', personalCascadeWipeIds: L, latestCascadeId: L.at(-1), events: [] }),
      remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: null, bundle: { meta: {}, events: [copy('c-a', 'W1'), copy('c-b', 'W2')] } }),
      now: NOW,
    });
    assert.deepEqual(r.meta.personal_cascade_wipe_ids, ['W1', 'W2']);
    assert.deepEqual(r.cascade_purged_event_ids, ['c-a'], 'W2가 최신');
  }
});

test('r4 GA2 · A1: 원격 철회(upperBound)보다 늦은 로컬 재허용은 과거로 당겨지지 않아 최종 동의가 true', () => {
  // 목적지 동의는 성인 · 민감 파생 동의가 켜져 있어야 실제로 true가 된다
  const adultEv = ev('adult', 0, 'consent_updated', { age_status: 'adult', sensitive_derived_consent: true });
  const mkc = (id, iso, consented) => createEvent({ id, ts: iso, kind: 'consent_updated', subject_id: 'u1', payload: { destination_id: 'gemini', destination_consented: consented } });
  const run = (remote, local) => {
    const r = mergeMotifCompartments({ local: side({ events: [adultEv, ...local] }), remote: rside({ bundle: { meta: {}, events: [adultEv, ...remote] } }), now: NOW });
    return { r, consented: foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented };
  };
  // GPT GA2: 원격 허용 .000 · 원격 철회 .002, 로컬 앞선 철회 3건 + .003 재허용
  {
    const { r, consented } = run(
      [mkc('g', '2026-12-07T10:05:00.000Z', true), mkc('rv', '2026-12-07T10:05:00.002Z', false)],
      [mkc('l1', '2026-12-07T10:00:00.000Z', false), mkc('l2', '2026-12-07T10:01:00.000Z', false), mkc('l3', '2026-12-07T10:02:00.000Z', false), mkc('lg', '2026-12-07T10:05:00.003Z', true)],
    );
    assert.equal(consented, true, r.events.map(e => `${e.id}@${e.ts}`).join(','));
    assert.equal(r.events.find(e => e.id === 'lg').ts, '2026-12-07T10:05:00.003Z');
    for (const id of ['l1', 'l2', 'l3']) assert.ok(Date.parse(r.events.find(e => e.id === id).ts) < Date.parse('2026-12-07T10:05:00.002Z'), id);
  }
  // 카본 A1 재현 1: 원격 허용 10:05 · 원격 철회 10:12, 로컬 10:00 철회 + 10:20 같은 밀리초 [철회, 재허용]
  {
    const { r, consented } = run(
      [mkc('g', '2026-12-07T10:05:00.000Z', true), mkc('rv', '2026-12-07T10:12:00.000Z', false)],
      [mkc('l1', '2026-12-07T10:00:00.000Z', false), mkc('l2', '2026-12-07T10:20:00.000Z', false), mkc('lg', '2026-12-07T10:20:00.000Z', true)],
    );
    assert.equal(consented, true, r.events.map(e => `${e.id}@${e.ts}`).join(','));
    assert.equal(r.events.find(e => e.id === 'l2').ts, '2026-12-07T10:20:00.000Z');
    assert.equal(r.events.find(e => e.id === 'lg').ts, '2026-12-07T10:20:00.001Z', '1ms만 앞으로');
  }
  // 카본 A1 재현 2: 원격 허용 .000 · 원격 철회 .001, 로컬 10:00 · 10:01 철회 + .002 재허용
  {
    const { r, consented } = run(
      [mkc('g', '2026-12-07T10:05:00.000Z', true), mkc('rv', '2026-12-07T10:05:00.001Z', false)],
      [mkc('l1', '2026-12-07T10:00:00.000Z', false), mkc('l2', '2026-12-07T10:01:00.000Z', false), mkc('lg', '2026-12-07T10:05:00.002Z', true)],
    );
    assert.equal(consented, true, r.events.map(e => `${e.id}@${e.ts}`).join(','));
    assert.equal(r.events.find(e => e.id === 'lg').ts, '2026-12-07T10:05:00.002Z');
  }
});

test('r4 GA3: 분리 사건 ID가 원격의 별도 사건과 겹치면 덮어쓰지 않고 #1 접미사로 둘 다 보존한다', () => {
  const clash = cons('l-mix::consent:dest:gemini', 7, { destination_id: 'claude', destination_consented: true });
  const remote = [adultEv, cons('r-sens-rv', 3, { sensitive_derived_consent: false }), cons('r-dest', 5, { destination_id: 'gemini', destination_consented: true }), clash];
  const local = [adultEv, cons('l-mix', 0, { destination_id: 'gemini', destination_consented: false, sensitive_derived_consent: true })];
  const r = mergeMotifCompartments({ local: side({ events: local }), remote: rside({ bundle: { meta: {}, events: remote } }), now: NOW });
  const kept = r.events.find(e => e.id === 'l-mix::consent:dest:gemini');
  assert.deepEqual(kept.payload, clash.payload, '원격 별도 사건 보존');
  assert.equal(kept.ts, clash.ts);
  const split = r.events.find(e => e.id === 'l-mix::consent:dest:gemini#1');
  assert.ok(split, r.events.map(e => e.id).join(','));
  assert.deepEqual(split.payload, { destination_id: 'gemini', destination_consented: false });
  assert.equal(split.ts, '2026-12-07T10:05:00.001Z');
  const f = foldLedger(r.events, FOLD);
  assert.equal(f.destination_sensitive_consents.gemini.consented, false);
  assert.ok(f.destination_sensitive_consents.claude, '원격 별도 사건의 대상도 접힘에 남는다');
});

// ── r5 A1~A5 · GA1 · GA2 회귀 시험 ──

test('r5 A1~A5: 분리된 연쇄 파기 갈래(R=[W1,W3] epoch 3 + L=[W1,W2] epoch 2)는 승리 쪽을 배열 끝에 두어 재병합에도 멱등이다', () => {
  const copy = (id, wid) => ({ ...createEvent({ id, ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: `p-${id}`, payload: { slot_key: 'tone', value: wid } }), source_personal_wipe_id: wid });
  const w2Copy = copy('c-w2', 'W2');
  const w3Copy = copy('c-w3', 'W3');
  const r = mergeMotifCompartments({
    local: side({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: 'W2', personalWipeEpoch: 2, events: [w2Copy] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W3'], latestCascadeId: 'W3', personalWipeEpoch: 3, bundle: { meta: {}, events: [w3Copy] } }),
    now: NOW,
  });
  assert.deepEqual(r.meta.personal_cascade_wipe_ids, ['W1', 'W2', 'W3']);
  assert.deepEqual(r.personalCascadeWipeIds, ['W1', 'W2', 'W3']);
  assert.equal(r.meta.latest_personal_cascade_wipe_id, 'W3');
  assert.deepEqual(r.cascade_purged_event_ids, ['c-w2']);
  assert.equal(r.events.find(e => e.id === 'c-w3').payload.value, 'W3');
  // 같은 결과를 양쪽에 넣어 재병합해도 W3가 끝을 지키며 c-w3가 파기되지 않는다
  const rAgain = mergeMotifCompartments({
    local: side({ compartmentId: 'company', personalCascadeWipeIds: r.meta.personal_cascade_wipe_ids, latestCascadeId: r.meta.latest_personal_cascade_wipe_id, personalWipeEpoch: r.meta.personal_wipe_epoch, events: r.events }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: r.meta.personal_cascade_wipe_ids, latestCascadeId: r.meta.latest_personal_cascade_wipe_id, personalWipeEpoch: r.meta.personal_wipe_epoch, bundle: { meta: r.meta, events: r.events } }),
    now: NOW,
  });
  assert.deepEqual(rAgain.meta.personal_cascade_wipe_ids, ['W1', 'W2', 'W3']);
  assert.equal(rAgain.meta.latest_personal_cascade_wipe_id, 'W3');
  assert.deepEqual(rAgain.cascade_purged_event_ids, []);
  assert.equal(rAgain.events.find(e => e.id === 'c-w3').payload.value, 'W3');
  // 분리된 단일 원격 갈래 R=[W3] + L=[W1,W2] 도 W3가 끝
  const rDisjoint = mergeMotifCompartments({
    local: side({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: 'W2', personalWipeEpoch: 2, events: [w2Copy] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W3'], latestCascadeId: 'W3', personalWipeEpoch: 3, bundle: { meta: {}, events: [w3Copy] } }),
    now: NOW,
  });
  assert.deepEqual(rDisjoint.meta.personal_cascade_wipe_ids, ['W1', 'W2', 'W3']);
  assert.equal(rDisjoint.meta.latest_personal_cascade_wipe_id, 'W3');
  assert.equal(rDisjoint.events.find(e => e.id === 'c-w3').payload.value, 'W3');
});

test('r5 GA1: 직전 역전 배열(L=[W2,W1], 양쪽 latest=W2)도 W2를 최신 끝으로 정규화해 W2 사본을 보존한다', () => {
  const copy = (id, wid) => ({ ...createEvent({ id, ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: `p-${id}`, payload: { slot_key: 'tone', value: wid } }), source_personal_wipe_id: wid });
  const w1Copy = copy('c-w1', 'W1');
  const w2Copy = copy('c-w2', 'W2');
  const r = mergeMotifCompartments({
    local: side({ compartmentId: 'company', personalCascadeWipeIds: ['W2', 'W1'], latestCascadeId: 'W2', personalWipeEpoch: 2, events: [w1Copy, w2Copy] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W2'], latestCascadeId: 'W2', personalWipeEpoch: 2, bundle: { meta: {}, events: [w2Copy] } }),
    now: NOW,
  });
  assert.deepEqual(r.meta.personal_cascade_wipe_ids, ['W1', 'W2']);
  assert.equal(r.meta.latest_personal_cascade_wipe_id, 'W2');
  assert.deepEqual(r.cascade_purged_event_ids, ['c-w1']);
  assert.equal(r.events.find(e => e.id === 'c-w2').payload.value, 'W2');
});

test('r5 GA2: 이미 톰스톤된 분리 동의 사건은 #1 접미사로 되살리지 않고 삭제가 영구히 이긴다', () => {
  // 원격: 10:05 Gemini 허용 + l-mix::consent:dest:gemini 톰스톤 + 10:06 Gemini 철회
  // 로컬: 10:00 Gemini 철회 + 10:01 l-mix { destination_id: gemini, destination_consented: true, sensitive_derived_consent: true }
  //       (l-mix::consent:dest:gemini로 분리되려 하지만 이미 톰스톤이므로 되살아나면 안 된다)
  const remote = [
    adultEv,
    cons('r-g', 5, { destination_id: 'gemini', destination_consented: true }),
    cons('r-rv', 6, { destination_id: 'gemini', destination_consented: false }),
  ];
  const local = [
    adultEv,
    cons('l-rv', 0, { destination_id: 'gemini', destination_consented: false }),
    cons('l-mix', 1, { destination_id: 'gemini', destination_consented: true, sensitive_derived_consent: true }),
  ];
  const r = mergeMotifCompartments({
    local: side({ events: local }),
    remote: rside({ tombstones: ['l-mix::consent:dest:gemini'], bundle: { meta: { tombstones: ['l-mix::consent:dest:gemini'] }, events: remote } }),
    now: NOW,
  });
  assert.equal(r.events.find(e => e.id === 'l-mix::consent:dest:gemini#1'), undefined, '#1로 되살아나지 않는다');
  assert.equal(r.events.find(e => e.id === 'l-mix::consent:dest:gemini'), undefined, '톰스톤 ID로도 되살아나지 않는다');
  const lMix = r.events.find(e => e.id === 'l-mix');
  assert.equal(lMix.payload.destination_id, undefined, '원래 복합 사건에서도 삭제된 대상 필드는 제거된다');
  assert.equal(lMix.payload.sensitive_derived_consent, true, '삭제되지 않은 나머지 대상 필드는 유지된다');
  assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, false);
});

// ── r6 A1 · GA1 · GA2 · GA5 · GA6 회귀 시험 ──

test('r6 A1 · GA1 · GA5: 상위 에포크의 낡은 latest(W1)나 하위 에포크의 낡은 latest(W1)가 새 연쇄 파기(W2)를 뒤집지 않는다', () => {
  const copy = (id, wid) => ({ ...createEvent({ id, ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: `p-${id}`, payload: { slot_key: 'tone', value: wid } }), source_personal_wipe_id: wid });
  const w1Copy = copy('c-w1', 'W1');
  const w2Copy = copy('c-w2', 'W2');
  // Carbon A1: R=[W1]·latest=W1·epoch 3(비연쇄 개인 파기), L=[W1,W2]·latest=null·epoch 2 → W2가 최신
  {
    const r = mergeMotifCompartments({
      local: side({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: null, personalWipeEpoch: 2, events: [w1Copy, w2Copy] }),
      remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W1'], latestCascadeId: 'W1', personalWipeEpoch: 3, bundle: { meta: {}, events: [w1Copy] } }),
      now: NOW,
    });
    assert.deepEqual(r.meta.personal_cascade_wipe_ids, ['W1', 'W2']);
    assert.equal(r.meta.latest_personal_cascade_wipe_id, 'W2');
    assert.deepEqual(r.cascade_purged_event_ids, ['c-w1']);
    assert.equal(r.events.find(e => e.id === 'c-w2').payload.value, 'W2');
  }
  // GPT GA1 · GA5: L=[W1,W2]·latest=W1·epoch 2 + R=[W2]·latest=null·epoch 3 → W2가 최신(W1로 역전되지 않는다)
  {
    const r = mergeMotifCompartments({
      local: side({ compartmentId: 'company', personalCascadeWipeIds: ['W1', 'W2'], latestCascadeId: 'W1', personalWipeEpoch: 2, events: [w1Copy, w2Copy] }),
      remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['W2'], latestCascadeId: null, personalWipeEpoch: 3, bundle: { meta: {}, events: [w2Copy] } }),
      now: NOW,
    });
    assert.deepEqual(r.meta.personal_cascade_wipe_ids, ['W1', 'W2']);
    assert.equal(r.meta.latest_personal_cascade_wipe_id, 'W2');
    assert.deepEqual(r.cascade_purged_event_ids, ['c-w1']);
    assert.equal(r.events.find(e => e.id === 'c-w2').payload.value, 'W2');
  }
});

test('r6 GA2 · GA6: 별개 원격 사건(Claude)의 톰스톤은 Gemini 분리본을 막지 않고, 이전에 #1로 분리됐다 삭제된 본인 분리본은 기본 ID로 되살아나지 않는다', () => {
  // GA2: 원격 Claude 사건이 l-mix::consent:dest:gemini를 점유했다 삭제된 뒤 로컬 l-mix의 Gemini 철회 분리 → #1로 정상 보존!
  {
    const foreignClaude = cons('l-mix::consent:dest:gemini', 7, { destination_id: 'claude', destination_consented: true });
    const remote = [
      adultEv,
      cons('r-sens-rv', 3, { sensitive_derived_consent: false }),
      cons('r-dest', 5, { destination_id: 'gemini', destination_consented: true }),
      foreignClaude,
      ev('del-claude', 8, 'event_deleted', { target_event_id: 'l-mix::consent:dest:gemini' }),
    ];
    const local = [adultEv, cons('l-mix', 0, { destination_id: 'gemini', destination_consented: false, sensitive_derived_consent: true })];
    const r = mergeMotifCompartments({ local: side({ events: local }), remote: rside({ bundle: { meta: {}, events: remote } }), now: NOW });
    const split = r.events.find(e => e.id === 'l-mix::consent:dest:gemini#1');
    assert.ok(split, '별개 Claude 사건 톰스톤을 비켜 #1에 Gemini 철회 분리본을 만든다');
    assert.equal(split.split_origin, 'l-mix::dest:gemini');
    assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, false);
  }
  // GA2 (이미 purged 상태로 도착한 별개 사건, split_origin 없음)도 동일하게 비켜 간다
  {
    const purgedForeign = { ...cons('l-mix::consent:dest:gemini', 7, {}), purged: true, payload: null };
    const remote = [
      adultEv,
      cons('r-sens-rv', 3, { sensitive_derived_consent: false }),
      cons('r-dest', 5, { destination_id: 'gemini', destination_consented: true }),
      purgedForeign,
    ];
    const local = [adultEv, cons('l-mix', 0, { destination_id: 'gemini', destination_consented: false, sensitive_derived_consent: true })];
    const r = mergeMotifCompartments({
      local: side({ events: local }),
      remote: rside({ tombstones: ['l-mix::consent:dest:gemini'], bundle: { meta: { tombstones: ['l-mix::consent:dest:gemini'] }, events: remote } }),
      now: NOW,
    });
    const split = r.events.find(e => e.id === 'l-mix::consent:dest:gemini#1');
    assert.ok(split, '이미 purged된 별개 사건(split_origin 없음)도 비켜 #1에 분리한다');
    assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, false);
  }
  // GA6: 이전에 #1로 저장된 본인 분리본의 톰스톤만 들어오고 기본 ID가 비어 있으면 기본 ID로 되살리지 않는다
  {
    const remote = [
      adultEv,
      cons('r-g', 5, { destination_id: 'gemini', destination_consented: true }),
      cons('r-rv', 6, { destination_id: 'gemini', destination_consented: false }),
    ];
    const local = [
      adultEv,
      cons('l-rv', 0, { destination_id: 'gemini', destination_consented: false }),
      cons('l-mix', 1, { destination_id: 'gemini', destination_consented: true, sensitive_derived_consent: true }),
    ];
    const r = mergeMotifCompartments({
      local: side({ events: local }),
      remote: rside({ tombstones: ['l-mix::consent:dest:gemini#1'], bundle: { meta: { tombstones: ['l-mix::consent:dest:gemini#1'] }, events: remote } }),
      now: NOW,
    });
    assert.equal(r.events.find(e => e.id === 'l-mix::consent:dest:gemini'), undefined, '기본 ID로 되살아나지 않는다');
    assert.equal(r.events.find(e => e.id === 'l-mix::consent:dest:gemini#1'), undefined, '#1로도 되살아나지 않는다');
    assert.equal(r.events.find(e => e.id === 'l-mix::consent:dest:gemini#2'), undefined, '#2로도 되살아나지 않는다');
    assert.equal(foldLedger(r.events, FOLD).destination_sensitive_consents.gemini.consented, false);
  }
});
