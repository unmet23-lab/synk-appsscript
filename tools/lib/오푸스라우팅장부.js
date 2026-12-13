'use strict';
/**
 * 오푸스 라우팅 장부 — 오푸스워커 실행 1회당 완료 레코드 1줄을 .tmp/opus-routing.jsonl에 남기고(5 MiB 로테이션),
 * --동기화경로 인자를 정규화한다(설계 docs/설계_PC부하분산_3축_무중단_20261209.md 3-2-1 · 3-2-2, 축 2).
 *
 * - 레코드: { ts, runId, requestedMode, resolvedTarget, reasonCode, exitCode, durationMs, model, source? } — 비밀 · 지시문 원문 · 개인정보 없음.
 *   source는 출처태그()가 만든 작업 폴더 이름표(워크트리 이름 등)다 — 홈 폴더 · 드라이브 뿌리면 'home' · 'root'로 바꿔 계정명을 남기지 않는다.
 * - 쓰기 실패는 던지지 않는다(워커 종료 코드를 바꾸지 않는다).
 * - 끄기: SYNK_LOAD_GUARD=off(이 설계의 모든 새 가드 · tools/lib/ego차례.js 가드꺼짐과 같은 규칙).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { 가드꺼짐 } = require('./ego차례.js');

const 저장소루트 = path.resolve(__dirname, '..', '..');
const 장부최대 = 5 * 1024 * 1024;
const 로컬사유목록 = Object.freeze(['scheduler', 'secrets', 'windows-only', 'media-bake', 'resume', 'fallback', 'env-local', 'auto-precheck', 'test']);

/**
 * PC 공용 오푸스 라우팅 장부 경로 — 공용 작업본 · 운영 사본 · 워크트리가 모두 같은 장부를 써 아침점검이 누락 없이 집계한다.
 * 우선순위: SYNK_OPUS_ROUTING_LEDGER > Windows %LOCALAPPDATA%\synk\opus-routing.jsonl > 비-Windows ${XDG_STATE_HOME:-~/.local/state}/synk/opus-routing.jsonl.
 */
function 기본장부파일경로(env = process.env, { platform = process.platform, home = os.homedir() } = {}) {
  const 지정 = String(env?.SYNK_OPUS_ROUTING_LEDGER || '').trim();
  if (지정) return path.resolve(지정);
  const 바탕 = platform === 'win32'
    ? (env?.LOCALAPPDATA || path.join(home, 'AppData', 'Local'))
    : (env?.XDG_STATE_HOME || path.join(home, '.local', 'state'));
  return path.join(바탕, 'synk', 'opus-routing.jsonl');
}
const 기본장부파일 = 기본장부파일경로();

/**
 * 장부에 한 줄 덧붙인다 — 파일이 5 MiB 이상이면 <파일>.1로 옮긴(덮어쓴) 뒤 새 파일에 쓴다. 실패하면 false(던지지 않는다).
 * 크기 확인 · 옮기기 · 덧붙이기는 <파일>.lock.sqlite OS 잠금(최대 2초) 안에서 함께 끝낸다(GA4) — 두 워커가 동시에 넘기며 .1을 덮어쓰는 손실을 막는다.
 * 잠금이 바쁘거나 못 잡으면 옮기기만 건너뛰고 덧붙이기는 한다(워커를 막지 않고, 다음 기록이 옮긴다).
 */
function 장부기록(파일, 레코드, { 최대 = 장부최대, 기다림ms = 2000 } = {}) {
  try {
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    const 줄 = `${JSON.stringify(레코드)}\n`;
    let 잠금 = null;
    try { 잠금 = require('./OS잠금.js').OS잠금(`${파일}.lock.sqlite`, { 기다림ms }); } catch { 잠금 = null; }
    const 잡음 = Boolean(잠금 && !잠금.busy);
    try {
      if (잡음) {
        let 크기 = 0;
        try { 크기 = fs.statSync(파일).size; } catch { /* 없음 */ }
        if (크기 >= 최대) fs.renameSync(파일, `${파일}.1`);
      }
      fs.appendFileSync(파일, 줄, { encoding: 'utf8', mode: 0o600 });
    } finally { if (잡음) 잠금.풀기(); }
    return true;
  } catch { return false; }
}

