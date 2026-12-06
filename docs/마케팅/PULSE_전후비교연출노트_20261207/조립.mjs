#!/usr/bin/env node
// 전후 비교 연출 노트 — 9:16 세로 20초 시안 조립기.
// 소재 은행(소재은행.json)의 항목 ID와 편 폴더의 조립.json(구간별 요약 자막, 다음 행동 하나)을 받아
// 로컬 ffmpeg로 「다듬기 전」(위) vs 「완성본」(아래) 나눔 화면, 또는 좌우 와이프 비교 MP4를 만든다.
//
//   node docs/마케팅/PULSE_전후비교연출노트_20261207/조립.mjs --점검            모든 편 점검(파일 · 규칙 · ffmpeg 필터 그래프)
//   node docs/마케팅/PULSE_전후비교연출노트_20261207/조립.mjs --편 <편 폴더>     한 편 렌더(.tmp/before-after-build/<편>.mp4)
//   선택: --설정 <조립.json>(편 폴더 밖 설정 점검) · --항목 <ID>(설정의 항목 대신) · --은행 <json> · --출력 <mp4>
//
// 결과 MP4는 git 밖(.tmp)에 둔다. 무음 트랙을 넣은 화면 시안이며 내레이션과 배경음은 최종 편집에서 얹는다.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const BANK_DEFAULT = path.join(HERE, '소재은행.json');
const FONT_BOLD = 'desktop/installer/fonts/SUIT-ExtraBold.otf';
const FONT_MED = 'desktop/installer/fonts/SUIT-Medium.otf';
const BUILD_DIR = '.tmp/before-after-build';
const W = 1080;
const H = 1920;
const FPS = 30;
const LENGTH = 20;

export const 행동주소 = Object.freeze({ 홀수: 'synk.im/studio/fit/', 짝수: 'synk.im/ai/manual/' });
// 공개 영상 · 캡션에 쓰지 않는 제작 도구 · 모델 이름(대소문자 무시). 「AI」라는 낱말 자체는 막지 않는다.
export const 금지도구 = Object.freeze([
  'midjourney', 'stable diffusion', 'flux', 'veo', 'sora', 'kling', 'seedance', 'dreamina', 'higgsfield', 'imagen',
  'dall-e', 'dalle', 'chatgpt', 'gpt', 'gemini', 'claude', 'nano banana', 'firefly', 'runway gen', 'runwayml', 'pika', 'hailuo', 'typecast', 'remotion', 'ffmpeg', 'google flow',
  '미드저니', '스테이블 디퓨전', '시댄스', '드리미나', '제미나이', '챗GPT', '챗지피티', '클로드', '나노바나나', '나노 바나나', '클링', '타입캐스트', '하이퍼클로바', '구글 플로우', '구글플로우',
]);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k === '점검') { out.점검 = true; continue; }
    out[k] = argv[i + 1];
    i++;
  }
  return out;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
}

export function listEpisodes(dir = HERE) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^ep\d+_/.test(d.name) && fs.existsSync(path.join(dir, d.name, '조립.json')))
    .map((d) => d.name)
    .sort();
}

function epNumber(name) {
  const m = /^ep(\d+)/.exec(name || '');
  return m ? Number(m[1]) : null;
}

function hasTool(text) {
  const low = String(text).toLowerCase();
  return 금지도구.filter((w) => {
    const t = w.toLowerCase();
    if (/^[a-z]/.test(t)) return new RegExp(`(^|[^a-z])${t.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}([^a-z]|$)`).test(low);
    return low.includes(t);
  });
}

