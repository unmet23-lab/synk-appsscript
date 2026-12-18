// 저장 포트(설계 §5-4 「저장 포트」) — 기기의 기록부가 쓰는 작은 그릇. 브라우저는 IndexedDB(idb.mjs), 시험은 메모리,
// PC 앱 · Talk 앱은 호스트가 준 저장소를 같은 꼴로 꽂는다.
//   read()               [{ key, value }] — 열쇠 순(덧붙인 차례)
//   append(values, { expect, apps }?)
//                        [key…] — 여러 기록을 한 번에(원자적으로: 전부 쓰이거나 하나도 안 쓰인다). 열쇠는 늘 커진다. expect(지우기 세대)를
//                        주면 막이 트랜잭션이다 — 저장소의 세대가 expect가 아니면 아무것도 쓰지 않고 CLEARED(그때의 세대 gen을 싣는다)로
//                        거절한다(단계 4 계획 §22-4 「늦게 쓰는 탭의 막이」 — 다른 탭이 비운 뒤 앞 세대를 읽은 탭이 지워진 제시에 답을 이어
//                        쓰지 않게). 기록부의 덧붙이기는 모두 expect를 준다. 막이를 모르는 포트는 둘째 인자를 버리고 막이 없이 쓴다.
//                        apps({ 앱: 차례 })를 주면 같은 트랜잭션에서 앱마다 비운 차례도 대조한다 — 하나라도 다르면 아무것도 쓰지 않고
//                        APP_CLEARED(그때의 차례 표 turns를 싣는다)로 거절한다(미리 서울 기록 약속 개정안 5-2 — 이 앱만 비운 뒤 그 앱의 늦은 쓰기).
//                        세대가 다르면 CLEARED가 먼저다.
//                        after · plan을 주면(꼬리 계획 — 이 문을 아는 포트는 tailPlan: true로 알린다) 막이를 지난 같은 트랜잭션에서 after
//                        뒤의 기록(머리 기록은 빼고)을 읽어 plan(rows)에 넘기고, values 대신 plan이 돌려준 값들을 덧붙인다(null이나 빈 배열이면
//                        아무것도 쓰지 않는다 — []). plan은 동기 함수다 — 읽기와 쓰기 사이에 다른 탭의 쓰기가 끼지 못한다(미리 서울 기록 약속
//                        개정안 5-1 「한 판에 결정 하나, 한 결정에 마침 하나」 — 기록부 settleSet).
//   range(afterKey)      afterKey보다 뒤의 기록(다른 탭이 덧붙인 꼬리만 읽기)
//   remove(keys)         치우기(오래되고 서버가 접은 기록, 지난 요약)
//   swap({ expect, gen, app, removeAll, remove, append, plan })
//                        [key…] — 막이 트랜잭션 하나로 지우고(removeAll — 머리 기록 말고 전부 · remove — 그 열쇠들), 세대를 gen으로 바꾸고
//                        (null이면 그대로), append를 덧붙인다(비우기 — 단계 4 계획 §22-4). 이 문이 없는 포트는 안에서 비우지 못한다.
//                        app을 주면 그 앱의 비운 차례를 to로(없으면 하나 올려) 바꾼다(이 앱만 비우기 — 세대는 그대로). plan에는 둘째 인자로
//                        그 새 차례를, 셋째로 트랜잭션 안에서 읽은 지금 차례를 넘긴다. 새 차례가 지금 차례보다 크지 않으면(to가 이미 지난
//                        차례 — 제품이 끊긴 비우기를 마저 할 때, 개정안 5-6) plan이 무엇을 돌려주든 아무것도 쓰지 않는다([]).
//                        removeAll은 앱 차례의 머리 기록을 지킨다(같은 트랜잭션에서 그대로 다시 쓴다 — 제품이 진도 칸을 이 차례에 묶는다,
//                        개정안 5-2 · 5-6). 옛 엔진의 removeAll은 그것까지 지워 차례가 0이 된다.
//                        plan(rows)을 주면 막이를 지난 같은 트랜잭션에서 머리 기록 말고 지금 든 기록을 모두 읽어 넘기고, plan이 돌려준
//                        { remove, append }로 지우고 덧붙인다(remove · append 인자 대신). plan이 null을 돌려주면 아무것도 쓰지 않고 세대도 그대로
//                        둔다([]). plan은 동기 함수다 — 고른 뒤 다른 탭이 덧붙인 기록이 고르기에서 빠지지 않게 읽기와 쓰기 사이를 비우지 않는다
//                        (계정 비우기의 넷째 걸음 — 4-5 코드 검수 GPT GB1). plan은 put([{ key, value }])도 돌려줄 수 있다 — 읽은 기록의 값을 그 열쇠
//                        그대로 바꾼다(열쇠 차례가 그대로라 자식의 차례도 그대로다, 계정 잇기 설계 D5 옮김 표지 · 옮긴 책 넣기). 열쇠는 plan이 받은
//                        기록의 것만 준다. 지우는 열쇠와 머리 기록의 열쇠는 바꾸지 않고, removeAll과 함께면 버린다.
//   close()
// 지우기 세대는 열쇠 0(GEN_KEY)의 머리 기록 { kind: 'gen', gen }에 둔다 — read()는 그것을 맨 앞에 내고, range()는 내지 않는다(다른 탭은 비울 때
// 함께 덧붙이는 비움 표지로 안다). 머리 기록이 없으면 세대는 0이다. 비워도 열쇠 번호는 이어진다(IndexedDB의 열쇠 생성기처럼).
// 앱마다 비운 차례는 열쇠 -1(APPS_KEY)의 앱 머리 기록 { kind: 'apps', turns: { 앱: 차례 } }에 둔다(개정안 5-2) — read()는 세대 기록보다도 앞에
// 내고 range()는 내지 않는다(다른 탭은 비울 때 함께 덧붙이는 비운 줄로 안다). 없으면 모두 0이다. 세대 기록과 따로 두는 까닭: 옛 엔진 탭은 세대를
// 올릴 때 열쇠 0을 { kind: 'gen', gen }으로 통째로 다시 써 거기 둔 칸이 사라진다. 이 기록을 아는 포트는 appTurns: true로 알린다.
// 기록 하나는 구조 복제가 되는 값이다. 포트는 머리 기록 말고는 값을 해석하지 않는다.

