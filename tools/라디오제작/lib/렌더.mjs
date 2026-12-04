// Rust 렌더러(tools/synkbrief-radio-render)를 직접 부른다. CLI 계약은 그 폴더의 README.md를 따른다.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT, readJson, writeJsonAtomic, sha256File, withFileLockSync, renameWithRetry } from './공용.mjs';

export const ENCODERS = ['auto', 'nvenc', 'x264'];
export const PIPE_FORMATS = ['yuv420p', 'rgb24'];
export const RENDER_META_SCHEMA = 'synkbrief-radio-render-meta/v1';
export const RENDER_TIMEOUT_MS = 60 * 60 * 1000; // 한 편마다
export const BUILD_COMMAND = 'cargo +1.99.1-x86_64-pc-windows-msvc build --release --locked --manifest-path tools/synkbrief-radio-render/Cargo.toml';

/** 실행 파일: 인자 → SYNK_RADIO_RENDER_BIN → 저장소의 release 빌드. 직접 지정한 파일이 없으면 다른 것으로 넘어가지 않는다. */
export function findRenderBinary({ bin, repoRoot = REPO_ROOT } = {}) {
  const exe = process.platform === 'win32' ? 'synk-radio-render.exe' : 'synk-radio-render';
  const file = path.resolve(bin || process.env.SYNK_RADIO_RENDER_BIN || path.join(repoRoot, 'tools', 'synkbrief-radio-render', 'target', 'release', exe));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`렌더러 실행 파일이 없습니다: ${file}\n먼저 빌드하세요: ${BUILD_COMMAND}`);
  return file;
}

/** stdout에서 마지막 JSON 객체를 읽는다. 렌더러는 성공하면 여러 줄로 펼친 JSON, 실패하면 한 줄 JSON을 낸다. */
export function parseRenderJson(stdout) {
  const lines = String(stdout ?? '').trim().split(/\r?\n/);
  let report = null;
  for (let i = lines.length - 1; i >= 0 && !report; i -= 1) {
    if (!lines[i].startsWith('{')) continue; // 펼친 JSON의 안쪽 줄은 들여쓰기가 있다
    for (let j = lines.length; j > i && !report; j -= 1) {
      try { const v = JSON.parse(lines.slice(i, j).join('\n')); if (v && typeof v === 'object') report = v; } catch { /* 뒤에 붙은 다른 글을 떼고 다시 */ }
    }
  }
  if (!report) throw new Error(`렌더러 결과 JSON을 찾지 못했습니다: ${String(stdout ?? '').trim().slice(-300)}`);
  // 렌더러의 칸 이름은 peakRssMb다.
  return { ...report, maxRssMb: report.maxRssMb ?? report.peakRssMb ?? null };
}

const tail = (r) => [r.stderr, r.stdout].map((x) => String(x || '').trim().slice(-1500)).filter(Boolean).join('\n');

