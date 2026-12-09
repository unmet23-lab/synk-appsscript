#!/usr/bin/env node
// 프리미엄 커버 자동화(2026-12-07, 2차 영상 퀄리티 패키지) — 1080×1920 cover916 표지를 무인으로 만든다.
//
//   node tools/프리미엄커버.mjs --프리셋 pulse|rivet|noctin|handwriting|pulse-ad|opalin --제목 <글> [--부제 <글>] [--배지 <글>] [--배경 <이미지>]
//                               --출력 <cover.png|cover.jpg|cover.webp|cover.svg> [--어도비JSX <경로.jsx>] [--json]  (구 opalin 하위 호환)
//
// 기본 경로(GUI 팝업 0, Windows · Linux 공용): 안전선(상 150px · 하 320px · 좌우 70px) 안에 모든 글자를 두는 벡터 SVG를 만든다
//   (SUIT · InterTight · DMMono 브랜드 서체, 광학 비네팅, 상하 그라데이션 스크림, 에디토리얼 프레임, 배경 data-URI, XML 완전 이스케이프).
//   출력이 .png/.jpg/.webp면 쓸 수 있는 렌더러(크롬 headless → ffmpeg)로 1080×1920 래스터화한다(시험은 renderImpl 주입).
// --어도비JSX: Photoshop 2027 / Illustrator 2027에서 사람이 직접 열어 레이어 · 글자 · 색보정을 손볼 정본 ExtendScript를 쓴다
//   (tools/vfx/커버_조립.jsx 템플릿). 설치 감지는 파일 존재만 보고 프로그램을 띄우지 않는다.
// 출력 · 로그 · JSON에는 개인 절대 경로를 남기지 않는다(scrubPaths · 파일 이름만).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scrubPaths } from './vfx/마감레일.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
export const JSX_TEMPLATE = path.join(HERE, 'vfx', '커버_조립.jsx');
export const W = 1080;
export const H = 1920;
export const SAFE = Object.freeze({ top: 150, bottom: 320, side: 70 });
export const RASTER = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export const DEFAULT_PRESET = 'pulse';
export const PRESETS = Object.freeze({
  pulse: { label: 'PULSE', wordmark: 'SYNK LAB × PULSE', bgTop: '#0a0a0a', bgBottom: '#1c1c20', accent: '#e5e7eb', text: '#ffffff', sub: '#d4d4d8', badgeText: '#0a0a0a', scrim: '#050506', vignette: 0.58 },
  rivet: { label: 'RIVET', wordmark: 'SYNK LAB × RIVET', bgTop: '#0b0b0c', bgBottom: '#23131d', accent: '#f472b6', text: '#ffffff', sub: '#f5d0e6', badgeText: '#0b0b0c', scrim: '#050507', vignette: 0.58 },
  noctin: { label: 'NOCTIN', wordmark: 'SYNK LAB × NOCTIN', bgTop: '#090b10', bgBottom: '#131d33', accent: '#7dd3fc', text: '#ffffff', sub: '#cfe8ff', badgeText: '#090b10', scrim: '#05060a', vignette: 0.58 },
  opalin: { label: 'OPALIN', wordmark: 'SYNK LAB × OPALIN', bgTop: '#1a1024', bgBottom: '#3b1f4f', accent: '#f4c8ff', text: '#fff7fb', sub: '#e9d5f5', badgeText: '#1a1024', scrim: '#0b0510', vignette: 0.55, deprecated: true },
  handwriting: { label: 'HANDWRITING', wordmark: 'SYNK LAB', bgTop: '#f6f1e7', bgBottom: '#e6d9c2', accent: '#c2410c', text: '#1c1a17', sub: '#44403c', badgeText: '#fff7ed', scrim: '#fffaf0', vignette: 0.28 },
  'pulse-ad': { label: 'PULSE AD', wordmark: 'PULSE', bgTop: '#0b0f1a', bgBottom: '#101c3a', accent: '#3d7bff', text: '#ffffff', sub: '#c7d2fe', badgeText: '#ffffff', scrim: '#05070d', vignette: 0.6 },
});
const FONTS = Object.freeze({
  title: { family: "'SUIT', 'SUIT Variable', 'Noto Sans KR', 'Noto Sans', sans-serif", weight: 800, ps: 'SUIT-ExtraBold' },
  sub: { family: "'Inter Tight', 'SUIT', 'Noto Sans KR', sans-serif", weight: 500, ps: 'InterTight-Medium' },
  mono: { family: "'DM Mono', 'DMMono', ui-monospace, monospace", weight: 500, ps: 'DMMono-Medium' },
});
const FONT_FILES = [
  ['SUIT', 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2', '100 900'],
  ['Inter Tight', 'docs/브랜드_폰트/InterTight/InterTight-Medium.ttf', '500'],
  ['DM Mono', 'docs/브랜드_폰트/DM_Mono/DMMono-Medium.ttf', '500'],
];

export class CoverError extends Error {
  constructor(message, exitCode = 1) { super(message); this.exitCode = exitCode; }
}

/** XML 텍스트 · 속성 완전 이스케이프(& < > " ' 와 XML 1.0 금지 제어 문자 제거) */
export function xmlEscape(s) {
  return String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// 글자 폭 어림(em) — 보수적으로(넓게) 잡는다(12-07 GC18 · CC14 · GC27: 실제 서체보다 좁게 재면 안전선을 넘는다)
//   한글 · 한자 · 가나 1.02, 넓은 글리프(W M Ш Щ Ж Ю Ф Ы Д) 0.88, 대문자 · 숫자 0.74, 소문자 0.62
export function charEm(ch) {
  const c = ch.codePointAt(0);
  if (/\s/.test(ch)) return 0.28;
  if ((c >= 0xac00 && c <= 0xd7a3) || (c >= 0x3040 && c <= 0x30ff) || (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x1100 && c <= 0x11ff) || (c >= 0x3130 && c <= 0x318f)) return 1.02;
  if (c >= 0x1f300) return 1.1;
  if (/[WMШЩЖЮФЫДmwшщжюфыд]/.test(ch)) return 0.88;
  if (/[A-ZА-ЯЁӨҮ0-9]/.test(ch)) return 0.74;
  if (/[.,:;!?'"·|]/.test(ch)) return 0.32;
  return 0.62;
}
// 12-07 GD36: 고정폭(DM Mono)은 빈칸 · 기호도 한 칸(0.62em) — 비례 폭으로 좁게 재면 배지 · 워드마크가 넘친다
export function measure(text, fontSize, tracking = 0, { mono = false } = {}) {
  let em = 0;
  for (const ch of String(text)) em += (mono ? Math.max(charEm(ch), 0.62) : charEm(ch)) + tracking;
  return em * fontSize;
}
/** 12-07 GD37: 프리셋 이름은 자기 키만(constructor · __proto__ 같은 프로토타입 키를 막는다) */
export function presetOf(preset) {
  return typeof preset === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, preset) ? PRESETS[preset] : null;
}

/** 폭 maxW 안으로 줄바꿈(빈칸 우선, 긴 낱말은 글자 단위). 사용자 줄바꿈(\n)은 지킨다 */
export function wrapText(text, fontSize, maxW, tracking = 0) {
  const out = [];
  for (const para of String(text ?? '').split(/\r?\n/)) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    let line = '';
    const push = () => { if (line) out.push(line); line = ''; };
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w;
      if (measure(cand, fontSize, tracking) <= maxW) { line = cand; continue; }
      push();
      if (measure(w, fontSize, tracking) <= maxW) { line = w; continue; }
      for (const ch of w) {
        if (measure(line + ch, fontSize, tracking) > maxW && line) push();
        line += ch;
      }
    }
    push();
  }
  return out;
}

/** 글자 상자 배치 — 제목 · 부제 · 배지 · 워드마크. 제목은 4줄 안에 들도록 글자 크기를 104 → 64px로 줄인다 */
export function layoutCover({ preset = DEFAULT_PRESET, 제목, 부제 = '', 배지 = '' } = {}) {
  const P = presetOf(preset);
  if (!P) throw new CoverError(`모르는 프리셋: ${preset}(${Object.keys(PRESETS).join(' · ')})`, 2);
  if (!String(제목 ?? '').trim()) throw new CoverError('--제목이 비었습니다.', 2);
  const left = SAFE.side + 40;
  const maxW = W - SAFE.side - 40 - left;
  const boxes = [];
  // 워드마크(위 오른쪽) · 배지(위 왼쪽)
  const wmSize = 28;
  const wmW = Math.min(maxW, measure(P.wordmark, wmSize, 0.12, { mono: true }));
  boxes.push({ role: 'wordmark', lines: [P.wordmark], font: 'mono', fontSize: wmSize, lineHeight: wmSize * 1.2, x: W - SAFE.side - 40 - wmW, y: SAFE.top + 40, w: wmW, h: wmSize * 1.2, anchor: 'end', color: P.text, tracking: 0.12 });
  if (String(배지).trim()) {
    const bSize = 30;
    const label = String(배지).trim().toUpperCase();
    const bw = measure(label, bSize, 0.08, { mono: true }) + 44;
    boxes.push({ role: 'badge', lines: [label], font: 'mono', fontSize: bSize, lineHeight: bSize * 1.2, x: left, y: SAFE.top + 100, w: bw, h: bSize + 28, pad: 22, anchor: 'start', color: P.badgeText, tracking: 0.08, pill: true });
  }
  // 제목 — 아래 덩어리(부제 위)
  let fontSize = 104, lines = [];
  for (; fontSize >= 64; fontSize -= 4) { lines = wrapText(제목, fontSize, maxW, -0.02); if (lines.length <= 4) break; }
  if (fontSize < 64) fontSize = 64;
  const lh = Math.round(fontSize * 1.12);
  const subSize = 44;
  // 12-07 GC24 · CC11: 조용히 3줄로 자르지 않는다 — 4줄 이상이면 안전선검사(maxLines 3)가 멈춘다
  const subLines = String(부제).trim() ? wrapText(부제, subSize, maxW) : [];
  const subLh = Math.round(subSize * 1.35);
  const bottomLimit = H - SAFE.bottom - 40;
  const subH = subLines.length * subLh;
  const subTop = bottomLimit - subH;
  const titleH = lines.length * lh;
  const titleTop = (subLines.length ? subTop - 36 : bottomLimit) - titleH;
  boxes.push({ role: 'title', lines, font: 'title', fontSize, lineHeight: lh, x: left, y: titleTop, w: Math.max(...lines.map((l) => measure(l, fontSize, -0.02)), 0), h: titleH, maxLines: 4, anchor: 'start', color: P.text, tracking: -0.02 });
  if (subLines.length) boxes.push({ role: 'subtitle', lines: subLines, font: 'sub', fontSize: subSize, lineHeight: subLh, x: left, y: subTop, w: Math.max(...subLines.map((l) => measure(l, subSize))), h: subH, maxLines: 3, anchor: 'start', color: P.sub, tracking: 0 });
  // 악센트 선(제목 위)
  return { preset, palette: P, boxes, accentRule: { x: left, y: titleTop - 34, w: 120 } };
}

/** 모든 글자 상자가 cover916 안전선 안인가 → { ok, 위반: [{ role, 넘침 }] } */
export function 안전선검사(layoutOrBoxes, safe = SAFE) {
  const boxes = Array.isArray(layoutOrBoxes) ? layoutOrBoxes : (layoutOrBoxes && layoutOrBoxes.boxes) || [];
  const 위반 = [];
  for (const b of boxes) {
    const 넘침 = [];
    if (b.x < safe.side) 넘침.push(`왼쪽 ${Math.round(safe.side - b.x)}px`);
    if (b.x + b.w > W - safe.side) 넘침.push(`오른쪽 ${Math.round(b.x + b.w - (W - safe.side))}px`);
    if (b.y < safe.top) 넘침.push(`위 ${Math.round(safe.top - b.y)}px`);
    if (b.y + b.h > H - safe.bottom) 넘침.push(`아래 ${Math.round(b.y + b.h - (H - safe.bottom))}px`);
    if (Number.isFinite(b.maxLines) && b.lines && b.lines.length > b.maxLines) 넘침.push(`${b.lines.length}줄(${b.maxLines}줄까지)`);
    if (넘침.length) 위반.push({ role: b.role, 넘침 });
  }
  // 글자 상자끼리 겹치면(긴 제목이 배지 · 워드마크를 덮음) 위반
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const p = boxes[i], q = boxes[j];
      if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) 위반.push({ role: `${p.role}+${q.role}`, 넘침: ['겹침'] });
    }
  }
  return { ok: 위반.length === 0, 위반 };
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif' };
const MAX_EMBED = 20 * 1024 * 1024;

