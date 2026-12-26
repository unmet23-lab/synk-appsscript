'use strict';
/* 보내는 메일 한 통의 글자 규칙과 RFC 2822 글 짓기. 자동 답장 비서(office-auto-reply-mail-send.cjs)와 견적 비서의 답장(estimate-service.cjs)이 같이 쓴다.
   받는 사람은 한 명이고, 머리글에는 줄바꿈과 제어 글자를 넣지 않는다(머리글 끼워 넣기 차단). */
const LIMIT = Object.freeze({address: 254, subject: 200, body: 3000, letter: 6200, name: 60}); // letter는 글 끝에 견적 주소가 붙은 한 통
const fail = code => Object.assign(new Error(code), {code});

/* 받는 사람 하나. 화면(office-auto-reply-model.mjs replyAddressOK) · preload(officeSendAddress)와 같은 규칙이다.
   점으로 이은 보통 글자 local-part(o'connor 같은 따옴표 글자는 된다), 연속 점 · 앞뒤 점 · 빈칸 · 꺾쇠 · 쉼표 · 제어 글자 · 숫자뿐인 끝 이름은 받지 않는다 */
const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const DOMAIN = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
function addressOK(value) {
  if (typeof value !== 'string' || !value || value.length > LIMIT.address || /[\x00-\x20\x7f-\x9f\u2028\u2029]/.test(value)) return false;
  const at = value.lastIndexOf('@');
  if (at < 1 || at !== value.indexOf('@')) return false;
  const local = value.slice(0, at), domain = value.slice(at + 1);
  return local.length <= 64 && LOCAL.test(local) && DOMAIN.test(domain) && !/^\d+$/.test(domain.split('.').at(-1));
}
/* 헤더에 넣을 한 줄: 줄바꿈, 제어 글자, 보이지 않는 방향 글자를 받지 않는다 */
const HEADER_BAD = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
function subjectOK(value) {
  return typeof value === 'string' && !!value.trim() && [...value].length <= LIMIT.subject && !HEADER_BAD.test(value) && value === value.toWellFormed();
}
const BODY_BAD = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
function bodyOK(value, most = LIMIT.body) {
  return typeof value === 'string' && !!value.trim() && [...value].length <= most && !BODY_BAD.test(value) && value === value.toWellFormed();
}
/* 제목을 UTF-8 encoded-word(=?UTF-8?B?…?=)로. 「Subject: 」를 붙인 첫 줄도 78자를 넘지 않게 한 낱말을 39바이트까지 글자 단위로 끊고 CRLF + 빈칸으로 접는다 */
function encodeSubject(subject) {
  if (/^[\x20-\x7e]*$/.test(subject) && !/=\?/.test(subject) && subject.length <= 900) return subject;
  const words = [];
  let chunk = '';
  for (const ch of subject) {
    if (Buffer.byteLength(chunk + ch, 'utf8') > 39) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map(w => '=?UTF-8?B?' + Buffer.from(w, 'utf8').toString('base64') + '?=').join('\r\n ');
}
/* 보내는 사람 이름(가게 이름). 쓸 수 없는 이름이면 주소만 적는다 */
function mailbox(address, name) {
  const plain = typeof name === 'string' ? name.trim() : '';
  if (!plain || [...plain].length > LIMIT.name || HEADER_BAD.test(plain) || plain !== plain.toWellFormed()) return address;
  const word = /^[\x20-\x7e]+$/.test(plain) ? '"' + plain.replace(/[\\"]/g, '\\$&') + '"' : encodeSubject(plain);
  return word + '\r\n <' + address + '>';
}
/* 메일 번호 하나(<…@…>). 원래 글의 번호를 이어 적으면 손님 메일함에서 같은 대화로 묶인다 */
const mailId = value => typeof value === 'string' && value.length <= 252 && /^<[\x21-\x3b\x3d\x3f\x41-\x7e]+@[\x21-\x3b\x3d\x3f-\x7e]+>$/.test(value);

/* RFC 2822 글 하나. 받는 사람 · 보내는 사람 · 제목이 헤더 규칙을 어기면 짓지 않는다(MAIL_ADDRESS · MAIL_SUBJECT · MAIL_BODY).
   RFC 2822 3.6이 꼭 있으라는 Date 헤더를 date(밀리초, 없으면 지금)로 단다. 시간대는 RFC 5322 3.3의 숫자 오프셋(+0000)으로 적는다(GMT는 옛 꼴이다).
   답장이면 messageId(이 글의 번호), inReplyTo(답하는 글), references(앞선 글들)를 함께 적는다. 꼴이 다른 번호는 적지 않는다 */
function encodeRfc2822({from, to, subject, body, date = Date.now(), fromName = '', messageId = '', inReplyTo = '', references = [], most = LIMIT.body}) {
  if (!addressOK(to) || (from !== undefined && from !== '' && !addressOK(from))) throw fail('MAIL_ADDRESS');
  if (!subjectOK(subject)) throw fail('MAIL_SUBJECT');
  if (!bodyOK(body, most)) throw fail('MAIL_BODY');
  const when = new Date(date);
  if (!Number.isFinite(when.getTime())) throw fail('MAIL_BODY');
  const text = body.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n');
  const encoded = Buffer.from(text, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();
  const past = [...new Set([...references, inReplyTo])].filter(mailId);
  const headers = [...(from ? ['From: ' + mailbox(from, fromName)] : []), 'To: ' + to, 'Subject: ' + encodeSubject(subject.trim()), 'Date: ' + when.toUTCString().replace(/ GMT$/, ' +0000'),
    ...(mailId(messageId) ? ['Message-ID: ' + messageId] : []), ...(mailId(inReplyTo) ? ['In-Reply-To: ' + inReplyTo] : []), ...(past.length ? ['References: ' + past.join('\r\n ')] : []),
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64'];
  return headers.join('\r\n') + '\r\n\r\n' + encoded + '\r\n';
}
/* 답장의 제목. 이미 「Re:」나 「답장:」이 앞에 있으면 하나 더 붙이지 않는다. 제목 규칙을 어기는 글자는 빈칸으로 바꾸고, 길면 뒤를 자른다 */
function replySubject(subject) {
  const line = String(subject || '').toWellFormed().replace(new RegExp(HEADER_BAD.source, 'g'), ' ').replace(/\s+/g, ' ').trim();
  const words = !line || line === '(제목 없음)' ? '보내 주신 문의' : line;
  return [...(/^(?:re|회신|답장)\s*:/i.test(words) ? words : 'Re: ' + words)].slice(0, LIMIT.subject).join('').trim();
}

module.exports = {LIMIT, addressOK, subjectOK, bodyOK, encodeSubject, encodeRfc2822, mailId, mailbox, replySubject};
