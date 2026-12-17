// EXPERIENCE 현장 통합 런처: 오프라인 QR 생성기, LAN 인증서, 4개 앱 동시 기동 런처, 진행자 QR 입장 화면 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { execFile } from 'node:child_process';
import * as fsMod from 'node:fs';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, chmodSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  encodeQr, renderQrSvg, rsEncode, formatBits, versionBits, byteCapacity, chooseVersion,
} from '../experiences/exp-launcher/src/qr-svg.mjs';
import {
  ensureLanCert, listLanIPv4s, publicCertDownload, parseSubjectAltName, renewReason, generateLanCert,
} from '../experiences/exp-launcher/src/lan-tls.mjs';
import {
  createLauncherServer, parsePorts, effectivePort, CERT_PATH, bookingProxy, bookingLanAuthBlock, childJson,
} from '../experiences/exp-launcher/server.mjs';
import { Readable } from 'node:stream';
import tlsLib from 'node:tls';
import { parseLauncherArgs } from '../experiences/exp-launcher/cli.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAUNCHER = path.join(ROOT, 'experiences', 'exp-launcher');
const tempDir = (name) => mkdtempSync(path.join(os.tmpdir(), `launcher-${name}-`));

// ───────────────────────── 시험 쪽 독립 QR 해독기(인코더 코드를 쓰지 않는다)

const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x = (x << 1) ^ (x & 0x80 ? 0x11d : 0); x &= 0xff; }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
const gmul = (a, b) => (a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);
const gpow = (k) => GF_EXP[k % 255];

// 표준 표(ISO/IEC 18004 표 9): 판별 [블록당 정정 코드워드, [블록 수, 자료 코드워드]...]
const SPEC = {
  L: { 1: [7, [1, 19]], 2: [10, [1, 34]], 3: [15, [1, 55]], 4: [20, [1, 80]], 5: [26, [1, 108]], 6: [18, [2, 68]], 7: [20, [2, 78]], 8: [24, [2, 97]], 9: [30, [2, 116]], 10: [18, [2, 68], [2, 69]] },
  M: { 1: [10, [1, 16]], 2: [16, [1, 28]], 3: [26, [1, 44]], 4: [18, [2, 32]], 5: [24, [2, 43]], 6: [16, [4, 27]], 7: [18, [4, 31]], 8: [22, [2, 38], [2, 39]], 9: [22, [3, 36], [2, 37]], 10: [26, [4, 43], [1, 44]] },
};
const SPEC_ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
// 표준 마스크 조건(i = 행, j = 열)
const SPEC_MASK = [
  (i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0,
];

function bchRemainder(value, gen, degree) {
  let v = value;
  for (let bit = 31; bit >= degree; bit--) if ((v >>> bit) & 1) v ^= gen << (bit - degree);
  return v;
}

function functionArea(version) {
  const size = 17 + 4 * version;
  const r = Array.from({ length: size }, () => new Array(size).fill(false));
  const mark = (x0, y0, w, hgt) => { for (let y = y0; y < y0 + hgt; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) r[y][x] = true; };
  mark(0, 0, 9, 9); mark(size - 8, 0, 8, 9); mark(0, size - 8, 9, 8);
  for (let i = 0; i < size; i++) { r[6][i] = true; r[i][6] = true; }
  const pos = SPEC_ALIGN[version];
  for (const cy of pos) for (const cx of pos) {
    const nearFinder = (cx < 9 && cy < 9) || (cx > size - 10 && cy < 9) || (cx < 9 && cy > size - 10);
    if (!nearFinder) mark(cx - 2, cy - 2, 5, 5);
  }
  if (version >= 7) { mark(size - 11, 0, 3, 6); mark(0, size - 11, 6, 3); }
  return r;
}

/** 행렬을 처음부터 읽어 글로 되돌린다. 포맷 BCH, 판 정보 BCH, 블록마다 RS 신드롬이 0인지 모두 확인한다. */
function decodeMatrix(m) {
  const size = m.length;
  const version = (size - 17) / 4;
  assert.ok(Number.isInteger(version) && version >= 1 && version <= 10, `크기 ${size}`);
  const at = (x, y) => (m[y][x] ? 1 : 0);
  let f1 = 0, f2 = 0;
  const first = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  first.forEach(([x, y], i) => { f1 |= at(x, y) << i; });
  for (let i = 0; i < 8; i++) f2 |= at(size - 1 - i, 8) << i;
  for (let i = 8; i < 15; i++) f2 |= at(8, size - 15 + i) << i;
  assert.equal(f1, f2, '포맷 정보 두 사본이 같다');
  const fmt = f1 ^ 0x5412;
  assert.equal(bchRemainder(fmt, 0x537, 10), 0, '포맷 정보 BCH(15,5)');
  const ecl = { 1: 'L', 0: 'M', 3: 'Q', 2: 'H' }[fmt >>> 13];
  const mask = (fmt >>> 10) & 7;
  assert.equal(at(8, size - 8), 1, '늘 어두운 점');
  if (version >= 7) {
    let v1 = 0, v2 = 0;
    for (let i = 0; i < 18; i++) {
      v1 |= at(size - 11 + (i % 3), Math.floor(i / 3)) << i;
      v2 |= at(Math.floor(i / 3), size - 11 + (i % 3)) << i;
    }
    assert.equal(v1, v2, '판 정보 두 사본이 같다');
    assert.equal(v1 >>> 12, version, '판 정보 값');
    assert.equal(bchRemainder(v1, 0x1f25, 12), 0, '판 정보 BCH(18,6)');
  }
  const fn = functionArea(version);
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
        if (fn[y][x]) continue;
        bits.push(at(x, y) ^ (SPEC_MASK[mask](y, x) ? 1 : 0));
      }
    }
  }
  const [ec, ...groups] = SPEC[ecl][version];
  const lens = groups.flatMap(([n, d]) => new Array(n).fill(d));
  const total = lens.reduce((a, b) => a + b, 0) + ec * lens.length;
  const cw = [];
  for (let i = 0; i < total; i++) { let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k]; cw.push(b); }
  const blocks = lens.map(() => []);
  let k = 0;
  for (let i = 0; i < Math.max(...lens); i++) lens.forEach((len, bi) => { if (i < len) blocks[bi].push(cw[k++]); });
  for (let i = 0; i < ec; i++) blocks.forEach((b) => b.push(cw[k++]));
  for (const b of blocks) {
    for (let s = 0; s < ec; s++) {
      let syn = 0;
      b.forEach((c, j) => { syn ^= gmul(c, gpow(s * (b.length - 1 - j))); });
      assert.equal(syn, 0, `RS 신드롬 ${s}`);
    }
  }
  const data = blocks.flatMap((b, bi) => b.slice(0, lens[bi]));
  const dbits = data.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >>> (7 - i)) & 1));
  let p = 0;
  const read = (n) => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | dbits[p++]; return v; };
  assert.equal(read(4), 0b0100, '바이트 모드');
  const len = read(version < 10 ? 8 : 16);
  const bytes = Array.from({ length: len }, () => read(8));
  return { text: new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes)), version, ecl, mask };
}

function finderAt(m, x0, y0) {
  for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) {
    const d = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
    assert.equal(m[y0 + dy][x0 + dx], d !== 2, `파인더 (${x0 + dx}, ${y0 + dy})`);
  }
}

/** 서버가 보낸 SVG 글에서 <path d="M..."> 좌표만 읽어 모듈 행렬로 되돌린다(인코더 행렬을 쓰지 않는다) */
function svgToMatrix(svg) {
  const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  assert.ok(vb && vb[1] === vb[2], 'viewBox는 정사각형');
  const n = Number(vb[1]) - 8;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const d = /<path d="([^"]*)"/.exec(svg);
  assert.ok(d, 'path가 있다');
  const re = /M(\d+) (\d+)h(\d+)v1h-(\d+)z/g;
  let consumed = 0;
  for (let k; (k = re.exec(d[1]));) {
    const [x, y, w, back] = k.slice(1).map(Number);
    assert.equal(w, back, '사각형이 닫힌다');
    assert.ok(x >= 4 && y >= 4 && x + w <= n + 4 && y < n + 4, '여백 4칸 안쪽');
    for (let i = 0; i < w; i++) {
      assert.equal(m[y - 4][x - 4 + i], false, '겹친 칸 없음');
      m[y - 4][x - 4 + i] = true;
    }
    consumed += k[0].length;
  }
  assert.equal(consumed, d[1].length, 'path에 모르는 명령이 없다');
  return m;
}
const decodeSvg = (svg) => decodeMatrix(svgToMatrix(svg)).text;

// ───────────────────────── QR 인코더

