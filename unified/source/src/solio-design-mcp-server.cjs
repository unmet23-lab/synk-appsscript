'use strict';
/*
 * 솔리오 디자인실 MCP 서버(synk_design). 외부 호스트가 시스템 node로 띄우는 얇은 stdio JSON-RPC 2.0 프록시다(설계 2.2 (5), 2026-12-08).
 * - 키를 풀거나 AI를 부르지 않는다. 상호 HMAC 확인 뒤 도구 호출을 솔리오 본체의 로컬 소켓에 넘기고 답을 그대로 돌려준다(원본 토큰은 소켓에 쓰지 않는다).
 * - node:net · node:crypto · node:os · node:path만 쓴다(asar 밖에서 홀로 돈다).
 * - stderr에는 오류 코드만 적는다. 사용자 원문 · 토큰 · HTML을 적지 않는다.
 */
const net = require('node:net');
const {randomUUID, randomBytes, createHash, createHmac, createPrivateKey, createPublicKey, sign, timingSafeEqual} = require('node:crypto');
const os = require('node:os');
const path = require('node:path');

const PROTOCOL_VERSION = '2025-06-18';
const SUPPORTED_PROTOCOLS = Object.freeze(['2025-06-18', '2025-03-26', '2024-11-05']);
const SERVER_INFO = Object.freeze({name: 'synk_design', version: '1.0.0'});
const OFFLINE_MESSAGE = '솔리오 PC 앱이 실행 중이지 않거나 로그인되어 있지 않습니다. 솔리오를 켜고 로그인한 뒤 다시 시도해 주세요.';
const IDENTITY_MESSAGE = '연결된 솔리오 본체의 신원을 확인하지 못해 요청을 보내지 않았습니다. 솔리오를 다시 켠 뒤 시도해 주세요.';
const AUTH_UNVERIFIED_MESSAGE = '솔리오 본체 신원을 확인하지 못했습니다.';
const CANCELLED_MESSAGE = '요청이 취소되었습니다.';
const FAILED_MESSAGE = '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
const ERROR_MESSAGES = Object.freeze({
  OFFLINE: OFFLINE_MESSAGE,
  CLOSED: OFFLINE_MESSAGE,
  TIMEOUT: '솔리오가 시간 안에 답하지 않았습니다. 잠시 후 다시 시도해 주세요.',
  CANCELLED: CANCELLED_MESSAGE,
  AUTH_SESSION_MISMATCH: '솔리오 로그인 상태가 바뀌어 요청을 멈췄습니다. 솔리오에 로그인한 뒤 다시 시도해 주세요.',
  INVALID_OR_REVOKED_TOKEN: '연결이 해제되었거나 만료되었습니다. 솔리오 디자인실의 외부 도구 연결에서 다시 연결해 주세요.',
  AI_SCHEMA: 'AI 응답 형식이 올바르지 않아 시안을 완성하지 못했습니다. 과금이 발생했을 수 있으니 재시도 전에 확인해 주세요.',
  AI_FORMAT: 'AI 응답을 읽지 못해 시안을 완성하지 못했습니다. 과금이 발생했을 수 있으니 재시도 전에 확인해 주세요.',
  AI_HTML: 'AI가 만든 HTML이 유효하지 않아 저장하지 못했습니다.',
  AI: 'AI가 시안을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.',
  BYOK_FAILED: 'API 키 호출에 실패했습니다. 과금 · 정산 상태를 확인한 뒤 다시 시도해 주세요.',
  NO_AI: '연결된 AI가 없습니다. 솔리오에서 Claude나 Codex를 연결하거나 API 키를 등록해 주세요.',
  RATE_LIMIT: '요청이 많아 잠시 쉬어 갑니다. 1분 뒤 다시 시도해 주세요.',
  BUSY: '다른 시안을 만드는 중입니다. 끝난 뒤 다시 시도해 주세요.',
  WINDOW_LIMIT: '30분 동안 만들 수 있는 시안 10건을 모두 썼습니다. 잠시 뒤 다시 시도해 주세요.',
  DAY_LIMIT: '오늘 만들 수 있는 시안 40건을 모두 썼습니다. 내일 다시 시도해 주세요.',
  STORAGE_LIMIT: '디자인실 저장 공간(40MB)이 가득 차 저장하지 않았습니다. 지난 시안을 정리한 뒤 다시 시도해 주세요.',
  VERSION_CONFLICT: '다른 작업이 먼저 시안을 수정해 충돌이 발생했습니다. 최신 시안을 확인한 뒤 다시 시도해 주세요.',
});
function pickBilling(r) {
  if (!r || typeof r !== 'object') return {};
  const out = {};
  if (Number.isSafeInteger(r.chargedMicros) && r.chargedMicros > 0) out.chargedMicros = r.chargedMicros;
  if (r.settlementPending === true) out.settlementPending = true;
  if (r.meterOverrun === true) out.meterOverrun = true;
  if (r.estimatedAtCeiling === true) out.estimatedAtCeiling = true;
  if (typeof r.requestId === 'string' && r.requestId) out.requestId = r.requestId.slice(0, 128);
  return out;
}
function defaultErrorMessage(code, billing) {
  if (Object.hasOwn(ERROR_MESSAGES, code)) return ERROR_MESSAGES[code];
  if (billing && (billing.chargedMicros || billing.settlementPending)) {
    return '요청 처리 중 오류가 발생했습니다. API 과금 또는 정산이 진행되었을 수 있으니 재시도 전에 확인해 주세요.';
  }
  return FAILED_MESSAGE;
}
function formatFailure(r) {
  const code = String(r?.code || 'FAILED').slice(0, 40);
  const billing = pickBilling(r);
  const message = typeof r?.message === 'string' && r.message.trim() ? r.message.slice(0, 400) : defaultErrorMessage(code, billing);
  return {code, message, ...billing};
}
const MAX_REPLY_BYTES = 24 * 1024 * 1024;
const MAX_FRAME_BYTES = 4 * 1024 * 1024;
const MAX_BATCH_SIZE = 100;
const CONNECT_MS = 4_000;
const CANCEL_GRACE_MS = 2_500;
const WRITE_TOOLS = new Set(['generate_design', 'revise_design']);
const TIMEOUT_MS = Object.freeze({get_design_context: 30_000, list_recent_designs: 30_000, check_design_slop: 30_000, generate_design: 15 * 60_000, revise_design: 10 * 60_000});
const FORMATS = ['landing', 'webapp', 'mobile', 'slides'];

