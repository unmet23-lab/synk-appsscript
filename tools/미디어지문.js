#!/usr/bin/env node
'use strict';
/* 미디어지문 — 짧은 세로 영상 하나의 화면 박자 · 소리 흐름 · 효과음 사건을 숫자와 초로만 잰다(2026-12-07, Track A).
 *
 * 오마주(tools/오마주.js)는 원본과 우리 편의 컷 · 박자만 견줬다. 튄 원본이 왜 튀었는지의 절반은 소리(첫 3초의 효과음, 컷에 붙은 소리,
 * 음악만 깔린 밈인지)인데 그건 재지 않았다. 이 도구가 그 숫자를 한 꼴(판 1)로 뽑아 오마주 · 뜨는 원본 · 올리기 전 검사가 같이 쓴다.
 *
 *   node tools/미디어지문.js <영상.mp4> [--출력 지문.json] [--보컬분리] [--큐 sfx_큐.json] [--임시폴더 D:\tmp\synk-fp] [--earshot없음] [--세밀 low|normal|high] [--json]
 *   node tools/미디어지문.js 비교 <원본지문.json> <우리지문.json> [--json]
 *
 * 재는 것
 *   시각 — ffmpeg 10fps 54×96 회색 장면으로 오마주와 같은 셈의 컷 · 박자, 0↔1초 · 0↔2초 장면 차이, 첫 3초 이웃 장면 평균 차이(0~1).
 *   음향 — 모노 16kHz로 1초 소리 크기(dBFS), 0.25초 칸이 −38dBFS 아래로 0.3초 넘게 이어진 무음, ebur128 통합 음량(못 재면 RMS 어림), 봉우리,
 *          3초 넘게 1초 크기가 2.5dB 안에서만 움직이고 효과음도 없는 단조 구간.
 *   효과음 — earshot timeline --json(먼저 볼 것: `earshot timeline --help` — JSON은 `--json`, 사건은 events[].t · length_ms · kind · label · tags[].z,
 *          kind는 WHOOSH · RISER · HIT · KEY · UI · STEP · FOLEY · NOTE · DRUM · VOICE · '-'). 말 · 노래 · 악기(VOICE · NOTE · DRUM과 그 낱말 태그)는
 *          사건에서 빼고 음악 비율 셈에만 쓴다. --보컬분리면 tools/노래검수.py 떼기로 목소리를 뺀 바탕 갈래를 듣고, 받은 소리 갈래는 끝나자마자 지운다.
 *          earshot이 없거나(리눅스 CI) 소리가 없으면 멈추지 않고 「분석가능: false」와 까닭을 남긴다.
 *   큐대조 — --큐(sfx_네온설계 큐: events[].atSec · layer)의 사건 · 연출 큐마다 가장 가까운 효과음 사건과의 어긋남(ms). 추정치이며 정밀 싱크는 렌더 큐가 정본.
 *
 * 공개 저장소에 둘 것은 소리악보요약(숫자 · 초 · 태그 갈래 수)뿐이다 — 남의 소리 · 말 · 가사 · 화면 글은 담지 않는다.
 * 지문의 맨 위 「측정시각」은 잰 때다(계약 초안의 맨 위 「시각」은 화면 박자 칸과 이름이 겹쳐 「측정시각」으로 나눴다).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const SCHEMA_VERSION = 1;
const 도구이름 = 'tools/미디어지문.js';
const W = 54, H = 96, FPS = 10;
const SR = 16000;
const 기준 = {
  무음dB: -38, 무음칸초: 0.25, 무음최소초: 0.3,
  단조폭dB: 2.5, 단조최소초: 3, 단조바닥dB: -60,
  큐허용ms: 500, 컷곁초: 0.25,
  BGM음악비율: 0.85, BGM분당밀도: 1.0, BGM최소길이: 5,
  소리남LUFS: -50,
};
// 말 · 노래 · 악기 태그 — 효과음 사건에서 빼고 음악 비율에만 쓴다
const EARSHOT_SFX_EXCLUDE_RE = /speech|speak|narrat|talk|spoken|conversation|voice|vocal|sing|song|choir|\brap\b|music|melod|chord|instrument|piano|guitar|drum|bass line|synth pad/i;
const 음악종류 = new Set(['NOTE', 'DRUM']);
const 말종류 = new Set(['VOICE']);
const 추정치안내 = 'earshot 타임라인 기반 추정치이며 정밀 싱크는 렌더 큐 기준으로 확정';

const 둘 = (x, n = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : null);
const 중앙 = (a) => { const s = a.filter(Number.isFinite).slice().sort((x, y) => x - y); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dB = (rms) => (rms > 0 ? 20 * Math.log10(rms) : -100);
const 서울시각 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().replace(/\.\d+Z$/, '+09:00');

// ── 파일 ──

function 파일해시(filePath) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function probe(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,avg_frame_rate:format=duration', '-of', 'json', file],
    { encoding: 'utf8', windowsHide: true });
  let info = null;
  try { info = JSON.parse(String(r.stdout)); } catch { /* 아래 */ }
  const 길이 = Number(info?.format?.duration);
  if (r.status !== 0 || !(길이 > 0)) throw new Error('ffprobe로 길이를 못 읽었다: ' + String(r.stderr || r.error?.message || '').trim());
  const v = (info.streams || []).find((s) => s.codec_type === 'video') || {};
  const a = (info.streams || []).some((s) => s.codec_type === 'audio');
  const [n, d] = String(v.avg_frame_rate || '0/1').split('/').map(Number);
  return { 길이초: 둘(길이), 폭: v.width ?? null, 높이: v.height ?? null, fps: d ? 둘(n / d) : null, 오디오있음: a };
}

