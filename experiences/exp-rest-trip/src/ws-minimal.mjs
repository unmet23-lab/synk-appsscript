// 외부 패키지 없는 RFC 6455 WebSocket(서버와 시험용 클라이언트). 궤도 04와 같은 최소 모듈
// 지원: HTTP/HTTPS upgrade 핸드셰이크, 마스킹, 길이 7비트, 16비트(126), 64비트(127), TCP 조각 버퍼,
// 이어 붙는 조각 프레임, Ping→Pong, Close, 브로드캐스트.

import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 1 << 20; // 1MB 넘는 메시지는 받지 않는다
export const OPEN = 1, CLOSING = 2, CLOSED = 3;
const EMPTY = Buffer.alloc(0);
const MAX_CLOSE_REASON = 123; // 제어 프레임 본문 125바이트 - 닫는 코드 2바이트
const CLOSE_GRACE_MS = 1000;  // Close를 주고받은 뒤 상대가 TCP를 닫지 않으면 이만큼 기다리고 끊는다

// 닫는 사유를 UTF-8 바이트 123 이하로, 글자 중간을 자르지 않게 줄인다
export function closeReasonBytes(reason) {
  let out = Buffer.from(String(reason ?? ''), 'utf8');
  if (out.length <= MAX_CLOSE_REASON) return out;
  let end = MAX_CLOSE_REASON;
  // 잘린 자리가 다음 바이트(10xxxxxx) 앞이면 그 글자의 첫 바이트까지 물러난다
  while (end > 0 && (out[end] & 0xc0) === 0x80) end--;
  return out.subarray(0, end);
}

export function acceptKey(key) {
  return createHash('sha1').update(key + GUID).digest('base64');
}

export function encodeFrame(opcode, payload, mask = false) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload ?? '');
  const len = body.length;
  let head;
  if (len <= 125) { head = Buffer.alloc(2); head[1] = len; }
  else if (len <= 0xffff) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = 0x80 | (opcode & 0x0f);
  if (!mask) return Buffer.concat([head, body]);
  head[1] |= 0x80;
  const key = randomBytes(4);
  const out = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) out[i] = body[i] ^ key[i & 3];
  return Buffer.concat([head, key, out]);
}

// 버퍼 앞에서 완성된 프레임 하나를 꺼낸다. 덜 왔으면 null
export function decodeFrame(buf) {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  const rsv = buf[0] & 0x70;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let off = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2); off = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    const big = buf.readBigUInt64BE(2);
    if (big > BigInt(MAX_MESSAGE)) return { error: 1009 };
    len = Number(big); off = 10;
  }
  if (len > MAX_MESSAGE) return { error: 1009 };
  const need = off + (masked ? 4 : 0) + len;
  if (buf.length < need) return null;
  let payload = buf.subarray(off + (masked ? 4 : 0), need);
  if (masked) {
    const key = buf.subarray(off, off + 4);
    const out = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) out[i] = payload[i] ^ key[i & 3];
    payload = out;
  } else {
    payload = Buffer.from(payload);
  }
  return { fin, rsv, opcode, masked, payload, size: need };
}

