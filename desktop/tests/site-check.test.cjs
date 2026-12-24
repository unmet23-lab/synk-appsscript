'use strict';
/* 내 사이트 점검이 하는 일(src/site-check.cjs): 주소와 이름 검사(사설 주소, 비밀값), 접속과 판정(인증서, 옮겨 감, 막아 둔 곳, 늦은 답).
   바깥 인터넷에 나가지 않는다. 이름 풀이는 주입한 lookup, 요청은 주입한 가짜 request이고, 진짜 http와 https.request는 사설 주소 차단과 이 PC 안에 세운 서버의 별난 답만 확인한다.
   언제 보고 무엇을 부르는지는 카드의 일이라 tests/standard/사이트.cjs가 본다 */
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net'), http = require('node:http'), tls = require('node:tls');
const {EventEmitter} = require('node:events');
const {createChecker, checkUrl, cleanLabel, labelHasSecret, hostOf, readable, LIMITS} = require('../src/site-check.cjs');
const pageFetch = require('../src/office-page-fetch.cjs');

const codeOf = value => { try { checkUrl(value); return 'OK'; } catch (e) { return e.code; } };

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
  assert.deepEqual([LIMITS.urls, LIMITS.urlLength, LIMITS.label, LIMITS.redirects, LIMITS.urlMs, LIMITS.warnDays, LIMITS.lastDays], [10, 512, 60, 20, 7000, 14, 3]);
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

test('checkUrl: a broken percent byte (%FF, EUC-KR) next to an encoded secret does not hide it', () => {
  const A = 'a'.repeat(30);
  for (const secret of ['https://example.com/%FF/sk%2Dant%2D' + A, 'https://example.com/%B0%A1/sk%252Dant%252D' + A, 'https://example.com/?q=%B0%A1&n=sk%252Dproj%252D' + A,
    'https://example.com/%FF%FE/x/ghp%5F' + 'b'.repeat(30)]) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  for (const fine of ['https://example.com/%B0%A1/page', 'https://example.com/%FF?page=2']) assert.equal(codeOf(fine), 'OK', fine);
});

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

test('checkUrl: matrix parameters with session or token names are refused; a public matrix path is kept', () => {
  for (const secret of ['https://example.com/shop;jsessionid=fixture', 'https://example.com/shop;session-id=demo', 'https://example.com/shop;user_session=morning',
    'https://example.com/shop;token=abc', 'https://example.com/shop%3Bjsessionid=fixture', 'https://example.com/signin-oidc;x=1?code=a']) {
    assert.equal(codeOf(secret), 'SECRET_IN_URL', secret);
  }
  for (const fine of ['https://example.com/shop;color=blue', 'https://example.com/store?code=SUMMER10&state=CA', 'https://example.com/events?session=morning']) {
    assert.equal(checkUrl(fine).href, fine);
  }
});

test('이름 칸: 공개 주소는 그대로 두고, 로그인 콜백과 열쇠가 든 글은 가린다', () => {
  const url = new URL('https://example.com/store'), shop = 'https://example.com/store?code=SUMMER10&state=CA';
  assert.equal(cleanLabel('', url), 'example.com', '이름을 적지 않으면 도메인이다');
  assert.equal(cleanLabel(' 여름 할인 ', url), '여름 할인');
  for (const bad of ['x'.repeat(61), 'a\nb', 7, 'sk-ant-' + 'a'.repeat(30)]) assert.throws(() => cleanLabel(bad, url), {code: 'VALUE'}, String(bad).slice(0, 20));
  for (const fine of [shop, 'HTTPS://example.com/store?code=SUMMER10&state=CA', '여름 할인', 'SYNK 홈', 'https://example.com/catalog;brand=Lock%26Key']) assert.equal(labelHasSecret(fine), false, fine);
  for (const secret of ['https://example.com/signin-oidc?code=sample&state=fixture', 'https://example.com/shop;jsessionid=fixture', shop + '#token=abc', 'https://example.com/store#/signin-oidc?code=sample',
    'https://a.co/?next=https://a.co/?token=abc', 'Cookie: sid=abc']) assert.equal(labelHasSecret(secret), true, secret);
  assert.equal(checkUrl('https://example.com/store#brand=Lock%26Key').href, 'https://example.com/store');
});