// ── 시각 ──

function 장면읽기(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', path.resolve(file), '-vf', `fps=${FPS},scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'],
    { windowsHide: true, maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0) throw new Error('ffmpeg 실패(장면 읽기): ' + String(r.stderr || r.error?.message || '').trim().split('\n').slice(-2).join(' '));
  return r.stdout;
}

// 두 장면의 평균 밝기 차이(0~1)
function 장면차이(raw, i, j) {
  const n = W * H;
  if ((Math.max(i, j) + 1) * n > raw.length) return null;
  let s = 0;
  for (let k = 0; k < n; k += 1) s += Math.abs(raw[i * n + k] - raw[j * n + k]);
  return s / n / 255;
}

function 시각재기(raw, 길이초) {
  const 오마주 = require('./오마주.js'); // 오마주가 이 파일을 부르므로 늦게 부른다
  const list = 오마주.framesFromRaw(raw);
  const 컷 = 오마주.cutStarts(list);
  const 박자 = 오마주.beatTimes(list, 컷);
  const 끝 = Number.isFinite(길이초) ? 길이초 : list.length / FPS;
  const 간격 = [...컷, 끝].slice(1).map((t, i) => t - 컷[i]).filter((x) => x > 0);
  const 첫3 = [];
  for (let i = 1; i < Math.min(list.length, 3 * FPS + 1); i += 1) 첫3.push(장면차이(raw, i - 1, i));
  const 평 = 첫3.filter(Number.isFinite);
  return {
    컷, 박자, 컷수: 컷.length, 컷간격중앙초: 둘(중앙(간격)), 첫컷초: 컷.find((t) => t > 0) ?? null,
    첫0_1초차이: 둘(장면차이(raw, 0, FPS)), 첫0_2초차이: 둘(장면차이(raw, 0, 2 * FPS)),
    첫3초평균변화: 평.length ? 둘(평.reduce((a, b) => a + b, 0) / 평.length) : null,
  };
}

// ── 음향 ──

function 소리읽기(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', path.resolve(file), '-vn', '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'],
    { windowsHide: true, maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout?.length) return null;
  return r.stdout;
}

function 음량재기(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path.resolve(file), '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const t = String(r.stderr || '');
  const i = [...t.matchAll(/I:\s+(-?\d+(?:\.\d+)?) LUFS/g)].pop();
  return i ? Number(i[1]) : null;
}

// s16le 버퍼 → 칸마다 RMS dBFS
function 칸크기(pcm, 칸초) {
  const per = Math.round(SR * 칸초);
  const total = Math.floor(pcm.length / 2);
  const out = [];
  for (let s = 0; s < total; s += per) {
    const e = Math.min(total, s + per);
    if (e - s < per / 2 && out.length) break; // 반 칸도 안 되는 꼬리는 버린다
    let sum = 0;
    for (let k = s; k < e; k += 1) { const x = pcm.readInt16LE(k * 2) / 32768; sum += x * x; }
    out.push(둘(dB(Math.sqrt(sum / Math.max(1, e - s))), 1));
  }
  return out;
}

function 무음구간찾기(칸, 칸초 = 기준.무음칸초, 문턱 = 기준.무음dB, 최소 = 기준.무음최소초) {
  const out = [];
  let s = -1;
  for (let i = 0; i <= 칸.length; i += 1) {
    const 조용 = i < 칸.length && 칸[i] <= 문턱;
    if (조용 && s < 0) s = i;
    if (!조용 && s >= 0) {
      const 길이 = (i - s) * 칸초;
      if (길이 >= 최소) out.push({ 시작: 둘(s * 칸초), 끝: 둘(i * 칸초), 길이: 둘(길이) });
      s = -1;
    }
  }
  return out;
}

