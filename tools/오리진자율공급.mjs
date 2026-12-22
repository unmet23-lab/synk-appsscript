#!/usr/bin/env node
// 오리진 자율 공급기(2026-12-12, CORTEX 실전 폐루프 트랙 2) — 자동화 서버 origin-autonomy 단위가 수동 input.json이 없을 때
// 「tools/오리진자율엔진.mjs 돌리기 --입력」에 바로 넣을 집계 입력 하나를 만든다.
//
// 읽는 것은 공개 · 집계 · 비개인 원천뿐이다(고객 원문 · 개인정보 · 비밀값 0바이트).
//   ① docs/오리진/판/*.md   반영됨 장 → originalCards 메타 스냅샷(cardId · dept · size · deployedAt · targetFiles · isDeployedSnapshot),
//                           기획됨 장(많아야 10개) → plannedCards 메타 요약(제목 · 본문은 옮기지 않는다)
//   ② --rsi <폴더>          가장 최근 YYYY-MM-DD.json 스냅샷의 비성역 도구 집계(수집 상태 · 실패 건수, 크레딧 작업 실패 건수)
//                           → metrics.internal_ops_metrics 행. 폴더가 없거나 못 읽으면 조용히 빈 배열이다.
//                           이름에 전화 · 이메일 · 주민번호 · 긴 숫자 식별자 꼴이 있으면 그 항목은 통째로 뺀다.
//   ③ docs/오리진/수집함/<부서>.jsonl   최근 14일 근거상태 「확인됨」 카드의 건수 · 평균 사전점수만(제목 · 출처 · 원문은 옮기지 않는다)
//
//   node tools/오리진자율공급.mjs --저장소 <repo> [--rsi <rsi스냅샷폴더>] [--출력 <파일>] [--현재 <ms>] [--json]
// 끝 코드: 0 됨 · 2 쓰는 법 · 출력 자리(조상 포함)가 심볼릭 링크 · 1 그 밖의 오류(판 · 수집함 폴더를 못 읽거나 둘 다 없음 포함 — 호출자가 상태 조회로 물러난다).
import 판 from './오리진판.js';
import 판밖 from './lib/오리진판밖.cjs';
import 성과 from './lib/오리진성과.cjs';
import 부서 from './lib/부서정의.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { assertNoSymlinkChain, formatKstDate, kstWindowStartDate, parseJsonlLines,
  readJsonSafeSync, sha256Hex, stripUtf8Bom, writeFileAtomicSync } from './lib/cortex-common.mjs';
import { fileURLToPath } from 'node:url';

export const SCHEMA = 'synk-origin-autonomy-feed/v1';
export const DEPARTMENTS = 부서.부서들;
/** GA2: 장 머리 「부서」는 정본 7종과 정확히 같을 때만 쓴다. 괄호 · 사람 이름 · 자유 글이 붙으면 ALL로 바꾼다(값을 옮기지 않는다). */
const DEPT_ALLOWED = new Set([...DEPARTMENTS, 'ALL']);
export const normalizeDept = (v) => { const t = String(v ?? '').normalize('NFC').trim().toUpperCase(); return DEPT_ALLOWED.has(t) ? t : 'ALL'; };
export const PLANNED_MAX = 10;
export const INBOX_DAYS = 14;
const DAY_MS = 86_400_000;
const SIZES = new Set(['작음', '중간', '큼']);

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
const readText = (f) => { try { return stripUtf8Bom(fs.readFileSync(f, 'utf8')); } catch { return null; } };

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
/**
 * 기록 절에서 마지막 「반영됨」 상태 줄의 시각(서울 시각) → ISO. 없으면 null.
 * 판 밖에서 끝난 장을 닫은 줄은 적은 시각이 아니라 실제로 올라간 날이다(반응 판정의 반영시각ms와 같은 값이어야 후속 판단이 이어진다).
 */
