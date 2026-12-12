#!/usr/bin/env node
'use strict';
// ㉕ 오디오 청취(2026-12-02 유호님 「최근 올라간 lab 계정들 보면 속도가 너무 늦어지면서 음성이 너무 이상해졌거든?」 → 「전부 자연스럽게 타입캐스트로」)
// 11-26 뒤 LAB 편들의 배우는 말 목소리가 Typecast tempo 0.7~0.75 위에 ffmpeg atempo 0.66~0.86 감속까지 겹쳐 0.5배속처럼 늘어지고 물먹은 듯 떨렸다.
// 음량 ④ · 음높이와 엉킴 ⑭ · 빈자리 ⑰ · 바탕 잡음 ㉔은 모두 숫자로만 재어 이 소리를 「정상」으로 넘겼다. 사람이 듣자마자 아는 결함은 귀로 들어야 잡힌다.
//
// 듣는 귀(SCHEMA_VERSION 5, 12-02 실측): Google AI Ultra 구독 통로의 네온(agy `gemini-4-neon-medium`)에게 BGM 없는 순수 목소리 wav를 빈 임시방에서 직접 듣게 한다.
//   - 무료 API(gemini-3.8-flash)는 하루 20회 몫에 걸리고, BGM 섞인 최종본 mp4에서 0.495배속 물먹은 소리(LAB_연말인사_mn_20261130)까지 「통과」로 놓쳤다.
//   - v3(카본 low · 정상 기준 3개 · 한 번에 대상 4 + 기준 3)는 실제 LAB 4편에서 세 가지로 틀렸다. ① 정상 기준만 섞으면 결함을 찾으려는 편향으로
//     정상 편의 웃음 · 한숨 · 중복 대사를 오탐했다. ② 7개를 한 번에 들으면 파일 번호를 헷갈리고(키읔 f3와 기준음 뒤바뀜) 정상 대사(m1b · m2 · m3)를
//     과감속으로 오판했다. ③ 기준과 바이트가 같은 대상이 같은 판에 들어가면 A/B 비교 편향으로 둘 중 하나를 환각 불합격시켰다.
//   - v4는 네온 medium에 한 번에 대상 최대 3개(BATCH_SIZE) + 양극단 기준 3개(tools/lib/오디오청취기준/ — 정상 여자 · 정상 남자 · 일부러 늘려 망가뜨린 불량 하나),
//     파일마다 「들린말」을 먼저 받아 적게 하는 그라운딩, 양방향 자가 검증 + 1회 재시도를 붙였다. 같은 4편 문제 배치에서 정상 대사 · 감정 연기 · 웃음소리는
//     오탐 0건, 깨진 연말인사 m1과 1.4초로 기괴하게 늘어진 키읔 f3는 정확히 2/10 「불합격」, 둔감했던 회차는 불량 기준을 놓쳐 바로 unreliable로 막혔다.
//   - v5(12-02 오후)는 불합격을 한 번 더 들어 둘 다 불합격일 때만 불합격으로 친다. 오늘 편 둘을 묶어 들으니 m1b 2/10 · m2b 3/10 불합격이 나왔는데 이유 글이
//     같은 판 불량 기준의 설명과 거의 같았고, 두 파일을 따로 들으니 둘 다 9/10 통과였다(둘 다 ffmpeg 감속 없는 정상 굽기). 불량 기준의 특징이 옆 대상에 옮겨 붙은
//     오판이라, 묶음 판의 불합격은 그 대상 하나와 기준들만 순서를 바꿔 다시 듣고(확인 청취) 판정이 갈리면 「확인」으로 둔다.
// 블라인드: 편 대상과 기준을 clip_1 … clip_N으로 이름을 가리고 파일 내용 지문으로 순서를 섞는다(어느 것이 기준인지 모른다). 대상과 SHA-256이 같은 기준은
//   그 배치 임시방에 다시 넣지 않는다(기준의 원본 편을 검사할 때 같은 파일 둘이 A/B 환각을 일으키지 않게). 대신 그 대상 칸에 겹친 기준(matchedRefs)을 적어
//   대상의 판정을 그 기준의 판정으로도 써서 기대 판정 대조(자가 검증)는 그대로 한다. 대상이 많으면 3개씩 나눠 배치마다 한 번씩 부른다.
// 답 검사: 요청하지 않은 파일 이름이나 같은 파일의 판정이 두 번 오면 그 답을 믿지 않고 { error }로 멈춘다(엉뚱한 판정이 편 판정에 섞이지 않게).
// 자가 검증: 정상 기준이 불합격(과민)이거나 불량 기준이 통과 · 확인(둔감)이거나 기준 판정이 답에서 빠지면 그 회차를 믿지 않고, 섞는 순서만 바꿔(retry-1)
//   한 번 더 듣는다. 다시 들어도 어긋나면 { unreliable } → 확인할 것(audio-audit-unreliable), 캐시에 남기지 않는다. 기준 판정은 편 판정에 섞지 않는다.
// 확인 청취: 기준이 맞은 배치에서 대상이 불합격이면 그 대상 하나와 기준들을 섞는 순서만 바꿔(salt 'confirm-<id>') 한 번 더 듣는다(기준 재시도도 같다).
//   다시 불합격이면 확정이라 편 불합격이고 뒤 배치는 부르지 않는다. 통과 · 확인이면 판정이 갈린 것이라 「확인」으로 두고(이유에 두 판의 판정과 점수) 뒤 배치를
//   계속 듣는다. 다시 듣지 못한 대상(실패 · 기준이 계속 어긋남 · 답에서 빠짐)은 미확정으로 적고 그 배치의 나머지 불합격도 확인한다. 확정이 있으면 미확정은
//   「확인」으로 남기고 편은 불합격, 확정 없이 미확정이 있으면 { unreliable }로 멈춘다. 회차마다 섞은 순서가 묶음 판에서 받아들인 순서나 이번에 이미 쓴
//   순서와 같으면 salt 뒤에 번호를 붙여 피한다(같은 순서로 두 번 들어 순서 탓의 오판을 확정하지 않게).
// 대상: 편의 remotion/public/vo/*.wav(준비.json 「목소리」가 있으면 그 목록, 올리기전검사는 voiceFiles 목록을 넘긴다) 가운데 큰 것부터 12개.
//   순수 목소리 wav가 없는 편(직접 녹음한 synkbrief · yuhobuilds 등)은 최종본 mp4마다 앞 60초를 모노 wav로 뽑아 기준 3개와 섞어 듣는다(소리 줄기가 없으면 건너뜀).
// 등급: 파일 하나라도 「불합격」(또는 과도하게느림 · 기계음왜곡또는깨짐)이면 전체 불합격 — 편 폴더 날짜가 FIX_FROM부터면 고칠 것, 그 앞 편은 확인할 것.
//   「확인」은 확인할 것, 「통과」는 말이 없다. 일부러 둔 소리(로봇 역 목소리 같은)는 준비.json 「오디오청취판단」: "까닭" — 고칠 것이 확인할 것으로 내려간다.
//   agy가 없거나 몫 · 로그인 · 답 꼴 때문에 못 들으면 확인할 것(audio-audit-failed) 한 줄로 내려 게시를 멈추지 않는다.
// 캐시(게시/오디오청취.json): 목소리 판은 칸 이름 「vo」, 지문은 대상 wav마다 「rel:sha256」을 줄바꿈으로 이은 글의 SHA-256 — wav 하나만 바뀌어도 다시 듣는다.
//   최종본 판은 영상 상대 경로 칸에 영상 SHA-256. 두 판 모두 쓴 기준 wav 묶음 지문(「기준지문」 — 기준마다 이름 · 정상/불량 · SHA-256)도 같아야 한다.
//   같은 지문 · 같은 기준 · 같은 모델 · 같은 스키마 판이면 남긴 판정을 다시 쓴다. 답에서 판정이 빠진 파일이 있는 회차는 걸림만 내리고 남기지 않는다
//   (빠진 파일은 듣지 못한 것이라 다음 검사에서 다시 듣는다).
// LLM 귀 기본 끔(12-12 트랙 3B #10): 네온 귀는 SYNK_AUDIO_LLM_EAR=1 · useLlmEar: true · 시험 주입(runAgy · 가짜 agy .js)일 때만 부른다. 그 밖에는 synk-media-gate
//   L0 음향 신호(voice-check · audio-rms)로 무음 · 엉킴만 재고, 실행기가 없으면 통과가 아니라 「건너뜀(확인할 것)」이다. L0 판은 캐시에 남기지 않는다.
// 끄기: 올리기전검사 --오디오청취건너뛰기 · 환경 변수 SYNK_오디오청취=끔. node --test 안에서는 listen이나 runAgy를 주입하지 않으면 바깥을 부르지 않는다.
//
// 단독 진단: node tools/lib/오디오청취관문.js <편 폴더 | 파일.wav · .mp3 · .mp4> [--대본 <파일>] [--json]
//   편 폴더면 그 편의 vo/*.wav(없으면 게시/**/video.mp4)를, 파일이면 그 파일 하나를 — 어느 쪽이든 기준 3개와 블라인드로 섞어 듣고 파일마다 들린말을 함께 보인다.
//   종료 코드: 0 통과 · 확인 · 소리 없음, 1 불합격, 2 사용법 오류 · 확인 불가(agy 없음 · 몫 · 로그인 · 답 꼴 · 기준 wav 없음 · 다시 들어도 기준 판정이 어긋나 믿을 수 없음).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { FIX, LOOK } = require('./게시글규칙.js');
const 예외 = require('./예외판단.js');   // 「오디오청취판단」과 통합 칸 「판단.오디오청취」(12-04)

const FIX_FROM = '20261202';
const BRANDS = new Set(['LAB', 'synkbrief', 'yuhobuilds']);
const SCHEMA_VERSION = 5;
const BATCH_SIZE = 3;
const REF_DIR = path.join(__dirname, '오디오청취기준');
// 양극단 기준 — 정상 둘은 불합격이 아니어야 하고(과민 탐지), 불량 하나는 반드시 불합격이어야 한다(둔감 탐지)
const REF_SPECS = Object.freeze([
  Object.freeze({ name: 'ref_ok_female.wav', expect: 'ok' }),
  Object.freeze({ name: 'ref_ok_male.wav', expect: 'ok' }),
  Object.freeze({ name: 'ref_broken_slowdown.wav', expect: 'broken' }),
]);
const REF_NAMES = Object.freeze(REF_SPECS.map((s) => s.name)); // ['ref_ok_female.wav', 'ref_ok_male.wav', 'ref_broken_slowdown.wav']
const CACHE_NAME = '오디오청취.json';
const VO_KEY = 'vo';
const 판정들 = new Set(['통과', '확인', '불합격']);
const 모델 = 'gemini-4-neon';
const 사고 = 'medium';
const 재시도기본 = 1;
const 들린말상한 = 120;
const 듣는초 = 60;
const 대본상한 = 1200;
const 구간상한 = 3;
const 목소리상한 = 12;
const 기다림Ms = 150_000;

const 편날짜 = (name) => (String(name).match(/_(\d{8})$/) || [])[1] || null;
const 브랜드 = (bundle) => (bundle.prep && bundle.prep.브랜드) || (String(bundle.name).match(/^(LAB|synkbrief|yuhobuilds)_/) || [])[1] || null;
const 기본모델 = () => 모델;