export const GEN_KEY = 0;
export const APPS_KEY = -1;
export const genOf = value => (Number.isSafeInteger(value?.gen) && value.gen > 0 ? value.gen : 0);
// 앱 머리 기록의 차례 표 — 꼴이 틀린 칸은 0으로 본다(버린다). 칸은 제 칸으로만 든다(__proto__라는 이름도 — 카본 B1).
export function turnsOf(value) {
  const table = value?.turns;
  if (!table || typeof table !== 'object') return {};
  return Object.fromEntries(
    Object.entries(table).filter(([, turn]) => Number.isSafeInteger(turn) && turn > 0),
  );
}
// 그 앱의 차례 — 표에 제 칸이 없으면 0이다(Object.prototype의 이름 constructor 따위를 차례로 읽지 않는다 — 카본 B1).
export const turnOf = (turns, app) => (Object.hasOwn(turns, app) ? turns[app] : 0);
export const clearedError = gen =>
  Object.assign(new Error('Atlas record: 다른 탭이 저장소를 비웠다'), { code: 'CLEARED', gen });
export const appClearedError = turns =>
  Object.assign(new Error('Atlas record: 다른 탭이 이 앱의 기록을 비웠다'), {
    code: 'APP_CLEARED',
    turns,
  });
// 이 앱만 비우기의 새 차례(개정안 5-2) — 그 앱의 지금 차례(current)와 새 차례(turn — to, 없으면 지금 + 1). 새 차례가 지금보다 크지 않으면
// late(to가 이미 지난 차례 — 아무것도 쓰지 않는다). app이 없으면 셋 다 비운다. 새 차례가 안전한 정수가 아니면(넘친 2^53 · 소수) 던진다 —
// 다시 읽을 때 turnsOf가 버려 0이 되면 비우기 전 자리가 다시 맞았다(엔진 검수 GPT GB1). 부르는 쪽은 아무것도 쓰기 전에 부른다.
export function nextTurn(turns, app, to = null) {
  if (app == null) return { current: null, turn: null, late: false };
  const current = turnOf(turns, app);
  const turn = to ?? current + 1;
  if (!Number.isSafeInteger(turn))
    throw new RangeError('Atlas record: 앱 차례가 안전한 정수가 아니다');
  return { current, turn, late: turn <= current };
}

