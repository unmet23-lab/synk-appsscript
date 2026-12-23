// SYNK 모티프 3단계 분리 검수(company-phase3-split-1223) r1 회귀 시험: C1 · C2 · D1 · D2 · D3 · E1 · E2 · E3 · r2 A1 · A2 · A3
import test from 'node:test';
import assert from 'node:assert/strict';
import * as SRC from '../src/index.mjs';
import { foldMotifPersona } from '../../../docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.mjs';

// 수정 전 사본으로 시험이 실제로 실패하는지 볼 때만 MOTIF_R1_CORE에 그 파일 URL을 넣는다
const core = process.env.MOTIF_R1_CORE ? (await import(process.env.MOTIF_R1_CORE)).MOTIF_CORE : SRC;
const {
  applyDirectionalFeedback, applySlowLearningSignal, cancelCategorySwitch, confirmWeeklyCard, createEvent, createInitialPersonaState,
  evaluateVoiceUtterance, foldLedger, invalidatePersonaForDeletedEvent, processOneTapVoiceTurn, rollbackWeeklyCard, switchCategory,
} = core;

const NOW = '2026-12-23T10:00:00.000Z';
const AXIS = 'directness_push';
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.0006, `${msg}: ${a} ≠ ${b}`);
const cas = s => ({ subjectId: 'u1', compartmentId: 'personal', wipeEpoch: s.wipe_epoch, confirmSeq: s.confirm_seq, cardCheckpointId: s.card_checkpoint_id, now: NOW });
const ckptLong = (s, d, a) => s.last_confirmed_checkpoint.p_long_snapshot[d][a];
const flat = () => {
  const s = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', now: NOW });
  s.seed_domain.work[AXIS] = 0.5;
  s.p_core[AXIS] = 0.5;
  s.p_core_anchor[AXIS] = 0.5;
  s.last_confirmed_checkpoint.p_long_snapshot.work[AXIS] = 0.5;
  return s;
};
let n = 0;
const learn = (s, axis, times, raw = 1) => {
  for (let i = 0; i < times; i++) {
    for (const day of ['a', 'b']) {
      n += 1;
      const r = applySlowLearningSignal(s, { domainId: 'work', axis, rawToneDelta: raw, isOutcomeSignal: true, dayKey: `${day}${i}`, weekKey: `w${i}`, sessionId: `s${n}`, eventId: `slow-${n}` });
      assert.equal(r.ok, true);
      s = r.state;
    }
  }
  return s;
};
const feedback = (s, eventId, opts = {}) => {
  const r = applyDirectionalFeedback(s, { axis: AXIS, direction: 'up', scope: 'global', eventId, ...opts });
  assert.equal(r.ok, true);
  return r.state;
};

test('r1 C1: 확인 뒤 자동 학습이 쌓인 상태에서 전역 피드백을 지워도 확인 스냅샷이 원래 값으로 돌아간다', () => {
  let s = feedback(flat(), 'ev1');
  s = confirmWeeklyCard(s, cas(s)).state;
  near(ckptLong(s, 'work', AXIS), 0.7, '확인 스냅샷');
  s = learn(s, 'energy', 3);
  assert.ok(s.domain_interactions.work > 0);
  s = invalidatePersonaForDeletedEvent(s, { deletedEventId: 'ev1' }).state;
  near(ckptLong(s, 'work', AXIS), 0.5, '삭제 뒤 확인 스냅샷');
});

test('r1 C1: 자동 학습이 쌓인 뒤 준 전역 피드백, 클램핑된 피드백 둘 중 하나를 지워도 확인 스냅샷이 맞는다', () => {
  let s = learn(flat(), 'energy', 3);
  s = feedback(s, 'late');
  s = invalidatePersonaForDeletedEvent(s, { deletedEventId: 'late' }).state;
  near(ckptLong(s, 'work', AXIS), 0.5, '확인 뒤 피드백 삭제');

  let c = feedback(feedback(flat(), 'f1'), 'f2');
  c = confirmWeeklyCard(c, cas(c)).state;
  c = learn(c, 'energy', 3);
  c = invalidatePersonaForDeletedEvent(c, { deletedEventId: 'f1' }).state;
  near(ckptLong(c, 'work', AXIS), 0.7, '재접기 경로');
});

