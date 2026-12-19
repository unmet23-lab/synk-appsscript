#!/usr/bin/env node
/**
 * 4화와 5화 소리 굽기(2026-12-19). 3화 도구(experiences/drama/qa/3화재생-20261217/목소리/굽기.mjs)를 두 화에 맞게 고쳤다.
 * 4화 61줄과 5화 78줄을 일레븐랩스 공식 API로 굽고, 줄마다 자르고, 전화 줄은 전화 음질로, 유리벽 너머 줄은 멀리서 들리게 거르고,
 * 크기를 3화에 맞추고, 받아 적어 대본과 대 본 뒤 s1/소리/에 놓는다.
 *
 *   node 굽기.mjs                               굽지 않는다. 역마다 굽는 글과 드는 크레딧 어림을 보여 준다
 *   node 굽기.mjs --후보 [--역 ep04-doctor]      굽지 않는다. 새 역 후보에게 읽힐 글과 드는 크레딧 어림을 보여 준다
 *   node 굽기.mjs --후보 --실행 [--역 …]         후보에게 그 역의 줄을 읽혀 재고 후보표를 쓴다(.tmp/drama-ep04-05-voices/후보/<머리>/)
 *   node 굽기.mjs --실행 [--역 ep04-jung,…]      굽고 자르고 대 보고 놓는다(기본은 목소리가 정해진 모든 역)
 *
 *   --화 4|5                 그 화의 역만(--역이 없을 때)
 *   --판 b                   한 번 더 굽는다(기본 a). 받은 판은 다시 내지 않으니, 새로 듣고 싶으면 다른 이름을 준다
 *   --고름 2=b,3=b           놓을 때 그 줄만 다른 판에서 가져온다. 역 하나일 때만 쓴다
 *   --줄 6,11                한 줄씩 굽는 역(모범 읽기)에서 그 줄만 이 판으로 굽는다. 놓을 때는 --고름으로 고른다
 *   --후보판                 배역표의 목소리가 후보 시험 때 같은 글로 구운 판이 있으면 다시 굽지 않고 그 판을 이 역의 판으로 쓴다
 *   --놓을곳 <폴더>          시험할 때만. 기본은 experiences/drama/s1/소리
 *   --상한 <크레딧>          이번 실행에서 새로 낼 글의 어림값이 이를 넘으면 아무것도 내지 않는다(기본 1500)
 *   --계획만                 굽기까지만 하고 자르기 계획 파일의 자리를 찍는다
 *
 * - 받은 소리와 기록은 저장소의 .tmp/drama-ep04-05-voices/에 남는다(git 밖). 중간에 끊겨도 다시 돌리면 받은 판은 다시 내지 않는다.
 * - 줄 하나라도 대본과 다르게 들리면 그 역은 아무것도 놓지 않고 4로 끝난다. 「--판 b --고름 <줄>=b」로 그 줄만 바꾼다.
 * - 자르기와 받아쓰기는 공용 GPU 줄 안에서 부르면 GPU로 돈다: python <공용차례>/차례.py gpu 돌리기 <이름> "<할 일>" -- node 굽기.mjs --실행
 * - 열쇠는 ~/SYNK_보안/elevenlabs.txt에서 읽고 찍지 않는다. 쓴 크레딧은 응답 머리의 character-cost를 작업 폴더의 크레딧.json에 모은다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recordings as 사화줄 } from '../../../pilot/story/recordings-ep04.mjs';
import { recordings as 오화줄 } from '../../../pilot/story/recordings-ep05.mjs';
import { 배역, 후보, 읽기글, 대화설정, 한줄설정, 이어읽기, 한줄씩, 굽는글, 줄맞추기, 부름단위 } from './배역.mjs';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 뿌리 = path.resolve(여기, '../../../../..');
const 모델 = 'eleven_v4';
const 만든날 = '2026-12-19';
// 글자당 크레딧(꼬리표 포함). 2화가 공식 API로 40줄을 구우며 쓴 값이다(docs/일레븐랩스_기능표.md 값 잣대). 3화도 이 값 안에서 썼다.
const 글자당 = 0.44;
// 크기: 2화와 3화 녹음을 같은 자로 잰 가운데값(대사 −18.5, 모범 읽기 −19.1 LUFS). 유리벽 너머나 수화기 너머 멀리서 들리는 줄은 4dB 작게 둔다(3화 리더 전화 줄과 같은 값).
const 크기 = { 대화: -18.5, 한줄: -19.1, 멀리: -22.5 };
const 멈춤 = (말, 값 = 1) => { console.error(`[굽기] ${말}`); process.exit(값); };

// ── 인자 ──
const 인자 = process.argv.slice(2);
const 받는것 = { '--실행': 0, '--후보': 0, '--후보판': 0, '--계획만': 0, '--역': 1, '--화': 1, '--판': 1, '--고름': 1, '--줄': 1, '--놓을곳': 1, '--상한': 1 };
const 고른 = {};
for (let i = 0; i < 인자.length; i += 1) {
 const 개수 = 받는것[인자[i]];
 if (개수 === undefined) 멈춤(`모르는 인자: ${인자[i]}`, 2);
 if (개수 && (!인자[i + 1] || 인자[i + 1].startsWith('--'))) 멈춤(`${인자[i]} 뒤에 값이 없다`, 2);
 고른[인자[i]] = 개수 ? 인자[(i += 1)] : true;
}
const 후보모드 = Boolean(고른['--후보']);
const 정함 = (머리) => (배역[머리].묶음 ? 배역[머리].묶음.every((g) => g.id) : Boolean(배역[머리].id));
const 화 = 고른['--화'];
if (화 && !['4', '5'].includes(화)) 멈춤('--화는 4나 5다', 2);
const 기본역 = (후보모드 ? Object.keys(후보) : Object.keys(배역).filter(정함)).filter((머리) => !화 || 머리.startsWith(`ep0${화}-`));
const 역들 = [...new Set((고른['--역'] || 기본역.join(',')).split(',').map((s) => s.trim()).filter(Boolean))];
if (!역들.length) 멈춤('굽을 역이 없다', 2);
for (const 머리 of 역들) {
 if (!Object.hasOwn(배역, 머리)) 멈춤(`모르는 역: ${머리}. 쓸 수 있는 이름: ${Object.keys(배역).join(', ')}`, 2);
 if (후보모드 && !후보[머리]) 멈춤(`${머리}는 후보를 견주는 역이 아니다(${Object.keys(후보).join(', ')})`, 2);
 if (!후보모드 && !정함(머리)) 멈춤(`${머리}의 목소리가 아직 정해지지 않았다. 먼저 --후보로 견주고 배역.mjs에 적는다`, 2);
}
const 판이름 = 고른['--판'] || 'a';
if (!/^[a-z0-9]{1,12}$/.test(판이름)) 멈춤('판 이름은 영어 소문자와 숫자로 적는다', 2);
if ((고른['--고름'] || 고른['--줄']) && 역들.length !== 1) 멈춤('--고름과 --줄은 --역 하나와 함께 쓴다', 2);
const 바꿈 = new Map((고른['--고름'] || '').split(',').filter(Boolean).map((s) => { const m = /^(\d+)=([a-z0-9]{1,12})$/.exec(s.trim()); if (!m) 멈춤(`--고름은 7=b 꼴로 적는다: ${s}`, 2); return [Number(m[1]), m[2]]; }));
const 굽을줄 = 고른['--줄'] ? new Set(고른['--줄'].split(',').map((s) => Number(s.trim()))) : null;
if (굽을줄 && 배역[역들[0]].길 !== '한줄') 멈춤('--줄은 한 줄씩 굽는 역에만 쓴다', 2);
const 상한 = Number(고른['--상한'] || 1500);
if (!(상한 > 0)) 멈춤('--상한은 양수다', 2);
const 놓을곳 = path.resolve(고른['--놓을곳'] || path.join(뿌리, 'experiences/drama/s1/소리'));
const 작업 = path.join(뿌리, '.tmp', 'drama-ep04-05-voices');

// ── 줄과 값 ──
const 모든줄 = { ep04: 사화줄(), ep05: 오화줄() };
/** 머리(ep04-harin)의 줄. 녹음 목록의 head는 화 앞머리가 없다. */
function 줄들(머리) {
 const [, 화머리, head] = /^(ep0\d)-(.+)$/.exec(머리);
 const 줄 = 모든줄[화머리].filter((r) => r.head === head);
 for (const r of 줄) if (!r.file.startsWith(`${머리}-`)) 멈춤(`녹음 목록의 파일 이름이 머리와 다르다: ${r.file}`);
 return 줄;
}
const 어림 = (글) => 글.reduce((n, g) => n + g.text.length, 0) * 글자당;
const 안전이름 = (s) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

