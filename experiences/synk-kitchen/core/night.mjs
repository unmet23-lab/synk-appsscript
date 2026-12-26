// 한 판의 차례. 화면과 소리를 모른다. 바깥(화면이나 로봇)은 손의 일(add, take, serve, water, again, peek)을 알려 주고, 여기서는 일어난 일을 emit으로 알린다.
import { ITEMS, finder, wordsOf } from './words.mjs';
import { judge, meets, plenty, troubles } from './judge.mjs';
import { LINES, later, toldBy } from './orders.mjs';

/** 소리 길이를 모를 때의 어림: 한 글자에 0.16초와 쉼 */
const guess = (text) => 0.35 + [...text].filter((c) => /[가-힣]/.test(c)).length * 0.155 + (text.match(/[.!?…,]/g)?.length ?? 0) * 0.16;
/** 머뭇거린다고 보는 때(초). 말도 손도 멈춘 때부터 잰다. 전화는 말이 길고 셈할 것이 있어 틈을 더 준다 */
const LONG = { guest: 7, phone: 10 };
/**
 * 손님이 지금 바라는 것을 적은 쪽지. 처음 주문과, 먹고 나서 우기는 말이 한 장씩이다.
 * off: 말을 바꿔 지운 자리, at: 그 말을 다 들은 때, help: 도움을 받아 알았는가. 재료 이름과 양을 따로 적는다(통의 불빛은 양을 알려 주지 않는다). 자리 -1은 「아무거나」다
 */
const slip = (want) => ({ want, off: new Set(), at: {}, help: Object.fromEntries([-1, ...want.keys()].map((i) => [i, { item: false, amount: false }])) });

export class Night {
  constructor({ orders, at = 0, menu = [], deck = null, emit = () => {}, seconds = null, hints = true, can = () => true } = {}) {
    this.can = can;
    this.orders = orders; this.night = at; this.menu = new Set(Array.isArray(menu) ? menu : []); this.deck = deck; this.emit = emit; this.hints = hints; this.find = finder(deck); this.seconds = (who, line) => seconds?.(who, line) ?? guess(LINES[who][line] ?? '');
    this.t = 0; this.from = 0; this.at = -1; this.g = null; this.pot = {}; this.heat = 0; this.cook = 0; this.fire = false; this.cold = false; this.busy = false; this.results = new Map(); this.keep = []; this.scores = []; this.met = new Set(); this.over = false; this.gen = this.run(); this.w = 0;
  }

  tick(dt) {
    if (this.over) return; this.t += dt; const g = this.g; if (g) { g.idle += dt; g.talk = Math.max(0, g.talk - dt); g.stuck = g.talk > 0 ? 0 : g.stuck + dt; }
    this.heat = Math.max(0, Math.min(1, this.heat + dt * (this.fire ? 1 / 2.4 : this.cold ? -1 / 0.7 : -1 / 5))); if (this.fire && Object.values(this.pot).some((n) => n > 0)) this.cook = Math.min(1, this.cook + dt * this.heat / 3.2);
    for (let i = 0; i < 40; i++) {
      if (typeof this.w === 'number') { if (this.w > 0) { this.w -= dt; if (this.w > 0) return; } } else if (typeof this.w === 'function' && !this.w()) return;
      const r = this.gen.next(); if (r.done) { this.over = true; return; } this.w = r.value ?? 0; if (typeof this.w === 'number' && this.w > 0) return;
    }
  }