test('r1 C2: 전환을 취소한 뒤 「원래대로」를 눌러도 경계에 흡수된 직접 피드백이 온전히 남는다', () => {
  const run = viaSwitch => {
    let s = flat();
    // 미확인 자동 학습 +0.35 → 직접 피드백 +0.20이 1.00에 걸려 +0.15만 적용된 상태
    s.deltas.work[AXIS] = 0.35;
    s.auto_deltas.work[AXIS] = 0.35;
    s = feedback(s, 'fb', { scope: 'work' });
    if (viaSwitch) {
      s = switchCategory(s, { nextCategoryId: 'routine_coach', mode: 'A', now: NOW }).state;
      const back = cancelCategorySwitch(s, { ...cas(s), switchId: s.pre_switch_checkpoint.switch_id });
      assert.equal(back.ok, true);
      s = back.state;
    }
    const r = rollbackWeeklyCard(s, cas(s));
    assert.equal(r.ok, true);
    return r.state;
  };
  for (const viaSwitch of [false, true]) {
    const s = run(viaSwitch);
    near(s.deltas.work[AXIS], 0.2, `전환 ${viaSwitch}: deltas`);
    near(s.delta_contributions.find(c => c.event_id === 'fb').delta, 0.2, `전환 ${viaSwitch}: 기여`);
  }
});

const at = sec => new Date(Date.parse(NOW) + sec * 1000).toISOString();
const ev = (id, kind, sec, wipe_epoch, payload = {}) => createEvent({ id, ts: at(sec), kind, subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, wipe_epoch, payload });
const raw = (id, kind, sec, wipe_epoch, payload = {}) => ({ id, ts: at(sec), kind, subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, wipe_epoch, payload });
// 접을 때마다 동기화 서버의 성격 접기 사본도 같은 보호 · 유예 · 성격 상태를 내는지 함께 본다
const fold = (events, opts = {}) => {
  const o = { subjectId: 'u1', compartmentId: 'personal', now: NOW, ...opts };
  const state = foldLedger(events, o);
  if (core === SRC) {
    const server = foldMotifPersona(events, o);
    for (const k of ['persona', 'age_status', 'minor_relocked', 'pending_under_14_confirm', 'storage_frozen_under_14', 'pending_wipe', 'wipe_epoch']) {
      if (k in server) assert.deepEqual(server[k], state[k], `동기화 서버 사본 ${k}`);
    }
    assert.ok('persona' in server && 'age_status' in server);
  }
  return state;
};
const idCheck = { verified_by: 'identity_check' };

test('r1 D1: 취소된 본인인증은 파기 경계 앞뒤 어디에 병합돼도 미성년 재잠금을 풀지 못한다', () => {
  // ① 헤더보다 앞에 동기화된 현재 세대 인증 + 현재 세대 취소
  const one = [ev('m', 'minor_relocked', 0, 0), ev('a', 'adult_verified', 20, 1, idCheck), raw('w', 'wipe_finalized', 10, 1), ev('d', 'event_deleted', 30, 1, { target_event_id: 'a' })];
  assert.equal(fold(one).minor_relocked, true);
  assert.equal(fold(one).age_status, 'minor_14_18');
  assert.equal(fold(one.slice(0, 3)).minor_relocked, false, '취소하지 않은 인증은 그대로 효력이 있다');
  // ② 경계 뒤에 늦게 병합된 구 세대 취소
  const two = [ev('m', 'minor_relocked', 0, 0), ev('a', 'adult_verified', 1, 0, idCheck), raw('w', 'wipe_finalized', 10, 1), ev('d', 'event_deleted', 2, 0, { target_event_id: 'a' })];
  assert.equal(fold(two).minor_relocked, true);
  assert.equal(fold(two.slice(0, 3)).minor_relocked, false);
  const anchor = raw('cp', 'compacted_checkpoint', 3, 0, { compacted_meta: { a: { class: 'dead', kind: 'adult_verified', index: 1, ts: at(1) } } });
  assert.equal(fold([...two.slice(0, 3), anchor]).minor_relocked, true, '늦은 구 세대 압축 앵커');
  // 유예 중(헤더 시각 이전)에 쓴 현재 세대 재잠금은 계속 이어지고, 유예 중 인증을 파기 뒤에 지우면 재잠금이 남는다
  assert.equal(fold([ev('m', 'minor_relocked', 5, 1), raw('w', 'wipe_finalized', 10, 1)]).minor_relocked, true);
  assert.equal(fold([ev('m', 'minor_relocked', 0, 0), ev('a', 'adult_verified', 5, 1, idCheck), raw('w', 'wipe_finalized', 10, 1), ev('d', 'event_deleted', 30, 1, { target_event_id: 'a' })]).minor_relocked, true);
});

