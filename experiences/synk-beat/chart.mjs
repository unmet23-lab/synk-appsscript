// 노랫말 한 곡을 손이 칠 젤리로 바꾼다. 손의 어려움(얼마나 촘촘한지)과 말의 어려움(무엇을 알아야 하는지)을 따로 고른다.
// 같은 곡, 같은 고름이면 글자가 오는 줄은 늘 같다. 고를 답이 놓이는 쪽만 판(seed)마다 다르다. 그래야 자리가 아니라 말을 외운다.

/** 손: 이보다 가까운 같은 낱말의 글자는 젤리 하나에 함께 담는다(초). hold보다 길게 부르는 글자는 긴 젤리가 된다(박) */
export const HANDS = { slow: { gap: .11, hold: 1.6 }, normal: { gap: .11, hold: 1.2 }, fast: { gap: .09, hold: 1.1 } };
/** 젤리 하나에 담는 글자의 수. 두 줄은 느긋하면 낱말을 통째로, 보통은 두 글자씩(일정|을, 만나|고자, 찬성|한다) 담고, 빠르면 한 글자씩 친다. 네 줄과 일곱 줄은 느긋할 때만 두 글자씩 담는다. 0이면 한 글자씩 */
const CHUNK = (lanes, hand) => (lanes === 2 ? { slow: 5, normal: 2, fast: 0 } : { slow: 2, normal: 0, fast: 0 })[hand];
/** 화면에 먼저 보이는 시간(초) */
export const AHEAD = { slow: 2.1, normal: 1.65, fast: 1.3 };
/** 고르거나 떠올릴 말은 그 줄을 적어도 이만큼(초) 읽은 뒤에 온다. 그럴 틈이 없는 자리는 묻지 않는다 */
export const READ = 1.2;
/** 종이 한 장이 넘어가는 시간(초) */
export const ROLL = .3;
/** 종이가 넘어가기 시작하거나(turn) 앞 종이의 아랫단이 걷히기 시작한 뒤(peel) 새 문장이 다 드러나기까지(초). 읽을 틈은 움직이기 시작한 때가 아니라 글이 보인 때부터 센다 */
export const BARE = { turn: .22, peel: .15 };

const seeded = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
/** 답이 놓일 자리를 판마다 새로 뽑는다. asks: 물음마다 { w 글자 수, room(앞의 자리들) 놓을 수 있는 자리 }, S: 자리의 수, show(자리들): 물음마다 자리에 놓이는 말들. 답: { at 자리들, board 놓이는 말들 }.
 * 넷에 둘씩 나눠 놓으면 나온 횟수만 세어도 다음 자리를 안다(2026-12-25). 그래서 물음마다 따로 뽑고, 말을 읽지 않고 자리만 보거나 글자를 그림으로만 보고 치는 손 가운데 하나라도 limit보다 많이 맞는 판은 버리고 다시 뽑는다. limit을 너무 낮추면 물음이 여덟뿐인 노래에서 늘 같은 차례만 남는다 */
function deal(rand, asks, S, limit, show = null) {
  const miss = 1 / Math.max(1, S - 1), all = asks.reduce((s, x) => s + x.w, 0) || 1; let best = null;
  for (let go = 0; go < 80; go += 1) {
    const at = [], ever = Array(S).fill(0), four = Array(S).fill(0), got = [];
    asks.forEach((x, k) => {
      const room = x.room?.(at), lane = room ? room[Math.floor(rand() * room.length)] : Math.floor(rand() * S);
      // 한 자리만, 차례로 돌며, 방금 답이 나온 자리와 그 양옆, 두 번 앞의 자리, 가장 많이 나온 자리, 덜 나온 자리(처음부터 세거나 넷마다 새로 세며)
      const a = at.at(-1) ?? 0, hands = [a, (a + 1) % S, (a + S - 1) % S, at.at(-2) ?? 0, ever.indexOf(Math.max(...ever))]; if (k % 4 === 0) four.fill(0);
      for (let l = 0; l < S; l += 1) hands.push(l, (k + l) % S); for (const n of [ever, four]) { const few = Math.min(...n); hands.push(n.indexOf(few), n.lastIndexOf(few)); }
      hands.forEach((h, j) => { got[j] = (got[j] ?? 0) + (h === lane ? x.w : -x.w * miss); }); ever[lane] += 1; four[lane] += 1; at.push(lane);
    });
    const lean = Math.max(...got) / all; if (best && lean >= best.worst) continue;
    // 긴 말만, 짧은 말만, 아까 답이던 말만, 처음 보는 말만 고르는 손. 그런 말이 여럿이면 그 가운데 아무거나 친다
    const board = show?.(at), seen = new Set(), pics = [0, 0, 0, 0]; board?.forEach((row, k) => { const size = row.map((s) => s.length), top = Math.max(...size), low = Math.min(...size); [row.filter((s) => s.length === top), row.filter((s) => s.length === low), row.filter((s) => seen.has(s)), row.filter((s) => !seen.has(s))].forEach((few, j) => { const list = few.length ? few : row, p = list.includes(row[at[k]]) ? 1 / list.length : 0; pics[j] += asks[k].w * (p - (1 - p) * miss); }); seen.add(row[at[k]]); });
    const worst = Math.max(lean, Math.max(...pics) / all); if (!best || worst < best.worst) best = { at, board, worst }; if (worst < limit) break;
  }
  return best;
}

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

