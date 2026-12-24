'use strict';
/* 「가게 업무」 방의 확인 도구(tools/solio-work-browser-qa.cjs)와 시험(tests/solio-work-room.test.mjs)이 함께 쓰는 가게(2026-12-22).
   진짜 본체(src/solio-ops-host.cjs)를 임시 폴더에 세우고, 여러 처지의 주문과 돈, 손님, 할 일을 심는다. 시계는 앞으로만 간다 */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const { createHash } = require('node:crypto'), { EventEmitter } = require('node:events');
const { createOps } = require('../../src/solio-ops-host.cjs'), { createShopHours } = require('../../src/solio-shop-hours.cjs');
const CANON = { identity: { industry: '케이크 공방' }, essence: { products: '딸기 케이크, 치즈 케이크', pricing: '딸기 케이크 1호 42,000원;치즈 케이크 1호 39,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간;시간당 제작 한도: 2개;휴무일: 일요일' } };

/* 지금 보고 있는 가게의 표시. 장부에 적는 일에는 이것을 함께 보낸다 */
const shopOf = async api => (await api.run({ action: 'studio', revision: (await api.snapshot()).data.revision, payload: '{"cmd":"open"}' })).model.shop;
/* 임시 폴더에 세운 가게 하나. 시계는 앞으로만 간다. kept를 주면 앞서 세운 그 자리를 그대로 다시 쓴다(눌러 보는 틀, tools/solio-day-preview.cjs). threads에는 견적 비서가 읽어 온 메일을 넣는다 */
function shop(name, folder, canon = CANON, kept = '') {
  const home = kept || fs.mkdtempSync(path.join(os.tmpdir(), `solio-work-${name}-`)), clock = { at: new Date(2026, 11, 22, 9) }, saved = [], threads = [];
  const place = title => { const at = path.join(home, title); if (kept && fs.existsSync(at)) return at; fs.mkdirSync(at); for (const [file, text] of Object.entries(folder || {})) fs.writeFileSync(path.join(at, `${file}.csv`), text); return at; };
  let data = place('우리 가게 자료');
  const getAuthState = () => ({ signedIn: true, account: { synk_user_id: 'qa-owner' }, sessionGeneration: 1 }), hours = createShopHours({ userData: home, getAuthState });
  const api = createOps({ userData: home, getAuthState, saveHours: (value, today) => hours.save(value, today), now: () => new Date(clock.at),
    pick: async a => (saved.push(a), { path: a === 'connect' ? data : home, online: false }), open: async () => '', readApp: async () => ({ plan: { ok: true, canon }, estimate: { ok: true, data: { boxes: [], threads } }, hours: await hours.snapshot() }) });
  let revision = '', shopKey = '';
  // 화면이 먼저 적어 판이 바뀌었으면 새로 읽고 한 번 더 보낸다
  const run = async (input, again = true) => { revision ||= (await api.snapshot()).data.revision; const r = await api.run({ ...input, revision }); if (r.code === 'STALE' && again) { revision = ''; return run(input, false); } if (!r.ok) throw Error(`${input.action} ${input.payload || ''}: ${r.message}`); revision = r.revision || r.data.revision; if (r.model) shopKey = r.model.shop; return r; };
  const open = () => run({ action: 'studio', payload: '{"cmd":"open"}' }), studio = async (cmd, value = {}) => { if (cmd === 'open') return open(); if (!shopKey) await open(); return run({ action: 'studio', payload: JSON.stringify({ cmd, value, shop: shopKey }) }); };
  const on = (day, hour = 9, minute = 0) => { const [y, m, d] = day.split('-').map(Number); clock.at = new Date(y, m - 1, d, hour, minute); revision = ''; };
  return { api, clock, home, data, saved, threads, hours, run, studio, on, move: title => { data = place(title); }, daily: (section, input) => studio('daily', { section, input }), to: (d, hour, minute) => on(`2026-12-${d}`, hour, minute), done: () => fs.rmSync(home, { recursive: true, force: true }) };
}
/* 업무 폴더에 넣은 메일 원본 하나. direction은 발신이나 수신이고, 같은 job과 direction으로 다시 부르면 앞 메일을 새 메일로 바꾼다 */
function mail(s, job, direction, at, body) {
  const dir = path.join(s.data, '메일', direction, job);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'mail.eml'), ['From: Guest <guest@example.com>', 'Subject: Booking', `Date: ${at.toUTCString()}`, `Message-ID: <${job}-${direction === '발신' ? 'out' : 'in'}-${at.getTime()}@example.com>`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', body, ''].join('\r\n'));
}
/* 여러 처지의 주문: 늦은 것, 오늘 건넬 것, 다시 연락할 것, 보낼 것, 바꿔 달라는 것, 메일로 답이 온 것, 기다리는 것, 건넬 예정, 건넸지만 덜 받은 것, 지난 것.
   두 달 동안 두 주마다 오던 손님과 달마다 나가는 돈, 이번 달 목표도 함께 심는다 */
