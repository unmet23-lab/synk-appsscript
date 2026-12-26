// 도움을 얼마나 줄지 정한다. 처음 만난 말은 화살표와 뜻까지 함께 보이고, 한두 번 맞힌 말은 손이 머뭇거릴 때만 한글을 띄우고, 익은 말은 목소리만 남긴다.
// 앱에서 이미 배운 말(taught)은 여기서 처음 나왔거나 지난번에 놓쳤어도 뜻부터 보이지 않는다. 먼저 듣고 해 보게 하고, 머뭇거리면 차를 늦추며 한글을, 그래도 못 움직이면 화살표와 뜻을 보인다.
// 스스로 알아들었는지는 손이 움직이기 시작한 때로 가린다. 도움이 보이기 전에 움직였으면 스스로 알아들은 것이다.
// 처음 온 사람(fresh)에게는 손놀림(옆으로, 위로, 아래로)을 한 번씩 보여 준다. 하는 법을 알려 주는 것이라 도움으로 치지 않는다.
// 소리를 꺼 두었으면(quiet) 목소리 대신 한글이 뜬다. 그 말은 들은 것이 아니라 읽은 것으로 적는다.
// 화면도 소리도 모른다. 셈(sim)의 사건을 받아 「지금 무엇을 보일지」만 돌려준다.
import * as words from './words.mjs';
import { clamp } from './road.mjs';

const LATE = [1.15, 1.2], SOON = [0.6, 0.7], FOLLOW = 0.95, NOD = 0.35, WAKE = 0.12, SEE = 0.2, LONG = 7.6;            // 익어 가는 말에서 손이 안 움직이면 앞의 때(초) 뒤에 한글을, 거기서 뒤의 때 뒤에 화살표와 뜻을 띄운다. SOON은 벌써 다 들은 말이다(한 숨에 들은 둘째 커브, 굴속에서 들은 「나오는 대로」)
                                                                                // FOLLOW: 화살표를 보고 따라 움직일 때 · NOD: 알아들은 손은 이쯤이면 벌써 움직인다. 아직이면 차를 고르게 늦추기 시작한다 · WAKE: 낯선 말이면 묻고 이만큼 뒤부터 기다려 준다. 화면을 몇 장 그리든 같은 걸음에서 늦추도록, 이 셈이 불리는 틈보다 길게 둔다 · SEE: 뜬 글을 보고 손이 움직이기까지는 아무리 빨라도 이만큼은 걸린다 · LONG: 긴 문장이라도 말이 시작되고 이만큼이면 커브에 닿게 한다
/** 말이 시작되고 8초 안에 그 자리에 닿으려면 답은 늦어도 이때 닫혀야 한다 */
const last = (g, p) => g.talk.at + LONG - (p.s0 - g.shut) / g.hand.base;
const move = (p) => (p.kind === 'slow' || p.kind === 'fast' ? p.kind : 'side');

