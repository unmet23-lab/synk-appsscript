'use strict';

const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const zlib = require('node:zlib');
const { setTimeout: delay } = require('node:timers/promises');
const { Writable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { UA, proxyEnv: hasProxy } = require('./oss-collect.cjs');
const { privateUrl } = require('./office-page-privacy.cjs');

const MAX_BYTES = 3 * 1024 * 1024;
const REQUEST_MS = 15_000;
const DAY = 24 * 60 * 60_000;
const REDIRECT = new Set([301, 302, 303, 307, 308]);
const HTML = new Set(['text/html', 'application/xhtml+xml']);
const XML = new Set(['text/xml', 'application/xml', 'application/rss+xml', 'application/atom+xml', 'application/rdf+xml']);
const problem = (status, http = 0, reason) => Object.assign(new Error(status), { status, http, ...(reason ? { reason } : {}) });

const private4 = new net.BlockList();
for (const [ip, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) private4.addSubnet(ip, prefix, 'ipv4');
const global6 = new net.BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const special6 = new net.BlockList();
for (const [ip, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  special6.addSubnet(ip, prefix, 'ipv6');
}

function publicAddress(ip) {
  if (net.isIPv4(ip)) return !private4.check(ip, 'ipv4');
  if (!net.isIPv6(ip) || ip.includes('%')) return false;
  const canonical = new URL('http://[' + ip + ']').hostname.slice(1, -1);
  // A zero first word in the embedded IPv4 may be compressed (e.g. 64:ff9b::1).
  const embedded = /^(?:::ffff:|64:ff9b::)(?:([0-9a-f]{1,4}):)?([0-9a-f]{1,4})?$/.exec(canonical);
  if (embedded) {
    const high = parseInt(embedded[1] || '0', 16), low = parseInt(embedded[2] || '0', 16);
    return publicAddress([high >> 8, high & 255, low >> 8, low & 255].join('.'));
  }
  return global6.check(ip, 'ipv6') && !special6.check(ip, 'ipv6');
}

function validatePageUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\x00-\x20\x7f\\]/.test(value)) throw problem('error');
  let url;
  try { url = new URL(value); } catch { throw problem('error'); }
  if (!/^https?:$/.test(url.protocol) || (url.port && !['80', '443'].includes(url.port)) ||
      url.username || url.password || !url.hostname) throw problem('error');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !publicAddress(host)) throw problem('blocked');
  url.hash = '';
  return url;
}

// Keep syntax validation separate so a legacy list can still be opened to remove an old URL.
function publicReadUrl(value) {
  const url = validatePageUrl(value);
  if (privateUrl(value)) throw problem('error', 0, 'SECRET_DETECTED');
  return url;
}

function publicLookup(resolver) {
  return (host, options, callback) => {
    resolver(host, { all: true, verbatim: true, hints: 0 }).then(records => {
      if (!records.length || !records.every(({address, family}) => net.isIP(address) === family && publicAddress(address))) {
        throw problem('blocked');
      }
      const usable = options.family ? records.filter(entry => entry.family === options.family) : records;
      if (!usable.length) throw problem('error');
      if (options.all) callback(null, usable);
      else callback(null, usable[0].address, usable[0].family);
    }).catch(callback);
  };
}

const eucKr = new TextDecoder('euc-kr');
const needsUhc = eucKr.decode(Uint8Array.of(0x81, 0x41)) !== '갂';
let extraSyllables;
function decodeKorean(bytes) {
  if (!needsUhc) return eucKr.decode(bytes);
  // Some Node ICU builds implement only KS X 1001 for euc-kr. CP949 assigns the
  // remaining Hangul syllables, in Unicode order, to the UHC extension slots.
  let start = 0, text = '';
  for (let i = 0; i + 1 < bytes.length; i++) {
    const lead = bytes[i], trail = bytes[i + 1];
    if (lead >= 0xa1 && trail >= 0xa1 && trail <= 0xfe) { i++; continue; }
    if (lead < 0x81 || lead > 0xc6) continue;
    const tail = trail >= 0x41 && trail <= 0x5a ? trail - 0x41 :
      trail >= 0x61 && trail <= 0x7a ? trail - 0x61 + 26 :
      trail >= 0x81 && trail <= (lead < 0xa1 ? 0xfe : 0xa0) ? trail - 0x81 + 52 : -1;
    if (tail < 0) continue;
    const index = lead < 0xa1 ? (lead - 0x81) * 178 + tail : 32 * 178 + (lead - 0xa1) * 84 + tail;
    if (index >= 8822) continue;
    if (!extraSyllables) {
      const core = new Set();
      for (let row = 0xb0; row <= 0xc8; row++) {
        for (let col = 0xa1; col <= 0xfe; col++) core.add(eucKr.decode(Uint8Array.of(row, col)));
      }
      extraSyllables = [];
      for (let cp = 0xac00; cp <= 0xd7a3; cp++) {
        const syllable = String.fromCharCode(cp);
        if (!core.has(syllable)) extraSyllables.push(syllable);
      }
    }
    text += eucKr.decode(bytes.subarray(start, i)) + extraSyllables[index];
    start = i + 2;
    i++;
  }
  return text + eucKr.decode(bytes.subarray(start));
}