// 설정 · 소재 · 규칙 검사. 문제 목록(빈 배열이면 통과)과 렌더에 쓸 값을 돌려준다.
export function checkConfig({ 편, cfg, bank, root = ROOT, 대본 = null }) {
  const 문제 = [];
  const item = bank.항목.find((x) => x.id === cfg.항목);
  if (!item) 문제.push(`소재 은행에 없는 항목: ${cfg.항목}`);
  if (item) {
    for (const k of ['이전', '이후']) {
      const abs = path.resolve(root, item[k]);
      if (!fs.existsSync(abs)) 문제.push(`${k} 파일이 없음: ${item[k]}`);
    }
    if (item.출처 !== '자체작' && !String(item.공개동의 || '').trim()) 문제.push(`의뢰작인데 공개 동의 근거가 없음: ${item.id}`);
  }
  const 길이 = Number(cfg.길이);
  if (길이 !== LENGTH) 문제.push(`길이는 ${LENGTH}초: ${cfg.길이}`);
  if (!['위아래', '좌우'].includes(cfg.짜임)) 문제.push(`짜임은 위아래|좌우: ${cfg.짜임}`);
  const 구간 = Array.isArray(cfg.구간) ? cfg.구간 : [];
  if (!구간.length) 문제.push('구간이 없음');
  let t = 0;
  for (const [i, s] of 구간.entries()) {
    if (Number(s.부터) !== t) 문제.push(`구간 ${i + 1}이 ${t}초에서 이어지지 않음(${s.부터})`);
    if (!(Number(s.까지) > Number(s.부터))) 문제.push(`구간 ${i + 1}의 끝이 시작보다 앞섬`);
    t = Number(s.까지);
    if (!['훅', '비교', '완성', '행동'].includes(s.장면)) 문제.push(`구간 ${i + 1} 장면 이름: ${s.장면}`);
    const lines = Array.isArray(s.자막) ? s.자막 : [];
    if (lines.length < 1 || lines.length > 2 || lines.some((l) => !String(l).trim())) 문제.push(`구간 ${i + 1} 자막은 1~2줄`);
    if (lines.some((l) => [...String(l)].length > 24)) 문제.push(`구간 ${i + 1} 자막 한 줄이 24자를 넘음`);
  }
  if (구간.length && t !== 길이) 문제.push(`구간 끝(${t}초)이 길이(${길이}초)와 다름`);
  const 기대 = [['훅', 0, 3], ['완성', 12, 17], ['행동', 17, 20]];
  for (const [이름, a, b] of 기대) {
    const s = 구간.find((x) => x.장면 === 이름);
    if (!s || Number(s.부터) !== a || Number(s.까지) !== b) 문제.push(`${이름} 구간은 ${a}~${b}초`);
  }
  const 비교 = 구간.filter((x) => x.장면 === '비교');
  if (!비교.length || Number(비교[0].부터) !== 3 || Number(비교[비교.length - 1].까지) !== 12) 문제.push('비교 구간은 3~12초');

  // 다음 행동은 하나: 행동 구간 한 개, 편 번호에 맞는 주소 한 곳.
  const 행동구간 = 구간.filter((x) => x.장면 === '행동');
  if (행동구간.length !== 1) 문제.push(`행동 구간은 하나: ${행동구간.length}개`);
  const n = epNumber(편);
  const 주소 = cfg.행동 && cfg.행동.주소;
  if (n === null) 문제.push(`편 폴더 이름이 epNN_로 시작하지 않음: ${편}`);
  else {
    const 기대주소 = n % 2 ? 행동주소.홀수 : 행동주소.짝수;
    const 다른주소 = n % 2 ? 행동주소.짝수 : 행동주소.홀수;
    if (주소 !== 기대주소) 문제.push(`${n % 2 ? '홀수' : '짝수'} 편의 행동 주소는 ${기대주소}: ${주소}`);
    const 전체자막 = 구간.flatMap((x) => x.자막 || []).join('\n');
    if (전체자막.includes(다른주소)) 문제.push(`다른 행동 주소가 자막에 있음: ${다른주소}`);
    if (대본 !== null) {
      if (!대본.includes(기대주소)) 문제.push(`기획과대본.md에 행동 주소가 없음: ${기대주소}`);
      if (대본.includes(다른주소)) 문제.push(`기획과대본.md에 다른 행동 주소가 있음: ${다른주소}`);
    }
  }
  if (행동구간.length === 1) {
    const 행동자막 = (Array.isArray(행동구간[0].자막) ? 행동구간[0].자막 : []).join('\n');
    if (!cfg.행동 || !행동자막.includes(cfg.행동.문구)) 문제.push('행동 문구가 행동 구간 자막에 없음');
    if (주소 && !행동자막.includes(주소)) 문제.push('행동 주소가 행동 구간 자막에 없음');
    for (const s of 구간.filter((x) => x.장면 !== '행동')) {
      if (주소 && (s.자막 || []).join('\n').includes(주소)) 문제.push(`행동 주소가 ${s.부터}초 구간에도 있음`);
    }
  }
  const 쓸글 = [구간.flatMap((x) => x.자막 || []).join('\n'), 대본 || ''].join('\n');
  const 도구 = hasTool(쓸글);
  if (도구.length) 문제.push(`제작 도구 · 모델 이름이 있음: ${도구.join(', ')}`);
  for (const f of [FONT_BOLD, FONT_MED]) if (!fs.existsSync(path.join(root, f))) 문제.push(`글꼴이 없음: ${f}`);
  return { 문제, item };
}

