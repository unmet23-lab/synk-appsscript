'use strict';
// 최종 확인(컷 전수) 통과 기록 — 작업실 등록의 관문(11-13).
// 왜: 11-09 유호님 「전부 제대로 되는지 체크해서 완성되면 보내줘. 하나라도 미흡하면 계속 다시 만들어」로 SNS 두 브랜드 편은 게시 전에 최종 확인 세션이
//   컷 전수를 본다. 그런데 그 확인은 세션 하나에 기대고 있어, 11-13 그 세션이 멈춘 사이 14시 회차가 검수 없이 여섯 편을 승인 · 예약했다
//   (메일비서는 미흡이라 19시에 네 판을 모두 내림). 11-13 유호님 「응, 고쳐」 — 통과 기록이 없거나 그 뒤 영상이 바뀐 편은 작업실에 등록하지 않는다.
// 누구에게: 브랜드 synkbrief · yuhobuilds 가운데 슬롯이 FINAL_FROM 뒤인 편. 기록은 편 폴더 게시/최종확인.json(최종 확인 세션이 tools/최종확인.js로 쓴다).
// LAB(12-04부터 — 12-03 유호님 「전부 진행해줘 … 끝의 힘이나 사건 없고 내용이 재미가 점점 없어지고 있거든」): 편 폴더 날짜가 LAB_FOLDER_FROM 이후인 새 이야기 · 노래 · 퀴즈
//   원본만 든다. 그 앞에 만든 원본은 나라 판본이 12-04 뒤에 걸려도 관문 밖이다(이미 나간 · 걸린 원본이 판본 예약으로 다시 막히지 않게).
//   LAB은 원본 판(「돌림」 표시가 없고 나라 판본 파일이 아닌 판)과 「최종본」만 본다 — 나라 판본은 글자검사 · 현지어대조 · 뜻검사가 따로 보고,
//   며칠 뒤 판본 판이 더해져도 이미 통과한 원본의 기록이 무효가 되지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const 묶음 = require('./게시묶음.js');