// 1초 크기가 단조폭 안에서만 움직이며 최소초 넘게 이어지고 효과음 사건이 없는 구간
function 단조구간찾기(에너지, 사건 = [], o = {}) {
  const 폭 = o.폭 ?? 기준.단조폭dB, 최소 = o.최소 ?? 기준.단조최소초, 바닥 = o.바닥 ?? 기준.단조바닥dB;
  const 런 = [];
  let i = 0;
  while (i < 에너지.length) {
    if (!(에너지[i] > 바닥)) { i += 1; continue; }
    let lo = 에너지[i], hi = 에너지[i], j = i + 1;
    while (j < 에너지.length && 에너지[j] > 바닥 && Math.max(hi, 에너지[j]) - Math.min(lo, 에너지[j]) < 폭) { lo = Math.min(lo, 에너지[j]); hi = Math.max(hi, 에너지[j]); j += 1; }
    런.push([i, j]);
    i = j;
  }
  // 효과음 사건이 든 자리에서 끊는다
  const 때 = 사건.map((e) => e.시작초).filter(Number.isFinite).sort((a, b) => a - b);
  const out = [];
  for (const [s, e] of 런) {
    let a = s;
    // 사건이 든 1초 칸은 단조가 아니다 — 그 칸 앞에서 끊고 다음 칸부터 다시 센다
    for (const t of 때.filter((x) => x >= s && x < e)) { const k = Math.floor(t); if (k - a >= 최소) out.push([a, k]); a = Math.max(a, k + 1); }
    if (e - a >= 최소) out.push([a, e]);
  }
  return out.map(([s, e]) => ({ 시작: 둘(s), 끝: 둘(e), 길이: 둘(e - s) }));
}

function 음향재기(pcm, 통합LUFS) {
  if (!pcm) return { 음량LUFS: null, 봉우리dBFS: null, 구간에너지1초: [], 무음구간: [], 무음비율: null, 최장단조구간초: null, 단조구간: [] };
  let peak = 0, sum = 0;
  const n = Math.floor(pcm.length / 2);
  for (let k = 0; k < n; k += 1) { const x = pcm.readInt16LE(k * 2) / 32768; const a = Math.abs(x); if (a > peak) peak = a; sum += x * x; }
  const 길이 = n / SR;
  const 무음구간 = 무음구간찾기(칸크기(pcm, 기준.무음칸초));
  return {
    음량LUFS: Number.isFinite(통합LUFS) ? 둘(통합LUFS, 1) : 둘(dB(Math.sqrt(sum / Math.max(1, n))), 1),
    봉우리dBFS: 둘(dB(peak), 1),
    구간에너지1초: 칸크기(pcm, 1),
    무음구간,
    무음비율: 길이 > 0 ? 둘(Math.min(1, 무음구간.reduce((a, b) => a + b.길이, 0) / 길이)) : null,
    최장단조구간초: null, 단조구간: [],
  };
}

// ── 효과음(earshot) ──

const 안됨 = (까닭, 보컬분리됨 = false) => ({ 분석가능: false, 보컬분리됨, 까닭, 사건: [], 사건수: 0, 분당밀도: null, 첫3초소리사건있음: null, 음악비율: null, BGM의존의심: null, 컷인근소리비율: null });

function earshot집() {
  if (process.env.EARSHOT_HOME) return process.env.EARSHOT_HOME;
  const d = 'D:\\data\\earshot';
  return process.platform === 'win32' && fs.existsSync(d) ? d : null;
}

// 기본 earshot 실행 — 표준 출력 글을 돌려준다(못 부르면 throw)
function earshot기본실행({ 파일, 영상, 세밀 = 'normal' }) {
  const 집 = earshot집();
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', ...(집 ? { EARSHOT_HOME: 집 } : {}) };
  const args = ['timeline', 파일, ...(영상 && 영상 !== 파일 ? ['--video', 영상] : []), '--detail', 세밀];
  const run = (extra) => spawnSync(process.env.SYNK_EARSHOT || 'earshot', [...args, ...extra], { encoding: 'utf8', windowsHide: true, env, timeout: 20 * 60_000, maxBuffer: 256 * 1024 * 1024 });
  let r = run(['--json']);
  if (r.error) throw new Error(r.error.code === 'ENOENT' ? 'earshot 없음' : `earshot 실행 실패: ${r.error.message}`);
  if (r.status !== 0 && /unrecognized arguments: --json/.test(String(r.stderr))) r = run([]); // 옛 판 — 글 출력을 읽는다
  if (r.status !== 0) throw new Error('earshot 실패: ' + String(r.stderr || '').trim().split('\n').slice(-2).join(' '));
  return String(r.stdout || '');
}

// earshot 글 출력(TRANSCRIPT 줄) → events 비슷한 꼴. --json이 없는 옛 판 대비.
function earshot글읽기(text) {
  const events = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s+([A-Z]+|-)(\?)?\s+(.+?)\s{2,}(-?\d+(?:\.\d+)?) dBFS.*?\s(\d+) ms/);
    if (!m || m[3] === 'GAP' || m[3] === 'CUT') continue;
    events.push({ t: Number(m[1] || 0) * 60 + Number(m[2]), kind: m[3], label: m[5].split(' / ')[0].trim(), length_ms: Number(m[7]), tags: [] });
  }
  return { events };
}

const 음악태그 = (s) => EARSHOT_SFX_EXCLUDE_RE.test(String(s || ''));
const 위z = (list) => Math.max(-Infinity, ...(list || []).map((x) => Number(x?.z)).filter(Number.isFinite));

