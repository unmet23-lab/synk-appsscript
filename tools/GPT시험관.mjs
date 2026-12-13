#!/usr/bin/env node
/**
 * GPT 시험관 — 낯선 사람 이해 시험의 셋째 시험관(다른 회사 눈, 2026-10-29 유호님 「제안대로 바꿔」).
 * 영상정보.json이 있으면 Pro 구독 아스트라가 무음 첫 3초와 전체 영상을 별개로 본다.
 * 원본은 익명으로 복사하며 --말포함을 줄 때만 대본을 붙인다. 직시청 실패 시 정지 시험으로 넘기지 않는다.
 *
 *   node tools/GPT시험관.mjs <밖 폴더> [--모델 gpt-6.1-sol] [--수준 medium|high|xhigh] [--정지만] [--말포함] [--무음안함]
 *
 * 정지 시험(옛 폴더, --정지만) 전용:
 * - 키 차례 · 넘기기는 tools/lib/오픈AI키.mjs. 키는 찍지 않는다.
 * - 2026-11-03부터 월 API 크레딧은 WORLD 말하기 받아 적기 몫이라(유호님 「openai크레딧은 다른데 쓰지말고 여기에만 써」) 키를 받지 못한다 —
 *   그 자리(종료 3)에서 같은 질문 · 말 · 장면을 구독 경로(`tools/codex계정.js exec`, 셸 · 파일 손대지 않기)로 보내 답을 받는다.
 *   모델은 지정하지 못하고 기록 「키」가 「구독」이다. 구독 계정도 없으면 종료 3. 시험은 SYNK_CODEX_ROTATE로 가짜 codex계정을 준다.
 * - 한 번에 몇 센트(그림 4~8장 + 글). <밖>/답_GPT_기록.json에 모델 · 쓴 키 이름 · 초 · 토큰 · 어림 값 · 보낸 그림을 남긴다.
 * - 시험은 SYNK_OPENAI_BASE로 가짜 서버를 준다(tests/GPT시험관.test.js).
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { 바탕주소, 차례로부르기, 부르기오류 } from './lib/오픈AI키.mjs';
import { 아스트라영상묻기 } from './lib/아스트라영상눈.js';
import { GPT검수 } from './lib/GPT검수모델.js';
import { assertNoSymlinkChain, readJsonSafeSync, sha256FileSync, writeJsonAtomicSync } from './lib/cortex-common.cjs';

const 값표 = { 'gpt-6.1-sol': { 입력: 2e-6, 출력: 10e-6 } };  // 토큰당 USD — tools/learning-blind/providers.mjs와 같은 값
const 사용법 = '사용: node tools/GPT시험관.mjs <낯선이시험 밖 폴더> [--모델 gpt-6.1-sol] [--수준 medium|high|xhigh] [--정지만] [--말포함] [--무음안함]';

function 멈춤(말, 코드 = 2) {
  console.error(`[GPT시험관] ${말}`);
  process.exit(코드);
}

const 인자 = process.argv.slice(2);
let 모델 = 'gpt-6.1-sol';
let 추론 = 'high', 정지만 = false, 말포함 = false, 무음안함 = false;
const 위치 = [];
for (let i = 0; i < 인자.length; i++) {
  if (인자[i] === '--모델') 모델 = 인자[++i] || '';
  else if (인자[i] === '--수준') 추론 = 인자[++i];
  else if (인자[i] === '--정지만') 정지만 = true;
  else if (인자[i] === '--말포함') 말포함 = true;
  else if (인자[i] === '--무음안함') 무음안함 = true;
  else if (인자[i].startsWith('--')) 멈춤(사용법);
  else 위치.push(인자[i]);
}
const 밖 = 위치[0];
if (!밖 || 위치.length !== 1 || !모델 || !['medium', 'high', 'xhigh'].includes(추론)) 멈춤(사용법);
const 질문파일 = path.join(밖, '질문.md');
const 말파일 = path.join(밖, '말.txt');

function 시험재료() {
  if (!fs.existsSync(질문파일)) 멈춤(`질문.md가 없다 — 먼저 node tools/낯선이시험.js로 만든다: ${질문파일}`);
  if (!fs.existsSync(말파일)) 멈춤(`말.txt가 없다: ${말파일}`);
  const 이름들 = fs.readdirSync(밖);
  const 장면 = 이름들.filter((f) => /^정지컷_\d+\.jpg$/i.test(f)).sort();
  const 지난 = 이름들.filter((f) => /^지난\d+_.*\.jpg$/i.test(f)).sort();
  if (!장면.length) 멈춤(`장면 묶음(정지컷_*.jpg)이 없다: ${밖}`);
  return { 장면, 지난 };
}

const 본문 = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
const 해시맞음 = (hash) => typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash);

async function 시청({ 이름, 경로, sha256, 그림들, 글, 오디오필수 }) {
  try {
    return await 아스트라영상묻기({
      영상들: [{ 이름, 경로, sha256 }], 그림들, 글, 오디오필수, 검수설정: { 모델: GPT검수.모델, 추론 },
    });
  } catch (e) {
    // 복사본 해시 불일치 등 임시방 준비 오류는 모듈이 결과를 돌려주기 전에 던진다.
    const 입력오류 = /SHA-256|입력 파일|정지 그림/.test(e.message) || ['ENOENT', 'EISDIR', 'ENOTDIR'].includes(e.code);
    return { 결과: '막힘', 꼴: 입력오류 ? '입력 오류' : '부르기 실패', 첫줄: e.message };
  }
}

function 시청확인(이름, r) {
  if (r.결과 !== '받음') {
    멈춤(`${이름} ${r.꼴}: ${r.첫줄}`, r.꼴 === '계정 없음' ? 3 : r.꼴 === '입력 오류' ? 2 : 1);
  }
}

function 시청기록(이름, r, 기록) {
  fs.writeFileSync(path.join(밖, `${이름}.md`), `${r.답}\n`);
  writeJsonAtomicSync(path.join(밖, `${이름}_기록.json`), {
    모델: GPT검수.모델, 추론, 키: '구독-astra-video', 계정: r.계정, 초: r.초, 어림값USD: 0, 영상시청: true, ...기록,
  });
  console.log(`${r.답}\n[GPT시험관] ${이름}.md · ${GPT검수.모델} · ${r.초}초 · API 크레딧 0`);
}

function 이전답지우기() {
  for (const f of ['답_GPT.md', '답_GPT_기록.json', '답_GPT_무음.md', '답_GPT_무음_기록.json']) {
    fs.rmSync(path.join(밖, f), { force: true });
  }
}

function 영상확인(파일, 해시) {
  const 상태 = fs.statSync(파일);
  if (!상태.isFile() || !상태.size || !해시맞음(해시) || sha256FileSync(파일) !== 해시.toLowerCase()) {
    throw new Error('영상 파일이 비었거나 SHA-256이 다르다');
  }
}

const 일반파일명 = new Set(['대상영상.mp4', '첫3초_무음.mp4', '영상.mp4', '최종.mp4', '최종본.mp4', 'video.mp4', 'final.mp4']);
const 일반줄기 = new Set([
  '영상', '최종', '최종본', '완성', '완성본', '원본', '시안', '클립', '화면', '소리', '무음', '편집', '편집본', '수정', '수정본', '렌더', '시험', '테스트',
  'video', 'final', 'output', 'out', 'render', 'draft', 'clip', 'sample', 'test', 'master', 'main', 'cut',
]);

// 현재 경로와 실제 경로는 공백까지 포함해 지운다. 옮겨 온 질문의 그림은 파일명으로 식별한다.
function 익명질문(글, 원본, 대본허용 = false) {
  const 폴더들 = new Set([path.resolve(밖), fs.realpathSync.native(밖)]);
  for (const 폴더 of 폴더들) {
    const 접두 = 폴더.split(/[\\/]/).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[/\\\\]');
    글 = 글.replace(new RegExp(접두 + '[/\\\\](?:무음블라인드[/\\\\])?(?=정지컷_|지난\\d+_|첫3초_)', 'gi'), '');
  }
  // 절대 경로는 공백이 있는 옛 폴더도 처리한다. 상대 경로는 공백 앞의 질문 문구를 보존한다.
  글 = 글.replace(/(?:(?:[A-Za-z]:)?[/\\][^\r\n"'`<>·*?]*|[^\s"'`<>·()*?]+)[/\\](정지컷_\d+\.jpg|지난\d+_[^/\\\s·`'"]+\.jpg|첫3초_(?:작은)?시트\.jpg)/gi, '$1');
  const 소문자 = 글.toLowerCase();
  const 경로남음 = /\b[A-Za-z]:[\\/]/.test(글)
    || /[^\s\\]+\\[^\s\\]+/.test(글)
    || /(?:^|[\s"'`(<:=])(?:\.{1,2}|~)\/\S/.test(글)
    || /(?:^|[\s"'`(<:=])\/(?:Users|home|tmp|var|mnt|etc|opt|private|root|Volumes)\/\S/i.test(글)
    || /(?:\.tmp|docs|마케팅|낯선이시험|무음블라인드)\/[^\s"'`<>·)]+/i.test(글)
    || /[\\/](?:정지컷_\d+|지난\d+_[^/\\\s]+|첫3초_[^\s/\\]+)\.jpg/i.test(글)
    || [...폴더들].some(폴더 => 소문자.includes(폴더.toLowerCase()));
  if (경로남음) throw new Error('질문에 로컬 경로 잔존');
  if (!대본허용 && /말\.txt/i.test(글)) throw new Error('질문에 말.txt 참조 잔존');

  const 이름 = path.basename(원본).toLowerCase();
  const 줄기 = path.parse(이름).name;
  const 고유제목 = 줄기.length > 2 && !/^\d+$/.test(줄기) && !일반줄기.has(줄기);
  if (!일반파일명.has(이름) && (소문자.includes(이름) || (고유제목 && 소문자.includes(줄기)))) {
    throw new Error('질문에 원본 파일명 노출');
  }
  return 글;
}

async function 무음시험(b, 원본영상) {
  const 시트들 = [['첫3초_시트.jpg', '첫3초_무음_시트.jpg'], ['첫3초_작은시트.jpg', '첫3초_작은화면.jpg']];
  if (b.dir !== '무음블라인드' || b.video !== '첫3초_무음.mp4' || b.prompt !== '첫3초_무음_질문.md'
      || !시트들[0].includes(b.sheet) || !시트들[1].includes(b.smallSheet)) {
    throw new Error('첫 3초 무음 재료의 이름이 잘못됐다');
  }
  const 실제밖 = fs.realpathSync.native(밖);
  const 파일 = (f) => {
    const p = path.resolve(실제밖, b.dir, f);
    assertNoSymlinkChain(실제밖, p);
    return p;
  };
  const 경로 = 파일(b.video);
  영상확인(경로, b.videoSha256);
  // 기존 관문의 두 시트는 원래 이름을 유지한다. 별도의 임시방에서만 첨부 이름과 질문의 참조를 맞춘다.
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'stranger-blind-'));
  try {
    let 질문 = 본문(파일(b.prompt)).replace('이 질문 파일과 같은 폴더(무음블라인드)에 있는 아래 그림 두 장만 Read 도구로 열어 보고', '무음 영상과 첨부 그림만 보고');
    const 그림들 = [];
    for (const [이름, 기존] of 시트들) {
      질문 = 질문.replaceAll(기존, 이름);
      const 원본 = fs.existsSync(파일(이름)) ? 파일(이름) : 파일(기존);
      const 상태 = fs.statSync(원본, { throwIfNoEntry: false });
      if (!상태?.isFile() || !상태.size) throw new Error('첫 3초 무음 시트 재료가 없다');
      const 사본 = path.join(방, 이름);
      fs.copyFileSync(원본, 사본);
      그림들.push(사본);
    }
    const 질문본문 = 익명질문(질문, 원본영상);
    const 글 = `작업 폴더의 첫3초_무음.mp4를 video_understanding 도구로 직접 시청하고, 첨부된 첫3초_시트.jpg · 첫3초_작은시트.jpg를 함께 확인해 아래 질문에 답해라. 셸이나 파일 수정은 쓰지 마라.\n\n${질문본문}`;
    return await 시청({ 이름: b.video, 경로, sha256: b.videoSha256, 그림들, 글, 오디오필수: false });
  } finally {
    fs.rmSync(방, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function 영상시험(file) {
  이전답지우기();
  const { 장면, 지난 } = 시험재료();
  const v = readJsonSafeSync(file);
  if ((v.schema != null && v.schema !== 'synk-stranger-video/v1') || !path.isAbsolute(v.videoPath) || typeof v.hasAudio !== 'boolean') {
    throw new Error('원본 영상 또는 오디오 정보가 잘못됐다');
  }
  영상확인(v.videoPath, v.videoSha256);
  const 그림 = [...장면, ...지난];
  const 머리 = `작업 폴더의 대상영상.mp4를 video_understanding 도구로 처음부터 끝까지${v.hasAudio ? ' 화면과 오디오를 모두 켜고' : ''} 실제로 시청한 뒤, 첨부된 그림(${그림.join(', ')})을 순서대로 함께 확인해 답해라. 셸이나 파일 수정은 쓰지 마라.`;
  const 질문 = 본문(질문파일).replace('아래 파일만 Read 도구로 열어 보고', '영상과 첨부 자료만 보고');
  const 안내 = 말포함 ? '- 들리는 말: 아래에 붙인 대본을 참고한다.'
    : `- 들리는 말과 소리: 작업 폴더의 대상영상.mp4에 실제 음성과 배경음악·효과음이 그대로 들어 있다(대본 글은 주지 않으니 처음 보는 시청자처럼 실제로 듣고 답한다${v.hasAudio ? '' : ' — 이 영상은 오디오 트랙이 없는 무음 영상이다'}).`;
  // 대본 참조 줄은 통째로 교체한다. 고정 안내와 머리말은 제목 검사에 넣지 않는다.
  const 부분들 = 질문.split(/^- 들리는 말:.*$/gm);
  if (!말포함 && 부분들.length === 1) throw new Error('질문의 들리는 말 줄을 찾지 못했다');
  const 질문본문 = 부분들.map(부분 => 익명질문(부분, v.videoPath, 말포함)).join(안내);
  let 글 = `${머리}\n\n${질문본문}`;
  if (말포함) 글 += `\n\n[말.txt]\n${본문(말파일)}`;

  const 무음시청 = v.silentBlind != null && !무음안함;
  const 무음답 = 무음시청 ? await 무음시험(v.silentBlind, v.videoPath) : null;
  if (무음시청) 시청확인('답_GPT_무음', 무음답);
  const r = await 시청({
    이름: '대상영상.mp4', 경로: v.videoPath, sha256: v.videoSha256, 그림들: 그림.map(f => path.resolve(밖, f)),
    글, 오디오필수: v.hasAudio,
  });
  시청확인('답_GPT', r);
  try {
    if (무음시청) 시청기록('답_GPT_무음', 무음답, { videoSha256: v.silentBlind.videoSha256, 오디오시청: false, 말포함: false });
    시청기록('답_GPT', r, { 오디오시청: v.hasAudio, 말포함, videoSha256: v.videoSha256, 무음시청, 장면, 지난 });
  } catch (e) {
    이전답지우기();
    throw e;
  }
}

const 정보파일 = path.join(밖, '영상정보.json');
if (!정지만 && fs.existsSync(정보파일)) {
  try { await 영상시험(정보파일); } catch (e) { 멈춤(`영상정보.json 또는 시험 재료 오류: ${e.message}`); }
  process.exit(0);
}

const { 장면, 지난 } = 시험재료();
const 질문 = fs.readFileSync(질문파일, 'utf8').replace(/^﻿/, '').trim();
const 말 = fs.readFileSync(말파일, 'utf8').replace(/^﻿/, '').trim();
const 안내 = '(이 시험은 파일을 여는 도구 없이 치른다. 질문에 적힌 파일은 아래에 파일 이름과 함께 그대로 붙였다 — 「Read 도구로 열어 보고」는 붙인 것을 보라는 뜻이다. 그림은 붙인 순서가 질문에 적힌 순서다.)';
const 그림칸 = (f) => [
  { type: 'input_text', text: `[${f}]` },
  { type: 'input_image', image_url: `data:image/jpeg;base64,${fs.readFileSync(path.join(밖, f)).toString('base64')}`, detail: 'high' },
];
const 내용 = [
  { type: 'input_text', text: `${안내}\n\n${질문}` },
  { type: 'input_text', text: `[말.txt]\n${말}` },
  ...장면.flatMap(그림칸),
  ...지난.flatMap(그림칸),
];
const 요청몸 = () => ({
  주소: `${바탕주소()}/responses`,
  몸: JSON.stringify({ model: 모델, store: false, reasoning: { effort: 'low' }, max_output_tokens: 3000, input: [{ role: 'user', content: 내용 }] }),
  json: true,
});

/* 구독 경로 — 같은 질문 · 말을 표준입력으로, 장면 · 지난 그림을 붙인 순서대로 -i로 준다. 답은 마지막 메시지(-o) 그대로 */
async function 구독시험(API까닭) {
  const 그림들 = [...장면, ...지난];
  const 글 = 'Do not run any shell commands, do not open, create or edit any files and do not use any tools. Answer only from the text '
    + `and images in this message.

(첨부 그림은 이 순서로 붙였다: ${그림들.join(', ')})
${안내}

${질문}

[말.txt]
${말}`;
  const 작업 = fs.mkdtempSync(path.join(os.tmpdir(), 'gpt-examiner-sub-'));
  const 답파일 = path.join(작업, 'last.txt');
  const 돌림 = process.env.SYNK_CODEX_ROTATE || path.join(path.dirname(fileURLToPath(import.meta.url)), 'codex계정.js');
  const 인자 = [돌림, 'exec', '--skip-git-repo-check', '-C', 작업, '-s', 'read-only', ...그림들.flatMap((f) => ['-i', path.resolve(밖, f)]), '-o', 답파일, '-'];
  const 시작 = Date.now();
  const r = await new Promise((resolve) => {
    const c = spawn(process.execPath, 인자, { timeout: 15 * 60 * 1000 });
    let 로그 = '';
    c.stdout.on('data', (d) => { 로그 += d; });
    c.stderr.on('data', (d) => { 로그 += d; });
    c.on('error', (e) => resolve({ code: 1, 로그: `${로그}
${e.message}` }));
    c.on('close', (code) => resolve({ code, 로그 }));
    c.stdin.end(글);
  });
  const 초 = Math.round((Date.now() - 시작) / 1000);
  if (r.code === 3) 멈춤(`API 크레딧을 쓰지 않아 구독 경로로 넘겼지만 쓸 수 있는 구독 계정도 없다(codex계정 종료 3 — node tools/codex계정.js로 본다). API: ${API까닭}`, 3);
  const 답글 = fs.existsSync(답파일) ? fs.readFileSync(답파일, 'utf8').trim() : '';
  if (r.code !== 0 || !답글) 멈춤(`구독 경로에서 답을 받지 못했다(종료 ${r.code}): ${(답글 || r.로그).slice(-400)}`, 1);
  fs.writeFileSync(path.join(밖, '답_GPT.md'), `# GPT 시험관 답 · 구독(Codex) · ${new Date().toISOString()}

${답글}
`);
  fs.writeFileSync(path.join(밖, '답_GPT_기록.json'), `${JSON.stringify({ 모델: '구독(Codex — 모델 지정 못함)', 키: '구독', 초, 어림값USD: 0, API넘긴까닭: API까닭, 장면, 지난 }, null, 2)}
`);
  console.log(답글);
  console.log(`
[GPT시험관] ${path.join(밖, '답_GPT.md')} · 구독(Codex) · ${초}초 · API 크레딧 0`);
}

