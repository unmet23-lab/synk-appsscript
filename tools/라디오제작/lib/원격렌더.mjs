// 라디오 원격 렌더(2026-12-07): Rust 렌더러의 무거운 몸통 렌더(본편 16:9 · 쇼츠 9:16)만 32코어 일꾼 서버(synk-worker-1)에서 x264로 굽는다.
// 잠금 · 지문 · 건너뛰기 · 인트로 · 장작불 · 합본 · meta 기록은 렌더.mjs의 renderEpisode를 그대로 쓴다 — renderEpisode가 렌더러를 부르는 자리(spawnImpl)만
// 「서버에서 돌리고 SHA-256을 대조해 받아 오는」 함수로 바꿔 끼운다. 그래서 로컬 렌더와 결과 계약(파일 자리 · meta 칸 · 원자 교체)이 같다.
//
// 흐름: 렌더 입력 선별(명세 · 소리 · B-roll · 스튜디오 플레이트 · 글꼴 · 발행정보) → ~/radio-render-jobs/<작업ID>로 전송 · 원격 SHA 대조
//   → renderEpisode(잠금 안에서 처음 부를 때 로컬 입력이 보낸 것과 같은지 다시 본다) → 결과 MP4 · .meta.json 지문 대조 → 원격 작업 폴더 정리.
// fallbackLocal(--로컬대체 · SYNK_RADIO_REMOTE_FALLBACK=1)이면 서버를 못 쓰거나 원격 렌더러가 없을 때 로컬 renderEpisode로 그대로 한다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { renderEpisode, renderBrandIntroSync, renderOptionsKey, resolveIntroMeta, INTRO_OFFSET_SEC, RENDER_TIMEOUT_MS } from './렌더.mjs';
import { readJson, sha256, sha256File } from './공용.mjs';
import { STUDIO_PATH_KEYS } from './발행패키지.mjs';
import { resolveStudioAssets } from '../스튜디오/경로.mjs';
import { mixHearthMaster } from '../스튜디오/hearth_audio.mjs';
import { readElevenLabsKey } from '../스튜디오/intro_narration.mjs';

const require = createRequire(import.meta.url);

export const REMOTE_JOB_ROOT = '~/radio-render-jobs';
export const REMOTE_RENDER_BIN = '/opt/synk-worker/bin/synkbrief-radio-render';
export const REMOTE_ENCODER = 'x264'; // 서버는 GPU가 없는 리눅스 32코어다
const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const HEARTH_MISSING = '장작불 소리(fireplace_pd.flac)를 찾지 못했습니다 — --장작소리없음으로 끄거나 스튜디오 자산을 확인하세요.';

/** POSIX 셸 홑따옴표 */
export const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

const unavailable = (message, cause) => Object.assign(new Error(message), { remoteUnavailable: true, ...(cause ? { cause } : {}) });
const toPosix = (p) => p.split(path.sep).join('/');

/** 원격 렌더를 켤지: --원격 깃발 또는 SYNK_RADIO_REMOTE=1. */
export const remoteRequested = (o = {}, env = process.env) => !!o['--원격'] || env.SYNK_RADIO_REMOTE === '1';
/** 로컬 대체를 켤지: --로컬대체 깃발 또는 SYNK_RADIO_REMOTE_FALLBACK=1. */
export const fallbackRequested = (o = {}, env = process.env) => !!o['--로컬대체'] || env.SYNK_RADIO_REMOTE_FALLBACK === '1';

/** 서버를 부르기 전에 알 수 있는 「원격 불가」 까닭. 없으면 null. */
export function remoteDisabledReason({ env = process.env, keyExists = () => fs.existsSync(path.join(require('node:os').homedir(), '.ssh', 'synk_worker')) } = {}) {
  if (env.SYNK_일꾼 === '끔') return 'SYNK_일꾼=끔';
  if (env.SYNK_RADIO_REMOTE === '끔') return 'SYNK_RADIO_REMOTE=끔';
  if (!keyExists()) return '이 PC에 일꾼 열쇠(~/.ssh/synk_worker)가 없다';
  return null;
}

/** 명세 한 장이 가리키는 로컬 파일 경로들(명세 폴더 기준으로 푼 절대 경로)과, 각 경로를 바꿔 쓸 자리. */
function manifestPathRefs(m) {
  const refs = [];
  const add = (get, set) => { const v = get(); if (typeof v === 'string' && v.trim()) refs.push({ value: v, set }); };
  add(() => m.audioWavPath, (v) => { m.audioWavPath = v; });
  if (m.fonts && typeof m.fonts === 'object') for (const k of Object.keys(m.fonts)) add(() => m.fonts[k], (v) => { m.fonts[k] = v; });
  for (const c of Array.isArray(m.cueSheet) ? m.cueSheet : []) for (const a of Array.isArray(c?.assets) ? c.assets : []) add(() => a?.path, (v) => { a.path = v; });
  if (m.studio && typeof m.studio === 'object') for (const k of STUDIO_PATH_KEYS) add(() => m.studio[k], (v) => { m.studio[k] = v; });
  return refs;
}

