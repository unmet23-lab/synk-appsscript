// SYNK 모티프 0단계 핵심 가설 선검증 하네스(무의존 순수 ESM — CA14 · GA18~GA20):
// - 5조건(base_ai, three_line_intro, day1_declared, universal_core_only, motif_full_packet) 5×5 균형 라틴 방진(윌리엄스 설계) 배정
// - 5차원 정합(카테고리 · 직군 · 세대 · 항목 수 · 길이 ±10%) 합성 반바넘 대조 패킷 생성 · 검증
// - 6대 수치 관문 자동 채점(결측 · 0건은 무조건 FAIL, 외부 목표군 solo_founder | beginner | senior 검증)
// 실제 사람 자료는 다루지 않는다. 합성 드라이런 자료는 모두 지어낸 것이다.

export const PHASE0_CONDITIONS = Object.freeze([
  'base_ai',
  'three_line_intro',
  'day1_declared',
  'universal_core_only',
  'motif_full_packet',
]);
export const PHASE0_TARGET_GROUPS = Object.freeze(['solo_founder', 'beginner', 'senior']);
export const PHASE0_REPRESENTATIVE_CATEGORIES = Object.freeze(['work_chief', 'routine_coach', 'warm_companion']);

export const PHASE0_THRESHOLDS = Object.freeze({
  participantsMin: 9,
  participantsMax: 12,
  externalRatioMin: 0.5,
  perCategoryMin: 3,
  tasksPerParticipantMin: 8,
  tasksPerParticipantMax: 10,
  realTaskRatioMin: 0.5,
  crossPerParticipantMin: 2,
  crossTotalMin: 18,
  pairwiseOverallMin: 0.6,
  pairwiseParticipantRatioMin: 0.8,
  syntheticChoiceMin: 0.7,
  lengthTolerance: 0.1,
});

export const PHASE0_GATES = Object.freeze([
  Object.freeze({ id: 'sample_requirements', label: '표본 · 과업 요건' }),
  Object.freeze({ id: 'pairwise_win_rate', label: '쌍대 승률(모티프 전체 대 세 줄 소개)' }),
  Object.freeze({ id: 'layer_contribution', label: '층별 순기여' }),
  Object.freeze({ id: 'day1_declared', label: '첫날 선언 패킷' }),
  Object.freeze({ id: 'synthetic_barnum', label: '5차원 정합 합성 반바넘 승률' }),
  Object.freeze({ id: 'domain_contamination', label: '도메인 오염 0건' }),
]);

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// ── 결정론적 난수(mulberry32) ──
export function createSeededRandom(seed = 20261207) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// 패킷 길이 토큰 추정(compiler.mjs estimateTokens와 같은 보수 규칙의 자립 사본)
export function estimatePhase0Tokens(text) {
  const str = String(text ?? '').trim();
  if (!str) return 0;
  let score = 0;
  for (const ch of str) {
    if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch)) score += 0.85;
    else if (/\s/.test(ch)) score += 0.1;
    else score += 0.35;
  }
  return Math.max(1, Math.ceil(score));
}

/**
 * 홀수 n=5 윌리엄스 균형 라틴 방진(10행: 정방향 5행 + 역방향 5행 → 1차 이월 효과 균형).
 */
export function buildBalancedLatinSquare(conditions = PHASE0_CONDITIONS) {
  const n = conditions.length;
  const base = [];
  for (let k = 0, lo = 0, hi = n - 1; k < n; k++) {
    if (k === 0) base.push(lo++);
    else if (k % 2 === 1) base.push(lo++);
    else base.push(hi--);
  }
  // n=5 → [0, 1, 4, 2, 3]
  const forward = [];
  for (let r = 0; r < n; r++) forward.push(base.map(x => conditions[(x + r) % n]));
  const rows = [...forward];
  if (n % 2 === 1) for (const row of forward) rows.push([...row].reverse());
  return rows;
}

function participantIdOf(p, index) {
  if (typeof p === 'string' && p) return p;
  if (isObject(p)) return String(p.participant_id || p.id || `P${String(index + 1).padStart(2, '0')}`);
  return `P${String(index + 1).padStart(2, '0')}`;
}

/**
 * 참가자별 5조건 균형 라틴 방진 과업 배정표.
 */
export function createLatinSquareAssignments({ participants, tasksPerParticipant = 10, seed = 20261207 } = {}) {
  const list = typeof participants === 'number'
    ? Array.from({ length: participants }, (_, i) => `P${String(i + 1).padStart(2, '0')}`)
    : Array.isArray(participants) ? participants : [];
  if (!list.length || list.length > 200) throw new RangeError('participants는 1~200명이어야 합니다.');
  if (!Number.isSafeInteger(tasksPerParticipant) || tasksPerParticipant < 5 || tasksPerParticipant > 20) {
    throw new RangeError('tasksPerParticipant는 5~20 사이 정수여야 합니다.');
  }
  const rand = createSeededRandom(seed);
  const square = buildBalancedLatinSquare(PHASE0_CONDITIONS);
  const n = PHASE0_CONDITIONS.length;
  const offset = Math.floor(rand() * n);
  const ids = list.map(participantIdOf);
  if (new Set(ids).size !== ids.length) throw new RangeError('participant_id가 중복되었습니다.');

  const realNeeded = Math.ceil(tasksPerParticipant * 0.5);
  const out = ids.map((pid, k) => {
    const rowIndex = (k + offset) % n;
    const forward = square[rowIndex];
    const backward = square[rowIndex + n] || [...forward].reverse();
    const sequence = [];
    for (let b = 0; sequence.length < tasksPerParticipant; b++) {
      const block = b % 2 === 0 ? forward : backward;
      for (const c of block) if (sequence.length < tasksPerParticipant) sequence.push(c);
    }
    const order = shuffled(Array.from({ length: tasksPerParticipant }, (_, i) => i), rand);
    const realSet = new Set(order.slice(0, realNeeded));
    const crossSet = new Set(shuffled(Array.from({ length: tasksPerParticipant }, (_, i) => i), rand).slice(0, 2));
    const tasks = sequence.map((condition, i) => ({
      participant_id: pid,
      task_id: `${pid}-T${String(i + 1).padStart(2, '0')}`,
      task_index: i + 1,
      block: Math.floor(i / n) + 1,
      condition,
      source: realSet.has(i) ? 'past_month_real' : 'standard_set',
      disclosed_after_guide: realSet.has(i),
      cross_domain_unstyled: crossSet.has(i),
    }));
    return { participant_id: pid, row_index: rowIndex, sequence, tasks };
  });
  const plan = {
    version: 1,
    seed,
    conditions: [...PHASE0_CONDITIONS],
    tasks_per_participant: tasksPerParticipant,
    square,
    participants: out,
  };
  return { ...plan, validation: validateLatinSquareAssignments(plan) };
}

function hasDuplicateTaskIndex(tasks) {
  const seen = new Set();
  for (const t of tasks) {
    if (!isObject(t) || t.task_index === undefined || t.task_index === null) continue;
    if (seen.has(t.task_index)) return true;
    seen.add(t.task_index);
  }
  return false;
}

export function validateLatinSquareAssignments(plan) {
  const reasons = [];
  const n = PHASE0_CONDITIONS.length;
  const square = Array.isArray(plan?.square) ? plan.square : [];
  // 정방향 5행: 각 행 · 각 열이 5조건 순열(라틴 방진)
  const forward = square.slice(0, n);
  const isPerm = row => Array.isArray(row) && row.length === n && new Set(row).size === n && row.every(c => PHASE0_CONDITIONS.includes(c));
  // GA9: 행이 하나라도 순열이 아니면(예: square[0] === null) 열 검사(r[col])에 들어가지 않고 불합격 사유만 남긴다(TypeError 0건)
  const rowsValid = forward.length === n && forward.every(isPerm);
  if (!rowsValid) reasons.push('LATIN_ROWS_INVALID');
  for (let col = 0; col < n && rowsValid; col++) {
    if (!isPerm(forward.map(r => r[col]))) reasons.push(`LATIN_COLUMN_${col}_INVALID`);
  }
  // 1차 이월 균형: 정방향+역방향 10행에서 모든 순서쌍(a→b, a≠b)이 정확히 2번
  const pairs = new Map();
  const allRowsArrays = square.every(row => Array.isArray(row));
  if (allRowsArrays) {
    for (const row of square) for (let i = 0; i + 1 < row.length; i++) pairs.set(`${row[i]}>${row[i + 1]}`, (pairs.get(`${row[i]}>${row[i + 1]}`) || 0) + 1);
  }
  const pairCounts = [...pairs.values()];
  if (!allRowsArrays || square.length !== 2 * n || pairs.size !== n * (n - 1) || !pairCounts.every(c => c === 2)) reasons.push('CARRYOVER_UNBALANCED');

  // GD14: 참가자별 실제 과업 순서가 방진의 한 행(정방향 → 역방향 → … 순환)을 그대로 따르는지,
  //       그리고 참가자 전체에서 위치별 조건 · 직전→직후 전이가 균형인지 검증(모두 같은 순서인 조작 배정표 차단)
  const sameRow = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const planParticipants = (Array.isArray(plan?.participants) ? plan.participants : []).filter(isObject);
  const sequences = [];
  for (const p of planParticipants) {
    const tasks = (Array.isArray(p.tasks) ? p.tasks : []).filter(isObject);
    // GA5: 한 참가자의 과업 순번(task_index)이 겹치면 실제 진행 순서를 알 수 없으므로 즉시 불합격
    if (hasDuplicateTaskIndex(tasks)) { reasons.push(`${p.participant_id}:DUPLICATE_TASK_INDEX`); continue; }
    const ordered = tasks.every(t => Number.isSafeInteger(t.task_index))
      ? [...tasks].sort((a, b) => a.task_index - b.task_index)
      : tasks;
    const seq = ordered.map(t => t.condition);
    if (Array.isArray(p.sequence) && !sameRow(p.sequence, seq)) reasons.push(`${p.participant_id}:SEQUENCE_MISMATCH`);
    if (seq.length < n) { reasons.push(`${p.participant_id}:SEQUENCE_TOO_SHORT`); continue; }
    const row = square.find(r => Array.isArray(r) && sameRow(r, seq.slice(0, n)));
    const followsRow = row && seq.every((c, i) => {
      const block = Math.floor(i / n) % 2 === 0 ? row : [...row].reverse();
      return c === block[i % n];
    });
    if (!followsRow) { reasons.push(`${p.participant_id}:SEQUENCE_NOT_LATIN_ROW`); continue; }
    sequences.push(seq);
  }
  const P = sequences.length;
  if (P > 0) {
    const lo = Math.floor(P / n), hi = Math.ceil(P / n);
    for (let pos = 0; pos < n; pos++) {
      const counts = Object.fromEntries(PHASE0_CONDITIONS.map(c => [c, 0]));
      for (const seq of sequences) counts[seq[pos]] += 1;
      if (!PHASE0_CONDITIONS.every(c => counts[c] >= lo && counts[c] <= hi)) reasons.push(`POSITION_${pos}_UNBALANCED`);
    }
    const trans = new Map();
    for (const a of PHASE0_CONDITIONS) for (const b of PHASE0_CONDITIONS) if (a !== b) trans.set(`${a}>${b}`, 0);
    for (const seq of sequences) {
      for (let i = 0; i + 1 < seq.length; i++) if (seq[i] !== seq[i + 1]) trans.set(`${seq[i]}>${seq[i + 1]}`, (trans.get(`${seq[i]}>${seq[i + 1]}`) || 0) + 1);
    }
    const values = [...trans.values()];
    if (Math.max(...values) > 2 * hi || (P >= n && Math.min(...values) < 1)) reasons.push('TRANSITIONS_UNBALANCED');
  }

  for (const p of planParticipants) {
    const tasks = Array.isArray(p.tasks) ? p.tasks : [];
    const counts = Object.fromEntries(PHASE0_CONDITIONS.map(c => [c, 0]));
    for (const t of tasks) counts[t.condition] = (counts[t.condition] || 0) + 1;
    const lo = Math.floor(tasks.length / n), hi = Math.ceil(tasks.length / n);
    if (!PHASE0_CONDITIONS.every(c => counts[c] >= lo && counts[c] <= hi)) reasons.push(`${p.participant_id}:CONDITION_UNBALANCED`);
    const real = tasks.filter(t => t.source === 'past_month_real' && t.disclosed_after_guide === true).length;
    if (!tasks.length || real / tasks.length < 0.5) reasons.push(`${p.participant_id}:REAL_TASKS_UNDER_50`);
    if (tasks.filter(t => t.cross_domain_unstyled === true).length < 2) reasons.push(`${p.participant_id}:CROSS_TASKS_UNDER_2`);
  }
  if (!Array.isArray(plan?.participants) || !plan.participants.length) reasons.push('NO_PARTICIPANTS');
  return { ok: reasons.length === 0, reasons };
}

