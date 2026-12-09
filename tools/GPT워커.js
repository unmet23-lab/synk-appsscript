#!/usr/bin/env node
'use strict';
/**
 * GPT워커 — 공식 `codex exec` 기반 격리 사본(Sandbox Worktree) 백엔드 구현 워커(2026-12-09).
 *
 * 왜 있나: Antigravity 메인 세션(네온)이 오케스트레이터를 맡고, 일상 백엔드·자동화·테스트 구현은
 * 6.2 Sol(`gpt-6.2-sol`)에게, r3 원인 3분류로 구현 역량 부족이 확정된 핵심 심장부 모듈만 제한적으로
 * 6.2 아스트라(`gpt-6.2-astra`)에게 위임한다. 자체 루프·자동 승격·같은 계정 자동 재시도는 두지 않는다.
 *
 * 격리 사본 + 2단계 스마트 가드(2026-12-09 유호님 승인 · 3자 교차 검수 반영):
 * - 실행 격리: `codex exec`를 공유 작업 폴더에 직접 돌리지 않고 전용 임시 격리 사본(git worktree / 사본)에서 실행한다.
 *   따라서 같은 시각에 오푸스(화면)·네온·사용자가 본 작업 폴더에서 편집·생성한 파일, 기존 staged/untracked/대용량 파일,
 *   본 작업 폴더의 HEAD와 Git Index는 물리적으로 단 1바이트도 손상되지 않는다.
 * - 기본(단독 백엔드): 저장소 전체 읽기 자유 + 백엔드·도구·테스트 자유 수정·리팩터링.
 *   프론트엔드·UI·디자인 파일과 핵심 운영·관문·성역 파일은 블랙리스트로 반입을 차단한다.
 * - 선택(--허용경로 <접두어,…>): 중대형 혼합 기능에서 오푸스(화면)와 병렬 실행할 때 폴더 단위 허용 목록을 추가로 건다.
 * - 반입 검증: 격리 사본에서 바뀐 허용 파일만 본 작업 폴더로 가져오되, 루트부터 전 상위 경로 심볼릭/정션 검증과
 *   실행 중 동시 수정 충돌 검사를 거친다. 금지 경로 변경·무단 커밋 시 본 폴더에 반입하지 않고 사본을 폐기한다(종료 4).
 *
 * Pro 1번 성역 보호:
 * - --모델 sol(기본): ~/.codex-bake/계정.json의 검수전용 아닌 계정(bake2 → bake3)만 쓴다.
 *   검수전용(bake1)의 폴더·메일이나 본 계정(~/.codex)으로 절대 넘어가지 않는다. 모두 막히면 종료 3.
 *   종료 3이면 오푸스 워커(node tools/원격오푸스워커.js --로컬대체)로 이어 가고, 오푸스 워커도 막히면 유호님께 보고한다
 *   (2026-12-09부터 네온은 코드를 직접 고치지 않는다).
 * - --모델 astra: --사유 필수(r3 구현 역량 부족 판정). 등록된 검수전용 Pro 계정의 주간 잔여 한도가
 *   --아스트라하한(최소 40% 강제) 이상일 때만 실행한다(미등록 시 본 계정 암묵 폴백 금지 · 종료 3).
 *
 * 사용법:
 *   node tools/GPT워커.js [--지시문 <파일>] [--작업폴더 <경로>] [--모델 sol|astra] [--수준 <low|medium|high|xhigh|max>]
 *                         [--허용경로 <접두어1,접두어2>] [--사유 "<r3 진단 사유>"] [--아스트라하한 <40~100>] [--점검]
 *
 * 종료 코드:
 *   0 성공 · 1 실행/환경 오류 · 2 인자 오류 · 3 계정/한도 불가 · 4 스마트 가드/무단 커밋 차단(본 폴더 금지 변경 0건) · 5 동시 수정 충돌
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { candidatePaths, commandFor, codexWindows } = require('../desktop/src/ai-subscriptions.cjs');
const codex계정 = require('./codex계정.js');

const 모델표 = Object.freeze({
  sol: { 모델: 'gpt-6.2-sol', 기본수준: 'high', 기본제한분: 25 },
  astra: { 모델: 'gpt-6.2-astra', 기본수준: 'xhigh', 기본제한분: 40 },
});
const 허용수준들 = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const 아스트라최소하한 = 40;
const 이름꼴 = /^[a-z0-9-]{1,24}$/;

const 프론트금지규칙 = [
  { 이름: '화면 마크업·스타일·벡터·컴포넌트 자산', 식: /\.(?:html?|css|scss|sass|less|svg|vue|svelte|[jt]sx)$/i },
  { 이름: '공개 웹 프론트 폴더(public/ · site-src/)', 식: /^(?!tests\/)(?:.+\/)?(?:public|site-src)\//i },
  { 이름: '데스크톱 렌더러(desktop/renderer/)', 식: /^desktop\/renderer\//i },
  { 이름: '디자인 자산(docs/디자인/)', 식: /^docs\/디자인\//i },
  { 이름: '메신저 화면(tools/company-messenger/public/)', 식: /^tools\/company-messenger\/public\//i },
  { 이름: '체험 프론트 코드·자산(experiences/)', 식: /^experiences\/(?!.*\/tests\/)/i },
];

const 보호금지규칙 = [
  { 이름: 'CI 워크플로(.github/)', 식: /^\.github\//i },
  { 이름: 'Claude 전체 설정·훅·스킬·워크플로(.claude/)', 식: /^\.claude\//i },
  { 이름: 'MCP·Git 설정(.mcp.json · .gitignore · .gitattributes)', 식: /^(?:\.mcp\.json|\.git(?:ignore|attributes))$/i },
  { 이름: '저장소 규칙 문서(AGENTS/CLAUDE/GEMINI/DESIGN.md)', 식: /^(?:.+\/)?(?:AGENTS|CLAUDE|GEMINI)\.md$|^DESIGN\.md$/i },
  { 이름: '운영·계정·관문·결정 정본 문서', 식: /^docs\/(?:AI_운영원칙\.md|AI_계정과_크레딧\.md|_ops\/(?:관문_자동화\.md|결정\.md|돈장부\.json))$/i },
  { 이름: '검수·공개·올리기·성역·워커 핵심 도구', 식: /^tools\/(?:공개\.js|검수묶음\.mjs|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|내커밋올리기\.js|운영사본\.js|GPT워커\.js|codex계정\.js)$/i },
  { 이름: '검수·올리기·인증·키 핵심 라이브러리', 식: /^tools\/lib\/(?:검수증명\.mjs|git-publish-core\.cjs|git-commit-core\.cjs|오픈AI키\.mjs|GPT검수모델\.js|클로드키\.js|클로드구독계정\.js|제미나이구독호출\.js)$/i },
  { 이름: '수집 서버 성역·설치 핵심', 식: /^tools\/수집서버\/(?:서버준비\.sh|설치\.mjs|lib\/(?:줄|부르기gpt)\.mjs)$/i },
  { 이름: '공용 구독 조회 모듈(desktop/src/ai-subscriptions.cjs)', 식: /^desktop\/src\/ai-subscriptions\.cjs$/i },
  { 이름: '워커·정책 관문 시험', 식: /^tests\/(?:GPT워커\.test\.js|검수판11_이원화\.test\.mjs)$/i },
  { 이름: '회사 배포 임시 스크립트(.tmp/company-release-light/)', 식: /^\.tmp\/company-release-light\//i },
];

const 대용량미디어제외 = [
  '/*',
  '!*.mp4', '!*.mov', '!*.avi', '!*.mkv', '!*.webm',
  '!*.wav', '!*.mp3', '!*.flac', '!*.m4a',
  '!*.png', '!*.jpg', '!*.jpeg', '!*.webp', '!*.gif', '!*.ico', '!*.bmp',
  '!*.psd', '!*.ai', '!*.pdf', '!*.zip', '!*.7z', '!*.tar', '!*.gz', '!*.asar',
  '!*.woff', '!*.woff2', '!*.ttf', '!*.otf',
  '!/node_modules/',
];

const 정규경로 = (p) => String(p || '').normalize('NFC').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
const 비교키 = (p) => (process.platform === 'win32' ? 정규경로(p).toLowerCase() : 정규경로(p));
const 해시 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

class 인자오류 extends Error { constructor(m) { super(m); this.종료 = 2; } }

function 굽기뿌리() {
  const p = process.env.CODEX_BAKE_DIR || path.join(os.homedir(), '.codex-bake');
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}

function 본계정자리() {
  const p = path.join(os.homedir(), '.codex');
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}

function 장부읽기() {
  const 경로 = path.join(굽기뿌리(), '계정.json');
  if (!fs.existsSync(경로)) return { 계정: [], 손상: false };
  try {
    const j = JSON.parse(fs.readFileSync(경로, 'utf8'));
    if (!j || typeof j !== 'object' || !Array.isArray(j.계정)) return { 계정: [], 손상: true };
    const 본이름 = new Set();
    for (const a of j.계정) {
      if (!a || typeof a !== 'object' || typeof a.이름 !== 'string' || !이름꼴.test(a.이름)) return { 계정: [], 손상: true };
      const k = a.이름.toLowerCase();
      if (본이름.has(k)) return { 계정: [], 손상: true };
      본이름.add(k);
    }
    return { 계정: j.계정, 손상: false };
  } catch {
    return { 계정: [], 손상: true };
  }
}

/** 금지 경로인지 확인 → 위반 사유 문자열 또는 null. */
function 금지경로사유(상대경로) {
  const rel = 정규경로(상대경로);
  if (!rel) return null;
  for (const r of 프론트금지규칙) if (r.식.test(rel)) return `프론트엔드·UI 금지(${r.이름})`;
  for (const r of 보호금지규칙) if (r.식.test(rel)) return `보호 핵심 파일 금지(${r.이름})`;
  return null;
}

