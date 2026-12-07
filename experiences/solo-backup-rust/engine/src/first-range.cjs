'use strict';
// 첫 보호 범위(STAGE1_DESIGN.md 4.17): 보호를 시작하기 전에 지킬 폴더를 미리 채운다. 진단(WorkBackupInventory.exe, 읽기 전용)은
// 찾기에만 짧게 쓰고, 크기는 줄마다 계획기(WorkBackupPlanner.exe)가 끝까지 센다(Fable 설계 검토 F2 · F7). 「보호 시작」은 이 범위의
// 넣은 폴더를 받고, 「추가 보호」는 손님이 고른 폴더를 더한다.
// 범위 파일(range.json)은 엔진 상태 폴더에만 둔다. 경로가 들어 있어 상태 파일 · 측정 · 기록에는 넣지 않는다.
const fs = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto'), os = require('node:os');
const { spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');
const { contains, overlap, normalized, atomic, directory } = require('./paths.cjs');
// 새 백업의 빼기 규칙(로그인 폴더 이름, 지킬 폴더로 받지 않는 자리)은 엔진과 같은 것을 쓴다
const { LOGIN_DIRS, skippedPlace } = require('./engine.cjs');

const GB = 1024 ** 3;
const BIG = 20 * GB, BUDGET = 80 * GB, CAP = 100 * GB, INNER = 5 * GB;
// 80GB가 넘는 바탕화면 · 문서는 통째로 넣지 않고 바로 아래 폴더를 줄로 세운다(12-07). 그 줄은 예산의 절반까지 저절로 넣고,
// 바탕화면 · 문서마다 최근에 고친 것부터 CORE_EXPAND_MAX곳까지 세운다(미리 채우는 24곳과 따로 센다 — 넣는 곳은 folders()가 30곳에서 자른다)
// 읽는 상한은 폴더만 거른 뒤에 센다 — 파일이 수백 개 먼저 나와도 그 뒤의 폴더가 잘리지 않게(Fable 설계 검토 P1 #6)
// 임시 · 정리대기 · 워크트리 폴더는 업무 폴더의 몫을 쓰지 않고 따로 CORE_EXPAND_TEMP_MAX곳까지만 세운다(GPT GA8)
const CORE_CHILD_BIG = BUDGET / 2, CORE_EXPAND_MAX = 16, CORE_EXPAND_TEMP_MAX = 4, CORE_EXPAND_READ = 500;
// 서버는 보이는 양이 시범 용량의 1.5배를 넘으면 올리기를 멈춘다(4.5) — 미리 채운 합이 이것을 넘으면 「보호 시작」을 막는다(F3)
const STOP = CAP * 1.5;
// 미리 채우는 목록은 24곳까지, 엔진의 폴더 검사(validateSources)는 30곳까지다 — 6곳은 「추가 보호」 몫이다.
const LIST_MAX = 24, ON_MAX = 30;
const DAY = 86400000;
// 진단은 찾기에만 쓴다: 드라이브 찾기(드라이브마다 2만 항목)는 끝나고 크기 세기는 일찍 멈춘다(F7)
const SCAN_ARGS = Object.freeze(['--seconds', '90', '--max-entries', '200000']);
// 계획기는 스스로 300초에서 멈추고 그때까지 센 값을 「다 세지 못함」으로 낸다. 그 값이 진단의 하한보다 훨씬 나으므로 끊지 않고 기다린다
// (11-25 이 PC: 150초에 끊자 88GB가 넘는 문서가 진단의 하한 약 15GB로 남아 시범 용량 안내가 뜨지 않았다)
const SCAN_TIMEOUT = 210000, MEASURE_TIMEOUT = 330000, MEASURE_AT_ONCE = 3;
const KNOWN = Object.freeze({ Desktop: 'desktop', Documents: 'documents', Pictures: 'pictures', Downloads: 'downloads', Music: 'music', Videos: 'videos' });
const CORE = new Set(['desktop', 'documents']);
// 작은 것만 넣는 무리의 차례(작업 폴더는 작은 것부터)
const SMALL = ['work', 'pictures', 'downloads', 'music', 'videos'];
const ORDER = ['desktop', 'documents', 'work', 'pictures', 'downloads', 'music', 'videos', 'added', 'aitool', 'ai'];
const WORK = new Set(['git_marker_name_only', 'project_manifest_name_only', 'workspace_marker_name_only', 'profile_directory_name_hint', 'explicit_root']);
// 넣지 않는 자리: 로그인 정보 · 열쇠, AI 도구와 편집기 설정, 앱이 따로 내보내야 하는 자리, 다시 만들 수 있는 것
const BLOCKED = new Set(['credential_location', 'ai_settings', 'external_manual', 'regenerable']);
// AI 도구 폴더 — 손님이 쓴 스킬 · 에이전트 · 명령이 있어 빼 둔 줄로 보인다(F4). 넣어도 구독 로그인 파일은 엔진이 어디서든 뺀다
const AI_TOOLS = new Set(['.claude', '.codex', '.gemini', '.agents']);
// 「추가 보호」로도 넣지 않는 로그인 자리(F15) — 새 백업이 안쪽을 빼는 폴더와 같은 집합이다(engine.cjs)
const LOGIN = new Set(LOGIN_DIRS);
// 사용자 폴더 맨 위에서 프로젝트로 보는 표시(진단의 project_marker와 같다, F9)
const MARK_FILES = new Set(['package.json', 'cargo.toml', 'pyproject.toml', 'requirements.txt', 'environment.yml']);
const MARK_EXT = new Set(['.sln', '.code-workspace']);

// 임시 · 정리대기 · 워크트리 폴더 — 어느 PC에나 맞는 범용 규칙만 둔다(특정 PC의 폴더 이름은 넣지 않는다, Fable 설계 검토 P1 #7).
// 이런 폴더는 말없이 지우지 않고 「빼 둔 폴더」에 까닭(temp)과 함께 보여, 손님이 원하면 「넣기」로 넣는다
const TEMP_NAMES = [/^(?:tmp|temp)(?:[-_].+)?$/i, /[-_](?:tmp|temp)$/i, /(?:^|[-_])worktrees$/i, /^(?:정리대기|.+_정리대기)$/];
const isTempOrTestName = (name) => typeof name === 'string' && TEMP_NAMES.some((re) => re.test(name));
const key = (p) => path.resolve(p).toLowerCase();
const same = (a, b) => key(a) === key(b);
const windowsPath = (p) => typeof p === 'string' && p.length <= 1024 && !p.includes('\0') && /^[A-Za-z]:\\/.test(p) && path.win32.isAbsolute(p);
const segments = (p) => path.win32.normalize(p).split('\\').slice(1).filter(Boolean);
/**
 * 찾기 기준(사용자 폴더, 그 밖이면 드라이브 뿌리) 아래 마디 가운데 임시 · 정리대기 · 워크트리 이름이 있는가. 기준 위의 마디(사용자 계정 이름이
 * temp인 PC 따위)는 보지 않는다 — 그러면 작업 폴더가 통째로 빠진다(Fable 설계 검토 P1 #7)
 */
function isTempOrTestPath(p, home = null) {
  if (typeof p !== 'string') return false;
  let parts = null;
  if (typeof home === 'string' && home.length > 0) {
    if (windowsPath(home) && /^[A-Za-z]:[\\/]/.test(p) && !p.includes('\0')) {
      // Windows 경로 — 어느 OS에서 돌려도 같게 판정한다
      const rel = path.win32.relative(path.win32.resolve(home).toLowerCase(), path.win32.resolve(p).toLowerCase());
      if (rel && !rel.startsWith('..\\') && rel !== '..' && !path.win32.isAbsolute(rel)) parts = rel.split('\\').filter(Boolean);
    } else if (process.platform !== 'win32' && home.startsWith('/') && home.length <= 1024 && !home.includes('\0') && p.startsWith('/') && !p.includes('\0')) {
      // POSIX 경로(Linux · macOS 전용) — /tmp 아래 기준이어도 기준 위 마디(tmp)를 보지 않는다
      const rel = path.posix.relative(path.posix.resolve(home), path.posix.resolve(p));
      if (rel && !rel.startsWith('../') && rel !== '..' && !path.posix.isAbsolute(rel)) parts = rel.split('/').filter(Boolean);
    }
  }
  return (parts ?? segments(p)).some(isTempOrTestName);
}
// 숨은 폴더(점으로 시작) 안과 AppData 안은 손님 작업 폴더로 세우지 않는다
const hiddenPlace = (p) => segments(p).some((s) => s.startsWith('.') || s.toLowerCase() === 'appdata');
const bytesOf = (c) => (Number.isSafeInteger(c?.stats?.logical_bytes) && c.stats.logical_bytes >= 0 ? c.stats.logical_bytes : 0);
const filesOf = (c) => (Number.isSafeInteger(c?.stats?.files) && c.stats.files >= 0 ? c.stats.files : 0);
const partialOf = (c) => Array.isArray(c?.stats?.incomplete) && c.stats.incomplete.length > 0;
/** 서로 품는 경로 가운데 바깥 것만 남긴다(entries는 {path}) */
function outermost(entries) {
  const out = [];
  for (const e of [...entries].sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))) if (!out.some((o) => contains(o.path, e.path))) out.push(e);
  return out;
}
/** 서로 품는 줄 가운데 함께 따로 설 수 있는 가장 많은 수 — 바깥 줄이 빠지면 그 안의 줄이 따로 선다(entries는 {path}) */
const widest = (entries) => outermost(entries).reduce((n, top) => n + Math.max(1, widest(entries.filter((e) => contains(top.path, e.path) && !same(top.path, e.path)))), 0);
/** 기준 폴더(corePath) 바로 아래 자식과의 포함·겹침을 O(1)로 묻는 색인 — 상한 밖 폴더가 수천 곳이어도 선형으로 끝난다(GPT r2 GA1) */
function childIndex(corePath, paths) {
  const coreNorm = normalized(corePath), sep = path.sep;
  const prefix = coreNorm.endsWith(sep) ? coreNorm : coreNorm + sep;
  let coversAll = false;
  const exact = new Set(), under = new Set(), deep = [];
  for (const raw of paths) {
    if (typeof raw !== 'string' || !raw) continue;
    const n = normalized(raw);
    if (n === coreNorm || coreNorm.startsWith(n.endsWith(sep) ? n : n + sep)) { coversAll = true; continue; }
    if (!n.startsWith(prefix)) continue;
    const rel = n.slice(prefix.length), slash = rel.indexOf(sep);
    const seg = slash < 0 ? rel : rel.slice(0, slash);
    if (!seg) continue;
    under.add(seg);
    if (slash < 0) exact.add(seg); else deep.push(n);
  }
  const segOf = (p) => { const n = normalized(p); return n.startsWith(prefix) ? n.slice(prefix.length).split(sep)[0] : null; };
  return {
    coversAll, exact, under,
    /** 목록의 어느 경로가 자식 p를 품는가(contains(e, p)) */
    containsPath(p) {
      if (coversAll) return true;
      const n = normalized(p);
      if (!n.startsWith(prefix)) return false;
      const rel = n.slice(prefix.length), slash = rel.indexOf(sep);
      if (exact.has(slash < 0 ? rel : rel.slice(0, slash))) return true;
      return slash >= 0 && deep.some((d) => n === d || n.startsWith(d + sep));
    },
    /** 목록의 어느 경로가 자식 p와 겹치는가(overlap(e, p)) */
    overlapsPath(p) { if (coversAll) return true; const s = segOf(p); return s !== null && under.has(s); },
    /** 목록의 어느 경로가 자식 p 안에 있는가(contains(p, e)) */
    insidePath(p) { const s = segOf(p); return s !== null && under.has(s); },
  };
}