const FINAL_FROM = '2026-11-14';
const LAB_FINAL_FROM = '2026-12-04';
const LAB_FOLDER_FROM = '20261204';
const BRANDS = new Set(['synkbrief', 'yuhobuilds', 'LAB']);
const FILE = '최종확인.json';
// 등록을 여는 결과 둘(11-15 유호님 「작은 흠은 올리기」). 「작은 흠」은 시청자가 평소 속도로 한 번 봐서는 알아채기 어려운 흠만 남은 편이다.
// 그날 올리고, 남은 흠은 메모에 적어 다음 편의 검사 항목으로 넘긴다. 큰 흠과 작은 흠의 뜻은 제작절차.md 3단계에 있다.
// 11-13~14에는 통과와 미흡 둘뿐이라 넥타이 매듭 같은 흠이 6초 멈춘 화면과 같은 무게로 편을 막았고, 아홉 편 가운데 둘만 올라갔다.
const OPEN = new Set(['통과', '작은 흠']);
// 흠의 갈래 — 미흡과 작은 흠을 쓸 때 꼭 고른다(11-15 유호님 「그 실수와 작업내용을 기억해서 다음번에는 같은 실수 안하도록 시스템화」).
// 메모 글만으로는 같은 실수가 몇 편에서 되풀이됐는지 셀 수 없어서 갈래를 정해 둔다. tools/흠장부.js가 편마다의 이력을 모아 센다.
const KINDS = ['멈춘화면', '끝약함', '사람굳음', '인물튐', '소품튐', '점프컷', '같은구도반복', '글자표', '숫자불일치', '사실', '이해안됨', '소리', '화면작음어두움', '기타'];
// 11-15 흠 장부 설계 1단계: 갈래 이름 열네 개는 docs/마케팅/제작양식/흠갈래.json 「항목」으로 남아 점검표 번호와 묶음에 이어진다.
// --갈래는 이름과 함께 점검표 번호(「26」 · 「K26」 · 「#26」)도 받는다 — 번호는 「26」 꼴 글로 적는다. 흠 장부는 둘 다 번호로 센다.
const 갈래표파일 = path.join(__dirname, '..', '..', 'docs', '마케팅', '제작양식', '흠갈래.json');
let 점검표번호캐시;
function 점검표번호들() {
  if (점검표번호캐시 !== undefined) return 점검표번호캐시;
  try { 점검표번호캐시 = new Set(JSON.parse(fs.readFileSync(갈래표파일, 'utf8')).줄.map((x) => x.번호)); } catch { 점검표번호캐시 = null; }
  return 점검표번호캐시;
}
function 갈래맞추기(g) {
  const m = /^[Kk#]?(\d{1,3})$/.exec(String(g).trim());
  return m ? String(Number(m[1])) : String(g).trim();
}
// 번호 갈래인가 — 흠갈래.json을 못 읽으면 1~999를 받는다(표를 못 읽어 판정 기록이 막히지 않게)
function 번호갈래인가(g) {
  if (!/^\d+$/.test(g) || Number(g) < 1) return false;
  const 번호들 = 점검표번호들();
  return 번호들 ? 번호들.has(Number(g)) : Number(g) <= 999;
}
const HISTORY = '최종확인_이력.jsonl';
function historyFile(bundle) { return path.join(bundle.dir, '게시', HISTORY); }

// 편 폴더 이름 끝의 날짜(YYYYMMDD) — 없으면 ''
const 폴더날짜 = (dir) => (String(dir ? path.basename(path.resolve(String(dir))) : '').match(/_(\d{8})$/) || [])[1] || '';
// 준비.json에 적힌 경로(최종본 · 판 파일 · 기획)에서 LAB 편 폴더 날짜를 짐작한다 — 폴더를 모르는 옛 호출을 막지 않는 쪽으로 가르려고
function 적힌폴더날짜(prep) {
  const 글 = [...[].concat(prep?.최종본 || []), ...[].concat(prep?.판 || []).map((p) => p && p.파일), prep?.기획].filter((v) => typeof v === 'string');
  for (const v of 글) {
    const m = v.match(/(?:^|[\\/])LAB_[^\\/]*_(\d{8})[\\/]/);
    if (m) return m[1];
  }
  return '';
}
const LAB인가 = (prep) => prep?.브랜드 === 'LAB';
// LAB 나라 판본 영상(「돌림」.판본 파일)의 묶음 상대 경로 — 원본 판과 가른다
function 판본파일들(bundle) {
  const out = new Set();
  for (const v of Object.values(bundle?.prep?.돌림?.판본 || {})) {
    const f = v && typeof v.파일 === 'string' && v.파일.trim() ? 묶음.resolve(bundle, v.파일) : null;
    if (f) out.add(묶음.rel(bundle, f));
  }
  return out;
}
// 적힌 경로 하나를 표준 경로 하나로 푼다(12-04 r3 GPT P1 #1 · #2). 예전에는 상대 경로 하나를 편 폴더와 저장소 두 뿌리에 함께 대입해
// 「./게시/원본.mp4」가 저장소 바로 아래 「게시/원본.mp4」와 겹쳐 같은 파일로 잡혔다. 이제 한 경로는 뿌리 하나로만 푼다.
//   절대 경로 → 그대로 정리 · 「docs/」로 시작하고 편 폴더 위에 docs가 있으면 → 저장소 기준 · 그 밖에 편 폴더가 있으면 → 편 폴더 기준 ·
//   편 폴더를 모르면 → 글로만 정리(`..` · `./` · 역슬래시를 푼다). 끝부분만 같은 「원본.mp4」와 「VN/원본.mp4」는 다른 파일이다
const win경로인가 = (...xs) => process.platform === 'win32' || xs.some((x) => /^[A-Za-z]:[\\/]/.test(String(x || '').trim()));
// POSIX 갈래에서는 역슬래시를 슬래시로 먼저 바꾼다. 안 바꾸면 Linux에서 「.\게시\VN.mp4」가 파일 이름 한 덩어리로 붙어
// 「/tmp/…/.\게시\VN.mp4」가 되고, 비교 때 슬래시로 바꿔도 「/./」가 남아 같은 파일을 놓친다(12-04 Ubuntu CI 빨간불).
// 갈래는 실행 OS의 path 대신 path.win32 · path.posix로 고정해 Windows에서도 POSIX 갈래를 그대로 시험할 수 있게 한다.
const posix글 = (s) => String(s).replace(/\\/g, '/');
function repoRoot(dir) {
  const win = win경로인가(dir);
  const P = win ? path.win32 : path.posix;
  const 글 = P.resolve(win ? String(dir) : posix글(dir));
  const re = /[/\\]docs(?=[/\\]|$)/gi;
  let m, 끝 = -1;
  while ((m = re.exec(글))) 끝 = m.index;
  if (끝 < 0) return null;
  return 글.slice(0, 끝) || P.sep;
}
function 단일정규경로(p, dir = null) {
  const 원글 = String(p || '').trim();
  const win = win경로인가(원글, dir);
  const P = win ? path.win32 : path.posix;
  const 글 = win ? 원글 : posix글(원글);
  if (!win && dir) dir = posix글(dir);
  // 드라이브 글자가 없는 Windows 루트 경로(\repo\docs\…)는 편 폴더의 드라이브(없으면 지금 드라이브)에 붙여 표준 경로로 푼다(r4 GPT P1)
  if (/^[A-Za-z]:[\\/]/.test(글)) return P.normalize(글);
  if (P.isAbsolute(글)) return dir ? P.resolve(P.parse(P.resolve(String(dir))).root, 글) : P.resolve(글);
  if (dir) {
    const 뿌리 = /^\.?[\\/]?docs[\\/]/i.test(글) ? repoRoot(dir) : null;
    return 뿌리 ? P.resolve(뿌리, 글) : P.resolve(String(dir), 글);
  }
  return path.posix.normalize(글.replace(/\\/g, '/')).replace(/^\.\//, '');
}
const 비교글 = (s, win = process.platform === 'win32') => { const t = String(s).replace(/\\/g, '/'); return win || /^[A-Za-z]:\//.test(t) ? t.toLowerCase() : t; };
function 경로같음(a, b, dir = null) {
  const win = win경로인가(a, b, dir);
  return 비교글(단일정규경로(a, dir), win) === 비교글(단일정규경로(b, dir), win);
}
// LAB 나라 판본 판인가(준비.json 판 한 줄) — 「돌림」 표시가 있거나, 표시가 빠졌어도 「파일」 · 「원본」이 「돌림」.판본 영상과 같은 판(12-03 교차 검수 GA4).
// required() · videos() · 검사문제() · allBooked() · mainVideo()가 모두 이 한 판별을 쓴다. bundleOrPrep은 게시묶음(dir · repo가 있으면 실제 경로로 견준다)
// 이나 { prep, dir } · 준비.json 그대로(적힌 경로 글로 견준다). 두 브랜드는 늘 false
function isRotationPlate(bundleOrPrep, p, 판본 = null) {
  const bundle = bundleOrPrep && bundleOrPrep.prep ? bundleOrPrep : { prep: bundleOrPrep };
  if (!LAB인가(bundle.prep) || !p) return false;
  if (p.돌림) return true;
  const 판본글 = Object.values(bundle.prep?.돌림?.판본 || {}).map((v) => (v && typeof v.파일 === 'string' && v.파일.trim() ? v.파일 : null)).filter(Boolean);
  if (!판본글.length) return false;
  const 판경로 = [p.파일, p.원본].filter((v) => typeof v === 'string' && v.trim());
  if (bundle.repo && bundle.dir) {
    const 판본rel = 판본 || 판본파일들(bundle);
    if (판경로.some((v) => { const f = 묶음.resolve(bundle, v); return f && 판본rel.has(묶음.rel(bundle, f)); })) return true;
  }
  return 판경로.some((v) => 판본글.some((w) => 경로같음(v, w, bundle.dir || null)));
}
// 원본 판인가(준비.json 판 한 줄) — LAB은 나라 판본 판(isRotationPlate)이 아닌 판만. 두 브랜드는 모든 판
function 원본판인가(bundle, raw, 판본 = 판본파일들(bundle)) {
  if (!LAB인가(bundle?.prep)) return true;
  return Boolean(raw) && !isRotationPlate(bundle, raw, 판본);
}
// 이 편의 원본 판(게시묶음 plates 꼴) — LAB은 나라 판본 판을 뺀다
function 원본판들(bundle) {
  const 판본 = 판본파일들(bundle);
  return 묶음.plates(bundle).filter((p) => 원본판인가(bundle, p.raw, 판본));
}

// 슬롯이나 판 시각 가운데 하나라도 FINAL_FROM 뒤면 관문에 든다(슬롯은 그대로 두고 판 시각만 옮긴 편도 — Fable 검수 12)
// LAB은 편 폴더(dir) 날짜가 LAB_FOLDER_FROM 이후이고 슬롯이나 원본 판 시각이 LAB_FINAL_FROM 이후일 때만 — 부르는 곳은 늘 dir을 넘긴다.
// dir 없이 부르면(옛 호출) 준비.json에 적힌 경로의 폴더 날짜로 가르고, 그것도 없으면 슬롯이 LAB_FINAL_FROM 이후인 편만 든다
function required(prep, dir = null) {
  if (!BRANDS.has(prep?.브랜드)) return false;
  if (LAB인가(prep)) {
    const 날짜 = dir ? 폴더날짜(dir) : 적힌폴더날짜(prep);
    if (dir || 날짜) { if (!날짜 || 날짜 < LAB_FOLDER_FROM) return false; } else if (!(String(prep.슬롯 || '') >= LAB_FINAL_FROM)) return false;
    if (String(prep.슬롯 || '') >= LAB_FINAL_FROM) return true;
    return [].concat(prep.판 || []).some((p) => p && !isRotationPlate({ prep, dir }, p) && String(p.시각 || '').slice(0, 10) >= LAB_FINAL_FROM);
  }
  if (String(prep.슬롯 || '') >= FINAL_FROM) return true;
  return [].concat(prep.판 || []).some((p) => p && String(p.시각 || '').slice(0, 10) >= FINAL_FROM);
}

function recordFile(bundle) { return path.join(bundle.dir, '게시', FILE); }

// 같은 파일(크기 · 수정 시각)은 한 번만 해시한다 — scan 한 번에 changed() · 검사문제() · fingerprint()가 같은 영상을 세 번 읽었다(11-23 설계 검토 GA1)
const shaMemo = new Map();
function sha256(file) {
  let key = null;
  try { const st = fs.statSync(file); key = `${path.resolve(file)}|${st.size}|${st.mtimeMs}`; } catch { /* 아래에서 읽다 던진다 */ }
  if (key && shaMemo.has(key)) return shaMemo.get(key);
  const digest = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (key) shaMemo.set(key, digest);
  return digest;
}

// 이 편이 올릴 영상 — 판이 쓰는 영상과 「최종본」(같은 파일은 한 번)
// LAB은 원본 판 영상과 「최종본」만 — 나라 판본 영상은 판본 검수가 따로 보고, 판본이 뒤에 더해져도 원본 기록이 무효가 되지 않는다(12-03)
function videos(bundle) {
  const out = new Map();
  for (const plate of 원본판들(bundle)) {
    if (plate.video?.exists && plate.video.path) out.set(묶음.rel(bundle, plate.video.path), plate.video.path);
  }
  // 「최종본」 · 돌림 판본 영상(나라 판본 — 지금 두 브랜드엔 없지만 쓰게 되면 함께 지문을 남긴다, Fable 검수 11). 그림 · 글은 뺀다
  const 판본 = LAB인가(bundle.prep) ? [] : Object.values(bundle.prep?.돌림?.판본 || {}).map((v) => v && v.파일);
  const more = [...[].concat(bundle.prep?.최종본 || []), ...판본];
  for (const v of more) {
    const f = typeof v === 'string' && v.trim() ? 묶음.resolve(bundle, v) : null;
    if (f && 묶음.VIDEO.test(f) && fs.existsSync(f)) out.set(묶음.rel(bundle, f), f);
  }
  return out;
}

function read(bundle) {
  try { return JSON.parse(fs.readFileSync(recordFile(bundle), 'utf8')); } catch { return null; }
}

// 등록을 막을 까닭(글) — 막지 않으면 null
function problem(bundle) {
  if (!required(bundle.prep, bundle.dir)) return null;
  const how = `최종 확인 세션이 컷 전수를 본 뒤 node tools/최종확인.js "${bundle.dir}" 통과 --메모 "…"`;
  const r = read(bundle);
  if (!r) return `최종 확인(컷 전수) 통과 기록이 없다 — ${how}`;
  if (!OPEN.has(r.결과)) return `최종 확인이 「${r.결과 || '모름'}」이다${r.메모 ? `(${r.메모})` : ''} — 고친 판을 다시 컷 전수한 뒤 ${how}`;
  if (!String(r.독립검수 || '').trim()) return `최종 확인 ${r.결과} 기록에 맥락 없는 독립 검수가 없다 — 측정 묶음만으로는 11-13 여섯 편 가운데 둘만 잡혔다. ${how} --독립검수 "누가 · 판정"`;
  const why = changed(bundle, r);
  return why ? `${why} — 다시 컷 전수` : null;
}

// 기록 뒤에 판의 영상이 바뀌었으면 그 까닭(글), 그대로면 null.
// 「보조자산」을 봉인한 새 기록(12-07부터)은 표지 · 자료 · 게시글이 바뀌었는지도 본다 — 옛 기록(칸 없음)은 영상만 본다
function changed(bundle, r) {
  const rows = new Map((r?.파일 || []).map((f) => [f.경로, f]));
  for (const [rel, file] of videos(bundle)) {
    const row = rows.get(rel);
    if (!row) return `최종 확인 뒤 새 영상이 판에 들어왔다(${path.basename(file)})`;
    const size = fs.statSync(file).size;
    if (row.바이트 !== size || row.sha256 !== sha256(file)) return `최종 확인 뒤 영상이 바뀌었다(${path.basename(file)})`;
  }
  if (Array.isArray(r?.보조자산)) {
    const s = 자산상태(bundle, r);
    if (!s.일치) return `최종 확인 뒤 ${s.바뀐자산.map((x) => `${x.종류}(${path.basename(x.경로)}) ${x.까닭}`).join(' · ')}`;
  }
  return null;
}

// ── 보조 자산 봉인(12-07 아스트라 P1) ──
// 왜: 최종 확인은 영상만 봉인해, 검수를 통과한 뒤 표지 · 자료 링크 · 게시글이 몰래 바뀌거나 다른 편 것이 섞여도 등록이 열렸다.
// 무엇을: 판이 쓰는 표지 그림(준비.json 판 · 「표지」), 게시/자료.json, 게시글.md(편 폴더나 게시 폴더) — 있는 것만 경로 · 바이트 · SHA-256을 남긴다.
// 다른 편 폴더의 파일이면 「편밖」을 적어 둔다(섞임을 눈으로 가릴 수 있게).
function 보조자산해시(bundle) {
  const out = [];
  const seen = new Set();
  // 표지는 「어느 판의 표지인가」까지 봉인한다(12-07 R2 P1) — 한국판 · 일본판 표지 파일은 그대로 두고 준비.json에서 배정만 맞바꿔도 잡게.
  // 중복 제거도 (종류, 판, 경로)로 한다. 자료 · 게시글은 판 칸이 없다.
  const add = (종류, file, 판 = undefined) => {
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return;
    const 경로키 = process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
    const key = `${종류} ${판 ?? ''} ${경로키}`;
    if (seen.has(key)) return;
    seen.add(key);
    const 안 = path.relative(bundle.dir, file);
    out.push({ 종류, ...(판 !== undefined ? { 판 } : {}), 경로: 묶음.rel(bundle, file), 바이트: fs.statSync(file).size, sha256: sha256(file), ...(안.startsWith('..') || path.isAbsolute(안) ? { 편밖: true } : {}) });
  };
  let 판들 = [];
  try { 판들 = 원본판들(bundle); } catch { 판들 = []; }
  for (const p of 판들) add('표지', p.cover, String(p.account || p.raw?.계정 || p.계정 || '공용'));
  const 표지 = bundle.prep?.표지;
  const 전역표지 = typeof 표지 === 'string' ? [['공용', 표지]] : 표지 && typeof 표지 === 'object' ? Object.entries(표지) : [];
  for (const [k, v] of 전역표지) {
    if (typeof v === 'string' && v.trim()) add('표지', 묶음.resolve(bundle, v), String(k || '공용'));
  }
  add('자료', path.join(bundle.dir, '게시', '자료.json'));
  add('게시글', path.join(bundle.dir, '게시글.md'));
  add('게시글', path.join(bundle.dir, '게시', '게시글.md'));
  return out;
}

// 글 자산(자료 · 게시글)은 줄끝만 다른 판을 같은 것으로 본다(12-09) — 봉인을 쓴 회차 사본은 CRLF(전역 autocrlf true),
// 작업실을 등록하는 운영 사본은 LF(저장소 autocrlf false)라 내용이 같아도 바이트가 달라 「자료 바뀜」으로 막혔다(12-08 · 12-09 가족사진 · 폰에서깨짐).
const 글자산 = new Set(['자료', '게시글']);
function 줄끝만다름(file, row) {
  if (!글자산.has(row?.종류) || !file) return false;
  let buf;
  try { buf = fs.readFileSync(file); } catch { return false; }
  const lf = Buffer.from(buf.toString('binary').replace(/\r\n/g, '\n'), 'binary');
  const crlf = Buffer.from(lf.toString('binary').replace(/\n/g, '\r\n'), 'binary');
  return [lf, crlf].some((b) => b.length === row.바이트 && crypto.createHash('sha256').update(b).digest('hex') === row.sha256);
}

// 봉인한 보조 자산과 지금 파일을 견준다 → { 일치, 바뀐자산: [{ 종류, 경로, 까닭 }] }. 봉인이 없는 옛 기록은 { 일치: true, 봉인없음: true }
function 자산상태(bundle, record) {
  if (!Array.isArray(record?.보조자산)) return { 일치: true, 바뀐자산: [], 봉인없음: true };
  const 지금 = 보조자산해시(bundle);
  // 새 기록(항목에 「판」 칸이 있음)은 (종류, 판, 경로) 쌍으로 정확히 견준다 — 배정만 맞바꿔도 「판에서 빠졌다」 · 「새로 들어왔다」로 잡힌다.
  // 판 칸이 없는 항목(옛 기록의 표지 · 자료 · 게시글)은 항목마다 예전처럼 (종류, 경로)로 견준다(호환) — 한 기록 안에 섞여 있어도 항목 단위로 고른다.
  const 판있음 = (x) => Object.prototype.hasOwnProperty.call(x, '판');
  const 정확키 = (x) => `${x.종류} ${x.판 ?? ''} ${x.경로}`;
  const 경로키 = (x) => `${x.종류} ${x.경로}`;
  const 지금정확 = new Map();
  const 지금경로 = new Map();
  for (const x of 지금) {
    if (!지금정확.has(정확키(x))) 지금정확.set(정확키(x), x);
    if (!지금경로.has(경로키(x))) 지금경로.set(경로키(x), x);
  }
  const 바뀐자산 = [];
  for (const row of record.보조자산) {
    if (!row || typeof row.경로 !== 'string') continue;
    const now = 판있음(row) ? 지금정확.get(정확키(row)) : 지금경로.get(경로키(row));
    if (!now) {
      const roots = [bundle.repo, bundle.mediaRoot].filter(Boolean);
      const file = roots.map((b) => path.join(b, row.경로)).find((f) => fs.existsSync(f));
      if (!file) { 바뀐자산.push({ 종류: row.종류, 경로: row.경로, 까닭: '없어졌다' }); continue; }
      if ((fs.statSync(file).size !== row.바이트 || sha256(file) !== row.sha256) && !줄끝만다름(file, row)) 바뀐자산.push({ 종류: row.종류, 경로: row.경로, 까닭: '바뀌었다' });
      else 바뀐자산.push({ 종류: row.종류, 경로: row.경로, 까닭: '판에서 빠졌다' });
      continue;
    }
    if ((now.바이트 !== row.바이트 || now.sha256 !== row.sha256) && !줄끝만다름(묶음.resolve(bundle, now.경로), row)) 바뀐자산.push({ 종류: row.종류, 경로: row.경로, 까닭: '바뀌었다' });
  }
  const 봉인 = record.보조자산.filter((x) => x && typeof x.경로 === 'string');
  const 봉인정확 = new Set(봉인.filter(판있음).map(정확키));
  const 봉인경로 = new Set(봉인.filter((x) => !판있음(x)).map(경로키));
  const 새로 = new Set();
  for (const x of 지금) {
    const k = 정확키(x);
    if (봉인정확.has(k) || 봉인경로.has(경로키(x)) || 새로.has(k)) continue;
    새로.add(k);
    바뀐자산.push({ 종류: x.종류, ...(x.판 !== undefined ? { 판: x.판 } : {}), 경로: x.경로, 까닭: '새로 들어왔다' });
  }
  return { 일치: 바뀐자산.length === 0, 바뀐자산 };
}

// 결과: '통과' | '작은 흠' | '미흡' · 메모: 무엇을 봤나 / 무엇이 걸렸나 · 독립검수: 맥락 없는 눈(Fable 5.2 등)의 판정 한 줄 — 통과에는 꼭
// (11-13 최종 확인 여섯 편: 측정 묶음은 둘만 잡았고 끝 3초 · 멈춘 카드 · 숫자 불일치는 맥락 없는 Fable 5.2 독립 검수가 찾았다)
function write(bundle, 결과, 메모, { 검수 = '', 독립검수 = '', 갈래 = [] } = {}) {
  const 갈래들 = [...new Set([].concat(갈래 || []).flatMap((g) => String(g).split(/[,\s]+/)).filter(Boolean).map(갈래맞추기))];
  const 모르는 = 갈래들.filter((g) => !KINDS.includes(g) && !번호갈래인가(g));
  if (모르는.length) throw new Error(`모르는 갈래: ${모르는.join(', ')} — ${KINDS.join(' · ')} 가운데서 고르거나 슬롭 점검표 번호(예: 26)를 쓴다`);
  if (결과 !== '통과' && ['통과', '작은 흠', '미흡'].includes(결과) && !갈래들.length) throw new Error(`${결과}에는 --갈래가 있어야 한다(쉼표로 여럿) — ${KINDS.join(' · ')} 또는 슬롭 점검표 번호`);
  if (!['통과', '작은 흠', '미흡'].includes(결과)) throw new Error(`결과는 「통과」, 「작은 흠」, 「미흡」 가운데 하나다: ${결과}`);
  if (OPEN.has(결과) && !String(독립검수 || '').trim()) throw new Error(`${결과}에는 --독립검수 "누가 · 판정"(맥락 없는 독립 검수)이 있어야 한다`);
  if (결과 === '작은 흠' && String(메모 || '').trim().length < 10) throw new Error('작은 흠에는 남은 흠을 메모에 적는다 — 다음 편의 검사 항목으로 넘긴다');
  const files = [...videos(bundle)].map(([rel, file]) => ({ 경로: rel, 바이트: fs.statSync(file).size, sha256: sha256(file) }));
  if (!files.length) throw new Error('이 편에 올릴 영상이 없다 — 준비.json 판 · 「최종본」을 본다');
  // 표지 · 자료 · 게시글도 함께 봉인한다(12-07). 하나도 없어도 빈 배열로 봉인해, 최종 확인 뒤 새로 생긴 게시글 · 자료도 changed()가 잡는다.
  // 읽기 · 해시 오류는 삼키지 않는다 — 봉인 없이 통과 기록이 남으면 뒤에 바뀐 자산을 아무도 못 본다(12-07 교차 검수 P1)
  const 보조 = 보조자산해시(bundle);
  const record = { 도구: 'tools/최종확인.js', 결과, 시각: new Date().toISOString(), 메모: String(메모 || ''), ...(검수 ? { 검수 } : {}),
    ...(String(독립검수 || '').trim() ? { 독립검수: String(독립검수).trim() } : {}), ...(갈래들.length ? { 갈래: 갈래들 } : {}), 파일: files,
    보조자산: 보조 };
  fs.mkdirSync(path.dirname(recordFile(bundle)), { recursive: true });
  fs.writeFileSync(recordFile(bundle), JSON.stringify(record, null, 2) + '\n');
  // 이력: 최종확인.json은 마지막 판정으로 덮이므로 판정마다 한 줄을 따로 쌓는다(영상 지문은 빼고). 흠 장부가 이 줄을 센다.
  // 기록을 먼저 쓴다 — 기록 쓰기가 실패한 뒤 다시 쓸 때 이력이 두 줄이 되지 않게(11-15 Fable 검수 P3).
  // 판(영상 지문 앞 12자 — fingerprint()와 같은 셈)과 길(만드는 길)은 흠 장부가 첫 판 통과율과 길마다의 셈에 쓴다(설계 1단계, 앞 칸 뒤에 덧붙임).
  let 덧 = {};
  try {
    const 판 = crypto.createHash('sha256').update([...files].sort((a, b) => a.경로.localeCompare(b.경로)).map((f) => `${f.경로}:${f.바이트}:${f.sha256}`).join('\n')).digest('hex').slice(0, 12);
    덧 = { 판, 길: require('./검사이력.js').길of(bundle.dir, bundle.prep) };
  } catch { /* 덧칸은 없어도 된다 */ }
  fs.appendFileSync(historyFile(bundle), JSON.stringify({ 결과, 시각: record.시각, 갈래: 갈래들, 메모: record.메모, ...덧 }) + '\n');
  // 맡음은 여기서 풀지 않는다 — 기록이 아직 이 워크트리에만 있어, 올리기 전에 풀면 다른 회차가 같은 편을 또 맡는다(11-15 Fable 검수 P1).
  // 올린 뒤 finish()(명령 「놓기」)가 「판정 끝」 표시로 바꾼다.
  return record;
}

// ── 다시 볼 편 찾기 · 맡기(11-15 유호님 「예약으로 바꿔」) ──
// 왜: 최종 확인은 긴 세션 하나가 뒤에서 도는 감시 스크립트로 「완성」 편을 기다렸다. 11-14 17시 반쯤 그 세션이 다시 시작되며 감시가 꺼졌고,
//   그 뒤 19시간 동안 제작 회차가 고쳐 둔 여덟 편을 아무도 다시 보지 않아 11-15 칸 두 편이 막혔다. 이제 예약 작업(synk-sns-final-check)이
//   3시간마다 scan()으로 다시 볼 편을 찾고, 제작 회차는 needsFix()로 고칠 편을 찾는다. 회차가 겹쳐도 같은 편을 둘이 보지 않게 맡음 표시를 둔다.
const LIVE_DONE = new Set(['게시됨', '예약됨']);
// 한 편은 한 시간쯤이면 끝난다. 회차는 단계마다 같은 이름으로 다시 맡아 시각을 새로 찍는다. 죽은 회차의 편은 2시간 뒤 다음 회차가 잇는다(11-15 Fable 검수 P2).
const LOCK_HOURS = 2;
const FIX_LOOKBACK_DAYS = 3;

// 제작이 끝났다고 적은 편 — 준비.json 상태가 「완성」이나 「올릴 준비」로 시작한다
function done(prep) { return /^(완성|올릴 준비)/.test(String(prep?.상태 || '').trim()); }

// 올리기 전 검사가 지금 판 영상을 재서 고칠 것이 없나 — 아니면 그 까닭(글), 그렇다면 null(11-23 넘김 막기 · 설계 검토 GA1).
// 11-19 회의록은 검사이력에 올리기 전 검사 줄이 없는 채 최종 확인을 받았다(편집 단계 최종본 검사 걸림 뒤). 그래서 「검사」가 없으면 아직 안 잰 것이다.
// 「검사」.파일이 있으면 아직 걸 판의 영상마다 기록과 견준다(크기 → 수정 시각 → sha256, tools/예약큐.js checkOf와 같은 방향) — 기록에 없는 판 영상 · 바뀐 영상은
// 다시 잴 차례다. 이미 게시됨 · 예약됨인 판의 영상(올리기 전 검사가 다시 재지 않는다)과 「최종본」 · 돌림 판본만의 영상은 견주지 않는다. 파일 칸이 없는 옛 기록은 견주지 않는다
function 검사문제(bundle) {
  const rec = bundle.prep?.검사;
  if (!rec || typeof rec !== 'object') return '올리기 전 검사 기록이 없다 — node tools/올리기전검사.js <편 폴더>';
  if (String(rec.결과 || '') === '고칠 것') return `올리기 전 검사에 고칠 것이 남았다(${[].concat(rec.고칠것 || []).length}개) — 고치거나 일부러 둔 자리는 까닭을 적고 다시 검사`;
  const rows = Array.isArray(rec.파일) ? rec.파일.filter((f) => f && typeof f.경로 === 'string') : [];
  if (!rows.length) return null;
  const byRel = new Map(rows.map((f) => [f.경로, f]));
  const posted = new Set((resultRows(bundle) || []).filter((p) => LIVE_DONE.has(p.상태)).map((p) => p.계정));
  for (const plate of 원본판들(bundle)) { // LAB은 원본 판만(나라 판본 판은 판본 검수가 본다)
    if (!plate.video?.exists || !plate.video.path || posted.has(plate.account)) continue;
    const rel = 묶음.rel(bundle, plate.video.path);
    const row = byRel.get(rel);
    if (!row) return `올리기 전 검사 뒤 판 영상이 더해졌다(${path.basename(plate.video.path)}) — 다시 검사`;
    let st;
    try { st = fs.statSync(plate.video.path); } catch { continue; }
    const same = st.size === row.바이트 && (new Date(st.mtimeMs).toISOString() === row.수정 || Boolean(row.sha256 && sha256(plate.video.path) === String(row.sha256).toLowerCase()));
    if (!same) return `올리기 전 검사 뒤 영상이 바뀌었다(${path.basename(plate.video.path)}) — 다시 검사`;
  }
  return null;
}

// 최종 확인 대기열에 들 편 — 제작이 끝났다고 적었고 올리기 전 검사가 지금 영상을 재서 고칠 것이 없다
function ready(bundle) { return done(bundle.prep) && !검사문제(bundle); }

// 완성이라 적었는데 검사가 막는 편 — 대기열에도 미흡 고칠 편에도 안 떠 칸이 비지 않게 「검사 고칠 것」 차례로 낸다(설계 검토 GA5)
function notReady(bundle, extra = {}) {
  const why = done(bundle.prep) ? 검사문제(bundle) : null;
  return why ? { 차례: '검사 고칠 것', 까닭: why, ...extra } : { 차례: '제작 중', ...extra };
}

function resultRows(bundle) {
  try { return [].concat(묶음.readJson(path.join(bundle.dir, '게시', '게시결과.json')).판 || []).filter(Boolean); } catch { return null; }
}

// 판마다 이미 걸렸나 — 게시결과.json에 그 계정의 상태(기본 「게시됨」 · 「예약됨」)가 있으면 걸린 판이다
function allBooked(bundle, states = LIVE_DONE) {
  const rows = resultRows(bundle);
  if (!rows) return false;
  const done = new Set(rows.filter((p) => states.has(p.상태)).map((p) => p.계정));
  // LAB은 원본 판 계정만 본다 — 나라 판본 판이 뒤에 더해져도 원본이 「이미 나감」 · 「이미 걸림」에서 빠지지 않게
  const 판본 = 판본파일들(bundle);
  const accounts = [].concat(bundle.prep?.판 || []).filter((p) => p && 원본판인가(bundle, p, 판본)).map((p) => p.계정).filter(Boolean);
  return accounts.length > 0 && accounts.every((a) => done.has(a));
}

// 판이 쓰는 영상들과 보조 자산(표지 · 자료 · 게시글)의 지문 하나 — 맡음의 「판정 끝」 표시가 같은 판을 가리키는지 본다.
// 보조 자산도 넣는다(12-07 3차 P1): 영상은 그대로 두고 표지 · 자료 · 게시글만 바꾸거나 표지 배정을 맞바꾸면
// 옛 「판정 끝」과 지문이 달라져 scan()이 바로 「다시 볼 차례」로 올리고 take()도 맡게 둔다.
function fingerprint(bundle) {
  const rows = [...videos(bundle)].sort(([a], [b]) => a.localeCompare(b)).map(([rel, file]) => `${rel}:${fs.statSync(file).size}:${sha256(file)}`);
  const 보조 = 보조자산해시(bundle).map((x) => `보조:${x.종류}:${x.판 ?? ''}:${x.경로}:${x.바이트}:${x.sha256}`).sort();
  return crypto.createHash('sha256').update([...rows, ...보조].join('\n')).digest('hex');
}

// 통과 · 작은 흠인데 그 판정보다 먼저 걸린 「자동 등록 중지」 표식(미흡으로 작업실 예약을 거둘 때 생김) 때문에 예약큐가 등록하지 않는 편.
// 판정 뒤에 걸린 표식(통과한 편을 사람이 일부러 내린 것)은 건드리지 않는다. 이미 승인 대기 · 예약됨 · 게시됨인 판이 있으면 등록된 것이다.
// 11-15: 최종 확인 세션이 새벽에 작은 흠으로 판정한 오늘 칸 두 편이 이 표식에 걸려 등록되지 않을 뻔했다(Fable 검수 P1-2의 다른 얼굴).
const REGISTERED = new Set(['승인 대기', '예약됨', '게시됨']);
function registrationBlocked(bundle, r) {
  let m;
  try { m = 묶음.readJson(path.join(bundle.dir, '게시', '작업실_자동등록중지.json')); } catch { return false; }
  if (!m || !m.중지 || !(Date.parse(m.시각) < Date.parse(r.시각))) return false;
  // LAB은 원본 판 계정의 결과만 본다 — 나라 판본(vn 등) 예약이 원본의 등록 중지를 「열림」으로 가리지 않게(12-04 r3 GPT P1 #3)
  let rows = resultRows(bundle) || [];
  if (LAB인가(bundle.prep)) {
    const 판본 = 판본파일들(bundle);
    const 원본계정 = new Set([].concat(bundle.prep?.판 || []).filter((p) => p && 원본판인가(bundle, p, 판본)).map((p) => p.계정).filter(Boolean));
    rows = rows.filter((p) => 원본계정.has(p.계정));
  }
  return !rows.some((p) => REGISTERED.has(p.상태));
}

// 한 편의 차례: 관문 밖 · 이미 나감(모든 판 게시됨) · 이미 걸림(기록 없이 모든 판이 걸린 편 — 관문 앞에 나간 편) · 제작 중 ·
// 다시 볼 차례 · 고칠 차례(미흡 뒤 새 판 없음) · 등록 기다림(통과했는데 옛 중지 표식에 막힘) · 열림
function stage(bundle) {
  if (!required(bundle.prep, bundle.dir)) return { 차례: '관문 밖' };
  if (allBooked(bundle, new Set(['게시됨']))) return { 차례: '이미 나감' };
  const r = read(bundle);
  if (!r && allBooked(bundle)) return { 차례: '이미 걸림' };
  if (r) {
    const why = changed(bundle, r);
    if (!why) {
      if (!OPEN.has(r.결과)) return { 차례: '고칠 차례', 기록: r };
      if (registrationBlocked(bundle, r)) return { 차례: '등록 기다림', 까닭: '통과 · 작은 흠인데 앞서 미흡으로 거둘 때 걸린 자동 등록 중지 표식 때문에 예약큐가 등록하지 않는다 — 명시 등록', 기록: r };
      return { 차례: '열림', 기록: r };
    }
    return ready(bundle) ? { 차례: '다시 볼 차례', 까닭: why, 기록: r } : notReady(bundle, { 기록: r });
  }
  return ready(bundle) ? { 차례: '다시 볼 차례', 까닭: '최종 확인 기록이 없다' } : notReady(bundle);
}

// 볼 영상 — 판이 실제로 올리는 영상(화질을 낮춘 사본이 아닌 것)이 먼저다. 「최종본」만 옛 파일로 남은 편에서 옛 판을 보지 않게(11-15 Fable 검수 P3)
function mainVideo(bundle) {
  const plates = 원본판들(bundle).filter((p) => p.video?.exists && p.video.path);
  const full = plates.find((p) => !p.video.reduced);
  if (full) return full.video.path;
  const 최종본 = [].concat(bundle.prep?.최종본 || []).map((v) => (typeof v === 'string' && v.trim() ? 묶음.resolve(bundle, v) : null))
    .find((f) => f && 묶음.VIDEO.test(f) && fs.existsSync(f));
  return 최종본 || plates[0]?.video.path || null;
}

// 세 브랜드 편 폴더를 모두 보고 편마다 차례를 매긴다(슬롯 순). 읽지 못한 폴더는 「못 읽음」으로 낸다.
// 맡음에 같은 영상의 「판정 끝」이 있으면(다른 회차가 판정해 올렸는데 이 작업본이 아직 못 따라온 편) 「판정 끝」으로 본다.
// LAB은 폴더 날짜가 LAB_FOLDER_FROM 이후인 폴더만 읽는다 — 옛 LAB 폴더 수백 개를 읽지 않고, 깨진 옛 준비.json이 「못 읽음」으로 뜨지 않게
function scan(root) {
  const out = [];
  for (const name of fs.readdirSync(root).sort()) {
    if (![...BRANDS].some((b) => name.startsWith(`${b}_`))) continue;
    if (name.startsWith('LAB_') && !(폴더날짜(name) >= LAB_FOLDER_FROM)) continue;
    const dir = path.join(root, name);
    if (!fs.existsSync(path.join(dir, '게시', '준비.json'))) continue;
    let bundle;
    try { bundle = 묶음.load(dir); } catch (error) { out.push({ 편: name, 폴더: dir, 슬롯: '', 차례: '못 읽음', 까닭: error.message }); continue; }
    let s;
    try { s = stage(bundle); } catch (error) { s = { 차례: '못 읽음', 까닭: error.message }; }
    if (s.차례 === '관문 밖') continue;
    const l = readLock(bundle);
    if (s.차례 === '다시 볼 차례' && l?.끝남 && l.지문 === fingerprint(bundle)) s = { 차례: '판정 끝', 까닭: `${l.누가}가 「${l.끝남}」으로 판정해 올렸다(이 작업본은 아직 못 따라옴)` };
    let vids = [], 볼영상 = null;
    try { vids = [...videos(bundle).values()]; 볼영상 = mainVideo(bundle); } catch { /* 위 차례에 이미 까닭이 있다 */ }
    out.push({ 편: name, 폴더: dir, 브랜드: bundle.prep.브랜드, 슬롯: String(bundle.prep.슬롯 || ''), 상태: String(bundle.prep.상태 || ''), ...s,
      영상: vids, 볼영상, 맡음: lockOf(bundle) });
  }
  return out.sort((a, b) => String(a.슬롯).localeCompare(String(b.슬롯)) || a.편.localeCompare(b.편));
}

function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 제작 회차가 먼저 고칠 편 — 최종 확인이 「미흡」이고 그 뒤 새 판이 없는 편. 슬롯이 오늘보다 FIX_LOOKBACK_DAYS일 넘게 지난 편은 뺀다.
// 슬롯이 지난 편은 「지남」 — 고친 뒤 목표 칸으로 슬롯과 판 시각을 옮긴다(11-15 Fable 검수 P2: 저녁에 미흡이 난 오늘 칸 편이 다음 날 어느 목록에도 없었다)
function needsFix(root, brand, today) {
  const from = today ? addDays(today, -FIX_LOOKBACK_DAYS) : '';
  return scan(root).filter((x) => ['고칠 차례', '검사 고칠 것'].includes(x.차례) && (!brand || x.브랜드 === brand) && (!from || x.슬롯 >= from))
    .map((x) => ({ ...x, 지남: Boolean(today && x.슬롯 < today) }));
}

// 맡음 표시 — 저장소 밖 한 곳(회차 사본마다 따로가 아니라 이 PC에 하나)에 편마다 파일 하나.
//   진행 중: { 누가, 시각 } — LOCK_HOURS가 지나면 없는 것으로 본다.
//   판정 끝: { 누가, 시각, 끝남: 결과, 지문 } — 올린 뒤 finish()가 남긴다. 영상 지문이 같으면 나이와 상관없이 다시 맡지 않는다.
function lockDir() { return process.env.SYNK_FINAL_LOCK_DIR || path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'synk', '최종확인', '맡음'); }
function lockFile(bundle) { return path.join(lockDir(), `${bundle.name}.json`); }
function readLock(bundle) { try { return JSON.parse(fs.readFileSync(lockFile(bundle), 'utf8')); } catch { return null; } }
function lockOf(bundle, now = Date.now()) {
  const l = readLock(bundle);
  if (!l || l.끝남) return null;
  return now - Date.parse(l.시각) < LOCK_HOURS * 3600e3 ? l : null;
}

// 맡기 — 지금도 「다시 볼 차례」이고, 같은 영상의 판정 끝 표시가 없고, 다른 회차의 진행 중 표시가 없을 때만.
// 같은 회차가 자기 맡음이 살아 있을 때 다시 부르면 차례와 상관없이 시각만 새로 찍는다 — 판정을 쓴 뒤(차례가 「열림」 · 「고칠 차례」)에도
// 올리기 전까지 맡음을 잇는다(11-15 Fable 재검수 P1: 판정 뒤 다시 맡기가 「건너뛴다」로 나와 올리기를 건너뛸 뻔했다).
function take(bundle, 누가, now = Date.now()) {
  if (!String(누가 || '').trim()) throw new Error('맡기에는 --누가 "<회차 이름>"이 있어야 한다');
  const own = lockOf(bundle, now);
  if (own && own.누가 === 누가) {
    const mine = { 누가, 시각: new Date(now).toISOString() };
    fs.writeFileSync(lockFile(bundle), JSON.stringify(mine) + '\n');
    return { ok: true, 맡음: mine, 이음: true };
  }
  const s = stage(bundle);
  if (s.차례 !== '다시 볼 차례') return { ok: false, 까닭: `지금 차례가 「${s.차례}」다 — 다시 볼 편이 아니다` };
  const raw = readLock(bundle);
  if (raw?.끝남 && raw.지문 === fingerprint(bundle)) return { ok: false, 까닭: `${raw.누가}가 이 영상을 「${raw.끝남}」으로 판정했다 — 따라가기 뒤 다시 본다` };
  const l = lockOf(bundle, now);
  if (l) return { ok: false, 맡음: l, 까닭: `${l.누가}가 맡았다(${l.시각})` };
  fs.mkdirSync(lockDir(), { recursive: true });
  const mine = { 누가, 시각: new Date(now).toISOString() };
  // 낡은 맡음 · 옛 영상의 판정 끝 표시는 지우고, 새 파일을 만들 때만 성공한다 — 두 회차가 동시에 불러도 하나만 맡는다(11-15 Fable 검수 P2)
  if (raw) release(bundle);
  try { fs.writeFileSync(lockFile(bundle), JSON.stringify(mine) + '\n', { flag: 'wx' }); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const other = readLock(bundle);
    return { ok: false, 맡음: other, 까닭: `${other?.누가 || '다른 회차'}가 방금 맡았다` };
  }
  return { ok: true, 맡음: mine };
}

// 이 기록이 origin/master에 올라갔나 — 올린 뒤의 회차 작업본에서 부른다(push가 origin/master 참조를 옮긴다)
function originHas(bundle, r) {
  const rel = path.relative(bundle.repo, recordFile(bundle)).split(path.sep).join('/');
  const out = spawnSync('git', ['-C', bundle.repo, 'show', `origin/master:${rel}`], { encoding: 'utf8' });
  if (out.status !== 0) return false;
  try { const o = JSON.parse(out.stdout); return o.시각 === r.시각 && o.결과 === r.결과; } catch { return false; }
}

// 놓기 — 올린 뒤 부른다. 이 작업본의 기록이 지금 영상과 맞고 그 기록이 origin에 올라갔으면 「판정 끝」 표시로 바꾸고
// (다른 작업본이 따라오기 전에 또 맡지 않게), 아니면 맡음만 지운다 — 못 올린 판정에 표시가 남으면 그 편이 영영 다시 안 보인다(11-15 Fable 재검수 P1)
function finish(bundle, 누가 = '', { onOrigin = originHas } = {}) {
  const r = read(bundle);
  let done = false;
  try { done = Boolean(r && !changed(bundle, r)); } catch { done = false; }
  if (!done) { release(bundle); return { 끝남: null, 까닭: '지금 영상에 맞는 판정 기록이 없다' }; }
  if (!onOrigin(bundle, r)) { release(bundle); return { 끝남: null, 까닭: '판정 기록이 아직 origin에 없다(못 올림) — 맡음만 지웠다. 다음 회차가 다시 본다' }; }
  fs.mkdirSync(lockDir(), { recursive: true });
  const mark = { 누가: 누가 || readLock(bundle)?.누가 || '', 시각: new Date().toISOString(), 끝남: r.결과, 지문: fingerprint(bundle) };
  fs.writeFileSync(lockFile(bundle), JSON.stringify(mark) + '\n');
  return mark;
}
function release(bundle) { try { fs.rmSync(lockFile(bundle), { force: true }); } catch { /* 없으면 그만 */ } }

module.exports = { required, problem, changed, sha256, 보조자산해시, 자산상태, write, read, videos, recordFile, FINAL_FROM, LAB_FINAL_FROM, LAB_FOLDER_FROM, BRANDS, FILE, OPEN, KINDS, HISTORY, historyFile, 원본판들,
  ready, 검사문제, allBooked, isRotationPlate, registrationBlocked, 단일정규경로, 경로같음, repoRoot, fingerprint, stage, mainVideo, scan, needsFix, lockDir, readLock, lockOf, take, originHas, finish, release, LOCK_HOURS, FIX_LOOKBACK_DAYS };
