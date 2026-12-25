// 오리진 판 브리지 — 마스터 설계 2-3절 4번 · 7-1절 1번.
//
// 검증된 오리진 상태기계(tools/오리진판.js · tools/lib/오리진선점.cjs · tools/lib/오리진RSI.js · tools/오리진수집연계.js · tools/오리진반응판정.js)를
// 고치지 않고 그대로 읽어 쓰는 얇은 다리다. 모듈은 처음 부를 때만 읽고(lazy), 못 읽으면 그 까닭을 돌려준다(커널이 함께 죽지 않게).
// 여기 정책 필터는 순수 함수다: ALL 장 25% 상한, 동결 범주(frozen_drop — 장기 하드웨어) 제외, 성역(SANCTUARY_PATTERNS) 판정.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export const ALL_DEPT = 'ALL';
export const ALL_SLOT_CAP = 0.25;
export const FROZEN_CATEGORY = 'frozen_drop';
export const ORIGIN_MODULES = Object.freeze({
  board: 'tools/오리진판.js',
  preempt: 'tools/lib/오리진선점.cjs',
  rsi: 'tools/lib/오리진RSI.js',
  collect: 'tools/오리진수집연계.js',
  reaction: 'tools/오리진반응판정.js',
});

/**
 * 성역 — 무인 워커 · 자율 엔진 · 기술흡수관문이 직접 고칠 수 없는 경로(마스터 설계 6-1절 + tools/GPT워커.js 보호금지규칙).
 * 고치려면 .tmp/기술흡수/성역제안/<id>.patch로 내고 법인 소유자 서명 승인을 받아야 한다.
 */
export const SANCTUARY_PATTERNS = Object.freeze([
  /^packages\/synk-core\//i,
  /^packages\/origin-kernel\//i,
  /^packages\/motif\/src\/gate\.mjs$/i,
  /^tools\/오리진[^/]*\.(?:js|cjs|mjs)$/i,
  /^tools\/lib\/오리진[^/]*\.(?:js|cjs|mjs)$/i,
  /^tools\/(?:오리진자율엔진|고유엔진증류팩|기술흡수관문|이해도검문|살생부검증|check-solio-isolation|판단예산발급)\.mjs$/i,
  /^tools\/(?:현장주입|워커검수루프)\.js$/i,
  /^tools\/lib\/(?:판단모델|워커기억주입|원장스풀러)\.js$/i,
  /^tools\/lib\/(?:cjs-readonly-resolver\.cjs|(?:esm-readonly-resolver|따뜻한사본풀)\.mjs)$/i,
  /^tools\/(?:검수\.mjs|공개\.js|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|내커밋올리기\.js|운영사본\.js|GPT워커\.js|codex계정\.js)$/i,
  /^tools\/검수지시문\//i,
  /^tools\/lib\/(?:검수(?:기록|눈|돌리기|사본|채점|캡처|판정)\.mjs|핵심경로\.cjs|git-publish-core\.cjs|git-commit-core\.cjs|오픈AI키\.mjs|GPT검수모델\.js|클로드키\.js|클로드구독계정\.js|제미나이구독호출\.js)$/i,
  /^docs\/오리진\/본질\.md$/i,
  /^docs\/(?:AI_운영원칙\.md|AI_계정과_크레딧\.md|_ops\/(?:관문_자동화\.md|결정\.md|돈장부\.json))$/i,
  /^(?:.+\/)?(?:AGENTS|CLAUDE|GEMINI)\.md$|^DESIGN\.md$/i,
  /^\.github\//i,
  /^\.claude\//i,
  /^\.git(?:\/|$)/i,
  /^(?:SYNK-talk\/)?supabase\/migrations\//i,
  /^desktop\/src\/ai-subscriptions\.cjs$/i,
]);

/**
 * 성역 파일을 품은 폴더 — 폴더 경로 자체(예: 'tools', 'docs/_ops', 'desktop/src')를 대상으로 적으면 그 아래 성역까지 건드리는 것으로 본다.
 * SANCTUARY_PATTERNS 각 줄이 걸리는 가장 깊은 고정 폴더다.
 */
export const SANCTUARY_DIRS = Object.freeze([
  'packages/synk-core', 'packages/origin-kernel', 'packages/motif/src', 'tools', 'tools/lib', 'tools/검수지시문', 'docs', 'docs/오리진', 'docs/_ops',
  '.github', '.claude', '.git', 'SYNK-talk/supabase/migrations', 'supabase/migrations', 'desktop/src',
]);

