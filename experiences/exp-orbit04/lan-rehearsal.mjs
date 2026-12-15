// 궤도 04 · Quest 3 8대(2존 × 4인) LAN HTTPS/WSS 현장 리허설 자동화.
// 이 PC의 LAN IPv4 전부(+127.0.0.1, DNS:localhost)를 SAN에 넣은 자체 서명 인증서를 Node만으로 만들고,
// 실제 궤도 04 서버를 띄워 2존 × 4명 + 존별 진행자 = 10개 WSS 연결로 현장 시나리오를 돌려 성적표 JSON을 낸다.
//
// 실행: node experiences/exp-orbit04/lan-rehearsal.mjs [--host 127.0.0.1] [--ips 192.168.0.42,10.0.1.7] [--json-out 결과.json] [--require-hardware]
//   성적표 맨 위의 simulationOk는 이 PC 안 시뮬레이션 통과 여부, hardwareGatePassed · deviceVerified는 Quest 3 실기 관문이다.
//   이 도구는 실기 기기를 확인하지 못하므로 hardwareGatePassed · deviceVerified는 언제나 false다.
//   --require-hardware: 실기 관문으로 쓸 때. 실기 리허설 증빙이 없으므로 ok: false, 종료 코드 1로 막는다.
//   --host: 서버를 띄우고 손님 기기가 붙을 주소(실기 리허설은 이 PC의 LAN IP나 0.0.0.0)
//   --ips:  SAN에 넣을 LAN IPv4(빼면 os.networkInterfaces()에서 internal이 아닌 IPv4를 모두)

import { X509Certificate } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createOrbitServer } from './server.mjs';
import { connectWsClient } from './src/ws-minimal.mjs';
import { ROLE_SETS, ROLE_INFO, YUNSEUL } from './src/orbit-room.mjs';
import { generateSelfSignedPure, ipv4Bytes } from './verify-tls.mjs';

export const EMERGENCY_LIMIT_MS = 200;

/** 이 PC의 LAN IPv4(루프백 제외) 목록 */
export function detectLanIPv4(interfaces = os.networkInterfaces()) {
  const out = [];
  for (const list of Object.values(interfaces)) {
    for (const a of list || []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (v4 && !a.internal && !out.includes(a.address)) out.push(a.address);
    }
  }
  return out;
}

/** X509Certificate.subjectAltName 문자열에서 IP 항목만 뽑는다 */
export function sanIpsOf(x509) {
  return String(x509.subjectAltName || '').split(/,\s*/).filter((s) => s.startsWith('IP Address:')).map((s) => s.slice('IP Address:'.length));
}

/**
 * LAN IPv4 SAN 자체 서명 인증서. 127.0.0.1은 언제나 넣고, ips(없으면 이 PC의 LAN IPv4 전부)를 중복 없이 더한다.
 * @returns {{ key: string, cert: string, source: string, sanIps: string[], certFingerprintSha256: string, subjectAltName: string }}
 */
export function generateLanCert({ ips, days = 2 } = {}) {
  const wanted = ['127.0.0.1', ...(ips ?? detectLanIPv4())];
  const sanIps = [];
  for (const ip of wanted) {
    ipv4Bytes(ip); // 형식 검사(틀리면 TypeError)
    if (!sanIps.includes(ip)) sanIps.push(ip);
  }
  const made = generateSelfSignedPure({ commonName: 'orbit04-lan', days, dnsNames: ['localhost'], ipAddresses: sanIps });
  const x509 = new X509Certificate(made.cert);
  return { ...made, source: 'pure-der-lan', sanIps, certFingerprintSha256: x509.fingerprint256, subjectAltName: x509.subjectAltName };
}

export const HTTPS_TIMEOUT_MS = 5000;

