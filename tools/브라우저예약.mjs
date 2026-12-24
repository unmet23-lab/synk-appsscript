// node tools/브라우저예약.mjs <편 폴더…> --플랫폼 facebook|tiktok|youtube|all [--실행] [--json] [--ops <경로>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { prepareEgoSync } from './lib/브라우저시작.cjs';
import bundles from './lib/게시묶음.js';
import postRules from './lib/게시글규칙.js';
import ledger from './게시장부.js';

const DEFAULT_OPS = 'C:/Users/q1212/AppData/Local/synk/ops/SYNK-appsscript';
const profiles = { facebook: 'Profile 5', tiktok: 'Profile 8', youtube: 'Profile 7' };
const markers = { facebook: 'META_FB_VERIFY:', tiktok: 'TT_VERIFY:', youtube: 'YT_VERIFY:' };
const YOUTUBE_CHANNELS = {
  'lab-us-youtube': { handle: '@synklabusa', channelId: 'UCWpKsFuvNi0LfUeYirNrRww', restoreHandle: '@synkkorean' },
};
const stopped = 'This task space is no longer assigned';
const slash = file => file.split(path.sep).join('/');
const normalize = text => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const sha256 = data => createHash('sha256').update(data).digest('hex');

export function parseSlot(isoTime) {
  const match = typeof isoTime === 'string' &&
    /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.exec(isoTime);
  const date = new Date(isoTime);
  if (!match || !Number.isFinite(+date) || new Date(match[1]).toISOString().slice(0, 10) !== match[1])
    throw new Error('시간대가 포함된 ISO 예약 시각을 확인하세요. ' + isoTime);
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const { year, month, day, hour, minute } = Object.fromEntries(format.formatToParts(date).map(p => [p.type, p.value]));
  const dayNum = String(Number(day));
  const ampm = +hour < 12 ? '오전' : '오후';
  const hour12 = String(+hour % 12 || 12).padStart(2, '0');
  return {
    dateIso: [year, month, day].join('-'), koDayStr: dayNum + '일', ampm, hour12, minute,
    ytDateStr: [year, month, day].join('. ') + '.', ytTimeStr: ampm + ' ' + Number(hour12) + ':' + minute,
    dateLabel: date.toLocaleDateString('en-US', { timeZone: 'Asia/Seoul', dateStyle: 'medium' }),
    dayNum, hour24: hour,
  };
}

export function extractKeyword(caption) {
  // 검색창에 넣을 수 있도록 원문에서 이어지는 구간을 우선한다.
  const parts = normalize(caption).split('\n')[0].split(/(?:[#*0-9]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D])+/u)
    .map(s => s.trim()).filter(Boolean);
  const piece = parts.find(s => [...s].length >= 20) || parts.join(' ');
  return [...piece].slice(0, 36).join('').trim();
}

export function parseTagJson(text, marker, { strict = false } = {}) {
  const clean = stripVTControlCharacters(String(text));
  const start = clean.lastIndexOf(marker);
  if (start < 0) return null;
  const raw = clean.slice(start + marker.length).trimStart();
  if (!raw.startsWith('{')) return null;
  let quoted = false, depth = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quoted && c === '\\') { i++; continue; }
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === '{') depth++;
    else if (!quoted && c === '}' && --depth === 0) {
      try { return JSON.parse(raw.slice(0, i + 1)); } catch { break; }
    }
  }
  // 손상된 출력은 진단용이다. 다음 로그 줄에서 값을 빌려 성공으로 만들지 않는다.
  if (strict) return null;
  const line = raw.split(/[\r\n]/)[0];
  const out = {};
  const count = /"count"\s*:\s*(\d+)(?=\s*[,}]|$)/.exec(line);
  const has = /"hasPost"\s*:\s*(true|false)\b/.exec(line);
  const id = /"postId"\s*:\s*"?(\d+)/.exec(line);
  if (count) out.count = +count[1];
  if (has) out.hasPost = has[1] === 'true';
  if (id) out.postId = id[1];
  return Object.keys(out).length ? out : null;
}

export function classifyTikTokModal(dlgText, buttons) {
  const text = String(dlgText || '').replace(/\s+/g, ' ').trim();
  const names = buttons.map(b => b.trim()).filter(Boolean);
  if (/limit|maximum|too many|(?:not|isn['’]t) (?:eligible|supported)|(?:cannot|unable to|can['’]t|couldn['’]t|could not|not able to|failed to)\b.{0,35}\bschedul|schedul\w* (?:failed|error|isn['’]t|is not)|not available for schedul|schedul\w*\b.{0,35}\b(?:unavailable|not available|not allowed|disabled|isn['’]t available)|예약.{0,15}(?:불가|한도|없습니다)/i.test(text))
    return { action: 'abort', reason: 'TikTok 예약 불가 경고 ' + text };
  if (names.some(b => /^post\s+now$/i.test(b)))
    return { action: 'abort', reason: '즉시 게시 버튼이 있어 예약을 중단합니다. ' + text };
  const button = names.find(b => ['Schedule', 'Confirm', 'Continue', 'Schedule now', 'Schedule anyway'].includes(b));
  if (button) return { action: 'click', button };
  return { action: 'abort', reason: '예약 확인 창을 판별할 수 없습니다. ' + text };
}

// 콘텐츠 검사 둘(음악, 내용)이 모두 「No issues found」일 때만 pass다. 글이 사라진 것이나 하나만 끝난 것은 통과가 아니다.
export function classifyTikTokChecks(text) {
  if (/Checking in progress/i.test(text)) return 'checking';
  if (/Something went wrong/i.test(text)) return 'retry';
  if ((text.match(/No issues found/gi) || []).length >= 2) return 'pass';
  return 'unknown';
}

export function assertFacebookRows(count) {
  if (count !== 1) throw new Error('DATE_ROWS_COUNT=' + count + ' Facebook 단독 예약을 중단합니다.');
}

// 날짜는 입력한 ISO 표기와 Meta가 바꿔 보여 주는 한국어 표기를 함께 인정하고, 빈 값이나 다른 값은 막는다.
export function validateFacebookSlot(slot, values) {
  const [date, period, hour, minute] = (Array.isArray(values) ? values : []).map(v => String(v ?? '').replace(/\s+/g, ' ').trim());
  const [y, m, d] = String(slot?.dateIso ?? '').split('-');
  const dates = y && m && d ? [slot.dateIso, y + '년 ' + Number(m) + '월 ' + Number(d) + '일', y + '년 ' + m + '월 ' + d + '일'] : [];
  const two = v => /^\d{1,2}$/.test(v) ? v.padStart(2, '0') : '';
  if (!dates.includes(date) || !period || period !== slot.ampm ||
      !two(hour) || two(hour) !== slot.hour12 || !two(minute) || two(minute) !== slot.minute)
    throw new Error('Facebook 예약 일시 불일치 ' + JSON.stringify(values));
}

export function validateVerification(platform, result) {
  if (platform === 'youtube' && result?.hasPost === true && typeof result.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(result.videoId)) return result;
  if (platform === 'facebook' && result?.count === 1 && result.facebook === true) return result;
  if (platform === 'tiktok' && result?.hasPost === true && typeof result.postId === 'string' && /^[1-9]\d*$/.test(result.postId)) return result;
  throw new Error(platform + ' 예약 목록 확인 실패 ' + JSON.stringify(result));
}

export function validateYouTubeSlot(slot, snap) {
  const zone = String(snap?.zone ?? '').trim() || String(snap?.browserZone ?? '').trim();
  if (!/^(?:GMT|UTC)\s*\+\s*0?9(?::?00)?$|\bKST\b|한국\s*표준시|\bAsia\/Seoul\b/i.test(zone))
    throw new Error('YouTube 예약 시간대 불일치 ' + (zone || '시간대 미확인'));
  const date = /^(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})\.?$/.exec(String(snap?.dateVal).trim());
  const time = /^(?:(오전|오후|AM|PM)\s*)?(\d{1,2}):([0-5]\d)(?:\s*(AM|PM))?$/i.exec(String(snap?.timeVal).trim());
  const period = time && (time[1] || time[4]);
  if (date && time && period && !(time[1] && time[4]) && +time[2] >= 1 && +time[2] <= 12) {
    const iso = [date[1], date[2].padStart(2, '0'), date[3].padStart(2, '0')].join('-');
    const hour = +time[2] % 12 + (/오후|PM/i.test(period) ? 12 : 0);
    if (iso === slot.dateIso && hour === +slot.hour24 && time[3] === slot.minute) return;
  }
  throw new Error('YouTube 예약 일시 불일치 ' + JSON.stringify(snap));
}

export function validateTikTokSlot(slot, pre) {
  if (pre.date !== slot.dateLabel || pre.time !== slot.hour24 + ':' + slot.minute || !pre.schedule ||
      !/^(?:GMT|UTC)\+0?9(?::00)?$/i.test(pre.zone || ''))
    throw new Error('TT_PRE 예약 일시 불일치 ' + JSON.stringify(pre));
}

// 페이스북 본문에는 우리 주소(synk.im)를 그대로 둔다(2026-12-22 유호님 「본문에 넣기」). 다른 사이트 주소는 막되,
// 준비.json 「외부링크판단」에 까닭을 적은 편은 지나간다. 우리 주소인지는 올리기전검사와 같은 함수로 가린다.
export function checkCaption(raw, platform, { allowFbExternalUrl = false } = {}) {
  const caption = normalize(raw);
  const keyword = extractKeyword(caption);
  const length = [...caption].length;
  const externalUrl = /(?:https?:\/\/|www\.|\b[\w-]+\.(?:com|org|net|im|mn|kr|io|me|link|ly)\b)/i.test(postRules.splitUrls(caption).rest);
  const errors = [];
  if ([...keyword].length < 20 || !/[\p{L}\p{N}]/u.test(keyword)) errors.push('첫 줄 검색어가 20자 미만이거나 글자가 없습니다.');
  if (length > (platform === 'facebook' ? 2200 : 4000)) errors.push('캡션 길이 초과');
  if (platform === 'facebook' && externalUrl && !allowFbExternalUrl)
    errors.push('Facebook 캡션에 외부 URL이 있습니다. 일부러 둔 주소면 준비.json 「외부링크판단」에 까닭을 적습니다.');
  return { caption, keyword, length, bom: raw.startsWith('\uFEFF'), externalUrl, errors };
}

function receiptFiles(epDir, opsRoot) {
  const dir = path.resolve(epDir);
  const local = path.join(dir, '게시', '게시결과.json');
  if (!opsRoot) return [local];
  const relative = path.relative(bundles.repoOf(dir), dir);
  const parts = dir.split(path.sep);
  const docs = parts.lastIndexOf('docs');
  const suffix = docs >= 0 ? parts.slice(docs).join(path.sep)
    : relative.startsWith('..') || path.isAbsolute(relative) ? path.basename(dir) : relative;
  const ops = path.resolve(opsRoot, suffix, '게시');
  if (!fs.statSync(ops, { throwIfNoEntry: false })?.isDirectory()) return [local];
  return [...new Set([local, path.join(ops, '게시결과.json')])];
}

function receiptText(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function readReceipt(file) {
  const raw = receiptText(file);
  const data = raw === null ? {} : JSON.parse(normalize(raw));
  if (!data || typeof data !== 'object' || Array.isArray(data) || ('판' in data && !Array.isArray(data.판)))
    throw new Error('게시결과.json 형식 오류 ' + file);
  data.판 ??= [];
  return { file, raw, data };
}

export function upsertReceipt(epDir, entry, { opsRoot = DEFAULT_OPS } = {}) {
  if (!entry?.계정) throw new Error('영수증 계정 누락');
  const receipts = receiptFiles(epDir, opsRoot).map(readReceipt);
  const row = { 상태: '예약됨', 기록시각: new Date().toISOString(), ...entry, 방법: 'ego' };
  for (const { data } of receipts) {
    const matches = data.판.filter(p => p?.계정 === row.계정);
    if (matches.length > 1 || (matches[0]?.상태 === '게시됨' && row.상태 !== '게시됨'))
      throw new Error('기존 게시결과와 충돌 ' + row.계정);
    if (matches.length) Object.assign(matches[0], row);
    else data.판.push(row);
  }
  const pending = receipts.map(({ file, raw, data }) => ({
    file, raw, tmp: file + '.' + randomUUID() + '.tmp', next: JSON.stringify(data, null, 2) + '\n',
  }));
  const check = (file, expected) => {
    if (receiptText(file) !== expected) throw new Error('게시결과가 그새 바뀌었습니다. ' + file);
  };
  const replaced = [];
  try {
    // 두 사본의 임시 파일과 원본 대조가 모두 끝난 뒤에만 교체한다.
    for (const { file, tmp, next } of pending) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, next, { flag: 'wx' });
    }
    for (const { file, raw } of pending) check(file, raw);
    for (const item of pending) {
      if (replaced.length) check(item.file, item.raw);
      fs.renameSync(item.tmp, item.file);
      replaced.push(item);
    }
  } catch (error) {
    // 두 파일의 교체는 한 번에 할 수 없다. 뒤쪽이 실패하면 직접 쓴 내용만 복원한다.
    for (const { file, raw, tmp, next } of replaced.reverse()) {
      if (raw !== null) fs.writeFileSync(tmp, raw, { flag: 'wx' });
      check(file, next);
      if (raw === null) fs.unlinkSync(file);
      else fs.renameSync(tmp, file);
    }
    throw error;
  } finally {
    for (const { tmp } of pending) fs.rmSync(tmp, { force: true });
  }
  return row;
}

function matchesPlate(p, platform) {
  const account = p.계정 || p.account;
  if (platform === 'youtube') return Object.hasOwn(YOUTUBE_CHANNELS, account);
  return account ? account === 'lab-' + platform : p.platform === platform;
}

// 계정 파일이 빠진 희소 사본에서만 사용한다. 이름의 접미사만으로 등록 여부를 추측하지 않는다.
const standardAccounts = {
  facebook: 'lab-facebook lab-np-facebook lab-kh-facebook lab-lk-facebook pulse-facebook yuhokorean-facebook politics-facebook',
  instagram: 'lab-instagram lab-jp-instagram lab-uz-instagram lab-vn-instagram yuhobuilds-instagram synkbrief-instagram synk-instagram pulse-instagram yuhokorean-instagram',
  youtube: 'lab-youtube lab-mx-youtube lab-br-youtube lab-ca-youtube lab-my-youtube lab-nz-youtube lab-py-youtube ' +
    'lab-au-youtube lab-lk-youtube lab-ph-youtube lab-kg-youtube lab-in-youtube lab-id-youtube lab-th-youtube ' +
    'lab-mm-youtube lab-tw-youtube lab-jp-youtube lab-vn-youtube lab-np-youtube lab-uz-youtube ' +
    'yuhobuilds-youtube synkbrief-youtube pulse-youtube yuhokorean-youtube politics-youtube',
  tiktok: 'lab-tiktok lab-mm-tiktok lab-vn-tiktok lab-kh-tiktok yuhobuilds-tiktok synkbrief-tiktok lab-mx-tiktok lab-kz-tiktok lab-th-tiktok lab-id-tiktok pulse-tiktok yuhokorean-tiktok',
  telegram: 'lab-telegram lab-uz-telegram yuhobuilds-telegram',
  threads: 'yuhobuilds-threads synkbrief-threads yuhokorean-threads',
  linkedin: 'yuhobuilds-linkedin yuho-linkedin-primary synk-linkedin-company',
  tistory: 'shift-tistory pulse-tistory solio-tistory',
  vk: 'lab-ru-vk', douyin: 'lab-cn-douyin', xiaohongshu: 'lab-cn-xiaohongshu', rutube: 'lab-ru-rutube',
  substack: 'synklab-substack', 'naver-blog': 'shift-naverblog', 'kakao-channel': 'shift-kakao',
  pinterest: 'shift-pinterest', x: 'yuhobuilds-x shift-x', behance: 'yuhobuilds-behance', 'naver-clip': 'yuhobuilds-naver-clip',
};
const standardNames = new Set(Object.values(standardAccounts).flatMap(ids => ids.split(' ')));

function unknownAccounts(bundle) {
  let accounts = bundle.accounts;
  let sparse = false;
  if (!Object.keys(accounts).length) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const file = path.join(root, 'docs', '마케팅', 'sns-계정.json');
    sparse = !fs.existsSync(file);
    if (!sparse) accounts = bundles.readJson(file).accounts || {};
  }
  const platforms = new Set(sparse ? Object.keys(standardAccounts) : Object.values(accounts).map(a => a.platform));
  const names = sparse ? standardNames : new Set(Object.keys(accounts));
  return bundle.prep.판.flatMap(p => {
    if (sparse && Object.keys(profiles).some(platform => matchesPlate(p, platform))) return [];
    const account = p.계정 || p.account;
    if (account) return names.has(account) ? [] : [account];
    return platforms.has(p.platform) ? [] : [p.platform || '(누락)'];
  });
}

