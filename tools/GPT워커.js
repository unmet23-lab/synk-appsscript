#!/usr/bin/env node
'use strict';
/**
 * GPT워커 — 공식 `codex exec` 기반 격리 사본(Sandbox Worktree) 백엔드 구현 워커(2026-12-09).
 *
 * 왜 있나: Antigravity 메인 세션(네온)이 오케스트레이터를 맡고, 일상 백엔드·자동화·테스트 구현은
 * 6.3 아스트라(`gpt-6.3-astra`) 단일 모델(기본 수준 high · 핵심·복잡 구현은 --수준 xhigh · 대규모는 max/ultra)에게 위임한다
 * (2026-12-12 유호님 확정 「싹다 6.3 아스트라로 바꿔봐」 — 6.2 Sol 보조 옵션은 없앴다). 자체 루프·자동 승격·같은 계정 자동 재시도는 두지 않는다.
 *
 * 격리 사본 + 2단계 스마트 가드(2026-12-09 유호님 승인 · 3자 교차 검수 반영):
 * - 실행 격리: `codex exec`를 공유 작업 폴더에 직접 돌리지 않고 전용 임시 격리 사본(git worktree / 사본)에서 실행한다.
 *   따라서 같은 시각에 오푸스(화면)·네온·사용자가 본 작업 폴더에서 편집·생성한 파일, 기존 staged/untracked/대용량 파일,
 *   본 작업 폴더의 HEAD와 Git Index는 물리적으로 단 1바이트도 손상되지 않는다.
 * - 기본(단독 백엔드): 저장소 전체 읽기 자유 + 백엔드·도구·테스트 자유 수정·리팩터링.
 *   프론트엔드·UI·디자인 파일과 핵심 운영·관문 파일은 블랙리스트로 반입을 차단한다.
 * - 선택(--허용경로 <접두어,…>): 중대형 혼합 기능에서 오푸스(화면)와 병렬 실행할 때 폴더 단위 허용 목록을 추가로 건다.
 * - 반입 검증: 격리 사본에서 바뀐 허용 파일만 본 작업 폴더로 가져오되, 루트부터 전 상위 경로 심볼릭/정션 검증과
 *   실행 중 동시 수정 충돌 검사를 거친다. 금지 경로 변경·무단 커밋 시 본 폴더에 반입하지 않고 사본을 폐기한다(종료 4).
 *
 * 워커 계정(2026-12-09 유호님 확정):
 * - --모델 astra(유일한 모델)는 Pro 워커 계정 풀(q121235 · lalamerrose)을 쓴다.
 *   ~/.codex-bake/계정.json에서 이미지 굽기 고정 계정(굽기우선: true, synk.yuh)과 Plus 요금제 계정은 빼고,
 *   실시간 planType이 Plus·free·미확인이 아닌 Pro 계열(pro · prolite 등) 계정만 후보로 본다.
 * - 신원 강제(r3 GA6): 계정.json 최상위 워커허용계정(이름) · 워커허용메일(메일)이 모두 있어야 한다. 이름이 워커허용계정 안이고,
 *   장부 메일과 실시간 account/read 메일이 둘 다 워커허용메일 안일 때만 쓴다(고르기 · 실행 직전 확인 모두). 칸이 빠지면 아무 계정도 쓰지 않는다.
 * - 한도가 남아 있으면 주간 잔여가 1%라도 쓴다. 여럿이 열려 있으면 주간 잔여가 가장 많은 계정(같으면 5시간 사용이 적은 계정)을 고른다.
 * - 본 계정(~/.codex)으로는 넘어가지 않는다. 쓸 계정이 없으면 종료 3 — 오푸스 워커(node tools/원격오푸스워커.js --로컬대체)로 이어 가고,
 *   오푸스·GPT 모든 계정이 0% 소진일 때만 네온이 남은 작업을 이어 간다.
 * - --사유는 선택 기록 옵션이다(2026-12-12 r3 원인 3분류 필수 제한 해제 · 기존 호출 하위 호환).
 *
 * 사용법:
 *   node tools/GPT워커.js [--지시문 <파일>] [--작업폴더 <경로>] [--모델 astra] [--수준 <low|medium|high|xhigh|max|ultra>]
 *                         [--허용경로 <접두어1,접두어2>] [--사유 "<선택 기록 사유>"] [--제한분 <0|1~360>] [--무응답분 <1~120>] [--기억안함] [--로컬대체 | --원격 | --로컬 --로컬사유 <사유>] [--점검]
 *   --제한분: 전체 벽시계 제한(0이면 무제한). 기본은 수준별(high 이하 모델 기본 · xhigh 90 · max/ultra 0).
 *   --무응답분: 출력이 이 시간 동안 없으면 끊는 무응답 감시(1~120, 끌 수 없음). 기본 high 이하 15 · xhigh 20 · max/ultra 30.
 *   --기억안함: 지시문 앞에 현장 기억 카드(tools/lib/워커기억주입.js · 180ms 상한 · 실패 시 원본)를 붙이지 않는다.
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
const 워커기억주입 = require('./lib/워커기억주입.js');

const 모델표 = Object.freeze({
  astra: { 모델: 'gpt-6.3-astra', 기본수준: 'high', 기본제한분: 60 },
});

/**
 * 추론 수준별 기본 시간(2026-12-12 유호님 확정 3단 추론). 명시한 --제한분 · --무응답분이 없을 때만 쓴다.
 * low · medium · high는 모델 기본 제한분(astra 60)과 무응답 15분, xhigh는 90분 · 20분,
 * max · ultra는 대규모 리팩터링이 도중에 끊기지 않게 벽시계 제한을 풀고(0) 무응답 30분 감시만 건다.
 */
