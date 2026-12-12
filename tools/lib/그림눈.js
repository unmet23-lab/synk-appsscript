'use strict';
/* 그림눈 — 시각 검수 도구(미학맹검 · 그림검사 · 합성미리보기)가 같이 쓰는 손발(2026-11-10, LAB 하루 두 편 설계 15~18).
 *
 * - GPT묻기: GPT(ChatGPT 구독 Codex — tools/codex계정.js 굽기 계정 돌려쓰기, 돈 안 나감)에게 그림 몇 장과 글을 보여 답을 받는다.
 *   구독 계정이 모두 한도일 때만 허용된 무료 OpenAI API 크레딧(lib/오픈AI키.mjs 용도 「검수」)으로 잇는다(2026-12-03).
 *   빈 임시 폴더 · 읽기 전용 · 「도구 쓰지 말 것」 머리 — tools/GPT시험관.mjs 구독 경로와 같은 꼴. 시험은 SYNK_CODEX_ROTATE로 가짜를 준다.
 * - 프레임뽑기 · 띠만들기 · 줄시트: ffmpeg로 영상의 프레임 번호를 정확히 뽑아(-ss는 한두 프레임 밀린다 — 현장 노트 영상) 칸을 붙인다.
 * - 정본시트: 몽글 정본(tools/lib/마스코트자산.js — 생김새 참고로만, 화면에 얹지 않는다)을 흰 바탕 한 장으로(투명 PNG는 참고가 안 먹는다 — 장부 S17).
 * - 격자 · 격자같음: 그림 지문(32×32 회색 칸 평균). 다시 렌더한 영상에서 같은 컷인지 견준다(미세한 인코딩 차이는 같은 컷으로).
 * ffmpeg 부르기는 바꿔 끼울 수 있다(시험은 가짜 실행기 — CI에는 ffmpeg가 없다).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { GPT검수, GPT아스트라검수, 아스트라모델인가, 아스트라계열인가, codex모델인자 } = require('./GPT검수모델.js');

const 뿌리 = path.resolve(__dirname, '..', '..');
const 도구머리 = 'Do not run any shell commands, do not open, create or edit any files and do not use any tools. Answer only from the text and images in this message.';

/* ── ffmpeg ─────────────────────────────────────────────────────────── */

function ffmpeg돌리기(args, { 바이트 = false, 시간 } = {}) {
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-v', 'error', ...args], {
    encoding: 바이트 ? 'buffer' : 'utf8',
    windowsHide: true,
    maxBuffer: 256 << 20,
    ...(Number.isFinite(시간) && 시간 > 0 ? { timeout: 시간 } : {}),
  });
  if (r.error) {
    if (r.error.code === 'ETIMEDOUT') throw new Error(`ffmpeg 시간 초과(${Math.round(시간 / 1000)}초)`);
    throw new Error(`ffmpeg를 못 불렀다: ${r.error.message}`);
  }
  if (r.status !== 0) throw new Error(`ffmpeg 실패: ${String(r.stderr || '').trim().split(/\r?\n/).slice(-2).join(' ')}`);
  return r.stdout;
}

function ffprobe돌리기(args) {
  const r = spawnSync('ffprobe', ['-v', 'error', ...args], { encoding: 'utf8', windowsHide: true });
  if (r.error) throw new Error(`ffprobe를 못 불렀다: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffprobe 실패: ${String(r.stderr || '').trim().split(/\r?\n/).pop()}`);
  return r.stdout;
}

/** 영상 정보 — fps(분수 풀어 씀) · 길이(초) · 너비 · 높이. */
function 영상정보(영상, 묻기 = ffprobe돌리기) {
  const j = JSON.parse(묻기(['-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate,width,height,duration,nb_frames:format=duration', '-of', 'json', 영상]));
  const s = (j.streams || [])[0] || {};
  const [a, b] = String(s.r_frame_rate || '30/1').split('/').map(Number);
  const fps = b ? a / b : a;
  const 길이 = Number(s.duration) || Number(j.format?.duration) || (Number(s.nb_frames) && fps ? Number(s.nb_frames) / fps : 0);
  return { fps: Number.isFinite(fps) && fps > 0 ? fps : 30, 길이, 너비: Number(s.width) || 0, 높이: Number(s.height) || 0 };
}

