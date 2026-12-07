#!/usr/bin/env node
'use strict';
/* 첫 3초 무음 관문과 해당 편 자료 도착지 링크 점검(2026-12-07, Track B).
 *
 * 12-04 개편: synkbrief · yuhobuilds는 「축 ① 1초 시각 전후 변화」 · 「축 ② 실제 AI 사건 · 경험담」에 더해
 * 「첫 3초 무음 관문」과 「빈손 끝 금지(해당 편 자료 PDF · 프롬프트 도착지)」를 약속했다. 3자 검수(아스트라 P1)에서 굳힌 것:
 *   1. 무음 이해 시험은 완전 블라인드다 — 소리 · 대본(말.txt) · 기획 · 정답 없이 첫 3초 그림만 주고 「무엇이 어떻게 바뀌었나」를 묻는다.
 *   2. 0초↔1초 화소 변화량은 설명용 진단 수치다. 번쩍이기만 해도 커지니 「크면 합격」으로 쓰지 않는다.
 *   3. 다른 편의 synk.im/brief/<슬러그>를 복사해 붙인 실수와 빈손 끝은 기계로 잡는다.
 *
 *   node tools/lib/첫3초무음관문.js <영상.mp4> [--편 <편 폴더>] [--브랜드 synkbrief|yuhobuilds] [--밖 <폴더>] [--json]
 *   node tools/lib/첫3초무음관문.js --링크만 <편 폴더> [--json]
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');

const 대상브랜드 = new Set(['synkbrief', 'yuhobuilds']);
const 시점들 = [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
const 세로칸 = { w: 390, h: 694 };
const 가로칸 = { w: 480, h: 270 };
const 작은폭 = 180;
const 진단칸 = { 세로: { w: 90, h: 160 }, 가로: { w: 160, h: 90 } };
const 화소문턱 = 24; // 0~255 회색조에서 이만큼 넘게 달라진 화소를 「바뀐 화소」로 센다
const 어두움문턱 = 32;
const 정지문턱 = 0.04;
const 안내 = '화소 변화량은 설명용 진단 수치이며, 실제 이해 여부는 기획을 모르는 무음 이해 질문 답으로 판정한다';
const FONT_FILE = 'C:/Windows/Fonts/arial.ttf';

function ffmpeg(args, what, opts = {}) {
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.error) throw new Error(`ffmpeg 실행 실패(${what}): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg 실패(${what}): ` + String(r.stderr || '').trim().split('\n').slice(-2).join(' '));
  return r;
}

// 초당 장 수 — 「24000/1001」 같은 분수 · 「0/0」(모름)을 푼다. 못 읽으면 null
function fps풀기(v) {
  const m = /^\s*(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*$/.exec(String(v ?? ''));
  if (!m) return null;
  const n = Number(m[1]), d = m[2] === undefined ? 1 : Number(m[2]);
  const f = d > 0 ? n / d : NaN;
  return Number.isFinite(f) && f > 0 && f < 1000 ? f : null;
}

// duration은 파일(형식) 길이, videoDuration은 영상 트랙 길이(형식 길이를 넘지 않게) — 영상 트랙이 소리보다 먼저 끝나는 MP4
// (영상 2.75초 + 소리 3.0초)에서 끝 장면을 영상 밖에서 찍지 않게 한다(12-07 2차 교차 검수 P1)
function probe(video) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate,r_frame_rate,duration:format=duration', '-of', 'json', video],
    { encoding: 'utf8', windowsHide: true });
  let info = null;
  try { info = JSON.parse(String(r.stdout)); } catch { /* 아래에서 멈춘다 */ }
  const sec = Number(info?.format?.duration);
  const s = info?.streams?.[0] || {};
  if (r.status !== 0 || !(sec > 0)) throw new Error('ffprobe로 길이를 못 읽었다: ' + String(r.stderr || '').trim());
  const fps = fps풀기(s.avg_frame_rate) || fps풀기(s.r_frame_rate) || 24;
  const 트랙 = Number(s.duration);
  const videoDuration = Number.isFinite(트랙) && 트랙 > 0 ? Math.min(트랙, sec) : sec;
  return { duration: sec, videoDuration, width: Number(s.width) || 0, height: Number(s.height) || 0, landscape: Number(s.width) > Number(s.height), fps };
}

const 초글 = (t) => `${t.toFixed(1)}s`;

// 영상 안에서 찍을 시점 — 끝 프레임을 넘지 않게 마지막은 길이보다 조금 앞에서 찍는다.
// 24fps 3.000초 영상의 마지막 프레임은 2.958초에 시작하므로 0.04초 여유로는 빈 프레임이 났다 — 1.5장 또는 0.08초 중 큰 만큼 당긴다(12-07 교차 검수 P1).
function 찍을시점(duration, 끝 = Math.min(3, duration), fps = 24) {
  const 여유 = Math.max(0.08, 1.5 / Math.max(1, Number(fps) || 24));
  const out = 시점들.filter((t) => t <= 끝 + 1e-9).map((t) => ({ t, at: Math.max(0, Math.min(t, duration - 여유)) }));
  if (!out.length) out.push({ t: 0, at: 0 });
  return out;
}

// 한 시점을 찍되, 끝 부근(at > 0)에서 빈 프레임 · 실패가 나면 0.12초 앞, 그래도 안 되면 끝에서 0.05초 앞(-sseof)으로 한 번씩 더 찍는다
function 끝폴백찍기(at, 시도, what) {
  const 판들 = [['-ss', at.toFixed(3)]];
  if (at > 0) 판들.push(['-ss', Math.max(0, at - 0.12).toFixed(3)], ['-sseof', '-0.05']);
  let 오류 = null;
  for (const 앞 of 판들) {
    try {
      const r = 시도(앞);
      if (r) return r;
    } catch (e) { 오류 = e; }
  }
  throw 오류 || new Error(`${what}을 못 찍었다(빈 프레임)`);
}

