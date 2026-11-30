'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { render } = require('./render.cjs');

test('고정한 컷·그림·음향을 조립하고 원본이 바뀌면 거절한다', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'synk-render-fixture-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const entry = require.resolve('@ffmpeg/core');
  globalThis.self ??= { location: { href: pathToFileURL(entry).href } };
  const core = await require(entry)({ wasmBinary: await fs.readFile(path.join(path.dirname(entry), 'ffmpeg-core.wasm')) });
  async function source(name, args) {
    core.reset();
    core.exec('-loglevel', 'error', ...args, name);
    assert.equal(core.ret, 0);
    const bytes = core.FS.readFile(name);
    await fs.writeFile(path.join(dir, name), bytes);
    return { file: name, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  const clip = await source('shot.mp4', ['-f','lavfi','-i','testsrc2=size=96x64:rate=12:duration=2','-an','-c:v','libx264','-threads','1']);
  const sound = await source('sound.wav', ['-f','lavfi','-i','sine=frequency=330:duration=1.5','-c:a','pcm_s16le']);
  const shortSound = await source('short.wav', ['-f','lavfi','-i','sine=frequency=330:duration=1','-c:a','pcm_s16le']);
  const logo = await source('layer.png', ['-f','lavfi','-i','color=red:size=96x64','-frames:v','1','-c:v','png']);
  const plan = { version: 1, width: 96, height: 64, fps: 12, shots: [
    { ...clip, startFrame: 0, frames: 8 }, { ...clip, startFrame: 9, frames: 10 }],
    layers: [{ ...logo, startFrame: 14, frames: 4 }], sound };
  const file = path.join(dir, 'edit.json');
  await fs.writeFile(file, JSON.stringify(plan));
  const output = path.join(dir, 'final.mp4');
  const first = await render(file, output);
  assert.equal(first.frames, 18);
  // Windows와 Linux에서 각각 만든 기준 파일(원본 합성부터 최종 PNG 오버레이·AAC까지).
  assert.equal(first.sha256, '52968e338a08f7119b8c5a9ddb5c3b4d8327e05c3ddb1ef4e5d09aef7466f4d4');
  assert.deepEqual(await render(file, output), first);
  console.log('fixture SHA-256', first.sha256, 'renderer', first.rendererSha256);
  const frozen = { ...plan, shots: [ { ...clip, startFrame: 0, frames: 18, holdFrames: 7 } ] };
  await fs.writeFile(file, JSON.stringify(frozen));
  await assert.rejects(render(file, output), /다른 판/);
  assert.equal(createHash('sha256').update(await fs.readFile(output)).digest('hex'), first.sha256);
  await fs.writeFile(file, JSON.stringify({ ...plan, shots: [{...clip, startFrame: 21, frames: 18}] }));
  await assert.rejects(render(file, path.join(dir,'short.mp4')), /프레임 수/);
  await fs.writeFile(file, JSON.stringify({...plan, sound:shortSound}));
  await assert.rejects(render(file, path.join(dir,'short-sound.mp4')), /음향이 영상 끝까지/);
  await fs.writeFile(file, JSON.stringify(plan));
  await fs.appendFile(path.join(dir, clip.file), 'x');
  await assert.rejects(render(file, output), /원본 SHA-256 불일치/);
});
