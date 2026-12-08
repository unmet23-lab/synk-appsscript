'use strict';
// 성과 · 지문 연결(2026-12-07, Track D) — 게시 성과 장부(docs/_ops/게시성과.jsonl)와 편 폴더의 미디어 지문(게시/미디어지문.json)을 잇는다.
// 화 · 금 주간 판단(synk-friday-judgment)과 origin-plan이 「잘 된 편과 안 된 편의 소리 · 박자가 어떻게 달랐나」를 가설로 보게 한다.
// 과적합 방어(아스트라 · 클로드 검수)를 코드로 지킨다.
//   1. 같은 브랜드 · 같은 형식 · 같은 측정 시점(예: 72h)끼리만 묶고, 12-04 개편 전후를 섞지 않는다(기본 2026-12-05 이후 게시만).
//   2. 상위 25% · 하위 25% 비교군이 각각 최소표본(기본 30편) 미만이면 「가설보류(표본 부족)」로만 내고 확정 신호를 내지 않는다.
//   3. 빠진 지표는 0으로 바꾸지 않고 null로 빼고 센다.
//   4. 채널 목적별 핵심 지표를 나눈다 — synkbrief: 3초 유지율 + 저장 · 공유, yuhobuilds: 3초 유지율 + 도구 방문 · 저장, LAB: 평소 대비 배수 + 공유 · 저장.
const fs = require('node:fs');
const path = require('node:path');

const 개편이후 = '2026-12-05';
const 최소표본 = 30;
const 지문칸 = Object.freeze(['길이초', '컷간격중앙초', '첫0_1초차이', '분당밀도', '무음비율', '최장단조구간초', '첫3초소리사건있음', 'BGM의존의심']);
const 참거짓칸 = new Set(['첫3초소리사건있음', 'BGM의존의심']);

const 수 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const 참거짓 = (v) => (typeof v === 'boolean' ? v : null);
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

// ── 80:20 탐색 슬롯(12-07 Phase 3) ──
// 편 폴더의 게시/준비.json에 "탐색": true(또는 "형식갈래": "탐색")가 있으면 「탐색」, 없으면 기존 문법을 따르는 「오마주」.
const 기본편뿌리 = path.join(__dirname, '..', '..', 'docs', '마케팅');
const 탐색최소편 = 3;
// 편 폴더 키 정규화 — 역슬래시는 /로, ./ · 겹친 / · a/../ 는 path.posix.normalize로, 앞 ./ 와 끝 / 는 뗀다.
// 같은 편을 「ep01」 · 「./ep01」 · 「ep01/」로 적어도 한 편으로 센다(12-07 교차 검수 GA13)
function 편키정규화(folder) {
  if (typeof folder !== 'string' || !folder.trim()) return null;
  let s = path.posix.normalize(folder.trim().replace(/\\/g, '/'));
  while (s.startsWith('./')) s = s.slice(2);
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s === '.' || s === '' ? null : s;
}
// 장부 줄 → 편 키(folder를 정규화, 없으면 post)
const 편키of = (r) => 편키정규화(r && r.folder) || (r ? r.post : null);

function 편슬롯(episodeDir) {
  if (!episodeDir) return '오마주';
  const prep = readJson(path.join(episodeDir, '게시', '준비.json'));
  if (prep && typeof prep === 'object' && (prep.탐색 === true || prep.형식갈래 === '탐색')) return '탐색';
  return '오마주';
}

// 지문 v1 → 작은 요약(빠진 칸은 null)
function 지문요약(지문) {
  if (!지문 || typeof 지문 !== 'object') return null;
  const f = 지문.파일 || {}, v = 지문.시각 || {}, a = 지문.음향 || {}, s = 지문.효과음 || {};
  return {
    길이초: 수(f.길이초), 컷간격중앙초: 수(v.컷간격중앙초), 첫0_1초차이: 수(v.첫0_1초차이), 분당밀도: 수(s.분당밀도),
    무음비율: 수(a.무음비율), 최장단조구간초: 수(a.최장단조구간초), 첫3초소리사건있음: 참거짓(s.첫3초소리사건있음), BGM의존의심: 참거짓(s.BGM의존의심),
  };
}