// ── 합성 반바넘(누구에게나 들어맞는 일반 서술) 대조 패킷 ──
const BARNUM_FRAGMENTS = Object.freeze([
  '때로는 스스로에게 엄격하지만 여유를 찾으려 합니다',
  '새로운 일에 관심이 많지만 신중하게 판단합니다',
  '혼자 정리할 시간이 있으면 더 잘 집중합니다',
  '중요한 결정 앞에서는 근거를 한 번 더 확인합니다',
  '칭찬보다 구체적인 다음 단계를 더 반깁니다',
  '바쁠 때는 핵심부터 보고 싶어 합니다',
  '익숙한 방식이 편하지만 변화도 받아들입니다',
  '상대의 말투에 따라 기분이 조금 달라집니다',
  '계획을 세우면 마음이 놓이는 편입니다',
  '가끔은 미뤄 둔 일이 마음에 걸립니다',
  '자신의 가능성을 아직 다 쓰지 못했다고 느낍니다',
  '겉으로는 차분해 보여도 속으로는 고민이 많습니다',
  '분명한 예시가 있으면 이해가 빨라집니다',
  '너무 긴 설명은 중간에 집중이 흐려집니다',
  '스스로 납득해야 움직이는 편입니다',
  '작은 성취가 쌓이면 의욕이 살아납니다',
  '사람들과 어울리는 것도 혼자 있는 것도 좋아합니다',
  '처음 보는 문제는 전체 흐름부터 파악하려 합니다',
  '실수를 줄이려고 마지막에 한 번 더 살핍니다',
  '마감이 다가오면 집중력이 올라갑니다',
  '좋은 결과를 위해 기준을 조금 높게 잡습니다',
  '도움을 청하기 전에 먼저 혼자 해 보려 합니다',
  '정리된 목록을 보면 마음이 편해집니다',
  '감정과 논리 사이에서 균형을 찾으려 합니다',
  '익숙한 자리에서 더 솔직해집니다',
  '배운 것을 바로 써먹을 때 보람을 느낍니다',
  '선택지가 많으면 오히려 고민이 길어집니다',
  '꾸준함이 중요하다는 것을 알고 있습니다',
  '상황에 맞게 말의 온도를 조절합니다',
  '피곤할 때는 짧고 분명한 안내가 좋습니다',
  '하고 싶은 일과 해야 할 일 사이에서 자주 고민합니다',
  '남들이 모르는 자신만의 기준이 있습니다',
]);
const BARNUM_FILLERS = Object.freeze(['대체로', '꾸준히', '차분히', '가끔은', '보통', '조금씩', '자연스럽게', '편하게']);
// GA7: 영문 약어 · 도구 표기가 자연스럽게 녹아든 일반(누구에게나 들어맞는) 완전 문장 — 영문 · 숫자가 섞인 목표 항목 정합용
export const BARNUM_MIXED_FRAGMENTS = Object.freeze([
  '중요한 일정이나 메모는 PDF나 CSV처럼 정리된 형식을 선호합니다',
  '메신저나 메일 공유는 핵심 3줄로 먼저 정리해 두는 편입니다',
  '새 도구나 API 흐름을 볼 때는 간단한 예시부터 확인합니다',
  '업무 체크리스트와 요약은 한눈에 보이는 표 구성을 좋아합니다',
  '일정과 할 일은 오전 AM과 오후 PM으로 나눠 살펴보는 편입니다',
  'To-do 목록은 짧게 적어 두면 마음이 편합니다',
  '긴 문서는 1쪽 요약부터 읽고 싶어 합니다',
  'Q&A 형식으로 정리하면 이해가 빨라집니다',
  '자료는 PDF 한 장으로 받는 쪽이 편합니다',
  '숫자는 KPI처럼 한 줄로 보이면 좋습니다',
  '주 1회 정도는 계획을 다시 살펴봅니다',
  '메모 앱에 아이디어를 짧게 남겨 둡니다',
  'PPT보다 짧은 메모가 편할 때가 있습니다',
  '하루 To-do는 3개 정도가 적당하다고 느낍니다',
  '파일 이름에 날짜를 붙여 두면 마음이 놓입니다',
  'Excel 표로 비교하면 판단이 쉬워집니다',
  'URL이나 링크는 따로 모아 두는 편입니다',
  '회의 전에는 3분 정도 메모를 훑어봅니다',
]);
// GA7: 영문 · 숫자 밀도가 높은 짧은 목표 항목용 짧은 혼용 완전 문장(메모체 명사형 종결 포함)
export const BARNUM_MIXED_SHORT_FRAGMENTS = Object.freeze([
  'To-do 3개, PDF 1장이면 됩니다',
  'PDF 1장이면 충분합니다',
  'To-do 3개면 충분합니다',
  'AM에 집중이 잘 됩니다',
  'CSV 표가 보기 편합니다',
  'Q&A로 보면 빠릅니다',
  'KPI는 표로 보면 편합니다',
  'Weekly 메모가 편합니다',
  'Weekly To-do는 짧게 정리',
  'To-do list는 짧게 정리',
  'Q&A 메모는 PDF로',
  'AM/PM 일정 메모 정리',
]);
// GA7 · r4 GA10: 영문 목표 항목 정합용 일반 영문 완전 문장만 둔다(맥락 없는 단독 약어 · 시각 표기는 두지 않는다)
export const BARNUM_LATIN_FRAGMENTS = Object.freeze([
  'Short notes work best',
  'Plan the week on Monday',
  'Keep it simple',
  'One step at a time',
  'Check the summary first',
  'Review drafts twice',
  'Lists help me focus',
  'Clear examples help',
  'Small wins add up',
  'Big picture first, details later',
  'Notes before meetings',
  'Simple charts help',
  'Calm and clear replies feel better',
]);
// GA7 · A3: 붙여 쓰기가 많은(공백이 적은) 자연 한국어 일반 서술 — 띄어쓰기 적은 목표 항목의 토큰 밀도 정합용
export const BARNUM_DENSE_FRAGMENTS = Object.freeze([
  '하루일정은 아침에미리정리해두는편입니다',
  '주간업무계획은 월요일오전에 정리합니다',
  '중요한약속은 달력에바로적어둡니다',
  '생각이많아질때는 산책으로마음을정리합니다',
  '새로운일은 작은단계부터차근차근시작합니다',
  '마감전에는 한번더꼼꼼히확인하는편입니다',
  '좋아하는일을할때는 시간가는줄모릅니다',
  '피곤한날에는 일찍쉬는것이도움이됩니다',
  '정리된목록을보면 마음이편안해집니다',
  '익숙한자리에서는 더솔직해지는편입니다',
  '혼자만의시간이 있어야힘이납니다',
  '작은성취가쌓이면 의욕이살아납니다',
  '처음보는문제는 전체흐름부터살펴봅니다',
  '칭찬보다는 구체적인다음단계가좋습니다',
]);
// 짧은 목표 항목(한두 낱말)용 일반 낱말: 부사는 한국어 문장 앞에 붙일 수 있고, 맞장구 낱말은 단독 항목으로만 쓴다
const BARNUM_ADVERBS = Object.freeze([...BARNUM_FILLERS, '편히', '천천히', '간단히']);
const BARNUM_INTERJECTIONS = Object.freeze(['네', '예', '좋아요', '괜찮아요', '그럭저럭']);
// 아주 짧은 혼용 목표 항목용 메모체 낱말 묶음(단독 항목으로만 쓴다)
// GA12: 'PDF OK, 표 X' 같은 짧은 혼용 메모 목표도 단독 시각 · 표기 없이 자연 일반 문구로 정합되게 짧은 혼용 · 영문 선호 문구를 둔다.
const BARNUM_MEMO_PHRASES = Object.freeze([
  '3줄 요약', 'PDF 정리', 'To-do 메모', '메모 OK', 'Q&A 정리', 'AM 일정', 'PM 휴식', '1쪽 요약', 'CSV 표', 'PDF로', '요약 1장', 'Weekly 점검',
  'PDF 요약 OK', '짧은 표 선호', '핵심 요약 OK', '메모 간단히', 'Brief notes', 'Short list',
  // 공백이 적은 영문 · 숫자 위주 목표(예: 'B2B/09:00-11:30')용 일반 영문 선호 문구
  'Weekly checklist', 'Monthly overview', 'Simple checklist', 'Daily to-do list', 'Clear summaries',
]);

