'use strict';
// ㉔ 바탕 잡음(2026-11-27 유호님 「화이트노이즈 소리랑 … 마지막에 이해가 잘 안가」 → 「응, 고쳐」 · 「이 실수들이 다음 lab 작업들에 다 잘 적용되서 알아서 만들어주는거지?」)
// LAB E64 「서비스」는 v5부터 분식집 바탕으로 sfx/bunsik.wav를 깔았는데, 실제 식당 녹음이 아니라 고르게 쉬익거리는 합성 잡음이었다.
// 음량 · 무음 · 음악층 검사는 다 통과했고, 말이 없는 끝 5초에 화이트노이즈만 남아 들렸다. 같은 꼴의 바탕(room · street · cafe · air · sizzle)이
// 다른 편에도 있었다. 섞인 최종본의 소리를 1초 칸으로 재어(tools/바탕잡음.py) 잡음처럼 평탄한 칸이 많으면 막는다.
// 문턱(11-27 실측): 잡음 바탕을 깐 최종본 잡음초비율 0.21~0.59 · 가운데 평탄도 0.20~0.32, 음악 · 말만 있거나 바탕이 아주 작은 LAB 최종본 18편 0.12 이하 · 0.18 이하.
// 등급: LAB 편 가운데 편 폴더 날짜가 FIX_FROM부터인 편은 고칠 것, 그 앞 LAB 편과 synkbrief · yuhobuilds는 확인할 것.
//   일부러 둔 잡음(빗소리 장면 같은)은 준비.json 「바탕소리판단」: "까닭" — 고칠 것이 확인할 것으로 내려간다. 못 재면 확인할 것 한 줄.
// 고치는 법: 편 코드(remotion/src)에서 그 바탕 소리를 빼거나 실제 녹음으로 바꾼다. 같은 판정의 긴 바탕 파일(8초 넘게 · 평탄도 0.28 넘게 · 흔들림 3dB 아래)을 이름으로 짚어 준다.
// 재기(12-09 Wave 4): synk-media-gate bg-noise(Rust + SIMD, 바탕잡음.py와 같은 셈 · 같은 JSON)를 먼저 쓰고,
// SYNK_BG_NOISE_ENGINE=python · 미설치 · 실패 · 형식 오류 · 오디오 트랙 여럿 · 길이 부족이면 바탕잡음.py(실제 고른 트랙 길이로 잘림 판정)로 넘어간다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { FIX, LOOK } = require('./게시글규칙.js');
const 예외 = require('./예외판단.js');   // 「바탕소리판단」과 통합 칸 「판단.바탕소리」(12-04)

const FIX_FROM = '20261127';
const BRANDS = new Set(['LAB', 'synkbrief', 'yuhobuilds']);
const 문턱 = Object.freeze({ 잡음초비율: 0.2, 가운데: 0.2, 바탕길이: 8, 바탕평탄도: 0.28, 바탕흔들림: 3 });
const SCRIPT = path.join(__dirname, '..', '바탕잡음.py');

const 편날짜 = (name) => (String(name).match(/_(\d{8})$/) || [])[1] || null;
const 브랜드 = (bundle) => (bundle.prep && bundle.prep.브랜드) || (String(bundle.name).match(/^(LAB|synkbrief|yuhobuilds)_/) || [])[1] || null;

function mediaGateBin(env = process.env) {
  if (env.SYNK_MEDIA_GATE_BIN) return path.resolve(env.SYNK_MEDIA_GATE_BIN);
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'SYNK', 'media-gate-rs', 'synk-media-gate.exe');
  }
  const xdg = env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'synk', 'media-gate-rs', 'synk-media-gate');
}

const 수 = (v) => typeof v === 'number' && Number.isFinite(v);

// Rust 결과가 바탕잡음.py 꼴과 같을 때만 쓴다 — 파일 수 · 순서 · 「파일」 원문 · 칸 형식이 하나라도 다르면 null(파이썬으로).
function 형식맞음(list, files) {
  if (!Array.isArray(list) || list.length !== files.length) return false;
  return list.every((m, i) => m && typeof m === 'object' && !Array.isArray(m) && m.파일 === files[i] && 행맞음(m));
}

