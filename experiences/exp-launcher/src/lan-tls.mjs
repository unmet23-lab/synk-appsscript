// 행사장 LAN용 자체 서명 인증서. 이 PC의 모든 비루프백 IPv4와 127.0.0.1, ::1, localhost(필요하면 실제로 연 루프백 주소)를 SAN에 담는다.
// 디스크(.data/lan-cert.pem, .data/lan-key.pem)에 두고 다시 쓰며, 만료가 가깝거나 IP가 바뀌면 새로 만든다.
// 비밀키는 이 모듈 밖 HTTP로 내보내지 않는다. 기기 신뢰 설치용으로는 공개 인증서 PEM만 내준다.

import { X509Certificate, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import * as realFs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ipv4Bytes } from '../../exp-orbit04/verify-tls.mjs';

const { existsSync, readFileSync } = realFs;

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DATA_DIR = path.resolve(HERE, '..', '.data');
export const CERT_FILE_NAME = 'lan-cert.pem';
export const KEY_FILE_NAME = 'lan-key.pem';
export const CERT_DOWNLOAD_NAME = 'synk-experience-lan.crt';
export const CERT_COMMON_NAME = 'SYNK EXPERIENCE LAN';
export const DEFAULT_CERT_DAYS = 180;
export const RENEW_BEFORE_DAYS = 14;

/** IPv4 형식만 남긴다(형식이 틀리면 버린다) */
export function isIpv4(ip) {
  try { ipv4Bytes(ip); return true; } catch { return false; }
}
const isLoopbackV4 = (ip) => /^127\./.test(ip);
/** 늘 SAN에 넣는 루프백 주소(IPv4와 IPv6) */
export const LOOPBACK_SAN_IPS = Object.freeze(['127.0.0.1', '::1']);

/** IPv6 문자열을 SAN iPAddress용 16바이트로. 형식이 틀리면 던진다 */
export function ipv6Bytes(ip) {
  if (!net.isIPv6(String(ip))) throw new TypeError(`IPv6 주소가 아닙니다: ${ip}`);
  // URL 정규화로 끝의 IPv4 꼴(::ffff:1.2.3.4)까지 16진 묶음으로 바꾼 뒤 ::를 0으로 채운다
  const text = shortIpv6(ip);
  const [head, rest] = text.includes('::') ? text.split('::') : [text, null];
  const parse = (part) => (part ? part.split(':').map((h) => parseInt(h, 16)) : []);
  const left = parse(head);
  const right = rest === null ? [] : parse(rest);
  const groups = rest === null ? left : [...left, ...new Array(8 - left.length - right.length).fill(0), ...right];
  if (groups.length !== 8 || groups.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) throw new TypeError(`IPv6 주소가 아닙니다: ${ip}`);
  const out = Buffer.alloc(16);
  groups.forEach((g, i) => out.writeUInt16BE(g, i * 2));
  return out;
}

/** IPv6 주소를 URL 규칙으로 줄인 꼴(대괄호 없이). 끝의 IPv4 꼴도 16진 묶음으로 바뀐다 */
function shortIpv6(ip) {
  const u = new URL('http://launcher.local');
  u.hostname = `[${ip}]`;
  return u.hostname.slice(1, -1);
}

/** 대조용 정규 꼴. IPv6는 0을 줄인 소문자 꼴(::1), IPv4는 그대로 */
export function canonicalIp(ip) {
  const text = String(ip).trim();
  if (net.isIPv4(text)) return text;
  if (net.isIPv6(text)) return shortIpv6(text);
  return text;
}

/** IPv4 또는 IPv6 주소인지 */
export const isIpAddress = (ip) => typeof ip === 'string' && net.isIP(ip) !== 0;

// 아주 작은 DER 인코더(X.509 v3 한 장에 필요한 만큼). iPAddress SAN에 IPv4 4바이트와 IPv6 16바이트를 모두 싣는다
function derLen(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  while (n > 0) { bytes.unshift(n & 0xff); n >>= 8; }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), derLen(body.length), body]); };
const seq = (...p) => tlv(0x30, ...p);
const derSet = (...p) => tlv(0x31, ...p);
const ctx = (n, ...p) => tlv(0xa0 + n, ...p);
const derNull = () => Buffer.from([0x05, 0x00]);
const bool = (v) => Buffer.from([0x01, 0x01, v ? 0xff : 0x00]);
const octets = (b) => tlv(0x04, b);
const bitString = (b) => tlv(0x03, Buffer.from([0]), b);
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