test('QR: 리드 솔로몬, 포맷 BCH(15,5)와 마스크 0x5412, 판 정보 BCH(18,6)가 표준 예시 값과 같다', () => {
  assert.deepEqual(rsEncode([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  assert.equal(formatBits('M', 0), 0b101010000010010);
  assert.equal(formatBits('M', 5), 0b100000011001110);
  assert.equal(formatBits('L', 0), 0b111011111000100);
  assert.equal(formatBits('L', 4), 0b110011000101111);
  assert.equal(versionBits(7), 0b000111110010010100);
  assert.equal(versionBits(10), 0b001010010011010011);
  const capM = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
  const capL = [17, 32, 53, 78, 106, 134, 154, 192, 230, 271];
  for (let v = 1; v <= 10; v++) {
    assert.equal(byteCapacity(v, 'M'), capM[v - 1], `M ${v}`);
    assert.equal(byteCapacity(v, 'L'), capL[v - 1], `L ${v}`);
  }
});

test('QR: 판 1~7과 10을 길이에 맞게 고르고, 크기 21+4(v-1), 파인더 3곳, 타이밍, 해독(RS 검증 포함)이 원문과 같다', () => {
  const capM = [14, 26, 42, 62, 84, 106, 122];
  for (let v = 1; v <= 7; v++) {
    const text = 'https://192.168.0.10:4174/?room=O4ABCD&role=power&p='.slice(0, capM[v - 1]).padEnd(capM[v - 1], 'x');
    const qr = encodeQr(text);
    assert.equal(qr.version, v, `${text.length}바이트 → 판 ${v}`);
    assert.equal(qr.ecl, 'M');
    assert.equal(qr.size, 21 + 4 * (v - 1));
    assert.equal(qr.matrix.length, qr.size);
    assert.ok(qr.matrix.every((row) => row.length === qr.size));
    assert.equal(qr.quietZone, 4);
    finderAt(qr.matrix, 0, 0); finderAt(qr.matrix, qr.size - 7, 0); finderAt(qr.matrix, 0, qr.size - 7);
    for (let i = 8; i < qr.size - 8; i++) {
      assert.equal(qr.matrix[6][i], i % 2 === 0, `가로 타이밍 ${i}`);
      assert.equal(qr.matrix[i][6], i % 2 === 0, `세로 타이밍 ${i}`);
    }
    const back = decodeMatrix(qr.matrix);
    assert.deepEqual([back.text, back.version, back.ecl, back.mask], [text, v, 'M', qr.mask]);
    // 한 글자 더하면 다음 판으로 넘어간다
    assert.equal(encodeQr(text + 'y').version, v + 1);
  }
  // 판 10과 M을 넘으면 L로 낮춘다
  assert.deepEqual(chooseVersion(213), { version: 10, ecl: 'M' });
  assert.deepEqual(chooseVersion(214), { version: 9, ecl: 'L' });
  const long = 'h'.repeat(260);
  const qr10 = encodeQr(long);
  assert.deepEqual([qr10.version, qr10.ecl], [10, 'L']);
  assert.equal(decodeMatrix(qr10.matrix).text, long);
});

test('QR: 마스크 8종 모두 해독되고, UTF-8 한글과 실제 현장 URL을 그대로 담는다', () => {
  for (const text of ['A', 'HELLO WORLD', '궤도 04 방 코드 O4WQS8', 'https://192.168.0.10:4178/?room=RSAB12&role=seat&seat=3']) {
    for (let mask = 0; mask < 8; mask++) {
      const qr = encodeQr(text, { mask });
      const back = decodeMatrix(qr.matrix);
      assert.deepEqual([back.text, back.mask], [text, mask], `${text} / 마스크 ${mask}`);
    }
  }
});

test('QR: SVG는 흰 바탕과 여백 4칸, style 속성과 스크립트가 없고, 빈 글과 너무 긴 글은 거절한다', () => {
  const qr = encodeQr('https://127.0.0.1:4174/');
  const full = qr.size + 8;
  assert.match(qr.svg, new RegExp(`^<svg xmlns="http://www\\.w3\\.org/2000/svg" viewBox="0 0 ${full} ${full}"`));
  assert.match(qr.svg, new RegExp(`<rect width="${full}" height="${full}" fill="#ffffff"/>`));
  assert.match(qr.svg, /<path d="M4 4h7v1h-7z/);
  assert.doesNotMatch(qr.svg, /style=|<script|on[a-z]+=|href/i);
  const labelled = renderQrSvg('https://127.0.0.1:4174/', { sizePx: 320, label: '전력실 <A&B>' });
  assert.match(labelled, /width="320" height="320"/);
  assert.match(labelled, /<title>전력실 &lt;A&amp;B&gt;<\/title>/);
  assert.match(labelled, /aria-label="전력실 &lt;A&amp;B&gt;"/);
  assert.throws(() => encodeQr(''), TypeError);
  assert.throws(() => encodeQr(undefined), TypeError);
  assert.throws(() => encodeQr('x'.repeat(272)), RangeError);
  // 브라우저에서도 그대로 불러오도록 Node 전용 모듈을 쓰지 않는다
  const src = readFileSync(path.join(LAUNCHER, 'src', 'qr-svg.mjs'), 'utf8');
  assert.doesNotMatch(src, /from ['"]node:|require\(|process\.|Buffer\./);
});

// ───────────────────────── LAN 인증서

test('LAN TLS: SAN에 127.0.0.1, localhost, LAN IP를 담아 저장하고, 같으면 다시 쓰고 IP가 바뀌거나 만료가 가까우면 새로 만든다', () => {
  const dir = tempDir('tls');
  try {
    const a = ensureLanCert({ dataDir: dir, ips: ['10.1.2.3', '192.168.0.23', '127.0.0.5', 'not-ip'] });
    assert.equal(a.reused, false);
    assert.deepEqual(a.sanIps, ['127.0.0.1', '::1', '192.168.0.23', '10.1.2.3']);
    assert.equal(a.primaryLanIp, '192.168.0.23', '공유기 사설망 주소가 먼저');
    assert.match(a.subjectAltName, /DNS:localhost/);
    const x509 = new X509Certificate(a.cert);
    assert.equal(a.certFingerprintSha256, x509.fingerprint256);
    assert.ok(x509.checkIP('192.168.0.23') && x509.checkIP('127.0.0.1') && x509.checkHost('localhost'));
    assert.equal(x509.ca, true);
    assert.ok(existsSync(path.join(dir, 'lan-cert.pem')) && existsSync(path.join(dir, 'lan-key.pem')));
    assert.doesNotMatch(a.cert, /PRIVATE KEY/);
    assert.match(a.key, /PRIVATE KEY/);
    if (process.platform !== 'win32') assert.equal(statSync(path.join(dir, 'lan-key.pem')).mode & 0o077, 0, '비밀키 파일은 나만 읽는다');

    const b = ensureLanCert({ dataDir: dir, ips: ['192.168.0.23', '10.1.2.3'] });
    assert.equal(b.reused, true);
    assert.equal(b.certFingerprintSha256, a.certFingerprintSha256);

    const c = ensureLanCert({ dataDir: dir, ips: ['192.168.0.99'] });
    assert.deepEqual([c.reused, c.renewReason], [false, 'san_changed']);
    assert.deepEqual(c.sanIps, ['127.0.0.1', '::1', '192.168.0.99']);

    const d = ensureLanCert({ dataDir: dir, ips: ['192.168.0.99'], now: Date.now() + 170 * 86_400_000 });
    assert.deepEqual([d.reused, d.renewReason], [false, 'expiring']);
    assert.equal(renewReason(new X509Certificate(d.cert), { requiredIps: ['192.168.0.99'] }), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('LAN TLS: 비루프백 IPv4만 고르고, 인증서 내려받기에는 비밀키가 절대 섞이지 않는다', () => {
  const ifaces = {
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }, { address: '::1', family: 'IPv6', internal: true }],
    eth0: [{ address: '10.0.0.8', family: 'IPv4', internal: false }, { address: 'fe80::1', family: 'IPv6', internal: false }],
    wlan0: [{ address: '192.168.1.20', family: 4, internal: false }],
    odd: [{ address: '169.254.3.3', family: 'IPv4', internal: false }],
  };
  assert.deepEqual(listLanIPv4s(ifaces), ['192.168.1.20', '10.0.0.8', '169.254.3.3']);
  assert.deepEqual(parseSubjectAltName('DNS:localhost, IP Address:127.0.0.1, IP Address:10.0.0.8'), { ips: ['127.0.0.1', '10.0.0.8'], dns: ['localhost'] });
  const pair = ensureLanCert({ persist: false, ips: ['10.0.0.8'] });
  const pub = publicCertDownload(pair.cert).toString('utf8');
  assert.equal(new X509Certificate(pub).fingerprint256, pair.certFingerprintSha256);
  assert.doesNotMatch(pub, /PRIVATE KEY/);
  assert.throws(() => publicCertDownload(pair.cert + pair.key), /비밀키/);
});

// ───────────────────────── 런처 서버 통합

function request(base, pathname, { method = 'GET', body, headers = {}, ca, host } = {}) {
  const u = new URL(pathname, base);
  const mod = u.protocol === 'https:' ? https : http;
  const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = mod.request({
      host: host || u.hostname.replace(/^\[|\]$/g, ''), port: u.port, path: u.pathname + u.search, method, ca, rejectUnauthorized: u.protocol === 'https:',
      headers: { ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}), ...headers },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString('utf8')); } catch { /* JSON 아님 */ }
        resolve({ status: res.statusCode, headers: res.headers, text: buf.toString('utf8'), buf, json });
      });
    });
    req.on('error', reject);
    req.end(data);
  });
}

const TOKEN = 'launcher-test-operator-token-0123456789';
const LAN = '192.168.50.7';

let shared = null;
async function startShared() {
  if (shared) return shared;
  const dir = tempDir('run');
  // 현장처럼 전체 주소(0.0.0.0)로 열고, 시험은 이 PC 안(127.0.0.1)에서 부른다
  const launcher = createLauncherServer({
    host: '0.0.0.0', port: 0, ports: { team: 0, orbit: 0, booking: 0, rest: 0 }, ips: [LAN], localIps: [LAN], dataDir: dir, memoryStores: true, operatorToken: TOKEN,
  });
  const status = await launcher.listen();
  const ca = launcher.tls.cert;
  const loop = `https://127.0.0.1:${launcher.port}`;
  const appLoop = Object.fromEntries(status.apps.map((a) => [a.key, `https://127.0.0.1:${a.port}`]));
  shared = { dir, launcher, status, ca, loop, appLoop };
  return shared;
}
test.after(async () => {
  if (!shared) return;
  await shared.launcher.close();
  rmSync(shared.dir, { recursive: true, force: true });
});

test('런처: 4개 하위 앱을 같은 LAN 인증서의 HTTPS로 동시에 띄우고, /api/status가 상태를 알리되 운영자 키는 평문으로 내보내지 않는다', async () => {
  const { status, ca, loop, appLoop, launcher } = await startShared();
  assert.deepEqual(status.apps.map((a) => [a.key, a.id, a.running, a.protocol]), [
    ['team', 'team_talk', true, 'https'], ['orbit', 'orbit04', true, 'https'], ['booking', 'booking', true, 'https'], ['rest', 'rest_trip', true, 'https'],
  ]);
  const ports = status.apps.map((a) => a.port);
  assert.equal(new Set([...ports, launcher.port]).size, 5);
  assert.ok(ports.every((p) => p > 0));
  assert.equal(status.apps.find((a) => a.key === 'booking').via, 'proxy');
  for (const a of status.apps) {
    assert.equal(a.lanUrl, `https://${LAN}:${a.port}/`);
    assert.equal(a.loopbackUrl, `https://127.0.0.1:${a.port}/`);
    // 각 앱이 이 인증서를 믿는 손님에게 TLS로 첫 화면을 낸다(예약과 키트는 런처 HTTPS 경유)
    const page = await request(appLoop[a.key], '/', { ca });
    assert.equal(page.status, 200, a.key);
    assert.match(page.headers['content-type'], /text\/html/);
  }
  const r = await request(loop, '/api/status', { ca });
  assert.equal(r.status, 200);
  assert.equal(r.json.tls.enabled, true);
  assert.equal(r.json.tls.certFingerprintSha256, new X509Certificate(ca).fingerprint256);
  assert.deepEqual(r.json.tls.sanIps, ['127.0.0.1', '::1', LAN]);
  assert.equal(r.json.network.primaryLanIp, LAN);
  assert.equal(r.json.launcher.lanUrl, `https://${LAN}:${launcher.port}/`);
  assert.equal(r.json.apps.length, 4);
  assert.ok(Array.isArray(r.json.readiness.checks) && r.json.readiness.checks.length >= 5);
  assert.equal(r.json.readiness.checks.find((c) => c.id === 'apps').ok, true);
  assert.equal(r.json.readiness.checks.find((c) => c.id === 'https').ok, true);
  assert.equal(r.json.operatorToken.configured, true);
  assert.equal(r.text.includes(TOKEN), false, '운영자 키 원문 없음');
  assert.equal(r.text.includes('PRIVATE KEY'), false);
  // 인증서를 믿지 않는 기기는 막혀야 진짜 TLS다
  await assert.rejects(request(loop, '/api/status'), /self[- ]signed|certificate/i);
});

test('런처: /api/qr는 실행 중인 앱의 로컬과 LAN 주소만 SVG로 만들고, 바깥 피싱 주소와 다른 포트, 다른 방식은 400으로 거부한다', async () => {
  const { status, ca, loop, launcher } = await startShared();
  const orbit = status.apps.find((a) => a.key === 'orbit');
  for (const ok of [`${orbit.lanUrl}?room=O4AAAA&role=power`, orbit.loopbackUrl, `https://localhost:${orbit.port}/ar.html`, `https://${LAN}:${launcher.port}${CERT_PATH}`]) {
    const r = await request(loop, `/api/qr?text=${encodeURIComponent(ok)}&label=${encodeURIComponent('전력실')}`, { ca });
    assert.equal(r.status, 200, ok);
    assert.match(r.headers['content-type'], /^image\/svg\+xml/);
    assert.match(r.text, /^<svg /);
    assert.equal(r.text, renderQrSvg(new URL(ok).href, { label: '전력실' }));
    assert.equal(decodeSvg(r.text), new URL(ok).href, '응답 SVG를 찍으면 글자 하나까지 같은 주소가 나온다');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
  }
  for (const bad of [
    'https://evil.example/', `https://evil.example:${orbit.port}/`, `https://${LAN}:1/`, `http://${LAN}:${orbit.port}/`,
    `https://user:pw@${LAN}:${orbit.port}/`, 'javascript:alert(1)', `https://192.168.50.8:${orbit.port}/`, '', `https://${LAN}/`, `https://${LAN}:443/`,
  ]) {
    const r = await request(loop, `/api/qr?text=${encodeURIComponent(bad)}`, { ca });
    assert.equal(r.status, 400, bad);
    assert.equal(r.json.error, 'qr_not_allowed');
    assert.doesNotMatch(r.text, /<svg/);
  }
  // GA8: 너무 긴 글은 500이 아니라 400 qr_too_long(허용 길이 초과, QR 용량 초과 둘 다)
  for (const long of [`https://${LAN}:${orbit.port}/${'a'.repeat(700)}`, `https://${LAN}:${orbit.port}/${'a'.repeat(400)}`]) {
    const r = await request(loop, `/api/qr?text=${encodeURIComponent(long)}`, { ca });
    assert.deepEqual([r.status, r.json?.error], [400, 'qr_too_long'], `${long.length}자`);
  }
  assert.equal((await request(loop, '/api/qr', { ca })).status, 400);
  assert.equal((await request(loop, '/api/qr?text=x', { ca, method: 'POST', body: {} })).status, 405);
});

test('런처: 인증서 내려받기는 공개 인증서 PEM(application/x-x509-ca-cert)만 내고 비밀키는 어디에도 없다', async () => {
  const { ca, loop, launcher } = await startShared();
  const r = await request(loop, CERT_PATH, { ca });
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'application/x-x509-ca-cert');
  assert.match(r.headers['content-disposition'], /attachment; filename="synk-experience-lan\.crt"/);
  const x509 = new X509Certificate(r.buf);
  assert.equal(x509.fingerprint256, new X509Certificate(ca).fingerprint256);
  assert.ok(x509.checkIP(LAN));
  assert.doesNotMatch(r.text, /PRIVATE KEY/);
  const keyBody = String(launcher.tls.key).split('\n').filter((l) => l && !l.startsWith('-----'))[1];
  for (const p of ['/', '/app.mjs', '/api/status', CERT_PATH, '/.data/lan-key.pem', '/cert/lan-key.pem', '/src/lan-tls.mjs', '/server.mjs']) {
    const x = await request(loop, p, { ca });
    assert.equal(x.text.includes(keyBody), false, p);
    assert.doesNotMatch(x.text, /PRIVATE KEY-----/, p);
  }
  assert.equal((await request(loop, '/.data/lan-key.pem', { ca })).status, 404);
});

