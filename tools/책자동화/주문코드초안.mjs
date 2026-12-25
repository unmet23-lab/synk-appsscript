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
// 취소나 환불이 끝났다는 말을 읽는다. 막을 말을 하나씩 더하면 조건, 부정, 다시 산 이야기, 다른 일의 취소가 끝없이 새므로 거꾸로 한다. 글을 문장부호마다 조각으로 나눠
// 모든 조각이 처음부터 끝까지 아래 아는 말일 때만 끝난 것으로 본다. 앞이든 뒤든 모르는 말이 하나라도 남으면 주문이 살아 있는 것으로 둔다.
// 끝난 취소를 놓치면 자리가 하나 덜 비는 데 그치지만, 살아 있는 주문의 자리를 풀면 지키지 못할 약속이 나간다.
const undoneBefore = [ // 「환불 완료」 앞에 와도 되는 말: 누가, 왜, 무엇을, 언제, 얼마나
  '(?:구매자|손님|고객|판매자|크몽(?:\\s?(?:고객센터|운영팀))?)(?:님|\\s?측)?(?:이|가|은|는|께서|의|에서|에게)?', '(?:단순\\s?)?(?:요청|신청|사정|변심|합의)(?:으로|로|에\\s?따라)',
  '(?:취소|환불)\\s?(?:요청|신청)이\\s?(?:승인|수락)되어', '\\d+시간\\s?(?:안에|동안)\\s?(?:답|답변|응답)이\\s?없어서?', '(?:해당\\s?)?(?:주문|구매|결제|거래|판매|결제\\s?금액|건)(?:이|가|은|는|을|를|의)?',
  '이|가|은|는|을|를|의|에?\\s?대한', '오늘|어제|이미|방금', '(?:전액|모두|전부|자동|최종|즉시)(?:으로)?'].join('|');
const undonePart = new RegExp(`^(?:(?:${undoneBefore})\\s?){0,8}(?:취소|환불)(?:\\s?(?:및|와|과|후)\\s?(?:전액\\s?)?(?:취소|환불))?(?:\\s?(?:처리|절차))?(?:이|가|은|는|을|를)?\\s?(?:(?:모두|전부|정상적으로|최종)\\s?)?` +
  '(?:(?:(?:완료|확정|처리)\\s?)?(?:(?:되었|됐|했|하였|하셨|해\\s?드렸)(?:습니다|다|음|어요)|됨|함|(?:되었|됐)다는\\s?(?:안내|알림|메일))|(?:완료|확정)(?:\\s?(?:안내|알림|메일)|입니다)?|끝났습니다|끝남)$');
// 곁에 있어도 뜻을 바꾸지 않는 조각: 제목, 「상태」 칸, 남은 일이 없다는 말
const undoneBeside = new RegExp('^(?:크몽|(?:크몽\\s?)?(?:(?:주문|구매|판매|거래)\\s?)?(?:(?:취소|환불)\\s?)?(?:안내|알림|메일)|중요\\s?알림|(?:주문\\s?|거래\\s?)?상태|(?:추가\\s?(?:문의|조치)|(?:따로|더)\\s?하실\\s?일)(?:는|은)?\\s?(?:필요\\s?)?(?:없음|없습니다)|' +
  '정산에서\\s?(?:빠짐|빠졌습니다|제외됨|제외되었습니다)|거래가\\s?(?:닫혔습니다|종료되었습니다))?$');
