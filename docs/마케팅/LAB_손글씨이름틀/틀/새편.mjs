#!/usr/bin/env node
// LAB 손글씨이름 한 편 세우기(2026-12-07) — 09:00 몽골 칸 「몽골 이름 → 한글 손글씨」 전용 편틀.
//
//   node docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs <편 폴더> --이름 <몽골이름> [--한글 <한글>] [--슬롯 YYYY-MM-DD]
//        [--다음이름] [--후보파일 <경로>] [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기 | --보충] [--실행] [--json]
//
// 기본은 미리 보기(아무것도 쓰지 않는다). --실행이면 쓴다.
// --다음이름: tools/손글씨이름수집.js 「다음후보」에서 아직 만들지 않은 1순위 이름 · 한글을 가져온다(댓글 요청 순).
// --이름만 주면 tools/lib/몽골이름한글.js로 한글 · 음절을 만든다. 안전 필터(LAB.md 43줄 — 전체 이름 · 유명인 · 연락처 등)에 걸리면 멈춘다.
//
// 만드는 것(편 폴더 아래):
//   remotion/        — 틀 원천(이 폴더의 remotion/ — 첫 편 LAB_몽골이름한글2_mn_20261207의 검증된 한글 획순 엔진) 사본,
//                      src/name/config.ts(이번 편 { mongolian, hangul, syllables, slotDate }), .gitignore(node_modules · out),
//                      public/fonts(docs/브랜드_폰트에서 — 틀에는 글꼴을 두지 않는다), node_modules(tools/새편.js 부품 자리가 깔려 있으면 junction)
//   기획.md          — 18~20초 기획표 초안
//   게시/준비.json   — LAB · 손글씨이름 · 09:00(KST) 4계정 판 + lab-telegram 빠진판 · 「손글씨이름」 칸(이름 · 한글 · 음절)
//   검문/대본_mn.txt — 몽골어 해설 초안(원어민 검문 전)
// 이미 있는 게시/준비.json은 --덮어쓰기 없이 덮지 않는다(미리 보기도 멈춘다 — fail-closed).
// 그 밖에 이미 있는 파일(remotion/* · config.ts · .gitignore · 기획.md · 대본 등)도 --덮어쓰기 없이는 덮지 않는다 —
//   미리 보기는 「덮어쓸것」으로 알리고, --실행은 아무것도 쓰지 않고 멈춘다(2026-12-07 교차 검수 GA1 · CA2 · CA5).
// --실행은 os.tmpdir()/synk-template-locks/ 아래 OS잠금으로 편 폴더를(--다음이름이면 후보 장부도) 잠근다(GA2 · GA8). 잠금 열쇠는 실경로다.
// --보충: 빠진 파일(틀 원천 · 글꼴 · 정적 자산)만 채운다 — 이미 있는 config.ts · 기획.md · 검문/대본_mn.txt · 게시/준비.json은 절대 건드리지 않는다(2026-12-07 GA1 · CA2).
// --실행은 모든 쓰기 자리를 먼저 검증하고(상위가 파일이거나 링크가 편 폴더 밖이면 멈춤), 임시 파일 → 바꿔 끼우기로 쓴다.
//   덮어쓰기가 아니면 그 사이 생긴 파일도 덮지 않고, 중간에 실패하면 놓은 파일을 걷고 옛 파일을 되돌린다(GA3 · GA4).
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
export const 틀폴더 = path.dirname(fileURLToPath(import.meta.url));
export const 뿌리 = path.resolve(틀폴더, '..', '..', '..', '..');
const 원천 = path.join(틀폴더, 'remotion');
const 이름한글 = require(path.join(뿌리, 'tools', 'lib', '몽골이름한글.js'));
const 수집 = require(path.join(뿌리, 'tools', '손글씨이름수집.js'));
const { OS잠금 } = require(path.join(뿌리, 'tools', 'lib', 'OS잠금.js'));

