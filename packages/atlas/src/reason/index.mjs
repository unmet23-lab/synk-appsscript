// 이유 — 종류와 근거 칸(설계 §3-7). 고르기는 문장이 아니라 { code, slots, evidence }를 낸다.
//   code     이유의 종류(아래 표). 층과 맞는다(설계 §3-5 불변식 6).
//   slots    문장에 들어가는 값(단위 · 능력 · 며칠 만에 · 횟수). 문장은 Vellum이 화면 언어 · 눈높이 · 말하는 사람에 맞춰 표에서 고른다(단계 4).
//   evidence 그 값을 낸 기록의 원값(단위 상태의 만난 자리 수 · 놓친 자리 수 · 마지막 만남, 능력의 답 수 · 이어서 맞힌 수, 난도의 전 · 후).
// 근거 칸은 기록에 있는 사실만 쓴다. 능력이나 성향을 단정하는 말, 남과 견주는 말은 표에 없다. 실행 중에 모델을 부르지 않는다.
// 횟수는 만난 자리로 센다(같은 판 안에서 다시 낸 것은 한 자리다).
const DAY = 86_400_000;

export const REASON_CODES = Object.freeze({
  retry: 'unit.retry',
  shaky: 'unit.shaky',
  due: 'unit.due',
  fresh: 'unit.new',
  up: 'skill.up',
  ease: 'skill.ease',
  breather: 'pace.breather',
  goal: 'goal.match',
  linked: 'goal.linked', // 학습자가 고른 목표와 맞춘 활동 — 이유 뒤의 꼬리(이유가 없으면 홀로, select/plan.mjs)
  resume: 'host.resume',
  prerequisite: 'host.prerequisite',
  homework: 'host.homework',
  missed: 'host.missed', // 제품이 차례를 정하는 생활 복습 — 놓친 것(혼자 맞힐 때까지, 단계 4 §20-6)
  bridge: 'host.bridge', // 〃 — 처음 만나는 장면의 다리
  form: 'host.form', // 엔진이 말할 것이 없을 때의 설명(describe) — 시험 형식 · 다시 확인 · 시작점 · 다음 레슨
  recheck: 'host.recheck',
  start: 'host.start',
  next: 'host.next',
  // 점검 칸의 쓰기 · 말하기 설명(4-4d — 단계 4 계획 §21-23의 3). 칸이 있는 둘은 vellum/slots.mjs 표의 칸과 함께 선다.
  writing: 'host.writing', // 쓰기의 한 가지 고치기가 열렸다(칸 focus · need)
  writingStart: 'host.writing.start', // 한 가지 고치기가 아직 없다(칸 없음)
  speaking: 'host.speaking', // 이 기기에서 안 해 본 말하기 유형이 있다(칸 type · untried)
  speakingAgain: 'host.speaking.again', // 이 기기에서 여섯 유형을 다 해 봤다(칸 없음)
  order: 'host.order', // 제품 순서 문항(코치 fields.mjs) — 문장이 없는 종류(Vellum SILENT)
  idle: 'idle',
  capped: 'day.capped',
  stubborn: 'pace.stubborn',
});

const unitEvidence = state => ({
  sittings: state?.sittings ?? 0,
  lapses: state?.lapses ?? 0,
  lastAt: state?.lastAt ?? null,
  stubborn: state?.stubborn === true,
});

// 「며칠 만에」 — 마지막 만남과 지금 사이의 하루 수. 하루는 한도의 하루와 같은 달력(기기 현지 새벽 4시 경계 — offset은 현지 시각 − UTC,
// 분)이고 같은 하루면 0이다 — 그때 이유 줄은 날 수를 말하지 않는다(「오늘 놓친 …」). 반올림 · 최소 1일로 세면 아침에 놓친 말을 그날
// 오후에 다시 만나도 「1일 만에」라고 했다(Fable 5.2 끝 판 F4 · 설계 주인 11-13 — 근거 칸은 기록에 있는 사실만, 설계 §3-7).
const HOUR = 3_600_000;
const MINUTE = 60_000;
export const elapsedDays = (state, now, { dayStartHour = 4, offset = 0 } = {}) => {
  const dayOf = at => Math.floor((at + offset * MINUTE - dayStartHour * HOUR) / DAY);
  return Math.max(0, dayOf(now) - dayOf(state.lastAt));
};

// 방금 놓친 단위를 다시(0층 · 당겨 낸 5층). other = 놓친 문항과 다른 계열의 문항인가.
export const retryReason = (unit, state, other) => ({
  code: REASON_CODES.retry,
  slots: { unit, misses: state?.lapses ?? 0, reviews: state?.sittings ?? 0, other },
  evidence: unitEvidence(state),
});

