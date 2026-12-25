// 노랫말 한 곡을 손이 칠 젤리로 바꾼다. 손의 어려움(얼마나 촘촘한지)과 말의 어려움(무엇을 알아야 하는지)을 따로 고른다.
// 같은 곡, 같은 고름이면 늘 같은 악보가 나온다.

/** 손: 이보다 가까운 글자는 젤리 하나에 함께 담는다(초). 한 젤리에 담는 글자 수의 위 끝도 함께 */
export const HANDS = { slow: { gap: .40, most: 3, hold: 1.6 }, normal: { gap: .12, most: 1, hold: 1.2 }, fast: { gap: .09, most: 1, hold: 1.1 } };
/** 화면에 먼저 보이는 시간(초) */
export const AHEAD = { slow: 2.1, normal: 1.65, fast: 1.3 };

const seeded = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

// ── 받침이 다음 글자로 넘어가는 말 ──
const FINALS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'], FIRSTS = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const OVER = { ㄳ: ['ㄱ', 'ㅆ'], ㄵ: ['ㄴ', 'ㅈ'], ㄶ: ['', 'ㄴ'], ㄺ: ['ㄹ', 'ㄱ'], ㄻ: ['ㄹ', 'ㅁ'], ㄼ: ['ㄹ', 'ㅂ'], ㄽ: ['ㄹ', 'ㅆ'], ㄾ: ['ㄹ', 'ㅌ'], ㄿ: ['ㄹ', 'ㅍ'], ㅀ: ['', 'ㄹ'], ㅄ: ['ㅂ', 'ㅆ'] };
/** 문+을은 [무늘]로 불린다. 넘어가는 받침과 넘어간 뒤의 소리를 알려 준다. 넘어가지 않으면 null */
export function carry(a, b) {
  const A = a.charCodeAt(0) - 0xAC00, B = b.charCodeAt(0) - 0xAC00; if (!(A >= 0 && A < 11172 && B >= 0 && B < 11172)) return null;
  const end = FINALS[A % 28]; if (!end || end === 'ㅇ' || end === 'ㅎ' || FIRSTS[Math.floor(B / 588)] !== 'ㅇ') return null;
  let [stay, go] = OVER[end] ?? ['', end]; if (Math.floor((B % 588) / 28) === 20 && (go === 'ㄷ' || go === 'ㅌ')) go = go === 'ㄷ' ? 'ㅈ' : 'ㅊ';
  return { jamo: go, left: String.fromCharCode(0xAC00 + A - (A % 28) + FINALS.indexOf(stay)), said: String.fromCharCode(0xAC00 + FIRSTS.indexOf(go) * 588 + (B % 588)) };
}

