'use strict';
// 솔리오 사무실 원클릭 「내 사이트와 공개 링크」(src/site-probe.cjs): 주소 검사(SSRF · 비밀값), 회원별 저장과 기본 제안, 점검 분류와 시간 예산.
// 바깥 인터넷에 나가지 않는다. 이름 풀이는 주입한 lookup, 요청은 주입한 가짜 request이고, 진짜 http · https.request는 사설 주소 차단만 확인한다.
const test = require('node:test');
const {after} = test;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {EventEmitter} = require('node:events');
const {createSiteProbe, checkUrl, LIMITS, SEED} = require('../src/site-probe.cjs');
const pageFetch = require('../src/office-page-fetch.cjs');

const YUHO = {synk_user_id: 'owner-1234567890'};
const OTHER = {synk_user_id: 'tester-1234567890'};
const DAY = 864e5;
const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); });
function temp() { const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'site-probe-')); made.push(dir); return dir; }
function auth(account = YUHO, generation = 1) {
  const state = {value: {signedIn: true, sessionGeneration: generation, account}};
  return {get: () => state.value, as(a, g = 1) { state.value = a ? {signedIn: true, sessionGeneration: g, account: a} : {signedIn: false, account: null}; }};
}
const codeOf = value => { try { checkUrl(value); return 'OK'; } catch (e) { return e.code; } };

/* 이름 풀이: 공개 주소, 사설 주소, 섞인 주소(리바인딩), IPv4 매핑 IPv6 */
const DNS = {
  'example.com': [{address: '93.184.215.14', family: 4}],
  'www.example.com': [{address: '93.184.215.14', family: 4}],
  'shop.example.com': [{address: '2606:2800:21f:cb07:6820:80da:af6b:8b2c', family: 6}],
  'evil.test.example': [{address: '127.0.0.1', family: 4}],
  'meta.example': [{address: '169.254.169.254', family: 4}],
  'rebind.example': [{address: '93.184.215.14', family: 4}, {address: '10.0.0.7', family: 4}],
  'mapped.example': [{address: '::ffff:192.168.0.10', family: 6}],
  'ula.example': [{address: 'fd00::1', family: 6}],
};
const resolver = async host => { if (!DNS[host]) throw Object.assign(new Error('getaddrinfo ENOTFOUND ' + host), {code: 'ENOTFOUND'}); return DNS[host]; };

/* 가짜 request: 먼저 넘겨받은 lookup으로 접속 자리를 정한다(소켓처럼). 길은 routes[method + ' ' + href] 또는 routes[href] */
function fakeRequest(routes, log = []) {
  let active = 0, maxActive = 0;
  const request = (url, options, onResponse) => {
    const req = new EventEmitter();
    req.end = () => {
      active++; maxActive = Math.max(maxActive, active);
      const done = () => { active--; };
      options.lookup(url.hostname.replace(/^\[|\]$/g, ''), {all: true}, (err, addresses) => {
        const entry = {method: options.method, href: url.href, host: url.hostname, agent: options.agent, rejectUnauthorized: options.rejectUnauthorized, addresses: err ? null : addresses};
        log.push(entry);
        if (err) { done(); req.emit('error', err); return; }
        const route = routes[options.method + ' ' + url.href] ?? routes[url.href];
        if (!route) { done(); req.emit('error', Object.assign(new Error('connect ECONNREFUSED'), {code: 'ECONNREFUSED'})); return; }
        const answer = () => {
          done();
          if (route.error) { req.emit('error', Object.assign(new Error(route.error), {code: route.error})); return; }
          const res = new EventEmitter();
          res.statusCode = route.status;
          res.headers = route.location ? {location: route.location} : {};
          res.socket = {getPeerCertificate: () => (route.validTo ? {valid_to: route.validTo} : {})};
          res.destroy = () => { res.destroyed = true; };
          onResponse(res);
        };
        if (route.hang) {
          const abort = () => { done(); req.emit('error', Object.assign(new Error('aborted'), {name: 'AbortError', code: 'ABORT_ERR'})); };
          if (options.signal.aborted) abort(); else options.signal.addEventListener('abort', abort, {once: true});
        } else if (route.delay) setTimeout(answer, route.delay);
        else setImmediate(answer);
      });
    };
    return req;
  };
  request.max = () => maxActive;
  return request;
}
const certIn = days => new Date(Date.now() + days * DAY).toUTCString();

function fixture({account = YUHO, viewer = false, routes = {}, limits = {}, userData = temp()} = {}) {
  const a = auth(account);
  const log = [];
  let changes = 0;
  const requestImpl = fakeRequest(routes, log);
  const probe = createSiteProbe({userData, getAuthState: a.get, isViewer: acc => viewer && acc?.synk_user_id === YUHO.synk_user_id,
    lookup: resolver, requestImpl, onChanged: () => { changes++; }, limits});
  return {a, probe, log, userData, requestImpl, changes: () => changes};
}

/* ── 주소 검사 ── */
test('checkUrl blocks private, loopback, metadata, IPv6 and mapped literals, other ports, credentials and local paths', () => {
  for (const bad of ['http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://10.0.0.1/', 'http://192.168.0.1/', 'http://172.16.5.4/', 'http://169.254.169.254/latest/meta-data',
    'http://[::1]/', 'http://[::ffff:192.168.0.1]/', 'http://[::ffff:7f00:1]/', 'http://[fd00::1]/', 'http://[fe80::1]/', 'http://0.0.0.0/', 'http://100.64.0.1/',
    'https://example.com:8443/', 'http://example.com:443/', 'https://example.com:80/', 'http://example.com:8080/', 'http://localhost/', 'http://app.localhost/', 'http://intranet/']) {
    assert.equal(codeOf(bad), 'BLOCKED', bad);
  }
  for (const bad of ['ftp://example.com/', 'C:\\Users\\yuho\\site.html', 'file:///etc/passwd', 'https://user:pw@example.com/', 'javascript:alert(1)', '', 'https://example.com/' + 'a'.repeat(520), 'https://exa mple.com/', 42, null]) {
    assert.equal(codeOf(bad), 'VALUE', String(bad).slice(0, 40));
  }
  for (const secret of ['https://example.com/?token=abc', 'https://example.com/?api_key=1', 'https://example.com/?Access_Token=1', 'https://example.com/?apikey=1', 'https://example.com/?sig=1',
    'https://example.com/?X-Amz-Signature=1', 'https://example.com/?password=1', 'https://example.com/?auth=1', 'https://example.com/?key=1', 'https://example.com/?secret=1',
    'https://example.com/?refresh_token=1', 'https://example.com/hook/sk-ant-' + 'a'.repeat(30), 'https://example.com/?q=ghp_' + 'b'.repeat(30)]) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  assert.equal(checkUrl('https://example.com/a?page=2#section').href, 'https://example.com/a?page=2', 'the #hash is dropped');
  assert.equal(checkUrl('HTTPS://Example.COM:443/').href, 'https://example.com/', 'the default port is fine');
  assert.equal(checkUrl('https://[2606:4700:4700::1111]/').hostname, '[2606:4700:4700::1111]', 'a public IPv6 literal is allowed');
  assert.deepEqual([LIMITS.urls, LIMITS.urlLength, LIMITS.redirects, LIMITS.concurrency, LIMITS.urlMs, LIMITS.runMs], [10, 512, 3, 4, 7000, 10000]);
});

