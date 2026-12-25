'use strict';
/* 솔리오 표준의 모든 카드를 같은 잣대로 본다. 카드를 더한 분은 tests/fixtures/cards/<기능 id>.cjs에 견본을 함께 쓴다. 견본이 없거나 하나라도 걸리면 새 판에 실리지 않는다.
   한 장만 보려면 SOLIO_CARD=<기능 id> node --test desktop/tests/solio-cards.test.cjs
   견본의 꼴
     saved    카드 파일에 미리 넣어 둘 사장님의 자료. 적기가 없는 카드는 뺀다
     shared   w => ({이름: async () => 값}). 카드가 함께 읽는 것(uses). 그 값은 어느 파일에도 남지 않아야 한다
     io       w => ({이름: 함수}). 카드가 부르는 바깥의 흉내. w.see가 지금 바깥의 모습이고, 누르셔서 한 일은 w.did에 적는다
     worlds   {이름: {see, want}}. want는 {건의 이름: [부르는 정도, 종류, 단추의 말]}을 모두 적거나, 점검할 것이 없으면 {need: 「주소 적기 전」}, 기능이 멈추면 {stop: 까닭}. 못 본 건은 [ ] 대신 까닭의 이름만 적는다
     base     열 상황의 바탕이 되는 모습의 이름. 괜찮은 건과 부르는 건이 함께 있어야 한다
     lost     바깥에 닿지 않을 때의 see. 바깥을 부르는 카드(outside)만
     presses  {건의 이름: 누르면 w.did에 남을 것이나 화면이 열 자리 {to, at}}. base에서 부르는 건을 모두 적는다
     edits    [[적기 이름, 넣을 것, 그 뒤의 mine을 보고 참을 돌려주는 함수]]. badEdits [[적기 이름, 잘못된 것]] */
const {test, describe, after} = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {need, A, B, MIN, HOUR, DAY, home, sweep, gate, oops, world, mortal, memberFile, cut, readJson, put} = require('./standard/세상.cjs');
const load = need('cards/index.cjs'), {allWhen, partsOf, STAGES} = need('standard/solio-card.cjs'), {WHY} = need('standard/solio-why.cjs'), {clean: lineOf} = need('standard/solio-trail.cjs');
after(sweep);

const FACES = ['first', 'working', 'ready', 'done', 'stopped'], ONLY = process.env.SOLIO_CARD, ids = load.IDS.filter(id => !ONLY || id === ONLY);
const KEY = ['sk', 'ant', 'api03', 'Q'.repeat(40)].join('-'), MAIL = 'someone@example.com', SPOT = 'C:\\Users\\someone\\secret.txt', SHOP = '가게정보표식'; // 어디에도 새면 안 되는 글
const LEAKS = [KEY, MAIL, SPOT, JSON.stringify(SPOT).slice(1, -1), SHOP];
/* 바깥의 답에 있지도 않은 칸을 더해 넣는다. 카드가 정해 둔 칸만 골라 담으면 어디에도 나오지 않는다 */
const plain = v => !!v && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const salt = v => (Array.isArray(v) ? v.map(salt) : plain(v) ? {...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, salt(x)])), secret: KEY, owner: MAIL, spot: SPOT} : v);
const ODD = [undefined, null, 42, '엉뚱한 글', [], {}, [null], [{}], {ok: false}, {status: '모르는 값', state: '모르는 값', items: '글', rows: [3]}];
const ERRORS = [oops('ETIMEDOUT'), oops('ECONNRESET'), oops('EACCES'), Object.assign(new Error(`거절 ${KEY} ${MAIL}`), {code: KEY}), Object.assign(new Error('429'), {status: 429}), new TypeError(`${SPOT}을 읽지 못함`), '글을 던짐', undefined];

