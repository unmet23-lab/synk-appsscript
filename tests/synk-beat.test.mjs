// 리듬 게임 SYNK 비트의 셈: 노랫말이 악보가 되고, 말을 알아야 노래가 다 불리고, 결과가 앱과의 약속을 지킨다. 화면과 소리는 열지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carry, chart, HANDS, learnt, paging, tellAt } from '../experiences/synk-beat/chart.mjs';
import { breakRows } from '../experiences/synk-beat/game.mjs';
import { createRun, inkOf, refill, result, WINDOWS } from '../experiences/synk-beat/judge.mjs';
import { compose } from '../experiences/synk-beat/poster.mjs';
import { simulate } from '../experiences/synk-beat/qa/robot.mjs';
import { say } from '../experiences/synk-beat/words.mjs';
import { check, checkResult } from '../experiences/synk-games/deck.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../experiences/synk-beat/songs/${p}`, import.meta.url), 'utf8'));
const songs = read('index.json').map((s) => ({ ...s, song: read(`${s.id}/song.json`), own: read(`${s.id}/deck.json`) }));
const ways = [2, 4, 7].flatMap((lanes) => Object.keys(HANDS).flatMap((hand) => [0, 1, 2].map((word) => ({ lanes, hand, word }))));
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

test('받침은 뒤에 오는 홀소리로 넘어가고, 넘어가지 않는 것은 그대로다', () => {
  const said = (w) => carry(w[0], w[1])?.said ?? null;
  assert.deepEqual(['문을', '돌아', '없어', '읽어', '앉아', '같이', '있어', '많이'].map(said), ['늘', '라', '써', '거', '자', '치', '써', '니']);
  assert.deepEqual(['방에', '좋은', '가을', '문도'].map(said), [null, null, null, null]);
  assert.equal(carry('읽', '어').left, '일');
});