export const 계정들 = Object.freeze(['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
export const 칸시각 = '09:00:00+09:00';
// 틀 원천에서 그대로 찍는 파일(.gitignore · 글꼴 · config.ts는 여기서 따로 만든다)
export const 틀파일들 = Object.freeze([
  'package.json', 'remotion.config.ts', 'tsconfig.json',
  'src/index.ts', 'src/Root.tsx', 'src/lib/fonts.ts',
  'src/film/geo.ts', 'src/film/hangul.ts', 'src/film/timeline.ts',
  'src/name/Film.tsx', 'src/name/timeline.ts',
]);
export const 기트무시 = 'node_modules\nout/\n';
// 첫 편(이 틀 엔진의 원본)의 public/ — Film.tsx가 읽는 정적 자산을 여기서 복사한다(없으면 남은일에 빠진 목록)
export const 자산원천기본 = path.join(뿌리, 'docs', '마케팅', 'LAB_몽골이름한글2_mn_20261207', 'remotion', 'public');
export const 정적자산 = Object.freeze([
  'img/desk.jpg', 'img/marker.png', 'bgm.wav', 'sfx/pencil_a.wav', 'sfx/pencil_b.wav',
  'sfx_cc0/pop.wav', 'sfx_cc0/sparkle.wav', 'sfx_cc0/whoosh.wav', 'sfx_cc0/chime.wav',
]);
/** 편마다 새로 받는 소리(정적 자산 밖) — vo/pick/s1~sN.wav · full.wav · vo_mn 3줄 */
export const 편소리 = (n) => [...Array.from({ length: n }, (_, k) => `vo/pick/s${k + 1}.wav`), 'vo/pick/full.wav', 'vo_mn/mn_hook.wav', 'vo_mn/mn_rule.wav', 'vo_mn/mn_cta.wav'];

class 편틀오류 extends Error {}
export { 편틀오류 };

// ── 안전 쓰기(2026-12-07 GA3 · GA4 · GB3 · GB5) ──
const 경로열쇠 = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
/** 있는 가장 가까운 상위까지 realpath로 풀고 나머지 마디를 잇는다 — 정션 · 심볼릭 링크를 거친 경로도 실제 자리와 같은 값이 된다 */
export function 실경로(p) {
  const 절대 = path.resolve(p);
  const 남은 = [];
  let 지금 = 절대;
  for (;;) {
    try { return path.join(fs.realpathSync.native(지금), ...남은.reverse()); } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; }
    const 위 = path.dirname(지금);
    if (위 === 지금) return 절대;
    남은.push(path.basename(지금));
    지금 = 위;
  }
}
/** 대상이 뿌리 안(같은 자리 포함)인가 — 「..보관」 같은 이름은 밖으로 치지 않는다(GA8) */
export function 안쪽인가(뿌리자리, 대상) {
  const 상대 = path.relative(경로열쇠(뿌리자리), 경로열쇠(대상));
  return 상대 === '' || (상대 !== '..' && !상대.startsWith(`..${path.sep}`) && !path.isAbsolute(상대));
}
/**
 * 쓰기 · 지우기 대상(편 폴더 기준 상대 경로)을 쓰기 전에 모두 검증한다 — 상위 마디가 일반 파일이거나,
 * 심볼릭 링크 · 정션이 편 폴더 밖을 가리키거나, 대상 자리가 폴더 · 밖을 가리키는 링크면 아무것도 쓰지 않고 멈춘다.
 */
export function 쓰기대상검증(편폴더, 안들) {
  const 편 = path.resolve(편폴더);
  if (fs.existsSync(편) && !fs.statSync(편).isDirectory()) throw new 편틀오류(`편 폴더 자리가 폴더가 아니다: ${path.basename(편)}`);
  const 편실 = 실경로(편);
  for (const 안 of 안들) {
    const 마디 = 안.split('/').filter(Boolean);
    let 지금 = 편;
    for (let i = 0; i < 마디.length; i++) {
      지금 = path.join(지금, 마디[i]);
      const 끝 = i === 마디.length - 1;
      let st;
      try { st = fs.lstatSync(지금); } catch (e) { if (e.code === 'ENOENT') break; throw e; }
      if (st.isSymbolicLink()) {
        let 실;
        try { 실 = fs.realpathSync.native(지금); } catch { throw new 편틀오류(`끊어진 링크 자리에는 쓰지 않는다: ${안}`); }
        if (!안쪽인가(편실, 실)) throw new 편틀오류(`링크(정션)가 편 폴더 밖을 가리킨다 — 쓰지 않는다: ${마디.slice(0, i + 1).join('/')}`);
        st = fs.statSync(지금);
      }
      if (!끝 && !st.isDirectory()) throw new 편틀오류(`쓰기 대상의 상위가 폴더가 아니다(일반 파일): ${마디.slice(0, i + 1).join('/')}`);
      if (끝 && st.isDirectory()) throw new 편틀오류(`파일 자리에 폴더가 있다 — 지우지 않는다: ${안}`);
    }
    if (!안쪽인가(편실, 실경로(path.join(편, ...마디)))) throw new 편틀오류(`쓰기 대상이 편 폴더 밖이다: ${안}`);
  }
}
/**
 * 계획([[상대경로, 내용]…])을 임시 파일에 모두 쓴 뒤 바꿔 끼운다. 덮어쓰기가 거짓이면 이미 있는 자리를 절대 덮지 않고(하드링크 · COPYFILE_EXCL),
 * 참이면 옛 파일을 백업해 두고 바꾼다. 지울것(상대경로)도 백업으로 옮긴다. 중간에 하나라도 실패하면 이번에 놓은 파일을 걷고
 * 백업을 제자리로 돌린 뒤(새로 만든 폴더도 걷는다) 오류를 다시 던진다. 시험고리(안)는 시험이 중간 실패를 끼우는 자리다.
 */
export function 원자쓰기(편폴더, 계획, { 덮어쓰기 = false, 지울것 = [], 시험고리 = null } = {}) {
  const 편 = path.resolve(편폴더);
  const 꼬리 = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const 만든폴더 = [];
  const 임시들 = [];
  const 한일 = [];
  const 자리 = (안) => path.join(편, ...안.split('/'));
  const 곁 = (f, 끝) => path.join(path.dirname(f), `.${path.basename(f)}.${꼬리}.${끝}`);
  try {
    const 준비된 = 계획.map(([안, 내용]) => {
      const f = 자리(안);
      const 첫 = fs.mkdirSync(path.dirname(f), { recursive: true });
      if (첫) 만든폴더.push(첫);
      const 임시 = 곁(f, 'tmp');
      fs.writeFileSync(임시, 내용, { flag: 'wx' });
      임시들.push(임시);
      return { 안, f, 임시 };
    });
    for (const { 안, f, 임시 } of 준비된) {
      if (시험고리) 시험고리(안);
      const 일 = { f, 백업: null, 놓음: false };
      한일.push(일);
      if (덮어쓰기) {
        if (fs.existsSync(f)) { 일.백업 = 곁(f, 'bak'); fs.renameSync(f, 일.백업); }
        fs.renameSync(임시, f);
        일.놓음 = true;
      } else {
        try { fs.linkSync(임시, f); } catch (e) {
          if (e.code === 'EEXIST') throw new 편틀오류(`그 사이 다른 실행이 만든 파일 — 덮지 않는다: ${안}`);
          try { fs.copyFileSync(임시, f, fs.constants.COPYFILE_EXCL); } catch (e2) { if (e2.code === 'EEXIST') throw new 편틀오류(`그 사이 다른 실행이 만든 파일 — 덮지 않는다: ${안}`); throw e2; }
        }
        일.놓음 = true;
        fs.rmSync(임시, { force: true });
      }
    }
    for (const 안 of 지울것) {
      const f = 자리(안);
      if (!fs.existsSync(f)) continue;
      const 일 = { f, 백업: 곁(f, 'bak'), 놓음: false };
      fs.renameSync(f, 일.백업);
      한일.push(일);
    }
  } catch (e) {
    for (const 일 of 한일.reverse()) {
      try { if (일.놓음) fs.rmSync(일.f, { force: true }); if (일.백업) fs.renameSync(일.백업, 일.f); } catch { /* 되돌리기는 끝까지 이어 간다 */ }
    }
    for (const 임시 of 임시들) fs.rmSync(임시, { force: true });
    // 이번에 만든 폴더는 비어 있을 때만 걷는다 — 그 사이 다른 실행이 넣은 파일은 지우지 않는다
    const 빈폴더걷기 = (d) => {
      let 들 = [];
      try { 들 = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const x of 들) if (x.isDirectory()) 빈폴더걷기(path.join(d, x.name));
      try { fs.rmdirSync(d); } catch { /* 비어 있지 않으면 둔다 */ }
    };
    for (const d of 만든폴더.reverse()) 빈폴더걷기(d);
    throw e;
  }
  for (const 일 of 한일) if (일.백업) fs.rmSync(일.백업, { force: true });
  for (const 임시 of 임시들) fs.rmSync(임시, { force: true });
}


const 코드포인트 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const 날짜꼴 = /^\d{4}-\d{2}-\d{2}$/;
/** 실제 달력 날짜인가(2026-02-30 같은 없는 날은 거짓) */
export const 달력날짜인가 = (s) => { if (typeof s !== 'string' || !날짜꼴.test(s)) return false; const t = new Date(`${s}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s; };
const 날짜더하기 = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const 오늘KST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const 폴더날짜 = (이름) => { const m = /_(\d{4})(\d{2})(\d{2})$/.exec(이름); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const posix = (p) => p.split(path.sep).join('/');

/** 편 안 파일을 준비.json에 적을 경로 — 저장소 안이면 저장소 기준, 밖(시험 · 임시)이면 docs/마케팅/<편>/… 꼴 */
function 적을경로(편폴더, 안) {
  const 상대 = path.relative(뿌리, 편폴더);
  const 안쪽 = 상대 !== '' && 안쪽인가(뿌리, 편폴더); // 「..보관」 같은 이름을 밖으로 치지 않는다(GA8)
  return 안쪽 ? posix(path.join(상대, 안)) : `docs/마케팅/${path.basename(편폴더)}/${안}`;
}

// 한글 자모 — 엔진(src/film/hangul.ts)이 획을 아는 자모인지 미리 본다(모르면 렌더 때 「획을 적지 않은 자모」로 멈춘다)
const 초성표 = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const 중성표 = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const 종성표 = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const 아래모음 = 'ㅗㅛㅜㅠㅡ';
export function 자모나누기(음절) {
  const c = 음절.codePointAt(0) - 0xac00;
  if ([...음절].length !== 1 || c < 0 || c > 11171) return null;
  return { 초성: 초성표[Math.floor(c / 588)], 중성: 중성표[Math.floor((c % 588) / 28)], 종성: 종성표[c % 28] };
}
/**
 * 엔진이 아는 자모(hangul.ts JAMO 표의 열쇠)와 견줘 렌더 전에 고칠 자리를 낸다.
 * 겹받침은 엔진 CLUSTER 표가 두 자음으로 나누면 그 두 자음을 본다(표에 없으면 겹받침 자체가 모르는 자모).
 * 아래 모음 + 받침 꼴은 엔진 layout이 「아래 모음 + 받침 꼴은 아직 없다」로 멈출 때만 없는 꼴이다.
 */
export function 획점검(음절들, { 엔진글 = fs.readFileSync(path.join(원천, 'src', 'film', 'hangul.ts'), 'utf8') } = {}) {
  const 표 = /const JAMO[^{]*\{([\s\S]*?)\n\};/.exec(엔진글);
  // 획이 하나도 없는 자모(「ㄱ: []」)는 아는 자모로 치지 않는다 — 렌더하면 빈 칸이 된다(2026-12-07 GC18)
  const 빈 = new Set(표 ? [...표[1].matchAll(/^\s{2}([ㄱ-ㅣ]):\s*\[\s*\]/gm)].map((m) => m[1]) : []);
  const 아는 = new Set(표 ? [...표[1].matchAll(/^\s{2}([ㄱ-ㅣ]):/gm)].map((m) => m[1]).filter((k) => !빈.has(k)) : []);
  const 겹표 = /const CLUSTER[^{]*\{([\s\S]*?)\n\};/.exec(엔진글);
  const 겹 = new Map(겹표 ? [...겹표[1].matchAll(/^\s{2}([ㄱ-ㅣ]):\s*\['([ㄱ-ㅣ])',\s*'([ㄱ-ㅣ])'\]/gm)].map((m) => [m[1], [m[2], m[3]]]) : []);
  const 아래받침없음 = /아래 모음 \+ 받침 꼴은 아직 없다/.test(엔진글);
  const 모름 = new Set();
  const 꼴 = [];
  for (const s of 음절들) {
    const j = 자모나누기(s);
    if (!j) continue;
    const 받침들 = j.종성 && !아는.has(j.종성) && 겹.has(j.종성) ? 겹.get(j.종성) : [j.종성];
    for (const k of [j.초성, j.중성, ...받침들]) if (k && !아는.has(k)) 모름.add(k);
    if (아래받침없음 && j.종성 && 아래모음.includes(j.중성)) 꼴.push(s);
  }
  return { 모르는자모: [...모름].sort(코드포인트), 없는꼴: 꼴 };
}

// 몽골어 음절 묶음(화면 알약 「Монгол хэлээр N үе」) — 모음 덩이(겹모음 · 장모음은 하나)마다 한 음절, 사이 자음은 마지막 하나만 뒤 음절로 보낸다. 초안이다
const 몽골모음 = /[аэиоуөүеёюяыАЭИОУӨҮЕЁЮЯЫ]/;
const 반모음 = /[яеёюЯЕЁЮ]/; // 모음 뒤의 я · е · ё · ю는 й + 모음 — 새 음절을 연다(Ба-яр)
export function 몽골음절(이름) {
  const 조각들 = [];
  for (const 낱 of String(이름).split('-')) {
    const 글 = [...낱];
    const 덩이 = [];
    for (let i = 0; i < 글.length;) {
      if (몽골모음.test(글[i])) { let j = i + 1; while (j < 글.length && 몽골모음.test(글[j]) && !반모음.test(글[j])) j++; 덩이.push([i, j]); i = j; } else i++;
    }
    if (!덩이.length) { 조각들.push(낱); continue; }
    let 시작 = 0;
    덩이.forEach(([a, b], k) => {
      if (k === 덩이.length - 1) { 조각들.push(글.slice(시작).join('')); return; }
      const 끝 = Math.max(b, 덩이[k + 1][0] - 1); // 사이 자음은 마지막 하나만 다음 음절로
      조각들.push(글.slice(시작, 끝).join(''));
      시작 = 끝;
    });
  }
  return 조각들.filter(Boolean);
}

/**
 * 한글 음절마다 그 소리의 키릴 조각(화면의 「소리 출처」 초안) — Батбаяр → ['ба', 'т', 'ба', 'я', 'р'] (2026-12-07 GA12).
 * 키릴을 「자음 + 모음 덩이」 · 홀로 남은 자음 · 홀로 선 모음 조각으로 나눈 뒤, 한글 음절 하나에 조각 하나를 대고
 * 받침이 있는 음절은 바로 뒤의 홀자음 조각을 붙인다. 조각이 남으면 마지막 음절에 붙이고, 모자라면 한글 음절을 그대로 둔다. 초안이다.
 */
export function 키릴조각(이름, 음절들) {
  // 하이픈 이름(Мөнх-Эрдэнэ)은 파트마다 따로 조각을 나눈다 — 조각이 파트 경계를 넘어 「хэ」처럼 붙지 않는다(2026-12-07 GA5)
  const 모음 = /[аэиоуөүеёюяы]/;
  const 조각 = [];
  String(이름).toLowerCase().split('-').forEach((파트, 몇째) => {
    const 글 = [...파트.replace(/[^а-яёөү]/g, '')];
    const 첫 = 조각.length;
    for (let i = 0; i < 글.length;) {
      const c = 글[i];
      if (/[ьъ]/.test(c)) { if (조각.length > 첫) 조각[조각.length - 1].글 += c; i++; continue; }
      if (모음.test(c)) {
        let j = i + 1;
        while (j < 글.length && 모음.test(글[j]) && !반모음.test(글[j])) j++;
        조각.push({ 글: 글.slice(i, j).join(''), 홀자음: false, 파트: 몇째 }); i = j; continue;
      }
      if (i + 1 < 글.length && 모음.test(글[i + 1])) {
        let j = i + 2;
        while (j < 글.length && 모음.test(글[j]) && !반모음.test(글[j])) j++;
        조각.push({ 글: 글.slice(i, j).join(''), 홀자음: false, 파트: 몇째 }); i = j; continue;
      }
      조각.push({ 글: c, 홀자음: true, 파트: 몇째 }); i++;
    }
  });
  const 결과 = [];
  let p = 0;
  for (const s of 음절들) {
    if (p >= 조각.length) { 결과.push(s); continue; }
    const 앞 = 조각[p++];
    let 글조각 = 앞.글;
    const j = 자모나누기(s);
    // 받침은 같은 파트의 바로 뒤 홀자음만 붙인다(다음 파트 첫 자음을 끌어오지 않는다)
    if (j && j.종성 && p < 조각.length && 조각[p].홀자음 && 조각[p].파트 === 앞.파트) 글조각 += 조각[p++].글;
    결과.push(글조각);
  }
  if (p < 조각.length && 결과.length) 결과[결과.length - 1] += 조각.slice(p).map((x) => x.글).join('');
  return 결과;
}

/** 몽골어에 없던 음절 — 받침 없이 ㅡ가 붙어 새로 생긴 음절(Батбаяр → 바「트」바야「르」) */
export const 새음절인가 = (음절) => { const j = 자모나누기(음절); return Boolean(j && j.중성 === 'ㅡ' && !j.종성 && j.초성 !== 'ㅇ'); };

export function 설정글({ mongolian, hangul, syllables, slotDate }) {
  const hot = syllables.map(새음절인가);
  const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  const 줄 = (a) => `[${a.map(q).join(', ')}]`;
  const 규칙 = hot.some(Boolean) ? ['Зарим гийгүүлэгч', 'тусдаа нэг үе болно!'] : ['Үе бүр', 'нэг нүдэнд бичигдэнэ!'];
  return `// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/name/config.ts).
// mnSyllables · pieces · rule · vo는 초안이다 — 원어민 검문과 TTS 실측 뒤 고친다.
export type NameConfig = {
  mongolian: string;
  hangul: string;
  syllables: string[];
  slotDate: string;
  mnSyllables: string[];
  pieces: string[];
  hot: boolean[];
  sylIds: string[];
  rule: string[];
  vo: { hook: number; syl: number[]; full: number; rule: number; cta: number };
  theme?: number;
};

export const CONFIG: NameConfig = {
  mongolian: ${q(mongolian)},
  hangul: ${q(hangul)},
  syllables: ${줄(syllables)},
  slotDate: ${q(slotDate)},
  mnSyllables: ${줄(몽골음절(mongolian))},
  pieces: ${줄(키릴조각(mongolian, syllables))},
  hot: [${hot.join(', ')}],
  sylIds: ${줄(syllables.map((_, k) => `s${k + 1}`))},
  rule: ${줄(규칙)},
  vo: { hook: 2.8, syl: [${syllables.map(() => '0.48').join(', ')}], full: 1.4, rule: 4.6, cta: 4.0 },
};
`;
}

function 기획글({ 편이름, 이름, 한글, 음절, 슬롯, 출처, 획, 편폴더 }) {
  const n = 음절.length;
  const 편길 = 적을경로(편폴더, '').replace(/\/$/, '');
  const 원천길 = posix(path.relative(뿌리, 자산원천기본));
  return `# ${편이름} — 손글씨이름(몽골 09:00 칸)

- 형식: 손글씨이름 · 칸: ${슬롯} 09:00(KST) · 목표 길이 18~20초
- 이름: ${이름} → ${한글} (${n}음절: ${음절.join(' · ')}) · 한글 표기 출처: ${출처}
- 틀: docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs (엔진: 첫 편 LAB_몽골이름한글2_mn_20261207)
- 개인정보: 댓글 이름은 이름 한 어절만 쓴다 — 작성자 · 핸들 · 프로필은 적지 않는다(LAB.md 43줄)

## 칸표

| 칸 | 초 | 길이 | 크기 | 구도 | 새로 일어나는 일 | 말(몽골어) | 글 |
|---|---|---|---|---|---|---|---|
| 1 | 0.0 | 2.8 | 가까이 | 이름표 정면 | 이름표 「САЙН УУ / миний нэр ${이름}」가 붙는다 | 훅 — 이 이름을 한글로 쓰면? | Монгол нэрээ солонгос үсгээр бичвэл? |
| 2 | 2.4 | ${(n * 0.55 + 1).toFixed(1)} | 아주 가까이 | 펜 끝 | 마커가 ${음절.join(' · ')}를 한 음절씩 쓴다 · 음절마다 한국어 소리 | (한국어 음절 소리) | 번호 1~${n} |
| 3 | ${(3 + n * 0.55).toFixed(1)} | 1.5 | 가까이 | 이름표 전체 | ${한글} 전체를 한 번에 읽는다 · 「→ ${n} үе!」 알약 | (한국어 이름 전체) | → Солонгос үсгээр ${n} үе! |
| 4 | ${(4.7 + n * 0.55).toFixed(1)} | 4.6 | 가까이 | 이름표 + 강조 음절 | 몽골어에 없던 음절이 붉게 뛴다 | 규칙 한 줄 | 규칙 두 줄 |
| 5 | ${(9.5 + n * 0.55).toFixed(1)} | 4.0 | 넓게 | 빈 이름표 + 물음표 | 빈 이름표에 물음표를 쓴다 · 댓글 안내 | 당신 이름은 몇 음절? 댓글에 | Нэрээ сэтгэгдэлд бичээрэй ↓ |

## 체크리스트

- [ ] 원어민 몽골어 대본 검문(검문/대본_mn.txt) — 맞춤법 · 존댓말 · 이름 발음
- [ ] 정적 자산(remotion/public/ — 첫 편 \`${원천길}/\`에서 복사, 없으면 그 자리에 먼저 놓는다): ${정적자산.map((x) => `\`${x}\``).join(' · ')}
- [ ] 이 편 소리(remotion/public/): ${편소리(n).map((x) => `\`${x}\``).join(' · ')}
- [ ] TTS 받은 뒤 src/name/config.ts 「vo」 실측 길이로 고치기 · pieces(키릴 조각 초안) 확인
- [ ] 렌더(npx remotion render name-mn out/video.mp4) 뒤 -14.5 LUFS 음량 마감(tools/음량마감.mjs)
- [ ] 게시 전 \`node tools/올리기전검사.js ${편길}\`
- [ ] 다음 이름: node tools/손글씨이름수집.js 다음후보
${획.모르는자모.length || 획.없는꼴.length ? `\n## 엔진 확장 필요\n\n- src/film/hangul.ts JAMO에 획이 없는 자모: ${획.모르는자모.join(' · ') || '없음'}\n- 아래 모음 + 받침 꼴(엔진에 자리 없음): ${획.없는꼴.join(' · ') || '없음'}\n` : ''}`;
}

function 대본글({ 이름, 한글, 음절 }) {
  const n = 음절.length;
  return `# 손글씨이름 대본 초안(몽골어) — 원어민 검문 전
# 이름: ${이름} → ${한글} (${n} үе)

[훅] ${이름} гэдэг нэрийг солонгос үсгээр бичвэл ямар болох вэ?
[음절] ${음절.join(' / ')}
[전체] ${한글}
[규칙] Монгол хэлээр ${몽골음절(이름).length} үе, солонгос үсгээр ${n} үе болж байна.
[끝] Таны нэр хэдэн үе болох бол? Нэрээ сэтгэгдэлд бичээрэй!
`;
}

// 엔드카드 문구표 — remotion/src/name/Film.tsx의 THEMES 6종(yourName · ask · comment)과 같은 순서 · 같은 글자다. 한쪽만 고치지 않는다.
// 슬롯 날짜의 UTC 일수(1970-01-01 기준)로 고르므로 월·연 경계(12-31 → 01-01 포함)까지 이웃한 날의 끝줄이 겹치지 않는다(Film.tsx pickTheme과 같은 셈).
export const 끝문구표 = Object.freeze([
  { ask: ['Таны нэр', 'хэдэн үе болох бол?'], comment: 'Нэрээ сэтгэгдэлд бичээрэй ↓' },
  { ask: ['Энэ удаад хэний нэрийг', 'бичүүлэх вэ?'], comment: 'Доор бичээд үлдээгээрэй ↓' },
  { ask: ['Таны нэр солонгосоор', 'яаж бичигдэх бол?'], comment: 'Нэрээ доор үлдээгээрэй ↓' },
  { ask: ['Дараагийн дугаарт', 'хэний нэр гарах бол?'], comment: 'Сэтгэгдэлд нэрээ бичээрэй ↓' },
  { ask: ['Солонгос үсгээр нэрээ', 'харж үзмээр байна уу?'], comment: 'Доор нэрээ бичээрэй ↓' },
  { ask: ['Таны нэр хэдэн', 'үсгээр бичигдэх вэ?'], comment: 'Нэрээ коммент дээр бичээрэй ↓' },
].map((r) => Object.freeze({ ask: Object.freeze([...r.ask]), comment: r.comment })));
export const 테마번호 = (슬롯, theme) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(슬롯 ?? ''));
  const dayIndex = m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : 0;
  const base = typeof theme === 'number' && Number.isFinite(theme) ? Math.trunc(theme) : dayIndex;
  const n = 끝문구표.length;
  return ((base % n) + n) % n;
};
export const 끝줄고르기 = (슬롯, theme) => {
  const { ask, comment } = 끝문구표[테마번호(슬롯, theme)];
  return `${ask.join(' ')} / ${comment.replace(/\s*↓$/, '')}`;
};

