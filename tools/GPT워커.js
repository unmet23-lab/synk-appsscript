#!/usr/bin/env node
'use strict';
/**
 * GPT워커 — 공식 `codex exec` 기반 격리 사본(Sandbox Worktree) 백엔드 구현 워커(2026-12-09).
 *
 * 왜 있나: Antigravity 메인 세션(네온)이 오케스트레이터를 맡고, 구현은 성능 1순위로 고른 양대 주전 워커
 * (Opus 5.6 · 6.3 아스트라)가 나눠 맡는다(2026-12-22 유호님 확정). 이 워커에 배정된 백엔드·이관·테스트·화면/UI 모듈은
 * 6.3 아스트라(`gpt-6.3-astra`, 이 워커의 유일한 모델 · 기본 수준 high · 핵심·복잡 구현은 --수준 xhigh · 대규모는 max/ultra)에게 위임한다
 * (2026-12-12 유호님 확정 「싹다 6.3 아스트라로 바꿔봐」 — 6.2 Sol 보조 옵션은 없앴다). 자체 루프·자동 승격·같은 계정 자동 재시도는 두지 않는다.
 *
 * 격리 사본 + 2단계 스마트 가드(2026-12-09 유호님 승인 · 3자 교차 검수 반영):
 * - 실행 격리: `codex exec`를 공유 작업 폴더에 직접 돌리지 않고 전용 임시 격리 사본(git worktree / 사본)에서 실행한다.
 *   따라서 같은 시각에 오푸스(화면)·네온·사용자가 본 작업 폴더에서 편집·생성한 파일, 기존 staged/untracked/대용량 파일,
 *   본 작업 폴더의 HEAD와 Git Index는 물리적으로 단 1바이트도 손상되지 않는다.
 * - 기본(성능 1순위 양대 주전 워커 체제 · 2026-12-22): 저장소 전체 읽기 자유 + 백엔드·이관·테스트·도구와 배정된 화면/UI 모듈 구현·리팩터링.
 *   핵심 운영·관문·CI 보호 파일(`보호금지규칙`)은 블랙리스트로 반입을 차단한다.
 * - 선택(--허용경로 <폴더나 파일,…>): 병렬 실행 시 고쳐도 되는 폴더와 파일을 추가로 좁힌다.
 * - 반입: 격리 사본에서 바뀐 파일마다 본 폴더의 같은 파일이 맡긴 뒤로 달라졌는지만 본다. 그대로인 허용 경로의 파일은 들이고,
 *   달라진 파일과 허용 밖 파일은 본 폴더를 건드리지 않고 `<본 폴더>/.tmp/GPT워커/<때>/`에 패치로 남긴다.
 *   일꾼이 git stash 따위로 되돌려, 맡길 때 커밋되지 않았던 줄이 절반 넘게 사라진 파일도 들이지 않는다. git reset 따위로 사본의 커밋까지 옮겼으면 모두 패치로만 남긴다.
 *   그사이 다른 세션이 커밋했거나 가지, stash, 올릴 목록을 바꾼 것은 따지지 않는다. 끝까지 못 간 일은 미완성 패치로만 남긴다.
 *
 * 워커 계정(2026-12-09 유호님 확정):
 * - --모델 astra(유일한 모델)는 Pro 워커 계정 풀(q121235 · lalamerrose)을 쓴다.
 *   ~/.codex-bake/계정.json에서 이미지 굽기 고정 계정(굽기우선: true, synk.yuh)과 Plus 요금제 계정은 빼고,
 *   실시간 planType이 Plus·free·미확인이 아닌 Pro 계열(pro · prolite 등) 계정만 후보로 본다.
 * - 신원 강제(r3 GA6): 계정.json 최상위 워커허용계정(이름) · 워커허용메일(메일)이 모두 있어야 한다. 이름이 워커허용계정 안이고,
 *   장부 메일과 실시간 account/read 메일이 둘 다 워커허용메일 안일 때만 쓴다(고르기 · 실행 직전 확인 모두). 칸이 빠지면 아무 계정도 쓰지 않는다.
 * - 한도가 남아 있으면 주간 잔여가 1%라도 쓴다. 여럿이 열려 있으면 주간 잔여가 가장 많은 계정(같으면 5시간 사용이 적은 계정)을 고른다.
 * - 검수(tools/lib/검수눈.mjs)만 `검수: true`로 부른다. 위의 두 계정이 모두 막혔으면 그림 굽기 계정의 몫을 빌리되 주간 10%는 그림 몫으로 남긴다(2026-12-25).
 *   빌릴 때도 장부 메일과 실시간 메일이 같고 실시간 요금제가 Pro 계열이어야 한다. 장부의 요금제 글은 낡을 수 있어 보지 않는다.
 * - 본 계정(~/.codex)으로는 넘어가지 않는다. 쓸 계정이 없으면 종료 3 — 오푸스 워커(node tools/원격오푸스워커.js --로컬대체)로 이어 가고,
 *   오푸스·GPT 모든 계정이 0% 소진일 때만 네온이 남은 작업을 이어 간다.
 * - --사유는 선택 기록 옵션이다(2026-12-12 r3 원인 3분류 필수 제한 해제 · 기존 호출 하위 호환).
 *
 * 사용법:
 *   node tools/GPT워커.js [--지시문 <파일>] [--작업폴더 <경로>] [--모델 astra] [--수준 <low|medium|high|xhigh|max|ultra>]
 *                         [--허용경로 <폴더나 파일,…>] [--사유 "<선택 기록 사유>"] [--제한분 <0|1~360>] [--무응답분 <1~120>] [--기억안함] [--로컬대체 | --원격 | --로컬 --로컬사유 <사유>] [--점검]
 *   --허용경로: 폴더나 파일의 이름 전체를 적는다. 이름 앞부분이나 별표처럼 맞을 수 없는 것이 있으면 맡기기 전에 멈춘다. 새로 만들 폴더는 끝에 /를 붙인다.
 *   --제한분: 전체 벽시계 제한(0이면 무제한). 기본은 수준별(high 이하 모델 기본 · xhigh 90 · max/ultra 0).
 *   --무응답분: 출력이 이 시간 동안 없으면 끊는 무응답 감시(1~120, 끌 수 없음). 기본 high 이하 15 · xhigh 20 · max/ultra 30.
 *   --기억안함: 지시문 앞에 현장 기억 카드(tools/lib/워커기억주입.js · 180ms 상한 · 실패 시 원본)를 붙이지 않는다.
 *
 * 종료 코드:
 *   0 모두 들였다 · 1 실행/환경 오류 · 2 인자 오류 · 3 계정/한도 불가
 *   5 본 폴더와 겹쳤거나, 들이면 본 폴더에 있던 내용이 없어질 파일을 남겼다 · 4 허용 밖 파일만 패치로 남았다(둘 다 나머지 파일은 들였다)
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

// 2026-12-22 유호님 확정: 성능 1순위 양대 주전 워커(Opus 5.6 + 6.3 아스트라) 체제 — GPT워커도 백엔드·이관·테스트와
// 배정된 화면/UI 모듈 구현을 모두 지원하며, 핵심 보호 경로(`보호금지규칙`)만 차단한다.
const 보호금지규칙 = [
  { 이름: '원격 실행·슬롯 감독자', 식: /^tools\/(?:원격GPT워커\.js|일꾼서버\.js|lib\/gpt-(?:slot\.py|worker-setup\.sh))$/i },
  { 이름: 'CI 워크플로(.github/)', 식: /^\.github\//i },
  { 이름: 'Claude 전체 설정·훅·스킬·워크플로(.claude/)', 식: /^\.claude\//i },
  { 이름: 'MCP·Git 설정(.mcp.json · .gitignore · .gitattributes)', 식: /^(?:\.mcp\.json|\.git(?:ignore|attributes))$/i },
  { 이름: '저장소 규칙 문서(AGENTS/CLAUDE/GEMINI/DESIGN.md)', 식: /^(?:.+\/)?(?:AGENTS|CLAUDE|GEMINI)\.md$|^DESIGN\.md$/i },
  { 이름: '운영·계정·관문·결정 정본 문서', 식: /^docs\/(?:AI_운영원칙\.md|AI_계정과_크레딧\.md|_ops\/(?:관문_자동화\.md|결정\.md|돈장부\.json))$/i },
  { 이름: '검수·공개·올리기·워커 핵심 도구', 식: /^tools\/(?:공개\.js|검수\.mjs|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|내커밋올리기\.js|운영사본\.js|GPT워커\.js|codex계정\.js)$/i },
  { 이름: '검수·올리기·인증·키 핵심 라이브러리', 식: /^tools\/검수지시문\/|^tools\/lib\/(?:검수(?:기록|눈|돌리기|사본|채점|캡처|판정)\.mjs|핵심경로\.cjs|git-publish-core\.cjs|git-commit-core\.cjs|오픈AI키\.mjs|GPT검수모델\.js|클로드키\.js|클로드구독계정\.js|제미나이구독호출\.js)$/i },
  { 이름: '수집 서버 보호·설치 핵심', 식: /^tools\/수집서버\/(?:서버준비\.sh|설치\.mjs|lib\/(?:줄|부르기gpt)\.mjs)$/i },
  { 이름: '공용 구독 조회 모듈(desktop/src/ai-subscriptions.cjs)', 식: /^desktop\/src\/ai-subscriptions\.cjs$/i },
  { 이름: '워커·정책 관문 시험', 식: /^tests\/(?:GPT워커\.test\.js|검수\.test\.mjs)$/i },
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

/**
 * 허용 경로는 폴더나 파일의 이름 전체와만 맞는다. 맞을 수 없게 적은 것이 있으면 일을 맡기기 전에 알릴 글들을 돌려준다.
 * 이 작업 사본에 꺼내 두지 않은 파일도 있으니, 폴더에 없는 이름은 HEAD에서도 찾는다.
 */
