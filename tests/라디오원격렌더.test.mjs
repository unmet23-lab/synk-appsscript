// 라디오 원격 렌더(12-07): 몸통 렌더만 일꾼 서버로 보내고, 잠금 · 지문 · meta 계약은 로컬 renderEpisode 그대로 지킨다.
// 서버 대신 이 PC의 임시 폴더를 「서버」로 두고 원격 스크립트를 bash로 실제로 돌린다(렌더러는 가짜 bash 스크립트).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as RR from '../tools/라디오제작/lib/원격렌더.mjs';
import * as C from '../tools/라디오제작/lib/공용.mjs';
import { main } from '../tools/라디오제작/index.mjs';

let ROOT;
before(() => { ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'radio-remote-')); });
after(() => { fs.rmSync(ROOT, { recursive: true, force: true }); });
const dir = (name) => { const d = path.join(ROOT, name); fs.mkdirSync(d, { recursive: true }); return d; };
const bashOk = spawnSync('bash', ['-c', 'echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok';
const fwd = (p) => p.replaceAll('\\', '/');

/** 회차 하나: 본편 명세 + 쇼츠(선택) + 회차 안 B-roll 하나 + 회차 밖 플레이트 하나(절대 경로). */
function episode(name, { shorts = [], ext = true } = {}) {
  const d = dir(name);
  const wav = path.join(d, 'episode_full.wav');
  fs.writeFileSync(wav, `RIFF ${name}`);
  const sha = C.sha256File(wav);
  fs.mkdirSync(path.join(d, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(d, 'assets', 'b roll.png'), 'png');
  const plate = path.join(dir(`${name}-studio`), 'plate_left.png');
  fs.writeFileSync(plate, 'plate');
  const manifest = { mode: '16x9', audioWavPath: 'episode_full.wav', outputPath: 'render/episode_16x9.mp4',
    cueSheet: [{ id: 'c1', assets: [{ path: 'assets/b roll.png', kind: 'image' }] }], ...(ext ? { fonts: { bold: fwd(plate) } } : {}) };
  C.writeJsonAtomic(path.join(d, 'render_manifest.json'), manifest);
  C.writeJsonAtomic(path.join(d, 'render_manifest.meta.json'), { audioWavSha256: sha, renderManifestSha256: C.sha256File(path.join(d, 'render_manifest.json')), cueSheetSha256: 'cue' });
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { episodeWavSha256: sha });
  C.writeJsonAtomic(path.join(d, '발행정보.json'), { title: '시험' });
  fs.mkdirSync(path.join(d, 'shorts'), { recursive: true });
  for (const id of shorts) {
    fs.writeFileSync(path.join(d, 'shorts', `${id}.wav`), `RIFF ${id}`);
    C.writeJsonAtomic(path.join(d, 'shorts', `${id}_render_manifest.json`), { mode: '9x16', audioWavPath: `${id}.wav`, cueSheet: [{ id: 'c', assets: [{ path: '../assets/b roll.png', kind: 'image' }] }] });
  }
  C.writeJsonAtomic(path.join(d, 'shorts', 'shorts.json'), shorts.map((id) => ({ id, manifestPath: `shorts/${id}_render_manifest.json`, episodeWavSha256: sha, manifestSha256: C.sha256File(path.join(d, 'shorts', `${id}_render_manifest.json`)) })));
  return { d, sha, plate, at: (...p) => path.join(d, ...p) };
}

const FAKE_RENDERER = `#!/bin/bash
while [ $# -gt 0 ]; do case "$1" in --manifest) m=$2; shift 2;; --out) o=$2; shift 2;; --preview-frames) p=$2; shift 2;; --encoder) e=$2; shift 2;; *) shift;; esac; done
md=$(dirname "$m")
for a in $(grep -o '"\\(audioWavPath\\|path\\|bold\\)": *"[^"]*"' "$m" | sed 's/.*: *"\\(.*\\)"/\\1/' | tr ' ' '#'); do
  f="$md/$(echo "$a" | tr '#' ' ')"; [ -f "$f" ] || { echo '{"ok":false,"error":"입력 없음 '"$a"'"}'; echo "missing $f" >&2; exit 1; }
done
printf 'mp4 %s %s' "$m" "$e" > "$o"
[ -n "\${p:-}" ] && printf png > "$p/0001.png"
printf '{\\n  "ok": true,\\n  "encoder": "libx264",\\n  "frames": 10\\n}\\n'
`;

/** 이 PC의 임시 폴더를 「서버」로 쓰는 가짜 연결 — 명령은 bash로 실제로 돈다. */
function fakeServer(name, { binOk = true } = {}) {
  const srv = dir(`srv-${name}`);
  const home = fwd(srv);
  const bin = `${home}/bin/synkbrief-radio-render`;
  fs.mkdirSync(path.join(srv, 'bin'), { recursive: true });
  if (binOk) {
    const binPath = path.join(srv, 'bin', 'synkbrief-radio-render');
    fs.writeFileSync(binPath, FAKE_RENDERER, { mode: 0o755 });
    try { fs.chmodSync(binPath, 0o755); } catch { /* Windows */ }
  }
  const sub = (s) => String(s).replaceAll('~/radio-render-jobs', `${home}/radio-render-jobs`);
  const calls = [];
  const jobPath = (jobId, rel = '') => path.join(srv, 'radio-render-jobs', jobId, ...rel.split('/').filter(Boolean));
  const transport = {
    name: 'fake-worker', home,
    exec(cmd, { input } = {}) {
      calls.push(cmd === 'bash -s' ? 'bash -s' : cmd.split(' ')[0]);
      return cmd === 'bash -s'
        ? spawnSync('bash', ['-s'], { input: sub(input), encoding: 'utf8' })
        : spawnSync('bash', ['-c', sub(cmd)], { input, encoding: 'utf8' });
    },
    download(remoteAbs, localFile) {
      try { fs.copyFileSync(remoteAbs, localFile); return { status: 0 }; } catch (e) { return { status: 1, stderr: e.message }; }
    },
    async uploadTar(baseDir, rels, jobId) { for (const r of rels) { fs.mkdirSync(path.dirname(jobPath(jobId, r)), { recursive: true }); fs.copyFileSync(path.join(baseDir, ...r.split('/')), jobPath(jobId, r)); } },
    async uploadFile(local, rel, jobId) { fs.mkdirSync(path.dirname(jobPath(jobId, rel)), { recursive: true }); fs.copyFileSync(local, jobPath(jobId, rel)); },
  };
  return { srv, bin, transport, calls, jobs: () => (fs.existsSync(path.join(srv, 'radio-render-jobs')) ? fs.readdirSync(path.join(srv, 'radio-render-jobs')) : []) };
}

const quiet = { log: () => {}, keyExists: () => true, env: {}, studioAssetsImpl: () => ({ files: {} }), hasNarrationKeyImpl: () => false };

test('planRemoteInputs: 명세가 가리키는 파일만 고르고, 회차 밖 파일은 _ext로 옮겨 명세 사본의 경로를 고쳐 쓴다', () => {
  const e = episode('plan', { shorts: ['hl_1'] });
  const plan = RR.planRemoteInputs(e.d);
  const rels = plan.files.map((f) => f.rel).sort();
  const extRel = rels.find((r) => r.startsWith('_ext/'));
  assert.match(extRel, /^_ext\/[a-f0-9]{16}\/plate_left\.png$/);
  assert.deepEqual(rels.filter((r) => !r.startsWith('_ext/')), ['assets/b roll.png', 'episode_full.wav', 'shorts/hl_1.wav', '발행정보.json']);
  assert.deepEqual(plan.manifests.map((m) => m.rel), ['render_manifest.json', 'shorts/hl_1_render_manifest.json']);
  const main = JSON.parse(plan.manifests[0].text);
  assert.equal(main.fonts.bold, extRel, '회차 밖 글꼴 경로가 원격 자리로 바뀌어야 한다');
  assert.equal(main.cueSheet[0].assets[0].path, 'assets/b roll.png');
  const short = JSON.parse(plan.manifests[1].text);
  assert.equal(short.audioWavPath, 'hl_1.wav');
  assert.equal(short.cueSheet[0].assets[0].path, '../assets/b roll.png');
  assert.equal(plan.manifestMap.get(path.resolve(e.at('render_manifest.json'))), 'render_manifest.json');
  assert.equal(RR.planRemoteInputs(e.d, { includeShorts: false }).manifests.length, 1);
  // 없는 입력 · 원격 URL은 보내기 전에 멈춘다
  fs.rmSync(e.at('assets', 'b roll.png'));
  assert.throws(() => RR.planRemoteInputs(e.d), /렌더 입력이 없습니다/);
  const u = episode('plan-url', { ext: false });
  C.writeJsonAtomic(u.at('render_manifest.json'), { mode: '16x9', audioWavPath: 'https://evil.example/a.wav' });
  assert.throws(() => RR.planRemoteInputs(u.d), /원격 경로/);
  assert.throws(() => RR.planRemoteInputs(dir('plan-empty')), /render_manifest\.json이 없습니다/);
});

test('parseRendererArgs · remoteRenderCommand: renderManifest의 인자를 읽고, 원격은 x264로 굽고 모든 값을 홑따옴표로 감싼다', { skip: !bashOk && 'bash 없음' }, () => {
  const p = RR.parseRendererArgs(['--manifest', 'C:/e/render_manifest.json', '--out', 'C:/e/render/x.tmp.1.mp4', '--encoder', 'nvenc', '--pipe-format', 'rgb24', '--preview-frames', 'C:/e/f', '--skip-ffprobe']);
  assert.deepEqual(p, { manifest: 'C:/e/render_manifest.json', out: 'C:/e/render/x.tmp.1.mp4', encoder: 'nvenc', pipeFormat: 'rgb24', preview: 'C:/e/f', skipFfprobe: true });
  assert.throws(() => RR.parseRendererArgs(['--manifest', 'a']), /--out/);
  assert.throws(() => RR.parseRendererArgs(['--manifest', 'a', '--out', 'b', '--rm']), /모르는 렌더러 인자/);
  const s = RR.remoteRenderCommand({ jobId: 'radio-1-ab', manifestRel: "shorts/it's.json", outRel: '_out/1.mp4', previewRel: '_preview/1', pipeFormat: 'rgb24', skipFfprobe: true });
  assert.ok(s.includes(`"$BIN" '--manifest' 'shorts/it'\\''s.json' '--out' '_out/1.mp4' '--encoder' 'x264' '--pipe-format' 'rgb24' '--preview-frames' '_preview/1' '--skip-ffprobe' </dev/null`), s);
  assert.ok(s.includes(`BIN='${RR.REMOTE_RENDER_BIN}'`));
  assert.equal(RR.REMOTE_RENDER_BIN, '/opt/synk-worker/bin/synkbrief-radio-render');
  assert.ok(s.includes('JOB_DIR=~/radio-render-jobs/radio-1-ab'));
  assert.equal(spawnSync('bash', ['-n', '-s'], { input: s, encoding: 'utf8' }).status, 0);
  assert.throws(() => RR.remoteRenderCommand({ jobId: '../x', manifestRel: 'a', outRel: 'b' }), /작업 ID/);
  assert.throws(() => RR.remoteRenderCommand({ jobId: 'radio-2', manifestRel: '../a', outRel: 'b' }), /원격 상대 경로/);
  assert.throws(() => RR.remoteRenderCommand({ jobId: 'radio-2', manifestRel: '/etc/a', outRel: 'b' }), /원격 상대 경로/);
  assert.throws(() => RR.remoteRenderCommand({ jobId: 'radio-2', manifestRel: 'a', outRel: 'b', encoder: 'x;rm' }), /인코더/);
  const c = RR.remoteCleanupCommand('radio-1-ab');
  assert.ok(c.startsWith('d=~/radio-render-jobs/radio-1-ab;'), c);
  assert.ok(!c.includes('render-jobs/radio') || c.includes('radio-render-jobs/radio'), c);
});

test('renderEpisodeRemote: 서버에서 본편 · 쇼츠 몸통을 굽고, 지문을 대조해 받아 와 meta까지 로컬 renderEpisode 계약대로 남기고 원격 폴더를 치운다', { skip: !bashOk && 'bash 없음' }, async () => {
  const e = episode('full', { shorts: ['hl_1'] });
  const s = fakeServer('full');
  const r = await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: async () => s.transport, remoteBin: s.bin, ...quiet });
  assert.equal(r.worker, 'fake-worker');
  assert.match(r.jobId, /^radio-\d+-[a-f0-9]{6}$/);
  const mp4 = e.at('render', 'episode_16x9.mp4');
  assert.match(fs.readFileSync(mp4, 'utf8'), /^mp4 render_manifest\.json x264$/, '원격은 x264로 굽는다');
  const meta = C.readJson(e.at('render', 'episode_16x9.meta.json'));
  assert.deepEqual([meta.schema, meta.mp4Sha256, meta.episodeWavSha256, meta.encoder, meta.cueSheetSha256], ['synkbrief-radio-render-meta/v1', C.sha256File(mp4), e.sha, 'libx264', 'cue']);
  assert.equal(r.main.outputPath, mp4);
  assert.match(fs.readFileSync(e.at('shorts', 'hl_1.mp4'), 'utf8'), /^mp4 shorts\/hl_1_render_manifest\.json x264$/);
  assert.equal(C.readJson(e.at('shorts', 'hl_1.meta.json')).mp4Sha256, C.sha256File(e.at('shorts', 'hl_1.mp4')));
  assert.equal(fs.readFileSync(e.at('render', 'frames', '0001.png'), 'utf8'), 'png', '미리보기 프레임도 받아 온다');
  assert.deepEqual(s.jobs(), [], '원격 작업 폴더가 남았다');
  assert.deepEqual(fs.readdirSync(e.at('render')).filter((n) => /\.(tmp|dl)\./.test(n)), [], '임시 파일이 남았다');
  assert.equal(fs.existsSync(e.at('assemble.lock')), false);
  // 같은 조건으로 다시 부르면 로컬 계약대로 본편을 건너뛴다(서버 렌더 없이)
  const again = await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: async () => s.transport, remoteBin: s.bin, ...quiet });
  assert.equal(again.main.skipped, true);
});