test('checkUrl: percent-encoded secrets in the path, query names or values are refused too', () => {
  const A = 'a'.repeat(30), B = 'b'.repeat(30);
  for (const secret of ['https://example.com/hook/sk%2Dant%2D' + A, 'https://example.com/hook/sk%252Dant%252D' + A, 'https://example.com/?q=gh%70_' + B,
    'https://example.com/?q%3Dghp_' + B, 'https://example.com/x/ghp%5F' + B, 'https://example.com/?%74oken=abc', 'https://example.com/?refresh%5Ftoken=1',
    'https://example.com/?next=%2Fcb%3Fq%3Dsk-proj-' + A]) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  for (const fine of ['https://example.com/%ED%95%9C%EA%B8%80', 'https://example.com/?q=%E0%A4%A', 'https://example.com/a%20b?page=2']) assert.equal(codeOf(fine), 'OK', fine);
  assert.equal(checkUrl('https://example.com/a#sk-ant-' + A, {forStorage: false}).hash, '', 'the hash never goes along');
});

test('checkUrl: OAuth callback code/state and session parameters are refused, but a shop coupon ?code=&state= is kept', () => {
  for (const secret of ['https://example.com/oauth/callback?code=demo&state=demo', 'https://example.com/account?sessionid=demo',
    'https://example.com/auth?code=demo', 'https://example.com/oauth2/authorize?state=demo', 'https://example.com/sso/return?code=x',
    'https://example.com/api/callback?state=x', 'https://example.com/%6Fauth/cb?%63ode=x', 'https://example.com/login/?CODE=x',
    'https://example.com/?session=' + 'a1'.repeat(10), 'https://example.com/?session_id=x', 'https://example.com/?sid=x', 'https://example.com/?jwt=x',
    'https://example.com/?bearer=x', 'https://example.com/?cookie=x', 'https://example.com/?php-sessionid=x']) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  for (const fine of ['https://example.com/store?code=SUMMER10&state=CA', 'https://example.com/authors?code=1', 'https://example.com/callbacks-guide?state=CA',
    'https://example.com/login', 'https://example.com/events?session=morning']) {
    assert.equal(codeOf(fine), 'OK', fine);
  }
});

/* ── 저장 ── */
test('add · remove: per-member files, duplicates and the 10-item limit, safe ids, and no member id in the file name', async () => {
  const userData = temp();
  const f = fixture({userData});
  assert.deepEqual((await f.probe.snapshot()).items, [], 'a regular member starts with nothing');
  for (const [input, code] of [[{url: 'http://10.0.0.1/'}, 'BLOCKED'], [{url: 'https://example.com/?token=x'}, 'SECRET_IN_URL'], [{url: 'C:\\x'}, 'VALUE'],
    [{url: 'https://example.com/', label: 'x'.repeat(61)}, 'VALUE'], [{url: 'https://example.com/', label: 'a\nb'}, 'VALUE'], [null, 'VALUE'], ['https://example.com/', 'VALUE']]) {
    assert.deepEqual(await f.probe.add(input), {ok: false, code}, JSON.stringify(input));
  }
  const added = await f.probe.add({url: 'https://example.com/#top', label: '내 가게'});
  assert.equal(added.ok, true);
  assert.deepEqual(added.items.map(i => [i.url, i.label]), [['https://example.com/', '내 가게']]);
  assert.match(added.added, /^[A-Za-z0-9_-]{4,64}$/);
  assert.deepEqual(await f.probe.add({url: 'https://example.com/'}), {ok: false, code: 'DUPLICATE'});
  for (let i = 1; i < 10; i++) assert.equal((await f.probe.add({url: `https://example.com/p${i}`})).ok, true);
  assert.deepEqual(await f.probe.add({url: 'https://example.com/p10'}), {ok: false, code: 'LIMIT'});
  assert.equal((await f.probe.snapshot()).items[1].label, 'example.com', 'the host is the default label');

  const files = fs.readdirSync(path.join(userData, 'SolioSiteProbe')).filter(n => !n.startsWith('.'));
  assert.deepEqual(files, ['m-' + crypto.createHash('sha256').update(YUHO.synk_user_id).digest('hex') + '.json']);
  assert.ok(!files[0].includes(YUHO.synk_user_id));

  f.a.as(OTHER);
  assert.deepEqual((await f.probe.snapshot()).items, [], 'another member does not see the list');
  f.a.as(YUHO);
  assert.equal((await f.probe.snapshot()).items.length, 10);
  for (const bad of ['../x', 'a', 'C:\\x', {id: '__proto__!'}, 7]) assert.deepEqual(await f.probe.remove(bad), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.probe.remove({id: 'nothere1'}), {ok: false, code: 'NOT_FOUND'});
  const removed = await f.probe.remove({id: added.added});
  assert.equal(removed.items.length, 9);
  f.a.as(null);
  assert.deepEqual(await f.probe.add({url: 'https://example.com/'}), {ok: false, code: 'SIGN_IN_REQUIRED'});
  assert.deepEqual(await f.probe.snapshot(), {ok: false, code: 'SIGN_IN_REQUIRED'});
});