/**
 * 회차 폴더에서 원격 렌더에 필요한 입력만 고른다.
 * 회차 폴더 안 파일은 같은 상대 자리로, 밖 파일(스튜디오 플레이트 · 글꼴 등)은 _ext/<경로 지문>/<이름>으로 보내고, 명세 사본의 경로를 그 자리로 고쳐 쓴다.
 * 돌려줌: { files: [{ local, rel }], manifests: [{ local, rel, text, sourceSha256 }], manifestMap: Map(로컬 절대 경로 → 원격 상대 경로) }
 */
export function planRemoteInputs(episodeDir, { includeShorts = true } = {}) {
  const dir = path.resolve(episodeDir);
  const files = new Map(); // local → rel
  const relOf = (abs) => {
    const r = path.relative(dir, abs);
    if (r && !r.startsWith('..') && !path.isAbsolute(r)) return toPosix(r);
    return `_ext/${sha256(path.resolve(abs).toLowerCase()).slice(0, 16)}/${path.basename(abs)}`;
  };
  const addFile = (abs, why) => {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error(`렌더 입력이 없습니다(${why}): ${abs}`);
    if (!files.has(abs)) files.set(abs, relOf(abs));
    return files.get(abs);
  };
  const mainManifest = path.join(dir, 'render_manifest.json');
  if (!fs.existsSync(mainManifest)) throw new Error('render_manifest.json이 없습니다 — 매니페스트 단계를 먼저 하세요.');
  const manifestPaths = [mainManifest];
  if (includeShorts) {
    for (const s of readJson(path.join(dir, 'shorts', 'shorts.json'), []) || []) {
      if (!/^[A-Za-z0-9_-]+$/.test(String(s.id))) throw new Error(`쇼츠 이름이 잘못됐습니다: ${s.id}`);
      const p = path.resolve(dir, s.manifestPath || path.join('shorts', `${s.id}_render_manifest.json`));
      if (!p.startsWith(dir + path.sep)) throw new Error(`쇼츠 명세가 회차 폴더 밖에 있습니다: ${s.manifestPath}`);
      if (fs.existsSync(p)) manifestPaths.push(p); // 없으면 renderEpisode가 알맞은 말로 멈춘다
    }
  }
  const manifests = [];
  const manifestMap = new Map();
  for (const local of manifestPaths) {
    const raw = fs.readFileSync(local, 'utf8');
    const m = JSON.parse(raw);
    const rel = relOf(local);
    const mdir = path.dirname(local);
    for (const ref of manifestPathRefs(m)) {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(ref.value)) throw new Error(`명세에 원격 경로가 있습니다: ${ref.value}`);
      const abs = path.isAbsolute(ref.value) ? path.resolve(ref.value) : path.resolve(mdir, ref.value);
      const fileRel = addFile(abs, path.basename(local));
      ref.set(path.posix.relative(path.posix.dirname(rel), fileRel) || path.posix.basename(fileRel));
    }
    const text = `${JSON.stringify(m, null, 2)}\n`;
    manifests.push({ local, rel, text, sourceSha256: sha256(raw) });
    manifestMap.set(path.resolve(local), rel);
  }
  // 인트로 글은 로컬에서 쓰지만, 원격 작업 폴더만 보고도 어느 회차인지 알 수 있게 함께 둔다.
  const info = path.join(dir, '발행정보.json');
  if (fs.existsSync(info)) addFile(info, '발행정보');
  for (const m of manifests) files.delete(m.local); // 명세는 고쳐 쓴 사본으로 보낸다
  return { dir, files: [...files].map(([local, rel]) => ({ local, rel })), manifests, manifestMap };
}

/** 렌더러 인자(renderManifest가 만드는 꼴)를 읽는다. */
export function parseRendererArgs(args) {
  const o = { manifest: null, out: null, encoder: null, pipeFormat: 'yuv420p', preview: null, skipFfprobe: false };
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--manifest') o.manifest = args[++i];
    else if (a === '--out') o.out = args[++i];
    else if (a === '--encoder') o.encoder = args[++i];
    else if (a === '--pipe-format') o.pipeFormat = args[++i];
    else if (a === '--preview-frames') o.preview = args[++i];
    else if (a === '--skip-ffprobe') o.skipFfprobe = true;
    else throw new Error(`원격 렌더가 모르는 렌더러 인자: ${a}`);
  }
  if (!o.manifest || !o.out) throw new Error('렌더러 인자에 --manifest · --out이 없습니다');
  if (!['yuv420p', 'rgb24'].includes(o.pipeFormat)) throw new Error(`프레임 형식이 올바르지 않습니다: ${o.pipeFormat}`);
  return o;
}

