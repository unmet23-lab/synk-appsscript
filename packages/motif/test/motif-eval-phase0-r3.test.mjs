// 모티프 0단계 선검증 하네스 3회차 검수 회귀(GA6 · GA7 · GA12 · GA13 · GA28 · GA29 · GA30 · CA1)
// + 4회차 전수 지적(GA4 · GA5 · GA6 · A1 · GA7 · A3 · GA8 · A2 · GA9) 회귀
import test from 'node:test';
import assert from 'node:assert/strict';
import * as evalPhase0 from '../src/eval-phase0.mjs';
import {
  computeTextEditDistance,
  computeTextEditRatio,
  createLatinSquareAssignments,
  createSyntheticPhase0Study,
  estimatePhase0Tokens,
  evaluatePhase0Study,
  generateSyntheticControlPacket,
  runPhase0SyntheticSelfCheck,
  validateLatinSquareAssignments,
  validateSyntheticControlPacket,
} from '../src/eval-phase0.mjs';

const gateOf = (s, id) => evaluatePhase0Study(s).gates.find(g => g.id === id);
const sortedTasks = (s, pid) => s.tasks.filter(t => t.participant_id === pid).sort((a, b) => a.task_index - b.task_index);

test('기준선: 합성 12명은 배정표 · 수정량 근거 · 생성 근거를 갖추고 합격한다', () => {
  const s = createSyntheticPhase0Study();
  const r = evaluatePhase0Study(s);
  assert.equal(r.pass, true, JSON.stringify(r.gates.map(g => [g.id, g.reasons])));
  assert.ok(runPhase0SyntheticSelfCheck().ok);
});

test('GA6 · GA12: 중단한 무효 시도(valid: false) 1건이 끼어 있어도 유효 과업이 방진 행을 따르면 표본 관문 통과', () => {
  const s = createSyntheticPhase0Study();
  const mine = sortedTasks(s, 'SYN-01');
  // 첫 과업 앞에 다른 조건으로 시작했다 중단한 시도를 끼운다(유효 과업 10건은 그대로)
  const other = ['base_ai', 'three_line_intro', 'day1_declared', 'universal_core_only', 'motif_full_packet'].find(c => c !== mine[0].condition);
  s.tasks.push({ ...mine[0], task_id: 'SYN-01-ABORTED', task_index: 0, condition: other, valid: false, cross_domain_unstyled: false });
  const g = gateOf(s, 'sample_requirements');
  assert.equal(g.pass, true, g.reasons.join(','));
  assert.equal(g.metrics.per_participant['SYN-01'].tasks, 10);
});

test('GA7: 목표 항목이 반바넘 조각과 같아도(문장부호만 다름) 예외 없이 누설 없는 대조 패킷을 만든다', () => {
  const target = { categoryId: 'routine_coach', occupationGroup: 'office_worker', generationCohort: '30s', items: [{ text: '피곤할 때는 짧고 분명한 안내가 좋습니다.' }] };
  for (let seed = 1; seed <= 40; seed++) {
    let out;
    assert.doesNotThrow(() => { out = generateSyntheticControlPacket({ targetPacket: target, seed }); }, `seed ${seed}`);
    assert.equal(out.validation.ok, true, JSON.stringify(out.validation));
    assert.equal(validateSyntheticControlPacket(target, out.packet).checks.no_target_leak, true);
  }
});