// 경로를 편 폴더 기준 「게시/…/video.mp4」 꼴로 맞춘다(저장소 기준 · 절대 · 역슬래시 · ./ 모두). 비교는 소문자로
function 편상대(episodeDir, p) {
  if (typeof p !== 'string' || !p.trim()) return null;
  let s = p.trim();
  if (path.isAbsolute(s) || /^[A-Za-z]:[\\/]/.test(s)) s = path.relative(episodeDir, s);
  s = s.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  const 이름 = path.basename(path.resolve(episodeDir)).toLowerCase();
  const 낮은 = s.toLowerCase();
  const i = 낮은.lastIndexOf(`${이름}/`);
  if (i === 0 || (i > 0 && 낮은[i - 1] === '/')) s = s.slice(i + 이름.length + 1);
  return path.posix.normalize(s).toLowerCase();
}

// 계정 → 나라 판본 코드(lab-jp-youtube → JP). 원본 계정(lab-instagram 등)은 null
function 판본코드of(계정) {
  const m = String(계정 || '').match(/^lab-([a-z]{2})-/i);
  return m ? m[1].toUpperCase() : null;
}

// 준비.json에서 이 계정이 올리는 영상(편 상대 경로 목록) — 판[].계정 === 계정의 파일, 나라 판본 계정이면 돌림.판본[코드].파일
function 계정영상들(episodeDir, 계정) {
  const prep = readJson(path.join(episodeDir, '게시', '준비.json'));
  if (!prep || typeof prep !== 'object') return [];
  const out = new Set();
  for (const p of Array.isArray(prep.판) ? prep.판 : []) {
    if (!p || p.계정 !== 계정) continue;
    for (const f of [p.파일, p.영상]) { const r = 편상대(episodeDir, f); if (r) out.add(r); }
  }
  const 코드 = 판본코드of(계정);
  const 판본 = 코드 && prep.돌림 && prep.돌림.판본 && typeof prep.돌림.판본 === 'object' ? prep.돌림.판본[코드] : null;
  if (판본) { const r = 편상대(episodeDir, 판본.파일); if (r) out.add(r); }
  return [...out];
}

// 경로에 계정 이름이나 나라 코드(_JP · /JP · -jp · JP/)가 낱말로 들어 있나
function 계정경로인가(경로, 계정) {
  const s = String(경로 || '');
  if (!s) return false;
  if (계정 && s.toLowerCase().includes(String(계정).toLowerCase())) return true;
  const 코드 = 판본코드of(계정);
  return Boolean(코드 && new RegExp(`(^|[\\\\/_\\-.])${코드}([\\\\/_\\-.]|$)`, 'i').test(s));
}

