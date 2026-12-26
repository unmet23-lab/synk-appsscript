'use strict';
// 복사해 두신 손님 글을 본체가 한 번 읽는 길(solio-copy-catch.cjs)과, 그 글의 답장(solio-reply-chat.cjs)이 업무 창구를 지나 나오는 길.
// 클립보드와 가게와 손님은 모두 지어낸 것이다. 이 PC의 클립보드는 읽지도 쓰지도 않는다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { createCopyCatch, PRIVATE } = require('../src/solio-copy-catch.cjs');
const { pc, NINE } = require('./fixtures/reply-pc.cjs');

const ask = import(pathToFileURL(path.join(__dirname, '../renderer/solio-copy-ask.mjs')).href);
const SEOYEON = '안녕하세요! 토요일 오후 3시에 딸기 케이크 1호 하나 될까요?', PRICE = '초코 케이크 얼마예요?';
const TALK = '[김서연] [오전 8:12] 안녕하세요 사장님\n[김서연] [오전 8:12] 토요일 3시에 딸기 케이크 1호 하나 될까요?\n[몽글 케이크] [오전 8:20] 네 가능합니다. 문구 넣어 드릴까요?\n[김서연] [오전 8:21] 생일 축하해로 부탁드려요';
/* 지어낸 클립보드 하나와 창 하나. look은 솔리오를 앞으로 꺼내고 본 것이다 */
function rig(text = '', root = '', words) {
  const s = { text, marks: [], front: true, asked: [], reads: 0 };
  const copies = createCopyCatch({ focused: () => s.front, userData: () => root, words, clipboard: { has: async f => { s.asked.push(f); return s.marks.includes(f); }, readText: async () => { s.reads++; return s.text; } } });
  return { s, raw: copies, copies: { ...copies, look: (id, seen) => { copies.front(); return copies.look(id, seen); } } };
}

test('솔리오가 앞으로 나온 때마다 한 번만 읽는다. 앞에 있는 동안에는 몇 번을 부탁해도 다시 읽지 않는다', async () => {
  const { s, raw } = rig(SEOYEON);
  assert.equal(await raw.look('a'), null);
  assert.deepEqual([s.reads, s.asked], [0, []], '앞으로 나온 적이 없다');
  raw.front(); s.front = false;
  assert.equal(await raw.look('a'), null);
  assert.deepEqual([s.reads, s.asked], [0, []], '그사이 뒤로 가셨다');
  s.front = true;
  assert.deepEqual(await raw.look('a'), { text: SEOYEON, print: (await ask).copyPrint(SEOYEON) });
  s.text = PRICE;
  for (let i = 0; i < 3; i++) assert.equal(await raw.look('a'), null);
  assert.equal(s.reads, 1);
  raw.front();
  assert.equal((await raw.look('a')).text, PRICE);
});