const RESPONSE_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    결과: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          파일: { type: 'string' },
          들린말: { type: 'string' },
          속도: { type: 'string', enum: ['정상', '약간느림', '과도하게느림'] },
          음질: { type: 'string', enum: ['깨끗함', '약간어색함', '기계음왜곡또는깨짐'] },
          자연스러움_10점: { type: 'number' },
          판정: { type: 'string', enum: ['통과', '확인', '불합격'] },
          이유: { type: 'string' },
        },
        required: ['파일', '들린말', '속도', '음질', '자연스러움_10점', '판정', '이유'],
      },
    },
  },
  required: ['결과'],
});

function kst(ms = Date.now()) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().replace(/\.\d+Z$/, '+09:00');
}

// 영상이 클 수 있어 1MB씩 읽어 셈한다
function sha256(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

const 상대 = (bundle, file) => path.relative(bundle.dir, file).split(path.sep).join('/');

// 목소리 판의 지문 — 대상 wav마다 「rel:sha256」을 줄바꿈으로 이어 한 번 더 SHA-256 한다(하나만 바뀌어도 지문이 바뀐다)
function 목소리지문(files) {
  return crypto.createHash('sha256').update(files.map((f) => `${f.rel}:${sha256(f.path)}`).join('\n')).digest('hex');
}

/* ── 양극단 기준 앵커 ── */

// 기본 기준 wav 세 개의 절대 경로(정상 여자 · 정상 남자 · 불량). 정상/불량은 기준준비가 파일 이름으로 가른다.
function defaultRefFiles() {
  return REF_NAMES.map((n) => path.join(REF_DIR, n));
}

// 기준 하나의 기대 판정 — { expect: 'broken' | 'ok' }를 주면 그대로, 아니면 파일 이름에 broken(대소문자 무관)이 들면 불량
const 기대판정 = (x, abs) => (x && typeof x === 'object' && (x.expect === 'broken' || x.expect === 'ok') ? x.expect : /broken/i.test(path.basename(abs)) ? 'broken' : 'ok');

/* 기준 목록(경로 문자열 또는 { path, expect } — 없으면 기본 셋) → [{ id, path, rel, ref: true, expect, sha256 }]. 하나라도 없거나 비었으면 던진다.
 * 빈 배열을 일부러 주면 기준 없이 듣는다(시험 · 명시한 호출만). */
function 기준준비(refFiles) {
  const 목록 = Array.isArray(refFiles) ? refFiles : defaultRefFiles();
  return 목록.filter((x) => 목소리경로(x)).map((x) => {
    const abs = path.resolve(목소리경로(x));
    let st;
    try { st = fs.statSync(abs); } catch { st = null; }
    if (!st || !st.isFile() || !st.size) throw new Error(`기준 목소리 wav가 없다: ${abs} — tools/lib/오디오청취기준/의 기준 wav 세 개(정상 둘 · 불량 하나)를 되살린다`);
    return { id: path.basename(abs, path.extname(abs)), path: abs, rel: path.basename(abs), ref: true, expect: 기대판정(x, abs), sha256: sha256(abs) };
  });
}

// 쓴 기준 묶음 지문 — 기준 wav나 정상/불량 구분이 바뀌면 남긴 판정을 다시 쓰지 않는다(기준 없이 들었으면 빈 글)
function 기준지문(refs) {
  if (!refs.length) return '';
  return crypto.createHash('sha256').update(refs.map((f) => `${f.rel}:${f.expect || 기대판정(null, f.path)}:${f.sha256 || sha256(f.path)}`).join('\n')).digest('hex');
}

function 캐시읽기(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    return { ...j, 파일: j && j.파일 && typeof j.파일 === 'object' && !Array.isArray(j.파일) ? j.파일 : {} };
  } catch { return { 파일: {} }; }
}

// 쓰기 직전에 다시 읽어 이번에 들은 칸만 바꾼다(그 사이 다른 검사가 남긴 칸은 그대로). tmp에 쓴 뒤 rename으로 바꿔 반쯤 쓴 파일이 남지 않게 한다.
function 캐시쓰기(file, 바뀐칸) {
  const fresh = 캐시읽기(file);
  const out = { 도구: 'tools/lib/오디오청취관문.js', schemaVersion: SCHEMA_VERSION, 파일: { ...fresh.파일, ...바뀐칸 } };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n');
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}

/* ── 들을 대상 ── */

const 목소리경로 = (x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? (x.wav || x.path || x.file || null) : null);

// voiceList가 없을 때 편 폴더에서 순수 목소리 wav를 찾는다: 준비.json 「목소리」(파일 · 폴더)가 있으면 그것만, 없으면 remotion/public/vo/*.wav
function 목소리찾기(bundle) {
  const out = [];
  const 폴더 = (dir) => { try { for (const n of fs.readdirSync(dir).sort()) if (/\.wav$/i.test(n)) out.push(path.join(dir, n)); } catch { /* 없음 */ } };
  const listed = [].concat((bundle.prep && bundle.prep.목소리) || []).filter((x) => typeof x === 'string' && x.trim());
  if (!listed.length) { 폴더(path.join(bundle.dir, 'remotion', 'public', 'vo')); return out; }
  for (const p of listed) {
    let f = path.isAbsolute(p) ? p : path.resolve(bundle.dir, p);
    if (!fs.existsSync(f) && bundle.repo) { try { f = require('./게시묶음.js').resolve(bundle, p) || f; } catch { /* 편 폴더 기준 그대로 */ } }
    let st;
    try { st = fs.statSync(f); } catch { continue; }
    if (st.isFile()) out.push(f); else if (st.isDirectory()) 폴더(f);
  }
  return out;
}

/* 편에서 들을 대상들 → [{ mode: 'vo', files: [{ id, path, rel }] }] 또는 [{ mode: 'video', file, rel }, …].
 * 순수 목소리 wav(있는 것, 비지 않은 것)가 하나라도 있으면 목소리 판 하나만 듣는다. 12개가 넘으면 큰 파일(긴 줄 — 늘어진 줄도 길다)부터
 * 12개를 고르고 순서는 원래대로 둔다. 하나도 없으면 최종본 영상마다 한 판씩 듣는다. */
function collectAudioTargets(bundle, videoFiles = [], { voiceList = null } = {}) {
  const 받은 = (Array.isArray(voiceList) ? voiceList : []).map(목소리경로).filter(Boolean);
  const 후보 = 받은.length ? 받은 : 목소리찾기(bundle);
  const 본 = new Set();
  const files = [];
  for (const p of 후보) {
    const abs = path.resolve(p);
    if (본.has(abs) || !/\.wav$/i.test(abs)) continue;
    let st;
    try { st = fs.statSync(abs); } catch { continue; }
    if (!st.isFile() || !st.size) continue;
    본.add(abs);
    files.push({ id: path.basename(abs, path.extname(abs)), path: abs, rel: 상대(bundle, abs), size: st.size });
  }
  if (files.length) {
    let 고른 = files;
    if (files.length > 목소리상한) {
      const 남길 = new Set([...files].sort((a, b) => b.size - a.size).slice(0, 목소리상한));
      고른 = files.filter((f) => 남길.has(f));
    }
    return [{ mode: 'vo', files: 고른.map(({ id, path: p, rel }) => ({ id, path: p, rel })), ...(고른.length < files.length ? { 뺀수: files.length - 고른.length } : {}) }];
  }
  return [...new Set(videoFiles || [])].filter((f) => f && fs.existsSync(f)).map((file) => ({ mode: 'video', file, rel: 상대(bundle, file) }));
}

// 최종본의 소리 앞 60초 → 모노 wav(outPath). 소리 줄기가 없는 영상(무음 판본)은 { noAudio: true }로 듣지 않고 건너뛴다.
function extractAudioWav(videoPath, outPath, { seconds = 듣는초 } = {}) {
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', videoPath], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (probe.error || probe.status !== 0) throw new Error(`ffprobe 실패: ${String(probe.error?.message || probe.stderr || `종료 ${probe.status}`).trim().split('\n').pop().slice(0, 160)}`);
  if (!String(probe.stdout || '').trim()) return { noAudio: true };
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', videoPath, '-t', String(seconds), '-vn', '-ac', '1', '-ar', '24000', outPath], { encoding: 'utf8', windowsHide: true, timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`ffmpeg 실패: ${String(r.error?.message || r.stderr || `종료 ${r.status}`).trim().split('\n').pop().slice(0, 160)}`);
  const bytes = fs.existsSync(outPath) ? fs.statSync(outPath).size : 0;
  if (!bytes) throw new Error('뽑은 소리가 비었다');
  return { path: outPath, bytes };
}

/* ── 듣기(구독 카본) ── */

/* 블라인드 순서 — 편 대상과 기준을 파일 내용 지문으로 섞는다. 같은 파일 묶음 · 같은 salt면 늘 같은 순서(결정론)이고,
 * 이름 · 경로 · 기준 여부 · 넣은 순서는 순서에 쓰지 않는다(내용이 같은 파일끼리만 넣은 순서로 가른다). items: [{ path, … }] → 섞은 새 배열.
 * salt(재시도의 'retry-1' 등)를 주면 다른 결정론 순서로 섞는다. 우연히 기본 순서와 같아지면 한 칸 돌려 두 개 이상이면 반드시 다른 순서가 되게 한다. */
function 블라인드순서(items, salt = '') {
  const 지문들 = items.map((x) => sha256(x.path));
  const 바탕 = [...지문들].sort().join('\n');
  const 섞기 = (씨) => items
    .map((x, i) => ({ x, i, 열쇠: crypto.createHash('sha256').update(`${씨}:${지문들[i]}`).digest('hex') }))
    .sort((a, b) => (a.열쇠 < b.열쇠 ? -1 : a.열쇠 > b.열쇠 ? 1 : a.i - b.i))
    .map((y) => y.x);
  const 기본 = 섞기(crypto.createHash('sha256').update(바탕).digest('hex'));
  if (!salt) return 기본;
  const 다른 = 섞기(crypto.createHash('sha256').update(`${바탕}\n${salt}`).digest('hex'));
  return 다른.length > 1 && 다른.every((x, i) => x === 기본[i]) ? [...다른.slice(1), 다른[0]] : 다른;
}

// 그 salt로 섞은 실제 순서(경로를 줄바꿈으로 이은 글) — 두 판이 같은 순서로 들렸는지 견줄 때 쓴다(파일 묶음이 다르면 글도 다르다)
const 섞은순서 = (items, salt) => 블라인드순서(items, salt).map((x) => x.path).join('\n');
const 순서피하기상한 = 8;

/* 듣기 지시문 — 12-02 실제 LAB 4편 문제 배치로 맞춘 문구. 기준이 섞였으면(기준섞임) 불량이 적어도 하나 있다고 알리고,
 * 기준 없이 들을 때는 모두 정상일 수도 있다고 둔다(없는 결함을 찾으려는 편향을 키우지 않게). */
