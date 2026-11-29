'use strict';

// Preloaded only by the synthetic benchmark, including its worker threads.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { getEnvironmentData } = require('node:worker_threads');
const tls = require('node:tls');

const address = 'estimate.fixture@naver.com'; // 공개허용: 합성 IMAP 소켓에서만 쓰는 시험 주소다.
const password = 'SyntheticFixtureOnly';
const cases = {
  mixed: { groups: 2000, length: 160 },
  short: { groups: 3, length: 160 },
  double: { groups: 3, length: 320 },
};

function mailbox({ groups, length }) {
  const frames = [];
  const row = '<tr><td>Fixture</td><td>Archived specification</td></tr>';
  const largeHtml = '<blockquote type="cite"><table>' + row.repeat(950) + '</table></blockquote>';
  function add(group, sequence) {
    const uid = frames.length + 1;
    const quote = group % 4 !== 3;
    const html = sequence === 0 && group % 199 === 0;
    const body = quote ? '30초 제품 영상 3편 견적 부탁드립니다. 수정 1회.' : '정기 소식지를 보내드립니다.';
    const headers = [
      'From: sender@example.invalid', 'To: ' + address,
      'Subject: ' + (quote ? 'Video estimate' : 'Newsletter'),
      'Message-ID: <g' + group + '-' + sequence + '@example.invalid>',
      'Content-Type: ' + (html ? 'text/html' : 'text/plain') + '; charset=utf-8',
    ];
    if (sequence) headers.push('References: <g' + group + '-0@example.invalid>');
    if (!quote) headers.push('Precedence: bulk');
    const raw = Buffer.from(headers.join('\r\n') + '\r\n\r\n' + (html ? '<p>' + body + '</p>' + largeHtml : body));
    const clock = new Date(Date.UTC(2026, 0, 1, 0, 0, uid)).toISOString().slice(11, 19);
    const prefix = '* ' + uid + ' FETCH (UID ' + uid + ' FLAGS () INTERNALDATE "01-Jan-2026 ' + clock +
      ' +0000" RFC822.SIZE ' + raw.length + ' BODY[]<0> {' + raw.length + '}\r\n';
    frames.push(Buffer.concat([Buffer.from(prefix), raw, Buffer.from(')\r\n')]));
  }
  for (let group = 0; group < groups; group++) add(group, 0);
  for (let sequence = 1; sequence < length; sequence++) {
    for (let group = 0; group < 3; group++) add(group, sequence);
  }
  return frames;
}

function installTransport(name) {
  const frames = mailbox(cases[name]);
  const ids = frames.map((_, i) => i + 1);
  tls.connect = options => {
    assert.equal(options.host, 'imap.naver.com');
    const socket = new EventEmitter();
    socket.encrypted = socket.authorized = true;
    socket.getProtocol = () => 'TLSv1.3';
    socket.destroy = socket.end = () => { socket.destroyed = true; };
    function send(response) {
      const bytes = Buffer.isBuffer(response) ? response : Buffer.from(response);
      for (let offset = 0; offset < bytes.length; offset += 1024) {
        socket.emit('data', bytes.subarray(offset, offset + 1024));
      }
    }
    socket.write = line => {
      const [, tag, command] = /^(\S+) (.+)\r\n$/.exec(String(line));
      // On this single connection LOGOUT follows the final durable scan commit.
      if (command === 'LOGOUT') {
        const clock = getEnvironmentData('estimate-fixture-logout');
        if (clock) Atomics.store(new BigInt64Array(clock), 0, process.hrtime.bigint());
      }
      setImmediate(() => {
        if (socket.destroyed) return;
        if (command === 'CAPABILITY') send('* CAPABILITY IMAP4rev1\r\n');
        else if (command.startsWith('LOGIN ')) assert.equal(command, 'LOGIN "estimate.fixture" "' + password + '"');
        else if (command === 'LIST "" "*"') send('* LIST (\\HasNoChildren) "/" "INBOX"\r\n');
        else if (command === 'EXAMINE "INBOX"') {
          send('* ' + ids.length + ' EXISTS\r\n* OK [UIDVALIDITY 1] ok\r\n* OK [UIDNEXT ' + (ids.length + 1) + '] next\r\n');
        } else if (command.startsWith('UID SEARCH ')) {
          const [, first, last] = /^UID SEARCH UID (\d+):(\d+) UNDELETED$/.exec(command);
          send('* SEARCH ' + ids.slice(Number(first) - 1, Number(last)).join(' ') + '\r\n');
        } else if (command.startsWith('UID FETCH ')) {
          const [, list] = /^UID FETCH ([\d,]+) \(UID FLAGS INTERNALDATE RFC822\.SIZE BODYSTRUCTURE BODY\.PEEK\[\]<0\.65536>\)$/.exec(command);
          for (const uid of list.split(',')) send(frames[Number(uid) - 1]);
        } else assert.equal(command, 'LOGOUT');
        send(tag + (command.startsWith('EXAMINE ') ? ' OK [READ-ONLY] done\r\n' : ' OK done\r\n'));
      });
      return true;
    };
    setImmediate(() => {
      socket.emit('secureConnect');
      setImmediate(() => send('* OK fixture\r\n'));
    });
    return socket;
  };
}

if (process.env.ESTIMATE_SYNTHETIC_CASE) installTransport(process.env.ESTIMATE_SYNTHETIC_CASE);
module.exports = { cases, address, password };
