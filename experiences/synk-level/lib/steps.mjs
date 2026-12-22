// 15분 공부 하나를 화면 하나씩의 차례로 편다(순수 셈). 그리는 일은 study.mjs가 한다.
//   ask    물음 하나. count가 거짓이면 맞고 틀림을 세지 않는다. text는 함께 볼 글, sound는 함께 들을 소리
//   scene  장면 듣고 읽기        card  문형이나 낱말 하나       read  글 읽기
//   hear   소리 두 번 듣기       echo  한 줄 듣고 따라 말하기    talk  묻는 말에 답하기
//   brief  무엇을 쓸지 보고 생각하기    write 쓰기    fix 모범 답과 견주어 고치기
import { placeOf, recallOf } from './unit.mjs';

/** 배우는 차례: 문형이 먼저, 낱말은 적힌 차례 */
export const learnedOn = (unit, day) => [...unit.items.filter((x) => x.day === day && x.kind === 'form'), ...unit.items.filter((x) => x.day === day && x.kind !== 'form')];
const bank = (item) => ({ kind: 'ask', bank: true, q: item });

/** units는 과정의 첫 단원부터 이 단원까지. ids는 하던 되살리기의 물음 차례(이어 할 때 물음이 바뀌지 않게 기록에 남긴 것) */
export function stepsOf(units, id, { ids = null, missed = [] } = {}) {
  const { unit, day, part } = placeOf(id), u = units.find((x) => x.unit === unit), d = u.days[day - 1];
  if (part === 'recall') {
    const all = new Map(units.flatMap((x) => [...x.recall, ...(x.fill ?? [])]).map((q) => [q.id, q]));
    const kept = ids?.map((x) => all.get(x)).filter(Boolean);
    return (kept?.length ? kept : recallOf(units, id, missed)).map((q) => ({ kind: 'ask', recall: true, q }));
  }
  if (part === 'learn') {
    if (d.listen) return d.listen.map(bank);
    return [...(d.scenes ?? []).map((scene) => ({ kind: 'scene', scene })), ...learnedOn(u, day).map((item) => ({ kind: 'card', item })), ...d.drill.map((q) => ({ kind: 'ask', q }))];
  }
  if (part === 'take') {
    if (d.read) return d.read.map(bank);
    const take = d.take;
    if (take.kind === 'read') return [{ kind: 'read', text: take }, ...take.questions.map((q) => ({ kind: 'ask', q, text: take }))];
    return [{ kind: 'hear', take }, ...take.questions.map((q) => ({ kind: 'ask', q, sound: take })), ...take.echo.map((n) => ({ kind: 'echo', take, line: n }))];
  }
  const task = d.make;
  if (task.kind === 'speak') return task.turns.map((turn, n) => ({ kind: 'talk', task, turn, n }));
  return [{ kind: 'brief', task }, { kind: 'write', task }, { kind: 'fix', task }];
}

/** 틀린 물음이 다음 되살리기에서 다시 나오게 기록할 물음의 id. 연습에서 틀리면 그 항목의 같은 꼴 되살리기 물음을 적는다 */
export function missOf(units, step) {
  if (step.recall) return step.q.id;
  if (!step.q?.item) return null;
  const unit = units.find((u) => step.q.id.startsWith(`${u.unit}-`)), same = unit?.recall.filter((q) => q.item === step.q.item) ?? [];
  return (same.find((q) => q.kind === step.q.kind) ?? same.at(-1))?.id ?? null;
}

/** 틀리면 더하고, 되살리기에서 맞히면 지운다. 답은 새 missed */
export function mark(missed, id, ok, recall) {
  if (!id) return missed;
  const unit = id.slice(0, 3), had = missed[unit] ?? [], rest = had.filter((x) => x !== id);
  if (ok && !recall) return missed; // 연습에서 맞혔다고 되살리기에서 틀린 것이 지워지지는 않는다
  return { ...missed, [unit]: ok ? rest : [...rest, id] };
}
