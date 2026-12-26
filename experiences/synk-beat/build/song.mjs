// 손으로 쓴 곡 정보(song.src.json)와 잰 시각(timing.json), 말로 먼저 들려주는 자리(talk.json)를 게임이 읽는 한 장(song.json)으로 합친다: node build/song.mjs <곡 폴더>
// 재료가 서로 어긋나면 아무것도 쓰지 않고, 까닭을 모두 적은 뒤 멈춘다. 고친 재료를 다시 재거나 굽지 않고 지은 노래는 놀다가야 들통난다.
import fs from 'node:fs';
import path from 'node:path';
import { check } from '../../synk-games/deck.mjs';

/** 재료로 악보(song)와 말 묶음(deck)을 짓는다. 어긋난 데가 있으면 까닭(bad)만 돌려준다. lyrics는 노랫말 글, files는 곡 폴더에 있는 소리 파일의 이름이고, 주지 않으면 견주지 않는다 */
export function make({ src, time, talk = [], audio = {}, lyrics = null, files = [] }) {
  const bad = [], round = (x) => Math.round(x * 1e4) / 1e4;
  /** 건너뛴 간주만큼 뒤의 때를 당긴다. 간주 속이면 null */
  const cuts = src.skip ?? [], when = (t) => { let back = 0; for (const [a, b] of cuts) { if (t >= b - .02) back += b - a; else if (t >= a - .02) return null; } return round(t - back); }, beats = time.beats.map(when).filter((t) => t !== null);

  // ── 재료 살피기 ──
  {
    const filled = (x) => typeof x === 'string' && x.trim() !== '', num = (x) => typeof x === 'number' && Number.isFinite(x), rising = (list) => list.every((x, i) => num(x) && (!i || x > list[i - 1])), size = (s) => [...s.replace(/\s/g, '')].length;
    const means = (x, name) => { for (const l of ['en', 'mn']) if (!filled(x?.[l])) bad.push(`${name}: 뜻이 ${l}로 없다`); }, secs = new Set(time.lines.map((l) => l.sec)), said = src.talk ?? [], claps = src.claps ?? [];
    // 노랫말, 뜻, 잰 글자가 서로 맞는지
    if (src.lines.length !== time.lines.length) bad.push(`줄 수가 다르다: 뜻 ${src.lines.length}, 노랫말 ${time.lines.length}`); else src.lines.forEach((l, i) => means(l, `${i}번 줄 「${time.lines[i].ko}」`));
    if (lyrics !== null) {
      let sec = null; const rows = []; for (const l of lyrics.split('\n').map((x) => x.trim())) { if (!l || l.startsWith('#')) continue; if (l.startsWith('[')) sec = l.slice(1, -1); else rows.push({ sec, ko: l }); }
      const i = Array.from({ length: Math.max(rows.length, time.lines.length) }, (_, k) => k).find((k) => rows[k]?.ko !== time.lines[k]?.ko || rows[k]?.sec !== time.lines[k]?.sec); if (i !== undefined) bad.push(`lyrics.txt의 ${i}번 줄 「${rows[i]?.ko ?? '없음'}」이 잰 노랫말 「${time.lines[i]?.ko ?? '없음'}」과 다르다. 고쳤으면 build/timing.py를 다시 돌린다`);
    }
    const want = time.lines.flatMap((l, line) => l.ko.split(/\s+/).flatMap((w, word) => [...w].map((ko) => ({ ko, line, word })))), off = Array.from({ length: Math.max(want.length, time.notes.length) }, (_, k) => k).find((k) => ['ko', 'line', 'word'].some((x) => want[k]?.[x] !== time.notes[k]?.[x]));
    if (off !== undefined) bad.push(`timing.json의 ${off}번 글자 「${time.notes[off]?.ko ?? '없음'}」가 노랫말의 「${want[off]?.ko ?? '없음'}」(${want[off]?.line ?? '-'}번 줄)와 다르다`);
    const back = time.notes.findIndex((n, i) => !num(n.t) || !num(n.off) || (i && !(n.t - time.notes[i - 1].t > .03))), flat = time.notes.findIndex((n) => !(n.dur > 0)); if (back >= 0) bad.push(`timing.json의 ${back}번 글자 「${time.notes[back].ko}」(${time.notes[back].t}초)가 앞 글자보다 늦지 않다`); if (flat >= 0) bad.push(`timing.json의 ${flat}번 글자 「${time.notes[flat].ko}」의 길이가 없다`);
    if (!rising(time.beats) || !Number.isInteger(time.lead)) bad.push('timing.json의 박이 차례대로가 아니다');
    // 말로 들려줄 자리와 박수
    for (const g of talk) if (!said.some((t) => t.say === g.say)) bad.push(`talk.json의 ${g.say}는 song.src.json에 없는 말소리다. build/audio.py를 다시 돌린다`);
    for (const t of said) {
      const name = `말소리 ${t.say}`, got = talk.filter((x) => x.say === t.say), n = size(t.words.join('')); means(t, name); if (!secs.has(t.before)) bad.push(`${name}: 「${t.before}」는 노랫말에 없는 구간이다`); if (got.length !== 1 || said.filter((x) => x.say === t.say).length !== 1) { bad.push(`${name}: talk.json에 ${got.length ? '두 번 적혔다' : '없다'}. build/audio.py를 다시 돌린다`); continue; }
      const [g] = got; if (g.words.join('|') !== t.words.join('|')) bad.push(`${name}: 구운 말 「${g.words.join(' ')}」이 적은 말 「${t.words.join(' ')}」과 다르다. build/audio.py를 다시 돌린다`); else if (g.heard.length !== n || g.notes.length !== n) bad.push(`${name}: 글자는 ${n}인데 들리는 때가 ${g.heard.length}, 치는 때가 ${g.notes.length}이다`);
      if (!rising([...new Set([g.at, ...g.heard])]) || !(g.end > g.heard.at(-1)) || !rising(g.notes.map((x) => x[0]))) bad.push(`${name}: 들리는 때나 치는 때가 차례대로가 아니다`);
      // 후렴에서 옮겨 온 대목은 지금 잰 때에서 나온 것이어야 한다. 때만 다시 재고 소리를 굽지 않으면 앞 판의 때가 남는다. 옮기는 셈은 build/audio.py의 lift와 같다
      const own = time.notes.filter((x) => x.line === t.sing?.line), p = own.map((x) => x.ko).join('').indexOf(t.words.join('').replaceAll(' ', '')), run = p < 0 ? [] : own.slice(p, p + n), spot = (x) => { const i = Math.max(0, beats.findLastIndex((b) => b <= x)); return i + (x - beats[i]) / (beats[i + 1] - beats[i]); };
      if (!run.length) bad.push(`${name}: 옮겨 올 ${t.sing?.line}번 줄에 「${t.words.join(' ')}」이 없다`); else if (g.notes.length === n) { const move = beats[time.lead + Math.trunc(4 * t.sing.bar)] - beats[time.lead + 4 * Math.trunc((spot(when(run[0].t)) - time.lead) / 4 + .2)], k = run.findIndex((x, i) => !(Math.abs(when(x.t) - x.off / 2 + move - g.notes[i][0]) < .005)); if (k >= 0) bad.push(`${name}: 「${run[k].ko}」를 치는 때가 지금 잰 노래에서 나온 때와 다르다. build/audio.py를 다시 돌린다`); }
    }
    for (const c of claps) { const name = `박수 「${c.ko}」`, first = time.lead + 4 * c.bar; means(c, name); if (!secs.has(c.before)) bad.push(`${name}: 「${c.before}」는 노랫말에 없는 구간이다`); if (size(c.ko) !== c.hits.length) bad.push(`${name}: 글자와 치는 때의 수가 다르다`); if (!rising(c.hits)) bad.push(`${name}: 치는 때가 차례대로가 아니다`); if (!(first >= 0 && first + Math.max(...c.hits) < beats.length - 1)) bad.push(`${name}: ${c.bar}마디는 곡 밖이다`); }
    // 구간, 건너뛰는 간주, 소리 파일
    for (const id of new Set([...secs, ...said.map((t) => t.sec ?? 'talk'), ...claps.map((c) => c.sec ?? 'claps')])) if (src.sections.filter((s) => s.id === id && num(s.light)).length !== 1) bad.push(`구간 「${id}」가 sections에 한 번 적혀 있지 않다`);
    const nth = (t) => { const i = time.beats.findIndex((b) => Math.abs(b - t) < .03); return i < 0 ? NaN : i; }; cuts.forEach(([a, b], i) => { const n = nth(b) - nth(a); if (!(n > 0) || n % 4 || (i && a < cuts[i - 1][1])) bad.push(`건너뛰는 간주 ${a}~${b}초: 박에서 박으로, 네 박의 배수만큼 차례대로 건너뛴다`); });
    for (const [k, name] of [['vocal', '목소리'], ['back', '반주']]) if (!filled(audio[k])) bad.push(`audio.json에 ${name} 파일의 이름이 없다`); else if (files.length && !files.includes(audio[k])) bad.push(`${name} 파일 ${audio[k]}이 없다`);      // 재료만 옮긴 사본처럼 소리가 하나도 없는 폴더에서는 있는지까지 묻지 않는다
    for (const [k, name] of [['mark', '표시음'], ['lead', '앞의 빈 자리']]) if (!(num(audio[k]) && audio[k] > 0 && audio[k] < 2)) bad.push(`audio.json에 ${name}(${k})의 길이가 없다`);
    if (!['ko', 'en', 'mn'].every((l) => filled(src.title?.[l]))) bad.push('노래 이름이 세 말로 모두 있지 않다');
  }
  if (bad.length) return { bad };

  // ── 줄: 노래의 줄 사이에 말로 먼저 들려주는 줄을 끼운다. talk.json의 때는 이미 건너뛴 뒤의 것이다 ──
  // 종이에서 줄을 나눌 자리. 「날이|밝는 대로|간다」처럼 뜻마디를 적어 두면 화면이 문형을 가르지 않는다. 값은 마디가 시작하는 낱말의 번호다
  const phrase = new Map((src.cuts ?? []).map((x) => { let n = 0; const starts = []; for (const p of x.split('|')) { if (n) starts.push(n); n += p.split(' ').length; } return [x.replaceAll('|', ' '), starts]; })), cutOf = (ko) => (phrase.has(ko) ? { cut: phrase.get(ko) } : {});
  const lines = [], notes = [], from = [], put = (t) => {
    const line = lines.length, spec = src.talk.find((x) => x.say === t.say); lines.push({ sec: spec.sec ?? 'talk', ko: t.words.join(' '), en: spec.en, mn: spec.mn, ...cutOf(t.words.join(' ')), talk: { at: t.at, end: t.end, heard: t.heard, pads: t.words.map((w) => w.replaceAll(' ', '').length) } });
    let word = 0, k = 0; for (const w of t.words) for (const part of w.split(' ')) { for (const ch of part) { notes.push([ch, ...t.notes[k++], line, word]); } word += 1; }
  };
  // ── 박수: 밴드만 달리는 자리에 손뼉을 친다. bar는 건너뛴 뒤의 마디 번호, hits는 거기서 몇 박 뒤인지. 노랫말이 아니므로 점수와 노랫말 한 장에는 세지 않는다 ──
  const clap = (c) => {
    const line = lines.length, when_ = c.hits.map((x) => { const i = time.lead + 4 * c.bar + x, k = Math.floor(i); return round(beats[k] + (beats[k + 1] - beats[k]) * (i - k)); }), chars = [...c.ko.replaceAll(' ', '')];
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
    bad.push(`${line}번 줄에 「${find}」의 「${ko}」가 없다`); return [];
  }, taken = new Set();
  const words = src.words.map(({ id, ko }) => ({ id, ko, at: [] })), asks = src.asks.map((a) => { const word = src.words.findIndex((w) => w.id === a.word), pos = at(a.line, a.find, a.ko); if (word < 0) bad.push(`${a.word}: 낱말 목록에 없다`); else words[word].at.push(...pos); const name = `${a.line}번 줄 「${a.find}」`; if ([...a.wrong].length !== [...a.ko].length) bad.push(`${name}: 틀린 글자의 수가 다르다`); if (a.wrong === a.ko) bad.push(`${name}: 틀린 글자가 맞는 글자와 같다`);
    if (pos.some((i) => taken.has(i))) bad.push(`${name}: 같은 글자를 두 번 묻는다`); for (const i of pos) taken.add(i); if (![1, 2].includes(a.level)) bad.push(`${name}: 단계(level)는 1이나 2다`); if (!['hear', 'read', 'make'].includes(a.how)) bad.push(`${name}: how가 ${a.how}다`); return { at: pos, wrong: a.wrong, word, level: a.level, how: a.how }; });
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
  // ── 다 모은 악보를 한 번 더 살핀다: 끼워 넣은 말과 박수까지 때가 차례대로인지, 마지막 글자를 치고 판정할 틈이 있는지 ──
  const slip = notes.findIndex((n, i) => !(n[1] > (i ? notes[i - 1][1] : 0))), last = notes.at(-1), whole = when(time.seconds), end = when(src.end ?? time.seconds - .5), deck = { id: src.id, app: src.app ?? 'level', grade: src.grade ?? 2, title: src.title, items: src.words.map(({ in: _, ...w }) => w) };
  if (slip >= 0) bad.push(`「${lines[notes[slip][4]].ko}」의 「${notes[slip][0]}」(${notes[slip][1]}초)가 앞 글자보다 늦지 않다`); if (!(end !== null && end >= last[1] + .3 && end <= whole)) bad.push(`끝(end) ${src.end}초는 마지막 글자 「${last[0]}」(${last[1]}초)를 치고 난 뒤이면서 노래(${whole}초) 안이어야 한다`);
  bad.push(...check(deck)); if (bad.length) return { bad };
  return { bad, deck, song: { id: src.id, title: src.title, bpm: time.bpm, key, offset: beats[time.lead], beats, lead: time.lead, seconds: whole, end, audio, sections: src.sections, ...(gates.length ? { gates } : {}), ...(src.finale ? { finale: notes.length - 1 } : {}), lines, notes, words, asks } };
}

if (import.meta.main) {
  const dir = path.resolve(process.argv[2]), text = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }, read = (f) => JSON.parse(text(f) ?? 'null') ?? undefined;
  const { bad, song, deck } = make({ src: read('song.src.json'), time: read('timing.json'), talk: read('talk.json'), audio: read('audio.json'), lyrics: text('lyrics.txt'), files: fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')) });
  if (bad.length) { console.error(bad.join('\n')); process.exitCode = 1; } else {
    fs.writeFileSync(path.join(dir, 'song.json'), JSON.stringify(song)); fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify(deck, null, 1));
    console.log(song.id, '글자', song.notes.length, '줄', song.lines.length, '갈리는 자리', song.asks.length, '끝', song.end, fs.statSync(path.join(dir, 'song.json')).size);
  }
}
