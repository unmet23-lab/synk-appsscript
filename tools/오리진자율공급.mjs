#!/usr/bin/env node
// 오리진 자율 공급기(2026-12-12, CORTEX 실전 폐루프 트랙 2) — 자동화 서버 origin-autonomy 단위가 수동 input.json이 없을 때
// 「tools/오리진자율엔진.mjs 돌리기 --입력」에 바로 넣을 집계 입력 하나를 만든다.
//
// 읽는 것은 공개 · 집계 · 비개인 원천뿐이다(고객 원문 · 개인정보 · 비밀값 0바이트).
//   ① docs/오리진/판/*.md   반영됨 장 → originalCards 메타 스냅샷(cardId · dept · size · deployedAt · targetFiles · isDeployedSnapshot),
//                           기획됨 장(많아야 10개) → plannedCards 메타 요약(제목 · 본문은 옮기지 않는다)
//   ② --rsi <폴더>          가장 최근 YYYY-MM-DD.json 스냅샷의 비성역 도구 집계(수집 지연 · 실패 건수, 크레딧 작업 실패 건수)
//                           → metrics.internal_ops_metrics 행. 폴더가 없거나 못 읽으면 조용히 빈 배열이다.
//                           이름에 전화 · 이메일 · 주민번호 · 긴 숫자 식별자 꼴이 있으면 그 항목은 통째로 뺀다.
//   ③ docs/오리진/수집함/<부서>.jsonl   최근 14일 근거상태 「확인됨」 카드의 건수 · 평균 사전점수만(제목 · 출처 · 원문은 옮기지 않는다)
//
//   node tools/오리진자율공급.mjs --저장소 <repo> [--rsi <rsi스냅샷폴더>] [--출력 <파일>] [--현재 <ms>] [--json]
// 끝 코드: 0 됨 · 2 쓰는 법 · 출력 자리(조상 포함)가 심볼릭 링크 · 1 그 밖의 오류(판 · 수집함 폴더를 못 읽거나 둘 다 없음 포함 — 호출자가 상태 조회로 물러난다).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const SCHEMA = 'synk-origin-autonomy-feed/v1';
export const DEPARTMENTS = Object.freeze(['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT']);
/** GA2: 장 머리 「부서」는 정본 7종과 정확히 같을 때만 쓴다. 괄호 · 사람 이름 · 자유 글이 붙으면 ALL로 바꾼다(값을 옮기지 않는다). */
const DEPT_ALLOWED = new Set([...DEPARTMENTS, 'ALL']);
export const normalizeDept = (v) => { const t = String(v ?? '').normalize('NFC').trim().toUpperCase(); return DEPT_ALLOWED.has(t) ? t : 'ALL'; };
export const PLANNED_MAX = 10;
export const INBOX_DAYS = 14;
const DAY_MS = 86_400_000;
const SIZES = new Set(['작음', '중간', '큼']);

const kstDay = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const dayMinus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);

/** 심볼릭 링크가 아닌 보통 폴더인가(없으면 false). */
function plainDir(dir) {
  try { const st = fs.lstatSync(dir); return !st.isSymbolicLink() && st.isDirectory(); } catch { return false; }
}
class SourceError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
/**
 * GA6: 원천 폴더(판 · 수집함)를 본다 → 'ok' | 'missing'. 없음(ENOENT)만 'missing'이고, 링크 · 폴더 아님 · 그 밖의 읽기 오류는
 * 정상 0건으로 덮지 않고 SourceError로 멈춘다(끝 코드 1 → 작업.mjs가 상태 조회로 물러난다).
 */