// drawtext 글꼴 — 맑은 고딕(한글 · 라틴)이 있으면 그것, 없으면 라틴 글꼴(칸 이름은 되도록 ASCII로 쓴다). 없으면 글 없이 붙인다
function 글꼴() {
  for (const f of ['C:/Windows/Fonts/malgun.ttf', 'C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf']) if (fs.existsSync(f)) return f;
  return null;
}
const 글꼴인자 = (f) => String(f).replace(/\\/g, '/').replace(/:/g, '\\:');
const 이름표 = (글, f = 글꼴()) => (f ? `,drawtext=fontfile='${글꼴인자(f)}':text='${String(글).replace(/[':\\]/g, '')}':x=12:y=12:fontsize=40:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=10` : '');

/** 영상에서 프레임 번호들을 한 번에 정확히 뽑는다 → Map(번호 → 그림 경로). 번호는 0부터(select n). */
function 프레임뽑기(영상, 번호들, 밖폴더, { 폭 = 540, 실행 = ffmpeg돌리기 } = {}) {
  const 고유 = [...new Set(번호들.map((n) => Math.max(0, Math.round(n))))].sort((a, b) => a - b);
  if (!고유.length) return new Map();
  fs.mkdirSync(밖폴더, { recursive: true });
  const 틀 = path.join(밖폴더, 'f_%03d.png');
  const 고르기 = 고유.map((n) => `eq(n\\,${n})`).join('+');
  실행(['-i', 영상, '-vf', `select='${고르기}',scale=${폭}:-2:flags=lanczos`, '-fps_mode', 'passthrough', '-start_number', '0', 틀]);
  return new Map(고유.map((n, i) => [n, path.join(밖폴더, `f_${String(i).padStart(3, '0')}.png`)]));
}

/** 칸 그림들을 열 수만큼 한 장으로 — 칸마다 이름표, 강조 칸은 빨간 테. xstack 레이아웃은 칸 크기가 같다고 본다. */
function 띠필터(칸수, { 열 = 4, 이름들 = [], 강조 = -1, 글꼴파일 = 글꼴() } = {}) {
  const 줄 = [];
  for (let i = 0; i < 칸수; i += 1) {
    const 테 = i === 강조 ? '0xFF3B30' : 'white';
    줄.push(`[${i}:v]format=rgb24${이름표(이름들[i] ?? '', 글꼴파일)},pad=iw+16:ih+16:8:8:color=${테}[c${i}]`);
  }
  if (칸수 === 1) return `${줄[0].replace(/\[c0\]$/, '[out]')}`;
  const 자리 = [];
  for (let i = 0; i < 칸수; i += 1) {
    const x = i % 열, y = Math.floor(i / 열);
    자리.push(`${x ? Array.from({ length: x }, (_, k) => `w${k}`).join('+') : '0'}_${y ? Array.from({ length: y }, (_, k) => `h${k * 열}`).join('+') : '0'}`);
  }
  줄.push(`${Array.from({ length: 칸수 }, (_, i) => `[c${i}]`).join('')}xstack=inputs=${칸수}:layout=${자리.join('|')}:fill=white[out]`);
  return 줄.join(';');
}

function 띠만들기(칸들, 밖파일, { 열 = 4, 이름들 = [], 강조 = -1, 실행 = ffmpeg돌리기 } = {}) {
  if (!칸들.length) throw new Error('띠에 넣을 칸이 없다');
  fs.mkdirSync(path.dirname(밖파일), { recursive: true });
  실행([...칸들.flatMap((f) => ['-i', f]), '-filter_complex', 띠필터(칸들.length, { 열, 이름들, 강조 }), '-map', '[out]', '-frames:v', '1', '-q:v', '2', 밖파일]);
  return 밖파일;
}