/** EXIF(APP1 몸통) 안 IFD0의 Orientation(0x0112) 값 — 없거나 읽지 못하면 null */
export function exifOrientation(body) {
  try {
    if (!Buffer.isBuffer(body) || body.length < 14 || body.toString('latin1', 0, 6) !== 'Exif\0\0') return null;
    const t = body.subarray(6);
    const order = t.toString('latin1', 0, 2);
    if (order !== 'II' && order !== 'MM') return null;
    const le = order === 'II';
    const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
    const u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    if (u16(2) !== 42) return null;
    const ifd = u32(4);
    if (ifd + 2 > t.length) return null;
    const n = u16(ifd);
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12;
      if (e + 12 > t.length) return null;
      if (u16(e) === 0x0112) return u16(e + 8);
    }
    return null;
  } catch { return null; }
}

/** JPEG 메타데이터 걷기(12-07 GC17 · GD26 · GD27 · GD28 · CD5)
 *  - APP1(EXIF · XMP) · APP13(IPTC) · COM만 뺀다. APP0(JFIF) · APP2(ICC 색 프로필) · APP14(Adobe 색 변환) · 표 · 화면 자료는 그대로 둔다.
 *  - EOI(FF D9)까지만 옮긴다 — EOI 뒤 모션포토 · 덧붙은 영상 같은 꼬리 자료는 버린다.
 *  - 구조가 깨졌으면(시작 FF D8 없음 · 조각 길이 넘침 · EOI 없음) 원본을 돌려주지 않고 CoverError로 멈춘다(fail-closed).
 *  - info 객체를 주면 info.exifOrientation(값) · info.exifOrientationRotated(2~8이면 true)를 적는다 — 걷은 뒤에는 회전 정보가 사라지므로 알린다. */
