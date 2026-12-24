#!/usr/bin/env node
/**
 * 일꾼 판본 렌더 — LAB 나라 판본(<편 폴더>/판본렌더.mjs)을 일꾼 서버(synk-worker-1)에서 굽고, 마감은 이 PC에서 한다(2026-12-04).
 *
 *   node tools/일꾼판본렌더.mjs <편 폴더> <KEY…|전부> [--확인] [--표지만] [--동시 <1~16>] [--로컬만]
 *
 * 하는 일: remotion 폴더를 한 번 올림 → 서버에서 번들 한 번 + 키마다 렌더 → SHA-256을 대조해 remotion/out의 작업별 임시 파일로 받음(마감에 성공하면 판본_<KEY>.mp4로 남김)
 *   → 이 PC에서 판본렌더.mjs와 같은 마감(음량 · AAC · 고정 10Mbps · cover.png · 렌더.json).
 * 이 PC에서 도는 때: --확인 · --표지만 · --로컬만 · 서버를 못 씀 · 편 설정을 못 읽음 · 글의 font에 서버에 없는 글꼴(윈도우 글꼴)이 있는 키. 도중에 실패하면 남은 키만 판본렌더.mjs로 잇는다.
 * 올리는 사이 원천이 바뀌거나 굽는 사이 그 키의 판본 글 · 인사가 바뀌면 쓰지 않고 실패로 남긴다(다시 돌린다).
 * 굽는 사이 바뀐 공용 자산은 경고만 한다 — 렌더.json에 올린 때의 지문이 남아 렌더 관문이 잡는다.
 * 마감의 인자 · 판정 · 기록 칸은 LAB 편 폴더의 판본렌더.mjs 몸통과 같아야 한다 — 한쪽을 고치면 다른 쪽도 고친다.
 * 파일을 쓰는 법만 다르다: 호출마다 다른 임시 파일에 다 만든 뒤에만 게시 세 파일(video.mp4 · cover.png · 렌더.json)을 바꾼다.
 * 바꿀 때는 키별 OS 커널 배타 잠금(게시/판본/.publish.<KEY>.lock.sqlite · 살아 있는 세션 것은 못 빼앗고 비정상 종료하면 OS가 푼다)을 잡고 판본 글 · 인사를 다시 대조해, 바뀌었으면 바꾸지 않고 실패로 남긴다.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const 일꾼서버기본 = require('./일꾼서버.js');
const 일꾼렌더기본 = require('./일꾼렌더.js');
const { 셸따옴, 안전상대경로, 원격작업뿌리, 원격캐시경로, 원격크롬경로, 활성표식줄, 버린작업치우기줄, 원격정리명령 } = 일꾼렌더기본;

const 기본동시 = 16;
const 최대동시 = 일꾼서버기본.코어수; // Remotion은 서버 코어 수보다 큰 값을 거절한다
const FPS = 30;
const 낮은비트 = 8.5e6;
const 소리하한 = 320000;
const 리미터들 = [0.84, 0.76, 0.7];
const 키꼴 = /^[A-Z]{2}$/;
const 접두꼴 = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const 작업ID꼴 = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;

const sha바이트 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sha = (file) => sha바이트(fs.readFileSync(file));
const 새토큰 = () => `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
/** 임시 파일 지우기 — 실패해도 원래 결과나 오류를 가리지 않는다. */
const 지우기 = (file) => { try { fs.rmSync(file, { force: true, recursive: true, maxRetries: 3, retryDelay: 100 }); } catch (e) { console.error(`[일꾼판본렌더] 임시 파일을 못 지웠다: ${file}(${e.message})`); } };

/** 판본 글을 한 번만 읽어 지문과 내용을 같은 바이트에서 낸다 → { 지문, pack, 오류 }. 파일이 없으면 모두 null. */
function 글찍기(file) {
  let 바이트;
  try { 바이트 = fs.readFileSync(file); } catch (e) { if (e.code === 'ENOENT') return { 지문: null, pack: null, 오류: null }; throw e; }
  const 지문 = sha바이트(바이트);
  try { return { 지문, pack: JSON.parse(바이트.toString('utf8').replace(/^\uFEFF/, '')), 오류: null }; } catch (e) { return { 지문, pack: null, 오류: e.message }; }
}

// 기존 판본의 후보 글꼴 목록이다. 이름만으로 화면 일치를 보증하지 않는다.
const 환경글꼴 = new Set(['sans-serif','serif','monospace','system-ui','ui-sans-serif','ui-serif','ui-monospace','emoji','apple color emoji','segoe ui emoji']);
const 서버글꼴 = new Set([
  'suit', 'suit variable', 'inter tight', 'inter', 'dm mono', 'pretendard', 'pretendard variable', 'dejavu sans',
  'noto color emoji', 'apple color emoji', 'segoe ui emoji',
  'sans-serif', 'serif', 'monospace', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'emoji',
]);
const 서버글꼴꼴 = /^noto (?:sans|serif)(?: |$)/;