test('한글 주소는 적으신 글자로 보이고, 접속할 때는 원래 꼴 그대로다', () => {
  const url = checkUrl('https://한글가게.한국/겨울%20케이크?맛=딸기&n=50%25'), plain = new URL('https://shop.example.com/a%20b/%2Fc');
  assert.match(url.href, /^https:\/\/xn--[a-z0-9-]+\.xn--3e0b707e\/%EA%B2%A8/, '저장하고 여는 주소는 바꾸지 않는다');
  assert.equal(readable(url), 'https://한글가게.한국/겨울%20케이크?맛=딸기&n=50%25'); assert.equal(new URL(readable(url)).href, url.href, '보이는 주소를 그대로 적어도 같은 곳이다');
  assert.equal(readable(plain), plain.href, '글자가 아닌 것은 그대로 둔다');
  for (const odd of ['https://x.example.com/%FF%ED%95%9C', 'https://x.example.com/%E2%80%AEabc', 'https://1.1.1.1/', 'https://[2606:4700:4700::1111]/']) assert.equal(readable(new URL(odd)), odd, odd);
  assert.deepEqual([hostOf(url), cleanLabel('', url), cleanLabel(url.hostname, url), cleanLabel('내 가게', url)], ['한글가게.한국', '한글가게.한국', '한글가게.한국', '내 가게'], '이름이 없거나 옛 판이 도메인을 넣어 둔 것이면 읽을 수 있는 도메인이 이름이다');
});

/* ── 접속과 판정 ── */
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
  '1.1.1.1': [{address: '1.1.1.1', family: 4}],
  [new URL('https://한글가게.한국/').hostname]: [{address: '93.184.215.14', family: 4}],
};
const resolver = async host => { if (!DNS[host]) throw Object.assign(new Error('getaddrinfo ENOTFOUND ' + host), {code: 'ENOTFOUND'}); return DNS[host]; };
/* 가짜 request. 먼저 넘겨받은 lookup으로 접속 자리를 정한다(소켓처럼). 길은 routes[href]이고, 배열이면 부를 때마다 차례로 쓴다. days는 인증서가 며칠 남았나, life는 모두 며칠짜리인가, hang이면 끊길 때까지 답하지 않는다 */
const NOW = new Date('2026-12-24T15:00:00').getTime(), DAY = 864e5;
function fake(routes, limits = {}, trust = () => null) {
  const log = [];
  const requestImpl = (url, options, onResponse) => {
    const req = new EventEmitter();
    req.end = () => options.lookup(url.hostname.replace(/^\[|\]$/g, ''), {all: true}, (err, addresses) => {
      log.push({method: options.method, href: url.href, host: url.hostname, agent: options.agent, rejectUnauthorized: options.rejectUnauthorized, cookie: options.headers.Cookie ?? null, addresses: err ? null : addresses, addressMs: options.autoSelectFamilyAttemptTimeout});
      if (err) { req.emit('error', err); return; }
      let r = routes[url.href]; if (Array.isArray(r)) r = r.length > 1 ? r.shift() : r[0];
      if (typeof r === 'function') r = r(options);
      if (!r) { req.emit('error', Object.assign(new Error('x'), {code: 'ECONNREFUSED'})); return; }
      if (options.signal.aborted) { req.emit('error', Object.assign(new Error('aborted'), {code: 'ABORT_ERR'})); return; }
      if (r.hang) { options.signal.addEventListener('abort', () => req.emit('error', Object.assign(new Error('aborted'), {code: 'ABORT_ERR'})), {once: true}); return; }
      if (r.error) { req.emit('error', Object.assign(new Error('x'), {code: r.error})); return; }
      setImmediate(() => onResponse({statusCode: r.status, headers: {...(r.to ? {location: r.to} : {}), ...r.headers}, socket: {getPeerCertificate: () => (r.days === undefined ? {} : {valid_to: new Date(NOW + r.days * DAY).toUTCString(), ...(r.life ? {valid_from: new Date(NOW + (r.days - r.life) * DAY).toUTCString()} : {})})}, destroy() {}}));
    });
    return req;
  };
  const check = createChecker({lookup: resolver, requestImpl, trust, now: () => NOW, limits: {againMs: 1, ...limits}});
  return {log, look: async url => { const v = await check(url, new AbortController().signal); return [v.status, v.reason, v.http]; }, check};
}

