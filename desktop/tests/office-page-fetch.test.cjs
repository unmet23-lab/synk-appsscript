'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('node:zlib');
const { createPageFetcher, validatePageUrl, publicAddress, decodePage, REQUEST_MS, MAX_BYTES } = require('../src/office-page-fetch.cjs');

const url = 'http://shop.test';
// These tests issue requests serially. Expire the active deadline only after the deliberately
// unresponsive endpoint receives its request, so scheduling cannot time out an ordinary response.
function controlRequestDeadline(t) {
  let current;
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, REQUEST_MS);
    current = new AbortController();
    return current.signal;
  });
  return () => current.abort(new DOMException('Request timed out', 'TimeoutError'));
}

async function site(t, handler, options = {}) {
  const seen = [], lookedUp = [];
  const server = http.createServer((req, res) => {
    seen.push({ host: req.headers.host, path: req.url, headers: req.headers, method: req.method });
    const handled = handler?.(req, res);
    if (handled !== undefined || res.headersSent || res.writableEnded) return;
    if (req.url === '/robots.txt') { res.writeHead(404); res.end(); }
    else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<p>배송 안내</p>'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  // Production still validates every DNS answer through its own lookup. Only this transport
  // redirects an already authorized connection to the local fixture's listening socket.
  const request = (target, opts, receive) => http.request({
    ...opts, host: target.hostname, port: server.address().port, path: target.pathname + target.search,
    headers: { ...opts.headers, Host: target.hostname }, autoSelectFamily: false, family: 4,
    lookup(host, _options, cb) {
      opts.lookup(host, { all: true }, (err, addresses) => {
        if (err) return cb(err);
        lookedUp.push({ host, addresses });
        cb(null, '127.0.0.1', 4);
      });
    },
  }, receive);
  const fetcher = createPageFetcher({ resolver: async () => [{ address: '8.8.8.8', family: 4 }],
    request, env: {}, gapMs: 0, ...options });
  return { ...fetcher, seen, lookedUp };
}

test('public IPv4, IPv6, mapped and NAT64 addresses are checked by their actual routing ranges', () => {
  for (const ip of ['0.0.0.0', '10.1.1.1', '100.64.0.1', '100.127.255.255', '127.0.0.1',
    '169.254.1.1', '172.31.1.1', '192.168.0.1', '198.18.0.1', '198.19.255.255', '224.1.1.1',
    '255.255.255.255', '::', '::1', 'fe80::1', 'fd11::1', 'ff02::1', '::ffff:127.0.0.1',
    '64:ff9b::a00:2', '64:ff9b::1', '2001:db8::1', '2002::1']) {
    assert.equal(publicAddress(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '2606:4700:4700::1111', '::ffff:808:808', '64:ff9b::808:808']) {
    assert.equal(publicAddress(ip), true, ip);
  }
});

test('URL validation runs without a request and rejects invalid ports, credentials, lengths and schemes', () => {
  for (const input of [url + ':8080/', 'http://user:pass@shop.test/p', 'file:///test', 'http://[::1]/',
    'http://2130706433/', url + '/x\n', url + '/' + 'a'.repeat(2048)]) {
    assert.throws(() => validatePageUrl(input), input);
  }
  assert.equal(validatePageUrl('http://shop.test:80/item#id').href, url + '/item');
  assert.equal(validatePageUrl('https://shop.test:443/item').port, '');
});

test('checks every DNS answer including mixed A/AAAA and rejects later DNS changes before connecting', async t => {
  let queries = 0;
  const f = await site(t, undefined, { resolver: async (_host, options) => {
    assert.equal(options.all, true);
    queries++;
    return queries === 1 ? [{ address: '8.8.8.8', family: 4 }] :
      [...Array(9).fill({ address: '8.8.8.8', family: 4 }), { address: 'fc00::1', family: 6 }];
  } });
  assert.equal((await f.read(url)).status, 'blocked');
  assert.deepEqual(f.seen.map(x => x.path), ['/robots.txt']);
  assert.equal(f.lookedUp.length, 1);
  assert.equal(queries, 2);
});

test('the Node HTTP socket receives the address returned by the verified resolver',async()=>{
  const selected=[];
  const resolver=async(host)=>{
    assert.equal(host,'pin.test');
    return [{address:'8.8.8.8',family:4}];
  };
  const agent=new http.Agent();
  agent.createConnection=options=>{
    const socket=new (require('node:net').Socket)();
    socket.once('lookup',(err,address,family)=>{
      selected.push({err,address,family});
      socket.destroy(new Error('DNS assertion completed'));
    });
    return socket.connect(options);
  };
  const request=(target,opts,callback)=>http.request(target,{...opts,agent,family:4,autoSelectFamily:false},callback);
  const fetcher=createPageFetcher({resolver,request,env:{},gapMs:0,timeoutMs:1000});
  assert.equal((await fetcher.read('http://pin.test/')).status,'error');
  assert.deepEqual(selected,[{err:null,address:'8.8.8.8',family:4}]);
});

test('follows at most three redirects and rechecks the target even for a literal address', async t => {
  const f = await site(t, (req, res) => {
    if (req.url === '/internal') return res.writeHead(302, { Location: 'http://[64:ff9b::7f00:1]/' }).end();
    const hop = /^\/hop-(\d+)$/.exec(req.url);
    if (hop && Number(hop[1]) < 4) return res.writeHead(301, { Location: '/hop-' + (Number(hop[1]) + 1) }).end();
  });
  assert.equal((await f.read(url + '/internal')).status, 'blocked');
  assert.equal((await f.read(url + '/hop-0')).status, 'error');
  assert.equal(f.seen.some(x => x.path === '/hop-4'), false);
  assert.equal((await f.read(url + '/hop-1')).status, 'ok');
});

test('credential URLs are refused before requests, including robots and page redirects', async t => {
  for (const [where, signed] of [
    ['input','/private?refresh_token=fixture'], ['robots','/private?refresh_token=fixture'], ['page','/private?refresh_token=fixture'],
    ['input','/password-reset/verify?code=fixture'], ['robots','/route;next=account%3Bjsessionid%3Dfixture'],
    ['page','/oauth/callback#finish?code=fixture']
  ]) {
    const f = await site(t, (req,res) => {
      if (req.url === (where === 'robots' ? '/robots.txt' : '/product')) {
        return res.writeHead(302, {Location:signed}).end();
      }
    });
    const r = await f.read(url + (where === 'input' ? signed : '/product'));
    assert.equal(r.status, 'error');
    assert.ok(!JSON.stringify(r).includes('fixture'));
    assert.deepEqual(f.seen.map(x => x.path), where === 'input' ? [] :
      where === 'robots' ? ['/robots.txt'] : ['/robots.txt','/product']);
  }
});

test('a sign-in redirect with credentials is login, other credential redirects report SECRET_DETECTED', async t => {
  const f = await site(t, (req, res) => {
    if (req.url === '/product') return res.writeHead(302, { Location: '/login?token=abc' }).end();
    if (req.url === '/account') return res.writeHead(302, { Location: '/login' }).end();
    if (req.url === '/goods') return res.writeHead(302, { Location: '/private?refresh_token=abc' }).end();
  });
  const login = await f.read(url + '/product');
  assert.equal(login.status, 'login');
  assert.equal(login.finalUrl, url + '/product');
  assert.equal(login.reason, 'SECRET_DETECTED');
  assert.ok(!JSON.stringify(login).includes('abc'));
  const plain = await f.read(url + '/account');
  assert.deepEqual({ status: plain.status, reason: plain.reason, finalUrl: plain.finalUrl },
    { status: 'login', reason: undefined, finalUrl: url + '/account' });
  const secret = await f.read(url + '/goods');
  assert.deepEqual({ status: secret.status, reason: secret.reason, http: secret.http, finalUrl: secret.finalUrl },
    { status: 'error', reason: 'SECRET_DETECTED', http: 302, finalUrl: url + '/goods' });
  assert.ok(!JSON.stringify(secret).includes('abc'));
  assert.equal(f.seen.some(x => x.path.startsWith('/login') || x.path.startsWith('/private')), false);
  const input = await f.read(url + '/private?refresh_token=abc');
  assert.equal(input.reason, 'SECRET_DETECTED');
  assert.equal((await f.read(url + '/ok')).reason, undefined);
});

test('GET uses its declared identity, no cookies, and rejects unsupported media, challenge and login pages', async t => {
  const f = await site(t, (req, res) => {
    if (req.url === '/start') return res.writeHead(302, { Location: '/next', 'Set-Cookie': 'demo=1' }).end();
    if (req.url === '/png') return res.writeHead(200, { 'Content-Type': 'image/png' }).end('png');
    if (req.url === '/challenge') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Just a moment...</title>');
    if (req.url === '/auth') return res.writeHead(302, { Location: '/member/login.html' }).end();
    if (req.url === '/disabled') return res.writeHead(429).end();
  });
  assert.equal((await f.read(url + '/start')).status, 'ok');
  assert.equal((await f.read(url + '/png')).status, 'not_html');
  assert.equal((await f.read(url + '/challenge')).status, 'blocked');
  assert.equal((await f.read(url + '/auth')).status, 'login');
  assert.equal((await f.read(url + '/disabled')).status, 'blocked');
  assert.equal(f.seen.some(x => x.path === '/member/login.html'), false);
  assert.ok(f.seen.every(x => x.method === 'GET' && !x.headers.cookie && !x.headers.authorization &&
    x.headers['user-agent'] === 'SolioOffice/1.0 (+https://synk.im)'));
});

test('counts decompressed bytes while streaming and rejects DTD entities without expanding them', async t => {
  const exact = zlib.gzipSync(Buffer.alloc(MAX_BYTES, 97));
  const beyond = zlib.brotliCompressSync(Buffer.alloc(MAX_BYTES + 1, 97), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 1 } });
  const f = await site(t, (req, res) => {
    if (req.url === '/exact') return res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }).end(exact);
    if (req.url === '/beyond') return res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'br' }).end(beyond);
    if (req.url === '/entity') return res.writeHead(200, { 'Content-Type': 'text/xml' }).end('<!DOCTYPE rss [<!ENTITY note "test">]><rss>&note;</rss>');
  });
  assert.equal((await f.read(url + '/exact')).text.length, MAX_BYTES);
  assert.equal((await f.read(url + '/beyond')).status, 'too_big');
  const entity = await f.read(url + '/entity');
  assert.equal(entity.status, 'not_html');
  assert.equal(entity.text, '');
});