/** HTTPS JSON 요청. 응답이 멈추거나(timeoutMs) 중간에 끊기면(aborted · error) 매달리지 않고 실패로 끝낸다. */
export function httpsJson(method, url, body, ca, { timeoutMs = HTTPS_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    let settled = false;
    const fail = (error) => { if (settled) return; settled = true; reject(error); };
    const req = https.request({
      method, host: u.hostname, port: u.port, path: u.pathname + u.search, ca, rejectUnauthorized: true,
      servername: net.isIP(u.hostname) ? undefined : u.hostname, // IP 주소로 붙을 때는 SNI를 보내지 않는다(IP SAN으로 검증)
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {},
    }, (res) => {
      const chunks = [];
      const protocol = res.socket?.getProtocol?.();
      res.on('data', (c) => chunks.push(c));
      res.on('aborted', () => fail(new Error(`${method} ${u.pathname} 응답이 중간에 끊겼습니다.`)));
      res.on('error', fail);
      res.on('end', () => {
        if (settled) return;
        settled = true;
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch { /* HTML */ }
        resolve({ status: res.statusCode, json, text, protocol });
      });
    });
    req.setTimeout(timeoutMs, () => {
      const error = new Error(`${method} ${u.pathname} 응답이 ${timeoutMs}ms 안에 오지 않았습니다.`);
      error.code = 'ETIMEDOUT';
      fail(error);
      req.destroy(error);
    });
    req.on('error', fail);
    req.end(data);
  });
}

export const HARDWARE_GATE_NOTE = 'Quest 3 실기 8대 무선 LAN 리허설 증빙이 없어 실기 관문을 통과로 보지 않습니다. 이 성적표는 단일 PC 시뮬레이션 결과입니다.';

export const SINGLE_HOST_NOTE = '단일 PC 자체 연결 시뮬레이션 결과이며, 실제 Quest 3 실기 8대 무선 LAN 리허설을 대체하지 않습니다.';

/**
 * 0.0.0.0으로 띄우면 루프백이 아니라 이 PC의 실제 LAN IPv4 어댑터로 붙어 IP SAN 경로를 검증한다.
 * lanIps 중 이 PC에 실제로 있는 첫 주소를 고르고(--ips로 준 가상 주소는 붙을 수 없으므로 건너뛴다), 없으면 127.0.0.1.
 */
export function pickConnectHost(host, lanIps, local = detectLanIPv4()) {
  if (host !== '0.0.0.0') return host;
  const real = (lanIps || []).find((ip) => local.includes(ip));
  return real ?? '127.0.0.1';
}

const isLoopback = (h) => h === 'localhost' || h === '::1' || /^127\./.test(h);
export const measurementScopeOf = (connectHost) => (isLoopback(connectHost) ? 'single_host_loopback' : 'single_host_lan_adapter');

const round1 = (v) => Math.round(v * 10) / 10;
const lastState = (c) => { for (let i = c.inbox.length - 1; i >= 0; i--) if (c.inbox[i].msg?.type === 'state') return c.inbox[i].msg.view; return null; };
const sendHostAction = async (hostConn, action) => {
  const since = hostConn.inbox.length;
  const id = `r${Math.random().toString(36).slice(2, 10)}`;
  hostConn.json({ type: 'action', id, action });
  const r = await hostConn.waitFor((m) => m.type === 'result' && m.id === id, { since, timeoutMs: 3000 });
  return r.msg;
};

/**
 * @param {{ host?: string, ips?: string[], playersPerZone?: number, zones?: number, requireHardware?: boolean }} opts
 *   requireHardware가 true면 ok는 실기 관문까지 통과해야 true다(이 도구에서는 언제나 false).
 */