test('CA1: 다른 조건 쌍 비교가 같은 task_id를 쓰거나 task_id가 없어도 모티프 ↔ 세 줄 소개 비교는 거짓 중복으로 버려지지 않는다', () => {
  const s = createSyntheticPhase0Study();
  const extra = [];
  for (const p of s.pairwise) {
    extra.push({ participant_id: p.participant_id, task_id: p.task_id, left: 'base_ai', right: 'day1_declared', winner: 'left' });
    extra.push({ participant_id: p.participant_id, left: 'universal_core_only', right: 'base_ai', winner: 'right' });
  }
  s.pairwise = [...extra, ...s.pairwise];
  const g = gateOf(s, 'pairwise_win_rate');
  assert.equal(g.pass, true, g.reasons.join(','));
  assert.equal(g.metrics.comparisons, 36);
  // 대상 쌍 안의 진짜 중복 · task_id 누락은 여전히 거부
  const dup = createSyntheticPhase0Study();
  dup.pairwise.push({ ...dup.pairwise[0] });
  const noId = { ...dup.pairwise[1] };
  delete noId.task_id;
  dup.pairwise.push(noId);
  const gd = gateOf(dup, 'pairwise_win_rate');
  assert.ok(gd.reasons.includes('PAIRWISE_DUPLICATE_1') && gd.reasons.includes('PAIRWISE_TASK_ID_MISSING_1'), gd.reasons.join(','));
});

test('GA13: 5조건 밖 조건의 평점 행은 RATING_CONDITION_INVALID로 불합격', () => {
  const s = createSyntheticPhase0Study();
  s.ratings.push({ ...s.ratings[0], task_id: 'GHOST-T01', condition: 'secret_condition' });
  const r = evaluatePhase0Study(s);
  assert.equal(r.pass, false);
  assert.ok(r.gates[0].reasons.includes('ALL_CONDITIONS_RATING_CONDITION_INVALID_1'), r.gates[0].reasons.join(','));
  assert.ok(gateOf(s, 'layer_contribution').reasons.includes('RATING_CONDITION_INVALID_1'));
});

test('GA28: 승인 배정표가 없거나, 다른 행을 배정받은 두 참가자의 과업 · 평점을 통째로 맞바꾸면 불합격', () => {
  const missing = createSyntheticPhase0Study();
  delete missing.assignment_plan;
  assert.ok(gateOf(missing, 'sample_requirements').reasons.includes('LATIN_ASSIGNMENT_PLAN_MISSING'));

  const s = createSyntheticPhase0Study();
  const seqOf = pid => s.assignment_plan.participants.find(p => p.participant_id === pid).sequence;
  const [a, b] = ['SYN-01', 'SYN-02'];
  assert.notDeepEqual(seqOf(a), seqOf(b), '서로 다른 행');
  // 두 사람의 과업 조건(과 평점 조건)을 위치별로 통째 맞바꾼다 → 각자 방진의 정상 행이지만 배정과 다르다
  const ta = sortedTasks(s, a), tb = sortedTasks(s, b);
  const ca = ta.map(t => t.condition), cb = tb.map(t => t.condition);
  ta.forEach((t, i) => { t.condition = cb[i]; });
  tb.forEach((t, i) => { t.condition = ca[i]; });
  for (const t of [...ta, ...tb]) {
    const r = s.ratings.find(x => x.task_id === t.task_id);
    const donor = createSyntheticPhase0Study().ratings.find(x => x.condition === t.condition);
    Object.assign(r, { condition: t.condition, score: donor.score, draft_text: donor.draft_text, final_text: donor.final_text, edit_count: donor.edit_count, edit_ratio: donor.edit_ratio });
  }
  const g = gateOf(s, 'sample_requirements');
  assert.equal(g.pass, false);
  assert.ok(g.reasons.includes(`${a}:LATIN_ASSIGNED_ROW_MISMATCH`) && g.reasons.includes(`${b}:LATIN_ASSIGNED_ROW_MISMATCH`), g.reasons.join(','));
  assert.ok(!g.reasons.some(r => r.includes('SEQUENCE_NOT_LATIN_ROW')), '방진 행 검사만으로는 잡히지 않는 조작');

  const broken = createSyntheticPhase0Study();
  broken.assignment_plan.square = broken.assignment_plan.square.slice(0, 3);
  assert.ok(gateOf(broken, 'sample_requirements').reasons.includes('LATIN_ASSIGNMENT_PLAN_INVALID'));
});