function 지시문({ names = [], scriptText = '', 기준섞임 = true } = {}) {
  const 대본 = String(scriptText || '').replace(/\s+/g, ' ').trim().slice(0, 대본상한);
  return [
    `[블라인드 음성 품질 검수] 현재 작업 폴더의 오디오 파일(${names.join(', ')})을 read_file 도구로 모두 직접 열어 귀로 듣고, 각 파일의 음질과 속도를 편견 없이 평가해라. 다른 도구(명령 실행, 검색 등)는 절대 쓰지 마라.`,
    '파일이 서로 뒤바뀌지 않도록, 반드시 각 파일에서 실제로 들린 대사나 소리를 「들린말」에 먼저 정확히 받아 적은 뒤 그 파일의 속도와 음질을 판정하라.',
    `이 파일들은 한국어 교육용 쇼츠의 캐릭터 대사와 감정 연기 클립이다. ${기준섞임
      ? '이 중에는 정상 목소리와 함께 비정상적으로 늘리거나 기계음으로 망가진 불량 파일이 1개일 수도, 여러 개일 수도 있다.'
      : '비정상적으로 늘리거나 기계음으로 망가진 불량 파일이 섞여 있을 수도 있고, 모두 정상일 수도 있다.'}`,
    '짧은 감탄사·웃음소리·한숨·울먹임·당황한 신음 같은 감정 연기와, 학습용으로 0.8~0.95배 정도 또박또박 천천히 읽은 목소리는 정상이다("통과").',
    '진짜 "불합격"은 오직 다음 두 경우다. ① ffmpeg·타임스트레칭으로 0.5~0.65배처럼 심하게 축 늘어지고 물먹은 듯 울리거나 부르르 떨리는 위상 왜곡·기계음, ② 파일 손상·심한 지지직 노이즈·금속성 로봇 왜곡 같은 명백한 기술적 음질 파손. 가장 심한 1개만 고르지 말고, 이 기준에 해당하는 파일은 빠짐없이 모두 "불합격"으로 판정하라.',
    '각 파일마다 독립적으로 판정하라:',
    '- 들린말: 그 파일에서 실제로 들린 대사나 소리를 그대로 받아 적는다.',
    '- 속도: 자연스러운 대화·학습 속도는 "정상", 조금 천천히 또박또박 읽었지만 자연스러우면 "약간느림", 0.5~0.65배처럼 축 늘어져 부자연스러우면 "과도하게느림".',
    '- 음질: 깨끗하면 "깨끗함", 약간 어색하면 "약간어색함", 물먹은 듯 울리거나 부르르 떨리는 위상 왜곡·기계음·찢어짐·잡음이 뚜렷하면 "기계음왜곡또는깨짐".',
    '- 판정: 속도="과도하게느림"이거나 음질="기계음왜곡또는깨짐"이면 "불합격", 경미한 의심은 "확인", 자연스럽고 깨끗하면 "통과".',
    '결과에는 파일마다 한 칸씩 넣고, 「파일」에는 위 파일 이름을 그대로 적고, 「이유」는 한국어 한 문장으로 쓴다.',
    ...(대본 ? ['', '[대본 참고 — 화면 글 · 나레이션 원고라 실제 소리와 다를 수 있다]', 대본] : []),
  ].join('\n');
}

const 깨짐말 = /깨짐|깨져|깨지|찢어|찢김|잡음|지지직|글리치|끊김|끊어|노이즈|클리핑/;
const 기계말 = /기계|물먹|위상|울림|울리|떨림|떨리|금속|로봇|왜곡|부르르/;
const 불량 = (x) => x.판정 === '불합격' || x.속도 === '과도하게느림' || x.음질 === '기계음왜곡또는깨짐';
const 판정점수 = (x) => [x.판정, x.자연스러움_10점 != null ? `${x.자연스러움_10점}/10` : ''].filter(Boolean).join(' ');

/* 답 한 판의 파일별 판정 → { 대상: [...], 기준: [...] }. fileMap은 { 임시방 이름: { id, rel, ref?, expect?, matchedRefs? } } — ref: true면 기준 앵커
 * (expect: 'ok' | 'broken'). matchedRefs([{ id, rel, expect }])는 그 대상과 바이트가 같아 임시방에 따로 넣지 않은 기준들 — 대상 판정을 그대로 두고,
 * 같은 판정을 그 기준의 판정(ref: true, expect, id, 파일: 기준 rel)으로도 기준에 넣어 기대 판정 대조가 약해지지 않게 한다.
 * 판정은 통과라 적었어도 과도하게느림 · 기계음왜곡또는깨짐이면 불합격으로 고친다. 답에서 빠진 파일은 듣지 못한 것이라 「확인」(빠짐: true)으로 넣는다
 * (겹친 기준도 빠짐으로 넣어 자가 검증이 못 들은 것으로 본다). 들린말은 공백을 한 칸으로 줄여 120자까지 남긴다(빠진 파일은 빈 글).
 * 배열이 비었거나, 요청하지 않은 파일의 판정이 들었거나, 같은 파일의 판정이 두 번 오면 { error }. */
function 파일별판정(items, fileMap = {}) {
  const list = (Array.isArray(items) ? items : []).filter((x) => x && typeof x === 'object');
  if (!list.length) return { error: '파일별 판정이 비었다' };
  const 이름들 = Object.keys(fileMap);
  const 줄기 = (n) => n.replace(/\.[^.]+$/, '');
  const 찾기 = (이름) => {
    const s = String(이름 || '').trim();
    const b = path.basename(s.replace(/\\/g, '/'));
    if (fileMap[s]) return s;
    if (fileMap[b]) return b;
    const 답줄기 = 줄기(b);
    return (답줄기 && 이름들.find((n) => 줄기(n) === 답줄기))
      || 이름들.find((n) => s && s.includes(n))
      || (답줄기.length >= 7 ? 이름들.find((n) => n.startsWith(답줄기)) : null) || null;
  };
  const 들은 = new Set();
  const 기대 = (e) => (e === 'broken' ? 'broken' : 'ok');
  const 기준표 = (원래) => (원래 && 원래.ref ? { ref: true, expect: 기대(원래.expect) } : {});
  // 대상과 바이트가 같아 임시방에 넣지 않은 기준 — 그 대상이 들은 판정을 기준 판정으로도 쓴다
  const 겹친기준 = (원래, 줄) => (Array.isArray(원래 && 원래.matchedRefs) ? 원래.matchedRefs : [])
    .filter((r) => r && r.id)
    .map((r) => ({ ...줄, 파일: r.rel || String(r.id), id: r.id, ref: true, expect: 기대(r.expect) }));
  const 결과 = [];
  for (const x of list) {
    const 이름 = 찾기(x.파일);
    if (!이름) return { error: `AI 답에 요청하지 않은 파일 판정이 들어 있다: ${String(x.파일 ?? '').slice(0, 80)}` };
    if (들은.has(이름)) return { error: `AI 답에 같은 파일 판정이 중복되었다: ${이름}` };
    들은.add(이름);
    const 원래 = fileMap[이름];
    const 점수 = Number(x.자연스러움_10점);
    const 판정 = 불량(x) ? '불합격' : 판정들.has(x.판정) ? x.판정 : '확인';
    const 줄 = {
      파일: 원래.rel,
      id: 원래.id,
      들린말: String(x.들린말 || '').replace(/\s+/g, ' ').trim().slice(0, 들린말상한),
      속도: String(x.속도 || ''), 음질: String(x.음질 || ''),
      자연스러움_10점: Number.isFinite(점수) ? 점수 : null,
      판정,
      이유: String(x.이유 || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      ...기준표(원래),
    };
    결과.push(줄, ...겹친기준(원래, 줄));
  }
  for (const n of 이름들) {
    if (들은.has(n)) continue;
    const 줄 = { 파일: fileMap[n].rel, id: fileMap[n].id, 들린말: '', 속도: '', 음질: '', 자연스러움_10점: null, 판정: '확인', 이유: 'AI 답에 이 파일 판정이 빠졌다', 빠짐: true, ...기준표(fileMap[n]) };
    결과.push(줄, ...겹친기준(fileMap[n], 줄));
  }
  return { 대상: 결과.filter((x) => !x.ref), 기준: 결과.filter((x) => x.ref) };
}

/* 양방향 자가 검증 — 기준 앵커 판정들 → 믿을 수 없는 까닭(글) 또는 null.
 * 정상 기준(expect 'ok')이 불합격(과도하게느림 · 기계음왜곡또는깨짐 포함)이면 과민, 불량 기준(expect 'broken')이 불합격이 아니면(통과 · 확인) 둔감,
 * 기준 판정이 답에서 빠졌으면 못 들은 것 — 어느 쪽이든 그 회차의 편 판정을 믿지 않는다. 정상 기준의 「확인」은 괜찮다. */
function 기준검증(기준) {
  const 과민 = [];
  const 둔감 = [];
  const 빠진 = [];
  for (const x of 기준 || []) {
    if (x.빠짐) 빠진.push(x);
    else if (x.expect === 'broken') { if (x.판정 !== '불합격') 둔감.push(x); }
    else if (x.판정 === '불합격') 과민.push(x);
  }
  if (!과민.length && !둔감.length && !빠진.length) return null;
  const 머리 = [
    과민.length && '기준 정상 목소리(ref_ok)가 불합격으로 나와',
    둔감.length && '기준 불량 목소리(ref_broken)를 불합격으로 잡지 못해',
    빠진.length && '기준 목소리 판정이 답에서 빠져',
  ].filter(Boolean).join(' · ');
  const 값 = (x) => [x.속도, x.음질, x.자연스러움_10점 != null ? `${x.자연스러움_10점}/10` : ''].filter(Boolean).join(' · ');
  const 자세히 = [...과민, ...둔감, ...빠진].map((x) => (x.빠짐
    ? `${x.id} 판정 빠짐`
    : `${x.id}: ${x.expect === 'broken' ? '불합격이어야 하는데' : '불합격이 아니어야 하는데'} ${x.판정}(${값(x)})${x.이유 ? ` ${x.이유}` : ''}`)).join(' · ');
  return `${머리} 이 회차 청취를 믿을 수 없다: ${자세히}`.slice(0, 400);
}

// 들은 기준의 정상 · 불량 수(같은 기준이 여러 배치에 섞였어도 한 번만 센다)
function 기준셈(기준결과 = []) {
  const 본 = new Map();
  for (const x of 기준결과 || []) if (x && x.id && !본.has(x.id)) 본.set(x.id, x.expect === 'broken' ? 'broken' : 'ok');
  const 값들 = [...본.values()];
  return { 정상: 값들.filter((v) => v === 'ok').length, 불량: 값들.filter((v) => v === 'broken').length };
}

/* 편 대상의 파일별 판정 → 편 하나의 판정. 하나라도 불합격이면 불합격, 아니면 하나라도 확인이면 확인, 모두 통과면 통과.
 * 기준결과는 섞어 들은 기준 판정들(요약에 정상 · 불량 수만 쓴다), 남은수는 앞 배치 불합격으로 부르지 않은 대상 수,
 * 재시도는 기준 판정이 어긋나 순서를 바꿔 다시 들은 번수, 확인청취는 불합격을 따로 한 번 더 들은 결과 수 { 확정, 뒤집힘 }. */
function 모으기(결과, { mode = 'vo', 기준결과 = [], 남은수 = 0, 재시도 = 0, 확인청취 = null } = {}) {
  const 셈 = (p) => 결과.filter((x) => x.판정 === p).length;
  const 판정 = 셈('불합격') ? '불합격' : 셈('확인') ? '확인' : '통과';
  const 기계 = 결과.filter((x) => x.음질 === '기계음왜곡또는깨짐');
  const 문제구간 = 결과.filter((x) => x.판정 !== '통과').map((x) => ({
    시각: x.id,
    종류: [x.속도 === '과도하게느림' && '과도한_감속', x.음질 === '기계음왜곡또는깨짐' && '기계음_왜곡', x.속도 === '약간느림' && '약간느림', x.음질 === '약간어색함' && '약간어색함'].filter(Boolean).join('·') || x.판정,
    설명: `${x.이유}${x.자연스러움_10점 != null ? ` 자연스러움 ${x.자연스러움_10점}/10` : ''}`.trim(),
  }));
  const 대상 = mode === 'vo' ? `순수 목소리 ${결과.length}개` : '최종본 소리';
  const 셈한 = 기준셈(기준결과);
  const 기준말 = [셈한.정상 && `정상 기준 목소리 ${셈한.정상}개`, 셈한.불량 && `불량 기준 목소리 ${셈한.불량}개`].filter(Boolean).join('와 ');
  const 확정수 = (확인청취 && Number(확인청취.확정)) || 0;
  const 뒤집힘수 = (확인청취 && Number(확인청취.뒤집힘)) || 0;
  const 미확정수 = (확인청취 && Number(확인청취.미확정)) || 0;
  const 덧 = [
    기준말 ? ` ${기준말}를 이름을 가려 섞어 들었고, 기준 자가 검증(정상은 불합격이 아니고 불량은 불합격)을 모두 통과했다.` : '',
    재시도 ? ` 기준 판정이 한 번 어긋난 배치는 섞는 순서를 바꿔 다시 들었다(${재시도}번).` : '',
    // 따로 들어 판정한 수는 확정과 뒤집힘뿐이다. 다시 듣지 못한 미확정은 「들었다」에 세지 않고 다음 문장에 따로 적는다.
    확정수 + 뒤집힘수 ? ` 불합격으로 들린 ${확정수 + 뒤집힘수}개는 따로 한 번 더 들었다(확정 ${확정수} · 뒤집힘 ${뒤집힘수}).` : '',
    미확정수 ? ` 불합격으로 들린 ${미확정수}개는 따로 다시 듣지 못해 확인으로 남겼다.` : '',
    남은수 ? ` 앞 배치에서 불합격이 나와 남은 ${남은수}개는 듣지 않았다.` : '',
  ].join('');
  return {
    판정,
    기계음_왜곡: 기계.some((x) => 기계말.test(x.이유) || !깨짐말.test(x.이유)),
    과도한_감속: 결과.some((x) => x.속도 === '과도하게느림'),
    발음_깨짐_잡음: 기계.some((x) => 깨짐말.test(x.이유)),
    요약: `${대상}를 들었다 — 불합격 ${셈('불합격')} · 확인 ${셈('확인')} · 통과 ${셈('통과')}.${덧}`,
    문제구간,
    결과,
  };
}

/* 답 한 판(파일별 판정 배열) → 편 하나의 판정 | { unreliable } | { error }. fileMap 값에 ref: true인 기준이 섞여 있으면
 * 기준을 먼저 양방향으로 자가 검증하고(정상 기준 불합격 · 불량 기준 통과/확인 · 빠짐이면 { unreliable }), 편 판정에는 대상만 센다. */
function summarizeClipResults(items, fileMap = {}, { mode = 'vo' } = {}) {
  const p = 파일별판정(items, fileMap);
  if (p.error) return p;
  const 까닭 = 기준검증(p.기준);
  if (까닭) return { unreliable: 까닭, 기준결과: p.기준 };
  return { ...모으기(p.대상, { mode, 기준결과: p.기준 }), ...(p.기준.length ? { 기준결과: p.기준 } : {}) };
}

// agy 답 글 → JSON. 구조화 출력이면 그대로, 글이면 코드 울타리를 벗기고 첫 { … }를 읽는다.
function 답읽기(text) {
  const s = String(text || '').trim();
  try { return JSON.parse(s); } catch { /* 아래 */ }
  const 벗김 = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(벗김); } catch { /* 아래 */ }
  const i = 벗김.indexOf('{');
  const j = 벗김.lastIndexOf('}');
  if (i >= 0 && j > i) { try { return JSON.parse(벗김.slice(i, j + 1)); } catch { /* 아래 */ } }
  return null;
}

