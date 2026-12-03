'use strict';

// ⑲ 배경음 층(11-08 유호님 「백그라운드 뮤직은 뭘 사용한거야? 중간중간 좀 빠져있는데 의도한거야?」 → 「다음 편부터 고쳐」) —
// 섞인 소리의 음량 · 무음(④ · ⑰)은 다 통과해도 음악만 1~3초씩 빠진다. LAB 춥다차갑다(11-08 21:00)는 찬바람에 일부러 낮춘 음악이
// 0.5초 돌아오자마자 곡(보유곡 밝은_052) 안의 빈 마디에 다시 꺼져 3.5초가 비었고, 음악 바닥이 전체보다 13dB 작았다.
// tools/음악층.js가 편의 Remotion 사본에서 음악 말고 모든 소리를 무음으로 바꿔 음악만 렌더해 게시/음악층.json에 잰 값을 남기고,
// 이 판정을 올리기 전 검사가 쓴다. 측정 · 판정을 한곳에 둔다(시험은 tests/음악층.test.js).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { FIX, LOOK } = require('./게시글규칙.js');
const 예외 = require('./예외판단.js');   // 「음악꺼짐판단」과 통합 칸 「판단.음악꺼짐」(12-04)

const 소리입력파일 = /\.(wav|mp3|m4a|aac|ogg|mp4|m4v|mov|webm)$/i;
const 코드입력파일 = /\.(ts|tsx|js|jsx|mjs|cjs|json)$/i;
const 건너뛸폴더 = new Set(['node_modules', 'out', '.git']);

const 칸 = 0.25; // 초
// 꺼짐 = 가운데보다 꺼짐dB 넘게 낮은 칸이 꺼짐초 넘게 이어지고(이음초 안으로 돌아온 것은 이어서) 그 안에 깊은dB 넘게 꺼진 칸이 있는 자리.
// 10dB만 보면 춥다차갑다 13초 곡 빈 마디(7~13dB) · 17초 끝 얼음 · 잘하고있어 6~8초가 빠졌다 — 유호님이 들은 자리를 다 잡는 값(11-08 실측)
const 기준 = Object.freeze({ 꺼짐dB: 6, 깊은dB: 10, 꺼짐초: 0.75, 이음초: 0.75, 처음빼기: 0.5, 끝빼기: 0.75, 낮음dB: 6, 낮음초: 1.5, 바닥dB: 12 });
const LAYER_FROM = '20261109'; // 이 날부터 만든 편(폴더 이름 끝 날짜)은 음악층.json이 있어야 한다 — 유호님 「다음 편부터」

const 가운데 = (xs) => { const s = xs.filter((v) => v > -60).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : -99; };

// 0.25초 칸 dB 줄 → 음악 가운데보다 꺼짐dB 넘게 낮은 칸이 이어진 자리. 이음초 안으로 잠깐 돌아왔다 다시 꺼지면 한 자리로 잇는다
// (춥다차갑다 10.5~12.4초 낮춤 → 12.5초 0.5초 돌아옴 → 13~13.75초 곡 안 빈 마디: 들으면 한 번에 3.5초 빈다).
// 곡의 조용한 마디처럼 얕게만 낮은 자리는 빼려고, 그 안에 깊은dB 넘게 꺼진 칸이 있어야 꺼짐으로 친다. 깊이는 dB(소리가 아예 없으면 99)
function 꺼짐찾기(bins, o = {}) {
  const k = { ...기준, ...o };
  const 중 = o.가운데 ?? 가운데(bins);
  const 길이 = bins.length * 칸;
  const 낮은 = bins.map((v, i) => i * 칸 >= k.처음빼기 && (i + 1) * 칸 <= 길이 - k.끝빼기 && v < 중 - k.꺼짐dB);
  const 자리 = [];
  낮은.forEach((on, i) => {
    if (!on) return;
    const 앞 = 자리[자리.length - 1];
    if (앞 && (i - 앞.끝) * 칸 <= k.이음초) { 앞.끝 = i + 1; 앞.최저 = Math.min(앞.최저, bins[i]); }
    else 자리.push({ 시작: i, 끝: i + 1, 최저: bins[i] });
  });
  return 자리.filter((z) => (z.끝 - z.시작) * 칸 >= k.꺼짐초 && z.최저 < 중 - k.깊은dB)
    .map((z) => ({ 시작: z.시작 * 칸, 끝: z.끝 * 칸, 깊이: Math.min(99, Math.round(중 - z.최저)) }));
}

