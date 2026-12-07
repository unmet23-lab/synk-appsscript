'use strict';
// ㉗ 소리 박자 관문(2026-12-07, Track D) — 처음 2주는 기록 전용이다.
// 왜: 컷은 빠른데 소리가 4초 넘게 한 결로 늘어지거나, 효과음 큐가 그림과 어긋나거나, 오마주 원본보다 효과음이 확 적은 편이
//   숫자 관문(음량 ④ · 빈자리 ⑰ · 바탕 잡음 ㉔)을 모두 통과했다. 그래서 편마다 미디어 지문(tools/미디어지문.js, 스키마 v1)을 한 번 재어
//   소리와 박자를 남긴다.
// 3자 검수(클로드 · 카본 · 아스트라)에서 정한 원칙을 코드로 지킨다.
//   1. 기록 전용(모드 「기록전용」): 07시 · 15시 매일 게시를 절대 막지 않는다. 어떤 경우에도 고칠 것(FIX)을 내지 않고,
//      관측은 등급 「기록」으로만 낸다(올리기 전 검사의 결과 · 고칠것 · 확인할것 · 검사이력에 섞이지 않는다).
//   2. 의도된 연출 존중: 준비.json 「소리박자판단」(또는 「판단」.소리박자)에 의도적정적 · 음악전용 · 선행효과음 같은 사유가 있으면 정상 연출로 본다.
//   3. 절대값 단독 판정 금지: 오마주.json 「소리악보」가 있으면 원본과의 거리를 함께 보고, sfx_큐.json이 있으면 의도 큐 대비 중앙 오차를
//      기준으로 본다(큐가 없을 때만 컷 인근 소리 비율을 참고치로 적는다).
//   4. 문턱 보정기(문턱보정): 승인 편 · 지적 편 · 음성 대조군으로 정확도와 오탐율을 재고, 정확도 0.80 이상 · 오탐율 0.15 이하 ·
//      대조군 오탐 0일 때만 「승격가능」을 낸다. 승격은 사람이 이 파일의 모드를 바꿀 때만 일어난다.
// 캐시: <편>/게시/미디어지문.json — 영상 SHA-256을 열쇠로 지문을 남겨, 같은 파일은 다시 재지 않는다(파일당 미디어지문 최대 1회).
// 끄기: 올리기전검사 --소리박자건너뛰기 · 환경 변수 SYNK_소리박자=끔. node --test 안에서는 분석기를 주입하지 않으면 바깥을 부르지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const 모드 = '기록전용';
const 기록시작 = '2026-12-07';
const 기록끝 = '2026-12-21'; // 2주 — 이 날짜가 지나도 자동으로 승격하지 않는다(문턱보정 결과를 보고 사람이 모드를 바꾼다)
const 기록 = '기록';
const LOOK = '확인할 것';
const CACHE_NAME = '미디어지문.json';
const CACHE_VERSION = 1;
const 의도갈래 = Object.freeze(['의도적정적', '음악전용', '선행효과음']);
const 기본문턱 = Object.freeze({ 단조초: 4.0, 큐오차ms: 120, 원본밀도: 6, 밀도비: 0.5 });
const 승격기준 = Object.freeze({ 정확도: 0.80, 오탐율: 0.15, 대조군오탐: 0 });

const 수 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// 모드가 무엇이든 고칠 것은 내지 않는다 — 기록 전용이면 「기록」, 승격 뒤에도 「확인할 것」까지만
function 등급(mode = 모드) { return mode === '기록전용' ? 기록 : LOOK; }

// ── 미디어지문 불러오기(Track A가 동시에 만든다 — 없으면 분석하지 않고 기록만 남긴다) ──
function 기본분석기() {
  let mod;
  try { mod = require('../미디어지문.js'); } catch (e) { return { error: `tools/미디어지문.js를 못 불렀다(${String(e.message).split('\n')[0].slice(0, 120)})` }; }
  // 공식 export 「지문뽑기」만 쓴다 — 이름을 추측하면 엉뚱한 함수(큐대조하기 등)를 분석기로 부를 수 있다(12-07 교차 검수)
  const fn = mod && mod.지문뽑기;
  return typeof fn === 'function' ? { fn } : { error: 'tools/미디어지문.js에 지문뽑기가 없다' };
}

