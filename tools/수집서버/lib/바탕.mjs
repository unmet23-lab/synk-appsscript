// 수집 서버 바탕 — 자리(뿌리 · 설정 · 코드), 원자 쓰기, 한국 시각, 해시.
// 설계: docs/수집서버_24시간_설계.md 6-3 · 6-5. node 내장 모듈만 쓴다(서버에 npm 꾸러미를 두지 않는다).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** tools/수집서버 — 목록 · 스키마 · 요청문 · 조건표가 여기 있다(서버에서는 /opt/synk-collect/app/tools/수집서버). */
export const 코드자리 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const 기본뿌리 = () => process.env.SYNK_COLLECT_ROOT || '/srv/synk-collect';
export const 설정파일 = () => process.env.SYNK_COLLECT_CONFIG || '/etc/synk-collect/config.json';
export const 줄들 = Object.freeze(['gpt', 'grok', 'docs', 'muse']);
export const 칸들 = Object.freeze(['contest', 'content', 'info', 'benchmark', 'lecturer']);
/** 마감이 있는 칸(2026-12-18 강사 모집 추가): 맞추기 · 거르기 · 판정이 공모전과 같은 마감 규칙을 쓴다. 공모 지도 · PC 받기 · 공모 마감 알림은 contest만 본다. */
export const 마감칸들 = Object.freeze(['contest', 'lecturer']);
export const 누가들 = Object.freeze(['gpt', 'grok', 'gemini', 'muse']);
export const 누가이름 = Object.freeze({ gpt: 'GPT', grok: '그록', gemini: 'Gemini', muse: 'Muse' });
/** 워크스페이스의 사람 판단(COLLECTED_STATUSES와 같다). */
export const 판단들 = Object.freeze(['써 볼 것', '써 봄', '보류', '안 씀']);

export const 분 = 60e3;
export const 시간 = 60 * 분;
export const 하루 = 24 * 시간;
const 한국 = 9 * 시간;

/** JSON 읽기. 없으면 기본값, 깨졌으면 던진다(부르는 쪽이 정한다). BOM은 벗긴다. */
export function 읽기JSON(file, 기본 = null) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return 기본; throw e; }
  return JSON.parse(text.replace(/^﻿/, ''));
}

/** 깨진 파일도 기본값으로 읽는다(상태 파일처럼 다시 만들 수 있는 것만). */
export function 너그럽게읽기(file, 기본) {
  try { return 읽기JSON(file, 기본) ?? 기본; } catch { return 기본; }
}

export const 무작위 = (n = 6) => crypto.randomBytes(n).toString('hex');
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

/**
 * 같은 폴더의 임시 파일에 쓰고 이름을 바꿔 통째로 갈아 끼운다. 임시 이름에 표(줄 이름 등)와 무작위를 넣는다 —
 * state/는 줄 사용자들이 함께 쓰는 sticky 폴더라 남의 임시 파일과 겹치면 덮지 못한다. mode(예: 0o640)를 주면 그 권한으로 쓴다.
 */
export function 원자쓰기(file, data, { 표 = '', mode = null } = {}) {
  const dir = path.dirname(file);
  const tmp = path.join(dir, `.${path.basename(file)}${표 ? '.' + 표 : ''}.${process.pid}.${무작위()}.tmp`);
  const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 1) + '\n';
  let fd = null, 만듦 = false;
  try {
    fd = mode == null ? fs.openSync(tmp, 'wx') : fs.openSync(tmp, 'wx', mode);
    만듦 = true;
    // mode를 주면 umask와 상관없이 그 권한으로 맞춘다(예: 줄 사용자가 읽는 state/ 파일은 0640).
    if (mode != null) fs.fchmodSync(fd, mode);
    fs.writeFileSync(fd, body);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, file);
  } catch (e) {
    if (fd !== null) try { fs.closeSync(fd); } catch { /* 이미 닫힘 */ }
    // 이 호출이 만든 임시 파일만 지운다. 이름이 겹쳐 열기부터 실패했으면(EEXIST) 그 파일은 남의 것이다(수집 서버 d 검수 GD5).
    if (만듦) try { fs.rmSync(tmp, { force: true }); } catch { /* 남아도 점 파일 */ }
    throw e;
  }
}

/**
 * 같은 이름이 없을 때만 파일을 붙인다 → true(붙임) | false(이미 있음). 같은 폴더의 점 임시 파일에 끝까지 쓰고 fsync한 뒤 최종 이름으로
 * 하드 링크하고 임시 파일을 지운다. 보이는 순간 글이 온전하고(선별이 반쯤 쓴 원문을 꼴 틀림으로 치우지 않게) 같은 이름을 덮지 않는다.
 * 최종 이름을 바로 열어 쓰지 않는다. 링크가 안 되는 곳(EPERM · ENOTSUP · EXDEV 따위)에서는 던진다 — 바꿔 끼우기나 복사로 돌아가지 않는다
 * (그 길이 덮어쓰기다). 서버 대화 받기의 복구 원문과 회차 기록이 쓴다(12-18 수집 서버 검수 b 설계 검토).
 */