test('비밀번호 관리 앱이 살피지 말라고 표시한 글은 열어 보지도 않는다', async () => {
  for (const mark of PRIVATE) {
    const { s, copies } = rig(SEOYEON);
    s.marks = [mark];
    assert.equal(await copies.look('a'), null);
    assert.equal(s.reads, 0);
  }
  assert.ok(PRIVATE.every(f => /^electron application\/osclipboard;format="[^"]+"$/.test(f)));
});

test('이미 본 글, 문의일 수 없는 글, 아주 긴 글은 돌려주지 않는다', async () => {
  const { copyPrint } = await ask, { s, copies } = rig(SEOYEON);
  assert.equal(await copies.look('a', [copyPrint(SEOYEON)]), null);
  // 띄어쓰기와 줄바꿈만 다른 같은 글도 본 글이다
  assert.equal(await copies.look('a', [copyPrint(SEOYEON.replace(/ /g, '\n'))]), null);
  for (const text of ['', '서울시 마포구 월드컵북로 12길 34', '인증번호 [482913]를 입력해 주세요', `${SEOYEON}\n${'가'.repeat(2000)}`]) { s.text = text; assert.equal(await copies.look('a'), null, text.slice(0, 20)); }
  s.text = null;
  assert.equal(await copies.look('a'), null);
  // 끝까지 읽어 본 글은 앱을 켜 둔 동안 다시 돌려주지 않는다. 다른 글을 복사하면 그 글을 읽는다
  s.text = PRICE;
  copies.done((await copies.look('a')).print);
  assert.equal(await copies.look('a'), null);
  s.text = SEOYEON;
  assert.equal((await copies.look('a')).text, SEOYEON);
});

test('둘이 나눈 대화를 복사했으면 손님의 말만 돌려준다. 지문은 복사한 글 그대로의 것이라 다시 꺼내도 또 들어오지 않는다', async () => {
  const { copyPrint } = await ask, { copies } = rig(TALK), got = await copies.look('a');
  assert.equal(got.text, '[김서연] [오전 8:12] 안녕하세요 사장님\n[김서연] [오전 8:12] 토요일 3시에 딸기 케이크 1호 하나 될까요?\n[김서연] [오전 8:21] 생일 축하해로 부탁드려요');
  assert.equal(got.print, copyPrint(TALK));
  assert.equal(await copies.look('a', [got.print]), null);
});

test('다른 계정으로 바꿔 들어오면 앞 계정에서 복사한 글은 다시 보여도 쓰지 않고, 넣지 않았다고 한 번만 알린다. 처음 로그인은 바꾼 것이 아니다', async () => {
  const { s, copies } = rig(SEOYEON), other = { other: true };
  assert.equal((await copies.look('a')).text, SEOYEON);
  assert.deepEqual([await copies.look('b'), await copies.look('b')], [other, null]);
  s.text = PRICE;
  assert.equal((await copies.look('b')).text, PRICE);
  // 다른 글을 복사하셨으면 앞 계정의 글은 사라졌다. 같은 글을 다시 복사하신 것은 이 회원이 하신 것이다
  s.text = SEOYEON;
  assert.equal((await copies.look('b')).text, SEOYEON);
  // 돌아온 계정에서도 처음 보이는 글은 넘긴다. 문의로 보이지 않는 글이었으면 아무 말도 하지 않는다
  assert.deepEqual(await copies.look('a'), other);
  copies.member('b'); s.text = '내일 3시에 회의실에서 봬요';
  assert.equal(await copies.look('b'), null);
  s.text = PRICE;
  assert.equal((await copies.look('b')).text, PRICE);
});

test('앱을 껐다 켜는 사이 다른 계정으로 바뀌어도 안다. 이 PC에는 회원 번호와 글의 지문만 남는다', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-member-')), file = path.join(root, 'solio', 'copy-member.json'), start = () => rig(SEOYEON, root).copies;
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal((await start().look('member-one')).text, SEOYEON, '이 PC에서 처음 로그인한 회원이다');
  assert.equal((await start().look('member-one')).text, SEOYEON, '같은 회원이 앱을 다시 켰다');
  assert.deepEqual(await start().look('member-two'), { other: true }, '앞 회원이 복사한 글이 남아 있다');
  assert.equal(await start().look('member-two'), null, '다시 켜도 그 글은 앞 회원의 것이다');
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /member|딸기/);
  fs.writeFileSync(file, '{"who":');
  assert.deepEqual(await start().look('member-two'), { other: true }, '누구인지 읽지 못했으면 넣지 않는다');
});

test('바꿔 들어온 그 자리에서 앞 계정의 글을 알아 둔다. 그 뒤에 처음 복사하신 문의부터 바로 받는다', async () => {
  const { s, raw } = rig(PRICE);
  raw.front(); await raw.look('a');
  raw.member('b');
  assert.deepEqual(await raw.look('b'), { other: true }, '솔리오를 새로 꺼내지 않았어도 한 번 본다');
  s.text = SEOYEON; raw.front();
  assert.equal((await raw.look('b')).text, SEOYEON);
});

test('읽을 채비를 하는 사이 솔리오를 뒤로 보내셨거나 계정이 바뀌면 읽지 않는다', async () => {
  for (const leave of [r => { r.s.front = false; }, r => r.raw.member('b')]) {
    let go;
    const r = rig(SEOYEON, '', () => new Promise(done => { go = () => done(ask); }));
    r.raw.front();
    const look = r.raw.look('a');
    leave(r); go();
    assert.deepEqual([await look, r.s.reads], [null, 0]);
  }
});

test('앞 계정에서 한 번도 보지 않았어도 바뀐 것을 안다. 로그아웃했다가 같은 계정으로 돌아온 것은 바뀐 것이 아니다', async () => {
  const { s, copies } = rig(SEOYEON);
  copies.member('a'); copies.member(undefined); copies.member('b');
  assert.deepEqual(await copies.look('b'), { other: true }, 'a에서 복사한 글이다');
  s.text = PRICE;
  assert.equal((await copies.look('b')).text, PRICE);
  copies.member(null); copies.member('b');
  s.text = '딸기 케이크 2호 얼마예요?';
  assert.equal((await copies.look('b')).text, '딸기 케이크 2호 얼마예요?');
  // 바꿔 들어올 때 비밀번호를 복사하셨으면 앞 계정의 글은 이미 사라졌다. 그 뒤에 처음 복사하신 문의를 놓치지 않는다
  copies.member('c'); s.marks = [PRIVATE[0]]; s.text = '비밀번호';
  assert.equal(await copies.look('c'), null);
  s.marks = []; s.text = PRICE;
  assert.equal((await copies.look('c')).text, PRICE);
});

