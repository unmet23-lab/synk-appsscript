// 기업 반나절(exp-team-talk) Quest 3 12대 LAN HTTPS/SSE 현장 리허설 자동화.
// 이 PC의 LAN IPv4(+127.0.0.1, DNS:localhost)를 SAN에 넣은 자체 서명 인증서를 Node만으로 만들고,
// 실제 팀 소통 서버를 HTTPS로 띄워 12명(3조) + 진행자 1 = 13개 SSE 연결로 현장 시나리오를 돌려 성적표 JSON을 낸다.
//
// 실행: node experiences/exp-team-talk/lan-rehearsal.mjs [--host 127.0.0.1] [--ips 192.168.0.42] [--json-out 결과.json] [--require-hardware]
//   simulationOk는 이 PC 안 시뮬레이션 통과 여부, hardwareGatePassed와 deviceVerified는 Quest 3 실기 관문이다.
//   이 도구는 실기 기기를 확인하지 못하므로 hardwareGatePassed와 deviceVerified는 언제나 false다.
//   --require-hardware: 실기 관문으로 쓸 때. 실기 리허설 증빙이 없으므로 ok: false, 종료 코드 1로 막는다.
//   --host: 서버를 띄울 주소(실기 리허설은 이 PC의 LAN IP나 0.0.0.0, 0.0.0.0이면 실제 LAN 어댑터로 붙는다)
//   --ips:  SAN에 넣을 LAN IPv4(빼면 os.networkInterfaces()에서 internal이 아닌 IPv4 전부)

import { X509Certificate, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTeamTalkServer, isSameModulePath } from './server.mjs';
import {
  detectLanIPv4, generateLanCert, httpsJson, measurementScopeOf, pickConnectHost, sanIpsOf,
} from '../exp-orbit04/lan-rehearsal.mjs';

export const EMERGENCY_LIMIT_MS = 200;
export const HEADCOUNT = 12;
export const SSE_CONNECTIONS = HEADCOUNT + 1; // 참가자 12 + 진행자 1

export const HARDWARE_GATE_NOTE = 'Quest 3 실기 12대 무선 LAN 리허설 증빙이 없어 실기 관문을 통과로 보지 않습니다. 이 성적표는 단일 PC 시뮬레이션 결과입니다.';
export const SINGLE_HOST_NOTE = '단일 PC 자체 연결 시뮬레이션 결과이며, 실제 Quest 3 실기 12대 무선 LAN 리허설을 대체하지 않습니다.';

const round1 = (v) => Math.round(v * 10) / 10;

export { isSameModulePath };

/** 즉시 중단 상한 판정은 반올림 전 원시 지연값으로 한다(200.04ms는 통과가 아니다). */
export function isWithinStopLimit(rawMs, limit = EMERGENCY_LIMIT_MS) {
  return typeof rawMs === 'number' && Number.isFinite(rawMs) && rawMs <= limit;
}

/** 표시용 지연값은 소수 첫째 자리 올림이라 상한을 넘은 값이 상한으로 보이지 않는다. */
export const ceil1 = (v) => Math.ceil(v * 10) / 10;

/**
 * HTTPS SSE 구독. 이벤트마다 도착 시각(atMs, performance.now())을 남기고, 조건에 맞는 이벤트를 기다릴 수 있다.
 * @returns {Promise<{ status: number, inbox: Array<{ event: string, data: any, atMs: number }>, waitFor: Function, close: Function }>}
 */