function fontSize(line, base) {
  const n = [...line].length || 1;
  return Math.max(36, Math.min(base, Math.floor(1000 / (n * 0.98))));
}

const between = (a, b) => (Number(b) >= LENGTH ? `gte(t\\,${a})*lte(t\\,${b})` : `gte(t\\,${a})*lt(t\\,${b})`);

// 렌더 필터 그래프. 자막은 textfile로 넘겨 따옴표 · 쌍점 이스케이프를 피한다(경로는 ROOT 기준 상대 · ASCII).
export function buildGraph({ cfg, textDir, fps = FPS }) {
  const parts = [];
  const texts = [];
  parts.push(`color=c=0x0B0B0D:s=${W}x${H}:r=${fps}:d=${LENGTH}[bg]`);
  parts.push('[0:v]format=rgba,split=2[b0][b1]');
  parts.push('[1:v]format=rgba,split=2[a0][a1]');
  parts.push('[b0]scale=1080:1300:force_original_aspect_ratio=decrease,setsar=1[bfull]');
  parts.push('[a0]scale=1080:1300:force_original_aspect_ratio=decrease,setsar=1[afull]');
  const 비교끝 = 12;
  let cur = 'bg';
  const step = (expr) => { const next = `v${parts.length}`; parts.push(`[${cur}]${expr}[${next}]`); cur = next; };
  const stepIn = (inputs, expr) => { const next = `v${parts.length}`; parts.push(`[${cur}]${inputs}${expr}[${next}]`); cur = next; };

  stepIn('[bfull]', `overlay=x=(W-w)/2:y=420+(1300-h)/2:enable='${between(0, 3)}'`);
  if (cfg.짜임 === '좌우') {
    // 좌우 와이프: 같은 크기의 전후 그림을 하나로 섞고, 나눔 선이 좌우로 오간다(왼쪽 = 다듬기 전).
    parts.push('[b1]scale=1080:1300:force_original_aspect_ratio=decrease,pad=1080:1300:(ow-iw)/2:(oh-ih)/2:color=0x0B0B0D,setsar=1,format=yuva444p[bw]');
    parts.push('[a1]scale=1080:1300:force_original_aspect_ratio=decrease,pad=1080:1300:(ow-iw)/2:(oh-ih)/2:color=0x0B0B0D,setsar=1,format=yuva444p[aw]');
    parts.push(`[bw][aw]blend=all_expr='if(lt(X\\,W*(0.5+0.35*sin((T-3)*2*PI/4.5)))\\,A\\,B)'[wipe]`);
    stepIn('[wipe]', `overlay=x=0:y=300:enable='${between(3, 비교끝)}'`);
    step(`drawbox=x=40:y=320:w=250:h=70:color=0x111111@0.85:t=fill:enable='${between(3, 비교끝)}'`);
    step(`drawbox=x=${W - 290}:y=320:w=250:h=70:color=0xFFD84D@0.95:t=fill:enable='${between(3, 비교끝)}'`);
    step(`drawtext=fontfile=${FONT_BOLD}:text='다듬기 전':fontsize=40:fontcolor=white:x=62:y=333:enable='${between(3, 비교끝)}'`);
    step(`drawtext=fontfile=${FONT_BOLD}:text='완성본':fontsize=40:fontcolor=0x111111:x=${W - 290}+(250-text_w)/2:y=333:enable='${between(3, 비교끝)}'`);
  } else {
    parts.push('[b1]scale=1040:720:force_original_aspect_ratio=decrease,setsar=1[bhalf]');
    parts.push('[a1]scale=1040:720:force_original_aspect_ratio=decrease,setsar=1[ahalf]');
    stepIn('[bhalf]', `overlay=x=(W-w)/2:y=150+(720-h)/2:enable='${between(3, 비교끝)}'`);
    stepIn('[ahalf]', `overlay=x=(W-w)/2:y=900+(720-h)/2:enable='${between(3, 비교끝)}'`);
    step(`drawbox=x=40:y=165:w=250:h=70:color=0x111111@0.85:t=fill:enable='${between(3, 비교끝)}'`);
    step(`drawbox=x=40:y=915:w=250:h=70:color=0xFFD84D@0.95:t=fill:enable='${between(3, 비교끝)}'`);
    step(`drawtext=fontfile=${FONT_BOLD}:text='다듬기 전':fontsize=40:fontcolor=white:x=62:y=178:enable='${between(3, 비교끝)}'`);
    step(`drawtext=fontfile=${FONT_BOLD}:text='완성본':fontsize=40:fontcolor=0x111111:x=40+(250-text_w)/2:y=928:enable='${between(3, 비교끝)}'`);
  }
  stepIn('[afull]', `overlay=x=(W-w)/2:y=200+(1300-h)/2:enable='gte(t\\,${비교끝})'`);
  step(`drawbox=x=0:y=0:w=iw:h=ih:color=black@0.62:t=fill:enable='${between(17, LENGTH)}'`);

  // 구간별 자막
  for (const [i, s] of cfg.구간.entries()) {
    const lines = s.자막.map(String);
    const pos = {
      훅: { y: [170, 270], base: 76, color: 'white' },
      비교: cfg.짜임 === '좌우' ? { y: [1660, 1750], base: 62, color: 'white' } : { y: [1665, 1755], base: 62, color: 'white' },
      완성: { y: [1580, 1680], base: 66, color: 'white' },
      행동: { y: [820, 930], base: 64, color: 'white' },
    }[s.장면];
    lines.forEach((line, j) => {
      const file = `${textDir}/t${i}_${j}.txt`;
      texts.push({ file, text: line });
      const isUrl = /synk\.im\//.test(line);
      const font = isUrl ? FONT_MED : FONT_BOLD;
      const color = s.장면 === '행동' && isUrl ? '0xFFD84D' : pos.color;
      const size = fontSize(line, isUrl ? Math.round(pos.base * 0.85) : pos.base);
      step(`drawtext=fontfile=${font}:textfile=${file}:expansion=none:fontsize=${size}:fontcolor=${color}:shadowcolor=black@0.7:shadowx=0:shadowy=4:x=(w-text_w)/2:y=${pos.y[j]}:enable='${between(s.부터, s.까지)}'`);
    });
  }
  step('format=yuv420p');
  const graph = parts.join(';').replace(new RegExp(`\\[${cur}\\]$`), '[out]');
  return { graph, texts };
}