/**
 * 외부 도구 없이 RSA 2048 자체 서명 인증서를 만든다. ipAddresses에는 IPv4와 IPv6를 함께 줄 수 있다.
 */
export function generateLanCert({ commonName = CERT_COMMON_NAME, days = DEFAULT_CERT_DAYS, dnsNames = ['localhost'], ipAddresses = [...LOOPBACK_SAN_IPS] } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const sha256Rsa = seq(oid('1.2.840.113549.1.1.11'), derNull());
  const name = seq(derSet(seq(oid('2.5.4.3'), utf8(commonName))));
  const notBefore = new Date(Date.now() - 60_000);
  const notAfter = new Date(Date.now() + days * 86_400_000);
  const serial = randomBytes(16); serial[0] &= 0x7f;
  const san = seq(
    ...dnsNames.map((d) => tlv(0x82, Buffer.from(d))),
    ...ipAddresses.map((ip) => tlv(0x87, net.isIPv6(ip) ? ipv6Bytes(ip) : ipv4Bytes(ip))),
  );
  const extensions = ctx(3, seq(
    seq(oid('2.5.29.19'), bool(true), octets(seq(bool(true)))),
    seq(oid('2.5.29.15'), bool(true), octets(tlv(0x03, Buffer.from([0x02, 0xa4])))),
    seq(oid('2.5.29.37'), octets(seq(oid('1.3.6.1.5.5.7.3.1')))),
    seq(oid('2.5.29.17'), octets(san)),
  ));
  const tbs = seq(ctx(0, int(Buffer.from([2]))), int(serial), sha256Rsa, name, seq(utcTime(notBefore), utcTime(notAfter)), name, spki, extensions);
  const signature = sign('sha256', tbs, privateKey);
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: pemOf('CERTIFICATE', seq(tbs, sha256Rsa, bitString(signature))) };
}
const isLinkLocalV4 = (ip) => /^169\.254\./.test(ip);