test('renderEpisodeRemote: 보낸 뒤 로컬 입력이 바뀌면(잠금 안 재확인) 렌더하지 않고 멈추며 옛 영상은 그대로다', { skip: !bashOk && 'bash 없음' }, async () => {
  const e = episode('changed');
  const s = fakeServer('changed');
  const t = { ...s.transport, async uploadTar(...a) { await s.transport.uploadTar(...a); fs.writeFileSync(e.at('assets', 'b roll.png'), '바뀐 그림'); } };
  await assert.rejects(RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: async () => t, remoteBin: s.bin, ...quiet }), /보낸 뒤 입력이 바뀌었습니다: assets\/b roll\.png/);
  assert.equal(fs.existsSync(e.at('render', 'episode_16x9.mp4')), false);
  assert.deepEqual(s.jobs(), []);
});

test('renderEpisodeRemote: 서버 불가 · 원격 렌더러 없음이면 --로컬대체일 때만 로컬 renderEpisode로 같은 선택을 넘기고, 아니면 까닭과 함께 멈춘다', { skip: !bashOk && 'bash 없음' }, async () => {
  const e = episode('fallback');
  const seen = [];
  const renderEpisodeImpl = (o) => { seen.push(o); return { main: { skipped: true }, meta: {}, shorts: [] }; };
  const down = async () => { throw Object.assign(new Error('일꾼 서버를 켜지 못했다'), { remoteUnavailable: true }); };
  const base = { episodeDir: e.d, encoder: 'nvenc', includeShorts: false, overwrite: true, timeoutMs: 1234, withIntro: false, renderEpisodeImpl, ...quiet };
  const r = await RR.renderEpisodeRemote({ ...base, transportFactory: down, fallbackLocal: true });
  assert.equal(r.worker, 'local-fallback');
  assert.match(r.fallbackReason, /켜지 못했다/);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].spawnImpl, undefined, '로컬 대체는 렌더러를 바꿔 끼우지 않는다');
  assert.deepEqual([seen[0].encoder, seen[0].includeShorts, seen[0].overwrite, seen[0].timeoutMs, seen[0].withIntro], ['nvenc', false, true, 1234, false]);
  await assert.rejects(RR.renderEpisodeRemote({ ...base, transportFactory: down }), /켜지 못했다 — 이 PC로 하려면 --로컬대체/);
  // 환경 변수로도 켠다
  const r2 = await RR.renderEpisodeRemote({ ...base, transportFactory: down, env: { SYNK_RADIO_REMOTE_FALLBACK: '1' } });
  assert.equal(r2.worker, 'local-fallback');
  // 원격 렌더러가 없으면
  const s = fakeServer('nobin', { binOk: false });
  const r3 = await RR.renderEpisodeRemote({ ...base, transportFactory: async () => s.transport, remoteBin: s.bin, fallbackLocal: true });
  assert.match(r3.fallbackReason, /원격 렌더러가 없습니다/);
  await assert.rejects(RR.renderEpisodeRemote({ ...base, transportFactory: async () => s.transport, remoteBin: s.bin }), /원격 렌더러가 없습니다/);
  // 열쇠가 없거나 꺼 두면 서버를 부르지 않는다
  let 불림 = 0;
  const count = async () => { 불림 += 1; return s.transport; };
  await assert.rejects(RR.renderEpisodeRemote({ ...base, transportFactory: count, keyExists: () => false }), /열쇠/);
  await assert.rejects(RR.renderEpisodeRemote({ ...base, transportFactory: count, env: { SYNK_일꾼: '끔' } }), /SYNK_일꾼=끔/);
  assert.equal(불림, 0);
});

