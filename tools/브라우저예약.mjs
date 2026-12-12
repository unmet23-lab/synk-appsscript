// node tools/브라우저예약.mjs <편 폴더…> --플랫폼 facebook|tiktok|all [--실행] [--json] [--ops <경로>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import bundles from './lib/게시묶음.js';

const DEFAULT_OPS = 'C:/Users/q1212/AppData/Local/synk/ops/SYNK-appsscript';
const profiles = { facebook: 'Profile 5', tiktok: 'Profile 8' };
const markers = { facebook: 'META_FB_VERIFY:', tiktok: 'TT_VERIFY:' };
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
  return {
    dateIso: [year, month, day].join('-'), koDayStr: dayNum + '일', ampm: +hour < 12 ? '오전' : '오후',
    hour12: String(+hour % 12 || 12).padStart(2, '0'), minute,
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

export function assertFacebookRows(count) {
  if (count !== 1) throw new Error('DATE_ROWS_COUNT=' + count + ' Facebook 단독 예약을 중단합니다.');
}

export function validateVerification(platform, result) {
  if (platform === 'facebook' && result?.count === 1 && result.facebook === true) return result;
  if (platform === 'tiktok' && result?.hasPost === true && typeof result.postId === 'string' && /^[1-9]\d*$/.test(result.postId)) return result;
  throw new Error(platform + ' 예약 목록 확인 실패 ' + JSON.stringify(result));
}

export function validateTikTokSlot(slot, pre) {
  if (pre.date !== slot.dateLabel || pre.time !== slot.hour24 + ':' + slot.minute || !pre.schedule ||
      (pre.zone && !/^(?:GMT|UTC)\+0?9(?::00)?$/i.test(pre.zone)))
    throw new Error('TT_PRE 예약 일시 불일치 ' + JSON.stringify(pre));
}

export function checkCaption(raw, platform) {
  const caption = normalize(raw);
  const keyword = extractKeyword(caption);
  const length = [...caption].length;
  const externalUrl = /(?:https?:\/\/|www\.|\b[\w-]+\.(?:com|org|net|im|mn|kr|io|me|link|ly)\b)/i.test(caption);
  const errors = [];
  if ([...keyword].length < 20 || !/[\p{L}\p{N}]/u.test(keyword)) errors.push('첫 줄 검색어가 20자 미만이거나 글자가 없습니다.');
  if (length > (platform === 'facebook' ? 2200 : 4000)) errors.push('캡션 길이 초과');
  if (platform === 'facebook' && externalUrl) errors.push('Facebook 캡션에 외부 URL이 있습니다.');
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

export function inspectEpisode(epDir, platform, { opsRoot = DEFAULT_OPS } = {}) {
  const bundle = bundles.load(epDir);
  const { prep, dir } = bundle;
  const plates = prep.판.filter(p => p.계정 === 'lab-' + platform || p.platform === platform);
  if (plates.length !== 1) throw new Error(platform + ' 대상 판 ' + plates.length + '개');
  const p = plates[0], account = p.계정 || p.account || 'lab-' + platform;
  if ((p.platform && p.platform !== platform) || (bundle.accounts[account] && account !== 'lab-' + platform))
    throw new Error('고정 프로필과 계정 불일치 ' + account);
  const errors = [];
  const time = p.시각 ?? p.time;
  let slot;
  try { slot = parseSlot(time); } catch (e) { errors.push(e.message); }
  const files = {
    video: bundles.resolve(bundle, p.원본 || p.파일 || p.video),
    cover: bundles.resolve(bundle, p.표지 || p.cover),
    cap: bundles.resolve(bundle, p.게시글 || p.caption),
  };
  for (const [key, file] of Object.entries(files)) {
    if (!file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) errors.push(key + ' 파일 없음 ' + file);
  }
  const raw = files.cap && fs.statSync(files.cap, { throwIfNoEntry: false })?.isFile() ? fs.readFileSync(files.cap, 'utf8') : '';
  const info = checkCaption(raw, platform);
  const receipts = receiptFiles(dir, opsRoot).map(file => ({
    file, states: readReceipt(file).data.판.filter(r => r?.계정 === account).map(r => r.상태),
  }));
  const skip = receipts.some(r => r.states.some(s => ['예약됨', '게시됨'].includes(s)));
  return { dir, platform, account, time, slot, files, ai: (p.AI표시 ?? prep.AI표시) === true, receipts, skip,
    ...info, errors: errors.concat(info.errors) };
}

export function stageEpisode(job, root, tag) {
  const dir = path.join(root, tag);
  fs.mkdirSync(dir);
  const video = slash(path.join(dir, 'video.mp4')), cover = slash(path.join(dir, 'cover.png')), cap = slash(path.join(dir, 'cap.txt'));
  fs.copyFileSync(job.files.video, video);
  fs.copyFileSync(job.files.cover, cover);
  fs.writeFileSync(cap, job.caption, 'utf8');
  return { video, cover, cap, caption: job.caption, keyword: job.keyword, slot: job.slot, ai: job.ai };
}

// 모든 브라우저 조작은 ego-browser의 p1에서 한다. 실패한 조작은 자동 재시도하지 않는다.
async function waitFor(page, read, what, timeout = 30000) {
  const end = Date.now() + timeout;
  do {
    const result = await read();
    if (result) return result;
    await page.waitForTimeout(400);
  } while (Date.now() < end);
  throw new Error('대기 시간 초과 ' + what);
}

const controls = 'button,[role=button],[role=tab],a,label,[role=radio],[role=option]';
const leaves = 'div,span,label,[role=radio],button,[role=button]';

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
  last = false, distinctFromPrevious = false, leafOnly = false, delay = 450, allowDomClick = false, timeout,
} = {}) {
  // Schedule 선택지와 같은 글자를 쓰는 최종 제출 단추와 그 래퍼는 보조 조작에서 제외한다.
  const post = allowDomClick ? '[data-e2e="post_video_button"]' : null;
  const labels = Array.isArray(label) ? label : [label];
  const query = { selector, label, labels, last, post, distinctFromPrevious, leafOnly };
  await waitFor(page, () => page.evaluate(({ selector, label, labels, last, post, distinctFromPrevious, leafOnly }) => {
    const isLeaf = e => e.children.length <= 2 && e.getBoundingClientRect().width > 20;
    let candidates = [...document.querySelectorAll(selector)].filter(e => e.getClientRects().length &&
      !e.disabled && e.getAttribute('aria-disabled') !== 'true' &&
      (!label || labels.includes((e.innerText || '').trim()) || labels.includes(e.getAttribute('aria-label'))) &&
      (!leafOnly || isLeaf(e)) &&
      (!post || (!e.closest(post) && !e.querySelector(post))));
    const previous = document.querySelector('[data-synk-book-target]');
    if (distinctFromPrevious) {
      // 탭과 그 안의 span이 동시에 잡혀도 파일 선택 버튼이 생긴 것으로 세지 않는다.
      const control = e => e.closest('button,[role=button],[role=tab],label') || e;
      const byControl = new Map(candidates.map(e => [control(e), e]));
      candidates = [...byControl.keys()].filter(e => {
        const box = e.getBoundingClientRect();
        return box.width && box.height && !e.disabled && e.getAttribute('aria-disabled') !== 'true' &&
          e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
      });
      if (candidates.length < 2) return false;
      // 탭이 다시 렌더링되어 표시가 사라지면 역할과 처음 누른 문구로 다시 찾는다.
      const marked = previous && control(previous);
      const tab = candidates.includes(marked) ? marked :
        candidates.find(e => e.getAttribute('role') === 'tab') ||
        candidates.find(e => e.innerText.trim() === labels[0] || e.getAttribute('aria-label') === labels[0]);
      if (!tab) return false;
      const box = tab.getBoundingClientRect();
      candidates = candidates.filter(e => {
        if (e === tab || tab.contains(e) || e.contains(tab)) return false;
        const rect = e.getBoundingClientRect();
        return rect.x + rect.width / 2 !== box.x + box.width / 2 ||
          rect.y + rect.height / 2 !== box.y + box.height / 2;
      });
      // 같은 버튼의 자식은 하나로 세되, 큰 래퍼 대신 필터를 통과한 자식을 누른다.
      if (leafOnly) candidates = candidates.map(e => isLeaf(e) ? e : byControl.get(e));
    }
    const el = last ? candidates.at(-1) : candidates[0];
    if (!el) return false;
    previous?.removeAttribute('data-synk-book-target');
    el.setAttribute('data-synk-book-target', '');
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    return true;
  }, query), label || selector, timeout);
  await page.waitForTimeout(delay);
  const locate = retry => page.evaluate(({ selector, label, labels, post, leafOnly, allowDomClick, retry }) => {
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
    if (!hit || !allowDomClick) throw new Error(blocked);
    el.click();
    return { domClicked: true };
  }, { ...query, allowDomClick, retry });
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
  if (!pos.domClicked) await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(opts?.afterClick ?? 500);
}