// earshot 결과(JSON 객체 · JSON 글 · 옛 글) + 길이 · 컷 → 효과음 칸
function earshot결과읽기(raw, { 길이초, 컷 = [], 보컬분리됨 = false, 까닭 = null, 소리난초 = null } = {}) {
  let j = raw;
  if (typeof raw === 'string') { try { j = JSON.parse(raw); } catch { j = earshot글읽기(raw); } }
  if (!j || typeof j !== 'object') return 안됨('earshot 결과를 못 읽음', 보컬분리됨);
  if (j.has_audio === false) return 안됨('소리 없음', 보컬분리됨);
  // events가 배열이 아니면({} · 글 · null) for..of가 넘어진다 — 못 읽은 결과로 돌린다(12-07 2차 교차 검수 P1)
  if (!Array.isArray(j.events)) return 안됨('earshot events 형식이 잘못됨', 보컬분리됨);
  const 길이 = Number.isFinite(길이초) ? 길이초 : Number(j.duration) || null;
  const 사건 = [], 음악사건 = [], 말사건 = [];
  for (const e of j.events) {
    if (!e || typeof e !== 'object') continue;
    const t = Number(e.t);
    if (!Number.isFinite(t)) continue;
    const kind = String(e.kind || '-').toUpperCase();
    const label = String(e.label || e.tags?.[0]?.tag || '').trim();
    const 끝 = t + (Number(e.length_ms) || 0) / 1000;
    if (말종류.has(kind) || /speech|speak|talk|voice|narrat/i.test(label)) { 말사건.push([t, 끝]); continue; }
    if (음악종류.has(kind) || 음악태그(label)) { 음악사건.push([t, 끝]); continue; }
    if (kind === '-' || !label) continue; // 태그 없는 소리 봉우리는 효과음이라 단정하지 않는다
    const z = Number.isFinite(위z(e.tags)) ? 위z(e.tags) : Number(e.z);
    사건.push({ 시작초: 둘(t), 끝초: 둘(끝), 태그: label, 종류: kind, 신뢰도: Number.isFinite(z) ? 둘(Math.max(0, Math.min(1, z / 4))) : null });
  }
  사건.sort((a, b) => a.시작초 - b.시작초);
  const 분 = 길이 > 0 ? 길이 / 60 : null;
  const 컷들 = (컷 || []).filter((t) => t > 0);
  return {
    분석가능: true, 보컬분리됨, 까닭,
    사건, 사건수: 사건.length,
    분당밀도: 분 ? 둘(사건.length / 분, 1) : null,
    첫3초소리사건있음: 사건.some((e) => e.시작초 < 3),
    음악비율: 음악비율셈(j, 길이, 음악사건, 말사건, 소리난초),
    BGM의존의심: null,
    컷인근소리비율: 컷들.length ? 둘(컷들.filter((c) => 사건.some((e) => Math.abs(e.시작초 - c) <= 기준.컷곁초)).length / 컷들.length) : null,
  };
}

// 음악 비율 — 소리가 나는 0.1초 칸 가운데 음악으로 들린 구간(earshot sections의 장르 · 악기 · 노래 태그가 뚜렷)에 들고 말 사건이 아닌 칸의 몫.
// sections · momentary가 없으면 음악 사건(NOTE · DRUM · 노래 태그) 길이 합 ÷ 소리가 난 길이(모르면 전체 길이)로 어림한다.
// 분모는 소리가 난 칸만 센다 — 무음이 분모를 키워 음악만 깔린 영상(음악 8초 + 무음 2초)을 BGM 의존 아님으로 놓치지 않게(12-07 교차 검수 P2).
function 음악비율셈(j, 길이, 음악사건, 말사건, 소리난초 = null) {
  const m = j?.loudness?.momentary;
  const 구간 = (j?.sections || []).filter((s) => 위z(s.music_genre) >= 1.5 || 위z(s.instruments) >= 1.5 || (s.voice || []).some((v) => /sing/i.test(v.tag) && Number(v.z) >= 1));
  const 안 = (t, list) => list.some(([a, b]) => t >= a && t <= b);
  if (m && Array.isArray(m.lufs) && m.lufs.length && Array.isArray(j.sections)) {
    const dt = Number(m.dt) || 0.1, t0 = Number(m.t0) || 0;
    let 음악 = 0, 소리남 = 0;
    m.lufs.forEach((v, i) => {
      const t = t0 + i * dt;
      if (!(v > 기준.소리남LUFS)) return;
      소리남 += 1;
      if (!안(t, 말사건) && (구간.some((s) => t >= s.start && t < s.end) || 안(t, 음악사건))) 음악 += 1;
    });
    return 소리남 ? 둘(음악 / 소리남) : 0;
  }
  if (!(길이 > 0)) return null;
  // 분모 — 소리난초(PCM 실제 길이 − 무음)를 먼저 쓴다. 영상보다 오디오 트랙이 짧아도(10초 영상 · 8초 오디오) 오디오 길이로 나눈다(12-07 2차 교차 검수 P2)
  const 분모 = Number.isFinite(소리난초) && 소리난초 >= 0 ? 소리난초 : 길이;
  if (!(분모 > 0)) return 0;
  return 둘(Math.min(1, 구간합(음악사건) / 분모));
}

