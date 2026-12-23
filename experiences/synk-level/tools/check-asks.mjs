// AI 선생님이 고를 물음(content/teacher/asks.json)을 기계로 본다: node experiences/synk-level/tools/check-asks.mjs
// 길이와 부호, 보통말과 쉬운 말의 짝, 배운 말이 물음에 새는지, 모범 답에 그 말이 있는지, 장면마다 쓸 물음이 남는지. 뜻이 바른지는 사람과 다른 검수가 본다
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url))), read = (p) => JSON.parse(fs.readFileSync(path.join(HERE, 'content', p), 'utf8'));
const MARKS = /[·—–!~…"'“”‘’]/, NEGATIVE = /(없|않|아니)\S*\?$|(^|\s)(안|못) \S+\?$/, LEANS = /^(그럼|그때|그만큼|그 일|그건|그리고|그래서|그런데)|그렇게 (팔|만들|해)/;
/** 문형이 모범 답에 쓰였는지. 낱말은 어간으로 본다 */
const FORMS = {
  u13: { g01: /고자/, g02: /는 대로/, g03: /으며/, g04: /[는한른친운린난간진든산판온]다\.$/ },
  u14: { g01: /에 비하여/, g02: /에 따르면/, g03: /[는은한른인] 반면/, g04: /[은한본] 결과/ },
};
const lastOf = (text) => text.split(/(?<=[?.])\s*/).filter(Boolean).at(-1);

/** 물음 한 쌍. 걸린 까닭의 목록을 돌려준다 */
function pair({ say, easy }, models) {
  const bad = [];
  for (const [name, text] of [['보통말', say], ['쉬운 말', easy]]) {
    if (text.length > 60) bad.push(`${name} ${text.length}자`);
    if (MARKS.test(text)) bad.push(`${name}에 쓰지 않는 부호`);
    if (!/(\?|주세요\.|보세요\.)$/.test(text)) bad.push(`${name}의 끝이 물음이 아니다`);
    if ((text.match(/[?.]/g) ?? []).length > 3) bad.push(`${name}이 네 문장을 넘는다`);
    if (LEANS.test(text)) bad.push(`${name}이 앞말에 기댄다`);
  }
  if (say === easy) bad.push('보통말과 쉬운 말이 같다');
  if (NEGATIVE.test(lastOf(say)) !== NEGATIVE.test(lastOf(easy))) bad.push('한쪽만 부정으로 묻는다');
  for (const m of models) if (MARKS.test(m) || !m.endsWith('.') || m.length > 90) bad.push(`모범 답의 부호나 길이 ${m}`);
  return bad;
}

/** 원고 전체. asks는 asks.json, items는 { u13: [낱말과 문형], … }, turns(unit, day)는 그날 말하기 과제의 차례 */
export function checkAsks({ scenes, recall }, items, turns) {
  const bad = [], add = (id, list) => bad.push(...list.map((x) => `${id} ${x}`));
  for (const s of scenes) {
    const polite = s.day === 5, made = turns(s.unit, s.day); // 5일의 상대는 교수라 「-습니다」로 답한다
    if (new Set(s.asks.map((a) => a.id)).size !== 10 || s.asks[0].id !== 'a01') bad.push(`${s.id} 물음이 열 개가 아니거나 첫 물음이 a01이 아니다`);
    for (const a of s.asks) {
      const models = a.from ? made[a.from - 1]?.models : a.models;
      if (models?.length !== 2) { bad.push(`${s.id}/${a.id} 모범 답이 둘이 아니다`); continue; }
      add(`${s.id}/${a.id}`, pair(a, a.from ? [] : models));
      if (!a.from) for (const m of models) if (polite !== /니다\.$/.test(m)) bad.push(`${s.id}/${a.id} 말투 ${m}`);
    }
  }
  for (const [unit, list] of Object.entries(items)) {
    for (const it of list) {
      const two = recall[unit]?.[it.id];
      if (two?.length !== 2) { bad.push(`${unit}/${it.id} 물음이 둘이 아니다`); continue; }
      const word = it.kind === 'word', form = word ? new RegExp(it.ko.replace(/(하다|되다)$/, '')) : FORMS[unit][it.id];
      two.forEach((q, i) => {
        const id = `${unit}/${it.id}-${i + 1}`;
        add(id, pair(q, [q.model]));
        if (word && form.test(q.say + q.easy)) bad.push(`${id} 불러야 할 말이 물음에 있다`);
        if (!form.test(q.model)) bad.push(`${id} 모범 답에 ${it.ko}이(가) 없다`);
      });
      for (const s of scenes) if (two.every((q) => q.skip?.includes(s.id))) bad.push(`${unit}/${it.id} ${s.id}에서 쓸 물음이 없다`);
    }
    for (const id of Object.keys(recall[unit] ?? {})) if (!list.some((it) => it.id === id)) bad.push(`${unit}/${id} 없는 항목`);
  }
  return bad;
}
export function checkFiles() {
  const list = (unit) => { const raw = read(`${unit}/items.json`); return Array.isArray(raw) ? raw : raw.items; };
  return checkAsks(read('teacher/asks.json'), { u13: list('u13'), u14: list('u14') }, (unit, day) => read(`${unit}/day${day}.json`).make.turns);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bad = checkFiles();
  console.log(bad.length ? bad.join('\n') : '걸림 없음');
  process.exitCode = bad.length ? 1 : 0;
}
