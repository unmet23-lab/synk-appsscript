'use strict';
// 가짜 메일 서버 둘(읽는 IMAP, 보내는 SMTP). 진짜 서버에 접속하지 않고, 지어낸 주소와 글만 오간다.
// 시험과 화면 확인 도구(tools/solio-reply-face-qa.cjs)가 같은 서버를 쓴다.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const USER = 'solio.sample', ADDRESS = USER + '@naver.com', PASSWORD = 'Zq7Synthetic9Xv';

function socketOf({ secure = true, chunk = 7 } = {}) {
  const sock = new EventEmitter();
  Object.assign(sock, { encrypted: secure, authorized: secure, destroyed: false, getProtocol: () => (secure ? 'TLSv1.3' : null) });
  sock.feed = data => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    for (let i = 0; i < buf.length; i += chunk) { const part = buf.subarray(i, i + chunk); setImmediate(() => { if (!sock.destroyed) sock.emit('data', part); }); }
  };
  sock.destroy = () => { if (sock.destroyed) return; sock.destroyed = true; setImmediate(() => sock.emit('close')); };
  sock.end = data => { if (data) sock.write(data); setImmediate(sock.destroy); };
  return sock;
}

/* 보내는 서버. on[단계]로 그 단계의 답을 바꾼다: 글(그대로 답한다), 'drop'(끊는다), 'silent'(답하지 않는다), 함수(소켓을 받아 직접 한다).
   단계: greeting, ehlo, auth, from, rcpt, data, content. mails에는 서버가 다 받은 글만 남는다. 끊긴 글도 받았을 수 있으므로 took에 따로 남긴다 */
function fakeSmtp({ user = USER, password = PASSWORD, on = {}, secure = true, chunk = 7, ways = 'LOGIN PLAIN', host = 'smtp.naver.com' } = {}) {
  const mails = [], took = [], log = [];
  let connections = 0;
  async function connect(to) {
    if (to.host !== host || to.port !== 465) throw Error('다른 서버로 접속하려 했다 ' + to.host + ':' + to.port);
    connections++;
    const sock = socketOf({ secure, chunk });
    let pending = '', mail = { from: '', to: [], data: '' }, body = false, login = null;
    const reply = (stage, usual) => {
      const act = on[stage] ?? usual;
      if (act === 'drop') return sock.destroy();
      if (act === 'silent') return undefined;
      return typeof act === 'function' ? act({ sock, mail, usual }) : sock.feed(act + '\r\n');
    };
    const enter = (id, word) => reply('auth', id === user && word === password ? '235 2.7.0 Accepted' : '535 5.7.1 Username and Password not accepted');
    function line(text) {
      if (body) {
        if (text === '.') {
          body = false;
          took.push({ ...mail });
          if (on.content === undefined || /^2/.test(on.content)) mails.push({ ...mail });
          reply('content', '250 2.0.0 OK');
          mail = { from: '', to: [], data: '' };
        } else mail.data += (text.startsWith('..') ? text.slice(1) : text) + '\r\n';
        return;
      }
      if (login) {
        const word = Buffer.from(text, 'base64').toString();
        if (login.user === undefined) { login.user = word; sock.feed('334 UGFzc3dvcmQ6\r\n'); } else { const id = login.user; login = null; enter(id, word); }
        return;
      }
      log.push(/^AUTH PLAIN /i.test(text) ? 'AUTH PLAIN' : text);
      if (/^EHLO /i.test(text)) reply('ehlo', '250-smtp ready\r\n250-SIZE 20971520\r\n250-AUTH ' + ways + '\r\n250 8BITMIME');
      else if (/^AUTH PLAIN /i.test(text)) { const [, id, word] = Buffer.from(text.slice(11), 'base64').toString().split('\0'); enter(id, word); }
      else if (/^AUTH LOGIN$/i.test(text)) { login = {}; sock.feed('334 VXNlcm5hbWU6\r\n'); }
      else if (/^MAIL FROM:/i.test(text)) { mail.from = /<(.*)>/.exec(text)[1]; reply('from', '250 2.1.0 OK'); }
      else if (/^RCPT TO:/i.test(text)) { mail.to.push(/<(.*)>/.exec(text)[1]); reply('rcpt', '250 2.1.5 OK'); }
      else if (/^DATA$/i.test(text)) { const act = on.data; if (act === undefined || /^354/.test(act) || typeof act === 'function') body = true; reply('data', '354 End data with <CR><LF>.<CR><LF>'); }
      else if (/^QUIT$/i.test(text)) { sock.feed('221 2.0.0 Bye\r\n'); setImmediate(sock.destroy); }
      else sock.feed('500 5.5.1 Unknown\r\n');
    }
    sock.write = data => {
      if (sock.destroyed) return false;
      pending += data;
      for (let at; !sock.destroyed && (at = pending.indexOf('\r\n')) >= 0;) { const text = pending.slice(0, at); pending = pending.slice(at + 2); line(text); }
      return true;
    };
    setImmediate(() => reply('greeting', '220 smtp ready'));
    return sock;
  }
  return { connect, mails, took, log, get connections() { return connections; } };
}