const orderLabel = /(?:주문\s*(?:번\s*호|ID|#)|\b(?:order|sale|purchase)\s*(?:id\b|number\b|no\b\.?|#))[*`]*\s*[:：#=]?\s*[*`]*([^\s,;|)\]\/&]+)/gi;
const orderValue = value => value.replace(/[.*`]+$/, '');
// 「주문번호 ORD-1이」처럼 붙은 조사를 뗀다. 코드를 내주는 데는 쓰지 않고, 보류하거나 자리를 돌려줄 주문을 찾는 데만 쓴다.
const looseId = value => /^[a-z0-9][\w-]*/i.exec(value)?.[0] ?? '';
const partsOf = text => {
  // 번호와 상품 이름은 뜻을 바꾸지 않으므로 뺀다. 번호에 붙은 말(「ORD-1말고」)은 남긴다. 구성과 금액은 한 번만 빼서 둘을 견주는 글을 거르고, 일부만 돌려준 환불도 「환불 완료」라고 적히므로 금액은 PREMIUM 값만 뺀다.
  const said = text.replace(orderLabel, (_, value) => ' ' + value.slice(looseId(value).length)).replace(/상품\s*(?:번호|ID)\s*[:：#]?\s*\d+/gi, ' ')
    .replace(/(?:실전\s*AI|바이브\s*코딩)(?:\s*&\s*바이브\s*코딩)?(?:\s*매뉴얼)?/gi, ' ').replace(/\b(?:STANDARD|DELUXE|PREMIUM)\b/i, ' ').replace(/(?<![\d,])199,?000\s*원/, ' ')
    .replace(/(?:취소|환불)\s*[(/·]\s*(?:취소|환불)\)?/g, '환불')
    // 「취소되어 정산에서 빠짐」, 「환불이 모두 끝나 거래가 닫혔습니다」, 「취소되었고 환불도…」처럼 이어지는 말은 두 조각이다.
    .replace(/(취소|환불|완료)(?:되어|돼|되었고|됐고|되었으며)(?=[\s,])/g, '$1됨\n').replace(/끝나(?=\s)/g, '끝남\n');
  return said.split(/[\n;,:：|/()[\]]|[.!](?=\s|$)|\s[-–—]\s/).map(part => part.replace(/[\s*`•#「」『』"'“”‘’-]+/g, ' ').trim());
};
const allKnown = part => text => {
  const parts = partsOf(text);
  return parts.some(x => part.test(x)) && parts.every(x => part.test(x) || undoneBeside.test(x));
};
export const isUndone = allKnown(undonePart);
// 처음 산 때를 적은 줄. 같은 주문의 취소와 나란히 있어도 취소를 뒤집지 않는다.
const isPaid = allKnown(/^(?:크몽(?:에서)?\s?)?(?:(?:새|신규|오늘|방금)\s?)?(?:주문|결제|구매|판매)(?:이|가)?\s?(?:(?:완료|확정|접수)(?:됨|되었습니다|됐습니다|했습니다)?|들어왔습니다|들어옴|되었습니다|됨)?$/);
// 주문 상태 칸에 한 마디로 적힌 값. 메일 글의 「환불」 한 마디는 끝났는지 알 수 없어 자리를 풀지 않는다.
const undoneStatus = /^\s*(?:취소|환불|cancell?ed|refunded|chargeback)\s*$/i;
const hash = value => createHash('sha256').update(value).digest('hex');

// 크몽 세 구성(2026-12-22). 메일 요약은 말을 바꿔 쓰므로 확실한 표시(제목 전체, 영문 대문자 이름)가 한 구성만 가리키고
// 그 구성과 어긋나는 말이 하나도 없을 때만 구성을 정한다. 어긋나면 셋을 모두 돌려주어 사람이 구매 내역을 확인하게 한다.
const PLANS = ['STANDARD', 'DELUXE', 'PREMIUM'];
// 디럭스 제목에는 「스탠다드」가, 프리미엄 제목에는 「디럭스」가 들어 있어 제목은 먼저 떼어 낸다.
const planTitles = [
  ['STANDARD', /(?:스탠다드\s*)?웹북\s*1년\s*\+\s*매뉴얼\s*\+\s*작업\s*폴더/g],
  ['DELUXE', /스탠다드\s*\+\s*1:1\s*질문\s*3회/g],
  ['PREMIUM', /디럭스\s*\+\s*1시간\s*화면\s*공유/g],
];
// 이 말이 있으면 살 수 있었던 구성. 값은 할인이나 추가 선택으로 겹칠 수 있어 혼자서는 구성을 정하지 못한다.
const planHints = [
  [/standard|스탠다드/i, ['STANDARD']], [/deluxe|디럭스/i, ['DELUXE']], [/premium|프리미엄/i, ['PREMIUM']],
  [/(?<![\d,])59,?000\s*(?:원|KRW\b)/, ['STANDARD']], [/(?<![\d,])99,?000\s*(?:원|KRW\b)/, ['DELUXE']], [/(?<![\d,])199,?000\s*(?:원|KRW\b)/, ['PREMIUM']],
  [/질문|질의|Q\s*(?:&|n)?\s*A|3회|세\s*번/i, ['DELUXE', 'PREMIUM']], [/화면|화상|원격|코칭|상담|미팅|줌|1시간|한\s*시간|60분/, ['PREMIUM']],
  [/추가|옵션\s*변경|구성\s*변경|업그레이드|상위|할인|쿠폰|캐시/, []],
];
export function plansIn(text) {
  const sure = new Set();
  for (const [plan, title] of planTitles) text = text.replace(title, () => { sure.add(plan); return ' '; });
  for (const plan of PLANS) if (new RegExp(`\\b${plan}\\b`).test(text)) sure.add(plan);
  if (/\+/.test(text) && !sure.has('PREMIUM')) return [...PLANS];
  const hints = planHints.filter(([word]) => word.test(text)).map(([, plans]) => plans);
  if (!sure.size && !hints.length) return [];
  const [plan] = sure;
  return sure.size === 1 && hints.every(plans => plans.includes(plan)) ? [plan] : [...PLANS];
}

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
  // 표시가 없거나 둘 이상이면 구성을 정하지 않고 사람이 구매 내역에서 확인하게 둔다.
  const tiered = channel === 'kmong' && lang === 'ko' && Number(weeks) === 52;
  const plans = tiered ? plansIn([row.plan].flat().filter(x => typeof x === 'string').join(' ').toUpperCase()) : null;
  return { ...id, lang, weeks: Number(weeks), plans };
}

// 한 알림의 판매처, 상품, 주문번호를 다른 메일에서 가져와 조합하지 않는다.
const mailLocation = Symbol('mailLocation');
const blockedKeys = Symbol('blockedKeys');
const undoneKeys = Symbol('undoneKeys');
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

// 목록 한 칸, 표 한 줄, 번호 하나가 메일 하나다. 위의 작은 제목과 상위 목록, 아래로 이어지는 줄은 그 줄의 뜻을 바꿀 수 있어 함께 읽는다.
const listMark = /^\s*(?:[-*•+|]|\d+[.)]|[①-⑳]|###)/;
function noteAt(lines, i) {
  const depth = line => line.search(/\S/), note = [lines[i]];
  for (const line of lines.slice(i + 1)) {
    if (line.match(orderLabel) || listMark.test(line) && depth(line) <= depth(lines[i])) break;
    note.push(line);
  }
  let at = depth(lines[i]);
  for (const line of lines.slice(1, i).reverse()) {
    const title = /^\s*###/.test(line);
    if (title || listMark.test(line) && depth(line) < at) note.push(line);
    if (title) break;
    if (listMark.test(line)) at = Math.min(at, depth(line));
  }
  return note.join('\n');
}

export function mailOrders(markdown, date) {
  const rows = [];
  for (const { start, lines } of mailSections(markdown)) {
    const text = lines.join('\n');
    const plain = text.replace(/https?:\/\/\S+/gi, ''), unsure = uncertain.test(plain);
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
      const keysOf = found => [...(sellers.size ? sellers : channels)].flatMap(seller => found.map(orderId => identity({ channel: seller, orderId: looseId(orderId) })?.key)).filter(Boolean);
      const blocked = keysOf([...numbers, ...moreNumbers]);
      // 하루 요약은 한 절에 여러 메일을 한 줄씩 적으므로 줄마다 읽는다. 제목에 판매처가 있고 주문번호가 하나뿐이며 목록이 아닌 글만 통째로 한 메일이다.
      // 끝난 취소는 그 줄이 가리키는 주문 하나에만 적용하고, 어느 주문인지 모르면 주문이 살아 있는 것으로 둔다.
      const single = ids.length === 1 && /^##\s/.test(lines[0]) && lines[0].match(channelPattern) && !lines.some(line => listMark.test(line));
      const over = note => isUndone(note.replace(/https?:\/\/\S+/gi, ''));
      const said = (single ? [text] : lines).flatMap((note, i) => {
        const found = new Set([...note.matchAll(orderLabel)].flatMap(m => [looseId(m[1]), ...followingIds(note.slice(m.index + m[0].length))]));
        return found.size ? [{ keys: keysOf([...found]), paid: isPaid(note), gone: found.size === 1 && over(note) && (single || over(noteAt(lines, i))) }] : [];
      });
      // 한 절의 줄은 시각 차례가 아니라 중요한 차례로 적힌다. 그래서 같은 주문을 적은 줄이 여럿이면 처음 산 줄을 빼고 모두 끝난 취소일 때만 푼다.
      const undone = blocked.filter(key => {
        const mine = said.filter(x => x.keys.includes(key));
        return mine.some(x => x.gone) && mine.every(x => x.gone || x.paid);
      });
      rows.push({ [mailLocation]: location, [blockedKeys]: blocked, [undoneKeys]: undone, cancelled: undone.length > 0 && blocked.every(key => undone.includes(key)) });
      continue;
    }
    rows.push({ channel, productId, productName, orderId: numbers[0], weeks: durations[0]?.[1], plan: plansIn(text), [mailLocation]: location });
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

function loadLedger(file, name = '처리 원장', day = '') {
  if (!fs.existsSync(file)) return {};
  const ledger = readJson(file);
  check(ledger && typeof ledger === 'object' && !Array.isArray(ledger) &&
    Object.entries(ledger).every(([key, date]) => /^(kmong|taling|gumroad|whop):[a-f0-9]{64}$/.test(key) && validDate(date + day)),
  name + '의 형식을 확인하세요. 기존 기록은 덮어쓰지 않습니다.');
  return ledger;
}

// PREMIUM의 1시간 화면 공유는 한 달에 다섯 분까지 받는다. 처리 원장 옆에 주문 해시와 자리를 잡은 달만 적고, 그 달이 차면 빈자리가 있는 다음 달로 넘긴다.
// 한 주문은 몇 번을 물어도 처음 잡은 자리 하나만 쓴다. 실제로 메시지를 보내는 크몽전달도 이 장부를 함께 써야 수가 맞는다.
const monthSeats = 5; // 바꾸면 글에 적힌 「다섯」도 함께 고친다
const shareStart = '2027-01'; // 화면 공유는 2027년 1월 4일부터 한다. 그 전에 산 분도 1월에 만나므로 1월 자리로 센다
const monthName = month => Number(month.slice(5)) + '월';
export function seatBook(dir, save = true) {
  const file = path.join(dir, 'share-seats.json'), load = () => loadLedger(file, '화면 공유 자리 기록', '-01');
  let seats = load();
  const keep = () => save && atomic(file, JSON.stringify(seats, null, 2) + '\n');
  const open = month => {
    while (Object.values(seats).filter(at => at === month).length >= monthSeats)
      month = new Date(Date.UTC(...month.split('-').map(Number))).toISOString().slice(0, 7);
    return month;
  };
  return {
    free(key) {
      if (!Object.hasOwn(seats, key)) return;
      delete seats[key];
      keep();
    },
    // 구성을 모르는 주문은 hold를 끄고 불러, 새로 잡지 않고 이미 잡은 달이나 지금 빈 달만 본다.
    seat(today, key, hold = true) {
      if (save) seats = load();
      const thisMonth = today.slice(0, 7), month = thisMonth < shareStart ? shareStart : thisMonth, at = seats[key] ?? open(month);
      if (hold && !seats[key]) { seats[key] = at; keep(); }
      // 화면 공유를 시작하기 전에는 찬 달이 이번 달이 아니라 1월이다.
      const next = open(month), full = month > thisMonth ? monthName(month) : '이번 달';
      return { full, later: at > month ? monthName(at) : '',
        notice: next > month ? `${full} 화면 공유 다섯 자리가 찼습니다. 다음 빈자리는 ${monthName(next)}입니다.` : '' };
    },
  };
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

// 구매 직후 크몽 메시지. 글은 판매 글과 함께 준비한 원문이고 구성에 따라 뒤의 두 문단만 달라진다.
const kmongText = {
  intro: code => `안녕하세요. 『실전 AI & 바이브 코딩 매뉴얼』을 구매해 주셔서 고맙습니다.

84쪽 매뉴얼 PDF는 크몽에서 바로 내려받으실 수 있습니다. 이 메시지와 함께 보내 드린 작업 폴더 11종도 사용하시는 컴퓨터에 받아 압축을 풀어 두세요.

주간 업데이트 웹북은 아래 링크를 누르면 바로 열립니다.
https://synk.im/ai/manual/#k=${code}
링크가 열리지 않으면 https://synk.im/ai/manual/ 에 들어가 개인 코드 ${code} 를 입력해 주세요. 처음 연 날부터 1년(52주) 동안 매주 새 글을 받아 보실 수 있습니다. 링크와 코드는 구매하신 분 전용이니 다른 분께 전달하지 말아 주세요.`,
  question: '함께 고르신 1:1 질문 3회는 이 크몽 메시지로 이용하실 수 있습니다. 따라 하다 막힌 곳을 세 번까지 물어보실 수 있습니다.',
  // 그 달(full) 자리가 찼으면 빈자리가 있는 달(later)의 날짜를 여쭙는다.
  share: (later, full = '이번 달') => `${later ? `1시간 1:1 화면 공유는 한 달에 다섯 분까지 도와드리는데 ${full} 자리가 모두 찼습니다. ${later} 중에` :
    '1시간 1:1 화면 공유 일정을 맞추기 위해'} 가능하신 날짜와 시간 두세 개를 메시지로 보내 주시면 확인 후 안내해 드립니다. 당일에는 윈도우 10, 11이나 맥 컴퓨터, 인터넷, 깃허브 무료 계정을 미리 준비해 주셔야 합니다. 화면을 함께 보는 동안 비밀번호는 직접 입력하시므로 따로 알려 주실 필요가 없습니다.`,
  start: `처음에는 아래 순서대로 해 보세요.
1. 백업용 깃허브 무료 계정을 만들고, 책 26쪽을 따라 바탕화면 폴더에서 터미널을 엽니다.
2. 작업 폴더에서 시작 요청문을 붙여 넣어 AI가 먼저 묻는 내 사업 질문 세 가지에 답합니다.
3. 답을 마친 뒤 책에 실린 한국어 요청문으로 첫 문서나 웹페이지 초안을 만들어 봅니다.

파일이 열리지 않거나 웹북에 들어갈 수 없으면 이 메시지로 알려 주세요.`,
};
export const cutLine = '==== 여기부터는 보내지 않습니다 ====';
const planOf = ({ plans }) => plans.length === 1 ? plans[0] : null;

// 발급한 코드가 든 공식 안내문을 받아 판매처와 구성에 맞는 초안으로 바꾼다. 크몽 한국어 1년 구성만 바뀐다. order.seat은 seatBook이 돌려준 화면 공유 자리다.
export function draftFor(message, order) {
  if (!order.plans) return message;
  const code = message.match(/#k=(SYNK-[A-Z0-9]{4}-[A-Z0-9]{4})\n/)[1];
  const plan = planOf(order), { later, full, notice } = order.seat ?? {}, { intro, question, start } = kmongText, share = kmongText.share(later, full);
  const body = [intro(code), ...(plan === 'DELUXE' || plan === 'PREMIUM' ? [question] : []), ...(plan === 'PREMIUM' ? [share] : []), start];
  const note = [cutLine, ...(notice ? [notice] : []), '함께 붙일 파일: 작업 폴더 11종 압축 파일'];
  if (plan) note.push('산 구성: ' + plan + ' (보내기 전에 크몽 구매 내역의 구성과 맞는지 확인해 주세요)');
  else note.push('산 구성을 알 수 없습니다. 크몽 구매 내역에서 확인하고, 「처음에는 아래 순서대로」 앞에 해당하는 문단을 넣어 주세요.',
    '[DELUXE와 PREMIUM]\n' + question, '[PREMIUM]\n' + share);
  return [...body, ...note].join('\n\n') + '\n';
}

async function processOrders(rows, ledgerFile, archive, today, execute, runner, repo) {
  const ledger = loadLedger(ledgerFile), book = seatBook(path.dirname(ledgerFile), execute);
  const report = { execute, newOrders: [], duplicateSkipped: 0, needsManualReview: [], notices: [], issued: 0, errors: [] };
  const unique = new Map(), gone = new Map();
  // PREMIUM이면 화면 공유 자리를 잡고, 구성을 모르면 이미 잡은 달이나 지금 빈 달만 본다.
  const seatOf = order => {
    const plan = order.plans ? planOf(order) : '';
    if (plan !== null && plan !== 'PREMIUM') return;
    const seat = book.seat(today, order.key, plan !== null);
    if (plan && seat.notice && !report.notices.includes(seat.notice)) report.notices.push(seat.notice);
    return seat;
  };
  for (const [index, row] of rows.entries()) {
    const order = normalizeOrder(row);
    if (!order) {
      const id = identity(row);
      for (const key of [...(id ? [id.key] : []), ...(row?.[blockedKeys] ?? [])]) {
        unique.set(key, null);
        if (row[blockedKeys]) gone.set(key, row[undoneKeys].includes(key));
        else if (row.refunded || row.cancelled || row.canceled || undoneStatus.test(row.status ?? '') || isUndone(String(row.status ?? ''))) book.free(key);
      }
      report.needsManualReview.push({ index: index + 1, ...row?.[mailLocation], reason: '판매처, 상품, 결제 상태 또는 주문 정보 확인' });
      continue;
    }
    const { key, lang, weeks } = order;
    if (row[mailLocation]) gone.set(key, false);
    if (Object.hasOwn(ledger, key)) {
      report.duplicateSkipped++;
    } else if (unique.has(key)) {
      const previous = unique.get(key);
      if (!previous) continue;
      if (previous.lang !== lang || previous.weeks !== weeks) {
        unique.set(key, null);
        report.needsManualReview.push({ index: index + 1, reason: '같은 주문의 언어 또는 이용 기간이 다름' });
      } else {
        if (order.plans) previous.plans = [...new Set([...previous.plans, ...order.plans])];
        report.duplicateSkipped++;
      }
    } else unique.set(key, order);
  }
  // 메일 요약의 절은 시각 차례로 쌓인다. 그 주문이 마지막으로 적힌 절에서도 끝난 취소일 때만 자리를 푼다.
  for (const [key, over] of gone) if (over) book.free(key);
  for (const order of unique.values()) {
    if (!order) continue;
    const { channel, lang, weeks, key } = order;
    const ref = channel + '-' + key.split(':')[1].slice(0, 8);
    const command = ['node', ...argsFor({ ...order, orderId: '[가림]' })].join(' ');
    report.newOrders.push({ ref, channel, lang, weeks, ...(order.plans ? { plan: planOf(order) ?? '확인 필요' } : {}), command });
    if (!execute) { seatOf(order); continue; }
    const dest = privatePath(path.join(archive, today, ref + '.md'), repo);
    let reason = '안내문 보관 경로를 확인하세요.';
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      if (fs.existsSync(dest)) {
        report.needsManualReview.push({ ref, reason: '원장에 없는 같은 이름의 안내문이 있습니다.' });
        continue;
      }
      reason = '발급 또는 결과 확인 실패';
      const issued = parseIssued(await runner(argsFor(order), repo), order);
      reason = '화면 공유 자리 기록 실패';
      const message = draftFor(issued, { ...order, seat: seatOf(order) });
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