function 준비글({ 편폴더, 이름, 한글, 음절, 날짜, 슬롯 }) {
  const 경로 = (안) => 적을경로(편폴더, 안);
  const 영상 = 경로('게시/01-ig-fb-mn/video.mp4');
  const 표지 = 경로('게시/01-ig-fb-mn/cover.png');
  const 시각 = `${슬롯}T${칸시각}`;
  const 판 = 계정들.map((계정) => {
    const 플 = 계정.replace(/^lab-/, '');
    if (계정 === 'lab-youtube') return { 계정, 파일: 영상, 시각, 게시글: 경로('게시/02-youtube-mn/게시문안.txt'), 표지, AI표시: false, 원고: 경로('게시/02-youtube-mn/원고.json') };
    return { 계정, 파일: 영상, 시각, 게시글: 경로(`게시/01-ig-fb-mn/캡션_mn_${플}.txt`), 첫댓글: 경로('게시/01-ig-fb-mn/첫댓글_mn.txt'), 표지, AI표시: false };
  });
  return {
    브랜드: 'LAB',
    날짜,
    슬롯,
    성격: '상시',
    역할: '유입',
    형식: '손글씨이름',
    포맷: '손글씨이름',
    시한: null,
    상태: '제작 중',
    제목: `몽골 이름 한글 손글씨 — ${이름}(${몽골음절(이름).length}음절) → ${한글}(${음절.length}음절) · 댓글 참여형(${슬롯} 09:00 칸)`,
    기획: 경로('기획.md'),
    손글씨이름: { 이름, 한글, 음절 },
    최종본: [영상],
    판,
    미룰편: [],
    끝줄: 끝줄고르기(슬롯),
    빠진판: { 'lab-telegram': '2026-12-03 발행 중단' },
  };
}

