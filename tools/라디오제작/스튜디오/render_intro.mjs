#!/usr/bin/env node
// SYNK 브리핑 7.2초 브랜드 인트로 렌더러(회차마다 재사용).
//   node tools/라디오제작/스튜디오/render_intro.mjs --title "<회차 쟁점>" --subtitle "<질문 부제>" --out <intro.mp4>
//        [--chapter "오늘의 브리핑"] [--audio-out <ident.wav>] [--stills 36:a.png,105:b.png] [--studio-dir <dir>]
//        [--narration <문구> | --no-narration | --narration-required] [--narration-wav <경로>] [--kicker <문구>] [--tag-main <문구>] [--tag-sub <문구>]
// 만드는 것: 1920×1080 30fps 216프레임 H.264(yuv420p) + 48kHz 스테레오 AAC MP4, 그리고 인트로 소리 WAV.
// 인트로 소리는 사운드 아이덴트 위에 심야 라디오 앵커 나레이션(일레븐랩스 v4, intro_narration.mjs)을 얹은 것이다.
// 기본 나레이션은 브랜드 한 줄(「AI 시대 트렌드 분석, 싱크 브리핑.」)만이고 0.75초에 시작해 2.05초 로고 리빌에 「싱크 브리핑」이 닿는다.
// 키가 없으면(narration='auto') 예전처럼 아이덴트만 쓴다.
// 끝 14프레임(202~215)은 dolly_wide_to_lock.mp4의 첫 14프레임(없으면 studio_wide_dark.jpg)으로 완전히 넘어가므로,
// 돌리를 6.75초(introOffsetSec)에 0.45초 크로스디졸브로 이어 붙여도 이중 잔상이 생기지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runFfmpeg, ffmpegBin, assertWhitelisted, inputArgs } from '../lib/공용.mjs';
import { resolveStudioAssets, REPO_ROOT, STUDIO_HERE } from './경로.mjs';
import { studioLogoUrl } from './브랜드로고.mjs';
import { checkIntroTiming, INTRO_SCENE_CHANGE_SEC, readElevenLabsKey, buildIntroNarrationText, synthesizeIntroNarration, fitNarrationWav, mixIntroAudio } from './intro_narration.mjs';

export const INTRO_FRAMES = 216;
export const INTRO_FPS = 30;
export const INTRO_HEAD_FRAMES = 14;
export const DEFAULT_KICKER = 'AI 시대 트렌드 분석';
export const DEFAULT_TAG_MAIN = 'AI 시대 트렌드 분석';
export const DEFAULT_TAG_SUB = '복잡한 쟁점을 두 시선으로 선명하게';
const NARRATION_VALUES = ['auto', true, false];
const CHROME_CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].filter(Boolean);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css' };

/** 저장소 루트 + 스튜디오 자산(/__studio/) + 돌리 첫 프레임(/__head/)만 내주는 로컬 서버. */
function serveIntro({ studioFiles, headDir }) {
  const send = (res, file) => {
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  };
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.startsWith('/__studio/')) return send(res, studioFiles[path.basename(p)]);
      if (p.startsWith('/__head/') && headDir) return send(res, path.join(headDir, path.basename(p)));
      const file = path.join(REPO_ROOT, p);
      if (!file.startsWith(REPO_ROOT)) { res.writeHead(403); return res.end(); }
      return send(res, file);
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

/** 사운드 아이덴트 WAV를 만든다(build_intro_audio.py, 결정적). */
export function buildIntroIdent({ outWav, ffmpeg = ffmpegBin(), python = process.env.PYTHON || 'python' }) {
  fs.mkdirSync(path.dirname(path.resolve(outWav)), { recursive: true });
  const r = spawnSync(python, ['-X', 'utf8', path.join(STUDIO_HERE, 'build_intro_audio.py'), '--out', outWav, '--ffmpeg', ffmpeg], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`인트로 아이덴트 생성 실패: ${(r.stderr || r.stdout || r.error?.message || '').trim().slice(-1500)}`);
  return { outWav, log: r.stdout.trim() };
}

/**
 * 회차 브랜드 인트로를 굽는다.
 * narration: 'auto'(키가 있으면 나레이션, 없으면 아이덴트만) | true(없으면 오류) | false(아이덴트만).
 * narrationText를 주면 그 문구를, narrationWav를 주면 그 음성을 쓴다(길이는 인트로에 맞춘다).
 * @param {{ title: string, subtitle?: string, chapterLabel?: string, outMp4: string, audioOutWav?: string|null,
 *           studioAssets?: ReturnType<typeof resolveStudioAssets>, ffmpeg?: string, stills?: Array<[number,string]>|null,
 *           narration?: 'auto'|boolean, narrationText?: string|null, narrationWav?: string|null, kicker?: string, tagMain?: string, tagSub?: string,
 *           synthesizeImpl?: typeof synthesizeIntroNarration, hasKeyImpl?: () => boolean }} o
 */