const row = (p, kind, c, extra = {}) => ({ path: p, kind, bytes: c ? bytesOf(c) : null, files: c ? filesOf(c) : null, partial: c ? partialOf(c) : true, measured: false, on: false, why: null, inner: null, grouped: 0, ...extra });

/**
 * 진단 결과(inventory.json)와 사용자 폴더 맨 위에서 찾은 프로젝트(extra)로 범위의 줄을 고른다. 디스크를 보지 않는 순수 함수다.
 * 크기는 진단이 센 하한이고 넣기는 아직 정하지 않는다(decide). 줄: { path, kind, bytes, files, partial, measured, on, why, inner, grouped }
 */
function pickRange(inventory, { forbidden = [], extra = [], home = null } = {}) {
  if (!inventory || !Array.isArray(inventory.candidates) || inventory.candidates.length > 5000) throw new Error('진단 결과를 읽지 못했습니다.'); // find()가 받아 「다 읽지 못했습니다」로 남긴다 — 부호를 내도 받는 곳이 없다(GPT P2)
  const all = inventory.candidates.filter((c) => windowsPath(c?.path?.raw) && typeof c.category === 'string' && Array.isArray(c.evidence));
  const blocked = [...all.filter((c) => BLOCKED.has(c.category)).map((c) => c.path.raw), ...forbidden.filter((p) => typeof p === 'string')];
  // 부모로 묶지 않는 자리 — 로그인 · 설정 · 따로 내보낼 자리(다시 만들 수 있는 폴더는 엔진이 백업에서 빼므로 묶어도 된다)
  const guard = [...all.filter((c) => BLOCKED.has(c.category) && c.category !== 'regenerable').map((c) => c.path.raw), ...forbidden.filter((p) => typeof p === 'string')];
  const near = (p) => forbidden.some((f) => typeof f === 'string' && overlap(f, p));
  const present = all.filter((c) => c.state === 'present');

  // 알려진 폴더 — 서로 품어도 모두 둔다. 바깥 줄이 커서 빠져도 안쪽의 바탕화면 · 문서는 남아야 하고, 둘 다 넣으면 안쪽 줄은
  // 「함께 지킵니다」가 된다(GPT GA4). 드라이브 전체로 옮긴 폴더는 넣지 않고 그 까닭을 보인다(F11)
  const known = [];
  for (const c of present) {
    const name = c.evidence.map((e) => /^known_folder_(\w+)$/.exec(e)?.[1]).find((n) => n && KNOWN[n]);
    if (name && !known.some((k) => same(k.path, c.path.raw))) known.push({ path: c.path.raw, kind: KNOWN[name], c, whole: segments(c.path.raw).length < 1 || near(c.path.raw) });
  }
  // 넣지 않는 드라이브 전체 줄은 다른 줄을 가리지 않는다(GA4)
  const inKnown = (p) => known.some((k) => !k.whole && (contains(k.path, p) || contains(p, k.path)));
  // 찾아낸 작업 폴더와 AI 모델 · 자료 폴더
  const fromScan = present.flatMap((c) => {
    if (c.category !== 'irreplaceable' || c.evidence.some((e) => e.startsWith('known_folder_'))) return [];
    const work = c.evidence.some((e) => WORK.has(e)), ai = c.evidence.includes('ai_directory_name_hint');
    return work || ai ? [{ path: c.path.raw, kind: work ? 'work' : 'ai', c }] : [];
  });
  const fromHome = extra.filter((p) => windowsPath(p)).map((p) => ({ path: p, kind: 'work', c: null }));
  // 사용자 폴더 맨 위의 프로젝트는 homeProjects가 숨은 이름과 AppData를 이미 걸렀다 — 사용자 폴더가 놓인 자리로 다시 거르지 않는다(GA15)
  // 새 백업이 통째로 빼는 자리(node_modules 안 · 로그인 폴더)는 줄로 세우지 않는다 — 넣으면 빈 폴더로 성공한다(Fable 설계 검토 자리 1)
  // 임시 · 정리대기 · 워크트리 자리의 작업 폴더는 넣지 않고 「빼 둔 폴더」에 까닭(temp)과 함께 보인다 — 찾기 기준(사용자 폴더 · 드라이브 뿌리)
  // 아래의 마디만 본다(사용자 계정 이름이 temp여도 작업 폴더가 통째로 빠지지 않게, Fable 설계 검토 P1 #7)
  const scratch = ({ path: p, kind }) => kind === 'work' && isTempOrTestPath(p, home);
  const found = outermost([...fromScan, ...fromHome].filter((e) => segments(e.path).length >= 1 && (!e.c || !hiddenPlace(e.path)) && !skippedPlace(e.path) && !inKnown(e.path) && !near(e.path) && !blocked.some((b) => contains(b, e.path))));
  // AI 도구 폴더(사용자 폴더 바로 아래의 .claude 등)
  const tools = present.filter((c) => c.category === 'ai_settings' && AI_TOOLS.has(path.win32.basename(c.path.raw).toLowerCase()) && !near(c.path.raw)).map((c) => ({ path: c.path.raw, kind: 'aitool', c }));
  let rows = [...known, ...found, ...tools].map((e) => row(e.path, e.kind, e.c, e.whole ? { why: 'whole' } : scratch(e) ? { temp: true } : {}));

  // 24곳 상한: 빼 둔 채 보이는 AI 폴더부터 큰 것을 덜고, 다음은 임시 폴더, 그래도 넘치면 작업 폴더를 같은 부모끼리 묶는다
  let more = 0;
  const over = () => rows.length - LIST_MAX;
  while (over() > 0 && rows.some((r) => r.kind === 'ai')) { const ai = rows.filter((r) => r.kind === 'ai').sort((a, b) => b.bytes - a.bytes)[0]; rows = rows.filter((r) => r !== ai); more++; }
  while (over() > 0 && rows.some((r) => r.temp)) { const t = rows.filter((r) => r.temp).sort((a, b) => (b.bytes || 0) - (a.bytes || 0))[0]; rows = rows.filter((r) => r !== t); more++; }
  while (over() > 0) {
    const groups = new Map();
    for (const r of rows.filter((x) => x.kind === 'work' && !x.temp)) {
      const parent = path.win32.dirname(r.path);
      if (segments(parent).length < 1 || hiddenPlace(parent) || inKnown(parent) || near(parent) || guard.some((b) => overlap(b, parent)) || isTempOrTestPath(parent, home)) continue;
      // 사용자 폴더 뿌리(알려진 폴더의 부모)로는 묶지 않고, 작업 폴더가 아닌 줄을 품는 부모로도 묶지 않는다(F13)
      if (known.some((k) => same(path.win32.dirname(k.path), parent)) || rows.some((x) => x.kind !== 'work' && contains(parent, x.path))) continue;
      groups.set(key(parent), [...(groups.get(key(parent)) || []), r]);
    }
    const best = [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length)[0];
    if (!best) break;
    const parent = path.win32.dirname(best[0].path);
    rows = rows.filter((r) => !best.includes(r) && !contains(parent, r.path));
    // 묶은 부모의 크기는 계획기가 센 뒤에만 넣기를 정한다(F13)
    rows.push(row(parent, 'work', null, { grouped: best.reduce((n, r) => n + (r.grouped || 1), 0) }));
  }
  while (over() > 0) { const w = rows.filter((r) => r.kind === 'work').sort((a, b) => (b.bytes || 0) - (a.bytes || 0))[0]; if (!w) break; rows = rows.filter((r) => r !== w); more++; }

  // 큰 폴더의 가장 큰 안쪽 프로젝트(그 줄을 빼고 안의 폴더만 고를지 정하게)
  for (const r of rows) {
    const inner = present.filter((c) => c.category === 'irreplaceable' && !c.evidence.some((e) => e.startsWith('known_folder_')) && !same(c.path.raw, r.path) && contains(r.path, c.path.raw) && bytesOf(c) >= INNER)
      .sort((a, b) => bytesOf(b) - bytesOf(a))[0];
    if (inner) r.inner = { name: path.win32.basename(inner.path.raw), bytes: bytesOf(inner), partial: partialOf(inner) };
  }
  // blocked: 바탕화면 · 문서 안의 폴더를 세울 때도 넣지 않는 자리(로그인 · 설정 · 엔진 폴더)
  // guard: 안쪽에 두어도 그 부모까지 세우지 않는 자리(로그인 · 설정 · 따로 내보낼 자리 — 다시 만들 수 있는 것은 빼고, GPT GA3)
  return { folders: sortRows(rows), more, complete: inventory.scan_complete === true, blocked: [...new Set(blocked)], guard: [...new Set(guard)] };
}
const sortRows = (rows) => rows.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || ((a.kind === 'work' || a.kind === 'ai') ? (a.bytes || 0) - (b.bytes || 0) : 0) || a.path.localeCompare(b.path));