test('localEquivalentHooks: spawnImpl을 끼워도 기본 로컬 렌더와 같은 인트로 · 장작불 · 나레이션 선택을 지킨다', () => {
  const none = RR.localEquivalentHooks({}, { studioAssetsImpl: () => ({ files: {} }), hasNarrationKeyImpl: () => false });
  assert.equal(none.withHearth, false, '장작불 소리가 없으면 auto는 끈다');
  assert.equal(none.withIntroNarration, false, '일레븐랩스 키가 없으면 auto 나레이션은 끈다');
  assert.equal(typeof none.renderIntroImpl, 'function');
  assert.throws(() => none.mixHearthImpl({ fireplacePath: null }), /장작불 소리\(fireplace_pd\.flac\)를 찾지 못했습니다/);
  const yes = RR.localEquivalentHooks({}, { studioAssetsImpl: () => ({ files: { fireplace: 'F.flac' } }), hasNarrationKeyImpl: () => true });
  assert.deepEqual([yes.withHearth, yes.withIntroNarration], ['auto', 'auto']);
  const given = RR.localEquivalentHooks({ withHearth: false, withIntroNarration: false, renderIntroImpl: () => 1 }, { studioAssetsImpl: () => ({ files: { fireplace: 'F' } }), hasNarrationKeyImpl: () => true });
  assert.deepEqual([given.withHearth, given.withIntroNarration], [false, false]);
});