test('default seed: viewers see SYNK home until they remove it; removing it stays removed; adding keeps it', async () => {
  let f = fixture({viewer: true});
  let snap = await f.probe.snapshot();
  assert.deepEqual(snap.items.map(i => [i.id, i.url, i.label, i.defaultSeed]), [[SEED.id, 'https://synk.im/', 'SYNK 홈', true]]);
  assert.ok(!fs.existsSync(path.join(f.userData, 'SolioSiteProbe')), 'the seed lives in memory until something is saved');
  assert.equal((await f.probe.remove({id: SEED.id})).items.length, 0);
  snap = await f.probe.snapshot();
  assert.deepEqual(snap.items, [], 'the seed does not come back');
  assert.equal(fs.readdirSync(path.join(f.userData, 'SolioSiteProbe')).length, 1);

  f = fixture({viewer: true});
  const added = await f.probe.add({url: 'https://example.com/'});
  assert.deepEqual(added.items.map(i => i.url), ['https://synk.im/', 'https://example.com/'], 'adding confirms the seed into the file');
  const other = fixture({viewer: true, account: OTHER, userData: f.userData});
  assert.deepEqual((await other.probe.snapshot()).items, [], 'the seed is only for viewers');
});

test('a broken member file is reported, never overwritten by add or remove, and refuses to run', async () => {
  const userData = temp();
  const f = fixture({userData, viewer: true, routes: {'https://example.com/': {status: 200}}});
  const dir = path.join(userData, 'SolioSiteProbe');
  fs.mkdirSync(dir, {recursive: true});
  const file = path.join(dir, 'm-' + crypto.createHash('sha256').update(YUHO.synk_user_id).digest('hex') + '.json');
  fs.writeFileSync(file, '{"items": [ broken');
  const snap = await f.probe.snapshot();
  assert.deepEqual(snap, {ok: false, code: 'BROKEN', broken: true, limit: 10, items: []}, 'no seed is offered over a broken file, and it is not shown as an empty list');
  assert.deepEqual(await f.probe.add({url: 'https://example.com/'}), {ok: false, code: 'BROKEN'});
  assert.deepEqual(await f.probe.remove({id: SEED.id}), {ok: false, code: 'BROKEN'});
  assert.deepEqual(await f.probe.run(), {ok: false, code: 'BROKEN'});
  assert.equal(fs.readFileSync(file, 'utf8'), '{"items": [ broken', 'the original stays for recovery');
  assert.equal(f.log.length, 0);
  fs.rmSync(file);
  const fresh = await f.probe.snapshot();
  assert.equal(fresh.broken, undefined);
});