/* 읽는 서버. model은 {user, password, folders: [{raw, attrs, uidvalidity, messages: [{uid, raw, date, flags}]}]}이고, before는 명령을 받을 때마다 불린다 */
function fakeImap(model, { secure = true, chunk = 7, before } = {}) {
  const log = [], socks = [];
  let connections = 0;
  const folderOf = raw => model.folders.find(f => f.raw === raw && !f.attrs.includes('\\Noselect'));
  const unquote = s => s.replace(/^"|"$/g, '').replace(/\\(.)/g, '$1');
  async function connect({ host, port, servername }) {
    assert.equal(host, 'imap.naver.com'); assert.equal(port, 993); assert.equal(servername, 'imap.naver.com');
    connections++;
    const sock = socketOf({ secure, chunk }), send = sock.feed;
    socks.push(sock);
    let pending = '';
    sock.write = data => {
      pending += data;
      let at;
      while ((at = pending.indexOf('\r\n')) >= 0) { const line = pending.slice(0, at); pending = pending.slice(at + 2); handle(line); }
    };
    let selected = null;
    function handle(line) {
      log.push(line);
      const space = line.indexOf(' '), tag = line.slice(0, space), cmd = line.slice(space + 1);
      before?.({ cmd, model, sock });
      if (sock.destroyed) return;
      const done = (text = 'OK done') => send(tag + ' ' + text + '\r\n');
      if (cmd === 'CAPABILITY') { send('* CAPABILITY IMAP4rev1 AUTH=PLAIN\r\n'); return done(); }
      if (cmd.startsWith('LOGIN ')) {
        const [, user, pass] = /^LOGIN ("(?:[^"\\]|\\.)*") ("(?:[^"\\]|\\.)*")$/.exec(cmd) || [];
        return user && unquote(user) === model.user && unquote(pass) === model.password ? done() : done('NO [AUTHENTICATIONFAILED] Invalid ' + (pass || ''));
      }
      if (cmd === 'LIST "" "*"') {
        for (const f of model.folders) send('* LIST (' + f.attrs.join(' ') + ') "/" "' + f.raw + '"\r\n');
        return done();
      }
      if (cmd.startsWith('EXAMINE ')) {
        const f = folderOf(unquote(cmd.slice(8)));
        if (!f || f.fail) return done('NO cannot open');
        selected = f;
        const uidnext = Math.max(0, ...f.messages.map(m => m.uid), f.top || 0) + 1;
        send('* FLAGS (\\Seen \\Draft)\r\n* ' + f.messages.length + ' EXISTS\r\n* OK [UIDVALIDITY ' + f.uidvalidity + '] ok\r\n* OK [UIDNEXT ' + uidnext + '] next\r\n');
        return done('OK [READ-ONLY] EXAMINE done');
      }
      if (cmd.startsWith('UID SEARCH ')) {
        const m = /^UID SEARCH UID (\d+):(\d+)(?: UNDELETED)?$/.exec(cmd);
        const uids = selected.messages.filter(x=>!cmd.includes('UNDELETED') || !(x.flags||[]).some(flag=>flag.toUpperCase()==='\\DELETED'))
          .map(x => x.uid).filter(u => !m || (u >= Number(m[1]) && u <= Number(m[2])));
        send('* SEARCH' + uids.map(u => ' ' + u).join('') + '\r\n');
        return done();
      }
      if (cmd.startsWith('UID FETCH ')) {
        const m = /^UID FETCH ([\d,]+) \(UID FLAGS INTERNALDATE RFC822\.SIZE BODYSTRUCTURE BODY\.PEEK\[\]<0\.(\d+)>\)$/.exec(cmd);
        assert.ok(m, '예상한 조회 명령');
        const wanted = new Set(m[1].split(',').map(Number));
        selected.messages.forEach((msg, i) => {
          if (!wanted.has(msg.uid)) return;
          const part = msg.raw.subarray(0, Number(m[2]));
          send(Buffer.concat([Buffer.from('* ' + (i + 1) + ' FETCH (UID ' + msg.uid + ' FLAGS (' + (msg.flags || []).join(' ') + ') INTERNALDATE "' + msg.date + '" RFC822.SIZE ' + msg.raw.length + ' BODY[]<0> {' + part.length + '}\r\n'), part, Buffer.from(')\r\n')]));
        });
        return done();
      }
      if (cmd === 'LOGOUT') { send('* BYE bye\r\n'); done(); setImmediate(() => sock.destroy()); return; }
      done('BAD unknown');
    }
    setImmediate(() => send('* OK IMAP ready\r\n'));
    return sock;
  }
  // open은 아직 닫히지 않은 연결의 수다
  return { connect, log, get connections() { return connections; }, get open() { return socks.filter(s => !s.destroyed).length; } };
}

