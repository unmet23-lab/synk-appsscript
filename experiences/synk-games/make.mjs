// 두 앱의 실제 원고와 녹음에서 본보기 묶음을 뽑는다: node experiences/synk-games/make.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { check, letters } from './deck.mjs';
import { packUnit } from '../synk-level/tools/pack-units.mjs';
import { DAYS, meaningOf, wordsUpTo } from '../mongle-app/week-days.mjs';
import { fileOf } from '../mongle-app/sound.mjs';

const here = new URL('./', import.meta.url), out = new URL('decks/', here); mkdirSync(out, { recursive: true });
const voices = new Set(execFileSync('git', ['-c', 'core.quotepath=off', 'ls-files', '../mongle-app/assets/voice'], { cwd: here, encoding: 'utf8' }).split('\n').map((x) => x.split('/').pop()));
const voice = (ko) => { const f = fileOf(ko); return f && voices.has(f) ? { url: `../mongle-app/assets/voice/${f}` } : undefined; };
const save = (deck) => { const wrong = check(deck); if (wrong.length) throw new Error(`${deck.id}\n${wrong.join('\n')}`); writeFileSync(new URL(`${deck.id}.json`, out), `${JSON.stringify(deck, null, 1)}\n`); console.log(deck.id, deck.items.length, '소리', deck.items.filter((x) => x.sound).length); };

// SYNK LEVEL: 단원의 낱말과 문형, 그리고 장면에서 주고받은 말
for (const unit of ['u13', 'u14']) {
  const { data } = packUnit(unit), at = (s) => s && { ...s, url: s.url.replace(/^\.\/audio\//, '../synk-level/content/').replace(`/${unit}/`, `/${unit}/audio/`).replace(/\?.*$/, '') };
  const items = data.items.map((x) => ({ id: `${unit}.${x.id}`, kind: x.kind, day: x.day, ko: x.ko, mean: { mn: x.mean.mn, en: x.mean.en }, line: x.line, ...(x.how && { how: x.how }), ...(x.sound && { sound: at(x.sound) }) }));
  data.days.flatMap((d) => (d.scenes ?? d.learn?.scenes ?? []).map((s) => [d.day, s])).forEach(([day, s]) => s.lines.forEach((l, i) => items.push({ id: `${unit}.${s.id}.${i + 1}`, kind: 'line', day, ko: l.ko, mean: { mn: l.mn, en: l.en }, who: l.who, place: s.place, ...(s.sound?.cues?.[i] && { sound: { url: at(s.sound).url, cues: [s.sound.cues[i]] } }) })));
  save({ id: `level-${unit}`, app: 'level', grade: 4, title: data.title, items });
}

// SYNK HANGUL 365: 그날까지 배운 낱말과 한 말. 낱말은 두 말로 뜻이 있는 것만 싣는다
const mean = (ko) => ({ mn: meaningOf(ko, 'mn'), en: meaningOf(ko, 'en') }), whole = (m) => m.mn && m.en;
const street = (from, to, key) => Object.entries(DAYS).filter(([d]) => d >= from && d <= to).flatMap(([d, x]) => (x[key] ?? []).map((ko) => [Number(d), ko]));
const once = (list) => { const seen = new Set(); return list.filter(([, ko]) => !seen.has(ko) && seen.add(ko)); };
for (const [id, title, from, to] of [['hangul-w1', '한글 한 주', 1, 7], ['hangul-w3', '카페와 새 친구', 8, 21], ['hangul-w8', '편의점에서 시장까지', 22, 56]]) {
  const words = once(from === 1 ? [...wordsUpTo(7, 'mn'), ...wordsUpTo(7, 'en')].map((ko) => [1, ko]) : street(from, to, 'words')), lines = once(street(from, to, 'says')).filter(([, ko]) => ko.includes(' '));
  const items = [];
  if (from === 1) [...new Set(words.flatMap(([, ko]) => letters(ko)))].filter((x) => /[ㄱ-ㅣ]/.test(x)).forEach((ko, i) => items.push({ id: `w1.l${i + 1}`, kind: 'letter', ko, ...(voice(ko) && { sound: voice(ko) }) }));
  const add = (kind, key) => ([day, ko], i) => { const m = mean(ko); if (whole(m)) items.push({ id: `${id.slice(7)}.${key}${i + 1}`, kind, day, ko, mean: m, ...(voice(ko) && { sound: voice(ko) }) }); };
  words.forEach(add('word', 'w')); lines.forEach(add('line', 's')); save({ id, app: 'hangul', grade: 1, title, items });
}