// 편 폴더 → { sha256, 경로, 지문 } | null. 최종확인.json에 봉인된 영상 가운데 지문이 있는 첫 영상을 고르고, 없으면 가장 최근에 잰 영상.
// 계정을 주면 그 계정이 올린 영상만 고른다 — 한국판 + 일본판처럼 영상이 여럿인 편에서 다른 계정의 지문을 붙이지 않는다(12-07 교차 검수 P1)
// fileHash를 주면 그 해시의 지문만(없으면 null). fileHash 없이 게시시각을 주면, 고른 영상의 봉인 시각이 게시 뒤인 경우
// (게시 뒤 교체 · 재봉인된 영상) 과거 성과에 붙이지 않고 null을 낸다(12-07 R2 P1)
function 편지문읽기(episodeDir, { 계정 = null, fileHash = null, 게시시각 = null } = {}) {
  if (!episodeDir) return null;
  const cache = readJson(path.join(episodeDir, '게시', '미디어지문.json'));
  const 항목 = cache && cache.항목 && typeof cache.항목 === 'object' ? cache.항목 : null;
  if (!항목 || !Object.keys(항목).length) return null;
  const 확인 = readJson(path.join(episodeDir, '게시', '최종확인.json'));
  const 확인파일 = [].concat(확인?.파일 || []).filter((f) => f && typeof f.sha256 === 'string');
  const 지문키 = Object.keys(항목).filter((k) => 항목[k]?.지문);
  const 최근순 = (keys) => [...keys].sort((a, b) => String(항목[b].시각 || '').localeCompare(String(항목[a].시각 || '')));
  const 봉인시각 = (sha) => {
    const 봉인됨 = 확인파일.some((f) => f.sha256 === sha);
    return (봉인됨 && 확인?.시각) || 항목[sha]?.시각 || null;
  };
  const 게시ms = 게시시각 ? Date.parse(게시시각) : NaN;
  const 결과 = (sha) => {
    if (!sha) return null;
    if (!fileHash && Number.isFinite(게시ms)) {
      const 봉인ms = Date.parse(봉인시각(sha) || '');
      if (Number.isFinite(봉인ms) && 봉인ms > 게시ms) return null;
    }
    return { sha256: sha, 경로: 항목[sha].경로 || null, 지문: 지문요약(항목[sha].지문), 최종확인: Boolean(확인) };
  };
  if (fileHash) return 항목[fileHash]?.지문 ? 결과(fileHash) : null;
  // 조건에 맞는 영상 — 최종확인에 봉인된 것을 먼저, 없으면 가장 최근에 잰 것
  const 고르기 = (맞나) => {
    const 봉인 = 확인파일.find((f) => 항목[f.sha256]?.지문 && 맞나(f.경로, f.sha256));
    if (봉인) return 봉인.sha256;
    return 최근순(지문키.filter((k) => 맞나(항목[k].경로, k)))[0] || null;
  };

  if (!계정) return 결과(고르기(() => true));

  // 1. 준비.json이 이 계정의 영상을 알려 주면 그 영상만 — 못 찾으면(아직 안 잼) 다른 영상을 대신 붙이지 않는다
  const 대상 = 계정영상들(episodeDir, 계정);
  if (대상.length) {
    // 확인.파일의 경로(저장소 기준)는 편 안 「docs/마케팅/<편>/최종.mp4」와 편 밖 「docs/마케팅/다른편/최종.mp4」를 가른다 — 그 정확한 경로 일치를 먼저 본다.
    // 캐시 경로는 편 밖 영상이면 파일 이름만 남으므로(소리박자관문 캐시경로), 편밖 표시가 있거나 파일 이름뿐인데 다른 영상이 함께 있으면
    // 캐시 경로로는 맞추지 않는다 — 같은 이름의 편 밖 영상 해시가 이 계정에 붙지 않게(12-07 3차 P1)
    const 영상수 = new Set([...확인파일.map((f) => f.sha256), ...지문키]).size;
    const 캐시경로믿음 = (sha) => {
      const x = 항목[sha];
      if (!x || typeof x.경로 !== 'string' || !x.경로.trim()) return false;
      if (x.편밖 === true) return false;
      return x.경로.replace(/\\/g, '/').includes('/') || 영상수 <= 1;
    };
    const 정확히 = (경로) => 대상.includes(편상대(episodeDir, 경로));
    const 같나 = (경로, sha) => 확인파일.some((f) => f.sha256 === sha && 정확히(f.경로))
      || (캐시경로믿음(sha) && 정확히(항목[sha]?.경로));
    return 결과(고르기(같나));
  }
  const 경로맞음 = (경로, sha) => 계정경로인가(경로, 계정) || 계정경로인가(항목[sha]?.경로, 계정);
  // 2. 나라 판본 계정(lab-jp-* 등)인데 준비.json에 매핑이 없으면, 경로에 그 나라 코드가 든 영상만 — 영상이 하나뿐이어도
  //    다른 나라 영상이나 불명확한 영상을 붙이지 않는다(12-07 R2 P1)
  if (판본코드of(계정)) return 결과(고르기(경로맞음));
  // 3. 편 안의 서로 다른 영상이 여럿이면 경로에 계정 이름이 든 것만. 영상 수는 경로가 아니라 고유 sha256으로 센다
  //    (편 밖 영상 둘이 모두 「최종.mp4」여도 둘로 센다 — 12-07 R2 P1)
  const 영상들 = new Set([...확인파일.map((f) => f.sha256), ...지문키]);
  if (영상들.size > 1) return 결과(고르기(경로맞음));
  // 4. 영상이 하나뿐인 편(synkbrief · yuhobuilds 등)은 그 영상
  return 결과(고르기(() => true));
}