const 성공키 = ['평탄도', '잡음초비율', '초수', '흔들림dB', '음량dB'];

// 실패 행: 빈 글이 아닌 「못잼」 + 길이 0 이상 + 성공 수치 칸 없음. 성공 행: 1초 이상 · 1칸 이상 · 칸 수는 길이(초, 내림) 이하 · 비율 0~1 · 흔들림 0 이상(0으로 채운 빈 행을 막는다).
// tools/바탕잡음.py 형식맞음()과 같은 조건이다.
function 행맞음(m) {
  if (!수(m.길이)) return false;
  if ('못잼' in m) return typeof m.못잼 === 'string' && m.못잼.trim().length > 0 && m.길이 >= 0 && 성공키.every((k) => !(k in m));
  return m.길이 >= 1 && Number.isInteger(m.초수) && m.초수 >= 1 && m.초수 <= Math.floor(m.길이)
    && 수(m.평탄도) && m.평탄도 >= 0 && m.평탄도 <= 1
    && 수(m.잡음초비율) && m.잡음초비율 >= 0 && m.잡음초비율 <= 1
    && 수(m.흔들림dB) && m.흔들림dB >= 0 && 수(m.음량dB);
}

// 실행기가 있고 켜져 있는데 못 써서 파이썬으로 넘어갈 때만 stderr에 한 줄 남긴다.
const 폴백 = (why) => { process.stderr.write(`[media-gate] 바탕소리관문 폴백: ${why}\n`); return null; };

function runRust(files, env = process.env) {
  if (String(env.SYNK_BG_NOISE_ENGINE || '').toLowerCase() === 'python') return null;
  const bin = mediaGateBin(env);
  if (!fs.existsSync(bin)) return null;
  const r = spawnSync(bin, ['bg-noise', '--', ...files], { env, encoding: 'utf8', windowsHide: true, timeout: 600000, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) return 폴백(`실행 실패(${r.error.code || r.error.message})`);
  if (r.status !== 0) return 폴백(`종료 ${r.status}`);
  let list;
  try {
    list = JSON.parse(String(r.stdout || '').trim());
  } catch {
    return 폴백('JSON 아님');
  }
  if (!형식맞음(list, files)) return 폴백('행 형식 오류');
  // 잘린 MP4 · 오디오 트랙 여럿은 Rust 길이만으로 가를 수 없다 — 바탕잡음.py measure()가 FFmpeg가 실제로 고른 트랙 길이로 다시 잰다.
  for (const m of list) {
    if ('못잼' in m) continue;
    const tracks = 오디오트랙들(m.파일);
    if (tracks && tracks.length > 1) return 폴백('오디오 트랙 여럿(실제 고른 트랙으로 다시 잰다)');
    const dur = tracks && tracks.length === 1 ? tracks[0].dur : null;
    if (dur != null && dur > 1.0 && m.길이 < dur - 1.0) return 폴백('길이 부족(파이썬으로 다시 잰다)');
  }
  return list;
}

// 모든 오디오 스트림 [{ index, dur }] — ffprobe가 실패하거나 streams가 목록이 아니면 null. dur은 유한한 양수일 때만 값.
function 오디오트랙들(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index,duration', '-of', 'json', file],
    { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (r.error || r.status !== 0) return null;
  let data;
  try { data = JSON.parse(String(r.stdout || '')); } catch { return null; }
  const streams = data && data.streams;
  if (!Array.isArray(streams)) return null;
  return streams.filter((st) => st && Number.isInteger(st.index)).map((st) => {
    const v = Number(st.duration);
    return { index: st.index, dur: Number.isFinite(v) && v > 0 ? v : null };
  });
}

function runTool(files) {
  const fast = runRust(files);
  if (fast) return fast;
  // 파이썬 쪽이 Rust를 다시 부르지 않게 --python을 준다.
  const py = process.env.SYNK_PYTHON || 'python';
  const r = spawnSync(py, ['-X', 'utf8', SCRIPT, '--python', ...files], { encoding: 'utf8', windowsHide: true, timeout: 600000, maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(String(r.stderr || r.error || `종료 ${r.status}`).trim().split('\n').pop().slice(0, 200));
  return JSON.parse(r.stdout);
}

// 편 폴더의 바탕 후보 — remotion/public 아래 소리 파일(목소리 vo · 음악 bgm은 뺌)
function 바탕후보(dir) {
  const root = path.join(dir, 'remotion', 'public');
  const out = [];
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of names) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!/^(vo|node_modules)$/i.test(e.name)) walk(p); continue; }
      if (/\.(wav|mp3|m4a|ogg|flac)$/i.test(e.name) && !/^bgm/i.test(e.name)) out.push(p);
    }
  };
  walk(root);
  return out;
}