function 수준별기본시간(수준, 스펙) {
  if (수준 === 'max' || 수준 === 'ultra') return { 제한분: 0, 무응답분: 30 };
  if (수준 === 'xhigh') return { 제한분: 90, 무응답분: 20 };
  return { 제한분: 스펙.기본제한분, 무응답분: 15 };
}
const 허용수준들 = new Set(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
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
  { 이름: '원격 실행·슬롯 감독자', 식: /^tools\/(?:원격GPT워커\.js|일꾼서버\.js|lib\/gpt-(?:slot\.py|worker-setup\.sh))$/i },
  { 이름: 'CI 워크플로(.github/)', 식: /^\.github\//i },
  { 이름: 'Claude 전체 설정·훅·스킬·워크플로(.claude/)', 식: /^\.claude\//i },
  { 이름: 'MCP·Git 설정(.mcp.json · .gitignore · .gitattributes)', 식: /^(?:\.mcp\.json|\.git(?:ignore|attributes))$/i },
  { 이름: '저장소 규칙 문서(AGENTS/CLAUDE/GEMINI/DESIGN.md)', 식: /^(?:.+\/)?(?:AGENTS|CLAUDE|GEMINI)\.md$|^DESIGN\.md$/i },
  { 이름: '운영·계정·관문·결정 정본 문서', 식: /^docs\/(?:AI_운영원칙\.md|AI_계정과_크레딧\.md|_ops\/(?:관문_자동화\.md|결정\.md|돈장부\.json))$/i },
  { 이름: '검수·공개·올리기·워커 핵심 도구', 식: /^tools\/(?:공개\.js|검수묶음\.mjs|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|내커밋올리기\.js|운영사본\.js|GPT워커\.js|codex계정\.js)$/i },
  { 이름: '검수·올리기·인증·키 핵심 라이브러리', 식: /^tools\/lib\/(?:검수증명\.mjs|git-publish-core\.cjs|git-commit-core\.cjs|오픈AI키\.mjs|GPT검수모델\.js|클로드키\.js|클로드구독계정\.js|제미나이구독호출\.js)$/i },
  { 이름: '수집 서버 보호·설치 핵심', 식: /^tools\/수집서버\/(?:서버준비\.sh|설치\.mjs|lib\/(?:줄|부르기gpt)\.mjs)$/i },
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
  const p = 본계정원자리();
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}

/** 본 계정(~/.codex)의 미해석 원경로 — 폴더 자체가 정션 · 심볼릭 링크인지 lstat로 보려면 realpath 전 경로가 필요하다(GA2). */
function 본계정원자리() {
  return path.join(os.homedir(), '.codex');
}

/**
 * 장부(계정.json)를 읽는다. 최상위 칸 `워커허용계정`(이름 배열)과 `워커허용메일`(메일 배열)이 GPT 워커로 쓸 신원을 정한다(r2 GA1 · r3 GA6).
 * 둘 다 비어 있지 않은 배열이어야 한다 — 이름꼴이 아닌 이름, `@`가 없거나 공백이 섞인 메일, 빈 배열 · 배열 아닌 값이면 장부 손상으로 보고 실행하지 않는다(fail-closed).
 * 칸이 아예 없으면(undefined · null) 미설정(null)이다 — 계정이 하나라도 있는 장부에서 미설정이면 고르기와 실행 직전 확인이 모두 거부한다.
 * 허용 메일은 코드에 적지 않는다(공개 저장소) — 저장소 밖 ~/.codex-bake/계정.json에만 둔다.
 */
const 메일꼴 = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function 장부검사(j) {
  const 손상 = { 계정: [], 워커허용계정: null, 워커허용메일: null, 손상: true };
  if (!j || typeof j !== 'object' || !Array.isArray(j.계정)) return 손상;
  const 본이름 = new Set();
  for (const a of j.계정) {
    if (!a || typeof a !== 'object' || typeof a.이름 !== 'string' || !이름꼴.test(a.이름)) return 손상;
    const k = a.이름.toLowerCase();
    if (본이름.has(k)) return 손상;
    본이름.add(k);
  }
  let 워커허용계정 = null;
  if (j.워커허용계정 !== undefined && j.워커허용계정 !== null) {
    if (!Array.isArray(j.워커허용계정) || !j.워커허용계정.length || j.워커허용계정.some((x) => typeof x !== 'string' || !이름꼴.test(x))) return 손상;
    워커허용계정 = j.워커허용계정;
  }
  let 워커허용메일 = null;
  if (j.워커허용메일 !== undefined && j.워커허용메일 !== null) {
    if (!Array.isArray(j.워커허용메일) || !j.워커허용메일.length || j.워커허용메일.some((x) => typeof x !== 'string' || !메일꼴.test(x.trim()))) return 손상;
    워커허용메일 = j.워커허용메일.map((x) => x.trim().toLowerCase());
  }
  return { 계정: j.계정, 워커허용계정, 워커허용메일, 손상: false };
}

function 장부읽기() {
  const 경로 = path.join(굽기뿌리(), '계정.json');
  if (!fs.existsSync(경로)) return { 계정: [], 워커허용계정: null, 워커허용메일: null, 손상: false };
  try {
    return 장부검사(JSON.parse(fs.readFileSync(경로, 'utf8')));
  } catch {
    return { 계정: [], 워커허용계정: null, 워커허용메일: null, 손상: true };
  }
}

/** 프로그래밍 API의 `장부` 인자 — `{ 계정, 워커허용계정, 워커허용메일 }` 객체를 받는다. 배열(옛 꼴)은 허용 신원이 없으므로 미설정으로 거부된다. 없으면 파일에서 읽는다. */
function 장부풀기(장부) {
  if (Array.isArray(장부)) return 장부검사({ 계정: 장부 });
  if (장부 && typeof 장부 === 'object') return 장부검사(장부);
  return 장부읽기();
}

/** 계정이 하나라도 있는데 허용 신원(워커허용계정 · 워커허용메일) 중 하나라도 빠졌는가 — 그러면 어떤 계정도 고르지 않는다(r3 GA6). */
const 허용신원미설정 = (원장부) => 원장부.계정.length > 0 && (!원장부.워커허용계정 || !원장부.워커허용메일);
const 허용신원미설정사유 = '워커허용계정·워커허용메일 미설정 — 계정.json에 허용 워커 계정과 메일을 등록한다';

const 허용집합만들기 = (목록) => (Array.isArray(목록) ? new Set(목록.map((x) => String(x).trim().toLowerCase())) : null);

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
    모델키: 'astra',
    수준: null,
    지시문: null,
    작업폴더: process.cwd(),
    허용경로: null,
    사유: '',
    제한분: null,
    무응답분: null,
    점검: false,
    도움: false,
    기억안함: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { if (i + 1 >= argv.length) throw new 인자오류(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--도움' || a === '-h' || a === '--help') o.도움 = true;
    else if (a === '--로컬') o.로컬 = true;
    else if (a === '--로컬사유') o.로컬사유 = 값().trim();
    else if (a === '--로컬대체') o.로컬대체 = true;
    else if (a === '--원격') o.원격 = true;
    else if (a === '--점검') o.점검 = true;
    else if (a === '--기억안함') o.기억안함 = true;
    else if (a === '--모델') {
      const v = 값().trim().toLowerCase();
      if (!v) throw new 인자오류('--모델에 빈 값을 줄 수 없다(astra)');
      o.모델키 = v;
    } else if (a === '--수준') {
      const v = 값().trim().toLowerCase();
      if (!v) throw new 인자오류(`--수준에 빈 값을 줄 수 없다(${[...허용수준들].join('|')})`);
      o.수준 = v;
    }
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
    else if (a === '--제한분') {
      const 원문 = 값().trim();
      const n = Number(원문);
      if (!원문 || !Number.isFinite(n) || (n !== 0 && (n < 1 || n > 360))) throw new 인자오류('--제한분은 0(무제한) 또는 1~360 숫자다');
      o.제한분 = n;
    } else if (a === '--무응답분') {
      // 무응답 감시는 끌 수 없다(0 금지) — 전체 무제한과 겹쳐도 멈춘 codex가 영구 좀비로 남지 않게 하는 불변식.
      const 원문 = 값().trim();
      const n = Number(원문);
      if (!원문 || !Number.isFinite(n) || n < 1 || n > 120) throw new 인자오류('--무응답분은 1~120 숫자다');
      o.무응답분 = n;
    } else throw new 인자오류(`모르는 인자: ${a}`);
  }
  if (!!o.로컬 !== !!o.로컬사유 || (o.로컬 && (o.원격 || o.로컬대체)) || (o.원격 && o.로컬대체))
    throw new 인자오류('--로컬 --로컬사유 <사유> 또는 --로컬대체 또는 --원격을 사용한다');
  if (!Object.hasOwn(모델표, o.모델키)) throw new 인자오류(`--모델은 astra만 지원한다(받음: ${o.모델키})`);
  const 스펙 = 모델표[o.모델키];
  o.모델 = 스펙.모델;
  o.수준 = o.수준 || 스펙.기본수준;
  if (!허용수준들.has(o.수준)) throw new 인자오류(`--수준은 ${[...허용수준들].join('|')} 가운데 하나다(받음: ${o.수준})`);
  const 기본시간 = 수준별기본시간(o.수준, 스펙);
  o.제한분 = o.제한분 ?? 기본시간.제한분;
  o.무응답분 = o.무응답분 ?? 기본시간.무응답분;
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
          size: st.size,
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

/**
 * 본 작업 폴더의 HEAD · 체크아웃 브랜치 · 그 브랜치의 OID와 stash 목록 전체 · staged index 내용 지문을 찍는다.
 * stash는 맨 위 OID만 보면 이전 항목 삭제를 놓치므로 목록 전체를, index는 ls-files가 구분하지 못하는
 * 빈 파일의 git add -N → git add 전환까지 잡도록 HEAD 대비 staged 상태를 함께 해시한다.
 * assume-unchanged · skip-worktree 같은 인덱스 플래그 변동도 ls-files -v로 함께 잡는다.
 * 무커밋 저장소의 비교 기준 빈 트리 해시는 저장소 해시 알고리즘(SHA-1 · SHA-256)에 맞춰 git에서 얻는다.
 * 병렬 세션이 형제 워크트리에서 갱신하는 다른 브랜치는 이 폴더의 변조가 아니므로 보지 않는다. 조회에 실패하면 fail-closed로 throw한다.
 */
function 본git지문(본뿌리) {
  const h = git실행(본뿌리, ['--no-optional-locks', 'rev-parse', '--verify', 'HEAD']);
  if (h.error || (h.status !== 0 && h.status !== 128)) { // 128은 초기 무커밋 저장소(HEAD 없음)
    throw new Error(`본 저장소 HEAD 조회 실패: ${String(h.stderr || h.error?.message || '').trim()}`);
  }
  const head = h.status === 0 ? String(h.stdout || '').trim() : null;
  const sym = git실행(본뿌리, ['--no-optional-locks', 'symbolic-ref', '-q', 'HEAD']);
  if (sym.error || (sym.status !== 0 && sym.status !== 1)) { // 1은 detached HEAD
    throw new Error(`본 저장소 현재 브랜치 조회 실패: ${String(sym.stderr || sym.error?.message || '').trim()}`);
  }
  const branch = sym.status === 0 ? String(sym.stdout || '').trim() : null;
  let 브랜치참조 = '';
  if (branch) {
    const refs = git실행(본뿌리, ['--no-optional-locks', 'for-each-ref', '--format=%(refname)%09%(objectname)', '--', branch]);
    if (refs.error || refs.status !== 0) {
      throw new Error(`본 저장소 refs 조회 실패: ${String(refs.stderr || refs.error?.message || '').trim()}`);
    }
    브랜치참조 = String(refs.stdout || '');
  }
  const stash = git실행(본뿌리, ['--no-optional-locks', 'stash', 'list', '--format=%H%x09%gd%x09%gs']);
  if (stash.error || stash.status !== 0) {
    throw new Error(`본 저장소 stash 목록 조회 실패: ${String(stash.stderr || stash.error?.message || '').trim()}`);
  }
  const idx = git실행(본뿌리, ['--no-optional-locks', 'ls-files', '-s', '-z']);
  if (idx.error || idx.status !== 0) {
    throw new Error(`본 저장소 staged index 조회 실패: ${String(idx.stderr || idx.error?.message || '').trim()}`);
  }
  const 플래그 = git실행(본뿌리, ['--no-optional-locks', 'ls-files', '-v', '-z']);
  if (플래그.error || 플래그.status !== 0) {
    throw new Error(`본 저장소 index 플래그 조회 실패: ${String(플래그.stderr || 플래그.error?.message || '').trim()}`);
  }
  let 비교기준 = head;
  if (!비교기준) {
    const 빈트리 = git실행(본뿌리, ['--no-optional-locks', 'hash-object', '-t', 'tree', '--stdin'], { input: '' });
    비교기준 = String(빈트리.stdout || '').trim();
    if (빈트리.error || 빈트리.status !== 0 || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i.test(비교기준)) {
      throw new Error(`본 저장소 빈 트리 해시 계산 실패: ${String(빈트리.stderr || 빈트리.error?.message || '').trim()}`);
    }
  }
  const staged = git실행(본뿌리, ['--no-optional-locks', 'diff', '--cached', '--name-status', '-z', 비교기준, '--']);
  if (staged.error || staged.status !== 0) {
    throw new Error(`본 저장소 staged 상태 조회 실패: ${String(staged.stderr || staged.error?.message || '').trim()}`);
  }
  return {
    head,
    branch,
    refsSha: 해시(Buffer.from(`${브랜치참조}\0${stash.stdout || ''}`, 'utf8')),
    indexSha: 해시(Buffer.from(`${idx.stdout || ''}\0${플래그.stdout || ''}\0${staged.stdout || ''}`, 'utf8')),
  };
}

const 본git지문같음 = (a, b) => a.head === b.head && a.branch === b.branch && a.refsSha === b.refsSha && a.indexSha === b.indexSha;

/** 본 저장소의 .gitignore 기준으로 무시되는 경로 집합을 돌려준다(금지 가드 통과 뒤 임시 빌드 산출물 반입 방지용). */
function 본무시경로집합(본뿌리, 경로들) {
  if (!경로들.length) return new Set();
  const r = git실행(본뿌리, ['--no-optional-locks', 'check-ignore', '--stdin', '-z'], { input: `${경로들.join('\0')}\0` });
  if (r.error || (r.status !== 0 && r.status !== 1)) {
    throw new Error(`git check-ignore 실패(${r.status}): ${String(r.stderr || r.error?.message || '').trim()}`);
  }
  return new Set(String(r.stdout || '').split('\0').map(정규경로).filter(Boolean).map(비교키));
}

/** 본 폴더의 허용 대상 미커밋 변경(수정·신규·삭제)을 격리 사본에 초기 오버레이한다(본 폴더는 읽기만!). */
function 본미커밋오버레이(본뿌리, 사본뿌리, 허용경로) {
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
}

// 따뜻한 사본 풀(S-1c): 같은 저장소의 워크트리들이 4슬롯을 함께 쓰고, 풀은 본 저장소와 .git 바깥(임시 폴더)에 둔다.
const 따뜻한풀슬롯수 = 4;
const 따뜻한풀자동하한 = 6000; // auto에서는 추적 파일이 이보다 많을 때만 대여한다(소형 시험 저장소는 기존 임시 사본)
let 따뜻한사본풀모듈; // undefined = 아직 안 불러봄, null = 불러오기 실패(늘 임시 사본)
function 따뜻한사본풀불러오기() {
  if (따뜻한사본풀모듈 === undefined) {
    try {
      const m = require('./lib/따뜻한사본풀.mjs');
      따뜻한사본풀모듈 = m && typeof m.acquireWarmWorktree === 'function' && typeof m.releaseWarmWorktree === 'function' ? m : null;
    } catch {
      따뜻한사본풀모듈 = null;
    }
  }
  return 따뜻한사본풀모듈;
}

function 따뜻한풀모드() {
  if (String(process.env.SYNK_WARM_POOL || '').trim().toLowerCase() === 'off') return 'off';
  const m = String(process.env.SYNK_GPT_WARM_POOL || 'auto').trim().toLowerCase();
  return m === 'off' || m === 'force' ? m : 'auto';
}

/** 풀 자리: SYNK_GPT_WARM_POOL_DIR 또는 <실제 임시 폴더>/synk-gpt-warm-pool/<공용 git 폴더 해시 12자>. 본 저장소 안이면 거절(null). */
function 따뜻한풀자리(본뿌리) {
  const 바깥인가 = (안, 밖) => {
    const rel = path.relative(밖, 안);
    return rel !== '' && (path.isAbsolute(rel) || rel === '..' || rel.startsWith(`..${path.sep}`));
  };
  const c = git실행(본뿌리, ['--no-optional-locks', 'rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (c.error || c.status !== 0 || !String(c.stdout || '').trim()) return null;
  let 공용git폴더 = path.resolve(String(c.stdout || '').trim());
  try { 공용git폴더 = fs.realpathSync.native(공용git폴더); } catch { /* path.resolve 그대로 */ }
  const 자리 = process.env.SYNK_GPT_WARM_POOL_DIR
    ? path.resolve(process.env.SYNK_GPT_WARM_POOL_DIR)
    : path.join(fs.realpathSync.native(os.tmpdir()), 'synk-gpt-warm-pool', 해시(공용git폴더).slice(0, 12));
  let 실제자리 = 자리;
  for (let 위 = 자리; ; 위 = path.dirname(위)) {
    if (fs.existsSync(위)) { 실제자리 = path.join(fs.realpathSync.native(위), path.relative(위, 자리)); break; }
    if (위 === path.dirname(위)) break;
  }
  // 본 작업 트리와 공용 .git 안쪽은 절대 쓰지 않는다(샌드박스 노출 · 작업 트리 오염 방지).
  if (!바깥인가(실제자리, 본뿌리) || !바깥인가(실제자리, 공용git폴더)) return null;
  return 실제자리;
}

/** 따뜻한 사본 슬롯을 빌려 초기 오버레이까지 마친 사본을 돌려준다. 못 빌리면 null(호출자가 임시 사본으로 폴백). */
function 따뜻한사본빌리기(본뿌리, 앞HEAD, 허용경로, 추적수) {
  const 모드 = 따뜻한풀모드();
  if (모드 === 'off' || !앞HEAD) return null;
  if (모드 === 'auto' && !(추적수 > 따뜻한풀자동하한)) return null;
  const 풀 = 따뜻한사본풀불러오기();
  if (!풀) return null;
  let 임대 = null;
  try {
    const poolDir = 따뜻한풀자리(본뿌리);
    if (!poolDir) return null;
    const lease = 풀.acquireWarmWorktree({
      repoRoot: 본뿌리,
      poolDir,
      slotCount: 따뜻한풀슬롯수,
      targetCommit: 앞HEAD,
      holderId: `gpt-${process.pid}-${crypto.randomUUID().slice(0, 8)}`,
      lightSparse: true,
      reconnectNodeModules: true,
      onFallback: () => null,
    });
    if (!lease) return null;
    if (lease.fallback || !lease.workDir) {
      try { 풀.releaseWarmWorktree(lease, { reset: true }); } catch { /* ignore */ }
      return null;
    }
    임대 = lease;
  } catch {
    return null; // 포화 · 오류 · 비활성화 → 기존 임시 사본
  }
  try {
    const 사본뿌리 = fs.realpathSync.native(임대.workDir);
    본미커밋오버레이(본뿌리, 사본뿌리, 허용경로);
    const 초기사본맵 = 폴더파일해시맵(사본뿌리);
    console.error(`[GPT워커] 따뜻한 사본 슬롯 ${임대.slot} ${임대.reused ? '재사용' : '초기화'}${Number.isFinite(임대.elapsedMs) ? ` (${임대.elapsedMs}ms)` : ''}`);
    return { 사본뿌리, 워크트리임: true, 초기사본맵, 임대, 따뜻한사본: true };
  } catch (e) {
    try { 풀.releaseWarmWorktree(임대, { reset: true }); } catch { /* ignore */ }
    throw e;
  }
}

/** 격리 사본(따뜻한 사본 슬롯, 임시 worktree 또는 사본)을 만들고 본 폴더의 허용 미커밋 변경을 초기 반영한다. */
function 격리사본만들기(본뿌리, 앞HEAD, 허용경로) {
  let 추적수 = 0;
  if (앞HEAD) {
    const ls = git실행(본뿌리, ['--no-optional-locks', 'ls-files']);
    if (ls.error || ls.status !== 0) {
      throw new Error(`본 저장소 ls-files 실패: ${String(ls.stderr || ls.error?.message || '').trim()}`);
    }
    추적수 = String(ls.stdout || '').split('\n').filter(Boolean).length;
    const 따뜻 = 따뜻한사본빌리기(본뿌리, 앞HEAD, 허용경로, 추적수);
    if (따뜻) return 따뜻;
  }
  const 사본뿌리 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-sb-')));
  let 워크트리임 = false;
  try {
    if (앞HEAD) {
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

      본미커밋오버레이(본뿌리, 사본뿌리, 허용경로);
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
    return { 사본뿌리, 워크트리임, 초기사본맵, 임대: null, 따뜻한사본: false };
  } catch (e) {
    격리사본정리(본뿌리, 사본뿌리, 워크트리임);
    throw e;
  }
}

/** 격리 사본 정리. 따뜻한 사본 임대면 슬롯을 지우지 않고 깨끗이 되돌려 반납만 한다(기존 3인자 호출 그대로 호환). */
function 격리사본정리(본뿌리, 사본뿌리, 워크트리임, 임대 = null) {
  if (임대) {
    const 풀 = 따뜻한사본풀불러오기();
    try { if (풀) 풀.releaseWarmWorktree(임대, { reset: true }); } catch { /* ignore — 잠금은 만료 회수된다 */ }
    return;
  }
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

/** 보강 비교용으로 읽을 파일 크기 상한(이보다 크면 보강하지 않고 사본 초기 해시를 기준으로 둔다 — fail-closed). */
const 최대줄끝보강바이트 = 64 * 1024 * 1024;

/** 일반 파일 · nlink 1 · 크기 상한 안일 때만 fd로 읽는다. lstat와 연 fd의 (dev, ino)가 다르거나 못 읽으면 null. */
function 보강용파일읽기(파일경로) {
  let st;
  try { st = fs.lstatSync(파일경로); } catch { return null; }
  if (!st.isFile() || st.nlink !== 1 || st.size > 최대줄끝보강바이트) return null;
  let fd;
  try { fd = fs.openSync(파일경로, fs.constants.O_RDONLY); } catch { return null; }
  try {
    const fst = fs.fstatSync(fd);
    if (!(fst.isFile() && fst.nlink === 1 && fst.dev === st.dev && fst.ino === st.ino && fst.size <= 최대줄끝보강바이트)) return null;
    return fs.readFileSync(fd);
  } catch {
    return null;
  } finally {
    try { fs.closeSync(fd); } catch { /* ignore */ }
  }
}

/** CRLF를 LF로만 바꾼 바이트열. 0x00이 든 바이너리는 git이 줄끝을 바꾸지 않으므로 그대로 돌려준다. */
function 줄끝정규화(buf) {
  if (buf.includes(0)) return buf;
  if (!buf.includes(0x0d)) return buf;
  const 결과 = Buffer.allocUnsafe(buf.length);
  let n = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) continue;
    결과[n] = buf[i];
    n += 1;
  }
  return 결과.subarray(0, n);
}

/**
 * core.autocrlf=true 저장소에서 본 폴더 추적 파일이 LF로 저장돼 있으면 git status는 깨끗하지만 격리 워크트리는 CRLF로 체크아웃된다.
 * 그러면 실행전본해시조회가 사본 초기 해시(CRLF)를 본 폴더 기준으로 잘못 써서 아무도 손대지 않은 파일을 동시 수정 충돌로 오탐한다.
 * codex exec 전에 사본 초기 맵(sparse 사본이라 대용량 미디어는 이미 빠져 있다)을 훑어, 본 폴더 파일 크기가 사본 초기 크기와 다른
 * 일반 파일만 골라 읽는다 — 줄끝 변환이 일어났다면 바이트 크기가 반드시 다르므로 크기가 같은 파일은 열지 않는다.
 * 본 폴더 바이트와 사본 초기 바이트가 줄끝(LF · CRLF)만 다르고 내용은 같을 때만 본 폴더 해시를 본기준에 찍어 둔다(r2 GA1).
 * 사본 생성 중 다른 작업자가 본 폴더 내용을 실제로 바꿨다면 보강하지 않는다 — 반입 때 사본 초기 해시와 달라 동시 수정 충돌(종료 5)로 막힌다.
 * 두 파일 중 하나라도 일반 파일이 아니거나(링크 · 하드 링크 · 없음) 읽지 못하거나 너무 크거나 0x00이 든 바이너리면 보강하지 않는다(fail-closed).
 * 대형 저장소에서 git ls-files --eol이 모든 미디어를 읽어 수 분씩 걸리던 병목을 없애려고 git을 부르지 않는다.
 */
function 본초기기준보강(본뿌리, 사본뿌리, 본기준, 초기사본맵) {
  if (!본기준?.앞HEAD) return 0;
  let 보강수 = 0;
  for (const [k, 초기] of 초기사본맵.entries()) {
    if (본기준.맵.has(k) || 초기.종류 !== 'file' || !(초기.size <= 최대줄끝보강바이트)) continue;
    const 본경로 = path.join(본뿌리, ...초기.경로.split('/'));
    let 본st;
    try { 본st = fs.lstatSync(본경로); } catch { continue; }
    if (본st.isSymbolicLink() || !본st.isFile() || 본st.nlink !== 1) continue;
    if (본st.size === 초기.size || 본st.size > 최대줄끝보강바이트) continue;
    if (안전경로검사(본뿌리, 초기.경로) || 안전경로검사(사본뿌리, 초기.경로)) continue;
    const 사본경로 = path.join(사본뿌리, ...초기.경로.split('/'));
    const 본버퍼 = 보강용파일읽기(본경로);
    const 사본버퍼 = 보강용파일읽기(사본경로);
    if (!본버퍼 || !사본버퍼) continue;
    if (해시(사본버퍼) !== 초기.sha) continue; // 사본이 초기 상태가 아니면 기준으로 쓰지 않는다
    if (본버퍼.includes(0) || 사본버퍼.includes(0)) continue; // 바이너리는 줄끝 변환 대상이 아니다
    if (Buffer.compare(줄끝정규화(본버퍼), 줄끝정규화(사본버퍼)) !== 0) continue; // 실제 내용 변경 → 보강하지 않아 충돌로 막힌다
    본기준.맵.set(k, { 존재: true, 종류: 'file', sha: 해시(본버퍼) });
    보강수 += 1;
  }
  return 보강수;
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

/** 격리 사본에서 허용된 변경만 본 작업 폴더로 안전하게 반입한다(동시 수정 충돌 · 본/사본 심볼릭/하드링크 차단 · 임시파일 원자 교체 · 디스크 백업 롤백).
 * 반입전확인은 쓰기 루프 시작 전 · 매 파일 쓰기 직전 · 루프 완료 직후에 부르며, 거짓을 돌려주면 이미 쓴 파일을
 * 디스크 백업으로 모두 원상 복구한 뒤 git변조로 끝낸다(복구 중 오류는 백업 경로와 함께 throw). */
function 허용변경반입(본뿌리, 사본뿌리, 허용경로들, 초기사본맵, 뒤사본맵, 본기준, { 반입전확인 = null } = {}) {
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
  if (반입전확인 && !반입전확인()) return { 반영수: 0, 충돌: [], git변조: true };

  const 백업뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-bak-'));
  const 반영완료 = [];
  const git변조표지 = Symbol('git변조');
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
      if (반입전확인 && !반입전확인()) throw git변조표지;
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
    if (반입전확인 && !반입전확인()) throw git변조표지;
    try { fs.rmSync(백업뿌리, { recursive: true, force: true }); } catch { /* ignore */ }
  } catch (e) {
    const git변조 = e === git변조표지;
    const 사유 = git변조 ? '반입 중 본 저장소 git 상태 변조 감지' : e.message;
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
      if (git변조) return { 반영수: 0, 충돌: [], git변조: true };
      throw new Error(`반입 중 오류 발생(이전 변경 롤백 완료): ${e.message}`);
    }
    throw new Error(`반입 중 오류 발생(${사유}) — 일부 파일 롤백 실패(${복원실패.join(', ')}) · 원본 디스크 백업 보존 위치: ${백업뿌리}`);
  }
  return { 반영수: 계획.length, 충돌: [] };
}

function 기본금지안내(허용경로 = null) {
  const 줄 = [
    '[SYNK GPT 백엔드 워커 작업 범위 안내]',
    '- 저장소 전체 파일 읽기와 백엔드·도구·테스트 안에서의 자유로운 리팩터링·모듈 분리는 제한 없이 허용된다.',
    '- 단, 프론트엔드·UI·디자인 파일(*.html, *.css, *.scss, *.svg, *.jsx, *.tsx, public/, site-src/, desktop/renderer/, docs/디자인/, experiences/)과 핵심 운영·검수 관문 파일(AGENTS.md, GEMINI.md, docs/AI_운영원칙.md, docs/AI_계정과_크레딧.md, .github/, .claude/, tools/공개.js, tools/검수묶음.mjs, tools/lib/검수증명.mjs, tools/GPT워커.js, tools/codex계정.js 등)은 절대 수정하거나 새로 만들지 않는다.',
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

/**
 * 장부 단계 워커 제외 사유 — 걸린 첫 사유 한 가지만 정확히 돌려주고, 쓸 수 있으면 null이다(r3 GA5).
 * 이미지 굽기 고정 계정(굽기우선), 예비 · 워커제외 표시 계정, Plus 요금제 계정, `워커허용계정` 밖 계정, 장부 메일이 없는 계정,
 * 장부 메일이 `워커허용메일` 밖인 계정(제3자 메일로 로그인된 허용 폴더 등)은 GPT 워커로 쓰지 않는다(r2 GA1 · r3 GA6).
 */
function 장부워커제외사유(a, 허용계정집합 = null, 허용메일집합 = null) {
  if (a.굽기우선 === true || /^synk\.yuh(?:@|$)/i.test(String(a.메일 || '').trim())) return '이미지 굽기 고정(굽기우선) 계정이라 GPT 워커에서 제외';
  if (a.예비 === true) return '예비 계정이라 GPT 워커에서 제외';
  if (a.워커제외 === true) return '워커제외 표시 계정이라 GPT 워커에서 제외';
  if (String(a.요금제 || '').toLowerCase() === 'plus') return 'Plus 요금제 계정이라 GPT 워커에서 제외';
  if (허용계정집합 && !허용계정집합.has(String(a.이름 || '').toLowerCase())) return '워커허용계정 목록 밖 계정이라 GPT 워커에서 제외';
  if (!a.메일 || !String(a.메일).trim()) return '장부 메일 누락(오배정 차단)';
  if (허용메일집합 && !허용메일집합.has(String(a.메일).trim().toLowerCase())) return '워커허용메일 목록 밖 계정이라 GPT 워커에서 제외';
  return null;
}
const 실시간메일허용밖사유 = '실시간 로그인 메일이 워커허용메일 목록 밖(오배정 차단)';

/** 실시간 planType이 Pro 계열인가 — 명시적 허용 목록만 참이다. plus · free · unknown · 빈 값은 거부한다(r2 GA2). */
const 허용Pro요금제 = new Set(['pro', 'prolite', 'team', 'enterprise']);
function Pro계열인가(요금제) {
  return 허용Pro요금제.has(String(요금제 || '').toLowerCase());
}

/**
 * 모델 키(astra)에 맞는 GPT 워커 계정을 Pro 워커 계정 풀에서 점검·선택한다.
 * 열린 계정이 여럿이면 주간 잔여가 가장 많은 계정(같으면 5시간 사용이 적은 계정)을 고른다.
 */
async function 계정고르기({ 묻기함수 = codex계정.묻기, 장부 = null } = {}) {
  const 원장부 = 장부풀기(장부);
  if (원장부.손상) {
    return { 선택: null, 점검목록: [{ 이름: '계정.json', 원래이름: null, home: null, 요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null, 가능: false, 까닭: '계정 장부(계정.json) 손상 — 안전을 위해 실행하지 않음' }] };
  }
  /* 허용 신원(워커허용계정 · 워커허용메일)이 빠진 장부에서는 어떤 계정도 고르지 않는다(fail-closed, r3 GA6) */
  if (허용신원미설정(원장부)) {
    return { 선택: null, 점검목록: [{ 이름: '계정.json', 원래이름: null, home: null, 요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null, 가능: false, 까닭: 허용신원미설정사유 }] };
  }
  const 허용계정집합 = 허용집합만들기(원장부.워커허용계정);
  const 허용메일집합 = 허용집합만들기(원장부.워커허용메일);
  const 본자리키 = 비교키(본계정자리());
  const 점검목록 = [];
  const 빈칸 = { 요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null, 가능: false };
  for (const 후보 of 원장부.계정) {
    const home = 계정폴더실제자리(후보.이름);
    if (!후보.이름 || !이름꼴.test(후보.이름) || !home) {
      점검목록.push({ 이름: 후보.이름 || '(이름 없음)', 원래이름: 후보.이름, home: null, ...빈칸, 까닭: '계정 폴더 없음·경로 확인 실패' });
      continue;
    }
    const 제외사유 = 장부워커제외사유(후보, 허용계정집합, 허용메일집합);
    if (제외사유) {
      점검목록.push({ 이름: 후보.이름, 원래이름: 후보.이름, home, ...빈칸, 요금제: 후보.요금제 || null, 까닭: 제외사유 });
      continue;
    }
    if (비교키(home) === 본자리키) {
      점검목록.push({ 이름: 후보.이름, 원래이름: 후보.이름, home, ...빈칸, 까닭: '본 계정(~/.codex)과 같은 경로라 제외' });
      continue;
    }
    if (후보.로그인필요) {
      점검목록.push({ 이름: 후보.이름, 원래이름: 후보.이름, home, ...빈칸, 까닭: '로그인 필요(장부 표시)' });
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
    if (가능 && 후보.메일 && 실제메일 !== String(후보.메일).toLowerCase()) {
      가능 = false;
      까닭 = '실시간 로그인 메일이 장부 기록과 다름(오배정 차단)';
    }
    /* 장부 메일과 실시간 메일이 같아도 둘 다 워커허용메일 안이어야 한다 — 허용 폴더에 제3자 메일로 로그인된 경우를 막는다(r3 GA6) */
    if (가능 && !허용메일집합.has(실제메일)) {
      가능 = false;
      까닭 = 실시간메일허용밖사유;
    }
    if (가능 && !Pro계열인가(요금제)) {
      가능 = false;
      까닭 = `Pro 계열 전용(현재 ${요금제 || '미확인'})`;
    }
    점검목록.push({ 이름: 후보.이름, 원래이름: 후보.이름, 메일: 실제메일, home, 요금제, 주간사용, 잔여주간, 세션사용, 가능, 까닭 });
  }
  const 열린것 = 점검목록.filter((a) => a.가능);
  열린것.sort((x, y) => (y.잔여주간 - x.잔여주간) || ((x.세션사용 ?? 100) - (y.세션사용 ?? 100)));
  return { 선택: 열린것[0] || null, 점검목록 };
}

/** exec 직전 선택한 계정의 최신 장부 상태와 실시간 로그인 메일·요금제를 다시 확인한다(표준입력·사본 준비 중 재로그인·굽기 고정 전환 차단). */
async function 계정실행직전확인({ 선택, 묻기함수 = codex계정.묻기, 장부 = null } = {}) {
  const 원장부 = 장부풀기(장부);
  if (원장부.손상) return { 통과: false, 까닭: '실행 직전 재확인: 계정 장부(계정.json) 손상' };
  if (허용신원미설정(원장부)) return { 통과: false, 까닭: `실행 직전 재확인: ${허용신원미설정사유}` };
  const 허용계정집합 = 허용집합만들기(원장부.워커허용계정);
  const 허용메일집합 = 허용집합만들기(원장부.워커허용메일);
  const 항목 = 원장부.계정.find((a) => a.이름 === 선택.이름);
  if (!항목) return { 통과: false, 까닭: `실행 직전 재확인: 장부에서 ${선택.이름} 계정이 사라짐` };
  if (항목.로그인필요) return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름}이 로그인 필요(재로그인 제외) 상태로 바뀜` };
  const 제외사유 = 장부워커제외사유(항목, 허용계정집합, 허용메일집합);
  if (제외사유) return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} ${제외사유}` };
  const home = 계정폴더실제자리(항목.이름);
  if (!home || 비교키(home) !== 비교키(선택.home)) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 계정 폴더 경로가 변경됨` };
  }
  if (비교키(home) === 비교키(본계정자리())) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 계정 폴더가 본 계정(~/.codex)과 같아 차단` };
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
  if (최초메일 !== 장부메일 || 장부메일 !== 실제메일) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 최초·장부·실시간 로그인 메일 불일치(재등록·토큰 교체 차단)` };
  }
  if (!허용메일집합.has(장부메일) || !허용메일집합.has(실제메일)) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} ${실시간메일허용밖사유}` };
  }
  const 실제요금제 = 정보?.account?.planType || null;
  if (!Pro계열인가(실제요금제)) {
    return { 통과: false, 까닭: `실행 직전 재확인: ${선택.이름} 실시간 요금제가 Pro 계열이 아님(현재 ${실제요금제 || '미확인'})` };
  }
  return { 통과: true, 까닭: null };
}

// codex-cli 0.172.0에서 --full-auto가 빠졌다. 구버전과 신버전이 함께 받는 -s workspace-write와
// approval_policy="never"로 격리 사본 안 쓰기만 허용하고 비대화형 승인 멈춤을 막는다.
// 샌드박스를 푸는 --dangerously-bypass-approvals-and-sandbox는 쓰지 않는다.
// Windows에서는 별도 CODEX_HOME의 config.toml에 [windows] sandbox가 없으면 read-only로 강등되므로 elevated를 직접 넘긴다.
function codexExec인자({ 작업폴더, 모델, 수준, 플랫폼 = process.platform }) {
  return [
    'exec', '--ephemeral', '--skip-git-repo-check',
    '-s', 'workspace-write',
    '-C', 작업폴더, '-m', 모델,
    '-c', 'approval_policy="never"',
    '-c', `model_reasoning_effort="${수준}"`,
    ...(플랫폼 === 'win32' ? ['-c', 'windows.sandbox="elevated"'] : []),
    '-',
  ];
}

const 샌드박스동기화쌍 = Object.freeze([
  ['.sandbox-secrets', 'sandbox_users.json'],
  ['.sandbox', 'setup_marker.json'],
]);

/** 샌드박스 경로 한 세그먼트를 링크를 따라가지 않고 확인한다 → 있으면 true, 없으면 false. 링크 · 하드 링크이거나 종류가 다르면 throw. */
function 샌드박스세그먼트확인(경로, 종류) {
  let st;
  try { st = fs.lstatSync(경로); } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw new Error(`샌드박스 경로 상태 확인 실패(${경로}): ${e.message}`);
  }
  if (st.isSymbolicLink()) throw new Error(`샌드박스 경로에 심볼릭 링크/정션이 있어 차단: ${경로}`);
  if (종류 === '폴더' ? !st.isDirectory() : !st.isFile()) throw new Error(`샌드박스 경로 종류가 잘못됨(${종류}여야 함): ${경로}`);
  if (종류 === '파일' && st.nlink > 1) throw new Error(`샌드박스 파일에 하드 링크가 감지되어 차단: ${경로}`);
  return true;
}

/** 뿌리와 샌드박스 폴더 · 동기화 파일을 모두 검사하고, 동기화 파일별 존재 여부를 돌려준다. */
function 샌드박스자리검사(뿌리, 폴더들) {
  if (!샌드박스세그먼트확인(뿌리, '폴더')) return 샌드박스동기화쌍.map(() => false);
  const 있는폴더 = new Set(폴더들.filter((d) => 샌드박스세그먼트확인(path.join(뿌리, d), '폴더')));
  return 샌드박스동기화쌍.map(([d, f]) => 있는폴더.has(d) && 샌드박스세그먼트확인(path.join(뿌리, d, f), '파일'));
}

/** 샌드박스 폴더의 실제 경로가 뿌리 실제 경로 아래 그 이름 그대로인지 확인한다(검사 뒤 정션으로 바꿔치기 차단). */
function 샌드박스폴더실제확인(뿌리, 뿌리실제, 폴더) {
  const 실제 = fs.realpathSync.native(path.join(뿌리, 폴더));
  if (비교키(실제) !== 비교키(path.join(뿌리실제, 폴더))) {
    throw new Error(`샌드박스 폴더의 실제 경로가 바뀌어 차단: ${path.join(뿌리, 폴더)} → ${실제}`);
  }
}

/**
 * 샌드박스 파일 하나를 fd로 안전하게 읽는다(GA5 · GA6). lstat로 일반 파일 · nlink 1을 확인하고, 연 fd의 fstat가
 * 같은 (dev, ino)인지 대조한 뒤 그 fd로만 읽는다. 읽기 앞뒤로 폴더 실제 경로를 다시 확인해 경로 바꿔치기를 막는다.
 */
function 안전원본읽기(본자리실제, 본자리, 폴더, 파일) {
  return 안전원본읽기상태(본자리실제, 본자리, 폴더, 파일).버퍼;
}

/**
 * 안전원본읽기와 같되 읽은 fd의 (dev, ino)를 함께 돌려준다. NTFS 파일 ID는 2^53을 넘으므로 bigint로 비교한다(r4 GA2 · GA5).
 */
function 안전원본읽기상태(본자리실제, 본자리, 폴더, 파일) {
  if (!샌드박스세그먼트확인(path.join(본자리, 폴더), '폴더')) throw new Error(`샌드박스 폴더가 사라짐: ${path.join(본자리, 폴더)}`);
  const 파일경로 = path.join(본자리, 폴더, 파일);
  if (!샌드박스세그먼트확인(파일경로, '파일')) throw new Error(`샌드박스 파일이 사라짐: ${파일경로}`);
  const st = fs.lstatSync(파일경로, { bigint: true });
  샌드박스폴더실제확인(본자리, 본자리실제, 폴더);
  const fd = fs.openSync(파일경로, fs.constants.O_RDONLY);
  let 버퍼;
  let fst;
  try {
    fst = fs.fstatSync(fd, { bigint: true });
    if (!(fst.isFile() && fst.nlink === 1n && fst.dev === st.dev && fst.ino === st.ino)) {
      throw new Error(`샌드박스 파일이 검사 뒤 바뀌었거나 하드 링크라 차단: ${파일경로}`);
    }
    버퍼 = fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  샌드박스폴더실제확인(본자리, 본자리실제, 폴더);
  return { 버퍼, dev: fst.dev, ino: fst.ino };
}

/**
 * 원본 샌드박스 파일 하나를 검증하고 해석한 객체를 돌려준다 — 비었거나 깨졌거나 필수 칸이 없으면 throw해 정상 대상 자격을 덮어쓰지 않는다(GA7 · r2 GA10).
 * JSON 해석 오류 문구에는 깨진 자격 조각이 그대로 들어가므로 오류에 옮기지 않는다(r2 GA2).
 */
function 원본샌드박스검증(파일, 버퍼) {
  if (!버퍼 || 버퍼.length === 0) throw new Error(`원본 샌드박스 파일이 비어 있어 동기화 차단: ${파일}`);
  let v;
  try { v = JSON.parse(버퍼.toString('utf8')); } catch {
    throw new Error(`원본 샌드박스 파일 JSON이 깨져 동기화 차단: ${파일}`);
  }
  const 객체 = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  if (!객체(v)) throw new Error(`원본 샌드박스 파일이 JSON 객체가 아니라 동기화 차단: ${파일}`);
  const 글있음 = (x) => typeof x === 'string' && x.trim().length > 0;
  const 사용자칸 = (x) => 객체(x) && 글있음(x.username) && 글있음(x.password);
  if (파일 === 'sandbox_users.json') {
    if (!(typeof v.version === 'number' && 사용자칸(v.offline) && 사용자칸(v.online))) {
      throw new Error(`원본 샌드박스 파일의 필수 칸(version · offline/online의 username · password)이 빠져 동기화 차단: ${파일}`);
    }
  } else if (파일 === 'setup_marker.json') {
    if (!(typeof v.version === 'number' && 글있음(v.offline_username) && 글있음(v.online_username))) {
      throw new Error(`원본 샌드박스 파일의 필수 칸(version · offline_username · online_username)이 빠져 동기화 차단: ${파일}`);
    }
  } else {
    throw new Error(`원본 샌드박스 파일 필수 칸을 알 수 없어 동기화 차단: ${파일}`);
  }
  return v;
}

/** 자격(sandbox_users.json)과 표식(setup_marker.json)의 사용자 이름이 서로 맞는지 본다 — 어긋나면 손상 · 불일치 원본으로 보고 throw(r2 GA10). */
function 원본샌드박스쌍검증(자격, 표식) {
  if (자격.offline.username !== 표식.offline_username || 자격.online.username !== 표식.online_username) {
    throw new Error('원본 샌드박스 자격(sandbox_users.json)과 표식(setup_marker.json)의 사용자 이름이 서로 달라 동기화 차단');
  }
}

/** whoami /user /fo csv /nh 출력의 둘째 CSV 칸에서 SID를 꺼낸다(S-1-5-… · Entra ID S-1-12-… 모두). 형식이 아니면 null(r2 GA5). */
function whoamiSID해석(출력) {
  const 줄 = String(출력 || '').split(/\r?\n/).map((x) => x.trim()).find(Boolean);
  if (!줄) return null;
  const 칸들 = [];
  const 칸식 = /"((?:[^"]|"")*)"|([^,]+)/g;
  let m;
  while ((m = 칸식.exec(줄))) 칸들.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2].trim());
  const sid = 칸들[1];
  return typeof sid === 'string' && /^S-1-\d+(?:-\d+)+$/.test(sid) ? sid : null;
}

