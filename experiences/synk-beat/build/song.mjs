// 손으로 쓴 곡 정보(song.src.json)와 잰 시각(timing.json)을 게임이 읽는 한 장(song.json)으로 합친다: node build/song.mjs <곡 폴더>
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2]), read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), src = read('song.src.json'), time = read('timing.json');
const audio = fs.existsSync(path.join(dir, 'audio.json')) ? read('audio.json') : {}, bad = [];
if (src.lines.length !== time.lines.length) bad.push(`줄 수가 다르다: 뜻 ${src.lines.length}, 노랫말 ${time.lines.length}`);
// 치는 때는 16분 격자와 목소리가 솟는 때의 한가운데다. 어느 쪽에 맞춰 쳐도 20ms 안에 든다
const notes = time.notes.map((n) => [n.ko, Math.round((n.t - n.off / 2) * 1e4) / 1e4, n.dur, n.midi, n.line, n.word]), at = (line, find, ko) => {
  const ix = time.notes.map((n, i) => [n, i]).filter(([n]) => n.line === line), words = new Map(); for (const [n, i] of ix) { if (!words.has(n.word)) words.set(n.word, []); words.get(n.word).push([n.ko, i]); }
  for (const w of words.values()) { const text = w.map((x) => x[0]).join(''), p = text.indexOf(find); if (p < 0) continue; const q = text.indexOf(ko, p + Math.max(0, find.lastIndexOf(ko))); if (q >= 0) return [...ko].map((_, k) => w[q + k][1]); }
  bad.push(`${line}번 줄에 「${find}」의 「${ko}」가 없다`); return [0];
};
const words = src.words.map(({ id, ko }) => ({ id, ko, at: [] })), asks = src.asks.map((a) => { const word = src.words.findIndex((w) => w.id === a.word), pos = at(a.line, a.find, a.ko); if (word < 0) bad.push(`${a.word}: 낱말 목록에 없다`); else words[word].at.push(...pos); if ([...a.wrong].length !== pos.length) bad.push(`${a.find}: 틀린 글자의 수가 다르다`); return { at: pos, wrong: a.wrong, word, level: a.level, how: a.how }; });
for (const r of src.recall ?? []) { const word = src.words.findIndex((w) => w.id === r.word); if (word < 0) bad.push(`${r.word}: 낱말 목록에 없다`); else words[word].at.push(...at(r.line, r.find, r.find)); }
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
const lines = src.lines.map((l, i) => ({ sec: time.lines[i].sec, ko: time.lines[i].ko, en: l.en, mn: l.mn, ...(l.easy ? { easy: true } : {}) }));
const song = { id: src.id, title: src.title, bpm: time.bpm, offset: time.beats[time.lead], beats: time.beats, lead: time.lead, seconds: time.seconds, end: src.end ?? time.seconds - .5, audio, sections: src.sections, lines, notes, words, asks, pulse: time.pulse ?? '' };
fs.writeFileSync(path.join(dir, 'song.json'), JSON.stringify(song)); console.log(song.id, '글자', notes.length, '줄', lines.length, '갈리는 자리', asks.length, fs.statSync(path.join(dir, 'song.json')).size);
fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify({ id: src.id, app: src.app ?? 'level', grade: src.grade ?? 2, title: src.title, items: src.words }, null, 1));