const 잡음섞임 = (m) => m && !m.못잼 && (m.잡음초비율 >= 문턱.잡음초비율 || m.평탄도 >= 문턱.가운데);
const 잡음바탕 = (m) => m && !m.못잼 && m.길이 >= 문턱.바탕길이 && m.평탄도 >= 문턱.바탕평탄도 && m.흔들림dB < 문턱.바탕흔들림;

function bedNoiseFindings(bundle, videoFiles, { run = runTool } = {}) {
  const findings = [];
  const brand = 브랜드(bundle);
  if (!BRANDS.has(brand)) return findings;
  const videos = [...new Set(videoFiles)].filter((f) => fs.existsSync(f));
  if (!videos.length) return findings;
  const prep = 예외.펼침(bundle.prep || {}, bundle.판지문);
  const why = typeof prep.바탕소리판단 === 'string' && prep.바탕소리판단.trim() ? prep.바탕소리판단.trim() : '';
  const hard = brand === 'LAB' && (편날짜(bundle.name) || '') >= FIX_FROM && !why;
  const beds = 바탕후보(bundle.dir);
  let 잰 = [];
  try { 잰 = run([...videos, ...beds]); } catch (error) {
    return [{ level: LOOK, code: 'bed-noise-failed', where: '바탕 소리', message: `바탕 잡음을 못 쟀다(${String(error && error.message).slice(0, 200)}) — python -X utf8 tools/바탕잡음.py <영상>으로 직접 재거나 말 없는 자리를 귀로 듣는다` }];
  }
  const byFile = new Map(잰.map((m) => [path.resolve(m.파일), m]));
  const 바탕들 = beds.map((f) => byFile.get(path.resolve(f))).filter(잡음바탕).map((m) => path.relative(bundle.dir, m.파일).split(path.sep).join('/'));
  for (const file of videos) {
    const m = byFile.get(path.resolve(file));
    const where = `바탕 소리 ${path.basename(path.dirname(file))}/${path.basename(file)}`;
    if (!m || m.못잼) { findings.push({ level: LOOK, code: 'bed-noise-failed', where, message: `바탕 잡음을 못 쟀다(${(m && m.못잼) || '결과 없음'}) — 말 없는 자리를 귀로 듣는다` }); continue; }
    if (!잡음섞임(m)) continue;
    const 짚음 = 바탕들.length ? ` 잡음 같은 긴 바탕 파일: ${바탕들.join(' · ')}.` : '';
    const 꼬리 = why ? ` · 「바탕소리판단」: ${why}` : (hard ? ' — 일부러 둔 소리면 준비.json 「바탕소리판단」에 까닭' : '');
    findings.push({
      level: hard ? FIX : LOOK, code: 'bed-noise', where,
      message: `섞인 소리 ${m.초수}초 가운데 ${Math.round(m.잡음초비율 * 100)}%가 고르게 쉬익거리는 잡음 같다(가운데 평탄도 ${m.평탄도}) — 말 없는 자리에서 화이트노이즈로 들린다(11-27 유호님 E64).${짚음} 편 코드에서 그 바탕을 빼거나 실제 녹음으로 바꾼다${꼬리}`,
    });
  }
  return findings;
}

module.exports = { bedNoiseFindings, 바탕후보, 잡음섞임, 잡음바탕, FIX_FROM, 문턱, runTool, runRust, mediaGateBin };
