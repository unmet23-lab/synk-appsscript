#!/usr/bin/env node
'use strict';
/**
 * 0토큰 광학 흐름 · 색 연속성 계측기 손잡이(Node CLI · 모듈).
 * 계산은 tools/lib/모션색연속성관문.py(cv2 Farneback · 없으면 numpy 블록 매칭 자동 폴백)가 한다.
 * 이 파일은 그것을 `python -I -X utf8`로 불러 JSON을 받고, 개인 경로 · 사용자 이름을 가려 돌려준다.
 *
 * 사용:
 *   node tools/모션색연속성.js <영상.mp4> [--컷표 <컷표.json>] [--밖 <폴더>] [--fps 8] [--해상도 160|320] [--json]
 *   const { analyzeMotionColor } = require('./모션색연속성.js');
 *   const r = await analyzeMotionColor('최종.mp4', { cutTable, outDir, timeoutMs });
 * 종료 코드: 0 = 의심 없음, 1 = 의심 있음, 2 = 계측 실패(인자 오류 포함).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const SCRIPT = path.join(__dirname, 'lib', '모션색연속성관문.py');
const SCHEMA = 'synk-motion-color-gate/v1';

function pythonBin() {
  return process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
}

function mediaGateBin(env = process.env) {
  if (env.SYNK_MEDIA_GATE_BIN) return env.SYNK_MEDIA_GATE_BIN;
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'SYNK', 'media-gate-rs', 'synk-media-gate.exe');
  }
  const xdg = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'synk', 'media-gate-rs', 'synk-media-gate');
}

function shouldUseRust(opts, env) {
  if (opts.script || opts.python || env.SYNK_PYTHON) return false;
  if (String(env.SYNK_MOTION_ENGINE || '').toLowerCase() === 'python') return false;
  if (env.SYNK_MOTION_FORCE_NUMPY === '1') return false;
  return fs.existsSync(mediaGateBin(env));
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/* 절대 경로 머리: 드라이브(D:\ · D:/), UNC(\\서버), 홈(~), 흔한 POSIX 뿌리(/Users · /home …). */
const PATH_HEAD = String.raw`(?:(?<![A-Za-z0-9])[A-Za-z]:(?=[\\/])|\\\\[^\\/\s"'<>|]+|~(?=[\\/])|(?<![\w.:/-])/(?:Users|home|root|mnt|media|Volumes|private|tmp|var|opt|srv|data|run)(?=/))`;
/* 경로 마디: 띄어쓰기는 받되(고객 폴더 이름에 흔하다) 구분자 · 따옴표 · 금지 문자 · 줄바꿈 · 콜론에서 멈춘다. */
const PATH_RE = new RegExp(String.raw`${PATH_HEAD}(?:[\\/]+[^\\/"'<>|*?\r\n:]*)+`, 'g');
/* 마지막 마디가 파일 이름(확장자 있음)이면 그 이름과 뒤따르는 글만 남긴다. */
const FILE_TAIL = /^([^\\/"'<>|*?\r\n:]*?\.[A-Za-z0-9]{1,8})(?=$|[\s"'),;\]}])([\s\S]*)$/;

function maskPath(m) {
  const parts = m.split(/[\\/]+/);
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const f = last.match(FILE_TAIL);
  return f ? `<경로>/${f[1]}${f[2]}` : '<경로>';
}

/** 문자열의 홈 경로 · 사용자 이름 · 절대 경로(어느 드라이브든)를 가린다 — 앞 폴더(고객 이름 등)는 지우고 파일 이름만 남긴다. */
function maskString(s) {
  let out = String(s);
  const homes = new Set();
  try { const h = os.homedir(); if (h) { homes.add(h); homes.add(h.replace(/\\/g, '/')); } } catch { /* 홈 없음 */ }
  for (const h of homes) if (h.length > 3) out = out.split(h).join('~');
  out = out
    .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"']+/gi, '~')
    .replace(/(?<![\w.:/-])\/(?:home|Users)\/[^/\s"']+/g, '~');
  out = out.replace(PATH_RE, maskPath);
  let user = '';
  try { user = os.userInfo().username || ''; } catch { /* 없음 */ }
  if (user.length >= 3) out = out.replace(new RegExp(`(^|[^A-Za-z0-9])${escapeRe(user)}(?=$|[^A-Za-z0-9])`, 'g'), '$1***');
  return out;
}

/** 객체 안 모든 문자열을 가린다(키는 그대로). */
function maskPrivate(v) {
  if (typeof v === 'string') return maskString(v);
  if (Array.isArray(v)) return v.map(maskPrivate);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskPrivate(x)]));
  return v;
}

function lastLine(text) {
  return String(text || '').trim().split(/\r?\n/).filter((x) => x.trim()).slice(-1)[0] || '';
}

function spawnGate(bin, args, env, timeoutMs, errLabel) {
  return new Promise((resolve) => {
    const p = spawn(bin, args, { windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let timedOut = false;
    p.stdout.setEncoding('utf8');
    p.stderr.setEncoding('utf8');
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => { timedOut = true; p.kill(); }, timeoutMs);
    timer.unref();
    p.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, canFallback: true, error: new Error(`${errLabel} 실행 실패: ${maskString(e.message)}`) });
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      const cause = maskString(lastLine(err) || `종료 ${code}`);
      if (timedOut) return resolve({ ok: false, canFallback: false, error: new Error('모션색 계측 실패 — 시간 초과로 멈췄다') });
      if (code !== 0 && code !== 1) {
        const canFallback = code !== 2 || /처리되지 않은 오류/.test(err);
        return resolve({ ok: false, canFallback, error: new Error(`모션색 계측 실패 — ${cause}`) });
      }
      // 종료 0 · 1이라도 마지막 줄이 계측기 JSON이 아니면(미처리 예외 등) 판정으로 받지 않는다.
      let r;
      try {
        const line = out.trim().split(/\r?\n/).filter(Boolean).pop();
        r = JSON.parse(line);
      } catch {
        return resolve({
          ok: false,
          canFallback: true,
          error: new Error(`모션색 계측 실패 — 결과 JSON이 없다(종료 ${code})${err.trim() ? `: ${cause}` : ''}`),
        });
      }
      if (!r || typeof r !== 'object' || r.schema !== SCHEMA || !r.summary || typeof r.summary.pass !== 'boolean') {
        return resolve({
          ok: false,
          canFallback: true,
          error: new Error(`모션색 계측 실패 — 결과 JSON 모양이 틀렸다(종료 ${code})${err.trim() ? `: ${cause}` : ''}`),
        });
      }
      if ((code === 0) !== r.summary.pass) {
        return resolve({
          ok: false,
          canFallback: true,
          error: new Error(`모션색 계측 실패 — 종료 ${code}와 판정(pass ${r.summary.pass})이 어긋난다`),
        });
      }
      resolve({ ok: true, result: maskPrivate(r) });
    });
  });
}