function decodePage(bytes, header = '') {
  // An explicit byte-order mark also covers UTF-16 XML where the declaration is not ASCII.
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes);
  const charset = /charset\s*=\s*["']?\s*([a-z0-9._-]+)/i;
  const head = bytes.subarray(0, 8192).toString('latin1');
  const meta = head.match(/<meta\b[^>]*\bcharset\s*=[^>]*>/i);
  const declaration = /^\s*<\?xml\b[^?>]*\bencoding\s*=\s*["']([a-z0-9._-]+)["']/i.exec(head);
  const label = (header.match(charset) || declaration || meta?.[0].match(charset))?.[1]?.toLowerCase();
  if (label) {
    try {
      if (/^(?:cp949|ms949|windows-949|ks_c_5601-1987|euc-?kr)$/.test(label)) return decodeKorean(bytes);
      return new TextDecoder(label).decode(bytes);
    } catch { /* Unrecognized declaration. Try the text itself. */ }
  }
  const utf8 = bytes.toString('utf8');
  const errors = utf8.split('\ufffd').length - 1;
  if (errors >= 2) {
    const korean = decodeKorean(bytes);
    if (korean.split('\ufffd').length - 1 < errors) return korean;
  }
  return utf8;
}

// Normalize percent-encoded unreserved characters while keeping encoded "/" distinct from "/".
function robotPath(value) {
  return value.replace(/%[a-f0-9]{2}|[^\x00-\x7f]+/gi, part => {
    if (!part.startsWith('%')) return encodeURIComponent(part);
    const ch = String.fromCharCode(parseInt(part.slice(1), 16));
    return /^[a-z0-9._~-]$/i.test(ch) ? ch : part.toUpperCase();
  });
}

function robotsRules(body) {
  const rules = [];
  let agents = [], started = false;
  for (const line of body.replace(/^\ufeff/, '').split(/\r\n?|\n/)) {
    const pair = /^\s*([^:#\s]+)\s*:\s*([^#]*)/.exec(line);
    if (!pair) continue;
    const key = pair[1].toLowerCase(), value = pair[2].trim();
    if (key === 'user-agent') {
      if (started) agents = [];
      started = false;
      agents.push(value.toLowerCase());
    } else if (key === 'disallow' || key === 'allow') {
      started = true;
      if (value && value.startsWith('/') && agents.some(agent => agent === '*' || agent === 'soliooffice')) {
        rules.push({ pattern: robotPath(value), allow: key === 'allow',
          specific: agents.includes('soliooffice'), wild: agents.includes('*') });
      }
    }
  }
  return rules;
}

function matchesRobotRule(target, pattern) {
  const exactEnd = pattern.endsWith('$');
  const parts = (exactEnd ? pattern.slice(0, -1) : pattern).split('*');
  if (!target.startsWith(parts[0])) return false;
  if (parts.length === 1) return !exactEnd || target === parts[0];
  let index = parts[0].length;
  for (const part of parts.slice(1, -1)) {
    if (!part) continue;
    index = target.indexOf(part, index);
    if (index < 0) return false;
    index += part.length;
  }
  const last = parts.at(-1);
  return exactEnd ? target.slice(index).endsWith(last) : target.indexOf(last, index) >= 0;
}

function allows(rules, url) {
  const target = robotPath(url.pathname + url.search);
  // Apply both groups requested by the design. Within each, the longest match wins and Allow wins ties.
  return ['specific', 'wild'].every(group => {
    let best = -1, allowed = true;
    for (const rule of rules) {
      if (!rule[group] || !matchesRobotRule(target, rule.pattern)) continue;
      const length = Buffer.byteLength(rule.pattern.replace(/[*$]/g, ''));
      if (length > best || (length === best && rule.allow)) {
        best = length;
        allowed = rule.allow;
      }
    }
    return allowed;
  });
}

const decompressors = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress };
async function requestOnce(url, { request, lookup, timeoutMs, parentSignal, robots, mobile }) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = parentSignal ? AbortSignal.any([timeout, parentSignal]) : timeout;
  const send = request || (url.protocol === 'https:' ? https.request : http.request);
  try {
    const res = await new Promise((resolve, reject) => {
      const req = send(url, { method: 'GET', agent: false, lookup, signal, headers: {
        'User-Agent': mobile && !robots ? UA+' (Android 14; Mobile)' : UA, Accept: robots ? 'text/plain' : 'text/html, application/xhtml+xml, application/rss+xml, application/atom+xml, application/xml, text/xml',
        'Accept-Encoding': 'gzip, deflate, br',
      } }, resolve);
      req.once('error', reject);
      req.end();
    });
    const httpCode = res.statusCode || 0;
    const result = { http: httpCode, location: res.headers.location, retryAfter: res.headers['retry-after'], contentType: '', text: '' };
    if (httpCode < 200 || httpCode >= 300) { res.destroy(); return result; }
    try {
      const header = res.headers['content-type'] || '';
      result.contentType = header.split(';')[0].trim().toLowerCase();
      if (!robots && !HTML.has(result.contentType) && !XML.has(result.contentType)) throw problem('not_html', httpCode);
      const enc = String(res.headers['content-encoding'] || '').toLowerCase().trim();
      const streams = [res];
      if (enc && enc !== 'identity') {
        if (!Object.hasOwn(decompressors, enc)) throw problem('error', httpCode);
        streams.push(decompressors[enc]());
      }
      const chunks = [];
      let size = 0;
      streams.push(new Writable({ write(chunk, encoding, done) {
        size += chunk.length;
        if (size > MAX_BYTES) return done(problem('too_big', httpCode));
        chunks.push(chunk);
        done();
      } }));
      await pipeline(...streams, { signal });
      result.text = decodePage(Buffer.concat(chunks, size), header);
      return result;
    } finally { res.destroy(); }
  } catch (err) {
    parentSignal?.throwIfAborted();
    if (timeout.aborted) throw problem('timeout');
    throw err;
  }
}

function loginUrl(url) {
  return /(?:^|[./_-])(?:login|log-in|signin|sign-in)(?:$|[./_-])/i.test(url.hostname + url.pathname);
}
function securityPage(text) {
  return /<title\b[^>]*>\s*(?:just a moment|access denied|attention required|보안 확인|접근 (?:제한|거부)|로봇이 아닙니다|쿠팡 서비스 접속이 차단되었습니다)/i.test(text) ||
    /<form\b[^>]+id=["']challenge-form["']|<title>[^<]*(?:captcha|security check)[^<]*<\/title>/i.test(text);
}

function createPageFetcher({ resolver = (host, options) => dns.lookup(host, options), request, mobile = false, env = process.env,
  now = Date.now, sleep = (ms, signal) => delay(ms, undefined, { signal }), gapMs = 2000, timeoutMs = REQUEST_MS } = {}) {
  const lookup = publicLookup(resolver);
  const robotsCache = new Map(), hostQueue = new Map(), lastStart = new Map();
  async function one(url, signal, robots) {
    signal?.throwIfAborted();
    if (hasProxy(env)) throw problem('proxy');
    const key = url.hostname.toLowerCase().replace(/\.$/, '');
    const job = (hostQueue.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
      signal?.throwIfAborted();
      const was = lastStart.get(key);
      const wait = was == null ? 0 : was + gapMs - now();
      if (wait > 0) await sleep(wait, signal);
      signal?.throwIfAborted();
      lastStart.set(key, now());
      return requestOnce(url, { lookup, request, timeoutMs, parentSignal: signal, robots, mobile });
    });
    hostQueue.set(key, job);
    try { return await job; } finally { if (hostQueue.get(key) === job) hostQueue.delete(key); }
  }
  function newRun() {
    // Origins whose robots.txt could not be read stay closed for this run with the reason they failed.
    const unavailable = new Map();
    async function policy(url, signal) {
      const origin = url.origin;
      if (unavailable.has(origin)) throw problem(...unavailable.get(origin));
      const saved = robotsCache.get(origin);
      if (saved && saved.until > now()) {
        if (saved.rateLimited) throw problem('blocked', 429);
        return saved.rules;
      }
      robotsCache.delete(origin);
      let next = new URL('/robots.txt', origin);
      try {
        for (let hop = 0; ; hop++) {
          const response = await one(next, signal, true);
          if (REDIRECT.has(response.http) && response.location && hop < 3) {
            next = publicReadUrl(new URL(response.location, next).href);
            continue;
          }
          let rules;
          if (response.http === 429) {
            const wait = response.retryAfter;
            const until = /^\d+$/.test(wait || '') ? now() + Number(wait) * 1000 : Date.parse(wait || '');
            if (Number.isFinite(until) && until > now()) robotsCache.set(origin, {until, rateLimited: true});
            throw problem('blocked', 429);
          }
          if (response.http >= 400 && response.http < 500) rules = [];
          else if (response.http >= 200 && response.http < 300) {
            if (securityPage(response.text)) throw problem('blocked', response.http);
            rules = robotsRules(response.text);
          } else throw problem('error', response.http);
          robotsCache.set(origin, { until: now() + DAY, rules });
          return rules;
        }
      } catch (err) {
        signal?.throwIfAborted();
        if (err.status === 'proxy') throw err;
        // Only a matching Disallow rule is the lasting "robots" reason (read() below). A robots.txt that
        // cannot be fetched (DNS, refused connection, timeout, 5xx) is a temporary failure of this run.
        const reason = [err.status === 'timeout' || err.status === 'blocked' ? err.status : 'error', err.http || 0];
        unavailable.set(origin, reason);
        throw problem(...reason);
      }
    }
    async function read(value, { signal } = {}) {
      let finalUrl = '', lastHttp = 0;
      try {
        let url = publicReadUrl(value);
        for (let hop = 0; ; hop++) {
          signal?.throwIfAborted();
          finalUrl = url.href;
          if (hasProxy(env)) throw problem('proxy');
          if (loginUrl(url)) throw problem('login');
          if (!allows(await policy(url, signal), url)) throw problem('robots');
          const response = await one(url, signal, false);
          lastHttp = response.http;
          if (REDIRECT.has(lastHttp) && response.location && hop < 3) {
            const target = new URL(response.location, url).href;
            const next = validatePageUrl(target);
            // A sign-in redirect is a lasting login result even when it carries a return code. finalUrl keeps the
            // last public address, so the redirect's parameters are never recorded.
            if (loginUrl(next)) throw problem('login', lastHttp, privateUrl(target) ? 'SECRET_DETECTED' : undefined);
            if (privateUrl(target)) throw problem('error', lastHttp, 'SECRET_DETECTED');
            url = next;
            continue;
          }
          if (lastHttp === 401) throw problem('login', lastHttp);
          if ([403, 429].includes(lastHttp)) throw problem('blocked', lastHttp);
          if (lastHttp < 200 || lastHttp >= 300) throw problem('error', lastHttp);
          if (securityPage(response.text)) throw problem('blocked', lastHttp);
          if ((XML.has(response.contentType) || response.contentType === 'application/xhtml+xml') &&
              /<!ENTITY\b|<!DOCTYPE\b[^>]*(?:\[|\b(?:SYSTEM|PUBLIC)\b)/i.test(response.text)) throw problem('not_html', lastHttp);
          return { status: 'ok', finalUrl, http: lastHttp, contentType: response.contentType, text: response.text };
        }
      } catch (err) {
        signal?.throwIfAborted();
        return { status: err.status || 'error', finalUrl, http: err.http || lastHttp, contentType: '', text: '',
          ...(err.reason ? { reason: err.reason } : {}) };
      }
    }
    return { read };
  }
  return { newRun, ...newRun() };
}

module.exports = { createPageFetcher, validatePageUrl, hasProxy, publicAddress, publicLookup, decodePage, MAX_BYTES, REQUEST_MS };