/** 예산과 상관없이 그 줄을 빼 둘 까닭(세는 중 · 다 세지 못함 · 20GB 넘음 · AI 폴더) — 없으면 null */
function ownReason(r) {
  if (r.kind === 'ai' || r.kind === 'aitool') return r.kind;
  if (!SMALL.includes(r.kind)) return null;
  // 임시 · 정리대기 · 워크트리 폴더는 손님이 넣기 전에는 빼 둔다(세지도 않는다 — wantsMeasure)
  if (r.temp) return 'temp';
  if (!r.measured) return 'measuring';
  if (r.partial) return 'unsure';
  // 큰 바탕화면 · 문서 안의 폴더는 예산의 절반(40GB)까지 받는다 — 20 ~ 35GB 핵심 보관함 폴더도 저절로 들어오게
  if (r.bytes > (r.parentCore ? CORE_CHILD_BIG : BIG)) return 'big';
  return null;
}
/**
 * 넣기를 정한다: 바탕화면 · 문서는 늘(끝까지 세어 80GB가 넘으면 빼 두고 안의 폴더 줄로 넣는다, big_core), 나머지는 계획기가 끝까지 세어 20GB 이하이고 80GB 예산 안일 때만(다 세지 못하면 빼 둔다, F2),
 * AI 모델 폴더와 AI 도구 폴더는 보이기만 한다. 손님이 넣고 뺀 것(choices — 경로를 소문자로 한 열쇠)이 먼저다: 뺀 줄은 예산에 들지 않고,
 * 넣은 줄은 먼저 예산에 든다. 그래서 큰 문서를 빼면 그 자리에 작은 폴더들이 들어온다. 새 줄을 돌려준다
 */
function decide(rows, choices = {}) {
  const out = rows.map((r) => ({ ...r, on: false, why: r.why === 'whole' || r.why === 'unreadable' ? r.why : null }));
  const chosen = (r) => choices[key(r.path)];
  const open = out.filter((r) => !r.why);
  for (const r of open.filter((x) => chosen(x) === false)) r.why = ownReason(r) || 'user';
  // 큰 바탕화면 · 문서 안의 줄 — 그 안에서 세운 줄과, 이미 지키는 「추가 보호」 줄처럼 그 안에 있는 줄(드라이브 전체 · 열리지 않음은 빼고, GPT GA6)
  const kidsOf = (core) => out.filter((c) => !same(c.path, core.path) && contains(core.path, c.path) && c.why !== 'whole' && c.why !== 'unreadable');
  const userDropped = (c, core) => !!c.parentCore && same(c.parentCore, core.path) && chosen(c) === false;
  // 안에 실제로 넣을 수 있는(또는 넣은 · 세는 중인) 줄이 있는가 — 큰 줄(big) · 다 세지 못한 줄 · 넣기 전의 임시 폴더뿐이면 아니다(GPT GA7).
  // 손님이 안의 줄을 직접 뺀 것도 고른 것으로 본다 — 그 바탕화면 · 문서를 멋대로 다시 넣지 않게
  const canHold = (core) => kidsOf(core).some((c) => chosen(c) === true || (c.kind === 'added' && chosen(c) !== false)
    || (chosen(c) === undefined && (!ownReason(c) || ownReason(c) === 'measuring')) || userDropped(c, core));
  // 이미 지키는 「추가 보호」 줄도 넣기를 함께 정해 예산에 든다(GPT GA5)
  for (const r of open.filter((x) => chosen(x) === true || ((CORE.has(x.kind) || x.kind === 'added') && chosen(x) === undefined))) {
    // 끝까지 세어 80GB가 넘는 바탕화면 · 문서는 손님이 넣기 전에는 통째로 넣지 않는다 — 안의 폴더가 줄로 서서 예산 안에서 들어온다.
    // 안에 넣을 줄이 하나도 없으면(파일만 있거나 읽지 못함 · 큰 폴더뿐) 빼지 않는다 — 그대로 넣어 시범 용량 안내가 정직하게 뜨게(Fable 설계 검토 P0 #1 · GPT GA7)
    if (chosen(r) === undefined && bigCore(r) && canHold(r)) { r.why = 'big_core'; continue; }
    r.on = true;
  }
  // 예산은 넣은 줄의 합으로 잰다 — 서로 품는 줄은 바깥 것만 센다(GA4)
  for (const kind of SMALL) {
    for (const r of open.filter((x) => x.kind === kind && chosen(x) === undefined).sort((a, b) => (a.bytes || 0) - (b.bytes || 0))) {
      r.why = ownReason(r);
      if (r.why) continue;
      r.on = true;
      if (totals(out).bytes > BUDGET) { r.on = false; r.why = 'budget'; }
    }
  }
  // 안의 줄이 모두 예산에 밀려 하나도 들어오지 않았으면 「안의 하위 폴더를 골랐습니다」가 거짓이 된다 — 예산 까닭으로 고친다(GPT GA7)
  for (const r of out.filter((x) => x.why === 'big_core')) {
    if (!kidsOf(r).some((c) => c.on === true || c.why === 'measuring' || userDropped(c, r))) r.why = 'budget';
  }
  for (const r of open.filter((y) => (y.kind === 'ai' || y.kind === 'aitool') && chosen(y) === undefined)) r.why = r.kind;
  return out;
}

/** 계획기가 센 크기가 예산(80GB)을 넘는 바탕화면 · 문서 줄인가 */
const bigCore = (r) => CORE.has(r.kind) && r.measured === true && Number.isSafeInteger(r.bytes) && r.bytes > BUDGET;

/** 범위 줄의 합(넣은 것만, 서로 품으면 바깥 것만). partial이면 다 세지 못한 줄이 있다 */
function totals(folders) {
  const on = outermost(folders.filter((f) => f.on));
  return { bytes: on.reduce((n, f) => n + (Number.isSafeInteger(f.bytes) ? f.bytes : 0), 0), files: on.reduce((n, f) => n + (Number.isSafeInteger(f.files) ? f.files : 0), 0),
    partial: on.some((f) => f.partial || !f.measured || !Number.isSafeInteger(f.bytes)), count: on.length };
}

/**
 * 지금 지키는 폴더(current)를 새 목록(next)으로 바꿀 때의 차이 — removing: 새 목록의 어느 폴더에도(같거나 품는 폴더로) 들지 않는 지금 폴더,
 * adding: 지금 폴더 어느 것에도 들지 않는 새 폴더. 경로는 엔진과 같은 길(contains, 대소문자 무시)로 견준다. 화면과 워커가 함께 쓴다(Fable 설계 검토 P2)
 */
function sourceDiff(current, next) {
  const a = (Array.isArray(current) ? current : []).filter((p) => typeof p === 'string'), b = (Array.isArray(next) ? next : []).filter((p) => typeof p === 'string');
  return { removing: a.filter((o) => !b.some((n) => contains(n, o))), adding: b.filter((n) => !a.some((o) => contains(o, n))) };
}

/** 실행 파일 하나를 창 없이 돌리고 표준 출력을 받는다(끝내기 · 시간 넘김 · 출력 상한) */
function run(executable, args, { input, timeoutMs, onChild } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(executable, args, { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { reject(e); return; }
    onChild?.(child, true);
    let output = '', error = '', bytes = 0, large = false;
    const decoder = new StringDecoder('utf8');
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (b) => { bytes += b.length; output += decoder.write(b); if (bytes > 4 * 1024 * 1024) { large = true; child.kill(); } });
    child.stderr.setEncoding('utf8'); child.stderr.on('data', (b) => { error = (error + b).slice(-2000); });
    child.on('error', (e) => { clearTimeout(timer); onChild?.(child, false); reject(e); });
    child.stdin.on('error', () => {});
    // 프로세스가 끝났는데 출력 연결이 열려 있으면 그 자식이 물려받아 붙든 것이다 — 진단이 띄운 Windows PowerShell(Get-AppxPackage)이
    // 그랬다. 'close'가 그 자식이 끝날 때까지 오지 않아 창 닫기가 늦었다(CI backup 갈래 21 ~ 36초, 이 PC 3.7초 — QA 「창 닫기가 진단의
    // PowerShell을 기다리던 것」). 끝난 뒤 정한 때에 연결을 닫는다: 끊은 것(창 닫기 · 시간 넘김 · 출력 상한)은 0.2초, 스스로 끝난 것은 남은
    // 출력을 다 읽도록 2초. 그 자식이 계속 써도 미루지 않는다(GPT r2 GA1). 남은 자식은 스스로 끝나고, 창 앱은 끝낼 때 워커의 작업 개체째 거둔다
    let quiet = null;
    child.once('exit', () => { quiet = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); }, child.killed ? 200 : 2000); quiet.unref(); });
    child.on('close', (code) => { clearTimeout(timer); clearTimeout(quiet); onChild?.(child, false); output += decoder.end(); if (code !== 0 || large) reject(Object.assign(new Error(error.trim() || `exit ${code}`), { exitCode: code })); else resolve(output); });
    child.stdin.end(input === undefined ? undefined : JSON.stringify(input));
  });
}

