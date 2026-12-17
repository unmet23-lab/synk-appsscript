'use strict';

const {LIST, parseList, detail, date} = require('./solio-notice-source.cjs');
const {createPageFetcher} = require('./office-page-fetch.cjs');
const {hasSecret} = require('./solio-member-file.cjs');

const SIDO = Object.freeze(['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기',
  '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']);
const official = new Map([
  ['서울특별시', '서울'], ['부산광역시', '부산'], ['대구광역시', '대구'], ['인천광역시', '인천'],
  ['광주광역시', '광주'], ['대전광역시', '대전'], ['울산광역시', '울산'], ['세종특별자치시', '세종'],
  ['경기도', '경기'], ['강원특별자치도', '강원'], ['강원도', '강원'], ['충청북도', '충북'], ['충청남도', '충남'],
  ['전북특별자치도', '전북'], ['전라북도', '전북'], ['전라남도', '전남'], ['경상북도', '경북'],
  ['경상남도', '경남'], ['제주특별자치도', '제주'], ['제주도', '제주'],
]);

function regionsOf(row) {
  const tag = /^\s*\[([^\]]+)\]/.exec(row.title)?.[1].trim();
  for (const name of [tag, row.agency?.trim()]) {
    if (name === '전남광주' || name === '전남광주통합특별시') return ['전남', '광주'];
    if (SIDO.includes(name)) return [name];
    if (official.has(name)) return [official.get(name)];
  }
  return [];
}

const named = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', bull: '•',
  ndash: '–', mdash: '—', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ensp: ' ', emsp: ' '};