/** 네 글자가 넘는 낱말은 젤리에 두 줄로 앉힌다. 띄어쓰기가 있으면 거기서, 없으면 가운데에서 나눈다 */
export const stack = (s) => { if (s.replace(/\s/g, '').length < 4) return s; if (s.includes(' ')) { const i = s.indexOf(' '); return `${s.slice(0, i)}\n${s.slice(i + 1)}`; } const m = Math.ceil(s.length / 2); return `${s.slice(0, m)}\n${s.slice(m)}`; };

export function chart(song, way = {}) { const skip = new Set(); for (;;) { const c = weave(song, way, skip), n = rushed(song, c); if (!n) return c; skip.add(n.ask.own); } }
/** 읽을 틈이 모자란 물음. 바로 앞의 물음이 그 틈을 잡아먹었으면 둘 가운데 더 어려운 쪽을 뺀다 */
function rushed(song, { notes, hand }) {
  const at = paging(song, notes), from = glance(notes, at, hand).seenAt, asks = notes.filter((n) => n.part === 'choose' && n.right);
  for (const n of asks) { if (n.t - from[n.line] >= READ - .001) continue; const prev = asks.findLast((x) => x.line === n.line - 1); return prev && prev.t + AFTER + BARE.peel > from[n.line] - .001 && prev.ask.lv > n.ask.lv ? prev : n; }
  return null;
}
function weave(song, { lanes = 4, hand = 'normal', word = 1, seed = 7, weak = [] } = {}, skip = new Set()) {
  const rand = seeded(7), coin = seeded(seed * 7919 + 13), beat = 60 / song.bpm, H = HANDS[hand], ahead = AHEAD[hand], chunk = CHUNK(lanes, hand);
  const syl = song.notes.map(([ko, t, dur, midi, line, w], i) => ({ i, ko, t, dur, midi, line, w }));
  const partOf = song.lines.map((l) => { if (l.talk) return 'talk'; const s = song.sections.find((x) => x.id === l.sec); return s.recall !== undefined && word >= s.recall && !l.easy ? 'recall' : 'all'; });
  // 갈리는 자리. 약한 말이 든 자리는 한 단계 먼저 나온다. 보고 치기(0)는 아무것도 묻지 않는다
  const weakSet = new Set(weak), asks = new Map();
  if (word > 0) for (const a of song.asks ?? []) { const lv = a.level - (weakSet.has(song.words[a.word]?.id) ? 1 : 0); if (word >= lv && partOf[syl[a.at[0]].line] !== 'recall' && !skip.has(a.at[0])) asks.set(a.at[0], { ...a, lv, own: a.at[0] }); }
  // 고를 글자에 같은 낱말의 글자가 0.18초 안으로 붙어 있으면 함께 담는다(정을|상을, 부른|부르). 고르자마자 다음 글자까지 치기는 어렵다. 두 줄은 아래에서 덩어리째 묻고, 빠른 손은 하나씩 다 친다
  if (!chunk && hand !== 'fast') for (const [head, a] of [...asks]) {
    const at = [...a.at], wrong = [...a.wrong], taken = new Set([...asks.values()].filter((x) => x !== a).flatMap((x) => x.at)), near = (i, j) => syl[i] && syl[j] && syl[i].line === syl[j].line && syl[i].w === syl[j].w && syl[j].t - syl[i].t < .18;
    if (near(at[0] - 1, at[0]) && !taken.has(at[0] - 1)) { at.unshift(at[0] - 1); wrong.unshift(syl[at[0]].ko); } if (at.length < 3 && near(at.at(-1), at.at(-1) + 1) && !taken.has(at.at(-1) + 1)) { at.push(at.at(-1) + 1); wrong.push(syl[at.at(-1)].ko); }
    if (at.length > a.at.length) { asks.delete(head); asks.set(at[0], { ...a, at, wrong: wrong.join('') }); }
  }

  // ── 글자를 젤리로 묶는다 ──
  // 보통 손에서 16분이 셋 넘게 잇달거나, 말하듯 0.1초보다 바짝 붙은 데가 있는 줄은 한 낱말의 두 글자를 한 젤리에 담는다(라면|라면|치즈, 반대|있습|니까). 빠른 손은 하나씩 다 친다
  const burst = syl.map(() => false); for (let i = 0, j; i < syl.length; i = j) { j = i + 1; while (j < syl.length && syl[j].line === syl[i].line && syl[j].t - syl[j - 1].t < .165) j += 1; if (j - i > 2 && hand === 'normal') burst.fill(true, i, j); }
  if (hand === 'normal') for (let i = 1; i < syl.length; i += 1) if (syl[i].line === syl[i - 1].line && syl[i].t - syl[i - 1].t < .10) for (const s of syl) if (s.line === syl[i].line) burst[s.i] = true;
  const pads = [];
  for (let i = 0; i < syl.length;) {
    const s = syl[i], ask = asks.get(i), prev = pads.at(-1);
    if (partOf[s.line] === 'talk') { for (const n of song.lines[s.line].talk.pads) { pads.push({ t: syl[i].t, at: Array.from({ length: n }, (_, k) => i + k), line: s.line }); i += n; } continue; }   // 말로 먼저 익히는 줄은 낱말 하나가 한 박이다
    if (chunk) {                                                          // 낱말이나 두 글자가 젤리 하나. 고를 글자가 들었으면 덩어리째 묻는다
      // 두 글자씩은 낱말의 첫 글자부터 맞춰 끊는다. 홀로 남은 글자가 앞이나 다음 낱말에 바짝 붙으면 앞 덩어리에 함께 담는다(일정을|비운, 좋아|한다고|말하)
      const same = (k) => k < syl.length && syl[k].line === s.line && syl[k].w === s.w, gap = (k) => (syl[k]?.line === s.line ? syl[k].t - syl[k - 1].t : 9), nth = (k) => { let n = 0; while (k - n > 0 && syl[k - n - 1].line === s.line && syl[k - n - 1].w === s.w) n += 1; return n; };
      let j = i + 1; if (chunk > 2) while (same(j) && j - i < chunk) j += 1;
      else { if (same(j) && gap(j) < .42 && (nth(j) % 2 || gap(j) < .18)) j += 1; if (same(j) && !same(j + 1) && gap(j) < .42 && (gap(j) < .18 || gap(j + 1) < .24)) j += 1; }
      const inner = syl.slice(i, j).find((x) => asks.has(x.i)), a = inner && asks.get(inner.i); if (a) j = Math.max(j, a.at.at(-1) + 1);
      const at = Array.from({ length: j - i }, (_, k) => i + k), near = prev && prev.line === s.line && !prev.ask && s.t - prev.t < (chunk > 2 ? .42 : .24) && prev.at.length + at.length <= 5;
      if (a) pads.push({ t: s.t, at, line: s.line, ask: a, whole: true }); else if (near) prev.at.push(...at); else pads.push({ t: s.t, at, line: s.line });
      i = j; continue;
    }
    if (ask) { pads.push({ t: s.t, at: [...ask.at], line: s.line, ask }); i += ask.at.length; continue; }
    const last = prev && syl[prev.at.at(-1)], joins = prev && !prev.ask && prev.line === s.line && (burst[i] ? last.w === s.w && prev.at.length < 2 : last.w === s.w && s.t - prev.t < H.gap - .004 && prev.at.length < 2);
    if (joins) prev.at.push(i); else pads.push({ t: s.t, at: [i], line: s.line });
    i += 1;
  }
  // 노래의 마지막 글자에 밴드가 내려치는 곡은 그 글자 하나를 온 너비로 따로 친다
  if (song.finale !== undefined) { const p = pads.at(-1); if (p.at.length > 1 && p.at.at(-1) === song.finale) { p.at.pop(); pads.push({ t: syl[song.finale].t, at: [song.finale], line: p.line }); } }

  // ── 줄을 나눈다. 가락이 오르면 오른쪽으로, 빠르게 이어지면 두 손이 번갈아 ──
  const sung = (p, next) => { const e = syl[p.at.at(-1)], end = e.t + e.dur; return next ? Math.min(end, next.t - .1) : end; }, gates = new Set([...song.sections.filter((s) => s.gate).map((s) => pads.find((p) => song.lines[p.line].sec === s.id)), ...pads.filter((p) => song.gates?.includes(p.at[0]))]);
  // 고르는 짝은 늘 길의 한가운데에 나란히 온다. 자리가 정해져 있으면 가운데로 오는 잘록한 젤리가 둘 중 하나라는 것을 한 번에 안다
  const duo = lanes === 2 ? [0, 1] : lanes === 4 ? [1, 2] : [2, 4], aside = (p, l, gap) => (lanes > 2 && p.ask && l >= duo[0] && l <= duo[1] ? (gap < .24 ? 6 : gap < .32 ? 1.2 : 0) : 0) /* 짝이 덮는 줄에는 바로 앞뒤의 글자를 되도록 두지 않는다. 일곱 줄에서는 허리 밑의 가운데 줄도 비운다 */;
  const place = (list) => {
    const N = lanes, pitch = list.map((p) => { const m = p.at.map((i) => syl[i].midi).filter((x) => x !== null && x !== undefined); return m.length ? m[0] : null; });
    const known = pitch.filter((x) => x !== null), lo = Math.min(...known), hi = Math.max(...known, lo + 4), want = pitch.map((m, i) => ((m ?? pitch[i - 1] ?? (lo + hi) / 2) - lo) / (hi - lo) * (N - 1));
    const side = (l) => (l < N / 2 ? 0 : 1); let row = Array.from({ length: N }, (_, l) => ({ c: Math.abs(l - want[0]) * .5 + (list[0].ask && !duo.includes(l) ? 99 : 0), path: [l] }));
    for (let i = 1; i < list.length; i += 1) {
      const gap = list[i].t - list[i - 1].t, up = (pitch[i] ?? 0) - (pitch[i - 1] ?? 0);
      row = Array.from({ length: N }, (_, l) => {
        let top = null;
        for (const r of row) {
          const q = r.path.at(-1), qq = r.path.at(-2); let c = r.c + Math.abs(l - want[i]) * .42 + (list[i].ask && !duo.includes(l) ? 99 : 0) + aside(list[i - 1], l, gap) + aside(list[i], q, gap);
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
      const prev = list[i - 1]; p.kind = p.ask ? 'ask' : gates.has(p) ? 'gate' : sung(p, list[i + 1]) - syl[p.at.at(-1)].t >= H.hold * beat ? 'hold' : 'tap'; if (lanes === 2 || !prev || partOf[line] === 'recall' || p.kind === 'ask' || prev.kind !== 'tap' || p.t - prev.t > .62) return;
      const a = syl[prev.at.at(-1)], b = syl[p.at[0]], over = a.w === b.w ? carry(a.ko, b.ko) : null; if (over) p.link = { ...over, pad: prev };
    });
    place(list).forEach((l, i) => { list[i].lane = l; }); for (const p of list) if (p.link && Math.abs(p.link.pad.lane - p.lane) !== 1) p.link = null;
  }

  /** 갈리는 짝은 다른 손에 둔다 */
  const away = (p) => lanes - 1 - p.lane;

  // 후렴에서는 마디의 첫 박에 떨어지는 글자가 두 줄 너비의 큰 젤리다. 크기로 강약을 읽고, 그 손의 아무 줄이나 치면 된다. 두 줄로 칠 때는 첫 박과 셋째 박이 온 너비다(쿵 짝 쿵 짝). 좌우로만 번갈아 치면 후렴이 와도 손이 하는 일이 같다
  const heads = song.beats.filter((_, i) => i >= song.lead && (i - song.lead) % (lanes === 2 ? 2 : 4) === 0), loud = (p) => song.sections.find((s) => s.id === song.lines[p.line].sec).light >= 1 && heads.some((b) => Math.abs(b - p.t) < .075), pair = (l) => (lanes === 2 ? 0 : lanes === 7 ? (l === 3 ? null : l < 3 ? 1 : 4) : l < 2 ? 0 : 2);

  // ── 노트로 적는다 ──
  const pairs = pads.filter((p) => p.ask && partOf[p.line] !== 'recall'); deal(coin, pairs.map((p) => ({ w: p.at.length })), 2, .4).at.forEach((side, i) => { pairs[i].side = side; });      // 고르는 짝에서 답이 왼쪽(0)인지 오른쪽(1)인지
  const notes = [], groups = [], tiles = [], textOf = (at) => at.map((i) => syl[i].ko).join(''), spaced = (at) => at.map((k, j) => (j && syl[k].w !== syl[at[j - 1]].w ? ' ' : '') + syl[k].ko).join('');
  const plain = (p, next, line) => {
    const end = sung(p, next); p.note = { t: p.t, end: p.t, lane: p.lane, span: 1, text: textOf(p.at), ...(syl[p.at[0]].w !== syl[p.at.at(-1)].w ? { label: spaced(p.at) } : {}), at: p.at, line, part: 'all', shown: p.t - ahead, how: null, word: null, kind: p.kind,
      ...(p.kind === 'gate' ? { lane: 0, span: lanes } : p.kind === 'hold' ? { end, tail: Math.min(syl[p.at.at(-1)].t, end - .1) } : p.at[0] === song.finale ? { lane: 0, span: lanes, big: true, finale: true } : p.kind === 'tap' && !p.link && !(next?.link) && loud(p) && pair(p.lane) !== null ? { lane: pair(p.lane), span: 2, big: true } : {}) };
    notes.push(p.note);
  };
  for (const [line, list] of byLine) {
    if (partOf[line] === 'recall') continue;
    if (partOf[line] === 'talk') { const clap = !!song.lines[line].talk.clap, span = clap ? lanes : Math.floor(lanes / 2); list.forEach((p, i) => { notes.push({ t: p.t, end: p.t, lane: !clap && i % 2 ? lanes - span : 0, span, ...(clap ? { clap } : {}), text: textOf(p.at), label: spaced(p.at), at: p.at, line, kind: 'tap', part: 'talk', shown: p.t - ahead, how: null, word: null }); }); continue; }
    list.forEach((p, i) => {
      const next = list[i + 1]; if (!p.ask) { plain(p, next, line); return; }
      const base = { t: p.t, end: p.t, lane: p.lane, span: 1, text: textOf(p.at), ...(syl[p.at[0]].w !== syl[p.at.at(-1)].w ? { label: spaced(p.at) } : {}), at: p.at, line, kind: 'tap', part: 'all', shown: p.t - ahead, how: null, word: null };
      const g = groups.length, a = p.ask, wrongText = p.whole ? p.at.map((k) => (a.at.includes(k) ? a.wrong[a.at.indexOf(k)] : syl[k].ko)).join('') : a.wrong, sides = [p.lane, away(p)].sort((x, y) => x - y), at = p.side;
      const right = { ...base, part: 'choose', group: g, right: true, how: a.how, word: a.word, lane: sides[at], ask: { own: a.own, lv: a.lv } }, wrong = { ...base, part: 'choose', group: g, right: false, how: a.how, word: a.word, text: wrongText, lane: sides[1 - at] };
      groups.push({ notes: [right, wrong] }); notes.push(right, wrong);
    });
  }
  // ── 떼창: 때는 온 너비의 빈 젤리가 알려 주고, 말은 손 밑의 젤리에 섞여 있다. 낱말의 첫 박에서 말을 떠올려 고르면, 그 말의 남은 글자가 살아나 이어 치며 부른다 ──
  // 글자마다 고르게 하면 0.2초 만에 다른 젤리를 찾아야 해서 사람 손으로는 못 친다(2026-12-25)
  const slots = lanes === 7 ? [1, 2, 4, 5] : Array.from({ length: lanes }, (_, l) => l);
  const called = [...byLine].filter(([line]) => partOf[line] === 'recall').map(([line, list]) => {
    const calls = [], shouts = new Map(), after = list.findIndex((p) => gates.has(p)), open = after < 0 ? null : syl[list[after].at[0]].w; list.forEach((p, i) => {
      if (open !== null && syl[p.at[0]].w > open) { const w = syl[p.at[0]].w; shouts.set(w, [...(shouts.get(w) ?? []), ...p.at]); return; }      // 문을 연 줄은 남은 말도 온 너비로 내어 준다. 터뜨리자마자 고르라고 하면 읽을 틈이 없다
      const prev = calls.at(-1), door = gates.has(p), end = sung(p, list[i + 1]), long = p.kind === 'hold' ? { kind: 'hold', end, tail: Math.min(syl[p.at.at(-1)].t, end - .1) } : null;
      if (!prev || door || (syl[p.at[0]].w !== prev.w && p.t - prev.t >= .42)) { const drawl = long && !door && p.at.length > 1 && long.tail - p.t >= .28; /* 끝을 길게 끄는 말은 고른 뒤에 마지막 글자를 누르고 있는다 */ calls.push({ t: p.t, at: drawl ? p.at.slice(0, -1) : [...p.at], w: syl[p.at.at(-1)].w, rest: drawl ? [{ t: long.tail, at: [p.at.at(-1)], long }] : [], door }); return; }
      const near = prev.rest.at(-1) ?? prev, back = near === prev ? null : prev.rest.at(-2) ?? prev, w = syl[p.at[0]].w; prev.w = syl[p.at.at(-1)].w; if (p.t - near.t >= .2) prev.rest.push({ t: p.t, at: [...p.at], long });
      else if (back && syl[near.at[0]].w !== w && syl[back.at.at(-1)].w === syl[near.at[0]].w) { back.at.push(...near.at); Object.assign(near, { t: p.t, at: [...p.at], long }); }      // 낱말 사이를 넘어 담으면 없는 말이 된다(이밝). 앞 글자를 제 낱말로 돌려보낸다(날이|밝|는)
      else { near.at.push(...p.at); if (near !== prev) near.long = long; }
    });
    for (const c of calls) { c.all = [...c.at, ...c.rest.flatMap((r) => r.at)]; c.text = spaced(c.all); }
    // 문으로 여는 말은 고르지 않는다. 「꾹」 모았다가 그 말을 통째로 터뜨린다
    for (const c of calls) if (c.door) notes.push({ t: c.t, end: c.t, lane: 0, span: lanes, text: textOf(c.all), ...(c.text !== textOf(c.all) ? { label: c.text } : {}), at: c.all, line, kind: 'gate', part: 'all', shown: c.t - ahead, how: null, word: null });
    for (const at of shouts.values()) notes.push({ t: pads.find((p) => p.at.includes(at[0])).t, end: pads.find((p) => p.at.includes(at[0])).t, lane: 0, span: lanes, text: textOf(at), at, line, kind: 'tap', part: 'all', shown: 0, how: null, word: null });
    return [line, calls.filter((c) => !c.door)];
  });
  const given = notes.filter((n) => n.right !== false).map((n) => n.t);      // 고르지 않고 그대로 치는 글자의 때. 고를 말은 그 글자를 다 친 뒤에 떠올라 치는 자리를 가리지 않는다
  // 젤리마다 그 자리에서 다음에 불릴 말이 적혀 있고, 답이 나온 젤리만 새 말로 바뀐다. 이미 읽어 둔 말 가운데 있으면 그것을, 없으면 새로 뜬 것을 치면 된다.
  // 이어 부를 말들을 한꺼번에 띄워 두고 차례로 지워 갔더니, 마지막 말은 몰라도 맞힐 수 있었다(2026-12-25)
  const calls = called.flatMap(([line, list]) => list.map((c, i) => ({ ...c, line, prev: list[i - 1] ?? null }))), said = calls.map((c) => c.text);
  // 다음 말을 부르기 직전까지 남은 글자가 오면, 그 줄에 새로 뜰 말이 가려 읽을 틈이 없다(2026-12-25). 다음 말의 0.36초 안쪽에 오는 글자는 앞 글자에 함께 담고, 끌던 음도 그 앞에서 놓는다
  calls.forEach((c, k) => {
    const next = calls[k + 1]; if (!next) return; const until = next.t - .36; c.at = [...c.at]; c.rest = c.rest.map((r) => ({ ...r, at: [...r.at] }));
    while (c.rest.length && c.rest.at(-1).t > until) { const r = c.rest.pop(); (c.rest.at(-1) ?? c).at.push(...r.at); if (c.rest.length) c.rest.at(-1).long = null; }
    const last = c.rest.at(-1); if (last?.long && last.long.end > until) last.long = until - last.t < beat ? null : { ...last.long, end: until, tail: Math.min(last.long.tail, until - .1) };
  });
  // 더 불릴 말이 없는 자리에도 끝까지 말을 하나씩 둔다. 떼창에서 이미 부른 말과 다른 줄에만 나온 말을 섞는다. 한쪽만 쓰면 「아까 나온 말」이나 「처음 보는 말」을 지워 가며 맞힐 수 있다
  const all_ = new Map(); for (const s of syl) if (!song.lines[s.line].talk) all_.set(`${s.line}.${s.w}`, (all_.get(`${s.line}.${s.w}`) ?? '') + s.ko); const kinds = [[...new Set(said)], [...new Set(all_.values())].filter((x) => x.length > 1 && x.length < 5 && !said.some((y) => y.split(' ').includes(x)))];
  const show = (at) => { const used = [], spare = slots.map((_, l) => { const out = new Set([...said.slice(Math.max(0, at.lastIndexOf(l))), ...used]), pool = (coin() < .5 ? kinds : [...kinds].reverse()).map((list) => list.filter((x) => !out.has(x))).find((list) => list.length) ?? ['']; used.push(pool[Math.floor(coin() * pool.length)]); return used.at(-1); }); return calls.map((_, k) => slots.map((_, l) => said[at.indexOf(l, k)] ?? spare[l])); };
  // 같은 말이 두 젤리에 함께 뜨지 않게, 되풀이되는 말은 앞서 불린 자리나 그사이에 비워진 자리에만 놓는다. 바로 이어 되풀이하는 말(알아요, 알아요)은 그 자리에 다시 뜬다
  const { board } = deal(coin, calls.map((c, k) => { const was = k ? said.lastIndexOf(said[k], k - 1) : -1; return { w: c.at.length, room: was < 0 ? null : (at) => [...new Set(at.slice(was))] }; }), slots.length, .28, show);
  calls.forEach((c, k) => {
    tiles.push({ from: c.prev ? c.prev.t + .10 : Math.max(c.t - 1.5, ...given.filter((t) => t < c.t).map((t) => t + .10)), to: c.t, text: board[k], lanes: slots, after: !!c.prev });
    const lead = { t: c.t, end: c.t, lane: 0, span: lanes, text: c.text, at: c.at, line: c.line, kind: 'call', part: 'recall', shown: c.t - ahead, how: 'make', word: (song.words ?? []).findIndex((x) => c.all.some((i) => x.at?.includes(i))), set: k }; notes.push(lead);
    for (const r of c.rest) notes.push({ t: r.t, end: r.t, lane: 0, span: lanes, text: textOf(r.at), at: r.at, line: c.line, kind: 'tap', part: 'all', shown: r.t - ahead, how: null, word: null, lead, ...r.long });
  });
  notes.sort((a, b) => a.t - b.t || (a.right === false) - (b.right === false)); notes.forEach((n, k) => { n.k = k; if (n.word === -1) n.word = null; }); for (const n of notes) if (n.lead) { n.follow = n.lead.k; delete n.lead; }
  for (const p of pads) if (p.link && p.note && p.link.pad.note) { p.note.from = p.link.pad.note.k; p.note.jamo = p.link.jamo; p.note.said = p.link.said + p.note.text.slice(1); p.link.pad.note.next = p.note.k; }
  // 문을 여는 첫 글자 앞이 비면, 그 앞 마디부터 온 길을 「꾹」 누르고 있다가 첫 글자에 터뜨린다
  const trim = (h, end) => { if (h.end <= end) return; if (end - h.t < beat) { h.kind = 'tap'; h.end = h.t; delete h.tail; } else { h.end = end; h.tail = Math.min(h.tail, end - .1); } };
  const free = (until) => { for (const h of notes) if (h.kind === 'hold' && h.t < until) trim(h, until - .18); };      // 문을 누르거나 떼창 젤리가 떠오르기 전에 손이 비어야 한다
  for (const s of tiles) free(s.from); for (const n of notes) if (n.big) free(n.t + .06);      // 넓은 젤리가 누르고 있는 긴 젤리 위로 겹쳐 오지 않게 한다
  for (const n of notes) if (n.kind === 'gate') { const s = syl[n.at[0] - 1], done = s ? s.t + Math.min(s.dur, .3) + .1 : 0, b = song.beats.map((t, i) => [t, i]).filter(([t]) => t > done && t < n.t - .95 && t > n.t - 2.5), bar = b.find(([, i]) => (i - song.lead) % 4 === 0) ?? b[0]; if (bar) { n.charge = bar[0]; free(n.charge); } if (s?.line === n.line) n.arm = (n.charge ?? n.t) - .30; /* 줄 가운데의 문은 앞말을 다 부른 뒤에야 불을 끈다 */ }
  for (const h of notes) if (h.kind === 'hold') { const next = notes.find((n) => n.t > h.t && n.lane < h.lane + h.span && h.lane < n.lane + n.span); if (next) trim(h, next.t - .1); }      // 노랫말의 줄이 바뀌어도 같은 자리의 다음 글자를 칠 손은 비어 있어야 한다
  const packed = groups.map((g) => ({ notes: g.notes.map((n) => n.k) }));
  const bars = song.beats.filter((_, i) => i >= song.lead && (i - song.lead) % 4 === 0);
  return {
    lanes, hand, word, ahead, notes, groups: packed, tiles, bars, syl, wordShare: .65,
    /** 아무거나 눌렀을 때 남는 몫이 없게 빼는 크기. 둘 가운데 하나면 1, 넷 가운데 하나면 1/3 */
    guess: (n) => (n.part === 'recall' ? 1 / Math.max(1, slots.length - 1) : 1),
    /** 그때쯤 손 밑에 놓이는 떼창의 말. 아직 답하지 않은 말까지 헤아려 고르는 것은 judge.mjs의 calling이다 */
    tileAt: (t) => tiles.find((s) => t >= s.from && t <= s.to + .13) ?? null,
  };
}

/** 종이가 넘어가는 셈. lineAt: 줄마다 처음과 끝, turnAt: 그 줄의 종이로 넘어가는 때(긴 젤리를 누르고 있으면 뗄 때까지 기다린다. 다음 줄이 곧 오면 그 앞에서 넘어간다), again: 노래에서 이미 부른 줄인지 */
export function paging(song, notes = []) {
  const lineAt = song.lines.map((l, li) => { const ids = song.notes.flatMap((n, i) => (n[4] === li ? [i] : [])), own = ids.map((i) => song.notes[i]); return { from: l.talk?.at ?? own[0][1], to: own.at(-1)[1] + own.at(-1)[2], last: own.at(-1)[1], first: own[0][1], ids }; });
  const turnAt = lineAt.map((l, i) => { const p = lineAt[i - 1], held = notes.filter((n) => n.kind === 'hold' && n.line === i - 1).map((n) => n.end + .06); if (!p) return -9; const late = Math.max(p.last + .17, l.from - .26); return song.lines[i].talk?.clap ? late /* 박수의 종이는 앞말을 다 누리고 나서 넘어온다 */ : Math.min(Math.max(p.last + .42, ...held), late); }), again = song.lines.map((l, li) => !l.talk && song.lines.slice(0, li).some((x) => x.ko === l.ko && !x.talk));
  return { lineAt, turnAt, again };
}
/** 물음에 답한 뒤 다음 줄을 보이기까지의 틈(초) */
const AFTER = .12;
/** 다음 줄을 앞 종이에서 미리 보이는 길. 종이는 앞 줄을 다 부르고서야 넘어가니, 줄의 첫 낱말을 물으면 문장을 읽을 틈이 0.1초뿐이었다(2026-12-26에 재니 「알아요」의 물음 아홉 가운데 일곱).
 * 고를 말로 시작하는 줄은 젤리가 떠오를 때 앞 종이의 아랫단을 한 단 걷어 그 문장과 뜻을 먼저 보인다(peekAt: 걷히는 때, 걷지 않으면 Infinity). 떼창은 앞말을 부르는 동안에도 다음 뜻이 있어야 하니 앞 종이에 다음 줄의 뜻을 나란히 적어 둔다(beside). seenAt: 그 줄의 글이 다 드러난 때 */
export function glance(notes, { turnAt }, hand) {
  const asks = turnAt.map(() => []), peekAt = turnAt.map(() => Infinity), beside = turnAt.map(() => false), seenAt = turnAt.map((t) => t + BARE.turn); for (const n of notes) if (n.part === 'recall' || (n.part === 'choose' && n.right)) asks[n.line].push(n);
  asks.forEach((list, li) => {
    if (!li || !list.length || list[0].t - seenAt[li] >= READ) return; const ready = turnAt[li - 1] + ROLL; if (list[0].part === 'recall') { beside[li] = true; seenAt[li] = ready; return; }
    const from = Math.max(ready, list[0].t - Math.max(AHEAD[hand], AHEAD.normal), Math.min(turnAt[li - 1] + .95, list[0].t - READ - BARE.peel - .05) /* 앞 줄의 뜻을 읽을 틈도 되도록 남긴다 */, ...asks[li - 1].map((n) => n.t + AFTER)); if (from + BARE.peel < seenAt[li] - .05) { peekAt[li] = from; seenAt[li] = from + BARE.peel; }
  });
  return { peekAt, beside, seenAt };
}
/** 앱에서 이미 배운 말(known)로 된 줄인지. 고를 것이 있는 줄은 고를 말로, 모두 치는 줄은 그 줄에 든 말 모두로 본다 */
export const learnt = (song, notes, known = []) => { const has = new Set(known), knows = (w) => has.has(song.words[w]?.id); return song.lines.map((l, li) => { const ask = notes.filter((n) => n.line === li && n.right && n.word !== null).map((n) => n.word), mine = ask.length ? ask : l.has ?? []; return mine.length > 0 && mine.every(knows); }); };
/** 다시 만난 줄의 뜻이 드러나는 때. 고를 글자를 다 고르고 줄의 반이 지난 뒤다. 답하기 전에 드러내면 제힘으로 맞혀도 도움받은 답이 된다. 고르자마자 종이가 넘어가거나 아랫단이 걷히는 줄은 읽을 틈이 없으니 저절로는 드러내지 않는다(Infinity) */
export const tellAt = (notes, { lineAt, turnAt, peekAt = [] }, li) => { const l = lineAt[li], turn = Math.min(turnAt[li + 1] ?? l.last + 1, peekAt[li + 1] ?? Infinity), asks = notes.filter((n) => n.line === li && n.part === 'choose').map((n) => n.t + .12), soon = Math.max(l.first, ...asks); return asks.length && turn - soon < .9 ? Infinity : Math.max(soon, Math.min(turn - 1, (l.first + l.last) / 2)); };
/** 가수가 물러나 있는 때(떼창). 앞말이 다 불리면 물러나고, 떼창의 마지막 글자가 그치거나 모두 치는 글자가 다시 오면 돌아온다. ramp는 물러나는 데 걸리는 시간이다 */
export function solos(song, notes) {
  const out = [], end = (n) => { const x = song.notes[n.at.at(-1)]; return x[1] + x[2]; }; let prev = null, open = false;
  for (const n of notes) {
    if (n.right === false || n.part === 'talk') continue; const mine = n.part === 'recall' || n.follow !== undefined;
    if (mine && open) out.at(-1).to = end(n) + .05;
    else if (mine) { const from = Math.max(n.t - .30, Math.min(n.t - .03, prev ? end(prev) : 0)); out.push({ from, to: end(n) + .05, ramp: Math.min(.12, n.t - from) }); }
    else if (open) out.at(-1).to = Math.min(out.at(-1).to, n.t - .02);
    open = mine; prev = n;
  }
  return out;
}