// 겹치는 [시작, 끝] 구간을 합친 길이 — 같은 5초에 NOTE · DRUM이 함께 잡혀도 10초로 세지 않는다(12-07 2차 교차 검수 P2). 짧은 사건은 0.1초로 친다
function 구간합(list) {
  const 칸 = (list || []).map(([s, e]) => [Number(s), Number(e)]).filter(([s]) => Number.isFinite(s))
    .map(([s, e]) => [s, Math.max(Number.isFinite(e) ? e : s, s + 0.1)]).sort((a, b) => a[0] - b[0]);
  let 합 = 0, 앞s = null, 앞e = null;
  for (const [s, e] of 칸) {
    if (앞e !== null && s <= 앞e) { 앞e = Math.max(앞e, e); continue; }
    if (앞e !== null) 합 += 앞e - 앞s;
    앞s = s; 앞e = e;
  }
  if (앞e !== null) 합 += 앞e - 앞s;
  return 합;
}

// 보컬 분리 기본 실행 — 원음을 WAV로 뽑아 tools/노래검수.py 떼기에 넘기고 바탕 갈래 경로를 돌려준다(실패하면 throw)
function 보컬분리기본실행({ 영상, 임시폴더 }) {
  const wav = path.join(임시폴더, '원음.wav');
  const a = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', path.resolve(영상), '-vn', '-ac', '2', '-ar', '44100', wav], { encoding: 'utf8', windowsHide: true });
  if (a.status !== 0) throw new Error('원음 뽑기 실패');
  const py = process.env.SYNK_PYTHON || 'python';
  const r = spawnSync(py, ['-X', 'utf8', path.join(__dirname, '노래검수.py'), '떼기', 임시폴더, wav],
    { encoding: 'utf8', windowsHide: true, timeout: 15 * 60_000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`노래검수.py 실행 실패: ${r.error.code || r.error.message}`);
  const 찾기 = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { const x = 찾기(p); if (x) return x; } else if (/_바탕\.wav$/i.test(f.name)) return p; } return null; };
  const 바탕 = 찾기(임시폴더);
  if (r.status !== 0 || !바탕) throw new Error('노래검수.py 떼기 실패: ' + String(r.stderr || r.stdout || '').trim().split('\n').slice(-1).join(' ').slice(0, 160));
  return 바탕;
}

function 임시뿌리(지정) {
  if (지정) { fs.mkdirSync(지정, { recursive: true }); return 지정; }
  if (process.platform === 'win32' && fs.existsSync('D:\\')) {
    try { fs.mkdirSync('D:\\tmp', { recursive: true }); return 'D:\\tmp'; } catch { /* 아래 */ }
  }
  return os.tmpdir();
}

function 효과음재기(file, { 길이초, 컷, 오디오있음, 소리난초 = null, opts }) {
  if (opts.earshot없음) return 안됨('earshot없음 선택');
  if (!오디오있음) return 안됨('소리 없음');
  const 실행 = opts.earshot실행 || earshot기본실행;
  let 보컬분리됨 = false, 까닭 = null, 임시 = null, 들을 = file;
  try {
    if (opts.보컬분리) {
      try {
        임시 = fs.mkdtempSync(path.join(임시뿌리(opts.임시폴더), 'synk-fp-'));
        들을 = (opts.보컬분리실행 || 보컬분리기본실행)({ 영상: file, 임시폴더: 임시 });
        if (!들을 || !fs.existsSync(들을)) throw new Error('바탕 갈래가 없다');
        보컬분리됨 = true;
      } catch (e) {
        들을 = file;
        까닭 = `보컬 분리 실패, 원음으로 들음: ${String(e.message || e).slice(0, 120)}`;
      }
    }
    let raw;
    try { raw = 실행({ 파일: 들을, 영상: file, 세밀: opts.세밀 || 'normal' }); } catch (e) { return 안됨(String(e.message || e).slice(0, 160), 보컬분리됨); }
    return earshot결과읽기(raw, { 길이초, 컷, 보컬분리됨, 까닭, 소리난초 });
  } finally {
    if (임시) fs.rmSync(임시, { recursive: true, force: true }); // 받은 소리 갈래는 남기지 않는다
  }
}

// ── 큐 대조 ──

// Windows 메모장 · PowerShell이 붙이는 UTF-8 BOM을 벗겨 JSON.parse가 첫 글자에서 넘어지지 않게(12-07 교차 검수 P2)
const JSON읽기글 = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');

function 큐읽기(cues) {
  if (!cues) return null;
  if (typeof cues === 'string') return JSON.parse(JSON읽기글(cues));
  return cues;
}

