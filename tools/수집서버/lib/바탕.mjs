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
export const 칸들 = Object.freeze(['contest', 'content', 'info', 'benchmark']);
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
  let fd = null;
  try {
    fd = mode == null ? fs.openSync(tmp, 'wx') : fs.openSync(tmp, 'wx', mode);
    // mode를 주면 umask와 상관없이 그 권한으로 맞춘다(예: 줄 사용자가 읽는 state/ 파일은 0640).
    if (mode != null) fs.fchmodSync(fd, mode);
    fs.writeFileSync(fd, body);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, file);
  } catch (e) {
    if (fd !== null) try { fs.closeSync(fd); } catch { /* 이미 닫힘 */ }
    try { fs.rmSync(tmp, { force: true }); } catch { /* 남아도 점 파일 */ }
    throw e;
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