for (const { id, song, own, decks } of songs) {
  test(`${id}: 노래의 글자와 박이 차례대로고 묶음이 약속한 꼴이다`, () => {
    assert.deepEqual(check(own), []);
    song.notes.forEach((n, i) => { assert.match(n[0], /^[가-힣]$/, `${i}번째 글자`); assert.ok(n[2] > 0, `${i}번째 글자의 길이`); if (i) { assert.ok(n[1] > song.notes[i - 1][1], `${i}번째 글자 ${n[0]}의 때가 앞 글자보다 이르다`); assert.ok(n[4] >= song.notes[i - 1][4], `${i}번째 글자의 줄`); } });
    assert.ok(song.end <= song.seconds); for (const [i, b] of song.beats.entries()) if (i) assert.ok(b - song.beats[i - 1] > .3 && b - song.beats[i - 1] < .9, `${i}번째 박의 길이`);
    for (const l of song.lines) for (const lang of ['en', 'mn']) assert.ok(l[lang]?.trim(), `뜻이 ${lang}로 없는 줄: ${l.ko}`);
    for (const a of song.asks) { assert.equal([...a.wrong].length, a.at.length, `갈리는 글자 수 ${a.wrong}`); assert.notEqual(a.wrong, a.at.map((i) => song.notes[i][0]).join('')); assert.ok(song.words[a.word], '갈리는 자리의 말'); }
    const ids = new Set(own.items.map((x) => x.id)); for (const w of song.words) assert.ok(ids.has(w.id), `${w.id}가 묶음에 없다`);
  });

  test(`${id}: 어떤 고름에서도 모든 글자가 한 번씩만 불리고 손이 엉키지 않는다`, () => {
    for (const way of ways) {
      const c = chart(song, way), name = JSON.stringify(way), sung = c.notes.filter((n) => n.right !== false).flatMap((n) => n.at).sort((a, b) => a - b);
      assert.deepEqual(sung, song.notes.map((_, i) => i), name);
      const last = new Array(way.lanes).fill(null);
      for (const n of c.notes) {
        assert.ok(n.lane >= 0 && n.lane + n.span <= way.lanes, name); if (n.part === 'recall') continue;
        for (let l = n.lane; l < n.lane + n.span; l += 1) { if (last[l]) assert.ok(n.t - last[l].t > .085, `${name} ${last[l].text}와 ${n.text}가 한 줄에 겹친다`); last[l] = n; }
        if (n.from !== undefined) { const a = c.notes[n.from]; assert.equal(a.next, n.k); assert.equal(Math.abs(a.lane - n.lane), 1, `${a.text}에서 ${n.text}로 미끄러지는 줄이 옆이 아니다`); }
      }
      for (const g of c.groups) { const [a, b] = g.notes.map((k) => c.notes[k]); assert.notEqual(a.lane, b.lane, name); assert.notEqual(a.text, b.text, name); assert.equal(a.t, b.t); }
      for (const n of c.notes) if (n.part === 'recall') assert.ok(c.tileAt(n.t)?.text.includes(n.text), `${n.text}가 손 밑에 없다`);
    }
  });

  test(`${id}: 말을 모르는 로봇과 마구 두드리는 로봇은 아는 로봇의 절반을 넘지 못한다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) {
      const play = (o) => average(Array.from({ length: 24 }, (_, k) => { const c = chart(song, { ...way, seed: k + 1 }); return simulate(c, createRun(c), { ...o, seed: k * 97 + 5 }).full; }));
      const know = play({}), blind = play({ know: 0 }), mash = play({ mash: true }), name = JSON.stringify(way); assert.ok(know > .95, `${name} 아는 로봇 ${know}`); assert.ok(blind < know / 2, `${name} 모르는 로봇 ${blind}`); assert.ok(mash < know / 2, `${name} 마구 두드리는 로봇 ${mash}`);
    }
  });

  test(`${id}: 끝나면 약속한 꼴의 결과를 돌려준다`, () => {
    const c = chart(song, { lanes: 4 }), run = createRun(c); simulate(c, run, { know: .5, seed: 3 }); const r = result(run, song, c, own, 168.4);
    assert.deepEqual(checkResult(r, own), []); assert.equal(r.seconds, 168); assert.ok(r.items.length > 0); const first = r.items.filter((x) => x.first).map((x) => x.id); assert.equal(new Set(first).size, first.length);
    const heard = new Set(c.notes.filter((n) => n.right).map((n) => song.words[n.word].id)); for (const w of heard) assert.ok(r.items.some((x) => x.id === w), `${w}가 결과에 없다`);
  });

  test(`${id}: 뜻을 보고 답한 것은 도움으로 적고, 떠올린 말은 도움으로 치지 않는다`, () => {
    const play = (seen) => { const c = chart(song, { lanes: 2 }), run = createRun(c, { seen }); simulate(c, run, { sd: 0, late: 0 }); return result(run, song, c, own, 100).items; }, plain = play(() => false), helped = play(() => true);
    assert.equal(plain.length, helped.length); assert.ok(plain.every((x) => x.right)); assert.deepEqual(new Set(plain.filter((x) => x.first).map((x) => x.id)), new Set(plain.map((x) => x.id)));
    assert.ok(helped.some((x) => x.how !== 'make')); for (const x of helped) if (x.how !== 'make') assert.equal(x.first, false, `${x.id} ${x.how}`);
  });

  test(`${id}: 이미 배운 말로 된 줄만 뜻을 미룬다`, () => {
    const ids = own.items.map((x) => x.id), { notes } = chart(song, { lanes: 2 }), asks = (li) => notes.filter((n) => n.line === li && n.right && n.word !== null).map((n) => n.word), none = learnt(song, notes, []), all = learnt(song, notes, ids);
    assert.equal(none.length, song.lines.length); assert.ok(none.every((x) => x === false)); song.lines.forEach((l, li) => assert.equal(all[li], asks(li).length > 0 || !!l.has?.length, l.ko)); assert.ok(all.some(Boolean));
    for (const l of song.lines) for (const w of l.has ?? []) assert.ok(song.words[w], `${l.ko}: 없는 말 ${w}`);
    song.words.forEach((w, k) => { for (const i of w.at) assert.ok(song.lines[song.notes[i][4]].has.includes(k), `「${song.lines[song.notes[i][4]].ko}」에 ${w.ko}가 적혀 있지 않다`); });
    song.lines.forEach((l, li) => { const mine = asks(li); if (!mine.length) return; const some = learnt(song, notes, ids.filter((x) => x !== song.words[mine[0]].id)); assert.equal(some[li], false, `「${l.ko}」는 아직 모르는 말을 묻는다`); });
    for (const x of own.items) assert.equal(x.in, undefined, `${x.ko}: 짓는 데만 쓰는 값이 묶음에 샜다`);
  });

  test(`${id}: 노랫말 한 장은 글자마다 한 칸으로 남아 다음 판에서 채운 빈자리를 셀 수 있다`, () => {
    const sung = song.notes.filter((n) => !song.lines[n[4]].talk).length, play = (o) => { const c = chart(song, { lanes: 2 }), run = createRun(c); if (o) simulate(c, run, o); else run.advance(1e4); return result(run, song, c, own, 100).keep; };
    const empty = play(null), full = play({ sd: 0, late: 0 }), part = play({ sd: 0, late: 0, miss: .3 }); for (const k of [empty, full, part]) { assert.equal(k.song, id); assert.match(k.ink, /^[0-3x]+$/); assert.equal(k.ink.length, sung); }
    assert.match(empty.ink, /^0+$/); assert.match(full.ink, /^3+$/); const gaps = [...part.ink].filter((x) => x === '0').length; assert.ok(gaps > sung * .1 && gaps < sung * .6);
    assert.deepEqual(refill(part, full), { was: gaps, now: gaps }); assert.deepEqual(refill(part, part), { was: gaps, now: 0 }); assert.deepEqual(refill(empty, part), { was: sung, now: sung - gaps });
    for (const last of [null, undefined, {}, full, { ...part, song: '다른 노래' }, { ...part, ink: part.ink.slice(1) }]) assert.equal(refill(last, full), null);      // 지난번이 없거나, 빈자리가 없거나, 노래가 바뀌었으면 견주지 않는다
  });
}

for (const { id, song, own, decks } of songs) {
  test(`${id}: 후렴의 말은 노래보다 먼저 말로 들리고, 점수와 결과와 노랫말 한 장에는 세지 않는다`, () => {
    const said = song.lines.map((l, i) => [l, i]).filter(([l]) => l.talk && !l.talk.clap), bare = (s) => s.replace(/\s/g, ''); assert.ok(said.length, '말로 먼저 들려주는 줄이 없다');
    for (const [l, i] of said) {
      const own_ = song.notes.filter((n) => n[4] === i), later = song.lines.findIndex((x, k) => k > i && !x.talk && bare(x.ko).includes(bare(l.ko)));
      assert.ok(later > 0, `「${l.ko}」가 뒤에 노래로 나오지 않는다`); assert.equal(own_.map((n) => n[0]).join(''), bare(l.ko)); assert.equal(l.talk.heard.length, own_.length);
      assert.ok(l.talk.at < l.talk.end && l.talk.end < own_[0][1] + .35, `「${l.ko}」를 다 듣기 전에 친다`);
    }
    const c = chart(song, { lanes: 4 }), talk = c.notes.filter((n) => n.part === 'talk' && !n.clap), run = createRun(c); assert.ok(talk.length >= said.length * 2 && talk.length <= said.length * 4, `따라 치는 젤리 ${talk.length}`);
    const first = song.notes.find((n) => !song.lines[n[4]].talk && n[4] > said[0][1])[1]; for (const n of talk.filter((x) => x.t < first)) { run.advance(n.t - .01); run.press(n.lane, n.t); run.release?.(n.lane, n.t + .1); } const r = result(run, song, c, own, 20); assert.deepEqual(r.items, []); assert.equal(r.keep.full, 0);
  });

  test(`${id}: 두 줄은 손을 따라 낱말, 두 글자, 한 글자로 촘촘해지고, 긴 젤리는 길게 부르는 글자에만 쓴다`, () => {
    const [slow, normal, fast] = ['slow', 'normal', 'fast'].map((hand) => chart(song, { lanes: 2, hand }).notes.filter((n) => n.right !== false && n.part !== 'talk')); assert.ok(slow.length < normal.length && normal.length < fast.length, `${slow.length}, ${normal.length}, ${fast.length}`);
    const two = average(normal.map((n) => n.at.length)); assert.ok(two > 1.3 && two < 2.3, `보통의 젤리 하나에 담긴 글자 ${two}`); assert.ok(average(fast.map((n) => n.at.length)) < 1.2);
    for (const way of ways) {
      const c = chart(song, way), name = JSON.stringify(way), long = c.notes.filter((n) => n.kind === 'hold'); assert.ok(long.length <= c.notes.length / 8, `${name} 긴 젤리 ${long.length} / ${c.notes.length}`);
      const doors = [...c.notes.filter((n) => n.charge).map((n) => n.charge), ...c.tiles.map((s) => s.from)]; for (const h of long) for (const d of doors) if (h.t < d) assert.ok(h.end < d - .17, `${name} 「${h.text}」를 누르는 손이 ${d}초까지 비지 않는다`);
    }
  });

  test(`${id}: 떼창은 낱말마다 한 번 고르고, 맞히면 남은 글자를 어느 줄로나 이어 치고, 틀리면 남은 글자도 불리지 않는다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) {
      const c = chart(song, way), name = JSON.stringify(way), calls = c.notes.filter((n) => n.part === 'recall'); assert.ok(calls.length, name);
      for (const s of c.tiles) { const said = s.text.filter(Boolean); assert.ok(said.length > 1 && new Set(said).size === said.length, `${name} 떼창 젤리 ${s.text}`); }
      calls.forEach((n, i) => { if (i) assert.ok(n.t - calls[i - 1].t >= .42, `${name} ${calls[i - 1].text}와 ${n.text}를 고르는 사이가 짧다`); });
      const lead = calls.find((n) => c.notes.some((m) => m.follow === n.k)); if (!lead) continue; const rest = c.notes.filter((m) => m.follow === lead.k);
      const go = (letter) => { const run = createRun(c); run.advance(lead.t - .01); run.press(0, lead.t, letter); const got = rest.map((m) => run.press(way.lanes - 1, m.t).type); run.advance(rest.at(-1).t + 1); return [got, rest.flatMap((m) => m.at.map((i) => run.sung.get(i).ink > 0))]; };
      const [hit, sung] = go(lead.text), [none, mute] = go('다른 말'); assert.ok(hit.every((x) => x === 'hit') && sung.every(Boolean), `${name} ${lead.text}: ${hit}`); assert.ok(none.every((x) => x === 'empty') && !mute.some(Boolean), `${name} ${lead.text}를 틀렸는데 남은 글자가 불린다`);
    }
  });

  test(`${id}: 치는 때는 박과 목소리의 한가운데라 어느 쪽에 맞춰 쳐도 가장 좋은 판정에 든다`, () => {
    const { notes } = read(`${id}/timing.json`), half = notes.map((n) => Math.abs(n.off) / 2); assert.ok(Math.max(...half) < WINDOWS.normal[0], `가장 먼 글자 ${Math.max(...half)}`); assert.ok(half.filter((x) => x <= .02).length > notes.length * .95, `20ms 안의 글자 ${half.filter((x) => x <= .02).length} / ${notes.length}`);
  });

  test(`${id}: 이 노래를 트는 묶음에는 노래의 배울 말이 모두 들어 있다`, () => {
    for (const d of decks) { const deck = JSON.parse(readFileSync(new URL(`../experiences/synk-games/decks/${d}.json`, import.meta.url), 'utf8')), ids = new Set(deck.items.map((x) => x.id)); assert.equal(deck.id, d); for (const w of song.words) assert.ok(ids.has(w.id), `${d}에 ${w.id}가 없다`); }
  });

  test(`${id}: 종이는 뜻마디에서만 줄을 나눈다`, () => {
    // 세로 종이(뜻을 적을 때, 적지 않을 때)와 가로 종이의 글 놓을 자리
    for (const l of song.lines) { const words = l.ko.split(' ').map((w) => [...w]); if (l.cut) for (const [i, k] of l.cut.entries()) assert.ok(k > (l.cut[i - 1] ?? 0) && k < words.length, `${l.ko}의 마디 ${l.cut}`); for (const [W, H] of [[1037, 773], [1037, 884], [2166, 514]]) { const rows = breakRows(words, W, H, l.cut); let k = 0; for (const r of rows.slice(0, -1)) { let n = r.length; while (n > 0) { n -= words[k].length; k += 1; } assert.equal(n, 0); if (l.cut) assert.ok(l.cut.includes(k), `「${l.ko}」를 ${k}째 낱말 앞에서 나눴다`); } } }
  });

  test(`${id}: 다시 만난 줄의 뜻은 고른 뒤에 드러나고, 읽을 틈이 남는다`, () => {
    for (const way of ways) { const { notes } = chart(song, way), at = paging(song, notes); at.again.forEach((yes, li) => { if (!yes) return; const tell = tellAt(notes, at, li), turn = at.turnAt[li + 1] ?? song.end, first = at.lineAt[li].first; assert.ok(turn - tell >= Math.min(.999, turn - first - .001), `${song.lines[li].ko}: ${(turn - tell).toFixed(2)}초`); assert.ok(tell >= first); }); }
  });

  test(`${id}: 긴 젤리를 누르고 있는 동안에는 종이가 넘어가지 않고, 다음 줄의 첫 글자보다 먼저 넘어간다`, () => {
    for (const way of ways) { const { notes } = chart(song, way), { lineAt, turnAt } = paging(song, notes); for (const n of notes) if (n.kind === 'hold' && lineAt[n.line + 1]) assert.ok(turnAt[n.line + 1] >= Math.min(n.end, lineAt[n.line + 1].from - .27), `${JSON.stringify(way)} ${n.text}: ${n.end.toFixed(2)}까지 누르는데 ${turnAt[n.line + 1].toFixed(2)}에 넘어간다`); for (let i = 1; i < turnAt.length; i += 1) assert.ok(turnAt[i] > lineAt[i - 1].last && turnAt[i] < lineAt[i].first, `${song.lines[i].ko}의 종이`); }
  });

  test(`${id}: 후렴의 센박은 넓은 젤리라 어느 손으로나 칠 수 있고, 긴 젤리나 고르는 자리와 겹치지 않는다`, () => {
    for (const way of ways) { const { notes } = chart(song, way), big = notes.filter((n) => n.big && !n.finale), name = JSON.stringify(way); assert.ok(big.length >= 4, `${name} ${big.length}`); for (const n of big) { assert.equal(n.span, 2); assert.equal((song.sections.find((s) => s.id === song.lines[n.line].sec).light ?? 0) >= 1, true); for (const m of notes) if (m !== n && Math.abs(m.t - n.t) < 6) assert.ok(!(m.kind === 'hold' && m.t < n.t && m.end > n.t - .05) && Math.abs(m.t - n.t) > .05, `${name} ${n.text}와 ${m.text}`); } }
  });

  test(`${id}: 긴 음은 누른 만큼만 차오르고, 일찍 떼어도 부른 글자로 센다`, () => {
    const c = chart(song, { lanes: 4 }), n = c.notes.find((x) => x.kind === 'hold' && x.part === 'all'), go = (off) => { const run = createRun(c); run.advance(n.t - .01); run.press(n.lane, n.t); if (off !== null) run.release(n.lane, off); run.advance(n.end + .01); return run; };
    const i = n.at.at(-1), half = go((n.tail + n.end) / 2), all = go(null); assert.ok(Math.abs(half.sung.get(i).held - .5) < .01); assert.equal(all.sung.get(i).held, 1); assert.equal(go(n.end - .02).sung.get(i).held, 1); assert.equal(half.score().letters, all.score().letters); assert.equal(half.score().full, all.score().full);
  });

  test(`${id}: 손이 오래 노는 자리가 없다`, () => {
    // 치거나, 누르고 있거나, 내가 부른 말이 아직 불리고 있거나, 말로 먼저 듣고 있는 때를 뺀 나머지가 4.5초를 넘지 않는다. 첫 글자도 그 안에 온다
    for (const way of ways) { const { notes } = chart(song, way), busy = [...notes.map((n) => { const s = song.notes[n.at.at(-1)]; return [n.charge ?? n.t, Math.max(n.end, s[1] + s[2])]; }), ...song.lines.filter((l) => l.talk).map((l) => [l.talk.at, l.talk.end])].sort((a, b) => a[0] - b[0]); let free = 0; for (const [from, to] of busy) { assert.ok(from - free < 4.5, `${JSON.stringify(way)} ${free.toFixed(2)}초부터 ${from.toFixed(2)}초까지 할 일이 없다`); free = Math.max(free, to); } }
  });

  test(`${id}: 「꾹」 문은 누르고 있을 틈이 있고, 그 사이에 다른 것을 치지 않으며, 줄 가운데의 문은 앞말을 다 부른 뒤에 불을 끈다`, () => {
    for (const way of ways) {
      const { notes, tiles } = chart(song, way), name = JSON.stringify(way), doors = notes.filter((n) => n.kind === 'gate'); assert.equal(doors.length, song.sections.filter((s) => s.gate).length + (song.gates?.length ?? 0), name);
      for (const g of doors) {
        assert.equal(g.span, way.lanes); if (!g.charge) { const last = notes.filter((n) => n.t < g.t).at(-1); assert.ok(last.kind === 'hold' && g.t - last.end < .25, `${name} 「${g.text}」 문을 누를 틈이 없는데 앞말 「${last.text}」를 누르던 손도 아니다`); continue; }      // 앞말이 문턱까지 이어지면 그 말을 누르던 손이 그대로 터뜨린다
        assert.ok(g.t - g.charge >= .95, `${name} 「${g.text}」 문을 누를 틈 ${(g.t - g.charge).toFixed(2)}초`);
        for (const n of notes) if (n !== g) assert.ok(n.t < g.charge ? n.end < g.charge : n.t > g.t, `${name} 문을 누르는 동안 「${n.text}」를 친다`);
        for (const s of tiles) assert.ok(s.to < g.charge || s.from >= g.t, `${name} 문을 누르는 자리에 고를 말이 떠 있다`);
        const before = notes.filter((n) => n.line === g.line && n.t < g.t); if (before.length) assert.ok(g.arm > Math.max(...before.map((n) => n.t)), `${name} 앞말을 부르기 전에 불이 꺼진다`);
      }
    }
  });

  if (song.lines.some((l) => l.talk?.clap)) test(`${id}: 박수는 온 너비로 치고, 점수와 결과와 노랫말 한 장에는 세지 않는다`, () => {
    const sung = song.notes.filter((n) => !song.lines[n[4]].talk).length;
    for (const way of ways) {
      const c = chart(song, way), claps = c.notes.filter((n) => n.clap), name = JSON.stringify(way); assert.ok(claps.length >= 5, name); for (const n of claps) { assert.equal(n.span, way.lanes); assert.equal(n.text, '짝'); assert.ok(song.beats.some((b, i) => Math.abs(n.t - b) < .02 || Math.abs(n.t - (b + (song.beats[i + 1] ?? b)) / 2) < .02), `${name} ${n.t}초의 박수가 박에서 벗어났다`); }
      const go = (hit) => { const run = createRun(c); for (const n of claps) { run.advance(n.t - .01); if (hit) assert.equal(run.press(0, n.t).type, 'hit'); } return run.score(); }, on = go(true), off = go(false); assert.equal(on.letters, 0); assert.equal(on.full, off.full); assert.equal(on.all, sung);
    }
  });

  if (song.finale !== undefined) test(`${id}: 마지막 글자는 밴드가 내려치는 자리에서 온 너비로 따로 친다`, () => {
    assert.equal(song.finale, song.notes.length - 1); for (const way of ways) { const { notes } = chart(song, way), n = notes.at(-1); assert.ok(n.finale && n.big, JSON.stringify(way)); assert.equal(n.span, way.lanes); assert.deepEqual(n.at, [song.finale]); assert.equal(n.t, notes.reduce((a, b) => Math.max(a, b.t), 0)); }
  });
}