test('blocks proxy environments without DNS or network calls', async t => {
  for (const name of ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'http_proxy']) {
    const f = await site(t, undefined, { env: { [name]: 'configured' } });
    assert.equal((await f.read(url)).status, 'proxy');
    assert.equal(f.seen.length, 0);
  }
});

test('robots policy is checked for ordinary pages, every redirect and separately requested feeds', async t => {
  const f = await site(t, (req, res) => {
    if (req.url === '/robots.txt') return res.writeHead(200, { 'Content-Type': 'text/plain' }).end(
      'User-agent: *\nDisallow: /pr%69vate\nAllow: /private/public\n' +
      'User-agent: SolioOffice\nDisallow: /*feed$\nDisallow: /거절\nUser-agent: Example\nDisallow: /\n');
    if (req.url === '/redirect') return res.writeHead(302, { Location: 'http://next.test/private' }).end();
  });
  assert.equal((await f.read(url + '/private')).status, 'robots');
  assert.equal((await f.read(url + '/private/public')).status, 'ok');
  assert.equal((await f.read(url + '/redirect')).status, 'robots');
  assert.equal((await f.read(url + '/atom-feed')).status, 'robots');
  assert.equal((await f.read(url + '/거절')).status, 'robots');
  assert.equal(f.seen.some(x => x.host === 'next.test' && x.path !== '/robots.txt'), false);
  assert.equal(f.seen.filter(x => x.host === 'shop.test' && x.path === '/robots.txt').length, 1);
});

