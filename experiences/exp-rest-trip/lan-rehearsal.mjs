// 기억의 소풍(exp-rest-trip) 무인터넷 LAN HTTPS/WSS 5대 현장 리허설 자동화.
// 이 PC의 LAN IPv4(+127.0.0.1, DNS:localhost)를 SAN에 넣은 자체 서명 인증서를 Node만으로 만들고,
// 실제 기억의 소풍 서버를 HTTPS/WSS로 띄워 좌석 4대 + 대형 TV 1대 + 진행자 1대 = 6개 WSS 연결로
// 시니어 안전 기준 시나리오를 가상 시계로 돌려 성적표 JSON을 낸다.
//
// 실행: node experiences/exp-rest-trip/lan-rehearsal.mjs [--host 127.0.0.1] [--ips 192.168.0.42] [--json-out 결과.json] [--require-hardware]
//   simulationOk는 이 PC 안 시뮬레이션 통과 여부, hardwareGatePassed와 deviceVerified는 Quest 3 실기 관문이다.
//   이 도구는 실기 기기를 확인하지 못하므로 hardwareGatePassed와 deviceVerified는 언제나 false다.
//   --require-hardware: 실기 관문으로 쓸 때. 실기 리허설 증빙이 없으므로 ok: false, 종료 코드 1로 막는다.
//   --host: 서버를 띄울 주소(실기 리허설은 이 PC의 LAN IP나 0.0.0.0, 0.0.0.0이면 실제 LAN 어댑터로 붙는다)
//   --ips:  SAN에 넣을 LAN IPv4(빼면 os.networkInterfaces()에서 internal이 아닌 IPv4 전부)
//
// 시각은 서버에 넣은 가상 시계(fakeNow)로 움직인다. 진행자 기기처럼 2초마다 WSS 심장박동(ping)을 보내며
// 시계를 앞으로 보내므로, 225초 휴식과 480초 종료를 몇 초 안에 실제 WSS 왕복으로 확인한다.

import { X509Certificate } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { createRestTripServer } from './server.mjs';
import { connectWsClient } from './src/ws-minimal.mjs';
import {
  detectLanIPv4, generateLanCert, httpsJson, measurementScopeOf, pickConnectHost, sanIpsOf,
} from '../exp-orbit04/lan-rehearsal.mjs';

export const EMERGENCY_LIMIT_MS = 200;
export const SEATS = [1, 2, 3, 4];
export const CONNECTIONS = SEATS.length + 2; // 좌석 4 + 대형 TV 1 + 진행자 1
export const MID_REST_AT_MS = 225_000;
export const MID_REST_BEFORE_MS = 224_000; // 휴식 직전에는 아직 1부여야 한다
export const HOLD_CHECK_AT_MS = 260_000;
export const HARD_END_AT_MS = 480_000;
export const HARD_END_BEFORE_MS = 478_000; // 종료 직전에는 아직 2부여야 한다
export const HOST_SILENCE_MS = 5_500; // 서버의 5초 두절 판정을 넘기는 침묵
export const HOST_PING_STEP_MS = 2_000; // 진행자 화면의 심장박동 간격과 같다
export const TICK_MS = 40;

export const HARDWARE_GATE_NOTE = 'Quest 3 실기 5대(좌석 4대와 대형 TV 1대) 고령자 안전 리허설 증빙이 없어 실기 관문을 통과로 보지 않습니다. 이 성적표는 단일 PC 시뮬레이션 결과입니다.';
export const SINGLE_HOST_NOTE = '단일 PC 자체 연결 시뮬레이션 결과이며, 기관 프로그램실의 Quest 3 실기 5대 무선 LAN 리허설을 대체하지 않습니다.';

const round1 = (v) => Math.round(v * 10) / 10;

/** 즉시 중단 상한 판정은 반올림 전 원시 지연값으로 한다(200.04ms는 통과가 아니다). */
export function isWithinStopLimit(rawMs, limit = EMERGENCY_LIMIT_MS) {
  return typeof rawMs === 'number' && Number.isFinite(rawMs) && rawMs <= limit;
}