test('잘 열리는 곳, 오류로 답하는 곳, 옮겨 가는 곳을 가른다', async () => {
  const f = fake({
    'https://example.com/ok': {status: 200, days: 90}, 'https://example.com/gone': {status: 404, days: 90}, 'https://example.com/fail': {status: 503, days: 90}, 'http://example.com/plain': {status: 204},
    'https://example.com/moved': {status: 301, to: '/new', days: 90}, 'https://example.com/new': {status: 302, to: 'https://www.example.com/', days: 90}, 'https://www.example.com/': {status: 200, days: 90}, 'https://shop.example.com/': {status: 200, days: 40},
    ...Object.fromEntries(Array.from({length: 21}, (_, i) => ['https://example.com/r' + i, {status: 302, to: '/r' + (i + 1)}])), 'https://example.com/r21': {status: 200}, 'https://example.com/loop': {status: 302, to: '/loop'}, 'https://example.com/nowhere': {status: 302, to: 'http://['},
  });
  assert.deepEqual(await f.look('https://example.com/ok'), ['ok', null, 200]);
  assert.deepEqual(await f.look('https://example.com/gone'), ['error', 'HTTP_STATUS', 404]);
  assert.deepEqual(await f.look('https://example.com/fail'), ['error', 'HTTP_STATUS', 503]);
  assert.deepEqual(await f.look('http://example.com/plain'), ['ok', null, 204]);
  assert.deepEqual(await f.look('https://example.com/moved'), ['ok', null, 200]);
  assert.deepEqual(await f.look('https://shop.example.com/'), ['ok', null, 200], '공개 IPv6 답도 괜찮다');
  assert.deepEqual([await f.look('https://example.com/r1'), await f.look('https://example.com/r0')], [['ok', null, 200], ['error', 'TOO_MANY_REDIRECTS', 302]], '브라우저처럼 스무 번까지 따라간다');
  assert.deepEqual(await f.look('https://example.com/loop'), ['error', 'TOO_MANY_REDIRECTS', 302]);
  assert.deepEqual(await f.look('https://example.com/nowhere'), ['error', 'HTTP_STATUS', 302], '갈 수 없는 꼴의 주소로 보내면 손님께도 화면이 없다');
  for (const e of f.log) {
    assert.ok(e.addressMs >= 2000, '먼 나라의 서버가 이어질 만큼 기다린다');
    assert.equal(e.method, 'GET', '손님이 여실 때처럼 묻는다'); assert.equal(e.agent, false);
    assert.ok(!/^\d|^\[/.test(e.host), '도메인 이름을 그대로 두어 인증서 검사가 선다');
    assert.equal(e.rejectUnauthorized, e.href.startsWith('https:') ? true : undefined, e.href);
  }
});

test('인증서: 오늘 안에 끝나는 것은 아직 유효하고, 지나온 것 가운데 가장 먼저 끝나는 날로 말한다', async () => {
  const f = fake({
    'https://example.com/d15': {status: 200, days: 15.1}, 'https://example.com/d14': {status: 200, days: 14.5}, 'https://example.com/d3': {status: 200, days: 3.5}, 'https://example.com/today': {status: 200, days: 0.25}, 'https://example.com/past': {status: 200, days: -0.25},
    'https://example.com/short': {status: 301, to: 'https://www.example.com/long', days: 3.5}, 'https://www.example.com/long': {status: 200, days: 90}, 'http://example.com/hop': {status: 301, to: 'https://www.example.com/long'},
  });
  const seen = {}; for (const p of ['d15', 'd14', 'd3', 'today', 'past', 'short']) seen[p] = (await f.look('https://example.com/' + p)).slice(0, 2).join(' ');
  assert.deepEqual(seen, {d15: 'ok ', d14: 'warn SSL_EXPIRING', d3: 'warn SSL_ENDING', today: 'warn SSL_ENDING', past: 'error SSL_EXPIRED', short: 'warn SSL_ENDING'});
  assert.equal((await f.check('https://example.com/short', new AbortController().signal)).certUntil, '2026-12-28', '등록한 도메인의 것이 먼저 끝난다');
  assert.equal((await f.check('http://example.com/hop', new AbortController().signal)).certUntil, '2027-03-24', '보안 연결이 아닌 첫 걸음에는 셀 인증서가 없다');
});

test('짧은 인증서(45일, 엿새)는 저절로 바뀔 때가 지나서도 그대로일 때 말한다', async () => {
  const got = {}, ways = {'45 14.5': 'ok', '45 8.5': 'SSL_EXPIRING', '45 2.9': 'SSL_ENDING', '6.7 4': 'ok', '6.7 1.2': 'SSL_EXPIRING', '6.7 0.3': 'SSL_ENDING', '90 14.5': 'SSL_EXPIRING', '90 3.5': 'SSL_ENDING', '398 14.5': 'SSL_EXPIRING', '398 15.5': 'ok'};
  for (const way of Object.keys(ways)) { const [life, days] = way.split(' ').map(Number), [status, reason] = await fake({'https://example.com/': {status: 200, days, life}}).look('https://example.com/'); got[way] = reason ?? status; }
  assert.deepEqual(got, ways);
});

test('자동 점검을 막는 곳들이 지어 쓰는 번호는 막아 둔 것이고, 이름 없는 오백 번대는 고장이다', async () => {
  const f = fake(Object.fromEntries([418, 430, 490, 999, 400, 405, 451, 520, 599].map(status => ['https://example.com/' + status, {status}]))), got = {};
  for (const n of [418, 430, 490, 999, 400, 405, 451, 520, 599]) got[n] = (await f.look('https://example.com/' + n))[1];
  assert.deepEqual(got, {418: 'SHUT', 430: 'SHUT', 490: 'SHUT', 999: 'SHUT', 400: 'HTTP_STATUS', 405: 'HTTP_STATUS', 451: 'HTTP_STATUS', 520: 'HTTP_STATUS', 599: 'HTTP_STATUS'});
});

test('막아 둔 곳은 고장이 아니라 볼 수 없는 것이다', async () => {
  const f = fake({'https://example.com/a': {status: 401}, 'https://example.com/b': {status: 403}, 'https://example.com/c': {status: 429}, 'https://example.com/d': {status: 406}, 'https://example.com/e': {status: 503, headers: {'cf-mitigated': 'challenge'}}, 'https://example.com/f': {status: 202, headers: {'x-amzn-waf-action': 'challenge'}}, 'https://example.com/g': {status: 403, days: 5}});
  for (const p of 'abcdef') assert.deepEqual((await f.look('https://example.com/' + p)).slice(0, 2), ['guarded', 'SHUT'], p);
  assert.deepEqual((await f.look('https://example.com/g')).slice(0, 2), ['warn', 'SSL_EXPIRING'], '막아 두었어도 인증서가 끝나 가는 것은 보인다');
});

test('쿠키를 심고 제자리로 돌려보내는 곳을 고리로 보지 않는다. 쿠키는 준 곳에만 돌려준다', async () => {
  const f = fake({
    'https://example.com/': o => (/(?:^|; )seen=1(?:;|$)/.test(o.headers.Cookie ?? '') ? {status: 302, to: 'https://www.example.com/'} : {status: 302, to: '/', headers: {'set-cookie': ['seen=1; Path=/; HttpOnly', 'lang=ko']}}),
    'https://www.example.com/': {status: 200},
  });
  assert.deepEqual(await f.look('https://example.com/'), ['ok', null, 200]);
  assert.deepEqual(f.log.map(e => e.cookie), [null, 'seen=1; lang=ko', null]);
});

test('쿠키를 적어 준 도메인 안에서도 돌려주고, 남의 도메인에 심으려는 것은 버린다', async () => {
  const f = fake({
    'https://www.example.com/': {status: 302, to: 'https://example.com/in', headers: {'set-cookie': ['all=1; Domain=.example.com; Path=/', 'mine=1; Path=/', 'other=1; Domain=shop.example.com', 'com=1; Domain=com', 'twice=1; Domain=shop.example.com; Domain=example.com']}},
    'https://example.com/in': {status: 302, to: 'https://shop.example.com/', headers: {'set-cookie': ['self=1', 'up=1; Domain=EXAMPLE.com']}}, 'https://shop.example.com/': {status: 302, to: 'https://1.1.1.1/'},
    'https://1.1.1.1/': {status: 302, to: '/end', headers: {'set-cookie': ['ip=1; Domain=1.1.1.1', 'part=1; Domain=1.1']}}, 'https://1.1.1.1/end': {status: 200},
  });
  assert.deepEqual(await f.look('https://www.example.com/'), ['ok', null, 200]);
  assert.deepEqual(f.log.map(e => e.cookie), [null, 'all=1; twice=1', 'all=1; twice=1; up=1', null, 'ip=1']);
});

test('기간이 날이 아닌 쿠키와 이름 없는 쿠키도 돌려주고, 보낼 수 없는 글자가 든 것은 버린다', async () => {
  const f = fake({'https://example.com/': {status: 302, to: '/in', headers: {'set-cookie': ['a=1; Expires=0', 'b=1; Expires=-1', 'c=1; Max-Age=', 'seen', 'gone=1; Expires=Thu, 01-Jan-1970 00:00:01 GMT', 'bad=\x01', '', 'ko=\xea\xb0\x80']}}, 'https://example.com/in': {status: 200}});
  assert.deepEqual(await f.look('https://example.com/'), ['ok', null, 200]); assert.deepEqual(f.log.map(e => e.cookie), [null, 'a=1; b=1; c=1; seen; ko=\xea\xb0\x80']);
});

test('옮겨 가라는 주소에 한글을 그대로 적은 곳도 브라우저처럼 따라간다', async () => {
  const raw = s => Buffer.from(s, 'utf8').toString('latin1'), host = new URL('https://한글가게.한국/').href; // 노드는 머리글을 한 바이트씩 글자로 읽는다
  const f = fake({'https://example.com/': {status: 302, to: raw('/겨울?맛=딸기')}, [new URL('https://example.com/겨울?맛=딸기').href]: {status: 200}, 'https://example.com/host': {status: 301, to: raw('https://한글가게.한국/')}, [host]: {status: 200}, 'https://example.com/euc': {status: 302, to: '/\xb0\xa1'}, 'https://example.com/%B0%A1': {status: 200}});
  for (const p of ['', 'host', 'euc']) assert.deepEqual(await f.look('https://example.com/' + p), ['ok', null, 200], p);
});

test('보안 연결에서만 쓰라고 한 쿠키는 보안 연결이 아닌 곳에 보내지 않는다', async () => {
  const f = fake({
    'https://example.com/': {status: 302, to: 'http://example.com/plain', headers: {'set-cookie': ['sess=1; Path=/; Secure; HttpOnly', 'lang=ko; path=/']}}, 'http://example.com/plain': {status: 302, to: 'https://example.com/in'}, 'https://example.com/in': {status: 200},
  });
  assert.deepEqual(await f.look('https://example.com/'), ['ok', null, 200]);
  assert.deepEqual(f.log.map(e => e.cookie), [null, 'lang=ko', 'sess=1; lang=ko']);
});

test('옮겨 가는 사이에 기간이 지난 쿠키는 돌려주지 않는다', async () => {
  let at = NOW; const log = [], hops = {'/': ['/two', ['a=1; Max-Age=1', 'b=1; Max-Age=60', `c=1; Expires=${new Date(NOW + 2000).toUTCString()}`, 'd=1']], '/two': ['/three', []], '/three': [null, []]};
  const requestImpl = (url, options, cb) => { const req = new EventEmitter(); req.end = () => { log.push(options.headers.Cookie ?? null); const [to, set] = hops[url.pathname]; at += 1500; queueMicrotask(() => cb({statusCode: to ? 302 : 200, headers: {...(to ? {location: to} : {}), 'set-cookie': set}, socket: null, destroy() {}})); }; return req; };
  const check = createChecker({lookup: async () => [{address: '93.184.216.34', family: 4}], requestImpl, now: () => at});
  assert.equal((await check('https://example.com/', new AbortController().signal)).status, 'ok');
  assert.deepEqual(log, [null, 'a=1; b=1; c=1; d=1', 'b=1; d=1']);
});
test('쿠키는 적힌 경로와 기간 안에서만 돌려준다', async () => {
  const f = fake({
    'https://example.com/shop/start': {status: 302, to: '/shop/go', headers: {'set-cookie': ['a=1; Path=/shop', 'b=1; Path=/admin', 'c=1', 'd=1; Path=/; Max-Age=0', 'e=1; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT', 'g=1; Path=/']}},
    'https://example.com/shop/go': {status: 302, to: '/shopping', headers: {'set-cookie': ['g=; Path=/; Max-Age=0', 'h=1; Max-Age=60; Expires=Thu, 01 Jan 1970 00:00:00 GMT']}},
    'https://example.com/shopping': {status: 302, to: '/shop/end'}, 'https://example.com/shop/end': {status: 200},
  });
  assert.deepEqual(await f.look('https://example.com/shop/start'), ['ok', null, 200]);
  assert.deepEqual(f.log.map(e => e.cookie), [null, 'a=1; c=1; g=1', null, 'a=1; c=1; h=1']);
});

test('옛 쿠키를 잔뜩 지우라고 해도 새로 준 것은 돌려준다', async () => {
  const f = fake({'https://example.com/': {status: 302, to: '/in', headers: {'set-cookie': [...Array.from({length: 80}, (_, i) => `old${i}=; Path=/; Max-Age=0`), 'seen=1; Path=/']}}, 'https://example.com/in': {status: 200}});
  assert.deepEqual(await f.look('https://example.com/'), ['ok', null, 200]); assert.deepEqual(f.log.map(e => e.cookie), [null, 'seen=1']);
});

test('어디로 가라는지 없는 옮김과 까닭 없는 304는 잘 열린 것이 아니다', async () => {
  const f = fake({'https://example.com/a': {status: 302}, 'https://example.com/b': {status: 304}, 'https://example.com/c': {status: 300}, 'https://example.com/d': {status: 206}});
  for (const [p, http] of [['a', 302], ['b', 304], ['c', 300]]) assert.deepEqual(await f.look('https://example.com/' + p), ['error', 'HTTP_STATUS', http], p);
  assert.deepEqual(await f.look('https://example.com/d'), ['ok', null, 206]);
});

test('옮겨 간 곳에서 막히면 앞 자리의 인증서 날짜를 함께 말하지 않는다', async () => {
  const f = fake({'https://example.com/': {status: 301, to: 'https://www.example.com/', days: 90}, 'https://www.example.com/': {error: 'CERT_HAS_EXPIRED'}});
  assert.deepEqual(await f.check('https://example.com/', new AbortController().signal), {status: 'error', reason: 'SSL_EXPIRED', http: null, certUntil: null});
});

test('인증서 오류에는 저마다 이름이 있고, 사설 주소로 가는 길은 모두 막힌다', async () => {
  const f = fake({
    'https://example.com/expired': {error: 'CERT_HAS_EXPIRED'}, 'https://example.com/altname': {error: 'ERR_TLS_CERT_ALTNAME_INVALID'}, 'https://example.com/self': {error: 'DEPTH_ZERO_SELF_SIGNED_CERT'}, 'https://example.com/leaf': {error: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'}, 'https://example.com/issuer': {error: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'}, 'https://example.com/refuse': {error: 'EPROTO'},
    'https://example.com/chain': {error: 'SELF_SIGNED_CERT_IN_CHAIN'}, 'https://example.com/proto': {error: 'ERR_SSL_WRONG_VERSION_NUMBER'}, 'https://example.com/reset': {error: 'ECONNRESET'},
    'https://example.com/to-loopback': {status: 302, to: 'http://127.0.0.1/admin'}, 'https://example.com/to-meta': {status: 307, to: 'http://meta.example/latest'}, 'https://example.com/to-port': {status: 301, to: 'https://example.com:8443/'},
    'https://example.com/to-v6': {status: 301, to: 'http://[::ffff:10.0.0.1]/'}, 'https://example.com/to-app': {status: 302, to: 'intent://open'},
  });
  for (const [p, reason] of [['expired', 'SSL_EXPIRED'], ['altname', 'SSL_MISMATCH'], ['self', 'SSL_UNTRUSTED'], ['issuer', 'SSL_UNTRUSTED'], ['chain', 'SSL_UNTRUSTED'], ['proto', 'SSL_ERROR'], ['refuse', 'SSL_ERROR']]) assert.deepEqual(await f.look('https://example.com/' + p), ['error', reason, null], p);
  assert.deepEqual(await f.look('https://example.com/leaf'), ['warn', 'SSL_CHAIN', null], '중간 인증서를 빠뜨린 곳은 브라우저가 대개 연다');
  assert.deepEqual(await f.look('https://example.com/reset'), ['unknown', 'NETWORK', null], '끊긴 것은 죽은 것이 아니라 보지 못한 것이다');
  for (const p of ['to-loopback', 'to-meta', 'to-port', 'to-v6', 'to-app']) assert.deepEqual((await f.look('https://example.com/' + p)).slice(0, 2), ['guarded', 'BLOCKED'], p);
  for (const host of ['evil.test.example', 'rebind.example', 'mapped.example', 'ula.example']) assert.deepEqual((await f.look(`https://${host}/`)).slice(0, 2), ['guarded', 'BLOCKED'], host);
  assert.deepEqual(await f.look('https://missing.example/'), ['error', 'DNS', null]);
  // 사설 주소로는 한 번도 접속하지 않았다(lookup이 막은 곳은 주소 없이 끝났다)
  for (const e of f.log) for (const a of e.addresses ?? []) assert.ok(pageFetch.publicAddress(a.address), e.href + ' ' + a.address);
  assert.ok(!f.log.some(e => /127\.0\.0\.1|8443|::ffff|intent/.test(e.href)), '막힌 곳으로는 요청도 가지 않았다');
});

test('누가 내준 인증서인지 모르면 이 PC가 따로 믿는 목록까지 넣어 한 번 더 본다', async () => {
  const LIST = {}, codes = {leaf: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', chain: 'SELF_SIGNED_CERT_IN_CHAIN', issuer: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', self: 'DEPTH_ZERO_SELF_SIGNED_CERT', old: 'CERT_HAS_EXPIRED'}; let asked = 0;
  const routes = Object.fromEntries(Object.entries(codes).map(([p, error]) => ['https://example.com/' + p, o => (o.secureContext === LIST ? {status: 200, days: 90} : {error})])), see = async f => { const got = {}; for (const p of Object.keys(codes)) got[p] = (await f.look('https://example.com/' + p)).slice(0, 2).join(' '); return got; };
  assert.deepEqual(await see(fake(routes, {}, () => { asked++; return LIST; })), {leaf: 'ok ', chain: 'ok ', issuer: 'ok ', self: 'error SSL_UNTRUSTED', old: 'error SSL_EXPIRED'}, '보안 프로그램이 바꿔 놓은 인증서도 브라우저처럼 연다. 스스로 서명한 것과 지난 것은 목록으로 가리지 않는다');
  assert.equal(asked, 3);
  assert.deepEqual(await see(fake(routes)), {leaf: 'warn SSL_CHAIN', chain: 'error SSL_UNTRUSTED', issuer: 'error SSL_UNTRUSTED', self: 'error SSL_UNTRUSTED', old: 'error SSL_EXPIRED'}, '목록에도 없거나 목록을 읽지 못하면 처음 본 대로다');
});
test('이 PC의 목록은 정말로 읽어 한 벌을 만들고, 만든 것을 이어 쓴다', async () => {
  const seen = [], f = fake({'https://example.com/': o => { seen.push(o.secureContext); return {error: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'}; }}, {}, undefined), real = createChecker({lookup: resolver, requestImpl: (url, o, cb) => { seen.push(o.secureContext); const req = new EventEmitter(); req.end = () => queueMicrotask(() => req.emit('error', Object.assign(new Error('x'), {code: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'}))); return req; }});
  await f.look('https://example.com/'); assert.deepEqual(seen, [undefined], '시험이 끼운 것은 진짜 목록을 읽지 않는다'); seen.length = 0;
  for (let i = 0; i < 2; i++) assert.equal((await real('https://example.com/', new AbortController().signal)).reason, 'SSL_UNTRUSTED');
  assert.ok(seen[0] === undefined && seen[2] === undefined && seen[1]?.context && seen[1] === seen[3] && seen[1].constructor === tls.createSecureContext().constructor);
});

