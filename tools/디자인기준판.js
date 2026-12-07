#!/usr/bin/env node
'use strict';
/**
 * 주 1회 디자인 기준판 — tools/수집/디자인참고.js가 사흘마다 모은 참고(<보관함>/<YYYY-MM-DD>/판.json · 실측.json · shots/)와
 * 직전 주 우리 최종본을 한 판에 놓고, 참고마다 「가져올 것 하나」와 「가져오지 말 것」을 적어 시선 순서와 모바일 가독성을 점검한다.
 *
 *   node tools/디자인기준판.js --브랜드 <synkbrief|yuhobuilds|pulse|shift> [--보관함 <폴더>] [--밖 <출력폴더>]
 *        [--참고 <이미지> ...] [--우리본 <이미지> ...] [--날짜 YYYY-MM-DD] [--dreamina] [--드라이런] [--장부 <파일>] [--json]
 *
 * 무료(기본, 0크레딧): 실제 이미지가 2장 이상이면 ffmpeg 타일 합성(실패하면 카드 판으로 폴백), 모자라면 Playwright 크롬 +
 * 심은 OFL SUIT Variable로 1920×1080 카드 판. JPG · MD · JSON은 .stage-<pid>에서 다 만든 뒤 한 번에 옮긴다.
 * --dreamina(선택): 브랜드당 7일에 1장 · 9크레딧 상한. 표준 장부(~/Documents/SYNK-보관함/디자인수집/기준판_장부.json)는
 * --보관함을 바꿔도 그대로이고, 배타 잠금 안에서 상한을 보고 pending 예약을 먼저 적은 뒤에야 시드림그림.py를 부른다.
 * 성공하면 ok, 실패 · 시간 초과면 failed_after_spend로 남겨 같은 주 재실행을 막는다. --장부는 표준 장부에 더해 함께 검사 · 기록한다.
 * 장부가 깨져 있으면 .broken-<시각>으로 떠 두고 종료 코드 2로 멈춘다(빈 장부로 다시 시작하지 않는다).
 * 결과는 Git 밖(기본 ~/Documents/SYNK-보관함/디자인수집/기준판/<날짜>)에 둔다. JSON · MD · 지시문 · 카드 판에는 개인 절대 경로를 쓰지 않는다.
 *
 * 종료 코드: 0 성공 · 1 실패 · 2 인자 오류 · 주간 상한 차단 · 장부 손상 · 장부 잠금
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BRANDS = ['synkbrief', 'yuhobuilds', 'pulse', 'shift'];
const DEFAULT_ARCHIVE = path.join(os.homedir(), 'Documents', 'SYNK-보관함', '디자인수집');
/** 표준 장부 — --보관함과 무관하게 고정이다. */
const DEFAULT_LEDGER_PATH = path.join(DEFAULT_ARCHIVE, '기준판_장부.json');
const SCHEMA = 'synk-design-board/v1';
const DREAMINA_MAX_IMAGES = 1;
const DREAMINA_MAX_CREDITS = 9;
/** 같은 주 재실행을 막는 상태. 상태가 없는 옛 기록은 ok로 본다. */
const BLOCKING_STATUSES = ['ok', 'pending', 'failed_after_spend'];
const DAY_MS = 24 * 3600 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE_RE = /\.(jpe?g|png|webp)$/i;
const BRAND_LABEL = { synkbrief: 'SYNK BRIEF', yuhobuilds: 'YUHO BUILDS', pulse: 'PULSE', shift: 'SYNK SHIFT' };

const seoulDate = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const clean = (v, n = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; }
}