/** 몽글 정본 시트 — 정면 · 오른쪽 3/4 · 왼쪽 3/4를 흰 바탕 한 장으로(검사 기준일 뿐 화면에 쓰지 않는다). */
function 정본시트(밖파일, { 표정들 = ['본체', '우34', '좌34'], 칸 = 640, 실행 = ffmpeg돌리기, 경로 = null } = {}) {
  const 찾기 = 경로 || ((이름) => require('./마스코트자산.js').절대경로(이름));
  const 파일들 = 표정들.map(찾기);
  for (const f of 파일들) if (!fs.existsSync(f)) throw new Error(`몽글 정본 그림이 없다: ${f}`);
  const 안 = Math.round(칸 * 0.92);
  const 줄 = 파일들.map((_, i) => `[${i + 1}:v]scale=${안}:${안}:force_original_aspect_ratio=decrease[m${i}]`);
  let 앞 = '0:v';
  파일들.forEach((_, i) => { const 다음 = i === 파일들.length - 1 ? 'out' : `t${i}`; 줄.push(`[${앞}][m${i}]overlay=x=${i * 칸}+(${칸}-w)/2:y=(${칸}-h)/2[${다음}]`); 앞 = 다음; });
  fs.mkdirSync(path.dirname(밖파일), { recursive: true });
  실행(['-f', 'lavfi', '-i', `color=c=white:s=${칸 * 파일들.length}x${칸}:d=1`, ...파일들.flatMap((f) => ['-i', f]), '-filter_complex', 줄.join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '2', 밖파일]);
  return 밖파일;
}

/* ── 지문 ───────────────────────────────────────────────────────────── */

const 파일해시 = (f) => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');

/** 그림 지문 — 64×64 회색 칸 평균(4,096바이트)을 base64로(결과.json에만 — 공개 기록에는 파일 해시만). */
function 격자(파일, 실행 = ffmpeg돌리기) {
  const b = 실행(['-i', 파일, '-map', '0:v:0', '-vf', 'scale=64:64:flags=area,format=gray', '-frames:v', '1', '-f', 'rawvideo', '-'], { 바이트: true, 시간: 30_000 });
  const buf = Buffer.isBuffer(b) ? b : Buffer.from(b || '');
  if (buf.length !== 4096) throw new Error(`지문 크기가 이상하다(${buf.length}바이트): ${파일}`);
  return buf.toString('base64');
}