/** 변경 경로 배열을 블랙리스트 + 선택 --허용경로(병렬 모드)로 검사한다. */
function 경로검사(경로들, 허용경로 = null) {
  const 허용 = Array.isArray(허용경로) && 허용경로.length ? 허용경로.map(정규경로).filter(Boolean) : null;
  const 허용키 = 허용 ? 허용.map(비교키) : null;
  const 위반 = [];
  for (const 원경로 of 경로들) {
    const rel = 정규경로(원경로);
    const 금지 = 금지경로사유(rel);
    if (금지) { 위반.push({ 경로: rel, 사유: 금지 }); continue; }
    if (허용키) {
      const k = 비교키(rel);
      if (!허용키.some((접두) => k === 접두 || k.startsWith(`${접두}/`))) {
        위반.push({ 경로: rel, 사유: `병렬 허용 경로 밖(허용: ${허용.join(', ')})` });
      }
    }
  }
  return 위반;
}

function 인자읽기(argv) {
  const o = {
    모델키: 'sol',
    수준: null,
    지시문: null,
    작업폴더: process.cwd(),
    허용경로: null,
    사유: null,
    아스트라하한: 아스트라최소하한,
    제한분: null,
    점검: false,
    도움: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { if (i + 1 >= argv.length) throw new 인자오류(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--도움' || a === '-h' || a === '--help') o.도움 = true;
    else if (a === '--점검') o.점검 = true;
    else if (a === '--모델') o.모델키 = 값().trim().toLowerCase();
    else if (a === '--수준') o.수준 = 값().trim().toLowerCase();
    else if (a === '--지시문') o.지시문 = 값();
    else if (a === '--작업폴더') o.작업폴더 = path.resolve(값());
    else if (a === '--허용경로') {
      const 목록 = 값().split(',').map(정규경로).filter(Boolean);
      if (!목록.length) throw new 인자오류('--허용경로에 유효한 경로 접두어를 준다');
      if (목록.some((p) => path.isAbsolute(p) || p.split('/').some((seg) => seg === '..'))) {
        throw new 인자오류(`--허용경로에 절대 경로나 상위 경로(..)를 넣을 수 없다: ${목록.join(', ')}`);
      }
      o.허용경로 = 목록;
    } else if (a === '--사유') o.사유 = 값().trim();
    else if (a === '--아스트라하한') {
      const n = Number(값());
      if (!Number.isFinite(n) || n < 아스트라최소하한 || n > 100) {
        throw new 인자오류(`--아스트라하한은 ${아스트라최소하한}~100 숫자만 허용한다(성역 40% 하한선 미만 불가)`);
      }
      o.아스트라하한 = n;
    } else if (a === '--제한분') {
      const n = Number(값());
      if (!Number.isFinite(n) || n < 1 || n > 180) throw new 인자오류('--제한분은 1~180 숫자다');
      o.제한분 = n;
    } else throw new 인자오류(`모르는 인자: ${a}`);
  }
  if (!Object.hasOwn(모델표, o.모델키)) throw new 인자오류(`--모델은 sol|astra 가운데 하나다(받음: ${o.모델키})`);
  const 스펙 = 모델표[o.모델키];
  o.모델 = 스펙.모델;
  o.수준 = o.수준 || 스펙.기본수준;
  o.제한분 = o.제한분 ?? 스펙.기본제한분;
  if (!허용수준들.has(o.수준)) throw new 인자오류(`--수준은 ${[...허용수준들].join('|')} 가운데 하나다(받음: ${o.수준})`);
  if (o.모델키 === 'astra' && !o.점검 && !o.도움 && !o.사유) {
    throw new 인자오류('--모델 astra는 r3 원인 3분류로 구현 역량 부족이 확정된 모듈 근거를 --사유 "<근거>"로 적어야 한다');
  }
  return o;
}

function 깨끗한git환경() {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];
  return env;
}

function git실행(cwd, args, extra = {}) {
  return spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd, env: 깨끗한git환경(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, ...extra,
  });
}