// 녹음 목록에 있는 줄이 모두 배역표에 있는지(빠진 역이 없는지) 먼저 본다.
for (const [화머리, 줄] of Object.entries(모든줄)) for (const r of 줄) {
 const 머리 = `${화머리}-${r.head}`;
 if (!배역[머리]) 멈춤(`녹음 목록의 ${r.file}에 맞는 역이 배역표에 없다(${머리})`);
}

function 보여주기() {
 let 합 = 0;
 for (const 머리 of 역들) {
  const 역 = 배역[머리], 줄 = 줄들(머리);
  let 글들;
  if (역.길 === '대화') 글들 = 부름단위(머리, 줄).flatMap((u) => 이어읽기(머리, u.줄들, u.id || 후보[머리]?.find((h) => (h.묶음 ?? 0) === Number((u.키 || 'g0').slice(1)))?.id));
  else 글들 = 한줄씩(머리, 줄);
  const 값 = 어림(글들); 합 += 값;
  console.log(`\n${역.역}(${머리}) · ${역.이름 || (역.묶음 ? 역.묶음.map((g) => g.이름 || '미정').join(', ') : '미정')} · ${역.길} · ${줄.length}줄 · 한 판에 약 ${값.toFixed(0)}크레딧`);
  const 차례글 = new Map(); let k = 0;
  for (const u of 역.길 === '대화' ? 부름단위(머리, 줄) : [{ 줄들: 줄 }]) for (const l of u.줄들) 차례글.set(l.n, 글들[k++].text.replace(' [long pause]', ''));
  for (const l of 줄) console.log(`  ${l.file}${l.phone ? ' (전화)' : ''}${l.far ? ' (멀리)' : ''}${l.kind === 'reask' ? ' (되묻기)' : ''}  ${차례글.get(l.n)}`);
 }
 console.log(`\n한 판 합계 약 ${합.toFixed(0)}크레딧`);
}

