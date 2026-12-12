#!/usr/bin/env node
// 신기술 후보 공급기(2026-12-12, CORTEX 실전 폐루프 트랙 2) — 자동화 서버 frontier-radar 단위가 관문(tools/기술흡수관문.mjs)에 넘길
// 표준 후보 JSON을 공개 원천에서 만들어 후보방에 둔다. 관문 판정은 하지 않는다.
//
// 원천(공개 · 저장소 안 문서만):
//   ① docs/오리진/수집함/*.jsonl   최근 30일 · 근거상태 「확인됨」 · 사전점수 ≥ 70 · AI 모델 · 도구 · 에이전트 · 영상 · 음성 · 디자인 · 코드 관련
//   ② docs/참고카드/카드/YYYY-MM-DD_*.md   최근 30일 · 종류 「도구·서비스」 · 「AI 작업 팁」 가운데 AI 도구 · 모델 카드
// 후보는 Fail-Closed 기본값이다: 약관 · 역증류 허용은 false(사람이 확인하기 전까지 관문이 REJECTED_WITH_REOPEN으로 멈춘다),
// 위험 플래그 넷은 명시적 false, 장기 하드웨어 낱말이 있으면 category long_term_hardware(관문이 FROZEN_DROP으로 동결한다).
// 같은 항목은 --이력 파일의 결정론 키(sha256(source|canonicalId) 앞 24자)로 한 번만 공급한다.
//
//   node tools/신기술후보공급.mjs --저장소 <repo> --후보방 <candidatesDir> [--이력 <seen.json>] [--최대 10] [--현재 <ms>] [--json]
// 끝 코드: 0 됨(새 후보 0건 포함) · 2 쓰는 법 · 후보방 · 이력이 심볼릭 링크 · 1 그 밖의 오류(이력을 못 읽거나 깨진 이력을 비켜 두지 못함 포함).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA = 'synk-frontier-feed/v1';
export const SEEN_SCHEMA = 'synk-frontier-feeder-seen/v1';
export const WINDOW_DAYS = 30;
export const MIN_SCORE = 70;
export const DEFAULT_MAX = 10;
export const HARD_MAX = 20;
export const SEEN_MAX = 5000;
const DAY_MS = 86_400_000;

// 관문의 정본 자산을 그대로 쓴다(값이 어긋나면 Stage 2가 MISSING_PROVEN_METHOD_ANCHOR로 막는다)
let anchorsCache = null;
export async function provenAnchors() {
  if (!anchorsCache) anchorsCache = (await import(pathToFileURL(path.join(HERE, '기술흡수관문.mjs')).href)).PROVEN_METHOD_ANCHORS;
  return anchorsCache;
}

const kstDay = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const dayMinus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);
export const radarKey = (source, canonicalId) => crypto.createHash('sha256').update(`${source}|${canonicalId}`, 'utf8').digest('hex').slice(0, 24);

// ── 낱말 판정 ──

const AI_CASED = /AI|LLM|GPT|TTS|STT|API|SDK|MCP/;
const AI_WORD = /인공지능|모델|에이전트|agent|자동화|automation|도구|툴|tool|영상|비디오|video|음성|보이스|voice|오디오|audio|디자인|design|이미지|image|코드|코딩|code|개발자|claude|클로드|gemini|제미나이|openai|생성형|생성 ?ai|챗봇|chatbot|copilot|프롬프트|prompt/i;
const HARDWARE = /하드웨어|hardware|로봇|robot|웨어러블|wearable|스마트 ?글래스|smart ?glasses|안경형|칩셋|chipset|반도체|semiconductor|gpu ?서버|전용 ?단말기|장기 ?하드웨어/i; // 「온디바이스」 같은 소프트웨어 낱말은 하드웨어가 아니다
const DOMAIN_RULES = [
  ['video', /영상|비디오|video|음성|보이스|voice|TTS|오디오|audio|음악|music|자막|효과음|릴스|숏폼|shorts|애니메이션|animation/i],
  ['design', /디자인|design|이미지|image|그래픽|graphic|폰트|font|\bUI\b|\bUX\b|로고|logo|일러스트|illustration|색감|레이아웃|layout/i],
  ['learning', /학습|교육|강의|강사|단어|퀴즈|어휘|외국어|언어 ?학습|learn|tutor|course|quiz|flashcard|복습|FSRS/i],
];
export const isAiRelated = (t) => AI_CASED.test(t) || AI_WORD.test(t);
export const isHardware = (t) => HARDWARE.test(t);
/** 키워드 → video | design | learning | coding(나머지 코드 · 에이전트 · 자동화). ACADEMY 부서 글은 다른 낱말이 없으면 learning이다. */
export function techDomain(text, dept = '') {
  for (const [d, re] of DOMAIN_RULES) if (re.test(text)) return d;
  return String(dept).toUpperCase() === 'ACADEMY' ? 'learning' : 'coding';
}