/* 구독 통로 준비(12-05 — tools/마감귀.js와 함께 쓰려고 defaultListen 첫머리를 그대로 옮겼다) — 계정을 고르고(계정을 주면 그대로),
 * 구독 설정을 확인하고(G1 크레딧 · API 키 제공자 거절), 구독 모델 이름을 고른다 → { 구독, agy계정, 고른, selectedModel }.
 * 막히면 던진다(defaultListen은 { error }로 바꾼다). 한판듣기는 이 함수를 지난 뒤에만 부른다. */
function 청취준비({ 계정 = null, 고르기 = null, model = 모델, thinking = 사고 } = {}) {
  const 구독 = require('./제미나이구독호출.js');
  const agy계정 = require('./agy계정.js');
  const 고른 = 계정 || 구독.계정고르기(typeof 고르기 === 'function' ? 고르기 : undefined);
  구독.구독설정확인(고른.집 ? agy계정.설정파일(고른) : 구독.설정파일());
  const selectedModel = 구독.구독모델(model, thinking);
  return { 구독, agy계정, 고른, selectedModel };
}

/* agy 한 번 — 빈 임시방에 items(편 대상 + 기준)를 블라인드 순서(salt)로 clip_1 … clip_N(확장자만 원래대로)으로 복사해 들려준다
 * → { 결과(답의 파일별 판정 배열), fileMap, modelVersion } | { error }. 던지지 않고 방은 늘 지운다.
 * 대상의 matchedRefs(바이트가 같아 따로 넣지 않은 기준 { id, rel, expect })는 fileMap 칸에 그대로 옮겨 파일별판정이 기준 대조에 쓰게 한다.
 * 지시문짓기({ names, scriptText, 기준섞임 }) → 글과 답틀(JSON 스키마)은 선택 인자다(12-05 마감귀). 기본값은 매일 판 관문의 지시문과 RESPONSE_SCHEMA이고,
 * 다른 답 틀도 맨 위 칸 이름은 「결과」여야 한다(이 함수가 j.결과만 돌려준다). */
async function 한판듣기({ 구독, agy계정, 고른, selectedModel, model, thinking, timeoutMs, runAgy, items, scriptText, salt = '', 지시문짓기 = 지시문, 답틀 = RESPONSE_SCHEMA }) {
  let 방 = null;
  let 받음 = null;
  try {
    방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-review-'));
    const fileMap = {};
    const 겹친 = (x) => (Array.isArray(x.matchedRefs) ? x.matchedRefs.filter((r) => r && r.id) : []);
    블라인드순서(items, salt).forEach((x, i) => {
      const 이름 = `clip_${i + 1}${(path.extname(x.path) || '.wav').toLowerCase()}`;
      fs.copyFileSync(x.path, path.join(방, 이름));
      const 같은기준 = 겹친(x).map((r) => ({ id: r.id, rel: r.rel || String(r.id), expect: r.expect === 'broken' ? 'broken' : 'ok' }));
      fileMap[이름] = {
        id: x.id, rel: x.rel || path.basename(x.path),
        ...(x.ref ? { ref: true, expect: x.expect === 'broken' ? 'broken' : 'ok' } : {}),
        ...(같은기준.length ? { matchedRefs: 같은기준 } : {}),
      };
    });
    const sf = path.join(방, 'schema.json');
    fs.writeFileSync(sf, JSON.stringify(답틀), 'utf8');
    const args = [
      '--input-format', 'stream-json', '--output-format', 'stream-json',
      '--model', selectedModel,
      '--print-timeout', `${Math.ceil(timeoutMs / 1000)}s`,
      '--sandbox', '--disable-slash-commands',
      '--json-schema', sf,
    ];
    const 기록파일 = 고른.집 ? path.join(방, 'agy-call.log') : null;
    if (기록파일) args.push('--log-file', 기록파일);
    if (고른.집 && 고른.확인토큰 !== undefined && agy계정.토큰표(고른) !== 고른.확인토큰) {
      agy계정.기억지우기(고른);
      return { error: `agy 계정 폴더 ${고른.이름}의 로그인이 확인한 뒤 바뀌었다 — 보내지 않았다` };
    }
    const input = JSON.stringify({ event: 'user', message: { content: 지시문짓기({ names: Object.keys(fileMap), scriptText, 기준섞임: items.some((x) => x.ref || 겹친(x).length) }) } }) + '\n';
    const 부르기 = typeof runAgy === 'function' ? runAgy : 구독.agy받기;
    try {
      받음 = await 부르기({ args, cwd: 방, input, env: { ...구독.비밀환경걷기(), AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ...agy계정.환경(고른) }, 제한Ms: timeoutMs + 30_000 });
    } catch (e) {
      agy계정.기억지우기(고른); // 한도로 막혔을 수 있다 — 다음 호출이 몫을 다시 읽고 고르게
      const m = String(e?.message || e);
      if (기록파일 && /log-file/i.test(m) && /unknown (flag|option|argument)|flag provided but not defined/i.test(m)) {
        return { error: `agy가 옛 판이라 계정 폴더 ${고른.이름}의 로그인을 확인할 수 없어 부르지 않았다 — node tools/agy업데이트.js로 올린다` };
      }
      return { error: m.slice(0, 300) };
    }
    let 기록;
    try {
      기록 = 구독.기록만들기(받음, { model, thinking, selectedModel });
      const 실제 = 기록파일 ? agy계정.로그계정(기록파일) : null;
      if (!agy계정.계정맞음(고른, 실제)) throw new Error(`agy 계정 폴더 ${고른.이름}의 실제 로그인(${실제})이 이름표(${고른.메일})와 다르다`);
    } catch (e) {
      agy계정.기억지우기(고른);
      return { error: String(e?.message || e).slice(0, 300) };
    }
    const j = 답읽기(기록.text);
    if (!j || typeof j !== 'object') return { error: '답이 JSON이 아니다' };
    return { 결과: j.결과, fileMap, modelVersion: 기록.modelVersion };
  } catch (e) {
    return { error: String((e && e.message) || e).slice(0, 300) };
  } finally {
    if (받음 && typeof 받음.닫기 === 'function') { try { await 받음.닫기(); } catch { /* 닫기 실패는 판정을 바꾸지 않는다 */ } }
    if (방 && 구독) { try { 구독.임시방지우기(방); } catch { /* 경계 밖은 지우지 않는다 — 방은 늘 임시 폴더 안에 만든다 */ } }
  }
}

