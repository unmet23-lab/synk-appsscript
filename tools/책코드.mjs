#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { normalizeReaderOrder, READER_CHANNELS, READER_PERK_DAYS } from '../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';
import { isCalendarDay, koreanDay, MAGIC, MAX_RELEASE_BYTES, validChanges, validRelease } from '../docs/마케팅/온라인마케팅지도/engagement/company/book-releases.mjs';

const CODES = '/api/admin/book-orders/reader-codes';
const RELEASES = '/api/admin/book-orders/releases';
const TYPES = ['pdf', 'kit'];
// 구매자에게 그대로 붙여 보내는 글. 판매처 메시지 창은 줄바꿈만 살린다.
const 안내 = {
  ko: [
    '실전 AI & 바이브 코딩 매뉴얼을 구매해 주셔서 감사합니다.',
    '아래 링크를 누르면 독자 웹북이 바로 열립니다.',
    '{link}',
    '링크가 열리지 않으면 synk.im/ai/manual/ 에 접속해 개인 코드 {code}를 입력해 주세요.',
    '처음 연 날부터 {weeks}주 동안 매주 새 글 한 편이 올라오며, 전자책과 작업 폴더는 개정판이 나올 때 새로 받습니다.',
    '이 코드와 링크는 구매자 본인 전용이니 다른 사람에게 전달하지 말아 주세요.',
    '열리지 않거나 막히는 부분이 있으면 이 메시지에 답장해 주세요.',
  ].join('\n'),
  en: [
    'Thanks for your purchase. Your reader webbook is ready.',
    'Open it directly with your personal link:',
    '{link}',
    "If the link doesn't open, go to synk.im/ai/manual/en/ and enter your personal code: {code}",
    "Starting the day you first open it, you'll get weekly Monday updates, new PDF editions, and the workspace folder for {weeks} weeks.",
    "This code and link are for you only, so please don't share them with others.",
    'If anything gets stuck, just reply to this message.',
  ].join('\n'),
};
const usage = '사용법은 발급 --판매처 이름 --주문 번호 --주 12|24|52 [--언어 ko|en] [--특전일 30], 목록, 회수 코드번호, 회수 --판매처 이름 --주문 번호, 판목록, 판올리기 판.json [--실행], 판회수 ko|en 판번호입니다.';
const codeId = /^rc_[0-9a-f]{24}$/;
class CommandError extends Error {}
const invalid = () => new CommandError(usage);

function argumentsFor([action, ...args]) {
  const names = { 발급: ['판매처', '주문', '주', '언어', '특전일'], 목록: [], 회수: ['판매처', '주문'], 판목록: [], 판올리기: ['실행'], 판회수: [] };
  if (!Object.hasOwn(names, action)) throw invalid();
  const options = Object.fromEntries(names[action].map(name => [name, { type: name === '실행' ? 'boolean' : 'string' }]));
  let parsed;
  try { parsed = parseArgs({ args, options, allowPositionals: true, tokens: true }); }
  catch { throw invalid(); }
  const { values, positionals, tokens } = parsed;
  if (tokens.filter(token => token.kind === 'option').length !== Object.keys(values).length) throw invalid();
  if (action === '판올리기') {
    if (positionals.length !== 1 || !positionals[0]) throw invalid();
    return { action, manifest: resolve(positionals[0]), execute: values.실행 };
  }
  if (action === '판회수') {
    if (positionals.length !== 2 || !validRelease(...positionals)) throw invalid();
    return { action, release: { lang: positionals[0], version: positionals[1] } };
  }
  if (action === '회수' && positionals.length === 1 && !Object.keys(values).length && codeId.test(positionals[0])) return { action, id: positionals[0] };
  if (positionals.length) throw invalid();
  if (action === '목록' || action === '판목록') return { action };
  const name = values.판매처?.trim().toLowerCase();
  const channel = name === '크몽' ? 'kmong' : name === '탈잉' ? 'taling' : name;
  if (!READER_CHANNELS.includes(channel) || !normalizeReaderOrder(values.주문)) throw invalid();
  const input = { channel, order: values.주문.trim() };
  if (action === '회수') return { action, input };
  const lang = values.언어 ?? (['gumroad', 'whop'].includes(channel) ? 'en' : 'ko');
  const perk = values.특전일 ?? String(READER_PERK_DAYS);
  if (!['ko', 'en'].includes(lang) || !['12', '24', '52'].includes(values.주) || !/^\d{1,3}$/.test(perk) || Number(perk) > 365) throw invalid();
  const bookId = lang === 'en' ? 'ai-manual-en-v1' : 'ai-manual-v1';
  return { action, lang, input: { ...input, bookId, weeks: Number(values.주), perkDays: Number(perk) } };
}