test('GA29: 평점 수정량은 실제 초안 · 최종본 글과 대조하고, 수정 비율이 나빠지면 층별 · 첫날 관문 불합격', () => {
  assert.equal(computeTextEditRatio('가나다라', '가나다라'), 0);
  assert.equal(computeTextEditRatio('가나다라', '가X다라'), 0.25);
  assert.equal(computeTextEditRatio('abc', ''), 1);

  const base = createSyntheticPhase0Study();
  for (const r of base.ratings) {
    assert.ok(typeof r.draft_text === 'string' && typeof r.final_text === 'string');
    assert.ok(Math.abs(computeTextEditRatio(r.draft_text, r.final_text) - r.edit_ratio) < 1e-6);
  }

  // 근거 글 없이 숫자 edit_ratio: 0.2만 채운 평점은 거부
  const bare = createSyntheticPhase0Study();
  for (const r of bare.ratings) { delete r.draft_text; delete r.final_text; delete r.edit_count; r.edit_ratio = 0.2; }
  const rb = evaluatePhase0Study(bare);
  assert.equal(rb.pass, false);
  assert.ok(gateOf(bare, 'layer_contribution').reasons.some(x => x.startsWith('RATING_EDIT_EVIDENCE_MISSING_')));

  // 글과 모순되는 수정 비율 · 수정 횟수
  const lieRatio = createSyntheticPhase0Study();
  lieRatio.ratings.find(r => r.condition === 'motif_full_packet').edit_ratio = 0.9;
  assert.ok(gateOf(lieRatio, 'layer_contribution').reasons.includes('RATING_EDIT_EVIDENCE_MISMATCH_1'));
  const lieZero = createSyntheticPhase0Study();
  lieZero.ratings.find(r => r.condition === 'day1_declared').edit_count = 0;
  assert.ok(gateOf(lieZero, 'day1_declared').reasons.includes('RATING_EDIT_EVIDENCE_MISMATCH_1'));
  const liePositive = createSyntheticPhase0Study();
  const lp = liePositive.ratings.find(r => r.condition === 'three_line_intro');
  lp.final_text = lp.draft_text;
  delete lp.edit_ratio;
  assert.ok(gateOf(liePositive, 'day1_declared').reasons.includes('RATING_EDIT_EVIDENCE_MISMATCH_1'));

  // 점수는 좋아도 실제 수정 비율이 세 줄 소개보다 나빠지면(늘면) 불합격
  const worse = createSyntheticPhase0Study();
  const three = worse.ratings.find(r => r.condition === 'three_line_intro');
  for (const r of worse.ratings) {
    if (r.condition !== 'universal_core_only' && r.condition !== 'day1_declared') continue;
    const chars = [...r.draft_text];
    r.final_text = chars.map((ch, j) => (j < 12 ? '■' : ch)).join('');
    r.edit_count = 12;
    r.edit_ratio = computeTextEditRatio(r.draft_text, r.final_text);
  }
  assert.ok(computeTextEditRatio(three.draft_text, three.final_text) < 12 / [...three.draft_text].length);
  const layer = gateOf(worse, 'layer_contribution');
  assert.ok(layer.reasons.includes('UNIVERSAL_CORE_EDIT_ABOVE_THREE_LINE'), layer.reasons.join(','));
  assert.ok(gateOf(worse, 'day1_declared').reasons.includes('DAY1_EDIT_ABOVE_THREE_LINE'));
  assert.ok(!layer.reasons.includes('UNIVERSAL_CORE_BELOW_THREE_LINE'), '점수 비교만으로는 통과하던 경우');
});

test('GA30: 생성 근거(kind · seed)가 없는 대조 패킷은 합성 반바넘 관문 불합격', () => {
  for (const key of ['kind', 'seed']) {
    const s = createSyntheticPhase0Study();
    delete s.synthetic_control[0].control_packet[key];
    const g = gateOf(s, 'synthetic_barnum');
    assert.equal(g.pass, false, key);
    assert.ok(g.reasons.includes('SYN-01:CONTROL_NOT_MATCHED'), g.reasons.join(','));
  }
  const s = createSyntheticPhase0Study();
  const e = s.synthetic_control[0];
  assert.equal(validateSyntheticControlPacket(e.target_packet, e.control_packet).checks.provenance_valid, true);
  assert.equal(validateSyntheticControlPacket(e.target_packet, { ...e.control_packet, seed: 1.5 }).checks.provenance_valid, false);
});

