// 친 때와 줄을 보고 판정한다. 화면도 소리도 모르는 셈뿐이라 로봇과 시험이 그대로 돌린다. 시각은 모두 노래의 초다.

/** 딱, 좋아, 스침의 폭(초). 처음은 두 배로 넓고 빠른 손은 절반이다 */
export const WINDOWS = { slow: [.084, .166, .25], normal: [.042, .083, .125], fast: [.021, .042, .083] };
export const INK = [1, .8, .55];

/** 길게 부르는 글자가 지금 어디까지 찼는지. 젤리에 글자가 둘이면 마지막 글자가 불릴 때부터 센다 */
export const poured = (n, t) => Math.min(1, Math.max(0, (t - n.tail) / (n.end - n.tail)));

/** seen(n): 그 물음의 뜻이 답하기 전부터 보이고 있었는지. 떼창은 뜻을 보고 말을 떠올리는 일이라 도움으로 치지 않는다 */
export function createRun(chart, { width = 'normal', seen = () => false } = {}) {
  const win = WINDOWS[width], { notes } = chart, done = new Array(notes.length).fill(null), held = new Map(), sung = new Map(), asked = [];
  let head = 0, streak = 0, best = 0, wide = null;
  const reach = win[2], covers = (n, lane) => lane >= n.lane && lane < n.lane + n.span;
  const settle = (k, what) => { done[k] = what; const g = notes[k].group; if (g !== undefined) for (const j of chart.groups[g].notes) done[j] ??= { type: 'gone' }; };
  /** 떼창에서 말을 못 고르면 그 말의 남은 글자도 불리지 않는다. 아직 고르지 않은 말의 남은 글자도 칠 수 없다 */
  const lost = (n) => n.follow !== undefined && done[n.follow]?.type !== 'hit';
  /** 글자마다 잉크를 남긴다. 잘못 고른 글자는 그 글자가 옅게 찍힌다(bad). 떼창에서 틀린 말은 글자 수가 달라 찍을 자리가 없으니 빈자리로 둔다 */
  const print = (n, ink, wrong = null) => { n.at.forEach((i, j) => sung.set(i, wrong === null ? { ink, wrong: null } : n.part === 'recall' || !wrong[j] ? { ink: 0, wrong: null, bad: true } : { ink, wrong: wrong[j], bad: true })); };
  /** 그 말을 물을 때 이 줄에 놓인 말. 아무 말도 놓이지 않은 줄이면 null */
  const tileOf = (n, lane) => { const s = chart.tiles[n.set]; return s.text[s.lanes.indexOf(lane)] || null; };
  /** 지금 손 밑에 놓일 떼창의 말. 아직 답할 수 있는 말이면 그 말이고, 답했거나 때가 지났으면 다음 말이다. 화면에 뜬 젤리와 판정이 늘 같은 말을 본다 */
  function calling(t) {
    let pick = null;
    for (let k = head; k < notes.length; k += 1) {
      const n = notes[k]; if (n.part !== 'recall' || done[k] || t > n.t + reach) continue;
      if (pick) return Math.abs(t - n.t) < t - pick.t ? n : pick; if (t - n.t <= win[1]) return n; pick = n;
    }
    return pick;
  }
  const answer = (n, right, t) => { if (n.part === 'choose' || n.part === 'recall') asked.push({ word: n.word, at: n.at, right, how: n.how, helped: n.part === 'choose' && !!seen(n), ms: Math.max(0, Math.round((t - n.shown) * 1000)) }); };

  /** 줄을 눌렀다. 떼창에서 고른 말은 그 말을 물을 때 이 줄에 놓인 말이다(letter로 따로 알려 줄 수도 있다). 답: { type: 'hit'|'wrong'|'empty', k, grade, late(초, 빠르면 음수) } */
  function press(lane, t, letter = null) {
    // 넓은 젤리를 두 엄지로 함께 누르면 둘째 손가락도 그 젤리의 것이다. 다음 글자를 미리 친 것으로 세지 않는다
    if (wide && t >= wide.t && t - wide.t < .06 && lane !== wide.lane && covers(wide.n, lane)) return { type: 'empty', lane, double: true };
    let pick = -1;
    for (let k = head; k < notes.length && notes[k].t <= t + reach; k += 1) {
      const n = notes[k]; if (done[k] || t > n.t + reach || !covers(n, lane) || lost(n)) continue;      // 못 고른 말의 남은 글자는 길에 없으니 손을 받지 않는다. 받으면 다음 말의 답을 가로챈다
      if (pick < 0) { pick = k; continue; }
      if (n.kind === 'call' && notes[pick].follow !== undefined) continue;      // 앞 말의 남은 글자가 이 줄에 있는 동안에는 다음 말이 여기에 아직 떠오르지 않았다. 늦은 손은 그 글자의 것이다
      if (Math.abs(t - notes[pick].t) > win[1] && Math.abs(t - n.t) < Math.abs(t - notes[pick].t)) pick = k;
    }
    if (pick < 0) return { type: 'empty', lane };
    const n = notes[pick], late = t - n.t, off = Math.abs(late), grade = off <= win[0] ? 0 : off <= win[1] ? 1 : 2;
    const call = n.part === 'recall', said = call ? letter ?? tileOf(n, lane) : n.text; if (call && !said) return { type: 'empty', lane };
    const right = call ? said === n.text : n.right !== false; wide = n.span > 1 ? { n, lane, t } : null;
    if (!right) {
      settle(pick, { type: 'wrong' }); print(n, INK[2] * .7, said); answer(n, false, t); streak = 0;
      return { type: 'wrong', k: pick, lane, late, text: said };
    }
    settle(pick, { type: 'hit', grade, late, lane }); print(n, INK[grade]); answer(n, true, t); streak += 1; best = Math.max(best, streak);
    if (n.kind === 'hold') { held.set(lane, pick); sung.get(n.at.at(-1)).held = 0; }                 // held: 길게 부르는 마지막 글자를 어디까지 눌렀는지(0에서 1). 종이의 글자가 그만큼 차오른다. 점수에는 넣지 않는다
    return { type: 'hit', k: pick, lane, grade, late, streak };
  }
  /** 손을 뗐다. 긴 음을 일찍 놓으면 거기까지만 불리고, 글자도 거기까지만 찬다 */
  function release(lane, t) {
    if (!held.has(lane)) return null;
    const k = held.get(lane), n = notes[k], whole = t >= n.end - reach * 1.2; held.delete(lane); sung.get(n.at.at(-1)).held = whole ? 1 : poured(n, t);
    return { type: whole ? 'held' : 'dropped', k, lane };
  }
  /** 때가 지나간 노트를 정리한다 */
  function advance(t) {
    const out = [];
    for (let k = head; k < notes.length && notes[k].t < t - reach; k += 1) {
      if (done[k]) continue;
      const n = notes[k], g = n.group; if (n.right === false && g !== undefined) { const mate = chart.groups[g].notes.find((j) => notes[j].right !== false); if (!done[mate]) continue; }
      if (lost(n)) { settle(k, { type: 'gone' }); print(n, 0); continue; }
      settle(k, { type: 'miss' }); print(n, 0); answer(n, false, t); streak = 0; out.push({ type: 'miss', k, lane: n.lane });
    }
    while (head < notes.length && done[head]) head += 1;
    for (const [lane, k] of held) if (t >= notes[k].end) { held.delete(lane); sung.get(notes[k].at.at(-1)).held = 1; out.push({ type: 'held', k, lane, full: true }); }
    return out;
  }
  /** 부른 만큼. 모두 치는 자리는 손의 몫이고, 고르고 떠올린 자리는 말의 몫이다. 아무거나 누른 몫은 빼서 남지 않게 한다. 말로 먼저 익히는 줄은 세지 않는다 */
  function score() {
    let hand = 0, handAll = 0, word = 0, wordAll = 0, letters = 0;
    for (const n of notes) {
      if (n.right === false || n.part === 'talk') continue;
      for (const i of n.at) { const s = sung.get(i), ink = !s ? 0 : s.bad ? -chart.guess(n) : s.ink; if (ink > 0) letters += 1; if (n.part === 'all') { hand += Math.max(0, ink); handAll += 1; } else { word += ink; wordAll += 1; } }
    }
    const share = wordAll ? chart.wordShare : 0, h = handAll ? hand / handAll : 1, w = wordAll ? Math.max(0, word / wordAll) : 0;
    return { full: h * (1 - share) + w * share, hand: h, word: wordAll ? w : null, letters, all: handAll + wordAll, best };
  }
  return { press, release, advance, calling, score, done, sung, asked, held, get streak() { return streak; }, get head() { return head; }, get over() { return head >= notes.length; } };
}