function ffmpegOk() {
  const r = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  return r.status === 0;
}

function writeTexts(texts, root) {
  for (const t of texts) {
    const abs = path.join(root, t.file);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, t.text, 'utf8');
  }
}

function ffmpegArgs({ item, graph, root, out, probeOnly, fps = FPS }) {
  const args = ['-hide_banner', '-v', 'error', '-y',
    '-loop', '1', '-framerate', String(fps), '-t', String(LENGTH), '-i', path.resolve(root, item.이전),
    '-loop', '1', '-framerate', String(fps), '-t', String(LENGTH), '-i', path.resolve(root, item.이후),
    '-f', 'lavfi', '-t', String(LENGTH), '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', graph, '-map', '[out]', '-map', '2:a'];
  if (probeOnly) {
    // 필터 그래프 검증: 구간마다 한 장씩 실제로 그려 본다(enable 식 · 글꼴 · 자막 파일까지).
    return [...args, '-frames:v', '1', '-f', 'null', '-'];
  }
  return [...args, '-t', String(LENGTH), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out];
}

function probeGraph({ item, cfg, textDir, root }) {
  // 시작(0초)과 각 구간 가운데를 한 장씩 그려 enable 구간이 모두 실제로 동작하는지 본다.
  // 렌더와 같은 그래프를 초당 2장으로만 돌려 점검 시간을 줄인다(구간 경계는 모두 0.5초 단위).
  const PROBE_FPS = 2;
  const { graph } = buildGraph({ cfg, textDir, fps: PROBE_FPS });
  const marks = [0, ...cfg.구간.map((s) => (Number(s.부터) + Number(s.까지)) / 2)];
  for (const m of marks) {
    const args = ffmpegArgs({ item, graph, root, probeOnly: true, fps: PROBE_FPS });
    const at = args.indexOf('-frames:v');
    args.splice(at, 0, '-ss', String(m));
    const r = spawnSync('ffmpeg', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) return `ffmpeg 필터 그래프 실패(${m}초): ${(r.stderr || '').trim().split('\n').slice(-3).join(' / ')}`;
  }
  return null;
}