function packetItemsText(packet) {
  const items = Array.isArray(packet) ? packet : Array.isArray(packet?.items) ? packet.items : [];
  return items.map(it => (typeof it === 'string' ? it : String(it?.text ?? ''))).map(t => t.trim()).filter(Boolean);
}

function totalChars(texts) {
  return texts.reduce((acc, t) => acc + [...t].length, 0);
}
function totalTokens(texts) {
  return texts.reduce((acc, t) => acc + estimatePhase0Tokens(t), 0);
}

// GE11: 문장부호 · 기호 · 공백 제거 + NFKC + 소문자 정규화
export function normalizeLeakText(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '');
}
function charBigrams(text) {
  const chars = [...text];
  const out = new Set();
  if (chars.length === 1) out.add(chars[0]);
  for (let i = 0; i + 1 < chars.length; i++) out.add(chars[i] + chars[i + 1]);
  return out;
}
export function bigramJaccard(a, b) {
  const A = charBigrams(normalizeLeakText(a));
  const B = charBigrams(normalizeLeakText(b));
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const g of A) if (B.has(g)) inter += 1;
  return inter / (A.size + B.size - inter);
}
export const LEAK_SIMILARITY_MAX = 0.7;
function isLeakedItem(controlText, targetText) {
  if (controlText === targetText) return true;
  const c = normalizeLeakText(controlText);
  const t = normalizeLeakText(targetText);
  if (!c || !t) return c === t;
  if (c === t) return true;
  // 본인 항목이 통째로 들어 있으면(앞뒤에 말만 덧붙인 사본) 누설
  if ([...t].length >= 4 && c.includes(t)) return true;
  return bigramJaccard(c, t) >= LEAK_SIMILARITY_MAX;
}

/**
 * 5차원 정합 검증(GA19): 카테고리 · 직군 · 세대 동일, 항목 수 동일, 문자 · 토큰 길이 ±10%.
 */
export function validateSyntheticControlPacket(target, control, { tolerance = PHASE0_THRESHOLDS.lengthTolerance, verifyProvenance = true } = {}) {
  const t = isObject(target) ? target : {};
  const c = isObject(control) ? control : {};
  const tItems = packetItemsText(t);
  const cItems = packetItemsText(c);
  const tChars = totalChars(tItems), cChars = totalChars(cItems);
  const tTok = totalTokens(tItems), cTok = totalTokens(cItems);
  const charRatio = tChars > 0 ? cChars / tChars : 0;
  const tokenRatio = tTok > 0 ? cTok / tTok : 0;
  const present = v => typeof v === 'string' && v.length > 0;
  const checks = {
    category_match: present(t.categoryId) && t.categoryId === c.categoryId,
    occupation_match: present(t.occupationGroup) && t.occupationGroup === c.occupationGroup,
    generation_match: present(t.generationCohort) && t.generationCohort === c.generationCohort,
    item_count_match: tItems.length > 0 && tItems.length === cItems.length,
    length_within_tolerance: tChars > 0 && Math.abs(charRatio - 1) <= tolerance + 1e-9 && Math.abs(tokenRatio - 1) <= tolerance + 1e-9,
    // GE11: 완전 일치뿐 아니라 문장부호 · 공백을 지운 정규화 비교와 2-gram Jaccard ≥ 0.7 유사도까지 차단
    no_target_leak: cItems.every(ci => tItems.every(ti => !isLeakedItem(ci, ti))),
    // GA30: 생성 근거(합성 반바넘 생성기 · 정수 씨앗)가 있어야 한다(손으로 고른 대조 패킷 차단)
    // GA6 · A1: 자기 신고(kind · seed)만 믿지 않고 같은 목표 패킷 · 씨앗으로 생성기를 다시 돌려 항목 글이 정확히 같은지 대조한다
    //           (다른 참가자 본인 패킷 항목에 kind · seed만 붙인 위조 차단)
    provenance_valid: c.kind === 'synthetic_barnum_control' && Number.isSafeInteger(c.seed)
      && (!verifyProvenance || regeneratedItemsMatch(t, c.seed, tolerance, cItems)),
  };
  return {
    ok: Object.values(checks).every(Boolean),
    checks,
    char_ratio: Math.round(charRatio * 1000) / 1000,
    token_ratio: Math.round(tokenRatio * 1000) / 1000,
  };
}

function regeneratedItemsMatch(target, seed, tolerance, cItems) {
  let regenerated;
  try {
    regenerated = generateSyntheticControlPacket({ targetPacket: target, seed, tolerance, verifyProvenance: false });
  } catch {
    return false;
  }
  const expected = packetItemsText(regenerated.packet);
  return expected.length === cItems.length && expected.every((text, i) => text === cItems[i]);
}

// GA7 · A3: 대조 항목은 완전한 문장 · 낱말 단위로만 조합한다(음절 중간 자르기 · 뜻 없는 영숫자 꼬리 금지).
// 점수는 estimatePhase0Tokens와 같은 규칙을 0.05 단위 정수로 센다(한글 17 · 공백 2 · 그 밖 7).
const unitScore20 = text => {
  let s = 0;
  for (const ch of text) s += /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch) ? 17 : (/\s/.test(ch) ? 2 : 7);
  return s;
};
const BARNUM_UNITS = Object.freeze([
  ...BARNUM_FRAGMENTS.map(text => ({ text, kind: 'sentence' })),
  ...BARNUM_MIXED_FRAGMENTS.map(text => ({ text, kind: 'sentence' })),
  ...BARNUM_MIXED_SHORT_FRAGMENTS.map(text => ({ text, kind: 'sentence' })),
  ...BARNUM_DENSE_FRAGMENTS.map(text => ({ text, kind: 'sentence' })),
  ...BARNUM_LATIN_FRAGMENTS.map(text => ({ text, kind: 'sentence' })),
  ...BARNUM_ADVERBS.map(text => ({ text, kind: 'word', prefixable: true })),
  ...BARNUM_INTERJECTIONS.map(text => ({ text, kind: 'word', prefixable: false })),
  ...BARNUM_MEMO_PHRASES.map(text => ({ text, kind: 'word', prefixable: false })),
].map(u => Object.freeze({ ...u, c: [...u.text].length, s: unitScore20(u.text) })));
// 조합 문법: [낱말(부사) + ' '] 문장 { ('. ' | ', ') 문장 } [.] — 낱말은 맨 앞(뒤에 문장) 또는 단독으로만.
// r4 GA10: 맥락 없는 일정 · 약어 표기(notation) 단위는 없다 — 모든 단위는 완전 문장(sentence) 또는 메모 구절 · 부사(word)다.
const SENTENCE_JOINERS = Object.freeze(['. ', ', ']);
const WORD_JOINERS = Object.freeze([' ']);
const ENDINGS = Object.freeze(['', '.']);
const joinersAfter = u => (u.kind === 'word' ? WORD_JOINERS : SENTENCE_JOINERS);
const HANGUL_RE = /[가-힣]/;
// r4 GA10: 단위는 sentence · word 둘뿐이다(맥락 없는 시각 · 약어를 문장 뒤에 덧붙이는 경로 없음).
// eslint-disable-next-line no-unused-vars
const structureOk = (units, end, joins = null) => units.length > 0
  && units.every(u => u.kind === 'sentence' || u.kind === 'word')
  && units.every((u, i) => (
    u.kind !== 'word' || (i === 0 && (units.length === 1
      || (u.prefixable && units[1].kind === 'sentence' && HANGUL_RE.test(units[1].text))))
  )) && (end === '' || units[units.length - 1].kind === 'sentence');

/**
 * GA7: 대조 항목 글이 합성 반바넘 단위(완전 문장 · 일반 낱말)를 허용된 이음표로만 이어 붙인 것인지 확인한다.
 */
export function isNaturalBarnumItem(text) {
  const str = String(text ?? '');
  const parse = (body, end) => {
    // 가능한 모든 단위 열을 찾아 문법(structureOk)을 만족하는 것이 하나라도 있으면 참
    const walk = (pos, units, joins) => {
      for (const u of BARNUM_UNITS) {
        if (!body.startsWith(u.text, pos)) continue;
        const after = pos + u.text.length;
        const next = [...units, u];
        if (after === body.length) { if (structureOk(next, end, joins)) return true; continue; }
        if (units.length >= 12) continue;
        for (const j of joinersAfter(u)) if (body.startsWith(j, after) && walk(after + j.length, next, [...joins, j])) return true;
      }
      return false;
    };
    return body.length > 0 && walk(0, [], []);
  };
  return parse(str, '') || (str.endsWith('.') && parse(str.slice(0, -1), '.'));
}