let 현재사용자SID캐시 = null;
/** 현재 사용자 SID를 로캘과 무관하게 얻는다. 실패하면 throw. */
function 현재사용자SID조회() {
  if (현재사용자SID캐시) return 현재사용자SID캐시;
  const 명령 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe');
  const r = spawnSync(명령, ['/user', '/fo', 'csv', '/nh'], { encoding: 'latin1', windowsHide: true });
  const sid = r.error || r.status !== 0 ? null : whoamiSID해석(r.stdout);
  if (!sid) {
    throw new Error(`현재 사용자 SID 조회 실패(whoami): ${String(r.stderr || r.error?.message || r.stdout || '').trim()}`);
  }
  현재사용자SID캐시 = sid;
  return 현재사용자SID캐시;
}

/**
 * Windows에서 ACL을 상속 없이 현재 사용자 SID 단독 전체 권한으로 바꾼다(GA3 · r2 GA8).
 * SYSTEM · Administrators는 넣지 않는다 — 기존 소유자 전용 자격보다 권한이 넓어지지 않게 한다. codex.exe는 현재 사용자로 돌아 DPAPI CurrentUser로 읽는다.
 * 폴더는 (OI)(CI)로 걸어 그 안에 새로 생기는 파일이 생성 순간부터 같은 단독 권한을 상속받게 한다. 실패하면 throw(fail-closed).
 */