// ───────────── 4회차 전수 지적 회귀(옛 코드에서 실패 · 새 코드에서 통과) ─────────────

test('GA4: 쌍대 비교는 그 참가자 본인의 유효 과업이어야 한다(무효 과업 승리 2건 + 유효 과업 패배 1건은 불합격)', () => {
  const base = createSyntheticPhase0Study();
  const byId = new Map(base.tasks.map(t => [t.task_id, t]));
  for (const p of base.pairwise) {
    const t = byId.get(p.task_id);
    assert.ok(t && t.participant_id === p.participant_id && t.valid !== false, `합성 쌍대 비교 ${p.task_id}는 본인 유효 과업`);
  }
  assert.equal(gateOf(base, 'pairwise_win_rate').pass, true);

  const s = createSyntheticPhase0Study();
  const pid = 'SYN-01';
  const mine = sortedTasks(s, pid);
  // 중단한 무효 시도 2건을 추가하고 그 두 건에서 모티프가 이긴 것으로, 유효 과업 1건에서는 진 것으로 기록
  const aborted = [0, 1].map(k => ({ ...mine[k], task_id: `${pid}-ABORTED-${k}`, valid: false, cross_domain_unstyled: false }));
  s.tasks.push(...aborted);
  s.pairwise = s.pairwise.filter(p => p.participant_id !== pid);
  s.pairwise.push(
    { participant_id: pid, task_id: aborted[0].task_id, left: 'motif_full_packet', right: 'three_line_intro', winner: 'left' },
    { participant_id: pid, task_id: aborted[1].task_id, left: 'three_line_intro', right: 'motif_full_packet', winner: 'right' },
    { participant_id: pid, task_id: mine[2].task_id, left: 'motif_full_packet', right: 'three_line_intro', winner: 'right' },
  );
  const g = gateOf(s, 'pairwise_win_rate');
  assert.equal(g.pass, false, '무효 과업 승리로 승률을 채울 수 없다');
  assert.ok(g.reasons.includes('PAIRWISE_TASK_INVALID_2'), g.reasons.join(','));
  assert.equal(g.metrics.per_participant[pid], 0, '유효 과업 패배 1건만 센다');

  // 다른 참가자 과업 · study.tasks에 없는 임의 task_id도 거부
  const other = createSyntheticPhase0Study();
  const foreign = sortedTasks(other, 'SYN-02')[0];
  other.pairwise.find(p => p.participant_id === 'SYN-01').task_id = foreign.task_id;
  other.pairwise.find(p => p.participant_id === 'SYN-03').task_id = 'SYN-03-PW-GHOST';
  assert.ok(gateOf(other, 'pairwise_win_rate').reasons.includes('PAIRWISE_TASK_INVALID_2'), gateOf(other, 'pairwise_win_rate').reasons.join(','));
});

test('GA5: 한 참가자의 유효 과업 task_index가 겹치면(첫 두 과업 모두 1) 즉시 불합격', () => {
  const s = createSyntheticPhase0Study();
  const mine = sortedTasks(s, 'SYN-01');
  mine[1].task_index = 1;
  const g = gateOf(s, 'sample_requirements');
  assert.equal(g.pass, false);
  assert.ok(g.reasons.includes('SYN-01:DUPLICATE_TASK_INDEX'), g.reasons.join(','));

  const plan = createLatinSquareAssignments({ participants: 12 });
  assert.equal(plan.validation.ok, true);
  const dup = JSON.parse(JSON.stringify(plan));
  dup.participants[0].tasks[1].task_index = 1;
  const r = validateLatinSquareAssignments(dup);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.includes(`${dup.participants[0].participant_id}:DUPLICATE_TASK_INDEX`), r.reasons.join(','));
});

