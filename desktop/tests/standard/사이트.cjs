'use strict';
/* 카드 「내 사이트」의 상황 시험. 앱에 실리는 카드와 점검 부품을 그대로 쓰고, 이름 풀이와 접속만 흉내 낸다. 바깥으로 나가는 연결은 하나도 없다
   w.site[주소]에 그 사이트가 어떻게 답할지를 적는다: {status, days(인증서가 며칠 남았나), error(접속 오류 이름), headers}. 적지 않은 주소는 잘 열린다 */
const {EventEmitter} = require('node:events'), fs = require('node:fs'), path = require('node:path');
const {need, A, B, MIN, HOUR, DAY, home, until, gate, oops, world, memberFile, cut, readJson, put, ko, lastLog, on, stateOf} = require('./세상.cjs');
const {createChecker, checkUrl, cleanLabel, LIMITS} = need('site-check.cjs'), siteCard = need('cards/site-watch.cjs'), {sitesOf} = siteCard;

const ID = 'site-watch', SHOP = 'https://shop.example.com/', BLOG = 'https://blog.example.com/', WARN = 1, URGENT = 2;
const HOOK = 'https://old.example.com/?token=' + 'q'.repeat(12); // 옛 판이 저장한, 열쇠가 든 주소
/* 가짜 접속. 인터넷이 끊겼으면 이름 풀이부터 되지 않고, 카페 와이파이의 로그인 화면(portal)은 모든 이름을 안쪽 주소로 답한다.
   이름은 바르게 답하고 http만 가로채 제 화면으로 답하는 곳도 있다. 그때는 w.cafe에 그 답을 적는다. https는 그 사이트의 인증서가 아니라 걸리고, 카페의 로그인 화면(login.cafe.example)만 제 인증서로 열린다 */
function net(w) {
  w.asks = []; w.site = {};
  const lookup = async () => { if (w.net === 'off') throw oops('ENOTFOUND'); return [{address: w.net === 'portal' && !w.cafe ? '192.168.0.1' : '93.184.216.34', family: 4}]; };
  const requestImpl = (url, opts, cb) => {
    const req = new EventEmitter();
    req.end = () => opts.lookup(url.hostname, {all: true}, async error => {
      w.asks.push(url.href);
      if (w.hold) await w.hold.wait;
      let r = w.net === 'portal' && w.cafe ? (url.hostname === 'login.cafe.example' ? {} : url.protocol === 'https:' ? {error: 'ERR_TLS_CERT_ALTNAME_INVALID'} : w.cafe) : w.site[url.href] ?? {}; if (Array.isArray(r)) r = r.length > 1 ? r.shift() : r[0]; // 배열이면 부를 때마다 차례로
      const cert = {valid_to: new Date(w.t + (r.days ?? 90) * DAY).toUTCString(), subjectaltname: 'DNS:' + url.hostname, infoAccess: {'CA Issuers - URI': ['http://ca.example.com/r.crt']}}, socket = Object.assign(new EventEmitter(), {getPeerCertificate: () => cert});
      req.emit('socket', socket); socket.emit('secure'); // 인증서는 믿을 수 있는지 가리기 앞에 받는다
      if (error || r.error) return req.emit('error', error ?? oops(r.error));
      cb({statusCode: r.status ?? 200, headers: r.headers ?? {}, socket, destroy() {}});
    });
    return req;
  };
  return createChecker({lookup, requestImpl, trust: () => null, now: w.now, limits: {againMs: 1}});
}
const site = (u, w, more) => { w.probe ??= net(w); const s = w.wire(u, [siteCard({probe: w.probe, open: async url => { w.opened.push(url); }, ...more})]); return {...s, look: () => s.look(ID), turn: () => s.turn(ID), add: (url, label) => s.edit(ID, 'add', {url, label}), remove: id => s.edit(ID, 'remove', {id}), press: seen => s.press(ID, {seen}), skip: seen => s.answer(ID, 'skip', {seen}), tick: s.tick, raw: s}; };
const one = async (name, more) => { const w = world(), u = home(name), s = site(u, w, more); await s.add(SHOP, '내 가게'); return [w, s, await s.turn(), u]; };
const file = u => memberFile(path.join(u, 'SolioSiteProbe'), A), twin = u => memberFile(path.join(u, 'SolioSiteProbe'), A, '.copy.json'), broken = u => fs.readdirSync(path.join(u, 'SolioSiteProbe')).filter(f => f.includes('.broken-'));
const old = (items, more) => ({version: 1, seedRemoved: false, items, ...more}), row = (id, url, label) => ({id, url, label});
/* 옛 판의 앱이 이 파일을 열 수 있나(0.6.36까지의 규칙). 하나라도 꼴이 틀리면 통째로 깨진 것으로 본다 */
function oldOpens(f) {
  const text = fs.readFileSync(f, 'utf8'), d = JSON.parse(text), ids = new Set();
  return Buffer.byteLength(text) <= 65536 && Array.isArray(d.items) && d.items.length <= 10 && d.items.every(i => { try { return /^[\w-]{4,64}$/.test(i.id) && !ids.has(i.id) && ids.add(i.id) && !!checkUrl(i.url, {forStorage: false}) && !!cleanLabel(i.label, new URL(i.url)); } catch { return false; } });
}
const PORTALS = [{}, ...['http', 'https'].map(p => ({status: 302, headers: {location: p + '://login.cafe.example/'}}))]; // 그 자리에서 답하는 곳, 제 화면으로 옮겨 놓는 곳
const first = f => f.items[0], titles = f => f.items.map(i => i.say.title);