function sha256File(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(1 << 20);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

// ── 편의 맥락: 의도 사유 · 오마주 소리악보 · sfx 큐 ──
function 사유of(prep) {
  const raw = prep?.소리박자판단 ?? prep?.판단?.소리박자;
  if (raw === undefined || raw === null) return null;
  const 글 = typeof raw === 'string' ? raw : typeof raw === 'object' ? [raw.갈래, raw.까닭, raw.사유].filter((x) => typeof x === 'string').join(' ') : String(raw);
  if (!글.trim()) return null;
  const 갈래 = 의도갈래.filter((g) => 글.replace(/\s+/g, '').includes(g));
  return { 글: 글.trim(), 갈래 };
}

// UTF-8 BOM과 ```json … ``` 코드펜스로 감싼 파일도 읽는다(손으로 저장한 sfx_큐.json · 오마주.json)
function JSON글풀기(글) {
  let t = String(글).replace(/^\uFEFF/, '').trim();
  const m = t.match(/^```[A-Za-z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/);
  if (m) t = m[1].trim();
  return JSON.parse(t);
}
function readJson(file) { try { return JSON글풀기(fs.readFileSync(file, 'utf8')); } catch { return null; } }

// 캐시에 남길 영상 경로 — 편 폴더 밖(.. 로 나가거나 다른 드라이브의 절대 경로)이면 개인 경로가 공개 저장소에 남지 않게 파일 이름만
function 캐시경로(dir, file) {
  const rel = path.relative(dir, file).split(path.sep).join('/');
  if (!rel || path.isAbsolute(rel) || /^[A-Za-z]:\//.test(rel) || rel.startsWith('/') || rel === '..' || rel.startsWith('../')) return path.basename(file);
  return rel;
}
// 오류 글에서 개인 경로(C:\Users\… · /home/… 같은 절대 경로)를 벗겨 파일 이름만 남긴다 — 검사.json 항목은 공개 저장소에 남는다(12-07 R2 P1)
// 알려진(편 폴더 · 영상 · 큐 파일)은 공백이 든 경로여도 통째로 먼저 바꾸고, 남은 절대 경로는 무늬로 지운다
const 경로끝 = String.raw`[^\s'"` + '`' + String.raw`()<>|,;]`;
const WIN경로 = new RegExp(String.raw`(?:\\\\\?\\)?[A-Za-z]:[\\/]` + 경로끝 + '*', 'g');
const POSIX경로 = new RegExp(String.raw`(^|[\s'"(=:,])((?:~|)\/(?:` + 경로끝.replace(']', '/]') + String.raw`+\/)+` + 경로끝 + '*)', 'g');
const 끝이름 = (p) => String(p).split(/[\\/]+/).filter(Boolean).pop() || '…';
function 경로가림(msg, 알려진 = []) {
  let s = String(msg ?? '');
  const 후보 = [...new Set([].concat(알려진 || []).filter((x) => typeof x === 'string' && x.length > 2)
    .flatMap((x) => [x, x.replace(/\\/g, '/'), x.replace(/\//g, '\\')]))].sort((a, b) => b.length - a.length);
  for (const p of 후보) s = s.split(p).join(끝이름(p));
  s = s.replace(WIN경로, (m) => 끝이름(m));
  s = s.replace(POSIX경로, (_, a, m) => `${a}${끝이름(m)}`);
  return s;
}
function 바이트of(file, 지문) {
  try { return fs.statSync(file).size; } catch { return 수(지문?.파일?.바이트); }
}
function 큐해시of(큐파일) {
  if (!큐파일) return null;
  try { return crypto.createHash('sha256').update(fs.readFileSync(큐파일)).digest('hex'); } catch { return null; }
}

function 소리악보of(dir) {
  const h = readJson(path.join(dir, '오마주.json'));
  const s = h && h.소리악보;
  if (!s || typeof s !== 'object') return null;
  const 밀도 = 수(s.분당밀도) ?? 수(s.효과음?.분당밀도);
  return { 분당밀도: 밀도, 원본: s };
}

function 큐파일of(dir) {
  for (const rel of ['sfx_큐.json', path.join('소리', 'sfx_큐.json'), path.join('게시', 'sfx_큐.json')]) {
    const f = path.join(dir, rel);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

// sfx_큐.json — 배열이거나 { events | 큐 | cues: [...] } · 칸 이름은 atSec · 시각 · 초 · t · time(초) 또는 ms · 시각ms(밀리초).
// 미디어지문 큐대조와 같이 바탕 층(layer 「바탕」)은 의도 큐에서 뺀다
function 큐시각들(data) {
  const xs = Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : Array.isArray(data?.큐) ? data.큐 : Array.isArray(data?.cues) ? data.cues : [];
  return xs.map((c) => {
    if (typeof c === 'number') return c;
    if (!c || typeof c !== 'object' || c.layer === '바탕') return null;
    if (수(Number(c.atSec)) !== null && c.atSec !== null && c.atSec !== '') return Number(c.atSec);
    const ms = 수(c.ms) ?? 수(c.시각ms);
    if (ms !== null) return ms / 1000;
    return 수(c.시각) ?? 수(c.초) ?? 수(c.t) ?? 수(c.time) ?? 수(c.시작);
  }).filter((v) => v !== null).sort((a, b) => a - b);
}

function 중앙값(xs) {
  const v = xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// 지문에 큐 대조가 없을 때 — 큐마다 가장 가까운 효과음 사건과의 거리(ms) 중앙값
function 큐오차계산(큐, 사건) {
  const 시각 = [].concat(사건 || []).map((e) => (typeof e === 'number' ? e : 수(e?.시작초) ?? 수(e?.시각) ?? 수(e?.시작) ?? 수(e?.t))).filter((v) => v !== null);
  if (!큐.length || !시각.length) return null;
  return Math.round(중앙값(큐.map((q) => Math.min(...시각.map((t) => Math.abs(t - q)))).map((s) => s * 1000)));
}

// ── 관측(순수 함수): 지문 + 맥락 → 관측 목록 ──
// 맥락: { 사유, 소리악보, 큐(초 배열|null), 큐해시(sfx_큐.json SHA-256|null), 문턱, mode }
// 맥락.큐해시가 있으면 지문.큐대조는 같은 큐 파일로 잰 것(큐대조.큐해시 일치)일 때만 쓰고, 아니면 지금 큐와 효과음 사건으로 다시 잰다
function 관측(지문, 맥락 = {}) {
  const 문턱 = { ...기본문턱, ...(맥락.문턱 || {}) };
  const level = 등급(맥락.mode);
  const 사유 = 맥락.사유 || null;
  const 갈래 = new Set(사유?.갈래 || []);
  const 존중 = (항목갈래) => Boolean(사유) && (!사유.갈래.length || 항목갈래.some((g) => 갈래.has(g)));
  const out = [];
  const 참고 = {};
  const 파일 = 지문?.파일 || {};
  const 음향 = 지문?.음향 || {};
  const 효과음 = 지문?.효과음 || {};
  if (!지문 || 파일.오디오있음 === false || 효과음.분석가능 === false) {
    // 분석기가 남긴 까닭에는 개인 절대 경로(C:\Users\…)가 섞일 수 있다 — 검사.json · 미디어지문.json에 남지 않게 가린다(12-07 3차 P1)
    const 효과음까닭 = typeof 효과음.까닭 === 'string' && 효과음.까닭 ? 경로가림(효과음.까닭, 맥락.알려진경로 || []) : '';
    return { 관측: [], 참고: { 분석불가: true, 까닭: !지문 ? '지문 없음' : 파일.오디오있음 === false ? '오디오 줄기 없음' : 효과음까닭 || '효과음 분석 불가' } };
  }
  // 1. 단조 구간
  const 단조 = 수(음향.최장단조구간초);
  if (단조 !== null && 단조 >= 문턱.단조초) {
    const 의도 = 존중(['의도적정적', '음악전용']);
    out.push({ code: 'sound-rhythm-monotone', level, 의도, 값: 단조, 문턱: 문턱.단조초,
      message: `소리가 ${단조.toFixed(1)}초 동안 한 결로 이어진다(문턱 ${문턱.단조초}초)${의도 ? ` · 「소리박자판단」: ${사유.글}` : ''}` });
  }
  // 2. 의도 큐 대비 중앙 오차 — 큐가 있을 때만 판정에 쓴다
  const 큐 = Array.isArray(맥락.큐) ? 맥락.큐 : null;
  if (큐 && 큐.length) {
    const 대조유효 = 맥락.큐해시 ? Boolean(지문.큐대조) && 지문.큐대조.큐해시 === 맥락.큐해시 : true;
    const 대조 = 대조유효 ? 지문.큐대조 || {} : {};
    // 효과음 사건이 있으면 늘 전체 의도 큐에 대한 중앙 오차를 직접 잰다 — 미디어지문 큐대조의 중앙오차ms는 허용 안에 든 큐(맞음)만의
    // 중앙이라 일부만 맞아도 전체 어긋남을 가렸다(12-07 R2 P2). 사건 없이 큐대조만 있을 때만 그 값으로 물러선다
    const 사건있음 = Array.isArray(효과음.사건) && 효과음.사건.length > 0;
    const 대상 = 수(대조.대상수) ?? 수(대조.대상큐수);
    const 오차 = 사건있음 ? 큐오차계산(큐, 효과음.사건)
      : 대상 > 0 && 수(대조.중앙오차ms) !== null ? 대조.중앙오차ms : 큐오차계산(큐, 효과음.사건);
    참고.큐중앙오차ms = 오차;
    if (오차 !== null && 오차 > 문턱.큐오차ms) {
      const 의도 = 존중(['선행효과음']);
      out.push({ code: 'sound-rhythm-cue-drift', level, 의도, 값: 오차, 문턱: 문턱.큐오차ms,
        message: `효과음이 의도 큐에서 중앙 ${오차}ms 어긋난다(문턱 ${문턱.큐오차ms}ms)${의도 ? ` · 「소리박자판단」: ${사유.글}` : ''}` });
    }
  } else if (수(효과음.컷인근소리비율) !== null) {
    참고.컷인근소리비율 = 효과음.컷인근소리비율; // 큐가 없을 때만 참고치(판정에 쓰지 않는다)
  }
  // 3. 오마주 원본과의 효과음 밀도 격차
  const 원본밀도 = 수(맥락.소리악보?.분당밀도);
  const 우리밀도 = 수(효과음.분당밀도);
  if (원본밀도 !== null && 우리밀도 !== null) {
    참고.밀도격차 = Math.round((원본밀도 - 우리밀도) * 10) / 10;
    if (원본밀도 >= 문턱.원본밀도 && 우리밀도 < 원본밀도 * 문턱.밀도비) {
      const 의도 = 존중(['음악전용', '의도적정적']);
      out.push({ code: 'sound-rhythm-homage-gap', level, 의도, 값: 우리밀도, 문턱: 원본밀도 * 문턱.밀도비,
        message: `오마주 원본은 효과음이 분당 ${원본밀도}개인데 우리 편은 ${우리밀도}개다(절반 미만)${의도 ? ` · 「소리박자판단」: ${사유.글}` : ''}` });
    }
  }
  return { 관측: out, 참고 };
}

// 관측 중 의도 사유로 존중되지 않은 것이 있나 — 문턱 보정의 「걸림」 예측
const 걸림인가 = (관측목록) => 관측목록.some((o) => !o.의도);

// ── 캐시 ──
function 캐시읽기(dir) {
  const c = readJson(path.join(dir, '게시', CACHE_NAME));
  return c && c.판 === CACHE_VERSION && c.항목 && typeof c.항목 === 'object' ? c : { 판: CACHE_VERSION, 항목: {} };
}
function 캐시쓰기(dir, cache) {
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  fs.writeFileSync(path.join(dir, '게시', CACHE_NAME), JSON.stringify(cache, null, 2) + '\n');
}

// ── 올리기 전 검사가 부르는 곳 ──
// opts: { save, skipSoundRhythm, 분석(file, opts) → 지문 v1 (주입), sha(file) (주입), now }
async function soundRhythmFindings(bundle, videoFiles, opts = {}) {
  // 기록 전용 관문이다 — 어떤 예기치 않은 오류도 밖으로 던지지 않고 기록 한 줄로 바꾼다
  try { return await 소리박자찾기(bundle, videoFiles, opts); } catch (e) {
    let 알려진 = [];
    try { 알려진 = [bundle && bundle.dir, ...[].concat(videoFiles || [])]; } catch { 알려진 = []; }
    return [{ level: 등급(), code: 'sound-rhythm-failed', where: '소리 박자', message: `소리 박자 관문이 멈췄다(${경로가림(String(e && e.message || e).split('\n')[0], 알려진).slice(0, 160)}) — 게시는 막지 않는다` }];
  }
}

async function 소리박자찾기(bundle, videoFiles, opts = {}) {
  const { save = true, skipSoundRhythm = false, 분석 = null, sha = sha256File, now = () => new Date().toISOString() } = opts;
  if (skipSoundRhythm === true || process.env.SYNK_소리박자 === '끔') return [];
  if (process.env.NODE_TEST_CONTEXT && typeof 분석 !== 'function') return [];
  const dir = bundle?.dir;
  if (!dir) return [];
  const files = [...new Set(videoFiles || [])].filter((f) => f && fs.existsSync(f));
  if (!files.length) return [];
  const level = 등급();
  const 맥락 = { 사유: 사유of(bundle.prep), 소리악보: 소리악보of(dir), 큐: null, 큐해시: null, mode: 모드 };
  const 큐파일 = 큐파일of(dir);
  맥락.알려진경로 = [dir, 큐파일].filter(Boolean);
  // 큐 파일은 한 번만 읽어 해시와 큐 시각을 같은 바이트에서 뽑는다 — 두 번 읽는 사이에 바뀌면 해시와 큐가 어긋났다(12-07 R2 P2)
  let 큐해시 = null;
  if (큐파일) {
    let buf = null;
    try { buf = fs.readFileSync(큐파일); } catch { buf = null; }
    if (buf) {
      큐해시 = crypto.createHash('sha256').update(buf).digest('hex');
      let data = null;
      try { data = JSON글풀기(buf.toString('utf8')); } catch { data = null; }
      맥락.큐 = 큐시각들(data);
      맥락.큐해시 = 큐해시;
    }
  }
  let fn = 분석;
  let 분석오류 = null;
  if (typeof fn !== 'function') { const b = 기본분석기(); fn = b.fn || null; 분석오류 = b.error || null; }
  const cache = 캐시읽기(dir);
  let 바뀜 = false;
  const findings = [];
  for (const file of files) {
    const 이름 = path.basename(file);
    const where = `소리 박자 ${이름}`;
    let key;
    try { key = sha(file); } catch (e) { findings.push({ level, code: 'sound-rhythm-failed', where, message: `파일을 못 읽었다(${(e && e.code) || '읽기 실패'})` }); continue; }
    let row = cache.항목[key];
    if (!row || !row.지문) {
      if (!fn) { findings.push({ level, code: 'sound-rhythm-failed', where, message: `미디어 지문을 못 쟀다 — ${경로가림(분석오류, [dir, file])}` }); continue; }
      let 지문;
      try { 지문 = await fn(file, { ...(큐파일 ? { 큐: 큐파일 } : {}), 큐파일, sha256: key }); } catch (e) {
        findings.push({ level, code: 'sound-rhythm-failed', where, message: `미디어 지문을 못 쟀다(${경로가림(String(e && e.message || e).split('\n')[0], [dir, file, 큐파일]).slice(0, 160)}) — 게시는 막지 않는다` });
        continue;
      }
      if (!지문 || typeof 지문 !== 'object') { findings.push({ level, code: 'sound-rhythm-failed', where, message: '미디어 지문이 비어 있다 — 게시는 막지 않는다' }); continue; }
      if (지문.큐대조 && typeof 지문.큐대조 === 'object') 지문.큐대조.큐해시 = 큐해시;
      row = { 경로: 캐시경로(dir, file), 바이트: 바이트of(file, 지문), 시각: now(), 큐해시, 지문 };
      cache.항목[key] = row;
      바뀜 = true;
    }
    // 캐시에 남기는 지문의 효과음.까닭도 복사본에서 경로를 가린다 — 옛 캐시에 이미 남은 경로도 이번에 지운다(12-07 3차 P1)
    const 효과음 = row.지문 && typeof row.지문 === 'object' ? row.지문.효과음 : null;
    if (효과음 && typeof 효과음 === 'object' && typeof 효과음.까닭 === 'string') {
      const 가린 = 경로가림(효과음.까닭, [dir, file, 큐파일]);
      if (가린 !== 효과음.까닭) { row = { ...row, 지문: { ...row.지문, 효과음: { ...효과음, 까닭: 가린 } } }; cache.항목[key] = row; 바뀜 = true; }
    }
    const r = 관측(row.지문, { ...맥락, 알려진경로: [dir, file, 큐파일].filter(Boolean) });
    const 판정 = { 모드, 관측: r.관측.map(({ code, 값, 문턱, 의도 }) => ({ code, 값, 문턱, 의도 })), 참고: r.참고 };
    if (JSON.stringify(row.관문) !== JSON.stringify(판정)) { row.관문 = 판정; 바뀜 = true; }
    if (r.참고.분석불가) findings.push({ level, code: 'sound-rhythm-unmeasured', where, message: `소리 박자를 재지 못했다(${r.참고.까닭}) — 기록만 남긴다` });
    for (const o of r.관측) findings.push({ level: o.level, code: o.code, where, message: `${o.message} — 2주 기록 전용(${기록끝}까지), 게시는 막지 않는다` });
  }
  if (save && 바뀜) {
    cache.도구 = 'tools/lib/소리박자관문.js';
    cache.모드 = 모드;
    cache.갱신 = now();
    try { 캐시쓰기(dir, cache); } catch { /* 기록이 실패해도 게시는 막지 않는다 */ }
  }
  // 어떤 길로도 고칠 것은 나가지 않는다(마지막 안전장치)
  return findings.map((f) => (f.level === '고칠 것' ? { ...f, level } : f));
}

// ── 문턱 보정기 ──
// 표본: { 라벨: '승인' | '지적', 갈래?: '의도적정적' | '음악전용' | '선행효과음', 지문, 소리악보?, 큐?, 사유? , 예측?: boolean }
//   갈래가 있으면 음성 대조군(정상)이다. 대조군은 사유 존중 없이 문턱만으로 잰다 — 문턱이 의도된 연출을 결함으로 오인하는지 보려는 것이다.
//   표본.사유가 있으면(승인 · 지적 편에 실제로 적힌 「소리박자판단」) 실제 관문처럼 존중한다.
function 문턱보정(표본목록, 문턱 = {}) {
  let TP = 0, FN = 0, FP = 0, TN = 0, 대조군 = 0, 대조군오탐 = 0;
  const 항목 = [];
  for (const s of [].concat(표본목록 || [])) {
    if (!s) continue;
    const 대조 = 의도갈래.includes(s.갈래);
    const 정답걸림 = !대조 && s.라벨 === '지적';
    if (!대조 && s.라벨 !== '승인' && s.라벨 !== '지적') continue;
    let 예측;
    if (typeof s.예측 === 'boolean') 예측 = s.예측;
    else {
      const 사유 = 대조 ? null : typeof s.사유 === 'string' ? 사유of({ 소리박자판단: s.사유 }) : null;
      예측 = 걸림인가(관측(s.지문, { 사유, 소리악보: s.소리악보 || null, 큐: s.큐 || null, 문턱 }).관측);
    }
    if (정답걸림) { if (예측) TP += 1; else FN += 1; } else { if (예측) FP += 1; else TN += 1; }
    if (대조) { 대조군 += 1; if (예측) 대조군오탐 += 1; }
    항목.push({ 이름: s.이름 || s.편 || null, 라벨: 대조 ? '대조군' : s.라벨, 갈래: s.갈래 || null, 예측 });
  }
  const N = TP + FN + FP + TN;
  const 비 = (a, b) => (b ? Math.round((a / b) * 1000) / 1000 : null);
  const 정확도 = 비(TP + TN, N);
  const 오탐율 = 비(FP, FP + TN);
  // 정상 표본(FP + TN)이 하나도 없으면 오탐율을 모른다 — 지적 1건만으로 승격되지 않게 한다(12-07 R2 P2)
  const 승격가능 = 정확도 !== null && 정확도 >= 승격기준.정확도 && 오탐율 !== null && 오탐율 <= 승격기준.오탐율 && 대조군오탐 === 0;
  return { 문턱: { ...기본문턱, ...문턱 }, 표본수: N, TP, FN, FP, TN, TPR: 비(TP, TP + FN), FPR: 오탐율, 오탐율, 정확도, 대조군, 대조군오탐, 승격가능, 승격기준, 항목 };
}

module.exports = { soundRhythmFindings, 관측, 경로가림, readJson, 캐시경로, 큐해시of, 문턱보정, 사유of, 소리악보of, 큐파일of, 큐시각들, 큐오차계산, 캐시읽기, 걸림인가, 등급, 기본분석기, sha256File,
  모드, 기록시작, 기록끝, 기본문턱, 승격기준, 의도갈래, CACHE_NAME, CACHE_VERSION };
