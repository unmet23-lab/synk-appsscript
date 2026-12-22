#!/usr/bin/env node
// Fable 최종 검수(fable.md)를 이 세션 계정의 Fable이 한도일 때 기다리지 않고 다른 구독 계정의 Fable 5.2로 받는다.
// 유호님 12-14 「페이블 한도 없으면 다른 계정 페이블 있는거로 하면 되지 왜 기다리는거야 ?」
//
//   node tools/페이블다른계정.mjs <검수 이름 | fable.md 경로> [--계정 <이름>] [--빼기 <이름,…>] [--시간 <분>] [--페이블만]
//
// 계정은 tools/lib/클로드구독계정.js가 고른 차례(기본 로그인 → 남은 몫이 많은 계정)로 돈다. 한도나 로그인 오류면 다음 계정으로 넘어간다.
// 모든 계정의 Fable이 막히면 멈추지 않고 같은 계정들을 다시 돌며 Opus 5.6으로 같은 검수를 받는다(운영 원칙 「한도」,
// 유호님 12-16 「페이블 한도가 전부 없다면 오푸스로 진행해야지 멈추면 안되잔항 ;」). 한도 근거는 검수 폴더의 페이블-한도근거.txt에 남긴다.
// 넘기지 않는 때: 한도가 하나도 없이 로그인만 풀렸을 때, --계정으로 하나만 골라 나머지를 보지 않았을 때, --페이블만.
// 받는 모델은 부른 모델 하나다(claude-fable-5-2, 대체일 때 claude-opus-5-6). 실행 기록(modelUsage)에 그 모델이 없으면 답을 받지 않는다.
// 도구는 Read, Glob, Grep만 준다(고치지 않는다). 원문은 검수 폴더의 페이블-원문-<계정>.json, 사람이 읽는 답은 페이블-답-<계정>.md에 남기고
// 다음에 칠 「페이블받기」 명령을 보인다.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { 막힘증거 } from './lib/검수증명.mjs';

const require = createRequire(import.meta.url);
const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const 모델 = 'claude-fable-5-2';
export const 대체모델 = 'claude-opus-5-6';
// 검수묶음.mjs의 claude실행과 같이 구독 로그인만 쓰게 API 키, 외부 엔드포인트, 중첩 세션 환경을 비운다
const 비울환경 = ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_PROFILE', 'ANTHROPIC_CUSTOM_HEADERS',
  'ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL',
  'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_OAUTH_TOKEN',
  'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT'];
export const 인자만들기 = 쓸모델 => ['-p', '--model', 쓸모델, '--effort', 'high', '--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep',
  '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json'];
export const 인자 = 인자만들기(모델);

// 대체 답이 diff를 끝까지 읽지 않아 페이블받기에서 거절된 적이 있다(12-16). 대신 맡길 때만 이 조건을 붙인다.
const 대체조건 = [
  '',
  '[대체 검수 조건] 모든 계정의 Fable 5.2가 막혀 Opus 5.6이 같은 기준으로 대신 맡는다.',
  '묶음, diff.patch, 내용 폴더의 파일이 길면 Read의 offset과 limit로 나눠 끝까지 읽는다. 긴 한 줄도 건너뛰지 않는다.',
  'fable.md와 묶음이 정한 검토 대상을 하나도 빠뜨리지 말고 모두 읽은 뒤 답한다. 읽지 못한 항목이 남았으면 답을 쓰지 말고 마저 읽는다.',
];

export function 부탁글(fableMd, { 대체 = false } = {}) {
  return [
    `${fableMd} 를 Read 도구로 읽고, 그 안의 지시대로 그대로 최종 검수하라.`,
    '저장소 파일, diff, 시험 결과, 캡처 그림은 Read, Glob, Grep으로 열어 읽기만 하고 아무것도 고치지 않는다.',
    '이 실행에는 Write 도구가 없다. 페이블-답.json 파일은 쓰지 말고, 사람이 읽는 보고 뒤 맨 끝에 fable.md가 정한 꼴의 ```json 블록 하나만 붙인다(받는 쪽이 그 블록을 저장한다).',
    ...(대체 ? 대체조건 : []),
  ].join('\n');
}

