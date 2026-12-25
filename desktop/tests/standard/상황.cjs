'use strict';
/* 솔리오 표준의 상황 시험. 한 상황은 [본 것을 적은 말, 맞는가]를 돌려준다. 바깥으로 나가는 연결은 하나도 없다.
   npm test는 tests/solio-standard.test.cjs가 이 파일을 불러 하나씩 돌리고, 손으로는
   node desktop/tests/standard/돌리기.cjs [보내기|이어짐|장부|점검|지킴|저장|기록|사이트] [상황 이름의 한 토막] */
const fs = require('node:fs');
const {need, A, B, MIN, HOUR, DAY, T0, at, home, sweep, wait, until, gate, day, oops, world, mortal, fileOf, twinOf, brokenOf, cut, readJson, over, put, ko, lastLog, marks, on, stateOf, office, writer} = require('./세상.cjs');
const {plainCard, replyCard, book, dues, slips, watchCard, CK} = require('./본보기카드.cjs');
const {STORE} = require('./저장.cjs'), {TRAIL} = require('./기록.cjs'), {SITES} = require('./사이트.cjs');
const {cardProblem, lastDue, nextDue, isDue} = need('standard/solio-card.cjs'), {why} = need('standard/solio-why.cjs'), {hash} = need('standard/solio-keep.cjs');

/* 엔진이 기다려 주는 정한 시간(ms) 하나를 이 상황에서만 짧게 한다. 열 초, 열다섯 초를 진짜로 기다리지 않는다 */
const hasty = async (ms, short, work) => { const here = new (require('node:async_hooks').AsyncLocalStorage)(), real = globalThis.setTimeout; globalThis.setTimeout = (fn, t, ...a) => real(fn, t === ms && here.getStore() ? short : t, ...a); try { return await here.run(true, work); } finally { globalThis.setTimeout = real; } };

/* ── 첫째: 보내는 기능. 가짜 우체국이라 진짜 메일은 나가지 않는다 ── */
const ID = 'reply-sample', MAILS = ['m1', 'm2', 'm3', 'm4', 'm5'];
const post = (u, w, {once = false, uses = false, went = false, more = {}, wire = {}} = {}) => w.wire(u, [{...replyCard({once, went: went ? async (_, key) => (w.blind ? null : w.sent.some(s => s.key === key)) : undefined, draft: writer(w, (ctx, d) => (uses ? ctx.sees.canon.price : d.prices[0])), send: office(w, once)}),
  ...(uses ? {uses: ['canon'], when: ['change', 'every 5m'], reads: [], from: (key, d, sees) => [d.inbox.includes(key), sees.canon.price]} : {}), ...more}], wire);
const ready = async (u, w, mails = ['m1'], o) => { const s = post(u, w, o); await s.edit(ID, 'prices', [30000]); await s.edit(ID, 'inbox', mails); return [s, await s.turn(ID)]; };
const SENDS = {
  async '보내기를 세 번 누름(두 번은 동시에)'() { const w = world(), [s, f] = await ready(home('s1'), w), seen = marks(f)[0]; w.hold = gate(); const p = Promise.all([s.press(ID, {seen}), s.press(ID, {seen})]); await until(() => w.sent.length); await s.look(ID); w.hold.open(); const [a, b] = await p, c = await s.press(ID, {seen}); return [`나간 메일 ${w.sent.length}통`, w.sent.length === 1 && [a, b, c].every(x => x.state === 'done')]; },
  async '보내는 중에 PC가 꺼짐(보낸 편지함을 볼 수 없는 곳)'() { const w = world(), u = home('s2'), [s, f] = await ready(u, w), seen = marks(f)[0]; w.mode = 'hang'; void s.press(ID, {seen}); await until(() => w.sent.length === 1); w.mode = 'ok'; // 꺼진 것으로 치고 새로 켠다
    const s2 = post(u, w), l = await s2.look(ID), again = await s2.press(ID, {seen}), t = await s2.answer(ID, 'went', {seen}); return [`나간 메일 ${w.sent.length}통. ${ko(l)}`, w.sent.length === 1 && l.why?.key === 'UNSURE' && l.items[0].button === null && again.why?.key === 'UNSURE' && t.state === 'done']; },
  async '보내는 중에 PC가 꺼짐(보낸 편지함을 볼 수 있는 곳)'() { const w = world(), u = home('s2b'), [s, f] = await ready(u, w, ['m1'], {went: true}), seen = marks(f)[0]; w.mode = 'hang'; void s.press(ID, {seen}); await until(() => w.sent.length === 1); w.mode = 'ok'; w.t += 6 * MIN; const s2 = post(u, w, {went: true}); await s2.tick('open'); const g = await s2.look(ID);
    const w2 = world(), u2 = home('s2c'), [s3, f3] = await ready(u2, w2, ['m1'], {went: true}); w2.mode = 'lost'; void s3.press(ID, {seen: marks(f3)[0]}); await until(() => w2.lost); w2.mode = 'ok'; const s4 = post(u2, w2, {went: true}), soon = await s4.press(ID, {seen: marks(f3)[0]}); w2.t += 3 * MIN; await s4.tick(); const h = await s4.look(ID); await s4.press(ID, {seen: marks(h)[0]});
    return ['나간 것은 스스로 「보냄」으로 마무리하고, 안 나간 것은 2분 뒤 다시 누를 수 있게 풀림. 여쭙지 않음', w.sent.length === 1 && g.state === 'done' && soon.why?.key === 'UNSURE' && h.items[0].button === '보내기' && w2.sent.length === 1]; },
  async '가게 PC와 집 PC에서 같은 문의에 각각 누름'() { const w = world(), [a, fa] = await ready(home('s2d'), w, ['m1'], {went: true}), [b, fb] = await ready(home('s2e'), w, ['m1'], {went: true}); await a.press(ID, {seen: marks(fa)[0]}); const x = await b.press(ID, {seen: marks(fb)[0]}); return [`나간 메일 ${w.sent.length}통`, w.sent.length === 1 && x.state === 'done']; },
  async '보내는 사이 계정이 바뀜'() {
    const w = world(), [s, f] = await ready(home('s2f'), w, ['m1'], {went: true}), seen = marks(f)[0]; w.hold = gate(); const p = s.press(ID, {seen}); await until(() => w.sent.length === 1); w.user = B; w.gen = 2; s.accountChanged(); const x = await p, b = await s.look(ID); w.hold.open();
    w.user = A; w.gen = 3; s.accountChanged(); w.t += 3 * MIN; await s.tick('open'); const g = await s.look(ID); await s.press(ID, {seen});
    return [`바뀐 계정에는 앞 계정의 것이 안 보이고, 돌아오면 「보냄」으로 마무리. 나간 메일 ${w.sent.length}통`, x.why?.key === 'SWITCHED' && !x.items.length && x.mine === null && !b.items.length && g.state === 'done' && w.sent.length === 1]; },
  async '답장을 짓는 동안 다른 초안을 손수 고침'() {
    const w = world(), [s, f] = await ready(home('s5c'), w); await s.edit(ID, 'inbox', ['m1', 'm2']); w.hold = gate(); const n = w.calls, p = s.turn(ID); await until(() => w.calls > n); const e = await s.edit(ID, 'item', {seen: marks(f)[0], value: {to: 'm1@example.com', body: '제가 직접 고친 글입니다. 고맙습니다.', price: 30000}}); w.hold.open(); await p; const g = await s.look(ID);
    return ['새 답장이 다 지어져도 손수 고친 글은 그대로', e.ok && g.items.length === 2 && g.items[0].yours && g.items[0].value.body.startsWith('제가 직접')]; },
  async '손수 고친 초안의 다음 답장만 엉뚱하게 지어짐'() {
    const w = world(); let sick = false; const s = w.wire(home('s5d'), [plainCard('draft', {good: v => typeof v?.body === 'string', edits: {ask: (d, v) => ({...d, ask: v})}, prepare: async () => ['a', 'b'].map(key => ({key, value: {body: sick && key === 'a' ? null : key + ' 답장'}}))})]), f = await s.turn('draft'); await s.edit('draft', 'item', {seen: on(f, 'a').mark, value: {body: '제가 고친 글'}}); sick = true; await s.edit('draft', 'ask', 1); const g = await s.turn('draft');
    return [`고치신 글은 그대로 남음. 「${on(g, 'a')?.note}」`, on(g, 'a')?.value.body === '제가 고친 글' && on(g, 'a').yours && /한 번 더 봐/.test(on(g, 'a').note) && on(g, 'b').value.body === 'b 답장']; },
  async '같은 건을 두 번 치우고 한 번 되돌림'() {
    const w = world(), [s, f] = await ready(home('s5e'), w), seen = marks(f)[0]; await s.answer(ID, 'skip', {seen}); const g = await s.answer(ID, 'skip', {seen}), h = await s.undo(ID, {seen}); await s.press(ID, {seen}); const x = await s.answer(ID, 'skip', {seen}); // 이미 보낸 것을 옛 화면에서 넘김
    return [`되돌리면 바로 다시 섬. 이미 보낸 것을 넘기면: ${ko(x)}`, g.ok && stateOf(g, 'm1') === 'skip' && stateOf(h, 'm1') === 'ready' && w.sent.length === 1 && x.why?.key === 'CHANGED'];
  },
  async '받는 쪽이 같은 것을 한 번만 받는 곳'() { const w = world(), u = home('s3'), [s, f] = await ready(u, w, ['m1'], {once: true}), seen = marks(f)[0]; w.mode = 'hang'; void s.press(ID, {seen}); await until(() => w.sent.length === 1); w.mode = 'ok'; const again = await post(u, w, {once: true}).press(ID, {seen}); return [`나간 메일 ${w.sent.length}통, 여쭙지 않고 마무리`, w.sent.length === 1 && again.state === 'done']; },
  async '보내다가 연결이 끊김'() { const w = world(), [s, f] = await ready(home('s3b'), w), seen = marks(f)[0]; w.mode = 'reset'; const x = await s.press(ID, {seen}); w.mode = 'ok'; const y = await s.press(ID, {seen}), z = await s.answer(ID, 'not-went', {seen}); await s.press(ID, {seen}); return ['나갔는지 모르면 멈추고, 안 나갔다고 하시면 그때 다시 보냄', x.why?.key === 'UNSURE' && y.why?.key === 'UNSURE' && z.items[0].button === '보내기' && w.sent.length === 2]; },
  async '받은 뒤 저쪽이 연결을 끊은 답장을 또 누름'() {
    const got = []; for (const code of ['ERR_HTTP2_STREAM_CANCEL', 'ERR_HTTP2_SESSION_ERROR', 'ERR_SSL_SSL/TLS_ALERT_BAD_RECORD_MAC', 'EPROTO', 'ECONNABORTED']) { const w = world(), [s, f] = await ready(home('s3c'), w, ['m1'], {more: {press: async (_, v, key) => { w.sent.push({key}); throw Object.assign(new TypeError('fetch failed'), {cause: oops(code)}); }}}), seen = marks(f)[0], x = await s.press(ID, {seen}); await s.press(ID, {seen}); got.push([w.sent.length, x.why?.key, !!x.cut, w.log.some(l => l.raw && l.raw === code.replace('/', '_'))].join()); }
    return [`그만두신 것으로 읽지 않고, 나갔는지 여쭙고, 진짜 이름을 적어 둠: ${[...new Set(got)].join(' / ')}`, got.length === 5 && got.every(x => x === '1,UNSURE,false,true')];
  },
  async '가격을 고치자마자 옛 답장을 누름'() { const w = world(), [s, f] = await ready(home('s4'), w); await s.edit(ID, 'prices', [45000]); const x = await s.press(ID, {seen: marks(f)[0]}); return [`나간 메일 ${w.sent.length}통. ${ko(x)}`, w.sent.length === 0 && x.why?.key === 'CHANGED']; },
  async '가게 정보의 가격이 바뀐 뒤 옛 답장을 누름'() { const w = world(), [s, f] = await ready(home('s4b'), w, ['m1'], {uses: true}); w.price = 45000; const x = await s.press(ID, {seen: marks(f)[0]}); await s.idle(); await s.tick('change'); const g = await s.look(ID); return [`0통. 그 자리에서 새 가격으로 다시 지음(AI ${w.ai}번)`, x.why?.key === 'CHANGED' && w.sent.length === 0 && w.ai === 2 && g.items[0].value.price === 45000]; },
  async '이미 답한 문의가 목록에 또 있음'() { const w = world(), [s, f] = await ready(home('s5'), w); await s.press(ID, {seen: marks(f)[0]}); await s.edit(ID, 'inbox', ['m1', 'm2']); const g = await s.turn(ID), n = w.ai; await s.edit(ID, 'prices', [45000]); const h = await s.turn(ID); await s.press(ID, {seen: marks(h)}); return [`새로 선 답장 ${g.items.length}건(새 문의 것만), AI도 ${n}번만. 그 뒤 가격이 바뀌어도 이미 답한 분께는 다시 안 섬`, g.items.length === 1 && g.items[0].key === 'm2' && n === 2 && h.items.length === 1 && w.sent.map(x => x.key).join() === 'm1,m2']; },
  async '손님이 손수 고친 초안'() {
    const w = world(), [s, f] = await ready(home('s5b'), w), mine = {to: 'm1@example.com', body: '제가 직접 고친 글입니다. 고맙습니다.', price: 30000}, e = await s.edit(ID, 'item', {seen: marks(f)[0], value: mine}); await s.edit(ID, 'inbox', ['m1', 'm2']); const g = await s.turn(ID), old = await s.press(ID, {seen: marks(f)[0]});
    await s.edit(ID, 'prices', [45000]); const h = await s.turn(ID), stale = await s.press(ID, {seen: g.items[0].mark}); await s.press(ID, {seen: h.items[0].mark});
    return [`AI가 덮어쓰지 않음. 가격이 바뀌면 「${h.items[0].note}」`, e.items[0].yours && g.items[0].yours && g.items[0].note === null && old.why?.key === 'CHANGED' && h.items[0].note && stale.why?.key === 'CHANGED' && w.sent.length === 1 && w.sent[0].body.startsWith('제가 직접') && w.ai === 3]; }, // 손수 고치신 건에는 AI도 부르지 않는다
  async '다섯 건을 한 번에 보내다 세 건에서 한도가 참'() { const w = world(), [s, f] = await ready(home('s6'), w, MAILS); w.mode = 'limit'; w.cap = 3; const x = await s.press(ID, {seen: marks(f)}), left = x.items.filter(i => i.button).length; w.mode = 'ok'; const y = await s.press(ID, {seen: marks(f)}); return [`세 건 나가고 두 건은 그대로 남음. ${ko(x)}`, x.why?.key === 'LIMIT' && left === 2 && y.state === 'done' && w.sent.length === 5 && new Set(w.sent.map(m => m.key)).size === 5]; },
  async 'AI가 다섯 건 가운데 한 건만 엉뚱하게 지음'() {
    const w = world(); let bad = 0, sick = true; w.draft = (_, m) => (m === 'm3' && sick ? (bad++, {to: m, body: '네', price: '삼만원'}) : {to: m + '@example.com', body: '안녕하세요. 문의 주셔서 고맙습니다.', price: 30000});
    const [s, f] = await ready(home('s7'), w, MAILS); let whole = 0; await day(w, async () => { await s.tick(); if ((await s.look(ID)).why) whole++; }); const tried = bad, g = await s.look(ID); sick = false; const r = await s.answer(ID, 'retry', {seen: g.items[2].mark}); await s.idle(); const h = await s.look(ID);
    return [`넷은 바로 보낼 수 있고, 그 한 건만 「${f.items[2].why?.say}」 하루 동안 ${tried}번만 다시 해 봄. [다시 하기]를 누르면 바로`, f.state === 'ready' && f.items.filter(i => i.button).length === 4 && f.items[2].state === 'stopped' && !whole && tried >= 4 && tried <= 10 && r.state === 'working' && h.items.length === 5 && h.items.every(i => i.button)];
  },
  async '엉뚱하게 지어진 그 한 건을 치움'() {
    const w = world(); let bad = 0; w.draft = (_, m) => (m === 'm3' ? (bad++, {body: '네'}) : {to: m + '@example.com', body: '안녕하세요. 문의 주셔서 고맙습니다.', price: 30000});
    const [s, f] = await ready(home('s7c'), w, MAILS), a = await s.answer(ID, 'skip', {seen: f.items[2].mark}); w.t += 6 * HOUR; await s.tick(); const did = await s.tick(), g = await s.look(ID), b = await s.undo(ID, {seen: g.items[2].mark});
    return ['바로 내려가고, 뒤에서 다시 짓지 않고, 되돌리면 다시 섬', f.items[2].state === 'stopped' && a.items[2].state === 'skip' && a.items[2].why === null && bad === 1 && !did.length && g.items.length === 5 && g.items[2].undo && b.items[2].state === 'stopped'];
  },
  async '치운 답장이 새 가격으로 다시 선 뒤 가격을 되돌리심'() {
    const got = [], text = '새 가격에 맞춰 제가 손수 고친 답장입니다.', atOnce = {prepare: async (_, d) => d.inbox.map(m => ({key: m, value: {to: m + '@example.com', body: `안녕하세요. 문의 주신 값은 ${d.prices[0]}원입니다.`, price: d.prices[0]}}))}; // 하나씩 지어 남기는 카드(each)와 목록을 한꺼번에 돌려주는 카드
    for (const [hand, more] of [[false, {}], [true, {}], [false, atOnce], [true, atOnce]]) {
      const w = world(), [s, f] = await ready(home('s16'), w, ['m1', 'm2'], {more}); await s.answer(ID, 'skip', {seen: marks(f)[0]}); await s.edit(ID, 'prices', [45000]); const i = on(await s.turn(ID), 'm1');
      if (hand) await s.edit(ID, 'item', {seen: i.mark, value: {...i.value, body: text}}); await s.undo(ID, {seen: (await s.look(ID)).rev}); const g = await s.turn(ID), j = on(g, 'm1');
      got.push([i.state, g.items.length, j?.state, j?.value.price === (hand ? 45000 : 30000), !hand || j?.value.body === text].join(' '));
    }
    return [`다시 선 답장은 또 치우실 때까지 서 있고, 손수 고치신 글도 남음: ${got.join(' / ')}`, got.every(x => x === 'ready 2 ready true true')];
  },
  async '치운 답장을 새 가격으로 다시 짓다가 그만두고 가격을 되돌리심'() {
    const w = world(); let stuck = false, begun = false; w.draft = async (_, m, d) => { if (stuck && m === 'm2') { begun = true; await new Promise(() => {}); } return {to: m + '@example.com', body: '안녕하세요. 문의 주셔서 고맙습니다.', price: d.prices[0]}; };
    const [s, f] = await ready(home('s17'), w, ['m1', 'm2']); await s.answer(ID, 'skip', {seen: marks(f)[0]}); stuck = true; await s.edit(ID, 'prices', [45000]); const p = s.turn(ID); await until(() => begun); const mid = await s.look(ID); await s.answer(ID, 'stop'); await p;
    stuck = false; await s.undo(ID, {seen: (await s.look(ID)).rev}); const g = await s.turn(ID); return [`새로 지은 것까지는 남았으므로 그대로 서 있음: ${g.items.map(i => i.key + ' ' + i.state).join(', ')}`, stateOf(mid, 'm1') === 'ready' && g.items.length === 2 && g.items.every(i => i.state === 'ready' && i.value.price === 30000)];
  },
  async '옛 치움이 되살아난 파일에서 가격을 되돌리심'() {
    const w = world(), u = home('s18'), text = '새 가격에 맞춰 제가 손수 고친 답장입니다.', [s, f] = await ready(u, w, ['m1', 'm2']); await s.answer(ID, 'skip', {seen: marks(f)[0]}); const old = readJson(fileOf(u, ID))._std.acts[0]; await s.edit(ID, 'prices', [45000]); const i = on(await s.turn(ID), 'm1'); await s.edit(ID, 'item', {seen: i.mark, value: {...i.value, body: text}});
    for (const file of [fileOf(u, ID), twinOf(u, ID)]) { const {_std, ...rest} = readJson(file), std = {..._std, acts: [old]}; put(file, {...rest, _std: {...std, sum: hash([rest, {...std, sum: undefined}])}}); } // 원본에 읽지 못한 줄이 있어 짝의 한 일을 보태면, 잊은 치움이 돌아올 수 있다
    const s2 = post(u, w); await s2.undo(ID, {seen: (await s2.look(ID)).rev}); const g = await s2.turn(ID); return [`치우신 것으로 남더라도 목록에서 빠지지 않고 고치신 글도 그대로: ${g.items.map(x => x.key + ' ' + x.state).join(', ')}`, old.state === 'skip' && g.items.length === 2 && on(g, 'm1').value.body === text];
  },
  async '보낸 지 한 해가 넘은 문의가 목록에 그대로 있음'() {
    const w = world(), u = home('s14'), [s, f] = await ready(u, w, ['m1', 'm9']); for (const seen of marks(f)) await s.press(ID, {seen}); w.t += 401 * DAY; await s.edit(ID, 'inbox', ['m1', 'm2']); const g = await s.turn(ID); await s.press(ID, {seen: marks(g)[0]}); w.t += 5 * MIN; await s.edit(ID, 'inbox', ['m1', 'm2', 'm3']); const h = await s.turn(ID), kept = readJson(fileOf(u, ID))._std.acts.map(a => a.key).join(), names = f => f.items.map(i => i.key).join();
    return [`새로 온 문의만 서고(${names(g)}, ${names(h)}), 목록에서 사라진 것만 잊음(${kept})`, names(g) === 'm2' && names(h) === 'm3' && kept === 'm1,m2' && w.sent.map(m => m.key).join() === 'm1,m9,m2'];
  },
  async '보낸 지 한 해가 넘은 문의를 두고 새 메일만 봄'() {
    const w = world(), make = m => ({key: m, value: {to: m + '@example.com', body: '안녕하세요. 문의 주셔서 고맙습니다.', price: 30000}}), more = {prepare: async (ctx, d) => d.inbox.filter(m => ctx.cause !== 'mail' || ctx.old.has(m) || m === 'm3').map(make)}; // 소식에는 서 있던 것과 새로 온 것만 돌려주는 카드
    const [s, f] = await ready(home('s14b'), w, ['m1', 'm2'], {more}); await s.press(ID, {seen: on(f, 'm1').mark}); await s.turn(ID); w.t += 401 * DAY; await s.edit(ID, 'inbox', ['m1', 'm2', 'm3']); await s.tick('mail'); const names = f => f.items.map(i => i.key).join(), a = names(await s.look(ID)), b = names(await s.turn(ID));
    return [`이미 보낸 분은 다시 서지 않음: 소식 뒤 ${a}, 모두 본 뒤 ${b}`, a === 'm2,m3' && b === 'm2,m3' && w.sent.length === 1];
  },
  async '「안 나갔음」을 두 번 누름'() {
    const w = world(), [s, f] = await ready(home('s15'), w), seen = marks(f)[0]; w.mode = 'reset'; const x = await s.press(ID, {seen}); w.mode = 'ok'; w.sent = []; const a = await s.answer(ID, 'not-went', {seen}), b = await s.answer(ID, 'not-went', {seen}); await s.press(ID, {seen}); const c = await s.answer(ID, 'not-went', {seen});
    return [`둘째도 된 것으로 답함. 다시 보내신 뒤에 옛 화면에서 누르신 것은: ${ko(c)}`, x.why?.key === 'UNSURE' && a.ok && b.ok && b.items[0].button === '보내기' && w.sent.length === 1 && c.why?.key === 'CHANGED'];
  },
  async 'AI가 모두 엉뚱하게 지음'() { const w = world(); w.draft = () => ({body: '네'}); const [, f] = await ready(home('s7b'), w); return [`화면에 올리지 않음. ${lastLog(w)}`, f.why?.key === 'OURS' && !f.items.length]; },
  async '같은 문의로 다시 돌 때'() { const w = world(), [s] = await ready(home('s8'), w, MAILS); const first = w.ai; w.t += 10 * MIN; await s.tick(); const same = w.ai; await s.edit(ID, 'inbox', [...MAILS, 'm6']); await s.tick('edit'); return [`AI를 ${first}번 부른 뒤, 그대로면 ${same - first}번, 한 건 늘면 ${w.ai - same}번`, first === 5 && same === 5 && w.ai === 6]; },
  async '기능 코드에 버그가 있음'() { const w = world(); w.draft = (_, m, d) => d.없는칸.길이; const [, f] = await ready(home('s9'), w); return [`${ko(f)} 기록: ${lastLog(w)}`, f.why?.key === 'OURS' && /상황\.cjs:\d+/.test(lastLog(w))]; },
  async '보낸 뒤 저장 파일이 깨짐'() { const w = world(), u = home('s10'), [s, f] = await ready(u, w), seen = marks(f)[0]; await s.press(ID, {seen}); cut(fileOf(u, ID)); const s2 = post(u, w), g = await s2.look(ID); await s2.press(ID, {seen}); return [`되살린 뒤에도 나간 메일 ${w.sent.length}통`, w.sent.length === 1 && g.state === 'done']; },
  async '인터넷이 끊긴 채 보내기를 누름'() {
    const w = world(), [s, f] = await ready(home('s12'), w), seen = marks(f)[0]; w.net = 'off'; const x = await s.press(ID, {seen}); w.net = 'ok'; for (let i = 0; i < 5; i++) { w.t += HOUR; await s.tick(); await s.idle(); } const alone = w.sent.length, y = await s.press(ID, {seen});
    return [`${ko(x)} 이어져도 사장님이 누르시기 전에는 나가지 않음`, x.why?.key === 'OFFLINE' && !/저절로/.test(x.why.say) && alone === 0 && y.ok && w.sent.length === 1];
  },
  async '고르기 창을 손님이 닫음'() { const w = world(); w.draft = () => { throw oops('PICK_CANCELLED'); }; const [s, f] = await ready(home('s11'), w), did = await s.tick(); return ['멈춤으로 치지 않고 앞 화면으로. 곧바로 또 묻지 않음', f.ok && f.why === null && f.state === 'first' && !did.length]; },
  async '이미 한 일을 저장 파일이 막혀 적지 못함'() {
    const w = world(), u = home('s13'), did = [], jam = f => async (...a) => { const r = await f(...a); w.full = !!w.jam; return r; }; // 바깥의 일이 끝난 바로 그 순간부터 저장 파일에 적지 못한다
    const saver = plainCard('saver', {when: ['daily 23:00'], prepare: async () => ['x', 'y', ...(w.more ? ['z'] : [])].map(key => ({key, value: 1})), button: {say: '저장'}, goes: 'save', press: jam(async (_, v, key) => { did.push('만듦 ' + key); return {file: key}; }), undo: jam(async (_, d, out) => { did.push('지움 ' + out.file); })});
    const wire = () => w.wire(u, [replyCard({draft: writer(w, (_, d) => d.prices[0]), send: jam(office(w, false))}), saver]), s = wire(); await s.edit(ID, 'prices', [30000]); await s.edit(ID, 'inbox', ['m1']); const m = marks(await s.turn(ID))[0], [x, y] = marks(await s.turn('saver')); await s.press('saver', {seen: y});
    w.jam = true; const a = await s.press(ID, {seen: m}), b = await s.press('saver', {seen: x}), c = await s.undo('saver', {seen: y}); await s.press(ID, {seen: m}); const f = await s.press('saver', {seen: x}), late = readJson(fileOf(u, ID))._std.acts[0].state; // 셋 다 이미 일어났다. 두 건은 한 번씩 더 누르신다
    w.jam = w.full = false; w.more = true; const z = on(await s.turn('saver'), 'z').mark; cut(fileOf(u, 'saver')); await s.tick(); const s2 = wire(), g = await s2.look(ID), h = await s2.look('saver'); // 풀렸다. 다음 준비가 두 벌에 함께 적고(원본이 깨져도 남는다), 남은 것은 1분 시계가 적는다
    w.jam = true; await s2.press('saver', {seen: z}); w.jam = w.full = false; await s2.quit(); const s3 = wire(), k = await s3.look('saver'); await s3.press('saver', {seen: z}); // 막힌 채 하나 더 하고 앱을 끄신다
    return [`한 일: 보냄 ${w.sent.length}, ${did.join(', ')}. 된 것으로 답하고, 풀리면 스스로 적음`, a.ok && a.state === 'done' && stateOf(b, 'x') === 'done' && stateOf(c, 'y') === 'ready' && stateOf(f, 'x') === 'done' && stateOf(f, 'y') === 'ready' && late === 'doing' && g.state === 'done' && ['x', 'y', 'z'].map(i => stateOf(h, i)).join() === 'done,ready,ready' && stateOf(k, 'z') === 'done' && w.sent.length === 1 && did.join() === '만듦 y,만듦 x,지움 y,만듦 z'];
  },
  async '해 드린 바로 뒤 저장 파일을 읽지 못함'() {
    const w = world(); let jam = false, arm = false; const io = {...w.io, lstat: async (...a) => { if (jam) throw oops('EBUSY'); return w.io.lstat(...a); }}, free = f => { jam = arm = false; return f; };
    const s = w.wire(home('s14'), [book(), slips({list: () => [{id: 'r1', amount: 5000}]}), plainCard('post', {when: ['daily 23:00'], prepare: async () => [{key: 'x', value: 1}], button: {say: '보내기'}, goes: 'send', outside: {press: '메일'}, press: async () => { w.sent.push(1); jam = true; }})], {io, onChanged: id => { if (arm && id === 'shop-book') jam = true; }});
    const seen = marks(await s.turn('post'))[0], r = marks(await s.turn('slips'))[0], a = free(await s.press('post', {seen})); arm = true; const b = free(await s.press('slips', {seen: r})); arm = true; const c = free(await s.undo('slips', {seen: r})), all = [a, b, c]; // 장부에 넣고 뺀 것은 그 장부가 바뀐 바로 뒤에 막힌다
    const end = [await s.look('post'), await s.look('slips')]; return [`보냄 ${a.state}, 장부에 넣음 ${b.state}, 도로 뺌 ${c.state}. 「아직 하지 않았습니다」라고 하지 않음`, all.every(f => f.ok) && all.map(f => f.items[0].state).join() === 'done,done,ready' && w.sent.length === 1 && end.map(f => f.items[0].state).join() === 'done,ready' && (await s.look('shop-book')).mine.spends.length === 0];
  },
  async '나갔는지 모르는 건이 여럿일 때'() {
    const w = world(), u = home('s15'), [s, f] = await ready(u, w, ['m1', 'm2', 'm3']); w.mode = 'reset'; for (const seen of marks(f)) await s.press(ID, {seen}); w.mode = 'ok'; await s.edit(ID, 'inbox', ['m1', 'm2', 'm3', 'm4']); const g = await s.turn(ID); // 세 통 모두 답을 듣지 못했고, 새 문의가 하나 왔다
    const asked = [], say = gate(), s2 = post(u, w, {more: {went: async (_, key) => { asked.push(key); if (key === 'm4') return false; await say.wait; return true; }}}), p = s2.press(ID, {seen: on(g, 'm4').mark}); await until(() => asked.length); const first = asked[0]; if (first !== 'm4') say.open(); const x = await p; // 보낸 편지함이 앞의 셋을 답하지 않는 날에도 그 건은 나간다
    w.t += 6 * MIN; const q = s2.tick(); await until(() => asked.length > 1); await wait(50); const all = asked.length; say.open(); await q; const h = await s2.look(ID); return [`새 문의를 누르시면 그 건만 묻고(${first}), 스스로 마무리할 때는 셋을 한꺼번에 물음. 여쭙지 않음`, stateOf(x, 'm4') === 'done' && first === 'm4' && all === 4 && w.sent.length === 4 && h.state === 'done' && !h.why];
  },
  async '안 된 그 한 건의 다시 하기를 누르셨는데 또 안 됨'() {
    const got = []; for (const stop of [false, true]) { // 끝까지 해 보실 때와 하시다 그만두실 때
      const w = world(); w.draft = async (_, m) => { if (m !== 'm3') return {to: m + '@example.com', body: '안녕하세요. 문의 주셔서 고맙습니다.', price: 30000}; if (w.hold) await w.hold.wait; return {body: '네'}; };
      const [s, f] = await ready(home('s7d'), w, MAILS), n = w.calls; if (stop) w.hold = gate(); await s.answer(ID, 'retry', {seen: on(f, 'm3').mark}); await until(() => w.calls > n); if (stop) { await s.answer(ID, 'stop'); w.hold.open(); } await s.idle(); const g = await s.look(ID); got.push([g.why?.key ?? '멈춤 없음', g.items.length, stateOf(g, 'm3'), g.items.filter(i => i.button).length].join(' '));
    }
    return ['그 한 건만의 일로 남고 나머지 넷은 그대로 보낼 수 있음: ' + got.join(' / '), got.every(x => x === '멈춤 없음 5 stopped 4')];
  },
  async '새로 온 문의 하나만 AI가 계속 엉뚱하게 지음'() {
    const w = world(); w.draft = (_, m) => (m === 'm3' ? {body: '네'} : {to: m + '@example.com', body: '안녕하세요. 문의 주셔서 고맙습니다.', price: 30000});
    const [s] = await ready(home('s7e'), w, ['m1', 'm2']); await s.edit(ID, 'inbox', ['m1', 'm2', 'm3']); await s.tick('mail'); for (let i = 0; i < 12; i++) { w.t += MIN; await s.tick(); } const g = await s.look(ID);
    return ['한 번 더 해 보아도 그 하나만 안 되면 그 한 건의 일로 보임: ' + g.items.map(i => i.key + ' ' + i.state).join(', '), g.ok && stateOf(g, 'm3') === 'stopped' && ['m1', 'm2'].every(k => stateOf(g, k) === 'ready')];
  },
  async 'AI가 풀린 뒤 새 메일이 와서 답장이 모두 지어짐'() {
    const w = world(); w.mails = ['m1']; let down = true; const s = w.wire(home('s7f'), [plainCard('draft', {when: ['on mail', 'every 5m'], outside: {make: 'AI'}, stops: ['OFFLINE', 'SLOW'], from: m => m, prepare: ctx => ctx.each(w.mails, m => m, async m => { if (down) throw oops('ETIMEDOUT'); return m; })})]); await s.tick('mail'); const f = await s.look('draft'); down = false; w.t += 2 * MIN; w.mails.push('m2'); await s.tick('mail'); const g = await s.look('draft');
    return ['앞의 「' + f.why?.say + '」는 내려감. 메일로 돈 것도 답장은 모두 새로 지은 것임', f.why?.key === 'SLOW' && g.ok && g.items.length === 2 && g.items.every(i => i.state === 'ready') && g.at === w.t];
  },
  async '쉬게 하신 동안 나갔는지 모르는 답장이 서 있음'() {
    const w = world(); w.mails = ['m1']; let asked = 0, ai = 0; const s = w.wire(home('s9r'), [plainCard('mailer', {from: m => m, prepare: ctx => ctx.each(w.mails, m => m, async m => { ai++; return {price: 1, body: m}; }), button: {say: '보내기'}, goes: 'send', outside: {make: 'AI', press: '메일'}, stops: ['OFFLINE', 'UNSURE'], went: async () => { asked++; return null; }, press: office(w, false)})]), f = await s.turn('mailer');
    w.mode = 'reset'; const x = await s.press('mailer', {seen: marks(f)[0]}); w.mode = 'ok'; w.lv = 0; w.mails.push('m2'); asked = 0; for (let i = 0; i < 40; i++) { w.t += 3 * MIN; await s.tick(); }
    return ['나갔는지만 가끔 확인하고(' + asked + '번) 새 답장은 짓지 않음(AI ' + ai + '번)', x.why?.key === 'UNSURE' && asked > 2 && asked < 12 && ai === 1];
  },
  async '보낸 편지함이 답하지 않는 날'() {
    let asks = 0; const mute = {went: () => { asks++; return new Promise(() => {}); }}, w = world(), w2 = world(), u = home('s14');
    const both = await hasty(15000, 200, async () => { const [s, f] = await ready(home('s13'), w, ['m1', 'm2'], {more: mute}); return s.press(ID, {seen: marks(f)}); }), n = asks;
    const [s1, f1] = await ready(u, w2, ['m1'], {went: true}); w2.mode = 'hang'; void s1.press(ID, {seen: marks(f1)[0]}); await until(() => w2.sent.length === 1); w2.mode = 'ok'; w2.t += 6 * MIN; asks = 0; // 보내다 앱이 꺼졌고, 켜자 나갔는지 저절로 묻는다
    const stop = await hasty(15000, 4000, async () => { const s = post(u, w2, {more: mute}), p = s.tick('open'); await until(() => asks); const g = await Promise.race([s.answer(ID, 'stop'), wait(1500)]); await p; return g; });
    return ['두 건을 한꺼번에 누르셔도 한 번만 묻고(' + n + '번) 둘 다 보냄. 저절로 묻는 동안의 [그만두기]도 바로 받음', both.ok && n === 1 && w.sent.length === 2 && !!stop && stop.state !== 'working'];
  },
  async '나갔는지 묻는 답이 보낸 뒤에 늦게 옴'() {
    const w = world(), first = gate(), late = gate(), undone = []; let asked = 0; // 잇달아 두 번 누르신 둘째 물음의 답이, 첫 누름이 보내고 적은 뒤에 온다
    const s = w.wire(home('s15'), [plainCard('notice', {goes: 'send', when: ['daily 23:00'], button: {say: '보내기'}, outside: {press: '메일'}, prepare: async () => [{key: 'x', value: 1}], press: async () => { w.sent.push('x'); return {id: '메일-77'}; }, undo: async (_, d, out) => { undone.push(out); return null; },
      went: async () => { if (++asked === 1) { await first.wait; return false; } first.open(); await late.wait; return w.sent.length > 0; }})]), seen = marks(await s.turn('notice'))[0];
    const a = s.press('notice', {seen}); await until(() => asked === 1); const b = s.press('notice', {seen}), x = await a; late.open(); const y = await b, g = await s.undo('notice', {seen});
    return ['한 통만 나가고, 되돌릴 때 쓸 값(' + undone[0]?.id + ')이 그대로 남음', x.ok && y.ok && w.sent.length === 1 && undone[0]?.id === '메일-77' && stateOf(g, 'x') === 'ready'];
  },
};