/** 64×64 회색 격자 지문(base64, 정확히 4,096바이트)인지 검증해 Buffer로 돌려준다. 아니면 null. */
function 격자버퍼(g) {
  if (typeof g !== 'string') return null;
  const s = g.trim();
  if (!s || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  const buf = Buffer.from(s, 'base64');
  if (buf.length !== 4096 || buf.toString('base64') !== s) return null;
  return buf;
}

/** 두 지문이 같은 컷인가 — 칸 차이의 최댓값 · 평균이 문턱 안. 같은 렌더를 다시 뽑으면 0, 글자 몇 px 옮김(11-07 처음쓰는ㅈ v3b→v3c 「both right!」)은 32×32에서 최대 7이라 문턱을 좁게 둔다 — 잘못 「다름」은 다시 볼 뿐이지만 잘못 「같음」은 고친 컷을 안 본다. */
function 격자같음(a, b, { 최대 = 4, 평균 = 0.35 } = {}) {
  if (!a || !b) return false;
  const x = Buffer.from(a, 'base64'), y = Buffer.from(b, 'base64');
  if (x.length !== y.length || !x.length) return false;
  let 큰 = 0, 합 = 0;
  for (let i = 0; i < x.length; i += 1) { const d = Math.abs(x[i] - y[i]); 합 += d; if (d > 큰) 큰 = d; }
  return 큰 <= 최대 && 합 / x.length <= 평균;
}

/** 두 64×64 격자 지문의 거리({ 평균차이, 최대차이, 상관 }) — 둘 중 하나라도 유효한 4,096바이트 base64가 아니면 null. */
function 격자거리(a, b) {
  const x = 격자버퍼(a), y = 격자버퍼(b);
  if (!x || !y) return null;
  const n = x.length;
  let 합 = 0, 최대차이 = 0, sx = 0, sy = 0, sx2 = 0, sy2 = 0, sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const xv = x[i], yv = y[i];
    const d = Math.abs(xv - yv);
    합 += d;
    if (d > 최대차이) 최대차이 = d;
    sx += xv; sy += yv;
    sx2 += xv * xv; sy2 += yv * yv; sxy += xv * yv;
  }
  const 평균차이 = 합 / n;
  const mx = sx / n, my = sy / n;
  const vx = sx2 / n - mx * mx, vy = sy2 / n - my * my;
  const 평탄 = 1e-6;
  let 상관;
  if (vx <= 평탄 && vy <= 평탄) 상관 = 평균차이 <= 1 ? 1 : 0;
  else if (vx <= 평탄 || vy <= 평탄) 상관 = 0;
  else 상관 = Math.max(-1, Math.min(1, (sxy / n - mx * my) / Math.sqrt(vx * vy)));
  return { 평균차이, 최대차이, 상관 };
}

/**
 * 같은 화면의 수정본(지적본 vs 고친 판)인지 64×64 격자 지문 거리로 가른다.
 * 2026-12-08 실제 화면 맹검 40회차 실측: 같은 화면 수정본은 평균차이 0.21~9.99 · 상관 0.702~0.998,
 * 서로 다른 어두운 화면끼리는 평균차이 10.01 · 상관 0.032, 비슷 구도의 다른 화면은 평균차이 31.59 · 상관 0.814로
 * 평균 <= 14 && 상관 >= 0.65에서 오탐 · 미탐 없이 갈린다.
 */
function 격자가까움(a, b, { 평균 = 14, 상관 = 0.65 } = {}) {
  if (!Number.isFinite(평균) || 평균 < 0 || !Number.isFinite(상관) || 상관 < -1 || 상관 > 1) return false;
  const d = 격자거리(a, b);
  return Boolean(d && d.평균차이 <= 평균 && d.상관 >= 상관);
}

/* ── GPT(구독 → 무료 API 크레딧) ────────────────────────────────────── */

/** 그림 파일을 base64 data URL로 — 형식은 확장자가 아니라 앞 바이트로 가른다(png · jpeg · webp만). */
function 그림자료(파일) {
  const 이름 = path.basename(파일);
  let b;
  try { b = fs.readFileSync(파일); } catch (e) { throw new Error(`그림을 읽지 못했다(${e.code || '오류'}): ${이름}`); }
  const 꼴 = b.subarray(0, 4).toString('latin1') === '\x89PNG' ? 'png'
    : b.subarray(0, 3).toString('latin1') === '\xff\xd8\xff' ? 'jpeg'
      : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : null;
  if (!꼴) throw new Error(`API로 보낼 수 없는 그림 형식이다(png · jpeg · webp만): ${이름}`);
  return `data:image/${꼴};base64,${b.toString('base64')}`;
}

/** codex계정이 구독 계정이 「모두 한도」라고 밝혔나 — 로그인 필요 · 이번에 실패가 섞였으면 아니다(lib/뜻검사GPT.js와 같은 기준, 12-03 GA1). */
function 구독모두한도(로그) {
  const 자리 = 로그.lastIndexOf('[codex계정] 쓸 수 있는 굽기 계정이 없다');
  const 판정글 = 자리 >= 0 ? 로그.slice(자리) : 로그.trim().slice(-600);
  return /\(모두 한도\)/.test(판정글) && !/로그인\s*필요|이번에 실패/.test(판정글);
}