function 큐대조하기(sfxEvents, cues, opts = {}) {
  const 큐 = 큐읽기(cues);
  const events = (Array.isArray(큐) ? 큐 : 큐?.events || []).filter((e) => e && e.layer !== '바탕' && Number.isFinite(Number(e.atSec)));
  const 허용 = opts.허용ms ?? 기준.큐허용ms;
  const 사건 = (sfxEvents || []).filter((e) => Number.isFinite(e?.시작초));
  const 항목 = events.map((c) => {
    const 의도초 = Number(c.atSec);
    let best = null;
    for (const e of 사건) if (!best || Math.abs(e.시작초 - 의도초) < Math.abs(best.시작초 - 의도초)) best = e;
    const 오차ms = best ? Math.round((best.시작초 - 의도초) * 1000) : null;
    return { id: c.id ?? null, 층: c.layer ?? null, 의도초, 실제초: best ? best.시작초 : null, 태그: best ? best.태그 : null, 오차ms, 일치: 오차ms != null && Math.abs(오차ms) <= 허용 };
  });
  const 맞음 = 항목.filter((x) => x.일치);
  return {
    추정치안내, 허용ms: 허용, 대상수: 항목.length, 일치수: 맞음.length,
    일치비율: 항목.length ? 둘(맞음.length / 항목.length) : null,
    중앙오차ms: 맞음.length ? Math.round(중앙(맞음.map((x) => Math.abs(x.오차ms)))) : null,
    항목,
  };
}

// ── 뽑기 ──

function mediaGateBin(env = process.env) {
  if (env.SYNK_MEDIA_GATE_BIN) return env.SYNK_MEDIA_GATE_BIN;
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'SYNK', 'media-gate-rs', 'synk-media-gate.exe');
  }
  const xdg = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'synk', 'media-gate-rs', 'synk-media-gate');
}

function rustMediaFp(file, opts = {}) {
  if (opts.probe실행 || opts.프레임실행 || opts.오디오실행 || opts.음량실행) return null;
  if (String(process.env.SYNK_MEDIA_FP_ENGINE || '').toLowerCase() === 'node' || opts.engine === 'node') return null;
  const bin = mediaGateBin();
  if (!fs.existsSync(bin)) return null;
  const r = spawnSync(bin, ['media-fp', file], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) return null;
  try {
    const line = String(r.stdout || '').trim().split(/\r?\n/).filter(Boolean).pop();
    const j = JSON.parse(line);
    if (!j || typeof j.파일해시 !== 'string' || !j.probe || !j.시각 || !j.음향) return null;
    return j;
  } catch {
    return null;
  }
}

function 지문뽑기(videoPath, opts = {}) {
  const file = path.resolve(videoPath);
  const fast = rustMediaFp(file, opts);
  let 정보, 시각, 음향, 해시, pcm길이, 오디오샘플있음;
  if (fast) {
    정보 = fast.probe;
    시각 = fast.시각;
    음향 = fast.음향;
    해시 = fast.파일해시;
    pcm길이 = Number.isFinite(fast.pcm길이초) && fast.pcm길이초 > 0 ? fast.pcm길이초 : null;
    오디오샘플있음 = pcm길이 !== null;
  } else {
    정보 = (opts.probe실행 || probe)(file);
    const raw = (opts.프레임실행 || 장면읽기)(file);
    시각 = 시각재기(raw, 정보.길이초);
    const pcm = 정보.오디오있음 ? (opts.오디오실행 || 소리읽기)(file) : null;
    const 통합 = pcm ? (opts.음량실행 || 음량재기)(file) : null;
    음향 = 음향재기(pcm, 통합);
    해시 = 파일해시(file);
    // 소리가 난 길이 = 실제 PCM(오디오 트랙) 길이 − 무음 구간 합(음악 비율 어림의 분모). 영상 길이가 아니라 오디오 길이로 잰다(12-07 2차 교차 검수 P2)
    pcm길이 = pcm ? Math.floor(pcm.length / 2) / SR : null;
    오디오샘플있음 = Boolean(pcm);
  }
  const 소리난초 = pcm길이 > 0 ? Math.max(0.1, pcm길이 - (음향.무음구간 || []).reduce((a, b) => a + b.길이, 0)) : null;
  const 효과음 = 효과음재기(file, { 길이초: 정보.길이초, 컷: 시각.컷, 오디오있음: 오디오샘플있음, 소리난초, opts });
  효과음.BGM의존의심 = 효과음.분석가능
    ? Boolean(효과음.음악비율 >= 기준.BGM음악비율 && 효과음.분당밀도 < 기준.BGM분당밀도 && 정보.길이초 >= 기준.BGM최소길이)
    : null;
  if (오디오샘플있음) {
    음향.단조구간 = 단조구간찾기(음향.구간에너지1초, 효과음.사건);
    음향.최장단조구간초 = 음향.단조구간.length ? Math.max(...음향.단조구간.map((x) => x.길이)) : 0;
  }
  const st = fs.statSync(file);
  return {
    판: SCHEMA_VERSION,
    도구: 도구이름,
    측정시각: 서울시각(opts.지금 ? opts.지금() : Date.now()),
    파일: { 경로: path.basename(file), 바이트: st.size, sha256: 해시, 길이초: 정보.길이초, 폭: 정보.폭, 높이: 정보.높이, fps: 정보.fps, 오디오있음: Boolean(정보.오디오있음) },
    시각,
    음향,
    효과음,
    큐대조: opts.큐 ? 큐대조하기(효과음.사건, opts.큐) : null,
  };
}