/* 구독 통로 네온에게 대상의 소리를 양극단 기준과 블라인드로 섞어 들려 판정을 받는다 → 판정 | { unreliable } | { noAudio } | { error }. 던지지 않는다.
 * target: { mode: 'vo', files } | { mode: 'video', file, rel } (옛 꼴 videoPath도 받는다).
 * refFiles: 기준 wav 경로 또는 { path, expect }들(없으면 defaultRefFiles(), [] 이면 기준 없이).
 * 편 대상을 batchSize(3)개씩 나눠 배치마다 기준 셋과 섞어 한 번씩 부른다. 그 배치 대상과 SHA-256이 같은 기준은 임시방에 다시 넣지 않고(A/B 환각 방지)
 * 그 대상의 matchedRefs로 넘겨, 대상 판정을 그 기준의 판정으로도 대조한다(불량 기준과 같은 대상을 통과로 들으면 둔감, 정상 기준과 같은 대상을 불합격으로 들으면 과민).
 * 기준 자가 검증이 어긋나면 섞는 순서만 바꿔(salt 'retry-N') unreliableRetries(1)번까지 다시 듣고, 그래도 어긋나면 { unreliable }로 멈춘다.
 * 기준이 맞은 배치에서 대상이 불합격이면 그 대상마다 확인 청취를 한다 — 그 대상 하나와 기준들(바이트가 같은 기준은 빼고 matchedRefs로)을
 * salt 'confirm-<id>'로 섞어 다시 듣는다(기준 재시도도 같고, 섞은 순서가 묶음 판에서 받아들인 순서 · 이번에 쓴 순서와 겹치면 salt 뒤에 번호를 붙여 피한다).
 * 다시 불합격이면 확정이라 편 불합격이고 뒤 배치는 부르지 않는다. 통과 · 확인이면 판정이 갈린 것이라 그 대상을 「확인」으로 바꾸고
 * (이유에 두 판의 판정과 점수, 속도 · 음질 · 점수는 따로 들은 판의 값) 뒤 배치를 계속 듣는다.
 * 확인 청취가 { error }이거나 다시 들어도 기준이 어긋나거나 답에서 그 대상이 빠지면 그 대상은 미확정으로 적고 그 배치의 나머지 불합격도 확인한다.
 * 배치의 확인이 끝나면 가른다 — 확정이 하나라도 있으면 편 불합격(미확정 대상은 「확인」, 확인청취 { 판정: null, 못함 }), 확정 없이 미확정이 있으면
 * { unreliable }(불합격으로도 통과로도 치지 않는다), 둘 다 없으면 그대로.
 * 확인 청취를 한 대상 칸에는 확인청취 { 판정, 자연스러움_10점, 이유 }와 묶음판정 { 판정, 자연스러움_10점 }을, 맨 위에는 확인청취 { 확정, 뒤집힘, 미확정 }을 남긴다.
 * 기준을 섞을 때는 대본을 지시문에 싣지 않는다 — 대본과 맞는 말을 하는 파일이 편 대상이라는 게 드러나 블라인드가 깨진다.
 * 안전 규칙은 제미나이구독호출.js의 한번부르기와 같다 — 구독 설정 확인(G1 크레딧 · API 키 제공자 거절), 빈 임시방 + --sandbox,
 * 비밀 환경 걷기, 자동 업데이트 끄기, 계정 폴더면 이 호출만의 --log-file로 로그인 메일 대조와 확인 뒤 로그인 바뀜 차단, 실패 때 몫 기억 지우기.
 * 다만 이 호출은 read_file로 소리를 들어야 하므로 「도구 없이 답하라」 머리말은 붙이지 않는다.
 * 시험은 runAgy(agy받기와 같은 꼴) · 계정 · 고르기 · extract · refFiles를 바꿔 끼운다. */
async function defaultListen({ target = null, videoPath = null, scriptText = '', extract = null, runAgy = null, 계정 = null, 고르기 = null, model = 모델, thinking = 사고, timeoutMs = 기다림Ms, refFiles = null, batchSize = BATCH_SIZE, unreliableRetries = 재시도기본, useLlmEar = false, env = process.env, gateBin = null, spawnFn = spawnSync } = {}) {
  const t = target || (videoPath ? { mode: 'video', file: videoPath, rel: path.basename(videoPath) } : null);
  if (!t || (t.mode !== 'vo' && t.mode !== 'video')) return { error: '들을 대상이 없다' };
  // 트랙 3B #10(12-12): LLM 귀는 기본으로 끈다 — 켜는 길(환경 · 옵션 · 시험 주입)이 아니면 L0 음향 신호만 재고 네온을 부르지 않는다.
  if (!LLM귀켜짐({ useLlmEar, runAgy, env })) return L0만듣기(t, { gateBin, spawnFn, env, timeoutMs });
  let 구독;
  let 추출방 = null;
  try {
    const 준비 = 청취준비({ 계정, 고르기, model, thinking });
    구독 = 준비.구독;
    const { agy계정, 고른, selectedModel } = 준비;
    const refs = 기준준비(refFiles);
    let 대상들;
    if (t.mode === 'vo') {
      const files = (t.files || []).slice(0, 목소리상한);
      if (!files.length) return { error: '들을 목소리 파일이 없다' };
      대상들 = files.map((f) => ({ id: f.id, path: f.path, rel: f.rel || path.basename(f.path), sha256: sha256(f.path) }));
    } else {
      추출방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-review-'));
      const 뽑은 = path.join(추출방, 'final_mix.wav');
      const a = await (typeof extract === 'function' ? extract : extractAudioWav)(t.file, 뽑은);
      if (a && a.noAudio) return { noAudio: true };
      if (!fs.existsSync(뽑은) || !fs.statSync(뽑은).size) return { error: '소리를 뽑지 못했다' };
      대상들 = [{ id: '최종본', path: 뽑은, rel: t.rel || path.basename(t.file), sha256: sha256(뽑은) }];
    }
    const 크기 = Math.max(1, Math.floor(Number(batchSize)) || BATCH_SIZE);
    const 재시도상한 = Number.isFinite(Number(unreliableRetries)) ? Math.max(0, Math.floor(Number(unreliableRetries))) : 재시도기본;
    const 배치들 = [];
    for (let i = 0; i < 대상들.length; i += 크기) 배치들.push(대상들.slice(i, i + 크기));
    const 계정표 = 고른.집 ? { account: 고른.이름 } : {};
    const 모은 = [];
    const 기준모음 = [];
    let modelVersion = null;
    let 들은수 = 0;
    let 부른수 = 0;
    let 다시들은수 = 0;
    let 확정 = 0;
    let 뒤집힘 = 0;
    let 미확정 = 0;
    const 다시말 = (시도) => (시도 ? `섞는 순서를 바꿔 ${시도 + 1}번 들어도 ` : '');
    // 한 판을 듣고, 기준 자가 검증이 어긋나면 섞는 순서만 바꿔(salt 뒤에 retry-N) 재시도상한까지 다시 듣는다.
    // 회차마다(첫 판과 재시도 모두) 고른 salt의 실제 순서가 피할 순서들(확인 청취는 묶음 판에서 받아들인 판의 순서)이나 이번 부름에서 이미 쓴
    // 순서와 같으면 salt 뒤에 -2 … -8을 붙여 다른 순서를 고른다. 블라인드순서는 기본 순서와만 다름을 보장해서, 같은 순서로 두 번 들어 순서 탓에
    // 되풀이된 오판을 확정하지 않게 하려는 것이다. 겹치지 않으면 salt 이름은 예전 그대로다(보통 배치의 '' · retry-N). 파일이 둘이면 순서가 둘뿐이라 못 피할 수 있다.
    // → { r, p, 까닭(마지막 회차도 어긋났으면 그 글), 시도, salt · 순서(마지막 회차의 것) } | { error, 시도 }
    const 기준맞춰듣기 = async (items, { salt = '', 피할 = [] } = {}) => {
      const 기준있음 = items.some((x) => x.ref || x.matchedRefs);
      const 쓴 = new Set(피할);
      for (let 시도 = 0; ; 시도 += 1) {
        const 바탕salt = 시도 ? `${salt ? `${salt}-` : ''}retry-${시도}` : salt;
        let 이번salt = 바탕salt;
        let 순서 = 섞은순서(items, 이번salt);
        for (let n = 2; n <= 순서피하기상한 && items.length > 1 && 쓴.has(순서); n += 1) {
          이번salt = `${바탕salt}-${n}`;
          순서 = 섞은순서(items, 이번salt);
        }
        쓴.add(순서);
        const r = await 한판듣기({ 구독, agy계정, 고른, selectedModel, model, thinking, timeoutMs, runAgy, items, scriptText: 기준있음 ? '' : scriptText, salt: 이번salt });
        부른수 += 1;
        if (r.error) return { error: r.error, 시도 };
        const p = 파일별판정(r.결과, r.fileMap);
        if (p.error) return { error: p.error, 시도 };
        const 까닭 = 기준검증(p.기준);
        if (!까닭 || 시도 >= 재시도상한) return { r, p, 까닭, 시도, salt: 이번salt, 순서 };
      }
    };
    for (let k = 0; k < 배치들.length; k += 1) {
      const 앞 = 배치들.length > 1 ? `${k + 1}/${배치들.length}번째 배치 — ` : '';
      // 그 배치 대상과 바이트가 같은 기준은 임시방에 다시 넣지 않는다 — 같은 파일 둘이 함께 들리면 A/B 비교 편향으로 하나를 환각 불합격시킨다.
      // 대신 그 대상에 겹친 기준(matchedRefs)을 달아 대상 판정을 그 기준의 판정으로도 대조한다(기대 판정 대조가 빠지지 않게)
      const 대상지문집합 = new Set(배치들[k].map((x) => x.sha256));
      const 배치기준 = refs.filter((x) => !대상지문집합.has(x.sha256));
      const 배치대상 = 배치들[k].map((x) => {
        const 같은기준 = refs.filter((ref) => ref.sha256 === x.sha256).map((ref) => ({ id: ref.id, rel: ref.rel, expect: ref.expect === 'broken' ? 'broken' : 'ok' }));
        return 같은기준.length ? { ...x, matchedRefs: 같은기준 } : x;
      });
      const 배치items = [...배치대상, ...배치기준];
      const b = await 기준맞춰듣기(배치items, { salt: '' });
      if (b.error) return { error: `${앞}${b.error}`.slice(0, 300) };
      if (b.까닭) {
        return { unreliable: `${앞}${다시말(b.시도)}${b.까닭}`.slice(0, 400), 기준결과: b.p.기준, 호출: 부른수, ...(b.시도 ? { 재시도: 다시들은수 + b.시도 } : {}), ...(b.r.modelVersion ? { modelVersion: b.r.modelVersion } : {}), ...계정표 };
      }
      다시들은수 += b.시도;
      // 확인 청취 — 묶어 들은 판의 불합격은 같은 판 불량 기준의 특징이 옮겨 붙은 오판일 수 있어(12-02 m1b · m2b), 그 대상 하나와 기준들만 다시 듣는다.
      // 다시 듣지 못한 대상(error · 기준이 계속 어긋남 · 답에서 빠짐)은 바로 멈추지 않고 미확정으로 적어 둔 채 그 배치의 나머지 불합격도 확인한 뒤 가른다
      // (멈춰 버리면 앞이나 뒤에서 확정한 불합격까지 버려져 12-02부터의 편이 「고칠 것」 대신 「확인할 것」만 받는다).
      const 대상결과 = [];
      const 못한것 = []; // [{ 자리(대상결과 안 칸), x, id, 까닭, c }]
      let 이번확정 = 0;
      for (const x of b.p.대상) {
        const 원래 = x.판정 === '불합격' ? 배치대상.find((y) => y.id === x.id && y.rel === x.파일) : null;
        if (!원래) { 대상결과.push(x); continue; }
        const 확인items = [원래, ...refs.filter((ref) => ref.sha256 !== 원래.sha256)];
        const c = await 기준맞춰듣기(확인items, { salt: `confirm-${원래.id}`, 피할: [b.순서] });
        다시들은수 += c.시도;
        const 다시 = c.p && c.p.대상[0];
        const 못한까닭 = c.error || (c.까닭 && `${다시말(c.시도)}${c.까닭}`) || ((!다시 || 다시.빠짐) && '확인 청취 답에 이 파일 판정이 빠졌다');
        if (못한까닭) { 못한것.push({ 자리: 대상결과.length, x, id: 원래.id, 까닭: 못한까닭, c }); 대상결과.push(x); continue; }
        const 확인칸 = { 확인청취: { 판정: 다시.판정, 자연스러움_10점: 다시.자연스러움_10점, 이유: 다시.이유 }, 묶음판정: { 판정: x.판정, 자연스러움_10점: x.자연스러움_10점 } };
        if (다시.판정 === '불합격') { 이번확정 += 1; 대상결과.push({ ...x, ...확인칸 }); continue; }
        // 판정이 갈렸다 — 「확인」으로 두고 속도 · 음질 · 점수는 따로 들은 판의 값을 써서, 모으기가 과도한 감속 · 기계음을 다시 세지 않게 한다
        뒤집힘 += 1;
        대상결과.push({
          ...x, 판정: '확인', 속도: 다시.속도, 음질: 다시.음질, 자연스러움_10점: 다시.자연스러움_10점,
          이유: `묶어 들은 판은 ${판정점수(x)}, 따로 들은 판은 ${판정점수(다시)} — 판정이 갈려 확인으로 둔다. ${x.이유}`.trim(),
          ...확인칸,
        });
      }
      확정 += 이번확정;
      if (못한것.length && !이번확정) {
        // 확정 없이 다시 듣지 못한 불합격만 남았다 — 불합격으로도 통과로도 치지 않고 멈춘다
        const 기준판 = 못한것.find((m) => m.c.p);
        const mv = (못한것.find((m) => m.c.r && m.c.r.modelVersion) || { c: { r: b.r } }).c.r.modelVersion;
        return {
          unreliable: `${앞}불합격으로 들린 ${못한것.map((m) => m.id).join(', ')}를 따로 다시 들어 확인하지 못했다(${못한것[0].까닭})`.slice(0, 400),
          ...(기준판 ? { 기준결과: 기준판.c.p.기준 } : {}), 호출: 부른수, ...(다시들은수 ? { 재시도: 다시들은수 } : {}), ...(mv ? { modelVersion: mv } : {}), ...계정표,
        };
      }
      // 확정이 있으면 편은 이미 불합격이다 — 다시 듣지 못한 대상은 「확인」으로 남긴다. 속도 · 음질은 묶음 판의 불량 값(과도하게느림 · 기계음왜곡또는깨짐)이면
      // 빈 글(모름)로 지운다: 「약간느림」처럼 낮춰 적으면 듣지 않은 판정을 지어내는 것이고, 그대로 두면 불량()과 모으기가 다시 불합격 표시로 센다. 점수는 묶음 판 값 그대로.
      for (const m of 못한것) {
        미확정 += 1;
        대상결과[m.자리] = {
          ...m.x, 판정: '확인',
          속도: m.x.속도 === '과도하게느림' ? '' : m.x.속도,
          음질: m.x.음질 === '기계음왜곡또는깨짐' ? '' : m.x.음질,
          이유: `묶어 들은 판은 ${판정점수(m.x)}, 따로 다시 들어 확인하지 못했다(${m.까닭})`,
          확인청취: { 판정: null, 못함: m.까닭 },
          묶음판정: { 판정: m.x.판정, 자연스러움_10점: m.x.자연스러움_10점 },
        };
      }
      모은.push(...대상결과);
      기준모음.push(...b.p.기준);
      modelVersion = b.r.modelVersion;
      들은수 += 배치들[k].length;
      if (대상결과.some((x) => x.판정 === '불합격')) break; // 따로 들어도 불합격 — 편 불합격 확정이라 뒤 배치는 부르지 않는다
    }
    return {
      ...모으기(모은, { mode: t.mode, 기준결과: 기준모음, 남은수: 대상들.length - 들은수, 재시도: 다시들은수, 확인청취: { 확정, 뒤집힘, 미확정 } }),
      ...(기준모음.length ? { 기준결과: 기준모음 } : {}),
      호출: 부른수,
      ...(다시들은수 ? { 재시도: 다시들은수 } : {}),
      ...(확정 + 뒤집힘 + 미확정 ? { 확인청취: { 확정, 뒤집힘, ...(미확정 ? { 미확정 } : {}) } } : {}),
      ...(modelVersion ? { modelVersion } : {}),
      ...계정표,
    };
  } catch (e) {
    return { error: String((e && e.message) || e).slice(0, 300) };
  } finally {
    if (추출방 && 구독) { try { 구독.임시방지우기(추출방); } catch { /* 경계 밖은 지우지 않는다 */ } }
  }
}