/** 이름 · 한글 · 음절을 정한다(--다음이름 → 후보 장부, --이름 → 변환, --한글이 있으면 그 표기) */
export function 이름정하기({ 이름 = null, 한글 = null, 다음이름 = false, 후보파일, 마케팅폴더, 자기이름 = null, 자기한글 = null, 더볼폴더들 = [] } = {}) {
  let 출처 = '';
  // --다음이름 --덮어쓰기로 이 편을 다시 세우면, 이 편 준비.json(없으면 config.ts)에 적힌 자기 이름을 장부의 제작됨 여부와 상관없이 그대로 쓴다 —
  // 다른 후보로 바뀌어 이미 받은 vo/pick/s1.wav와 어긋나지 않는다(CA6 · 2026-12-07 GA2)
  if (다음이름 && !이름 && 자기이름) {
    이름 = 자기이름;
    let 항목 = null;
    try { 항목 = (수집.장부읽기(후보파일 || 수집.기본후보파일).후보 || []).find((x) => x && x.이름 === 자기이름) || null; } catch { /* 장부가 없어도 자기 이름은 지킨다 */ }
    if (!한글) 한글 = 자기한글 || 항목?.한글 || null;
    출처 = `이 편 다시 세움(자기 이름 유지${항목 ? ` · 요청 ${항목.요청수 ?? 0}건` : ''})`;
  }
  if (다음이름 && !이름) {
    // --마케팅폴더를 따로 주지 않았으면 편 폴더의 부모(저장소 밖 임시 자리 포함)에 이미 만든 편도 제작됨으로 친다(GA9)
    const 더본 = new Set();
    for (const d of 더볼폴더들) for (const n of 수집.제작된이름들(d)) 더본.add(String(n).toLowerCase());
    const 후보 = 수집.다음후보({ 수: 더본.size ? 1e6 : 1, ...(자기이름 ? { 제외: [자기이름] } : {}), ...(후보파일 ? { 후보파일 } : {}), ...(마케팅폴더 ? { 마케팅폴더 } : {}) })
      .filter((x) => !더본.has(String(x.이름).toLowerCase()));
    if (!후보.length) throw new 편틀오류('다음 이름 후보가 없다 — node tools/손글씨이름수집.js 수집 으로 댓글 요청을 먼저 모은다');
    이름 = 후보[0].이름;
    if (!한글) 한글 = 후보[0].한글;
    출처 = `손글씨이름 후보 장부 1순위(요청 ${후보[0].요청수}건)`;
  }
  if (!이름) throw new 편틀오류('--이름 <몽골이름> 또는 --다음이름이 필요하다');
  const 결과 = 이름한글.변환하기(이름);
  if (!결과.허용) throw new 편틀오류(`안전 필터에 걸려 멈춘다 — ${결과.사유}`);
  const 키릴 = 결과.이름;
  if (한글) {
    한글 = String(한글).trim();
    if (!/^[가-힣]{1,12}$/.test(한글)) throw new 편틀오류(`--한글은 완성형 한글 음절만(1~12자): ${한글}`);
    if (!출처) 출처 = '직접 입력(--한글)';
  } else {
    한글 = 결과.한글;
    출처 = `tools/lib/몽골이름한글.js ${결과.출처}`;
  }
  return { 이름: 키릴, 한글, 음절: [...한글], 출처, 후보: 결과.후보 || [] };
}