test('remoteDisabledReason · remoteRequested · fallbackRequested', () => {
  assert.equal(RR.remoteDisabledReason({ env: {}, keyExists: () => true }), null);
  assert.equal(RR.remoteDisabledReason({ env: { SYNK_RADIO_REMOTE: '끔' }, keyExists: () => true }), 'SYNK_RADIO_REMOTE=끔');
  assert.match(RR.remoteDisabledReason({ env: {}, keyExists: () => false }), /열쇠/);
  assert.equal(RR.remoteRequested({}, {}), false);
  assert.equal(RR.remoteRequested({ '--원격': true }, {}), true);
  assert.equal(RR.remoteRequested({}, { SYNK_RADIO_REMOTE: '1' }), true);
  assert.equal(RR.fallbackRequested({ '--로컬대체': true }, {}), true);
  assert.equal(RR.fallbackRequested({}, { SYNK_RADIO_REMOTE_FALLBACK: '1' }), true);
  assert.equal(RR.fallbackRequested({}, {}), false);
});

test('index.mjs 렌더: --원격이 없으면 기존 로컬 렌더 그대로, --원격 · SYNK_RADIO_REMOTE=1이면 원격으로 같은 선택과 --로컬대체를 넘긴다', async () => {
  const e = episode('cli');
  const bin = path.join(dir('cli-bin'), 'synk-radio-render.exe');
  fs.writeFileSync(bin, 'x');
  const spawnCalls = [];
  const renderSpawnImpl = (exe, args) => {
    spawnCalls.push(args);
    fs.writeFileSync(args[args.indexOf('--out') + 1], 'mp4');
    return { status: 0, stdout: '{"ok":true,"encoder":"libx264","frames":1}\n', stderr: '' };
  };
  const remoteCalls = [];
  const renderEpisodeRemoteImpl = async (o) => { remoteCalls.push(o); return { main: { skipped: true, bytes: 0, result: {} }, meta: { encoder: 'libx264' }, shorts: [], worker: 'synk-worker-1' }; };
  const logs = [];
  const log = (m) => logs.push(m);
  assert.equal(await main(['렌더', e.d, '--바이너리', bin, '--쇼츠제외'], { log, renderSpawnImpl, renderEpisodeRemoteImpl, env: {} }), 0);
  assert.equal(remoteCalls.length, 0, '--원격 없이 원격을 불렀다');
  assert.equal(spawnCalls.length, 1);
  assert.equal(await main(['렌더', e.d, '--원격', '--로컬대체', '--인코더', 'x264', '--덮어쓰기', '--쇼츠제외', '--인트로없음'], { log, renderEpisodeRemoteImpl, env: {} }), 0);
  assert.equal(remoteCalls.length, 1);
  const o = remoteCalls[0];
  assert.deepEqual([path.resolve(o.episodeDir), o.encoder, o.overwrite, o.includeShorts, o.withIntro, o.fallbackLocal, typeof o.log], [path.resolve(e.d), 'x264', true, false, false, true, 'function']);
  assert.ok(logs.some((l) => /일꾼 서버\(synk-worker-1\)/.test(l)));
  assert.equal(await main(['렌더', e.d], { log, renderEpisodeRemoteImpl, env: { SYNK_RADIO_REMOTE: '1' } }), 0);
  assert.equal(remoteCalls.length, 2);
  assert.equal(remoteCalls[1].fallbackLocal, false);
  await assert.rejects(main(['렌더', e.d, '--원격없음'], { log }), /모르는 인자/);
});

