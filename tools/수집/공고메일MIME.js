'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { parse } = require('parse5');

const MAX_MAIL_BYTES = 2 * 1024 * 1024;
const decoder = path.join(__dirname, '공고메일해독.py');
const excluded = new Set(('head script style template noscript iframe object embed svg math img picture audio video ' +
  'canvas form input textarea button select dialog').split(' '));
const blocks = new Set(('address article aside br caption dd div dl dt footer h1 h2 h3 h4 h5 h6 header hr li main ' +
  'ol p pre section table tr ul').split(' '));

function invalidMail() {
  return Object.assign(new Error('읽을 수 없는 메일입니다.'), { code: 'INVALID_MAIL' });
}

function htmlText(html, subject) {
  const pieces = [];
  let count = 0;
  const forwarded = /^(?:fw(?:d)?|전달)\s*:/i.test(subject);
  function visit(node, depth, inQuote, output) {
    if (++count > 24000 || depth > 128) throw invalidMail();
    const tag = node.tagName;
    if (excluded.has(tag)) return;
    if (node.nodeName === '#text') {
      output.push(node.value);
      return;
    }
    const attrs = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
    if ('hidden' in attrs || 'inert' in attrs || attrs['aria-hidden']?.toLowerCase() === 'true' ||
        /(?:display\s*:\s*none|visibility\s*:\s*(hidden|collapse)|mso-hide\s*:\s*all|opacity\s*:\s*0(?:\D|$)|font-size\s*:\s*0(?:px|pt|em)?\s*(?:;|$))/i.test(attrs.style || '') ||
        /(?:gmail_signature|moz-signature|preheader)/i.test(attrs.class || '')) return;
    const quote = tag === 'blockquote' || /(?:gmail_quote|yahoo_quoted|moz-cite-prefix|protonmail_quote)/i.test(attrs.class || '');
    if (quote && (!forwarded || inQuote)) return;
    const children = node.childNodes || [];
    if (tag === 'tr') {
      const cells = children.filter(child => child.tagName === 'td' || child.tagName === 'th');
      if (cells.length === 2) {
        const fields = cells.map(cell => {
          const field = [];
          visit(cell, depth + 1, inQuote || quote, field);
          return field.join('').trim();
        });
        const label = fields[0].replace(/[:：]\s*$/, '');
        if (label.length <= 45 && !/[\r\n]/.test(label)) {
          output.push('\n', label, ': ', fields[1], '\n');
        } else {
          output.push('\n', ...fields.map(value => value + '\n'));
        }
        return;
      }
    }
    if (blocks.has(tag)) output.push('\n');
    for (const child of children) visit(child, depth + 1, inQuote || quote, output);
    if (blocks.has(tag)) output.push('\n');
  }
  visit(parse(html), 0, false, pieces);
  return pieces.join('');
}

/** 이 반환값은 아직 로컬의 비공개 평문이다. 모델 호출에는 공고메일.js의 dispatchNotice를 쓴다. */
function readMail(raw) {
  if (!Buffer.isBuffer(raw) || !raw.length || raw.length > MAX_MAIL_BYTES) throw invalidMail();
  const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-B', '-X', 'utf8', decoder], {
      input: raw, windowsHide: true, timeout: 7000, maxBuffer: 1024 * 1024,
    });
  if (result.error?.code === 'ETIMEDOUT' || result.status === 2) throw invalidMail();
  if (result.error || result.status !== 0) {
    throw Object.assign(new Error('PC의 Python 3 메일 해독기를 실행할 수 없습니다.'), { code: 'MAIL_RUNTIME' });
  }
  const { subject, kind, text } = JSON.parse(result.stdout.toString('utf8'));
  const body = kind === 'text/html' ? htmlText(text, subject) : text;
  if (!body.trim()) throw invalidMail();
  return { subject, body };
}

module.exports = { readMail, MAX_MAIL_BYTES };
