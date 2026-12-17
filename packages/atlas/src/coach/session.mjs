// 코치 하나의 판(단계 4 계획 §3-3 · §3-7). 두뇌(src/select)를 그대로 돌리고, 사건은 호스트의 기록부에 쓴다.
//   평소: present · answer · tell이 두뇌의 present · record · say로 학습자를 바로 고친다 — 저장이 다 되는 동안 결정은
//         두뇌만 돌린 것과 한 글자도 다르지 않다.
//   두뇌에 넘기는 답 · 문항은 그 제시의 사건 묶음을 기록의 어댑터(foldEventsOf)로 바꾼 접기 사건에서 꺼낸다(기기 얹기 · 서버 접기와 같은 값).
//   판 일지: 판을 열 때의 옵션 · 시각 · 보기 사본과, 그 뒤의 present · answer · tell. 바깥이 바뀌면(저장 실패 · 제외 · 다른 탭 ·
//         같은 문서 다른 코치의 쓰기 · 서버 요약 · 옛 기록 옮기기) 기억 · 능력 · 만남은 호스트 보기로 바꿔 끼우고, 판 상태(shown · session ·
//         day · log)는 실패 · 제외한 사건을 뺀 일지를 다시 돌려 세운다. 「낸 것」(log)은 그때마다 호스트의 것 전부를 다시 받고 다시 돌릴 내
//         제시만 사건 번호로 뺀다(계획 §16 ①). 판 열기는 일지가 빈 다시 세우기다. 보기가 아무것도 얹지 못하는 동안(waitAll — 판 묶음이 다른
//         요약 등)은 판을 열 때의 보기 사본 위에 일지를 통째로 다시 돌린다 — 이 판의 내 답은 판 안의 고르기에서 늘 본 것이다(Fable 설계 P2-2 가).
//   판 수명(Fable 설계 P2-1): set은 한 판에 한 번 — 문항이 나간 판에 같은 뜻의 set이 또 오면 무시한다(「더 배우기」는 more로 새 판).
//         판 없이 연 기본 판은 날이 바뀌거나 오래 쉬면 새로 연다. 본인 말(tell)은 판을 열지 않는다.
import { applyOwn } from '../fold/device.mjs';
import { unitsOf } from '../fold/units.mjs';
import { foldEventsOf } from '../record/adapt.mjs';
import { EVENT_TYPES } from '../record/events.mjs';
import { choose } from '../select/choose.mjs';
import { filterCandidates } from '../select/filter.mjs';
import { dayKey, present, record, say, startSession } from '../select/session.mjs';
import { hostRow, presentedFields } from './fields.mjs';
import { coachTag, setIdOf } from './set-id.mjs';

export const learnerOf = view => ({
  ...view,
  shown: [],
  log: [],
  day: null,
  session: null,
  seq: 0,
});
// 판을 열 때의 보기 사본 — 두뇌가 학습자의 표(Map)를 고치므로 표만 새로 뜬다(줄 값은 늘 새 객체로 바뀐다).
// 판 안의 사본은 아무것도 얹지 못하는 보기(waitAll)에서 떠도 내 답을 얹는다 — 이 판의 내 답은 판 안의 고르기에서 늘 본 것이다
// (Fable 설계 P2-2 가). 두뇌의 applyOwn은 waitAll이면 얹지 않으므로 사본에서는 끈다(줄마다 기다림은 그대로 지킨다, 단계 2 GPT GA1).
const copyView = view => ({
  ...view,
  waitAll: false,
  memory: new Map(view.memory),
  ability: new Map(view.ability),
  met: new Map(view.met),
  waitUnits: new Set(view.waitUnits ?? []),
  waitSkills: new Set(view.waitSkills ?? []),
  mine: new Set(view.mine ?? []),
});
const entryOf = event => ({ event, key: event.id, atMs: Date.parse(event.at) });
// 판 없이 연 기본 판이 이만큼 쉬면 새 판이다(날이 바뀌어도 새 판).
export const DEFAULT_SET_IDLE_MS = 30 * 60_000;
// 같은 뜻의 판 옵션인가 — 길이 · 새것 한도 · 연습 수준.
const setSign = set =>
  JSON.stringify([
    set?.length ?? null,
    set?.newLimit ?? null,
    set?.level?.min ?? null,
    set?.level?.max ?? null,
  ]);
// 제품이 후보를 좁힌 까닭(recommend의 pool — 예: 'unseen' 처음 보는 문항만). 고른 줄의 근거 칸에 그대로 실려 단계 5가 제품이 좁힌
// 측정 문항과 엔진의 보통 채우기를 가른다(조율 11-11). 회차(arm)는 바꾸지 않는다 — 좁힌 묶음 안에서는 엔진이 골랐다.
const POOL = /^[a-z][a-z0-9-]{0,23}$/;
const pooled = (row, pool) =>
  row && typeof pool === 'string' && POOL.test(pool)
    ? { ...row, why: { ...row.why, evidence: { ...row.why.evidence, pool } } }
    : row;
// 본인 말이 그 줄에 남긴 때 — 「다시 배울래요」는 빈 줄, 「이미 알아요」는 열린 자리가 known이다.
const saidAt = line =>
  line?.empty ? line.latestAt : line?.open?.grade === 'known' ? line.open.at : null;
const issuedOf = row => event => ({
  id: event.id,
  at: Date.parse(event.at),
  review: row.tier === 1,
  units: [...row.brandNew],
});
const HELP_LEVELS = { answer: 'answer', explanation: 'explanation' };
const HELP_KINDS = ['text', 'hint', 'answer', 'replay', 'explanation'];
const REASONS = ['motor', 'audio', 'unanswered', 'demo', 'visual', 'storage'];
const OPTION = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;

export function verdictOf(result, item) {
  if (!result || ![true, false, null].includes(result.correct ?? null))
    throw new TypeError('Atlas coach: 답은 correct(true · false · null)를 싣는다');
  if (result.unknown === true) {
    if (!item.unknownOption)
      throw new TypeError('Atlas coach: 「모르겠어요」를 두지 않은 문항이다');
    return 'unknown';
  }
  if (typeof result.assessable !== 'boolean')
    throw new TypeError('Atlas coach: 답은 판정할 수 있는가(assessable)를 싣는다');
  if (!result.assessable) return 'unassessed';
  if (result.correct == null) return 'skipped';
  return result.correct ? 'correct' : 'incorrect';
}