async function inspect(type, file) {
  const info = await stat(file);
  if (!info.isFile() || !info.size || info.size > MAX_RELEASE_BYTES) throw new CommandError('PDF와 키트는 각각 20MB 이내의 파일이어야 합니다.');
  const hash = createHash('sha256'), magic = MAGIC[type];
  let head = Buffer.alloc(0);
  for await (const chunk of createReadStream(file)) {
    if (head.length < magic.length) head = Buffer.concat([head, chunk.subarray(0, magic.length - head.length)]);
    hash.update(chunk);
  }
  if (!head.equals(magic)) throw new CommandError(type === 'pdf' ? 'pdf 자리에 PDF가 아닌 파일이 있습니다.' : 'kit 자리에 ZIP이 아닌 파일이 있습니다.');
  return { file, size: info.size, sha256: hash.digest('hex') };
}

async function plan(manifest) {
  const data = JSON.parse((await readFile(manifest, 'utf8')).replace(/^\uFEFF/, ''));
  const { lang, version, releasedOn, changes } = data;
  if (!validRelease(lang, version) || !isCalendarDay(releasedOn) || !validChanges(changes)
    || !TYPES.every(type => typeof data[type] === 'string' && data[type].trim())) throw new CommandError('판 정보와 파일 경로를 확인해 주세요.');
  if (releasedOn > koreanDay(Date.now())) throw new CommandError('출시일은 오늘까지만 적을 수 있습니다.');
  const files = {};
  for (const type of TYPES) files[type] = await inspect(type, resolve(dirname(manifest), data[type]));
  return { lang, version, releasedOn, changes, files };
}

async function upload(ws, path, type, file) {
  const headers = ws.headers({ 'content-type': type === 'pdf' ? 'application/pdf' : 'application/zip',
    'content-length': String(file.size), 'x-content-sha256': file.sha256 });
  const body = createReadStream(file.file);
  try {
    const response = await ws.fetch(ws.base + path + '/' + type, { method: 'PUT', headers, body, duplex: 'half', redirect: 'error', signal: AbortSignal.timeout(180_000) });
    await ws.parse(response, '책 파일 올리기');
  } finally { body.destroy(); }
}

async function listed(ws, { lang, version }) {
  const { releases } = await ws.get(RELEASES);
  return releases.find(item => item.lang === lang && item.version === version);
}

const matches = (row, release, status) => row?.status === status && TYPES.every(type => row.files?.[type]?.sha256 === release.files[type].sha256)
  && (status !== 'published' || (row.releasedOn === release.releasedOn && JSON.stringify(row.changes) === JSON.stringify(release.changes)));

async function checkListing(ws, release, status) {
  if (!matches(await listed(ws, release), release, status)) {
    throw new CommandError('서버의 판 상태나 파일이 일치하지 않습니다. 판목록을 확인해 주세요.');
  }
}