// 1초 이동 평균(에너지)이 가운데보다 낮음dB 넘게 낮은 채 낮음초 넘게 이어진 자리 — 꺼짐까지는 아니어도 음악이 얇아져 「빠진 듯」 들린다
function 낮음찾기(bins, o = {}) {
  const k = { ...기준, ...o };
  const 중 = o.가운데 ?? 가운데(bins);
  const w = Math.round(1 / 칸);
  const 평균 = bins.map((_, i) => {
    const a = bins.slice(Math.max(0, i - Math.floor(w / 2)), Math.min(bins.length, i + Math.ceil(w / 2)));
    return 10 * Math.log10(a.reduce((s, v) => s + 10 ** (v / 10), 0) / a.length);
  });
  const 길이 = bins.length * 칸;
  const 자리 = [];
  평균.forEach((v, i) => {
    const t = i * 칸;
    if (t < k.처음빼기 || t + 칸 > 길이 - k.끝빼기 || v >= 중 - k.낮음dB) return;
    const 앞 = 자리[자리.length - 1];
    if (앞 && 앞.끝 === i) 앞.끝 = i + 1; else 자리.push({ 시작: i, 끝: i + 1 });
  });
  return 자리.filter((z) => (z.끝 - z.시작) * 칸 >= k.낮음초).map((z) => ({ 시작: z.시작 * 칸, 끝: z.끝 * 칸 }));
}

// 음악만 칸 · 전체 칸 → 음악층.json에 남길 값
function 재기(음악칸, 전체칸) {
  const 음악가운데 = 가운데(음악칸), 전체가운데 = 가운데(전체칸);
  return {
    길이: 음악칸.length * 칸,
    음악가운데: Math.round(음악가운데 * 10) / 10,
    전체가운데: Math.round(전체가운데 * 10) / 10,
    꺼짐: 꺼짐찾기(음악칸, { 가운데: 음악가운데 }),
    낮음: 낮음찾기(음악칸, { 가운데: 음악가운데 }),
    바닥차: Math.round((전체가운데 - 음악가운데) * 10) / 10,
  };
}

// 이 편이 음악층 대상인가 — Remotion 프로젝트에 음악 파일(bgm.*)이 하나
function 음악파일(편폴더) {
  const pub = path.join(편폴더, 'remotion', 'public');
  if (!fs.existsSync(pub)) return null;
  const 찾은 = [];
  const 돌기 = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) 돌기(p); else if (/^bgm\.(wav|mp3|m4a)$/i.test(e.name)) 찾은.push(p); } };
  try { 돌기(pub); } catch { return null; }
  return 찾은.length === 1 ? 찾은[0] : null;
}

function 이진해시(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(256 * 1024);
  try {
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      h.update(buf.subarray(0, n));
    }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

// Remotion 소리에 영향을 주는 입력(장면 코드 src/ + 소리·영상 자산 public/)의 SHA-256 지문.
// 음량 마감이나 그림 교체처럼 소리가 그대로인 재렌더에서 music-layer-stale 헛바퀴를 막는다(2026-12-01).
function 소리입력지문(편폴더) {
  const rem = path.join(편폴더, 'remotion');
  if (!fs.existsSync(rem)) return null;
  const 항목 = [];
  const 모으기 = (뿌리, 꼴, 글인가) => {
    if (!fs.existsSync(뿌리)) return;
    const 걷기 = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (건너뛸폴더.has(e.name)) continue;
        const p = path.join(dir, e.name);
        if (e.isSymbolicLink()) {
          if (!꼴.test(e.name) || !fs.statSync(p).isFile()) continue;
        } else if (e.isDirectory()) {
          걷기(p);
          continue;
        } else if (!e.isFile() || !꼴.test(e.name)) continue;
        const 상대 = path.relative(rem, p).split(path.sep).join('/');
        const 해시 = 글인가
          ? crypto.createHash('sha256').update(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).digest('hex')
          : 이진해시(p);
        항목.push([상대, 해시]);
      }
    };
    걷기(뿌리);
  };
  try {
    모으기(path.join(rem, 'src'), 코드입력파일, true);
    모으기(path.join(rem, 'public'), 소리입력파일, false);
  } catch { return null; }
  if (!항목.length) return null;
  항목.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const 합 = crypto.createHash('sha256');
  합.update('synk-music-input-v1\n');
  for (const [상대, 해시] of 항목) 합.update(`${상대}\0${해시}\n`);
  return 합.digest('hex');
}