async function chooseFile(page, label, file, selector = controls, opts = {}) {
  // 파일 선택 창은 실제 마우스 클릭으로만 연다.
  const pos = await point(page, selector, label, { ...opts, last: true, allowDomClick: false });
  const [chooser] = await Promise.all([
    page.waitForFileChooser({ timeout: 15000 }),
    page.mouse.click(pos.x, pos.y),
  ]);
  await chooser.setFiles(file);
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
  const period = await page.evaluate(s => document.querySelector(s)?.value, fbPeriod);
  if (period !== slot.ampm) {
    if (!['오전', '오후'].includes(period)) throw new Error('오전/오후 칸을 확인하지 못했습니다.');
    const target = await markTarget(page, fbPeriod, 'period');
    await page.click(target);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Tab');
  }
  await input(fbHour, slot.hour12);
  await input(fbMinute, slot.minute);
  const pos = await point(page, 'button,[role=button]', '예약', { last: true });
  // 스크롤이 끝난 뒤 제출 직전에 행 수와 일시를 다시 확인한다.
  const count = await page.evaluate(({ selectors, expected }) => {
    const rows = document.querySelectorAll(selectors[0]).length;
    if (rows !== 1) return rows;
    const values = selectors.map(s => document.querySelector(s)?.value);
    if (values.some((value, i) => value !== expected[i]))
      throw new Error('Facebook 예약 일시 불일치 ' + values.join(' '));
    const button = document.querySelector('[data-synk-book-target]');
    if (!button || button.innerText.trim() !== '예약' || button.disabled || button.getAttribute('aria-disabled') === 'true')
      throw new Error('Facebook 예약 단추 변경');
    return rows;
  }, { selectors: [fbDate, fbPeriod, fbHour, fbMinute], expected: [slot.dateIso, slot.ampm, slot.hour12, slot.minute] });
  assertFacebookRows(count);
  await page.mouse.click(pos.x, pos.y);
}