function 파일해시스트림(파일경로) {
  const fd = fs.openSync(파일경로, 'r');
  try {
    const h = crypto.createHash('sha256');
    const buf = Buffer.allocUnsafe(64 * 1024);
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (n <= 0) break;
      h.update(buf.subarray(0, n));
    }
    return h.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

/** 폴더 안의 모든 파일·심볼릭 링크를 디스크에서 직접 훑어 비교 맵을 만든다(.git · node_modules 제외, 읽기 실패 시 fail-closed throw). */
function 폴더파일해시맵(뿌리) {
  const 맵 = new Map();
  const 걷기 = (상대접두) => {
    const dir = 상대접두 ? path.join(뿌리, ...상대접두.split('/')) : 뿌리;
    let ents;
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      throw new Error(`격리 사본 디렉터리 스캔 실패(${상대접두 || '.'}): ${e.message}`);
    }
    for (const ent of ents) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue;
      const rel = 상대접두 ? `${상대접두}/${ent.name}` : ent.name;
      const 전체 = path.join(dir, ent.name);
      let st;
      try {
        st = fs.lstatSync(전체);
      } catch (e) {
        throw new Error(`격리 사본 파일 상태 읽기 실패(${rel}): ${e.message}`);
      }
      if (st.isSymbolicLink()) {
        let 대상;
        try {
          대상 = fs.readlinkSync(전체);
        } catch (e) {
          throw new Error(`격리 사본 심볼릭 링크 읽기 실패(${rel}): ${e.message}`);
        }
        맵.set(비교키(rel), { 경로: rel, 종류: 'symlink', sha: `symlink:${대상}`, 링크대상: 대상 });
      } else if (st.isDirectory()) {
        걷기(rel);
      } else if (st.isFile()) {
        맵.set(비교키(rel), {
          경로: rel,
          종류: st.nlink > 1 ? 'hardlink' : 'file',
          nlink: st.nlink,
          sha: 파일해시스트림(전체),
        });
      }
    }
  };
  걷기('');
  return 맵;
}

/** 저장소 루트부터 대상 경로까지 모든 상위 폴더·파일 중 심볼릭 링크/정션/하드링크가 있거나 루트 밖으로 탈출하면 오류 문자열을 돌려준다. */
function 안전경로검사(뿌리, 상대경로) {
  const rel = 정규경로(상대경로);
  const 조각 = rel.split('/');
  if (!rel || path.isAbsolute(rel) || 조각.some((s) => !s || s === '.' || s === '..' || s === '.git')) {
    return `안전하지 않은 상대 경로: ${상대경로}`;
  }
  const 진짜뿌리 = fs.realpathSync.native(뿌리);
  let cur = 진짜뿌리;
  for (let i = 0; i < 조각.length; i += 1) {
    cur = path.join(cur, 조각[i]);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch (e) {
      if (e.code === 'ENOENT') break;
      return `경로 상태 확인 실패(${조각.slice(0, i + 1).join('/')}): ${e.message}`;
    }
    if (st.isSymbolicLink()) return `심볼릭 링크/정션 경로 차단: ${조각.slice(0, i + 1).join('/')}`;
    if (i === 조각.length - 1 && st.isFile() && st.nlink > 1) {
      return `하드링크 대상 덮어쓰기 차단: ${rel}`;
    }
    const 진짜 = fs.realpathSync.native(cur);
    const 차이 = path.relative(진짜뿌리, 진짜);
    if (차이.startsWith('..') || path.isAbsolute(차이)) return `저장소 루트 밖 탈출 차단: ${rel}`;
  }
  return null;
}

/** 단일 파일의 현재 본 폴더 상태를 읽는다(동시 수정 충돌 감지에 사용). */
function 본파일상태(본뿌리, rel) {
  const 오류 = 안전경로검사(본뿌리, rel);
  if (오류) return { 오류 };
  const 전체 = path.join(본뿌리, ...rel.split('/'));
  let st;
  try { st = fs.lstatSync(전체); } catch (e) {
    if (e.code === 'ENOENT') return { 존재: false, 종류: null, sha: null };
    return { 오류: `파일 상태 읽기 실패(${rel}): ${e.message}` };
  }
  if (st.isSymbolicLink()) return { 오류: `심볼릭 링크 차단: ${rel}` };
  if (st.isFile() && st.nlink > 1) return { 오류: `하드링크 대상 차단: ${rel}` };
  if (!st.isFile()) return { 존재: true, 종류: 'dir', sha: 'dir' };
  return { 존재: true, 종류: 'file', sha: 파일해시스트림(전체) };
}

/** 본 저장소의 HEAD · 로컬 브랜치/stash refs · staged index 내용 지문을 찍는다(다른 세션의 git fetch/status stat 캐시 갱신과 구분). */
function 본git지문(본뿌리) {
  const h = git실행(본뿌리, ['--no-optional-locks', 'rev-parse', '--verify', 'HEAD']);
  const head = h.status === 0 ? String(h.stdout || '').trim() : null;
  const refs = git실행(본뿌리, ['--no-optional-locks', 'for-each-ref', 'refs/heads', 'refs/stash']);
  if (refs.error || refs.status !== 0) {
    throw new Error(`본 저장소 refs 조회 실패: ${String(refs.stderr || refs.error?.message || '').trim()}`);
  }
  const idx = git실행(본뿌리, ['--no-optional-locks', 'ls-files', '-s', '-z']);
  if (idx.error || idx.status !== 0) {
    throw new Error(`본 저장소 staged index 조회 실패: ${String(idx.stderr || idx.error?.message || '').trim()}`);
  }
  return {
    head,
    refsSha: 해시(Buffer.from(String(refs.stdout || ''), 'utf8')),
    indexSha: 해시(Buffer.from(String(idx.stdout || ''), 'utf8')),
  };
}

/** 본 저장소의 .gitignore 기준으로 무시되는 경로 집합을 돌려준다(금지 가드 통과 뒤 임시 빌드 산출물 반입 방지용). */
function 본무시경로집합(본뿌리, 경로들) {
  if (!경로들.length) return new Set();
  const r = git실행(본뿌리, ['--no-optional-locks', 'check-ignore', '--stdin', '-z'], { input: `${경로들.join('\0')}\0` });
  if (r.error || (r.status !== 0 && r.status !== 1)) {
    throw new Error(`git check-ignore 실패(${r.status}): ${String(r.stderr || r.error?.message || '').trim()}`);
  }
  return new Set(String(r.stdout || '').split('\0').map(정규경로).filter(Boolean).map(비교키));
}