function sourceDir(dir) {
  let st;
  try { st = fs.lstatSync(dir); } catch (e) {
    if (e?.code === 'ENOENT') return 'missing';
    throw new SourceError(`원천 폴더를 읽지 못했다(${e?.code || 'ERROR'}): ${dir}`, 'SOURCE_READ_ERROR');
  }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new SourceError(`원천 폴더가 보통 폴더가 아니다(링크 포함): ${dir}`, 'SOURCE_NOT_PLAIN_DIR');
  return 'ok';
}
/** 원천 폴더 안 보통 파일 이름. 폴더 목록을 못 읽으면(ENOENT 외) SourceError. */
function sourceFiles(dir, ok) {
  if (sourceDir(dir) === 'missing') return null;
  let names;
  try { names = fs.readdirSync(dir); } catch (e) { throw new SourceError(`원천 폴더 목록을 읽지 못했다(${e?.code || 'ERROR'}): ${dir}`, 'SOURCE_READ_ERROR'); }
  return names.filter((n) => !n.startsWith('.') && ok(n)).sort().filter((n) => {
    try { const st = fs.lstatSync(path.join(dir, n)); return !st.isSymbolicLink() && st.isFile(); } catch { return false; }
  });
}
/** 폴더 안 보통 파일 이름(링크 · 폴더 · 숨김 제외, 이름순). 못 읽으면 빈 목록. */
function plainFiles(dir, ok) {
  if (!plainDir(dir)) return [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.filter((n) => !n.startsWith('.') && ok(n)).sort().filter((n) => {
    try { const st = fs.lstatSync(path.join(dir, n)); return !st.isSymbolicLink() && st.isFile(); } catch { return false; }
  });
}
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

// ── ① 판 ──

/** 장 머리(첫 「## 」 앞의 「- 열쇠: 값」 줄)를 읽는다. */
export function parseBoardHead(text) {
  const head = {};
  for (const line of String(text).split(/\r?\n/)) {
    if (line.startsWith('## ')) break;
    const m = /^- ([^:：]{1,12}):\s?(.*)$/.exec(line);
    if (m && !(m[1] in head)) head[m[1].trim()] = m[2].trim();
  }
  return head;
}
/** 「## 이름」 절 본문. */
function section(text, name) {
  const lines = String(text).split(/\r?\n/);
  const i = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (i < 0) return '';
  const out = [];
  for (const l of lines.slice(i + 1)) { if (l.startsWith('## ')) break; out.push(l); }
  return out.join('\n');
}
/** 기록 절에서 마지막 「반영됨」 상태 줄의 시각(서울 시각) → ISO. 없으면 null. */
export function deployedAtOf(text) {
  let last = null;
  for (const l of section(text, '기록').split(/\r?\n/)) {
    const m = /^- (\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}) .+?: 반영됨(?:\s|$)/.exec(l);
    if (m) last = `${m[1]}T${m[2]}:${m[3]}:00+09:00`;
  }
  if (!last) return null;
  const t = Date.parse(last);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
const PATH_TOKEN = /^(?!https?:)(?!\/)(?!.*\.\.)[\p{L}\p{N}._@-]+(?:\/[\p{L}\p{N}._@-]+)+\/?$/u;
/** 결과 머리와 「만들 것」 절에서 저장소 경로 꼴 낱말만 모은다(주소 · 글은 버린다, 많아야 20개). */
export function targetFilesOf(text, head) {
  const found = new Set();
  const take = (tok) => {
    const t = String(tok).trim().replace(/[),.;:]+$/, '').replace(/^\(/, '');
    if (t.length <= 200 && PATH_TOKEN.test(t)) found.add(t.replace(/\/$/, ''));
  };
  for (const m of `${head['결과'] || ''}\n${section(text, '만들 것')}`.matchAll(/`([^`\n]{1,200})`/g)) take(m[1]);
  for (const tok of String(head['결과'] || '').split(/\s+/)) take(tok);
  return [...found].sort().slice(0, 20);
}

// A2 · GA2 · GA4: 판 장 ID는 정본 꼴이어도 영문 이름(kim-garam) · 대문자 이름(KIMGARAM) · 전화번호가 섞일 수 있으니
// 원문을 한 바이트도 옮기지 않고 언제나 비개인 결정론 해시(card-<sha256 앞 12자>)로 바꾼다
const sha12 = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 12);
export const safeCardId = (raw) => {
  const id = String(raw ?? '').normalize('NFC');
  return `card-${sha12(id)}`;
};

/** 판을 읽는다 → { deployed: [...], planned: [...], total } */
export function scanBoard(repo) {
  const dir = path.join(repo, 'docs', '오리진', '판');
  const listed = sourceFiles(dir, (n) => n.endsWith('.md') && n !== 'README.md' && !n.startsWith('_'));
  const files = listed || [];
  const deployed = [], planned = [];
  for (const n of files) {
    const text = readText(path.join(dir, n));
    if (text === null) continue;
    const head = parseBoardHead(text);
    const cardId = safeCardId(n.slice(0, -3));
    const dept = normalizeDept(head['부서']);
    const size = SIZES.has(head['크기']) ? head['크기'] : '큼';
    if (head['상태'] === '반영됨') {
      const deployedAt = deployedAtOf(text);
      deployed.push({
        cardId, cardRole: 'original', status: 'DEPLOYED', isDeployedSnapshot: true, dept, size,
        ...(deployedAt ? { deployedAt } : {}), targetFiles: targetFilesOf(text, head),
      });
    } else if (head['상태'] === '기획됨') {
      const order = Number.parseInt(head['차례'], 10);
      planned.push({ cardId, dept, size, order: Number.isFinite(order) ? order : null, madeOn: /^\d{4}-\d{2}-\d{2}$/.test(head['만든날'] || '') ? head['만든날'] : null });
    }
  }
  planned.sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.cardId < b.cardId ? -1 : 1));
  return { deployed, planned: planned.slice(0, PLANNED_MAX), plannedTotal: planned.length, total: files.length, present: listed !== null };
}

// ── ② RSI 스냅샷 ──

// 비성역 도구만: 이름에 경로가 들었거나 성역 · 관문 · 배포 계열 낱말이 있으면 뺀다
const SANCTUARY_WORD = /[\\/]|오리진|origin|성역|sanctuary|기술흡수|관문|검수|배포|deploy|공개|publish|워커|worker|비밀|secret|키$/i;
// GA2 · GA5: 전화 · 이메일 · 주민번호 · 6자리 넘는 숫자(하이픈 · 빈칸 · 점 섞임 포함) 식별자 꼴이 든 이름은 지표에서 통째로 뺀다
const PII_LIKE = /(?:\d[\s._-]?){7,}|[^\s@]+@[^\s@]+|\d{6,}/;
/**
 * A1 · A3 · GA1 · GA3 · GA5: NFC로 맞춘 뒤 성역 · 개인정보 꼴이면 뺀다(null). 통과한 이름도 ASCII 슬러그(consult_kim_garam 등)에
 * 사람 이름 · 번호가 섞일 수 있으니 원문을 옮기지 않고 언제나 비개인 결정론 해시 'h_<sha256 앞 12자>'만 낸다.
 */
const signatureOf = (v) => {
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC');
  if (!t || SANCTUARY_WORD.test(t) || PII_LIKE.test(t)) return null;
  return `h_${sha12(t)}`;
};

/** 최신 스냅샷 → internal_ops_metrics 행(집계 숫자만). 못 읽으면 { rows: [], file: null }. */
export function rsiMetrics(rsiDir) {
  const out = { rows: [], file: null };
  if (!rsiDir) return out;
  let files;
  try { files = plainFiles(rsiDir, (n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)); } catch { return out; }
  const latest = files.at(-1);
  if (!latest) return out;
  let j;
  try { j = JSON.parse(fs.readFileSync(path.join(rsiDir, latest), 'utf8')); } catch { return out; }
  if (!j || typeof j !== 'object') return out;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(j['기준날'] || '') ? j['기준날'] : latest.slice(0, 10);
  const windowHours = Number.isInteger(j['일수']) && j['일수'] > 0 && j['일수'] <= 90 ? j['일수'] * 24 : 24;
  const rows = [];
  const items = Array.isArray(j['수집']?.['항목']) ? j['수집']['항목'] : [];
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const sig = signatureOf(it.id);
    if (!sig) continue;
    const bad = ['문제', '멈춤', '실패', '오류'].includes(it['상태']);
    const ok = it['상태'] === '정상';
    const lag = typeof it['경과일'] === 'number' && Number.isFinite(it['경과일']) && it['경과일'] >= 0 ? Math.round(it['경과일'] * DAY_MS) : null;
    rows.push({ business_unit: 'ALL', task_signature: `rsi_collect_${sig}`, execution_layer: 'L0', sample_count: 1, error_count: bad ? 1 : 0, success_count: ok ? 1 : 0, ...(lag !== null ? { p95_latency_ms: lag } : {}), window_hours: windowHours, metric_date: day });
  }
  const fails = Array.isArray(j['속도']?.['크레딧작업']?.['실패목록']) ? j['속도']['크레딧작업']['실패목록'] : [];
  const byTask = new Map();
  for (const f of fails) {
    const sig = signatureOf(f?.['작업']);
    if (sig) byTask.set(sig, (byTask.get(sig) || 0) + 1);
  }
  for (const [sig, n] of [...byTask].sort()) rows.push({ business_unit: 'ALL', task_signature: `rsi_credit_${sig}`, execution_layer: 'L0', sample_count: n, error_count: n, success_count: 0, window_hours: windowHours, metric_date: day });
  out.rows = rows.slice(0, 200);
  out.file = latest;
  return out;
}

// ── ③ 수집함 ──

/** 부서별 최근 14일 「확인됨」 카드 건수 · 평균 사전점수(원문 · 제목 · 주소는 읽고 버린다). */
export function inboxSummary(repo, nowMs) {
  const dir = path.join(repo, 'docs', '오리진', '수집함');
  const today = kstDay(nowMs);
  const from = dayMinus(today, INBOX_DAYS - 1);
  const listed = sourceFiles(dir, (n) => n.endsWith('.jsonl'));
  const ok = new Set(listed || []);
  const out = {};
  for (const dept of DEPARTMENTS) {
    let confirmed = 0, scoreSum = 0, scored = 0;
    const text = ok.has(`${dept}.jsonl`) ? readText(path.join(dir, `${dept}.jsonl`)) : null;
    for (const line of (text || '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      let r; try { r = JSON.parse(line); } catch { continue; }
      if (!r || r['근거상태'] !== '확인됨' || typeof r['날짜'] !== 'string') continue;
      const d = r['날짜'].slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < from || d > today) continue;
      confirmed += 1;
      if (typeof r['사전점수'] === 'number' && Number.isFinite(r['사전점수'])) { scoreSum += r['사전점수']; scored += 1; }
    }
    out[dept] = { confirmed14d: confirmed, avgPriorScore: scored ? Math.round((scoreSum / scored) * 10) / 10 : null };
  }
  return { departmentsSummary: out, from, to: today, present: listed !== null };
}

// ── 묶기 ──

export function buildFeed({ repo, rsiDir = null, now = Date.now() }) {
  const board = scanBoard(repo);
  const inbox = inboxSummary(repo, now);
  // GA6: 판과 수집함이 둘 다 없으면 저장소 자리가 틀린 것이다. 정상 0건으로 쓰지 않고 멈춘다
  if (!board.present && !inbox.present) throw new SourceError(`판(docs/오리진/판)과 수집함(docs/오리진/수집함)이 둘 다 없다: ${repo}`, 'NO_SOURCES');
  const rsi = rsiMetrics(rsiDir);
  const inboxConfirmed14d = Object.values(inbox.departmentsSummary).reduce((s, v) => s + v.confirmed14d, 0);
  return {
    schema: SCHEMA,
    generatedAt: new Date(now).toISOString(),
    metrics: { internal_ops_metrics: rsi.rows, member_k_anon_metrics: [] },
    reactions: [],
    cards: [],
    originalCards: board.deployed,
    comprehension: {},
    departments: [...DEPARTMENTS],
    plannedCards: board.planned,
    departmentsSummary: inbox.departmentsSummary,
    sources: { boardFiles: board.total, rsiSnapshot: rsi.file, inboxWindow: { from: inbox.from, to: inbox.to } },
    summary: { boardCards: board.total, deployedSnapshots: board.deployed.length, plannedCards: board.plannedTotal, inboxConfirmed14d, rsiMetricsCount: rsi.rows.length },
  };
}

class LinkError extends Error { constructor(where) { super(`심볼릭 링크를 따라가지 않는다: ${where}`); this.code = 'SYMLINK_REJECTED'; } }

/**
 * A2: dir부터 루트까지 있는 경로를 모두 lstat으로 본다. 링크(정션 포함)거나 폴더가 아닌 것이 하나라도 있으면 LinkError.
 * 아직 없는 아래 칸은 건너뛴다(ENOENT). 그 밖의 오류는 그대로 던진다.
 */
function assertNoLinkedAncestor(dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    let st = null;
    try { st = fs.lstatSync(d); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    if (st && (st.isSymbolicLink() || !st.isDirectory())) throw new LinkError(d);
    if (path.dirname(d) === d) return;
  }
}

/** 출력 파일과 그 모든 조상 폴더가 링크가 아닌지 보고(만들기 전 · 후 두 번) 같은 폴더의 임시 파일에 쓴 뒤 renameSync로 원자 저장한다. */
export function writeAtomic(dest, value) {
  const dir = path.dirname(path.resolve(dest));
  assertNoLinkedAncestor(dir); // 만들기 전에: 링크 너머에 폴더를 만들지 않는다
  fs.mkdirSync(dir, { recursive: true });
  assertNoLinkedAncestor(dir); // 만든 뒤 말단까지 다시
  const st = fs.lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new LinkError(dir);
  try { if (fs.lstatSync(dest).isSymbolicLink()) throw new LinkError(dest); } catch (e) { if (e instanceof LinkError) throw e; if (e?.code !== 'ENOENT') throw e; }
  const tmp = path.join(dir, `.${path.basename(dest)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 1)}\n`, { flag: 'wx', mode: 0o640 });
    fs.renameSync(tmp, dest);
  } finally { fs.rmSync(tmp, { force: true }); }
}

export function main(argv, { log = console.log, err = console.error } = {}) {
  const VALUE = ['--저장소', '--rsi', '--출력', '--현재'];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  for (const k of VALUE) if (argv.includes(k) && (!val(k) || val(k).startsWith('--'))) { err(`${k} 뒤에 값이 없다`); return 2; }
  const known = new Set([...VALUE, '--json']);
  const stray = argv.filter((a, i) => !known.has(a) && !VALUE.includes(argv[i - 1]));
  if (stray.length || !val('--저장소')) { err('사용: node tools/오리진자율공급.mjs --저장소 <repo> [--rsi <rsi스냅샷폴더>] [--출력 <파일>] [--현재 <ms>] [--json]'); return 2; }
  const nowArg = val('--현재');
  const now = nowArg === undefined ? Date.now() : Number(nowArg);
  if (!Number.isFinite(now) || now <= 0) { err('--현재는 양의 ms 숫자다'); return 2; }
  let feed;
  try { feed = buildFeed({ repo: path.resolve(val('--저장소')), rsiDir: val('--rsi') ? path.resolve(val('--rsi')) : null, now }); } catch (e) {
    if (e instanceof SourceError) { err(e.message); return 1; }
    throw e;
  }
  const out = val('--출력');
  if (!out) { log(JSON.stringify(feed, null, argv.includes('--json') ? 0 : 1)); return 0; }
  try { writeAtomic(path.resolve(out), feed); } catch (e) {
    if (e instanceof LinkError) { err(e.message); return 2; }
    throw e;
  }
  if (argv.includes('--json')) log(JSON.stringify({ ok: true, schema: SCHEMA, output: path.resolve(out), summary: feed.summary }));
  else log(`자율 공급 · 반영 스냅샷 ${feed.summary.deployedSnapshots} · 기획됨 ${feed.summary.plannedCards} · 수집함 확인 ${feed.summary.inboxConfirmed14d} · RSI 지표 ${feed.summary.rsiMetricsCount} → ${out}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e?.stack || e?.message || String(e)); process.exitCode = 1; }
}