function 노드모듈잇기(사본, { 부품자리 = undefined, 실행 }) {
  const 모듈 = path.join(사본, 'node_modules');
  if (fs.existsSync(모듈)) return '이미 있음';
  let 상태;
  try {
    const 새편 = require(path.join(뿌리, 'tools', '새편.js'));
    상태 = 새편.부품상태(부품자리 ? { 자리: 부품자리 } : {});
  } catch (e) { return `부품 자리를 못 읽었다(${e.message}) — node tools/새편.js 부품 --실행 뒤 이 편 remotion/에 node_modules를 잇는다`; }
  if (!상태.깔림) return '부품 자리가 아직 깔리지 않았다 — node tools/새편.js 부품 --실행 뒤 node tools/새편.js <편 폴더> --실행 으로 잇는다';
  if (!실행) return '부품 자리로 연결할 예정(junction)';
  fs.symlinkSync(상태.모듈, 모듈, 'junction');
  return '부품 자리로 연결함(junction)';
}

/** 잠금 파일 자리 — os.tmpdir()/synk-template-locks/<실경로 지문>.lock.sqlite(저장소 밖 · Windows는 대소문자 무시) */
// SYNK_TEMPLATE_LOCK_DIR — 시험이 CLI 자식 실행까지 시험 전용 잠금 폴더를 쓰게 하는 자리(2026-12-07 CC10)
export function 잠금경로(대상, { 잠금폴더 = process.env.SYNK_TEMPLATE_LOCK_DIR || path.join(os.tmpdir(), 'synk-template-locks') } = {}) {
  const 열쇠 = 경로열쇠(실경로(대상)); // 정션 · 심볼릭 링크를 거친 경로도 같은 잠금(GA4)
  return path.join(잠금폴더, `${crypto.createHash('sha256').update(열쇠).digest('hex').slice(0, 24)}.lock.sqlite`);
}
function 잠그기(대상, 뜻, { 잠금폴더, 기다림ms }) {
  const 잠금 = OS잠금(잠금경로(대상, 잠금폴더 ? { 잠금폴더 } : {}), { 기다림ms });
  if (잠금.busy) throw new 편틀오류(`다른 실행이 ${뜻}을(를) 잠그고 있다 — 끝난 뒤 다시 실행한다`);
  return 잠금;
}