test('런처: POST /api/quick-room이 궤도 04와 기억의 소풍 방을 실제로 열고 역할과 좌석별 LAN URL과 QR SVG를 한 번에 돌려준다', async () => {
  const { status, ca, loop, appLoop } = await startShared();
  const orbitPort = status.apps.find((a) => a.key === 'orbit').port;
  const o = await request(loop, '/api/quick-room', { ca, method: 'POST', body: { app: 'orbit04', teamSize: 2 } });
  assert.equal(o.status, 201);
  assert.match(o.json.roomId, /^O4[A-Z0-9]{4}$/);
  assert.equal(o.json.roomCode, o.json.roomId);
  assert.deepEqual(o.json.entries.map((e) => [e.role, e.label]), [['crew_a', 'A 전력과 궤도'], ['crew_b', 'B 산소와 통신'], ['queue_ar', '대기 줄 미리 보기']]);
  for (const e of o.json.entries) {
    assert.ok(e.url.startsWith(`https://${LAN}:${orbitPort}/`), e.url);
    assert.equal(e.qrSvg, renderQrSvg(e.url, { label: e.label }));
    assert.equal(decodeSvg(e.qrSvg), e.url, '응답 SVG를 찍으면 글자 하나까지 같은 주소가 나온다');
  }
  assert.match(o.json.hostUrl, new RegExp(`^https://${LAN.replace(/\./g, '\\.')}:${orbitPort}/\\?room=${o.json.roomId}&role=host&key=`));
  assert.ok(!o.json.entries.some((e) => e.url.includes('key=')), '손님 QR에 진행자 열쇠를 넣지 않는다');
  // 런처가 연 방이 궤도 04 서버에 실제로 있다
  const view = await request(appLoop.orbit, `/api/rooms/${o.json.roomId}/player/crew_a`, { ca });
  assert.equal(view.status, 200);
  assert.equal(view.json.view.teamSize, 2);

  const four = await request(loop, '/api/quick-room', { ca, method: 'POST', body: { app: 'orbit04' } });
  assert.deepEqual(four.json.entries.map((e) => e.role), ['power', 'oxygen', 'orbit', 'comms', 'queue_ar']);
  assert.deepEqual(four.json.entries.slice(0, 4).map((e) => e.label), ['전력실', '산소실', '궤도실', '통신실']);

  const restPort = status.apps.find((a) => a.key === 'rest').port;
  const r = await request(loop, '/api/quick-room', { ca, method: 'POST', body: { app: 'rest_trip' } });
  assert.equal(r.status, 201);
  assert.match(r.json.roomId, /^RS[A-Z0-9]{4}$/);
  assert.deepEqual(r.json.entries.map((e) => [e.role, e.label]), [['seat_1', '좌석 1'], ['seat_2', '좌석 2'], ['seat_3', '좌석 3'], ['seat_4', '좌석 4'], ['tv', '대형 TV 함께 보기']]);
  assert.equal(r.json.entries[2].url, `https://${LAN}:${restPort}/?room=${r.json.roomId}&role=seat&seat=3`);
  for (const e of r.json.entries) {
    assert.match(e.qrSvg, /^<svg /);
    assert.equal(decodeSvg(e.qrSvg), e.url, `${e.label}: 응답 SVG를 찍으면 같은 주소`);
  }
  const seat = await request(appLoop.rest, `/api/rooms/${r.json.roomId}/view?role=seat&seat=1`, { ca });
  assert.equal(seat.status, 200);

  for (const [body, code] of [[{ app: 'evil' }, 'unknown_app'], [{ app: 'orbit04', teamSize: 5 }, 'bad_team_size'], [{ app: 'orbit04', extra: 1 }, 'unknown_field']]) {
    const x = await request(loop, '/api/quick-room', { ca, method: 'POST', body });
    assert.equal(x.status, 400, JSON.stringify(body));
    assert.equal(x.json.error, code);
  }
  assert.equal((await request(loop, '/api/quick-room', { ca, method: 'POST', body: '[1]' })).status, 400);
  assert.equal((await request(loop, '/api/quick-room', { ca })).status, 405);
});

