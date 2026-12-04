// WORLD 「짧은 연습」의 새 판(Atlas 재설계 단계 4-1 — docs/_ops/qa/atlas-redesign-20261110/단계4_계획.md §7). 개발 깃발 atlasNext 뒤에서만 돈다.
// 지금 판(world-reading-practice.mjs createPracticeSession)은 한 글자도 바꾸지 않고, 같은 겉(next · replay · delivery · answer · skip · stop ·
// results)을 여기 따로 둔다. 달라진 것:
//   ① 다음 문항은 엔진(코치 3판 recommend)이 고른다 — 그 항목의 연습 문항 전부가 후보이고, 놓친 단위는 다른 문항으로 다시, 돌아온 단위는
//      돌아온 것으로 나온다. 측정(처음 본 문항의 혼자 낸 첫 답)은 지금 계약 그대로라 「내 위치」 근거는 같은 답에서만 선다.
// ② 판은 길이 n(3 · 5 · 7)으로 열고 새것 한도는 단위로 3n이다(TOPIK 문항은 단위가 둘 · 셋인 것이 많다 — 계획 §7 · 검수 A1).
//   ③ 엔진이 낼 것이 없다(none)고 하면 판을 끝낸다. 할 것이 없다(idle)고 하면 처음 보는 문항으로 잇는다 — 처음 보는 문항은 측정
//      기회다(그 항목의 새 문항으로 확인하는 연습의 약속). 엔진의 채우기 차례는 「한 번도 안 본 문항」을 앞세우지 않으므로, 맨 앞 채우기가
// 이미 본 문항이면 후보를 처음 보는 문항으로 좁혀 한 번 더 묻고(엔진이 그 안에서 고른다), 그것도 없을 때만 끝낸다(설계 P1-1).
//      끝난 까닭(ending)은 그 판의 사실에서 고르고, 끝 문장에 엔진 문장을 쓰는 것은 그 까닭이 엔진의 것(capped · stubborn)일 때뿐이다
//      — 돌아온 것을 안 낸 판에 「오늘 돌아온 것은 다 만났어요」를 쓰지 않고, idle로 끝난 판도 제품 문장을 쓴다(A1).
//   ⑥ 판이 끝나거나 그만두면 코치의 판을 닫는다(finishSet record: false — 판 기록은 셸이 응답과 함께 남긴다). 닫지 않으면 다음 판의
//      같은 뜻 set이 「이미 열린 판」으로 이어진다(코치는 문항이 나간 판에 같은 set이 또 오면 다시 열지 않는다).
//   ④ 문항마다 이유(why) · 끈질긴 단위 표시(stubborn) · 「모르겠어요」(unknown)를 보기에 싣고, 문항 앞 해설(preHelp)을 받는다.
//   ⑤ 혼자 맞힘(independent)은 저장이 끝난 뒤의 값이다 — settled()가 판의 답이 모두 저장된 뒤 풀린다(판 끝 화면은 그 뒤에 그린다).
// 듣기 · 허용 재생 · 건너뛰기 · 그만두기 · 답 뒤 「정답 보기」 도움은 지금 판과 같다(같은 시험을 두 모듈에 건다).
// 재생 셈(allowedPlays · nextPlay)은 지금 판과 같은 것(world-exam-form.mjs)을 셸이 넘긴다 — 브라우저에서 그 파일은 계정 묶음 안에만 있어
// 이 모듈이 따로 부르면 받지 못한다(리허설 화면 확인에서 잡음).

export const NEXT_POLICY = Object.freeze({
  version: 'world-practice-next-1',
  newPerItem: 3,
});
// 듣기 문항인가(소리가 드는가) — 이 판의 소리 거름, 다시 확인 카드의 「낼 수 있나」 판정(world-position-next.mjs unitRoutes의 silentItems),
// 연습 화면의 풀(셸 — 입구가 주는 listeningOf)이 함께 쓰는 한 술어다. 따로 지으면 판정과 풀이 다른 문항 집합을 볼 수 있다(아홉째 검수
// 준비 · 설계 주인 11-30).
export const listeningOf = item => item.audioRequired ?? item.modality === 'listening';