const TOOLS = Object.freeze([
  {name: 'get_design_context', description: '솔리오 사업계획서 정본 요약, 확정 브랜드 키트, 고른 참고 디자인 신호, 피해야 할 디자인 규칙을 돌려줍니다. 화면을 만들기 전에 먼저 부르세요.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false}},
  {name: 'generate_design', description: '정본과 브랜드 키트, 참고 디자인을 바탕으로 자립형 HTML 시안을 만들고 솔리오 디자인실에 저장합니다.',
    inputSchema: {type: 'object', properties: {
      format: {type: 'string', enum: FORMATS, description: 'landing, webapp, mobile, slides 중 하나'},
      brief: {type: 'string', maxLength: 2000, description: '만들 화면을 한두 문장으로'},
      count: {type: 'integer', minimum: 1, maximum: 2},
      includeImages: {type: 'boolean', description: '회원이 솔리오에서 허용했을 때만 맞춤 이미지를 만듭니다'},
      slopCheck: {type: 'boolean'},
      returnReact: {type: 'boolean'},
    }, required: ['format'], additionalProperties: false}},
  {name: 'revise_design', description: '저장된 시안을 고칠 점에 맞춰 고치고 새 판으로 저장합니다.',
    inputSchema: {type: 'object', properties: {
      designId: {type: 'string', maxLength: 80},
      instruction: {type: 'string', maxLength: 2000},
      returnReact: {type: 'boolean'},
    }, required: ['designId', 'instruction'], additionalProperties: false}},
  {name: 'check_design_slop', description: 'HTML 시안을 규칙으로만 점검합니다(AI 호출 없음, 200KB 이하). 뻔한 배치, 낮은 대비, 외부 자원, 반응형 누락을 찾습니다.',
    inputSchema: {type: 'object', properties: {
      html: {type: 'string', maxLength: 200 * 1024},
      format: {type: 'string', enum: FORMATS},
    }, required: ['html'], additionalProperties: false}},
  {name: 'list_recent_designs', description: '솔리오 디자인실의 최근 시안 목록과 점수, 형식을 돌려줍니다.',
    inputSchema: {type: 'object', properties: {limit: {type: 'integer', minimum: 1, maximum: 20}}, additionalProperties: false}},
].map(t => Object.freeze(t)));
const TOOL_NAMES = new Set(TOOLS.map(t => t.name));

/* 본체가 여는 소켓 이름과 같은 규칙. 환경 변수가 우선이다 */
function defaultSocketPath(userDataHash, platform = process.platform) {
  if (!/^[0-9a-f]{16}$/.test(String(userDataHash || ''))) return '';
  if (platform === 'win32') return `\\\\.\\pipe\\synk-solio-design-${userDataHash}`;
  const uid = typeof os.userInfo === 'function' ? (() => { try { return os.userInfo().uid; } catch { return 'user'; } })() : 'user';
  return path.join('/tmp', `synk-design-${uid}`, `${userDataHash}.sock`);
}

/*
 * v2 소켓 대화(GE1 · GD1 · GD2 · GD6 · GF9 · GF10 · GF17):
 *   ① 본체 → 프록시 {v:2, type:'hello', serverNonce}
 *   ② 프록시 → 본체 {v:2, type:'auth', tokenLookup: sha256('synk-design-lookup:' + token).slice(0, 32), clientNonce}
 *   ③ 본체 → 프록시 {v:2, type:'challenge', serverProof: HMAC(server_mac_key, 'server:' + serverNonce + ':' + clientNonce + ':' + tokenLookup)}
 *      - serverProof를 확인하기 전에는 상대의 error code · message를 절대 전달하지 않고 고정 오류(AUTH_UNVERIFIED)로 끊는다(GF10).
 *   ④ 프록시 → 본체 {v:2, type:'call', id, tool, args, sig: Ed25519('call:' + serverNonce + ':' + clientNonce + ':' + id + ':' + tool + ':' + sha256(canonicalJson(args)))}
 *   ⑤ 본체 → 프록시 {v:2, type:'result', id, result, serverProof: HMAC(server_mac_key, 'result:' + serverNonce + ':' + clientNonce + ':' + id + ':' + sha256(canonicalJson(result)))}
 *   ⑥ 취소: signal이 끊기면 call 뒤에는 Ed25519 서명된 {v:2, type:'cancel', id, sig}를 보내고 닫는다.
 */
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const sha256Hex = v => createHash('sha256').update(String(v), 'utf8').digest('hex');
const hmacHex = (key, msg) => createHmac('sha256', String(key)).update(String(msg), 'utf8').digest('hex');
const tokenLookup = token => sha256Hex('synk-design-lookup:' + String(token)).slice(0, 32);
const serverMacKey = token => sha256Hex('synk-design-server-mac:' + String(token));
function deriveClientKeyPair(token) {
  const seed = createHash('sha256').update('synk-design-ed25519:' + String(token), 'utf8').digest();
  const privKey = createPrivateKey({key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8'});
  const pubDer = createPublicKey(privKey).export({format: 'der', type: 'spki'}).toString('base64');
  return {privKey, pubDer};
}
function canonicalJson(v) {
  if (v && typeof v === 'object' && typeof v.toJSON === 'function') v = v.toJSON();
  if (v === null || v === undefined || typeof v === 'function' || typeof v === 'symbol') return 'null';
  if (typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (typeof v === 'object') {
    const parts = [];
    for (const k of Object.keys(v).sort()) {
      let val = v[k];
      if (val && typeof val === 'object' && typeof val.toJSON === 'function') val = val.toJSON();
      if (val === undefined || typeof val === 'function' || typeof val === 'symbol') continue;
      parts.push(JSON.stringify(k) + ':' + canonicalJson(val));
    }
    return '{' + parts.join(',') + '}';
  }
  return 'null';
}
function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !/^[0-9a-f]{64}$/.test(a) || !/^[0-9a-f]{64}$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}
const NONCE = /^[0-9a-f]{64}$/;
function callDesktop({socketPath, token, tool, args, timeoutMs = 30_000, cancelGraceMs = CANCEL_GRACE_MS, connect = net.createConnection, signal = null}) {
  return new Promise(resolve => {
    if (!socketPath || !token) { resolve({ok: false, code: 'OFFLINE', message: OFFLINE_MESSAGE}); return; }
    if (signal?.aborted) { resolve({ok: false, code: 'CANCELLED', message: CANCELLED_MESSAGE}); return; }
    let settled = false, connected = false, cancelled = false, size = 0, timer = null, stage = 'hello', serverNonce = null, called = false, serverVerified = false;
    let chunks = [], chunksLen = 0;
    const id = randomUUID();
    const lookup = tokenLookup(token);
    const macKey = serverMacKey(token);
    const {privKey} = deriveClientKeyPair(token);
    const clientNonce = randomBytes(32).toString('hex');
    const callArgs = args ?? {};
    const slow = {ok: false, code: 'TIMEOUT', message: '솔리오가 시간 안에 답하지 않았습니다. 잠시 후 다시 시도해 주세요.'};
    const offline = {ok: false, code: 'OFFLINE', message: OFFLINE_MESSAGE};
    const badReply = {ok: false, code: 'BAD_REPLY', message: '솔리오의 답을 읽지 못했습니다.'};
    const mismatch = {ok: false, code: 'SOLIO_IDENTITY_MISMATCH', message: IDENTITY_MESSAGE};
    const unverified = {ok: false, code: 'AUTH_UNVERIFIED', message: AUTH_UNVERIFIED_MESSAGE};
    const cancelledReply = {ok: false, code: 'CANCELLED', message: CANCELLED_MESSAGE};
    const arm = (ms, value) => { clearTimeout(timer); timer = setTimeout(() => done(value), ms); timer.unref?.(); };
    const socket = connect(socketPath);
    const onAbort = () => {
      if (settled || cancelled) return;
      cancelled = true;
      if (called && serverVerified && serverNonce && !socket.destroyed) {
        const isWrite = WRITE_TOOLS.has(tool);
        try {
          const sig = sign(null, Buffer.from('cancel:' + serverNonce + ':' + clientNonce + ':' + id, 'utf8'), privKey).toString('base64');
          const frame = JSON.stringify({v: 2, type: 'cancel', id, sig}) + '\n';
          if (isWrite) socket.write(frame);
          else socket.end(frame);
        } catch { /* closed */ }
        // Q56 / GA38: 쓰기 호출 취소 시 본체가 이미 저장을 마쳤다면 최종 result 프레임을 짧게 기다려 시안 ID를 보존한다
        if (isWrite && cancelGraceMs > 0) {
          arm(cancelGraceMs, cancelledReply);
          return;
        }
      }
      done(cancelledReply, !(called && serverVerified));
    };
    function done(value, destroy = true) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      if (destroy) { try { socket.destroy(); } catch { /* closed */ } }
      else setTimeout(() => { try { socket.destroy(); } catch { /* closed */ } }, 200).unref?.();
      resolve(value);
    }
    signal?.addEventListener?.('abort', onAbort, {once: true});
    arm(CONNECT_MS, offline);
    const write = obj => { try { socket.write(JSON.stringify(obj) + '\n'); } catch { done(offline); } };
    function onLine(line) {
      let msg;
      try { msg = JSON.parse(line); } catch { done(serverVerified ? badReply : unverified); return; }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.v !== 2) { done(serverVerified ? badReply : unverified); return; }
      if (!serverVerified) {
        // GF10: serverProof 검증 전에는 상대가 보낸 error code · message를 절대 전달하지 않는다
        if (msg.type === 'error') { done(unverified); return; }
        if (stage === 'hello') {
          if (msg.type !== 'hello' || typeof msg.serverNonce !== 'string' || !NONCE.test(msg.serverNonce)) { done(unverified); return; }
          serverNonce = msg.serverNonce;
          stage = 'challenge';
          write({v: 2, type: 'auth', tokenLookup: lookup, clientNonce});
          return;
        }
        if (stage === 'challenge') {
          if (msg.type !== 'challenge') { done(unverified); return; }
          const expected = hmacHex(macKey, 'server:' + serverNonce + ':' + clientNonce + ':' + lookup);
          if (!sameHex(msg.serverProof, expected)) { done(mismatch); return; }
          serverVerified = true;
          stage = 'result';
          called = true;
          arm(timeoutMs, slow);
          const payload = 'call:' + serverNonce + ':' + clientNonce + ':' + id + ':' + tool + ':' + sha256Hex(canonicalJson(callArgs));
          const sig = sign(null, Buffer.from(payload, 'utf8'), privKey).toString('base64');
          write({v: 2, type: 'call', id, tool, args: callArgs, sig});
          return;
        }
        done(unverified);
        return;
      }
      if (msg.type === 'error') {
        const code = typeof msg.code === 'string' ? msg.code.slice(0, 40) : '';
        const message = typeof msg.message === 'string' ? msg.message : '';
        const expectedErr = hmacHex(macKey, 'error:' + serverNonce + ':' + clientNonce + ':' + code + ':' + sha256Hex(message));
        if (!code || !sameHex(msg.serverProof, expectedErr)) { done(badReply); return; }
        done({ok: false, ...formatFailure({code, message})});
        return;
      }
      if (msg.type !== 'result' || msg.id !== id || !msg.result || typeof msg.result !== 'object' || Array.isArray(msg.result)) { done(badReply); return; }
      // GF9: result 프레임의 serverProof를 검증한 뒤에만 결과를 수용한다
      const expectedResult = hmacHex(macKey, 'result:' + serverNonce + ':' + clientNonce + ':' + id + ':' + sha256Hex(canonicalJson(msg.result)));
      if (!sameHex(msg.serverProof, expectedResult)) { done(mismatch); return; }
      const r = msg.result;
      // GG4: 과금 · 정산 메타를 보존하고 메시지 누락 시 실제 오류 코드에 맞는 안내를 쓴다
      done(r.ok === true ? {ok: true, result: r.result} : {ok: false, ...formatFailure(r)});
    }
    socket.once('connect', () => { connected = true; arm(CONNECT_MS, offline); });
    // GF17: 매 청크마다 Buffer.concat을 반복하지 않고 배열에 쌓아 새 청크에서만 개행을 찾는다(O(N))
    socket.on('data', rawChunk => {
      if (settled) return;
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk, 'utf8');
      size += chunk.length;
      if (size > MAX_REPLY_BYTES) { done({ok: false, code: 'REPLY_TOO_LARGE', message: '솔리오의 답이 너무 커서 받지 않았습니다.'}); return; }
      let offset = 0;
      while (!settled && offset < chunk.length) {
        const nl = chunk.indexOf(0x0a, offset);
        if (nl < 0) {
          const tail = offset === 0 ? chunk : chunk.subarray(offset);
          chunks.push(tail);
          chunksLen += tail.length;
          break;
        }
        const part = chunk.subarray(offset, nl);
        let line;
        if (chunks.length) {
          if (part.length) chunks.push(part);
          line = Buffer.concat(chunks, chunksLen + part.length).toString('utf8');
          chunks = [];
          chunksLen = 0;
        } else {
          line = part.toString('utf8');
        }
        offset = nl + 1;
        onLine(line);
      }
    });
    socket.on('error', () => done(cancelled ? cancelledReply : offline));
    socket.on('close', () => done(cancelled ? cancelledReply : connected ? (stage === 'result' ? {ok: false, code: 'CLOSED', message: OFFLINE_MESSAGE} : offline) : offline));
  });
}