export function run(argv, io = { out: (s) => console.log(s), err: (s) => console.error(s) }) {
  const args = parseArgs(argv);
  const bank = readJson(path.resolve(args.은행 || BANK_DEFAULT));
  let targets;
  if (args.설정) {
    const file = path.resolve(args.설정);
    targets = [{ 편: path.basename(path.dirname(file)), cfgFile: file }];
  } else if (args.편) {
    targets = [{ 편: args.편, cfgFile: path.join(HERE, args.편, '조립.json') }];
  } else if (args.점검) {
    targets = listEpisodes().map((편) => ({ 편, cfgFile: path.join(HERE, 편, '조립.json') }));
  } else {
    io.err('사용: 조립.mjs --점검 | --편 <편 폴더> [--출력 <mp4>]');
    return 1;
  }
  if (!targets.length) { io.err('점검할 편이 없습니다'); return 1; }
  const hasFfmpeg = ffmpegOk();
  if (!hasFfmpeg) { io.err('ffmpeg를 찾지 못했습니다(PATH)'); return 2; }

  let failed = 0;
  for (const tg of targets) {
    if (!fs.existsSync(tg.cfgFile)) { io.err(`✗ ${tg.편}: 조립.json이 없음`); failed++; continue; }
    const cfg = readJson(tg.cfgFile);
    if (args.항목) cfg.항목 = args.항목;
    const scriptFile = path.join(path.dirname(tg.cfgFile), '기획과대본.md');
    const 대본 = fs.existsSync(scriptFile) ? fs.readFileSync(scriptFile, 'utf8') : null;
    const { 문제, item } = checkConfig({ 편: tg.편, cfg, bank, 대본 });
    if (대본 === null) 문제.push('기획과대본.md가 없음');
    if (문제.length) { io.err(`✗ ${tg.편}\n  - ${문제.join('\n  - ')}`); failed++; continue; }
    const key = (/^ep\d+/.exec(tg.편) || ['ep'])[0];
    const runTag = `${key}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const textDir = `${BUILD_DIR}/${runTag}`;
    const { graph, texts } = buildGraph({ cfg, textDir });
    try {
      writeTexts(texts, ROOT);
      const err = probeGraph({ item, cfg, textDir, root: ROOT });
      if (err) { io.err(`✗ ${tg.편}: ${err}`); failed++; continue; }
      if (args.점검) { io.out(`✓ ${tg.편} — 소재 ${item.id} · 구간 ${cfg.구간.length} · 행동 ${cfg.행동.주소} · 필터 그래프 통과`); continue; }
      const out = path.resolve(args.출력 || path.join(ROOT, BUILD_DIR, `${tg.편}.mp4`));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const r = spawnSync('ffmpeg', ffmpegArgs({ item, graph, root: ROOT, out }), { cwd: ROOT, encoding: 'utf8' });
      if (r.status !== 0) { io.err(`✗ ${tg.편}: 렌더 실패 ${(r.stderr || '').trim()}`); failed++; continue; }
      const p = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', out], { encoding: 'utf8' });
      const info = p.status === 0 ? JSON.parse(p.stdout) : null;
      const wh = info ? `${info.streams[0].width}×${info.streams[0].height}` : '?';
      const dur = info ? Number(info.format.duration).toFixed(2) : '?';
      io.out(`✓ ${tg.편} → ${path.relative(ROOT, out).replace(/\\/g, '/')} (${wh}, ${dur}초)`);
    } finally {
      try { fs.rmSync(path.join(ROOT, textDir), { recursive: true, force: true }); } catch {}
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
