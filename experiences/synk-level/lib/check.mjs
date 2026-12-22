// 10분 확인의 오르내림(순수 셈). 급마다 네 문항(듣기 둘, 읽기 둘)이고 셋 이상 맞히면 통과다.
// 2급에서 시작해 통과하면 3급, 4급으로 올라가고 막히면 거기서 끝난다. 2급에서 막히면 1급만 더 본다. 그래서 여덟이나 열두 문항에서 반드시 끝난다.
// 소리가 안 나면 듣기 문항을 같은 급의 예비 읽기 문항으로 바꾼다. 급마다 예비가 둘이라 소리가 없어도 네 문항이 찬다.
// 지금 어디인지는 적어 둔 답에서 늘 되짚는다. 그래서 닫았다 열어도 그 문항부터 잇는다.
export const EACH = 4, NEED = 3, FIRST = 2, TOP = 4;

/** 문항표(content/check.json)의 꼴을 본다. 급마다 네 문항과 예비 읽기 둘이 있어야 한다 */
export function readSet(raw) {
  try {
    const items = new Map(raw.items.map((x) => [x.id, x]));
    for (const level of [1, 2, 3, 4]) {
      const { main, spare } = raw.levels[level];
      if (main.length !== EACH || spare.length !== 2 || new Set([...main, ...spare]).size !== EACH + 2) return null;
      if (![...main, ...spare].every((id) => items.has(id) && items.get(id).choices.length === 4 && Number.isInteger(items.get(id).answer))) return null;
      if (main.filter((id) => items.get(id).audio).length !== 2 || spare.some((id) => items.get(id).audio)) return null;
    }
    return Object.freeze({ rev: String(raw.rev), levels: raw.levels, items });
  } catch { return null; }
}

/** 새로 시작한 확인. sound: 시작 전에 소리가 들린다고 했는지 */
export const begin = (set, sound) => ({ rev: set.rev, sound: sound !== false, lost: [], answers: [] });
/** 이어서 할 수 있는 기록인지: 같은 문항표로 하던 것이고 아직 끝나지 않았는지 */
export const canResume = (set, run) => Boolean(run && run.rev === set.rev && Array.isArray(run.answers) && run.answers.length && !where(set, run).over);

/** 그 급의 네 문항. 못 듣는 듣기 문항은 예비 읽기 문항으로 바뀐다 */
export function lineup(set, run, level) {
  const { main, spare } = set.levels[level];
  let k = 0;
  return main.map((id) => {
    if (!set.items.get(id).audio) return { id, swapped: false };
    const other = spare[k]; k += 1;
    return run.sound && !run.lost.includes(id) ? { id, swapped: false } : { id: other, swapped: true };
  });
}

/** 지금 볼 문항이나 끝난 결과. step은 몇 번째 문항인지, of는 지금까지로 보아 모두 몇 문항인지 */
export function where(set, run) {
  let level = FIRST, step = 0;
  for (;;) {
    const got = run.answers.filter((a) => a.level === level);
    if (got.length < EACH) {
      const slot = lineup(set, run, level)[got.length];
      return { over: false, level, index: got.length, ...slot, step: step + got.length + 1, of: step >= EACH * 2 ? EACH * 3 : EACH * 2 };
    }
    step += EACH;
    const pass = got.filter((a) => a.ok).length >= NEED;
    if (level === 1) return over(run, pass ? 2 : 1);
    if (!pass && level === FIRST) { level = 1; continue; }
    if (!pass) return over(run, level);
    if (level === TOP) return over(run, TOP + 1);
    level += 1;
  }
}
// seat: 1 첫 말, 2 2급, 3 3급, 4 4급, 5 4급 문항까지 통과
const over = (run, seat) => ({ over: true, seat, unheard: run.answers.filter((a) => a.swapped).length });

/** 답 하나를 적는다. choice가 null이면 모르겠다고 한 것이고 틀린 것으로 센다 */
export function answer(set, run, choice) {
  const at = where(set, run);
  if (at.over) return run;
  const ok = choice === set.items.get(at.id).answer;
  return { ...run, answers: [...run.answers, { id: at.id, level: at.level, ok, ...(at.swapped ? { swapped: true } : {}) }] };
}

/** 지금 듣기 문항의 소리를 못 받았다. 그 문항만 예비 읽기로 바뀐다 */
export function loseSound(set, run) {
  const at = where(set, run);
  if (at.over || at.swapped || !set.items.get(at.id).audio) return run;
  return { ...run, lost: [...run.lost, at.id] };
}