/** 아스트라 모델은 Pro 구독 전용이라 무료 API 크레딧 2단계를 타지 않는다 — 막힘 결과를 돌려준다(GA1). */
const 아스트라API막힘 = (검수설정) => 아스트라모델인가(검수설정?.모델) || 아스트라계열인가(검수설정?.모델);
/** 받은 검수설정을 입구에서 불변 사본으로 고정한다 — 비동기 실행 중 호출자가 원본을 바꿔도 구독 · 한도 판정 · API 본문이 흔들리지 않는다(GA2). */
const 설정고정 = (검수설정) => Object.freeze({ 모델: String(검수설정?.모델 ?? GPT검수.모델), 추론: String(검수설정?.추론 ?? GPT검수.추론) });
/** 옛 · 비정본 아스트라(gpt-6.2-astra 따위)는 구독 · API 어느 쪽도 부르지 않고 실행 전에 거절한다(GA1). */
const 비정본아스트라인가 = (고정설정) => 아스트라계열인가(고정설정.모델) && !아스트라모델인가(고정설정.모델);
const 비정본아스트라결과 = (고정설정) => ({ 결과: '막힘', 답: '', 꼴: '부르기 실패', 첫줄: `옛·비정본 아스트라 모델(${고정설정.모델})은 쓸 수 없다 — 정본 아스트라 모델은 ${GPT아스트라검수.모델}이다`, 초: 0, 코드: 2 });
const 아스트라API막힘결과 = (시작) => ({ 결과: '막힘', 답: '', 꼴: '계정 없음', 첫줄: '구독 모두 한도 · 아스트라 모델은 Pro 구독 전용이라 무료 API 크레딧을 쓰지 않는다', 초: Math.round((Date.now() - 시작) / 1000), 코드: 3 });

/**
 * 2단계 — 무료 OpenAI API 크레딧으로 같은 글과 그림을 한 번 보낸다. 허용 목록 · 조직 상한 · 장부 · 조직 돌림은 오픈AI키.mjs의 문이 맡는다.
 * 아스트라 모델은 Pro 구독 전용이라 무료 API 크레딧 2단계를 타지 않으며, 비아스트라 모델만 2단계를 탄다.
 */
async function API묻기({ 그림들, 입력, 답파일, 남은시간, 시작, 메모, 물음간격ms, 알림, 검수설정 = GPT검수 }) {
  const 고정설정 = 설정고정(검수설정);
  if (비정본아스트라인가(고정설정)) return 비정본아스트라결과(고정설정);
  if (아스트라API막힘(고정설정)) return 아스트라API막힘결과(시작);
  const { 차례로부르기, 바탕주소, 가리기, 검수용도 } = await import('./오픈AI키.mjs');
  const 초 = () => Math.round((Date.now() - 시작) / 1000);
  try {
    const content = [{ type: 'input_text', text: 입력 }, ...그림들.map((f) => ({ type: 'input_image', image_url: 그림자료(f), detail: 'high' }))];
    const 몸 = JSON.stringify({ model: 고정설정.모델, reasoning: { effort: 고정설정.추론 }, input: [{ role: 'user', content }], text: { format: { type: 'text' } } });
    알림('GPT 구독 계정이 모두 한도 — 허용된 무료 OpenAI API 크레딧(용도 「검수」)으로 이어간다');
    const r = await 차례로부르기(() => ({ 주소: `${바탕주소()}/responses`, 몸, json: true }), {
      용도: 검수용도, 제한ms: 남은시간, 메모, 알림: (m) => 알림(가리기(m)), ...(물음간격ms != null ? { 물음간격ms } : {}),
    });
    const 답 = require('./뜻검사GPT.js').API응답글(r.답).trim();
    if (!답) throw new Error(`글 답이 비었다(${r.쓴키})`);
    // 받은 답은 크레딧을 쓴 것이라 파일에 못 적어도 버리지 않는다(부르는 쪽은 돌려준 답을 쓴다)
    try { fs.writeFileSync(답파일, 답); } catch (e) { 알림(`답 파일을 쓰지 못했다(${e.code || e.message}) — 받은 답은 그대로 돌려준다`); }
    return { 결과: '받음', 답, 초: 초(), 코드: 0, 경로: 'OpenAI API 크레딧', API크레딧: { 조직: r.쓴키, 어림USD: r.USD ?? r.어림USD, 정산: r.USD != null } };
  } catch (e) {
    return { 결과: '막힘', 답: '', 꼴: '계정 없음', 첫줄: `구독 모두 한도 · 무료 API 크레딧도 실패: ${가리기(e?.message ?? e).slice(0, 160)}`, 초: 초(), 코드: 3 };
  }
}

