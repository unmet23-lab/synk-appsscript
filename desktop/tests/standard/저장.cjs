'use strict';
/* 솔리오 표준의 남기는 자리 시험. 파일이 깨지고, 사라지고, 바뀌고, 막히고, 쓰다 꺼지는 자리를 하나씩 만든다 */
const fs = require('node:fs'), path = require('node:path');
const {A, B, MIN, HOUR, home, wait, until, oops, world, mortal, fileOf, twinOf, brokenOf, cut, readJson, put, ko, marks, on, stateOf, office, writer, memberFile} = require('./세상.cjs');
const {plainCard, replyCard, book, slips, watchCard, CK} = require('./본보기카드.cjs');

/* 주소를 적어 두고 점검하는 카드. 꼴이 틀린 줄은 따로 둔다 */
const ID = 'addr-book', bookCard = (w, more) => watchCard(w, {id: ID, name: '주소록', reads: [], edits: {add: (d, v) => ({...d, list: [...d.list, v]}), drop: (d, v) => ({...d, list: d.list.filter(x => x !== v)})},
  keeps: {v: 1, vOf: d => d.version ?? 1, empty: () => ({version: 1, list: []}), good(d) { if (!Array.isArray(d.list)) return null; const list = d.list.filter(x => typeof x === 'string'); return {data: {...d, list}, aside: d.list.filter(x => typeof x !== 'string')}; }}, ...more});
const open = (u, w, more, wire) => w.wire(u, [bookCard(w, more)], wire), list = f => f.mine?.list.join() ?? null, bytes = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const filled = async (u, w, more) => { const s = open(u, w, more); await s.edit(ID, 'add', '하나'); await s.edit(ID, 'add', '둘'); return s; };
/* 임시 파일을 여는 순간을 엿본다. twin은 짝의 임시 파일인가 */
const spy = (io, hook) => ({...io, open: async (...a) => { const name = String(a[0]), h = await io.open(...a); if (name.endsWith('.tmp')) { const v = await hook(name.includes('.copy.json'), h, name); if (v) return v; } return h; }});