  // ───── 손의 일
  /** 손이 움직였다 */
  touch() { if (this.g) this.g.idle = this.g.stuck = 0; }
  /** 손님이 받을 그릇에 든 수. 냄비 속과 이미 담아 낸 것을 더한다 */
  count(item) { return (this.pot[item] ?? 0) + (item === 'gochu' ? 0 : this.g?.bowl[item] ?? 0); }
  room(item) { return this.count(item) < ITEMS[item].max; }
  add(item) {
    const g = this.g; if (!g || !ITEMS[item] || !this.room(item)) return false; this.pot[item] = (this.pot[item] ?? 0) + 1; this.touch(); g.acted = true; g.since.add(item); g.first[item] ??= this.t;
    this.emit('added', { item, n: this.count(item) }); if (g.order.count && ITEMS[item].count && (g.talk <= 0 || g.counting)) { const n = this.count(item); if (LINES[g.who]['n' + n]) this.voice('n' + n, { count: true }); } return true;
  }
  take(item) { const g = this.g; if (!g || !(this.pot[item] > 0)) return false; this.pot[item]--; this.touch(); g.acted = true; if (!this.count(item)) delete g.first[item]; this.emit('taken', { item, n: this.count(item) }); return true; }
  knob(on = !this.fire) { this.fire = on; if (on) this.cold = false; this.touch(); this.emit('fire', { on }); }
  /** 국자로 저으면 빨리 익는다. far는 저은 길이 */
  stir(far) { if (!this.fire) return; this.heat = Math.min(1, this.heat + far * 0.05); this.cook = Math.min(1, this.cook + far * 0.05 * this.heat); if (this.g) { this.g.idle = Math.min(this.g.idle, 0.8); this.g.stuck = 0; } }
  /** 끓어서 맛이 뱄다 */
  get done() { return this.fire && this.heat > 0.72 && this.cook > 0.42; }
  /** 그릇에 담을 수 있는가: 불 위에서 익었고, 손님이 할 말을 다 했고, 냄비에 무언가 있다 */
  ready() { const g = this.g; return !!g && (g.phase === 'cook' || g.phase === 'fix') && this.done && Object.entries(this.pot).some(([k, n]) => k !== 'gochu' && n > 0 || (k === 'gochu' && g.phase === 'fix' && g.since.has('gochu'))) && !this.busy; }
  /** 담아 낸다 */
  serve() { if (!this.ready()) return false; this.g.served = true; this.touch(); this.hush(); return true; }
  /** 되풀이해 말하던 손님이 바라던 것을 받으면 말을 멈춘다 */
  hush() { const g = this.g; if (g.talk > 0 && !g.counting) { g.talk = 0; this.emit('hush', {}); } }
  /** 전화를 받는다 */
  pick() { const g = this.g; if (g?.phase !== 'ring') return false; g.phase = 'in'; return true; }
  /** 국물만 먼저 떠서 컵에 따로 담는다 */
  soup() { const g = this.g; if (!g?.order.phone || g.bowl.soup || !this.ready()) return false; g.bowl.soup = 1; this.touch(); this.emit('soup', {}); return true; }
  water() { const g = this.g; if (!g || g.phase !== 'thirst') return false; g.drank = true; this.hush(); return true; }