const 초글 = (z) => `${z.시작.toFixed(2)}~${z.끝.toFixed(2)}초`;

// 음악층.json 읽기 — 없거나 깨졌으면 null
function 음악층읽기(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// 잰 기록이 지금 소리 · 영상과 맞나 → 낡았으면 { message }, 맞으면 null(지문이 있으면 지문으로, 없으면 영상 수정 시각으로)
function 낡음(r, bundle, videoFiles) {
  const 기록지문 = typeof r.입력지문 === 'string' ? r.입력지문.trim() : '';
  if (기록지문) {
    const 지금지문 = 소리입력지문(bundle.dir);
    if (!지금지문 || 지금지문 !== 기록지문) return { message: '음악층을 잰 뒤 소리 입력(장면 코드 · 소리 파일)이 바뀌었다 — 다시 잰다' };
    return null;
  }
  const 만든때 = Date.parse(r.만든때 || '') || 0;
  const 새영상 = videoFiles.filter((v) => { try { return fs.statSync(v).mtimeMs > 만든때 + 1000; } catch { return false; } });
  if (새영상.length) return { message: `음악층을 잰 뒤 영상이 바뀌었다(${새영상.map((v) => path.basename(v)).join(', ')}) — 다시 잰다` };
  return null;
}

// 자동 갱신 기본 실행 — tools/음악층.js는 꺼짐이 없으면 0, 꺼짐이 있으면 1(이때도 음악층.json을 쓴다), 오류면 2를 낸다
function 음악층돌리기(dir) {
  return spawnSync(process.execPath, [path.join(__dirname, '..', '음악층.js'), '--편', dir], { encoding: 'utf8', windowsHide: true, timeout: 20 * 60 * 1000 });
}

// 실행 결과 → { ok, reason, status }. 함수가 true/false를 돌려줘도 받는다(시험 — true는 끝 코드 0과 같다)
function 실행판정(res) {
  if (res === true) return { ok: true, reason: '', status: 0 };
  if (!res || typeof res !== 'object') return { ok: false, reason: '실행 결과 없음', status: null };
  if (res.error) return { ok: false, reason: String(res.error.message || res.error).slice(0, 120), status: null };
  if (res.status === 0 || res.status === 1) return { ok: true, reason: '', status: res.status };
  const 끝줄 = String(res.stderr || res.stdout || '').trim().split(/\r?\n/).pop() || '';
  return { ok: false, reason: `끝 코드 ${res.status ?? res.signal ?? '모름'}${끝줄 ? ` — ${끝줄.slice(0, 100)}` : ''}`, status: res.status ?? null };
}

const 유한수 = (v) => typeof v === 'number' && Number.isFinite(v);

// 새로 잰 기록이 판정에 쓸 만한가 → 못 쓰면 까닭 글, 쓸 만하면 ''. status 1(꺼짐 있음)인데 꺼짐이 비었으면 어긋난 기록이다
function 새기록거절(r, status, bundle, videoFiles) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return '돌렸는데 게시/음악층.json이 없거나 깨졌다';
  if (!Array.isArray(r.꺼짐) || !Array.isArray(r.낮음)) return '새 기록에 꺼짐 · 낮음 목록이 없다';
  if (!유한수(r.바닥차)) return '새 기록에 바닥차 숫자가 없다';
  const 자리꼴 = (z) => z && typeof z === 'object' && !Array.isArray(z) && 유한수(z.시작) && 유한수(z.끝) && z.시작 < z.끝;
  if (!r.꺼짐.every((z) => 자리꼴(z) && 유한수(z.깊이))) return '새 기록의 꺼짐 자리 꼴이 틀렸다';
  if (!r.낮음.every(자리꼴)) return '새 기록의 낮음 자리 꼴이 틀렸다';
  if (status === 1 && !r.꺼짐.length) return '끝 코드 1(꺼짐 있음)인데 새 기록에 꺼짐이 없다';
  // 지금 소리 입력 지문을 잴 수 있으면 새 기록도 같은 지문을 들고 있어야 한다 — 입력지문 없는 가짜 기록이 mtime 비교로 통과하지 않게
  const 지금지문 = bundle && bundle.dir ? 소리입력지문(bundle.dir) : null;
  if (지금지문 && (typeof r.입력지문 !== 'string' || r.입력지문.trim() !== 지금지문)) return '새 기록의 입력지문이 지금 소리 입력과 다르거나 없다';
  if (낡음(r, bundle, videoFiles)) return '새로 잰 기록도 지금 소리 · 영상과 안 맞는다';
  return '';
}

