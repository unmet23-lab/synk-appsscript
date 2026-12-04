// 라디오 제작 공용 도우미 — 해시 · 원자 저장 · PCM WAV 읽고 쓰기 · FFmpeg 입력 격리(-protocol_whitelist file,pipe).
// 설계 정본: docs/마케팅/synkbrief_AI토론라디오_설계.md (v4) §5-1 · §5-3.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SAMPLE_RATE = 48000;
export const CHANNELS = 2;
export const BITS = 16;
export const BYTES_PER_FRAME = CHANNELS * (BITS / 8);
export const JINGLE_SAMPLES = 86400; // 1.800초 @ 48kHz
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.allocUnsafe(4 * 1024 * 1024);
    for (;;) {
      const n = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!n) break;
      hash.update(n === buffer.length ? buffer : buffer.subarray(0, n));
    }
  } finally { fs.closeSync(fd); }
  return hash.digest('hex');
}

export function readJson(file, fallback) {
  if (!fs.existsSync(file)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`파일이 없습니다: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
}

// Windows는 백신이나 색인이 파일을 잠깐 붙잡으면 rename을 EPERM · EACCES · EBUSY로 거절한다 → 최대 1초쯤 짧게 다시 한다.
export function renameWithRetry(from, to, { attempts = 12, rename = fs.renameSync } = {}) {
  for (let i = 1; ; i += 1) {
    try { rename(from, to); return; } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || i >= attempts) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(15 * i, 100));
    }
  }
}

// 같은 폴더의 임시 파일에 쓰고 rename — 중간에 죽어도 반쯤 쓴 JSON이 남지 않는다.
export function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, data);
  renameWithRetry(tmp, file);
  return file;
}
export const writeJsonAtomic = (file, value) => writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`);

// ── 파일 잠금 ──────────────────────────────────────────────────────
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
/** 낡은 잠금을 원자적으로 치운다. 치우는 사람은 한 번에 하나뿐이고, 옮긴 뒤에도 본 그 잠금이 맞는지 다시 본다. */
function stealStaleLock(lockPath, seen, isStale) {
  const steal = `${lockPath}.steal`;
  try { fs.writeFileSync(steal, String(process.pid), { flag: 'wx' }); } catch {
    try { if (Date.now() - fs.statSync(steal).mtimeMs > 30000) fs.rmSync(steal, { force: true }); } catch { /* 이미 없음 */ }
    return;
  }
  try {
    if (readText(lockPath) !== seen || !isStale()) return;
    const staleTmp = `${lockPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.stale`;
    fs.renameSync(lockPath, staleTmp);
    if (readText(staleTmp) !== seen) { try { fs.linkSync(staleTmp, lockPath); } catch { /* 그사이 새 잠금이 생김 */ } }
    fs.rmSync(staleTmp, { force: true });
  } catch { /* 다른 쪽이 먼저 치움 */ } finally { fs.rmSync(steal, { force: true }); }
}
/**
 * 배타 파일 잠금(wx). 쥔 동안 heartbeatMs마다 수정 시각을 갱신하고, staleMs 넘게 갱신이 없으면 낡은 것으로 치운다.
 * checkPid면 같은 PC의 주인 프로세스를 함께 본다: 죽었으면 바로 치우고, 살아 있으면 aliveMaxMs까지 치우지 않는다.
 */
export async function withFileLock(lockPath, owner, fn, { retryMs = 200, maxWaitMs = 60000, staleMs = 360000, heartbeatMs = 60000, now = () => Date.now(), checkPid = false, aliveMaxMs = 2 * 60 * 60 * 1000, waitMessage } = {}) {
  const token = crypto.randomBytes(6).toString('hex');
  const started = now();
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  for (;;) {
    try {
      fs.writeFileSync(lockPath, `${owner} ${new Date(now()).toISOString()} pid=${process.pid} ${token}`, { flag: 'wx' });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST' && error.code !== 'EPERM' && error.code !== 'EBUSY') throw error; // Windows는 지우는 중인 파일에 EPERM을 준다
      const seen = readText(lockPath);
      const isStale = () => {
        try {
          const age = now() - fs.statSync(lockPath).mtimeMs;
          const pid = checkPid ? Number(/\bpid=(\d+)\b/.exec(seen || '')?.[1] || 0) : 0;
          if (pid) return pidAlive(pid) ? age > aliveMaxMs : true;
          return age > staleMs;
        } catch { return false; }
      };
      if (seen !== null && isStale()) {
        stealStaleLock(lockPath, seen, isStale);
        if (!fs.existsSync(lockPath)) continue;
      }
      if (now() - started >= maxWaitMs) throw Object.assign(new Error(waitMessage || `잠금을 ${Math.round(maxWaitMs / 1000)}초 안에 얻지 못했습니다: ${lockPath}`), { code: 'LOCK_BUSY' });
      await wait(retryMs);
    }
  }
  const mine = () => (readText(lockPath) || '').endsWith(token);
  const beat = setInterval(() => {
    try { if (mine()) { const t = new Date(now()); fs.utimesSync(lockPath, t, t); } } catch { /* 다음 번에 다시 */ }
  }, heartbeatMs);
  beat.unref?.();
  try { return await fn(); } finally {
    clearInterval(beat);
    if (mine()) fs.rmSync(lockPath, { force: true });
  }
}

/** 동기 배타 잠금. 이미 쥔 쪽이 살아 있으면 기다리지 않고 LOCK_BUSY, 주인이 죽었거나 2시간 넘은 잠금은 치운다. */
export function withFileLockSync(lockPath, owner, fn, { staleMs = 2 * 60 * 60 * 1000 } = {}) {
  const token = crypto.randomBytes(6).toString('hex');
  for (let tries = 1; ; tries += 1) {
    try { fs.writeFileSync(lockPath, `${owner} pid=${process.pid} ${token}`, { flag: 'wx' }); break; } catch (error) {
      if (!['EEXIST', 'EPERM', 'EBUSY'].includes(error.code)) throw error;
      const seen = readText(lockPath);
      const isStale = () => {
        const pid = Number(/\bpid=(\d+)\b/.exec(seen || '')?.[1] || 0);
        try { return (pid && !pidAlive(pid)) || Date.now() - fs.statSync(lockPath).mtimeMs > staleMs; } catch { return false; }
      };
      if (seen !== null && isStale()) stealStaleLock(lockPath, seen, isStale);
      if (tries >= 3 || fs.existsSync(lockPath)) throw Object.assign(new Error(`다른 실행이 다루는 중입니다: ${lockPath}`), { code: 'LOCK_BUSY' });
    }
  }
  try { return fn(); } finally { if ((readText(lockPath) || '').endsWith(token)) fs.rmSync(lockPath, { force: true }); }
}

// ── FFmpeg 입력 격리 ───────────────────────────────────────────────
export const ffmpegBin = () => process.env.FFMPEG || 'ffmpeg';
export const ffprobeBin = () => process.env.FFPROBE || 'ffprobe';
/** 로컬 파일 입력 하나. 모든 -i 앞에 -protocol_whitelist file,pipe를 붙여 HLS/M3U8 원격 참조(2차 SSRF)를 막는다. */
export const inputArgs = (file, before = []) => [...before, '-protocol_whitelist', 'file,pipe', '-i', file];

const FFPROBE_FLAGS = new Set(['-hide_banner', '-show_format', '-show_streams', '-show_packets', '-show_frames', '-show_chapters', '-show_programs', '-show_error', '-show_data', '-count_frames', '-count_packets', '-pretty', '-unit', '-prefix', '-byte_binary_prefix', '-sexagesimal', '-private', '-noprivate', '-bitexact']);
const positionals = (args) => args.map((a, i) => ({ a: String(a), i })).filter(({ a, i }) => !a.startsWith('-') && (i === 0 || !String(args[i - 1]).startsWith('-') || FFPROBE_FLAGS.has(args[i - 1]))).map(({ i }) => i);
function assertInput(args, at, i) {
  const j = args.lastIndexOf('-protocol_whitelist', i);
  if (j < 0 || j + 1 >= at || args[j + 1] !== 'file,pipe' || args.slice(j + 2, i).includes('-i')) throw new Error(`FFmpeg 입력 ${args[at]} 앞에 -protocol_whitelist file,pipe가 없습니다.`);
  if (/^[a-z][a-z0-9+.-]+:/i.test(String(args[at])) && !/^[a-z]:[\\/]/i.test(String(args[at]))) throw new Error(`FFmpeg에 원격·프로토콜 입력은 넘기지 않습니다: ${args[at]}`);
}
/**
 * 모든 입력 앞에 -protocol_whitelist file,pipe가 있는지 본다. -i 없이 부르는 ffprobe는 위치 인자가 입력이므로 그것도 본다
 * (-i가 있는 ffmpeg의 위치 인자는 출력이다).
 */
export function assertWhitelisted(args, { positionalInputs = !args.includes('-i') } = {}) {
  args.forEach((a, i) => { if (a === '-i') assertInput(args, i + 1, i); });
  if (positionalInputs) for (const i of positionals(args)) assertInput(args, i, i);
  return args;
}

export function runFfmpeg(args, { bin = ffmpegBin(), timeoutMs = 60 * 60 * 1000, spawnImpl = spawnSync } = {}) {
  const full = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', ...assertWhitelisted(args)];
  const r = spawnImpl(bin, full, { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`FFmpeg 실행 실패: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`FFmpeg 오류(${r.status}): ${String(r.stderr || '').trim().slice(-2000)}`);
  return r;
}
/** ffprobe 결과를 그대로 돌려준다(없거나 못 읽은 경우를 부른 쪽이 가린다). 입력을 찾지 못하는 호출은 검사할 수 없으므로 막는다. */
export function runFfprobe(args, { bin = ffprobeBin(), timeoutMs = 30000, spawnImpl = spawnSync } = {}) {
  assertWhitelisted(args, { positionalInputs: true });
  if (!args.includes('-i') && !positionals(args).length) throw new Error('ffprobe 입력 파일을 찾지 못했습니다(-protocol_whitelist 검사 불가).');
  return spawnImpl(bin, args, { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 });
}

// ── PCM WAV ────────────────────────────────────────────────────────
export function wavHeader(dataBytes, { sampleRate = SAMPLE_RATE, channels = CHANNELS, bits = BITS } = {}) {
  const h = Buffer.alloc(44);
  const blockAlign = channels * (bits / 8);
  h.write('RIFF', 0, 'ascii');
  h.writeUInt32LE(Math.min(0xFFFFFFFF, 36 + dataBytes), 4);
  h.write('WAVE', 8, 'ascii');
  h.write('fmt ', 12, 'ascii');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * blockAlign, 28);
  h.writeUInt16LE(blockAlign, 32);
  h.writeUInt16LE(bits, 34);
  h.write('data', 36, 'ascii');
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

/** 실제 WAV 헤더의 청크를 따라가 fmt · data 위치와 정확한 PCM 샘플(프레임) 수를 읽는다. */
export function readWavInfo(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const head = Buffer.alloc(12);
    fs.readSync(fd, head, 0, 12, 0);
    if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`WAV(RIFF/WAVE)가 아닙니다: ${file}`);
    let offset = 12;
    let fmt = null;
    const chunk = Buffer.alloc(8);
    while (offset + 8 <= size) {
      fs.readSync(fd, chunk, 0, 8, offset);
      const id = chunk.toString('ascii', 0, 4);
      let len = chunk.readUInt32LE(4);
      if (id === 'fmt ') {
        const b = Buffer.alloc(Math.min(len, 40));
        fs.readSync(fd, b, 0, b.length, offset + 8);
        fmt = { audioFormat: b.readUInt16LE(0), channels: b.readUInt16LE(2), sampleRate: b.readUInt32LE(4), bitsPerSample: b.readUInt16LE(14) };
        if (fmt.audioFormat === 0xFFFE && b.length >= 26) fmt.audioFormat = b.readUInt16LE(24); // WAVE_FORMAT_EXTENSIBLE의 하위 형식
      } else if (id === 'data') {
        if (!fmt) throw new Error(`fmt 청크가 data보다 뒤에 있습니다: ${file}`);
        const dataOffset = offset + 8;
        if (len === 0xFFFFFFFF || dataOffset + len > size) len = size - dataOffset; // 스트리밍 헤더는 실제 길이로
        const blockAlign = fmt.channels * (fmt.bitsPerSample / 8);
        if (len % blockAlign) len -= len % blockAlign;
        return { ...fmt, dataOffset, dataBytes: len, blockAlign, totalSamples: len / blockAlign, durationSec: len / blockAlign / fmt.sampleRate };
      }
      offset += 8 + len + (len % 2);
    }
    throw new Error(`data 청크가 없습니다: ${file}`);
  } finally { fs.closeSync(fd); }
}

export function assertStandardWav(info, file = '') {
  if (info.audioFormat !== 1 || info.sampleRate !== SAMPLE_RATE || info.channels !== CHANNELS || info.bitsPerSample !== BITS) {
    throw new Error(`48kHz 스테레오 16-bit PCM WAV가 아닙니다 ${file}: ${info.sampleRate}Hz ${info.channels}ch ${info.bitsPerSample}bit fmt=${info.audioFormat}`);
  }
  return info;
}

/** 인터리브 Int16 PCM을 표준 44바이트 헤더 WAV로 쓴다. */
export function writeWav(file, samples, opts = {}) {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  return writeFileAtomic(file, Buffer.concat([wavHeader(data.length, opts), data]));
}

/** [startFrame, endFrame) 구간을 모노(채널 평균, -1..1) Float32Array로 읽는다. 16-bit PCM 전용. */
export function readWavMono(file, startFrame = 0, endFrame = Infinity, info = readWavInfo(file)) {
  if (info.bitsPerSample !== 16 || info.audioFormat !== 1) throw new Error('16-bit PCM WAV만 읽습니다.');
  const s = Math.max(0, Math.floor(startFrame));
  const e = Math.min(info.totalSamples, Math.floor(endFrame));
  if (e <= s) return new Float32Array(0);
  const buf = Buffer.alloc((e - s) * info.blockAlign);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, buf.length, info.dataOffset + s * info.blockAlign); } finally { fs.closeSync(fd); }
  const out = new Float32Array(e - s);
  for (let i = 0; i < out.length; i += 1) {
    let sum = 0;
    for (let c = 0; c < info.channels; c += 1) sum += buf.readInt16LE((i * info.channels + c) * 2);
    out[i] = sum / info.channels / 32768;
  }
  return out;
}

/** writeSync는 일부만 쓸 수 있다 → 모든 바이트를 쓸 때까지 되풀이한다. */
export function writeFully(fd, buffer, n = buffer.length) {
  for (let off = 0; off < n;) {
    const w = fs.writeSync(fd, buffer, off, n - off);
    if (!(w > 0)) throw new Error('파일에 더 쓰지 못했습니다.');
    off += w;
  }
}
/** 파일의 PCM data 구간을 다른 fd로 그대로 복사한다(무손실, 4MB 조각). */
export function copyPcm(srcFile, info, outFd, startFrame = 0, endFrame = info.totalSamples) {
  const fd = fs.openSync(srcFile, 'r');
  let copied = 0;
  try {
    const buffer = Buffer.allocUnsafe(4 * 1024 * 1024 - ((4 * 1024 * 1024) % info.blockAlign));
    let pos = info.dataOffset + startFrame * info.blockAlign;
    let left = (endFrame - startFrame) * info.blockAlign;
    while (left > 0) {
      const n = fs.readSync(fd, buffer, 0, Math.min(buffer.length, left), pos);
      if (!n) throw new Error(`PCM 읽기가 일찍 끝났습니다: ${srcFile}`);
      writeFully(outFd, buffer, n);
      pos += n; left -= n; copied += n;
    }
  } finally { fs.closeSync(fd); }
  return copied / info.blockAlign;
}

/** WAV의 [startFrame, endFrame) 구간을 새 WAV로 자른다(쇼츠 오디오). */
export function cutWav(srcFile, dstFile, startFrame, endFrame) {
  const info = assertStandardWav(readWavInfo(srcFile), srcFile);
  const s = Math.max(0, Math.round(startFrame));
  const e = Math.min(info.totalSamples, Math.round(endFrame));
  if (e <= s) throw new Error(`자를 구간이 WAV 밖입니다(${srcFile}).`);
  fs.mkdirSync(path.dirname(dstFile), { recursive: true });
  const tmp = `${dstFile}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    writeFully(fd, wavHeader((e - s) * info.blockAlign));
    copyPcm(srcFile, info, fd, s, e);
  } finally { fs.closeSync(fd); }
  renameWithRetry(tmp, dstFile);
  return { path: dstFile, outPath: dstFile, samples: e - s, durationSec: (e - s) / info.sampleRate };
}

// ── 시간 표기 ──────────────────────────────────────────────────────
export function srtTime(ms) {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3600000), m = Math.floor((t % 3600000) / 60000), s = Math.floor((t % 60000) / 1000), r = t % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
}
export function chapterTime(sec) {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
/** 「1:02:03」 · 「14:58」 → 초. */
export const chapterSeconds = (stamp) => String(stamp).split(':').reduce((n, x) => n * 60 + Number(x), 0);
export const relPosix = (from, to) => path.relative(from, to).split(path.sep).join('/');