function commonArgs(videoPath, opts) {
  const args = [path.resolve(videoPath), '--json'];
  if (opts.cutTable) args.push('--컷표', path.resolve(opts.cutTable));
  if (opts.outDir) args.push('--밖', path.resolve(opts.outDir));
  if (opts.fps) args.push('--fps', String(opts.fps));
  if (opts.resolution) args.push('--해상도', String(opts.resolution));
  if (opts.flickerFps) args.push('--플리커fps', String(opts.flickerFps));
  return args;
}

/** 영상 하나를 계측한다 → synk-motion-color-gate/v1 객체(가린 것). */
async function analyzeMotionColor(videoPath, opts = {}) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error(`영상 파일이 없다: ${maskString(path.basename(String(videoPath || '')))}`);
  }
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', ...(opts.env || {}) };
  const timeoutMs = Number(opts.timeoutMs) || 600_000;
  const tail = commonArgs(videoPath, opts);

  if (shouldUseRust(opts, env)) {
    const rustRes = await spawnGate(mediaGateBin(env), ['motion-color', ...tail], env, timeoutMs, 'Rust 계측기');
    if (rustRes.ok) return rustRes.result;
    if (!rustRes.canFallback || String(env.SYNK_MOTION_ENGINE || '').toLowerCase() === 'rust') {
      throw rustRes.error;
    }
  }

  const pyRes = await spawnGate(
    opts.python || pythonBin(),
    ['-I', '-X', 'utf8', opts.script || SCRIPT, ...tail],
    env,
    timeoutMs,
    '파이썬',
  );
  if (pyRes.ok) return pyRes.result;
  throw pyRes.error;
}

function parseArgs(argv) {
  const o = { video: null, cutTable: null, outDir: null, fps: null, resolution: null, json: false };
  const need = (i, a) => {
    const v = argv[i + 1];
    if (v == null || v === '' || String(v).startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--컷표') o.cutTable = need(i++, a);
    else if (a === '--밖') o.outDir = need(i++, a);
    else if (a === '--fps' || a === '--해상도') {
      const v = need(i++, a);
      const x = Number(v);
      if (!Number.isFinite(x) || x <= 0) throw new Error(`${a} 값이 0보다 큰 수가 아니다: ${maskString(v)}`);
      if (a === '--fps') o.fps = x; else o.resolution = x;
    } else if (a === '--json') o.json = true;
    else if (a.startsWith('--')) throw new Error(`모르는 인자 ${a}`);
    else if (o.video) throw new Error(`영상은 하나만 받는다: ${maskString(a)}`);
    else o.video = a;
  }
  return o;
}

async function main(argv = process.argv.slice(2)) {
  let o;
  try { o = parseArgs(argv); } catch (e) { console.error(`확인 불가: ${maskString(e.message)}`); return 2; }
  if (!o.video) {
    console.error('사용: node tools/모션색연속성.js <영상.mp4> [--컷표 <컷표.json>] [--밖 <폴더>] [--json]');
    return 2;
  }
  const r = await analyzeMotionColor(o.video, o);
  const s = r.summary;
  if (o.json) process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
  else {
    console.log(`${s.pass ? '통과' : '의심'} ${r.video} — 움직임 ${s.motionCount} · 플리커 ${s.flickerCount} · 색 튐 ${s.colorJumpCount} (${r.engine})`);
    for (const w of s.focusWindows) console.log(`  ${w.startSec.toFixed(2)}–${w.endSec.toFixed(2)}초 ${w.reason}`);
  }
  return s.pass ? 0 : 1;
}

module.exports = { analyzeMotionColor, maskPrivate, maskString, parseArgs, main, mediaGateBin, SCRIPT, SCHEMA };

if (require.main === module) {
  main().then((c) => { process.exitCode = c; }).catch((e) => { console.error(`확인 불가: ${maskString(e.message)}`); process.exitCode = 2; });
}