// ⑲ 올리기 전 검사 — bundle = { dir, name, prep }, videoFiles = 그 편 영상 판(재고 나서 다시 렌더했는지 본다)
// opts(12-04 경량화 ①): autoRefresh true일 때만(기본 false — 읽기만 하는 호출자는 디스크에 쓰지 않는다. tools/올리기전검사.js만 켠다)
//   잰 기록이 없거나(11-09부터 만든 편) 낡았으면 tools/음악층.js를 한 번 돌려 새로 잰 뒤 같은 판정을 그대로 한다.
//   noSave(--저장안함) · 환경 변수 SYNK_음악층자동=끔이면 돌리지 않는다. node --test 안에서는 autoRun을 준 시험만 돌린다.
//   새 기록은 꼴 · 끝 코드 · 신선함을 다 통과할 때만 쓴다. 못 쓰면 처음 읽은 기록 그대로 판정한다 — 고칠 것 글은 한 글자도 바뀌지 않고
//   실패 까닭은 onAutoRefresh({ attempted, ok, reason, error })로만 넘긴다(화면 한 줄은 tools/올리기전검사.js가 찍는다).
//   돌려주는 값은 예전처럼 findings 배열이다.
function musicLayerFindings(bundle, videoFiles, opts = {}) {
  const { autoRefresh = false, noSave = false, autoRun = null, onAutoRefresh = null } = opts || {};
  const findings = [];
  const add = (level, code, message) => findings.push({ level, code, where: '배경음 층', message });
  if (!음악파일(bundle.dir)) return findings; // Remotion 음악 파일이 없는 편(진행자 편 · 그림 편)은 묻지 않는다
  const prep = 예외.펼침(bundle.prep || {}, bundle.판지문);
  const 글칸 = (k) => (typeof prep[k] === 'string' ? prep[k].trim() : '');
  const 판단 = 글칸('음악꺼짐판단'), 못함 = 글칸('음악층못함');
  const file = path.join(bundle.dir, '게시', '음악층.json');
  const day = (String(bundle.name || path.basename(bundle.dir)).match(/_(\d{8})$/) || [])[1];
  const r0 = 음악층읽기(file);
  let r = r0;
  const 필요 = r0 ? Boolean(낡음(r0, bundle, videoFiles)) : Boolean(!못함 && day && day >= LAYER_FROM);
  const 돌려도됨 = autoRefresh === true && String(process.env.SYNK_음악층자동 || '') !== '끔' && !noSave
    && (typeof autoRun === 'function' || !process.env.NODE_TEST_CONTEXT);
  if (필요 && 돌려도됨) {
    let 판 = { ok: false, reason: '', status: null };
    let error = null;
    // 돌리기 전 원본 바이트 — 실패 · 거절이면 되돌려, 거절된 기록이 다음 실행에서 「처음 읽은 기록」으로 통과하지 않게 한다
    let r0Raw = null;
    try { r0Raw = fs.existsSync(file) ? fs.readFileSync(file) : null; } catch { r0Raw = null; }
    try { 판 = 실행판정((typeof autoRun === 'function' ? autoRun : 음악층돌리기)(bundle.dir)); } catch (e) { error = e; 판 = { ok: false, reason: String(e && e.message || e).slice(0, 120), status: null }; }
    if (판.ok) {
      const rNew = 음악층읽기(file);
      const 거절 = 새기록거절(rNew, 판.status, bundle, videoFiles);
      if (거절) 판 = { ...판, ok: false, reason: 거절 };
      else r = rNew;   // 검증을 다 통과한 새 기록만 쓴다 — 못 쓰면 r0 그대로(낡은 r0의 stale · drop이 사라지지 않는다)
    }
    if (!판.ok) {
      try {
        if (r0Raw) fs.writeFileSync(file, r0Raw);
        else fs.rmSync(file, { force: true });
      } catch { /* 되돌리기 실패는 판정을 바꾸지 않는다 — r0 그대로 판정 */ }
    }
    if (typeof onAutoRefresh === 'function') { try { onAutoRefresh({ attempted: true, ok: 판.ok, reason: 판.reason, error }); } catch { /* 알림은 판정을 바꾸지 않는다 */ } }
  }
  if (!r) {
    if (못함) add(LOOK, 'music-layer-skipped', `음악층을 못 쟀다 — 「음악층못함」: ${못함}`);
    else if (day && day >= LAYER_FROM) add(FIX, 'music-layer-missing', '음악만 잰 기록이 없다(11-09부터 만든 편) — node tools/음악층.js --편 <편 폴더>. 못 재면 준비.json 「음악층못함」에 까닭');
    return findings;
  }
  const 낡은 = 낡음(r, bundle, videoFiles);
  if (낡은) add(FIX, 'music-layer-stale', 낡은.message);
  const 꺼짐 = Array.isArray(r.꺼짐) ? r.꺼짐 : [];
  if (꺼짐.length) {
    const 글 = 꺼짐.map((z) => `${초글(z)} ${z.깊이}dB`).join(' · ');
    add(판단 ? LOOK : FIX, 'music-layer-drop', `음악이 꺼지는 자리 ${꺼짐.length}곳 — ${글}${판단 ? ` · 「음악꺼짐판단」: ${판단}` : ' — 일부러 낮춘 자리면 절반(−6dB)보다 깊게 1초 넘게 내리지 말고 그 밑에 바탕 소리(바람 · 초침 · 방 소리)를 깐다. 곡 안 빈 마디면 다른 구간을 쓴다. 그래도 둘 까닭은 준비.json 「음악꺼짐판단」'}`);
  }
  const 낮음 = (Array.isArray(r.낮음) ? r.낮음 : []).filter((z) => !꺼짐.some((x) => z.시작 < x.끝 && x.시작 < z.끝));
  if (낮음.length) add(LOOK, 'music-layer-dip', `음악이 얇아지는 자리(1초 평균이 가운데보다 ${기준.낮음dB}dB 넘게 낮음) — ${낮음.map(초글).join(' · ')}`);
  if (Number(r.바닥차) > 기준.바닥dB) add(LOOK, 'music-layer-low', `음악이 전체 소리보다 ${r.바닥차}dB 작게 깔렸다 — 말 없는 자리가 빈 듯 들린다(목소리보다 ${기준.바닥dB}dB 안쪽으로)`);
  return findings;
}

module.exports = { 꺼짐찾기, 낮음찾기, 재기, 음악파일, 소리입력지문, musicLayerFindings, 음악층돌리기, 실행판정, 새기록거절, 가운데, 기준, LAYER_FROM, 칸 };