/**
 * 저장소 기준 상대 경로 정규화 — 앞뒤 공백 · 역슬래시 · 앞 '/' · 중복 '/' · 중간과 반복 './' · 'a/../b'를 path.posix.normalize로 접는다.
 * Windows가 버리는 조각 끝 점 · 공백('tools/x.js.' · 'a /b')도 접어 성역 비교가 같은 이름을 보게 한다(GA18).
 * 저장소 밖으로 나가면 '..'로 시작하는 값을 그대로 돌려준다(isSanctuaryPath가 막는다). 빈 경로와 저장소 뿌리는 ''.
 */
export function normalizeRepoPath(p) {
  return foldRepoPath(String(p ?? '').normalize('NFC'));
}

/** 유니코드 철자는 바꾸지 않고 구분자 · 점 조각만 접는다(디스크 조회용). */
function foldRepoPath(p) {
  const raw = p.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!raw) return '';
  const folded = raw.split('/').map((seg) => {
    if (seg === '.' || seg === '..' || !/[. ]$/.test(seg)) return seg;
    const t = seg.replace(/[. ]+$/, '');
    return t || seg;
  }).join('/');
  const n = path.posix.normalize(folded).replace(/\/+$/, '');
  return n === '.' ? '' : n;
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WALK_LIMIT = 20000;

/** 실존 폴더 아래에 성역 파일이 있는가 — 너무 크거나 못 읽으면 true(Fail-Closed). */
function dirHoldsSanctuary(rel, abs) {
  const stack = [[rel, abs]];
  let seen = 0;
  while (stack.length) {
    const [r, a] = stack.pop();
    let ents;
    try { ents = fs.readdirSync(a, { withFileTypes: true }); } catch { return true; }
    for (const e of ents) {
      if ((seen += 1) > WALK_LIMIT) return true;
      const cr = `${r}/${e.name}`;
      if (e.name === '.git' || SANCTUARY_PATTERNS.some((re) => re.test(cr.normalize('NFC')))) return true;
      if (e.isSymbolicLink()) return true;
      if (e.isDirectory()) stack.push([cr, path.join(a, e.name)]);
    }
  }
  return false;
}

const FAIL = Symbol('lstat-fail');
function lstatOrNull(a) {
  try { return fs.lstatSync(a); } catch (err) { return err && err.code === 'ENOENT' ? null : FAIL; }
}

function isSanctuaryName(n) {
  if (SANCTUARY_PATTERNS.some((re) => re.test(n))) return true;
  const low = n.toLowerCase();
  return SANCTUARY_DIRS.some((d) => { const dl = d.toLowerCase(); return dl === low || dl.startsWith(`${low}/`); });
}

/** 확장자 없이도 흔한 일반 파일 이름 — 없는 경로여도 새 파일로 본다. */
const BARE_FILE_NAME = /^(?:Dockerfile|Makefile|GNUmakefile|LICENSE|NOTICE|Procfile|\.(?:gitignore|gitattributes|editorconfig|npmrc|nvmrc|prettierrc|eslintrc))$/i;
/** 판 · 숫자 꼬리(demo.v2 · a.1 · x.2026) — 판 폴더일 수 있다. */
const VERSION_SUFFIX = /\.v?\d+(?:\.\d+)*$/i;
const FILE_EXT = /\.[A-Za-z][A-Za-z0-9]{0,9}$/;

/**
 * 경로가 성역인가. 저장소 밖 · 절대경로 · 뿌리 · 성역을 품은 상위 폴더 · 링크를 거치는 경로도 성역 접촉으로 본다(Fail-Closed).
 * opts.repoRoot — 실존 판정 기준 뿌리(기본 이 저장소). opts.isDirectory — true면 폴더 지정(끝 '/' · '\'도 폴더 지정).
 */
