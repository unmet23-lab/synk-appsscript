'use strict';
/* 실사 편 기록 찾기(12-07 교차 검수 GA3 · GA9 · GB9 · GB10) — LAB 이야기 관문(㉖ 오팔린실사 권장)과 실사 학습 환류가 같은 셈으로 읽는다.
 *
 * 입모양 검사 기록: tools/입모양검사.py는 결과를 <--밖 폴더, 없으면 「<영상 이름>_입모양」>/입모양.json에 쓴다. 그래서 한 자리만 보지 않고
 *   게시/입모양.json · 게시/입모양검사.json · <편>/*_입모양/입모양.json · <편>/게시/*_입모양/입모양.json · <편>/게시/<판>/*_입모양/입모양.json을 모두 본다.
 *   옛 기록의 「영상」 칸에는 개인 절대경로가 남아 있을 수 있어, 읽을 때 파일 이름만 남긴다(공개 저장소 · 검수 글에 경로가 새지 않게).
 *   기록이 어느 판(게시/<판>)의 것인지 가릴 수 있으면(기록 파일이 게시/<판>/*_입모양/ 아래거나 「영상」의 부모 폴더가 게시/<판>) 판 이름만 따로 남긴다.
 * 미디어 지문 항목 고르기: 게시/미디어지문.json에는 옛 초안 · 다른 판 영상의 항목도 함께 남는다. 지금 편 영상에 맞는 항목을 고른다 —
 *   ① 우선 해시(부른 쪽이 준 실제 파일 sha256 · 성과 장부 fileHash) — 주면 그 안에서만 고르고, 맞는 항목이 없으면 null
 *   ② 부른 쪽이 해시를 안 줬으면 최종확인 파일 sha256 — 있으면 해시로만 고르고, 맞는 항목이 없으면 null
 *   ③ 해시가 하나도 없을 때만 게시/<판>/video.mp4와 이름 · 바이트가 같고 열쇠가 그 파일의 실제 SHA-256과 맞는 항목 — 게시 영상이
 *      디스크에 있는데 맞는 항목이 없으면 null(이름 · 바이트만 같은 옛 항목은 고르지 않는다, 12-07 GD4 · GA1)
 *   ④ 게시 영상도 없을 때(기획 · 초안 단계)만 가장 늦게 잰 항목.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BOM = /^\uFEFF/;
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
function json읽기(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(BOM, '')); } catch { return null; } }
function 폴더들(d) {
  try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort(cmp); } catch { return []; }
}
const 있음 = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const 상대 = (dir, f) => path.relative(dir, f).split(path.sep).join('/');

/** 편 폴더 안 입모양 검사 기록 파일들(절대 경로, 겹침 없이 정한 차례) */
function 입모양파일들(dir) {
  const 게시 = path.join(dir, '게시');
  const out = [path.join(게시, '입모양.json'), path.join(게시, '입모양검사.json')];
  const 아래 = (d) => 폴더들(d).filter((n) => /_입모양$/.test(n)).map((n) => path.join(d, n, '입모양.json'));
  out.push(...아래(dir), ...아래(게시));
  for (const 판 of 폴더들(게시).filter((n) => !/_입모양$/.test(n))) out.push(...아래(path.join(게시, 판)));
  return [...new Set(out)].filter(있음);
}

/** 입모양 기록을 읽어 → [{ 파일(편 폴더 기준 상대 경로), 값, 판? }] — 값.영상은 파일 이름만.
 *  판: 기록 파일이 게시/<판>/*_입모양/ 아래면 그 <판>, 아니면 「영상」의 부모 폴더가 게시 아래 판 폴더일 때 그 이름(가릴 수 없으면 없음) */
function 입모양읽기(dir) {
  const 판들 = new Set(폴더들(path.join(dir, '게시')).filter((n) => !/_입모양$/.test(n)));
  return 입모양파일들(dir).map((f) => {
    const 값 = json읽기(f);
    if (!값 || typeof 값 !== 'object' || Array.isArray(값)) return null;
    const 파일 = 상대(dir, f);
    let 판 = (/^게시\/([^/]+)\/[^/]+_입모양\/입모양\.json$/.exec(파일) || [])[1];
    if (typeof 값.영상 === 'string') {
      const 조각 = 값.영상.split(/[\\/]/);
      const 부모 = 조각.length >= 2 ? 조각[조각.length - 2] : '';
      if (!판 && 판들.has(부모)) 판 = 부모;
      값.영상 = 조각.pop();
    }
    return 판 ? { 파일, 값, 판 } : { 파일, 값 };
  }).filter(Boolean);
}

/** 게시/<판>/video.mp4 — [{ 이름, 바이트 }] */
function 게시영상들(dir) {
  const 게시 = path.join(dir, '게시');
  return 폴더들(게시).map((n) => path.join(게시, n, 'video.mp4')).filter(있음).map((f) => ({ 이름: 'video.mp4', 경로: 상대(dir, f), 바이트: fs.statSync(f).size }));
}

/** 최종확인.json(또는 이력 마지막 줄)이 적은 확정 영상 해시들 — 최종확인.json에 쓸 해시(64자리 16진)가 없으면 게시/최종확인_이력.jsonl에서
 *  가장 늦은 통과 · 작은 흠 줄의 파일[].sha256을 쓴다(12-07 교차 검수 GB8 — 최종확인.json이 미흡 판정으로 덮였거나 깨져도 확정 영상을 잃지 않게)
 *  12-07 v2 확인 검수 GC7 · CC3: 최종확인.json도 판정이 통과 · 작은 흠일 때만 그 해시를 쓴다 — 미흡 판정의 영상 해시는 확정 영상이 아니다 */