// 엔진 문장이 그 끝 까닭을 말하는 이유 종류 — 이 둘일 때만 엔진의 문장을 판 끝 줄에 쓴다. idle(「오늘 돌아온 것은 다 만났어요. 가볍게
// 이어가요.」)은 채우기로 이어 가는 판의 말이라, 판이 idle로 끝나는 때(돌아온 것을 냈고 처음 보는 문항도 다 쓴 때)에는 제품 문장을 쓴다
// (11-12 화면 검수 A1 — 「가볍게 이어가요」와 「N문항 더 하기」가 0문항 판으로 이어졌다).
const IDLE = 'idle';
export const ENGINE_ENDINGS = Object.freeze({
  capped: 'day.capped',
  stubborn: 'pace.stubborn',
});

// 판 끝 줄의 엔진 문장 — 끝 까닭과 엔진 이유가 같은 말일 때만(아니면 null, 화면은 제품 문장을 쓴다). 끝 까닭이 표에 없으면 견주지 않는다 —
// 표 밖의 까닭(limited 등)과 code 없는 이유가 undefined끼리 같아 엔진 문장이 끝 줄에 섰다.
export const endingLine = (kind, why) =>
  why?.line && Object.hasOwn(ENGINE_ENDINGS, kind) && ENGINE_ENDINGS[kind] === why.code ? why.line : null;

// 판이 끝난 까닭 — 그 판에서 실제로 일어난 일에서 고른다(돌아온 것을 만나지 않은 판에 「다 만났어요」를 쓰지 않는다).
// 엔진이 낼 것이 없다(none)고 해도 그 판의 사실이 먼저다 — 하루 새 단위 한도를 다 쓴 날 새 항목의 판은 한 문항도 못 내고 none이지만
// 끝 까닭은 limited(「이번 판의 새 말은 여기까지예요」 + 「새 말 더 배우기」)다(계획 §7, 최종 F2). none은 사실이 없을 때만.
export function endingOf(picked, served) {
  if (!picked) return { kind: 'done' };
  const facts = picked.facts ?? {};
  if (facts.held === 'day') return { kind: 'capped' };
  if (facts.held === 'stubborn') return { kind: 'stubborn' };
  if (facts.limited) return { kind: 'limited' };
  if (picked.status === 'none') return { kind: 'none' };
  if (facts.servedDue || served.due) return { kind: 'idle' };
  return { kind: 'exhausted' };
}

// 같은 지문 세트의 다른 문항을 이미 봤으면 처음 보는 문항이 아니다(world-exam-form.mjs freshBySet과 같은 생각).
function setSeen(pool, item, seen) {
  if (!item.setId) return false;
  return pool.some(other => other !== item && other.setId === item.setId && seen(other) === true);
}

// 측정용 「앞서 만났나」의 값 — 처음 보는 문항 고르기와 같은 지문 세트 판정은 측정 자격의 일이라 화면용 seen이 아니라 met을 쓴다
// (띄우기만 하고 닫힌 문항은 아직 측정 기회다 — 검수 끝 판). 모르면(null) 만난 것으로 친다(측정을 부풀리지 않게). met 칸이 없는 옛 답만 seen을
// 쓴다 — 칸이 있는 null을 seen으로 넘기면 띄운 적 없는 모르는 문항이 처음 보는 문항이 되었다(j 검수 M65).
export const metOf = exposure =>
  exposure && Object.hasOwn(exposure, 'met') ? (exposure.met ?? true) : (exposure?.seen ?? true);
// 처음 보는 짧은 연습 문항의 판정 — 만난 적 없고 같은 지문 세트의 다른 문항도 만나지 않은 것(그래야 그 답이 측정 근거가 된다 — 검수 끝 판).
// setPool: 같은 지문 세트를 찾을 문항 전체 · met(item): 측정용 「앞서 만났나」. 세션과 길 표(world-home-games.mjs createRoutes — 단계4_계획
// §25-3 불변식 다)가 함께 부른다. 길 표가 「짧은 연습」이라고 한 능력에 실제 짧은 연습이 낼 처음 보는 문항이 남게 하려는 것이다.
export const practiceFresh =
  ({ setPool, met }) =>
  item =>
    met(item) === false && !setSeen(setPool, item, met);

