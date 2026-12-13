// Rust 렌더러(tools/synkbrief-radio-render)를 직접 부른다. CLI 계약은 그 폴더의 README.md를 따른다.
import cargo from '../../lib/cargo-artifact.cjs';
import installer from '../../synkbrief-radio-render/install.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT, readJson, writeJsonAtomic, sha256, sha256File, withFileLockSync, renameWithRetry, runFfmpeg, runFfprobe, inputArgs, ffmpegBin, ffprobeBin } from './공용.mjs';
import { resolveStudioAssets } from '../스튜디오/경로.mjs';
import { mixHearthMaster } from '../스튜디오/hearth_audio.mjs';
import { readElevenLabsKey } from '../스튜디오/intro_narration.mjs';

export const ENCODERS = ['auto', 'nvenc', 'x264'];
export const PIPE_FORMATS = ['yuv420p', 'rgb24'];
export const RENDER_META_SCHEMA = 'synkbrief-radio-render-meta/v1';
export const RENDER_TIMEOUT_MS = 60 * 60 * 1000; // 한 편마다
export const INTRO_DURATION_SEC = 7.2;
export const INTRO_OFFSET_SEC = 6.75;   // 인트로 7.2초의 끝 0.45초와 본편 첫 0.45초가 겹친다 → 본편 0초 = 최종 6.75초
export const INTRO_XFADE_SEC = 0.45;
export const SPLICE_TOLERANCE_SEC = 0.05;
export const RENDER_INTRO_SCRIPT = path.join(REPO_ROOT, 'tools', '라디오제작', '스튜디오', 'render_intro.mjs');
const BRAND_SUFFIX = /\s*[|｜]\s*SYNK\s*브리핑.*$/;
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
export const BUILD_COMMAND = 'cargo build --release --locked --manifest-path tools/Cargo.toml -p synk-radio-render --target-dir '
  + JSON.stringify(cargo.cargoBuildEnv().CARGO_TARGET_DIR.replace(/\\/g, '/'));

