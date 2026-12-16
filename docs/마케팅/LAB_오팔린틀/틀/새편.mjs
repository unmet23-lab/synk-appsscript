#!/usr/bin/env node
// LAB PULSE 실사 한 편 세우기(2026-12-07 · 2026-12-15 현역 2팀 8명+전속 솔로 2인 개편) — 14:00 몽골 칸 「PULSE 모델이 알려 주는 진짜 한국어」 전용 편틀.
//
//   node docs/마케팅/LAB_오팔린틀/틀/새편.mjs <편 폴더> [--멤버 카린|레아|루이|태혁|카일|제이든|도하|윤슬|노아|시우] [--포맷 <TOP5>] [--주제 <글>] [--슬롯 YYYY-MM-DD]
//        [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기] [--실행] [--json]
//
// 기본은 미리 보기(아무것도 쓰지 않는다). --실행이면 쓴다.
// 자동 순번: <마케팅폴더>/LAB_(리벳|녹틴|PULSE|윤슬_|노아_|시우_|오팔린)*(틀 · 은행 폴더는 뺀다)의 준비.json(슬롯 · 출연멤버 · 실사포맷/오팔린포맷)과 폴더 날짜를 읽어
//   멤버 — 직전 편 멤버의 다음 차례(RIVET 4 → NOCTIN 4 → 전속 솔로 2, 10인 순환). 직전 편과 같은 멤버가 이틀 잇달아 나오지 않는다.
//   포맷 — TOP 5 가운데 직전 편 포맷을 뺀 것 중 가장 적게 쓴 것(같으면 목록 차례).
// 만드는 것: 기획.md(18~24초 · 5~7컷 칸표 · 캐스팅 참고 · 입모양/AE 마감 체크리스트) · 게시/준비.json(LAB · PULSE실사 · 14:00 4계정) ·
//   이미지지시문/C0n.txt · 영상지시문/C0n.txt · 에셋/pulse_endcard.svg · 검문/대본_mn.txt
//   빈 날짜를 채울 때는 바로 다음 날짜 편(슬롯보다 늦은 가장 이른 편)과도 멤버 · 포맷이 겹치지 않게 고른다(2026-12-07 GA10).
// 이미 있는 게시/준비.json은 --덮어쓰기 없이 덮지 않는다(미리 보기도 멈춘다 — fail-closed).
// 그 밖에 이미 있는 파일(기획.md · 지시문 · 엔드카드 · 대본)도 --덮어쓰기 없이는 덮지 않는다 — 미리 보기는 「덮어쓸것」으로 알리고 --실행은 멈춘다(GA1).
// --실행은 os.tmpdir()/synk-template-locks/ 아래 OS잠금으로 마케팅 폴더 순번과 편 폴더를 잠근다(GA2 · 2026-12-07 GB2 · CB2 — 이틀치를 함께 세워도 멤버 · 포맷이 겹치지 않는다).
//   잠금 열쇠는 실경로다. --덮어쓰기 --실행은 새 칸표보다 큰 번호의 옛 C0n.txt를 지운다(GA9 · GB6).
// 같은 --슬롯 날짜의 다른 실사 편이 이미 있으면 --덮어쓰기 없이 멈추고, --덮어쓰기면 경고를 남긴다(GB1 · CB1).
// --실행은 모든 쓰기 · 지우기 자리를 먼저 검증하고(링크 · 정션이 편 폴더 밖이면 멈춤), 실패하면 옛 파일을 되돌린다(GB3 · GB5).
// 저장소 밖 편은 준비.json에 편 폴더 기준 상대 경로를 적는다(가짜 docs/마케팅/… 경로를 만들지 않는다 · GB4).
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 엔드카드SVG, 기본CTA } from './엔드카드.mjs';

const require = createRequire(import.meta.url);
const { OS잠금 } = require('../../../../tools/lib/OS잠금.js');
const { 편형식판정 } = require('../../../../tools/lib/LAB이야기관문.js');
export const 틀폴더 = path.dirname(fileURLToPath(import.meta.url));
export const 뿌리 = path.resolve(틀폴더, '..', '..', '..', '..');
export const 기본마케팅폴더 = path.join(뿌리, 'docs', '마케팅');
export const 틀이름 = path.basename(path.dirname(틀폴더)); // LAB_오팔린틀