/** 같은 폴더의 임시 파일로 렌더하고, 끝까지 성공했을 때만 outputPath로 바꿔 넣는다. 실패하면 기존 outputPath는 그대로다. */
export function renderManifest({ manifestPath, outputPath, encoder = 'auto', pipeFormat = 'yuv420p', previewDir = null, skipFfprobe = false, bin, spawnImpl = spawnSync, timeoutMs = RENDER_TIMEOUT_MS } = {}) {
  if (!ENCODERS.includes(encoder)) throw new Error(`인코더는 ${ENCODERS.join(' · ')} 중 하나입니다: ${encoder}`);
  if (!PIPE_FORMATS.includes(pipeFormat)) throw new Error(`프레임 형식은 ${PIPE_FORMATS.join(' · ')} 중 하나입니다: ${pipeFormat}`);
  if (!manifestPath || !fs.existsSync(manifestPath)) throw new Error(`렌더 명세가 없습니다: ${manifestPath} — 매니페스트 단계를 먼저 하세요.`);
  if (!outputPath) throw new Error('결과 파일 경로(outputPath)가 필요합니다.');
  const exe = findRenderBinary({ bin });
  const absManifest = path.resolve(manifestPath), absOut = path.resolve(outputPath), absPreview = previewDir ? path.resolve(previewDir) : null;
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  if (absPreview) fs.mkdirSync(absPreview, { recursive: true });
  const tmp = path.join(path.dirname(absOut), `${path.basename(absOut, path.extname(absOut))}.tmp.${process.pid}.mp4`);
  const dropTmp = () => { try { fs.rmSync(tmp, { force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 끝나지 않은 프로세스가 쥔 파일은 원래 오류를 가리지 않게 둔다 */ } };
  const args = ['--manifest', absManifest, '--out', tmp, '--encoder', encoder, '--pipe-format', pipeFormat, ...(absPreview ? ['--preview-frames', absPreview] : []), ...(skipFfprobe ? ['--skip-ffprobe'] : [])];
  dropTmp();
  try {
    const r = spawnImpl(exe, args, { encoding: 'utf8', windowsHide: true, shell: false, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 });
    if (r.error) throw new Error(`렌더러 실행 실패: ${r.error.message}\n${tail(r)}`.trim());
    if (r.status !== 0) throw new Error(`렌더러 오류(종료 ${r.status}): ${tail(r)}`);
    const result = parseRenderJson(r.stdout);
    if (result.ok !== true) throw new Error(`렌더러가 실패를 알렸습니다: ${result.error || tail(r)}`);
    if (!fs.existsSync(tmp) || fs.statSync(tmp).size === 0) throw new Error(`렌더 결과 파일이 없거나 비었습니다: ${absOut}\n${tail(r)}`);
    if (result.output !== undefined) result.output = absOut;
    const done = { outputPath: absOut, mp4Sha256: sha256File(tmp), bytes: fs.statSync(tmp).size, result, previewDir: absPreview };
    renameWithRetry(tmp, absOut);
    return done;
  } finally { dropTmp(); }
}

/** 이미 끝난 본편인가: 소리 · 명세 · 영상 지문이 모두 지금과 같으면 그 meta를, 아니면 null. */
function finishedMain(mp4, metaFile, { wavSha, manifestSha256 }) {
  let meta;
  try { meta = readJson(metaFile, null); } catch { return null; }
  if (!meta || meta.episodeWavSha256 !== wavSha || meta.manifestSha256 !== manifestSha256 || !fs.existsSync(mp4)) return null;
  return meta.mp4Sha256 === sha256File(mp4) ? meta : null;
}

/** 본편(16:9)과 쇼츠(9:16)를 렌더한다. 지문이 모두 같은 본편은 건너뛴다(overwrite면 다시 만든다). 합본과 같은 잠금을 쥐어 도는 동안 소리와 명세가 바뀌지 않게 한다. */
export function renderEpisode({ episodeDir, encoder = 'auto', pipeFormat = 'yuv420p', preview = true, includeShorts = true, skipFfprobe = false, overwrite = false, bin, spawnImpl, timeoutMs } = {}) {
  if (!episodeDir || !fs.existsSync(episodeDir)) throw new Error(`회차 폴더가 없습니다: ${episodeDir}`);
  const dir = path.resolve(episodeDir);
  const at = (...p) => path.join(dir, ...p);
  return withFileLockSync(at('assemble.lock'), 'assemble', () => {
    const need = (name, step) => {
      if (!fs.existsSync(at(name))) throw new Error(`${name}이 없습니다 — ${step} 단계를 먼저 하세요.`);
      return readJson(at(name));
    };
    const wavSha = need('chapters.json', '합본').episodeWavSha256;
    need('render_manifest.json', '매니페스트');
    const lineage = need('render_manifest.meta.json', '매니페스트');
    if (!fs.existsSync(at('episode_full.wav'))) throw new Error('episode_full.wav가 없습니다 — 합본 단계를 먼저 하세요.');
    if (!wavSha || sha256File(at('episode_full.wav')) !== wavSha) throw new Error('episode_full.wav가 chapters.json과 다른 소리입니다 — 합본 단계를 다시 하세요.');
    if (lineage.audioWavSha256 !== wavSha) throw new Error('render_manifest.json이 지금 합본과 다른 소리에서 나왔습니다 — 매니페스트 단계를 다시 하세요.');
    const manifestSha256 = sha256File(at('render_manifest.json'));
    if (lineage.renderManifestSha256 && lineage.renderManifestSha256 !== manifestSha256) throw new Error('render_manifest.json이 만든 뒤 바뀌었습니다 — 매니페스트 단계를 다시 하세요.');
    const shortsList = includeShorts ? readJson(at('shorts', 'shorts.json'), []) : [];
    // 본편을 오래 렌더한 뒤에야 걸리지 않게 쇼츠 목록을 먼저 다 본다.
    const shortJobs = shortsList.map((s) => {
      if (!/^[A-Za-z0-9_-]+$/.test(String(s.id))) throw new Error(`쇼츠 이름이 잘못됐습니다: ${s.id}`);
      const manifestPath = path.resolve(dir, s.manifestPath || path.join('shorts', `${s.id}_render_manifest.json`));
      if (!manifestPath.startsWith(dir + path.sep)) throw new Error(`쇼츠 명세가 회차 폴더 밖에 있습니다: ${s.manifestPath}`);
      if (!fs.existsSync(manifestPath)) throw new Error(`쇼츠 명세가 없습니다: ${manifestPath} — 매니페스트 단계를 다시 하세요.`);
      // 지문이 없는 옛 목록도 어느 합본에서 나왔는지 알 수 없으므로 막는다.
      if (s.episodeWavSha256 !== wavSha || s.manifestSha256 !== sha256File(manifestPath)) throw new Error(`${s.id} 쇼츠 명세가 지금 합본과 맞지 않습니다 — 매니페스트 단계를 다시 하세요.`);
      return { id: s.id, manifestPath };
    });
    const common = { encoder, pipeFormat, skipFfprobe, bin, ...(spawnImpl ? { spawnImpl } : {}), ...(timeoutMs ? { timeoutMs } : {}) };
    const cueSheetSha256 = lineage.cueSheetSha256;
    const mp4 = at('render', 'episode_16x9.mp4'), metaFile = at('render', 'episode_16x9.meta.json');
    let meta = overwrite ? null : finishedMain(mp4, metaFile, { wavSha, manifestSha256 });
    let main;
    if (meta) {
      if (cueSheetSha256 && meta.cueSheetSha256 !== cueSheetSha256) writeJsonAtomic(metaFile, meta = { ...meta, cueSheetSha256 }); // 큐시트가 바뀌어도 명세가 같으면 영상은 그대로 쓴다
      main = { outputPath: mp4, mp4Sha256: meta.mp4Sha256, bytes: fs.statSync(mp4).size, result: meta.result ?? {}, previewDir: null, skipped: true };
    } else {
      // 실패하면 옛 영상과 옛 meta가 그대로 남는다. 새 영상으로 바뀐 뒤에만 meta를 덮는다.
      main = { ...renderManifest({ ...common, manifestPath: at('render_manifest.json'), outputPath: mp4, previewDir: preview ? at('render', 'frames') : null }), skipped: false };
      meta = { schema: RENDER_META_SCHEMA, episodeWavSha256: wavSha, manifestSha256, ...(cueSheetSha256 ? { cueSheetSha256 } : {}), mp4Sha256: main.mp4Sha256, bytes: main.bytes, encoder: main.result.encoder ?? encoder, result: main.result, renderedAt: new Date().toISOString() };
      writeJsonAtomic(metaFile, meta);
    }
    const shorts = shortJobs.map(({ id, manifestPath }) => {
      const r = renderManifest({ ...common, manifestPath, outputPath: at('shorts', `${id}.mp4`), previewDir: preview ? at('shorts', 'frames', id) : null });
      return { id, episodeWavSha256: wavSha, manifestSha256: sha256File(manifestPath), outputPath: `shorts/${id}.mp4`, mp4Sha256: r.mp4Sha256, bytes: r.bytes, encoder: r.result.encoder ?? encoder, result: r.result };
    });
    if (shorts.length) writeJsonAtomic(at('shorts', 'render_results.json'), shorts);
    return { main, meta, shorts };
  });
}
