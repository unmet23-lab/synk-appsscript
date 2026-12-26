'use strict';

// 사장님이 「보내기」를 누른 답장 한 통을 메일 서버에 넘긴다(SMTP, 465 포트 TLS). 표준 Node TLS만 쓴다.
// 답은 셋뿐이다. sent: 서버가 받았다고 했다. failed: 나가지 않은 것이 분명하다. unknown: 글을 넘긴 뒤 답이 끊겨 알 수 없다.
// unknown을 failed로 낮추면 같은 답장이 두 번 나간다. 끝을 알리는 점을 쓰기 시작한 뒤의 끊김은 모두 unknown이다.
// 오류에는 서버 응답, 비밀번호, 주소, 글을 넣지 않고 까닭의 이름(code)만 넣는다.
const tls = require('node:tls');

// 서버를 갈아 끼우면 다른 메일 서비스에도 쓴다. 주소와 포트는 네이버 메일 환경설정의 IMAP/SMTP 안내에 있는 값이다
const SERVERS = Object.freeze({ naver: Object.freeze({ host: 'smtp.naver.com', port: 465 }) });
const LINE = 4096, REPLY = 64 * 1024, CONTENT = 256 * 1024;
const WAIT = Object.freeze({ connect: 20000, reply: 30000, final: 120000 });

const stop = (code, later = false) => Object.assign(new Error('SMTP ' + code), { smtp: true, code, later });
const failed = (code, later = false) => ({ state: 'failed', code, later });

function openSocket({ host, port, signal, wait = WAIT.connect }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, minVersion: 'TLSv1.2', rejectUnauthorized: true });
    let reached = false;
    const end = error => {
      clearTimeout(timer); signal?.removeEventListener('abort', cancel); socket.destroy();
      // 서버에 닿은 뒤에 인증서나 암호화 방식이 맞지 않은 것은 다시 해도 같다. 끊긴 것은 잠시 뒤에 다시 해 볼 만하다
      const shut = reached && !!error?.code && !/^(?:ECONN|ETIMEDOUT|EPIPE|ENET|EHOST)/.test(error.code);
      reject(stop(shut ? 'MAIL_TLS' : 'MAIL_NETWORK', !shut));
    };
    const cancel = () => end();
    const timer = setTimeout(end, wait);
    signal?.addEventListener('abort', cancel, { once: true });
    socket.once('connect', () => { reached = true; });
    socket.once('error', end);
    socket.once('secureConnect', () => {
      clearTimeout(timer); signal?.removeEventListener('abort', cancel);
      resolve(socket); // 남겨 둔 error 처리기는 연결 뒤의 오류가 앱을 멈추지 않게 한다
    });
  });
}

// 한 접속의 대화. 답은 「250-…」으로 이어지는 여러 줄일 수 있고, 「250 …」이 마지막 줄이다. 세 자리 수 바로 뒤에 다른 글자가 붙은 줄은 답이 아니다
function talk(socket, signal) {
  const replies = [];
  let tail = '', lines = [], size = 0, broken = null, waiting = null;
  const wake = () => { const w = waiting; waiting = null; w?.(); };
  const end = error => { broken ||= error; wake(); };
  function feed(chunk) {
    if (broken) return;
    tail += chunk.toString('latin1');
    for (;;) {
      const at = tail.indexOf('\n');
      if (at < 0) break;
      const line = tail.slice(0, at).replace(/\r$/, '');
      tail = tail.slice(at + 1);
      size += line.length;
      const m = /^([2-5]\d\d)(?:([ -])(.*))?$/s.exec(line);
      if (!m || line.length > LINE || size > REPLY || lines.length && lines[0].code !== m[1]) return end(stop('MAIL_PROVIDER'));
      lines.push({ code: m[1], text: m[3] || '' });
      if (m[2] !== '-') { replies.push({ code: Number(m[1]), lines: lines.map(l => l.text) }); lines = []; size = 0; }
    }
    if (tail.length > LINE) return end(stop('MAIL_PROVIDER'));
    wake();
  }
  const closed = () => end(stop('MAIL_NETWORK', true)), aborted = () => end(stop('CANCELLED'));
  socket.on('data', feed);
  socket.on('error', closed);
  socket.on('close', closed);
  signal?.addEventListener('abort', aborted, { once: true });
  if (signal?.aborted) aborted();
  async function next(wait) {
    for (;;) {
      // 끊기기 앞에 이미 받은 답은 버리지 않는다
      if (replies.length) return replies.shift();
      if (broken) throw broken;
      await new Promise(resolve => {
        const timer = setTimeout(() => end(stop('MAIL_TIMEOUT', true)), wait);
        waiting = () => { clearTimeout(timer); resolve(); };
      });
    }
  }
  /* 묻지 않았는데 온 답이 남아 있으면 다음 말의 답으로 잘못 읽는다. 특히 남은 250을 「글을 받았다」로 읽으면 보내지 않은 것을 보냈다고 말하게 된다 */
  function send(text) {
    if (broken) throw broken;
    if (replies.length || tail || lines.length) throw stop(replies[0]?.code === 421 ? 'MAIL_BUSY' : 'MAIL_PROVIDER', replies[0]?.code === 421);
    socket.write(text, 'latin1');
  }
  return {
    next, send,
    async ask(text, wait) { send(text + '\r\n'); return next(wait); },
    done() {
      signal?.removeEventListener('abort', aborted);
      if (broken) { socket.destroy(); return; }
      try { socket.end('QUIT\r\n'); } catch { /* 이미 끊겼다 */ }
      const timer = setTimeout(() => socket.destroy(), 1000);
      timer.unref?.();
    },
  };
}

