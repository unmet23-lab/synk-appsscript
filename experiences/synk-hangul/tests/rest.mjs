// 손을 떼고 한참 지난 골목에 흔적이 남지 않았는지 본다. 화면 없이 도는 시험과 별난 손 로봇(qa/wild.mjs)이 같은 잣대를 쓴다.
import { known } from '../app/words.mjs';

const near = (a, b, e = 0.03) => Math.abs(a - b) < e;

/** 지금 골목에 서 있는 것 모두. 화면 안에서도 그대로 돌아야 하므로 바깥 이름을 쓰지 않는다 */
export const look = (h) => {
  const g = h ?? globalThis.hangul, { play: P, stage: S, letters: L } = g, thing = (T) => ({ word: T.word, set: T.set, pic: T.pic, load: T.load, hidden: T.hidden, x: T.x.x, y: T.y.x, lift: T.lift, turn: T.turn, grow: T.grow.x, size: T.size.x, to: T.size.to, on: Boolean(T.on), path: Boolean(T.path), held: T.held, home: T.home, shake: T.shake, alpha: T.alpha });
  const body = (A) => ({ set: A.set, x: A.x, y: A.y, y0: A.y0, size: A.size, lean: A.lean, roll: A.roll, float: A.float, shake: A.shake, z: A.z, tint: A.tint, paint: A.paint, deco: A.deco.length, hidden: A.hidden, mood: A.mood, hop: Boolean(A.hop), fat: A.fat.x, flat: A.flat.x, face: A.face });
  return { here: g.menu.here, open: g.menu.open, t: g.clock.t, ask: P.asks.on?.who ?? null, done: P.asks.done.length, fed: P.asks.fed, going: P.going, busy: Boolean(P.busy), gag: Boolean(P.gags.busy), word: L.word(), parts: L.parts(), have: [...P.have], held: Boolean(L.held), letters: L.list.map((l) => [l.ch, l.state, l.t.x, l.land ?? 0]), hoop: [L.hoop.turn.x, Boolean(L.hoop.hold), Boolean(L.hoop.flip)], nod: L.hoop.nudge > 0,
    C: thing(P.thing), side: P.side.map(thing), lost: S.things.filter((T) => T !== P.thing && !T.shop && !P.side.includes(T)).map(thing), M: body(S.M), G: body(S.guest), dark: S.dark.to, stars: S.stars.to, snow: S.snow, roll: S.bag.roll, flurry: Boolean(S.flurry), guestX: P.guestX, full: P.shop.full > 0 || g.clock.t - (S.M.ate ?? -99) < 11, tall: P.tall, log: P.log.slice(-400) };
};
/** 이상한 것의 목록. 비어 있어야 한다 */
export function odd(s) {
  const bad = []; if (s.held || s.hoop[1]) bad.push('아무도 안 쥐었는데 쥔 것이 있다'); if (s.here !== 'play') return bad;
  for (const ch of s.have) { const n = s.letters.filter(([c, st]) => c === ch && st === 'line').length; if (n !== 1) bad.push(`줄에 ${ch}이 ${n}개`); }
  for (const [ch, st, x, land] of s.letters) { if (st !== 'line' && st !== 'seat') bad.push(`글자 ${ch}이 떠 있다(${st})`); if (st === 'seat' && !land) bad.push(`글자 ${ch}이 덜 앉았다`); if (st === 'line' && (x < -0.01 || x > 1.01)) bad.push(`글자 ${ch}이 줄 밖에 있다`); }
  if (!s.nod && Math.cos(s.hoop[0]) < 0.99) bad.push('틀이 기운 채로 있다'); if (s.going || s.busy || s.gag) bad.push(`일이 끝나지 않는다(${s.going ? '흐름 ' : ''}${s.busy ? '만남 ' : ''}${s.gag ? '장난' : ''})`);
  const after = s.log.at(-1)?.meet, w = s.word; if (known(w)) { if (s.C.word && s.C.word !== w && !after?.includes(w)) bad.push(`틀은 ${w}인데 가운데는 ${s.C.word}`); } else if (s.C.word) bad.push(`틀에 말이 없는데 가운데에 ${s.C.word}이 있다`);
  const n = Object.values(s.parts).filter(Boolean).length; if (!known(w) && n && (s.C.hidden || (s.C.set !== 'dung' && !s.C.pic))) bad.push('글자가 놓였는데 덩이도 그림도 없다'); if (s.C.pic && (known(w) || w !== s.C.pic)) bad.push(`틀은 ${w}인데 ${s.C.pic}의 그림이 서 있다`); if (!n && !s.C.hidden && s.C.set) bad.push('틀이 비었는데 가운데에 무엇이 있다'); if (n && s.C.set === 'dung' && (!near(s.C.size, s.C.home[2], 0.08) || !near(s.C.grow, s.tall, 0.22))) bad.push(`덩이가 제 몸이 아니다(크기 ${s.C.size.toFixed(2)} ↔ ${s.C.home[2]}, 키 ${s.C.grow.toFixed(2)} ↔ ${s.tall.toFixed(2)})`);
  // 둘이 만나 벌어진 일은 다음 글자를 놓을 때까지 그대로 남는다(굴에서 자는 곰, 달밤, 불 곁에서 녹아 물이 된 눈)
  for (const T of [s.C, ...s.side]) { if (after && after.includes(T.word)) continue; if (T.hidden || !T.set) { if (T !== s.C) bad.push(`옆자리의 ${T.word}이 안 보인다`); continue; } if (!near(T.x, T.home[0], 0.05) || !near(T.y, T.home[1], 0.05)) bad.push(`${T.word ?? '덩이'}이 제자리에 없다 ${T.x.toFixed(2)},${T.y.toFixed(2)} ↔ ${T.home[0].toFixed(2)},${T.home[1].toFixed(2)}`); if (Math.abs(T.lift) > 0.03) bad.push(`${T.word}이 떠 있다`); if (!s.nod && Math.cos(T.turn) < 0.98) bad.push(`${T.word}이 기울어 있다`); if (!near(T.size, T.to, 0.06)) bad.push(`${T.word}의 크기가 덜 돌아왔다`); if (T.grow < 0.7 && T.set !== 'dung') bad.push(`${T.word}이 쪼그라들어 있다`); if (T.held) bad.push(`${T.word}을 쥔 채다`); if (T.alpha < 0.9) bad.push(`${T.word}이 흐리다`); }
  if (s.lost.length) bad.push(`주인 없는 물건: ${s.lost.map((T) => T.word ?? T.set).join(', ')}`);
  const m = s.M; if (s.ask !== 'mongle') { if (m.hidden) bad.push('몽글이 없다'); if (!near(m.x, -0.615, 0.05) || !near(m.y, 0.012, 0.03)) bad.push(`몽글이 제자리에 없다 ${m.x.toFixed(2)},${m.y.toFixed(2)}`); if (!near(m.size, 1)) bad.push(`몽글의 크기 ${m.size.toFixed(2)}`); if ((!s.nod && Math.cos(m.roll) < 0.99) || Math.abs(m.lean) > 0.03 || Math.abs(m.float) > 0.02) bad.push('몽글이 기울거나 떠 있다'); if (m.face !== 1) bad.push('몽글이 돌아선 채다'); if (m.deco || m.tint || m.paint) bad.push('몽글에게 묻은 것이 남았다'); if (m.z != null) bad.push('몽글의 앞뒤가 바뀐 채다'); if (!s.full && (!near(m.fat, 1, 0.05) || !near(m.flat, 1, 0.05))) bad.push('몽글이 부풀거나 눌린 채다'); }
  const g = s.G; if (!s.ask || s.ask === 'mongle') { if (!g.hidden) bad.push(`떠났어야 할 ${g.set}가 서 있다`); } else { if (g.hidden) bad.push(`부탁하는 ${s.ask}가 안 보인다`); if (!near(g.x, s.guestX, 0.08)) bad.push(`${g.set}가 제자리에 없다 ${g.x.toFixed(2)} ↔ ${s.guestX.toFixed(2)}`); if (g.deco) bad.push(`${g.set}에게 묻은 것이 남았다`); if (!near(g.size, 1)) bad.push(`${g.set}의 크기 ${g.size.toFixed(2)}`); }
  if (!s.ask && !after && (s.dark > 0.01 || s.stars > 0.01)) bad.push('밤이 걷히지 않았다'); if (s.snow) bad.push('눈이 그치지 않는다'); if (s.roll && !s.nod) bad.push('가방이 기운 채다'); if (s.flurry && s.ask !== 'noya') bad.push('눈구름이 남았다');
  const good = s.log.slice(s.log.findLastIndex((l) => l.gone) + 1).filter((l) => l.ok), last = good.at(-1); if (s.ask && s.ask !== 'bito' && last?.ask === s.ask) bad.push(`${s.ask}의 부탁을 들어주었는데(${last.word}) 끝나지 않았다`); if (s.ask === 'bito' && good.filter((l) => l.ask === 'bito').length > s.fed) bad.push(`비토가 먹은 것이 셈에 없다(${good.filter((l) => l.ask === 'bito').length}번 주고 ${s.fed})`);
  return bad;
}
