'use strict';

// Preserve wire bytes until the transfer encoding and the part's charset are known.
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_HEADERS = 64 * 1024;
const INVALID = new Error('Unsupported billing message');

function decodeBytes(bytes, charset = 'utf-8') {
  try {
    return new TextDecoder(charset, { fatal: true }).decode(bytes);
  } catch {
    return '';
  }
}

function decodeTransfer(wire, encoding) {
  switch (encoding.trim().toLowerCase()) {
    case 'base64': {
      const clean = wire.replace(/[ \t\r\n]/g, '');
      if (/[^A-Za-z0-9+/=]/.test(clean) || !/^[^=]*={0,2}$/.test(clean) || clean.length % 4 === 1) throw INVALID;
      return Buffer.from(clean, 'base64');
    }
    case 'quoted-printable':
      return Buffer.from(wire.replace(/=\r?\n/g, '').replace(/=([a-f0-9]{2})/gi,
        (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1');
    case '': case '7bit': case '8bit': case 'binary':
      return Buffer.from(wire, 'latin1');
    default:
      throw INVALID;
  }
}

function decodedHeader(value) {
  const joined = value.replace(/(\?=)[ \t]+(?==\?)/g, '$1');
  const decoded = joined.replace(/=\?([^?\s]+)\?([bq])\?([^?\r\n]*)\?=/gi, (_, cs, enc, data) => {
    const base64 = enc.toLowerCase() === 'b';
    return decodeBytes(decodeTransfer(base64 ? data : data.replace(/_/g, ' '),
      base64 ? 'base64' : 'quoted-printable'), cs);
  });
  // UTF-8 unencoded header text is permitted by newer mail adapters.
  return decoded === joined && /[\x80-\xff]/.test(decoded)
    ? decodeBytes(Buffer.from(decoded, 'latin1')) || decoded : decoded;
}

function entity(wire) {
  const separator = /\r?\n\r?\n/.exec(wire);
  if (!separator || separator.index > MAX_HEADERS) throw INVALID;
  const headers = new Map();
  const block = wire.slice(0, separator.index).replace(/\r?\n[ \t]+/g, ' ');
  for (const line of block.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) throw INVALID;
    const key = line.slice(0, colon).toLowerCase();
    if (!/^[a-z0-9-]+$/.test(key)) throw INVALID;
    if (headers.has(key)) {
      if (key === 'to') headers.set(key, ''); // Multiple recipient fields have no unique mailbox scope.
      if (['from', 'subject', 'message-id', 'content-type', 'content-transfer-encoding', 'content-disposition'].includes(key)) throw INVALID;
    } else {
      headers.set(key, line.slice(colon + 1).trim());
    }
  }
  return {headers, body: wire.slice(separator.index + separator[0].length)};
}

function parameter(header, name) {
  const match = new RegExp('(?:^|;)\\s*' + name + '\\s*=\\s*(?:"([^"\\r\\n]*)"|([^;\\s]+))', 'i').exec(header);
  return match ? match[1] ?? match[2] : '';
}

const entities = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', euro:'€', yen:'¥', dollar:'$', pound:'£', bull:'•', ndash:'–', mdash:'—', thinsp:' '};
const voidTags = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const suppressedTags = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'blockquote']);
const blockTags = new Set('p div tr li section h1 h2 h3 h4 h5 h6'.split(' '));

// Scan markup once. In particular, hidden nested tables and '>' in quoted attributes
// must not turn tracking parameters, quoted messages or preheaders into visible amounts.
function visibleHtml(html) {
  const pieces = [];
  const hidden = [];
  let at = 0;
  while (at < html.length) {
    const start = html.indexOf('<', at);
    if (start < 0) {
      if (!hidden.length) pieces.push(html.slice(at));
      break;
    }
    if (!hidden.length) pieces.push(html.slice(at, start));
    if (html.startsWith('<!--', start)) {
      const end = html.indexOf('-->', start + 4);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    let quote = '', end = start + 1;
    for (; end < html.length; end++) {
      const ch = html[end];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '>') break;
    }
    if (end === html.length) break;
    const tag = html.slice(start + 1, end);
    at = end + 1;
    const match = /^(\/?)([a-z][\w:-]*)\b/i.exec(tag);
    if (!match) continue;
    const name = match[2].toLowerCase();
    if (match[1]) {
      if (hidden.at(-1) === name) hidden.pop();
    } else if (!voidTags.has(name) && !tag.endsWith('/') &&
        (hidden.at(-1) === name || suppressedTags.has(name) ||
         /\shidden(?:\s|=|$)|display\s*:\s*none|visibility\s*:\s*hidden/i.test(tag))) {
      if (hidden.length === 128) return '';
      hidden.push(name);
    }
    if (!hidden.length) pieces.push(name === 'br' || (match[1] && blockTags.has(name)) ? '\n' : ' ');
  }
  return pieces.join('').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (_, key) => {
    if (!key.startsWith('#')) return entities[key.toLowerCase()] ?? ' ';
    const cp = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ' ';
  });
}