export function isSanctuaryPath(p, { repoRoot = REPO_ROOT, isDirectory = null } = {}) {
  const raw0 = String(p ?? '');
  // GA2 · GA18 — 빈 경로 · 제어문자 · 콜론(드라이브 'C:'와 NTFS ADS '::$DATA' 모두) · 절대경로 · UNC는 막는다
  if (!raw0.trim() || /[\u0000-\u001f]/.test(raw0) || raw0.includes(':')) return true;
  const trimmed = raw0.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) return true;
  // GA18 — 조각 끝 점 · 공백은 Windows가 버리는 별칭 우회다
  if (trimmed.replace(/\\/g, '/').split('/').some((seg) => seg && seg !== '.' && seg !== '..' && /[. ]$/.test(seg))) return true;
  const explicitDir = /[\\/]$/.test(trimmed) || isDirectory === true;
  const root = path.resolve(repoRoot);
  // GA2 · GA13 — 디스크에는 적힌 철자 그대로 먼저 묻고(NFD 이름의 링크), NFC 철자도 함께 본다
  for (const spelled of new Set([trimmed, trimmed.normalize('NFC')])) {
    let walk = root;
    for (const seg of spelled.replace(/\\/g, '/').split('/').filter((x) => x && x !== '.')) {
      if (seg === '..') { walk = path.dirname(walk); continue; }
      walk = path.join(walk, seg);
      const r = lstatOrNull(walk);
      if (r === FAIL) return true;
      if (!r) break;
      if (r.isSymbolicLink()) return true;
    }
  }
  const n = normalizeRepoPath(p);
  if (!n || n === '..' || n.split('/').includes('..')) return true; // 저장소 밖으로 나가는 경로 · 뿌리 전체는 막는다
  if (isSanctuaryName(n)) return true;
  // GA28 — 뿌리부터 조각마다 lstat: 중간 조상이나 대상이 심볼릭 링크 · 정션이면 막는다(experiences/linked/a.js)
  const segs = foldRepoPath(raw0).split('/');
  let abs = root;
  let st = null;
  let depth = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const next = path.join(abs, segs[i]);
    const s1 = lstatOrNull(next);
    if (s1 === FAIL) return true;
    if (!s1) break; // 여기부터는 아직 없는 경로
    abs = next;
    depth = i + 1;
    if (s1.isSymbolicLink()) return true;
    if (i === segs.length - 1) st = s1;
    else if (!s1.isDirectory()) return true; // 파일 아래를 가리키는 비정상 경로
  }
  let realRoot;
  let realAbs;
  try { realRoot = fs.realpathSync.native(root); realAbs = fs.realpathSync.native(abs); } catch { return true; }
  const relReal = path.relative(realRoot, realAbs);
  if (relReal === '..' || relReal.startsWith(`..${path.sep}`) || path.isAbsolute(relReal)) return true;
  const canon = [...(relReal ? relReal.split(path.sep) : []), ...segs.slice(depth)].join('/').normalize('NFC');
  if (!canon || isSanctuaryName(canon)) return true;
  if (st) {
    // GA3 — 폴더 지정은 그 아래 성역 파일(임의 깊이의 AGENTS.md 등)까지 건드리는 것으로 본다
    if (st.isDirectory()) return dirHoldsSanctuary(n, abs);
    if (st.isFile()) return explicitDir; // 폴더처럼 적었는데 파일이면 비정상
    return true; // 그 밖의 특수 파일
  }
  // 없는 경로 — 폴더일 수 있으면 내용을 볼 수 없으니 막는다(experiences/demo → experiences/demo/AGENTS.md)
  if (explicitDir) return true;
  const base = segs[segs.length - 1];
  if (BARE_FILE_NAME.test(base)) return false;
  if (VERSION_SUFFIX.test(base)) return true; // experiences/demo.v2 같은 판 폴더일 수 있다
  return !FILE_EXT.test(base);
}

/** 장의 부서 — dept · 부서 · department 칸. */
const deptOf = (card) => String(card && (card.dept ?? card.부서 ?? card.department ?? '')).toUpperCase();
const categoryOf = (card) => String(card && (card.category ?? card.범주 ?? card.kind ?? '')).toLowerCase();

const FROZEN_TEXT = /장기\s*하드웨어|frozen[_\s-]?drop|long[_\s-]?term[_\s-]?hardware/i;
const FROZEN_HW_TEXT = /장기\s*하드웨어|long[_\s-]?term[_\s-]?hardware/i;
/** 동결 범주 값 — frozen_drop · long_term_hardware(기술흡수관문과 같은 값) · 「장기 하드웨어」 같은 범주 글. */
export const FROZEN_CATEGORIES = Object.freeze([FROZEN_CATEGORY, 'long_term_hardware']);
const isFrozenCategory = (cat) => FROZEN_CATEGORIES.includes(cat) || (cat !== '' && FROZEN_TEXT.test(cat));

