// 옷 한 벌: SYNK LEVEL의 흑백의 밤. 문장 하나를 알아들으면 노란 불이 되어 앞길을 켠다.
// 펠트 옷(../skin.mjs)과 같은 이름의 문을 갖는다. 게임(../game.mjs)은 어느 옷인지 모른다.
import { buildLap, clamp } from '../road.mjs';
import { help, learn } from '../words.mjs';
import { coach as base } from '../coach.mjs';
import { EASY, FORMS, plan } from './calls.mjs';
import { traffic } from './traffic.mjs';

export { hud } from './hud.mjs';
export { stage } from './view/stage.mjs';
export { art, faces, style } from './view/art.mjs';
export { lend } from '../view/art.mjs';
export { load, sound } from './sound.mjs';
export { ending } from './end.mjs';

export const FACE = '"SUIT Level", "Inter Level", sans-serif', CREW = [];
/** 문장이 길어 말을 더 앞에서 시작하고, 차는 조금 느긋하다. hush: 「시청까지 안내를 시작합니다」가 끝난 뒤에 첫 문장이 나온다 · ease: 천천히 가라는 문장은 알아들으면 차가 늦어지니 그만큼 덜 앞서 말한다 */
export const HAND = { easy: { base: 21, top: 27, lead: 7.6, far: 206, ease: 1.3, hush: 1.9 }, normal: { base: 24, top: 31, lead: 7.6, far: 240, hush: 1.9 }, fast: { base: 28, top: 36, lead: 6.6, far: 240, hush: 1.9 } };
export const keysOf = (p) => p.ids;
export const coach = (known, o) => base(known, { ...o, help, learn, keysOf, early: true });
/** 앱에서 이미 배운 문형인가. 이런 문형은 글과 뜻부터 보이지 않고 먼저 들려준다 */
export const taught = (deck) => { const ids = new Set(deck?.known ?? []); return (key) => ids.has(key); };
/** 길에 함께 있는 차들. 같은 길을 다시 달리면 지난번의 내가 함께 달린다 */
export const crew = (lap, g, keep) => traffic(lap, keep?.time && keep.at === lap.id ? keep.ghost : null);
export const onward = (keep) => { keep.seed += 1; };

export function road(deck, keep) {
  const forms = new Set((deck?.items ?? []).filter((i) => i.id in FORMS).map((i) => i.id)); return buildLap(plan({ seed: keep.seed, weak: deck?.weak ?? [], forms: forms.size ? forms : null }), { gap: 205, lead: 284, run: 182, tail: 130, stop: 58, rise: { namsan: -24 } });
}
/** 문장이 길어, 앞길까지 다섯 걸음이 안 남았거나 빠르게 달리면 급한 판으로 말한다 */
export const taker = (marks) => (g, call) => { const eta = (call.parts[0].s0 - g.s) / Math.max(g.v, 1), k = `${call.id}.0.${g.v > 32 || eta < 5.6 ? 'quick' : 'calm'}`; return marks[k] ? k : marks[`${call.id}.0.calm`] ? `${call.id}.0.calm` : null; };
/** 답을 알 수 있는 낱말이 들리는 때. 고른 녹음과 그 길이도 적어 둔다 */
export function heard(D, take, call, part, g) { const line = D?.vm[(g.talk.take ??= take(g, call))], w = line?.w ?? []; g.talk.long = line?.d; const q = w.find((x) => call.hear && x[0].startsWith(call.hear)) ?? w.at(-1); return q ? q[1] + (q[2] - q[1]) * 0.8 : 2; }
export function dictionary(deck, lang) { const by = new Map((deck?.items ?? []).map((i) => [i.id, i])); return { lang, item: (id) => by.get(id) ?? null, ko: (id) => FORMS[id]?.ko ?? '', mean: (id) => (lang === 'ko' ? FORMS[id]?.easy : by.get(id)?.mean?.[lang] ?? FORMS[id]?.[lang]) ?? '' }; }
export const items = (log, dict) => log.filter((q) => dict.item(q.key)).map((q) => ({ id: q.key, right: q.right, first: q.first, how: q.how, ...(q.ms ? { ms: q.ms } : {}) }));

/** 쉬운 말로 한 번 더 부를 때의 열쇠 */
export const easyKey = (p) => (p.kind === 'turn' ? (p.dir < 0 ? 'L' : 'R') : p.kind === 'after' || p.kind === 'fork' ? p.kind + (p.dir < 0 ? 'L' : 'R') : p.kind);
const WAY = (p) => (p.kind === 'slow' || p.kind === 'fast' ? p.kind : p.dir < 0 ? 'L' : 'R');

/** 도움과 화면을 잇는다. 처음 만난 문형은 말과 함께 글로 찍히고, 익은 문형은 머뭇거릴 때만 글이 뜬다. 답은 문장이 아니라 길이 보여 준다. */
export function prompter({ hud: H, dict }) {
  let until = 0;
  return {
    deal() { until = 0; H.clear(); },
    step({ coach: C, now: c, g, T, view, sound, hold }) {
      const next = sound?.line === 'radio-on' ? g.lap.calls[g.next]?.parts[0] : g.talk?.call.parts[0]; H.hear(sound?.energy ?? 0, next && !(g.result[next.index].level > 0.3) ? next : null);
      const words = (call) => H.words(call);
      if (C.left) { const call = g.lap.calls[C.left.part.call]; H.say(call, T, { all: true, dim: true, form: dict.ko(call.form), mean: dict.mean(call.form) }); until = T + 3.2; }          // 놓친 자리: 길이 휘는 바로 그때 문장과 뜻을 함께 보인다
      if (c && !c.done) {
        const call = g.lap.calls[c.part.call], fresh = c.top === 2;
        if (c.show) { H.say(call, T, { heard: g.t - g.talk.at, times: sound?.data.vm[g.talk.take]?.w, all: !fresh, form: c.mean ? dict.ko(call.form) : '', mean: c.mean ? dict.mean(call.form) : '' }); until = 0; }
        if (c.again || (c.read && c.arrow)) { H.easy(EASY[easyKey(c.part)], WAY(c.part), T); until = 0; }          // 소리가 없는 판에서는 다시 불러 줄 목소리가 없으니, 화살표가 뜰 때에 쉬운 말을 글로 보인다
      } else if (c?.done) { if (!c.gone) { c.gone = T; const seen = H.showing, m = sound?.data.vm[g.talk.take]; H.pour(T, () => view.plate, clamp((m ? m.d - (g.t - g.talk.at) : 0) + 0.3, 0.9, 1.9)); view.say(words(g.lap.calls[c.part.call]), seen ? 0.28 : 0); until = 0; } } else if (until ? T > until : H.showing) { H.hide(T); until = 0; }
      H.guide(c && !c.done && c.how && c.told && (c.part.kind !== 'after' || c.out !== undefined) ? WAY(c.part) : null, T);          // 처음 온 사람에게 손놀림을 한 번 보여 준다. 「나오는 대로」는 나온 뒤에
      return { says: H.showing ? 1 : H.staying ? 0.7 : 0, foot: H.foot, voice: sound?.energy ?? 0, talking: !!sound?.speaking, hold: Math.max(hold ? 0.5 : 0, Math.min(1, Math.abs(g.st) * 1.3), g.hold === 'slow' || g.hold === 'fast' ? 1 : 0) };
    },
  };
}