/** 이 편 폴더가 이미 가진 몽골 이름 · 한글(준비.json 손글씨이름 → config.ts mongolian · hangul) — 없으면 { 이름: null, 한글: null } */
function 자기이름읽기(편폴더) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(편폴더, '게시', '준비.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (j?.손글씨이름?.이름) return { 이름: String(j.손글씨이름.이름), 한글: typeof j.손글씨이름.한글 === 'string' ? j.손글씨이름.한글 : null };
  } catch { /* 없음 */ }
  try {
    const 글 = fs.readFileSync(path.join(편폴더, 'remotion', 'src', 'name', 'config.ts'), 'utf8');
    const m = /mongolian\s*:\s*['"]([^'"]+)['"]/.exec(글);
    const h = /hangul\s*:\s*['"]([^'"]+)['"]/.exec(글);
    if (m) return { 이름: m[1], 한글: h ? h[1] : null };
  } catch { /* 없음 */ }
  return { 이름: null, 한글: null };
}

/**
 * 편 세우기. 돌려주는 값: { 편폴더, 편이름, 이름, 한글, 음절, 슬롯, 실행, 쓸것: [상대경로…], 덮어쓸것: […], 경고: […], 남은일: […], 획, 준비 }
 * 실행이 거짓이면 아무것도 쓰지 않는다. 이미 있는 게시/준비.json은 덮어쓰기 없이 오류(편틀오류).
 * 이미 있는 다른 파일은 미리 보기에서 덮어쓸것으로 알리고, 실행이면 덮어쓰기 없이 아무것도 쓰지 않고 멈춘다.
 * 실행이면 편 폴더(--다음이름이면 후보 장부도 먼저) OS잠금을 쥔 채로 고르고 쓴다.
 */