/** 글의 font가 없거나 비어 있으면(노래 편처럼 코드가 윈도우 글꼴을 고를 수 있음) 또는 서버에 없는 글꼴이 하나라도 있으면 true(이 PC에서 굽는다). */
export function 로컬글꼴필요(pack) {
  if (typeof pack?.font !== 'string') return true;
  const 항목 = pack.font.split(',')
    .map((x) => x.replace(/["']/g, '').trim().replace(/\s+/g, ' ').toLowerCase())
    .filter(Boolean);
  // 첫 글꼴이 운영체제 선택이면 자막뿐 아니라 세로 가운데 정렬한 옆 요소도 움직인다.
  if (!항목.length || 환경글꼴.has(항목[0])) return true;
  return 항목.some((x) => !서버글꼴.has(x) && !서버글꼴꼴.test(x));
}

export function 인자파싱(argv) {
  const o = { 편폴더: null, 키인자: [], 확인: false, 표지만: false, 로컬만: false, 동시: 기본동시, 로컬인자: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--확인') o.확인 = true;
    else if (a === '--표지만') o.표지만 = true;
    else if (a === '--로컬만') o.로컬만 = true;
    else if (a === '--동시') {
      const v = argv[++i];
      const n = Number(v);
      if (!/^\d{1,2}$/.test(v ?? '') || n < 1 || n > 최대동시) throw new Error(`--동시 값은 1~${최대동시} 정수여야 한다`);
      o.동시 = n;
    } else if (a.startsWith('--')) throw new Error(`알 수 없는 인자: ${a}`);
    else if (!o.편폴더) o.편폴더 = a;
    else {
      if (a !== '전부' && !키꼴.test(a.toUpperCase())) throw new Error(`판본 키가 아니다: ${a}(두 글자 대문자)`);
      o.키인자.push(a);
    }
  }
  if (!o.편폴더 || !o.키인자.length) throw new Error('사용: node tools/일꾼판본렌더.mjs <편 폴더> <KEY…|전부> [--확인] [--표지만] [--동시 <1~16>] [--로컬만]');
  o.로컬인자 = [...o.키인자, ...(o.확인 ? ['--확인'] : []), ...(o.표지만 ? ['--표지만'] : [])];
  return o;
}

/** 판본렌더.mjs의 「const 편 = { … };」를 코드 실행 없이 읽는다 → { 접두, 판본폴더, 음량? }. 꼴이 다르면 null. */
export function 편설정읽기(편폴더) {
  let 글;
  try { 글 = fs.readFileSync(path.join(편폴더, '판본렌더.mjs'), 'utf8').replace(/\r\n/g, '\n'); } catch { return null; }
  const 찾음 = [...글.matchAll(/^const 편 = \{([^{}]*)\};[ \t]*$/gm)];
  if (찾음.length !== 1) return null;
  // 따옴표 글(이스케이프 없음)과 글 배열만 받는다.
  const 글자 = String.raw`(?:'[^'"\\\n]*'|"[^'"\\\n]*")`;
  const 칸식 = new RegExp(String.raw`\s*([가-힣A-Za-z]+)\s*:\s*(${글자}|\[\s*(?:${글자}\s*(?:,\s*${글자}\s*)*,?\s*)?\])\s*(,|$)`, 'y');
  const 몸 = 찾음[0][1].trim();
  const 벗김 = (s) => s.slice(1, -1);
  const 편 = {};
  let 끝 = 0;
  while (끝 < 몸.length) {
    칸식.lastIndex = 끝;
    const m = 칸식.exec(몸);
    if (!m || Object.hasOwn(편, m[1])) return null;
    편[m[1]] = m[2].startsWith('[') ? (m[2].match(new RegExp(글자, 'g')) || []).map(벗김) : 벗김(m[2]);
    끝 = 칸식.lastIndex;
  }
  if (Object.keys(편).some((k) => !['접두', '판본폴더', '음량'].includes(k))) return null;
  if (typeof 편.접두 !== 'string' || !접두꼴.test(편.접두) || typeof 편.판본폴더 !== 'string') return null;
  try { if (안전상대경로(편.판본폴더) !== 편.판본폴더 || !편.판본폴더.startsWith('remotion/')) return null; } catch { return null; }
  if (편.음량 !== undefined && !(Array.isArray(편.음량) && 편.음량.every((x) => x && !x.includes('\0')))) return null;
  return 편;
}

/** 서버에서 돌 bash 스크립트 — 번들 한 번, 키마다 렌더. 한 키가 실패해도 다음 키를 굽는다(@@KEY_FAIL). */
export function 원격판본스크립트짓기({ 작업ID, 접두, 키목록, 동시 = 기본동시, 캐시사용 = false }) {
  if (!작업ID꼴.test(String(작업ID || ''))) throw new Error(`작업 ID 형식 오류: ${작업ID}`);
  if (!접두꼴.test(String(접두 || ''))) throw new Error(`접두 형식 오류: ${접두}`);
  if (!Array.isArray(키목록) || !키목록.length || 키목록.some((k) => !키꼴.test(k))) throw new Error('판본 키 목록 형식 오류');
  if (!Number.isInteger(동시) || 동시 < 1 || 동시 > 최대동시) throw new Error(`동시 값은 1~${최대동시} 정수여야 한다`);
  const 리모션 = './node_modules/.bin/remotion';
  const 크롬 = `--browser-executable=${원격크롬경로}`;
  const 줄 = [
    'set -euo pipefail',
    `JOB_DIR=${원격작업뿌리}/${작업ID}`,
    'touch "$JOB_DIR"',
    'cd "$JOB_DIR"',
    활성표식줄,
    'trap \'rm -f "$JOB_DIR/.active.pid"\' EXIT',
    'trap \'exit 143\' INT TERM',
    // 남의 작업 가운데 버려진 폴더만 치운다(일꾼렌더.js와 같다).
    버린작업치우기줄(작업ID),
  ];
  if (캐시사용) {
    줄.push('if [ -L node_modules ]; then rm -f node_modules; fi');
    줄.push(`if [ -d ${원격캐시경로}/node_modules ] && [ ! -e node_modules ]; then ln -s ${원격캐시경로}/node_modules node_modules; fi`);
  } else {
    줄.push('if [ ! -d node_modules ]; then npm install --no-audit --no-fund </dev/null >&2; fi');
  }
  줄.push(
    'export SYNK_RENDER_CPU=1',
    'mkdir -p out',
    `${리모션} bundle src/index.ts --out-dir _worker_bundle </dev/null >&2`,
    `${리모션} compositions _worker_bundle --quiet ${크롬} </dev/null > _worker_compositions.txt`,
    "tr -s '[:space:]' '\\n' < _worker_compositions.txt > _worker_ids.txt",
  );
  for (const k of new Set(키목록)) {
    const 컴 = `${접두}-${k}`;
    const 출력 = `out/판본_${k}.mp4`;
    const 로그 = 셸따옴(`out/판본_${k}.log`);
    줄.push(
      `if ! grep -Fxq -- ${셸따옴(컴)} _worker_ids.txt; then`,
      `  echo ${셸따옴(`@@KEY_SKIP ${k}`)}`,
      `elif ${리모션} render _worker_bundle ${셸따옴(컴)} ${셸따옴(출력)} --audio-bitrate=384k ${크롬} --concurrency=${동시} </dev/null > ${로그} 2>&1 && [ -s ${셸따옴(출력)} ]; then`,
      `  SHA=$(sha256sum ${셸따옴(출력)} | awk '{print $1}')`,
      `  BYTES=$(stat -c '%s' ${셸따옴(출력)})`,
      `  echo "@@KEY_OK ${k} $SHA $BYTES"`,
      'else',
      `  echo ${셸따옴(`@@KEY_FAIL ${k}`)}`,
      `  tail -n 30 ${로그} >&2 || true`,
      'fi',
    );
  }
  return `${줄.join('\n')}\n`;
}

/** 서버 출력 → { 완료: Map(KEY → { sha256, bytes }), 건너뜀: Set, 실패: Set }. 줄바꿈으로 끝나지 않은(잘린) 표식과 부르지 않은 키는 버린다. */
export function 원격출력파싱(stdout, 키목록 = null) {
  const 완료 = new Map(), 건너뜀 = new Set(), 실패 = new Set();
  const 식 = /^@@KEY_(?:OK ([A-Z]{2}) ([a-f0-9]{64}) (\d{1,15})|(SKIP|FAIL) ([A-Z]{2}))\r?\n/gm;
  for (const m of String(stdout || '').matchAll(식)) {
    const k = m[1] || m[5];
    if (키목록 && !키목록.includes(k)) continue;
    if (!m[1]) (m[4] === 'SKIP' ? 건너뜀 : 실패).add(k);
    else if (Number(m[3]) > 0) 완료.set(k, { sha256: m[2], bytes: Number(m[3]) });
  }
  return { 완료, 건너뜀, 실패 };
}

// ── 이 PC의 마감 — 판본렌더.mjs와 같은 차례 · 같은 인자 ─────────────────────────────────────

// 자식 실행 — 출력은 로그 파일로도 남긴다
function 자식실행(cmd, args, { cwd, 로그 = null }) {
  return new Promise((resolve) => {
    const 자식 = spawn(cmd, args, { cwd, windowsHide: true });
    let out = '';
    const 받기 = (d) => { out += d.toString('utf8'); if (로그) { try { fs.appendFileSync(로그, d); } catch { /* 디스크 풀 등 로그 쓰기 실패로 미처리 예외가 터져 원격 정리를 건너뛰지 않게 */ } } };
    자식.stdout.on('data', 받기);
    자식.stderr.on('data', 받기);
    자식.on('error', (e) => resolve({ code: 1, out: `${out}\n${e.message}` }));
    자식.on('close', (code) => resolve({ code, out }));
  });
}

async function ffprobe(판, file) {
  const r = await 판.자식실행('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,bit_rate,nb_frames:format=duration', '-of', 'json', file], { cwd: 판.여기 });
  const j = JSON.parse(r.out);
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  return { 영상bps: Number(v?.bit_rate) || 0, 소리bps: Number(a?.bit_rate) || 0, 프레임: Number(v?.nb_frames) || 0, 길이: Number(j.format.duration) };
}

async function 소리마감(판, 날것, 영상, 로그) {
  for (const 리미터 of 리미터들) {
    const m = await 판.자식실행(process.execPath, [path.join(판.뿌리, 'tools', '음량마감.mjs'), 날것, 영상, '--덮어쓰기', '--json', '--리미터', String(리미터), ...(판.편.음량 || [])], { cwd: 판.뿌리, 로그 });
    let r = null;
    try { r = JSON.parse(m.out.trim().split('\n').pop()); } catch { /* 아래에서 실패로 */ }
    const 검토 = r?.reviewPath && fs.existsSync(r.reviewPath) ? r.reviewPath : null;
    const 치우기 = () => { if (검토) 지우기(path.dirname(검토)); };
    if (m.code === 0 && r?.ok && r?.written) { 치우기(); return { LUFS: r.after.I, 봉우리dBFS: r.after.peak, 리미터 }; }
    const 음량맞음 = r?.after && r.window && r.after.I >= r.window[0] && r.after.I <= r.window[1] && r.after.peak <= r.ceiling;
    if (음량맞음 && r.bitrate && !r.bitrate.ok && 검토) {
      let 다시;
      try { 다시 = await 소리다시담기(판, 검토, 영상, 로그, r); } finally { 치우기(); }
      if (다시) return { LUFS: 다시.LUFS, 봉우리dBFS: 다시.봉우리dBFS, 리미터, 소리다시담기: 다시 };
    } else 치우기();
    fs.appendFileSync(로그, `\n[소리 마감] 리미터 ${리미터} 미통과 — ${r ? `${r.after?.I} LUFS / ${r.after?.peak} dBFS · AAC ${r.bitrate?.actualBps}` : '판정을 못 읽음'}\n`);
  }
  return null;
}
async function 소리다시담기(판, 검토본, 영상, 로그, 마감) {
  const 임시 = `${영상}.aac.${새토큰()}.tmp.mp4`;
  try {
    const e = await 판.자식실행('ffmpeg', ['-v', 'error', '-y', '-i', 검토본, '-map', '0:v', '-map', '0:a', '-c:v', 'copy', '-c:a', 'aac', '-aac_coder', 'twoloop', '-aac_ms', '0', '-aac_is', '0', '-aac_pns', '0', '-b:a', '384k', '-ar', '48000', '-movflags', '+faststart', 임시], { cwd: 판.여기, 로그 });
    if (e.code !== 0) return null;
    const { measure } = await import(pathToFileURL(path.join(판.뿌리, 'tools', '음량마감.mjs')).href);
    const 잰 = await measure(임시);
    const p = await ffprobe(판, 임시);
    const 통과 = p.소리bps >= 소리하한 && 잰.I >= 마감.window[0] && 잰.I <= 마감.window[1] && 잰.peak <= 마감.ceiling;
    fs.appendFileSync(로그, `\n[소리 다시 담기] ${Math.round(p.소리bps / 1000)}kbps · ${잰.I} LUFS / ${잰.peak} dBFS → ${통과 ? '통과' : '미통과'}\n`);
    if (!통과) return null;
    fs.renameSync(임시, 영상);
    return { 소리kbps: Math.round(p.소리bps / 1000), LUFS: 잰.I, 봉우리dBFS: 잰.peak, 방법: 'aac twoloop · ms · is · pns 끔 · 384k(현장 노트 11-05)' };
  } finally { 지우기(임시); }
}

/** 임시 파일들을 게시 자리로 옮긴다. 하나라도 못 옮기면 이미 옮긴 것까지 옛 파일로 되돌리고 던진다. */
function 함께교체(쌍들, 토큰) {
  const 옛 = 쌍들.map(([, 최종]) => `${최종}.${토큰}.old.tmp`);
  const 옮긴 = [];
  const 남길 = new Set();
  try {
    쌍들.forEach(([, 최종], i) => {
      if (!fs.existsSync(최종)) { 옛[i] = null; return; }
      try { fs.linkSync(최종, 옛[i]); } catch { fs.copyFileSync(최종, 옛[i]); }
    });
    쌍들.forEach(([임시, 최종], i) => { fs.renameSync(임시, 최종); 옮긴.push(i); });
  } catch (e) {
    for (const i of 옮긴.reverse()) {
      try { if (옛[i]) fs.renameSync(옛[i], 쌍들[i][1]); else fs.rmSync(쌍들[i][1], { force: true }); } catch (e2) {
        if (옛[i]) 남길.add(옛[i]); // 하나뿐인 옛 판이니 지우지 않는다
        e.message += ` · 되돌리기 실패(${쌍들[i][1]}${옛[i] ? ` ← ${옛[i]}` : ''}: ${e2.message})`;
      }
    }
    throw e;
  } finally {
    for (const f of 옛) if (f && !남길.has(f)) 지우기(f);
  }
}

const 쉬기 = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** 이 프로세스가 쓰는 중인 잠금 — 열쇠 → 다 풀리면 끝나는 약속. */
const 진행중잠금 = new Map();

function 잠금열쇠(잠금파일) {
  const 열쇠 = path.join(fs.realpathSync.native(path.dirname(잠금파일)), path.basename(잠금파일));
  return process.platform === 'win32' ? 열쇠.toLowerCase() : 열쇠;
}

const 잠금사용중 = (e) => e?.errcode === 5 || e?.errcode === 6 || /database(?: table)? is locked|busy/i.test(e?.message ?? '');

/** 한 번 시도 → 잡았으면 열린 DB, 남이 쥐고 있으면 null. 그 밖의 오류(깨진 파일 · 권한)는 그대로 던진다. */
function 잠금시도(잠금파일) {
  let db = null;
  try {
    db = new DatabaseSync(잠금파일);
    db.exec('PRAGMA busy_timeout = 0');
    db.exec('BEGIN EXCLUSIVE');
    // SQLite가 쓰기 권한 부족으로 읽기 전용 폴백 열기를 했으면 여기서 즉시 SQLITE_READONLY로 막는다(ROLLBACK이라 0바이트 유지)
    db.exec('PRAGMA user_version = 0');
    return db;
  } catch (e) {
    try { db?.close(); } catch { /* 원래 오류를 가리지 않는다 */ }
    if (잠금사용중(e)) return null;
    throw e;
  }
}

/**
 * 잠금파일의 OS 커널 배타 잠금(SQLite BEGIN EXCLUSIVE)을 쥔 동안만 fn을 돌린다 — 같은 키의 이 도구 마감끼리 한 줄로 세운다.
 * 살아 있는 세션의 잠금은 빼앗을 수 없고, 비정상 종료하면 OS가 곧바로 푼다. 잠금 파일은 지우지 않는다.
 * 같은 프로세스 안의 호출은 먼저 줄을 선다(POSIX fcntl은 같은 프로세스가 다른 fd를 닫아도 잠금이 풀린다). 최대대기ms 안에 못 잡으면 던진다.
 */
export async function 게시잠금으로(잠금파일, fn, { 최대대기ms = 15000 } = {}) {
  const 끝 = Date.now() + 최대대기ms;
  const 못잡음 = () => new Error(`게시 잠금을 ${최대대기ms}ms 안에 못 잡았다(${잠금파일} · SQLITE_BUSY) — 게시하지 않았다 · 다시 돌린다`);
  fs.mkdirSync(path.dirname(잠금파일), { recursive: true });
  const 열쇠 = 잠금열쇠(잠금파일);
  while (진행중잠금.has(열쇠)) {
    const 남음 = 끝 - Date.now();
    if (남음 <= 0) throw 못잡음();
    let 타이머;
    await Promise.race([진행중잠금.get(열쇠), new Promise((r) => { 타이머 = setTimeout(r, 남음); })]);
    clearTimeout(타이머);
  }
  let 풀림;
  진행중잠금.set(열쇠, new Promise((r) => { 풀림 = r; }));
  try {
    let db;
    while (!(db = 잠금시도(잠금파일))) {
      const 남음 = 끝 - Date.now();
      if (남음 <= 0) throw 못잡음();
      await 쉬기(Math.min(남음, 25 + Math.random() * 25));
    }
    try { return await fn(); } finally {
      try { db.exec('ROLLBACK'); } catch { /* 닫으면 풀린다 */ }
      try { db.close(); } catch { /* 이미 닫혔다 */ }
    }
  } finally {
    // DB를 닫은 뒤에만 다음 호출을 들인다
    진행중잠금.delete(열쇠);
    풀림();
  }
}

/** 판본 글 · 인사가 굽기 전에 찍어 둔 것과 같으면 null, 다르거나 못 읽으면 까닭 글. */
function 마감전원천확인(판, { 키, 글지문, 인사, 인사켜짐 }) {
  const 끝말 = '게시하지 않았다 · 다시 돌린다';
  try {
    const 지금글 = 글찍기(판.글파일(키));
    if (지금글.지문 !== 글지문) return `마감하는 사이 판본 글(${키}.json)이 바뀌었다 — ${끝말}`;
    if (판.잇기?.있나?.(판.여기)) {
      const { 지도 } = 판.잇기.지도읽기(판.여기);
      const 지금인사 = 인사찍기(판, 지도, 키, 지금글);
      if (지금인사.오류) return `마감하는 사이 인사(${키})를 확인하지 못했다(${지금인사.오류}) — ${끝말}`;
      if (지금인사.켜짐 !== (인사켜짐 || 0) || (지금인사.지문?.지문 ?? null) !== (인사?.지문 ?? null)) return `마감하는 사이 인사 그림 · 목소리(${키})가 바뀌었다 — ${끝말}`;
    } else if (인사켜짐 || 인사?.지문) return `마감하는 사이 판본지도.json이 없어졌다(${키}) — ${끝말}`;
    return null;
  } catch (e) { return `마감하는 사이 판본 글 · 인사(${키})를 다시 읽지 못했다(${e.message}) — ${끝말}`; }
}

/**
 * 받은 날것 하나를 게시/판본/<KEY>/ 세 파일로 마감한다. 성공하면 null, 아니면 까닭 글. 실패하면 있던 세 파일은 그대로다.
 * pack · 글지문은 굽기 전에 한 번 읽어 둔 것을 쓴다. 시작할 때와 교체 직전(게시 잠금 안)에 글 · 인사를 다시 대조해 다르면 바꾸지 않는다.
 * 잠금을 못 잡으면 던진다. 판.자식실행 · 판.잠금옵션은 시험이 끼운다.
 */
export async function 마감하기(판원본, { 키, 글지문, pack, 자산, 인사, 인사켜짐, 날것, 로그, t0 }) {
  const 판 = { ...판원본, 자식실행: 판원본.자식실행 || 자식실행 };
  const { 편, 여기, 잇기, rel } = 판;
  if (!pack) return `판본 글(${키}.json)을 못 읽었다`;
  const 원천 = { 키, 글지문, 인사, 인사켜짐 };
  const 먼저바뀜 = 마감전원천확인(판, 원천);
  if (먼저바뀜) return 먼저바뀜;
  const 폴더 = path.join(여기, '게시', '판본', 키);
  fs.mkdirSync(폴더, { recursive: true });
  const 영상 = path.join(폴더, 'video.mp4');
  const 표지 = path.join(폴더, 'cover.png');
  const 렌더 = path.join(폴더, '렌더.json');
  const 잠금파일 = path.join(여기, '게시', '판본', `.publish.${키}.lock.sqlite`);
  const 토큰 = 새토큰();
  const 영상임시 = path.join(폴더, `video.${토큰}.tmp.mp4`);
  const 비트임시 = path.join(폴더, `video.${토큰}.cbr.tmp.mp4`);
  const 표지임시 = path.join(폴더, `cover.${토큰}.tmp.png`);
  const 렌더임시 = path.join(폴더, `렌더.${토큰}.json.tmp`);
  try {
    let 돌림 = { 언어: pack.lang, 파일: `게시/판본/${키}/video.mp4`, 표지: `게시/판본/${키}/cover.png`, 글: `게시/판본/${키}/글.json` };
    if (잇기.있나(여기)) {
      // 돌림판본은 디스크의 글에서 언어를 읽으므로 찍어 둔 글의 것으로 맞춘다
      try { 돌림 = { ...잇기.돌림판본(여기, 키), 언어: pack.lang }; } catch (e) { return 마감전원천확인(판, 원천) || `돌림판본(${키})을 못 만들었다(${e.message}) — 게시하지 않았다 · 다시 돌린다`; }
    }
    const 기록 = { 판본: 키, 컴포지션: `${편.접두}-${키}`, 언어: pack.lang, 글: rel(판.글파일(키)), 글sha256: 글지문, 시각: null, 영상: rel(영상), 표지: rel(표지), 표지초: pack.coverAt,
      돌림판본: 돌림 };
    const 마감 = await 소리마감(판, 날것, 영상임시, 로그);
    if (!마감) return `음량 마감 미통과(리미터 ${리미터들.join(' · ')} 모두) — video.mp4를 바꾸지 않았다 · ${rel(로그)}`;
    기록.음량 = 마감;
    let p = await ffprobe(판, 영상임시);
    if (p.영상bps < 낮은비트) {
      const e = await 판.자식실행('ffmpeg', ['-v', 'error', '-y', '-i', 영상임시, '-map', '0:v', '-map', '0:a', '-c:a', 'copy', '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-b:v', '10M', '-minrate', '10M', '-maxrate', '10M', '-bufsize', '10M', '-x264-params', 'nal-hrd=cbr', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', 비트임시], { cwd: 여기, 로그 });
      if (e.code !== 0) return `고정 10Mbps 다시 담기 실패 — ${rel(로그)}`;
      fs.renameSync(비트임시, 영상임시);
      기록.고정비트 = '10M(렌더가 8.5Mbps 아래)';
      p = await ffprobe(판, 영상임시);
    }
    Object.assign(기록, { 길이초: p.길이, 프레임: p.프레임, 영상Mbps: +(p.영상bps / 1e6).toFixed(2), 소리kbps: Math.round(p.소리bps / 1000), 영상sha256: sha(영상임시),
      자산sha256: 자산.지문, 자산수: 자산.수, 구운때: new Date().toISOString() });
    if (인사) Object.assign(기록, { 인사sha256: 인사.지문, 인사초: 인사켜짐 });
    // 표지 — 마감한 영상에서 그 프레임을 번호로 뽑는다(-ss는 한두 장 밀린다)
    const 표지프레임 = Math.max(0, Math.round(pack.coverAt * FPS));
    const s = await 판.자식실행('ffmpeg', ['-v', 'error', '-y', '-i', 영상임시, '-vf', `select=eq(n\\,${표지프레임})`, '-frames:v', '1', 표지임시], { cwd: 여기, 로그 });
    if (s.code !== 0 || !fs.existsSync(표지임시)) return `표지 실패 — ${rel(로그)}`;
    기록.표지프레임 = 표지프레임;
    기록.시각 = new Date().toISOString();
    fs.writeFileSync(렌더임시, JSON.stringify(기록, null, 2) + '\n');
    const 바뀜 = await 게시잠금으로(잠금파일, () => {
      const 까닭 = 마감전원천확인(판, 원천);
      if (!까닭) 함께교체([[영상임시, 영상], [표지임시, 표지], [렌더임시, 렌더]], 토큰);
      return 까닭;
    }, 판.잠금옵션);
    if (바뀜) return 바뀜;
    console.log(`  ${키}: 끝 — ${rel(영상)} · ${기록.영상Mbps}Mbps · ${기록.음량?.LUFS} LUFS / ${기록.음량?.봉우리dBFS} dBFS · 표지 ${pack.coverAt}초 · ${Math.round((Date.now() - t0) / 1000)}초`);
    return null;
  } finally {
    for (const f of [영상임시, 비트임시, 표지임시, 렌더임시]) 지우기(f);
  }
}

// ── 실행 ────────────────────────────────────────────────────────────────────────

function 로컬판본실행(편폴더, 인자) {
  const r = spawnSync(process.execPath, [path.join(편폴더, '판본렌더.mjs'), ...인자], { stdio: 'inherit', windowsHide: true });
  if (r.error) { console.error(`[판본] 판본렌더.mjs를 못 띄웠다 — ${r.error.message}`); return 1; }
  return r.status ?? 1;
}

function 저장소뿌리(편폴더) {
  for (let d = 편폴더; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, 'tools', '음량마감.mjs')) && fs.existsSync(path.join(d, 'tools', 'lib', '판본잇기.js'))) return d;
    if (path.dirname(d) === d) return null;
  }
}

/** 굽기 전 원천을 찍어 둔다 → { 자산, 글, 인사 }. 미리 읽은 글이 있으면 그것을 쓴다. 인사 오류는 실제로 구운 키에서만 실패로 친다. */
function 원천찍기(판, 키들, 읽은글 = null) {
  const 지도 = 판.잇기.있나(판.여기) ? 판.잇기.지도읽기(판.여기).지도 : null;
  const 글 = new Map(), 인사 = new Map();
  for (const k of 키들) {
    글.set(k, 읽은글?.get(k) || 글찍기(판.글파일(k)));
    인사.set(k, 인사찍기(판, 지도, k, 글.get(k)));
  }
  return { 자산: 판.잇기.자산지문(판.여기, 지도 || { 판본폴더: 판.편.판본폴더 }), 글, 인사 };
}
function 인사찍기(판, 지도, k, 글) {
  if (!지도) return { 켜짐: 0, 지문: null };
  try {
    if (!글.pack) throw new Error(`판본 글(${k}.json)을 못 읽었다${글.오류 ? ` — ${글.오류}` : ''}`);
    const 켜짐 = 판.잇기.인사초(지도, 글.pack, k);
    const 지문 = 켜짐 ? 판.잇기.인사지문(판.여기, 지도, k) : null;
    if (켜짐 && !지문) return { 켜짐, 지문, 오류: `인사가 켜진 판본인데 인사 그림 · 목소리가 없다(${판.잇기.인사폴더(지도)}/${k}.*)` };
    return { 켜짐, 지문 };
  } catch (e) { return { 켜짐: 0, 지문: null, 오류: e.message }; }
}

const 자산바뀜 = (앞, 지금) => (앞.자산.지문 !== 지금.자산.지문 ? '원본 자산(remotion public · src)이 바뀌었다' : null);

/** 판본 글 · 인사가 찍어 둔 것과 다르면 까닭 글, 같으면 null. */
function 글바뀜(앞, 지금, 키들) {
  for (const k of 키들) {
    if (앞.글.get(k).지문 !== 지금.글.get(k).지문) return `판본 글(${k}.json)이 바뀌었다`;
    const a = 앞.인사.get(k), b = 지금.인사.get(k);
    if (a.켜짐 !== b.켜짐 || (a.지문?.지문 ?? null) !== (b.지문?.지문 ?? null)) return `인사 그림 · 목소리(${k})가 바뀌었다`;
  }
  return null;
}

/** 덧은 시험이 끼우는 가짜다. */
export async function 실행(argv, 덧 = {}) {
  const 옵션 = 인자파싱(argv);
  const 일꾼서버 = 덧.일꾼서버 || 일꾼서버기본;
  const 일꾼렌더 = 덧.일꾼렌더 || 일꾼렌더기본;
  const 로컬실행 = 덧.로컬실행 || 로컬판본실행;
  const 마감 = 덧.마감 || 마감하기;
  const 여기 = path.resolve(옵션.편폴더);
  if (!fs.existsSync(path.join(여기, '판본렌더.mjs'))) throw new Error(`판본렌더.mjs가 없다: ${여기}`);
  const 로컬로 = (까닭) => {
    if (까닭) console.error(`[일꾼판본렌더] ${까닭} → 이 PC에서 굽는다`);
    return 로컬실행(여기, 옵션.로컬인자);
  };
  if (옵션.확인 || 옵션.표지만 || 옵션.로컬만) return 로컬로(null);
  const 비활성 = 일꾼렌더.원격비활성까닭();
  if (비활성) return 로컬로(비활성);
  const 편 = 편설정읽기(여기);
  if (!편) return 로컬로('판본렌더.mjs의 「편」 설정을 못 읽었다');
  const 뿌리 = 저장소뿌리(여기);
  if (!뿌리) return 로컬로('저장소 뿌리(tools/음량마감.mjs)를 못 찾았다');

  const 리모션 = path.join(여기, 'remotion');
  const 판본폴더 = path.join(여기, 편.판본폴더);
  const 판 = {
    편, 여기, 뿌리, 잇기: require(path.join(뿌리, 'tools', 'lib', '판본잇기.js')),
    글파일: (k) => path.join(판본폴더, `${k}.json`),
    rel: (p) => path.relative(뿌리, p).split(path.sep).join('/'),
  };
  const 있는키 = fs.existsSync(판본폴더) ? fs.readdirSync(판본폴더).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)).sort() : [];
  const 키들 = [...new Set(옵션.키인자.includes('전부') ? 있는키 : 옵션.키인자.map((k) => k.toUpperCase()))];
  const 구울키 = 키들.filter((k) => 있는키.includes(k));
  if (!구울키.length) return 로컬로(null); // 구울 글이 없다 — 안내는 판본렌더.mjs가 한다
  for (const k of 키들) if (!구울키.includes(k)) console.log(`  ${k}: 건너뜀 — 글 파일 없음(${판.rel(판.글파일(k))})`);
  const 읽은글 = new Map(구울키.map((k) => [k, 글찍기(판.글파일(k))]));
  const 로컬전용키 = 구울키.filter((k) => 읽은글.get(k).오류 === null && 읽은글.get(k).지문 && 로컬글꼴필요(읽은글.get(k).pack));
  const 서버키 = 구울키.filter((k) => !로컬전용키.includes(k));
  if (로컬전용키.length) console.error(`[일꾼판본렌더] PC의 글꼴이나 기본 글꼴을 쓰는 ${로컬전용키.length}개(${로컬전용키.join(' · ')})는 이 PC에서 굽는다`);
  if (!서버키.length) return 로컬실행(여기, 구울키); // 서버를 켜지 않는다

  const 작업ID = `v-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const 남은 = new Set(서버키);
  let 실패 = 0, 원격오류 = null, 주소 = null, 자산경고 = false;
  const 앞 = 원천찍기(판, 서버키, 읽은글);
  const 로컬남은 = (까닭) => {
    const 키 = 구울키.filter((k) => 남은.has(k) || 로컬전용키.includes(k));
    if (남은.size) console.error(`[일꾼판본렌더] ${String(까닭).replace(/\s+/g, ' ').slice(0, 400)} → 남은 ${남은.size}개(${[...남은].join(' · ')})를 이 PC에서 굽는다`);
    const 코드 = 로컬실행(여기, 키);
    return 실패 ? 1 : 코드;
  };
  try {
    주소 = await 일꾼서버.주소얻기({ 켜기: true });
    if (!주소) throw new Error('일꾼 서버를 켜지 못했다');
    console.log(`[판본] ${path.basename(여기)} — 일꾼 서버로 보내는 중… (${서버키.join(' · ')})`);
    await 일꾼렌더.프로젝트전송(주소, 리모션, 작업ID, { 모드: 'render' });
    // 올리는 사이 원천이 바뀌었으면 어느 그림 · 글로 굽는지 알 수 없다
    const 올린뒤 = 원천찍기(판, 서버키);
    const 바뀜 = 자산바뀜(앞, 올린뒤) || 글바뀜(앞, 올린뒤, 서버키);
    if (바뀜) { console.error(`[판본] 서버로 올리는 사이 ${바뀜} — 아무것도 굽지 않았다. 전체를 다시 돌린다`); return 1; }
    const 캐시사용 = 일꾼렌더.원격캐시사용여부(주소, 리모션);
    const script = 원격판본스크립트짓기({ 작업ID, 접두: 편.접두, 키목록: 서버키, 동시: 옵션.동시, 캐시사용 });
    console.log(`[판본] 서버 렌더 중(캐시=${캐시사용 ? '사용' : '설치'} · 동시 ${옵션.동시})`);
    const run = 일꾼렌더.원격실행(주소, 'bash -s', { input: script, timeout: Math.min(15 + 10 * 서버키.length, 180) * 60e3 });
    if (run.stderr) process.stderr.write(run.stderr);
    if (run.error || run.status !== 0) 원격오류 = `원격 실행 실패(${run.error?.code || `종료 ${run.status}`})`;

    const 결과 = 원격출력파싱(run.stdout, 서버키);
    for (const k of 결과.건너뜀) {
      남은.delete(k);
      console.log(`  ${k}: 건너뜀 — 글이 아직 없다(빈 칸은 --확인으로 본다)`);
    }
    // 도중에 끊겼어도 다 구운 키는 받아서 쓴다
    for (const [k, 값] of 결과.완료) {
      const t0 = Date.now();
      const 인사 = 앞.인사.get(k);
      if (인사.오류) { 남은.delete(k); 실패++; console.log(`  ${k}: ${인사.오류}`); continue; }
      // 작업마다 다른 이름으로 받는다 — 두 세션이 같은 키를 구워도 검증한 원본이 서로 덮이지 않는다
      const 날것 = path.join(리모션, 'out', `판본_${k}.${작업ID}.tmp.mp4`);
      const 로그 = path.join(리모션, 'out', `판본_${k}.log`);
      try {
        await 일꾼렌더.결과회수(주소, `/home/runner/${원격작업뿌리.replace(/^~\//, '')}/${작업ID}/out/판본_${k}.mp4`, 날것, 값.sha256, 값.bytes);
      } catch (e) { 원격오류 = 원격오류 || `${k} 회수 실패 — ${e.message}`; continue; }
      남은.delete(k); // 여기서부터의 실패는 이 PC에서 다시 구워도 같다 — 실패로 남긴다
      try {
        fs.mkdirSync(path.dirname(로그), { recursive: true });
        fs.writeFileSync(로그, `${new Date().toISOString()} ${편.접두}-${k} 일꾼 서버 렌더 ${값.sha256}\n`);
        const 받은뒤 = 원천찍기(판, [k]);
        const 바뀜2 = 글바뀜(앞, 받은뒤, [k]);
        if (바뀜2) { 실패++; console.log(`  ${k}: 서버에서 굽는 사이 ${바뀜2} — 다시 돌린다`); continue; }
        if (!자산경고 && 자산바뀜(앞, 받은뒤)) {
          자산경고 = true;
          console.error(`[일꾼판본렌더] 경고: 서버에서 굽는 사이 ${자산바뀜(앞, 받은뒤)} — 올린 때의 자산 지문으로 마감한다`);
        }
        const 까닭 = await 마감(판, { 키: k, 글지문: 앞.글.get(k).지문, pack: 앞.글.get(k).pack, 자산: 앞.자산, 인사: 인사.지문, 인사켜짐: 인사.켜짐, 날것, 로그, t0 });
        if (까닭) { 실패++; console.log(`  ${k}: ${까닭}`); }
        // 참고용 원본 — 못 바꿔도 게시 파일은 이미 다 됐다
        else try { fs.renameSync(날것, path.join(리모션, 'out', `판본_${k}.mp4`)); } catch (e) { console.error(`[일꾼판본렌더] 참고용 원본을 못 남겼다(${k}) — ${e.message}`); }
      } catch (e) { 실패++; console.error(`  ${k}: 마감 실패 — ${e.message}`); } finally { 지우기(날것); }
    }
    if (남은.size && !원격오류) 원격오류 = 결과.실패.size ? `서버 렌더 실패(${[...결과.실패].join(' · ')})` : '서버 결과 표식이 없다';
  } catch (e) {
    원격오류 = e.message;
  } finally {
    if (주소) 일꾼렌더.원격실행(주소, 원격정리명령(작업ID), { timeout: 30000 });
  }
  if (남은.size || 로컬전용키.length) return 로컬남은(원격오류);
  return 실패 ? 1 : 0;
}

const 같은파일 = (a, b) => {
  try { const n = (p) => { const r = fs.realpathSync.native(p); return process.platform === 'win32' ? r.toLowerCase() : r; }; return n(a) === n(b); } catch { return false; }
};
if (process.argv[1] && 같은파일(process.argv[1], fileURLToPath(import.meta.url))) {
  실행(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(`\n🔴 [일꾼판본렌더] ${e.message}\n`); process.exitCode = 1; });
}