// 공개 저장소(오마주.json · 게시성과)에 둘 요약 — 숫자 · 초 · 태그 갈래 수만
function 소리악보요약(fp) {
  if (!fp) return null;
  const 효 = fp.효과음 || {};
  const 갈래수 = {};
  for (const e of 효.사건 || []) { const k = e.종류 || '기타'; 갈래수[k] = (갈래수[k] || 0) + 1; }
  return {
    판: SCHEMA_VERSION,
    sha256: fp.파일?.sha256 ?? null,
    길이초: fp.파일?.길이초 ?? null,
    컷: fp.시각?.컷 || [], 박자: fp.시각?.박자 || [],
    컷수: fp.시각?.컷수 ?? null, 컷간격중앙초: fp.시각?.컷간격중앙초 ?? null, 첫컷초: fp.시각?.첫컷초 ?? null,
    첫3초평균변화: fp.시각?.첫3초평균변화 ?? null,
    음량LUFS: fp.음향?.음량LUFS ?? null, 무음비율: fp.음향?.무음비율 ?? null, 최장단조구간초: fp.음향?.최장단조구간초 ?? null,
    무음구간: (fp.음향?.무음구간 || []).map((x) => [x.시작, x.끝]),
    효과음: {
      분석가능: Boolean(효.분석가능), 보컬분리됨: Boolean(효.보컬분리됨), 사건수: 효.사건수 ?? 0, 분당밀도: 효.분당밀도 ?? null,
      첫3초소리사건있음: 효.첫3초소리사건있음 ?? null, 음악비율: 효.음악비율 ?? null, BGM의존의심: 효.BGM의존의심 ?? null,
      컷인근소리비율: 효.컷인근소리비율 ?? null, 사건초: (효.사건 || []).map((e) => [e.시작초, e.끝초]), 갈래수,
    },
  };
}

// 전체 지문이든 소리악보 요약이든 같은 꼴로
function 평평(x) {
  const 전체 = x && typeof x.시각 === 'object' && !Array.isArray(x.시각);
  const 효 = x?.효과음 || {};
  return {
    길이초: 전체 ? x.파일?.길이초 : x?.길이초,
    컷간격중앙초: 전체 ? x.시각.컷간격중앙초 : x?.컷간격중앙초,
    첫3초평균변화: 전체 ? x.시각.첫3초평균변화 : x?.첫3초평균변화,
    무음비율: 전체 ? x.음향?.무음비율 : x?.무음비율,
    분석가능: Boolean(효.분석가능), 분당밀도: 효.분당밀도 ?? null, BGM: 효.BGM의존의심 ?? null, 첫3초소리: 효.첫3초소리사건있음 ?? null,
  };
}

function 지문비교(origFp, ourFp) {
  const a = 평평(origFp), b = 평평(ourFp);
  const 비 = (x, y) => (Number.isFinite(x) && Number.isFinite(y) && x > 0 ? 둘(y / x) : null);
  const 차 = (x, y) => (Number.isFinite(x) && Number.isFinite(y) ? 둘(y - x) : null);
  const r = {
    길이비: 비(a.길이초, b.길이초),
    컷간격차: 차(a.컷간격중앙초, b.컷간격중앙초),
    분당밀도차: a.분석가능 && b.분석가능 ? 차(a.분당밀도, b.분당밀도) : null,
    첫3초변화비: 비(a.첫3초평균변화, b.첫3초평균변화),
    무음비율차: 차(a.무음비율, b.무음비율),
    BGM의존: { 원본: a.BGM, 우리: b.BGM },
    첫3초소리: { 원본: a.첫3초소리, 우리: b.첫3초소리 },
  };
  const 글 = [];
  if (r.길이비 != null) 글.push(`길이 ${Math.round(r.길이비 * 100)}%`);
  if (r.컷간격차 != null) 글.push(`컷 간격 ${r.컷간격차 >= 0 ? '+' : ''}${r.컷간격차}초`);
  if (r.분당밀도차 != null) 글.push(`효과음 분당 ${r.분당밀도차 >= 0 ? '+' : ''}${r.분당밀도차}개(원본 ${a.분당밀도} · 우리 ${b.분당밀도})`);
  else 글.push('효과음은 한쪽을 못 들었다');
  if (r.첫3초변화비 != null) 글.push(`첫 3초 화면 변화 ${Math.round(r.첫3초변화비 * 100)}%`);
  if (r.무음비율차 != null) 글.push(`무음 비율 ${r.무음비율차 >= 0 ? '+' : ''}${Math.round(r.무음비율차 * 100)}%p`);
  // 원본 BGM이 null(못 들음)이면 견주지 않는다 — 「우리만」은 원본이 확실히 false일 때만(12-07 2차 교차 검수 P2)
  if (a.BGM === true) 글.push(b.BGM === true ? '둘 다 음악에 기댄 꼴' : '원본은 음악에 기댄 밈 꼴');
  else if (a.BGM === false && b.BGM === true) 글.push('우리만 음악에 기댄 꼴');
  if (a.첫3초소리 && b.첫3초소리 === false) 글.push('원본은 첫 3초에 효과음이 있는데 우리는 없다');
  r.요약줄 = 글.join(' · ');
  return r;
}

