// 손으로 쓴 곡 정보(song.src.json)와 잰 시각(timing.json), 말로 먼저 들려주는 자리(talk.json)를 게임이 읽는 한 장(song.json)으로 합친다: node build/song.mjs <곡 폴더>
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2]), has = (f) => fs.existsSync(path.join(dir, f)), read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), src = read('song.src.json'), time = read('timing.json');
const audio = has('audio.json') ? read('audio.json') : {}, talk = src.talk ? read('talk.json') : [], bad = [], round = (x) => Math.round(x * 1e4) / 1e4;
if (src.lines.length !== time.lines.length) bad.push(`줄 수가 다르다: 뜻 ${src.lines.length}, 노랫말 ${time.lines.length}`);
/** 건너뛴 간주만큼 뒤의 때를 당긴다. 간주 속이면 null */
const cuts = src.skip ?? [], when = (t) => { let back = 0; for (const [a, b] of cuts) { if (t >= b - .02) back += b - a; else if (t >= a - .02) return null; } return round(t - back); };

// ── 줄: 노래의 줄 사이에 말로 먼저 들려주는 줄을 끼운다 ──
const lines = [], notes = [], from = [], put = (t) => {
  const line = lines.length, spec = src.talk.find((x) => x.say === t.say); lines.push({ sec: 'talk', ko: t.words.join(' '), en: spec.en, mn: spec.mn, talk: { at: when(t.at), end: when(t.end), heard: t.heard.map(when) } });
  let word = 0; t.words.forEach((w, i) => { let k = 0; for (const part of w.split(' ')) { for (const ch of part) notes.push([ch, round(when(t.taps[i]) + .045 * k++), .2, null, line, word]); word += 1; } });
};
time.lines.forEach((l, i) => {
  if (!i || time.lines[i - 1].sec !== l.sec) for (const t of talk) if (src.talk.find((x) => x.say === t.say).before === l.sec) put(t);
  const line = lines.length, s = src.lines[i] ?? {}; lines.push({ sec: l.sec, ko: l.ko, en: s.en, mn: s.mn, ...(s.easy ? { easy: true } : {}) });
  // 치는 때는 16분 격자와 목소리가 솟는 때의 한가운데다. 어느 쪽에 맞춰 쳐도 20ms 안에 든다
  time.notes.forEach((n, k) => { if (n.line !== i) return; const t = when(n.t - n.off / 2); if (t === null) bad.push(`건너뛰는 간주에 글자가 있다: ${n.ko} ${n.t}`); from[k] = notes.length; notes.push([n.ko, t, n.dur, n.midi, line, n.word]); });
});

// ── 갈리는 자리와 떠올릴 말 ──
const at = (line, find, ko) => {
  const ix = time.notes.map((n, i) => [n, i]).filter(([n]) => n.line === line), words = new Map(); for (const [n, i] of ix) { if (!words.has(n.word)) words.set(n.word, []); words.get(n.word).push([n.ko, i]); }
  for (const w of words.values()) { const text = w.map((x) => x[0]).join(''), p = text.indexOf(find); if (p < 0) continue; const q = text.indexOf(ko, p + Math.max(0, find.lastIndexOf(ko))); if (q >= 0) return [...ko].map((_, k) => from[w[q + k][1]]); }
  bad.push(`${line}번 줄에 「${find}」의 「${ko}」가 없다`); return [0];
};
const words = src.words.map(({ id, ko }) => ({ id, ko, at: [] })), asks = src.asks.map((a) => { const word = src.words.findIndex((w) => w.id === a.word), pos = at(a.line, a.find, a.ko); if (word < 0) bad.push(`${a.word}: 낱말 목록에 없다`); else words[word].at.push(...pos); if ([...a.wrong].length !== pos.length) bad.push(`${a.find}: 틀린 글자의 수가 다르다`); return { at: pos, wrong: a.wrong, word, level: a.level, how: a.how }; });
for (const r of src.recall ?? []) { const word = src.words.findIndex((w) => w.id === r.word); if (word < 0) bad.push(`${r.word}: 낱말 목록에 없다`); else words[word].at.push(...at(r.line, r.find, r.find)); }
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }

const beats = time.beats.map(when).filter((t) => t !== null), song = { id: src.id, title: src.title, bpm: time.bpm, offset: beats[time.lead], beats, lead: time.lead, seconds: when(time.seconds), end: when(src.end ?? time.seconds - .5), audio, sections: src.sections, lines, notes, words, asks };
fs.writeFileSync(path.join(dir, 'song.json'), JSON.stringify(song)); console.log(song.id, '글자', notes.length, '줄', lines.length, '갈리는 자리', asks.length, '끝', song.end, fs.statSync(path.join(dir, 'song.json')).size);
fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify({ id: src.id, app: src.app ?? 'level', grade: src.grade ?? 2, title: src.title, items: src.words }, null, 1));