test('r1 D2: 늦게 병합된 중복 파기 헤더의 보호 표식을 잃지 않고, 이미 끝난 확인은 되돌리지 않는다', () => {
  const final = raw('w', 'wipe_finalized', 10, 1);
  const header = payload => raw('h', 'wipe_header', 10, 1, payload);
  const social = ev('p', 'persona_feedback', 12, 1, { axis: AXIS, direction: 'up', scope: 'daily_social' });
  const core1 = ev('c', 'core_declared', 13, 1, { slot_key: 'answer_length', value: '짧게' });
  assert.equal(fold([final, header({ pending_under_14_confirm: true })]).pending_under_14_confirm, true);
  assert.equal(fold([final, ev('x', 'under_14_dismissed', 15, 1), header({ pending_under_14_confirm: true })]).pending_under_14_confirm, false);
  const frozen = fold([final, social, core1, header({ storage_frozen_under_14: true })]);
  assert.equal(frozen.storage_frozen_under_14, true);
  assert.deepEqual(frozen.universal_core, {});
  assert.equal(frozen.persona.deltas.daily_social[AXIS], 0);
  const minor = fold([final, social, header({ age_status: 'minor_14_18' })]);
  assert.equal(minor.age_status, 'minor_14_18');
  assert.equal(minor.persona.deltas.daily_social[AXIS], 0);
  const verified = fold([final, ev('a', 'adult_verified', 15, 1, idCheck), header({ minor_relocked: true, age_status: 'minor_14_18' })]);
  assert.equal(verified.age_status, 'adult', '같은 세대에서 끝난 본인인증은 유지');
  assert.equal(verified.minor_relocked, false);
});

test('r1 D3: 기한을 넘긴 취소가 먼저 붙어도 기한 안 취소가 효력을 갖고, 기한 넘긴 취소만으로는 유예가 풀리지 않는다', () => {
  const req = ev('r', 'wipe_requested', 0, 0, { wipe_id: 'w1', finalize_at: at(30), target_wipe_epoch: 1 });
  const late = ev('c31', 'wipe_cancelled', 31, 0, { wipe_id: 'w1' });
  const valid = ev('c10', 'wipe_cancelled', 10, 0, { wipe_id: 'w1' });
  const pending = list => fold(list).pending_wipe !== null;
  for (const list of [[req, late, valid], [req, valid, late], [late, valid, req], [valid, late, req], [late, req, valid], [valid, req, late]]) {
    assert.equal(pending(list), false, list.map(e => e.id).join(' → '));
  }
  assert.equal(pending([req, late]), true);
  assert.equal(pending([late, req]), true);
  assert.equal(pending([req, valid, { ...req, id: 'r-dup' }]), false, '취소가 끝난 요청의 중복본은 유예를 되살리지 않는다');
  const other = ev('r2', 'wipe_requested', 1, 0, { wipe_id: 'w2', finalize_at: at(31), target_wipe_epoch: 1 });
  assert.equal(fold([other, valid, req]).pending_wipe.wipe_id, 'w2', '다른 유예가 있을 때 먼저 온 취소도 기억한다');
});

test('r1 E1: 성인으로 확인되지 않은 계정에는 외부 제안의 건강 원사실을 승인해도 저장하지 않는다', () => {
  const list = [
    ev('q', 'quarantine_proposed', 1, 0, { proposal_id: 'p1', slot_key: 'recurring_tasks', claim: '당뇨 관리 기록' }),
    ev('ok', 'quarantine_approved', 2, 0, { proposal_id: 'p1' }),
  ];
  const run = age => JSON.stringify([fold(list, { trialTier: 'T2', initialAgeStatus: age }).universal_core, fold(list, { trialTier: 'T2', initialAgeStatus: age }).domain_overlays]);
  assert.ok(!run('unknown').includes('당뇨'));
  assert.ok(run('adult').includes('당뇨'));
});

