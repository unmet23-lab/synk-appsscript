// 리듬 게임 SYNK 비트의 셈: 노랫말이 악보가 되고, 말을 알아야 노래가 다 불리고, 결과가 앱과의 약속을 지킨다. 화면과 소리는 열지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { make } from '../experiences/synk-beat/build/song.mjs';
import { BARE, carry, chart, glance, HANDS, learnt, paging, READ, ROLL, solos, tellAt } from '../experiences/synk-beat/chart.mjs';
import { fit, GAP, project, SQUARE } from '../experiences/synk-beat/camera.mjs';
import { breakRows } from '../experiences/synk-beat/game.mjs';
import { createRun, inkOf, refill, result, WINDOWS } from '../experiences/synk-beat/judge.mjs';
import { compose } from '../experiences/synk-beat/poster.mjs';
import { simulate } from '../experiences/synk-beat/qa/robot.mjs';
import { say } from '../experiences/synk-beat/words.mjs';
import { check, checkResult } from '../experiences/synk-games/deck.mjs';

const text = (p) => readFileSync(new URL(`../experiences/synk-beat/songs/${p}`, import.meta.url), 'utf8'), read = (p) => JSON.parse(text(p));
const songs = read('index.json').map((s) => ({ ...s, song: read(`${s.id}/song.json`), own: read(`${s.id}/deck.json`) }));
const ways = [2, 4, 7].flatMap((lanes) => Object.keys(HANDS).flatMap((hand) => [0, 1, 2].map((word) => ({ lanes, hand, word }))));
/** 곡 폴더의 재료. build/song.mjs가 이것으로 song.json과 deck.json을 짓는다 */
const stuff = (id) => ({ src: read(`${id}/song.src.json`), time: read(`${id}/timing.json`), talk: read(`${id}/talk.json`), audio: read(`${id}/audio.json`), lyrics: text(`${id}/lyrics.txt`) });
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;
/** 곡과 고름마다 악보 하나. 시험들이 돌려 쓴다 */
const charts = new Map(), once = (song, way) => { const key = song.id + JSON.stringify(way); if (!charts.has(key)) charts.set(key, chart(song, way)); return charts.get(key); };

test('받침은 뒤에 오는 홀소리로 넘어가고, 넘어가지 않는 것은 그대로다', () => {
  const said = (w) => carry(w[0], w[1])?.said ?? null;
  assert.deepEqual(['문을', '돌아', '없어', '읽어', '앉아', '같이', '있어', '많이'].map(said), ['늘', '라', '써', '거', '자', '치', '써', '니']);
  assert.deepEqual(['방에', '좋은', '가을', '문도'].map(said), [null, null, null, null]);
  assert.equal(carry('읽', '어').left, '일');
});

test('노래 셋이 모두 있고, 저마다 앱의 제 묶음에 이어져 있다', () => {
  // 목록에서 한 곡이 빠지면 아래 시험은 그 곡을 조용히 건너뛴다
  assert.deepEqual(Object.fromEntries(songs.map((s) => [s.id, s.decks])), { green: [], arayo: ['hangul-w1'], meeting: ['level-u13'] }); for (const s of songs) { assert.equal(s.song.id, s.id); assert.equal(s.own.id, s.id); assert.deepEqual(s.title, s.song.title); }
});

test('재료가 어긋나면 악보를 짓지 않고 까닭을 말한다', () => {
  const broken = {
    '줄의 몽골어 뜻이 없다': ['meeting', ({ src }) => { delete src.lines[5].mn; }, /5번 줄.*mn/], '말소리의 영어 뜻이 빈 글이다': ['meeting', ({ src }) => { src.talk[0].en = ' '; }, /말소리.*en/], '배울 말의 몽골어 뜻이 없다': ['meeting', ({ src }) => { delete src.words[1].mean.mn; }, /u13\.w02: 뜻이 mn/],
    '노랫말을 고치고 다시 재지 않았다': ['green', (x) => { x.lyrics = x.lyrics.replace('세탁소', '빨래방'); }, /lyrics\.txt/], '잰 글자가 노랫말과 다르다': ['meeting', ({ time }) => { time.notes[0].ko = '콩'; }, /0번 글자/], '잰 때가 거꾸로다': ['meeting', ({ time }) => { time.notes[1].t = time.notes[0].t - .2; }, /늦지 않다/], '길이가 없는 글자가 있다': ['arayo', ({ time }) => { time.notes[2].dur = 0; }, /길이가 없다/],
    '없는 구간 앞에 말소리를 놓았다': ['meeting', ({ src }) => { src.talk[0].before = 'vers1'; }, /없는 구간/], '구간의 설명이 빠졌다': ['meeting', ({ src }) => { src.sections = src.sections.filter((s) => s.id !== 'pre1'); }, /구간 「pre1」/], '말소리의 말을 고치고 다시 굽지 않았다': ['meeting', ({ talk }) => { talk[0].words[0] = '살짝'; }, /구운 말/], '말소리를 적고 굽지 않았다': ['arayo', ({ talk }) => { talk.pop(); }, /talk\.json에 없다/],
    '노래를 바꿔 때를 다시 재고 소리는 굽지 않았다': ['meeting', ({ talk }) => { for (const n of talk[0].notes) n[0] += .13; }, /「조」를 치는 때가 지금 잰 노래/], '옮겨 올 줄을 잘못 적었다': ['arayo', ({ src }) => { src.talk[0].sing.line = 0; }, /옮겨 올 0번 줄/],
    '박수의 글자와 치는 때의 수가 다르다': ['meeting', ({ src }) => { src.claps[0].hits.pop(); }, /치는 때의 수/], '박수가 곡 밖에 있다': ['meeting', ({ src }) => { src.claps[0].bar = 95; }, /곡 밖/],
    '틀린 글자가 맞는 글자와 같다': ['green', ({ src }) => { src.asks[0].wrong = src.asks[0].ko; }, /맞는 글자와 같다/], '한 글자를 두 번 묻는다': ['meeting', ({ src }) => { src.asks.push({ ...src.asks[0], level: 2, wrong: '점' }); }, /두 번 묻는다/], '없는 단계다': ['arayo', ({ src }) => { src.asks[0].level = 3; }, /단계/], '없는 how다': ['arayo', ({ src }) => { src.asks[0].how = 'listen'; }, /how/],
    '간주를 마디만큼 건너뛰지 않는다': ['green', ({ src, time }) => { src.skip = [[src.skip[0][0], time.beats[257]]]; }, /간주/], '마지막 글자보다 먼저 끝난다': ['meeting', ({ src }) => { src.end = 147.1; }, /끝\(end\)/], '노래가 그친 뒤에 끝난다': ['meeting', ({ src }) => { src.end = 150600; }, /끝\(end\)/],
    '목소리 파일의 이름이 없다': ['green', ({ audio }) => { delete audio.vocal; }, /목소리 파일/], '없는 소리 파일을 적었다': ['green', (x) => { x.files = [x.audio.back]; }, /목소리 파일 .*없다/], '앞의 빈 자리가 숫자가 아니다': ['green', ({ audio }) => { audio.lead = '0.2초'; }, /lead/],
  };
  for (const [name, [id, spoil, why]] of Object.entries(broken)) { const x = stuff(id); spoil(x); const made = make(x); assert.equal(made.song, undefined, name); assert.match(made.bad.join('\n'), why, name); }
});