test('놓친 글자는 빈자리로, 잘못 고른 글자는 그 글자로 남는다', () => {
  const { song } = songs[0], c = chart(song, { lanes: 4 }), run = createRun(c), pick = c.notes.find((n) => n.right), wrong = c.notes[c.groups[pick.group].notes.find((k) => k !== pick.k)];
  run.advance(pick.t - .01); assert.equal(run.sung.get(0).ink, 0); const e = run.press(wrong.lane, wrong.t); assert.equal(e.type, 'wrong'); assert.equal(run.sung.get(pick.at[0]).wrong, wrong.text[0]);
});

test('잘못 고른 글자는 x로 남고, 다음 판에서 채울 빈자리로 센다', () => {
  const { song, own } = songs[0], c = chart(song, { lanes: 4 }), run = createRun(c), pick = c.notes.find((n) => n.right), wrong = c.notes[c.groups[pick.group].notes.find((k) => k !== pick.k)]; run.advance(pick.t - .01); run.press(wrong.lane, wrong.t);
  const keep = result(run, song, c, own, 9).keep, at = song.notes.slice(0, pick.at[0]).filter((n) => !song.lines[n[4]].talk).length; assert.equal(keep.ink[at], 'x'); assert.equal(inkOf(run, song), keep.ink); assert.equal(refill(keep, { ...keep, ink: '3'.repeat(keep.ink.length) }).was, keep.ink.length);
});