/**
 * GPT에게 그림 몇 장 + 글을 보여 답 글을 받는다. 1단계는 구독 Codex(돈 안 나감)이고, 구독 계정이 모두 한도일 때만 2단계로 무료 API 크레딧을 쓴다
 * (API크레딧허용: false나 SYNK_GPT_NO_API_CREDIT=1이면 쓰지 않는다). 로그인 필요나 다른 실패가 섞이면 잇지 않는다.
 * 모델과 추론은 GPT 검수와 같은 값(lib/GPT검수모델.js — 2026-12-12 「싹다 6.3 아스트라로」 — gpt-6.3-astra · high, 검수설정으로 바꿀 수 있다)을 -m · -c로 넘긴다. 넘기지 않으면 굽기 계정의 그림 굽기 설정을 탄다.
 * 아스트라 모델은 Pro 구독 전용이라 무료 API 크레딧 2단계를 타지 않으며, 비아스트라 모델만 2단계를 탄다.
 * → { 결과: '받음' | '막힘', 답, 꼴?, 첫줄?, 초, 코드, 경로?, API크레딧? }(뒤의 둘은 2단계로 받았을 때만). 꼴: 계정 없음(종료 3 — 굽기 계정이 모두 막힘 · 로그인 필요) · 답 없음 · 부르기 실패.
 */
async function GPT묻기({ 그림들 = [], 글, 답파일, 시간 = 15 * 60 * 1000, API크레딧허용 = true, 메모 = '그림눈 GPT 검수', 물음간격ms, 알림 = () => {}, 검수설정 = GPT검수 }) {
  const 고정설정 = 설정고정(검수설정);
  // 옛 · 비정본 아스트라는 답파일을 지우거나 구독을 부르기 전에 거절한다(GA1)
  if (비정본아스트라인가(고정설정)) return 비정본아스트라결과(고정설정);
  const 입력 = `${도구머리}\n\n(첨부 그림은 이 순서로 붙였다: ${그림들.map((f) => path.basename(f)).join(', ') || '없음'})\n\n${글}`;
  const 시작 = Date.now();
  const { 로그, ...구독 } = await 구독묻기({ 그림들, 입력, 답파일, 시간, 시작, 검수설정: 고정설정 });
  if (구독.코드 !== 3 || !API크레딧허용 || process.env.SYNK_GPT_NO_API_CREDIT === '1' || !구독모두한도(로그)) return 구독;
  // 가짜 OpenAI 서버를 주지 않은 시험은 실제 보안 폴더를 건드리지 않고 구독 결과로 끝낸다
  if (process.env.NODE_TEST_CONTEXT && !process.env.SYNK_OPENAI_BASE) return 구독;
  // 아스트라 모델은 Pro 구독 전용 — 무료 OpenAI API 크레딧(차례로부르기)을 절대 부르지 않는다(GA1)
  if (아스트라API막힘(고정설정)) return 아스트라API막힘결과(시작);
  // 구독 돌림이 시간을 거의 다 썼으면 새 시간을 임의로 주지 않는다 — API를 부르지 않고 시간 넘김으로 끝낸다(12-03 GA5)
  const 남은시간 = 시간 - (Date.now() - 시작);
  if (남은시간 <= API최소남은시간ms) {
    return { 결과: '막힘', 답: '', 꼴: '답 없음', 첫줄: '시간 넘김(구독 한도 뒤 API 대체 시간 부족)', 초: Math.round((Date.now() - 시작) / 1000), 코드: 3 };
  }
  return API묻기({ 그림들, 입력, 답파일, 남은시간, 시작, 메모, 물음간격ms, 알림, 검수설정: 고정설정 });
}
const API최소남은시간ms = 5_000;

