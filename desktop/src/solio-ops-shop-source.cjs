'use strict';

const { checkUrl } = require('./site-check.cjs');
const { privateText } = require('./office-page-privacy.cjs');
const { moneyTokens } = require('./office-page-money.cjs');

const fields = '영업일 영업시간 휴무일 연락처 주소 가격 예약링크 문의링크 주말문의 예약안내 주차 환불 배송 준비물 결제 소요시간'.split(' ');
const alias = new Map(Object.entries({
  전화: '연락처', 전화번호: '연락처', 판매가: '가격', 예약: '예약링크', 문의: '문의링크', 주말문의안내: '주말문의',
  예약하기: '예약링크', 문의하기: '문의링크', 환불규정: '환불', 배송안내: '배송', 주차안내: '주차',
}));
const date = s => /^[1-9]\d{3}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const safe = (s, max) => !!s && s.length <= max && !/[\p{C}<>]/u.test(s) && !privateText(s);
const isPrice = field => field === '가격' || field.startsWith('가격/');
const isLink = field => field === '예약링크' || field === '문의링크';
const won = amount => amount.toLocaleString('ko-KR') + '원';
function address(s) {
  if (!s || /[\s<>"\\]/.test(s)) return '';
  try { return checkUrl(s).href; } catch { return ''; }
}

function keyOf(s) {
  if (!s || s.length > 60 || /\p{C}/u.test(s)) return '';
  const key = s.replace(/\s+/g, '');
  if (/^가격\s*\/\s*[\p{L}\d_.() -]{1,40}$/u.test(s)) return s.trim().replace(/^가격\s*\/\s*/, '가격/');
  return alias.get(key) || (fields.includes(key) ? key : '');
}

function hours(text) {
  const value = text.replace(/(\d+)\s*시(?!간)(?:\s*(\d+)\s*분)?/g, (_, h, m) => h + ':' + (m || '00').padStart(2, '0'));
  if (!/\d+:|휴무|24\s*시간/.test(value)) return '';
  for (const [, h, m] of value.matchAll(/(\d+):(\d*)/g)) {
    if (h.length > 2 || m.length !== 2 || +h > 24 || +m > 59 || (+h === 24 && +m)) return '';
  }
  return value;
}

// 「매주 월요일, 일요일」과 「일, 월요일」은 같은 말이다. 요일만 적혀 있으면 차례를 맞춰 견준다
function offDays(raw) {
  const text = raw.replace(/매주\s*/g, '').replace(/([월화수목금토일])요일/g, '$1').trim(), days = text.split(/[\s,/]+/).filter(Boolean);
  if (/^(?:연중\s*)?무휴$/.test(text)) return '없음';
  return days.every(d => /^[월화수목금토일]$/.test(d)) ? [...new Set(days)].sort().join(',') : text;
}

function record(field, raw) {
  if (!safe(raw, 400)) return null;
  if (isLink(field)) {
    const url = address(raw);
    return url && { url, value: new URL(raw).href, match: new URL(raw).href };
  }
  if (/https?:\/\/|(?:javascript|file|data):|확인\s*(필요|중)|미확인|미정|미확정|\[가림\]|[?？]|^(?:모름|[-.]+|N\/A)$/i.test(raw)) return null;
  if (isPrice(field)) {
    const text = raw === '무료' ? '0원' : /^\d[\d,]*$/.test(raw) ? raw + '원' : raw;
    const [amount] = moneyTokens(text);
    if (!amount || amount.start || amount.end !== text.length || /[.]/.test(text)) return null;
    return { value: won(amount.value), match: amount.value };
  }
  if (field === '연락처') {
    if (/^(\+82|0|1)[0-9 ()-]+$/.test(raw)) {
      const number = raw.replace(/[\s()-]/g, '').replace(/^\+82/, '0');
      if (/^(?:0\d{8,10}|050\d{9}|1\d{7})$/.test(number)) return { value: raw, match: number };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return null;
  }
  const normalized = field === '영업시간' ? hours(raw) : field === '휴무일' ? offDays(raw) : field === '영업일' ? raw.replace(/([월화수목금토일])요일/g, '$1') : raw;
  if (!normalized) return null;
  const match = normalized.replace(/\s+/g, '').replace(/[–—~～]/g, '-').replace(/(^|\D)0(?=\d:)/g, '$1');
  return { value: raw, match };
}

// 공개 문구의 명시된 항목과 링크만 읽는다. HTML 자체나 문의 원문은 교정 사본에 옮기지 않는다.
function readLine(line, put) {
  const text = line.trim().replace(/^[-*#]+\s*/, '');
  const markdown = /^\[([^\]]{1,50})\]\(([^)]+)\)$/.exec(text);
  const pair = markdown || /^([^:：]{1,60})\s*[:：]\s*(.*)$/.exec(text);
  if (pair && keyOf(pair[1])) return put(keyOf(pair[1]), pair[2].trim());
  const item = /^(영업\s*(?:일|시간)|휴무일|연락처|전화번호|판매가|가격|(?:예약|문의)\s*(?:하기|링크)?)\s+(.+)$/.exec(text);
  if (item) put(keyOf(item[1]), item[2].trim());
}

function readHtml(text, put, home) {
  const { parse } = require('./estimate-html5.cjs');
  const blocks = /^(br|p|li|div|section|h[1-6]|tr|dl|footer|header|article)$/;
  let line = '', button, base = home;
  // 홈페이지에서 발견한 주소는 같은 출처의 공개 링크만 검사한다.
  function emit(field, value) {
    if (home && isLink(field)) {
      try {
        const url = new URL(value, base);
        value = value && !value.startsWith('#') && url.origin === new URL(home).origin ? url.href : '';
      } catch { value = ''; }
    }
    put(field, value);
  }
  function finishButton({ href, label, text }) {
    const prefix = keyOf(line.trim().replace(/^[-*#]+\s*/, '').replace(/[:：]$/, '').trim());
    const caption = (label + text).replace(/\s+/g, '');
    if (/^(?:tel|mailto):/i.test(href)) {
      let contact = href.slice(href.indexOf(':') + 1).split(/[?#]/, 1)[0];
      try { contact = decodeURIComponent(contact); } catch { contact = ''; }
      put('연락처', contact);
    } else if (isLink(prefix) || (!prefix && /예약|문의|상담|^(?:book(?:ing)?|reserve|contact)/i.test(caption))) {
      if (!/취소|삭제|철회|완료|거부|cancel/i.test(caption)) {
        emit(prefix || (/예약|^(?:book(?:ing)?|reserve)/i.test(caption) ? '예약링크' : '문의링크'), href);
      }
    } else {
      line += text;
      return;
    }
    // 이미 읽은 버튼 앞의 '예약:' 등을 빈 항목으로 다시 처리하지 않는다.
    if (isLink(prefix) || prefix === '연락처') line = '';
  }
  const flush = () => { readLine(line, emit); line = ''; };
  const stack = [{ node: parse(text) }];
  while (stack.length) {
    const { node, end } = stack.pop();
    const tag = node.tagName;
    if (end) {
      if (button?.node === node) {
        finishButton(button);
        button = null;
      }
      if (!button && blocks.test(tag)) flush();
      continue;
    }
    if (node.nodeName === '#text') {
      const value = node.value.replace(/\s+/g, ' ');
      if (button) button.text += value;
      else line += value;
      continue;
    }
    const a = Object.fromEntries((node.attrs || []).map(attr => [attr.name, attr.value]));
    if (home && tag === 'base' && a.href) {
      try { base = new URL(a.href, home).href; } catch { base = ''; }
    }
    if (/^(title|script|style|template|noscript|svg|iframe|del|s)$/.test(tag) || a.hidden != null ||
      a['aria-hidden'] === 'true' || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.style)) continue;
    if (!button && blocks.test(tag)) flush();
    if (/^(td|th|dd|dt)$/.test(tag)) line += ' ';
    if ((tag === 'a' || tag === 'button') && !button) {
      button = { node, text: '', label: a['aria-label'] || a.title || '',
        href: a.disabled != null || a['aria-disabled'] === 'true' ? '' : (a.href || '').trim() };
    }
    if (tag === 'img' && button) button.label += a.alt || '';
    stack.push({ node, end: true });
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) stack.push({ node: node.childNodes[i] });
  }
  flush();
}

// 가게 업무에 저장한 영업시간(canon.hours)을 손님께 알리는 기준으로 쓴다. 다른 안내와 견줄 때는 늘 쉬는 요일만 보고, 답장에는 두 달 안에 따로 쉬는 날도 함께 적는다
const HOURS = '가게 업무의 영업시간', OPENING = ['영업시간', '휴무일'];
function savedHours(text, today) {
  const of = name => (text || '').split('\n').find(s => s.startsWith(name + ':'))?.slice(name.length + 1).trim() || '';
  const open = record('영업시간', of('영업시간')), off = of('휴무일').split(', ').filter(Boolean);
  if (!open) return [];
  const until = new Date(Date.parse(today) + 60 * 86400000).toISOString().slice(0, 10), days = off.filter(s => !date(s));
  // 이어서 사흘 넘게 쉬면 「12월 25일부터 30일까지」로 묶는다. 하루라도 빼면 손님이 헛걸음하므로 자르지 않는다. 두 달 안에 시작한 휴무는 그 뒤로 이어져도, 사이에 늘 쉬는 요일이 끼어도 끝날까지 적는다
  const runs = [], say = s => +s.slice(5, 7) + '월 ' + +s.slice(8) + '일', next = s => new Date(Date.parse(s) + 86400000).toISOString().slice(0, 10);
  const follow = (from, to) => { let s = next(from); while (s < to && days.includes('일월화수목금토'[new Date(s).getUTCDay()] + '요일')) s = next(s); return s === to; };
  for (const s of off.filter(s => date(s) && s >= today).sort()) {
    if (runs.length && follow(runs.at(-1).at(-1), s)) runs.at(-1).push(s);
    else if (s <= until) runs.push([s]);
    else break;
  }
  const near = runs.flatMap(r => (r.length > 2 ? [say(r[0]) + '부터 ' + (r[0].slice(0, 7) === r.at(-1).slice(0, 7) ? +r.at(-1).slice(8) + '일' : say(r.at(-1))) + '까지'] : r.map(say)));
  const regular = days.join(', ') || '없음', row = { source: HOURS, where: HOURS, basis: 'plan' };
  return [{ ...row, field: '영업시간', ...open }, { ...row, field: '휴무일', ...record('휴무일', regular), value: [...days, ...near].join(', ') || '없음' }];
}

function collect({ tables = {}, files = [], canon = {}, sites = [], today }) {
  const rows = [], notes = [], images = [], invalid = new Set(), management = new Map();
  function add(source, where, field, text, basis = '') {
    // 영업시간을 저장해 두었으면 표나 사업계획서에 적어 둔 옛 줄은 손님께 알릴 기준이 아니다. 저장한 것을 읽지 못했을 때도 옛 줄로 돌아가지 않는다
    if (basis && canon.hours && OPENING.includes(field)) return;
    const data = record(field, text);
    if (data) rows.push({ source, where, field, basis, ...data });
    else {
      if (basis === 'owner') invalid.add(field);
      notes.push(where + '의 ' + field + (isLink(field) ? ' 연결을 확인하지 못했습니다. 버튼의 공개 주소를 확인하세요.' : ' 표기를 확인하세요.'));
    }
  }
  for (const [i, r] of (tables.가게정보 || []).entries()) {
    const field = r.항목 === '관리주소' ? r.항목 : keyOf(r.항목), where = '가게정보 시트의 ' + (i + 1) + '번째 기록';
    if (!field || !safe(r.출처, 60) || !date(r.확인일) || r.확인일 > today) {
      if (r.출처 === '기준' && field && !(canon.hours && OPENING.includes(field))) invalid.add(field);
      notes.push(where + '의 출처, 항목과 확인일을 확인하세요.');
      continue;
    }
    // 관리 경로는 사업자가 표에 직접 적은 값만 허용한다. 접속이나 고객용 문안에 사용하지 않는다.
    if (field === '관리주소') {
      const url = address(r.내용);
      if (r.출처 === '기준' || !url.startsWith('https://') || /[?#]/.test(r.내용) || management.has(r.출처)) {
        notes.push(where + '의 관리주소를 확인하세요. 출처별로 공개 HTTPS 경로 한 개만 적어 주세요.');
        management.set(r.출처, '');
      } else management.set(r.출처, url);
      continue;
    }
    add(r.출처, r.출처 + ' (' + r.확인일 + ', ' + (i + 1) + '번째 기록)', field, r.내용, r.출처 === '기준' ? 'owner' : '');
  }
  const opening = savedHours(canon.hours, today);
  rows.push(...opening);
  if (canon.hours && !opening.length) notes.push('저장해 둔 영업시간을 읽지 못해 안내문에서 제외했습니다. 가게 업무의 자료 탭에서 「영업시간」을 다시 저장해 주세요.');
  if (canon.pricing && record('가격', canon.pricing)) add('사업계획서', '사업계획서 가격', '가격', canon.pricing, 'plan');
  for (const part of ['pricing', 'channels', 'products', 'oneLiner']) {
    for (const line of (canon[part] || '').split(/\r?\n/)) {
      readLine(line, (k, value) => add('사업계획서', '사업계획서', k, value, 'plan'));
    }
  }
  if (canon.pricing && !rows.some(r => r.basis === 'plan' && isPrice(r.field))) {
    notes.push('사업계획서에서 가격을 특정하지 못했습니다. 사업자료.xlsx의 가게정보 시트에 상품별 가격을 확인해 적어 주세요.');
  }
  function page(text, source, home) {
    const seen = new Set();
    readHtml(text, (key, value) => {
      const token = JSON.stringify([key, value]);
      if (seen.has(token)) return;
      seen.add(token);
      add(source, source, key, value);
    }, home);
    if (home && !seen.size) notes.push(source + '에서 점검할 공개 안내나 버튼을 읽지 못했습니다. 휴대폰에서 직접 확인하세요.');
  }
  for (const s of sites) {
    if (s.status !== 'ok' || !s.text || !s.mobile) continue;
    const home = address(s.finalUrl || s.url);
    if (!home || !address(s.url) || new URL(home).origin !== new URL(s.url).origin || Buffer.byteLength(s.text) > 512 * 1024) {
      notes.push('홈페이지의 주소가 바뀌었거나 본문을 읽을 수 없어 버튼을 점검하지 못했습니다.');
      continue;
    }
    page(s.text, home, home);
  }
  let remaining = 4 * 1024 * 1024;
  for (const f of files) {
    if (!f.name.startsWith('가게/')) continue;
    if (/\.(png|jpe?g)$/i.test(f.name)) { images.push(f); continue; }
    if (!/\.(txt|md|html?)$/i.test(f.name) || f.bytes.length > Math.min(remaining, 512 * 1024)) {
      notes.push(f.name + ' 파일을 읽지 못했습니다. 사업자료.xlsx의 가게정보 시트에 보이는 내용을 적어 주세요.');
      continue;
    }
    remaining -= f.bytes.length;
    const start = rows.length + notes.length;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(f.bytes);
      if (/\.html?$/i.test(f.name)) page(text, f.name);
      else text.split(/\r?\n/).forEach((line, i) => readLine(line, (key, value) => add(f.name, f.name + ' ' + (i + 1) + '행', key, value)));
    } catch { notes.push(f.name + ' 파일을 읽지 못했습니다. UTF-8 문서로 저장하세요.'); }
    if (start === rows.length + notes.length) notes.push(f.name + '에서 점검할 항목을 찾지 못했습니다. 항목과 내용을 한 줄씩 적어 주세요.');
  }
  return { rows, notes, invalid, images, management };
}

function links(ctx) {
  const result = new Map();
  for (const { url, field } of collect(ctx).rows) if (url) result.set(url, { url, label: field });
  return [...result.values()];
}

module.exports = { HOURS, collect, links, address, date, fields, isLink, isPrice, won };