/* ── 점검 ── */
test('run: no URL answers an empty list; statuses, HEAD→GET fallback, redirects and certificate dates are classified', async () => {
  const empty = fixture();
  const none = await empty.probe.run();
  assert.equal(none.ok, true);
  assert.deepEqual(none.items, []);
  assert.equal(typeof none.checkedAt, 'number');

  const f = fixture({limits: {urls: 20}, routes: {
    'https://example.com/ok': {status: 200, validTo: certIn(90)},
    'https://example.com/gone': {status: 404, validTo: certIn(90)},
    'https://example.com/fail': {status: 503, validTo: certIn(90)},
    'HEAD https://example.com/head': {status: 405, validTo: certIn(90)},
    'GET https://example.com/head': {status: 200, validTo: certIn(90)},
    'https://example.com/moved': {status: 301, location: '/new', validTo: certIn(90)},
    'https://example.com/new': {status: 302, location: 'https://www.example.com/', validTo: certIn(90)},
    'https://www.example.com/': {status: 200, validTo: certIn(90)},
    'https://example.com/soon': {status: 200, validTo: certIn(5)},
    'https://example.com/old': {status: 200, validTo: certIn(-2)},
    'http://example.com/plain': {status: 204},
    'https://shop.example.com/': {status: 200, validTo: certIn(40)},
  }});
  for (const p of ['ok', 'gone', 'fail', 'head', 'moved', 'soon', 'old']) assert.equal((await f.probe.add({url: 'https://example.com/' + p})).ok, true);
  await f.probe.add({url: 'http://example.com/plain'});
  await f.probe.add({url: 'https://shop.example.com/'});
  const out = await f.probe.run();
  assert.equal(out.ok, true);
  const by = Object.fromEntries(out.items.map(r => [r.url.replace(/^https?:\/\/[^/]+\//, '') || r.url, r]));
  assert.deepEqual([by.ok.status, by.ok.reason, by.ok.http], ['ok', null, 200]);
  assert.ok(by.ok.sslDaysLeft >= 89 && by.ok.sslDaysLeft <= 90);
  assert.deepEqual([by.gone.status, by.gone.reason, by.gone.http], ['error', 'HTTP_STATUS', 404]);
  assert.deepEqual([by.fail.status, by.fail.http], ['error', 503]);
  assert.deepEqual([by.head.status, by.head.http], ['ok', 200]);
  assert.deepEqual([by.moved.status, by.moved.redirected, by.moved.http], ['ok', true, 200]);
  assert.deepEqual([by.soon.status, by.soon.reason, by.soon.reasonText], ['warn', 'SSL_EXPIRING', '인증서 만료 임박']);
  assert.deepEqual([by.old.status, by.old.reason, by.old.reasonText], ['error', 'SSL_EXPIRED', '인증서 만료']);
  assert.deepEqual([by.plain.status, by.plain.sslDaysLeft], ['ok', null]);
  assert.equal(by['https://shop.example.com/'].status, 'ok', 'a public IPv6 answer is fine');
  assert.ok(f.log.some(e => e.method === 'GET' && e.href === 'https://example.com/head'), 'GET only after 405');
  assert.ok(!f.log.some(e => e.method === 'GET' && e.href !== 'https://example.com/head'), 'everything else is HEAD only');
  for (const e of f.log) {
    assert.equal(e.agent, false);
    assert.ok(!/^\d|^\[/.test(e.host), 'the request keeps the host name (SNI and certificate checks stay on)');
  }
  const snap = await f.probe.snapshot();
  assert.equal(snap.checkedAt, out.checkedAt);
  assert.equal(snap.items.find(i => i.url === 'https://example.com/gone').result.reason, 'HTTP_STATUS');
});

test('run: a certificate ending later today is still valid (warn), an expired one is an error, and redirects keep the earliest expiry', async () => {
  const f = fixture({limits: {urls: 20}, routes: {
    'https://example.com/today': {status: 200, validTo: certIn(0.25)},
    'https://example.com/past': {status: 200, validTo: certIn(-0.25)},
    'https://example.com/short': {status: 301, location: 'https://www.example.com/long', validTo: certIn(3.5)},
    'https://www.example.com/long': {status: 200, validTo: certIn(90)},
    'https://example.com/dead-hop': {status: 302, location: 'https://www.example.com/after-dead', validTo: certIn(-1.5)},
    'https://www.example.com/after-dead': {status: 200, validTo: certIn(90)},
    'https://www.example.com/fine': {status: 200, validTo: certIn(90)},
    'http://example.com/plain-hop': {status: 301, location: 'https://www.example.com/fine'},
  }});
  for (const url of ['https://example.com/today', 'https://example.com/past', 'https://example.com/short', 'https://example.com/dead-hop', 'http://example.com/plain-hop']) {
    assert.equal((await f.probe.add({url})).ok, true, url);
  }
  const out = await f.probe.run();
  const by = Object.fromEntries(out.items.map(i => [i.url.split('/').pop(), i]));
  assert.deepEqual([by.today.status, by.today.reason, by.today.sslDaysLeft], ['warn', 'SSL_EXPIRING', 0], 'six hours left is not expired');
  assert.deepEqual([by.past.status, by.past.reason, by.past.sslDaysLeft], ['error', 'SSL_EXPIRED', -1]);
  assert.deepEqual([by.short.status, by.short.reason, by.short.sslDaysLeft, by.short.redirected], ['warn', 'SSL_EXPIRING', 3, true], 'the registered domain expires first');
  assert.deepEqual([by['dead-hop'].status, by['dead-hop'].reason, by['dead-hop'].redirected], ['error', 'SSL_EXPIRED', true]);
  assert.ok(by['dead-hop'].sslDaysLeft <= -1);
  assert.deepEqual([by['plain-hop'].status, by['plain-hop'].sslDaysLeft], ['ok', 89], 'a plain http hop has no certificate to count');
  assert.ok(!f.log.some(e => e.href === 'https://www.example.com/after-dead'), 'an expired hop is not followed');
  for (const e of f.log) assert.equal(e.rejectUnauthorized, e.href.startsWith('https:') ? true : undefined, e.href);
});

test('run: TLS errors are named, and every SSRF path (DNS answers, rebinding, redirects to private hosts or ports) is blocked', async () => {
  const f = fixture({limits: {urls: 20}, routes: {
    'https://example.com/expired': {error: 'CERT_HAS_EXPIRED'},
    'https://example.com/altname': {error: 'ERR_TLS_CERT_ALTNAME_INVALID'},
    'https://example.com/self': {error: 'DEPTH_ZERO_SELF_SIGNED_CERT'},
    'https://example.com/leaf': {error: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'},
    'https://example.com/chain': {error: 'SELF_SIGNED_CERT_IN_CHAIN'},
    'https://example.com/to-loopback': {status: 302, location: 'http://127.0.0.1/admin'},
    'https://example.com/to-meta': {status: 307, location: 'http://meta.example/latest'},
    'https://example.com/to-port': {status: 301, location: 'https://example.com:8443/'},
    'https://example.com/to-v6': {status: 301, location: 'http://[::ffff:10.0.0.1]/'},
    'https://example.com/loop': {status: 302, location: '/loop2'},
    'https://example.com/loop2': {status: 302, location: '/loop3'},
    'https://example.com/loop3': {status: 302, location: '/loop4'},
    'https://example.com/loop4': {status: 302, location: '/loop5'},
  }});
  const urls = ['expired', 'altname', 'self', 'leaf', 'chain', 'to-loopback', 'to-meta', 'to-port', 'to-v6', 'loop'].map(p => 'https://example.com/' + p)
    .concat(['https://evil.test.example/', 'https://rebind.example/', 'https://mapped.example/', 'https://ula.example/', 'https://missing.example/']);
  for (const url of urls) assert.equal((await f.probe.add({url})).ok, true, url);
  const out = await f.probe.run();
  const r = Object.fromEntries(out.items.map(i => [i.url, [i.status, i.reason]]));
  assert.deepEqual(r['https://example.com/expired'], ['error', 'SSL_EXPIRED']);
  assert.deepEqual(r['https://example.com/altname'], ['error', 'SSL_MISMATCH']);
  for (const p of ['self', 'leaf', 'chain']) assert.deepEqual(r['https://example.com/' + p], ['error', 'SSL_UNTRUSTED'], p);
  for (const p of ['to-loopback', 'to-meta', 'to-port', 'to-v6']) assert.deepEqual(r['https://example.com/' + p], ['error', 'BLOCKED'], p);
  assert.deepEqual(r['https://example.com/loop'], ['error', 'TOO_MANY_REDIRECTS']);
  for (const host of ['evil.test.example', 'rebind.example', 'mapped.example', 'ula.example']) assert.deepEqual(r[`https://${host}/`], ['error', 'BLOCKED'], host);
  assert.deepEqual(r['https://missing.example/'], ['error', 'DNS']);
  assert.equal(out.items.find(i => i.url.endsWith('/self')).reasonText, '신뢰할 수 없는 인증서');
  assert.equal(out.items.find(i => i.url.endsWith('/altname')).reasonText, '인증서 주소 불일치');
  // 사설 주소로는 한 번도 접속하지 않았다(lookup이 막은 곳은 주소 없이 끝났다)
  for (const e of f.log) if (e.addresses) for (const a of e.addresses) assert.ok(pageFetch.publicAddress(a.address), e.href + ' ' + a.address);
  assert.ok(!f.log.some(e => /127\.0\.0\.1|8443|::ffff/.test(e.href)), 'the blocked redirect targets were never requested');
});

test('run: the real http and https request functions use the pinned lookup and never reach a private address', async () => {
  const a = auth();
  const probe = createSiteProbe({userData: temp(), getAuthState: a.get, lookup: async () => [{address: '127.0.0.1', family: 4}], limits: {urls: 20}});
  await probe.add({url: 'http://local-trick.example/'});
  await probe.add({url: 'https://local-trick.example/'});
  const out = await probe.run();
  assert.deepEqual(out.items.map(i => [i.status, i.reason]), [['error', 'BLOCKED'], ['error', 'BLOCKED']]);
});

test('run: at most four at once, seven seconds per URL, ten seconds overall — late ones are unknown, not dead', async () => {
  const routes = {};
  for (let i = 0; i < 8; i++) routes['https://example.com/s' + i] = {status: 200, delay: 30};
  let f = fixture({routes});
  for (let i = 0; i < 8; i++) await f.probe.add({url: 'https://example.com/s' + i});
  await f.probe.run();
  assert.equal(f.requestImpl.max(), 4);

  f = fixture({limits: {urlMs: 150, runMs: 260, concurrency: 1}, routes: {
    'https://example.com/h1': {hang: true}, 'https://example.com/h2': {hang: true}, 'https://example.com/h3': {status: 200},
  }});
  for (const p of ['h1', 'h2', 'h3']) await f.probe.add({url: 'https://example.com/' + p});
  const started = Date.now();
  const out = await f.probe.run();
  assert.ok(Date.now() - started < 1500, 'the run budget ends the run');
  assert.deepEqual(out.items.map(i => [i.status, i.reason]), [['unknown', 'TIMEOUT'], ['unknown', 'TIMEOUT'], ['unknown', 'TIMEOUT']],
    'the first hit its own limit, the second was cut by the run budget, the third never started');
  assert.ok(!f.log.some(e => e.href.endsWith('/h3')), 'nothing starts after the budget');
});

test('run: one run per login at a time, a login change drops the result, and an account change clears the last results', async () => {
  const f = fixture({routes: {'https://example.com/': {status: 200, delay: 20}}});
  await f.probe.add({url: 'https://example.com/'});
  const one = f.probe.run(), two = f.probe.run();
  const [r1, r2] = await Promise.all([one, two]);
  assert.equal(f.log.length, 1, 'single flight');
  assert.deepEqual(r1, r2);
  assert.ok(f.changes() >= 2);
  const three = f.probe.run();
  f.a.as(OTHER, 2);
  assert.deepEqual(await f.probe.run(), {ok: false, code: 'BUSY'});
  assert.deepEqual(await three, {ok: false, code: 'AUTH_CHANGED'});
  f.a.as(YUHO, 1);
  assert.equal((await f.probe.snapshot()).items[0].result.status, 'ok', 'the earlier result is kept for the same login');
  f.a.as(YUHO, 2);
  f.probe.accountChanged();
  const snap = await f.probe.snapshot();
  assert.deepEqual([snap.checkedAt, snap.items[0].result], [null, null], 'a new session generation starts clean');
});

test('checkUrl: a broken percent byte (%FF, EUC-KR) next to an encoded secret does not hide it', () => {
  const A = 'a'.repeat(30);
  for (const secret of ['https://example.com/%FF/sk%2Dant%2D' + A, 'https://example.com/%B0%A1/sk%252Dant%252D' + A, 'https://example.com/?q=%B0%A1&n=sk%252Dproj%252D' + A,
    'https://example.com/%FF%FE/x/ghp%5F' + 'b'.repeat(30)]) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  for (const fine of ['https://example.com/%B0%A1/page', 'https://example.com/%FF?page=2']) assert.equal(codeOf(fine), 'OK', fine);
});

test('a member file that is valid JSON but not a list object is broken too, and nothing overwrites it', async () => {
  for (const text of ['[]', '"abc"', '123', '{}', '{"items": "x"}', 'true']) {
    const userData = temp();
    const f = fixture({userData, viewer: true, routes: {'https://example.com/': {status: 200}}});
    const dir = path.join(userData, 'SolioSiteProbe');
    fs.mkdirSync(dir, {recursive: true});
    const file = path.join(dir, 'm-' + crypto.createHash('sha256').update(YUHO.synk_user_id).digest('hex') + '.json');
    fs.writeFileSync(file, text);
    assert.deepEqual(await f.probe.snapshot(), {ok: false, code: 'BROKEN', broken: true, limit: 10, items: []}, text);
    assert.deepEqual(await f.probe.add({url: 'https://example.com/'}), {ok: false, code: 'BROKEN'}, text);
    assert.deepEqual(await f.probe.remove({id: SEED.id}), {ok: false, code: 'BROKEN'}, text);
    assert.deepEqual(await f.probe.run(), {ok: false, code: 'BROKEN'}, text);
    assert.equal(fs.readFileSync(file, 'utf8'), text, 'the original stays for recovery');
    assert.equal(f.log.length, 0);
  }
});

test('run: when HEAD answers 405 the HEAD certificate still counts, together with the GET and redirect certificates', async () => {
  const f = fixture({routes: {
    'HEAD https://example.com/nohead': {status: 405, validTo: certIn(3.5)},
    'GET https://example.com/nohead': {status: 301, location: 'https://www.example.com/final', validTo: certIn(90)},
    'https://www.example.com/final': {status: 200, validTo: certIn(90)},
    'HEAD https://example.com/nohead-dead': {status: 405, validTo: certIn(-1.5)},
    'GET https://example.com/nohead-dead': {status: 200, validTo: certIn(90)},
  }});
  for (const url of ['https://example.com/nohead', 'https://example.com/nohead-dead']) assert.equal((await f.probe.add({url})).ok, true, url);
  const out = await f.probe.run();
  const by = Object.fromEntries(out.items.map(i => [i.url.split('/').pop(), i]));
  assert.deepEqual([by.nohead.status, by.nohead.reason, by.nohead.sslDaysLeft, by.nohead.redirected], ['warn', 'SSL_EXPIRING', 3, true]);
  assert.deepEqual([by['nohead-dead'].status, by['nohead-dead'].reason], ['error', 'SSL_EXPIRED']);
  assert.ok(!f.log.some(e => e.method === 'GET' && e.href === 'https://example.com/nohead-dead'), 'no GET after an expired HEAD certificate');
});

test('checkUrl: ordinary shop queries such as ?code=SUMMER10&state=CA are not mistaken for secrets', async () => {
  const shop = 'https://example.com/store?code=SUMMER10&state=CA';
  assert.equal(codeOf(shop), 'OK', shop);
  assert.equal(checkUrl(shop).href, shop);
  const f = fixture();
  const added = await f.probe.add({url: shop, label: '여름 할인'});
  assert.equal(added.ok, true, JSON.stringify(added));
  const snap = await f.probe.snapshot();
  assert.deepEqual(snap.items.map(it => it.url), [shop], 'it is stored and read back as is');
  assert.equal((await f.probe.add({url: 'https://example.com/store?code=WINTER20&state=NY'})).ok, true, 'another shop query is added next to it');
  assert.equal((await f.probe.snapshot()).items.length, 2);
  for (const secret of ['https://example.com/%FF/sk%2Dant%2D' + 'a'.repeat(30), 'https://example.com/hook/sk%252Dant%252D' + 'a'.repeat(30)]) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
});

test('one malformed item inside items makes the whole file BROKEN, and nothing overwrites it', async () => {
  const good = {id: 'abc12345', url: 'https://example.com/', label: 'ok'};
  for (const items of [[good, {url: 'https://example.org/', label: 'no id'}], [good, {...good}], [good, 'x'], [good, {id: 'zzz12345', url: 'http://10.0.0.1/'}],
    [good, {id: 'zzz12345', url: 'https://example.org/', label: 'a\nb'}],
    Array.from({length: 11}, (_, i) => ({id: 'item' + String(i).padStart(4, '0'), url: `https://example.com/${i}`}))]) {
    const userData = temp();
    const f = fixture({userData, routes: {'https://example.com/': {status: 200}}});
    const dir = path.join(userData, 'SolioSiteProbe');
    fs.mkdirSync(dir, {recursive: true});
    const file = path.join(dir, 'm-' + crypto.createHash('sha256').update(YUHO.synk_user_id).digest('hex') + '.json');
    const text = JSON.stringify({version: 1, seedRemoved: false, items});
    fs.writeFileSync(file, text);
    assert.deepEqual(await f.probe.snapshot(), {ok: false, code: 'BROKEN', broken: true, limit: 10, items: []}, text.slice(0, 120));
    assert.deepEqual(await f.probe.add({url: 'https://example.net/'}), {ok: false, code: 'BROKEN'});
    assert.deepEqual(await f.probe.remove({id: good.id}), {ok: false, code: 'BROKEN'});
    assert.deepEqual(await f.probe.run(), {ok: false, code: 'BROKEN'});
    assert.equal(fs.readFileSync(file, 'utf8'), text, 'the original stays for recovery');
    assert.equal(f.log.length, 0);
  }
});

/* ── 5차 재검수 GA2 · GA3: 새 주소는 인증 경로 · 세션 이름까지 막고, 예전 판에서 저장한 주소는 목록을 잠그지 않는다 ── */
test('add refuses sign-in callbacks and session parameters, but keeps a public session=morning or a shop code/state', async () => {
  const f = fixture();
  for (const secret of ['https://example.com/signin-oidc?code=sample&state=fixture', 'https://example.com/oauth/callback?code=demo&state=demo',
    'https://example.com/shop?PHPSESSID=abc', 'https://example.com/account?sessionid=demo', 'https://example.com/app?JSESSIONID=abc',
    'https://example.com/authorize?code=x', 'https://example.com/member-login?code=x', 'https://example.com/?id_token=x', 'https://example.com/?auth_token=x',
    'https://example.com/?authorization=x', 'https://example.com/?pwd=x', 'https://example.com/?passwd=x', 'https://example.com/f?X-Amz-Credential=x',
    'https://example.com/f?X-Goog-Signature=x', 'https://example.com/?session=' + 'f'.repeat(16), 'https://example.com/?session=' + 'Ab9_'.repeat(6)]) {
    assert.deepEqual(await f.probe.add({url: secret}), {ok: false, code: 'SECRET_IN_URL'}, secret);
  }
  for (const fine of ['https://example.com/events?session=morning', 'https://example.com/store?code=SUMMER10&state=CA']) {
    const added = await f.probe.add({url: fine});
    assert.equal(added.ok, true, fine + ' ' + JSON.stringify(added));
  }
  assert.deepEqual((await f.probe.snapshot()).items.map(it => it.url), ['https://example.com/events?session=morning', 'https://example.com/store?code=SUMMER10&state=CA']);
});

test('a URL saved by an older version opens without BROKEN, can be removed, and structural damage still locks the file', async () => {
  const userData = temp();
  const f = fixture({userData, routes: {'https://example.com/events?session=morning': {status: 200}, 'https://example.com/old?token=legacy': {status: 200}}});
  const dir = path.join(userData, 'SolioSiteProbe');
  fs.mkdirSync(dir, {recursive: true});
  const file = path.join(dir, 'm-' + crypto.createHash('sha256').update(YUHO.synk_user_id).digest('hex') + '.json');
  const items = [{id: 'old00001', url: 'https://example.com/events?session=morning', label: '일정'}, {id: 'old00002', url: 'https://example.com/old?token=legacy', label: '옛 주소'}];
  fs.writeFileSync(file, JSON.stringify({version: 1, seedRemoved: false, items}));
  const snap = await f.probe.snapshot();
  assert.equal(snap.ok, true, JSON.stringify(snap));
  assert.equal(snap.broken, undefined);
  // 비밀 포함 옛 주소는 쿼리를 가려 보이고(6차 재검수 GA2 · GA7) 점검 요청을 보내지 않는다
  assert.deepEqual(snap.items.map(it => it.url), ['https://example.com/events?session=morning', 'https://example.com']);
  assert.deepEqual(snap.items.map(it => it.label), ['일정', 'example.com']);
  assert.deepEqual(snap.items.map(it => it.secretMasked === true), [false, true]);
  const ran = await f.probe.run();
  assert.equal(ran.ok, true, JSON.stringify(ran));
  assert.deepEqual(ran.items.map(it => it.status), ['ok', 'error']);
  assert.deepEqual(ran.items.map(it => [it.url, it.label]), [['https://example.com/events?session=morning', '일정'], ['https://example.com', 'example.com']]);
  assert.equal(ran.items[1].reason, 'SECRET_IN_URL');
  assert.ok(!JSON.stringify(ran).includes('token=legacy'));
  assert.ok(!f.log.some(r => String(r.href).includes('token=legacy')), 'no request goes to the secret URL');
  const removed = await f.probe.remove({id: 'old00002'});
  assert.equal(removed.ok, true, JSON.stringify(removed));
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).items.map(it => it.id), ['old00001']);
  // the same old URL cannot be added again
  assert.deepEqual(await f.probe.add({url: 'https://example.com/old?token=legacy'}), {ok: false, code: 'SECRET_IN_URL'});
  // structural damage and unsafe addresses stay BROKEN, and the original is kept
  for (const bad of [[{id: 'bad', url: 'https://example.com/'}], [{id: 'okid0001', url: 'http://10.0.0.1/?token=x'}], [{id: 'okid0001', url: 'https://example.com:8443/'}],
    [{id: 'okid0001', url: 'ftp://example.com/'}], [{id: 'okid0001', url: 'https://example.com/', label: 'sk-ant-' + 'a'.repeat(30)}]]) {
    const text = JSON.stringify({version: 1, seedRemoved: false, items: bad});
    fs.writeFileSync(file, text);
    assert.deepEqual(await f.probe.snapshot(), {ok: false, code: 'BROKEN', broken: true, limit: 10, items: []}, text);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
});

/* ── 6차 재검수 GA2 · GA7: 예전 판에서 저장된 비밀 포함 주소는 가려 보이고, 요청은 0회, 지울 수 있다 ── */
test('a legacy sign-in callback URL with code/state is masked in the list, never requested, answers SECRET_IN_URL, and can be removed', async () => {
  const userData = temp();
  const secretUrl = 'https://example.com/signin-oidc?code=sample&state=fixture';
  const f = fixture({userData, routes: {[secretUrl]: {status: 200}}});
  const dir = path.join(userData, 'SolioSiteProbe');
  fs.mkdirSync(dir, {recursive: true});
  const file = path.join(dir, 'm-' + crypto.createHash('sha256').update(YUHO.synk_user_id).digest('hex') + '.json');
  fs.writeFileSync(file, JSON.stringify({version: 1, seedRemoved: false, items: [{id: 'legacy01', url: secretUrl, label: '로그인 콜백'}]}));
  const snap = await f.probe.snapshot();
  assert.equal(snap.ok, true, JSON.stringify(snap));
  assert.equal(snap.broken, undefined);
  assert.equal(snap.items.length, 1);
  assert.equal(snap.items[0].url, 'https://example.com');
  assert.equal(snap.items[0].label, 'example.com');
  assert.equal(snap.items[0].secretMasked, true);
  assert.ok(!JSON.stringify(snap).includes('code=sample') && !JSON.stringify(snap).includes('state=fixture'));
  const ran = await f.probe.run();
  assert.equal(ran.ok, true, JSON.stringify(ran));
  assert.equal(f.log.length, 0, 'no network request at all');
  assert.equal(ran.items[0].status, 'error');
  assert.equal(ran.items[0].reason, 'SECRET_IN_URL');
  assert.equal(ran.items[0].reasonText, '비밀값이 포함된 주소라 확인하지 않음');
  assert.ok(!JSON.stringify(ran).includes('code=sample'));
  const after = await f.probe.snapshot();
  assert.ok(!JSON.stringify(after).includes('code=sample'));
  const removed = await f.probe.remove({id: 'legacy01'});
  assert.equal(removed.ok, true, JSON.stringify(removed));
  assert.deepEqual(removed.items, []);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).items, []);
});

/* ── 6차 재검수 GA3 · GA8: 하이픈 · 대소문자 변형과 끝이 session인 토큰 이름도 막는다 ── */
test('checkUrl: session-id, idToken, access-token, client-secret, api-key and user_session=<token> are refused; session=morning is kept', () => {
  const hex = 'a'.repeat(16) + '0123456789abcdef';
  for (const secret of ['https://example.com/?session-id=demo', 'https://example.com/?idToken=demo', 'https://example.com/?accessToken=demo',
    'https://example.com/?access-token=demo', 'https://example.com/?id-token=demo', 'https://example.com/?refresh-token=demo', 'https://example.com/?auth-token=demo',
    'https://example.com/?authToken=demo', 'https://example.com/?refreshToken=demo', 'https://example.com/?clientSecret=demo', 'https://example.com/?client-secret=demo',
    'https://example.com/?api-key=demo', 'https://example.com/?X-Amz-Signature=demo', `https://example.com/?user_session=${hex}`, `https://example.com/?user-session=${hex}`,
    `https://example.com/?session=${hex}`, 'https://example.com/events?user_session=morning', 'https://example.com/events?user-session=morning']) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  for (const fine of ['https://example.com/events?session=morning']) {
    assert.equal(checkUrl(fine).href, fine);
  }
});

/* ── 7차 재검수 GA2 · GA4: 경로에 비밀이 든 옛 주소와 이름에 비밀 주소가 든 옛 항목은 출처 · 도메인만 보인다 ── */
function writeLegacy(userData, items) {
  const dir = path.join(userData, 'SolioSiteProbe');
  fs.mkdirSync(dir, {recursive: true});
  const file = path.join(dir, 'm-' + crypto.createHash('sha256').update(YUHO.synk_user_id).digest('hex') + '.json');
  fs.writeFileSync(file, JSON.stringify({version: 1, seedRemoved: false, items}));
  return file;
}
test('a legacy URL with a secret in its path shows only its origin, is never requested, and can be removed', async () => {
  const userData = temp();
  const secretUrl = 'https://example.com/hook/sk-ant-' + 'a'.repeat(30);
  const f = fixture({userData, routes: {[secretUrl]: {status: 200}}});
  const file = writeLegacy(userData, [{id: 'legacy02', url: secretUrl, label: '웹훅'}]);
  const snap = await f.probe.snapshot();
  assert.equal(snap.ok, true, JSON.stringify(snap));
  assert.deepEqual(snap.items.map(it => [it.url, it.label, it.secretMasked]), [['https://example.com', 'example.com', true]]);
  assert.ok(!JSON.stringify(snap).includes('sk-ant-'));
  const ran = await f.probe.run();
  assert.equal(ran.ok, true, JSON.stringify(ran));
  assert.equal(f.log.length, 0, 'no network request at all');
  assert.equal(ran.items[0].reason, 'SECRET_IN_URL');
  assert.deepEqual([ran.items[0].url, ran.items[0].label], ['https://example.com', 'example.com']);
  assert.ok(!JSON.stringify(ran).includes('sk-ant-'));
  const removed = await f.probe.remove({id: 'legacy02'});
  assert.equal(removed.ok, true, JSON.stringify(removed));
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).items, []);
});

test('a legacy sign-in callback stored in both url and label leaks code/state through neither; a secret label on a clean URL is masked too', async () => {
  const userData = temp();
  const secretUrl = 'https://example.com/signin-oidc?code=sample&state=fixture';
  const f = fixture({userData, routes: {'https://example.com/': {status: 200}}});
  const file = writeLegacy(userData, [{id: 'legacy03', url: secretUrl, label: secretUrl},
    {id: 'clean001', url: 'https://example.com/', label: secretUrl}]);
  const snap = await f.probe.snapshot();
  assert.equal(snap.ok, true, JSON.stringify(snap));
  assert.deepEqual(snap.items.map(it => [it.url, it.label, it.secretMasked]), [['https://example.com', 'example.com', true], ['https://example.com/', 'example.com', true]]);
  const ran = await f.probe.run();
  assert.equal(ran.ok, true, JSON.stringify(ran));
  assert.deepEqual(ran.items.map(it => [it.url, it.label]), [['https://example.com', 'example.com'], ['https://example.com/', 'example.com']]);
  for (const text of [JSON.stringify(snap), JSON.stringify(ran)]) assert.ok(!text.includes('code=sample') && !text.includes('state=fixture'), text);
  // 다른 항목을 지워도 남은 항목의 원본은 그대로 저장된다
  const removed = await f.probe.remove({id: 'legacy03'});
  assert.equal(removed.ok, true, JSON.stringify(removed));
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).items.map(it => [it.id, it.url, it.label]), [['clean001', 'https://example.com/', secretUrl]]);
});