/** 1단계 — 구독 계정 돌림으로 한 번 부른다. GPT묻기의 결과에 codex계정 출력의 끝(로그)을 붙여 돌려준다. */
function 구독묻기({ 그림들, 입력, 답파일, 시간, 시작, 검수설정 = GPT검수 }) {
  const { 구독키지우기 } = require('../codex계정.js');
  const 돌림 = process.env.SYNK_CODEX_ROTATE || path.join(뿌리, 'tools', 'codex계정.js');
  const 작업 = fs.mkdtempSync(path.join(os.tmpdir(), 'gpt-eye-'));
  fs.mkdirSync(path.dirname(답파일), { recursive: true });
  try { fs.rmSync(답파일, { force: true }); } catch { /* 없다 */ }
  const 인자 = [돌림, 'exec', '--skip-git-repo-check', '-C', 작업, '-s', 'read-only', ...codex모델인자(검수설정), ...그림들.flatMap((f) => ['-i', path.resolve(f)]), '-o', 답파일, '-'];
  return new Promise((resolve) => {
    const c = spawn(process.execPath, 인자, { windowsHide: true, env: 구독키지우기({ ...process.env }) });
    let 로그 = '', 끝남 = false;
    const 담기 = (d) => { 로그 = (로그 + d).slice(-16384); };
    // 글자가 조각 사이에서 깨지면 「모두 한도」 안내를 못 읽는다
    c.stdout.setEncoding('utf8').on('data', 담기);
    c.stderr.setEncoding('utf8').on('data', 담기);
    const 타이머 = setTimeout(() => { if (!끝남) { 로그 += '\n[그림눈] 시간 넘김 — 끔'; if (process.platform === 'win32') spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else c.kill(); } }, 시간);
    const 끝 = (code) => {
      if (끝남) return; 끝남 = true; clearTimeout(타이머);
      try { fs.rmSync(작업, { recursive: true, force: true }); } catch { /* 남겨도 된다 */ }
      const 초 = Math.round((Date.now() - 시작) / 1000);
      const 답 = fs.existsSync(답파일) ? fs.readFileSync(답파일, 'utf8').trim() : '';
      if (code === 0 && 답) return resolve({ 결과: '받음', 답, 초, 코드: code, 로그 });
      const 끝줄 = 로그.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).filter((l) => !/^\s*(tokens used|codex|user|thinking)\b/i.test(l)).pop() || '';
      const 꼴 = code === 3 ? '계정 없음' : 답 || code === 0 ? '답 없음' : /시간 넘김/.test(로그) ? '답 없음' : '부르기 실패';
      resolve({ 결과: '막힘', 답, 꼴, 첫줄: (/시간 넘김/.test(로그) ? '시간 넘김' : 끝줄).slice(0, 200) || `종료 ${code}`, 초, 코드: code, 로그 });
    };
    c.on('error', (e) => { 로그 += `\n${e.message}`; 끝(1); });
    c.on('close', (code) => 끝(code ?? 1));
    c.stdin.on('error', () => { /* 자식이 먼저 끝나면 EPIPE — 종료 코드로 가른다 */ });
    c.stdin.end(입력);
  });
}

module.exports = { ffmpeg돌리기, ffprobe돌리기, 영상정보, 프레임뽑기, 띠필터, 띠만들기, 정본시트, 파일해시, 격자, 격자버퍼, 격자같음, 격자거리, 격자가까움, GPT묻기, 도구머리, 글꼴 };