// ── 채널 목적별 핵심 지표 ──
// 보조 지표는 칸마다 따로 ÷조회 비율을 내고 칸마다 백분위를 매긴 뒤, 값이 있는 칸의 백분위만 평균한다.
// 빠진 칸(null)을 0으로 더하면 「공유 없음(null)」과 「공유 0」이 같은 점수가 된다(12-07 교차 검수 P1)
const 비 = (a, b) => (수(a) !== null && 수(b) !== null && b > 0 ? a / b : null);
const 조회of = (m) => 수(m.views) ?? 수(m.reach);
const 칸비들 = (m, keys) => keys.map((k) => 비(수(m[k]), 조회of(m)));
// 참고용 합 비율 — 칸이 하나라도 빠지면 null(0으로 채우지 않는다)
const 합비 = (m, keys) => {
  const v = 조회of(m);
  const xs = keys.map((k) => 수(m[k]));
  if (v === null || xs.some((x) => x === null)) return null;
  return 비(xs.reduce((s, x) => s + x, 0), v);
};
const 핵심지표표 = Object.freeze({
  synkbrief: { 주: '3초 유지율', 보조: '(저장+공유)÷조회', 보조키: ['saves', 'shares'], 주값: (r) => 수(r.metrics?.earlyRetention3sPct), 보조값: (r) => 합비(r.metrics || {}, ['saves', 'shares']) },
  yuhobuilds: { 주: '3초 유지율', 보조: '(도구 방문+저장)÷조회', 보조키: ['toolVisits', 'saves'], 주값: (r) => 수(r.metrics?.earlyRetention3sPct), 보조값: (r) => 합비(r.metrics || {}, ['toolVisits', 'saves']) },
  LAB: { 주: '평소 대비 배수', 보조: '(공유+저장)÷조회', 보조키: ['shares', 'saves'], 주값: (r) => 수(r.multiple?.value), 보조값: (r) => 합비(r.metrics || {}, ['shares', 'saves']) },
});

// 줄마다 보조 지표 백분위 — 칸별 백분위 가운데 null이 아닌 것의 평균, 모두 null이면 null
function 보조백분위(rows, 보조키) {
  const 칸별 = 보조키.map((k, j) => 백분위(rows.map((r) => 칸비들(r.metrics || {}, 보조키)[j])));
  return rows.map((_, i) => {
    const xs = 칸별.map((p) => p[i]).filter((x) => x !== null);
    return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
  });
}