/**
 * --동기화경로 값(쉼표로 여럿 가능)을 저장소 안 상대 경로 배열로 바꾼다 — 앞뒤 `/` · 빈 조각 · `.` 칸 무시.
 * Windows만 `\` → `/`로 바꾼다(GA10) — Windows NTFS와 리눅스 모두 NFC · NFD를 별개 파일로 구별하므로 유니코드 정규화는 합치지 않는다(GA8 · A6).
 * 절대 경로(/x · C:x · \\x)나 `..` 칸이 있으면 던지고, 유효한 경로가 하나도 없어도 던진다(GA9, 호출하는 쪽이 인자오류 종료 2로 바꾼다).
 */
function 동기화경로풀기(값, { platform = process.platform } = {}) {
  const 윈도 = platform === 'win32';
  const 결과 = [];
  for (const 조각 of String(값 ?? '').split(',')) {
    const 원 = 조각.trim();
    if (!원) continue;
    const s = 윈도 ? 원.replace(/\\/g, '/') : 원;
    if (s.startsWith('/') || /^[A-Za-z]:/.test(s) || /^\\\\/.test(원) || path.isAbsolute(원)) throw new Error(`--동기화경로는 저장소 안 상대 경로여야 한다(절대 경로 불가): ${원}`);
    const 칸 = s.split('/').filter(x => x && x !== '.');
    if (칸.includes('..')) throw new Error(`--동기화경로에 ..을 쓸 수 없다: ${원}`);
    if (칸.length) 결과.push(칸.join('/'));
  }
  if (결과.length === 0) throw new Error('--동기화경로에 유효한 경로가 없다');
  return 결과;
}

/**
 * 경로 p가 동기화경로 목록 안(같거나 하위)인가 — 목록이 비었으면 언제나 참.
 * Windows는 `\` → `/` · 대소문자 무시만 접고 NFC/NFD는 구별하며(GA8 · A6), 그 밖(linux 등)은 앞뒤 `/`만 정리해 코드포인트 그대로 비교한다(GA10).
 */
function 동기화경로안(p, 목록, { platform = process.platform } = {}) {
  if (!Array.isArray(목록) || !목록.length) return true;
  const 윈도 = platform === 'win32';
  const 접기 = s => {
    if (!윈도) return String(s).replace(/^\/+|\/+$/g, '');
    const t = String(s).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    // 1:N 소문자 분해(예: 터키어 İ U+0130 → i+U+0307)는 Windows NTFS 대소문자 비교와 달라 별개 NFD 경로와 섞이므로 1:1 매핑만 소문자화한다(r3 GA9).
    let out = '';
    for (const ch of t) {
      const lo = ch.toLowerCase();
      out += lo.length === 1 ? lo : ch;
    }
    return out;
  };
  const q = 접기(p);
  return 목록.some(x => { const pre = 접기(x); return q === pre || q.startsWith(`${pre}/`); });
}

// 허용 출처 화이트리스트(r4 GA5): 임의 폴더 이름 대신 고정 표지 · 불투명 경로 해시(dir-<8hex>)만 장부 · 텔레그램에 남긴다.
const 허용출처표지 = new Set(['home', 'root', 'user-dir', 'SYNK-appsscript']);
const 불투명출처꼴 = /^dir-[0-9a-f]{8}$/;

/**
 * 장부 출처 이름표 정제(쓰기 · 아침점검 읽기 공통, GA5 · r2 GA10 · r3 GA1/GA5 · r4 GA5) —
 * 화이트리스트(home · root · user-dir · SYNK-appsscript · dir-<8hex>)만 그대로 통과시키고,
 * 과거 장부에 남은 임의 폴더명 · 계정명 · 이메일 · 다국어 도메인 변형(예: alice_example.__)은 모두 'user-dir'로 가린다.
 */
function 출처안전정제(이름) {
  if (이름 == null) return null;
  const 원 = String(이름).trim();
  if (!원) return null;
  if (허용출처표지.has(원) || 불투명출처꼴.test(원)) return 원;
  return 'user-dir';
}