test('앱이 손님께 보내시라고 복사해 드린 글은 받은 문의로 되돌아오지 않는다', async () => {
  const { s, copies } = rig(SEOYEON);
  await copies.own(SEOYEON);
  assert.equal(await copies.look('a'), null);
  s.text = PRICE;
  assert.equal((await copies.look('a')).text, PRICE);
});

test('클립보드를 읽다가 틀어져도 멈추지 않고 다음에 다시 읽는다', async () => {
  let bad = true;
  const copies = createCopyCatch({ clipboard: { has: async () => false, readText: async () => { if (bad) throw Error('busy'); return SEOYEON; } } });
  copies.front();
  assert.equal(await copies.look('a'), null);
  bad = false; copies.front();
  assert.equal((await copies.look('a')).text, SEOYEON);
});

/* ── 업무 창구를 지나 ── */
test('켜 두신 회원의 글만 본다. 처음에는 꺼져 있고, 켜 두신 것은 앱을 다시 켜도 그대로이며 다른 회원에게는 닿지 않는다', async t => {
  const s = pc(t);
  s.clock.at = NINE;
  let app = s.launch();
  const reads = () => app.state.clip.reads, off = { ok: true, copied: null, off: true };
  for (let i = 0; i < 3; i++) assert.deepEqual(await app.copied(SEOYEON), off);
  assert.equal(reads(), 0);
  // 켜고 끄는 일로는 보고 계신 카드의 판이 바뀌지 않는다
  const { revision } = await app.today();
  assert.deepEqual(await app.copying(), { ok: true, on: true });
  assert.equal((await app.today()).revision, revision);
  // 켜신 그 자리에서 한 번 보고, 앞에 있는 동안에는 다시 보지 않는다
  const ask = () => app.ops.run({ action: 'copied', seen: [] });
  assert.equal((await ask()).copied.text, SEOYEON);
  app.state.clip.text = PRICE;
  assert.deepEqual([await ask(), await app.copying(), await ask(), reads()], [{ ok: true, copied: null }, { ok: true, on: true }, { ok: true, copied: null }, 1]);
  // 다른 회원은 켜 두신 적이 없다. 켜시더라도 앞 회원이 복사한 글은 넘기지 않고, 넣지 않았다고만 알린다
  app.login('member-two-456');
  assert.deepEqual(await app.copied(PRICE), off);
  await app.copying();
  assert.deepEqual([await ask(), reads()], [{ ok: true, copied: null, other: true }, 2]);
  app.login('member-one-123'); app.state.clip.text = '회의록';
  assert.deepEqual(await ask(), { ok: true, copied: null });
  app.kill();
  // 다시 켜도 그대로다. 끄시면 그 자리에서 듣는다
  app = s.launch();
  assert.equal((await app.copied(SEOYEON)).copied.text, SEOYEON);
  assert.deepEqual(await app.copying(false), { ok: true, on: false });
  assert.deepEqual([await app.copied(PRICE), reads()], [off, 1]);
  for (const on of ['예', 1, null]) assert.equal((await app.ops.run({ action: 'copied', on })).code, 'VALUE');
});

test('손님 글을 복사하고 솔리오를 꺼내면 메일과 같은 답장과 견적이 써 있다. 앱은 그 글을 남기지 않는다', async t => {
  const s = pc(t);
  s.clock.at = NINE;
  const app = s.launch(); await app.copying();
  const r = await app.copied(SEOYEON);
  assert.equal(r.ok, true, r.message);
  assert.deepEqual([r.copied.text, r.copied.print], [SEOYEON, (await ask).copyPrint(SEOYEON)]);
  // 한 번 넘긴 글은 화면이 지문을 잊어도 앱을 켜 둔 동안 또 넘기지 않는다
  assert.equal((await app.copied(SEOYEON)).copied, null);
  const { answer } = r.copied.note;
  assert.deepEqual([answer.order.item, answer.order.date, answer.order.time], ['딸기 케이크 1호', '2026-12-26', '15:00']);
  assert.deepEqual([answer.kind, answer.quote], ['quote', { label: '딸기 케이크 1호, 12월 26일 토요일 오후 3시', amount: 45000 }]);
  assert.match(answer.text, /^안녕하세요, 몽글 케이크입니다\. 문의 주셔서 감사합니다\.\n12월 26일 토요일 오후 3시에 딸기 케이크 1호 가능합니다\. 금액은 45,000원입니다\./);
  // 글은 어느 파일에도 남지 않는다
  await app.work('open');
  const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const f of files(s.root)) assert.ok(!fs.readFileSync(f, 'utf8').includes('딸기 케이크 1호 하나'), path.basename(f));
});