test('SYNK LEVEL이 「긴급회의」로 묻는다고 적어 둔 아홉 말을 골라 치기와 외워 치기의 어떤 고름에서도 모두 묻는다', () => {
  // 앱의 lib/game.mjs가 이 아홉을 두고 하루 공부에 노래를 넣는다. 노래나 갈리는 자리를 바꿔 하나라도 빠지면 앱의 셈이 어긋난다
  const { song } = songs.find((s) => s.id === 'meeting'), need = ['w05', 'w06', 'w07', 'w10', 'w13', 'g01', 'g02', 'g03', 'g04'].map((x) => `u13.${x}`);
  for (const way of ways.filter((w) => w.word > 0)) { const heard = new Set(chart(song, way).notes.filter((n) => n.word !== null && ((n.part === 'choose' && n.right) || n.part === 'recall')).map((n) => song.words[n.word]?.id)); assert.deepEqual(need.filter((x) => !heard.has(x)), [], JSON.stringify(way)); }
});

test('판정의 폭은 보통이 42, 83, 125밀리초고 처음은 두 배다', () => {
  assert.deepEqual(WINDOWS.normal, [.042, .083, .125]); assert.deepEqual(WINDOWS.slow, [.084, .166, .25]);
  const { song } = songs[0], grade = (late) => { const c = chart(song, { lanes: 4 }), run = createRun(c), n = c.notes.find((x) => x.kind === 'tap' && x.k > 3); run.advance(n.t - .126); return run.press(n.lane, n.t + late); };
  assert.deepEqual([0, .06, -.06, .11].map((x) => grade(x).grade), [0, 1, 1, 2]); assert.ok(grade(-.06).late < 0);
});