function decode(match, key) {
  if (key[0] !== '#') return Object.hasOwn(named, key) ? named[key] : match;
  const n = Number(key.slice(1).replace(/^x/i, '0x'));
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
}
const cut = (text, size) => text.slice(0, size).replace(/[\ud800-\udbff]$/, '').trim();
function extract(html) {
  const text = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\b[^>]*>|<\/(?:p|li|tr|div|dd|dt|h[1-6])\s*>/gi, '\n')
    .replace(/<\/(?:td|th)\s*>/gi, ' ').replace(/<[^<>]*>/g, '')
    .replace(/&([a-z]+|#\d{1,7}|#x[\da-f]{1,6});/gi, decode)
    .replace(/[\p{Cc}\p{Cf}]/gu, s => s === '\n' ? '\n' : ' ').replace(/[^\S\n]+/gu, ' ')
    .split('\n').map(line => line.trim()).filter(Boolean).join('\n');
  const start = text.indexOf('사업개요');
  if (start < 0) return '';
  return cut(text.slice(start).split(/※\s*본 지원사업/, 1)[0], 6000);
}

const source = {ok: false, code: 'SOURCE'};
const format = {ok: false, code: 'FORMAT'};
// 내려간 공고. 꼴이 바뀌어 읽지 못한 쪽(FORMAT)과 달리 다시 읽어도 소용없다.
const gone = {ok: false, code: 'GONE'};
function createNoticeReader({fetcher = createPageFetcher()} = {}) {
  async function page(client, url, signal, single = false) {
    let response;
    try { response = await client.read(url, {signal}); } catch { return source; }
    if (single && [404, 410].includes(response?.http)) return gone;
    if (response?.status !== 'ok' || response.finalUrl !== url) return source;
    return typeof response.text === 'string' ? {ok: true, text: response.text} : format;
  }
  async function fresh({seen, today, signal}) {
    // 이전 실행에서 읽지 못한 robots.txt를 이번에도 실패로 간주하지 않도록 한다.
    const client = fetcher.newRun?.() || fetcher;
    const known = new Set(seen), rows = [], found = new Set();
    let more = false;
    for (let i = 1; i <= 10; i++) {
      if (signal?.aborted) return source;
      const got = await page(client, LIST + (i === 1 ? '' : '&cpage=' + i), signal);
      if (!got.ok) return got;
      const list = parseList(got.text);
      if (!list) return format;
      if (list.every(row => known.has(row.sourceId))) return {ok: true, rows, more: false};
      more = false;
      for (const {sourceId: no, title, agency, period, deadline} of list) {
        if (known.has(no) || found.has(no)) continue;
        found.add(no);
        more = true;
        if (deadline && deadline < today) continue;
        rows.push({no, title, agency, period, deadline});
      }
    }
    return {ok: true, rows, more};
  }
  async function body(no, {signal} = {}) {
    const url = detail(no);
    if (!url) return gone;
    const got = await page(fetcher.newRun?.() || fetcher, url, signal, true);
    if (!got.ok) return got;
    const text = extract(got.text);
    return text.length < 40 ? format : {ok: true, text};
  }
  return {fresh, body};
}

const clean = (value, size = 120) => typeof value === 'string' ?
  cut(value.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim(), size) : '';
const stages = {idea: '준비 중', early: '초기 준비', operating: '운영 중', growth: '넓히는 중'};
const field = value => hasSecret(value) ? '' : clean(value, 500);
function ready(canon) {
  return [canon?.identity?.oneLiner, canon?.identity?.industry, canon?.essence?.products].some(value => !!field(value));
}
function storeText(canon, place) {
  const {identity, essence, audience} = canon || {};
  const fields = [
    ['가게가 있는 곳', [place?.sido, place?.sigungu].join(' ')], ['하는 일', identity?.oneLiner],
    ['업종', identity?.industry], ['상품', essence?.products], ['단계', stages[identity?.stage]],
    ['손님', audience?.targetCustomers], ['강점', essence?.differentiators],
  ];
  const lines = [];
  for (const [label, value] of fields) {
    const text = field(value);
    if (text) lines.push(label + ': ' + text);
  }
  return lines.join('\n');
}

function summary(row, size = 250) {
  return {no: row.no, title: clean(row.title, size), agency: clean(row.agency, size),
    period: clean(row.period, size), deadline: date(row.deadline) ? row.deadline : ''};
}
function lineOf(row) {
  const {title, agency, period} = summary(row);
  return cut([title, agency, period].join(' | '), 220);
}
function docOf(row, body) {
  const {title, agency, period} = summary(row);
  return [title, agency, period, cut(body, 6000)].join('\n');
}
// 글자와 숫자, 단위 기호(%, ㎡, 원화 표시 등)만 남긴다. 수 속의 소수점은 두고 자릿수 쉼표는 뺀다(「1.5억」이 「15억」이, 「3%」가 「3」이 되지 않게).
const letters = text => text.replace(/(\d),(?=\d)/g, '$1').replace(/(?<!\d)\.|\.(?!\d)/g, '').replace(/[^\p{L}\p{N}\p{Sc}\p{So}.%‰]/gu, '');
// 금액과 숫자는 소수점과 자릿수를 그대로 둔 채 제목의 숫자와 통째로 맞아야 한다(1.5억과 15억, 15억과 5억을 가른다).
const numbers = text => (text.match(/\d+(?:[.,]\d+)*/g) || []).map(n => n.replace(/,/g, ''));
// 낱말이 제목 안에 있되, 낱말 끝의 수가 제목에서 더 긴 수의 한 조각이 아니어야 한다(「1.5억」 속의 「5억」, 「제15차」 속의 「5차」).
const digit = char => /[\d.]/.test(char || '');
function within(title, word) {
  for (let at = title.indexOf(word); at >= 0; at = title.indexOf(word, at + 1)) {
    if (digit(word[0]) && digit(title[at - 1])) continue;
    if (digit(word.at(-1)) && digit(title[at + word.length])) continue;
    return true;
  }
  return false;
}
function toRow(row, answer, at) {
  const gain = clean(answer?.gain);
  if (!gain || !['check', 'fit'].includes(answer.verdict)) return null;
  const info = summary(row, 120), title = letters(info.title), figures = new Set(numbers(info.title));
  const name = clean(answer.name, 40);
  // 수로 끝난 낱말은 뒤 낱말과 붙여 대조한다. 수와 그 뒤 단위는 제목에서 붙은 한 덩이로 맞아야 한다(「5 억원」, 「5 배」, 「3 %」).
  const words = name.replace(/(\d)\s+(?=\S)/gu, '$1').split(' ').map(letters).filter(Boolean);
  const fits = words.length && words.every(word => within(title, word)) && numbers(name).every(n => figures.has(n));
  return {...info, name: fits ? name : '',
    found: at, gain, why: clean(answer.why), check: clean(answer.check), ready: clean(answer.ready)};
}

module.exports = {SIDO, regionsOf, createNoticeReader, ready, storeText, lineOf, docOf, summary, toRow};