/* ── 셋째: 기능이 서로 이어질 때, 업무 강도와 요금제, 오래 걸리는 일 ── */
const box = w => plainCard('mail-box', {name: '받은 메일 보기', bot: 'guest', place: 'hidden', when: ['open', 'every 5m'], outside: '메일', stops: ['OFFLINE', 'REFUSED'], prepare: async () => w.mails.map(m => ({key: m.id, value: {text: m.text}}))});
const reply = w => ({...replyCard({draft: null, send: office(w, false)}), id: 'mail-reply', when: {low: ['weekly mon 09:00'], mid: ['change'], high: ['change']}, uses: ['mail-box', 'canon'], reads: [], from: (key, _, sees) => [sees['mail-box'].find(m => m.key === key)?.value ?? null, sees.canon.price],
  prepare: ctx => ctx.each(ctx.sees['mail-box'], m => m.key, m => writer(w, c => c.sees.canon.price)(ctx, m.key)), keeps: {v: 1, empty: () => ({version: 1}), good: d => ({data: d})}});
const mail = (id, text = '가격이 얼마인가요?') => ({id, text});
const CHAIN = {
  async '메일이 오면 답장이 저절로 준비되고, 새 답장을 짓는 동안에도 앞 답장을 보낼 수 있음'() {
    const w = world(), s = w.wire(home('c1'), [box(w), reply(w)]); w.mails = [mail('m1')]; await s.tick('open'); await s.idle(); const f = await s.look('mail-reply');
    w.mails.push(mail('m2')); w.t += 6 * MIN; w.hold = gate(); await s.tick(); await until(() => w.calls === 2); const busy = await s.look('mail-reply'), held = w.hold; w.hold = null; const x = await s.press('mail-reply', {seen: f.items[0].mark}); held.open(); await s.idle(); const g = await s.look('mail-reply');
    return [`앱이 따로 이어 주지 않아도 메일에서 답장까지 이어짐. AI ${w.ai}번`, f.items.length === 1 && busy.state === 'working' && !x.why && w.sent.length === 1 && g.items.length === 1 && g.items[0].key === 'm2' && w.ai === 2];
  },
  async '치우신 뒤 목록에서 빠졌던 문의에 손님이 다시 물음'() {
    const w = world(), s = w.wire(home('c2b'), [box(w), reply(w)]), go = async list => { w.mails = list; w.t += 6 * MIN; await s.tick(); await s.idle(); return (await s.look('mail-reply')).items.find(i => i.key === 'm1')?.state ?? '없음'; }, got = [await go([mail('m1'), mail('m2')])];
    await s.answer('mail-reply', 'skip', {seen: on(await s.look('mail-reply'), 'm1').mark}); got.push(await go([mail('m2')]), await go([mail('m1'), mail('m2')]), await go([mail('m2')]), await go([mail('m1', '다시 여쭙니다. 토요일도 되나요?'), mail('m2')]));
    return ['같은 문의로 돌아오면 치우신 그대로이고, 새로 물으셨으면 다시 섬: ' + got.join(' > '), got[0] === 'ready' && got[1] === '없음' && got[2] !== 'ready' && got[3] === '없음' && got[4] === 'ready'];
  },
  async '치운 답장은 다시 안 서고, 손님이 다시 물으면 섬'() {
    const w = world(), s = w.wire(home('c2'), [box(w), reply(w)]); w.mails = [mail('m1'), mail('m2')]; await s.tick('open'); await s.idle(); const f = await s.look('mail-reply'), a = await s.answer('mail-reply', 'skip', {seen: f.items[0].mark}), b = await s.undo('mail-reply', {seen: f.items[0].mark}); await s.answer('mail-reply', 'skip', {seen: f.items[0].mark});
    w.t += 6 * MIN; await s.tick(); await s.idle(); const same = await s.look('mail-reply'), n = w.ai; w.mails[0] = mail('m1', '다시 여쭙니다. 토요일도 되나요?'); w.t += 6 * MIN; await s.tick(); await s.idle(); const back = await s.look('mail-reply');
    return ['되돌리기도 됨', a.items[0].state === 'skip' && b.items[0].state === 'ready' && same.items.find(i => i.key === 'm1').state === 'skip' && n === 2 && back.items.find(i => i.key === 'm1').state === 'ready' && w.ai === 3];
  },
  async '다섯 건을 짓다가 두 건째에서 PC가 꺼짐'() {
    const w = world(), u = home('c3'); w.draft = async (_, m) => { if (m === 'm3' && w.hang) await new Promise(() => {}); return {to: m + '@example.com', body: `안녕하세요. 문의 주셔서 고맙습니다. (${++w.ai})`, price: 30000}; }; w.hang = true;
    const life = mortal(w), s = post(u, w, {wire: {io: life.io}}); await s.edit(ID, 'prices', [30000]); await s.edit(ID, 'inbox', MAILS); void s.turn(ID); for (let n = 0; n < 2; await wait(10)) n = (await s.look(ID)).items.length; life.kill(); w.hang = false; const s2 = post(u, w), early = await s2.look(ID); await s2.tick(); const f = await s2.look(ID);
    return [`켜자마자 앞의 ${early.items.length}건이 보이고, 나머지만 지어 AI는 모두 ${w.ai}번`, early.items.length === 2 && early.items.every(i => i.button) && f.items.length === 5 && w.ai === 5];
  },
  async 'AI 회사가 하루 종일 멈춤'() {
    const w = world(); let calls = 0; w.draft = () => { calls++; throw oops('SERVER_UNAVAILABLE'); }; const [s, f] = await ready(home('c4'), w, MAILS); await s.edit(ID, 'prices', [31000]); await day(w, () => s.tick()); const sum = calls; w.draft = null; w.t += 24 * HOUR; await s.tick(); const g = await s.look(ID);
    return [`${ko(f)} 하루 동안 헛부름 ${sum}번, 풀리면 저절로 ${g.items.length}건 준비`, f.why?.key === 'REFUSED' && sum >= 6 && sum <= 24 && g.items.length === 5 && g.ok];
  },
  async '한도가 차면 서버가 알려 준 때에 저절로 이어짐'() {
    const w = world(), [s] = await ready(home('c5'), w); const back = w.t + 3 * HOUR; w.no = () => ({key: 'LIMIT', until: back}); await s.edit(ID, 'inbox', ['m1', 'm2']); const f = await s.turn(ID); w.t += 2 * HOUR; const early = await s.tick(); w.no = null; w.t += 61 * MIN; const then = await s.tick();
    return [ko(f), f.why?.key === 'LIMIT' && f.items.length === 1 && !early.length && then.length === 1 && w.ai === 2];
  },
  async '요금제에 없는 기능, 요금제를 올림'() {
    const w = world(); w.plan = 1; const s = post(home('c6'), w, {more: {plan: 2}}); await s.edit(ID, 'prices', [30000]); await s.edit(ID, 'inbox', ['m1']); const f = await s.turn(ID), odd = w.log.at(-1).odd; w.plan = 2; await s.tick('plan'); const g = await s.look(ID);
    return [`${ko(f)} 카드에 적지 않은 까닭이라 기록에 「예상 밖」으로 남음`, f.why?.key === 'PLAN' && odd === true && g.items.length === 1];
  },
  async '업무 강도 하, 중, 상과 쉬기'() {
    const runs = []; for (const lv of [0, 1, 2, 3]) { const w = world(); let n = 0; w.lv = lv; const s = w.wire(home('c7'), [plainCard('grants', {when: {low: ['weekly mon 09:00'], mid: ['daily 23:00'], high: ['daily 08:00', 'daily 14:00', 'daily 20:00']}, prepare: async () => { n++; return []; }})]); for (let h = 0; h < 168; h += 2) { await s.tick(); w.t += 2 * HOUR; } runs.push(n); }
    return [`한 주 동안 쉬기 ${runs[0]}번, 하 ${runs[1]}번, 중 ${runs[2]}번, 상 ${runs[3]}번(처음 켠 때 한 번 포함)`, runs.join() === '0,2,8,21'];
  },
  async '날짜가 지난 건'() {
    const w = world(), s = w.wire(home('c8'), [plainCard('due', {until: v => v.end, button: {say: '열기'}, goes: 'open', press: async () => {}, prepare: async () => [{key: 'a', value: {end: w.t + HOUR}}, {key: 'b', value: {end: w.t + 5 * HOUR}}]})]); const f = await s.turn('due'); w.t += 2 * HOUR; const g = await s.look('due'), x = await s.press('due', {seen: f.items[0].mark});
    return ['마감이 지난 것은 저절로 내려가고, 늦게 눌러도 하지 않음', f.items.length === 2 && g.items.length === 1 && x.why?.key === 'CHANGED'];
  },
  async '오래 걸리는 일을 보다가 그만둠'() {
    const w = world(), third = gate(); w.draft = async (_, m) => { if (m === 'm3') await third.wait; return {to: m + '@example.com', body: `안녕하세요. 문의 주셔서 고맙습니다. (${++w.ai})`, price: 30000}; }; const s = post(home('c9'), w); await s.edit(ID, 'prices', [30000]); await s.edit(ID, 'inbox', MAILS); void s.turn(ID); await until(() => w.calls === 3); const mid = await s.look(ID), f = await s.answer(ID, 'stop'), did = await s.tick(), n = w.calls; third.open(); await wait(60); const behind = w.calls - n; // 뒤에서 더 부르지 않는지. 이미 부르던 하나는 끝난다
    w.t += 6 * MIN; await s.tick(); const g = await s.look(ID);
    return [`「${mid.progress?.done}/${mid.progress?.of}」까지 보이고, 그만두면 지은 ${f.items.length}건은 남고 곧바로 다시 돌지 않음`, mid.state === 'working' && mid.progress?.of === 5 && f.ok && f.items.length === 2 && !did.length && behind === 0 && g.items.length === 5];
  },
  async '한 주에 한 번 도는 기능과 누르실 때만 도는 기능의 건을, 읽은 것이 바뀐 뒤 누름'() {
    const w = world(), ran = {week: 0, hand: 0}, did = [], mk = (id, more) => plainCard(id, {uses: ['canon'], button: {say: '저장'}, goes: 'save', press: async (_, v) => { did.push(id + v.price); }, prepare: async ctx => { ran[id]++; return [{key: 'a', value: {price: ctx.sees.canon.price}}]; }, ...more}), s = w.wire(home('c13'), [mk('week', {when: ['weekly mon 09:00']}), mk('hand', {when: [], onlyPress: '이번 달 몫을 쓰는 일입니다.', start: '만들기'})]);
    const a = await s.turn('week'), b = await s.turn('hand'); w.price = 45000; const x = await s.press('week', {seen: marks(a)[0]}), y = await s.press('hand', {seen: marks(b)[0]}); await s.idle(); const c = await s.look('week'), e = await s.look('hand'), x2 = await s.press('week', {seen: marks(c)[0]}), y2 = await s.press('hand', {seen: marks(e)[0]});
    return [`주마다 도는 것은 바로 새로 준비하고, 누르실 때만 도는 것은 「${e.items[0].note}」 둘 다 다시 누르면 됨`, x.why?.key === 'CHANGED' && y.why?.key === 'CHANGED' && x2.ok && y2.ok && did.join() === 'week45000,hand30000' && ran.week === 2 && ran.hand === 1];
  },
  async '누르실 때만 도는 기능에서 치운 건이 다시 선 뒤 읽은 것이 처음으로 돌아옴'() {
    const w = world(), s = w.wire(home('c14'), [plainCard('hand', {uses: ['canon'], when: [], onlyPress: '이번 달 몫을 쓰는 일입니다.', start: '만들기', button: {say: '저장'}, goes: 'save', press: async () => ({}), prepare: async ctx => ['a', 'b'].map(key => ({key, value: {price: ctx.sees.canon.price}}))})]);
    let f = await s.turn('hand'); await s.answer('hand', 'skip', {seen: on(f, 'a').mark}); const got = []; for (const price of [45000, 30000]) { w.price = price; const x = await s.press('hand', {seen: on(f, 'b').mark}); f = await s.look('hand'); got.push(x.why?.key + ' ' + stateOf(f, 'a')); }
    return [`${got.join(', ')}. 「${on(f, 'a').note}」`, got.every(x => x === 'CHANGED ready') && /한 번 더 봐/.test(on(f, 'a').note)];
  },
  async '두 기능이 서로를 기다리게 적힌 카드'() {
    const w = world(), s = w.wire(home('c10'), [plainCard('a', {uses: ['b']}), plainCard('b', {uses: ['a']}), plainCard('c', {uses: ['a']}), plainCard('d')]); const f = await s.turn('d'), g = await s.look('a');
    return [`물린 셋만 꺼지고 나머지는 돎. ${s.rejected()[0].problem}`, s.rejected().length === 3 && f.ok && g.why?.key === 'OURS'];
  },
  async '화면은 알림이 올 때만 새로 읽음'() {
    const w = world(), seen = []; let s; const paint = async () => { seen.push((await s.look(ID)).state); };
    s = post(home('c12'), w, {wire: {onChanged: () => { void paint(); }}}); await paint(); await s.edit(ID, 'prices', [30000]); await s.edit(ID, 'inbox', ['m1']); w.hold = gate(); const p = s.turn(ID); await until(() => seen.includes('working'), 3000); w.hold.open(); await p; await until(() => seen.at(-1) === 'ready', 3000); const made = seen.at(-1); await s.press(ID, {seen: marks(await s.look(ID))[0]}); await until(() => seen.at(-1) === 'done', 3000);
    return [`준비 중, 준비됨, 끝남이 제때 보임`, seen[0] === 'first' && seen.includes('working') && made === 'ready' && seen.at(-1) === 'done'];
  },
  async '누를 때만 도는 기능'() {
    const w = world(), c = plainCard('homepage', {when: [], onlyPress: '이번 달 몫을 쓰는 일이라 사장님이 누르실 때만 합니다.', start: '초안 만들기', prepare: async () => [{key: 'x', value: 1}]}), s = w.wire(home('c11'), [c]), f = await s.look('homepage'), did = await s.tick('open'), g = await s.turn('homepage');
    return [`단추 [${f.start}]가 먼저 서고, 저절로는 돌지 않음`, f.state === 'first' && f.start === '초안 만들기' && !did.length && g.items.length === 1 && cardProblem({...c, start: undefined}) === '2 저절로 움직이는 때'];
  },
};