export function stripJpegMetadata(buf, info = null) {
  const 깨짐 = (why) => new CoverError(`JPEG 구조가 깨져 메타데이터를 안전하게 걷을 수 없습니다(${why}) — 그림을 다시 저장해 주세요.`, 2);
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw 깨짐('SOI 없음');
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 2 <= buf.length) {
    if (buf[i] !== 0xff) throw 깨짐('표지 자리 어긋남');
    const m = buf[i + 1];
    if (m === 0xff) { i++; continue; } // 채움 바이트
    if (m === 0xd9) {
      out.push(buf.subarray(i, i + 2));
      if (info) info.trailingBytes = buf.length - (i + 2);
      return Buffer.concat(out);
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { out.push(buf.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > buf.length) throw 깨짐('조각 머리 잘림');
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) throw 깨짐('조각 길이 넘침');
    const seg = buf.subarray(i, i + 2 + len);
    if (m === 0xe1 && info) {
      const o = exifOrientation(seg.subarray(4));
      if (o !== null) {
        info.exifOrientation = o;
        if (o >= 2 && o <= 8) info.exifOrientationRotated = true;
      }
    }
    const drop = m === 0xe1 || m === 0xed || m === 0xfe;
    if (!drop) out.push(seg);
    i += 2 + len;
    if (m === 0xda) {
      // 화면 자료(엔트로피 부호) — 다음 진짜 표지(FF 뒤 00 · RST · FF가 아닌 것)까지 그대로 옮긴다
      let j = i;
      while (j + 1 < buf.length) {
        if (buf[j] === 0xff) {
          const n = buf[j + 1];
          if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) { j += 2; continue; }
          if (n === 0xff) { j++; continue; }
          break;
        }
        j++;
      }
      if (j + 1 >= buf.length) throw 깨짐('EOI 없음');
      out.push(buf.subarray(i, j));
      i = j;
    }
  }
  throw 깨짐('EOI 없음');
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** PNG 청크 훑기 — [{ type, start, end, dataStart, length }]. 구조가 깨졌으면 null */
function pngChunks(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  const list = [];
  let i = 8;
  while (i + 12 <= buf.length) {
    const length = buf.readUInt32BE(i);
    const type = buf.toString('latin1', i + 4, i + 8);
    const end = i + 12 + length;
    if (end > buf.length || !/^[A-Za-z]{4}$/.test(type)) return null;
    list.push({ type, start: i, end, dataStart: i + 8, length });
    i = end;
    if (type === 'IEND') return list;
  }
  return null;
}
/** PNG 메타데이터 걷기(12-07 GD27) — tEXt · zTXt · iTXt · eXIf 청크만 뺀다(IHDR · PLTE · IDAT · iCCP · gAMA 등 그림 · 색 청크와 IEND는 그대로).
 *  IEND 뒤 꼬리 자료는 버린다. 구조가 깨졌으면 CoverError(fail-closed). */
export function stripPngMetadata(buf) {
  const list = pngChunks(buf);
  if (!list) throw new CoverError('PNG 구조가 깨져 메타데이터를 안전하게 걷을 수 없습니다 — 그림을 다시 저장해 주세요.', 2);
  const DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf']);
  return Buffer.concat([PNG_SIG, ...list.filter((c) => !DROP.has(c.type)).map((c) => buf.subarray(c.start, c.end))]);
}

