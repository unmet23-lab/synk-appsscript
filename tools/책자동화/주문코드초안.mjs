#!/usr/bin/env node
// 발급과 안내문 보관까지만 한다. 판매처 전송은 구매 내역 대조 후 사람이 한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { isCalendarDay as validDate, koreanDay as kst } from '../../docs/마케팅/온라인마케팅지도/engagement/company/book-releases.mjs';
import { 공용작업본 } from '../lib/공용작업본.js';

const root = path.resolve(import.meta.dirname, '../..');
const local = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local'), 'synk');
const read = file => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const readJson = file => JSON.parse(read(file));
class OrderError extends Error {}
function check(ok, message) {
  if (!ok) throw new OrderError(message);
}

function privatePath(file, repo) {
  const target = path.resolve(file);
  const roots = [path.resolve(repo), 공용작업본(repo)];
  for (let part = target; ; part = path.dirname(part)) {
    const git = path.join(part, '.git');
    const info = fs.lstatSync(part, { throwIfNoEntry: false });
    const metadata = info?.isDirectory() && fs.lstatSync(git, { throwIfNoEntry: false });
    const worktree = metadata && (!metadata.isDirectory() || fs.existsSync(path.join(git, 'HEAD')));
    check(!worktree && !info?.isSymbolicLink() && !roots.some(base => path.relative(base, part) === ''),
      '원장과 안내문은 저장소 밖의 비공개 경로에 보관하세요.');
    if (path.dirname(part) === part) return target;
  }
}

function atomic(file, text, { exclusive = false } = {}) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try { fs.writeFileSync(fd, text); } finally { fs.closeSync(fd); }
    // 이미 보관한 구매자 안내문은 다른 실행과 경합하더라도 덮지 않는다.
    if (exclusive) fs.linkSync(tmp, file);
    else fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}