/** 이메일 · 전화번호 · 주소 · @아이디를 지우고 공백을 줄인 뒤 n자로 자른다. */
export function scrub(s, n) {
  const t = String(s ?? '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[^\s@/\\]+@[^\s@/\\]+\.[^\s@/\\]+/g, '')
    .replace(/(?<![\p{L}\p{N}])@[\p{L}\p{N}_.]{2,}/gu, '')
    .replace(/\(?\+?\d{1,3}\)?[-\s.]?\d{2,4}[-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/g, '')
    .replace(/(?<!\d)(?:01[016789]|0\d{1,2}|1[568]\d{2})[-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...t].slice(0, n).join('').trim();
}
const providerOf = (url) => {
  try {
    const h = new URL(String(url)).hostname.toLowerCase().replace(/^www\./, '');
    return /^[a-z0-9.-]{1,80}$/.test(h) ? h : 'unknown';
  } catch { return 'unknown'; }
};
// GA1: 후보 이름은 제목 앞토막만, 개인정보 꼴 · 제어 문자를 지우고 60자까지(긴 숫자 덩어리 · 주민번호 꼴도 지운다)
const nameOf = (title) => scrub(String(title ?? '').split(/\s+[—–-]\s+|\s*—\s*/)[0]
  .replace(/\d{6}[-\s]?[1-4]\d{6}/g, '').replace(/(?:\d[\s-]?){7,}/g, ''), 60) || 'unnamed';
const textOf = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(' ') : '');
/** GA8: 장기 하드웨어 판정에 쓰는 정형 칸(제목 · 갈래 · 대상 · 부서 · 분류 · category · 태그)과 덧붙일 글. 판정에만 쓰고 후보에는 옮기지 않는다. */
const hardwareHayOf = (r, ...more) => ['제목', '갈래', '대상', '부서', '분류', 'category', '태그'].map((k) => textOf(r?.[k])).concat(more.map(textOf)).filter(Boolean).join(' ');

// ── 원천 읽기 ──

function plainDir(dir) { try { const st = fs.lstatSync(dir); return !st.isSymbolicLink() && st.isDirectory(); } catch { return false; } }
function plainFiles(dir, ok) {
  if (!plainDir(dir)) return [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.filter((n) => !n.startsWith('.') && ok(n)).sort().filter((n) => {
    try { const st = fs.lstatSync(path.join(dir, n)); return !st.isSymbolicLink() && st.isFile(); } catch { return false; }
  });
}
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

/** 수집함 → 원천 항목 [{ source, canonicalId, day, score, title, url, dept, hay, hardwareHay }] — 자유 서술(칭찬 등)은 판정용 hay에만 쓴다 */
export function inboxItems(repo, nowMs) {
  const dir = path.join(repo, 'docs', '오리진', '수집함');
  const today = kstDay(nowMs), from = dayMinus(today, WINDOW_DAYS - 1);
  const out = [];
  for (const n of plainFiles(dir, (x) => x.endsWith('.jsonl'))) {
    for (const line of (readText(path.join(dir, n)) || '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      let r; try { r = JSON.parse(line); } catch { continue; }
      if (!r || typeof r !== 'object' || r['근거상태'] !== '확인됨') continue;
      const score = r['사전점수'];
      if (typeof score !== 'number' || !Number.isFinite(score) || score < MIN_SCORE) continue;
      const day = typeof r['날짜'] === 'string' ? r['날짜'].slice(0, 10) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < from || day > today) continue;
      const title = String(r['제목'] ?? '');
      const blurb = String(r['칭찬'] ?? r['분해표']?.['첫가치체감'] ?? '');
      const hay = [title, blurb, r['갈래'], r['분해표']?.['핵심흐름']].filter((x) => typeof x === 'string').join(' ');
      if (!title.trim() || !isAiRelated(hay)) continue;
      const dept = String(r['부서'] ?? n.replace(/\.jsonl$/, '')).toUpperCase();
      const canonicalId = String(r['수집카드'] || r['원키'] || `${dept}|${r['출처'] ?? ''}|${title}`);
      out.push({ source: 'inbox', canonicalId, day, score, title, url: r['출처'], dept, hay, hardwareHay: hardwareHayOf(r, blurb, r['분해표']?.['핵심흐름']) });
    }
  }
  return out;
}

/** 참고 카드 머리(--- 사이 「열쇠: 값」) */
export function cardFront(text) {
  const lines = String(text).split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return {};
  const out = {};
  for (const l of lines.slice(1)) {
    if (l.trim() === '---') break;
    const m = /^([^:]{1,20}):\s?(.*)$/.exec(l);
    if (m) out[m[1].trim()] = m[2].trim();
  }
  return out;
}
/** GA4: business_unit 정본 7종 */
export const DEPT_ALLOWED = new Set(['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT', 'ALL']);
const CARD_KINDS = new Set(['도구·서비스', 'AI 작업 팁']);

/** 참고 카드 → 원천 항목 */
export function refCardItems(repo, nowMs) {
  const dir = path.join(repo, 'docs', '참고카드', '카드');
  const today = kstDay(nowMs), from = dayMinus(today, WINDOW_DAYS - 1);
  const out = [];
  for (const n of plainFiles(dir, (x) => /^\d{4}-\d{2}-\d{2}_.+\.md$/.test(x))) {
    const day = n.slice(0, 10);
    if (day < from || day > today) continue;
    const f = cardFront(readText(path.join(dir, n)) || '');
    if (!CARD_KINDS.has(f['종류'])) continue;
    const title = String(f['제목'] ?? ''), blurb = String(f['한줄'] ?? '');
    const hay = `${title} ${blurb} ${f['대상'] ?? ''} ${f['갈래'] ?? ''}`;
    if (!title.trim() || !isAiRelated(hay)) continue;
    out.push({ source: 'refcard', canonicalId: n, day, score: null, title, url: f['링크'], dept: '', hay, hardwareHay: hardwareHayOf(f, blurb) });
  }
  return out;
}

/** 원천 항목 → 관문 표준 후보 JSON(Fail-Closed). */
export function toCandidate(item, key, yyyymmdd, anchors) {
  const domain = techDomain(item.hay, item.dept);
  const hardware = isHardware(item.hardwareHay ?? item.hay);
  const name = nameOf(item.title);
  const score = typeof item.score === 'number' && Number.isFinite(item.score) ? Math.round(item.score) : 'na';
  return {
    assimilation_id: `radar-${yyyymmdd}-${key.slice(0, 12)}`,
    tech_domain: domain,
    proven_method_anchor: anchors[domain][0],
    candidate_name: name,
    candidate_provider_id: providerOf(item.url),
    candidate_version: 'unverified',
    category: hardware ? 'long_term_hardware' : 'software_model_or_tool',
    // GA4: 부서는 정본 7종일 때만 옮긴다(사람 이름 같은 임의 영문 값이 business_unit으로 새지 않게)
    ...(DEPT_ALLOWED.has(item.dept) ? { business_unit: item.dept } : {}),
    // GA1: 칭찬 · 첫가치체감 · 한줄 같은 자유 서술 원문은 옮기지 않는다. 정형 메타데이터로만 합성한다
    summary: [...`${item.source} · ${domain} · score=${score} · ${name}`].slice(0, 160).join(''),
    license_and_tos_verified: false,
    distillation_allowed: false,
    requires_paid_benchmark: false,
    requires_paid_contract: false,
    touches_sanctuary: false,
    sends_user_data_external: false,
    target_files: [],
    radar_source: item.source,
    radar_key: key,
    radar_seen_on: item.day,
  };
}

// ── 이력 · 쓰기 ──

class LinkError extends Error { constructor(where) { super(`심볼릭 링크를 따라가지 않는다: ${where}`); this.code = 'SYMLINK_REJECTED'; } }
class SeenError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

/** 폴더(와 그 바로 위 폴더)가 링크가 아닌 보통 폴더인지 본다. 없으면 만든다. */
export function ensurePlainDir(dir) {
  const abs = path.resolve(dir);
  for (const d of [path.dirname(abs), abs]) {
    let st = null;
    try { st = fs.lstatSync(d); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    if (st && (st.isSymbolicLink() || !st.isDirectory())) throw new LinkError(d);
  }
  fs.mkdirSync(abs, { recursive: true, mode: 0o750 });
  for (const d of [path.dirname(abs), abs]) { const st = fs.lstatSync(d); if (st.isSymbolicLink() || !st.isDirectory()) throw new LinkError(d); }
  return abs;
}

/** 이력 읽기 → { seen, warning }. 없음(ENOENT)만 빈 이력, 문법이 깨졌으면 옆에 비켜 두고 빈 이력으로 시작한다. 링크면 LinkError, 읽기 오류 · 비켜 두기 실패면 SeenError(덮지 않는다). */
export function readSeen(file, nowMs) {
  if (!file) return { seen: {}, warning: null };
  let st = null;
  try { st = fs.lstatSync(file); } catch (e) { if (e?.code === 'ENOENT') return { seen: {}, warning: null }; throw new SeenError(`이력 자리를 보지 못해 멈춘다(${e?.code || 'ERROR'}): ${file}`, 'SEEN_STAT_ERROR'); }
  if (st.isSymbolicLink()) throw new LinkError(file);
  // GA3: 보통 파일이 아니거나(폴더 등) 읽기 오류(EACCES · EPERM · EIO · EISDIR …)면 이력을 덮지 않고 그대로 멈춘다(Fail-Closed, 끝 코드 1)
  if (!st.isFile()) throw new SeenError(`이력 자리가 보통 파일이 아니다: ${file}`, 'SEEN_NOT_FILE');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw new SeenError(`이력을 읽지 못해 멈춘다(${e?.code || 'ERROR'}): ${file}`, 'SEEN_READ_ERROR'); }
  try {
    const j = JSON.parse(text);
    if (j && typeof j === 'object' && j.seen && typeof j.seen === 'object' && !Array.isArray(j.seen)) return { seen: j.seen, warning: null };
  } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
  // 문법이 깨졌거나 꼴이 틀린 이력만 옆에 비켜 두고 빈 이력으로 시작한다. 비켜 두지 못하면 덮지 않고 멈춘다
  const aside = `${file}.broken-${new Date(nowMs).toISOString().replace(/[-:.]/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
  try { fs.renameSync(file, aside); } catch (e) { throw new SeenError(`깨진 이력을 비켜 두지 못해 멈춘다(${e?.code || 'ERROR'}): ${file}`, 'SEEN_QUARANTINE_FAILED'); }
  return { seen: {}, warning: 'SEEN_FILE_RESET' };
}

function writeSeen(file, seen) {
  const dir = path.dirname(path.resolve(file));
  const st = fs.lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new LinkError(dir);
  try { if (fs.lstatSync(file).isSymbolicLink()) throw new LinkError(file); } catch (e) { if (e instanceof LinkError) throw e; if (e?.code !== 'ENOENT') throw e; }
  const entries = Object.entries(seen).sort((a, b) => String(a[1]?.at ?? '').localeCompare(String(b[1]?.at ?? ''))).slice(-SEEN_MAX);
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, `${JSON.stringify({ schema: SEEN_SCHEMA, seen: Object.fromEntries(entries) }, null, 1)}\n`, { flag: 'wx', mode: 0o640 });
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}

/** 덮지 않고 원자로 만든다 → 'created' | 'exists'. 임시 파일(.json이 아닌 숨김 이름)을 다 쓴 뒤 하드 링크로 건다. */
export function createExclusive(dest, value) {
  const body = `${JSON.stringify(value, null, 1)}\n`;
  const tmp = path.join(path.dirname(dest), `.radar-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, body, { flag: 'wx', mode: 0o640 });
    try { fs.linkSync(tmp, dest); return 'created'; } catch (e) {
      if (e?.code === 'EEXIST') return 'exists';
      if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EMLINK', 'EACCES'].includes(e?.code)) throw e;
    }
    // GA1: 여는 일(새 파일 만들기)과 쓰는 일을 나눈다. 열기가 실패하면(EEXIST · EMFILE · EACCES …) 우리가 만든 파일이 없으니 dest를 지우지 않는다
    let fd;
    try { fd = fs.openSync(dest, 'wx', 0o640); } catch (e) {
      if (e?.code === 'EEXIST') return 'exists';
      throw e;
    }
    let wrote = false;
    try { fs.writeFileSync(fd, body); wrote = true; return 'created'; } finally {
      try { fs.closeSync(fd); } catch { /* 닫으려 했다 */ }
      // GA9: 우리가 새로 만든 파일에 쓰다 실패했을 때만 반쪽 파일을 치운다(심사가 덜 쓴 후보를 집지 않게)
      if (!wrote) { try { fs.rmSync(dest, { force: true }); } catch { /* 치우려 했다 */ } }
    }
  } finally { fs.rmSync(tmp, { force: true }); }
}

export async function feed({ repo, candidatesDir, seenFile = null, max = DEFAULT_MAX, now = Date.now() }) {
  const anchors = await provenAnchors();
  const dir = ensurePlainDir(candidatesDir);
  if (seenFile) ensurePlainDir(path.dirname(path.resolve(seenFile)));
  const { seen, warning } = readSeen(seenFile, now);
  const today = kstDay(now), yyyymmdd = today.replace(/-/g, '');
  const inbox = inboxItems(repo, now), cards = refCardItems(repo, now);
  // 새 날짜부터, 같은 날이면 사전점수 높은 것 · 키 순
  const all = [...inbox, ...cards].map((it) => ({ ...it, key: radarKey(it.source, it.canonicalId) }))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0) || (b.score ?? 0) - (a.score ?? 0) || (a.key < b.key ? -1 : 1));
  const names = [];
  let skippedSeen = 0, skippedExisting = 0, remaining = 0;
  const done = new Set();
  for (const it of all) {
    if (done.has(it.key)) continue;
    done.add(it.key);
    if (Object.hasOwn(seen, it.key)) { skippedSeen += 1; continue; }
    // A1 · GA2: 상한에 닿은 뒤의 새 후보는 쓰지 않고 센다(호출자가 원천을 다 비웠는지 안다)
    if (names.length >= max) { remaining += 1; continue; }
    const c = toCandidate(it, it.key, yyyymmdd, anchors);
    const name = `${c.assimilation_id}.json`;
    const r = createExclusive(path.join(dir, name), c);
    seen[it.key] = { at: new Date(now).toISOString(), source: it.source, assimilation_id: c.assimilation_id };
    // GA5: 후보 하나를 만들 때마다 이력을 바로 원자 갱신한다(도중에 시한이 끊겨도 다음 회차가 같은 후보를 다시 만들지 않는다)
    if (seenFile) writeSeen(seenFile, seen);
    if (r === 'exists') { skippedExisting += 1; continue; }
    names.push(name);
  }
  if (seenFile) writeSeen(seenFile, seen);
  return {
    schema: SCHEMA, generatedAt: new Date(now).toISOString(), written: names.length, names, skippedSeen, skippedExisting,
    remaining, truncated: remaining > 0,
    scanned: { inbox: inbox.length, refcards: cards.length }, max, ...(warning ? { warnings: [warning] } : {}),
  };
}