// ── 입구 ──

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (['--json', '--보컬분리', '--earshot없음'].includes(a)) o[a.slice(2)] = true;
    else if (a.startsWith('--')) { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`); o[a.slice(2)] = v; i += 1; }
    else o._.push(a);
  }
  return o;
}

function main(argv) {
  const o = parseArgs(argv);
  if (o._[0] === '비교' && !(o._[1] && o._[2])) {
    // 대상이 모자라면 「비교」를 영상 파일 이름으로 잡아 엉뚱한 ffprobe 오류를 내지 않는다(12-07 교차 검수 P3)
    console.error('사용: node tools/미디어지문.js 비교 <원본지문.json> <우리지문.json> [--json] — 지문 JSON 두 개가 필요하다');
    return 2;
  }
  if (o._[0] === '비교') {
    const r = 지문비교(JSON.parse(JSON읽기글(o._[1])), JSON.parse(JSON읽기글(o._[2])));
    console.log(o.json ? JSON.stringify(r, null, 1) : r.요약줄);
    return 0;
  }
  if (o._.length === 1) {
    const fp = 지문뽑기(o._[0], { 보컬분리: o.보컬분리, earshot없음: o.earshot없음, 큐: o.큐, 임시폴더: o.임시폴더, 세밀: o.세밀 });
    if (o.출력) fs.writeFileSync(o.출력, JSON.stringify(fp, null, 1) + '\n');
    if (o.json) { console.log(JSON.stringify(fp, null, 1)); return 0; }
    const 효 = fp.효과음;
    console.log(`${fp.파일.경로} · ${fp.파일.길이초}초 · 컷 ${fp.시각.컷수}(간격 중앙 ${fp.시각.컷간격중앙초 ?? '—'}초) · 첫 3초 변화 ${fp.시각.첫3초평균변화 ?? '—'} · ${fp.음향.음량LUFS ?? '—'} LUFS · 무음 ${fp.음향.무음비율 ?? '—'}`);
    console.log(효.분석가능
      ? `  효과음 ${효.사건수}개(분당 ${효.분당밀도}) · 첫 3초 ${효.첫3초소리사건있음 ? '있음' : '없음'} · 음악 비율 ${효.음악비율} · ${효.BGM의존의심 ? 'BGM 의존 의심' : 'BGM 의존 아님'} · 컷 곁 소리 ${효.컷인근소리비율 ?? '—'}(참고)${효.보컬분리됨 ? ' · 보컬 분리' : ''}${효.까닭 ? ` · ${효.까닭}` : ''}`
      : `  효과음 못 들음 — ${효.까닭}`);
    if (fp.큐대조) console.log(`  큐 대조 ${fp.큐대조.일치수}/${fp.큐대조.대상수}(중앙 ${fp.큐대조.중앙오차ms ?? '—'}ms) — ${fp.큐대조.추정치안내}`);
    if (o.출력) console.log(`  ${path.resolve(o.출력)}`);
    return 0;
  }
  console.error('사용: node tools/미디어지문.js <영상.mp4> [--출력 지문.json] [--보컬분리] [--큐 sfx_큐.json] [--임시폴더 <폴더>] [--earshot없음] [--세밀 low|normal|high] [--json]\n'
    + '      node tools/미디어지문.js 비교 <원본지문.json> <우리지문.json> [--json]');
  return 2;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 2; }
}

module.exports = {
  지문뽑기, extractFingerprint: 지문뽑기,
  지문비교, compareFingerprints: 지문비교,
  소리악보요약, scoreSummary: 소리악보요약,
  파일해시, fileSha256: 파일해시,
  큐대조하기, matchCues: 큐대조하기,
  EARSHOT_SFX_EXCLUDE_RE, SCHEMA_VERSION, 기준, 추정치안내,
  // 시험용 내부
  earshot결과읽기, earshot글읽기, 음악비율셈, 구간합, 큐읽기, main, 무음구간찾기, 단조구간찾기, 칸크기, 시각재기, 음향재기, 임시뿌리, parseArgs, mediaGateBin,
};