/** 표시용 지연값은 소수 첫째 자리 올림이라 상한을 넘은 값이 상한으로 보이지 않는다. */
export const ceil1 = (v) => Math.ceil(v * 10) / 10;

/** 직접 실행했는지 본다. 심볼릭 링크와 Windows 드라이브, 경로 대소문자 차이를 풀어 비교한다. */
export function isSameModulePath(argvPath, modulePath, platform = process.platform) {
  if (!argvPath || !modulePath) return false;
  const norm = (p) => {
    let real;
    try { real = realpathSync(path.resolve(p)); } catch { real = path.resolve(p); }
    return platform === 'win32' ? real.toLowerCase() : real;
  };
  return norm(argvPath) === norm(modulePath);
}
const lastState = (c) => { for (let i = c.inbox.length - 1; i >= 0; i--) if (c.inbox[i].msg?.type === 'state') return c.inbox[i].msg.view; return null; };

/**
 * @param {{ host?: string, ips?: string[], requireHardware?: boolean }} opts
 *   requireHardware가 true면 ok는 실기 관문까지 통과해야 true다(이 도구에서는 언제나 false).
 */
export async function runRestTripLanRehearsal({ host = '127.0.0.1', ips, requireHardware = false } = {}) {
  const t0 = performance.now();
  const lanIps = ips ?? detectLanIPv4();
  const connectHost = pickConnectHost(host, lanIps);
  const tls = generateLanCert({ ips: host === '0.0.0.0' || host === '127.0.0.1' ? lanIps : [...lanIps, host] });
  const x509 = new X509Certificate(tls.cert);
  const out = {
    product: 'exp-rest-trip',
    simulationOk: false,
    hardwareGatePassed: false,
    deviceVerified: false,
    requireHardware: Boolean(requireHardware),
    ok: false,
    hardwareGateNote: HARDWARE_GATE_NOTE,
    seats: SEATS.length,
    tvs: 1,
    hosts: 1,
    connections: 0,
    host,
    connectHost,
    measurementScope: measurementScopeOf(connectHost),
    note: SINGLE_HOST_NOTE,
    sanIps: sanIpsOf(x509),
    certFingerprintSha256: tls.certFingerprintSha256,
    emergencyLimitMs: EMERGENCY_LIMIT_MS,
    maxStopLatencyMs: null,
    checks: {},
  };

  let fakeNow = Date.now();
  const app = createRestTripServer({ tls, dataFile: null, now: () => fakeNow, tickMs: TICK_MS });
  const live = new Set();
  const track = (c) => { live.add(c); return c; };
  let rawMaxStopMs = null;
  try {
    out.checks.certSan = {
      ok: tls.sanIps.every((ip) => out.sanIps.includes(ip) && x509.checkIP(ip) === ip) && x509.checkHost('localhost') === 'localhost'
        && Date.parse(x509.validTo) > Date.now() && x509.verify(x509.publicKey),
      sanIps: out.sanIps, validTo: x509.validTo,
    };

    const { port } = await app.listen(0, host);
    const base = `https://${connectHost}:${port}`;
    const wsBase = `wss://${connectHost}:${port}/ws`;
    const call = (method, p, body) => httpsJson(method, `${base}${p}`, body, tls.cert);

    const page = await call('GET', '/');
    out.checks.httpsPage = { ok: page.status === 200 && /^TLSv1\.[23]$/.test(String(page.protocol)), status: page.status, tlsProtocol: page.protocol };

    // 1. 방 만들기와 6대 동시 WSS 입장(진행자 먼저, 이어서 좌석 4대와 대형 TV를 한꺼번에)
    const made = await call('POST', '/api/rooms', {});
    if (made.status !== 201 || !made.json?.id) throw new Error(`방 만들기 실패: ${made.status}`);
    const roomId = made.json.id;
    const opts = { rejectUnauthorized: true, ca: tls.cert };
    const joinAt = performance.now();
    const hostConn = track(await connectWsClient(`${wsBase}?room=${roomId}&role=host&key=${encodeURIComponent(made.json.hostKey)}`, opts));
    const screens = await Promise.all([
      ...SEATS.map(async (seat) => ({ label: `seat${seat}`, conn: track(await connectWsClient(`${wsBase}?room=${roomId}&role=seat&seat=${seat}`, opts)) })),
      (async () => ({ label: 'tv', conn: track(await connectWsClient(`${wsBase}?room=${roomId}&role=tv`, opts)) }))(),
    ]);
    const everyone = [{ label: 'host', conn: hostConn }, ...screens];
    const waitingSeen = await Promise.all(everyone.map(({ conn }) => conn.waitFor((m) => m.type === 'state' && m.view.phase === 'waiting', { timeoutMs: 5000 })
      .then(() => true, () => false)));
    await hostConn.waitFor((m) => m.type === 'state' && SEATS.every((s) => m.view.presence?.seats?.[s] === 1) && m.view.presence?.tv === 1, { timeoutMs: 3000 });
    out.connections = waitingSeen.filter(Boolean).length;
    out.checks.connections = {
      ok: out.connections === CONNECTIONS, connected: out.connections, expected: CONNECTIONS, joinMs: round1(performance.now() - joinAt),
      roles: everyone.map(({ label }, i) => ({ label, waiting: waitingSeen[i] })),
    };

    const marks = (list) => list.map(({ conn }) => conn.inbox.length);
    const allSee = async (list, pred, since, timeoutMs = 3000) => {
      const hits = await Promise.all(list.map(({ conn }, i) => conn.waitFor(pred, { since: since[i], timeoutMs }).then((e) => e, () => null)));
      return hits;
    };
    const hostAction = async (action) => {
      const since = hostConn.inbox.length;
      const id = `r${Math.random().toString(36).slice(2, 10)}`;
      hostConn.json({ type: 'action', id, action });
      return (await hostConn.waitFor((m) => m.type === 'result' && m.id === id, { since, timeoutMs: 3000 })).msg;
    };
    // 진행자 기기처럼 2초마다 심장박동을 보내며 가상 시계를 target까지 보낸다
    const advanceWithHeartbeat = async (target) => {
      while (fakeNow < target) {
        fakeNow = Math.min(fakeNow + HOST_PING_STEP_MS, target);
        const since = hostConn.inbox.length;
        hostConn.json({ type: 'ping', t: fakeNow });
        await hostConn.waitFor((m) => m.type === 'pong' && m.t === fakeNow, { since, timeoutMs: 3000 });
      }
    };
    const statePhase = (phase, extra = () => true) => (m) => m.type === 'state' && m.view.phase === phase && extra(m.view);
    const isVeiled = (v) => v.veilActive === true && v.audioOn === false;
    // 경계 직전: 화면마다 마지막 상태가 아직 앞 단계이고, since 이후 다음 단계가 앞당겨 오지 않았는지 본다
    const holdBefore = async (target, keepPhase, earlyPhase) => {
      const beforeSince = marks(screens);
      await advanceWithHeartbeat(target);
      await sleep(TICK_MS * 4); // 서버 판정 주기를 몇 번 지나게 둔다
      return screens.map(({ label, conn }, i) => {
        const v = lastState(conn);
        const early = conn.inbox.slice(beforeSince[i]).some((e) => e.msg?.type === 'state' && e.msg.view.phase === earlyPhase);
        return { label, phase: v?.phase ?? null, ok: v?.phase === keepPhase && !early };
      });
    };

    // 2. 1회차 시작: 6대 전원 scene1
    let since = marks(everyone);
    const startFirst = await hostAction({ type: 'start_trip' });
    const startedAtFirst = fakeNow;
    const scene1Hits = await allSee(everyone, statePhase('scene1'), since);
    out.checks.startTrip = { ok: startFirst.ok === true && scene1Hits.every(Boolean), reached: scene1Hits.filter(Boolean).length, expected: CONNECTIONS };

    // 3. 225초: 좌석 4대와 TV가 진행자 손길 없이 30초 눈 휴식 보호막으로 들어간다
    //    224초까지는 전원 아직 1부이고 휴식이 앞당겨 오지 않아야 한다
    const restBefore = await holdBefore(startedAtFirst + MID_REST_BEFORE_MS, 'scene1', 'mid_rest');
    const restBeforeOk = restBefore.every((h) => h.ok);
    since = marks(screens);
    await advanceWithHeartbeat(startedAtFirst + MID_REST_AT_MS);
    const restHits = await allSee(screens, statePhase('mid_rest', isVeiled), since);
    out.checks.midRestFrom225s = {
      ok: restBeforeOk && restHits.every(Boolean), beforeOk: restBeforeOk, beforeAtMs: MID_REST_BEFORE_MS, before: restBefore,
      reached: restHits.filter(Boolean).length, expected: screens.length, atMs: MID_REST_AT_MS,
    };

    // 4. 260초: 휴식 최소 30초가 지나도 진행자 안부 확인 전에는 2부가 저절로 열리지 않는다
    const holdSince = marks(screens);
    await advanceWithHeartbeat(startedAtFirst + HOLD_CHECK_AT_MS);
    await sleep(TICK_MS * 4); // 서버 판정 주기를 몇 번 지나게 둔다
    const held = screens.map(({ label, conn }, i) => {
      const v = lastState(conn);
      const leaked = conn.inbox.slice(holdSince[i]).some((e) => e.msg?.type === 'state' && e.msg.view.phase === 'scene2');
      return { label, phase: v?.phase ?? null, ok: v?.phase === 'mid_rest' && isVeiled(v) && !leaked };
    });
    const hostHold = lastState(hostConn);
    out.checks.midRestHeldUntilHostCheck = {
      ok: held.every((h) => h.ok) && hostHold?.phase === 'mid_rest' && hostHold.midCheckConfirmed === false,
      atMs: HOLD_CHECK_AT_MS, hostPhase: hostHold?.phase ?? null, screens: held,
    };

    // 5. 진행자가 지금 연결된 좌석 명단 그대로 안부 확인을 승인하면 전원 2부가 열린다
    const roster = (lastState(hostConn)?.seatRoster || []).map(({ seat, joinSeq }) => ({ seat, joinSeq }));
    since = marks(screens);
    const confirmed = await hostAction({ type: 'confirm_mid_check', seats: roster });
    const scene2Hits = await allSee(screens, statePhase('scene2', (v) => v.veilActive === false), since);
    out.checks.hostCheckOpensScene2 = {
      ok: confirmed.ok === true && roster.length === SEATS.length && scene2Hits.every(Boolean),
      rosterSeats: roster.map((r) => r.seat), reached: scene2Hits.filter(Boolean).length, expected: screens.length,
    };

    // 6. 480초: 8분 상한에서 전원 자동 종료(보호막과 무음)
    //    478초까지는 전원 아직 2부이고 종료가 앞당겨 오지 않아야 한다
    const endBefore = await holdBefore(startedAtFirst + HARD_END_BEFORE_MS, 'scene2', 'completed');
    const endBeforeOk = endBefore.every((h) => h.ok);
    since = marks(everyone);
    await advanceWithHeartbeat(startedAtFirst + HARD_END_AT_MS);
    const endHits = await allSee(everyone, statePhase('completed', isVeiled), since);
    out.checks.hardEndAt480s = {
      ok: endBeforeOk && endHits.every(Boolean), beforeOk: endBeforeOk, beforeAtMs: HARD_END_BEFORE_MS, before: endBefore,
      reached: endHits.filter(Boolean).length, expected: CONNECTIONS, atMs: HARD_END_AT_MS,
    };

    // 7. 2회차: 다시 시작한 뒤 1버튼 전체 즉시 중단이 좌석 4대와 TV에 200ms 안에 닿는가
    const reset = await hostAction({ type: 'reset_room' });
    since = marks(everyone);
    const startSecond = await hostAction({ type: 'start_trip' });
    const secondHits = await allSee(everyone, statePhase('scene1'), since);
    const stopSince = marks(screens);
    const sentAt = performance.now();
    hostConn.json({ type: 'action', id: 'stop-now', action: { type: 'emergency_stop' } });
    const arrivals = await Promise.all(screens.map(async ({ label, conn }, i) => {
      const ev = await conn.waitFor((m) => m.type === 'emergency_stop' && m.veilActive === true, { since: stopSince[i], timeoutMs: 2000 }).catch(() => null);
      const st = await conn.waitFor(statePhase('halted', isVeiled), { since: stopSince[i], timeoutMs: 2000 }).catch(() => null);
      return { label, eventMs: ev ? ev.atMs - sentAt : null, haltedMs: st ? st.atMs - sentAt : null };
    }));
    const stopResult = (await hostConn.waitFor((m) => m.type === 'result' && m.id === 'stop-now', { timeoutMs: 3000 }).catch(() => null))?.msg;
    const reachedAll = arrivals.every((a) => a.eventMs !== null && a.haltedMs !== null);
    rawMaxStopMs = reachedAll ? Math.max(...arrivals.flatMap((a) => [a.eventMs, a.haltedMs])) : null;
    out.maxStopLatencyMs = rawMaxStopMs === null ? null : ceil1(rawMaxStopMs);
    out.checks.emergencyStop = {
      ok: reset.ok === true && startSecond.ok === true && secondHits.every(Boolean) && stopResult?.ok === true && reachedAll
        && isWithinStopLimit(rawMaxStopMs),
      reached: arrivals.filter((a) => a.eventMs !== null && a.haltedMs !== null).length, expected: screens.length,
      limitMs: EMERGENCY_LIMIT_MS, maxMs: out.maxStopLatencyMs,
      arrivals: arrivals.map((a) => ({ label: a.label, eventMs: a.eventMs === null ? null : ceil1(a.eventMs), haltedMs: a.haltedMs === null ? null : ceil1(a.haltedMs) })),
    };

    // 8. 리허설 통과 확인으로 다시 열고 3회차 시작, 진행자 심장박동이 5초 넘게 끊기면 서버가 보호막을 스스로 내린다
    const halted = lastState(hostConn);
    const resumeSince = marks(everyone);
    const resumed = await hostAction({
      type: 'resume_room', causeChecked: true, rehearsalPassed: true, lockSeq: halted?.safetyLock?.lockSeq, haltSeq: halted?.haltSeq,
    });
    const waitingAgain = await allSee(everyone, statePhase('waiting'), resumeSince);
    since = marks(everyone);
    const startThird = await hostAction({ type: 'start_trip' });
    const thirdHits = await allSee(everyone, statePhase('scene1'), since);
    const lostSince = marks(screens);
    const silenceAt = performance.now();
    fakeNow += HOST_SILENCE_MS; // 심장박동을 보내지 않고 시계만 보낸다
    const lostHits = await Promise.all(screens.map(async ({ label, conn }, i) => {
      const ev = await conn.waitFor((m) => m.type === 'host_lost' && m.hostDisconnectedVeil === true, { since: lostSince[i], timeoutMs: 2000 }).catch(() => null);
      const st = await conn.waitFor(statePhase('halted', (v) => v.hostDisconnectedVeil === true && isVeiled(v)), { since: lostSince[i], timeoutMs: 2000 }).catch(() => null);
      return { label, ok: Boolean(ev && st), ms: st ? round1(st.atMs - silenceAt) : null };
    }));
    out.checks.hostHeartbeatLostVeil = {
      ok: resumed.ok === true && waitingAgain.every(Boolean) && startThird.ok === true && thirdHits.every(Boolean) && lostHits.every((h) => h.ok),
      resume: resumed.ok === true ? 'ok' : (resumed.error ?? null), silenceMs: HOST_SILENCE_MS,
      reached: lostHits.filter((h) => h.ok).length, expected: screens.length, screens: lostHits,
    };

    // 9. 무기명 질문지에 개인정보 키(phone)가 섞이면 한 글자도 남기지 않고 400으로 거절한다
    const card = { answeredBefore60d: 'no', comfortAfter: '조금 편안해졌다', discomfort: '전혀 없었다', submissionId: 'sub_lanrehearsalcheck' };
    const rejected = await call('POST', '/api/survey/responses', { ...card, phone: '010-0000-0000' });
    out.checks.surveyPrivacyReject = {
      ok: rejected.status === 400 && rejected.json?.error === 'forbidden_field' && rejected.json?.stored === false
        && Array.isArray(rejected.json?.fields) && rejected.json.fields.includes('phone'),
      status: rejected.status, error: rejected.json?.error ?? null, fields: rejected.json?.fields ?? null,
    };

    // 10. 이 인증서를 믿지 않는 기기는 HTTPS와 WSS 모두 막혀야 한다
    const certError = (e) => /self[- ]signed|certificate/i.test(`${e?.code} ${e?.message}`);
    let httpsRejected = false;
    let wssRejected = false;
    let untrustedError = null;
    try { await httpsJson('GET', `${base}/`, null, undefined, { timeoutMs: 3000 }); } catch (e) { httpsRejected = certError(e); untrustedError = String(e?.code || e?.message || e); }
    try {
      const rogue = await connectWsClient(`${wsBase}?room=${roomId}&role=tv`, { rejectUnauthorized: true, timeoutMs: 3000 });
      rogue.terminate();
    } catch (e) { wssRejected = certError(e); untrustedError ??= String(e?.code || e?.message || e); }
    out.checks.untrustedRejected = { ok: httpsRejected && wssRejected, https: httpsRejected, wss: wssRejected, error: untrustedError };

    out.simulationOk = Object.values(out.checks).every((c) => c.ok) && out.connections === CONNECTIONS
      && isWithinStopLimit(rawMaxStopMs);
  } catch (e) {
    out.error = String(e?.message || e);
  } finally {
    for (const c of live) { try { c.terminate(); } catch { /* 이미 닫힘 */ } }
    await app.close();
    out.totalMs = Math.round(performance.now() - t0);
  }
  // 실기 증빙 경로가 없으므로 hardwareGatePassed는 언제나 false. 실기 관문을 요구하면 ok도 false.
  out.hardwareGatePassed = false;
  out.deviceVerified = false;
  out.ok = out.requireHardware ? false : out.simulationOk;
  if (out.requireHardware) out.blockedReason = 'hardware_evidence_missing';
  return out;
}

export function parseRehearsalArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    const need = () => {
      if (typeof v !== 'string' || !v.trim() || v.startsWith('--')) throw new Error(`${a} 값이 비어 있습니다.`);
      i++;
      return v;
    };
    if (a === '--json-out') o.jsonOut = need();
    else if (a === '--host') o.host = need();
    else if (a === '--ips') {
      o.ips = need().split(',').map((s) => s.trim()).filter(Boolean);
      if (!o.ips.length) throw new Error(`${a} 값이 비어 있습니다.`);
    }
    else if (a === '--require-hardware') o.requireHardware = true;
    else throw new Error(`모르는 옵션입니다: ${a}`);
  }
  return o;
}

if (isSameModulePath(process.argv[1], fileURLToPath(import.meta.url))) {
  let parsed;
  try {
    parsed = parseRehearsalArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  const { jsonOut, ...opts } = parsed;
  const result = await runRestTripLanRehearsal(opts);
  const text = JSON.stringify(result, null, 2);
  if (jsonOut) {
    mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    writeFileSync(jsonOut, text + '\n');
  }
  console.log(text);
  process.exitCode = result.ok ? 0 : 1;
}
