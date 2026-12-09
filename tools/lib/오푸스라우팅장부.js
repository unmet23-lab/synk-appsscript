'use strict';
/**
 * 오푸스 라우팅 장부 — 오푸스워커 실행 1회당 완료 레코드 1줄을 .tmp/opus-routing.jsonl에 남기고(5 MiB 로테이션),
 * --동기화경로 인자를 정규화한다(설계 docs/설계_PC부하분산_3축_무중단_20261209.md 3-2-1 · 3-2-2, 축 2).
 *
 * - 레코드: { ts, runId, requestedMode, resolvedTarget, reasonCode, exitCode, durationMs, model } — 비밀 · 지시문 원문 · 개인정보 없음.
 * - 쓰기 실패는 던지지 않는다(워커 종료 코드를 바꾸지 않는다).
 * - 끄기: SYNK_LOAD_GUARD=off(이 설계의 모든 새 가드 · tools/lib/ego차례.js 가드꺼짐과 같은 규칙).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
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

module.exports = { 가드꺼짐, 저장소루트, 기본장부파일, 기본장부파일경로, 장부최대, 로컬사유목록, 장부기록, 동기화경로풀기, 동기화경로안 };