/* ── 넷째: 사장님이 주문과 돈을 적는 장부, 그 장부를 읽는 안내 ── */
const BK = 'shop-book', DN = 'due-notice', SL = 'slips';
const shop = (u, w, {bookMore, dueMore, slipMore, first = [], cards = [], wire} = {}) => w.wire(u, [...first, book(bookMore), dues({send: office(w, false), now: w.now, more: dueMore}), slips({list: () => w.slips ?? [], more: slipMore}), ...cards], wire);
const opened = async (u, w, more) => { const s = shop(u, w, more); await s.edit(BK, 'order', {id: 'o1', who: 'kim', total: 84000, due: T0 - HOUR}); await s.edit(BK, 'order', {id: 'o2', who: 'lee', total: 30000, due: T0 - HOUR}); await s.tick('edit'); await s.idle(); return s; };
const pays = async (s, id = 'o1') => (await s.look(BK)).mine.orders.find(o => o.id === id)?.pays.join('+') || '없음', markOf = (f, key) => f.items.find(i => i.key === key)?.mark;
const BOOK = {
  async '같은 입금을 두 번 누름(동시에 두 번, 뒤이어 한 번)'() {
    const w = world(), s = await opened(home('b1'), w), seen = (await s.look(BK)).rev, pay = () => s.edit(BK, 'pay', {id: 'o1', amount: 12000}, {seen}), [a, b] = await Promise.all([pay(), pay()]), c = await pay(), got = await pays(s), d = await s.edit(BK, 'pay', {id: 'o1', amount: 12000});
    return [`적힌 입금 ${got}. 새로 본 화면에서 같은 금액을 또 적으면 따로 적힘(${await pays(s)})`, got === '12000' && [a, b, c, d].every(f => f.ok) && await pays(s) === '12000+12000'];
  },
  async '다른 창에서 적은 뒤 옛 화면에서 적음'() {
    const w = world(), s = await opened(home('b2'), w), seen = (await s.look(BK)).rev; await s.edit(BK, 'pay', {id: 'o2', amount: 5000}); const x = await s.edit(BK, 'pay', {id: 'o1', amount: 12000}, {seen}), y = await s.raw.edit(BK, 'pay', {id: 'o1', amount: 1000});
    return [`${ko(x)} 앞에 적은 5,000원은 그대로`, x.why?.key === 'CHANGED' && y.why?.key === 'CHANGED' && x.mine.orders.length === 2 && await pays(s) === '없음' && await pays(s, 'o2') === '5000'];
  },
  async '방금 적은 것 되돌리기(두 번 누르고, 껐다 켜고)'() {
    const w = world(), u = home('b3'), s = await opened(u, w); await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); await s.edit(BK, 'drop', 'o2'); const f = await s.look(BK), [a, b] = await Promise.all([s.undo(BK, {seen: f.rev}), s.undo(BK, {seen: f.rev})]), mid = [await pays(s), (await s.look(BK)).mine.orders.length];
    const s2 = shop(u, w), g = await s2.look(BK), old = await s2.undo(BK, {seen: f.rev - 1}), h = await s2.undo(BK, {seen: g.rev});
    return ['지운 주문이 돌아오고, 한 번 더 되돌리면 그 앞의 입금까지', f.back?.name === 'drop' && a.ok && b.ok && mid.join() === '12000,2' && g.back?.name === 'pay' && old.why?.key === 'CHANGED' && h.ok && await pays(s2) === '없음'];
  },
  async '입금을 적자마자 옛 잔금 안내를 누름'() {
    const w = world(), s = await opened(home('b4'), w), f = await s.look(DN); await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); const x = await s.press(DN, {seen: markOf(f, 'o1')}), y = await s.press(DN, {seen: markOf(f, 'o2')}); await s.idle(); const g = await s.look(DN);
    return [`84,000원으로는 나가지 않고 72,000원으로 다시 준비됨. 그대로인 다른 손님의 안내는 나감`, f.items.length === 2 && x.why?.key === 'CHANGED' && !y.why && w.sent.map(m => m.key + ':' + m.left).join() === 'o2:30000' && g.items.find(i => i.key === 'o1')?.value.left === 72000];
  },
  async '읽는 기능에 첫 자료를 적자마자 누름'() {
    const w = world(), day = plainCard('day-note', {uses: [BK], when: ['change'], prepare: async ctx => [{key: 'sum', value: ctx.sees[BK].length}], button: {say: '저장'}, goes: 'save', press: async (_, v) => { w.opened.push(v); }}), wary = {reads: [{say: '주문', must: true, has: d => d.orders.length > 0}]};
    const s = shop(home('b4b'), w, {cards: [day]}), f = await s.turn('day-note'); await s.edit(BK, 'order', {id: 'o1', who: 'kim', total: 84000, due: T0 - HOUR}); const x = await s.press('day-note', {seen: marks(f)[0]}), early = w.opened.length; await s.idle(); const g = await s.look('day-note'), y = await s.press('day-note', {seen: marks(g)[0]}), last = w.opened.join();
    const s2 = shop(home('b4c'), w, {cards: [day], bookMore: wary}), h = await s2.turn('day-note'), z = await s2.press('day-note', {seen: marks(h)[0]}); // 장부를 아직 쓰지 않으시는 분
    return [`${ko(x)} 새로 본 것으로 저장함. 장부를 한 번도 쓰지 않으셨으면 그대로 됨`, x.why?.key === 'CHANGED' && !early && y.ok && last === '1' && z.ok && w.opened.join() === '1,0'];
  },
  async '아직 한 번도 돌지 않은 기능이 읽는 장부에 첫 자료를 적자마자 누름'() {
    const w = world(), sum = more => plainCard('sum', {uses: [BK], when: ['daily 23:00'], prepare: async ctx => { if (w.hold) await w.hold.wait; return [{key: 'sum', value: ctx.sees[BK].length}]; }, ...more}), memo = plainCard('memo', {uses: ['sum'], when: ['daily 23:00'], prepare: async ctx => [{key: 'm', value: ctx.sees.sum[0]?.value ?? 0}], button: {say: '저장'}, goes: 'save', press: async (_, v) => { w.opened.push(v); }}), order = {id: 'o1', who: 'kim', total: 84000, due: T0 - HOUR}, got = [];
    const s = shop(home('b4d'), w, {cards: [sum(), memo]}), f = await s.turn('memo'); await s.edit(BK, 'order', order); const x = await s.press('memo', {seen: marks(f)[0]}); await s.idle(); const g = await s.look('memo'), y = await s.press('memo', {seen: marks(g)[0]}); got.push(x.why?.key, y.ok, w.opened.join());
    const s2 = shop(home('b4e'), w, {cards: [sum(), memo]}), f2 = await s2.turn('memo'); w.hold = gate(); void s2.turn('sum'); let done = false; const p = s2.press('memo', {seen: marks(f2)[0]}).then(v => { done = true; return v; }); for (let i = 0; i < 40 && !done; i++) await wait(10); const early = done; w.hold.open(); w.hold = null; await p; got.push(early); // 첫 준비가 도는 중이면 끝나기를 기다린다
    const s3 = shop(home('b4f'), w, {cards: [sum({reads: [{say: '가게 이름', must: true, has: () => false}]}), memo]}), f3 = await s3.turn('memo'); await s3.edit(BK, 'order', order); const z = await s3.press('memo', {seen: marks(f3)[0]}); got.push(z.ok); // 아직 쓰지 않으시는 기능이 채울 것을 기다리고 있으면 막지 않는다
    const s4 = shop(home('b4g'), w, {cards: [sum({outside: '카드사'}), memo]}), f4 = await s4.turn('memo'); await s4.edit(BK, 'order', order); w.net = 'off'; const n = w.opened.length, off = await s4.press('memo', {seen: marks(f4)[0]}); w.net = 'ok'; got.push(off.why?.key, w.opened.length - n); // 잠깐 막힌 것이면 기다린다
    const s5 = shop(home('b4h'), w, {cards: [sum({uses: ['canon'], prepare: async ctx => [{key: 'sum', value: ctx.sees.canon.open}]}), memo], wire: {shared: {canon: async () => ({open: 9})}}}), f5 = await s5.turn('memo'), c = await s5.press('memo', {seen: marks(f5)[0]}); got.push(c.why?.key); // 가게 정보를 읽는 기능도 같다
    return [got.join(), got.join() === 'CHANGED,true,1,false,true,OFFLINE,0,CHANGED'];
  },
  async '읽는 기능이 새로 준비하지 못할 때 안내를 누름'() {
    const w = world(); let down = false; const base = book(), s = await opened(home('b5'), w, {bookMore: {outside: '은행', stops: ['REFUSED'], prepare: async (...a) => { if (down) throw oops('SERVER'); return base.prepare(...a); }}}), f = await s.look(DN); down = true; await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); const x = await s.press(DN, {seen: markOf(f, 'o1')});
    down = false; w.t += 6 * MIN; await s.tick(); await s.idle(); const g = await s.look(DN), y = await s.press(DN, {seen: markOf(g, 'o1')});
    return [`${ko(x)} 풀리면 새 금액으로 나감`, x.why?.key === 'REFUSED' && /은행/.test(x.why.say) && !y.why && w.sent.map(m => m.left).join() === '72000'];
  },
  async '장부의 셈을 그만두신 뒤 옛 안내를 누름'() {
    const w = world(), base = book(), s = await opened(home('b5b'), w, {bookMore: {prepare: async (...a) => { w.reads = (w.reads ?? 0) + 1; if (w.hold) await w.hold.wait; return base.prepare(...a); }}}), f = await s.look(DN); await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); const n = w.reads; w.hold = gate(); const t = s.tick('edit'); await until(() => w.reads > n); await s.answer(BK, 'stop'); w.hold.open(); w.hold = null; await t; await s.idle();
    const x = await s.press(DN, {seen: markOf(f, 'o1')}); await s.idle(); const g = await s.look(DN), y = await s.press(DN, {seen: markOf(g, 'o1')});
    return [`${ko(x)} 그만두신 셈을 새것으로 알지 않고, 다시 셈한 72,000원으로 나감`, x.why?.key === 'CHANGED' && !y.why && w.sent.map(m => m.left).join() === '72000'];
  },
  async '여러 안내를 보내는 사이, 이미 보냈는지 묻는 사이에 입금을 적음'() {
    const w = world(), first = gate(), begun = gate(), s = shop(home('b5c'), w, {dueMore: {press: async (_, v, key) => { if (key === 'o1') { begun.open(); await first.wait; } w.sent.push({key, left: v.left}); return {}; }}}); for (const [id, total] of [['o1', 84000], ['o3', 50000]]) await s.edit(BK, 'order', {id, who: id, total, due: T0 - HOUR}); await s.tick('edit'); await s.idle();
    const p = s.press(DN, {seen: marks(await s.look(DN))}); await begun.wait; await s.edit(BK, 'pay', {id: 'o3', amount: 50000}); first.open(); const x = await p; // 뒤의 분은 그사이 다 내셨다
    const w2 = world(), asked = gate(), say = gate(), s2 = await opened(home('b5d'), w2, {dueMore: {went: async () => { asked.open(); await say.wait; return false; }}}), q = s2.press(DN, {seen: markOf(await s2.look(DN), 'o2')}); await asked.wait; await s2.edit(BK, 'pay', {id: 'o2', amount: 30000}); say.open(); const y = await q;
    return [`${ko(x)} 앞의 분께만 나가고(${w.sent.map(m => m.key).join()}), 그사이 다 내신 분께는 나가지 않음`, x.why?.key === 'CHANGED' && w.sent.map(m => m.key).join() === 'o1' && y.why?.key === 'CHANGED' && !w2.sent.length];
  },
  async '안내를 누르신 일이 앞의 일을 기다리는 사이 입금을 적음'() {
    const w = world(), stuck = gate(), free = gate(); let hold = false; const io = {...w.io, open: async (...a) => { const h = await w.io.open(...a); if (hold && String(a[0]).includes(DN) && String(a[0]).endsWith('.tmp')) { hold = false; stuck.open(); await free.wait; } return h; }}, s = await opened(home('b5f'), w, {wire: {io}}), f = await s.look(DN);
    hold = true; const skip = s.answer(DN, 'skip', {seen: markOf(f, 'o2')}); await stuck.wait; const p = s.press(DN, {seen: markOf(f, 'o1')}); await wait(40); await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); free.open(); await skip; const x = await p;
    return [`${ko(x)} 84,000원으로는 나가지 않음`, x.why?.key === 'CHANGED' && !w.sent.length];
  },
  async '읽는 기능이 보는 가게 정보가 볼 때마다 바뀜'() {
    const w = world(); let n = 0, on = false; const shared = {canon: async () => { if (on && ++n > 60) throw oops('TURNS'); return {seq: on ? n : 0}; }}, s = await opened(home('b5g'), w, {bookMore: {uses: ['canon']}, wire: {shared}}), f = await s.look(DN); on = true; const x = await s.press(DN, {seen: markOf(f, 'o1')});
    return [`${ko(x)} 끝없이 다시 준비하지 않음(${n}번 읽음)`, x.why?.key === 'CHANGED' && n < 60 && !w.sent.length];
  },
  async '옛 장부를 막 물려받은 날 장부가 잠깐 막힘'() {
    const w = world(), u = home('b5e'); put(fileOf(u, BK), {version: 1, orders: [{id: 'o1', who: 'kim', total: 84000, due: T0 - HOUR, pays: []}], spends: []}); // 표준보다 먼저 쓰시던 장부라 돌았다는 기록이 없다
    const sum = plainCard('sum', {uses: [BK], when: ['daily 23:00'], prepare: async ctx => [{key: 'sum', value: {left: ctx.sees[BK].reduce((a, o) => a + o.value.left, 0)}}], button: {say: '저장'}, goes: 'save', press: async (_, v) => { w.opened.push(v.left); }}), s = shop(u, w, {bookMore: {outside: '은행'}, cards: [sum]});
    w.net = 'off'; const f = await s.turn('sum'), x = await s.press('sum', {seen: marks(f)[0]}), early = w.opened.length; w.net = 'ok'; await s.press('sum', {seen: marks(f)[0]}); await s.idle(); const y = await s.press('sum', {seen: marks(await s.look('sum'))[0]});
    return [`${ko(x)} 「0원」이 저장되지 않고, 이어진 뒤 ${w.opened.join()}원으로 저장함`, f.items[0].value.left === 0 && x.why?.key === 'OFFLINE' && !early && y.ok && w.opened.join() === '84000'];
  },
  async '한 번에 받은 돈을 나눠 적다가 하나가 틀림'() {
    const w = world(), s = await opened(home('b6'), w), x = await s.edit(BK, 'split', [{id: 'o1', amount: 10000}, {id: 'o2', amount: 999999}]), a = [await pays(s), await pays(s, 'o2')].join(), y = await s.edit(BK, 'split', [{id: 'o1', amount: 10000}, {id: 'o2', amount: 20000}]);
    return [`${ko(x)} 하나도 적지 않음`, x.why?.key === 'BAD_VALUE' && a === '없음,없음' && y.ok && await pays(s, 'o2') === '20000'];
  },
  async '담을 수 있는 만큼 참'() {
    const w = world(), u = home('b7'), s = await opened(u, w), big = '가'.repeat(700000), a = await s.edit(BK, 'note', big), p = await s.edit(BK, 'pay', {id: 'o1', amount: 12000}), x = await s.edit(BK, 'note', big + big), s2 = shop(u, w), g = await s2.look(BK), y = await s2.edit(BK, 'note', '');
    return [`${ko(x)}`, a.ok && p.ok && x.why?.key === 'FULL' && g.ok && g.mine.note.length === big.length && g.mine.orders[0].pays.join() === '12000' && y.ok];
  },
  async '적는 중에 앱이 꺼지고, 켜서 또 누름'() {
    const got = [];
    for (const ms of [0, 1, 2, 4, 7, 12, 20]) { const w = world(), u = home('b8'); await opened(u, w); const life = mortal(w), s = shop(u, w, {wire: {io: life.io}}), seen = (await s.look(BK)).rev, pay = e => e.edit(BK, 'pay', {id: 'o1', amount: 12000}, {seen}); void pay(s); await wait(ms); life.kill(); const s2 = shop(u, w), f = await pay(s2); got.push(f.ok ? await pays(s2) : f.why.key); }
    return [`일곱 번 모두 ${[...new Set(got)].join(', ')}원 한 번만`, got.every(x => x === '12000')];
  },
  async '앱을 새 판으로 바꾼 뒤 되돌리기'() {
    const w = world(), u = home('b9'), s = await opened(u, w); await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); const k = book().keeps, s2 = shop(u, w, {bookMore: {keeps: {...k, v: 2, up: {1: d => ({...d, version: 2, orders: d.orders.map(o => ({...o, memo: ''}))})}, good: d => (d.orders.every(o => o.memo === '') ? {data: d} : null)}}}), f = await s2.look(BK), x = await s2.undo(BK, {seen: f.rev});
    return ['적은 것은 그대로 열리고, 모양이 다른 옛것으로는 되돌리지 않음', f.ok && f.mine.version === 2 && f.back === null && x.why?.key === 'GONE' && await pays(s2) === '12000'];
  },
  async '답장을 짓는 긴 일이 도는 동안 장부를 적음'() {
    const w = world(), slow = Array.from({length: 8}, (_, i) => 's' + i).map(id => plainCard(id, {outside: 'AI', prepare: async () => { w.long = (w.long ?? 0) + 1; await w.hold.wait; return []; }})); w.hold = gate(); const s = shop(home('b10'), w, {first: slow}); await s.edit(BK, 'order', {id: 'o1', who: 'kim', total: 84000, due: T0 - HOUR}); void s.tick(); await until(() => w.long === 3);
    await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); const t0 = Date.now(); void s.tick('edit'); let f; await until(() => { void s.look(DN).then(x => { f = x; }); return f?.items[0]?.value.left === 72000; }, 3000); const ms = Date.now() - t0, still = w.long; w.hold.open(); await s.idle();
    return [`긴 일 여덟이 셋씩 줄을 선 사이에도 장부의 셈은 ${ms}ms에 끝남`, still === 3 && w.long === 8];
  },
  async '주문 천 건을 마흔 기능이 읽음'() {
    const w = world(), many = Array.from({length: 40}, (_, i) => plainCard('calc-' + i, {uses: [BK], when: ['change', 'daily 00:00'], prepare: async ctx => [{key: 'sum', value: ctx.sees[BK].reduce((a, o) => a + o.value.left, i)}]})), u = home('b11');
    const s = shop(u, w, {cards: many}), list = Array.from({length: 1000}, (_, i) => ({id: 'n' + i, who: 'c' + (i % 90), total: 30000 + i, due: T0 + 864e5, pays: i % 3 ? [10000] : []})); put(fileOf(u, BK), {version: 1, orders: list});
    await s.tick('open'); await s.idle(); const sum = async () => (await s.look('calc-39')).items[0].value, a = await sum(), t0 = Date.now(); await s.edit(BK, 'pay', {id: 'n0', amount: 5000}); const t1 = Date.now(); await s.tick('edit'); await s.idle(); const t2 = Date.now(), b = await sum(); w.t += MIN; const did = await s.tick(); const t3 = Date.now();
    return [`적기 ${t1 - t0}ms, 마흔 기능이 모두 따라오기까지 ${t2 - t1}ms, 할 일 없는 1분에 ${t3 - t2}ms`, a - b === 5000 && !did.length && t2 - t0 < 6000 && t3 - t2 < 700];
  },
  async '영수증을 장부에 세 번 넣음(두 번은 동시에), 금액이 고쳐진 뒤 또 누름'() {
    const w = world(); w.slips = [{id: 'r1', amount: 5000}, {id: 'r2', amount: 7000}]; const u = home('b12'), s = await opened(u, w); await s.turn(SL); const f = await s.look(SL), seen = markOf(f, 'r1'), [a, b] = await Promise.all([s.press(SL, {seen}), s.press(SL, {seen})]), c = await s.press(SL, {seen});
    w.slips[0].amount = 5500; const s2 = shop(u, w), g = await s2.turn(SL), x = await s2.press(SL, {seen: markOf(g, 'r1')}), sp = (await s2.look(BK)).mine.spends;
    return [`장부에는 ${sp.map(i => i.amount).join(', ')}원 한 줄. 껐다 켜도 넣은 것으로 보임`, [a, b, c, x].every(i => i.ok) && sp.length === 1 && sp[0].amount === 5000 && g.items.map(i => i.state).join() === 'done,ready'];
  },
  async '장부에 넣은 영수증을 되돌림(영수증에서, 장부에서)'() {
    const w = world(); w.slips = [{id: 'r1', amount: 5000}]; const s = await opened(home('b13'), w); let f = await s.turn(SL); const seen = markOf(f, 'r1'); f = await s.press(SL, {seen}); const can = f.items[0].undo, a = await s.undo(SL, {seen}), n1 = (await s.look(BK)).mine.spends.length; await s.press(SL, {seen});
    const b = await s.look(BK), c = await s.undo(BK, {seen: b.rev}), d = await s.look(SL); await s.press(SL, {seen}); await s.edit(BK, 'pay', {id: 'o1', amount: 1000}); const g = await s.look(SL), x = await s.undo(SL, {seen}), sp = (await s.look(BK)).mine;
    return ['되돌리면 영수증이 다시 서고 또 넣을 수 있음. 그 뒤 다른 것을 적었으면 영수증 쪽 단추는 사라짐', can && a.items[0].state === 'ready' && n1 === 0 && c.ok && d.items[0].state === 'ready' && g.items[0].state === 'done' && !g.items[0].undo && x.why?.key === 'GONE' && sp.spends.length === 1 && sp.orders[0].pays.join() === '1000'];
  },
  async '넣은 지 한 해가 넘은 영수증이 목록에 그대로 있음'() {
    const {hash} = need('standard/solio-keep.cjs'), w = world(), u = home('b13b'), old = T0 - 500 * DAY, data = {version: 1, orders: [], spends: [{slip: 'r1', amount: 5000}]}; w.slips = [{id: 'r1', amount: 5000}];
    const took = [{from: 'bank-lines', key: 'b0', at: old}, {from: SL, key: 'r1', at: old}, ...Array.from({length: 5002}, (_, i) => ({from: SL, key: 'z' + i, at: old + i}))], std = {s: 1, v: 1, n: 1, at: old, ran: old, made: null, acts: [], took};
    put(fileOf(u, BK), {...data, _std: {...std, sum: hash([data, {...std, sum: undefined}])}}); const s = shop(u, w), go = async () => { for (const i of (await s.turn(SL)).items) if (i.state === 'ready') await s.press(SL, {seen: i.mark}); await s.idle(); };
    await go(); w.slips.push({id: 'r2', amount: 7000}); await go(); await go(); const book = readJson(fileOf(u, BK)), left = book._std.took, has = key => left.some(x => x.key === key), spends = book.spends.map(x => x.slip).join();
    return [`장부에는 ${spends} 한 줄씩. 목록에서 사라진 것 가운데 가장 오래된 둘만 잊고, 다른 기능이 넣은 것은 그대로`, spends === 'r1,r2' && has('r1') && has('r2') && has('b0') && !has('z0') && !has('z1') && has('z2') && left.length === 5003];
  },
  async '장부에 넣는 중에 앱이 꺼지고, 켜서 또 누름'() {
    const got = [];
    for (const ms of [0, 1, 2, 4, 7, 12, 20]) { const w = world(), u = home('b14'); w.slips = [{id: 'r1', amount: 5000}]; await opened(u, w); const life = mortal(w), s = shop(u, w, {wire: {io: life.io}}), seen = markOf(await s.turn(SL), 'r1'); void s.press(SL, {seen}); await wait(ms); life.kill(); const s2 = shop(u, w); await s2.turn(SL); const f = await s2.press(SL, {seen}); got.push(f.ok ? (await s2.look(BK)).mine.spends.length + '줄 ' + f.items[0].state : f.why.key); }
    return [`일곱 번 모두 ${[...new Set(got)].join(', ')}`, got.every(x => x === '1줄 done')];
  },
  async '장부가 받지 않거나, 깨졌거나, 넣는 사이 계정이 바뀜'() {
    const w = world(), u = home('b15'); w.slips = [{id: 'r1', amount: -3}, {id: 'r2', amount: 7000}]; const s = await opened(u, w), f = await s.turn(SL), x = await s.press(SL, {seen: markOf(f, 'r1')}); let go; const s2 = shop(u, w, {slipMore: {press: async (_, v, key) => { await new Promise(r => { go = r; }); return {slip: key, amount: v.amount}; }}}), p = s2.press(SL, {seen: markOf(f, 'r2')}); await until(() => go); w.user = B; w.gen = 2; go(); const y = await p, other = (await s2.look(BK)).mine.spends.length; w.user = A; w.gen = 3; s2.accountChanged(); const mine = (await s2.look(BK)).mine.spends.length;
    cut(fileOf(u, BK)); cut(twinOf(u, BK)); const z = await shop(u, w).look(SL);
    return [`${ko(x)} / ${ko(z)} 바뀐 계정의 장부에는 적지 않음`, x.why?.key === 'BAD_VALUE' && y.why?.key === 'SWITCHED' && other === 0 && mine === 0 && z.why?.key === 'NEED' && /가게 장부/.test(z.why.say)];
  },
  async '장부 하나가 바뀌어 AI를 부르는 기능 열이 따라 돎'() {
    const w = world(); let on = 0, top = 0, n = 0; const ten = Array.from({length: 10}, (_, i) => plainCard('ai-' + i, {uses: [BK], when: ['change'], outside: 'AI', prepare: async () => { on++; n++; top = Math.max(top, on); await wait(30); on--; return []; }})), s = await opened(home('b16'), w, {cards: ten}); await s.idle(); n = 0; top = 0; await s.edit(BK, 'pay', {id: 'o1', amount: 1000}); await s.tick('edit'); await s.idle();
    return [`열 번 모두 돌되 한꺼번에는 ${top}개까지`, n === 10 && top === 3];
  },
  async '인터넷이 끊긴 채 장부를 적음'() {
    const w = world(), s = await opened(home('b18'), w); w.net = 'off'; await s.edit(BK, 'pay', {id: 'o1', amount: 12000}); await s.tick('edit'); await s.idle(); const f = await s.look(DN), x = await s.press(DN, {seen: markOf(f, 'o1')});
    return [`안내는 PC 안에서 새 금액으로 준비됨. 보내기만 「${x.why?.say}」`, f.ok && f.items.find(i => i.key === 'o1').value.left === 72000 && x.why?.key === 'OFFLINE' && !w.sent.length];
  },
  async '표 없이 되돌리기를 부름'() {
    const w = world(); w.slips = [{id: 's1', amount: 5000}]; const s = await opened(home('b19'), w), f = await s.turn(SL); await s.press(SL, {seen: markOf(f, 's1')}); const x = await s.undo(SL, {}), n = (await s.look(BK)).mine.spends.length, y = await s.undo(SL, {seen: markOf(await s.look(SL), 's1')});
    return [`${ko(x)} 장부에 막 넣은 것은 그대로`, x.why?.key === 'CHANGED' && n === 1 && y.ok && (await s.look(BK)).mine.spends.length === 0];
  },
  async '서로 적고 읽게 적힌 카드'() {
    const w = world(), a = plainCard('x-book', {uses: ['x-slip'], when: ['change'], edits: {add: d => d}}), b = plainCard('x-slip', {goes: 'save', button: {say: '넣기'}, press: () => 1, into: ['x-book', 'add']}), c = plainCard('x-lost', {goes: 'save', button: {say: '넣기'}, press: () => 1, into: ['x-good', 'nope']}), d = plainCard('x-good', {edits: {add: d2 => d2}}), s = w.wire(home('b17'), [a, b, c, d]);
    return ['적을 장부가 자기를 읽거나, 없는 적기를 가리키면 그 카드만 꺼짐', s.rejected().map(r => r.id).sort().join() === 'x-book,x-lost,x-slip' && (await s.look('x-good')).ok];
  },
  async '보내기 바로 앞에 다른 PC가 먼저 보내거나 입금을 적음'() {
    const w = world(), base = book(), stuck = gate(), free = gate(); let hold = false; const io = {...w.io, open: async (...a) => { const h = await w.io.open(...a); if (hold && String(a[0]).includes(DN) && String(a[0]).endsWith('.tmp')) { hold = false; stuck.open(); await free.wait; } return h; }};
    const s = await opened(home('b20'), w, {bookMore: {prepare: async (...a) => { w.reads = (w.reads ?? 0) + 1; if (w.hold) await w.hold.wait; return base.prepare(...a); }}, dueMore: {went: async (_, key) => w.sent.some(m => m.key === key)}, wire: {io}}), f = await s.look(DN), n = w.reads;
    w.hold = gate(); await s.edit(BK, 'note', '메모'); const p = s.press(DN, {seen: markOf(f, 'o1')}); await until(() => w.reads > n); w.sent.push({key: 'o1', left: 84000}); w.hold.open(); w.hold = null; const x = await p, twice = w.sent.length; await s.idle(); // 장부를 새로 셈하기를 기다리는 사이 집 PC에서 같은 안내를 보내셨다
    const g = await s.look(DN); hold = true; const q = s.press(DN, {seen: markOf(g, 'o2')}); await stuck.wait; await s.edit(BK, 'pay', {id: 'o2', amount: 5000}); free.open(); const y = await q; await s.idle(); const z = await s.press(DN, {seen: markOf(await s.look(DN), 'o2')}); // 「하는 중」이라고 적는 그 사이에 입금을 적으셨다
    return [`집 PC에서 나간 것은 또 나가지 않음(${twice}통). ${ko(y)} 새 금액으로만 나감`, x.ok && stateOf(x, 'o1') === 'done' && twice === 1 && y.why?.key === 'CHANGED' && z.ok && w.sent.map(m => m.key + ':' + m.left).join() === 'o1:84000,o2:25000'];
  },
  async '영수증 여러 장을 한꺼번에 장부에 넣음'() {
    const w = world(), base = book(); let during = {}; const s = await opened(home('b21'), w, {bookMore: {outside: '은행', prepare: async (c, d) => [...await base.prepare(c, d), {key: 'out', value: {who: '', total: 0, left: d.spends.reduce((a, i) => a + i.amount, 0), due: T0 + DAY}}]}, slipMore: {uses: [BK], when: ['daily 23:00'], press: async (_, v, key) => { await during[key]?.(); return {slip: key, amount: v.amount}; }}});
    const lay = async n => { w.slips = Array.from({length: n}, (_, i) => ({id: 'r' + (i + 1), amount: 1000 * (i + 1)})); await s.turn(BK); return s.turn(SL); }, slip = async () => (await s.look(BK)).mine.spends.map(i => i.slip).join('+'), f = await lay(3); // 장부를 함께 읽는 영수증이라, 앞 장을 넣으면 읽던 장부가 바뀐다
    w.net = 'off'; during = {r2: () => { w.net = 'ok'; return s.turn(BK); }}; const x = await s.press(SL, {seen: marks(f)}), one = await slip(); // 둘째 장까지는 은행이 끊겨 장부를 새로 셈할 수 없고, 이어진 뒤에 셈해 보면 지출이 늘어 있다
    const g = await lay(5); during = {r4: () => s.edit(BK, 'pay', {id: 'o1', amount: 500})}; const y = await s.press(SL, {seen: ['r4', 'r5'].map(k => markOf(g, k))}); // 넷째 장을 넣는 사이 입금도 적으셨다
    return [`앞 장을 넣은 것 때문에 막히지 않고(${one} ${x.why?.key ?? '됨'}), 다른 것을 적으셨을 때만 멈춤(${await slip()} ${y.why?.key ?? '됨'})`, x.ok && one === 'r1+r2+r3' && y.why?.key === 'CHANGED' && await slip() === 'r1+r2+r3+r4'];
  },
  async '누르신 안내가 기다리는 장부의 셈을 그만두심'() {
    const w = world(), base = book(), s = await opened(home('b22'), w, {bookMore: {prepare: async (...a) => { w.reads = (w.reads ?? 0) + 1; if (w.hold) await w.hold.wait; return base.prepare(...a); }}}), f = await s.look(DN), n = w.reads;
    w.hold = gate(); await s.raw.edit(BK, 'pay', {id: 'o1', amount: 12000}, {seen: (await s.look(BK)).rev}); const p = s.press(DN, {seen: markOf(f, 'o2')}); await until(() => w.reads > n); await s.answer(BK, 'stop'); w.hold.open(); const x = await p, again = w.reads - n - 1, sent = w.sent.length; await s.idle();
    await s.press(DN, {seen: markOf(await s.look(DN), 'o2')}); return [`다시 셈하지 않고(${again}번) 누르신 안내도 조용히 그만둠(${ko(x)}). 다시 누르시면 나감`, x.ok && stateOf(x, 'o2') === 'ready' && again === 0 && sent === 0 && w.sent.map(m => m.key).join() === 'o2'];
  },
  async '잇지 않은 메일함을 함께 읽는 세 건을 한꺼번에 저장함'() {
    const w = world(), box = plainCard('mail-box', {uses: ['canon'], outside: '메일', stops: ['RECONNECT'], when: ['daily 23:00'], prepare: async () => { w.asks = (w.asks ?? 0) + 1; if (w.hold) await w.hold.wait; throw oops('NOT_CONNECTED'); }}), memo = plainCard('memo', {uses: ['mail-box'], when: ['daily 23:00'], prepare: async () => ['a', 'b', 'c'].map(key => ({key, value: 1})), button: {say: '저장'}, goes: 'save', press: async (_, v, key) => { w.opened.push(key); }});
    const s = w.wire(home('b23'), [box, memo]), f = await s.turn('memo'); w.hold = gate(); void s.turn('mail-box'); await until(() => w.asks === 1); await s.answer('mail-box', 'stop'); w.hold.open(); w.hold = null; const x = await s.press('memo', {seen: marks(f)}); // 메일함은 처음 도는 것을 그만두셨고, 그 뒤로도 잇지 않으셨다
    return [`셋 다 저장됨(${w.opened.join()}). 메일함에는 한 번만 물음`, x.ok && w.opened.join() === 'a,b,c' && w.asks === 2];
  },
  async '함께 읽는 장부에 탈이 나 안내가 막힘'() {
    const w = world(), u = home('b24'), base = book(); let down = null; const spoil = () => { cut(fileOf(u, BK)); cut(twinOf(u, BK)); }, s = await opened(u, w, {bookMore: {plan: 2, door: 'money-room', uses: ['canon'], outside: '은행', stops: ['RECONNECT'], prepare: async (...a) => { if (down === 'SPOIL') spoil(); else if (down) throw oops(down); return base.prepare(...a); }}, dueMore: {door: 'mail-room'}}), seen = markOf(await s.look(DN), 'o1');
    down = 'TOKEN_EXPIRED'; await s.edit(BK, 'note', 'x'); const a = await s.press(DN, {seen}); down = null; w.plan = 1; w.price++; const b = await s.press(DN, {seen}); w.plan = 3; down = 'SPOIL'; w.price++; const c = await s.press(DN, {seen}), d = await s.press(DN, {seen}), all = [a, b, c, d]; // 은행 연결이 풀림, 요금제를 낮추심, 새로 셈하는 사이 장부가 두 벌 다 깨짐, 깨진 뒤 또 누름
    return [[a, b, c].map(ko).join(' / '), all.map(x => x.why?.key).join() === 'RECONNECT,PLAN,NEED,NEED' && a.why.door === 'money-room' && all.every(x => /가게 장부/.test(x.why.say) && !/새로 시작/.test(x.why.button)) && /먼저 봐/.test(c.why.say) && !w.sent.length];
  },
  async '지우신 주문의 안내를 누름'() {
    const w = world(), from = (key, _, sees) => sees[BK].find(x => x.key === key).value.left, hand = dues({send: office(w, false), now: w.now, more: {id: 'due-hand', when: [], onlyPress: '한 번에 몰아서 보내시는 일이라', start: '안내 준비', from}}), s = await opened(home('b25'), w, {dueMore: {from}, cards: [hand]}), got = [];
    const seen = [[DN, markOf(await s.look(DN), 'o2')], ['due-hand', markOf(await s.turn('due-hand'), 'o2')]]; await s.edit(BK, 'drop', 'o2'); // 없어진 주문의 바탕을 물으면 던지는 카드 둘. 저절로 도는 안내와 누르실 때만 도는 안내
    for (const [id, o2] of seen) { const x = await s.press(id, {seen: o2}); await s.idle(); const y = await s.press(id, {seen: markOf(await s.look(id), 'o1')}); got.push(x.why?.key, y.ok); }
    return [`지우신 것은 바뀌었다고 하고, 멀쩡한 다른 분의 안내는 그대로 나감(${got.join()})`, got.join() === 'CHANGED,true,CHANGED,true' && w.sent.map(m => m.key + ':' + m.left).join() === 'o1:84000,o1:84000'];
  },
  async '나갔는지 모르는 알림이 선 장부에 영수증을 넣고 뺌'() {
    const w = world(); w.slips = [{id: 'r1', amount: 5000}, {id: 'r2', amount: 7000}]; const s = await opened(home('b26'), w, {bookMore: {button: {say: '알림 보내기'}, goes: 'send', outside: {press: '메일'}, stops: ['BAD_VALUE', 'UNSURE'], press: async () => { throw oops('ECONNRESET'); }}}), a = await s.press(BK, {seen: marks(await s.look(BK))[0]}), slip = async () => (await s.look(BK)).mine.spends.map(i => i.slip).join('+');
    const seen = marks(await s.turn(SL)), x = await s.press(SL, {seen}), put2 = await slip(), y = await s.undo(SL, {seen: seen[1]}); return [`장부의 얼굴은 「${ko(a)}」 그래도 넣은 것은 넣은 것(${put2}), 뺀 것은 뺀 것(${await slip()})`, a.why?.key === 'UNSURE' && x.ok && put2 === 'r1+r2' && y.ok && await slip() === 'r1' && stateOf(y, 'r2') === 'ready'];
  },
  async '은행 소식으로 장부가 도는 사이 안내를 누름'() {
    const w = world(), long = gate(), base = book(), posts = [1, 2, 3].map(n => plainCard('post-' + n, {outside: 'AI', when: ['every 60m'], prepare: async () => { w.long = (w.long ?? 0) + 1; if (w.busy) await long.wait; return []; }}));
    const s = await opened(home('b27'), w, {bookMore: {outside: '은행', when: ['on accounts', 'daily 00:00'], prepare: async (...a) => { w.reads = (w.reads ?? 0) + 1; if (w.hold) await w.hold.wait; return base.prepare(...a); }}, cards: posts}), f = await s.look(DN), n = w.reads, h = w.hold = gate(); void s.tick('accounts'); await until(() => w.reads > n);
    w.hold = null; w.busy = true; w.long = 0; w.t += 61 * MIN; void s.tick(); await until(() => w.long === 2); await s.edit(BK, 'pay', {id: 'o2', amount: 1000}); const p = s.press(DN, {seen: markOf(f, 'o1')}); for (let i = 0; i < 12; i++) await s.look(DN); h.open(); const x = await Promise.race([p, wait(6000)]), sent = w.sent.length; long.open(); await p; await s.idle(); // 바깥을 쓰는 줄 셋이 장부와 긴 글 둘로 찼고, 셋째 글이 기다리고 있다
    return [`줄 선 긴 글보다 먼저 장부를 새로 셈하고 바로 나감(${sent}통)`, x?.ok && sent === 1 && w.sent.map(m => m.key + ':' + m.left).join() === 'o1:84000'];
  },
  async '저장을 누르신 일이 앞의 일을 기다리는 사이 입금을 적음'() {
    const w = world(), u = home('b20'), asked = gate(), say = gate(), stuck = gate(), free = gate(); let ask = false, hold = false; const sum = plainCard('sum', {uses: [BK], when: ['daily 23:00'], prepare: async ctx => ctx.sees[BK].map(o => ({key: o.key, value: {left: o.value.left}})), button: {say: '저장'}, goes: 'save', press: async (_, v) => { w.opened.push(v.left); }});
    const io = {...w.io, lstat: async (...a) => { if (ask && a[0] === fileOf(u, BK)) { ask = false; asked.open(); await say.wait; } return w.io.lstat(...a); }, open: async (...a) => { const h = await w.io.open(...a); if (hold && String(a[0]).includes('.sum.')) { hold = false; stuck.open(); await free.wait; } return h; }}, s = await opened(u, w, {cards: [sum], wire: {io}}), f = await s.turn('sum');
    ask = true; const p = s.press('sum', {seen: markOf(f, 'o1')}); await Promise.race([asked.wait, p]); hold = true; const skip = s.answer('sum', 'skip', {seen: markOf(f, 'o2')}); await Promise.race([stuck.wait, skip]); const pay = s.edit(BK, 'pay', {id: 'o1', amount: 12000}); say.open(); await pay; free.open(); await skip; const x = await p, early = w.opened.length; // 장부가 맞는지 본 뒤, 앞의 일이 끝나기를 기다리는 사이에 적으셨다
    await s.idle(); const y = await s.press('sum', {seen: markOf(await s.look('sum'), 'o1')});
    return [`${ko(x)} 84,000원이 아니라 다시 셈한 ${w.opened.join()}원으로 저장함`, x.why?.key === 'CHANGED' && !early && y.ok && w.opened.join() === '72000'];
  },
  async '안내를 보내기 바로 앞에 장부 파일이 잠깐 잠김'() {
    const got = []; for (const went of [false, true]) { // 보낸 편지함을 볼 수 없는 곳과 있는 곳
      const w = world(), u = home('b21'); let arm = false; const doing = () => { try { return readJson(fileOf(u, DN))._std.acts.some(a => a.state === 'doing'); } catch { return false; } }; // 「하는 중」을 적은 뒤 장부를 한 번 더 보는 그 순간이다
      const s = await opened(u, w, {dueMore: went ? {went: async (_, key) => w.sent.some(x => x.key === key)} : {}, wire: {io: {...w.io, lstat: async (...a) => { if (arm && a[0] === fileOf(u, BK) && doing()) { arm = false; throw oops('EBUSY'); } return w.io.lstat(...a); }}}}), seen = markOf(await s.look(DN), 'o1');
      arm = true; const x = await s.press(DN, {seen}), g = await s.look(DN), y = await s.press(DN, {seen}); got.push([x.why?.key, arm, stateOf(g, 'o1'), y.why?.key ?? 'ok', w.sent.length].join(' '));
    }
    return ['아무것도 보내지 않았으니 나갔는지 여쭙지 않고, 다시 누르시면 한 통 나감: ' + got.join(' / '), got.every(x => x === 'LOCKED false ready ok 1')];
  },
  async '소식으로 도는 장부의 셈을 기다리시다 그만두심'() {
    const w = world(), base = book(); w.reads = 0; const s = await opened(home('b28'), w, {bookMore: {when: ['open', 'daily 00:00', 'on accounts'], prepare: async (...a) => { w.reads++; if (w.hold) await w.hold.wait; return base.prepare(...a); }}}), seen = markOf(await s.look(DN), 'o1');
    await s.edit(BK, 'note', '메모'); const n = w.reads; w.hold = gate(); void s.tick('accounts'); await until(() => w.reads > n); const p = s.press(DN, {seen}); for (let i = 0; i < 12; i++) await s.look(DN); await wait(100); // 누르신 셈은 소식으로 돌던 것 뒤에 줄을 섰다
    await s.answer(BK, 'stop'); w.hold.open(); w.hold = null; const x = await p; await s.idle();
    return ['이어서 하기로 한 셈도 하지 않고(' + (w.reads - n - 1) + '번) 안내도 나가지 않음(' + w.sent.length + '통)', w.reads === n + 1 && x.ok && x.cut === true && !w.sent.length];
  },
  async '영수증 여러 장을 넣는 사이 앱의 시계가 옴'() {
    const got = []; for (const [uses, when, first] of [[[BK], 2], [[BK, 'sum'], 3], [['sum'], 3], [[BK], 0, true]]) { // 장부만 읽는 영수증, 장부와 합계를 읽는 영수증, 합계만 읽는 영수증, 장부가 아직 한 번도 돌지 않은 첫날
      const w = world(), base = book(); w.slips = [1, 2, 3, 4, 5].map(n => ({id: 'r' + n, amount: 1000 * n})); let n = 0, made = 0;
      const s = w.wire(home('b29'), [book({...(first ? {when: ['daily 23:00']} : {}), prepare: async (c, d) => { w.reads = (w.reads ?? 0) + 1; return [...await base.prepare(c, d), {key: 'out', value: {who: '', total: 0, left: d.spends.reduce((a, x) => a + x.amount, 0), due: 0}}]; }}), plainCard('sum', {uses: [BK], when: ['change', 'daily 00:00'], prepare: async c => [{key: 'sum', value: c.sees[BK].reduce((a, i) => a + i.value.left, 0)}]}),
        slips({list: () => w.slips, more: {uses, when: ['change', 'every 5m'], prepare: async () => { made++; return w.slips.map(x => ({key: x.id, value: {amount: x.amount}})); }, press: async (_, v, key) => { if (++n === when) { const was = made; await s.tick(); await until(() => made > was, 1500).catch(() => {}); for (let i = 0; i < 200 && (await s.look(SL)).state === 'working'; i++) await wait(5); } return {slip: key, amount: v.amount}; }}})]);
      if (!first) { await s.edit(BK, 'order', {id: 'o1', who: 'kim', total: 84000, due: T0 - HOUR}); await s.tick('edit'); await s.idle(); }
      const x = await s.press(SL, {seen: marks(await s.turn(SL))}); await s.idle(); got.push((await s.look(BK)).mine.spends.length + (x.why?.key ?? '') + '장 ' + w.reads + '번');
    }
    return ['앞 장을 넣은 것 말고 바뀐 것이 없으니 다섯 장이 모두 들어가고, 한 장마다 장부를 다시 셈하지도 않음: ' + got.join(', '), got.join() === '5장 2번,5장 2번,5장 2번,5장 1번'];
  },
  async '함께 읽는 장부가 두 벌 다 깨짐'() {
    const w = world(), got = []; for (const door of [null, 'money-room']) { const u = home('b30'), s = await opened(u, w, {bookMore: door ? {door} : {}}), seen = markOf(await s.look(DN), 'o1'); cut(fileOf(u, BK)); cut(twinOf(u, BK)); w.t += 9 * HOUR; const {why} = await s.press(DN, {seen}); got.push([why?.key, why?.button, why?.does, why?.door].join(' ')); }
    return ['장부에 방이 있으면 그 방으로 모시고, 없으면 그 자리에서 다시 해 보시게 함: ' + got.join(' / '), got.join() === 'NEED 다시 하기 retry ,NEED 가게 장부 보기 fill money-room' && !w.sent.length];
  },
  async '장부를 읽지 못하는 동안 영수증을 봄'() {
    const got = []; for (const kind of ['새 판', '깨짐', '잠김', '때까지 잠김']) {
      const w = world(), u = home('b33'); let jam = false; w.slips = [1, 2, 3].map(n => ({id: 'r' + n, amount: 1000 * n}));
      const s = await opened(u, w, {slipMore: {edits: {memo: (d, v) => ({...d, memo: v})}}, cards: [plainCard('slip-count', {uses: [SL], when: ['daily 23:00'], prepare: async ({sees}) => sees[SL].map(i => ({key: i.key, value: i.state}))})], wire: {io: {...w.io, open: async (...a) => { if (jam && String(a[0]).includes(`.${BK}.`)) throw oops('EBUSY'); return w.io.open(...a); }}, level: async () => { if (jam && kind === '때까지 잠김') throw oops('EBUSY'); return w.lv; }}});
      await s.edit(SL, 'memo', '적어 둔 말'); const seen = marks(await s.turn(SL)); await s.press(SL, {seen: seen[0]}); await s.idle(); const files = [fileOf(u, BK), twinOf(u, BK)], saved = files.map(p => fs.readFileSync(p));
      if (kind === '새 판') files.forEach(p => { const r = readJson(p); r._std.s = 99; put(p, r); }); else if (kind === '깨짐') files.forEach(cut); else { jam = true; files.forEach(p => fs.appendFileSync(p, ' ')); }
      const f = await s.look(SL), all = (await s.look('*')).faces.find(x => x.id === SL), x = await s.press(SL, {seen: seen[1]}), y = await s.turn(SL), n = await s.turn('slip-count'); jam = false; files.forEach((p, i) => over(p, saved[i])); w.t += 5 * MIN; await s.tick(); const g = await s.look(SL);
      got.push([[f, x, y].map(z => [z.why?.key, z.items.map(i => i.key + i.button).join('+'), z.mine?.memo].join()).join(' '), all.items.length, all.mine, n.items.map(i => i.value).join('+'), g.items.map(i => i.state).join('+'), (await s.look(BK)).mine.spends.length].join(' | '));
    }
    const want = key => Array(3).fill(key + ',r1null+r2null+r3null,적어 둔 말').join(' ') + ' | 3 |  | ready+ready+ready | done+ready+ready | 1';
    return [`준비한 것과 적으신 것은 까닭과 함께 그대로 서고 넣는 단추만 쉼. 장부가 열리면 이어짐: ${got[0]}`, got.join() === [want('NEED'), want('NEED'), want('LOCKED'), want('LOCKED')].join()];
  },
  async '바탕이 이미 바뀐 영수증이 섞인 채 한꺼번에 넣음'() {
    const got = []; for (const kind of ['미리', '규칙', '입금', '둘째']) { // 누르시기 전에 입금을 적으심, 첫 장을 넣는 사이 영수증 규칙을 고치심, 첫 장을 넣는 사이 입금을 적으시고 장부도 새로 셈함, 둘째 장을 넣는 사이 입금을 적으심
      const w = world(); w.slips = [1, 2, 3].map(n => ({id: 'r' + n, amount: 1000 * n})); let first = null;
      const s = await opened(home('b32'), w, {slipMore: {uses: [BK], when: ['daily 23:00'], keeps: {v: 1, empty: () => ({version: 1, rule: 1}), good: d => ({data: d})}, edits: {rule: (d, v) => ({...d, rule: v})}, from: (key, d, sees) => (key === 'r1' ? 0 : [d.rule, sees[BK].map(o => o.value.left)]), press: async (_, v, key) => { if (key === (kind === '둘째' ? 'r2' : 'r1')) await first?.(); return {slip: key, amount: v.amount}; }}});
      const seen = marks(await s.turn(SL)), pay = async () => { await s.edit(BK, 'pay', {id: 'o1', amount: 500}); await s.turn(BK); }; if (kind === '미리') await pay(); else first = kind === '규칙' ? () => s.edit(SL, 'rule', 2) : kind === '입금' ? pay : () => s.edit(BK, 'pay', {id: 'o1', amount: 500});
      const x = await s.press(SL, {seen}); await s.idle(); got.push((await s.look(BK)).mine.spends.map(i => i.slip).join('+') + ' ' + x.why?.key);
    }
    return ['그대로인 장만 들어가고, 바탕이 바뀐 나머지는 넣지 않음: ' + got.join(', '), got.join() === 'r1 CHANGED,r1 CHANGED,r1 CHANGED,r1+r2 CHANGED'];
  },
};