const textResult = (value, isError = false) => ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2)}], ...(isError ? {isError: true} : {})});
/* GE4: 요청 id는 문자열이나 유한한 수만 */
const validId = id => typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id));
const invalidRequest = (id = null) => ({jsonrpc: '2.0', id: validId(id) ? id : null, error: {code: -32600, message: 'Invalid Request'}});

function createProxyHandler({socketPath = process.env.SYNK_DESIGN_SOCKET_PATH || '', token = process.env.SYNK_DESIGN_TOKEN || '', connect} = {}) {
  async function handleSingle(msg, signal) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return invalidRequest(msg && typeof msg === 'object' ? msg.id : null);
    }
    const isNote = msg.method.startsWith('notifications/');
    if (isNote) return null;
    // GE4: 알림이 아닌 요청은 유효한 id가 있어야 한다(본체로 넘기지 않는다)
    if (!validId(msg.id)) return invalidRequest(null);
    const reply = result => ({jsonrpc: '2.0', id: msg.id, result});
    const error = (code, message) => ({jsonrpc: '2.0', id: msg.id, error: {code, message}});
    switch (msg.method) {
      case 'initialize': {
        // GE11: 지원 목록에 있는 버전만 그대로 돌려주고, 아니면 서버 기본 버전
        const asked = msg.params?.protocolVersion;
        return reply({protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : PROTOCOL_VERSION, capabilities: {tools: {listChanged: false}}, serverInfo: SERVER_INFO,
          instructions: '솔리오 디자인실 도구입니다. 화면을 만들기 전에 get_design_context를 먼저 부르세요. 솔리오 PC 앱이 켜져 있고 로그인되어 있어야 합니다.'});
      }
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({tools: TOOLS});
      case 'tools/call': {
        const name = msg.params?.name;
        const rawArgs = msg.params?.arguments ?? {};
        if (!TOOL_NAMES.has(name)) return error(-32602, 'Unknown tool');
        if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) return error(-32602, 'Invalid arguments');
        const args = name === 'generate_design' && rawArgs.brief === undefined ? {...rawArgs, brief: ''} : rawArgs;
        const res = await callDesktop({socketPath, token, tool: name, args, timeoutMs: TIMEOUT_MS[name], connect, signal});
        if (res.ok === true) return reply(textResult(res.result ?? {}));
        return reply(textResult(formatFailure(res), true));
      }
      default:
        return error(-32601, 'Method not found');
    }
  }
  async function handleMessage(msg, {signal = null} = {}) {
    // GF12: JSON-RPC 2.0 배치 요청(배열) 지원(MCP 2025-03-26)
    if (Array.isArray(msg)) {
      if (msg.length === 0 || msg.length > MAX_BATCH_SIZE) return invalidRequest(null);
      const out = await Promise.all(msg.map(item => handleSingle(item, signal)));
      const replies = out.filter(r => r !== null && r !== undefined);
      return replies.length ? replies : null;
    }
    return handleSingle(msg, signal);
  }
  return {handleMessage, handleSingle};
}