/**
 * 장부 레코드의 source(출처) 불투명 식별자 —
 * 실제 홈('home') · 드라이브 뿌리('root') · 공용 저장소('SYNK-appsscript')만 고정 표지로 쓰고,
 * 나머지 모든 작업 폴더는 정규화 경로의 SHA-256 앞 8자리(`dir-<8hex>`)로 기록해 폴더명 · 계정명 · 이메일 · 도메인 유출을 구조적으로 차단한다(r4 GA5).
 */
function 출처태그({ 작업폴더, home = os.homedir(), platform = process.platform } = {}) {
  if (작업폴더 == null || !String(작업폴더).trim()) return null;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const abs = P.resolve(String(작업폴더));
  const base = P.basename(abs);
  const 홈 = home ? P.resolve(String(home)) : '';
  const 같은홈 = Boolean(홈 && (platform === 'win32' ? abs.toLowerCase() === 홈.toLowerCase() : abs === 홈));
  const 뿌리 = !base || abs === P.parse(abs).root || (platform === 'win32' && /^[A-Za-z]:[\\/]?$/.test(base));
  if (같은홈) return 'home';
  if (뿌리) return 'root';
  if (base === 'SYNK-appsscript') return 'SYNK-appsscript';
  // r5 GA4: 역슬래시(\) 구분자 정규화는 Windows에만 적용해 Linux의 역슬래시 포함 폴더명과 하위 경로가 충돌하지 않게 한다.
  const norm = platform === 'win32' ? abs.toLowerCase().replace(/\\/g, '/') : abs;
  const hash = crypto.createHash('sha256').update(`synk-opus-source-v1:${norm}`).digest('hex').slice(0, 8);
  return `dir-${hash}`;
}

// 예외 원문에는 사용자 경로와 SSH 메시지가 섞인다. 장부에 넣는 값은 아래 상수뿐이다.
function 대체원인(e) {
  const msg = String(e?.message || e || '');
  if (e?.임대시간초과 || /구독 계정을 모두|빌리지 못했다|계정 임대 대기/.test(msg)) return 'account_lease_timeout';
  if (/다른 코딩 작업이 아직|작업 잠금.*대기 예산 초과/.test(msg)) return 'slot_busy_timeout';
  if (/100 MiB/.test(msg)) return 'dirty_over_100mb';
  if (/10 MiB/.test(msg)) return 'file_over_10mb';
  if (/HEAD가 바뀌/.test(msg)) return 'head_changed';
  if (/ssh|종료 255|ETIMEDOUT|ECONN|서버가 꺼져|서버를 켜지 못|연결.*끊/i.test(msg)) return 'ssh_error';
  return 'precheck_fail';
}

// 미추적 미디어에 한정한다. 파일이나 상위 폴더를 지목했거나 자료 자체를 다루는 작업이면 생략하지 않는다.
function 별도산출물(p, 표, 글, 범위, env = process.env) {
  if (!글 || 범위?.length || 가드꺼짐(env) || 표.length !== 1 || 표[0] !== '??') return false;
  if (!/^(?:docs\/(?:마케팅|디자인)|experiences\/namsan-unreal-art)\//i.test(p)) return false;
  if (!/\.(?:uasset|umap|wav|m4a|mp3|mp4|mov|webm|png|jpe?g|webp|blend|psd)$/i.test(p)) return false;
  const q = 글.normalize('NFC').toLowerCase();
  if (!/(?:코드|백엔드|문서|분석|테스트|시험|\.m?js\b|\.py\b|\.md\b)/i.test(q)
    || /영상|미디어|이미지|사진|언리얼|렌더|그림|광고|음성|음원|오디오|에셋|asset|unreal|전체 변경|미커밋|미추적/.test(q)) return false;
  return !p.normalize('NFC').toLowerCase().split('/').some(part => part && q.includes(part));
}

module.exports = { 대체원인, 별도산출물, 출처태그, 출처안전정제, 가드꺼짐, 저장소루트, 기본장부파일, 기본장부파일경로, 장부최대, 로컬사유목록, 장부기록, 동기화경로풀기, 동기화경로안 };