/** 돌 차례 — --계정이 있으면 그 계정만, --빼기의 계정은 뺀다. 계정 목록의 차례는 그대로 둔다.
 *  지정하지 않았으면 주간 90% 넘게 쓴 계정은 건너뛴다(운영 원칙 「한도」: 남은 10%는 유호님 직접 세션 몫). */
export const 문턱 = 90;
export function 차례고르기(계정들, { 지정 = null, 빼기 = [] } = {}) {
  const 뺄 = new Set(빼기.map(x => String(x).trim()).filter(Boolean));
  const 남은 = 계정들.filter(a => !뺄.has(a.이름));
  if (!지정) return 남은.filter(a => !(typeof a.사용률 === 'number' && a.사용률 >= 문턱));
  const 하나 = 남은.filter(a => a.이름 === 지정);
  if (!하나.length) throw new Error(`계정 「${지정}」을 계정 목록에서 찾지 못했다(있는 계정: ${계정들.map(a => a.이름).join(', ')})`);
  return 하나;
}

/** 답 끝의 ```json 블록에 endMarker(최종 검수면 reviewInputHash도)가 있는가(받는 쪽 「페이블받기」가 다시 검사한다).
 *  다시 검수(델타) fable.md는 reviewInputHash 칸을 묻지 않으므로, 부탁 글이 그 칸을 물을 때만 요구한다(12-15 다시 검수 답이 이 검사에 걸려 버려졌다). */
export function 답꼴맞나(글, { 해시필요 = true } = {}) {
  const 블록 = [...String(글 || '').matchAll(/```json\s*\n([\s\S]*?)```/g)].map(m => m[1]).reverse();
  for (const b of 블록) { try { const j = JSON.parse(b); if (j && typeof j.endMarker === 'string' && (!해시필요 || typeof j.reviewInputHash === 'string')) return true; } catch { /* 다음 블록 */ } }
  return false;
}

/** claude -p 결과 읽기 — { 종류: '답' | '한도' | '로그인' | '오류', 글, 모델들, 까닭 } */
export function 결과읽기(표준출력, 표준오류 = '', { 해시필요 = true, 받을모델 = 모델 } = {}) {
  let j = null;
  try { j = JSON.parse(String(표준출력 || '').trim()); } catch { /* 글 그대로 */ }
  if (!j || typeof j !== 'object') {
    const 막힘 = 막힘증거('Claude', `${표준출력}\n${표준오류}`);
    return 막힘 ? { 종류: 막힘.종류, 글: '', 모델들: [], 까닭: String(표준출력 || 표준오류).trim().slice(0, 300) }
      : { 종류: '오류', 글: '', 모델들: [], 까닭: `JSON이 아닌 출력: ${String(표준출력 || 표준오류).trim().slice(0, 300)}` };
  }
  const 글 = String(j.result ?? ''), 모델들 = Object.keys(j.modelUsage || {});
  if (j.is_error) {
    const 막힘 = 막힘증거('Claude', `${글}\n${표준오류}`);
    return { 종류: 막힘 ? 막힘.종류 : '오류', 글, 모델들, 까닭: 글.trim().slice(0, 300) || String(j.subtype || '실패') };
  }
  if (!모델들.includes(받을모델)) return { 종류: '오류', 글, 모델들, 까닭: `실행 기록에 ${받을모델}${받을모델 === 대체모델 ? '이' : '가'} 없다(받은 모델: ${모델들.join(', ') || '없음'}) — 답을 받지 않는다` };
  if (!답꼴맞나(글, { 해시필요 })) return { 종류: '오류', 글, 모델들, 까닭: `답 끝에 ${해시필요 ? 'endMarker와 reviewInputHash가' : 'endMarker가'} 든 \`\`\`json 블록이 없다` };
  return { 종류: '답', 글, 모델들, 까닭: null };
}

function claude명령(args) {
  const 시험 = process.env.CLAUDE_BIN;
  const { candidatePaths, commandFor } = require('../desktop/src/subscription-common.cjs');
  if (시험) return /\.[cm]?js$/i.test(시험) ? { command: process.execPath, argv: [시험, ...args], verbatim: false } : commandFor(시험, args, { platform: process.platform, env: process.env });
  const 파일 = candidatePaths('claude', { platform: process.platform, env: process.env, home: os.homedir() }).find(p => fs.existsSync(p));
  if (!파일) throw new Error('claude를 찾지 못했다 — Claude Code CLI 설치를 확인한다');
  return commandFor(파일, args, { platform: process.platform, env: process.env });
}