/** 격리 사본(임시 worktree 또는 사본)을 만들고 본 폴더의 허용 미커밋 변경을 초기 반영한다. */
function 격리사본만들기(본뿌리, 앞HEAD, 허용경로) {
  const 사본뿌리 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-sb-')));
  let 워크트리임 = false;
  try {
    if (앞HEAD) {
      const ls = git실행(본뿌리, ['--no-optional-locks', 'ls-files']);
      if (ls.error || ls.status !== 0) {
        throw new Error(`본 저장소 ls-files 실패: ${String(ls.stderr || ls.error?.message || '').trim()}`);
      }
      const 추적수 = String(ls.stdout || '').split('\n').filter(Boolean).length;
      if (추적수 <= 6000) {
        const w = git실행(본뿌리, ['worktree', 'add', '--detach', '--force', 사본뿌리, 앞HEAD]);
        if (w.status !== 0) throw new Error(`격리 워크트리 생성 실패: ${String(w.stderr || '').trim()}`);
      } else {
        const w = git실행(본뿌리, ['worktree', 'add', '--detach', '--no-checkout', '--force', 사본뿌리, 앞HEAD]);
        if (w.status !== 0) throw new Error(`격리 sparse 워크트리 생성 실패: ${String(w.stderr || '').trim()}`);
        const sp = git실행(사본뿌리, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: `${대용량미디어제외.join('\n')}\n` });
        if (sp.status !== 0) throw new Error(`격리 sparse-checkout 설정 실패: ${String(sp.stderr || '').trim()}`);
        const co = git실행(사본뿌리, ['checkout', '-q', 앞HEAD]);
        if (co.status !== 0) throw new Error(`격리 워크트리 checkout 실패: ${String(co.stderr || '').trim()}`);
      }
      워크트리임 = true;

      // 본 폴더의 허용 대상 미커밋 변경(수정·신규·삭제)을 격리 사본에 초기 오버레이(본 폴더는 읽기만!)
      const st = git실행(본뿌리, ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']);
      if (st.error || st.status !== 0) {
        throw new Error(`본 저장소 git status 실패: ${String(st.stderr || st.error?.message || '').trim()}`);
      }
      for (const raw of String(st.stdout || '').split('\0')) {
        if (!raw || raw.length < 4) continue;
        const rel = 정규경로(raw.slice(3));
        if (!rel) continue;
        if (경로검사([rel], 허용경로).length > 0) continue; // 금지·허용 밖 미커밋은 격리 사본에 굳이 덮지 않고 본 폴더에 무손상 보존
        const 본체 = 본파일상태(본뿌리, rel);
        if (본체.오류) continue;
        const 사본검사 = 안전경로검사(사본뿌리, rel);
        if (사본검사) throw new Error(`격리 사본 초기 반영 경로 차단(${rel}): ${사본검사}`);
        const 대상 = path.join(사본뿌리, ...rel.split('/'));
        if (본체.존재 && 본체.종류 === 'file') {
          fs.mkdirSync(path.dirname(대상), { recursive: true });
          const 임시 = `${대상}.synk-init-${process.pid}-${crypto.randomUUID()}`;
          fs.copyFileSync(path.join(본뿌리, ...rel.split('/')), 임시);
          fs.renameSync(임시, 대상);
        } else if (!본체.존재) {
          fs.rmSync(대상, { force: true });
        }
      }
    } else {
      // 초기 무커밋 저장소(HEAD 없음): 본 저장소 .git과 완전히 끊긴 독립 복사본 + 새 git init
      fs.cpSync(본뿌리, 사본뿌리, {
        recursive: true,
        verbatimSymlinks: true,
        filter: (src) => {
          const base = path.basename(src);
          return base !== 'node_modules' && base !== '.git';
        },
      });
      const initR = git실행(사본뿌리, ['init', '-q']);
      if (initR.error || initR.status !== 0) {
        throw new Error(`격리 무커밋 사본 git init 실패: ${String(initR.stderr || initR.error?.message || '').trim()}`);
      }
      for (const k of ['user.name', 'user.email', 'core.autocrlf']) {
        const v = git실행(본뿌리, ['--no-optional-locks', 'config', '--local', '--get', k]);
        if (v.status === 0 && String(v.stdout || '').trim()) {
          git실행(사본뿌리, ['config', k, String(v.stdout || '').trim()]);
        }
      }
    }
    const 초기사본맵 = 폴더파일해시맵(사본뿌리);
    return { 사본뿌리, 워크트리임, 초기사본맵 };
  } catch (e) {
    격리사본정리(본뿌리, 사본뿌리, 워크트리임);
    throw e;
  }
}

function 격리사본정리(본뿌리, 사본뿌리, 워크트리임) {
  if (!사본뿌리) return;
  if (워크트리임) {
    try { git실행(본뿌리, ['worktree', 'remove', '--force', 사본뿌리]); } catch { /* ignore */ }
    try { git실행(본뿌리, ['worktree', 'prune']); } catch { /* ignore */ }
  }
  try { fs.rmSync(사본뿌리, { recursive: true, force: true, maxRetries: 5 }); } catch { /* ignore */ }
}

/** 격리 사본의 실행 전/후 실제 디스크 파일맵과 HEAD·Index를 대조해 모든 변경 경로를 추출한다. */
function 사본변경찾기(사본뿌리, 초기사본맵, 앞HEAD) {
  const 뒤HEAD응답 = git실행(사본뿌리, ['rev-parse', '--verify', 'HEAD']);
  const 뒤HEAD = 뒤HEAD응답.status === 0 ? String(뒤HEAD응답.stdout || '').trim() : null;
  const 무단커밋 = 앞HEAD !== 뒤HEAD;
  const 뒤사본맵 = 폴더파일해시맵(사본뿌리);

  const 바뀐키들 = new Map(); // 비교키 -> 표시 경로
  for (const [k, a] of 초기사본맵.entries()) {
    const b = 뒤사본맵.get(k);
    if (!b || a.종류 !== b.종류 || a.sha !== b.sha || a.경로 !== b.경로) {
      바뀐키들.set(k, b?.경로 || a.경로);
    }
  }
  for (const [k, b] of 뒤사본맵.entries()) {
    if (!초기사본맵.has(k)) 바뀐키들.set(k, b.경로);
  }

  // 무단 커밋 시 커밋된 경로도 합친다(HEAD가 없던 저장소의 첫 커밋 포함)
  if (무단커밋) {
    const d = 앞HEAD
      ? git실행(사본뿌리, ['diff', '--name-only', '-z', `${앞HEAD}..${뒤HEAD}`])
      : (뒤HEAD ? git실행(사본뿌리, ['ls-tree', '-r', '--name-only', '-z', 뒤HEAD]) : { status: 1 });
    if (d.status === 0) {
      for (const rel of String(d.stdout || '').split('\0').map(정규경로).filter(Boolean)) {
        if (!바뀐키들.has(비교키(rel))) 바뀐키들.set(비교키(rel), rel);
      }
    }
  }
  return {
    무단커밋,
    뒤HEAD,
    뒤사본맵,
    바뀐경로: [...바뀐키들.values()].sort(),
  };
}

/** 실행 시작 시점의 본 폴더 기준 해시 맵(반입 대상 경로의 동시 수정 충돌 감지용). */
function 본초기기준찍기(본뿌리, 앞HEAD) {
  const 맵 = new Map();
  if (앞HEAD) {
    // HEAD 시점의 파일 해시는 필요 시 git으로 읽고, 현재 dirty 파일들의 해시만 즉시 저장한다
    const st = git실행(본뿌리, ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']);
    if (st.error || st.status !== 0) {
      throw new Error(`본 폴더 초기 기준 조회 실패(git status): ${String(st.stderr || st.error?.message || '').trim()}`);
    }
    for (const raw of String(st.stdout || '').split('\0')) {
      if (!raw || raw.length < 4) continue;
      const rel = 정규경로(raw.slice(3));
      if (!rel) continue;
      맵.set(비교키(rel), 본파일상태(본뿌리, rel));
    }
  } else {
    for (const [k, v] of 폴더파일해시맵(본뿌리).entries()) {
      맵.set(k, { 존재: true, 종류: v.종류, sha: v.sha });
    }
  }
  return { 앞HEAD, 맵 };
}

function 실행전본해시조회(본기준, 초기사본맵, rel) {
  const k = 비교키(rel);
  if (본기준.맵.has(k)) return 본기준.맵.get(k);
  const 사본초기 = 초기사본맵.get(k);
  if (사본초기) return { 존재: true, 종류: 사본초기.종류, sha: 사본초기.sha };
  return { 존재: false, 종류: null, sha: null };
}

function 원자복사(원본, 대상) {
  fs.mkdirSync(path.dirname(대상), { recursive: true });
  const 임시 = `${대상}.synk-tmp-${process.pid}-${crypto.randomUUID()}`;
  try {
    fs.copyFileSync(원본, 임시);
    fs.renameSync(임시, 대상);
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* ignore */ }
    throw e;
  }
}