export function coach(known = {}, { help, keysOf, learn, taught = () => false, fresh = false, quiet = () => false, early = false } = {}) {
  help ??= words.help; keysOf ??= words.keysOf; learn ??= words.learn; const met = new Set(), did = new Set(), log = []; let now = null, left = null, clock = 0, said = null;
  const open = (g, p) => {
    const keys = keysOf(p); for (const k of keys) if (!(known[k] >= 1) && taught(k)) known[k] = 1;          // 앱에서 배운 말은 한 번 맞힌 말과 같은 자리에서 시작한다
    const lv = Object.fromEntries(keys.map((k) => [k, help(known, k)])), top = Math.max(...Object.values(lv)), strange = keys.some((k) => lv[k] === 2 && !met.has(k)), how = fresh && !did.has(move(p)), read = !!quiet(); keys.forEach((k) => met.add(k));
    now = { part: p, keys, lv, top, how, told: false, show: read, read, mean: false, arrow: false, asked: false, again: false, done: false, aid: said?.call === p.call ? said.at : Infinity, at: g.t }; if (strange || how) { g.wait = p.index; g.nod = g.result[p.index].asked + WAKE; g.until = early && p === g.talk.call.parts[0] && p.kind !== 'after' ? last(g, p) : Infinity; }          // 이 판에서 처음 만난 낯선 말이거나 처음 해 보는 손놀림이면 차가 기다려 준다. 긴 문장은 말하는 동안이 이미 기다리는 시간이라, 8초를 넘기지 않는다. 목소리가 나지 않는 말은 곧바로 글로 뜬다
  };
  /** 도움이 보이기 시작한 때를 적는다. 소리가 없어서 글로 나온 말은 도움이 아니다 */
  const mark = () => { if (now.aid === Infinity && (now.asked || now.again || now.mean || now.arrow || (now.show && !now.read))) now.aid = clock; };
  return {
    known, log, get now() { return now; }, get left() { return left; },
    /** 뜻을 물었다(화면을 톡 눌렀다). 물은 사람은 그 순간부터 도움을 받은 것이다. 바로 뒤에 움직였어도 스스로 떠올린 것으로 치지 않는다. spoken: 말도 다시 들리는가 */
    ask(spoken = !quiet()) { if (!now || now.done) return false; now.show = now.mean = now.asked = true; now.aid = Math.min(now.aid, clock - SEE); if (spoken) said = { call: now.part.call, at: clock }; return true; },          // 한 숨에 말한 녹음은 통째로 다시 들린다. 뒤에 이어지는 자리도 다시 들은 말이다. 소리가 나지 않으면 물은 자리만 도움을 받은 것이다
    /** 다시 불러 줬다 */
    again() { if (now) { now.again = true; mark(); said = { call: now.part.call, at: clock }; } },
    step(g, events) {
      clock = g.t; left = null;
      // 지나온 자리부터 적는다. 두 커브를 한 숨에 말하면 앞 자리가 끝나는 순간 다음 자리가 열린다
      for (const e of events) {
        if (e.type !== 'kept' && e.type !== 'missed') continue; const q = g.result[e.part.index], mine = now?.part === e.part ? now : null, ks = keysOf(e.part), how = mine?.read ? 'read' : 'hear', way = q.hit && (e.part.kind !== 'fork' || q.side === e.part.dir), aided = (at) => !!mine && at !== null && at > mine.aid + SEE;
        for (const [i, k] of ks.entries()) {
          const size = e.part.sized && i === 1, right = size ? q.size === e.part.n && q.level > 0.3 : way, one = size ? q.sizeFirst === true : q.first === true, helped = aided(size ? q.sizeMoved : q.moved);
          log.push({ key: k, part: e.part.index, right, first: right && one && !helped, how, ms: (size ? q.sizeMs : q.ms) || undefined }); if (!right) learn(known, k, false); else if (one && (!helped || mine.lv[k] === 2)) learn(known, k, true);
        }
        for (const k of words.farOf(e.part)) log.push({ key: k, part: e.part.index, right: way, first: way && q.first === true && !aided(q.moved), how });          // 두 커브 사이의 거리. 다음 커브를 알아듣고 돌았으면 거리도 알아들은 것이다
        if (e.type === 'missed') left = { part: e.part, keys: ks };          // 놓친 자리는 길이 말해 주는 순간에 그 말을 보인다
      }
      const p = g.lap.parts[g.ask], r = p && g.result[p.index]; if (p && g.talk?.call.index === p.call && now?.part !== p) open(g, p);
      if (now && now.part === p) {
        if (!now.done && !now.read && quiet()) now.read = now.show = true;          // 말하는 도중에 소리를 껐다. 그때부터는 글로 보인다
        const second = p !== g.talk.call.parts[0], heard = second || p.kind === 'after', [late1, more] = heard ? SOON : LATE; if (r.past) now.out ??= r.past;          // 「나오는 대로」는 나온 뒤부터 망설임을 센다
        const from = r.free && (p.kind !== 'after' || r.past) ? Math.max(r.open, r.free, r.past) : Infinity, late = g.t - from, late2 = heard ? more : clamp(last(g, p) - 0.6 - from - late1, 0.8, more); if (g.talk.twice) now.again = true; now.told = g.t > (second ? from : r.open) - 0.22;          // 앞 커브를 도는 동안은 손이 바쁘다. 다 돌고 나서부터 센다. 답의 낱말이 끝에 나오는 긴 문장이면 8초 안에 다 보고 움직이도록 화살표를 조금 당긴다
        if (!now.done && r.level > 0.3) { now.done = true; did.add(move(p)); }
        if (!now.done && now.top === 2 && (now.told || early)) { now.show = now.mean = true; if (now.told && (!early || late > LATE[1])) now.arrow = true; }          // early: 뜻을 말과 함께 처음부터 보이는 옷이다. 화살표는 그래도 머뭇거릴 때 보인다
        if (!now.done && now.top === 1 && from < Infinity && g.wait !== p.index) { g.wait = p.index; g.nod = from + NOD; const seen = from + late1 + late2; g.until = clamp(heard ? Infinity : last(g, p), seen + 0.6, seen + FOLLOW); }          // 글과 화살표를 다 보고 따라 움직일 때까지 답이 닫히지 않게, 남은 길이 모자란 만큼만 미리 늦춘다. 글이 뜬 뒤에 늦추기 시작하면 빠른 차는 못 선다
        if (!now.done && now.top === 1 && late > late1 && g.s < g.shut) now.show = true;
        if (!now.done && now.show && late > late1 + late2 && g.s < g.shut) now.arrow = now.mean = true;
        mark();
      } else if (now && now.part.index < g.ask) now = null;
      return now;
    },
  };
}
