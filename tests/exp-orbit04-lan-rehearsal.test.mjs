// 궤도 04 · 8대(2존 × 4인) LAN HTTPS/WSS 리허설 도구 시험.
// 실행: node --test tests/exp-orbit04-lan-rehearsal.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import {
  generateLanCert, runLanRehearsal, detectLanIPv4, sanIpsOf, EMERGENCY_LIMIT_MS,
  pickConnectHost, measurementScopeOf, httpsJson, SINGLE_HOST_NOTE,
} from '../experiences/exp-orbit04/lan-rehearsal.mjs';
import { generateSelfSignedPure } from '../experiences/exp-orbit04/verify-tls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = path.join(ROOT, 'experiences', 'exp-orbit04', 'lan-rehearsal.mjs');

test('generateLanCert: 사설 LAN IPv4가 SAN iPAddress에 정확히 들어가고 유효하다', () => {
  const cert = generateLanCert({ ips: ['192.168.0.42', '10.0.1.7', '192.168.0.42'] });
  const x509 = new X509Certificate(cert.cert);
  assert.deepEqual(cert.sanIps, ['127.0.0.1', '192.168.0.42', '10.0.1.7']);
  assert.deepEqual(sanIpsOf(x509), ['127.0.0.1', '192.168.0.42', '10.0.1.7']);
  assert.match(x509.subjectAltName, /DNS:localhost/);
  for (const ip of cert.sanIps) assert.equal(x509.checkIP(ip), ip);
  assert.equal(x509.checkIP('192.168.0.43'), undefined);
  assert.equal(x509.verify(x509.publicKey), true, '자체 서명 서명 검증');
  assert.ok(Date.parse(x509.validFrom) <= Date.now() && Date.now() < Date.parse(x509.validTo));
  assert.equal(cert.certFingerprintSha256, x509.fingerprint256);
  assert.match(cert.certFingerprintSha256, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.throws(() => generateLanCert({ ips: ['192.168.0.256'] }), TypeError);
  assert.throws(() => generateLanCert({ ips: ['fe80::1'] }), TypeError);
});

test('generateLanCert: ips를 빼면 이 PC의 LAN IPv4(루프백 제외)를 모두 넣는다', () => {
  const fake = { lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }], eth0: [{ family: 'IPv4', internal: false, address: '192.168.1.5' }, { family: 'IPv6', internal: false, address: 'fe80::1' }], wlan: [{ family: 4, internal: false, address: '10.0.0.9' }] };
  assert.deepEqual(detectLanIPv4(fake), ['192.168.1.5', '10.0.0.9']);
  const cert = generateLanCert();
  assert.deepEqual(cert.sanIps, ['127.0.0.1', ...detectLanIPv4()]);
});

test('verify-tls 기본 인증서는 예전과 같은 SAN(DNS:localhost, IP:127.0.0.1)', () => {
  const x509 = new X509Certificate(generateSelfSignedPure().cert);
  assert.equal(x509.subjectAltName, 'DNS:localhost, IP Address:127.0.0.1');
});

