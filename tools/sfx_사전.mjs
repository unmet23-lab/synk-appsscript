#!/usr/bin/env node
// SYNK 사건별 CC0 소리 사전 — 매일 숏폼에서 되풀이되는 사건(전후 공개 · 전환 · 팝업 · 클릭 …)마다
// 검증된 CC0 효과음을 모아 두고, 큐 시트에서 바로 골라 Remotion 프레임 단위 트랙(sfx_트랙.json)으로 바꾼다.
// 외부 npm 패키지 없이 Node 내장 모듈만 쓴다.
//
//   node tools/sfx_사전.mjs 점검
//   node tools/sfx_사전.mjs 찾기 --큐 sfx_큐.json [--밖 매칭결과.json] [--json]
//   node tools/sfx_사전.mjs 채우기 [--갈래 transition_whoosh,text_pop] [--개수 3] [--earshot]
//   node tools/sfx_사전.mjs 리모션변환 --큐 sfx_큐.json --매칭 매칭결과.json --remotion <편>/remotion [--fps 30] [--실행]
//
// 장부: docs/마케팅/제작양식/소리사전_장부.json (공개 저장소 — 메타데이터 · 출처 · sha256만)
// 원본: 장부의 보관폴더기본(D:\data\synk-sfx-dict) 또는 --보관폴더 · SYNK_SFX_DICT 환경 변수 (저장소 밖)

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { 받기, 안전이름, 인자읽기, earshot순위, EarShot없음, 라이선스정규화, cc0증서주소인가, 원출처주소인가 } from './sfx_오픈버스.mjs';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
export const 기본사전경로 = path.resolve(여기, '..', 'docs', '마케팅', '제작양식', '소리사전_장부.json');
export const 기본보관폴더 = 'D:\\data\\synk-sfx-dict';
const 갈래필수키 = ['id', 'defaultQuery', 'defaultEarshotDesc', '추천게인dB', '항목'];

// ─────────────────────────────── 읽기 · 쓰기