  // ───── 다시 듣기와 뜻 보기
  /** 이 조건이 그릇에 이미 들어맞았는가 */
  has(i) { const w = this.g.now.want[i]; if (i < 0) return this.any(); return !!w && w.item !== 'soup' && meets(w, this.count(w.item)) === 'ok'; }
  /** 「아무거나」에 모자라지 않은가. 담아 낼 때의 판정과 같은 셈이다 */
  any() { return plenty(this.g.order.free, Object.fromEntries(Object.keys(ITEMS).map((k) => [k, this.count(k)]))); }
  /** 이 조건에 아직 넣을 것이 남았는가 */
  lacks(i) { const g = this.g, w = g.now.want[i]; if (i < 0) return !this.any(); if (!w || g.now.off.has(i) || w.amt === 'none') return false; if (w.item === 'soup') return w.amt === 'apart' && !g.bowl.soup; return ['missing', 'less'].includes(meets(w, this.count(w.item))); }
  /** 손님에게 다시 물어본다. self는 머뭇거리는 나를 보고 손님이 스스로 한 번 더 말하는 것이고, 그때는 아직 모자란 것만 말한다. 다시 들은 말은 처음에 알아들은 것으로 치지 않는다 */
  again(self = false) {
    const g = this.g; if (!g || g.talk > 0 || g.repeat) return false; let lines = [];
    if (g.phase === 'thirst') lines = [{ line: g.pain }]; else if (g.phase === 'fix') lines = g.fixes.map((line) => ({ line }));
    else if (g.phase === 'order' || g.phase === 'cook') {
      // 하나씩 주고받는 손님은 주문하는 동안 방금 한 말만 되풀이한다. 앞말을 고쳐 한 말이면 그 앞말까지
      const last = g.said.at(-1), step = g.phase === 'order' && (g.order.count || g.order.phone || g.order.read), base = (b, c) => c.drop?.some((i) => b.ask?.includes(i)), all = g.said.filter((b) => (step ? b === last || base(b, last) : b.ask?.length || (b.fire && !this.fire)));
      const left = (b) => (b.fire && !this.fire) || b.ask?.some((i) => this.lacks(i)); const pick = self ? all.filter((b) => left(b) || g.said.some((c) => base(b, c) && left(c))) : all;
      // 뒤에 바꾼 앞말을 다시 할 때는 바꾼 말까지 이어서 한다. 앞말만 들으면 거둔 것을 다시 시킨 줄 안다
      for (const b of g.said) if (pick.includes(b) || lines.some((a) => base(a, b))) lines.push(b);
    }
    if (!lines.length) return false; this.touch(); g.repeat = lines; return true;
  }
  /** 이 말을 다시 들었다. 그 말로 넣을 것이 아직 남아 있었으면 도움을 받은 것이다. 이미 맞춰 둔 것은 되짚어 들은 것뿐이라 치지 않는다 */
  heard(ask) { const { now } = this.g; for (const i of ask ?? []) { const w = now.want[i], h = now.help[i], short = i < 0 ? !this.any() : w.amt === 'none' || w.item === 'soup'; if (short || (i >= 0 && !(this.count(w.item) > 0))) h.item = true; if (short || !this.has(i)) h.amount = true; } }
  /** 낱말의 뜻을 눌러 봤다. 그 말로 넣을 것을 이미 넣은 뒤라면 도움이 아니다 */
  peek(ko) { const g = this.g; if (!g) return; this.touch(); g.now.want.forEach((w, i) => { const x = wordsOf(w), h = g.now.help[i]; if (x.item.includes(ko) && !g.first[w.item]) h.item = true; if (x.amount.includes(ko) && (w.amt === 'none' || !this.has(i))) h.amount = true; }); if (ko === '많이' && g.order.free && !this.any()) g.now.help[-1].amount = true; }

  // ───── 손님의 일
  voice(line, o = {}) { const { g } = this, text = LINES[g.who][line]; if (!text) return 0; const s = this.seconds(g.who, line); g.talk = g.counting ? s : Math.max(g.talk, s); g.counting = !!o.count; this.emit('say', { who: g.who, line, text, seconds: s, read: !!g.order.read, ...o }); return s; }
  /** 한마디 한다. cut이 참이 되면 다 듣지 않고 넘어간다 */
  *say(line, o, cut = () => false) { const g = this.g; yield () => g.talk <= 0 || cut(); if (cut()) return; if (o?.again) this.heard(o.ask); const s = this.voice(line, o), end = this.t + s + 0.12; if (s) yield () => this.t >= end || cut(); }
  /** 주문하는 말. 처음 나온 재료의 통에는 불빛이 간다 */
  *tell(b, cut) { this.hint(b); yield* this.say(b.line, { ask: b.ask, fire: b.fire }, cut); for (const i of b.ask ?? []) this.g.now.at[i] = this.t; }
  /** 기다리는 동안 다시 물으면 한 번 더 말해 준다. 오래 머뭇거리면 묻지 않아도 스스로 한 번 더 말한다 */
  *until(ok) {
    const g = this.g, long = g.order.phone ? LONG.phone : LONG.guest; let nag = 0;
    for (;;) {
      yield () => ok() || g.repeat || (nag < 3 && g.stuck > long && !this.busy && this.again(true) && this.help() && ++nag); if (!g.repeat) return;
      const lines = g.repeat; g.repeat = null; for (const b of lines) yield* this.say(b.line, { again: true, ask: b.ask }, ok); if (ok()) return; g.idle = 0;
    }
  }

