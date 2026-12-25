'use strict';
/* 솔리오 표준을 마구 흔든다. 정해 둔 상황이 아니라 무작위로 적고, 누르고, 끄고, 깨고, 끊는다. 무엇을 해도 지킬 것을 걸음마다 본다.
   node desktop/tests/standard/흔들기.cjs <답장|장부|점검> [판 수] [시작 번호] [걸음]   번호가 같으면 같은 차례로 흔든다 */
const assert = require('node:assert/strict'), fs = require('node:fs');
const {A, B, MIN, HOUR, DAY, T0, home, sweep, wait, until, oops, world, mortal, fileOf, twinOf, cut, readJson, marks, on, office, writer} = require('./세상.cjs');
const {replyCard, book, dues, slips, paid, watchCard, CK} = require('./본보기카드.cjs');
const ID = 'reply-sample', BK = 'shop-book', DN = 'due-notice', SL = 'slips';
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const paths = {}, sound = f => { try { JSON.parse(fs.readFileSync(f, 'utf8')); return true; } catch { return false; } };

/* ── 답장: 문의가 오고, 가격이 바뀌고, 보내다 끊긴다. 두 번 나가거나, 옛 가격으로 나가거나, 놓치거나, 적으신 것이 사라지면 안 된다 ── */
async function shake(seed, steps) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], w = world(), u = home('f' + seed), trail = paths[seed] = [], F = fileOf(u, ID), TWIN = twinOf(u, ID);
  let screen = null; const paint = async e => { const f = await e.look(ID); if (e === s) screen = f; }; // 화면: 알림이 올 때만 새로 읽는다
  const model = {prices: 30000, inbox: [], hand: new Map(), old: []}; let s, life, next = 1;
  const boot = () => { // 앱을 켠다. 앞의 앱은 그 순간 숨이 끊긴다
    life?.kill(); const me = life = mortal(w);
    let e; s = e = w.wire(u, [{...replyCard({went: async (_, key) => (w.net === 'off' || w.blind ? null : w.sent.some(x => x.key === key)), draft: writer(w, (_, d) => d.prices[0]), send: office(w, false, () => !me.dead)}), limitMs: 250}], {io: me.io, onChanged: () => { if (!me.dead) void paint(e); }}); void paint(e);
  };
  const check = (f, what) => {
    assert.ok(['first', 'working', 'ready', 'done', 'stopped'].includes(f.state), what + ': 얼굴이 다섯 밖');
    assert.ok(f.ok || (f.why?.say && !/[{}]|undefined/.test(f.why.say)), what + ': 까닭 없이 멈춤');
    assert.equal(new Set(w.sent.map(x => x.key)).size, w.sent.length, what + ': 같은 손님께 두 번 나감 ' + trail.slice(-12).join(' > '));
    for (const x of w.sent) assert.ok(x.price === x.now || x.hand, what + ': 옛 가격으로 나감 ' + trail.slice(-12).join(' > '));
    return f;
  };
  const push = w.sent.push.bind(w.sent); w.sent.push = x => push({...x, now: model.prices, hand: /^손수/.test(x.body)});
  boot();
  const mine = async what => { const f = check(await s.look(ID), what); if (f.mine) { const got = JSON.stringify([f.mine.prices[0] ?? 30000, f.mine.inbox]), want = JSON.stringify([model.prices, model.inbox]); assert.ok(got === want || model.maybe === got, what + ': 적으신 것이 사라짐 ' + got + ' / ' + want + ' ' + trail.slice(-12).join(' > ')); if (got !== want) [model.prices, model.inbox] = JSON.parse(got); model.maybe = null; for (const [k, body] of model.hand) if (f.mine.inbox.includes(k) && !w.sent.some(x => x.key === k)) assert.equal(on(f, k)?.value?.body, body, what + ': 손수 고치신 글이 사라짐 ' + trail.slice(-12).join(' > ')); } return f; };
  const set = async (name, v) => { const f = check(await s.edit(ID, name, v), '적기'); if (f.ok || f.why.key === 'UNSURE') { if (name === 'prices') model.prices = v[0]; else model.inbox = v; } return f; };
  await set('prices', [30000]);
  const ops = {
    async 메일() { await set('inbox', [...model.inbox, 'm' + next++]); },
    async 가격() { await set('prices', [10000 + Math.floor(r() * 90) * 1000]); },
    async 시계() { w.t += Math.floor(r() * 9 + 1) * MIN; await s.tick(); },
    async 준비() { const f = check(await s.turn(ID), '준비'); if (f.ok && f.state !== 'working') assert.ok(f.mine.inbox.every(m => on(f, m) || w.sent.some(x => x.key === m)), '준비했는데 목록에 없는 문의가 있음 ' + trail.slice(-12).join(' > ')); },
    async 적기되돌림() { const f = await s.look(ID); if (!f.back) return; const g = check(await s.undo(ID, {seen: f.rev}), '적기되돌림'); if (g.ok || g.why.key === 'UNSURE') [model.prices, model.inbox] = [g.mine.prices[0] ?? 30000, g.mine.inbox]; },
    async 누름() { const f = await s.look(ID); if (f.items.length) check(await s.press(ID, {seen: r() < 0.3 ? marks(f) : pick(f.items).mark}), '누름'); },
    async 두번누름() { const f = await s.look(ID); if (f.items.length) { const seen = pick(f.items).mark; (await Promise.all([s.press(ID, {seen}), s.press(ID, {seen}), s.turn(ID)])).forEach(x => check(x, '두번누름')); } },
    async 옛것누름() { if (model.old.length) check(await s.press(ID, {seen: pick(model.old)}), '옛것누름'); },
    async 손수고침() { const f = await s.look(ID), i = f.items.find(x => x.state === 'ready'); if (!i) return; const body = '손수 고친 글입니다. 고맙습니다. ' + next++, g = check(await s.edit(ID, 'item', {seen: i.mark, value: {...i.value, body}}), '손수고침'); if (g.ok || g.why.key === 'UNSURE') model.hand.set(i.key, body); },
    async 치우기() { const f = await s.look(ID); if (f.items.length) check(await s.answer(ID, 'skip', {seen: pick(f.items).mark}), '치우기'); },
    async 치우고오감() { const f = await s.look(ID), i = f.items.find(x => x.state === 'ready'); if (!i) return; check(await s.answer(ID, 'skip', {seen: i.mark}), '치우기'); await ops.가격(); await ops.준비(); if (r() < 0.5) await ops.손수고침(); await ops.적기되돌림(); await ops.준비(); }, // 치우신 뒤 가격을 고치셨다가 되돌리신다
    async 되돌리기() { const f = await s.look(ID), i = f.items.find(x => x.undo); if (i) check(await s.undo(ID, {seen: i.mark}), '되돌리기'); },
    async 그만두기() { void s.turn(ID); await wait(r() * 6); check(await s.answer(ID, 'stop'), '그만두기'); },
    async 누르다꺼짐() { const f = await s.look(ID); if (f.items.length) void s.press(ID, {seen: pick(f.items).mark}); await wait(r() * 12); boot(); },
    async 짓다꺼짐() { void s.turn(ID); await wait(r() * 12); boot(); },
    async 적다꺼짐() { const v = [...model.inbox, 'm' + next++]; model.maybe = JSON.stringify([model.prices, v]); void s.edit(ID, 'inbox', v); await wait(r() * 8); boot(); await mine('적다꺼짐'); },
    async 파일깨짐() { await s.idle(); if (sound(F) && sound(TWIN)) { cut(F); if (r() < 0.8) boot(); await mine('파일깨짐'); } },
    async 짝깨짐() { await s.idle(); if (sound(F) && sound(TWIN)) { cut(TWIN); // 한 번에 한 벌만 깨진다. 두 벌이 함께 깨진 때는 사이트 묶음에 따로 있다
      boot(); await mine('짝깨짐'); } },
    async 인터넷() { w.net = w.net === 'ok' ? 'off' : 'ok'; },
    async 우체국() { w.mode = pick(['ok', 'ok', 'reset', 'refused', 'hang', 'lost']); w.lost = false; },
    async 편지함() { w.blind = !w.blind; },
    async AI() { const k = r(); w.draft = k < 0.5 ? null : k < 0.7 ? () => { throw oops('SERVER'); } : k < 0.85 ? () => ({body: '네'}) : (_, m) => { if (r() < 0.5) throw new TypeError('버그'); return {to: m, body: '안녕하세요. 문의 주셔서 고맙습니다.', price: model.prices}; }; },
    async 계정() { const g = w.gen; w.user = B; w.gen = g + 1; const f = check(await s.look(ID), '남의 계정'); assert.ok(!f.items.length && !f.mine?.inbox?.length, '남의 계정에 보임'); w.user = null; check(await s.press(ID, {seen: 'x'}), '로그아웃'); w.user = A; w.gen = g + 2; s.accountChanged(); },
    async 공간() { w.full = true; const v = [...model.inbox, 'm' + next++], f = await s.edit(ID, 'inbox', v); check(f, '공간'); assert.ok(!f.ok); w.full = false; },
  };
  const names = Object.keys(ops), often = ['메일', '시계', '시계', '준비', '누름', '누름', '누름'];
  for (let i = 0; i < steps; i++) {
    const op = r() < 0.45 ? pick(often) : pick(names); trail.push(op); await ops[op](); await s.idle(); let f = await mine(op);
    for (let k = 0; k < 100 && screen?.state !== f.state; k++) { await wait(3); f = await s.look(ID); } assert.equal(screen?.state, f.state, op + ': 화면이 옛 얼굴에 멈춤 ' + trail.slice(-6).join(' > ')); model.old.push(...marks(f)); if (model.old.length > 60) model.old.splice(0, 30);
  }
  // 마지막에는 모두 정상으로 돌려놓고, 사장님이 하나도 답하지 않아도 스스로 제자리로 오는지 본다
  w.net = 'ok'; w.mode = 'ok'; w.blind = false; w.draft = null; boot(); if (!(await s.look(ID)).mine.prices.length) await set('prices', [30000]); // 처음 적으신 가격까지 되돌리셨으면 적으시기 전이라 멈춰 있는 것이 맞다
  for (let i = 0; i < 4; i++) { w.t += 25 * HOUR; await s.tick('open'); await s.idle(); }
  let f = await mine('끝'); check(await s.press(ID, {seen: marks(f)}), '끝'); w.t += 10 * MIN; await s.tick('open'); f = await mine('끝');
  assert.ok(f.ok && f.items.every(i => ['done', 'skip'].includes(i.state)), `끝에 제자리로 오지 못함: ${JSON.stringify([f.why, f.items.map(i => i.state)])} ${trail.slice(-15).join(' > ')}`);
  const waits = new Set(f.items.filter(i => i.state !== 'done').map(i => i.key)), sent = new Set(w.sent.map(x => x.key));
  assert.ok(model.inbox.every(m => sent.has(m) || waits.has(m)), '놓친 문의가 있음: ' + model.inbox.filter(m => !sent.has(m) && !waits.has(m)).join());
  life.kill(); return {sent: w.sent.length, mails: model.inbox.length, away: model.inbox.filter(m => !sent.has(m)).length};
}