/* ── 트랙 3B #10(12-12): L0 음향 신호(synk-media-gate) · LLM 귀 기본 끔 ──
 * 네온 귀(한판듣기)는 편마다 agy 구독 호출을 두세 번 쓴다. 기본은 synk-media-gate(media-gate-rs, Rust)로 무음 · 엉킴만 결정론으로 재고,
 * LLM 귀는 SYNK_AUDIO_LLM_EAR=1 · useLlmEar: true · 시험의 runAgy 주입(또는 가짜 agy .js)일 때만 켠다.
 * 실행기가 없거나 실패하면 「통과」로 치지 않는다 — { available: false, fallback: true }이고, 청취 진입점은 그것을 skipped(확인할 것)로 돌린다.
 * Rust 소스는 고치지 않고 설치된 실행기의 기존 서브커맨드(voice-check · audio-rms)만 부른다. */
const L0문턱 = Object.freeze({ 엉킴: 0.35, 엉킨비율: 15, 엉킴최소기본음: 165, 무음dB: -50, 무음비율: 0.9 });

/** 설치된 synk-media-gate 실행 파일 자리(tools/lib/바탕소리관문.js mediaGateBin과 같은 규칙). */
function resolveMediaGateBin(env = process.env) {
  env = env || {};
  if (env.SYNK_MEDIA_GATE_BIN) return path.resolve(env.SYNK_MEDIA_GATE_BIN);
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'SYNK', 'media-gate-rs', 'synk-media-gate.exe');
  }
  const xdg = env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'synk', 'media-gate-rs', 'synk-media-gate');
}

const 가짜agy = (bin) => /\.[cm]?js$/i.test(String(bin || ''));
const 시험환경 = (env) => Boolean((env && env.NODE_TEST_CONTEXT) || process.env.NODE_TEST_CONTEXT);
/**
 * LLM 귀를 켤까 — 환경 SYNK_AUDIO_LLM_EAR=1, 옵션 useLlmEar: true, 시험이 runAgy를 넣은 경우, 또는 node --test 안에서 가짜 agy(.js)를
 * SYNK_AGY_BIN에 준 경우. 운영의 agy가 .js 래퍼(C:/bin/agy.js)여도 시험 밖에서는 확장자만으로 켜지 않고, SYNK_AUDIO_LLM_EAR=0이면 가짜 agy로도 켜지 않는다.
 */
function LLM귀켜짐({ useLlmEar = false, runAgy = null, env = process.env } = {}) {
  if (useLlmEar === true || typeof runAgy === 'function') return true;
  if (env && env.SYNK_AUDIO_LLM_EAR === '1') return true;
  if (env && env.SYNK_AUDIO_LLM_EAR === '0') return false;
  return 시험환경(env) && 가짜agy(env && env.SYNK_AGY_BIN);
}

const 유한 = (v) => typeof v === 'number' && Number.isFinite(v);
const L0못씀 = (reason, 더 = {}) => ({ available: false, fallback: true, reason, ...더 });

/**
 * L0 음향 신호 판정. target = { mode: 'vo', files: [{ id, path, rel }] } | { mode: 'video', file, rel }.
 * vo: voice-check --문턱 0.35 -- <wav들> — 모음 없음(무음 · 말 없음) 또는 엉킨비율 15% 초과(중앙 기본음 165Hz 이상)면 불합격.
 * video: audio-rms -- <file> — 0.25초 칸 dB 가운데 -50dB 아래가 90% 넘으면 무음 불합격.
 * 목소리가 목소리상한보다 많으면 그 크기씩 나눠 모든 파일을 잰다(한 묶음이라도 못 재면 전체를 못 쓴 것으로 본다).
 * timeoutMs는 실행기 한 번의 제한 시간이다.
 * → { available: true, 판정: '통과' | '불합격', 결과: [...], 요약, 엔진 } | { available: false, fallback: true, reason }
 */