const SITES = {
  async '처음이라 적어 둔 주소가 없음'() {
    const w = world(), s = site(home('w1'), w), f = await s.turn(), did = await s.tick('open'), g = await s.look();
    return [`멈춤이 아니라 「${f.need?.word}」, 단추는 「${f.need?.do}」`, f.ok && f.state === 'first' && f.need.word === '주소 적기 전' && f.need.do === '내 사이트 주소 적기' && f.door === 'visits' && !did.length && !w.asks.length && g.state === 'first' && !g.why];
  },
  async '주소를 적으면 저절로 점검하고, 잘 열리면 부르지 않음'() {
    const w = world(), s = site(home('w2'), w); await s.add(SHOP, '내 가게'); await s.tick('edit'); const f = await s.look();
    return [`${titles(f)}. ${JSON.stringify(first(f).say.rows)}`, f.state === 'done' && first(f).state === 'fine' && first(f).button === null && first(f).say.title === '내 가게가 잘 열립니다' && f.left === 0 && w.asks.length === 1 && f.at === w.t];
  },
  async '사이트가 정말 멈추면 부르고, 눌러 열고, 살아나면 내려감'() {
    const [w, s, ok] = await one('w3'); w.site[SHOP] = {status: 503}; w.t += 7 * HOUR; await s.tick('open'); const f = await s.look(), i = first(f), x = await s.press(i.mark); w.site = {}; w.t += MIN; await s.tick('back'); const g = await s.look();
    return [`${i.say.title}. ${i.say.line} [${i.button}] ${w.opened}`, ok.state === 'done' && f.state === 'ready' && i.call === URGENT && i.button === '사이트 열기' && x.ok && w.opened.join() === SHOP && g.state === 'done' && first(g).say.title === '내 가게가 잘 열립니다'];
  },
  async '급한 것은 십오 분마다 그 주소만 다시 봄'() {
    const [w, s] = await one('w4'); await s.add(BLOG, '블로그'); w.site[SHOP] = {status: 500}; await s.turn(); w.asks.length = 0; w.t += 10 * MIN; await s.tick(); const early = w.asks.length; w.t += 6 * MIN; await s.tick(); const asked = [...new Set(w.asks)]; w.site = {}; w.t += 16 * MIN; await s.tick(); const f = await s.look();
    return [`10분 뒤에는 ${early}번, 16분 뒤에는 ${asked}만`, early === 0 && asked.join() === SHOP && f.state === 'done'];
  },
  async '껐다 켜는 잠깐의 고장은 고장이라 하지 않음'() {
    const [w, s] = await one('w5'), seen = []; for (const bad of [{status: 502}, {error: 'ECONNREFUSED'}, {error: 'ENOTFOUND'}]) { w.site[SHOP] = [bad, {status: 200}]; seen.push((await s.turn()).state); }
    return [`서버 오류, 거절, 이름 풀이가 한 번 삐끗: ${seen}`, seen.join() === 'done,done,done'];
  },
  async '답이 늦으면 세 번까지는 못 본 것, 그 뒤로는 답이 없다고 말함'() {
    const [w, s] = await one('w6'); w.site[SHOP] = {error: 'ETIMEDOUT'}; const a = await s.turn(); w.t += 6 * MIN; await s.tick(); const b = await s.look(); w.t += 11 * MIN; await s.tick(); const c = await s.look(); w.t += 16 * MIN; await s.tick(); const d = await s.look(), {mark} = first(d); w.site = {}; w.t += 16 * MIN; await s.tick(); const e = await s.look();
    return [`${ko(first(a))} / ${first(c).say.line}`, [a, b].every(f => f.state === 'done' && first(f).state === 'stopped' && first(f).value.status === 'ok' && f.missed === 1) && first(a).at === first(b).at && first(c).call === URGENT && /답이 없습니다/.test(first(c).say.line) && first(c).mark === mark && first(d).why === null && e.state === 'done' && first(e).state === 'fine'];
  },
  async '처음부터 막아 둔 곳은 고장이라 하지 않음'() {
    const w = world(), s = site(home('w7'), w); await s.add(SHOP, '내 가게'); const seen = [];
    for (const r of [{status: 403}, {status: 401}, {status: 429}, {status: 503, headers: {'cf-mitigated': 'challenge'}}]) { w.site[SHOP] = r; const f = await s.turn(); seen.push([f.state, first(f).state, first(f).button, f.blind]); }
    return [`볼 수 없음 ${seen.length}가지, 부르지 않음`, seen.every(x => x.join() === 'done,blind,,1')];
  },
  async '처음부터 막아 둔 곳이 고장이나 인증서 경고를 거침'() {
    const got = []; for (const [seenFirst, bad] of [[true, {error: 'ENOTFOUND'}], [true, {status: 500}], [true, {status: 403, days: 5}], [false, {error: 'ENOTFOUND'}]]) { const w = world(), s = site(home('w7b'), w); await s.add(SHOP, '내 가게'); w.site[SHOP] = {status: 403}; if (seenFirst) await s.turn(); w.site[SHOP] = bad; const f = await s.turn(); w.site[SHOP] = {status: 403}; const list = []; for (let i = 0; i < 3; i++) list.push(first(await s.turn()).state); got.push(first(f).state + ' ' + list); }
    const [w2, s2] = await one('w7c'); w2.site[SHOP] = {days: 5}; await s2.turn(); w2.site[SHOP] = {status: 403}; await s2.turn(); const g = await s2.turn(); // 열린 것을 정말 본 곳은 경고를 거친 뒤에도 말한다
    const w3 = world(), s3 = site(home('w7d'), w3); w3.site[SHOP] = {days: 5}; await s3.add(SHOP, '내 가게'); await s3.turn(); w3.site[SHOP] = {status: 403}; await s3.turn(); const h = await s3.turn(); // 처음 볼 때 이미 인증서가 끝나 가던, 열리는 곳
    return [`${got.join(' / ')}. 열린 적이 없으니 「갑자기 막습니다」라고 하지 않음`, got.every(x => x === 'ready blind,blind,blind') && first(h).call === WARN && /갑자기 접속을 막습니다/.test(first(h).say.title) && first(g).call === WARN && /갑자기 접속을 막습니다/.test(first(g).say.title)];
  },
  async '사람인지 묻는 화면으로 막아 둔 곳의 인증서가 끝나 감'() {
    const w = world(), s = site(home('w7e'), w), asks = {status: 200, headers: {'cf-mitigated': 'challenge'}}, got = []; await s.add(SHOP, '내 가게'); for (const days of [5, 90, 90, 90]) { w.site[SHOP] = {...asks, days}; got.push(first(await s.turn()).state); }
    return [`${got}. 화면을 본 적이 없으니 「갑자기 막습니다」라고 하지 않음`, got.join() === 'ready,blind,blind,blind'];
  },
  async '앞 판이 남긴 값에 열린 적이 있다는 표시가 없음'() {
    const w = world(), {prepare} = siteCard({probe: net(w)}), items = [row('aaaa', SHOP, '내 가게')], value = {status: 'ok', reason: null, http: 200, certUntil: null}, see = was => prepare({only: null, old: new Map([['aaaa', {stop: null, times: 0, ...was}]]), online: async () => true, progress() {}, signal: new AbortController().signal}, {items}); w.site[SHOP] = {status: 403};
    const [a] = await see({value}), [b] = await see({value, stop: 'REFUSED', times: 1});
    return ['잘 열린다고 적혀 있으면 열린 적이 있는 것임', a.missed === 'REFUSED' && b.value.turned === true];
  },
  async '막았다가 답이 늦음'() {
    const [w, s] = await one('w8b'), got = []; for (const r of [{status: 403}, {error: 'ETIMEDOUT'}, {error: 'ETIMEDOUT'}, {error: 'ETIMEDOUT'}]) { w.site[SHOP] = r; w.t += MIN; got.push(first(await s.turn()).state); }
    return [`${got}. 늦은 답이 세 번 이어져야 답이 없다고 말함`, got.join() === 'stopped,stopped,stopped,ready'];
  },
  async '막힘과 늦음이 번갈아 이어짐'() {
    const run = async (name, ways) => { const [w, s] = await one(name), got = []; for (const r of ways) { w.site[SHOP] = r; w.t += MIN; const i = first(await s.turn()); got.push(i.needs ? i.value.reason : i.state); } return got.join(); }, SHUT = {status: 403}, LATE = {error: 'ETIMEDOUT'};
    const a = await run('w8c', [SHUT, LATE, SHUT, LATE, SHUT]), b = await run('w8d', [LATE, SHUT, LATE, SHUT, LATE]);
    return [`${a} / ${b}. 까닭이 바뀌어도 다섯 번 이어지면 마지막에 본 대로 말함`, a === 'stopped,stopped,stopped,stopped,SHUT' && b === 'stopped,stopped,stopped,stopped,NO_ANSWER'];
  },
  async '인증서가 끝나 가는 곳이 막히면 두 가지를 함께 말함'() {
    const [w, s] = await one('w8e'), shut = days => { w.site[SHOP] = {status: 403, days}; }; w.site[SHOP] = {days: 10.5}; const a = await s.turn(); await s.skip(first(a).mark); // 저절로 연장된다고 아시고 넘기심
    shut(10.5); await s.turn(); const b = await s.turn(), i = first(b); await s.skip(i.mark); const quiet = await s.turn(); shut(3.2); const c = await s.turn(); w.lv = 0; w.t += 5 * DAY; const late = first(await s.look()).say.line; w.lv = 2; w.site[SHOP] = {}; const d = await s.turn(); shut(90); await s.turn(); await s.skip(first(await s.turn()).mark); const far = await s.turn(); shut(10.5); const near = await s.turn(); // 막힌 것만 아시고 넘기셨으면, 인증서가 끝나 가는 것은 새로 생긴 일이다
    return [`${i.say.title}. ${i.say.line} / ${late}`, far.left === 0 && near.left === 1 && first(near).call === WARN && b.left === 1 && /갑자기 접속을 막습니다/.test(i.say.title) && /보안 인증서도 (?:10|11)일 뒤 끝나니/.test(i.say.line) && quiet.left === 0 && i.call === WARN && c.left === 1 && first(c).call === URGENT && first(c).value.ending === 'SSL_ENDING' && /에 끝나기로 되어 있었으니/.test(late) && d.state === 'done'];
  },
  async '이 PC의 인터넷이 몇 초 끊긴 탓을 사이트 탓으로 돌리지 않음'() {
    const [w, s] = await one('w8f'), got = [], ask = async list => { w.site[SHOP] = list; w.asks.length = 0; const f = await s.turn(); got.push(`${first(f).state} ${w.asks.length}`); return f; };
    await ask([{error: 'ENOTFOUND'}, {error: 'ENOTFOUND'}, {}]); await ask([{error: 'ERR_TLS_CERT_ALTNAME_INVALID'}, {}]); await ask({error: 'ENOTFOUND'}); await ask({error: 'ENOTFOUND'}); // 정말 없어진 곳은 말하고, 이미 아는 고장은 다시 확인하지 않는다
    w.site[SHOP] = {}; await s.turn(); w.site[SHOP] = {error: 'ENOTFOUND'}; const push = w.asks.push; w.asks.length = 0; w.asks.push = v => { const n = push.call(w.asks, v); if (n === 1) w.net = 'off'; if (n === 4) w.net = 'ok'; return n; }; const f = await s.turn(); // 이어졌는지 보기도 전에 다시 물으면, 그사이 이어진 인터넷 탓에 사이트가 없어진 것이 된다
    return [`${got.join(' / ')}. 끊긴 채면 ${f.why?.key}`, got.join() === 'fine 3,fine 2,ready 4,ready 2' && f.why?.key === 'OFFLINE' && first(f).value.status === 'ok'];
  },
  async '중간 인증서를 빠뜨린 곳'() {
    const w = world(), s = site(home('w8g'), w); w.site[SHOP] = {error: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'}; await s.add(SHOP, '내 가게'); const f = await s.turn(), i = first(f), seen = sitesOf(await s.raw.peek(ID)); w.site[SHOP] = {status: 403}; await s.turn(); const g = await s.turn();
    return [`${i.say.title}. ${i.say.line}`, i.call === WARN && /빠진 것이 있습니다/.test(i.say.title) && /중간 인증서/.test(i.say.line) && i.button === '사이트 열기' && seen.items[0].result.status === 'warn' && first(g).state === 'blind'];
  },
  async '빠진 것이 있다는 말을 넘기셨어도 인증서가 끝나 가면 다시 부름'() {
    const w = world(), s = site(home('w8j'), w), got = []; await s.add(SHOP, '내 가게');
    for (const days of [90, 60, 10, 9, 3.2, -1]) { w.site[SHOP] = {error: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', days}; w.t += DAY; const i = first(await s.turn()); got.push(`${i.state} ${i.value.reason}`); if (i.needs) await s.skip(i.mark); }
    return [got.join(' / '), got.join() === 'ready SSL_CHAIN,skip SSL_CHAIN,ready SSL_EXPIRING,skip SSL_EXPIRING,ready SSL_ENDING,ready SSL_EXPIRED'];
  },
  async '답은 오는데 읽을 수 없는 꼴임'() {
    const [w, s] = await one('w8h'), got = []; w.site[SHOP] = {error: 'HPE_INVALID_HEADER_TOKEN'}; for (let i = 0; i < 3; i++) got.push(first(await s.turn())); const f = await s.look();
    return [`${got[2].say.title}. ${got[2].say.line}`, got.every(i => i.state === 'blind' && !i.needs) && f.left === 0 && /답하는 방식이/.test(got[2].say.line)];
  },
  async '막아 둔 곳이 고장 나 넘기신 뒤, 살아났다가 다시 고장 남'() {
    const w = world(), s = site(home('w8i'), w), at = async r => { w.site[SHOP] = r; w.t += DAY; return s.turn(); }; await s.add(SHOP, '내 가게'); await at({status: 403}); const a = await at({status: 503}); await s.skip(first(a).mark); const b = await at({status: 503}), c = await at({status: 403}), d = await at({status: 503});
    return [`${[a, b, c, d].map(f => first(f).state)}`, [a, b, c, d].map(f => first(f).state).join() === 'ready,skip,blind,ready'];
  },
  async '볼 수 있던 곳이 이어서 두 번 막으면 말함'() {
    const [w, s] = await one('w8'); w.site[SHOP] = {status: 403}; const a = await s.turn(); w.t += 6 * MIN; await s.tick(); const b = await s.look(), c = await s.turn(); w.site = {}; const d = await s.turn(); w.site[SHOP] = [{status: 403}, {status: 200}]; await s.turn(); const e = await s.turn();
    return [`${ko(first(a))} / ${first(b).say.title}`, a.state === 'done' && first(a).state === 'stopped' && b.state === 'ready' && first(b).call === WARN && first(c).mark === first(b).mark && first(b).button === '사이트 열기' && d.state === 'done' && first(e).state === 'fine'];
  },
  async '멈췄던 곳이 막는 것으로 바뀌어도 조용히 내려가지 않음'() {
    const [w, s] = await one('w9'); w.site[SHOP] = {status: 500}; await s.turn(); w.site[SHOP] = {status: 403}; const a = await s.turn(), b = await s.turn();
    return [titles(b).join(), a.state === 'ready' && first(a).call === URGENT && b.state === 'ready' && first(b).call === WARN];
  },
  async '보안 인증서가 끝나 감. 넘기셔도 사흘 앞에서는 한 번 더'() {
    const [w, s] = await one('w10'), say = []; w.site[SHOP] = {days: 14.5}; const a = await s.turn(); await s.skip(first(a).mark); w.site[SHOP] = {days: 13}; w.t += DAY; const b = await s.turn(); w.site[SHOP] = {days: 3.2}; w.t += 10 * DAY; const c = await s.turn(); say.push(first(c).say.line); w.site[SHOP] = {days: 0.2}; say.push(first(await s.turn()).say.line); w.site[SHOP] = {days: 90}; const d = await s.turn();
    return [`${first(a).say.title} / ${say.join(' / ')}`, first(a).call === WARN && b.state === 'done' && b.passed === 1 && c.state === 'ready' && first(c).call === URGENT && /^3일 뒤/.test(say[0]) && /^(?:오늘|내일)/.test(say[1]) && d.state === 'done' && !d.passed];
  },
  async '쉬게 하신 사이 인증서 날짜가 지남'() {
    const [w, s] = await one('w10b'); w.site[SHOP] = {days: 5}; await s.turn(); w.lv = 0; const say = []; for (const n of [5, 1, 7]) { w.t += n * DAY; const i = first(await s.look()); say.push(i.say.title + ' ' + i.say.line); }
    return [say.join(' / '), /오늘 끝나면/.test(say[0]) && say.slice(1).every(x => !/오늘|내일|일 뒤/.test(x) && /다시 점검해 주세요/.test(x))];
  },
  async '까닭마다 온전한 말과 누르실 것이 있음'() {
    const w = world(), s = site(home('w11'), w), bad = [], heads = new Set(); await s.add(SHOP, '내 가게');
    const ways = [{error: 'ENOTFOUND'}, {error: 'ECONNREFUSED'}, {status: 500}, {status: 404}, {status: 302, headers: {location: SHOP}}, {error: 'CERT_HAS_EXPIRED'}, {error: 'ERR_TLS_CERT_ALTNAME_INVALID'}, {error: 'DEPTH_ZERO_SELF_SIGNED_CERT'}, {error: 'ERR_SSL_WRONG_VERSION_NUMBER'}, {error: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'}, {days: 5}, {days: -1}];
    for (const r of ways) { w.site[SHOP] = r; const f = await s.turn(), i = first(f); heads.add(i.say.line); if (f.state !== 'ready' || !i.say.line || !i.say.line.endsWith('.') || i.button !== '사이트 열기' || /[·—]|undefined|null/.test(i.say.title + i.say.line)) bad.push(JSON.stringify(r)); }
    return [bad.length ? '걸림 ' + bad : `${ways.length}가지 고장, 저마다 다른 말 ${heads.size}가지`, !bad.length && heads.size === ways.length - 1];
  },
  async '점검 부품이 어긋난 답을 줌'() {
    const {good} = siteCard({}), v = more => ({status: 'ok', reason: null, http: 200, certUntil: null, ...more}), bad = [{reason: 'DNS'}, {status: 'warn', reason: 'DNS'}, {status: 'warn', reason: 'SSL_ENDING'}, {status: 'guarded', reason: 'HTTP_STATUS'}, {status: 'error', reason: 'SHUT'}, {status: 'error', reason: null}, {status: 'toString', reason: null}, {status: ['ok']}, {status: ['guarded'], reason: 'SHUT'}, {status: 'guarded', reason: 'SHUT', ending: 'SSL_ENDING'}, {status: 'guarded', reason: 'SHUT', certUntil: '2026-12-26', ending: '곧'}];
    return ['상태와 까닭이 맞지 않으면 잘 열린다고 하지 않고 못 본 것으로 둠', bad.every(x => good(v(x)) === false) && good(v()) && good(v({status: 'warn', reason: 'SSL_ENDING', certUntil: '2026-12-26'})) && good(v({status: 'guarded', reason: 'BLOCKED', http: null})) && good(v({status: 'error', reason: 'NO_ANSWER', http: null})) && good(v({status: 'warn', reason: 'SSL_CHAIN', http: null})) && good(v({status: 'guarded', reason: 'SHUT', certUntil: '2026-12-26', ending: 'SSL_ENDING'}))];
  },
  async '이 PC의 인터넷이 끊김'() {
    const [w, s, good] = await one('w12'), seen = [];
    for (const net of ['off', 'portal']) { w.net = net; w.t += 10 * MIN; const f = await s.turn(); seen.push([f.why?.key, f.why?.waits, first(f).value.status, f.at === good.at, f.missed].join()); }
    w.net = 'ok'; w.t += 2 * MIN; const did = await s.tick(), g = await s.look();
    return [`사이트가 문제라고 하지 않음. ${seen.join(' / ')}`, seen.every(x => x === 'OFFLINE,true,ok,true,0') && did.includes(ID) && g.state === 'done'];
  },
  async '방식 없이 적으신, 보안 연결이 없는 가게'() {
    const SAFE = 'https://oldshop.example.com/', PLAIN = 'http://oldshop.example.com/', got = [], open = async (typed, more) => { const w = world(), s = site(home('w28'), w); Object.assign(w.site, more); await s.add(typed, '옛 가게'); return [w, s, first(await s.turn())]; };
    for (const error of ['ECONNREFUSED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'ERR_SSL_WRONG_VERSION_NUMBER', 'ETIMEDOUT']) { const [, s, i] = await open('oldshop.example.com', {[SAFE]: {error}}); got.push(`${i.state} ${i.say.rows.map(r => r[1]).join()} ${sitesOf(await s.raw.peek(ID)).items[0].url}`); }
    const [w, s, i] = await open('oldshop.example.com', {[SAFE]: {error: 'ECONNREFUSED'}, [PLAIN]: {status: 500}}); await s.press(i.mark); // http로 여는 가게가 고장 났으면 http로 열어 드린다
    const [, , both] = await open('oldshop.example.com', {[SAFE]: {error: 'ERR_TLS_CERT_ALTNAME_INVALID'}, [PLAIN]: {error: 'ECONNREFUSED'}}), [w2, , mine] = await open(SAFE, {[SAFE]: {error: 'ECONNREFUSED'}}), [w3, , gone] = await open('oldshop.example.com', {[SAFE]: {error: 'ENOTFOUND'}}), [w4, s4, old] = await open('oldshop.example.com', {[SAFE]: {error: 'CERT_HAS_EXPIRED'}}); await s4.press(old.mark); // 경고가 뜬다고 말씀드린 곳은 그 경고가 보이는 길로 연다
    return [`${[...new Set(got)].join(' / ')}. 두 길이 모두 막혔으면 ${both.value.reason}, https라고 적으셨으면 ${mine.value.reason}, 없는 이름이면 ${gone.value.reason}, 기간이 끝났으면 ${old.value.reason}`, got.length === 5 && got.every(x => x === `fine oldshop.example.com,200,없음 ${PLAIN}`) && i.call === URGENT && i.value.http === 500 && w.opened.join() === PLAIN && both.call === URGENT && both.value.reason === 'SSL_MISMATCH' && mine.call === URGENT && !w2.asks.includes(PLAIN) && gone.value.reason === 'DNS' && !w3.asks.includes(PLAIN) && old.value.reason === 'SSL_EXPIRED' && w4.opened.join() === SAFE];
  },
  async '대표 주소에는 보안 연결이 없고 www로 옮겨 주는 가게'() {
    const PLAIN = 'http://shop.example.com/', WWW = 'https://www.shop.example.com/', got = [], open = async more => { const w = world(), s = site(home('w32'), w); Object.assign(w.site, {[PLAIN]: {status: 301, headers: {location: WWW}}}, more); await s.add('shop.example.com', '내 가게'); return [w, s]; };
    for (const error of ['ERR_TLS_CERT_ALTNAME_INVALID', 'ECONNREFUSED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'ETIMEDOUT']) { const [w, s] = await open({[SHOP]: {error}}); for (let n = 0; n < 3; n++) { got.push(first(await s.turn())); w.t += HOUR; } }
    const [w, s] = await open({[SHOP]: {error: 'ECONNREFUSED'}, [WWW]: {error: 'CERT_HAS_EXPIRED'}}), end = first(await s.turn()); await s.press(end.mark);
    w.site = {}; const cured = first(await s.turn()); w.site[SHOP] = {error: 'ERR_TLS_CERT_ALTNAME_INVALID'}; w.site[PLAIN] = {status: 301, headers: {location: WWW}}; const broke = first(await s.turn());
    return [`몇 번을 보아도 ${[...new Set(got.map(i => i.state))]}. 옮겨 간 곳의 인증서가 끝나면 ${end.value.reason}, 적으신 주소에 보안 연결이 생긴 뒤에 깨지면 ${broke.value.reason}`, got.length === 12 && got.every(i => i.state === 'fine' && !i.value.secure && i.say.rows.some(r => r[0] === '보안 인증서')) && end.call === URGENT && end.value.reason === 'SSL_EXPIRED' && w.opened.join() === PLAIN && cured.value.secure === true && broke.call === URGENT && broke.value.reason === 'SSL_MISMATCH'];
  },
  async 'http로만 여는 가게가 한 번 늦거나 멈춤'() {
    const PLAIN = 'http://shop.example.com/', got = new Set(), opened = new Set();
    for (const typed of [PLAIN, 'shop.example.com']) for (const error of ['ECONNREFUSED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'ETIMEDOUT']) {
      const w = world(), s = site(home('w33'), w), look = async plain => { w.site = {[SHOP]: {error}, ...(plain ? {[PLAIN]: plain} : {})}; w.t += HOUR; return first(await s.turn()); }; await s.add(typed, '내 가게');
      const a = await look(), b = await look({error: 'ETIMEDOUT'}), c = await look({error: 'ECONNREFUSED'}); await s.press(c.mark); got.add([a.state, b.state, b.value.status, b.why?.key, b.at === a.at, c.call, c.value.reason].join()); opened.add(w.opened.join());
    }
    const w = world(), s = site(home('w33b'), w); w.site = {[SHOP]: {error: 'ECONNREFUSED'}, [PLAIN]: {error: 'ETIMEDOUT'}}; await s.add('shop.example.com', '내 가게'); const new1 = first(await s.turn()); w.site[PLAIN] = {}; w.t += HOUR; const new2 = first(await s.turn());
    return [`적으신 방식과 상관없이 늦으면 앞서 본 것을 지키고, 서버가 멈추면 인증서가 아니라 멈춘 것을 말함: ${[...got].join(' / ')}. 처음부터 늦으면 ${new1.why?.key}, 열리면 ${new2.state}`, new1.state === 'stopped' && new1.why?.key === 'SLOW' && new2.state === 'fine' && [...got].join() === 'fine,stopped,ok,SLOW,true,2,REFUSED' && [...opened].join() === PLAIN];
  },
  async '방식 없이 적으신 곳이 보안 연결로 열리다가 깨짐'() {
    const w = world(), s = site(home('w28b'), w), got = []; await s.add('shop.example.com', '내 가게'); const a = first(await s.turn()); for (const error of ['ERR_TLS_CERT_ALTNAME_INVALID', 'ECONNREFUSED']) { w.site[SHOP] = {error}; got.push(first(await s.turn())); } await s.press(got[1].mark);
    return [`${got[0].say.title}. 손님은 https로 들어오고 계셨으니 http로 열린다고 괜찮다 하지 않음`, a.state === 'fine' && a.value.secure === true && got.every(i => i.call === URGENT) && got.map(i => i.value.reason).join() === 'SSL_MISMATCH,REFUSED' && !w.asks.some(u => u.startsWith('http:')) && w.opened.join() === SHOP && sitesOf(await s.raw.peek(ID)).items[0].url === SHOP];
  },
  async '방식 없이 적으신 주소를 카페 와이파이에서 봄'() {
    const got = []; for (const cafe of PORTALS) { const w = world(), s = site(home('w28c'), w); await s.add('shop.example.com', '내 가게'); w.net = 'portal'; w.cafe = cafe; const f = await s.turn(); w.net = 'ok'; w.t += 2 * MIN; await s.tick(); const g = first(await s.look()); got.push([f.why?.key, f.items.some(i => i.value?.http), g.state, g.value.secure].join()); }
    return [`로그인 화면이 http로 대신 한 답을 사이트의 답으로 치지 않음: ${got.join(' / ')}`, got.length === 3 && got.every(x => x === 'OFFLINE,false,fine,true')];
  },
  async '방식만 다른 같은 주소를 또 더함'() {
    const PLAIN = 'http://shop.example.com/', run = async list => { const w = world(), s = site(home('w29'), w); let f; for (const url of list) f = await s.add(url, ''); return f.mine.items; };
    const a = await run(['shop.example.com', SHOP, PLAIN]), b = await run([SHOP, PLAIN, 'shop.example.com']), c = await run(['shop.example.com/menu?id=3', '한글가게.한국']), d = await run([PLAIN]);
    return [`${[a, b, c, d].map(x => x.map(i => i.url).join(' ')).join(' / ')}`, a.length === 1 && a[0].url === 'shop.example.com' && a[0].label === 'shop.example.com' && b.map(i => i.url).join() === `${SHOP},${PLAIN}` && c.map(i => i.url).join() === 'shop.example.com/menu?id=3,한글가게.한국' && d[0].url === PLAIN];
  },
  async '넘기신 문제가 다른 문제로 바뀜'() {
    const got = [], DEAD = {error: 'ENOTFOUND'}, ways = [[{status: 503}, DEAD], [{status: 404}, DEAD], [{error: 'ECONNREFUSED'}, DEAD], [{status: 503}, {status: 404}], [{status: 503}, {error: 'CERT_HAS_EXPIRED'}], [{status: 503}, {status: 500}], [{status: 503}, {error: 'ECONNREFUSED'}], [{status: 404}, {status: 410}]];
    for (const [a, b] of ways) { const [w, s] = await one('w30'); w.site[SHOP] = a; await s.skip(first(await s.turn()).mark); w.site[SHOP] = b; w.t += HOUR; got.push(first(await s.turn()).state); }
    return [`도메인이 끝나거나 페이지가 없어지거나 인증서가 끝나면 다시 서고, 고장의 모양만 바뀌면 조용함: ${got}`, got.join() === 'ready,ready,ready,ready,ready,skip,skip,skip'];
  },
  async '아주 긴 주소'() {
    const w = world(), s = site(home('w31'), w), base = 'https://kimshop.example.com/entry/', long = base + encodeURIComponent('가'.repeat(200)), a = await s.add(long, '긴 글'), kept = (await s.raw.peek(ID)).data.items.map(i => i.url), bad = [await s.add(base + 'a'.repeat(LIMITS.urlLength)), await s.add(base + '가'.repeat(300))];
    return [`${long.length}자는 잘리지 않고 그대로 남고, 더 길면 「${bad[0].why?.say}」`, a.ok && kept.join() === long && bad.every(f => f.why?.key === 'BAD_VALUE' && /^너무 긴 주소를/.test(f.why.say)) && (await s.look()).mine.items.length === 1];
  },
  async '카페 와이파이의 로그인 화면이 http 사이트를 대신 답함'() {
    const PLAIN = 'http://shop.example.com/', seen = [];
    for (const cafe of PORTALS) {
      const w = world(), s = site(home('w12b'), w); await s.add(PLAIN, '내 가게'); const good = await s.turn(); w.cafe = cafe; w.net = 'portal'; w.site[PLAIN] = {status: 500}; w.t += 10 * MIN; const f = await s.turn(); w.net = 'ok'; w.t += 2 * MIN; await s.tick(); const g = await s.look();
      seen.push([good.state, f.why?.key, f.at === good.at, first(f).value.status, g.state, first(g).value.status].join());
    }
    const w = world(), s = site(home('w12c'), w); await s.add(SHOP, '내 가게'); await s.turn(); w.asked.length = 0; w.t += 10 * MIN; const h = await s.turn(), sure = w.asked.filter(Boolean).length; // 보안 연결로 물은 곳은 인증서가 지켜 준다
    return [`${seen.join(' / ')}. https로 물은 곳은 따로 묻지 않음(${sure}번)`, seen.length === 3 && seen.every(x => x === 'done,OFFLINE,true,ok,ready,error') && h.state === 'done' && sure === 0];
  },
  async '로그인이 풀리거나 점검하는 사이 계정이 바뀜'() {
    const [w, s] = await one('w13'); w.hold = gate(); w.asks.length = 0; const p = s.turn(); await until(() => w.asks.length); w.user = B; w.gen = 2; s.raw.accountChanged(); const f = await p; w.hold.open(); const other = await s.look(); w.user = null; const out = await s.look(); w.user = A; w.gen = 3; s.raw.accountChanged(); const back = await s.turn();
    return [`${ko(f)} / 풀렸을 때: ${ko(out)}`, f.why?.key === 'SWITCHED' && f.mine === null && !f.items.length && !other.mine.items.length && out.why?.key === 'SIGN_IN' && out.mine === null && back.state === 'done'];
  },
  async '앱을 껐다 켜도 앞서 본 것과 그때가 보임'() {
    const [w, s, f, u] = await one('w14'); put(path.join(u, 'SolioSiteProbe', '.m-half.tmp'), '{"items":['); w.t += HOUR; const g = await site(u, w).look();
    return ['켤 때마다 「확인 전」이 되지 않음', s && g.state === 'done' && g.at === f.at && first(g).say.title === '내 가게가 잘 열립니다'];
  },
  async '창 두 개에서 함께 누르고, 점검하는 사이 주소를 더함'() {
    const [w, s] = await one('w15'); w.hold = gate(); w.asks.length = 0; const p = Promise.all([s.turn(), s.turn()]); await until(() => w.asks.length); const once = w.asks.length; await s.add(BLOG, '블로그'); w.hold.open(); const [a, b] = await p;
    return [`확인 ${once}번, 두 창이 같은 답. 새 주소까지 ${a.items.length}곳`, once === 1 && a.items.length === 2 && b.items.length === 2];
  },
  async '고장 난 주소를 지우면 그 자리에서 내려가고, 되돌리면 다시 섬'() {
    const [w, s] = await one('w16'); await s.add(BLOG, '블로그'); w.site[SHOP] = {status: 500}; const f = await s.turn(), n = w.asks.length, g = await s.remove(first(f).key), all = await s.raw.look('*'), h = await s.raw.undo(ID, {seen: g.rev});
    return [`지운 뒤 ${titles(g)}. 되돌린 뒤 ${titles(h)}`, f.left === 1 && g.left === 0 && g.state === 'done' && g.items.length === 1 && all.faces[0].left === 0 && w.asks.length === n && h.left === 1 && h.mine.items.length === 2];
  },
  async '더하기를 거절할 때마다 까닭이 다름'() {
    const w = world(), s = site(home('w17'), w), say = []; for (const [url, label] of [['주소 아님'], ['http://192.168.0.10/'], ['https://a.example.com:8443/'], ['https://a.example.com/?token=abc'], ['https://a.example.com/', 'https://a.example.com/signin-oidc?code=x&state=y'], ['https://a.example.com/', '줄\n바꿈']]) { const f = await s.add(url, label); say.push(f.why?.say); }
    const a = await s.add(SHOP, '내 가게'), b = await s.add(SHOP + '#위', '또 같은 것'); for (let i = 1; i < 10; i++) await s.add(SHOP + i); const full = await s.add(SHOP + 'x');
    return [[...new Set(say)].join(' / ') + ' / ' + full.why?.say, new Set(say).size === 5 && say.every(x => /다시 확인해 주세요\.$/.test(x)) && a.ok && b.ok && b.mine.items.length === 1 && full.why?.key === 'FULL' && (await s.look()).mine.items.length === 10];
  },
  async '옛 판의 파일 속 이상한 한 줄'() {
    const w = world(), u = home('w18'); put(file(u), old([row('aaaa', 'https://a.example.com/', '하나'), row('bbbb', 'ht!tp:/이상한 주소', '둘'), row('cccc', 'https://c.example.com/', '셋'), row('cccc', 'https://d.example.com/', '이름표가 겹침')])); const before = fs.readFileSync(file(u), 'utf8'), s = site(u, w), f = await s.turn(), copy = fs.readFileSync(path.join(u, 'SolioSiteProbe', broken(u)[0]), 'utf8');
    return [`${titles(f)}. ${f.note}`, f.state === 'done' && f.items.length === 2 && copy === before && broken(u).length === 1 && /따로 두었습니다/.test(f.note) && oldOpens(file(u))];
  },
  async '저장 파일이 반쯤 깨짐, 그리고 두 벌이 모두 깨짐'() {
    const [w, , , u] = await one('w19'); cut(file(u)); const s = site(u, w), f = await s.look(); await s.raw.idle(); cut(file(u)); cut(twin(u)); const s2 = site(u, w), dead = await s2.look(), re = await s2.raw.answer(ID, 'restart'), ok = await s2.add(SHOP, '내 가게');
    return [`${f.note} / ${ko(dead)}`, f.ok && f.mine.items.length === 1 && /되살렸/.test(f.note) && dead.why?.key === 'BROKEN' && re.state === 'first' && ok.mine.items.length === 1];
  },
  async 'PC에 남은 공간이 없음, 그리고 더 새 판이 적은 자료'() {
    const [w, s, , u] = await one('w20'); w.full = true; const f = await s.add(BLOG, '블로그'); w.full = false; const n = (await s.look()).mine.items.length, newer = JSON.stringify({...old([row('aaaa', SHOP, '내 가게')]), version: 7, groups: ['새 판의 묶음']}), v = home('w20b'); put(file(v), newer); const g = await site(v, w).add(BLOG, '블로그');
    return [`${ko(f)} / ${ko(g)}`, f.why?.key === 'DISK' && n === 1 && u && g.why?.key === 'NEWER' && fs.readFileSync(file(v), 'utf8') === newer];
  },
  async '옛 판과 새 판을 오감'() {
    const w = world(), u = home('w21'); put(file(u), old([row('home', 'https://synk.example.com/', '홈'), row('aaaa', SHOP, '내 가게')].map((i, n) => (n ? i : {...i, defaultSeed: true})))); const f = await site(u, w).turn(), opens = oldOpens(file(u)), d = readJson(file(u));
    put(file(u), old([...d.items.slice(1), row('bbbb', BLOG, '블로그')], {seedRemoved: true})); w.t += MIN; const g = await site(u, w).turn(); // 옛 판이 저장하면 _std 칸이 사라진다
    return ['옛 판에서 적은 것도, 옛 판으로 돌아가 고친 것도 그대로 열림', f.items.length === 2 && f.mine.items[0].defaultSeed === true && opens && g.mine.items.map(i => i.label).join() === '내 가게,블로그' && g.state === 'done' && readJson(file(u)).seedRemoved === true];
  },
  async '가장 긴 주소 열 곳을 적고 오래 써도 옛 판이 열 수 있는 크기'() {
    const w = world(), u = home('w22'), s = site(u, w); for (let i = 0; i < 10; i++) { const base = `https://long${i}.example.com/`; const f = await s.add(base + 'a'.repeat(LIMITS.urlLength - base.length), '가게 이름 '.repeat(10).slice(0, LIMITS.label)); if (!f.ok) return [ko(f), false]; }
    for (let i = 0; i < 6; i++) { const f = await s.turn(); for (const item of f.items) { w.site[(await s.look()).mine.items.find(x => x.id === item.key).url] = i % 2 ? {} : {status: 500}; if (item.needs) await s.skip(item.mark); } w.t += HOUR; }
    const size = fs.statSync(file(u)).size; return [`${(size / 1024).toFixed(1)}KB`, oldOpens(file(u)) && size < 60000 && (await s.look()).items.length === 10];
  },
  async '옛 판이 저장한 비밀값 든 주소'() {
    const w = world(), u = home('w23'); put(file(u), old([row('aaaa', HOOK, '웹훅'), row('bbbb', SHOP, HOOK)])); const s = site(u, w), f = await s.turn(), i = on(f, 'aaaa'), x = await s.press(i.mark), g = await s.remove('aaaa'), h = await s.remove('bbbb'), leaked = JSON.stringify([f, x, g, w.log, w.asks, w.told]).includes('qqqqqq') || fs.readdirSync(path.join(u, 'SolioSiteProbe')).some(n => fs.readFileSync(path.join(u, 'SolioSiteProbe', n), 'utf8').includes('qqqqqq'));
    return [`${i.say.title} [${i.button}] ${JSON.stringify(x.open)}. 접속 ${w.asks}`, i.call === WARN && i.button === '주소 고치기' && x.open?.to === 'visits' && !w.opened.length && w.asks.join() === SHOP && f.mine.items.map(m => [m.label, m.url, m.secretMasked].join()).join(' ') === `old.example.com,https://old.example.com,true shop.example.com,${SHOP},true` && titles(f)[1] === 'shop.example.com이 잘 열립니다' && h.mine.items.length === 0 && !leaked];
  },
  async '옛 주소의 도메인 자체에 열쇠 모양이 들어 있음'() {
    const KEY = 'sk-abcdefghijklmnop', w = world(), u = home('w23a'); put(file(u), old([row('aaaa', `https://${KEY}.example.com/`, KEY + '.example.com'), row('bbbb', SHOP, '내 가게')])); const s = site(u, w), f = await s.turn(), i = on(f, 'aaaa'), x = await s.press(i.mark), seen = sitesOf(await s.raw.peek(ID)), leaked = JSON.stringify([f, x, seen, w.log, w.asks, w.told]).includes(KEY), g = await s.remove('aaaa');
    return [`${i.say.title} [${i.button}]. ${f.mine.items[0].url}`, i.call === WARN && i.say.title === '가려 둔 곳 주소를 바꿔 주세요' && x.open?.to === 'visits' && f.mine.items[0].label === '가려 둔 곳' && f.mine.items[0].url === '가린 주소' && seen.items[0].secretMasked && seen.items[1].url === SHOP && w.asks.join() === SHOP && g.mine.items.length === 1 && !leaked];
  },
  async '이름에 비밀값이 들었거나 이름이 이상한 옛 주소'() {
    const KEY = 'sk-abcdefghijklmnop', LONG = `${KEY}.${'a'.repeat(40)}.example.com`, w = world(), u = home('w23c'); put(file(u), old([row('aaaa', SHOP, `열쇠 ${KEY}`), row('bbbb', `https://${LONG}/`, ''), row('cccc', BLOG, '줄\n바꿈')])); const seen = []; for (let i = 0; i < 2; i++) { const f = await site(u, w).turn(); await site(u, w).add('https://n' + i + '.example.com/', '새 주소'); seen.push(f); } // 저장하고 다시 읽어도
    const f = seen[1], leaked = JSON.stringify([seen, w.log, w.asks, w.told]).includes(KEY);
    return [`${f.mine.items.map(i => i.label)}. ${seen[0].note}`, f.mine.items.map(i => i.key ?? i.id).slice(0, 3).join() === 'aaaa,bbbb,cccc' && f.mine.items[0].label === 'shop.example.com' && f.mine.items[0].secretMasked === true && f.mine.items[1].label === '가려 둔 곳' && f.mine.items[2].label === 'blog.example.com' && seen[0].note === null && !broken(u).length && !leaked];
  },
  async '옛 판의 파일에 읽을 수 있는 주소가 하나도 없음'() {
    const [w, , , u] = await one('w18b'); put(file(u), {version: 1, items: [null]}); const s = site(u, w), f = await s.look(), g = await s.turn();
    return [f.note, f.mine.items.map(i => i.label).join() === '내 가게' && /되살렸/.test(f.note) && titles(g).join() === '내 가게가 잘 열립니다' && readJson(file(u)).items.length === 1 && broken(u).length === 2];
  },
  async '짝에서 되살리면 열 곳을 넘김'() {
    const w = world(), u = home('w18c'), s = site(u, w); await s.add('https://a.example.com/', '짝에만 하나'); await s.add('https://b.example.com/', '짝에만 둘'); put(file(u), {version: 1, items: [...Array.from({length: 9}, (_, i) => row('row' + i, `https://s${i}.example.com/`, '가게 ' + i)), null]});
    const f = await site(u, w).look(); return [f.note, f.mine.items.length === 10 && f.mine.items[9].label === '짝에만 하나' && /2건은 .*따로/.test(f.note) && /1건은 되살렸/.test(f.note) && broken(u).length === 2];
  },
  async '한글 도메인은 적으신 글자로 보임'() {
    const w = world(), u = home('w23b'), s = site(u, w), a = await s.add('https://한글가게.한국/겨울'), f = await s.turn(), i = first(f); w.site[w.asks[0]] = {status: 500}; const g = await s.turn(), x = await s.press(first(g).mark);
    return [`${i.say.title}. ${a.mine.items[0].url}. 연 곳 ${w.opened}`, i.say.title === '한글가게.한국이 잘 열립니다' && i.say.rows[0][1] === '한글가게.한국' && a.mine.items[0].url === 'https://한글가게.한국/겨울' && a.mine.items[0].label === '한글가게.한국' && x.ok && w.asks.every(q => /^https:\/\/xn--/.test(q)) && /^https:\/\/xn--/.test(w.opened[0]) && oldOpens(file(u))];
  },
  async '공개 주소가 아닌 곳으로 넘어가는 사이트'() {
    const w = world(), s = site(home('w24'), w), seen = []; await s.add(SHOP, '내 가게');
    for (const to of ['http://127.0.0.1/admin', 'https://shop.example.com:8443/', 'intent://open']) { w.site[SHOP] = {status: 302, headers: {location: to}}; const f = await s.turn(); seen.push(first(f).state + ' ' + w.asks.some(a => a !== SHOP)); }
    return [`따라가지 않고, 고장이라고도 하지 않음: ${[...new Set(seen)]}`, seen.every(x => x === 'blind false')];
  },
  async '쉬게 하셨을 때와 강도마다의 때'() {
    const [w, s] = await one('w25'), count = async lv => { w.lv = lv; w.asks.length = 0; const t = w.t; for (let i = 0; i < 24; i++) { w.t += HOUR; await s.tick(); } const n = w.asks.length; w.t = t + DAY; return n; };
    const low = await count(1), rest = await count(0), high = await count(3); w.lv = 1; w.asks.length = 0; w.t += HOUR; await s.tick('open'); const soon = w.asks.length; w.t += 7 * HOUR; await s.tick('open');
    return [`하루 동안 쉼 ${rest}번, 하 ${low}번, 상 ${high}번`, rest === 0 && low === 1 && high >= 23 && high <= 25 && soon <= 1 && w.asks.length >= 1];
  },
  async '이름이 아주 길거나 주소를 지운 뒤 누름'() {
    const w = world(), s = site(home('w26'), w); await s.add(SHOP, 'https://shop.example.com/store?code=SUMMER10&state=CA'); w.site[SHOP] = {status: 500}; const f = await s.turn(), {mark, key} = first(f); await s.remove(key); const x = await s.press(mark);
    return [`${first(f).say.title} / ${ko(x)}`, first(f).say.title.length <= 40 && ['GONE', 'CHANGED'].includes(x.why?.key) && !w.opened.length];
  },
  async '여는 데 실패함'() {
    const [w, s] = await one('w27', {open: async () => { throw oops('OPEN_FAILED'); }}); w.site[SHOP] = {status: 500}; const f = await s.turn(), x = await s.press(first(f).mark), g = await s.look();
    return [`${ko(x)} ${lastLog(w)}`, x.why?.key === 'OURS' && first(g).button === '사이트 열기' && stateOf(g, first(g).key) === 'ready'];
  },
};
module.exports = {SITES};