for (const { id, song, own, decks } of songs) {
  /** 답의 자리가 저마다 다른 열두 판. 로봇 시험 둘이 함께 쓴다 */
  const dealt = new Map(), deals = (way) => { const key = JSON.stringify(way); if (!dealt.has(key)) dealt.set(key, Array.from({ length: 12 }, (_, k) => chart(song, { ...way, seed: k + 1 }))); return dealt.get(key); };

  test(`${id}: 노래의 글자와 박이 차례대로고 묶음이 약속한 꼴이다`, () => {
    assert.deepEqual(check(own), []);
    song.notes.forEach((n, i) => { assert.match(n[0], /^[가-힣]$/, `${i}번째 글자`); assert.ok(n[2] > 0, `${i}번째 글자의 길이`); if (i) { assert.ok(n[1] > song.notes[i - 1][1], `${i}번째 글자 ${n[0]}의 때가 앞 글자보다 이르다`); assert.ok(n[4] >= song.notes[i - 1][4], `${i}번째 글자의 줄`); } });
    assert.ok(song.end <= song.seconds); for (const [i, b] of song.beats.entries()) if (i) assert.ok(b - song.beats[i - 1] > .3 && b - song.beats[i - 1] < .9, `${i}번째 박의 길이`);
    for (const l of song.lines) for (const lang of ['en', 'mn']) assert.ok(l[lang]?.trim(), `뜻이 ${lang}로 없는 줄: ${l.ko}`);
    for (const a of song.asks) { assert.equal([...a.wrong].length, a.at.length, `갈리는 글자 수 ${a.wrong}`); assert.notEqual(a.wrong, a.at.map((i) => song.notes[i][0]).join('')); assert.ok(song.words[a.word], '갈리는 자리의 말'); }
    const ids = new Set(own.items.map((x) => x.id)); for (const w of song.words) assert.ok(ids.has(w.id), `${w.id}가 묶음에 없다`);
  });

  test(`${id}: 저장된 악보와 말 묶음은 곡 폴더의 재료로 다시 지은 것과 같다`, () => {
    const made = make(stuff(id)), plain = (x) => JSON.parse(JSON.stringify(x)); assert.deepEqual(made.bad, []);
    for (const [name, a, b] of [['song.json', plain(made.song), song], ['deck.json', plain(made.deck), own]]) assert.deepEqual([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !isDeepStrictEqual(a[k], b[k])), [], `${name}이 재료와 다르다. build/song.mjs를 다시 돌린다`);
  });

  test(`${id}: 악보의 글자와 때는 노랫말과 잰 시각 그대로다`, () => {
    // 짓는 셈을 거치지 않고, 사람이 읽는 노랫말과 잰 시각에 바로 대 본다
    const { src, time, lyrics } = stuff(id), sung = song.notes.filter((n) => !song.lines[n[4]].talk), late = (t) => (src.skip ?? []).reduce((a, [from, to]) => a + (t >= to ? to - from : 0), 0);
    assert.deepEqual(song.lines.filter((l) => !l.talk).map((l) => l.ko), lyrics.split('\n').map((l) => l.trim()).filter((l) => l && !/^[#[]/.test(l))); song.lines.forEach((l, li) => assert.equal(song.notes.filter((n) => n[4] === li).map((n) => n[0]).join(''), l.ko.replaceAll(' ', ''), `${li}번 줄`));
    assert.equal(sung.length, time.notes.length); sung.forEach((n, i) => { const m = time.notes[i], t = m.t - m.off / 2; assert.equal(n[0], m.ko); assert.ok(Math.abs(n[1] - (t - late(t))) < .001, `${i}번 글자 「${m.ko}」: 잰 때 ${m.t}초, 악보 ${n[1]}초`); });
  });

  test(`${id}: 손으로 읽어 적은 자리와 잰 칸이 같은 셈이다`, () => {
    // 마디의 첫 박을 바꾸고 hand.txt를 그대로 두면, 다시 잴 때 모든 글자가 한 박씩 밀린다
    const { time } = stuff(id), when = (cell) => { const q = cell / 4 + time.lead, i = Math.floor(q); return time.beats[i] + (time.beats[i + 1] - time.beats[i]) * (q - i); }; for (const row of text(`${id}/hand.txt`).split('\n').map((l) => l.split('#')[0].trim()).filter(Boolean)) {
      const [li, ...at] = row.split(/\s+/), mine = time.notes.filter((n) => n.line === Number(li)); assert.equal(at.length, mine.length, row);
      at.forEach((w, k) => { const [, ko, bar, slot, mark, seen] = /^(\D)(\d+)\.(\d+(?:\.5)?)(~|([+-]\d+))?$/.exec(w), cell = Number(bar) * 16 + Number(slot); assert.equal(ko, mine[k].ko, row); assert.ok(Math.abs(mine[k].grid - cell) <= 1, `${li}번 줄 「${ko}」: 적은 자리 ${bar}.${slot}, 잰 칸 ${mine[k].grid}`);
        if (seen) { assert.ok(Math.abs(mine[k].t - when(cell) - Number(seen) / 1000) < .001, `${li}번 줄 「${ko}」: 눈으로 정한 때 ${(when(cell) + Number(seen) / 1000).toFixed(3)}초, 적힌 때 ${mine[k].t}초. build/timing.py를 다시 돌린다`); assert.equal(mine[k].off, 0, `${li}번 줄 「${ko}」: 눈으로 정한 자리는 격자로 당기지 않는다`); }
        else if (!mark && !slot.includes('.')) assert.ok(Math.abs(mine[k].t - mine[k].off - when(mine[k].grid)) < .001, `${li}번 줄 「${ko}」: 격자로 적었는데 잰 때는 격자에서 나온 것이 아니다. 적은 것을 지웠으면 build/timing.py를 다시 돌린다`); });
    }
  });

  test(`${id}: 어떤 고름에서도 모든 글자가 한 번씩만 불리고 손이 엉키지 않는다`, () => {
    for (const way of ways) {
      const c = once(song, way), name = JSON.stringify(way), sung = c.notes.filter((n) => n.right !== false).flatMap((n) => n.at).sort((a, b) => a - b);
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
      const play = (o) => average(deals(way).map((c, k) => simulate(c, createRun(c), { ...o, seed: k * 97 + 5 }).full));
      const know = play({}), blind = play({ know: 0 }), mash = play({ mash: true }), name = JSON.stringify(way); assert.ok(know > .95, `${name} 아는 로봇 ${know}`); assert.ok(blind < know / 2, `${name} 모르는 로봇 ${blind}`); assert.ok(mash < know / 2, `${name} 마구 두드리는 로봇 ${mash}`);
    }
  });

  test(`${id}: 말을 읽지 않고 자리만 보거나 글자를 그림으로만 보고 치는 손도 아는 로봇의 절반을 넘지 못한다`, () => {
    // 고르는 짝과 떼창을 따로 기억한다. S 자리의 수, k 몇째 물음, last 앞의 답 자리들, mine 앞에 내가 친 자리들, hit 바로 앞에 맞았는지, row 지금 놓인 말들, was 바로 앞에 놓였던 말들, seen 답이었던 말들
    const times = (h, list) => Array.from({ length: h.S }, (_, l) => list.filter((x) => x === l).length), least = (n) => n.indexOf(Math.min(...n)), most = (n) => n.indexOf(Math.max(...n)), last = (h) => h.last.at(-1) ?? 0, where = (h, ok) => { const i = h.row.findIndex(ok); return i < 0 ? last(h) : i; };
    const hands = { '첫 자리만': () => 0, '끝 자리만': (h) => h.S - 1, 차례로: (h) => h.k % h.S, '거꾸로 차례로': (h) => h.S - 1 - (h.k % h.S), '방금 답 자리': last, '방금 답의 옆': (h) => (last(h) + 1) % h.S, '두 번 앞의 자리': (h) => h.last.at(-2) ?? 0, '덜 나온 자리': (h) => least(times(h, h.last)), '더 나온 자리': (h) => most(times(h, h.last)), '넷마다 덜 나온 자리': (h) => least(times(h, h.last.slice(h.k - (h.k % 4)))),
      '맞으면 그대로, 틀리면 옆': (h) => ((h.mine.at(-1) ?? 0) + (h.hit ? 0 : 1)) % h.S, '맞으면 옆, 틀리면 그대로': (h) => ((h.mine.at(-1) ?? 0) + (h.hit ? 1 : 0)) % h.S, '갓 뜬 말': (h) => where(h, (x, l) => h.was && x !== h.was[l]), '그대로 있던 말': (h) => where(h, (x, l) => h.was && x === h.was[l]), '긴 말': (h) => most(h.row.map((x) => x.length)), '짧은 말': (h) => least(h.row.map((x) => x.length)), '아까 답이던 말': (h) => where(h, (x) => h.seen.has(x)), '처음 보는 말': (h) => where(h, (x) => !h.seen.has(x)) };
    for (const way of ways.filter((w) => w.word === 1 && w.lanes < 7 && w.hand !== 'fast')) {
      const got = {}; for (let seed = 1; seed <= 24; seed += 1) {
        const c = chart(song, { ...way, seed }), asks = new Map(c.notes.filter((n) => n.right || n.part === 'recall').map((n) => { const pair = n.right && c.groups[n.group].notes.map((k) => c.notes[k]).sort((x, y) => x.lane - y.lane), row = pair ? pair.map((x) => x.text) : c.tiles[n.set].text; return [n.k, { row, at: pair ? pair.map((x) => x.lane) : c.tiles[n.set].lanes, truth: row.indexOf(n.text) }]; }));
        for (const [who, pick] of Object.entries(hands)) {
          const run = createRun(c), fresh = () => ({ k: 0, last: [], mine: [], hit: true, was: null, seen: new Set() }), minds = { choose: fresh(), recall: fresh() };
          for (const n of c.notes) { if (n.right === false) continue; run.advance(n.t); let { lane } = n; const ask = asks.get(n.k); if (ask) { const h = minds[n.part], i = pick({ ...h, S: ask.row.length, row: ask.row }); lane = ask.at[i]; h.k += 1; h.last.push(ask.truth); h.mine.push(i); h.hit = i === ask.truth; h.was = ask.row; h.seen.add(n.text); } run.press(lane, n.t); if (n.kind === 'hold') run.release(lane, n.end); }
          run.advance(1e4); (got[who] ??= []).push(run.score().full);
        }
      }
      for (const [who, list] of Object.entries(got)) assert.ok(average(list) <= .5, `${JSON.stringify(way)} ${who} ${average(list).toFixed(3)}`);
    }
  });

  test(`${id}: 떼창에서는 답이 나온 젤리만 새 말로 바뀌고, 남은 글자는 새 말을 읽을 틈을 남기고 끝난다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) for (const c of deals(way).slice(0, 4)) {
      const calls = c.notes.filter((n) => n.part === 'recall'), name = JSON.stringify(way); assert.equal(c.tiles.length, calls.length, name);
      calls.forEach((n, i) => {
        const { text } = c.tiles[n.set], next = calls[i + 1]; assert.equal(text.filter((x) => x === n.text).length, 1, `${name} 「${n.text}」 ${text}`); if (!next) return;
        text.forEach((x, l) => { if (x !== n.text) assert.equal(c.tiles[next.set].text[l], x, `${name} 「${n.text}」 다음에 답이 아니던 「${x}」가 바뀐다`); });
        for (const m of c.notes) if (m.follow === n.k) assert.ok(next.t - m.end >= .359, `${name} 「${n.text}」의 「${m.text}」에서 「${next.text}」까지 ${(next.t - m.end).toFixed(2)}초`);
      });
    }
  });

  test(`${id}: 떼창에서 한 말을 틀리거나 놓쳐도, 사라진 남은 글자가 다음 말을 맞힌 손을 가로채지 않는다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) {
      const c = once(song, way), calls = c.notes.filter((n) => n.part === 'recall'), laneOf = (n, ok) => { const s = c.tiles[n.set]; return s.lanes[s.text.findIndex(ok)]; };
      calls.slice(1).forEach((n, i) => { const was = calls[i]; for (const miss of [true, false]) for (const off of [-.1, 0, .1]) { const run = createRun(c, { width: 'slow' }); run.advance(was.t); if (!miss) run.press(laneOf(was, (x) => x !== was.text), was.t); run.advance(n.t + off); const got = run.press(laneOf(n, (x) => x === n.text), n.t + off); assert.ok(got.type === 'hit' && got.k === n.k, `${JSON.stringify(way)} 「${was.text}」를 ${miss ? '놓친' : '틀린'} 뒤의 「${n.text}」: ${got.type}`); } });
    }
  });

  test(`${id}: 끝나면 약속한 꼴의 결과를 돌려준다`, () => {
    for (const way of ways) {
      const c = once(song, way), run = createRun(c), name = JSON.stringify(way); simulate(c, run, { know: .5, seed: 3 }); const r = result(run, song, c, own, 168.4);
      assert.deepEqual(checkResult(r, own), [], name); assert.equal(r.seconds, 168); assert.equal(r.items.length > 0, way.word > 0, name); assert.ok(r.items.every((x) => Number.isInteger(x.ms) && x.ms >= 0), name); const first = r.items.filter((x) => x.first).map((x) => x.id); assert.equal(new Set(first).size, first.length);
      const heard = new Set(c.notes.filter((n) => n.right).map((n) => song.words[n.word].id)); for (const w of heard) assert.ok(r.items.some((x) => x.id === w), `${name} ${w}가 결과에 없다`);
    }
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
      const c = once(song, way), name = JSON.stringify(way), long = c.notes.filter((n) => n.kind === 'hold'); assert.ok(long.length <= c.notes.length / 8, `${name} 긴 젤리 ${long.length} / ${c.notes.length}`);
      const doors = [...c.notes.filter((n) => n.charge).map((n) => n.charge), ...c.tiles.map((s) => s.from)]; for (const h of long) for (const d of doors) if (h.t < d) assert.ok(h.end < d - .17, `${name} 「${h.text}」를 누르는 손이 ${d}초까지 비지 않는다`);
    }
  });

  test(`${id}: 떼창은 낱말마다 한 번 고르고, 맞히면 남은 글자를 어느 줄로나 이어 치고, 틀리면 남은 글자도 불리지 않는다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) {
      const c = once(song, way), name = JSON.stringify(way), calls = c.notes.filter((n) => n.part === 'recall'); assert.ok(calls.length, name);
      for (const s of c.tiles) { const said = s.text.filter(Boolean); assert.ok(said.length > 1 && new Set(said).size === said.length, `${name} 떼창 젤리 ${s.text}`); }
      calls.forEach((n, i) => { if (i) assert.ok(n.t - calls[i - 1].t >= .42, `${name} ${calls[i - 1].text}와 ${n.text}를 고르는 사이가 짧다`); });
      const lead = calls.find((n) => c.notes.some((m) => m.follow === n.k)); if (!lead) continue; const rest = c.notes.filter((m) => m.follow === lead.k);
      const go = (letter) => { const run = createRun(c); run.advance(lead.t - .01); run.press(c.tiles[lead.set].lanes[0], lead.t, letter); const got = rest.map((m) => run.press(way.lanes - 1, m.t).type); run.advance(rest.at(-1).t + 1); return [got, rest.flatMap((m) => m.at.map((i) => run.sung.get(i).ink > 0))]; };
      const [hit, sung] = go(lead.text), [none, mute] = go('다른 말'); assert.ok(hit.every((x) => x === 'hit') && sung.every(Boolean), `${name} ${lead.text}: ${hit}`); assert.ok(none.every((x) => x === 'empty') && !mute.some(Boolean), `${name} ${lead.text}를 틀렸는데 남은 글자가 불린다`);
    }
  });

  test(`${id}: 떼창에서 이어 치는 젤리는 낱말 사이를 넘어 담지 않는다`, () => {
    const word = []; song.lines.forEach((l, li) => { const ids = song.notes.flatMap((n, i) => (n[4] === li ? [i] : [])); let k = 0; l.ko.split(' ').forEach((w, j) => { for (const ch of w) if (/[가-힣]/.test(ch)) { word[ids[k]] = `${li}.${j}`; k += 1; } }); });
    for (const way of ways) for (const n of once(song, way).notes) { const cross = new Set(n.at.map((i) => word[i])).size > 1; assert.ok(!cross || (n.follow === undefined && (n.label ?? n.text).includes(' ')), `${JSON.stringify(way)} 「${n.label ?? n.text}」는 없는 말이다`); }
  });

  test(`${id}: 치는 때는 박과 목소리의 한가운데라 어느 쪽에 맞춰 쳐도 가장 좋은 판정에 든다`, () => {
    const { notes } = read(`${id}/timing.json`), half = notes.map((n) => Math.abs(n.off) / 2); assert.ok(Math.max(...half) < WINDOWS.normal[0], `가장 먼 글자 ${Math.max(...half)}`); assert.ok(half.filter((x) => x <= .02).length > notes.length * .95, `20ms 안의 글자 ${half.filter((x) => x <= .02).length} / ${notes.length}`);
  });

  test(`${id}: 이 노래를 트는 묶음에는 노래의 배울 말이 모두 들어 있다`, () => {
    for (const d of decks) { const deck = JSON.parse(readFileSync(new URL(`../experiences/synk-games/decks/${d}.json`, import.meta.url), 'utf8')), ids = new Set(deck.items.map((x) => x.id)); assert.equal(deck.id, d); for (const w of song.words) assert.ok(ids.has(w.id), `${d}에 ${w.id}가 없다`); for (const w of own.items) { const x = deck.items.find((i) => i.id === w.id); assert.deepEqual([x?.ko, x?.kind], [w.ko, w.kind], `${d}의 ${w.id}가 노래의 말과 다르다`); } }
  });

  test(`${id}: 종이는 뜻마디에서만 줄을 나눈다`, () => {
    // 세로 종이(뜻을 적을 때, 적지 않을 때)와 가로 종이의 글 놓을 자리. 뒤의 둘은 다음 줄이 미리 드러날 자리까지 비워 둔 종이다
    for (const l of song.lines) { const words = l.ko.split(' ').map((w) => [...w]); if (l.cut) for (const [i, k] of l.cut.entries()) assert.ok(k > (l.cut[i - 1] ?? 0) && k < words.length, `${l.ko}의 마디 ${l.cut}`); for (const [W, H] of [[1037, 773], [1037, 884], [2166, 514], [1037, 730], [2166, 472]]) { const rows = breakRows(words, W, H, l.cut); let k = 0; for (const r of rows.slice(0, -1)) { let n = r.length; while (n > 0) { n -= words[k].length; k += 1; } assert.equal(n, 0); if (l.cut) assert.ok(l.cut.includes(k), `「${l.ko}」를 ${k}째 낱말 앞에서 나눴다`); } } }
  });

  test(`${id}: 고르는 짝은 늘 길 한가운데의 두 줄에 나란히 온다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) { const c = once(song, way), want = { 2: [0, 1], 4: [1, 2], 7: [2, 4] }[way.lanes].join(); assert.ok(c.groups.length); for (const g of c.groups) { const two = g.notes.map((k) => c.notes[k]); assert.equal(two.map((n) => n.lane).sort((a, b) => a - b).join(), want, `${JSON.stringify(way)} 「${two[0].text}」`); assert.ok(two.every((n) => n.kind === 'tap' && n.span === 1)); } }
  });

  test(`${id}: 고르거나 떠올릴 말은 어느 고름에서나 그 줄이 ${READ}초 넘게 보인 뒤에 온다`, () => {
    // 줄이 보이는 길은 셋이다: 종이가 넘어오거나, 앞 종이의 아랫단이 걷히거나, 앞 종이에 다음 뜻이 나란히 적혀 있다
    for (const way of ways) for (const weak of [[], song.words?.slice(0, 5).map((w) => w.id) ?? []]) {
      const { notes } = weak.length ? chart(song, { ...way, weak }) : once(song, way), { turnAt } = paging(song, notes), { peekAt, beside } = glance(notes, { turnAt }, way.hand), name = JSON.stringify({ ...way, weak: weak.length }), choose = notes.filter((n) => n.part === 'choose' && n.right);
      for (const n of [...choose, ...notes.filter((x) => x.part === 'recall')]) { const li = n.line, from = beside[li] ? turnAt[li - 1] + ROLL : Math.min(turnAt[li] + BARE.turn, peekAt[li] + BARE.peel) /* 움직이기 시작한 때가 아니라 글이 다 드러난 때부터 */; assert.ok(n.t - from >= READ - .002, `${name} 「${song.lines[li].ko}」의 「${n.text}」는 읽을 틈이 ${(n.t - from).toFixed(2)}초다`); }
      // 아랫단은 앞 종이가 다 걸리고 앞 줄의 물음이 모두 끝난 뒤에 걷힌다
      peekAt.forEach((p, li) => { if (p === Infinity) return; assert.ok(p >= turnAt[li - 1] + ROLL - .002 && p < turnAt[li], `${name} ${li}줄이 걷히는 때`); for (const n of choose) if (n.line === li - 1) assert.ok(p > n.t + .1, `${name} 「${n.text}」를 고르는 동안 다음 줄이 걷힌다`); });
    }
  });

  test(`${id}: 미뤄 둔 뜻은 마지막 물음에 답한 뒤에만 저절로 드러나고, 드러나면 읽을 틈이 남는다`, () => {
    for (const way of ways) {
      const { notes } = once(song, way), page = paging(song, notes), at = { ...page, ...glance(notes, page, way.hand) }, name = JSON.stringify(way);
      song.lines.forEach((l, li) => {
        if (l.talk) return; const tell = tellAt(notes, at, li), turn = Math.min(at.turnAt[li + 1] ?? at.lineAt[li].last + 1, at.peekAt[li + 1] ?? Infinity) /* 다음 줄의 아랫단이 걷히면 이 줄의 뜻은 가려진다 */, first = at.lineAt[li].first, asks = notes.filter((n) => n.line === li && n.part === 'choose').map((n) => n.t), last = Math.max(...asks);
        if (tell === Infinity) { assert.ok(asks.length && turn - last < 1.03, `${name} 「${l.ko}」는 읽을 틈이 있는데도 뜻이 드러나지 않는다`); return; }
        assert.ok(tell > last + .1, `${name} 「${l.ko}」의 뜻이 ${(last - tell).toFixed(2)}초 먼저 드러난다`); assert.ok(tell >= first); assert.ok(turn - tell >= Math.min(.899, turn - first - .001), `${name} 「${l.ko}」를 읽을 틈 ${(turn - tell).toFixed(2)}초`);
      });
    }
  });

  test(`${id}: 답이 놓이는 쪽만 판마다 바뀌고, 그대로 치는 글자의 줄은 늘 같다`, () => {
    for (const way of ways) {
      const [a, ...more] = [1, 2, 3, 4, 5, 6].map((seed) => chart(song, { ...way, seed })), plain = (c) => c.notes.filter((n) => n.part !== 'choose').map((n) => [n.t, n.lane, n.span, n.text].join()).join('|'), sides = (c) => [...c.groups.map((g) => c.notes[g.notes[0]].lane), ...c.tiles.map((s) => s.text.join())].join('|');
      for (const c of more) assert.ok(plain(c) === plain(a), `${JSON.stringify(way)} 치는 줄이 판마다 다르다`); if (way.word > 0) assert.ok(new Set([a, ...more].map(sides)).size > 3, `${JSON.stringify(way)} 답의 자리가 바뀌지 않는다`);
    }
  });

  test(`${id}: 보고 치기는 약한 말이 있어도 아무것도 묻지 않는다`, () => {
    for (const way of ways.filter((w) => w.word === 0)) { const c = chart(song, { ...way, weak: song.words.map((w) => w.id) }), run = createRun(c); assert.equal(c.groups.length + c.tiles.length, 0); run.advance(1e4); assert.deepEqual(result(run, song, c, own, 9).items, []); }
  });

  test(`${id}: 떼창에서 틀린 말은 한 글자도 부른 것으로 세지 않고, 말이 놓이지 않은 줄은 눌러도 아무 일이 없다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) {
      const c = once(song, way), name = JSON.stringify(way);
      for (const n of c.notes.filter((x) => x.part === 'recall')) for (let lane = 0; lane < way.lanes; lane += 1) {
        const tile = c.tiles[n.set], there = tile.text[tile.lanes.indexOf(lane)], run = createRun(c), e = run.press(lane, n.t); if (there === n.text) { assert.equal(e.type, 'hit', name); continue; } if (!there) { assert.equal(e.type, 'empty', name); assert.equal(run.done[n.k], null); continue; }
        run.advance(n.t + 3); const { letters } = run.score(); assert.equal(e.type, 'wrong'); assert.equal(e.text, there); assert.equal(letters, 0, `${name} 「${n.text}」에 「${there}」를 골랐는데 ${letters}글자가 불렸다`); assert.match(inkOf(run, song), /^0+$/);
      }
    }
  });

  test(`${id}: 떼창의 말은 판정 폭 안에서 이르거나 늦어도 그 말을 묻던 젤리로 판정하고, 답하면 곧바로 다음 말이 뜬다`, () => {
    for (const way of ways.filter((w) => w.word > 0)) for (const width of ['normal', 'slow']) for (const late of [-.9, -.5, 0, .5, .9]) {
      const c = once(song, way), run = createRun(c, { width }), calls = c.notes.filter((n) => n.part === 'recall'), off = WINDOWS[width][1] * late;
      for (const n of c.notes) {
        if (n.right === false) continue; const t = n.t + off; run.advance(t); if (n.part !== 'recall') { run.press(n.lane, t); if (n.kind === 'hold') run.release(n.lane, n.end); continue; }
        const tile = c.tiles[n.set], name = `${JSON.stringify(way)} ${width} 「${n.text}」를 ${(off * 1000).toFixed(0)}ms에`; assert.equal(run.calling(t), n, `${name} 칠 때 다른 말이 떠 있다`); assert.equal(run.press(tile.lanes[tile.text.indexOf(n.text)], t).type, 'hit', name); assert.equal(run.calling(t), calls[calls.indexOf(n) + 1] ?? null, `${name} 친 뒤에도 그 말이 남는다`);
      }
    }
  });

  test(`${id}: 앞 말의 남은 글자를 늦게 친 손은 그 자리에 아직 뜨지 않은 다음 말의 답이 되지 않는다`, () => {
    let looked = 0;
    for (const way of ways.filter((w) => w.word > 0)) for (const width of ['normal', 'slow', 'fast']) for (const early of [.24, .2, .16, .1]) {
      const c = once(song, way), calls = c.notes.filter((n) => n.kind === 'call');
      for (const n of calls) {
        const next = calls[calls.indexOf(n) + 1], tail = c.notes.filter((x) => x.follow === n.k); if (!next || !tail.length) continue; const run = createRun(c, { width }), tile = c.tiles[n.set], lane = tile.lanes[tile.text.indexOf(n.text)], t = next.t - early, last = tail.at(-1); run.advance(n.t); assert.equal(run.press(lane, n.t).type, 'hit'); for (const x of tail.slice(0, -1)) { run.advance(x.t); run.press(lane, x.t); } run.advance(t);
        const waits = !run.done[last.k], e = run.press(lane, t); if (!waits) continue; looked += 1; assert.equal(run.done[next.k], null, `${JSON.stringify(way)} ${width}: 「${n.text}」의 끝 글자를 ${(t - last.t).toFixed(2)}초 늦게 쳤는데 「${next.text}」의 답이 됐다`); assert.equal(e.k, last.k);
      }
    }
    if (id === 'meeting') assert.ok(looked > 0, '살핀 자리가 없다');
  });

  test(`${id}: 가수는 떼창에서만 물러나고, 모두 치는 글자가 오기 전에 돌아온다`, () => {
    for (const way of ways) {
      const c = once(song, way), out = solos(song, c.notes), inside = (t) => out.some((s) => t >= s.from && t < s.to), name = JSON.stringify(way); assert.equal(out.length > 0, c.notes.some((n) => n.part === 'recall'), name);
      for (const n of c.notes) if (n.right !== false && n.part !== 'talk') assert.equal(inside(n.t), n.part === 'recall' || n.follow !== undefined, `${name} ${n.t.toFixed(2)}초의 「${n.text}」`); for (const s of out) assert.ok(s.ramp > .02 && s.ramp <= .12 && s.to > s.from);
    }
  });

  test(`${id}: 넓은 젤리를 두 엄지로 함께 눌러도 다음 글자를 미리 친 것이 되지 않는다`, () => {
    for (const way of ways) {
      const c = once(song, way), run = createRun(c, { width: 'slow' }); for (const n of c.notes) {
        if (n.right === false) continue; run.advance(n.t); const lane = n.part === 'recall' ? c.tiles[n.set].lanes[c.tiles[n.set].text.indexOf(n.text)] : n.lane, name = `${JSON.stringify(way)} 「${n.text}」`; assert.equal(run.press(lane, n.t).type, 'hit', name);
        if (n.span > 1) { const both = run.press(lane > n.lane ? lane - 1 : lane + 1, n.t + .03); assert.equal(both.type, 'empty', name); assert.ok(both.double, name); } if (n.kind === 'hold') run.release(lane, n.end);
      }
    }
  });

  test(`${id}: 긴 젤리를 누르고 있는 동안에는 종이가 넘어가지 않고, 다음 줄의 첫 글자보다 먼저 넘어간다`, () => {
    for (const way of ways) { const { notes } = once(song, way), { lineAt, turnAt } = paging(song, notes); for (const n of notes) if (n.kind === 'hold' && lineAt[n.line + 1]) assert.ok(turnAt[n.line + 1] >= Math.min(n.end, lineAt[n.line + 1].from - .27), `${JSON.stringify(way)} ${n.text}: ${n.end.toFixed(2)}까지 누르는데 ${turnAt[n.line + 1].toFixed(2)}에 넘어간다`); for (let i = 1; i < turnAt.length; i += 1) assert.ok(turnAt[i] > lineAt[i - 1].last && turnAt[i] < lineAt[i].first, `${song.lines[i].ko}의 종이`); }
  });

  test(`${id}: 후렴의 센박은 넓은 젤리라 어느 손으로나 칠 수 있고, 긴 젤리나 고르는 자리와 겹치지 않는다`, () => {
    for (const way of ways) { const { notes } = once(song, way), big = notes.filter((n) => n.big && !n.finale), name = JSON.stringify(way); assert.ok(big.length >= 4, `${name} ${big.length}`); for (const n of big) { assert.equal(n.span, 2); assert.equal((song.sections.find((s) => s.id === song.lines[n.line].sec).light ?? 0) >= 1, true); for (const m of notes) if (m !== n && Math.abs(m.t - n.t) < 6) assert.ok(!(m.kind === 'hold' && m.t < n.t && m.end > n.t - .05) && Math.abs(m.t - n.t) > .05, `${name} ${n.text}와 ${m.text}`); } }
  });

  test(`${id}: 긴 음은 누른 만큼만 차오르고, 일찍 떼어도 부른 글자로 센다`, () => {
    const c = chart(song, { lanes: 4 }), n = c.notes.find((x) => x.kind === 'hold' && x.part === 'all'), go = (off) => { const run = createRun(c); run.advance(n.t - .01); run.press(n.lane, n.t); if (off !== null) run.release(n.lane, off); run.advance(n.end + .01); return run; };
    const i = n.at.at(-1), half = go((n.tail + n.end) / 2), all = go(null); assert.ok(Math.abs(half.sung.get(i).held - .5) < .01); assert.equal(all.sung.get(i).held, 1); assert.equal(go(n.end - .02).sung.get(i).held, 1); assert.equal(half.score().letters, all.score().letters); assert.equal(half.score().full, all.score().full);
  });

  test(`${id}: 손이 오래 노는 자리가 없다`, () => {
    // 치거나, 누르고 있거나, 내가 부른 말이 아직 불리고 있거나, 말로 먼저 듣고 있는 때를 뺀 나머지가 4.5초를 넘지 않는다. 첫 글자도 그 안에 오고, 마지막 글자 뒤도 그 안에 끝난다
    for (const way of ways) { const { notes } = once(song, way), busy = [...notes.map((n) => { const s = song.notes[n.at.at(-1)]; return [n.charge ?? n.t, Math.max(n.end, s[1] + s[2])]; }), ...song.lines.filter((l) => l.talk).map((l) => [l.talk.at, l.talk.end])].sort((a, b) => a[0] - b[0]); let free = 0; for (const [from, to] of busy) { assert.ok(from - free < 4.5, `${JSON.stringify(way)} ${free.toFixed(2)}초부터 ${from.toFixed(2)}초까지 할 일이 없다`); free = Math.max(free, to); } assert.ok(song.end - free < 4.5, `${JSON.stringify(way)} ${free.toFixed(2)}초부터 끝(${song.end}초)까지 할 일이 없다`); }
  });

  test(`${id}: 긴 젤리는 같은 자리의 다음 글자가 오기 전에 손을 뗀다`, () => {
    for (const way of ways) { const { notes } = once(song, way); for (const h of notes) { if (h.kind !== 'hold') continue; const next = notes.find((n) => n.t > h.t && n.lane < h.lane + h.span && h.lane < n.lane + n.span), name = `${JSON.stringify(way)} 「${h.text}」`; assert.ok(!next || next.t - h.end > .09, `${name}를 ${h.end.toFixed(2)}초까지 누르는데 ${next?.t.toFixed(2)}초에 같은 자리로 「${next?.text}」가 온다`); assert.ok(h.tail >= h.t && h.tail < h.end, name); } }
  });

  test(`${id}: 「꾹」 문은 누르고 있을 틈이 있고, 그 사이에 다른 것을 치지 않으며, 줄 가운데의 문은 앞말을 다 부른 뒤에 불을 끈다`, () => {
    for (const way of ways) {
      const { notes, tiles } = once(song, way), name = JSON.stringify(way), doors = notes.filter((n) => n.kind === 'gate'); assert.equal(doors.length, song.sections.filter((s) => s.gate).length + (song.gates?.length ?? 0), name);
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
      const c = once(song, way), claps = c.notes.filter((n) => n.clap), name = JSON.stringify(way); assert.ok(claps.length >= 5, name); for (const n of claps) { assert.equal(n.span, way.lanes); assert.equal(n.text, '짝'); assert.ok(song.beats.some((b, i) => Math.abs(n.t - b) < .02 || Math.abs(n.t - (b + (song.beats[i + 1] ?? b)) / 2) < .02), `${name} ${n.t}초의 박수가 박에서 벗어났다`); }
      const go = (hit) => { const run = createRun(c); for (const n of claps) { run.advance(n.t - .01); if (hit) assert.equal(run.press(0, n.t).type, 'hit'); } return run.score(); }, on = go(true), off = go(false); assert.equal(on.letters, 0); assert.equal(on.full, off.full); assert.equal(on.all, sung);
    }
  });

  if (song.finale !== undefined) test(`${id}: 마지막 글자는 밴드가 내려치는 자리에서 온 너비로 따로 친다`, () => {
    assert.equal(song.finale, song.notes.length - 1); for (const way of ways) { const { notes } = once(song, way), n = notes.at(-1); assert.ok(n.finale && n.big, JSON.stringify(way)); assert.equal(n.span, way.lanes); assert.deepEqual(n.at, [song.finale]); assert.equal(n.t, notes.reduce((a, b) => Math.max(a, b.t), 0)); }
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
  for (const way of ways.filter((w) => w.word > 0)) { const heard = new Set(once(song, way).notes.filter((n) => n.word !== null && ((n.part === 'choose' && n.right) || n.part === 'recall')).map((n) => song.words[n.word]?.id)); assert.deepEqual(need.filter((x) => !heard.has(x)), [], JSON.stringify(way)); }
});

test('판정의 폭은 보통이 42, 83, 125밀리초고 처음은 두 배다', () => {
  assert.deepEqual(WINDOWS.normal, [.042, .083, .125]); assert.deepEqual(WINDOWS.slow, [.084, .166, .25]);
  const { song } = songs[0], grade = (late) => { const c = chart(song, { lanes: 4 }), run = createRun(c), n = c.notes.find((x) => x.kind === 'tap' && x.k > 3); run.advance(n.t - .126); return run.press(n.lane, n.t + late); };
  assert.deepEqual([0, .06, -.06, .11].map((x) => grade(x).grade), [0, 1, 1, 2]); assert.ok(grade(-.06).late < 0);
});

/** 소리판 흉내를 깔고 한 가지를 해 본다. 소리마다 나기 시작한 때와 그칠 때, 손잡이마다 시킨 일만 적는다 */
async function withSound(name, run, fetch_ = () => null) {
  const ok = { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }, knob = () => new Proxy({ value: 0, told: [] }, { get: (o, k) => o[k] ?? ((...a) => { o.told.push([k, ...a]); }) }), node = (more) => ({ connect() {}, disconnect() {}, gain: knob(), frequency: knob(), Q: knob(), threshold: knob(), ratio: knob(), attack: knob(), release: knob(), playbackRate: knob(), ...more }), sheet = (n = 8000) => ({ duration: 99, sampleRate: 8000, getChannelData: () => new Float32Array(n) });
  const board = () => { const c = { made: [], currentTime: 10, sampleRate: 8000, state: 'running', destination: {}, createGain: node, createDynamicsCompressor: node, createBiquadFilter: node, createConvolver: node, createBuffer: (_, n) => sheet(n), close: async () => { c.state = 'closed'; }, createBufferSource: () => { const s = node({ start: (at) => { s.from = at; }, stop: (at = c.currentTime) => { s.to = at; } }); c.made.push(s); return s; } }; return c; };
  const was = { OfflineAudioContext: globalThis.OfflineAudioContext, fetch: globalThis.fetch }; globalThis.OfflineAudioContext = class { decodeAudioData(_, done) { done(sheet()); } }; globalThis.fetch = async (url) => (await fetch_(String(url))) ?? ok;
  try { const { createAudio } = await import(`../experiences/synk-beat/audio.mjs?${name}`); await run({ board, sound: (more) => createAudio({ song: songs[0].song, base: 'http://127.0.0.1/', ...more }) }); } finally { Object.assign(globalThis, was); }
}

test('노래를 멈추거나 처음부터 다시 틀면 떼창에서 불러낸 말도 함께 그친다', () => withSound('그침', async ({ board, sound }) => {
  const ctx = board(), audio = sound({ ctx }); await audio.ready;
  for (const how of ['stop', 'play']) { audio.play(0); ctx.currentTime += 1; const from = ctx.made.length; audio.sing(1, 4); const [voice] = ctx.made.slice(from); assert.equal(voice.from, ctx.currentTime); assert.equal(voice.to, undefined); ctx.currentTime += .5; audio[how](0); assert.ok(voice.to <= ctx.currentTime + .1, `${how} 뒤에도 앞 판의 목소리가 ${voice.to}초까지 남는다`); audio.stop(); ctx.currentTime += 1; }
}));

test('소리가 나는 채로 나가면 0.6초쯤 물러난 뒤에 닫고, 아이폰의 소리 자리는 마지막 판이 나갈 때 돌려준다', (t) => withSound('나가기', async ({ board, sound }) => {
  const seat = { type: 'auto' }; Object.defineProperty(navigator, 'audioSession', { value: seat, configurable: true });
  try {
    const boards = [board(), board(), board()], [one, two, three] = boards.map((ctx) => sound({ ctx })); await Promise.all([one.ready, two.ready, three.ready]); t.mock.timers.enable({ apis: ['setTimeout'] });
    one.play(0); assert.equal(seat.type, 'playback'); const out = one.mix.out.gain; one.close(); const [act, to, , k] = out.told.at(-1);
    assert.equal(act, 'setTargetAtTime'); assert.equal(to, 0); assert.ok(k >= .15 && k <= .25, `줄어드는 빠르기 ${k}`); assert.equal(boards[0].state, 'running', '나가자마자 닫으면 노래가 뚝 끊긴다');
    two.wake(); t.mock.timers.tick(1000); assert.equal(boards[0].state, 'closed'); assert.equal(seat.type, 'playback', '새로 앉은 판의 소리 자리를 앞 판이 거두어 간다'); two.close(); assert.equal(boards[1].state, 'closed', '소리가 나지 않는 판은 바로 닫는다'); assert.equal(seat.type, 'auto');
    globalThis.document = { hidden: true }; three.play(0); three.close(); assert.equal(boards[2].state, 'closed', '가려진 화면에서는 바로 닫는다'); assert.equal(seat.type, 'auto');
  } finally { delete globalThis.document; delete navigator.audioSession; t.mock.timers.reset(); }
}));

test('효과음이 첫 누름보다 늦게 와도 맡긴 소리는 오는 대로 꼭 한 번 난다', () => {
  let give; const slow = new Promise((r) => { give = r; });
  return withSound('늦음', async ({ board, sound }) => {
    const audio = sound({ ctx: board(), foley: { url: 'http://127.0.0.1/foley.wav', marks: { hit: [0, .1] } } }), ready = audio.ready; let first = 0, last = 0; audio.once(() => { first += 1; }); audio.once(() => { last += 1; }); await new Promise((r) => { setTimeout(r, 5); }); assert.equal(first + last, 0);
    give(null); await ready; assert.deepEqual([first, last], [0, 1], '마지막에 맡긴 것만 한 번 난다'); audio.once(() => { last += 1; }); assert.equal(last, 2, '이미 와 있으면 바로 난다');
    const gone = sound({ ctx: board(), foley: { url: 'http://127.0.0.1/foley.wav', marks: {} } }); let after = 0; const load = gone.ready; gone.once(() => { after += 1; }); gone.close(); await load; assert.equal(after, 0, '나간 판에서는 소리가 나지 않는다');
  }, (url) => (url.includes('foley') ? slow : null));
});

test('반으로 나눈 컴퓨터 창이든 세워 쥔 태블릿이든, 노랫말이 앉는 자리와 길이 화면의 양옆 안에 든다. 겉의 글도 같은 비율에서 갈린다', () => {
  for (const h of [290, 390, 553, 640, 760, 937, 1300]) for (let r = .4; r < 2.8; r += .01) {
    const w = r * h; if (w < 280) continue; const { tall, c, s, cx, cy } = fit(w, h), half = c.paper[0] / 2 * (tall ? .90 : .94), where = `${Math.round(w)}x${h}`;
    for (let z = GAP; z < GAP + c.paper[1]; z += .1) { const [x, y] = project(c, half, c.far, z); if (cy + y * s > 26) assert.ok(cx + x * s <= w, `${where}에서 노랫말이 ${Math.round(cx + x * s - w)}px 잘린다`); }
    const [road, line] = project(c, 2, 0); assert.ok(cx + road * s <= w && cy + line * s > h * .7 && cy + line * s < h * .86, `${where}에서 치는 선이 ${((cy + line * s) / h).toFixed(2)}에 있다`);
  }
  const css = readFileSync(new URL('../experiences/synk-beat/beat.css', import.meta.url), 'utf8'), at = [/^@media \(min-aspect-ratio: (\d+)\/(\d+)\)/m, /\(max-aspect-ratio: (\d+)\/(\d+)\)/].map((x) => css.match(x)).map(([, a, b]) => a / b); assert.deepEqual(at, [SQUARE, SQUARE]);
});

test('화면 글은 세 말에 모두 있다', () => {
  const keys = Object.keys(say('ko')).sort(); for (const l of ['en', 'mn']) { assert.deepEqual(Object.keys(say(l)).filter((k) => k !== 'mean').sort(), keys, l); for (const k of keys) assert.ok(typeof say(l)[k] === 'function' ? say(l)[k](3, 4).includes('3') : say(l)[k].trim(), `${l} ${k}`); }
  // 딱, 빨라, 늦어, 꾹의 뜻은 한국어를 배우는 화면에만 붙는다
  assert.equal(say('ko').mean, undefined); for (const l of ['en', 'mn']) assert.equal(say(l).mean.filter((x) => x.trim()).length, 4, l);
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