// Some clients export a plain part whose entire content is a viewing instruction.
// A substantive plain part still wins, including any promotional or warning text.
const viewingNotice = /^(?:view (?:this (?:email|message) (?:in (?:your|a) browser|online)|in (?:your|a) browser)|this (?:email|message) (?:is (?:available |viewable )?(?:only )?in HTML(?: format)?(?: only)?|requires an HTML(?:-capable)? (?:email |mail )?client)|(?:브라우저에서|웹에서) (?:이 )?(?:메일 )?보기)[.!:]?(?:\s+https?:\/\/\S+)?$/iu;
function hasPlainContent(text) {
  const value = text.trim();
  return value.length > 0 && (value.length > 1024 || !viewingNotice.test(value));
}

function mimeText(part, budget, depth = 0) {
  if (++budget.count > 128 || depth > 10) throw INVALID;
  const type = part.headers.get('content-type') || 'text/plain';
  const media = type.split(';', 1)[0].trim().toLowerCase();
  const disp = part.headers.get('content-disposition') || '';
  if (/^attachment\b|;\s*filename\*?\s*=/i.test(disp) || /;\s*name\*?\s*=/i.test(type)) return null;
  if (media.startsWith('multipart/')) {
    const boundary = parameter(type, 'boundary');
    if (!boundary || boundary.length > 70) throw INVALID;
    const delimiter = '--' + boundary;
    const children = [];
    let start = -1;
    let closed = false;
    for (const m of part.body.matchAll(/(?:^|\n)(--[^\r\n]*)\r?(?=\n|$)/g)) {
      const marker = m[1].trimEnd();
      if (marker !== delimiter && marker !== delimiter + '--') continue;
      if (start >= 0) {
        const child = mimeText(entity(part.body.slice(start, m.index).replace(/\r$/, '')), budget, depth + 1);
        if (child?.text.trim()) children.push(child);
      }
      if (marker === delimiter + '--') { closed = true; break; }
      start = m.index + m[0].length + 1;
    }
    if (!closed) throw INVALID;
    if (media === 'multipart/alternative') {
      return children.find(c => c.plain && hasPlainContent(c.text)) ?? children.find(c => !c.plain) ?? children[0] ?? null;
    }
    if (media === 'multipart/related' || media === 'multipart/signed') return children[0] ?? null;
    return {plain: children.every(c => c.plain), text: children.map(c => c.text).join('\n')};
  }
  if (media !== 'text/plain' && media !== 'text/html') return null;
  const bytes = decodeTransfer(part.body, part.headers.get('content-transfer-encoding') || '');
  const value = decodeBytes(bytes, parameter(type, 'charset') || 'utf-8');
  return {plain: media === 'text/plain', text: media === 'text/plain' ? value : visibleHtml(value)};
}

const str = value => typeof value === 'string' ? value : '';
function readMail(mail) {
  if (!mail || typeof mail !== 'object') return null;
  if (mail.raw == null) {
    const from = str(mail.from), subject = str(mail.subject);
    const plain = str(mail.text), html = str(mail.html);
    if (from.length > 2048 || subject.length > 4096 || plain.length + html.length > MAX_BYTES || /[\r\n]/.test(from)) return null;
    return {from, subject, text: hasPlainContent(plain) || !html ? plain : visibleHtml(html),
      date: str(mail.receivedAt), messageId: str(mail.id), bulk: mail.bulk === true};
  }
  if (typeof mail.raw !== 'string' && !Buffer.isBuffer(mail.raw)) return null;
  if (Buffer.byteLength(mail.raw) > MAX_BYTES) return null;
  try {
    const bytes = Buffer.isBuffer(mail.raw) ? mail.raw : Buffer.from(mail.raw);
    const part = entity(bytes.toString('latin1'));
    const h = name => part.headers.get(name) || '';
    return {from:h('from'), to:h('to'), subject:decodedHeader(h('subject')), text:mimeText(part, {count:0})?.text || '',
      date:h('date'), messageId:h('message-id'), bulk:/^(?:bulk|list|junk)$/i.test(h('precedence')) || Boolean(h('list-id'))};
  } catch (err) {
    if (err !== INVALID) throw err;
    return null;
  }
}

module.exports = {readMail, MAX_BYTES};