/* ── 장부: 사장님이 적고, 두 번 누르고, 옛 화면에서 누르고, 되돌리고, 영수증을 넣고, 그 사이 끄고 깨고 막는다. 걸음마다 장부가 한 글자도 다르지 않은지 본다 ── */
async function shakeBook(seed, steps) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], w = world(), u = home('g' + seed), trail = paths[seed] = [], F = fileOf(u, BK), TWIN = twinOf(u, BK);
  let now = {orders: [], spends: []}, past = [], maybe = null, s, life, next = 1, count = {적기: 0, 되돌리기: 0}; w.slips = [];
  const leftOf = id => { const o = now.orders.find(x => x.id === id); return o && o.total - paid(o); };
  const boot = () => { life?.kill(); const me = life = mortal(w); s = w.wire(u, [book(), dues({send: office(w, false, () => !me.dead), now: w.now, more: {went: async (_, key) => (w.net === 'off' ? null : w.sent.some(x => x.key === key)), limitMs: 250}}), slips({list: () => w.slips})], {io: me.io}); };
  const push = w.sent.push.bind(w.sent); w.sent.push = x => push({...x, want: leftOf(x.key)});
  const tell = () => trail.slice(-12).join(' > ');
  const check = (f, what) => { assert.ok(f.ok || (f.why?.say && !/[{}]|undefined/.test(f.why.say)), what + ': 까닭 없이 멈춤'); assert.equal(new Set(w.sent.map(x => x.key)).size, w.sent.length, what + ': 같은 안내가 두 번 나감 ' + tell()); for (const x of w.sent) assert.equal(x.left, x.want, what + ': 옛 금액의 안내가 나감 ' + tell()); return f; };
  const mine = async what => {
    const f = check(await s.look(BK), what), got = JSON.stringify([f.mine.orders, f.mine.spends]);
    if (maybe && got === JSON.stringify([maybe.now.orders, maybe.now.spends])) ({now, past} = maybe); maybe = null;
    assert.equal(got, JSON.stringify([now.orders, now.spends]), what + ': 장부가 어긋남 ' + tell()); assert.equal(f.back?.name ?? null, past.at(-1)?.name ?? null, what + ': 되돌릴 것이 어긋남 ' + tell());
    const g = check(await s.look(SL), what); for (const i of g.items) assert.equal(i.state === 'done', now.spends.some(x => x.slip === i.key), what + ': 영수증과 장부가 어긋남 ' + tell());
    return f;
  };
  const after = (name, change) => { const n = structuredClone(now); change(n); return {now: n, past: [...past, {name, data: now}].slice(-5)}; }, back = () => (past.length ? {now: past.at(-1).data, past: past.slice(0, -1)} : null), take = v => { ({now, past} = v); };
  const jobs = { // 적을 것 하나를 고른다: [적기 이름, 적을 것, 적힌 뒤의 장부]
    order() { const o = {id: 'o' + next, who: 'c' + next++, total: 10000 + Math.floor(r() * 90) * 1000, due: r() < 0.6 ? T0 - HOUR : T0 + 90 * 864e5}; return ['order', o, after('order', n => { n.orders.push({...o, pays: []}); })]; },
    pay() { const o = pick(now.orders.filter(x => leftOf(x.id) > 1000)); if (!o) return jobs.order(); const amount = 1000 * Math.ceil(r() * (leftOf(o.id) / 1000)); return ['pay', {id: o.id, amount}, after('pay', n => { n.orders.find(x => x.id === o.id).pays.push(amount); })]; },
    drop() { const o = pick(now.orders); return o ? ['drop', o.id, after('drop', n => { n.orders = n.orders.filter(x => x.id !== o.id); })] : jobs.order(); },
  }, job = () => jobs[pick(['order', 'order', 'pay', 'pay', 'pay', 'drop'])](), rev = async () => (await s.look(BK)).rev;
  const ready = async () => pick((await s.look(SL)).items.filter(i => i.state === 'ready')), put = i => after('spend', n => { n.spends.push({slip: i.key, amount: i.value.amount}); });
  const ops = {
    async 적기() { const [name, v, a] = job(), f = check(await s.edit(BK, name, v), '적기'); assert.ok(f.ok, '적기가 막힘: ' + f.why?.key + ' ' + tell()); take(a); count.적기++; },
    async 두번적기() { const [name, v, a] = job(), seen = await rev(); (await Promise.all([s.edit(BK, name, v, {seen}), s.edit(BK, name, v, {seen})])).forEach(f => assert.ok(check(f, '두번적기').ok)); take(a); assert.ok((await s.edit(BK, name, v, {seen})).ok); },
    async 옛화면() { const old = await rev(); await ops.적기(); const [name, v] = jobs.order(), f = check(await s.edit(BK, name, v, {seen: old}), '옛화면'); assert.equal(f.why?.key, 'CHANGED', '옛 화면에서 적힘 ' + tell()); },
    async 틀린적기() { const o = pick(now.orders); if (o) assert.ok(!check(await s.edit(BK, 'split', [...(leftOf(o.id) > 0 ? [{id: o.id, amount: 1}] : []), {id: o.id, amount: 9e9}]), '틀린적기').ok); },
    async 되돌리기() { const seen = await rev(), b = back(), [f] = await Promise.all([s.undo(BK, {seen}), s.undo(BK, {seen})]); assert.equal(check(f, '되돌리기').ok, !!b); if (b) { take(b); count.되돌리기++; } },
    async 영수증() { w.slips.push({id: 'r' + next++, amount: 1000 * Math.ceil(r() * 50)}); check(await s.turn(SL), '영수증'); },
    async 넣기() { const i = await ready(); if (i) { (await Promise.all([s.press(SL, {seen: i.mark}), s.press(SL, {seen: i.mark})])).forEach(f => assert.ok(check(f, '넣기').ok, '넣기가 막힘 ' + f.why?.key + ' ' + tell())); take(put(i)); } },
    async 넣은것되돌리기() { const i = (await s.look(SL)).items.find(x => x.undo && x.state === 'done'); if (i) { assert.ok(check(await s.undo(SL, {seen: i.mark}), '넣은것되돌리기').ok); take(back()); } },
    async 안내() { const f = await s.look(DN); if (f.items.length) check(await s.press(DN, {seen: pick(f.items).mark}), '안내'); },
    async 적자마자안내() { const f = await s.look(DN); await ops.적기(); if (f.items.length) check(await s.press(DN, {seen: pick(f.items).mark}), '적자마자안내'); },
    async 시계() { w.t += Math.floor(r() * 9 + 1) * MIN; await s.tick(); },
    async 적다꺼짐() { const [name, v, a] = job(); maybe = a; void s.edit(BK, name, v); await wait(r() * 10); boot(); await mine('적다꺼짐'); },
    async 되돌리다꺼짐() { const seen = await rev(); maybe = back(); void s.undo(BK, {seen}); await wait(r() * 10); boot(); await mine('되돌리다꺼짐'); },
    async 넣다꺼짐() { const i = await ready(); if (i) { maybe = put(i); void s.press(SL, {seen: i.mark}); await wait(r() * 12); boot(); await mine('넣다꺼짐'); } },
    async 보내다꺼짐() { const f = await s.look(DN); if (f.items.length) void s.press(DN, {seen: pick(f.items).mark}); await wait(r() * 12); boot(); },
    async 파일깨짐() { await s.idle(); if (sound(F) && sound(TWIN)) { cut(r() < 0.5 ? F : TWIN); boot(); await mine('파일깨짐'); } },
    async 공간() { const [name, v] = jobs.order(); w.full = true; assert.ok(!check(await s.edit(BK, name, v), '공간').ok); w.full = false; },
    async 인터넷() { w.net = w.net === 'ok' ? 'off' : 'ok'; }, async 우체국() { w.mode = pick(['ok', 'ok', 'reset', 'refused', 'hang']); },
    async 계정() { const g = w.gen; w.user = B; w.gen = g + 1; const f = check(await s.look(BK), '남의 계정'); assert.ok(!f.mine?.orders?.length && !f.mine?.spends?.length, '남의 장부가 보임'); w.user = A; w.gen = g + 2; s.accountChanged(); },
  };
  boot(); const names = Object.keys(ops), often = ['적기', '적기', '적기', '넣기', '되돌리기', '안내', '시계', '영수증'];
  for (let i = 0; i < steps; i++) { const op = r() < 0.5 ? pick(often) : pick(names); trail.push(op); await ops[op](); await s.idle(); await mine(op); }
  w.net = 'ok'; w.mode = 'ok'; boot(); for (let i = 0; i < 3; i++) { w.t += 25 * HOUR; await s.tick('open'); await s.idle(); }
  for (let i; (i = await ready());) { await s.press(SL, {seen: i.mark}); take(put(i)); } await s.idle(); const f = await s.look(DN); check(await s.press(DN, {seen: marks(f)}), '끝'); await s.idle(); await mine('끝');
  assert.deepEqual(now.spends.map(x => x.slip).sort(), w.slips.map(x => x.id).sort(), '영수증이 빠지거나 두 번 들어감'); const sent = new Set(w.sent.map(x => x.key)); assert.ok(now.orders.every(o => sent.has(o.id) || leftOf(o.id) === 0 || o.due > w.t), '놓친 안내가 있음');
  life.kill(); return {적기: count.적기, 되돌리기: count.되돌리기, 영수증: w.slips.length, 안내: w.sent.length};
}