let 결과;
try {
  결과 = await 차례로부르기(요청몸, { 알림: (m) => console.error(`[GPT시험관] ${m}`), 제한ms: 5 * 60 * 1000 });
} catch (e) {
  if (e instanceof 부르기오류 && e.코드 === 3) {
    console.error(`[GPT시험관] API 크레딧을 쓰지 않고 구독 경로(Codex)로 묻는다: ${e.message}`);
    await 구독시험(e.message);
    process.exit(0);
  }
  if (e instanceof 부르기오류) 멈춤(e.message, e.코드);
  throw e;
}
const { 답, 요청, 초, 쓴키 } = 결과;
const 글들 = [];
if (typeof 답.output_text === 'string' && 답.output_text.trim()) 글들.push(답.output_text);
else for (const item of 답.output || []) if (item.type === 'message') for (const c of item.content || []) if (c.type === 'output_text') 글들.push(c.text);
const 답글 = 글들.join('\n').trim();
if (!답글) 멈춤(`글 답이 비었다(요청 ${요청})`, 1);

const u = 답.usage || {};
const 값 = 값표[모델];
const 어림 = 값 ? Number(((u.input_tokens ?? 0) * 값.입력 + (u.output_tokens ?? 0) * 값.출력).toFixed(4)) : null;
fs.writeFileSync(path.join(밖, '답_GPT.md'), `# GPT 시험관 답 · ${모델} · ${new Date().toISOString()}\n\n${답글}\n`);
fs.writeFileSync(path.join(밖, '답_GPT_기록.json'), `${JSON.stringify({ 모델, 키: 쓴키, 초, 요청, 사용: u, 어림값USD: 어림, 장면, 지난 }, null, 2)}\n`);
console.log(답글);
console.log(`\n[GPT시험관] ${path.join(밖, '답_GPT.md')} · ${모델} · 키 ${쓴키} · ${초}초 · 어림 ${어림 == null ? '?' : `$${어림}`} · 요청 ${요청}`);
