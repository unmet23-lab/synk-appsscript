// 손으로 쓴 곡 정보(song.src.json)와 잰 시각(timing.json), 말로 먼저 들려주는 자리(talk.json)를 게임이 읽는 한 장(song.json)으로 합친다: node build/song.mjs <곡 폴더>
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2]), has = (f) => fs.existsSync(path.join(dir, f)), read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), src = read('song.src.json'), time = read('timing.json');
const audio = has('audio.json') ? read('audio.json') : {}, talk = src.talk ? read('talk.json') : [], bad = [], round = (x) => Math.round(x * 1e4) / 1e4;
if (src.lines.length !== time.lines.length) bad.push(`줄 수가 다르다: 뜻 ${src.lines.length}, 노랫말 ${time.lines.length}`);
/** 건너뛴 간주만큼 뒤의 때를 당긴다. 간주 속이면 null */
const cuts = src.skip ?? [], when = (t) => { let back = 0; for (const [a, b] of cuts) { if (t >= b - .02) back += b - a; else if (t >= a - .02) return null; } return round(t - back); };

// ── 줄: 노래의 줄 사이에 말로 먼저 들려주는 줄을 끼운다. talk.json의 때는 이미 건너뛴 뒤의 것이다 ──
// 종이에서 줄을 나눌 자리. 「날이|밝는 대로|간다」처럼 뜻마디를 적어 두면 화면이 문형을 가르지 않는다. 값은 마디가 시작하는 낱말의 번호다
const phrase = new Map((src.cuts ?? []).map((x) => { let n = 0; const starts = []; for (const p of x.split('|')) { if (n) starts.push(n); n += p.split(' ').length; } return [x.replaceAll('|', ' '), starts]; })), cutOf = (ko) => (phrase.has(ko) ? { cut: phrase.get(ko) } : {});
const lines = [], notes = [], from = [], put = (t) => {
  const line = lines.length, spec = src.talk.find((x) => x.say === t.say); lines.push({ sec: spec.sec ?? 'talk', ko: t.words.join(' '), en: spec.en, mn: spec.mn, ...cutOf(t.words.join(' ')), talk: { at: t.at, end: t.end, heard: t.heard, pads: t.words.map((w) => w.replaceAll(' ', '').length) } });
  let word = 0, k = 0; for (const w of t.words) for (const part of w.split(' ')) { for (const ch of part) { notes.push([ch, ...t.notes[k++], line, word]); } word += 1; }
};
// ── 박수: 밴드만 달리는 자리에 손뼉을 친다. bar는 건너뛴 뒤의 마디 번호, hits는 거기서 몇 박 뒤인지. 노랫말이 아니므로 점수와 노랫말 한 장에는 세지 않는다 ──
const beats = time.beats.map(when).filter((t) => t !== null), clap = (c) => {
  const line = lines.length, when_ = c.hits.map((x) => { const i = time.lead + 4 * c.bar + x, k = Math.floor(i); return round(beats[k] + (beats[k + 1] - beats[k]) * (i - k)); }), chars = [...c.ko.replaceAll(' ', '')]; if (chars.length !== when_.length) bad.push(`박수 ${c.ko}: 글자와 치는 때의 수가 다르다`);
  lines.push({ sec: c.sec ?? 'claps', ko: c.ko, en: c.en, mn: c.mn, cut: c.cut, talk: { at: round(when_[0] - 60 / time.bpm), end: when_[0], heard: [], pads: chars.map(() => 1), clap: true } });
  let k = 0; c.ko.split(' ').forEach((w, word) => { for (const ch of w) notes.push([ch, when_[k++], .12, null, line, word]); });
};
time.lines.forEach((l, i) => {
  if (!i || time.lines[i - 1].sec !== l.sec) for (const c of src.claps ?? []) if (c.before === l.sec) clap(c);
  if (!i || time.lines[i - 1].sec !== l.sec) for (const t of talk) if (src.talk.find((x) => x.say === t.say).before === l.sec) put(t);
  const line = lines.length, s = src.lines[i] ?? {}; lines.push({ sec: l.sec, ko: l.ko, en: s.en, mn: s.mn, ...(s.easy ? { easy: true } : {}), ...cutOf(l.ko) });
  // 치는 때는 16분 격자와 목소리가 솟는 때의 한가운데다. 어느 쪽에 맞춰 쳐도 20ms 안에 든다
  time.notes.forEach((n, k) => { if (n.line !== i) return; const t = when(n.t - n.off / 2); if (t === null) bad.push(`건너뛰는 간주에 글자가 있다: ${n.ko} ${n.t}`); from[k] = notes.length; notes.push([n.ko, t, n.dur, n.midi, line, n.word]); });
});