/* ───────── 교차 검수 지적(P2 · P3) 보강 ───────── */

test('remoteCleanupCommand: 일꾼렌더 정리 명령 꼴이 바뀌어 뿌리를 못 바꾸면 남의 뿌리를 지우지 않게 예외를 던진다', async () => {
  const { createRequire } = await import('node:module');
  const 렌더 = createRequire(import.meta.url)('../tools/일꾼렌더.js');
  const 원래 = 렌더.원격정리명령;
  try {
    렌더.원격정리명령 = (id) => `dir=~/render-jobs/${id}; rm -rf "$dir"`;
    assert.throws(() => RR.remoteCleanupCommand('radio-1-ab'), /radio-render-jobs로 바꾸지 못했습니다/);
  } finally { 렌더.원격정리명령 = 원래; }
  assert.ok(RR.remoteCleanupCommand('radio-1-ab').startsWith('d=~/radio-render-jobs/radio-1-ab;'));
});

test('cleanupRemote: 정리 명령이 실패하면(종료 코드 · error · 예외) 작업 ID와 까닭을 로그에 남긴다', () => {
  const logs = [];
  const log = (m) => logs.push(m);
  assert.equal(RR.cleanupRemote({ exec: () => ({ status: 0 }) }, 'radio-1-ab', log), true);
  assert.deepEqual(logs, []);
  assert.equal(RR.cleanupRemote({ exec: () => ({ status: 1, stderr: 'rm: Permission denied\n' }) }, 'radio-1-ab', log), false);
  assert.match(logs.at(-1), /원격 작업 정리 실패\(radio-1-ab\): 종료 1 · rm: Permission denied/);
  assert.equal(RR.cleanupRemote({ exec: () => ({ status: null, error: new Error('spawnSync ssh ETIMEDOUT') }) }, 'radio-2-ab', log), false);
  assert.match(logs.at(-1), /radio-2-ab.*ETIMEDOUT/);
  assert.equal(RR.cleanupRemote({ exec: () => { throw new Error('연결 없음'); } }, 'radio-3-ab', log), false);
  assert.match(logs.at(-1), /radio-3-ab.*연결 없음/);
});