// 현역 10인 교차 순환 순서(기본 순환에서 같은 아이돌 팀 연속 0 · 4여 6남 균형 배치)
export const 멤버들 = Object.freeze(['카린', '태혁', '레아', '카일', '루이', '제이든', '윤슬', '도하', '노아', '시우']);
export const 은퇴멤버들 = Object.freeze(['세린', '미아', '소이', '재윤', '유찬', '보니']);
export const 포맷들 = Object.freeze(['한단어억양', '현지어인사', '교과서vs진짜POV', '귀테스트', 'K팝드라마속뜻']);
export const 계정들 = Object.freeze(['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
export const 칸시각 = '14:00:00+09:00';
// tools/편틀/틀.json 「다른틀」 실사 접두 7종(LAB_리벳 · LAB_녹틴 · LAB_PULSE_ · LAB_윤슬_ · LAB_노아_ · LAB_시우_ · LAB_오팔린)과 1:1 동치
export const 실사폴더꼴 = /^LAB_(?:오팔린|리벳|녹틴|(?:PULSE|윤슬|노아|시우)_)/;
const 실사형식들 = new Set(['PULSE실사', '오팔린실사']);
const 접두팀규칙 = [
  [/^LAB_리벳/, { 종류: '팀', 값: 'RIVET' }],
  [/^LAB_녹틴/, { 종류: '팀', 값: 'NOCTIN' }],
  [/^LAB_윤슬_/, { 종류: '멤버', 값: '윤슬' }],
  [/^LAB_노아_/, { 종류: '멤버', 값: '노아' }],
  [/^LAB_시우_/, { 종류: '멤버', 값: '시우' }],
];
// 캐스팅 정본(PULSE 2028 · 2026-12-15 현역 2팀 8명+전속 솔로 2인 체제) — 사진 원본은 저장소 밖 캐스팅 폴더(코드 · 파일 이름만 적는다).
export const 캐스팅 = Object.freeze({
  카린: { 코드: 'F12', 팀: 'RIVET', 성별: '여', 사진: 'F12_karin_lux_hero.png', 색: '아이스 플래티넘', 톤: '차갑고 또렷한 하이패션 톤' },
  레아: { 코드: 'F13', 팀: 'RIVET', 성별: '여', 사진: 'F13_rea_lux_hero.png', 색: '옵시디언 블랙', 톤: '강렬하고 카리스마 있는 록 디바 톤' },
  루이: { 코드: 'F14', 팀: 'RIVET', 성별: '여', 사진: 'F14_rui_lux_hero.png', 색: '로우 인디고', 톤: '쿨하고 리듬감 있는 스트리트 톤' },
  태혁: { 코드: 'M11', 팀: 'NOCTIN', 성별: '남', 사진: 'M11_taehyuk_lux_hero.png', 색: '딥 옵시디언', 톤: '깊고 절제된 하이패션 리더 톤' },
  카일: { 코드: 'M12', 팀: 'NOCTIN', 성별: '남', 사진: 'M12_kyle_lux_hero.png', 색: '문라이트 실버', 톤: '부드럽고 세련된 글로벌 톤' },
  제이든: { 코드: 'M13', 팀: 'NOCTIN', 성별: '남', 사진: 'M13_jayden_lux_hero.png', 색: '아이스 플래티넘', 톤: '날렵하고 시크한 퍼포머 톤' },
  도하: { 코드: 'M14', 팀: 'NOCTIN', 성별: '남', 사진: 'M14_doha_lux_hero.png', 색: '사파이어 미스트', 톤: '차분하고 지적인 프로듀서 톤' },
  윤슬: { 코드: 'F08', 팀: 'RIVET', 성별: '여', 사진: 'F08_yunseul_lux_hero.png', 색: '코발트 리벳', 톤: '시크하고 맑은 진행' },
  노아: { 코드: 'M07', 팀: '전속 솔로', 성별: '남', 사진: 'M07_noah_hero_1.png', 색: '선라이트 데님', 톤: '따뜻하고 친근한 햇살 톤' },
  시우: { 코드: 'M08', 팀: '전속 솔로', 성별: '남', 사진: 'M08_siwoo_hero_1.png', 색: '글레이셔 블루', 톤: '차분하고 섬세한 화보 톤' },
});
export const 캐스팅참고 = 'docs/마케팅/PULSE_AI모델_캐스팅_20260930/catalog.json';
const 팀표기 = (c) => (c.팀 === '전속 솔로' ? 'PULSE' : c.팀);
const 받침있나 = (이름) => {
  const 끝 = [...String(이름)].at(-1);
  const cp = 끝 ? 끝.charCodeAt(0) : 0;
  return cp >= 0xac00 && cp <= 0xd7a3 && (cp - 0xac00) % 28 !== 0;
};
export const 조사 = (이름, 받침있음, 받침없음) => `${이름}${받침있나(이름) ? 받침있음 : 받침없음}`;
const 이력멤버표기 = (편) => {
  if (편.멤버) return 편.멤버;
  if (!편.원본멤버) return '전원';
  return 은퇴멤버들.includes(편.원본멤버) ? `${편.원본멤버}(은퇴)` : 편.원본멤버;
};
const 접두기대찾기 = (편이름) => {
  for (const [꼴, 기대] of 접두팀규칙) if (꼴.test(편이름)) return 기대;
  return null;
};
const 옛엔드카드참조하나 = (편폴더) => {
  for (const 상대 of ['vfx_계획.json', path.join('vfx', 'vfx_계획.json')]) {
    const f = path.join(편폴더, 상대);
    try {
      if (fs.existsSync(f) && /opalin_endcard\.svg/i.test(fs.readFileSync(f, 'utf8'))) return 상대.replace(/\\/g, '/');
    } catch { /* 읽기 실패 시 안전하게 지우지 않음 */ return 상대.replace(/\\/g, '/'); }
  }
  return null;
};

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
      if (시험고리) 시험고리(안);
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
const 낮춤 = (s) => String(s).toLowerCase().replace(/\s+/g, '');
export const 포맷맞추기 = (s) => (typeof s === 'string' && s.trim() ? 포맷들.find((f) => 낮춤(f) === 낮춤(s)) || null : null);

/**
 * <마케팅폴더>/LAB_* 중 게시 전 관문(편형식판정)이 실사(PULSE실사 · 오팔린실사)로 보는 편 목록 — [{ 이름, 날짜, 멤버, 원본멤버, 포맷 }] 날짜 · 이름 차례.
 * 틀 · 은행 폴더와 「제외」 이름은 뺀다. 폴더 이름 사전 필터로 옛 LAB_OPALIN_ · LAB_PULSE실사_ 편이 누락되지 않게 LAB_* 전체에 공용 편형식판정을 적용한다(GA1 · GA4).
 * 깨진 준비.json은 순번에서 그 편의 멤버 · 포맷을 못 읽으므로 실사 편일 때 「경고」 배열(주면)에 남긴다(GA11).
 */
export function 실사편목록(마케팅폴더 = 기본마케팅폴더, { 제외 = null, 경고 = null } = {}) {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(마케팅폴더, { withFileTypes: true }).filter((d) => d.isDirectory() && /^LAB_/.test(d.name)).map((d) => d.name); } catch (e) {
    // 없는 폴더만 빈 목록이다 — 권한 오류 등은 빈 순번으로 삼키지 않고 멈춘다(GB10)
    if (e.code === 'ENOENT') return [];
    throw new 편틀오류(`마케팅 폴더를 읽지 못했다(순번을 못 정한다): ${path.basename(마케팅폴더)} (${e.code || e.message})`);
  }
  const 목록 = [];
  for (const 이름 of 이름들) {
    if (이름 === 틀이름 || 이름 === 제외 || /틀$|은행$/.test(이름)) continue; // 틀 · 은행(자료 모음) 폴더는 편이 아니다(GB9)
    let prep = {};
    let 깨짐 = null;
    const 준비파일 = path.join(마케팅폴더, 이름, '게시', '준비.json');
    if (fs.existsSync(준비파일)) {
      try {
        const j = JSON.parse(fs.readFileSync(준비파일, 'utf8').replace(/^\uFEFF/, ''));
        if (j && typeof j === 'object' && !Array.isArray(j)) prep = j;
        else throw new Error('객체가 아니다');
      } catch (e) { 깨짐 = e; }
    }
    // 게시 전 관문(tools/lib/LAB이야기관문.js 편형식판정)과 단일 기준으로 실사 편만 포함(GA2 · GA4)
    if (!실사형식들.has(편형식판정(이름, prep))) continue;
    if (깨짐 && 경고) 경고.push(`깨진 준비.json — 순번에서 멤버 · 포맷을 못 읽었다: ${이름}/게시/준비.json (${깨짐.message})`);
    // 준비.json 날짜도 실제 달력 날짜만 받는다(2026-02-30 같은 값은 폴더 날짜로 내려간다 · GB11)
    const 폴날 = 폴더날짜(이름);
    const 날짜 = [prep.슬롯, prep.날짜].find((v) => 달력날짜인가(v)) || (달력날짜인가(폴날) ? 폴날 : null);
    if (!날짜) continue;
    const 원본멤버 = typeof prep.출연멤버 === 'string' && prep.출연멤버.trim() ? prep.출연멤버.trim() : null;
    const 멤버 = 원본멤버 && 멤버들.includes(원본멤버) ? 원본멤버 : null;
    const 포맷 = 포맷맞추기(prep.실사포맷) || 포맷맞추기(prep.오팔린포맷) || 포맷맞추기(prep.포맷) || 포맷들.find((f) => 낮춤(이름).includes(낮춤(f))) || null;
    목록.push({ 이름, 날짜, 멤버, 원본멤버, 포맷 });
  }
  return 목록.sort((a, b) => 코드포인트(a.날짜, b.날짜) || 코드포인트(a.이름, b.이름));
}
export const 오팔린편목록 = 실사편목록;

/**
 * 앞 편들(날짜 차례)에서 다음 멤버 — 멤버가 적힌 마지막 편의 다음 차례. 직전 편 멤버와 겹치지 않는다. 앞 편이 없으면 첫 현역(카린).
 * 「다음편」(바로 다음 날짜 편)을 주면 그 편 멤버와도 겹치지 않게 차례를 밀며, 1순위로는 직전 · 다음 편의 아이돌 팀(RIVET/NOCTIN) 연속도 피한다(GA10 · GA5 · CA3).
 * 「후보」(폴더 접두로 좁힌 멤버 목록)가 주어지면 그 후보군 안에서 순환한다(CA2).
 */
export function 다음멤버고르기(앞편들 = [], { 다음편 = null, 후보 = null } = {}) {
  const 대상 = Array.isArray(후보) && 후보.length ? 후보.filter((m) => 멤버들.includes(m)) : 멤버들;
  if (!대상.length) return 멤버들[0];
  const 적힌 = 앞편들.filter((x) => 대상.includes(x.멤버));
  const 직전멤버 = 앞편들.length ? 앞편들[앞편들.length - 1].멤버 : null;
  const 시작 = 적힌.length ? (대상.indexOf(적힌[적힌.length - 1].멤버) + 1) % 대상.length : 0;
  const 피할멤버 = new Set([직전멤버, 다음편 && 다음편.멤버].filter(Boolean));
  const 아이돌팀 = (m) => (m && 캐스팅[m] && 캐스팅[m].팀 !== '전속 솔로' ? 캐스팅[m].팀 : null);
  const 피할팀 = new Set([아이돌팀(직전멤버), 아이돌팀(다음편 && 다음편.멤버)].filter(Boolean));
  // 1순위: 멤버 중복 회피 + 직전/다음 아이돌 팀 연속 회피
  for (let i = 0; i < 대상.length; i++) {
    const 멤버 = 대상[(시작 + i) % 대상.length];
    const 팀 = 아이돌팀(멤버);
    if (!피할멤버.has(멤버) && (!팀 || !피할팀.has(팀))) return 멤버;
  }
  // 2순위: 멤버 중복만 회피(단일 팀 접두 등)
  for (let i = 0; i < 대상.length; i++) {
    const 멤버 = 대상[(시작 + i) % 대상.length];
    if (!피할멤버.has(멤버)) return 멤버;
  }
  return 대상[시작];
}

/** 앞 편들에서 다음 포맷 — 직전 편(과 「다음편」) 포맷을 뺀 TOP 5 가운데 가장 적게 쓴 것(같으면 목록 차례) */
export function 다음포맷고르기(앞편들 = [], { 다음편 = null } = {}) {
  const 셈 = new Map(포맷들.map((f) => [f, 0]));
  for (const x of 앞편들) if (셈.has(x.포맷)) 셈.set(x.포맷, 셈.get(x.포맷) + 1);
  const 직전 = 앞편들.length ? 앞편들[앞편들.length - 1].포맷 : null;
  const 후보 = 포맷들.filter((f) => f !== 직전 && f !== (다음편 && 다음편.포맷));
  return 후보.reduce((고른, f) => (셈.get(f) < 셈.get(고른) ? f : 고른), 후보[0]);
}

// 포맷마다 컷 짜임 초안(초 · 크기 · 새로 일어나는 일). 멤버 주격은 {멤버가}로 바꾼다. 합 18~24초 · 5~7컷(권장 상한 26초)
const 컷짜임 = {
  한단어억양: { 한문장: '한 단어도 억양 네 가지로 뜻이 바뀐다', 컷: [
    [3.0, '가깝게', '{멤버가} 카메라를 보고 오늘의 한 단어를 들어 보인다(훅)'],
    [3.0, '아주 가깝게', '억양 ① 평서 — 담담한 얼굴로 한 번'],
    [3.0, '아주 가깝게', '억양 ② 물음 — 눈썹을 올리며 한 번'],
    [3.0, '아주 가깝게', '억양 ③ 놀람 — 몸을 뒤로 빼며 한 번'],
    [3.5, '가깝게', '억양 ④ 감동 — 손을 가슴에 모으며 한 번'],
    [4.0, '넓게', '{멤버가} 웃으며 「너는 몇 번이 제일 어려워?」 묻고 손인사(끝 새 사건 + 엔드카드)'],
  ] },
  현지어인사: { 한문장: 'PULSE 출연진이 몽골어로 먼저 인사하고 한국어 인사를 건넨다', 컷: [
    [3.2, '넓게', '{멤버가} 서울 햇살 아래 몽골어로 먼저 인사한다(훅)'],
    [3.5, '가깝게', '같은 뜻의 한국어 인사를 천천히 또박또박'],
    [3.5, '아주 가깝게', '입모양을 크게 — 받침 소리를 짚는다'],
    [4.0, '가깝게', '친구 사이 · 어른 앞 두 말투를 손짓으로 갈라 보인다'],
    [4.0, '넓게', '「댓글로 따라 써 봐!」 손인사(끝 새 사건 + 엔드카드)'],
  ] },
  교과서vs진짜POV: { 한문장: '교과서 말과 진짜 한국 사람이 쓰는 말은 다르다', 컷: [
    [3.0, '가깝게', '{멤버가} 교과서를 펼쳐 든다 — 「교과서에서는…」(훅)'],
    [3.5, '아주 가깝게', '교과서 문장을 딱딱하게 읽는다'],
    [1.5, '넓게', '교과서를 덮고 표정이 확 풀린다(전환)'],
    [3.5, '아주 가깝게', '진짜 친구에게 쓰는 말로 다시 — 짧고 빠르게'],
    [3.5, '가깝게', '두 말의 차이를 손가락 둘로 짚는다'],
    [4.0, '넓게', '「너는 어느 쪽이 더 익숙해?」 묻고 손인사(끝 새 사건 + 엔드카드)'],
  ] },
  귀테스트: { 한문장: '3초 안에 비슷한 소리를 귀로 가른다', 컷: [
    [3.0, '가깝게', '{멤버가} 「3초 귀 테스트!」를 외친다(훅)'],
    [3.0, '아주 가깝게', '첫째 소리 — 입모양을 가리고 말한다'],
    [3.0, '아주 가깝게', '둘째 소리 — 입모양을 가리고 말한다'],
    [3.0, '아주 가깝게', '셋째 소리 — 입모양을 가리고 말한다'],
    [3.5, '가깝게', '손을 내리고 정답 세 개를 차례로 입모양 크게'],
    [4.0, '넓게', '「몇 개 맞혔어? 댓글로 점수!」 손인사(끝 새 사건 + 엔드카드)'],
  ] },
  K팝드라마속뜻: { 한문장: 'K팝 · 드라마에 자주 나오는 말의 진짜 속뜻', 컷: [
    [3.0, '가깝게', '{멤버가} 「드라마에서 이 말 들어 봤지?」(훅)'],
    [3.5, '아주 가깝게', '그 표현을 드라마 대사처럼 한 번'],
    [3.5, '가깝게', '글자 그대로의 뜻 — 고개를 갸웃'],
    [4.0, '아주 가깝게', '진짜 속뜻 — 팬에게 말하듯 다정하게'],
    [4.0, '넓게', '「최애 드라마 대사 댓글로!」 손인사(끝 새 사건 + 엔드카드)'],
  ] },
};

function 칸표만들기(포맷, 멤버) {
  const 짜임 = 컷짜임[포맷];
  let t = 0;
  const 줄 = 짜임.컷.map(([길이, 크기, 일], i) => {
    const a = t, b = Math.round((t + 길이) * 10) / 10;
    t = b;
    return { 번호: i + 1, 초: `${a.toFixed(1)}–${b.toFixed(1)}`, 길이, 크기, 일: 일.replace(/\{멤버가\}/g, 조사(멤버, '이', '가')).replace(/\{멤버\}/g, 멤버), 컷: `C${String(i + 1).padStart(2, '0')}` };
  });
  return { 줄, 총: t, 한문장: 짜임.한문장 };
}

/** 준비.json에 적을 경로 — 저장소 안 편은 저장소 기준, 밖 편(시험 · 임시)은 편 폴더 기준 상대 경로(가짜 운영 경로를 만들지 않는다 · GB4) */
function 적을경로(편폴더, 안) {
  const 상대 = path.relative(뿌리, 편폴더);
  const 안쪽 = 상대 !== '' && 안쪽인가(뿌리, 편폴더);
  return 안쪽 ? posix(path.join(상대, 안)) : posix(안);
}
/** 기획.md 체크리스트 명령에 적을 편 경로 — 저장소 뿌리에서 복붙하는 자리라 저장소 밖 편은 docs/마케팅/<편 이름> 꼴로 둔다(준비.json에는 쓰지 않는다) */
function 명령경로(편폴더) {
  const 상대 = path.relative(뿌리, 편폴더);
  return 상대 !== '' && 안쪽인가(뿌리, 편폴더) ? posix(상대) : `docs/마케팅/${path.basename(편폴더)}`;
}

function 기획글({ 편이름, 멤버, 포맷, 주제, 슬롯, 칸표, 직전, 다음, 편폴더 }) {
  const c = 캐스팅[멤버];
  const 팀 = 팀표기(c);
  // 체크리스트 명령은 저장소 뿌리에서 바로 복붙해 돌리게 편 경로를 뿌리 기준으로 적는다(CA4)
  const 편길 = 명령경로(편폴더);
  return `기획 · LAB · lab-instagram + lab-facebook · lab-tiktok · lab-youtube · 슬롯 **${슬롯} 14:00**(PULSE실사) · 유입 · 제작 중

# ${편이름} — ${팀} ${멤버} · ${포맷}${주제 ? ` · ${주제}` : ''}

| 칸 | 내용 |
|---|---|
| 꼴 | PULSE실사 · 포맷 \`${포맷}\` · 출연 ${멤버} 1인(${c.팀}) |
| 출연 (PULSE 정본) | ${멤버}(${c.코드} · ${c.팀} · \`${c.사진}\`, ${c.색} · ${c.톤}) — 캐스팅 정본: \`${캐스팅참고}\` (2028 현역 2팀 8명+전속 솔로 2인) |
| 순번 | 직전 편 ${직전 ? `${직전.이름}(${이력멤버표기(직전)} · ${직전.포맷 || '-'})` : '없음'} → 이번 ${멤버} · ${포맷}${다음 ? ` → 다음 편 ${다음.이름}(${이력멤버표기(다음)} · ${다음.포맷 || '-'})` : ''} (같은 멤버 · 포맷 이틀 연속 금지) |
| 주제 | ${주제 || '(정한다)'} |
| 길이 | 목표 18~24초 · 권장 상한 26초 이하 · ${칸표.줄.length}컷 · 칸표 합 ${칸표.총.toFixed(1)}초 |
| **한 문장** | **${칸표.한문장}** |

## 칸표(PULSE실사 · 14:00)

| # | 초 | 길이 | 크기 · 샷 | 새로 일어나는 일 | 말 · 글 |
|---|---|---|---|---|---|
${칸표.줄.map((k) => `| ${k.번호} | ${k.초} | ${k.길이} | ${k.크기} · ${k.컷} | ${k.일} | (몽골어 대사 — 검문/대본_mn.txt ${k.컷}) |`).join('\n')}

## 체크리스트

- [ ] 이미지지시문/C0n.txt → Seedream 시작 그림(${멤버} 정본 얼굴 · 착장 일치)
- [ ] 영상지시문/C0n.txt → Seedance 립싱크(대사 앞뒤 0.35초 무음 여백)
- [ ] Seedance 1:1 무손실 CFR 디코드: \`-ss\`를 \`-i\` 앞에 두거나 \`fps=24\` 필터를 쓰지 않는다. 반드시 \`trim=start_frame=<시작>:end_frame=<끝>,setpts=N/(24*TB)\` + \`-fps_mode cfr -r 24\`로 뽑는다(예: \`trim=start_frame=24:end_frame=72,setpts=N/(24*TB)\` · VFR 60Hz 타임베이스를 그냥 자르면 한 장 건너 중복 장이 끼어 12fps로 끊긴다)
- [ ] AE 2027 32bpc 48fps 광학 흐름(Pixel Motion) 보간 · 흰 블러 광채 없는 매트 벡터 로고 엔드카드 · 반투명 검정 박스 없는 에디토리얼 자막(박스 없는 자막)
- [ ] 첫 2초 비주얼 훅 + 실전 한국어 표현 하나 + 저마찰 댓글 참여 장치(\`1~4\` 번호 투표 · 상황 고르기 · 다음 표현 신청) · 캡션 첫 줄은 인사말 금지, 가치 훅부터
- [ ] 입모양 검사(저장소 뿌리에서): \`python -X utf8 tools/입모양검사.py ${편길}/게시/01-ig-fb-mn/video.mp4 --종류 말 --밖 ${편길}/게시/01-ig-fb-mn/video_입모양\` — 걸림 0
- [ ] AE 마감(저장소 뿌리에서): \`node tools/vfx/마감레일.mjs ${편길}/vfx_계획.json --밖 ${편길}/vfx_마감 --편 ${편길} --음량마감 --입모양 --학습갱신\` (엔드카드 \`${편길}/에셋/pulse_endcard.svg\`)
- [ ] 음량 -14.5 LUFS · 원어민 몽골어 검문(\`tools/몽골어대조.js\`) · \`node tools/올리기전검사.js ${편길}\`
- [ ] 최종 \`node tools/올리기전검사.js ${편길}\`에서 \`frame-stutter\`(프레임 끊김) 0건 확인
`;
}

function 이미지지시문({ 멤버, 일 }) {
  const c = 캐스팅[멤버];
  const 사람 = c.성별 === '남' ? 'man' : 'woman';
  // 12-17: 멤버 대표 색 이름은 머리색이 아니다. 「hair and 아이스 플래티넘 styling」처럼 붙이면 칠흑 머리인 제이든이 백금발로 구워진다.
  // 생김새는 참고 사진이 정본이니 영상 지시문처럼 얼굴 · 머리 · 옷을 사진 그대로 두라고만 적는다.
  return `SUBJECT: One young adult ${사람} matching the PULSE casting reference ${c.코드} (${c.사진}) exactly — same face, hair and outfit as the reference.
MOMENT: ${일}
FRAME: Vertical 9:16, eye-level, face in the upper-middle frame with natural headroom, sharp focus on the eyes.
SETTING: Bright sunlit Seoul daytime location, clean and uncluttered.
GRADE: Fresh bright K-pop daylight look; clean high-key exposure, vivid natural colours, no haze, no film grain.
NOT: No text, no letters, no signage, no watermarks, no extra people, no extra fingers.
`;
}

function 영상지시문({ 멤버, 길이, 일 }) {
  return `CAMERA: Gentle handheld-smooth vertical 9:16 shot over ${길이} seconds, eye-level, keeping ${멤버} centered from @이미지1.
ACTION: Start from @이미지1. ${일}
LIP SYNC: Strictly synchronize the mouth and jaw to the Mongolian speech in @오디오1; lips softly closed during the 0.35s silent padding before and after the line.
SUBJECTS: Keep the exact face, hair and outfit identical to @이미지1. Natural breathing and blinking.
NOT: No text, no subtitles, no watermark, no extra hands or fingers, no mouth jitter during silence, no frozen faces.
`;
}

function 대본글({ 멤버, 포맷, 칸표 }) {
  return `# PULSE실사 대본 초안(몽골어) — 원어민 검문 전 · 출연 ${멤버} · 포맷 ${포맷}
# 캡션 첫 줄은 인사말 대신 가치 훅으로 열고, 끝에 저마찰 댓글 참여 장치(1~4 번호 투표 · 상황 고르기 · 다음 표현 신청)를 하나 둔다
${칸표.줄.map((k) => `[${k.컷} ${k.초}초] (${k.일}) — `).join('\n')}
[끝] ${기본CTA}
`;
}

function 준비글({ 편폴더, 멤버, 포맷, 주제, 날짜, 슬롯 }) {
  const c = 캐스팅[멤버];
  const 팀 = 팀표기(c);
  const 경로 = (안) => 적을경로(편폴더, 안);
  const 영상 = 경로('게시/01-ig-fb-mn/video.mp4');
  const 표지 = 경로('게시/01-ig-fb-mn/cover.png');
  const 시각 = `${슬롯}T${칸시각}`;
  const 판 = 계정들.map((계정) => {
    // Seedream · Seedance로 만든 실사 AI 인물이 나오므로 네 판 모두 AI 표시를 켠다(GA5 · CA7)
    if (계정 === 'lab-youtube') return { 계정, 파일: 영상, 시각, 게시글: 경로('게시/02-youtube-mn/게시문안.txt'), 표지, AI표시: true, 원고: 경로('게시/02-youtube-mn/원고.json') };
    // 몽골어 판이라 캡션 속 한국어 예시 낱말(「오늘」 등)을 상대 날짜로 잘못 보지 않게 판 언어를 적는다(12-08)
    return { 계정, 파일: 영상, 시각, 게시글: 경로(`게시/01-ig-fb-mn/캡션_mn_${계정.replace(/^lab-/, '')}.txt`), 첫댓글: 경로('게시/01-ig-fb-mn/첫댓글_mn.txt'), 표지, AI표시: true, 언어: 'mn' };
  });
  return {
    브랜드: 'LAB',
    날짜,
    슬롯,
    성격: '상시',
    역할: '유입',
    형식: 'PULSE실사',
    실사포맷: 포맷,
    출연멤버: 멤버,
    시한: null,
    상태: '제작 중',
    제목: `${팀} ${멤버} · ${포맷}${주제 ? ` — ${주제}` : ''}(${슬롯} 14:00 칸)`,
    기획: 경로('기획.md'),
    최종본: [영상],
    판,
    미룰편: [],
    끝줄: 기본CTA,
    빠진판: { 'lab-telegram': '2026-12-03 발행 중단' },
  };
}

/** 잠금 파일 자리 — os.tmpdir()/synk-template-locks/<실경로 지문>.lock.sqlite(저장소 밖 · Windows는 대소문자 무시) */
// SYNK_TEMPLATE_LOCK_DIR — 시험이 CLI 자식 실행까지 시험 전용 잠금 폴더를 쓰게 하는 자리(2026-12-07 CC10)
export function 잠금경로(대상, { 잠금폴더 = process.env.SYNK_TEMPLATE_LOCK_DIR || path.join(os.tmpdir(), 'synk-template-locks') } = {}) {
  const 열쇠 = 경로열쇠(실경로(대상)); // 정션 · 심볼릭 링크를 거친 경로도 같은 잠금(GB3)
  return path.join(잠금폴더, `${crypto.createHash('sha256').update(열쇠).digest('hex').slice(0, 24)}.lock.sqlite`);
}

/**
 * 편 세우기 → { 편폴더, 편이름, 멤버, 포맷, 슬롯, 날짜, 직전, 다음, 실행, 쓸것, 덮어쓸것, 지울것, 경고, 남은일, 칸표, 준비 }
 * 실행이 거짓이면 아무것도 쓰지 않는다. 이미 있는 게시/준비.json은 덮어쓰기 없이 오류(편틀오류).
 * 이미 있는 다른 파일은 미리 보기에서 덮어쓸것으로 알리고, 실행이면 덮어쓰기 없이 아무것도 쓰지 않고 멈춘다.
 * 실행이면 편 폴더 OS잠금을 쥔 채로 순번을 읽고 쓴다.
 */
export function 편세우기(opts = {}) {
  const { 편폴더: 편, 실행 = false, 잠금폴더 = undefined, 잠금기다림ms = 10000, 마케팅폴더: 마케팅입력 = undefined } = opts;
  if (!편) throw new 편틀오류('<편 폴더>가 필요하다');
  const 잠금들 = [];
  const 잠그기 = (대상, 뜻) => {
    const 잠금 = OS잠금(잠금경로(대상, 잠금폴더 ? { 잠금폴더 } : {}), { 기다림ms: 잠금기다림ms });
    if (잠금.busy) throw new 편틀오류(`다른 실행이 ${뜻}을(를) 잠그고 있다 — 끝난 뒤 다시 실행한다`);
    잠금들.push(잠금);
  };
  try {
    if (실행) {
      // 순번 잠금을 먼저(항상 같은 차례) — 연속 이틀치를 함께 세워도 앞 편이 다 쓰인 뒤 다음 편이 순번을 읽는다(GB2 · CB2)
      const 마케팅폴더 = 마케팅입력 === undefined || 마케팅입력 === null ? 기본마케팅폴더 : path.resolve(마케팅입력);
      잠그기(마케팅폴더, `마케팅 폴더 ${path.basename(마케팅폴더)} PULSE 실사 순번`);
      잠그기(path.resolve(편), `편 폴더 ${path.basename(path.resolve(편))}`);
    }
    return 편세우기안(opts);
  } finally {
    for (const 잠금 of 잠금들.reverse()) 잠금.풀기();
  }
}

function 편세우기안(opts) {
  const { 편폴더: 편, 멤버: 멤버입력 = null, 포맷: 포맷입력 = null, 주제 = null, 슬롯: 슬롯입력 = null, 마케팅폴더: 마케팅입력 = undefined,
    실행 = false, 덮어쓰기 = false, 기준건너뜀 = false, 기준impl = null, 시험고리 = null } = opts;
  const 편폴더 = path.resolve(편);
  const 편이름 = path.basename(편폴더);
  if (fs.existsSync(path.join(편폴더, '게시', '준비.json')) && !덮어쓰기) throw new 편틀오류(`이미 있는 게시/준비.json — 덮지 않는다(정말 다시 세우려면 --덮어쓰기): ${편이름}/게시/준비.json`);
  if (슬롯입력 !== null && !달력날짜인가(String(슬롯입력))) throw new 편틀오류(`--슬롯은 실제 달력 날짜 YYYY-MM-DD: ${슬롯입력}`);
  const 폴더날 = 폴더날짜(편이름);
  if (폴더날 && !달력날짜인가(폴더날)) throw new 편틀오류(`편 폴더 이름의 날짜가 달력에 없다: ${편이름}`);
  if (멤버입력 !== null && !멤버들.includes(멤버입력)) throw new 편틀오류(`--멤버는 ${멤버들.join('|')}: ${멤버입력}`);
  const 포맷지정 = 포맷입력 !== null ? 포맷맞추기(포맷입력) : null;
  if (포맷입력 !== null && !포맷지정) throw new 편틀오류(`--포맷은 ${포맷들.join('|')}: ${포맷입력}`);
  if (주제 !== null && [...String(주제)].length > 60) throw new 편틀오류('--주제는 60자 이하');
  // 명시한 --마케팅폴더가 없으면 빈 순번으로 넘기지 않고 멈춘다(GA11)
  const 마케팅폴더 = 마케팅입력 === undefined || 마케팅입력 === null ? 기본마케팅폴더 : path.resolve(마케팅입력);
  if (마케팅입력 !== undefined && 마케팅입력 !== null && !(fs.existsSync(마케팅폴더) && fs.statSync(마케팅폴더).isDirectory())) {
    throw new 편틀오류(`--마케팅폴더가 없다(순번을 못 읽는다): ${마케팅입력}`);
  }
  const 경고 = [];
  if (!/^LAB_/.test(편이름)) 경고.push(`편 폴더 이름이 LAB_리벳 · LAB_녹틴 · LAB_PULSE_ · LAB_윤슬_ · LAB_노아_ · LAB_시우_(또는 옛 LAB_오팔린)로 시작하지 않는다(${편이름}) — 다음 편을 세울 때 이 편이 순번(멤버 · 포맷)에서 빠진다`);
  else if (!실사폴더꼴.test(편이름)) 경고.push(`편 폴더 이름이 권장 접두(LAB_리벳 · LAB_녹틴 · LAB_PULSE_ · LAB_윤슬_ · LAB_노아_ · LAB_시우_ · 옛 LAB_오팔린)가 아니다(${편이름}) — 공용 tools/새편.js의 전용 틀 자동 분기에서 빠진다`);
  const 날짜 = 폴더날 || 오늘KST();
  const 슬롯 = 슬롯입력 || 날짜더하기(날짜, 1);
  const 목록 = 실사편목록(마케팅폴더, { 제외: 편이름, 경고 });
  // 같은 슬롯 날짜의 다른 실사 편 — 같은 14:00 칸에 두 편을 세우지 않는다(GB1 · CB1)
  const 같은날 = 목록.filter((x) => x.날짜 === 슬롯);
  if (같은날.length && !덮어쓰기) throw new 편틀오류(`같은 슬롯(${슬롯} 14:00)에 이미 PULSE 실사 편이 있다 — 두 편을 세우지 않는다(정말 세우려면 --덮어쓰기): ${같은날.map((x) => x.이름).join(', ')}`);
  if (같은날.length) 경고.push(`같은 슬롯(${슬롯} 14:00)에 이미 PULSE 실사 편이 있다 — 한 칸에 두 편이 나간다: ${같은날.map((x) => x.이름).join(', ')}`);
  const 앞편들 = 목록.filter((x) => x.날짜 < 슬롯);
  const 직전 = 앞편들.length ? 앞편들[앞편들.length - 1] : null;
  const 다음 = 목록.find((x) => x.날짜 > 슬롯) || null; // 빈 날짜를 채울 때 바로 뒤 편(GA10)
  const 접두기대 = 접두기대찾기(편이름);
  const 접두후보 = 접두기대
    ? (접두기대.종류 === '팀' ? 멤버들.filter((m) => 캐스팅[m].팀 === 접두기대.값) : [접두기대.값])
    : null;
  const 멤버 = 멤버입력 || 다음멤버고르기(앞편들, { 다음편: 다음, 후보: 접두후보 });
  const 포맷 = 포맷지정 || 다음포맷고르기(앞편들, { 다음편: 다음 });
  // 폴더 접두(팀 · 솔로 이름)와 실제 출연 멤버가 어긋나면 경고(명시적 --멤버 지정 등 · 중립 접두 LAB_PULSE_ 권장)
  if (접두기대) {
    const 어긋남 = 접두기대.종류 === '팀' ? 캐스팅[멤버].팀 !== 접두기대.값 : 멤버 !== 접두기대.값;
    if (어긋남) 경고.push(`폴더 접두(${편이름})는 ${접두기대.값}인데 출연 멤버는 ${멤버}(${캐스팅[멤버].팀})이다 — 중립 접두 LAB_PULSE_ 또는 --멤버 지정을 맞춘다`);
  }
  const 남은일 = [];
  if (직전 && 직전.멤버 === 멤버) 남은일.push(`직전 편(${직전.이름})과 같은 멤버 ${멤버} — 이틀 연속이다(시각 다양성 관문 ㉘ opalin-member-repeat)`);
  if (직전 && 직전.포맷 === 포맷) 남은일.push(`직전 편(${직전.이름})과 같은 포맷 ${포맷} — 이틀 연속이다(시각 다양성 관문 ㉘ opalin-format-repeat)`);
  if (다음 && 다음.멤버 === 멤버) 남은일.push(`다음 편(${다음.이름})과 같은 멤버 ${멤버} — 이틀 연속이다(시각 다양성 관문 ㉘ opalin-member-repeat)`);
  if (다음 && 다음.포맷 === 포맷) 남은일.push(`다음 편(${다음.이름})과 같은 포맷 ${포맷} — 이틀 연속이다(시각 다양성 관문 ㉘ opalin-format-repeat)`);
  const 칸표 = 칸표만들기(포맷, 멤버);
  const 준비 = 준비글({ 편폴더, 멤버, 포맷, 주제, 날짜, 슬롯 });

  const 계획 = [];
  const 넣기 = (안, 내용) => 계획.push([안, 내용]);
  넣기('기획.md', 기획글({ 편이름, 멤버, 포맷, 주제, 슬롯, 칸표, 직전, 다음, 편폴더 }));
  for (const k of 칸표.줄) {
    넣기(`이미지지시문/${k.컷}.txt`, 이미지지시문({ 멤버, 일: k.일 }));
    넣기(`영상지시문/${k.컷}.txt`, 영상지시문({ 멤버, 길이: k.길이, 일: k.일 }));
  }
  넣기('에셋/pulse_endcard.svg', 엔드카드SVG({ 멤버, 포맷, CTA: 기본CTA }));
  넣기('검문/대본_mn.txt', 대본글({ 멤버, 포맷, 칸표 }));
  넣기('게시/준비.json', JSON.stringify(준비, null, 2) + '\n');

  const 덮어쓸것 = 계획.map(([안]) => 안).filter((안) => fs.existsSync(path.join(편폴더, ...안.split('/'))));
  // 새 칸표 컷 수보다 큰 번호의 옛 지시문(덮어쓰기로 다시 세울 때 남으면 꾸러미가 없는 컷을 굽는다 · GA9)
  const 새컷 = new Set(칸표.줄.map((k) => `${k.컷}.txt`));
  const 지울것 = [];
  for (const 칸 of ['이미지지시문', '영상지시문']) {
    let 이름들 = [];
    try { 이름들 = fs.readdirSync(path.join(편폴더, 칸)); } catch { /* 없음 */ }
    // 새 칸표 컷 수보다 큰 번호만 지운다 — C00.txt 같은 비초과 파일은 남긴다(GB6)
    for (const n of 이름들.sort(코드포인트)) { const m = /^C(\d{2})\.txt$/.exec(n); if (m && Number(m[1]) > 칸표.줄.length && !새컷.has(n)) 지울것.push(`${칸}/${n}`); }
  }
  // 옛 오팔린 편을 --덮어쓰기로 다시 세울 때 기존 vfx_계획이 참조하지 않는 고아 에셋/opalin_endcard.svg만 정리한다(GA1)
  if (fs.existsSync(path.join(편폴더, '에셋', 'opalin_endcard.svg'))) {
    const 참조계획 = 옛엔드카드참조하나(편폴더);
    if (참조계획) 경고.push(`기존 ${참조계획}이 에셋/opalin_endcard.svg를 참조하므로 지우지 않았다 — AE 계획을 에셋/pulse_endcard.svg로 바꾼 뒤 정리한다`);
    else 지울것.push('에셋/opalin_endcard.svg');
  }
  if (실행 && (덮어쓸것.length || 지울것.length) && !덮어쓰기) {
    const 걸린 = [...덮어쓸것, ...지울것];
    throw new 편틀오류(`이미 있는 파일 ${걸린.length}개 — 덮지 않는다(정말 다시 세우려면 --덮어쓰기): ${걸린.slice(0, 5).join(', ')}${걸린.length > 5 ? ' …' : ''}`);
  }
  const 쓸것 = 계획.map(([안]) => 안);
  if (실행) {
    // 쓰기 · 지우기 자리를 모두 먼저 검증하고(정션 탈출 차단 · GB3), 임시 파일 → 바꿔 끼우기 · 실패 시 되돌리기로 쓴다(GB5)
    쓰기대상검증(편폴더, [...쓸것, ...지울것]);
    원자쓰기(편폴더, 계획, { 덮어쓰기, 지울것, 시험고리 });
  }
  if ((덮어쓸것.length || 지울것.length) && !덮어쓰기) 남은일.push(`이미 있는 파일 ${덮어쓸것.length + 지울것.length}개 — --실행은 --덮어쓰기 없이 멈춘다: ${[...덮어쓸것, ...지울것].join(', ')}`);
  for (const 줄 of 경고) 남은일.push(`경고: ${줄}`);
  남은일.push('몽골어 대사 쓰기 · 원어민 검문 → 시작 그림 → 립싱크 영상 → 입모양 검사 → AE 마감(--음량마감 --입모양 --학습갱신) → 올리기전검사');
  if (실행 && !기준건너뜀) {
    const 기준 = 기준impl || ((dir) => require(path.join(뿌리, 'tools', '영상기준.js')).main([dir]));
    if (기준(편폴더) !== 0) 남은일.push('영상 기준 읽기가 실패했다 — node tools/영상기준.js <편 폴더> 로 다시 읽는다');
  }
  return { 편폴더, 편이름, 멤버, 포맷, 주제, 슬롯, 날짜, 직전, 다음, 실행, 쓸것, 덮어쓸것, 지울것, 경고, 남은일, 칸표, 준비 };
}

const 값옵션 = new Set(['--멤버', '--포맷', '--주제', '--슬롯', '--마케팅폴더']);
const 깃발 = new Set(['--기준건너뜀', '--덮어쓰기', '--실행', '--json', '--도움말', '-h']);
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

const 도움말 = `node docs/마케팅/LAB_오팔린틀/틀/새편.mjs <편 폴더> [--멤버 ${멤버들.join('|')}] [--포맷 <TOP5>] [--주제 <글>] [--슬롯 YYYY-MM-DD] [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기] [--실행] [--json]`;

export function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  if (o['--도움말'] || o['-h'] || !argv.length) { console.log(도움말); return 0; }
  try {
    if (o._.length !== 1) throw new 편틀오류('<편 폴더> 하나가 필요하다');
    const r = 편세우기({ 편폴더: o._[0], 멤버: o['--멤버'] ?? null, 포맷: o['--포맷'] ?? null, 주제: o['--주제'] ?? null, 슬롯: o['--슬롯'] ?? null,
      마케팅폴더: o['--마케팅폴더'] ? path.resolve(o['--마케팅폴더']) : undefined, 기준건너뜀: !!o['--기준건너뜀'], 덮어쓰기: !!o['--덮어쓰기'], 실행: !!o['--실행'] });
    if (o['--json']) { const { 편폴더, ...나머지 } = r; console.log(JSON.stringify({ ok: true, ...나머지 }, null, 1)); return 0; }
    console.log(`${r.실행 ? '세움' : '미리 보기(--실행이면 쓴다)'}: ${r.편이름} · ${r.멤버} · ${r.포맷} · 칸 ${r.슬롯} 14:00 · ${r.칸표.줄.length}컷 ${r.칸표.총.toFixed(1)}초 · 직전 ${r.직전 ? r.직전.이름 : '없음'}`);
    console.log(`  쓸 파일 ${r.쓸것.length}개${r.덮어쓸것.length ? ` · 이미 있는 파일 ${r.덮어쓸것.length}개(--덮어쓰기 없이는 --실행이 멈춘다)` : ''}${r.지울것.length ? ` · 지울 옛 지시문 ${r.지울것.length}개` : ''}`);
    for (const 줄 of r.남은일) console.log(`  - ${줄}`);
    return 0;
  } catch (e) {
    if (e instanceof 편틀오류) { if (o['--json']) console.log(JSON.stringify({ ok: false, 사유: e.message })); else console.error(`멈춤: ${e.message}`); return 1; }
    throw e;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();