function youtubeText(raw, p, aiFlag, file) {
  const errors = [];
  let data = {};
  const text = normalize(raw);
  if (p.원고 || /\.json$/i.test(file)) {
    try {
      data = JSON.parse(text);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    } catch {
      data = {};
      errors.push('YouTube 원고 JSON 형식 오류');
    }
  } else {
    data = bundles.parseBracketText(text);
    data.title ??= p.제목 ?? p.title;
    if (!data.title && text.includes('\n')) {
      const [title, ...body] = text.trim().split('\n');
      data = { title, caption: body.join('\n').trim() };
    }
  }
  const title = typeof data.title === 'string' ? normalize(data.title) : '';
  const caption = typeof data.caption === 'string' ? normalize(data.caption) : '';
  const length = [...caption].length;
  if (!title.trim() || [...title].length > 100) errors.push('YouTube 제목은 1~100자여야 합니다.');
  if (!caption.trim() || length > 5000) errors.push('YouTube 설명은 1~5000자여야 합니다.');
  for (const key of ['madeForKids', 'alteredContent']) {
    if (key in data && typeof data[key] !== 'boolean') errors.push(key + ' 값은 boolean이어야 합니다.');
  }
  if (typeof aiFlag === 'boolean' && typeof data.alteredContent === 'boolean' && aiFlag !== data.alteredContent)
    errors.push('AI표시와 원고 alteredContent 불일치');
  const keyword = extractKeyword(title);
  if ([...keyword].length < 12 || !/\p{L}/u.test(keyword)) errors.push('YouTube 제목 검색어가 12자 미만이거나 글자가 없습니다.');
  const ai = data.alteredContent ?? (aiFlag === true);
  return { title, caption, length, keyword, ai, madeForKids: data.madeForKids ?? false, alteredContent: ai, errors };
}

export function inspectEpisode(epDir, platform, opts = {}) {
  return inspectBundle(bundles.load(epDir), platform, opts);
}

function inspectBundle(bundle, platform, { opsRoot = DEFAULT_OPS }) {
  const { prep, dir } = bundle;
  const youtube = platform === 'youtube';
  const plates = prep.판.filter(p => matchesPlate(p, platform));
  if (plates.length !== 1) throw new Error(platform + ' 대상 판 ' + plates.length + '개');
  const p = plates[0], account = p.계정 || p.account || 'lab-' + platform;
  if (p.platform && p.platform !== platform)
    throw new Error('고정 프로필과 계정 불일치 ' + account);
  const errors = [];
  const time = p.시각 ?? p.time;
  let slot;
  try { slot = parseSlot(time); } catch (e) { errors.push(e.message); }
  const files = {
    video: bundles.resolve(bundle, p.원본 || p.파일 || p.video),
    cap: bundles.resolve(bundle, (youtube && p.원고) || p.게시글 || p.caption),
  };
  if (!youtube) files.cover = bundles.resolve(bundle, p.표지 || p.cover);
  for (const [key, file] of Object.entries(files)) {
    if (!file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) errors.push(key + ' 파일 없음 ' + file);
  }
  const raw = files.cap && fs.statSync(files.cap, { throwIfNoEntry: false })?.isFile() ? fs.readFileSync(files.cap, 'utf8') : '';
  const aiFlag = p.AI표시 ?? prep.AI표시;
  const info = youtube
    ? { ...youtubeText(raw, p, aiFlag, files.cap), channel: YOUTUBE_CHANNELS[account] }
    : checkCaption(raw, platform, { allowFbExternalUrl: Boolean(prep.외부링크판단) });
  // 예약을 확인한 뒤 원고를 다시 읽지 않도록 검사할 때 해당 판의 글 전체를 지문으로 남긴다.
  let textSha = null;
  if (!errors.length && !info.errors.length) {
    const target = { ...p, 계정: account, 게시글: p.게시글 || p.caption };
    const [plate] = bundles.plates({ ...bundle, prep: { ...prep, 판: [target] } });
    textSha = ledger.textShaOf(plate.texts);
    if (!textSha) errors.push('판의 게시글지문을 계산할 수 없습니다.');
  }
  const receipts = receiptFiles(dir, opsRoot).map(file => ({
    file, states: readReceipt(file).data.판.filter(r => r?.계정 === account).map(r => r.상태),
  }));
  const skip = receipts.some(r => r.states.some(s => ['예약됨', '게시됨'].includes(s)));
  return { dir, platform, account, time, slot, files, ai: aiFlag === true, receipts, skip,
    ...info, textSha, errors: errors.concat(info.errors) };
}

export function stageEpisode(job, root, tag) {
  const dir = path.join(root, tag);
  fs.mkdirSync(dir);
  const video = slash(path.join(dir, 'video.mp4'));
  fs.copyFileSync(job.files.video, video);
  if (job.platform === 'youtube') {
    const manuscript = slash(path.join(dir, 'manuscript.json'));
    const cap = slash(path.join(dir, 'caption.txt'));
    const { title, caption, madeForKids, alteredContent, channel, keyword, slot, ai } = job;
    const content = { title, caption, madeForKids, alteredContent };
    fs.writeFileSync(manuscript, JSON.stringify(content), 'utf8');
    fs.writeFileSync(cap, caption, 'utf8');
    return { video, manuscript, cap, ...content, channel, keyword, slot, ai };
  }
  const cover = slash(path.join(dir, 'cover.png')), cap = slash(path.join(dir, 'cap.txt'));
  fs.copyFileSync(job.files.cover, cover);
  fs.writeFileSync(cap, job.caption, 'utf8');
  const staged = { video, cover, cap, caption: job.caption, keyword: job.keyword, slot: job.slot, ai: job.ai };
  // 남은 올리기 쪽이 같은 영상, 표지, 글, 시각, AI 표시로 채운 것인지 가리는 지문이다.
  if (job.platform === 'tiktok') staged.form = sha256(JSON.stringify([
    sha256(fs.readFileSync(video)), sha256(fs.readFileSync(cover)), job.caption, job.time, job.ai]));
  return staged;
}

// 모든 브라우저 조작은 ego-browser의 p1에서 한다. 실패한 조작은 자동 재시도하지 않는다.
async function waitFor(page, read, what, timeout = 30000, { optional = false } = {}) {
  const end = Date.now() + timeout;
  do {
    const result = await read();
    if (result) return result;
    await page.waitForTimeout(400);
  } while (Date.now() < end);
  if (optional) return null;
  throw new Error('대기 시간 초과 ' + what);
}

const controls = 'button,[role=button],[role=tab],a,label,[role=radio],[role=option]';
const leaves = 'label,[role=radio],span,div,button,[role=button]';

// ego는 CSS 목록을 받지 못한다. 숨은 파일 입력은 열려 있는 창 안에서 찾는다.
async function markTarget(page, selector, id, { attached = false, timeout } = {}) {
  const target = '[data-synk-target="' + id + '"]';
  await waitFor(page, () => page.evaluate(({ selector, id, target, attached }) => {
    const candidates = [...document.querySelectorAll(selector)].filter(el =>
      attached ? el.closest('[role=dialog],.TUXModal')?.getClientRects().length : el.getClientRects().length);
    if (candidates.length !== 1) return false;
    document.querySelector(target)?.removeAttribute('data-synk-target');
    candidates[0].setAttribute('data-synk-target', id);
    return true;
  }, { selector, id, target, attached }), id, timeout);
  return target;
}

