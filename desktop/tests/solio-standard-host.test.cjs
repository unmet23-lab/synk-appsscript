'use strict';
/* 솔리오 표준을 앱의 진짜 뼈대(등록부, 수명주기, 쓰기 지킴이, 저장 자리 표, 자료 지우기, 끄는 차례)에 꽂아 본다.
   바깥은 흉내다. 앱을 세우는 틀은 fixtures/std-app.cjs에 있다. 바깥으로 나가는 연결은 하나도 없다 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path');
const {A, B, MIN, HOUR, home, sweep, until, wait, gate, readJson, put, cut} = require('./standard/세상.cjs');
const {main, guard, SHOP, DOWN, LOST, userOf, companyCard, started} = require('./fixtures/std-app.cjs');
const {manifestProblem} = require('../src/registry.cjs'), {createDataWipe} = require('../src/data-wipe.cjs'), {confirmText} = require('../src/data-wipe-desktop.cjs');
const manifest = require('../src/products/std.manifest.cjs'), {SURE} = require('../src/standard/host.cjs'), loadCards = require('../src/cards/index.cjs');
test.after(() => { guard.resetForTest(); sweep(); });

test('등록부에는 명세 하나와 통로 여섯이 서고, 꼴이 틀린 부름은 한 길에 닿지 않는다', async () => {
  assert.equal(manifestProblem(manifest), null);
  const app = await started();
  assert.deepEqual([...app.handlers.keys()], ['look', 'turn', 'press', 'undo', 'edit', 'answer'].map(d => 'synk:solio-std-' + d));
  assert.equal((await app.look()).state, 'first');
  const {faces} = await app.call('look', {id: '*'}); assert.ok(faces.every(f => f.place !== 'hidden' && f.mine === null));
  const mark = 'a'.repeat(20), bad = {
    look: [undefined, null, {}, {id: 7}, {id: 'Site'}, {id: '../x'}, {id: 'a'.repeat(41)}, {id: []}, {id: ['ok', 7]}, {id: Array(201).fill('site-watch')}],
    turn: [{}, {id: ['site-watch']}, {id: '*', bot: 7}, {id: '*', bot: 'GUARD'}], press: [{id: 'site-watch'}, {id: 'site-watch', seen: 3}, {id: 'site-watch', seen: ['x']}, {id: 'site-watch', seen: []}, {id: '*', seen: mark}],
    undo: [{id: 'site-watch'}, {id: 'site-watch', seen: -1}, {id: 'site-watch', seen: [mark]}, {id: 'site-watch', seen: 1.5}],
    edit: [{id: 'site-watch', name: 'add'}, {id: 'site-watch', name: 'add me', seen: 0}, {id: 'site-watch', name: 'add', seen: mark}, {id: 'site-watch', name: 'add', seen: 0, input: 'x'.repeat(300000)}, {id: 'site-watch', name: 'add', seen: 0, input: 1n}],
    answer: [{id: 'site-watch'}, {id: 'site-watch', what: 7}, {id: 'site-watch', what: 'skip', seen: 3}],
  };
  for (const [door, list] of Object.entries(bad)) for (const input of list) assert.deepEqual(await app.call(door, input), {ok: false, code: 'VALUE'}, door + ' ' + String(input?.id));
  const loop = {}; loop.me = loop; // 명세의 검사도 던지지 않고 스스로 거절한다
  for (const [door, list] of Object.entries({...bad, edit: [...bad.edit, {id: 'site-watch', name: 'add', seen: 0, input: () => {}}, {id: 'site-watch', name: 'add', seen: 0, input: loop}]})) for (const input of [...list, null, undefined, 'x']) assert.equal(manifest.ipc.validate[door](input), null, door);
  assert.equal((await app.look('nope')).why.key, 'OURS');
  assert.equal((await app.call('look', {id: 'site-watch'}, {generation: 0, member: A})).code, 'AUTH_CHANGED');
});

test('주소를 적으시면 잠깐 뒤 저절로 점검하고, 바뀐 이름만 모아 화면에 알린다', async () => {
  const GATHER = 150, app = await started({more: {gatherMs: GATHER}}); await app.hours(); await until(() => app.rounds.length); await app.std().idle(); await wait(2 * GATHER); app.heard.length = 0; app.rounds.length = 0;
  const t0 = Date.now(), f = await app.add(); assert.equal(f.ok, true, JSON.stringify(f.why)); assert.equal(f.items.length, 0);
  await until(() => app.probes.includes(SHOP)); await app.std().idle();
  const g = await app.look(); assert.deepEqual([g.state, g.items[0].say.title], ['done', '내 가게가 잘 열립니다']);
  assert.deepEqual(app.rounds, ['edit'], '적으신 것 하나에 한 번');
  await until(() => app.told().length); await wait(2 * GATHER);
  assert.deepEqual([...new Set(app.told())], ['site-watch']);
  const most = Math.ceil((Date.now() - t0) / GATHER); assert.ok(app.heard.length <= most, `모으는 사이마다 한 번을 넘지 않는다. 알림 ${app.heard.length}번, 많아야 ${most}번`);
});

test('적으신 뒤 잠깐 사이에 계정이 바뀌면 그 뒤를 잇는 점검은 다음 분에게 가지 않는다', async () => {
  const app = await started({more: {afterMs: 80}}); await app.hours(); await until(() => app.rounds.length); await app.std().idle(); app.rounds.length = 0;
  await app.add(); await app.sign(userOf(B, 2)); await wait(160); assert.deepEqual(app.rounds, []);
  await app.sign(userOf(A, 3)); await app.add('https://blog.example.com/', '블로그'); await until(() => app.rounds.length); assert.deepEqual(app.rounds, ['edit']);
});

test('봇이 일하는 때가 적히기 전과 쉬게 하신 동안에는 저절로 돌지 않는다', async () => {
  const app = await started(); await app.add(); await until(() => app.probes.length); await app.std().idle(); app.probes.length = 0; // 손수 적으신 것은 쉬는 중에도 한 번 본다
  const pass = async () => { for (let i = 0; i < 30; i++) { app.t += HOUR; await app.round(); } await app.round('open'); return app.probes.splice(0).length; };
  assert.equal(await pass(), 0, '줄이 없으면'); assert.equal((await app.look()).rest, true);
  await app.hours(true, 2); assert.ok(await pass() >= 24, '상이면 한 시간마다'); assert.equal((await app.look()).rest, false);
  await app.std().idle(); await wait(60); app.heard.length = 0; await app.hours(false, 2); await until(() => app.told().includes('bot-hours')); assert.ok(app.told().includes('site-watch'), '강도에 매인 기능도 새로 읽으라고 알린다'); assert.equal((await app.look()).rest, true, '쉬게 하신 것이 그 기능에도 바로 보인다'); assert.equal(await pass(), 0, '쉬게 하시면');
});

test('봇이 일하는 때의 파일이 두 벌 모두 깨져도 다른 기능까지 멈추지 않고, 화면이 다시 적을 수 있다', async () => {
  const app = await started(); await app.hours(); await app.add(); await until(() => app.probes.length); await app.std().idle();
  cut(app.file('bot-hours')); cut(app.file('bot-hours.copy')); app.registry.drop('std'); app.heard.length = 0;
  const f = await app.look(); assert.deepEqual([f.state, f.rest], ['done', true]);
  const h = await app.look('bot-hours'); assert.deepEqual([h.ok, h.mine], [true, {bots: {}}]);
  await until(() => app.told().includes('bot-hours'));
  assert.equal((await app.hours()).ok, true); assert.equal((await app.look()).rest, false);
});

test('시계가 지나는 길: 다른 설치본, 회원이 없음, 계정을 바꾸는 중, 지우는 중, 끄는 중에는 돌지 않고, 넘김이 실패해 되살아나면 다시 돈다', async () => {
  const app = await started(); await app.hours(true, 2); await app.add(); await until(() => app.probes.length); await app.std().idle();
  const runs = async () => { app.probes.length = 0; app.t += 2 * HOUR; await app.round(); return app.probes.length; };
  assert.equal(await runs(), 1);
  app.installed = false; assert.equal(await runs(), 0); app.installed = true;
  const held = guard.beginWipe({member: A}); assert.equal(await runs(), 0); held.unlock();
  assert.equal(await runs(), 1);
  app.quit.hold({preventDefault() {}}); assert.equal(await runs(), 0, '정리 중'); await until(() => app.quitted); assert.equal(await runs(), 0, '정리가 끝난 뒤');
  assert.equal(app.registry.entries()[0].created, false, '끄는 중에 새로 만들지 않는다');
  app.quit.reset(); assert.equal(await runs(), 1, '업데이트 넘김이 실패해 앱이 되살아남');
  await app.sign(userOf(null, 2)); assert.equal(await runs(), 0);
});

test('로그인 토큰을 새로 받는 몇 초 동안에는 앞 얼굴이 그대로이고, 진짜 로그아웃이면 비운다', async () => {
  const app = await started(); await app.hours(true, 2); await app.add(); await until(() => app.probes.length); await app.std().idle();
  app.renewing = A; app.state = {signedIn: false, account: null, sessionGeneration: 1}; // 회원은 이어진다(renewingAccount)
  assert.deepEqual(app.lifecycle.live(), {generation: 1, member: A});
  assert.equal((await app.look()).code, 'SIGN_IN_REQUIRED', '화면의 부름은 등록부가 돌려보낸다. 화면은 앞 얼굴을 지킨다');
  app.t += 2 * HOUR; app.probes.length = 0; await app.round(); assert.equal(app.probes.length, 1, '시계는 그대로 돈다');
  app.renewing = null; await app.sign(userOf(A, 1)); assert.equal((await app.look()).items.length, 1);
  await app.sign(userOf(null, 2)); assert.equal((await app.look()).code, 'SIGN_IN_REQUIRED');
});

test('점검하는 사이 계정이 바뀌면 앞 계정의 결과와 알림은 어디에도 남지 않는다', async () => {
  const app = await started(); await app.hours(true, 2); await app.add(); await until(() => app.probes.length); await app.std().idle();
  app.sites[SHOP] = DOWN; app.hold = gate(); app.probes.length = 0; app.t += 2 * HOUR; const round = app.round(); await until(() => app.probes.length);
  await app.sign(userOf(B, 2)); app.heard.length = 0; app.hold.open(); await round; await wait(30);
  assert.deepEqual(app.files('SolioSiteProbe').filter(f => !f.startsWith('.')).sort(), [path.basename(app.file(null, 'SolioSiteProbe')), path.basename(app.file(null, 'SolioSiteProbe')).replace('.json', '.copy.json')].sort());
  assert.equal(readJson(app.file(null, 'SolioSiteProbe'))._std.made.items[0].value.status, 'ok');
  const f = await app.look(); assert.deepEqual([f.state, f.items.length, f.mine.items.length], ['first', 0, 0]);
  await app.sign(userOf(A, 3)); delete app.sites[SHOP]; assert.equal((await app.look()).items[0].value.status, 'ok');
});

test('「이 PC의 내 자료 지우기」를 하면 다시 열어도 처음이고, 지우는 사이에 온 시계나 돌던 점검도 되살리지 못한다', async () => {
  const app = await started(); await app.hours(true, 2); await app.add(); await until(() => app.probes.length); await app.std().idle();
  put(app.file(null, 'SolioBots'), {v: 1}); put(app.file('site-old.copy'), 'x'); put(app.file('bot-hours', 'SolioBots', B), {bots: {}}); // 지원사업 찾기의 것, 남은 짝, 다른 회원의 것
  app.hold = gate(); app.probes.length = 0; app.t += 2 * HOUR; const round = app.round(); await until(() => app.probes.length);
  const order = [], io = {...fsp, rename: async (from, to) => { order.push(path.basename(from)); if (order.length === 1) { await app.round(); void app.look(); } return fsp.rename(from, to); }};
  const wipe = createDataWipe({userData: app.userData, services: () => app.registry.wipeServices(), io, timing: {quiesce: 300}});
  const result = await wipe.member(A); app.hold.open(); await round; await wait(30);
  assert.equal(result.ok, true, JSON.stringify(result.failed));
  assert.deepEqual([app.files('SolioBots'), app.files('SolioSiteProbe')], [[path.basename(app.file('bot-hours', 'SolioBots', B))], []]);
  for (const id of ['bot-hours', 'site-old']) if (order.includes(path.basename(app.file(id)))) assert.ok(order.indexOf(path.basename(app.file(id + '.copy'))) < order.indexOf(path.basename(app.file(id))), id + ': 짝부터 지운다');
  const f = await app.look(); assert.deepEqual([f.state, f.mine.items.length, f.why], ['first', 0, null]);
  assert.equal((await app.add()).ok, true); assert.ok(fs.existsSync(app.file(null, 'SolioSiteProbe')), '지운 뒤에 적으신 것은 남는다');
});

test('회사 칸만 지우면 회원의 것은 남고, 회사 자료에서 나온 것은 지워진다', async () => {
  const app = await started({more: {cards: (io, failed) => [...loadCards(io, failed), companyCard]}}); await app.hours(); await app.add();
  assert.equal((await app.edit('quote-notes', 'add', '김 사장님 30개')).ok, true); assert.ok(fs.existsSync(app.file('quote-notes', 'SolioBotWork')));
  const wipe = createDataWipe({userData: app.userData, services: () => app.registry.wipeServices(), timing: {quiesce: 300}}), result = await wipe.compartment(A, 'company');
  assert.equal(result.ok, true, JSON.stringify(result.failed)); assert.deepEqual(app.files('SolioBotWork'), []);
  assert.deepEqual((await app.look('quote-notes')).mine, {list: []}); assert.equal((await app.look()).mine.items.length, 1); assert.equal((await app.look('bot-hours')).mine.bots.guard.on, true);
});

test('지우기 확인 창은 회원의 것을 한 번만 말하고, 칸만 지울 때는 말하지 않는다', () => {
  assert.equal(confirmText('member', null, ['std']).detail.split('점검과 봇 설정').length, 2);
  for (const c of ['company', 'personal']) assert.doesNotMatch(confirmText('compartment', c, ['std']).detail, /점검과 봇 설정/);
  assert.match(confirmText('compartment', 'company', ['shortform-new']).detail, /shortform-new/);
});

test('인터넷은 PC가 이어졌는지와 정말 답이 오는지를 가려 보고, 한 곳이 멈춰도 끊겼다고 하지 않는다', async () => {
  const app = await started(); await app.hours(); await app.add(); await until(() => app.probes.length); await app.std().idle(); app.probes.length = 0;
  const turn = async () => { const f = await app.call('turn', {id: 'site-watch'}); return [f.why?.key ?? f.state, app.probes.splice(0).filter(u => SURE.includes(u)).length]; };
  assert.deepEqual(await turn(), ['done', 0], '잘 열리면 더 묻지 않는다');
  app.sites[SHOP] = DOWN; assert.deepEqual(await turn(), ['ready', 2]);
  app.sites[SURE[0]] = LOST; assert.deepEqual(await turn(), ['ready', 2], '우리 주소가 멈춘 날');
  app.sites[SURE[0]] = {status: 'guarded', reason: 'SHUT', http: 403, certUntil: null}; app.sites[SURE[1]] = LOST; assert.deepEqual(await turn(), ['ready', 2], '막아 두었어도 답한 것이다');
  app.sites[SURE[0]] = LOST; assert.deepEqual(await turn(), ['OFFLINE', 2], '카페 와이파이');
  app.net = false; assert.deepEqual(await turn(), ['OFFLINE', 0], '선이 빠짐');
});

test('가게 업무 봇은 사이트 목록을 옛 점검이 주던 꼴 그대로 받고, 열쇠가 든 주소는 받지 않는다', async () => {
  const {sitesOf} = require('../src/cards/site-watch.cjs'), {fromApp} = require('../src/solio-ops-sources.cjs'), read = main.match(/sitesOf\(await registry\.service\('std'\)\?\.peek\('site-watch'\)\)/);
  assert.ok(read, '본체의 readApp이 새 카드에서 읽는다'); assert.deepEqual(sitesOf(null), {ok: false, items: []}, '로그인 전');
  const app = await started(), got = async () => { const sites = sitesOf(await app.std().peek('site-watch')), {signals, apps} = fromApp({sites}, []) ?? {}; return {sites, signals, apps}; };
  const secret = 'https://old.example.com/?token=' + 'q'.repeat(12), item = (n, url, label) => ({id: 'u' + String(n).repeat(16), url, label});
  put(app.file(null, 'SolioSiteProbe'), {version: 1, seedRemoved: false, items: [item(1, SHOP, '내 가게'), item(2, 'https://down.example.com/', '예약'), item(3, 'https://late.example.com/', '블로그'), item(4, secret, '옛 주소')]});
  assert.deepEqual((await got()).sites.items.map(i => i.result.status), ['unknown', 'unknown', 'unknown', 'unknown'], '아직 보지 않음');
  app.sites['https://down.example.com/'] = DOWN; app.sites['https://late.example.com/'] = LOST; await app.hours(); await app.call('turn', {id: 'site-watch'}); await app.std().idle();
  const {sites} = await got(); assert.equal(sites.ok, true);
  assert.deepEqual(sites.items.map(i => [i.label, i.result.status, i.secretMasked, i.defaultSeed]), [['내 가게', 'ok', false, false], ['예약', 'error', false, false], ['블로그', 'unknown', false, false], [sites.items[3].label, sites.items[3].result.status, true, false]]);
  assert.doesNotMatch(JSON.stringify(sites), /token|qqqq/); assert.ok(sites.items.slice(0, 3).every(i => /^https:\/\/[a-z]+\.example\.com\/$/.test(i.url)));
});

test('단계가 닫힌 기능은 없는 기능과 같고, 카드 한 장을 읽다 틀려도 나머지는 선다', async () => {
  const closed = {...companyCard, id: 'owner-only', stage: 'owner', keeps: {...companyCard.keeps, of: undefined}}, dev = {...closed, id: 'dev-only', stage: 'dev'};
  const app = await started({more: {cards: (io, failed) => { failed('broken-card', Object.assign(new Error('x'), {code: 'MODULE_NOT_FOUND'})); return [...loadCards(io, failed), closed, dev]; }}});
  const shown = async () => { app.t += 2 * MIN; return (await Promise.all(['site-watch', 'owner-only', 'dev-only'].map(id => app.look(id)))).map(f => f.ok).join(); };
  assert.equal(await shown(), 'true,false,false');
  app.owners = [A]; assert.equal(await shown(), 'true,true,false');
  const source = await started({userData: app.userData, more: {cards: (io, failed) => [...loadCards(io, failed), closed, dev]}}); source.packaged = false; source.owners = [A]; source.registry.drop('std');
  source.t += 2 * MIN; assert.equal((await source.look('dev-only')).ok, true, '소스로 켠 앱의 운영 계정');
  await app.registry.service('std').quit(); const trail = fs.readFileSync(path.join(app.userData, 'SolioTrail', fs.readdirSync(path.join(app.userData, 'SolioTrail'))[0]), 'utf8');
  assert.match(trail, /"id":"broken-card","step":"카드","ok":false,"why":"OURS","raw":"MODULE_NOT_FOUND"/); assert.doesNotMatch(trail, /member-|shop\.example/);
  const {trailsUnder, linesOf, report} = require('../tools/solio-trail.cjs'), lines = trailsUnder(app.userData).flatMap(linesOf);
  assert.match(report(lines).join('\n'), /1번 {2}broken-card 카드 OURS MODULE_NOT_FOUND, 마지막 .+, 앱 0\.6\.37/); assert.deepEqual([report(lines, 'broken-card').length, report(lines, 'site-watch').length, trailsUnder(home('none'))], [1, 0, []]);
});

test('본체의 배선: 1분 시계, 켤 때와 깨어날 때, 창으로 돌아오실 때가 모두 한 길을 지난다', () => {
  assert.match(main, /every\(\(\)=>stdRound\(\),60\*1000\)\.unref\?\.\(\);/);
  assert.match(main, /soon=after\(\(\)=>stdRound\('open'\),8000\)/); assert.match(main, /lifecycle\.onAnnounced\(key=>\{if\(key\.member&&!lifecycle\.sameKey\(key,settled\)\)open\(\);settled=key;\}\);/);
  assert.match(main, /powerMonitor\.on\('resume',open\)/); assert.match(main, /if\(isPlatform\)window\.on\('focus',\(\)=>stdRound\('back'\)\);/);
  const names = [...main.slice(main.indexOf("'std-host':{"), main.indexOf("'solio-chief':{")).matchAll(/[{,]\s*([a-z]+):/g)].map(m => m[1]);
  const used = [...new Set([...fs.readFileSync(path.join(__dirname, '../src/standard/host.cjs'), 'utf8').matchAll(/\bout\.([a-zA-Z]+)/g)].map(m => m[1]))];
  for (const name of used) assert.ok(names.includes(name), `std-host에 ${name}이 없다`);
});

test('저장한 일을 파일이 잠겨 적지 못한 채 앱을 끄셔도, 끄는 길에 적는다', async () => {
  let locked = false; const {rename} = fsp, {renameSync} = fs, mine = f => locked && String(f).includes('.save-one.'), busy = () => Object.assign(new Error('x'), {code: 'EBUSY'});
  fsp.rename = async (a, b) => { if (mine(b)) throw busy(); return rename.call(fsp, a, b); }; fs.renameSync = (a, b) => { if (mine(b)) throw busy(); return renameSync.call(fs, a, b); };
  try {
    const card = {id: 'save-one', name: '견적서 만들기', bot: 'money', when: ['daily 00:00'], reads: [], makes: '견적서 한 장', many: true, good: v => !!v, prepare: async () => [{key: 'q1', value: {won: 84000}}], place: 'today', says: (_, {key}) => ({title: key}), button: {say: '만들기'}, goes: 'save', press: async () => ({file: '견적서.pdf'}), keeps: {v: 1, empty: () => ({version: 1}), good: d => ({data: d})}, stops: [], undo: {no: '파일은 직접 지우시면 됩니다.'}};
    const app = await started({more: {cards: () => [card]}}), f = await app.call('turn', {id: 'save-one'}); locked = true; const x = await app.call('press', {id: 'save-one', seen: f.items[0].mark}); locked = false;
    assert.equal(x.items[0].state, 'done'); assert.equal(readJson(app.file('save-one'))._std.acts.length, 0, '아직 적지 못했다');
    app.quit.hold({preventDefault() {}}); await until(() => app.quitted); assert.deepEqual(readJson(app.file('save-one'))._std.acts.map(a => a.key + ' ' + a.state), ['q1 done']);
  } finally { fsp.rename = rename; fs.renameSync = renameSync; }
});
