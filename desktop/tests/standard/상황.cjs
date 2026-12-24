'use strict';
/* 솔리오 표준의 상황 시험. 한 상황은 [본 것을 적은 말, 맞는가]를 돌려준다. 바깥으로 나가는 연결은 하나도 없다.
   npm test는 tests/solio-standard.test.cjs가 이 파일을 불러 하나씩 돌리고, 손으로는
   node desktop/tests/standard/돌리기.cjs [보내기|이어짐|장부|점검|지킴|저장|기록|사이트] [상황 이름의 한 토막] */
const {need, A, B, MIN, HOUR, DAY, T0, at, home, sweep, wait, until, gate, day, oops, world, mortal, fileOf, twinOf, brokenOf, cut, readJson, put, ko, lastLog, marks, on, stateOf, office, writer} = require('./세상.cjs');
const {plainCard, replyCard, book, dues, slips, watchCard, CK} = require('./본보기카드.cjs');
const {STORE} = require('./저장.cjs'), {TRAIL} = require('./기록.cjs'), {SITES} = require('./사이트.cjs');
const {cardProblem, lastDue, nextDue, isDue} = need('standard/solio-card.cjs'), {why} = need('standard/solio-why.cjs');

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
  async 'AI가 모두 엉뚱하게 지음'() { const w = world(); w.draft = () => ({body: '네'}); const [, f] = await ready(home('s7b'), w); return [`화면에 올리지 않음. ${lastLog(w)}`, f.why?.key === 'OURS' && !f.items.length]; },
  async '같은 문의로 다시 돌 때'() { const w = world(), [s] = await ready(home('s8'), w, MAILS); const first = w.ai; w.t += 10 * MIN; await s.tick(); const same = w.ai; await s.edit(ID, 'inbox', [...MAILS, 'm6']); await s.tick('edit'); return [`AI를 ${first}번 부른 뒤, 그대로면 ${same - first}번, 한 건 늘면 ${w.ai - same}번`, first === 5 && same === 5 && w.ai === 6]; },
  async '기능 코드에 버그가 있음'() { const w = world(); w.draft = (_, m, d) => d.없는칸.길이; const [, f] = await ready(home('s9'), w); return [`${ko(f)} 기록: ${lastLog(w)}`, f.why?.key === 'OURS' && /상황\.cjs:\d+/.test(lastLog(w))]; },
  async '보낸 뒤 저장 파일이 깨짐'() { const w = world(), u = home('s10'), [s, f] = await ready(u, w), seen = marks(f)[0]; await s.press(ID, {seen}); cut(fileOf(u, ID)); const s2 = post(u, w), g = await s2.look(ID); await s2.press(ID, {seen}); return [`되살린 뒤에도 나간 메일 ${w.sent.length}통`, w.sent.length === 1 && g.state === 'done']; },
  async '인터넷이 끊긴 채 보내기를 누름'() {
    const w = world(), [s, f] = await ready(home('s12'), w), seen = marks(f)[0]; w.net = 'off'; const x = await s.press(ID, {seen}); w.net = 'ok'; for (let i = 0; i < 5; i++) { w.t += HOUR; await s.tick(); await s.idle(); } const alone = w.sent.length, y = await s.press(ID, {seen});
    return [`${ko(x)} 이어져도 사장님이 누르시기 전에는 나가지 않음`, x.why?.key === 'OFFLINE' && !/저절로/.test(x.why.say) && alone === 0 && y.ok && w.sent.length === 1];
  },
  async '고르기 창을 손님이 닫음'() { const w = world(); w.draft = () => { throw oops('PICK_CANCELLED'); }; const [s, f] = await ready(home('s11'), w), did = await s.tick(); return ['멈춤으로 치지 않고 앞 화면으로. 곧바로 또 묻지 않음', f.ok && f.why === null && f.state === 'first' && !did.length]; },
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
};