function 허용경로함정(본뿌리, 허용경로) {
  const 글들 = [];
  for (const 적은것 of 허용경로) {
    const rel = 정규경로(적은것);
    const 금지 = 금지경로사유(rel);
    if (금지) { 글들.push(`${rel}: ${금지}. 허용 경로에 적어도 들이지 않는다`); continue; }
    if (/[*?]/.test(rel)) { 글들.push(`${rel}: 별표와 물음표는 풀지 않는다. 폴더나 파일의 이름 전체를 적는다`); continue; }
    if (적은것.endsWith('/') || fs.existsSync(path.join(본뿌리, ...rel.split('/')))) continue;
    const 부모 = rel.slice(0, rel.lastIndexOf('/') + 1);
    const 끝 = rel.slice(부모.length);
    let 이름들 = [];
    try { 이름들 = fs.readdirSync(path.join(본뿌리, 부모)); } catch { /* 꺼내 두지 않았거나 아직 없는 폴더다 */ }
    const 나무 = git실행(본뿌리, ['--no-optional-locks', 'ls-tree', '-z', '--name-only', 'HEAD', ...(부모 ? [부모] : [])]);
    if (나무.status === 0) 이름들.push(...나무.stdout.split('\0').filter(Boolean).map((p) => p.slice(부모.length)));
    if (이름들.some((x) => 비교키(x) === 비교키(끝))) continue;
    // 확장자까지 적은 이름은 새로 만들 파일일 수 있다. a.js는 a.json의 앞부분을 적은 것이 아니다.
    const 앞부분 = 비교키(path.extname(끝) ? `${끝}.` : 끝);
    const 닮은것 = [...new Set(이름들.filter((x) => 비교키(x).startsWith(앞부분)))];
    if (닮은것.length) 글들.push(`${rel}: 이 이름은 없고 이렇게 시작하는 이름만 있다(${이름줄이기(닮은것, 6).join(', ')}). 이름 전체를 적고, 새로 만들 폴더면 끝에 /를 붙인다`);
    // 만들 파일들의 앞부분만 적으면 닮은 이름이 아직 하나도 없다(2026-12-19에 버려진 여섯 파일이 그랬다).
    else if (!끝.startsWith('.') && /^(?:\.test|\.spec)?$/i.test(path.extname(끝))) 글들.push(`${rel}: 이 이름은 아직 없다. 새로 만들 파일이면 확장자까지 적고, 새로 만들 폴더면 끝에 /를 붙인다. 확장자가 없는 새 파일이면 빈 파일을 먼저 만들어 둔다`);
  }
  return 글들;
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
      // 끝의 /는 폴더라는 뜻이라 남긴다. 견주는 쪽은 저마다 떼고 본다.
      const 목록 = 값().split(',').map((x) => x.trim()).filter((x) => 정규경로(x)).map((x) => 정규경로(x) + (/[\\/]$/.test(x) ? '/' : ''));
      if (!목록.length) throw new 인자오류('--허용경로에 폴더나 파일의 이름을 준다');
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

/** 본 저장소의 .gitignore 기준으로 무시되는 경로 집합을 돌려준다(일꾼이 시험하며 만든 산출물을 들이지 않으려고 본다). */
function 본무시경로집합(본뿌리, 경로들) {
  if (!경로들.length) return new Set();
  const r = git실행(본뿌리, ['--no-optional-locks', 'check-ignore', '--stdin', '-z'], { input: `${경로들.join('\0')}\0` });
  if (r.error || (r.status !== 0 && r.status !== 1)) {
    throw new Error(`git check-ignore 실패(${r.status}): ${String(r.stderr || r.error?.message || '').trim()}`);
  }
  return new Set(String(r.stdout || '').split('\0').map(정규경로).filter(Boolean).map(비교키));
}

/**
 * 본 폴더의 허용 대상 미커밋 변경(수정·신규·삭제)을 격리 사본에 초기 오버레이한다(본 폴더는 읽기만!).
 * 커밋에 없는 내용이라, 나중에 패치의 바탕으로 쓰도록 바탕자리에도 한 벌 둔다. 덮거나 지운 파일의 비교키들을 돌려준다.
 */
function 본미커밋오버레이(본뿌리, 사본뿌리, 허용경로, 바탕자리) {
  const st = git실행(본뿌리, ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']);
  if (st.error || st.status !== 0) {
    throw new Error(`본 저장소 git status 실패: ${String(st.stderr || st.error?.message || '').trim()}`);
  }
  const 덮은것 = new Set();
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
      원자복사(path.join(본뿌리, ...rel.split('/')), 대상);
      if (바탕자리) 원자복사(대상, path.join(바탕자리, ...rel.split('/')));
    } else if (!본체.존재) {
      fs.rmSync(대상, { force: true });
    }
    덮은것.add(비교키(rel));
  }
  return 덮은것;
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
function 따뜻한사본빌리기(본뿌리, 앞HEAD, 허용경로, 추적수, 바탕자리) {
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
    const 덮은것 = 본미커밋오버레이(본뿌리, 사본뿌리, 허용경로, 바탕자리);
    const 초기사본맵 = 폴더파일해시맵(사본뿌리);
    console.error(`[GPT워커] 따뜻한 사본 슬롯 ${임대.slot} ${임대.reused ? '재사용' : '초기화'}${Number.isFinite(임대.elapsedMs) ? ` (${임대.elapsedMs}ms)` : ''}`);
    return { 사본뿌리, 워크트리임: true, 초기사본맵, 덮은것, 임대, 따뜻한사본: true };
  } catch (e) {
    try { 풀.releaseWarmWorktree(임대, { reset: true }); } catch { /* ignore */ }
    throw e;
  }
}