// setPool: 같은 지문 세트를 찾을 문항 전체(기본은 pool) — 세트의 다른 문항이 다른 항목일 수 있어 셸은 은행 전체를 넘긴다.
export function createPracticeNextSession({
  coach,
  pool,
  setPool = pool,
  length = 5,
  audioAvailable = true,
  more = false,
  lang = 'ko',
  // 학습자가 「맞춤 정보」에서 확인해 준 문제 형식({ liked, disliked } — world-learning-plan.mjs worldTopicAnswers). 엔진이 같은 급한 정도 안에서만 쓴다.
  formats = null,
  plays: { allowedPlays, nextPlay } = {},
} = {}) {
  if (
    !coach ||
    ['recommend', 'present', 'answer', 'help', 'delivery', 'exposure'].some(
      name => typeof coach[name] !== 'function',
    )
  )
    throw TypeError('WORLD practice next needs the Atlas coach');
  if (typeof allowedPlays !== 'function' || typeof nextPlay !== 'function')
    throw TypeError('WORLD practice next needs the play counters (allowedPlays · nextPlay)');
  if (!Array.isArray(pool) || !pool.length || !Number.isInteger(length) || length < 1)
    throw TypeError('WORLD practice next needs its pool and a length');
  // 측정용 「앞서 만났나」와 처음 보는 문항의 판정은 길 표와 같은 함수다(metOf · practiceFresh). 소리를 끈 판은 엔진 고르기(recommend의 audio)가
  // 듣기 문항을 내지 않으므로, 남은 처음 보는 문항 · 좁혀 묻기 · 한도 묻기에서도 듣기 문항을 뺀다 — 듣기만 남았는데 「N문항 더 하기」가 서서
  // 다음 판이 0문항으로 끝나지 않게(5-3 ② D2).
  const met = item => metOf(coach.exposure(item));
  const unseen = practiceFresh({ setPool, met });
  const fresh = item => unseen(item) && (audioAvailable || !listeningOf(item));
  const results = [];
  const pending = [];
  const served = { due: false };
  let index = -1;
  let current = null;
  let stopped = false;
  let ending = null;
  // 첫 화면의 다음 재생 값은 제시 앞에 셀 수 있다(next) — 셈을 넘기지 않으면 지금 문항에서 센다.
  const UNCOUNTED = Symbol('uncounted');
  const view = (first = UNCOUNTED) =>
    current && {
      index,
      total: length,
      // 판 길이는 「최대」다 — 엔진이 낼 것이 없으면 그 전에 끝난다(화면은 끝을 약속하지 않는 진행 글을 쓴다, 4-1 화면 최종 F4).
      upTo: true,
      item: current.item,
      answered: current.answered,
      feedback: current.feedback,
      heard: current.heard,
      audio: current.audio,
      plays: { ...current.plays },
      next: first !== UNCOUNTED ? first : nextPlay(current.plays, { heard: current.heard }),
      why: current.why,
      fresh: current.fresh,
      stubborn: current.stubborn,
      targetLabel: current.targetLabel,
      preHelped: current.preHelped,
      unknown: current.unknown,
    };
  const close = (out, choiceId, skipped) => {
    current.answered = true;
    const row = {
      skillId: current.item.skillId,
      itemId: current.item.id,
      itemKey: current.item.itemKey,
      choiceId,
      skipped,
      verdict: out.verdict,
      independent: false,
      assisted: null,
      stored: null, // 저장 결과가 오기 전 — 오면 true · false
      eventId: out.eventId ?? null,
      plays: { ...current.plays },
    };
    results.push(row);
    // 근거 약속이 거부되면 저장 실패로 센다 — 거부를 그대로 두면 미처리 거부가 나고, 판 끝 Promise.all이 다른 답의 저장을
    // 기다리지 않고 끊기며, 그 행이 「다시 만나 맞힘」에 들었다(11-12 화면 검수 A5).
    pending.push(
      Promise.resolve(out.evidence).then(
        evidence => {
          row.independent = evidence.independent === true;
          row.assisted = evidence.assisted ?? null;
          row.stored = evidence.stored !== false;
        },
        () => {
          row.independent = false;
          row.stored = false;
        },
      ),
    );
    return { ...row };
  };
  const skip = () => {
    if (!current || current.answered) return null;
    return close(
      coach.answer(current.pid, {
        correct: null,
        assessable: false,
        reason: current.heard ? 'unanswered' : 'audio',
      }),
      null,
      true,
    );
  };
  function pick() {
    const options = { audio: audioAvailable, lang, formats };
    if (index === 0) options.set = { length, newLimit: NEXT_POLICY.newPerItem * length, more };
    return coach.recommend(pool, options);
  }
  // 할 것이 없을 때(idle) 처음 보는 문항으로 좁혀 한 번 더 묻는다. 없으면 null.
  // 처음 보는 문항 — 만난 적 없고 같은 지문 세트의 다른 문항도 만나지 않은 것(그래야 그 답이 측정 근거가 된다 — 검수 끝 판).
  function pickFresh() {
    const candidates = pool.filter(fresh);
    if (!candidates.length) return null;
    // pool: 'unseen' — 그 제시의 근거 칸에 「제품이 처음 보는 문항으로 좁힘」을 남긴다(단계 5가 측정 문항과 보통 채우기를 가른다).
    const again = coach.recommend(candidates, { audio: audioAvailable, lang, formats, pool: 'unseen' });
    return again.status !== 'none' && fresh(again.selected) ? again : { ...again, fresh: false };
  }
  // 판 길이를 다 낸 뒤, 다음 판이 첫 문항을 낼 수 있는지 묻는다(5-3 전 고침 GH3). 판을 열지 않는 plan으로 묻고, plan은 학습자 상태를 바꾸지
  // 않는다. 엔진이 겨눌 것(다시 · 돌아온 것 · 새 단위, 층 2 이하)이 있거나 처음 보는 문항을 낼 수 있으면 다음 판이 선다. 처음 보는 문항이
  // 남았는데 둘 다 아니면 하루 새 말 한도에 걸린 것이라 끝 까닭을 limited로 둔다. 「새 말 더 배우기」로 연 판(more)과 그 뒤 판은 그 한도에
  // 걸리지 않아 묻지 않는다. 하루 복습 상한에 걸린 날(capped)은 plan이 둘을 가르지 않아 지금처럼 done이다.
  // 물을 수 없으면(plan이 없거나 처음 보는가를 묻다 던짐) 거르지 않는다 — done이다. 처음 보는가를 묻는 것(exposure)도 이 안에서 한다 — 밖에서
  // 던지면 판 끝 갈래가 끝 까닭과 판 닫기 없이 끊겼다(l 검수 U2 · GU2).
  function limitedNext() {
    if (more || typeof coach.plan !== 'function') return false;
    try {
      const left = pool.filter(fresh);
      if (!left.length) return false;
      // 소리를 끈 판은 듣기 문항을 내지 않으므로 겨눌 것도 듣기 문항 밖에서 묻는다 — 못 낼 듣기 문항의 단위로 limited를 done으로 바꾸지 않게(5-3 ② 둘째 검수 D1).
      const playable = audioAvailable ? pool : pool.filter(item => !listeningOf(item));
      const rows = coach.plan([
        { id: 'pool', candidates: playable },
        { id: 'fresh', candidates: left },
      ]);
      const row = id => rows.find(entry => entry.id === id);
      const aimed = row('pool');
      if (aimed && !aimed.none && !aimed.idle && aimed.tier <= 2) return false;
      return row('fresh')?.none === true && rows.capped !== true;
    } catch {
      return false;
    }
  }
  // 남은 처음 보는 문항 가운데 코치가 오늘 낼 수 있는 것 — 문항마다 후보 하나인 활동으로 plan을 한 번 묻고, 낼 것이 없다(none — 하루 새 단위
  // 한도 · 하루 복습 상한에 막힘)는 문항을 뺀다. 막힌 문항까지 세면 판 길이를 다 낸 판(done)의 「N문항 더 하기」가 센 수보다 적은 판으로
  // 끝났다(i 검수 GN253). 「새 말 더 배우기」로 연 판(more)과 그 뒤 판은 새 말 한도에 걸리지 않는데 plan은 한도가 있는 판으로 재므로 묻지
  // 않는다(limitedNext와 같다). 물을 수 없으면(plan이 없거나 던짐) 거르지 않는다 — 처음 보는 문항 전부다.
  function servableFresh() {
    // 만남 조회가 던지면(닫힌 코치 · 기록부 실패) 남은 처음 보는 문항을 확인하지 못한 것이다 — 빈 표로 두어 판 끝이 「더 하기」 없이 그려지게
    // 한다. 판 끝 갈래(limitedNext)는 같은 예외를 받아 판을 닫는데 남은 수를 셀 때만 던졌다(5-3 ② m 검수 M1 · GM2 · GV1). plan만
    // 던질 때(아래 — 거르지 않음)와 다르다.
    let left;
    try {
      left = pool.filter(fresh);
    } catch {
      return new Set();
    }
    if (more || !left.length || typeof coach.plan !== 'function') return new Set(left);
    try {
      const byId = new Map(left.map((item, i) => [`fresh.${i}`, item]));
      const rows = coach.plan([...byId].map(([id, item]) => ({ id, candidates: [item] })));
      for (const row of Array.isArray(rows) ? rows : []) if (row?.none === true) byId.delete(row.id);
      return new Set(byId.values());
    } catch {
      return new Set(left);
    }
  }
  // 판을 닫는다(판 기록은 셸이 응답과 함께 — 여기서는 닫기만).
  function closeSet() {
    try {
      coach.finishSet?.({ kind: 'short', record: false });
    } catch {
      /* 판을 닫지 못해도 답은 이미 남았다 */
    }
  }
  // 끝 까닭의 사실은 전체 풀의 답과 처음 보는 문항으로 좁힌 답을 합친다 — 이미 본 문항이 채우기(idle)로 남아 있어도 처음 보는 문항이
  // 하루 상한 · 끈질긴 보류에 걸렸으면 그 사실이 끝 까닭이고 그 문장이 끝 줄이다(11-12 화면 검수 A2 — 좁힌 답의 held · why를 버려
  // 새 문항이 남았는데 「새 문항은 여기까지」라고 하거나 끝 줄이 비었다).
  function end(picked, narrowed = null) {
    const facts = {
      ...picked.facts,
      held: picked.facts?.held ?? narrowed?.facts?.held,
      limited: picked.facts?.limited || narrowed?.facts?.limited,
    };
    const kind = endingOf({ ...picked, facts }, served).kind;
    ending = { kind, why: endingLine(kind, picked.why) ?? endingLine(kind, narrowed?.why) };
    closeSet();
    return null;
  }
  return Object.freeze({
    get total() {
      return length;
    },
    get current() {
      return view();
    },
    get ending() {
      return ending;
    },
    results: () => results.map(row => ({ ...row })),
    // 이 항목에 남은 처음 보는 문항 수 — 판 끝의 「N문항 더 하기」는 이것이 있을 때만(다음 판이 0문항으로 끝나지 않게, A1). 같은 지문
    // 세트의 문항은 한 번만 센다 — 한 문항에 답하면 세트의 다른 문항은 처음 보는 문항이 아니다(setSeen). 한 세트의 두 문항을 둘로 세면
    // 「2문항 더 하기」가 한 문항 판으로 끝났다(5-3 ② 일곱째 검수 GG2). 같은 계열(familyKey — 없으면 문항 열쇠)도 한 번만 센다 — 측정 만남은
    // 계열로 적혀 한 답이 그 계열의 다른 문항도 처음 보는 문항에서 뺀다(코치 exposure의 met). 세트가 달라도 계열이 같은 두 문항을 둘로 세면
    // 같은 끝이었다(5-3 ② 여덟째 검수 GH2). 이 수는 어림이다 — 한 문항에 답하면 같은 지문 · 같은 계열 · 그 계열이 든 다른 지문의 문항이 함께
    // 닫혀 남는 수가 하나 많거나 적을 수 있다(한계 잣대 21 — 5-3 ② l 검수 U1 · GL1 · GU1). 그래서 판 끝은 이 수로 단추를 둘지만 가르고
    // 단추 글에는 수를 적지 않는다(설계 주인 12-02 06시 20분).
    freshLeft: () => {
      const sets = new Set();
      const families = new Set();
      // 이 셈의 「처음 보는 문항」은 코치가 오늘 낼 수 있는 것만이다(servableFresh — i 검수 GN253). 막힌 문항은 세트 · 계열 자리도 차지하지
      // 않아 같은 세트 · 계열의 낼 수 있는 문항이 대신 선다. 처음 보는 문항 판정은 문항마다 한 번이다(만남 읽기는 보기를 짓는다).
      const servable = servableFresh();
      const fresh = item => servable.has(item);
      let left = 0;
      for (const item of pool) {
        const family = item.familyKey || item.itemKey;
        if (!fresh(item) || sets.has(item.setId) || families.has(family)) continue;
        if (item.setId) sets.add(item.setId);
        families.add(family);
        left += 1;
      }
      return left;
    },
    // 판의 답이 모두 저장된 뒤 풀린다 — 혼자 맞힘은 그때의 값이다. 부를 때까지 낸 답만 싣는다. 부른 뒤 낸 답까지 실으면 그 저장은 기다리지
    // 않아 저장 전 값(stored null)으로 돌아왔다(k 검수 Q284).
    settled: () => {
      const count = results.length;
      return Promise.all(pending.slice(0, count)).then(() => results.slice(0, count).map(row => ({ ...row })));
    },
    next() {
      if (stopped || ending) return null;
      if (current && !current.answered)
        throw Error('WORLD practice: answer or skip the current item first');
      const was = current;
      index += 1;
      current = null;
      // 코치가 던지면(recommend · present) 자리와 지금 문항을 되돌리고 그 예외를 그대로 낸다. 자리를 올린 채 두면 다시 부를 때 다음 자리부터
      // 물어 판을 여는 첫 물음(set)이 빠졌다(k 검수 Q289). 판 끝 갈래도 이 안이다(l 검수 U2 · GU2).
      try {
        if (index >= length) {
          ending = { kind: limitedNext() ? 'limited' : 'done' };
          closeSet();
          return null;
        }
        // idle이면 늘 처음 보는 문항으로 좁혀 다시 묻는다 — 맨 앞 채우기가 우연히 처음 보는 문항이어도 같은 길로(그 제시의 근거 칸에
        // pool: 'unseen'이 늘 붙게 — 다시 확인 N5).
        let picked = pick();
        let freshFill = false;
        if (picked.status === 'idle') {
          const narrowed = pickFresh();
          if (!narrowed || narrowed.fresh === false) return end(picked, narrowed);
          picked = narrowed;
          freshFill = picked.status === 'idle';
        }
        if (picked.status !== 'ready' && !freshFill) return end(picked);
        const item = picked.selected;
        // 재생 셈은 제시 앞에 한다 — 제시 뒤에 던지면 자리만 되돌아가 다시 부를 때 같은 자리를 두 번 냈다(l 검수 GL3). 듣기 판정과 첫 화면의
        // 다음 재생 값(nextPlay)도 제시 앞에 센다 — 제시 뒤에 그 셈이 던지면 같은 문항의 제시를 코치에 두 번 물었다(5-3 ② m 검수 V1 · GV2).
        const plays = { allowed: allowedPlays(item), completed: 0, extra: 0 };
        const listening = listeningOf(item);
        const firstNext = nextPlay(plays, { heard: !listening });
        const pid = coach.present(item, setSeen(setPool, item, met) ? { firstExposure: false } : {});
        // 낸 뒤에만 센다 — 내다 던진 문항은 낸 것이 아니다.
        if (picked.tier === 1) served.due = true;
        current = {
          item,
          pid,
          answered: false,
          feedback: null,
          heard: !listening,
          audio: listening ? 'pending' : 'none',
          plays,
          // 처음 보는 채우기 문항에는 엔진의 「다 만났어요」를 쓰지 않는다 — 돌아온 것을 만나지 않은 판일 수 있다(검수 A1).
          // 놓친 단위의 「다시」가 차례를 기다리는 사이의 채우기(status ready · 이유 idle)에도 달지 않는다(최종 F3).
          why: freshFill || picked.why?.code === IDLE ? null : (picked.why?.line ?? null),
          fresh: freshFill,
          stubborn: picked.stubborn === true,
          targetLabel: picked.targetLabel ?? null,
          preHelped: false,
          // 「모르겠어요」는 지도 문항에 그 표지가 있을 때만(코치가 실어 준다 — 제품 문항 객체의 칸이 아니다).
          unknown: picked.unknownOption === true,
        };
        return view(firstNext);
      } catch (error) {
        index -= 1;
        current = was;
        throw error;
      }
    },
    // 끈질긴 단위 문항의 힌트 먼저(설계 §3-5) — 「자꾸 놓치는 말 「…」 — 문제 속에서 먼저 찾아보세요」를 보인 것은 도움(hint)으로 남아
    // 그 답은 도움받은 답이다(근거를 부풀리지 않는다). 문항의 해설은 정답을 말하므로 답 뒤에만 보인다.
    preHelp() {
      if (!current || current.answered || current.preHelped) return false;
      coach.help(current.pid, 'hint');
      current.preHelped = true;
      return true;
    },
    replay() {
      if (!current || current.answered || !listeningOf(current.item)) return false;
      const kind = nextPlay(current.plays, { heard: current.heard });
      if (kind === 'first') {
        current.audio = 'pending';
        coach.delivery(current.pid, { audio: 'pending' });
      } else if (kind === 'extra') {
        coach.help(current.pid, 'replay');
        current.plays.extra += 1;
      }
      return kind;
    },
    delivery(status) {
      if (!current || current.answered || !listeningOf(current.item)) return false;
      if (!['pending', 'completed', 'failed'].includes(status))
        throw TypeError('WORLD practice: invalid audio state');
      if (current.heard) {
        if (status === 'completed') {
          current.plays.completed += 1;
          coach.delivery(current.pid, { audio: 'completed' });
        }
        return true;
      }
      current.audio = status;
      if (status === 'completed') {
        current.heard = true;
        current.plays.completed += 1;
      }
      coach.delivery(current.pid, { audio: status });
      return true;
    },
    answer(choiceId) {
      if (!current || current.answered || !current.heard) return null;
      if (!current.item.choices.some(choice => choice.id === choiceId))
        throw TypeError('WORLD practice: unknown choice');
      const out = coach.answer(current.pid, {
        correct: choiceId === current.item.correctId,
        assessable: true,
        choice: { selectedId: choiceId, correctId: current.item.correctId },
      });
      const row = close(out, choiceId, false);
      try {
        coach.help(current.pid, 'answer');
      } catch {
        /* The answer itself is already recorded. */
      }
      current.feedback = {
        verdict: row.verdict,
        choiceId,
        correctId: current.item.correctId,
      };
      return { ...row, correctId: current.item.correctId };
    },
    // 「모르겠어요」 — 그 선택지를 둔 문항(지도의 unknownOption)에서만. 놓침으로 적힌다.
    unknown() {
      if (!current || current.answered || !current.heard || !current.unknown) return null;
      const out = coach.answer(current.pid, {
        correct: null,
        unknown: true,
        assessable: true,
      });
      const row = close(out, null, false);
      try {
        coach.help(current.pid, 'answer');
      } catch {
        /* The answer itself is already recorded. */
      }
      current.feedback = {
        verdict: row.verdict,
        choiceId: null,
        correctId: current.item.correctId,
      };
      return { ...row, correctId: current.item.correctId };
    },
    skip,
    stop() {
      if (stopped) return;
      skip();
      stopped = true;
      current = null;
      if (!ending) closeSet();
    },
  });
}