/** 한 계정으로 한 번 돌린다 — { 표준출력, 표준오류, 끝 } */
export function 한번돌리기({ configDir, 입력, 분 = 60, cwd = 저장소, 쓸모델 = 모델 }) {
  return new Promise(resolve => {
    const { command, argv, verbatim } = claude명령(인자만들기(쓸모델));
    const env = { ...process.env };
    for (const k of 비울환경) delete env[k];
    if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
    const child = spawn(command, argv, { cwd, env, windowsVerbatimArguments: verbatim, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    let 표준출력 = '', 표준오류 = '';
    child.stdout.on('data', d => { 표준출력 += d; });
    child.stderr.on('data', d => { 표준오류 = (표준오류 + d).slice(-65536); });
    const 시계 = setTimeout(() => { 표준오류 += `\n[시간 초과 ${분}분]`; child.kill(); }, 분 * 60_000);
    child.on('error', e => { clearTimeout(시계); resolve({ 표준출력, 표준오류: `${표준오류}\n${e.message}`, 끝: null }); });
    child.on('close', 끝 => { clearTimeout(시계); resolve({ 표준출력, 표준오류, 끝 }); });
    child.stdin.end(입력);
  });
}

const 파일이름 = s => String(s || '계정').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40);

/** 차례대로 돌려 첫 답을 남긴다. 모든 계정의 Fable이 막히면 같은 차례로 Opus 5.6에게 같은 검수를 맡긴다. 돌리기는 시험에서 바꿔 끼운다. */
export async function 페이블받기돌리기({ fableMd, 계정들, 돌리기 = 한번돌리기, 분 = 60, 알리기 = () => {}, 대체 = true }) {
  const 폴더 = path.dirname(fableMd), 지나온 = [];
  // 최종 검수 fable.md는 JSON 꼴에 reviewInputHash를 묻고, 다시 검수 fable.md는 묻지 않는다
  const 해시필요 = /reviewInputHash/.test(fs.readFileSync(fableMd, 'utf8'));
  const 돌기 = async (쓸모델, 꼬리) => {
    const 입력 = 부탁글(fableMd, { 대체: 쓸모델 !== 모델 });
    for (const 계정 of 계정들) {
      const 시작 = Date.now();
      알리기(`${계정.이름}${계정.사용률 != null ? `(주간 ${계정.사용률}%)` : ''} 계정의 ${쓸모델}에 검수를 맡긴다`);
      const r = await 돌리기({ configDir: 계정.configDir, 입력, 분, 쓸모델 });
      const 결과 = 결과읽기(r.표준출력, r.표준오류, { 해시필요, 받을모델: 쓸모델 }), 분수 = ((Date.now() - 시작) / 60000).toFixed(1);
      지나온.push({ 계정: 계정.이름, 모델: 쓸모델, 종류: 결과.종류, 까닭: 결과.까닭, 분: Number(분수) });
      if (결과.종류 === '한도' || 결과.종류 === '로그인') { 알리기(`  ${결과.종류}로 막혔다(${분수}분) — 다음 계정으로 넘어간다`); continue; }
      const 이름 = 파일이름(계정.이름);
      fs.writeFileSync(path.join(폴더, `페이블-원문-${꼬리}${이름}.json`), r.표준출력, 'utf8');
      if (결과.종류 !== '답') throw Object.assign(new Error(`${계정.이름} 계정의 답을 받지 않았다: ${결과.까닭}`), { 지나온 });
      const 답파일 = path.join(폴더, `페이블-답-${꼬리}${이름}.md`);
      fs.writeFileSync(답파일, 결과.글, 'utf8');
      return { 계정: 계정.이름, 답파일, 모델들: 결과.모델들, 분: Number(분수), 지나온 };
    }
    return null;
  };
  const 받음 = await 돌기(모델, '');
  if (받음) return { ...받음, 대체: false };
  // 로그인만 풀린 것은 한도가 아니다. 로그인을 고치면 Fable로 받을 수 있으므로 넘기지 않는다.
  if (!대체 || !지나온.some(x => x.종류 === '한도')) {
    throw Object.assign(new Error(`모든 계정의 ${모델}가 한도나 로그인으로 막혔다 — 운영 원칙 「한도」의 Opus 대체로 간다${대체 ? '(한도로 막힌 계정이 없다. 로그인부터 고친다)' : ''}`), { 지나온 });
  }
  const 근거파일 = path.join(폴더, '페이블-한도근거.txt');
  fs.writeFileSync(근거파일, 지나온.map(x => `${x.계정} · ${x.모델} · ${x.종류}: ${x.까닭 || ''}`).join('\n') + '\n', 'utf8');
  알리기(`모든 계정의 ${모델}가 막혔다 — 운영 원칙 「한도」에 따라 ${대체모델}으로 같은 검수를 이어 받는다(근거: ${근거파일})`);
  const 대신 = await 돌기(대체모델, 'opus대체-');
  if (대신) return { ...대신, 대체: true, 근거파일 };
  throw Object.assign(new Error(`모든 계정의 ${모델}와 ${대체모델}이 막혔다 — 몫이 돌아온 계정이 생기면 같은 명령을 다시 친다`), { 지나온 });
}

function 인자읽기(argv) {
  const o = { 대상: null, 지정: null, 빼기: [], 분: 60, 페이블만: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], 값 = () => { if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--계정') o.지정 = 값();
    else if (a === '--빼기') o.빼기.push(...값().split(','));
    else if (a === '--시간') o.분 = Number(값());
    else if (a === '--페이블만') o.페이블만 = true;
    else if (a.startsWith('--')) throw new Error(`모르는 인자 ${a}`);
    else if (!o.대상) o.대상 = a;
    else throw new Error(`대상은 하나만 준다(받음: ${o.대상}, ${a})`);
  }
  if (!o.대상) throw new Error('쓰는 법: node tools/페이블다른계정.mjs <검수 이름 | fable.md 경로> [--계정 <이름>] [--빼기 <이름,…>] [--시간 <분>] [--페이블만]');
  if (!(o.분 > 0)) throw new Error('--시간은 0보다 큰 분이다');
  return o;
}

async function 주(argv) {
  const o = 인자읽기(argv);
  const 직접 = /\.md$/i.test(o.대상) && fs.existsSync(o.대상);
  const fableMd = path.resolve(직접 ? o.대상 : path.join(저장소, '.tmp', '검수', o.대상, 'fable.md'));
  if (!fs.existsSync(fableMd)) throw new Error(`fable.md가 없다: ${fableMd} — 먼저 node tools/검수묶음.mjs 페이블 <이름>으로 뜬다`);
  const { 클로드구독계정조회 } = require('./lib/클로드구독계정.js');
  const 조회 = 클로드구독계정조회();
  if (!조회.전체확인됨) console.log(`주의: 계정 목록을 다 읽지 못했다(${조회.사유}) — 읽은 계정만 돈다`);
  const 계정들 = 차례고르기(조회.계정들, { 지정: o.지정, 빼기: o.빼기 });
  const 받음 = await 페이블받기돌리기({ fableMd, 계정들, 분: o.분, 알리기: s => console.log(s), 대체: !o.페이블만 && !o.지정 });
  const 이름 = 직접 ? path.basename(path.dirname(fableMd)) : o.대상;
  console.log(`받음: ${받음.계정} 계정 · ${받음.모델들.join(', ')} · ${받음.분}분 → ${받음.답파일}`);
  if (받음.대체) console.log(`Opus 5.6 대체 검수다. 보고와 커밋 글에 그렇게 적는다(한도 근거: ${받음.근거파일}).`);
  console.log(`다음: node tools/검수묶음.mjs 페이블받기 ${이름} "${받음.답파일}"`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  주(process.argv.slice(2)).catch(e => {
    console.error(e.message);
    for (const x of e.지나온 || []) console.error(`  ${x.계정}${x.모델 === 대체모델 ? ' Opus' : ''}: ${x.종류}${x.까닭 ? ` — ${x.까닭}` : ''}`);
    process.exit(1);
  });
}