// 돌아온 단위(1층). 놓친 적이 있으면 「흔들리는 것」, 없으면 「돌아온 것」. day: 하루 경계({ dayStartHour, offset } — elapsedDays).
// check: 이 답이 1 · 7 · 30일 확인이 된다(그 확인의 날 — memory/index.mjs CHECK_DAYS). 그때는 놓친 적이 있어도 「돌아온 것」의 종류에
// 확인 칸(check · since = 혼자 맞힌 때부터의 하루 수)을 싣는다 — 확인 칸은 놓치면 지워지므로 그 시작 뒤로는 놓친 적이 없다. 종류를 새로
// 만들지 않는 것은 게임 · 홈이 돌아온 것의 종류(unit.due)로 줄을 세우기 때문이다.
export function dueReason(unit, state, now, day = {}, check = null) {
  const days = elapsedDays(state, now, day);
  const evidence = unitEvidence(state);
  if (check && Number.isFinite(state.check?.from)) {
    const since = elapsedDays({ lastAt: state.check.from }, now, day);
    return {
      code: REASON_CODES.due,
      slots: { unit, days, check, since },
      evidence: { ...evidence, check, checkFrom: state.check.from, passed: state.check.passed },
    };
  }
  if (state.lapses > 0) {
    return {
      code: REASON_CODES.shaky,
      slots: { unit, misses: state.lapses, reviews: state.sittings, days },
      evidence,
    };
  }
  return { code: REASON_CODES.due, slots: { unit, days }, evidence };
}

// 새것(2층). 이유가 능력 이야기여도 겨눈 단위는 근거 칸에 늘 싣는다 — 서버는 사건만 보고 실패를 적을 단위를 알아야 한다.
//   skill.up   처음 본 문항을 둘 이상 이어서 혼자 맞힌 뒤 실제로 난도가 오른 문항
//   skill.ease 방금 놓친 뒤(이어서 맞힌 수 0) 실제로 난도가 내려간 문항
//   unit.new   그 밖 — relearned: 「다시 배울래요」로 비운 단위다(줄이 { empty } — 처음이 아니라 처음부터 다시, -s3d GB4)
export function freshReason(unit, item, previous, ability, relearned = false) {
  const streak = ability?.streak || 0;
  const evidence = { n: ability?.n ?? 0, streak, from: previous ?? null, to: item.difficulty };
  if (previous != null && item.difficulty > previous && streak >= 2) {
    return {
      code: REASON_CODES.up,
      slots: { skill: item.skillId, unit, streak, from: previous, to: item.difficulty },
      evidence,
    };
  }
  if (previous != null && item.difficulty < previous && ability?.n > 0 && streak === 0) {
    return {
      code: REASON_CODES.ease,
      slots: { skill: item.skillId, unit, from: previous, to: item.difficulty },
      evidence,
    };
  }
  return {
    code: REASON_CODES.fresh,
    slots: relearned ? { unit, relearn: true } : { unit },
    evidence,
  };
}

export const breatherReason = (unit, misses) => ({
  code: REASON_CODES.breather,
  slots: { unit, misses },
  evidence: { misses },
});

// 할 것이 없을 때 채우기(3 · 4층)의 이유 — 「오늘 돌아온 것은 다 만났어요. 가볍게 이어가요」. backlog: 이 판에서 아직 안 만난 돌아온
// 단위 수(고르기의 ctx.backlog). 1 이상이면 다 만난 것이 아니다 — 다른 활동 몫이거나, 새것 한도에 걸린 문항 · 판정 못 한 문항에 묶였다(-s3d GB3).
export const idleReason = (backlog = 0) =>
  backlog > 0
    ? { code: REASON_CODES.idle, slots: { left: true }, evidence: { backlog } }
    : { code: REASON_CODES.idle, slots: {}, evidence: {} };
// 하루 복습 상한에 걸렸다 — 「오늘은 여기까지예요」.
export const cappedReason = () => ({ code: REASON_CODES.capped, slots: {}, evidence: {} });
// 끈질긴 단위의 이 판 몫을 다 썼다 — 남은 할 것이 그것뿐일 때.
export const stubbornReason = () => ({ code: REASON_CODES.stubborn, slots: {}, evidence: {} });

// 진도의 사실 — 고르기의 이유가 아니라서 REASON_CODES와 따로 둔다(단계 4 계획 §21-7). 문장은 Vellum의 같은 이름 줄이다.
//   scene.*  한 장면을 마친 판의 사실(서울행 「내 팬」 1차 — experiences/seoul-arrival/팬설계.md §12-3). 소리가 들린 줄 수(칸 n)와
//            「한 번 더」 · 「처음 보는 말」을 해 봤는지(칸 step · state, vellum/slots.mjs SCENE_SLOTS)다. 고르기 · 판정 없이 제품이 기록에서 채운다.
export const PROGRESS_CODES = Object.freeze({
  month: 'progress.month',
  lines: 'scene.lines',
  step: 'scene.step',
});

// 30일째 문장 — coach.lookback이나 서버 돌아보기 읽기가 낸 단위 하나(네 조건을 넘은 것)의 수. 근거 칸은 그 수를 낸 두 창의 경계와 수다.
export const monthReason = row => ({
  code: PROGRESS_CODES.month,
  slots: { unit: row.unit, misses: row.misses, reviews: row.reviews },
  evidence: row.evidence ?? {},
});
