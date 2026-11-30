'use strict';

// node render.cjs <편집표.json> <결과.mp4>  ·  npm ci로 양쪽에 같은 단일 스레드 코어를 설치한다.
// 편집자가 만든 편집표만 받는다. 공고문이나 AI의 자유 형식 명령을 실행하지 않는다.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');

const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const positive = n => Number.isSafeInteger(n) && n > 0;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;

function timeline(plan) {
  if (plan.version !== 1 || !positive(plan.fps) || plan.fps > 60 ||
      !positive(plan.width) || !positive(plan.height) || plan.width % 2 || plan.height % 2 ||
      Math.max(plan.width, plan.height) > 4096 || !Array.isArray(plan.shots) || !plan.shots.length) {
    throw Error('편집표의 판, 프레임률, 짝수 해상도 또는 영상 컷을 확인하세요.');
  }
  let frames = 0;
  for (const shot of plan.shots) {
    if (!nonnegative(shot.startFrame) || !positive(shot.frames)) throw Error('컷의 시작 프레임과 길이가 필요합니다.');
    if (shot.holdFrames !== undefined && (!nonnegative(shot.holdFrames) || shot.holdFrames >= shot.frames)) {
      throw Error('마지막 장을 멈추는 길이가 컷의 길이를 벗어납니다.');
    }
    frames += shot.frames;
  }
  if (!Number.isSafeInteger(frames) || frames > plan.fps * 30) throw Error('이 공모의 길이는 30초 이하입니다.');
  if (plan.layers !== undefined && !Array.isArray(plan.layers)) throw Error('화면에 얹는 그림은 배열이어야 합니다.');
  for (const layer of plan.layers || []) {
    if (!nonnegative(layer.startFrame) || !positive(layer.frames) || layer.startFrame + layer.frames > frames) {
      throw Error('그림을 얹는 프레임 범위가 작품을 벗어납니다.');
    }
  }
  if (!plan.sound) throw Error('최종 음향 파일이 필요합니다.');
  return frames;
}

async function readAsset(root, ref) {
  if (!ref || typeof ref.file !== 'string' || !/^[a-f0-9]{64}$/.test(ref.sha256 || '')) {
    throw Error('각 원본에는 파일 이름과 SHA-256이 필요합니다.');
  }
  if (path.win32.isAbsolute(ref.file) || /[\\:]/.test(ref.file) || ref.file.split('/').includes('..')) {
    throw Error('원본 이름은 작품 폴더 기준의 휴대 가능한 상대 경로여야 합니다.');
  }
  const filename = await fs.realpath(path.resolve(root, ref.file));
  const relative = path.relative(root, filename);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw Error('원본 파일은 작품 폴더 안에 있어야 합니다.');
  }
  const data = await fs.readFile(filename);
  if (hash(data) !== ref.sha256) throw Error('원본 SHA-256 불일치: ' + ref.file);
  return data;
}