test('GA6 · A1: 대조 패킷은 생성기 재실행 결과와 항목 글이 정확히 같아야 한다(다른 참가자 본인 항목 + kind · seed 위조 불합격)', () => {
  const s = createSyntheticPhase0Study();
  const e = s.synthetic_control[0];
  // 정상: 실제 생성기 산출물은 재생성 대조를 통과
  assert.equal(validateSyntheticControlPacket(e.target_packet, e.control_packet).checks.provenance_valid, true);
  const fresh = generateSyntheticControlPacket({ targetPacket: e.target_packet, seed: 77 }).packet;
  assert.equal(validateSyntheticControlPacket(e.target_packet, fresh).ok, true);
  // 위조: 다른 참가자(SYN-02)의 본인 패킷 항목에 SYN-01 대조 패킷의 kind · seed · 메타만 유지
  const forged = { ...e.control_packet, items: s.synthetic_control[1].target_packet.items.map(it => ({ ...it })) };
  const v = validateSyntheticControlPacket(e.target_packet, forged);
  assert.equal(v.checks.provenance_valid, false, JSON.stringify(v));
  assert.equal(v.ok, false);
  e.control_packet = forged;
  const g = gateOf(s, 'synthetic_barnum');
  assert.equal(g.pass, false);
  assert.ok(g.reasons.includes('SYN-01:CONTROL_NOT_MATCHED'), g.reasons.join(','));
  // 씨앗만 바꿔 붙여도(항목은 다른 씨앗 산출물) 불합격
  assert.equal(validateSyntheticControlPacket(e.target_packet, { ...fresh, seed: 78 }).checks.provenance_valid, false);
});

// 옛 생성기의 중립 영숫자 꼬리(note-draft-AM1 따위) 표지
const LATIN_FILLER_TAIL_RE = /(?:^|[\s-])(?:note|plan|list|step|memo|check|item|base|draft|v2|ok|log|tip|set|Q1|A\/B)(?:-[A-Za-z0-9/]+)+|[A-Za-z0-9]+-(?:note|plan|step|memo|check|item|base|draft|log|tip|set)\b/;

test('GA7 · A3: 혼용 목표와 띄어쓰기 적은 32자 선언도 음절 중간 절단 · 영숫자 꼬리 없이 완전 문장으로 5차원 정합', () => {
  const meta = { categoryId: 'work_chief', occupationGroup: 'office_worker', generationCohort: '30s' };
  const dense = '저는매일아침일곱시에가볍게걷고주간보고는화요일오전에미리정리해요';
  assert.equal([...dense].length, 32);
  assert.equal(typeof evalPhase0.isNaturalBarnumItem, 'function', '완전 문장 조합 판정기');
  assert.ok(Array.isArray(evalPhase0.BARNUM_MIXED_FRAGMENTS) && evalPhase0.BARNUM_MIXED_FRAGMENTS.length >= 15, '혼용 완전 문장 풀 15개 이상');
  for (const text of ['Slack 보고는 3줄 요약, 표는 CSV로 정리해 주세요.', dense]) {
    const target = { ...meta, items: [{ text }] };
    for (const seed of [1, 2, 3, 7, 20261207]) {
      let out;
      assert.doesNotThrow(() => { out = generateSyntheticControlPacket({ targetPacket: target, seed }); }, `${text} seed ${seed}`);
      assert.equal(out.validation.ok, true, JSON.stringify(out.validation));
      for (const { text: c } of out.packet.items) {
        assert.ok(evalPhase0.isNaturalBarnumItem(c), `완전 문장 · 낱말만으로 조합: ${c}`);
        assert.ok(!LATIN_FILLER_TAIL_RE.test(c), `영숫자 꼬리 없음: ${c}`);
        assert.ok(Math.abs([...c].length / [...text].length - 1) <= 0.1 + 1e-9, `문자 ±10% ${c}`);
        assert.ok(Math.abs(estimatePhase0Tokens(c) / estimatePhase0Tokens(text) - 1) <= 0.1 + 1e-9, `토큰 ±10% ${c}`);
      }
      assert.equal(validateSyntheticControlPacket(target, out.packet).ok, true);
    }
  }
  // 합성 드라이런의 모든 대조 항목도 완전 문장 조합이다
  for (const e of createSyntheticPhase0Study().synthetic_control) {
    for (const { text } of e.control_packet.items) assert.ok(evalPhase0.isNaturalBarnumItem(text), text);
  }
  // 판정기 자체: 음절 중간 절단 · 영숫자 꼬리는 거부
  assert.equal(evalPhase0.isNaturalBarnumItem('사람들과 어울리는 것도 혼자요 10-A/B-check-PM1'), false);
  assert.equal(evalPhase0.isNaturalBarnumItem('계획을 세우면 마음이 놓이는 편입니다'), true);
});