export async function runLanRehearsal({ host = '127.0.0.1', ips, playersPerZone = 4, zones = 2, requireHardware = false } = {}) {
  if (!ROLE_SETS[playersPerZone]) throw new RangeError('playersPerZone은 2, 3, 4만 됩니다');
  if (!Number.isInteger(zones) || zones < 1 || zones > 8) throw new RangeError('zones는 1~8 정수');
  const t0 = performance.now();
  const lanIps = ips ?? detectLanIPv4();
  const connectHost = pickConnectHost(host, lanIps);
  const tls = generateLanCert({ ips: host === '0.0.0.0' || host === '127.0.0.1' ? lanIps : [...lanIps, host] });
  const x509 = new X509Certificate(tls.cert);
  const out = {
    // 시뮬레이션 통과와 실기 관문을 맨 위에서 나눠 적는다(단일 PC 결과를 실기 통과로 오인하지 않게).
    simulationOk: false,
    hardwareGatePassed: false,
    deviceVerified: false,
    requireHardware: Boolean(requireHardware),
    ok: false,
    hardwareGateNote: HARDWARE_GATE_NOTE,
    totalPlayers: zones * playersPerZone,
    zones,
    playersPerZone,
    totalConnections: zones * (playersPerZone + 1),
    host,
    connectHost,
    measurementScope: measurementScopeOf(connectHost),
    note: SINGLE_HOST_NOTE,
    sanIps: sanIpsOf(x509),
    certFingerprintSha256: tls.certFingerprintSha256,
    reconnectMs: null,
    emergencyStopMaxMs: null,
    checks: {},
  };
  const app = createOrbitServer({ tls, dataFile: null });
  const live = new Set();
  const track = (c) => { live.add(c); return c; };
  try {
    // 0. 인증서: 요청한 LAN IP가 모두 SAN에 있고, 각 IP로 접속했을 때 신원 검증이 통과하는가
    const expectIps = tls.sanIps;
    out.checks.certSan = {
      ok: expectIps.every((ip) => out.sanIps.includes(ip) && x509.checkIP(ip) === ip) && x509.checkHost('localhost') === 'localhost'
        && Date.parse(x509.validTo) > Date.now() && x509.verify(x509.publicKey),
      sanIps: out.sanIps, lanIps: expectIps.filter((ip) => ip !== '127.0.0.1'), validTo: x509.validTo,
    };

    const { url: rawUrl, port } = await app.listen(0, host);
    const base = `https://${connectHost}:${port}`;
    const wsBase = `wss://${connectHost}:${port}/ws`;
    void rawUrl;
    const page = await httpsJson('GET', `${base}/`, null, tls.cert);
    out.checks.httpsPage = { ok: page.status === 200, status: page.status, tlsProtocol: page.protocol };

    // 존(방) 만들기
    const zoneList = [];
    for (let z = 0; z < zones; z++) {
      const made = await httpsJson('POST', `${base}/api/rooms`, { teamSize: playersPerZone }, tls.cert);
      if (made.status !== 201) throw new Error(`존 ${z + 1} 방 만들기 실패: ${made.status}`);
      zoneList.push({ zone: z + 1, id: made.json.id, hostKey: made.json.hostKey, roles: made.json.roles, players: {}, hostConn: null });
    }

    // 1. 8명 동시 WSS 입장 + 역할별 분리 화면
    const joinAt = performance.now();
    await Promise.all(zoneList.flatMap((zn) => zn.roles.map(async (role) => {
      const c = track(await connectWsClient(`${wsBase}?room=${zn.id}&role=${role}`, { rejectUnauthorized: true, ca: tls.cert }));
      await c.waitFor((m) => m.type === 'state' && m.view.role === role, { timeoutMs: 5000 });
      zn.players[role] = c;
    })));
    const joinMs = performance.now() - joinAt;
    await Promise.all(zoneList.map(async (zn) => {
      zn.hostConn = track(await connectWsClient(`${wsBase}?room=${zn.id}&role=host&key=${zn.hostKey}`, { rejectUnauthorized: true, ca: tls.cert }));
      await zn.hostConn.waitFor((m) => m.type === 'state' && m.view.viewer === 'host');
    }));
    const isolation = [];
    for (const zn of zoneList) {
      for (const role of zn.roles) {
        const v = lastState(zn.players[role]);
        const slots = (v?.fragments || []).map((f) => f.slot).sort();
        isolation.push({ zone: zn.zone, role, ok: v?.role === role && v.roomId === zn.id && JSON.stringify(slots) === JSON.stringify([...ROLE_INFO[role].slots].sort()) });
      }
    }
    const expectedRoles = ROLE_SETS[playersPerZone];
    out.checks.allPlayersJoined = {
      ok: isolation.length === zones * playersPerZone && isolation.every((r) => r.ok)
        && zoneList.every((zn) => JSON.stringify(zn.roles) === JSON.stringify(expectedRoles)),
      players: isolation.length, roles: expectedRoles, joinMs: round1(joinMs), isolation,
    };
    out.checks.hostsJoined = { ok: zoneList.every((zn) => lastState(zn.hostConn)?.viewer === 'host'), hosts: zoneList.length };

    // 2. 존 1에서 한 명(B 자리: 4인 방은 oxygen, 2인 방은 crew_b)을 강제로 끊고 다시 붙인다
    const z1 = zoneList[0];
    const dropRole = z1.roles[1];
    const before = lastState(z1.players[dropRole]);
    let hostSince = z1.hostConn.inbox.length;
    z1.players[dropRole].terminate();
    live.delete(z1.players[dropRole]);
    await z1.hostConn.waitFor((m) => m.type === 'state' && !m.view.presence?.[dropRole], { since: hostSince, timeoutMs: 3000 });
    // 끊겨 있는 동안 진행자 힌트가 나가도 다시 붙으면 받아야 한다(놓친 상태까지 복구)
    const missedHint = await sendHostAction(z1.hostConn, { type: 'send_hint', stage: 2 });
    hostSince = z1.hostConn.inbox.length;
    const reAt = performance.now();
    const back = track(await connectWsClient(`${wsBase}?room=${z1.id}&role=${dropRole}`, { rejectUnauthorized: true, ca: tls.cert }));
    const firstState = await back.waitFor((m) => m.type === 'state' && m.view.role === dropRole, { timeoutMs: 3000 });
    const reconnectRaw = firstState.atMs - reAt;
    z1.players[dropRole] = back;
    await z1.hostConn.waitFor((m) => m.type === 'state' && m.view.presence?.[dropRole] === 1, { since: hostSince, timeoutMs: 3000 });
    const after = firstState.msg.view;
    out.reconnectMs = round1(reconnectRaw);
    out.checks.reconnect = {
      ok: missedHint.ok === true
        && JSON.stringify(after.fragments) === JSON.stringify(before.fragments)
        && after.missionDeadlineMs === before.missionDeadlineMs
        && after.stage === before.stage
        && after.version > before.version
        && after.log.some((l) => l.text === YUNSEUL.hints[2]),
      zone: z1.zone, role: dropRole, reconnectMs: out.reconnectMs, missedHintRecovered: after.log.some((l) => l.text === YUNSEUL.hints[2]),
    };

    // 3. 존 2(존이 하나면 존 1)에서 예비 세트 A(종이 단서 카드) 전환과 힌트 방송
    const z2 = zoneList[1] || zoneList[0];
    const since2 = Object.fromEntries(z2.roles.map((r) => [r, z2.players[r].inbox.length]));
    const paper = await sendHostAction(z2.hostConn, { type: 'enable_paper_fallback' });
    const hint = await sendHostAction(z2.hostConn, { type: 'send_hint', stage: 1 });
    const fallbackSeen = await Promise.all(z2.roles.map((r) => z2.players[r].waitFor(
      (m) => m.type === 'state' && m.view.paperFallback === true && m.view.log.some((l) => l.text === YUNSEUL.hints[1]),
      { since: since2[r], timeoutMs: 3000 },
    ).then(() => true, () => false)));
    out.checks.backupSetAndHint = { ok: paper.ok === true && hint.ok === true && fallbackSeen.every(Boolean), zone: z2.zone, playersReached: fallbackSeen.filter(Boolean).length };

    // 4. 모든 존 진행자가 즉시 중단 → 모든 손님 기기에 veilActive: true 도달 시간
    const sinceStop = zoneList.map((zn) => Object.fromEntries(zn.roles.map((r) => [r, zn.players[r].inbox.length])));
    const sentAt = [];
    for (const zn of zoneList) {
      sentAt.push(performance.now());
      zn.hostConn.json({ type: 'action', action: { type: 'emergency_stop' } });
    }
    const arrivals = await Promise.all(zoneList.flatMap((zn, zi) => zn.roles.map(async (r) => {
      const hit = await zn.players[r].waitFor((m) => m.type === 'emergency_stop' && m.veilActive === true, { since: sinceStop[zi][r], timeoutMs: 2000 });
      const state = await zn.players[r].waitFor((m) => m.type === 'state' && m.view.veilActive === true, { since: sinceStop[zi][r], timeoutMs: 2000 });
      return { zone: zn.zone, role: r, rawMs: hit.atMs - sentAt[zi], stateVeil: state.msg.view.veilActive === true };
    })));
    const rawMax = Math.max(...arrivals.map((a) => a.rawMs));
    out.emergencyStopMaxMs = round1(rawMax);
    out.checks.emergencyStop = {
      ok: arrivals.length === zones * playersPerZone && rawMax <= EMERGENCY_LIMIT_MS && arrivals.every((a) => a.stateVeil),
      reached: arrivals.length, limitMs: EMERGENCY_LIMIT_MS, maxMs: out.emergencyStopMaxMs, rawMaxMs: rawMax,
      arrivals: arrivals.map((a) => ({ zone: a.zone, role: a.role, ms: round1(a.rawMs) })),
    };

    // 5. 이 인증서를 믿지 않는 기기는 WSS 접속이 막혀야 한다
    let untrustedRejected = false;
    let untrustedError = null;
    try {
      const rogue = await connectWsClient(`${wsBase}?room=${z1.id}&role=${z1.roles[0]}`, { rejectUnauthorized: true, timeoutMs: 3000 });
      rogue.terminate();
    } catch (e) {
      untrustedError = String(e?.code || e?.message || e);
      untrustedRejected = /self[- ]signed|certificate/i.test(`${e?.code} ${e?.message}`);
    }
    out.checks.untrustedRejected = { ok: untrustedRejected, error: untrustedError };

    out.simulationOk = Object.values(out.checks).every((c) => c.ok);
  } catch (e) {
    out.error = String(e?.message || e);
  } finally {
    for (const c of live) { try { c.terminate(); } catch { /* 이미 닫힘 */ } }
    await app.close();
    out.totalMs = Math.round(performance.now() - t0);
  }
  // 실기 증빙 경로가 없으므로 hardwareGatePassed는 false 그대로. 실기 관문을 요구하면 ok도 false.
  out.hardwareGatePassed = false;
  out.deviceVerified = false;
  out.ok = out.simulationOk && (!out.requireHardware || out.hardwareGatePassed);
  if (out.requireHardware && !out.hardwareGatePassed) out.blockedReason = 'hardware_evidence_missing';
  return out;
}

export function parseRehearsalArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    const need = () => { if (v === undefined || v.startsWith('--')) throw new Error(`${a} 값이 비어 있습니다.`); i++; return v; };
    if (a === '--json-out') o.jsonOut = need();
    else if (a === '--host') o.host = need();
    else if (a === '--ips') o.ips = need().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--require-hardware') o.requireHardware = true;
    else throw new Error(`모르는 옵션입니다: ${a}`);
  }
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { jsonOut, ...opts } = parseRehearsalArgs(process.argv.slice(2));
  const result = await runLanRehearsal(opts);
  const text = JSON.stringify(result, null, 2);
  if (jsonOut) {
    mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    writeFileSync(jsonOut, text + '\n');
  }
  console.log(text);
  process.exitCode = result.ok ? 0 : 1;
}