function 중앙값(xs) {
  const v = xs.filter((x) => 수(x) !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
// 값마다 묶음 안 순위 백분위(0~1) — null은 빼고 센다. 같은 값은 배열 순서가 아니라 평균 순위(midrank)를 받는다(12-07 교차 검수 P1)
function 백분위(값들) {
  const v = 값들.map((x, i) => [x, i]).filter(([x]) => 수(x) !== null).sort((a, b) => a[0] - b[0]);
  const out = new Array(값들.length).fill(null);
  if (v.length === 1) { out[v[0][1]] = 0.5; return out; }
  for (let k = 0; k < v.length;) {
    let j = k;
    while (j + 1 < v.length && v[j + 1][0] === v[k][0]) j += 1;
    const p = (k + j) / 2 / (v.length - 1);
    for (let m = k; m <= j; m += 1) out[v[m][1]] = p;
    k = j + 1;
  }
  return out;
}
const 둘째자리 = (x) => (x === null ? null : Math.round(x * 100) / 100);

function 칸요약(rows, 칸) {
  if (참거짓칸.has(칸)) {
    const xs = rows.map((r) => r.지문[칸]).filter((x) => typeof x === 'boolean');
    return { 값: xs.length ? 둘째자리(xs.filter(Boolean).length / xs.length) : null, n: xs.length, 꼴: '비율' };
  }
  const xs = rows.map((r) => r.지문[칸]).filter((x) => 수(x) !== null);
  return { 값: 둘째자리(중앙값(xs)), n: xs.length, 꼴: '중앙값' };
}

// 장부 줄 → 같은 게시물 · 같은 시점은 마지막 줄 하나
function 최신판정(rows) {
  const out = new Map();
  for (const r of [].concat(rows || [])) if (r && (r.kind === undefined || r.kind === '판정') && r.post) out.set(`${r.post}|${r.point}`, r);
  return [...out.values()];
}

// rows: 장부 판정 줄(지문은 줄의 fingerprint, 없으면 opts.지문읽기(줄) → 요약)
// opts: { 시점 = '72h', 개편이후만 = '2026-12-05', 최소표본 = 30, 브랜드, 형식, 지문읽기 }
function 지문성과비교(rows, opts = {}) {
  const 시점 = opts.시점 || '72h';
  const 이후 = opts.개편이후만 === undefined ? 개편이후 : opts.개편이후만;
  const 최소 = Number.isFinite(opts.최소표본) ? opts.최소표본 : 최소표본;
  const 읽기 = typeof opts.지문읽기 === 'function' ? opts.지문읽기 : null;
  const 묶음들 = new Map();
  let 개편전제외 = 0;
  const 슬롯읽기 = typeof opts.슬롯읽기 === 'function' ? opts.슬롯읽기 : null;
  const 편뿌리 = opts.편뿌리 === undefined ? 기본편뿌리 : opts.편뿌리;
  const 슬롯메모 = new Map();
  const 슬롯of = (r) => {
    const 직접 = r.slot ?? r.슬롯 ?? (r.탐색 === true || r.형식갈래 === '탐색' ? '탐색' : null);
    if (직접 === '탐색' || 직접 === '오마주') return 직접;
    const key = 편키of(r);
    if (!슬롯메모.has(key)) {
      let x = null;
      if (슬롯읽기) { try { x = 슬롯읽기(r); } catch { x = null; } }
      if (x !== '탐색' && x !== '오마주') x = 편뿌리 && r.folder ? 편슬롯(path.isAbsolute(r.folder) ? r.folder : path.join(편뿌리, r.folder)) : '오마주';
      슬롯메모.set(key, x);
    }
    return 슬롯메모.get(key);
  };
  const 슬롯점수 = [];
  for (const r of 최신판정(rows)) {
    if (r.point !== 시점) continue;
    if (opts.브랜드 && r.brand !== opts.브랜드) continue;
    if (opts.형식 && r.format !== opts.형식) continue;
    if (!핵심지표표[r.brand]) continue;
    if (이후 && !(String(r.publishedAt || '').slice(0, 10) >= 이후)) { 개편전제외 += 1; continue; }
    const key = `${r.brand}|${r.format}|${r.point}`;
    if (!묶음들.has(key)) 묶음들.set(key, []);
    묶음들.get(key).push(r);
  }
  const 결과 = [];
  for (const [key, 줄들] of 묶음들) {
    const [브랜드, 형식, point] = key.split('|');
    const 표 = 핵심지표표[브랜드];
    const 붙임 = 줄들.map((r) => {
      let 지문 = r.fingerprint && typeof r.fingerprint === 'object' ? r.fingerprint : null;
      if (!지문 && 읽기) { try { const x = 읽기(r); 지문 = x && (x.지문 || x); } catch { 지문 = null; } }
      return { r, 지문, 주: 표.주값(r), 보조: 표.보조값(r) };
    });
    const 지문있음 = 붙임.filter((x) => x.지문);
    const 지표있음 = 지문있음.filter((x) => x.주 !== null); // 주 지표가 빠진 편은 순위에서 뺀다(0으로 치지 않는다)
    const 주백 = 백분위(지표있음.map((x) => x.주));
    const 보백 = 보조백분위(지표있음.map((x) => x.r), 표.보조키);
    지표있음.forEach((x, i) => { x.점수 = 보백[i] === null ? 주백[i] : (주백[i] * 2 + 보백[i]) / 3; });
    const 정렬 = [...지표있음].sort((a, b) => b.점수 - a.점수 || String(a.r.post).localeCompare(String(b.r.post)));
    const q = Math.floor(정렬.length / 4);
    // 경계는 배열 순서로 자르지 않고 점수 컷으로 — 경계 동점은 모두 넣어 입력 순서와 상관없이 같은 비교군이 나온다(12-07 R2 P1).
    // 컷이 겹치거나(상위컷 <= 하위컷) 동점 팽창으로 한쪽이 절반을 넘으면 경계가 무너진 것이라 가설을 보류한다
    let 상위 = [], 하위 = [], 동점 = false;
    if (q) {
      const 상위컷 = 정렬[q - 1].점수, 하위컷 = 정렬[정렬.length - q].점수;
      if (상위컷 <= 하위컷) 동점 = true;
      else {
        상위 = 정렬.filter((x) => x.점수 >= 상위컷);
        하위 = 정렬.filter((x) => x.점수 <= 하위컷);
        if (상위.length * 2 > 정렬.length || 하위.length * 2 > 정렬.length) { 상위 = []; 하위 = []; 동점 = true; }
      }
    }
    // 최소 표본은 게시물 수가 아니라 고유 편(folder, 없으면 post) 수로 센다 — 같은 편 15개를 두 계정에 올려 게시물 30건이 돼도
    // 서로 다른 영상은 15편뿐이라 확정 신호를 내지 않는다(12-07 3차 P1)
    const 편수 = (xs) => new Set(xs.map((x) => 편키of(x.r))).size;
    const 상위편수 = 편수(상위), 하위편수 = 편수(하위);
    const 충분 = !동점 && 상위편수 >= 최소 && 하위편수 >= 최소;
    const 상태 = 충분 ? '비교가능' : 동점 ? '가설보류(동점 구간)' : '가설보류(표본 부족)';
    const 차이 = 지문칸.map((칸) => {
      const a = 칸요약(상위, 칸), b = 칸요약(하위, 칸);
      return { 칸, 꼴: a.꼴, 상위: a.값, 하위: b.값, 차이: a.값 !== null && b.값 !== null ? 둘째자리(a.값 - b.값) : null, 상위n: a.n, 하위n: b.n };
    });
    const 가설목록 = 차이.filter((d) => d.차이 !== null && (d.꼴 === '비율' ? Math.abs(d.차이) >= 0.2 : Math.abs(d.차이) >= 0.2 * Math.max(Math.abs(d.상위), Math.abs(d.하위), 1e-9)))
      .map((d) => ({ 칸: d.칸, 상태: 충분 ? '검토할 가설' : 상태,
        글: `${브랜드} ${형식} ${point}: 상위 25%의 ${d.칸} ${d.꼴} ${d.상위}, 하위 25% ${d.하위}(차이 ${d.차이 > 0 ? '+' : ''}${d.차이}, 각 ${d.상위n} · ${d.하위n}편)` }));
    // 탐색 슬롯 비교용: 지문이 없어도 주 지표가 있는 편은 모두 묶음 안 백분위 점수(주 2 : 보조 1)를 받는다
    const 성과줄 = 붙임.filter((x) => x.주 !== null);
    const 성주 = 백분위(성과줄.map((x) => x.주));
    const 성보 = 보조백분위(성과줄.map((x) => x.r), 표.보조키);
    성과줄.forEach((x, i) => 슬롯점수.push({ 편: 편키of(x.r), 슬롯: 슬롯of(x.r), 점수: 성보[i] === null ? 성주[i] : (성주[i] * 2 + 성보[i]) / 3 }));
    결과.push({ 브랜드, 형식, 시점: point, 핵심지표: { 주: 표.주, 보조: 표.보조 }, 판정수: 줄들.length, 지문있음: 지문있음.length, 순위표본: 정렬.length,
      상위수: 상위.length, 하위수: 하위.length, 상위편수, 하위편수, 최소표본: 최소, 상태, 확정신호: 충분, 차이, 가설목록,
      상위편: 상위.map((x) => 편키of(x.r)), 하위편: 하위.map((x) => 편키of(x.r)) });
  }
  결과.sort((a, b) => `${a.브랜드}|${a.형식}`.localeCompare(`${b.브랜드}|${b.형식}`));
  return { 판: 1, 기준: { 시점, 개편이후만: 이후 || null, 최소표본: 최소 }, 개편전제외, 묶음: 결과, 마크다운: 마크다운(결과, { 시점, 이후, 최소 }), 탐색비교: 탐색비교of(슬롯점수) };
}

// 편마다(같은 편 여러 게시물은 평균) 묶음 안 성과 백분위(0~1) → 슬롯별 중앙값. 탐색 · 오마주 어느 쪽이든 탐색최소편(3편) 미만이면 보류
function 탐색비교of(슬롯점수) {
  const 편별 = new Map();
  for (const x of 슬롯점수) {
    const 키 = 편키정규화(x.편) || x.편;
    if (!편별.has(키)) 편별.set(키, { 슬롯: x.슬롯, 점수들: [] });
    const e = 편별.get(키);
    if (x.슬롯 === '탐색') e.슬롯 = '탐색';
    if (x.점수 !== null) e.점수들.push(x.점수);
  }
  const 편들 = [...편별.values()].map((e) => ({ 슬롯: e.슬롯, 점수: e.점수들.length ? e.점수들.reduce((s, v) => s + v, 0) / e.점수들.length : null }));
  const 오마주 = 편들.filter((e) => e.슬롯 !== '탐색'), 탐색 = 편들.filter((e) => e.슬롯 === '탐색');
  const 오마주중앙성과 = 둘째자리(중앙값(오마주.map((e) => e.점수)));
  const 탐색중앙성과 = 둘째자리(중앙값(탐색.map((e) => e.점수)));
  const 전체 = 오마주.length + 탐색.length;
  let 상태;
  if (!탐색.length) 상태 = '탐색 없음';
  else if (탐색.length < 탐색최소편 || 오마주.length < 탐색최소편 || 탐색중앙성과 === null || 오마주중앙성과 === null) 상태 = '가설보류(표본 부족)';
  // 0.45 - 0.40 = 0.04999…처럼 소수 뺄셈 오차로 정확히 5%p 차이가 「비슷함」이 되지 않게 정수 백분율 포인트로 견준다(GA14)
  else if (Math.abs(Math.round(탐색중앙성과 * 100) - Math.round(오마주중앙성과 * 100)) < 5) 상태 = '비슷함';
  else 상태 = 탐색중앙성과 > 오마주중앙성과 ? '탐색 우세' : '오마주 우세';
  return { 오마주수: 오마주.length, 탐색수: 탐색.length, 탐색비율: 전체 ? 둘째자리(탐색.length / 전체) : null, 오마주중앙성과, 탐색중앙성과, 상태,
    목표탐색비율: 0.2, 성과기준: '같은 브랜드 · 형식 · 시점 묶음 안 백분위(0~1, 주 지표 2 : 보조 1)의 편별 중앙값' };
}

function 마크다운(결과, { 시점, 이후, 최소 }) {
  const 줄 = [`## 지문 · 성과 비교(${시점}, ${이후 || '전체'} 이후 게시, 비교군 최소 ${최소}편)`, ''];
  if (!결과.length) return [...줄, '비교할 판정이 없다.', ''].join('\n');
  for (const g of 결과) {
    줄.push(`### ${g.브랜드} · ${g.형식} — ${g.상태}`, '',
      `핵심 지표: ${g.핵심지표.주} + ${g.핵심지표.보조} · 판정 ${g.판정수}편 · 지문 있음 ${g.지문있음}편 · 상위 ${g.상위수} · 하위 ${g.하위수}편`, '',
      '| 칸 | 상위 25% | 하위 25% | 차이 | 표본(상위/하위) |', '|---|---|---|---|---|');
    for (const d of g.차이) 줄.push(`| ${d.칸}(${d.꼴}) | ${d.상위 ?? '—'} | ${d.하위 ?? '—'} | ${d.차이 ?? '—'} | ${d.상위n}/${d.하위n} |`);
    줄.push('');
    if (g.가설목록.length) { 줄.push('가설 초안(origin-plan 검토용, 자동 규칙 변경 아님):'); for (const h of g.가설목록) 줄.push(`- [${h.상태}] ${h.글}`); 줄.push(''); }
  }
  return 줄.join('\n');
}

const 분석하기 = 지문성과비교;
module.exports = { 편지문읽기, 지문요약, 지문성과비교, 분석하기, 편슬롯, 편키정규화, 탐색비교of, 최신판정, 핵심지표표, 백분위, 보조백분위, 편상대, 판본코드of, 개편이후, 최소표본, 지문칸 };