test('문의로 보이지 않는 글은 본체를 나가지 않고, 가게 자료도 새로 살피지 않는다', async t => {
  const s = pc(t);
  s.clock.at = NINE;
  const app = s.launch(); await app.copying();
  let looked = 0;
  const { opsSnapshot } = app.estimate;
  app.estimate.opsSnapshot = (...a) => { looked++; return opsSnapshot(...a); };
  assert.deepEqual(await app.copied('내일 3시에 회의실에서 봬요. 회의록 부탁드립니다'), { ok: true, copied: null });
  assert.equal(looked, 0);
  // 글의 생김새만으로는 모르고 읽어 본 뒤에야 아닌 줄 안 것도 돌려주지 않는다
  assert.deepEqual(await app.copied('이거 어떻게 켜요?'), { ok: true, copied: null });
  // 앞서 한 주문을 물리거나 바꾸려는 말은 문의처럼 보여도 새 문의의 카드를 열지 않는다
  for (const text of ['어제 산 케이크가 녹아서 왔어요. 환불 되나요?', '26일 예약한 김서연인데요 시간을 4시로 바꿀 수 있을까요?']) assert.deepEqual(await app.copied(text), { ok: true, copied: null }, text);
  app.state.front = false;
  assert.deepEqual(await app.copied(SEOYEON), { ok: true, copied: null });
  app.state.front = true;
  for (const seen of [undefined, 'x', ['한글'], Array(25).fill('a')]) assert.equal((await app.ops.run({ action: 'copied', seen })).code, 'VALUE');
  app.state.owner = null;
  assert.equal((await app.copied(SEOYEON)).code, 'SIGN_IN_REQUIRED');
});

test('견적 비서 창에서 복사하거나 붙여 넣은 글은 받은 문의로 되돌아오지 않는다. 그 뒤에 복사해 오신 손님 글은 그대로 받는다', async t => {
  const s = pc(t);
  s.clock.at = NINE;
  const app = s.launch(); await app.copying();
  assert.equal((await app.estimate.open()).ok, true);
  assert.deepEqual(await app.inWindow('ownCopy', { text: SEOYEON }), { ok: true });
  assert.deepEqual(await app.copied(SEOYEON), { ok: true, copied: null });
  assert.equal((await app.copied(PRICE)).copied.text, PRICE);
});

test('붙여 넣은 글도 같은 답장을 받는다. 이미 있는 주문에 온 말과 취소하는 말에는 답장을 쓰지 않는다', async t => {
  const s = pc(t);
  s.clock.at = NINE;
  const app = s.launch(), read = async text => (await app.work('parse', { text })).response;
  const price = await read(PRICE);
  assert.deepEqual([price.answer.kind, price.answer.quote, price.answer.order], ['ask', null, null]);
  assert.match(price.answer.text, /초코 케이크 1호는 42,000원입니다\./);
  assert.equal((await read('토요일 주문 취소할게요')).answer, undefined);
  // 손님이 말한 때가 쉬는 날이면 되는 때를 골라 여쭙는다
  const shut = await read('일요일 오후 2시에 딸기 케이크 1호 하나 될까요?');
  assert.equal(shut.answer.kind, 'offer');
  assert.match(shut.answer.text, /쉬는 날입니다/);
});

test('써 둔 견적을 그대로 장부에 적으면 손님이 답할 주소가 나온다', async t => {
  const s = pc(t);
  s.clock.at = NINE;
  const app = s.launch(); await app.copying();
  const { answer } = (await app.copied('딸기 케이크 1호 하나, 초코 케이크 1호 하나 토요일 오후 3시에 될까요?')).copied.note;
  assert.equal(answer.quote.amount, 87000);
  const r = await app.work('issue', { ...answer.order, approved: true, source: '대화 입력' });
  assert.match(r.response.link, /^https:\/\/synk\.im\/shift\/solio\/confirm\/#/);
  const [row] = r.model.daily.ledger.rows;
  assert.deepEqual([row.amount, row.source || r.model.orders?.[0]?.source], [87000, '대화 입력']);
});