/* ── 다섯째: 한 길이 지키는 것. 앞의 네 묶음에서 드러나지 않는 약속을 하나씩 본다 ── */
const readable = f => { try { readJson(f); return true; } catch { return false; } };
const looksOf = w => w.saw.map(s => s.cause + (s.only ? ':' + s.only.join('+') : '')).join(' ');
const slowCard = (id, w, more) => plainCard(id, {prepare: async () => { w.now2 = (w.now2 ?? 0) + 1; w.top = Math.max(w.top ?? 0, w.now2); (w.ran ??= []).push(id); await w.hold?.wait; w.now2--; return []; }, ...more});
const RULES = {
  async '한 건만 다시 본 회차는 그 건만 바꿈'() {
    const w = world(), s = checks(home('r1'), w); w.finds = {a: 1, b: 1, c: 'SLOW'}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'b').mark}); w.t += 6 * MIN; w.finds = {a: 0, b: 0, c: 0}; const did = await s.tick(), g = await s.look(CK);
    const w2 = world(), s2 = checks(home('r1a'), w2); w2.finds = {a: 2, b: 'SLOW'}; const x = await s2.turn(CK); await s2.answer(CK, 'skip', {seen: on(x, 'a').mark}); w2.lv = 0; w2.t += 8 * DAY; await s2.answer(CK, 'retry', {seen: on(x, 'b').mark}); await s2.idle(); const y = await s2.look(CK); // 여드레 뒤 하나만 다시 보셨다. 보지 않은 급한 것의 넘김은 그대로다
    return [`못 본 하나만 다시 봄(${looksOf(w)}). 나머지의 본 때와 넘김은 그대로`, looksOf(w2) === 'hand hand:b' && stateOf(y, 'a') === 'skip' && did.join() === CK && looksOf(w) === 'hand again:c' && stateOf(g, 'c') === 'fine' && on(g, 'c').at === w.t && stateOf(g, 'a') === 'ready' && on(g, 'a').at === f.at && stateOf(g, 'b') === 'skip' && g.at === f.at && g.next === f.next];
  },
  async '하나만 다시 보다가 함께 본 것'() {
    const w = world(), s = checks(home('r1d'), w, {prepare: async ctx => { (w.saw ??= []).push({only: ctx.only, cause: ctx.cause}); return w.all; }}); // 하나를 보려고 원천을 열면 다른 것까지 함께 보이는 점검
    w.all = [{key: 'a', value: {call: 1}}, {key: 'b', value: {call: 1}}, {key: 'c', missed: 'SLOW'}]; const f = await s.turn(CK); w.t += 6 * MIN; w.all = [{key: 'c', value: {call: 0}}, {key: 'b', value: {call: 0}}, {key: 'd', value: {call: 2}}, {key: 'a', missed: 'SLOW'}, {key: 'e', missed: 'SLOW'}]; await s.tick(); const g = await s.look(CK), saw = looksOf(w);
    w.all = {need: {say: 'AI 계정', word: '연결 전'}}; await s.answer(CK, 'retry', {seen: on(g, 'd').mark}); await s.idle(); const h = await s.look(CK);
    return [`제대로 본 것은 처음 보는 것까지 바로 서고(${g.items.map(i => i.key + ' ' + i.state).join(', ')}), 못 본 것은 앞의 것을 건드리지 않음. 점검할 것이 없어졌으면 「${h.need?.word}」`, saw === 'hand again:c' && stateOf(g, 'c') === 'fine' && stateOf(g, 'b') === 'fine' && on(g, 'b').at === w.t && stateOf(g, 'd') === 'ready' && stateOf(g, 'a') === 'ready' && on(g, 'a').at === f.at && on(g, 'a').why === null && !on(g, 'e') && g.at === f.at && g.next === f.next && h.need?.word === '연결 전' && !h.items.length && h.at === null && looksOf(w).endsWith('hand:d')];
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
    const w = world(), s = checks(home('r9'), w); w.finds = {a: 1, b: 0}; const f = await s.turn(CK), g = await nextLook(s, w, {a: 'SLOW', b: 0}); w.hold = gate(); const r = await s.answer(CK, 'retry', {seen: on(g, 'a').mark}), mid = await s.look(CK); w.hold.open(); await s.idle(); const h = await s.look(CK);
    return ['보는 동안에도 앞의 것이 서 있음', r.state === 'working' && mid.state === 'working' && [mid, h].every(x => on(x, 'a').value.call === 1 && on(x, 'a').at === f.at && stateOf(x, 'a') === 'ready') && on(h, 'a').why.key === 'SLOW'];
  },
  async '열어 드린 건은 한 시간 동안 돌아오실 때마다 다시 봄'() {
    const w = world(), s = checks(home('r10'), w, {when: ['daily 23:00']}); w.finds = {a: 1, b: 1}; const f = await s.turn(CK); await s.press(CK, {seen: on(f, 'a').mark}); w.saw = []; const go = async sec => { w.t += sec * 1000; w.saw = []; await s.tick('back'); return looksOf(w); }, got = [await go(4), await go(20), await go(31), await go(50 * 60), await go(20 * 60)];
    return [got.map(x => x || '쉼').join(' / '), got.join('/') === 'back:a//back:a/back:a/'];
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
    const got = [], over = v => v.over; for (const [name, value] of [['끝남', {call: null, over: true}], ['가려짐', {call: 0, over: false}], ['적지 않음', {call: null}]]) { const w = world(), s = checks(home('r11e'), w, {over, when: ['daily 23:00']}); w.finds = {a: 1}; const f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); w.finds = {a: value}; w.t += DAY; await s.turn(CK); w.finds = {a: 1}; w.t += DAY; got.push(`${name} ${stateOf(await s.turn(CK), 'a')}`); }
    const w = world(); w.finds = {a: 2}; const s = checks(home('r11f'), w, {over, when: ['daily 23:00']}), f = await s.turn(CK); await s.answer(CK, 'skip', {seen: on(f, 'a').mark}); w.finds = {a: {call: 0, over: false}}; for (let d = 1; d < 12; d++) { w.t += DAY; await s.turn(CK); } w.finds = {a: 2}; w.t += DAY; got.push(`오래 가려짐 ${stateOf(await s.turn(CK), 'a')}`);
    return [`카드가 over에 적은 대로 넘기신 것을 잊거나 지킴: ${got.join(', ')}`, got.join() === '끝남 ready,가려짐 skip,적지 않음 skip,오래 가려짐 ready' && cardProblem(watchCard(w, {over: true})) === '5 보이는 자리와 말' && cardProblem(plainCard('x', {over})) === '5 보이는 자리와 말'];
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
  async '카드의 칸을 잘못 적음'() {
    const w = world(), c = watchCard(w, {}), p = more => cardProblem({...c, ...more}), got = {우체국: p({outsid: '메일'}), 자리: p({keeps: {...c.keeps, root: 'SolioX'}}), 단계: p({stage: 'vip'}), 때: p({when: ['every 5']}), 사건: p({when: ['on hand']}), 급한때: cardProblem(plainCard('x', {when: ['bad 15m']})), 쉴때: p({when: {off: 'open', low: [], mid: [], high: []}}), 안쪽: p({inner: ['laid']}), 물려받기: p({keeps: {...c.keeps, legacy: {root: '../x'}}}), 이름: p({id: 'PC_CHECK'}), 읽는목록: p({uses: 'canon'})};
    const read = (r, uses = ['canon']) => cardProblem({...c, uses, reads: [{say: '소개', ...r}]}, {canon() {}}), bad = {없음: read({}), 묶음만: read({at: ['identity']}), 빈목록: read({at: []}), 글: read({at: 'identity.name'}), 좋은칸만: read({nice: ['taste.words']}), 모르는칸: read({at: ['identity.name'], wher: 'shop'}), 정본없이: read({at: ['identity.name']}, []), 자리: read({at: ['identity.name'], door: 3})};
    return [[...Object.entries(got), ...Object.entries(bad)].map(([k, v]) => k + ' ' + parseInt(v)).join(', '), Object.values(got).map(v => parseInt(v)).join() === '1,8,1,2,2,2,2,3,8,1,3' && cardProblem(c) === null && Object.values(bad).every(v => v === '3 읽는 것') && read({at: ['identity.name'], nice: ['taste.words'], door: 'shop'}) === null && read({has: () => true, nice: ['taste.words']}) === null];
  },
};

const GROUPS = [['보내는 기능', SENDS, '보내기'], ['이어지는 기능과 운영', CHAIN, '이어짐'], ['주문과 돈을 적는 장부', BOOK, '장부'], ['점검하는 카드', CHECKS, '점검'], ['한 길이 지키는 것', RULES, '지킴'], ['남기는 자리', STORE, '저장'], ['기록', TRAIL, '기록'], ['내 사이트', SITES, '사이트']];
module.exports = {GROUPS, sweep};