function L0음향신호판정(target, { gateBin = null, spawnFn = spawnSync, env = process.env, timeoutMs = 600000 } = {}) {
  try {
    const t = target && typeof target === 'object' ? target : null;
    if (!t || (t.mode !== 'vo' && t.mode !== 'video')) return L0못씀('no_target');
    const bin = gateBin || resolveMediaGateBin(env);
    if (!gateBin && !fs.existsSync(bin)) return L0못씀('media_gate_not_installed');
    const 실행 = (args) => {
      const 제한 = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Math.floor(Number(timeoutMs)) : 600000;
      const r = spawnFn(bin, args, { encoding: 'utf8', windowsHide: true, timeout: 제한, maxBuffer: 16 * 1024 * 1024, env });
      if (!r || r.error) return { 실패: `실행 실패(${(r && r.error && (r.error.code || r.error.message)) || '답 없음'})` };
      if (r.status !== 0) return { 실패: `종료 ${r.status}` };
      try { return { 값: JSON.parse(String(r.stdout || '').trim()) }; } catch { return { 실패: 'JSON 아님' }; }
    };
    if (t.mode === 'vo') {
      const 모두 = Array.isArray(t.files) ? t.files : [];
      if (!모두.length) return L0못씀('no_voice_files');
      const 결과 = [];
      // 목소리상한 크기씩 나눠 끝까지 잰다(앞 묶음만 재고 전체 통과로 치지 않는다).
      for (let 시작 = 0; 시작 < 모두.length; 시작 += 목소리상한) {
        const files = 모두.slice(시작, 시작 + 목소리상한);
        const r = 실행(['voice-check', '--문턱', String(L0문턱.엉킴), '--', ...files.map((f) => f.path)]);
        if (r.실패) return L0못씀(`media_gate_error: ${r.실패}`);
        const list = r.값;
        if (!Array.isArray(list) || list.length !== files.length) return L0못씀('media_gate_bad_output');
        for (let i = 0; i < files.length; i += 1) {
          const m = list[i];
          const id = files[i].id || path.basename(files[i].path);
          if (!m || typeof m !== 'object' || m.파일 !== files[i].path) return L0못씀('media_gate_bad_output');
          if (m.모음없음 === true) { 결과.push({ id, rel: files[i].rel || null, 판정: '불합격', 이유: '말소리(모음)가 잡히지 않는다 — 무음이거나 깨진 소리' }); continue; }
          // 물리 범위: 프레임은 양의 정수, 엉킨비율은 0~100(%), 중앙 기본음은 양수(Hz). 벗어나면 깨진 출력이라 통과로 치지 않는다.
          if (!(Number.isInteger(m.프레임) && m.프레임 > 0) || !유한(m.엉킨비율) || m.엉킨비율 < 0 || m.엉킨비율 > 100
            || !유한(m.중앙기본음) || m.중앙기본음 <= 0) return L0못씀('media_gate_bad_output');
          const 엉킴 = m.엉킨비율 > L0문턱.엉킨비율 && m.중앙기본음 >= L0문턱.엉킴최소기본음;
          결과.push({ id, rel: files[i].rel || null, 판정: 엉킴 ? '불합격' : '통과', 엉킨비율: m.엉킨비율, 중앙기본음: m.중앙기본음,
            ...(엉킴 ? { 이유: `엉킨 프레임 ${m.엉킨비율}%(문턱 ${L0문턱.엉킨비율}%)` } : {}) });
        }
      }
      const 나쁜 = 결과.filter((x) => x.판정 === '불합격');
      return { available: true, 판정: 나쁜.length ? '불합격' : '통과', 결과, 엔진: 'synk-media-gate voice-check',
        요약: 나쁜.length ? `L0 음향 신호: ${나쁜.map((x) => `${x.id} ${x.이유}`).join(' · ')}` : `L0 음향 신호: 목소리 ${결과.length}개 무음 · 엉킴 없음` };
    }
    const r = 실행(['audio-rms', '--', t.file]);
    if (r.실패) return L0못씀(`media_gate_error: ${r.실패}`);
    // r3 GB24: 소리 줄기가 없는 정상 MP4(무음 판본)는 audio-rms가 {"db": null}을 낸다 — 깨진 출력이 아니라 「소리 없음」으로 듣지 않고 넘긴다.
    if (r.값 && typeof r.값 === 'object' && Object.hasOwn(r.값, 'db') && r.값.db === null) {
      return { available: true, noAudio: true, 판정: '통과', 엔진: 'synk-media-gate audio-rms', 결과: [], 요약: 'L0 음향 신호: 소리 줄기 없음' };
    }
    const db = r.값 && Array.isArray(r.값.db) ? r.값.db : null;
    if (!db || !db.length || !db.every(유한)) return L0못씀('media_gate_bad_output');
    const 조용 = db.filter((v) => v < L0문턱.무음dB).length / db.length;
    const 무음 = 조용 > L0문턱.무음비율;
    return { available: true, 판정: 무음 ? '불합격' : '통과', 엔진: 'synk-media-gate audio-rms',
      결과: [{ id: '최종본', rel: t.rel || null, 판정: 무음 ? '불합격' : '통과', 조용비율: Math.round(조용 * 1000) / 1000 }],
      요약: 무음 ? `L0 음향 신호: 소리 칸 ${Math.round(조용 * 100)}%가 ${L0문턱.무음dB}dB 아래(무음)` : 'L0 음향 신호: 소리 있음' };
  } catch (e) {
    return L0못씀(`media_gate_error: ${String((e && e.message) || e).slice(0, 160)}`);
  }
}

/** LLM 귀를 끈 청취 — L0을 쓸 수 있으면 그 판정, 못 쓰면 skipped(확인할 것)로 돌린다. 통과로 꾸미지 않는다. */
function L0만듣기(t, opts) {
  const L0 = L0음향신호판정(t, opts);
  const 꼬리 = { llmEarSkipped: true, reason: 'llm_ear_off_by_default' };
  if (!L0.available) return { skipped: `LLM 귀는 기본으로 꺼져 있고 L0 음향 신호(synk-media-gate)를 못 썼다(${L0.reason})`, L0, ...꼬리 };
  if (L0.noAudio) return { noAudio: true, L0, ...꼬리 };
  // L0은 음량 · 무음(영상) · 무음 · 엉킴(목소리)만 잰다. 감속 · 기계음 왜곡은 재지 않았으니 「없음(false)」이 아니라 미검사(null)로 적는다.
  const 미검사글 = t && t.mode === 'vo' ? 'L0 무음·엉킴만 확인(감속·왜곡은 LLM 귀 꺼짐으로 미검사)' : 'L0 음량·무음만 확인(감속·왜곡은 LLM 귀 꺼짐으로 미검사)';
  return { 판정: L0.판정, 요약: `${L0.요약} · ${미검사글}`, 결과: L0.결과, 과도한_감속: null, 기계음_왜곡: null, 감속왜곡미검사: true,
    발음_깨짐_잡음: L0.판정 === '불합격', 문제구간: [], modelVersion: L0.엔진, L0, ...꼬리 };
}

function 정리(r) {
  const 구간 =Array.isArray(r.문제구간) ? r.문제구간 : [];
  return {
    판정: r.판정,
    // L0만 잰 판은 감속 · 왜곡을 재지 않았다 — false(없음)로 바꾸지 않고 null(미검사)로 남긴다.
    기계음_왜곡: r.감속왜곡미검사 === true ? null : r.기계음_왜곡 === true,
    과도한_감속: r.감속왜곡미검사 === true ? null : r.과도한_감속 === true,
    ...(r.감속왜곡미검사 === true ? { 감속왜곡미검사: true, llmEarSkipped: true } : {}),
    발음_깨짐_잡음: r.발음_깨짐_잡음 === true,
    요약: String(r.요약 || '').replace(/\s+/g, ' ').trim().slice(0, 400),
    문제구간: 구간.filter((x) => x && typeof x === 'object').slice(0, 목소리상한).map((x) => ({ 시각: String(x.시각 || '').slice(0, 40), 종류: String(x.종류 || '').slice(0, 40), 설명: String(x.설명 || '').slice(0, 200) })),
    ...(Array.isArray(r.결과) ? { 결과: r.결과.filter((x) => x && typeof x === 'object').slice(0, 목소리상한 + 2) } : {}),
    ...(Array.isArray(r.기준결과) && r.기준결과.length ? { 기준결과: r.기준결과.filter((x) => x && typeof x === 'object').slice(0, REF_NAMES.length * Math.ceil(목소리상한 / BATCH_SIZE)) } : {}),
    ...(Number.isFinite(r.호출) ? { 호출: r.호출 } : {}),
    ...(Number.isFinite(r.재시도) && r.재시도 > 0 ? { 재시도: r.재시도 } : {}),
    ...(r.확인청취 && typeof r.확인청취 === 'object' && (Number(r.확인청취.확정) || Number(r.확인청취.뒤집힘) || Number(r.확인청취.미확정))
      ? { 확인청취: { 확정: Number(r.확인청취.확정) || 0, 뒤집힘: Number(r.확인청취.뒤집힘) || 0, ...(Number(r.확인청취.미확정) ? { 미확정: Number(r.확인청취.미확정) } : {}) } } : {}),
    ...(r.modelVersion ? { modelVersion: String(r.modelVersion) } : {}),
    ...(r.account ? { account: String(r.account) } : {}),
  };
}

const 구간글 = (list) => {
  const xs = (list || []).filter(Boolean);
  if (!xs.length) return '';
  const 앞 = xs.slice(0, 구간상한).map((x) => `${x.시각} ${x.종류}${x.설명 ? `(${x.설명})` : ''}`.trim()).join(' · ');
  return `${앞}${xs.length > 구간상한 ? ` 외 ${xs.length - 구간상한}곳` : ''}`;
};

// 판정 하나 → 걸림 하나(통과면 null)
function findingFromAudit(bundle, audit, { where = '오디오 청취', mode = (audit && audit.mode) || 'video' } = {}) {
  if (!audit) return null;
  const prep = 예외.펼침((bundle && bundle.prep) || {}, bundle && bundle.판지문);
  const why = typeof prep.오디오청취판단 === 'string' && prep.오디오청취판단.trim() ? prep.오디오청취판단.trim() : '';
  const hard = (편날짜(bundle && bundle.name) || '') >= FIX_FROM && !why;
  const 요약 = audit.요약 ? ` ${audit.요약}` : '';
  const 구간 = 구간글(audit.문제구간);
  const 대상 = mode === 'vo' ? '순수 목소리 wav' : '최종본 소리';
  if (audit.판정 === '불합격') {
    const 플래그 = [audit.기계음_왜곡 && '기계음 왜곡', audit.과도한_감속 && '과도한 감속', audit.발음_깨짐_잡음 && '발음 깨짐·잡음'].filter(Boolean).join(' · ');
    const 꼬리 = why ? ` · 「오디오청취판단」: ${why}` : ' — 의도한 소리면 준비.json 「오디오청취판단」에 까닭';
    return {
      level: hard ? FIX : LOOK, code: 'audio-audit', where,
      message: `AI가 ${대상}를 듣고 불합격으로 판정했다${플래그 ? `(${플래그})` : ''} —${요약}${구간 ? ` 문제 구간: ${구간}.` : ''} speed · atempo 감속 없이 Typecast tempo 0.8~1.0으로 다시 굽고 다시 렌더한다(12-02 유호님 「속도가 너무 늦어지면서 음성이 너무 이상해졌거든」)${꼬리}`,
    };
  }
  if (audit.판정 === '확인') {
    return {
      level: LOOK, code: 'audio-audit-warn', where,
      message: `AI가 ${대상}에서 한 번 더 들어 볼 자리를 짚었다 —${요약}${구간 ? ` 문제 구간: ${구간}.` : ''} 그 자리를 귀로 듣는다`,
    };
  }
  return null;
}