/* ── 점검: 문제가 생기고, 풀리고, 다른 것으로 바뀌고, 보이지 않는다. 같은 규칙을 엔진과 따로 한 번 더 적어 두고(model) 걸음마다 얼굴이 그것과 같은지 본다.
   거짓 안심(문제가 있는데 괜찮다), 거짓 경고(인터넷 탓을 사이트 탓으로), 되살아난 넘김, 사라진 넘김, 묵은 점검이 하나라도 있으면 걸린다 ── */
const KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];
async function shakeCheck(seed, steps) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], w = world(), u = home('k' + seed), trail = paths[seed] = [], F = fileOf(u, CK), TWIN = twinOf(u, CK), count = {점검: 0, 넘김: 0, 부름: 0};
  const real = Object.fromEntries(KEYS.map(k => [k, {call: 0, kind: 'x'}])), hidden = new Set(); // 진짜 세상. hidden은 이번에 보이지 않는 것
  const aware = seed % 2 === 1; let model = {keys: [], items: new Map(), skips: new Map(), at: null}, runs = [], s, life, last = null, cold = false, torn = false, tap = null; w.fall = null; // aware: 왜 불렸는지(cause)를 읽고 앱의 소식에는 이미 읽어 둔 것만 보는 카드. 읽지 않는 카드와 번갈아 흔든다. cold: 막 켰거나 계정이 바뀌어 외운 것이 없다. torn: 켜 둔 채 파일이 깨져 언제든 파일에서 다시 읽을 수 있다. tap: 방금 누르신 건
  const copy = m => ({keys: [...m.keys], items: new Map([...m.items].map(([k, v]) => [k, {...v}])), skips: new Map([...m.skips].map(([k, v]) => [k, {...v}])), at: m.at}), tell = () => trail.slice(-14).join(' > ');
  const card = () => watchCard(w, {outside: '사이트', when: {off: ['on accounts'], low: ['daily own', 'bad 15m', 'on accounts'], mid: ['daily own', 'open 6h', 'bad 15m', 'on accounts'], high: ['open 6h', 'every 60m', 'bad 15m', 'on accounts']}, limitMs: 2000,
    reads: [{say: '볼 것', must: true, has: d => d.keys.length > 0}], keeps: {v: 1, empty: () => ({version: 1, keys: []}), good: d => (Array.isArray(d.keys) ? {data: d} : null)}, edits: {keys: (d, v) => ({...d, keys: v})},
    async prepare(ctx, d) {
      const list = d.keys.filter(k => real[k] && (!ctx.only || ctx.only.includes(k))).map(k => (hidden.has(k) ? {key: k, missed: 'SLOW'} : {key: k, value: {...real[k]}})), run = {only: ctx.only, list, t: ctx.now, net: w.net, fall: w.fall, light: aware && ctx.cause === 'accounts'}; runs.push(run); w.t += 1; count.점검++;
      if (r() < 0.3) await wait(r() * 5);
      if (w.fall) throw oops(w.fall); return list;
    }});
  const boot = () => { life?.kill(); life = mortal(w); s = w.wire(u, [card()], {io: life.io}); cold = true; torn = false; };
  /* 한 회차의 결과를 규칙대로 넣는다. 까닭을 읽는 카드가 앱의 소식으로 돈 회차(light)는 이미 읽어 둔 것만 보았을 수 있어, 그대로인 건을 본 때와 모두 본 때를 새로 적지 않는다. 읽지 않는 카드는 소식에도 모두 새로 본다 */
  function take(m, {only, list, t, net, fall, light}) {
    const calm = i => { const o = m.items.get(i.key); return !i.missed && !i.value.call && !!o?.value && !o.stop && o.value.call === i.value.call; }; // 괜찮던 것이 그대로 괜찮다
    if (fall || (net !== 'ok' && !list.every(calm))) return m; // 통째로 막혔거나, 인터넷 탓일 수 있으면 앞의 것이 그대로다
    const n = copy(m), got = new Map(list.map(i => [i.key, i])), whole = !only || m.at === null;
    for (const k of whole ? new Set([...m.items.keys(), ...got.keys()]) : only) {
      const i = got.get(k), old = m.items.get(k), skip = n.skips.get(k);
      if (!i) { n.items.delete(k); n.skips.delete(k); continue; }
      const seen = old?.known ?? old?.at ?? t, from = skip && skip.at - seen > 7 * DAY ? skip.at : seen;
      if (skip && (i.missed ? old?.value?.call : i.value.call) === 2 && t - from > 7 * DAY) n.skips.delete(k); // 넘기신 급한 것을 이레 넘게 보지 못했다. 마지막으로 본 때부터 세고(볼 수 없던 동안은 본 것이 아니다), 이레가 지난 뒤에 넘기셨으면 넘기신 때부터 센다
      if (i.missed) { n.items.set(k, {value: old?.value ?? null, at: old?.at ?? null, known: old?.known, stop: true}); continue; }
      const as = light && old?.value && !old.stop && JSON.stringify(old.value) === JSON.stringify(i.value);
      n.items.set(k, as ? old : {value: i.value, at: t, stop: false, ...(i.value.call === null && old ? {known: old.known ?? old.at ?? t} : {})});
      if (!skip || i.value.call === null) continue;
      if (!i.value.call || i.value.kind !== skip.kind || i.value.call > skip.call) n.skips.delete(k); else skip.call = i.value.call;
    }
    if (whole && !(light && m.at !== null)) n.at = t; return n;
  }
  const want = ({value, stop}, skip) => (skip && value?.call ? 'skip' : value && !stop && value.call === null ? 'blind' : !value || (stop && !value.call) ? 'stopped' : value.call ? 'ready' : 'fine');
  const show = m => JSON.stringify([...m.items].map(([k, i]) => [k, want(i, m.skips.get(k)), i.at, i.value]).sort()), seenOf = f => JSON.stringify(f.items.map(i => [i.key, i.state, i.at, i.value]).sort());
  /* 달라진 것이 없으면 디스크에는 한 시간에 한 번만 쓴다. 그래서 막 켰거나 파일에서 다시 읽은 뒤에는 「본 때」만 한 시간까지 옛것일 수 있다. 값과 상태와 넘김은 그때도 같아야 한다 */
  const near = (a, b) => a === b || ((cold || torn) && a !== null && b !== null && b <= a && a - b < HOUR);
  const fits = (m, f) => JSON.stringify(m.keys) === JSON.stringify(f.mine?.keys) && m.items.size === f.items.length && near(m.at, f.at) && f.items.every(i => { const x = m.items.get(i.key); return !!x && want(x, m.skips.get(i.key)) === i.state && JSON.stringify(x.value) === JSON.stringify(i.value) && near(x.at, i.at); });
  async function same(what, maybe = []) { // maybe: 하는 중에 껐으면 되었을 수도, 안 되었을 수도 있다
    await s.idle(); for (const run of runs) model = take(model, run); runs = [];
    const f = await s.look(CK); assert.ok(['first', 'ready', 'done', 'stopped'].includes(f.state), what + ': 얼굴이 다섯 밖 ' + f.state); assert.ok(f.ok || (f.why?.say && !/[{}]|undefined/.test(f.why.say)), what + ': 까닭 없이 멈춤');
    if (f.need && !model.keys.length) model = {keys: [], items: new Map(), skips: new Map(), at: null}; // 볼 것을 모두 지우셨으면 앞의 경고도 내려간다
    const hit = [model, ...maybe].find(m => fits(m, f));
    assert.ok(hit, `${what}: 얼굴이 규칙과 다름\n본 것 ${seenOf(f)} ${JSON.stringify(f.mine)}\n규칙 ${show(model)} ${JSON.stringify(model.keys)}\n${tell()}`); model = copy(hit); if (cold || torn) { model.at = f.at; for (const i of f.items) model.items.get(i.key).at = i.at; cold = false; }
    assert.equal(f.left, f.items.filter(i => i.needs).length); assert.equal(f.passed, f.items.filter(i => i.state === 'skip').length); assert.ok(f.items.every(i => !i.needs || i.button || i.why?.button), what + ': 부르면서 누르실 것이 없음');
    count.부름 += f.left; last = f; return f;
  }
  const clock = async cause => { const n = runs.length, f0 = last; await s.tick(cause); await s.idle(); assert.ok(runs.length - n <= 1, '한 번 울린 시계에 두 번 돎 ' + tell()); return f0; };
  const ops = {
    async 시계() { w.t += Math.ceil(r() * 9) * MIN; await clock(); const f = await same('시계'); if (w.lv && w.net === 'ok' && !w.fall && f.ok) for (const i of f.items) if (i.state === 'ready' && i.call === 2 && !i.why) assert.ok(w.t - i.at < 15 * MIN + 1000, '급한 것을 다시 보지 않음 ' + tell()); },
    async 오래쉼() { w.t += Math.ceil(r() * 60) * HOUR; await clock('open'); const f = await same('오래쉼'); if (w.lv && w.net === 'ok' && !w.fall && f.ok && f.at) assert.ok(w.t - f.at < 25 * HOUR, '묵은 점검 ' + tell()); },
    async 한주쉼() { w.t += 8 * DAY; boot(); await clock('open'); },
    async 켬() { boot(); w.t += MIN; await clock('open'); },
    async 돌아옴() { w.t += Math.ceil(r() * 90) * 1000; await clock('back'); },
    async 소식() { await clock('accounts'); },
    async 점검() { const f = await s.turn(CK); if (f.ok && f.at) assert.ok(f.items.every(i => i.why || i.state === 'skip' || i.at === f.at), '누르셨는데 새로 보지 않은 것이 있음 ' + tell()); },
    async 한번에() { await Promise.all([s.turn('*'), s.turn('*', {bot: 'guard'}), s.turn(CK)]); },
    async 세상() { for (let n = Math.ceil(r() * 3); n; n--) { const k = pick(KEYS), x = r(); real[k] = x < 0.08 ? null : {call: x < 0.45 ? 0 : x < 0.55 ? null : x < 0.8 ? 1 : 2, kind: pick(['x', 'y'])}; } },
    async 가림() { const k = pick(KEYS); if (!hidden.delete(k)) hidden.add(k); },
    async 통째() { w.fall = w.fall ? null : pick(['ETIMEDOUT', 'BUG']); }, async 인터넷() { w.net = w.net === 'ok' ? pick(['off', 'portal']) : 'ok'; }, async 강도() { w.lv = Math.floor(r() * 4); },
    async 적기() { const v = KEYS.filter(() => r() < 0.7), f = await s.edit(CK, 'keys', v); assert.ok(f.ok, '적기가 막힘 ' + f.why?.key); model.keys = v; if (r() < 0.7) await s.tick('edit'); },
    async 넘김() { const i = pick(last.items.filter(x => x.needs)); if (!i) return; assert.ok((await s.answer(CK, 'skip', {seen: i.mark})).ok); if (i.value) { model.skips.set(i.key, {call: i.call, kind: i.value.kind, at: w.t}); count.넘김++; } },
    async 되돌림() { const i = pick(last.items.filter(x => x.state === 'skip')); if (!i) return; assert.ok((await s.undo(CK, {seen: i.mark})).ok); model.skips.delete(i.key); },
    async 다시() { const i = pick(last.items); if (i) assert.ok((await s.answer(CK, 'retry', {seen: i.mark})).ok); },
    async 누름() { const i = pick(last.items.filter(x => x.button)); if (!i) return; const f = await s.press(CK, {seen: i.mark}); assert.ok(f.ok || f.why.key === 'OFFLINE', '누르기가 막힘 ' + f.why?.key + ' ' + tell()); tap = {mark: i.mark, at: w.t}; if (f.ok && r() < 0.7 && real[i.key]) real[i.key] = {call: 0, kind: 'x'}; },
    async 옛것누름() { const i = pick(last.items.filter(x => x.state === 'ready')); if (!i) return; await s.turn(CK); await same('옛것누름'); const now = on(last, i.key), n = w.opened.length, f = await s.press(CK, {seen: i.mark}); if (now?.mark === i.mark) { tap = {mark: i.mark, at: w.t}; return; }
      assert.equal(w.opened.length, n, '옛 화면에서 열림 ' + tell()); if (!(tap?.mark === i.mark && w.t - tap.at < 1000)) assert.equal(f.why?.key, 'CHANGED', '옛 화면에서 눌림 ' + tell()); }, // 방금 누르신 것을 또 누르셨으면 처음 누르신 일의 답을 함께 드린다
    async 점검하다꺼짐() { await same('앞'); const p = s.turn(CK); await wait(r() * 8); boot(); void p; const m = runs.reduce(take, copy(model)); runs = []; await same('점검하다꺼짐', [m]); },
    async 적다꺼짐() { await same('앞'); const v = KEYS.filter(() => r() < 0.7); void s.edit(CK, 'keys', v); await wait(r() * 8); boot(); await same('적다꺼짐', [{...copy(model), keys: v}]); },
    async 넘기다꺼짐() { await same('앞'); const i = pick(last.items.filter(x => x.needs && x.value)); if (!i) return; void s.answer(CK, 'skip', {seen: i.mark}); await wait(r() * 8); boot(); const m = copy(model); m.skips.set(i.key, {call: i.call, kind: i.value.kind, at: w.t}); await same('넘기다꺼짐', [m]); },
    async 파일깨짐() { // 짝은 적으신 것과 넘기신 것, 부르거나 못 본 건이 달라졌을 때만 쓴다. 되살리면 괜찮은 건은 조금 옛것일 수 있어도 나머지는 그대로다
      const calls = f => JSON.stringify(f.items.filter(i => i.state !== 'fine').map(i => [i.key, i.mark, i.state, i.why?.key ?? null]).sort()); await same('앞'); const before = calls(last); if (!sound(F) || !sound(TWIN)) return; const main = r() < 0.6; cut(main ? F : TWIN); if (r() < 0.7) boot(); else torn = true; const f = await s.look(CK); assert.ok(f.ok || f.why.key === last.why?.key, `되살리지 못함 ${f.why?.key} ` + tell()); assert.deepEqual(f.mine.keys, model.keys, '적으신 것이 사라짐 ' + tell());
      const skips = readJson(F)._std.acts.filter(a => a.state === 'skip').map(a => [a.key, a.call, a.kind]).sort(), mine = [...model.skips].map(([k, v]) => [k, v.call, v.kind]).sort(); assert.deepEqual(skips, mine, '넘기신 것이 달라짐 ' + tell());
      if (main && f.ok && last.ok) assert.equal(calls(f), before, '부르던 건이 달라짐 ' + tell());
      if (main) { model.items = new Map(f.items.map(i => [i.key, {value: i.value, at: i.at, stop: !!i.why || i.state === 'stopped'}])); model.at = f.at; for (const i of f.items) if (i.state === 'skip' && i.why === null && readJson(F)._std.made.items.find(x => x.key === i.key).stop) model.items.get(i.key).stop = true; }
    },
    async 계정() { const g = w.gen; w.user = B; w.gen = g + 1; s.accountChanged(); const f = await s.look(CK); assert.ok(!f.items.length && !f.mine?.keys?.length, '남의 계정에 보임'); w.user = null; assert.equal((await s.turn(CK)).why.key, 'SIGN_IN'); w.user = A; w.gen = g + 2; s.accountChanged(); cold = true; },
    async 도는사이() { const p = s.turn(CK); await wait(r() * 3); await Promise.all([s.tick('accounts'), s.tick('back'), s.turn(CK), p]); },
  };
  boot(); model.keys = KEYS.slice(0, 4); await s.edit(CK, 'keys', model.keys); await same('처음'); const names = Object.keys(ops), often = ['시계', '시계', '시계', '세상', '세상', '점검', '넘김', '넘김', '누름', '돌아옴', '가림'];
  for (let n = 0; n < steps; n++) { const op = r() < 0.5 ? pick(often) : pick(names); trail.push(op); await ops[op](); await same(op); }
  // 끝에는 모두 정상으로 돌려놓고, 아무것도 누르지 않으셔도 진짜 세상과 같아지는지 본다
  w.net = 'ok'; w.fall = null; hidden.clear(); w.lv = 2; await s.edit(CK, 'keys', KEYS); model.keys = [...KEYS]; for (let n = 0; n < 3; n++) { w.t += 25 * HOUR; await s.tick(n ? 'clock' : 'open'); await same('끝'); }
  assert.ok(last.ok && last.items.length === KEYS.filter(k => real[k]).length && last.items.every(i => i.value.call === real[i.key].call && !i.why), '끝에 진짜 세상과 다름 ' + tell()); life.kill(); return count;
}

