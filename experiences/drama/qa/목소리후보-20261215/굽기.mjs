#!/usr/bin/env node
/**
 * 2화 소리 굽기(2026-12-15). 40줄은 이 길로 이미 구웠다. 남은 27줄(태오 4, 문 교수 2, 모범 읽기 21)은 1화 목소리가 힉스필드에만 있고
 * 크레딧이 0이라 기다린다. 크레딧을 채운 뒤 아래 「--실행」 한 줄이면 굽기, 자르기, 받아쓰기 대조를 거쳐 s1/소리/에 놓인다.
 *
 *   node 굽기.mjs                          굽지 않는다. 남은 27줄의 글과 꼬리표, 드는 크레딧을 보여 준다
 *   node 굽기.mjs --견적                    굽지 않는다. 힉스필드에 지금 값과 남은 크레딧을 묻는다
 *   node 굽기.mjs --실행                    굽고 자르고 대 보고 놓는다. 크레딧이 모자라면 아무것도 내지 않고 멈춘다
 *
 *   --역 senior,professor    그 역만(기본은 힉스필드 세 역). 공식 API 역(jung, harin …)도 이름을 대면 같은 길로 다시 굽는다
 *   --판 b                   한 번 더 굽는다(기본 a). 받은 판은 다시 내지 않으니, 새로 듣고 싶으면 다른 이름을 준다
 *   --고름 7=b,12=b          놓을 때 그 줄만 다른 판에서 가져온다. 역 하나일 때만 쓴다
 *   --놓을곳 <폴더>          시험할 때만. 기본은 experiences/drama/s1/소리
 *
 * - 받은 소리와 작업 번호는 저장소의 .tmp/drama-ep02-voices/에 남는다(git 밖). 중간에 끊겨도 다시 돌리면 낸 작업을 잇고 두 번 내지 않는다.
 * - 줄 하나라도 대본과 다르게 들리면 그 역은 아무것도 놓지 않고 4로 끝난다. 「--판 b --고름 <줄>=b」로 그 줄만 바꾼다.
 * - 힉스필드는 founder 계정(~/.ai-accounts/higgsfield-founder)으로, 공식 API는 ~/SYNK_보안/elevenlabs.txt의 열쇠로 부른다. 열쇠는 찍지 않는다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recordings } from '../../pilot/story/recordings-ep02.mjs';
import { 배역, 이어읽기 } from './배역.mjs';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 뿌리 = path.resolve(여기, '../../../..');
// 시험 때는 HIGGSFIELD_CLI에 흉내 스크립트(.mjs)의 길을 준다. 그때는 받은 소리와 기록도 --놓을곳 안에만 쓴다.
const 흉내 = process.env.HIGGSFIELD_CLI || '';
// 글자당 크레딧(꼬리표 포함). 힉스필드는 2026-12-15의 견적(세 역 1,519자에 7.59), 공식 API는 같은 날 40줄을 구우며 쓴 값이다.
const 글자당 = { 힉스필드: 0.005, 공식: 0.44 };
const 멈춤 = (말, 값 = 1) => { console.error(`[굽기] ${말}`); process.exit(값); };

// ── 인자 ──
const 인자 = process.argv.slice(2);
const 받는것 = { '--실행': 0, '--견적': 0, '--역': 1, '--판': 1, '--고름': 1, '--놓을곳': 1 };
const 고른 = {};
for (let i = 0; i < 인자.length; i += 1) {
 const 개수 = 받는것[인자[i]];
 if (개수 === undefined) 멈춤(`모르는 인자: ${인자[i]}`, 2);
 if (개수 && (!인자[i + 1] || 인자[i + 1].startsWith('--'))) 멈춤(`${인자[i]} 뒤에 값이 없다`, 2);
 고른[인자[i]] = 개수 ? 인자[(i += 1)] : true;
}
// 같은 역을 두 번 적어도 한 번만 낸다(두 번 내면 크레딧이 두 배로 든다).
const 역들 = [...new Set((고른['--역'] || 'senior,professor,model').split(',').map((s) => s.trim()).filter(Boolean))];
if (!역들.length) 멈춤('--역에 역 이름이 없다', 2);
for (const 머리 of 역들) if (!Object.hasOwn(배역, 머리)) 멈춤(`모르는 역: ${머리}. 쓸 수 있는 이름: ${Object.keys(배역).join(', ')}`, 2);
const 판이름 = 고른['--판'] || 'a';
if (!/^[a-z0-9]{1,12}$/.test(판이름)) 멈춤('판 이름은 영어 소문자와 숫자로 적는다', 2);
if (고른['--고름'] && 역들.length !== 1) 멈춤('--고름은 --역 하나와 함께 쓴다', 2);
const 바꿈 = new Map((고른['--고름'] || '').split(',').filter(Boolean).map((s) => { const m = /^(\d+)=([a-z0-9]{1,12})$/.exec(s.trim()); if (!m) 멈춤(`--고름은 7=b 꼴로 적는다: ${s}`, 2); return [Number(m[1]), m[2]]; }));
if (흉내 && !고른['--놓을곳']) 멈춤('HIGGSFIELD_CLI로 흉내를 부를 때는 --놓을곳을 함께 준다', 2);
const 놓을곳 = path.resolve(고른['--놓을곳'] || path.join(뿌리, 'experiences/drama/s1/소리'));
const 작업 = 흉내 ? path.join(놓을곳, '_작업') : path.join(뿌리, '.tmp', 'drama-ep02-voices');

// ── 줄과 값 ──
const 모든줄 = recordings();
const 할일 = 역들.map((머리) => {
 const 줄 = 모든줄.filter((r) => r.head === 머리);
 const 글 = 이어읽기(머리, 줄);
 return { 머리, ...배역[머리], 줄들: 줄, 글, 글자: 글.reduce((n, g) => n + g.text.length, 0) };
});
for (const n of 바꿈.keys()) if (!할일[0].줄들.some((l) => l.n === n)) 멈춤(`${할일[0].머리}에 ${n}번 줄이 없다`, 2);
const 어림 = (일) => 일.글자 * 글자당[일.엔진];

function 보여주기() {
 for (const 일 of 할일) {
  console.log(`\n${일.역}(${일.머리}) · ${일.이름} · ${일.엔진} · ${일.줄들.length}줄 ${일.글자}자 · 한 판에 약 ${어림(일).toFixed(2)}크레딧`);
  일.줄들.forEach((l, i) => console.log(`  ${l.file}  ${일.글[i].text.replace(' [long pause]', '')}`));
 }
 const 합 = (엔진) => 할일.filter((일) => 일.엔진 === 엔진).reduce((n, 일) => n + 어림(일), 0);
 console.log('');
 for (const 엔진 of ['힉스필드', '공식']) if (합(엔진)) console.log(`${엔진} 합계: 한 판에 약 ${합(엔진).toFixed(2)}크레딧, 세 판을 구워 고르면 약 ${(합(엔진) * 3).toFixed(1)}크레딧`);
}

// ── 힉스필드 ──
const 집 = path.join(os.homedir(), '.ai-accounts', 'higgsfield-founder');
const 힉스파일 = 흉내 ? process.execPath : path.join(process.env.APPDATA || '', 'npm', 'higgsfield.exe');
function 힉스(명령, 시한 = 15 * 60 * 1000) {
 // 입력을 닫아 준다. 열어 두면 값 묻기가 답 없이 멈춘다(12-15).
 const r = spawnSync(힉스파일, [...(흉내 ? [흉내] : []), ...명령], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, HOME: 집, USERPROFILE: 집 }, timeout: 시한 });
 if (r.error && r.error.code !== 'ETIMEDOUT') 멈춤(`힉스필드 도구를 부르지 못했다: ${r.error.message}`);
 const 글 = (r.stdout || '').trim();
 return { 글, 탈: (r.error ? `${시한 / 1000}초 안에 답이 없다` : (r.stderr || '').trim() || 글).replace(/\S+@\S+/g, '(계정)').slice(0, 300) };
}
const 풀기 = (글) => { try { return JSON.parse(글); } catch { return null; } };
/** 크레딧을 쓰지 않는 물음만 세 번까지 다시 묻는다. 12-15에 답 없이 멈추거나 「API request failed」로 끝나는 일이 번갈아 났다. 내는 부름은 다시 부르지 않는다. */
function 묻기(이름, 명령, 읽기) {
 for (let 번 = 1; ; 번 += 1) {
  const { 글, 탈 } = 힉스(명령, 60000), 값 = 읽기(글);
  if (값 !== null) return 값;
  if (번 === 3) return 멈춤(`${이름}을 세 번 물었는데 읽지 못했다: ${탈}`);
  console.error(`[굽기] ${이름}을 다시 묻는다(${번}): ${탈}`);
 }
}
const 남은크레딧 = () => 묻기('남은 크레딧', ['account', 'status'], (글) => { const m = /([\d,]+(?:\.\d+)?)\s*credits?/i.exec(글); return m ? Number(m[1].replace(/,/g, '')) : null; });
const 힉스글 = (일) => JSON.stringify(일.글.map((g) => ({ ...g, voice_type: 'preset' })));
const 견적 = (일) => 묻기(`${일.머리}의 값`, ['generate', 'cost', 'elevenlabs_v4', '--dialogue', 힉스글(일), '--stability', '0.5', '--json'], (글) => { const 값 = Number(풀기(글)?.credits); return 값 > 0 ? 값 : null; });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 답 안에서 이름이 맞고 꼴이 맞는 첫 값을 찾는다. 답의 꼴이 정해져 있지 않다(1화 굽기에서 겪음). */
function 찾기(o, 이름들, 맞나) {
 if (!o || typeof o !== 'object') return null;
 for (const k of 이름들) if (typeof o[k] === 'string' && 맞나(o[k])) return o[k];
 for (const v of Object.values(o)) { const x = 찾기(v, 이름들, 맞나); if (x) return x; }
 return null;
}
/** 때 뒤에 만들어졌고 아직 다른 판의 것이 아닌 작업을 목록에서 찾는다. 번호 없이 만들어진 일이 있어서다(1화 굽기에서 겪음). */
function 낸작업(때, 아는것) {
 const 줄 = 묻기('낸 작업 목록', ['generate', 'list', '--size', '20', '--json'], (글) => { const o = 풀기(글), 줄 = Array.isArray(o) ? o : o?.jobs || o?.items || o?.data; return Array.isArray(줄) ? 줄 : null; });
 return 줄.find((x) => x.job_type === 'elevenlabs_v4' && Date.parse(x.created_at) >= 때 - 5000 && !아는것.includes(x.id))?.id || null;
}
/** 한 번만 낸다. 답에 작업 번호가 없으면 null이다. */
function 힉스내기(일) {
 const { 글, 탈 } = 힉스(['generate', 'create', 'elevenlabs_v4', '--dialogue', 힉스글(일), '--stability', '0.5', '--json']);
 const id = 찾기(풀기(글), ['id', 'job_id', 'jobId'], (v) => UUID.test(v));
 if (!id) console.error(`[굽기] ${일.머리}를 냈는데 답에 작업 번호가 없다: ${탈}`);
 return id;
}
async function 힉스받기(번호, 파일) {
 const { 글, 탈 } = 힉스(['generate', 'wait', 번호, '--json']), 답글 = 풀기(글);
 const 주소 = 찾기(답글, ['result_url', 'url'], (v) => /^https?:\/\//.test(v));
 const 실패 = !주소 && 찾기(답글, ['status'], (v) => /^(?:failed|nsfw|cancell?ed)$/i.test(v));
 if (실패) 멈춤(`힉스필드가 ${번호}를 굽지 못했다(${실패}). --판에 새 이름을 주고 다시 굽는다`);
 if (!주소) 멈춤(`${번호}의 소리를 아직 받지 못했다: ${탈}. 같은 명령을 다시 돌리면 낸 작업부터 잇는다`);
 const 답 = await fetch(주소);
 if (!답.ok) 멈춤(`받기 실패 ${답.status}`);
 fs.writeFileSync(`${파일}.tmp`, Buffer.from(await 답.arrayBuffer()));
 fs.renameSync(`${파일}.tmp`, 파일);
}

// ── 공식 API ──
async function 공식받기(일, 파일) {
 const 열쇠 = fs.readFileSync(path.join(os.homedir(), 'SYNK_보안', 'elevenlabs.txt'), 'utf8').trim().split(/\s+/).pop();
 const 답 = await fetch('https://api.elevenlabs.io/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_192', {
  method: 'POST', headers: { 'xi-api-key': 열쇠, 'content-type': 'application/json' },
  body: JSON.stringify({ inputs: 일.글, model_id: 'eleven_v4', language_code: 'ko', settings: { stability: 0.5 } }),
 });
 if (!답.ok) 멈춤(`공식 API 실패 ${답.status}: ${(await 답.text()).slice(0, 300)}`);
 const 몸 = await 답.json();
 fs.writeFileSync(`${파일}.tmp`, Buffer.from(몸.audio_base64, 'base64'));
 fs.renameSync(`${파일}.tmp`, 파일);
 const 줄 = [...몸.voice_segments].sort((a, b) => a.dialogue_input_index - b.dialogue_input_index);
 return { 경계: 줄.map((s) => [s.start_time_seconds, s.end_time_seconds]), 크레딧: Number(답.headers.get('character-cost')) || null };
}

// ── 굽기 ──
async function 굽기() {
 fs.mkdirSync(작업, { recursive: true });
 const 기록파일 = path.join(작업, '기록.json');
 const 기록 = fs.existsSync(기록파일) ? JSON.parse(fs.readFileSync(기록파일, 'utf8')) : {};
 const 저장 = () => { fs.writeFileSync(`${기록파일}.tmp`, JSON.stringify(기록, null, 1)); fs.renameSync(`${기록파일}.tmp`, 기록파일); };
 const 칸 = (일, 판) => `${일.머리}_${판}`;
 const 소리 = (일, 판) => path.join(작업, `${칸(일, 판)}.mp3`);
 const 같은글 = (일, 판) => JSON.stringify(기록[칸(일, 판)]?.글) === JSON.stringify(일.글);
 for (const 일 of 할일) {
  if (기록[칸(일, 판이름)] && !같은글(일, 판이름)) 멈춤(`${칸(일, 판이름)}은 대본이나 꼬리표가 바뀌기 전에 구운 판이다. --판에 새 이름을 준다`);
  for (const [n, 판] of 바꿈) if (판 !== 판이름 && !(같은글(일, 판) && fs.existsSync(소리(일, 판)))) 멈춤(`${n}번 줄을 가져올 ${칸(일, 판)} 판이 없거나 지금 글과 다르다`);
 }
 // 내기 바로 전에 적어 둔 「작업 없음」이 남아 있으면 지난번에 답을 못 받고 끊긴 것이다. 목록에서 찾아 잇고, 없을 때만 다시 낸다.
 const 아는것 = () => Object.values(기록).map((r) => r.작업).filter(Boolean);
 for (const 일 of 할일) { const r = 기록[칸(일, 판이름)]; if (일.엔진 === '힉스필드' && r && !r.작업) { r.작업 = 낸작업(r.때, 아는것()); 저장(); if (r.작업) console.log(`[굽기] ${칸(일, 판이름)}: 지난번에 낸 작업을 찾아 잇는다`); } }
 const 낼것 = 할일.filter((일) => { const r = 기록[칸(일, 판이름)]; return !r || (일.엔진 === '힉스필드' && !r.작업); });
 const 힉스낼것 = 낼것.filter((일) => 일.엔진 === '힉스필드');
 if (힉스낼것.length) {
  const 들 = 힉스낼것.reduce((n, 일) => n + 견적(일), 0), 남 = 남은크레딧();
  console.log(`[굽기] 힉스필드 ${힉스낼것.map((일) => 일.머리).join(', ')}: ${들.toFixed(2)}크레딧이 들고 ${남}크레딧이 남아 있다`);
  if (남 < 들) 멈춤(`크레딧이 ${(들 - 남).toFixed(2)} 모자라 아무것도 내지 않았다. 채운 뒤 같은 명령을 다시 돌린다`, 3);
 }
 for (const 일 of 낼것) {
  if (일.엔진 === '힉스필드') {
   const r = 기록[칸(일, 판이름)] = { 작업: null, 때: Date.now(), 글: 일.글 }; 저장();
   r.작업 = 힉스내기(일) || 낸작업(r.때, 아는것()); 저장();
   if (!r.작업) 멈춤(`${일.머리}는 만들어지지 않았다. 같은 명령을 다시 돌리면 목록을 먼저 보고 이어서 낸다`);
   console.log(`[굽기] ${칸(일, 판이름)} 냄`);
  }
  else { const 답 = await 공식받기(일, 소리(일, 판이름)); 기록[칸(일, 판이름)] = { ...답, 글: 일.글 }; 저장(); console.log(`[굽기] ${칸(일, 판이름)} 받음 · ${답.크레딧}크레딧`); }
 }
 let 나감 = 0;
 for (const 일 of 할일) {
  const 파일 = 소리(일, 판이름);
  if (!fs.existsSync(파일)) {
   if (일.엔진 !== '힉스필드') 멈춤(`${path.basename(파일)}이 없다. --판에 새 이름을 주고 다시 굽는다`);
   await 힉스받기(기록[칸(일, 판이름)].작업, 파일); console.log(`[굽기] ${칸(일, 판이름)} 받음`);
  }
  const 줄 = 일.줄들.map((l) => ({ 번호: l.n, 말: l.text, 되묻기: l.kind === 'reask', 파일: l.file, 판: 바꿈.get(l.n) || 판이름 }));
  const 판 = Object.fromEntries([...new Set(줄.map((l) => l.판))].map((t) => [t, { 소리: 소리(일, t), 경계: 기록[칸(일, t)].경계 || null }]));
  const 계획파일 = path.join(작업, `계획_${일.머리}.json`);
  fs.writeFileSync(계획파일, JSON.stringify({ 머리: 일.머리, 역: 일.역, 목소리판: `${일.역}_eleven_${일.이름}`, 빠르게: 일.빠르게 || 1, 작업, 놓을곳, 대본: 일.줄들.map((l) => l.text), 줄, 판 }, null, 1));
  const r = spawnSync('python', ['-X', 'utf8', path.join(여기, '줄자르기.py'), 계획파일], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.error) 멈춤(`파이썬을 부르지 못했다: ${r.error.message}`);
  if (r.status) 나감 = r.status;
 }
 process.exit(나감);
}

if (고른['--실행']) await 굽기();
else {
 보여주기();
 if (고른['--견적']) {
  let 합 = 0;
  for (const 일 of 할일.filter((x) => x.엔진 === '힉스필드')) { const 값 = 견적(일); 합 += 값; console.log(`힉스필드 견적 ${일.머리}: ${값}크레딧(${일.글자}자)`); }
  if (합) console.log(`힉스필드 견적 합계 ${합.toFixed(2)}크레딧, 지금 남은 크레딧 ${남은크레딧()}`);
 }
}