async function audioAuditFindings(bundle, videoFiles, opts = {}) {
  const { save = true, skipAudioAudit = false, scriptText = '', listen = null, extract = null, runAgy = null, 계정 = null, voiceList = null, allowInTest = false, refFiles = null } = opts;
  if (skipAudioAudit === true || process.env.SYNK_오디오청취 === '끔') return [];
  const brand = 브랜드(bundle);
  if (!BRANDS.has(brand)) return [];
  // node --test 안에서는 듣기(listen)나 agy(runAgy)를 주입하지 않으면 바깥(ffmpeg · agy)을 부르지 않는다 — 기존 시험과 CI를 네트워크 없이 둔다
  if (process.env.NODE_TEST_CONTEXT && typeof listen !== 'function' && typeof runAgy !== 'function' && allowInTest !== true) return [];
  const videos = [...new Set(videoFiles || [])].filter((f) => f && fs.existsSync(f));
  if (!videos.length) return [];
  const model = opts.model || 기본모델();
  const 듣기 = typeof listen === 'function' ? listen : defaultListen;
  const cacheFile = path.join(bundle.dir, '게시', CACHE_NAME);
  const cache = 캐시읽기(cacheFile);
  const 바뀐칸 = {};
  const findings = [];
  let targets;
  try { targets = collectAudioTargets(bundle, videos, { voiceList }); } catch (e) {
    return [{ level: LOOK, code: 'audio-audit-failed', where: '오디오 청취', message: `들을 소리를 못 모았다(${String(e.message).slice(0, 160)}) — 목소리를 귀로 듣는다` }];
  }
  if (!targets.length) return [];
  // 양극단 기준 셋 — 모든 판에 블라인드로 섞는다. 기준을 못 읽으면 견줄 소리도 자가 검증도 없어 듣지 않는다(전부 감속된 편을 놓친다)
  let refs;
  let 기준;
  try { refs = 기준준비(refFiles); 기준 = 기준지문(refs); } catch (e) {
    return [{ level: LOOK, code: 'audio-audit-failed', where: '오디오 청취', message: `기준 목소리를 못 읽어 소리를 못 들었다(${String(e.message).slice(0, 200)}) — 목소리를 귀로 듣는다` }];
  }
  for (const target of targets) {
    const vo = target.mode === 'vo';
    const key = vo ? VO_KEY : target.rel;
    const where = vo ? `오디오 청취 순수 목소리 ${target.files.length}개${target.뺀수 ? `(작은 ${target.뺀수}개 뺌)` : ''}` : `오디오 청취 ${path.basename(path.dirname(target.file))}/${path.basename(target.file)}`;
    let sha;
    try { sha = vo ? 목소리지문(target.files) : sha256(target.file); } catch (e) {
      findings.push({ level: LOOK, code: 'audio-audit-failed', where, message: `${vo ? '목소리 파일' : '영상'}을 못 읽어 소리를 못 들었다(${String(e.message).slice(0, 160)}) — 목소리를 귀로 듣는다` });
      continue;
    }
    const hit = cache.파일[key];
    let audit = null;
    if (hit && hit.sha256 === sha && (hit.기준지문 || '') === 기준 && hit.model === model && hit.schemaVersion === SCHEMA_VERSION && 판정들.has(hit.판정)) {
      audit = hit;
    } else {
      let r;
      // r3 GB9: 부르는 쪽의 useLlmEar를 듣기에 그대로 넘긴다(켠 회차가 기본 끔 L0으로 떨어지지 않게).
      try { r = await 듣기({ target, videoPath: vo ? null : target.file, scriptText, brand, extract, runAgy, 계정, model, useLlmEar: opts.useLlmEar === true, refFiles: refs.map((x) => ({ path: x.path, expect: x.expect })) }); } catch (e) { r = { error: String((e && e.message) || e) }; }
      if (r && r.noAudio) continue;
      if (r && r.skipped) {
        findings.push({ level: LOOK, code: 'audio-audit-skipped', where, message: `AI 오디오 청취를 건너뛰었다(${String(r.skipped).slice(0, 160)}) — 목소리가 물먹은 기계음 · 지나친 감속 · 깨짐 없이 들리는지 귀로 듣는다` });
        continue;
      }
      // 자가 검증 실패 — 순서를 바꿔 다시 들어도 정상 기준을 불합격으로 듣거나 불량 기준을 놓친 회차는 편 판정도 믿지 않는다(남기지 않아 다음 검사에서 다시 듣는다)
      if (r && r.unreliable) {
        findings.push({ level: LOOK, code: 'audio-audit-unreliable', where, message: `AI 오디오 청취를 믿을 수 없다(${String(r.unreliable).slice(0, 300)}) — 목소리를 귀로 듣거나 node tools/lib/오디오청취관문.js <편 폴더>로 다시 듣는다` });
        continue;
      }
      if (!r || r.error || !판정들.has(r.판정)) {
        const 까닭 = (r && r.error) || `판정 값을 못 읽었다(${String(r && r.판정).slice(0, 20)})`;
        findings.push({ level: LOOK, code: 'audio-audit-failed', where, message: `AI 오디오 청취를 못 했다(${String(까닭).slice(0, 200)}) — 목소리를 귀로 듣거나 node tools/lib/오디오청취관문.js <편 폴더>로 다시 듣는다` });
        continue;
      }
      audit = 정리(r);
      // 답에서 판정이 빠진 파일이 있으면 그 파일은 듣지 못한 것이다 — 이번 걸림은 내리되 남기지 않아 다음 검사에서 다시 듣는다
      const 빠진파일 = [...(Array.isArray(r.결과) ? r.결과 : []), ...(Array.isArray(r.기준결과) ? r.기준결과 : [])].some((x) => x && x.빠짐);
      // L0만 잰 판(LLM 귀 꺼짐)은 남기지 않는다 — 같은 지문 · 모델 칸에 남기면 LLM 귀를 켰을 때 네온 판정 대신 L0 판정을 다시 쓴다
      if (!빠진파일 && !r.llmEarSkipped) 바뀐칸[key] = { sha256: sha, 기준지문: 기준, model, schemaVersion: SCHEMA_VERSION, mode: target.mode, ...(vo ? { 대상: target.files.map((f) => f.rel) } : {}), 기준: refs.map((x) => x.rel), 시각: kst(), ...audit };
    }
    const f = findingFromAudit(bundle, audit, { where, mode: target.mode });
    if (f) findings.push(f);
  }
  if (Object.keys(바뀐칸).length && save !== false) {
    try { 캐시쓰기(cacheFile, 바뀐칸); } catch (e) {
      findings.push({ level: LOOK, code: 'audio-audit-cache', where: `게시/${CACHE_NAME}`, message: `들은 판정을 못 남겼다(${String(e.message).slice(0, 160)}) — 다음 검사에서 다시 듣는다` });
    }
  }
  return findings;
}

/* ── 단독 진단 ── */

// 편 폴더의 게시/**/video.mp4(깊이 4까지)
function 게시영상(dir) {
  const out = [];
  const walk = (d, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(d, e.name);
      if (e.isDirectory() && depth < 4) walk(f, depth + 1);
      else if (e.isFile() && e.name.toLowerCase() === 'video.mp4') out.push(f);
    }
  };
  walk(path.join(dir, '게시'), 0);
  return out;
}

function 편열기(dir) {
  try { return require('./게시묶음.js').load(dir); } catch { /* 준비.json 없는 폴더 */ }
  let prep = {};
  try { prep = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8').replace(/^﻿/, '')); } catch { /* 없음 */ }
  return { dir, name: path.basename(dir), prep };
}

function 출력(이름, r) {
  const audit = 정리(r);
  const 플래그 = [audit.기계음_왜곡 && '기계음 왜곡', audit.과도한_감속 && '과도한 감속', audit.발음_깨짐_잡음 && '발음 깨짐·잡음'].filter(Boolean);
  console.log(`오디오 청취 · ${이름} · ${audit.판정}${플래그.length ? ` (${플래그.join(' · ')})` : ''} · ${audit.modelVersion || `${기본모델()}-${사고}`}`);
  if (audit.요약) console.log(`  ${audit.요약}`);
  const 줄 = (x, 머리 = '') => console.log(`  · ${머리}${x.id} ${x.판정} (${[x.속도, x.음질, x.자연스러움_10점 != null ? `${x.자연스러움_10점}/10` : ''].filter(Boolean).join(' · ')})${들린글(x)}${x.이유 ? ` — ${x.이유}` : ''}`);
  for (const x of audit.결과 || []) 줄(x);
  for (const x of audit.기준결과 || []) 줄(x, x.expect === 'broken' ? '[불량 기준] ' : '[기준] ');
}

// 단독 진단에서 파일마다 들린 말을 짧게 붙인다(파일이 뒤바뀌었는지 사람이 바로 본다)
const 들린글 = (x) => {
  const s = String((x && x.들린말) || '').trim();
  return s ? ` 「${s.length > 40 ? `${s.slice(0, 40)}…` : s}」` : '';
};

async function main(argv, { listen = defaultListen } = {}) {
  const json = argv.includes('--json');
  const i = argv.indexOf('--대본');
  const 대본파일 = i >= 0 ? argv[i + 1] : null;
  if (i >= 0 && (!대본파일 || 대본파일.startsWith('--'))) { console.error('--대본 뒤에 파일을 준다'); return 2; }
  const 남은 = argv.filter((a, k) => !a.startsWith('--') && !(i >= 0 && k === i + 1));
  const 사용법 = '사용: node tools/lib/오디오청취관문.js <편 폴더 | 파일.wav · .mp3 · .mp4> [--대본 <파일>] [--json]';
  if (남은.length !== 1) { console.error(사용법); return 2; }
  const 대상 = path.resolve(남은[0]);
  if (!fs.existsSync(대상)) { console.error(`없다: ${대상}`); return 2; }
  let scriptText = '';
  if (대본파일) {
    try { scriptText = fs.readFileSync(path.resolve(대본파일), 'utf8'); } catch (e) { console.error(`대본을 못 읽었다: ${e.message}`); return 2; }
  }
  let targets;
  if (fs.statSync(대상).isDirectory()) {
    const bundle = 편열기(대상);
    targets = collectAudioTargets(bundle, 게시영상(대상));
    if (!targets.length) { console.error(`들을 목소리 wav(remotion/public/vo)도 게시 영상(게시/**/video.mp4)도 없다: ${대상}`); return 2; }
  } else if (/\.(wav|mp3)$/i.test(대상)) {
    targets = [{ mode: 'vo', files: [{ id: path.basename(대상, path.extname(대상)), path: 대상, rel: path.basename(대상) }] }];
  } else if (/\.mp4$/i.test(대상)) {
    targets = [{ mode: 'video', file: 대상, rel: path.basename(대상) }];
  } else { console.error(사용법); return 2; }

  const 답들 = [];
  let 불합격수 = 0;
  let 못들음 = 0;
  for (const t of targets) {
    const 이름 = t.mode === 'vo' ? `순수 목소리 ${t.files.length}개${t.뺀수 ? `(작은 ${t.뺀수}개 뺌)` : ''}` : t.rel;
    let r;
    try { r = (await listen({ target: t, scriptText })) || {}; } catch (e) { r = { error: String((e && e.message) || e) }; }
    답들.push({ 대상: 이름, mode: t.mode, ...r });
    if (r.noAudio) { if (!json) console.log(`소리 줄기가 없다 — 듣지 않았다: ${이름}`); continue; }
    if (r.unreliable) {
      if (!json) {
        console.error(`믿을 수 없음 · ${이름}: ${r.unreliable}`);
        for (const x of r.기준결과 || []) console.error(`  · ${x.expect === 'broken' ? '[불량 기준]' : '[기준]'} ${x.id} ${x.판정}${들린글(x)}${x.이유 ? ` — ${x.이유}` : ''}`);
      }
      못들음 += 1;
      continue;
    }
    if (r.error || r.skipped || !판정들.has(r.판정)) { if (!json) console.error(`확인 불가 · ${이름}: ${r.error || r.skipped || '판정 값을 못 읽었다'}`); 못들음 += 1; continue; }
    if (!json) 출력(이름, r);
    if (r.판정 === '불합격') 불합격수 += 1;
  }
  if (json) console.log(JSON.stringify(답들.length === 1 ? 답들[0] : 답들, null, 2));
  // 들은 것 가운데 불합격이 있으면 1(깨진 것은 확실하다), 없고 못 들은 것이 있으면 2, 그 밖은 0
  return 불합격수 ? 1 : 못들음 ? 2 : 0;
}

module.exports = {
  audioAuditFindings, findingFromAudit, defaultListen, collectAudioTargets, summarizeClipResults, extractAudioWav, 지시문, sha256, 목소리지문, main,
  defaultRefFiles, 기준준비, 기준지문, 기준검증, 블라인드순서, 청취준비, 한판듣기,
  resolveMediaGateBin, L0음향신호판정, LLM귀켜짐, L0문턱,
  FIX_FROM, BRANDS, SCHEMA_VERSION, BATCH_SIZE, REF_NAMES, REF_SPECS, CACHE_NAME, VO_KEY, RESPONSE_SCHEMA, 기본모델,
};

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((e) => { console.error('실행 오류:', e.message); process.exitCode = 2; })
    /* agy 묶음 · 남은 핸들이 붙잡더라도 3초 뒤엔 끝낸다(제미나이구독호출.js와 같은 마무리) */
    .finally(() => setTimeout(() => process.exit(), 3_000).unref());
}