async function point(page, selector, label, {
  last = false, distinctFromPrevious = false, excludePoint, leafOnly = false,
  delay = 450, allowDomClick = false, allowOffscreenModalDomClick = false, timeout, optional = false,
} = {}) {
  // Schedule 선택지와 같은 글자를 쓰는 최종 제출 단추와 그 래퍼는 보조 조작에서 제외한다.
  const post = allowDomClick || allowOffscreenModalDomClick ? '[data-e2e="post_video_button"]' : null;
  const labels = Array.isArray(label) ? label : [label];
  const query = { selector, label, labels, last, post, excludePoint: distinctFromPrevious ? excludePoint : null, leafOnly };
  const found = await waitFor(page, () => page.evaluate(({ selector, label, labels, last, post, excludePoint, leafOnly }) => {
    const isLeaf = e => e.children.length <= 2 && e.getBoundingClientRect().width > 20;
    let candidates = [...document.querySelectorAll(selector)].filter(e => e.getClientRects().length &&
      !e.disabled && e.getAttribute('aria-disabled') !== 'true' &&
      (!label || labels.includes((e.innerText || '').trim()) || labels.includes(e.getAttribute('aria-label'))) &&
      (!leafOnly || (isLeaf(e) && e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false)) &&
      (!post || (!e.closest(post) && !e.querySelector(post))));
    const previous = document.querySelector('[data-synk-book-target]');
    if (excludePoint) {
      // Meta는 같은 버튼의 여러 겹에 같은 글자를 넣고, 탭 클릭 뒤 표시한 노드를 교체하기도 한다.
      const control = e => e.closest('button,[role=button],[role=tab],label,[role=radio]') || e;
      const prevControl = previous && control(previous);
      const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const groups = [];
      for (const el of candidates) {
        const owner = control(el);
        const box = owner.getBoundingClientRect();
        if (!box.width || !box.height || owner.disabled || owner.getAttribute('aria-disabled') === 'true' ||
            owner.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) continue;
        const rect = el.getBoundingClientRect();
        const item = { el, owner, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        const adjacent = groups.filter(g => g.some(other => other.owner === owner || distance(other, item) <= 30));
        if (!adjacent.length) {
          groups.push([item]);
          continue;
        }
        // 뒤에 나온 자식이 앞선 두 묶음 사이에 있으면 양쪽 모두 같은 버튼이다.
        const [group, ...others] = adjacent;
        for (const other of others) {
          group.push(...other);
          groups.splice(groups.indexOf(other), 1);
        }
        group.push(item);
      }
      const isTab = item => item.owner === prevControl || ['tab', 'radio'].includes(item.owner.getAttribute('role')) ||
        (previous && (previous.contains(item.el) || item.el.contains(previous))) || distance(item, excludePoint) < 30;
      // 한 겹이라도 첫 탭이면 묶음 전체를 빼고, 버튼 자체 또는 DOM 순서상 가장 안쪽 자식을 누른다.
      candidates = groups.filter(group => !group.some(isTab)).map(group =>
        (group.findLast(({ el }) => el.getAttribute('role') === 'button' || el.tagName === 'BUTTON') || group.at(-1)).el);
    }
    const el = last ? candidates.at(-1) : candidates[0];
    if (!el) return false;
    previous?.removeAttribute('data-synk-book-target');
    el.setAttribute('data-synk-book-target', '');
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    return true;
  }, query), label || selector, timeout, { optional });
  if (!found) return null;
  await page.waitForTimeout(delay);
  const locate = retry => page.evaluate(({ selector, label, labels, post, leafOnly, allowDomClick, allowOffscreenModalDomClick, retry }) => {
    const el = document.querySelector('[data-synk-book-target]');
    if (!el?.matches(selector) || el.disabled || el.getAttribute('aria-disabled') === 'true' ||
        (post && (el.closest(post) || el.querySelector(post))) ||
        (label && !labels.includes(el.innerText.trim()) && !labels.includes(el.getAttribute('aria-label'))))
      throw new Error('누르기 전에 대상이 바뀌었습니다. ' + label);
    const box = el.getBoundingClientRect();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const hit = document.elementFromPoint(x, y);
    const modal = hit?.closest('[role=dialog],.TUXModal');
    const blocked = '가려진 단추 ' + (label || selector);
    if (!box.width || !box.height || (leafOnly && (el.children.length > 2 || box.width <= 20))) throw new Error(blocked);
    if (modal && !modal.contains(el)) {
      if (!allowDomClick) throw new Error(blocked);
      return { modal: true };
    }
    const control = 'label,button,[role=radio],[role=button]';
    const wrapper = el.closest(control);
    if (hit && (el.contains(hit) || hit.contains(el) || (wrapper && wrapper === hit.closest(control))))
      return { x, y };
    if (!retry) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      return null;
    }
    if (allowOffscreenModalDomClick) {
      // 뷰포트 안에서 고정 바, 오버레이, 다른 모달 막에 가려졌으면 DOM으로도 누르지 않는다.
      if (hit) throw new Error(blocked);
      // 좁은 창에서 가시 뷰포트(스크롤바 제외) 바깥에 걸린, 유일하게 열린 표지 모달 안의 보이는 단추만 DOM으로 누른다.
      const vw = document.documentElement?.clientWidth || window.innerWidth;
      const vh = document.documentElement?.clientHeight || window.innerHeight;
      const offscreen = x < 0 || x >= vw || y < 0 || y >= vh;
      const style = node => typeof getComputedStyle === 'function' ? getComputedStyle(node) : node.style || null;
      const visible = node => {
        if (!node.getClientRects().length) return false;
        if (typeof node.checkVisibility === 'function' &&
            node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) === false) return false;
        const s = style(node);
        return !s || (s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0');
      };
      // 보이는 열린 모달만 추린다. 숨겨진 모달은 판단에서 뺀다.
      const openModals = [...document.querySelectorAll('[role=dialog],[role=alertdialog],.TUXModal,[aria-modal=true]')].filter(visible);
      // 쌓임 순서는 z-index만으로 알 수 없으니 비교하지 않는다. 단추를 감싼 모달만 열려 있을 때만 누르고,
      // 단추를 감싸지 않은 보이는 모달이 하나라도 있으면(앞뒤 순서, 포털 래퍼, 안쪽 alertdialog, z-index 불문) 차단한다.
      const ownModals = openModals.filter(m => m.contains(el));
      const otherModals = openModals.filter(m => !m.contains(el));
      if (!offscreen || !ownModals.length || otherModals.length > 0) throw new Error(blocked);
      if (!visible(el)) throw new Error(blocked);
    } else if (!allowDomClick || !hit) throw new Error(blocked);
    el.click();
    return { x, y, domClicked: true };
  }, { ...query, allowDomClick, allowOffscreenModalDomClick, retry });
  let retry = false, modalRetries = 0;
  for (;;) {
    const pos = await locate(retry);
    if (pos?.modal) {
      if (modalRetries >= 3) throw new Error('가려진 단추 ' + (label || selector));
      modalRetries++;
      await page.waitForTimeout(500);
    } else if (!pos) {
      retry = true;
      await page.waitForTimeout(450);
    } else return pos;
  }
}

async function click(page, selector, label, opts) {
  const pos = await point(page, selector, label, opts);
  if (!pos) return null;
  if (!pos.domClicked) await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(opts?.afterClick ?? 500);
  return pos;
}

export async function chooseFile(page, label, file, selector = controls, opts = {}) {
  // 파일 선택 창은 실제 마우스 클릭으로만 연다.
  const pos = await point(page, selector, label, { ...opts, last: true, allowDomClick: false, allowOffscreenModalDomClick: false });
  if (!pos) return false;
  // 창 기다림과 마우스 클릭의 오류를 따로 받는다. 클릭 오류는 시간 초과라도 숨기지 않고,
  // 선택 사항(표지)에서 창이 끝내 열리지 않은 시간 초과만 건너뛴다. 둘 다 결과로 감싸 처리 안 된 거부를 남기지 않는다.
  // 「Invalid timeout value」 같은 설정 오류는 낱말에 timeout이 있어도 창 시간 초과로 보지 않는다.
  const isFileChooserTimeout = error => error?.name === 'TimeoutError' || (/(?:waiting for .*timeout|timed?\s*out|timeout\s*\d+\s*ms\s*exceeded|시간 초과)/i.test(String(error?.message ?? '')) && !/invalid\s+timeout/i.test(String(error?.message ?? '')));
  const chooserPromise = Promise.resolve()
    .then(() => page.waitForFileChooser({ timeout: opts.chooserTimeout ?? (opts.optional ? 8000 : 30000) }))
    .then(value => ({ ok: true, value }), error => ({ ok: false, error }));
  const clickPromise = Promise.resolve().then(() => page.mouse.click(pos.x, pos.y))
    .then(() => ({ ok: true }), error => ({ ok: false, error }));
  // 먼저 끝나는 쪽을 바로 본다. 클릭이 실패하면 창을 기다리지 않고, 건너뛸 수 없는 창 오류면 클릭을 기다리지 않고 멈춘다.
  const skippable = res => opts.optional === true && isFileChooserTimeout(res.error);
  const first = await Promise.race([
    clickPromise.then(res => ({ click: true, res })),
    chooserPromise.then(res => ({ click: false, res })),
  ]);
  if (first.click && !first.res.ok) throw first.res.error;
  if (!first.click && !first.res.ok && !skippable(first.res)) throw first.res.error;
  const chooserRes = first.click ? await chooserPromise : first.res;
  if (!chooserRes.ok && !skippable(chooserRes)) throw chooserRes.error;
  // 창 결과가 먼저 왔으면 클릭 결과도 확인한다. 클릭 오류는 시간 초과라도 숨기지 않는다.
  const clickRes = first.click ? first.res : await clickPromise;
  if (!clickRes.ok) throw clickRes.error;
  if (!chooserRes.ok) return false;
  await chooserRes.value.setFiles(file);
  return true;
}

export async function safePaste(page, selector, caption) {
  if (selector.includes(',')) selector = await markTarget(page, selector, 'caption', { timeout: 60000 });
  await page.waitForSelector(selector, { timeout: 60000 });
  await page.click(selector);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.evaluate(({ selector, caption }) => {
    const data = new DataTransfer();
    data.setData('text/plain', caption);
    document.querySelector(selector).dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: data, bubbles: true, cancelable: true,
    }));
  }, { selector, caption });
  await page.waitForTimeout(600);
  const read = () => page.evaluate(s => document.querySelector(s).innerText, selector);
  const comparable = s => normalize(s).replace(/[\u200b\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  if (comparable(await read()) !== comparable(caption)) {
    await page.click(selector);
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(caption);
    await page.waitForTimeout(600);
    if (comparable(await read()) !== comparable(caption)) throw new Error('캡션 입력 결과 불일치');
  }
  await page.keyboard.press('Escape');
}

const metaUrl = part => 'https://business.facebook.com/latest/' + part + '?asset_id=1140051542527584&business_id=1057004986835568';
const fbDate = 'input[placeholder="yyyy-mm-dd" i]';
const fbHour = 'input[aria-label="시간"]';
const fbMinute = 'input[aria-label="분"]';
const fbPeriod = 'input[aria-label*="오전"],input[aria-label*="오후"],input[value="오전"],input[value="오후"]';

// 날짜와 시각이 모두 표시되면 둘 다 맞아야 한다. 잘린 행은 검색어만으로 인정하지 않는다.
function rowMatcher({ keyword, caption, slot }) {
  const clean = s => s.replace(/\s+/g, ' ').trim();
  const key = clean(keyword);
  const chars = [...clean(caption)];
  const prefix = chars.length >= 80 ? chars.slice(0, 80).join('') : null;
  const [year, month, day] = slot.dateIso.split('-').map(Number);
  const monthName = slot.dateLabel.slice(0, 3).toLowerCase();
  return text => {
    const row = clean(text);
    if (prefix && row.includes(prefix)) return true;
    if (!row.includes(key)) return false;
    const rest = row.replace(key, '');
    const iso = rest.match(/\b(\d{4})-(\d\d)-(\d\d)\b/);
    const ko = rest.match(/(?:^|\D)(?:(\d{4})년\s*)?(?:(\d{1,2})월\s*)?(\d{1,2})일/);
    const en = rest.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\b(?:,?\s+(\d{4})\b)?/i);
    if (iso && iso[0] !== slot.dateIso) return false;
    if (ko && ((ko[1] && +ko[1] !== year) || (ko[2] && +ko[2] !== month) || +ko[3] !== day)) return false;
    if (en && (en[1].toLowerCase() !== monthName || +en[2] !== day || (en[3] && +en[3] !== year))) return false;
    const time = rest.match(/(?:^|[^\d:])(?:(오전|오후)\s*)?(\d{1,2}):(\d\d)(?!\d)\s*(AM|PM)?/i);
    if (!time) return Boolean(iso || ko || en);
    const period = time[1] || time[4];
    if (period && (/오후|PM/i.test(period) !== (slot.ampm === '오후'))) return false;
    return +time[2] === Number(period ? slot.hour12 : slot.hour24) && time[3] === slot.minute;
  };
}