export function openHttpsSse(url, ca, { timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const inbox = [];
    const waiters = [];
    let settled = false;
    const req = https.get({
      host: u.hostname, port: u.port, path: u.pathname, ca, rejectUnauthorized: true, agent: false,
      servername: net.isIP(u.hostname) ? undefined : u.hostname,
      headers: { Accept: 'text/event-stream' },
    }, (res) => {
      clearTimeout(timer);
      settled = true;
      let buffer = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        const atMs = performance.now();
        buffer += chunk;
        let idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const event = /^event: (.+)$/m.exec(frame)?.[1];
          const data = /^data: (.+)$/m.exec(frame)?.[1];
          if (!event) continue;
          let parsed = null;
          try { parsed = data ? JSON.parse(data) : null; } catch { parsed = null; }
          const item = { event, data: parsed, atMs };
          inbox.push(item);
          for (const w of [...waiters]) {
            if (w.test(item, inbox.length - 1)) { waiters.splice(waiters.indexOf(w), 1); w.done(item); }
          }
        }
      });
      res.on('error', () => {});
      resolve({
        status: res.statusCode,
        protocol: res.socket?.getProtocol?.(),
        inbox,
        /** since 번째 이후 도착한(또는 앞으로 올) 이벤트 중 조건에 맞는 첫 이벤트 */
        waitFor(name, match = () => true, { since = 0, timeoutMs: wait = 3000 } = {}) {
          const ok = (item, index) => index >= since && item.event === name && match(item.data);
          const found = inbox.findIndex((item, index) => ok(item, index));
          if (found !== -1) return Promise.resolve(inbox[found]);
          return new Promise((res2, rej2) => {
            const t = setTimeout(() => {
              waiters.splice(waiters.indexOf(w), 1);
              rej2(new Error(`SSE ${name} 이벤트가 ${wait}ms 안에 오지 않았습니다.`));
            }, wait);
            const w = { test: ok, done: (item) => { clearTimeout(t); res2(item); } };
            waiters.push(w);
          });
        },
        close() { req.destroy(); },
      });
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      req.destroy();
      reject(new Error(`SSE 연결이 ${timeoutMs}ms 안에 열리지 않았습니다.`));
    }, timeoutMs);
    req.on('error', (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } });
  });
}

/**
 * @param {{ host?: string, ips?: string[], requireHardware?: boolean }} opts
 *   requireHardware가 true면 ok는 실기 관문까지 통과해야 true다(이 도구에서는 언제나 false).
 */