/** 실행 파일: 인자 → SYNK_RADIO_RENDER_BIN → 저장소의 release 빌드. 직접 지정한 파일이 없으면 다른 것으로 넘어가지 않는다. */
export function findRenderBinary({ bin, repoRoot = REPO_ROOT } = {}) {
  const exe = process.platform === 'win32' ? 'synk-radio-render.exe' : 'synk-radio-render';
  // 다른 사본을 명시했을 때 현재 사본의 공용 Cargo 산출물을 잘못 고르지 않는다.
  const local = path.resolve(repoRoot) === path.resolve(REPO_ROOT);
  const crate = path.join(repoRoot, 'tools', 'synkbrief-radio-render');
  const built = local ? cargo.releasePath(crate, exe) :
    [path.join(repoRoot, 'tools', 'target', 'release', exe), path.join(crate, 'target', 'release', exe)].find(p => fs.existsSync(p));
  const fallback = local ? installer.defaultInstallPath() : path.join(crate, 'target', 'release', exe);
  const file = path.resolve(bin || process.env.SYNK_RADIO_RENDER_BIN || (built && fs.existsSync(built) ? built : fallback));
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

/** 렌더 선택(테마 · 인트로 · 장작불 · 인트로 글 · 인트로 나레이션)의 지문. 바뀌면 지난 본편을 건너뛰지 않는다.
 *  introNarration을 주지 않으면(인트로가 없을 때 포함) 예전 지문과 같다. 주면 켜짐 여부와 나레이션 문구가 지문에 들어간다. */
export function renderOptionsKey({ studioTheme = 'classic', introOffsetSec = 0, hearthMixed = false, intro = null, introNarration } = {}) {
  const key = { studioTheme, introOffsetSec, hearthMixed, intro: intro ? { title: intro.title || '', subtitle: intro.subtitle || '', chapterLabel: intro.chapterLabel || '' } : null };
  if (intro && introNarration !== undefined && introNarration !== null) {
    key.introNarration = !!introNarration;
    if (introNarration) key.introNarrationText = clean(intro.narrationText);
  }
  return sha256(JSON.stringify(key));
}
const CLASSIC_OPTIONS_KEY = renderOptionsKey();

/** 이미 끝난 본편인가: 소리 · 명세 · 렌더 선택 · 영상 지문이 모두 지금과 같으면 그 meta를, 아니면 null. 선택 지문이 없는 옛 meta는 평면 화면 기본 렌더로 본다. */
function finishedMain(mp4, metaFile, { wavSha, manifestSha256, optionsKey = CLASSIC_OPTIONS_KEY }) {
  let meta;
  try { meta = readJson(metaFile, null); } catch { return null; }
  if (!meta || meta.episodeWavSha256 !== wavSha || meta.manifestSha256 !== manifestSha256 || !fs.existsSync(mp4)) return null;
  if ((meta.renderOptionsKey ?? CLASSIC_OPTIONS_KEY) !== optionsKey) return null;
  return meta.mp4Sha256 === sha256File(mp4) ? meta : null;
}

/** 인트로 글: 발행정보.json → chapters.json → render_manifest.json 순서로 채운다. 나레이션 문구는 given.narrationText → 발행정보.json의 introNarration(없으면 '' = 제목으로 자동). */
export function resolveIntroMeta(dir, manifest = {}, given = null) {
  const info = readJson(path.join(dir, '발행정보.json'), null) || {};
  const corners = readJson(path.join(dir, 'chapters.json'), null)?.corners || [];
  const chapters = Array.isArray(manifest.chapters) ? manifest.chapters : [];
  const motion = clean(chapters.find((c) => clean(c.subtitle))?.subtitle);
  const title = clean(given?.title) || clean(info.title).replace(BRAND_SUFFIX, '') || motion || clean(corners[0]?.title) || clean(chapters[0]?.title) || clean(manifest.title) || 'SYNK 브리핑';
  const subtitle = given?.subtitle !== undefined && given?.subtitle !== null ? clean(given.subtitle) : (motion && motion !== title ? motion : '');
  const chapterLabel = clean(given?.chapterLabel) || '오늘의 브리핑';
  const narrationText = clean(given?.narrationText) || clean(info.introNarration);
  return { title, subtitle, chapterLabel, narrationText };
}

/** 기본 인트로: render_intro.mjs를 Node 자식으로 돌려 renderEpisode를 동기로 지킨다(브라우저 렌더는 비동기라). */
export function renderBrandIntroSync({ title, subtitle = '', chapterLabel = '오늘의 브리핑', outMp4, audioOutWav, studioAssets = null, narration = 'auto', narrationText = '', spawn = spawnSync, timeoutMs = 20 * 60 * 1000 }) {
  const studioDir = studioAssets?.found?.studioWideDark || null;
  const say = clean(narrationText);
  const narrationArgs = narration === false ? ['--no-narration'] : [...(narration === true ? ['--narration-required'] : []), ...(say ? ['--narration', say] : [])];
  const args = [RENDER_INTRO_SCRIPT, '--title', title, '--subtitle', subtitle || '', '--chapter', chapterLabel || '오늘의 브리핑', '--out', outMp4, '--audio-out', audioOutWav, ...(studioDir ? ['--studio-dir', studioDir] : []), ...narrationArgs];
  const r = spawn(process.execPath, args, { encoding: 'utf8', windowsHide: true, shell: false, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw new Error(`인트로 렌더 실행 실패: ${r.error.message}\n${tail(r)}`.trim());
  if (r.status !== 0) throw new Error(`인트로 렌더 오류(종료 ${r.status}): ${tail(r)}`);
  for (const f of [outMp4, audioOutWav]) if (!fs.existsSync(f) || fs.statSync(f).size === 0) throw new Error(`인트로 결과 파일이 없거나 비었습니다: ${f}`);
  let narrationInfo = null;
  try { narrationInfo = parseRenderJson(r.stdout).narration ?? null; } catch { /* 결과 JSON이 없어도 파일은 확인했다 */ }
  return { outMp4, audioOutWav, narration: narrationInfo };
}

function probeStreams(file, ffprobe = ffprobeBin()) {
  const r = runFfprobe(['-v', 'error', '-show_entries', 'stream=codec_type,duration:format=duration', '-of', 'json', ...inputArgs(file)], { bin: ffprobe });
  if (r.error || r.status !== 0) throw new Error(`ffprobe 실패(${file}): ${String(r.stderr || r.error?.message || '').trim().slice(-800)}`);
  const j = JSON.parse(r.stdout);
  const dur = (type) => { const s = (j.streams || []).find((x) => x.codec_type === type); return s ? Number(s.duration ?? j.format?.duration) : null; };
  return { video: dur('video'), audio: dur('audio'), format: Number(j.format?.duration) };
}

const VIDEO_ENC = {
  h264_nvenc: ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '17', '-pix_fmt', 'yuv420p'],
  libx264: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p'],
};
const AUDIO_ENC = ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2'];

/**
 * 기본 스플라이스: 인트로(7.2초)와 본편을 6.75초에서 0.45초 디졸브로 잇고 마스터 소리를 얹는다.
 * 인트로가 없으면 본편 영상은 그대로 두고(-c:v copy) 소리만 바꿔 넣는다. ffprobe로 영상 · 음성 스트림과 길이(±50ms)를 확인한다.
 */
export function spliceIntroBody({ introMp4 = null, bodyMp4, audioWav = null, outMp4, videoEncoder = 'libx264', introOffsetSec = INTRO_OFFSET_SEC, xfadeSec = INTRO_XFADE_SEC, ffmpeg = ffmpegBin(), ffprobe = ffprobeBin() }) {
  const body = probeStreams(bodyMp4, ffprobe);
  if (!(body.video > 0)) throw new Error(`본편 몸통 영상 스트림이 없습니다: ${bodyMp4}`);
  const fmt = 'fps=30,scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p,settb=AVTB';
  let args;
  if (introMp4) {
    const audioIn = audioWav ? inputArgs(audioWav) : [];
    // 마스터가 없으면 인트로 아이덴트와 본편 소리(6.75초 늦춰)를 겹친다.
    const delayMs = Math.round(introOffsetSec * 1000);
    const audioGraph = audioWav ? '' : `;[0:a]aresample=48000,aformat=channel_layouts=stereo[ia];[1:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${delayMs}:all=1[ba];[ia][ba]amix=inputs=2:normalize=0:duration=longest[a]`;
    args = [...inputArgs(introMp4), ...inputArgs(bodyMp4), ...audioIn,
      '-filter_complex', `[0:v]${fmt}[iv];[1:v]${fmt}[bv];[iv][bv]xfade=transition=fade:duration=${xfadeSec}:offset=${introOffsetSec},format=yuv420p[v]${audioGraph}`,
      '-map', '[v]', '-map', audioWav ? '2:a' : '[a]', ...VIDEO_ENC[videoEncoder], ...AUDIO_ENC, '-movflags', '+faststart', outMp4];
  } else {
    if (!audioWav) throw new Error('인트로도 마스터 소리도 없으면 스플라이스할 것이 없습니다.');
    args = [...inputArgs(bodyMp4), ...inputArgs(audioWav), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...AUDIO_ENC, '-movflags', '+faststart', outMp4];
  }
  runFfmpeg(args, { bin: ffmpeg, timeoutMs: 3 * 60 * 60 * 1000 });
  const out = probeStreams(outMp4, ffprobe);
  if (!(out.video > 0) || !(out.audio > 0)) throw new Error(`합본 영상에 영상 · 음성 스트림이 모두 있어야 합니다(영상 ${out.video}, 음성 ${out.audio}).`);
  const expected = (introMp4 ? introOffsetSec : 0) + body.video;
  for (const [name, sec] of [['영상', out.video], ['음성', out.audio]]) {
    if (!(Math.abs(sec - expected) <= SPLICE_TOLERANCE_SEC)) throw new Error(`합본 ${name} 길이 ${sec.toFixed(3)}초가 기대 ${expected.toFixed(3)}초와 ±${SPLICE_TOLERANCE_SEC * 1000}ms 넘게 다릅니다.`);
  }
  return { outMp4, durationSec: out.video, audioDurationSec: out.audio, expectedSec: expected, videoEncoder: introMp4 ? videoEncoder : 'copy' };
}

const OPTION_VALUES = ['auto', true, false];
/** 본편(16:9)과 쇼츠(9:16)를 렌더한다. 지문이 모두 같은 본편은 건너뛴다(overwrite면 다시 만든다). 합본과 같은 잠금을 쥐어 도는 동안 소리와 명세가 바뀌지 않게 한다.
 *  실사 스튜디오(studio3d) 명세면 기본으로 7.2초 회차 인트로와 장작불 마스터를 붙인다(withIntro · withHearth: 'auto' | true | false).
 *  'auto'는 studio3d이고, 가짜 spawnImpl이 없거나 그 단계의 주입 훅(renderIntroImpl · mixHearthImpl)이 있을 때 켜진다. 장작불은 소리 파일도 있어야 한다.
 *  동기 함수다: 브라우저를 쓰는 인트로는 Node 자식 프로세스로 돌린다. */
export function renderEpisode({ episodeDir, encoder = 'auto', pipeFormat = 'yuv420p', preview = true, includeShorts = true, skipFfprobe = false, overwrite = false, bin, spawnImpl, timeoutMs,
  withIntro = 'auto', withHearth = 'auto', withIntroNarration = 'auto', introMeta = null, renderIntroImpl = null, mixHearthImpl = null, spliceImpl = null, studioAssetsImpl = resolveStudioAssets, hasNarrationKeyImpl = () => !!readElevenLabsKey() } = {}) {
  if (!episodeDir || !fs.existsSync(episodeDir)) throw new Error(`회차 폴더가 없습니다: ${episodeDir}`);
  if (!OPTION_VALUES.includes(withIntroNarration)) throw new Error(`withIntroNarration은 'auto' · true · false 중 하나입니다: ${withIntroNarration}`);
  if (!OPTION_VALUES.includes(withIntro)) throw new Error(`withIntro는 'auto' · true · false 중 하나입니다: ${withIntro}`);
  if (!OPTION_VALUES.includes(withHearth)) throw new Error(`withHearth는 'auto' · true · false 중 하나입니다: ${withHearth}`);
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
    // 스튜디오 · 인트로 · 장작불을 고른다.
    const manifest = readJson(at('render_manifest.json'), {}) || {};
    const studioTheme = manifest.studio?.theme === 'studio3d' ? 'studio3d' : 'classic';
    const isStudio = studioTheme === 'studio3d';
    let assets = null;
    const studioAssets = () => (assets ??= studioAssetsImpl());
    const introOn = withIntro === true || (withIntro === 'auto' && isStudio && (!spawnImpl || !!renderIntroImpl));
    const fireOf = () => studioAssets().files.fireplace || studioAssets().files.fireplaceLoop || null;
    const hearthOn = withHearth === true || (withHearth === 'auto' && isStudio && (!!mixHearthImpl || (!spawnImpl && !!fireOf())));
    const introOffsetSec = introOn ? INTRO_OFFSET_SEC : 0;
    const intro = introOn ? resolveIntroMeta(dir, manifest, introMeta) : null;
    // 인트로 나레이션: 'auto'는 일레븐랩스 키가 있거나(진짜 렌더) 인트로 주입 훅이 있을 때(시험) 켠다.
    const introNarration = introOn ? (withIntroNarration === true || (withIntroNarration === 'auto' && (!!renderIntroImpl || hasNarrationKeyImpl()))) : undefined;
    let optionsKey = renderOptionsKey({ studioTheme, introOffsetSec, hearthMixed: hearthOn, intro, introNarration });
    const mp4 = at('render', 'episode_16x9.mp4'), metaFile = at('render', 'episode_16x9.meta.json');
    let meta = overwrite ? null : finishedMain(mp4, metaFile, { wavSha, manifestSha256, optionsKey });
    let main;
    if (meta) {
      if (cueSheetSha256 && meta.cueSheetSha256 !== cueSheetSha256) writeJsonAtomic(metaFile, meta = { ...meta, cueSheetSha256 }); // 큐시트가 바뀌어도 명세가 같으면 영상은 그대로 쓴다
      main = { outputPath: mp4, mp4Sha256: meta.mp4Sha256, bytes: fs.statSync(mp4).size, result: meta.result ?? {}, previewDir: null, skipped: true };
    } else {
      // 실패하면 옛 영상과 옛 meta가 그대로 남는다. 새 영상으로 바뀐 뒤에만 meta를 덮는다.
      const previewDir = preview ? at('render', 'frames') : null;
      if (!introOn && !hearthOn) {
        main = { ...renderManifest({ ...common, manifestPath: at('render_manifest.json'), outputPath: mp4, previewDir }), skipped: false };
      } else {
        main = { ...renderStudioMaster({ at, common, previewDir, mp4, encoder, introOn, hearthOn, intro, introNarrationOption: withIntroNarration, studioAssets, fireOf, renderIntroImpl, mixHearthImpl, spliceImpl }), skipped: false };
        // 'auto'인데 나레이션을 못 얹었으면(생성 실패 등) 실제대로 기록해, 다음 렌더가 다시 얹어 보게 한다.
        if (introNarration && main.introNarration && main.introNarration.enabled === false) optionsKey = renderOptionsKey({ studioTheme, introOffsetSec, hearthMixed: hearthOn, intro, introNarration: false });
      }
      meta = { schema: RENDER_META_SCHEMA, episodeWavSha256: wavSha, manifestSha256, ...(cueSheetSha256 ? { cueSheetSha256 } : {}), mp4Sha256: main.mp4Sha256, bytes: main.bytes, encoder: main.result.encoder ?? encoder, result: main.result, renderedAt: new Date().toISOString(),
        studioTheme, introOffsetSec, hearthMixed: hearthOn, renderOptionsKey: optionsKey, ...(intro ? { intro, introNarration: main.introNarration ?? { enabled: !!introNarration } } : {}) };
      writeJsonAtomic(metaFile, meta);
    }
    const shorts = shortJobs.map(({ id, manifestPath }) => renderShort({ at, id, manifestPath, wavSha, common, encoder, preview, overwrite, withHearth, spawnImpl, studioAssets, fireOf, mixHearthImpl, spliceImpl }));
    if (shorts.length) writeJsonAtomic(at('shorts', 'render_results.json'), shorts);
    return { main, meta, shorts };
  });
}

