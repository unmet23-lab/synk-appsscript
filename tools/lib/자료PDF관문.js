'use strict';
// ㉙ 자료 PDF 검수 관문(2026-12-07) — synkbrief · yuhobuilds 편의 「자료 한 벌」(게시/자료.json → 게시/자료_<편>.pdf)을 올리기 전에 본다.
// 왜: 자료.json을 고친 뒤 PDF를 다시 굽지 않거나, 0바이트 · 깨진 PDF · 빈 쪽 PDF가 링크로 나가거나, 자료.json에 개인 절대 경로 ·
//   비밀 토큰이 섞여 공개 저장소에 남을 수 있었다. 굽는 도구(tools/자료PDF.js)의 검사하기를 그대로 다시 써 판정을 한곳에 둔다.
// 작동 조건: 편에 게시/자료.json 또는 게시/자료_*.pdf가 있을 때만 — 없으면 빈 배열(LAB 일반 편 등 무영향).
//   ① 자료.json 정적 검사: 검사하기 오류 → 고칠 것 resource-pdf-schema · 주의 → 확인할 것 resource-pdf-warn
//      개인 절대 경로(C:\Users\… · /Users/… · /home/…) · 비밀 토큰 → 고칠 것 resource-pdf-privacy(예외로 내리지 않는다)
//   ② PDF 실물: 없음 · 1KB 미만 · %PDF- 머리 불일치 · %%EOF 없음(손상) → 고칠 것 resource-pdf-invalid, 25MB 초과 → 확인할 것 resource-pdf-size
//   ③ 최신성: 자료.json 수정 시각이 가장 새 PDF보다 새로우면 → 확인할 것 resource-pdf-stale
//   ④ 쪽 구조: /Type /Catalog · /Type /Pages · /Kids · /Type /Page(쪽 1개 이상, 압축 ObjStm도 풀어 본다)가 없으면 → 고칠 것 resource-pdf-invalid
//   (12-07 1차 교차 검수 보완) 자료.json이 있으면 tools/자료PDF.js 기본출력(자료_<편이름>.pdf)을 기대 PDF로 본다 — 엉뚱한 옛 PDF만 있으면 고칠 것.
//   준비.json 「자료」가 PDF를 적었는데 자료.json도 PDF도 없으면 고칠 것. 96MB 넘는 PDF는 끝 %%EOF만 보고 확인할 것 resource-pdf-unscanned.
//   이미 멀쩡한 기대 PDF가 있으면 Git 밖 재료 그림 누락은 기록, 글자 수 초과는 확인할 것 resource-pdf-warn으로 내린다(개인정보 · 필수 칸 · PDF 손상은 고칠 것 그대로).
//   (12-07 3차) 개인정보를 PDF 실물보다 먼저 보고, ObjStm 사전이 붙은 흐름만 합 64MiB까지 푼다. 자료.json이 PDF보다 새로우면 하향하지 않는다.
//   준비.json 「자료」.PDF가 적은 파일은 직접 있는지 본다. 빈 /Kids []는 깨진 쪽 나무, 중첩 64단계 초과는 고칠 것. Windows는 PDF 이름을 대소문자 없이 견준다.
// 의도한 예외: 준비.json 「자료PDF판단」 {"<code 또는 전체>": "까닭(5자 이상)"} — 고칠 것은 확인할 것으로, 확인할 것은 기록으로 내린다(privacy 제외).
// 끄기: 올리기전검사 --자료PDF건너뛰기 · 환경 변수 SYNK_자료PDF=끔.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const FIX = '고칠 것';
const LOOK = '확인할 것';
const 기록 = '기록';
const 최소바이트 = 1024;
const 최대바이트 = 25 * 1024 * 1024;
const 읽기한도 = 96 * 1024 * 1024;
const 풀기한도 = 64 * 1024 * 1024; // 12-07 CD1 · GD11: ObjStm 전체 합산 해제 상한
const 최대깊이 = 64;

const 개인경로식 = [/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"']+/i, /(?<![A-Za-z0-9])\/Users\/[^/\s"']+/, /(?<![A-Za-z0-9])\/home\/[^/\s"']+/];
const 비밀식 = [
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{30,}/, /\bgithub_pat_[A-Za-z0-9_]{30,}/, /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}/, /\bxox[abposr]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}/,
];