const word = text => (/^[\x20-\x7e]*$/.test(text) ? text : '=?UTF-8?B?' + Buffer.from(text, 'utf8').toString('base64') + '?=');
/* 메일 한 통의 원문. from은 주소, name은 보낸 이의 이름이다 */
function letter({ from, name = '', to = ADDRESS, subject = '', text = '', id, refs = [], headers = [] }) {
  return Buffer.from([
    'From: ' + (name ? word(name) + ' <' + from + '>' : from), 'To: ' + to, 'Subject: ' + word(subject), 'Message-ID: ' + id,
    ...(refs.length ? ['In-Reply-To: ' + refs.at(-1), 'References: ' + refs.join(' ')] : []), ...headers,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(text.replace(/\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n'),
  ].join('\r\n'), 'latin1');
}
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const stamp = at => { const d = new Date(at + 9 * 3600000), two = n => String(n).padStart(2, '0'); // IMAP의 받은 때(한국 시각)
  return two(d.getUTCDate()) + '-' + MONTHS[d.getUTCMonth()] + '-' + d.getUTCFullYear() + ' ' + [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()].map(two).join(':') + ' +0900'; };
/* 네이버 메일함 하나. arrive()로 손님 글을 넣고, 보낸 글은 보낸메일함에 쌓인다(keepSent가 false면 쌓이지 않는다) */
function fakeNaver({ on, keepSent = true, now = Date.now, before } = {}) {
  const folder = (raw, uidvalidity) => ({ raw, attrs: [], uidvalidity, messages: [] });
  const inbox = folder('INBOX', 11), sent = folder('&vPSwuLpUx3zVaA-', 21); // 뒤의 것은 「보낸메일함」의 IMAP 이름이다
  const model = { user: USER, password: PASSWORD, folders: [inbox, sent] };
  const add = (box, raw, at) => { box.messages.push({ uid: (box.messages.at(-1)?.uid || 0) + 1, raw, date: stamp(at) }); };
  const imap = fakeImap(model, { chunk: 4096, before }), smtp = fakeSmtp({ on, chunk: 512 });
  let seen = 0;
  return {
    model, inbox, sent, imap, smtp,
    arrive: (mail, at = now()) => add(inbox, letter(mail), at),
    answer: (mail, at = now()) => add(sent, letter({ from: ADDRESS, ...mail }), at),
    // 네이버처럼 서버가 받은 글의 사본을 보낸메일함에 넣는다
    connectSmtp: async to => {
      const sock = await smtp.connect(to), feed = sock.feed;
      sock.feed = data => { if (keepSent) for (; seen < smtp.took.length; seen++) add(sent, Buffer.from(smtp.took[seen].data, 'latin1'), now()); feed(data); };
      return sock;
    },
  };
}

module.exports = { USER, ADDRESS, PASSWORD, socketOf, fakeSmtp, fakeImap, fakeNaver, letter };