function sleepMs(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

/** Windows에서 백신 · 색인이 잠깐 쥔 파일 때문에 rename이 실패하면 짧게 다시 해 본다. */
function renameWithRetry(from, to, { tries = 6, waitMs = 60 } = {}) {
  for (let i = 0; ; i += 1) {
    try { fs.renameSync(from, to); return; } catch (e) {
      if (i + 1 >= tries || !['EPERM', 'EBUSY', 'EACCES', 'EEXIST'].includes(e.code)) throw e;
      sleepMs(waitMs * (i + 1));
    }
  }
}

function atomicWrite(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  try {
    fs.writeFileSync(tmp, content);
    renameWithRetry(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 이미 없음 */ }
    throw e;
  }
}

/** 개인 절대 경로를 지운다(평문 문자열에 쓴다 — 직렬화된 JSON이 아니라 객체 칸마다 먼저 적용한다). */
function scrubPaths(text) {
  let t = String(text);
  const home = os.homedir();
  for (const h of new Set([home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\')])) if (h && h.length > 3) t = t.split(h).join('~');
  return t
    .replace(/[A-Za-z]:(?:\\\\|\\|\/)Users(?:\\\\|\\|\/)[^\\/\s"'`|)]+/gi, '~')
    .replace(/\/home\/[^/\s"'`|)]+/g, '~')
    .replace(/\/Users\/[^/\s"'`|)]+/g, '~')
    // 홈 밖의 임의 드라이브 경로(D:\개인작업\원본.png 등)는 통째로 [PATH]. 앞 글자가 낱말이면(https:// 등) 드라이브가 아니다.
    // 끝에 붙은 문장부호(, . ; : ) ] 」 등)와 확장자 바로 뒤 조사(원본.png의 · 에)는 경로가 아니라 문장 것이라 남긴다.
    // 공백이 든 중간 폴더(D:\영상 작업\고객A\원본.png)까지 가리고, 끝에 붙은 문장부호·조사만 남긴다.
    .replace(DRIVE_SPACED_BS_RE, (m) => `[PATH]${DRIVE_PATH_TAIL_RE.exec(m)[0]}`)
    .replace(DRIVE_SPACED_FS_RE, (m) => `[PATH]${DRIVE_PATH_TAIL_RE.exec(m)[0]}`)
    .replace(DRIVE_PATH_RE, (m) => `[PATH]${DRIVE_PATH_TAIL_RE.exec(m)[0]}`);
}
const DRIVE_PATH_TAIL_RE = /(?:(?<=\.[A-Za-z0-9]{1,6})[가-힣]{1,4})?[,.;:!?)\]}」』`]*$/u;
const DRIVE_SPACED_BS_RE = /(?<![A-Za-z0-9+.-])[A-Za-z]:\\(?:[^\\/"'<>|\r\n,;·:~]+\\)+[^\\/"'<>|\r\n,;·:~\s]+/g;
const DRIVE_SPACED_FS_RE = /(?<![A-Za-z0-9+.-])[A-Za-z]:\/(?:[^\\/"'<>|\r\n,;·:~]+\/)+[^\\/"'<>|\r\n,;·:~\s]+/g;
const DRIVE_PATH_RE = /(?<![A-Za-z0-9+.-])[A-Za-z]:[\\/][^\s"'<>|]+/g;

/** 객체 · 배열 안의 모든 문자열에 scrubPaths를 먼저 적용한다. skip에 든 열쇠(내부용 절대 경로)는 건너뛴다. */
function scrubDeep(value, skip = new Set()) {
  if (typeof value === 'string') return scrubPaths(value);
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, skip));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = skip.has(k) ? v : scrubDeep(v, skip);
    return out;
  }
  return value;
}
const 내부경로칸 = new Set(['image']);

/* ── 참고 모으기 ─────────────────────────────────────────── */

const factOf = (row, label) => clean((Array.isArray(row?.facts) ? row.facts : []).find((f) => f && f.label === label)?.value || '', 300);
const shotKey = (id) => String(id || '').replace(/[^a-z0-9-]+/gi, '-').slice(0, 70);

/* 소개글 낱말로 고르는 항목별 초안(사람 검토 전 초안이라 needsReview를 단다). */
const TRAIT_HINTS = [
  [/minimal|quiet|calm|clean|simple/i, '여백을 넉넉히 두고 한 화면의 요소 수를 줄이는 절제', '옅은 회색 작은 글로 정보가 묻혀 휴대폰에서 안 읽히는 것'],
  [/bold|loud|big|statement|legacy/i, '굵고 큰 제목 한 줄로 시선을 한 번에 모으는 방식', '큰 글이 여러 개라 첫 시선이 갈라지는 것'],
  [/playful|interaction|interactive|animat|motion/i, '누르거나 넘길 때 반응이 바로 보이는 작은 움직임 한 가지', '읽기 전에 기다리게 만드는 긴 등장 연출'],
  [/texture|analog|vhs|grain|retro|film/i, '바탕에 아주 옅게 까는 질감으로 평평함을 덜어내는 것', '글자 위까지 덮는 잡음과 질감'],
  [/immersive|3d|webgl|cinematic/i, '첫 화면 한 장면으로 분위기를 바로 전하는 큰 그림', '무거운 3D 연출로 휴대폰에서 첫 화면이 늦게 뜨는 것'],
  [/portfolio|grid|gallery|catalog/i, '같은 크기 카드로 가지런히 놓은 격자 배열', '카드마다 크기와 정렬이 달라 훑어보기 어려운 배치'],
  [/brand|identity|strategy/i, '로고 · 색 · 서체를 한 벌로 묶어 반복하는 일관성', '소개 문구가 길어 첫 줄 핵심이 아래로 밀리는 것'],
  [/community|event|bootcamp|conference|festival/i, '날짜 · 장소 · 신청처럼 행동에 필요한 정보를 한 덩어리로 묶는 것', '행사 분위기 사진만 크고 신청 단추가 작은 배치'],
];

function defaultTakeaway(item) {
  const m = item.measured || {};
  const 제목 = m.제목 || null;
  const trait = TRAIT_HINTS.find(([re]) => re.test(`${item.intro || ''} ${item.title || ''}`));
  let adopt;
  if (제목 && 제목.크기) adopt = `제목 ${제목.크기}px${제목.굵기 ? ` · 굵기 ${제목.굵기}` : ''}처럼 첫 줄 하나만 크게 두는 크기 위계를 우리 9:16 표지 첫 줄에 맞춰 본다`;
  else if (trait) adopt = `「${item.title}」에서 가져올 점: ${trait[1]}. 우리 표지 한 곳에만 적용해 본다`;
  else adopt = `「${item.title}」 첫 화면에서 눈이 가장 먼저 닿는 요소 하나(가장 큰 글 또는 그림)만 골라, 우리 표지의 첫 시선 자리와 비교한다`;
  const avoid = trait
    ? `가져오지 않을 점: ${trait[2]}. 휴대폰 한 손 화면에서 글이 먼저 읽혀야 한다`
    : `「${item.title}」의 장식 연출(움직임 · 질감 · 얇고 작은 글자)은 그대로 옮기지 않는다. 휴대폰 한 손 화면에서 글이 먼저 읽혀야 한다`;
  return { adopt, avoid };
}

function listDateDirs(archiveDir, { date, days }) {
  let names = [];
  try { names = fs.readdirSync(archiveDir, { withFileTypes: true }).filter((d) => d.isDirectory() && DATE_RE.test(d.name)).map((d) => d.name); } catch { return []; }
  const end = Date.parse(`${date}T00:00:00Z`);
  const start = end - days * DAY_MS;
  return names.filter((n) => { const t = Date.parse(`${n}T00:00:00Z`); return t <= end && t > start; }).sort().reverse();
}

/** 항목의 글 칸(제목 · 소개 · 가져올 것 · 버릴 것 · 실측 …)에서 개인 경로를 지운다. 내부용 image 절대 경로만 남긴다. */
function scrubItem(item) {
  const out = scrubDeep(item, 내부경로칸);
  Object.assign(item, out);
  return item;
}

/**
 * 최근 days일 수집 폴더에서 참고 항목을 모은다(최신 폴더부터). 직접 넘긴 refImages가 앞에 선다.
 * 반환 항목: { id, title, source, url, date, image(절대 경로|null), imageRef(보관함 기준 상대), measured, adopt, avoid, needsReview }
 * image를 뺀 모든 글 칸은 이미 개인 경로가 지워져 있다.
 */
function collectRecentReferences({ archiveDir = DEFAULT_ARCHIVE, days = 14, limit = 6, refImages = [], date = seoulDate() } = {}) {
  const out = [];
  const seen = new Set();
  for (const img of refImages) {
    const abs = path.resolve(img);
    if (!fs.existsSync(abs)) throw new Error(`--참고 이미지가 없다: ${path.basename(img)}`);
    const title = path.basename(abs).replace(/\.[^.]+$/, '');
    const item = { id: `ref:${title}`, title, source: '직접 넘긴 참고', url: '', date, image: abs, imageRef: path.basename(abs), measured: null, needsReview: true };
    Object.assign(item, defaultTakeaway(item));
    out.push(scrubItem(item));
    seen.add(item.id);
  }
  const pool = [];
  for (const d of listDateDirs(archiveDir, { date, days })) {
    const dir = path.join(archiveDir, d);
    const rows = readJson(path.join(dir, '판.json'));
    const measured = readJson(path.join(dir, '실측.json'));
    const measures = new Map((Array.isArray(measured) ? measured : []).filter((m) => m && typeof m === 'object' && m.id).map((m) => [m.id, m]));
    let shots = [];
    try { shots = fs.readdirSync(path.join(dir, 'shots')).filter((n) => IMAGE_RE.test(n)).sort(); } catch { /* 없음 */ }
    const usedShots = new Set();
    const imageFor = (id) => {
      const m = measures.get(id);
      const cands = [];
      if (m && m.캡처) cands.push(path.join(dir, 'shots', path.basename(String(m.캡처).replace(/\\/g, '/'))));
      for (const n of shots) if (n.replace(/\.[^.]+$/, '') === shotKey(id)) cands.push(path.join(dir, 'shots', n));
      const hit = cands.find((p) => fs.existsSync(p));
      if (hit) usedShots.add(path.basename(hit));
      return hit || null;
    };
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row || !row.id || seen.has(row.id)) continue;
      seen.add(row.id);
      const m = measures.get(row.id) || null;
      const image = imageFor(row.id);
      const item = {
        id: clean(row.id, 120), title: clean(row.title || row.id, 120), source: clean(row.source, 80), url: clean(row.url, 300), date: d,
        intro: factOf(row, '소개'), image, imageRef: image ? `${d}/shots/${path.basename(image)}` : null,
        measured: m && !m.오류 ? { 제목: m.제목 || null, 본문: m.본문 || null, 바탕: m.바탕 || null } : null,
      };
      const how = clean(row.take?.how, 300);
      const risk = clean(row.take?.risk, 300);
      const def = defaultTakeaway(item);
      item.adopt = how || def.adopt;
      item.avoid = risk || def.avoid;
      item.needsReview = !(how && risk);
      pool.push(scrubItem(item));
    }
    for (const n of shots) {
      if (usedShots.has(n)) continue;
      const id = `shot:${d}/${n.replace(/\.[^.]+$/, '')}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const item = { id, title: n.replace(/\.[^.]+$/, ''), source: '수집 캡처', url: '', date: d, image: path.join(dir, 'shots', n), imageRef: `${d}/shots/${n}`, measured: null, needsReview: true };
      Object.assign(item, defaultTakeaway(item));
      pool.push(scrubItem(item));
    }
  }
  // 사람이 쓴 가져올 것이 있는 항목 → 이미지가 있는 항목 → 나머지(같은 묶음 안에서는 최신 폴더부터)
  const rank = (x) => (x.needsReview ? 0 : 2) + (x.image ? 1 : 0);
  pool.sort((a, b) => rank(b) - rank(a) || b.date.localeCompare(a.date));
  for (const x of pool) { if (out.length >= limit) break; out.push(x); }
  return out.slice(0, Math.max(limit, refImages.length));
}

/** 가져올 것 · 버릴 것이 빈 항목을 잡는다. 검사 전에 항목의 글 칸에서 개인 경로를 먼저 지운다. */
function validateTakeaways(items) {
  const problems = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (it && typeof it === 'object') scrubItem(it);
    const missing = ['adopt', 'avoid'].filter((k) => typeof it?.[k] !== 'string' || !it[k].trim());
    if (missing.length) problems.push({ id: it?.id || '(이름 없음)', missing });
  }
  return { ok: problems.length === 0 && Array.isArray(items) && items.length > 0, problems };
}

/* ── 비교판 만들기 ───────────────────────────────────────── */

function ffmpegPath() {
  const exe = process.env.FFMPEG_PATH || 'ffmpeg';
  const r = spawnSync(exe, ['-version'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? exe : null;
}

function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

/**
 * ffmpeg 타일 합성(0크레딧). tiles: [{ file, ours }] — 우리본은 앰버 테두리로 표시한다.
 * 입력 · 출력 경로의 %는 이미지 순번 패턴으로 읽히지 않게 -pattern_type none · -update 1로 막는다.
 */
function composeFreeTileBoard({ tiles, outJpg, width = 1920 }) {
  const exe = ffmpegPath();
  if (!exe) throw new Error('ffmpeg를 찾지 못했다');
  const n = tiles.length;
  if (n < 2) throw new Error('타일 합성은 이미지 2장 이상이 필요하다');
  const cols = n <= 4 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const tw = Math.floor(width / cols / 2) * 2;
  const th = Math.floor((tw * 3) / 4 / 2) * 2;
  const args = ['-y', '-loglevel', 'error'];
  for (const t of tiles) args.push('-f', 'image2', '-pattern_type', 'none', '-i', t.file);
  const chains = tiles.map((t, i) => {
    const border = t.ours ? `,drawbox=x=0:y=0:w=iw:h=ih:color=0xF59E0B:t=10` : `,drawbox=x=0:y=0:w=iw:h=ih:color=0x243047:t=2`;
    return `[${i}:v]scale=${tw - 24}:${th - 24}:force_original_aspect_ratio=decrease,pad=${tw}:${th}:(ow-iw)/2:(oh-ih)/2:color=0x0B0F17,setsar=1,format=yuvj420p${border}[t${i}]`;
  });
  const layout = tiles.map((_, i) => `${(i % cols) * tw}_${Math.floor(i / cols) * th}`).join('|');
  const filter = `${chains.join(';')};${tiles.map((_, i) => `[t${i}]`).join('')}xstack=inputs=${n}:layout=${layout}:fill=0x0B0F17,format=yuvj420p[out]`;
  const tmp = `${outJpg}.tmp-${process.pid}.jpg`;
  args.push('-filter_complex', filter, '-map', '[out]', '-frames:v', '1', '-q:v', '3', '-f', 'image2', '-update', '1', tmp);
  const r = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 120000 });
  if (r.status !== 0 || !fs.existsSync(tmp)) { try { fs.rmSync(tmp, { force: true }); } catch { /* 없음 */ } throw new Error(`ffmpeg 합성 실패: ${(r.stderr || '').trim().split('\n').pop() || r.status}`); }
  try {
    renameWithRetry(tmp, outJpg);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 없음 */ }
    throw e;
  }
  return { method: 'ffmpeg-tile', width: cols * tw, height: rows * th, tiles: n, cols, rows };
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 낱말 중간에서 끊지 않고 마지막 공백에서 자른 뒤 「…」를 붙인다. */
function truncateWords(text, n) {
  const t = String(text ?? '').trim();
  if ([...t].length <= n) return t;
  const head = [...t].slice(0, n).join('');
  const sp = head.search(/\s\S*$/);
  const cutAt = sp >= Math.floor(n * 0.5) ? head.slice(0, sp) : head;
  return `${cutAt.replace(/[\s,;:·\-–—]+$/u, '')}…`;
}

function imageDataUri(file) {
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

/** 카드 미리보기에 싣는 가져올 것 · 버릴 것 최대 글자 수(전문은 JSON · MD에 그대로 둔다). */
const CARD_TEXT_MAX = 110;

/**
 * 카드 판 배치. 줄 수(rows)에 따라 캡처 높이 · 글 크기 · 최대 줄 수를 정해, 카드 안 글이 줄 중간에서 잘리지 않고
 * 정해진 줄 수에서 「…」로 끝나게 한다(1920×1080, 머리 · 여백을 뺀 카드 높이 어림 기준).
 */
function cardLayout(n) {
  const cols = n <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(n / cols));
  if (rows === 1) return { cols, rows, shot: 220, font: 17, lines: 6, introLines: 3, gap: 10 };
  return { cols, rows, shot: cols === 3 ? 84 : 96, font: 15, lines: 3, introLines: 2, gap: 8 };
}

function boardHtml({ brand, date, refs, ours }) {
  const 폰트 = require('./lib/브랜드폰트.js');
  const 글 = (s) => esc(scrubPaths(s ?? ''));
  const 짧게 = (s) => 글(truncateWords(clean(scrubPaths(s ?? ''), 2000), CARD_TEXT_MAX));
  const measure = (m) => {
    if (!m || !m.제목) return '';
    const t = m.제목;
    return `<div class="m">제목 ${글(t.글꼴 || '')} ${글(t.크기 || '')}px${t.굵기 ? ` · ${글(t.굵기)}` : ''}</div>`;
  };
  const cards = refs.map((r, i) => `
    <article class="card">
      <div class="top"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="src">${글(r.source || '')}</span>${r.needsReview ? '<span class="rv">검토 필요</span>' : ''}</div>
      ${r.image ? `<div class="shot" style="background-image:url('${imageDataUri(r.image)}')"></div>` : ''}
      <h3>${글(r.title)}</h3>
      ${r.intro && !r.image ? `<p class="intro">${글(truncateWords(r.intro, 120))}</p>` : ''}
      ${measure(r.measured)}
      <b class="lab ok">가져올 것</b><p class="ok">${짧게(r.adopt)}</p>
      <b class="lab no2">버릴 것</b><p class="no2">${짧게(r.avoid)}</p>
    </article>`).join('');
  const oursHtml = ours.length
    ? ours.map((o) => `<div class="ours-img" style="background-image:url('${imageDataUri(o)}')"></div>`).join('')
    : '<div class="ours-empty">우리 최신본을 --우리본 으로 넘기면 여기 나란히 놓입니다</div>';
  const L = cardLayout(refs.length);
  const cols = L.cols;
  const clamp = (n) => `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${n};overflow:hidden;flex-shrink:0`;
  return `<!doctype html><html><head><meta charset="utf-8">${폰트.블록()}<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{width:1920px;height:1080px;background:#0B0F17;color:#F8FAFC;font-family:'SUIT Variable','SUIT',sans-serif;padding:48px 56px;display:flex;flex-direction:column;gap:28px;overflow:hidden}
  header{display:flex;align-items:flex-end;justify-content:space-between;border-bottom:3px solid #243047;padding-bottom:20px}
  header .eb{display:inline-block;font-size:20px;font-weight:700;letter-spacing:2px;color:#93C5FD;background:rgba(59,130,246,.14);border:2px solid rgba(59,130,246,.6);border-radius:999px;padding:6px 18px;margin-bottom:14px}
  header h1{font-size:52px;font-weight:800;letter-spacing:-1px}
  header .meta{text-align:right;color:#94A3B8;font-size:22px;font-weight:600;line-height:1.5}
  header .meta b{color:#F59E0B}
  main{flex:1;display:grid;grid-template-columns:1fr 420px;gap:28px;min-height:0}
  .grid{display:grid;grid-template-columns:repeat(${cols},1fr);gap:20px;min-height:0}
  .card{background:#141B29;border:2px solid #243047;border-radius:24px;padding:20px 22px;display:flex;flex-direction:column;gap:${L.gap}px;min-height:0;overflow:hidden}
  .top{display:flex;gap:10px;align-items:center;font-size:16px;font-weight:700;color:#94A3B8;white-space:nowrap;flex-shrink:0;min-width:0}
  .top .src{overflow:hidden;text-overflow:ellipsis;min-width:0}
  .top .no{color:#0B0F17;background:#3B82F6;border-radius:8px;padding:2px 8px;font-weight:900}
  .top .rv{margin-left:auto;color:#FCD34D;border:1px solid rgba(245,158,11,.6);border-radius:999px;padding:1px 10px}
  .shot{height:${L.shot}px;flex-shrink:0;border-radius:12px;background-size:cover;background-position:top center;border:1px solid #243047}
  h3{font-size:26px;line-height:1.2;font-weight:800;letter-spacing:-.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0}
  .intro{font-size:${L.font - 1}px;color:#94A3B8;line-height:1.4;${clamp(L.introLines)}}
  .m{font-size:15px;color:#93C5FD;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0}
  p.ok,p.no2{font-size:${L.font}px;line-height:1.4;font-weight:500;color:#E2E8F0;${clamp(L.lines)}}
  b.lab{display:block;font-size:14px;line-height:1.2;font-weight:800;letter-spacing:1px;margin-bottom:-${Math.max(0, L.gap - 2)}px;flex-shrink:0}
  b.lab.ok{color:#10B981} b.lab.no2{color:#F43F5E}
  aside{background:#141B29;border:3px solid #F59E0B;border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:16px;min-height:0}
  aside h2{font-size:28px;font-weight:800;color:#FCD34D}
  .ours-img{flex:1;border-radius:16px;background-size:contain;background-repeat:no-repeat;background-position:center;background-color:#0B0F17;min-height:0}
  .ours-empty{flex:1;border:2px dashed #243047;border-radius:16px;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;color:#94A3B8;font-size:22px;line-height:1.5}
  .check{font-size:18px;color:#CBD5E1;line-height:1.6;font-weight:600}
  .check li{list-style:none} .check li::before{content:'□ ';color:#F59E0B}
  </style></head><body>
  <header><div><span class="eb">주간 디자인 기준판</span><h1>이번 주 참고 ${refs.length}개 vs 우리 최신본</h1></div>
  <div class="meta">${esc(BRAND_LABEL[brand] || brand)} · ${esc(date)}<br><b>0크레딧</b> 무료 기준판</div></header>
  <main><section class="grid">${cards}</section>
  <aside><h2>우리 최신본</h2>${oursHtml}
  <ul class="check"><li>첫 시선이 제목 한 줄에 먼저 닿는가</li><li>휴대폰 폭에서 본문이 한 번에 읽히는가</li><li>가져올 것 하나만 이번 주에 적용했는가</li></ul></aside></main>
  </body></html>`;
}

/** Playwright 카드 기준판(0크레딧). 수집 폴더에 캡처가 모자라거나 ffmpeg 합성이 실패할 때 쓴다. */
async function composeCardBoard({ brand, date, refs, ours, outJpg, width = 1920, height = 1080 }) {
  const { launchChromium } = require('./lib/인포그래픽SVG틀.js');
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.route(/^https?:/, (route) => route.abort());
    await page.setContent(boardHtml({ brand, date, refs, ours }), { waitUntil: 'load' });
    await page.evaluate(async () => {
      try { await document.fonts.load("800 40px 'SUIT Variable'", '가A1'); } catch { /* 기본 글꼴 */ }
      await document.fonts.ready;
    });
    const buf = await page.screenshot({ type: 'jpeg', quality: 88, clip: { x: 0, y: 0, width, height } });
    atomicWrite(outJpg, buf);
    return { method: 'playwright-card', width, height, tiles: refs.length + ours.length };
  } finally {
    await browser.close();
  }
}

/* ── Dreamina 장부: 손상 시 멈춤 · 배타 잠금 · 쓰기 전 예약 ─────────── */

function ledgerError(code, message, extra = {}) {
  const e = new Error(message);
  e.code = code;
  Object.assign(e, extra);
  return e;
}

/**
 * 장부를 읽는다. 파일이 없으면 빈 장부, 있는데 읽지 못하거나 깨졌으면 원본을 <장부>.broken-<시각>으로 떠 두고
 * CORRUPT_LEDGER를 던진다(빈 장부로 다시 시작하면 주간 상한이 풀리기 때문이다).
 */
function loadLedger(ledgerPath) {
  let raw;
  try { raw = fs.readFileSync(ledgerPath, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { version: 1, runs: [] };
    throw ledgerError('CORRUPT_LEDGER', `Dreamina 장부를 읽지 못했다(${e.code || e.message}) — 손으로 확인하기 전에는 유료 실행을 멈춘다`);
  }
  let doc = null;
  try { doc = JSON.parse(raw.replace(/^﻿/, '')); } catch { doc = null; }
  let why = '';
  if (doc && typeof doc === 'object' && !Array.isArray(doc) && Array.isArray(doc.runs)) {
    const bad = doc.runs.map((r, i) => [i, ledgerRowProblem(r)]).find(([, p]) => p);
    if (!bad) return doc;
    why = ` · ${bad[0] + 1}번째 줄 ${bad[1]}`;
  }
  const backup = `${ledgerPath}.broken-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try { fs.copyFileSync(ledgerPath, backup); } catch { /* 떠 두기 실패해도 멈춤은 그대로 */ }
  throw ledgerError('CORRUPT_LEDGER', `Dreamina 장부가 깨졌다(${path.basename(ledgerPath)}${why}) — ${path.basename(backup)}로 떠 두었다. 고치기 전에는 유료 실행을 멈춘다`, { backup });
}

/** 장부에 들어갈 수 있는 상태. cancelled는 크레딧을 쓰기 전에 푼 예약, 상태가 없는 옛 줄은 ok로 본다. */
const LEDGER_STATUSES = ['pending', 'ok', 'failed_after_spend', 'cancelled'];

/**
 * 장부 한 줄을 엄격히 본다. 이상한 줄을 조용히 건너뛰면(특히 at이 깨진 pending) 주간 상한이 풀리므로,
 * 하나라도 어긋나면 장부 전체를 손상으로 본다. 문제가 없으면 ''.
 */
function ledgerRowProblem(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return '객체가 아님';
  if (typeof r.brand !== 'string' || !r.brand.trim()) return 'brand 없음';
  if (typeof r.at !== 'string' || !Number.isFinite(Date.parse(r.at))) return `at 날짜를 못 읽음(${JSON.stringify(r.at)})`;
  if (r.status !== undefined && !LEDGER_STATUSES.includes(r.status)) return `모르는 status(${JSON.stringify(r.status)})`;
  return '';
}

function writeLedger(ledgerPath, ledger) {
  atomicWrite(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`);
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** 잠금을 이보다 오래 쥔 실행은 없다(잠금 안에서는 검사 · 예약 · 정산 · 파일 옮기기만 한다). 더 묵은 잠금은 회수한다. */
const LOCK_STALE_MS = 30000;

/**
 * 잠금 파일을 만든다. 내용(PID · 시각 · 토큰)을 임시 파일에 먼저 다 쓴 뒤 하드 링크로 세우므로(있으면 EEXIST),
 * 다른 실행이 「막 만들어져 아직 빈」 잠금을 볼 일이 없다. 하드 링크를 못 쓰는 파일 시스템이면 wx로 만든다.
 */
function createLockFile(lock, body) {
  const tmp = `${lock}.new-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, body);
  try {
    fs.linkSync(tmp, lock);
  } catch (e) {
    if (e.code === 'EEXIST') throw e;
    if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EINVAL'].includes(e.code)) throw e;
    const fd = fs.openSync(lock, 'wx');
    try { fs.writeSync(fd, body); } finally { fs.closeSync(fd); }
  } finally {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 이미 없음 */ }
  }
}

/** 잠금 상태를 읽는다. 그사이 풀렸으면 null. */
function readLock(lock) {
  try {
    const raw = fs.readFileSync(lock, 'utf8');
    const ageMs = Date.now() - fs.statSync(lock).mtimeMs;
    const pid = Number(raw.split('\n')[0]);
    return { raw, ageMs, pid: Number.isInteger(pid) && pid > 0 ? pid : 0 };
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * 스테일 잠금을 원자적으로 회수한다. 전용 회수 잠금(<lock>.reclaim)을 단 한 실행만 잡은 뒤,
 * 본 잠금을 다시 읽어 여전히 스테일이고 방금 본 내용과 같을 때만 지운다.
 * 살아 있는 남의 새 잠금은 단 1ms도 옮기거나 건드리지 않아 32코어 동시 실행에서도 겹치지 않는다.
 */
function reclaimStaleLock(lock, seenRaw, staleMs = LOCK_STALE_MS) {
  const guard = `${lock}.reclaim`;
  let fd = null;
  try {
    fd = fs.openSync(guard, 'wx');
    fs.writeSync(fd, `${process.pid}\n`);
    fs.closeSync(fd);
  } catch (e) {
    if (e.code === 'EEXIST') {
      // 회수 잠금 자체가 죽은 PID거나 오래 묵었으면 정리만 시도하고 다음 회전에 맡긴다
      try {
        const g = readLock(guard);
        if (g && (!g.pid || !pidAlive(g.pid) || g.ageMs > staleMs)) fs.rmSync(guard, { force: true });
      } catch { /* 이미 풀림 */ }
      return false;
    }
    if (['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) return false;
    throw e;
  }
  try {
    const cur = readLock(lock);
    if (!cur) return false;
    const stillStale = !cur.pid || !pidAlive(cur.pid) || cur.ageMs > staleMs;
    if (!stillStale || cur.raw !== seenRaw) return false;
    try { fs.rmSync(lock, { force: true }); return true; } catch { return false; }
  } finally {
    try { fs.rmSync(guard, { force: true }); } catch { /* 이미 없음 */ }
  }
}

/**
 * 파일 배타 잠금. 잠금 파일의 PID가 죽었거나, 비어 있거나(PID를 못 읽음), LOCK_STALE_MS보다 묵었으면 원자적으로 회수하고,
 * 살아 있으면 짧게 다시 해 본 뒤 code 오류를 던진다. 풀 때는 내 토큰인 잠금만 지운다. fn은 동기 함수다.
 */
function withFileLock(lock, fn, { timeoutMs = 8000, retryMs = 50, staleMs = LOCK_STALE_MS, code = 'LEDGER_LOCKED', label = 'Dreamina 장부' } = {}) {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  const token = crypto.randomBytes(8).toString('hex');
  const body = `${process.pid}\n${new Date().toISOString()}\n${token}\n`;
  for (;;) {
    try {
      createLockFile(lock, body);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const st = readLock(lock);
      if (!st) continue; // 그사이 풀렸다
      const stale = !st.pid || !pidAlive(st.pid) || st.ageMs > staleMs;
      if (stale) { reclaimStaleLock(lock, st.raw, staleMs); continue; }
      if (Date.now() >= deadline) throw ledgerError(code, `${label}을 다른 실행(PID ${st.pid || '?'})이 쥐고 있다`);
      sleepMs(retryMs);
    }
  }
  try {
    return fn();
  } finally {
    const st = (() => { try { return readLock(lock); } catch { return null; } })();
    if (st && st.raw.includes(token)) { try { fs.rmSync(lock, { force: true }); } catch { /* 이미 없음 */ } }
  }
}

/** 장부 배타 잠금(<장부>.lock). 못 얻으면 LEDGER_LOCKED. */
function withLedgerLock(ledgerPath, fn, options = {}) {
  return withFileLock(`${ledgerPath}.lock`, fn, { ...options, code: 'LEDGER_LOCKED', label: 'Dreamina 장부' });
}

const 막는기록 = (r) => BLOCKING_STATUSES.includes(r.status || 'ok');

function checkWeeklyDreaminaCap({ ledgerPath, brand, now = new Date(), windowDays = 7 }) {
  const t = now instanceof Date ? now.getTime() : Date.parse(now);
  const windowMs = windowDays * DAY_MS;
  const runs = loadLedger(ledgerPath).runs
    .filter((r) => r && r.brand === brand && 막는기록(r) && Number.isFinite(Date.parse(r.at)))
    .filter((r) => { const at = Date.parse(r.at); return at > t - windowMs && at <= t + windowMs; })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (runs.length) {
    const last = runs[0];
    return {
      allowed: false,
      reason: 'weekly_brand_cap',
      brand,
      lastRunAt: last.at,
      lastStatus: last.status || 'ok',
      nextAllowedAt: new Date(Date.parse(last.at) + windowMs).toISOString(),
      creditsUsedThisWeek: runs.reduce((s, r) => s + (Number(r.credits) || 0), 0),
    };
  }
  return { allowed: true, brand, maxImages: DREAMINA_MAX_IMAGES, maxCredits: DREAMINA_MAX_CREDITS };
}

/** 잠금 안에서 상한을 보고, 통과하면 잠금을 풀기 전에 pending 예약 줄을 먼저 적는다. */
function reserveDreaminaRun({ ledgerPath, brand, date = '', now = new Date(), lockOptions } = {}) {
  return withLedgerLock(ledgerPath, () => {
    const cap = checkWeeklyDreaminaCap({ ledgerPath, brand, now });
    if (!cap.allowed) return { reserved: false, cap };
    const ledger = loadLedger(ledgerPath);
    const at = (now instanceof Date ? now : new Date(now)).toISOString();
    const entry = { id: `dr-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`, brand, at, date, credits: DREAMINA_MAX_CREDITS, images: DREAMINA_MAX_IMAGES, status: 'pending' };
    ledger.runs.push(entry);
    writeLedger(ledgerPath, ledger);
    return { reserved: true, entry, cap };
  }, lockOptions);
}

/** 예약 줄의 상태를 바꾼다(ok · failed_after_spend · cancelled). cancelled는 크레딧을 쓰기 전에 멈춘 경우에만 쓴다. */
function settleDreaminaRun({ ledgerPath, id, status, output = '', lockOptions } = {}) {
  if (!['ok', 'failed_after_spend', 'cancelled'].includes(status)) throw new Error(`모르는 정산 상태: ${status}`);
  return withLedgerLock(ledgerPath, () => {
    const ledger = loadLedger(ledgerPath);
    const row = ledger.runs.find((r) => r && r.id === id);
    if (!row) throw ledgerError('RESERVATION_MISSING', `장부에 예약 ${id}가 없다`);
    row.status = status;
    row.settledAt = new Date().toISOString();
    if (output) row.output = path.basename(String(output));
    writeLedger(ledgerPath, ledger);
    return row;
  }, lockOptions);
}

/**
 * 여러 장부(표준 + --장부)에 차례로 예약하고 run()을 부른 뒤 정산한다.
 * run은 { status, verified? } 를 돌려주는 함수다(status 0만 성공, null은 시간 초과).
 * verified가 false면(예: 종료 코드는 0인데 그림이 0장) status가 0이어도 failed_after_spend로 정산한다.
 * run은 예약이 모든 장부에 확정된 뒤에만 불린다 — 지시문 파일도 run 안에서 써야 탈락한 실행이 덮어쓰지 못한다.
 * 반환: { ok, blocked?, cap?, entries, result }
 */
function runDreaminaWithReservation({ ledgerPaths, brand, date = '', now = new Date(), run, output = '', lockOptions }) {
  const paths = [...new Set(ledgerPaths.map((p) => path.resolve(p)))];
  const entries = [];
  for (const p of paths) {
    let r;
    try { r = reserveDreaminaRun({ ledgerPath: p, brand, date, now, lockOptions }); } catch (e) {
      for (const done of entries) settleDreaminaRun({ ledgerPath: done.ledgerPath, id: done.id, status: 'cancelled', lockOptions });
      throw e;
    }
    if (!r.reserved) {
      for (const done of entries) settleDreaminaRun({ ledgerPath: done.ledgerPath, id: done.id, status: 'cancelled', lockOptions });
      return { ok: false, blocked: true, cap: r.cap, entries: [] };
    }
    entries.push({ ledgerPath: p, id: r.entry.id });
  }
  let result;
  try { result = run(); } catch (e) { result = { status: null, error: e }; }
  const status = result && result.status === 0 && result.verified !== false ? 'ok' : 'failed_after_spend';
  for (const done of entries) settleDreaminaRun({ ledgerPath: done.ledgerPath, id: done.id, status, output, lockOptions });
  return { ok: status === 'ok', status, entries, result };
}

/** 옛 호출용: 바로 ok 기록을 남긴다(잠금 안에서). */
function recordDreaminaUsage({ ledgerPath, brand, at = new Date(), credits = DREAMINA_MAX_CREDITS, images = DREAMINA_MAX_IMAGES, date = '', output = '', status = 'ok' }) {
  if (images > DREAMINA_MAX_IMAGES || credits > DREAMINA_MAX_CREDITS) throw new Error(`Dreamina 상한 초과 기록 거부: ${images}장 · ${credits}크레딧`);
  return withLedgerLock(ledgerPath, () => {
    const ledger = loadLedger(ledgerPath);
    ledger.runs.push({ id: `dr-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`, brand, at: (at instanceof Date ? at : new Date(at)).toISOString(), credits, images, date, status, output: path.basename(String(output || '')) });
    writeLedger(ledgerPath, ledger);
    return ledger;
  });
}

function dreaminaPrompt({ brand, date, refs }) {
  return scrubPaths([
    `${BRAND_LABEL[brand] || brand} 주간 디자인 기준판 무드 보드 한 장, 16:9 가로.`,
    '어두운 옵시디언 바탕(#0B0F17) 위에 둥근 카드 여러 장을 격자로 놓고, 코발트 블루와 앰버 골드를 강조색으로 쓴다.',
    '글자는 넣지 않는다. 로고, 실존 브랜드, 사람 얼굴은 넣지 않는다.',
    `이번 주(${date}) 참고에서 가져올 분위기:`,
    ...refs.slice(0, 6).map((r, i) => `${i + 1}. ${clean(scrubPaths(r.adopt || ''), 140)}`),
    '',
  ].join('\n'));
}

/* ── 문서 ────────────────────────────────────────────────── */

function weeklyAction(refs) {
  const pick = refs.find((r) => !r.needsReview) || refs[0];
  return pick ? `이번 주 우리 최종본에 「${clean(pick.title, 60)}」에서 가져올 것 하나만 적용하고, 휴대폰 폭에서 첫 줄이 3초 안에 읽히는지 다시 본다` : '참고가 없어 이번 주 적용 액션이 없다';
}

function modeLine(mode, creditsUsed, dreamina) {
  if (mode === 'dreamina-dry-run') return `- 방식: Dreamina 드라이런 · 쓴 크레딧 0`;
  if (mode === 'dreamina' && dreamina && dreamina.status === 'failed_after_spend') return `- 방식: Dreamina 실패(크레딧 ${DREAMINA_MAX_CREDITS}이 빠졌을 수 있어 이번 주 재실행 막음) · 확인된 쓴 크레딧 ${creditsUsed}`;
  if (mode === 'dreamina') return `- 방식: Dreamina 1장 추가 · 쓴 크레딧 ${creditsUsed}`;
  return `- 방식: 무료 · 쓴 크레딧 ${creditsUsed}`;
}

function boardMarkdown({ brand, date, refs, ours, board, mode, creditsUsed, action, dreamina = null }) {
  const cell = (s) => clean(scrubPaths(s ?? ''), 220).replace(/\|/g, '/');
  const lines = [
    `# ${BRAND_LABEL[brand] || brand} 주간 디자인 기준판 (${date})`,
    '',
    `- 기준판 그림: \`${board.file}\` (${board.method === 'ffmpeg-tile' ? 'ffmpeg 타일 합성' : '카드 기준판'}, ${board.width}×${board.height})`,
    modeLine(mode, creditsUsed, dreamina),
    ...(dreamina && dreamina.images && dreamina.images.length ? [`- Dreamina 그림: ${dreamina.images.map((n) => `\`${n}\``).join(', ')}`] : []),
    ...(dreamina && dreamina.prompt ? [`- Dreamina 지시문: \`${dreamina.prompt}\``] : []),
    `- 우리 최신본: ${ours.length ? ours.map((o) => `\`${o.name}\``).join(', ') : '없음(--우리본으로 넘기면 나란히 놓인다)'}`,
    '',
    '## 30초 체크표',
    '',
    '| # | 참고 | 가져올 것 | 버릴 것 | 검토 |',
    '|---|---|---|---|---|',
    ...refs.map((r, i) => `| ${i + 1} | ${cell(r.title)}${r.source ? ` (${cell(r.source)})` : ''} | ${cell(r.adopt)} | ${cell(r.avoid)} | ${r.needsReview ? '초안, 확인 필요' : '확인됨'} |`),
    '',
    '## 이번 주 적용 액션 1개',
    '',
    `- [ ] ${action}`,
    '',
    '## 모바일 가독성 점검',
    '',
    '- [ ] 첫 시선이 제목 한 줄에 먼저 닿는다',
    '- [ ] 1080 폭 휴대폰 화면에서 본문이 확대 없이 읽힌다',
    '- [ ] 네이버 클립 9:16 안전영역(위 220 · 아래 1560 · 오른쪽 950) 안에 핵심 글이 있다',
    '',
  ];
  return scrubPaths(lines.join('\n'));
}

/* ── 실행 ────────────────────────────────────────────────── */

/**
 * 여러 파일을 한 덩어리로 옮긴다. pairs: [[스테이징, 대상], ...].
 * 1) 이미 있는 대상은 <대상>.bak-<pid>로 떠 두고 2) 스테이징을 차례로 옮긴다.
 * 중간에 실패하면 이미 옮긴 대상을 지우고 모든 .bak-<pid>를 되돌린 뒤 오류를 다시 던진다. 다 되면 .bak-<pid>를 지운다.
 */
function commitAtomicGroup(pairs, { rename = renameWithRetry } = {}) {
  const tag = `.bak-${process.pid}`;
  const backups = [];
  const moved = [];
  try {
    for (const [, to] of pairs) {
      if (!fs.existsSync(to)) continue;
      rename(to, `${to}${tag}`);
      backups.push(to);
    }
    for (const [from, to] of pairs) {
      rename(from, to);
      moved.push(to);
    }
  } catch (e) {
    for (const to of moved) { try { fs.rmSync(to, { force: true }); } catch { /* 이미 없음 */ } }
    for (const to of backups) { try { renameWithRetry(`${to}${tag}`, to); } catch { /* 되돌리기 실패 — .bak이 남아 손으로 복구할 수 있다 */ } }
    throw e;
  }
  for (const to of backups) { try { fs.rmSync(`${to}${tag}`, { force: true }); } catch { /* 이미 없음 */ } }
  return { moved, backedUp: backups.length };
}

/**
 * 기준판 묶음(JPG · MD · JSON)을 <밖>/.stage-<pid>에 만든다. 반환 객체의 writeDocs()로 문서를 (다시) 쓰고 commit()으로 한 번에 옮긴다.
 * commit 전에 실패하면 discard()가 단계 폴더를 지운다.
 */
async function prepareBoard({ brand, archiveDir = DEFAULT_ARCHIVE, outDir, refImages = [], oursImages = [], date = seoulDate(), days = 14, limit = 6 }) {
  if (!BRANDS.includes(brand)) throw new Error(`--브랜드는 ${BRANDS.join(' · ')} 중 하나`);
  if (!DATE_RE.test(date)) throw new Error(`--날짜는 YYYY-MM-DD: ${date}`);
  const out = outDir || path.join(archiveDir, '기준판', date);
  const ours = oursImages.map((p) => path.resolve(p));
  for (const o of ours) if (!fs.existsSync(o)) throw new Error(`--우리본 이미지가 없다: ${path.basename(o)}`);
  const refs = collectRecentReferences({ archiveDir, days, limit, refImages, date });
  if (!refs.length) throw new Error(`최근 ${days}일 수집 참고가 없다(보관함 ${scrubPaths(archiveDir)})`);
  const check = validateTakeaways(refs);
  if (!check.ok) throw new Error(`가져올 것 · 버릴 것이 빈 참고: ${check.problems.map((p) => `${p.id}(${p.missing.join(', ')})`).join(', ')}`);

  const stage = path.join(out, `.stage-${process.pid}`);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  const base = `기준판_${brand}_${date}`;
  const names = { jpg: `${base}.jpg`, md: `${base}.md`, json: `${base}.json` };
  const staged = { jpg: path.join(stage, names.jpg), md: path.join(stage, names.md), json: path.join(stage, names.json) };
  const discard = () => { try { fs.rmSync(stage, { recursive: true, force: true }); } catch { /* 이미 없음 */ } };
  try {
    const tiles = [...refs.filter((r) => r.image).slice(0, 6).map((r) => ({ file: r.image, ours: false })), ...ours.map((file) => ({ file, ours: true }))];
    let board = null;
    let fallbackReason = null;
    if (tiles.length >= 2 && ffmpegPath()) {
      try { board = composeFreeTileBoard({ tiles, outJpg: staged.jpg }); } catch (e) { fallbackReason = scrubPaths(e.message); }
    }
    if (!board) board = await composeCardBoard({ brand, date, refs, ours, outJpg: staged.jpg });
    if (fallbackReason) board.fallbackFrom = { method: 'ffmpeg-tile', reason: fallbackReason.slice(0, 200) };
    board.file = names.jpg;
    const boardSha256 = sha256(fs.readFileSync(staged.jpg));
    const action = weeklyAction(refs);
    const oursInfo = ours.map((o) => ({ name: path.basename(o), sha256: sha256(fs.readFileSync(o)) }));
    const state = { doc: null };
    const writeDocs = ({ mode = 'free', creditsUsed = 0, dreamina = null } = {}) => {
      const doc = scrubDeep({
        schema: SCHEMA,
        brand,
        date,
        mode,
        creditsUsed,
        generatedAt: new Date().toISOString(),
        board: { file: board.file, method: board.method, width: board.width, height: board.height, tiles: board.tiles, ...(board.fallbackFrom ? { fallbackFrom: board.fallbackFrom } : {}) },
        boardSha256,
        references: refs.map((r) => ({ id: r.id, title: r.title, source: r.source, url: r.url, date: r.date, image: r.imageRef || null, adopt: r.adopt, avoid: r.avoid, needsReview: r.needsReview })),
        ours: oursInfo,
        action,
        ...(dreamina ? { dreamina } : {}),
      });
      atomicWrite(staged.json, `${JSON.stringify(doc, null, 2)}\n`);
      atomicWrite(staged.md, boardMarkdown({ brand, date, refs, ours: oursInfo, board, mode, creditsUsed, action, dreamina }));
      state.doc = doc;
      return doc;
    };
    const commit = ({ rename } = {}) => {
      if (!state.doc) writeDocs();
      // 같은 (브랜드, 날짜) 묶음을 동시에 커밋하지 않게 잠그고, 그림 → 문서 → JSON을 한 덩어리로 옮긴다.
      // 중간에 실패하면 앞서 옮긴 것을 지우고 옛 묶음을 되살려 JPG · MD · JSON 해시가 어긋나지 않게 한다.
      withFileLock(path.join(out, `.board-${brand}-${date}.lock`), () => {
        commitAtomicGroup(['jpg', 'md', 'json'].map((k) => [staged[k], path.join(out, names[k])]), { rename });
      }, { code: 'BOARD_LOCKED', label: '기준판 묶음', timeoutMs: 15000 });
      discard();
      return { outDir: out, jpg: path.join(out, names.jpg), jsonPath: path.join(out, names.json), mdPath: path.join(out, names.md), doc: state.doc, refs };
    };
    return { outDir: out, stage, staged, names, board, boardSha256, refs, writeDocs, commit, discard };
  } catch (e) {
    discard();
    throw e;
  }
}

async function buildBoard(opts) {
  const p = await prepareBoard(opts);
  try {
    p.writeDocs({ mode: opts.mode || 'free', creditsUsed: opts.creditsUsed || 0 });
    return p.commit();
  } catch (e) {
    p.discard();
    throw e;
  }
}

function parseArgs(argv) {
  const o = { 참고: [], 우리본: [], dreamina: false, 드라이런: false, json: false };
  const multi = new Set(['--참고', '--우리본']);
  const single = new Set(['--브랜드', '--보관함', '--밖', '--날짜', '--장부']);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dreamina') o.dreamina = true;
    else if (a === '--드라이런') o.드라이런 = true;
    else if (a === '--json') o.json = true;
    else if (multi.has(a)) {
      const key = a.slice(2);
      let n = 0;
      while (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) { o[key].push(argv[++i]); n += 1; }
      if (!n) throw new Error(`${a} 뒤에 이미지가 필요하다`);
    } else if (single.has(a)) {
      if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new Error(`${a} 뒤에 값이 필요하다`);
      o[a.slice(2)] = argv[++i];
    } else throw new Error(`모르는 인자: ${a}`);
  }
  if (!o.브랜드 || !BRANDS.includes(o.브랜드)) throw new Error(`--브랜드는 ${BRANDS.join(' · ')} 중 하나`);
  if (o.날짜 && !DATE_RE.test(o.날짜)) throw new Error(`--날짜는 YYYY-MM-DD: ${o.날짜}`);
  return o;
}

/** 실행 전용 폴더에서 비어 있지 않은 그림 파일(.png · .jpg · .webp) 이름들. 폴더가 이 실행 전용이라 모두 새 파일이다. */
function newImagesIn(dir) {
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile() && IMAGE_RE.test(d.name)).map((d) => d.name); } catch { return []; }
  return names.filter((n) => { try { return fs.statSync(path.join(dir, n)).size > 0; } catch { return false; } }).sort();
}

function spawnSeedream({ brand, date, promptFile, outDir }) {
  const py = process.env.PYTHON || 'python';
  return spawnSync(py, ['-I', '-X', 'utf8', path.join(ROOT, 'tools', '시드림그림.py'), `기준판_${brand}_${date}`, promptFile,
    '--밖', outDir, '--장수', String(DREAMINA_MAX_IMAGES), '--상한', String(DREAMINA_MAX_CREDITS), '--해상도', '1K', '--비율', '16:9'], { cwd: ROOT, stdio: 'inherit', timeout: 20 * 60 * 1000 });
}

async function main(argv = process.argv.slice(2), { runSeedream = spawnSeedream } = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) { console.error(e.message); return 2; }
  const archiveDir = o.보관함 ? path.resolve(o.보관함) : DEFAULT_ARCHIVE;
  const date = o.날짜 || seoulDate();
  const outDir = o.밖 ? path.resolve(o.밖) : path.join(archiveDir, '기준판', date);
  const standard = DEFAULT_LEDGER_PATH;
  const ledgerPaths = [standard, ...(o.장부 && path.resolve(o.장부) !== standard ? [path.resolve(o.장부)] : [])];
  const paid = o.dreamina && !o.드라이런;

  if (o.dreamina) {
    if (paid && ledgerPaths.length > 1) console.error(`주의: --장부(${path.basename(o.장부)})는 표준 장부를 대신하지 않는다. 표준 장부와 함께 검사하고 기록한다.`);
    // 읽기만 하는 사전 검사(깨진 장부 · 상한이면 아무것도 만들지 않고 멈춘다). 드라이런도 같은 판정을 미리 보여 준다.
    for (const p of ledgerPaths) {
      let cap;
      try { cap = checkWeeklyDreaminaCap({ ledgerPath: p, brand: o.브랜드 }); } catch (e) {
        console.error(e.message);
        console.log(JSON.stringify({ allowed: false, reason: e.code === 'CORRUPT_LEDGER' ? 'corrupt_ledger' : 'ledger_error', ledger: path.basename(p), backup: e.backup ? path.basename(e.backup) : undefined }));
        return 2;
      }
      if (!cap.allowed) {
        console.error(`Dreamina 기준판 주간 상한: ${o.브랜드}는 ${cap.lastRunAt}에 이미 만들었다(${cap.lastStatus}). 다음 가능 ${cap.nextAllowedAt}`);
        console.log(JSON.stringify(cap));
        return 2;
      }
    }
  }

  let p;
  try {
    p = await prepareBoard({ brand: o.브랜드, archiveDir, outDir, refImages: o.참고, oursImages: o.우리본, date });
  } catch (e) { console.error(scrubPaths(e.message)); return 1; }
  const summary = { ok: true, brand: o.브랜드, date, mode: o.dreamina ? (o.드라이런 ? 'dreamina-dry-run' : 'dreamina') : 'free', board: p.names.jpg, json: p.names.json, md: p.names.md, creditsUsed: 0, references: p.refs.length };

  if (!o.dreamina) {
    try { p.writeDocs({ mode: 'free', creditsUsed: 0 }); p.commit(); } catch (e) { p.discard(); console.error(scrubPaths(e.message)); return 1; }
    if (o.json) console.log(JSON.stringify(summary));
    else console.log(`디자인 기준판: ${summary.board} · 참고 ${summary.references}개 · 크레딧 0 (${scrubPaths(outDir)})`);
    return 0;
  }

  const promptName = `기준판_${o.브랜드}_${date}_dreamina.txt`;
  const promptFile = path.join(outDir, promptName);
  summary.dreaminaPrompt = promptName;
  const promptText = dreaminaPrompt({ brand: o.브랜드, date, refs: p.refs });
  let exit = 0;
  let runDir = null;
  try {
    if (o.드라이런) {
      atomicWrite(promptFile, promptText);
      summary.dreamina = 'dry-run';
      p.writeDocs({ mode: 'dreamina-dry-run', creditsUsed: 0, dreamina: { status: 'dry-run', prompt: promptName, creditsReserved: 0 } });
    } else {
      // 지시문 · 출력은 예약이 확정된 뒤에만, 이 실행 전용 폴더에 쓴다(예약에서 탈락한 실행은 아무것도 쓰지 않는다).
      let images = [];
      const r = runDreaminaWithReservation({
        ledgerPaths, brand: o.브랜드, date, output: `기준판_${o.브랜드}_${date}`,
        run: () => {
          runDir = path.join(outDir, `.dreamina-run-${process.pid}-${Date.now()}`);
          fs.mkdirSync(runDir, { recursive: true });
          const runPrompt = path.join(runDir, promptName);
          atomicWrite(runPrompt, promptText);
          const res = runSeedream({ brand: o.브랜드, date, promptFile: runPrompt, outDir: runDir }) || {};
          images = newImagesIn(runDir);
          return { status: res.status, verified: images.length > 0 };
        },
      });
      if (r.blocked) {
        p.discard();
        console.error(`Dreamina 기준판 주간 상한(예약 직전 재확인): ${o.브랜드}는 ${r.cap.lastRunAt}에 이미 예약 · 실행했다`);
        console.log(JSON.stringify(r.cap));
        return 2;
      }
      // 예약에 이긴 이 실행만 지시문과 (확인된) 그림을 최종 위치로 옮긴다.
      atomicWrite(promptFile, promptText);
      if (r.ok) for (const n of images) atomicWrite(path.join(outDir, n), fs.readFileSync(path.join(runDir, n)));
      if (!r.ok && r.result && r.result.status === 0 && !images.length) {
        console.error('시드림그림이 종료 코드 0으로 끝났지만 새 그림이 0장이다 — 성공으로 보지 않는다');
      }
      if (r.ok) {
        summary.dreamina = 'done';
        summary.creditsUsed = DREAMINA_MAX_CREDITS;
        summary.dreaminaImages = images;
        p.writeDocs({ mode: 'dreamina', creditsUsed: DREAMINA_MAX_CREDITS, dreamina: { status: 'ok', prompt: promptName, images, creditsReserved: DREAMINA_MAX_CREDITS } });
      } else {
        summary.ok = false;
        summary.dreamina = 'failed_after_spend';
        console.error(`시드림그림 실패(종료 코드 ${r.result && r.result.status !== undefined ? r.result.status : '?'}) — 크레딧이 빠졌을 수 있어 장부에 failed_after_spend로 남겼다`);
        p.writeDocs({ mode: 'dreamina', creditsUsed: 0, dreamina: { status: 'failed_after_spend', prompt: promptName, images: [], creditsReserved: DREAMINA_MAX_CREDITS } });
        exit = 1;
      }
    }
    p.commit();
  } catch (e) {
    p.discard();
    console.error(scrubPaths(e.message));
    return ['CORRUPT_LEDGER', 'LEDGER_LOCKED'].includes(e.code) ? 2 : 1;
  } finally {
    if (runDir) { try { fs.rmSync(runDir, { recursive: true, force: true }); } catch { /* 이미 없음 */ } }
  }
  if (o.json) console.log(JSON.stringify(summary));
  else console.log(`디자인 기준판: ${summary.board} · 참고 ${summary.references}개 · 크레딧 ${summary.creditsUsed} (${scrubPaths(outDir)})`);
  return exit;
}

module.exports = {
  BRANDS, DEFAULT_ARCHIVE, DEFAULT_LEDGER_PATH, SCHEMA, DREAMINA_MAX_IMAGES, DREAMINA_MAX_CREDITS, BLOCKING_STATUSES,
  collectRecentReferences, validateTakeaways, composeFreeTileBoard, composeCardBoard, boardHtml, prepareBoard, buildBoard, buildDesignBoard: buildBoard,
  loadLedger, withLedgerLock, checkWeeklyDreaminaCap, reserveDreaminaRun, settleDreaminaRun, runDreaminaWithReservation, recordDreaminaUsage,
  dreaminaPrompt, boardMarkdown, scrubPaths, scrubDeep, truncateWords, jpegSize, parseArgs, renameWithRetry, main,
  withFileLock, commitAtomicGroup, ledgerRowProblem, newImagesIn, cardLayout, LEDGER_STATUSES, LOCK_STALE_MS, CARD_TEXT_MAX,
};

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