test('runLanRehearsal: 8대 동시 WSS · 1대 단절 복구 · 예비 세트 · 즉시 중단 200ms · 미신뢰 거부', async () => {
  const r = await runLanRehearsal({ ips: ['192.168.0.42'] });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.ok, true, JSON.stringify(r.checks));
  assert.equal(r.totalPlayers, 8);
  assert.equal(r.zones, 2);
  assert.equal(r.totalConnections, 10);
  assert.ok(r.sanIps.includes('192.168.0.42') && r.sanIps.includes('127.0.0.1'));
  assert.match(r.certFingerprintSha256, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);

  assert.equal(r.checks.allPlayersJoined.players, 8);
  assert.deepEqual(r.checks.allPlayersJoined.roles, ['power', 'oxygen', 'orbit', 'comms']);
  assert.ok(r.checks.allPlayersJoined.isolation.every((p) => p.ok));
  assert.equal(r.checks.hostsJoined.hosts, 2);

  assert.equal(r.checks.reconnect.ok, true);
  assert.equal(r.checks.reconnect.missedHintRecovered, true);
  assert.equal(typeof r.reconnectMs, 'number');

  assert.equal(r.checks.backupSetAndHint.playersReached, 4);

  assert.equal(r.checks.emergencyStop.reached, 8);
  assert.equal(r.checks.emergencyStop.limitMs, EMERGENCY_LIMIT_MS);
  assert.ok(r.checks.emergencyStop.rawMaxMs <= 200, `${r.checks.emergencyStop.rawMaxMs}ms`);
  assert.equal(r.emergencyStopMaxMs, r.checks.emergencyStop.maxMs);
  assert.deepEqual(new Set(r.checks.emergencyStop.arrivals.map((a) => a.zone)), new Set([1, 2]));

  assert.equal(r.checks.untrustedRejected.ok, true);
  assert.equal(r.checks.certSan.ok, true);
  assert.equal(r.checks.httpsPage.ok, true);
  assert.equal(typeof r.totalMs, 'number');
  // GA5: 단일 PC 루프백 결과를 실기 통과로 오인하지 않게 측정 범위를 적는다
  assert.equal(r.connectHost, '127.0.0.1');
  assert.equal(r.measurementScope, 'single_host_loopback');
  assert.equal(r.deviceVerified, false);
  // GA7: 시뮬레이션 통과와 실기 관문을 맨 위에서 나눠 적는다
  assert.deepEqual(Object.keys(r).slice(0, 5), ['simulationOk', 'hardwareGatePassed', 'deviceVerified', 'requireHardware', 'ok']);
  assert.equal(r.simulationOk, true);
  assert.equal(r.hardwareGatePassed, false, '단일 PC 시뮬레이션은 실기 관문을 통과하지 않는다');
  assert.equal(r.requireHardware, false);
  assert.equal(r.blockedReason, undefined);
  assert.equal(r.note, '단일 PC 자체 연결 시뮬레이션 결과이며, 실제 Quest 3 실기 8대 무선 LAN 리허설을 대체하지 않습니다.');
});

test('GA5 · A2: 0.0.0.0이면 루프백이 아니라 이 PC의 실제 LAN IPv4 어댑터로 붙는다', () => {
  assert.equal(pickConnectHost('127.0.0.1', ['192.168.0.42'], ['192.168.0.42']), '127.0.0.1');
  assert.equal(pickConnectHost('192.168.0.42', [], []), '192.168.0.42');
  assert.equal(pickConnectHost('0.0.0.0', ['192.168.0.42', '10.0.0.9'], ['10.0.0.9', '192.168.0.42']), '192.168.0.42');
  assert.equal(pickConnectHost('0.0.0.0', ['203.0.113.9', '10.0.0.9'], ['10.0.0.9']), '10.0.0.9', '이 PC에 없는 --ips 주소는 건너뛴다');
  assert.equal(pickConnectHost('0.0.0.0', [], []), '127.0.0.1', 'LAN 어댑터가 없으면 루프백');
  assert.equal(pickConnectHost('0.0.0.0', ['203.0.113.9'], []), '127.0.0.1');
  assert.equal(measurementScopeOf('127.0.0.1'), 'single_host_loopback');
  assert.equal(measurementScopeOf('localhost'), 'single_host_loopback');
  assert.equal(measurementScopeOf('192.168.0.42'), 'single_host_lan_adapter');
  assert.match(SINGLE_HOST_NOTE, /실기 8대 무선 LAN 리허설을 대체하지 않습니다/);
});