const STORE = {
  async '짝을 쓰고 본래 파일을 쓰기 전에 PC가 꺼짐'() {
    const w = world(), u = home('t1'); await filled(u, w); const life = mortal(w), io = spy(life.io, twin => { if (!twin) { life.kill(); return new Promise(() => {}); } }), s = open(u, w, {}, {io}); void s.edit(ID, 'add', '셋'); await until(() => life.dead); await wait(20);
    const ahead = readJson(twinOf(u, ID)).list.length, f = await open(u, w).look(ID), twin = readJson(twinOf(u, ID)).list.length; cut(fileOf(u, ID)); const g = await open(u, w).look(ID);
    return ['무엇이 저장된 것인지는 본래 파일이 정하고, 앞서 나간 짝은 켤 때 맞춰 둠', ahead === 3 && list(f) === '하나,둘' && f.note === null && twin === 2 && list(g) === '하나,둘'];
  },
  async '짝을 쓰지 못하면 본래 파일도 쓰지 않음'() {
    const w = world(), u = home('t2'), s = await filled(u, w), before = bytes(fileOf(u, ID)); const s2 = open(u, w, {}, {io: spy(w.io, (twin, h) => { if (twin) h.writeFile = async () => { throw oops('ENOSPC'); }; })}), x = await s2.edit(ID, 'add', '셋'), f = await s.look(ID);
    return [ko(x), x.why?.key === 'DISK' && list(x) === '하나,둘' && bytes(fileOf(u, ID)) === before && list(f) === '하나,둘'];
  },
  async '처음 적으실 때 본래 파일을 쓰지 못함'() {
    const w = world(), u = home('t2b'); let full = true; const io = spy(w.io, (twin, h) => { if (!twin && full) h.writeFile = async () => { throw oops('ENOSPC'); }; }), s = open(u, w, {}, {io}), x = await s.edit(ID, 'add', '하나'), f = await open(u, w).look(ID), left = fs.existsSync(twinOf(u, ID)); full = false; const y = await s.edit(ID, 'add', '하나');
    const v = home('t2c'); let stuck = true; const s2 = open(v, w, {}, {io: spy(w.io, (twin, h) => { if (twin && stuck) h.writeFile = async () => { throw oops('ENOSPC'); }; })}), z = await s2.edit(ID, 'add', '하나'), bare = !fs.existsSync(twinOf(v, ID)); stuck = false; await s2.look(ID);
    return [`${ko(x)} 저장하지 못했다고 말씀드린 것이 나중에 짝에서 되살아나지 않음. 짝만 못 썼으면 저장된 것이고, 다음에 볼 때 짝을 맞춤`, x.why?.key === 'DISK' && list(f) === '' && f.note === null && !left && y.ok && readJson(twinOf(u, ID)).list.join() === '하나' && z.ok && list(z) === '하나' && bare && readJson(twinOf(v, ID)).list.join() === '하나'];
  },
  async '본래 파일이 깨짐'() {
    const w = world(), u = home('t3'); await filled(u, w); cut(fileOf(u, ID)); const torn = bytes(fileOf(u, ID)), s = open(u, w), f = await s.look(ID), kept = brokenOf(u, ID), g = await s.answer(ID, 'seen'), l = w.log.find(x => x.raw === 'RESTORED');
    return [f.note, f.ok && list(f) === '하나,둘' && /되살렸/.test(f.note) && kept.length === 1 && bytes(path.join(u, 'SolioBots', kept[0])) === torn && g.note === null && l?.step === '읽기' && (await s.edit(ID, 'add', '셋')).ok];
  },
  async '본래 파일이 사라짐'() {
    const w = world(), u = home('t4'); await filled(u, w); fs.rmSync(fileOf(u, ID)); const f = await open(u, w).look(ID);
    return [f.note, list(f) === '하나,둘' && fs.existsSync(fileOf(u, ID)) && !brokenOf(u, ID).length && w.log.some(x => x.raw === 'RESTORED_MISSING')];
  },
  async '되살린 뒤에는 옛 점검 결과에 머물지 않음'() {
    const w = world(), u = home('t4b'), more = {when: ['daily 23:00']}, s = open(u, w, more); await s.edit(ID, 'add', '하나'); w.finds = {a: 0, b: 1}; const e = await s.turn(ID); await s.answer(ID, 'skip', {seen: on(e, 'b').mark}); w.t += 10 * MIN; w.finds = {a: 2, b: 1}; await s.turn(ID); w.t += 10 * MIN; w.finds = {a: 0, b: 1}; const f = await s.turn(ID); cut(fileOf(u, ID));
    const s2 = open(u, w, more), g = await s2.look(ID); w.t += MIN; w.finds = {a: 1, b: 1}; const did = await s2.tick(), h = await s2.look(ID);
    return ['짝으로 되살리면 정해 둔 때를 기다리지 않고 바로 다시 점검함', stateOf(f, 'a') === 'fine' && stateOf(g, 'a') === 'fine' && did.join() === ID && stateOf(h, 'a') === 'ready' && stateOf(h, 'b') === 'skip' && list(h) === '하나'];
  },
  async '문제를 찾은 뒤 본래 파일이 깨지고 인터넷도 끊김'() {
    const w = world(), u = home('t4c'), more = {when: ['daily 23:00'], outside: '내 사이트'}, s = open(u, w, more); await s.edit(ID, 'add', '하나'); w.finds = {a: 0, b: 0}; await s.turn(ID); w.t += 10 * MIN; w.finds = {a: 2, b: 0}; const f = await s.turn(ID); w.t += 10 * MIN; w.finds = {a: 1, b: 0}; await s.turn(ID); cut(fileOf(u, ID));
    w.net = 'off'; const s2 = open(u, w, more), g = await s2.look(ID); w.t += MIN; await s2.tick(); const h = await s2.look(ID);
    return ['앞서 찾은 문제는 짝에도 있어 다시 보지 못하는 동안에도 그대로 섬', stateOf(f, 'a') === 'ready' && [g, h].every(v => stateOf(v, 'a') === 'ready' && on(v, 'a').value.call === 1) && h.why?.key === 'OFFLINE'];
  },
  async '풀린 문제가 짝에서 되살아나지 않음'() {
    const w = world(), u = home('t4d'), more = {when: ['daily 23:00']}, s = open(u, w, more); await s.edit(ID, 'add', '하나'); for (const a of [0, 2, 0]) { w.finds = {a, b: 1}; w.t += 10 * MIN; await s.turn(ID); } cut(fileOf(u, ID)); w.lv = 0; const f = await open(u, w, more).look(ID);
    return ['쉬는 중에 짝으로 되살려도 이미 풀린 것은 서지 않음', /되살렸/.test(f.note) && f.rest && stateOf(f, 'a') === 'fine' && stateOf(f, 'b') === 'ready' && f.left === 1];
  },
  async '보지 못한 까닭도 짝에 적음'() {
    const more = {when: ['daily 23:00'], stops: ['RECONNECT', 'SLOW', 'OFFLINE']}, got = [];
    for (const [was, now] of [[0, 'RECONNECT'], [0, 'SLOW'], [2, 'SLOW']]) {
      const w = world(), u = home('t4e'), s = open(u, w, more), show = f => { const i = on(f, 'a'); return [i?.state, i?.why?.key, f.left].join(' '); }; await s.edit(ID, 'add', '하나'); w.finds = {a: was}; await s.turn(ID); w.finds = {a: now}; w.t += 10 * MIN; const f = await s.turn(ID); cut(fileOf(u, ID)); w.lv = 0; const g = await open(u, w, more).look(ID); got.push([show(f), show(g)]);
    }
    return [`되살려도 괜찮다고 하지 않음: ${got.map(x => x[1]).join(', ')}`, got.every(([a, b]) => a === b) && got.map(x => x[0]).join() === 'stopped RECONNECT 1,stopped SLOW 0,ready SLOW 1'];
  },
  async '시작 전이 된 것도 짝에 적음'() {
    const got = []; for (const jam of [false, true]) { // 짝을 잠깐 쓰지 못했어도, 다음에 볼 때 맞춘다
      const w = world(), u = home('t4h'), stuck = {on: false}; let need = null; const more = {when: ['daily 23:00'], prepare: async () => (need ? {need} : [{key: 'a', value: {call: 0}}])}, s = open(u, w, more, {io: spy(w.io, (twin, h) => { if (twin && stuck.on) h.writeFile = async () => { throw oops('ENOSPC'); }; })}); await s.edit(ID, 'add', '하나'); await s.turn(ID);
      stuck.on = jam; need = {say: '구글 연결', do: '연결하기', word: '연결 전'}; w.t += MIN; await s.turn(ID); stuck.on = false; await s.look(ID); w.t += 2 * MIN; await s.look(ID); w.lv = 0; cut(fileOf(u, ID)); const f = await open(u, w, more).look(ID); got.push(`${f.state} ${f.need?.word}`);
    }
    return [`되살려도 괜찮다고 하지 않음: ${got.join(' / ')}`, got.every(x => x === 'first 연결 전')];
  },
  async '볼 수 없게 된 것도 짝에 적음'() {
    const w = world(), u = home('t4g'), more = {when: ['daily 23:00']}, s = open(u, w, more), show = f => ['a', 'b'].map(k => on(f, k)?.state).join(' '); await s.edit(ID, 'add', '하나'); w.finds = {a: 0, b: null}; await s.turn(ID); const got = [];
    for (const finds of [{a: null, b: null}, {a: null, b: 0}]) { w.finds = finds; w.t += 10 * MIN; const f = await s.turn(ID); put(u + '/keep.json', readJson(fileOf(u, ID))); cut(fileOf(u, ID)); const g = await open(u, w, more).look(ID); got.push([show(f), show(g)]); put(fileOf(u, ID), readJson(u + '/keep.json')); }
    return [`괜찮던 것이 볼 수 없게 되었으면 되살려도 괜찮다고 하지 않고, 다시 보이면 그것도 적음(${got.map(x => x[1]).join(', ')})`, got.every(([a, b]) => a === b) && got.map(x => x[0]).join() === 'blind blind,blind fine'];
  },
  async '짝을 잠깐 읽지 못한 사이 찾은 문제'() {
    const w = world(), u = home('t4f'), more = {when: ['daily 23:00'], outside: '내 사이트'}; { const s = open(u, w, more); await s.edit(ID, 'add', '하나'); w.finds = {a: 0}; await s.turn(ID); }
    let held = true; const s = open(u, w, more, {io: {...w.io, open: async (...a) => { if (held && a[0] === twinOf(u, ID)) throw oops('EBUSY'); return w.io.open(...a); }}}); await s.look(ID); w.finds = {a: 2}; w.t += 10 * MIN; const f = await s.turn(ID); held = false; w.t += 2 * MIN; await s.look(ID); cut(fileOf(u, ID)); w.net = 'off'; const g = await open(u, w, more).look(ID);
    return ['읽히는 대로 짝을 맞춰 두어, 그 뒤에 본래 파일이 깨져도 남음', stateOf(f, 'a') === 'ready' && /되살렸/.test(g.note) && stateOf(g, 'a') === 'ready' && on(g, 'a').value.call === 2 && !brokenOf(u, ID).some(n => bytes(path.join(u, 'SolioBots', n)) === bytes(twinOf(u, ID)))];
  },
  async '켜 둔 채 본래 파일이 깨지거나 사라짐'() {
    const w = world(), u = home('t5'), s = await filled(u, w); cut(fileOf(u, ID)); const f = await s.look(ID); fs.rmSync(fileOf(u, ID)); const g = await s.look(ID), x = await s.edit(ID, 'add', '셋');
    return ['다시 켜지 않아도 그 자리에서 되살림', list(f) === '하나,둘' && list(g) === '하나,둘' && x.ok && list(x) === '하나,둘,셋'];
  },
  async '두 벌이 모두 깨짐'() {
    const w = world(), u = home('t6'); await filled(u, w); cut(fileOf(u, ID)); cut(twinOf(u, ID)); const s = open(u, w), dead = await s.look(ID), x = await s.edit(ID, 'add', '셋', {seen: 0}), still = brokenOf(u, ID).length, re = await s.answer(ID, 'restart'), ok = await s.edit(ID, 'add', '셋');
    return [`${ko(dead)} 누르시기 전에는 아무것도 건드리지 않음`, dead.why?.key === 'BROKEN' && dead.why.button === '새로 시작' && x.why?.key === 'BROKEN' && still === 0 && re.state === 'first' && list(ok) === '셋' && brokenOf(u, ID).length === 2];
  },
  async '본래 파일이 사라지고 남은 짝도 깨짐'() {
    const w = world(), u = home('t6b'); await filled(u, w); fs.rmSync(fileOf(u, ID)); cut(twinOf(u, ID)); const torn = bytes(twinOf(u, ID)), s = open(u, w), f = await s.look(ID), x = await s.edit(ID, 'add', '셋', {seen: 0}), same = bytes(twinOf(u, ID)) === torn, re = await s.answer(ID, 'restart'), ok = await s.edit(ID, 'add', '셋'), kept = brokenOf(u, ID);
    return [`${ko(f)} 처음 쓰시는 것으로 보고 덮지 않음`, f.why?.key === 'BROKEN' && x.why?.key === 'BROKEN' && same && re.state === 'first' && list(ok) === '셋' && kept.length === 1 && bytes(path.join(u, 'SolioBots', kept[0])) === torn];
  },
  async '짝이 먼저 깨지고, 한참 뒤 본래 파일이 깨짐'() {
    const w = world(), u = home('t7'); await filled(u, w); cut(twinOf(u, ID)); await open(u, w).look(ID); cut(fileOf(u, ID)); const f = await open(u, w).look(ID);
    return ['켤 때 짝을 고쳐 두어 나중에 되살아남', f.ok && list(f) === '하나,둘'];
  },
  async '짝이 깨졌으면 베껴 둔 뒤에 고침'() {
    const w = world(), u = home('t7b'); await filled(u, w); cut(twinOf(u, ID)); const torn = bytes(twinOf(u, ID)); let stuck = true; const s = open(u, w, {}, {io: {...w.io, copyFile: async (...a) => { if (stuck) throw oops('EBUSY'); return w.io.copyFile(...a); }}}), f = await s.look(ID); stuck = false; await s.look(ID); const early = bytes(twinOf(u, ID)) === torn; w.t += 2 * MIN; await s.look(ID); const kept = brokenOf(u, ID);
    return ['베끼지 못하면 건드리지 않고, 잠시 뒤 다시 함', list(f) === '하나,둘' && f.note === null && early && readJson(twinOf(u, ID)).list.join() === '하나,둘' && kept.length === 1 && bytes(path.join(u, 'SolioBots', kept[0])) === torn];
  },
  async '깨진 짝을 고치지 못하는 동안 같은 것을 거듭 베끼지 않음'() {
    const w = world(), u = home('t7c'); await filled(u, w); cut(twinOf(u, ID)); let stuck = true; const s = open(u, w, {}, {io: {...w.io, renameSync: (...a) => { if (stuck && String(a[1]).includes('.copy.json')) throw oops('EPERM'); return fs.renameSync(...a); }}}); for (let i = 0; i < 4; i++) { await s.look(ID); w.t += 2 * MIN; }
    const n = brokenOf(u, ID).length, tries = []; for (let i = 0; i < 3; i++) tries.push((await s.edit(ID, 'add', '셋')).why?.key); const m = brokenOf(u, ID).length; stuck = false; const x = await s.edit(ID, 'add', '셋');
    return [`베낀 것 ${n}개, 적기가 세 번 막힌 뒤에도 ${m}개. 풀리면 두 벌이 다시 같음`, n === 1 && m === 1 && tries.join() === 'LOCKED,LOCKED,LOCKED' && x.ok && brokenOf(u, ID).length === 1 && readJson(twinOf(u, ID)).list.length === 3];
  },
  async '짝을 맞추는 바로 그 순간 짝이 바뀜'() {
    const got = [];
    for (const at of ['쓰기 전에', '쓰는 사이에']) { // 되살리신 짝은 더 새 판의 솔리오가 적은 것이다
      const w = world(), u = home('t7d'); await filled(u, w); const raw = readJson(twinOf(u, ID)); raw._std.v = 7; const good = JSON.stringify(raw); put(twinOf(u, ID), {version: 1, list: ['하나']}); let once = true; const swap = () => { if (once) { once = false; fs.writeFileSync(twinOf(u, ID), good); } }, io = at === '쓰기 전에' ? {...w.io, mkdir: async (...a) => { swap(); return w.io.mkdir(...a); }} : spy(w.io, twin => { if (twin) swap(); }), s = open(u, w, {}, {io}), f = await s.look(ID), kept = bytes(twinOf(u, ID)) === good, g = await s.look(ID);
      got.push([!once, list(f), list(g), kept, bytes(twinOf(u, ID)) === good, w.log.some(l => l.raw === 'NO_TWIN' || l.why === 'OURS'), (await s.edit(ID, 'add', '셋')).ok].join(' '));
    }
    return ['새로 온 것을 덮지 않고 바로 다시 봄. 솔리오 쪽 문제로 적지 않음', got.every(x => x === 'true 하나,둘 하나,둘 true true false true')];
  },
  async '점검이 찾은 문제를 적는데 짝만 쓰지 못함'() {
    const w = world(), u = home('t7e'), more = {when: ['daily 23:00']}, stuck = {on: false}, s = open(u, w, more, {io: spy(w.io, (twin, h) => { if (twin && stuck.on) h.writeFile = async () => { throw oops('ENOSPC'); }; })}); await s.edit(ID, 'add', '하나'); w.finds = {a: 0}; await s.turn(ID);
    stuck.on = true; w.finds = {a: 2}; w.t += 10 * MIN; const f = await s.turn(ID), callIn = p => readJson(p)._std.made?.items[0].value.call ?? '없음', main = callIn(fileOf(u, ID)), twin = callIn(twinOf(u, ID)); stuck.on = false; await s.look(ID); w.t += 2 * MIN; await s.look(ID);
    return [`${f.why?.say ?? '찾은 문제를 바로 말씀드리고'}, 짝은 되는 대로 맞춤`, f.ok && stateOf(f, 'a') === 'ready' && main === 2 && twin === '없음' && callIn(twinOf(u, ID)) === 2];
  },
  async '짝을 만들지 못했으면 잠시 뒤 다시 만듦'() {
    const w = world(), u = home('t12d'); put(fileOf(u, ID), {version: 1, list: ['하나', '둘']}); let full = true; const s = open(u, w, {when: ['daily 23:00']}, {io: spy(w.io, (twin, h) => { if (twin && full) h.writeFile = async () => { throw oops('ENOSPC'); }; })}), f = await s.look(ID), told = w.told.length; for (let i = 0; i < 3; i++) { w.t += 2 * MIN; await s.look(ID); }
    const bare = !fs.existsSync(twinOf(u, ID)), lines = w.log.filter(l => l.raw === 'NO_TWIN'), quiet = w.told.length === told; full = false; await s.look(ID); const early = fs.existsSync(twinOf(u, ID)); w.t += 2 * MIN; await s.look(ID); const twin = readJson(twinOf(u, ID)).list.join(); cut(fileOf(u, ID)); const g = await s.look(ID);
    return [`기록에는 한 줄(${lines.map(l => l.why)}). 화면을 흔들지 않음`, list(f) === '하나,둘' && f.note === null && bare && lines.length === 1 && lines[0].why === 'DISK' && quiet && !early && twin === '하나,둘' && list(g) === '하나,둘' && /되살렸/.test(g.note)];
  },
  async '짝을 만들지 못했는데 앞서 있던 PC 시계가 맞춰짐'() {
    const w = world(), u = home('t12e'); w.t += 3 * 24 * HOUR; put(fileOf(u, ID), {version: 1, list: ['하나']}); let full = true; const s = open(u, w, {}, {io: spy(w.io, (twin, h) => { if (twin && full) h.writeFile = async () => { throw oops('ENOSPC'); }; })}); await s.look(ID); full = false; w.t -= 3 * 24 * HOUR; await s.look(ID);
    return ['그 날짜까지 기다리지 않고 바로 다시 만듦', readJson(twinOf(u, ID)).list.join() === '하나'];
  },
  async '켜 둔 채 짝만 바뀜'() {
    const got = [];
    for (const late of [false, true]) { // 적으시기 전에, 적는 바로 그 순간에
      const w = world(), u = home('t13c'); await filled(u, w); const raw = readJson(twinOf(u, ID)); raw._std.v = 7; const newer = JSON.stringify(raw); let once = late; const s = open(u, w, {}, {io: spy(w.io, twin => { if (twin && once) { once = false; fs.writeFileSync(twinOf(u, ID), newer); } })}); await s.look(ID); if (!late) fs.writeFileSync(twinOf(u, ID), newer);
      const x = await s.edit(ID, 'add', '셋'), kept = brokenOf(u, ID).map(n => bytes(path.join(u, 'SolioBots', n))); got.push(`${ko(x)} ${list(x)} ${kept.length === 1 && kept[0] === newer} ${readJson(twinOf(u, ID)).list.length}`);
    }
    return [`${got.join(' / ')}. 보지 못한 짝을 모르고 덮지 않음`, got.every(x => x.endsWith('하나,둘,셋 true 3'))];
  },
  async '켜 둔 채 백업을 되살리심'() {
    const w = world(), u = home('t8'), s = await filled(u, w), old = bytes(fileOf(u, ID)); await s.edit(ID, 'add', '셋'); w.finds = {a: 1}; await s.turn(ID); const f = await s.look(ID); fs.writeFileSync(fileOf(u, ID), old); // 되살린 파일은 셋을 적기 전의 것이다
    const x = await s.raw.edit(ID, 'add', '넷', {seen: f.rev}), g = await s.look(ID), y = await s.edit(ID, 'add', '넷'), twin = readJson(twinOf(u, ID)).list.join();
    return [`${ko(x)} 되살리신 것을 덮지 않음`, list(f) === '하나,둘,셋' && x.why?.key === 'CHANGED' && list(g) === '하나,둘' && g.note === null && y.ok && list(y) === '하나,둘,넷' && twin === '하나,둘,넷'];
  },
  async '켜 둔 채 짝만 되살려 놓으심'() {
    const got = []; for (const late of [false, true]) { // 보시기 전에, 적으시는 바로 그 순간에
      const w = world(), from = home('t8b'), u = home('t8c'); await filled(from, w); let once = false; const drop = () => { once = false; fs.mkdirSync(path.join(u, 'SolioBots'), {recursive: true}); fs.copyFileSync(twinOf(from, ID), twinOf(u, ID)); }, s = open(u, w, {}, {io: spy(w.io, twin => { if (!twin && once) drop(); })}), was = list(await s.look(ID)); if (late) once = true; else drop();
      const x = await s.edit(ID, 'add', '셋'), y = x.ok ? x : await s.edit(ID, 'add', '셋'); got.push(`${was === ''} ${x.why?.key ?? 'ok'} ${list(y)} ${[fileOf(u, ID), twinOf(u, ID)].map(p => readJson(p).list.length).join()}`);
    }
    return [`새 PC에 짝만 옮기셔도 그것이 자료임: ${got.join(' / ')}`, got.join('/') === 'true ok 하나,둘,셋 3,3/true CHANGED 하나,둘,셋 3,3'];
  },
  async '적는 바로 그 순간에 백업을 되살리심'() {
    const w = world(), u = home('t9'), s0 = await filled(u, w), old = bytes(fileOf(u, ID)); await s0.edit(ID, 'add', '셋'); let once = true; const io = spy(w.io, twin => { if (!twin && once) { once = false; fs.writeFileSync(fileOf(u, ID), old); } }), s = open(u, w, {}, {io}), f = await s.look(ID), x = await s.raw.edit(ID, 'add', '넷', {seen: f.rev}), g = await s.look(ID);
    once = true; w.finds = {a: 1}; const h = await s.turn(ID); // 저절로 도는 일은 새로 읽어 이어서 한다
    await s.edit(ID, 'add', '셋'); let first = true; const s3 = open(u, w, {}, {io: spy(w.io, twin => { if (twin && first) { first = false; fs.writeFileSync(fileOf(u, ID), old); } })}), f3 = await s3.look(ID), y = await s3.raw.edit(ID, 'add', '다섯', {seen: f3.rev}), g3 = await s3.look(ID); // 짝을 쓰는 사이에 되살리셨다
    return [`${ko(x)} 저절로 도는 점검은 새로 읽어 그대로 끝냄`, list(f3) === '하나,둘,셋' && y.why?.key === 'CHANGED' && list(g3) === '하나,둘' && x.why?.key === 'CHANGED' && list(g) === '하나,둘' && h.ok && h.left === 1 && list(h) === '하나,둘'];
  },
  async '백업이 반쯤 적힌 순간에 읽음'() {
    const w = world(), u = home('t10'); await filled(u, w); const whole = bytes(fileOf(u, ID)); await open(u, w).edit(ID, 'add', '셋'); fs.writeFileSync(fileOf(u, ID), whole.slice(0, 40)); let half = true;
    const f = await open(u, w, {}, {io: {...w.io, open: async (...a) => { const h = await w.io.open(...a); if (half && path.basename(String(a[0])) === path.basename(fileOf(u, ID))) { half = false; const close = h.close.bind(h); h.close = async () => { await close(); fs.writeFileSync(fileOf(u, ID), whole); }; } return h; }}}).look(ID); // 처음 읽고 난 바로 뒤에 나머지가 적힌다
    return ['깨진 것으로 보지 않고 잠깐 뒤 다시 읽어, 되살리신 것을 그대로 엶', !half && f.ok && f.note === null && list(f) === '하나,둘' && !brokenOf(u, ID).length];
  },
  async '방금 바뀐 것이 아닌 깨진 파일'() {
    const w = world(), u = home('t11'); await filled(u, w); cut(fileOf(u, ID)); const long = new Date(Date.now() - 6e4); fs.utimesSync(fileOf(u, ID), long, long); const t0 = Date.now(), f = await open(u, w, {}, {settleMs: 1500}).look(ID), ms = Date.now() - t0;
    return [`기다리지 않고 바로 되살림(${ms}ms)`, list(f) === '하나,둘' && ms < 1500];
  },
  async '옛 판의 앱이 파일을 고침'() {
    const w = world(), u = home('t12'), more = {keeps: {...bookCard(w).keeps, legacy: {root: 'SolioOldBook'}}}, F = memberFile(path.join(u, 'SolioOldBook'), A), s = await filled(u, w, more); w.finds = {a: 1}; const f = await s.turn(ID); await s.answer(ID, 'skip', {seen: on(f, 'a').mark}); const {_std, ...rest} = readJson(F); fs.writeFileSync(F, JSON.stringify({...rest, list: ['하나', '옛 앱에서 적음']})); // 옛 앱은 _std를 모른다
    const s2 = open(u, w, more), g = await s2.look(ID), twin = readJson(memberFile(path.join(u, 'SolioOldBook'), A, '.copy.json')).list.join(); cut(F); const h = await open(u, w, more).look(ID);
    return ['옛 앱에서 고친 것이 맞는 것이고, 짝도 곧바로 거기에 맞춤', !!_std && list(g) === '하나,옛 앱에서 적음' && g.state === 'first' && twin === '하나,옛 앱에서 적음' && list(h) === '하나,옛 앱에서 적음' && !fs.existsSync(path.join(u, 'SolioBots'))];
  },
  async '옛 판의 파일을 처음 엶'() {
    const w = world(), u = home('t12b'); put(fileOf(u, ID), {version: 1, list: ['하나', '둘']}); w.lv = 0; const before = bytes(fileOf(u, ID)), f = await open(u, w).look(ID), same = bytes(fileOf(u, ID)) === before; cut(fileOf(u, ID)); const g = await open(u, w).look(ID);
    return ['보기만 하셔도 짝이 생기고 옛 파일은 한 글자도 바뀌지 않음', list(f) === '하나,둘' && same && list(g) === '하나,둘' && /되살렸/.test(g.note)];
  },
  async '판 번호가 이상한 파일'() {
    const got = []; for (const version of ['2', 1.5, 'bad', 0, -1, [1]]) { const w = world(), u = home('t12c'); await filled(u, w); put(fileOf(u, ID), {version, list: []}); const f = await open(u, w).look(ID); got.push(`${JSON.stringify(version)} ${f.why?.key ?? list(f)}`); }
    return [got.join(' / '), got.every(x => x.endsWith('하나,둘'))];
  },
  async '짝만 더 새 판의 앱이 적은 것임'() {
    const w = world(), u = home('t13b'); await filled(u, w); const raw = readJson(twinOf(u, ID)); raw._std.v = 7; put(twinOf(u, ID), raw); const newer = bytes(twinOf(u, ID)), s = open(u, w), f = await s.look(ID), quiet = bytes(twinOf(u, ID)) === newer && !brokenOf(u, ID).length; w.finds = {a: 1}; for (let i = 0; i < 3; i++) { await s.turn(ID); w.t += MIN; } const calm = bytes(twinOf(u, ID)) === newer, x = await s.edit(ID, 'add', '셋'), kept = brokenOf(u, ID); await s.edit(ID, 'add', '넷'); // 사이에 점검이 여러 번 돌아도 잊지 않는다
    return ['보기만 해서는 건드리지 않고, 적으실 때는 먼저 베껴 둠', f.ok && list(f) === '하나,둘' && quiet && calm && x.ok && list(x) === '하나,둘,셋' && kept.length === 1 && bytes(path.join(u, 'SolioBots', kept[0])) === newer && brokenOf(u, ID).length === 1];
  },
  async '저절로 도는 점검은 더 새 판의 짝을 덮지 않음'() {
    const got = []; for (const old of [true, false]) { // 표준보다 먼저 쓰시던 원본의 첫 점검, 넘기신 것이 풀림
      const w = world(), u = home('t13d'), more = {when: ['daily 23:00']}, s = open(u, w, more); await s.edit(ID, 'add', '하나'); w.finds = {a: 1}; const f = await s.turn(ID); await s.answer(ID, 'skip', {seen: on(f, 'a').mark}); const raw = readJson(twinOf(u, ID)); raw._std.v = 7; put(twinOf(u, ID), raw); const newer = bytes(twinOf(u, ID));
      if (old) { const {_std, ...rest} = readJson(fileOf(u, ID)); put(fileOf(u, ID), rest); } w.finds = {a: 0}; w.t += 10 * MIN; const g = await open(u, w, more).turn(ID); got.push(`${g.ok} ${stateOf(g, 'a')} ${bytes(twinOf(u, ID)) === newer}`);
    }
    return [got.join(' / '), got.every(x => x === 'true fine true')];
  },
  async '더 새 판의 앱이 적은 파일'() {
    const got = [];
    for (const [name, change] of [['카드의 판', s => { s.v = 7; }], ['표준의 판', s => { s.s = 2; }]]) { const w = world(), u = home('t13'); await filled(u, w); const raw = readJson(fileOf(u, ID)); change(raw._std); put(fileOf(u, ID), raw); const body = bytes(fileOf(u, ID)), twin = bytes(twinOf(u, ID)), s = open(u, w); w.finds = {a: 1}; const f = await s.look(ID), x = await s.edit(ID, 'add', '셋', {seen: 2}), y = await s.turn(ID), z = await s.answer(ID, 'restart'); got.push([name, f, x, y, z].slice(1).every(i => i.why?.key === 'NEWER') && bytes(fileOf(u, ID)) === body && bytes(twinOf(u, ID)) === twin); }
    return ['한 글자도 건드리지 않음', got.every(Boolean)];
  },
  async '파일 속 한 줄만 이상함'() {
    const w = world(), u = home('t14'); await filled(u, w); const raw = readJson(fileOf(u, ID)), {_std, ...rest} = raw; put(fileOf(u, ID), {...rest, list: ['하나', {이상한: '줄'}, '둘']}); const s = open(u, w), f = await s.look(ID), aside = brokenOf(u, ID), clean = [fileOf(u, ID), twinOf(u, ID)].map(p => JSON.stringify(readJson(p).list)), g = await s.answer(ID, 'seen'), h = await open(u, w).look(ID);
    return [f.note, list(f) === '하나,둘' && /1건/.test(f.note) && aside.length === 1 && /이상한/.test(bytes(path.join(u, 'SolioBots', aside[0]))) && clean.every(c => c === '["하나","둘"]') && g.note === null && h.note === null && brokenOf(u, ID).length === 1];
  },
  async '읽지 못한 줄이 있는데 짝에는 더 들어 있음'() {
    const w = world(), u = home('t14b'); await filled(u, w); const twin = bytes(twinOf(u, ID)); { const {_std, ...rest} = readJson(twinOf(u, ID)); put(twinOf(u, ID), {...rest, memo: '적어 두신 것'}); } const twin2 = bytes(twinOf(u, ID)); put(fileOf(u, ID), {version: 1, list: ['둘', '옛 앱에서 적음', 7]}); const f = await open(u, w).look(ID), kept = brokenOf(u, ID).map(n => bytes(path.join(u, 'SolioBots', n))), both = [fileOf(u, ID), twinOf(u, ID)].map(p => readJson(p).list.join()), g = await open(u, w).look(ID);
    return [`${f.note} 두 벌을 모두 베껴 둠(${kept.length})`, list(f) === '둘,옛 앱에서 적음,하나' && /1건은 .*따로/.test(f.note) && /2건은 되살렸/.test(f.note) && twin !== twin2 && readJson(fileOf(u, ID)).memo === '적어 두신 것' && kept.length === 2 && kept.includes(twin2) && kept.some(k => k.includes('7]')) && both.every(x => x === list(f)) && list(g) === list(f) && g.note === null];
  },
  async '읽지 못한 줄이 있는데 짝은 더 새 판의 앱이 적은 것임'() {
    const w = world(), u = home('t14k'); await filled(u, w); const raw = readJson(twinOf(u, ID)); raw._std.v = 7; put(twinOf(u, ID), raw); put(fileOf(u, ID), {version: 1, list: [7]}); const now = () => [fileOf(u, ID), twinOf(u, ID)].map(bytes).join(), was = now(), s = open(u, w), f = await s.look(ID), x = await s.edit(ID, 'add', '셋', {seen: 0});
    return [`${ko(f)} 온전한 것이 새 판의 짝뿐이라 두 벌 모두 그대로 둠`, f.why?.key === 'NEWER' && x.why?.key === 'NEWER' && now() === was];
  },
  async '읽지 못한 줄이 든 옛 파일을 되살렸는데 그 뒤에 한 일은 짝에만 있음'() {
    const w = world(), u = home('t14h'), v = home('t14i'), RP = 'reply-sample', BK = 'shop-book', SL = 'slips', only = (d, k, ok) => ({data: {...d, [k]: d[k].filter(ok)}, aside: d[k].filter(x => !ok(x))}), old = (p, f) => { const {_std, ...rest} = f; put(p, rest); };
    const base = replyCard({draft: writer(w, (_, d) => d.prices[0]), send: office(w, false)}), reply = [{...base, keeps: {...base.keeps, good: d => only(d, 'inbox', x => typeof x === 'string')}}]; let s = w.wire(u, reply); await s.edit(RP, 'prices', [30000]); await s.edit(RP, 'inbox', ['m1']); const was = readJson(fileOf(u, RP)); await s.edit(RP, 'inbox', ['m1', 'm2']); await s.press(RP, {seen: marks(await s.turn(RP))});
    old(fileOf(u, RP), {...was, inbox: ['m1', 7]}); s = w.wire(u, reply); const f = await s.turn(RP); await s.press(RP, {seen: marks(f)}); // 답장은 이미 두 분께 나갔다
    const cards = [book({keeps: {...book().keeps, good: d => only({spends: [], ...d}, 'spends', x => Number.isInteger(x?.amount))}}), slips({list: () => [{id: 'r1', amount: 1000}, {id: 'r2', amount: 2000}]})]; let b = w.wire(v, cards); const fill = async () => { for (const i of (await b.turn(SL)).items) if (i.button) await b.press(SL, {seen: i.mark}); }; await fill(); old(fileOf(v, BK), {...readJson(fileOf(v, BK)), spends: [{slip: 'x', amount: '삼천'}]}); b = w.wire(v, cards); await fill(); const g = await b.look(BK);
    return [`나간 답장 ${w.sent.map(x => x.key).join()}, 장부의 지출 ${g.mine.spends.map(x => x.slip).join()}. 두 번 나가거나 두 번 들어가지 않음`, w.sent.map(x => x.key).join() === 'm1,m2' && g.mine.spends.map(x => x.slip).sort().join() === 'r1,r2'];
  },
  async '짝에서 보탠 뒤 방금 적은 것 되돌리기를 누름'() {
    const w = world(), u = home('t14j'), loose = {keeps: {...bookCard(w).keeps, good: d => ({data: d})}}; let s = open(u, w, loose); await s.edit(ID, 'add', '하나'); await s.edit(ID, 'add', 7); const old = bytes(fileOf(u, ID)); await s.edit(ID, 'add', '둘'); await s.edit(ID, 'add', '셋'); fs.writeFileSync(fileOf(u, ID), old);
    s = open(u, w); const f = await s.look(ID), x = await s.undo(ID, {seen: f.rev}), g = await s.look(ID);
    return [`${ko(x)} 보탠 줄까지 지우지 않음`, list(f) === '하나,둘,셋' && f.back === null && x.why?.key === 'GONE' && list(g) === '하나,둘,셋'];
  },
  async '이름이 숫자인 줄도 같은 줄로 알아봄'() {
    const w = world(), u = home('t14l'), more = {keeps: {...bookCard(w).keeps, good: d => ({data: {...d, list: d.list.filter(x => x?.id)}, aside: d.list.filter(x => !x?.id)})}}; await open(u, w, more).edit(ID, 'add', {id: 1, paid: false}); put(fileOf(u, ID), {version: 1, list: [{id: 1, paid: true}, {이상한: '줄'}]}); const f = await open(u, w, more).look(ID);
    return [`${f.mine.list.length}줄. 원본의 것이 맞음`, f.mine.list.length === 1 && f.mine.list[0].paid === true];
  },
  async '읽지 못한 줄이 있는 원본을 다른 프로그램이 잡고 있음'() {
    const got = []; for (const twin of [true, false]) { // 짝이 있을 때와 없을 때
      const w = world(), u = home('t14m'), more = {when: ['every 60m']}; if (twin) await filled(u, w); put(fileOf(u, ID), {version: 1, list: ['하나', 7]}); let held = true; w.finds = {a: 2}; const s = open(u, w, more, {io: {...w.io, renameSync: (...a) => { if (held && String(a[1]) === fileOf(u, ID)) throw oops('EPERM'); return fs.renameSync(...a); }}}); await s.tick('open'); const f = await s.look(ID), xs = []; for (let i = 0; i < 3; i++) xs.push((await s.edit(ID, 'add', '셋')).why?.key);
      held = false; w.t += 2 * MIN; await s.tick(); const g = await s.look(ID), y = await s.edit(ID, 'add', '셋'); got.push([f.why?.key, f.why?.waits, xs.join(), stateOf(g, 'a'), list(y), brokenOf(u, ID).length].join(' '));
    }
    return [`풀리면 저절로 이어지고, 거듭 막혀도 같은 것을 또 베끼지 않음: ${got.join(' / ')}`, got.join('/') === 'LOCKED true LOCKED,LOCKED,LOCKED ready 하나,둘,셋 2/LOCKED true LOCKED,LOCKED,LOCKED ready 하나,셋 1'];
  },
  async '읽지 못한 줄이 있는데 짝도 잠깐 읽지 못함'() {
    const w = world(), u = home('t14c'); await filled(u, w); put(fileOf(u, ID), {version: 1, list: [7]}); const now = () => [fileOf(u, ID), twinOf(u, ID)].map(bytes).join(), was = now(); let held = true; const s = open(u, w, {}, {io: {...w.io, open: async (...a) => { if (held && a[0] === twinOf(u, ID)) throw oops('EBUSY'); return w.io.open(...a); }}}), f = await s.look(ID), same = now() === was; held = false; w.t += 2 * MIN; const g = await s.look(ID);
    return [`${f.note} / ${g.note}`, list(f) === '' && same && /건드리지 않고/.test(f.note) && list(g) === '하나,둘' && brokenOf(u, ID).length === 2];
  },
  async '짝에 무엇이 남았는지 못 본 채 새로 적으심'() {
    const w = world(), got = [];
    for (const late of [true, false]) { // 적으실 때도 읽지 못함, 적으실 때는 읽힘
      const u = home('t14f'); await filled(u, w); put(fileOf(u, ID), {version: 1, list: [7]}); const now = () => [fileOf(u, ID), twinOf(u, ID)].map(bytes).join(), was = now(); let held = true; const s = open(u, w, {}, {io: {...w.io, open: async (...a) => { if (held && a[0] === twinOf(u, ID)) throw oops('EBUSY'); return w.io.open(...a); }}}); await s.look(ID); held = late;
      const x = await s.edit(ID, 'add', '셋'), same = now() === was; held = false; const y = await s.edit(ID, 'add', '셋'), z = y.ok ? y : await s.edit(ID, 'add', '셋'); got.push([x.why?.key ?? 'ok', same, list(z)].join(' '));
    }
    return [`${got.join(' / ')}. 짝에 남은 것을 보태 보여 드린 뒤에만 적음`, got.join('/') === 'LOCKED true 하나,둘,셋/CHANGED false 하나,둘,셋'];
  },
  async '짝에만 읽지 못한 줄이 있음'() {
    const w = world(), u = home('t14d'), v = home('t14e'), left = x => brokenOf(x, ID).map(n => bytes(path.join(x, 'SolioBots', n))); await filled(u, w); put(twinOf(u, ID), {version: 1, list: ['하나', '둘', 7]}); const odd = bytes(twinOf(u, ID)), f = await open(u, w).look(ID), clean = readJson(twinOf(u, ID)).list.join();
    await filled(v, w); fs.rmSync(fileOf(v, ID)); put(twinOf(v, ID), {version: 1, list: ['하나', 7]}); const g = await open(v, w).look(ID); // 본래 파일까지 사라졌을 때
    return [g.note, f.note === null && clean === '하나,둘' && left(u).join() === odd && list(g) === '하나' && /1건/.test(g.note) && left(v).length === 1 && left(v)[0].includes('7]')];
  },
  async '이상한 줄을 베껴 둘 수 없을 때'() {
    const w = world(), u = home('t15'); put(fileOf(u, ID), {version: 1, list: ['하나', 7]}); const s = open(u, w, {}, {io: {...w.io, copyFile: async () => { throw oops('ENOSPC'); }}}), f = await s.look(ID), x = await s.edit(ID, 'add', '둘'), still = readJson(fileOf(u, ID)).list.length, y = await open(u, w).edit(ID, 'add', '둘');
    return [`${f.note} / ${ko(x)}`, f.ok && list(f) === '하나' && /건드리지 않고/.test(f.note) && x.why?.key === 'DISK' && still === 2 && y.ok && list(y) === '하나,둘' && brokenOf(u, ID).length === 1];
  },
  async '점검 결과만 담는 카드의 파일이 깨짐'() {
    const w = world(), u = home('t16'), s = w.wire(u, [watchCard(w)]); w.finds = {a: 1}; await s.turn(CK); const alone = !fs.existsSync(twinOf(u, CK)); cut(fileOf(u, CK)); const s2 = w.wire(u, [watchCard(w)]), f = await s2.look(CK), g = await s2.turn(CK);
    return ['짝을 두지 않고, 말없이 새로 시작해 다시 봄. 기록에는 남음', alone && f.ok && f.state === 'first' && f.note === null && g.left === 1 && w.log.some(l => l.raw === 'RESTARTED')];
  },
  async '지우다가 앱이 꺼짐(파일 하나마다)'() {
    const got = [];
    for (let n = 0; n <= 4; n++) { // 앱의 자료 지우기는 이름이 긴 것부터 지운다. 두 벌과, 깨졌던 짝과 원본을 베껴 둔 것 둘이 있다
      const w = world(), u = home('t17'), s = await filled(u, w); cut(twinOf(u, ID)); await open(u, w).look(ID); cut(fileOf(u, ID)); await s.look(ID); const dir = path.join(u, 'SolioBots'), files = fs.readdirSync(dir).sort((a, b) => b.length - a.length); files.slice(0, n).forEach(f => fs.rmSync(path.join(dir, f)));
      const f = await open(u, w).look(ID); got.push(`${files.length - n}개 남음 ${f.why?.key ?? (list(f) || '처음')}`);
    }
    return [got.join(', '), got.join() === '4개 남음 하나,둘,3개 남음 하나,둘,2개 남음 하나,둘,1개 남음 하나,둘,0개 남음 처음'];
  },
  async '다른 프로그램이 파일을 잡고 있음'() {
    const w = world(), u = home('t18'); await filled(u, w); let held = true; const s = open(u, w, {}, {io: {...w.io, renameSync: (...a) => { if (held) throw oops('EPERM'); return fs.renameSync(...a); }}}), x = await s.edit(ID, 'add', '셋'), left = fs.readdirSync(path.join(u, 'SolioBots')).filter(f => f.endsWith('.tmp')); held = false; const y = await s.edit(ID, 'add', '셋');
    return [ko(x), x.why?.key === 'LOCKED' && !/저절로/.test(x.why.say) && !left.length && y.ok && list(y) === '하나,둘,셋'];
  },
  async '임시 파일을 연 바로 뒤에 막힘'() {
    const w = world(), u = home('t18e'); await filled(u, w); let bad = true; const s = open(u, w, {}, {io: {...w.io, open: async (...a) => { const h = await w.io.open(...a); if (bad && String(a[0]).endsWith('.tmp')) h.stat = async () => { throw oops('EIO'); }; return h; }}}), x = await s.edit(ID, 'add', '셋'), left = fs.readdirSync(path.join(u, 'SolioBots')).filter(f => f.endsWith('.tmp')).length; bad = false; const y = await s.edit(ID, 'add', '셋');
    return [`${ko(x)} 쓰다 만 파일을 ${left}개 남김`, !x.ok && left === 0 && y.ok && list(y) === '하나,둘,셋'];
  },
  async '다른 프로그램이 파일을 잡고 있어 읽지 못함'() {
    const w = world(), u = home('t18b'); await filled(u, w); let held = true; const s = open(u, w, {}, {io: {...w.io, open: async (...a) => { if (held && a[0] === fileOf(u, ID)) throw oops('EBUSY'); return w.io.open(...a); }}}), f = await s.look(ID); await s.tick('open'); const g = await s.look(ID); held = false; w.t += 2 * MIN; const told = w.told.length; await s.tick(); const h = await s.look(ID);
    return [`${ko(f)} 깨진 것으로 보지 않음`, f.why?.key === 'LOCKED' && f.why.waits && g.why?.key === 'LOCKED' && g.why.waits && w.told.slice(told).includes(ID) && h.ok && list(h) === '하나,둘' && h.note === null && !brokenOf(u, ID).length && w.log.some(l => l.raw === 'EBUSY')];
  },
  async '다른 프로그램이 짝을 잡고 있어 읽지 못함'() {
    const w = world(), u = home('t18d'); await filled(u, w); const raw = readJson(twinOf(u, ID)); put(twinOf(u, ID), {...raw, list: ['하나']}); const was = bytes(twinOf(u, ID)); let held = true; const s = open(u, w, {}, {io: {...w.io, open: async (...a) => { if (held && a[0] === twinOf(u, ID)) throw oops('EBUSY'); return w.io.open(...a); }}}), f = await s.look(ID); held = false; const x = await s.edit(ID, 'add', '셋'), kept = brokenOf(u, ID);
    return ['본래 파일로 그대로 쓰고, 무엇이 들었는지 보지 못한 짝은 덮기 전에 베껴 둠', f.ok && list(f) === '하나,둘' && x.ok && list(x) === '하나,둘,셋' && kept.length === 1 && bytes(path.join(u, 'SolioBots', kept[0])) === was && readJson(twinOf(u, ID)).list.length === 3];
  },
  async '적기만 하는 카드를 읽지 못함'() {
    const w = world(), u = home('t18c'), jots = {id: 'bot-note', name: '봇 쪽지', bot: 'guard', place: 'hidden', goes: 'none', edits: {add: (d, v) => ({...d, v})}, keeps: {v: 1, empty: () => ({version: 1}), good: d => ({data: d})}, stops: [], undo: {no: '시험용'}};
    let held = false; const io = {...w.io, open: async (...a) => { if (held && a[0] === fileOf(u, jots.id)) throw oops('EBUSY'); return w.io.open(...a); }}; await w.wire(u, [jots]).edit(jots.id, 'add', 1); held = true;
    const s = w.wire(u, [jots], {io}), f = await s.look(jots.id); held = false; w.told = []; await s.tick(); const early = w.told.length; w.t += MIN; await s.tick(); const told = w.told.includes(jots.id), g = await s.look(jots.id);
    return [`「${f.why?.say}」 말한 대로 1분 뒤 화면에 다시 읽으라고 알림`, f.why?.key === 'LOCKED' && f.why.waits && !early && told && g.ok && g.mine.v === 1];
  },
  async '볼 때마다 디스크에 쓰지 않음'() {
    const w = world(), u = home('t19'), s = open(u, w, {when: ['every 5m']}); w.finds = {a: 1, b: 0}; await s.turn(ID); const n = () => { const f = fs.statSync(fileOf(u, ID), {bigint: true}); return `${f.mtimeNs} ${f.ino} ${bytes(fileOf(u, ID))}`; }, first = n(); let writes = 0, last = first; for (let i = 0; i < 24; i++) { w.t += 5 * MIN; await wait(1); await s.tick(); if (n() !== last) { writes++; last = n(); } } const f = await s.look(ID); w.finds = {a: 0, b: 0}; w.t += 5 * MIN; await s.tick();
    return [`두 시간 동안 스물네 번 보고 ${writes}번만 씀. 본 때는 늘 새것이고, 달라지면 바로 씀`, writes <= 2 && f.at === w.t - 5 * MIN && on(f, 'b').at === f.at && n() !== last];
  },
  async '켜 둔 채 바깥에서 바뀐 파일을 화면에 알림'() {
    const w = world(), u = home('t23'), seen = [], n = () => { const k = seen.length; seen.length = 0; return k; }, s = open(u, w, {}, {onChanged: id => seen.push(id)}); await s.edit(ID, 'add', '하나'); const old = bytes(fileOf(u, ID)); await s.edit(ID, 'add', '둘'); n(); await s.look(ID); const quiet = n();
    fs.writeFileSync(fileOf(u, ID), old); await s.look(ID); const back = n(); await s.look(ID); const once = n(); cut(fileOf(u, ID)); await s.look(ID); const torn = n();
    return ['백업을 되살리시거나 깨진 것을 되살리면 알리고, 그대로면 알리지 않음', !quiet && back === 1 && !once && torn >= 1];
  },
  async '파일 속 글자 하나만 바뀜'() {
    const w = world(), u = home('t24'); await filled(u, w); fs.writeFileSync(fileOf(u, ID), bytes(fileOf(u, ID)).replace('하나', '하니')); const f = await open(u, w).look(ID);
    return ['읽히는 글이라도 적어 둔 것과 다르면 깨진 것으로 보고 되살림', list(f) === '하나,둘' && /되살렸/.test(f.note)];
  },
  async '회사 자료에서 나온 것은 따로 둠'() {
    const w = world(), u = home('t20'), s = w.wire(u, [bookCard(w, {id: 'work-book', keeps: {...bookCard(w).keeps, of: 'company'}}), bookCard(w)]); await s.edit('work-book', 'add', '손님 글'); await s.edit(ID, 'add', '하나');
    return ['회사 칸의 것과 회원의 것이 다른 폴더에 있음', readJson(memberFile(path.join(u, 'SolioBotWork'), A, '.work-book.json')).list.join() === '손님 글' && !fs.existsSync(fileOf(u, 'work-book')) && fs.existsSync(fileOf(u, ID))];
  },
  async '회원 둘이 한 PC를 씀'() {
    const w = world(), u = home('t21'), s = await filled(u, w); w.user = B; w.gen = 2; s.accountChanged(); const f = await s.look(ID); await s.edit(ID, 'add', '비의 것'); w.user = A; w.gen = 3; s.accountChanged(); const g = await s.look(ID);
    return ['서로의 것이 보이지 않고 섞이지 않음', list(f) === '' && list(g) === '하나,둘' && readJson(fileOf(u, ID, B)).list.join() === '비의 것'];
  },
  async '물려받을 폴더를 두 카드가 함께 적음'() {
    const w = world(), k = bookCard(w).keeps, s = w.wire(home('t22'), [bookCard(w, {keeps: {...k, legacy: {root: 'SolioOldBook'}}}), bookCard(w, {id: 'other', keeps: {...k, legacy: {root: 'SolioOldBook'}}})]);
    return [s.rejected()[0]?.problem, s.rejected().map(r => r.id).join() === 'other' && (await s.look(ID)).ok];
  },
};
module.exports = {STORE};