  *run() {
    yield () => this.opened; yield 0.5;
    for (this.at = 0; this.at < this.orders.length; this.at++) yield* this.guest(this.orders[this.at]);
    this.g = null; yield 0.6; this.emit('end', this.result());
  }
  open() { if (this.opened) return; this.opened = true; this.from = this.t; }

  *guest(order) {
    yield () => this.can(order.who);
    const g = this.g = { order, who: order.who, phase: 'in', now: slip(order.want), said: [], bowl: {}, first: {}, since: new Set(), told: new Map(), fixes: [], red: 0, idle: 0, stuck: 0, talk: 0, acted: false, repeat: null, drank: false, served: false };
    this.pot = {}; this.emit('arrive', { who: g.who, order, i: this.at, n: this.orders.length }); if (order.phone) { g.phase = 'ring'; yield () => g.phase === 'in'; this.emit('pickup', {}); yield 0.55; } else yield 0.85; g.phase = 'order';
    // 손이 움직였거나, 방금 한 말이 이미 냄비에 다 들어 있으면 다음 말로 간다
    const did = () => { const ask = g.said.at(-1)?.ask ?? []; return g.acted || (ask.length > 0 && ask.every((i) => this.has(i))); };
    for (const b of order.say.beats) {
      if (b.when === 'idle') yield* this.until(() => did() && g.idle > 1.05 && g.talk <= 0 && !this.busy);
      else if (b.when === 'first') yield* this.until(() => did() && g.idle > 0.3 && g.talk <= 0 && !this.busy);
      else if (b.when === 'boil') yield* this.until(() => this.heat > 0.72 && g.idle > 1.2 && !this.busy);
      for (const i of b.drop ?? []) { g.now.off.add(i); for (const j of b.ask ?? []) if (order.want[j]?.item === order.want[i].item) g.now.help[j].item ||= g.now.help[i].item; } if (b.fire && this.fire) continue;          // 개수만 바꾼 말에는 재료 이름을 알려 준 도움이 이어진다
      g.acted = false; g.idle = 0; g.said.push(b); yield* this.tell(b); if (b.ask?.length && b.ask.every((i) => ['none', 'apart', 'with'].includes(order.want[i]?.amt))) { g.acted = true; g.idle = 0.4; }          // 빼 달라는 말에는 손이 할 일이 없다. 숨 한 번 쉬고 다음 말로 간다
    }
    g.phase = 'cook'; yield* this.dish(true);
    // 먹고 나서 우긴다. 먹은 그릇은 치웠으니 새 쪽지와 새 그릇으로 센다
    if (order.after) { const b = later(order); Object.assign(g, { now: slip(order.after.want), said: [b], bowl: {}, first: {}, told: new Map(), helped: false, phase: 'cook', red: this.pot.gochu ?? 0 }); g.since.clear(); this.touch(); yield* this.tell(b, () => g.served); yield* this.dish(false); }
    // 인사를 하면서 손을 흔들고 간다. 그사이 불이 꺼지고 냄비가 비워진다
    yield () => g.talk <= 0; const bye = this.voice('bye'); yield order.phone ? 0 : 0.12; g.phase = 'out'; if (this.fire) this.knob(false); this.cold = true; this.cook = 0; this.pot = {}; this.emit('leave', { who: g.who, ok: g.good }); yield order.phone ? 0.9 : Math.max(1.42, bye * 0.85);
    this.menu.add(order.id); this.keep.push({ order: order.id, who: g.who, dish: order.dish, ok: g.good, line: g.word });
  }