test('런처: 이 PC 밖에서 여는 빠른 방은 HTTPS에서 운영자 키가 있어야 하고, --http-only의 평문 LAN 인증은 403으로 막는다(공유기 주소가 있는 PC에서만)', async (t) => {
  const lanIp = listLanIPv4s()[0];
  if (!lanIp) { t.skip('이 PC에 공유기 주소가 없습니다'); return; }
  const dir = tempDir('auth');
  const plain = createLauncherServer({ host: '0.0.0.0', port: 0, httpOnly: true, children: false, ips: [lanIp], dataDir: dir, operatorToken: TOKEN });
  const secure = createLauncherServer({ host: '0.0.0.0', port: 0, children: false, ips: [lanIp], dataDir: dir, operatorToken: TOKEN });
  try {
    await plain.listen();
    await secure.listen();
    // GA3: HTTP 평문 LAN에서는 맞는 키를 보내도 받지 않는다
    const base = `http://${lanIp}:${plain.port}`;
    for (const headers of [{}, { 'x-operator-token': 'x'.repeat(20) }, { 'x-operator-token': TOKEN }]) {
      const r = await request(base, '/api/quick-room', { method: 'POST', body: { app: 'orbit04' }, headers });
      assert.deepEqual([r.status, r.json.error], [403, 'https_required_for_lan_auth'], JSON.stringify(headers));
    }
    const local = await request(`http://127.0.0.1:${plain.port}`, '/api/quick-room', { method: 'POST', body: { app: 'orbit04' } });
    assert.equal(local.status, 409, '이 PC 안에서는 키 없이 연다');

    // HTTPS LAN에서는 키가 없거나 틀리면 401, 맞으면 통과(앱이 꺼져 있어 409)
    const ca = secure.tls.cert;
    const sbase = `https://${lanIp}:${secure.port}`;
    const none = await request(sbase, '/api/quick-room', { ca, method: 'POST', body: { app: 'orbit04' } });
    assert.deepEqual([none.status, none.json.error], [401, 'operator_auth_required']);
    const wrong = await request(sbase, '/api/quick-room', { ca, method: 'POST', body: { app: 'orbit04' }, headers: { 'x-operator-token': 'x'.repeat(20) } });
    assert.equal(wrong.status, 401);
    const right = await request(sbase, '/api/quick-room', { ca, method: 'POST', body: { app: 'orbit04' }, headers: { 'x-operator-token': TOKEN, origin: sbase } });
    assert.deepEqual([right.status, right.json.error], [409, 'app_not_running']);
  } finally {
    await plain.close();
    await secure.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('런처: POST /api/quick-room은 루프백이어도 JSON 형식, 런처 출처, 같은 사이트 요청만 받는다(GA2)', async () => {
  const { ca, loop, launcher } = await startShared();
  const post = (headers, body = { app: 'nope' }) => request(loop, '/api/quick-room', { ca, method: 'POST', body, headers });
  // 브라우저 폼이 보낼 수 있는 단순 요청(text/plain, 폼 인코딩, 형식 없음)은 415
  for (const ct of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    const r = await post({ 'content-type': ct });
    assert.deepEqual([r.status, r.json.error], [415, 'unsupported_media_type'], ct);
  }
  const bare = await request(loop, '/api/quick-room', { ca, method: 'POST' });
  assert.deepEqual([bare.status, bare.json.error], [415, 'unsupported_media_type']);
  // 다른 출처와 다른 사이트 표시는 403
  for (const headers of [
    { origin: 'https://evil.example' }, { origin: 'null' }, { origin: `https://127.0.0.1:${launcher.port + 1}` }, { origin: `http://127.0.0.1:${launcher.port}` },
    { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'cross-site', origin: loop },
  ]) {
    const r = await post(headers);
    assert.deepEqual([r.status, r.json.error], [403, 'cross_site_forbidden'], JSON.stringify(headers));
  }
  // 실행 중인 런처 출처(루프백, localhost, 공유기 주소)와 같은 출처 요청은 통과해 본문 검사까지 간다
  for (const origin of [loop, `https://localhost:${launcher.port}`, `https://${LAN}:${launcher.port}`]) {
    const r = await post({ origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json; charset=utf-8' });
    assert.deepEqual([r.status, r.json.error], [400, 'unknown_app'], origin);
  }
});

test('런처: 대시보드와 API에 보안 헤더(nosniff, no-referrer, 엄격한 CSP)를 붙이고 로컬 글꼴만 낸다', async () => {
  const { ca, loop } = await startShared();
  for (const p of ['/', '/styles.css', '/app.mjs', '/api/status', '/api/qr?text=x', '/nope', '/shared-fonts/SUIT.woff2']) {
    const r = await request(loop, p, { ca });
    assert.equal(r.headers['x-content-type-options'], 'nosniff', p);
    assert.equal(r.headers['referrer-policy'], 'no-referrer', p);
    assert.match(r.headers['content-security-policy'], /default-src 'self'/, p);
    assert.match(r.headers['content-security-policy'], /script-src 'self'(;|$)/, p);
    assert.doesNotMatch(r.headers['content-security-policy'], /unsafe-inline|unsafe-eval|https?:/, p);
  }
  for (const f of ['SUIT.woff2', 'InterTight.woff2']) {
    const r = await request(loop, `/shared-fonts/${f}`, { ca });
    assert.equal(r.status, 200, f);
    assert.equal(r.headers['content-type'], 'font/woff2');
  }
  for (const p of ['/shared-fonts/../server.mjs', '/shared-fonts/%2e%2e%2fserver.mjs', '/server.mjs', '/cli.mjs', '/src/qr-svg.mjs', '/public/app.mjs']) {
    assert.equal((await request(loop, p, { ca })).status, 404, p);
  }
  const html = (await request(loop, '/', { ca })).text;
  for (const id of ['apps', 'net', 'checks', 'quick', 'qr-grid', 'cert-guide', 'qr-modal', 'qr-modal-copy', 'palette', 'palette-input', 'conn']) assert.match(html, new RegExp(`id="${id}"`), id);
  for (const s of ['인증서 설치 안내 (Quest 3 / 휴대폰)', '원클릭 방 열기 및 QR 띄우기', 'Meta Quest 3', '아이폰', '안드로이드 휴대폰', '주소 복사']) assert.ok(html.includes(s), s);
});

test('3개 체험 앱: 같은 QR 생성기를 /shared-qr/에서 내고, 진행자 화면에 QR 입장 단추와 확대 모달이 있으며 기존 보안 헤더를 지킨다', async () => {
  const { ca, appLoop } = await startShared();
  const qrSrc = readFileSync(path.join(LAUNCHER, 'src', 'qr-svg.mjs'), 'utf8');
  for (const key of ['team', 'orbit', 'rest']) {
    const r = await request(appLoop[key], '/shared-qr/qr-svg.mjs', { ca });
    assert.equal(r.status, 200, key);
    assert.match(r.headers['content-type'], /^text\/javascript/);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.text, qrSrc);
    assert.equal((await request(appLoop[key], '/shared-qr/other.mjs', { ca })).status, 404, key);
    assert.equal((await request(appLoop[key], '/shared-qr/..%2Fserver.mjs', { ca })).status === 200, false, key);
  }
  const team = await request(appLoop.team, '/', { ca });
  assert.match(team.headers['content-security-policy'], /default-src 'self'; script-src 'self'/);
  assert.equal(team.headers['referrer-policy'], 'no-referrer');

  // Windows 사본은 공개 파일을 CRLF로 받는다(core.autocrlf). 아래 정규식은 LF 기준이라 여기서 줄끝을 맞춘다.
  const read = (app, f) => readFileSync(path.join(ROOT, 'experiences', app, 'public', f), 'utf8').replace(/\r\n/g, '\n');
  // 궤도 04: 방 만든 카드와 진행자 제어판의 역할별 QR, 대기 줄 미리 보기, 확대 모달
  const oApp = read('exp-orbit04', 'app.mjs');
  const oHtml = read('exp-orbit04', 'index.html');
  assert.match(oApp, /import\('\/shared-qr\/qr-svg\.mjs'\)/);
  assert.match(oApp, /data-qr="\$\{esc\(e\.href\)\}"/);
  assert.match(oApp, /QUEUE_AR_PATH = '\/go\/exp-orbit04\/'/);
  assert.match(oApp, /renderHostQr\(v\)/);
  for (const id of ['host-qr', 'qr-modal', 'qr-svg', 'qr-code', 'qr-url', 'qr-copy', 'qr-close']) assert.match(oHtml, new RegExp(`id="${id}"`), id);
  assert.match(oHtml, /역할별 QR 코드 입장/);
  // 기억의 소풍: 좌석 1~4와 TV 링크 옆 QR 단추, 고대비 확대 화면
  const rApp = read('exp-rest-trip', 'app.mjs');
  assert.match(rApp, /id: `qr-\$\{id\}`[^\n]*'data-qr': href/);
  assert.match(rApp, /import\('\/shared-qr\/qr-svg\.mjs'\)/);
  assert.match(rApp, /class: 'qr-back', id: 'qr-back', role: 'dialog', 'aria-modal': 'true'/);
  assert.match(rApp, /방 코드 \$\{st\.room\}/);
  // 팀 소통: 착용자 보드, 안내자 지침서, VR 면담, 익명 질문지 QR 패널
  const tApp = read('exp-team-talk', 'app.mjs');
  for (const [label, hash] of [['착용자 보드', '#mr:wearer'], ['안내자 지침서', '#mr:guide'], ['VR 면담', '#vr'], ['익명 질문지', '#survey']]) {
    assert.ok(tApp.includes(`label: '${label}', hash: '${hash}'`), label);
  }
  assert.match(tApp, /h\('div', \{ class: 'panel qr-panel', id: 'host-qr' \}/);
  assert.match(tApp, /import\('\/shared-qr\/qr-svg\.mjs'\)/);
  assert.match(tApp, /qrClose\?\.\(\); \/\/ 크게 띄운 QR 코드도 닫아/);
});

/** html에서 id가 붙은 div가 끝나는 위치(같은 깊이의 </div>) */
function divEnd(html, openTag) {
  const start = html.indexOf(openTag);
  assert.ok(start >= 0, openTag);
  const re = /<div\b|<\/div>/g;
  re.lastIndex = start + openTag.length;
  let depth = 1;
  for (let m; (m = re.exec(html));) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return m.index;
  }
  throw new Error(`${openTag}가 닫히지 않았습니다`);
}

test('화면 교차 검수 반영: 런처 모달과 명령창 격리, 넘침, 모달 안 알림, 쉬운 말, 초점선, 세 앱 QR 모달의 inert와 안전 중단', () => {
  // Windows 사본은 공개 파일을 CRLF로 받는다(core.autocrlf). 아래 정규식은 LF 기준이라 여기서 줄끝을 맞춘다.
  const read = (app, f) => readFileSync(path.join(ROOT, 'experiences', app, 'public', f), 'utf8').replace(/\r\n/g, '\n');
  const lApp = read('exp-launcher', 'app.mjs');
  const lHtml = read('exp-launcher', 'index.html');
  const lCss = read('exp-launcher', 'styles.css');
  // A1 CA9 CA10: 초점 복귀 자리 분리, 명령창도 뒤 화면 잠금, 모달이 열려 있으면 Ctrl+K 무시, 명령 실행 때 모달 닫기, 대소문자 무시
  assert.match(lApp, /qrLastFocus/);
  assert.match(lApp, /paletteLastFocus/);
  assert.doesNotMatch(lApp, /state\.lastFocus/);
  assert.match(lApp, /function openPalette\(\) \{\n[^\n]*\n  if \(!\$\('#qr-modal'\)\.hidden\) return;/);
  assert.match(lApp, /\$\('#palette'\)\.hidden = false;\n  \$\('#app'\)\.inert = true;/);
  assert.match(lApp, /\$\('#palette'\)\.hidden = true;\n  \$\('#app'\)\.inert = false;/);
  assert.match(lApp, /if \(!\$\('#qr-modal'\)\.hidden\) return; \/\/ QR 모달이 열려 있으면/);
  assert.match(lApp, /function runCommand\(c\) \{\n  closePalette\(\);\n  closeQr\(\{ restore: false \}\);/);
  assert.match(lApp, /c\.label\.toLowerCase\(\)\.includes\(q\)/);
  // A2 CA1 A3 CA2: 넘침 방지와 모달 안 알림
  assert.match(lCss, /\.modal\{[^}]*align-items:safe center[^}]*overflow:auto\}/);
  assert.match(lCss, /\.modal-qr\{width:min\(56vh,84vw,520px\)\}/);
  assert.match(lHtml, /<p id="qr-modal-status" class="modal-status" role="status" aria-live="polite"><\/p>/);
  assert.ok(lHtml.indexOf('id="qr-modal-status"') > lHtml.indexOf('id="qr-modal"'), '알림 줄은 모달 안에 있다');
  assert.match(lApp, /\$\('#qr-modal-status'\)/);
  // A4 A5 CA3 CA4 CA5 CA6 CA7: 오류 응답, 끊김 배지, 인증서 QR 다시 그리기, 같은 상태는 다시 그리지 않음, 틀린 키 안내
  assert.match(lApp, /if \(!res\.ok \|\| !body\) \{/);
  assert.match(lApp, /ready\.textContent = '연결 끊김';/);
  assert.match(lApp, /if \(snap === state\.snapshot\) \{/);
  assert.match(lApp, /\$\('#cert-qr'\)\.replaceChildren\(svgBox\('qr-svg', svg\)\);\n  certShownFor = url;/);
  assert.match(lApp, /if \(!s\.tls\?\.enabled\) \{\n    certShownFor = '';/);
  assert.match(lApp, /운영자 키가 맞지 않습니다\. 다시 확인해 주세요\./);
  // A6 CA8 CA11~14 CA21: 쉬운 말, 조사, 초점선 대비, 바로 가기 여백, 인증서 안내
  assert.match(lApp, /'인증서 허용 주소'/);
  assert.doesNotMatch(lApp + lHtml, /인증서 SAN|--http-only 없이|버튼/);
  assert.match(lApp, /보안 접속\(HTTPS\)으로 다시 켜 주세요\./);
  assert.ok(lApp.includes('toast(`${body.appName} 방 코드 ${body.roomCode}가 열렸습니다. QR 코드를 찍어 들어오게 해 주세요.`);'));
  assert.match(lCss, /^:focus-visible\{outline:2px solid var\(--ink\);outline-offset:2px\}/m);
  assert.match(lCss, /\.titlebar :focus-visible,\.btn\.primary:focus-visible[^{]*\{outline-color:var\(--point\)\}/);
  assert.match(lCss, /#cert-guide\{scroll-margin-top:96px\}/);
  assert.match(lCss, /@media \(max-width:820px\)\{[^@]*#cert-guide\{scroll-margin-top:132px\}/);
  assert.ok(lHtml.includes('이 인증서는 현장 공유기 주소 전용이며 참가자 휴대폰이 아니라 현장 전용 헤드셋과 진행자 기기에만 설치합니다. 지문이 위 값과 같은지 확인한 뒤 설치하고, 행사가 끝나면 기기에서 반드시 삭제해 주세요.'));

  // 궤도 04 CA16: QR 모달은 #app 바깥 형제라 #app을 잠가도 닫기와 주소 복사가 눌린다
  const oHtml = read('exp-orbit04', 'index.html');
  const oApp = read('exp-orbit04', 'app.mjs');
  const appEnd = divEnd(oHtml, '<div class="app" id="app">');
  assert.ok(oHtml.indexOf('id="qr-modal"') > appEnd, 'qr-modal이 #app 뒤에 있다');
  assert.ok(oHtml.indexOf('id="qr-modal"') > oHtml.indexOf('<div class="app" id="app">'));
  assert.ok(oHtml.indexOf('id="qr-close"') > appEnd && oHtml.indexOf('id="qr-copy"') > appEnd);
  assert.ok(oHtml.indexOf('id="qr-status"') > appEnd, '복사 알림도 모달 안');
  // A7 A8 CA17 CA18 CA20
  assert.match(oApp, /label: '대기 줄 미리 보기', href: QUEUE_AR_PATH, code: ''/);
  assert.doesNotMatch(oApp + oHtml, /대기 줄 AR/);
  assert.match(oApp, /data-qr-code="\$\{esc\(e\.code\)\}"/);
  assert.match(oApp, /Array\.isArray\(v\.roles\) \? v\.roles : \[\]/);
  assert.match(oApp, /\.catch\(\(e\) => \{ qrLib = null; throw e; \}\)/);
  assert.match(oApp, /function applyVeil\(on\) \{[\s\S]{0,400}if \(on\) closeQrModal\(\);/);

  // 기억의 소풍 A9 CA15 CA19 CA20
  const rApp = read('exp-rest-trip', 'app.mjs');
  assert.match(rApp, /const prevReturn = qrClose \? qrClose\(\{ restore: false \}\) : null;/);
  assert.match(rApp, /const QR_BEHIND = \['root', 'legal'\];/);
  assert.match(rApp, /if \(n\) n\.inert = true;/);
  assert.match(rApp, /if \(n\) n\.inert = false;/);
  assert.match(rApp, /\(e\.ctrlKey \|\| e\.metaKey\) && \(e\.key === 'k' \|\| e\.key === 'K'\)\) e\.preventDefault\(\);\n      e\.stopPropagation\(\);/);
  assert.match(rApp, /returnTo\?\.isConnected \? returnTo : \(targetId && document\.getElementById\(targetId\)\)/);
  assert.match(rApp, /'data-qr-target': targetId/);
  assert.match(rApp, /loopback \? h\('p', \{ class: 'qr-warn'/);
  assert.match(rApp, /st\.room \? h\('p', \{ class: 'qr-code'/);
  assert.doesNotMatch(rApp, /loopback && h\(|st\.room && h\('p', \{ class: 'qr-code'/);
  assert.match(rApp, /function askConfirm\(message\) \{\n    closePalette\(\);\n    qrClose\?\.\(\);/);
  assert.match(rApp, /if \(v\.phase === 'halted'\) qrClose\?\.\(\);/);
  assert.match(rApp, /stop: \(\) => \{ qrClose\?\.\(\); return act/);
  // 팀 소통: 복사 결과를 모달 안 알림 줄에 적는다
  const tApp = read('exp-team-talk', 'app.mjs');
  assert.match(tApp, /id: 'qr-status', role: 'status', 'aria-live': 'polite'/);
});

test('런처: close()가 하위 서버 4개와 런처 포트를 모두 닫고, 하위 앱 포트가 이미 쓰이면 EADDRINUSE로 멈추며 연 것을 되돌린다', async () => {
  const dir = tempDir('close');
  const launcher = createLauncherServer({ host: '127.0.0.1', port: 0, ports: { team: 0, orbit: 0, booking: 0, rest: 0 }, ips: [LAN], dataDir: dir, memoryStores: true });
  const st = await launcher.listen();
  const ports = [launcher.port, ...st.apps.map((a) => a.port)];
  await launcher.close();
  await launcher.close(); // 두 번 불러도 된다
  for (const p of ports) {
    await assert.rejects(new Promise((resolve, reject) => {
      const s = net.connect(p, '127.0.0.1', () => { s.destroy(); resolve(); });
      s.on('error', reject);
    }), /ECONNREFUSED/, `포트 ${p}가 닫혔다`);
  }

  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busy = blocker.address().port;
  const second = createLauncherServer({ host: '127.0.0.1', port: 0, ports: { team: 0, orbit: busy, booking: 0, rest: 0 }, ips: [LAN], dataDir: dir, memoryStores: true });
  try {
    await assert.rejects(second.listen(), (e) => e.code === 'EADDRINUSE' && e.app === 'orbit' && e.port === busy);
    assert.equal(second.server.listening, false, '런처 포트도 되돌려 닫는다');
  } finally {
    await second.close();
    await new Promise((r) => blocker.close(r));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA6: 포트 충돌로 멈추면 디스크의 기존 인증서를 덮지 않고, 포트를 모두 연 뒤에만 새 인증서를 저장한다', async () => {
  const dir = tempDir('keep');
  const certFile = path.join(dir, 'lan-cert.pem');
  const keyFile = path.join(dir, 'lan-key.pem');
  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busy = blocker.address().port;
  try {
    ensureLanCert({ dataDir: dir, ips: ['192.168.9.1'] });
    const before = [readFileSync(certFile, 'utf8'), readFileSync(keyFile, 'utf8')];
    // 바뀐 IP 때문에 새 인증서가 필요하지만, 런처 포트가 이미 쓰이고 있다(이미 켜 둔 런처)
    const a = createLauncherServer({ host: '127.0.0.1', port: busy, children: false, ips: ['192.168.9.2'], dataDir: dir });
    assert.equal(a.tls.reused, false);
    await assert.rejects(a.listen(), (e) => e.code === 'EADDRINUSE' && e.app === 'launcher');
    assert.deepEqual([readFileSync(certFile, 'utf8'), readFileSync(keyFile, 'utf8')], before, '런처 포트 충돌: 기존 인증서 그대로');
    // 하위 앱 포트 충돌도 마찬가지
    const b = createLauncherServer({ host: '127.0.0.1', port: 0, ports: { team: 0, orbit: busy, booking: 0, rest: 0 }, ips: ['192.168.9.2'], dataDir: dir, memoryStores: true });
    await assert.rejects(b.listen(), (e) => e.code === 'EADDRINUSE' && e.app === 'orbit');
    assert.deepEqual([readFileSync(certFile, 'utf8'), readFileSync(keyFile, 'utf8')], before, '하위 앱 포트 충돌: 기존 인증서 그대로');
    // 다 열리면 그때 저장한다
    const c = createLauncherServer({ host: '127.0.0.1', port: 0, children: false, ips: ['192.168.9.2'], dataDir: dir });
    assert.equal(readFileSync(certFile, 'utf8'), before[0], 'listen 전에는 아직 쓰지 않는다');
    await c.listen();
    try {
      assert.equal(new X509Certificate(readFileSync(certFile, 'utf8')).fingerprint256, c.tls.certFingerprintSha256);
      assert.equal(readFileSync(keyFile, 'utf8'), c.tls.key);
    } finally { await c.close(); }
  } finally {
    await new Promise((r) => blocker.close(r));
    rmSync(dir, { recursive: true, force: true });
  }
});

async function freePorts(n) {
  const servers = [];
  for (let i = 0; i < n; i++) {
    const s = net.createServer();
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    servers.push(s);
  }
  const ports = servers.map((s) => s.address().port);
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  return ports;
}
const canBind = (port, host = '127.0.0.1') => new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', () => resolve(false));
  s.listen(port, host, () => s.close(() => resolve(true)));
});

test('GA10: listen() 도중 close()를 불러도 하위 서버 포트가 새지 않고, close()가 끝나면 모든 포트가 풀린다', async () => {
  const dir = tempDir('race');
  try {
    // 닫는 때를 여러 번으로 바꿔 본다: 런처 포트를 열기 전, 연 직후, 하위 앱을 몇 개 연 뒤
    for (const waitApps of [-1, 0, 1, 2, 3]) {
      const [lp, team, orbit, booking, rest] = await freePorts(5);
      const launcher = createLauncherServer({ host: '127.0.0.1', port: lp, ports: { team, orbit, booking, rest }, ips: [LAN], dataDir: dir, memoryStores: true });
      let settled = false;
      const opening = launcher.listen().then(() => 'opened', (e) => e.code).finally(() => { settled = true; });
      if (waitApps >= 0) {
        // GA11: 여는 도중 실패하면(settled) 포트를 기다리지 않고 바로 빠져나온다
        while (launcher.port == null && !settled) await new Promise((r) => setImmediate(r));
        for (let i = 0; i < waitApps; i++) await new Promise((r) => setTimeout(r, 5));
      }
      await launcher.close();
      const result = await opening;
      assert.ok(['opened', 'ERR_LAUNCHER_CLOSED'].includes(result), `${waitApps}: ${result}`);
      for (const p of [lp, team, orbit, booking, rest]) assert.equal(await canBind(p), true, `닫을 때 ${waitApps}: 포트 ${p}가 풀렸다`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA4 GA5: 특정 IP로 열면 그 주소를, 루프백(127.0.0.1, 127.0.0.2, ::1)으로 열면 그 루프백 주소를 알리고 하위 앱도 그 주소로 부른다', async (t) => {
  // 특정 IPv4: 1순위 공유기 주소가 아니라 바인딩한 주소
  const fixed = createLauncherServer({ host: '10.0.0.5', httpOnly: true, children: false, ips: ['192.168.0.9'] });
  assert.equal(fixed.status().network.publicHost, '10.0.0.5');
  assert.ok(fixed.lanIps.includes('10.0.0.5'));
  const wild = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, ips: ['10.0.0.5', '192.168.0.9'], localIps: ['10.0.0.5', '192.168.0.9'] });
  assert.equal(wild.status().network.publicHost, '192.168.0.9', '전체로 열 때만 1순위 공유기 주소');

  const dir = tempDir('loop');
  try {
    const plain = createLauncherServer({ host: '127.0.0.1', port: 0, httpOnly: true, children: false, ips: [LAN], dataDir: dir });
    await plain.listen();
    try {
      const st = plain.status();
      assert.equal(st.network.publicHost, '127.0.0.1');
      assert.equal(st.launcher.lanUrl, `http://127.0.0.1:${plain.port}/`);
      // 지금 열지 않은 공유기 주소와 지난 인증서의 주소는 QR로 만들지 않는다(GA9)
      assert.equal(plain.allowedQrUrl(`http://${LAN}:${plain.port}/`), null);
      assert.equal(plain.allowedQrUrl(`http://127.0.0.1:${plain.port}/`), `http://127.0.0.1:${plain.port}/`);
      // GA3: 127.0.0.1로만 열었으니 열지 않은 ::1 주소도 QR로 만들지 않는다(localhost는 같은 PC 이름이라 허용)
      assert.equal(plain.allowedQrUrl(`http://[::1]:${plain.port}/`), null);
      assert.equal(plain.allowedQrUrl(`http://localhost:${plain.port}/`), `http://localhost:${plain.port}/`);
    } finally { await plain.close(); }

    for (const host of ['127.0.0.2', '::1']) {
      if (!(await canBind(0, host))) { t.diagnostic(`${host}에 열 수 없는 PC라 건너뜀`); continue; }
      const launcher = createLauncherServer({ host, port: 0, ports: { team: 0, orbit: 0, booking: 0, rest: 0 }, ips: [LAN], dataDir: dir, memoryStores: true });
      const st = await launcher.listen();
      try {
        const u = host.includes(':') ? `[${host}]` : host;
        assert.equal(st.network.publicHost, host);
        assert.equal(st.launcher.lanUrl, `https://${u}:${launcher.port}/`);
        assert.equal(st.launcher.loopbackUrl, `https://${u}:${launcher.port}/`);
        for (const a of st.apps) assert.equal(a.lanUrl, `https://${u}:${a.port}/`, a.key);
        // 하위 앱을 하드코딩 127.0.0.1이 아니라 실제로 연 루프백 주소로 불러 방을 연다
        const base = `https://${u}:${launcher.port}`;
        const ca = launcher.tls.cert;
        for (const app of ['orbit04', 'rest_trip']) {
          // GA2: 연 루프백 주소가 인증서에 있으니 pinOnly 없이 일반 TLS 검증으로 통과한다
          const r = await request(base, '/api/quick-room', { ca, method: 'POST', body: { app } });
          assert.equal(r.status, 201, `${host} ${app}: ${r.text}`);
          for (const e of r.json.entries) {
            assert.ok(e.url.startsWith(`https://${u}:`), e.url);
            assert.equal(decodeSvg(e.qrSvg), e.url);
          }
        }
        const q = await request(base, `/api/qr?text=${encodeURIComponent(`${base}/`)}`, { ca });
        assert.equal(q.status, 200, host);
        assert.equal(decodeSvg(q.text), `${base}/`);
      } finally { await launcher.close(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA7 GA9: 기본 포트(443, 80)를 되살려 맞추고, 바깥에서 받은 인증서의 지난 SAN 주소는 QR로 허용하지 않는다', async () => {
  assert.equal(effectivePort(new URL('https://192.168.0.2/')), '443');
  assert.equal(effectivePort(new URL('http://192.168.0.2/')), '80');
  assert.equal(effectivePort(new URL('https://192.168.0.2:4170/')), '4170');
  assert.equal(effectivePort(new URL('https://192.168.0.2:443/')), '443');

  const old = ensureLanCert({ persist: false, ips: ['192.168.77.77', LAN] });
  const launcher = createLauncherServer({ host: '127.0.0.1', port: 0, children: false, ips: [LAN], tls: { key: old.key, cert: old.cert } });
  await launcher.listen();
  try {
    assert.ok(launcher.tls.sanIps.includes('192.168.77.77'));
    assert.equal(launcher.allowedQrUrl(`https://192.168.77.77:${launcher.port}/`), null, '인증서에만 있는 지난 주소');
    assert.equal(launcher.allowedQrUrl(`https://${LAN}:${launcher.port}/`), null, '127.0.0.1로 열었으니 공유기 주소도 아니다');
    assert.ok(launcher.allowedQrUrl(`https://127.0.0.1:${launcher.port}/`));
  } finally { await launcher.close(); }

  // 실제 443으로 열 수 있는 PC면 기본 포트 주소가 그대로 통과하는지 본다
  if (await canBind(443)) {
    const l443 = createLauncherServer({ host: '127.0.0.1', port: 443, children: false, ips: [LAN], tls: { key: old.key, cert: old.cert } });
    try {
      await l443.listen();
      assert.equal(l443.allowedQrUrl('https://127.0.0.1/'), 'https://127.0.0.1/');
      assert.equal(l443.allowedQrUrl('https://127.0.0.1:443/x'), 'https://127.0.0.1/x');
    } catch (e) { if (e.code !== 'EACCES' && e.code !== 'EADDRINUSE') throw e; } finally { await l443.close(); }
  }
});

test('CLI: 옵션을 읽고, 포트 충돌은 스택 없이 한 줄 안내와 종료 코드 2로 끝난다', async () => {
  const a = parseLauncherArgs(['--host', '0.0.0.0', '--port', '4170', '--http-only', '--no-children', '--ips', '192.168.0.10,10.0.0.5', '--operator-token', TOKEN, '--ports', 'team:5173,rest:5178']);
  assert.deepEqual(a, { host: '0.0.0.0', port: 4170, httpOnly: true, children: false, ips: ['192.168.0.10', '10.0.0.5'], operatorToken: TOKEN, ports: { team: 5173, orbit: 4174, booking: 4175, rest: 5178 } });
  assert.deepEqual(parseLauncherArgs([]).ports, { team: 4173, orbit: 4174, booking: 4175, rest: 4178 });
  assert.deepEqual(parsePorts('orbit04:1,booking:2'), { team: 4173, orbit: 1, booking: 2, rest: 4178 });
  for (const bad of [['--port', 'x'], ['--port', '70000'], ['--ips', '1.2.3'], ['--ports', 'team=1'], ['--ports', 'nope:1'], ['--host'], ['--what']]) {
    assert.throws(() => parseLauncherArgs(bad), Error, bad.join(' '));
  }
  assert.throws(() => createLauncherServer({ operatorToken: 'short', httpOnly: true, children: false }), /16~256자/);

  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busy = blocker.address().port;
  try {
    const out = await new Promise((resolve) => {
      execFile(process.execPath, [path.join(LAUNCHER, 'cli.mjs'), '--http-only', '--no-children', '--host', '127.0.0.1', '--port', String(busy)], { timeout: 30_000 }, (err, stdout, stderr) => {
        resolve({ code: err ? err.code : 0, stdout, stderr });
      });
    });
    assert.equal(out.code, 2);
    assert.match(out.stderr, /이미 다른 프로그램이 쓰고 있습니다/);
    assert.doesNotMatch(out.stderr, /\n\s+at /, '스택 없음');
  } finally { await new Promise((r) => blocker.close(r)); }
});

// ───────────────────────── 글과 외부 주소

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === '.data' || name === '.gitignore') continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

test('글: 런처 어디에도 T2와 가운뎃점, 줄표가 없고, 외부 CDN이나 외부 주소를 부르지 않는다', () => {
  const files = walk(LAUNCHER);
  assert.ok(files.length >= 7);
  assert.equal(readFileSync(path.join(LAUNCHER, '.gitignore'), 'utf8').trim(), '.data/');
  for (const f of files) {
    const rel = path.relative(LAUNCHER, f);
    const src = readFileSync(f, 'utf8');
    assert.equal(/T2/.test(src), false, `${rel}: T2`);
    assert.equal(/[·—]/.test(src), false, `${rel}: 가운뎃점이나 줄표`);
    // SVG 이름공간과 URL 해석용 가짜 바탕 주소만 허용한다(네트워크 호출 아님)
    const urls = (src.match(/https?:\/\/[^\s'"`)<>]+/g) || []).filter((u) => u !== 'http://www.w3.org/2000/svg' && u !== 'http://launcher.local');
    assert.deepEqual(urls, [], `${rel}: 외부 주소`);
    assert.doesNotMatch(src, /cdn\.|googleapis|jsdelivr|unpkg|fonts\.gstatic/i, rel);
  }
  // 사용자에게 보이는 화면 파일은 소문자 t2도 없다
  for (const f of ['index.html', 'app.mjs', 'styles.css']) {
    assert.equal(/t2/i.test(readFileSync(path.join(LAUNCHER, 'public', f), 'utf8')), false, f);
  }
  // 세 체험 앱에 더한 QR 입장 화면 글에도 T2, 외부 주소가 없다
  for (const [app, f] of [['exp-orbit04', 'app.mjs'], ['exp-orbit04', 'index.html'], ['exp-rest-trip', 'app.mjs'], ['exp-team-talk', 'app.mjs']]) {
    const src = readFileSync(path.join(ROOT, 'experiences', app, 'public', f), 'utf8');
    assert.equal(/T2/.test(src), false, `${app}/${f}`);
    assert.doesNotMatch(src, /import\(['"]https?:|from ['"]https?:/, `${app}/${f}`);
  }
});

// ───────────────────────── 핵심 3자 교차 검수(be-core-261217) 회귀 시험

/** 소켓 없이 처리기를 바로 부른다. 이 PC 밖 주소(remote)를 흉내 내, 공유기 어댑터가 없는 PC에서도 늘 돈다 */
function fakeCall(handler, { method = 'POST', url = '/api/quick-room', headers = {}, remote = '192.168.0.20', body } = {}) {
  return new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]);
    Object.assign(req, { method, url, headers: { 'content-type': 'application/json', ...headers }, socket: { remoteAddress: remote } });
    const chunks = [];
    let status = 0;
    let hdrs = {};
    const res = {
      headersSent: false,
      writableFinished: false,
      writeHead(st, h) { status = st; hdrs = h || {}; this.headersSent = true; return this; },
      end(b) {
        if (b) chunks.push(Buffer.from(b));
        this.writableFinished = true;
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* JSON 아님 */ }
        resolve({ status, headers: hdrs, text, json });
      },
      destroy() { resolve({ destroyed: true }); },
      on() { return this; },
      once() { return this; },
    };
    handler(req, res);
  });
}
const launcherHandler = (launcher) => (req, res) => launcher.server.emit('request', req, res);

test('A3 CA3 GA11: 비루프백 운영자 인증(401, 평문 LAN 403)을 공유기 어댑터 없이도 건너뜀 없이 본다', async () => {
  const dir = tempDir('auth-unit');
  try {
    const plain = createLauncherServer({ host: '0.0.0.0', port: 0, httpOnly: true, children: false, ips: [LAN], localIps: [LAN], dataDir: dir, operatorToken: TOKEN });
    const secure = createLauncherServer({ host: '0.0.0.0', port: 0, children: false, ips: [LAN], localIps: [LAN], dataDir: dir, operatorToken: TOKEN });
    const p = launcherHandler(plain);
    const s = launcherHandler(secure);
    for (const remote of ['192.168.0.20', '::ffff:192.168.0.20', 'fe80::1']) {
      for (const headers of [{}, { 'x-operator-token': 'x'.repeat(20) }, { 'x-operator-token': TOKEN }]) {
        const r = await fakeCall(p, { remote, headers, body: { app: 'orbit04' } });
        assert.deepEqual([r.status, r.json.error], [403, 'https_required_for_lan_auth'], `${remote} ${JSON.stringify(headers)}`);
      }
      const none = await fakeCall(s, { remote, body: { app: 'orbit04' } });
      assert.deepEqual([none.status, none.json.error], [401, 'operator_auth_required'], remote);
      const wrong = await fakeCall(s, { remote, headers: { 'x-operator-token': 'x'.repeat(20) }, body: { app: 'orbit04' } });
      assert.deepEqual([wrong.status, wrong.json.error], [401, 'operator_auth_required'], remote);
      const empty = await fakeCall(s, { remote, headers: { 'x-operator-token': '' }, body: { app: 'orbit04' } });
      assert.equal(empty.status, 401, remote);
      const right = await fakeCall(s, { remote, headers: { 'x-operator-token': TOKEN }, body: { app: 'orbit04' } });
      assert.deepEqual([right.status, right.json.error], [409, 'app_not_running'], `${remote}: 맞는 키는 통과`);
    }
    // 이 PC 안(루프백)은 키 없이 통과한다
    for (const remote of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
      assert.equal((await fakeCall(p, { remote, body: { app: 'orbit04' } })).status, 409, remote);
      assert.equal((await fakeCall(s, { remote, body: { app: 'orbit04' } })).status, 409, remote);
    }
    // 시험이 인증서를 디스크에 쓰지 않았다(listen 전)
    assert.equal(existsSync(path.join(dir, 'lan-cert.pem')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA1 CA1 A4: --http-only 예약과 키트 넘김은 이 PC 밖의 운영자 키와 운영자 주소를 403으로 막고, 손님이 보낸 출처 주소 머리글을 버린다', async () => {
  // 판정 함수: 평문 LAN에서 운영자 키 머리글이나 운영자 주소면 막는다
  const block = (o) => bookingLanAuthBlock({ httpOnly: true, remoteAddress: '192.168.0.20', headers: {}, url: '/', ...o });
  for (const url of ['/api/prelaunch/status', '/api/prelaunch/refund', '/api/tickets/issue', '/api/tickets/summary?x=1', '/API/Tickets/summary', '//api//tickets/checkin', '/api/%74ickets/refund', '/api/%2574ickets/refund', '/api/prelaunch', '/api\\tickets/issue']) {
    const e = block({ url });
    assert.deepEqual([e?.status, e?.code], [403, 'https_required_for_lan_auth'], url);
  }
  assert.equal(block({ url: '/', headers: { 'x-operator-token': TOKEN } })?.status, 403, '운영자 키 머리글만 있어도 막는다');
  assert.equal(block({ url: '/api/quote', headers: { 'x-operator-token': '' } })?.status, 403);
  assert.equal(block({ url: '/' }), null, '손님 화면은 그대로');
  assert.equal(block({ url: '/api/ticketsx' }), null);
  assert.equal(block({ remoteAddress: '127.0.0.1', url: '/api/tickets/issue', headers: { 'x-operator-token': TOKEN } }), null, '이 PC 안은 통과');
  assert.equal(block({ remoteAddress: '::ffff:127.0.0.1', url: '/api/prelaunch/status' }), null);
  assert.equal(bookingLanAuthBlock({ httpOnly: false, remoteAddress: '192.168.0.20', headers: { 'x-operator-token': TOKEN }, url: '/api/tickets/issue' }), null, 'HTTPS면 예약 서버가 키를 본다');

  // 실제 처리기: 막힌 요청은 하위 서버에 닿지 않는다(닿을 수 없는 포트 1이어도 502가 아니라 403)
  const proxy = bookingProxy(1, 'http', { httpOnly: true });
  for (const [url, headers] of [['/api/tickets/summary', {}], ['/api/prelaunch/status', {}], ['/', { 'x-operator-token': TOKEN }]]) {
    const r = await fakeCall(proxy, { method: 'GET', url, headers });
    assert.deepEqual([r.status, r.json?.error], [403, 'https_required_for_lan_auth'], url);
  }

  // 출처 주소 머리글: 손님이 보낸 X-Forwarded-For, X-Real-IP, Forwarded는 버리고 실제 접속 주소만 적는다
  let seen = null;
  const echo = http.createServer((req, res) => { seen = req.headers; req.resume(); res.end('ok'); });
  await new Promise((r) => echo.listen(0, '127.0.0.1', r));
  const front = http.createServer(bookingProxy(echo.address().port, 'http', { httpOnly: true }));
  await new Promise((r) => front.listen(0, '127.0.0.1', r));
  try {
    const r = await request(`http://127.0.0.1:${front.address().port}`, '/api/tickets/summary', {
      headers: { 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '6.6.6.6', forwarded: 'for=6.6.6.6', 'x-operator-token': TOKEN },
    });
    assert.equal(r.status, 200, '이 PC 안에서는 운영자 주소도 넘긴다');
    assert.match(seen['x-forwarded-for'], /^(::ffff:)?127\.0\.0\.1$/);
    assert.equal(seen['x-real-ip'], undefined);
    assert.equal(seen.forwarded, undefined);
    assert.equal(seen['x-forwarded-proto'], 'http');
  } finally {
    await new Promise((r) => front.close(r));
    await new Promise((r) => echo.close(r));
  }
});

test('GA7: 하위 서버가 응답 도중 끊기면 넘김 응답도 끊고, 손님이 먼저 끊으면 하위 요청도 끊으며, childJson은 끊긴 응답에서 멈추지 않는다', async () => {
  let upstreamClosed = null;
  const upstreamClosedP = new Promise((r) => { upstreamClosed = r; });
  const upstream = http.createServer((req, res) => {
    if (req.url === '/cut') {
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': '1000' });
      res.write('{"ok":true,');
      setTimeout(() => res.socket.destroy(), 20);
      return;
    }
    // /hang: 응답하지 않고 기다리다 손님 쪽이 끊으면 닫힘을 알린다
    req.socket.on('close', () => upstreamClosed(true));
  });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  const upPort = upstream.address().port;
  const front = http.createServer(bookingProxy(upPort, 'http', { httpOnly: true }));
  await new Promise((r) => front.listen(0, '127.0.0.1', r));
  const frontPort = front.address().port;
  try {
    // 잘린 응답은 끝난 응답으로 오지 않는다
    const outcome = await new Promise((resolve) => {
      const req = http.get({ host: '127.0.0.1', port: frontPort, path: '/cut' }, (res) => {
        res.on('data', () => {});
        res.on('end', () => resolve(res.complete ? 'complete' : 'incomplete'));
        res.on('error', () => resolve('error'));
        res.on('close', () => resolve(res.complete ? 'complete' : 'incomplete'));
      });
      req.on('error', () => resolve('error'));
    });
    assert.notEqual(outcome, 'complete');

    // 손님이 끊으면 하위 요청도 끊긴다
    const client = http.request({ host: '127.0.0.1', port: frontPort, path: '/hang', method: 'POST', headers: { 'content-type': 'application/json' } });
    client.on('error', () => {});
    client.write('{');
    await new Promise((r) => setTimeout(r, 50));
    client.destroy();
    const closed = await Promise.race([upstreamClosedP, new Promise((r) => setTimeout(() => r(false), 3000))]);
    assert.equal(closed, true, '하위 요청이 3초 안에 끊겼다');

    // childJson: 응답 도중 끊기면 거절(무한 대기 아님)
    await assert.rejects(
      Promise.race([childJson({ protocol: 'http', host: '127.0.0.1', port: upPort }, 'GET', '/cut'), new Promise((_, rej) => setTimeout(() => rej(new Error('hang')), 3000))]),
      (e) => e.message !== 'hang',
    );
  } finally {
    front.closeAllConnections?.();
    upstream.closeAllConnections?.();
    await new Promise((r) => front.close(r));
    await new Promise((r) => upstream.close(r));
  }
});

test('GA8 GA9 GA10: application/json만 받고, teamSize는 정수 2, 3, 4만 400 없이 받으며, 이름표의 제어문자를 지워 올바른 XML SVG를 낸다', async () => {
  const { ca, loop, status } = await startShared();
  const post = (body, ct = 'application/json') => request(loop, '/api/quick-room', { ca, method: 'POST', body, headers: { 'content-type': ct } });
  for (const ct of ['application/jsonp', 'application/json-patch+json', 'application/jsonx; charset=utf-8', 'application/json5', 'text/json']) {
    const r = await post({ app: 'nope' }, ct);
    assert.deepEqual([r.status, r.json.error], [415, 'unsupported_media_type'], ct);
  }
  for (const ct of ['application/json', 'Application/JSON ; charset=utf-8', ' application/json;charset=UTF-8']) {
    const r = await post({ app: 'nope' }, ct);
    assert.deepEqual([r.status, r.json.error], [400, 'unknown_app'], ct);
  }
  for (const teamSize of [[2], '2', { toString: null }, { valueOf: null, toString: null }, 2.5, 0, 5, -2, null, true, 1e21, '']) {
    const r = await post({ app: 'orbit04', teamSize });
    assert.deepEqual([r.status, r.json.error], [400, 'bad_team_size'], JSON.stringify(teamSize));
  }
  const ok = await post({ app: 'orbit04', teamSize: 3 });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.teamSize, 3);

  // GA10: label=%00 같은 제어문자가 와도 XML 1.0에 맞는 SVG
  const orbit = status.apps.find((a) => a.key === 'orbit');
  const XML_BAD = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/;
  // 이미 퍼센트로 적은 꼴로 보낸다(짝 없는 서로게이트 %ED%A0%80, U+FFFF %EF%BF%BF 포함)
  for (const label of ['%00', 'a%01b%1Fc', '%7F%EC%A0%84%0B', '%ED%A0%80x', '%EF%BF%BF', '%00%00%00']) {
    const r = await request(loop, `/api/qr?text=${encodeURIComponent(orbit.lanUrl)}&label=${label}`, { ca });
    assert.equal(r.status, 200, JSON.stringify(label));
    assert.doesNotMatch(r.text, XML_BAD, JSON.stringify(label));
    assert.equal(decodeSvg(r.text), orbit.lanUrl);
  }
  const svg = renderQrSvg('x', { label: 'a\u0000b\u0008c<\ud83d\ude00>' });
  assert.match(svg, /aria-label="abc&lt;\ud83d\ude00&gt;"/);
  assert.doesNotMatch(svg, XML_BAD);
});

test('CA5: 하위 앱이 닿지 않거나(시간 초과, 연결 거부, 인증서 불일치) 응답 꼴이 틀리면 500이나 undefined 주소 QR 대신 502 room_failed', async () => {
  const dir = tempDir('ca5');
  const [closedPort] = await freePorts(1);
  let stub = null;
  const launcher = createLauncherServer({
    host: '127.0.0.1', port: 0, httpOnly: true, ports: { team: 0, orbit: 0, booking: 0, rest: 0 }, ips: [LAN], dataDir: dir, memoryStores: true,
    childRequest: (...args) => stub(...args),
  });
  await launcher.listen();
  const base = `http://127.0.0.1:${launcher.port}`;
  const err = (msg, code) => Object.assign(new Error(msg), code ? { code } : {});
  try {
    const cases = [
      ['orbit04', () => Promise.reject(err('child_timeout'))],
      ['orbit04', () => Promise.reject(err('connect ECONNREFUSED', 'ECONNREFUSED'))],
      ['rest_trip', () => Promise.reject(err('child_cert_mismatch'))],
      // 실제 childJson으로 닫힌 포트를 불러 연결 거부를 낸다
      ['orbit04', (target, ...rest) => childJson({ ...target, port: closedPort }, ...rest)],
      ['orbit04', () => Promise.resolve({ status: 500, json: { ok: false } })],
      ['orbit04', () => Promise.resolve({ status: 201, json: { ok: true, id: 'O4AAAA', roles: ['power'] } })],
      ['orbit04', () => Promise.resolve({ status: 201, json: { ok: true, id: 'O4AAAA', roles: ['power'], links: { host: '/?h' } } })],
      ['orbit04', () => Promise.resolve({ status: 201, json: { ok: true, id: 'O4AAAA', roles: ['power', 'oxygen'], links: { host: '/?h', roles: { power: '/?p' } } } })],
      ['orbit04', () => Promise.resolve({ status: 201, json: { ok: true, id: 'O4AAAA', roles: ['power'], links: { host: '/?h', roles: { power: 5 } } } })],
      ['orbit04', () => Promise.resolve({ status: 201, json: { ok: true, id: 'O4AAAA', roles: [], links: { host: '/?h', roles: {} } } })],
      ['orbit04', () => Promise.resolve({ status: 201, json: { ok: true, id: 'O4AAAA', roles: ['toString'], links: { host: '/?h', roles: {} } } })],
      ['orbit04', () => Promise.resolve({ status: 201, json: { ok: true, roles: ['power'], links: { host: '/?h', roles: { power: '/?p' } } } })],
      ['rest_trip', () => Promise.resolve({ status: 201, json: { ok: true, id: 'RSAAAA', links: { host: '/?h', tv: '/?tv' } } })],
      ['rest_trip', () => Promise.resolve({ status: 201, json: { ok: true, id: 'RSAAAA', links: { host: '/?h', tv: '/?tv', seats: { 1: '/1', 2: '/2', 4: '/4' } } } })],
      ['rest_trip', () => Promise.resolve({ status: 201, json: { ok: true, id: 'RSAAAA', links: { host: '/?h', seats: { 1: '/1', 2: '/2', 3: '/3', 4: '/4' } } } })],
      ['rest_trip', () => Promise.resolve({ status: 201, json: { ok: true, id: 'RSAAAA', links: { host: '//evil', tv: '/tv', seats: { 1: '/1', 2: '/2', 3: '/3', 4: '/4' } } } })],
      ['rest_trip', () => Promise.resolve({ status: 201, json: null })],
    ];
    for (const [app, fn] of cases) {
      stub = fn;
      const r = await request(base, '/api/quick-room', { method: 'POST', body: { app } });
      assert.deepEqual([r.status, r.json?.error], [502, 'room_failed'], `${app} ${fn.toString().slice(0, 120)}`);
      assert.doesNotMatch(r.text, /undefined|<svg/);
    }
    // 꼴이 맞으면 그대로 연다
    stub = () => Promise.resolve({ status: 201, json: { ok: true, id: 'RSAAAA', links: { host: '/?h', tv: '/?tv', seats: { 1: '/1', 2: '/2', 3: '/3', 4: '/4' } } } });
    const good = await request(base, '/api/quick-room', { method: 'POST', body: { app: 'rest_trip' } });
    assert.equal(good.status, 201);
    assert.equal(good.json.entries.length, 5);
  } finally {
    await launcher.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA3 CA2 A1: 특정 공유기 주소로만 열면 127.0.0.1이 아니라 그 주소를 이 PC 주소로 알리고, 열지 않은 루프백은 받지 않는다', () => {
  const fixed = createLauncherServer({ host: '10.0.0.5', httpOnly: true, children: false, ips: ['192.168.0.9'], localIps: ['10.0.0.5'] });
  const a = fixed.addresses;
  assert.equal(a.publicHost, '10.0.0.5');
  assert.equal(a.loopbackHost, '10.0.0.5');
  assert.equal(a.innerHost, '10.0.0.5');
  assert.deepEqual(a.servedHosts, ['10.0.0.5']);
  const st = fixed.status();
  assert.equal(st.network.primaryLanIp, '10.0.0.5');
  assert.equal(st.readiness.checks.find((c) => c.id === 'lan_ip').ok, true);

  const wild = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, ips: [LAN], localIps: [LAN] });
  assert.deepEqual(wild.addresses.servedHosts.sort(), ['127.0.0.1', LAN, 'localhost'].sort());
  assert.equal(wild.addresses.loopbackHost, '127.0.0.1');
  // GA4: 이 PC에 없는 --ips 주소는 받아 주는 호스트에 넣지 않는다
  const gone = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, ips: [LAN], localIps: [] });
  assert.deepEqual(gone.addresses.servedHosts.sort(), ['127.0.0.1', 'localhost'].sort());
  assert.equal(gone.addresses.publicHost, '127.0.0.1');
  const v6 = createLauncherServer({ host: '::', httpOnly: true, children: false, ips: [LAN], localIps: [LAN] });
  assert.ok(v6.addresses.servedHosts.includes('[::1]'));
  // GA1: 127.0.0.2로 열면 닿지 않는 localhost는 받지 않고, localhost는 열기 전에는 이름 그대로 둔다(연 뒤 실제 주소로 맞춘다)
  for (const [host, served, loop] of [['127.0.0.2', ['127.0.0.2'], '127.0.0.2'], ['127.0.0.1', ['127.0.0.1', 'localhost'], '127.0.0.1'], ['::1', ['[::1]', 'localhost'], '::1'], ['localhost', ['localhost'], 'localhost']]) {
    const l = createLauncherServer({ host, httpOnly: true, children: false, ips: [LAN] });
    assert.deepEqual(l.addresses.servedHosts, served, host);
    assert.equal(l.addresses.loopbackHost, loop, host);
  }
});

test('GA4 GA5: --ips를 이 PC 주소와 대 보고 실제 주소를 1순위로 쓰며, 없는 주소만 남거나 루프백 전용이면 lan_ip 점검을 실패로 알린다', () => {
  const lanCheck = (l) => l.status().readiness.checks.find((c) => c.id === 'lan_ip');
  // 이 PC에 있는 10.0.0.5가 사설망 순서상 뒤여도 1순위
  const mixed = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, ips: ['192.168.0.9', '10.0.0.5'], localIps: ['10.0.0.5', '172.16.0.2'] });
  assert.equal(mixed.status().network.publicHost, '10.0.0.5');
  assert.equal(mixed.status().network.primaryLanIp, '10.0.0.5');
  assert.equal(mixed.lanIps[0], '10.0.0.5');
  // GA4: 이 PC에 없는 192.168.0.9는 목록, 알리는 주소, QR 허용 어디에도 넣지 않고 점검 글로만 알린다
  assert.deepEqual(mixed.lanIps, ['10.0.0.5']);
  assert.equal(mixed.addresses.servedHosts.includes('192.168.0.9'), false);
  assert.deepEqual([lanCheck(mixed).ok, lanCheck(mixed).label], [true, '공유기 주소 10.0.0.5 (이 PC에 없는 주소 192.168.0.9는 쓰지 않습니다)']);
  assert.deepEqual(lanCheck(mixed).unmatchedIps, ['192.168.0.9']);

  const absent = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, ips: ['192.168.0.9'], localIps: ['10.0.0.5'] });
  assert.deepEqual([lanCheck(absent).ok, lanCheck(absent).label], [false, '지정한 공유기 주소가 현재 PC 네트워크와 다릅니다']);
  assert.equal(absent.status().readiness.ready, false);
  assert.deepEqual([absent.lanIps, absent.addresses.publicHost, absent.status().network.primaryLanIp], [[], '127.0.0.1', null]);
  assert.equal(absent.addresses.servedHosts.includes('192.168.0.9'), false);

  const none = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, localIps: [] });
  assert.equal(lanCheck(none).ok, false);
  const auto = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, localIps: ['192.168.3.3'] });
  assert.deepEqual([lanCheck(auto).ok, auto.status().network.publicHost], [true, '192.168.3.3']);

  for (const host of ['127.0.0.1', 'localhost', '::1', '127.0.0.2']) {
    const l = createLauncherServer({ host, httpOnly: true, children: false, ips: [LAN], localIps: [LAN] });
    assert.deepEqual([lanCheck(l).ok, lanCheck(l).label], [false, '이 PC 전용으로 열려 다른 기기에서 들어올 수 없습니다'], host);
    assert.equal(l.status().readiness.ready, false, host);
  }
});

test('GA2 A2: 127.0.0.2나 ::1로 열면 그 주소가 인증서에 들어가 pinOnly 없이 일반 TLS 이름 대조를 통과한다', async () => {
  const dir = tempDir('ga2');
  try {
    for (const host of ['127.0.0.2', '::1']) {
      const l = createLauncherServer({ host, port: 0, children: false, ips: [LAN], dataDir: dir });
      const x509 = new X509Certificate(l.tls.cert);
      assert.ok(x509.checkIP(host), host);
      assert.ok(l.tls.sanIps.includes(host), host);
      const legacy = x509.toLegacyObject();
      assert.equal(tlsLib.checkServerIdentity(host, legacy), undefined, `${host} 이름 대조`);
      assert.ok(tlsLib.checkServerIdentity('127.0.0.3', legacy) instanceof Error, '없는 주소는 실패');
    }
    // 바이트 수준: ::1은 16바이트, IPv4는 4바이트 iPAddress
    const c = ensureLanCert({ persist: false, ips: [LAN], extraIps: ['127.0.0.2', 'fe80::a:b'] });
    const x = new X509Certificate(c.cert);
    assert.ok(x.checkIP('::1') && x.checkIP('fe80::a:b') && x.checkIP('127.0.0.2') && x.checkIP(LAN) && x.checkIP('127.0.0.1'));
    // 실제 HTTPS 접속(열 수 있는 PC에서): 일반 검증으로 통과
    for (const host of ['127.0.0.2', '::1']) {
      if (!(await canBind(0, host))) { t_diag(`${host}에 열 수 없는 PC`); continue; }
      const l = createLauncherServer({ host, port: 0, children: false, ips: [LAN], dataDir: dir });
      await l.listen();
      try {
        const r = await request(`https://${host.includes(':') ? `[${host}]` : host}:${l.port}`, '/api/status', { ca: l.tls.cert });
        assert.equal(r.status, 200, host);
        assert.equal(r.json.launcher.loopbackUrl, `https://${host.includes(':') ? `[${host}]` : host}:${l.port}/`);
      } finally { await l.close(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
function t_diag(msg) { process.stdout.write(`# ${msg}\n`); }

test('CA4: 인증서 SAN이 필요한 주소를 모두 담고 있으면 가상 어댑터가 하나 사라져도 다시 만들지 않는다', () => {
  const dir = tempDir('ca4');
  try {
    const a = ensureLanCert({ dataDir: dir, ips: ['192.168.0.23', '10.1.2.3', '172.20.0.1'] });
    const b = ensureLanCert({ dataDir: dir, ips: ['192.168.0.23', '10.1.2.3'] });
    assert.deepEqual([b.reused, b.certFingerprintSha256], [true, a.certFingerprintSha256]);
    const x = new X509Certificate(a.cert);
    assert.equal(renewReason(x, { requiredIps: ['192.168.0.23'] }), null);
    assert.equal(renewReason(x, { requiredIps: ['192.168.0.23', '10.9.9.9'] }), 'san_changed');
    assert.equal(renewReason(x, { requiredIps: [], extraIps: ['127.0.0.2'] }), 'san_changed');
    const c = ensureLanCert({ dataDir: dir, ips: ['192.168.0.23', '10.9.9.9'] });
    assert.deepEqual([c.reused, c.renewReason], [false, 'san_changed']);
    // GA3: ::1이 없던 옛 인증서는 한 번 새로 만든다
    const oldPair = generateLanCert({ commonName: 'old-lan', days: 30, dnsNames: ['localhost'], ipAddresses: ['127.0.0.1', '192.168.0.23'] });
    const old = new X509Certificate(oldPair.cert);
    assert.equal(old.checkIP('::1'), undefined, '옛 인증서에는 ::1이 없다');
    assert.equal(renewReason(old, { requiredIps: ['127.0.0.1', '::1'] }), 'san_changed');
    assert.equal(renewReason(old, { requiredIps: [] }), 'san_changed', '::1은 늘 필요한 주소다');
    // 디스크에 옛 짝을 두면 ensureLanCert가 ::1을 담아 다시 만든다
    fsMod.writeFileSync(path.join(dir, 'lan-cert.pem'), oldPair.cert);
    fsMod.writeFileSync(path.join(dir, 'lan-key.pem'), oldPair.key);
    const renewed = ensureLanCert({ dataDir: dir, ips: ['192.168.0.23'] });
    assert.deepEqual([renewed.reused, renewed.renewReason], [false, 'san_changed']);
    assert.ok(renewed.sanIps.includes('::1'));
    const fresh = new X509Certificate(ensureLanCert({ persist: false, ips: [] }).cert);
    assert.equal(renewReason(fresh, { requiredIps: ['127.0.0.1', '::1'] }), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA6: 인증서 저장은 임시 파일에 다 쓴 뒤 바꿔 끼우고, 인증서를 끼우지 못하면 키를 되돌리고 오류를 알리며 다시 저장할 수 있다', async () => {
  const dir = tempDir('atomic');
  const certFile = path.join(dir, 'lan-cert.pem');
  const keyFile = path.join(dir, 'lan-key.pem');
  const pairOk = () => new X509Certificate(readFileSync(certFile, 'utf8')).checkPrivateKey(createPrivateKey(readFileSync(keyFile, 'utf8')));
  try {
    ensureLanCert({ dataDir: dir, ips: ['192.168.9.1'] });
    const before = [readFileSync(certFile, 'utf8'), readFileSync(keyFile, 'utf8')];
    assert.equal(pairOk(), true);
    for (const failOn of [certFile, keyFile]) {
      let fail = true;
      // 임시 파일을 제자리에 끼우는 순간만 실패시킨다(되돌리기는 막지 않는다)
      const fakeFs = { renameSync: (from, to) => { if (fail && to === failOn && from.endsWith('.tmp')) throw Object.assign(new Error('읽기 전용'), { code: 'EPERM' }); return fsMod.renameSync(from, to); } };
      const n = ensureLanCert({ dataDir: dir, ips: ['192.168.9.2'], deferWrite: true, fs: fakeFs });
      assert.equal(n.pending, true);
      assert.throws(() => n.commit(), (e) => e.code === 'EPERM', path.basename(failOn));
      assert.deepEqual([readFileSync(certFile, 'utf8'), readFileSync(keyFile, 'utf8')], before, `${path.basename(failOn)} 실패: 이전 짝 그대로`);
      assert.equal(pairOk(), true);
      assert.deepEqual(readdirSync(dir).sort(), ['lan-cert.pem', 'lan-key.pem'], '임시 파일과 백업이 남지 않는다');
      assert.equal(n.pending, true, '실패한 저장은 남겨 둔다');
      fail = false;
      assert.equal(n.commit(), true, '다시 부르면 저장된다');
      assert.equal(n.pending, false);
      assert.equal(readFileSync(keyFile, 'utf8'), n.key);
      assert.equal(new X509Certificate(readFileSync(certFile, 'utf8')).fingerprint256, n.certFingerprintSha256);
      assert.equal(pairOk(), true);
      // 다음 회차를 위해 처음 짝으로 되돌린다
      fsMod.writeFileSync(certFile, before[0]);
      fsMod.writeFileSync(keyFile, before[1]);
    }

    // 런처: 실제로 읽기 전용 인증서 파일(Windows는 바꿔 끼우기가 막힌다)이면 이전 짝을 두고 상태로 알린다
    if (process.platform === 'win32') {
      chmodSync(certFile, 0o444);
      const l = createLauncherServer({ host: '127.0.0.1', port: 0, children: false, ips: ['192.168.9.3'], dataDir: dir });
      try {
        const st = await l.listen();
        assert.equal(st.tls.saved, false);
        assert.match(st.tls.saveError, /인증서를 저장하지 못했습니다/);
        assert.deepEqual([readFileSync(certFile, 'utf8'), readFileSync(keyFile, 'utf8')], before);
        assert.equal(pairOk(), true);
      } finally { await l.close(); chmodSync(certFile, 0o644); }
    }
    // 저장이 되면 saved: true
    const ok = createLauncherServer({ host: '127.0.0.1', port: 0, children: false, ips: ['192.168.9.4'], dataDir: dir });
    try {
      const st = await ok.listen();
      assert.deepEqual([st.tls.saved, st.tls.saveError], [true, null]);
      assert.equal(pairOk(), true);
    } finally { await ok.close(); }
  } finally {
    try { chmodSync(certFile, 0o644); } catch { /* 없음 */ }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('r3 GA4: 전체로 열 때 --ips 가운데 이 PC에 없는 주소는 /api/qr에서 400으로 거부하고, 이 PC에 있는 주소만 받는다', async () => {
  const l = createLauncherServer({ host: '0.0.0.0', port: 0, httpOnly: true, children: false, ips: ['10.0.0.5', '192.168.0.9'], localIps: ['10.0.0.5'] });
  await l.listen();
  try {
    const base = `http://127.0.0.1:${l.port}`;
    const st = (await request(base, '/api/status')).json;
    assert.deepEqual([st.network.lanIps, st.network.publicHost, st.network.primaryLanIp], [['10.0.0.5'], '10.0.0.5', '10.0.0.5']);
    assert.equal(st.readiness.checks.find((c) => c.id === 'lan_ip').ok, true);
    const qr = (h) => request(base, `/api/qr?text=${encodeURIComponent(`http://${h}:${l.port}/`)}`);
    const bad = await qr('192.168.0.9');
    assert.deepEqual([bad.status, bad.json.error], [400, 'qr_not_allowed']);
    const good = await qr('10.0.0.5');
    assert.equal(good.status, 200);
    assert.equal(decodeSvg(good.text), `http://10.0.0.5:${l.port}/`);
  } finally { await l.close(); }

  // 이 PC에 없는 주소만 주면 알리는 주소에 넣지 않고 준비 안 됨으로 알린다
  const only = createLauncherServer({ host: '0.0.0.0', httpOnly: true, children: false, ips: ['192.168.0.9'], localIps: ['10.0.0.5'] });
  const st = only.status();
  assert.deepEqual([st.network.lanIps, st.network.publicHost], [[], '127.0.0.1']);
  assert.equal(st.readiness.ready, false);
  assert.equal(st.readiness.checks.find((c) => c.id === 'lan_ip').ok, false);
  assert.equal(only.addresses.servedHosts.includes('192.168.0.9'), false);
  assert.equal(only.allowedQrUrl('http://192.168.0.9:4170/'), null);
});

test('r3 GA1: localhost로 열면 Node가 실제로 연 루프백 주소로 이 PC 주소를 맞추고, 127.0.0.2로 열면 localhost를 받지 않는다', async (t) => {
  const l = createLauncherServer({ host: 'localhost', port: 0, httpOnly: true, children: false });
  await l.listen();
  try {
    const actual = l.server.address().address;
    assert.ok(actual === '::1' || actual === '127.0.0.1', actual);
    const a = l.addresses;
    assert.equal(a.loopbackHost, actual);
    const u = actual.includes(':') ? `[${actual}]` : actual;
    assert.deepEqual(a.servedHosts.sort(), ['localhost', u].sort(), '열지 않은 다른 루프백 주소는 받지 않는다');
    const st = l.status();
    assert.equal(st.launcher.loopbackUrl, `http://${u}:${l.port}/`);
    // 알린 이 PC 주소로 실제로 닿는다(ECONNREFUSED 없음)
    const r = await request(st.launcher.loopbackUrl, '/api/status');
    assert.equal(r.status, 200);
  } finally { await l.close(); }

  if (!(await canBind(0, '127.0.0.2'))) { t.diagnostic('127.0.0.2에 열 수 없는 PC라 실제 접속은 건너뜀'); }
  const two = createLauncherServer({ host: '127.0.0.2', port: 0, httpOnly: true, children: false });
  assert.deepEqual(two.addresses.servedHosts, ['127.0.0.2']);
  if (await canBind(0, '127.0.0.2')) {
    await two.listen();
    try {
      assert.equal(two.allowedQrUrl(`http://localhost:${two.port}/`), null);
      assert.equal(two.allowedQrUrl(`http://127.0.0.2:${two.port}/`), `http://127.0.0.2:${two.port}/`);
    } finally { await two.close(); }
  }
});

test('r3 GA2: 인증서를 끼우지 못하고 이전 키 되돌리기까지 실패하면 하나뿐인 이전 키 백업을 지우지 않고 그 자리를 알린다', () => {
  const dir = tempDir('keep-bak');
  const keyFile = path.join(dir, 'lan-key.pem');
  try {
    ensureLanCert({ dataDir: dir, ips: ['192.168.9.1'] });
    const oldKey = readFileSync(keyFile, 'utf8');
    const fakeFs = {
      renameSync: (from, to) => {
        if (from.endsWith('.tmp') && to.endsWith('lan-cert.pem')) throw Object.assign(new Error('읽기 전용'), { code: 'EPERM' });
        if (from.endsWith('.bak')) throw Object.assign(new Error('잠김'), { code: 'EBUSY' });
        return fsMod.renameSync(from, to);
      },
    };
    const n = ensureLanCert({ dataDir: dir, ips: ['192.168.9.2'], deferWrite: true, fs: fakeFs });
    let err = null;
    try { n.commit(); } catch (e) { err = e; }
    assert.ok(err, '오류를 던진다');
    assert.equal(err.code, 'EPERM');
    assert.equal(err.restoreError?.code, 'EBUSY');
    assert.equal(typeof err.backupKeyPath, 'string');
    assert.ok(existsSync(err.backupKeyPath), '이전 키 백업이 남는다');
    assert.equal(readFileSync(err.backupKeyPath, 'utf8'), oldKey);
    assert.equal(readdirSync(dir).some((f) => f.endsWith('.tmp')), false, '임시 파일은 지운다');

    // 되돌리기가 되면 백업은 지우고 backupKeyPath도 없다
    fsMod.rmSync(err.backupKeyPath);
    const okFs = { renameSync: (from, to) => { if (from.endsWith('.tmp') && to.endsWith('lan-cert.pem')) throw Object.assign(new Error('읽기 전용'), { code: 'EPERM' }); return fsMod.renameSync(from, to); } };
    fsMod.writeFileSync(keyFile, oldKey);
    const m = ensureLanCert({ dataDir: dir, ips: ['192.168.9.3'], deferWrite: true, fs: okFs });
    let err2 = null;
    try { m.commit(); } catch (e) { err2 = e; }
    assert.equal(err2?.backupKeyPath, undefined);
    assert.equal(readdirSync(dir).some((f) => f.endsWith('.bak')), false);
    assert.equal(readFileSync(keyFile, 'utf8'), oldKey);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