test('renderEpisodeRemote: 렌더 뒤 · 업로드 실패 뒤 원격 정리가 실패하면 결과는 그대로 두고 로그에 남긴다', { skip: !bashOk && 'bash 없음' }, async () => {
  const e = episode('cleanup-fail');
  const s = fakeServer('cleanup-fail');
  const 정리실패 = { ...s.transport, exec(cmd, o) { return cmd.startsWith('d=') ? { status: 2, stderr: 'kill: denied' } : s.transport.exec(cmd, o); } };
  const logs = [];
  const r = await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: async () => 정리실패, remoteBin: s.bin, ...quiet, log: (m) => logs.push(m) });
  assert.equal(r.worker, 'fake-worker');
  assert.ok(logs.some((m) => m.includes(`원격 작업 정리 실패(${r.jobId}): 종료 2 · kill: denied`)), logs.join('\n'));
  // 업로드 단계에서 멈춘 경우에도 정리 실패를 남기고 원래 오류를 던진다
  const e2 = episode('cleanup-fail-2');
  const logs2 = [];
  const 업로드실패 = { ...정리실패, async uploadTar() { throw new Error('업로드 끊김'); } };
  await assert.rejects(RR.renderEpisodeRemote({ episodeDir: e2.d, transportFactory: async () => 업로드실패, remoteBin: s.bin, ...quiet, log: (m) => logs2.push(m) }), /업로드 끊김/);
  assert.ok(logs2.some((m) => /원격 작업 정리 실패\(radio-\d+-[a-f0-9]{6}\): 종료 2/.test(m)), logs2.join('\n'));
});