function attemptFields(pid, attemptNo, verdict, result) {
  const choice = result.choice;
  // 정규식 test는 null · 수 · 참거짓을 글자로 바꿔 통과시킨다 — 글자일 때만(카본 끝 판 D).
  const option = id => typeof id === 'string' && OPTION.test(id);
  const choiceOk = choice && option(choice.selectedId) && option(choice.correctId);
  return {
    presentationId: pid,
    attemptNo,
    verdict,
    errorTags: [],
    ...(REASONS.includes(result.reason) ? { reason: result.reason } : {}),
    ...(choiceOk ? { choice: { selectedId: choice.selectedId, correctId: choice.correctId } } : {}),
  };
}

// 그 제시의 묶음(제시 + 전달 · 도움 · 답)에서 이 사건이 더하는 접기 사건들 — 그 사건까지 접은 것에서 그 사건 앞까지 접은 것을 뺀다(어댑터
// foldEventsOf — 기기 얹기 · 서버 접기와 같은 값). 이 사건이 그 제시의 첫 만남이면 제품이 「처음이 아니다」라고 한 제시의 장부 만남(어댑터
// priorOf)이 그 앞에 든다 — 그것을 버려 판 안의 학습자만 그 답을 첫 만남으로 세던 것(카본 끝 판 둘째 E). 도움 둘째 · 첫 답 뒤 도움 · 전달은
// 접기 사건이 없다(빈 목록).
// 거름 둘(marks): failed — 저장이 실패한 사건 번호. 기록부에 없는 사건이라 묶음에서 뺀다(그 도움 · 전달은 없던 것, 아르곤 끝 판 C6).
// excluded — 제외된 사건 번호 → 그 제외 사건. 기록부에 든 사건이라 빼지 않고 제외로 넘겨 어댑터가 뜻대로 접는다 — 제외된 도움도 도움이고
// (만남 · 도움 표시 그대로 — 설계 §5-2 「제외는 만났다는 사실을 지우지 않는다」), 제외된 전달 뒤의 소리는 「아직」이다(Fable 5.2 끝 판 둘째
// 넘친 #16 — 둘을 한 표로 「없던 것」으로 접어 답을 낼 때 이미 기록부와 갈렸다). 판 일지를 다시 돌릴 때도 지금 거름으로 이것을 다시
// 부른다 — 처음 접은 값(도움 · 답을 봤나 · 판정할 수 있나)은 그 뒤 앞 자식이 실패 · 제외되면 낡는다(GPT · 카본 끝 판 둘째 E). 제외 접기
// 사건(exclude)은 내지 않고, 그것이 거두는 답(제외된 답 · 제외된 제시의 답)은 거둔 답(gone — 기기 얹기 overlay와 같은 꼴, 만남만 남는다)으로
// 낸다 — 제외는 만났다는 사실을 지우지 않는다(설계 §5-2, Fable 5.2 합친 끝 판 F10).
function foldsOf(group, event, index, { failed, excluded }) {
  const at = group.children.findIndex(entry => entry.event.id === event.id);
  const before = (at < 0 ? group.children : group.children.slice(0, at)).filter(
    entry => !failed.has(entry.event.id),
  );
  const members = new Set([
    group.source.event.id,
    event.id,
    ...before.map(entry => entry.event.id),
  ]);
  const exclusions = [...excluded.values()].filter(entry => members.has(entry.event.targetId));
  const fold = children => foldEventsOf({ source: group.source, children, exclusions }, index);
  const had = new Set(fold(before).map(made => made.id));
  const folds = fold([...before, entryOf(event)]);
  const gone = new Set(folds.filter(made => made.kind === 'exclude').map(made => made.ref));
  return folds
    .filter(made => !had.has(made.id) && made.kind !== 'exclude')
    .map(made => (gone.has(made.id) ? { ...made, gone: true } : made));
}

// 닫은 판의 기록 자리가 아직 기록하지 않았고 지금 쓰는 중도 아닌가 — 같은 판을 두 번 기록하지 않는다(아르곤 끝 판 C7 · GPT 최종 GC2).
const unrecorded = slot => Boolean(slot) && !slot.recorded && !slot.writing;
// 막이에 걸린 쓰기인가(기록부 settleSet의 code) — 다른 탭이 저장소나 이 앱을 비워 그 판이 지워졌다. 다시 쓸 판이 아니다(개정안 5-1).
export const clearedCode = code => code === 'STORE_CLEARED' || code === 'APP_CLEARED';

