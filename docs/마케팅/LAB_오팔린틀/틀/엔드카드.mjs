#!/usr/bin/env node
// PULSE 실사 편 엔드카드 — 1080×1920 벡터 SVG(2026-12-07 · 2026-12-09 현역 2팀 8명+전속 솔로 3인 개편). tools/vfx/에펙_조립.mjs 계획의 endcard.file로 바로 넣는다(.svg 벡터 → AE 연속 래스터화).
//
//   node docs/마케팅/LAB_오팔린틀/틀/엔드카드.mjs <출력.svg> --멤버 <카린|레아|루이|보니|태혁|카일|제이든|도하|윤슬|노아|시우|전원> --포맷 <포맷> [--CTA <몽골어 글>] [--덮어쓰기]
//   출력은 .svg 확장자만 받고, 이미 있는 파일은 --덮어쓰기 없이 덮지 않는다(2026-12-07 GB7). 옵션 값이 빠지면 멈춘다(GB14).
//
// 들어가는 것: SYNK LAB × RIVET/NOCTIN/PULSE 워드마크 · 패싯 엠블럼(순수 경로) · 멤버 이름 · 포맷 · 몽골어 CTA. 글은 모두 XML 이스케이프(& < > " ')한다.
// 글 자리는 cover916 안전선(위 150 · 아래 320 · 좌우 70) 안이다. 긴 CTA는 두 줄 · 글자 줄임(최소 34px)으로 940px 안에 맞춘다.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const W = 1080;
export const H = 1920;
export const 안전선 = Object.freeze({ 위: 150, 아래: 320, 좌우: 70 });
// PULSE v5 현역 11인(RIVET 4 · NOCTIN 4 · 전속 솔로 3) 멤버 고유 고대비 배지 색(흰 글자 대비 ≥ 5:1 · 다크 스크림 위 구분)
export const 멤버색 = Object.freeze({
  카린: '#334155',
  레아: '#3B234A',
  루이: '#1E3A8A',
  보니: '#1D4ED8',
  태혁: '#1E293B',
  카일: '#4B5563',
  제이든: '#3730A3',
  도하: '#1E40AF',
  윤슬: '#475569',
  노아: '#0F766E',
  시우: '#0369A1',
  전원: '#2563EB',
});
export const 은퇴멤버들 = Object.freeze(['세린', '미아', '소이', '재윤', '유찬']);
const 은퇴로마자 = new Set(['SERIN', 'MIA', 'SOYI', 'JAEYUN', 'YUCHAN']);
export const 멤버로마자 = Object.freeze({
  카린: 'KARIN',
  레아: 'REA',
  루이: 'RUI',
  보니: 'BONI',
  태혁: 'TAEHYUK',
  카일: 'KYLE',
  제이든: 'JAYDEN',
  도하: 'DOHA',
  윤슬: 'YUNSEUL',
  노아: 'NOAH',
  시우: 'SIWOO',
  전원: 'PULSE',
});
export const 멤버팀 = Object.freeze({
  카린: 'RIVET',
  레아: 'RIVET',
  루이: 'RIVET',
  보니: 'RIVET',
  태혁: 'NOCTIN',
  카일: 'NOCTIN',
  제이든: 'NOCTIN',
  도하: 'NOCTIN',
  윤슬: 'PULSE',
  노아: 'PULSE',
  시우: 'PULSE',
  전원: 'PULSE',
});
export const 포맷이름 = Object.freeze({
  한단어억양: 'Нэг үг · 4 өнгө аяс',
  현지어인사: 'Мэндчилгээ',
  교과서vs진짜POV: 'Сурах бичиг vs Жинхэнэ',
  귀테스트: '3 секундын чихний сорил',
  K팝드라마속뜻: 'K-pop · K-drama нууц утга',
});
export const 기본CTA = 'Сэтгэгдэлд бичээрэй!';
export const CTA안전폭 = W - 2 * 안전선.좌우; // 940px
export const CTA글크기 = Object.freeze({ 기본: 56, 최소: 34 });