/** GA17 · GA22 · GA7 · GA10 — 범주가 빈 장: 동결 · 제외 정책이나 그 표시 자체를 만드는 작업만 남긴다. 정책이 언급하는 부품 이름은 작업 대상으로 보지 않고, 실물을 만들거나 시험하는 구문이 있으면 뺀다. */
const POLICY_META_PHRASE = /(?:동결|제외|차단|금지|보류|중단|생략|frozen[_\s-]?drop)\s*(?:한다는|된다는|했다는|하는|한|된|의)?\s*(?:사유|이유|필터|검문|관문|규칙|정책|원칙|기준|표시|안내|고지|문구|배지|문서|목록|로그|화면|대시보드|시험|테스트|설계)|(?:하지\s*않는|안\s*하는)\s*(?:이유|사유)|대시보드(?:에)?\s*표시|(?:필터|검문|관문)\s*(?:설계|구현|추가|보강|회귀\s*시험|단위\s*시험|테스트)|\b(?:frozen[_\s-]?drop|hardware)\s+(?:filter|gate|policy)\s+(?:test|ui|design)\b/i;
/** GA10 — 하드웨어 대상 명사(+ 한국어 조사) 뒤에 실물 행위 동사가 오는 구문. 「테스트 케이스」의 케이스는 부품이 아니다. */
const PHYSICAL_HW_WORK = /(?:시제품|프로토타입|양산|펌웨어|내구성|배터리|회로|기판|PCB|기구|칩|센서|기기|장치|단말|로봇|실물|하드웨어|배선|모터|(?<!테스트\s*)케이스|디바이스)(?:으로|을|를|이|가|은|는|의|도|만|과|와|로)?\s*(?:개발|제작|제조|생산|양산|조립|납땜|배선|실측|측정|설계|검증|시험|테스트|구현|포팅|발주|구매)|\b(?:prototype|firmware|durability|mass[\s-]?production)\s+(?:test|build|design)\b/giu;
/** 물리 구문 바로 뒤가 그 일을 하지 않는다는 부정 · 제외 · 동결이면 실물 작업 수행이 아니다(「센서 시험 제외 사유」 · 「센서를 제작하지 않는 이유」). */
/** GA10 · GA16 · GA21 · GA25 · GA28 — 조사(을 · 를 · 은 · 는 · 이 · 가 · 도 · 만)는 모든 부정 분기 앞에 공통으로 허용한다(「시험을 하지 않는 이유」 · 「제작을 금지하는 정책」 · 「개발은 보류」). */
const HW_WORK_NEGATED = /^\s*(?:을|를|은|는|이|가|도|만)?\s*(?:하지\s*(?:않|말|못)|안\s*(?:함|하)|못\s*하|제외|동결|금지|중단|보류|차단|폐기|불가|미수행|생략)/u;
const hasPhysicalHwWork = (t) => [...String(t).matchAll(PHYSICAL_HW_WORK)].some((m) => !HW_WORK_NEGATED.test(t.slice(m.index + m[0].length)));
const isFrozenHardwareText = (t) => FROZEN_HW_TEXT.test(t) && (!POLICY_META_PHRASE.test(t) || hasPhysicalHwWork(t));
const hasFrozenFlag = (c) => c?.frozen === true || (Array.isArray(c?.tags) && c.tags.some((t) => isFrozenCategory(String(t).toLowerCase().trim())));

/** 동결 범주(frozen_drop · 장기 하드웨어) 장을 뺀다. 돌려줌 { kept, dropped }. */
export function filterFrozen(cards) {
  const kept = [];
  const dropped = [];
  for (const c of cards || []) {
    const text = `${c && (c.title ?? c.제목 ?? '')} ${c && (c.summary ?? c.요약 ?? '')}`;
    const cat = categoryOf(c).trim();
    if (hasFrozenFlag(c) || (cat ? isFrozenCategory(cat) : isFrozenHardwareText(text))) dropped.push({ card: c, reason: 'FROZEN_DROP(장기 하드웨어 완전 동결)' });
    else kept.push(c);
  }
  return { kept, dropped };
}