export function chart(song, { lanes = 4, hand = 'normal', word = 1, seed = 7, weak = [] } = {}) {
  const rand = seeded(seed), beat = 60 / song.bpm, H = HANDS[hand], ahead = AHEAD[hand], words = lanes === 2;
  const syl = song.notes.map(([ko, t, dur, midi, line, w], i) => ({ i, ko, t, dur, midi, line, w }));
  const partOf = song.lines.map((l) => { if (l.talk) return 'talk'; const s = song.sections.find((x) => x.id === l.sec); return s.recall !== undefined && word >= s.recall && !l.easy ? 'recall' : 'all'; });
  // 갈리는 자리. 약한 말이 든 자리는 한 단계 먼저 나온다
  const weakSet = new Set(weak), asks = new Map();
  for (const a of song.asks ?? []) { const lv = a.level - (weakSet.has(song.words[a.word]?.id) ? 1 : 0); if (word >= lv && partOf[syl[a.at[0]].line] !== 'recall') asks.set(a.at[0], a); }

  // ── 글자를 젤리로 묶는다 ──
  // 보통 손에서 16분이 셋 넘게 잇달으면 한 낱말의 두 글자를 한 젤리에 담는다(라면|라면|치즈). 빠른 손은 하나씩 다 친다
  const burst = syl.map(() => false); for (let i = 0, j; i < syl.length; i = j) { j = i + 1; while (j < syl.length && syl[j].line === syl[i].line && syl[j].t - syl[j - 1].t < .165) j += 1; if (j - i > 2 && hand === 'normal') burst.fill(true, i, j); }
  const pads = [];
  for (let i = 0; i < syl.length;) {
    const s = syl[i], ask = asks.get(i), prev = pads.at(-1);
    if (partOf[s.line] === 'talk') { for (const n of song.lines[s.line].talk.pads) { pads.push({ t: syl[i].t, at: Array.from({ length: n }, (_, k) => i + k), line: s.line }); i += n; } continue; }   // 말로 먼저 익히는 줄은 낱말 하나가 한 박이다
    if (words && !ask) {                                                  // 두 줄은 낱말 하나가 젤리 하나
      let j = i + 1; while (j < syl.length && syl[j].line === s.line && syl[j].w === s.w && j - i < 5) j += 1;
      const near = prev && prev.line === s.line && s.t - prev.t < .42 && prev.at.length + (j - i) <= 5 && !prev.ask, at = Array.from({ length: j - i }, (_, k) => i + k);
      const inner = at.find((k) => k !== i && asks.has(k)); if (inner !== undefined) { const a = asks.get(inner); pads.push({ t: s.t, at, line: s.line, ask: a, whole: true }); }
      else if (near) prev.at.push(...at); else pads.push({ t: s.t, at, line: s.line });
      i = j; continue;
    }
    if (ask) { pads.push({ t: s.t, at: [...ask.at], line: s.line, ask }); i += ask.at.length; continue; }
    const last = prev && syl[prev.at.at(-1)], joins = prev && !prev.ask && prev.line === s.line && (burst[i] ? last.w === s.w && prev.at.length < 2 : s.t - prev.t < H.gap - .004 && prev.at.length < H.most && !(last.w !== s.w && hand !== 'slow'));
    if (joins) prev.at.push(i); else pads.push({ t: s.t, at: [i], line: s.line });
    i += 1;
  }

  // ── 줄을 나눈다. 가락이 오르면 오른쪽으로, 빠르게 이어지면 두 손이 번갈아 ──
  const sung = (p, next) => { const e = syl[p.at.at(-1)], end = e.t + e.dur; return next ? Math.min(end, next.t - .1) : end; }, gates = new Set(song.sections.filter((s) => s.gate).map((s) => pads.find((p) => song.lines[p.line].sec === s.id)));
  const place = (list) => {
    const N = lanes, pitch = list.map((p) => { const m = p.at.map((i) => syl[i].midi).filter((x) => x !== null && x !== undefined); return m.length ? m[0] : null; });
    const known = pitch.filter((x) => x !== null), lo = Math.min(...known), hi = Math.max(...known, lo + 4), want = pitch.map((m, i) => ((m ?? pitch[i - 1] ?? (lo + hi) / 2) - lo) / (hi - lo) * (N - 1));
    const side = (l) => (l < N / 2 ? 0 : 1); let row = Array.from({ length: N }, (_, l) => ({ c: Math.abs(l - want[0]) * .5, path: [l] }));
    for (let i = 1; i < list.length; i += 1) {
      const gap = list[i].t - list[i - 1].t, up = (pitch[i] ?? 0) - (pitch[i - 1] ?? 0);
      row = Array.from({ length: N }, (_, l) => {
        let top = null;
        for (const r of row) {
          const q = r.path.at(-1), qq = r.path.at(-2); let c = r.c + Math.abs(l - want[i]) * .42;
          if (q === l) c += gap < .24 ? 9 : gap < .30 ? 1.1 : up === 0 ? .1 : .8; else if (up && Math.sign(l - q) !== Math.sign(up)) c += .8;
          if (q === l && qq === l) c += 1.6; if (side(q) === side(l) && gap < .24) c += 2.2; if (side(q) === side(l) && qq !== undefined && side(qq) === side(l) && gap < .5) c += .7;
          if (list[i].link) c += Math.abs(l - q) === 1 ? (side(q) === side(l) ? -2.2 : .6) : 14;
          if (qq === l && gap < .5 && q !== l) c += .35; if (list[i].ask && side(l) === 0 && N === 2) c += rand() * .8;
          if (!top || c < top.c) top = { c, path: [...r.path, l] };
        }
        return top;
      });
    }
    return row.reduce((a, b) => (b.c < a.c ? b : a)).path;
  };
  const byLine = new Map(); for (const p of pads) { if (!byLine.has(p.line)) byLine.set(p.line, []); byLine.get(p.line).push(p); }
  for (const [line, list] of byLine) {
    if (partOf[line] === 'talk') continue;
    list.forEach((p, i) => {
      const prev = list[i - 1]; p.kind = p.ask ? 'ask' : gates.has(p) ? 'gate' : sung(p, list[i + 1]) - p.t >= H.hold * beat ? 'hold' : 'tap'; if (words || !prev || partOf[line] === 'recall' || p.kind === 'ask' || prev.kind !== 'tap' || p.t - prev.t > .62) return;
      const a = syl[prev.at.at(-1)], b = syl[p.at[0]], over = a.w === b.w ? carry(a.ko, b.ko) : null; if (over) p.link = { ...over, pad: prev };
    });
    place(list).forEach((l, i) => { list[i].lane = l; }); for (const p of list) if (p.link && Math.abs(p.link.pad.lane - p.lane) !== 1) p.link = null;
  }

  /** 갈리는 짝은 다른 손에 둔다. 바로 앞뒤 젤리와 같은 줄에 겹치지 않는 쪽을 고른다 */
  const away = (p, prev, next) => { if (lanes === 2) return 1 - p.lane; const mid = (lanes - 1) / 2, left = p.lane < mid || (p.lane === mid && rand() < .5), side = Array.from({ length: lanes }, (_, l) => l).filter((l) => (left ? l > mid : l < mid)), near = (l) => [prev, next].filter((q) => q && q.lane === l && Math.abs(q.t - p.t) < .32).length, want = lanes - 1 - p.lane; return side.sort((a, b) => near(a) - near(b) || Math.abs(a - want) - Math.abs(b - want))[0]; };

  // 후렴에서는 마디의 첫 박에 떨어지는 글자가 두 줄 너비의 큰 젤리다. 크기로 강약을 읽고, 그 손의 아무 줄이나 치면 된다
  const heads = song.beats.filter((_, i) => i >= song.lead && (i - song.lead) % 4 === 0), loud = (p) => song.sections.find((s) => s.id === song.lines[p.line].sec).light >= 1 && heads.some((b) => Math.abs(b - p.t) < .075), pair = (l) => (lanes === 7 ? (l === 3 ? null : l < 3 ? 1 : 4) : l < 2 ? 0 : 2);

  // ── 노트로 적는다 ──
  const notes = [], groups = [], tiles = [], textOf = (at) => at.map((i) => syl[i].ko).join('');
  for (const [line, list] of byLine) {
    if (partOf[line] === 'recall') continue;
    if (partOf[line] === 'talk') { const span = Math.floor(lanes / 2); list.forEach((p, i) => { notes.push({ t: p.t, end: p.t, lane: i % 2 ? lanes - span : 0, span, text: textOf(p.at), label: p.at.map((k, j) => (j && syl[k].w !== syl[k - 1].w ? ' ' : '') + syl[k].ko).join(''), at: p.at, line, kind: 'tap', part: 'talk', shown: p.t - ahead, how: null, word: null }); }); continue; }
    list.forEach((p, i) => {
      const next = list[i + 1], end = sung(p, next), base = { t: p.t, end: p.t, lane: p.lane, span: 1, text: textOf(p.at), at: p.at, line, kind: 'tap', part: 'all', shown: p.t - ahead, how: null, word: null };
      if (!p.ask) { p.note = { ...base, kind: p.kind, ...(p.kind === 'gate' ? { lane: 0, span: lanes } : p.kind === 'hold' ? { end } : lanes > 2 && p.kind === 'tap' && !p.link && !(next?.link) && loud(p) && pair(p.lane) !== null ? { lane: pair(p.lane), span: 2, big: true } : {}) }; notes.push(p.note); return; }
      const g = groups.length, a = p.ask, wrongText = p.whole ? p.at.map((k) => (a.at.includes(k) ? a.wrong[a.at.indexOf(k)] : syl[k].ko)).join('') : a.wrong, other = away(p, list[i - 1], next), swap = rand() < .5;
      const right = { ...base, part: 'choose', group: g, right: true, how: a.how, word: a.word, lane: swap ? other : p.lane }, wrong = { ...base, part: 'choose', group: g, right: false, how: a.how, word: a.word, text: wrongText, lane: swap ? p.lane : other };
      groups.push({ notes: [right, wrong] }); notes.push(right, wrong);
    });
  }
  // ── 떼창: 때는 온 너비의 빈 젤리가 알려 주고, 글자는 손 밑의 젤리에 섞여 있다 ──
  const slots = lanes === 7 ? [1, 2, 4, 5] : Array.from({ length: lanes }, (_, l) => l);
  for (const [line, list] of byLine) {
    if (partOf[line] !== 'recall') continue;
    const calls = []; for (const p of list) { const prev = calls.at(-1); if (prev && p.t - prev.t < .26 && prev.at.length + p.at.length <= 3) prev.at = [...prev.at, ...p.at]; else calls.push({ t: p.t, at: [...p.at] }); }
    for (let i = 0; i < calls.length; i += slots.length) {
      let set = calls.slice(i, i + slots.length); const text = set.map((c) => textOf(c.at)), spare = calls.filter((c) => !set.includes(c)).map((c) => textOf(c.at)).filter((x) => !text.includes(x));
      while (text.length < slots.length) text.push(spare.length ? spare.splice(Math.floor(rand() * spare.length), 1)[0] : '');
      const order = text.map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); if (order.length > 1 && order.join('|') === text.join('|')) order.reverse();
      tiles.push({ from: i ? calls[i - 1].t + .10 : calls[0].t - 1.5, to: set.at(-1).t, text: order, lanes: slots });
      const w = (song.words ?? []).findIndex((x) => set.some((c) => c.at.some((k) => x.at?.includes(k)))), word_ = w < 0 ? null : w;
      for (const c of set) notes.push({ t: c.t, end: c.t, lane: 0, span: lanes, text: textOf(c.at), at: c.at, line, kind: 'call', part: 'recall', shown: c.t - ahead, how: 'make', word: song.words?.findIndex((x) => c.at.some((k) => x.at?.includes(k))) ?? word_, set: tiles.length - 1 });
    }
  }
  notes.sort((a, b) => a.t - b.t || (a.right === false) - (b.right === false)); notes.forEach((n, k) => { n.k = k; if (n.word === -1) n.word = null; });
  for (const p of pads) if (p.link && p.note && p.link.pad.note) { p.note.from = p.link.pad.note.k; p.note.jamo = p.link.jamo; p.note.said = p.link.said + p.note.text.slice(1); p.link.pad.note.next = p.note.k; }
  // 문을 여는 첫 글자 앞이 비면, 그 앞 마디부터 온 길을 「꾹」 누르고 있다가 첫 글자에 터뜨린다
  for (const n of notes) if (n.kind === 'gate') { const s = syl[n.at[0] - 1], free = s ? s.t + Math.min(s.dur, .3) + .1 : 0, b = song.beats.map((t, i) => [t, i]).filter(([t]) => t > free && t < n.t - .95 && t > n.t - 2.5), bar = b.find(([, i]) => (i - song.lead) % 4 === 0) ?? b[0]; if (bar) n.charge = bar[0]; for (const h of notes) if (h.kind === 'hold' && h.t < n.t && h.end > n.charge - .18) { h.end = n.charge - .18; if (h.end - h.t < beat) { h.kind = 'tap'; h.end = h.t; } } }      // 문을 누르기 전에 손이 비어야 한다
  const packed = groups.map((g) => ({ notes: g.notes.map((n) => n.k) }));
  const bars = song.beats.filter((_, i) => i >= song.lead && (i - song.lead) % 4 === 0);
  return {
    lanes, hand, word, ahead, notes, groups: packed, tiles, bars, syl, wordShare: .65,
    /** 아무거나 눌렀을 때 남는 몫이 없게 빼는 크기. 둘 가운데 하나면 1, 넷 가운데 하나면 1/3 */
    guess: (n) => (n.part === 'recall' ? 1 / Math.max(1, slots.length - 1) : 1),
    /** 지금 손 밑에 놓인 떼창 글자들 */
    tileAt: (t) => tiles.find((s) => t >= s.from && t <= s.to + .13) ?? null,
  };
}