test('GA8 · A2: 2,108자 초안의 공백 1개를 줄바꿈으로 바꾸면 글자 단위 거리 1(어절 단위로 바뀌어 0이 되지 않는다)', () => {
  const words = ['결론부터', '세', '줄로', '정리하고', '견적은', '표로', '비교합니다', '다음', '주', '일정도', '함께', '봅니다'];
  let draft = '';
  for (let i = 0; [...draft].length < 2108; i++) draft += (draft ? ' ' : '') + words[i % words.length];
  draft = [...draft].slice(0, 2108).join('');
  if (draft.endsWith(' ')) draft = `${draft.slice(0, -1)}끝`;
  assert.equal([...draft].length, 2108);
  const at = draft.indexOf(' ', 1000);
  const final = `${draft.slice(0, at)}\n${draft.slice(at + 1)}`;
  const d = computeTextEditDistance(draft, final);
  assert.equal(d.distance, 1, JSON.stringify(d));
  assert.equal(d.unit, 'char');
  assert.equal(d.units, 2108);
  assert.ok(d.ratio > 0 && computeTextEditRatio(draft, final) > 0);
  // 공통 앞뒤가 없는 긴 글끼리도 항상 글자 단위
  const allNewlines = draft.replace(/ /g, '\n');
  const spaces = [...draft].filter(ch => ch === ' ').length;
  const dd = computeTextEditDistance(draft, allNewlines);
  assert.equal(dd.unit, 'char');
  assert.equal(dd.distance, spaces);

  // 층별 순기여: 모티프 전체 패킷 최종본이 공백을 모두 줄바꿈으로 바꾼(수정 비율 ≈ 0.19) 글이면
  // 1층 공통(0.12)보다 수정이 많으므로 불합격해야 한다(어절 단위였다면 0으로 통과)
  const s = createSyntheticPhase0Study();
  for (const r of s.ratings) {
    if (r.condition !== 'motif_full_packet') continue;
    r.draft_text = draft;
    r.final_text = allNewlines;
    delete r.edit_count;
    r.edit_ratio = computeTextEditRatio(draft, allNewlines);
  }
  assert.ok(computeTextEditRatio(draft, allNewlines) > 0.12);
  const layer = gateOf(s, 'layer_contribution');
  assert.equal(layer.pass, false);
  assert.ok(layer.reasons.includes('FULL_PACKET_EDIT_ABOVE_UNIVERSAL_CORE'), layer.reasons.join(','));
});

test('GA9: assignment_plan.square[0] = null이어도 TypeError 없이 불합격 사유를 돌려준다', () => {
  const plan = createLatinSquareAssignments({ participants: 12 });
  const broken = JSON.parse(JSON.stringify(plan));
  broken.square[0] = null;
  let r;
  assert.doesNotThrow(() => { r = validateLatinSquareAssignments(broken); });
  assert.equal(r.ok, false);
  assert.ok(r.reasons.includes('LATIN_ROWS_INVALID'), r.reasons.join(','));
  const s = createSyntheticPhase0Study();
  s.assignment_plan.square[0] = null;
  let result;
  assert.doesNotThrow(() => { result = evaluatePhase0Study(s); });
  assert.equal(result.pass, false);
  assert.ok(result.gates[0].reasons.includes('LATIN_ASSIGNMENT_PLAN_INVALID'), result.gates[0].reasons.join(','));
});