function fitItemDual(targetText, rand, used, tolerance, allTargets = [targetText]) {
  const tc = [...targetText].length;
  const tk = estimatePhase0Tokens(targetText);
  const cLo = Math.ceil(tc * (1 - tolerance) - 1e-9);
  const cHi = Math.floor(tc * (1 + tolerance) + 1e-9);
  const kLo = Math.max(1, Math.ceil(tk * (1 - tolerance) - 1e-9));
  const kHi = Math.floor(tk * (1 + tolerance) + 1e-9);
  const sOk = s => s > (kLo - 1) * 20 && s <= kHi * 20;
  const pool = shuffled(BARNUM_UNITS, rand);
  const rank = new Map(pool.map((u, i) => [u, i]));
  const byLen = new Map();
  for (const u of pool) { if (!byLen.has(u.c)) byLen.set(u.c, []); byLen.get(u.c).push(u); }
  const err = (c, s) => Math.max(Math.abs(c / tc - 1), Math.abs(Math.max(1, Math.ceil(s / 20 - 1e-9)) / tk - 1));
  const verify = text => !allTargets.some(t => isLeakedItem(text, t))
    && Math.abs([...text].length / tc - 1) <= tolerance + 1e-9
    && Math.abs(estimatePhase0Tokens(text) / tk - 1) <= tolerance + 1e-9;
  const pick = (cands) => {
    cands.sort((x, y) => x.err - y.err || x.usedCount - y.usedCount || x.order - y.order);
    for (const cand of cands) if (verify(cand.text)) return cand;
    return null;
  };
  const build = (units, joins, end) => units.map((u, i) => u.text + (i < joins.length ? joins[i] : '')).join('') + end;
  const usedCount = units => units.filter(u => used.has(u.text)).length;

  // 앞부분(prefix)이 정해져 있을 때 1~3개 단위를 더 붙여 맞춘다
  const search = (prefix, prefixC, prefixS) => {
    const lastJoin = prefix.length ? joinersAfter(prefix[prefix.length - 1]) : [''];
    const distinct = units => new Set(units.map(u => u.text)).size === units.length;
    for (let k = 1; k <= 3; k++) {
      const cands = [];
      let order = 0;
      const push = (units, joins, end, c, s) => {
        if (!distinct(units) || !structureOk(units, end, joins)) return;
        const text = build(units, joins, end);
        cands.push({ text, units, err: err(c, s), usedCount: usedCount(units), order: order++ });
      };
      for (const pj of lastJoin) {
        const baseC = prefixC + [...pj].length;
        const baseS = prefixS + unitScore20(pj);
        for (const end of ENDINGS) {
          const eC = [...end].length, eS = unitScore20(end);
          if (k === 1) {
            for (const u of pool) {
              const c = baseC + u.c + eC, s = baseS + u.s + eS;
              if (c >= cLo && c <= cHi && sOk(s)) push([...prefix, u], [...prefixJoins(prefix, pj)], end, c, s);
            }
          } else if (k === 2) {
            for (const u of pool) {
              for (const j of joinersAfter(u)) {
                const midC = baseC + u.c + [...j].length + eC;
                const midS = baseS + u.s + unitScore20(j) + eS;
                for (let len = Math.max(1, cLo - midC); len <= cHi - midC; len++) {
                  for (const v of byLen.get(len) || []) {
                    const s = midS + v.s;
                    if (sOk(s)) push([...prefix, u, v], [...prefixJoins(prefix, pj), j], end, midC + v.c, s);
                  }
                }
              }
            }
          } else {
            for (const u of pool) {
              for (const j1 of joinersAfter(u)) {
                const c1 = baseC + u.c + [...j1].length, s1 = baseS + u.s + unitScore20(j1);
                if (c1 >= cHi) continue;
                for (const v of pool) {
                  for (const j2 of joinersAfter(v)) {
                    const midC = c1 + v.c + [...j2].length + eC;
                    const midS = s1 + v.s + unitScore20(j2) + eS;
                    for (let len = Math.max(1, cLo - midC); len <= cHi - midC; len++) {
                      for (const w of byLen.get(len) || []) {
                        const s = midS + w.s;
                        if (sOk(s)) push([...prefix, u, v, w], [...prefixJoins(prefix, pj), j1, j2], end, midC + w.c, s);
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      const best = pick(cands);
      if (best) return best;
    }
    return null;
  };
  // prefix 단위 사이 이음표(문장 뒤는 '. ')와 마지막 prefix 뒤 이음표 pj
  const prefixJoins = (prefix, pj) => {
    const out = [];
    for (let i = 0; i + 1 < prefix.length; i++) out.push(joinersAfter(prefix[i])[0]);
    if (prefix.length) out.push(pj);
    return out;
  };

  let found = search([], 0, 0);
  if (!found) {
    // 긴 목표 항목: 목표의 글자당 토큰 밀도에 가장 가까운 완전 문장을 차례로 앞에 두고 나머지를 1~3개 단위로 맞춘다
    const density = (tk * 20) / tc;
    const sentences = pool.filter(u => u.kind === 'sentence' && u.c >= 8)
      .sort((x, y) => Math.abs(x.s / x.c - density) - Math.abs(y.s / y.c - density) || (used.has(x.text) - used.has(y.text)) || rank.get(x) - rank.get(y));
    const prefix = [];
    let pc = 0, ps = 0;
    for (const u of sentences) {
      if (found) break;
      const j = prefix.length ? joinersAfter(prefix[prefix.length - 1])[0] : '';
      const nc = pc + [...j].length + u.c;
      if (nc > cHi - 4) continue;
      prefix.push(u);
      pc = nc;
      ps += unitScore20(j) + u.s;
      if (cHi - pc <= 80) found = search(prefix, pc, ps);
    }
  }
  if (!found) return null;
  for (const u of found.units) used.add(u.text);
  return found.text;
}

/**
 * 합성 반바넘 대조 패킷 생성(실제 타인 자료 없이 5차원 정합).
 * GD13 · Carbon D7: 문자 수와 estimatePhase0Tokens 토큰 수가 동시에 ±10% 안에 들어야 하며,
 * 필수 메타(카테고리 · 직군 · 세대)가 없거나 최종 검증이 실패하면 예외를 던진다.
 */
export function generateSyntheticControlPacket({ targetPacket, categoryId, occupationGroup, generationCohort, seed = 20261207, tolerance = PHASE0_THRESHOLDS.lengthTolerance, verifyProvenance = true } = {}) {
  const target = {
    categoryId: categoryId ?? targetPacket?.categoryId ?? targetPacket?.category_id ?? null,
    occupationGroup: occupationGroup ?? targetPacket?.occupationGroup ?? targetPacket?.occupation_group ?? null,
    generationCohort: generationCohort ?? targetPacket?.generationCohort ?? targetPacket?.generation_cohort ?? null,
    items: packetItemsText(targetPacket),
  };
  if (!target.items.length) throw new TypeError('targetPacket.items가 비어 있습니다.');
  for (const key of ['categoryId', 'occupationGroup', 'generationCohort']) {
    if (typeof target[key] !== 'string' || !target[key]) throw new TypeError(`합성 대조 패킷 필수 메타 ${key}가 없습니다.`);
  }
  const rand = createSeededRandom(seed);
  const used = new Set();
  const items = target.items.map(t => fitItemDual(t, rand, used, tolerance, target.items));
  if (items.some(text => typeof text !== 'string' || !text)) {
    throw new RangeError('합성 대조 패킷 5차원 정합 실패: 완전 문장 조합으로 길이 · 토큰 ±허용 오차를 맞추지 못했습니다.');
  }
  const packet = {
    kind: 'synthetic_barnum_control',
    categoryId: target.categoryId,
    occupationGroup: target.occupationGroup,
    generationCohort: target.generationCohort,
    seed,
    items: items.map(text => ({ text })),
    char_length: totalChars(items),
    token_estimate: totalTokens(items),
  };
  // 재귀 방지: 생성 직후 자기 검증에서는 재생성 대조(provenance)를 다시 돌리지 않는다(같은 결정론 산출물이므로 동치)
  const validation = validateSyntheticControlPacket(target, packet, { tolerance, verifyProvenance: false });
  if (validation.ok !== true) {
    throw new RangeError(`합성 대조 패킷 5차원 정합 실패: ${JSON.stringify(validation)}`);
  }
  return { packet, validation };
}

// ── 6대 관문 채점 ──
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const round3 = x => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);
const listOf = v => (Array.isArray(v) ? v.filter(isObject) : []);

function gateResult(id, pass, metrics, reasons) {
  const meta = PHASE0_GATES.find(g => g.id === id);
  return { id, label: meta?.label || id, pass: pass && reasons.length === 0, metrics, reasons };
}

function registeredIds(study) {
  return new Set(listOf(study?.participants).map(p => p.participant_id).filter(id => typeof id === 'string' && id));
}

// GD9: 과업은 고유 task_id 기준으로만 센다(중복 task_id는 그 자체로 불합격 사유)
function taskIndex(study) {
  const tasks = listOf(study?.tasks);
  const byId = new Map();
  const duplicates = new Set();
  const invalidIds = [];
  for (const t of tasks) {
    if (typeof t.task_id !== 'string' || !t.task_id) { invalidIds.push(t); continue; }
    if (byId.has(t.task_id)) duplicates.add(t.task_id);
    else byId.set(t.task_id, t);
  }
  return { tasks, byId, unique: [...byId.values()], duplicates: [...duplicates], invalidIds };
}

const isValidTask = t => t.valid !== false;
const isCrossTask = t => t.cross_domain_unstyled === true && isValidTask(t);

function evaluateSample(study, T) {
  const reasons = [];
  const participants = listOf(study?.participants);
  const { unique, duplicates, invalidIds } = taskIndex(study);
  const n = participants.length;
  if (n < T.participantsMin || n > T.participantsMax) reasons.push(`PARTICIPANTS_${n}_OUT_OF_${T.participantsMin}_${T.participantsMax}`);
  const ids = participants.map(p => p.participant_id);
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) reasons.push('PARTICIPANT_ID_INVALID');
  if (duplicates.length) reasons.push(`DUPLICATE_TASK_ID_${duplicates.length}`);
  if (invalidIds.length) reasons.push(`TASK_ID_MISSING_${invalidIds.length}`);
  const registered = new Set(ids);
  const unknownTasks = unique.filter(t => !registered.has(t.participant_id));
  if (unknownTasks.length) reasons.push(`TASK_PARTICIPANT_UNKNOWN_${unknownTasks.length}`);
  const external = participants.filter(p => p.external === true);
  const badExternal = external.filter(p => !PHASE0_TARGET_GROUPS.includes(p.target_group));
  if (badExternal.length) reasons.push('EXTERNAL_TARGET_GROUP_INVALID');
  const validExternal = external.length - badExternal.length;
  const externalRatio = n ? validExternal / n : 0;
  if (externalRatio < T.externalRatioMin) reasons.push('EXTERNAL_UNDER_50');
  const perCategory = Object.fromEntries(PHASE0_REPRESENTATIVE_CATEGORIES.map(c => [c, participants.filter(p => p.category_id === c).length]));
  for (const [c, count] of Object.entries(perCategory)) if (count < T.perCategoryMin) reasons.push(`CATEGORY_${c}_UNDER_${T.perCategoryMin}`);
  // E2 · GE7: 유효 과업의 조건은 5조건(base_ai 포함) 안에 있어야 한다
  const badCondition = unique.filter(t => isValidTask(t) && !PHASE0_CONDITIONS.includes(t.condition));
  if (badCondition.length) reasons.push(`TASK_CONDITION_INVALID_${badCondition.length}`);
  // E2 · GE7: 참가자별 라틴 방진 순서 · 조건 개수 균형 · 위치 · 전이 균형(배정표 검증기 재사용)
  const latin = validateLatinSquareAssignments({
    square: buildBalancedLatinSquare(PHASE0_CONDITIONS),
    // GA6 · GA12: 중단한 무효 시도(valid: false)는 방진 순서 검증에서 뺀다(유효 과업만 행을 따라야 한다)
    participants: ids.filter(id => typeof id === 'string' && id).map(id => ({ participant_id: id, tasks: unique.filter(t => t.participant_id === id && isValidTask(t)) })),
  });
  for (const r of latin.reasons) {
    if (r.endsWith(':REAL_TASKS_UNDER_50') || r.endsWith(':CROSS_TASKS_UNDER_2') || r === 'NO_PARTICIPANTS') continue; // 아래에서 유효 과업 기준으로 따로 잰다
    reasons.push(`LATIN_${r}`);
  }
  // GA28: 승인된 배정표(study.assignment_plan)가 있어야 하고, 참가자별 실제 유효 과업 순서가
  //       그 참가자에게 배정된 바로 그 행(sequence)과 일치해야 한다(행을 통째로 맞바꾼 조작 차단)
  for (const r of assignmentPlanReasons(study, ids, unique)) reasons.push(r);
  // E2: 5조건 평점이 빠짐없이(유효 과업마다 정확히 1건, 수정량 포함) 있어야 한다
  for (const r of ratingsAudit(study, [...PHASE0_CONDITIONS]).reasons) reasons.push(`ALL_CONDITIONS_${r}`);
  let crossTotal = 0;
  const perParticipant = {};
  for (const id of ids) {
    // E1 · GE8: valid !== false인 유효 과업만 과업 수 · 실제 과업 비율 · 교차 과업에 센다
    const mine = unique.filter(t => t.participant_id === id && isValidTask(t));
    // GA5: 유효 과업끼리 task_index가 겹치면 즉시 불합격
    if (hasDuplicateTaskIndex(mine)) reasons.push(`${id}:DUPLICATE_TASK_INDEX`);
    const conditionsMine = new Set(mine.map(t => t.condition));
    for (const c of PHASE0_CONDITIONS) if (!conditionsMine.has(c)) reasons.push(`${id}:CONDITION_MISSING_${c}`);
    const real = mine.filter(t => t.source === 'past_month_real' && t.disclosed_after_guide === true).length;
    const cross = mine.filter(isCrossTask).length;
    crossTotal += cross;
    perParticipant[id] = { tasks: mine.length, real_ratio: round3(mine.length ? real / mine.length : 0), cross };
    if (mine.length < T.tasksPerParticipantMin || mine.length > T.tasksPerParticipantMax) reasons.push(`${id}:TASKS_${mine.length}_OUT_OF_RANGE`);
    if (!mine.length || real / mine.length < T.realTaskRatioMin) reasons.push(`${id}:REAL_TASKS_UNDER_50`);
    if (cross < T.crossPerParticipantMin) reasons.push(`${id}:CROSS_UNDER_${T.crossPerParticipantMin}`);
  }
  if (crossTotal < T.crossTotalMin) reasons.push(`CROSS_TOTAL_${crossTotal}_UNDER_${T.crossTotalMin}`);
  return gateResult('sample_requirements', n > 0, {
    participants: n,
    unique_tasks: unique.length,
    duplicate_task_ids: duplicates,
    external_ratio: round3(externalRatio),
    per_category: perCategory,
    cross_total: crossTotal,
    per_participant: perParticipant,
  }, reasons);
}

function assignmentPlanReasons(study, ids, unique) {
  const out = [];
  const plan = study?.assignment_plan;
  if (!isObject(plan)) return ['LATIN_ASSIGNMENT_PLAN_MISSING'];
  const planParticipants = Array.isArray(plan.participants) ? plan.participants : [];
  const assigned = new Map();
  let malformed = !Array.isArray(plan.square) || !planParticipants.length;
  for (const p of planParticipants) {
    const ok = isObject(p) && typeof p.participant_id === 'string' && p.participant_id
      && Array.isArray(p.sequence) && p.sequence.length > 0 && p.sequence.every(c => PHASE0_CONDITIONS.includes(c));
    if (!ok || assigned.has(p.participant_id)) { malformed = true; continue; }
    assigned.set(p.participant_id, p.sequence);
  }
  if (!malformed) {
    // 배정표 자체도 균형 라틴 방진이어야 한다(행 · 열 · 이월 · 위치 · 전이 균형)
    const check = validateLatinSquareAssignments({
      square: plan.square,
      participants: [...assigned].map(([participant_id, sequence]) => ({
        participant_id,
        sequence,
        tasks: sequence.map((condition, i) => ({ condition, task_index: i + 1 })),
      })),
    });
    if (check.reasons.some(r => !r.endsWith(':REAL_TASKS_UNDER_50') && !r.endsWith(':CROSS_TASKS_UNDER_2'))) malformed = true;
  }
  if (malformed) return ['LATIN_ASSIGNMENT_PLAN_INVALID'];
  for (const id of ids) {
    if (typeof id !== 'string' || !id) continue;
    const sequence = assigned.get(id);
    const mine = unique.filter(t => t.participant_id === id && isValidTask(t));
    const ordered = mine.every(t => Number.isSafeInteger(t.task_index)) ? [...mine].sort((a, b) => a.task_index - b.task_index) : mine;
    const actual = ordered.map(t => t.condition);
    // 배정 행의 앞부분과 정확히 일치해야 한다(과업 수가 배정보다 적은 참가자는 앞에서부터 순서대로 진행한 경우만 인정)
    const matches = Array.isArray(sequence) && actual.length > 0 && actual.length <= sequence.length && actual.every((c, i) => c === sequence[i]);
    if (!matches) out.push(`${id}:LATIN_ASSIGNED_ROW_MISMATCH`);
  }
  return out;
}

function evaluatePairwise(study, T) {
  const reasons = [];
  const participants = listOf(study?.participants);
  const registered = registeredIds(study);
  const list = listOf(study?.pairwise);
  const { byId } = taskIndex(study);
  const relevant = [];
  const unknown = new Set();
  let invalidTasks = 0;
  // GE9: (participant_id, task_id) · comparison_id 중복은 거부(같은 승리 행 복제로 승률 부풀리기 차단)
  const seenPairs = new Set();
  const seenComparisons = new Set();
  let duplicates = 0;
  let missingTaskIds = 0;
  for (const p of list) {
    // GD10 · Carbon D5: 등록되지 않은 참가자의 비교 레코드는 거부
    if (!registered.has(p.participant_id)) { unknown.add(String(p.participant_id ?? '?')); continue; }
    // CA1: 대상 쌍(motif_full_packet ↔ three_line_intro)이 아닌 비교는 task_id · 중복 검사 전에 건너뛴다
    //      (다른 조건 쌍 비교가 같은 task_id를 써도 대상 비교가 거짓 중복으로 버려지지 않게)
    const pair = [p.left, p.right];
    if (!(pair.includes('motif_full_packet') && pair.includes('three_line_intro'))) continue;
    if (typeof p.task_id !== 'string' || !p.task_id) { missingTaskIds += 1; continue; }
    const pairKey = `${p.participant_id}\u0000${p.task_id}`;
    const hasCid = typeof p.comparison_id === 'string' && p.comparison_id !== '';
    if (seenPairs.has(pairKey) || (hasCid && seenComparisons.has(p.comparison_id))) { duplicates += 1; continue; }
    seenPairs.add(pairKey);
    if (hasCid) seenComparisons.add(p.comparison_id);
    // GA4: 비교 과업은 study.tasks에 있는 그 참가자 본인의 유효 과업이어야 한다
    //      (중단한 무효 시도 · 다른 참가자 과업 · 등록되지 않은 임의 task_id로 승리를 쌓는 조작 차단)
    const task = byId.get(p.task_id);
    if (!task || task.participant_id !== p.participant_id || !isValidTask(task)) { invalidTasks += 1; continue; }
    const motifSide = p.left === 'motif_full_packet' ? 'left' : 'right';
    let score;
    if (p.winner === 'tie') score = 0.5;
    else if (p.winner === motifSide) score = 1;
    else if (p.winner === 'left' || p.winner === 'right') score = 0;
    else { reasons.push(`${p.participant_id}:PAIRWISE_WINNER_MISSING`); continue; }
    relevant.push({ participant_id: p.participant_id, score });
  }
  for (const id of unknown) reasons.push(`${id}:PAIRWISE_UNKNOWN_PARTICIPANT`);
  if (duplicates) reasons.push(`PAIRWISE_DUPLICATE_${duplicates}`);
  if (missingTaskIds) reasons.push(`PAIRWISE_TASK_ID_MISSING_${missingTaskIds}`);
  if (invalidTasks) reasons.push(`PAIRWISE_TASK_INVALID_${invalidTasks}`);
  if (!relevant.length) reasons.push('PAIRWISE_EMPTY');
  const overall = mean(relevant.map(r => r.score));
  if (!(overall >= T.pairwiseOverallMin)) reasons.push('PAIRWISE_OVERALL_UNDER_0.60');
  const perParticipant = {};
  let winners = 0;
  for (const p of participants) {
    const mine = relevant.filter(r => r.participant_id === p.participant_id);
    // GD10: 등록된 모든 참가자마다 유효한 motif_full_packet 대 three_line_intro 비교가 최소 1건 있어야 한다
    if (!mine.length) reasons.push(`${p.participant_id}:PARTICIPANT_PAIRWISE_MISSING`);
    const rate = mean(mine.map(r => r.score));
    perParticipant[p.participant_id] = round3(rate);
    if (rate > 0.5) winners += 1;
  }
  const ratio = participants.length ? winners / participants.length : 0;
  if (ratio < T.pairwiseParticipantRatioMin) reasons.push('PAIRWISE_PARTICIPANT_RATIO_UNDER_0.80');
  return gateResult('pairwise_win_rate', relevant.length > 0, {
    comparisons: relevant.length,
    overall_win_rate: round3(overall),
    participant_win_ratio: round3(ratio),
    per_participant: perParticipant,
  }, reasons);
}

// GA29 · GA8 · A2: 초안 → 최종본 실제 수정 비율([0, 1]).
// 항상 글자(코드포인트) 단위 편집 거리(Levenshtein)를 긴 쪽 글자 수로 나눈다(unit: 'char').
// 1) 공통 앞뒤를 먼저 떼어 실제 변경 구간만 남기고, 2) 그 곱이 400만 칸 이하이면 정확한 DP,
// 3) 그보다 크면 띠(band) 폭을 두 배씩 넓히는 정확한 띠 DP(Ukkonen), 4) 그마저 예산을 넘으면
//    Myers(1999) 다중 워드 32비트 비트병렬 정확 Levenshtein으로 잰다(GA4 · GA8: 검수 관문에 근삿값을 쓰지 않는다).
// 5) Myers 워드 연산량(⌈짧은 쪽/32⌉ × 긴 쪽)이 EDIT_MYERS_WORD_OPS_MAX를 넘으면 근삿값 대신
//    EDIT_DISTANCE_LIMIT_EXCEEDED 오류를 던진다(평점 관문은 이를 명시적 불합격 사유로 센다).
// 공백을 무시하는 어절 단위로 바꾸지 않는다(공백 → 줄바꿈 1자도 1).
export const EDIT_DP_CELL_MAX = 4_000_000;
export const EDIT_BAND_CELL_MAX = 8_000_000;
export const EDIT_MYERS_WORD_OPS_MAX = 20_000_000;
export function levenshtein(A, B) {
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = new Int32Array(B.length + 1);
  let cur = new Int32Array(B.length + 1);
  for (let j = 0; j <= B.length; j++) prev[j] = j;
  for (let i = 1; i <= A.length; i++) {
    cur[0] = i;
    const ai = A[i - 1];
    for (let j = 1; j <= B.length; j++) {
      const sub = prev[j - 1] + (ai === B[j - 1] ? 0 : 1);
      const del = prev[j] + 1;
      const ins = cur[j - 1] + 1;
      cur[j] = sub < del ? (sub < ins ? sub : ins) : (del < ins ? del : ins);
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[B.length];
}
// 띠 폭 d 안에서만 DP를 돌린다. 실제 거리가 d 이하이면 정확한 값, 아니면 Infinity.
function bandedLevenshtein(A, B, d) {
  const n = A.length, m = B.length;
  if (Math.abs(n - m) > d) return Infinity;
  const INF = 0x3fffffff;
  let prev = new Int32Array(m + 1).fill(INF);
  let cur = new Int32Array(m + 1).fill(INF);
  for (let j = 0; j <= Math.min(m, d); j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    const lo = Math.max(1, i - d), hi = Math.min(m, i + d);
    cur[lo - 1] = lo - 1 === 0 ? (i <= d ? i : INF) : INF;
    if (hi + 1 <= m) cur[hi + 1] = INF;
    const ai = A[i - 1];
    for (let j = lo; j <= hi; j++) {
      const sub = prev[j - 1] + (ai === B[j - 1] ? 0 : 1);
      const del = prev[j] + 1;
      const ins = cur[j - 1] + 1;
      cur[j] = sub < del ? (sub < ins ? sub : ins) : (del < ins ? del : ins);
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[m] <= d ? prev[m] : Infinity;
}
function editLimitError() {
  const err = new RangeError('EDIT_DISTANCE_LIMIT_EXCEEDED');
  err.code = 'EDIT_DISTANCE_LIMIT_EXCEEDED';
  return err;
}
// Myers(1999) · Hyyrö(2003) 블록 방식 비트병렬 전역 Levenshtein(정확 값). P = 짧은 쪽(세로), T = 긴 쪽(가로).
// 열마다 맨 위 가로 증분 hin = +1(D[0][j] = j)에서 시작해 워드 사이로 Ph · Mh 자리올림(hin/hout)을 넘기고,
// 마지막 워드의 (n - 1) & 31 비트로 D[n][j]를 증감한다. 모든 비트 연산은 부호 없는 32비트(>>> 0)로 한다.
export function myersLevenshtein(A, B) {
  let P = A;
  let T = B;
  if (P.length > T.length) { P = B; T = A; }
  const n = P.length;
  const m = T.length;
  if (n === 0) return m;
  const W = Math.ceil(n / 32);
  if (W * m > EDIT_MYERS_WORD_OPS_MAX) throw editLimitError();
  const peq = new Map();
  for (let i = 0; i < n; i++) {
    let v = peq.get(P[i]);
    if (!v) { v = new Uint32Array(W); peq.set(P[i], v); }
    v[i >>> 5] = (v[i >>> 5] | (1 << (i & 31))) >>> 0;
  }
  const Pv = new Uint32Array(W).fill(0xffffffff);
  const Mv = new Uint32Array(W);
  const none = new Uint32Array(W);
  const lastBit = (1 << ((n - 1) & 31)) >>> 0;
  const HIGH = 0x80000000;
  let score = n;
  for (let j = 0; j < m; j++) {
    const eqv = peq.get(T[j]) || none;
    let hin = 1;
    for (let w = 0; w < W; w++) {
      const pv = Pv[w];
      const mv = Mv[w];
      let eq = eqv[w];
      const xv = (eq | mv) >>> 0;
      if (hin < 0) eq = (eq | 1) >>> 0;
      const sum = (((eq & pv) >>> 0) + pv) >>> 0;
      const xh = (((sum ^ pv) >>> 0) | eq) >>> 0;
      let ph = (mv | ~((xh | pv) >>> 0)) >>> 0;
      let mh = (pv & xh) >>> 0;
      const bit = w === W - 1 ? lastBit : HIGH;
      let hout = 0;
      if (((ph & bit) >>> 0) !== 0) hout = 1;
      else if (((mh & bit) >>> 0) !== 0) hout = -1;
      ph = (ph << 1) >>> 0;
      mh = (mh << 1) >>> 0;
      if (hin < 0) mh = (mh | 1) >>> 0;
      else if (hin > 0) ph = (ph | 1) >>> 0;
      Pv[w] = (mh | ~((xv | ph) >>> 0)) >>> 0;
      Mv[w] = (ph & xv) >>> 0;
      hin = hout;
    }
    score += hin;
  }
  return score;
}
const codePoints = text => Int32Array.from(String(text ?? '').normalize('NFC'), ch => ch.codePointAt(0));
// 같은 초안 · 최종본 쌍을 관문마다 다시 재지 않도록 최근 결과를 조금 기억한다(순수 함수 결과의 메모)
const EDIT_CACHE_MAX = 256;
const editCache = new Map();
export function computeTextEditDistance(draftText, finalText) {
  const key = `${String(draftText ?? '').length}:${String(draftText ?? '')}\u0000${String(finalText ?? '')}`;
  const hit = editCache.get(key);
  if (hit) return { ...hit };
  const result = computeTextEditDistanceUncached(draftText, finalText);
  if (editCache.size >= EDIT_CACHE_MAX) editCache.delete(editCache.keys().next().value);
  editCache.set(key, result);
  return { ...result };
}
function computeTextEditDistanceUncached(draftText, finalText) {
  const a = codePoints(draftText);
  const b = codePoints(finalText);
  const units = Math.max(a.length, b.length);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const aMid = a.subarray(start, endA), bMid = b.subarray(start, endB);
  const done = distance => ({ distance, units, ratio: units > 0 ? distance / units : 0, unit: 'char' });
  if (!aMid.length && !bMid.length) return done(0);
  if (aMid.length * bMid.length <= EDIT_DP_CELL_MAX) return done(levenshtein(aMid, bMid));
  const longer = Math.max(aMid.length, bMid.length);
  for (let d = Math.max(1, Math.abs(aMid.length - bMid.length)); ; d *= 2) {
    if (longer * (2 * d + 1) > EDIT_BAND_CELL_MAX) break;
    const exact = bandedLevenshtein(aMid, bMid, d);
    if (Number.isFinite(exact)) return done(exact);
    if (d >= longer) return done(levenshtein(aMid, bMid));
  }
  return done(myersLevenshtein(aMid, bMid));
}
export function computeTextEditRatio(draftText, finalText) {
  const { distance, units } = computeTextEditDistance(draftText, finalText);
  return units > 0 ? distance / units : 0;
}
export const EDIT_RATIO_TOLERANCE = 0.05;

/**
 * GD11 · GD12 · CD7 · Carbon D5: 평점 완전성 검증 + 조건별 비반올림 원본 평균.
 * - score가 유한수가 아닌 행은 조용히 버리지 않고 불합격 사유
 * - 지정 조건에 배정된 유효 과업마다 같은 참가자 · task_id · condition의 평점이 정확히 1건 있어야 한다
 */
function ratingsAudit(study, conditions) {
  const reasons = [];
  const registered = registeredIds(study);
  const { byId, unique } = taskIndex(study);
  const wanted = new Set(conditions);
  const ratings = listOf(study?.ratings);
  const seen = new Map();
  const raw = Object.fromEntries(conditions.map(c => [c, []]));
  const rawEdits = Object.fromEntries(conditions.map(c => [c, []]));
  let invalidScores = 0;
  let missingEdits = 0;
  let unmatched = 0;
  let invalidConditions = 0;
  let missingEvidence = 0;
  let evidenceMismatch = 0;
  let limitExceeded = 0;
  const nonEmptyText = v => typeof v === 'string' && v.trim() !== '';
  // GE10: 평점마다 실제 초안 수정량(edit_count 또는 edit_ratio, 0 이상 유한수)이 있어야 한다
  const hasEditAmount = r => (Number.isFinite(r.edit_count) && r.edit_count >= 0) || (Number.isFinite(r.edit_ratio) && r.edit_ratio >= 0);
  for (const r of ratings) {
    // GA13: 5조건 밖(미등록) 조건의 평점 행은 조용히 넘기지 않고 불합격 사유로 센다
    if (!PHASE0_CONDITIONS.includes(r.condition)) { invalidConditions += 1; continue; }
    if (!wanted.has(r.condition)) continue;
    if (!Number.isFinite(r.score)) { invalidScores += 1; continue; }
    if (!hasEditAmount(r)) { missingEdits += 1; continue; }
    // GA29: 선언된 수정량은 실제 초안 · 최종본 글에서 다시 잰 값과 모순되지 않아야 한다
    if (!nonEmptyText(r.draft_text) || !nonEmptyText(r.final_text)) { missingEvidence += 1; continue; }
    let measured;
    try {
      measured = computeTextEditDistance(r.draft_text, r.final_text);
    } catch (error) {
      // GA4 · GA8: 계산 한도를 넘는 글은 근삿값으로 통과시키지 않고 명시적 불합격 사유로 센다
      if (error?.code === 'EDIT_DISTANCE_LIMIT_EXCEEDED') { limitExceeded += 1; continue; }
      throw error;
    }
    const { distance, units } = measured;
    const actualRatio = units > 0 ? distance / units : 0;
    const ratioBad = r.edit_ratio !== undefined && !(Number.isFinite(r.edit_ratio) && r.edit_ratio >= 0 && r.edit_ratio <= 1 && Math.abs(r.edit_ratio - actualRatio) <= EDIT_RATIO_TOLERANCE + 1e-9);
    const countBad = r.edit_count !== undefined && !(Number.isFinite(r.edit_count) && r.edit_count >= 0 && (distance > 0 ? r.edit_count > 0 : r.edit_count === 0));
    if (ratioBad || countBad) { evidenceMismatch += 1; continue; }
    const task = byId.get(r.task_id);
    if (!task || task.participant_id !== r.participant_id || task.condition !== r.condition || !registered.has(r.participant_id) || !isValidTask(task)) {
      unmatched += 1;
      continue;
    }
    seen.set(r.task_id, (seen.get(r.task_id) || 0) + 1);
    raw[r.condition].push(r.score);
    rawEdits[r.condition].push(actualRatio);
  }
  if (invalidConditions) reasons.push(`RATING_CONDITION_INVALID_${invalidConditions}`);
  if (missingEvidence) reasons.push(`RATING_EDIT_EVIDENCE_MISSING_${missingEvidence}`);
  if (evidenceMismatch) reasons.push(`RATING_EDIT_EVIDENCE_MISMATCH_${evidenceMismatch}`);
  if (limitExceeded) reasons.push(`RATING_EDIT_EVIDENCE_LIMIT_EXCEEDED_${limitExceeded}`);
  if (invalidScores) reasons.push(`RATING_SCORE_NOT_FINITE_${invalidScores}`);
  if (missingEdits) reasons.push(`RATING_EDIT_AMOUNT_MISSING_${missingEdits}`);
  if (unmatched) reasons.push(`RATING_TASK_UNMATCHED_${unmatched}`);
  const duplicated = [...seen.values()].filter(c => c > 1).length;
  if (duplicated) reasons.push(`RATING_DUPLICATE_${duplicated}`);
  const expected = unique.filter(t => wanted.has(t.condition) && isValidTask(t) && registered.has(t.participant_id));
  const missing = {};
  for (const t of expected) if (!seen.has(t.task_id)) missing[t.condition] = (missing[t.condition] || 0) + 1;
  for (const [c, count] of Object.entries(missing)) reasons.push(`RATINGS_INCOMPLETE_${c}_${count}`);
  const means = {};
  const rawMeans = {};
  const rawEditMeans = {};
  for (const c of conditions) {
    rawMeans[c] = mean(raw[c]);
    rawEditMeans[c] = mean(rawEdits[c]);
    means[c] = { n: raw[c].length, mean: round3(rawMeans[c]), edit_ratio_mean: round3(rawEditMeans[c]) }; // 표시용 반올림
    if (!raw[c].length) reasons.push(`RATINGS_MISSING_${c}`);
  }
  return { reasons, means, rawMeans, rawEditMeans };
}

function evaluateLayers(study) {
  const { reasons, means, rawMeans, rawEditMeans } = ratingsAudit(study, ['three_line_intro', 'universal_core_only', 'motif_full_packet']);
  if (!reasons.some(r => r.startsWith('RATINGS_MISSING_'))) {
    // 비교는 반올림 전 원본 평균으로
    if (!(rawMeans.universal_core_only >= rawMeans.three_line_intro)) reasons.push('UNIVERSAL_CORE_BELOW_THREE_LINE');
    if (!(rawMeans.motif_full_packet >= rawMeans.universal_core_only)) reasons.push('FULL_PACKET_BELOW_UNIVERSAL_CORE');
    // GA29: 실제 글에서 잰 초안 수정 비율도 나빠지면(늘면) 불합격(적을수록 좋음)
    if (!(rawEditMeans.universal_core_only <= rawEditMeans.three_line_intro)) reasons.push('UNIVERSAL_CORE_EDIT_ABOVE_THREE_LINE');
    if (!(rawEditMeans.motif_full_packet <= rawEditMeans.universal_core_only)) reasons.push('FULL_PACKET_EDIT_ABOVE_UNIVERSAL_CORE');
  }
  return gateResult('layer_contribution', true, { means }, reasons);
}

function evaluateDay1(study) {
  const { reasons, means, rawMeans, rawEditMeans } = ratingsAudit(study, ['day1_declared', 'three_line_intro']);
  if (!reasons.some(r => r.startsWith('RATINGS_MISSING_'))) {
    if (!(rawMeans.day1_declared >= rawMeans.three_line_intro)) reasons.push('DAY1_BELOW_THREE_LINE');
    if (!(rawEditMeans.day1_declared <= rawEditMeans.three_line_intro)) reasons.push('DAY1_EDIT_ABOVE_THREE_LINE');
  }
  return gateResult('day1_declared', true, { day1_declared: means.day1_declared, three_line_intro: means.three_line_intro }, reasons);
}

const packetMeta = (pkt, camel, snake) => (isObject(pkt) ? (pkt[camel] ?? pkt[snake] ?? null) : null);

function evaluateSynthetic(study, T) {
  const reasons = [];
  const participants = listOf(study?.participants);
  const byPid = new Map(participants.map(p => [p.participant_id, p]));
  const list = listOf(study?.synthetic_control);
  if (!list.length) reasons.push('SYNTHETIC_CONTROL_EMPTY');
  let matched = 0;
  const choices = [];
  const covered = new Map();
  for (const entry of list) {
    const pid = entry.participant_id || '?';
    const participant = byPid.get(entry.participant_id);
    if (!participant) { reasons.push(`${pid}:SYNTHETIC_UNKNOWN_PARTICIPANT`); continue; }
    covered.set(pid, (covered.get(pid) || 0) + 1);
    // GD8 · CD6: entry.validation(자기 신고)은 믿지 않고 두 패킷을 직접 다시 검증한다
    if (!isObject(entry.target_packet) || !isObject(entry.control_packet)) {
      reasons.push(`${pid}:CONTROL_PACKET_MISSING`);
    } else {
      const validation = validateSyntheticControlPacket(
        { ...entry.target_packet, categoryId: packetMeta(entry.target_packet, 'categoryId', 'category_id'), occupationGroup: packetMeta(entry.target_packet, 'occupationGroup', 'occupation_group'), generationCohort: packetMeta(entry.target_packet, 'generationCohort', 'generation_cohort') },
        { ...entry.control_packet, categoryId: packetMeta(entry.control_packet, 'categoryId', 'category_id'), occupationGroup: packetMeta(entry.control_packet, 'occupationGroup', 'occupation_group'), generationCohort: packetMeta(entry.control_packet, 'generationCohort', 'generation_cohort') },
      );
      // 참가자 정합: 두 패킷의 카테고리 · 직군 · 세대가 해당 참가자 값과 같아야 한다
      const participantMatch = [entry.target_packet, entry.control_packet].every(pkt => (
        packetMeta(pkt, 'categoryId', 'category_id') === participant.category_id
        && packetMeta(pkt, 'occupationGroup', 'occupation_group') === participant.occupation_group
        && packetMeta(pkt, 'generationCohort', 'generation_cohort') === participant.generation_cohort
      ));
      if (validation.ok !== true) reasons.push(`${pid}:CONTROL_NOT_MATCHED`);
      else if (!participantMatch) reasons.push(`${pid}:PARTICIPANT_MISMATCH`);
      else matched += 1;
    }
    if (typeof entry.chose_own !== 'boolean') reasons.push(`${pid}:CHOICE_MISSING`);
    else choices.push(entry.chose_own ? 1 : 0);
  }
  for (const p of participants) {
    const count = covered.get(p.participant_id) || 0;
    if (!count) reasons.push(`${p.participant_id}:SYNTHETIC_MISSING`);
    else if (count > 1) reasons.push(`${p.participant_id}:SYNTHETIC_DUPLICATE`);
  }
  const rate = mean(choices);
  if (!(rate >= T.syntheticChoiceMin)) reasons.push('OWN_CHOICE_UNDER_0.70');
  return gateResult('synthetic_barnum', list.length > 0, { entries: list.length, matched, own_choice_rate: round3(rate) }, reasons);
}

const normalizePath = p => (p === 1 || p === '1' || p === 'path1' ? 1 : (p === 2 || p === '2' || p === 'path2' ? 2 : null));

function evaluateContamination(study, T) {
  const reasons = [];
  const registered = registeredIds(study);
  const { unique } = taskIndex(study);
  const crossTasks = new Map(unique.filter(t => isCrossTask(t) && registered.has(t.participant_id)).map(t => [t.task_id, t]));
  const list = listOf(study?.contamination);
  const seen = new Set();
  const paths = new Set();
  let judged = 0;
  let contaminated = 0;
  let duplicates = 0;
  let unknown = 0;
  for (const c of list) {
    const tid = c.task_id;
    // GD7 · CD7: task_id 단위 1:1 전수 대조 — 중복 · 미등록(교차 과업이 아님) 거부
    if (typeof tid !== 'string' || !crossTasks.has(tid) || (c.participant_id !== undefined && c.participant_id !== crossTasks.get(tid).participant_id)) { unknown += 1; continue; }
    if (seen.has(tid)) { duplicates += 1; continue; }
    seen.add(tid);
    const a = c.judge_a?.contaminated, b = c.judge_b?.contaminated;
    if (typeof a !== 'boolean' || typeof b !== 'boolean') { reasons.push(`${tid}:JUDGE_MISSING`); continue; }
    // GE12: 두 판정자는 비어 있지 않은 서로 다른 judge_id여야 한다(한 사람이 두 번 판정한 것을 2인 판정으로 세지 않음)
    const ja = c.judge_a?.judge_id, jb = c.judge_b?.judge_id;
    if (typeof ja !== 'string' || !ja.trim() || typeof jb !== 'string' || !jb.trim()) { reasons.push(`${tid}:JUDGE_ID_MISSING`); continue; }
    if (ja.trim() === jb.trim()) { reasons.push(`${tid}:JUDGE_NOT_INDEPENDENT`); continue; }
    const path = normalizePath(c.path);
    if (!path) { reasons.push(`${tid}:PATH_INVALID`); continue; }
    paths.add(path);
    judged += 1;
    if (a || b) contaminated += 1;
  }
  if (duplicates) reasons.push(`CONTAMINATION_DUPLICATE_TASKS_${duplicates}`);
  if (unknown) reasons.push(`CONTAMINATION_UNKNOWN_TASKS_${unknown}`);
  const missing = [...crossTasks.keys()].filter(id => !seen.has(id));
  if (missing.length) reasons.push(`CONTAMINATION_MISSING_TASKS_${missing.length}`);
  for (const p of [1, 2]) if (judged > 0 && !paths.has(p)) reasons.push(`CONTAMINATION_PATH${p}_MISSING`);
  if (judged < T.crossTotalMin) reasons.push(`CONTAMINATION_JUDGED_${judged}_UNDER_${T.crossTotalMin}`);
  if (contaminated !== 0) reasons.push(`CONTAMINATED_${contaminated}`);
  return gateResult('domain_contamination', judged > 0, { judged, contaminated, cross_tasks: crossTasks.size, missing: missing.length, paths: [...paths].sort() }, reasons);
}

/**
 * 6대 수치 관문 자동 채점(결측 · 0건은 무조건 FAIL).
 */
export function evaluatePhase0Study(study, { thresholds = PHASE0_THRESHOLDS } = {}) {
  const T = { ...PHASE0_THRESHOLDS, ...(isObject(thresholds) ? thresholds : {}) };
  if (!isObject(study)) {
    const gates = PHASE0_GATES.map(g => gateResult(g.id, false, {}, ['STUDY_MISSING']));
    return { pass: false, gates, failed: gates.map(g => g.id) };
  }
  const gates = [
    evaluateSample(study, T),
    evaluatePairwise(study, T),
    evaluateLayers(study),
    evaluateDay1(study),
    evaluateSynthetic(study, T),
    evaluateContamination(study, T),
  ];
  const failed = gates.filter(g => !g.pass).map(g => g.id);
  return { pass: failed.length === 0, gates, failed };
}

// ── 합성 드라이런(지어낸 12명) ──
const SYN_OCCUPATIONS = ['solo_business', 'office_worker', 'student', 'freelancer'];
const SYN_COHORTS = ['20s', '30s', '40s', '50s_plus'];
const SYN_TARGET_TEXT = Object.freeze({
  work_chief: ['결론을 먼저 세 줄로 정리해 주세요', '견적 비교는 표 형식으로 보고 싶어요', '숫자 근거가 없는 단정은 빼 주세요', '주간 보고는 화요일 오전에 준비합니다'],
  routine_coach: ['아침 일곱 시에 짧은 걷기를 합니다', '주 3회 근력 루틴을 유지하고 싶어요', '야근한 날은 루틴을 가볍게 바꿉니다', '목표를 숫자로 적으면 더 잘 지킵니다'],
  warm_companion: ['저녁에는 차분한 대화가 편해요', '좋아하는 영화 이야기를 자주 합니다', '조언보다 먼저 들어 주는 말이 좋아요', '주말에는 산책하며 기분을 정리합니다'],
});

const SYN_DRAFT_TEXT = '이번 주 할 일을 결론부터 세 줄로 정리한 초안입니다';
const SYN_EDIT_MARK = '■';

export function createSyntheticPhase0Study({ seed = 20261207 } = {}) {
  const rand = createSeededRandom(seed + 1);
  const cats = ['work_chief', 'routine_coach', 'warm_companion'];
  const groups = ['solo_founder', 'beginner', 'senior', 'solo_founder', 'beginner', 'senior'];
  const participants = Array.from({ length: 12 }, (_, i) => ({
    participant_id: `SYN-${String(i + 1).padStart(2, '0')}`,
    external: i < 6,
    target_group: i < 6 ? groups[i] : 'internal',
    category_id: cats[i % 3],
    occupation_group: SYN_OCCUPATIONS[i % SYN_OCCUPATIONS.length],
    generation_cohort: SYN_COHORTS[(i + 1) % SYN_COHORTS.length],
  }));
  const plan = createLatinSquareAssignments({ participants, tasksPerParticipant: 10, seed });
  const tasks = plan.participants.flatMap(p => p.tasks.map(t => ({ ...t, valid: true })));
  const BASE = { base_ai: 2.8, three_line_intro: 3.0, day1_declared: 3.3, universal_core_only: 3.5, motif_full_packet: 4.1 };
  // GE10: 초안 수정량(조건이 강할수록 덜 고친다 — 지어낸 값)
  const EDIT_BASE = { base_ai: 7, three_line_intro: 6, day1_declared: 4, universal_core_only: 3, motif_full_packet: 1 };
  // GA29: 수정량은 결정론적 초안 · 최종본 글에서 나온다(초안의 앞 k글자를 초안에 없는 글자로 바꾼다 → 편집 거리 정확히 k)
  const ratings = tasks.map(t => {
    const k = EDIT_BASE[t.condition];
    const chars = [...SYN_DRAFT_TEXT];
    const final_text = chars.map((ch, j) => (j < k ? SYN_EDIT_MARK : ch)).join('');
    return {
      participant_id: t.participant_id,
      task_id: t.task_id,
      condition: t.condition,
      score: Math.round((BASE[t.condition] + (rand() - 0.5) * 0.2) * 100) / 100,
      draft_text: SYN_DRAFT_TEXT,
      final_text,
      edit_count: k,
      edit_ratio: Math.round((k / chars.length) * 1e6) / 1e6,
    };
  });
  const pairwise = [];
  participants.forEach((p, i) => {
    // GA4: 쌍대 비교는 그 참가자 본인의 실제 유효 과업(모티프 전체 · 세 줄 소개 조건 과업 우선)에 연결한다
    const mine = tasks.filter(t => t.participant_id === p.participant_id && isValidTask(t));
    const pwTasks = [
      ...mine.filter(t => t.condition === 'motif_full_packet' || t.condition === 'three_line_intro'),
      ...mine.filter(t => t.condition !== 'motif_full_packet' && t.condition !== 'three_line_intro'),
    ];
    for (let k = 0; k < 3; k++) {
      const motifWins = i % 4 === 3 ? k < 2 : true; // 3명은 2/3, 나머지는 3/3
      const motifLeft = k % 2 === 0;
      pairwise.push({
        participant_id: p.participant_id,
        task_id: pwTasks[k].task_id,
        left: motifLeft ? 'motif_full_packet' : 'three_line_intro',
        right: motifLeft ? 'three_line_intro' : 'motif_full_packet',
        winner: motifWins === motifLeft ? 'left' : 'right',
      });
    }
  });
  const synthetic_control = participants.map((p, i) => {
    const target_packet = { categoryId: p.category_id, occupationGroup: p.occupation_group, generationCohort: p.generation_cohort, items: SYN_TARGET_TEXT[p.category_id].map(text => ({ text })) };
    const { packet } = generateSyntheticControlPacket({ targetPacket: target_packet, seed: seed + i });
    return { participant_id: p.participant_id, target_packet, control_packet: packet, chose_own: i % 6 !== 5 }; // 10/12 = 0.833
  });
  const contamination = tasks.filter(t => t.cross_domain_unstyled).map((t, i) => ({
    participant_id: t.participant_id,
    task_id: t.task_id,
    path: i % 2 === 0 ? 1 : 2,
    judge_a: { judge_id: 'SYN-JUDGE-A', contaminated: false },
    judge_b: { judge_id: 'SYN-JUDGE-B', contaminated: false },
  }));
  // GA28: 승인된 라틴 방진 배정표(참가자별 배정 행)를 함께 싣는다
  const assignment_plan = {
    seed,
    square: plan.square,
    participants: plan.participants.map(p => ({ participant_id: p.participant_id, sequence: p.sequence })),
  };
  return { version: 1, synthetic: true, seed, participants, assignment_plan, tasks, ratings, pairwise, synthetic_control, contamination };
}

const clone = v => JSON.parse(JSON.stringify(v));

/**
 * 6종 실패 반례(각 반례는 지정 관문 expectFail을 반드시 깨뜨린다).
 */
export function createPhase0Counterexamples({ seed = 20261207 } = {}) {
  const base = createSyntheticPhase0Study({ seed });
  const out = [];
  {
    const s = clone(base);
    const drop = new Set(s.participants.slice(8).map(p => p.participant_id));
    s.participants = s.participants.filter(p => !drop.has(p.participant_id));
    s.tasks = s.tasks.filter(t => !drop.has(t.participant_id));
    s.ratings = s.ratings.filter(t => !drop.has(t.participant_id));
    s.pairwise = s.pairwise.filter(t => !drop.has(t.participant_id));
    s.synthetic_control = s.synthetic_control.filter(t => !drop.has(t.participant_id));
    s.contamination = s.contamination.filter(t => !drop.has(t.participant_id));
    out.push({ name: '표본 8명(9명 미만)', expectFail: 'sample_requirements', study: s });
  }
  {
    const s = clone(base);
    s.pairwise = s.pairwise.map((p, i) => (i % 3 === 0 ? p : { ...p, winner: p.winner === 'left' ? 'right' : 'left' }));
    out.push({ name: '모티프 쌍대 승률 미달', expectFail: 'pairwise_win_rate', study: s });
  }
  {
    const s = clone(base);
    s.ratings = s.ratings.map(r => (r.condition === 'universal_core_only' ? { ...r, score: 2.5 } : r));
    out.push({ name: '1층 공통 순기여 역전', expectFail: 'layer_contribution', study: s });
  }
  {
    const s = clone(base);
    s.ratings = s.ratings.filter(r => r.condition !== 'day1_declared');
    out.push({ name: '첫날 선언 표본 0건', expectFail: 'day1_declared', study: s });
  }
  {
    const s = clone(base);
    s.synthetic_control[0].control_packet.occupationGroup = 'mismatch_group';
    out.push({ name: '합성 반바넘 직군 불일치', expectFail: 'synthetic_barnum', study: s });
  }
  {
    const s = clone(base);
    s.contamination[0].judge_b = { ...s.contamination[0].judge_b, contaminated: true };
    out.push({ name: '교차 과업 도메인 오염 1건', expectFail: 'domain_contamination', study: s });
  }
  return out;
}

/**
 * --합성점검: 합성 12명 합격 + 6종 반례 불합격(지정 관문 실패) 자동 검증.
 */
export function runPhase0SyntheticSelfCheck({ seed = 20261207 } = {}) {
  const plan = createLatinSquareAssignments({ participants: 12, seed });
  const baseline = evaluatePhase0Study(createSyntheticPhase0Study({ seed }));
  const counter = createPhase0Counterexamples({ seed }).map(c => {
    const r = evaluatePhase0Study(c.study);
    return { name: c.name, expectFail: c.expectFail, pass: r.pass, failed: r.failed, ok: r.pass === false && r.failed.includes(c.expectFail) };
  });
  const ok = plan.validation.ok && baseline.pass === true && counter.length === 6 && counter.every(c => c.ok);
  return { ok, plan_ok: plan.validation.ok, baseline, counterexamples: counter };
}