/** 후보가 읽을 줄: 묶음이 있는 역이면 그 묶음의 줄만. */
const 후보줄 = (머리, 후) => { const 줄 = 줄들(머리); 줄맞추기(머리, 줄); const g = 배역[머리].묶음?.[후.묶음 ?? -1]; return g ? 줄.filter((l) => g.번호.includes(l.n)) : 줄; };
const 후보칸 = (머리, 후) => `후보_${머리}_${안전이름(후.이름)}`;

function 후보보여주기() {
 let 합 = 0;
 for (const 머리 of 역들) for (const 후 of 후보[머리]) {
  const 글 = 이어읽기(머리, 후보줄(머리, 후), 후.id), 칸 = 후보칸(머리, 후);
  const 값 = 기록[칸] ? 0 : 어림(글); 합 += 값;
  console.log(`${배역[머리].역}${후.묶음 !== undefined ? `(${배역[머리].묶음[후.묶음].사람})` : ''} 후보 ${후.이름}(${후.id}) · ${기록[칸] ? '이미 받음' : `약 ${값.toFixed(0)}크레딧`}`);
 }
 console.log(`새로 낼 값 약 ${합.toFixed(0)}크레딧`);
}

// ── 공식 API ──
const 열쇠 = () => fs.readFileSync(path.join(os.homedir(), 'SYNK_보안', 'elevenlabs.txt'), 'utf8').trim().split(/\s+/).pop();
const 값읽기 = (머리) => Number(머리.get('character-cost') ?? 머리.get('x-character-count')) || null;
function 크레딧적기(일, 값) {
 const 파일 = path.join(작업, '크레딧.json');
 const 장부 = fs.existsSync(파일) ? JSON.parse(fs.readFileSync(파일, 'utf8')) : [];
 장부.push({ 때: new Date().toISOString(), 일, 크레딧: 값 });
 fs.writeFileSync(`${파일}.tmp`, JSON.stringify(장부, null, 1)); fs.renameSync(`${파일}.tmp`, 파일);
}
/** 처음 부르는 공유 목소리는 409를 낼 수 있다. 잠깐 쉬었다 두 번까지 다시 낸다. */
async function 보내기(주소, 몸) {
 for (let 번 = 0; ; 번 += 1) {
  const 답 = await fetch(주소, { method: 'POST', headers: { 'xi-api-key': 열쇠(), 'content-type': 'application/json' }, body: JSON.stringify(몸) });
  if (답.ok) return 답;
  const 글 = (await 답.text()).slice(0, 300);
  if ((답.status === 409 || 답.status === 429 || 답.status >= 500) && 번 < 2) { console.error(`[굽기] ${답.status}, ${5 * (번 + 1)}초 뒤 다시 낸다`); await new Promise((r) => setTimeout(r, 5000 * (번 + 1))); continue; }
  멈춤(`공식 API 실패 ${답.status}: ${글}`);
 }
}
async function 대화굽기(글, 파일, 일) {
 const 답 = await 보내기('https://api.elevenlabs.io/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_192', { inputs: 글, model_id: 모델, language_code: 'ko', settings: 대화설정 });
 const 몸 = await 답.json(), 값 = 값읽기(답.headers);
 크레딧적기(일, 값);
 fs.writeFileSync(`${파일}.tmp`, Buffer.from(몸.audio_base64, 'base64')); fs.renameSync(`${파일}.tmp`, 파일);
 const 줄 = [...몸.voice_segments].sort((a, b) => a.dialogue_input_index - b.dialogue_input_index);
 return { 경계: 줄.map((s) => [s.start_time_seconds, s.end_time_seconds]), 크레딧: 값 };
}
async function 한줄굽기(입력, 파일, 일) {
 const 답 = await 보내기(`https://api.elevenlabs.io/v1/text-to-speech/${입력.voice_id}?output_format=mp3_44100_192`, { text: 입력.text, model_id: 모델, language_code: 'ko', voice_settings: 한줄설정 });
 const 값 = 값읽기(답.headers);
 크레딧적기(일, 값);
 fs.writeFileSync(`${파일}.tmp`, Buffer.from(await 답.arrayBuffer())); fs.renameSync(`${파일}.tmp`, 파일);
 return 값;
}