export async function bookFacebook(page, job) {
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
  await click(page, leaves, '이미지 업로드', { leafOnly: true, allowDomClick: true, timeout: 60000, afterClick: 1500 });
  await chooseFile(page, ['이미지 업로드', '사진 업로드'], job.cover, leaves, {
    leafOnly: true, distinctFromPrevious: true, timeout: 60000,
  });
  await safePaste(page, '[contenteditable=true][role=textbox]', job.caption);
  await click(page, controls, '다음');
  await click(page, controls, '다음');
  await click(page, controls, '예약');
  await setFacebookSlot(page, job.slot);
  await waitFor(page, () => page.evaluate(() => /릴스 예약됨|예약되었습니다|예약됐습니다/.test(document.body.innerText)), '릴스 예약 완료', 90000);
  return validateVerification('facebook', await searchFacebook(page, job));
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
    return {
      date: field(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/, 'date'),
      time: field(/^\d\d:\d\d$/, 'time'),
      zone: body.match(/(?:GMT|UTC)[+-]\d{1,2}(?::\d\d)?/i)?.[0], schedule,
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

async function waitForChecks(page) {
  let checking = false;
  await waitFor(page, async () => {
    const text = await page.evaluate(() => document.body.innerText);
    if (/Checking in progress/i.test(text)) checking = true;
    else if (checking || (text.match(/No issues found/gi) || []).length >= 2) return true;
    return false;
  }, 'TikTok 콘텐츠 검사', 65000);
}

export async function bookTikTok(page, job) {
  const before = await scanTikTok(page, job);
  if (before.hasPost) return { ...validateVerification('tiktok', before), existing: true };
  await page.goto(ttRoot + 'upload?from=webapp&lang=en', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('input[type=file]', { state: 'attached', timeout: 40000 });
  await page.setInputFiles('input[type=file]', [job.video]);
  await waitFor(page, () => page.evaluate(() => /Uploaded/i.test(document.body.innerText)), 'TikTok 영상 업로드', 120000);
  await safePaste(page, 'div.public-DraftEditor-content', job.caption);
  await click(page, leaves, 'Edit cover');
  await click(page, leaves, 'Upload cover');
  const cover = await markTarget(page, '[role=dialog] input[type=file],.TUXModal input[type=file]', 'cover', { attached: true });
  await page.setInputFiles(cover, [job.cover]);
  await click(page, controls, 'Save');
  await waitFor(page, () => page.evaluate(() => {
    const dialogs = document.querySelectorAll('[role=dialog],.TUXModal');
    return ![...dialogs].some(el => el.getClientRects().length);
  }), '표지 창 닫힘', 15000);
  await page.waitForTimeout(500);
  await setTikTokSlot(page, job.slot);
  await click(page, leaves, 'Show more', { allowDomClick: true });
  if (job.ai) await enableAi(page);
  await waitForChecks(page);
  const pos = await point(page, '[data-e2e="post_video_button"]', 'Schedule', { delay: 500 });
  const pre = await tikTokPre(page);
  console.log('TT_PRE:' + JSON.stringify(pre));
  validateTikTokSlot(job.slot, pre);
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
  if (!opts.dirs.length || !['all', 'facebook', 'tiktok'].includes(opts.platform))
    throw new Error('node tools/브라우저예약.mjs <편 폴더…> --플랫폼 facebook|tiktok|all [--실행] [--json] [--ops <경로>]');
  return opts;
}

export function egoRunner({ root, script }) {
  // cmd에는 고정 ASCII 이름만 건네고 사용자 경로와 본문은 스크립트 안에서만 사용한다.
  const name = randomUUID() + '.mjs';
  fs.writeFileSync(path.join(root, name), script, 'utf8');
  const command = 'ego-browser nodejs < ' + name + ' 2>&1';
  const win = process.platform === 'win32';
  const result = spawnSync(win ? 'cmd.exe' : 'sh', win ? ['/d', '/c', command] : ['-c', command],
    { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  if (output.includes(stopped)) throw new Error(stopped);
  if (result.status !== 0) throw new Error('ego-browser 오류 ' + output.slice(-1500));
  return output;
}

function jobScript(platform, space, staged) {
  const open = space === null
    ? 'taskSpace(' + JSON.stringify('synk-book-' + platform + '-' + Date.now()) + ', { profileId: ' + JSON.stringify(profiles[platform]) + ' })'
    : 'taskSpace(' + space + ')';
  const facebook = platform === 'facebook';
  const fn = facebook ? bookFacebook : bookTikTok;
  const constants = facebook ? { controls, leaves, fbDate, fbPeriod, fbHour, fbMinute } : { controls, leaves, ttRoot };
  const helpers = [
    waitFor, markTarget, point, click, safePaste, rowMatcher, validateVerification,
    ...(facebook
      ? [chooseFile, searchFacebook, facebookOnly, assertFacebookRows, facebookDateGuard, setFacebookSlot]
      : [scanTikTok, tikTokPre, setTikTokSlot, enableAi, dialogAction, classifyTikTokModal,
        handleTikTokModal, waitForChecks, validateTikTokSlot]),
    fn,
  ];
  return [
    'const { ' + Object.keys(constants).join(', ') + ' } = ' + JSON.stringify(constants) + ';',
    'const normalize = ' + normalize.toString() + ';',
    ...(facebook ? ['const metaUrl = ' + metaUrl.toString() + ';'] : []),
    ...helpers.map(helper => helper.toString()),
    'const task = await ' + open + ';',
    'const verified = await ' + fn.name + '(task.page("p1"), ' + JSON.stringify(staged) + ');',
    'console.log("' + markers[platform] + '" + JSON.stringify({ ...verified, spaceId: task.spaceId }));',
  ].join('\n');
}

export function buildReceipt(job, staged, verified) {
  validateVerification(job.platform, verified);
  const row = {
    계정: job.account, 상태: '예약됨', 시각: job.time,
    지문: sha256(fs.readFileSync(staged.video)), 게시글지문: sha256(fs.readFileSync(staged.cap)),
    방법: 'ego', 기록시각: new Date().toISOString(),
    확인: (verified.existing ? '기존 항목 확인 ' : '예약 후 확인 ') + job.platform + ' 「' + job.keyword + '」',
  };
  if (job.platform === 'tiktok') {
    row.게시물ID = verified.postId;
    row.주소 = 'https://www.tiktok.com/@synk.mn/video/' + verified.postId;
  }
  return row;
}

async function executeJobs(jobs, opts, runner) {
  const root = path.join(os.tmpdir(), 'synk-browser-book-' + randomUUID());
  fs.mkdirSync(root);
  try {
    for (const platform of Object.keys(profiles)) {
      let space = null;
      const run = async (script, stage) => {
        const output = await runner({ platform, root, script, stage, space });
        if (output.includes(stopped)) throw new Error(stopped);
        return output;
      };
      for (const [index, job] of jobs.entries()) {
        if (job.platform !== platform || job.skip) continue;
        const staged = stageEpisode(job, root, platform + '-' + index);
        const output = await run(jobScript(platform, space, staged), staged);
        const result = validateVerification(platform, parseTagJson(output, markers[platform], { strict: true }));
        if (result.spaceId != null) {
          if (!Number.isSafeInteger(result.spaceId) || result.spaceId < 1 || (space !== null && result.spaceId !== space))
            throw new Error('ego 작업 공간 번호 불일치');
          space = result.spaceId;
        }
        job.receipt = upsertReceipt(job.dir, buildReceipt(job, staged, result), opts);
      }
      // 중단, 검증 실패, 장부 쓰기 실패 때는 절대 여기까지 오지 않는다.
      if (space !== null) await run('const task = await taskSpace(' + space + ');\nawait task.finish({ keep: [] });');
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
}

export async function runCli(args, { runner = egoRunner } = {}) {
  const opts = parseArgs(args);
  const platforms = opts.platform === 'all' ? Object.keys(profiles) : [opts.platform];
  const jobs = [];
  for (const platform of platforms) {
    for (const dir of opts.dirs) {
      try { jobs.push(inspectEpisode(dir, platform, opts)); }
      catch (err) { jobs.push({ dir, platform, errors: [err.message] }); }
    }
  }
  for (const job of jobs) {
    if (!job.skip && job.keyword && jobs.some(other => other !== job && other.platform === job.platform &&
      other.caption?.toLowerCase().includes(job.keyword.toLowerCase()))) job.errors.push('편 사이 검색어 중복');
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