const safeRel = (rel) => {
  const s = String(rel || '');
  if (!s || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.includes('\0') || s.split('/').some((p) => !p || p === '.' || p === '..')) throw new Error(`원격 상대 경로가 올바르지 않습니다: ${rel}`);
  return s;
};

/** 원격에서 렌더러 한 번을 돌리는 bash 스크립트. 성공하면 렌더러 JSON 뒤에 @@RADIO_OK <sha256> <bytes>(미리보기는 @@PREVIEW_OK)를 낸다. */
export function remoteRenderCommand({ jobId, manifestRel, outRel, previewRel = null, pipeFormat = 'yuv420p', skipFfprobe = false, encoder = REMOTE_ENCODER, remoteBin = REMOTE_RENDER_BIN }) {
  if (!JOB_ID.test(String(jobId || ''))) throw new Error(`작업 ID 형식 오류: ${jobId}`);
  if (!['x264', 'auto', 'nvenc'].includes(encoder)) throw new Error(`인코더가 올바르지 않습니다: ${encoder}`);
  const m = safeRel(manifestRel), out = safeRel(outRel), pv = previewRel ? safeRel(previewRel) : null;
  const log = `${out}.log`, json = `${out}.json`;
  const args = ['--manifest', m, '--out', out, '--encoder', encoder, '--pipe-format', pipeFormat, ...(pv ? ['--preview-frames', pv] : []), ...(skipFfprobe ? ['--skip-ffprobe'] : [])];
  return [
    'set -euo pipefail',
    `JOB_DIR=${REMOTE_JOB_ROOT}/${jobId}`,
    'cd "$JOB_DIR"',
    `printf '%s %s\\n' "$$" "$(sed 's/^.*) //' "/proc/$$/stat" 2>/dev/null | awk '{print $20}')" > "$JOB_DIR/.active.pid"`,
    'trap \'rm -f "$JOB_DIR/.active.pid"\' EXIT',
    'trap \'exit 143\' INT TERM',
    `BIN=${shq(remoteBin)}`,
    '[ -x "$BIN" ] || { echo "원격 렌더러가 없다: $BIN" >&2; exit 127; }',
    `mkdir -p "$(dirname ${shq(out)})"${pv ? ` ${shq(pv)}` : ''}`,
    `rm -f ${shq(out)}`,
    'rc=0',
    `"$BIN" ${args.map(shq).join(' ')} </dev/null >${shq(json)} 2>${shq(log)} || rc=$?`,
    `cat ${shq(json)}`,
    `if [ "$rc" -ne 0 ]; then tail -c 4000 ${shq(log)} >&2; exit "$rc"; fi`,
    `test -s ${shq(out)}`,
    `echo "@@RADIO_OK $(sha256sum ${shq(out)} | awk '{print $1}') $(stat -c %s ${shq(out)})"`,
    ...(pv ? [
      `tar -C ${shq(pv)} -cf ${shq(`${pv}.tar`)} .`,
      `echo "@@PREVIEW_OK $(sha256sum ${shq(`${pv}.tar`)} | awk '{print $1}') $(stat -c %s ${shq(`${pv}.tar`)})"`,
    ] : []),
  ].join('\n') + '\n';
}

/** 연결이 끊겨도 남은 원격 작업까지 멈추고 작업 폴더를 지운다(일꾼렌더와 같은 규칙 · 뿌리만 다르다). */
export function remoteCleanupCommand(jobId) {
  if (!JOB_ID.test(String(jobId || ''))) throw new Error(`작업 ID 형식 오류: ${jobId}`);
  const 일꾼렌더 = require('../../일꾼렌더.js');
  const cmd = 일꾼렌더.원격정리명령(jobId).replace('d=~/render-jobs/', `d=${REMOTE_JOB_ROOT}/`);
  // 일꾼렌더의 정리 명령 꼴이 바뀌어 뿌리를 못 바꾸면 남의 뿌리(render-jobs)를 지우게 된다 — 보내기 전에 멈춘다.
  if (!cmd.includes(`d=${REMOTE_JOB_ROOT}/`) || cmd.includes('~/render-jobs')) throw new Error('원격 정리 명령의 뿌리를 radio-render-jobs로 바꾸지 못했습니다(일꾼렌더 형식이 바뀌었습니다)');
  return cmd;
}

/** 원격 작업 폴더를 치운다. 실패해도 원래 결과를 가리지 않고, 작업 ID와 까닭을 로그에 남긴다. */
export function cleanupRemote(transport, jobId, log = () => {}) {
  try {
    const r = transport.exec(remoteCleanupCommand(jobId), { timeoutMs: 30000 });
    if (!r || r.error || r.status !== 0) {
      const why = r?.error?.message || `종료 ${r?.status ?? r?.signal ?? '알 수 없음'}`;
      log(`[원격렌더] 원격 작업 정리 실패(${jobId}): ${why}${r?.stderr ? ` · ${String(r.stderr).trim().slice(-200)}` : ''}`);
      return false;
    }
    return true;
  } catch (e) {
    log(`[원격렌더] 원격 작업 정리 실패(${jobId}): ${e.message}`);
    return false;
  }
}

