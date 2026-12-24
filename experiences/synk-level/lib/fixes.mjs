// 선생님이 돌려준 고침을 학생이 쓴 문장 위에 올린다(순수 셈).
import { cut } from './text.mjs';
import { sentencesOf } from './write.mjs';

const plain = (text) => String(text ?? '').normalize('NFC').trim();
/**
 * texts: 보낸 글. fixes: [{ at, from, to, rule_id }]이고 at은 글에서는 몇째 문장, 빈칸 과제(gap)에서는 몇째 칸인지다.
 * 답: 문장 차례대로 [{ at, old, now, rules }]. old와 now는 [토막, 고친 곳인지]의 배열이고 now는 고친 문장이다.
 * 그 자리에 그 말이 없거나 두 번 나오면 엉뚱한 데를 고치지 않는다. 문장에 올리지 않고 그 말만 따로 세우며 그때 at은 null이다. now가 비면 빼라는 뜻이다
 */
export function fixedIn(texts, fixes, gap = false) {
  const lines = gap ? texts.map(plain) : sentencesOf(texts[0]), rows = new Map(), loose = [];
  for (const { at, from: said, to, rule_id: rule } of fixes) {
    const from = said.normalize('NFC'), line = lines[at - 1] ?? '', start = line.indexOf(from), end = start + from.length, row = rows.get(at) ?? { at, line, spots: [], rules: [] };
    if (start < 0 || start !== line.lastIndexOf(from) || row.spots.some((x) => start < x.end && x.start < end)) { loose.push({ at: null, old: [[from, false]], now: to ? [[to, true]] : [], rules: rule ? [rule] : [] }); continue; }
    row.spots.push({ start, end, to });
    if (rule && !row.rules.includes(rule)) row.rules.push(rule);
    rows.set(at, row);
  }
  const placed = [...rows.values()].sort((a, b) => a.at - b.at).map(({ at, line, spots, rules }) => {
    spots.sort((a, b) => a.start - b.start);
    const old = cut(line, spots.map((x) => [x.start, x.end])), turned = spots.map((x) => x.to);
    return { at, old, now: old.map(([part, on]) => [on ? turned.shift() : part, on]).filter(([part]) => part), rules };
  });
  return [...placed, ...loose];
}
/** 기계가 못 찾았지만 선생님이 들어 있다고 본 말. 보낸 글 그대로면 있는 것으로 보고(true), 그 뒤에 고쳤으면 모르는 것(null)이다. found는 기계의 답, ids는 그 차례의 번호 */
export const withCovers = (found, ids, covers, same) => found.map((ok, i) => (ok || !covers.some((c) => c.ok && c.id === ids[i]) ? ok : same ? true : null));