export function 편세우기(opts = {}) {
  const { 편폴더: 편, 실행 = false, 다음이름 = false, 이름 = null, 잠금폴더 = undefined, 잠금기다림ms = 10000 } = opts;
  if (!편) throw new 편틀오류('<편 폴더>가 필요하다');
  const 잠금들 = [];
  try {
    if (실행 && 다음이름 && !이름) 잠금들.push(잠그기(opts.후보파일 || 수집.기본후보파일, '손글씨이름 후보 장부', { 잠금폴더, 기다림ms: 잠금기다림ms }));
    if (실행) 잠금들.push(잠그기(path.resolve(편), `편 폴더 ${path.basename(path.resolve(편))}`, { 잠금폴더, 기다림ms: 잠금기다림ms }));
    return 편세우기안(opts);
  } finally {
    for (const 잠금 of 잠금들.reverse()) 잠금.풀기();
  }
}

function 편세우기안(opts) {
  const { 편폴더: 편, 슬롯: 슬롯입력 = null, 실행 = false, 덮어쓰기 = false, 보충 = false, 기준건너뜀 = false, 부품자리 = undefined, 글꼴뿌리 = path.join(뿌리, 'docs', '브랜드_폰트'),
    자산원천 = 자산원천기본, 기준impl = null, 시험고리 = null } = opts;
  const 편폴더 = path.resolve(편);
  const 편이름 = path.basename(편폴더);
  const 준비파일 = path.join(편폴더, '게시', '준비.json');
  if (보충 && 덮어쓰기) throw new 편틀오류('--보충과 --덮어쓰기는 함께 쓰지 않는다(보충은 이미 있는 파일을 건드리지 않는다)');
  if (fs.existsSync(준비파일) && !덮어쓰기 && !보충) throw new 편틀오류(`이미 있는 게시/준비.json — 덮지 않는다(정말 다시 세우려면 --덮어쓰기): ${편이름}/게시/준비.json`);
  if (슬롯입력 !== null && !달력날짜인가(String(슬롯입력))) throw new 편틀오류(`--슬롯은 실제 달력 날짜 YYYY-MM-DD: ${슬롯입력}`);
  const 폴더날 = 폴더날짜(편이름);
  if (폴더날 && !달력날짜인가(폴더날)) throw new 편틀오류(`편 폴더 이름의 날짜가 달력에 없다: ${편이름}`);
  const 경고 = [];
  if (!편이름.startsWith('LAB_손글씨이름_')) 경고.push(`편 폴더 이름이 LAB_손글씨이름_으로 시작하지 않는다(${편이름}) — tools/새편.js 다른틀 · 제작 이름 장부가 이 편을 못 알아볼 수 있다`);
  const 자기 = 덮어쓰기 || 보충 ? 자기이름읽기(편폴더) : { 이름: null, 한글: null };
  let 이름opts = { ...opts };
  if (보충 && 자기.이름) {
    // 보충은 이 편의 이름 그대로 — 다른 이름을 주면 빠진 파일만 다른 이름으로 채워 섞이므로 멈춘다
    if (opts.이름 && String(opts.이름).trim().toLowerCase() !== 자기.이름.toLowerCase()) throw new 편틀오류(`--보충은 이 편의 이름(${자기.이름})으로만 채운다: ${opts.이름}`);
    이름opts = { ...opts, 이름: 자기.이름, 한글: opts.한글 || 자기.한글, 다음이름: false };
  }
  // --마케팅폴더 없이 --다음이름이면 편 폴더의 부모 폴더도 이미 만든 편 스캔에 넣는다(GA9)
  const 부모 = path.dirname(편폴더);
  const 더볼폴더들 = !opts.마케팅폴더 && 경로열쇠(실경로(부모)) !== 경로열쇠(실경로(path.join(뿌리, 'docs', '마케팅'))) ? [부모] : [];
  const 정함 = 이름정하기({ ...이름opts, 자기이름: 자기.이름, 자기한글: 자기.한글, 더볼폴더들 });
  const 날짜 = 폴더날 || 오늘KST();
  const 슬롯 = 슬롯입력 || 날짜더하기(날짜, 1);
  const 획 = 획점검(정함.음절);
  const 준비 = 준비글({ 편폴더, ...정함, 날짜, 슬롯 });

  // 쓸 계획을 먼저 모두 모은다(실행 전 덮어쓸 자리를 한 번에 본다)
  const 계획 = [];
  const 남은일 = [];
  const 넣기 = (안, 내용) => 계획.push([안, 내용]);
  const 사본 = path.join(편폴더, 'remotion');
  for (const 안 of 틀파일들) 넣기(`remotion/${안}`, fs.readFileSync(path.join(원천, ...안.split('/'))));
  넣기('remotion/src/name/config.ts', 설정글({ mongolian: 정함.이름, hangul: 정함.한글, syllables: 정함.음절, slotDate: 슬롯 }));
  넣기('remotion/.gitignore', 기트무시);
  // 글꼴 — tools/편틀/틀.json 「글꼴」 표 그대로(docs/브랜드_폰트 원천)
  const 글꼴표 = JSON.parse(fs.readFileSync(path.join(뿌리, 'tools', '편틀', '틀.json'), 'utf8')).글꼴 || {};
  for (const [안, 원] of Object.entries(글꼴표).sort(([a], [b]) => 코드포인트(a, b))) {
    const 원파일 = path.join(글꼴뿌리, path.relative(path.join('docs', '브랜드_폰트'), 원));
    if (!fs.existsSync(원파일)) { 남은일.push(`글꼴 원천이 없다: ${posix(path.relative(뿌리, 원파일))}`); continue; }
    넣기(`remotion/${안}`, fs.readFileSync(원파일));
  }
  // Film.tsx가 읽는 정적 자산 — 첫 편 public/에 있으면 복사, 없으면 남은일에 빠진 목록(GA4 · CA1)
  const 빠진자산 = [];
  for (const 안 of 정적자산) {
    const 원파일 = path.join(자산원천, ...안.split('/'));
    if (fs.existsSync(원파일)) 넣기(`remotion/public/${안}`, fs.readFileSync(원파일));
    else if (!fs.existsSync(path.join(사본, 'public', ...안.split('/')))) 빠진자산.push(안);
  }
  넣기('기획.md', 기획글({ 편이름, ...정함, 슬롯, 획, 편폴더 }));
  넣기('검문/대본_mn.txt', 대본글(정함));
  넣기('게시/준비.json', JSON.stringify(준비, null, 2) + '\n');

  const 있는것 = 계획.map(([안]) => 안).filter((안) => fs.existsSync(path.join(편폴더, ...안.split('/'))));
  // --보충: 이미 있는 파일은 계획에서 빼고 빠진 것만 쓴다(GA1 · CA2)
  const 남긴것 = 보충 ? 있는것 : [];
  if (보충) for (let i = 계획.length - 1; i >= 0; i--) if (남긴것.includes(계획[i][0])) 계획.splice(i, 1);
  const 덮어쓸것 = 보충 ? [] : 있는것;
  if (실행 && 덮어쓸것.length && !덮어쓰기) {
    throw new 편틀오류(`이미 있는 파일 ${덮어쓸것.length}개 — 덮지 않는다(정말 다시 세우려면 --덮어쓰기, 빠진 것만 채우려면 --보충): ${덮어쓸것.slice(0, 5).join(', ')}${덮어쓸것.length > 5 ? ' …' : ''}`);
  }
  const 쓸것 = 계획.map(([안]) => 안);
  if (실행) {
    // 쓰기 전에 모든 자리를 검증하고(GA3), 임시 파일 → 바꿔 끼우기 · 실패 시 되돌리기로 쓴다(GA4)
    쓰기대상검증(편폴더, [...쓸것, 'remotion/public/vo/pick/.keep']);
    원자쓰기(편폴더, 계획, { 덮어쓰기, 시험고리 });
    fs.mkdirSync(path.join(사본, 'public', 'vo', 'pick'), { recursive: true });
  }
  if (남긴것.length) 남은일.push(`보충 — 이미 있는 파일 ${남긴것.length}개는 그대로 둔다(설정 · 기획 · 대본 · 준비.json 포함)`);
  if (덮어쓸것.length && !덮어쓰기) 남은일.push(`이미 있는 파일 ${덮어쓸것.length}개 — --실행은 --덮어쓰기 없이 멈춘다: ${덮어쓸것.join(', ')}`);
  for (const 줄 of 경고) 남은일.push(`경고: ${줄}`);
  남은일.push(`node_modules: ${노드모듈잇기(사본, { 부품자리, 실행 })}`);
  if (빠진자산.length) 남은일.push(`정적 자산이 없다 — ${posix(path.relative(뿌리, 자산원천))}/ 또는 이 편 remotion/public/에 놓는다: ${빠진자산.join(' · ')}`);
  남은일.push(`이 편 소리를 remotion/public/에 놓는다: ${편소리(정함.음절.length).join(' · ')}`);
  if (획.모르는자모.length) 남은일.push(`렌더 전 엔진 확장 — src/film/hangul.ts JAMO에 획이 없는 자모: ${획.모르는자모.join(' · ')}`);
  if (획.없는꼴.length) 남은일.push(`렌더 전 엔진 확장 — 아래 모음 + 받침 꼴: ${획.없는꼴.join(' · ')}`);
  남은일.push('원어민 몽골어 대본 검문 · TTS 실측 뒤 config.ts 「vo」 고치기 · 렌더 · 음량 마감 · 올리기전검사');
  if (실행 && !기준건너뜀) {
    const 기준 = 기준impl || ((dir) => require(path.join(뿌리, 'tools', '영상기준.js')).main([dir]));
    if (기준(편폴더) !== 0) 남은일.push('영상 기준 읽기가 실패했다 — node tools/영상기준.js <편 폴더> 로 다시 읽는다');
  }
  return { 편폴더, 편이름, 이름: 정함.이름, 한글: 정함.한글, 음절: 정함.음절, 출처: 정함.출처, 슬롯, 날짜, 실행, 보충, 쓸것, 덮어쓸것, 남긴것, 빠진자산, 경고, 남은일, 획, 준비 };
}