function 원자버퍼쓰기(대상, 버퍼) {
  fs.mkdirSync(path.dirname(대상), { recursive: true });
  const 임시 = `${대상}.synk-tmp-${process.pid}-${crypto.randomUUID()}`;
  try {
    fs.writeFileSync(임시, 버퍼);
    fs.renameSync(임시, 대상);
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* ignore */ }
    throw e;
  }
}

/** 격리 사본에서 허용된 변경만 본 작업 폴더로 안전하게 반입한다(동시 수정 충돌 · 본/사본 심볼릭/하드링크 차단 · 임시파일 원자 교체 · 디스크 백업 롤백). */
function 허용변경반입(본뿌리, 사본뿌리, 허용경로들, 초기사본맵, 뒤사본맵, 본기준) {
  const 충돌 = [];
  const 계획 = [];
  for (const rel of 허용경로들) {
    const 경로오류 = 안전경로검사(본뿌리, rel);
    if (경로오류) { 충돌.push(경로오류); continue; }
    const 사본항목 = 뒤사본맵.get(비교키(rel));
    if (사본항목) {
      if (사본항목.종류 === 'symlink') {
        충돌.push(`심볼릭 링크 생성 반입 차단: ${rel}`);
        continue;
      }
      if (사본항목.종류 === 'hardlink' || (사본항목.nlink && 사본항목.nlink > 1)) {
        충돌.push(`하드링크 생성 반입 차단: ${rel}`);
        continue;
      }
      const 사본경로오류 = 안전경로검사(사본뿌리, 사본항목.경로);
      if (사본경로오류) {
        충돌.push(`격리 사본 원본 경로 차단(${rel}): ${사본경로오류}`);
        continue;
      }
    }
    const 이전본 = 실행전본해시조회(본기준, 초기사본맵, rel);
    const 현재본 = 본파일상태(본뿌리, rel);
    if (현재본.오류) { 충돌.push(현재본.오류); continue; }
    if (이전본.오류) { 충돌.push(이전본.오류); continue; }
    const 동시변경 = 이전본.존재 !== 현재본.존재 || 이전본.종류 !== 현재본.종류 || 이전본.sha !== 현재본.sha;
    if (동시변경) {
      충돌.push(`동시 수정 충돌(실행 중 다른 작업이 본 폴더에서 수정함 — 덮어쓰지 않음): ${rel}`);
      continue;
    }
    계획.push({ rel, 사본항목, 원래존재: 현재본.존재 && 현재본.종류 === 'file' });
  }
  if (충돌.length) return { 반영수: 0, 충돌 };

  const 백업뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-bak-'));
  const 반영완료 = [];
  try {
    for (let idx = 0; idx < 계획.length; idx += 1) {
      const { rel, 사본항목, 원래존재 } = 계획[idx];
      // 복사 직전 본 대상 및 사본 원본 경로 재확인(심볼릭/하드링크 검증)
      const 재검사 = 안전경로검사(본뿌리, rel);
      if (재검사) throw new Error(재검사);
      if (사본항목) {
        const 사본재검사 = 안전경로검사(사본뿌리, 사본항목.경로);
        if (사본재검사) throw new Error(`격리 사본 원본 검증 실패(${rel}): ${사본재검사}`);
      }
      const 본대상 = path.join(본뿌리, ...rel.split('/'));
      let 백업경로 = null;
      if (원래존재) {
        백업경로 = path.join(백업뿌리, `${idx}.bak`);
        fs.copyFileSync(본대상, 백업경로);
      }
      if (사본항목 && 사본항목.종류 === 'file') {
        원자복사(path.join(사본뿌리, ...사본항목.경로.split('/')), 본대상);
      } else {
        fs.rmSync(본대상, { force: true });
      }
      반영완료.push({ rel, 본대상, 원래존재, 백업경로 });
    }
    try { fs.rmSync(백업뿌리, { recursive: true, force: true }); } catch { /* ignore */ }
  } catch (e) {
    const 복원실패 = [];
    for (let i = 반영완료.length - 1; i >= 0; i -= 1) {
      const { rel, 본대상, 원래존재, 백업경로 } = 반영완료[i];
      try {
        if (원래존재 && 백업경로) 원자복사(백업경로, 본대상);
        else fs.rmSync(본대상, { force: true });
      } catch (re) {
        복원실패.push(`${rel}(${re.message})`);
      }
    }
    if (복원실패.length === 0) {
      try { fs.rmSync(백업뿌리, { recursive: true, force: true }); } catch { /* ignore */ }
      throw new Error(`반입 중 오류 발생(이전 변경 롤백 완료): ${e.message}`);
    }
    throw new Error(`반입 중 오류 발생(${e.message}) — 일부 파일 롤백 실패(${복원실패.join(', ')}) · 원본 디스크 백업 보존 위치: ${백업뿌리}`);
  }
  return { 반영수: 계획.length, 충돌: [] };
}

function 기본금지안내(허용경로 = null) {
  const 줄 = [
    '[SYNK GPT 백엔드 워커 작업 범위 안내]',
    '- 저장소 전체 파일 읽기와 백엔드·도구·테스트 안에서의 자유로운 리팩터링·모듈 분리는 제한 없이 허용된다.',
    '- 단, 프론트엔드·UI·디자인 파일(*.html, *.css, *.scss, *.svg, *.jsx, *.tsx, public/, site-src/, desktop/renderer/, docs/디자인/, experiences/)과 핵심 운영·검수·성역 관문 파일(AGENTS.md, GEMINI.md, docs/AI_운영원칙.md, docs/AI_계정과_크레딧.md, .github/, .claude/, tools/공개.js, tools/검수묶음.mjs, tools/lib/검수증명.mjs, tools/GPT워커.js, tools/codex계정.js 등)은 절대 수정하거나 새로 만들지 않는다.',
    '- 화면 수정이 함께 필요하면 직접 고치지 말고 응답 맨 끝에 `## UI 전달 메모` 절로 필요한 변경만 적는다(오푸스 워커가 맡는다).',
    '- 별도 지시가 없으면 `git commit`이나 `git push`를 하지 않는다.',
  ];
  if (Array.isArray(허용경로) && 허용경로.length) {
    줄.push(`- [병렬 모드 추가 제약] 이번 실행은 화면 워커와 병렬 진행 중이므로 다음 경로 접두어 안의 파일만 수정·생성한다: ${허용경로.join(', ')}`);
  }
  return 줄.join('\n');
}