export async function renderBrandIntro({ title, subtitle = '', chapterLabel = '오늘의 브리핑', outMp4, audioOutWav = null, studioAssets = null, ffmpeg = ffmpegBin(), stills = null,
  narration = 'auto', narrationText = null, narrationWav = null, kicker = DEFAULT_KICKER, tagMain = DEFAULT_TAG_MAIN, tagSub = DEFAULT_TAG_SUB,
  synthesizeImpl = synthesizeIntroNarration, hasKeyImpl = () => !!readElevenLabsKey() }) {
  if (!title) throw new Error('인트로 제목(title)이 필요합니다.');
  if (!NARRATION_VALUES.includes(narration)) throw new Error(`narration은 'auto' · true · false 중 하나입니다: ${narration}`);
  if (!outMp4 && !stills) throw new Error('outMp4가 필요합니다.');
  const assets = studioAssets || resolveStudioAssets();
  if (!assets.files.studioWideDark) throw new Error(`studio_wide_dark.jpg를 찾지 못했습니다(찾은 폴더: ${assets.dirs.join(' → ')}).`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-intro-'));
  try {
    // 1) 돌리 첫 14프레임
    let headDir = null; let headSource = 'studio_wide_dark';
    if (assets.files.dolly) {
      headDir = path.join(tmp, 'head'); fs.mkdirSync(headDir);
      runFfmpeg([...inputArgs(assets.files.dolly), '-frames:v', String(INTRO_HEAD_FRAMES), '-start_number', '0', path.join(headDir, '%02d.png')], { bin: ffmpeg });
      const n = fs.readdirSync(headDir).filter((f) => f.endsWith('.png')).length;
      if (n !== INTRO_HEAD_FRAMES) throw new Error(`돌리 첫 프레임이 ${n}장뿐입니다(필요 ${INTRO_HEAD_FRAMES}).`);
      headSource = 'dolly';
    }
    const params = {
      logoUrl: studioLogoUrl(),
      title, subtitle, chapterLabel, kicker, tagMain, tagSub,
      sceneChangeSec: INTRO_SCENE_CHANGE_SEC,
      wideUrl: '/__studio/studio_wide_dark.jpg',
      headUrls: headDir ? [...Array(INTRO_HEAD_FRAMES).keys()].map((k) => `/__head/${String(k).padStart(2, '0')}.png`) : [],
    };
    // 2) 인트로 소리: 아이덴트 → (나레이션을 얹어) 정확히 7.200초
    const identWav = audioOutWav || path.join(tmp, 'intro_ident.wav');
    let ident = null; let narrationInfo = { enabled: false, reason: stills ? 'stills' : 'off' };
    if (!stills) {
      const rawIdentWav = path.join(tmp, 'intro_ident_raw.wav');
      ident = buildIntroIdent({ outWav: rawIdentWav, ffmpeg });
      let vo = null;
      if (narration !== false) {
        const voWav = path.join(tmp, 'intro_vo.wav');
        if (narrationWav) {
          if (!fs.existsSync(narrationWav)) throw new Error(`나레이션 음성 파일이 없습니다: ${narrationWav}`);
          const fit = fitNarrationWav({ rawWav: narrationWav, outWav: voWav, ffmpeg });
          vo = { ...fit, text: null, source: 'file', cached: false, characterCost: 0 };
        } else if (hasKeyImpl()) {
          const text = buildIntroNarrationText({ title, subtitle, narrationText });
          try {
            const r = await synthesizeImpl({ text, outWav: voWav, ffmpeg });
            vo = { ...r, source: 'elevenlabs' };
          } catch (error) {
            if (narration === true) throw error;
            narrationInfo = { enabled: false, reason: 'synth_failed', error: String(error.message || error).slice(0, 300) };
            process.stderr.write(`인트로 나레이션을 만들지 못해 아이덴트만 씁니다: ${narrationInfo.error}\n`);
          }
        } else if (narration === true) {
          throw new Error('인트로 나레이션에 일레븐랩스 API 키가 필요합니다(ELEVENLABS_API_KEY 또는 ~/SYNK_보안/elevenlabs.txt). 끄려면 --no-narration.');
        } else narrationInfo = { enabled: false, reason: 'no_api_key' };
      }
      if (vo) {
        checkIntroTiming({ enabled: true, startSec: vo.startSec, durationSec: vo.durationSec }, INTRO_SCENE_CHANGE_SEC);
        const mixed = mixIntroAudio({ identWav: rawIdentWav, narrationWav: vo.outWav, outWav: identWav, startSec: vo.startSec, ffmpeg });
        narrationInfo = { enabled: true, source: vo.source, text: vo.text, voiceId: vo.voiceId ?? null, modelId: vo.modelId ?? null, durationSec: vo.durationSec, startSec: mixed.startSec,
          tempoApplied: vo.tempoApplied ?? 1, cached: !!vo.cached, characterCost: vo.characterCost ?? null };
      } else {
        fs.mkdirSync(path.dirname(path.resolve(identWav)), { recursive: true });
        fs.copyFileSync(rawIdentWav, identWav);
      }
    }

    // 3) 브라우저에서 프레임을 그려 ffmpeg로 바로 넘긴다
    const { chromium } = await import('playwright');
    const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
    const server = await serveIntro({ studioFiles: { 'studio_wide_dark.jpg': assets.files.studioWideDark }, headDir });
    const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true, args: ['--force-color-profile=srgb', '--disable-lcd-text'] });
    const logs = [];
    let info;
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      page.on('pageerror', (e) => logs.push('ERR ' + e.message)); page.on('console', (m) => logs.push(m.text()));
      await page.addInitScript((p) => { window.__INTRO_PARAMS = p; }, params);
      const rel = path.relative(REPO_ROOT, path.join(STUDIO_HERE, 'intro.html')).split(path.sep).map(encodeURIComponent).join('/');
      await page.goto(`http://127.0.0.1:${server.address().port}/${rel}`);
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 }).catch((e) => { throw new Error(`인트로 페이지 준비 실패: ${e.message}\n${logs.join('\n')}`); });
      info = await page.evaluate(() => ({ lock: window.__lock, seg2: window.__seg2, strip: window.__strip }));
      if (stills) {
        for (const [f, out] of stills) { await page.evaluate((x) => window.renderFrame(x), f); await page.screenshot({ path: out }); }
      } else {
        fs.mkdirSync(path.dirname(path.resolve(outMp4)), { recursive: true });
        // 표준입력은 FFmpeg 9에서 '-'가 fd 프로토콜로 열리므로 pipe:0을 직접 쓴다(화이트리스트 file,pipe 그대로).
        // assertWhitelisted는 프로토콜 꼴 입력을 모두 막으므로 pipe:0을 뺀 나머지(아이덴트 WAV)만 검사한다.
        assertWhitelisted([...inputArgs(identWav), 'x.mp4']);
        const args = ['-hide_banner', '-loglevel', 'error', '-y',
          '-f', 'image2pipe', '-framerate', String(INTRO_FPS), '-c:v', 'png', '-protocol_whitelist', 'file,pipe', '-i', 'pipe:0',
          ...inputArgs(identWav),
          '-map', '0:v', '-map', '1:a', '-frames:v', String(INTRO_FRAMES),
          '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', String(INTRO_FPS),
          '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
          '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-t', '7.2', '-movflags', '+faststart', outMp4];
        const ff = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
        let err = ''; ff.stderr.on('data', (d) => { err += d; });
        const done = new Promise((res, rej) => { ff.on('error', rej); ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`FFmpeg 오류(${c}): ${err.slice(-1500)}`)))); });
        for (let f = 0; f < INTRO_FRAMES; f += 1) {
          await page.evaluate((x) => window.renderFrame(x), f);
          const buf = await page.screenshot({ type: 'png' });
          if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
        }
        ff.stdin.end(); await done;
      }
    } finally { await browser.close(); server.close(); }
    const errs = logs.filter((l) => /^ERR|rror/.test(l));
    if (errs.length) throw new Error(`인트로 페이지 오류: ${errs.join('\n')}`);
    return { outMp4: stills ? null : outMp4, audioOutWav: audioOutWav || null, identLog: ident?.log || null, narration: narrationInfo, frames: INTRO_FRAMES, fps: INTRO_FPS, durationSec: INTRO_FRAMES / INTRO_FPS, headSource, layout: info };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2); const v = (k, d = null) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (a.includes('--help') || !v('--title')) {
    console.log('node tools/라디오제작/스튜디오/render_intro.mjs --title <제목> [--subtitle <부제>] [--chapter <라벨>] --out <intro.mp4> [--audio-out <ident.wav>] [--stills f:out.png,...] [--studio-dir <dir>]\n'
      + '  [--narration <문구> | --no-narration | --narration-required] [--narration-wav <경로>] [--kicker <문구>] [--tag-main <문구>] [--tag-sub <문구>]');
    process.exit(a.includes('--help') ? 0 : 1);
  }
  const stills = v('--stills') ? v('--stills').split(',').map((s) => { const [f, o] = s.split(':'); return [Number(f), o]; }) : null;
  const studioAssets = resolveStudioAssets({ dir: v('--studio-dir') });
  if (a.includes('--no-narration') && (a.includes('--narration-required') || v('--narration') || v('--narration-wav'))) { console.error('--no-narration은 다른 나레이션 옵션과 함께 쓸 수 없습니다.'); process.exit(1); }
  const narration = a.includes('--no-narration') ? false : a.includes('--narration-required') ? true : 'auto';
  const r = await renderBrandIntro({ title: v('--title'), subtitle: v('--subtitle', ''), chapterLabel: v('--chapter', '오늘의 브리핑'), outMp4: v('--out'), audioOutWav: v('--audio-out'), studioAssets, stills,
    narration, narrationText: v('--narration'), narrationWav: v('--narration-wav'), kicker: v('--kicker', DEFAULT_KICKER), tagMain: v('--tag-main', DEFAULT_TAG_MAIN), tagSub: v('--tag-sub', DEFAULT_TAG_SUB) });
  console.log(JSON.stringify(r, null, 1));
}