// ── 기록 ──
fs.mkdirSync(작업, { recursive: true });
const 기록파일 = path.join(작업, '기록.json');
const 기록 = fs.existsSync(기록파일) ? JSON.parse(fs.readFileSync(기록파일, 'utf8')) : {};
const 저장 = () => { fs.writeFileSync(`${기록파일}.tmp`, JSON.stringify(기록, null, 1)); fs.renameSync(`${기록파일}.tmp`, 기록파일); };
const 같은글 = (칸, 글) => JSON.stringify(기록[칸]?.글) === JSON.stringify(글);
/** 역마다의 계획을 모아 한 번에 자른다. 받아쓰기 모델을 여는 일이 가장 오래 걸려서 역마다 따로 부르지 않는다. */
function 자르기부르기(계획들) {
 const 계획파일들 = 계획들.map((계획) => {
  const 파일 = path.join(작업, `계획_${계획.머리}${계획.모드 === '후보' ? '_후보' : ''}.json`);
  fs.writeFileSync(파일, JSON.stringify(계획, null, 1));
  return 파일;
 });
 if (고른['--계획만']) { console.log(계획파일들.join('\n')); return 0; }
 const r = spawnSync('python', ['-X', 'utf8', path.join(여기, '줄자르기.py'), ...계획파일들], { stdio: ['ignore', 'inherit', 'inherit'] });
 if (r.error) 멈춤(`파이썬을 부르지 못했다: ${r.error.message}`);
 return r.status;
}
/** 받아 적은 글과 견줄 글: 대본 글에 숫자와 로마자를 푼 읽기글만 풀어 넣은 것(한글끼리 바꾼 읽기글은 넣지 않는다). */
function 견줄글(머리, l) {
 let 글 = l.text;
 for (const [대본, 읽기] of 읽기글[머리]?.[l.n] || []) if (/[0-9A-Za-z]/.test(대본)) 글 = 글.replace(대본, () => 읽기);
 return 글;
}
const 줄계획 = (머리, l, 판) => {
 const 역 = 배역[머리], 멀리 = Boolean(l.far);
 const 단위 = 역.묶음 ? 역.묶음.find((g) => g.번호.includes(l.n)) : null;
 return {
  번호: l.n, 말: l.text, 읽기: 굽는글(머리, l, { 꼬리표없이: true }), 견줄: 견줄글(머리, l), 되묻기: l.kind === 'reask', 파일: l.file, 판,
  전화: Boolean(l.phone), 멀리, 빠르게: 역.빠르게?.[l.n] || 1, 허용: 역.받아쓰기허용?.[l.n]?.글 || [], 허용까닭: 역.받아쓰기허용?.[l.n]?.까닭 || null,
  일부러틀림: Boolean(l.wrong), id: l.id || null, 크기: 멀리 ? 크기.멀리 : 크기[역.길],
  ...(단위 ? { 사람: 단위.사람, 목소리: `${단위.이름} ${단위.id}` } : {}),
 };
};

