#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readMail } = require('./공고메일MIME.js');

const MASK = '[가림]';
const contest = /공모전|공모\s*(?:안내|공고|요강)|(?:작품|영상|아이디어|디자인|콘텐츠)\s*공모|경진\s*대회|\b(?:competition|contest|call for entries)\b/i;
const support = /지원\s*(?:사업|프로그램|공고)|정부\s*지원|모집\s*공고|보조금|창업\s*지원|\b(?:grant|funding (?:opportunity|call))\b/i;
const privateSubject = /^(?:\s*\[외부\]\s*)?(?:re\s*:|답장\s*:|회신\s*:)|개인\s*(?:메일|상담)|보안\s*(?:알[림람]|경고|안내)|로그인|인증\s*(?:번호|코드|요청)|본인\s*확인|비밀번호|일회용\s*(?:번호|코드)|결제|청구서|영수증|거래\s*(?:내역|명세)|송금|입금\s*확인|심사\s*결과|선정\s*결과|합격|개별\s*안내|참가\s*확인|접수\s*(?:완료|확인)|\b(?:invoice|receipt|billing|payment|transaction|password|verification code|security (?:alert|notice)|sign[ -]?in|login|one.time (?:code|password)|application (?:received|status))\b/i;
const privateBody = /(?:결제|송금|이체)(?:가|를|이)?\s*(?:완료되었|승인되었|처리되었)|(?:인증번호|인증\s*코드)(?:는|를|을)\s*.{0,25}(?:입력하|입력해|입니다)|\b(?:your (?:verification|sign[ -]?in|one.time) code is|we (?:received|processed) your payment)\b/i;
const quoteStart = /^\s*(?:>{1,}|--\s*$|[-=]{2,}\s*(?:original message|forwarded message|전달된 메시지|원본 메일)|(?:from|sent|to|cc|보낸\s*(?:사람|날짜)|받는\s*사람|숨은\s*참조)\s*:|on .+ wrote:)/i;
const forwardPrefix = /^(?:fwd?|전달)\s*:\s*/i;
const forwardMarker = /^\s*(?:[-=]{2,}\s*(?:forwarded message|original message|전달(?:된)?\s*(?:메일|메시지)|원본\s*(?:메일|메시지))\s*[-=]*|_{5,})\s*$/i;
const fromHeader = /^\s*(?:from|보낸\s*사람|보낸\s*이|발신자)\s*:/i;
const envelopeHeader = /^\s*(from|sender|sent|date|to|cc|bcc|reply-to|subject|보낸\s*(?:사람|이|날짜)|발신자|받는\s*사람|날짜|일시|숨은\s*참조|참조|제목)\s*:\s*(.*)$/i;

// 제목과, 한 줄 안에 라벨과 값이 함께 있는 공개 공고 항목만 모델 입력으로 보낸다.
const bodyFields = [
  ['organizer', /^(?:주최(?:\s*\/\s*주관)?(?:\s*기관)?|주관(?:\s*기관)?|시행\s*기관|organizer|organiser|sponsor)$/i],
  ['deadline', /^(?:접수\s*(?:기한|마감(?:일시?)?|기간)|마감(?:일시?|일자)?|신청\s*(?:기간|마감(?:일시?)?|기한)|공모\s*기간|모집\s*기간|deadline|application (?:period|deadline))$/i],
  ['eligibility', /^(?:(?:신청|응모|참가|지원)\s*(?:자격|대상)|모집\s*대상|대상|자격|eligibility|eligible applicants)$/i],
  ['deliverables', /^(?:제출\s*(?:물|서류|자료|형식)|공모\s*부문|deliverables|submission requirements)$/i],
  ['aiPolicy', /^(?:AI\s*(?:사용|활용)|AI\s*(?:(?:사용|활용)\s*)?(?:조항|허용(?:\s*여부)?|여부|규정|기준|정책)|AI (?:policy|rules))$/i],
  ['summary', /^(?:(?:공고|사업|공모|모집)\s*(?:개요|내용)|공모\s*주제|개요|summary|overview)$/i],
];