test('404 allows for 24 hours, 503 and robots timeout block only that run as temporary failures', { timeout: 60_000 }, async t => {
  let at = 0, response = 404;
  const expire = controlRequestDeadline(t);
  const f = await site(t, (req, res) => {
    if (req.url !== '/robots.txt') return;
    if (response === 'hang') { expire(); return true; }
    return res.writeHead(response).end();
  }, { now: () => at });
  assert.equal((await f.read(url)).status, 'ok');
  response = 503;
  at += 86_399_999;
  assert.equal((await f.newRun().read(url)).status, 'ok');
  at++;
  const current = f.newRun();
  assert.deepEqual(await current.read(url), { status: 'error', finalUrl: url + '/', http: 503, contentType: '', text: '' });
  response = 404;
  assert.equal((await current.read(url)).status, 'error');
  assert.equal((await f.newRun().read(url)).status, 'ok');
  at += 86_400_000;
  response = 'hang';
  assert.equal((await f.newRun().read(url)).status, 'timeout');
});

// Review P1-1: a robots.txt that could not be read was reported as a lasting "robots" refusal, so the
// weekly read counted as done and the screen said the site does not allow automated reading.
test('robots.txt that cannot be read is a temporary error, a challenge is blocked, and only a matching rule is robots', async t => {
  let response = 500;
  const f = await site(t, (req, res) => {
    if (req.url !== '/robots.txt') return;
    if (response === 'challenge') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Just a moment...</title>');
    if (response === 'disallow') return res.writeHead(200, { 'Content-Type': 'text/plain' }).end('User-agent: *\nDisallow: /\n');
    return res.writeHead(response).end();
  });
  for (const code of [500, 502]) {
    response = code;
    const run = f.newRun(), before = f.seen.length;
    assert.equal((await run.read(url + '/a')).status, 'error');
    // The failure is kept for the rest of the run with the same reason, without asking robots.txt again.
    assert.equal((await run.read(url + '/b')).status, 'error');
    assert.deepEqual(f.seen.slice(before).map(x => x.path), ['/robots.txt']);
  }
  response = 'challenge';
  assert.equal((await f.newRun().read(url)).status, 'blocked');
  response = 'disallow';
  assert.equal((await f.newRun().read(url)).status, 'robots');

  const missing = createPageFetcher({ env: {}, gapMs: 0, resolver: async () => {
    throw Object.assign(new Error('getaddrinfo ENOTFOUND shop.test'), { code: 'ENOTFOUND' });
  } });
  assert.equal((await missing.read(url)).status, 'error');
  const closed = http.createServer();
  await new Promise(resolve => closed.listen(0, '127.0.0.1', resolve));
  const port = closed.address().port;
  await new Promise(resolve => closed.close(resolve));
  const refused = createPageFetcher({ env: {}, gapMs: 0, resolver: async () => [{ address: '8.8.8.8', family: 4 }],
    request: (target, { lookup, ...opts }, receive) => http.request({ ...opts, host: '127.0.0.1', port, path: target.pathname }, receive) });
  assert.equal((await refused.read(url)).status, 'error');
});