test('createRemoteSpawn: renderManifest가 timeout을 안 넘기면 원격 렌더 · 내려받기에 RENDER_TIMEOUT_MS를 쓴다', async () => {
  const { RENDER_TIMEOUT_MS } = await import('../tools/라디오제작/lib/렌더.mjs');
  assert.ok(RENDER_TIMEOUT_MS > 120000);
  const d = dir('timeout-default');
  const manifest = path.join(d, 'render_manifest.json');
  fs.writeFileSync(manifest, '{}');
  const 내용 = Buffer.from('mp4 body');
  const 받은한도 = [];
  const transport = {
    home: '/home/w',
    exec(cmd, { timeoutMs } = {}) { 받은한도.push(['exec', timeoutMs]); return { status: 0, stdout: `{"ok":true}\n@@RADIO_OK ${C.sha256(내용)} ${내용.length}\n`, stderr: '' }; },
    download(_remote, local, { timeoutMs } = {}) { 받은한도.push(['download', timeoutMs]); fs.writeFileSync(local, 내용); return { status: 0 }; },
  };
  const spawn = RR.createRemoteSpawn({ transport, jobId: 'radio-1-ab', manifestMap: new Map([[path.resolve(manifest), 'render_manifest.json']]) });
  const out = path.join(d, 'out.mp4');
  const r = spawn('x', ['--manifest', manifest, '--out', out], {});
  assert.equal(r.status, 0, String(r.error?.message || r.stderr));
  assert.deepEqual(받은한도, [['exec', RENDER_TIMEOUT_MS], ['download', RENDER_TIMEOUT_MS]]);
  assert.equal(fs.readFileSync(out, 'utf8'), 'mp4 body');
  // 넘기면 그 값을 쓴다
  받은한도.length = 0;
  spawn('x', ['--manifest', manifest, '--out', out], { timeout: 5000 });
  assert.deepEqual(받은한도, [['exec', 5000], ['download', 5000]]);
});

/* ───────── 교차 검수 지적(P1 #8 · P2 #9) 보강 ───────── */