export function 사전읽기(경로 = 기본사전경로) {
  const 글 = fs.readFileSync(경로, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(글);
}

export function 사전저장(경로 = 기본사전경로, 데이터) {
  const 검 = 사전검증(데이터);
  if (!검.통과) throw new Error(`소리 사전 검증 실패로 저장하지 않습니다:\n  ${검.오류.slice(0, 10).join('\n  ')}`);
  fs.mkdirSync(path.dirname(path.resolve(경로)), { recursive: true });
  fs.writeFileSync(경로, JSON.stringify(데이터, null, 2) + '\n', 'utf8');
  return 검;
}

/**
 * 보관 폴더: 옵션 > SYNK_SFX_DICT > 장부의 보관폴더기본 > 기본값.
 * Windows가 아닌 곳에서 드라이브 경로(D:\…)는 작업 트리 안의 상대 경로로 풀려 버리므로 멈춘다(12-07 교차 검수 P1).
 * --보관폴더 · SYNK_SFX_DICT · 장부 · 기본값 어느 출처에서 왔든 똑같이 막는다(12-07 R2 P1).
 */
export function 보관폴더정하기(사전, 보관폴더, { platform = process.platform } = {}) {
  const [값, 출처, 풀기] = 보관폴더 && 보관폴더 !== true ? [String(보관폴더), '--보관폴더', true]
    : process.env.SYNK_SFX_DICT ? [process.env.SYNK_SFX_DICT, 'SYNK_SFX_DICT 환경 변수', true]
      : 사전?.보관폴더기본 ? [String(사전.보관폴더기본), '장부의 보관폴더기본', false]
        : [기본보관폴더, '기본 보관 폴더', false];
  const 글 = String(값).trim();
  if (platform !== 'win32' && /^[A-Za-z]:[\\/]/.test(글)) {
    throw new Error(`Windows 드라이브 경로(${값}, ${출처})는 Linux/macOS에서 쓸 수 없습니다. SYNK_SFX_DICT 환경 변수나 --보관폴더로 이 컴퓨터의 절대 경로를 지정하세요.`);
  }
  // UNC(\\server\share) · 드라이브만 있는 경로(C:sfx) · 역슬래시가 든 경로도 Linux/macOS에서는 작업 트리 안 상대 경로로 풀린다(12-07 3차 P1)
  if (platform !== 'win32' && (/^\\\\/.test(글) || /^[A-Za-z]:/.test(글) || 글.includes('\\'))) {
    throw new Error(`Windows 경로(UNC · 역슬래시, ${값}, ${출처})는 Linux/macOS에서 쓸 수 없습니다. SYNK_SFX_DICT 환경 변수나 --보관폴더로 이 컴퓨터의 POSIX 절대 경로를 지정하세요.`);
  }
  return 풀기 ? path.resolve(값) : 값;
}

/** 파일의 SHA-256(소문자 16진). 없거나 못 읽으면 null. */
export function 파일해시(파일) {
  try {
    if (!fs.statSync(파일).isFile()) return null;
    return crypto.createHash('sha256').update(fs.readFileSync(파일)).digest('hex');
  } catch { return null; }
}

/** 장부 항목의 WAV가 보관 폴더에 실제로 있고 sha256이 맞는지 → { 맞음, 까닭 }. */
export function 항목파일확인(x, 보관폴더) {
  if (!보관폴더) return { 맞음: false, 까닭: '보관 폴더를 모릅니다' };
  const 파일 = path.resolve(보관폴더, String(x?.file || ''));
  if (!fs.existsSync(파일)) return { 맞음: false, 까닭: `보관 폴더에 파일이 없습니다(${x?.file})` };
  const 해시 = 파일해시(파일);
  if (!해시) return { 맞음: false, 까닭: `파일을 읽지 못했습니다(${x?.file})` };
  if (해시 !== x.sha256) return { 맞음: false, 까닭: `sha256이 장부와 다릅니다(${x?.file})` };
  return { 맞음: true, 까닭: '' };
}

// ─────────────────────────────── 검증

const 개인경로 = [
  /[A-Za-z]:[\\/]+Users[\\/]+[^\\/]+/i, // C:\Users\<이름>
  /(^|[\s"'(])\/(home|Users)\/[^/\s]+/, // /home/<이름>, /Users/<이름>
  /\\\\[^\\/\s]+\\[^\\/\s]+/, // \\서버\공유
  /AppData[\\/]/i,
  /OneDrive[\\/]/i,
];

/** 객체 안의 모든 글에서 개인 경로처럼 보이는 것을 찾는다. */
export function 개인경로찾기(값, 자리 = '') {
  const 걸림 = [];
  const 훑기 = (v, k) => {
    if (typeof v === 'string') { if (개인경로.some((re) => re.test(v))) 걸림.push(`${k}: ${v.slice(0, 80)}`); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => 훑기(x, `${k}[${i}]`)); return; }
    if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) 훑기(vv, k ? `${k}.${kk}` : kk);
  };
  훑기(값, 자리);
  return 걸림;
}

/** licenseProof 글 안에 진짜 CC0 증서 주소가 하나라도 있나(「… (https://creativecommons.org/publicdomain/zero/1.0/)」 꼴). */
const 증빙에CC0증서 = (글) => (String(글 || '').match(/https?:\/\/[^\s()<>"']+/gi) || []).some((u) => cc0증서주소인가(u));

const 절대경로인가 = (p) => /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('/') || p.startsWith('\\');

/** 항목 하나가 사전에 들어갈 자격(CC0 · 출처 · 확인 시각 · sha256 · 상대 경로)을 갖췄는지. 문제 목록을 돌려준다. */
export function 항목문제(x) {
  const 문제 = [];
  if (!x || typeof x !== 'object') return ['항목이 객체가 아닙니다.'];
  if (x.license !== 'cc0') 문제.push(`license가 cc0가 아닙니다(${JSON.stringify(x.license)}).`);
  if (!String(x.license_url || '').trim()) 문제.push('license_url(CC0 증서 주소)이 없습니다.');
  else if (!cc0증서주소인가(x.license_url)) 문제.push(`license_url이 CC0 증서가 아닙니다(${x.license_url}).`);
  if (String(x.licenseProof || '').trim() && !증빙에CC0증서(x.licenseProof)) 문제.push('licenseProof에 CC0 증서 주소(creativecommons.org/publicdomain/zero/)가 없습니다.');
  if (!원출처주소인가(x.foreign_landing_url)) 문제.push('foreign_landing_url(원 출처 페이지)이 없거나 주소가 아닙니다.');
  if (!/^[0-9a-f]{64}$/.test(String(x.sha256 || ''))) 문제.push('sha256이 64자리 소문자 16진이 아닙니다.');
  if (!x.verifiedAt || Number.isNaN(Date.parse(x.verifiedAt))) 문제.push('verifiedAt(확인 시각)이 없거나 날짜가 아닙니다.');
  if (!String(x.licenseProof || '').trim()) 문제.push('licenseProof(라이선스 문구)가 없습니다.');
  if (!String(x.file || '').trim()) 문제.push('file이 없습니다.');
  else if (절대경로인가(String(x.file))) 문제.push(`file은 보관 폴더 기준 상대 경로여야 합니다(${x.file}).`);
  return 문제;
}

export function 사전검증(데이터) {
  const 오류 = [];
  const 경고 = [];
  if (!데이터 || typeof 데이터 !== 'object') return { 통과: false, 오류: ['사전이 객체가 아닙니다.'], 경고, 통계: {} };
  if (데이터.판 !== 1) 오류.push(`판이 1이 아닙니다(${JSON.stringify(데이터.판)}).`);
  const 갈래들 = 데이터.갈래목록;
  if (!Array.isArray(갈래들) || !갈래들.length) return { 통과: false, 오류: [...오류, '갈래목록이 비었습니다.'], 경고, 통계: {} };
  const 본갈래 = new Set();
  const 본sha = new Map();
  const 통계 = { 갈래: 갈래들.length, 항목: 0, 빈갈래: [] };
  for (const g of 갈래들) {
    const 이름 = g?.id ?? '?';
    for (const k of 갈래필수키) if (g?.[k] === undefined || g?.[k] === null || g?.[k] === '') 오류.push(`갈래 ${이름}: ${k}가 없습니다.`);
    if (본갈래.has(이름)) 오류.push(`갈래 id가 겹칩니다: ${이름}`);
    본갈래.add(이름);
    if (g && !/^[a-z][a-z0-9_]*$/.test(String(g.id ?? ''))) 오류.push(`갈래 id는 영문 소문자 · 숫자 · _만 씁니다: ${이름}`);
    if (g && typeof g.추천게인dB !== 'number') 오류.push(`갈래 ${이름}: 추천게인dB는 숫자여야 합니다.`);
    if (!Array.isArray(g?.항목)) { 오류.push(`갈래 ${이름}: 항목은 배열이어야 합니다.`); continue; }
    if (!g.항목.length) 통계.빈갈래.push(이름);
    g.항목.forEach((x, i) => {
      통계.항목++;
      for (const m of 항목문제(x)) 오류.push(`${이름} #${i + 1}${x?.id ? `(${x.id})` : ''}: ${m}`);
      if (x?.sha256 && 본sha.has(x.sha256) && 본sha.get(x.sha256) === 이름) 경고.push(`${이름} #${i + 1}: 같은 파일(sha256)이 갈래 안에 두 번 있습니다.`);
      if (x?.sha256) 본sha.set(x.sha256, 이름);
    });
  }
  for (const m of 개인경로찾기(데이터)) 오류.push(`개인 경로처럼 보이는 글이 있습니다 — ${m}`);
  if (통계.빈갈래.length) 경고.push(`아직 비어 있는 갈래 ${통계.빈갈래.length}개: ${통계.빈갈래.join(', ')} (채우기로 채운다)`);
  return { 통과: 오류.length === 0, 오류, 경고, 통계 };
}

// ─────────────────────────────── 갈래 고르기 · 매칭

const 소문자 = (s) => String(s ?? '').normalize('NFC').toLowerCase();

/** 검증을 통과한 CC0 항목만. 파일확인이면 보관 폴더에 실제 WAV가 있고 sha256이 맞는 것만. */
export function 쓸수있는항목(갈래, { 보관폴더, 파일확인 = false } = {}) {
  return (갈래?.항목 || []).filter((x) => 항목문제(x).length === 0 && (!파일확인 || 항목파일확인(x, 보관폴더).맞음));
}

/**
 * 큐의 category(갈래 id) 또는 query · sceneEvent · earshotDesc 키워드로 사전 갈래를 고른다.
 * 돌려주는 것: { 갈래, 점수, 까닭, 후보 } — 갈래가 없으면 갈래 null.
 */
export function 갈래고르기(사전, { category, query = '', sceneEvent = '', earshotDesc = '', layer } = {}) {
  const 갈래들 = Array.isArray(사전?.갈래목록) ? 사전.갈래목록 : [];
  if (category) {
    const g = 갈래들.find((x) => x.id === String(category));
    if (g) return { 갈래: g, 점수: 100, 까닭: `category ${category}`, 후보: 쓸수있는항목(g) };
  }
  const 글 = 소문자([query, sceneEvent, earshotDesc].join(' '));
  let 최고 = { 갈래: null, 점수: 0, 까닭: '맞는 키워드 없음', 후보: [] };
  for (const g of 갈래들) {
    let 점수 = 0;
    const 맞은 = [];
    for (const k of [g.defaultQuery, ...(g.키워드 || [])]) {
      const kk = 소문자(k).trim();
      if (!kk) continue;
      // 영문은 낱말 경계로, 한글은 포함으로 본다
      const 맞음 = /^[a-z0-9 ]+$/.test(kk) ? new RegExp(`(^|[^a-z0-9])${kk.replace(/ /g, '[ _-]?')}([^a-z0-9]|$)`).test(글) : 글.includes(kk);
      if (맞음) { 점수 += kk.includes(' ') ? 3 : 2; 맞은.push(kk); }
    }
    if (layer && g.layer === layer) 점수 += 점수 > 0 ? 1 : 0.5;
    if (점수 > 최고.점수) 최고 = { 갈래: g, 점수, 까닭: 맞은.length ? `키워드 ${맞은.join(', ')}` : `layer ${layer}`, 후보: 쓸수있는항목(g) };
  }
  if (최고.갈래 && 최고.점수 < 1) return { 갈래: null, 점수: 0, 까닭: '맞는 키워드 없음', 후보: [] };
  return 최고;
}

/**
 * 큐 시트의 각 사건을 사전 항목에 맞춰 sfx_오픈버스 일괄의 매칭결과.json과 같은 꼴을 만든다
 * (sfx_네온설계.mjs 믹스스크립트 --매칭, 리모션변환 --매칭에 바로 넣는다).
 * 한 갈래 안에서는 쓸 때마다 다음 항목으로 돌려 같은 소리가 연달아 나지 않게 한다.
 */
export function 큐매칭(큐, 사전, { 보관폴더, 파일확인 = false } = {}) {
  const 폴더 = 보관폴더정하기(사전, 보관폴더);
  const events = Array.isArray(큐) ? 큐 : 큐?.events ?? [];
  const 돌림 = new Map();
  const matches = [];
  for (const e of events) {
    if (!e?.id) continue;
    const 고름 = 갈래고르기(사전, e);
    const 줄 = { id: String(e.id), query: e.query ?? '', 갈래: 고름.갈래?.id ?? null, 까닭: 고름.까닭, file: null, 선별: null };
    if (!고름.갈래) { 줄.까닭 = `사전 갈래를 찾지 못함 — ${고름.까닭}`; matches.push(줄); continue; }
    if (!고름.후보.length) { 줄.까닭 = `갈래 ${고름.갈래.id}에 검증된 CC0 항목이 없음 — 채우기로 채운다`; matches.push(줄); continue; }
    // 파일확인: 장부에만 있고 보관 폴더에 WAV가 없거나 sha256이 어긋난 항목은 매칭으로 치지 않는다(12-07 교차 검수 P1)
    let 후보 = 고름.후보;
    if (파일확인) {
      const 확인 = 후보.map((x) => ({ x, r: 항목파일확인(x, 폴더) }));
      후보 = 확인.filter((c) => c.r.맞음).map((c) => c.x);
      if (!후보.length) { 줄.까닭 = `갈래 ${고름.갈래.id}의 항목이 보관 폴더에서 확인되지 않음 — ${확인[0].r.까닭} (채우기로 다시 받거나 --보관폴더를 확인한다)`; matches.push(줄); continue; }
    }
    // 길이가 큐보다 짧지 않은 것을 먼저, 그 안에서 돌린다
    const 필요 = Number(e.durSec) || 0;
    const 넉넉 = 후보.filter((x) => !(Number(x.durationSec) > 0) || Number(x.durationSec) >= 필요 - 0.05);
    const 풀 = 넉넉.length ? 넉넉 : 후보;
    const n = 돌림.get(고름.갈래.id) ?? 0;
    돌림.set(고름.갈래.id, n + 1);
    const x = 풀[n % 풀.length];
    Object.assign(줄, {
      file: x.file,
      파일절대경로: path.resolve(폴더, x.file),
      선별: '소리사전',
      license: x.license, license_version: x.license_version ?? '', creator: x.creator ?? '', title: x.title ?? '',
      license_url: x.license_url ?? '',
      foreign_landing_url: x.foreign_landing_url, licenseProof: x.licenseProof, verifiedAt: x.verifiedAt, sha256: x.sha256,
      durationSec: x.durationSec ?? null,
      추천게인dB: 고름.갈래.추천게인dB,
    });
    matches.push(줄);
  }
  return { 만든때: new Date().toISOString(), 폴더: 폴더, 출처: '소리사전', matches };
}

/**
 * 편 폴더(공개 저장소)에 쓸 매칭결과 — 개인 경로(C:\Users\… 등)는 남기지 않는다.
 * 파일절대경로가 개인 경로면 빼고(폴더 + file로 다시 찾는다), 폴더까지 개인 경로면 폴더도 비워
 * 리모션변환이 SYNK_SFX_DICT · --보관폴더로 다시 정하게 한다.
 */
export function 매칭공개본(r) {
  const 개인 = (v) => typeof v === 'string' && 개인경로찾기({ v }).length > 0;
  const 폴더개인 = 개인(r?.폴더);
  const matches = (r?.matches || []).map((m) => {
    if (!m || !개인(m.파일절대경로)) return m;
    const { 파일절대경로, ...rest } = m;
    return rest;
  });
  return { ...r, ...(폴더개인 ? { 폴더: null, 폴더안내: '보관 폴더는 SYNK_SFX_DICT나 --보관폴더로 다시 정합니다' } : {}), matches };
}

// ─────────────────────────────── 채우기

/** 받기 결과 한 줄을 사전 항목 꼴로. */
export function 사전항목만들기(받은, 갈래id) {
  return {
    id: String(받은.id),
    file: `${갈래id}/${받은.file}`,
    title: 받은.title ?? '',
    creator: 받은.creator ?? '',
    license: 라이선스정규화(받은.license),
    license_version: 받은.license_version ?? '',
    license_url: 받은.license_url ?? '',
    foreign_landing_url: 받은.foreign_landing_url ?? '',
    licenseProof: 받은.licenseProof ?? '',
    verifiedAt: 받은.verifiedAt ?? '',
    sha256: 받은.sha256 ?? '',
    durationSec: 받은.durationSec ?? null,
    source: 받은.source ?? '',
    query: 받은.query ?? '',
  };
}

/**
 * Openverse --cc0전용으로 비어 있거나 모자란 갈래를 채운다.
 * - 보관폴더/<갈래>/에 48kHz 스테레오 WAV와 라이선스.json을 저장한다(sfx_오픈버스 받기).
 * - earshot실행이 참이면 EarShot으로 defaultEarshotDesc에 가까운 순서로 다시 줄 세운다(함수를 주면 그것으로).
 * - 검증을 통과한 항목만 장부에 넣고 저장한다.
 */
// 파일확인(기본 참): 장부에만 있고 보관 폴더에 WAV가 없거나 sha256이 어긋난 항목은 「있는」 것으로 세지 않아 다시 받는다.
// 다시 받은 파일이 장부의 같은 sha256 항목을 되살리면 새 줄을 더하지 않고 그 항목의 file만 맞춘다(복구).
export async function 사전채우기({ 사전경로 = 기본사전경로, 보관폴더, 갈래들, 개수 = 3, fetchImpl, earshot실행 = false, earshot홈, 받기Impl = 받기, 조용히 = false, 저장 = true, 파일확인 = true } = {}) {
  const 사전 = 사전읽기(사전경로);
  const 폴더 = 보관폴더정하기(사전, 보관폴더);
  const 고를 = 갈래들 ? new Set((Array.isArray(갈래들) ? 갈래들 : String(갈래들).split(',')).map((x) => x.trim()).filter(Boolean)) : null;
  const 보고 = [];
  let earshot꺼짐 = !earshot실행;
  // 요청한 갈래가 장부에 없으면 그것도 실패로 보고한다(CLI 종료 코드 1)
  if (고를) for (const id of 고를) if (!사전.갈래목록.some((g) => g.id === id)) 보고.push({ 갈래: id, 더함: 0, 오류: true, 까닭: '장부에 없는 갈래', 목표: 개수, 최종: 0, 부족: true });
  // 갈래마다 끝난 뒤 최종 디스크 검증(장부 검증 + 보관 폴더 WAV · sha256)을 통과한 항목 수를 센다
  const 마감 = (줄, g) => {
    const 최종 = 쓸수있는항목(g, { 보관폴더: 폴더, 파일확인 }).length;
    return { ...줄, 목표: 개수, 최종, 부족: 최종 < 개수 };
  };
  for (const g of 사전.갈래목록) {
    if (고를 && !고를.has(g.id)) continue;
    const 있는 = 쓸수있는항목(g, { 보관폴더: 폴더, 파일확인 });
    const 모자람 = Math.max(0, 개수 - 있는.length);
    const 있는sha = new Set(있는.map((x) => x.sha256));
    if (!모자람) { 보고.push(마감({ 갈래: g.id, 더함: 0, 까닭: '이미 찼음' }, g)); continue; }
    const 갈래폴더 = path.join(폴더, g.id);
    if (!조용히) console.log(`▶ ${g.id}  「${g.defaultQuery}」 (${모자람}개 더)`);
    let r;
    try {
      r = await 받기Impl(g.defaultQuery, { 밖: 갈래폴더, 개수: 모자람 + 2, 최대초: Number(g.최대초) > 0 ? Number(g.최대초) : 10, cc0전용: true, fetchImpl, 조용히 });
    } catch (e) {
      보고.push(마감({ 갈래: g.id, 더함: 0, 오류: true, 까닭: e.message }, g));
      if (!조용히) console.warn(`  ✖ ${g.id}: ${e.message}`);
      continue;
    }
    let 받은것 = (r?.받은것 || []).filter((x) => 라이선스정규화(x.license) === 'cc0');
    if (!earshot꺼짐 && 받은것.length > 1) {
      try {
        const 순위함수 = typeof earshot실행 === 'function' ? earshot실행 : (설명, 파일들) => earshot순위(설명, 파일들, { 상위: 파일들.length, earshot홈 });
        const 순위 = 순위함수(g.defaultEarshotDesc, 받은것.map((x) => path.join(갈래폴더, x.file)));
        const 차례 = new Map(순위.filter((x) => !x.nearSilent).map((x, i) => [x.name ?? path.basename(String(x.path)), i]));
        받은것 = 받은것.filter((x) => 차례.has(x.file)).sort((a, b) => 차례.get(a.file) - 차례.get(b.file));
      } catch (e) {
        if (e instanceof EarShot없음) earshot꺼짐 = true;
        if (!조용히) console.warn(`  EarShot 줄 세우기 실패: ${e.message} → Openverse 순서로 둡니다.`);
      }
    }
    const 본 = new Set(g.항목.map((x) => x.sha256).filter(Boolean));
    let 더함 = 0;
    let 복구 = 0;
    let 갱신 = 0;
    const 거름 = [];
    // 모자람을 다 채워도 멈추지 않고 끝까지 본다 — 같은 sha256의 기존 결함 항목은 수와 상관없이 먼저 증빙을 갈아 끼우고(12-07 3차 P1),
    // 새 항목만 모자란 수까지 더한다
    for (const x of 받은것) {
      const 다참 = 더함 + 복구 >= 모자람;
      const 항목 = 사전항목만들기(x, g.id);
      if (다참 && !본.has(항목.sha256)) continue;
      const 문제 = 항목문제(항목);
      if (문제.length) { 거름.push({ id: 항목.id, 까닭: 문제.join(' ') }); continue; }
      if (본.has(항목.sha256)) {
        // 장부에 같은 sha256이 있는데 쓸 수 없던 항목(파일이 없거나 license_url · licenseProof 등 증빙 칸이 비었거나 결함)을
        // 검증 통과한 새 항목으로 되살린다 — 증빙 결함은 새 항목으로 통째로 갈아 끼운다(12-07 R2 P1)
        if (!있는sha.has(항목.sha256)) {
          const 옛 = g.항목.find((y) => y.sha256 === 항목.sha256);
          const 옛결함 = Boolean(옛) && 항목문제(옛).length > 0;
          const 옛파일나쁨 = Boolean(옛) && 파일확인 && !항목파일확인(옛, 폴더).맞음;
          const 새파일맞음 = !파일확인 || 항목파일확인(항목, 폴더).맞음;
          if (옛 && (옛결함 || 옛파일나쁨) && 새파일맞음) {
            if (옛결함) { Object.assign(옛, 항목); 갱신++; } else { 옛.file = 항목.file; 옛.verifiedAt = 항목.verifiedAt || 옛.verifiedAt; }
            있는sha.add(항목.sha256);
            복구++;
          }
        }
        continue;
      }
      본.add(항목.sha256);
      g.항목.push(항목);
      더함++;
    }
    보고.push(마감({ 갈래: g.id, 더함, ...(복구 ? { 복구 } : {}), ...(갱신 ? { 갱신 } : {}), 거름, 실패: r?.실패 ?? [] }, g));
    if (!조용히) console.log(`  ✔ ${g.id}: ${더함}개 더함${복구 ? `, ${복구}개 되살림${갱신 ? `(증빙 보강 ${갱신})` : ''}` : ''}${거름.length ? `, 검증에서 ${거름.length}개 거름` : ''}`);
  }
  사전.갱신 = new Date().toISOString();
  if (저장) 사전저장(사전경로, 사전);
  return { 사전, 보관폴더: 폴더, 보고 };
}

// ─────────────────────────────── Remotion 트랙

/** dB → 선형 음량(소수 넷째 자리). */
export const dB선형 = (db) => Math.round(10 ** ((Number(db) || 0) / 20) * 10000) / 10000;

function 매칭줄들(매칭) {
  if (매칭 instanceof Map) return [...매칭].map(([id, f]) => ({ id, 파일절대경로: f, file: path.basename(String(f)) }));
  return Array.isArray(매칭) ? 매칭 : 매칭?.matches ?? [];
}

/** 매칭 한 줄의 원본 파일 절대 경로. */
function 원본경로(m, 매칭) {
  if (m.파일절대경로) return m.파일절대경로;
  const 바탕 = 매칭?.폴더 || process.cwd();
  return path.resolve(바탕, m.file);
}

/**
 * 큐 id → public 안 이름. 같은 원본은 같은 이름, 다른 원본이 이름이 겹치면 겹침이 풀릴 때까지 _2 · _3 …을 붙인다
 * (id를 앞에 붙이던 예전 방식은 그 이름마저 다른 원본과 겹칠 수 있었다 — 12-07 R2 P2). 대소문자만 다른 이름도 겹침으로 본다.
 */
function 공개이름표(줄들, 매칭, 공개접두) {
  const 표 = new Map();
  const 이름원본 = new Map();
  const 원본이름 = new Map();
  for (const m of 줄들) {
    if (!m?.id || !(m.file || m.파일절대경로)) continue;
    const 원 = 원본경로(m, 매칭);
    let 이름 = 원본이름.get(원);
    if (!이름) {
      const 바탕 = path.basename(String(m.file || 원));
      const 확장 = (path.extname(바탕) || '.wav').toLowerCase();
      const 줄기 = 안전이름(path.basename(바탕, path.extname(바탕) || undefined), 60);
      이름 = `${줄기}${확장}`;
      for (let n = 2; 이름원본.has(이름.toLowerCase()) && 이름원본.get(이름.toLowerCase()) !== 원; n++) 이름 = `${줄기}_${n}${확장}`;
      이름원본.set(이름.toLowerCase(), 원);
      원본이름.set(원, 이름);
    }
    표.set(String(m.id), { src: `${공개접두}${이름}`, 원 });
  }
  return 표;
}

/**
 * 큐 시트 + 매칭결과 → SfxTrack.tsx가 바로 읽는 프레임 단위 JSON.
 * { fps, durationInFrames?, events: [{ id, fromFrame, durationFrames, src, volume, fadeInFrames, fadeOutFrames, layer, shotId }] }
 * - fromFrame = Math.round(atSec * fps) 로 프레임에 못 박는다(ffmpeg 후처리의 VFR · 인코더 지연 밀림을 피한다)
 * - 실제 파일이 큐보다 짧으면 그 길이로 줄인다
 * - 절대 경로는 넣지 않는다(편 폴더는 공개 저장소에 있다)
 */
export function 리모션트랙만들기(큐, 매칭결과, { fps = 30, 공개접두 = 'sfx/' } = {}) {
  const F = Number(fps);
  if (!(F > 0)) throw new Error('fps는 0보다 커야 합니다.');
  const 줄들 = 매칭줄들(매칭결과);
  const 이름표 = 공개이름표(줄들, 매칭결과, 공개접두);
  const 길이표 = new Map(줄들.filter((m) => m?.id).map((m) => [String(m.id), Number(m.durationSec)]));
  const L = Number(큐?.durationSec);
  const 끝프레임 = L > 0 ? Math.round(L * F) : null;
  const events = [];
  const 빠진것 = [];
  for (const e of Array.isArray(큐) ? 큐 : 큐?.events ?? []) {
    if (!e?.id || typeof e.atSec !== 'number' || !Number.isFinite(e.atSec) || e.atSec < 0) continue;
    const 이름 = 이름표.get(String(e.id));
    if (!이름) { 빠진것.push(String(e.id)); continue; }
    const fromFrame = Math.round(e.atSec * F);
    if (끝프레임 != null && fromFrame >= 끝프레임) { 빠진것.push(String(e.id)); continue; }
    let 초 = Number(e.durSec) > 0 ? Number(e.durSec) : 1;
    const 실 = 길이표.get(String(e.id));
    if (실 > 0) 초 = Math.min(초, 실);
    if (L > 0) 초 = Math.max(0, Math.min(초, L - e.atSec));
    let durationFrames = Math.max(1, Math.round(초 * F));
    if (끝프레임 != null) durationFrames = Math.max(1, Math.min(durationFrames, 끝프레임 - fromFrame));
    let fadeInFrames = Math.max(0, Math.round((Number(e.fadeInSec) || 0) * F));
    let fadeOutFrames = Math.max(0, Math.round((Number(e.fadeOutSec) || 0) * F));
    if (fadeInFrames + fadeOutFrames > durationFrames) {
      const 비 = durationFrames / (fadeInFrames + fadeOutFrames);
      fadeInFrames = Math.floor(fadeInFrames * 비);
      fadeOutFrames = Math.floor(fadeOutFrames * 비);
    }
    // 초 단위도 함께 남긴다 — 컴포지션 fps가 트랙 fps와 달라도 SfxTrack이 초에서 다시 프레임을 잡는다(12-07 교차 검수 P1).
    // durSec은 트랙 fps 프레임에서 되돌린 값이 아니라 클램프한 원래 초 길이다 — 30fps 반올림 오차가 60fps로 번지지 않게(12-07 R2 P1)
    const 초셋 = (v) => Math.round(v * 1000) / 1000;
    const 줄 = { id: String(e.id), fromFrame, durationFrames, src: 이름.src, volume: dB선형(e.gainDb), fadeInFrames, fadeOutFrames, layer: e.layer ?? '',
      atSec: 초셋(e.atSec), durSec: 초셋(초), fadeInSec: 초셋(fadeInFrames / F), fadeOutSec: 초셋(fadeOutFrames / F) };
    if (e.shotId != null) 줄.shotId = String(e.shotId);
    events.push(줄);
  }
  events.sort((a, b) => a.fromFrame - b.fromFrame || a.id.localeCompare(b.id));
  const 트랙 = { fps: F };
  if (끝프레임 != null) 트랙.durationInFrames = 끝프레임;
  트랙.events = events;
  if (빠진것.length) Object.defineProperty(트랙, '빠진것', { value: 빠진것, enumerable: false });
  return 트랙;
}

/** 트랙이 쓰는 파일을 remotion/public/ 아래로 옮길 계획: [{ 원본, 대상, src }]. */
export function 리모션복사계획(큐, 매칭결과, { remotion폴더, 공개접두 = 'sfx/' } = {}) {
  if (!remotion폴더) throw new Error('remotion폴더가 필요합니다.');
  const 줄들 = 매칭줄들(매칭결과);
  const 이름표 = 공개이름표(줄들, 매칭결과, 공개접두);
  const 쓴id = new Set((Array.isArray(큐) ? 큐 : 큐?.events ?? []).map((e) => String(e?.id)));
  // 매칭의 sha256을 실어 둔다 — 리모션반영이 복사한 임시 파일을 이 값과 다시 대조한다(12-07 3차 P1)
  const 해시표 = new Map(줄들.filter((m) => m?.id).map((m) => [String(m.id), m.sha256]));
  const 계획 = new Map();
  for (const [id, { src, 원 }] of 이름표) {
    if (!쓴id.has(id) || 계획.has(src)) continue;
    const sha256 = 해시표.get(id);
    계획.set(src, { 원본: 원, 대상: path.join(remotion폴더, 'public', ...src.split('/')), src, ...(sha256 ? { sha256: String(sha256).toLowerCase() } : {}) });
  }
  return [...계획.values()];
}

/**
 * 리모션변환이 public/에 옮기기 전 확인 — 큐가 쓰는 매칭 줄이 모두 검증된 CC0(증서 주소 · 원 출처 · sha256)이고
 * 실제 원본 파일의 sha256이 매칭과 같아야 한다. 하나라도 어긋나면 오류 목록을 돌려준다(빈 배열이면 통과).
 * CC BY · 미검증 음원이나 바뀐 WAV가 영상에 실리는 것을 막는다(12-07 교차 검수 P1).
 */
export function 리모션변환검증(큐, 매칭결과, { 해시Impl = 파일해시 } = {}) {
  const 오류 = [];
  const 쓴id = new Set((Array.isArray(큐) ? 큐 : 큐?.events ?? []).map((e) => String(e?.id)));
  const 본원본 = new Map();
  for (const m of 매칭줄들(매칭결과)) {
    if (!m?.id || !쓴id.has(String(m.id)) || !(m.file || m.파일절대경로)) continue;
    const 이름 = `${m.id}(${m.file || path.basename(String(m.파일절대경로))})`;
    const 문제 = [];
    if (라이선스정규화(m.license) !== 'cc0') 문제.push(`license가 cc0가 아님(${m.license ?? '없음'})`);
    if (!cc0증서주소인가(m.license_url)) 문제.push('license_url이 CC0 증서(creativecommons.org/publicdomain/zero/)가 아님');
    if (!원출처주소인가(m.foreign_landing_url)) 문제.push('foreign_landing_url(원 출처)이 없거나 주소가 아님');
    if (!/^[0-9a-f]{64}$/.test(String(m.sha256 || ''))) 문제.push('sha256이 64자리 16진이 아님');
    if (문제.length) { 오류.push(`${이름}: ${문제.join(', ')}`); continue; }
    const 원 = 원본경로(m, 매칭결과);
    if (본원본.has(원)) { if (본원본.get(원) !== m.sha256) 오류.push(`${이름}: 같은 원본에 sha256이 둘입니다`); continue; }
    본원본.set(원, m.sha256);
    if (!fs.existsSync(원)) { 오류.push(`${이름}: 원본 파일이 없습니다(${path.basename(원)})`); continue; }
    const 실제 = 해시Impl(원);
    if (실제 !== m.sha256) 오류.push(`${이름}: 원본 sha256이 매칭과 다릅니다 — 바뀌었거나 다른 파일입니다(${path.basename(원)})`);
  }
  return 오류;
}

/**
 * 리모션변환 --실행의 실제 쓰기(12-07 R2 P1 · 3차 P1). 순서가 핵심이다.
 *   1. 모든 WAV를 대상 옆 임시 파일(<대상>.tmp-<pid>)로 복사하고, 복사한 임시 파일의 sha256을 계획(매칭)의 sha256과 바로 대조한다
 *      — 검증 뒤 원본이 바뀌어도(TOCTOU) 다른 소리가 public에 들어가지 않는다. 하나라도 실패하면 임시 파일을 모두 지우고 멈춘다.
 *   2. 이미 있던 대상은 <대상>.bak-<pid>로 비켜 두고 임시 파일을 대상으로 바꿔 끼운다.
 *   3. WAV가 100% 들어간 뒤에만 sfx_트랙.json을 임시 파일에 쓰고 renameSync로 한 번에 바꾼다.
 * 2 · 3 도중 실패하면 이번에 쓴 대상은 지우고 비켜 둔 기존 WAV를 제자리로 돌린다. 성공하면 비켜 둔 파일을 지운다. → { 통과, 복사, 까닭? }
 */
export function 리모션반영(트랙, 계획, 밖, { copyImpl = fs.copyFileSync, renameImpl = fs.renameSync, 해시Impl = 파일해시 } = {}) {
  const 꼬리 = `.tmp-${process.pid}`;
  const 백업꼬리 = `.bak-${process.pid}`;
  const 임시들 = [];
  const 치우기 = (xs) => { for (const f of xs) { try { fs.rmSync(f, { force: true }); } catch { /* 치우기 실패는 넘어간다 */ } } };
  for (const c of 계획) {
    const 임시 = `${c.대상}${꼬리}`;
    try {
      if (!fs.existsSync(c.원본)) throw new Error(`원본이 없습니다: ${path.basename(String(c.원본))}`);
      if (!/^[0-9a-f]{64}$/i.test(String(c.sha256 || ''))) throw new Error('계획에 대조할 sha256이 없습니다');
      fs.mkdirSync(path.dirname(c.대상), { recursive: true });
      임시들.push(임시);
      copyImpl(c.원본, 임시);
      const 실제 = 해시Impl(임시);
      if (실제 !== String(c.sha256).toLowerCase()) throw new Error('복사한 파일의 sha256이 매칭과 다릅니다 — 검증 뒤 원본이 바뀌었습니다');
    } catch (e) {
      치우기(임시들);
      return { 통과: false, 복사: 0, 까닭: `효과음 복사 실패(${c.src}): ${e.message}` };
    }
  }
  // 바꿔 끼운 대상 기록: { 대상, 백업 | null, 끼움 }
  const 바꿈 = [];
  const 되돌리기 = () => {
    for (const b of [...바꿈].reverse()) {
      try {
        if (b.끼움) fs.rmSync(b.대상, { force: true });
        if (b.백업 && fs.existsSync(b.백업)) fs.renameSync(b.백업, b.대상);
      } catch { /* 되돌리기 실패는 넘어간다 — 백업 파일은 남아 손으로 되살릴 수 있다 */ }
    }
    치우기(임시들);
  };
  for (let i = 0; i < 계획.length; i++) {
    const c = 계획[i];
    const b = { 대상: c.대상, 백업: null, 끼움: false };
    바꿈.push(b);
    try {
      if (fs.existsSync(c.대상)) {
        const 백업 = `${c.대상}${백업꼬리}`;
        renameImpl(c.대상, 백업);
        b.백업 = 백업;
      }
      renameImpl(임시들[i], c.대상);
      b.끼움 = true;
    } catch (e) {
      되돌리기();
      return { 통과: false, 복사: 0, 까닭: `효과음 바꿔 끼우기 실패(${c.src}): ${e.message}` };
    }
  }
  const 트랙임시 = `${밖}${꼬리}`;
  try {
    fs.mkdirSync(path.dirname(밖), { recursive: true });
    fs.writeFileSync(트랙임시, JSON.stringify(트랙, null, 2) + '\n', 'utf8');
    renameImpl(트랙임시, 밖);
  } catch (e) {
    치우기([트랙임시]);
    되돌리기();
    return { 통과: false, 복사: 0, 까닭: `sfx_트랙.json 쓰기 실패: ${e.message}(효과음 파일은 이전 상태로 되돌렸습니다)` };
  }
  치우기(바꿈.map((b) => b.백업).filter(Boolean));
  return { 통과: true, 복사: 계획.length };
}

// ─────────────────────────────── CLI

const 숫자 =(v, 기본) => (v === undefined || v === true ? 기본 : Number.isFinite(Number(v)) ? Number(v) : 기본);

function json읽기(p, 이름) {
  if (!p || p === true) throw Object.assign(new Error(`--${이름} <파일>이 필요합니다.`), { 코드: 2 });
  if (!fs.existsSync(p)) throw Object.assign(new Error(`${이름} 파일이 없습니다: ${p}`), { 코드: 2 });
  const 글 = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  const m = 글.match(/```(?:json)?\s*([\s\S]*?)```/);
  return JSON.parse(m ? m[1] : 글);
}

const 도움말 = `SYNK 사건별 CC0 소리 사전

쓰는 법
  node tools/sfx_사전.mjs 점검 [--사전 <장부.json>] [--json]
  node tools/sfx_사전.mjs 찾기 --큐 <sfx_큐.json> [--사전 <장부.json>] [--보관폴더 <폴더>] [--밖 <매칭결과.json>] [--파일확인안함] [--json]
  node tools/sfx_사전.mjs 채우기 [--갈래 transition_whoosh,text_pop] [--개수 3] [--earshot] [--보관폴더 <폴더>]
  node tools/sfx_사전.mjs 리모션변환 --큐 <sfx_큐.json> --매칭 <매칭결과.json> --remotion <편/remotion> [--fps 30] [--밖 <sfx_트랙.json>] [--실행]

갈래
  before_after_reveal · transition_whoosh · text_pop · ui_click · success_chime · fail_buzz · impact_hit · riser_build · room_tone
  큐 사건에 category(갈래 id)를 적으면 그 갈래를, 없으면 query · sceneEvent · earshotDesc의 키워드로 고릅니다.

규칙
  CC0만 받습니다(pdm · by 제외). 항목마다 원 출처 주소 · 확인 시각 · 라이선스 문구 · WAV sha256이 있어야 장부에 들어갑니다.
  WAV 원본은 저장소 밖 보관 폴더(기본 ${기본보관폴더}, SYNK_SFX_DICT로 바꿈)에 둡니다.

리모션변환
  <remotion>/src/sfx_트랙.json(기본)을 쓰고, --실행이면 쓰인 효과음을 <remotion>/public/sfx/로 복사합니다.
  편에서는 import track from './sfx_트랙.json'; <SfxTrack cues={track.events} sourceFps={track.fps} /> 로 얹습니다(tools/편틀/src/lib/SfxTrack.tsx).
  WAV를 모두 복사한 뒤에만 sfx_트랙.json을 바꿔 끼우므로, 복사가 실패하면 기존 트랙이 그대로 남습니다.

종료 코드  0 정상 · 1 검증 오류 또는 실패 · 2 인자 잘못
`;

async function main(argv) {
  const { 위치, 옵션 } = 인자읽기(argv);
  const 명령 = 위치[0];
  if (!명령 || 옵션.help || 옵션.도움말 || 명령 === 'help' || 명령 === '도움말') { console.log(도움말); return 0; }
  const 사전경로 = 옵션.사전 && 옵션.사전 !== true ? path.resolve(옵션.사전) : 기본사전경로;

  if (명령 === '점검') {
    const r = 사전검증(사전읽기(사전경로));
    if (옵션.json) { console.log(JSON.stringify(r, null, 2)); return r.통과 ? 0 : 1; }
    console.log(`소리 사전 갈래 ${r.통계.갈래 ?? 0}개, 항목 ${r.통계.항목 ?? 0}개 (${사전경로})`);
    for (const x of r.오류) console.log(`  오류  ${x}`);
    for (const x of r.경고) console.log(`  경고  ${x}`);
    console.log(r.통과 ? '통과했습니다.' : `오류 ${r.오류.length}건을 고쳐야 합니다.`);
    return r.통과 ? 0 : 1;
  }

  if (명령 === '찾기') {
    const 큐 = json읽기(옵션.큐, '큐');
    const 사전 = 사전읽기(사전경로);
    // 기본은 보관 폴더의 실제 WAV와 sha256까지 본다(--파일확인안함으로 끈다)
    const r = 큐매칭(큐, 사전, { 보관폴더: 옵션.보관폴더, 파일확인: !옵션.파일확인안함 });
    if (옵션.밖 && 옵션.밖 !== true) {
      fs.mkdirSync(path.dirname(path.resolve(옵션.밖)), { recursive: true });
      fs.writeFileSync(옵션.밖, JSON.stringify(매칭공개본(r), null, 2) + '\n', 'utf8');
    }
    if (옵션.json) { console.log(JSON.stringify(r, null, 2)); }
    else {
      for (const m of r.matches) console.log(`${m.file ? '✔' : '✖'} ${m.id}  ${m.갈래 ?? '-'}  ${m.file ?? m.까닭}`);
      const 성공 = r.matches.filter((m) => m.file).length;
      console.log(`매칭 ${성공}/${r.matches.length}건${옵션.밖 && 옵션.밖 !== true ? ` → ${path.resolve(옵션.밖)}` : ''}`);
    }
    return r.matches.every((m) => m.file) ? 0 : 1;
  }

  if (명령 === '채우기') {
    const r = await 사전채우기({ 사전경로, 보관폴더: 옵션.보관폴더, 갈래들: 옵션.갈래 && 옵션.갈래 !== true ? 옵션.갈래 : undefined, 개수: 숫자(옵션.개수, 3), earshot실행: !!옵션.earshot, earshot홈: typeof 옵션.earshot홈 === 'string' ? 옵션.earshot홈 : undefined });
    const 합 = r.보고.reduce((a, x) => a + (x.더함 || 0), 0);
    console.log(`\n${합}개를 더했습니다 → ${사전경로} (WAV: ${r.보관폴더})`);
    // 요청한 갈래 가운데 오류가 났거나 최종 디스크 검증 통과 항목이 목표 개수에 못 미치면 실패(12-07 R2 P1)
    const 모자란 = r.보고.filter((x) => x.오류 || x.부족);
    for (const x of 모자란) console.error(`  ✖ ${x.갈래}: ${x.오류 ? x.까닭 : `검증 통과 ${x.최종}/${x.목표}개`}`);
    return 모자란.length ? 1 : 0;
  }

  if (명령 === '리모션변환') {
    for (const k of ['큐', '매칭', 'remotion']) if (!옵션[k] || 옵션[k] === true) { console.error(`--${k}가 필요합니다.`); return 2; }
    const 큐 = json읽기(옵션.큐, '큐');
    const 매칭 = json읽기(옵션.매칭, '매칭');
    if (!매칭.폴더) {
      // 소리사전 매칭에서 개인 경로라 비운 폴더는 보관 폴더 규칙으로 다시 정한다
      매칭.폴더 = 매칭.출처 === '소리사전' ? 보관폴더정하기(사전읽기(사전경로), 옵션.보관폴더) : path.dirname(path.resolve(옵션.매칭));
    }
    const remotion폴더 = path.resolve(옵션.remotion);
    const 트랙 = 리모션트랙만들기(큐, 매칭, { fps: 숫자(옵션.fps, 30) });
    const 밖 = 옵션.밖 && 옵션.밖 !== true ? path.resolve(옵션.밖) : path.join(remotion폴더, 'src', 'sfx_트랙.json');
    const 계획 = 리모션복사계획(큐, 매칭, { remotion폴더 });
    console.log(`효과음 ${트랙.events.length}개를 ${트랙.fps}fps 프레임에 못 박았습니다.${트랙.빠진것?.length ? ` 매칭이 없어 뺀 큐: ${트랙.빠진것.join(', ')}` : ''}`);
    for (const c of 계획) console.log(`  복사  ${c.원본}  →  public/${c.src}`);
    // 쓰기 · 복사 전에 모두 확인한다 — 하나라도 미검증 · CC BY · 바뀐 원본이면 아무것도 쓰지 않는다
    const 검오류 = 리모션변환검증(큐, 매칭);
    if (검오류.length) {
      for (const x of 검오류) console.error(`  ✖ ${x}`);
      console.error(`\n검증되지 않은 효과음 ${검오류.length}건이 있어 sfx_트랙.json을 쓰지 않고 아무것도 복사하지 않았습니다.`);
      return 1;
    }
    if (!옵션.실행) { console.log('\n실제로 쓰고 복사하려면 --실행을 붙이세요.'); return 0; }
    const 반영 = 리모션반영(트랙, 계획, 밖);
    if (!반영.통과) {
      console.error(`  ✖ ${반영.까닭}`);
      console.error('\n효과음 복사가 끝나지 않아 sfx_트랙.json을 바꾸지 않았습니다(이번에 새로 쓴 파일은 치웠습니다).');
      return 1;
    }
    console.log(`\n복사 ${반영.복사}/${계획.length}개 → ${path.join(remotion폴더, 'public', 'sfx')}\n썼습니다 → ${밖}`);
    return 0;
  }

  console.error(`모르는 명령: ${명령}\n`);
  console.log(도움말);
  return 2;
}

const 직접실행 = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (직접실행) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`오류: ${e.message}`); process.exitCode = e.코드 ?? 1; });
}