export function 없을때붙이기(file, data, { 표 = '', mode = null } = {}) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}${표 ? '.' + 표 : ''}.${process.pid}.${무작위()}.tmp`);
  const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 1) + '\n';
  let fd = null, 만듦 = false;
  try {
    fd = mode == null ? fs.openSync(tmp, 'wx') : fs.openSync(tmp, 'wx', mode);
    만듦 = true;
    if (mode != null) fs.fchmodSync(fd, mode);
    fs.writeFileSync(fd, body);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    try { fs.linkSync(tmp, file); } catch (e) {
      if (e.code === 'EEXIST') return false;
      throw e;
    }
    return true;
  } finally {
    if (fd !== null) try { fs.closeSync(fd); } catch { /* 이미 닫힘 */ }
    // 이 호출이 만든 임시 파일만 지운다(원자쓰기와 같다, 수집 서버 d 검수 GD5).
    if (만듦) try { fs.rmSync(tmp, { force: true }); } catch { /* 남아도 점 파일이라 선별 · 받기가 건너뛴다 */ }
  }
}

/** 받은 편지함의 표시 파일을 고친다(systemd 경로 단위가 보고 선별을 깨운다). 남의 파일이라 시각만 바꾸지 않고 글을 쓴다.
 *  실패해도 회차를 실패로 치지 않는다 — 경로 단위가 inbox/<줄> 폴더 변화도 본다. */
export function 표시하기(뿌리, 지금 = Date.now()) {
  try { fs.writeFileSync(path.join(뿌리, 'inbox', '.ready'), new Date(지금).toISOString() + '\n'); return true; } catch { return false; }
}

/* ── 한국 시각 ─────────────────────────────────────────────── */

/** ms → 한국 시각의 낱칸. 요일은 월=1 … 일=7. */
export function 서울(ms) {
  const d = new Date(ms + 한국);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), 요일: ((d.getUTCDay() + 6) % 7) + 1 };
}
const 두 = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD'(한국 날짜) */
export function 서울날(ms) { const t = 서울(ms); return `${t.y}-${두(t.mo)}-${두(t.d)}`; }
/** 'HH:MM' */
export function 서울때(ms) { const t = 서울(ms); return `${두(t.h)}:${두(t.mi)}`; }
/** 'YYYY-MM-DDTHH:MM:SS+09:00' */
export function 서울ISO(ms) { const t = 서울(ms); return `${서울날(ms)}T${두(t.h)}:${두(t.mi)}:${두(t.s)}+09:00`; }
/** 파일 이름용 'YYYYMMDDTHHmm' */
export function 회차표(ms) { const t = 서울(ms); return `${t.y}${두(t.mo)}${두(t.d)}T${두(t.h)}${두(t.mi)}`; }
/** 한국 날짜와 'HH:MM' → ms */
export function 서울에서(날, 때 = '00:00') {
  const [y, mo, d] = 날.split('-').map(Number);
  const [h, mi] = 때.split(':').map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) - 한국;
}
export const iso = (ms) => new Date(ms).toISOString();
export const 시각ms = (value) => { const t = typeof value === 'number' ? value : Date.parse(value ?? ''); return Number.isFinite(t) ? t : null; };

/* ── 글 다듬기 ─────────────────────────────────────────────── */

const 제어 = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
/** 한 줄 글: 제어 문자 · 줄바꿈을 빈칸으로, 짝 없는 대리 문자를 지우고 max까지. 비면 null. */
export function 한줄(value, max = 300) {
  if (typeof value !== 'string') return null;
  const s = 온전히(value).replace(/[\r\n\t]+/g, ' ').replace(제어, ' ').replace(/\s+/g, ' ').trim();
  return s ? 자르기(s, max) : null;
}
/** 여러 줄 글: 제어 문자를 지우고 max까지. 비면 null. */
export function 여러줄(value, max = 600) {
  if (typeof value !== 'string') return null;
  const s = 온전히(value).replace(/\r\n?/g, '\n').replace(제어, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return s ? 자르기(s, max) : null;
}
/** 짝 없는 대리 문자를 지운다(워크스페이스가 받지 않는다). */
export function 온전히(s) { return String(s).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, ''); }
/** 글자 수로 자르되 대리 문자 짝을 가르지 않는다. */
export function 자르기(s, max) {
  if (s.length <= max) return s;
  let cut = s.slice(0, max);
  if (/[\ud800-\udbff]$/.test(cut)) cut = cut.slice(0, -1);
  return cut;
}

/** 폴더를 만든다(이미 있으면 그대로). */
export function 폴더(dir) { fs.mkdirSync(dir, { recursive: true }); return dir; }

/** 설정 읽기: 없거나 못 읽으면 빈 설정(gpt · grok · muse 줄은 기본값으로 돈다). 깨진 JSON은 던진다. */
export function 설정읽기(file = 설정파일()) {
  try {
    const v = 읽기JSON(file, {});
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) {
    if (e.code === 'EACCES' || e.code === 'EPERM') return {};
    throw e;
  }
}

/** 프로세스가 살아 있나(남의 사용자 프로세스면 EPERM이라 살아 있는 것으로 본다). */
export function 살아있나(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// 파일 잠금(12-18 수집 서버 검수 b GB8) ----------------------------------------------------------------------------------
// PC의 대화 받기(gemini-receive-done.json.lock)가 쓴다(PC는 Node 22.12 뒤의 require로 부른다). 서버의 대화 받기는 회차마다 없을 때만 붙이는
// 파일이라(아래 없을때붙이기 · 받은회차폴더) 잠금을 쓰지 않는다.
// - 잠금 파일에는 잡은 프로세스 번호와 무작위 표를 적고(「pid:표」), 풀 때는 제 표가 적힌 잠금만 지운다 — 남이 낡은 잠금으로 치우고 새로 잡은 잠금을
//   지우지 않게.
// - 낡은 잠금은 잡은 프로세스가 죽었거나(같은 기계) 낡음ms를 넘긴 잠금이다. 치우기 잠금(<잠금>.치움)을 `wx`로 잡은 한 받기만 치우고, 치우기 전에
//   본 표가 아직 그 자리에 있는지 다시 본다 — 두 받기가 같은 낡은 잠금을 보고 한쪽이 치운 뒤 새로 잡은 잠금을 다른 쪽이 지우지 않게(치우기를 한 줄로 세운다).
// - 치우기 잠금은 몇 밀리초만 쥐므로 30초(실제 시계) 넘게 남았으면 치우던 받기가 멈춘 것으로 보고 치운 뒤 다시 잡는다.
// - 잠금 파일의 표와 고친 때는 한 파일 핸들에서 함께 읽는다. 따로 읽으면 옛 파일의 고친 때와 그사이 새로 잡힌 잠금의 표가 섞여 새 잠금을
//   낡았다고 볼 수 있다(12-18 수집 서버 검수 b 둘째 회차 GA7). 치우기 잠금 안에서는 다시 읽어 표가 같고 아직 낡았을 때만 지운다.
// - 남는 틈: 낡은 잠금의 주인이 10분 넘게 살아 있다가 치우는 바로 그 순간 풀고 남이 새로 잡으면 새 잠금이 지워질 수 있다(잠금은 몇 초 일에만 쓴다).
const 쉬기 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** 잠금 파일 → { 표, pid, mtimeMs } | null(없음). 표와 고친 때는 같은 파일 핸들에서 읽는다. */
function 잠금보기(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  try {
    const st = fs.fstatSync(fd);
    const 표 = fs.readFileSync(fd, 'utf8');
    const pid = Number.parseInt(표, 10);
    return { 표, pid: Number.isInteger(pid) && pid > 0 ? pid : null, mtimeMs: st.mtimeMs };
  } finally { fs.closeSync(fd); }
}
const 낡은잠금 = (본, 낡음ms, now) => now - 본.mtimeMs > 낡음ms || (본.pid !== null && 본.pid !== process.pid && !살아있나(본.pid));
/**
 * 낡았다고 본 잠금을 치운다 → 치웠나. 치우기 잠금(<잠금>.치움)을 잡은 한 받기만, 다시 읽은 잠금의 표가 본 표와 같고 아직 낡았을 때만 지운다.
 * 시험이 직접 부른다(본 것과 지금 파일이 다를 때 지우지 않는지).
 */
export function 낡은잠금치우기(file, 본, { 낡음ms = 10 * 분, 지금 = Date.now } = {}) {
  const 치움 = file + '.치움';
  let fd = null;
  for (let 번 = 0; fd === null && 번 < 2; 번 += 1) {
    try { fd = fs.openSync(치움, 'wx', 0o640); } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let 낡음 = true;
      try { 낡음 = Date.now() - fs.statSync(치움).mtimeMs > 30000; } catch (e2) { if (e2.code !== 'ENOENT') throw e2; }
      if (!낡음) return false; // 다른 받기가 치우는 중
      fs.rmSync(치움, { force: true });
    }
  }
  if (fd === null) return false;
  fs.closeSync(fd);
  try {
    const 지금본 = 잠금보기(file);
    if (!지금본 || 지금본.표 !== 본.표 || !낡은잠금(지금본, 낡음ms, 지금())) return false;
    fs.rmSync(file, { force: true });
    return true;
  } finally { fs.rmSync(치움, { force: true }); }
}
/**
 * 잠금을 잡는다 → 표(풀 때 넘긴다) | null(기다림ms 안에 못 잡음). 지금은 시험이 낡음을 재려고 갈아 끼우는 시계다.
 */
export function 잠그기(file, { 기다림ms = 0, 낡음ms = 10 * 분, mode = 0o640, 지금 = Date.now } = {}) {
  const 표 = `${process.pid}:${무작위(8)}`;
  const 끝 = Date.now() + 기다림ms;
  for (;;) {
    try {
      const fd = fs.openSync(file, 'wx', mode);
      try { fs.writeSync(fd, 표); } finally { fs.closeSync(fd); }
      return 표;
    } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const 본 = 잠금보기(file);
    if (!본) continue; // 그사이 풀렸다
    if (낡은잠금(본, 낡음ms, 지금()) && 낡은잠금치우기(file, 본, { 낡음ms, 지금 })) continue;
    if (Date.now() >= 끝) return null;
    쉬기(Math.min(200, Math.max(1, 끝 - Date.now())));
  }
}
/** 제 표가 적힌 잠금만 푼다 → 풀었나. 남의 표가 적혔거나 없으면 그대로 둔다. */
export function 잠금풀기(file, 표) {
  const 본 = 잠금보기(file);
  if (!본 || 본.표 !== 표) return false;
  fs.rmSync(file, { force: true });
  return true;
}

// PC 대화 받기(Gemini 웹 예약 태스크) ------------------------------------------------------------------------------------
/** 칸마다 대화를 여는 창(회차 뒤 [처음, 끝] ms). PC 대화복구.cjs와 수집 소식 문서가 함께 쓴다(12-18 수집 서버 검수 b GB10). */
export const 대화받기창 = Object.freeze({ content: [45 * 분, 6 * 시간], info: [45 * 분, 6 * 시간], lecturer: [45 * 분, 70 * 시간] });
/** PC 대화 받기가 받는 일인가: 문서 줄의 Gemini 예약 태스크이고 서버가 부르지 않는다(runner 없음). */
export const 대화받기일 = (job) => job?.lane === 'docs' && job.who === 'gemini' && !job.runner && Object.hasOwn(대화받기창, job.section);
/** 서버가 받는 회차의 기한(날): 회차 날짜(서울)가 오늘에서 이만큼 앞보다 이르면 받지 않는다(stale). */
export const 대화받기기한일 = 3;
/**
 * 서버의 회차 기록을 두는 날. 이름의 회차 날짜가 이보다 오래된 기록은 받기를 끝낸 뒤 지운다. 받기 기한(사흘)과 소식 문서가 회차를 펼치는 창
 * (대화받기창의 끝, 70시간)보다 길어야 지운 기록의 회차가 다시 받아지거나 「늦음」으로 바뀌지 않는다(시험이 묶는다).
 */
export const 받은회차보관일 = 7;
/** 서버가 받은 회차의 기록 폴더. 회차마다 파일 하나(받는 사용자만 쓰고 올리기는 묶음으로 읽는다, 서버준비.sh 폴더 선언). */
export const 받은회차폴더 = (뿌리) => path.join(뿌리, 'state', 'recovered');
/** 회차 기록 파일 이름: <일>@<YYYY-MM-DD>T<HH>-<MM>.json(PC가 보내는 이름과 같다). 때는 HH:MM. */
export const 받은회차이름 = (id, 날, 때) => `${id}@${날}T${String(때).replace(':', '-')}.json`;
/**
 * 서버가 받은 회차 기록 하나(state/recovered/<일>@<날짜>T<시>-<분>.json의 글) → { at, status } | null. 기록은 { at, status: ok · empty }뿐이다.
 * 객체가 아니거나 결과가 없거나 failed 같은 값, 때를 읽지 못하는 값은 받은 회차가 아니다(12-18 GA8 · GB12, 수집 서버 검수 b 둘째 회차 GA4).
 */
export function 받은기록(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || (v.status !== 'ok' && v.status !== 'empty')) return null;
  if (typeof v.at !== 'string' || !Number.isFinite(Date.parse(v.at))) return null;
  return { at: new Date(Date.parse(v.at)).toISOString(), status: v.status };
}