test('add refuses a label that carries a secret address, and keeps ordinary labels', async () => {
  const f = fixture();
  assert.deepEqual(await f.probe.add({url: 'https://example.com/a', label: 'https://example.com/signin-oidc?code=sample&state=fixture'}), {ok: false, code: 'SECRET_IN_URL'});
  for (const [url, label] of [['https://example.com/b', '여름 할인'], ['https://example.com/c', 'SYNK 홈']]) {
    const added = await f.probe.add({url, label});
    assert.equal(added.ok, true, label + ' ' + JSON.stringify(added));
  }
});

/* ── 7차 재검수 GA5: 경로 매개변수(매트릭스)도 비밀값 규칙으로 본다 ── */
test('checkUrl: matrix parameters with session or token names are refused; a public matrix path is kept', () => {
  for (const secret of ['https://example.com/shop;jsessionid=fixture', 'https://example.com/shop;session-id=demo', 'https://example.com/shop;user_session=morning',
    'https://example.com/shop;token=abc', 'https://example.com/shop%3Bjsessionid=fixture', 'https://example.com/signin-oidc;x=1?code=a']) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  for (const fine of ['https://example.com/shop;color=blue', 'https://example.com/store?code=SUMMER10&state=CA', 'https://example.com/events?session=morning']) {
    assert.equal(checkUrl(fine).href, fine);
  }
});