async function searchFacebook(page, job) {
  const { keyword } = job;
  const matches = rowMatcher(job);
  await page.goto(metaUrl('posts/scheduled_posts'), { waitUntil: 'domcontentloaded', timeout: 60000 });
  const search = await markTarget(page, 'input[placeholder*="ID 또는 캡션으로 검색"],input[aria-label*="ID 또는 캡션으로 검색"]',
    'search', { timeout: 40000 });
  await page.click(search);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText(keyword);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(3000);
  const results = await waitFor(page, () => page.evaluate(({ search, keyword }) => {
    if (document.querySelector(search)?.value !== keyword) return null;
    const busy = [...document.querySelectorAll('[role=progressbar],[aria-busy=true]')].some(el => {
      if (!el.getClientRects().length) return false;
      const { width, height } = el.getBoundingClientRect();
      return width > 4 && height > 4 && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
    });
    if (busy) return null;
    const rows = [...document.querySelectorAll('[role=row],tr')].filter(r => r.getClientRects().length &&
      r.innerText.replace(/\s+/g, ' ').includes(keyword.replace(/\s+/g, ' ')));
    if (!rows.length && !/검색 결과가 없습니다|검색 결과 없음|결과가 없습니다|예약된 게시물 없음|아직 예약된 게시물이 없습니다|게시물이 없습니다|일치하는 .*없|결과를 찾을 수 없|No results/i.test(document.body.innerText)) return null;
    return rows.map(r => ({
      text: r.innerText,
      labels: [...r.querySelectorAll('[aria-label],img,title')].map(e =>
        e.getAttribute('aria-label') || e.alt || e.textContent).join(' '),
    }));
  }, { search, keyword }), 'Facebook 예약 검색 결과');
  const hits = results.filter(r => matches(r.text));
  const label = hits.length === 1 ? hits[0].labels + ' ' + hits[0].text : '';
  return { count: hits.length, facebook: /Facebook|페이스북/i.test(label) && !/Instagram|인스타그램/i.test(label) };
}

async function facebookOnly(page) {
  const dropdown = await waitFor(page, () => page.evaluate(() => {
    const buttons = [...document.querySelectorAll('[role=combobox],[aria-haspopup=listbox],[aria-haspopup=menu],[role=button],button')]
      .filter(el => el.getClientRects().length);
    const target = buttons.find(el => /게시 위치/.test(el.getAttribute('aria-label') || el.innerText)) ||
      buttons.find(el => /\bSYNK\b/i.test(el.innerText) && /synk\.mn/i.test(el.innerText));
    if (!target) return false;
    target.setAttribute('data-synk-placement', '');
    return '[data-synk-placement]';
  }), '게시 위치');
  await click(page, dropdown);
  // 공통 부모에는 두 계정명이 모두 들어 있다. 선택이 바뀌면 좌표도 다시 읽는다.
  for (const account of ['ig', 'fb']) {
    const pos = await waitFor(page, () => page.evaluate(account => {
      const options = [...document.querySelectorAll('[role=option]')].filter(el => el.getClientRects().length);
      const ig = options.find(el => el.innerText.includes('synk.mn'));
      const fb = options.find(el => el.innerText.includes('SYNK') && !el.innerText.includes('synk.mn'));
      if (!ig || !fb) return false;
      const el = account === 'ig' ? ig : fb;
      const needsClick = account === 'ig'
        ? ig.getAttribute('aria-selected') !== 'false'
        : fb.getAttribute('aria-selected') === 'false';
      if (!needsClick) return { skip: true };
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return false;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }, account), '게시 위치 계정 선택', 5000);
    if (!pos.skip) {
      await page.mouse.click(pos.x, pos.y);
      await page.waitForTimeout(500);
    }
  }
  await page.keyboard.press('Escape');
  await page.mouse.click(280, 120);
  await waitFor(page, () => page.evaluate(selector => {
    const afterDest = document.querySelector(selector)?.innerText || '';
    return afterDest.includes('SYNK') && !afterDest.includes('synk.mn');
  }, dropdown), 'synk.mn 해제 및 Facebook 선택 확인', 5000);
}

export async function facebookDateGuard(page) {
  const count = await page.evaluate(s => document.querySelectorAll(s).length, fbDate);
  assertFacebookRows(count);
}

// 브라우저 안에서 실행한다. Meta 신 UI는 시간 칸의 value를 비우고 표시값을 aria-valuetext나 감싼 요소 글자에 둔다.
// 감싼 요소 글자는 그 칸의 값 하나만 있거나 글 전체가 「오후 01:00」 같은 시각 하나일 때만 읽고, 모호하면 빈 값으로 돌려 제출을 막는다.
function facebookSlotDom({ date, period, hour, minute, final = false }) {
  const wrappers = el => [el?.parentElement, el?.closest?.('div')?.parentElement];
  const texts = el => el ? [el.value, el.getAttribute?.('aria-valuetext'), ...wrappers(el).map(node => node?.innerText)]
    .map(v => String(v ?? '').replace(/\s+/g, ' ').trim()) : [];
  // 한국어 화면에서도 오전/오후가 「AM」, 「PM」으로 나올 때가 있다(2026-12-24). 같은 뜻이니 우리말로 바꿔 읽고, 다른 글은 빈 값으로 둔다.
  const periodOf = text => /^(?:오전|AM)$/.test(text) ? '오전' : /^(?:오후|PM)$/.test(text) ? '오후' : '';
  // 글 전체가 시각 하나(「오후 01:00」, 「01:00 오후」, 「01:00」)이면 [오전/오후, 시, 분]을 돌려준다.
  // 「오후 01:00 오전」처럼 앞뒤에 오전/오후가 함께 붙으면 같은 값이어도 모호하니 읽지 않는다.
  const timePair = text => {
    const m = /^(?:(오전|오후|AM|PM)\s*)?(\d{1,2}):(\d{2})(?:\s*(오전|오후|AM|PM))?$/.exec(text);
    if (!m || (m[1] && m[4])) return null;
    return [periodOf(m[1] || m[4] || ''), m[2].padStart(2, '0'), m[3]];
  };
  // 칸 자신(value, aria-valuetext)에 다른 글이 있으면 래퍼로 넘어가지 않는다.
  // 래퍼는 글 전체가 오전/오후 하나이거나 「오후 01:00」 같은 시각 하나일 때만 읽고, 잡음이 섞이면 빈 값으로 막는다.
  // 바깥 시각에서 읽었으면 그 시각(pair)을 함께 돌려 마지막에 시와 분까지 맞는지 본다.
  const readPeriod = el => {
    for (const [i, text] of texts(el).entries()) {
      if (!text) continue;
      const alone = periodOf(text);
      if (alone || i < 2) return { value: alone };
      const pair = timePair(text);
      return pair?.[0] ? { value: pair[0], pair } : { value: '' };
    }
    return { value: '' };
  };
  // 시와 분 칸을 함께 감싼 래퍼의 「10」은 어느 칸 값인지 알 수 없으니 단독 숫자로 받지 않고 HH:MM 쌍만 읽는다.
  const shared = (node, otherEl) => !!node && !!otherEl &&
    (node === otherEl || !!node.contains?.(otherEl) || wrappers(otherEl).includes(node));
  const readNumber = (el, index, otherEl, periodVal) => {
    const nodes = wrappers(el);
    for (const [i, text] of texts(el).entries()) {
      if (!text) continue;
      // 시 칸은 「시」만, 분 칸은 「분」만 단위로 받는다.
      const alone = (index === 1 ? /^(\d{1,2})시?$/ : /^(\d{1,2})분?$/).exec(text);
      if (alone && (i < 2 || !shared(nodes[i - 2], otherEl))) return { value: alone[1].padStart(2, '0') };
      if (i < 2) return { value: '' };
      // 바깥 래퍼는 글 전체가 시각 하나(「오후 01:00」, 「01:00 오후」, 「01:00」)일 때만 읽고, 다른 숫자나 글이 섞이면 막는다.
      const pair = timePair(text);
      if (pair) {
        // 시각 안의 오전/오후가 오전/오후 칸과 다르면 어느 쪽도 믿지 않는다.
        if (pair[0] && pair[0] !== periodVal) return { value: '' };
        return { value: pair[index], pair };
      }
      if (/\d/.test(text)) return { value: '' };
    }
    return { value: '' };
  };
  const one = s => s ? document.querySelector(s) : null;
  const periodRead = period ? readPeriod(one(period)) : { value: '' };
  const periodVal = periodRead.value;
  const hourEl = hour ? one(hour) : null, minuteEl = minute ? one(minute) : null;
  const reads = [
    { value: date ? String(one(date)?.value ?? '').trim() : '' },
    periodRead,
    hour ? readNumber(hourEl, 1, minuteEl, periodVal) : { value: '' },
    minute ? readNumber(minuteEl, 2, hourEl, periodVal) : { value: '' },
  ];
  const values = reads.map(r => r.value);
  // 오전/오후만 따로 읽는 전환 전 확인이 아니면, 바깥 시각에서 빌려 온 값은 그 시각의 오전/오후 · 시 · 분이
  // 최종 [오전/오후, 시, 분]과 하나라도 어긋나거나 시와 분이 비어 있으면 버린다.
  if (final || hour || minute) {
    const [, p, h, m] = values;
    for (const [k, r] of reads.entries()) {
      if (!r.pair) continue;
      const [pa, ph, pm] = r.pair;
      if (!h || !m || ph !== h || pm !== m || (pa && pa !== p)) values[k] = '';
    }
  }
  if (!final) return { values };
  const rows = document.querySelectorAll(date).length;
  const button = document.querySelector('[data-synk-book-target]');
  const ready = !!button && button.innerText.trim() === '예약' && !button.disabled && button.getAttribute('aria-disabled') !== 'true';
  return { rows, values, ready };
}

export async function setFacebookSlot(page, slot) {
  await page.waitForSelector(fbDate);
  await facebookDateGuard(page);
  const input = async (selector, value) => {
    await page.click(selector);
    await page.keyboard.press('Control+a');
    await page.keyboard.type(value);
    await page.keyboard.press('Tab');
  };
  await input(fbDate, slot.dateIso);
  const readPeriod = async () => (await page.evaluate(facebookSlotDom, { period: fbPeriod }))?.values?.[1];
  const period = await readPeriod();
  if (period !== slot.ampm) {
    if (!['오전', '오후'].includes(period)) throw new Error('오전/오후 칸을 확인하지 못했습니다.');
    const target = await markTarget(page, fbPeriod, 'period');
    await page.click(target);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Tab');
    if (await readPeriod() !== slot.ampm) {
      // 칸에 따라 위 화살표가 먹지 않는다. 아래 화살표로 한 번만 더 바꾸고, 결과는 제출 직전에 다시 확인한다.
      await page.click(target);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Tab');
    }
  }
  await input(fbHour, slot.hour12);
  await input(fbMinute, slot.minute);
  const pos = await point(page, 'button,[role=button]', '예약', { last: true });
  // 스크롤이 끝난 뒤 제출 직전에 행 수와 일시를 다시 확인한다.
  const final = await page.evaluate(facebookSlotDom, { date: fbDate, period: fbPeriod, hour: fbHour, minute: fbMinute, final: true });
  assertFacebookRows(final?.rows);
  validateFacebookSlot(slot, final.values);
  if (final.ready !== true) throw new Error('Facebook 예약 단추 변경');
  await page.mouse.click(pos.x, pos.y);
}