/* ── 넷째: 점검하는 카드 ── */
const checks = (u, w, more, wire) => w.wire(u, [watchCard(w, more)], wire);
const nextLook = async (s, w, finds) => { w.finds = finds; w.t += 61 * MIN; await s.tick(); return s.look(CK); };
const CHECKS = {
  async '모두 괜찮으면 부르지 않음'() { const w = world(), s = checks(home('k1'), w); w.finds = {a: 0, b: 0}; const f = await s.turn(CK); return [`${f.state}, 부르는 것 ${f.left}, 괜찮은 것 ${f.items.length}`, f.state === 'done' && f.left === 0 && f.missed === 0 && f.items.every(i => i.state === 'fine' && i.button === null && !i.needs)]; },
  async '문제가 생기면 부르고, 풀리면 저절로 내려감'() { const w = world(), s = checks(home('k2'), w); w.finds = {a: 1, b: 0}; const f = await s.turn(CK), g = await nextLook(s, w, {a: 0, b: 2}), h = await nextLook(s, w, {a: 0, b: 0}); return [`${on(f, 'a').say.title} [${on(f, 'a').button}], 그다음 ${on(g, 'b').say.title} [${on(g, 'b').button}]`, f.state === 'ready' && f.left === 1 && on(f, 'a').button === '설정 열기' && on(g, 'b').button === '바로 고치기' && stateOf(g, 'a') === 'fine' && h.state === 'done']; },
  async '치운 문제는 그대로면 다시 부르지 않고, 더 나빠지면 다시 부름'() {
    const w = world(), u = home('k3'), s = checks(u, w); w.finds = {a: 1, b: 1}; const f = await s.turn(CK), x = await s.answer(CK, 'skip', {seen: on(f, 'a').mark}), g = await nextLook(s, w, {a: 1, b: 1}), s2 = checks(u, w), off = await s2.look(CK), h = await nextLook(s2, w, {a: 2, b: 1}), low = await nextLook(s2, w, {a: 1, b: 1}), high = await nextLook(s2, w, {a: 2, b: 1}), y = await s2.answer(CK, 'skip', {seen: on(high, 'a').mark}), z = await nextLook(s2, w, {a: 1, b: 1}), again = await nextLook(s2, w, {a: 2, b: 1});
    return ['껐다 켜도 기억하고, 낮아졌다가 다시 급해져도 부름. 다시 선 것은 풀리거나 또 넘기실 때까지 내려가지 않음', stateOf(x, 'a') === 'skip' && x.left === 1 && stateOf(g, 'a') === 'skip' && stateOf(off, 'a') === 'skip' && [h, low, high].every(v => stateOf(v, 'a') === 'ready') && stateOf(y, 'a') === 'skip' && stateOf(z, 'a') === 'skip' && stateOf(again, 'a') === 'ready'];
  },
  async '옛 화면에서 넘기거나 다시 하기를 누름'() {
    const w = world(), s = checks(home('k3b'), w); w.finds = {a: 1, b: 'SLOW'}; const f = await s.turn(CK), g = await nextLook(s, w, {a: 2, b: 1}), n = w.looks, x = await s.answer(CK, 'skip', {seen: on(f, 'a').mark}), y = await s.answer(CK, 'retry', {seen: on(f, 'b').mark}), z = await s.answer(CK, 'skip'); await s.idle(); const h = await s.look(CK);
    return [`${ko(x)} 넘긴 것도 다시 본 것도 없음`, [x, y, z].every(v => v.why?.key === 'CHANGED') && w.looks === n && g.left === 2 && h.left === 2 && !h.passed];
  },
  async '치운 문제가 풀렸다가 다시 생기면 새로 부름'() { const u = home('k4'), w = world(), s = checks(u, w), acts = () => readJson(fileOf(u, CK))._std.acts.length; w.finds = {a: 1}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); const kept = acts(), ok = await nextLook(s, w, {a: 0}), left = acts(), back = await nextLook(s, w, {a: 1}), gone = await nextLook(s, w, {}); return [`사라진 것도 풀린 것으로 봄. 적어 둔 넘김 ${kept}건은 풀리면 ${left}건`, kept === 1 && !left && stateOf(ok, 'a') === 'fine' && stateOf(back, 'a') === 'ready' && !gone.items.length && gone.state === 'done']; },
  async '치운 것을 되돌림'() { const w = world(), s = checks(home('k5'), w); w.finds = {a: 1}; const f = await s.turn(CK), x = await s.answer(CK, 'skip', {seen: on(f, 'a').mark}), y = await s.undo(CK, {seen: on(f, 'a').mark}); return ['넘긴 것이 다시 섬', x.state === 'done' && on(x, 'a').undo && y.state === 'ready' && y.left === 1]; },
  async '이번에 보지 못한 것은 풀린 것으로 치지 않음'() {
    const w = world(), s = checks(home('k6'), w); w.finds = {a: 1, b: 0, c: 1}; const f = await s.turn(CK), t0 = f.at; await s.answer(CK, 'skip', {seen: on(f, 'c').mark}); const g = await nextLook(s, w, {a: 'SLOW', b: 'SLOW', c: 'SLOW', d: 'SLOW'}), p = await s.press(CK, {seen: on(g, 'a').mark}), h = await nextLook(s, w, {a: 1, b: 0, c: 1, d: 0});
    return [`앞서 본 문제는 그때와 함께 그대로 서고, 넘기신 것도 그대로. 괜찮던 것과 처음 보는 것 ${g.missed}가지는 「확인하지 못함」`, stateOf(g, 'a') === 'ready' && on(g, 'a').at === t0 && on(g, 'a').button === '설정 열기' && /늦/.test(on(g, 'a').why.say) && p.ok && w.opened.join() === 'a' && stateOf(g, 'b') === 'stopped' && !on(g, 'b').needs && stateOf(g, 'c') === 'skip' && g.missed === 2 && g.left === 1 && stateOf(h, 'c') === 'skip' && on(h, 'a').at > t0 && h.missed === 0];
  },
  async '점검 전체가 막힘'() { const w = world(), s = checks(home('k7'), w); w.finds = {a: 1, b: 0}; const f = await s.turn(CK); w.fall = 'ETIMEDOUT'; const g = await nextLook(s, w, {}); w.fall = null; w.finds = {a: 0, b: 0}; w.t += 6 * MIN; await s.tick(); const h = await s.look(CK); return [`${ko(g)} 앞서 본 것은 그대로, 풀리면 저절로 다시 봄`, g.why?.key === 'SLOW' && g.at === f.at && g.left === 1 && stateOf(g, 'a') === 'ready' && h.state === 'done']; },
  async '설정을 고치고 솔리오로 돌아오시면 바로 다시 봄'() { const w = world(), s = checks(home('k8'), w); w.finds = {a: 1, b: 1}; const f = await s.turn(CK), idle = await s.tick('back'); await s.press(CK, {seen: on(f, 'a').mark}); w.finds = {a: 0, b: 1}; w.t += 2 * MIN; const did = await s.tick('back'), g = await s.look(CK), once2 = await s.tick('back'); return ['단추로 열어 드린 뒤에만, 그 건만, 풀리면 그만', !idle.length && did.join() === CK && w.saw.at(-1).only.join() === 'a' && stateOf(g, 'a') === 'fine' && g.left === 1 && !once2.length]; },
  async '점검이 PC에 무엇을 고침'() { const w = world(), s = checks(home('k9'), w, {goes: 'save', press: async (_, v, key) => { w.opened.push(key); if (!w.stuck) w.finds[key] = 0; }}); w.finds = {a: 1, b: 1}; const f = await s.turn(CK), n = w.looks; await s.press(CK, {seen: on(f, 'a').mark}); await s.idle(); const g = await s.look(CK); w.stuck = true; w.t += MIN; await s.press(CK, {seen: on(g, 'b').mark}); await s.idle(); const h = await s.look(CK), back = await nextLook(s, w, {a: 1, b: 0}); return ['고친 뒤 바로 다시 보아, 고쳐지지 않았으면 다시 서고, 나중에 같은 문제가 또 생겨도 섬', w.looks === n + 3 && stateOf(g, 'a') === 'fine' && g.left === 1 && stateOf(h, 'b') === 'ready' && stateOf(back, 'a') === 'ready']; },
  async '고친 뒤 확인을 거듭 못 함'() {
    const w = world(), s = checks(home('k9b'), w, {goes: 'save', press: async (_, v, key) => { w.finds[key] = 'SLOW'; }}), next = async m => { w.t += m * MIN; await s.tick(); return stateOf(await s.look(CK), 'a'); }; w.finds = {a: 1}; const f = await s.turn(CK), x = await s.press(CK, {seen: on(f, 'a').mark}); await s.idle(); const got = [stateOf(await s.look(CK), 'a'), await next(6), await next(11)], g = await s.look(CK); w.finds = {a: 0}; const last = await next(21);
    return [`${got.join(', ')}. 세 번째에는 「${on(g, 'a').why?.say}」`, x.ok && got.join() === 'done,done,ready' && on(g, 'a').why?.key === 'SLOW' && g.left === 1 && last === 'fine'];
  },
  async '하나씩 보는 점검(열쇠 다섯 가운데 하나만 답이 없음)'() {
    const w = world(); let calls = 0; const list = ['k1', 'k2', 'k3', 'k4', 'k5'], s = checks(home('k10'), w, {prepare: ctx => ctx.each(list, k => k, async k => { calls++; if (w.bad === k) throw oops('ETIMEDOUT'); return {call: w.dead === k ? 1 : 0}; })}); const f = await s.turn(CK); w.bad = 'k2'; w.dead = 'k3'; const g = await nextLook(s, w), n = calls; w.bad = null; w.dead = null; const h = await nextLook(s, w);
    return [`바탕이 그대로여도 볼 때마다 새로 봄(${calls}번)`, f.state === 'done' && n === 10 && stateOf(g, 'k2') === 'stopped' && on(g, 'k2').value.call === 0 && g.missed === 1 && stateOf(g, 'k3') === 'ready' && h.state === 'done' && h.missed === 0];
  },
  async '주소를 더해도 넘기신 것이 살아나지 않음'() { const w = world(), s = checks(home('k11'), w, {edits: {add: d => ({...d, n: (d.n ?? 0) + 1})}}); w.finds = {a: 1}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); await s.edit(CK, 'add', {}); await s.tick('edit'); const g = await s.look(CK); return ['자료를 고쳐도 넘기신 것은 그대로', w.looks === 2 && stateOf(g, 'a') === 'skip']; },
  async '사장님이 정한 시각에 점검'() { const w = world(); w.own = '09:30'; const s = checks(home('k12'), w, {when: ['daily own']}); w.finds = {}; w.t = at('2026-12-24T09:00:00'); await s.tick(); const n1 = w.looks; w.t = at('2026-12-24T09:29:00'); await s.tick(); const n2 = w.looks; w.t = at('2026-12-24T09:31:00'); await s.tick(); const n3 = w.looks; w.own = '14:00'; w.t = at('2026-12-24T13:59:00'); await s.tick(); const n4 = w.looks; w.t = at('2026-12-24T14:01:00'); await s.tick(); await s.tick(); const n5 = w.looks; w.own = '엉뚱'; w.t = at('2026-12-25T23:01:00'); await s.tick(); return [`시각을 바꾸시면 바로 그 시각에. ${[n1, n2, n3, n4, n5, w.looks].join(' ')}`, [n1, n2, n3, n4, n5, w.looks].join() === '1,1,2,2,3,4']; },
  async '모든 기능을 한꺼번에 봄'() { const w = world(), s = w.wire(home('k13'), [plainCard('one'), plainCard('two', {place: 'hidden', says: undefined})]), all = await s.look('*'), two = await s.look(['two', 'one', 'nope']), own = await s.look('two'); w.user = null; const out = await s.look('*'); return [all.faces.map(f => f.id + ' ' + f.state).join(', ') + '. 숨은 카드와 사장님의 자료는 빠짐', all.ok && all.faces.map(f => f.id).join() === 'one' && all.faces[0].mine === null && two.faces.map(f => f.id).join() === 'one' && own.state === 'first' && own.mine !== null && !out.faces.length]; },
  async '보이는 말이 잘못 적힌 카드'() { const w = world(), s = checks(home('k14'), w, {name: 'PC 점검', says: v => ({title: v.nothing.here})}); w.finds = {a: 1}; const f = await s.turn(CK), l = w.log.find(x => x.step === '보기'); return ['화면은 서고 기능 이름으로 보이며 기록에 자리가 남음', f.state === 'ready' && f.items[0].say.title === 'PC 점검' && l?.why === 'OURS' && /상황\.cjs:\d+/.test(l.file)]; },
  async '점검하는 카드는 밖으로 보내지 못함'() { const c = {...plainCard('x', {calls: () => 1, kind: () => 'k', button: {say: '보내기'}, goes: 'send', outside: {press: '메일'}, press: async () => {}})}; return [cardProblem(c) + ', ' + cardProblem({...c, goes: 'open', says: undefined}), cardProblem(c) === '7 누르면 일어나는 일' && cardProblem({...c, goes: 'open'}) === null && cardProblem({...c, goes: 'open', says: undefined}) === '5 보이는 자리와 말' && cardProblem({...c, goes: 'open', calls: 1}) === '5 보이는 자리와 말' && cardProblem({...c, goes: 'open', kind: undefined}) === '5 보이는 자리와 말']; },
  async '거듭 보지 못하던 건을 고치심'() {
    const run = async (name, before) => { const w = world(), s = checks(home(name), w, {goes: 'save', when: ['weekly mon 09:00'], press: async () => {}}), state = async m => { w.t += m * MIN; await s.tick(); await s.idle(); return stateOf(await s.look(CK), 'a'); }; w.finds = {a: 1}; let f = await s.turn(CK); w.finds = {a: 'SLOW'}; for (let i = 0; i < before; i++) { w.t += MIN; f = await s.turn(CK); } const x = await s.press(CK, {seen: on(f, 'a').mark}); await s.idle(); return [x.ok, await state(0), await state(6), await state(11)].join(' '); }, got = [await run('k15', 0), await run('k15b', 2)];
    return [`고치신 뒤에 못 본 것만 세므로 처음 못 본 건도, 이미 두 번 못 본 건도 세 번째에 다시 섬: ${got.join(' / ')}`, got.every(x => x === 'true done done ready')];
  },
};