test('host starts are at least two seconds apart including robots, with deadline and cancellation', { timeout: 60_000 }, async t => {
  let at = 0;
  const starts = [];
  const expire = controlRequestDeadline(t);
  const f = await site(t, req => {
    starts.push(at);
    if (req.url === '/slow') { expire(); return true; }
  }, {
    now: () => at, sleep: async ms => { at += ms; }, gapMs: 2000,
  });
  assert.equal(REQUEST_MS, 15000);
  assert.equal((await f.read(url)).status, 'ok');
  assert.equal((await f.read(url + '/slow')).status, 'timeout');
  assert.deepEqual(starts, [0, 2000, 4000]);
  const ctrl = new AbortController();
  const result = f.read(url + '/slow', { signal: ctrl.signal });
  ctrl.abort(new Error('CANCELLED'));
  await assert.rejects(result, /CANCELLED/);
});

test('robots 429 respects Retry-After across runs and rechecks the rules before requesting a page', async t => {
  let at=0;
  const f=await site(t,(req,res)=>{
    if(req.url==='/robots.txt'){
      if(at===0)return res.writeHead(429,{'Retry-After':'60'}).end();
      return res.writeHead(200,{'Content-Type':'text/plain'}).end('User-agent: *\nDisallow: /');
    }
  },{now:()=>at});
  assert.equal((await f.read(url)).http,429);
  at=59999;
  assert.equal((await f.newRun().read(url)).status,'blocked');
  at=60000;
  assert.equal((await f.newRun().read(url)).status,'robots');
  assert.deepEqual(f.seen.map(r=>r.path),['/robots.txt','/robots.txt']);
});

test('XML declaration selects the feed charset unless the response specifies one', () => {
  const prefix='<?xml version="1.0" encoding="ISO-8859-1"?><rss><title>';
  const unicode=Buffer.from('\ufeff<rss><title>배송</title></rss>','utf16le');
  assert.equal(decodePage(unicode,'text/xml'),'<rss><title>배송</title></rss>');
  assert.equal(decodePage(Buffer.from(unicode).swap16(),'text/xml'),'<rss><title>배송</title></rss>');
  const src=Buffer.from(prefix+'Café</title></rss>','latin1');
  assert.equal(decodePage(src,'application/rss+xml'),prefix+'Café</title></rss>');
  assert.equal(decodePage(Buffer.from(prefix+'배송</title></rss>'),'text/xml; charset=utf-8'),prefix+'배송</title></rss>');
});

test('response charset, HTML meta and UTF-8 fallback decode EUC-KR/CP949', () => {
  const bytes = Buffer.from('b9e8bcdb', 'hex'); // KS X 1001 "배송"
  assert.equal(decodePage(bytes, 'text/html; charset=EUC-KR'), '배송');
  assert.equal(decodePage(Buffer.from([0x81, 0x41]), 'text/html; charset=CP949'), '갂');
  assert.equal(decodePage(Buffer.concat([Buffer.from('<meta charset="cp949">'), bytes])), '<meta charset="cp949">배송');
  assert.equal(decodePage(bytes), '배송');
  assert.equal(decodePage(Buffer.from('배송비')), '배송비');
});