export async function bookFacebook(page, job, opts = {}) {
  const { verifyAttempts = 3, verifyDelayMs = 8000 } = opts;
  const before = await searchFacebook(page, job);
  if (before.count) return { ...validateVerification('facebook', before), existing: true };
  await page.goto(metaUrl('reels_composer'), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await facebookOnly(page);
  await chooseFile(page, '동영상 추가', job.video, leaves, { leafOnly: true });
  await waitFor(page, () => page.evaluate(() => {
    const body = document.body.innerText;
    return (body.includes('100%') || body.includes('이미지 업로드')) && !/업로드 중|Uploading/i.test(body);
  }), 'Facebook 영상 업로드', 120000);
  await page.waitForTimeout(3000);
  // 「이미지 업로드」 탭은 브라우저가 영상에서 추천 썸네일을 다 뽑은 뒤에야 생긴다. 100% 뒤 17초 영상은 64~130초, 바쁜 PC에서 45초 영상은 302초 걸렸다.
  const coverTab = await waitFor(page, () => page.evaluate(() => document.body.innerText.includes('이미지 업로드')),
    'Facebook 썸네일 칸', 600000, { optional: true });
  const firstPos = coverTab && await click(page, leaves, '이미지 업로드', {
    leafOnly: true, allowDomClick: true, optional: true, timeout: 10000, afterClick: 1500,
  });
  const blobs = () => page.evaluate(() => [...document.querySelectorAll('img')]
    .filter(el => el.getClientRects().length && el.src.startsWith('blob:') && el.naturalWidth > 0).map(el => el.src));
  const oldBlobs = firstPos && await blobs();
  // 탭을 누르면 같은 글이 왼쪽 제목과 오른쪽 링크로 함께 나온다. 파일 창은 링크만 열므로 누를 수 있는 요소에서만 고른다.
  const coverChosen = firstPos && await chooseFile(page, ['이미지 업로드', '사진 업로드'], job.cover, controls, {
    leafOnly: true, distinctFromPrevious: true, excludePoint: firstPos, optional: true, timeout: 12000,
  });
  // 그림이 들어가면 그 링크가 「이미지 변경」으로 바뀌고 올린 그림이 새로 뜬다.
  const coverUploaded = coverChosen && await waitFor(page, async () => (await blobs()).some(src => !oldBlobs.includes(src)) &&
    page.evaluate(selector => [...document.querySelectorAll(selector)].some(el =>
      el.getClientRects().length && /^(이미지|사진) 변경$/.test(el.innerText.trim())), controls), 'Facebook 올린 표지', 60000, { optional: true });
  const coverWhy = coverUploaded ? '' : !coverTab ? '썸네일 칸이 10분 안에 나오지 않음' : !firstPos ? '썸네일 칸을 누르지 못함'
    : !coverChosen ? '표지 파일 창을 열지 못함' : '올린 표지가 화면에 뜨지 않음';
  if (coverWhy) console.warn('Facebook 표지를 넣지 못함(' + coverWhy + '). 페이스북이 영상에서 고른 장면이 표지가 됩니다.');
  await safePaste(page, '[contenteditable=true][role=textbox]', job.caption);
  await click(page, controls, '다음');
  await click(page, controls, '다음');
  await click(page, controls, '예약');
  await setFacebookSlot(page, job.slot);
  await waitFor(page, () => page.evaluate(() => /릴스 예약됨|예약되었습니다|예약됐습니다/.test(document.body.innerText)), '릴스 예약 완료', 90000);
  // 예약 직후 목록에 늦게 잡히는 경우만 다시 읽고, 한 건이라도 보이면 바로 판정한다.
  const rawAttempts = Number(verifyAttempts);
  const attempts = Number.isFinite(rawAttempts) ? Math.min(3, Math.max(1, Math.floor(rawAttempts))) : 3;
  let found = await searchFacebook(page, job);
  for (let attempt = 1; found.count === 0 && attempt < attempts; attempt++) {
    await page.waitForTimeout(verifyDelayMs);
    found = await searchFacebook(page, job);
  }
  const verified = validateVerification('facebook', found);
  return coverWhy ? { ...verified, coverSkipped: true, coverWhy } : verified;
}

const ttRoot = 'https://www.tiktok.com/tiktokstudio/';
export async function scanTikTok(page, job) {
  const matches = rowMatcher(job);
  await page.goto(ttRoot + 'content?lang=en', { waitUntil: 'domcontentloaded', timeout: 60000 });
  const link = 'a[href*="/video/"]';
  await page.waitForSelector(link, { timeout: 45000 });
  const hits = new Map();
  await page.mouse.move(700, 520);
  const maxScrolls = 16;
  for (let i = 0; i <= maxScrolls; i++) {
    const rows = await page.evaluate(selector => {
      const idOf = a => a.href.match(/\/video\/(\d+)/)?.[1];
      const rows = new Map();
      for (const a of document.querySelectorAll(selector)) {
        const id = idOf(a);
        if (!id || rows.has(id)) continue;
        let row = a;
        while (row.parentElement && row.parentElement !== document.body &&
          [...row.parentElement.querySelectorAll(selector)].every(b => idOf(b) === id)) row = row.parentElement;
        rows.set(id, { id, text: row.innerText, href: a.href });
      }
      return [...rows.values()];
    }, link);
    if (!rows.length) throw new Error('TikTok 목록을 읽지 못했습니다.');
    for (const row of rows) {
      if (/\/@(?!synk\.mn\/)/i.test(row.href)) throw new Error('TikTok 계정 불일치');
      if (matches(row.text)) hits.set(row.id, row);
    }
    if (i === maxScrolls) break;
    await page.mouse.wheel(0, 900);
    await page.evaluate(selector => {
      let el = document.querySelector(selector)?.parentElement;
      while (el && el.scrollHeight <= el.clientHeight + 1) el = el.parentElement;
      if (el) el.scrollTop += Math.min(320, el.clientHeight / 2);
    }, link);
    await page.waitForTimeout(700);
  }
  if (hits.size > 1) throw new Error('TikTok 검색어가 여러 게시물과 일치합니다.');
  return { hasPost: hits.size === 1, postId: hits.keys().next().value };
}

async function tikTokPre(page) {
  return page.evaluate(() => {
    const body = document.body.innerText;
    const labels = [...document.querySelectorAll('span,div,input,button')].filter(e =>
      e.getClientRects().length && !e.closest('[contenteditable=true]'));
    const value = el => (el.value || el.innerText || '').trim();
    const field = (pattern, kind) => {
      const el = labels.filter(e => pattern.test(value(e))).at(-1);
      document.querySelector('[data-synk-' + kind + ']')?.removeAttribute('data-synk-' + kind);
      el?.setAttribute('data-synk-' + kind, '');
      return el && value(el);
    };
    const radio = [...document.querySelectorAll('[role=radio],input[type=radio]')].find(e =>
      /schedule/i.test(e.value || '') || e.closest('label')?.innerText.trim() === 'Schedule' ||
      e.parentElement?.innerText.trim() === 'Schedule');
    const schedule = radio ? (radio.checked ?? radio.getAttribute('aria-checked') === 'true')
      : document.querySelector('[data-e2e="post_video_button"]')?.innerText.trim() === 'Schedule';
    // 시간대는 「(GMT+9) Local Time」처럼 입력 칸 값으로만 보일 때가 있다.
    const zone = /(?:GMT|UTC)[+-]\d{1,2}(?::\d\d)?/i;
    const zoned = [...document.querySelectorAll('input')].map(e => e.value || '').find(v => zone.test(v)) || body;
    return {
      date: field(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/, 'date'),
      time: field(/^\d\d:\d\d$/, 'time'),
      zone: zoned.match(zone)?.[0], schedule,
    };
  });
}

async function setTikTokSlot(page, slot) {
  await click(page, 'label,[role=radio],span,div', 'Schedule', { allowDomClick: true });
  const current = await waitFor(page, async () => {
    const pre = await tikTokPre(page);
    return pre.date && pre.time && pre;
  }, 'TikTok 예약 날짜와 시간');
  if (current.date !== slot.dateLabel) {
    await click(page, '[data-synk-date]');
    const months = s => {
      const d = new Date(s + ' 00:00 UTC');
      return d.getUTCFullYear() * 12 + d.getUTCMonth();
    };
    const delta = months(slot.dateLabel) - months(current.date);
    if (!Number.isInteger(delta) || delta < 0 || delta > 1) throw new Error('TikTok 달력 범위 밖의 예약 날짜');
    if (delta) await click(page, '[aria-label="Next month" i],.DatePicker__next,.DatePicker__header button:last-of-type');
    await click(page, '.DatePicker__day:not([aria-disabled=true]):not([class*=disabled]):not([class*=outside])', slot.dayNum);
  }
  await tikTokPre(page);
  await click(page, '[data-synk-time]');
  await click(page, '.TimePicker__item[aria-label="Hours ' + slot.hour24 + '"]');
  await click(page, '.TimePicker__item[aria-label="Minutes ' + slot.minute + '"]');
  await page.keyboard.press('Escape');
}

async function enableAi(page) {
  const state = toggle => page.evaluate(toggle => {
    const inputs = 'input[type=checkbox],[role=switch]';
    const item = [...document.querySelectorAll('label,div,section')].filter(e =>
      e.innerText?.includes('AI-generated content') && e.querySelectorAll(inputs).length === 1)
      .sort((a, b) => a.innerText.length - b.innerText.length)[0]?.querySelector(inputs);
    if (!item) throw new Error('AI 표시 스위치 없음');
    const checked = item.checked ?? item.getAttribute('aria-checked') === 'true';
    if (toggle && !checked) (item.closest('label') || item).click();
    return checked;
  }, toggle);
  if (!await state(true)) {
    await page.waitForTimeout(700);
    if (await page.evaluate(() => [...document.querySelectorAll('[role=dialog],.TUXModal')].some(e => e.innerText.includes('Turn on'))))
      await click(page, controls, 'Turn on');
  }
  await waitFor(page, () => state(false), 'AI 표시 켜짐', 5000);
}

// 판별했던 본문과 버튼이 그대로인 경우에만 그 창 안의 버튼을 누른다.
function dialogAction(expected) {
  const dialogs = [...document.querySelectorAll('[role=dialog],[role=alertdialog],.TUXModal,[aria-modal=true]')].filter(e => e.getClientRects().length);
  const dlg = dialogs.at(-1);
  if (!dlg) return null;
  const elements = [...dlg.querySelectorAll('button,[role=button]')].filter(e => e.getClientRects().length && e.innerText.trim());
  const buttons = elements.map(e => e.innerText.trim());
  const text = dlg.innerText;
  if (!expected) return { text, buttons };
  if (text !== expected.text || JSON.stringify(buttons) !== JSON.stringify(expected.buttons)) return false;
  const target = elements[buttons.indexOf(expected.button)];
  if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return false;
  target.click();
  return true;
}

export async function handleTikTokModal(page, dialog) {
  const decision = classifyTikTokModal(dialog.text, dialog.buttons);
  if (decision.action === 'abort' || !await page.evaluate(dialogAction, { ...dialog, button: decision.button })) {
    const shot = await page.screenshot();
    throw new Error((decision.reason || '예약 확인 창 변경') + ' ' + (shot.path ?? shot));
  }
}

// ego는 도중에 연결이 끊길 수 있어 한 호출에서는 4분까지만 기다리고, 덜 끝났으면 진행 상황을 돌려준다.
// 검사 한 번에 15분, Retry는 세 번까지다. 넘으면 예약을 누르지 않고 멈춘다.
export async function waitForChecks(page, { waited = 0, retries = 0 } = {}) {
  const started = Date.now();
  let last = started, unknownSince = null;
  for (;;) {
    const text = await page.evaluate(() => {
      const editor = document.querySelector('div.public-DraftEditor-content')?.innerText;
      const body = document.body.innerText;
      return editor ? body.replace(editor, '') : body;
    });
    const state = classifyTikTokChecks(text);
    if (state === 'pass') return { pending: false };
    const at = text.search(/Music copyright check|Content check lite/i);
    const seen = ' ' + text.slice(Math.max(0, at)).replace(/\s+/g, ' ').trim().slice(0, 300);
    const now = Date.now();
    waited += now - last;
    last = now;
    if (state === 'retry') {
      if (retries >= 3) throw new Error('TikTok 콘텐츠 검사 오류가 Retry 세 번 뒤에도 남았습니다.' + seen);
      retries++;
      waited = 0;
      unknownSince = null;
      await click(page, leaves + ',a', 'Retry', { leafOnly: true });
      await page.waitForTimeout(15000);
      last = Date.now();
    } else {
      // 검사 시작 전과 결과로 바뀌는 사이에는 글이 잠깐 비므로 1분은 더 본다.
      unknownSince = state === 'unknown' ? unknownSince ?? now : null;
      if (unknownSince !== null && now - unknownSince >= 60000)
        throw new Error('TikTok 콘텐츠 검사가 이상 없음 둘로 끝나지 않았습니다.' + seen);
      if (waited >= 900000) throw new Error('대기 시간 초과 TikTok 콘텐츠 검사.' + seen);
      if (now - started >= 240000 && unknownSince === null) return { pending: true, waited, retries };
      await page.waitForTimeout(5000);
    }
  }
}

function tikTokForm(change) {
  const data = document.documentElement.dataset;
  const before = { form: data.synkForm, submitted: data.synkSubmitted };
  if (change?.form) data.synkForm = change.form;
  if (change?.submitted) data.synkSubmitted = '1';
  return before;
}

function checkTikTokForm(mark, form) {
  if (mark.form !== form) throw new Error('TikTok 올리기 쪽이 이 편의 것이 아닙니다.');
  if (mark.submitted) throw new Error('이 올리기 쪽에서 예약을 이미 눌렀습니다. TikTok Studio 목록과 남은 작업 공간을 직접 확인하세요.');
}

// 앞 실행이 다 채워 두고 멈춘 같은 편의 작업 공간을 찾는다. 번호는 ego가 다시 켜지면 바뀌므로 쪽에 남긴 지문으로 가린다.
export async function findTikTokForm(form, currentSpace) {
  const found = [];
  for (const entry of await listTaskSpaces()) {
    if (entry.id === currentSpace || entry.ownership !== 'agent' || entry.profileId !== 'Profile 8' ||
        !entry.name?.startsWith('synk-book-tiktok-')) continue;
    try {
      const page = (await taskSpace(entry.id)).page('p1');
      const mark = await page.evaluate(tikTokForm);
      if (mark.form === form) found.push({ id: entry.id, mark });
    } catch (err) { console.log('남은 작업 공간을 읽지 못함 ' + entry.name + ' ' + err.message); }
  }
  if (found.length > 1) throw new Error('같은 편을 채운 TikTok 작업 공간이 여럿입니다.');
  if (found.length) checkTikTokForm(found[0].mark, form);
  return found[0]?.id;
}

export async function submitTikTok(page, job, progress) {
  checkTikTokForm(await page.evaluate(tikTokForm), job.form);
  const checks = await waitForChecks(page, progress);
  if (checks.pending) return checks;
  const pos = await point(page, '[data-e2e="post_video_button"]', 'Schedule', { delay: 500 });
  const pre = await tikTokPre(page);
  console.log('TT_PRE:' + JSON.stringify(pre));
  validateTikTokSlot(job.slot, pre);
  const head = s => [...normalize(s || '').replace(/[\u200b\uFEFF]/g, '').replace(/\s+/g, ' ').trim()].slice(0, 40).join('');
  const written = await page.evaluate(s => document.querySelector(s)?.innerText, 'div.public-DraftEditor-content');
  if (head(written) !== head(job.caption)) throw new Error('TT_PRE 글 첫머리 불일치 ' + head(written));
  // 누르기 바로 앞에서 표시를 남겨, 다시 돌리거나 겹쳐 돌려도 같은 쪽에서 두 번 누르지 않는다.
  checkTikTokForm(await page.evaluate(tikTokForm, { submitted: true }), job.form);
  await page.mouse.click(pos.x, pos.y);
  const outcome = await waitFor(page, async () => {
    const dialog = await page.evaluate(dialogAction);
    return dialog || await page.evaluate(() => /\/tiktokstudio\/content/.test(location.pathname) ||
      /scheduled successfully|video has been scheduled/i.test(document.body.innerText));
  }, 'TikTok 예약 응답');
  if (outcome !== true) {
    await handleTikTokModal(page, outcome);
    await waitFor(page, () => page.evaluate(() => /\/tiktokstudio\/content/.test(location.pathname) ||
      /scheduled successfully|video has been scheduled/i.test(document.body.innerText)), 'TikTok 예약 확인');
  }
  await page.waitForTimeout(3000);
  return validateVerification('tiktok', await scanTikTok(page, job));
}

// 표지 창과 바깥 표지 칸을 읽는다. 올린 파일을 파일 칸이 바뀌는 순간에 받아 기준으로 두고, 가운데 3:4를 12×16칸 평균색으로 줄여 견준다.
// 2026-12-22에 우리 표지 26장으로 재니 같은 그림은 크기와 압축이 달라도 차이가 1.5 이하였고, 영상 첫 장면은 가장 닮은 편이 7.2였다.
function tikTokCoverDom({ action, selector }) {
  const visible = el => el.getClientRects().length;
  const dialogs = [...document.querySelectorAll('[role=dialog],.TUXModal')].filter(visible);
  const pictures = tags => dialogs.flatMap(d => [...d.querySelectorAll(tags)].filter(visible));
  const outer = document.querySelector('[data-e2e="cover_container"] img');
  const colors = image => {
    const [w, h] = image.tagName === 'IMG' ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
    if (!w || h < 200) return null; // 꾸미기 본보기, 장면 띠, 프로필 사진 같은 작은 그림
    const cw = Math.min(w, h * 3 / 4), ch = Math.min(h, w * 4 / 3);
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 128;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    let data;
    try {
      context.drawImage(image, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 96, 128);
      ({ data } = context.getImageData(0, 0, 96, 128));
    } catch { return null; } // 다른 서버에서 온 그림은 화소를 읽을 수 없다.
    const cells = Array(12 * 16 * 3).fill(0);
    for (let i = 0; i < data.length; i += 4) {
      const cell = (Math.floor(i / 4 / 96) >> 3) * 12 + (i / 4 % 96 >> 3);
      for (let k = 0; k < 3; k++) cells[cell * 3 + k] += data[i + k] / 64;
    }
    return cells;
  };
  if (action === 'ready') {
    if (dialogs.some(d => d.querySelector('input[type=file]'))) return 'file';
    return dialogs.some(d => /^\s*Upload cover\s*$/m.test(d.innerText)) && 'tab';
  }
  if (action === 'closed') return !dialogs.length;
  if (action === 'watch') {
    const input = document.querySelector(selector);
    const cover = window.synkCover = { src: outer?.src, before: new Map(pictures('img,canvas').map(el => [el, colors(el)])) };
    input.addEventListener('change', async () => { cover.file = colors(await createImageBitmap(input.files[0])); }, { once: true });
    return true;
  }
  const { file, before, src } = window.synkCover;
  if (!file) return false;
  const gap = cells => cells ? cells.reduce((sum, v, i) => sum + Math.abs(v - file[i]), 0) / cells.length : Infinity;
  if (action === 'saved') return !!outer && outer.src !== src && gap(colors(outer)) < 5;
  // 영상 첫 장면이 표지와 닮은 편도 있어, 표지를 넣은 뒤 새로 생겼거나 올린 그림에 더 가까워진 그림만 센다.
  const turned = el => gap(colors(el)) < Math.min(5, gap(before.get(el)));
  if (action === 'shown') return pictures('img,canvas').some(turned);
  return pictures('canvas').filter(colors).every(turned); // preview
}

export async function setTikTokCover(page, file) {
  const read = (action, selector) => page.evaluate(tikTokCoverDom, { action, selector });
  await click(page, leaves, 'Edit cover');
  // 표지 창은 영상 장면이 준비될 때까지 비어 있다. PC가 바쁘면 30초를 넘긴다.
  const ready = await waitFor(page, () => read('ready'), 'TikTok 표지 창', 120000);
  // 파일 칸이 이미 있으면 「Upload cover」를 누르지 않는다. 그 글은 영상 장면 띠까지 감싸고 있어 다른 장면이 골라진다.
  if (ready === 'tab') await click(page, leaves, 'Upload cover');
  const input = await markTarget(page, '[role=dialog] input[type=file],.TUXModal input[type=file]', 'cover', { attached: true });
  await read('watch', input);
  await page.setInputFiles(input, [file]);
  await waitFor(page, () => read('shown'), 'TikTok 표지 그림', 60000);
  // 미리보기 캔버스까지 바뀌기 전에 저장하면 저장이 수십 초로 늘어난다. 캔버스가 없으면 기다리지 않고, 끝내 안 바뀌면 저장한 뒤 바깥 표지로 가린다.
  await waitFor(page, () => read('preview'), 'TikTok 표지 미리보기', 60000, { optional: true });
  await click(page, '[role=dialog] button,[role=dialog] [role=button],.TUXModal button,.TUXModal [role=button]', 'Save', { allowOffscreenModalDomClick: true });
  await waitFor(page, () => read('closed'), '표지 창 닫힘', 120000);
  await waitFor(page, () => read('saved'), 'TikTok 표지 저장', 30000);
  await page.waitForTimeout(500);
}

export async function bookTikTok(page, job, findForm) {
  const before = await scanTikTok(page, job);
  if (before.hasPost) return { ...validateVerification('tiktok', before), existing: true };
  const leftover = await findForm?.(job.form);
  if (leftover != null) return { pending: true, resumeSpace: leftover };
  await page.goto(ttRoot + 'upload?from=webapp&lang=en', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('input[type=file]', { state: 'attached', timeout: 40000 });
  await page.setInputFiles('input[type=file]', [job.video]);
  // 올리는 중에도 검사 칸에 「Checks can only start after the file is uploaded.」가 보인다. 대문자로 시작하는 완료 표시 「Uploaded（24.79MB）」만 본다.
  await waitFor(page, () => page.evaluate(() => /Uploaded/.test(document.body.innerText)), 'TikTok 영상 업로드', 300000);
  await safePaste(page, 'div.public-DraftEditor-content', job.caption);
  await setTikTokCover(page, job.cover);
  await setTikTokSlot(page, job.slot);
  await click(page, leaves, 'Show more', { allowDomClick: true });
  if (job.ai) await enableAi(page);
  await page.evaluate(tikTokForm, { form: job.form });
  return submitTikTok(page, job);
}

// evaluate가 독립 실행되므로 열린 shadow root도 이 함수 안에서 찾는다.
function youtubeDom({ action, selector, channelId, handle, index, expected }) {
  function find(root, query) {
    const matches = [...root.querySelectorAll(query)];
    for (const element of root.querySelectorAll('*')) {
      if (element.shadowRoot) matches.push(...find(element.shadowRoot, query));
    }
    return matches;
  }
  const visible = el => el.getClientRects().length && el.checkVisibility?.({ visibilityProperty: true }) !== false;
  const shown = (root, query) => find(root, query).filter(visible);
  const label = el => (el?.innerText || el?.textContent || el?.getAttribute('aria-label') || '').trim();
  const enabled = el => el && !el.disabled && !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true';
  function clickOne(el) {
    if (!enabled(el)) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  }
  function focus(el) {
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.focus();
    return el.matches(':focus');
  }
  if (action === 'switch') {
    const rows = shown(document, 'ytd-account-item-renderer').filter(el => el.innerText.split(/\s+/).includes(handle));
    return rows.length === 1 && clickOne(rows[0]);
  }
  if (action === 'account') return location.hostname === 'www.youtube.com' && location.pathname === '/account';
  if (location.hostname !== 'studio.youtube.com' || !location.pathname.startsWith('/channel/' + channelId + '/'))
    throw new Error('YouTube Studio 채널 불일치 ' + location.pathname);
  if (action === 'rows' || action === 'nextPage') {
    const next = shown(document, 'ytcp-table-footer #navigate-after,ytcp-table-footer #next-page,ytcp-table-footer [aria-label="다음 페이지"],ytcp-table-footer [aria-label="Next page"]')[0];
    if (action === 'nextPage') {
      if (!clickOne(next)) throw new Error('YouTube 쇼츠 목록 다음 페이지 이동 실패');
      return true;
    }
    const rows = shown(document, 'ytcp-video-row');
    if (!rows.length) {
      const empty = /콘텐츠가 없습니다|동영상이 없습니다|No content available|No videos found|^\s*Upload videos\s*$/im.test(document.body.innerText) ||
        shown(document, 'ytcp-video-list-cell-empty,.empty-state').length > 0;
      return empty ? { items: [], empty: true } : null;
    }
    const items = rows.map(row => {
      const title = find(row, '#video-title')[0];
      const href = title?.href || find(row, 'a[href*="/video/"]')[0]?.href || '';
      return { title: label(title), status: label(find(row, '.tablecell-visibility')[0]),
        date: label(find(row, '.tablecell-date')[0]),
        videoId: href.match(/\/(?:video|shorts)\/([A-Za-z0-9_-]{11})(?=[/?#]|$)/)?.[1] };
    });
    return { items, hasNext: Boolean(enabled(next)) };
  }
  if (action === 'choose') {
    const button = shown(document, '#select-files-button')[0];
    if (!enabled(button)) return null;
    button.scrollIntoView({ block: 'center' });
    const box = button.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  const dialog = shown(document, 'ytcp-uploads-dialog')[0];
  if (action === 'closed') return !dialog;
  if (!dialog) return null;
  const get = query => shown(dialog, query)[0];
  if (action === 'videoId') {
    for (const link of find(dialog, 'a[href*="youtu.be/"], a[href*="/shorts/"]')) {
      const id = link.href.match(/(?:youtu\.be\/|\/shorts\/)([A-Za-z0-9_-]{11})(?=[/?#]|$)/)?.[1];
      if (id) return id;
    }
    return null;
  }
  if (action === 'editor' || action === 'readEditors') {
    const editors = shown(dialog, '#textbox[contenteditable="true"]');
    if (editors.length !== 2) return null;
    return action === 'editor' ? focus(editors[index]) : editors.map(el => el.innerText);
  }
  if (action === 'more') {
    const more = shown(dialog, '#toggle-button,button,ytcp-button').find(el => /^(자세히 보기|Show more)$/i.test(label(el)));
    return clickOne(more);
  }
  if (action === 'visibility') return Boolean(get('[name="PUBLIC"]'));
  if (action === 'schedule') return clickOne(get('#second-container-expand-button') || get('[name="SCHEDULE"]'));
  if (action === 'click') return clickOne(get(selector));
  if (action === 'date') {
    const field = shown(document, 'input').find(el => /^\d{4}\s*\.\s*\d{1,2}\s*\.\s*\d{1,2}\.?$/.test(el.value.trim()));
    return focus(field);
  }
  const scheduler = get('ytcp-visibility-scheduler');
  if (!scheduler) return null;
  const time = shown(scheduler, 'input').find(el => /^(?:(?:오전|오후|AM|PM)\s*)?\d{1,2}:\d{2}/i.test(el.value.trim()));
  if (action === 'time') return focus(time);
  const trigger = shown(scheduler, '#datepicker-trigger')[0];
  const dateVal = trigger?.value || (trigger && find(trigger, 'input')[0]?.value) || label(trigger);
  const timeVal = time?.value;
  // 시간대 선택기는 스케줄러의 형제 요소이거나 열린 shadow root 안에 있을 수 있다.
  const zones = shown(dialog, [
    'ytcp-timezone-picker', '[id*="timezone" i]', '[id*="time-zone" i]', '[class*="timezone" i]',
    '[class*="time-zone" i]', '[name*="timezone" i]', '[aria-label*="time zone" i]', '[aria-label*="timezone" i]',
    '[aria-label*="시간대"]', '[title*="time zone" i]', '[title*="시간대"]',
  ].join(','));
  const zoneLabels = elements => elements.flatMap(el =>
    [el.value, label(el), el.getAttribute('aria-label'), el.getAttribute('title')]).filter(Boolean).join(' ').trim();
  const zoneText = zoneLabels(zones);
  const display = zoneText || zoneLabels([scheduler, ...shown(scheduler, 'button,[role="button"],label,ytcp-button')]);
  const offset = display.match(/(?:GMT|UTC)\s*[+\-−]\s*\d{1,2}(?::?\d{2})?/i)?.[0];
  const zone = offset?.replace(/\s+/g, '') || zoneText ||
    display.match(/\b(?:KST|[ECMP][SD]T|GMT|UTC|JST|CET|CEST|BST|IST)\b|한국\s*표준시|(?:Asia|Europe|America|Pacific|Australia|Africa)\/[A-Za-z_]+/i)?.[0] ||
    (zones.length ? '시간대 미확인' : '');
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (action === 'snapshot') return { dateVal, timeVal, zone, browserZone };
  if (action === 'submit') {
    if (zone !== expected.zone || (!zone && browserZone !== expected.browserZone))
      throw new Error('YouTube 예약 시간대 불일치 ' + (zone || browserZone));
    if (dateVal !== expected.dateVal || timeVal !== expected.timeVal) throw new Error('YouTube 제출 직전 예약 일시 변경');
    const done = get('#done-button');
    if (!enabled(done)) return false;
    if (!/^(예약|Schedule)$/i.test(label(done))) throw new Error('YouTube 예약 단추가 아닙니다.');
    return clickOne(done);
  }
  throw new Error('알 수 없는 YouTube 조작 ' + action);
}

function matchesYouTubeTitle(job, row, idMatched = false) {
  const clean = title => title.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  const title = clean(job.title), candidate = clean(row.title);
  if (candidate === title) return true;
  // NFKC는 말줄임표(…)를 점 세 개로 바꾼다. 제출 ID까지 맞으면 표시된 앞부분을 대조한다.
  if (!candidate.endsWith('...')) return false;
  const stem = candidate.slice(0, -3).trimEnd();
  if (!stem || !title.startsWith(stem)) return false;
  if (idMatched) return true;
  if ([...stem].length < 20) return false;
  const { slot } = job;
  if (!slot) return false;
  if (row.slot) return row.slot.dateIso === slot.dateIso && row.slot.hour24 === slot.hour24 && row.slot.minute === slot.minute;
  const text = [row.date, row.status].join(' ').replace(/\s+/g, ' ');
  const [year, month, day] = slot.dateIso.split('-').map(Number);
  const numeric = /\b(\d{4})\s*([.-])\s*(\d{1,2})\s*\2\s*(\d{1,2})\b/.exec(text);
  if (numeric) {
    if (+numeric[1] !== year || +numeric[3] !== month || +numeric[4] !== day) return false;
  } else {
    const en = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\b(?:,?\s+(\d{4})\b)?/i.exec(text);
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    if (!en || (en[3] && +en[3] !== year) || months.indexOf(en[1].toLowerCase()) + 1 !== month || +en[2] !== day)
      return false;
  }
  const time = /(?:^|[^\d:])(?:(오전|오후|AM|PM)\s*)?(\d{1,2}):([0-5]\d)(?!\d)(?:\s*(AM|PM)\b)?/i.exec(text);
  if (!time || (time[1] && time[4])) return false;
  const period = time[1] || time[4];
  if (period && (+time[2] < 1 || +time[2] > 12)) return false;
  const hour = period ? +time[2] % 12 + (/오후|PM/i.test(period) ? 12 : 0) : +time[2];
  return hour === +slot.hour24 && time[3] === slot.minute;
}

export async function scanYouTube(page, job, expectedId) {
  const channelId = job.channel.channelId;
  const scheduled = row => /^(?:예약됨|예약|예정|Scheduled)(?:\s|$|[·,:])/i.test(row.status);
  // 쇼츠로 분류되기 전의 예약도 재실행 때 찾도록 두 탭을 독립적으로 조회한다.
  for (const tab of ['short', 'upload']) {
    const seen = new Set();
    await page.goto('https://studio.youtube.com/channel/' + channelId + '/videos/' + tab,
      { waitUntil: 'domcontentloaded', timeout: 60000 });
    const shortDeadline = Date.now() + 15000;
    const result = await waitFor(page, async () => {
      const list = await page.evaluate(youtubeDom, { action: 'rows', channelId });
      if (list?.empty === true) return { hasPost: false };
      if (expectedId) {
        if (list) {
          const row = list.items.find(item => item.videoId === expectedId);
          if (row && scheduled(row) && row.title && matchesYouTubeTitle(job, row, true))
            return validateVerification('youtube', { hasPost: true, videoId: expectedId });
        }
        if (tab === 'short') return Date.now() < shortDeadline ? null : { hasPost: false };
        if (list?.items.some(item => item.title && scheduled(item) && matchesYouTubeTitle(job, item)))
          throw new Error('YouTube 예약 영상 ID 불일치');
        return null;
      }
      if (!list || list.items.some(row => !row.title || !row.status)) return null;
      const key = JSON.stringify(list.items.map(row => [row.videoId, row.title]));
      if (seen.has(key)) return null;
      const matches = list.items.filter(row => scheduled(row) && matchesYouTubeTitle(job, row));
      if (matches.length > 1) throw new Error('YouTube 예약 제목 중복');
      if (matches.length) return validateVerification('youtube', { hasPost: true, videoId: matches[0].videoId });
      if (!list.hasNext) return { hasPost: false };
      seen.add(key);
      await page.evaluate(youtubeDom, { action: 'nextPage', channelId });
      return null;
    }, 'YouTube 예약 목록 ' + tab, 60000);
    if (result.hasPost) return result;
  }
  return { hasPost: false };
}

export async function bookYouTube(page, job) {
  const { channel, slot } = job;
  const read = (action, args) => page.evaluate(youtubeDom, { action, channelId: channel.channelId, ...args });
  const until = (action, args, timeout) => waitFor(page, () => read(action, args), 'YouTube ' + (args?.selector || action), timeout);
  async function switchChannel(handle) {
    await page.goto('https://www.youtube.com/channel_switcher?next=%2Faccount',
      { waitUntil: 'domcontentloaded', timeout: 60000 });
    await until('switch', { handle });
    await until('account', {}, 60000);
  }
  async function press(selector) {
    await until('click', { selector });
    await page.waitForTimeout(600);
  }
  async function replace(text, enter = false) {
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(text);
    if (enter) await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
  }
  let result, mainError;
  try {
    await switchChannel(channel.handle);
    const before = await scanYouTube(page, job);
    if (before.hasPost) {
      result = { ...before, existing: true };
      return result;
    }

    await page.goto('https://studio.youtube.com/channel/' + channel.channelId + '/videos/upload?d=ud',
      { waitUntil: 'domcontentloaded', timeout: 60000 });
    const pos = await until('choose');
    const [chooser] = await Promise.all([
      page.waitForFileChooser({ timeout: 15000 }),
      page.mouse.click(pos.x, pos.y),
    ]);
    await chooser.setFiles(job.video);
    const videoId = await until('videoId', {}, 120000);
    const texts = [job.title, job.caption];
    for (const [index, text] of texts.entries()) {
      await until('editor', { index });
      await replace(text);
    }
    const actual = await until('readEditors');
    if (texts.some((text, i) => actual[i].replace(/\r\n?/g, '\n') !== text))
      throw new Error('YouTube 제목 또는 설명 입력 불일치 ' + actual.map(s => [...s].length).join('/'));

    await press(job.madeForKids ? '[name="VIDEO_MADE_FOR_KIDS_MFK"]' : '[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]');
    await until('more');
    if (job.ai) await press('[name="VIDEO_HAS_ALTERED_CONTENT_YES"]');
    for (let step = 0; step < 4 && !await read('visibility'); step++) await press('#next-button');
    await until('visibility');
    await until('schedule');
    await press('#datepicker-trigger');
    await until('date');
    await replace(slot.ytDateStr, true);
    await until('time');
    await replace(slot.ytTimeStr, true);
    const snap = await until('snapshot');
    validateYouTubeSlot(slot, snap);
    await until('submit', { expected: snap }, 120000);
    await until('closed', {}, 120000);
    result = await scanYouTube(page, job, videoId);
    return result;
  } catch (error) {
    mainError = error;
    throw error;
  } finally {
    // 기존 예약을 찾거나 업로드 도중 실패해도 같은 프로필의 기본 채널로 돌아간다.
    let restored = false;
    try {
      await switchChannel(job.channel.restoreHandle);
      restored = true;
    } catch (restoreError) {
      const warning = '[채널 원복 실패(' + channel.restoreHandle + '): ' + restoreError.message +
        ' — ' + channel.handle + ' 상태 잔류 가능]';
      if (mainError) throw new Error(mainError.message + ' ' + warning, { cause: mainError });
      console.error(warning);
    }
    if (result) result.restored = restored;
  }
}

export function parseArgs(args) {
  const opts = { dirs: [], execute: false, json: false, opsRoot: DEFAULT_OPS };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--실행') opts.execute = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--플랫폼' || arg === '--ops') {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(arg + ' 값 누락');
      if (arg === '--플랫폼') opts.platform = value;
      else opts.opsRoot = path.resolve(value);
    } else if (arg.startsWith('-')) throw new Error('알 수 없는 인수 ' + arg);
    else opts.dirs.push(path.resolve(arg));
  }
  if (!opts.dirs.length || !['all', ...Object.keys(profiles)].includes(opts.platform))
    throw new Error('node tools/브라우저예약.mjs <편 폴더…> --플랫폼 facebook|tiktok|youtube|all [--실행] [--json] [--ops <경로>]');
  return opts;
}

function checkTaskSpace(output) {
  const text = stripVTControlCharacters(output);
  const start = text.indexOf(stopped);
  if (start < 0) return;
  // ego가 예외를 문자열로 돌려줄 때도 원래 오류와 채널 원복 경고를 함께 보존한다.
  const warning = text.indexOf('[채널 원복 실패(');
  if (warning < 0) throw new Error(stopped);
  const suffix = '상태 잔류 가능]';
  const end = text.indexOf(suffix, warning);
  const block = text.slice(Math.min(start, warning), end < 0 ? undefined : Math.max(end + suffix.length, start + stopped.length));
  throw new Error(block.replace(/\s*[\r\n]+\s*/g, ' ').trim());
}

export function egoRunner({ root, script }) {
  // cmd에는 고정 ASCII 이름만 건네고 사용자 경로와 본문은 스크립트 안에서만 사용한다.
  const name = randomUUID() + '.mjs';
  fs.writeFileSync(path.join(root, name), script, 'utf8');
  prepareEgoSync();
  const command = 'ego-browser nodejs < ' + name + ' 2>&1';
  const win = process.platform === 'win32';
  const result = spawnSync(win ? 'cmd.exe' : 'sh', win ? ['/d', '/c', command] : ['-c', command],
    { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  checkTaskSpace(output);
  if (result.status !== 0) throw new Error('ego-browser 오류 ' + output.slice(-1500));
  return output;
}

function jobScript(platform, space, staged, progress) {
  const open = space === null
    ? 'taskSpace(' + JSON.stringify('synk-book-' + platform + '-' + Date.now()) + ', { profileId: ' + JSON.stringify(profiles[platform]) + ' })'
    : 'taskSpace(' + space + ')';
  if (platform === 'youtube') {
    const helpers = [waitFor, validateVerification, validateYouTubeSlot, youtubeDom, matchesYouTubeTitle, scanYouTube, bookYouTube];
    return [
      ...helpers.map(helper => helper.toString()),
      'const task = await ' + open + ';',
      'const verified = await bookYouTube(task.page("p1"), ' + JSON.stringify(staged) + ');',
      'console.log("' + markers.youtube + '" + JSON.stringify({ ...verified, spaceId: task.spaceId }));',
    ].join('\n');
  }
  const facebook = platform === 'facebook';
  const fn = facebook ? bookFacebook : bookTikTok;
  const constants = facebook ? { controls, leaves, fbDate, fbPeriod, fbHour, fbMinute } : { controls, leaves, ttRoot };
  const helpers = [
    waitFor, markTarget, point, click, safePaste, rowMatcher, validateVerification,
    ...(facebook
      ? [chooseFile, searchFacebook, facebookOnly, assertFacebookRows, facebookDateGuard, facebookSlotDom, validateFacebookSlot, setFacebookSlot]
      : [scanTikTok, tikTokCoverDom, setTikTokCover, tikTokPre, setTikTokSlot, enableAi, dialogAction, classifyTikTokModal,
        handleTikTokModal, classifyTikTokChecks, waitForChecks, tikTokForm, checkTikTokForm, findTikTokForm, submitTikTok, validateTikTokSlot]),
    fn,
  ];
  return [
    'const { ' + Object.keys(constants).join(', ') + ' } = ' + JSON.stringify(constants) + ';',
    'const normalize = ' + normalize.toString() + ';',
    ...(facebook ? ['const metaUrl = ' + metaUrl.toString() + ';'] : []),
    ...helpers.map(helper => helper.toString()),
    'const task = await ' + open + ';',
    'const verified = await ' + (progress ? 'submitTikTok' : fn.name) + '(task.page("p1"), ' + JSON.stringify(staged) +
      (facebook ? '' : ', ' + (progress ? JSON.stringify(progress) : 'form => findTikTokForm(form, task.spaceId)')) + ');',
    'console.log("' + markers[platform] + '" + JSON.stringify({ ...verified, spaceId: task.spaceId }));',
  ].join('\n');
}

export function buildReceipt(job, staged, verified) {
  validateVerification(job.platform, verified);
  const row = {
    계정: job.account, 상태: '예약됨', 시각: job.time,
    지문: sha256(fs.readFileSync(staged.video)), 게시글지문: job.textSha,
    방법: 'ego', 기록시각: new Date().toISOString(),
    확인: (verified.existing ? '기존 항목 확인 ' : '예약 후 확인 ') + job.platform + ' 「' + job.keyword + '」',
  };
  // 취소하고 다시 건 편은 같은 줄을 이어 쓰므로, 적을 때마다 두 칸을 이번 결과로 채우거나 지운다(걸려 있다고 적힌 편은 skip이라 여기 오지 않는다).
  // 이미 걸려 있던 예약은 표지를 볼 수 없어 coverSkipped 없이 까닭만 남긴다. 예약을 누른 뒤 목록 확인에서 멈춰 다시 돌리면 이렇게 된다.
  // 표지빠짐.때는 아침 점검(tools/lib/게시표지점검.js)이 읽는다. 기록시각은 공개를 확인하는 회차가 새로 적어 쓸 수 없다.
  if (job.platform === 'facebook') {
    const why = verified.existing ? '이미 걸려 있던 예약이라 표지를 확인하지 못함' : verified.coverWhy;
    row.coverSkipped = verified.coverSkipped === true || undefined;
    row.표지빠짐 = why ? { 때: row.기록시각, 까닭: why } : undefined;
  }
  if (job.platform === 'youtube') {
    row.게시물ID = verified.videoId;
    row.주소 = 'https://youtube.com/shorts/' + verified.videoId;
    row.확인 += ' KST ' + job.slot.dateIso + ' ' + job.slot.hour24 + ':' + job.slot.minute +
      ' AI 표시 ' + (job.ai ? '켬' : '끔') + ' ' + job.channel.restoreHandle + ' 원복 ' + (verified.restored === true ? '완료' : '미확인');
  }
  if (job.platform === 'tiktok') {
    row.게시물ID = verified.postId;
    row.주소 = 'https://www.tiktok.com/@synk.mn/video/' + verified.postId;
  }
  return row;
}

const finishScript = space => 'const task = await taskSpace(' + space + ');\nawait task.finish({ keep: [] });';

async function executeJobs(jobs, opts, runner) {
  const root = path.join(os.tmpdir(), 'synk-browser-book-' + randomUUID());
  fs.mkdirSync(root);
  try {
    for (const platform of Object.keys(profiles)) {
      let space = null;
      const run = async (script, stage) => {
        const output = await runner({ platform, root, script, stage, space });
        checkTaskSpace(output);
        return output;
      };
      for (const [index, job] of jobs.entries()) {
        if (job.platform !== platform || job.skip) continue;
        const staged = stageEpisode(job, root, platform + '-' + index);
        const read = async progress => parseTagJson(
          await run(jobScript(platform, space, staged, progress), staged), markers[platform], { strict: true });
        let answer = await read();
        // 검사가 덜 끝났으면 같은 작업 공간을 다시 열어 이어 기다린다. 영상은 다시 올리지 않는다.
        for (let round = 0; platform === 'tiktok' && answer?.pending === true; round++) {
          const next = answer.resumeSpace ?? answer.spaceId;
          if (!Number.isSafeInteger(next) || next < 1 || (round && next !== space)) throw new Error('ego 작업 공간 번호 불일치');
          if (round >= 30) throw new Error('대기 시간 초과 TikTok 콘텐츠 검사');
          // 앞 실행이 남긴 공간으로 옮길 때는 이번에 목록을 보려고 연 공간을 닫는다.
          if (answer.resumeSpace != null && Number.isSafeInteger(answer.spaceId) && answer.spaceId !== next) await run(finishScript(answer.spaceId));
          space = next;
          answer = await read({ waited: answer.waited ?? 0, retries: answer.retries ?? 0 });
        }
        const result = validateVerification(platform, answer);
        if (result.spaceId != null) {
          if (!Number.isSafeInteger(result.spaceId) || result.spaceId < 1 || (space !== null && result.spaceId !== space))
            throw new Error('ego 작업 공간 번호 불일치');
          space = result.spaceId;
        }
        job.receipt = upsertReceipt(job.dir, buildReceipt(job, staged, result), opts);
        if (platform === 'youtube' && result.restored === false)
          throw new Error('YouTube 예약 확인 후 채널 원복 실패 ' + job.channel.restoreHandle);
      }
      // 중단, 검증 실패, 장부 쓰기 실패 때는 절대 여기까지 오지 않는다.
      if (space !== null) await run(finishScript(space));
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
}

export async function runCli(args, { runner = egoRunner } = {}) {
  const opts = parseArgs(args);
  const jobs = [];
  for (const dir of opts.dirs) {
    let bundle;
    let platforms = [opts.platform];
    try {
      bundle = bundles.load(dir);
      if (opts.platform === 'all') {
        const unknown = unknownAccounts(bundle);
        if (unknown.length) throw new Error('알 수 없는 계정 ' + [...new Set(unknown)].join(', '));
        platforms = Object.keys(profiles).filter(platform => bundle.prep.판.some(p => matchesPlate(p, platform)));
        if (!platforms.length) throw new Error('지원하는 플랫폼 판이 없습니다.');
      }
    } catch (err) {
      jobs.push({ dir, platform: opts.platform, errors: [err.message] });
      continue;
    }
    for (const platform of platforms) {
      try { jobs.push(inspectBundle(bundle, platform, opts)); }
      catch (err) { jobs.push({ dir, platform, errors: [err.message] }); }
    }
  }
  for (const job of jobs) {
    if (job.skip || !job.keyword) continue;
    const duplicate = jobs.some(other => {
      if (other === job || other.platform !== job.platform) return false;
      if (job.platform === 'youtube')
        return other.title && job.slot && other.slot && matchesYouTubeTitle(job, other);
      return other.caption?.toLowerCase().includes(job.keyword.toLowerCase());
    });
    if (duplicate) job.errors.push('편 사이 검색어 중복');
  }
  const report = { dryRun: !opts.execute, ok: jobs.every(j => j.skip || !j.errors.length), jobs };
  if (opts.execute && report.ok) {
    try { await executeJobs(jobs, opts, runner); }
    catch (err) { report.ok = false; report.error = err.message; }
  }
  for (const job of jobs) delete job.caption;
  return report;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const report = await runCli(args).catch(e => ({ ok: false, jobs: [], error: e.message }));
  if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    for (const job of report.jobs) {
      console.log(job.platform, job.dir, job.skip ? '이미 등록됨' : job.receipt ? '예약 확인' : job.errors.length ? '점검 실패' : '준비됨');
      console.log(JSON.stringify(job, null, 2));
    }
    if (report.error) console.error(report.error);
  }
  if (!report.ok) process.exitCode = 1;
}