function codex명령(args) {
  const 시험 = process.env.CODEX_BIN;
  if (시험) {
    return /\.[cm]?js$/i.test(시험)
      ? { command: process.execPath, argv: [시험, ...args], verbatim: false }
      : commandFor(시험, args, { platform: process.platform, env: process.env });
  }
  const 파일 = candidatePaths('codex', { platform: process.platform, env: process.env, home: os.homedir() }).find((p) => fs.existsSync(p));
  if (!파일) throw new Error('codex 실행 파일을 찾지 못했다 — Codex CLI 설치를 확인한다');
  return commandFor(파일, args, { platform: process.platform, env: process.env });
}

function 계정폴더실제자리(이름) {
  if (!이름 || !이름꼴.test(이름)) return null;
  const p = path.join(굽기뿌리(), 이름);
  try { return fs.realpathSync.native(p); } catch { return null; }
}

/** 모델 키(sol|astra)에 맞는 구독 계정과 실시간 한도를 점검·선택한다. */
async function 계정고르기({ 모델키, 아스트라하한 = 아스트라최소하한, 묻기함수 = codex계정.묻기, 장부 = null } = {}) {
  const 적용아스트라하한 = Math.max(아스트라최소하한, Number.isFinite(Number(아스트라하한)) ? Number(아스트라하한) : 아스트라최소하한);
  const 원장부 = Array.isArray(장부) ? { 계정: 장부, 손상: false } : 장부읽기();
  if (원장부.손상) {
    return { 선택: null, 점검목록: [{ 이름: '계정.json', 원래이름: null, home: null, 요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null, 가능: false, 까닭: '계정 장부(계정.json) 손상 — 안전을 위해 실행하지 않음' }] };
  }
  const 목록 = 원장부.계정;
  const 본자리 = 본계정자리();
  const 성역항목들 = 목록.filter((a) => a.검수전용);
  const 성역자리집합 = new Set([본자리, ...성역항목들.map((a) => 계정폴더실제자리(a.이름)).filter(Boolean)].map(비교키));
  const 성역메일집합 = new Set(성역항목들.filter((a) => a.메일).map((a) => String(a.메일).toLowerCase()));

  // astra는 명시적으로 등록된 검수전용 성역 계정만 허용한다(미등록 시 ~/.codex 암묵 폴백 금지).
  const 후보들 = 모델키 === 'astra'
    ? 성역항목들.map((a) => ({ 이름: a.이름, 메일: a.메일, 성역: true, 로그인필요: !!a.로그인필요 }))
    : [...목록]
      .filter((a) => !a.검수전용)
      .sort((x, y) => !!x.예비 - !!y.예비)
      .map((a) => ({ 이름: a.이름, 메일: a.메일, 성역: false, 로그인필요: !!a.로그인필요 }));

  const 점검목록 = [];
  let 선택 = null;
  for (const 후보 of 후보들) {
    const home = 계정폴더실제자리(후보.이름);
    if (!후보.이름 || !이름꼴.test(후보.이름) || !home) {
      점검목록.push({
        이름: 후보.이름 || '(이름 없음)', 원래이름: 후보.이름, home: null,
        요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null,
        가능: false, 까닭: '계정 폴더 없음·경로 확인 실패',
      });
      continue;
    }
    if (모델키 === 'sol' && (성역자리집합.has(비교키(home)) || (후보.메일 && 성역메일집합.has(String(후보.메일).toLowerCase())))) {
      점검목록.push({
        이름: 후보.이름, 원래이름: 후보.이름, home,
        요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null,
        가능: false, 까닭: '성역(검수전용·본 계정)과 경로 또는 메일이 같아 제외',
      });
      continue;
    }
    if (후보.로그인필요) {
      점검목록.push({
        이름: 후보.이름, 원래이름: 후보.이름, home,
        요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null,
        가능: false, 까닭: '로그인 필요(장부 표시)',
      });
      continue;
    }
    let 정보 = null, 한도 = null;
    try {
      [정보, 한도] = await 묻기함수(후보.이름, [
        { method: 'account/read', params: {} },
        { method: 'account/rateLimits/read', params: {} },
      ]);
    } catch { /* 읽기 실패 → fail-closed 건너뜀 */ }
    const 실제메일 = 정보?.account?.email ? String(정보.account.email).toLowerCase() : null;
    const 요금제 = 정보?.account?.planType || null;
    const 원시한도 = 한도?.rateLimits || Object.values(한도?.rateLimitsByLimitId || {})[0] || {};
    const { weekly, session } = codexWindows(원시한도);
    // 원시 usedPercent가 명시적 유한 숫자(0..100)일 때만 채택(null → 0 변환 및 5시간 창 손상 차단)
    const 주간원시 = [원시한도.primary, 원시한도.secondary].find((w) => w && Number(w.windowDurationMins) >= 6 * 1440);
    const 세션원시 = [원시한도.primary, 원시한도.secondary].find((w) => w && w !== 주간원시);
    const 유효백분율 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
    const 주간사용 = 유효백분율(주간원시?.usedPercent)
      ? 주간원시.usedPercent
      : (유효백분율(weekly?.usedPercent) && 주간원시?.usedPercent != null ? weekly.usedPercent : null);
    const 세션사용 = 유효백분율(세션원시?.usedPercent)
      ? 세션원시.usedPercent
      : (유효백분율(session?.usedPercent) && 세션원시?.usedPercent != null ? session.usedPercent : null);
    const 창손상 = Boolean((주간원시 && !유효백분율(주간원시.usedPercent)) || (세션원시 && !유효백분율(세션원시.usedPercent)));
    const 잔여주간 = 주간사용 == null ? null : Math.max(0, 100 - 주간사용);
    const 열림 = Boolean(실제메일) && !창손상 && 주간사용 != null && codex계정.한도판정(한도);

    let 가능 = 열림;
    let 까닭 = !실제메일 ? '로그인 필요·조회 실패' : 창손상 ? '한도 창 데이터 손상·조회 실패' : !열림 ? '한도 도달·조회 실패' : '사용 가능';
    if (가능 && 모델키 === 'sol' && 성역메일집합.has(실제메일)) {
      가능 = false;
      까닭 = '실시간 로그인 메일이 성역(검수전용) 계정과 같아 제외';
    }
    if (가능 && 후보.메일 && 실제메일 !== String(후보.메일).toLowerCase()) {
      가능 = false;
      까닭 = '실시간 로그인 메일이 장부 기록과 다름(오배정 차단)';
    }
    if (가능 && 모델키 === 'astra') {
      if (요금제 !== 'pro') { 가능 = false; 까닭 = `Pro 구독 전용(현재 ${요금제 || '미확인'})`; }
      else if (잔여주간 == null || 잔여주간 < 적용아스트라하한) {
        가능 = false;
        까닭 = `아스트라 성역 잔여 한도 부족(잔여 ${잔여주간 ?? '?'}% < 하한 ${적용아스트라하한}%)`;
      }
    }
    const 항목 = {
      이름: 후보.이름,
      원래이름: 후보.이름,
      메일: 실제메일,
      home,
      요금제,
      주간사용,
      잔여주간,
      세션사용,
      가능,
      까닭,
    };
    점검목록.push(항목);
    if (!선택 && 가능) 선택 = 항목;
  }
  return { 선택, 점검목록 };
}