export async function runTeamTalkLanRehearsal({ host = '127.0.0.1', ips, requireHardware = false } = {}) {
  const t0 = performance.now();
  const lanIps = ips ?? detectLanIPv4();
  const connectHost = pickConnectHost(host, lanIps);
  const tls = generateLanCert({ ips: host === '0.0.0.0' || host === '127.0.0.1' ? lanIps : [...lanIps, host] });
  const x509 = new X509Certificate(tls.cert);
  const out = {
    product: 'exp-team-talk',
    simulationOk: false,
    hardwareGatePassed: false,
    deviceVerified: false,
    requireHardware: Boolean(requireHardware),
    ok: false,
    hardwareGateNote: HARDWARE_GATE_NOTE,
    headcount: HEADCOUNT,
    groups: null,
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
  const server = createTeamTalkServer({ tls, headcount: HEADCOUNT });
  const clients = [];
  let rawMaxStopMs = null;
  try {
    out.checks.certSan = {
      ok: tls.sanIps.every((ip) => out.sanIps.includes(ip) && x509.checkIP(ip) === ip) && x509.checkHost('localhost') === 'localhost'
        && Date.parse(x509.validTo) > Date.now() && x509.verify(x509.publicKey),
      sanIps: out.sanIps, validTo: x509.validTo,
    };

    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, host, () => { server.off('error', reject); resolve(); });
    });
    const base = `https://${connectHost}:${server.address().port}`;
    const call = (method, p, body) => httpsJson(method, `${base}${p}`, body, tls.cert);

    const page = await call('GET', '/');
    out.checks.httpsPage = { ok: page.status === 200 && /^TLSv1\.[23]$/.test(String(page.protocol)), status: page.status, tlsProtocol: page.protocol };

    // 1. 12명 3조 편성과 체험 시작
    const roster = await call('POST', '/api/session/roster', { headcount: HEADCOUNT });
    const started = await call('POST', '/api/session/start', {});
    out.groups = roster.json?.groups ?? null;
    out.checks.rosterAndStart = {
      ok: roster.status === 200 && roster.json?.headcount === HEADCOUNT && Array.isArray(roster.json?.groups) && roster.json.groups.length === 3
        && started.status === 200 && started.json?.running === true,
      rosterStatus: roster.status, startStatus: started.status, groups: roster.json?.groups?.length ?? null,
    };

    // 2. 13개 HTTPS SSE 동시 구독과 초기 상태
    const joinAt = performance.now();
    const opened = await Promise.all(Array.from({ length: SSE_CONNECTIONS }, () => openHttpsSse(`${base}/api/events`, tls.cert)));
    clients.push(...opened);
    const initial = await Promise.all(clients.map((c) => c.waitFor('state', (s) => s?.roster?.headcount === HEADCOUNT && s.session?.running === true)
      .then(() => true, () => false)));
    out.connections = clients.filter((c, i) => c.status === 200 && initial[i]).length;
    out.checks.sseConnections = {
      ok: out.connections === SSE_CONNECTIONS, connected: out.connections, expected: SSE_CONNECTIONS, joinMs: round1(performance.now() - joinAt),
    };

    const allSee = async (name, match, since) => {
      const hits = await Promise.all(clients.map((c, i) => c.waitFor(name, match, { since: since[i] }).then(() => true, () => false)));
      return hits.filter(Boolean).length;
    };
    const marks = () => clients.map((c) => c.inbox.length);

    // 3. 구역 1 MR 협동 흐름: 1단계, 2단계, 3단계 시작과 제출
    const resetVersion = (await call('GET', '/api/state')).json?.mr?.resetVersion ?? 0;
    const mrSteps = [];
    const mrStep = async (label, p, body, expectState) => {
      const since = marks();
      const r = await call('POST', p, { ...body, resetVersion });
      const reached = await allSee('state', expectState, since);
      mrSteps.push({ step: label, status: r.status, correct: r.json?.correct ?? null, reached });
      return r.status === 200 && r.json?.correct !== false && reached === SSE_CONNECTIONS;
    };
    const mrOk = [
      await mrStep('stage1', '/api/mr/stage1', { order: ['C3', 'C5', 'C1'] }, (s) => s?.mr?.stage === 2 && s.mr.stage1Solved === true),
      await mrStep('stage2', '/api/mr/stage2', { mapping: { 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' } }, (s) => s?.mr?.stage === 3 && s.mr.stage2Solved === true),
      await mrStep('stage3Start', '/api/mr/stage3/start', {}, (s) => s?.mr?.stage3?.phase === 'running'),
      await mrStep('stage3Submit', '/api/mr/stage3/submit', { taskId: 'T1' }, (s) => s?.mr?.stage3?.phase === 'completed' && s.mr.stage3.result === 'within30s'),
    ];
    out.checks.mrCooperation = { ok: mrOk.every(Boolean), steps: mrSteps };

    // 4. 구역 2 VR 역할 바꾸기: 녹음한 감정 카드 보고, 교대 전 로컬 녹음 삭제 확인, 음성과 개인정보 키 거부
    const vrSince = marks();
    const recorded = await call('POST', '/api/vr/event', { scene: 'scene1', emotion: '방어적이었다', consentMode: 'voice', perspective: 'speaker' });
    const purged = await call('POST', '/api/vr/event', { scene: 'scene1', localAudioPurged: true });
    const purgeReached = await allSee('state', (s) => s?.observation?.vrPurgeCheckedCount === 1, vrSince);
    const vrRejects = [];
    for (const key of ['audio', 'name', 'phone']) {
      const r = await call('POST', '/api/vr/event', { scene: 'scene1', localAudioPurged: true, [key]: 'x' });
      vrRejects.push({ key, status: r.status, error: r.json?.error ?? null });
    }
    out.checks.vrSwapPurge = {
      ok: recorded.status === 200 && purged.status === 200 && purged.json?.vrPurgeCheckedCount === 1 && purgeReached === SSE_CONNECTIONS
        && vrRejects.every((r) => r.status === 400 && r.error === 'forbidden_field'),
      recordStatus: recorded.status, purgeStatus: purged.status, purgeReached, rejects: vrRejects,
    };

    // 5. 1버튼 전체 즉시 중단: 13개 SSE 전원에 emergency 도착 시간 실측
    const stopSince = marks();
    const sentAt = performance.now();
    const stopReq = call('POST', '/api/session/emergency-stop', {});
    const [stopRes, arrivals] = await Promise.all([
      stopReq,
      Promise.all(clients.map((c, i) => c.waitFor('emergency', (d) => d?.stopped === true, { since: stopSince[i], timeoutMs: 2000 })
        .then((hit) => hit.atMs - sentAt, () => null))),
    ]);
    const blocked = await call('POST', '/api/session/start', {});
    const reachedStop = arrivals.filter((ms) => ms !== null);
    rawMaxStopMs = reachedStop.length ? Math.max(...reachedStop) : null;
    out.maxStopLatencyMs = rawMaxStopMs === null ? null : ceil1(rawMaxStopMs);
    out.checks.emergencyStop = {
      ok: stopRes.status === 200 && stopRes.json?.stopped === true && reachedStop.length === SSE_CONNECTIONS
        && isWithinStopLimit(rawMaxStopMs)
        && blocked.status === 423 && blocked.json?.error === 'emergency_stopped',
      reached: reachedStop.length, limitMs: EMERGENCY_LIMIT_MS, maxMs: out.maxStopLatencyMs,
      blockedWhileStopped: blocked.status, arrivalsMs: arrivals.map((ms) => (ms === null ? null : ceil1(ms))),
    };

    // 6. 중단 해제와 익명 질문지(개인정보 0)
    const resumeSince = marks();
    const resumed = await call('POST', '/api/session/resume', {});
    const resumeReached = await allSee('resume', (d) => d?.stopped === false, resumeSince);
    const survey = await call('POST', '/api/survey/immediate', { answeredWithin60d: 'no', worthCost: 5, discomfort: 'none', submissionId: randomUUID() });
    const surveyRejects = [];
    for (const key of ['phone', 'name', 'email', 'comment']) {
      const r = await call('POST', '/api/survey/immediate', { answeredWithin60d: 'no', worthCost: 4, discomfort: 'none', submissionId: randomUUID(), [key]: 'x' });
      surveyRejects.push({ key, status: r.status, error: r.json?.error ?? null });
    }
    const summary = await call('GET', '/api/survey/summary');
    const summaryText = summary.text || '';
    out.checks.resumeAndSurvey = {
      ok: resumed.status === 200 && resumeReached === SSE_CONNECTIONS
        && survey.status === 200 && survey.json?.accepted === true
        && surveyRejects.every((r) => r.status === 400 && r.error === 'forbidden_field')
        && summary.json?.immediate?.totalReceived === 1
        && !/"(phone|name|email|comment|submissionId)"\s*:/.test(summaryText),
      resumeStatus: resumed.status, resumeReached, surveyStatus: survey.status, rejects: surveyRejects,
      totalReceived: summary.json?.immediate?.totalReceived ?? null,
    };

    // 7. 이 인증서를 믿지 않는 기기는 HTTPS 접속이 막혀야 한다
    let untrustedRejected = false;
    let untrustedError = null;
    try {
      await httpsJson('GET', `${base}/api/state`, null, undefined, { timeoutMs: 3000 });
    } catch (e) {
      untrustedError = String(e?.code || e?.message || e);
      untrustedRejected = /self[- ]signed|certificate/i.test(`${e?.code} ${e?.message}`);
    }
    out.checks.untrustedRejected = { ok: untrustedRejected, error: untrustedError };

    out.simulationOk = Object.values(out.checks).every((c) => c.ok) && isWithinStopLimit(rawMaxStopMs);
  } catch (e) {
    out.error = String(e?.message || e);
  } finally {
    for (const c of clients) { try { c.close(); } catch { /* 이미 닫힘 */ } }
    if (server.listening) await new Promise((resolve) => server.close(() => resolve()));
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
  const result = await runTeamTalkLanRehearsal(opts);
  const text = JSON.stringify(result, null, 2);
  if (jsonOut) {
    mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    writeFileSync(jsonOut, text + '\n');
  }
  console.log(text);
  process.exitCode = result.ok ? 0 : 1;
}