// ── r3 최종(motif-p2-core-pkg-final-r2) 지적 GA4 · GA8 · GA12 회귀 ──

test('GA4 · GA8: Myers 비트병렬 경로는 31/32/33/63/64/65/128/200자 경계를 포함한 무작위 한국어 · 영문 30쌍에서 정확 DP와 100% 같다', () => {
  let x = 20261207;
  const rnd = () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x / 0x100000000; };
  const alphabets = [[...'가나다라마바사 '], [...'abcde XYZ'], [...'가a나b다c ']];
  const cps = s => Int32Array.from(s, ch => ch.codePointAt(0));
  const lengths = [31, 32, 33, 63, 64, 65, 128, 200];
  for (let k = 0; k < 30; k++) {
    const alpha = alphabets[k % alphabets.length];
    const la = lengths[k % lengths.length];
    const lb = k < lengths.length ? lengths[(k * 3 + 1) % lengths.length] : Math.max(1, la + Math.floor(rnd() * 21) - 10);
    let a = '';
    for (let i = 0; i < la; i++) a += alpha[Math.floor(rnd() * alpha.length)];
    // 절반은 a를 조금 고친 b, 절반은 무관한 b
    let b = '';
    if (k % 2 === 0) {
      const arr = [...a];
      for (let e = 0; e < 1 + Math.floor(rnd() * 12); e++) {
        const pos = Math.floor(rnd() * (arr.length + 1));
        const op = Math.floor(rnd() * 3);
        if (op === 0) arr.splice(pos, 0, alpha[Math.floor(rnd() * alpha.length)]);
        else if (op === 1 && arr.length) arr.splice(Math.min(pos, arr.length - 1), 1);
        else if (arr.length) arr[Math.min(pos, arr.length - 1)] = alpha[Math.floor(rnd() * alpha.length)];
      }
      b = arr.join('');
    } else {
      for (let i = 0; i < lb; i++) b += alpha[Math.floor(rnd() * alpha.length)];
    }
    const A = cps(a), B = cps(b);
    const exact = evalPhase0.levenshtein(A, B);
    assert.equal(evalPhase0.myersLevenshtein(A, B), exact, `쌍 ${k}: ${a.length}×${b.length}`);
    assert.equal(evalPhase0.myersLevenshtein(B, A), exact, `쌍 ${k} 뒤집기`);
  }
  assert.equal(evalPhase0.myersLevenshtein(cps(''), cps('abc')), 3);
  assert.equal(evalPhase0.myersLevenshtein(cps('a'.repeat(64)), cps('a'.repeat(64))), 0);
});

test('GA4: 10,000자 글의 앞 120어절 제거 + 끝 120어절 추가는 근삿값이 아니라 정확히 거리 1,200(비율 0.12)이다', () => {
  const draft = '가가가가 '.repeat(120) + '나나나나 '.repeat(400) + '다다다다 '.repeat(400) + '라라라라 '.repeat(400) + '마마마마 '.repeat(400) + '바바바바 '.repeat(280);
  assert.equal([...draft].length, 10000);
  const final = draft.slice('가가가가 '.length * 120) + '사사사사 '.repeat(120);
  const d = computeTextEditDistance(draft, final);
  assert.deepEqual(d, { distance: 1200, units: 10000, ratio: 0.12, unit: 'char' });
  const s = createSyntheticPhase0Study();
  const r0 = s.ratings.find(r => r.condition === 'base_ai');
  r0.draft_text = draft;
  r0.final_text = final;
  delete r0.edit_count;
  r0.edit_ratio = 0.12;
  const res = evaluatePhase0Study(s);
  for (const g of res.gates) assert.ok(!g.reasons.some(x => x.startsWith('RATING_EDIT_EVIDENCE')), `${g.id}: ${g.reasons.join(',')}`);
  assert.equal(res.pass, true, JSON.stringify(res.gates.map(g => [g.id, g.reasons])));
});