test('화면 글은 세 말에 모두 있다', () => {
  const keys = Object.keys(say('ko')).sort(); for (const l of ['en', 'mn']) { assert.deepEqual(Object.keys(say(l)).filter((k) => k !== 'mean').sort(), keys, l); for (const k of keys) assert.ok(typeof say(l)[k] === 'function' ? say(l)[k](3, 4).includes('3') : say(l)[k].trim(), `${l} ${k}`); }
  // 딱, 빨라, 늦어의 뜻은 한국어를 배우는 화면에만 붙는다
  assert.equal(say('ko').mean, undefined); for (const l of ['en', 'mn']) assert.equal(say(l).mean.filter((x) => x.trim()).length, 3, l);
  for (const l of ['ko', 'en', 'mn']) assert.equal(new Set([2, 4, 7].map((n) => say(l).lanes(n)).filter(Boolean)).size, 3, l);
});

test('노랫말 한 장은 부를 글자를 한 번씩 종이 안에 앉히고, 크기를 몇 단으로만 쓰며, 후렴을 더 크게 짠다', () => {
  for (const { id, song } of songs) {
    const box = { x: 60, y: 330, w: 960, h: 1480 }, out = compose(song, box), sung = song.notes.map((n, i) => i).filter((i) => !song.lines[song.notes[i][4]].talk), rows = new Map(); for (const g of out) rows.set(g.y, [...(rows.get(g.y) ?? []), g]);
    assert.equal(out.map((g) => g.i).sort((a, b) => a - b).join(), sung.join(), `${id}: 빠지거나 겹친 글자`);
    for (const g of out) assert.ok(g.x - g.size * .46 >= box.x - 3 && g.x + g.size * .46 <= box.x + box.w + 3 && g.y - g.size / 2 >= box.y - 1 && g.y + g.size / 2 <= box.y + box.h + 1, `${id}: 「${g.ch}」이 종이를 벗어난다`);
    const sizes = [...new Set(out.map((g) => g.size.toFixed(2)))].map(Number), light = (g) => (song.sections.find((s) => s.id === song.lines[song.notes[g.i][4]].sec)?.light ?? 0) >= 1, mean = (big) => average(out.filter((g) => light(g) === big).map((g) => g.size));
    assert.ok(sizes.length <= 9, `${id}: 크기가 ${sizes.length}단`); assert.ok(Math.min(...sizes) >= 24, `${id}: 가장 작은 글자 ${Math.min(...sizes)}`); assert.ok(mean(true) > mean(false) * 1.2, `${id}: 후렴 ${mean(true).toFixed(0)} 나머지 ${mean(false).toFixed(0)}`);
    const full = [...rows.values()].filter((r) => Math.abs(r[0].x - r[0].size * .4525 - box.x) < 3 && Math.abs(r.at(-1).x + r.at(-1).size * .4525 - box.x - box.w) < 6); assert.ok(full.length >= rows.size - 4, `${id}: 너비를 채운 행 ${full.length}/${rows.size}`);
  }
});