const plainAddress = v => typeof v === 'string' && v.length <= 254 && /^[\x21-\x7e]+@[\x21-\x7e]+$/.test(v) && !/[<>\s"\\,;:]/.test(v);
// 서버가 받지 않은 답. 4xx는 잠시 뒤에 되는 것이고, 5xx는 다시 해도 같다
const refuse = (reply, code) => stop(reply.code < 500 ? 'MAIL_BUSY' : code, reply.code < 500);
// 줄 앞의 점은 하나 더 붙인다. 붙이지 않으면 서버가 글의 끝으로 읽는다
const stuffed = data => (data.endsWith('\r\n') ? data : data + '\r\n').replace(/^\./gm, '..');

/* account: { user, password }, from과 to: 주소, data: 다 지은 글(머리글과 본문, 줄끝은 CRLF).
   beforeData(): 글을 넘기기 바로 앞에 부른다. 여기서 「넘기는 중」을 디스크에 적는다. 적지 못하면(던지면) 글을 넘기지 않는다 */
async function deliver({ server = SERVERS.naver, account, from, to, data, beforeData, signal, connect = openSocket, wait = {} } = {}) {
  const limit = { ...WAIT, ...wait };
  if (!plainAddress(from) || !plainAddress(to)) return failed('MAIL_ADDRESS');
  if (typeof data !== 'string' || !data || data.length > CONTENT || /[^\x00-\x7f]|(?<!\r)\n|\r(?!\n)|\x00/.test(data)) return failed('MAIL_BODY');
  if (!account?.user || !account.password || /[^\x21-\x7e]/.test(account.user + account.password)) return failed('MAIL_AUTH');
  let line = null, handed = false;
  try {
    if (signal?.aborted) throw stop('CANCELLED');
    const socket = await connect({ host: server.host, port: server.port, signal, wait: limit.connect });
    const protocol = typeof socket?.getProtocol === 'function' ? socket.getProtocol() : null;
    if (!socket || socket.encrypted !== true || socket.authorized !== true || !/^TLSv1\.[23]$/.test(String(protocol))) {
      socket?.destroy?.();
      throw stop('MAIL_TLS');
    }
    line = talk(socket, signal);
    const hello = await line.next(limit.reply);
    if (hello.code !== 220) throw refuse(hello, 'MAIL_PROVIDER');
    // 이 PC의 이름은 알리지 않는다
    const about = await line.ask('EHLO [127.0.0.1]', limit.reply);
    if (about.code !== 250) throw refuse(about, 'MAIL_PROVIDER');
    const ways = about.lines.map(s => /^AUTH[ =](.+)$/i.exec(s.trim())?.[1].toUpperCase().split(/\s+/) || []).flat();
    let login;
    if (ways.includes('PLAIN')) login = await line.ask('AUTH PLAIN ' + Buffer.from('\0' + account.user + '\0' + account.password).toString('base64'), limit.reply);
    else if (ways.includes('LOGIN')) {
      login = await line.ask('AUTH LOGIN', limit.reply);
      for (const word of [account.user, account.password]) if (login.code === 334) login = await line.ask(Buffer.from(word).toString('base64'), limit.reply);
    } else throw stop('MAIL_PROVIDER');
    if (login.code !== 235) throw refuse(login, 'MAIL_AUTH');
    const sender = await line.ask('MAIL FROM:<' + from + '>', limit.reply);
    if (sender.code !== 250) throw refuse(sender, 'MAIL_SENDER');
    const receiver = await line.ask('RCPT TO:<' + to + '>', limit.reply);
    if (receiver.code !== 250 && receiver.code !== 251) throw refuse(receiver, 'MAIL_RECIPIENT');
    const ready = await line.ask('DATA', limit.reply);
    if (ready.code !== 354) throw refuse(ready, 'MAIL_REFUSED');
    try { await beforeData?.(); } catch { throw stop('NOT_RECORDED'); }
    // 적는 사이에 끊겼거나 서버가 먼저 말을 걸었으면 send가 던진다. 그때는 아직 한 글자도 넘기지 않았다
    line.send(stuffed(data) + '.\r\n');
    handed = true;
    const last = await line.next(limit.final);
    if (last.code >= 200 && last.code < 300) return { state: 'sent' };
    // 끝까지 받은 서버가 받지 않겠다고 답했다. 글은 나가지 않았다
    if (last.code >= 400) return failed(last.code < 500 ? 'MAIL_BUSY' : 'MAIL_REFUSED', last.code < 500);
    return { state: 'unknown' };
  } catch (error) {
    if (handed) return { state: 'unknown' };
    return error?.smtp ? failed(error.code, error.later) : failed('MAIL_NETWORK', true);
  } finally { line?.done(); }
}

module.exports = { deliver, openSocket, SERVERS };