/*
 * GE3: 전역 직렬 줄을 두지 않는다. 요청마다 따로 처리해 generate_design 도중에도 ping · 목록 · 문맥 · 취소가 바로 답한다
 * (생성 · 수정 직렬화는 본체의 회원 단위 락이 맡는다).
 * GE2: notifications/cancelled는 줄 없이 바로 처리해 그 요청의 AbortController를 끊고, 그 요청의 답은 보내지 않는다.
 * GE12 · GF16: 줄바꿈 프레임과 Content-Length 프레임 모두 4MiB 초과를 안전하게 건너뛰고 다음 프레임 경계를 유지한다.
 * GF11: stdin end · close 시 진행 중 모든 요청을 중단하고 본체에 서명된 cancel을 보낸다.
 */
function startStdioServer({stdin = process.stdin, stdout = process.stdout, stderr = process.stderr, socketPath, token, connect} = {}) {
  const handler = createProxyHandler({socketPath: socketPath ?? process.env.SYNK_DESIGN_SOCKET_PATH ?? '', token: token ?? process.env.SYNK_DESIGN_TOKEN ?? '', connect});
  let buffer = Buffer.alloc(0);
  let mode = 'auto';
  let droppingLine = false;
  let discardBytes = 0;
  let stdinClosed = false;
  const inflight = new Map();
  const activeControllers = new Set();
  const running = new Set();
  const keyOf = id => `${typeof id}:${id}`;
  const send = (obj, framed) => {
    if (!obj || stdinClosed) return;
    const body = JSON.stringify(obj);
    stdout.write(framed ? `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}` : `${body}\n`);
  };
  const tooLarge = framed => send({jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Request too large'}}, framed);
  const handleCancelNote = item => {
    if (item && typeof item === 'object' && !Array.isArray(item) && item.jsonrpc === '2.0' && item.method === 'notifications/cancelled') {
      const target = item.params?.requestId;
      if (validId(target)) inflight.get(keyOf(target))?.abort();
      return true;
    }
    return false;
  };
  const runSingleItem = (item) => {
    if (handleCancelNote(item)) return Promise.resolve(null);
    const ctrl = new AbortController();
    const key = item && typeof item === 'object' && !Array.isArray(item) && validId(item.id) && typeof item.method === 'string' && !item.method.startsWith('notifications/') ? keyOf(item.id) : null;
    activeControllers.add(ctrl);
    if (key) inflight.set(key, ctrl);
    return (async () => {
      try {
        const out = await handler.handleSingle(item, ctrl.signal);
        const committedWrite = item?.method === 'tools/call' && WRITE_TOOLS.has(item?.params?.name) && out?.result && out.result.isError !== true;
        return ctrl.signal.aborted && !committedWrite ? null : out;
      } catch (err) {
        stderr.write(`[synk-design-mcp] INTERNAL_ERROR ${String(err?.code || 'UNKNOWN').replace(/[^A-Z0-9_]/gi, '').slice(0, 40)}\n`);
        return item && typeof item === 'object' && !Array.isArray(item) && item.id !== undefined && !ctrl.signal.aborted
          ? {jsonrpc: '2.0', id: validId(item.id) ? item.id : null, error: {code: -32603, message: 'Internal error'}}
          : null;
      } finally {
        activeControllers.delete(ctrl);
        if (key && inflight.get(key) === ctrl) inflight.delete(key);
      }
    })();
  };
  const dispatch = (raw, framed) => {
    if (stdinClosed) return;
    let parsed;
    try { parsed = JSON.parse(raw); } catch { send({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}}, framed); return; }
    // GF12: 배치 요청 처리
    if (Array.isArray(parsed)) {
      if (parsed.length === 0 || parsed.length > MAX_BATCH_SIZE) { send(invalidRequest(null), framed); return; }
      const job = (async () => {
        const results = await Promise.all(parsed.map(item => runSingleItem(item)));
        const replies = results.filter(r => r !== null && r !== undefined);
        if (replies.length && !stdinClosed) send(replies, framed);
      })();
      running.add(job);
      job.finally(() => running.delete(job));
      return;
    }
    if (handleCancelNote(parsed)) return;
    const job = (async () => {
      const out = await runSingleItem(parsed);
      if (out && !stdinClosed) send(out, framed);
    })();
    running.add(job);
    job.finally(() => running.delete(job));
  };
  const pump = () => {
    while (buffer.length && !stdinClosed) {
      if (discardBytes > 0) {
        if (buffer.length <= discardBytes) {
          discardBytes -= buffer.length;
          buffer = Buffer.alloc(0);
          break;
        }
        buffer = buffer.subarray(discardBytes);
        discardBytes = 0;
        continue;
      }
      if (droppingLine) {
        const nl = buffer.indexOf(0x0a);
        if (nl < 0) { buffer = Buffer.alloc(0); break; }
        buffer = buffer.subarray(nl + 1);
        droppingLine = false;
        continue;
      }
      let start = 0;
      while (start < buffer.length && [0x0d, 0x0a, 0x20, 0x09].includes(buffer[start])) start++;
      if (start) buffer = buffer.subarray(start);
      if (!buffer.length) break;
      const preview = buffer.subarray(0, 64).toString('ascii').toLowerCase();
      const header = preview.startsWith('content-length:') || preview.startsWith('content-type:');
      if (mode === 'content-length' || (mode === 'auto' && header)) {
        const crlf = buffer.indexOf('\r\n\r\n');
        const lf = buffer.indexOf('\n\n');
        const useCrlf = crlf >= 0 && (lf < 0 || crlf < lf);
        const sep = useCrlf ? crlf : lf;
        const sepLen = useCrlf ? 4 : 2;
        if (sep < 0) { if (buffer.length > 4096) buffer = Buffer.alloc(0); break; }
        const m = buffer.subarray(0, sep).toString('ascii').match(/content-length:\s*(\d+)/i);
        if (!m) { buffer = buffer.subarray(sep + sepLen); continue; }
        const len = Number(m[1]);
        if (!Number.isSafeInteger(len) || len < 0) { buffer = Buffer.alloc(0); tooLarge(true); break; }
        // GF16: Content-Length가 상한을 넘어도 버퍼 전체를 비우지 않고 남은 본문 바이트(discardBytes)만 정확히 건너뛴다
        if (len > MAX_FRAME_BYTES) {
          mode = 'content-length';
          tooLarge(true);
          const bodyStart = sep + sepLen;
          const available = buffer.length - bodyStart;
          if (available >= len) {
            buffer = buffer.subarray(bodyStart + len);
            continue;
          }
          discardBytes = len - available;
          buffer = Buffer.alloc(0);
          break;
        }
        if (buffer.length < sep + sepLen + len) break;
        mode = 'content-length';
        const body = buffer.subarray(sep + sepLen, sep + sepLen + len).toString('utf8');
        buffer = buffer.subarray(sep + sepLen + len);
        dispatch(body, true);
      } else {
        const nl = buffer.indexOf(0x0a);
        if (nl < 0) {
          if (buffer.length > MAX_FRAME_BYTES) { buffer = Buffer.alloc(0); droppingLine = true; tooLarge(false); }
          break;
        }
        if (nl > MAX_FRAME_BYTES) { buffer = buffer.subarray(nl + 1); tooLarge(false); continue; }
        const line = buffer.subarray(0, nl).toString('utf8').trim();
        buffer = buffer.subarray(nl + 1);
        if (line) { mode = 'ndjson'; dispatch(line, false); }
      }
    }
  };
  // GF11: 호스트가 stdin을 닫고 종료하면 진행 중 모든 요청을 중단해 서명된 cancel을 보내고 유료 생성을 멈춘다
  const abortAllInflight = () => {
    if (stdinClosed) return;
    stdinClosed = true;
    buffer = Buffer.alloc(0);
    for (const ctrl of [...activeControllers]) {
      try { ctrl.abort(); } catch { /* ignore */ }
    }
    for (const ctrl of [...inflight.values()]) {
      try { ctrl.abort(); } catch { /* ignore */ }
    }
  };
  stdin.on('data', raw => {
    if (stdinClosed) return;
    const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, 'utf8');
    if (discardBytes > 0 && buffer.length === 0) {
      if (chunk.length <= discardBytes) { discardBytes -= chunk.length; return; }
      buffer = chunk.subarray(discardBytes);
      discardBytes = 0;
    } else {
      buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    }
    pump();
  });
  stdin.on('end', abortAllInflight);
  stdin.on('close', abortAllInflight);
  const drain = async () => { while (running.size) await Promise.allSettled([...running]); };
  return {handler, drain, inflight};
}

if (require.main === module) {
  try { startStdioServer(); } catch (err) {
    process.stderr.write(`[synk-design-mcp] BOOT_ERROR ${String(err?.code || 'UNKNOWN').replace(/[^A-Z0-9_]/gi, '').slice(0, 40)}\n`);
    process.exitCode = 1;
  }
}

module.exports = {TOOLS, OFFLINE_MESSAGE, AUTH_UNVERIFIED_MESSAGE, PROTOCOL_VERSION, SUPPORTED_PROTOCOLS, MAX_FRAME_BYTES, defaultSocketPath, callDesktop, createProxyHandler, startStdioServer, tokenLookup, serverMacKey, deriveClientKeyPair, canonicalJson, hmacHex, sha256Hex};