const 값옵션 = new Set(['--이름', '--한글', '--슬롯', '--후보파일', '--마케팅폴더']);
const 깃발 = new Set(['--다음이름', '--기준건너뜀', '--덮어쓰기', '--보충', '--실행', '--json', '--도움말', '-h']);
export function 인자읽기(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (값옵션.has(a)) { if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new 편틀오류(`${a} 뒤에 값이 필요하다`); o[a] = argv[++i]; } else if (깃발.has(a)) o[a] = true;
    else if (a.startsWith('--')) throw new 편틀오류(`모르는 옵션: ${a}`);
    else o._.push(a);
  }
  return o;
}

const 도움말 = 'node docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs <편 폴더> --이름 <몽골이름> [--한글 <한글>] [--슬롯 YYYY-MM-DD] [--다음이름] [--후보파일 <경로>] [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기 | --보충] [--실행] [--json]';

export function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  if (o['--도움말'] || o['-h'] || !argv.length) { console.log(도움말); return 0; }
  try {
    if (o._.length !== 1) throw new 편틀오류('<편 폴더> 하나가 필요하다');
    const r = 편세우기({ 편폴더: o._[0], 이름: o['--이름'] || null, 한글: o['--한글'] || null, 슬롯: o['--슬롯'] || null, 다음이름: !!o['--다음이름'],
      후보파일: o['--후보파일'] || undefined, 마케팅폴더: o['--마케팅폴더'] || undefined, 기준건너뜀: !!o['--기준건너뜀'], 덮어쓰기: !!o['--덮어쓰기'], 보충: !!o['--보충'], 실행: !!o['--실행'] });
    if (o['--json']) { const { 편폴더, ...나머지 } = r; console.log(JSON.stringify({ ok: true, ...나머지 }, null, 1)); return 0; }
    console.log(`${r.실행 ? '세움' : '미리 보기(--실행이면 쓴다)'}: ${r.편이름} · ${r.이름} → ${r.한글} (${r.음절.join(' · ')}) · 칸 ${r.슬롯} 09:00 · 출처 ${r.출처}`);
    console.log(`  쓸 파일 ${r.쓸것.length}개${r.덮어쓸것.length ? ` · 이미 있는 파일 ${r.덮어쓸것.length}개(--덮어쓰기 없이는 --실행이 멈춘다)` : ''}`);
    for (const 줄 of r.남은일) console.log(`  - ${줄}`);
    return 0;
  } catch (e) {
    if (e instanceof 편틀오류) { if (o['--json']) console.log(JSON.stringify({ ok: false, 사유: e.message })); else console.error(`멈춤: ${e.message}`); return 1; }
    throw e;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();