async function publish(ws, release) {
  const { lang, version, releasedOn, changes, files } = release, path = RELEASES + '/' + lang + '/' + version;
  // 공개까지 끝났는데 답을 잃고 다시 친 때는 그대로 끝낸다
  const before = await listed(ws, release);
  if (matches(before, release, 'published')) return true;
  if (before && before.status !== 'draft') throw new CommandError('이미 공개했거나 회수한 판 번호입니다. 판 번호를 올려 주세요.');
  for (const type of TYPES) await upload(ws, path, type, files[type]);
  await checkListing(ws, release, 'draft');
  await ws.post(path + '/publish', { releasedOn, changes, files: { pdf: files.pdf.sha256, kit: files.kit.sha256 } });
  await checkListing(ws, release, 'published');
  return false;
}

// 연결 오류에는 자격이나 서버 응답이 섞일 수 있어 화면에는 정해 둔 문장만 쓴다.
async function defaultConnect() {
  const { default: workspace } = await import('./작업실예약.js');
  return workspace.connect();
}

export async function main(argv, { connect = defaultConnect, log = console.log } = {}) {
  const { action, input, lang, id, manifest, execute, release: target } = argumentsFor(argv);
  try {
    if (action === '판올리기') {
      const release = await plan(manifest);
      for (const type of TYPES) {
        const file = release.files[type];
        log(type + ' ' + file.size + '바이트 SHA-256 ' + file.sha256);
      }
      if (!execute) return;
      if (await publish(await connect(), release)) log('이미 공개한 판입니다.');
      log('크몽, Gumroad, Whop에 올려 둔 파일도 새 판으로 바꾼다');
      return;
    }
    const ws = await connect();
    if (action === '발급') {
      const result = await ws.post(CODES, input);
      const code = result.accessCode, weeks = input.weeks;
      if (!codeId.test(result.codeId) || !/^SYNK-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code) || result.weeks !== weeks) throw new CommandError('발급 결과를 확인하지 못했습니다.');
      const link = 'https://synk.im/ai/manual/' + (lang === 'en' ? 'en/' : '') + '#k=' + code;
      log([result.codeId, code, weeks + '주', result.duplicate ? '이미 발급한 코드' : '새로 발급한 코드'].join('  '));
      log(안내[lang].replace('{code}', code).replace('{link}', link).replace('{weeks}', String(weeks)));
    } else if (action === '회수') {
      const result = id ? await ws.post(CODES + '/' + id + '/revoke', {}) : await ws.post(CODES + '/revoke-by-order', input);
      if (!codeId.test(result.codeId) || result.status !== 'revoked') throw new CommandError('회수 결과를 확인하지 못했습니다.');
      log(result.codeId + (result.duplicate ? ' 이미 회수한 코드입니다.' : ' 회수했습니다.'));
    } else if (action === '판회수') {
      await ws.post(RELEASES + '/' + target.lang + '/' + target.version + '/withdraw', {});
      if ((await listed(ws, target))?.status !== 'withdrawn') throw new CommandError('판 회수 결과를 확인하지 못했습니다. 판목록을 확인해 주세요.');
      log(target.lang + ' ' + target.version + ' 판을 내렸습니다. 독자는 그 앞 판을 받습니다.');
    } else if (action === '목록') {
      const { codes } = await ws.get(CODES);
      for (const row of codes) log([row.codeId, row.channel, row.bookId, row.weeks + '주', row.status, row.hasOrder ? '주문 있음' : '주문 없음', row.startedAt || '', row.updatesUntil || ''].join('  '));
      if (!codes.length) log('발급한 코드가 없습니다.');
    } else {
      const { releases } = await ws.get(RELEASES);
      for (const row of releases) log([row.lang, row.version, row.status, row.releasedOn || '', ...TYPES.map(type => row.files[type]?.sha256 || '-')].join('  '));
      if (!releases.length) log('등록한 판이 없습니다.');
    }
  } catch (error) {
    if (error instanceof CommandError) throw error;
    const status = Number.isInteger(error?.status) ? ' (HTTP ' + error.status + ')' : '';
    throw new CommandError('요청을 처리하지 못했습니다' + status + '. 입력과 관리자 연결을 확인해 주세요.');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