  /** 담아 내고, 먹고, 어긋났으면 바로 고쳐 준다. main은 처음 시킨 그릇이다 */
  *dish(main) {
    const g = this.g, { order, now } = g, L = LINES[g.who], live = [...now.want.keys()].filter((i) => !now.off.has(i)), want = live.map((i) => now.want[i]);
    for (let turn = 0; turn < 3; turn++) {
      yield* this.until(() => g.served); g.served = false; const moved = { ...this.pot }; for (const [k, n] of Object.entries(this.pot)) if (k !== 'gochu') g.bowl[k] = (g.bowl[k] ?? 0) + n; const gochu = this.pot.gochu ?? 0; this.pot = gochu ? { gochu } : {};
      g.phase = 'taste'; this.emit('serve', { moved, bowl: { ...g.bowl, gochu } }); yield () => !this.busy; const eats = Object.entries(moved).reduce((a, [k, n]) => a + (k === 'pa' || k === 'gochu' ? 0 : n), 0), seconds = order.phone ? 3.5 : 0.9 + 0.62 * Math.max(1, Math.min(4, eats)) + 0.10 * Math.max(0, Math.min(4, eats - 4)); this.emit(order.phone ? 'send' : 'eat', { bowl: { ...g.bowl, gochu }, seconds }); yield seconds + (order.phone ? 0 : 0.15); yield () => !this.busy;          // 많이 담았으면 다 먹을 때까지 기다린다
      const r = judge({ ...order, want }, { ...g.bowl, gochu: Math.max(0, gochu - g.red) }); if (!turn) { this.tally(r, live); if (main) { g.good = r.ok; this.scores.push(r.score); this.emit('judge', { order, r }); } }
      // 이미 말한 어긋남은 되풀이하지 않고, 고쳐 주다 새로 생겼거나 더 심해진 것은 말한다
      const id = (x) => x.kind + x.item, list = troubles(r).filter((x) => x.kind === 'less' || !(g.told.get(id(x)) >= (x.much ?? 1))), short = list.filter((x) => x.kind === 'less'), less = turn < 2 ? short : [];
      for (const x of list.filter((y) => y.kind !== 'less').slice(0, order.phone ? 2 : 9)) {          // 전화로 듣는 후기는 두 마디까지
        const line = x.kind === 'hot' ? 'hot' : x.kind === 'extra' ? 'extra' : `${x.item}-${x.how}`; g.told.set(id(x), x.much ?? 1); g.word ??= L[line]; this.emit('react', x); yield 0.25; yield* this.say(line); if (x.kind === 'hot' && !order.phone) yield* this.thirst(line);
      }
      if (!less.length) { if (r.tears && !g.tears) { g.tears = true; this.emit('react', { kind: 'tears', item: 'gochu', much: 3 }); yield 0.3; yield* this.say('tears'); g.word ??= L.tears; yield* this.thirst('tears'); }
        if (short.length) { this.emit('react', { kind: 'less', items: short.map((x) => x.item), last: true }); yield 0.9; return; }          // 세 번을 담아도 모자라면 더 달라고는 하지 않고 시무룩하게 인사한다
        g.word ??= L.ok; this.emit('react', { kind: 'ok' }); if (!list.length) yield* this.say(turn && L.thanks ? 'thanks' : 'ok'); return; }
      this.emit('react', { kind: 'less', items: less.map((x) => x.item) }); g.fixes = [];
      for (const x of less) { const key = [x.how === 'none' && `${x.item}-none`, `${x.item}-less-${x.gap}`, `${x.item}-less`].find((k) => k && L[k]); if (key) { g.fixes.push(key); g.word ??= L[key]; yield* this.say(key, { fix: x.item }); } }
      if (!g.fixes.length) { this.emit('react', { kind: 'ok' }); return; } g.phase = 'fix'; g.since.clear(); this.touch();
    }
  }
  *thirst(line) { const g = this.g; g.pain = line; g.phase = 'thirst'; g.drank = false; this.touch(); this.emit('thirst', {}); yield* this.until(() => g.drank); this.emit('drink', {}); yield 1.0; yield* this.say('water'); g.phase = 'taste'; }