async function seed(s) {
  s.on('2026-11-10');
  await s.run({ action: 'connect' });
  await s.studio('open');
  const known = new Set();
  const make = async (item, price, count, date, time, more = {}) => { const rate = more.rate || 0, { model } = await s.studio('issue', { item, price, count, date, time, terms: more.terms || '', image: '', rush: !!rate, rate, leadMinutes: null, source: more.source || '대화 입력', approved: true, checkedDifference: '' }), o = model.orders.find(x => !known.has(x.id)); known.add(o.id); return o; };
  const key = o => ({ id: o.id, version: o.version, approved: true }), edit = (o, v) => s.daily('ledger', { ...key(o), ...v }), sent = o => edit(o, { op: 'sent' }), ok = o => s.studio('accept', { ...key(o), manual: true, paymentChecked: true });
  const grow = (o, v) => s.daily('growth', { ...key(o), ...v }), person = (code, memo) => s.daily('ledger', { op: 'customer', code, memo, edit: false });
  const spent = async (title, amount, date) => { const { model } = await s.daily('finance', { op: 'event', title, kind: '지출', amount, date }); await s.daily('finance', { op: 'settle', id: model.daily.finance.events.find(e => e.title === title && e.date === date).id, approved: true }); };
  await person('동네 꽃집', '리본은 연한 색으로');
  await s.daily('finance', { op: 'balance', balance: 900000, date: '2026-11-01' });
  await spent('예약 앱 이용료', 19900, '2026-11-05');
  for (const day of ['2026-11-10', '2026-11-24', '2026-12-08']) {
    s.on(day);
    const o = await make('치즈 케이크 1호', 39000, 2, day, '16:00');
    await sent(o); await ok(o); await edit(o, { op: 'link', code: '동네 꽃집' }); await grow(o, { op: 'tag', channel: '인스타그램' });
    await edit(o, { op: 'deliver', date: day, rest: true }); await grow(o, { op: 'cost', material: 24000, minutes: 100, revision: 0, hour: 12000, extra: 4000 });
  }
  await spent('예약 앱 이용료', 19900, '2026-12-05');
  s.to(17);
  await person('단골 01', '견과류를 못 드심. 초는 늘 두 개');
  await person('회사 간식', '매달 마지막 주에 주문');
  const owing = await make('딸기 케이크 1호', 42000, 2, '2026-12-18', '13:00'); await sent(owing); await ok(owing); await edit(owing, { op: 'payment', paid: 60000, due: '2026-12-29', received: '2026-12-17' }); await edit(owing, { op: 'link', code: '회사 간식' });
  const late = await make('딸기 케이크 1호', 42000, 1, '2026-12-21', '13:00'); await sent(late); await ok(late); await edit(late, { op: 'payment', paid: 42000, due: '', received: '2026-12-17' });
  const old = await make('치즈 케이크 1호', 39000, 2, '2026-12-19', '11:00'); await sent(old); await ok(old); await edit(old, { op: 'payment', paid: 78000, due: '', received: '2026-12-17' }); await edit(old, { op: 'link', code: '회사 간식' });
  const off = await make('딸기 케이크 1호', 42000, 2, '2026-12-23', '10:00', { terms: '예약금 10,000원 입금 뒤 제작' }); await sent(off); await ok(off); await edit(off, { op: 'payment', paid: 10000, due: '', received: '2026-12-17' }); await edit(off, { op: 'cancel', refundChecked: true, refund: 10000 });
  s.to(18, 10);
  const quiet = await make('딸기 케이크 1호', 42000, 2, '2026-12-26', '14:00'); await sent(quiet);
  s.to(19, 12);
  await edit(old, { op: 'deliver', rest: 0 });
  await edit(owing, { op: 'deliver', date: '2026-12-18' });
  const less = await make('미니 케이크', 18000, 2, '2026-12-19', '17:00'); await sent(less); await ok(less); await edit(less, { op: 'payment', paid: 10000, due: '', received: '2026-12-19' });
  const now = await make('치즈 케이크 1호', 39000, 1, '2026-12-22', '15:00', { terms: '예약금 20,000원 입금 뒤 제작' }); await sent(now); await ok(now); await edit(now, { op: 'payment', paid: 20000, due: '2026-12-22', received: '2026-12-19' }); await edit(now, { op: 'link', code: '단골 01' });
  const next = await make('딸기 케이크 1호', 42000, 1, '2026-12-23', '11:00'); await sent(next); await ok(next); await edit(next, { op: 'payment', paid: 42000, due: '', received: '2026-12-19' }); await edit(next, { op: 'link', code: '단골 01' });
  s.to(21, 16);
  await edit(less, { op: 'deliver', date: '2026-12-19' });
  const heard = await make('딸기 케이크 1호', 42000, 1, '2026-12-28', '11:00', { source: '메일' });
  mail(s, 'T1', '발신', new Date(2026, 11, 21, 16, 10), (await s.studio('link', { id: heard.id, version: heard.version })).response.link);
  mail(s, 'T1', '수신', new Date(2026, 11, 21, 19), '네, 이대로 부탁드립니다.');
  const wait = await make('딸기 케이크 1호', 42000, 1, '2026-12-28', '16:00', { rate: 10, terms: '레터링 없음' }); await sent(wait);
  const change = await make('치즈 케이크 1호', 39000, 1, '2026-12-24', '17:00'); await sent(change);
  const link = (await s.studio('link', { id: change.id, version: change.version })).response.link, body = link.split('#')[1];
  await s.studio('accept', { ...key(change), reply: `솔리오 수정 요청 ${change.id} ${change.version}판\n${createHash('sha256').update(body).digest('hex').slice(0, 32)}\n내 요청 두 시간 일찍 받을 수 있을까요?` });
  s.to(22, 8, 30);
  await make('딸기 케이크 1호', 42000, 1, '2026-12-24', '12:00', { source: '카톡 캡처' });
  await s.daily('finance', { op: 'balance', balance: 320000, date: '2026-12-20' });
  await s.daily('finance', { op: 'event', title: '월세', kind: '지출', amount: 550000, date: '2026-12-26' });
  await s.daily('finance', { op: 'event', title: '포장 상자', kind: '지출', amount: 48000, date: '2026-12-21' });
  await s.daily('finance', { op: 'event', title: '원데이 수업', kind: '수입', amount: 120000, date: '2026-12-27' });
  await s.daily('growth', { op: 'goal', net: 1500000, fixed: 550000, unit: null });
  await s.daily('routine', { op: 'add', industry: '공방', title: '크림과 과일 발주', steps: ['남은 재료 세기', '거래처에 수량 보내기', '들어올 시각 확인'], every: 7, date: '2026-12-22' });
  const { model } = await s.daily('routine', { op: 'add', industry: '공방', title: '작업대와 오븐 청소', steps: ['오븐 비우기', '닦기'], every: 14, date: '2026-12-29' }), job = model.daily.routine.jobs.find(j => j.next === '2026-12-22');
  await s.daily('routine', { op: 'check', id: job.id, next: job.next, index: 0, checked: true });
  await s.daily('setup', { op: 'apply', industry: '공방', prices: [{ item: '레터링 추가', price: 5000 }, { item: '미니 케이크', price: 18000 }], bookings: [{ id: 'R01', item: '원데이 수업', date: '2026-12-27', time: '10:00', count: 4, amount: 120000 }], stock: [], approved: true });
  const train = { sheet: '주문', filter: '', period: '전체', group: '품목', value: '수량', sort: '높은 순', day: 1 }, seen = await s.studio('train', { op: 'preview', spec: train });
  await s.studio('train', { op: 'save', spec: train, stamp: seen.response.training.stamp });
  s.to(22, 9);
}
const FOLDER = { 주문: '주문번호,거래처,품목,수량,단위,상태\n01,동네 카페,쿠키,30,개,접수\n02,동네 카페,마들렌,20,개,접수\n03,꽃집,미니 케이크,4,개,완료\n',
  견적: '건번호,고객,판,날짜,상태,합의내용,금액,통화\nA-7,회사 간식,1,2026-12-10,확정,12월 간식 상자 20개,360000,KRW\n', 입금: '거래번호,건번호,날짜,구분,금액,통화,원거래번호\nP1,A-7,2026-12-11,입금,100000,KRW,\n',
  취소자리: '자리번호,날짜,시작,종료,상태\nS1,2026-12-24,14:00,15:30,취소\n', 대기자: '대기번호,자리번호,고객,날짜,시작,종료,순서,동의,상태,응답기한\nW1,S1,단골 02,2026-12-24,14:00,15:30,1,예,대기,\n' };