// ── 후보 견주기 ──
async function 후보견주기() {
 let 낼값 = 0;
 const 할일 = [];
 for (const 머리 of 역들) for (const 후 of 후보[머리]) {
  const 글 = 이어읽기(머리, 후보줄(머리, 후), 후.id), 칸 = 후보칸(머리, 후);
  if (기록[칸] && !같은글(칸, 글)) 멈춤(`${칸}은 꼬리표나 대본이 바뀌기 전에 구운 판이다. 그 칸을 기록에서 지우고 다시 굽는다`);
  할일.push({ 머리, 후, 글, 칸 });
  if (!기록[칸]) 낼값 += 어림(글);
 }
 if (낼값 > 상한) 멈춤(`새로 낼 글이 약 ${낼값.toFixed(0)}크레딧이라 상한 ${상한}을 넘는다. 아무것도 내지 않았다`, 3);
 fs.mkdirSync(path.join(작업, '후보'), { recursive: true });
 for (const { 머리, 후, 글, 칸 } of 할일) {
  const 소리 = path.join(작업, '후보', `${머리}_${안전이름(후.이름)}.mp3`);
  if (기록[칸] && fs.existsSync(소리)) continue;
  const 답 = await 대화굽기(글, 소리, 칸);
  기록[칸] = { ...답, 글, 소리, 이름: 후.이름, id: 후.id, 번호들: 후보줄(머리, 후).map((l) => l.n) }; 저장();
  console.log(`[굽기] ${칸} 받음 · ${답.크레딧}크레딧`);
 }
 const 계획들 = 역들.map((머리) => {
  const 줄 = 줄들(머리);
  const 판 = Object.fromEntries(후보[머리].map((후) => { const 칸 = 후보칸(머리, 후); return [안전이름(후.이름), { 소리: 기록[칸].소리, 경계: 기록[칸].경계, 번호들: 기록[칸].번호들, 이름: 후.이름, id: 후.id, 묶음: 후.묶음 ?? null }]; }));
  return { 머리, 역: 배역[머리].역, 길: '대화', 모드: '후보', 작업, 놓을곳: path.join(작업, '후보', 머리), 줄: 줄.map((l) => 줄계획(머리, l, null)), 판 };
 });
 process.exit(자르기부르기(계획들));
}