function 윈도우제한ACL적용(경로, { 플랫폼 = process.platform, 종류 = '파일' } = {}) {
  if (플랫폼 !== 'win32') return;
  const sid = 현재사용자SID조회();
  const 명령 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'icacls.exe');
  const 권한 = 종류 === '폴더' ? `*${sid}:(OI)(CI)(F)` : `*${sid}:(F)`;
  const r = spawnSync(명령, [경로, '/inheritance:r', '/grant:r', 권한], { encoding: 'latin1', windowsHide: true });
  if (r.error || r.status !== 0) {
    throw new Error(`샌드박스 ${종류} ACL 제한 실패(icacls ${r.status}): ${String(r.stderr || r.error?.message || r.stdout || '').trim()}`);
  }
}

/**
 * 샌드박스 파일 하나를 안전하게 바꾼다(GA3 · GA5 · GA6 · r2 GA8 · GA9).
 * 대상 폴더 안에 전용 스테이징 폴더를 0o700으로 만들고, 그 안에 파일을 만들기 전에 상속을 끊은 현재 사용자 단독 ACL부터 건다.
 * 그래서 스테이징 폴더 안 임시 파일은 생성 순간부터 다른 계정이 열거나 이름을 바꿀 수 없다.
 * 임시 파일을 O_EXCL로 만들고 열린 fd 그대로 파일 자체에도 단독 ACL을 건 뒤 같은 fd에 바이트를 쓴다(닫았다 다시 여는 틈 없음).
 * 교체 직전에 스테이징 파일의 (dev, ino)가 방금 쓴 fd와 같은지, 대상 폴더 · 파일이 링크가 아닌지 확인하고 rename한다.
 * 실패하든 성공하든 스테이징 폴더는 정리하되, 재귀 삭제 없이 이번에 만든 임시 파일과 빈 폴더만 지운다(r3 GA4).
 * 스테이징 폴더 · 임시 파일의 바꿔치기를 감지한 경로는 정리 자체를 건너뛴다 — 남의 것을 지우지 않는다(r4 GA1 · GA4).
 * 성공하면 게시한 파일의 (dev, ino)(bigint)를 돌려준다 — rename은 파일 ID를 바꾸지 않으므로 다시 조회할 틈이 없다(r4 GA2 · GA5).
 */