export class WsConnection extends EventEmitter {
  constructor(socket, { isClient = false, head } = {}) {
    super();
    this.socket = socket;
    this.isClient = isClient;
    this.readyState = OPEN;
    this.buf = Buffer.alloc(0);
    this.fragments = null;
    this.fragOpcode = 0;
    this.fragBytes = 0;
    this.closeTimer = null;
    socket.setNoDelay?.(true);
    // 업그레이드와 함께 온 첫 바이트(head)는 data 듣기를 걸기 전에 동기로 버퍼 맨 앞에 둔다.
    // 뒤이어 오는 소켓 data는 항상 그 뒤에 붙으므로 프레임 바이트 순서가 뒤집히지 않는다.
    // 해석(메시지 내보내기)만 마이크로태스크로 미뤄, 만든 쪽이 message 듣기를 건 뒤에 나가게 한다.
    if (head && head.length) {
      this.buf = Buffer.from(head);
      queueMicrotask(() => this.#onData(EMPTY));
    }
    socket.on('data', (d) => this.#onData(d));
    socket.on('close', () => this.#finish());
    // HTTP 서버 소켓은 반쯤 열림(allowHalfOpen)이라 상대가 FIN만 보내면 닫히지 않는다. 바로 닫아 접속 목록에서 뺀다.
    socket.on('end', () => { socket.destroy(); this.#finish(); });
    socket.on('error', (e) => { this.emit('error', e); this.#finish(); });
  }

  #onData(chunk) {
    // 닫는 중이거나 닫힌 뒤에 오는 데이터 프레임은 처리하지 않고 버린다
    if (this.readyState !== OPEN) { this.buf = EMPTY; return; }
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    // 1MB 상한은 프레임 머리의 길이만 보고 본문이 다 오기 전에 바로 끊는다(decodeFrame의 error)
    while (this.readyState === OPEN) {
      const f = decodeFrame(this.buf);
      if (!f) break;
      if (f.error) { this.buf = EMPTY; return this.close(f.error, 'too big'); }
      this.buf = this.buf.subarray(f.size);
      // 손님 쪽에서 오는 프레임은 반드시 가려져(masked) 있어야 한다
      if (!this.isClient && !f.masked) return this.close(1002, 'unmasked');
      if (f.rsv) return this.close(1002, 'rsv');
      this.#onFrame(f);
    }
  }

  #onFrame({ fin, opcode, payload }) {
    // 정의되지 않은 데이터(0x3~0x7), 제어(0xB~0xF) opcode는 프로토콜 오류다
    if ((opcode >= 0x3 && opcode <= 0x7) || opcode >= 0xb) return this.close(1002, 'reserved opcode');
    if (opcode >= 0x8) {
      if (!fin || payload.length > 125) return this.close(1002, 'bad control');
      if (opcode === 0x9) { this.#write(0xa, payload); this.emit('ping', payload); }
      else if (opcode === 0xa) this.emit('pong', payload);
      else if (opcode === 0x8) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        if (this.readyState === OPEN) { this.readyState = CLOSING; this.#write(0x8, payload.length >= 2 ? payload.subarray(0, 2) : Buffer.alloc(0)); }
        this.closeCode = code;
        this.closeReason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
        this.socket.end();
        // 상대가 Close만 보내고 TCP를 닫지 않아도 접속 목록에 남지 않게 정해진 시간 뒤 끊는다
        this.#armCloseTimer();
      }
      return;
    }
    if (opcode === 0x0) {
      if (!this.fragments) return this.close(1002, 'stray continuation');
      this.fragments.push(payload);
      this.fragBytes += payload.length;
    } else {
      if (this.fragments) return this.close(1002, 'interleaved');
      this.fragments = [payload];
      this.fragOpcode = opcode;
      this.fragBytes = payload.length;
    }
    // 조각마다 전체를 다시 더하지 않고 누적 바이트 수로 상한을 본다
    if (this.fragBytes > MAX_MESSAGE) { this.fragments = null; this.fragBytes = 0; return this.close(1009, 'too big'); }
    if (!fin) return;
    const data = Buffer.concat(this.fragments, this.fragBytes);
    const op = this.fragOpcode;
    this.fragments = null;
    this.fragBytes = 0;
    if (op === 0x1) this.emit('message', data.toString('utf8'), false);
    else if (op === 0x2) this.emit('message', data, true);
    else this.close(1003, 'bad opcode');
  }

  #write(opcode, payload) {
    if (this.socket.destroyed || !this.socket.writable) return false;
    this.socket.write(encodeFrame(opcode, payload, this.isClient));
    return true;
  }

  send(data) {
    if (this.readyState !== OPEN) return false;
    return typeof data === 'string' ? this.#write(0x1, Buffer.from(data, 'utf8')) : this.#write(0x2, data);
  }

  sendJson(obj) { return this.send(JSON.stringify(obj)); }
  ping(data = '') { return this.readyState === OPEN && this.#write(0x9, Buffer.from(data)); }

  close(code = 1000, reason = '') {
    if (this.readyState !== OPEN) return;
    this.readyState = CLOSING;
    const r = closeReasonBytes(reason);
    const p = Buffer.alloc(2 + r.length);
    p.writeUInt16BE(code, 0); r.copy(p, 2);
    this.#write(0x8, p);
    this.closeCode = code;
    this.#armCloseTimer();
    this.socket.end();
  }

  #armCloseTimer() {
    if (this.closeTimer) return;
    this.closeTimer = setTimeout(() => this.socket.destroy(), CLOSE_GRACE_MS);
    this.closeTimer.unref?.();
  }

  terminate() { this.socket.destroy(); this.#finish(); }

  #finish() {
    if (this.closeTimer) { clearTimeout(this.closeTimer); this.closeTimer = null; }
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.emit('close', this.closeCode ?? 1006);
  }
}

/**
 * HTTP/HTTPS 서버에 WebSocket을 붙인다.
 * onConnection(ws, req, url)이 false를 돌려주면 연결을 닫는다.
 * verify(req, url)가 숫자(HTTP 상태)를 돌려주면 핸드셰이크 전에 거절한다.
 */
export function attachWebSocket(server, { path = '/ws', verify, onConnection } = {}) {
  const clients = new Set();
  server.on('upgrade', (req, socket, head) => {
    // 거절 응답을 쓰는 사이 손님 쪽이 연결을 끊어(RST) 나는 오류가 프로세스를 죽이지 않게 한다
    socket.on('error', () => {});
    let url;
    try { url = new URL(req.url, 'http://local'); } catch { socket.destroy(); return; }
    const reject = (status, text) => {
      socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    };
    if (url.pathname !== path) return reject(404, 'Not Found');
    const key = req.headers['sec-websocket-key'];
    if ((req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key || req.headers['sec-websocket-version'] !== '13') {
      return reject(400, 'Bad Request');
    }
    const denied = verify ? verify(req, url) : 0;
    if (denied) return reject(denied, http.STATUS_CODES[denied] || 'Bad Request');
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey(key)}`,
      '', '',
    ].join('\r\n'));
    const ws = new WsConnection(socket, { head });
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => {});
    if (onConnection && onConnection(ws, req, url) === false) ws.close(1008, 'policy');
  });
  return {
    clients,
    broadcast(data, filter) {
      const text = typeof data === 'string' ? data : JSON.stringify(data);
      for (const ws of clients) if (!filter || filter(ws)) ws.send(text);
    },
    closeAll(code = 1001) { for (const ws of clients) ws.close(code, 'server closing'); },
  };
}

/**
 * 시험용 클라이언트. 받은 메시지를 쌓아 두고 waitFor로 기다린다.
 * @param {string} url ws:// 또는 wss://
 * @param {{ rejectUnauthorized?: boolean, ca?: string|Buffer, timeoutMs?: number }} opts
 */
export function connectWsClient(url, { rejectUnauthorized = true, ca, timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const secure = u.protocol === 'wss:';
    const key = randomBytes(16).toString('base64');
    const req = (secure ? https : http).request({
      host: u.hostname.replace(/^\[|\]$/g, ''), // IPv6 주소는 대괄호를 벗겨야 이름 찾기로 빠지지 않는다
      port: u.port || (secure ? 443 : 80),
      path: u.pathname + u.search,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': '13' },
      ...(secure ? { rejectUnauthorized, ca, servername: isIP(u.hostname.replace(/^\[|\]$/g, '')) ? undefined : u.hostname } : {}),
    });
    const timer = setTimeout(() => { req.destroy(new Error('ws connect timeout')); }, timeoutMs);
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    req.on('response', (res) => { clearTimeout(timer); res.resume(); reject(new Error(`ws upgrade refused: ${res.statusCode}`)); });
    req.on('upgrade', (res, socket, head) => {
      clearTimeout(timer);
      if (res.headers['sec-websocket-accept'] !== acceptKey(key)) { socket.destroy(); reject(new Error('bad accept key')); return; }
      const ws = new WsConnection(socket, { isClient: true, head });
      const inbox = [];
      const waiters = new Set();
      ws.on('error', () => {});
      ws.on('message', (text) => {
        let msg; try { msg = JSON.parse(text); } catch { msg = text; }
        const entry = { msg, atMs: performance.now() };
        inbox.push(entry);
        for (const w of waiters) if (w.pred(msg)) { waiters.delete(w); clearTimeout(w.t); w.resolve(entry); }
      });
      ws.inbox = inbox;
      // 이미 받은 것 가운데 since(받은 순번) 뒤의 것부터 찾고, 없으면 기다린다
      ws.waitFor = (pred, { timeoutMs: wait = 3000, since = 0 } = {}) => new Promise((res2, rej2) => {
        const hit = inbox.slice(since).find((e) => pred(e.msg));
        if (hit) return res2(hit);
        const w = { pred, resolve: res2, t: setTimeout(() => { waiters.delete(w); rej2(new Error('waitFor timeout')); }, wait) };
        waiters.add(w);
      });
      ws.json = (obj) => ws.send(JSON.stringify(obj));
      resolve(ws);
    });
    req.end();
  });
}