const fixture = id => require(`./fixtures/cards/${id}.cjs`);
/* 카드 한 장만 선 앱. wrap(부르는 함수, 이름)은 바깥을 바꿔 끼우고, at은 이어서 쓸 폴더, w는 이어서 쓸 세상 */
function stand(id, {w, at = home(id.slice(0, 12)), wrap, see, wire} = {}) {
  const f = fixture(id);
  if (!w) { w = world(); w.stages = [...STAGES]; w.did = []; w.see = structuredClone(see ?? f.worlds?.[f.base].see); }
  const io = Object.fromEntries(Object.entries(f.io?.(w) ?? {}).map(([name, fn]) => [name, async (...a) => (wrap ?? w.wrap ?? ((fn, n) => fn))(fn, name)(...a)])), card = load(io).find(c => c.id === id);
  const {legacy, of} = card.keeps, file = memberFile(path.join(at, legacy?.root ?? (of === 'company' ? 'SolioBotWork' : 'SolioBots')), A, legacy ? '.json' : `.${id}.json`);
  if (f.saved && !fs.existsSync(file)) put(file, f.saved);
  const std = w.wire(at, [card], {shared: f.shared?.(w) ?? {}, ...wire});
  return {w, f, at, card, file, std: std.raw, look: () => std.raw.look(id), turn: () => std.raw.turn(id), press: seen => std.raw.press(id, {seen}), answer: (what, seen) => std.raw.answer(id, what, {seen}), undo: seen => std.raw.undo(id, {seen}), edit: async (name, input) => std.raw.edit(id, name, input, {seen: (await std.raw.look(id)).rev}), tick: cause => std.raw.tick(cause)};
}
const seenOf = (card, f) => (f.need ? {need: f.need.word} : !f.ok && !f.items.length ? {stop: f.why.key} : Object.fromEntries(f.items.map(i => [i.key, i.why && !i.call ? i.why.key : [i.state === 'blind' ? null : i.call, card.kind?.(i.value) ?? null, i.button]])));
const keysOf = f => f.items.map(i => i.key).sort(), byKey = (f, key) => f.items.find(i => i.key === key);
/* 화면에 나가도 되는 말인가 */
const bad = s => (typeof s !== 'string' || !s.trim() ? '빈 말' : /[·—–_`]/.test(s) ? '쓰지 않는 부호' : /undefined|null|NaN|\[object|Error/.test(s) ? '코드의 말' : /[A-Z]:\\|\/Users\/|@\w/.test(s) ? '자리나 메일' : LEAKS.some(l => s.includes(l)) ? '새면 안 되는 글' : null);
function speaks(f, where) {
  assert.ok(FACES.includes(f.state), `${where}: 얼굴 ${f.state}`);
  assert.equal(f.ok, f.state !== 'stopped', where);
  if (f.why) { assert.equal(bad(f.why.say), null, `${where}: ${f.why.say}`); assert.ok(f.why.button || f.why.waits, `${where}: 멈췄는데 누르실 것도 기다릴 것도 없음`); }
  for (const s of [f.note, f.need?.say, f.need?.word]) if (s) assert.equal(bad(s), null, `${where}: ${s}`);
  const titles = f.items.filter(i => i.needs).map(i => i.say.title);
  assert.equal(new Set(titles).size, titles.length, `${where}: 부르는 건의 제목이 겹침 ${titles}`);
  for (const i of f.items) {
    const at = `${where}, ${i.key}`; assert.doesNotMatch(i.key, /[@\\/]|[A-Z]:/, `${at}: 건의 이름에 메일이나 자리`);
    if (!i.say) continue;
    for (const s of [i.say.title, ...(i.say.line === null ? [] : [i.say.line]), ...i.say.rows.flat(), ...(i.button === null ? [] : [i.button])]) assert.equal(bad(s), null, `${at}: ${s}`);
    assert.ok([...i.say.title].length <= 60, `${at}: 제목이 ${[...i.say.title].length}자`); assert.ok([...(i.say.line ?? '')].length <= 220, `${at}: 한 줄이 ${[...i.say.line ?? ''].length}자`); assert.ok([...(i.button ?? '')].length <= 14, `${at}: 단추 ${i.button}`);
    if (i.needs) assert.ok(i.button || i.why?.button, `${at}: 오늘에 서는데 누르실 것이 없음`);
  }
  return f;
}
const clean = (s, where, text = '') => { for (const [name, body] of [['얼굴', text], ['기록', JSON.stringify(s.w.log.map(lineOf))], ['파일', fs.existsSync(s.at) ? fs.readdirSync(s.at, {recursive: true}).filter(n => /\.json$/.test(String(n))).map(n => fs.readFileSync(path.join(s.at, String(n)), 'utf8')).join() : '']]) for (const l of LEAKS) assert.ok(!body.includes(l), `${where}: ${name}에 ${l.slice(0, 12)}`); };

test('카드마다 견본이 있고, 이름이 목록과 같으며, 파일을 멈추고 읽거나 시계와 바깥을 직접 부르지 않는다', () => {
  const failed = [], cards = load(new Proxy({}, {get: () => async () => {}}), (id, e) => failed.push(id + ' ' + e.message));
  assert.deepEqual(failed.filter(f => ids.includes(f.split(' ')[0])), []); assert.deepEqual(cards.map(c => c.id).filter(id => ids.includes(id)), ids); assert.ok(ids.length, '그런 카드가 없음');
  for (const id of ids) {
    const text = fs.readFileSync(path.join(__dirname, '../src/cards', id + '.cjs'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(text, /\w+Sync\(|require\('(?:electron|(?:node:)?(?:fs|fs\/promises|child_process|https?|net))'\)|Date\.now\(\)|new Date\(\)|Math\.random/, id);
    assert.ok(fixture(id), id);
  }
});

for (const id of ids) describe('카드 ' + id, {concurrency: 6}, () => {
  const f = fixture(id), {card} = stand(id), checks = !!card.calls, prepares = !!card.prepare, outside = prepares && (typeof card.outside === 'string' ? card.outside : card.outside?.make);

  test('처음 열면 비어 있고, 로그인이 없으면 로그인을, 계정이 바뀌면 앞 계정의 것을 하나도 보이지 않는다', async () => {
    const s = stand(id); if (f.saved) fs.rmSync(s.file);
    assert.equal(speaks(await s.look(), '처음').items.length, 0);
    if (f.saved) put(s.file, f.saved);
    const a = prepares ? speaks(await s.turn(), '점검') : await s.look();
    s.w.user = null; s.std.accountChanged(); const out = speaks(await s.look(), '로그인 없음'); assert.deepEqual([out.why.key, out.items.length, out.mine], ['SIGN_IN', 0, null]);
    s.w.user = B; s.w.gen++; s.std.accountChanged(); const b = speaks(await s.look(), '다른 계정'); assert.deepEqual([b.items.length, b.at, b.left], [0, null, 0]); assert.notDeepEqual(b.mine, f.saved ? a.mine : undefined);
    s.w.user = A; s.w.gen++; s.std.accountChanged(); const back = await s.look(); assert.deepEqual([keysOf(back), back.mine], [keysOf(a), a.mine]);
  });

  if (prepares) {
    test('견본마다 부르는 정도와 종류와 단추가 맞고, 화면에 나가도 되는 말만 한다', async () => {
      assert.ok(f.worlds[f.base], 'base');
      for (const [name, {see, want}] of Object.entries(f.worlds)) {
        const s = stand(id, {see}), got = speaks(await s.turn(), name);
        assert.deepEqual(seenOf(s.card, got), want, name);
        clean(s, name, JSON.stringify({...got, mine: null}));
      }
    });
    test('바깥의 답과 오류에 열쇠와 메일과 자리가 섞여 와도 화면, 파일, 기록 어디에도 남지 않는다', async () => {
      for (const [name, {see, want}] of Object.entries(f.worlds)) {
        const s = stand(id, {see, wrap: fn => async (...a) => salt(await fn(...a))}), got = speaks(await s.turn(), name);
        assert.deepEqual(seenOf(s.card, got), want, name + '에 모르는 칸이 섞임'); clean(s, name, JSON.stringify({...got, mine: null}));
      }
      for (const error of ERRORS) { const s = stand(id, {wrap: () => async () => { throw error; }}), got = speaks(await s.turn(), String(error)); clean(s, String(error).slice(0, 20), JSON.stringify({...got, mine: null})); }
    });
    test('바깥이 던지거나 엉뚱한 답을 해도 무너지지 않고 앞서 본 것을 지키며, 제대로 답하면 그대로 돌아온다', async () => {
      const names = Object.keys(f.io?.(world()) ?? {});
      for (const name of names) for (const odd of [...ERRORS.map(error => ({error})), ...ODD.map(value => ({value}))]) {
        const s = stand(id), was = await s.turn(), where = `${name}이 ${odd.error ? String(odd.error).slice(0, 20) : JSON.stringify(odd.value)}`;
        s.w.wrap = (fn, n) => (n !== name ? fn : async () => { if ('error' in odd) throw odd.error; return odd.value; });
        s.w.t += HOUR; const got = speaks(await s.turn(), where); clean(s, where, JSON.stringify({...got, mine: null}));
        if ('error' in odd && checks) for (const i of was.items.filter(x => x.call)) assert.deepEqual(byKey(got, i.key)?.value, i.value, `${where}: 부르던 건이 말없이 사라짐`);
        s.w.wrap = null; s.w.t += HOUR; assert.deepEqual(seenOf(s.card, await s.turn()), f.worlds[f.base].want, where + ', 그 뒤');
      }
    });
    if (outside) test('인터넷이 끊기거나 카페 와이파이의 로그인 화면이면 인터넷 탓이라 하고, 앞서 본 것을 지키며, 이어지면 저절로 다시 한다', async () => {
      for (const net of ['off', 'portal']) {
        const s = stand(id), was = await s.turn(); s.w.net = net; const see = s.w.see; s.w.see = structuredClone(f.lost); s.w.t += HOUR;
        const got = speaks(await s.turn(), net); assert.equal(got.why?.key, 'OFFLINE', net); assert.deepEqual(got.items.map(i => i.value), was.items.map(i => i.value));
        s.w.net = 'ok'; s.w.see = see; s.w.t += 2 * MIN; await s.tick(); assert.deepEqual(seenOf(s.card, await s.look()), f.worlds[f.base].want);
      }
      const s = stand(id); await s.turn(); s.w.see = structuredClone(f.lost); s.w.t += HOUR; const got = speaks(await s.turn(), '인터넷은 되는데 그곳만 답이 없음'); assert.notEqual(got.why?.key, 'OFFLINE');
    });
    test('시각만 하루 넘게 흘러도 건의 표와 제목이 그대로다. 보시던 화면에서 누르신 것이 막히지 않는다', async () => {
      const s = stand(id), a = await s.turn(); s.w.t += 25 * HOUR; const b = await s.turn();
      assert.deepEqual(b.items.map(i => [i.key, i.mark, i.say.title]), a.items.map(i => [i.key, i.mark, i.say.title]));
    });
    if (Object.keys(f.presses ?? {}).length) test('단추는 정해 둔 일 하나만 하고, 두 번 누르셔도 한 번이며, 옛 화면에서 누르신 것은 하지 않는다', async () => {
      const first = await stand(id).turn(); assert.deepEqual(first.items.filter(i => i.button).map(i => i.key).sort(), Object.keys(f.presses).sort(), 'base에서 누르실 수 있는 건');
      for (const [key, want] of Object.entries(f.presses)) {
        const s = stand(id), i = byKey(await s.turn(), key), [x, y] = await Promise.all([s.press(i.mark), s.press(i.mark)]);
        assert.ok(x.ok && y.ok, `${key}: ${x.why?.say}`); speaks(x, key); assert.deepEqual(plain(want) ? [x.open, s.w.did.length] : s.w.did, plain(want) ? [want, 0] : want, key);
        const n = s.w.did.length, z = await s.press('0'.repeat(20)); assert.equal(z.why.key, 'CHANGED'); assert.equal(s.w.did.length, n, key);
      }
    });
    if (checks) test('한 건만 다시 봐도 나머지 건의 값과 본 때와 넘기신 것이 그대로다', async () => {
      const s = stand(id), a = await s.turn(), calls = a.items.filter(i => i.call); if (a.items.length < 2 || !calls.length) return;
      const skip = calls.at(-1), one = a.items.find(i => i !== skip); await s.answer('skip', skip.mark); s.w.t += 7 * MIN; await s.answer('retry', one.mark); await s.std.idle();
      const b = speaks(await s.look(), '한 건만'); assert.equal(b.at, a.at); assert.equal(byKey(b, one.key).at, s.w.t, '다시 본 건');
      for (const i of b.items.filter(x => x.key !== one.key)) { assert.deepEqual(i.value, byKey(a, i.key).value, i.key); assert.ok([a.at, s.w.t].includes(i.at), `${i.key}: 카드가 보는 김에 함께 본 건만 본 때가 새로워진다`); }
      assert.equal(byKey(b, skip.key).state, 'skip'); s.w.t += 7 * DAY - HOUR; assert.equal(byKey(await s.turn(), skip.key).state, 'skip', '그대로인 문제는 다시 부르지 않는다');
      assert.equal((await s.undo(skip.mark)).items.find(i => i.key === skip.key).state, 'ready');
    });
    test('준비하다 앱이 꺼지면 켜자마자 앞서 본 것이 보이고 다시 이어진다. 두 번 부르셔도 한 번만 본다', async () => {
      const s = stand(id), was = await s.turn(), me = mortal(s.w), hold = gate(); let calls = 0; s.w.t += HOUR;
      const dying = stand(id, {w: s.w, at: s.at, wire: {io: me.io}, wrap: fn => async (...a) => { calls++; await hold.wait; return fn(...a); }}); void dying.turn(); void dying.turn();
      for (let n = 0; n < 200 && !calls; n++) await new Promise(r => setTimeout(r, 5));
      const n = calls; assert.ok(n, '바깥을 부르지 않는 카드'); me.kill(); hold.open();
      const back = stand(id, {w: s.w, at: s.at}), f1 = speaks(await back.look(), '다시 켬'); assert.deepEqual(f1.items.map(i => [i.key, i.value]), was.items.map(i => [i.key, i.value]));
      assert.deepEqual(seenOf(back.card, await back.turn()), f.worlds[f.base].want);
    });
    test('쉬게 하신 동안에는 그때도 보기로 적어 둔 것만 본다', async () => {
      const s = stand(id); await s.turn(); s.w.lv = 0; const off = Array.isArray(card.when) ? [] : card.when.off ?? [], did = [];
      for (const cause of ['clock', 'open']) { s.w.t += 2 * DAY; did.push(...await s.tick(cause)); }
      assert.equal(did.length > 0, off.some(w => !partsOf(w).event), String(off)); assert.equal((await s.look()).rest, allWhen(card).length > 0);
    });
    test('PC의 시계가 거꾸로 가거나 해가 바뀌어도 무너지지 않는다', async () => { const s = stand(id); await s.turn(); for (const d of [-3 * DAY, 400 * DAY, 8 * DAY]) { s.w.t += d; assert.deepEqual(seenOf(s.card, speaks(await s.turn(), String(d))), f.worlds[f.base].want); } });
  }

  test('저장 파일이 깨지거나, 더 새 판의 것이거나, 남은 공간이 없어도 잃지 않고 말한다', async () => {
    const s = stand(id); if (f.edits?.[0]) await s.edit(f.edits[0][0], f.edits[0][1]);
    const was = prepares ? await s.turn() : await s.look(), mine = was.mine; assert.ok(fs.existsSync(s.file));
    cut(s.file); const a = speaks(await s.look(), '원본이 깨짐'); assert.equal(a.ok, true, a.why?.say); if (card.edits) assert.deepEqual(a.mine, mine);
    if (prepares) assert.deepEqual(seenOf(s.card, await s.turn()), seenOf(s.card, was));
    s.w.full = true; s.w.t += 2 * HOUR; const d = prepares ? await s.turn() : await s.edit(...f.edits.at(-1)); assert.equal(speaks(d, '공간 없음').why?.key, 'DISK'); s.w.full = false;
    const raw = readJson(s.file), text = JSON.stringify({...raw, _std: {...raw._std, v: 99}}); fs.writeFileSync(s.file, text); assert.equal(speaks(await s.look(), '더 새 판').why.key, 'NEWER'); if (prepares) await s.turn(); assert.equal(fs.readFileSync(s.file, 'utf8'), text, '더 새 판의 자료를 건드림');
  });
  test('파일에 이상한 것이 들어 있어도 열리고, 이상한 말을 하지 않는다', async () => {
    for (const odd of [{}, [], 3, {items: 3}, {items: [3, null, {id: 'x'}]}, {_std: 3}, {_std: {v: 1, s: 1, made: {items: 3}}}, {bots: {guard: 3}}]) { const s = stand(id); put(s.file, odd); speaks(await s.look(), JSON.stringify(odd)); speaks(await s.turn(), JSON.stringify(odd)); }
  });

  if (f.edits) test('적으신 것은 그대로 남고, 잘못 적으신 것은 말씀드리고 아무것도 바꾸지 않으며, 방금 적으신 것은 되돌아온다', async () => {
    for (const [name, input, ok] of f.edits) {
      const s = stand(id), was = await s.look(), a = await s.edit(name, input); assert.ok(a.ok, a.why?.say); assert.ok(ok((await stand(id, {w: s.w, at: s.at}).look()).mine), name);
      const again = await s.std.edit(id, name, input, {seen: was.rev}); assert.deepEqual([again.ok, again.rev], [true, a.rev], '같은 화면에서 두 번');
      if (a.back) { const b = await s.std.undo(id, {seen: a.rev}); assert.deepEqual(b.mine, was.mine, name); }
    }
    for (const [name, input] of f.badEdits ?? []) { const s = stand(id), was = await s.look(), a = speaks(await s.edit(name, input), JSON.stringify(input)); assert.equal(a.why?.key, 'BAD_VALUE', JSON.stringify(input)); assert.deepEqual((await s.look()).mine, was.mine); clean(s, name); }
  });
  test('까닭과 때가 약속한 것이다', () => {
    for (const key of card.stops) assert.ok(WHY[key], key);
    for (const w of prepares ? allWhen(card) : []) { const {event} = partsOf(w); if (event) assert.ok(['accounts', 'keys', 'update', 'backup'].includes(event), w); }
    if (outside) assert.ok(f.lost, '바깥에 닿지 않을 때의 모습(lost)이 견본에 없음');
  });
});