/* ── 다섯째: 한 길이 지키는 것. 앞의 네 묶음에서 드러나지 않는 약속을 하나씩 본다 ── */
const readable = f => { try { readJson(f); return true; } catch { return false; } };
const looksOf = w => w.saw.map(s => s.cause + (s.only ? ':' + s.only.join('+') : '')).join(' ');
const slowCard = (id, w, more) => plainCard(id, {prepare: async () => { w.now2 = (w.now2 ?? 0) + 1; w.top = Math.max(w.top ?? 0, w.now2); (w.ran ??= []).push(id); await w.hold?.wait; w.now2--; return []; }, ...more});
const RULES = {
  async '한 건만 다시 본 회차는 그 건만 바꿈'() {
    const w = world(), s = checks(home('r1'), w); w.finds = {a: 1, b: 1, c: 'SLOW'}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'b').mark}); w.t += 6 * MIN; w.finds = {a: 0, b: 0, c: 0}; const did = await s.tick(), g = await s.look(CK);
    const w2 = world(), s2 = checks(home('r1a'), w2); w2.finds = {a: 2, b: 'SLOW'}; const x = await s2.turn(CK); await s2.answer(CK, 'skip', {seen: on(x, 'a').mark}); w2.lv = 0; w2.t += 8 * DAY; await s2.answer(CK, 'retry', {seen: on(x, 'b').mark}); await s2.idle(); const y = await s2.look(CK); // 여드레 뒤 하나만 다시 보셨다. 보지 않은 급한 것의 넘김은 그대로다
    return [`못 본 하나만 다시 봄(${looksOf(w)}). 나머지의 본 때와 넘김은 그대로`, looksOf(w2) === 'hand hand:b' && stateOf(y, 'a') === 'skip' && did.join() === CK && looksOf(w) === 'hand again:c' && stateOf(g, 'c') === 'fine' && on(g, 'c').at === w.t && stateOf(g, 'a') === 'ready' && on(g, 'a').at === f.at && stateOf(g, 'b') === 'skip' && g.at === f.at && f.next === f.at + 5 * MIN && g.next === f.at + HOUR]; // 다음 때는 못 본 것을 다시 볼 때였다가, 보고 나면 정한 때로 돌아온다
  },
  async '하나만 다시 보다가 함께 본 것'() {
    const w = world(), s = checks(home('r1d'), w, {prepare: async ctx => { (w.saw ??= []).push({only: ctx.only, cause: ctx.cause}); return w.all; }}); // 하나를 보려고 원천을 열면 다른 것까지 함께 보이는 점검
    w.all = [{key: 'a', value: {call: 1}}, {key: 'b', value: {call: 1}}, {key: 'c', missed: 'SLOW'}]; const f = await s.turn(CK); w.t += 6 * MIN; w.all = [{key: 'c', value: {call: 0}}, {key: 'b', value: {call: 0}}, {key: 'd', value: {call: 2}}, {key: 'a', missed: 'SLOW'}, {key: 'e', missed: 'SLOW'}]; await s.tick(); const g = await s.look(CK), saw = looksOf(w);
    w.all = {need: {say: 'AI 계정', word: '연결 전'}}; await s.answer(CK, 'retry', {seen: on(g, 'd').mark}); await s.idle(); const h = await s.look(CK);
    return [`제대로 본 것은 처음 보는 것까지 바로 서고(${g.items.map(i => i.key + ' ' + i.state).join(', ')}), 못 본 것은 앞의 것을 건드리지 않음. 점검할 것이 없어졌으면 「${h.need?.word}」`, saw === 'hand again:c' && stateOf(g, 'c') === 'fine' && stateOf(g, 'b') === 'fine' && on(g, 'b').at === w.t && stateOf(g, 'd') === 'ready' && stateOf(g, 'a') === 'ready' && on(g, 'a').at === f.at && on(g, 'a').why === null && !on(g, 'e') && g.at === f.at && f.next === f.at + 5 * MIN && g.next === f.at + HOUR && h.need?.word === '연결 전' && !h.items.length && h.at === null && looksOf(w).endsWith('hand:d')];
  },
  async '한 건만 다시 보았는데 그 건이 사라졌거나, 앞서 본 것이 없음'() {
    const w = world(), s = checks(home('r1b'), w); w.finds = {a: 1, b: 1}; const f = await s.turn(CK); w.finds = {b: 1}; await s.answer(CK, 'retry', {seen: on(f, 'a').mark}); await s.idle(); const g = await s.look(CK);
    const w2 = world(), s2 = checks(home('r1c'), w2); w2.fall = 'ETIMEDOUT'; await s2.turn(CK); w2.fall = null; w2.finds = {a: 1, b: 0}; w2.t += 6 * MIN; await s2.tick(); const h = await s2.look(CK);
    return ['사라진 건은 풀린 것으로 내리고, 앞서 본 것이 없으면 모두 봄', looksOf(w) === 'hand hand:a' && g.items.map(i => i.key).join() === 'b' && w2.saw.at(-1).only === null && h.items.length === 2 && h.at === w2.t];
  },
  async '꼴이 틀린 건은 풀린 것이 아님'() {
    const w = world(), s = checks(home('r2'), w, {calls: v => { if (v.boom) throw new TypeError('x'); return v.call; }}); w.finds = {a: 1, b: 1, c: 1, d: 1}; const f = await s.turn(CK), g = await nextLook(s, w, {a: {call: '많음'}, b: {call: 7}, c: {call: 1, kind: ''}, d: {call: 1, boom: true}}), n = w.log.filter(l => l.part && l.why === 'OURS');
    const w2 = world(), s2 = checks(home('r2b'), w2, {prepare: async () => (w2.holed ? [{key: 'b', value: {call: 0}}, {value: {call: 0}}] : [{key: 'a', value: {call: 1}}, {key: 'b', value: {call: 0}}])}); await s2.turn(CK); w2.holed = true; const h = await nextLook(s2, w2);
    return [`넷 모두 앞서 본 문제로 그대로 서고, 이름조차 없으면 그 회차가 멈춤. ${ko(h)}`, g.items.every((i, x) => i.state === 'ready' && i.why.key === 'OURS' && i.at === f.items[x].at && i.value.call === 1) && g.left === 4 && n.length === 4 && n.some(l => /상황\.cjs:\d+/.test(l.file)) && h.why?.key === 'OURS' && stateOf(h, 'a') === 'ready'];
  },
  async '옛 판이 남긴 값을 지금 카드가 읽지 못함'() {
    const w = world(), s = checks(home('r2c'), w, {calls: v => { if (w.strict && v.old) throw new TypeError('x'); return v.call; }}); w.finds = {a: {call: 1, old: true}}; await s.turn(CK); w.strict = true; const f = await s.look(CK), g = await nextLook(s, w, {a: 'SLOW'}), h = await nextLook(s, w, {a: 0});
    return ['보이지 못할 값은 버리고 「확인하지 못함」으로 두었다가, 다시 보면 제자리로', f.why?.key === 'OURS' && !f.items.length && g.ok && stateOf(g, 'a') === 'stopped' && on(g, 'a').value === null && on(g, 'a').at === null && h.state === 'done'];
  },
  async '괜찮던 것이 사장님이 풀어 주셔야 보이게 됨'() {
    const w = world(), s = checks(home('r2d'), w); w.finds = {a: 0, b: 1}; await s.turn(CK); const f = await nextLook(s, w, {a: 'RECONNECT', b: 'RECONNECT'}), a = on(f, 'a'), x = await s.press(CK, {seen: a.mark}), y = await s.press(CK, {seen: on(f, 'b').mark}), g = await s.answer(CK, 'skip', {seen: a.mark}), quiet = await nextLook(s, w, {a: 'OFFLINE', b: 0}), late = await s.answer(CK, 'skip', {seen: a.mark}), same = await nextLook(s, w, {a: 'RECONNECT', b: 0}), other = await nextLook(s, w, {a: 'NEED', b: 0}); await s.answer(CK, 'skip', {seen: on(other, 'a').mark}); const h = await nextLook(s, w, {a: 1, b: 0});
    return [`${a.state}, 「${a.why?.say}」 [${a.why?.button}]. 괜찮다던 옛 말에 단추를 달지 않음. 넘기신 뒤에는 같은 까닭이면 그대로 두고, 다른 까닭이나 진짜 문제로 바뀌면 다시 부름`, a.state === 'stopped' && a.needs && a.button === null && a.say.line === null && !!a.why?.button && f.left === 2 && x.why?.key === 'GONE' && y.ok && w.opened.join() === 'b' && stateOf(g, 'a') === 'skip' && stateOf(quiet, 'a') === 'stopped' && !quiet.left && late.why?.key === 'CHANGED' && stateOf(same, 'a') === 'skip' && stateOf(other, 'a') === 'stopped' && other.left === 1 && stateOf(h, 'a') === 'ready'];
  },
  async '점검할 것이 아직 없음'() {
    const w = world(), u = home('r3'), more = {reads: [{say: '내 사이트 주소', must: true, has: d => !!d.n}], edits: {add: d => ({...d, n: 1}), clear: d => ({...d, n: 0})}}, s = checks(u, w, more); w.finds = {a: 1}; const f = await s.turn(CK); for (let i = 0; i < 5; i++) { w.t += 61 * MIN; await s.tick(); } const none = w.looks ?? 0, g = await checks(u, w, more).look(CK);
    const x = await s.edit(CK, 'add'); await s.tick('edit'); const h = await s.look(CK); await s.edit(CK, 'clear'); await s.tick('edit'); const y = await s.look(CK);
    return [`멈춤이 아니라 「${f.need?.word}」 [${f.need?.do}]. 적으시면 바로 돌고, 비우시면 옛 경고도 내려감`, f.ok && f.state === 'first' && f.why === null && none === 0 && g.need?.word === '내 사이트 주소 적기 전' && x.need === null && h.state === 'ready' && h.need === null && w.looks === 1 && y.need && !y.items.length && y.state === 'first'];
  },
  async '카드가 「연결 전」이라고 답함'() {
    const w = world(), s = checks(home('r3b'), w, {prepare: async ctx => { w.looks = (w.looks ?? 0) + 1; return w.none ? {need: {say: 'AI 계정', do: '계정 잇기', word: '연결 전'}} : ctx.each(['a'], k => k, async () => ({call: 1})); }}); const f = await s.turn(CK); w.none = true; const g = await nextLook(s, w), n = w.looks; w.t += 10 * MIN; await s.tick(); w.none = false; const h = await nextLook(s, w);
    return [`${g.need?.word}. 앞의 경고는 내려가고, 매분 다시 묻지 않음`, f.left === 1 && g.ok && g.state === 'first' && g.need?.word === '연결 전' && !g.items.length && g.at === null && w.looks === n + 1 && h.left === 1 && h.need === null];
  },
  async '적으실 자리가 카드의 자리와 다름'() {
    const w = world(), wire = {shared: {canon: async () => w.shop ?? {}}}, shop = {uses: ['canon'], reads: [{say: '한 줄 소개', must: true, has: (_, sees) => !!sees.canon.line, door: 'shop'}]}, s = w.wire(home('r3c'), [watchCard(w, {...shop, door: 'visits'}), plainCard('mk', {...shop, door: 'visits'})], wire);
    w.finds = {a: 1}; const f = await s.turn(CK), g = await s.turn('mk'); w.shop = {line: '빵집'}; const h = await s.turn(CK), u = home('r3d'), t = w.wire(u, [plainCard('bk', {door: 'book', edits: {add: d => ({...d, n: 1})}}), plainCard('rd', {uses: ['bk'], when: ['change'], door: 'visits'})]); await t.edit('bk', 'add'); await t.turn('bk'); for (const file of [fileOf(u, 'bk'), twinOf(u, 'bk')]) cut(file); const x = await t.turn('rd');
    return [`적기 전에는 「${f.need?.door}」, 멈추면 「${g.why?.door}」, 읽는 기능이 멈췄으면 그 기능의 「${x.why?.door}」`, f.need?.door === 'shop' && f.door === 'visits' && g.why?.key === 'NEED' && g.why.door === 'shop' && g.door === 'visits' && h.need === null && h.left === 1 && x.why?.key === 'NEED' && x.why.door === 'book'];
  },
  async '가게 정보의 어느 칸이 있어야 하는지 카드에 적음'() {
    const w = world(), wire = {shared: {canon: async () => w.shop}}, s = checks(home('r3e'), w, {uses: ['canon'], reads: [{say: '한 줄 소개와 손님', must: true, at: ['identity.oneLiner', 'audience.who'], nice: ['taste.words']}]}, wire); w.finds = {a: 1}; const words = [];
    for (const shop of [{}, {identity: {oneLiner: '빵집'}}, {identity: {oneLiner: '빵집'}, audience: {who: ''}}, {identity: {oneLiner: ' '}, audience: {who: ['동네 손님']}}, {identity: {oneLiner: '빵집'}, audience: {who: []}}, {identity: {oneLiner: '빵집'}, audience: {who: [' ']}}, {identity: {oneLiner: '빵집'}, audience: {who: ['동네 손님']}}]) { w.shop = shop; words.push((await s.turn(CK)).need?.word ?? '점검함'); }
    const f = await s.look(CK); return [words.join(', '), words.slice(0, 6).every(x => x === '한 줄 소개와 손님 적기 전') && words[6] === '점검함' && JSON.stringify(f.reads) === JSON.stringify([{say: '한 줄 소개와 손님', must: true, at: ['identity.oneLiner', 'audience.who'], nice: ['taste.words']}])];
  },
  async '저절로 돌지 않는 기능이 멈춤'() {
    const w = world(), s = checks(home('r7b'), w, {when: [], onlyPress: '오래 걸려 누르실 때만 합니다', start: '점검 시작'}); w.fall = 'ETIMEDOUT'; const f = await s.turn(CK), g = await s.look(CK); w.fall = null; w.finds = {a: 1, b: 'SLOW'}; const h = await s.turn(CK); w.t += 2 * HOUR; await s.tick(); await s.tick('open'); const n = w.looks;
    const w2 = world(), s2 = checks(home('r7c'), w2); w2.finds = {b: 'SLOW'}; const x = await s2.turn(CK); w2.lv = 0; const y = await s2.look(CK), auto = v => /저절로/.test(v.why.say); // 이어서 쉬게 하셨다
    return [`${f.why?.say} 쉬는 중에도 「${on(y, 'b').why.say}」`, [f, g, on(h, 'b'), on(y, 'b')].every(v => v.why?.button === '다시 하기' && v.why.does === 'retry') && on(x, 'b').why.button === null && [f, g].every(v => v.why?.key === 'SLOW' && !auto(v) && !v.why.waits && v.next === null) && !auto(on(h, 'b')) && !on(h, 'b').why.waits && n === 2 && auto(on(x, 'b')) && on(x, 'b').why.waits && !auto(on(y, 'b')) && !on(y, 'b').why.waits];
  },
  async '단추는 건의 이름과 자료를 함께 받음'() {
    const w = world(), s = checks(home('r7d'), w, {edits: {name: (d, v) => ({...d, name: v})}, button: {say: (v, env, {key, data}) => `${data.name} ${key} 열기 ${env.version}`, when: (v, env, {key, data}) => key !== data.shut}}); w.finds = {a: 1, b: 1}; await s.edit(CK, 'name', '우리'); const f = await s.turn(CK), x = await s.press(CK, {seen: on(f, 'a').mark}); w.t += MIN;
    const w2 = world(), s2 = checks(home('r7e'), w2, {button: {say: '열기', when: (v, env, {key}) => key !== 'b'}}); w2.finds = {a: 1, b: 1}; const g = await s2.turn(CK), y = await s2.press(CK, {seen: on(g, 'b').mark}), z = await s2.press(CK, {seen: on(g, 'a').mark});
    return [`[${on(f, 'a').button}] [${on(f, 'b').button}]. 단추가 없는 건은 눌리지 않음`, on(f, 'a').button === '우리 a 열기 0.6.37' && on(f, 'b').button === '우리 b 열기 0.6.37' && x.ok && on(g, 'a').button === '열기' && on(g, 'b').button === null && y.why?.key === 'GONE' && z.ok && w2.opened.join() === 'a'];
  },
  async '도는 중에 또 부르심'() {
    const w = world(), s = checks(home('r4'), w, {when: ['open', 'every 60m', 'on accounts']}); w.finds = {a: 1, b: 1}; const f = await s.turn(CK), hold = () => { w.saw = []; w.hold = gate(); return () => until(() => w.saw.length === 1); }; let begun = hold();
    void s.answer(CK, 'retry', {seen: on(f, 'a').mark}); await begun(); const both = Promise.all([s.turn(CK), s.turn(CK)]); w.hold.open(); const [x, y] = await both; await s.idle(); const one = looksOf(w); begun = hold(); // 하나만 보는 중에 모두를 부르심
    const p = s.turn(CK); await begun(); await s.answer(CK, 'retry', {seen: on(f, 'a').mark}); w.hold.open(); await p; await s.idle(); const two = looksOf(w); begun = hold(); // 모두를 보는 중에 하나를 부르심
    const q = s.turn(CK); await begun(); void s.tick('accounts'); await wait(5); void s.tick('accounts'); await wait(5); w.hold.open(); await q; await s.idle(); const three = looksOf(w); // 도는 사이에 난 사건
    return [`${one} / ${two} / ${three}`, one === 'hand:a hand' && x.at === y.at && two === 'hand' && three === 'hand accounts'];
  },
  async '사건으로 가볍게 도는 중에 누르심'() {
    const w = world(), s = checks(home('r4b'), w, {when: ['open', 'on accounts']}); w.finds = {a: 1}; w.hold = gate(); void s.tick('accounts'); await until(() => w.saw?.length === 1); const p = s.turn(CK); w.hold.open(); const f = await p;
    return ['가벼운 회차가 끝난 뒤 제대로 한 번 더 봄: ' + looksOf(w), looksOf(w) === 'accounts hand' && f.state === 'ready'];
  },
  async '소식으로 가볍게 본 것은 정해 둔 때를 미루지 않음'() {
    const more = {when: ['every 60m', 'on accounts']}, w = world(), s = checks(home('r4c'), w, more); w.finds = {a: 1}; const f = await s.turn(CK); w.t += 40 * MIN; w.finds = {a: 0}; await s.tick('accounts'); const g = await s.look(CK); w.t += 21 * MIN; await s.tick();
    const w2 = world(), s2 = checks(home('r4d'), w2, more); await s2.tick('accounts'); await s2.tick(); // 처음부터 소식으로만 보았다
    return [`소식은 바로 보이고 한 시간마다의 점검도 제때 돎(${looksOf(w)}). 소식만으로는 점검한 것으로 치지 않음(${looksOf(w2)})`, stateOf(g, 'a') === 'fine' && g.next === f.next && looksOf(w) === 'hand accounts clock' && looksOf(w2) === 'accounts clock'];
  },
  async '가벼운 소식은 무거운 줄을 기다리지 않고, 무거운 일은 가벼운 줄에서 하지 않음'() {
    const w = world(), deep = gate(), s = w.wire(home('r5e'), [slowCard('h1', w, {heavy: true, when: ['open'], prepare: async () => { (w.ran ??= []).push('h1'); await deep.wait; return []; }}), ...['w1', 'w2', 'w3'].map(id => slowCard(id, w, {when: ['on keys']})), watchCard(w, {heavy: true, when: ['every 60m', 'on accounts']})]);
    w.finds = {a: 1}; await s.turn(CK); w.saw = []; void s.tick('open'); await until(() => w.ran?.length === 1); void s.tick('accounts'); await until(() => w.saw.length, 2000).catch(() => {}); while ((await s.look(CK)).state === 'working' && w.saw.length) await wait(2); const soon = looksOf(w); // 무거운 줄은 h1이 쓰고 있다
    w.saw = []; w.hold = gate(); void s.tick('keys'); await until(() => w.ran.length === 4); void s.tick('accounts'); while ((await s.look(CK)).state !== 'working') await wait(2); // 가벼운 줄도 꽉 차서 소식이 줄을 섰다
    const a = await s.turn('*', {bot: 'guard'}); w.hold.open(); w.hold = null; for (const id of ['w1', 'w2', 'w3']) while ((await s.look(id)).state === 'working') await wait(2); await until(() => w.saw.length, 500).catch(() => {}); const early = looksOf(w); deep.open(); await s.idle(); // 가벼운 줄이 다 빈 뒤에도 잠깐 지켜본다
    return [`소식은 바로 봄(${soon}). 줄에 선 사이 누르신 점검은 앞의 무거운 일이 끝난 뒤에 봄(${early || '아직'}, ${looksOf(w)})`, soon === 'accounts' && a.did.join() === CK && early === '' && looksOf(w) === 'hand'];
  },
  async '줄은 셋이고, 무거운 것은 하나씩, 줄에 선 동안에도 「준비 중」'() {
    const w = world(), heavy = ['h1', 'h2', 'h3'].map(id => slowCard(id, w, {heavy: true})), s = w.wire(home('r5'), heavy); w.hold = gate(); const p = s.tick('open'); await until(() => w.ran?.length); const mid = await s.look('*'); w.hold.open(); await p;
    return [`한꺼번에 ${w.top}개. 줄에 선 카드의 얼굴 ${mid.faces.map(f => f.state).join(', ')}`, w.top === 1 && w.ran.length === 3 && mid.faces.every(f => f.state === 'working')];
  },
  async '「한 번에 점검」은 바로 답하고 줄의 맨 앞에 섬'() {
    const w = world(), many = Array.from({length: 9}, (_, i) => slowCard('w' + i, w, {outside: 'AI'})), k = (id, more) => watchCard(w, {id, outside: '사이트', prepare: async () => { w.ran.push(id); return []; }, ...more}), s = w.wire(home('r5b'), [...many, k('k1'), k('k2', {bot: 'money'}), k('k3', {when: [], onlyPress: '손으로만', start: '보기'}), k('k4', {place: 'hidden'})]);
    w.hold = gate(); void s.tick('open'); await until(() => w.ran?.length === 3); const t0 = Date.now(), a = await s.turn('*', {bot: 'guard'}), ms = Date.now() - t0, before = w.ran.length; w.hold.open(); await s.idle();
    return [`${a.did.join()}만 세우고 ${ms}ms에 답함. 줄 순서 ${w.ran.join(' ')}`, a.ok && a.did.join() === 'k1' && before === 3 && w.ran.indexOf('k1') === 3 && !w.ran.includes('k3')];
  },
  async '줄에 서 있는 사이 저장 파일이 깨짐'() {
    const w = world(), u = home('r5d'), slow = ['w1', 'w2', 'w3'].map(id => slowCard(id, w)), s = w.wire(u, [...slow, watchCard(w)]); w.finds = {a: 'SLOW', b: 1}; await s.turn(CK); w.t += 6 * MIN; w.finds = {a: 0, b: 1}; w.hold = gate(); const p = s.tick(); await until(() => w.ran?.length === 3); cut(fileOf(u, CK)); w.hold.open(); await p; const f = await s.look(CK);
    return ['하나만 보려던 것이라도 앞서 본 것이 사라졌으면 모두 다시 봄: ' + looksOf(w), looksOf(w) === 'hand again' && f.items.length === 2 && f.left === 1 && f.at === w.t];
  },
  async '이어서 돌 것을 고르는 사이 계정이 바뀜'() {
    const w = world(), ran = [], from = plainCard('first', {when: ['every 5m'], prepare: async () => { if (w.next) { w.gate = gate(); w.next = false; } return [{key: 'x', value: w.t}]; }}), to = plainCard('second', {uses: ['first'], when: ['change'], prepare: async () => { ran.push(w.user === A ? 'A' : 'B'); return []; }});
    const s = w.wire(home('r5d'), [from, to], {level: async bot => { if (w.gate) { w.waits = true; await w.gate.wait; } return w.lv; }}); await s.turn('first'); await s.idle(); const one = ran.join(); w.t += MIN; w.next = true; const p = s.turn('first'); await until(() => w.waits); w.user = B; w.gen = 2; s.accountChanged(); w.gate.open(); w.gate = null; await p; await wait(20); await s.idle();
    return [`앞 회원의 뒤를 이어 다음 회원의 것을 돌리지 않음(${ran.join()})`, one === 'A' && ran.join() === 'A'];
  },
  async '줄에 서 있는 사이 계정이 바뀜'() {
    const w = world(), u = home('r5c'), s = w.wire(u, ['h1', 'h2', 'h3'].map(id => slowCard(id, w, {heavy: true, prepare: async () => { (w.ran ??= []).push(id + w.user); await w.hold.wait; return [{key: 'x', value: 1}]; }}))); w.hold = gate(); void s.tick('open'); await until(() => w.ran?.length === 1); w.user = B; w.gen = 2; s.accountChanged(); w.hold.open(); await wait(40); await s.idle(); const f = await s.look('*'), files = ['h1', 'h2', 'h3'].filter(id => readable(fileOf(u, id, B)) || readable(fileOf(u, id, A))), one = w.ran.join();
    w.ran = []; w.hold = gate(); void s.tick('open'); await until(() => w.ran.length === 1); w.user = A; w.gen = 3; w.hold.open(); await s.idle(); // 바뀌었다는 알림이 아직 오지 않은 사이
    return ['줄에 서 있던 일은 다음 회원의 것으로 돌지 않고, 아무 파일도 남기지 않음: ' + one, one === 'h1' + A && w.ran.join() === 'h1' + B && !files.length && f.faces.every(x => x.state === 'first')];
  },
  async '켤 때와 급한 건을 보는 때'() {
    const w = world(), s = checks(home('r6'), w, {when: ['daily own', 'open 6h', 'bad 15m']}); w.finds = {a: 2, b: 1, c: 0}; await s.tick('open'); const go = async (min, cause) => { w.t += min * MIN; w.saw = []; await s.tick(cause); return looksOf(w); };
    const got = [await go(5, 'open'), await go(5), await go(6), await go(11, 'open'), await go(4), await go(300, 'open'), await go(40, 'open'), await go(1)]; // 처음 본 지 다섯 시간 반 뒤와 여섯 시간 뒤에 켬
    return [`${got.map(x => x || '쉼').join(' / ')}`, got.join('/') === '//clock:a/open:a+b//open:a+b/open/' && nextDue('daily 23:00', T0) === at('2026-12-24T23:00:00') && nextDue('monthly 31 09:00', at('2027-01-31T10:00:00')) === at('2027-02-28T09:00:00') && nextDue('weekly mon 09:00', at('2026-12-28T09:00:00')) === at('2027-01-04T09:00:00') && nextDue('yearly 02-29 09:00', T0) === at('2027-02-28T09:00:00')];
  },
  async '쉬게 하셨을 때'() {
    const w = world(), when = {off: ['on accounts'], low: ['daily own', 'on accounts'], mid: ['open', 'on accounts'], high: ['every 60m', 'on accounts']}, s = checks(home('r7'), w, {when, edits: {add: d => ({...d, n: 1})}}); w.finds = {a: 1, b: 'SLOW'}; await s.turn(CK); w.lv = 0; w.t += 6 * MIN; w.finds = {a: 1}; const f = await s.look(CK), quiet = [...await s.tick('open'), ...await s.tick(), ...await s.tick('back')]; w.saw = []; const ev = await s.tick('accounts'), g = await s.look(CK); w.t += HOUR; const still = await s.tick(); await s.edit(CK, 'add'); const ed = await s.tick(), n = w.saw.length;
    w.fall = 'ETIMEDOUT'; await s.tick('accounts'); const auto = await s.look(CK), hand = await s.turn(CK), shown = await s.look(CK); w.fall = null; w.t += 11 * MIN; const alone = [...await s.tick(), ...await s.tick('open')]; await s.answer(CK, 'retry'); await s.idle(); const h = await s.look(CK);
    w.fall = 'ETIMEDOUT'; await s.turn(CK); w.fall = null; w.lv = 2; w.t += 11 * MIN; const back = await s.tick(), i = await s.look(CK); // 막힌 채로 쉬기를 그만두셨다
    return ['정한 소식과 손수 하신 것만 따라가고, 저절로 돌다 멈춘 것은 보이지 않음. 손수 누르셨다 막힌 것은 「다시 하기」로 남고, 쉬기를 그만두시면 그때 저절로 이어짐', f.rest && !quiet.length && ev.join() === CK && g.rest && g.left === 1 && !still.length && ed.join() === CK && n === 2 && auto.ok && [hand, shown].every(v => v.why?.key === 'SLOW' && !v.why.waits && !/저절로/.test(v.why.say) && v.why.button === '다시 하기' && v.why.does === 'retry' && v.next === null) && !alone.length && h.ok && back.join() === CK && i.ok];
  },
  async '쉬는 중에도 볼 때를 적어 둔 기능'() {
    const w = world(), every = ['every 15m', 'on backup'], s = checks(home('r7f'), w, {when: {off: every, low: every, mid: every, high: every}}); w.lv = 0; w.finds = {a: 0}; await s.tick(); const first = looksOf(w); w.fall = 'ETIMEDOUT'; w.t += 16 * MIN; await s.tick(); const f = await s.look(CK); w.fall = null; w.finds = {a: 2, b: 'SLOW'}; w.t += 6 * MIN; await s.tick(); const g = await s.look(CK); w.saw = []; w.t += 6 * MIN; await s.tick();
    return [`쉬게 하셨어도 한 번 걸린 뒤 저절로 이어서 봄. 「${f.why?.say}」`, first === 'clock' && !f.rest && f.why?.key === 'SLOW' && f.why.waits && /저절로/.test(f.why.say) && f.next !== null && g.ok && !g.rest && stateOf(g, 'a') === 'ready' && on(g, 'b').why.waits && looksOf(w) === 'again:b'];
  },
  async '못 본 건은 5분, 10분, 20분으로 쉬며 다시 봄'() {
    const w = world(), s = checks(home('r8'), w, {when: ['daily 23:00']}); w.finds = {a: 'SLOW', b: 0}; await s.turn(CK); w.saw = []; const gaps = []; let last = w.t; for (let i = 0; i < 160; i++) { w.t += MIN; await s.tick(); if (w.saw.length) { gaps.push((w.t - last) / MIN); last = w.t; w.saw = []; } }
    w.lv = 0; w.t += 7 * HOUR; w.lv = 2; const times = []; for (let i = 0; i < 2; i++) { await s.tick(); times.push(w.saw.at(-1).old.get('a').times); w.t += 6 * MIN; } const f = await s.look(CK), r = await s.answer(CK, 'retry', {seen: on(f, 'a').mark}); await s.idle();
    return [`${gaps.join('분, ')}분. 오래 쉬었으면 처음부터 셈(${times.join()}). 다시 하기를 누르시면 바로`, gaps.join() === '5,10,20,40,80' && times.join() === '0,1' && r.state === 'working' && w.saw.at(-1).cause === 'hand' && w.saw.at(-1).only.join() === 'a'];
  },
  async '못 본 까닭이 바뀜'() {
    const w = world(), s = checks(home('r8c'), w, {when: ['daily 23:00'], stops: ['SLOW', 'REFUSED', 'OFFLINE']}), got = []; w.finds = {a: 0}; await s.turn(CK); for (const stop of ['REFUSED', 'SLOW', 'SLOW', 'SLOW']) { w.t += MIN; w.finds = {a: stop}; await s.turn(CK); const {stop: k, times, row} = w.saw.at(-1).old.get('a'); got.push(`${k ?? '봄'} ${times}/${row}`); }
    return [`카드에는 그 까닭으로 이어진 횟수와, 까닭을 가리지 않고 이어진 횟수를 함께 줌: ${got.join(', ')}`, got.join() === '봄 0/0,REFUSED 1/1,SLOW 1/2,SLOW 2/3'];
  },
  async '한 건의 쉬는 시간은 까닭이 바뀌어도 이어서 늘고, 손수 누르시면 처음부터 셈'() {
    const w = world(), s = checks(home('r8d'), w, {when: ['weekly mon 09:00'], stops: ['SLOW', 'REFUSED', 'LOCKED', 'LIMIT']}), run = async (reasons, min = 1) => { const gaps = []; let last = w.t; for (let i = 0; i < 3000 && gaps.length < reasons.length; i++) { w.t += min * MIN; w.saw = []; w.finds = {a: reasons[gaps.length]}; await s.tick(); if (w.saw.length) { gaps.push((w.t - last) / MIN); last = w.t; } } return gaps.join(); };
    w.finds = {a: 'REFUSED'}; await s.turn(CK); const mixed = await run(['SLOW', 'REFUSED', 'SLOW', 'REFUSED']); for (let i = 0; i < 8; i++) { w.t += MIN; await s.turn(CK); } const hand = await run(['SLOW', 'SLOW']); // 여덟 번을 거듭 누르셨다
    w.finds = {a: 0}; w.t += MIN; await s.turn(CK); w.t += MIN; w.finds = {a: 'LOCKED'}; await s.turn(CK); const locked = await run(['LOCKED', 'LOCKED', 'LOCKED', 'LIMIT']), limit = await run(['LIMIT', 'LIMIT'], 10); // 잠긴 파일은 1분부터, 한도는 늘 열두 시간
    return [`까닭이 번갈아 바뀌면 ${mixed}분. 여덟 번 누르신 뒤에는 ${hand}분. 잠긴 파일은 ${locked}분, 한도는 ${limit}분`, mixed === '5,10,20,40' && hand === '5,10' && locked === '1,2,4,8' && limit === '720,720'];
  },
  async '켜신 때에는 못 본 건을 10분만 지났어도 다시 봄'() {
    const w = world(), s = checks(home('r8f'), w, {when: ['weekly mon 09:00'], stops: ['SLOW', 'LIMIT']}); w.finds = {a: 'SLOW'}; await s.turn(CK); for (const m of [6, 11, 21]) { w.t += m * MIN; await s.tick(); } // 다음은 40분 뒤
    w.saw = []; w.t += 9 * MIN; await s.tick('open'); const early = looksOf(w); w.t += 2 * MIN; await s.tick('open'); const seen = looksOf(w); w.saw = []; w.t += 39 * MIN; await s.tick(); const before = looksOf(w); w.t += 2 * MIN; await s.tick(); const after = looksOf(w); // 일찍 본 것은 쉬는 시간을 늘리지 않는다. 그대로 40분이다
    w.finds = {a: 'LIMIT'}; w.saw = []; w.t += 81 * MIN; await s.tick(); const hit = looksOf(w); w.t += 3 * HOUR; await s.tick('open');
    return [`${early || '안 봄'} / ${seen} / ${before || '안 봄'} / ${after}. 한도에 막힌 것은 켜셔도 두드리지 않음`, early === '' && seen === 'again:a' && before === '' && after === 'again:a' && hit === 'again:a' && looksOf(w) === hit];
  },
  async '기능 전체가 멈췄을 때의 쉬는 시간도 같음'() {
    const w = world(), s = checks(home('r8e'), w, {when: ['every 60m'], stops: ['SLOW', 'REFUSED']}), run = async codes => { const gaps = []; let last = w.t; for (let i = 0; i < 400 && gaps.length < codes.length; i++) { w.t += MIN; w.saw = []; w.fall = codes[gaps.length]; await s.tick(); if (w.saw.length) { gaps.push((w.t - last) / MIN); last = w.t; } } return gaps.join(); };
    w.fall = 'ETIMEDOUT'; await s.turn(CK); const mixed = await run(['ECONNREFUSED', 'ETIMEDOUT', 'ECONNREFUSED']); for (let i = 0; i < 6; i++) { w.t += MIN; await s.turn(CK); } const hand = await run(['ETIMEDOUT', 'ETIMEDOUT']);
    w.t += 11 * MIN; w.saw = []; await s.tick(); const still = !w.saw.length; await s.tick('open'); const woke = w.saw.length === 1; w.fall = 'DAILY_LIMIT'; w.t += 21 * MIN; await s.tick(); w.saw = []; w.t += 11 * MIN; await s.tick('open'); const limit = !w.saw.length; // 깨어나셨어도 한도는 앞당기지 않는다
    return [`까닭이 번갈아 바뀌면 ${mixed}분, 여섯 번 누르신 뒤에는 ${hand}분. 쉬는 중에 PC가 깨어나면 바로 보고, 한도는 기다림`, mixed === '5,10,20' && hand === '5,10' && still && woke && limit];
  },
  async '쉬는 시간이 여섯 시간을 넘어도 이어서 셈'() {
    const w = world(), s = checks(home('r8b'), w, {when: ['weekly mon 09:00']}); w.finds = {a: 'SLOW'}; await s.turn(CK); w.saw = []; const gaps = []; let last = w.t; for (let i = 0; i < 520; i++) { w.t += 5 * MIN; await s.tick(); if (w.saw.length) { gaps.push((w.t - last) / MIN); last = w.t; w.saw = []; } }
    return [`${gaps.join('분, ')}분`, gaps.join() === '5,10,20,40,80,160,320,640,1280'];
  },
  async '다시 하기를 눌러도 앞서 본 값과 그때가 남음'() {
    const w = world(), s = checks(home('r9'), w); w.finds = {a: 1, b: 0}; const f = await s.turn(CK), g = await nextLook(s, w, {a: 'SLOW', b: 0}); w.hold = gate(); const r = await s.answer(CK, 'retry', {seen: on(g, 'a').mark}), mid = await s.look(CK); w.hold.open(); await s.idle(); const h = await s.look(CK), only = [...w.saw.at(-1).only ?? ['모두']].join();
    return ['보는 동안에도 앞의 것이 서 있고, 누르신 그 건만 다시 봄: ' + only, only === 'a' && r.state === 'working' && mid.state === 'working' && [mid, h].every(x => on(x, 'a').value.call === 1 && on(x, 'a').at === f.at && stateOf(x, 'a') === 'ready') && on(h, 'a').why.key === 'SLOW'];
  },
  async '열어 드린 건은 풀릴 때까지 돌아오실 때마다 다시 봄'() {
    const w = world(), s = checks(home('r10'), w, {when: ['daily 23:00']}); w.finds = {a: 1, b: 1}; const f = await s.turn(CK); await s.press(CK, {seen: on(f, 'a').mark}); w.saw = []; const go = async sec => { w.t += sec * 1000; w.saw = []; await s.tick('back'); return looksOf(w); }, got = [await go(4), await go(20), await go(31), await go(50 * 60), await go(20 * 60), await go(5 * 60)]; w.finds = {a: 0, b: 1}; got.push(await go(6 * 60), await go(5 * 60)); w.lv = 0; got.push(await go(DAY / 1000)); // a는 풀렸고 b는 열지 않으셨다
    w.finds = {a: 1, b: 1}; await s.press(CK, {seen: on(await s.turn(CK), 'a').mark}); got.push(await go(DAY / 1000));
    return ['한 시간 안에는 30초, 그 뒤에는 10분 사이를 두고. 열지 않으신 문제도 본 지 10분이 넘었으면 함께, 풀리면 그만, 쉬게 하신 동안에는 열어 드린 것만: ' + got.map(x => x || '쉼').join(' / '), got.join('/') === 'back:a//back:a/back:a+b/back:a+b//back:a+b///back:a'];
  },
  async '넘기신 뒤 같은 급의 다른 문제가 생김'() {
    const w = world(), s = checks(home('r11'), w); w.finds = {a: {call: 1, kind: '문 445'}, b: {call: 2, kind: 'x'}, c: {call: 1, kind: 'x'}}; const f = await s.turn(CK); for (const k of ['a', 'b', 'c']) await s.answer(CK, 'skip', {seen: on(f, k).mark}); const g = await nextLook(s, w, {a: {call: 1, kind: '문 3389'}, b: {call: 2, kind: 'x'}, c: {call: 1, kind: 'x'}});
    w.t += 8 * DAY; const h = await nextLook(s, w, w.finds); // 여드레를 꺼 두셨다
    return ['다른 문제는 바로 다시 서고, 이레 넘게 보지 못한 사이의 급한 것도 다시 섬. 급하지 않은 것은 그대로', f.left === 3 && stateOf(g, 'a') === 'ready' && stateOf(g, 'b') === 'skip' && stateOf(g, 'c') === 'skip' && g.passed === 2 && stateOf(h, 'b') === 'ready' && stateOf(h, 'c') === 'skip'];
  },
  async '넘기신 급한 것을 이레 넘게 보지 못함'() {
    const w = world(), s = checks(home('r11c'), w), next = () => { w.t += DAY; return s.turn(CK); }; w.finds = {a: {call: 2, kind: 'x'}, b: {call: 1, kind: 'x'}}; const f = await s.turn(CK); for (const k of ['a', 'b']) await s.answer(CK, 'skip', {seen: on(f, k).mark}); w.finds = {a: 'SLOW', b: 'SLOW'}; let g; for (let i = 0; i < 6; i++) g = await next();
    const early = stateOf(g, 'a'); await next(); g = await next(); const x = await s.answer(CK, 'skip', {seen: on(g, 'a').mark}), h = await next(); w.finds = {a: {call: 2, kind: 'x'}, b: 0}; const i = await next();
    return [`여드레째에 「${on(g, 'a').why?.say}」와 함께 다시 섬. 다시 넘기시면 그때부터 또 이레`, early === 'skip' && stateOf(g, 'a') === 'ready' && on(g, 'a').why?.key === 'SLOW' && stateOf(g, 'b') === 'skip' && stateOf(x, 'a') === 'skip' && stateOf(h, 'a') === 'skip' && stateOf(i, 'a') === 'skip'];
  },
  async '며칠째 못 보던 급한 것을 뒤늦게 넘기심'() {
    const w = world(), s = checks(home('r11d'), w), next = () => { w.t += DAY; return s.turn(CK); }, got = []; w.finds = {a: {call: 2, kind: 'x'}}; await s.turn(CK); w.finds = {a: 'SLOW'}; let g; for (let i = 0; i < 3; i++) g = await next(); await s.answer(CK, 'skip', {seen: on(g, 'a').mark}); for (let i = 4; i <= 8; i++) got.push(stateOf(g = await next(), 'a')); // 넷째 날부터 여드레째까지
    await s.answer(CK, 'skip', {seen: on(g, 'a').mark}); for (let i = 9; i <= 16; i++) got.push(stateOf(await next(), 'a'));
    return ['마지막으로 본 때부터 이레를 셈. 이레가 지난 뒤에 넘기셨으면 넘기신 때부터 또 이레', got.join() === 'skip,skip,skip,skip,ready,skip,skip,skip,skip,skip,skip,skip,ready'];
  },
  async '넘기신 건을 보지 못함'() {
    const w = world(), s = checks(home('r11c'), w, {when: ['daily 23:00']}); w.finds = {a: 1}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); w.t += HOUR; w.finds = {a: 'SLOW'}; const quiet = stateOf(await s.turn(CK), 'a'); w.saw = []; w.finds = {a: 2}; w.t += 6 * MIN; await s.tick(); const g = await s.look(CK);
    return ['넘겨 두셨어도 잠시 뒤 다시 보고, 그사이 더 나빠졌으면 다시 섬', quiet === 'skip' && looksOf(w) === 'again:a' && stateOf(g, 'a') === 'ready' && on(g, 'a').value.call === 2];
  },
  async '넘기신 급한 것을 한동안 볼 수 없었음'() {
    const got = []; for (const days of [5, 12]) { const w = world(), s = checks(home('r11d'), w, {when: ['daily 23:00']}); w.finds = {a: 2}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); w.finds = {a: null}; for (let d = 1; d < days; d++) { w.t += DAY; await s.turn(CK); } w.finds = {a: 2}; w.t += DAY; got.push(stateOf(await s.turn(CK), 'a')); }
    return [`볼 수 없던 동안은 본 것으로 치지 않음. 닷새 만이면 ${got[0]}, 열이틀 만이면 ${got[1]}`, got.join() === 'skip,ready'];
  },
  async '볼 수 없게 된 것이 풀린 것일 때와, 괜찮아 보여도 가려진 것일 때'() {
    const got = [], over = v => v.over; for (const [name, value] of [['끝남', {call: null, over: true}], ['가려짐', {call: null, over: false}], ['적지 않음', {call: null}], ['풀림', {call: 0, over: false}]]) { const w = world(), s = checks(home('r11e'), w, {over, when: ['daily 23:00']}); w.finds = {a: 1}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); w.finds = {a: value}; w.t += DAY; await s.turn(CK); w.finds = {a: 1}; w.t += DAY; got.push(`${name} ${stateOf(await s.turn(CK), 'a')}`); }
    const w = world(); w.finds = {a: 2}; const s = checks(home('r11f'), w, {over, when: ['daily 23:00']}), f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); w.finds = {a: {call: null, over: false}}; for (let d = 1; d < 12; d++) { w.t += DAY; await s.turn(CK); } w.finds = {a: 2}; w.t += DAY; got.push(`오래 가려짐 ${stateOf(await s.turn(CK), 'a')}`);
    const w2 = world(), s2 = checks(home('r11g'), w2, {over, when: ['daily 23:00']}); w2.finds = {a: {call: 1, kind: 'x'}}; const x = await s2.turn(CK); await s2.answer(CK, 'skip', {seen: on(x, 'a').mark}); w2.finds = {a: {call: 1, kind: 'x', over: true}}; w2.t += DAY; got.push(`부르는 값의 over ${stateOf(await s2.turn(CK), 'a')}`); w2.finds = {a: {call: 2, kind: 'x', over: false}}; w2.t += DAY; got.push(`더 급해짐 ${stateOf(await s2.turn(CK), 'a')}`); // 볼 수 있는 값이면 그 값이 말한다. over는 묻지 않는다
    return [`카드가 over에 적은 대로 넘기신 것을 잊거나 지킴: ${got.join(', ')}`, got.join() === '끝남 ready,가려짐 skip,적지 않음 skip,풀림 ready,오래 가려짐 ready,부르는 값의 over skip,더 급해짐 ready' && cardProblem(watchCard(w, {over: true})) === '5 보이는 자리와 말' && cardProblem(plainCard('x', {over})) === '5 보이는 자리와 말'];
  },
  async '넘기신 문제가 풀린 뒤 못 보게 됨'() {
    const w = world(), s = checks(home('r11b'), w); w.finds = {a: 1}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: marks(f)[0]}); await nextLook(s, w, {a: 0}); const g = await nextLook(s, w, {a: 'SLOW'}); w.saw = []; w.t += 6 * MIN; await s.tick();
    return ['넘김은 풀릴 때 잊었으므로, 못 본 것을 여느 때처럼 5분 뒤 다시 봄', stateOf(g, 'a') === 'stopped' && looksOf(w) === 'again:a'];
  },
  async '볼 수 없는 것은 부르지도, 괜찮다고 하지도 않음'() {
    const w = world(), s = checks(home('r12'), w); w.finds = {a: null, b: 0}; const f = await s.turn(CK), g = await nextLook(s, w, {a: 1, b: 0}); await s.answer(CK, 'skip', {seen: on(g, 'a').mark}); const h = await nextLook(s, w, {a: null, b: 0}), i = await nextLook(s, w, {a: 1, b: 0});
    return [`볼 수 없음 ${f.blind}. 그사이에도 넘기신 것은 기억함`, f.state === 'done' && f.blind === 1 && stateOf(f, 'a') === 'blind' && !f.left && on(f, 'a').button === null && h.blind === 1 && stateOf(i, 'a') === 'skip'];
  },
  async '카페 와이파이의 로그인 화면에 걸림'() {
    const w = world(), s = checks(home('r13'), w, {outside: '내 사이트'}); w.finds = {a: 0, b: 0}; await s.turn(CK); const first = w.asked.includes(true); w.asked = []; const f = await nextLook(s, w, {a: 0, b: 0}), cheap = !w.asked.includes(true); w.net = 'portal'; w.asked = []; const g = await nextLook(s, w, {a: 2, b: 'SLOW'}), n = w.looks; w.t += 2 * MIN; await s.tick(); const held = w.looks === n; w.net = 'ok'; w.finds = {a: 0, b: 'SLOW'}; w.t += 2 * MIN; await s.tick(); const h = await s.look(CK);
    return [`${ko(g)} 사이트가 멈췄다고 하지 않고, 정말 이어질 때까지 사이트를 다시 두드리지 않음. 처음 볼 때와 달라졌을 때만 인터넷을 확인함`, f.ok && first && cheap && g.why?.key === 'OFFLINE' && g.items.every(i => i.state === 'fine' && i.at === f.at) && w.asked.includes(true) && held && h.ok && stateOf(h, 'a') === 'fine' && h.missed === 1 && w.saw.at(-1).old.get('b').times === 0];
  },
  async '카페 와이파이의 로그인 화면이 멈춘 사이트를 열린 듯 보이게 함'() {
    const w = world(), s = checks(home('r13b'), w, {outside: '내 사이트'}); w.finds = {a: 2, b: 0}; await s.turn(CK); w.net = 'portal'; const f = await nextLook(s, w, {a: 0, b: 0}), w2 = world('portal'), s2 = checks(home('r13c'), w2, {outside: '내 사이트'}); w2.finds = {a: 0}; const g = await s2.turn(CK); // 뒤의 것은 처음 보는 사이트
    return ['풀렸다고도, 처음부터 괜찮다고도 하지 않음', f.why?.key === 'OFFLINE' && stateOf(f, 'a') === 'ready' && on(f, 'a').value.call === 2 && g.why?.key === 'OFFLINE' && !g.items.length];
  },
  async '여는 단추를 잇달아 두 번 누름'() {
    const w = world(); let n = 0; const s = checks(home('r15'), w, {press: async () => { n++; }}); w.finds = {a: 1, b: 1}; const f = await s.turn(CK), a = {seen: on(f, 'a').mark}, x = await s.press(CK, a), y = await s.press(CK, a), one = n, z = await s.press(CK, {seen: on(f, 'b').mark}), two = n; w.t += 1000; await s.press(CK, {seen: on(f, 'b').mark});
    return [`뒤이어 누르신 것까지 ${one}번, 다른 건 ${two - one}번, 일 초 뒤에 다시 여시면 ${n - two}번`, x.ok && y.ok && z.ok && one === 1 && two === 2 && n === 3];
  },
  async '화면에서 내려간 건을 옛 화면에서 누름'() {
    const w = world(), s = checks(home('r14b'), w, {edits: {drop: (d, v) => ({...d, gone: v})}, says: (v, {key, data}) => (data.gone === key ? null : {title: key})}); w.finds = {a: 1, b: 1}; const f = await s.turn(CK); await s.edit(CK, 'drop', 'a'); const x = await s.press(CK, {seen: on(f, 'a').mark}), y = await s.press(CK, {seen: on(f, 'b').mark});
    return [`${ko(x)} 지우신 것은 열지 않음`, x.why?.key === 'GONE' && y.ok && w.opened.join() === 'b'];
  },
  async '바탕이 바뀐 건을 옛 화면에서 엶'() {
    const w = world(), s = checks(home('r14c'), w, {from: (key, d) => d.to?.[key] ?? null, edits: {aim: (d, v) => ({...d, to: {...d.to, ...v}})}, press: async (_, v, key) => { w.opened.push(key + v.call); }}); w.finds = {a: 1, b: 1}; const f = await s.turn(CK); await s.edit(CK, 'aim', {a: '새 자리'}); w.finds = {a: 2, b: 1}; const x = await s.press(CK, {seen: on(f, 'a').mark}), y = await s.press(CK, {seen: on(f, 'b').mark}); await s.idle(); const g = await s.look(CK), z = await s.press(CK, {seen: on(g, 'a').mark});
    const bare = w.wire(home('r14d'), [watchCard(w, {edits: {aim: d => d}, from: undefined})]).rejected()[0]?.problem;
    return [`${ko(x)} 새로 본 것으로 엶. 무엇을 보고 여는지 적지 않은 카드는 서지 않음(${bare})`, x.why?.key === 'CHANGED' && y.ok && z.ok && w.opened.join() === 'b1,a2' && /^7 /.test(bare)];
  },
  async '읽는 기능의 주소를 고치자마자 여는 단추를 누름'() {
    const w = world(), links = plainCard('links-book', {when: ['daily 23:00'], prepare: async (_, d) => Object.entries(d.map).map(([key, url]) => ({key, value: {url}})), edits: {set: (d, {key, url}) => ({...d, map: {...d.map, [key]: url}})}, keeps: {v: 1, empty: () => ({version: 1, map: {}}), good: d => (d.map ? {data: d} : null)}});
    const s = w.wire(home('r14f'), [links, watchCard(w, {uses: ['links-book'], when: ['change', 'daily 23:00'], from: (key, _, sees) => sees['links-book'].find(x => x.key === key)?.value.url ?? null, prepare: async ctx => ctx.sees['links-book'].map(x => ({key: x.key, value: {call: 2, url: x.value.url}})), press: async (_, v) => { w.opened.push(v.url); }})]), set = url => s.edit('links-book', 'set', {key: 'a', url});
    await set('옛 주소'); await s.turn('links-book'); await s.idle(); const f = await s.look(CK); await set('새 주소'); const x = await s.press(CK, {seen: marks(f)[0]}); await s.idle(); const y = await s.press(CK, {seen: marks(await s.look(CK))[0]});
    return [`${ko(x)} 새로 본 「${w.opened.join()}」만 엶`, x.why?.key === 'CHANGED' && y.ok && w.opened.join() === '새 주소'];
  },
  async '이름은 같은데 보는 곳이 바뀐 뒤 첫 확인을 못 함'() {
    const w = world(), got = [], aim = {from: (key, d) => d.to[key].at, keeps: {v: 1, empty: () => ({version: 1, to: {}}), good: d => ({data: d})}, edits: {aim: (d, v) => ({...d, to: v})}, press: async (_, v, key) => { w.opened.push(key + v.call); }}; // from은 지우신 건의 이름을 받으면 던진다
    for (const call of [2, 0]) { const s = checks(home('r14g'), w, aim); await s.edit(CK, 'aim', {a: {at: '옛 곳'}, b: {at: '비'}}); w.finds = {a: call, b: 0}; const e = await s.turn(CK); if (call) await s.answer(CK, 'skip', {seen: on(e, 'a').mark}); await s.edit(CK, 'aim', {a: {at: '새 곳'}}); w.finds = {a: 'SLOW'}; const f = await s.turn(CK), i = on(f, 'a'), x = await s.press(CK, {seen: i.mark}); got.push([i.state, i.value === null, i.at === null, f.passed, w.saw.at(-1).old.size, x.why?.key].join(' ')); }
    return [`옛 곳의 문제도, 괜찮음도, 넘기심도 새 곳의 것으로 보이지 않음: ${got.join(' / ')}`, got.every(x => x === 'stopped true true 0 0 GONE') && !w.opened.length];
  },
  async '저장하는 단추를 잇달아 두 번 누름'() {
    const w = world(); let n = 0; const s = w.wire(home('r15d'), [plainCard('saver', {prepare: async () => [{key: 'x', value: 1}], button: {say: '저장'}, goes: 'save', press: async () => { n++; return {file: n}; }, undo: () => null})]), seen = marks(await s.turn('saver'))[0], x = await s.press('saver', {seen}), y = await s.press('saver', {seen}), one = n; await s.undo('saver', {seen}); await s.press('saver', {seen});
    return [`${one}번만 저장함. 되돌리신 뒤에는 다시 됨`, x.ok && y.ok && y.state === 'done' && one === 1 && n === 2];
  },
  async '누르신 일이 끝나기 전에 앱을 끄려 함'() {
    const w = world(), u = home('r15e'), slow = gate(); let begun = false; const s = w.wire(u, [plainCard('saver', {prepare: async () => [{key: 'x', value: 1}], button: {say: '저장'}, goes: 'save', press: async () => { begun = true; await slow.wait; }})]), f = await s.turn('saver'), p = s.press('saver', {seen: marks(f)[0]}); await until(() => begun);
    let quiet = false; const q = s.idle().then(() => { quiet = true; }); await wait(20); const early = quiet; slow.open(); await q; const saved = readJson(fileOf(u, 'saver'))._std.acts[0]?.state; await p;
    const u2 = home('r15f'), [s2, g] = await ready(u2, w, ['m1'], {went: true, more: {went: async () => (w.lost ? new Promise(() => {}) : false)}}); w.mode = 'lost'; void s2.press(ID, {seen: marks(g)[0]}); await until(() => w.lost); s2.quit(); const t0 = Date.now(); await s2.idle(); // 보내는 중에 끄시면 밖을 오래 기다리지 않는다. 다음에 켤 때 확인한다
    return ['「했음」을 적을 때까지 기다리되, 끄는 길을 오래 막지 않음', !early && saved === 'done' && Date.now() - t0 < 1000 && readJson(fileOf(u2, ID))._std.acts[0].state === 'doing'];
  },
  async '누르실 때 카드가 받는 것과 화면이 열 자리'() {
    const w = world(); let got = null; const s = checks(home('r14'), w, {uses: ['canon'], edits: {add: d => ({...d, secret: '가려진 것'})}, show: () => ({}), press: async (ctx, v, key) => { got = ctx; await wait(20); return {open: {kind: 'room', room: 'pc', focus: key}}; }}); await s.edit(CK, 'add'); w.finds = {a: 1, b: 1}; const f = await s.turn(CK), seen = on(f, 'a').mark, [x, y] = await Promise.all([s.press(CK, {seen}), s.press(CK, {seen})]), z = await s.look(CK);
    return [`두 번 누르셔도 같은 자리 ${JSON.stringify(x.open)}, 그 뒤의 얼굴에는 남지 않음`, x.open?.focus === 'a' && JSON.stringify(x.open) === JSON.stringify(y.open) && z.open === null && got.mine.secret === '가려진 것' && got.sees.canon.price === 30000 && got.env.version === '0.6.37' && f.mine.secret === undefined];
  },
  async '누르신 일을 하는 사이 계정이 바뀌거나 앱이 꺼짐'() {
    const w = world(), mk = u => { const o = {}; o.s = checks(u, w, {limitMs: 400, press: ctx => new Promise((_, no) => { o.signal = ctx.signal; ctx.signal.addEventListener('abort', () => no(oops('ABORT_ERR'))); })}); return o; }, a = mk(home('r15')); w.finds = {a: 1}; const f = await a.s.turn(CK), p = a.s.press(CK, {seen: marks(f)[0]}); await until(() => a.signal); w.user = B; w.gen = 2; a.s.accountChanged(); const now1 = a.signal.aborted, x = await p;
    w.user = A; w.gen = 3; const b = mk(home('r15b')), g = await b.s.turn(CK), q = b.s.press(CK, {seen: marks(g)[0]}); await until(() => b.signal); b.s.quit(); const now2 = b.signal.aborted, y = await q; w.gen = 4; const c = mk(home('r15c')), h = await c.s.turn(CK), r = c.s.press(CK, {seen: marks(h)[0]}); await until(() => c.signal); w.gen = 5; c.s.accountChanged(); const now3 = c.signal.aborted, z = await r;
    return [`${ko(x)} / ${ko(y)} / 같은 분이 다시 로그인하심: ${ko(z)}`, now1 && x.why?.key === 'SWITCHED' && x.mine === null && now2 && y.why?.key === 'CLOSING' && now3 && z.why?.key === 'CHANGED'];
  },
  async '받는 분이 바뀐 뒤 옛 화면에서 보내기를 누름'() {
    const w = world(), to = ['kim'], u = home('r16'); let asked = null; const s = w.wire(u, [plainCard('notice', {uses: ['canon'], from: () => [to[0]], prepare: async () => [{key: 'o1', value: {left: 5000}}], button: {say: '보내기'}, goes: 'send', outside: {press: '메일'}, limitMs: 200, stops: ['UNSURE'], press: () => { w.sent.push(to[0]); return new Promise(() => {}); }, went: async (_, key, value) => { asked = value; return null; }})]);
    const f = await s.turn('notice'); to[0] = 'lee'; w.t += 6 * MIN; await s.tick(); const g = await s.look('notice'), x = await s.press('notice', {seen: marks(f)[0]}), n = w.sent.length; await s.press('notice', {seen: marks(g)[0]}); const act = readJson(fileOf(u, 'notice'))._std.acts[0], y = await s.look('notice');
    return ['글이 같아도 표가 달라 나가지 않음. 보내던 것은 그때의 내용으로 확인함', marks(f)[0] !== marks(g)[0] && x.why?.key === 'CHANGED' && n === 0 && act.state === 'doing' && act.value.left === 5000 && asked?.left === 5000 && y.why?.key === 'UNSURE'];
  },
  async '나갔는지 확인하는 사이 사장님이 답하심'() {
    const w = world(), u = home('r16c'), [s, f] = await ready(u, w, ['m1'], {went: true}), seen = marks(f)[0]; w.mode = 'lost'; void s.press(ID, {seen}); await until(() => w.lost); w.mode = 'ok'; w.t += 6 * MIN; const held = gate(); let asked = 0;
    const s2 = post(u, w, {went: true, more: {went: async () => { asked++; await held.wait; return false; }}}), p = s2.tick('open'); await until(() => asked); await s2.answer(ID, 'went', {seen}); held.open(); await p; await s2.idle(); const g = await s2.look(ID), x = await s2.press(ID, {seen});
    return [`늦게 온 「안 나감」이 「나갔음」을 지우지 않음. 또 나간 메일 ${w.sent.length}통`, g.state === 'done' && !g.items.some(i => i.button) && x.ok && w.sent.length === 0];
  },
  async '나갔는지 모르는 보내기를 확인하는 사이'() {
    const w = world(), u = home('r16b'), [s, f] = await ready(u, w, ['m1'], {went: true}); w.mode = 'lost'; void s.press(ID, {seen: marks(f)[0]}); await until(() => w.lost); w.blind = true; let asked = 0; const s2 = post(u, w, {went: true, more: {when: ['daily 09:00'], went: async () => { asked++; return null; }}}); for (let i = 0; i < 8 * 60; i++) { w.t += MIN; await s2.tick(); }
    return [`여덟 시간 동안 ${asked}번. 매분 묻지 않음`, asked >= 5 && asked <= 14];
  },
  async '본체만 적는 적기'() {
    const w = world(), u = home('r17'), more = {inner: ['laid'], edits: {name: (d, v) => ({...d, name: v}), laid: (d, v) => ({...d, laid: [...new Set([...(d.laid ?? []), v])]})}}, s = checks(u, w, more); const a = await s.edit(CK, 'name', '첫 이름'), x = await s.edit(CK, 'laid', 'claude'), b = await s.note(CK, 'laid', 'claude'), c = await s.note(CK, 'laid', 'claude'), f = await s.look(CK), d = await s.undo(CK, {seen: f.rev}), z = await s.note(CK, 'name', '아무거나');
    return ['화면은 부르지 못하고, 되돌리셔도 본체가 적은 것은 남음', a.ok && x.why?.key === 'OURS' && b.ok && b.rev === a.rev + 1 && c.rev === b.rev && f.back?.name === 'name' && f.mine.laid.join() === 'claude' && d.ok && d.mine.name === undefined && d.mine.laid.join() === 'claude' && z.why?.key === 'OURS'];
  },
  async '적기 이름을 목록으로 감싸 부름'() {
    const w = world(), s = checks(home('r17b'), w, {inner: ['laid'], edits: {laid: (d, v) => ({...d, laid: v})}}), f = await s.look(CK), x = await s.raw.edit(CK, ['laid'], 'claude', {seen: f.rev}), g = await s.look(CK);
    return [`${ko(x)} 본체만 적는 자리에 닿지 않음`, x.why?.key === 'OURS' && g.mine.laid === undefined];
  },
  async '여럿을 한꺼번에 보는 사이 계정이 바뀜'() {
    const w = world(), u = home('r6b'), cards = [watchCard(w, {says: (v, {key}) => { w.said = (w.said ?? 0) + 1; return {title: key}; }}), watchCard(w, {id: 'pc-late'})]; w.finds = {a: 1}; const s = w.wire(u, cards); await s.turn(CK); await s.turn('pc-late'); w.said = 0;
    const slow = gate(), s2 = w.wire(u, cards, {io: {...w.io, open: async (...a) => { if (a[0] === fileOf(u, 'pc-late')) await slow.wait; return w.io.open(...a); }}}), p = s2.look('*'); await until(() => w.said); w.user = B; w.gen = 2; s2.accountChanged(); slow.open(); const f = await p, g = await s2.look('*');
    return ['앞 계정의 것이 하나도 섞여 나가지 않음', !f.faces.some(x => x.items.length) && g.faces.length === 2 && !g.faces.some(x => x.items.length)];
  },
  async '파일이 잠긴 것과 서버가 바쁜 것을 가림'() {
    const {toWhy} = need('standard/solio-why.cjs'), got = ['FILE_BUSY', 'STORE_FILE_BUSY', 'STORE_FILE_LOCKED', 'EBUSY', 'SERVER_BUSY'].map(c => toWhy(oops(c)).key);
    return [got.join(), got.join() === 'LOCKED,LOCKED,LOCKED,LOCKED,SLOW'];
  },
  async '점검한 결과를 화면이 고쳐 쓰려 함'() {
    const w = world(), s = checks(home('r18'), w); w.finds = {a: 1}; const f = await s.turn(CK), x = await s.edit(CK, 'item', {seen: marks(f)[0], value: {call: 0}}), g = await s.look(CK);
    return [ko(x), !x.ok && stateOf(g, 'a') === 'ready' && !on(g, 'a').yours];
  },
  async '아무것도 바꾸지 않은 적기'() {
    const w = world(), s = shop(home('r44'), w, {cards: [plainCard('memo', {edits: {add: (d, v) => ({...d, [v]: 1}), wipe: (d, _, {forget}) => { forget(); return d; }}})]}); await s.edit(BK, 'note', '메모'); await s.edit(BK, 'spend', {slip: 'r1', amount: 1000}); const f = await s.look(BK), g = await s.edit(BK, 'note', '메모'), h = await s.undo(BK, {seen: g.rev});
    await s.edit('memo', 'add', '가'); const a = await s.edit('memo', 'add', '가'), b = await s.edit('memo', 'wipe');
    return ['방금 적은 것을 되돌릴 자리가 그대로 남음. 옛 모습을 비우는 적기는 달라진 것이 없어도 비움', g.ok && g.rev === f.rev && g.back?.name === 'spend' && h.mine.spends.length === 0 && h.mine.note === '메모' && a.back?.name === 'add' && b.ok && b.back === null];
  },
  async '같은 화면에서 또 누르신 되돌리기와 고치기'() {
    const got = [], say = f => (f.ok ? '됨' : f.why.key), w = world(), s = checks(home('r45'), w), one = w.wire(home('r45b'), [plainCard('one', {goes: 'save', button: {say: '저장'}, prepare: async () => [{key: 'k', value: 1}], press: async () => ({}), undo: async () => {}})]); w.finds = {a: 2, b: 1};
    const f = await s.turn(CK), seen = on(f, 'a').mark, never = await s.undo(CK, {seen: on(f, 'b').mark}); await s.answer(CK, 'skip', {seen}); got.push(await s.undo(CK, {seen}), await s.undo(CK, {seen})); // 넘긴 것
    const m = marks(await one.turn('one'))[0]; await one.press('one', {seen: m}); got.push(await one.undo('one', {seen: m}), await one.undo('one', {seen: m})); // 저장한 것
    const [p, g] = await ready(home('r45c'), w), i = g.items[0], mine = body => ({seen: i.mark, value: {...i.value, body}}), text = '손수 고친 답장입니다. 고맙습니다.'; got.push(await p.edit(ID, 'item', mine(text)), await p.edit(ID, 'item', mine(text))); // 고친 초안
    const other = await p.edit(ID, 'item', mine('옛 화면에서 다르게 고친 답장입니다.')), empty = await p.edit(ID, 'item', {seen: i.mark}), now = (await p.look(ID)).items[0];
    return [`${got.map(say).join(' ')}. 한 적 없는 일이나 다르게 고치신 것은 ${[never, other, empty].map(say).join(' ')}`, got.length === 6 && got.every(x => x.ok) && never.why?.key === 'GONE' && other.why?.key === 'CHANGED' && empty.why?.key === 'CHANGED' && now.value.body === text];
  },
  async '까닭의 이름과 조사를 잘못 읽기 쉬운 것'() {
    const {toWhy, josa} = need('standard/solio-why.cjs'), names = {SESSION_EXPIRED: 'SIGN_IN', CERT_HAS_EXPIRED: 'REFUSED', LINK_EXPIRED: 'CHANGED', EXPIRED: 'CHANGED', NOT_BROKEN: 'OURS', DATA_BROKEN: 'BROKEN', NOT_EMPTY: 'OURS', MAIL_REQUIRED: 'NEED', ERR_NETWORK_CHANGED: 'OFFLINE', ERR_CONNECTION_TIMED_OUT: 'SLOW', ERR_CONNECTION_RESET: 'REFUSED', DEPTH_ZERO_SELF_SIGNED_CERT: 'REFUSED', ERR_TLS_CERT_ALTNAME_INVALID: 'REFUSED', PICK_CANCELLED: null, CANCELED: null, PDF_CANCEL: null, EACCES: 'LOCKED', ERR_INVALID_URL: 'OURS', ERR_INVALID_ARG_TYPE: 'OURS', ERR_ABORTED: 'OURS'}, bad = Object.entries(names).filter(([c, key]) => toWhy(oops(c)).key !== key).map(([c]) => c);
    const nets = {OFFLINE: 'ENETRESET EADDRNOTAVAIL ERR_NETWORK_IO_SUSPENDED ERR_NETWORK_ACCESS_DENIED ERR_NAME_RESOLUTION_FAILED ERR_DNS_TIMED_OUT ERR_DNS_SERVER_FAILED ERR_PROXY_CONNECTION_FAILED ERR_TUNNEL_CONNECTION_FAILED', SLOW: 'ERR_TIMED_OUT ERR_TLS_HANDSHAKE_TIMEOUT UND_ERR_CONNECT_TIMEOUT', REFUSED: 'EPROTO ECONNABORTED EHOSTDOWN ERR_HTTP2_STREAM_CANCEL ERR_HTTP2_SERVER_REFUSED_STREAM ERR_QUIC_PROTOCOL_ERROR ERR_SSL_TLSV1_ALERT_CERTIFICATE_EXPIRED ERR_SSL_SERVER_CERT_CHANGED ERR_CONNECTION_CLOSED ERR_EMPTY_RESPONSE ERR_INVALID_HTTP_RESPONSE ERR_INCOMPLETE_CHUNKED_ENCODING ERR_CONTENT_LENGTH_MISMATCH ERR_RESPONSE_HEADERS_TRUNCATED ERR_TOO_MANY_REDIRECTS HPE_INVALID_CONSTANT UND_ERR_RES_CONTENT_LENGTH_MISMATCH'};
    for (const [key, list] of Object.entries(nets)) for (const c of list.split(' ')) for (const e of [oops(c), Object.assign(new TypeError('fetch failed'), {cause: oops(c)}), new Error('net::' + c)]) if (toWhy(e).key !== key && (c.startsWith('ERR_') || !e.message.startsWith('net::'))) bad.push(c); // 접속 부품이 내는 이름은 어디에 적혀 와도 솔리오 탓이 되지 않는다
    const wall = Object.assign(oops('EACCES'), {syscall: 'connect'}); if ([wall, Object.assign(new AggregateError([wall, wall], ''), {code: 'EACCES'}), oops('EACCES')].map(cause => toWhy(Object.assign(new TypeError('fetch failed'), {cause})).key).join() !== 'OFFLINE,OFFLINE,LOCKED' || toWhy(wall).key !== 'OFFLINE') bad.push('막힌 접속'); // 보안 프로그램이 접속을 막은 것은 저장 파일이 잠긴 것이 아니다
    const errors = {ENOTFOUND: [Object.assign(new TypeError('fetch failed'), {cause: oops('ENOTFOUND')}), 'OFFLINE'], TimeoutError: [new DOMException('x', 'TimeoutError'), 'SLOW'], ERR_NAME_NOT_RESOLVED: [new Error('net::ERR_NAME_NOT_RESOLVED'), 'OFFLINE'], ERR_CERT_DATE_INVALID: [new Error('Error: net::ERR_CERT_DATE_INVALID at x'), 'REFUSED'], ERR_HTTP2_PROTOCOL_ERROR: [new Error('net::ERR_HTTP2_PROTOCOL_ERROR'), 'REFUSED'], ERR_SSL_SSL_TLS_ALERT_HANDSHAKE_FAILURE: [Object.assign(new TypeError('fetch failed'), {cause: oops('ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE')}), 'REFUSED'], TypeError: [new TypeError('x'), 'OURS'], UNKNOWN: [new Error('x'), 'OURS']}; // 노드의 fetch, 시간 초과, 일렉트론의 접속은 까닭을 저마다 다른 자리에 적는다
    for (const [raw, [error, key]] of Object.entries(errors)) { const w = toWhy(error); if (w.key !== key || w.raw !== raw) bad.push(raw); } if (toWhy(need('standard/solio-why.cjs').why('SLOW', {}, new DOMException('x', 'TimeoutError'))).raw !== 'TimeoutError') bad.push('감싼 까닭');
    const words = ['Club이', 'GitHub가', 'Pub이', 'Street가', 'Week가', 'Boat가', 'Market이', 'Book이', 'Shop이', 'KakaoTalk이', 'Google이', 'YouTube가', '할인율 10%가', '10% 할인이', '카페 24가', 'shop.com이', '내 가게(본점)가'].filter(x => josa(x.slice(0, -1), '이') !== x);
    return [[...bad, ...words].join(', ') || '모두 맞음', !bad.length && !words.length];
  },
  async '비밀값이 든 것을 지우시면 옛 모습에도 남지 않음'() {
    const w = world(), u = home('r19'), s = checks(u, w, {keeps: {v: 1, past: 5, empty: () => ({version: 1, list: []}), good: d => ({data: d})}, edits: {add: (d, v) => ({...d, list: [...d.list, v]}), drop: (d, v, {forget}) => { if (v.startsWith('비밀')) forget(); return {...d, list: d.list.filter(x => x !== v)}; }}}); await s.edit(CK, 'add', '비밀 주소'); await s.edit(CK, 'add', '보통 주소'); const f = await s.edit(CK, 'drop', '비밀 주소'), raw = [fileOf(u, CK), twinOf(u, CK)].map(p => JSON.stringify(readJson(p))).join(''); await s.edit(CK, 'drop', '보통 주소'); const g = await s.look(CK);
    return ['두 벌 어디에도 없고, 그 뒤의 되돌리기는 다시 됨', f.back === null && !raw.includes('비밀') && raw.includes('보통') && g.back?.name === 'drop'];
  },
  async '아직 열지 않은 단계의 카드'() {
    const w = world(), s = w.wire(home('r20'), [plainCard('open-one'), watchCard(w, {stage: 'owner'}), plainCard('dev-one', {stage: 'dev'}), plainCard('leaky', {uses: ['dev-one']}), plainCard('fine-one', {stage: 'dev', uses: ['dev-one']})]); w.finds = {a: 1}; const did = await s.tick('open'), all = await s.look('*'), doors = await Promise.all([s.look(CK), s.turn(CK), s.press(CK, {seen: 'x'}), s.edit(CK, 'add', 1), s.answer(CK, 'skip', {seen: 'x'}), s.undo(CK, {seen: 1})]), peek = await s.peek(CK), n = w.looks ?? 0; w.stages = ['public', 'owner']; const g = await s.turn(CK), more = await s.look('*');
    return [`모두에게는 ${all.faces.map(f => f.id).join()}만. 여섯 문 모두 「${doors[0].why.say}」. 나보다 닫힌 카드를 읽는 카드는 서지 않음`, did.join() === 'open-one' && all.faces.map(f => f.id).join() === 'open-one' && doors.every(f => f.why?.key === 'GONE' && f.name === null) && peek === null && n === 0 && g.left === 1 && more.faces.map(f => f.id).join() === 'open-one,' + CK && s.rejected().map(r => r.id).join() === 'leaky'];
  },
  async '카드 한 장의 얼굴이 잘못됨'() {
    const w = world(), s = w.wire(home('r21'), [plainCard('one', {prepare: async () => [{key: 'x', value: 1}]}), watchCard(w, {calls: v => { if (w.boom) throw new TypeError('x'); return v.call; }})]); w.finds = {a: 1}; await s.tick('open'); w.boom = true; const all = await s.look('*'), l = w.log.findLast(x => x.step === '보기');
    return ['그 카드만 멈춘 얼굴이고 나머지는 섬', all.faces.length === 2 && all.faces[0].state === 'ready' && all.faces[1].why?.key === 'OURS' && /상황\.cjs:\d+/.test(l.file)];
  },
  async '적기만 하는 카드'() {
    const w = world(), jots = {id: 'bot-times', name: '봇이 일하는 때', bot: 'guard', place: 'hidden', goes: 'none', keeps: {v: 1, empty: () => ({version: 1, bots: {}}), good: d => ({data: d})}, edits: {set: (d, {bot, lv}) => ({...d, bots: {...d.bots, [bot]: lv}})}, stops: [], undo: {no: '다시 적으시면 됩니다.'}}, s = w.wire(home('r22'), [jots]); const a = await s.edit('bot-times', 'set', {bot: 'guard', lv: 2}), did = [...await s.tick('open'), ...await s.tick('edit'), ...await s.tick()], f = await s.turn('bot-times'), p = await s.peek('bot-times'); w.user = null; const out = await s.peek('bot-times');
    return ['저절로 도는 일이 없고, 본체가 자료를 바로 읽음', cardProblem(jots) === null && cardProblem({...jots, when: ['open']}) === '4 준비해 두는 것' && cardProblem({...jots, edits: undefined}) === '4 준비해 두는 것' && a.ok && !did.length && f.state === 'first' && !f.rest && p.data.bots.guard === 2 && Object.isFrozen(p.data) && out === null];
  },
  async '자료를 지우는 사이에 돌던 점검'() {
    const w = world(), u = home('r23'), s = checks(u, w, {edits: {add: d => ({...d, n: 1})}}); await s.edit(CK, 'add'); w.finds = {a: 1}; await s.turn(CK); w.hold = gate(); const p = s.turn(CK); await until(() => w.saw.length === 2); s.wiped(); for (const f of [twinOf(u, CK), fileOf(u, CK)]) require('node:fs').rmSync(f); w.hold.open(); const x = await p; await wait(60); const f = await s.look(CK);
    return [`${ko(x)} 지운 뒤에 되살아나는 것이 없음`, x.why?.key === 'CLOSING' && x.mine === null && !readable(fileOf(u, CK)) && !readable(twinOf(u, CK)) && f.state === 'first' && f.mine.n === undefined];
  },
  async '점검하는 사이 적으신 것도 그 회차에 들어감'() {
    const w = world(), s = checks(home('r25'), w, {edits: {add: (d, v) => ({...d, list: [...(d.list ?? []), v]})}, prepare: async (_, d) => { w.looks = (w.looks ?? 0) + 1; await w.hold?.wait; return (d.list ?? []).map(key => ({key, value: {call: 1}})); }}); await s.edit(CK, 'add', 'a'); w.hold = gate(); const p = s.turn(CK); await until(() => w.looks === 1); const x = await s.edit(CK, 'add', 'b'); w.hold.open(); const f = await p;
    return [`${w.looks}번 보고 ${f.items.map(i => i.key).join()}`, x.ok && w.looks === 2 && f.items.map(i => i.key).join() === 'a,b' && f.mine.list.join() === 'a,b'];
  },
  async 'PC 시계가 앞서 있는 동안 짓지 못한 건'() {
    const w = world(), made = [], s = w.wire(home('r26b'), [plainCard('maker', {when: ['daily 23:00'], stops: ['REFUSED'], prepare: ctx => ctx.each(['a', 'b'], k => k, async k => { made.push(k); if (w.bad === k) throw oops('SERVER'); return {k}; })})]); w.bad = 'b'; w.t += 3 * DAY; await s.turn('maker'); w.t = T0; w.bad = null; made.length = 0; for (let i = 0; i < 5; i++) { await s.tick(); w.t += MIN; } const f = await s.look('maker');
    return [`시계가 돌아오면 그 건만 한 번 다시 지음(${made.join()})`, made.join() === 'b' && f.missed === 0 && f.items.length === 2];
  },
  async 'PC 시계가 앞서 있는 동안 멈춤'() {
    const w = world(), s = checks(home('r26c'), w, {when: ['every 60m']}); w.finds = {a: 1}; await s.turn(CK); w.t += 3 * DAY; w.fall = 'ETIMEDOUT'; await s.tick(); const f = await s.look(CK); w.t = T0 + MIN; w.fall = null; const did = await s.tick(), g = await s.look(CK);
    return [`${ko(f)} 시계가 돌아오면 그 날짜까지 기다리지 않고 바로 다시 함`, f.why?.key === 'SLOW' && f.why.waits && did.join() === CK && g.ok && stateOf(g, 'a') === 'ready'];
  },
  async 'PC 시계가 앞서 있다가 맞춰짐'() {
    const w = world(), s = checks(home('r26'), w, {when: ['daily 09:00', 'every 60m']}); w.finds = {a: 1}; w.t += 400 * DAY; await s.tick(); const n = w.looks; w.t = T0; const did = await s.tick(), m = w.looks; w.t += 61 * MIN; await s.tick();
    return ['한 해 앞서 있던 시계가 돌아와도 바로 다시 보고, 그 뒤로도 제때 봄', n === 1 && did.join() === CK && m === 2 && w.looks === 3];
  },
  async '한도와 요금제는 준비할 때와 누를 때를 가려 물음'() {
    const w = world(), [s, f] = await ready(home('r24'), w); w.no = when => (when === 'press' ? {key: 'LIMIT', until: w.t + HOUR} : null); const x = await s.press(ID, {seen: marks(f)[0]}), g = await s.turn(ID); w.no = null; const y = await s.press(ID, {seen: marks(g)[0]});
    return [`${ko(x)} 준비는 그대로 됨`, x.why?.key === 'LIMIT' && g.ok && y.ok && w.sent.length === 1];
  },
  async '봇이 일하는 때를 읽지 못하는 동안에도 앞서 본 것은 보임'() {
    const got = []; for (const part of ['level', 'clock']) {
      const w = world(), s = checks(home('r46'), w, {edits: {add: (d, v) => ({...d, v})}}, {[part]: async () => { if (w.shut) throw oops('EBUSY'); return part === 'level' ? w.lv : w.own; }}); w.finds = {a: 2, b: 0}; const seen = on(await s.turn(CK), 'a').mark; w.shut = true;
      const f = await s.look(CK), all = (await s.look('*')).faces[0], x = await s.press(CK, {seen}); w.shut = false; w.told = []; w.t += MIN; await s.tick(); const told = w.told.includes(CK), g = await s.look(CK); w.shut = true; const y = await s.turn(CK), h = await s.look(CK);
      got.push([f, x, y, h].every(z => z.why?.key === 'LOCKED' && z.items.length === 2 && z.left === 1 && z.mine !== null) && all.why?.key === 'LOCKED' && all.items.length === 2 && all.mine === null && !w.opened.length && told && g.ok && g.items.length === 2);
    }
    return [`찾은 문제와 적으신 것이 까닭과 함께 그대로 서 있고, 잠시 뒤 새로 읽음: ${got.join(' ')}`, got.length === 2 && got.every(Boolean)];
  },
  async '카드의 칸을 잘못 적음'() {
    const w = world(), c = watchCard(w, {}), p = more => cardProblem({...c, ...more}), got = {우체국: p({outsid: '메일'}), 자리: p({keeps: {...c.keeps, root: 'SolioX'}}), 단계: p({stage: 'vip'}), 때: p({when: ['every 5']}), 사건: p({when: ['on hand']}), 급한때: cardProblem(plainCard('x', {when: ['bad 15m']})), 쉴때: p({when: {off: 'open', low: [], mid: [], high: []}}), 안쪽: p({inner: ['laid']}), 물려받기: p({keeps: {...c.keeps, legacy: {root: '../x'}}}), 이름: p({id: 'PC_CHECK'}), 읽는목록: p({uses: 'canon'}),
      바탕: p({from: 'key'}), 기한: p({until: '2027-01-01'}), 건이름: p({key: 'id'}), 여럿: p({many: 'yes'}), 무거움: p({heavy: 1}), 말: p({says: '제목'}), 끝남: p({over: true}), 단추칸: p({button: {say: '열기', wen: () => true}}), 나감: p({went: true}), 한번: p({once: 'yes'}), 시간: p({limitMs: '20초'}), 음수: p({limitMs: -1}), 끝없음: p({limitMs: Infinity}), 남길칸: p({keeps: {...c.keeps, pasts: 3}}), 판: p({keeps: {...c.keeps, vOf: 1}}),
      시작: p({start: 5}), 빈시작: p({start: ' '}), 누를때만: p({onlyPress: true}), 단추없는누름: cardProblem(plainCard('x', {press: '열기'})), 옛판: p({keeps: {...c.keeps, up: 'x'}}), 옛판하나: p({keeps: {...c.keeps, up: {1: 'x'}}}), 물려받는칸: p({keeps: {...c.keeps, legacy: {root: 'SolioX', dir: 'x'}}}), 되돌림칸: p({undo: {no: '없음', yes: 1}})};
    const read = (r, uses = ['canon']) => cardProblem({...c, uses, reads: [{say: '소개', ...r}]}, {canon() {}}), bad = {없음: read({}), 묶음만: read({at: ['identity']}), 빈목록: read({at: []}), 글: read({at: 'identity.name'}), 좋은칸만: read({nice: ['taste.words']}), 모르는칸: read({at: ['identity.name'], wher: 'shop'}), 정본없이: read({at: ['identity.name']}, []), 자리: read({at: ['identity.name'], door: 3}), 꼭: read({at: ['identity.name'], must: 'no'})};
    return [[...Object.entries(got), ...Object.entries(bad)].map(([k, v]) => k + ' ' + parseInt(v)).join(', '), Object.values(got).map(v => parseInt(v)).join() === '1,8,1,2,2,2,2,3,8,1,3,3,4,4,4,4,5,5,6,7,7,7,7,7,8,8,2,2,2,7,8,8,8,10' && cardProblem(c) === null && Object.values(bad).every(v => v === '3 읽는 것') && read({at: ['identity.name'], nice: ['taste.words'], door: 'shop', must: false}) === null && p({start: '지금 점검'}) === null && read({has: () => true, nice: ['taste.words']}) === null];
  },
  async '함께 읽는 기능에 탈이 난 날 여는 단추를 누름'() {
    const w = world(); let bad = null; const links = plainCard('links-book', {outside: '사이트', limitMs: 4000, stops: ['LIMIT', 'REFUSED'], when: ['daily 23:00'], prepare: async (_, d) => { if (bad === 'HANG') await new Promise(() => {}); if (bad) throw oops(bad); return [{key: 'a', value: d.n ?? 0}]; }, edits: {set: (d, n) => ({...d, n})}});
    w.finds = {a: 2}; const s = w.wire(home('r14i'), [links, watchCard(w, {uses: ['links-book']})]), got = []; await s.turn('links-book'); const seen = marks(await s.turn(CK))[0];
    for (const [n, how] of ['off', 'DAILY_LIMIT', 'SERVER', 'HANG'].entries()) { w.net = how === 'off' ? 'off' : 'ok'; bad = how === 'off' ? null : how; w.t += MIN; await s.edit('links-book', 'set', n + 1); got.push((await s.press(CK, {seen})).ok); } // 답이 없는 날에는 1.5초만 기다린다
    return [`인터넷이 끊겨도, 한도가 찼어도, 거절당해도, 답이 없어도 창은 열림(${w.opened.length}번)`, got.every(Boolean) && w.opened.length === 4];
  },
  async '되돌리는 곳이 답하지 않는 사이'() {
    const w = world(), cal = plainCard('cal', {when: ['daily 23:00'], prepare: async () => ['x', 'y', 'z'].map(key => ({key, value: 1})), button: {say: '넣기'}, goes: 'save', limitMs: 8000, press: async (_, v, key) => ({id: key}), edits: {memo: (d, memo) => ({...d, memo})}, undo: async ({signal}, d) => { w.asks = (w.asks ?? 0) + 1; signal.addEventListener('abort', () => { w.stopped = (w.stopped ?? 0) + 1; }); if (w.hold) await w.hold.wait; return {...d, memo: '지운 뒤의 것'}; }}), s = w.wire(home('r15e'), [cal, {...cal, id: 'mute', limitMs: 40}]);
    const [x, y, z] = marks(await s.turn('cal')); for (const seen of [x, y]) await s.press('cal', {seen}); const hold = w.hold = gate(), p = s.undo('cal', {seen: x}); await until(() => w.asks === 1); const q = s.undo('cal', {seen: x}); // 일정을 지우는 곳이 아직 답하지 않는다. 한 번 더 누르신다
    const now = await Promise.race([s.look('cal'), wait(4000)]); if (!now) hold.open(); const free = [now, await s.press('cal', {seen: x}), await s.press('cal', {seen: z}), await s.edit('cal', 'memo', '손수 적은 것')]; await s.tick(); w.hold = null; hold.open(); const [a, b] = await Promise.all([p, q]), n = w.asks, c = await s.undo('cal', {seen: y}); // 그사이에도 보고, 또 누르고, 다른 것을 넣고, 적으신다
    w.hold = gate(); const r = s.undo('cal', {seen: z}); await until(() => w.asks === 3); w.user = B; w.gen = 2; s.accountChanged(); const let1 = w.stopped; w.hold.open(); const d = await r, other = (await s.look('cal')).mine; w.user = A; w.gen = 3; s.accountChanged(); // 되돌리는 사이 계정이 바뀐다
    w.hold = gate(); const m = marks(await s.turn('mute'))[0]; await s.press('mute', {seen: m}); const e = await Promise.race([s.undo('mute', {seen: m}), wait(4000)]), g = await s.look('mute'); // 끝내 답이 없다
    return [`보기도 다른 단추도 시계도 서지 않고, 적으신 것은 그대로 남고, 끝내 답이 없으면 「${e ? ko(e) : '답 없음'}」`, free.every(f => f?.ok) && a.ok && b.ok && n === 1 && ['x', 'y', 'z'].map(i => stateOf(a, i)).join() === 'ready,done,done' && a.mine.memo === '손수 적은 것' && stateOf(c, 'y') === 'ready' && c.mine.memo === '지운 뒤의 것' && let1 === 1 && d.why?.key === 'SWITCHED' && other.memo === undefined && e?.why?.key === 'SLOW' && w.stopped === 2 && stateOf(g, 'x') === 'done'];
  },
  async '저절로 도는 사이 안 된 것의 다시 하기를 누름'() {
    const w = world(), tries = {}; let bad = true, hold = null; const draft = async (_, m, d) => { tries[m] = (tries[m] ?? 0) + 1; if (hold && m === 'new') await hold.wait; if (bad && m === 'lee') throw oops('BAD_REQUEST'); return {to: m + '@example.com', body: '안녕하세요. 문의 주신 값입니다.', price: d.prices[0]}; };
    const light = plainCard('light', {when: ['every 60m'], prepare: async ctx => { const why = ctx.cause; (w.whys ??= []).push(why); if (w.hold) await w.hold.wait; return [{key: 'x', value: why}]; }}); // 왜 불렸는지에 따라 가볍게도 보는 카드
    const s = w.wire(home('r33'), [replyCard({draft, send: office(w, false)}), light]); await s.edit(ID, 'prices', [30000]); await s.edit(ID, 'inbox', ['kim', 'lee']); await s.tick('edit'); await s.idle(); w.t += 5 * MIN; await s.tick(); await s.idle(); // lee의 답장은 두 번 안 되어 한동안 쉰다
    const n = tries.lee; w.t += 5 * MIN; bad = false; hold = gate(); await s.raw.edit(ID, 'inbox', ['kim', 'lee', 'new'], {seen: (await s.look(ID)).rev}); void s.tick(); await until(() => tries.new); const x = await s.answer(ID, 'retry', {seen: on(await s.look(ID), 'lee').mark}); hold.open(); await s.idle(); const f = await s.look(ID); // 새 문의의 글을 짓는 사이 누르신다
    w.whys = []; w.hold = gate(); w.t += 61 * MIN; void s.tick(); await until(() => w.whys.length === 1); const p = s.turn('light'); w.hold.open(); w.hold = null; const g = await p; await s.idle();
    return ['건너뛴 그 건을 끝난 뒤 다시 짓고, 가볍게 본 것도 제대로 다시 봄', x.state === 'working' && tries.lee === n + 1 && ['kim', 'lee', 'new'].every(k => stateOf(f, k) === 'ready') && w.whys.join() === 'clock,hand' && (await s.look('light')).items[0].value === 'hand' && g.ok];
  },
  async '소식이 와도 그대로인 건은 보기로 한 때에 다시 봄'() {
    const w = world(), s = checks(home('t1'), w, {when: ['daily 23:00', 'bad 15m', 'on accounts']}), go = async (min, cause) => { w.t += min * MIN; w.saw = []; await s.tick(cause); return looksOf(w); }; w.finds = {a: 2, b: 'SLOW', c: 0, d: 0, e: 0}; const f = await s.turn(CK);
    Object.assign(w.finds, {d: 1, e: 'SLOW'}); await go(4, 'accounts'); const g = await s.look(CK), looks = [await go(1), await go(4)]; w.finds.e = 0; await go(1, 'accounts'); const h = await s.look(CK); looks.push(await go(5)); const row = w.saw[0]?.old.get('b')?.row; // 첫 소식에 d의 문제가 새로 보이고 e는 보지 못했다. 다음 소식에 e가 다시 보인다
    return [`소식이 두 번 온 사이에 ${looks.map(x => x || '안 봄').join(' / ')}. 본 때와 다음 때와 못 본 횟수는 그대로이고, 달라진 건만 이번에 본 것`, looks.join('/') === 'again:b/again:e/clock:b+a' && row === 2 && g.at === f.at && g.next === f.next && ['a', 'c', 'e'].every(k => on(g, k).at === f.at) && on(g, 'd').at === f.at + 4 * MIN && stateOf(g, 'd') === 'ready' && on(h, 'e').at === f.at + 10 * MIN && stateOf(h, 'e') === 'fine' && h.at === f.at];
  },
  async '멈춘 뒤에 소식이 와도 다시 하기로 한 때는 그대로임'() {
    const w = world(), s = checks(home('t2'), w, {when: ['every 60m', 'on accounts'], stops: ['SLOW', 'RECONNECT']}), go = async (min, fall, cause) => { w.t += min * MIN; w.fall = fall; w.saw = []; await s.tick(cause); return {...await s.look(CK), looks: looksOf(w)}; }; w.finds = {a: 1}; const f = await s.turn(CK);
    const late = await go(61, 'ETIMEDOUT'), good = await go(2, null, 'accounts'), bad = await go(2, 'ETIMEDOUT', 'accounts'), back = await go(1, null), cut = await go(61, 'RECONNECT'), mended = await go(1, null, 'accounts'); // 마지막 소식은 사장님이 연결을 다시 이으신 뒤에 온 것이다
    return [`${ko(late)} 소식이 잘되든 막히든 다섯 분 뒤에 모두 다시 봄(${back.looks}). 사장님이 이으신 연결은 소식만으로 풀림`, late.next === T0 + 66 * MIN && [late, good, bad].every(x => x.why?.key === 'SLOW' && x.next === late.next && x.at === f.at) && back.looks === 'clock' && back.ok && back.at === late.next && cut.why?.key === 'RECONNECT' && mended.ok];
  },
  async '한 건만 다시 보는 사이에 PC가 깨어나도 모두 봄'() {
    const w = world(), s = checks(home('t3'), w, {when: ['open', 'daily 23:00', 'bad 15m']}), asked = async () => { await s.look(CK); await s.look(CK); await wait(1); }; w.finds = {a: 2, b: 0}; await s.turn(CK); // asked: 앞서 온 부름이 돌지 말지 정해질 때까지
    const during = async (begin, cause) => { w.saw = []; w.hold = gate(); const p = begin(); await until(() => w.saw.length === 1); const q = s.tick(cause); await asked(); w.hold.open(); await p; await q; await s.idle(); return looksOf(w); };
    w.t += 20 * MIN; w.finds = {a: 2, b: 1}; const woke = await during(() => s.tick(), 'open'), f = await s.look(CK), full = await during(() => s.turn(CK), 'open');
    return [`급한 한 건을 보는 중에 깨어나면 ${woke}, 이미 모두 보는 중이었으면 ${full} 한 번뿐`, woke === 'clock:a open' && stateOf(f, 'b') === 'ready' && full === 'hand'];
  },
  async '넘기신 문제 가운데 몇이 풀렸다가 다시 생김'() {
    const w = world(), s = checks(home('t4'), w), got = []; for (const kind of ['막힘 인증서', '막힘', '막힘 인증서', '인증서', 'more:5', 'more:3', 'more:5', 'more:5', 'more:6', 'more:10', 'left:2', 'ipv4:5', 'ipv4:3', 'ipv4:4', 'ipv6:2']) { const i = on(await nextLook(s, w, {a: {call: 1, kind}}), 'a'); got.push(i.state); if (i.state === 'ready') await s.answer(CK, 'skip', {seen: i.mark}); }
    return [`풀리거나 줄어든 것은 부르지 않고, 풀렸던 것이 다시 생기거나 수가 늘거나 다른 것이 생기면 부름: ${got.join(' ')}`, got.join() === 'ready,skip,ready,skip,ready,skip,ready,skip,ready,ready,ready,ready,skip,ready,ready'];
  },
  async '넘기신 문제가 있는 건의 연결까지 풀림'() {
    const w = world(), s = checks(home('t5'), w, {stops: ['SLOW', 'RECONNECT']}), see = async finds => { const g = await nextLook(s, w, finds); return [g, g.items.map(i => i.state).join('+')]; }, pass = async g => { for (const i of g.items) await s.answer(CK, 'skip', {seen: i.mark}); }, cut = {a: 'RECONNECT', b: 'RECONNECT'};
    await pass((await see({a: 1, b: 2}))[0]); const [, late] = await see({a: 'SLOW', b: 'SLOW'}), [g, first] = await see(cut); await pass(g); const [, same] = await see(cut), [, seen] = await see({a: 1, b: 2}), [, again] = await see(cut);
    return [`답이 늦은 것은 ${late}, 연결이 풀리면 ${first}. 「${on(g, 'a').why?.say}」 그것도 넘기시면 ${same}, 다시 이으신 뒤에는 ${seen}, 또 풀리면 ${again}`, [late, same, seen].every(x => x === 'skip+skip') && [first, again].every(x => x === 'ready+ready') && on(g, 'a').why?.key === 'RECONNECT'];
  },
  async 'PC에 공간이 없어 점검이 멈춤'() {
    const w = world(), s = checks(home('t6'), w, {when: ['daily 23:00']}), night = at('2026-12-24T23:00:00'), go = async t => { w.t = t; w.saw = []; await s.tick(); return looksOf(w); }; w.finds = {a: 1, b: 'SLOW'}; const f = await s.turn(CK); w.full = true; const first = await go(T0 + 6 * MIN), g = await s.look(CK);
    const quiet = [await go(T0 + 20 * MIN), await go(T0 + 5 * HOUR), await go(night - MIN)], due = await go(night), after = [await go(night + MIN), await go(night + 2 * HOUR)], still = await s.look(CK); w.full = false; const next = await go(night + DAY), h = await s.look(CK);
    return [`${ko(g)} 못 본 건도 「${on(g, 'b').why?.say}」 정한 때마다 한 번씩만 해 보고, 공간이 나면 이어짐`, /저절로/.test(on(f, 'b').why?.say) && first === 'again:b' && g.why?.key === 'DISK' && !/저절로/.test(on(g, 'b').why?.say) && on(g, 'b').why?.button === '다시 하기' && !quiet.join('') && due === 'clock' && !after.join('') && still.why?.key === 'DISK' && next === 'clock' && h.ok];
  },
  async '함께 읽는 가게 정보나 다른 기능의 파일을 잠깐 읽지 못함'() {
    const w = world(), s = w.wire(home('t7'), [watchCard(w, {uses: ['canon'], when: ['change', 'daily 23:00']}), watchCard(w, {id: 'pc-late', uses: ['canon'], when: ['daily 23:00']})], {shared: {canon: async () => { if (w.shut) throw oops('CANON_SHUT'); return {price: 1}; }}}), tick = async n => { for (let i = 0; i < n; i++) { w.t += MIN; await s.tick(); } }, tries = id => w.log.filter(l => l.id === id && l.step === '읽기' && !l.ok).length;
    w.finds = {a: 1}; await s.turn(CK); await s.turn('pc-late'); w.shut = true; await tick(4); const f = await s.look(CK), n = tries(CK), late = await s.look('pc-late'); w.shut = false; await tick(1); const g = await s.look(CK);
    const w2 = world(), u = home('t7b'), cards = [plainCard('shelf', {when: ['weekly mon 09:00'], prepare: async () => [{key: 'x', value: 1}]}), watchCard(w2, {uses: ['shelf'], when: ['daily 23:00']})]; w2.finds = {a: 1}; await w2.wire(u, cards).turn('shelf'); const x = await w2.wire(u, cards, {io: {...w2.io, open: async (...a) => { if (String(a[0]).includes('.shelf.')) throw oops('EBUSY'); return w2.io.open(...a); }}}).turn(CK);
    return [`네 분에 ${n}번 해 보고 「${f.why?.say}」 읽히면 다시 할 때를 기다리지 않고 이어짐. 바뀔 때 따라가지 않는 기능은 조용함. 파일이 잠긴 것이면 「${x.why?.say}」`, n === 1 && f.why?.key === 'OURS' && stateOf(f, 'a') === 'ready' && late.ok && tries('pc-late') === 0 && f.next === T0 + 6 * MIN && g.ok && g.at === T0 + 5 * MIN && x.why?.key === 'LOCKED' && x.next === T0 + MIN];
  },
  async '쉬게 하신 동안 누르셨는데 파일이 잠겨 있었음'() {
    const w = world(), u = home('t7c'); w.finds = {a: 1}; await checks(u, w).turn(CK); w.lv = 0; w.busy = true; const s = checks(u, w, {}, {io: {...w.io, open: async (...a) => { if (w.busy) throw oops('EBUSY'); return w.io.open(...a); }}}), f = await s.turn(CK); w.busy = false; w.saw = []; for (let i = 0; i < 3; i++) { w.t += MIN; await s.tick(); } const g = await s.look(CK), idle = looksOf(w), h = await s.turn(CK);
    return [`${ko(f)} 파일이 풀려도 쉬는 중에는 저절로 하지 않고, 누르시면 이어짐`, f.why?.key === 'LOCKED' && !idle && g.why?.key === 'LOCKED' && g.next === null && h.ok];
  },
  async '저쪽이 알려 준 다시 할 때가 이미 지난 때임'() {
    const w = world(), s = checks(home('t8'), w, {when: ['every 60m'], stops: ['LIMIT']}); let asked = 0, gap = -HOUR; w.no = () => { asked++; return {key: 'LIMIT', until: w.t + gap}; }; const f = await s.turn(CK); for (let i = 0; i < 5; i++) { w.t += MIN; await s.tick(); } const n = asked; gap = 2 * HOUR; w.t = T0 + 12 * HOUR; await s.tick(); const g = await s.look(CK);
    return [`믿지 않고 늘 쉬는 만큼 쉼(다섯 분에 ${n}번). 제대로 된 때면 그때 다시 함`, n === 1 && f.next === T0 + 12 * HOUR && asked === 2 && g.next === T0 + 14 * HOUR];
  },
  async '한 기능의 대답이 없어도 나머지 기능은 돎'() {
    const w = world(), here = new (require('node:async_hooks').AsyncLocalStorage)(), real = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => real(fn, ms === 1e4 && here.getStore() ? 400 : ms, ...a); // 열 초를 기다려 주는 자리를 이 상황에서만 짧게 한다
    try {
      const s = w.wire(home('t9'), [plainCard('mute', {bot: 'mkt'}), plainCard('one')], {level: bot => (bot === 'mkt' ? new Promise(() => {}) : Promise.resolve(2))}), did = await here.run(true, () => Promise.race([s.tick(), wait(1500).then(() => ['아무것도 돌지 않음'])]));
      return [did.join(), did.join() === 'one'];
    } finally { globalThis.setTimeout = real; }
  },
  async 'PC 시계가 앞서 있을 때 급한 것을 넘기심'() {
    const w = world(), s = checks(home('t10'), w, {when: ['daily 23:00']}), got = []; w.t += 30 * DAY; w.finds = {a: 2}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: marks(f)[0]}); w.t = T0; const g = await s.turn(CK); w.finds = {a: 'SLOW'}; for (let i = 0; i < 8; i++) { w.t += DAY; got.push(stateOf(await s.turn(CK), 'a')); }
    return [`시계가 맞춰지면 그때부터 이레를 셈: ${got.join(' ')}`, stateOf(g, 'a') === 'skip' && got.join() === 'skip,skip,skip,skip,skip,skip,skip,ready'];
  },
  async '돌아오셔도 열지 않으신 문제까지는 보지 않는 때'() {
    const back = async (name, more, first) => { const w = world(), s = checks(home(name), w, {when: ['daily 23:00'], ...more}), marks = {}; w.finds = {a: 1, b: 1}; for (const i of (await s.turn(CK)).items) marks[i.key] = i.mark; await first?.(s, marks, w); w.t += 20 * MIN; w.saw = []; w.fall = null; await s.tick('back'); return looksOf(w); };
    const w = world(), s = checks(home('t11e'), w, {when: ['daily 23:00']}); w.finds = {a: 1}; await s.turn(CK); w.t += 20 * MIN; w.saw = []; w.hold = gate(); const p = s.turn(CK); await until(() => w.saw.length === 1); const q = s.tick('back'); await s.look(CK); await s.look(CK); await wait(1); w.hold.open(); await p; await q; await s.idle(); // 모두 다시 보는 중에 돌아오셨다
    const got = [await back('t11'), await back('t11b', {heavy: true}, (s, m) => s.press(CK, {seen: m.a})), await back('t11c', {}, (s, m) => s.answer(CK, 'skip', {seen: m.a})), await back('t11d', {}, (s, m, w) => { w.fall = 'ETIMEDOUT'; return s.turn(CK); }), looksOf(w)];
    return [`여느 때 ${got[0]}, 무거운 카드는 열어 드린 것만 ${got[1]}, 넘기신 것은 빼고 ${got[2]}, 멈춰 있으면 ${got[3] || '안 봄'}, 이미 모두 보는 중이면 ${got[4]} 한 번뿐`, got.join('/') === 'back:a+b/back:a/back:b//hand'];
  },
  async '다음에 볼 때는 급한 건과 못 본 건까지 넣은 가장 이른 때'() {
    const w = world(), s = checks(home('t12'), w, {when: ['daily 23:00', 'bad 15m']}), night = at('2026-12-24T23:00:00'), see = async finds => { w.finds = finds; return s.turn(CK); }, pass = async f => (await s.answer(CK, 'skip', {seen: on(f, 'a').mark})).next, said = t => (t === null ? '없음' : t === night ? '밤 11시' : `${(t - w.t) / MIN}분 뒤`);
    const got = [said((await see({a: 0, b: 1})).next), said((await see({a: 0, b: 'SLOW'})).next)], f = await see({a: 2, b: 1}); got.push(said(f.next), said(await pass(f))); await see({a: 'SLOW', b: 1}); got.push(said((await s.look(CK)).next)); await see({a: 0}); await see({a: 2, b: 'SLOW'}); w.t += 20 * MIN; got.push(said((await s.look(CK)).next)); w.lv = 0; got.push(said((await s.look(CK)).next));
    return [`보실 것만 ${got[0]}, 못 본 것이 있으면 ${got[1]}, 급하면 ${got[2]}, 넘기시면 ${got[3]}, 넘기신 것을 보지 못해도 ${got[4]}, 이미 지났으면 ${got[5]}, 쉬는 중에는 ${got[6]}`, got.join() === '밤 11시,5분 뒤,15분 뒤,밤 11시,5분 뒤,0분 뒤,없음'];
  },
  async '「다음 확인」으로 말한 때에 정말 봄'() {
    const w = world(), s = checks(home('r26'), w, {when: ['daily 23:00', 'bad 15m']}), said = [], from = w.t, next = async () => { const {next: at} = await s.look(CK), n = w.looks; w.t = at - MIN; await s.tick(); const early = w.looks - n; w.t = at; await s.tick(); said.push(`${(at - from) / MIN}분${early || w.looks !== n + 1 ? ' 틀림' : ''}`); return s.look(CK); };
    w.finds = {a: 2, b: 'SLOW', c: 1}; await s.turn(CK); await next(); w.lv = 0; const rest = (await s.look(CK)).next, n = w.looks; w.t += 20 * MIN; await s.tick(); const quiet = w.looks === n; w.t -= 20 * MIN; w.lv = 2; w.finds.b = 0; const f = await next(), g = await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); await next();
    return [`오후 3시에 급한 것 하나와 못 본 것 하나가 서면 ${said.join(', ')} 뒤. 급한 것을 넘기시면 정한 밤 11시이고, 쉬게 하신 동안에는 말하지 않음`, said.join() === '5분,15분,480분' && rest === null && quiet && f.next === from + 30 * MIN && g.next === from + 480 * MIN];
  },
  async '보던 것을 모두 지우신 직후'() {
    const own = {edits: {put: (d, v) => ({...d, list: v})}, says: (_, {key, data}) => (data.list.includes(key) ? {title: key} : null), keeps: {v: 1, empty: () => ({version: 1, list: []}), good: d => ({data: d})}}, got = [];
    for (const more of [{reads: [{say: '내 사이트 주소', must: true, has: d => d.list.length > 0}]}, {}, {uses: ['canon'], reads: [{say: '값', must: true, has: (_, sees) => sees.canon.price > 0}]}]) { // 적으신 것이 있어야 보는 기능, 그런 것이 없는 기능, 가게 정보를 읽는 기능
      const w = world(), s = checks(home('r27'), w, {...own, ...more}); w.finds = {a: 0, b: 0}; await s.edit(CK, 'put', ['a', 'b']); await s.turn(CK); const one = await s.edit(CK, 'put', ['a']), f = await s.edit(CK, 'put', []), g = await s.edit(CK, 'put', ['c']); // 저절로 도는 때가 오기 전이다
      got.push([one, f, g].map(x => [x.state, x.need?.word ?? '없음', x.at !== null && x.day !== null ? '본 때 있음' : x.at ?? x.day ?? '본 때 없음'].join(' ')).join(', '));
    }
    const bare = 'done 없음 본 때 있음, first 없음 본 때 없음, first 없음 본 때 없음'; return [`「괜찮습니다」가 아니라 바로 적기 전이거나, 아직 본 것이 없음: ${got.join(' / ')}`, got[0] === bare.replace('first 없음', 'first 내 사이트 주소 적기 전') && got[1] === bare && got[2] === bare];
  },
  async '솔리오 밖의 창을 여는 단추를 누르심'() {
    const w = world(), s = checks(home('r28'), w), press = f => s.press(CK, {seen: on(f, 'a').mark}); w.finds = {a: 1}; const f = await s.turn(CK), both = await Promise.all([press(f), press(f)]), after = await s.look(CK);
    const out = checks(home('r28b'), w, {press: async () => { throw oops('ENOENT'); }}), x = await out.press(CK, {seen: on(await out.turn(CK), 'a').mark}), save = checks(home('r28c'), w, {goes: 'save'}), y = await save.press(CK, {seen: on(await save.turn(CK), 'a').mark});
    return [`열어 드렸다고 답하고(${JSON.stringify(both[0].open)}), 두 번 누르셔도 같음. 막혔거나 저장만 하는 단추면 열었다고 하지 않음`, both.every(v => v.ok && v.open?.to === null) && w.opened.length === 2 && after.open === null && !x.ok && x.open === null && y.ok && y.open === null];
  },
  async '열어 드린 지 한 시간이 넘어 고치고 돌아오심'() {
    const got = []; for (const how of ['쉬게 하신 동안', '무거운 점검']) { // 열지 않으신 것까지 함께 보는 길이 없는 두 자리다
      const w = world(), s = checks(home('r29'), w, {when: ['daily 23:00'], ...(how === '무거운 점검' ? {heavy: true} : {})}); w.finds = {a: 1, b: 1}; await s.press(CK, {seen: on(await s.turn(CK), 'a').mark}); if (how === '쉬게 하신 동안') w.lv = 0;
      w.finds = {a: 0, b: 1}; w.t += 90 * MIN; w.saw = []; await s.tick('back'); const one = looksOf(w), f = await s.look(CK); w.t += 90 * MIN; w.saw = []; await s.tick('back'); got.push(`${how} ${one} ${stateOf(f, 'a')} ${looksOf(w) || '쉼'}`);
    }
    return [`「고치고 돌아오시면 바로 다시 확인합니다」가 그대로 참이고, 풀리면 그만 봄: ${got.join(' / ')}`, got.join('/') === '쉬게 하신 동안 back:a fine 쉼/무거운 점검 back:a fine 쉼'];
  },
  async '소식으로 가볍게 보는 사이 PC가 깨어남'() {
    const w = world(), s = w.wire(home('r27'), [watchCard(w, {when: ['open', 'on accounts']}), slowCard('next', w, {when: ['open']})]); w.finds = {a: 1}; w.hold = gate(); const p = s.tick('accounts'); await until(() => w.saw?.length === 1); const q = s.tick('open'); await until(() => w.ran?.length === 1); w.hold.open(); await Promise.all([p, q]); await s.idle(); const f = await s.look(CK); // 뒤에 선 카드가 돌기 시작했으면 점검도 깨어난 소식을 받은 뒤다
    return ['알려 온 것만 본 회차가 깨어났을 때의 점검을 대신하지 않음: ' + looksOf(w), looksOf(w) === 'accounts open' && f.at === w.t];
  },
  async '한 건만 다시 보시다가 그만두심'() {
    const w = world(), s = checks(home('r28'), w); w.finds = {a: 1, b: 0}; const f = await s.turn(CK); w.t += 58 * MIN; w.hold = gate(); await s.answer(CK, 'retry', {seen: on(f, 'a').mark}); await until(() => w.looks === 2); await s.answer(CK, 'stop'); w.hold.open(); await s.idle(); const g = await s.look(CK); w.t += 2 * MIN; const did = await s.tick();
    return ['모두 보기로 한 때는 밀리지 않음: ' + looksOf(w), g.next === f.next && did.join() === CK && looksOf(w) === 'hand hand:a clock'];
  },
  async '멈춰 있던 기능을 다시 하시다 그만두심'() {
    const w = world(); let off = false; w.runs = 0; const s = w.wire(home('r29'), [plainCard('mail-sort', {when: ['daily 09:00'], outside: {make: '구글'}, stops: ['OFFLINE', 'RECONNECT'], prepare: async () => { w.runs++; if (w.hold) await w.hold.wait; if (off) throw why('RECONNECT'); return [{key: 'x', value: 1}]; }})]); await s.turn('mail-sort'); off = true; const f = await s.turn('mail-sort'), got = [];
    for (const door of ['turn', 'retry']) { w.hold = gate(); const n = w.runs; void (door === 'turn' ? s.turn('mail-sort') : s.answer('mail-sort', 'retry')); await until(() => w.runs > n); await s.answer('mail-sort', 'stop'); w.hold.open(); w.hold = null; await s.idle(); const g = await s.look('mail-sort'); got.push(g.why?.key ?? '까닭 없음'); }
    const w2 = world(), s2 = checks(home('r29b'), w2, {when: ['every 60m']}); w2.fall = 'ETIMEDOUT'; await s2.turn(CK); w2.t += 6 * MIN; w2.hold = gate(); const n = w2.looks; void s2.turn(CK); await until(() => w2.looks > n); await s2.answer(CK, 'stop'); w2.hold.open(); w2.hold = null; await s2.idle(); // 저절로 다시 할 때(5분 뒤)가 이미 지난 때에 손수 다시 하시다 그만두셨다
    const g = await s2.look(CK), next = g.next - w2.t; w2.t += MIN; await s2.tick(); return ['풀리지 않은 까닭은 그대로 섬: ' + got.join(', ') + '. 그만두시자마자 저절로 다시 하지도 않음(' + next / MIN + '분 뒤)', f.why?.key === 'RECONNECT' && got.join() === 'RECONNECT,RECONNECT' && g.why?.key === 'SLOW' && next === 5 * MIN && w2.looks === n + 1];
  },
  async '멈춘 기능을 다시 하시다 그만두시고 앱을 껐다 켬'() {
    const w = world(), u = home('r29c'); let stuck = true; w.runs = 0; const wire = () => w.wire(u, [plainCard('mail-sort', {when: ['daily 23:00'], limitMs: 100, prepare: async () => { w.runs++; if (stuck) await new Promise(() => {}); return [{key: 'x', value: 1}]; }})]);
    let s = wire(); const f = await s.turn('mail-sort'), p = s.answer('mail-sort', 'retry'); await until(() => w.runs === 2); await s.answer('mail-sort', 'stop'); await p; await s.idle(); const g = await s.look('mail-sort');
    stuck = false; s = wire(); w.t += 2 * MIN; await s.tick('open'); await s.idle(); const h = await s.look('mail-sort');
    return [`${f.why?.key}로 멈췄고 그만두신 뒤에도 ${g.why?.key}. 껐다 켜면 못 한 것을 이어서 함(${h.state}, 준비 ${w.runs}번)`, f.why?.key === 'SLOW' && g.why?.key === 'SLOW' && h.state === 'ready' && w.runs === 3];
  },
  async '함께 읽는 것을 기다리는 사이 여는 단추를 한 번 더 누름'() {
    const w = world(); let stuck = false; const links = plainCard('links', {when: ['daily 23:00'], edits: {set: (d, v) => ({...d, v})}, keeps: {v: 1, empty: () => ({version: 1, v: 0}), good: d => ({data: d})}, prepare: async (_, d) => { if (stuck) await new Promise(() => {}); return [{key: 'a', value: {v: d.v}}]; }});
    const s = w.wire(home('r31'), [links, watchCard(w, {uses: ['links']})]); await s.edit('links', 'set', 1); await s.turn('links'); w.finds = {a: 1}; const seen = on(await s.turn(CK), 'a').mark, press = () => s.press(CK, {seen});
    const [x, y, z] = await hasty(1500, 600, async () => { stuck = true; await s.edit('links', 'set', 2); const p = press(); await wait(300); const q = press(), a = await p; w.t += 2000; const b = await q; w.t += 2000; return [a, b, await press()]; }); // 첫 누름이 창을 연 뒤에야 둘째 누름의 차례가 온다. 셋째는 창이 열린 것을 보시고 다시 누르신 것이다
    return ['둘째 누름은 창을 또 열지 않고 같은 답을 받음(모두 ' + w.opened.length + '번 열림)', [x, y, z].every(f => f.ok && f.open?.to === null) && w.opened.length === 2];
  },
  async '저장하신 일을 적는 사이 파일이 잠긴 채 앱을 끄심'() {
    const w = world(), u = home('r32'); let made = 0, locked = false, tries = 0; const io = {...w.io, renameSync: (a, b) => { if (locked) { tries++; throw oops('EPERM'); } return fs.renameSync(a, b); }};
    const wire = () => w.wire(u, [plainCard('saver', {prepare: async () => [{key: 'x', value: 1}], button: {say: '저장'}, goes: 'save', press: async () => { locked = !made++; return {file: made}; }})], {io}), s = wire(), p = s.press('saver', {seen: marks(await s.turn('saver'))[0]});
    await until(() => tries >= 1); const q = s.quit(); await p; locked = false; await s.idle(); await q; const g = await wire().look('saver'); await wire().press('saver', {seen: marks(g)[0]});
    return ['끄시는 길에 마저 적어, 켠 뒤 다시 누르셔도 파일은 하나(' + made + '개)', stateOf(g, 'x') === 'done' && made === 1];
  },
  async '하지 않고 그만두신 누름의 답'() {
    const w = world(), got = []; for (const goes of ['save', 'send']) { const s = w.wire(home('r33'), [plainCard('pick', {prepare: async () => [{key: 'x', value: 1}], button: {say: '폴더에 담기'}, goes, outside: {press: '메일'}, press: async () => { if (!w.go) throw oops('CANCELLED'); }})]), seen = marks(await s.turn('pick'))[0]; w.go = false; const x = await s.press('pick', {seen}); w.go = true; const y = await s.press('pick', {seen}); got.push([x.ok, x.cut, stateOf(x, 'x'), y.ok, y.cut ?? '없음', stateOf(y, 'x')].join(' ')); }
    return ['고르기 창을 닫으신 답에는 하지 않았다는 표시가 있고, 정말 하신 답에는 없음: ' + got.join(' / '), got.every(x => x === 'true true ready true 없음 done')];
  },
  async '되돌리는 함수가 엉뚱한 것을 돌려줌'() {
    const w = world(), u = home('r34'), card = plainCard('cal', {edits: {add: (d, v) => ({...d, list: [...d.list, v]})}, keeps: {v: 1, empty: () => ({version: 1, list: []}), good: d => (Array.isArray(d.list) ? {data: d} : null)}, prepare: async () => [{key: 'x', value: 1}], button: {say: '넣기'}, goes: 'save', press: async () => ({id: 7}), undo: async () => ({ok: true})}), s = w.wire(u, [card]);
    for (const v of ['하나', '둘']) await s.edit('cal', 'add', v); const seen = marks(await s.turn('cal'))[0]; await s.press('cal', {seen}); const x = await s.undo('cal', {seen}), g = await w.wire(u, [card]).look('cal');
    return ['일정은 되돌리고, 적어 두신 것은 그대로: ' + g.mine?.list.join() + '. 기록 ' + w.log.find(l => l.raw === 'BAD_UNDO')?.raw, x.ok && stateOf(x, 'x') === 'ready' && [x, g].every(f => f.ok && f.mine.list.join() === '하나,둘') && w.log.some(l => l.raw === 'BAD_UNDO')];
  },
  async '깐 폴더를 되돌리신 뒤 앞의 적기를 되돌리심'() {
    const w = world(), s = w.wire(home('r35'), [plainCard('folder', {inner: ['laid'], edits: {name: (d, v) => ({...d, name: v}), laid: (d, v) => ({...d, laid: [...new Set([...(d.laid ?? []), v])]})}, prepare: async () => [{key: 'x', value: 1}], button: {say: '폴더 깔기'}, goes: 'save', press: async () => ({path: '가게'}), undo: async (_, d, out) => ({...d, laid: (d.laid ?? []).filter(p => p !== out.path)})})]);
    await s.edit('folder', 'name', '첫 이름'); await s.edit('folder', 'name', '새 이름'); const seen = marks(await s.turn('folder'))[0]; await s.press('folder', {seen}); const a = await s.note('folder', 'laid', '가게'), x = await s.undo('folder', {seen}), y = await s.undo('folder', {seen: x.rev});
    return ['지운 폴더가 목록에 도로 적히지 않음: ' + JSON.stringify(y.mine?.laid) + ', 이름 「' + y.mine?.name + '」', a.mine.laid.join() === '가게' && x.ok && x.back === null && y.why?.key === 'GONE' && y.mine.laid.length === 0 && y.mine.name === '새 이름'];
  },
  async '두 벌이 모두 깨진 파일을 백업에서 되돌려 놓으심'() {
    const w = world(), u = home('r36'), more = {when: ['daily 23:00'], edits: {add: d => d}}, s = checks(u, w, more); w.finds = {a: 0}; await s.turn(CK); await s.edit(CK, 'add', 1); await s.turn(CK); const files = [fileOf(u, CK), twinOf(u, CK)], old = files.map(f => fs.readFileSync(f)), s2 = checks(u, w, more);
    files.forEach(f => cut(f)); w.t += 9 * HOUR; await s2.tick(); const f = await s2.look(CK); for (let i = 0; i < 3; i++) { w.t += MIN; await s2.tick(); } const still = await s2.look(CK), n = w.looks; files.forEach((x, i) => fs.writeFileSync(x, old[i])); w.t += MIN; await s2.tick(); const g = await s2.look(CK);
    return [ko(f) + ' 파일이 돌아오면 누르지 않으셔도 1분 안에 이어짐', f.why?.key === 'BROKEN' && still.why?.key === 'BROKEN' && w.looks === n + 1 && g.ok && g.at === w.t];
  },
  async '모두 막힌 누름의 답과 바로 다시 읽은 화면'() {
    const got = []; for (const [fall, key] of [['ETIMEDOUT', 'SLOW'], ['ENOTFOUND', 'OFFLINE'], ['ENOSPC', 'DISK'], ['TOKEN_EXPIRED', 'RECONNECT']]) { const w = world(), s = checks(home('r37'), w, {when: ['daily 23:00'], stops: ['SLOW', 'OFFLINE', 'RECONNECT']}); w.finds = {a: 0, b: 'SLOW'}; await s.turn(CK); w.t += MIN; w.fall = fall; if (key === 'OFFLINE') w.net = 'off'; const f = await s.turn(CK), g = await s.look(CK), say = x => JSON.stringify([x.why, x.next, x.items.map(i => i.why)]); got.push(f.why?.key === key && say(f) === say(g) ? key : '다름 ' + say(f) + ' ' + say(g)); }
    return ['앞서 못 본 건의 말까지 같음: ' + got.join(', '), got.join() === 'SLOW,OFFLINE,DISK,RECONNECT'];
  },
  async '열 초를 넘겨 온 대답'() {
    const w = world(), late = gate(); let slow = false; const s = w.wire(home('r38'), [watchCard(w, {when: ['open 6h', 'daily 23:00']})], {level: async () => { if (slow) { slow = false; await late.wait; } return 2; }}); w.finds = {a: 0}; await s.turn(CK); w.t += 17 * HOUR; await s.tick(); w.t += 7 * HOUR; const n = w.looks; slow = true;
    const did = await hasty(1e4, 200, () => s.tick('open')), then = w.looks; late.open(); await until(() => w.looks > n, 1500).catch(() => {}); await s.idle(); return ['깨어난 때의 부탁은 버리지 않고, 대답이 온 때에 점검함(' + (w.looks - n) + '번)', !did.length && then === n && w.looks === n + 1 && w.saw.at(-1).cause === 'open'];
  },
  async '한도로 쉬는 중에 온 소식이 다른 까닭으로 막힘'() {
    const w = world(), s = checks(home('r39'), w, {when: ['every 60m', 'on accounts'], stops: ['SLOW', 'LIMIT']}), go = async (min, fall, cause) => { w.t += min * MIN; w.fall = fall; await s.tick(cause); return s.look(CK); }; w.finds = {a: 0}; await s.turn(CK); const f = await go(61, 'RATE_LIMIT'), g = await go(10, 'ETIMEDOUT', 'accounts'), n = w.looks; await go(30, 'RATE_LIMIT'); await go(60, 'RATE_LIMIT'); const quiet = w.looks === n, h = await go(620, null);
    return ['열두 시간 쉬기로 한 것은 그대로임. ' + ko(g), f.why?.key === 'LIMIT' && g.why?.key === 'LIMIT' && g.next === f.next && quiet && h.ok && h.at === f.next];
  },
  async '적으신 직후 읽어 둔 것만 보는 소식이 먼저 옴'() {
    const w = world(), saw = [], s = w.wire(home('r40'), [watchCard(w, {when: ['daily 23:00', 'on accounts'], keeps: {v: 1, empty: () => ({version: 1, list: []}), good: d => ({data: d})}, edits: {list: (d, v) => ({...d, list: v})}, from: (key, d) => d.list.find(x => x === key) ?? null, prepare: async (ctx, d) => { const {cause} = ctx; saw.push(cause); return d.list.map(k => ({key: k, value: cause === 'accounts' ? ctx.old.get(k)?.value ?? {call: 0} : {call: k === 'b' ? 2 : 0}})); }})]);
    await s.edit(CK, 'list', ['a']); await s.turn(CK); await s.edit(CK, 'list', ['a', 'b']); await s.tick('accounts'); const f = await s.look(CK); w.t += MIN; await s.tick(); const g = await s.look(CK);
    return ['새로 적으신 것은 1분 안에 정말 봄: ' + saw.join(' ') + ', ' + stateOf(f, 'b') + ' → ' + stateOf(g, 'b'), saw.join() === 'hand,accounts,edit' && stateOf(g, 'b') === 'ready' && on(g, 'b').call === 2];
  },
  async '두 번 못 보던 것을 고치시고 PC를 재우심'() {
    const w = world(), s = checks(home('r41'), w, {when: ['weekly mon 09:00'], goes: 'save', button: {say: '고치기'}, press: async () => {}}), go = async min => { w.t += min * MIN; await s.tick(); await s.idle(); return stateOf(await s.look(CK), 'a'); }; w.finds = {a: 2}; await s.turn(CK); w.finds = {a: 'SLOW'}; for (const m of [6, 11]) { w.t += m * MIN; await s.turn(CK); } await s.press(CK, {seen: on(await s.look(CK), 'a').mark}); await s.idle(); // 못 보던 급한 것을 고치셨고, 바로 본 확인도 막혔다
    const got = [await go(8 * 60), await go(6), await go(11)];
    return ['잠든 동안을 빼고, 깨어난 뒤 세 번 못 보면 그때 다시 말함: ' + got.join(' '), got.join() === 'done,done,ready'];
  },
  async '앞서 있던 시계로 본 급한 것을 넘기신 뒤 내내 보지 못함'() {
    const w = world(), s = checks(home('r42'), w, {when: ['daily 23:00']}), got = []; w.t = T0 + 30 * DAY; w.finds = {a: 2}; await s.answer(CK, 'skip', {seen: marks(await s.turn(CK))[0]}); w.t = T0; w.finds = {a: 'SLOW'}; for (let i = 0; i < 9; i++) { got.push(stateOf(await s.turn(CK), 'a')); w.t += DAY; }
    return ['바로 다시 부르지도, 끝없이 잊지도 않고 이레 뒤에 다시 부름: ' + got.join(' '), got.slice(0, 7).every(x => x === 'skip') && got[8] === 'ready'];
  },
  async '넘기신 것을 정한 때에 보지 못함'() {
    const w = world(), s = checks(home('r30'), w, {when: ['daily 23:00']}); w.finds = {a: 1, b: 0}; const g = await s.answer(CK, 'skip', {seen: on(await s.turn(CK), 'a').mark}); w.finds = {a: 'SLOW', b: 0}; w.t = g.next; await s.tick(); const f = await s.look(CK), n = w.looks; w.t = f.next; await s.tick();
    return [`밤 11시에 보지 못했으면 ${(f.next - g.next) / MIN}분 뒤라고 말하고, 그때 정말 다시 봄`, f.next === g.next + 5 * MIN && w.looks === n + 1];
  },
  async '왜 불렸는지 묻지 않는 카드에 소식이 옴'() {
    const w = world(), s = w.wire(home('r43'), [watchCard(w, {when: ['every 60m', 'on accounts'], prepare: async () => { w.looks = (w.looks ?? 0) + 1; return [{key: 'a', value: {call: 0}}]; }})]); await s.turn(CK); w.t += 40 * MIN; await s.tick('accounts'); const f = await s.look(CK), n = w.looks; w.t += 30 * MIN; await s.tick();
    return ['늘 모두 새로 보는 카드이니 소식에 본 것도 제대로 본 것으로 치고, 그때부터 한 시간을 셈: ' + n + '번, ' + w.looks + '번', n === 2 && f.at === T0 + 40 * MIN && f.next === T0 + 100 * MIN && w.looks === 2];
  },
};

const GROUPS = [['보내는 기능', SENDS, '보내기'], ['이어지는 기능과 운영', CHAIN, '이어짐'], ['주문과 돈을 적는 장부', BOOK, '장부'], ['점검하는 카드', CHECKS, '점검'], ['한 길이 지키는 것', RULES, '지킴'], ['남기는 자리', STORE, '저장'], ['기록', TRAIL, '기록'], ['내 사이트', SITES, '사이트']];
module.exports = {GROUPS, sweep};
