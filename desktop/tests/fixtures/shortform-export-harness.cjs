'use strict';
// 시험 전용: 실제 저장소(임시 userData) + 가짜 FFmpeg로 createRenderOps 한 벌을 만들어 합성 → 저장(exportVideo · exportBenchmarkDraft)까지 돌린다.
// 내보내기 잠금은 부른 쪽이 넘긴다(예: 목 워커를 띄운 createMacLock). FFmpeg가 없는 PC에서도 돈다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const R = require('../../src/solio-shortform-render.cjs');
const P = require('../../src/solio-shortform-planner.cjs');
const S = require('../../src/solio-shortform-store.cjs');

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const box = (type, ...bodies) => { const body = Buffer.concat(bodies); const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
const mp4Like = () => Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('moov', Buffer.alloc(16)), box('mdat', Buffer.alloc(64, 7))]);
const failOf = code => Object.assign(new Error(code), {code});
const FAKE_PROBE = () => JSON.stringify({streams: [{codec_type: 'video', codec_name: 'h264', width: 1080, height: 1920, pix_fmt: 'yuv420p', r_frame_rate: '30/1', nb_read_frames: P.TOTAL_FRAMES,
  color_primaries: 'bt709', color_transfer: 'bt709', color_space: 'bt709'}, {codec_type: 'audio', codec_name: 'aac'}], format: {duration: '15.000000'}});
/* 실제 FFmpeg 없이 composeVideo · renderInto 흐름을 돌리는 가짜 */
function fakeFf() {
  let n = 0;
  return {encoder: async () => 'libx264', killScope: async () => {},
    ffprobe: async () => ({stdout: FAKE_PROBE(), stderr: ''}),
    ffmpeg: async (args, o = {}) => {
      if (o.signal?.aborted) throw failOf(o.signal.reason?.code || 'SHORTFORM_CANCELLED');
      const out = args[args.length - 1];
      if (out !== '-') fs.writeFileSync(path.join(o.cwd, out), out === 'output.mp4' ? mp4Like() : Buffer.from('img:' + out + ':' + (++n)));
      return {stdout: '', stderr: ''};
    }};
}
const DECL = {aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character', containsHumanFace: false};
const BRAND = {brandName: '콩카페', primary: '#FF6600', secondary: '#222222'};
const FACTS = {menuName: '딸기 라떼', price: '5,500원', feature: '창가 자리'};

/* 자산 2장 · 계획된 실행 1건을 심은 저장소와 렌더 연산. render()를 부르면 완성본이 생긴다 */
async function exportOps({userData, hash, storeId, winlock, dialog = null, hooks = {}, wrapStore = null, clearImmutable = null}) {
  const real = S.createShortformStore({userData, clearImmutable});
  const store = wrapStore ? wrapStore(real) : real;
  const assets = [];
  for (const [kind, ext, body] of [['mascot', 'png', 'M'], ['store_photo', 'jpg', 'P']]) {
    const assetId = S.newId();
    const dir = await real.ensureDir(real.storeSegs(hash, storeId, S.KIND_DIR[kind]));
    const bytes = Buffer.from(body + assetId);
    fs.writeFileSync(path.join(dir, assetId + '.' + ext), bytes);
    assets.push({assetId, kind, ext, sha256: sha(bytes), declaration: {...DECL}});
  }
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '겨울 신메뉴 소식', facts: FACTS, brand: P.brandFromManual(BRAND), assets});
  const runId = S.newId();
  const idx = real.emptyIndex();
  idx.assets = assets;
  idx.runs.push({runId, status: 'planned', version: 0, preset: 'sf-cafe-15s', plan, storyboardKey: plan.storyboardKey, createdAt: Date.now(), planStartedAt: Date.now(),
    totalCents: P.addCost(0, P.ADAPTERS['local-ffmpeg'].cents), adapter: 'local-ffmpeg', bgmAssetId: null, zeroEdit: true, editCount: 0, humanEditSec: 0});
  await real.writeIndex(hash, storeId, idx);
  const ops = R.createRenderOps({store, ff: fakeFf(), winlock, dialog, hooks});
  const ctx = {hash, storeId, tok: real.startWipeEpoch(hash, storeId), alive: () => true};
  const runDir = () => path.join(userData, ...real.runSegs(hash, storeId, runId));
  // 파일이 없을 때(ENOENT)만 null. 손상된 JSON(SyntaxError)이나 다른 입출력 오류는 그대로 던져 시험이 숨기지 않게 한다
  const readJson = name => {
    let text;
    try { text = fs.readFileSync(path.join(runDir(), name), 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return null; throw e; }
    return JSON.parse(text);
  };
  return {real, store, ops, ctx, runId, runDir, journal: () => readJson('export-journal.json'), draftJournal: () => readJson('draft-export-journal.json'),
    index: () => real.readIndex(hash, storeId)};
}

module.exports = {exportOps, fakeFf, mp4Like, sha};