/** WebP RIFF 청크 훑기 — [{ fourcc, start, end, dataStart, size }]. 구조가 깨졌으면 null */
function webpChunks(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null;
  const riffEnd = Math.min(buf.length, 8 + buf.readUInt32LE(4));
  const list = [];
  let i = 12;
  while (i + 8 <= riffEnd) {
    const fourcc = buf.toString('latin1', i, i + 4);
    const size = buf.readUInt32LE(i + 4);
    const end = i + 8 + size + (size & 1);
    if (i + 8 + size > riffEnd) return null;
    list.push({ fourcc, start: i, end: Math.min(end, riffEnd), dataStart: i + 8, size });
    i = end;
  }
  return list.length ? list : null;
}
/** WebP 메타데이터 걷기(12-07 GD27) — EXIF · 'XMP ' 청크를 빼고 RIFF 크기와 VP8X 깃발(EXIF 0x08 · XMP 0x04)을 고친다. 구조가 깨졌으면 CoverError */
export function stripWebpMetadata(buf) {
  const list = webpChunks(buf);
  if (!list) throw new CoverError('WebP 구조가 깨져 메타데이터를 안전하게 걷을 수 없습니다 — 그림을 다시 저장해 주세요.', 2);
  const keep = list.filter((c) => c.fourcc !== 'EXIF' && c.fourcc !== 'XMP ').map((c) => {
    const b = Buffer.from(buf.subarray(c.start, c.end));
    if (c.fourcc === 'VP8X' && b.length > 8) b[8] &= ~0x0c;
    return b;
  });
  const body = Buffer.concat(keep);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(4 + body.length, 4); head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}

/** 배경 그림 → href(기본 data-URI, embed:false 또는 20MB 초과면 링크)
 *  link: 'relative'(최종 .svg — 출력 폴더 기준 상대 경로, 두 단계 이상 벗어나면 오류) | 'file'(래스터화용 임시 SVG — file:// 절대 URI)
 *  info 객체를 주면 JPEG EXIF 회전 경고(exifOrientationRotated)를 적는다 */
export function backgroundHref(file, { embed = true, outDir = null, link = 'relative', info = null } = {}) {
  if (!file) return null;
  const abs = path.resolve(file);
  const ext = path.extname(abs).toLowerCase();
  if (!MIME[ext]) throw new CoverError(`배경 그림 형식이 아닙니다: ${path.basename(abs)}`, 2);
  if (!fs.existsSync(abs)) throw new CoverError(`배경 그림이 없습니다: ${path.basename(abs)}`, 2);
  if (!fs.statSync(abs).isFile()) throw new CoverError(`배경 그림이 파일이 아닙니다: ${path.basename(abs)}`, 2);
  const size = fs.statSync(abs).size;
  if (embed && size <= MAX_EMBED) {
    let data = fs.readFileSync(abs);
    if (ext === '.jpg' || ext === '.jpeg') data = stripJpegMetadata(data, info);
    else if (ext === '.png') data = stripPngMetadata(data);
    else if (ext === '.webp') data = stripWebpMetadata(data);
    return `data:${MIME[ext]};base64,${data.toString('base64')}`;
  }
  // 12-07 GC25 · CC10: 래스터화용 임시 SVG에는 실제 file:// 절대 URI(임시 작업 파일에만 쓰인다)
  if (link === 'file') return pathToFileURL(abs).href;
  const rel = outDir ? path.relative(outDir, abs).split(path.sep).join('/') : path.basename(abs);
  if (/^\.\.\/\.\.\/|^[A-Za-z]:|^\//.test(rel) || path.isAbsolute(rel)) {
    throw new CoverError(`배경 그림(${path.basename(abs)})이 출력 폴더에서 너무 멀어 .svg가 링크로 가리킬 수 없습니다 — 배경을 출력 폴더(또는 바로 위 폴더) 옆에 두거나 20MB 아래로 줄여 임베드하세요.`, 2);
  }
  // 12-07 GD32: 빈칸 · 한글 · # · ? 이 든 파일 이름도 URI로 바르게 가리킨다
  return encodeURI(rel).replace(/#/g, '%23').replace(/\?/g, '%3F');
}

/** 커버 SVG 글 — { svg, layout, 안전선, 경고 } */
export function 커버SVG만들기({ preset = DEFAULT_PRESET, 제목, 부제 = '', 배지 = '', 배경 = null, 배경임베드 = true, outDir = null, 배경링크 = 'relative' } = {}) {
  const layout = layoutCover({ preset, 제목, 부제, 배지 });
  const P = layout.palette;
  const 안전 = 안전선검사(layout);
  const info = {};
  const href = 배경 ? backgroundHref(배경, { embed: 배경임베드, outDir, link: 배경링크, info }) : null;
  const 경고 = [];
  if (info.exifOrientationRotated) 경고.push(`배경 JPEG의 EXIF 회전(Orientation ${info.exifOrientation})이 메타데이터와 함께 빠집니다 — 그림이 돌아가 보이면 회전을 픽셀에 적용해 다시 저장하세요.`);
  const a = (v) => xmlEscape(v);
  const t = [];
  t.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-preset="${a(preset)}" data-safe="cover916">`);
  t.push('<defs>');
  t.push(`<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.bgTop}"/><stop offset="1" stop-color="${P.bgBottom}"/></linearGradient>`);
  t.push(`<linearGradient id="scrimTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.scrim}" stop-opacity="0.62"/><stop offset="1" stop-color="${P.scrim}" stop-opacity="0"/></linearGradient>`);
  t.push(`<linearGradient id="scrimBottom" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.scrim}" stop-opacity="0"/><stop offset="0.2" stop-color="${P.scrim}" stop-opacity="0.65"/><stop offset="0.55" stop-color="${P.scrim}" stop-opacity="0.8"/><stop offset="1" stop-color="${P.scrim}" stop-opacity="0.9"/></linearGradient>`);
  t.push(`<radialGradient id="vignette" cx="0.5" cy="0.46" r="0.78"><stop offset="0.55" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="${P.vignette}"/></radialGradient>`);
  t.push(`<style>.t{font-family:${FONTS.title.family};font-weight:${FONTS.title.weight}}.s{font-family:${FONTS.sub.family};font-weight:${FONTS.sub.weight}}.m{font-family:${FONTS.mono.family};font-weight:${FONTS.mono.weight}}</style>`);
  t.push('</defs>');
  t.push(`<rect width="${W}" height="${H}" fill="url(#bg)"/>`);
  if (href) t.push(`<image href="${a(href)}" xlink:href="${a(href)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`);
  t.push(`<rect width="${W}" height="${H}" fill="url(#vignette)"/>`);
  t.push(`<rect width="${W}" height="560" fill="url(#scrimTop)"/>`);
  t.push(`<rect y="900" width="${W}" height="1020" fill="url(#scrimBottom)"/>`);
  t.push(`<rect x="46" y="46" width="${W - 92}" height="${H - 92}" fill="none" stroke="${P.accent}" stroke-opacity="0.55" stroke-width="2"/>`);
  t.push(`<rect x="${layout.accentRule.x}" y="${Math.round(layout.accentRule.y)}" width="${layout.accentRule.w}" height="6" fill="${P.accent}"/>`);
  const cls = { title: 't', sub: 's', mono: 'm' };
  for (const b of layout.boxes) {
    if (b.pill) t.push(`<rect x="${Math.round(b.x)}" y="${Math.round(b.y)}" width="${Math.round(b.w)}" height="${Math.round(b.h)}" rx="${Math.round(b.h / 2)}" fill="${P.accent}"/>`);
    const tx = Math.round(b.anchor === 'end' ? b.x + b.w : b.x + (b.pad || 0));
    const base = (i) => Math.round(b.y + (b.pill ? (b.h + b.fontSize * 0.72) / 2 : b.fontSize * 0.86 + i * b.lineHeight));
    t.push(`<text class="${cls[b.font]}" data-role="${b.role}" x="${tx}" font-size="${b.fontSize}" letter-spacing="${(b.tracking * b.fontSize).toFixed(2)}" fill="${b.color}"${b.anchor === 'end' ? ' text-anchor="end"' : ''}>`);
    b.lines.forEach((l, i) => t.push(`<tspan x="${tx}" y="${base(i)}">${a(l)}</tspan>`));
    t.push('</text>');
  }
  t.push('</svg>');
  return { svg: t.join('\n') + '\n', layout, 안전선: 안전, 경고, ...(info.exifOrientationRotated ? { exifOrientationRotated: true } : {}) };
}