/* 진짜 http로 이 PC 안의 서버에 묻는다. 이름 풀이의 답은 공개 주소 검사를 그대로 지나고, 잇는 자리만 이 PC로 돌린다 */
async function raw(bytes) {
  const server = net.createServer(s => { s.on('error', () => {}); s.once('data', () => s.end(bytes)); }); await new Promise(yes => server.listen(0, '127.0.0.1', yes));
  const HERE = {address: '127.0.0.1', family: 4}, requestImpl = (url, options, cb) => http.request(url, {...options, port: server.address().port, lookup: (host, o, done) => options.lookup(host, {...o, all: true}, error => (error ? done(error) : o.all ? done(null, [HERE]) : done(null, HERE.address, HERE.family)))}, cb);
  try { const v = await createChecker({lookup: resolver, requestImpl, limits: {againMs: 1, urlMs: 20000}})('http://example.com/', new AbortController().signal); return [v.status, v.reason, v.http].join(' '); } finally { server.close(); }
}
test('규칙에 조금 어긋난 답도 브라우저처럼 읽고, 끝내 읽지 못하는 꼴은 고장이 아니라 볼 수 없는 것이다', async () => {
  const OK = 'HTTP/1.1 200 OK\r\n', ways = {
    '줄 끝이 LF뿐': ['HTTP/1.1 200 OK\nContent-Length: 0\n\n', 'ok  200'], '길이와 나눠 보내기를 함께 적음': [OK + 'Content-Length: 0\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n', 'ok  200'], '머리글이 아주 긺': [OK + `X-Long: ${'a'.repeat(40000)}\r\nContent-Length: 0\r\n\r\n`, 'ok  200'],
    '머리글 이름에 빈칸': [OK + 'Bad Name: 1\r\nContent-Length: 0\r\n\r\n', 'guarded ODD '], '웹 서버의 말이 아님': ['SSH-2.0-OpenSSH_9.6\r\n', 'error HTTP_STATUS '], '말을 바꾸자는 답': ['HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n', 'error HTTP_STATUS 101'],
    '머리글을 보내다 끊김': [OK + 'Content-', 'unknown NETWORK '], '한마디도 없이 끊김': ['', 'unknown NETWORK '],
  };
  const got = Object.fromEntries(await Promise.all(Object.entries(ways).map(async ([name, [bytes]]) => [name, await raw(bytes)])));
  assert.deepEqual(got, Object.fromEntries(Object.entries(ways).map(([name, [, want]]) => [name, want])));
});
test('답도 오류도 없이 닫힌 접속은 보지 못한 것으로 끝난다', async () => {
  const requestImpl = () => { const req = new EventEmitter(); req.end = () => queueMicrotask(() => req.emit('close')); return req; };
  const v = await Promise.race([createChecker({lookup: resolver, requestImpl})('https://example.com/', new AbortController().signal), new Promise(yes => setTimeout(yes, 3000, {status: '끝나지 않음'}))]);
  assert.equal(v.status, 'unknown');
});

