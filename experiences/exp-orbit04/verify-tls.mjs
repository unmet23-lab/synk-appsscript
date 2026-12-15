// 궤도 04 현장 HTTPS/WSS 실측 — 자체 서명 인증서를 임시로 만들고 서버를 띄워
// HTTPS API, WSS 2인 접속, 진행자 즉시 중단(emergency_stop)이 손님 기기에 닿는 시간을 재서 JSON으로 낸다.
// 실행: node experiences/exp-orbit04/verify-tls.mjs [--pure]   (--pure: OpenSSL 없이 Node만으로 인증서 생성)

import { generateKeyPairSync, sign, X509Certificate, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createOrbitServer } from './server.mjs';
import { connectWsClient } from './src/ws-minimal.mjs';

// ───── 아주 작은 DER 인코더(X.509 v3 한 장에 필요한 만큼)
function derLen(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  while (n > 0) { bytes.unshift(n & 0xff); n >>= 8; }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), derLen(body.length), body]); };
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...p);
const ctx = (n, ...p) => tlv(0xa0 + n, ...p);
const nul = () => Buffer.from([0x05, 0x00]);
const bool = (v) => Buffer.from([0x01, 0x01, v ? 0xff : 0x00]);
const octets = (b) => tlv(0x04, b);
const bits = (b) => tlv(0x03, Buffer.from([0]), b);
const utf8 = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
function int(buf) {
  let b = Buffer.from(buf);
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return tlv(0x02, b);
}
function oid(str) {
  const p = str.split('.').map(Number);
  const out = [40 * p[0] + p[1]];
  for (const v of p.slice(2)) {
    const stack = [v & 0x7f];
    let x = v >> 7;
    while (x > 0) { stack.unshift((x & 0x7f) | 0x80); x >>= 7; }
    out.push(...stack);
  }
  return tlv(0x06, Buffer.from(out));
}
function utcTime(d) {
  const z = (n) => String(n).padStart(2, '0');
  const s = `${z(d.getUTCFullYear() % 100)}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}Z`;
  return tlv(0x17, Buffer.from(s));
}
const pemOf = (label, der) => `-----BEGIN ${label}-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

/** IPv4 문자열을 SAN iPAddress용 4바이트로. 형식이 틀리면 던진다 */
export function ipv4Bytes(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip));
  const parts = m ? m.slice(1).map(Number) : [];
  if (parts.length !== 4 || parts.some((n) => n > 255)) throw new TypeError(`IPv4 주소가 아닙니다: ${ip}`);
  return Buffer.from(parts);
}

/**
 * 외부 도구 없이 RSA 2048 자체 서명 인증서를 만든다. 기본 SAN은 DNS:localhost, IP:127.0.0.1.
 * dnsNames · ipAddresses를 주면 그 목록을 SAN(dNSName 0x82, iPAddress 0x87)에 그대로 싣는다(LAN 리허설용).
 */
export function generateSelfSignedPure({ commonName = 'localhost', days = 2, dnsNames = ['localhost'], ipAddresses = ['127.0.0.1'] } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const sha256Rsa = seq(oid('1.2.840.113549.1.1.11'), nul());
  const name = seq(set(seq(oid('2.5.4.3'), utf8(commonName))));
  const notBefore = new Date(Date.now() - 60_000);
  const notAfter = new Date(Date.now() + days * 86_400_000);
  const serial = randomBytes(16); serial[0] &= 0x7f;
  const san = seq(
    ...dnsNames.map((d) => tlv(0x82, Buffer.from(d))),   // dNSName
    ...ipAddresses.map((ip) => tlv(0x87, ipv4Bytes(ip))), // iPAddress(IPv4 4바이트)
  );
  const extensions = ctx(3, seq(
    seq(oid('2.5.29.19'), bool(true), octets(seq(bool(true)))),            // basicConstraints CA:TRUE(자체 신뢰 기준점)
    seq(oid('2.5.29.15'), bool(true), octets(tlv(0x03, Buffer.from([0x02, 0xa4])))), // keyUsage: digitalSignature, keyEncipherment, keyCertSign
    seq(oid('2.5.29.37'), octets(seq(oid('1.3.6.1.5.5.7.3.1')))),           // extKeyUsage: serverAuth
    seq(oid('2.5.29.17'), octets(san)),
  ));
  const tbs = seq(ctx(0, int(Buffer.from([2]))), int(serial), sha256Rsa, name, seq(utcTime(notBefore), utcTime(notAfter)), name, spki, extensions);
  const signature = sign('sha256', tbs, privateKey);
  const cert = seq(tbs, sha256Rsa, bits(signature));
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: pemOf('CERTIFICATE', cert),
    source: 'pure-der',
  };
}

function generateWithOpenssl(dir) {
  const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '2',
    '-keyout', key, '-out', cert, '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore', timeout: 20_000 });
  return { key: readFileSync(key, 'utf8'), cert: readFileSync(cert, 'utf8'), source: 'openssl' };
}

// OpenSSL을 실제로 쓸 수 있는지(버전 문자열)를 따로 확인해, 인증서 출처 판정과 대 본다
export function opensslVersion() {
  try { return execFileSync('openssl', ['version'], { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; }
  catch { return null; }
}

export function makeLocalCert({ pure = false } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'orbit04-tls-'));
  try {
    let opensslError = null;
    if (!pure) {
      try { return generateWithOpenssl(dir); }
      catch (e) { opensslError = String(e?.message || e).split('\n')[0]; /* OpenSSL이 없으면 아래로 */ }
    }
    return { ...generateSelfSignedPure(), ...(opensslError ? { opensslError } : {}) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function httpsJson(method, url, body, ca) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = https.request({ method, host: u.hostname, port: u.port, path: u.pathname + u.search, ca, rejectUnauthorized: true,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, (res) => {
      const chunks = [];
      const protocol = res.socket?.getProtocol?.();
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, json, text, protocol });
      });
    });
    req.on('error', reject);
    req.end(data);
  });
}

export async function runTlsVerification({ pure = false } = {}) {
  const t0 = performance.now();
  const tls = makeLocalCert({ pure });
  const x509 = new X509Certificate(tls.cert);
  const app = createOrbitServer({ tls, dataFile: null });
  const openssl = opensslVersion();
  const out = {
    ok: false, certSource: tls.source, certSubjectAltName: x509.subjectAltName,
    requested: pure ? 'pure-der' : 'openssl', opensslVersion: openssl, ...(tls.opensslError ? { opensslError: tls.opensslError } : {}),
    checks: {},
  };
  // OpenSSL이 있는데도 OpenSSL 경로가 pure-der로 몰래 넘어가면 실패로 본다
  out.checks.certSource = {
    ok: pure ? tls.source === 'pure-der' : (openssl ? tls.source === 'openssl' : tls.source === 'pure-der'),
    expected: pure || !openssl ? 'pure-der' : 'openssl', actual: tls.source,
  };
  const clients = [];
  try {
    const { url, wsUrl } = await app.listen(0, '127.0.0.1');
    const page = await httpsJson('GET', `${url}/`, null, tls.cert);
    out.checks.httpsPage = { status: page.status, tlsProtocol: page.protocol, ok: page.status === 200 && page.text.includes('궤도 04') };
    const made = await httpsJson('POST', `${url}/api/rooms`, { teamSize: 2 }, tls.cert);
    out.checks.httpsCreateRoom = { status: made.status, ok: made.status === 201 && made.json?.roles?.length === 2 };
    const { id, hostKey } = made.json;
    // 인증서를 믿지 않는 기기는 접속이 막혀야 진짜 TLS다
    let untrustedRejected = false;
    try { await connectWsClient(`${wsUrl}?room=${id}&role=crew_a`, { rejectUnauthorized: true, timeoutMs: 3000 }); }
    catch (e) { untrustedRejected = /self[- ]signed|certificate/i.test(String(e.message || e.code)); }
    out.checks.untrustedRejected = { ok: untrustedRejected };

    for (const role of ['crew_a', 'crew_b']) {
      const c = await connectWsClient(`${wsUrl}?room=${id}&role=${role}`, { rejectUnauthorized: true, ca: tls.cert });
      clients.push(c);
      await c.waitFor((m) => m.type === 'state' && m.view.role === role);
    }
    out.checks.wssTwoPlayers = { ok: clients.length === 2 };
    const host = await connectWsClient(`${wsUrl}?room=${id}&role=host&key=${hostKey}`, { rejectUnauthorized: true, ca: tls.cert });
    clients.push(host);
    await host.waitFor((m) => m.type === 'state' && m.view.viewer === 'host');

    const since = clients.slice(0, 2).map((c) => c.inbox.length);
    const sentAt = performance.now();
    host.json({ type: 'action', action: { type: 'emergency_stop' } });
    const arrivals = await Promise.all(clients.slice(0, 2).map((c, i) => c.waitFor((m) => m.type === 'emergency_stop' && m.veilActive === true, { since: since[i], timeoutMs: 2000 })));
    // 판정은 반올림 전 실측값으로 하고, 소수 한 자리 값은 보여 주기용으로만 쓴다
    const rawMs = arrivals.map((a) => a.atMs - sentAt);
    const rawMaxMs = Math.max(...rawMs);
    const ms = rawMs.map((v) => Math.round(v * 10) / 10);
    out.checks.emergencyStop = { ok: rawMaxMs <= 200, arrivalMs: ms, maxMs: Math.round(rawMaxMs * 10) / 10, rawMaxMs, limitMs: 200 };

    const view = await httpsJson('GET', `${url}/api/rooms/${id}/player/crew_a`, null, tls.cert);
    out.checks.veilStateOverHttps = { ok: view.json?.view?.veilActive === true };
    out.ok = Object.values(out.checks).every((c) => c.ok);
  } catch (e) {
    out.error = String(e && e.message || e);
  } finally {
    for (const c of clients) c.close();
    await app.close();
    out.totalMs = Math.round(performance.now() - t0);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = await runTlsVerification({ pure: process.argv.includes('--pure') });
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 1;
}