// ── 치는 소리가 따라갈 음 ──
// 잰 음은 옥타브를 헷갈리거나 반음 사이에 걸린다. 가장 많이 담는 조를 고르고, 옆 글자들과 한 옥타브 안으로 접어 그 조의 음에 앉힌다
const heard = notes.map((n) => n[3]), scaleOf = (k) => [0, 2, 4, 5, 7, 9, 11].map((x) => (x + k) % 12), weigh = (k) => notes.reduce((a, n) => a + (n[3] !== null && Math.abs(n[3] - Math.round(n[3])) < .28 && scaleOf(k).includes(((Math.round(n[3]) % 12) + 12) % 12) ? n[2] : 0), 0), key = scaleOf([...Array(12).keys()].sort((a, b) => weigh(b) - weigh(a))[0]).sort((a, b) => a - b);
const order = notes.map((n, i) => [n[1], i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); order.forEach((i, at) => {
  let m = heard[i]; if (m === null || m === undefined) return; const near = order.slice(Math.max(0, at - 4), at + 5).map((j) => heard[j]).filter((x) => x !== null && x !== undefined).sort((a, b) => a - b), mid = near[near.length >> 1];
  while (m - mid > 8) m -= 12; while (mid - m > 8) m += 12; const r = Math.round(m); notes[i][3] = Math.abs(m - r) <= .28 ? r : [Math.floor(m), Math.ceil(m)].sort((a, b) => Math.abs(a - m) - Math.abs(b - m)).find((x) => key.includes(((x % 12) + 12) % 12)) ?? r;
});

// ── 갈리는 자리와 떠올릴 말 ──
const at = (line, find, ko) => {
  const ix = time.notes.map((n, i) => [n, i]).filter(([n]) => n.line === line), words = new Map(); for (const [n, i] of ix) { if (!words.has(n.word)) words.set(n.word, []); words.get(n.word).push([n.ko, i]); }
  for (const w of words.values()) { const text = w.map((x) => x[0]).join(''), p = text.indexOf(find); if (p < 0) continue; const q = text.indexOf(ko, p + Math.max(0, find.lastIndexOf(ko))); if (q >= 0) return [...ko].map((_, k) => from[w[q + k][1]]); }
  bad.push(`${line}번 줄에 「${find}」의 「${ko}」가 없다`); return [0];
};
const words = src.words.map(({ id, ko }) => ({ id, ko, at: [] })), asks = src.asks.map((a) => { const word = src.words.findIndex((w) => w.id === a.word), pos = at(a.line, a.find, a.ko); if (word < 0) bad.push(`${a.word}: 낱말 목록에 없다`); else words[word].at.push(...pos); if ([...a.wrong].length !== pos.length) bad.push(`${a.find}: 틀린 글자의 수가 다르다`); return { at: pos, wrong: a.wrong, word, level: a.level, how: a.how }; });
for (const r of src.recall ?? []) { const word = src.words.findIndex((w) => w.id === r.word); if (word < 0) bad.push(`${r.word}: 낱말 목록에 없다`); else words[word].at.push(...at(r.line, r.find, r.find)); }
// ── 줄마다 든 배울 말. 앱에서 이미 배운 말이면 게임이 그 줄의 뜻을 뒤로 미룬다. 낱말은 글자로 찾고, 문형은 in에 적은 꼴로 찾는다(「ㄴ다」처럼 받침으로 시작해도 된다) ──
const TAILS = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ', holds = (text, w) => {
  if (w.in) { const tail = TAILS.indexOf(w.in[0]); return tail < 1 ? text.includes(w.in) : [...text].some((ch, i) => (ch.charCodeAt(0) - 0xac00) % 28 === tail && ch >= '가' && ch <= '힣' && text.startsWith(w.in.slice(1), i + 1)); }
  return w.kind === 'word' && (w.ko.length > 1 ? text.includes(w.ko) : text.split(' ').includes(w.ko));
};
lines.forEach((l, li) => { const has = src.words.flatMap((w, i) => (holds(l.ko, w) || words[i].at.some((k) => notes[k][4] === li) ? [i] : [])); if (has.length) l.has = has; });
for (const w of src.words) if (w.in && !lines.some((l) => holds(l.ko, w))) bad.push(`${w.id}: 「${w.in}」이 든 줄이 없다`);
const gates = (src.gates ?? []).map((g) => at(g.line, g.find, g.find)[0]);
for (const ko of phrase.keys()) if (!lines.some((l) => l.ko === ko)) bad.push(`「${ko}」라는 줄이 없다`);
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }

const song = { id: src.id, title: src.title, bpm: time.bpm, key, offset: beats[time.lead], beats, lead: time.lead, seconds: when(time.seconds), end: when(src.end ?? time.seconds - .5), audio, sections: src.sections, ...(gates.length ? { gates } : {}), ...(src.finale ? { finale: notes.length - 1 } : {}), lines, notes, words, asks };
fs.writeFileSync(path.join(dir, 'song.json'), JSON.stringify(song)); console.log(song.id, '글자', notes.length, '줄', lines.length, '갈리는 자리', asks.length, '끝', song.end, fs.statSync(path.join(dir, 'song.json')).size);
fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify({ id: src.id, app: src.app ?? 'level', grade: src.grade ?? 2, title: src.title, items: src.words.map(({ in: _, ...w }) => w) }, null, 1));
