'use strict';
// ㉘ 시각 다양성 관문(2026-12-07) — 절대 게시를 막지 않는다(등급 「확인할 것」 · 「기록」만, 「고칠 것」 없음).
// 왜: 매일 3편(09 손글씨이름 · 14 오팔린 실사 · 이야기)을 찍다 보면 같은 크기 칸이 늘어지고, 같은 멤버 · 같은 포맷이 이틀 잇달아 나오고,
//   표지 색감이 며칠째 한 결로 쏠린다. 숫자 관문은 이런 「단조」를 보지 않는다.
//   ① 편 내부 단조: 기획.md 칸표에서 같은 크기/구도가 3칸 넘게(4칸 이상) 잇달음, 또는 게시/미디어지문.json 컷 간격이 기계적으로 똑같다
//      → 확인할 것 visual-diversity-monotony
//   ② 오팔린 연속: 오팔린실사 편이 날짜상 바로 앞 LAB_오팔린* 편과 같은 「출연멤버」 → 확인할 것 opalin-member-repeat,
//      같은 「오팔린포맷」 → 확인할 것 opalin-format-repeat
//   ③ 표지 쏠림: 표지(PNG · SVG, 선택 paletteImpl)의 대표색 · 명도가 같은 브랜드 직전 3편과 모두 가까우면 → 기록 visual-diversity-palette
//      (측정 실패는 조용히 건너뛴다)
// 의도한 연작: 준비.json 「시각다양성판단」 {"<code 또는 전체>": "까닭(5자 이상)"} — 그 code는 내지 않는다.
// 끄기: 올리기전검사 --시각다양성건너뛰기 · 환경 변수 SYNK_시각다양성=끔.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const LOOK = '확인할 것';
const 기록 = '기록';
const 최대잇달음 = 3;          // 같은 크기 · 구도는 3칸까지 — 4칸째부터 단조
const 최소컷간격수 = 4;        // 컷 간격이 4개(컷 5개) 넘어야 박자 단조를 본다
const 박자변동문턱 = 0.06;     // 간격 표준편차 / 평균이 이보다 작으면 기계적 같은 박자
const 색거리문턱 = 48;         // RGB 유클리드
const 명도문턱 = 0.08;
const 비교편수 = 3;
// 2026-12-09 PULSE 2팀 8명(RIVET · NOCTIN) + 전속 솔로 3인(윤슬 · 노아 · 시우) 체제 개편 — 퇴역 5인(세린 · 미아 · 소이 · 재윤 · 유찬) 제외
const 현역실사멤버 = Object.freeze(['카린', '레아', '루이', '보니', '태혁', '카일', '제이든', '도하', '윤슬', '노아', '시우']);
const 오팔린멤버 = 현역실사멤버;

const 코드정렬 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
function 시각다양성끔(opts = {}) { return Boolean(opts.skipVisualDiversity || opts.skip || process.env.SYNK_시각다양성 === '끔'); }

function 판단표(prep) {
  const raw = prep && prep.시각다양성판단;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === 'string' && v.trim().length >= 5) out[k] = v.trim();
  return out;
}
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; } }
function readText(file) { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } }

// 편 날짜: 준비.json 슬롯 → 날짜 → 폴더 이름 끝 _YYYYMMDD
function 편날짜(name, prep) {
  for (const v of [prep && prep.슬롯, prep && prep.날짜]) if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = String(name || '').match(/_(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}
const 브랜드of = (name, prep) => (prep && typeof prep.브랜드 === 'string' && prep.브랜드) || String(name || '').split('_')[0] || '';
function 실사편인가(name, prep) {
  try {
    const { 편형식판정, 실사칸인가 } = require('./LAB이야기관문.js');
    return 실사칸인가(편형식판정(name, prep || {}));
  } catch {
    return Boolean(prep && (prep.형식 === 'PULSE실사' || prep.형식 === '오팔린실사'))
      || /^LAB_(?:오팔린|리벳|녹틴|(?:윤슬|노아|시우)(?=_|실사|$)|(?:OPALIN|RIVET|NOCTIN|PULSE)(?=_|실사|$))/i.test(String(name || ''));
  }
}
const 오팔린인가 = 실사편인가;
const 팀정규화 = (s) => {
  const v = String(s || '').trim();
  if (/^(?:리벳|RIVET)$/i.test(v)) return 'RIVET';
  if (/^(?:녹틴|NOCTIN)$/i.test(v)) return 'NOCTIN';
  return v;
};
function 출연표식(name, prep) {
  const raw = prep && prep.출연멤버;
  if (typeof raw === 'string' && raw.trim()) return 팀정규화(raw);
  if (Array.isArray(raw)) {
    const list = raw.map((x) => 팀정규화(x)).filter(Boolean).sort(코드정렬);
    if (list.length) return list.join(' · ');
  }
  const team = prep && (prep.그룹 || prep.팀);
  if (typeof team === 'string' && team.trim()) return 팀정규화(team).toUpperCase();
  const n = String(name || '');
  if (/^LAB_(?:리벳|RIVET(?=_|실사|$))/i.test(n)) return 'RIVET';
  if (/^LAB_(?:녹틴|NOCTIN(?=_|실사|$))/i.test(n)) return 'NOCTIN';
  const solo = n.match(/^LAB_(윤슬|노아|시우)(?=_|실사|$)/);
  if (solo) return solo[1];
  return '';
}

// ── ① 편 내부 단조 ──
function 칸표단조(text) {
  if (!text) return null;
  let 칸표 = null;
  try { 칸표 = require('./LAB이야기관문.js').기획읽기(text).칸표; } catch { return null; }
  if (!칸표 || !Array.isArray(칸표.칸) || !칸표.칸.length) return null;
  const 머리 = Array.isArray(칸표.머리) ? 칸표.머리 : [];
  const 구도열 = 머리.findIndex((h) => /구도/.test(String(h)));
  // 칸마다 열쇠: 「크기 · 샷」에서 읽은 크기 차례(없으면 「구도」 칸 글 그대로)
  const 구도글들 = 구도열 >= 0 ? 구도칸읽기(text, 구도열) : [];
  const 열쇠들 = 칸표.칸.map((k, i) => {
    if (Array.isArray(k.크기) && k.크기.length) return `크기:${k.크기.join('>')}`;
    const g = (구도글들[i] || '').replace(/\s+/g, ' ').trim();
    return g ? `구도:${g}` : null;
  });
  let best = { 길이: 0, 열쇠: null, 시작: 0 };
  let run = 0;
  for (let i = 0; i < 열쇠들.length; i++) {
    run = 열쇠들[i] && i > 0 && 열쇠들[i] === 열쇠들[i - 1] ? run + 1 : (열쇠들[i] ? 1 : 0);
    if (run > best.길이) best = { 길이: run, 열쇠: 열쇠들[i], 시작: i - run + 1 };
  }
  if (best.길이 <= 최대잇달음) return null;
  const 번호 = 칸표.칸.slice(best.시작, best.시작 + best.길이).map((k) => k.번호);
  return { 길이: best.길이, 열쇠: best.열쇠.replace(/^(크기|구도):/, ''), 번호 };
}
// 칸표 절의 첫 표에서 「구도」 열 셀만 읽는다(LAB이야기관문은 크기 · 샷 · 앵글 열만 크기로 읽는다)
function 구도칸읽기(text, 열) {
  const 줄들 = text.split(/\r?\n/);
  const 시작 = 줄들.findIndex((l) => /^#+\s.*칸표/.test(l));
  if (시작 < 0) return [];
  const 표 = [];
  for (let i = 시작 + 1; i < 줄들.length; i++) {
    const l = 줄들[i];
    if (/^#+\s/.test(l)) break;
    if (/^\s*\|/.test(l)) 표.push(l);
    else if (표.length) break;
  }
  return 표.slice(2).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.replace(/\*\*/g, '').trim())).map((c) => c[열] || '');
}

// 12-07 GC20: 옛 초안 해시까지 모두 훑지 않고 지금 편 영상 1개(확정 영상 해시 우선, 실사기록.지문항목고르기)만 본다
function 박자단조(dir) {
  const j = readJson(path.join(dir, '게시', '미디어지문.json'));
  if (!j || !j.항목 || typeof j.항목 !== 'object' || Array.isArray(j.항목)) return null;
  let 고름 = null;
  try { 고름 = require('./실사기록.js').지문항목고르기(dir, j.항목); } catch { return null; }
  if (!고름) return null;
  const v = 고름[1];
  const 컷 = v && v.지문 && v.지문.시각 && Array.isArray(v.지문.시각.컷) ? v.지문.시각.컷.filter((x) => typeof x === 'number' && Number.isFinite(x)) : [];
  const 간격 = 컷.slice(1).map((x, i) => x - 컷[i]).filter((x) => x > 0);
  if (간격.length < 최소컷간격수) return null;
  const 평균 = 간격.reduce((a, b) => a + b, 0) / 간격.length;
  const 편차 = Math.sqrt(간격.reduce((a, b) => a + (b - 평균) ** 2, 0) / 간격.length);
  if (평균 > 0 && 편차 / 평균 < 박자변동문턱) return { 경로: String(v.경로 || '영상'), 평균: Math.round(평균 * 100) / 100, 변동: Math.round((편차 / 평균) * 1000) / 1000, 컷수: 컷.length };
  return null;
}

// ── ② 오팔린 직전 편 ──
const 템플릿폴더 = (name) => /틀$|은행$/.test(String(name || ''));
function 편목록(마케팅, 접두) {
  let 이름들 = [];
  // 템플릿 폴더(…틀 · …은행)는 편이 아니다
  try { 이름들 = fs.readdirSync(마케팅, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith(접두) && !템플릿폴더(d.name)).map((d) => d.name); } catch { return []; }
  return 이름들.sort(코드정렬).map((name) => {
    const prep = readJson(path.join(마케팅, name, '게시', '준비.json')) || {};
    return { name, dir: path.join(마케팅, name), prep, 날짜: 편날짜(name, prep) };
  });
}
function 직전편(목록, 나, 날짜) {
  const 앞 = 목록.filter((x) => x.name !== 나 && x.날짜 && (!날짜 || x.날짜 < 날짜 || (x.날짜 === 날짜 && x.name < 나)));
  앞.sort((a, b) => 코드정렬(a.날짜, b.날짜) || 코드정렬(a.name, b.name));
  return 앞.length ? 앞[앞.length - 1] : null;
}

// ── ③ 표지 대표색 ──
function PNG대표색(buf) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let i = 8, w = 0, h = 0, 깊이 = 0, 꼴 = 0, 엮음 = 0;
  const idat = [];
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i); const t = buf.toString('latin1', i + 4, i + 8);
    const d = buf.subarray(i + 8, i + 8 + len);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); 깊이 = d[8]; 꼴 = d[9]; 엮음 = d[12]; }
    else if (t === 'IDAT') idat.push(d);
    else if (t === 'IEND') break;
    i += 12 + len;
  }
  const 채널 = { 2: 3, 6: 4, 0: 1, 4: 2 }[꼴];
  if (!w || !h || 깊이 !== 8 || 엮음 !== 0 || !채널 || w * h > 16e6) return null;
  let raw;
  // 12-07 GC23: 손상 · 압축 폭탄 PNG 방어 — 푼 크기 상한 64MiB
  try { raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: 64 * 1024 * 1024 }); } catch { return null; }
  const 줄 = w * 채널;
  if (raw.length < (줄 + 1) * h) return null;
  const 앞줄 = Buffer.alloc(줄); const 지금 = Buffer.alloc(줄);
  // 12-07 GC13: RGBA · GrayA는 알파 가중 평균 — 투명 여백에 숨은 RGB가 대표색을 끌지 않게(전부 투명이면 null)
  const 알파 = 채널 === 4 ? 3 : 채널 === 2 ? 1 : -1;
  let r = 0, g = 0, b = 0, n = 0;
  const 걸음 = Math.max(1, Math.floor(Math.sqrt((w * h) / 20000)));
  for (let y = 0; y < h; y++) {
    const f = raw[y * (줄 + 1)]; const s = y * (줄 + 1) + 1;
    for (let x = 0; x < 줄; x++) {
      const a = x >= 채널 ? 지금[x - 채널] : 0; const up = 앞줄[x]; const c = x >= 채널 ? 앞줄[x - 채널] : 0;
      let v = raw[s + x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const p = a + up - c; const pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      지금[x] = v & 255;
    }
    if (y % 걸음 === 0) {
      for (let x = 0; x < w; x += 걸음) {
        const o = x * 채널;
        const wt = 알파 >= 0 ? 지금[o + 알파] / 255 : 1;
        if (wt <= 0) continue;
        if (채널 >= 3) { r += 지금[o] * wt; g += 지금[o + 1] * wt; b += 지금[o + 2] * wt; } else { r += 지금[o] * wt; g += 지금[o] * wt; b += 지금[o] * wt; }
        n += wt;
      }
    }
    지금.copy(앞줄);
  }
  return n > 0 ? { r: r / n, g: g / n, b: b / n } : null;
}
// 12-07 GC21: data-URI PNG <image>가 있으면 그 그림을 잰다 · PNG 아닌 임베드 그림이면 CSS 색 토큰 오탐을 막으려 null
function SVG대표색(text) {
  const 임베드 = String(text).match(/<image\b[^>]*?(?:xlink:)?href\s*=\s*["']data:([^;,"']+)[^,"']*,([^"']*)["']/i);
  if (임베드) {
    if (임베드[1].toLowerCase() !== 'image/png') return null;
    try { return PNG대표색(Buffer.from(임베드[2].replace(/\s+/g, ''), 'base64')); } catch { return null; }
  }
  if (/<image\b[^>]*?href\s*=\s*["']data:/i.test(String(text))) return null;
  const 색들 = (text.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).map((c) => {
    const h = c.length === 4 ? c.slice(1).split('').map((x) => x + x).join('') : c.slice(1);
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  });
  if (!색들.length) return null;
  const s = 색들.reduce((a, c) => ({ r: a.r + c.r, g: a.g + c.g, b: a.b + c.b }), { r: 0, g: 0, b: 0 });
  return { r: s.r / 색들.length, g: s.g / 색들.length, b: s.b / 색들.length };
}
function 기본색재기(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.svg') { const t = readText(file); return t ? SVG대표색(t) : null; }
  if (ext === '.png') { try { return PNG대표색(fs.readFileSync(file)); } catch { return null; } }
  return null; // JPG · WEBP는 기본 분석기가 풀지 않는다(paletteImpl을 주입하면 잰다)
}
const 명도 = (c) => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
const 색거리 = (a, b) => Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);

// 12-07 GC12: 빈 글은 건너뛰고 일반 파일만 표지로 본다 · 폴더에서 고를 때는 .png · .svg를 .jpg · .webp보다 먼저
const 파일인가 = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const 표지순위 = (n) => (/\.(png|svg)$/i.test(n) ? 0 : 1);
function 표지찾기(dir, prep) {
  const 후보 = [];
  for (const p of (prep && Array.isArray(prep.판) ? prep.판 : [])) if (p && typeof p.표지 === 'string' && p.표지.trim()) 후보.push(p.표지.trim());
  const repo = path.resolve(dir, '..', '..', '..');
  for (const c of 후보) {
    for (const f of [path.resolve(repo, c), path.resolve(dir, c)]) if (파일인가(f)) return f;
  }
  const 게시 = path.join(dir, '게시');
  const 찾기 = (d, 깊이) => {
    let es = [];
    try { es = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => 코드정렬(a.name, b.name)); } catch { return null; }
    const 표지들 = es.filter((e) => /^cover\.(png|jpe?g|svg|webp)$/i.test(e.name) && 파일인가(path.join(d, e.name)))
      .sort((a, b) => 표지순위(a.name) - 표지순위(b.name) || 코드정렬(a.name, b.name));
    if (표지들.length) return path.join(d, 표지들[0].name);
    if (깊이 > 0) for (const e of es) if (e.isDirectory()) { const r = 찾기(path.join(d, e.name), 깊이 - 1); if (r) return r; }
    return null;
  };
  return 찾기(게시, 1);
}

// 12-07 GC9: 준비.json 「기획」은 실경로가 이 편 폴더 안의 일반 파일일 때만 읽는다(../ · 정션으로 편 밖 탈출 차단)
function 기획경로(dir, prep) {
  const v = prep && typeof prep.기획 === 'string' ? prep.기획.trim() : '';
  if (!v) return null;
  let 편실경로;
  try { 편실경로 = fs.realpathSync(dir); } catch { return null; }
  for (const f of [path.resolve(dir, '..', '..', '..', v), path.resolve(dir, v)]) {
    let 실;
    try { 실 = fs.realpathSync(f); } catch { continue; }
    const rel = path.relative(편실경로, 실);
    if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) continue;
    if (파일인가(실)) return 실;
  }
  return null;
}

/**
 * visualDiversityFindings(bundle, opts) — bundle: { dir, name, prep }. 돌려줌: [{ level, code, where, message }] (고칠 것 없음)
 * opts: { skipVisualDiversity, 마케팅폴더, paletteImpl(file) → {r,g,b} | null }
 */
function visualDiversityFindings(bundle, opts = {}) {
  if (시각다양성끔(opts) || !bundle || !bundle.dir) return [];
  const dir = path.resolve(bundle.dir);
  const name = bundle.name || path.basename(dir);
  const prep = bundle.prep || {};
  const 판단 = 판단표(prep);
  const 마케팅 = opts.마케팅폴더 ? path.resolve(opts.마케팅폴더) : path.dirname(dir);
  const 날짜 = 편날짜(name, prep);
  const out = [];
  const add = (level, code, where, message) => { if (!판단[code] && !판단['전체']) out.push({ level, code, where, message }); };

  // ①
  try {
    const 기획 = [기획경로(dir, prep), path.join(dir, '기획.md')].filter(Boolean);
    const 글 = 기획.map(readText).find((t) => t);
    const 칸 = 칸표단조(글);
    if (칸) add(LOOK, 'visual-diversity-monotony', '기획.md 칸표', `같은 크기 · 구도(${칸.열쇠})가 ${칸.길이}칸 잇달아 온다(${칸.번호.join(' · ')}번, 3칸까지) — 가운데 칸의 크기나 구도를 바꾼다`);
    const 박자 = 박자단조(dir);
    if (박자) add(LOOK, 'visual-diversity-monotony', `게시/미디어지문.json ${박자.경로}`, `컷 ${박자.컷수}개가 ${박자.평균}초마다 기계적으로 같은 박자다(변동 ${박자.변동}) — 강조 컷을 짧게 · 숨 컷을 길게 섞는다`);
  } catch { /* 비차단 */ }

  // ②
  try {
    if (실사편인가(name, prep)) {
      const 앞 = 직전편(편목록(마케팅, 'LAB_').filter((x) => 실사편인가(x.name, x.prep)), name, 날짜);
      if (앞) {
        const 멤 = 출연표식(name, prep);
        const 앞멤 = 출연표식(앞.name, 앞.prep);
        if (멤 && 멤 === 앞멤) add(LOOK, 'opalin-member-repeat', '준비.json 출연멤버', `직전 PULSE 실사 편(${앞.name})과 같은 출연진(${멤})이 잇달아 나온다 — ${현역실사멤버.filter((m) => m !== 멤).join(' · ')} 중 다른 출연진으로 돌린다`);
        const 포 = typeof (prep.실사포맷 || prep.오팔린포맷) === 'string' ? (prep.실사포맷 || prep.오팔린포맷).trim() : '';
        const 앞포 = typeof (앞.prep.실사포맷 || 앞.prep.오팔린포맷) === 'string' ? (앞.prep.실사포맷 || 앞.prep.오팔린포맷).trim() : '';
        if (포 && 포 === 앞포) add(LOOK, 'opalin-format-repeat', '준비.json 실사포맷', `직전 PULSE 실사 편(${앞.name})과 같은 포맷(${포})이 잇달아 나온다 — TOP 5 중 덜 쓴 포맷으로 돌린다`);
      }
    }
  } catch { /* 비차단 */ }

  // ③
  if (!opts.skipPalette) try {
    const 재기 = typeof opts.paletteImpl === 'function' ? opts.paletteImpl : 기본색재기;
    const 잰색 = (f) => { try { const c = f ? 재기(f) : null; return c && [c.r, c.g, c.b].every(Number.isFinite) ? c : null; } catch { return null; } };
    const 내표지 = 표지찾기(dir, prep);
    const 내색 = 잰색(내표지);
    if (내색) {
      const 브랜드 = 브랜드of(name, prep);
      const 앞편들 = 편목록(마케팅, `${브랜드}_`).filter((x) => x.name !== name && x.날짜 && (!날짜 || x.날짜 < 날짜 || (x.날짜 === 날짜 && x.name < name)) && 브랜드of(x.name, x.prep) === 브랜드)
        .sort((a, b) => 코드정렬(b.날짜, a.날짜) || 코드정렬(b.name, a.name));
      // 12-07 GC22: 직전 3편만 본다 — 그중 1편이라도 못 재면 더 옛 편을 끌어오지 않고 판정하지 않는다
      const 비교 = [];
      for (const x of 앞편들.slice(0, 비교편수)) {
        const c = 잰색(표지찾기(x.dir, x.prep));
        if (c) 비교.push({ name: x.name, c });
      }
      if (비교.length >= 비교편수 && 비교.every((x) => 색거리(x.c, 내색) < 색거리문턱 && Math.abs(명도(x.c) - 명도(내색)) < 명도문턱)) {
        add(기록, 'visual-diversity-palette', '표지', `표지 대표색 · 명도가 직전 ${비교편수}편(${비교.map((x) => x.name).join(' · ')})과 모두 가깝다 — 배경 색감이나 구도를 바꿔 피드에서 구별되게 한다`);
      }
    }
  } catch { /* 비차단 */ }

  return out.filter((f) => f.level !== '고칠 것');
}

module.exports = { visualDiversityFindings, 시각다양성끔, 기획경로, 표지찾기, 칸표단조, 박자단조, 직전편, 편목록, 편날짜, PNG대표색, SVG대표색, 기본색재기, 현역실사멤버, 오팔린멤버 };