// 넘겨받은 차례(apps) 가운데 저장소의 차례(turns)와 다른 것이 있나.
export const appsMoved = (apps, turns) =>
  apps != null && Object.entries(apps).some(([app, turn]) => turnOf(turns, app) !== turn);

export function memoryPort({ failWith = null } = {}) {
  const rows = [];
  let next = 1;
  let generation = 0;
  let turns = {};
  let failure = failWith;
  const copy = value => structuredClone(value);
  const head = () => [
    ...(Object.keys(turns).length
      ? [{ key: APPS_KEY, value: { kind: 'apps', turns: { ...turns } } }]
      : []),
    ...(generation > 0 ? [{ key: GEN_KEY, value: { kind: 'gen', gen: generation } }] : []),
  ];
  // 쓰기 앞의 확인 — 실패하는 그릇(시험)과 막이(세대가 다르면 CLEARED, 앱 차례가 다르면 APP_CLEARED).
  const check = (expect, apps = null) => {
    if (failure) throw failure;
    if (expect !== null && expect !== generation) throw clearedError(generation);
    if (appsMoved(apps, turns)) throw appClearedError({ ...turns });
  };
  const drop = keys => {
    const gone = new Set(keys);
    for (let i = rows.length - 1; i >= 0; i -= 1) if (gone.has(rows[i].key)) rows.splice(i, 1);
  };
  // after 뒤의 기록(꼬리 계획이 읽는 꼬리 — 머리 기록은 rows에 없다).
  const tailOf = after =>
    rows.filter(row => row.key > after).map(row => ({ key: row.key, value: copy(row.value) }));
  // 읽기와 쓰기는 부른 차례대로 돈다(IndexedDB가 트랜잭션을 만든 차례로 돌리는 것과 같다). 꼬리 계획(plan)을 부르는 동안 그 안에서 부른 것과,
  // 그렇게 기다리는 것이 있는 동안 뒤에 부른 것은 줄을 서서 앞의 것이 끝난 뒤에 돈다 — 계획 안의 비우기가 막이 확인과 쓰기 사이에 끼면 비운
  // 세대에 비우기 전 쓰기가 남았고(엔진 검수 GPT GB2), 기다리는 쓰기를 뒤에 부른 비우기가 앞지르면 비운 뒤에 비우기 전 쓰기가 남았다(다시 검수
  // GPT GA1). 기다리는 것이 없으면 부른 그 자리에서 돈다.
  let planning = null;
  let last = null; // 줄의 끝 — 기다리는 것이 없으면 null
  const planned = run => {
    let release;
    planning = new Promise(resolve => {
      release = resolve;
    });
    try {
      return run();
    } finally {
      planning = null;
      release();
    }
  };
  const inLine = async run => {
    const ahead = last ?? planning;
    if (!ahead) return run();
    let leave;
    const mine = new Promise(resolve => {
      leave = resolve;
    });
    last = mine;
    await ahead;
    try {
      return run();
    } finally {
      if (last === mine) last = null;
      leave();
    }
  };
  // 복제해 둔 값들을 덧붙인다(복제는 바꾸기 전에 한다 — 복제가 던지면 아무것도 바꾸지 않는다).
  const push = values => {
    const keys = values.map(() => next++);
    values.forEach((value, i) => rows.push({ key: keys[i], value }));
    return keys;
  };
  // 비우기의 계획 — plan이 있으면 든 기록의 사본으로 고르게 하고, 없으면 준 remove · append 그대로다.
  const decideSwap = (plan, turn, current, given) =>
    plan
      ? planned(() =>
          plan(
            rows.map(row => ({ key: row.key, value: copy(row.value) })),
            turn,
            current,
          ),
        )
      : given;
  // 제자리 바꾸기(put) — 지우는 열쇠와 머리 기록은 빼고 읽은 기록의 열쇠 그대로 값을 바꾼다. 복제는 바꾸기 전에 해 둔다(putsOf).
  const putsOf = (decided, gone) =>
    (decided.put ?? [])
      .filter(({ key }) => key > GEN_KEY && !gone.has(key))
      .map(({ key, value }) => ({ key, value: copy(value) }));
  const replace = puts => {
    for (const { key, value } of puts) {
      const row = rows.find(each => each.key === key);
      if (row) row.value = value;
    }
  };
  // 비우기의 몸통 — 줄을 선 뒤에 부른다(swap).
  const swapNow = ({
    expect = null,
    gen = null,
    app = null,
    to = null,
    removeAll = false,
    remove = [],
    append = [],
    plan = null,
  }) => {
    check(expect);
    const { current, turn, late } = nextTurn(turns, app, to);
    const decided = decideSwap(plan, turn, current, { remove, append });
    if (!decided || late) return [];
    const values = (decided.append ?? []).map(copy);
    const gone = new Set(decided.remove ?? []);
    const puts = removeAll ? [] : putsOf(decided, gone);
    if (removeAll) rows.length = 0;
    else drop(gone);
    replace(puts);
    if (gen !== null) generation = gen;
    if (turn !== null) turns = { ...turns, [app]: turn };
    return push(values);
  };
  return {
    appTurns: true,
    tailPlan: true,
    read() {
      return inLine(() => [
        ...head(),
        ...rows.map(row => ({ key: row.key, value: copy(row.value) })),
      ]);
    },
    // 꼬리 계획(plan)은 막이 확인 · 꼬리 읽기 · 덧붙이기를 한 번의 동기 호출 안에서 한다 — 그 사이에 다른 쓰기가 끼지 못한다.
    append(values, { expect = null, apps = null, after = null, plan = null } = {}) {
      return inLine(() => {
        check(expect, apps);
        const chosen = plan ? (planned(() => plan(tailOf(after ?? 0))) ?? []) : values;
        return push(chosen.map(copy));
      });
    },
    swap(options = {}) {
      return inLine(() => swapNow(options));
    },
    range(afterKey) {
      return inLine(() =>
        rows
          .filter(row => row.key > afterKey)
          .map(row => ({ key: row.key, value: copy(row.value) })),
      );
    },
    remove(keys) {
      return inLine(() => {
        drop(keys);
      });
    },
    async close() {},
    // 시험용 — 저장이 실패하는 그릇(쓰기 실패를 흉내 낸다).
    failNext(error) {
      failure = error;
    },
    heal() {
      failure = null;
    },
    size: () => rows.length,
  };
}

// 저장 이름 — 계정과 동의 판마다 따로(지금 규칙 그대로). 손님은 계정 대신 guest.
// local: 동의 꺼짐 · 쓰기 문 닫힘(learningSync 거짓) 계정의 기기 길 — 기기가 원천이고 올리지 않는다(단계 4 계획 §18-5-5 E1). 이름을
// 제품이 글자로 짓지 않는다(다음 제품이 다르게 지으면 저장소가 갈린다).
export function storeName({ account = null, revision = null, local = false }) {
  if (account == null) return 'synk-atlas:guest';
  if (!Number.isSafeInteger(revision) || revision < 1)
    throw new TypeError('Atlas record: 계정 저장에는 동의 판 번호가 있어야 한다');
  return local ? `synk-atlas:local:${account}:${revision}` : `synk-atlas:${account}:${revision}`;
}