/** exec 직전 선택한 계정의 최신 장부 상태와 실시간 로그인 메일을 다시 확인한다(표준입력·사본 준비 중 재로그인·성역 충돌 차단). */
async function 계정실행직전확인({ 선택, 모델키, 묻기함수 = codex계정.묻기, 장부 = null } = {}) {
  const 원장부 = Array.isArray(장부) ? { 계정: 장부, 손상: false } : 장부읽기();
  if (원장부.손상) return { 통과: false, 까닭: '실행 직전 재확인: 계정 장부(계정.json) 손상' };
  const 목록 = 원장부.계정;
  const 항목 = 목록.find((a) => a.이름 === 선택.이름);
  if (!항목) return { 통과: false, 까닭: `실행 직전 재확인: 장부에서 ${선택.이름} 계정이 사라짐` };
  if (항목.로그인필요) return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름}이 로그인 필요(재로그인 제외) 상태로 바뀜` };
  const 본자리 = 본계정자리();
  const 성역항목들 = 목록.filter((a) => a.검수전용);
  const 성역자리집합 = new Set([본자리, ...성역항목들.map((a) => 계정폴더실제자리(a.이름)).filter(Boolean)].map(비교키));
  const 성역메일집합 = new Set(성역항목들.filter((a) => a.메일).map((a) => String(a.메일).toLowerCase()));
  const home = 계정폴더실제자리(항목.이름);
  if (!home || 비교키(home) !== 비교키(선택.home)) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 계정 폴더 경로가 변경됨` };
  }
  if (모델키 === 'sol' && (항목.검수전용 || 성역자리집합.has(비교키(home)) || (항목.메일 && 성역메일집합.has(String(항목.메일).toLowerCase())))) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름}이 성역(검수전용)과 겹쳐 차단` };
  }
  if (모델키 === 'astra' && !항목.검수전용) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름}의 검수전용 성역 등록이 해제됨` };
  }
  const 최초메일 = 선택?.메일 ? String(선택.메일).toLowerCase() : null;
  const 장부메일 = 항목?.메일 ? String(항목.메일).toLowerCase() : null;
  if (!최초메일) return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 최초 선택 메일 누락` };
  if (!장부메일) return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 장부 메일 누락` };
  let 정보 = null;
  try {
    [정보] = await 묻기함수(항목.이름, [{ method: 'account/read', params: {} }]);
  } catch { /* fail-closed */ }
  const 실제메일 = 정보?.account?.email ? String(정보.account.email).toLowerCase() : null;
  if (!실제메일) return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 실시간 로그인 메일 확인 실패` };
  if (모델키 === 'sol' && 성역메일집합.has(실제메일)) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 실시간 로그인 메일이 성역(검수전용)과 같아 차단` };
  }
  if (최초메일 !== 장부메일 || 장부메일 !== 실제메일) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 최초·장부·실시간 로그인 메일 불일치(재등록·토큰 교체 차단)` };
  }
  return { 통과: true, 까닭: null };
}

function codexExec호출({ 작업폴더, 모델, 수준, home, 프롬프트, 제한ms }) {
  return new Promise((resolve) => {
    const args = [
      'exec', '--ephemeral', '--skip-git-repo-check', '--full-auto',
      '-C', 작업폴더, '-m', 모델, '-c', `model_reasoning_effort="${수준}"`, '-',
    ];
    const { command, argv, verbatim } = codex명령(args);
    const env = { ...process.env };
    codex계정.구독키지우기(env);
    if (home) env.CODEX_HOME = home;
    else delete env.CODEX_HOME;

    let 출력 = '', 오류 = '', 시간초과 = false;
    const child = spawn(command, argv, {
      cwd: 작업폴더, env, windowsVerbatimArguments: verbatim, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    const 시계 = setTimeout(() => {
      시간초과 = true;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else child.kill('SIGTERM');
    }, 제한ms);
    child.stdout.on('data', (d) => { 출력 += d; process.stdout.write(d); });
    child.stderr.on('data', (d) => { 오류 += d; process.stderr.write(d); });
    child.on('error', (e) => { clearTimeout(시계); resolve({ code: -1, 출력, 오류: `${오류}\n${e.message}`, 시간초과 }); });
    child.on('close', (code) => { clearTimeout(시계); resolve({ code: code ?? 1, 출력, 오류, 시간초과 }); });
    child.stdin.on('error', () => {});
    child.stdin.end(프롬프트);
  });
}

function 표준입력읽기() {
  if (process.stdin.isTTY) return Promise.resolve('');
  return new Promise((resolve) => {
    const 조각 = [];
    process.stdin.on('data', (d) => 조각.push(d));
    process.stdin.on('end', () => resolve(Buffer.concat(조각).toString('utf8')));
    process.stdin.on('error', () => resolve(''));
  });
}

async function 실행하기(argv, { 묻기함수 = codex계정.묻기, 장부 = null } = {}) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch (e) {
    console.error(`[GPT워커] ${e.message}`);
    return e.종료 || 2;
  }
  if (옵션.도움) {
    console.log('사용: node tools/GPT워커.js [--지시문 <파일>] [--작업폴더 <경로>] [--모델 sol|astra] [--수준 <low|medium|high|xhigh|max>] [--허용경로 <접두어,…>] [--사유 "<r3 진단 사유>"] [--아스트라하한 <40~100>] [--점검]');
    return 0;
  }

  const { 선택, 점검목록 } = await 계정고르기({ 모델키: 옵션.모델키, 아스트라하한: 옵션.아스트라하한, 묻기함수, 장부 });
  if (옵션.점검) {
    console.log(`[GPT워커 점검] 모델=${옵션.모델}(${옵션.수준}) · 선택=${선택 ? 선택.이름 : '없음'}`);
    for (const a of 점검목록) {
      console.log(`  - ${a.이름} (${a.요금제 || '?'}) 주간 ${a.주간사용 ?? '?'}% / 5시간 ${a.세션사용 ?? '?'}% → ${a.까닭}`);
    }
    if (!점검목록.length && 옵션.모델키 === 'astra') {
      console.log('  - 등록된 검수전용(성역) Pro 계정 없음 — node tools/codex계정.js --검수전용 bake1 으로 먼저 격리 등록한다');
    }
    return 선택 ? 0 : 3;
  }

  if (!선택) {
    console.error(`[GPT워커] 쓸 수 있는 ${옵션.모델키 === 'astra' ? '아스트라 성역 Pro(검수전용 등록)' : '일상 백엔드(비성역)'} 계정이 없다 — 오푸스 워커(node tools/원격오푸스워커.js --로컬대체)로 이어 가고, 오푸스 워커도 막히면 유호님께 보고한다(네온은 코드를 직접 고치지 않는다).`);
    for (const a of 점검목록) console.error(`  - ${a.이름}: ${a.까닭}`);
    return 3;
  }

  let 원지시문 = '';
  if (옵션.지시문) {
    const f = path.resolve(옵션.지시문);
    if (!fs.existsSync(f)) { console.error(`[GPT워커] 지시문 파일이 없다: ${f}`); return 2; }
    원지시문 = fs.readFileSync(f, 'utf8');
  } else {
    원지시문 = await 표준입력읽기();
  }
  if (!원지시문.trim()) {
    console.error('[GPT워커] 지시문이 비어 있다 — --지시문 <파일> 또는 표준입력으로 넘긴다');
    return 2;
  }

  const top = git실행(옵션.작업폴더, ['rev-parse', '--show-toplevel']);
  if (top.error || top.status !== 0) {
    console.error(`[GPT워커] git 작업 폴더를 확인하지 못했다(${옵션.작업폴더}): ${String(top.stderr || top.error?.message || '').trim()}`);
    return 1;
  }
  const 본뿌리 = fs.realpathSync.native(path.resolve(String(top.stdout || '').trim()));
  const 진짜작업폴더 = fs.realpathSync.native(옵션.작업폴더);
  const 상대작업폴더 = 정규경로(path.relative(본뿌리, 진짜작업폴더));
  const 앞HEAD응답 = git실행(본뿌리, ['--no-optional-locks', 'rev-parse', '--verify', 'HEAD']);
  const 앞HEAD = 앞HEAD응답.status === 0 ? String(앞HEAD응답.stdout || '').trim() : null;
  let 본기준, 사본;
  try {
    본기준 = 본초기기준찍기(본뿌리, 앞HEAD);
    사본 = 격리사본만들기(본뿌리, 앞HEAD, 옵션.허용경로);
  } catch (e) {
    console.error(`[GPT워커] ${e.message}`);
    return 1;
  }

  const 사본작업폴더 = 상대작업폴더 && fs.existsSync(path.join(사본.사본뿌리, ...상대작업폴더.split('/')))
    ? path.join(사본.사본뿌리, ...상대작업폴더.split('/'))
    : 사본.사본뿌리;

  try {
    const 직전확인 = await 계정실행직전확인({ 선택, 모델키: 옵션.모델키, 묻기함수, 장부 });
    if (!직전확인.통과) {
      console.error(`[GPT워커] ${직전확인.까닭} — codex exec를 실행하지 않고 종료한다`);
      return 3;
    }
    const 전git지문 = 본git지문(본뿌리);
    const 전체프롬프트 = `${기본금지안내(옵션.허용경로)}\n\n${원지시문}`;
    console.error(`[GPT워커] 시작(격리 사본) · 모델 ${옵션.모델}-${옵션.수준} · 계정 ${선택.이름}(주간 ${선택.주간사용 ?? '?'}%)${옵션.허용경로 ? ` · 병렬 허용 ${옵션.허용경로.join(',')}` : ' · 단독 백엔드 스마트 가드'}${옵션.사유 ? ` · 사유: ${옵션.사유}` : ''}`);

    const r = await codexExec호출({
      작업폴더: 사본작업폴더,
      모델: 옵션.모델,
      수준: 옵션.수준,
      home: 선택.home,
      프롬프트: 전체프롬프트,
      제한ms: 옵션.제한분 * 60_000,
    });

    const 후git지문 = 본git지문(본뿌리);
    const 본git변조 = 전git지문.head !== 후git지문.head || 전git지문.refsSha !== 후git지문.refsSha || 전git지문.indexSha !== 후git지문.indexSha;
    if (본git변조) {
      console.error('[GPT워커] 본 저장소 git 상태(HEAD·refs·index) 변조 감지 — 격리 사본 변경은 1건도 반입하지 않고 폐기한다');
      return 4;
    }

    const 변경 = 사본변경찾기(사본.사본뿌리, 사본.초기사본맵, 앞HEAD);
    const 위반들 = 경로검사(변경.바뀐경로, 옵션.허용경로);
    if (변경.무단커밋) {
      console.error(`[GPT워커] 무단 git commit 감지(${앞HEAD ? 앞HEAD.slice(0, 8) : '없음'} → ${변경.뒤HEAD ? 변경.뒤HEAD.slice(0, 8) : '없음'}) — 격리 사본을 폐기해 본 작업 폴더와 HEAD는 전혀 변경되지 않았다.`);
      for (const v of 위반들) console.error(`  - 금지 경로 커밋 포함: ${v.경로} (${v.사유})`);
      return 4;
    }
    if (위반들.length) {
      console.error(`[GPT워커] 스마트 가드 위반 ${위반들.length}건 — 원자성 보호를 위해 본 작업 폴더에 1건도 반입하지 않고 격리 사본 전체를 폐기했다:`);
      for (const v of 위반들) console.error(`  - ${v.경로}: ${v.사유}`);
      return 4;
    }
    if (r.시간초과) {
      console.error(`[GPT워커] 시간 초과(${옵션.제한분}분) — 반쪽 변경 반입을 막기 위해 격리 사본을 폐기했다`);
      return 1;
    }
    const 끝오류 = r.code !== 0 ? codex계정.코덱스오류(r).pop() : null;
    if (끝오류 && codex계정.한도문구.test(끝오류)) {
      console.error(`[GPT워커] 실행 중 한도 도달(${선택.이름}) — 같은 계정 자동 재시도·자동 승격 없이 종료하고 격리 사본을 폐기했다`);
      return 3;
    }
    if (r.code !== 0) {
      console.error(`[GPT워커] codex exec 비정상 종료(원래 코드 ${r.code}) — 래퍼 종료 코드 1로 정규화하고 격리 사본을 폐기했다`);
      return 1;
    }

    // 금지 가드·실행 성공을 모두 통과한 뒤, 본 저장소 .gitignore 대상인 신규 임시 산출물은 반입에서 제외한다.
    const 무시집합 = 본무시경로집합(본뿌리, 변경.바뀐경로);
    const 반입대상 = 변경.바뀐경로.filter((p) => !무시집합.has(비교키(p)) || 사본.초기사본맵.has(비교키(p)));
    const 반입 = 반입대상.length
      ? 허용변경반입(본뿌리, 사본.사본뿌리, 반입대상, 사본.초기사본맵, 변경.뒤사본맵, 본기준)
      : { 반영수: 0, 충돌: [] };

    if (반입.충돌.length) {
      console.error(`[GPT워커] 반입 충돌 ${반입.충돌.length}건 — 다른 작업자의 변경을 보호하기 위해 본 폴더에 덮어쓰지 않았다:`);
      for (const c of 반입.충돌) console.error(`  - ${c}`);
      return 5;
    }
    console.error(`[GPT워커] 종료(0) · 안전 반입 ${반입.반영수}건${반입대상.length ? ` (${반입대상.slice(0, 8).join(', ')}${반입대상.length > 8 ? ' …' : ''})` : ''}`);
    return 0;
  } catch (e) {
    console.error(`[GPT워커] 실행/반입 실패: ${e.message}`);
    return 1;
  } finally {
    격리사본정리(본뿌리, 사본.사본뿌리, 사본.워크트리임);
  }
}

module.exports = {
  인자읽기, 금지경로사유, 경로검사, 폴더파일해시맵, 안전경로검사,
  격리사본만들기, 사본변경찾기, 허용변경반입, 계정고르기, 계정실행직전확인, 기본금지안내, 실행하기,
};

if (require.main === module) {
  실행하기(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => { console.error(`[GPT워커] ${e.message}`); process.exitCode = 1; },
  );
}