export async function main(argv, { log = console.log, err = console.error } = {}) {
  const VALUE = ['--저장소', '--후보방', '--이력', '--최대', '--현재'];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  for (const k of VALUE) if (argv.includes(k) && (!val(k) || val(k).startsWith('--'))) { err(`${k} 뒤에 값이 없다`); return 2; }
  const known = new Set([...VALUE, '--json']);
  const stray = argv.filter((a, i) => !known.has(a) && !VALUE.includes(argv[i - 1]));
  if (stray.length || !val('--저장소') || !val('--후보방')) { err('사용: node tools/신기술후보공급.mjs --저장소 <repo> --후보방 <candidatesDir> [--이력 <seen.json>] [--최대 10] [--현재 <ms>] [--json]'); return 2; }
  const maxArg = val('--최대');
  const max = maxArg === undefined ? DEFAULT_MAX : Number(maxArg);
  if (!Number.isInteger(max) || max < 1) { err('--최대는 1 이상의 정수다'); return 2; }
  const nowArg = val('--현재');
  const now = nowArg === undefined ? Date.now() : Number(nowArg);
  if (!Number.isFinite(now) || now <= 0) { err('--현재는 양의 ms 숫자다'); return 2; }
  let r;
  try {
    r = await feed({ repo: path.resolve(val('--저장소')), candidatesDir: val('--후보방'), seenFile: val('--이력') ? path.resolve(val('--이력')) : null, max: Math.min(max, HARD_MAX), now });
  } catch (e) {
    if (e instanceof LinkError) { err(e.message); return 2; }
    if (e instanceof SeenError) { err(e.message); return 1; }
    throw e;
  }
  if (argv.includes('--json')) log(JSON.stringify(r));
  else log(`신기술 후보 공급 · 새 후보 ${r.written}건 · 이미 공급 ${r.skippedSeen}건 · 자리 있음 ${r.skippedExisting}건${r.warnings ? ` · 경고 ${r.warnings.join(', ')}` : ''}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e?.stack || e?.message || String(e)); process.exitCode = 1; });
}