const 확인통과 = new Set(['통과', '작은 흠', '작은흠', 'pass', 'PASS']);
const 통과기록 = (기록) => Boolean(기록 && typeof 기록 === 'object' && 확인통과.has(String(기록.결과 ?? 기록.판정 ?? '').trim()));
function 해시들of(기록) {
  const 파일 = Array.isArray(기록?.파일) ? 기록.파일 : [];
  return [...new Set(파일.map((x) => String(x?.sha256 || '').toLowerCase()).filter((h) => /^[0-9a-f]{64}$/.test(h)))];
}
function 최종확인해시들(dir) {
  const 게시 = path.join(dir, '게시');
  const 확인 = json읽기(path.join(게시, '최종확인.json'));
  const 지금 = 통과기록(확인) ? 해시들of(확인) : [];
  if (지금.length) return 지금;
  let 줄들 = [];
  try { 줄들 = fs.readFileSync(path.join(게시, '최종확인_이력.jsonl'), 'utf8').replace(BOM, '').split(/\r?\n/); } catch { return []; }
  for (let i = 줄들.length - 1; i >= 0; i--) {
    let 기록;
    try { 기록 = JSON.parse(줄들[i]); } catch { continue; }
    if (!통과기록(기록)) continue;
    const 해시 = 해시들of(기록);
    if (해시.length) return 해시;
  }
  return [];
}

/** 미디어 지문 항목들({해시: 항목}) 가운데 지금 편 영상의 항목 → [해시, 항목] | null
 *  12-07 교차 검수 GB9: 우선 해시(부른 쪽이 준 것 + 최종확인 해시)가 하나라도 있으면 해시로만 고른다 — 부른 쪽이 해시를 줬는데 맞는 항목이
 *  없으면 null(같은 이름 · 바이트의 옛 초안 항목을 지금 영상으로 잘못 고르지 않는다). 이름 · 바이트 · 늦은 항목은 해시가 하나도 없을 때만 쓴다.
 *  12-07 v2 확인 검수 GC6: 부른 쪽이 우선해시를 주면 그 안에서만 찾는다(맞는 항목이 없으면 null — 최종확인 해시로 넘어가 다른 영상을 고르지 않는다).
 *  12-07 v2 확인 검수 GC17: 해시가 없는 편이라도 게시 영상이 디스크에 있는데 이름 · 바이트가 맞는 항목이 없으면 null(상관없는 초안 지문을 고르지 않는다).
 *  12-07 GD4 · GA1: 이름 · 바이트가 맞아도 항목 열쇠가 그 게시 영상의 실제 SHA-256과 맞을 때만 고른다(다르면 null — 같은 크기로 다시 구운 영상의 옛 항목을 막는다). */
function 지문항목고르기(dir, 항목들, 우선해시 = []) {
  const 줄 = Object.entries(항목들 && typeof 항목들 === 'object' ? 항목들 : {}).filter(([, v]) => v && typeof v === 'object');
  if (!줄.length) return null;
  const 맞음 = (h) => { const k = String(h || '').toLowerCase(); return k ? 줄.find(([열쇠]) => 열쇠.toLowerCase() === k || (k.length >= 12 && 열쇠.toLowerCase().startsWith(k))) : null; };
  const 준해시 = (Array.isArray(우선해시) ? 우선해시 : [우선해시]).map((h) => String(h || '').trim()).filter(Boolean);
  const 해시줄 = 준해시.length ? [...new Set(준해시)] : 최종확인해시들(dir);
  if (해시줄.length) {
    for (const h of 해시줄) { const m = 맞음(h); if (m) return m; }
    return null;
  }
  const 늦은 = (xs) => [...xs].sort((a, b) => cmp(String(b[1].시각 || b[1].지문?.측정시각 || ''), String(a[1].시각 || a[1].지문?.측정시각 || '')) || cmp(a[0], b[0]))[0];
  const 영상 = 게시영상들(dir);
  const 실해시 = new Map();
  const 해시of = (x) => {
    if (!실해시.has(x.경로)) { let h = ''; try { h = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, x.경로))).digest('hex'); } catch { /* 못 읽음 */ } 실해시.set(x.경로, h); }
    return 실해시.get(x.경로);
  };
  const 열쇠맞음 = (열쇠, h) => { const k = String(열쇠).toLowerCase(); return Boolean(h) && (k === h || (k.length >= 12 && h.startsWith(k))); };
  const 같은영상 = 줄.filter(([열쇠, v]) => {
    const 이름 = String(v.경로 || v.지문?.파일?.경로 || '').split(/[\\/]/).pop();
    const 바이트 = Number(v.바이트 ?? v.지문?.파일?.바이트);
    return 영상.some((x) => x.이름 === 이름 && x.바이트 === 바이트 && 열쇠맞음(열쇠, 해시of(x)));
  });
  if (같은영상.length) return 늦은(같은영상);
  if (영상.length) return null;
  return 늦은(줄);
}

module.exports = { 입모양파일들, 입모양읽기, 게시영상들, 최종확인해시들, 지문항목고르기, json읽기 };