function 샌드박스파일교체({ home, home실제, 폴더, 파일, 버퍼, acl적용함수, 플랫폼 }) {
  const 대상폴더 = path.join(home, 폴더);
  const 대상파일 = path.join(대상폴더, 파일);
  fs.mkdirSync(대상폴더, { recursive: true });
  if (!샌드박스세그먼트확인(대상폴더, '폴더')) throw new Error(`샌드박스 폴더를 만들지 못함: ${대상폴더}`);
  샌드박스폴더실제확인(home, home실제, 폴더);
  샌드박스세그먼트확인(대상파일, '파일');
  const ACL걸기 = (경로, 종류) => {
    if (acl적용함수) acl적용함수(경로, { 폴더, 파일, 종류 });
    else 윈도우제한ACL적용(경로, { 플랫폼, 종류 });
  };
  const 스테이지폴더 = path.join(대상폴더, `.synk-stage-${process.pid}-${crypto.randomUUID()}`);
  fs.mkdirSync(스테이지폴더, { mode: 0o700 });
  // 정리할 때 같은 폴더 · 같은 파일인지 대조하려고 만든 직후의 (dev, ino)를 적어 둔다(r3 GA4).
  const 스테이지정보 = fs.lstatSync(스테이지폴더, { bigint: true });
  const 임시 = path.join(스테이지폴더, 파일);
  let 임시정보 = null;
  let 옮김 = false;
  let 바꿔치기감지 = false;
  const 바꿔치기 = (글) => { 바꿔치기감지 = true; return new Error(글); };
  let 처음;
  try {
    const 폴더상태 = 스테이지정보;
    if (폴더상태.isSymbolicLink() || !폴더상태.isDirectory()) throw 바꿔치기(`샌드박스 스테이징 폴더가 일반 폴더가 아니라 차단: ${스테이지폴더}`);
    // 파일을 만들기 전에 스테이징 폴더 ACL부터 잠근다 — 그 안에서 생기는 파일은 처음부터 현재 사용자 단독 권한을 상속받는다.
    ACL걸기(스테이지폴더, '폴더');
    const fd = fs.openSync(임시, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
    try {
      처음 = fs.fstatSync(fd, { bigint: true });
      임시정보 = { dev: 처음.dev, ino: 처음.ino };
      if (!(처음.isFile() && 처음.nlink === 1n)) throw 바꿔치기(`샌드박스 임시 파일이 일반 파일이 아니라 차단: ${임시}`);
      // 상위 폴더로 옮긴 뒤에도 상속받지 않도록 파일 자체에도 단독 ACL을 명시한다(아직 0바이트).
      ACL걸기(임시, '파일');
      const 뒤 = fs.lstatSync(임시, { bigint: true });
      if (!(뒤.isFile() && 뒤.nlink === 1n && 뒤.dev === 처음.dev && 뒤.ino === 처음.ino)) {
        throw 바꿔치기(`샌드박스 임시 파일이 ACL 적용 뒤 바뀌어 차단: ${임시}`);
      }
      fs.writeFileSync(fd, 버퍼);
    } finally {
      fs.closeSync(fd);
    }
    const 폴더다시 = fs.lstatSync(스테이지폴더, { bigint: true });
    if (폴더다시.isSymbolicLink() || !폴더다시.isDirectory() || 폴더다시.dev !== 폴더상태.dev || 폴더다시.ino !== 폴더상태.ino) {
      throw 바꿔치기(`샌드박스 스테이징 폴더가 바뀌어 차단: ${스테이지폴더}`);
    }
    const 직전 = fs.lstatSync(임시, { bigint: true });
    if (!(직전.isFile() && 직전.nlink === 1n && 직전.dev === 처음.dev && 직전.ino === 처음.ino && 직전.size === BigInt(버퍼.length))) {
      throw 바꿔치기(`샌드박스 임시 파일이 쓰기 뒤 바뀌어 차단: ${임시}`);
    }
    if (!샌드박스세그먼트확인(대상폴더, '폴더')) throw new Error(`샌드박스 폴더가 사라짐: ${대상폴더}`);
    샌드박스폴더실제확인(home, home실제, 폴더);
    샌드박스세그먼트확인(대상파일, '파일');
    fs.renameSync(임시, 대상파일);
    옮김 = true;
  } finally {
    if (!바꿔치기감지) 스테이지정리({ 스테이지폴더, 스테이지정보, 임시: 옮김 ? null : 임시, 임시정보 });
  }
  return { dev: 처음.dev, ino: 처음.ino };
}

/**
 * 스테이징 폴더를 재귀 삭제 없이 정리한다(r3 GA4). 폴더가 만든 직후와 같은 (dev, ino)의 일반 폴더일 때만 손대고,
 * 임시 파일도 이번에 만든 (dev, ino)의 일반 파일일 때만 지운 뒤 빈 폴더만 rmdir한다.
 * 폴더나 파일이 바꿔치기됐으면 아무것도 지우지 않는다 — 다른 파일이 남아 있으면 OS가 ENOTEMPTY로 rmdir을 거절한다.
 */
function 스테이지정리({ 스테이지폴더, 스테이지정보, 임시, 임시정보 }) {
  try {
    const 같은폴더 = (x) => !x.isSymbolicLink() && x.isDirectory() && x.dev === 스테이지정보.dev && x.ino === 스테이지정보.ino;
    if (!같은폴더(fs.lstatSync(스테이지폴더, { bigint: true }))) return;
    if (임시 && 임시정보) {
      let ist = null;
      try { ist = fs.lstatSync(임시, { bigint: true }); } catch { /* 이미 없음 */ }
      if (ist && !ist.isSymbolicLink() && ist.isFile() && ist.dev === 임시정보.dev && ist.ino === 임시정보.ino) fs.unlinkSync(임시);
    }
    // rmdir 직전에 한 번 더 같은 폴더인지 본다. Node.js 표준 fs에는 핸들 기반 삭제 API가 없어 이 확인과 rmdir 사이는 renameSync와 같은 플랫폼 경계다.
    if (!같은폴더(fs.lstatSync(스테이지폴더, { bigint: true }))) return;
    fs.rmdirSync(스테이지폴더);
  } catch { /* 원래 오류를 우선한다 — 남은 것은 지우지 않는다 */ }
}

/**
 * 루트부터 말단까지 모든 경로 세그먼트를 lstat로 보고, 심볼릭 링크 · 정션이 있으면 throw한다(r2 GA7).
 * 허용정션경로들에 적은 세그먼트만 예외로 둔다. 아직 없는 세그먼트를 만나면 그 아래는 볼 것이 없으므로 멈춘다.
 */
function 상위경로링크검사(대상경로, { 허용정션경로들 = [] } = {}) {
  const 전체 = path.resolve(대상경로);
  const 허용 = new Set(허용정션경로들.map((p) => 비교키(path.resolve(p))));
  const { root } = path.parse(전체);
  const 조각들 = 전체.slice(root.length).split(path.sep).filter(Boolean);
  let 현재 = root;
  for (const 조각 of 조각들) {
    현재 = path.join(현재, 조각);
    let st;
    try { st = fs.lstatSync(현재); } catch (e) {
      if (e.code === 'ENOENT') return;
      throw new Error(`샌드박스 경로 상태 확인 실패(${현재}): ${e.message}`);
    }
    if (st.isSymbolicLink() && !허용.has(비교키(현재))) throw new Error(`샌드박스 경로에 심볼릭 링크/정션이 있어 차단: ${현재}`);
  }
}

const 잠금이름 = '.synk-sandbox-sync.lock.sqlite';
const 잠금딸린파일 = Object.freeze(['', '-wal', '-shm', '-journal']);

/**
 * 계정(home) 단위 동기화 잠금을 node:sqlite의 BEGIN IMMEDIATE로 잡는다(r3 GA1 · GA5 · GA6).
 * 잠금은 SQLite가 OS 파일 잠금으로 거는 것이라 쥔 프로세스가 강제 종료돼도 OS가 바로 풀어 준다 — 낡은 잠금 회수 · PID 확인 · 잠금 파일 삭제가 없다.
 * 다른 실행이 쥐고 있으면 busy_timeout(대기ms)까지만 기다린 뒤 SQLITE_BUSY로 끝나므로 무한 대기가 없다(fail-closed).
 * 잠금 DB와 -wal · -shm · -journal 자리가 링크 · 하드 링크 · 폴더면 열기 전에 차단한다. 잠금 파일은 지우지 않고 다음 실행이 그대로 쓴다.
 */
function 샌드박스잠금잡기(home, { 대기ms = 5000 } = {}) {
  const 잠금 = path.join(home, 잠금이름);
  for (const 덧 of 잠금딸린파일) {
    try { 샌드박스세그먼트확인(`${잠금}${덧}`, '파일'); } catch (e) {
      throw new Error(`샌드박스 동기화 잠금 자리가 링크이거나 일반 파일이 아니라 차단: ${잠금}${덧} (${e.message})`);
    }
  }
  const 대기 = Math.max(0, Math.floor(Number(대기ms) || 0));
  let db = null;
  try {
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(잠금, { timeout: 대기 });
    db.exec(`PRAGMA busy_timeout = ${대기};`);
    db.exec('PRAGMA journal_mode = DELETE;');
    db.exec('BEGIN IMMEDIATE;');
  } catch (e) {
    if (db) { try { db.close(); } catch { /* 원래 오류를 우선한다 */ } }
    throw new Error(`샌드박스 동기화 잠금을 잡지 못해 차단(다른 실행이 같은 계정을 동기화 중이거나 잠금 DB 오류): ${잠금} (${e.message})`);
  }
  return { 잠금, db };
}

/** 잡은 잠금 트랜잭션을 끝내고 연결을 닫는다 — 닫히는 순간 OS 파일 잠금이 풀린다. */
function 샌드박스잠금풀기(잡은것) {
  if (!잡은것 || !잡은것.db) return;
  try { 잡은것.db.exec('COMMIT;'); } catch {
    try { 잡은것.db.exec('ROLLBACK;'); } catch { /* 이미 끝난 트랜잭션 */ }
  }
  try { 잡은것.db.close(); } catch { /* 이미 닫힘 */ }
}

/**
 * 별도 CODEX_HOME(bake1 · bake2)의 Windows 샌드박스 자격을 본 계정(~/.codex)의 최신 머신 공용 자격에 맞춘다(2026-12-10).
 * Codex 앱이 본 계정 자격만 갱신하면 옛 시크릿이 남은 쪽에서 CryptUnprotectData가 실패하기 때문이다.
 * 샌드박스 자격 두 파일만 다루고 auth.json · config.toml · sessions/는 읽지도 쓰지도 않는다.
 * home과 본자리는 realpath 전 원경로로 받아 루트부터 말단까지 어느 세그먼트든 정션 · 심볼릭 링크면 막는다(GA2 · r2 GA7).
 * CODEX_BAKE_DIR를 명시했으면 그 경로의 루트부터 말단까지 어느 세그먼트든 링크면 막는다. 기본 ~/.codex-bake 정션은 실행하기가 실제 경로로 풀어 넘긴다.
 * 본자리를 주지 않으면 CODEX_BIN 시험 환경에서는 실제 ~/.codex를 고르지 않고 건너뛴다(r2 GA3).
 * 링크 · 하드 링크 · 잘못된 종류 · 비었거나 깨진 원본 · 자격과 표식의 사용자 이름 불일치가 있으면 아무것도 쓰지 않고 throw한다(fail-closed).
 * 같은 계정 동시 실행은 home 안 SQLite 잠금 DB(BEGIN IMMEDIATE · OS 파일 잠금)로 읽기부터 되돌리기까지 직렬화한다(r2 GA4 · r3 GA1).
 * 두 파일 중 뒤 파일 교체가 실패하면, 앞서 바꾼 파일이 아직 이번 실행이 쓴 바이트 그대로일 때만 원래 바이트(없었으면 삭제)로 되돌린다.
 */
function 윈도우샌드박스준비(home, { 본자리 = undefined, 플랫폼 = process.platform, acl적용함수 = null, 잠금대기ms = 5000 } = {}) {
  const 적용본자리 = 본자리 !== undefined ? 본자리 : (process.env.CODEX_BIN ? null : 본계정원자리());
  const 건너뜀 = { 상태: '건너뜀', 동기화파일: [] };
  if (플랫폼 !== 'win32' || !home || !적용본자리 || 비교키(path.resolve(home)) === 비교키(path.resolve(적용본자리))) return 건너뜀;
  if (process.env.CODEX_BAKE_DIR) {
    // 명시한 CODEX_BAKE_DIR는 말단뿐 아니라 루트부터 모든 상위 세그먼트를 본다 — 정션 아래 일반 폴더도 막는다(r3 GA2 · GA7).
    const 굽기원 = path.resolve(process.env.CODEX_BAKE_DIR);
    try { 상위경로링크검사(굽기원); } catch (e) {
      throw new Error(`샌드박스 경로에 심볼릭 링크/정션이 있어 차단(CODEX_BAKE_DIR ${굽기원}): ${e.message}`);
    }
  }
  // realpath로 풀기 전에 루트부터 원경로 말단까지 링크가 없는지 먼저 본다(GA2 · r2 GA7).
  상위경로링크검사(home);
  상위경로링크검사(적용본자리);
  if (!샌드박스세그먼트확인(home, '폴더')) throw new Error(`계정 폴더가 없음: ${home}`);
  if (!샌드박스세그먼트확인(적용본자리, '폴더')) return { 상태: '원본없음', 동기화파일: [] };
  const home실제 = fs.realpathSync.native(home);
  const 본자리실제 = fs.realpathSync.native(적용본자리);
  if (비교키(home실제) === 비교키(본자리실제)) return 건너뜀;
  // 잠금 DB를 만들기 전에 양쪽 자리를 먼저 검사해, 링크 · 잘못된 종류가 있는 계정 폴더에는 잠금 파일 한 개도 만들지 않는다.
  샌드박스자리검사(home, ['.sandbox-secrets', '.sandbox', '.sandbox-bin']);
  if (!샌드박스자리검사(적용본자리, ['.sandbox-secrets', '.sandbox']).every(Boolean)) return { 상태: '원본없음', 동기화파일: [] };

  const 잡은잠금 = 샌드박스잠금잡기(home, { 대기ms: 잠금대기ms });
  try {
    const 대상있음 = 샌드박스자리검사(home, ['.sandbox-secrets', '.sandbox', '.sandbox-bin']);
    const 원본있음 = 샌드박스자리검사(적용본자리, ['.sandbox-secrets', '.sandbox']);
    if (!원본있음.every(Boolean)) return { 상태: '원본없음', 동기화파일: [] };

    // 쓰기 전에 양쪽을 모두 읽고 원본을 검증해, 읽기 · 검증 실패가 한 파일만 바뀐 상태를 남기지 않게 한다.
    const 읽은것 = 샌드박스동기화쌍.map(([폴더, 파일], i) => {
      const 원본 = 안전원본읽기(본자리실제, 적용본자리, 폴더, 파일);
      const 해석 = 원본샌드박스검증(파일, 원본);
      return { 폴더, 파일, 원본, 해석, 대상: 대상있음[i] ? 안전원본읽기(home실제, home, 폴더, 파일) : null };
    });
    원본샌드박스쌍검증(읽은것[0].해석, 읽은것[1].해석);
    const 바꿀것 = 읽은것.filter((x) => !x.대상 || Buffer.compare(x.원본, x.대상) !== 0);

    const 교체기록 = [];
    const 공통 = { home, home실제, acl적용함수, 플랫폼 };
    for (const { 폴더, 파일, 원본, 대상 } of 바꿀것) {
      let 게시;
      try {
        게시 = 샌드박스파일교체({ ...공통, 폴더, 파일, 버퍼: 원본 });
      } catch (e) {
        const 되돌리기실패 = [];
        const 남의갱신 = [];
        for (let i = 교체기록.length - 1; i >= 0; i -= 1) {
          const 기록 = 교체기록[i];
          const 이름 = `${기록.폴더}/${기록.파일}`;
          try {
            let 지금 = null;
            try { 지금 = 안전원본읽기상태(home실제, home, 기록.폴더, 기록.파일); } catch (re) {
              if (!/사라짐/.test(re.message)) throw re;
            }
            // 이번 실행이 게시한 그 파일((dev, ino))이고 바이트도 그대로일 때만 되돌린다 — 다른 실행이 같은 바이트의 새 파일로 바꾼 경우도 건드리지 않는다(r4 GA2 · GA5).
            if (!지금 || 지금.dev !== 기록.게시dev || 지금.ino !== 기록.게시ino || 해시(지금.버퍼) !== 기록.게시해시) { 남의갱신.push(이름); continue; }
            if (기록.이전대상버퍼) {
              샌드박스파일교체({ ...공통, 폴더: 기록.폴더, 파일: 기록.파일, 버퍼: 기록.이전대상버퍼 });
            } else {
              const 대상파일 = path.join(home, 기록.폴더, 기록.파일);
              const st = fs.lstatSync(대상파일, { bigint: true });
              if (!(!st.isSymbolicLink() && st.isFile() && st.nlink === 1n && st.dev === 기록.게시dev && st.ino === 기록.게시ino)) {
                남의갱신.push(이름);
                continue;
              }
              fs.unlinkSync(대상파일);
            }
          } catch (re) {
            되돌리기실패.push(`${이름}(${re.message})`);
          }
        }
        const 덧 = [
          ...(되돌리기실패.length ? [`앞서 바꾼 샌드박스 파일 되돌리기 실패: ${되돌리기실패.join(', ')}`] : []),
          ...(남의갱신.length ? [`다른 실행이 갱신해 되돌리지 않음: ${남의갱신.join(', ')}`] : []),
        ];
        if (덧.length) {
          const 묶음 = new Error(`${e.message} — ${덧.join(' · ')}`);
          묶음.cause = e;
          throw 묶음;
        }
        throw e;
      }
      교체기록.push({ 폴더, 파일, 이전대상버퍼: 대상, 게시버퍼: 원본, 게시해시: 해시(원본), 게시dev: 게시.dev, 게시ino: 게시.ino });
    }
    return { 상태: 교체기록.length ? '동기화' : '최신', 동기화파일: 교체기록.map((x) => `${x.폴더}/${x.파일}`) };
  } finally {
    샌드박스잠금풀기(잡은잠금);
  }
}

function codexExec호출({ 작업폴더, 모델, 수준, home, 프롬프트, 제한ms, 무응답ms }) {
  return new Promise((resolve) => {
    const args = codexExec인자({ 작업폴더, 모델, 수준, 플랫폼: process.platform });
    const { command, argv, verbatim } = codex명령(args);
    const env = { ...process.env };
    codex계정.구독키지우기(env);
    if (home) env.CODEX_HOME = home;
    else delete env.CODEX_HOME;

    let 출력 = '', 오류 = '';
    let 종료됨 = false, 결정됨 = false, 시간초과 = false, 초과종류 = null;
    let 전체시계 = null, 무응답시계 = null;
    const 무응답켬 = Number.isFinite(무응답ms) && 무응답ms > 0;
    const child = spawn(command, argv, {
      cwd: 작업폴더, env, windowsVerbatimArguments: verbatim, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    const 시계정리 = () => {
      if (전체시계) clearTimeout(전체시계);
      if (무응답시계) clearTimeout(무응답시계);
      전체시계 = null;
      무응답시계 = null;
    };
    const 강제종료 = (종류) => {
      if (종료됨 || 시간초과) return;
      시간초과 = true;
      초과종류 = 종류;
      시계정리();
      if (!child.pid) return;
      if (process.platform === 'win32') {
        try {
          const 킬 = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          킬.on('error', () => {});
        } catch {}
      } else {
        try { child.kill('SIGTERM'); } catch {}
      }
    };
    // 출력이 올 때마다 무응답 시계를 다시 잰다. 이미 끝났거나 끊긴 뒤에는 절대 다시 걸지 않는다.
    const 무응답다시재기 = () => {
      if (종료됨 || 시간초과 || !무응답켬) return;
      if (무응답시계) clearTimeout(무응답시계);
      무응답시계 = setTimeout(() => 강제종료('무응답'), 무응답ms);
    };
    const 끝내기 = (결과) => {
      if (결정됨) return;
      결정됨 = true;
      종료됨 = true;
      시계정리();
      resolve(결과);
    };

    if (Number.isFinite(제한ms) && 제한ms > 0) 전체시계 = setTimeout(() => 강제종료('전체'), 제한ms);
    무응답다시재기();
    child.stdout.on('data', (d) => { 출력 += d; process.stdout.write(d); if (d && d.length > 0) 무응답다시재기(); });
    child.stderr.on('data', (d) => { 오류 += d; process.stderr.write(d); if (d && d.length > 0) 무응답다시재기(); });
    child.on('error', (e) => 끝내기({ code: -1, 출력, 오류: `${오류}\n${e.message}`, 시간초과, 초과종류 }));
    child.on('close', (code) => 끝내기({ code: code ?? 1, 출력, 오류, 시간초과, 초과종류 }));
    child.stdin.on('error', () => {});
    child.stdin.end(프롬프트);
  });
}

/**
 * Windows codex-cli 0.172.0이 workspace-write를 read-only로 조용히 낮추거나 샌드박스 자격 복호화 · 바이너리 폴더 잠금 · 프로세스 생성에 실패했는지 stderr로 판정한다.
 * 모델 본문에 섞인 같은 문구를 오탐하지 않게 맨 앞 공식 시작 배너와 codex 오류 로그 줄만 본다. 걸리지 않으면 null.
 * codex는 배너 바로 뒤에 사용자 프롬프트를 그대로 되풀이하므로, 프롬프트에 붙여 넣은 과거 오류 로그는 건너뛴다.
 */
function 샌드박스차단사유(r, 프롬프트 = '') {
  const 오류 = String(r?.오류 || '').replace(/\r\n/g, '\n');
  const 정규프롬프트 = String(프롬프트 || '').replace(/\r\n/g, '\n').trimEnd(); // 끝 줄바꿈은 되풀이 때 남든 빠지든 맞춘다
  // 빈 줄은 [^\S\n]*\n으로 한 줄씩만 먹어 빈 줄이 많은 stderr에서도 역추적이 폭증하지 않는다.
  // 배너[1]은 배너 앞 프리앰블(경고 · 타임스탬프 로그), 배너[2]는 배너 본문이다.
  const 배너 = /^((?:(?:warning:|\d{4}-\d{2}-\d{2}T)[^\n]*\n|[^\S\n]*\n)*)OpenAI Codex [^\n]*\n-{4,}\n([\s\S]*?)\n-{4,}(?:\n|$)/i.exec(오류);
  if (배너 && /(?:^|\n)sandbox:\s*read-only(?:\s|$)/i.test(배너[2])) {
    return 'codex exec가 workspace-write 대신 sandbox: read-only로 내려감';
  }
  let 뒤 = 배너 ? 오류.slice(배너[0].length) : 오류;
  const 에코 = `user\n${정규프롬프트}`;
  if (정규프롬프트 && 뒤.startsWith(에코) && /^\s*?(?:\n|$)/.test(뒤.slice(에코.length))) 뒤 = 뒤.slice(에코.length);
  // 건너뛰는 것은 배너 뒤의 에코 프롬프트뿐이고, 배너 앞 프리앰블의 오류 로그는 그대로 검사한다.
  let 검사대상 = 배너 ? `${배너[1]}${뒤}` : 뒤;
  // 모델 최종 답변(stdout)이 stderr 끝에 `codex\n<답변>` 꼴로 다시 찍힌 블록은 모델 본문이라 건너뛴다(GA8).
  // 답변과 글자 그대로 같고 그 뒤가 `tokens used` 줄이나 끝인 블록만 빼므로, 도구 실행 구간의 실제 오류 줄은 그대로 검사한다.
  const 정규출력 = String(r?.출력 || '').replace(/\r\n/g, '\n').trim();
  if (정규출력) {
    const 블록 = `codex\n${정규출력}`;
    let 위치 = 검사대상.indexOf(블록);
    while (위치 >= 0) {
      const 끝 = 위치 + 블록.length;
      const 줄머리 = 위치 === 0 || 검사대상[위치 - 1] === '\n';
      const 나머지 = 검사대상.slice(끝);
      const 꼬리맞음 = /^\s*$/.test(나머지) || /^[^\S\n]*\n(?:[^\S\n]*\n)*tokens used(?:[^\S\n]*\n|[^\S\n]*$)/.test(나머지);
      if (줄머리 && 꼬리맞음) {
        검사대상 = 검사대상.slice(0, 위치) + 검사대상.slice(끝);
        위치 = 검사대상.indexOf(블록, 위치);
      } else {
        위치 = 검사대상.indexOf(블록, 위치 + 1);
      }
    }
  }
  if (/(?:^|\n)\d{4}-\d{2}-\d{2}T[^\n]*ERROR codex_core::tools::router:[^\n]*CryptUnprotectData failed/i.test(검사대상)) {
    return 'Codex Windows 샌드박스 자격 복호화 실패(CryptUnprotectData failed)';
  }
  if (/(?:^|\n)\d{4}-\d{2}-\d{2}T[^\n]*ERROR codex_core::tools::router:[^\n]*helper_sandbox_lock_failed/i.test(검사대상)) {
    return 'Codex Windows 샌드박스 바이너리 폴더 권한 잠금 실패(helper_sandbox_lock_failed — .sandbox-bin 소유자·ACL 확인)';
  }
  if (/(?:^|\n)\d{4}-\d{2}-\d{2}T[^\n]*ERROR codex_core::tools::router:[^\n]*CreateProcessAsUserW failed\b/i.test(검사대상)) {
    return 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)';
  }
  return null;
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

async function 실행하기(argv, { 묻기함수 = codex계정.묻기, 장부 = null, 샌드박스본자리 = undefined, 기억주입강제 = false, 기억주입덧 = null } = {}) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch (e) {
    console.error(`[GPT워커] ${e.message}`);
    return e.종료 || 2;
  }
  if (옵션.도움) {
    console.log('사용: node tools/GPT워커.js [--지시문 <파일>] [--작업폴더 <경로>] [--모델 astra] [--수준 <low|medium|high|xhigh|max|ultra>] [--허용경로 <접두어,…>] [--사유 "<선택 기록 사유>"] [--제한분 <0|1~360>] [--무응답분 <1~120>] [--기억안함] [--점검]');
    return 0;
  }

  const 원격 = require('./원격GPT워커.js');
  const 시험 = !!(장부 || 묻기함수 !== codex계정.묻기 || process.env.NODE_TEST_CONTEXT || process.env.CODEX_BIN);
  const 보냄 = 원격.원격대상(옵션, process.env, 시험);
  const 사유코드 = require('./lib/오푸스라우팅장부.js').로컬사유목록.includes(옵션.로컬사유) ? 옵션.로컬사유 : 'local-forced';
  const 경로 = { requestedMode: 옵션.로컬 ? 'local' : 옵션.원격 ? 'remote' : 'auto', resolvedTarget: 'aborted',
    reasonCode: 옵션.로컬 ? 사유코드 : 보냄 ? 'precheck' : 'env-local', fallbackDetail: null };
  const 시작 = Date.now();
  let 종료 = 1;
  try { 종료 = await 본문(); return 종료; }
  finally {
    try { if (!시험 && !옵션.점검) 원격.기록(경로, 시작, 종료, 옵션.모델); }
    catch { console.error('[GPT워커] 실행 장부를 쓰지 못했다'); }
  }

  async function 본문() {
  const { 선택, 점검목록 } = await 계정고르기({ 모델키: 옵션.모델키, 묻기함수, 장부 });
  if (옵션.점검) {
    console.log(`[GPT워커 점검] 모델=${옵션.모델}(${옵션.수준}) · 선택=${선택 ? 선택.이름 : '없음'}`);
    for (const a of 점검목록) {
      console.log(`  - ${a.이름} (${a.요금제 || '?'}) 주간 ${a.주간사용 ?? '?'}% / 5시간 ${a.세션사용 ?? '?'}% → ${a.까닭}`);
    }
    if (!점검목록.length) console.log('  - 등록된 GPT 워커 Pro 계정 없음 — node tools/codex계정.js --추가로 q121235 · lalamerrose 계정을 등록한다');
    if (선택 && 보냄) {
      try {
        const info = await 원격.점검();
        console.log('[GPT워커 점검] %s %s, 원격 슬롯 %d/%d 사용 가능', info.cli, info.version, info.free, info.slots);
      } catch {
        console.error('[GPT워커 점검] 원격 준비 확인 실패' + (옵션.원격 ? '' : ', 로컬 대체 가능'));
        if (옵션.원격) return 1;
      }
    }
    return 선택 ? 0 : 3;
  }

  if (!선택) {
    console.error('[GPT워커] 쓸 수 있는 GPT 워커 Pro 계정(q121235·lalamerrose)이 없다 — 오푸스 워커(node tools/원격오푸스워커.js --로컬대체)로 이어 가고, 오푸스·GPT 모든 계정이 0% 소진일 때만 네온이 남은 작업을 이어 간다.');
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
  let 준비글;
  const 프롬프트 = () => 준비글 ||= (async () => {
    const 기억 = await 워커기억주입.prepareWorkerPrompt({ prompt: 원지시문, command: 'gpt-worker', files: 옵션.허용경로 || [], env: process.env,
      disable: 옵션.기억안함, force: Boolean(기억주입강제), ...(기억주입덧 || {}) });
    const 주입된지시문 = 기억.injected ? 기억.prompt : 원지시문;
    if (기억.injected) console.error(`[GPT워커] 현장 기억 카드 ${기억.cardIds.length}장 주입 (${기억.elapsedMs}ms · ${기억.cardIds.join(', ')})`);
    return `${기본금지안내(옵션.허용경로)}\n\n${주입된지시문}`;
  })();
  if (보냄 && require('./오푸스워커.js').우리저장소인가(git실행(본뿌리, ['remote', 'get-url', 'origin']).stdout)) {
    const code = await 원격.원격실행({ api: module.exports, 옵션, 선택, 점검목록, 본뿌리, 앞HEAD, 프롬프트, 원지시문, 경로,
      확인: 후보 => 계정실행직전확인({ 선택: 후보, 묻기함수, 장부 }) });
    if (code !== null) return code;
    if (git실행(본뿌리, ['rev-parse', '--verify', 'HEAD']).stdout.trim() !== 앞HEAD) return 5;
  } else if (옵션.원격 && !require('./lib/오푸스라우팅장부.js').가드꺼짐(process.env)) return 2;
  else if (보냄) 경로.reasonCode = 'other-repo';
  경로.resolvedTarget = 'local';
  let 본기준, 사본;
  try {
    본기준 = 본초기기준찍기(본뿌리, 앞HEAD);
    사본 = 격리사본만들기(본뿌리, 앞HEAD, 옵션.허용경로);
  } catch (e) {
    console.error(`[GPT워커] ${e.message}`);
    return 1;
  }
  if (앞HEAD) {
    // codex exec 전에 본 폴더와 사본의 줄끝(LF · CRLF)이 다른 깨끗한 추적 파일의 실제 본 폴더 상태를 기준에 찍는다.
    try {
      본초기기준보강(본뿌리, 사본.사본뿌리, 본기준, 사본.초기사본맵);
    } catch (e) {
      console.error(`[GPT워커] ${e.message}`);
      격리사본정리(본뿌리, 사본.사본뿌리, 사본.워크트리임, 사본.임대);
      return 1;
    }
  }

  const 사본작업폴더 = 상대작업폴더 && fs.existsSync(path.join(사본.사본뿌리, ...상대작업폴더.split('/')))
    ? path.join(사본.사본뿌리, ...상대작업폴더.split('/'))
    : 사본.사본뿌리;

  try {
    const 직전확인 = await 계정실행직전확인({ 선택, 묻기함수, 장부 });
    if (!직전확인.통과) {
      console.error(`[GPT워커] ${직전확인.까닭} — codex exec를 실행하지 않고 종료한다`);
      return 3;
    }
    // 시험(CODEX_BIN)에서는 본자리를 명시한 때만 동기화하고, null을 명시하면 건너뛴다 — 실제 PC의 샌드박스 자격을 가짜 계정 폴더로 복사하지 않는다(A1 · GA1).
    const 적용본자리 = 샌드박스본자리 !== undefined
      ? 샌드박스본자리
      : (process.env.CODEX_BIN ? null : 본계정원자리());
    if (적용본자리) {
      // realpath 전 원경로를 넘겨 계정 폴더 자체가 정션 · 심볼릭 링크면 막는다(GA2).
      // 명시한 CODEX_BAKE_DIR는 풀지 않은 원경로 그대로 넘겨 상위 정션까지 검사받게 하고(r3 GA2 · GA7),
      // 미지정일 때만 이 PC의 정상 정션 ~/.codex-bake → D:\data\.codex-bake 호환을 위해 실제 경로로 푼 뿌리를 쓴다.
      const 굽기원뿌리 = process.env.CODEX_BAKE_DIR ? path.resolve(process.env.CODEX_BAKE_DIR) : 굽기뿌리();
      const 계정원자리 = 선택.원래이름 && 이름꼴.test(선택.이름) ? path.join(굽기원뿌리, 선택.이름) : 선택.home;
      try {
        const 준비 = 윈도우샌드박스준비(계정원자리, { 본자리: 적용본자리 });
        if (준비.상태 === '동기화') console.error(`[GPT워커] Windows 샌드박스 자격 동기화(${선택.이름}): ${준비.동기화파일.join(', ')}`);
      } catch (e) {
        console.error(`[GPT워커] Windows 샌드박스 준비 실패: ${e.message}`);
        return 1;
      }
    }
    const 전git지문 = 본git지문(본뿌리);
    // 현장 기억 카드는 기본 금지 안내 뒤 · 원 지시문 앞에 한 번 붙인다(180ms 상한 · 어떤 실패도 원 지시문 그대로).
    const 전체프롬프트 = await 프롬프트();
    console.error(`[GPT워커] 시작(격리 사본) · 모델 ${옵션.모델}-${옵션.수준} · 계정 ${선택.이름}(주간 ${선택.주간사용 ?? '?'}%)${옵션.허용경로 ? ` · 병렬 허용 ${옵션.허용경로.join(',')}` : ' · 단독 백엔드 스마트 가드'}${옵션.사유 ? ` · 사유: ${옵션.사유}` : ''} · 제한 ${옵션.제한분 === 0 ? '무제한' : `${옵션.제한분}분`} · 무응답 ${옵션.무응답분}분`);

    const r = await codexExec호출({
      작업폴더: 사본작업폴더,
      모델: 옵션.모델,
      수준: 옵션.수준,
      home: 선택.home,
      프롬프트: 전체프롬프트,
      제한ms: 옵션.제한분 > 0 ? 옵션.제한분 * 60_000 : 0,
      무응답ms: 옵션.무응답분 * 60_000,
    });

    const 본git그대로 = () => 본git지문같음(전git지문, 본git지문(본뿌리));
    const 변조종료 = () => {
      console.error('[GPT워커] 본 저장소 git 상태(HEAD·refs·index) 변조 감지 — 격리 사본 변경은 1건도 반입하지 않고 폐기한다');
      return 4;
    };
    if (!본git그대로()) return 변조종료();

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
      if (r.초과종류 === '무응답') console.error(`[GPT워커] 무응답 시간 초과(${옵션.무응답분}분 동안 출력 없음) — 반쪽 변경 반입을 막기 위해 격리 사본을 폐기했다`);
      else console.error(`[GPT워커] 전체 시간 초과(${옵션.제한분}분) — 반쪽 변경 반입을 막기 위해 격리 사본을 폐기했다`);
      return 1;
    }
    const 끝오류 = r.code !== 0 ? codex계정.코덱스오류(r).pop() : null;
    if (끝오류 && codex계정.한도문구.test(끝오류)) {
      console.error(`[GPT워커] 실행 중 한도 도달(${선택.이름}) — 같은 계정 자동 재시도·자동 승격 없이 종료하고 격리 사본을 폐기했다`);
      return 3;
    }
    const 샌드박스사유 = 샌드박스차단사유(r, 전체프롬프트);
    if (r.code !== 0) {
      console.error(`[GPT워커] codex exec 비정상 종료(원래 코드 ${r.code})${샌드박스사유 ? ` · 샌드박스 차단 감지(${샌드박스사유})` : ''} — 래퍼 종료 코드 1로 정규화하고 격리 사본을 폐기했다`);
      return 1;
    }

    // 금지 가드·실행 성공을 모두 통과한 뒤, 본 저장소 .gitignore 대상인 신규 임시 산출물은 반입에서 제외한다.
    const 무시집합 = 본무시경로집합(본뿌리, 변경.바뀐경로);
    const 반입대상 = 변경.바뀐경로.filter((p) => !무시집합.has(비교키(p)) || 사본.초기사본맵.has(비교키(p)));
    if (샌드박스사유 && 반입대상.length === 0) {
      console.error(`[GPT워커] 실행 환경 샌드박스 차단 감지(${샌드박스사유}) — workspace-write가 막혀 반입할 변경 0건으로 끝났다. 오푸스 워커(node tools/원격오푸스워커.js --로컬대체)로 이어 가고, Windows Codex 샌드박스 설정(docs/현장노트/AI_CLI.md)을 확인한다`);
      return 1;
    }

    const 반입 = 반입대상.length
      ? 허용변경반입(본뿌리, 사본.사본뿌리, 반입대상, 사본.초기사본맵, 변경.뒤사본맵, 본기준, { 반입전확인: 본git그대로 })
      : { 반영수: 0, 충돌: [] };

    if (반입.git변조) return 변조종료();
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
    격리사본정리(본뿌리, 사본.사본뿌리, 사본.워크트리임, 사본.임대);
  }
  }
}

module.exports = {
  인자읽기, 금지경로사유, 경로검사, 폴더파일해시맵, 안전경로검사,
  격리사본만들기, 격리사본정리, 사본변경찾기, 허용변경반입, 계정고르기, 계정실행직전확인, 장부워커제외사유, 기본금지안내, 실행하기,
  codexExec인자, 본초기기준찍기, 본초기기준보강, 본git지문, 본git지문같음, 샌드박스차단사유, 윈도우샌드박스준비,
  윈도우제한ACL적용, 샌드박스세그먼트확인, whoamiSID해석, 상위경로링크검사,
  codexExec호출, 수준별기본시간,
};

if (require.main === module) {
  실행하기(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => { console.error(`[GPT워커] ${e.message}`); process.exitCode = 1; },
  );
}