test('renderEpisodeRemote: 본편과 쇼츠가 이미 최신이면 일꾼 서버를 켜지 않고(transportFactory 0회) 로컬 건너뛰기로 끝낸다', { skip: !bashOk && 'bash 없음' }, async () => {
  const e = episode('uptodate', { shorts: ['hl_1'] });
  const s = fakeServer('uptodate');
  await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: async () => s.transport, remoteBin: s.bin, ...quiet });
  const hooked = { episodeDir: e.d, includeShorts: true, ...RR.localEquivalentHooks(quiet, quiet) };
  assert.equal(RR.allOutputsUpToDate(e.d, hooked), true);
  assert.equal(RR.allOutputsUpToDate(e.d, { ...hooked, overwrite: true }), false);
  let 불림 = 0;
  const count = async () => { 불림 += 1; return s.transport; };
  const r = await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: count, remoteBin: s.bin, ...quiet });
  assert.equal(불림, 0, '최신 회차에서 일꾼 서버를 켰다');
  assert.deepEqual([r.remote, r.skippedRemote, r.main.skipped, r.shorts[0].skipped], [false, true, true, true]);
  // 쇼츠 하나가 낡으면 서버를 다시 쓴다
  const metaFile = e.at('shorts', 'hl_1.meta.json');
  C.writeJsonAtomic(metaFile, { ...C.readJson(metaFile), mp4Sha256: 'x' });
  assert.equal(RR.allOutputsUpToDate(e.d, hooked), false);
  assert.equal(RR.allOutputsUpToDate(e.d, { ...hooked, includeShorts: false }), true);
  await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: count, remoteBin: s.bin, ...quiet });
  assert.equal(불림, 1);
  // overwrite면 최신이어도 서버로 간다
  await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: count, remoteBin: s.bin, overwrite: true, ...quiet });
  assert.equal(불림, 2);
});

test('renderEpisodeRemote: 입력을 보낸 뒤 렌더 중 SSH 255로 끊기면 --로컬대체일 때 원격을 치우고 이 PC에서 렌더를 마친다', { skip: !bashOk && 'bash 없음' }, async () => {
  const { renderEpisode } = await import('../tools/라디오제작/lib/렌더.mjs');
  const e = episode('lost', { shorts: ['hl_1'] });
  const s = fakeServer('lost');
  const 끊김 = { ...s.transport, exec(cmd, o) { return cmd === 'bash -s' ? { status: 255, stdout: '', stderr: 'Connection reset' } : s.transport.exec(cmd, o); } };
  const 로컬 = [];
  const localSpawn = (_exe, args) => {
    로컬.push(args[args.indexOf('--manifest') + 1]);
    fs.writeFileSync(args[args.indexOf('--out') + 1], `local ${path.basename(args[args.indexOf('--manifest') + 1])}`);
    return { status: 0, stdout: '{"ok":true,"encoder":"libx264","frames":1}\n', stderr: '' };
  };
  const order = [];
  const renderEpisodeImpl = (o) => {
    if (o.spawnImpl) { order.push('remote'); return renderEpisode(o); }
    order.push(`local(jobs=${s.jobs().length})`);
    return renderEpisode({ ...o, bin: process.execPath, spawnImpl: localSpawn });
  };
  const logs = [];
  const r = await RR.renderEpisodeRemote({ episodeDir: e.d, transportFactory: async () => 끊김, remoteBin: s.bin, renderEpisodeImpl, fallbackLocal: true, ...quiet, log: (m) => logs.push(m) });
  assert.equal(r.worker, 'local-fallback');
  assert.match(r.fallbackReason, /렌더 중 일꾼 서버 연결이 끊겼습니다\(255\)/);
  assert.deepEqual(order, ['remote', 'local(jobs=0)'], '원격 정리가 로컬 대체보다 먼저여야 한다');
  assert.equal(로컬.length, 2);
  assert.match(fs.readFileSync(e.at('render', 'episode_16x9.mp4'), 'utf8'), /^local render_manifest\.json$/);
  assert.equal(C.readJson(e.at('render', 'episode_16x9.meta.json')).mp4Sha256, C.sha256File(e.at('render', 'episode_16x9.mp4')));
  assert.ok(fs.existsSync(e.at('shorts', 'hl_1.mp4')));
  assert.deepEqual(s.jobs(), []);
  // --로컬대체가 없으면 원래 오류에 안내를 붙여 멈춘다
  const e2 = episode('lost-2');
  await assert.rejects(RR.renderEpisodeRemote({ episodeDir: e2.d, transportFactory: async () => 끊김, remoteBin: s.bin, renderEpisodeImpl, ...quiet }), /이 PC로 하려면 --로컬대체/);
});