test('r1 E2: 「놔둬 · 남겨 · 냅둬」로 회사 칸을 남기라고 하면 연쇄 삭제하지 않는다', () => {
  const cascade = text => {
    const r = evaluateVoiceUtterance({ text, state: fold([]), compartmentId: 'personal' });
    assert.equal(r.pending_action?.type, 'wipe_all', text);
    return r.pending_action.cascade_company === true;
  };
  for (const text of [
    '개인 기억이랑 회사 기억 중에 회사 기억은 남겨 두고 기억 전부 지워 줘',
    '회사 기억도 있는데 회사 기억은 놔둬. 기억 전부 지워 줘.',
    '개인 기억이랑 회사 기억 중에 회사 기억은 그냥 냅둬. 기억 전부 지워 줘.',
  ]) assert.equal(cascade(text), false, text);
  assert.equal(cascade('회사 기억도 남겨 두지 말고 기억 전부 지워 줘'), true);
  assert.equal(cascade('회사 기억까지 기억 전부 지워 줘'), true);
});

test('r1 E3: 저장 단계에서 걸러진 금지선 발화도 외부 LLM으로 보내지 않는다', () => {
  const state = fold([], { initialAgeStatus: 'adult' });
  for (const ephemeral of [false, true]) {
    for (const text of ['오늘만 퇴사 이야기는 먼저 꺼내지 마', '술 이야기는 먼저 꺼내지 마']) {
      const r = processOneTapVoiceTurn({ state, text, ephemeral, now: NOW, budgetState: { monthlySpentKrw: 0 } });
      assert.equal(r.llm_allowed, false, text);
      assert.ok(r.llm_block_reasons.includes('forbid_list_declared'), text);
    }
  }
  assert.equal(processOneTapVoiceTurn({ state, text: '이번 주 일정 정리해 줘', now: NOW, budgetState: { monthlySpentKrw: 0 } }).llm_allowed, true);
});

const relock = { minor_relocked: true, age_status: 'minor_14_18' };
const locked = (s, msg) => assert.deepEqual([s.minor_relocked, s.age_status], [true, 'minor_14_18'], msg);
const adult = (s, msg) => assert.equal(s.minor_relocked, false, msg);

test('r2 A1: 헤더보다 앞에 조기 동기화된 삭제도 파기 전 본인인증을 취소한다', () => {
  const m = ev('m', 'minor_relocked', 0, 0);
  const a = ev('a', 'adult_verified', 5, 1, idCheck);
  const d = ev('d', 'event_deleted', 30, 1, { target_event_id: 'a' });
  const w = raw('w', 'wipe_finalized', 10, 1);
  for (const list of [[m, a, d, w], [m, d, a, w], [d, m, a, w], [m, a, w, d]]) locked(fold(list), list.map(e => e.id).join(' → '));
  adult(fold([m, a, w]), '삭제가 없으면 본인인증이 유지된다');
});

test('r2 A1: 현재 세대 압축 앵커에 dead로 남은 본인인증도 취소로 본다', () => {
  const m = ev('m', 'minor_relocked', 0, 0);
  const a = ev('a', 'adult_verified', 5, 1, idCheck);
  const w = raw('w', 'wipe_finalized', 10, 1);
  const ckpt = cls => raw('k', 'compacted_checkpoint', 40, 1, { compacted_meta: { a: { class: cls, kind: 'adult_verified', index: 1, ts: at(5) } } });
  for (const list of [[m, a, w, ckpt('dead')], [m, a, ckpt('dead'), w]]) locked(fold(list), list.map(e => e.id).join(' → '));
  adult(fold([m, a, w, ckpt('live')]), 'dead가 아니면 취소가 아니다');
});