// variants: 판 종류를 밝힌 코치의 차례 이름(얼린 배열, 미리 서울 기록 약속 개정안 5-1) — 있으면 startSet으로 연 판에서만 문항을 내고, 판의
// 첫 제시 앞에서 결정을, finishSet에서 마침을 쓴다. app: 체험 표시(5-2) — 이 코치가 쓰는 사건에 싣는 게임 이름(appTag 코치만).
// onAppCleared: 이 게임의 몫이 비워졌을 때(다른 탭 · 같은 문서의 다른 코치) 제품에 알린다 — 스스로 비우는 동안은 부르지 않는다(mute).
export function createSession({
  host,
  gameId,
  seed,
  dayOffset,
  mapItem,
  variants = null,
  app = null,
  onAppCleared = null,
}) {
  const params = host.params;
  const memory = host.memory;
  const s = {
    learner: null,
    open: null,
    journal: [],
    failed: new Set(), // 저장이 실패한 사건 번호
    excluded: new Map(), // 제외된 내 사건 번호 → 그 제외 사건(기록부가 든 것)
    setId: null,
    setSeq: 0,
    chosen: new Map(),
    groups: new Map(),
    own: new Set(), // 이 코치가 쓴 사건 번호 — 같은 문서 다른 코치의 쓰기만 다시 세우기를 부른다
    // 저장이 끝나면(written) 한 번 더 세울 내 답 · 도움 — 다시 세울 때 저장 중이던 것(repend), 이 호스트에서 저장 실패가 난 뒤의 것(host.failedOnce)
    recheck: new Set(),
    closed: null, // 닫은 판의 기록 자리 { setId, recorded, writing, decision }
    lastAt: 0,
    tag: coachTag(),
    unfinished: [], // 마침을 못 쓴 판 { setId, variant } — 판 종류를 밝힌 코치만(개정안 5-1)
    era: 0, // 이 게임의 몫이 비워질 때마다 오른다 — 비우기 전에 시작한 마침 쓰기가 비운 뒤의 「마침을 못 쓴 판」에 들지 않게
    muted: 0, // 스스로 비우는 중(개정안 5-2) — 자기 비우기의 알림으로 onAppCleared를 부르지 않는다
  };

  // 판을 연다. fallback: 판 없이 부른 메서드가 연 기본 판(판 옵션 없음). 판 열기는 일지가 빈 다시 세우기다(Fable 5.2 권고 — 두 길이
  // 갈릴 자리를 없앤다). 판을 열 때 남기는 것은 시각 · 옵션과, 보기가 아무것도 얹지 못할 때 일지를 다시 돌릴 바탕(base)뿐이다.
  function openSet(options = {}, { fallback = false, variant = null } = {}) {
    const now = host.now();
    s.open = {
      now,
      opts: { ...options, dayOffset },
      base: host.view(),
      fallback,
      sign: setSign(options),
      variant, // 판 종류를 밝힌 코치의 차례(개정안 5-1)
      decision: null, // 그 판의 결정 { id, setId, variant, saved, stored } — 첫 제시 앞에서 쓴다
    };
    s.journal = [];
    s.failed.clear();
    s.excluded.clear();
    s.chosen.clear();
    s.groups.clear(); // 앞 판의 제시 번호는 이 판에서 받지 않는다(GPT GC4)
    s.lastAt = now;
    s.setSeq += 1;
    // 판 번호의 꼴은 set-id.mjs 한 곳이다 — 읽는 함수(gameOfSet)와 함께 바뀐다(설계 주인 11-17 답 1).
    s.setId = setIdOf(gameId, now, s.tag, s.setSeq);
    build();
    return s.learner;
  }

  // 판이 낡았나 — 날이 바뀌었거나 오래 쉬었다. 기본 판은 이때 새로 열고(제품이 판을 닫지 않는 길에서 어제의 한도를 들지 않게),
  // 같은 뜻의 set도 이때는 새 판이다.
  const aged = now =>
    dayKey(now, params, dayOffset) !== s.learner.day.key || now - s.lastAt >= DEFAULT_SET_IDLE_MS;
  const stale = now => Boolean(s.open?.fallback) && aged(now);
  // 이 판 일지의 줄 수(단계 4 계획 §22-5 · Fable F6) — 저장 실패 · 제외와 상관없이 센다. 판이 열렸는가는 제시 · 본인 말 줄이 있는가로,
  // 판의 끝은 제시 줄 수로 잰다. 그래서 제시가 모두 실패하거나 제외된 판도 판 길이에서 끝난다(「끝나지 않는 판」을 막는다). 저장에 실패한
  // 제시도 판 길이에 세므로 그런 판은 하나 짧아질 수 있다 — 카본 끝 판 둘째 E2(「낸 수에서 뺀다」)를 4-5에서 거뒀다(짧아지는 쪽으로만 틀린다).
  const journaled = kinds => s.journal.filter(op => kinds.includes(op.kind)).length;

  const ensure = () => {
    const now = host.now();
    // 판 종류를 밝힌 코치는 판 없이 기본 판을 스스로 열지 않는다(개정안 5-1) — 차례 없이 적히는 판을 두지 않는다.
    if (variants && !s.learner?.session)
      throw new TypeError(
        'Atlas coach: 판 종류를 밝힌 코치는 startSet으로 연 판에서만 문항을 낸다',
      );
    const learner = s.learner?.session && !stale(now) ? s.learner : openSet({}, { fallback: true });
    s.lastAt = now;
    return learner;
  };
  // 문항이 나간 판에 같은 뜻의 set이 또 왔다 — 그 판이 아직 안 끝났으면 다시 열지 않는다(문항마다 set을 넘기는 제품이 「다시」 · 한도 ·
  // 판 번호를 잃지 않게). 판의 끝은 코치가 스스로 안다 — 판 길이만큼 문항이 나갔거나, 오래 쉬었거나 날이 바뀌었으면 새 판이다
  // (판을 닫지 않는 제품의 다음 판이 앞 판에 이어 붙어 새것이 굶지 않게 — Fable 다시 확인 N1).
  const repeated = set => {
    if (!s.learner?.session || s.open.fallback || set.more || s.open.sign !== setSign(set))
      return false;
    const length = Number.isInteger(set.length) && set.length > 0 ? set.length : Infinity;
    return (
      journaled(['present', 'say']) > 0 && journaled(['present']) < length && !aged(host.now())
    );
  };

  // 일지 한 줄을 판 상태에 다시 돌린다(기억은 버리는 사본이라 두 번 얹혀도 상관없다 — 기억은 호스트 보기에서 온다). 답 · 도움은 지금 거름
  // (실패 · 제외)으로 그 제시 묶음을 다시 접어 돌린다(foldsOf — 장부 만남 · 앞 도움이 빠져 첫 도움이 된 도움 · 거둔 답까지).
  function replay(tmp, op) {
    if (op.kind === 'present') present(tmp, op.row, params);
    else if (op.kind === 'say') say(tmp, memory, op.unit, op.say, op.at, params);
    else if (op.kind === 'answer' || op.kind === 'help')
      for (const fold of refolds(op)) apply(tmp, fold, op.parent);
  }
  // 그 제시 묶음을 지금 거름으로 다시 접어 이 줄의 사건이 더하는 접기 사건들.
  function refolds(op) {
    const group = s.groups.get(op.parent);
    const event = group?.children.find(entry => entry.event.id === op.eventId)?.event;
    return event ? foldsOf(group, event, host.index, s) : [];
  }
  // 접기 사건 하나를 학습자에 얹는다 — 답은 두뇌의 record(판의 「다시」 · 만난 단위까지), 도움 만남 · 장부 만남 · 거둔 답은 기기 얹기 그대로
  // (거둔 답은 만남만 — 판의 「다시」 · blank · 만난 단위에 닿지 않는다, Fable 5.2 합친 끝 판 F10). 돌려주는 값의 grade는 기억에 적힌 등급이다.
  // 답에는 그 제시 번호(pid)를 붙여 넘긴다 — 두뇌가 같은 제시의 뒤 답을 가른다(단계 4 계획 §23-5). 판 일지를 다시 돌릴 때도 같은 번호다.
  function apply(learner, fold, pid) {
    if (fold.kind === 'answer' && !fold.gone) {
      const answer = { ...fold.answer, id: fold.id, presentationId: pid };
      return record(learner, memory, fold.item, answer, fold.at, params);
    }
    return applyOwn(learner, fold, memory, params, host.index);
  }

  // 판 일지에 남는 줄 — 저장이 실패한 줄과 그 자식은 빠진다. 제외된 답 · 제시(제시면 그 답까지) · 본인 말도 빠진다(계획 §3-7 「제외도
  // 같다」). 도움은 제외돼도 남는다 — 기록부가 도움으로 세는 만남이다(foldsOf의 거름).
  const kept = op => {
    if (s.failed.has(op.eventId) || s.failed.has(op.parent)) return false;
    if (op.kind === 'help') return true;
    return !s.excluded.has(op.eventId) && !s.excluded.has(op.parent);
  };
  // 제외된 답과 제외된 제시에 온 답 — 일지에서는 빠지지만(낸 수 · 놓친 답에 안 든다) 다시 세울 때 그 줄을 다시 돌린다. foldsOf가 그 답을
  // 거둔 답(만남만)으로 내므로 장부 만남 · 그 답의 만남이 남고 판의 「다시」 · blank에는 닿지 않는다(설계 §5-2 「제외는 만났다는 사실을 지우지
  // 않는다」). 통째로 건너뛰면 뒤 사건의 foldsOf가 그 만남을 앞 몫(had)으로 빼거나(카본 합친 끝 판 D1), 장부 만남이 없는 제시(「처음이다」)면
  // 판 학습자에서 그 계열의 만남이 사라져 같은 계열의 뒤 답이 첫 만남으로 섰다(Fable 5.2 합친 끝 판 F10).
  const metOnly = op =>
    op.kind === 'answer' &&
    !s.failed.has(op.eventId) &&
    !s.failed.has(op.parent) &&
    (s.excluded.has(op.eventId) || s.excluded.has(op.parent));

  // 제외된 사건 — 어느 코치 · 탭이 제외했든(기록부가 든 제외 사건의 대상, GPT GC2). 다시 세울 때마다 기록부에서 새로 읽는다(저장이 실패한
  // 제외는 없던 것).
  function markExcluded() {
    s.excluded.clear();
    for (const event of host.trail.heldEvents())
      if (
        event.type === EVENT_TYPES.excluded &&
        s.own.has(event.targetId) &&
        !s.failed.has(event.id) &&
        !s.excluded.has(event.targetId)
      )
        s.excluded.set(event.targetId, entryOf(event));
  }

  // 판의 「낸 것」(하루 한도 · 새것 몫 — 계획 §16 ①). 다시 세울 때마다 지금 호스트의 것 전부를 다시 받고(서버 요약으로 온 다른 기기 줄 ·
  // 다른 탭 · 다른 코치 · 판 열기 전의 내 줄이 한 규칙으로 든다), 이 판 일지에서 다시 돌릴 내 제시만 사건 번호로 뺀다 — 그 줄은 일지를
  // 다시 돌리며 더한다. 시각을 견주지 않는다(탭 · 기기마다 시계가 다르고 서버는 시각을 누른다). 빼는 것은 실패도 제외도 아닌 내 제시뿐이다
  // (Fable 5.2 D7) — 저장에 실패한 제시는 기록부에 줄이 없어 빠지고, 제외된 제시는 기록부 · 서버의 「낸 것」에 남으므로 여기서도 센다.
  function issuedLog() {
    const replayed = new Set(
      s.journal.filter(op => op.kind === 'present' && kept(op)).map(op => op.eventId),
    );
    return host.issued().filter(row => !replayed.has(row.id));
  }

  // 놓친 답 — 틀림 · 「모르겠어요」(건너뜀 · 판정 못 한 답은 「다시」를 만들지 않는다 — 아르곤 끝 판 C8 ②).
  const missed = op => op.answer.correct === false || op.answer.unknown === true;

  // 고른 줄을 지금 학습자 상태로 새로 잰다 — recommend 뒤 present 전에 판이 다시 서면(다른 코치의 쓰기 · 본인 말) 낡은 처음 낸 단위 ·
  // 층으로 제시를 적지 않게(C8 ③). 층이 같으면 이유 · 회차(좁힌 까닭 포함)는 그대로 둔다.
  function refreshChosen() {
    for (const [key, row] of s.chosen) {
      const now = choose([row.item], s.learner, memory, host.now(), { params, seed })[0];
      // 다시 세운 줄이 낼 수 없는 줄(층 9 · none)이면 고른 줄에서 뺀다 — 제품이 그래도 내면 제품 순서 줄(hostRow)로 겨눈 단위를 채운다
      // (층 9 줄 그대로 내면 겨눈 단위 없이 제시 사건이 섰다, 카본 끝 판 B2).
      if (!now || now.none) s.chosen.delete(key);
      else s.chosen.set(key, now.tier === row.tier ? { ...now, why: row.why, arm: row.arm } : now);
    }
  }

  // 다른 탭 · 다른 코치 · 다른 기기의 본인 말이 이 판에서 놓친 뒤에 왔으면 그 단위의 「다시」를 거둔다(설계 §3-2 — 본인 말은 다시를 거둔다).
  function dropStated(session, fresh) {
    for (const unit of [...session.retries.keys()]) {
      const at = saidAt(fresh.memory.get(unit));
      if (at == null) continue;
      const missedAt = Math.max(
        ...s.journal
          .filter(
            op => op.kind === 'answer' && kept(op) && missed(op) && unitsOf(op.item).includes(unit),
          )
          .map(op => op.at),
      );
      if (at > missedAt) session.retries.delete(unit);
    }
  }

  // 아직 저장 중인 내 답 · 도움의 접기 사건을 지금 거름으로 다시 접어 호스트에 갈아 끼운다. 처음 접은 값(도움을 봤나 · 판정할 수 있나 ·
  // 거둔 답인가)은 저장하는 사이 같은 묶음의 앞 형제(전달 · 도움)가 실패하거나 제외가 오면 낡는다 — 그대로 두면 다시 세운 판이 호스트 보기에서
  // 받는 기억 · 능력 · 만남이 그 낡은 값이고, 곧이어 온 내 답의 written은 판을 다시 세우지 않아 답이 저장된 뒤에도 판 안이 다음 다시 세우기까지
  // 낡았다(Fable 5.2 합친 끝 판 넘친 #13). 저장이 끝난 사건은 호스트가 건너뛴다(기록부 보기가 이미 바로 접었다). 갈아 끼운 사건은 저장이
  // 끝나면 한 번 더 세운다(recheck) — 기록부는 실패한 도움의 만남을 그 판의 메모리에 두었다가 답이 저장되면 그 답의 만남으로 바꿔, 저장 전에
  // 얹은 값과 첫 만남이 갈린다.
  function repend() {
    for (const group of s.groups.values())
      for (const { event } of group.children)
        if (
          (event.type === EVENT_TYPES.attempted || event.type === EVENT_TYPES.helped) &&
          host.refold(event.id, made => foldsOf(group, made, host.index, s))
        )
          s.recheck.add(event.id);
  }

  // 판 상태를 세운다 — 판을 열 때(일지가 빈) · 바깥이 바뀔 때 같은 길이다.
  function build() {
    markExcluded();
    repend();
    const fresh = host.view();
    // 보기가 아무것도 얹지 못하는 동안은 판을 열 때의 사본 위에 일지를 통째로(기억까지) 다시 돌린다.
    const waiting = fresh.waitAll === true;
    const tmp = learnerOf(copyView(waiting ? s.open.base : fresh));
    tmp.log = issuedLog();
    startSession(tmp, s.open.now, params, s.open.opts);
    for (const op of s.journal) if (kept(op) || metOnly(op)) replay(tmp, op);
    dropStated(tmp.session, fresh);
    s.learner = {
      ...(waiting ? tmp : fresh),
      shown: tmp.shown,
      log: tmp.log,
      day: tmp.day,
      session: tmp.session,
      seq: tmp.seq,
      dayOffset: tmp.dayOffset,
    };
    refreshChosen();
  }
  // 열린 판을 다시 세운다(저장 실패 · 제외 · 다른 탭 · 같은 문서 다른 코치의 쓰기 · 서버 요약 · 옛 기록 옮기기).
  function rebuild() {
    if (s.open && s.learner?.session) build();
  }

  // 다시 세우기가 던지면 앞 상태를 두고 계기에 남긴다 — 듣는 함수가 던져 그 판이 뒤의 소식(저장 실패 등)을 못 듣는 일이 없게(N2).
  // 이 게임의 몫이 비워졌다(개정안 5-2) — 열린 판, 마침을 못 쓴 판, 학습자 상태, 고른 줄을 버린다. 비우기 전의 판 번호와 학습자가 새 기록에
  // 이어지지 않게(다음 판은 비운 뒤의 기록으로 연다). 스스로 비우는 중이 아니면 제품에 알린다 — 제품의 함수가 던져도 판은 그대로 버린다.
  // 저장소 전체 비우기(quiet)는 버리기만 한다 — 제품은 셸의 은퇴 알림이나 제가 부른 비우기로 이미 안다(카본 A1).
  function dropCleared(quiet = false) {
    s.era += 1;
    s.open = null;
    s.learner = null;
    s.journal = [];
    s.failed.clear();
    s.excluded.clear();
    s.chosen.clear();
    s.groups.clear();
    s.recheck.clear();
    s.closed = null;
    s.unfinished = [];
    if (quiet || s.muted > 0) return;
    try {
      onAppCleared?.({ app: gameId });
    } catch {
      // 제품의 알림이 던져도 판은 이미 버렸다
    }
  }

  // 비우기 알림이면 판을 버리고 참이다. 이 게임의 몫을 비운 알림만 판을 버린다 — 다른 게임의 비우기는 이 판에 닿지 않는다(record/app.mjs의
  // 몫 규칙). 저장소 전체를 비웠으면(다른 탭 · 같은 문서의 코치 · 이 코치) 판 종류를 밝힌 코치는 열린 판과 마침을 못 쓴 판도 버린다 — 남겨
  // 두면 지운 판의 결정과 마침을 비운 뒤의 저장소에 다시 쓰거나, 다른 차례의 판을 열지 못했다(카본 A1).
  function clearedNote(note) {
    if (note.kind === 'app-cleared') {
      if (note.app === gameId) dropCleared();
      return true;
    }
    if (note.kind !== 'cleared' || !variants) return false;
    dropCleared(true);
    return true;
  }

  const unsubscribe = host.subscribe(note => {
    if (clearedNote(note)) return;
    if (note.kind === 'failed') s.failed.add(note.id);
    // 같은 문서 다른 코치의 쓰기만 — 내 쓰기는 이미 판에 들었다. 다시 세울 때 저장 중이던 내 사건(recheck)만 저장이 끝나면 한 번 더 세운다.
    const again = s.recheck.delete(note.id);
    if (note.kind === 'written' && s.own.has(note.id) && !again) return;
    if (note.kind === 'offline') return;
    try {
      rebuild();
    } catch {
      host.health?.note('recommend', { ok: false, code: 'REBUILD_FAILED' });
    }
  });
  // 이 코치의 쓰기(호스트에 넘기고 번호를 적어 둔다).
  const write = (type, fields, extra) => {
    const made = host.write(type, app ? { ...fields, app } : fields, extra);
    s.own.add(made.event.id);
    return made;
  };

  // 판의 결정과 마침을 맞춘다(개정안 5-1 「한 판에 결정 하나, 한 결정에 마침 하나」 — 기록부 settleSet). 저장소의 쓰기 트랜잭션이 꼬리까지
  // 읽어 그 판의 결정과 마침이 이미 있으면 쓰지 않는다 — 다른 탭이 같은 판을 갚고 있어도 둘이 되지 않는다. complete가 거짓이면 결정만이다.
  // 쓴 번호는 이 판의 것으로 적어 자기 쓰기 알림에 판을 다시 세우지 않는다. decisionId는 열린 판의 결정이 잡아 둔 번호다 — 그 결정을 아직
  // 쓰지 못했으면 기록부가 같은 번호로 쓴다(GA5). { reserved, done } — 호스트 writeSet 그대로.
  const settle = ({ setId, variant, decisionId = null }, complete, point = null) =>
    host.writeSet(
      {
        experienceId: `${gameId}.set`,
        setId,
        variant,
        complete,
        app,
        ...(point ? { point } : {}),
        ...(decisionId ? { decisionId } : {}),
      },
      id => s.own.add(id),
    );
  // 열린 판의 결정 — 첫 제시 앞에서 맞추고 열린 판이 쥔다. 같은 판의 다음 제시와 finishSet이 함께 보아, 저장이 실패한 것을 알면 다음 제시가
  // 한 번 다시 맞춘다(그 사이 다른 쓰기가 결정을 남겼으면 기록부가 쓰지 않고 그 번호로 답한다). id는 쓰면 쓸 번호였다가 저장이 끝나면 실제
  // 결정의 번호다.
  function decide() {
    const open = s.open;
    if (open.decision && open.decision.saved !== false) return open.decision;
    const run = settle(
      { setId: s.setId, variant: open.variant, decisionId: open.decision?.id },
      false,
    );
    const decision = { id: run.reserved.decisionId, saved: null, stored: null };
    decision.stored = run.done.then(result => {
      decision.saved = result.ok;
      if (result.ok) decision.id = result.decisionId;
      return result.ok;
    });
    open.decision = decision;
    return decision;
  }
  // 마침을 맞춘다 — 결정이 없으면 기록부가 같은 트랜잭션에서 결정부터 쓴다(부모 없는 마침이 남지 않는다). 저장이 실패하면 그 판을 마침을
  // 못 쓴 판에 넣어 다음 startSet이나 finishSet이 다시 맞춘다. 막이에 걸렸으면(저장소나 이 앱이 비워져 그 판이 지워졌다) 넣지 않고, 쓰는 사이
  // 이 게임의 몫이 비워졌어도(era) 넣지 않는다 — 비우기 전의 판이 비운 뒤의 기록에 이어지지 않게.
  // 다시 맞출 때도 그 판의 결정 번호를 넘겨 첫 결정을 잡은 세상에만 쓴다(카본 A1).
  function complete(set) {
    const era = s.era;
    const run = settle(set, true);
    const saved = run.done.then(result => {
      if (!result.ok && era === s.era && !clearedCode(result.code))
        s.unfinished.push({
          setId: set.setId,
          variant: set.variant,
          decisionId: run.reserved.decisionId,
        });
      return result.ok;
    });
    return { reserved: run.reserved, saved };
  }
  // 마침을 못 쓴 판들의 마침부터 다시 맞춘다(5-1).
  function retryUnfinished() {
    for (const set of s.unfinished.splice(0)) complete(set);
  }
  // 판 종류를 밝힌 코치의 판 열기(개정안 5-1) — 열린 판과 다른 차례면 아무것도 하기 전에 틀림, 같은 차례면 false. 마침을 못 쓴 앞 판의 마침부터
  // 다시 쓴 뒤 연다.
  function startVariant(set, variant) {
    const open = Boolean(s.open && s.learner?.session);
    if (open && s.open.variant !== variant)
      throw new TypeError(
        'Atlas coach: 열린 판과 다른 차례의 판은 앞 판을 finishSet으로 닫은 뒤 연다',
      );
    retryUnfinished();
    if (open) return false;
    openSet(set, { variant });
    return true;
  }
  // 판을 닫는다(판 종류를 밝힌 코치) — 닫은 판의 기록 자리(closed)는 두지 않는다. 마침은 finishVariant가 그 자리에서 쓴다.
  function shut() {
    s.open = null;
    if (s.learner) s.learner.session = null;
    s.chosen.clear();
    s.groups.clear();
  }

  function pairsOf(candidates, { audio, notNow } = {}) {
    const pairs = candidates
      .map(product => ({ product, item: mapItem(product) }))
      .filter(pair => pair.item);
    const kept = new Set(
      filterCandidates(
        pairs.map(pair => pair.item),
        { audio, notNow },
      ),
    );
    return pairs.filter(pair => kept.has(pair.item));
  }

  // 판이 일찍 끝날 때 제품이 사실대로 말하려고 — 새것이 한도에 걸려 남았나, 복습 상한 · 끈질긴 단위 몫에 걸렸나, 이 판에서 돌아온 것을 냈나.
  function factsOf(rows) {
    const session = s.learner.session;
    const limited = rows.some(
      row =>
        row.tier === 9 &&
        row.held == null &&
        row.firstHere.length > 0 &&
        !session.blank.has(row.item.itemKey),
    );
    const held = rows.find(row => row.held)?.held ?? null;
    const servedDue = s.journal.some(op => op.kind === 'present' && kept(op) && op.row.tier === 1);
    return { limited, held, servedDue };
  }

  return {
    get learner() {
      return s.learner;
    },
    get setId() {
      return s.setId;
    },
    openSet,
    ensure,
    rebuild,
    // 판을 연다(startSet — 단계 4 계획 §23-6 · 설계 주인 11-19 밤). 열린 판이 있으면 제시가 있든 없든 열지 않고 false다 — 먼저 낸 제시가
    // PRESENTATION_GONE이 되지 않게(GPT GA3). 낡은 기본 판(날이 바뀜 · 오래 쉼)은 다음 제시가 어차피 새로 여니 이 판으로 연다.
    // 판 종류를 밝힌 코치(variant)는 열린 판이 있으면 같은 차례만 false이고, 다른 차례면 틀림이다 — 숙제 걸음이 장면 판에 적히지 않게
    // (개정안 5-1). 마침을 못 쓴 앞 판의 마침부터 다시 쓴다.
    start(set, variant = null) {
      if (variants) return startVariant(set, variant);
      if (s.open && s.learner?.session && !stale(host.now())) return false;
      openSet(set);
      return true;
    },
    choose(candidates, options = {}) {
      if (variants && options.set)
        throw new TypeError(
          'Atlas coach: 판 종류를 밝힌 코치는 choose에 판 옵션을 넘기지 않는다(startSet으로 연다)',
        );
      if (options.set && !repeated(options.set)) openSet(options.set);
      else ensure();
      const pairs = pairsOf(candidates, options);
      const products = new Map(pairs.map(pair => [pair.item.itemKey, pair.product]));
      // formats: 학습자가 확인해 준 문제 형식 성향(select/choose.mjs formatPrefs) — 제품이 넘길 때만.
      const rows = choose(
        pairs.map(pair => pair.item),
        s.learner,
        memory,
        host.now(),
        { params, seed, formats: options.formats ?? null },
      );
      if (rows[0]) rows[0] = pooled(rows[0], options.pool);
      s.chosen.clear();
      if (rows[0] && !rows[0].none) s.chosen.set(rows[0].item.itemKey, rows[0]);
      return { rows, products, facts: factsOf(rows) };
    },

    present(product, { firstExposure, seen } = {}) {
      ensure();
      const item = mapItem(product);
      if (!item) throw new TypeError('Atlas coach: 지도 · 계약에 맞지 않거나 은퇴한 문항이다');
      const now = host.now();
      const picked = s.chosen.get(item.itemKey);
      s.chosen.clear();
      const chosenRow =
        picked ??
        hostRow(
          choose([item], s.learner, memory, now, { params, seed })[0],
          s.learner,
          memory,
          now,
          params,
        );
      const fields = presentedFields({
        row: chosenRow,
        product,
        setId: s.setId,
        editions: { ...params.editions, index: host.index.edition },
        firstExposure:
          firstExposure === false || seen === true ? false : seen === false ? true : null,
      });
      if (variants) decide(); // 판의 결정은 그 판의 첫 제시보다 먼저(개정안 5-1)
      const { event } = write(EVENT_TYPES.presented, fields, { issued: issuedOf(chosenRow) });
      const row = { ...chosenRow, at: Date.parse(event.at) };
      present(s.learner, row, params);
      s.journal.push({ kind: 'present', eventId: event.id, row });
      s.groups.set(event.id, { source: entryOf(event), children: [], item, row, attempts: 0 });
      return event.id;
    },

    // 끝났거나 모르는 제시(닫은 판 · 낡아 새로 연 기본 판 · 다른 판의 번호)는 코드 PRESENTATION_GONE으로 던진다 — 생활 판 겉이 글자 대신
    // 코드로 가려 그 문항을 다시 보이고 답을 잇는다(Fable 5.2 합친 끝 판 F4).
    group(pid) {
      const group = s.groups.get(pid);
      if (!group)
        throw Object.assign(new Error('Atlas coach: 끝났거나 모르는 제시다'), {
          code: 'PRESENTATION_GONE',
        });
      return group;
    },

    help(pid, kind) {
      const group = this.group(pid);
      if (!HELP_KINDS.includes(kind)) throw new TypeError('Atlas coach: 도움의 종류가 아니다');
      const fields = {
        presentationId: pid,
        helpId: kind,
        level: HELP_LEVELS[kind] ?? 'cue',
        contentRef: `${gameId}.${kind}`,
      };
      // 저장에 실패한 도움은 없던 일 — 그 뒤의 도움이 첫 도움이다(접기와 같은 거름, 카본 끝 판 B3). 제외된 도움은 도움이다(기록부와 같게 —
      // 넘친 #16). 첫 답 뒤에 본 도움(되짚기) · 둘째 도움은 접기 사건이 없다 — 어댑터가 도움 만남을 세우지 않는다(설계 §3-3 · Fable 5.2 최종 F1).
      let folds = [];
      const { event, stored } = write(EVENT_TYPES.helped, fields, {
        fold: made => {
          folds = foldsOf(group, made, host.index, s);
          return folds.length ? folds : null;
        },
      });
      // 이 호스트에서 저장 실패가 난 뒤의 도움은 저장이 끝날 때 한 번 더 세운다 — 기록부가 실패한 쓰기의 만남을 들고 있어 판 안에 얹은 값과
      // 저장된 뒤 보기의 첫 만남이 갈린다(설계 주인 결정 6 · 넘친 #13의 남은 반쪽).
      if (host.failedOnce()) s.recheck.add(event.id);
      for (const fold of folds) apply(s.learner, fold, pid);
      // 판 일지에는 도움마다 — 보기가 아무것도 얹지 못하는 동안 다시 세워도(일지를 판을 열 때의 사본에 다시 돌림) 이 도움의 만남 · 능력이
      // 사라지지 않고(카본 끝 판 D), 앞 도움이 실패하면 이 도움이 첫 도움으로 선다(카본 끝 판 둘째 E). 이 도움이 실패하면 다른 줄처럼
      // 빠진다(kept).
      s.journal.push({ kind: 'help', eventId: event.id, parent: pid });
      group.children.push(entryOf(event));
      return { event, stored };
    },

    delivery(pid, { audio }) {
      const group = this.group(pid);
      const { event, stored } = write(EVENT_TYPES.delivery, { presentationId: pid, audio });
      group.children.push(entryOf(event));
      return { event, stored };
    },

    answer(pid, result) {
      const group = this.group(pid);
      const attemptNo = result?.attemptNo ?? group.attempts + 1;
      if (attemptNo !== group.attempts + 1)
        throw new TypeError('Atlas coach: 같은 제시의 답은 차례대로다');
      const verdict = verdictOf(result, group.item);
      const fields = attemptFields(pid, attemptNo, verdict, result);
      let folds = [];
      const made = write(EVENT_TYPES.attempted, fields, {
        fold: event => {
          folds = foldsOf(group, event, host.index, s);
          return folds;
        },
      });
      // 이 호스트에서 저장 실패가 난 뒤의 답도 저장이 끝날 때 한 번 더 세운다(위 help와 같은 까닭 — 답할 때 판 안은 실패 만남이 든 met으로
      // 첫 만남이 아니고, 저장된 뒤 보기는 이 답이 첫 만남이다).
      if (host.failedOnce()) s.recheck.add(made.event.id);
      group.children.push(entryOf(made.event));
      group.attempts += 1;
      const fold = folds.find(one => one.id === made.event.id);
      const presented = group.source.event;
      // 장부 만남(제품이 「처음이 아니다」라고 한 제시의 첫 만남)을 답보다 먼저 얹는다 — 기록부 · 서버 접기와 같은 첫 만남(카본 끝 판 둘째 E).
      // 이미 제외된 제시에 늦게 온 답은 거둔 답이다 — 호스트 pending · 판 안에 만남만 얹고 등급은 없다(Fable 5.2 합친 끝 판 F10).
      for (const prior of folds) if (prior !== fold) apply(s.learner, prior, pid);
      const answer = { ...fold.answer, id: fold.id };
      const out = apply(s.learner, fold, pid);
      s.journal.push({
        kind: 'answer',
        eventId: made.event.id,
        parent: pid,
        item: fold.item,
        answer,
        at: fold.at,
      });
      return {
        event: made.event,
        verdict,
        fold,
        grade: out.grade,
        stored: made.stored,
        group,
        modality: presented.modality,
      };
    },

    // 본인 말 — 판을 열지 않는다(「나」 화면은 판이 아니다). 열린 판이 있으면 그 판의 「다시」도 거둔다.
    tell(unit, kind) {
      let fold = null;
      const made = write(
        EVENT_TYPES.stated,
        { unit, say: kind },
        {
          fold: event => {
            fold = { kind: 'say', id: event.id, at: Date.parse(event.at), unit, say: kind };
            return fold;
          },
        },
      );
      if (s.learner?.session) {
        say(s.learner, memory, unit, kind, fold.at, params);
        s.journal.push({ kind: 'say', eventId: made.event.id, unit, say: kind, at: fold.at });
        refreshChosen();
      }
      return made;
    },

    // 제외 — 저장되면 그 사건(제시면 그 제시의 답까지)은 판 상태에서도 없던 것이다(다시 세우기가 기록부의 제외 사건을 읽는다).
    exclude(targetId) {
      const made = write(EVENT_TYPES.excluded, { targetId });
      made.stored.then(ok => {
        if (ok) rebuild();
      });
      return made;
    },
    // 판 응답 빼기(단계 4 계획 §22-5) — 판 응답은 판 상태에 없으므로 다시 세우지 않는다. 겨눈 응답이 기기에 없어도 「닿는 줄 없음」으로
    // 적는다(기록부 valueOf의 nothingTouched). 겨눈 것이 판 응답인지는 코치 겉(excludeResponse)이 본다.
    excludeResponse(targetId) {
      return write(EVENT_TYPES.excluded, { targetId }, { nothingTouched: true });
    },

    close() {
      // 닫은 판 — 판 기록(finishSet)은 그 판 번호로 한 번만 남는다(아르곤 끝 판 C7).
      if (s.open) s.closed = { setId: s.setId, recorded: false, writing: false, decision: null };
      s.open = null;
      if (s.learner) s.learner.session = null;
      s.chosen.clear();
      s.groups.clear(); // 닫은 판의 제시에는 답을 받지 않는다(GPT GC4)
    },
    get isOpen() {
      return Boolean(s.open && s.learner?.session);
    },
    // 판 기록을 남길 판 — 열린 판, 아니면 닫혔지만 아직 기록하지 않은(쓰는 중도 아닌) 판. 없으면 null.
    recordable() {
      if (s.open && s.learner?.session) return s.setId;
      return unrecorded(s.closed) ? s.closed.setId : null;
    },
    // 닫은 판의 기록 자리를 잡는다(finishSet이 판을 닫은 뒤) — 저장이 끝날 때까지 「쓰는 중」이라 같은 판을 또 쓰지 않는다. 앞 시도에서
    // 저장된 결정이 있으면 자리에 남아 있다(decision — 다시 쓸 때 마침만 단다, GPT 최종 GC2). 그 판(setId)의 자리가 아니면 null.
    claimRecord(setId) {
      if (!unrecorded(s.closed) || s.closed.setId !== setId) return null;
      s.closed.writing = true;
      return s.closed;
    },
    // 판 기록의 저장 결과 — 결정 · 마침이 다 저장됐으면 기록 끝, 아니면 자리를 풀어 다음 finishSet이 다시 쓴다(저장된 결정은 남긴다).
    settleRecord(slot, { decision, ok }) {
      slot.writing = false;
      if (decision) slot.decision = decision;
      slot.recorded = ok;
      return ok;
    },
    // 판 종류를 밝힌 코치의 판 닫기(개정안 5-1). record가 참이면 마침을 못 쓴 앞 판들의 마침부터 다시 맞추고, 이 판에 문항이 나갔으면 그
    // 판의 마침을 맞춘다(결정이 없으면 결정부터). 문항이 없던 판은 아무것도 쓰지 않는다. 거짓이면 마침 없이 닫는다(결정만 남은 「마치지 않은
    // 판」). { setId, decisionId, completionId, saved, empty } — 번호는 이 닫기가 쓰면 쓸 번호(결정은 저장이 확인된 열린 판의 것, 저장 중이거나
    // 실패했으면 마침의 트랜잭션이 같은 번호로 쓴다 — GA5)이고, saved는 마침 저장의 약속이며 쓴 것이 없으면 null이다. empty는 문항이 없던
    // 판이다(GA7). 다른 탭이 같은 판을 먼저 갚았으면 저장소에는 그 마침이 남고 saved는 참이다.
    finishVariant(record) {
      const open = s.open && s.learner?.session ? s.open : null;
      const setId = open ? s.setId : null;
      const decision = open?.decision ?? null;
      shut();
      const none = { setId, decisionId: null, completionId: null, saved: null, empty: !decision };
      if (!record) return none;
      retryUnfinished();
      if (!decision) return none;
      const done = complete({ setId, variant: open.variant, decisionId: decision.id });
      const decisionId = decision.saved === true ? decision.id : done.reserved.decisionId;
      return { setId, decisionId, completionId: done.reserved.completionId, saved: done.saved };
    },
    // 갚을 마침(개정안 5-1, index.mjs completeSet) — 문서가 닫혀 마침을 못 쓴 판의 마침을 그 판을 열 때의 비운 자리(point)를 막이로 걸고
    // 맞춘다. 기록부 settleSet의 결과 약속 그대로다. 들고 있는 마침을 못 쓴 판은 그대로 둔다 — 다음에 다시 맞춰도 저장소가 둘을 쓰지 않는다.
    completeOwed({ setId, variant, point }) {
      return settle({ setId, variant }, true, point).done;
    },
    // 스스로 비우는 동안(개정안 5-2) — 자기 비우기의 알림으로 제품의 onAppCleared를 부르지 않는다(판은 그대로 버린다). 돌려준 함수로 푼다.
    mute() {
      s.muted += 1;
      let held = true;
      return () => {
        if (held) s.muted -= 1;
        held = false;
      };
    },
    dispose() {
      unsubscribe();
      s.groups.clear();
    },
  };
}