// ── 래스터화 ──
function chromePath(env = process.env) {
  const c = [env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return c.find((p) => p && fs.existsSync(p)) || null;
}
function fontFaceCss() {
  return FONT_FILES.filter(([, rel]) => fs.existsSync(path.join(REPO, rel)))
    .map(([fam, rel, w]) => `@font-face{font-family:'${fam}';src:url('${pathToFileURL(path.join(REPO, rel)).href}');font-weight:${w}}`).join('');
}
/** 기본 렌더러: 크롬 headless 스크린샷 → (jpg/webp면) ffmpeg 변환. 크롬이 없으면 ffmpeg로 SVG를 직접 읽는다 */
export function defaultRender({ svg, outPath, width = W, height = H, format = null, spawnImpl = spawnSync }) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cover-'));
  try {
    const ext = format ? `.${String(format).replace(/^\./, '').toLowerCase()}` : path.extname(outPath).toLowerCase();
    const png = path.join(work, 'cover.png');
    const chrome = chromePath();
    let used = null;
    if (chrome) {
      const html = path.join(work, 'cover.html');
      fs.writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaceCss()}html,body{margin:0;padding:0;background:#000}svg{display:block}</style></head><body>${svg}</body></html>`, 'utf8');
      const r = spawnImpl(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--user-data-dir=${path.join(work, 'profile')}`,
        '--allow-file-access-from-files', `--window-size=${width},${height}`, `--screenshot=${png}`, pathToFileURL(html).href], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
      // 12-07 GC18: 크롬이 0으로 끝났을 때만 쓴다(오류로 끝나며 남긴 반쪽 스크린샷을 쓰지 않는다)
      if (!r.error && r.status === 0 && fs.existsSync(png) && fs.statSync(png).size > 0) used = 'chrome';
    }
    const ffmpeg = process.env.SYNK_FFMPEG_EXE || 'ffmpeg';
    if (!used) {
      const svgFile = path.join(work, 'cover.svg');
      fs.writeFileSync(svgFile, svg, 'utf8');
      const r = spawnImpl(ffmpeg, ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', '-i', svgFile, '-vf', `scale=${width}:${height}`, '-frames:v', '1', png], { encoding: 'utf8', windowsHide: true });
      if (!r.error && r.status === 0 && fs.existsSync(png) && fs.statSync(png).size > 0) used = 'ffmpeg';
    }
    if (!used) throw new CoverError('래스터 렌더러(크롬 headless 또는 SVG를 읽는 ffmpeg)를 찾지 못했습니다 — --출력을 .svg로 주거나 CHROME_PATH를 지정하세요.', 1);
    if (ext === '.png') fs.copyFileSync(png, outPath);
    else {
      // 12-07 GD29: 변환에서도 1080×1920을 못박는다
      const r = spawnImpl(ffmpeg, ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', '-i', png, '-vf', `scale=${width}:${height}`, ...(ext === '.webp' ? ['-quality', '92'] : ['-q:v', '2']), '-frames:v', '1', outPath], { encoding: 'utf8', windowsHide: true });
      if (r.error || r.status !== 0 || !fs.existsSync(outPath)) throw new CoverError(`${ext} 변환(ffmpeg)에 실패했습니다.`, 1);
    }
    return { renderer: used };
  } finally {
    // 12-07 CD7: Windows 크롬 Crashpad가 프로필 폴더를 잠가도 성공한 렌더를 실패로 만들지 않는다
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* 임시 폴더는 OS가 치운다 */ }
  }
}

// ── 어도비 ──
const ADOBE_CANDIDATES = {
  win32: {
    photoshop: ['C:/Program Files/Adobe/Adobe Photoshop 2027/Photoshop.exe'],
    illustrator: ['C:/Program Files/Adobe/Adobe Illustrator 2027/Support Files/Contents/Windows/Illustrator.exe'],
  },
  darwin: {
    photoshop: ['/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app'],
    illustrator: ['/Applications/Adobe Illustrator 2027/Adobe Illustrator 2027.app'],
  },
};
/** Photoshop 2027 · Illustrator 2027 설치 감지 — 파일이 있는지만 본다(프로그램을 띄우지 않는다). 경로는 돌려주지 않는다 */
export function 어도비감지({ env = process.env, platform = process.platform, existsImpl = fs.existsSync } = {}) {
  const has = (list) => list.some((p) => { try { return !!p && existsImpl(p); } catch { return false; } });
  const c = ADOBE_CANDIDATES[platform] || { photoshop: [], illustrator: [] };
  const photoshop = has([env.SYNK_PHOTOSHOP_EXE, ...c.photoshop]);
  const illustrator = has([env.SYNK_ILLUSTRATOR_EXE, ...c.illustrator]);
  return { photoshop: { 설치: photoshop, 판: photoshop ? 'Photoshop 2027' : null }, illustrator: { 설치: illustrator, 판: illustrator ? 'Illustrator 2027' : null }, 띄움: false };
}

/** JPEG에서 SOF0 · SOF1 · SOF2 치수 읽기 — { 폭, 높이 } 또는 null */
function jpegSize(buf) {
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xd9 || m === 0xda) return null;
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return null;
    if ((m === 0xc0 || m === 0xc1 || m === 0xc2) && len >= 7) return { 높이: buf.readUInt16BE(i + 5), 폭: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
/** WebP에서 VP8X · VP8L · VP8 치수 읽기 — { 폭, 높이 } 또는 null */
function webpSize(buf) {
  const list = webpChunks(buf);
  if (!list) return null;
  for (const c of list) {
    const d = buf.subarray(c.dataStart, c.dataStart + c.size);
    if (c.fourcc === 'VP8X' && d.length >= 10) return { 폭: d.readUIntLE(4, 3) + 1, 높이: d.readUIntLE(7, 3) + 1 };
    if (c.fourcc === 'VP8L' && d.length >= 5 && d[0] === 0x2f) {
      const v = d.readUInt32LE(1);
      return { 폭: (v & 0x3fff) + 1, 높이: ((v >>> 14) & 0x3fff) + 1 };
    }
    if (c.fourcc === 'VP8 ' && d.length >= 10 && d[3] === 0x9d && d[4] === 0x01 && d[5] === 0x2a) return { 폭: d.readUInt16LE(6) & 0x3fff, 높이: d.readUInt16LE(8) & 0x3fff };
  }
  return null;
}

/** 래스터 출력 서명 · 치수 검사(12-07 GC18 · CC14 · GD29 · CD8)
 *  PNG는 서명 + IHDR 1080×1920 + IDAT + IEND, JPEG는 SOI + SOF0/1/2 1080×1920, WebP는 RIFF....WEBP + VP8/VP8L/VP8X 1080×1920. 틀리면 CoverError */
export function 래스터서명검사(file, ext, { width = W, height = H } = {}) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { throw new CoverError('렌더러가 끝났지만 그림을 읽지 못했습니다.', 1); }
  const e = String(ext).toLowerCase().replace(/^\./, '');
  const 치수 = (형식, size) => {
    if (!size) throw new CoverError(`렌더러 출력 ${형식.toUpperCase()}에서 그림 치수를 찾지 못했습니다.`, 1);
    if (size.폭 !== width || size.높이 !== height) throw new CoverError(`렌더러 출력 ${형식.toUpperCase()}가 ${size.폭}×${size.높이}입니다(${width}×${height}이어야 합니다).`, 1);
    return { 형식, 폭: size.폭, 높이: size.높이 };
  };
  if (e === 'png') {
    if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG) || buf.toString('latin1', 12, 16) !== 'IHDR') throw new CoverError('렌더러 출력이 PNG가 아닙니다(머리 서명 불일치).', 1);
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    if (w !== width || h !== height) throw new CoverError(`렌더러 출력 PNG가 ${w}×${h}입니다(${width}×${height}이어야 합니다).`, 1);
    const list = pngChunks(buf);
    if (!list || !list.some((c) => c.type === 'IDAT') || list.at(-1).type !== 'IEND') throw new CoverError('렌더러 출력 PNG에 IDAT · IEND가 없습니다(반쪽 그림).', 1);
    return { 형식: 'png', 폭: w, 높이: h };
  }
  if (e === 'jpg' || e === 'jpeg') {
    if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new CoverError('렌더러 출력이 JPEG가 아닙니다(머리 서명 불일치).', 1);
    return 치수('jpg', jpegSize(buf));
  }
  if (e === 'webp') {
    if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new CoverError('렌더러 출력이 WEBP가 아닙니다(머리 서명 불일치).', 1);
    return 치수('webp', webpSize(buf));
  }
  throw new CoverError(`모르는 래스터 형식: ${e}`, 2);
}

/** 정본 ExtendScript 글 — 템플릿의 SYNK_COVER 자리에 이번 커버 자료(JSON)를 넣는다 */
export function 어도비조립스크립트만들기({ layout, preset, 배경파일 = null, adobe = null, template = null, templatePath = JSX_TEMPLATE } = {}) {
  if (!layout) throw new CoverError('layout이 필요합니다.', 2);
  const tpl = String(template ?? fs.readFileSync(templatePath, 'utf8')).replace(/^\uFEFF/, '');
  const MARK = '/*__SYNK_COVER_DATA__*/null';
  if (!tpl.includes(MARK)) throw new CoverError('커버_조립.jsx 템플릿에 SYNK_COVER 자리가 없습니다.', 1);
  const data = {
    preset: preset || layout.preset, width: W, height: H, safe: { ...SAFE }, frame: { inset: 46 },
    palette: { bgTop: layout.palette.bgTop, bgBottom: layout.palette.bgBottom, accent: layout.palette.accent, scrim: layout.palette.scrim },
    background: 배경파일 ? path.basename(배경파일) : null,
    adobe: adobe ? { photoshop: !!adobe.photoshop?.설치, illustrator: !!adobe.illustrator?.설치 } : null,
    // 12-07 GC30 · CC9: 배지(pill)는 바탕 도형 자리(boxX · boxY · w · h)와 SVG와 같은 중앙 기준선을 함께 넘긴다
    texts: layout.boxes.map((b) => ({
      role: b.role, lines: b.lines, fontSize: b.fontSize, lineHeight: Math.round(b.lineHeight),
      x: Math.round(b.x + (b.pad || 0)), y: Math.round(b.y), boxX: Math.round(b.x), boxY: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), pad: Math.round(b.pad || 0), pill: !!b.pill,
      baseline: Math.round(b.y + (b.pill ? (b.h + b.fontSize * 0.72) / 2 : b.fontSize * 0.86)),
      anchor: b.anchor, color: b.color, psFont: FONTS[b.font].ps,
    })),
  };
  // JSON은 ExtendScript(ES3) 리터럴로도 유효하다 — 줄 구분 문자(U+2028/2029)와 </script류는 이스케이프한다
  const lit = JSON.stringify(data, null, 1).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  // 12-07 GC26 · CC8: 함수 치환기 — 글 안의 $$ · $& · $` · $' 가 치환 패턴으로 해석되지 않는다
  // 12-07 CD10: UTF-8 BOM — 한국어 Windows ExtendScript가 CP949로 읽어 한글 · 키릴을 깨뜨리지 않게
  return JSX_BOM + tpl.replace(MARK, () => lit);
}
export const JSX_BOM = '\uFEFF';

const 임시이름 = (file, tag = 'tmp') => {
  const e = path.extname(file);
  const stem = path.basename(file, e);
  return path.join(path.dirname(file), `.${stem}.${tag}-${process.pid}-${crypto.randomBytes(6).toString('hex')}${e}`);
};
const 라벨 = (p) => scrubPaths(path.basename(p));

/** 12-07 GD25 · CD6: 경로 비교 열쇠 — 있는 가장 가까운 상위까지 실경로(정션 · 심볼릭 링크 해석)로 바꾸고 나머지를 잇는다(Windows는 대소문자 무시) */
export const 경로열쇠 = (p, platform = process.platform) => {
  let r = path.resolve(p);
  const rest = [];
  let cur = r;
  for (;;) {
    try { cur = fs.realpathSync.native(cur); break; } catch {
      const up = path.dirname(cur);
      if (up === cur) break;
      rest.unshift(path.basename(cur));
      cur = up;
    }
  }
  r = path.join(cur, ...rest);
  return platform === 'win32' ? r.toLowerCase() : r;
};

/** 파일 목적지 선검사 — 디렉터리이거나 상위가 파일이면 CoverError(2). 상위 폴더는 만든다 */
function 목적지준비(file, 이름) {
  try {
    if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw new CoverError(`${이름}(${라벨(file)}) 자리에 파일이 아닌 것(폴더 등)이 있습니다.`, 2);
    fs.mkdirSync(path.dirname(file), { recursive: true });
  } catch (e) {
    if (e instanceof CoverError) throw e;
    throw new CoverError(`${이름}(${라벨(file)})의 폴더를 만들 수 없습니다: ${scrubPaths(String(e && e.code || e))}`, 2);
  }
}

/** 임시 파일들을 목적지로 함께 바꿔 끼운다 — 중간에 실패하면 이미 바꾼 것을 원래대로 되돌린다(12-07 GD30) */
function 함께교체(pairs) {
  const done = [];
  try {
    for (const [tmp, dest] of pairs) {
      let backup = null;
      if (fs.existsSync(dest)) { backup = 임시이름(dest, 'bak'); fs.renameSync(dest, backup); }
      done.push({ dest, backup, moved: false });
      fs.renameSync(tmp, dest);
      done.at(-1).moved = true;
    }
  } catch (e) {
    for (const d of done.reverse()) {
      try {
        if (d.moved) fs.rmSync(d.dest, { force: true });
        if (d.backup) fs.renameSync(d.backup, d.dest);
      } catch { /* 되돌리기 최선 */ }
    }
    for (const [tmp] of pairs) fs.rmSync(tmp, { force: true });
    throw e;
  }
  for (const d of done) if (d.backup) fs.rmSync(d.backup, { force: true });
}

/**
 * 커버만들기(opts) — opts: { preset, 제목, 부제, 배지, 배경, 출력, 어도비JSX, renderImpl, adobeDetectImpl, 배경임베드, templatePath }
 * 돌려줌: { ok, preset, 출력, 형식, 렌더, 안전선, 어도비, 어도비JSX, 경고? }
 */
export async function 커버만들기({ preset = DEFAULT_PRESET, 제목, 부제 = '', 배지 = '', 배경 = null, 출력, 어도비JSX = null, renderImpl = defaultRender, adobeDetectImpl = 어도비감지, 배경임베드 = true, platform = process.platform, templatePath = JSX_TEMPLATE } = {}) {
  if (!출력) throw new CoverError('--출력 <cover.png|cover.svg>이 필요합니다.', 2);
  const out = path.resolve(출력);
  const ext = path.extname(out).toLowerCase();
  if (ext !== '.svg' && !RASTER.has(ext)) throw new CoverError(`출력 형식은 .svg · .png · .jpg · .webp입니다: ${path.basename(out)}`, 2);
  // 12-07 GD25 · CD6: --배경이 --출력과 같으면 배경 원본을 덮는다 — 실경로(정션 · 링크) 기준으로 막는다
  if (배경 && 경로열쇠(배경, platform) === 경로열쇠(out, platform)) throw new CoverError('--배경과 --출력이 같은 파일입니다 — 다른 출력 이름을 주세요.', 2);
  // 12-07 GC16: --어도비JSX가 출력 · 배경 · 정본 템플릿을 덮어쓰지 못하게(Windows는 대소문자 무시)
  if (어도비JSX) {
    const j = 경로열쇠(어도비JSX, platform);
    const 겹침 = [[출력, '--출력'], [배경, '--배경'], [templatePath, '정본 템플릿(tools/vfx/커버_조립.jsx)']].find(([p]) => p && 경로열쇠(p, platform) === j);
    if (겹침) throw new CoverError(`--어도비JSX 경로가 ${겹침[1]}과 같습니다 — 다른 파일 이름을 주세요.`, 2);
  }
  const { svg, layout, 안전선, 경고 } = 커버SVG만들기({ preset, 제목, 부제, 배지, 배경, 배경임베드: ext === '.svg' ? 배경임베드 : true, outDir: path.dirname(out), 배경링크: ext === '.svg' ? 'relative' : 'file' });
  if (!안전선.ok) throw new CoverError(`안전선(cover916 상 ${SAFE.top} · 하 ${SAFE.bottom} · 좌우 ${SAFE.side}px · 제목 4줄 · 부제 3줄)을 넘는 글자가 있습니다: ${안전선.위반.map((v) => `${v.role}(${v.넘침.join(' · ')})`).join(' · ')} — 제목이나 부제를 줄이세요.`, 1);
  // 12-07 GD30: 경로 검사와 JSX 글 만들기를 커버를 바꾸기 전에 모두 끝낸다
  목적지준비(out, '--출력');
  let jsxOut = null, jsxText = null, 어도비 = null;
  if (어도비JSX) {
    jsxOut = path.resolve(어도비JSX);
    // 12-07 GF14: --어도비JSX는 .jsx만 허용(게시/준비.json 등 운영 파일 오덮기 차단)
    if (path.extname(jsxOut).toLowerCase() !== '.jsx') throw new CoverError(`--어도비JSX 출력은 .jsx 파일이어야 합니다: ${라벨(jsxOut)}`, 2);
    목적지준비(jsxOut, '--어도비JSX');
    어도비 = adobeDetectImpl();
    jsxText = 어도비조립스크립트만들기({ layout, preset, 배경파일: 배경, adobe: 어도비, templatePath });
  }
  // 12-07 GD31: 임시 파일 이름에 무작위 꼬리 — 같은 프로세스의 동시 실행이 서로의 임시 파일을 덮지 않는다
  const coverTmp = 임시이름(out);
  const jsxTmp = jsxOut ? 임시이름(jsxOut) : null;
  let 렌더 = 'svg';
  try {
    if (ext === '.svg') fs.writeFileSync(coverTmp, svg, { flag: 'wx' });
    else {
      try {
        const r = await renderImpl({ svg, outPath: coverTmp, width: W, height: H, format: ext.slice(1) });
        if (!fs.existsSync(coverTmp) || fs.statSync(coverTmp).size === 0) throw new CoverError('렌더러가 끝났지만 그림이 비어 있습니다.', 1);
        래스터서명검사(coverTmp, ext);
        렌더 = (r && r.renderer) || '주입';
      } catch (e) {
        if (e instanceof CoverError) throw e;
        throw new CoverError(`래스터화 실패: ${scrubPaths(String(e && e.message || e).split('\n')[0])}`, 1);
      }
    }
    if (jsxTmp) fs.writeFileSync(jsxTmp, jsxText, { encoding: 'utf8', flag: 'wx' });
    함께교체([[coverTmp, out], ...(jsxTmp ? [[jsxTmp, jsxOut]] : [])]);
  } catch (e) {
    fs.rmSync(coverTmp, { force: true });
    if (jsxTmp) fs.rmSync(jsxTmp, { force: true });
    if (e instanceof CoverError) throw e;
    throw new CoverError(`출력 쓰기 실패: ${scrubPaths(String(e && e.message || e).split('\n')[0])}`, 1);
  }
  let jsxLabel = null, 어도비안내 = null;
  if (jsxOut) {
    jsxLabel = 라벨(jsxOut);
    // 12-07 GC29: JSX는 자기 옆 폴더에서 배경 파일 이름을 찾는다 — 폴더가 다르면 알린다
    if (배경 && 경로열쇠(path.dirname(path.resolve(배경)), platform) !== 경로열쇠(path.dirname(jsxOut), platform)) {
      어도비안내 = `배경 ${라벨(배경)}이 JSX(${jsxLabel})와 다른 폴더에 있습니다 — Photoshop · Illustrator에서 배경까지 넣으려면 ${라벨(배경)}을 JSX 옆에 복사한 뒤 여세요.`;
    }
  }
  const 프리셋안내 = layout.palette.deprecated
    ? `구 프리셋 ${preset}(은퇴)입니다 — 새 편 표지는 pulse · rivet · noctin을 쓰세요.`
    : null;
  return { ok: true, preset, 출력: 라벨(out), 형식: ext.slice(1), 렌더, 크기: { 폭: W, 높이: H }, 안전선, 어도비, 어도비JSX: jsxLabel, ...(어도비안내 ? { 어도비안내 } : {}), ...(프리셋안내 ? { 프리셋안내 } : {}), ...(경고.length ? { 경고, exifOrientationRotated: true } : {}) };
}

// ── CLI ──
export function parseArgs(argv) {
  const valued = { '--프리셋': 'preset', '--제목': '제목', '--부제': '부제', '--배지': '배지', '--배경': '배경', '--출력': '출력', '--어도비JSX': '어도비JSX' };
  const o = { json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--도움말' || a === '-h' || a === '--help') o.help = true;
    else if (valued[a]) {
      if (i + 1 >= argv.length) throw new CoverError(`${a} 뒤에 값이 필요합니다.`, 2);
      o[valued[a]] = argv[++i];
    } else throw new CoverError(`모르는 인자: ${a}`, 2);
  }
  return o;
}
const HELP = `프리미엄 커버 — 1080×1920 cover916 안전선 벡터 표지(+ 선택 래스터 · Photoshop/Illustrator 2027 JSX, 구 opalin 하위 호환)
  node tools/프리미엄커버.mjs --프리셋 pulse|rivet|noctin|handwriting|pulse-ad|opalin --제목 <글> [--부제 <글>] [--배지 <글>] [--배경 <이미지>]
                              --출력 <cover.png|cover.svg> [--어도비JSX <경로.jsx>] [--json]`;

export async function main(argv = process.argv.slice(2), { log = console.log, err = console.error, ...impl } = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) { err(scrubPaths(String(e && e.message || e))); return 2; }
  if (o.help || !argv.length) { log(HELP); return 0; }
  try {
    const r = await 커버만들기({ ...o, ...impl });
    if (o.json) log(JSON.stringify(r, null, 1));
    else log(`완료: ${r.출력}(${r.렌더}) · 안전선 통과${r.어도비JSX ? ` · 어도비 JSX ${r.어도비JSX}` : ''}${r.어도비안내 ? `\n안내: ${r.어도비안내}` : ''}${r.프리셋안내 ? `\n안내: ${r.프리셋안내}` : ''}${r.경고 ? r.경고.map((x) => `\n경고: ${x}`).join('') : ''}`);
    return 0;
  } catch (e) {
    const code = e instanceof CoverError ? e.exitCode : 1;
    const msg = scrubPaths(String(e && e.message || e));
    if (o.json) log(JSON.stringify({ ok: false, exitCode: code, error: msg }, null, 1)); else err(`멈췄습니다: ${msg}`);
    return code;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().then((code) => { process.exitCode = code; });
}