  // ───── 도움
  /** 처음 나온 재료는 그 통에 불빛이 간다. 앱에서 이미 배운 말(deck.known)은 알려 주지 않는다. 먼저 듣고 해 보게 하고, 머뭇거리면 그때 돕는다(help). 배운 말을 모를 때는 묶음에 있는 말에 떠올릴 틈을 준다 */
  hint(b) { if (!this.hints) return; for (const i of b.ask ?? []) { const w = this.g.now.want[i], it = w && ITEMS[w.item]; if (!it || this.met.has(w.item) || w.amt === 'none') continue; this.met.add(w.item); const word = this.find(it.ko), known = this.deck?.known; if (this.count(w.item) > 0 || (word && known?.includes(word.id))) continue; this.emit('hint', { item: w.item, wait: word && !known ? 2.6 : 0.9, i }); } }
  /** 오래 머뭇거리면 아직 모자란 재료의 통에도 불빛이 간다 */
  help() { const g = this.g, lit = (item, i) => { if (ITEMS[item]) this.emit('hint', { item, wait: 1.0, i }); }; if (!this.hints || g.phase === 'thirst') return true; g.helped = true; if (g.phase === 'fix') for (const k of g.fixes) lit(k.split('-')[0], null); else for (const i of new Set(g.said.flatMap((b) => b.ask ?? []))) if (this.lacks(i)) lit(g.now.want[i]?.item, i); return true; }
  /** 통에 불빛이 켜졌다. 아직 넣지 않은 재료라면 그 이름은 도움을 받아 안 것이다 */
  hinted(i) { const g = this.g, w = g?.now.want[i]; if (w && !g.first[w.item]) g.now.help[i].item = true; }

  /**
   * 앱에 돌려줄 말의 기록. 그 말을 몰랐다면 못 했을 순간만 적는다. 손님이 정말로 한 말만 적고, 같은 말이 한 그릇에 두 번 나오면 둘 다 맞아야 맞은 것이다.
   * 시키지 않은 것까지 섞인 그릇에서는 맞은 말을 적지 않는다(이것저것 넣다 보면 들어맞는다). 빼 달라는 말은 가만히 있어도 맞으니, 다른 말까지 다 맞춘 그릇에서만 알아들은 것으로 친다.
   */
  tally(r, live) {
    const g = this.g, { now, order } = g, how = order.read ? 'read' : 'hear', clean = !r.extra.length, whole = r.ok && live.some((i) => ITEMS[now.want[i].item] && now.want[i].amt !== 'none'), got = new Map(), blank = new Set();
    const put = (kos, right, help, i) => { const it = kos.map((ko) => this.find(ko)).find(Boolean), was = got.get(it?.id); if (!it) return; if (was) { was.right &&= right; was.first &&= !help; return; } const t0 = now.at[i] ?? this.t, t1 = g.first[now.want[i]?.item] ?? this.t; got.set(it.id, { id: it.id, right, first: !help, how, ms: Math.max(0, Math.round((t1 - t0) * 1000)) }); };
    live.forEach((i, j) => {
      const w = now.want[i], m = r.marks[j], x = wordsOf(w, toldBy(g.who, g.said, i)), h = now.help[i]; if (w.amt === 'none') { if (whole || !m.ok) put(x.amount, m.ok, h.amount, i); return; }
      if (!m.have && ITEMS[w.item]) blank.add(x.amount.map((ko) => this.find(ko)).find(Boolean)?.id); if (x.item.length) { if (!m.have) { put(x.item, false, h.item, i); return; } if (clean) put(x.item, true, h.item, i); } if (clean || !m.ok) put(x.amount, m.ok, h.amount, i);
    });
    const any = r.marks.find((m) => m.i < 0); if (any && order.free !== true && toldBy(g.who, g.said, -1).includes('많이')) put(['많이'], any.ok, now.help[-1].amount, -1);
    for (const [id, x] of got) if (!(x.right && blank.has(id)) && !this.results.has(id + how)) this.results.set(id + how, x);
  }

  result() {
    const seconds = Math.max(1, Math.round(this.t - this.from));
    return { game: 'kitchen', deck: this.deck?.id ?? '', seconds, items: [...this.results.values()], keep: { kind: 'bowls', night: this.night + 1, menu: [...this.menu], bowls: this.keep } };
  }
}