// ── 굽기 ──
async function 굽기() {
 const 할일 = 역들.map((머리) => ({ 머리, ...배역[머리], 줄들: 줄들(머리) }));
 for (const 일 of 할일) 줄맞추기(일.머리, 일.줄들);
 for (const n of 바꿈.keys()) if (!할일[0].줄들.some((l) => l.n === n)) 멈춤(`${할일[0].머리}에 ${n}번 줄이 없다`, 2);
 const 칸 = (머리, 판, 키 = '') => `${머리}_${판}${키 ? `_${키}` : ''}`;
 const 소리 = (머리, 판, 키 = '', n = null) => path.join(작업, n ? `${칸(머리, 판, 키)}_${String(n).padStart(2, '0')}.mp3` : `${칸(머리, 판, 키)}.mp3`);
 // 배역표의 목소리가 후보 시험 때 같은 글로 구운 판이 있으면 이 역의 판으로 옮겨 적는다(다시 굽지 않는다).
 if (고른['--후보판']) for (const 일 of 할일) {
  if (일.길 !== '대화' || !후보[일.머리]) continue;
  for (const u of 부름단위(일.머리, 일.줄들)) {
   const 후 = 후보[일.머리].find((h) => h.id === u.id && (h.묶음 ?? 0) === Number((u.키 || 'g0').slice(1)));
   const 후칸 = 후 && 후보칸(일.머리, 후), 글 = 이어읽기(일.머리, u.줄들, u.id), 이칸 = 칸(일.머리, 판이름, u.키);
   if (!후칸 || !기록[후칸] || 기록[이칸]) continue;
   if (!같은글(후칸, 글)) 멈춤(`${후칸} 시험 판의 글이 지금 배역표의 글과 다르다. --후보판 없이 새로 굽는다`, 2);
   fs.copyFileSync(기록[후칸].소리, 소리(일.머리, 판이름, u.키));
   기록[이칸] = { 경계: 기록[후칸].경계, 크레딧: 0, 글, 옮김: 후칸 }; 저장();
   console.log(`[굽기] ${후칸}을 ${이칸}로 옮겼다`);
  }
 }
 // 낼 것과 어림값
 const 낼것 = [];
 for (const 일 of 할일) {
  if (일.길 === '대화') {
   for (const u of 부름단위(일.머리, 일.줄들)) {
    const 글 = 이어읽기(일.머리, u.줄들, u.id), 이칸 = 칸(일.머리, 판이름, u.키);
    if (기록[이칸] && !같은글(이칸, 글)) 멈춤(`${이칸}은 대본이나 꼬리표가 바뀌기 전에 구운 판이다. --판에 새 이름을 준다`);
    if (!기록[이칸]) 낼것.push({ 일, u, 글, 칸: 이칸, 값: 어림(글) });
   }
  } else {
   const 글들 = 한줄씩(일.머리, 일.줄들);
   일.줄들.forEach((l, i) => {
    if (굽을줄 && !굽을줄.has(l.n)) return;
    if ((바꿈.get(l.n) || 판이름) !== 판이름) return; // 놓을 때 다른 판에서 가져오는 줄은 이 판을 굽지도 대 보지도 않는다
    const 한칸 = `${칸(일.머리, 판이름)}_${l.n}`;
    if (기록[한칸] && !같은글(한칸, 글들[i])) 멈춤(`${한칸}은 대본이나 꼬리표가 바뀌기 전에 구운 줄이다. --판에 새 이름을 준다`);
    if (!기록[한칸]) 낼것.push({ 일, 줄: l, 글: 글들[i], 칸: 한칸, 값: 어림([글들[i]]) });
   });
  }
 }
 const 낼값 = 낼것.reduce((n, x) => n + x.값, 0);
 if (낼값 > 상한) 멈춤(`새로 낼 글이 약 ${낼값.toFixed(0)}크레딧이라 상한 ${상한}을 넘는다. 아무것도 내지 않았다`, 3);
 if (낼것.length) console.log(`[굽기] 새로 낼 것 ${낼것.length}개 · 약 ${낼값.toFixed(0)}크레딧`);
 for (const x of 낼것) {
  if (x.일.길 === '대화') {
   const 답 = await 대화굽기(x.글, 소리(x.일.머리, 판이름, x.u.키), x.칸);
   기록[x.칸] = { ...답, 글: x.글 }; 저장();
   console.log(`[굽기] ${x.칸} 받음 · ${답.크레딧}크레딧`);
  } else {
   const 값 = await 한줄굽기(x.글, 소리(x.일.머리, 판이름, '', x.줄.n), x.칸);
   기록[x.칸] = { 크레딧: 값, 글: x.글, 소리: 소리(x.일.머리, 판이름, '', x.줄.n) }; 저장();
   console.log(`[굽기] ${x.칸} 받음 · ${값}크레딧`);
  }
 }
 const 계획들 = 할일.map((일) => {
  const 단위들 = 일.길 === '대화' ? 부름단위(일.머리, 일.줄들) : null;
  const 단위of = (n) => 단위들.find((u) => u.줄들.some((l) => l.n === n));
  const 줄 = 일.줄들.map((l) => { const t = 바꿈.get(l.n) || 판이름; return 줄계획(일.머리, l, 일.길 === '대화' && 단위of(l.n).키 ? `${t}_${단위of(l.n).키}` : t); });
  let 판 = {};
  if (일.길 === '대화') {
   for (const u of 단위들) {
    const 지금 = 이어읽기(일.머리, u.줄들, u.id);
    for (const t of new Set(u.줄들.map((l) => 바꿈.get(l.n) || 판이름))) {
     const 이칸 = 칸(일.머리, t, u.키);
     if (!기록[이칸] || !fs.existsSync(소리(일.머리, t, u.키))) 멈춤(`${이칸} 판이 없다`);
     const 그때 = 기록[이칸].글 || [];
     if (그때.length !== 지금.length) 멈춤(`${이칸} 판은 줄 수가 지금 대본과 다르다`);
     // 그 판에서 가져오는 줄만 지금 배역표와 같으면 된다. 한 줄의 꼬리표만 바꿔 새 판을 구운 뒤 나머지 줄을 앞 판에서 가져올 때 쓴다.
     u.줄들.forEach((l, i) => { if ((바꿈.get(l.n) || 판이름) === t && JSON.stringify(그때[i]) !== JSON.stringify(지금[i])) 멈춤(`${이칸} 판의 ${l.n}번 줄 글이 지금 배역표와 다르다. --고름으로 다른 판을 고르거나 새 판을 굽는다`); });
     판[u.키 ? `${t}_${u.키}` : t] = { 소리: 소리(일.머리, t, u.키), 경계: 기록[이칸].경계 || null, 번호들: u.줄들.map((l) => l.n) };
    }
   }
  } else {
   const 지금 = 한줄씩(일.머리, 일.줄들);
   일.줄들.forEach((l, i) => {
    const t = 바꿈.get(l.n) || 판이름, 한칸 = `${칸(일.머리, t)}_${l.n}`;
    if (!기록[한칸] || !fs.existsSync(기록[한칸].소리)) 멈춤(`${한칸} 줄이 없다. --판 ${t} --줄 ${l.n}으로 굽거나 --고름으로 다른 판을 고른다`);
    if (!같은글(한칸, 지금[i])) 멈춤(`${한칸} 줄의 글이 지금 배역표와 다르다`);
    (판[t] ||= { 소리들: {} }).소리들[l.n] = 기록[한칸].소리;
   });
  }
  const 목소리판 = 일.길 === '한줄' ? `${일.이름} ${일.id}` : 일.묶음 ? 일.묶음.map((g) => `${g.사람} ${g.이름} ${g.id}`).join(', ') : `${일.역}_eleven_${일.이름}`;
  const 음색 = 일.음색 ? { 기준: 일.음색.기준.map((f) => path.join(뿌리, 'experiences/drama/s1/소리', f)), 세기: 일.음색.세기, 까닭: 일.음색.까닭 } : null;
  return { 머리: 일.머리, 역: 일.역, 길: 일.길, 모드: '놓기', 목소리판, 원본: 일.길 === '대화' && !일.묶음 && !일.음색, 모델, 설정: 일.길 === '한줄' ? 한줄설정 : 대화설정, 만든날, 작업, 놓을곳, 음색, 줄, 판 };
 });
 process.exit(자르기부르기(계획들));
}

if (후보모드 && 고른['--실행']) await 후보견주기();
else if (후보모드) 후보보여주기();
else if (고른['--실행']) await 굽기();
else 보여주기();