// 회색조 작은 프레임 한 장(진단용) → Buffer
function 회색프레임(video, at, cell) {
  const n = cell.w * cell.h;
  let 마지막길이 = 0;
  try {
    return 끝폴백찍기(at, (앞) => {
      const r = ffmpeg([...앞, '-i', video, '-frames:v', '1', '-vf', `scale=${cell.w}:${cell.h},format=gray`, '-f', 'rawvideo', 'pipe:1'], `${초글(at)} 진단 프레임`);
      const buf = Buffer.from(r.stdout || []);
      마지막길이 = buf.length;
      return buf.length >= n ? buf.subarray(0, n) : null;
    }, `${초글(at)} 진단 프레임`);
  } catch (e) {
    if (/빈 프레임/.test(String(e.message))) throw new Error(`${초글(at)} 진단 프레임을 못 읽었다(${마지막길이}바이트)`);
    throw e;
  }
}

function 밝기대비(buf) {
  let sum = 0;
  for (const v of buf) sum += v;
  const mean = sum / buf.length;
  let sq = 0;
  for (const v of buf) sq += (v - mean) ** 2;
  return { 밝기: Math.round(mean * 10) / 10, 대비: Math.round(Math.sqrt(sq / buf.length) * 10) / 10 };
}

function 변화비율(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 화소문턱) n += 1;
  return Math.round((n / a.length) * 1000) / 1000;
}