/* 손님이 확인 주소에서 돌려보내는 글 */
const replyText = (o, link, say = '') => `솔리오 ${say ? '수정 요청' : '조건 확인'} ${o.id} ${o.version}판\n${createHash('sha256').update(link.split('#')[1]).digest('hex').slice(0, 32)}${say ? `\n내 요청 ${say}` : ''}`;
/* 같은 Wi-Fi에 있는 휴대폰 한 대. 진짜 포트를 열지 않고 본체(src/solio-daily-pair.cjs)의 요청 처리 함수를 바로 부른다. 끝나면 done으로 되돌린다 */
function phone(ips = ['192.168.0.12']) {
  const qr = require.resolve('../../src/solio-daily-qr.cjs'), grid = require(qr), was = [os.networkInterfaces, http.createServer];
  let handle = null, url = null;
  const p = {
    ips,
    async ask(at, token, value = {}) {
      const body = Buffer.from(JSON.stringify(value)), res = { writeHead(code) { this.code = code; }, end(text) { this.text = text; } };
      await handle({ method: 'POST', url: at, headers: { host: url.host, origin: url.origin, 'x-pair': token, 'content-type': 'application/json', 'content-length': body.length }, socket: { remoteAddress: '192.168.0.20' }, async* [Symbol.asyncIterator]() { yield body; } }, res);
      return { code: res.code, ...JSON.parse(res.text || '{}') };
    },
    join: () => p.ask('/join', url.hash.slice(1)),
    done() { [os.networkInterfaces, http.createServer] = was; require.cache[qr].exports = grid; },
  };
  os.networkInterfaces = () => ({ wifi: p.ips.map(address => ({ family: 'IPv4', internal: false, address })) });
  http.createServer = (options, fn) => { handle = fn; return Object.assign(new EventEmitter(), { listen(port, ip, ok) { ok(); }, address: () => ({ port: 4321 }), setTimeout() {}, close() {}, closeAllConnections() {}, unref() {} }); };
  require.cache[qr].exports = text => { url = new URL(text); return grid(text); };
  return p;
}
module.exports = { CANON, FOLDER, shop, shopOf, seed, mail, phone, replyText };