test('r2 A2: 늦게 병합된 구 세대 파기 헤더가 이미 끝난 14세 미만 확인 해제를 되돌리지 않는다', () => {
  const w1 = raw('w1', 'wipe_finalized', 10, 1);
  const x = ev('x', 'under_14_dismissed', 15, 1);
  const w2 = raw('w2', 'wipe_finalized', 20, 2);
  const h1 = raw('h1', 'wipe_header', 10, 1, { pending_under_14_confirm: true });
  for (const list of [[w1, x, w2, h1], [x, w2, h1], [w1, x, h1, w2]]) assert.equal(fold(list).pending_under_14_confirm, false, list.map(e => e.id).join(' → '));
  assert.equal(fold([w1, w2, h1]).pending_under_14_confirm, true, '해제된 적이 없으면 확인 대기를 잇는다');
  assert.equal(fold([w1, ev('x0', 'under_14_dismissed', 5, 0), w2, h1]).pending_under_14_confirm, true, '더 오래된 세대의 해제로는 풀리지 않는다');
});

test('r2 A2: 늦게 병합된 구 세대 파기 헤더가 본인인증을 마친 계정을 다시 잠그지 않는다', () => {
  const a1 = ev('a1', 'adult_verified', 15, 1, idCheck);
  const w2 = raw('w2', 'wipe_finalized', 20, 2);
  const h1 = raw('h1', 'wipe_header', 10, 1, relock);
  for (const list of [[a1, w2, h1], [a1, h1, w2], [h1, a1, w2], [w2, h1, ev('a2', 'adult_verified', 25, 2, idCheck)], [w2, ev('a2', 'adult_verified', 25, 2, idCheck), h1]]) {
    adult(fold(list), list.map(e => e.id).join(' → '));
  }
  locked(fold([w2, h1]), '본인인증이 없으면 보호 표식을 잇는다');
  locked(fold([ev('a0', 'adult_verified', 5, 0, idCheck), w2, h1]), '더 오래된 세대의 본인인증으로는 풀리지 않는다');
  locked(fold([a1, ev('m1', 'minor_relocked', 17, 1), w2, h1]), '본인인증 뒤의 재잠금은 남는다');
  locked(fold([ev('x1', 'under_14_dismissed', 15, 1), w2, h1, ev('m0', 'minor_relocked', 1, 0)]), '함께 늦게 온 구 세대 재잠금도 남는다');
  locked(fold([ev('g1', 'adult_verified', 5, 1, idCheck), h1, w2]), '유예 중 인증 뒤에 쓰인 첫 헤더의 재잠금은 남는다');
  assert.equal(fold([a1, w2, raw('f1', 'wipe_header', 10, 1, { storage_frozen_under_14: true })]).storage_frozen_under_14, true, '영구 동결은 언제나 남는다');
});

test('r2 A2: 유예 중 끝난 본인인증을 현재 세대 중복 헤더가 되돌리지 않는다', () => {
  const a = ev('a', 'adult_verified', 5, 1, idCheck);
  adult(fold([a, raw('w', 'wipe_finalized', 10, 1), raw('h', 'wipe_header', 10, 1, relock)]));
});

test('r2 A3: 회사 칸을 남기라는 말은 지키고 「~지 말고」 부정형은 연쇄 삭제로 본다', () => {
  const cascade = text => {
    const r = evaluateVoiceUtterance({ text, state: fold([]), compartmentId: 'personal' });
    assert.equal(r.pending_action?.type, 'wipe_all', text);
    return r.pending_action.cascade_company === true;
  };
  for (const neg of ['그냥 두지 말고', '그대로 두지 말고', '놔두지 말고', '놔 두지 말고', '남기지 말고', '남기지는 말고', '냅두지 말고', '유지하지 말고', '유지하지는 말고', '남겨 두지 말고']) {
    const text = `회사 기억도 ${neg} 기억 전부 지워 줘`;
    assert.equal(cascade(text), true, text);
  }
  for (const keep of ['놔둬', '놔두어', '놔두고', '남겨', '남기어', '남기고', '냅둬', '냅두고', '그냥 둬', '그대로 두고', '그대로 둬', '유지해', '유지하고']) {
    const text = `개인 기억이랑 회사 기억 중에 회사 기억은 ${keep}. 기억 전부 지워 줘.`;
    assert.equal(cascade(text), false, text);
  }
});