function 시트묶기(video, shots, cellFilter, out, cols, 라벨) {
  const tmp = fs.mkdtempSync(path.join(path.dirname(out), '.첫3초-'));
  const 글꼴 = 라벨 && fs.existsSync(FONT_FILE) ? "C\\:/Windows/Fonts/arial.ttf" : null;
  try {
    shots.forEach((s, i) => {
      const vf = 글꼴
        ? `${cellFilter},drawtext=fontfile='${글꼴}':text='${초글(s.t)}':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=5`
        : cellFilter;
      const png = path.join(tmp, `${String(i).padStart(3, '0')}.png`);
      끝폴백찍기(s.at, (앞) => {
        fs.rmSync(png, { force: true });
        ffmpeg([...앞, '-i', video, '-frames:v', '1', '-vf', vf, png], `${초글(s.t)} 장면`);
        return fs.existsSync(png) && fs.statSync(png).size > 0 ? png : null;
      }, `${초글(s.t)} 장면`);
    });
    const c = Math.min(cols, shots.length);
    const rows = Math.ceil(shots.length / c);
    ffmpeg(['-i', path.join(tmp, '%03d.png'), '-frames:v', '1', '-vf', `tile=${c}x${rows}:nb_frames=${shots.length}:padding=6:color=white`, '-q:v', '3', out], '시트 묶기');
    return out;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * 첫 3초 무음 재료 — 무음 클립 · 휴대폰 크기 시트 · 폭 180px 작은 시트 · 진단 JSON.
 * @returns {{ 영상, 클립, 시트, 작은시트, 진단파일, 길이, 끝, 가로, 시점, 밝기, 대비, 변화0_1, 변화0_2, 변화0_3, 어두움의심, 정지의심, 경고, 안내 }}
 */
function 무음첫3초만들기(videoPath, outDir, opts = {}) {
  const video = path.resolve(videoPath);
  const out = path.resolve(outDir);
  fs.mkdirSync(out, { recursive: true });
  const info = opts.info || probe(video);
  const 영상길이 = Number(info.videoDuration) > 0 ? Math.min(Number(info.videoDuration), Number(info.duration) || Infinity) : info.duration;
  const fps = info.fps || 24;
  // 무음 클립을 먼저 만들고, 시트 · 작은 시트 · 진단 프레임은 모두 이 클립에서 찍는다(12-07 2차 교차 검수 P1 · P2).
  // ① 영상 트랙이 소리보다 먼저 끝나도(영상 2.75초 + 소리 3.0초) 클립 길이 안에서만 찍고,
  // ② 프레임 간격이 들쭉날쭉한(VFR) 긴 영상에서 3초 근처를 찍다 4초 프레임이 새어 들어오는 일이 없다 — 클립에는 3초 뒤 프레임이 없다.
  // fps 필터로 고른 간격(CFR)으로 다시 찍어, 드문드문한 VFR 원본도 클립 끝까지 프레임이 채워진다.
  const 끝 = Math.min(3, 영상길이);
  const 클립fps = Math.min(60, Math.max(12, fps));
  const 클립 = path.join(out, '첫3초_무음.mp4');
  // -map_metadata -1: 원본 MP4의 title 같은 태그(편 제목이 들어 있을 수 있다)를 블라인드 클립에 옮기지 않는다(12-07 3차 교차 검수 P1)
  ffmpeg(['-ss', '0', '-i', video, '-t', 끝.toFixed(3), '-map_metadata', '-1', '-an', '-vf', `fps=${클립fps},scale=trunc(iw/2)*2:trunc(ih/2)*2`, '-c:v', 'libx264', '-preset', 'veryfast',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 클립], '무음 클립');
  const 클립정보 = probe(클립);
  const 클립길이 = Math.min(클립정보.videoDuration || 클립정보.duration, 클립정보.duration);

  // 칸 이름(초)은 끝까지, 실제 찍는 자리는 클립 길이 안 — 인코딩이 몇 ms 짧게 끝나도 3.0초 칸을 잃지 않는다
  const shots = 찍을시점(클립길이, Math.min(끝, 클립길이 + 0.05), 클립fps);
  const cell = info.landscape ? 가로칸 : 세로칸;
  const 시트 = 시트묶기(클립, shots, `scale=${cell.w}:${cell.h}`, path.join(out, '첫3초_무음_시트.jpg'), 4, true);
  const 작은시트 = 시트묶기(클립, shots, `scale=${작은폭}:-2`, path.join(out, '첫3초_작은화면.jpg'), shots.length, false);

  const dcell = info.landscape ? 진단칸.가로 : 진단칸.세로;
  const 프레임 = shots.map((s) => ({ t: s.t, buf: 회색프레임(클립, s.at, dcell) }));
  const 시점 = 프레임.map((f) => ({ 초: f.t, ...밝기대비(f.buf) }));
  const 가까운 = (t) => 프레임.reduce((best, f) => (Math.abs(f.t - t) < Math.abs(best.t - t) ? f : best), 프레임[0]);
  const 변화 = (t) => (프레임.length > 1 ? 변화비율(프레임[0].buf, 가까운(Math.min(t, 3)).buf) : 0);
  const 앞 = 시점.filter((x) => x.초 < 1 - 1e-9);
  const 앞밝기 = (앞.length ? 앞 : 시점.slice(0, 1)).reduce((s, x) => s + x.밝기, 0) / Math.max(1, 앞.length || 1);
  const 진단 = {
    영상: video,
    길이: Math.round(info.duration * 1000) / 1000,
    끝: Math.round(Math.min(끝, 클립길이 + 0.05) * 1000) / 1000,
    클립길이: Math.round(클립길이 * 1000) / 1000,
    가로: info.landscape,
    클립,
    시트,
    작은시트,
    시점,
    밝기: Object.fromEntries(시점.map((x) => [초글(x.초), x.밝기])),
    대비: Object.fromEntries(시점.map((x) => [초글(x.초), x.대비])),
    변화0_1: 변화(1),
    변화0_2: 변화(2),
    변화0_3: 변화(3),
    앞1초밝기: Math.round(앞밝기 * 10) / 10,
    어두움의심: 앞밝기 < 어두움문턱,
    정지의심: false,
    경고: [],
    안내,
  };
  진단.정지의심 = 진단.변화0_2 < 정지문턱;
  if (진단.어두움의심) 진단.경고.push(`0~1초 평균 밝기 ${진단.앞1초밝기}(${어두움문턱} 아래) — 어두운 시작이라 피드에서 빈 화면으로 보일 수 있다`);
  if (진단.정지의심) 진단.경고.push(`0초↔2초 화소 변화 ${(진단.변화0_2 * 100).toFixed(1)}%(${정지문턱 * 100}% 아래) — 거의 멈춘 시작일 수 있다`);
  진단.진단파일 = path.join(out, '첫3초_진단.json');
  // 디스크에 남기는 진단에는 절대 경로 · 편 폴더 이름 · 원본 파일 이름을 쓰지 않는다 — 시험관이 같은 폴더를 열어도 사용자 홈 · 편 이름이 드러나지 않게(12-07 교차 검수 P1).
  // 영상 칸은 파일 이름 길이 · 내용과 상관없이 늘 중립값 「영상.mp4」다 — 「눈사람.mp4」처럼 짧은 편 제목도 새지 않게(12-07 2차 교차 검수 P1).
  // 돌려주는 객체는 기존 호출자를 위해 전체 경로를 그대로 둔다.
  const 저장 = { ...진단, 영상: 중립영상이름, 클립: path.basename(클립), 시트: path.basename(시트), 작은시트: path.basename(작은시트) };
  delete 저장.진단파일;
  fs.writeFileSync(진단.진단파일, JSON.stringify(저장, null, 2) + '\n');
  return 진단;
}

const 중립영상이름 = '영상.mp4';

// (옛 도움 함수 — 진단 JSON은 이제 늘 중립영상이름을 쓴다) 영상 파일 이름만 — 파일 이름에 편 폴더 이름이 들어 있으면(예: synkbrief_아이그림_20261206.mp4) 확장자만 남긴다
function 영상파일이름(video) {
  const 이름 = path.basename(video);
  const 줄기 = path.basename(video, path.extname(video));
  const 위들 = path.dirname(video).split(/[\\/]/).filter(Boolean).slice(-3).map(소문자);
  const 편꼴 = /^[^_]+_.+_\d{8}$/u.test(줄기);
  const 겹침 = 위들.some((d) => d.length >= 4 && (소문자(줄기).includes(d) || d.includes(소문자(줄기)) && 줄기.length >= 4));
  return 편꼴 || 겹침 ? `영상${path.extname(video)}` : 이름;
}

// 블라인드 재료만 두는 하위 폴더 — 말.txt · 질문.md · 자료링크_점검.json과 섞이지 않게(12-07 2차 교차 검수 P1)
const 블라인드폴더 = '무음블라인드';
const 파일이름만 = (p, 기본) => String(p || 기본).split(/[\\/]/).filter(Boolean).pop() || 기본;

/**
 * 완전 블라인드 질문 — 기획 · 대본 · 정답을 넣지 않는다. 받는 인자도 그림 경로 · 길이 · 브랜드뿐이다.
 */
function 무음질문만들기({ brand, sheet, smallSheet, durationSec } = {}) {
  const 곳 = 대상브랜드.has(brand) ? '인스타 릴스 · 유튜브 쇼츠' : '짧은 영상';
  const 길이 = Number(durationSec) > 0 ? Math.min(3, Number(durationSec)) : 3;
  return [
    '# 첫 3초 무음 이해 질문',
    '',
    `너는 ${곳} 피드를 소리를 끈 채 넘기다가 이 영상의 첫 ${길이.toFixed(1)}초를 처음 본 사람이다. 이 계정도, 만든 사람도, 영상의 배경도 모른다.`,
    `소리 · 대본 · 설명은 주지 않는다. 이 질문 파일과 같은 폴더(${블라인드폴더})에 있는 아래 그림 두 장만 Read 도구로 열어 보고 답해라. 위 폴더나 다른 파일 · 폴더 · 인터넷은 보지 마라.`,
    '',
    `- 휴대폰 크기 장면 묶음: ${파일이름만(sheet, '첫3초_무음_시트.jpg')} — 0초부터 0.5초마다 찍은 장면이다. 칸 왼쪽 위 숫자가 영상의 초이고, 왼쪽에서 오른쪽, 위에서 아래 순서다.`,
    `- 작은 화면 묶음: ${파일이름만(smallSheet, '첫3초_작은화면.jpg')} — 같은 장면을 피드에서 스쳐 보는 크기(폭 180px)로 줄였다.`,
    '',
    '한국어로, 아래 양식 그대로 답해라(전체 400자 안팎). 짐작해서 채우지 말고, 모르면 모른다고 써라.',
    '1. 소리 없이 이 첫 3초만 보고, 화면에서 무엇이 어떻게 바뀌었는지(또는 무슨 사건이 벌어졌는지) 한 문장으로. 알 수 없으면 「모름」.',
    '2. 0초에서 2초 사이에 변화나 사건이 휴대폰 화면에서 차지하는 비중이 한눈에 들어올 만큼 충분한가 — 「충분함」 / 「작음」 / 「글자만 보임」과 한 줄 까닭.',
    '3. 작은 화면 묶음에서 핵심 글자나 피사체가 바로 읽히는가 — 「읽힘」 / 「작거나 어두워 안 읽힘」과 구체적인 대상.',
    '4. 인스타 릴스 · 유튜브 쇼츠 피드를 소리 끄고 넘기다 이 3초를 보면 멈추겠는가 — 「멈춤」 / 「넘김」과 한 줄 까닭.',
    '5. 이 첫 3초만 보고 떠오른 기대(다음에 무엇을 보여 줄 것 같은가) 한 줄.',
    '',
  ].join('\n');
}

// ---------------- 자료 도착지 링크 점검 ----------------

function 읽기(file) {
  try { return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; }
}

// JSON 안의 글 값을 모두 모은다(키도 함께 — 키워드 DM 설정 키를 찾으려고)
function 글모으기(v, out = [], key = '') {
  if (typeof v === 'string') out.push({ key, text: v });
  else if (Array.isArray(v)) v.forEach((x) => 글모으기(x, out, key));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) 글모으기(x, out, k);
  return out;
}

// ---- SYNK 도착지 주소 찾기(12-07 2차 교차 검수 P1) ----
// 1) 스킴이 있는 전체 주소는 new URL()로 풀어 실제 호스트가 synk.im · www.synk.im(경로 /brief · /prompts)이나
//    blog.naver.com · m.blog.naver.com(경로 /synkshift · /shiftclass)일 때만 인정한다. https://example.com/?next=(synk.im/brief/이번편)처럼
//    다른 호스트 주소의 경로 · 쿼리에 낀 글은 SYNK 주소가 아니다.
// 2) 스킴 없는 맨 주소(synk.im/brief/… · blog.naver.com/synkshift/…)는 글에서 전체 주소를 모두 공백으로 지운 뒤 남은 평문에서만,
//    호스트 경계(앞 글자가 낱말 · 점 · 빗금 · @ · 하이픈이 아니고 같은 덩어리 앞쪽에 / = ? & %가 없는 자리)로 찾는다.
// 전체 주소는 괄호가 중간에 있어도 끊지 않고 한 덩어리로 잡은 뒤(https://example.com/?note=(자료)&next=https://synk.im/… 전체가 example.com 주소),
// 끝 문장부호와 짝 없는 닫는 괄호만 끝에서 벗긴다(12-07 3차 교차 검수 P1)
const 전체주소 = /https?:\/\/[^\s"'`<>「」『』，。、]+/giu;
const 짝괄호 = { ')': '(', ']': '[', '}': '{' };
function 주소끝다듬기(s) {
  let x = s;
  for (;;) {
    const 끝글 = x.slice(-1);
    if (/[.,…!！?？:;]/u.test(끝글)) { x = x.slice(0, -1); continue; }
    const 여는 = 짝괄호[끝글];
    if (여는 && x.split(여는).length < x.split(끝글).length) { x = x.slice(0, -1); continue; }
    return x;
  }
}
const 전체주소지우개 = /https?:\/\/\S+/giu;
const 맨주소 = /(?<![\w.\/@:-])(?<![^\s"'`<>「」『』]*[\/=?&%][^\s"'`<>「」『』]*)(?:www\.|m\.)?((?:synk\.im\/(?:brief|prompts)|blog\.naver\.com\/(?:synkshift|shiftclass))(?![A-Za-z0-9_-])(?:[\/?#][^\s"'`<>)\]」』，。、]*)?)/giu;
const 끝문장부호 = /[.,…!！?？:;。、，)\]}」』]+$/u;
const 시냅호스트 = new Set(['synk.im', 'www.synk.im']);
const 블로그호스트 = new Set(['blog.naver.com', 'm.blog.naver.com']);

function 주소갈래(host, 경로) {
  const h = 소문자(host);
  const m = /^\/([^/?#]+)(?:[/?#]|$)/.exec(경로 || '');
  const 첫 = m ? 소문자(m[1]) : '';
  if (시냅호스트.has(h) && (첫 === 'brief' || 첫 === 'prompts')) return 첫;
  if (블로그호스트.has(h) && (첫 === 'synkshift' || 첫 === 'shiftclass')) return 'blog';
  return null;
}

// 글 → [{ 원문, 본(스킴 · www. · m. 뺀 주소), 갈래: 'brief'|'prompts'|'blog', 슬러그 }]
function 주소찾기(text) {
  const 글 = String(text || '');
  const out = [];
  const 슬러그칸 = (본) => { const m = /^[^/]+\/brief(?=[/?#]|$)(.*)$/iu.exec(본); return m ? 슬러그풀기(m[1]) : ''; };
  for (const m of 글.matchAll(전체주소)) {
    const 원문 = 주소끝다듬기(m[0]);
    let u;
    try { u = new URL(원문); } catch { continue; }
    let 경로 = u.pathname;
    try { 경로 = decodeURIComponent(경로); } catch { /* 그대로 */ }
    const 갈래 = 주소갈래(u.hostname, 경로);
    if (!갈래) continue;
    const 본 = 원문.replace(/^https?:\/\/(?:www\.|m\.)?/iu, '');
    // 슬러그는 원문 대신 new URL()이 정규화한 경로에서 뽑는다 — synk.im/brief/이번편/../지난편_20261206은 실제로 /brief/지난편_20261206이다(12-07 3차 교차 검수 P1)
    out.push({ 원문, 본, 갈래, 슬러그: 갈래 === 'brief' ? 슬러그칸(`${u.hostname}${u.pathname}`) : '' });
  }
  const 평문 = 글.replace(전체주소지우개, (x) => ' '.repeat(x.length));
  for (const m of 평문.matchAll(맨주소)) {
    const 본 = m[1].replace(끝문장부호, '');
    const 원문 = m[0].replace(끝문장부호, '');
    const 갈래 = /^synk\.im\/brief/iu.test(본) ? 'brief' : /^synk\.im\/prompts/iu.test(본) ? 'prompts' : 'blog';
    out.push({ 원문, 본, 갈래, 슬러그: 갈래 === 'brief' ? 슬러그칸(본) : '' });
  }
  return out;
}

// 꺼짐을 뜻하는 값 — 밖글의 키워드 DM 칸과 준비.json 구조화 설정 양쪽이 같은 상수를 쓴다(12-07 2차 교차 검수 P1)
const 끈값 = /^(없음|false|끔|off|no|0|사용안함|안함|아니오)$/i;
const 키워드DM키 = /^(키워드\s*DM|키워드디엠|keyword_?dm|dm_?keyword|dmKeyword|keywordDm|댓글키워드)$/i;
const 키워드DM글 = /댓글(?:에|로|란에)?\s*[「"'“『]?[^\s」"'”』]{1,16}[」"'”』]?\s*(?:이?라고|를?\s*남기|를?\s*달|적어|써\s*주)[^\n]{0,30}(?:DM|디엠|보내|드려|드릴)/u;
const 공유글 = /(\[붙이는 한 줄\]|\[따라 하는 순서\]|(?:아래|설명란|캡션|고정 댓글|프로필 링크)[^\n]{0,24}(?:한 줄|순서|자료|프롬프트|PDF|저장|복사))/u;

function 슬러그풀기(raw) {
  let s = String(raw || '').replace(/[#?].*$/, '').replace(/[.。…!！]+$/u, '');
  try { s = decodeURIComponent(s); } catch { /* 그대로 */ }
  return s.split('/').filter(Boolean)[0] || '';
}

function 편이름풀기(folder) {
  const m = /^[^_]+_(.+?)(?:_([a-z]{2}))?_(\d{8})$/u.exec(folder);
  return m ? { 이름: m[1], 날짜: m[3] } : { 이름: null, 날짜: (/(\d{8})/.exec(folder) || [])[1] || null };
}

const 소문자 = (s) => String(s || '').toLowerCase();

// 편 폴더의 사람에게 보이는 글(캡션 · 원고 · 게시글)과 준비.json · 기획.md를 모은다
function 편글모으기(episodeDir) {
  const 게시 = path.join(episodeDir, '게시');
  const 묶음 = []; // { 파일, 종류: '본문'|'준비'|'기획', text, key }
  const rel = (f) => path.relative(episodeDir, f).split(path.sep).join('/');
  const 준비원문 = 읽기(path.join(게시, '준비.json'));
  let 준비 = null;
  if (준비원문 !== null) {
    try { 준비 = JSON.parse(준비원문); } catch { 준비 = null; }
    for (const x of 준비 ? 글모으기(준비) : [{ key: '', text: 준비원문 }]) 묶음.push({ 파일: '게시/준비.json', 종류: '준비', ...x });
  }
  const 원고들 = [path.join(게시, '원고.json')];
  try {
    for (const d of fs.readdirSync(게시, { withFileTypes: true })) if (d.isDirectory()) 원고들.push(path.join(게시, d.name, '원고.json'));
  } catch { /* 게시 폴더 없음 */ }
  for (const f of 원고들) {
    const 원문 = 읽기(f);
    if (원문 === null) continue;
    let j = null;
    try { j = JSON.parse(원문); } catch { j = null; }
    for (const x of j ? 글모으기(j) : [{ key: '', text: 원문 }]) 묶음.push({ 파일: rel(f), 종류: '본문', ...x });
  }
  for (const f of [path.join(episodeDir, '게시글.md'), path.join(게시, '게시글.md')]) {
    const 원문 = 읽기(f);
    if (원문 !== null) 묶음.push({ 파일: rel(f), 종류: '본문', key: '', text: 원문 });
  }
  const 기획 = 읽기(path.join(episodeDir, '기획.md'));
  if (기획 !== null) 묶음.push({ 파일: '기획.md', 종류: '기획', key: '', text: 기획 });
  return { 묶음, 준비 };
}

function 브리프슬러그들(묶음) {
  const out = [];
  for (const x of 묶음) {
    for (const a of 주소찾기(x.text)) if (a.갈래 === 'brief') out.push({ 파일: x.파일, 종류: x.종류, 주소: a.원문, 슬러그: a.슬러그 });
  }
  return out;
}

// 자료.json이 선언한 브리프 슬러그 — 주소 · url 칸의 브리프 주소와 슬러그 · slug 칸 값
function 자료슬러그들(자료) {
  const out = [];
  if (!자료 || typeof 자료 !== 'object') return out;
  for (const 값 of [자료.주소, 자료.url]) {
    if (typeof 값 !== 'string') continue;
    for (const a of 주소찾기(값)) if (a.갈래 === 'brief' && a.슬러그) out.push(a.슬러그);
  }
  for (const 값 of [자료.슬러그, 자료.slug]) if (typeof 값 === 'string' && 값.trim()) out.push(값.trim());
  return out;
}

// 같은 폴더의 다른 편들 — 이름 · 폴더명과, 그 편 본문 · 준비.json · 자료.json이 쓰는 브리프 슬러그
// 슬러그주인은 그 슬러그를 쓰는 다른 편 폴더 전부(날짜 없는 별칭을 지난 편이 이미 쓰는지 볼 때 같은 날 편을 빼려고)
function 다른편표(episodeDir, opts) {
  if (opts.다른편 === false) return { 이름: new Map(), 슬러그: new Map(), 슬러그주인: new Map() };
  const base = opts.형제폴더 ? path.resolve(opts.형제폴더) : path.dirname(episodeDir);
  const self = path.basename(episodeDir);
  const 이름 = new Map();
  const 슬러그 = new Map();
  const 슬러그주인 = new Map();
  const 올리기 = (raw, name) => {
    const low = 소문자(String(raw || '').trim());
    if (!low) return;
    if (!슬러그.has(low)) 슬러그.set(low, name);
    if (!슬러그주인.has(low)) 슬러그주인.set(low, new Set());
    슬러그주인.get(low).add(name);
  };
  let names = [];
  try { names = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { /* 없음 */ }
  for (const name of names) {
    if (name === self) continue;
    const p = 편이름풀기(name);
    이름.set(소문자(name), name);
    if (p.이름 && p.이름.length >= 2) 이름.set(소문자(p.이름), name);
    if (!fs.existsSync(path.join(base, name, '게시'))) continue;
    for (const s of 브리프슬러그들(편글모으기(path.join(base, name)).묶음.filter((x) => x.종류 !== '기획'))) 올리기(s.슬러그, name);
    // 자료.json에만 적힌 주소 · 슬러그도 그 편이 쓰는 주소다(12-07 2차 교차 검수 P1)
    const 자료원문 = 읽기(path.join(base, name, '게시', '자료.json'));
    if (자료원문 !== null) {
      let 자료 = null;
      try { 자료 = JSON.parse(자료원문); } catch { 자료 = null; }
      for (const x of 자료슬러그들(자료)) 올리기(슬러그풀기(x) || x, name);
    }
  }
  return { 이름, 슬러그, 슬러그주인 };
}

/**
 * 편 폴더의 자료 도착지 약속(12-04)을 점검한다. synkbrief · yuhobuilds만 대상이다.
 */
function 자료링크점검(episodeDir, opts = {}) {
  const dir = path.resolve(episodeDir);
  const 편 = path.basename(dir);
  const { 묶음, 준비 } = 편글모으기(dir);
  const 자료파일 = path.join(dir, '게시', '자료.json');
  const 자료원문 = 읽기(자료파일);
  let 자료 = null;
  let 자료깨짐 = false;
  if (자료원문 !== null) { try { 자료 = JSON.parse(자료원문); } catch { 자료깨짐 = true; } }
  const 브랜드 = String(opts.브랜드 || 준비?.브랜드 || 자료?.채널 || 편.split('_')[0] || '').trim();
  if (!대상브랜드.has(브랜드)) return { 대상: false, 편, 브랜드, 상태: '대상아님', 문제: [], 확인: [], 요약줄: `자료 링크 점검: ${편} — 대상 아님(${브랜드 || '브랜드 모름'})` };

  const 문제 = [];
  const 확인 = [];
  const 풀이 = 편이름풀기(편);
  const 다른 = 다른편표(dir, opts);
  // 이 편이 아닌 슬러그의 까닭 — 날짜가 다르거나 다른 편 이름 · 다른 편이 쓰는 주소
  const 의심 = (low) => {
    const 날짜 = (/(20\d{6})/.exec(low) || [])[1];
    if (날짜 && 풀이.날짜 && 날짜 !== 풀이.날짜) return `슬러그의 날짜 ${날짜}가 이 편(${풀이.날짜})과 다르다`;
    if (다른.이름.has(low)) return `다른 편(${다른.이름.get(low)})의 이름이다`;
    if (다른.슬러그.has(low)) return `다른 편(${다른.슬러그.get(low)})이 이미 쓰는 주소다`;
    return null;
  };
  // 무조건 믿는 것은 편 폴더 이름 · 그 이름 칸 · 인자로 준 슬러그뿐이다. 준비.json · 자료.json에 적힌 이름 · 슬러그 · 주소는
  // 다른 편에서 복사해 왔을 수 있으니 날짜 · 다른 편 검사를 통과할 때만 이 편 것으로 본다(12-07 교차 검수 P1).
  const 기대 = new Set([편, 풀이.이름, ...[].concat(opts.기대슬러그 || [])].filter(Boolean).map(소문자));
  for (const s of [자료?.편이름, 자료?.슬러그, 자료?.slug, 준비?.슬러그]) {
    const low = typeof s === 'string' ? 소문자(s.trim()) : '';
    if (low && !의심(low)) 기대.add(low);
  }
  const 선언링크 = [];
  for (const [값, 파일] of [[자료?.주소, '게시/자료.json'], [자료?.url, '게시/자료.json'], [준비?.자료?.주소, '게시/준비.json']]) {
    if (typeof 값 !== 'string') continue;
    for (const a of 주소찾기(값)) {
      if (a.갈래 !== 'brief' || !a.슬러그) continue;
      if (!의심(소문자(a.슬러그))) 기대.add(소문자(a.슬러그));
      // 자료.json은 본문 묶음에 들지 않으니 여기서 본문 링크와 똑같이 검사 줄에 올린다(준비.json은 이미 묶음에 있다)
      if (파일 === '게시/자료.json') 선언링크.push({ 파일, 종류: '자료', 주소: a.원문, 슬러그: a.슬러그 });
    }
  }
  // 날짜 없는 별칭(예: /brief/이번편)을 날짜가 다른 지난 편이 이미 쓰고 있으면, 이 편 이름과 같아도 지난 편 링크를 복사한 것이다(12-07 2차 교차 검수 P1).
  // 이 편 날짜가 든 슬러그 · 이 편 폴더 이름 그대로인 슬러그 · 같은 날짜 편만 쓰는 별칭은 그대로 둔다.
  const 별칭겹침 = (low) => {
    // 실제 연월일 8자리(20yyyymmdd 꼴)만 날짜로 본다 — 모델12345678 같은 아무 숫자로 겹침 검사를 비켜 가지 못하게(12-07 3차 교차 검수 P1)
    if (/(?:^|[^\d])20\d{6}(?:[^\d]|$)/.test(low) || low === 소문자(편)) return null;
    if (풀이.날짜 && low.includes(풀이.날짜)) return null;
    const 주인 = [...(다른.슬러그주인?.get(low) || [])].filter((n) => !풀이.날짜 || 편이름풀기(n).날짜 !== 풀이.날짜);
    return 주인.length ? `날짜 없는 주소를 지난 편(${주인[0]})이 이미 쓴다 — 이 편 날짜가 든 주소로 바꾼다` : null;
  };

  // 1) 링크 불일치
  const 브리프 = [...브리프슬러그들(묶음), ...선언링크];
  const 본 = new Set();
  for (const s of 브리프) {
    const key = `${s.파일}|${s.슬러그}`;
    if (!s.슬러그 || 본.has(key)) continue;
    본.add(key);
    const low = 소문자(s.슬러그);
    const 겹침 = 별칭겹침(low);
    if (기대.has(low) && !겹침) continue;
    const 까닭 = 기대.has(low) ? 겹침 : 의심(low);
    const 항목 = { 코드: '링크불일치', 파일: s.파일, 내용: `${s.주소} — ${까닭 || '이 편의 이름 · 자료와 맞는지 확인이 필요하다'}` };
    if (까닭 && s.종류 !== '기획') 문제.push(항목);
    else if (까닭) 확인.push({ ...항목, 코드: '기획링크확인' });
    else if (s.종류 !== '기획') 확인.push({ ...항목, 코드: '링크확인' });
  }

  // 2) 도착지 · 키워드 DM
  const 밖글 = 묶음.filter((x) => x.종류 !== '기획');
  const 찾은주소 = [...new Set(밖글.flatMap((x) => 주소찾기(x.text).map((a) => a.본)))];
  // 준비.json의 키워드 DM은 계층(활성: false 등)을 보는 키워드설정있음(준비)만 판정한다 — 꺼진 묶음 안 「댓글키워드」 글이 켬으로 잡히지 않게(12-07 3차 교차 검수 P1)
  const 키워드DM있음 = 밖글.some((x) => (x.종류 !== '준비' && 키워드DM키.test(x.key) && x.text.trim() && !끈값.test(x.text.trim())))
    || 밖글.filter((x) => x.종류 === '본문').some((x) => 키워드DM글.test(x.text))
    || 키워드설정있음(준비);
  const 공유문구있음 = 밖글.filter((x) => x.종류 === '본문').some((x) => 공유글.test(x.text));
  const 자료파일있음 = 자료원문 !== null;

  // 같은 날 네이버 블로그 판(12-04 「도착지로 닫는다」)은 준비.json 판으로만 있고 주소가 없을 수 있다
  const 블로그판 = (Array.isArray(준비?.판) ? 준비.판 : []).filter((p) => p && /naver|블로그/i.test(String(p.계정 || '')) && !p.보류).map((p) => String(p.계정));
  for (const 계정 of 블로그판) 찾은주소.push(`준비.json 판 ${계정}`);
  const 본문도착지 = 밖글.filter((x) => x.종류 === '본문').some((x) => 주소찾기(x.text).length > 0);

  if (자료파일있음) {
    if (자료깨짐) 문제.push({ 코드: '자료깨짐', 파일: '게시/자료.json', 내용: 'JSON으로 읽히지 않는다' });
    else {
      const 빠짐 = [];
      if (!(typeof 자료?.제목 === 'string' && 자료.제목.trim())) 빠짐.push('제목');
      if (!(Array.isArray(자료?.단계) && 자료.단계.length)) 빠짐.push('단계');
      if (빠짐.length) 확인.push({ 코드: '자료항목부족', 파일: '게시/자료.json', 내용: `${빠짐.join(' · ')} 항목이 비었다` });
    }
    if (찾은주소.length && !본문도착지 && !키워드DM있음 && 블로그판.length) {
      확인.push({ 코드: '본문도착지없음', 파일: '게시', 내용: `블로그 판(${블로그판.join(', ')})은 있지만 캡션 · 원고에 그 글로 가는 주소나 키워드 DM이 없다 — 릴스 · 쇼츠 시청자가 자료에 닿는 길을 본다` });
    }
    if (!찾은주소.length && !키워드DM있음) {
      문제.push({ 코드: '도착지누락', 파일: '게시/자료.json', 내용: '자료는 있는데 캡션 · 원고 · 준비.json 어디에도 도착지 주소(synk.im/brief · synk.im/prompts · 네이버 블로그)나 키워드 DM 설정이 없다' });
    }
  } else if (!찾은주소.length && !키워드DM있음 && !공유문구있음) {
    확인.push({ 코드: '빈손끝의심', 파일: '게시', 내용: '자료.json도, 도착지 주소 · 키워드 DM · 「아래 한 줄」 같은 나눔 문구도 없다 — 끝에서 시청자가 가져갈 것이 없는지 본다' });
  }

  const 상태 = 문제.length ? '문제' : 확인.length ? '확인' : '통과';
  const 요약줄 = `자료 링크 점검: ${편} — ${상태}`
    + (문제.length ? ` · 문제 ${문제.length}(${[...new Set(문제.map((x) => x.코드))].join(', ')})` : '')
    + (확인.length ? ` · 확인 ${확인.length}(${[...new Set(확인.map((x) => x.코드))].join(', ')})` : '')
    + ` · 도착지 ${찾은주소.length}곳${키워드DM있음 ? ' · 키워드 DM' : ''}`;
  return { 대상: true, 편, 브랜드, 상태, 자료파일있음, 찾은주소, 키워드DM있음, 문제, 확인, 요약줄 };
}

// 준비.json의 구조화된 키워드 DM 설정(객체 · 배열 값 포함)
// 빈 객체 · 빈 배열 · {"활성": false} · {"단어": ""}는 설정이 아니다 — 끝 값에 쓸 만한 키워드 글이나 true가 하나 이상 있어야 한다(12-07 교차 검수 P1).
const 켬키 = /^(활성|사용|켬|켜짐|enabled?|active|on)$/i;
function 키워드값있음(x) {
  if (x === true) return true;
  if (typeof x === 'string') return Boolean(x.trim()) && !끈값.test(x.trim());
  if (Array.isArray(x)) return x.some(키워드값있음);
  if (x && typeof x === 'object') {
    const 꺼짐 = Object.entries(x).some(([k, y]) => 켬키.test(k) && (y === false || y === 0 || (typeof y === 'string' && 끈값.test(y.trim()))));
    if (꺼짐) return false;
    return Object.values(x).some(키워드값있음);
  }
  return false;
}
function 키워드설정있음(v) {
  if (!v || typeof v !== 'object') return false;
  for (const [k, x] of Object.entries(v)) {
    if (키워드DM키.test(k) && 키워드값있음(x)) return true;
    if (x && typeof x === 'object' && !키워드DM키.test(k) && 키워드설정있음(x)) return true;
  }
  return false;
}

// ---------------- CLI ----------------

// 이 도구가 <밖>/무음블라인드에 만드는 파일 — 다시 돌릴 때 이것만 지운다
const 블라인드재료 = ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg', '첫3초_무음_질문.md', '첫3초_진단.json'];

// <밖>/무음블라인드를 만들고 이 도구가 만든 옛 재료 다섯 개만 지운다 — 심사기록.md 같은 사용자 파일은 그대로 둔다(12-07 3차 교차 검수 P1)
function 블라인드폴더준비(out) {
  const dir = path.join(path.resolve(out), 블라인드폴더);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of 블라인드재료) fs.rmSync(path.join(dir, f), { force: true });
  return dir;
}

// --밖이 없을 때 — 영상 옆(편 폴더) 대신 저장소 .tmp/첫3초무음/clip-<sha8>-<stamp>(편 이름 없는 중립 폴더)에 둔다(12-07 교차 검수 P1)
function 기본밖(src, 지금 = new Date()) {
  const sha8 = crypto.createHash('sha256').update(path.resolve(src)).digest('hex').slice(0, 8);
  const stamp = 지금.toISOString().replace(/\D/g, '').slice(0, 14);
  return path.join(ROOT, '.tmp', '첫3초무음', `clip-${sha8}-${stamp}`);
}

function main(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') args.json = true;
    else if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[i + 1], i += 1;
    else args._.push(argv[i]);
  }
  const 찍기 = (x) => console.log(x);
  if (args['링크만']) {
    const r = 자료링크점검(args['링크만'], { 브랜드: args['브랜드'] });
    if (args.json) 찍기(JSON.stringify(r, null, 2));
    else { 찍기(r.요약줄); for (const x of [...r.문제, ...r.확인]) 찍기(`  ${x.코드} · ${x.파일}: ${x.내용}`); }
    return r.상태 === '문제' ? 1 : 0;
  }
  const video = args._[0];
  if (!video) {
    console.error('쓰는 법: node tools/lib/첫3초무음관문.js <영상.mp4> [--편 <편 폴더>] [--브랜드 synkbrief|yuhobuilds] [--밖 <폴더>] [--json]\n       node tools/lib/첫3초무음관문.js --링크만 <편 폴더> [--json]');
    return 2;
  }
  const src = path.resolve(video);
  const out = path.resolve(args['밖'] || 기본밖(src));
  // 블라인드 재료는 --편 유무와 상관없이 늘 <밖>/무음블라인드/에, 자료링크_점검.json은 <밖>/에 따로 둔다 — 시험관이 여는 폴더에 편 이름 · 링크 점검이 섞이지 않고,
  // 같은 --밖으로 --편을 넣었다 뺐다 다시 돌려도 옛 점검 파일과 섞이지 않는다(12-07 2차 · 3차 교차 검수 P1)
  const 블라인드 = 블라인드폴더준비(out);
  const 진단 = 무음첫3초만들기(src, 블라인드);
  const brand = args['브랜드'] || null;
  fs.writeFileSync(path.join(블라인드, '첫3초_무음_질문.md'), 무음질문만들기({ brand, sheet: 진단.시트, smallSheet: 진단.작은시트, durationSec: 진단.길이 }));
  let 링크 = null;
  if (args['편']) {
    링크 = 자료링크점검(args['편'], { 브랜드: brand || undefined });
    fs.writeFileSync(path.join(out, '자료링크_점검.json'), JSON.stringify(링크, null, 2) + '\n');
  }
  if (args.json) 찍기(JSON.stringify({ 진단, 링크 }, null, 2));
  else {
    찍기(`첫 3초 무음 재료: ${블라인드}`);
    찍기(`  변화 0↔1초 ${(진단.변화0_1 * 100).toFixed(1)}% · 0↔2초 ${(진단.변화0_2 * 100).toFixed(1)}% · 0↔3초 ${(진단.변화0_3 * 100).toFixed(1)}% (${안내})`);
    for (const w of 진단.경고) 찍기(`  경고: ${w}`);
    if (링크) 찍기(`  ${링크.요약줄}`);
  }
  return 링크 && 링크.상태 === '문제' ? 1 : 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { 무음첫3초만들기, 무음질문만들기, 자료링크점검, 대상브랜드, 안내, 편이름풀기, 슬러그풀기, probe, main, 찍을시점, fps풀기, 기본밖, 키워드설정있음, 영상파일이름, 주소찾기, 블라인드폴더, 블라인드폴더준비, 중립영상이름, 끈값 };