export function deployedAtOf(text) {
  // 적기 줄의 글에 「: 반영됨」이 있어도 상태 줄로 읽지 않게 판 도구의 읽기를 쓴다.
  const last = 판.장풀기(String(text ?? '')).기록.findLast((e) => e.상태 === '반영됨');
  const t = last ? 판밖.반영시각(last) : null;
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
const sha12 = (t) => sha256Hex(t).slice(0, 12);
export const safeCardId = (raw) => {
  const id = String(raw ?? '').normalize('NFC');
  return `card-${sha12(id)}`;
};

/** 판을 읽는다 → { deployed: [...], planned: [...], total } */
export function scanBoard(repo, now = Date.now()) {
  const dir = path.join(repo, 'docs', '오리진', '판');
  const listed = sourceFiles(dir, (n) => n.endsWith('.md') && n !== 'README.md' && !n.startsWith('_'));
  const files = listed || [];
  const deployed = [], planned = [], reviews = [];
  for (const n of files) {
    const text = readText(path.join(dir, n));
    if (text === null) continue;
    const head = parseBoardHead(text);
    const { 머리, 기록 } = 판.장풀기(text, n);
    reviews.push({ 머리, 기록 });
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
  return { reviews: 성과.검수집계(reviews, now), deployed, planned: planned.slice(0, PLANNED_MAX), plannedTotal: planned.length, total: files.length, present: listed !== null };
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
  try { j = readJsonSafeSync(path.join(rsiDir, latest)); } catch { return out; }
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
    rows.push({ business_unit: 'ALL', task_signature: `rsi_collect_${sig}`, execution_layer: 'L0', sample_count: 1, error_count: bad ? 1 : 0, success_count: ok ? 1 : 0, window_hours: windowHours, metric_date: day });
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
  const today = formatKstDate(nowMs);
  const from = kstWindowStartDate(nowMs, INBOX_DAYS);
  const listed = sourceFiles(dir, (n) => n.endsWith('.jsonl'));
  const ok = new Set(listed || []);
  const out = {};
  for (const dept of DEPARTMENTS) {
    let confirmed = 0, scoreSum = 0, scored = 0;
    const text = ok.has(`${dept}.jsonl`) ? readText(path.join(dir, `${dept}.jsonl`)) : null;
    for (const r of parseJsonlLines(text || '').items) {
      if (!r || 부서.수집전용부서인가(r.부서) || r['근거상태'] !== '확인됨' || typeof r['날짜'] !== 'string') continue;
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

// PC에서 이미 계산한 기본 14일 판정만 사용한다. 서버 CLI에는 이 자료를 받는 경로나 쓰는 단계가 없다.
export function readingIssues(report, now) {
  const recent = s => typeof s === 'string' && Date.parse(s) <= now && now - Date.parse(s) <= 2 * DAY_MS;
  return [
    !recent(report.방문수신) && '방문 자료 수신 확인',
    !recent(report.행동수신) && '행동 자료 수신 확인',
    report.급증 !== false && '방문 급증 확인',
    report.깨진줄 !== 0 && '깨진 집계 확인',
  ].filter(Boolean);
}

export function reactionRows(report, owners, now) {
  const reactions = [];
  if (readingIssues(report, now).length) return reactions;
  const paths = new Set(), conflicts = new Set();
  for (const x of report.결과) {
    if (x.상태 !== '반영됨' || x.판정 === '인계됨') continue;
    if (paths.has(x.쪽)) conflicts.add(x.쪽);
    paths.add(x.쪽);
  }
  const days = 성과.기준.관찰일수;
  for (const x of report.결과) {
    const owner = owners.get(x.쪽);
    if (!owner || !x.측정대상 || x.상태 !== '반영됨' || conflicts.has(x.쪽)
      || !['수정', '확장', '폐기'].includes(x.판정) || !x.id || !Number.isSafeInteger(x.반영시각ms)
      || !Number.isInteger(x.경과일) || x.경과일 < days || x.한도초과합 !== 0
      || !Number.isInteger(x.측정일수) || x.결측일 !== days - x.측정일수
      || x.결측일 < 0 || x.결측일 / days > 성과.기준.결측한도
      || x.판정 === '폐기' && x.활성주소 !== true) continue;
    reactions.push({ cardId: safeCardId(x.id), dept: normalizeDept(owner.업무), deployedAtMs: x.반영시각ms,
      visits: x.총방문, conversions: x.총핵심행동, measuredDays: x.측정일수, activeDays: x.켜진날수, verdict: x.판정 });
  }
  return reactions;
}

export function buildFeed({ repo, rsiDir = null, now = Date.now() }) {
  const board = scanBoard(repo, now);
  const inbox = inboxSummary(repo, now);
  // GA6: 판과 수집함이 둘 다 없으면 저장소 자리가 틀린 것이다. 정상 0건으로 쓰지 않고 멈춘다
  if (!board.present && !inbox.present) throw new SourceError(`판(docs/오리진/판)과 수집함(docs/오리진/수집함)이 둘 다 없다: ${repo}`, 'NO_SOURCES');
  const rsi = rsiMetrics(rsiDir);
  const reviewRows = Object.entries(board.reviews.업무별).filter(([, v]) => v.검수).map(([business_unit, v]) => ({
    business_unit, task_signature: 'board_review', execution_layer: 'L0', sample_count: v.검수,
    escalated_count: v.미통과, error_count: v.미통과, success_count: v.첫통과 + v.수정통과,
    window_hours: 성과.기준.관찰일수 * 24, metric_date: board.reviews.끝,
  }));
  const inboxConfirmed14d = Object.values(inbox.departmentsSummary).reduce((s, v) => s + v.confirmed14d, 0);
  return {
    schema: SCHEMA,
    generatedAt: new Date(now).toISOString(),
    metrics: { internal_ops_metrics: [...rsi.rows, ...reviewRows], member_k_anon_metrics: [] },
    reviews: board.reviews,
    reactions: [], // 방문 집계는 PC 전용. 이 서버 공급에 사본을 쌓지 않는다.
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

/** mkdir 전후에 루트부터 확인한다. 폴더가 아닌 조상도 예전과 같이 SYMLINK_REJECTED로 보고한다. */
export function writeAtomic(dest, value) {
  const file = path.resolve(dest);
  const rootDir = path.parse(file).root;
  try {
    assertNoSymlinkChain(rootDir, file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeFileAtomicSync(file, `${JSON.stringify(value, null, 1)}\n`, { rootDir, mode: 0o640 });
  } catch (e) {
    if (e.code === 'ENOTDIR' || e.code === 'EEXIST') {
      throw Object.assign(new Error(`출력 폴더로 사용할 수 없는 경로입니다. ${e.path || file}`, { cause: e }), { code: 'SYMLINK_REJECTED' });
    }
    throw e;
  }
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
    if (e.code === 'SYMLINK_REJECTED') { err(e.message); return 2; }
    throw e;
  }
  if (argv.includes('--json')) log(JSON.stringify({ ok: true, schema: SCHEMA, output: path.resolve(out), summary: feed.summary }));
  else log(`자율 공급 · 반영 스냅샷 ${feed.summary.deployedSnapshots} · 기획됨 ${feed.summary.plannedCards} · 수집함 확인 ${feed.summary.inboxConfirmed14d} · RSI 지표 ${feed.summary.rsiMetricsCount} → ${out}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e?.stack || e?.message || String(e)); process.exitCode = 1; }
}