/** 공유기가 준 주소부터 앞에 오도록 사설망(192.168, 10, 172.16~31)을 먼저 둔다 */
function lanRank(ip) {
  if (/^192\.168\./.test(ip)) return 0;
  if (/^10\./.test(ip)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  if (isLinkLocalV4(ip)) return 4;
  return 3;
}
export function sortLanIps(ips) {
  return [...new Set(ips)].filter((ip) => isIpv4(ip) && !isLoopbackV4(ip))
    .sort((a, b) => lanRank(a) - lanRank(b) || a.localeCompare(b, 'en', { numeric: true }));
}

/** 이 PC의 비루프백 IPv4 목록(사설망 우선) */
export function listLanIPv4s(interfaces = os.networkInterfaces()) {
  const out = [];
  for (const list of Object.values(interfaces || {})) {
    for (const a of list || []) {
      const fam = a.family === 4 ? 'IPv4' : a.family;
      if (fam === 'IPv4' && !a.internal && isIpv4(a.address)) out.push(a.address);
    }
  }
  return sortLanIps(out);
}

/** X509Certificate.subjectAltName 문자열에서 IP 주소와 DNS 이름을 뽑는다 */
export function parseSubjectAltName(san = '') {
  const ips = [];
  const dns = [];
  for (const part of String(san).split(/,\s*/)) {
    const m = /^(IP Address|DNS):(.+)$/.exec(part.trim());
    if (!m) continue;
    if (m[1] === 'DNS') dns.push(m[2]);
    else ips.push(canonicalIp(m[2]));
  }
  return { ips, dns };
}

/** 콜론으로 이은 SHA-256 지문(AB:CD:...) */
export function fingerprintOf(certPem) {
  return new X509Certificate(certPem).fingerprint256;
}

/** 공개 인증서 PEM만 돌려준다. 비밀키가 섞여 있으면 던진다(실수로 키를 내보내지 않게). */
export function publicCertDownload(certPem) {
  const text = String(certPem);
  if (/PRIVATE KEY/.test(text)) throw new Error('인증서 내려받기에 비밀키가 섞여 있습니다');
  const x509 = new X509Certificate(text);
  return Buffer.from(x509.toString(), 'utf8');
}

function readPair(certFile, keyFile) {
  if (!existsSync(certFile) || !existsSync(keyFile)) return null;
  try {
    const cert = readFileSync(certFile, 'utf8');
    const key = readFileSync(keyFile, 'utf8');
    const x509 = new X509Certificate(cert);
    if (!x509.checkPrivateKey(createPrivateKey(key))) return null;
    return { cert, key, x509 };
  } catch {
    return null;
  }
}

/**
 * 다시 써도 되는 인증서인지 본다. 빠진 SAN IP, 만료 임박, 키 불일치면 사유를 돌려준다(되면 null).
 */
export function renewReason(x509, { requiredIps = [], extraIps = [], now = Date.now(), renewBeforeDays = RENEW_BEFORE_DAYS } = {}) {
  if (!x509) return 'missing';
  const validTo = Date.parse(x509.validTo);
  const validFrom = Date.parse(x509.validFrom);
  if (!Number.isFinite(validTo) || validTo - now < renewBeforeDays * 86_400_000) return 'expiring';
  if (Number.isFinite(validFrom) && validFrom > now + 60_000) return 'not_yet_valid';
  const { ips, dns } = parseSubjectAltName(x509.subjectAltName);
  if (!dns.includes('localhost')) return 'san_changed';
  // 필요한 주소가 모두 들어 있으면 다시 쓴다. 가상 어댑터 하나가 사라져 SAN에 남는 주소가 생겨도 새로 만들지 않는다
  const want = new Set([...LOOPBACK_SAN_IPS, ...extraIps, ...requiredIps].map(canonicalIp));
  const have = new Set(ips.map(canonicalIp));
  if (![...want].every((ip) => have.has(ip))) return 'san_changed';
  return null;
}

/**
 * LAN 인증서를 준비한다. 디스크의 인증서가 그대로 쓸 만하면 다시 쓰고, 아니면 새로 만들어 저장한다.
 * deferWrite가 참이면 새 인증서를 메모리에만 두고, 돌려준 commit()을 부를 때 디스크에 쓴다.
 * 런처는 포트를 모두 연 뒤에만 commit()을 불러, 포트 충돌로 멈출 때 이미 쓰던 인증서 파일을 덮지 않는다.
 * 저장은 같은 폴더의 임시 파일에 키와 인증서를 모두 쓴 뒤 바꿔 끼운다. 인증서를 바꿔 끼우지 못하면 키도 원래대로 되돌리고 오류를 던진다
 * (짝이 어긋난 키와 인증서가 디스크에 남지 않게). 실패한 저장은 다시 commit()을 부를 수 있게 남겨 둔다.
 * extraIps: 실제로 연 루프백 주소(127.0.0.2, ::1 같은)처럼 공유기 주소 목록에는 없지만 SAN에 꼭 넣을 주소.
 * fs: 시험 전용. 파일 쓰기와 바꿔 끼우기를 흉내 낸다.
 * @param {{ dataDir?: string, ips?: string[], extraIps?: string[], days?: number, renewBeforeDays?: number, now?: number, persist?: boolean, deferWrite?: boolean, fs?: object }} [options]
 */
export function ensureLanCert(options = {}) {
  const dataDir = options.dataDir || DEFAULT_DATA_DIR;
  const lanIps = sortLanIps(options.ips ? options.ips.filter(isIpv4) : listLanIPv4s());
  const persist = options.persist !== false;
  const days = options.days || DEFAULT_CERT_DAYS;
  const now = options.now ?? Date.now();
  const certFile = path.join(dataDir, CERT_FILE_NAME);
  const keyFile = path.join(dataDir, KEY_FILE_NAME);
  const fs = { ...realFs, ...(options.fs || {}) };
  const extraIps = [...new Set((options.extraIps || []).filter(isIpAddress).map(canonicalIp))]
    .filter((ip) => !LOOPBACK_SAN_IPS.includes(ip) && !lanIps.includes(ip));

  let pair = persist ? readPair(certFile, keyFile) : null;
  const reason = renewReason(pair?.x509, { requiredIps: lanIps, extraIps, now, renewBeforeDays: options.renewBeforeDays ?? RENEW_BEFORE_DAYS });
  let reused = Boolean(pair) && !reason;
  let pending = null;
  if (!reused) {
    const made = generateLanCert({
      commonName: CERT_COMMON_NAME,
      days,
      dnsNames: ['localhost'],
      ipAddresses: [...LOOPBACK_SAN_IPS, ...extraIps, ...lanIps],
    });
    const x509 = new X509Certificate(made.cert);
    pair = { cert: made.cert, key: made.key, x509 };
    if (persist) {
      pending = () => writePairAtomic(fs, { dataDir, certFile, keyFile, cert: made.cert, key: made.key });
      if (!options.deferWrite) { pending(); pending = null; }
    }
  }
  /**
   * 미뤄 둔 새 인증서를 디스크에 쓴다. 쓸 것이 없으면 아무 일도 하지 않는다(두 번 불러도 한 번만 쓴다).
   * 쓰기에 실패하면 디스크를 원래대로 두고 오류를 던지며, 다시 부를 수 있게 남겨 둔다.
   */
  const commit = () => {
    if (!pending) return false;
    pending();
    pending = null;
    return true;
  };
  const { ips } = parseSubjectAltName(pair.x509.subjectAltName);
  // 공개키가 인증서와 같은 짝인지 한 번 더 본다(손상된 저장 파일 방지)
  createPublicKey(pair.cert);
  return {
    key: pair.key,
    cert: pair.cert,
    sanIps: ips,
    primaryLanIp: lanIps[0] || null,
    lanIps,
    certFingerprintSha256: pair.x509.fingerprint256,
    subjectAltName: pair.x509.subjectAltName,
    validFrom: pair.x509.validFrom,
    validTo: pair.x509.validTo,
    reused,
    renewReason: reused ? null : (reason || 'missing'),
    certFile: persist ? certFile : null,
    keyFile: persist ? keyFile : null,
    get pending() { return Boolean(pending); },
    commit,
  };
}

/**
 * 키와 인증서를 같은 폴더의 임시 파일에 다 쓴 뒤에만 바꿔 끼운다. 키를 먼저 끼우고 인증서를 끼우지 못하면
 * 미리 떠 둔 이전 키 사본을 되돌려 놓아, 디스크에는 늘 짝이 맞는 키와 인증서만 남는다.
 */
function writePairAtomic(fs, { dataDir, certFile, keyFile, cert, key }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const tag = `${process.pid}-${randomBytes(6).toString('hex')}`;
  const tmpKey = `${keyFile}.${tag}.tmp`;
  const tmpCert = `${certFile}.${tag}.tmp`;
  const backupKey = `${keyFile}.${tag}.bak`;
  const removeQuiet = (f) => { try { fs.rmSync(f, { force: true }); } catch { /* 이미 없다 */ } };
  let keySwapped = false;
  let hadKey = false;
  // 이전 키 백업은 바꿔 끼우기가 끝났거나 이전 키를 제자리에 되돌린 경우에만 지운다
  let restoreFailed = false;
  try {
    fs.writeFileSync(tmpKey, key, { mode: 0o600 });
    try { fs.chmodSync(tmpKey, 0o600); } catch { /* Windows는 권한 비트를 따르지 않는다 */ }
    fs.writeFileSync(tmpCert, cert);
    // 이전 키는 옮기지 않고 사본만 떠 둔다(바꿔 끼우기가 실패해도 원래 키는 제자리에 있다)
    hadKey = fs.existsSync(keyFile);
    if (hadKey) fs.copyFileSync(keyFile, backupKey);
    fs.renameSync(tmpKey, keyFile);
    keySwapped = true;
    fs.renameSync(tmpCert, certFile);
  } catch (e) {
    if (keySwapped) {
      // 인증서를 끼우지 못했다: 새 키를 빼고 이전 키를 되돌린다
      try {
        if (hadKey) fs.renameSync(backupKey, keyFile);
        else fs.rmSync(keyFile, { force: true });
      } catch (restoreError) { e.restoreError = restoreError; restoreFailed = true; }
    }
    removeQuiet(tmpKey);
    removeQuiet(tmpCert);
    // 이전 키를 되돌리지 못했으면 하나뿐인 이전 키 사본을 지우지 않고 그 자리를 알린다
    if (restoreFailed && hadKey) e.backupKeyPath = backupKey;
    else removeQuiet(backupKey);
    throw e;
  }
  removeQuiet(backupKey);
}