// 글자 폭(em) 보수 추정 — 넓은 글리프 0.88 · 대문자 0.74 · 소문자 0.62 · 한글 1.02 · CJK 전각 1.0 · 빈칸 0.32 · 그 밖 0.62(2026-12-07 GA13 · GB13)
const 넓은글리프 = new Set([...'WMШЩЖЮФЫДwmшщжюфыд@%']);
function 글자em(ch) {
  if (넓은글리프.has(ch)) return 0.88;
  if (/\s/u.test(ch)) return 0.32;
  if (/[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/u.test(ch)) return 1.02;
  // CJK 한자 · 가나 · 전각 기호와 문장부호(「」 · 。 · ！ 등)는 한 칸 전각(1.0em) — 0.34 · 0.62로 얕게 재면 안전선을 넘는다(GB13)
  if (/[\u2E80-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF01-\uFF60\uFFE0-\uFFE6]/u.test(ch)) return 1.0;
  if (/\p{Lu}/u.test(ch)) return 0.74;
  if (/\p{Ll}/u.test(ch)) return 0.62;
  if (/[.,:;!'|ʼ·]/u.test(ch)) return 0.34;
  return 0.62;
}
/** 글 한 줄의 어림 폭(px) */
export const 글폭 = (글, 크기) => [...String(글)].reduce((합, ch) => 합 + 글자em(ch), 0) * 크기;

/** 두 줄로 나눈다 — 가운데에 가까운 빈칸에서(빈칸이 없으면 글자 가운데에서) */
function 두줄(글) {
  const 낱 = [...글];
  const 빈칸 = 낱.map((c, i) => (c === ' ' ? i : -1)).filter((i) => i > 0);
  const 가운데 = 낱.length / 2;
  const 자리 = 빈칸.length ? 빈칸.reduce((a, b) => (Math.abs(b - 가운데) < Math.abs(a - 가운데) ? b : a)) : Math.ceil(가운데);
  return [낱.slice(0, 자리).join('').trim(), 낱.slice(자리).join('').trim()].filter(Boolean);
}

/**
 * CTA를 안전 폭(940px) 안에 맞춘다 → { 줄: [글…], 크기 }.
 * 한 줄로 56px에 들어가면 그대로, 아니면 두 줄로 나눠 56px부터 34px까지 줄여 보고, 34px 두 줄로도 넘치면 줄 끝을 「…」로 자른다.
 */
export function CTA맞추기(CTA, { 폭 = CTA안전폭, 기본 = CTA글크기.기본, 최소 = CTA글크기.최소 } = {}) {
  const 글 = String(CTA ?? '').replace(/\s+/g, ' ').trim();
  if (글폭(글, 기본) <= 폭) return { 줄: [글], 크기: 기본 };
  const 나눔 = 두줄(글);
  for (let 크기 = 기본; 크기 >= 최소; 크기 -= 2) if (나눔.every((줄) => 글폭(줄, 크기) <= 폭)) return { 줄: 나눔, 크기 };
  const 자르기 = (줄) => { let 낱 = [...줄]; while (낱.length && 글폭(`${낱.join('')}…`, 최소) > 폭) 낱 = 낱.slice(0, -1); return `${낱.join('').trimEnd()}…`; };
  return { 줄: 나눔.map((줄) => (글폭(줄, 최소) <= 폭 ? 줄 : 자르기(줄))), 크기: 최소 };
}

/** XML 특수문자 다섯을 모두 바꾸고, XML 1.0에서 못 쓰는 제어 문자는 지운다 */
export function xml이스케이프(s) {
  return String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 엔드카드 SVG 글 — { 멤버, 포맷, CTA } (공백 정규화 · 은퇴 모델 및 미등록/프로토타입 키 fail-closed 차단) */
export function 엔드카드SVG({ 멤버 = '전원', 포맷 = '', CTA = 기본CTA } = {}) {
  const 이름 = String(멤버 ?? '전원').trim();
  if (은퇴멤버들.includes(이름) || 은퇴로마자.has(이름.toUpperCase())) {
    throw new Error(`은퇴한 모델은 엔드카드를 만들 수 없다: ${이름}`);
  }
  if (!Object.hasOwn(멤버색, 이름)) {
    throw new Error(`지원하지 않는 멤버 이름이다(현역 11인 또는 전원만 허용): ${이름 || '(빈 값)'}`);
  }
  const 색 = 멤버색[이름];
  const 로마자 = 멤버로마자[이름];
  const 팀 = 멤버팀[이름];
  const 포맷글 = 포맷이름[포맷] || String(포맷 || '');
  const x = xml이스케이프;
  const 가운데 = W / 2;
  const cta = CTA맞추기(CTA);
  const 끝기준선 = H - 안전선.아래 - 60;
  const 줄간격 = Math.round(cta.크기 * 1.18);
  const cta글 = cta.줄.map((줄, i) => `<text x="${가운데}" y="${끝기준선 - (cta.줄.length - 1 - i) * 줄간격}" font-family="InterTight, 'Inter Tight', SUIT, sans-serif" font-size="${cta.크기}" font-weight="800" fill="#FFFFFF">${x(줄)}</text>`).join('\n    ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <!-- PULSE 실사 엔드카드 · docs/마케팅/LAB_오팔린틀/틀/엔드카드.mjs · 글 자리는 안전선(위 ${안전선.위} · 아래 ${안전선.아래} · 좌우 ${안전선.좌우}) 안 -->
  <defs>
    <linearGradient id="pulse-accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/>
      <stop offset="0.45" stop-color="#DCE7FF"/>
      <stop offset="1" stop-color="${색}"/>
    </linearGradient>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0B1020" stop-opacity="0"/>
      <stop offset="1" stop-color="#0B1020" stop-opacity="0.72"/>
    </linearGradient>
  </defs>
  <rect x="0" y="${H - 900}" width="${W}" height="900" fill="url(#scrim)"/>
  <g id="pulse-emblem" transform="translate(${가운데} 470)">
    <path d="M0 -96 L70 0 L0 96 L-70 0 Z" fill="url(#pulse-accent)" stroke="#FFFFFF" stroke-width="4"/>
    <path d="M0 -60 L44 0 L0 60 L-44 0 Z" fill="#FFFFFF" fill-opacity="0.85"/>
    <path d="M0 -30 L22 0 L0 30 L-22 0 Z" fill="${색}"/>
  </g>
  <g id="wordmark" font-family="InterTight, 'Inter Tight', SUIT, sans-serif" text-anchor="middle" fill="#FFFFFF">
    <text x="${가운데}" y="680" font-size="44" font-weight="600" letter-spacing="8">SYNK LAB × ${x(팀)}</text>
    <path d="M${가운데 - 300} 712 L${가운데 + 300} 712" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2"/>
  </g>
  <g id="member" text-anchor="middle" fill="#FFFFFF">
    <text x="${가운데}" y="1060" font-family="SUIT, sans-serif" font-size="120" font-weight="900">${x(이름)}</text>
    <text x="${가운데}" y="1130" font-family="InterTight, 'Inter Tight', sans-serif" font-size="40" font-weight="700" letter-spacing="10" fill-opacity="0.9">${x(로마자)}</text>
  </g>
  <g id="format" text-anchor="middle">
    <rect x="${안전선.좌우 + 60}" y="1200" width="${W - 2 * (안전선.좌우 + 60)}" height="92" rx="46" fill="${색}" fill-opacity="0.92" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="2"/>
    <text x="${가운데}" y="1260" font-family="InterTight, 'Inter Tight', SUIT, sans-serif" font-size="40" font-weight="700" fill="#FFFFFF">${x(포맷글)}</text>
  </g>
  <g id="cta" text-anchor="middle">
    ${cta글}
    <text x="${가운데}" y="${H - 안전선.아래 - 4}" font-family="DMMono, 'DM Mono', monospace" font-size="30" fill="#FFFFFF" fill-opacity="0.8">@synk.mn</text>
  </g>
</svg>
`;
}

/** 파일로 쓴다(임시 파일 → rename) — 돌려주는 값: { 파일, 바이트 }. .svg만 받고, 덮어쓰기가 거짓이면 이미 있는 파일을 덮지 않는다(GB7) */
export function 엔드카드쓰기(파일, opts = {}) {
  const { 덮어쓰기 = false, ...카드 } = opts;
  if (path.extname(String(파일)).toLowerCase() !== '.svg') throw new Error(`출력은 .svg 파일이어야 한다: ${path.basename(String(파일))}`);
  const 글 = 엔드카드SVG(카드);
  fs.mkdirSync(path.dirname(path.resolve(파일)), { recursive: true });
  const 있음 = fs.existsSync(파일);
  if (있음 && fs.statSync(파일).isDirectory()) throw new Error(`출력 자리가 폴더다: ${path.basename(파일)}`);
  if (있음 && !덮어쓰기) throw new Error(`이미 있는 파일 — 덮지 않는다(정말 덮으려면 --덮어쓰기): ${path.basename(파일)}`);
  const 임시 = `${파일}.tmp-${process.pid}-${Date.now().toString(36)}`;
  try {
    fs.writeFileSync(임시, 글, { encoding: 'utf8', flag: 'wx' });
    if (덮어쓰기) fs.renameSync(임시, 파일);
    else {
      // 그 사이 다른 실행이 만든 파일도 덮지 않는다(하드링크를 못 거는 파일 시스템은 COPYFILE_EXCL)
      try { fs.linkSync(임시, 파일); } catch (e) { if (e.code === 'EEXIST') throw e; fs.copyFileSync(임시, 파일, fs.constants.COPYFILE_EXCL); }
      fs.rmSync(임시, { force: true });
    }
  } catch (e) { fs.rmSync(임시, { force: true }); throw e; }
  return { 파일, 바이트: Buffer.byteLength(글) };
}

const 값옵션 = ['--멤버', '--포맷', '--CTA'];
/** 인자 읽기 — 값 옵션 뒤에 값이 없거나 다른 옵션이 오면 멈춘다(GB14) */
export function 인자읽기(argv) {
  const o = { _: [], 덮어쓰기: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (값옵션.includes(a)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${a} 뒤에 값이 필요하다`);
      o[a] = argv[++i];
    } else if (a === '--덮어쓰기') o.덮어쓰기 = true;
    else if (a.startsWith('--')) throw new Error(`모르는 옵션: ${a}`);
    else o._.push(a);
  }
  return o;
}

const 사용법 = '사용: node docs/마케팅/LAB_오팔린틀/틀/엔드카드.mjs <출력.svg> --멤버 <이름> --포맷 <포맷> [--CTA <글>] [--덮어쓰기]';

export function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(`${e.message}\n${사용법}`); return 2; }
  if (o._.length !== 1) { console.error(사용법); return 2; }
  const 출력 = o._[0];
  if (path.extname(출력).toLowerCase() !== '.svg') { console.error(`출력은 .svg 파일이어야 한다: ${path.basename(출력)}\n${사용법}`); return 2; }
  try {
    const r = 엔드카드쓰기(출력, { 멤버: o['--멤버'] || '전원', 포맷: o['--포맷'] || '', CTA: o['--CTA'] || 기본CTA, 덮어쓰기: o.덮어쓰기 });
    console.log(`엔드카드: ${path.basename(r.파일)} (${r.바이트}바이트)`);
    return 0;
  } catch (e) { console.error(`멈춤: ${e.message}`); return 1; }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();