const SHAKES = {
  답장: [shake, o => `문의 ${o.mails}건 가운데 답장이 나간 것 ${o.sent}, 사장님이 치우신 것 ${o.away}. 두 번 나간 것과 옛 가격으로 나간 것과 사라진 것과 놓친 것 0`],
  장부: [shakeBook, o => `적은 것 ${o.적기}, 되돌린 것 ${o.되돌리기}, 넣은 영수증 ${o.영수증}, 나간 잔금 안내 ${o.안내}. 두 번 적힌 것과 사라진 것과 옛 금액으로 나간 것 0`],
  점검: [shakeCheck, o => `점검 ${o.점검}번, 넘기신 것 ${o.넘김}, 부른 것 ${o.부름}. 거짓 안심과 거짓 경고와 잘못 되살아난 넘김 0`],
};
/* 여섯 판씩 나란히 흔든다. 한 판이 30초 동안 한 걸음도 나아가지 않으면 「준비 중」에 묶인 것으로 보고 실패로 센다 */
async function shakeMany(name, seeds, steps = 60) {
  const [one, say] = SHAKES[name], fails = [], took = [], sum = {}; let i = 0;
  await Promise.all(Array.from({length: 6}, async () => {
    while (i < seeds.length) {
      const seed = seeds[i++], t0 = Date.now(); let timer;
      try {
        let at = -1, since = Date.now();
        const r = await Promise.race([one(seed, steps), new Promise((_, no) => { timer = setInterval(() => { const n = paths[seed]?.length ?? 0; if (n !== at) { at = n; since = Date.now(); } else if (Date.now() - since > 30000) no(new Error('30초 동안 한 걸음도 나아가지 않음: ' + paths[seed].slice(-8).join(' > '))); }, 1000); })]);
        for (const k of Object.keys(r)) sum[k] = (sum[k] || 0) + r[k];
      } catch (e) { fails.push(`${seed}번: ${(e.message || String(e)).slice(0, 1500)}${e.code === 'ERR_ASSERTION' ? '' : ' ' + String(e.stack).split('\n')[1]}`); }
      clearInterval(timer); took.push([Date.now() - t0, seed]);
    }
  }));
  took.sort((a, b) => b[0] - a[0]);
  return {fails, say: `${fails.length ? '실패' : '통과'} ${name} ${seeds.length}판, 한 판에 ${steps}걸음. ${fails.length ? `걸린 판 ${fails.length}` : say(sum)}. 오래 걸린 판 ${took.slice(0, 3).map(([ms, seed]) => `${seed}번 ${(ms / 1000).toFixed(1)}초`).join(', ')}`};
}
module.exports = {shakeMany, sweep};

if (require.main === module) {
  let finished = false; process.on('exit', () => { if (!finished) { console.log('실패 시험이 끝나지 않은 채 꺼짐'); process.exitCode = 1; } });
  (async () => {
    const [, , name = '점검', n = '24', from = '1', steps = '60'] = process.argv, {fails, say} = await shakeMany(name, Array.from({length: Number(n)}, (_, i) => Number(from) + i), Number(steps));
    console.log(say); fails.slice(0, 6).forEach(f => console.log('     ' + f)); sweep(); finished = true; process.exit(fails.length ? 1 : 0);
  })().catch(e => { console.error(e); finished = true; process.exit(2); });
}