/**
 * ALL(전체) 장 25% 상한 — 최근 작업 표본(recentAll / recentTotal)에 이번에 고를 장을 더해도 ALL 비율이 cap을 넘지 않게 앞에서부터 고른다.
 * 부서 장은 언제나 통과한다. 돌려줌 { kept, dropped, allShare }.
 */
export function applyAllSlotCap(cards, { recentAll = 0, recentTotal = 0, cap = ALL_SLOT_CAP } = {}) {
  if (!(cap >= 0 && cap <= 1)) throw new Error(`cap은 0~1: ${cap}`);
  let all = Math.max(0, Number(recentAll) || 0);
  let total = Math.max(all, Number(recentTotal) || 0);
  const kept = [];
  const dropped = [];
  // 정수 교차곱: (all + 1) / (total + 1) <= cap  ⇔  (all + 1) * 10⁴ <= cap·10⁴ * (total + 1)
  const capU = Math.round(cap * 10000);
  for (const c of cards || []) {
    if (deptOf(c) === ALL_DEPT || deptOf(c) === '전체') {
      if ((all + 1) * 10000 <= capU * (total + 1)) { kept.push(c); all += 1; total += 1; } else dropped.push({ card: c, reason: `ALL ${Math.round(cap * 100)}% 상한 초과` });
    } else { kept.push(c); total += 1; }
  }
  return { kept, dropped, allShare: total ? all / total : 0 };
}

/** 정책 필터 묶음 — 동결 제외 뒤 ALL 상한. */
export function admitBoardCards(cards, opts = {}) {
  const f = filterFrozen(cards);
  const c = applyAllSlotCap(f.kept, opts);
  return { kept: c.kept, dropped: [...f.dropped, ...c.dropped], allShare: c.allShare };
}

const moduleCache = new Map();

/** 오리진 모듈을 읽는다(처음 한 번). 돌려줌 { modules: { board, preempt, rsi, collect, reaction }, errors: { 이름: 까닭 } }. */
export function loadOriginModules(repoRoot) {
  const root = path.resolve(repoRoot);
  if (moduleCache.has(root)) return moduleCache.get(root);
  const modules = {};
  const errors = {};
  for (const [name, rel] of Object.entries(ORIGIN_MODULES)) {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) { errors[name] = `없음: ${rel}`; continue; }
    try { modules[name] = require(file); } catch (e) { errors[name] = `읽기 실패: ${e.message}`; }
  }
  const out = { modules, errors };
  moduleCache.set(root, out);
  return out;
}

/**
 * 판 다음 장(읽기 전용) — tools/오리진판.js 다음 --json을 그대로 부르고 정책 필터를 한 번 더 건다.
 * runner(args) → { status, stdout } 는 시험이 바꾼다.
 */
export function boardNext({ repoRoot, count = 3, track = null, runner, recentAllCount = 0, recentTotalCount = 0, cap = ALL_SLOT_CAP } = {}) {
  const root = path.resolve(repoRoot);
  const args = [path.join(root, ORIGIN_MODULES.board), '다음', '--수', String(count), ...(track ? ['--줄기', track, '--강제상한'] : []), '--json'];
  const run = runner || ((a) => spawnSync(process.execPath, a, { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 60_000 }));
  const r = run(args);
  if (!r || r.status !== 0) return { ok: false, error: 'ORIGIN_BOARD_UNAVAILABLE', status: r ? r.status : null };
  let j;
  try { j = JSON.parse(String(r.stdout || '')); } catch { return { ok: false, error: 'ORIGIN_BOARD_BAD_JSON' }; }
  // 판 응답 모양이 틀리면 빈 판으로 보지 않는다(null · 배열 · 장이 배열 아님 · 뺀것이 배열 아님)
  if (!j || typeof j !== 'object' || Array.isArray(j) || !Array.isArray(j.장)) return { ok: false, error: 'INVALID_BOARD_JSON' };
  if (j.뺀것 !== undefined && !Array.isArray(j.뺀것)) return { ok: false, error: 'INVALID_BOARD_JSON' };
  // 동결 제외 + ALL 25% 상한을 최근 작업 표본과 함께 건다
  const admitted = admitBoardCards(j.장, { recentAll: recentAllCount, recentTotal: recentTotalCount, cap });
  return { ok: true, cards: admitted.kept, allShare: admitted.allShare, dropped: [...(j.뺀것 || []).map((x) => ({ card: x, reason: '판이 뺌' })), ...admitted.dropped] };
}