test('GA5: 이 PC에 LAN IPv4가 있으면 0.0.0.0 리허설이 그 어댑터(IP SAN · SNI 없음)로 HTTPS + 10개 WSS를 통과한다', { skip: detectLanIPv4().length === 0 && '이 PC에 LAN IPv4 어댑터가 없음' }, async () => {
  const r = await runLanRehearsal({ host: '0.0.0.0' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.connectHost, detectLanIPv4()[0]);
  assert.equal(r.measurementScope, 'single_host_lan_adapter');
  assert.equal(r.deviceVerified, false);
  assert.ok(r.sanIps.includes(r.connectHost));
  assert.equal(r.ok, true, JSON.stringify(r.checks));
  assert.equal(r.checks.allPlayersJoined.players, 8);
  assert.equal(r.checks.hostsJoined.hosts, 2);
});

test('GA6: httpsJson은 응답이 멈추면 timeoutMs 안에, 응답이 중간에 끊기면 바로 실패한다', async () => {
  const tls = generateLanCert({ ips: [] });
  const sockets = new Set();
  const server = https.createServer({ key: tls.key, cert: tls.cert }, (req, res) => {
    if (req.url === '/hang') return; // 응답하지 않는다
    if (req.url === '/abort') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '100' });
      res.write('{"partial":');
      setTimeout(() => res.socket.destroy(), 20);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `https://127.0.0.1:${server.address().port}`;
  try {
    const ok = await httpsJson('GET', `${base}/`, null, tls.cert);
    assert.deepEqual(ok.json, { ok: true });
    const t0 = Date.now();
    await assert.rejects(httpsJson('GET', `${base}/hang`, null, tls.cert, { timeoutMs: 150 }), (e) => e.code === 'ETIMEDOUT');
    assert.ok(Date.now() - t0 < 2000, '기본 5초를 기다리지 않고 지정한 시간에 끝난다');
    await assert.rejects(httpsJson('GET', `${base}/abort`, null, tls.cert, { timeoutMs: 2000 }), /끊겼|aborted|socket hang up|ECONNRESET/i);
  } finally {
    for (const s of sockets) s.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('CLI: --json-out으로 성적표를 저장하고 성공하면 종료 코드 0', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'orbit04-lan-'));
  try {
    const out = path.join(dir, 'nested', 'result.json');
    const { code, stdout } = await new Promise((resolve) => {
      execFile(process.execPath, [TOOL, '--json-out', out, '--ips', '10.0.1.7'], { timeout: 60_000 }, (err, so) => resolve({ code: err ? err.code : 0, stdout: so }));
    });
    assert.equal(code, 0, stdout);
    const saved = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(saved.ok, true);
    assert.equal(saved.totalPlayers, 8);
    assert.ok(saved.sanIps.includes('10.0.1.7'));
    assert.equal(saved.measurementScope, 'single_host_loopback');
    assert.equal(saved.deviceVerified, false);
    assert.equal(saved.simulationOk, true);
    assert.equal(saved.hardwareGatePassed, false);
    assert.deepEqual(JSON.parse(stdout).sanIps, saved.sanIps);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA7: --require-hardware면 시뮬레이션이 통과해도 실기 증빙이 없어 ok: false · 종료 코드 1', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'orbit04-lan-hw-'));
  try {
    const out = path.join(dir, 'result.json');
    const { code, stdout } = await new Promise((resolve) => {
      execFile(process.execPath, [TOOL, '--require-hardware', '--json-out', out, '--ips', '10.0.1.7'], { timeout: 60_000 }, (err, so) => resolve({ code: err ? err.code : 0, stdout: so }));
    });
    assert.equal(code, 1, stdout);
    const saved = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(saved.simulationOk, true, JSON.stringify(saved.checks));
    assert.equal(saved.hardwareGatePassed, false);
    assert.equal(saved.deviceVerified, false);
    assert.equal(saved.requireHardware, true);
    assert.equal(saved.ok, false);
    assert.equal(saved.blockedReason, 'hardware_evidence_missing');
    assert.match(saved.hardwareGateNote, /증빙이 없어/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // 함수로 불러도 같다
  const r = await runLanRehearsal({ ips: ['192.168.0.42'], requireHardware: true });
  assert.deepEqual([r.simulationOk, r.hardwareGatePassed, r.ok], [true, false, false]);
});