/** 격리 사본(따뜻한 사본 슬롯, 임시 worktree 또는 사본)을 만들고 본 폴더의 허용 미커밋 변경을 초기 반영한다. */
function 격리사본만들기(본뿌리, 앞HEAD, 허용경로, 바탕자리 = null) {
  let 추적수 = 0;
  if (앞HEAD) {
    const ls = git실행(본뿌리, ['--no-optional-locks', 'ls-files']);
    if (ls.error || ls.status !== 0) {
      throw new Error(`본 저장소 ls-files 실패: ${String(ls.stderr || ls.error?.message || '').trim()}`);
    }
    추적수 = String(ls.stdout || '').split('\n').filter(Boolean).length;
    const 따뜻 = 따뜻한사본빌리기(본뿌리, 앞HEAD, 허용경로, 추적수, 바탕자리);
    if (따뜻) return 따뜻;
  }
  const 사본뿌리 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-sb-')));
  let 워크트리임 = false;
  let 덮은것 = new Set();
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

      덮은것 = 본미커밋오버레이(본뿌리, 사본뿌리, 허용경로, 바탕자리);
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
      if (바탕자리) fs.cpSync(사본뿌리, 바탕자리, { recursive: true, verbatimSymlinks: true });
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
    return { 사본뿌리, 워크트리임, 초기사본맵, 덮은것, 임대: null, 따뜻한사본: false };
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

/**
 * 격리 사본의 실행 전/후 실제 디스크 파일맵을 대조해 바뀐 경로를 뽑는다. 커밋이 있어도 바뀐 파일은 디스크에서 그대로 보인다.
 * 갈라진곳은 앞HEAD와 사본의 지금 HEAD가 함께 지나온 마지막 커밋이다. 일꾼이 커밋만 했으면 앞HEAD 그대로고, git reset 따위로 앞HEAD가 이력에서 빠졌으면 달라진다.
 */
function 사본변경찾기(사본뿌리, 초기사본맵, 앞HEAD) {
  const 뒤HEAD응답 = git실행(사본뿌리, ['rev-parse', '--verify', 'HEAD']);
  const 뒤HEAD = 뒤HEAD응답.status === 0 ? String(뒤HEAD응답.stdout || '').trim() : null;
  const 갈라진곳 = !앞HEAD || 뒤HEAD === 앞HEAD ? 앞HEAD : String(git실행(사본뿌리, ['merge-base', 앞HEAD, 'HEAD']).stdout || '').trim();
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
  return {
    뒤HEAD,
    갈라진곳,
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

/** 맡긴 뒤로 본 폴더의 이 파일이 달라진 까닭. 그대로면 null이다. */
function 겹친까닭(본뿌리, 본기준, 초기사본맵, rel) {
  const 앞 = 실행전본해시조회(본기준, 초기사본맵, rel);
  const 지금 = 본파일상태(본뿌리, rel);
  if (지금.오류 || 앞.오류) return 지금.오류 || 앞.오류;
  if (앞.존재 === 지금.존재 && 앞.종류 === 지금.종류 && 앞.sha === 지금.sha) return null;
  if (앞.존재 && !지금.존재) return '본 폴더에 없다(그사이 지워졌거나, 이 작업 사본에 꺼내 두지 않은 파일이다)';
  return '맡긴 뒤 본 폴더에서 바뀌었다';
}

/**
 * 사본에서 바뀐 파일을 하나씩 본 폴더에 들인다. 맡긴 뒤로 본 폴더에서 달라진 파일은 건드리지 않고 까닭을 돌려준다.
 * 새 내용을 옆에 다 써 둔 다음 본 파일을 한 번 더 견주고 갈아 끼운다. 그래서 쓰는 사이 끼어든 변경도 덮지 않는다.
 */
function 허용변경반입(본뿌리, 사본뿌리, 경로들, 초기사본맵, 뒤사본맵, 본기준) {
  const { 원자교체 } = require('./원격오푸스워커.js');
  const 들임 = [];
  const 겹침 = [];
  for (const rel of 경로들) {
    const 새것 = 뒤사본맵.get(비교키(rel));
    const 대상 = path.join(본뿌리, ...rel.split('/'));
    const 임시 = `${대상}.synk-tmp-${process.pid}-${crypto.randomUUID()}`;
    const 확인 = () => {
      const 까닭 = 겹친까닭(본뿌리, 본기준, 초기사본맵, rel);
      if (까닭) throw new Error(까닭);
    };
    try {
      if (새것 && 새것.종류 !== 'file') throw new Error('심볼릭 링크나 하드링크라서 들이지 않는다');
      // 폴더를 링크로 바꾸면 그 안의 파일이 지워진 것처럼 보인다. 이런 삭제도 여기서 걸린다.
      const 사본걸림 = 안전경로검사(사본뿌리, 새것?.경로 ?? rel);
      if (사본걸림) throw new Error(사본걸림);
      확인();
      if (새것) {
        fs.mkdirSync(path.dirname(대상), { recursive: true });
        fs.copyFileSync(path.join(사본뿌리, ...새것.경로.split('/')), 임시);
        원자교체(임시, 대상, { 사전검증: 확인 });
      } else {
        fs.rmSync(대상, { force: true });
      }
      들임.push(rel);
    } catch (e) {
      fs.rmSync(임시, { force: true });
      겹침.push({ 경로: rel, 사유: e.message });
    }
  }
  return { 들임, 겹침 };
}

/** 그 커밋에 담긴 파일 내용(Buffer). 커밋에 없는 파일이면 null이다. */
function 커밋내용(뿌리, 커밋, rel) {
  const r = git실행(뿌리, ['--no-optional-locks', 'cat-file', 'blob', `${커밋}:${rel}`], { encoding: 'buffer', maxBuffer: 1 << 30 });
  if (r.error) throw r.error; // git을 띄우지 못한 것을 없는 파일로 읽으면 되돌린 파일을 놓친다
  return r.status === 0 ? r.stdout : null;
}

const 내용읽기 = (x) => (typeof x === 'string' ? fs.readFileSync(x) : x);

/** 두 내용(Buffer나 파일 자리, 없으면 null)이 같은가. 줄끝(LF와 CRLF)만 다르면 같은 것으로 본다. */
function 같은내용(a, b) {
  if (a === b || a === null || b === null) return a === b;
  return 줄끝정규화(내용읽기(a)).equals(줄끝정규화(내용읽기(b)));
}

/** 줄마다 몇 번 나오는지 센다. 글자나 숫자가 없는 줄(괄호만 든 줄)은 어디에나 있어 뺀다. */
function 줄세기(내용) {
  const 셈 = new Map();
  for (const 줄 of String(내용 === null ? '' : 줄끝정규화(내용읽기(내용))).split('\n')) {
    if (/[\p{L}\p{N}]/u.test(줄)) 셈.set(줄, (셈.get(줄) || 0) + 1);
  }
  return 셈;
}

/**
 * 받은것에만 있고 커밋본에는 없던 변경이 낸것에서 사라졌는가. 셋 다 Buffer나 파일 자리이고, 없는 파일은 null이다.
 * 일꾼이 사본에서 git stash나 git restore를 하면 파일이 커밋본으로 돌아간다. 그대로 들이면 본 폴더에 있던 다른 세션의 줄을 지운다.
 * 돌아간 뒤 더 고친 파일도 가려야 해서, 바뀌어 있던 줄이 절반도 남지 않았으면 사라진 것으로 본다. 이 저장소의 12월 커밋으로 재니
 * 되돌린 뒤 더 고친 파일 122개를 모두 잡았고, 그냥 이어 고친 코드 파일은 100개에 두 개쯤 잘못 붙잡았다.
 */
function 줄이사라졌나(커밋본, 받은것, 낸것) {
  if (같은내용(커밋본, 받은것)) return false;
  if (낸것 === null || 같은내용(커밋본, 낸것)) return true;
  // 새 파일은 뼈대만 만들어 두고 채우라고 맡기는 일이 많아 없어졌는지만 본다. 그림 같은 파일은 줄로 셀 수 없다.
  if (커밋본 === null || 내용읽기(낸것).includes(0)) return false;
  const [앞, 받음, 뒤] = [커밋본, 받은것, 낸것].map(줄세기);
  let 모두 = 0;
  let 남음 = 0;
  for (const 줄 of new Set([...앞.keys(), ...받음.keys()])) {
    const 앞수 = 앞.get(줄) || 0;
    const 바뀐수 = (받음.get(줄) || 0) - 앞수;
    모두 += Math.abs(바뀐수);
    남음 += Math.min(Math.abs(바뀐수), Math.max(0, Math.sign(바뀐수) * ((뒤.get(줄) || 0) - 앞수)));
  }
  return 남음 * 2 < 모두;
}

/**
 * 들이지 않을 파일 하나를 남기기에 넘길 꼴로 만든다. 패치는 일꾼이 받은 내용에서 시작한다.
 * 받은 줄이 사라진 파일은 커밋본에서 시작한다. 그래야 그 패치를 넣어도 본 폴더에 있던 줄이 지워지지 않는다.
 */
function 남길꼴(경로, 사유, [커밋본, 받은것, 낸것]) {
  if (!줄이사라졌나(커밋본, 받은것, 낸것)) return { 경로, 사유, 앞: 받은것, 뒤: 낸것 };
  if (낸것 === null) return { 경로, 사유: 사유 || '사본에서 없어졌다' };
  if (같은내용(커밋본, 낸것)) return { 경로, 사유: 사유 || '앞선 커밋의 내용으로 돌아가 있다' };
  return { 경로, 사유: 사유 || '맡길 때 있던 줄이 절반 넘게 사라졌다. 패치는 커밋된 내용에서 시작한다', 앞: 커밋본, 뒤: 낸것 };
}

/**
 * 파일들의 앞뒤 내용(Buffer나 파일 자리, 없으면 null)으로 패치 하나를 쓴다.
 * 맡긴 뒤 본 폴더에서 바뀐 파일에도, 고친 줄이 서로 다르면 `git apply`로 들어간다. 줄끝은 본 저장소의 설정을 따른다.
 */
function 패치쓰기(본뿌리, 파일, 항목들) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-patch-'));
  try {
    for (const 쪽 of ['a', 'b']) fs.mkdirSync(path.join(방, 쪽));
    for (const { 경로, 앞, 뒤 } of 항목들) {
      for (const [쪽, 내용] of [['a', 앞], ['b', 뒤]]) {
        if (내용 == null) continue;
        const 자리 = path.join(방, 쪽, ...경로.split('/'));
        fs.mkdirSync(path.dirname(자리), { recursive: true });
        if (Buffer.isBuffer(내용)) fs.writeFileSync(자리, 내용);
        else fs.copyFileSync(내용, 자리);
      }
    }
    const 줄끝 = git실행(본뿌리, ['config', '--get', 'core.autocrlf']).stdout.trim() || 'false';
    const r = git실행(방, ['-c', `core.autocrlf=${줄끝}`, '-c', 'core.longpaths=true', 'diff', '--no-index', '--no-renames', '--no-prefix', '--binary', `--output=${파일}`, 'a', 'b']);
    if (r.status !== 0 && r.status !== 1) throw new Error(`패치를 만들지 못했다: ${String(r.stderr || r.error?.message || '').trim()}`);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
}

const 남긴무리 = {
  겹침: { 장부칸: 'overlapped', 글: '본 폴더와 겹쳐 들이지 않은 파일' },
  되돌림: { 장부칸: 'reverted', 글: '본 폴더에 있던 내용을 지키려고 들이지 않은 파일' },
  허용밖: { 장부칸: 'outside', 글: '허용 밖이라 들이지 않은 파일' },
  미완성: { 장부칸: 'unfinished', 글: '일이 끝까지 가지 못해 들이지 않은 파일' },
};
const 이름줄이기 = (이름들, 수) => (이름들.length > 수 ? [...이름들.slice(0, 수), `외 ${이름들.length - 수}개`] : 이름들);

/** 들이지 않은 파일({ 경로, 사유, 앞, 뒤 })을 <본 폴더>/.tmp/GPT워커/<때>/에 패치로 남기고, 무엇이 어디 있는지 알리고 장부 칸에 적는다. */
function 남기기(본뿌리, 무리들, 경로) {
  const 때 = `${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}-${crypto.randomUUID().slice(0, 6)}`;
  for (const [이름, 항목들] of Object.entries(무리들)) {
    if (!항목들.length) continue;
    const { 장부칸, 글 } = 남긴무리[이름];
    경로[장부칸] = 이름줄이기(항목들.map((x) => x.경로), 20);
    console.error(`[GPT워커] ${글} ${항목들.length}개`);
    for (const 줄 of 이름줄이기(항목들.map((x) => (x.사유 ? `${x.경로}: ${x.사유}` : x.경로)), 20)) console.error(`  - ${줄}`);
    const 담을것 = 항목들.filter((x) => x.앞 != null || x.뒤 != null);
    if (!담을것.length) continue;
    if (!경로.leftover) {
      경로.leftover = require('./원격오푸스워커.js').보관자리(본뿌리, 때, 'GPT워커');
      // .tmp를 무시하지 않는 저장소에서도 커밋에 섞이지 않게 한다.
      fs.writeFileSync(path.join(경로.leftover, '.gitignore'), '*\n');
    }
    const 파일 = path.join(경로.leftover, `${이름}.patch`);
    패치쓰기(본뿌리, 파일, 담을것);
    console.error(`  만든 내용은 여기 있다. 본 폴더에서 git apply "${파일}"`);
  }
}

/** 들인 것과 남은 것을 알리고 종료 코드를 돌려준다. 겹치거나 되돌린 파일이 남으면 5, 허용 밖 파일만 남으면 4, 다 들였으면 0이다. */
function 마무리(본뿌리, 들임, 남은, 경로) {
  경로.imported = 들임.length;
  경로.end = 남은.겹침.length ? 'overlap' : 남은.되돌림.length ? 'reverted' : 남은.허용밖.length ? 'outside' : 'done';
  console.error(`[GPT워커] 들인 파일 ${들임.length}개${들임.length ? `: ${이름줄이기(들임, 8).join(', ')}` : ''}`);
  남기기(본뿌리, 남은, 경로);
  return { overlap: 5, reverted: 5, outside: 4, done: 0 }[경로.end];
}

/** 저장소에 쌓인 stash의 번호와 제목들. 사본에서 한 git stash도 본 저장소의 이 목록에 쌓인다. */
// 짧은 번호가 우연히 숫자뿐이면 git stash show가 순번으로 읽는다. 온전한 번호로 적는다.
const stash목록 = (뿌리) => String(git실행(뿌리, ['--no-optional-locks', 'stash', 'list', '--format=%H %gs']).stdout || '').split('\n').filter(Boolean);

function 기본금지안내(허용경로 = null) {
  const 줄 = [
    '[SYNK GPT 워커 작업 범위 안내]',
    '- 저장소 전체 파일 읽기와 백엔드·화면·UI·도구·테스트 안에서의 구현·리팩터링·모듈 분리가 허용된다.',
    '- 지시문에 확정 문구표가 주어지면 창작·의역·변형 없이 그대로 반영한다.',
    '- 단, 핵심 운영·검수 관문·CI 보호 파일(AGENTS.md, GEMINI.md, DESIGN.md, docs/AI_운영원칙.md, docs/AI_계정과_크레딧.md, .github/, .claude/, tools/공개.js, tools/검수.mjs, tools/검수지시문/, tools/lib/검수*.mjs, tools/GPT워커.js, tools/codex계정.js 등)은 절대 수정하거나 새로 만들지 않는다.',
    '- 별도 지시가 없으면 `git commit`이나 `git push`를 하지 않는다.',
    '- `git stash`, `git reset`, `git restore`, `git checkout`으로 파일을 되돌리지 않는다. 받은 파일에는 다른 세션이 아직 커밋하지 않은 줄이 들어 있을 수 있고, 되돌리면 그 줄도 사라진다.',
  ];
  if (Array.isArray(허용경로) && 허용경로.length) {
    줄.push(`- [병렬 모드 추가 제약] 병렬 진행 중이므로 다음 경로 접두어 안의 파일만 수정·생성한다: ${허용경로.join(', ')}`);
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

/** 그림 굽기를 먼저 맡는 계정인가. 일꾼은 쓰지 않고, 검수만 다른 계정이 모두 막혔을 때 빌린다. */
const 굽기몫남김 = 10; // 여러 세션의 검수가 몰려도 그림은 계속 구울 수 있게 남기는 주간 몫(%)
const 굽기계정인가 = (a) => a.굽기우선 === true || /^synk\.yuh(?:@|$)/i.test(String(a.메일 || '').trim());

/**
 * 장부 단계 워커 제외 사유 — 걸린 첫 사유 한 가지만 정확히 돌려주고, 쓸 수 있으면 null이다(r3 GA5).
 * 이미지 굽기 고정 계정(굽기우선), 예비 · 워커제외 표시 계정, Plus 요금제 계정, `워커허용계정` 밖 계정, 장부 메일이 없는 계정,
 * 장부 메일이 `워커허용메일` 밖인 계정(제3자 메일로 로그인된 허용 폴더 등)은 GPT 워커로 쓰지 않는다(r2 GA1 · r3 GA6).
 */
function 장부워커제외사유(a, 허용계정집합 = null, 허용메일집합 = null, { 검수 = false } = {}) {
  const 빌림 = 검수 && 굽기계정인가(a); // 빌리는 계정은 워커 허용 목록에 없다. 신원과 요금제는 실시간 값으로 본다
  if (굽기계정인가(a) && !빌림) return '이미지 굽기 고정(굽기우선) 계정이라 GPT 워커에서 제외';
  if (a.예비 === true) return '예비 계정이라 GPT 워커에서 제외';
  if (a.워커제외 === true) return '워커제외 표시 계정이라 GPT 워커에서 제외';
  if (!빌림 && String(a.요금제 || '').toLowerCase() === 'plus') return 'Plus 요금제 계정이라 GPT 워커에서 제외';
  if (!빌림 && 허용계정집합 && !허용계정집합.has(String(a.이름 || '').toLowerCase())) return '워커허용계정 목록 밖 계정이라 GPT 워커에서 제외';
  if (!a.메일 || !String(a.메일).trim()) return '장부 메일 누락(오배정 차단)';
  if (!빌림 && 허용메일집합 && !허용메일집합.has(String(a.메일).trim().toLowerCase())) return '워커허용메일 목록 밖 계정이라 GPT 워커에서 제외';
  return null;
}
const 실시간메일허용밖사유 = '실시간 로그인 메일이 워커허용메일 목록 밖(오배정 차단)';

/** 실시간 planType이 Pro 계열인가 — 명시적 허용 목록만 참이다. plus · free · unknown · 빈 값은 거부한다(r2 GA2). */
const 허용Pro요금제 = new Set(['pro', 'prolite', 'team', 'enterprise']);
function Pro계열인가(요금제) {
  return 허용Pro요금제.has(String(요금제 || '').toLowerCase());
}

/* PC가 붐비면 계정 하나가 답하는 데 1분을 넘긴다. 한 계정씩 1분만 기다리던 때에는 멀쩡한 계정을 로그인이 풀린 것으로 읽었다(12-26 저녁, 검수 열한 건) */
const 답기다림ms = 180_000, 답없음 = '제때 답하지 않음';

/**
 * 모델 키(astra)에 맞는 GPT 워커 계정을 Pro 워커 계정 풀에서 한꺼번에 점검하고 고른다.
 * 열린 계정이 여럿이면 주간 잔여가 가장 많은 계정(같으면 5시간 사용이 적은 계정)을 고른다. 검수가 빌리는 그림 굽기 계정은 잔여가 많아도 맨 뒤다.
 */
async function 계정고르기({ 묻기함수 = codex계정.묻기, 장부 = null, 검수 = false } = {}) {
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
  const 빈칸 = { 요금제: null, 주간사용: null, 잔여주간: null, 세션사용: null, 가능: false };
  const 점검목록 = await Promise.all(원장부.계정.map(async (후보) => {
    const home = 계정폴더실제자리(후보.이름);
    if (!후보.이름 || !이름꼴.test(후보.이름) || !home) {
      return { 이름: 후보.이름 || '(이름 없음)', 원래이름: 후보.이름, home: null, ...빈칸, 까닭: '계정 폴더 없음·경로 확인 실패' };
    }
    const 빌림 = 검수 && 굽기계정인가(후보);
    const 제외사유 = 장부워커제외사유(후보, 허용계정집합, 허용메일집합, { 검수 });
    if (제외사유) {
      return { 이름: 후보.이름, 원래이름: 후보.이름, home, ...빈칸, 요금제: 후보.요금제 || null, 까닭: 제외사유 };
    }
    if (비교키(home) === 본자리키) {
      return { 이름: 후보.이름, 원래이름: 후보.이름, home, ...빈칸, 까닭: '본 계정(~/.codex)과 같은 경로라 제외' };
    }
    if (후보.로그인필요) {
      return { 이름: 후보.이름, 원래이름: 후보.이름, home, ...빈칸, 까닭: '로그인 필요(장부 표시)' };
    }
    let 정보 = null, 한도 = null;
    try {
      [정보, 한도] = await 묻기함수(후보.이름, [
        { method: 'account/read', params: {} },
        { method: 'account/rateLimits/read', params: {} },
      ], 답기다림ms);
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
    let 까닭 = !한도 ? 답없음 : !실제메일 ? '로그인 필요·조회 실패' : 창손상 ? '한도 창 데이터 손상·조회 실패' : !열림 ? '한도 도달·조회 실패' : '사용 가능';
    if (가능 && 후보.메일 && 실제메일 !== String(후보.메일).toLowerCase()) {
      가능 = false;
      까닭 = '실시간 로그인 메일이 장부 기록과 다름(오배정 차단)';
    }
    /* 장부 메일과 실시간 메일이 같아도 둘 다 워커허용메일 안이어야 한다 — 허용 폴더에 제3자 메일로 로그인된 경우를 막는다(r3 GA6) */
    if (가능 && !빌림 && !허용메일집합.has(실제메일)) {
      가능 = false;
      까닭 = 실시간메일허용밖사유;
    }
    if (가능 && !Pro계열인가(요금제)) {
      가능 = false;
      까닭 = `Pro 계열 전용(현재 ${요금제 || '미확인'})`;
    }
    if (가능 && 빌림 && 잔여주간 < 굽기몫남김) {
      가능 = false;
      까닭 = '남은 몫은 그림 굽기에 남겨 둠';
    }
    return { 이름: 후보.이름, 원래이름: 후보.이름, 메일: 실제메일, home, 요금제, 주간사용, 잔여주간, 세션사용, 가능, 까닭, ...(빌림 ? { 빌림 } : {}) };
  }));
  const 열린것 = 점검목록.filter((a) => a.가능);
  열린것.sort((x, y) => (Number(Boolean(x.빌림)) - Number(Boolean(y.빌림))) || (y.잔여주간 - x.잔여주간) || ((x.세션사용 ?? 100) - (y.세션사용 ?? 100)));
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
    [정보] = await 묻기함수(항목.이름, [{ method: 'account/read', params: {} }], 답기다림ms);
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
    console.log('사용: node tools/GPT워커.js [--지시문 <파일>] [--작업폴더 <경로>] [--모델 astra] [--수준 <low|medium|high|xhigh|max|ultra>] [--허용경로 <폴더나 파일,…>] [--사유 "<선택 기록 사유>"] [--제한분 <0|1~360>] [--무응답분 <1~120>] [--기억안함] [--점검]');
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
    try { if ((!시험 || process.env.SYNK_GPT_ROUTING_LEDGER) && !옵션.점검) 원격.기록(경로, 시작, 종료, 옵션.모델); }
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
  const 함정 = 허용경로함정(본뿌리, 옵션.허용경로 || []);
  if (함정.length) {
    console.error('[GPT워커] --허용경로에 맞을 수 없는 이름이 있어 일을 맡기지 않았다');
    for (const 글 of 함정) console.error(`  - ${글}`);
    return 2;
  }
  const 진짜작업폴더 = fs.realpathSync.native(옵션.작업폴더);
  const 상대작업폴더 = 정규경로(path.relative(본뿌리, 진짜작업폴더));
  let 준비글;
  const 프롬프트 = () => 준비글 ||= (async () => {
    const 기억 = await 워커기억주입.prepareWorkerPrompt({ prompt: 원지시문, command: 'gpt-worker', files: 옵션.허용경로 || [], env: process.env,
      disable: 옵션.기억안함, force: Boolean(기억주입강제), ...(기억주입덧 || {}) });
    const 주입된지시문 = 기억.injected ? 기억.prompt : 원지시문;
    if (기억.injected) console.error(`[GPT워커] 현장 기억 카드 ${기억.cardIds.length}장 주입 (${기억.elapsedMs}ms · ${기억.cardIds.join(', ')})`);
    return `${기본금지안내(옵션.허용경로)}\n\n${주입된지시문}`;
  })();
  if (보냄 && require('./오푸스워커.js').우리저장소인가(git실행(본뿌리, ['remote', 'get-url', 'origin']).stdout)) {
    const code = await 원격.원격실행({ api: module.exports, 옵션, 선택, 점검목록, 프롬프트, 원지시문, 경로,
      확인: 후보 => 계정실행직전확인({ 선택: 후보, 묻기함수, 장부 }) });
    if (code !== null) return code;
  } else if (옵션.원격 && !require('./lib/오푸스라우팅장부.js').가드꺼짐(process.env)) return 2;
  else if (보냄) 경로.reasonCode = 'other-repo';
  경로.resolvedTarget = 'local';
  const HEAD응답 = git실행(본뿌리, ['--no-optional-locks', 'rev-parse', '--verify', 'HEAD']);
  const 앞HEAD = HEAD응답.status === 0 ? String(HEAD응답.stdout || '').trim() : null;
  const 바탕자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-base-'));
  let 사본 = null;
  let 일마침 = false;
  try {
    const 본기준 = 본초기기준찍기(본뿌리, 앞HEAD);
    사본 = 격리사본만들기(본뿌리, 앞HEAD, 옵션.허용경로, 바탕자리);
    const { 사본뿌리, 초기사본맵, 덮은것 } = 사본;
    // codex exec 전에 본 폴더와 사본의 줄끝(LF · CRLF)이 다른 깨끗한 추적 파일의 실제 본 폴더 상태를 기준에 찍는다.
    if (앞HEAD) 본초기기준보강(본뿌리, 사본뿌리, 본기준, 초기사본맵);
    const 사본안작업폴더 = path.join(사본뿌리, ...상대작업폴더.split('/'));
    const 사본작업폴더 = fs.existsSync(사본안작업폴더) ? 사본안작업폴더 : 사본뿌리;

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
    // 현장 기억 카드는 기본 금지 안내 뒤 · 원 지시문 앞에 한 번 붙인다(180ms 상한 · 어떤 실패도 원 지시문 그대로).
    const 전체프롬프트 = await 프롬프트();
    console.error(`[GPT워커] 시작(격리 사본) · 모델 ${옵션.모델}-${옵션.수준} · 계정 ${선택.이름}(주간 ${선택.주간사용 ?? '?'}%)${옵션.허용경로 ? ` · 병렬 허용 ${옵션.허용경로.join(',')}` : ' · 단독 백엔드 스마트 가드'}${옵션.사유 ? ` · 사유: ${옵션.사유}` : ''} · 제한 ${옵션.제한분 === 0 ? '무제한' : `${옵션.제한분}분`} · 무응답 ${옵션.무응답분}분`);

    const 앞stash = stash목록(본뿌리);
    const r = await codexExec호출({
      작업폴더: 사본작업폴더,
      모델: 옵션.모델,
      수준: 옵션.수준,
      home: 선택.home,
      프롬프트: 전체프롬프트,
      제한ms: 옵션.제한분 > 0 ? 옵션.제한분 * 60_000 : 0,
      무응답ms: 옵션.무응답분 * 60_000,
    });
    일마침 = true;

    const 변경 = 사본변경찾기(사본뿌리, 초기사본맵, 앞HEAD);
    const 옮김 = 변경.갈라진곳 !== 앞HEAD;
    if (옮김) {
      console.error(`[GPT워커] 일꾼이 사본을 다른 커밋(${String(변경.뒤HEAD || '없음').slice(0, 10)})으로 옮겼다. 직접 고친 것과 그 커밋의 내용이 섞여 있어 하나도 들이지 않는다`);
    } else if (변경.뒤HEAD !== 앞HEAD) {
      경로.committed = true;
      console.error('[GPT워커] 일꾼이 사본에서 git commit을 했다. 커밋은 가져오지 않고 파일만 본다');
    }
    // stash와 가지는 사본이 아니라 본 저장소에 남는다. 받은 내용이나 고친 것이 그 안에만 있을 수 있어 지우지 않고 알린다.
    const 새stash = stash목록(본뿌리).filter((x) => !앞stash.includes(x));
    if (새stash.length) console.error(`[GPT워커] 맡긴 사이 저장소에 stash가 생겼다. 맡길 때의 커밋 안 된 내용이나 일꾼이 고친 것이 들어 있을 수 있으니 git stash show -u -p <번호>로 본다: ${새stash.join(', ')}`);
    const 가지 = 사본.워크트리임 ? String(git실행(사본뿌리, ['symbolic-ref', '--short', '-q', 'HEAD']).stdout || '').trim() : '';
    if (가지) console.error(`[GPT워커] 일꾼이 사본에서 쓰던 가지가 저장소에 남아 있다: ${가지}`);

    const 무시 = 본무시경로집합(본뿌리, 변경.바뀐경로.filter((p) => !초기사본맵.has(비교키(p))));
    const 낸것 = 변경.바뀐경로.filter((p) => !무시.has(비교키(p)));
    const 부산물 = 변경.바뀐경로.filter((p) => 무시.has(비교키(p)));
    if (부산물.length) console.error(`[GPT워커] .gitignore에 걸리는 새 파일 ${부산물.length}개는 들이지 않았다: ${이름줄이기(부산물, 5).join(', ')}`);
    const 링크인가 = (rel) => 변경.뒤사본맵.get(비교키(rel))?.종류 === 'symlink';
    /** 이 파일의 커밋본, 일꾼이 받은 것, 일꾼이 낸 것 */
    const 세내용 = (rel) => {
      const 초기 = 초기사본맵.get(비교키(rel));
      const 새것 = 변경.뒤사본맵.get(비교키(rel));
      const 바탕 = path.join(바탕자리, ...rel.split('/'));
      const 커밋본 = 변경.갈라진곳 ? 커밋내용(본뿌리, 변경.갈라진곳, 초기?.경로 ?? rel) : null;
      const 받은것 = fs.existsSync(바탕) ? 바탕 : !초기 ? null : 옮김 ? 커밋내용(본뿌리, 앞HEAD, 초기.경로) : 커밋본;
      return [커밋본, 받은것, 새것 ? path.join(사본뿌리, ...새것.경로.split('/')) : null];
    };
    const 남길것 = (rel, 사유) => (링크인가(rel) ? { 경로: rel, 사유 } : 남길꼴(rel, 사유, 세내용(rel)));

    const 끝오류 = r.code !== 0 ? codex계정.코덱스오류(r).pop() : null;
    const 샌드박스사유 = 샌드박스차단사유(r, 전체프롬프트);
    let 실패 = null;
    if (r.시간초과 && r.초과종류 === '무응답') 실패 = { 코드: 1, end: 'idle', 글: `무응답 시간 초과(${옵션.무응답분}분 동안 출력 없음)` };
    else if (r.시간초과) 실패 = { 코드: 1, end: 'timeout', 글: `전체 시간 초과(${옵션.제한분}분)` };
    else if (끝오류 && codex계정.한도문구.test(끝오류)) 실패 = { 코드: 3, end: 'limit', 글: `실행 중 한도 도달(${선택.이름}). 같은 계정으로 다시 돌리지 않는다` };
    else if (r.code !== 0) 실패 = { 코드: 1, end: 'exec', 글: `codex exec 비정상 종료(원래 코드 ${r.code})${샌드박스사유 ? ` · 샌드박스 차단 감지(${샌드박스사유})` : ''}` };
    if (실패) {
      경로.end = 실패.end;
      console.error(`[GPT워커] ${실패.글}`);
      남기기(본뿌리, { 미완성: 낸것.map((p) => 남길것(p)) }, 경로);
      return 실패.코드;
    }
    if (샌드박스사유 && 낸것.length === 0) {
      경로.end = 'sandbox';
      console.error(`[GPT워커] 실행 환경 샌드박스 차단 감지(${샌드박스사유}) — workspace-write가 막혀 반입할 변경 0건으로 끝났다. 오푸스 워커(node tools/원격오푸스워커.js --로컬대체)로 이어 가고, Windows Codex 샌드박스 설정(docs/현장노트/AI_CLI.md)을 확인한다`);
      return 1;
    }

    const 밖까닭 = new Map(낸것.map((p) => [p, 경로검사([p], 옵션.허용경로)[0]?.사유]));
    // 모두 커밋되어 있던 파일은 사라질 줄이 없으니 커밋 안 된 내용이 있던 파일만 본다.
    const 사라졌나 = (p) => (!앞HEAD || 덮은것.has(비교키(p))) && !링크인가(p) && 줄이사라졌나(...세내용(p));
    const 되돌린것 = new Set(낸것.filter((p) => !밖까닭.get(p) && (옮김 || 사라졌나(p))));
    const 반입 = 허용변경반입(본뿌리, 사본뿌리, 낸것.filter((p) => !밖까닭.get(p) && !되돌린것.has(p)), 초기사본맵, 변경.뒤사본맵, 본기준);
    return 마무리(본뿌리, 반입.들임, {
      겹침: 반입.겹침.map((x) => 남길것(x.경로, x.사유)),
      되돌림: [...되돌린것].map((p) => 남길것(p)),
      허용밖: 낸것.filter((p) => 밖까닭.get(p)).map((p) => 남길것(p, 밖까닭.get(p))),
    }, 경로);
  } catch (e) {
    경로.end = 'error';
    console.error(`[GPT워커] 실행/반입 실패: ${e.message}`);
    if (일마침) {
      console.error(`  일꾼이 만든 것은 사본에 그대로 두었다(다음 워커가 이 자리를 다시 쓰면 지워지니 먼저 옮긴다): ${사본.사본뿌리}`);
      사본 = null;
    }
    return 1;
  } finally {
    if (사본) 격리사본정리(본뿌리, 사본.사본뿌리, 사본.워크트리임, 사본.임대);
    fs.rmSync(바탕자리, { recursive: true, force: true });
  }
  }
}

module.exports = {
  인자읽기, 허용경로함정, 금지경로사유, 경로검사, 폴더파일해시맵, 안전경로검사,
  격리사본만들기, 격리사본정리, 사본변경찾기, 허용변경반입, 커밋내용, 줄이사라졌나, 남길꼴, 남기기, 마무리, 계정고르기, 계정실행직전확인, 장부워커제외사유, 기본금지안내, 실행하기,
  codexExec인자, 본초기기준찍기, 본초기기준보강, 샌드박스차단사유, 윈도우샌드박스준비,
  윈도우제한ACL적용, 샌드박스세그먼트확인, whoamiSID해석, 상위경로링크검사,
  codexExec호출, 수준별기본시간,
};

if (require.main === module) {
  실행하기(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => { console.error(`[GPT워커] ${e.message}`); process.exitCode = 1; },
  );
}