/** 앱에 돌려줄 결과. 말을 몰랐다면 할 수 없었던 순간만 담는다. first는 이 판의 첫 답이면서 뜻을 보지 않고 답한 것이다 */
export function result(run, song, chart, deck, seconds) {
  const known = new Set(deck.items.map((x) => x.id)), first = new Set(), items = [];
  for (const a of run.asked) {
    const id = song.words?.[a.word]?.id; if (!id || !known.has(id)) continue;
    items.push({ id, right: a.right, first: !first.has(id) && !a.helped, how: a.how, ms: a.ms }); first.add(id);
  }
  return { game: 'beat', deck: deck.id, seconds: Math.max(1, Math.round(seconds)), items, keep: { kind: 'poster', full: Math.round(run.score().full * 100) / 100, song: song.id, ink: inkOf(run, song) } };
}
/** 노랫말 한 장을 글자마다 한 칸으로 줄인다. 0은 빈자리, 1에서 3은 잉크의 짙기, x는 잘못 고른 글자다. 말로 먼저 익힌 줄과 박수는 뺀다 */
export const inkOf = (run, song) => song.notes.map((n, i) => { if (song.lines[n[4]].talk) return ''; const s = run.sung.get(i); return !s?.ink ? '0' : s.wrong ? 'x' : s.ink > .9 ? '3' : s.ink > .7 ? '2' : '1'; }).join('');
/** 지난번 한 장에서 비었던 자리(was)와 이번에 채운 자리(now). 다른 노래였거나 빈자리가 없었으면 null */
export function refill(last, keep) {
  if (!last?.ink || last.song !== keep.song || last.ink.length !== keep.ink.length) return null; const gap = (c) => c === '0' || c === 'x', at = [...last.ink].flatMap((c, i) => (gap(c) ? [i] : []));
  return at.length ? { was: at.length, now: at.filter((i) => !gap(keep.ink[i])).length } : null;
}