/* ── 8차 재검수 GA1: 경로 매개변수 값 안의 %26(&)은 매개변수 구분자가 아니다 ── */
test('checkUrl · add · snapshot · run: a matrix value with an encoded & (Lock%26Key) stays one public parameter; matrix secrets are still refused', async () => {
  const brand = 'https://example.com/catalog;brand=Lock%26Key';
  assert.equal(checkUrl(brand).href, brand);
  for (const secret of ['https://example.com/shop;jsessionid=fixture', 'https://example.com/shop%3Bjsessionid=fixture', 'https://example.com/shop;a=1;token=abc',
    'https://example.com/shop;user_session=morning', 'https://example.com/signin-oidc;x=1?code=a']) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  const f = fixture({routes: {[brand]: {status: 200}}});
  const added = await f.probe.add({url: brand, label: brand});
  assert.equal(added.ok, true, JSON.stringify(added));
  const snap = await f.probe.snapshot();
  assert.deepEqual(snap.items.map(it => [it.url, it.label, it.secretMasked]), [[brand, brand, undefined]]);
  const ran = await f.probe.run();
  assert.equal(ran.ok, true, JSON.stringify(ran));
  assert.deepEqual(ran.items.map(it => [it.url, it.label, it.secretMasked, it.status]), [[brand, brand, undefined, 'ok']]);
  assert.deepEqual(f.log.map(e => [e.method, e.href]), [['HEAD', brand]]);
});

