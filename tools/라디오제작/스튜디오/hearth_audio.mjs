#!/usr/bin/env node
// 장작불 마스터: 임의 길이(10초 ~ 60분 넘게)의 방송 목소리 아래에 장작 타는 소리를 끊김 없이 깔고,
// 인트로 아이덴트가 있으면 0~7.2초 아이덴트 + 4.2~6.75초 장작불 페이드인 + 6.75초부터 목소리를 합친다.
//   node tools/라디오제작/스튜디오/hearth_audio.mjs --voice <방송.wav> --out <master.wav> [--ident <ident.wav>] [--offset 6.75] [--fireplace <flac>]
// 결과: 48kHz 스테레오 16-bit PCM WAV, 길이는 정확히 voiceDuration(+ introOffsetSec, 아이덴트가 있을 때) 샘플.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFfmpeg, runFfprobe, ffmpegBin, ffprobeBin, inputArgs } from '../lib/공용.mjs';
import { resolveStudioAssets, REPO_ROOT } from './경로.mjs';

export const SR = 48000;
export const FIRE_EQ = 'highpass=f=100,lowpass=f=4800,equalizer=f=2200:t=q:w=1.2:g=-4';   // 보컬 포켓
export const FIRE_LEVEL_DB = -17;
export const FIRE_IN_START = 4.2;          // 아이덴트 위로 장작불이 스며드는 시점
export const LOOP_XFADE_SEC = 2.0;
export const INTRO_FIRE_SEEK_SEC = 5.25;   // 승인본 정렬: 인트로 6.75초 = 원본 12.00초

function probeAudio(file, ffprobe) {
  const r = runFfprobe(['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate,channels,duration_ts,duration:format=duration', '-of', 'json', ...inputArgs(file)], { bin: ffprobe });
  if (r.status !== 0) throw new Error(`ffprobe 실패(${file}): ${String(r.stderr || '').trim()}`);
  const j = JSON.parse(r.stdout); const s = j.streams?.[0];
  if (!s) throw new Error(`오디오 스트림이 없습니다: ${file}`);
  const sr = Number(s.sample_rate);
  const sec = s.duration_ts && sr ? Number(s.duration_ts) / sr : Number(s.duration || j.format?.duration);
  if (!(sec > 0)) throw new Error(`길이를 읽지 못했습니다: ${file}`);
  return { sampleRate: sr, channels: Number(s.channels), durationSec: sec, samples48k: Math.round(sec * SR) };
}

/**
 * 이음매 없는 장작불 고리를 만든다(캐시). 끝 2초를 처음 2초에 등전력 크로스페이드해서, 고리를 몇 번 돌아도 딸깍 소리가 없다.
 * 원본이 저장소 안이면 고리는 저장소 밖(스튜디오 쓰기 폴더)에 둔다.
 */