test('진짜 http와 https의 request도 검증한 주소로만 잇는다', async () => {
  const check = createChecker({lookup: async () => [{address: '127.0.0.1', family: 4}], limits: {againMs: 1}});
  for (const url of ['http://local-trick.example/', 'https://local-trick.example/']) assert.deepEqual(await check(url, new AbortController().signal), {status: 'guarded', reason: 'BLOCKED', http: null, certUntil: null}, url);
});

test('늦은 답은 정한 시간에 그만두고, 부른 쪽이 그만두면 바로 놓는다. 어느 쪽도 죽었다고 하지 않는다', async () => {
  const f = fake({'https://example.com/hang': {hang: true}, 'https://example.com/down': {status: 500}}, {urlMs: 40, againMs: 60000});
  assert.deepEqual(await f.look('https://example.com/hang'), ['unknown', 'TIMEOUT', null]);
  const stop = new AbortController(), p = f.check('https://example.com/down', stop.signal); // 한 번 더 보려고 쉬는 사이에 그만둔다
  setTimeout(() => stop.abort(), 20);
  assert.equal((await p).status, 'unknown');
});

test('껐다 켜는 중일 수 있는 고장은 잠깐 뒤 한 번 더 보고 정한다. 없는 페이지와 인증서 오류는 바로 말한다', async () => {
  const f = fake({
    'https://example.com/blip': [{status: 502}, {status: 200}], 'https://example.com/refused': [{error: 'ECONNREFUSED'}, {status: 200}], 'https://example.com/dead': {status: 502},
    'https://example.com/gone': {status: 404}, 'https://example.com/cert': {error: 'CERT_HAS_EXPIRED'},
  });
  assert.equal((await f.look('https://example.com/blip'))[0], 'ok'); assert.equal((await f.look('https://example.com/refused'))[0], 'ok');
  assert.deepEqual(await f.look('https://example.com/dead'), ['error', 'HTTP_STATUS', 502]);
  const n = f.log.length; await f.look('https://example.com/gone'); await f.look('https://example.com/cert');
  assert.equal(f.log.length, n + 2);
});