/* ── 8차 재검수 GA2: 이름 칸의 주소는 주소 칸과 같은 규칙으로 본다 ── */
test('label: a public shop address (?code=&state=) is kept as written; callback, matrix, fragment and plain-text secrets are refused or masked', async () => {
  const shop = 'https://example.com/store?code=SUMMER10&state=CA';
  const f = fixture({routes: {[shop]: {status: 200}}});
  const added = await f.probe.add({url: shop, label: shop});
  assert.equal(added.ok, true, JSON.stringify(added));
  const snap = await f.probe.snapshot();
  assert.deepEqual(snap.items.map(it => [it.url, it.label, it.secretMasked]), [[shop, shop, undefined]]);
  const ran = await f.probe.run();
  assert.equal(ran.ok, true, JSON.stringify(ran));
  assert.deepEqual(ran.items.map(it => [it.url, it.label, it.secretMasked, it.status]), [[shop, shop, undefined, 'ok']]);

  const secretLabels = ['https://example.com/signin-oidc?code=sample&state=fixture', 'https://example.com/shop;jsessionid=fixture',
    shop + '#token=abc', 'https://example.com/store#/signin-oidc?code=sample', 'https://a.co/?next=https://a.co/?token=abc', 'Cookie: sid=abc'];
  for (const label of secretLabels) {
    assert.deepEqual(await f.probe.add({url: 'https://example.com/clean', label}), {ok: false, code: 'SECRET_IN_URL'}, label);
  }
  assert.equal((await f.probe.add({url: 'https://example.com/upper', label: 'HTTPS://example.com/store?code=SUMMER10&state=CA'})).ok, true);
  assert.equal(checkUrl('https://example.com/store#brand=Lock%26Key').href, 'https://example.com/store');

  // 기존 파일에서 읽을 때도 공개 주소 이름은 그대로, 비밀 이름은 도메인으로 가린다
  const userData = temp();
  const g = fixture({userData, routes: {[shop]: {status: 200}, 'https://example.com/': {status: 200}}});
  writeLegacy(userData, [{id: 'shop0001', url: shop, label: shop},
    ...secretLabels.map((label, i) => ({id: 'mask000' + i, url: 'https://example.com/', label}))]);
  const legacy = await g.probe.snapshot();
  assert.equal(legacy.ok, true, JSON.stringify(legacy));
  assert.deepEqual(legacy.items.map(it => [it.label, it.secretMasked]),
    [[shop, undefined], ...secretLabels.map(() => ['example.com', true])]);
  const legacyRun = await g.probe.run();
  assert.equal(legacyRun.ok, true, JSON.stringify(legacyRun));
  assert.deepEqual(legacyRun.items.map(it => it.label), [shop, ...secretLabels.map(() => 'example.com')]);
  for (const text of [JSON.stringify(legacy), JSON.stringify(legacyRun)]) {
    for (const leak of ['code=sample', 'jsessionid', 'token=abc', 'sid=abc']) assert.ok(!text.includes(leak), leak);
  }
});