function normalize(value) {
  return value.normalize('NFKC')
    .replace(/[\p{Cf}\u00ad]/gu, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n?|\u2028|\u2029/g, '\n');
}

// 라벨이 붙은 민감 값은 길이·문자 체계가 임의다. 라벨부터 줄 끝까지 한 번에 가린다.
const sensitiveLabel = new RegExp([
  /담당자|담당\s*연락처|문의처|연락처|이메일|전자\s*우편|전화(?:번호)?|휴대폰|핸드폰/,
  /계좌(?:\s*번호)?|예금주|사업자\s*(?:등록)?\s*번호|주민\s*(?:등록)?\s*번호|여권\s*번호|카드\s*번호/,
  /인증\s*(?:번호|코드|키)|확인\s*코드|일회용\s*(?:번호|코드|비밀번호)|비밀\s*번호|암호|토큰/,
  /(?:비밀|공유|첨부)\s*(?:주소|링크)|첨부\s*파일|발신자|수신자|보낸\s*사람|받는\s*사람/,
  /성명|생년월일|우편번호|휴대전화|집\s*주소|배송지|거주지|(?:성별|이름|주소)\s*[:=]/,
  /\b(?:bearer|basic (?=[A-Za-z0-9+/=]{8})|cookie|secret|token|pass(?:word|code)|otp|pin[\s_-]*code)\b/,
  /\b(?:auth(?:orization)?|x-auth|pin)\s*[:=]|\b(?:[a-z]+[_-])*(?:token|secret|api[\s_-]*key|access[\s_-]*key|session[\s_-]*id)\b/,
  /\b(?:(?:access|refresh|id|session)[\s_-]*token|(?:verification|authentication|security|confirmation|one[ -]time)[\s_-]*code)\b/,
  /\b(?:account[\s_-]*(?:no\.?|number)|business registration|e-?mail|phone|contact|attachment|home address|date of birth)\b/,
].map(pattern => pattern.source).join('|'), 'i');
const emails = /(?:"[^"\r\n]*"|[\p{L}\p{N}_.!#$%&'*+/=?^{}|~\x60-]+)\s*@\s*[\p{L}\p{N}.-]+/gu;
const linkStart = /(?:[a-z][a-z0-9+.-]*:\/{1,2}|mailto:|cid:|www\.|(?:[a-z\d-]+\.)+[a-z]{2,}(?:[/:?#]|\b)|(?:^|\s)(?:\/\/|\/(?!\s)[\w%-]+\/)|[%][a-f\d]{2}|[?&][\w.-]+=)/i;
const secretTokens = /\b(?:sk[-_][a-z\d_-]+|(?:gh[pousr]_|github_pat_|xox[baprs]-|AKIA|ASIA|eyJ)[\w./+=-]+|[\w+/=-]{20,})\b/gi;
const digitGroups = /\+?(?:\(\d{1,4}\)[ -]*)?\d(?:[ \t()./+\-]*\d){6,}/g;
const personalAddress = /[가-힣0-9]{2,}(?:번길|로|길|동|리)\s+\d{1,5}(?:\s*[-번]\s*\d+)?|(?:아파트|빌라)\s*.{0,15}\d+\s*(?:동|호)|\b\d+\s+[\w .-]{1,50}\s(?:street|road|avenue|drive|lane)\b/i;

function safeField(text, max, isTitle = false) {
  // 길이를 줄인 뒤에 검사하면 접두부나 도메인이 잘려서 민감임을 알아볼 수 없다.
  if (text.length > 8192) return '';
  if (personalAddress.test(text) || /[\p{L}]{2,16}\s*(?:님|귀하)(?:[께은이가,\s]|$)/u.test(text)) return MASK;
  let field = text.replace(emails, MASK);
  const boundary = [field.search(sensitiveLabel), field.search(linkStart)].filter(i => i >= 0);
  if (boundary.length) field = field.slice(0, Math.min(...boundary)) + MASK;
  // (at)로 숨긴 이메일, 주소 조각, 이스케이프한 경로는 위치를 복원하지 않고 칸째 가린다.
  if (/@|\[\s*(?:at|골뱅이|dot)\s*\]|\(\s*(?:at|dot)\s*\)|&(?:#\w+|[a-z]+);|\\/i.test(field)) return MASK;
  return field.replace(secretTokens, MASK)
    .replace(/\b[\w-]{12,}\b/g, word => /[a-z]/i.test(word) && /\d/.test(word) ? MASK : word)
    .replace(digitGroups, MASK)
    .replace(/(?<!\d)\d{4,}(?!\d)/g, (value, offset, line) => {
      // 공고 제목 첫머리의 연도(예: 2026 창업지원사업)와 '2026년'은 보존한다.
      const year = /^(?:19|20)\d{2}$/.test(value);
      if (year && (line[offset + 4] === '년' || (isTitle && offset === 0 && /\s/.test(line[offset + 4] || '')))) return value;
      return MASK;
    })
    .replace(/\s+/g, ' ').trim().slice(0, max);
}

// 기한만 날짜로 해석한다. 마감 칸의 문의 정보나 코드가 날짜 옆에 붙어도 원문은 나가지 않는다.
function deadline(value) {
  const dates = Array.from(value.matchAll(/(?<!\d)(20\d{2})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})(?!\d)/g));
  const last = dates.at(-1);
  if (!last) return '';
  // 끝 날짜가 '12. 8.'처럼 축약된 기간에서 앞의 시작 날짜를 마감으로 옮기지 않는다.
  if (/\s*(?:~|∼|부터|\bto\b|\bthrough\b|[–—])\s*\S/i.test(value.slice(last.index + last[0].length))) return '';
  const [, year, month, day] = last;
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  if (date.getUTCMonth() + 1 !== +month || date.getUTCDate() !== +day) return '';
  return date.toISOString().slice(0, 10);
}

// Gmail과 Outlook의 단일 전달 봉투를 벗긴다. 전달자의 머리말·주소·서명은
// 읽을 칸에 들어가지 않는다. 원제목을 확인할 수 없는 봉투와 다단 전달은 보류한다.
function forwardedContent(title, lines) {
  const start = lines.findIndex(line => forwardMarker.test(line) || fromHeader.test(line));
  if (start === -1) return { title, lines };
  let i = start + (forwardMarker.test(lines[start]) ? 1 : 0);
  let innerTitle = '';
  let hasFrom = false;
  const headerEnd = Math.min(lines.length, i + 50);
  for (; i < headerEnd; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const header = envelopeHeader.exec(line);
    if (!header) break;
    if (fromHeader.test(line)) {
      if (hasFrom) return null;
      hasFrom = true;
    }
    if (/^(?:subject|제목)$/i.test(header[1])) {
      if (innerTitle || !header[2].trim()) return null;
      innerTitle = header[2].trim();
    }
  }
  if (!hasFrom || !innerTitle || forwardPrefix.test(innerTitle) || i === headerEnd) return null;
  const rest = lines.slice(i);
  if (rest.some(line => forwardMarker.test(line) || fromHeader.test(line))) return null;
  return { title: innerTitle, lines: rest };
}

function parseNotice(subject, body) {
  let title = normalize(subject).trim();
  const isForward = forwardPrefix.test(title);
  if (isForward) title = title.replace(forwardPrefix, '');
  if (!title || title.length > 1000 || /\n/.test(title)) return { status: 'skipped', reason: 'unreadable' };
  if (forwardPrefix.test(title) || privateSubject.test(title)) return { status: 'skipped', reason: 'private' };
  const decoded = normalize(body);
  if (/=\?[a-z0-9_-]+\?[bq]\?|(?:=[\da-f]{2}){2,}|<\s*!doctype|<\/?(?:html|head|body|div|table|span|script|style|form|iframe|input|meta|a|img|p|br)\b/i.test(decoded + '\n' + title)) {
    return { status: 'skipped', reason: 'unreadable' };
  }
  let lines = decoded.split('\n');
  if (isForward) {
    const forwarded = forwardedContent(title, lines);
    if (!forwarded) return { status: 'skipped', reason: 'unrecognized' };
    ({ title, lines } = forwarded);
  }
  if (privateSubject.test(title) || /개인\s*일정|내부\s*회의|(?:내|집)\s*주소|사적인|개인\s*문의|security code|\b(?:otp|2fa|mfa)\b/i.test(title)) {
    return { status: 'skipped', reason: 'private' };
  }
  const kind = contest.test(title) ? 'contest' : support.test(title) ? 'support' : '';
  if (!kind) return { status: 'skipped', reason: 'unrecognized' };
  const fields = {};
  for (const line of lines) {
    if (quoteStart.test(line)) break;
    if (privateBody.test(line)) return { status: 'skipped', reason: 'private' };
    const match = /^\s*[-*•▪□■○]?\s*([^:]{1,45}?)\s*:\s*(\S.*)$/u.exec(line);
    if (!match) continue;
    const key = bodyFields.find(([, label]) => label.test(match[1]))?.[0];
    if (!key || Object.hasOwn(fields, key)) continue;
    const safe = key === 'deadline' ? deadline(match[2]) : safeField(match[2], key === 'summary' ? 400 : 180);
    if (safe && safe !== MASK) fields[key] = safe;
  }
  const safeTitle = safeField(title, 180, true);
  if (!safeTitle || safeTitle === MASK || !Object.keys(fields).length) return { status: 'skipped', reason: 'unrecognized' };
  return { status: 'notice', notice: { kind, title: safeTitle, ...fields } };
}

function prepareNotice(raw) {
  try {
    const { subject, body } = readMail(raw);
    return parseNotice(subject, body);
  } catch (error) {
    if (error?.code === 'MAIL_RUNTIME') throw error;
    return { status: 'skipped', reason: 'unreadable' };
  }
}

async function dispatchNotice(raw, send) {
  const result = prepareNotice(raw);
  if (result.status === 'notice') await send(result.notice);
  return result;
}

async function scanFile(file) {
  const handle = await fs.promises.open(file, 'r');
  try {
    const { size } = await handle.stat();
    if (!size || size > 2 * 1024 * 1024) return { status: 'skipped', reason: 'unreadable' };
    const bytes = Buffer.alloc(size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== size) return { status: 'skipped', reason: 'unreadable' };
    return prepareNotice(bytes.subarray(0, size));
  } finally {
    await handle.close();
  }
}

async function scan(input) {
  const stat = await fs.promises.lstat(input);
  let files;
  if (stat.isDirectory()) {
    const entries = await fs.promises.readdir(input, { withFileTypes: true });
    files = entries.filter(entry => entry.isFile() && /\.eml$/i.test(entry.name))
      .map(entry => path.join(input, entry.name)).sort();
  } else if (stat.isFile() && /\.eml$/i.test(input)) {
    files = [input];
  } else {
    throw new Error('EML_INPUT');
  }
  const results = [];
  for (const file of files) {
    try { results.push(await scanFile(file)); }
    catch (error) {
      if (error?.code === 'MAIL_RUNTIME') throw error;
      results.push({ status: 'skipped', reason: 'unreadable' });
    }
  }
  return { results };
}

if (require.main === module) {
  if (process.argv.length !== 3) {
    console.error('사용법: node tools/수집/공고메일.js <.eml 파일 또는 폴더>');
    process.exitCode = 2;
  } else {
    scan(process.argv[2]).then(result => console.log(JSON.stringify(result)), (error) => {
      console.error(error?.code === 'MAIL_RUNTIME' ? '메일 해석기를 실행할 수 없습니다.' : 'EML 파일 또는 폴더를 열 수 없습니다.');
      process.exitCode = 2;
    });
  }
}

module.exports = { prepareNotice, dispatchNotice, scan };