async function render(planFile, destination) {
  const root = await fs.realpath(path.dirname(planFile));
  const recipe = await fs.readFile(planFile);
  const plan = JSON.parse(recipe.toString('utf8').replace(/^\uFEFF/, ''));
  const frames = timeline(plan);
  const coreFile = require.resolve('@ffmpeg/core');
  const binary = await fs.readFile(path.join(path.dirname(coreFile), 'ffmpeg-core.wasm'));
  // Emscripten의 worker용 위치. WASM 바이트는 잠금 파일로 고정한 로컬 패키지에서 읽는다.
  globalThis.self ??= { location: { href: pathToFileURL(coreFile).href } };
  const core = await require(coreFile)({ wasmBinary: binary });
  const warnings = [];
  core.setLogger(({ message }) => {
    warnings.push(message);
    if (warnings.length > 12) warnings.shift();
  });
  const args = ['-hide_banner', '-loglevel', 'error'];
  const filters = [];
  const shotLabels = [];
  for (const [i, shot] of plan.shots.entries()) {
    const name = 'v' + i + '.mp4';
    core.FS.writeFile(name, await readAsset(root, shot));
    args.push('-i', name);
    const size = 'scale=' + plan.width + ':' + plan.height + ':force_original_aspect_ratio=decrease';
    const hold = shot.holdFrames || 0;
    const freeze = hold ? ',tpad=stop_mode=clone:stop=' + hold : '';
    filters.push('[' + i + ':v:0]fps=' + plan.fps + ',trim=start_frame=' + shot.startFrame +
      ':end_frame=' + (shot.startFrame + shot.frames - hold) + freeze + ',setpts=PTS-STARTPTS,' + size +
      ',pad=' + plan.width + ':' + plan.height + ':(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[s' + i + ']');
    shotLabels.push('[s' + i + ']');
  }
  filters.push(shotLabels.join('') + 'concat=n=' + plan.shots.length + ':v=1:a=0[cut]');
  let picture = 'cut';
  for (const [i, layer] of (plan.layers || []).entries()) {
    const name = 'p' + i + '.png';
    core.FS.writeFile(name, await readAsset(root, layer));
    args.push('-i', name);
    const stream = plan.shots.length + i;
    const last = layer.startFrame + layer.frames - 1;
    filters.push('[' + stream + ':v:0]scale=' + plan.width + ':' + plan.height + ':flags=lanczos,format=rgba[p' + i + ']');
    filters.push('[' + picture + '][p' + i + "]overlay=0:0:enable='between(n," + layer.startFrame + ',' + last + ")'[out" + i + ']');
    picture = 'out' + i;
  }
  core.FS.writeFile('mix.wav', await readAsset(root, plan.sound));
  core.ffprobe('-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration,sample_rate',
    '-of', 'json', '-o', 'sound.json', 'mix.wav');
  const sourceAudio = JSON.parse(core.FS.readFile('sound.json', { encoding: 'utf8' })).streams[0];
  if (!(Number(sourceAudio?.sample_rate) > 0) ||
      !(Number(sourceAudio.duration) + 1 / Number(sourceAudio.sample_rate) + 1e-6 >= frames / plan.fps)) {
    throw Error('최종 음향이 영상 끝까지 이어지지 않습니다.');
  }
  core.reset();
  const soundIndex = plan.shots.length + (plan.layers || []).length;
  args.push('-i', 'mix.wav', '-filter_complex', filters.join(';'), '-map', '[' + picture + ']', '-map', soundIndex + ':a:0',
    '-af', 'apad=whole_dur=' + frames / plan.fps + ',atrim=end=' + frames / plan.fps,
    '-t', String(frames / plan.fps), '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-threads', '1', '-c:a', 'aac', '-ar', '48000', '-b:a', '320k', '-map_metadata', '-1', '-map_chapters', '-1',
    '-fflags', '+bitexact', '-movflags', '+faststart', 'master.mp4');
  core.exec(...args);
  if (core.ret !== 0) throw Error('최종 조립 실패: ' + warnings.join(' ').slice(-850));
  const video = Buffer.from(core.FS.readFile('master.mp4'));
  // 'trim'은 원본이 짧으면 조용히 적은 프레임을 만든다. 결과를 내놓기 전에 실제 프레임 수를 확인한다.
  core.reset();
  // 이 코어의 ffprobe는 정상 출력 후에도 ret를 -1로 둔다. 이번 실행이 쓴 JSON의 실제 스트림으로 확인한다.
  core.ffprobe('-v', 'error', '-show_entries', 'stream=codec_name,codec_type,width,height,nb_frames,duration',
    '-of', 'json', '-o', 'streams.json', 'master.mp4');
  const { streams } = JSON.parse(core.FS.readFile('streams.json', { encoding: 'utf8' }));
  const pictureTrack = streams.find(s => s.codec_type === 'video');
  const soundTrack = streams.find(s => s.codec_type === 'audio');
  if (pictureTrack?.codec_name !== 'h264' || Number(pictureTrack.nb_frames) !== frames ||
      pictureTrack.width !== plan.width || pictureTrack.height !== plan.height ||
      soundTrack?.codec_name !== 'aac' || !Number.isFinite(Number(soundTrack.duration)) ||
      Math.abs(Number(soundTrack.duration) - frames / plan.fps) > 1 / plan.fps) {
    throw Error('완성 영상의 프레임 수, 해상도 또는 음향이 편집표와 다릅니다.');
  }
  const sha256 = hash(video);
  const target = path.resolve(destination);
  const tmp = target + '.' + crypto.randomUUID() + '.tmp';
  await fs.writeFile(tmp, video, { flag: 'wx', mode: 0o600 });
  try {
    try { await fs.link(tmp, target); }
    catch (err) {
      if (err.code !== 'EEXIST') throw err;
      if (hash(await fs.readFile(target)) !== sha256) throw Error('대상 위치에 다른 판이 있습니다. 새 이름을 사용하세요.');
    }
  } finally { await fs.unlink(tmp); }
  return { sha256, frames, fps: plan.fps, width: plan.width, height: plan.height,
    recipeSha256: hash(recipe), rendererSha256: hash(binary) };
}

module.exports = { render };
if (require.main === module) {
  const [plan, output] = process.argv.slice(2);
  if (!plan || !output) { console.error('사용법: node render.cjs <편집표.json> <결과.mp4>'); process.exitCode = 2; }
  else render(plan, output).then(result => console.log(JSON.stringify(result)))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