function 자료PDF끔(opts = {}) { return Boolean(opts.skipResourcePdf || opts.skip || process.env.SYNK_자료PDF === '끔'); }

function 판단표(prep) {
  const raw = prep && prep.자료PDF판단;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === 'string' && v.trim().length >= 5) out[k] = v.trim();
  return out;
}

function 개인정보찾기(글) {
  const 걸림 = [];
  if (개인경로식.some((re) => re.test(글))) 걸림.push('개인 절대 경로');
  if (비밀식.some((re) => re.test(글))) 걸림.push('비밀 토큰');
  return 걸림;
}
// 12-07 GD13: 오류 글(JSON.parse 예외 등)에 섞인 개인 경로 · 비밀 토큰을 가린다
function 가리기(글) {
  let out = String(글);
  for (const re of [...개인경로식, ...비밀식]) out = out.replace(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`), '<가림>');
  return out;
}
// 12-07 GC9: 파싱한 JSON의 모든 문자열 값(열쇠 포함)을 재귀로 훑는다 — 원문의 JSON 이스케이프(\\ · \u002f)로 검사를 우회하지 못하게
// 12-07 GD12: 깊이 64를 넘으면 조용히 넘기지 않고 깊이초과로 알린다(개인정보 검사를 끝까지 못 했다)
function 문자열값들(v, out = [], 깊이 = 0, 상태 = { 깊이초과: false }) {
  if (깊이 > 최대깊이) { 상태.깊이초과 = true; return out; }
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) 문자열값들(x, out, 깊이 + 1, 상태);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push(k); 문자열값들(x, out, 깊이 + 1, 상태); }
  return out;
}
function 개인정보찾기깊이(글, 자료, 상태 = { 깊이초과: false }) {
  const 걸림 = new Set(개인정보찾기(글));
  if (자료 !== undefined) for (const s of 문자열값들(자료, [], 0, 상태)) for (const x of 개인정보찾기(s)) 걸림.add(x);
  return ['개인 절대 경로', '비밀 토큰'].filter((x) => 걸림.has(x));
}
// 12-07 GD15: Windows는 파일 이름 대소문자를 가리지 않는다
const 같은이름 = (a, b) => (process.platform === 'win32' ? path.basename(a).toLowerCase() === path.basename(b).toLowerCase() : path.basename(a) === path.basename(b));

// 압축 객체 묶음(ObjStm) 흐름들을 풀어 이어 붙인 글(없으면 '')
// 12-07 CD1 · GD11: (1) 사전에 /Type /ObjStm이 붙은 흐름만 푼다 (2) 모든 흐름의 해제 합이 64MiB를 넘지 않게 남은 몫만 허락한다(OOM 차단)
function 풀린흐름(buf, 평문 = buf.toString('latin1')) {
  if (!/\/ObjStm/.test(평문)) return '';
  const re = /(?<!end)stream\r?\n/g;
  const 조각 = [];
  let 남음 = 풀기한도;
  let 앞끝 = 0;
  let m;
  while ((m = re.exec(평문))) {
    const 끝 = 평문.indexOf('endstream', m.index + m[0].length);
    if (끝 < 0) break;
    // 이 흐름의 사전: 앞 흐름 끝 뒤 마지막 「obj」부터 stream 낱말까지
    const 앞글 = 평문.slice(앞끝, m.index);
    const 사전 = 앞글.slice(Math.max(0, 앞글.lastIndexOf('obj')));
    if (/\/Type\s*\/ObjStm\b/.test(사전)) {
      if (남음 <= 0) break;
      try {
        const 풀림 = zlib.inflateSync(buf.subarray(m.index + m[0].length, 끝), { maxOutputLength: 남음 });
        남음 -= 풀림.length;
        조각.push(풀림.toString('latin1'));
      } catch (e) {
        if (e && (e.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|buffer/i.test(String(e.message)))) break; // 한도 넘음 — 더 풀지 않는다
        /* 압축 아닌 흐름 */
      }
    }
    앞끝 = 끝 + 'endstream'.length;
    // 12-07 GC12 · CC1: endstream 뒤로 넘긴다(끝 자리에 두면 「endstream\n」의 stream\n을 다시 잡는다)
    re.lastIndex = 끝 + 'endstream'.length;
  }
  return 조각.join('\n');
}
// PDF 바이트 → 쪽 수(/Type /Page, /Pages는 빼고). 평문에서 못 찾으면 압축 객체 묶음(ObjStm)을 풀어 본다
function 쪽수(buf) {
  const 셈 = (s) => (s.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  const 평문 = buf.toString('latin1');
  const n = 셈(평문);
  if (n || !/\/ObjStm/.test(평문)) return n;
  return 셈(풀린흐름(buf, 평문));
}
// 12-07 GC13 · GB8: 쪽 나무 구조 — /Type /Catalog · /Type /Pages · /Kids · /Type /Page(평문 + 풀린 ObjStm)
function 쪽구조(buf) {
  const 평문 = buf.toString('latin1');
  const 글 = `${평문}\n${풀린흐름(buf, 평문)}`;
  return {
    catalog: /\/Type\s*\/Catalog\b/.test(글),
    pages: /\/Type\s*\/Pages\b/.test(글),
    // 12-07 GD10: 빈 /Kids []는 쪽 나무가 아니다 · 간접 참조 /Kids N 0 R은 허용
    kids: /\/Kids\s*(?:\[(?!\s*\])|\d+\s+\d+\s+R)/.test(글),
    page: /\/Type\s*\/Page(?![s\w])/.test(글),
  };
}

/** PDF 한 개 실물 검사 → [{ level, code, message }] */
function PDF검사(file) {
  const 이름 = path.basename(file);
  let st;
  try { st = fs.statSync(file); } catch { return [{ level: FIX, code: 'resource-pdf-invalid', message: `${이름}을 못 읽었다` }]; }
  if (st.size < 최소바이트) return [{ level: FIX, code: 'resource-pdf-invalid', message: `${이름}이 ${st.size}바이트다(1KB 미만 — 굽기가 끊겼다). node tools/자료PDF.js로 다시 굽는다` }];
  const out = [];
  if (st.size > 최대바이트) out.push({ level: LOOK, code: 'resource-pdf-size', message: `${이름}이 ${(st.size / 1048576).toFixed(1)}MB다(25MB 넘음 — 휴대폰에서 받기 무겁다). 그림을 줄여 다시 굽는다` });
  let buf, 꼬리 = null;
  try {
    if (st.size > 읽기한도) {
      // 12-07 GC11: 아주 큰 PDF도 머리 8바이트와 끝 2048바이트는 읽어 %%EOF를 본다
      const fd = fs.openSync(file, 'r');
      try {
        buf = Buffer.alloc(8); fs.readSync(fd, buf, 0, 8, 0);
        꼬리 = Buffer.alloc(2048); fs.readSync(fd, 꼬리, 0, 2048, st.size - 2048);
      } finally { fs.closeSync(fd); }
    } else buf = fs.readFileSync(file);
  } catch { return [...out, { level: FIX, code: 'resource-pdf-invalid', message: `${이름}을 못 읽었다` }]; }
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') return [...out, { level: FIX, code: 'resource-pdf-invalid', message: `${이름}의 머리가 %PDF-가 아니다(PDF가 아니거나 깨졌다)` }];
  if (st.size > 읽기한도) {
    if (!꼬리.toString('latin1').includes('%%EOF')) out.push({ level: FIX, code: 'resource-pdf-invalid', message: `${이름} 끝에 %%EOF가 없다(굽기 도중 끊긴 손상 PDF)` });
    else out.push({ level: LOOK, code: 'resource-pdf-unscanned', message: `${이름}이 ${(st.size / 1048576).toFixed(0)}MB라 쪽 구조를 끝까지 보지 못했다 — PDF를 직접 열어 쪽이 다 있는지 본다` });
    return out;
  }
  if (!buf.subarray(Math.max(0, buf.length - 2048)).toString('latin1').includes('%%EOF')) { out.push({ level: FIX, code: 'resource-pdf-invalid', message: `${이름} 끝에 %%EOF가 없다(굽기 도중 끊긴 손상 PDF)` }); return out; }
  const 구조 = 쪽구조(buf);
  const 빠짐 = [구조.catalog || '/Type /Catalog', 구조.pages || '/Type /Pages', 구조.kids || '/Kids', 구조.page || '/Type /Page'].filter((x) => x !== true);
  if (!구조.page) out.push({ level: FIX, code: 'resource-pdf-invalid', message: `${이름}에 쪽(/Type /Page)이 하나도 없다(빈 PDF)` });
  else if (빠짐.length) out.push({ level: FIX, code: 'resource-pdf-invalid', message: `${이름}의 쪽 나무 구조가 깨졌다(${빠짐.join(' · ')} 없음) — node tools/자료PDF.js로 다시 굽는다` });
  return out;
}

// 멀쩡한 PDF가 이미 있을 때 내리는 자료PDF.js 검사하기 오류 — 그림 누락(Git 밖 재료)과 순수 글자 수 초과만
const 그림누락식 = /^(?:전후\.(?:전|후)|단계 \d+)\.그림: 그림이 없다\(/;
const 글자수초과식 = /^(?:제목|도구이름|전후\.(?:전|후)\.설명|전후\.숫자\.(?:값|설명|단위)|단계 \d+\.문장|프롬프트(?: \d+\.(?:본문|제목|바꿀곳))?|시도\.메모|도구\.(?:설치\.(?:명령|설명)|라이선스|무거움)):.*까지/;

function 목록(dir) { try { return fs.readdirSync(dir); } catch { return []; } }

/**
 * resourcePdfFindings(bundle, opts) — bundle: { dir, prep }. opts: { skipResourcePdf, 검사하기 }
 * 돌려줌: [{ level, code, where, message }]
 */
function resourcePdfFindings(bundle, opts = {}) {
  if (자료PDF끔(opts) || !bundle || !bundle.dir) return [];
  const 게시 = path.join(bundle.dir, '게시');
  const jsonFile = path.join(게시, '자료.json');
  const 있음json = fs.existsSync(jsonFile);
  const pdfs = 목록(게시).filter((f) => /^자료_.+\.pdf$/i.test(f)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((f) => path.join(게시, f));
  const prep자료 = bundle.prep && bundle.prep.자료;
  const 자료칸 = prep자료 && typeof prep자료 === 'object' && !Array.isArray(prep자료) ? prep자료 : null;
  const 지정PDF글 = 자료칸 && typeof 자료칸.PDF === 'string' ? 자료칸.PDF.trim() : '';
  // Fable 설계 검토 #1: 준비.json 「자료」가 PDF(또는 자료.json 본문)를 적었는데 둘 다 없으면 누락이다(.md 본문만 적은 옛 편은 PDF를 기대하지 않는다)
  const PDF기대 = Boolean(지정PDF글 || (자료칸 && typeof 자료칸.본문 === 'string' && /\.json$/i.test(자료칸.본문.trim())));
  const 판단 = 판단표(bundle.prep);
  const raw = [];
  const add = (level, code, where, message) => raw.push({ level, code, where, message });
  // 12-07 GD14: 어느 길로 끝나든 「자료PDF판단」을 같은 자리에서 적용한다
  const 마무리 = () => raw.flatMap((f) => {
    const 까닭 = f.code !== 'resource-pdf-privacy' ? (판단[f.code] || 판단['전체']) : null;
    if (!까닭) return [f];
    if (f.level === FIX) return [{ ...f, level: LOOK, message: `${f.message} · 「자료PDF판단」: ${까닭}` }];
    return [{ ...f, level: 기록, message: `${f.message} · 「자료PDF판단」: ${까닭}` }];
  });

  if (!있음json && !pdfs.length) {
    if (PDF기대) add(FIX, 'resource-pdf-invalid', '게시/자료.json · 게시/자료_*.pdf', '준비.json 「자료」에는 자료 PDF가 적혀 있는데 게시/자료.json도 자료_*.pdf도 없다 — 자료.json을 쓰고 node tools/자료PDF.js로 굽는다');
    return 마무리();
  }

  let 글 = '';
  let 자료;
  let 자료읽힘 = false;
  if (있음json) {
    try { 글 = fs.readFileSync(jsonFile, 'utf8'); } catch { /* 아래에서 */ }
    // 12-07 GD13: 예외 글의 개인 경로 · 비밀 토큰을 가린 뒤 싣는다
    try { 자료 = JSON.parse(글.replace(/^﻿/, '')); 자료읽힘 = true; } catch (e) { add(FIX, 'resource-pdf-schema', '게시/자료.json', `자료.json을 JSON으로 못 읽었다(${가리기(String(e && e.message || e).split('\n')[0]).slice(0, 120)})`); }
    // 12-07 CD1 · GD11: 개인정보 검사를 PDF 실물 검사보다 먼저 한다(PDF 검사가 멈춰도 privacy는 남는다)
    const 상태 = { 깊이초과: false };
    const 샘 = 개인정보찾기깊이(글, 자료읽힘 ? 자료 : undefined, 상태);
    if (샘.length) add(FIX, 'resource-pdf-privacy', '게시/자료.json', `자료.json에 ${샘.join(' · ')}가 있다 — 공개 저장소 · PDF에 남지 않게 편 폴더 기준 상대 경로로 바꾸고 비밀값은 지운다`);
    if (상태.깊이초과) add(FIX, 'resource-pdf-privacy', '게시/자료.json', `자료.json 중첩이 ${최대깊이}단계를 넘어 개인정보 검사를 끝까지 못 했다 — 중첩을 줄인다`);
  }
  const 자료객체 = 자료읽힘 && 자료 !== null && typeof 자료 === 'object' && !Array.isArray(자료);
  // 12-07 GC14: 자료.json이 있으면 tools/자료PDF.js 기본출력(자료_<편이름>.pdf)이 지금 편의 PDF다(자료.json을 못 읽으면 기대 이름을 모르니 모든 PDF를 본다)
  let 기대pdf = null;
  if (있음json && 자료객체) {
    try {
      const { 기본출력 } = require('../자료PDF.js');
      기대pdf = 기본출력(jsonFile, 자료);
    } catch { 기대pdf = null; }
    if (!기대pdf) {
      const 편 = path.basename(bundle.dir).match(/^(?:synkbrief|yuhobuilds)_(.+)_\d{8}$/);
      기대pdf = path.join(게시, `자료_${자료.편이름 ? String(자료.편이름) : 편 ? 편[1] : path.basename(bundle.dir)}.pdf`);
    }
  }
  // 12-07 GD9: 준비.json 「자료」.PDF가 구체 경로를 적었으면 그 파일이 실제 있는지 직접 본다(다른 옛 자료_*.pdf로 통과하지 않게)
  let 지정pdf = null;
  if (지정PDF글) {
    const 후보 = [path.resolve(bundle.dir, '..', '..', '..', 지정PDF글), path.resolve(bundle.dir, 지정PDF글), path.resolve(게시, 지정PDF글)];
    지정pdf = 후보.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null;
    if (!지정pdf) add(FIX, 'resource-pdf-invalid', `게시/${path.basename(지정PDF글)}`, `준비.json 「자료」.PDF가 가리키는 ${path.basename(지정PDF글)}가 없다 — node tools/자료PDF.js <편>/게시/자료.json으로 굽거나 「자료」.PDF를 고친다`);
    else if (!기대pdf) 기대pdf = 지정pdf;
  }
  const 기대있음 = 기대pdf ? pdfs.some((f) => 같은이름(f, 기대pdf)) || (지정pdf !== null && 같은이름(지정pdf, 기대pdf)) : false;
  const 검사대상 = 지정pdf && !pdfs.some((f) => 같은이름(f, 지정pdf) && path.dirname(f) === path.dirname(지정pdf)) ? [...pdfs, 지정pdf] : pdfs;

  // PDF 실물 — 멀쩡한 PDF가 이미 구워졌으면 굽기 재료 그림이 빠진 것(보관 정책상 Git 밖 미디어)은 다시 구울 때만 필요하다
  const pdf걸림 = 검사대상.map((f) => {
    try { return { f, 걸림: PDF검사(f) }; } catch (e) {
      return { f, 걸림: [{ level: FIX, code: 'resource-pdf-invalid', message: `${path.basename(f)} 검사가 멈췄다(${가리기(String(e && e.message || e).split('\n')[0]).slice(0, 120)}) — 다시 굽는다` }] };
    }
  });
  const 멀쩡함 = (x) => x.걸림.every((y) => y.level !== FIX && y.code !== 'resource-pdf-unscanned');
  const 기대걸림 = 기대pdf ? pdf걸림.filter((x) => 같은이름(x.f, 기대pdf)) : [];
  const pdf멀쩡 = 기대pdf
    ? 기대있음 && 기대걸림.length > 0 && 기대걸림.every(멀쩡함)
    : pdfs.length > 0 && pdf걸림.every(멀쩡함);

  // ③ 최신성 — 12-07 CD2: 자료.json이 PDF보다 새로우면 멀쩡한 PDF 기반 하향을 하지 않는다
  let 낡음 = false;
  if (있음json && pdfs.length && (!기대pdf || 기대있음)) {
    try {
      const jm = fs.statSync(jsonFile).mtimeMs;
      const 기대실물 = 기대pdf ? (pdfs.find((f) => 같은이름(f, 기대pdf)) || 지정pdf || 기대pdf) : null;
      const pm = 기대실물 ? fs.statSync(기대실물).mtimeMs : Math.max(...pdfs.map((f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } }));
      낡음 = jm > pm + 1000;
    } catch { /* 시각을 못 읽으면 넘어간다 */ }
  }
  const 내림 = pdf멀쩡 && !낡음;

  if (있음json) {
    // 12-07 GC10: 객체가 아닌 자료(null · 배열 · 수 · 글)는 꼴 오류
    if (자료읽힘 && !자료객체) add(FIX, 'resource-pdf-schema', '게시/자료.json', `자료.json이 객체가 아니다(${자료 === null ? 'null' : Array.isArray(자료) ? '배열' : typeof 자료}) — { 채널, 제목, … } 꼴로 쓴다`);
    if (자료객체) {
      // 12-07 GC15 · CC2: 검사하기를 불러오거나 부르다 멈춰도 이미 모은 차단 지적(privacy 등)은 그대로 두고 확인할 것 한 줄을 덧붙인다
      let r = { 오류: [], 주의: [] };
      try {
        const 검사하기 = opts.검사하기 || require('../자료PDF.js').검사하기;
        r = 검사하기(자료, 게시) || r;
      } catch (e) {
        r = { 오류: [], 주의: [] };
        add(LOOK, 'resource-pdf-schema-error', '게시/자료.json', `자료.json 검사하기가 멈췄다(${가리기(String(e && e.message || e).split('\n')[0]).slice(0, 120)}) — 자료.json과 PDF를 직접 열어 본다`);
      }
      for (const m of Array.isArray(r.오류) ? r.오류 : []) {
        const 글줄 = 가리기(String(m));
        if (내림 && 그림누락식.test(글줄)) add(기록, 'resource-pdf-schema', '게시/자료.json', `${글줄} — 이미 구운 PDF는 멀쩡하다(다시 구울 때만 그림이 필요하다)`);
        else if (내림 && 글자수초과식.test(글줄)) add(LOOK, 'resource-pdf-warn', '게시/자료.json', `${글줄} — 이미 구운 PDF는 멀쩡하다(다시 구울 때 줄인다)`);
        else add(FIX, 'resource-pdf-schema', '게시/자료.json', 글줄);
      }
      for (const m of Array.isArray(r.주의) ? r.주의 : []) add(LOOK, 'resource-pdf-warn', '게시/자료.json', 가리기(String(m)));
    }
    if (!pdfs.length && !지정pdf) add(FIX, 'resource-pdf-invalid', '게시/자료_*.pdf', '자료.json은 있는데 자료_*.pdf가 없다 — node tools/자료PDF.js <편>/게시/자료.json으로 굽는다');
    else if (기대pdf && !기대있음) add(FIX, 'resource-pdf-invalid', `게시/${path.basename(기대pdf)}`, `자료.json이 가리키는 ${path.basename(기대pdf)}가 없다(다른 이름의 옛 자료_*.pdf만 있다) — node tools/자료PDF.js <편>/게시/자료.json으로 굽는다`);
  }
  for (const { f, 걸림 } of pdf걸림) for (const x of 걸림) add(x.level, x.code, `게시/${path.basename(f)}`, x.message);
  if (낡음) add(LOOK, 'resource-pdf-stale', '게시/자료.json', `자료.json이 ${기대pdf ? path.basename(기대pdf) : 'PDF'}보다 나중에 고쳐졌다 — PDF를 다시 굽지 않았으면 node tools/자료PDF.js로 다시 굽는다`);
  return 마무리();
}

module.exports = { resourcePdfFindings, PDF검사, 쪽수, 쪽구조, 풀린흐름, 가리기, 개인정보찾기, 개인정보찾기깊이, 자료PDF끔, 최소바이트, 최대바이트 };