const channels = ['kmong', 'gumroad', 'whop', 'taling'];
const aliases = new Map([['크몽', 'kmong'], ['탈잉', 'taling'], ['검로드', 'gumroad'], ['검로드닷컴', 'gumroad'], ['웝', 'whop']]);
const channelOf = word => aliases.get(word) ?? word?.toLowerCase();
const channelPattern = /크몽|탈잉|검로드|웝|\b(?:kmong|gumroad|whop|taling)\b/gi;
const bookId = /^(?:899460|ai-manual(?:-(?:ko|en|mn))?(?:-v1|-(?:12|24|52)w)?|vibe-coding)$/i;
const book = /\b899460\b|실전\s*AI\b|바이브\s*코딩|\b(?:practical AI|vibe[ -]coding|AI[ -](?:& )?manual)\b/i;
const uncertain = /취소|환불|거절|실패|보류|미결제|입금\s*전|대기|문의|요청|예정|추정|테스트|불명|미확인|확인\s*필요|[?？]|cancel|refund|chargeback|declined|failed|pending|unpaid|inquiry|test order|not paid|dispute/i;
const orderLabel = /(?:주문\s*(?:번\s*호|ID|#)|\b(?:order|sale|purchase)\s*(?:id\b|number\b|no\b\.?|#))[*`]*\s*[:：#=]?\s*[*`]*([^\s,;|)\]\/&]+)/gi;
const orderValue = value => value.replace(/[.*`]+$/, '');
const hash = value => createHash('sha256').update(value).digest('hex');

function matchesBook({ productId = '', productName = '' }) {
  if (Number.isSafeInteger(productId)) productId = String(productId);
  if (productId != null && typeof productId !== 'string') return false;
  if (productName != null && typeof productName !== 'string') return false;
  const code = productId?.trim(), title = productName?.trim();
  return !!(code || title) && (!code || bookId.test(code)) && (!title || book.test(title));
}

function identity(row) {
  if (typeof row?.channel !== 'string') return;
  const channel = channelOf(row.channel.trim());
  if (!channels.includes(channel)) return;
  const raw = Number.isSafeInteger(row.orderId) ? String(row.orderId) : row.orderId;
  if (typeof raw !== 'string' || /\p{Cc}/u.test(raw)) return;
  const orderId = raw.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,79}$/.test(orderId) || /^(?:unknown|none|null|undefined|pending|na|tbd|899460)$/i.test(orderId)) return;
  return { channel, orderId, key: channel + ':' + hash(orderId.toUpperCase()) };
}

export function normalizeOrder(row) {
  const id = identity(row);
  if (!id) return;
  const { channel } = id;
  const lang = row.lang === undefined ? (['gumroad', 'whop'].includes(channel) ? 'en' : 'ko') : row.lang;
  const weeks = row.weeks === undefined ? 52 : row.weeks;
  if (!['ko', 'en'].includes(lang) || ![12, 24, 52, '12', '24', '52'].includes(weeks)) return;
  if (row.status !== undefined && !/^(?:paid|completed|confirmed|new|구매완료|결제완료|주문완료)$/i.test(row.status)) return;
  if ((row.paid !== undefined && row.paid !== true) || row.refunded || row.cancelled || row.canceled || row.needsManualReview) return;
  if (!matchesBook(row)) return;
  return { ...id, lang, weeks: Number(weeks) };
}

// 한 알림의 판매처, 상품, 주문번호를 다른 메일에서 가져와 조합하지 않는다.
const mailLocation = Symbol('mailLocation');
const blockedKeys = Symbol('blockedKeys');
// 제목 없는 예전 요약은 한 줄이 한 메일이다. 답장 초안은 주문 근거로 쓰지 않는다.
function* mailSections(markdown) {
  let section, draft = false;
  for (const [i, line] of markdown.split(/\r?\n/).entries()) {
    if (/^##\s/.test(line)) {
      if (section) yield section;
      section = { start: i + 1, lines: [] };
      draft = false;
    }
    if (/^###\s+답장 초안/.test(line)) draft = true;
    if (draft) continue;
    if (section) section.lines.push(line);
    else yield { start: i + 1, lines: [line] };
  }
  if (section) yield section;
}

// 주문번호와 나란히 적힌 다른 번호도 보류 목록에 넣되, 단위가 있는 수치는 건너뛴다.
const contextNumber = /^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}:\d{2}(?::\d{2})?|[$₩]\s*\d[\d,.]*|\d+(?:,\d{3})*(?:\.\d+)?\s*(?:원|KRW\b|USD\b|건|개|주(?!문)|weeks?\b))(?=$|[\s,;|/&)\]])/i;
function followingIds(tail) {
  const extra = [];
  while (tail) {
    const separator = /^(?:\s*[,/&]\s*|\s*(?:또는|or\b)\s*|\s+)/i.exec(tail);
    if (!separator) break;
    tail = tail.slice(separator[0].length);
    const context = contextNumber.exec(tail);
    if (context) { tail = tail.slice(context[0].length); continue; }
    const token = /^[*`]*([a-z0-9][a-z0-9_-]{1,79})[*`]*\.?(?=$|[\s,;|/&)\]])/i.exec(tail);
    if (!token || !/\d/.test(token[1])) break;
    extra.push(token[1]);
    tail = tail.slice(token[0].length);
  }
  return extra;
}

export function mailOrders(markdown, date) {
  const rows = [];
  for (const { start, lines } of mailSections(markdown)) {
    const text = lines.join('\n');
    const unsure = uncertain.test(text.replace(/https?:\/\/\S+/gi, ''));
    const sellers = new Set((text.match(channelPattern) || []).map(channelOf));
    if (!/주문|구매|판매|결제|\b(?:order|sale|purchase|sold)\b/i.test(text)) continue;
    const ids = [...text.matchAll(orderLabel)];
    const numbers = ids.map(m => orderValue(m[1]));
    if (!sellers.size && !(unsure && ids.length)) continue;
    const durations = [...text.matchAll(/(\d+)\s*(?:주(?!문)|weeks?\b)/gi)];
    const productId = text.match(/상품\s*(?:번호|ID)\s*[:：#]?\s*(\d+)/i)?.[1];
    const productName = text.replace(orderLabel, '').match(book)?.[0];
    const channel = [...sellers][0];
    const moreNumbers = ids.flatMap(m => followingIds(text.slice(m.index + m[0].length)));
    const location = { date, line: start + (ids.length ? text.slice(0, ids[0].index).split('\n').length - 1 : 0) };
    if (sellers.size !== 1 || !productName || unsure || ids.length !== 1 ||
        durations.length > 1 || moreNumbers.length || !/\d/.test(numbers[0]) || /^\d{4}-\d\d-\d\d$/.test(numbers[0])) {
      const blocked = [];
      for (const seller of sellers.size ? sellers : channels) {
        for (const orderId of [...numbers, ...moreNumbers]) {
          const id = identity({ channel: seller, orderId });
          if (id) blocked.push(id.key);
        }
      }
      rows.push({ [mailLocation]: location, [blockedKeys]: blocked });
      continue;
    }
    rows.push({ channel, productId, productName, orderId: numbers[0], weeks: durations[0]?.[1], [mailLocation]: location });
  }
  return rows;
}

function structured(file) {
  const data = readJson(file);
  const orders = Array.isArray(data) ? data : data?.orders;
  check(Array.isArray(orders), '입력은 주문 배열 또는 orders 배열을 가진 객체여야 합니다.');
  return orders;
}

function inputs(input, today) {
  if (input && fs.statSync(input).isFile()) return structured(input);
  const base = input || local;
  const inbox = input ? [path.join(base, 'inbox.json'), path.join(base, 'book-orders/inbox.json')] :
    [path.join(base, 'book-orders/inbox.json')];
  const rows = inbox.filter(file => fs.existsSync(file)).flatMap(structured);
  const sweep = path.join(base, 'mail-sweep');
  const dirs = input ? [base, sweep] : [sweep];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.md$/i.test(entry.name)) continue;
      const file = path.join(dir, entry.name);
      const date = entry.name.match(/\d{4}-\d\d-\d\d/)?.[0] || kst(fs.statSync(file).mtimeMs);
      if (!validDate(date) || date > today || Date.parse(today) - Date.parse(date) >= 7 * 86400000) continue;
      rows.push(...mailOrders(read(file), date));
    }
  }
  return rows;
}

function loadLedger(file) {
  if (!fs.existsSync(file)) return {};
  const ledger = readJson(file);
  check(ledger && typeof ledger === 'object' && !Array.isArray(ledger) &&
    Object.entries(ledger).every(([key, date]) => /^(kmong|taling|gumroad|whop):[a-f0-9]{64}$/.test(key) && validDate(date)),
  '처리 원장의 형식을 확인하세요. 기존 기록은 덮어쓰지 않습니다.');
  return ledger;
}

function argsFor({ channel, orderId, weeks, lang }) {
  return ['tools/책코드.mjs', '발급', '--판매처', channel, '--주문', orderId, '--주', String(weeks), '--언어', lang];
}

function issue(args, repo) {
  return execFileSync(process.execPath, args, { cwd: repo, timeout: 120000, windowsHide: true, encoding: 'utf8', stdio: 'pipe' });
}

// 책코드.mjs의 첫 줄은 운영자용이다. 두 번째 줄부터 공식 안내문을 그대로 보존한다.
export function parseIssued(output, { weeks, lang }) {
  const [header, ...lines] = String(output).replaceAll('\r\n', '\n').trim().split('\n');
  const match = /^rc_[a-f0-9]{24}\s+(SYNK-[A-Z0-9]{4}-[A-Z0-9]{4})\s+(\d+)주\s+(?:새로|이미) 발급한 코드$/.exec(header);
  check(match && Number(match[2]) === weeks, '발급 결과가 불완전합니다.');
  const code = match[1];
  const link = 'https://synk.im/ai/manual/' + (lang === 'en' ? 'en/' : '') + '#k=' + code;
  const period = weeks + (lang === 'ko' ? '주' : ' weeks');
  check(lines.length === 7 && lines.every(s => s.trim()) && lines[2] === link && lines[3].includes(code) &&
    lines[4].includes(period) && lines.filter(l => l.includes('https://')).length === 1, '구매자 안내를 확인하지 못했습니다.');
  return lines.join('\n') + '\n';
}

async function processOrders(rows, ledgerFile, archive, today, execute, runner, repo) {
  const ledger = loadLedger(ledgerFile);
  const report = { execute, newOrders: [], duplicateSkipped: 0, needsManualReview: [], issued: 0, errors: [] };
  const unique = new Map();
  for (const [index, row] of rows.entries()) {
    const order = normalizeOrder(row);
    if (!order) {
      const id = identity(row);
      if (id) unique.set(id.key, null);
      for (const key of row?.[blockedKeys] ?? []) unique.set(key, null);
      report.needsManualReview.push({ index: index + 1, ...row?.[mailLocation], reason: '판매처, 상품, 결제 상태 또는 주문 정보 확인' });
      continue;
    }
    const { key, lang, weeks } = order;
    if (Object.hasOwn(ledger, key)) {
      report.duplicateSkipped++;
    } else if (unique.has(key)) {
      const previous = unique.get(key);
      if (!previous) continue;
      if (previous.lang !== lang || previous.weeks !== weeks) {
        unique.set(key, null);
        report.needsManualReview.push({ index: index + 1, reason: '같은 주문의 언어 또는 이용 기간이 다름' });
      } else report.duplicateSkipped++;
    } else unique.set(key, order);
  }
  for (const order of unique.values()) {
    if (!order) continue;
    const { channel, lang, weeks, key } = order;
    const ref = channel + '-' + key.split(':')[1].slice(0, 8);
    const command = ['node', ...argsFor({ ...order, orderId: '[가림]' })].join(' ');
    report.newOrders.push({ ref, channel, lang, weeks, command });
    if (!execute) continue;
    const dest = privatePath(path.join(archive, today, ref + '.md'), repo);
    let reason = '안내문 보관 경로를 확인하세요.';
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      if (fs.existsSync(dest)) {
        report.needsManualReview.push({ ref, reason: '원장에 없는 같은 이름의 안내문이 있습니다.' });
        continue;
      }
      reason = '발급 또는 결과 확인 실패';
      const message = parseIssued(await runner(argsFor(order), repo), order);
      reason = '발급 후 안내문 보관 실패';
      atomic(dest, message, { exclusive: true });
      reason = '안내문 보관 후 원장 저장 실패';
      atomic(ledgerFile, JSON.stringify({ ...ledger, [key]: today }, null, 2) + '\n');
      ledger[key] = today;
      report.issued++;
    } catch {
      report.errors.push({ ref, reason });
    }
  }
  return report;
}

export async function main(argv, { runner = issue, repo = root, now = Date.now() } = {}) {
  const flag = { type: 'boolean' }, arg = { type: 'string' };
  const { values: opts, tokens } = parseArgs({ args: argv, tokens: true, options: {
    입력: arg, 보관폴더: arg, 원장: arg, 실행: flag, 미리보기: flag, json: flag,
  } });
  check(!(opts.실행 && opts.미리보기) && tokens.length === Object.keys(opts).length &&
    Object.values(opts).every(v => typeof v !== 'string' || v.trim()), '실행 옵션을 확인하세요.');
  const archive = privatePath(opts.보관폴더 ?? path.join(os.homedir(), 'Documents/SYNK-보관함/도서/주문코드초안'), repo);
  const ledger = privatePath(opts.원장 ?? path.join(local, 'book-orders/processed.json'), repo);
  const today = kst(now);
  const rows = inputs(opts.입력, today);
  if (!opts.실행 || !rows.length) return processOrders(rows, ledger, archive, today, Boolean(opts.실행), runner, repo);
  // 같은 원장을 쓰는 예약과 수동 실행이 동시에 발급하지 않도록 읽기 전에 선점한다.
  const lock = ledger + '.lock';
  fs.mkdirSync(path.dirname(ledger), { recursive: true, mode: 0o700 });
  check(!fs.existsSync(lock), '주문 원장이 사용 중입니다. 중복 실행 여부를 확인하세요.');
  fs.writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
  try {
    return await processOrders(rows, ledger, archive, today, true, runner, repo);
  } finally {
    fs.unlinkSync(lock);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await main(process.argv.slice(2));
    console.log(JSON.stringify(result, null, process.argv.includes('--json') ? 0 : 2));
    if (result.errors.length) process.exitCode = 1;
  } catch (e) {
    console.error(e instanceof OrderError ? e.message : '주문 입력과 실행 옵션을 확인하세요.');
    process.exitCode = 2;
  }
}