export function ensureFireLoop({ fireplacePath, outPath = null, ffmpeg = ffmpegBin(), ffprobe = ffprobeBin(), xfadeSec = LOOP_XFADE_SEC }) {
  if (!fireplacePath || !fs.existsSync(fireplacePath)) throw new Error(`장작불 소리 파일이 없습니다: ${fireplacePath}`);
  let target = outPath;
  if (!target) {
    const dir = path.dirname(path.resolve(fireplacePath));
    const safeDir = dir.toLowerCase().startsWith(REPO_ROOT.toLowerCase()) ? resolveStudioAssets().writableDir : dir;
    target = path.join(safeDir, 'fireplace_loop.flac');
  }
  if (fs.existsSync(target) && fs.statSync(target).mtimeMs >= fs.statSync(fireplacePath).mtimeMs) return target;
  const { durationSec } = probeAudio(fireplacePath, ffprobe);
  if (durationSec < xfadeSec * 4) throw new Error(`장작불 원본이 너무 짧습니다(${durationSec.toFixed(2)}초).`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp.flac`;
  // [x(C..L)] 뒤 C초와 [x(0..C)]를 크로스페이드 → x(C..L-C) + xfade(x(L-C..L), x(0..C)). 고리 끝이 x(C)로 자연스럽게 이어진다.
  runFfmpeg([...inputArgs(fireplacePath), '-filter_complex',
    `[0:a]aresample=${SR},aformat=sample_fmts=fltp:channel_layouts=stereo,asplit=2[a][b];` +
    `[a]atrim=start=${xfadeSec},asetpts=PTS-STARTPTS[body];[b]atrim=end=${xfadeSec},asetpts=PTS-STARTPTS[head];` +
    `[body][head]acrossfade=d=${xfadeSec}:c1=qsin:c2=qsin[m]`,
  '-map', '[m]', '-ar', String(SR), '-ac', '2', '-c:a', 'flac', '-sample_fmt', 's16', tmp], { bin: ffmpeg });
  fs.renameSync(tmp, target);
  return target;
}

/**
 * @param {{ voiceWav: string, introIdentWav?: string|null, fireplacePath?: string|null, introOffsetSec?: number, outWav: string,
 *           ffmpeg?: string, ffprobe?: string, seamlessLoop?: boolean, voiceLufs?: number, fadeInSec?: number, fadeOutSec?: number }} o
 *   fadeInSec: 목소리 앞머리 페이드인(쇼츠처럼 문장 중간에서 자른 구간의 딸깍 방지). 0이면 넣지 않는다.
 *   fadeOutSec: 최종 마스터 끝 페이드아웃. 0이면 넣지 않는다. 둘 다 길이(샘플 수)는 바꾸지 않는다.
 */
export function mixHearthMaster({ voiceWav, introIdentWav = null, fireplacePath = null, introOffsetSec = 6.75, outWav, ffmpeg = ffmpegBin(), ffprobe = ffprobeBin(), seamlessLoop = true, voiceLufs = -16, fadeInSec = 0, fadeOutSec = 0 }) {
  if (!voiceWav || !fs.existsSync(voiceWav)) throw new Error(`목소리 WAV가 없습니다: ${voiceWav}`);
  if (introIdentWav && !fs.existsSync(introIdentWav)) throw new Error(`인트로 아이덴트가 없습니다: ${introIdentWav}`);
  if (!outWav) throw new Error('outWav가 필요합니다.');
  const fire = fireplacePath || resolveStudioAssets().files.fireplace;
  if (!fire) throw new Error('fireplace_pd.flac을 찾지 못했습니다(SYNK_RADIO_STUDIO_DIR 또는 D:/SYNK_tools/synkbrief-studio).');
  const fireLoop = seamlessLoop ? ensureFireLoop({ fireplacePath: fire, ffmpeg, ffprobe }) : fire;

  const voice = probeAudio(voiceWav, ffprobe);
  const offSec = introIdentWav ? introOffsetSec : 0;
  const offSamples = Math.round(offSec * SR);
  const total = voice.samples48k + offSamples;
  const fireSeek = introIdentWav ? INTRO_FIRE_SEEK_SEC : 0;
  const fireFade = introIdentWav
    ? `afade=t=in:st=${FIRE_IN_START}:d=${(introOffsetSec - FIRE_IN_START).toFixed(3)}:curve=qsin`
    : 'afade=t=in:st=0:d=1.5:curve=qsin';
  const st = `aresample=${SR},aformat=sample_fmts=fltp:sample_rates=${SR}:channel_layouts=stereo`;
  const fadeIn = Number(fadeInSec) > 0 ? `,afade=t=in:st=0:d=${Number(fadeInSec)}:curve=qsin` : '';   // loudnorm 뒤에 걸어야 앞머리가 다시 부풀지 않는다
  const fadeOut = Number(fadeOutSec) > 0
    ? `,afade=t=out:st=${Math.max(0, total / SR - Number(fadeOutSec)).toFixed(3)}:d=${Number(fadeOutSec)}:curve=qsin`
    : '';

  const args = [...inputArgs(voiceWav), ...inputArgs(fireLoop, ['-stream_loop', '-1', ...(fireSeek ? ['-ss', String(fireSeek)] : [])])];
  if (introIdentWav) args.push(...inputArgs(introIdentWav));
  const fc = [
    `[0:a]${st},loudnorm=I=${voiceLufs}:TP=-1.5:LRA=9,${st}${fadeIn}${offSamples ? `,adelay=delays=${offSamples}S:all=1` : ''},apad=whole_len=${total},atrim=end_sample=${total}[vo]`,
    `[1:a]asetpts=N/SR/TB,${st},${FIRE_EQ},volume=${FIRE_LEVEL_DB}dB,${fireFade},atrim=end_sample=${total}[fi]`,
  ];
  let mixIn = '[vo][fi]'; let n = 2;
  if (introIdentWav) { fc.push(`[2:a]${st},apad=whole_len=${total},atrim=end_sample=${total}[id]`); mixIn = '[id][fi][vo]'; n = 3; }
  fc.push(`${mixIn}amix=inputs=${n}:normalize=0:duration=longest,alimiter=limit=0.95:level=disabled:latency=1,atrim=end_sample=${total}${fadeOut},aformat=sample_fmts=s16:sample_rates=${SR}:channel_layouts=stereo[m]`);
  fs.mkdirSync(path.dirname(path.resolve(outWav)), { recursive: true });
  const tmp = `${outWav}.tmp.wav`;
  runFfmpeg([...args, '-filter_complex', fc.join(';'), '-map', '[m]', '-ar', String(SR), '-ac', '2', '-c:a', 'pcm_s16le',
    '-t', ((total + SR) / SR).toFixed(3), '-f', 'wav', tmp], { bin: ffmpeg, timeoutMs: 3 * 60 * 60 * 1000 });
  fs.renameSync(tmp, outWav);
  const out = probeAudio(outWav, ffprobe);
  if (out.samples48k !== total) throw new Error(`길이가 맞지 않습니다: ${out.samples48k} ≠ ${total} 샘플`);
  return { outWav, samples: total, durationSec: total / SR, voiceDurationSec: voice.durationSec, introOffsetSec: offSec, fireLoop };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2); const v = (k, d = null) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (!v('--voice') || !v('--out')) {
    console.log('node tools/라디오제작/스튜디오/hearth_audio.mjs --voice <방송.wav> --out <master.wav> [--ident <ident.wav>] [--offset 6.75] [--fireplace <flac>]');
    process.exit(1);
  }
  const r = mixHearthMaster({ voiceWav: v('--voice'), introIdentWav: v('--ident'), fireplacePath: v('--fireplace'), introOffsetSec: Number(v('--offset', '6.75')), outWav: v('--out') });
  console.log(JSON.stringify(r, null, 1));
}
