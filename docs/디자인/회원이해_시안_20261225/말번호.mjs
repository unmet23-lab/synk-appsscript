// 새 게임이 받는 말 묶음(experiences/synk-games/decks)의 말에 공통 번호를 붙인다: node 말번호.mjs
// 번호의 원본은 packages/atlas/map(낱말 w, 문형 G와 S, 낱자)과 strata/topik-ii.units.json(3, 4급 낱말)이다.
// 묶음의 자기 번호(u13.w01)는 그대로 두고, 앱끼리 주고받을 때만 이 번호(ko.word.w0355)를 쓴다. 맞춘 표는 앱들이 함께 읽는 experiences/play-common/word-ids.json에 적는다.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../../../', import.meta.url), json = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const words = json('packages/atlas/map/words.json').units, units = json('packages/atlas/map/units.json').units, level = json('strata/topik-ii.units.json').units;
const add = (map, k, v) => map.set(k, [...(map.get(k) ?? []), v]);

const byWord = new Map(), byForm = new Map(), byLetter = new Map(), high = new Map();
for (const [id, label] of words) add(byWord, label, `ko.word.${id}`);
for (const [id, kind, label] of units) if (kind === 'hangul') byLetter.set(label, id);
for (const u of level) { for (const g of u.grammar) byForm.set(g.form, `ko.grammar.${g.id}`); for (const w of u.words) high.set(w.word, `ko2.word.${w.level}.${w.no}`); }

// 같은 글자에 뜻이 여럿인 말(차, 배, 눈)은 사람이 뜻을 보고 고른다. 짐작해서 붙이지 않는다
export function numberOf({ kind, ko }) {
  if (kind === 'letter') return { thing: byLetter.get(ko) };
  if (kind === 'form') return { thing: byForm.get(ko) };
  if (kind !== 'word') return {};
  const hit = byWord.get(ko) ?? [];
  if (hit.length > 1) return { pick: hit };
  return { thing: hit[0] ?? high.get(ko) };
}

export function number(decks) {
  const map = {}, ask = {}, none = {}, count = {};
  for (const deck of decks) {
    const n = (count[deck.id] = { word: [0, 0], form: [0, 0], letter: [0, 0] });
    for (const it of deck.items) {
      if (!n[it.kind]) continue; // 문장은 그 안의 말과 문형으로 센다
      const { thing, pick } = numberOf(it);
      n[it.kind][1] += 1;
      if (thing) { map[it.id] = thing; n[it.kind][0] += 1; } else if (pick) ask[it.id] = { ko: it.ko, pick }; else (none[deck.id] ??= []).push(it.ko);
    }
  }
  // 낱말 번호는 두 벌이다. 2,007개 지도(w)에 있으면 그 번호가 본이고 등급별 번호(ko2)는 별명이다
  const alias = Object.fromEntries([...high].filter(([ko]) => byWord.get(ko)?.length === 1).map(([ko, id]) => [id, byWord.get(ko)[0]]));
  return { map, ask, none, alias, count };
}

if (process.argv[1]?.endsWith('말번호.mjs')) {
  const dir = new URL('experiences/synk-games/decks/', root);
  const out = number(readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))));
  writeFileSync(new URL('experiences/play-common/word-ids.json', root), `${JSON.stringify(out, null, 1)}\n`);
  for (const [id, c] of Object.entries(out.count)) console.log(id, Object.entries(c).filter(([, [, all]]) => all).map(([k, [ok, all]]) => `${{ word: '낱말', form: '문형', letter: '낱자' }[k]} ${ok}/${all}`).join(', '), '번호 없음', (out.none[id] ?? []).length);
  console.log('뜻을 골라야 하는 말', Object.values(out.ask).map((x) => x.ko).join(' '), '| 별명', Object.keys(out.alias).length);
}