test('GA4 · GA8: Myers 계산 한도를 넘는 장문은 근삿값 대신 EDIT_DISTANCE_LIMIT_EXCEEDED를 던지고 평점 관문은 명시적으로 불합격한다', () => {
  const n = Math.ceil(Math.sqrt(evalPhase0.EDIT_MYERS_WORD_OPS_MAX * 32)) + 64;
  let x = 7;
  const rnd = () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x >>> 16; };
  let draft = 'A';
  let final = 'B';
  for (let i = 1; i < n; i++) { draft += String.fromCharCode(0xac00 + (rnd() % 400)); final += String.fromCharCode(0xac00 + (rnd() % 400)); }
  draft += 'Y';
  final += 'Z';
  assert.throws(() => computeTextEditDistance(draft, final), err => err instanceof RangeError && err.code === 'EDIT_DISTANCE_LIMIT_EXCEEDED');
  const s = createSyntheticPhase0Study();
  const r0 = s.ratings.find(r => r.condition === 'motif_full_packet');
  r0.draft_text = draft;
  r0.final_text = final;
  let res;
  assert.doesNotThrow(() => { res = evaluatePhase0Study(s); });
  assert.equal(res.pass, false);
  assert.ok(res.gates.some(g => g.reasons.includes('RATING_EDIT_EVIDENCE_LIMIT_EXCEEDED_1')), JSON.stringify(res.gates.map(g => [g.id, g.reasons])));
});

test('GA12: 단독 시각 · 표기는 자연 반바넘 항목이 아니며, 짧은 혼용 메모 목표도 자연 일반 문구로 정합된다', () => {
  for (const t of ['09:30-10:00', 'Mon/10:00-12:30', 'AM/PM', 'PDF', 'Q&A', 'To-do', 'PDF, Q&A', '09:30-10:00, Keep it simple']) {
    assert.equal(evalPhase0.isNaturalBarnumItem(t), false, t);
  }
  // r4 GA10: 문장 뒤 쉼표로 덧붙인 맥락 없는 시각 · 약어 표기도 거부(notation 단위 자체가 없다)
  for (const t of ['Keep it simple, 09:30-10:00', 'Keep it simple, PDF', 'Keep it simple, AM/PM', 'Short notes work best, Mon/10:00-12:30']) {
    assert.equal(evalPhase0.isNaturalBarnumItem(t), false, t);
  }
  assert.equal(evalPhase0.isNaturalBarnumItem('Keep it simple'), true, '완전한 일반 문장은 허용');
  for (const frag of ['To-do', 'Q&A', 'PDF', 'Mon/10:00-12:30', 'Tue/14:00-15:30', '09:30-10:00', 'AM/PM']) {
    assert.ok(!evalPhase0.BARNUM_LATIN_FRAGMENTS.includes(frag), `단독 표기 ${frag} 제거`);
  }
  assert.equal(evalPhase0.isNaturalBarnumItem('Keep it simple. PDF'), false, '마침표 뒤 표기는 거부');
  const target = { categoryId: 'work_chief', occupationGroup: 'solo_business', generationCohort: '30s', items: [{ text: 'PDF OK, 표 X' }] };
  for (const seed of [1, 7, 20261207]) {
    const { packet } = generateSyntheticControlPacket({ targetPacket: target, seed });
    const text = packet.items[0].text;
    assert.equal(evalPhase0.isNaturalBarnumItem(text), true, text);
    assert.ok(!/^[\d:/\-A-Za-z&]+$/.test(text) || /\s/.test(text), `단독 표기 아님: ${text}`);
    assert.equal(validateSyntheticControlPacket(target, packet).ok, true, text);
  }
  // 합성 연구 전체의 대조 항목도 단독 표기가 없다
  for (const e of createSyntheticPhase0Study().synthetic_control) {
    for (const { text } of e.control_packet.items) assert.ok(evalPhase0.isNaturalBarnumItem(text), text);
  }
});