/** 한 단계 아래 폴더에 프로젝트 표시가 있는가(.git, package.json 등 — 이름만 본다) */
async function marked(dir) {
  let names;
  try { names = await fs.readdir(dir, { withFileTypes: true }); } catch { return false; }
  return names.slice(0, 2000).some((d) => (d.name.toLowerCase() === '.git') || (d.isFile() && (MARK_FILES.has(d.name.toLowerCase()) || MARK_EXT.has(path.extname(d.name).toLowerCase()))));
}
/**
 * 사용자 폴더 맨 위의 프로젝트(F9): 맨 위 폴더 자체나 그 바로 아래에 프로젝트 표시가 있으면 맨 위 폴더를 작업 폴더로 낸다.
 * 숨은 폴더 · AppData · OneDrive · 알려진 폴더(와 그것을 품은 폴더)는 보지 않는다. 연결 폴더는 따라가지 않는다
 */
async function homeProjects(home, knownPaths = []) {
  let top;
  try { top = await fs.readdir(home, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const d of top.slice(0, 300)) {
    const n = d.name, low = n.toLowerCase();
    // 사용자 폴더에서 잘못 깐 node_modules는 프로젝트가 아니다(Fable 설계 검토 자리 1)
    if (!d.isDirectory() || d.isSymbolicLink() || n.startsWith('.') || low === 'appdata' || low === 'node_modules' || low.startsWith('onedrive')) continue;
    const p = path.join(home, n);
    if (knownPaths.some((k) => contains(p, k) || contains(k, p))) continue;
    if (await marked(p)) { out.push(p); continue; }
    let kids; try { kids = await fs.readdir(p, { withFileTypes: true }); } catch { continue; }
    for (const k of kids.slice(0, 200)) { if (k.isDirectory() && !k.isSymbolicLink() && !k.name.startsWith('.') && await marked(path.join(p, k.name))) { out.push(p); break; } }
    if (out.length >= 20) break;
  }
  return out;
}

class FirstRange {
  /**
   * root: 엔진 상태 폴더(range.json) · work: 진단 보고서를 잠깐 둘 폴더 · forbidden(): 엔진 폴더와 다른 백업 저장소 ·
   * inventoryPath · plannerPath: 엔진에 실린 진단 · 계획기 · exec: 시험이 갈아 끼우는 실행기 · home: 사용자 폴더
   */
  constructor({ root, work = null, inventoryPath, plannerPath, forbidden = () => [], exec = run, now = () => Date.now(), home = os.homedir() }) {
    Object.assign(this, { root: path.resolve(root), work: work ? path.resolve(work) : null, inventoryPath, plannerPath, forbidden, exec, now, home });
    this.file = path.join(this.root, 'range.json');
    this.data = null; this.status = 'idle'; this.error = null; this.children = new Set(); this.closing = false; this.finding = null; this.measuring = new Set(); this.queue = []; this.active = 0;
    // 찾기 세대 — 찾기를 새로 띄우면 올린다. 그 전에 띄운 크기 세기의 답은 버리고 다시 센다(Fable 설계 검토 P1 #4 · #5)
    this.scanGen = 0;
    // 안의 폴더를 세우는 중인 큰 바탕화면 · 문서(다 세운 것은 범위 파일의 expandedCores에 적어 다시 열어도 남는다) · 진단이 넣지 말라고 한 자리
    this.expanding = new Set(); this.blocked = []; this.guard = [];
    // 이미 보호 중인 PC가 지금 지키는 폴더(syncCurrent) — 범위에 넣음으로 심고, 바꿀 때 빠질 폴더(removing)를 센다
    this.current = null;
    // 「보호 시작」 때 없던 넣은 폴더(뽑은 외장 드라이브 따위) — 손님이 뺀 것이 아니므로 고른 것에 적지 않고, 다시 찾거나 다시 넣을 때까지 빼 둔다(GA13)
    this.gone = new Set();
    this.onChange = () => {};
  }
  /** 띄운 진단 · 계획기를 기억한다. 창을 닫는 중에 막 뜬 것은 바로 끊는다(GA11) */
  track(child, alive) {
    if (!alive) { this.children.delete(child); return; }
    this.children.add(child);
    if (this.closing) { try { child.kill(); } catch { } }
  }
  async open() {
    try {
      const d = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (d?.v === 2 && Array.isArray(d.folders) && Array.isArray(d.added) && d.choices && typeof d.choices === 'object') this.data = d;
    } catch { /* 없거나 깨졌으면 다시 찾는다 */ }
    // 앞서 도중에 끝난 진단이 남긴 보고서 폴더(경로와 프로그램 목록이 든다)를 지운다(F14)
    for (const base of new Set([this.work || this.root, this.root])) {
      try { for (const n of await fs.readdir(base)) if (/^range-scan-[0-9a-f-]{36}$/.test(n)) await fs.rm(path.join(base, n), { recursive: true, force: true }).catch(() => {}); } catch { }
    }
    if (this.data) {
      if (!Array.isArray(this.data.expandedCores)) this.data.expandedCores = [];
      // 앞 판이 「추가 보호」 줄에 적던 current는 이제 folders()가 그때그때 붙인다(CA1)
      for (const a of this.data.added) delete a.current;
      if (Array.isArray(this.data.blocked)) this.blocked = this.data.blocked.filter((p) => typeof p === 'string');
      // 예전 범위 파일에는 guard가 없다 — blocked로 대신 막는다(다시 만들 수 있는 자리까지 막혀도 안전한 쪽이다)
      this.guard = Array.isArray(this.data.guard) ? this.data.guard.filter((p) => typeof p === 'string') : this.blocked;
      this.settleChoices(await this.forbiddenNow()); this.status = this.data.failed ? 'failed' : 'ready'; this.error = this.data.failed || null;
    }
    // 세다 만 줄은 다시 센다
    for (const f of [...(this.data?.folders || []), ...(this.data?.added || [])]) if (this.wantsMeasure(f)) this.measure(f.path);
    // 80GB가 넘는다고 다 센 바탕화면 · 문서인데 안의 폴더를 다 세우기 전에 창이 닫혔으면 이어서 세운다(Fable 설계 검토 P0 #1 — 다시 열어도 잃지 않게)
    for (const f of this.data?.folders || []) {
      const k = key(f.path);
      // 앞 판은 세우지 않은 안 폴더 경로(omitted)를 다 적지 않았다 — 한 번 다시 세워 전체 경로를 채우게 표시를 걷는다(GPT r4 GA1 · Claude CA1)
      if (bigCore(f) && (!Array.isArray(f.omitted) || f.omittedExtra > 0)) this.data.expandedCores = this.data.expandedCores.filter((x) => x !== k);
      if (bigCore(f) && this.data.choices[k] !== true && !this.data.expandedCores.includes(k)) this.expandLater(f);
    }
  }
  /** 큰 바탕화면 · 문서의 안 폴더를 뒤에서 세운다. 그동안은 그 줄을 「세는 중」으로 두어 「보호 시작」이 풀리지 않게 한다 */
  expandLater(core) {
    const k = key(core.path);
    if (this.measuring.has(k) || this.closing) return;
    this.measuring.add(k);
    void this.expandCore(core).catch(() => {}).finally(() => {
      this.measuring.delete(k);
      // 세우는 사이 새로 찾아 이 줄의 measured가 지워졌으면 measure가 「세는 중」에 막혀 건너뛰었다 — pump처럼 다시 센다(Fable F5)
      const again = this.closing || !this.data ? null : [...this.data.folders, ...this.data.added].find((f) => same(f.path, core.path) && this.wantsMeasure(f));
      if (again) this.measure(again.path);
      this.onChange();
    });
  }
  /** 다시 찾을 때인가 — 범위가 없거나 하루가 지났거나 앞서 실패했다(찾는 중이면 아니다) */
  stale() { return !this.finding && (!this.data?.at || !(this.now() - Date.parse(this.data.at) < DAY) || !!this.data.failed); }
  /** 손님이 「넣기」를 누르기 전인 확인할 줄인가(settleChoices) — 같은 폴더가 미리 채운 줄로도 있으면 함께 세지 않는다 */
  asked(p) { return this.data?.choices[key(p)] === false && this.data.added.some((a) => a.asked && same(a.path, p)); }
  // AI 폴더와 임시 폴더는 손님이 넣은 뒤에만 센다
  wantsMeasure(f) { return !f.measured && f.why !== 'whole' && f.why !== 'unreadable' && !this.asked(f.path) && (f.kind !== 'ai' && f.kind !== 'aitool' && !f.temp || this.data?.choices[key(f.path)] === true); }
  folders() {
    const d = this.data; if (!d) return [];
    const current = new Set((this.current || []).map(key));
    const added = d.added.map((a) => ({ path: a.path, kind: 'added', bytes: a.bytes ?? null, files: a.files ?? null, partial: !!a.partial, measured: !!a.measured, unknown: !!a.unknown, ...(current.has(key(a.path)) ? { current: true } : {}), on: true, why: null, inner: null, grouped: 0 }));
    // 넣기는 손님이 넣고 뺀 것과 함께 정한다(decide). 「추가 보호」 줄은 늘 넣음이고 손님이 빼면 빠진다
    // 「추가 보호」 줄도 함께 넘겨 이미 지키는 폴더의 크기가 80GB 예산에 들게 한다(GPT GA5)
    const list = decide([...d.folders.filter((f) => !added.some((a) => same(a.path, f.path))), ...added], d.choices)
      .map((f) => ({ ...f, measuring: this.measuring.has(key(f.path)) }));
    // 세우지 않은 안 폴더 수는 지금 목록과 실제 누락 경로(omitted)를 대조해 센다 — 「추가 보호」로 넣으면 바로 줄고 빼면 다시 늘며,
    // 스캔 뒤 새로 만든 폴더나 이미 추천된 폴더를 더해도 오차감하지 않는다(GPT GA1 · r5 GA1 · Claude r5 CA1). 경로 목록은 화면에 넘기지 않는다
    for (const f of list) {
      if (Array.isArray(f.omitted)) {
        const idx = childIndex(f.path, list.filter((x) => x !== f && x.why !== 'whole').map((x) => x.path));
        const remain = idx.coversAll ? 0 : f.omitted.filter((p) => !idx.containsPath(p)).length;
        if (remain > 0) f.more = remain; else delete f.more;
      }
      delete f.omitted; delete f.omittedExtra;
    }
    for (const f of list) if (f.on && this.gone.has(key(f.path))) Object.assign(f, { on: false, why: 'gone' });
    // 엔진의 폴더 검사는 30곳까지다(GA8 · r2 GA5 · r3 GA3). 넘치면 손님이 고르지 않고 저절로 넣은 작은 것만 넣는 무리를 큰 것부터 뺀다.
    // 바탕화면 · 문서와 손님이 고른 줄은 빼지 않는다 — 그래도 넘치면 「보호 시작」이 RANGE_FULL로 멈춰 손님이 고른다(blocker, Fable 설계 검토 자리 2)
    while (totals(list).count > ON_MAX) {
      const r = list.filter((f) => f.on && SMALL.includes(f.kind) && d.choices[key(f.path)] === undefined).sort((a, b) => (b.bytes || 0) - (a.bytes || 0))[0];
      if (!r) break;
      Object.assign(r, { on: false, why: 'full' });
    }
    // 넣은 줄 안의 줄은 그 줄과 함께 올라간다 — 손님이 뺐거나 저절로 빠진 줄도 그대로 「함께 지킵니다」로 보인다(GA5)
    const holders = list.filter((f) => f.on);
    for (const f of list) {
      const holder = f.why === 'whole' || f.why === 'unreadable' || f.why === 'gone' ? null : holders.find((o) => o !== f && contains(o.path, f.path) && !same(o.path, f.path));
      f.within = holder ? holder.path : null;
      if (holder) Object.assign(f, { on: true, why: null });
    }
    return sortRows(list);
  }
  state() {
    const folders = this.folders();
    // 넣기를 정하는 줄(바탕화면 · 문서 · 작은 것만 넣는 무리)과 넣은 줄을 세는 동안은 「세는 중」이다(진단이 실패한 뒤 더한 폴더도)
    const measuring = this.status !== 'scanning' && folders.some((f) => f.measuring && (f.on || CORE.has(f.kind) || SMALL.includes(f.kind)));
    // 이미 보호 중인 PC면 지금 지키는 폴더와 견준 차이를 엔진이 센다 — 화면이 경로를 따로 견주지 않게(Fable 설계 검토 P2)
    const diff = Array.isArray(this.current) && this.status !== 'scanning' && this.data?.at ? sourceDiff(this.current, outermost(folders.filter((f) => f.on)).map((f) => f.path)) : null;
    return { status: this.status, measuring, at: this.data?.at || null, complete: typeof this.data?.complete === 'boolean' ? this.data.complete : null, error: this.error, more: this.data?.more || 0,
      folders, total: totals(folders), cap: CAP, budget: BUDGET, stop: STOP,
      ...(Array.isArray(this.current) ? { current: [...this.current], removing: diff ? diff.removing : [], adding: diff ? diff.adding : [], same: !!diff && !diff.removing.length && !diff.adding.length } : {}) };
  }
  /**
   * 이미 보호 중인 PC가 지금 지키는 폴더(엔진 설정의 sources)를 범위에 넣음으로 심는다(Fable 설계 검토 P1 #2). 미리 채운 줄에 있으면 그 줄을 넣고,
   * 없으면 더한 줄로 보인다. 이번 편집에서 손님이 「빼기」를 누른 폴더는 그대로 빼 둔다. 지키는 폴더가 바뀌면(설정 서랍의 더하기 · 빼기)
   * 앞서 심은 것 가운데 더는 지키지 않는 것을 걷는다. 같은 목록이면 아무것도 하지 않는다. 범위를 아직 찾지 않았으면 다 찾은 뒤 심는다(find)
   */
  syncCurrent(sources) {
    const list = Array.isArray(sources) ? [...new Map(sources.filter(windowsPath).map((p) => [key(p), p])).values()] : null;
    this.current = list;
    const d = this.data;
    if (!list || !d?.at) return false;
    const sig = list.map(key).sort().join('\n');
    if (d.seededSig === sig) return false;
    const before = d.seeded && typeof d.seeded === 'object' ? d.seeded : {}, seeded = {};
    for (const k of Object.keys(before)) {
      if (list.some((p) => key(p) === k)) continue;
      // 더는 지키지 않는 폴더 — 심은 「넣음」과 심으며 더한 줄을 걷는다(손님이 그사이 뺐으면 그 「뺌」은 둔다)
      if (d.choices[k] === true) delete d.choices[k];
      // 「추가 보호」로 넣고 적용한 줄도 걷는다 — 남으면 넣음으로 되살아난다(GPT GA4)
      d.added = d.added.filter((a) => key(a.path) !== k);
    }
    for (const p of list) {
      const k = key(p); seeded[k] = true;
      // 앞서 심은 폴더를 이번 편집에서 손님이 뺐으면 그대로 둔다. 새로 지키게 된 폴더는 예전의 「뺌」보다 지금 지키는 것이 앞선다
      if (before[k] && d.choices[k] === false) continue;
      d.choices[k] = true;
      if (d.folders.some((f) => same(f.path, p) && f.why !== 'whole' && f.why !== 'unreadable') || d.added.some((a) => same(a.path, p))) {
        for (const a of d.added) if (same(a.path, p)) delete a.asked;
        continue;
      }
      d.added.push({ path: p, bytes: null, files: null, partial: true, measured: false });
    }
    d.seeded = seeded; d.seededSig = sig;
    void this.save().catch(() => {});
    for (const f of [...d.folders, ...d.added]) if (list.some((p) => same(p, f.path)) && this.wantsMeasure(f)) this.measure(f.path);
    return true;
  }
  /** 범위 파일 쓰기는 한 줄로 세운다 — 더하기와 크기 세기가 함께 쓰면 Windows의 바꿔 넣기가 EPERM으로 실패한다. 쓸 때의 최신 범위를 쓴다 */
  save() {
    const write = async () => { await fs.mkdir(this.root, { recursive: true }); await atomic(this.file, JSON.stringify(this.data)); };
    const next = (this.saving || Promise.resolve()).catch(() => {}).then(write);
    this.saving = next;
    return next;
  }
  /**
   * target까지 넣을 때 30곳에 세는 수(r4 GA3) — 저절로 빠지고 들어오는 줄이 손님이 고른 줄과 같은 한도를 쓰게 한다. 두 수의 큰 쪽이다.
   * 하나는 지금 이 줄을 넣으면 선 곳 수다(저절로 넣은 작은 무리도 센다). 하나는 손님이 넣은 줄과 바탕화면 · 문서가 어느 조합으로 남아도
   * 따로 설 수 있는 가장 많은 수다 — 찾을 수 없거나 열리지 않아 지금 빠져 있는 줄도 다시 꽂으면 들어오고, 바깥 줄이 빠지면(손님이 빼거나,
   * 찾을 수 없거나, 다시 세어 저절로 빠지거나) 안쪽 줄이 따로 선다(Fable 설계 검토 P2 · 0.7.5 GPT GA3). 아직 찾지 못했거나 드라이브 전체라
   * 넣을 수 없는 바탕화면 · 문서는 자리를 남겨 둔다. 저절로 넣은 작은 무리는 folders()가 양보시키므로 뒤의 수에 넣지 않는다
   */
  claimed(list, target) {
    const { folders, choices } = this.data;
    const chosen = (f) => same(f.path, target) || choices[key(f.path)];
    const all = list.some((f) => same(f.path, target)) ? list : [...list, { path: target, kind: 'added', on: true }];
    const now = totals(all.map((f) => (same(f.path, target) ? { ...f, on: true } : f))).count;
    const may = all.filter((f) => f.why !== 'whole' && (chosen(f) === true || (chosen(f) === undefined && (CORE.has(f.kind) || f.kind === 'added'))));
    return Math.max(now, widest(may)) + [...CORE].filter((k) => !folders.some((f) => f.kind === k && f.why !== 'whole')).length;
  }
  blank() { return { v: 2, at: null, complete: null, failed: null, more: 0, folders: [], added: [], choices: {} }; }
  /** 진단을 뒤에서 돌린다. 도는 진단은 하나뿐이다(F14) */
  find() {
    if (this.finding) return this.finding;
    if (this.closing) return Promise.resolve(this.state());
    // 새 세대 — 이보다 앞서 띄운 크기 세기의 답은 버린다(pump)
    this.scanGen++;
    this.status = 'scanning'; this.error = null; this.onChange();
    this.finding = (async () => {
      const base = this.work || this.root, out = path.join(base, `range-scan-${crypto.randomUUID()}`);
      try {
        await fs.mkdir(base, { recursive: true });
        // 폴더를 만드는 사이 창을 닫았으면 진단을 띄우지 않는다(GA11)
        if (this.closing) throw new Error('closing');
        await this.exec(this.inventoryPath, ['--output', out, ...SCAN_ARGS], { timeoutMs: SCAN_TIMEOUT, onChild: (c, alive) => this.track(c, alive) });
        const stat = await fs.lstat(path.join(out, 'inventory.json'));
        if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error('진단 결과가 너무 큽니다.');
        const inventory = JSON.parse(await fs.readFile(path.join(out, 'inventory.json'), 'utf8'));
        const forbidden = await this.forbiddenNow();
        const knownPaths = (inventory.candidates || []).filter((c) => c?.evidence?.some?.((e) => /^known_folder_/.test(e)) && windowsPath(c?.path?.raw)).map((c) => c.path.raw);
        const picked = pickRange(inventory, { forbidden, extra: await homeProjects(this.home, knownPaths), home: this.home });
        const folders = await this.checked(picked.folders, forbidden);
        // 손님이 넣은 줄을 이번 진단이 놓쳤으면(시간 제한 따위) 그 줄을 그대로 둔다(GA6)
        const kept = (this.data?.folders || []).filter((o) => this.data.choices[key(o.path)] === true && o.why !== 'whole' && !folders.some((n) => same(n.path, o.path)));
        folders.push(...await this.checked(kept.map((o) => ({ ...o, why: null })), forbidden));
        if (this.closing) return this.state();
        // 하루가 지났으므로 모든 줄의 크기를 다시 센다 — 「추가 보호」로 더한 줄도(GA7)
        for (const f of folders) { f.measured = false; delete f.more; delete f.omitted; delete f.omittedExtra; }
        // 새로 찾았으므로 큰 바탕화면 · 문서의 안 폴더도 다시 세운다(expandedCores를 비운다). 넣지 말라고 한 자리는 범위 파일에도 적는다
        this.blocked = picked.blocked || []; this.guard = picked.guard || [];
        this.data = { ...(this.data || this.blank()), at: new Date(this.now()).toISOString(), complete: picked.complete, failed: null, more: picked.more, folders, expandedCores: [], blocked: this.blocked, guard: this.guard };
        for (const a of this.data.added) a.measured = false;
        this.gone.clear();
        // 이미 보호 중인 PC면 지금 지키는 폴더를 넣음으로 심는다(Fable 설계 검토 P1 #2)
        if (this.current) { this.data.seededSig = null; this.syncCurrent(this.current); }
        this.settleChoices(forbidden);
        await this.save(); this.status = 'ready';
        for (const f of [...folders, ...this.data.added]) if (this.wantsMeasure(f)) this.measure(f.path);
      } catch (e) {
        if (this.closing) { this.status = 'idle'; return this.state(); }
        this.error = /ENOENT/.test(String(e?.code || e?.message)) ? '진단 도구를 찾지 못했습니다.' : '이 PC의 폴더를 다 읽지 못했습니다.';
        this.data = { ...(this.data || this.blank()), at: new Date(this.now()).toISOString(), failed: this.error };
        await this.save().catch(() => {}); this.status = 'failed';
      } finally {
        this.finding = null;
        await fs.rm(out, { recursive: true, force: true }).catch(() => {});
        this.onChange();
      }
      return this.state();
    })();
    return this.finding;
  }
  async forbiddenNow() { try { return [...await this.forbidden()].filter((p) => typeof p === 'string'); } catch { return []; } }
  /** 폴더가 지금 열리는가 — 엔진의 폴더 검사와 같은 길(연결 폴더 · 정션 거절)로 열고 목록을 읽는다. 실제 철자를 돌려준다 */
  async opens(p) { const real = await directory(p); await fs.readdir(real); return real; }
  /** 진단 뒤 실제로 열리는 폴더만 넣는다 — 연결 폴더 · 정션 아래나 열 수 없는 폴더는 까닭과 함께 빼 두고(엔진의 폴더 검사와 같은 길, F11), 실제 철자로 둔다 */
  async checked(rows, forbidden) {
    const out = [];
    for (const r of rows) {
      if (r.why === 'whole') { out.push(r); continue; }
      try {
        const real = await directory(r.path); await fs.readdir(real);
        if (forbidden.some((f) => overlap(f, real)) || out.some((o) => same(o.path, real))) continue;
        out.push({ ...r, path: real });
      } catch {
        // 손님이 넣은 줄(AI 폴더도)은 열리지 않아도 빼 둔 줄로 남긴다 — 다시 꽂으면 들어올 줄이라 30곳에 센다(0.7.5 GPT GA4)
        if (CORE.has(r.kind) || SMALL.includes(r.kind) || this.data?.choices[key(r.path)] === true) out.push({ ...r, why: 'unreadable' });
      }
    }
    return out;
  }
  /** 넣기 · 빼기. 빼 둔 채 세지 않은 줄을 넣으면 그때 센다 */
  async set(target, on) {
    if (typeof target !== 'string' || typeof on !== 'boolean') throw Object.assign(new Error('고를 폴더를 다시 눌러 주세요.'), { code: 'BAD_INPUT' });
    // 엔진 폴더 · 다른 백업 저장소와 겹치게 된 줄은 넣지 않는다 — 넣으면 엔진의 폴더 검사가 시작을 거절한다(0.7.5 GPT r6 GA2)
    const forbidden = on ? await this.forbiddenNow() : [];
    let list = this.folders(), f = list.find((y) => same(y.path, target));
    if (!f) throw Object.assign(new Error('범위에 없는 폴더입니다. 다시 찾아 주세요.'), { code: 'NOT_FOUND' });
    // 없어져 빼 둔 줄은 다시 열리면 넣는다(드라이브를 다시 꽂은 뒤). 30곳 검사를 지난 뒤에만 표시를 지운다(다시 검수 GA2)
    if (on && f.why === 'gone') {
      try { await this.opens(f.path); } catch { throw Object.assign(new Error('이 폴더를 아직 찾을 수 없습니다.'), { code: 'RANGE_GONE' }); }
      // 여는 동안 「추가 보호」가 끝났을 수 있다 — 지금 목록으로 센다(Fable 설계 검토)
      list = this.folders(); f = list.find((y) => same(y.path, target)) || f;
    }
    if (on && (f.why === 'unreadable' || f.why === 'whole' || forbidden.some((p) => overlap(p, f.path)))) throw Object.assign(new Error('이 폴더는 넣을 수 없습니다.'), { code: 'SOURCES_MISSING' });
    if (on && !(f.on && this.data.choices[key(f.path)] === true) && this.claimed(list, f.path) > ON_MAX) throw Object.assign(new Error('지킬 폴더는 30곳까지입니다.'), { code: 'RANGE_FULL' });
    if (on) this.gone.delete(key(f.path));
    this.data.choices[key(f.path)] = on;
    await this.save();
    const stored = [...this.data.folders, ...this.data.added].find((y) => same(y.path, f.path));
    if (on && stored && this.wantsMeasure(stored)) this.measure(stored.path);
    // 지키던 큰 바탕화면 · 문서를 빼면 「다시 찾기」를 기다리지 않고 바로 안의 폴더를 세운다(GPT GA2)
    if (!on && stored && bigCore(stored) && !(this.data.expandedCores || []).includes(key(stored.path))) this.expandLater(stored);
    this.onChange(); return this.state();
  }
  /** 추가 보호 — 고른 폴더를 범위에 넣음으로 더하고 크기는 뒤에서 센다. 돌려주는 skipped는 더하지 않은 까닭 */
  async add(paths) {
    if (!Array.isArray(paths) || !paths.length || paths.length > ON_MAX) throw Object.assign(new Error('더할 폴더를 다시 골라 주세요.'), { code: 'BAD_INPUT' });
    this.data ||= this.blank();
    const forbidden = await this.forbiddenNow(), skipped = [];
    for (const given of paths) {
      let real;
      try { real = await directory(given); await fs.readdir(real); } catch { skipped.push({ path: String(given).slice(0, 1024), why: 'unreadable' }); continue; }
      if (segments(real).length < 1) { skipped.push({ path: real, why: 'drive' }); continue; }
      if (forbidden.some((f) => overlap(f, real))) { skipped.push({ path: real, why: 'engine' }); continue; }
      // 로그인 자리와 앱이 쓰는 자리(AppData)는 넣지 않는다. 앱 설정은 옮겨 오기 꾸러미가 허용 목록으로 지킨다(F15)
      if (segments(real).some((s) => LOGIN.has(s.toLowerCase())) || overlap(path.join(this.home, 'AppData'), real)) { skipped.push({ path: real, why: 'login' }); continue; }
      // node_modules 안은 새 백업이 담지 않아 빈 폴더로 성공한다(Fable 설계 검토 자리 1)
      if (skippedPlace(real)) { skipped.push({ path: real, why: 'rebuild' }); continue; }
      const list = this.folders();
      const holder = list.find((f) => f.on && contains(f.path, real));
      if (holder) { skipped.push({ path: real, why: 'inside', holder: holder.path }); continue; }
      // 세는 중인 줄은 다 세면 들어올 수 있으므로 넣은 것으로 친다(GA8)
      if (this.claimed(list.map((f) => (f.why === 'measuring' ? { ...f, on: true } : f)), real) > ON_MAX) { skipped.push({ path: real, why: 'full' }); continue; }
      // 없어져 빼 둔 줄을 다시 고르면 30곳 검사를 지난 뒤에만 표시를 지운다(set과 같은 길, Fable 설계 검토 자리 2)
      this.gone.delete(key(real));
      // 미리 채운 줄(커서 빼 둔 동영상 따위)을 고르면 새 줄을 만들지 않고 그 줄을 넣는다 — 센 크기가 그 줄에 남는다(GA3)
      const existing = this.data.folders.find((f) => same(f.path, real) && f.why !== 'unreadable' && f.why !== 'whole');
      if (existing) {
        // 그 안의 「추가 보호」 줄은 걷는다 — 바깥 줄을 나중에 빼도 안쪽 줄이 따로 남아 곳 수를 늘리지 않게(다시 검수 GA3)
        this.dropInside(real);
        this.data.choices[key(real)] = true;
        if (this.wantsMeasure(existing)) this.measure(existing.path);
        continue;
      }
      // 고른 폴더가 품는 「추가 보호」 줄은 걷는다(고른 폴더 하나로 둔다). 미리 채운 줄은 남겨 「함께 지킵니다」로 보인다
      this.dropInside(real);
      this.data.added.push({ path: real, bytes: null, files: null, partial: true, measured: false });
      this.data.choices[key(real)] = true;
      this.measure(real);
    }
    await this.save(); this.onChange();
    return { ...this.state(), skipped };
  }
  /**
   * 줄이 없는데 「넣음」만 남은 것을 손님이 확인할 줄로 바꾼다(0.7.5 GPT r2 ~ r5). 0.7.4는 열리지 않는 AI 폴더의 줄을 버리고, 바깥 폴더를 더하며
   * 걷은 줄도 「넣음」을 남겼다 — 파일만으로 가를 수 없어 저절로 넣지도 말없이 버리지도 않는다. 뺀 줄로 보이고(「넣기」로 되돌린다), 「보호 시작」을
   * 한 번 멈춰 목록을 보게 한다(sources). 넣은 바깥 줄 안의 것은 「함께 지킵니다」로 보이고, 바깥 줄이 빠지면 뺀 줄로 남는다. 엔진 폴더와 겹치는 것만 걷는다
   */
  settleChoices(forbidden = []) {
    const { folders, added, choices } = this.data, rows = [...folders, ...added];
    for (const k of Object.keys(choices)) {
      if (choices[k] !== true || rows.some((f) => key(f.path) === k)) continue;
      delete choices[k]; this.data.ask = true;
      if (!windowsPath(k) || forbidden.some((p) => overlap(p, k))) continue;
      // asked: 손님이 「넣기」를 누르기 전에는 세지 않는다
      added.push({ path: k, bytes: null, files: null, partial: true, measured: false, asked: true });
      choices[k] = false;
    }
  }
  /** 바깥 폴더를 고르면 그 안의 「추가 보호」 줄과 그 줄의 「넣음」을 걷는다 — 손님이 뺀 것과 미리 채운 줄의 것은 남긴다(0.7.5 GPT r2 GA1) */
  dropInside(real) {
    const { folders, choices } = this.data, inside = this.data.added.filter((a) => contains(real, a.path));
    this.data.added = this.data.added.filter((a) => !inside.includes(a));
    for (const a of inside) if (choices[key(a.path)] === true && !folders.some((f) => same(f.path, a.path))) delete choices[key(a.path)];
  }
  /** 한 줄의 크기를 계획기로 센다(뒤에서, 셋까지 함께). 시간을 넘기면 「다 세지 못함」으로 둔다 */
  measure(target) {
    const k = key(target);
    if (this.measuring.has(k) || this.closing) return;
    this.measuring.add(k); this.queue.push(target); this.pump();
  }
  pump() {
    while (this.active < MEASURE_AT_ONCE && this.queue.length && !this.closing) {
      const target = this.queue.shift(), k = key(target), gen = this.scanGen; this.active++;
      // 어떤 예외에서도 「세는 중」 표시와 동시 실행 수를 되돌린다 — 남으면 「보호 시작」이 영영 풀리지 않는다(Fable 설계 검토 P1 #4)
      void (async () => {
        try {
          let plan = null;
          try { plan = JSON.parse(await this.exec(this.plannerPath, [], { input: { sources: [target], exclusions: [] }, timeoutMs: MEASURE_TIMEOUT, onChild: (c, alive) => this.track(c, alive) })); } catch { /* 다 세지 못함 */ }
          // 세는 사이 새로 찾았으면 옛 답은 버린다 — 아래 finally가 새 범위의 같은 줄을 다시 센다(P1 #5)
          if (this.closing || gen !== this.scanGen || !this.data) return;
          // 같은 경로의 줄이 미리 채운 줄과 더한 줄에 함께 있을 수 있다 — 둘 다 적는다(GA3)
          const data = this.data, matches = [...data.folders, ...data.added].filter((y) => same(y.path, target));
          if (!matches.length) return;
          for (const f of matches) {
            if (plan && plan.schema === 1 && Number.isSafeInteger(plan.bytes) && Number.isSafeInteger(plan.files)) Object.assign(f, { bytes: plan.bytes, files: plan.files, partial: plan.complete !== true, measured: true, unknown: false });
            else Object.assign(f, { partial: true, measured: true, unknown: f.bytes === null });
          }
          await this.save().catch(() => {});
          if (this.closing || gen !== this.scanGen || this.data !== data) return;
          // 80GB가 넘는 바탕화면 · 문서는 안의 폴더를 줄로 세운다. 그 줄들을 세는 줄에 올린 뒤에야 이 줄의 「세는 중」을 지워,
          // 그사이 「보호 시작」이 풀리지 않게 한다
          const core = data.folders.find((y) => same(y.path, target) && bigCore(y));
          if (core) await this.expandCore(core);
        } catch { /* 다음 찾기나 다시 열 때 다시 센다 */ } finally {
          this.measuring.delete(k); this.active--;
          // 이 줄이 아직 세지 않은 채 남았으면(세는 사이 새로 찾아 measured가 지워졌거나, 찾기가 measure를 건너뛰었으면) 다시 센다
          const again = this.closing || !this.data ? null : [...this.data.folders, ...this.data.added].find((f) => same(f.path, target) && this.wantsMeasure(f));
          if (again) this.measure(again.path);
          this.onChange(); this.pump();
        }
      })();
    }
  }
  /**
   * 큰 바탕화면 · 문서(80GB 넘음) 바로 아래 폴더를 작업 폴더 줄(parentCore)로 세우고 계획기로 센다. 손님이 그 바탕화면 · 문서를 넣거나 뺐으면
   * 하지 않고, 이번 찾기에서 한 번만 한다. 연결 폴더 · 정션 · 숨은 폴더 · node_modules · AppData · 로그인 자리 · 엔진 폴더 · 임시와 시험 폴더는
   * 세우지 않고, 실제로 열리는 것만 최근에 고친 것부터 CORE_EXPAND_MAX곳까지 세운다. 그 바탕화면 · 문서를 손님이 넣으면 이 줄들은 「함께 지킵니다」가 된다
   */
  async expandCore(core) {
    const data = this.data, k = key(core.path), gen = this.scanGen;
    // 손님이 넣은 것만 건너뛴다 — 뺀 것(지키던 문서를 뺀 때 따위)은 안의 폴더를 세워야 그 자리를 채운다(open과 같다, GPT GA2)
    if (!data || this.closing || data.choices[k] === true || this.expanding.has(k)) return;
    if (!Array.isArray(data.expandedCores)) data.expandedCores = [];
    if (data.expandedCores.includes(k)) return;
    this.expanding.add(k);
    try {
      // 폴더만 먼저 거른 뒤 상한을 둔다 — 파일이 수백 개 먼저 나와도 뒤의 폴더가 잘리지 않게(Fable 설계 검토 P1 #6)
      // 세우지 않은 폴더(omitted)는 그 줄에 경로로 적고, folders()가 지금 목록과 견주어 more로 알린다 — 화면이 「목록에 넣지 않았습니다」로 알린다(Fable F1 · GPT GA1)
      let entries, rest;
      try {
        const dirs = (await fs.readdir(core.path, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.isSymbolicLink() && !d.name.startsWith('.'));
        entries = dirs.slice(0, CORE_EXPAND_READ); rest = dirs.slice(CORE_EXPAND_READ);
      } catch { return; }
      const omitted = [], omittedKeys = new Set();
      const omit = (p) => {
        const pk = key(p);
        if (omittedKeys.has(pk)) return;
        omittedKeys.add(pk);
        omitted.push(p);
      };
      const forbidden = await this.forbiddenNow();
      const rows = () => [...data.folders, ...data.added];
      const stale = () => this.closing || this.data !== data || gen !== this.scanGen;
      // 제외 · 기존 목록 경로를 한 번 색인해 상한 밖 수천 폴더도 O(1)로 대조한다(GPT r2 GA1)
      const coreHasLoginSeg = segments(core.path).some((s) => LOGIN.has(s.toLowerCase()));
      const appDataIdx = childIndex(core.path, [path.join(this.home, 'AppData')]);
      const forbiddenIdx = childIndex(core.path, forbidden);
      const guardIdx = childIndex(core.path, this.guard);
      const blockedIdx = childIndex(core.path, this.blocked);
      const buildRowIdx = () => {
        const folders = data.folders.filter((f) => !same(f.path, core.path));
        const innerBlocked = [...folders, ...data.added].filter((f) => f.kind === 'ai' || f.kind === 'aitool' || f.why === 'whole' || f.why === 'unreadable' || data.choices[key(f.path)] === false);
        return {
          folderOthers: childIndex(core.path, folders.filter((f) => f.why !== 'whole').map((f) => f.path)),
          added: childIndex(core.path, data.added.map((a) => a.path)),
          innerBlocked: childIndex(core.path, innerBlocked.map((f) => f.path)),
        };
      };
      let rowIdx = buildRowIdx();
      // 직접 아래 자식 폴더용 빠른 대조 — 이미 「추가 보호」에 있는 폴더도 경로를 omitted에 보존해, 나중에 설정에서 빼면 more가 바로 되살아난다(GPT r2 GA2 · r5 GA1)
      const canListDirect = (p, name) => {
        const low = name.toLowerCase();
        if (coreHasLoginSeg || low.startsWith('.') || low === 'node_modules' || low === 'appdata' || LOGIN.has(low)) return false;
        if (appDataIdx.overlapsPath(p) || skippedPlace(p) || forbiddenIdx.overlapsPath(p)) return false;
        if (rowIdx.folderOthers.containsPath(p)) return false;
        // 로그인·설정 자리 때문에 빠진 폴더는 이미 추가 보호에 있어도 경로를 남겨, 나중에 뺐을 때 제외 수가 다시 1이 되게 한다
        if (guardIdx.overlapsPath(p)) { omit(p); return false; }
        if (blockedIdx.containsPath(p)) return false;
        if (rowIdx.added.containsPath(p)) { omit(p); return false; }
        return !rowIdx.innerBlocked.insidePath(p);
      };
      // 연결을 따라 실제 자리가 달라진 뒤(≤20곳)의 정밀 대조 — 깊은 자손 경로도 원 경로 함수로 확인한다
      const canListReal = (p, exclusions) => {
        if (!this.childBaseAllowed(p, core.path, exclusions)) return false;
        const folderOthers = data.folders.filter((f) => !same(f.path, core.path) && f.why !== 'whole');
        if (folderOthers.some((f) => contains(f.path, p))) return false;
        const inAddedExact = data.added.some((a) => same(a.path, p));
        const inAddedAncestor = !inAddedExact && data.added.some((a) => contains(a.path, p));
        if (this.guard.some((g) => overlap(g, p))) { if (!inAddedAncestor) omit(p); return false; }
        if (this.blocked.some((b) => contains(b, p))) return false;
        if (inAddedExact) { omit(p); return false; }
        if (inAddedAncestor) return false;
        const others = rows().filter((f) => !same(f.path, core.path));
        return !others.some((f) => contains(p, f.path) && (f.kind === 'ai' || f.kind === 'aitool' || f.why === 'whole' || f.why === 'unreadable' || data.choices[key(f.path)] === false));
      };
      const fit = [];
      let didAwait = false;
      for (const d of entries) {
        // 앞선 lstat 대기 중 set()·add()·syncCurrent()로 목록·선택이 바뀌었을 수 있으므로 색인을 갱신한다(GPT r3 GA1)
        if (didAwait) { rowIdx = buildRowIdx(); didAwait = false; }
        const p = path.join(core.path, d.name);
        if (!canListDirect(p, d.name)) continue;
        let at = 0;
        didAwait = true;
        try { at = (await fs.lstat(p)).mtimeMs; } catch { continue; }
        if (stale()) return;
        fit.push({ p, at, temp: isTempOrTestPath(p, core.path) });
      }
      if (stale()) return;
      fit.sort((a, b) => b.at - a.at || a.p.localeCompare(b.p));
      // 손님이 넣은 안쪽 줄(다시 찾아도 남은 줄)은 상한과 상관없이 그대로 두고, 상한에도 세지 않는다 — 최근에 고친 16곳 밖으로 밀려도 남는다.
      // 임시 폴더는 업무 폴더의 몫을 쓰지 않는다 — 업무 폴더를 먼저 세우고, 임시 폴더는 따로 CORE_EXPAND_TEMP_MAX곳까지만(GPT GA8)
      const kids = rows().filter((f) => f.parentCore && same(f.parentCore, core.path) && data.choices[key(f.path)] !== true);
      const made = [], room = { work: CORE_EXPAND_MAX - kids.filter((f) => !f.temp).length, temp: CORE_EXPAND_TEMP_MAX - kids.filter((f) => f.temp).length };
      for (const { p, temp } of [...fit.filter((x) => !x.temp), ...fit.filter((x) => x.temp)]) {
        const kind = temp ? 'temp' : 'work';
        if (made.filter((m) => !!m.temp === temp).length >= room[kind]) { omit(p); continue; }
        let real; try { real = await this.opens(p); } catch { continue; }
        if (stale()) return;
        // 연결을 따라 실제 자리가 달라졌을 수 있다 — 실제 경로로 넣지 않는 자리를 다시 본다(P1 #6)
        const nowForbidden = await this.forbiddenNow();
        if (!contains(core.path, real) || same(core.path, real)) continue;
        if (!canListReal(real, nowForbidden) || made.some((m) => overlap(m.path, real))) continue;
        // 임시 · 정리대기 폴더는 빼 둔 줄로 보인다(손님이 「넣기」로 넣는다). 새 줄은 모두 아직 세지 않은 줄이다
        made.push(row(real, 'work', null, { parentCore: core.path, measured: false, ...(temp || isTempOrTestPath(real, core.path) ? { temp: true } : {}) }));
      }
      if (stale()) return;
      // 여는 상한(CORE_EXPAND_READ) 밖의 폴더는 디스크를 열지 않고 색인으로만 대조하며, 묶음마다 이벤트 루프를 양보해 워커 응답을 막지 않는다(GPT GA2 · r2 GA1)
      rowIdx = buildRowIdx();
      const madeIdx = childIndex(core.path, made.map((m) => m.path));
      for (let i = 0; i < rest.length; i++) {
        if (i > 0 && (i & 255) === 0) {
          await new Promise((r) => setImmediate(r));
          if (stale()) return;
          rowIdx = buildRowIdx();
        }
        const d = rest[i], p = path.join(core.path, d.name);
        if (!madeIdx.containsPath(p) && canListDirect(p, d.name)) omit(p);
      }
      data.folders.push(...made);
      // 빈 배열도 적는다 — 경로를 적지 않던 앞 판의 범위 파일과 가른다(open). 저장하는 more는 지금 목록에 없는 수만 적는다
      const liveIdx = childIndex(core.path, rows().filter((x) => !same(x.path, core.path) && x.why !== 'whole').map((x) => x.path));
      for (const f of data.folders) {
        if (!same(f.path, core.path)) continue;
        f.omitted = omitted;
        delete f.omittedExtra;
        const n = liveIdx.coversAll ? 0 : omitted.filter((p) => !liveIdx.containsPath(p)).length;
        if (n) f.more = n; else delete f.more;
      }
      // 다 세웠다고 범위 파일에 적는다 — 다시 열어도 다시 세우지 않고, 세우기 전에 닫혔으면 다시 열 때 이어서 세운다(open)
      data.expandedCores.push(k);
      await this.save().catch(() => {});
      for (const m of made) if (this.wantsMeasure(m)) this.measure(m.path);
      this.onChange();
    } finally { this.expanding.delete(k); }
  }
  /**
   * 큰 바탕화면 · 문서 안의 폴더로 세워도 되는 기본 자리인가 — 엔진 폴더 · 다른 백업 저장소, 로그인 자리, AppData, node_modules 같은 다시 만드는 자리가 아니다.
   * 진단의 표시(blocked · guard)를 잃어도 이 검사만으로 안전하다(P1 #6)
   */
  childBaseAllowed(p, corePath, forbidden) {
    const rel = path.win32.relative(corePath, p).split('\\').filter(Boolean).map((s) => s.toLowerCase());
    if (!rel.length || rel.some((s) => s.startsWith('.') || s === 'node_modules' || s === 'appdata' || LOGIN.has(s))) return false;
    if (segments(p).some((s) => LOGIN.has(s.toLowerCase())) || overlap(path.join(this.home, 'AppData'), p)) return false;
    if (skippedPlace(p) || forbidden.some((f) => overlap(f, p))) return false;
    return true;
  }
  /**
   * 「보호 시작」 · 「이어서 백업」에 넘길 폴더 — 넣은 줄(서로 품으면 바깥 것만). 범위가 없거나 찾는 중이면 null(워커가 다른 길의 폴더를 쓴다).
   * 그사이 없어진 폴더가 있으면 시작하지 않는다: 그 줄을 「찾을 수 없어 빼 둠」으로 보이고 손님이 확인한 뒤 다시 누르게 한다(GA13 · Fable F5)
   */
  async sources() {
    if (!this.data || this.finding) return null;
    // 앞 판의 범위 파일에서 줄을 잃은 폴더를 뺀 줄로 보였으면 한 번 멈춰 목록을 보게 한다(settleChoices)
    if (this.data.ask) { this.data.ask = false; await this.save(); this.onChange(); throw this.goneError(); }
    const all = this.folders().filter((f) => f.on), on = outermost(all);
    if (!on.length) return null;
    const out = [];
    let missing = 0;
    for (const f of on) {
      try { out.push(await this.opens(f.path)); continue; } catch { }
      this.gone.add(key(f.path)); missing++;
      // 그 안의 넣은 줄은 하나씩 열어 본다 — 열리지 않는 줄(뽑은 드라이브의 문서 따위)만 함께 빼 두어 다시 눌렀을 때 또 멈추지 않게 하고
      // (다시 검수 GA4), 바깥 폴더만 목록 권한이 막혔으면 열리는 안쪽 줄은 그대로 넣는다(r3 GA2)
      for (const g of all.filter((x) => !same(x.path, f.path) && contains(f.path, x.path))) {
        try { await this.opens(g.path); } catch { this.gone.add(key(g.path)); }
      }
    }
    if (missing) { this.onChange(); throw this.goneError(); }
    return out;
  }
  goneError() { return Object.assign(new Error('찾을 수 없는 폴더를 목록에서 빼 두었습니다. 목록을 확인하고 다시 눌러 주세요.'), { code: 'RANGE_GONE' }); }
  /** 「보호 시작」을 막을 까닭 — 찾는 중 · 세는 중 · 시범 용량의 1.5배 넘김(F3) · 30곳 넘김(손님이 넣은 줄만으로 넘친 때, 다시 검수 GA3 · GA5) */
  blocker() {
    const s = this.state();
    if (s.status === 'scanning' || s.measuring) return 'RANGE_BUSY';
    if (s.total.bytes > STOP) return 'RANGE_TOO_BIG';
    if (s.total.count > ON_MAX) return 'RANGE_FULL';
    return null;
  }
  async stop() {
    this.closing = true; this.queue = [];
    // 이미 스스로 끝났는데 자식이 출력 연결을 붙들어 아직 닫히지 않은 것은 기다리지 않고 바로 닫는다(0.7.5 닫기 고침 GPT GA1)
    for (const c of this.children) { try { c.kill(); } catch { } if (c.exitCode !== null || c.signalCode !== null) { c.stdout?.destroy(); c.stderr?.destroy(); } }
    await this.finding?.catch(() => {});
  }
}

module.exports = { FirstRange, run, pickRange, decide, totals, outermost, sourceDiff, homeProjects, hiddenPlace, isTempOrTestName, isTempOrTestPath, GB, BIG, BUDGET, CAP, STOP, INNER, LIST_MAX, ON_MAX, CORE_CHILD_BIG, CORE_EXPAND_MAX, CORE_EXPAND_TEMP_MAX };