/**
 * 스튜디오 마스터: 몸통 렌더 → (인트로) → (장작불 마스터) → 스플라이스 → 확인 → 원자 교체.
 * 임시 파일은 성공 · 실패 모두 치운다. 실패하면 옛 episode_16x9.mp4는 그대로다.
 */
function renderStudioMaster({ at, common, previewDir, mp4, encoder, introOn, hearthOn, intro, introNarrationOption = 'auto', studioAssets, fireOf, renderIntroImpl, mixHearthImpl, spliceImpl }) {
  const bodyMp4 = at('render', 'episode_body_16x9.tmp.mp4'), introMp4 = at('render', 'intro_16x9.tmp.mp4'), identWav = at('render', 'intro_ident.tmp.wav');
  const masterWav = at('render', 'episode_master_hearth.tmp.wav'), finalTmp = at('render', 'episode_16x9.tmp.mp4');
  const temps = [bodyMp4, introMp4, identWav, masterWav, finalTmp];
  const drop = () => { for (const f of temps) { try { fs.rmSync(f, { force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 원래 오류를 가리지 않는다 */ } } };
  drop();
  try {
    // 1) 스튜디오 몸통
    const body = renderManifest({ ...common, manifestPath: at('render_manifest.json'), outputPath: bodyMp4, previewDir });
    const steps = ['body'];
    let introNarration = null;
    // 2) 회차 인트로(나레이션이 얹힌 인트로 소리가 identWav로 나와 장작불 마스터에도 그대로 들어간다)
    if (introOn) {
      const o = { ...intro, narration: introNarrationOption, outMp4: introMp4, audioOutWav: identWav };
      const r = renderIntroImpl ? renderIntroImpl({ ...o, studioAssets: null }) : renderBrandIntroSync({ ...o, studioAssets: studioAssets() });
      introNarration = r && typeof r === 'object' && r.narration && typeof r.narration === 'object' ? r.narration : null;
      for (const f of [introMp4, identWav]) if (!fs.existsSync(f)) throw new Error(`인트로 결과 파일이 없습니다: ${f}`);
      steps.push('intro');
    }
    // 3) 장작불 마스터(인트로가 없으면 장작불만 깐다)
    if (hearthOn) {
      const fire = mixHearthImpl ? (assetsFire(studioAssets, fireOf)) : fireOf();
      const o = { voiceWav: at('episode_full.wav'), introIdentWav: introOn ? identWav : null, fireplacePath: fire, introOffsetSec: introOn ? INTRO_OFFSET_SEC : 0, outWav: masterWav };
      if (mixHearthImpl) mixHearthImpl(o);
      else {
        if (!fire) throw new Error('장작불 소리(fireplace_pd.flac)를 찾지 못했습니다 — --장작소리없음으로 끄거나 스튜디오 자산을 확인하세요.');
        const files = studioAssets().files;
        mixHearthMaster({ ...o, seamlessLoop: !!files.fireplace && fire === files.fireplace });
      }
      if (!fs.existsSync(masterWav)) throw new Error(`장작불 마스터 파일이 없습니다: ${masterWav}`);
      steps.push('hearth');
    }
    // 4) 합본(인코더: nvenc를 고르면 nvenc, auto면 몸통이 nvenc로 구워졌을 때 nvenc, 아니면 libx264)
    const nvenc = encoder === 'nvenc' || (encoder === 'auto' && /nvenc/i.test(String(body.result?.encoder || '')));
    const job = { introMp4: introOn ? introMp4 : null, bodyMp4, audioWav: hearthOn ? masterWav : null, outMp4: finalTmp, introOffsetSec: introOn ? INTRO_OFFSET_SEC : 0, xfadeSec: INTRO_XFADE_SEC };
    let spliced;
    if (spliceImpl) spliced = spliceImpl({ ...job, videoEncoder: nvenc ? 'h264_nvenc' : 'libx264' });
    else {
      try { spliced = spliceIntroBody({ ...job, videoEncoder: nvenc ? 'h264_nvenc' : 'libx264' }); } catch (error) {
        if (!(nvenc && encoder === 'auto' && introOn)) throw error;
        fs.rmSync(finalTmp, { force: true });
        spliced = spliceIntroBody({ ...job, videoEncoder: 'libx264' }); // GPU 인코더가 막히면 CPU로 한 번 더
      }
    }
    steps.push('splice');
    if (!fs.existsSync(finalTmp) || fs.statSync(finalTmp).size === 0) throw new Error(`합본 결과 파일이 없거나 비었습니다: ${finalTmp}`);
    const done = { outputPath: mp4, mp4Sha256: sha256File(finalTmp), bytes: fs.statSync(finalTmp).size,
      result: { ...body.result, output: mp4, bodyEncoder: body.result?.encoder ?? null, finalVideoEncoder: spliced?.videoEncoder ?? (introOn ? (nvenc ? 'h264_nvenc' : 'libx264') : 'copy'), durationSec: spliced?.durationSec ?? null, steps },
      previewDir: body.previewDir, ...(introNarration ? { introNarration } : {}) };
    renameWithRetry(finalTmp, mp4);
    return done;
  } finally { drop(); }
}
// 주입 훅에는 자산을 찾지 못해도 null을 넘긴다(시험이 외부 폴더를 보지 않게).
function assetsFire(studioAssets, fireOf) { try { return fireOf(); } catch { return null; } }

export const SHORT_META_SCHEMA = 'synkbrief-radio-short-meta/v1';
export const SHORT_FADE_IN_SEC = 0.08;
export const SHORT_FADE_OUT_SEC = 0.25;
/** 이미 같은 조건으로 구운 쇼츠의 meta(소리 · 명세 · 렌더 선택 · 영상 지문이 모두 같을 때). 아니면 null. */
function finishedShort(mp4, metaFile, { wavSha, manifestSha256, optionsKey }) {
  let meta;
  try { meta = readJson(metaFile, null); } catch { return null; }
  if (!meta || meta.episodeWavSha256 !== wavSha || meta.manifestSha256 !== manifestSha256 || meta.renderOptionsKey !== optionsKey || !fs.existsSync(mp4)) return null;
  return meta.mp4Sha256 === sha256File(mp4) ? meta : null;
}

/**
 * 9:16 쇼츠 한 편. 실사 스튜디오(studio3d) 명세이고 장작불이 켜지면 순수 목소리로 몸통을 렌더한 뒤(마이크 LED가 목소리에만 반응하게)
 * 장작불 마스터(-17dB, -16 LUFS, 짧은 페이드인 · 페이드아웃)를 만들어 영상은 그대로 복사하고 소리만 바꿔 넣는다.
 * 같은 조건으로 이미 구운 쇼츠는 건너뛴다(overwrite면 다시 굽는다). 실패하면 옛 쇼츠는 그대로다.
 */
function renderShort({ at, id, manifestPath, wavSha, common, encoder, preview, overwrite, withHearth, spawnImpl, studioAssets, fireOf, mixHearthImpl, spliceImpl }) {
  const manifestSha256 = sha256File(manifestPath);
  const mp4 = at('shorts', `${id}.mp4`), metaFile = at('shorts', `${id}.meta.json`);
  const sm = readJson(manifestPath, {}) || {};
  const studioTheme = sm.studio?.theme === 'studio3d' ? 'studio3d' : 'classic';
  const hearthOn = studioTheme === 'studio3d' && withHearth !== false
    && (!!mixHearthImpl || (!spawnImpl && (() => { try { return !!fireOf(); } catch { return false; } })()));
  const optionsKey = renderOptionsKey({ studioTheme, introOffsetSec: 0, hearthMixed: hearthOn });
  const base = { id, episodeWavSha256: wavSha, manifestSha256, outputPath: `shorts/${id}.mp4` };
  const cached = overwrite ? null : finishedShort(mp4, metaFile, { wavSha, manifestSha256, optionsKey });
  if (cached) return { ...base, mp4Sha256: cached.mp4Sha256, bytes: fs.statSync(mp4).size, encoder: cached.encoder ?? encoder, result: cached.result ?? {}, hearthMixed: !!cached.hearthMixed, durationSec: cached.durationSec ?? null, skipped: true };
  const previewDir = preview ? at('shorts', 'frames', id) : null;
  let r;
  if (!hearthOn) r = renderManifest({ ...common, manifestPath, outputPath: mp4, previewDir });
  else {
    const bodyMp4 = at('shorts', `${id}.body.tmp.mp4`), tmpWav = at('shorts', `${id}.master.tmp.wav`), finalTmp = at('shorts', `${id}.final.tmp.mp4`);
    const temps = [bodyMp4, tmpWav, finalTmp];
    const drop = () => { for (const f of temps) { try { fs.rmSync(f, { force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 원래 오류를 가리지 않는다 */ } } };
    drop();
    try {
      // 1) 순수 목소리(hl_N.wav)로 몸통 렌더
      const body = renderManifest({ ...common, manifestPath, outputPath: bodyMp4, previewDir });
      // 2) 장작불 마스터
      const voiceWav = path.resolve(path.dirname(manifestPath), sm.audioWavPath || `${id}.wav`);
      const fire = assetsFire(studioAssets, fireOf);
      const o = { voiceWav, fireplacePath: fire, introIdentWav: null, introOffsetSec: 0, fadeInSec: SHORT_FADE_IN_SEC, fadeOutSec: SHORT_FADE_OUT_SEC, outWav: tmpWav };
      if (mixHearthImpl) mixHearthImpl({ ...o, seamlessLoop: true });
      else {
        if (!fire) throw new Error('장작불 소리(fireplace_pd.flac)를 찾지 못했습니다 — --장작소리없음으로 끄거나 스튜디오 자산을 확인하세요.');
        const files = studioAssets().files;
        mixHearthMaster({ ...o, seamlessLoop: !!files.fireplace && fire === files.fireplace });
      }
      if (!fs.existsSync(tmpWav)) throw new Error(`쇼츠 장작불 마스터 파일이 없습니다: ${tmpWav}`);
      // 3) 영상은 그대로 복사(-c:v copy)하고 48kHz 스테레오 AAC 192k로 소리를 얹는다
      const job = { introMp4: null, bodyMp4, audioWav: tmpWav, outMp4: finalTmp };
      const spliced = spliceImpl ? spliceImpl(job) : spliceIntroBody(job);
      if (!fs.existsSync(finalTmp) || fs.statSync(finalTmp).size === 0) throw new Error(`쇼츠 합본 결과 파일이 없거나 비었습니다: ${finalTmp}`);
      r = { outputPath: mp4, mp4Sha256: sha256File(finalTmp), bytes: fs.statSync(finalTmp).size,
        result: { ...body.result, output: mp4, bodyEncoder: body.result?.encoder ?? null, finalVideoEncoder: 'copy', durationSec: spliced?.durationSec ?? null, steps: ['body', 'hearth', 'splice'] } };
      renameWithRetry(finalTmp, mp4);
    } finally { drop(); }
  }
  const durationSec = Number.isFinite(r.result?.durationSec) ? r.result.durationSec : null;
  const meta = { schema: SHORT_META_SCHEMA, episodeWavSha256: wavSha, manifestSha256, renderOptionsKey: optionsKey, mp4Sha256: r.mp4Sha256, bytes: r.bytes, encoder: r.result.encoder ?? encoder, result: r.result,
    studioTheme, hearthMixed: hearthOn, durationSec, renderedAt: new Date().toISOString() };
  writeJsonAtomic(metaFile, meta);
  return { ...base, mp4Sha256: r.mp4Sha256, bytes: r.bytes, encoder: r.result.encoder ?? encoder, result: r.result, hearthMixed: hearthOn, durationSec, skipped: false };
}