/** 로컬 파일을 받아 지문을 대조하고 맞을 때만 target으로 원자 교체한다. */
function downloadVerified(transport, remoteAbs, target, { sha, bytes, timeoutMs }) {
  const tmp = `${target}.dl.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
  try {
    const r = transport.download(remoteAbs, tmp, { timeoutMs });
    if (r.error || r.status !== 0) throw unavailable(`원격 결과 내려받기 실패(${r.status ?? r.error?.message}): ${String(r.stderr || '').slice(-300)}`);
    const got = sha256File(tmp), size = fs.statSync(tmp).size;
    if (got !== sha || size !== bytes) throw new Error(`원격 결과 지문 불일치: 기대 ${sha}(${bytes}B) · 받음 ${got}(${size}B)`);
    fs.renameSync(tmp, target);
    return { sha256: got, bytes: size };
  } finally { fs.rmSync(tmp, { force: true }); }
}

/**
 * renderEpisode에 끼울 spawnImpl — 렌더러 한 번을 서버에서 돌리고, 결과 MP4를 SHA-256 대조 뒤 renderManifest가 기다리는 --out 자리로 원자 교체한다.
 * 처음 불릴 때(= renderEpisode가 회차 잠금을 쥔 뒤) 로컬 입력이 보낸 것과 같은지 다시 본다(recheck).
 */
export function createRemoteSpawn({ transport, jobId, manifestMap, recheck = () => {}, remoteBin = REMOTE_RENDER_BIN, log = () => {}, extractTar = extractTarSync, onUnavailable = () => {} }) {
  let n = 0, checked = false;
  const jobAbs = `${transport.home}/radio-render-jobs/${jobId}`;
  return (_exe, args, opts = {}) => {
    try {
      if (!checked) { recheck(); checked = true; }
      const p = parseRendererArgs(args);
      const manifestRel = manifestMap.get(path.resolve(p.manifest));
      if (!manifestRel) throw new Error(`보내지 않은 명세입니다: ${p.manifest}`);
      n += 1;
      const outRel = `_out/${n}.mp4`, previewRel = p.preview ? `_preview/${n}` : null;
      if (p.encoder && p.encoder !== REMOTE_ENCODER) log(`원격은 GPU가 없어 ${p.encoder} 대신 x264로 굽습니다.`);
      // renderManifest가 timeout을 안 넘겨도 ssh 기본(2분)에 끊기지 않게 로컬 렌더와 같은 한도를 쓴다.
      const timeoutMs = opts.timeout ?? RENDER_TIMEOUT_MS;
      const r = transport.exec('bash -s', { input: remoteRenderCommand({ jobId, manifestRel, outRel, previewRel, pipeFormat: p.pipeFormat, skipFfprobe: p.skipFfprobe, remoteBin }), timeoutMs });
      const stdout = String(r.stdout || '');
      if (r.error || r.status === 255) onUnavailable(unavailable(`렌더 중 일꾼 서버 연결이 끊겼습니다(${r.status ?? r.error?.message ?? r.signal})`, r.error));
      if (r.error || r.status !== 0) return { status: r.status ?? null, error: r.error, signal: r.signal, stdout, stderr: `${r.stderr || ''}${r.status === 255 ? '\n(일꾼 서버 연결이 끊겼습니다)' : ''}` };
      const ok = /^@@RADIO_OK ([a-f0-9]{64}) (\d+)\r?$/m.exec(stdout);
      if (!ok) throw new Error('원격 결과 표식(@@RADIO_OK)을 찾지 못했습니다');
      downloadVerified(transport, `${jobAbs}/${outRel}`, path.resolve(p.out), { sha: ok[1], bytes: Number(ok[2]), timeoutMs });
      const pv = /^@@PREVIEW_OK ([a-f0-9]{64}) (\d+)\r?$/m.exec(stdout);
      if (previewRel && pv) {
        const tarFile = `${path.resolve(p.preview)}.${process.pid}.tar`;
        try {
          downloadVerified(transport, `${jobAbs}/${previewRel}.tar`, tarFile, { sha: pv[1], bytes: Number(pv[2]), timeoutMs });
          fs.mkdirSync(p.preview, { recursive: true });
          extractTar(tarFile, p.preview);
        } finally { fs.rmSync(tarFile, { force: true }); }
      }
      return { status: 0, stdout: stdout.split(/\r?\n/).filter((l) => !l.startsWith('@@')).join('\n'), stderr: String(r.stderr || '') };
    } catch (error) {
      if (error?.remoteUnavailable) onUnavailable(error);
      return { status: null, error, stdout: '', stderr: '' };
    }
  };
}

function localTar() {
  try { return require('../../일꾼블렌더.js').로컬tar(); } catch { return 'tar'; }
}
function extractTarSync(tarFile, dir) {
  const r = spawnSync(localTar(), ['-xf', tarFile, '-C', dir], { encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) throw new Error(`미리보기 묶음 풀기 실패: ${r.error?.message || r.stderr}`);
}

/** 서버에 입력을 보내고(회차 폴더 안은 tar 한 번, 밖은 하나씩, 명세는 고쳐 쓴 사본) 원격 sha256sum으로 모두 대조한다. 돌려줌: 로컬 지문 목록. */
export async function uploadInputs(transport, plan, jobId) {
  const expected = [];
  for (const f of plan.files) expected.push({ rel: safeRel(f.rel), local: f.local, sha: sha256File(f.local) });
  const inside = plan.files.filter((f) => !f.rel.startsWith('_ext/'));
  const ext = plan.files.filter((f) => f.rel.startsWith('_ext/'));
  const mk = transport.exec(`mkdir -p ${REMOTE_JOB_ROOT}/${jobId}`, { timeoutMs: 30000 });
  if (mk.error || mk.status !== 0) throw unavailable(`원격 작업 폴더를 만들지 못했다: ${String(mk.stderr || mk.error?.message || '').slice(0, 300)}`);
  if (inside.length) await transport.uploadTar(plan.dir, inside.map((f) => f.rel), jobId);
  for (const f of ext) await transport.uploadFile(f.local, f.rel, jobId);
  for (const m of plan.manifests) {
    const r = transport.exec(`cd ${REMOTE_JOB_ROOT}/${jobId} && mkdir -p -- "$(dirname -- ${shq(safeRel(m.rel))})" && cat > ${shq(m.rel)}`, { input: m.text, timeoutMs: 60000 });
    if (r.error || r.status !== 0) throw unavailable(`명세 전송 실패(${m.rel}): ${String(r.stderr || '').slice(0, 300)}`);
    expected.push({ rel: m.rel, sha: sha256(m.text) });
  }
  const sum = transport.exec(`cd ${REMOTE_JOB_ROOT}/${jobId} && sha256sum -- ${expected.map((e) => shq(e.rel)).join(' ')}`, { timeoutMs: 10 * 60000 });
  if (sum.error || sum.status !== 0) throw unavailable(`원격 입력 지문 확인 실패: ${String(sum.stderr || '').slice(0, 300)}`);
  const got = new Map();
  for (const line of String(sum.stdout || '').split(/\r?\n/)) { const mm = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(line); if (mm) got.set(mm[2], mm[1]); }
  for (const e of expected) if (got.get(e.rel) !== e.sha) throw unavailable(`보낸 입력의 지문이 다릅니다: ${e.rel}`);
  return expected;
}

/** 잠금 안에서 다시 본다: 보낸 뒤 로컬 입력(소리 · 명세 · 자산)이 바뀌었으면 원격 결과가 지금 회차와 다르므로 멈춘다. */
export function makeRecheck(plan, expected) {
  return () => {
    for (const e of expected) if (e.local && sha256File(e.local) !== e.sha) throw new Error(`원격으로 보낸 뒤 입력이 바뀌었습니다: ${e.rel} — 렌더를 다시 하세요.`);
    for (const m of plan.manifests) if (sha256(fs.readFileSync(m.local, 'utf8')) !== m.sourceSha256) throw new Error(`원격으로 보낸 뒤 명세가 바뀌었습니다: ${m.rel} — 렌더를 다시 하세요.`);
  };
}

/** 로컬 renderEpisode와 같은 고르기를 spawnImpl이 있어도 지키게 하는 훅들(인트로 · 장작불 · 나레이션). 호출자가 준 훅은 그대로 쓴다. */
export function localEquivalentHooks(opts = {}, { studioAssetsImpl = opts.studioAssetsImpl || resolveStudioAssets, hasNarrationKeyImpl = opts.hasNarrationKeyImpl || (() => !!readElevenLabsKey()) } = {}) {
  let assets = null;
  const studioAssets = () => (assets ??= studioAssetsImpl());
  const fireOf = () => { try { const f = studioAssets().files; return f.fireplace || f.fireplaceLoop || null; } catch { return null; } };
  const hooks = { studioAssetsImpl: studioAssets };
  // 기본 renderEpisode는 spawnImpl이 없을 때 인트로를 켜고, 나레이션은 일레븐랩스 키가 있을 때만 켠다.
  hooks.renderIntroImpl = opts.renderIntroImpl || ((o) => renderBrandIntroSync({ ...o, studioAssets: studioAssets() }));
  const narration = opts.withIntroNarration ?? 'auto';
  hooks.withIntroNarration = narration === 'auto' && !opts.renderIntroImpl ? (hasNarrationKeyImpl() ? 'auto' : false) : narration;
  // 기본 renderEpisode는 'auto'일 때 장작불 소리가 있어야 켠다.
  const hearth = opts.withHearth ?? 'auto';
  hooks.withHearth = hearth === 'auto' && !opts.mixHearthImpl ? (fireOf() ? 'auto' : false) : hearth;
  hooks.mixHearthImpl = opts.mixHearthImpl || ((o) => {
    if (!o.fireplacePath) throw new Error(HEARTH_MISSING);
    const files = studioAssets().files;
    mixHearthMaster({ ...o, seamlessLoop: !!files.fireplace && o.fireplacePath === files.fireplace });
  });
  return hooks;
}

/** 끝난 결과의 MP4와 .meta.json 지문이 서로 맞는지 본다. */
export function verifyRenderedMeta(episodeDir, r) {
  const at = (...p) => path.join(path.resolve(episodeDir), ...p);
  const mp4 = at('render', 'episode_16x9.mp4');
  const meta = readJson(at('render', 'episode_16x9.meta.json'), null);
  const actual = sha256File(mp4);
  if (!meta || meta.mp4Sha256 !== actual || r.main.mp4Sha256 !== actual) throw new Error('원격 렌더 뒤 본편 영상과 .meta.json 지문이 맞지 않습니다 — 렌더를 다시 하세요.');
  for (const s of r.shorts || []) {
    const smeta = readJson(at('shorts', `${s.id}.meta.json`), null);
    const sActual = sha256File(at('shorts', `${s.id}.mp4`));
    if (!smeta || smeta.mp4Sha256 !== sActual || s.mp4Sha256 !== sActual) throw new Error(`원격 렌더 뒤 ${s.id} 쇼츠 영상과 .meta.json 지문이 맞지 않습니다 — 렌더를 다시 하세요.`);
  }
  return true;
}

/** 렌더.mjs finishedMain · finishedShort와 같은 기준: 소리 · 명세 · 렌더 선택 · 영상 지문이 모두 지금과 같은가. */
function metaMatches(mp4, metaFile, { wavSha, manifestSha256, optionsKey, legacyKey = null }) {
  let meta;
  try { meta = readJson(metaFile, null); } catch { return false; }
  if (!meta || meta.episodeWavSha256 !== wavSha || meta.manifestSha256 !== manifestSha256 || !fs.existsSync(mp4)) return false;
  if ((meta.renderOptionsKey ?? legacyKey) !== optionsKey) return false;
  return meta.mp4Sha256 === sha256File(mp4);
}

/**
 * 서버를 켜기 전에 본다: 이번 렌더가 만들 본편과 쇼츠가 모두 이미 최신인가(overwrite면 늘 false).
 * opts는 renderEpisode에 넘길 선택(localEquivalentHooks를 얹은 꼴)이다. renderEpisode와 같은 지문 · 선택 지문을 계산하고,
 * 입력이 어긋나 renderEpisode가 멈출 회차는 false로 돌려 원래 경로가 알맞은 말로 멈추게 한다.
 */
export function allOutputsUpToDate(episodeDir, opts = {}) {
  if (opts.overwrite) return false;
  try {
    const dir = path.resolve(episodeDir);
    const at = (...p) => path.join(dir, ...p);
    const wavSha = readJson(at('chapters.json'), null)?.episodeWavSha256;
    if (!wavSha || !fs.existsSync(at('episode_full.wav')) || sha256File(at('episode_full.wav')) !== wavSha) return false;
    const lineage = readJson(at('render_manifest.meta.json'), null);
    if (!lineage || lineage.audioWavSha256 !== wavSha) return false;
    const manifestSha256 = sha256File(at('render_manifest.json'));
    if (lineage.renderManifestSha256 && lineage.renderManifestSha256 !== manifestSha256) return false;
    const { withIntro = 'auto', withHearth = 'auto', withIntroNarration = 'auto', introMeta = null, renderIntroImpl = null, mixHearthImpl = null, hasNarrationKeyImpl = () => !!readElevenLabsKey(), spawnImpl = 'remote' } = opts;
    // 원격 경로처럼 spawnImpl이 있다고 보고 renderEpisode의 고르기를 그대로 따른다(로컬 대체 훅을 얹으면 로컬 기본과 같은 값이 된다).
    const manifest = readJson(at('render_manifest.json'), {}) || {};
    const studioTheme = manifest.studio?.theme === 'studio3d' ? 'studio3d' : 'classic';
    const isStudio = studioTheme === 'studio3d';
    const introOn = withIntro === true || (withIntro === 'auto' && isStudio && (!spawnImpl || !!renderIntroImpl));
    if (withHearth === 'auto' && isStudio && !mixHearthImpl) return false; // 장작불 소리 유무를 여기서 단정하지 않는다
    const hearthOn = withHearth === true || (withHearth === 'auto' && isStudio && !!mixHearthImpl);
    const intro = introOn ? resolveIntroMeta(dir, manifest, introMeta) : null;
    const introNarration = introOn ? (withIntroNarration === true || (withIntroNarration === 'auto' && (!!renderIntroImpl || hasNarrationKeyImpl()))) : undefined;
    const optionsKey = renderOptionsKey({ studioTheme, introOffsetSec: introOn ? INTRO_OFFSET_SEC : 0, hearthMixed: hearthOn, intro, introNarration });
    if (!metaMatches(at('render', 'episode_16x9.mp4'), at('render', 'episode_16x9.meta.json'), { wavSha, manifestSha256, optionsKey, legacyKey: renderOptionsKey() })) return false;
    if (opts.includeShorts === false) return true;
    for (const s of readJson(at('shorts', 'shorts.json'), []) || []) {
      if (!/^[A-Za-z0-9_-]+$/.test(String(s.id))) return false;
      const mp = path.resolve(dir, s.manifestPath || path.join('shorts', `${s.id}_render_manifest.json`));
      if (!mp.startsWith(dir + path.sep) || !fs.existsSync(mp)) return false;
      const sSha = sha256File(mp);
      if (s.episodeWavSha256 !== wavSha || s.manifestSha256 !== sSha) return false;
      const sTheme = (readJson(mp, {}) || {}).studio?.theme === 'studio3d' ? 'studio3d' : 'classic';
      const sHearth = sTheme === 'studio3d' && withHearth !== false && !!mixHearthImpl;
      if (!metaMatches(at('shorts', `${s.id}.mp4`), at('shorts', `${s.id}.meta.json`), { wavSha, manifestSha256: sSha, optionsKey: renderOptionsKey({ studioTheme: sTheme, introOffsetSec: 0, hearthMixed: sHearth }) })) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** 기본 연결: 일꾼서버.js로 서버를 켜고 SSH로 보낸다 · 받는다. */
export async function defaultTransport() {
  const 일꾼서버 = require('../../일꾼서버.js');
  let 주소;
  try { 주소 = await 일꾼서버.주소얻기({ 켜기: true }); } catch (e) { throw unavailable(`일꾼 서버 확인 실패: ${e.message}`, e); }
  if (!주소) throw unavailable('일꾼 서버를 켜지 못했다(스팟 자리 없음일 수 있다)');
  const sshArgs = 일꾼서버.ssh인자(주소);
  const pipeTo = (src, remoteCmd, what) => new Promise((resolve, reject) => {
    const ssh = spawn('ssh', [...sshArgs, remoteCmd], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '', done = false;
    const fail = (e) => { if (done) return; done = true; try { ssh.kill(); } catch { /* 끝났다 */ } try { src.kill?.(); src.destroy?.(); } catch { /* 끝났다 */ } reject(e); };
    const timer = setTimeout(() => fail(unavailable(`${what} 시간 초과(30분)`)), 30 * 60000);
    ssh.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    ssh.stdin.on('error', () => { /* close에서 본다 */ });
    ssh.on('error', (e) => { clearTimeout(timer); fail(unavailable(`ssh 실행 실패: ${e.message}`)); });
    const out = src.stdout || src;
    out.on('error', (e) => { clearTimeout(timer); fail(new Error(`${what} 읽기 실패: ${e.message}`)); });
    out.pipe(ssh.stdin);
    let srcCode = src.stdout ? null : 0;
    if (src.stdout) {
      let srcErr = '';
      src.stderr?.on('data', (d) => { if (srcErr.length < 4000) srcErr += d; });
      src.on('error', (e) => { clearTimeout(timer); fail(new Error(`tar 실행 실패: ${e.message}`)); });
      src.on('close', (c) => { srcCode = c ?? 1; if (srcCode !== 0) { clearTimeout(timer); fail(new Error(`로컬 tar 묶기 실패(${srcCode}): ${srcErr.slice(0, 300)}`)); } });
    }
    ssh.on('close', (c) => {
      clearTimeout(timer);
      if (c !== 0) return fail(unavailable(`${what} 실패(${c}): ${err.slice(0, 300)}`));
      const settle = () => { if (!done) { done = true; resolve(); } };
      if (srcCode === null) src.once('close', (sc) => (sc === 0 ? settle() : fail(new Error(`로컬 tar 묶기 실패(${sc})`)))); else settle();
    });
  });
  return {
    name: 일꾼서버.서버이름,
    home: `/home/${일꾼서버.사용자}`,
    exec(cmd, { input, timeoutMs = 120000 } = {}) {
      return spawnSync('ssh', [...sshArgs, cmd], { input, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 << 20, windowsHide: true });
    },
    download(remoteAbs, localFile, { timeoutMs = 60 * 60000 } = {}) {
      const fd = fs.openSync(localFile, 'w');
      try { return spawnSync('ssh', [...sshArgs, `cat ${shq(remoteAbs)}`], { stdio: ['ignore', fd, 'pipe'], encoding: 'utf8', timeout: timeoutMs, windowsHide: true }); } finally { fs.closeSync(fd); }
    },
    uploadTar(baseDir, rels, jobId) {
      const tar = spawn(localTar(), ['-cf', '-', '-C', baseDir, ...rels.map((r) => `./${r}`)], { windowsHide: true });
      return pipeTo(tar, `tar -xf - -m -C ${REMOTE_JOB_ROOT}/${jobId}`, '회차 입력 전송');
    },
    uploadFile(localFile, rel, jobId) {
      return pipeTo(fs.createReadStream(localFile), `cd ${REMOTE_JOB_ROOT}/${jobId} && mkdir -p -- "$(dirname -- ${shq(rel)})" && cat > ${shq(rel)}`, `${path.basename(localFile)} 전송`);
    },
  };
}

/**
 * 원격 렌더. 결과 꼴은 renderEpisode와 같고 worker · jobId 칸이 더해진다(로컬 대체면 worker: 'local-fallback' · fallbackReason).
 * 덧(시험용): renderEpisodeImpl · transportFactory · env · keyExists · log
 */
export async function renderEpisodeRemote({ episodeDir, encoder = 'auto', includeShorts = true, overwrite = false, timeoutMs, fallbackLocal, keepRemote = false, remoteBin = REMOTE_RENDER_BIN,
  renderEpisodeImpl = renderEpisode, transportFactory = defaultTransport, env = process.env, keyExists, log = (m) => console.error(m), ...rest } = {}) {
  if (!episodeDir || !fs.existsSync(episodeDir)) throw new Error(`회차 폴더가 없습니다: ${episodeDir}`);
  const fallbackOn = fallbackLocal ?? env.SYNK_RADIO_REMOTE_FALLBACK === '1';
  const localOpts = { episodeDir, encoder, includeShorts, overwrite, ...(timeoutMs ? { timeoutMs } : {}), ...rest };
  const runLocal = (reason) => {
    log(`[원격렌더] 원격 렌더 불가(${reason}) → 이 PC에서 렌더합니다.`);
    return { ...renderEpisodeImpl(localOpts), worker: 'local-fallback', fallbackReason: reason };
  };
  if (!overwrite) {
    const hooked = { ...localOpts, ...localEquivalentHooks(rest) };
    if (allOutputsUpToDate(episodeDir, hooked)) {
      log('[원격렌더] 본편과 쇼츠가 이미 최신입니다 — 일꾼 서버를 켜지 않습니다.');
      return { ...renderEpisodeImpl(hooked), remote: false, skippedRemote: true };
    }
  }
  let transport = null;
  const jobId = `radio-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  let plan, expected;
  try {
    const why = remoteDisabledReason({ env, ...(keyExists ? { keyExists } : {}) });
    if (why) throw unavailable(why);
    plan = planRemoteInputs(episodeDir, { includeShorts });
    transport = await transportFactory();
    const bin = transport.exec(`[ -x ${shq(remoteBin)} ] && echo @@BIN_OK`, { timeoutMs: 30000 });
    if (bin.error || bin.status === 255) throw unavailable(`일꾼 서버 연결 실패: ${String(bin.stderr || bin.error?.message || '').slice(0, 200)}`);
    if (!/@@BIN_OK/.test(String(bin.stdout || ''))) throw unavailable(`서버에 원격 렌더러가 없습니다: ${remoteBin}`);
    log(`[원격렌더] 입력 ${plan.files.length + plan.manifests.length}개를 ${transport.name}/${jobId}로 보냅니다.`);
    expected = await uploadInputs(transport, plan, jobId);
  } catch (e) {
    if (transport && !keepRemote) cleanupRemote(transport, jobId, log); // 원래 오류를 가리지 않는다
    if (e.remoteUnavailable && fallbackOn) return runLocal(e.message);
    if (e.remoteUnavailable) e.message = `${e.message} — 이 PC로 하려면 --로컬대체`;
    throw e;
  }
  let lost = null, failure = null, result;
  try {
    const spawnImpl = createRemoteSpawn({ transport, jobId, manifestMap: plan.manifestMap, recheck: makeRecheck(plan, expected), remoteBin, log, onUnavailable: (e) => { lost ??= e; } });
    // 렌더러 실행 파일은 서버에 있다 — renderManifest의 「실행 파일이 있나」 확인만 통과하도록 이 Node를 자리로 준다(실제로 부르지 않는다).
    const r = renderEpisodeImpl({ ...localOpts, ...localEquivalentHooks(rest), bin: process.execPath, spawnImpl });
    verifyRenderedMeta(episodeDir, r);
    result = { ...r, worker: transport.name, jobId };
  } catch (e) {
    failure = e;
  } finally {
    if (!keepRemote) cleanupRemote(transport, jobId, log); // 정리 실패는 원래 결과를 가리지 않는다
  }
  if (!failure) return result;
  // 렌더 도중 서버 연결 · 내려받기가 끊겼으면(SSH 255 등) 원격을 치운 뒤 이 PC에서 마저 한다. 끝난 결과는 로컬 계약대로 건너뛴다.
  if (lost && fallbackOn) return runLocal(lost.message);
  if (lost && !/--로컬대체/.test(failure.message)) failure.message = `${failure.message} — 이 PC로 하려면 --로컬대체`;
  throw failure;
}
