#!/usr/bin/env node
// 홈페이지 문의 답장 초안(2026-12-12) — 문의가 들어오면 출처와 맥락을 먼저 찾아 답장 초안을 운영 승인함에 올리고, 승인한 카드만 보낸다.
//   node tools/문의답장/cli.mjs 목록 [--json]                       답을 기다리는 묶음과 원장 상태(메일 주소 없이)
//   node tools/문의답장/cli.mjs 동기화 [--실행] [--최대 3] [--json]   앞 동기화, 결정 처리, 새 초안(카본), 뒤 동기화. 예약 「SYNK 문의 답장」(30분)이 부른다
//   node tools/문의답장/cli.mjs 결정처리 [--실행] [--json]           앞 동기화, 결정 처리, 뒤 동기화(새 초안 없음). 승인함 결정을 받은 동기화가 바로 띄운다
//   node tools/문의답장/cli.mjs 시험 <기능 점검 문의 id> [--실행]     기능 점검 문의 하나로 초안을 올린다(승인해도 메일 0, 상태 그대로)
//   node tools/문의답장/cli.mjs 초안올리기 --문의 <id,id> --말 <ko|en|mn…> --제목 <제목> --본문파일 <경로> [--뜻파일 <경로>] [--맥락 <글>] [--확인 <글>]… [--검사생략] [--실행]
//       사람이 쓴 초안을 같은 검사와 같은 카드로 올린다. --문의는 그 분의 답할 문의 전부여야 한다(일부만 주면 다음 회차가 새로 쓴다)
//   node tools/문의답장/cli.mjs 풀기 <묶음열쇠나 카드 지문 앞자리> [--실행]
//       나갔는지 모르는 카드를 사람이 확인한 뒤 닫는다. 회사 메일의 보낸 편지함에서 이 답장이 없음을 봤거나 직접 답장한 뒤 쓴다
//       (「메일 발송됨」 표시가 없어도 중계가 보낸 뒤 기록을 남기기 전에 끊겼을 수 있다, 12-14 GPT GD10)
// 공통: 미리보기가 기본이다(--실행 없으면 모델, 말 검사, 원장, 승인함, 메일 0회). --원장폴더 <폴더>(기본 %LOCALAPPDATA%\synk\문의답장, SYNK_INQUIRY_REPLY_DIR)
//   따로 둔 원장과 버스로 동기화나 결정처리를 --실행할 때는 진짜 작업실에 붙지 않는다(이 PC에서만 승인한 카드가 진짜 메일로 나가지 않게, 12-13 GPT GB7)
//   원장과 승인 버스 state(SYNK_TELEGRAM_ACTIONS_STATE)는 둘 다 운영 자리이거나 둘 다 운영 밖이어야 한다. 한쪽만 운영 자리면 --실행을 거절한다
//   (운영 카드를 남의 원장으로 처리하거나 운영 원장에 남의 카드를 적지 않게). 운영 승인함 동기화는 둘 다 운영 자리일 때만 부른다
// 이 도구는 승인 없이 메일을 보내지 않는다. 승인 결정이 남은 카드(견적 답장, 메일 중계가 꺼져 있던 답장)만 문의 접수의 직접 메일 보내기로 보낸다.
// 「이대로 보내기」와 「고쳐서 보내기」, 첫 화면에서 보내신 답장은 회사 서버가 바로 보내고 카드를 닫는다. 이 도구는 나간 글을 처음 초안 곁에 적기만 한다(12-26).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { 묶기, 묶음서명, 기다린시간, 언어짐작, 맞은화면들, 답할행인가, 주소열쇠, 묶음열쇠, 손님이름들, 카드준비, 검사에이름, 행지문, 가림, 감시id, 맥락만들기, 확인합치기 } from './핵심.mjs';
import { 초안쓰기 as 기본초안쓰기, 말검사 as 기본말검사, 말검사필요 } from './초안.mjs';
import { 견적대상, 견적안내, 견적준비, 권리경고 } from './견적.mjs';
import { 세가지안내 } from './세가지.mjs';
import { 정한것대조 } from './정한것대조.mjs';
import { 기본원장폴더, 원장읽기, 원장쓰기, 잠금잡기, 운영원장인가, 같은경로 } from './원장.mjs';
import { 문의목록, 발송기록, 초안회차, 결정회차, 카드올리기, 보낸행덧씌우기, 원장묶기, 막힌카드, 묶음판단, 버스읽기, 오류글, 풀기 as 카드풀기, 남은카드낡음, 못옮긴행들 } from './실행.mjs';

// 예약(30분 제한) 안에서 새 초안을 시작할 수 있는 마감. 남는 몇 분은 뒤 동기화와 원장 쓰기 몫이다
const 회차마감ms = 27 * 60_000;
// 승인함에 판을 올리고 저장됐다는 답을 받기까지 기다리는 한도. 회사 서버와 주고받는 데는 0.3초면 되고 나머지는 이 PC가 git과 파워셸을 켜는 시간이다.
// PC가 붐비던 12-25에 재니 한 번에 8초에서 61초가 걸려, 1분 한도가 느린 것을 고장으로 끊고 있었다. 3분까지 기다리되 초안을 오래 쓴 회차는
// 위 마감까지 남은 시간만, 적어도 1분을 기다린다. 예약 실행기가 30분에 회차를 끊으니 그 30초 앞을 넘겨서는 기다리지 않는다
const 예약끝ms = 29.5 * 60_000;
const 동기한도ms = (지난ms) => Math.max(10_000, Math.min(3 * 60_000, Math.max(60_000, 회차마감ms - 지난ms), 예약끝ms - 지난ms));

const require = createRequire(import.meta.url);
const 동기모듈 = () => require('../lib/워크스페이스승인동기.js');
const 값옵션 = new Set(['--최대', '--원장폴더', '--문의', '--말', '--제목', '--본문파일', '--뜻파일', '--맥락', '--확인']);
const 여러값옵션 = new Set(['--확인']);   // 여러 번 줄 수 있다(카드의 「보내기 전에 확인할 것」 한 줄씩)
const 깃발옵션 = new Set(['--실행', '--json', '--검사생략']);

export function 인자풀기(argv) {
  const 옵션 = {}; const 위치 = [];
  let 명령 = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (값옵션.has(a)) {
      // 값 자리에 다른 옵션이 오면 값을 빠뜨린 것이다(「--최대 --실행」의 --실행을 값으로 삼켜 미리보기로 끝나지 않게, 12-14 GPT GC6)
      if (i + 1 >= argv.length || 값옵션.has(argv[i + 1]) || 깃발옵션.has(argv[i + 1])) throw 오류('BAD_ARGS', `${a} 뒤에 값이 없다`);
      const v = argv[++i];
      옵션[a] = 여러값옵션.has(a) ? [...(옵션[a] || []), v] : v;
      continue;
    }
    if (깃발옵션.has(a)) { 옵션[a] = true; continue; }
    if (a.startsWith('--')) throw 오류('BAD_ARGS', `모르는 옵션: ${a}`);
    if (명령 === null) 명령 = a; else 위치.push(a);
  }
  return { 명령, 옵션, 위치 };
}
// 직접 보내신 답장으로 닫은 초안. 나간 글을 읽지 못한 것까지 적었다고 하지 않는다
const 직접보냄글 = (들) => {
  const 못 = 들.filter((x) => !x.kept).length;
  return `직접 보내신 답장 ${들.length}건의 초안을 닫았어요. ${!못 ? '나간 글을 처음 초안 곁에 적었어요.' : `${못 === 들.length ? '' : `그중 ${못}건은 `}나간 글을 읽지 못해 처음 초안 곁에 적지 못했어요.`}`;
};
const 오류 = (code, message, extra = {}) => Object.assign(new Error(`${code}: ${message}`), { code, ...extra });

const 안쪽인가 = (뿌리, 대상) => { const r = path.relative(path.resolve(뿌리).toLowerCase(), path.resolve(대상).toLowerCase()); return !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r)); };
/** 운영 승인함 동기화를 이 회차에서 불러도 되는가 — 실제 --실행이고 원장과 승인 버스가 운영 자리이며 시험 자리나 시안 승인 격리 state가 아닐 때만 */
export function 동기허용({ 실행, env = process.env, 운영 = false } = {}) {
  if (!실행 || !운영) return false;
  return !(env.NODE_TEST_CONTEXT || env.SYNK_PREVIEW_APPROVAL_STATE);
}

/** 따로 둔 원장과 버스(운영 밖)로 진짜 작업실에 보내기 회차를 돌리려 하는가. 따로 둔 버스의 승인은 운영 승인함을 거치지 않은 것이다(12-13 GPT GB7) */
export const 보내기격리막음 = ({ 실행, 운영, 명령, 주입ws, 연결 } = {}) => Boolean(실행 && !운영 && ['동기화', '결정처리'].includes(명령) && !주입ws && !연결);

export async function main(argv, deps = {}) {
  const { 출력 = console.log, 경고 = console.warn, env = process.env, now, ws: 주입ws, 연결, 액션: 주입액션, 액션상태파일, 액션환경, 초안쓰기 = 기본초안쓰기, 말검사 = 기본말검사, 워크스페이스동기화, 임시뿌리 = os.tmpdir(), 시계 = Date.now, 잠금기다림ms = 5 * 60_000, 견적설정 } = deps;
  const { 명령, 옵션, 위치 } = 인자풀기(argv);
  const 실행 = Boolean(옵션['--실행']);
  const json = Boolean(옵션['--json']);
  const 보임 = (v, 글) => 출력(json ? JSON.stringify(v, null, 2) : 글);
  const 지금 = () => (typeof now === 'function' ? now() : now ?? Date.now());
  const 시작 = 시계();
  // --원장폴더를 적었으면 그 자리만 쓴다. 값이 비었거나 공백뿐이면 운영 기본 원장으로 돌아가지 않고 연결과 잠금 전에 멈춘다
  // (빈 환경 변수로 넘긴 따로 둔 원장 경로가 운영 원장이 되지 않게, 12회차 GPT)
  if (옵션['--원장폴더'] !== undefined && !String(옵션['--원장폴더']).trim()) throw 오류('BAD_ARGS', '--원장폴더 값이 비었다', { exitCode: 2 });
  const dir = 옵션['--원장폴더'] !== undefined ? path.resolve(옵션['--원장폴더']) : 기본원장폴더(env);
  const 쓰는명령 = ['동기화', '결정처리', '시험', '초안올리기', '풀기'].includes(명령);
  // 원장과 승인 버스 state는 둘 다 운영 자리이거나 둘 다 운영 밖이어야 한다. 경로를 풀어 운영 기본 자리와 견준다(운영 원장 경로를 --원장폴더로
  // 적고 버스만 임시로 주는 식의 짝 어긋남도 막는다, 12-12 GPT GA7 · GA14). 버스 경로 계산에는 실제 버스 모듈의 경로 함수만 쓴다(상태는 건드리지 않는다)
  const 버스경로 = require('../lib/텔레그램액션.js');
  const 버스파일 = 버스경로.상태경로(액션환경 || env, 액션상태파일);
  // 운영 기본 자리도 버스 경로를 정한 그 env로 본다(버스 경로와 운영 판정이 다른 env를 보지 않게, 12회차 카본 D)
  const 버스운영 = 버스경로.운영기본상태경로들(액션환경 || env).some((p) => 같은경로(p, 버스파일));
  const 원장운영 = 운영원장인가(dir, env);
  // 시험 자리에서만 운영 자리처럼 다뤄 볼 수 있다(원장, 버스, 작업실, 승인 동기화를 모두 주입한 시험이 승인함 반영 판정을 보게, 12-13 GPT GB4)
  const 운영 = env.NODE_TEST_CONTEXT && typeof deps.운영자리시험 === 'boolean' && 워크스페이스동기화 ? deps.운영자리시험 : 원장운영 && 버스운영;
  if (보내기격리막음({ 실행, 운영, 명령, 주입ws, 연결 })) {
    throw 오류('ISOLATED_NO_SEND', '따로 둔 원장과 승인 버스로는 진짜 작업실에 보내기 회차를 돌리지 않는다(운영 자리에서 돌리거나 시험 작업실을 주입한다)', { exitCode: 2 });
  }
  // 시험 자리(NODE_TEST_CONTEXT)에서는 작업실 연결, 액션 state, 임시 폴더 원장을 모두 주입해야 한다(운영 승인함과 운영 원장을 건드리지 않게).
  // 따로 둔 자리 막음 뒤에 본다(시험이 main 경로로 그 막음을 확인할 수 있게. 어느 쪽이 먼저 막아도 작업실에는 닿지 않는다, 12-13 카본 B5)
  if (env.NODE_TEST_CONTEXT && 명령 && (쓰는명령 || 명령 === '목록')) {
    if (!주입ws || (!액션상태파일 && !env.SYNK_TELEGRAM_ACTIONS_STATE) || !안쪽인가(임시뿌리, dir)) throw 오류('TEST_ISOLATION', '시험 자리에서는 ws, 액션 state, 임시 폴더 원장을 주입해야 한다', { exitCode: 2 });
  }
  // 시안 승인 격리 state(SYNK_PREVIEW_APPROVAL_STATE)를 켠 채로는 운영 원장과 운영 승인 버스에 쓰지 않는다. 운영 승인함 동기화를 부르지 않는 회차가
  // 운영 자리에 카드를 적고 반영 실패로 끝나지 않게 한다(12-14 카본 C)
  if (실행 && 쓰는명령 && 운영 && !env.NODE_TEST_CONTEXT && env.SYNK_PREVIEW_APPROVAL_STATE) {
    throw 오류('PREVIEW_STATE', '시안 승인 격리 state(SYNK_PREVIEW_APPROVAL_STATE)를 켠 채로는 운영 원장과 승인 버스에 쓰지 않는다(그 값을 비우거나 원장과 버스를 따로 준다)', { exitCode: 2 });
  }
  if (실행 && 쓰는명령 && 원장운영 !== 버스운영) {
    throw 오류('ISOLATION_MISMATCH', 원장운영 ? '운영 원장에는 운영 승인 버스 state로만 쓴다(SYNK_TELEGRAM_ACTIONS_STATE를 비우거나 원장도 따로 준다)' : '따로 둔 원장에는 따로 둔 승인 버스 state로만 쓴다(SYNK_TELEGRAM_ACTIONS_STATE)', { exitCode: 2 });
  }
  const 액션 = 주입액션 || 버스경로;
  // 액션환경: 시험이 승인 버스를 워크스페이스 채널과 임시 state로 묶어 넘긴다. 없으면 이 회차의 env를 그대로 넘긴다(격리 판정과 같은 state를 쓰게)
  const 액션옵션 = { ...(액션상태파일 ? { 상태파일: 액션상태파일 } : {}), env: 액션환경 || env };
  const ws = async () => 주입ws || (연결 ? 연결() : require('../작업실예약.js').connect());
  // 운영 자리에서는 승인함 반영(뒤 동기화)이 되어야 시험과 초안올리기가 성공이다. 운영 밖(시험 자리, 따로 둔 원장과 버스)은 이 PC 안에서 끝난다.
  // 반영은 동기화가 시간 안에 끝나 서버가 첫 판을 저장했고, 그 판에 이 카드(act:<토큰>)가 실렸을 때만 본다(판이 넘쳐 문의 답장 카드가 빠졌거나
  // 시간이 넘었거나 서버가 저장하지 않은 동기화를 반영으로 보지 않게, 12-13 GPT GC5)
  // 첫 판은 서버가 저장했다고 분명히 답한 것(ok와 stored가 참, 오류 없음)만 반영으로 본다(답이 비었거나 오류만 온 판을 성공으로 읽지 않게, 12-14 GPT GC3)
  // 동기화 자체가 오류를 함께 실어 온 판도 반영으로 보지 않는다(11회차 GPT)
  const 반영됨 = (뒤, 토큰) => !운영 || Boolean(뒤 && 뒤.ok === true && !뒤.error && !뒤.skipped && !뒤.timeout && 뒤.first && 뒤.first.ok === true && 뒤.first.stored === true && !뒤.first.error
    && /^[0-9a-f]{10}$/.test(String(토큰 || '')) && Array.isArray(뒤.fullItems) && 뒤.fullItems.includes(`act:${토큰}`));
  // 승인 동기화 결과는 상태와 가린 오류 글만 남긴다. 동기화 오류 글에 손님 메일이나 전화가 섞여 와도 경고와 --json 출력으로 새지 않게 한다(12-13 GPT GC4)
  // 판마다 ok와 stored는 참일 때만 참으로 옮긴다(없거나 다른 값은 거짓, 12-14 GPT GC3)
  const 판칸 = (x) => (x && typeof x === 'object' ? { ok: x.ok === true, stored: x.stored === true, ...(x.error || x.reason ? { error: 오류글(x.error || x.reason, 160) } : {}) } : undefined);
  const 안전동기 = (r) => (r && typeof r === 'object' ? {
    // 동기화가 ok라고 분명히 답한 것만 ok로 옮긴다(답에 ok가 없으면 반영으로 보지 않게, 12-14 GPT GC3)
    ok: r.ok === true, ...(r.skipped ? { skipped: true } : {}), ...(r.timeout ? { timeout: true } : {}),
    ...(r.reason ? { reason: 오류글(r.reason, 80) } : {}), ...(r.error ? { error: 오류글(r.error, 200) } : {}),
    ...(r.first ? { first: 판칸(r.first) } : {}), ...(r.second ? { second: 판칸(r.second) } : {}), ...(r.third ? { third: 판칸(r.third) } : {}),
    // 첫 판에 실린 문의 답장 카드의 승인함 항목 id(act:<토큰>)만 옮긴다(손님 정보가 없는 무작위 토큰이다)
    ...(Array.isArray(r.fullItems) ? { fullItems: r.fullItems.filter((x) => typeof x === 'string' && /^act:[0-9a-f]{10}$/.test(x)).slice(0, 200) } : {}),
  } : null);
  const 동기 = (동기허용({ 실행, env, 운영 }) || (운영 && 실행 && env.NODE_TEST_CONTEXT && 워크스페이스동기화)) ? async (이름, 한도ms = 동기한도ms(시계() - 시작)) => {
    let r;
    // 승인 동기화에도 카드를 적은 그 버스(같은 env와 state 파일)를 넘긴다(격리 판정과 같은 env를 보게, 12-14 카본 C). 버스 state 파일을 따로 준 회차는
    // 동기화가 따로 둔 state로 보고 운영 승인함에 올리지 않는다(다른 버스를 운영 승인함에 올리지 않게, 12회차 카본 D)
    // 초안 마감 뒤의 3분 안에 중간과 뒤 동기화에 각 1분, 나머지는 결정 처리와 원장 기록에 남긴다.
    try {
      r = await (워크스페이스동기화 || ((o) => 동기모듈().비차단동기화(o)))({
        env: 액션환경 || env, ...(액션상태파일 ? { 액션상태파일 } : {}),
        시간제한ms: 한도ms,
      });
    } catch (e) { r = { ok: false, error: 오류글(e?.message || e, 200) }; }
    try { const 글 = 동기모듈().동기화경고(이름, r); if (글) 경고(오류글(글, 400)); } catch { /* 경고만 못 남긴다 */ }
    // 부른 동기화가 객체가 아닌 답을 돌려주면 판을 저장했는지 모르는 실패로 본다(부르지 않은 회차의 null과 섞지 않게, 13회차 카본 E2)
    return 안전동기(r) || { ok: false, error: '동기화 답의 꼴이 달라요' };
  } : async () => null;

  if (명령 === '목록') {
    // 원장이 없으면 빈 원장이다(원장읽기). 있는데 못 읽으면(깨짐, 꼴 다름, 권한) 막힘과 대기를 알 수 없다고 보인다(12-13 GPT GC8)
    let 원장 = { groups: {}, cards: {} };
    let 원장오류 = '';
    try { 원장 = 원장읽기(dir); } catch (e) { 원장오류 = /^[A-Z_]+$/.test(String(e?.code || '')) ? e.code : '까닭 모름'; }
    const 목록연결 = await ws();
    // 초안 회차와 같이 발송 기록도 읽어 남은 카드를 다시 올릴지 새로 쓸지 가른다. 못 읽으면 그 묶음은 모른다고 보인다(12-14 GPT GC5)
    let 기록 = null;
    try { 기록 = await 발송기록(목록연결); } catch { 기록 = null; }
    const 원목록 = await 문의목록(목록연결);
    const 목록 = 보낸행덧씌우기(원목록, 원장);
    // 초안 회차와 같은 판단(묶음판단)으로 그 묶음이 지금 어디에 있는지 보인다(12-13 카본 B5)
    const 버스 = 버스읽기(액션, { ...액션옵션, 지금: 지금() });
    const 상태 = (g) => {
      if (원장오류) return { state: `원장을 읽지 못해 알 수 없음(${원장오류})` };
      const { why, repost } = 묶음판단({ g, 원장, 버스, now: 지금(), 기록 });
      // 막은 카드의 지문 앞자리를 함께 보인다. 주소가 바뀐 문의도 그 값으로 풀 수 있다(12-13 GPT GC9).
      // 보내던 카드가 나갔을 수도 있는 시도를 겪었으면(응답을 잃음 등) 보내는 중이 아니라 확인 대기로 보인다
      if (why === 'held') {
        const c = 막힌카드(원장, g);
        // 풀기는 나갔는지 모르는 카드만 닫으므로 그 카드일 때만 앞자리를 보인다(보내던 카드는 결정 회차가 스스로 정리한다)
        const fp = c?.state === 'uncertain' ? Object.entries(원장.cards).find(([, x]) => x === c)?.[0] || '' : '';
        return { state: c?.state === 'sending' && !c.maybeSent ? '보내는 중' : '보냈는지 확인 대기', ...(fp ? { holdCard: fp.slice(0, 12) } : {}) };
      }
      if (why === 'rejected') return { state: '보내지 않기로 한 문의' };
      if (why === 'too-many') return { state: '문의가 100건을 넘어 직접 답할 문의' };
      if (why === 'posted') return { state: '승인함에서 결정 대기' };
      if (why === 'resting') return { state: '초안 실패로 쉬는 중' };
      if (!repost) return { state: '새로 쓸 차례' };
      const 낡음 = 남은카드낡음(repost, g, 기록);
      if (낡음 === null) return { state: '다시 올릴지 새로 쓸지 모름(발송 기록을 읽지 못함)' };
      return { state: 낡음 ? '새로 쓸 차례' : '승인함에 다시 올릴 차례' };
    };
    const 줄 = 원장묶기(목록, 원장).map((g) => ({ ref: g.refId.slice(0, 16), rows: g.rows.length, ...(g.later.length ? { later: g.later.length } : {}), waitingHours: 기다린시간(g, 지금()), language: 언어짐작(g), screens: 맞은화면들(g), ...상태(g) }));
    const 글 = 줄.length ? 줄.map((x) => `${x.ref}  문의 ${x.rows}건${x.later ? `(이어서 답할 ${x.later}건)` : ''}  ${x.waitingHours}시간째  ${x.language}  ${x.state}${x.holdCard ? `(풀기: ${x.holdCard})` : ''}  ${x.screens.join(', ') || '사실표 없음'}`).join('\n') : '답장을 기다리는 문의가 없어요.';
    // 함께 답했지만 답장함으로 옮기지 못한 문의(시도 상한에 닿아 사람이 옮길 것)도 보인다(12-14 GPT GD9)
    // 그사이 사람이 답하거나 닫은 행은 지금 문의 접수의 행(덧씌우기 전)으로 걸러 세지 않는다. 사람이 다른 초안을 적어 두어 덮지 않은 행도 보인다(11회차 GPT)
    const 못 = 원장오류 ? { 손: [], 쥠: [] } : 못옮긴행들(원장, new Map(원목록.map((r) => [r.id, r])));
    const 손 = 못.손;
    const 손글 = 손.map((x) => `${x.ref}  함께 답장한 문의 ${x.rows}건을 답장함으로 옮기지 못했어요. 문의 접수에서 답변 완료로 바꿔 주세요.`);
    const 쥔글 = 못.쥠.map((x) => `${x.ref}  함께 답장한 문의 ${x.rows}건에 다른 초안이 적혀 있어 그대로 두었어요. 문의 접수에서 확인해 마무리해 주세요.`);
    // 승인 버스를 읽지 못했으면 승인함 대기 상태는 이 PC의 원장 기록으로만 보이니 그렇다고 알리고 실패로 끝낸다(12회차 카본 D)
    const 버스못읽음 = !원장오류 && 버스 === null;
    보임(원장오류 ? { ledgerError: 원장오류, groups: 줄 } : (손.length || 못.쥠.length || 버스못읽음 ? { groups: 줄, ...(버스못읽음 ? { busUnread: true } : {}), ...(손.length ? { stuck: 손 } : {}), ...(못.쥠.length ? { held: 못.쥠 } : {}) } : 줄),
      [원장오류 ? `원장을 읽지 못했어요(${원장오류}). 막힘과 대기 상태는 알 수 없어요.` : '', 버스못읽음 ? '이 PC의 승인 대기 목록을 읽지 못해 승인함 대기 상태는 이 PC의 답장 기록으로만 보여요.' : '', 글, ...손글, ...쥔글].filter(Boolean).join('\n'));
    return 원장오류 || 손.length || 버스못읽음 ? 1 : 0;
  }

  if (명령 === '동기화' || 명령 === '결정처리' || 명령 === '시험') {
    const 시험행 = 명령 === '시험' ? String(위치[0] || '') : '';
    if (명령 === '시험' && !시험행) throw 오류('BAD_ARGS', '시험할 기능 점검 문의 id를 준다');
    // --최대는 0부터 10까지의 정수만 받는다(12-14 GPT GC6)
    if (옵션['--최대'] !== undefined && !/^(?:[0-9]|10)$/.test(String(옵션['--최대']))) throw 오류('BAD_ARGS', '--최대는 0부터 10까지의 정수다', { exitCode: 2 });
    const 최대 = 명령 === '시험' ? 1 : Number(옵션['--최대'] ?? 3);
    // 결정처리와 시험은 앞 회차가 끝나기를 기다린다. 예약 동기화는 겹치면 이번 회차를 건너뛴다(다음 회차가 이어 한다)
    const 잠금풀기 = 실행 ? await 잠금잡기(dir, { 기다림ms: 명령 === '동기화' ? 0 : 잠금기다림ms }) : () => {};
    if (!잠금풀기) {
      // 시험은 카드를 올려 보는 것이 일이라 잠금을 못 잡으면 실패다(12-12 GPT GA14)
      if (명령 === '시험') { 보임({ ok: false, busy: true }, '시험 실패: 다른 문의 답장 회차가 원장을 쥐고 있어 시험 카드를 올리지 못했어요. 잠시 뒤 다시 하세요.'); return 1; }
      // 결정처리가 결정을 하나도 처리하지 못하고 끝나면 실패로 알린다. 그 결정은 원장을 쥔 동기화 회차가 초안 뒤에 처리한다(12-13 카본 C3)
      if (명령 === '결정처리') { 보임({ ok: false, busy: true }, '다른 문의 답장 회차가 원장을 쥐고 있어 결정을 처리하지 못했어요. 그 회차가 초안을 쓴 뒤 처리해요.'); return 1; }
      보임({ ok: true, busy: true }, '다른 문의 답장 회차가 돌고 있어 이번 회차는 건너뛰었어요.');
      return 0;
    }
    try {
      // 결정 처리는 방금 받은 승인을 보내려고 띄운 것이라 앞 동기화를 오래 기다리지 않는다(메일이 늦어지지 않게). 결과를 되비추는 뒤 동기화만 넉넉히 기다린다
      const 앞 = 명령 === '시험' ? null : await 동기(`문의 답장 ${명령} 앞`, 명령 === '결정처리' ? 10_000 : undefined);
      const 연결된 = await ws();
      const 결정회차부름 = async () => 결정회차({ ws: 연결된, 액션, 액션옵션, dir, now: 지금() });
      const 결정 = 실행 && 명령 !== '시험' ? await 결정회차부름() : null;
      const 초안 = 명령 === '결정처리' ? null : await 초안회차({ ws: 연결된, 액션, 액션옵션, dir, 초안쓰기, now: 지금(), 최대, 실행, 시험행, 마감: 시작 + 회차마감ms, 시계 });
      // 초안을 쓰는 동안(길면 27분) 승인함에서 정한 결정은 그사이 띄운 결정처리가 잠금을 못 잡아 처리하지 못한다. 초안 뒤에 한 번 더 처리한다(12-13 카본 C3)
      // 그 결정은 승인함 동기화가 받아 와야 이 PC의 승인 버스에 들어오니, 초안을 쓴 회차는 두 번째 결정 처리 전에 동기화를 한 번 더 부른다(12-14 GPT GC4)
      let 중간 = null;
      if (결정 && 명령 === '동기화') {
        if (초안?.candidates?.length) 중간 = await 동기(`문의 답장 ${명령} 중간`);
        const 뒤결정 = await 결정회차부름();
        for (const k of ['sent', 'rejected', 'skipped', 'failed', 'retry']) 결정[k].push(...뒤결정[k]);
        결정.reconciled += 뒤결정.reconciled;
        결정.unmoved = 뒤결정.unmoved;
        결정.stuck = 뒤결정.stuck;
        결정.held = 뒤결정.held;
        결정.newHeld = (결정.newHeld || 0) + (뒤결정.newHeld || 0);
        결정.overwrote = (결정.overwrote || 0) + (뒤결정.overwrote || 0);
        결정.badCards = 뒤결정.badCards;
        결정.unchecked = 뒤결정.unchecked;
      }
      const 뒤 = await 동기(`문의 답장 ${명령} 뒤`);
      // 시험 회차는 카드 한 장이 실제로 올라가고(동기화를 부른 회차면) 승인함 반영까지 되어야 성공이다(12-12 GPT GA18)
      const 올린것 = [...(초안?.drafted || []), ...(초안?.reposted || [])];
      const 시험됨 = 명령 !== '시험' || !실행 || (올린것.length === 1 && 반영됨(뒤, 올린것[0].token));
      // 함께 답했지만 시도 상한까지 답장함으로 옮기지 못한 문의가 있으면 사람이 옮길 때까지 실패로 알린다(그 문의는 아직 새 문의로 보인다, 12-14 GPT GD9)
      // 발송 기록이나 목록을 못 읽어 초안을 쓰지 못한 묶음이 있으면 회차를 실패로 알린다(정상 회차로 보이지 않게, 11회차 GPT)
      const 못읽음 = 실행 ? (초안?.skipped || []).filter((x) => x.why === 'list').length : 0;
      // 초안 회차가 처음부터 문의 목록을 읽지 못했으면 이번 회차는 초안을 하나도 보지 못했다(13회차 카본 E1)
      const 목록못읽음 = Boolean(초안?.listFailed);
      // 나갔는지 모르는 답장이 그 분의 답할 문의를 막고 있으면 사람이 확인해 풀 때까지 회차를 실패로 알린다. 함께 답한 문의에 사람이 적은 다른 초안이 있어
      // 덮지 않은 회차도 실패로 알린다. 앞 회차 일을 맞추다 찾은 것은 승인함 결과 글이 없는 길이고(12-14 Fable 설계 검토 4-3), 보내며 찾은 것도
      // 승인함 판이 넘치면 완료 카드의 결과 글이 빠질 수 있다(12회차 GPT)
      const 막힘 = 실행 ? (초안?.skipped || []).filter((x) => x.uncertain).length : 0;
      // 운영 자리의 예약 동기화는 승인함에서 결정을 기다리는 문의 답장 카드가 실제로 판에 실렸는지도 본다. 판이 넘쳐 빠진 카드는 다음 동기화가 다시 올리지만
      // 그사이 손님은 답을 기다리니 반영 대기로 알리고 회차를 실패로 끝낸다. 동기화가 판을 저장하지 못했으면 그 경고가 따로 나간다(11회차 GPT)
      // 승인함 판을 저장했다고 분명히 답한 동기화만 판에 실린 카드를 가른다. 동기화가 실패했으면(오류, 시간제한, 판 저장 실패, 예외) 결정을 기다리는
      // 카드 모두를 반영을 확인하지 못한 카드로 세어 회차를 실패로 알린다(경고 한 줄만으로 끝내지 않는다). 건너뜀은 다른 동기화가 도는 중이라 세지 않는다(12회차 GPT)
      // 첫 판의 오류까지 본다(반영됨과 같은 잣대, 13회차 GPT)
      const 판저장됨 = Boolean(뒤 && 뒤.ok === true && !뒤.error && !뒤.timeout && 뒤.first?.ok === true && 뒤.first?.stored === true && !뒤.first?.error && Array.isArray(뒤.fullItems));
      const 동기실패 = Boolean(뒤 && !뒤.skipped && !판저장됨);
      // 운영 자리의 실행은 결정을 기다리는 카드가 없어도 판 저장 실패를 회차 실패로 알린다. 처리한 결정의 결과가 승인함에 반영됐는지 모른다(13회차 GPT)
      const 저장실패 = 운영 && 실행 && 명령 !== '시험' && 동기실패;
      // 승인 버스를 읽지 못하면 반영을 확인하지 못한 것이다(빈 버스로 읽어 성공으로 끝내지 않게, 12회차 카본 D)
      const 반영볼때 = 운영 && 실행 && 명령 !== '시험' && (판저장됨 || 동기실패);
      const 끝버스 = 반영볼때 ? 버스읽기(액션, { ...액션옵션, 지금: 지금() }) : null;
      const 버스못읽음 = Boolean(반영볼때 && !끝버스);
      // 토큰 꼴이 깨진 대기 카드는 판에 실릴 수 없으니 빼지 않고 반영을 확인하지 못한 카드로 센다(13회차 카본 E2)
      const 안실림 = 끝버스
        ? [...끝버스.values()].filter((it) => it.status === 'pending' && it.channel === 'workspace' && !(판저장됨 && /^[0-9a-f]{10}$/.test(String(it.token || '')) && 뒤.fullItems.includes(`act:${it.token}`))).length
        : 0;
      const r = { ok: !(초안?.failed?.length) && !(결정?.failed?.length) && !(결정?.stuck?.length) && 시험됨 && !못읽음 && !목록못읽음 && !안실림 && !버스못읽음 && !막힘 && !(결정?.newHeld) && !(결정?.overwrote) && !(결정?.badCards) && !(결정?.unchecked) && !저장실패, execute: 실행, decisions: 결정, drafts: 초안, ...(안실림 ? { unreflected: 안실림 } : {}), ...(버스못읽음 ? { busUnread: true } : {}), ...(저장실패 ? { syncFailed: true } : {}), ...(목록못읽음 ? { listFailed: true } : {}), workspaceSync: { before: 앞, ...(중간 ? { middle: 중간 } : {}), after: 뒤 } };
      const 줄 = [
        실행 ? `${명령}: 실행` : `${명령}: 미리보기(모델, 원장, 승인함, 메일 0회)`,
        ...(결정 ? [`결정: 보냄 ${결정.sent.length}, 보내지 않음 ${결정.rejected.length}, 건너뜀 ${결정.skipped.length}, 실패 ${결정.failed.length}, 다시 시도 ${결정.retry.length}, 앞 회차 정리 ${결정.reconciled}`] : []),
        ...(결정?.rejected?.some((x) => x.byHand) ? [직접보냄글(결정.rejected.filter((x) => x.byHand))] : []),
        ...(초안 ? [`초안: 후보 ${초안.candidates.length}, 올림 ${초안.drafted.length}, 다시 올림 ${초안.reposted.length}, 건너뜀 ${초안.skipped.length}, 실패 ${초안.failed.length}`] : []),
        ...(초안?.failed || []).map((x) => `실패 ${x.ref}: ${(x.why || []).join(' / ')}`),
        ...(결정?.failed || []).map((x) => `보내기 실패 ${x.ref}: ${x.code}`),
        ...(결정?.unmoved ? [`함께 답장한 문의 ${결정.unmoved}건은 아직 답장함으로 옮기지 못해 다음 회차에 다시 옮겨요.`] : []),
        ...(결정?.stuck || []).map((x) => `${x.ref}: 함께 답장한 문의 ${x.rows}건을 여러 번 옮기지 못했어요. 문의 접수에서 답변 완료로 바꿔 주세요.`),
        ...(결정?.held || []).map((x) => `${x.ref}: 함께 답장한 문의 ${x.rows}건에 다른 초안이 적혀 있어 그대로 두었어요. 문의 접수에서 확인해 마무리해 주세요.`),
        ...(못읽음 ? [`문의 목록이나 발송 기록을 읽지 못해 ${못읽음}묶음의 초안을 쓰지 못했어요. 다음 회차에 다시 해요.`] : []),
        ...(목록못읽음 ? ['문의 목록을 읽지 못해 이번 회차는 초안을 쓰지 못했어요. 다음 회차에 다시 해요.'] : []),
        ...(막힘 ? [`나갔는지 모르는 답장 때문에 ${막힘}묶음의 초안을 쓰지 않았어요. 목록에서 「보냈는지 확인 대기」인 문의를 확인하고 풀기로 닫아 주세요.`] : []),
        ...(결정?.newHeld ? [`함께 답한 문의 ${결정.newHeld}건에 다른 초안이 적혀 있어 덮지 않았어요. 문의 접수에서 확인해 마무리해 주세요.`] : []),
        // 사람 초안이 보낸 본문으로 바뀐 일, 열쇠와 내용이 맞지 않는 이 PC의 답장 기록, 읽지 못해 맞추지 못한 앞 회차 일도 회차 실패로 알린다(12회차 GPT)
        ...(결정?.overwrote ? [`보낸 문의 ${결정.overwrote}건에 사람이 적어 둔 다른 초안이 보낸 본문으로 바뀌었어요. 문의 접수에서 확인해 주세요.`] : []),
        ...(결정?.badCards ? [`이 PC의 답장 기록 ${결정.badCards}건이 처음 적은 내용과 달라 그 답장의 문의는 건드리지 않았어요. 문의 접수에서 직접 확인해 주세요.`] : []),
        ...(결정?.unchecked ? [`문의 목록이나 발송 기록을 읽지 못해 앞서 보내던 답장 ${결정.unchecked}건의 뒷정리를 확인하지 못했어요. 다음 회차에 다시 봐요.`] : []),
        ...(안실림 ? [`승인함 반영을 확인하지 못한 답장 카드가 ${안실림}장 있어요(동기화가 실패했거나 판이 넘쳤을 수 있어요). 다음 동기화에서 다시 올려요.`] : []),
        ...(버스못읽음 ? ['이 PC의 승인 대기 목록을 읽지 못해 승인함 반영을 확인하지 못했어요. 다음 동기화에서 다시 봐요.'] : []),
        ...(저장실패 && !안실림 ? ['승인함 동기화가 판을 저장하지 못해 결정 결과가 승인함에 반영됐는지 확인하지 못했어요. 다음 동기화에서 다시 봐요.'] : []),
        // 문의가 100건을 넘는 분은 자동으로 쓰지 않는다. 문의 접수의 미응답 알림이 그 분을 알린다(13회차 GPT)
        ...((초안?.skipped || []).some((x) => x.why === 'too-many') ? [`문의가 100건을 넘어 자동으로 쓰지 않은 분이 ${(초안?.skipped || []).filter((x) => x.why === 'too-many').length}명 있어요. 문의 접수에서 직접 답해 주세요.`] : []),
        ...(시험됨 ? [] : ['시험 실패: 시험 카드가 올라가지 않았거나 운영 승인함 반영에 실패했어요. 기능 점검 문의 id와 동기화 경고를 확인하세요.']),
      ];
      보임(r, 줄.join('\n'));
      return r.ok ? 0 : 1;
    } finally { 잠금풀기(); }
  }

  if (명령 === '풀기') {
    const 앞자리 = String(위치[0] || '').trim();
    if (앞자리.length < 8) throw 오류('BAD_ARGS', '풀 카드의 묶음열쇠(목록의 ref)나 카드 지문 앞자리를 8자 이상 준다', { exitCode: 2 });
    // 앞자리가 여러 분의 카드에 맞으면 미리보기와 실행 모두 멈춘다(실행.mjs 풀기와 같은 잣대, 14회차 GPT)
    const 고르기 = (원장) => {
      const 골라 = Object.entries(원장.cards).filter(([fp, c]) => c?.state === 'uncertain' && (String(c.refId || '').startsWith(앞자리) || fp.startsWith(앞자리)));
      if (new Set(골라.map(([, c]) => String(c.refId || ''))).size > 1) throw 오류('AMBIGUOUS', '앞자리가 여러 분의 카드에 맞는다. 목록의 풀기 값(카드 지문 앞자리 12자)을 준다', { exitCode: 2 });
      return 골라;
    };
    const 줄들 = (골라) => 골라.map(([fp, c]) => `${fp.slice(0, 12)}  묶음 ${String(c.refId || '').slice(0, 16)}  문의 ${(c.rowIds || []).length}건  보내기 시도 ${c.sendAttemptedAt || '모름'}`);
    if (!실행) {
      const 골라 = 고르기(원장읽기(dir));
      보임({ preview: true, cards: 골라.map(([fp, c]) => ({ fp: fp.slice(0, 12), ref: String(c.refId || '').slice(0, 16), rows: (c.rowIds || []).length })) },
        골라.length ? [`미리보기: 나갔는지 모르는 카드 ${골라.length}장을 닫는다(--실행). 닫으면 그 분의 답할 문의에 새 초안을 다시 올려요.`, ...줄들(골라)].join('\n') : '그 앞자리로 찾은 나갔는지 모르는 카드가 없어요.');
      return 0;
    }
    const 잠금풀기 = await 잠금잡기(dir, { 기다림ms: 잠금기다림ms });
    if (!잠금풀기) throw 오류('BUSY', '다른 문의 답장 회차가 원장을 쥐고 있다. 잠시 뒤 다시', { exitCode: 1 });
    try {
      const 원장 = 원장읽기(dir);
      const 골라 = 고르기(원장);
      const n = 카드풀기({ 원장, 앞자리, now: 지금() });
      if (n) 원장쓰기(dir, 원장, { now: 지금() });
      보임({ ok: true, released: n }, n ? [`나갔는지 모르는 카드 ${n}장을 닫았어요. 그 분의 답할 문의가 남아 있으면 다음 회차에 새 초안을 올려요.`, ...줄들(골라)].join('\n') : '그 앞자리로 찾은 나갔는지 모르는 카드가 없어요.');
      return 0;
    } finally { 잠금풀기(); }
  }

  if (명령 === '초안올리기') {
    const ids = String(옵션['--문의'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!ids.length) throw 오류('BAD_ARGS', '--문의 <id,id>를 준다');
    if (!옵션['--본문파일'] || !옵션['--제목'] || !옵션['--말']) throw 오류('BAD_ARGS', '--말, --제목, --본문파일을 준다');
    // 파일을 못 읽으면 경로를 오류 글에 싣지 않는다(파일 이름에 손님 주소나 이름이 들어 있을 수 있다, 12-12 GPT GA10)
    const 읽기 = (p, 이름) => {
      try { return fs.readFileSync(path.resolve(p), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim(); } catch (e) { throw 오류('FILE_READ', `${이름}을 읽지 못했다(${/^[A-Z]+$/.test(String(e?.code || '')) ? e.code : '까닭 모름'})`, { exitCode: 2 }); }
    };
    const draft = {
      language: String(옵션['--말']).trim().toLowerCase(), subject: String(옵션['--제목']).trim(), body: 읽기(옵션['--본문파일'], '본문 파일'),
      korean: 옵션['--뜻파일'] ? 읽기(옵션['--뜻파일'], '뜻 파일') : '', context: String(옵션['--맥락'] || '').trim(), check: (옵션['--확인'] || []).map((x) => String(x).trim()).filter(Boolean),
    };
    // 답할 묶음을 찾아 검사한다. 원장에 보낸 기록이 있는 행은 답한 것으로 본다(초안 회차와 같은 눈으로 묶는다).
    // 잠금을 잡은 뒤에 한 번 더 한다(말 검사를 기다리는 사이 보내졌거나 새 문의, 개인정보 요청이 들어왔을 수 있다, 12-12 카본 A6)
    const 준비보기 = (group, 볼) => {
      const 준비 = 카드준비({ group, draft: 볼, now: 지금() });
      if (!준비.ok) throw 오류(준비.code, 준비.problems.join(' / '), { exitCode: 2 });
    };
    const 묶음찾기 = (목록, 원장) => {
      const 덧 = 보낸행덧씌우기(목록, 원장);
      const 행들 = ids.map((id) => 덧.find((r) => r.id === id));
      if (행들.some((r) => !r)) throw 오류('ROW_MISSING', '없는 문의 id가 있다', { exitCode: 2 });
      if (행들.some((r) => !답할행인가(r))) throw 오류('NOT_ACTIONABLE', '답장을 기다리는 문의가 아니거나 개인정보 요청으로 보이는 것이 있다', { exitCode: 2 });
      if (new Set(행들.map((r) => 주소열쇠(r.email))).size !== 1) throw 오류('MIXED_SENDERS', '한 분의 문의만 함께 올린다', { exitCode: 2 });
      // 먼저 온 쪽을 보내지 않기로 하면 미룬 쪽이 지금 묶음이 된다. 사람이 그 뒤 먼저 온 쪽에 다시 답을 쓸 수도 있어 거절을 보지 않은 묶음도 함께 본다
      const 볼묶음 = [원장묶기(덧, 원장), 묶기(덧)].map((x) => x.find((g) => g.refId === 묶음열쇠(행들[0].email))).filter(Boolean);
      const group = 볼묶음.find((g) => 묶음서명(g) === [...ids].sort().join(','));
      if (!group && 볼묶음[0]?.later.some((r) => ids.includes(r.id))) throw 오류('LATER_GROUP', `이 분은 가게 한 장과 견적 문의를 함께 보내 따로 답한다. 먼저 온 문의 ${볼묶음[0].rows.length}건에 답하거나 보내지 않기로 한 다음 나머지를 올린다`, { exitCode: 2 });
      if (!group) throw 오류('PARTIAL_GROUP', `그 분의 답할 문의는 ${볼묶음[0]?.rows.length ?? 0}건이다. 전부 함께 준다(개인정보 요청이 있는 분은 자동 답장에서 뺀다)`, { exitCode: 2 });
      if (막힌카드(원장, group)) throw 오류('HELD', '이 분께 보내던 답장이 나갔는지 아직 확인하지 못했다. 문의 접수의 「메일 발송됨」 표시와 회사 메일의 보낸 편지함을 먼저 본다(표시가 없어도 나갔을 수 있다)', { exitCode: 2 });
      // 그 분의 지켜볼 문의가 100건을 넘으면 보낼 때 서버 확인 값 상한에 걸려 보낼 수 없다. 자동 초안과 같은 잣대로 카드를 올리지 않는다(13회차 카본 E3)
      if (감시id(group).length > 100) throw 오류('TOO_MANY', '이 분의 문의가 100건을 넘어 자동 답장으로 보낼 수 없다. 문의 접수에서 직접 답한다', { exitCode: 2 });
      // 올릴 때와 같은 카드 준비(검사, 선택 칸 가림, 다시 검사, 카드 자리)로 미리 본다
      준비보기(group, draft);
      return group;
    };
    const 처음연결 = await ws();
    // 말 검사와 잠금을 기다리기 전에 그 분의 문의마다 발송 기록을 읽어 둔다. 카드에는 이 기록을 적고, 잠금을 잡은 뒤 다시 읽어 그사이 그 분께 메일이
    // 나갔으면 올리지 않는다(기다리는 사이 나간 메일을 카드를 쓸 때 본 기록으로 적지 않게, 12-13 카본 C2). 실행 때는 문의 목록보다 먼저 읽는다
    // (이 기록에 든 메일은 목록에도 보이고, 목록을 읽은 뒤 나간 메일은 잠금 뒤 다시 읽기가 잡는다, 12-14 GPT GC1)
    const 발송기록읽기 = async (연결) => { try { return await 발송기록(연결); } catch { throw 오류('LIST_FAILED', '문의 접수의 발송 기록을 읽지 못했다. 잠시 뒤 다시 올린다', { exitCode: 1 }); } };
    // 미리보기도 같은 기록을 읽어야 올린 카드와 같은 확인할 것이 나온다(직접 보내신 메일의 값을 되짚은 글). 못 읽으면 미리보기만 기록 없이 보인다
    const 본기록 = 실행 ? await 발송기록읽기(처음연결) : await 발송기록(처음연결).catch(() => null);
    const 처음 = 묶음찾기(await 문의목록(처음연결), 원장읽기(dir));
    const 견적들 = 권리경고(draft) ? [] : 견적대상(처음);
    // 손으로 쓴 글도 자동 초안과 같이 정해 둔 것에 견준다. 다시 쓰게 하지 않고 찾은 것을 「확인할 것」에 적는다. 가게 한 장의 답은 견줄 바탕이 그 한 장이라 뺀다
    const 찾은 = 세가지안내(처음) ? [] : 정한것대조(draft, { ...맥락만들기(처음, { now: 지금(), 보낸기록들: 본기록 }), 견적안내: 견적안내(견적들) }).확인;
    const 낼초안 = { ...draft, check: 확인합치기(찾은, draft.check) };
    // 찾은 줄까지 더한 카드가 실제로 올라갈 꼴이다
    if (찾은.length) 준비보기(처음, 낼초안);
    // 미리보기는 이 PC 안의 검사로 끝낸다. 말 검사(카본)는 --실행 때만 부른다(12-12 GPT GA13)
    if (!실행) {
      const 검사말 = 옵션['--검사생략'] ? '건너뜀(--검사생략)' : 말검사필요(draft.language) ? '--실행 때 하고 결과를 카드에 싣는다' : '한국어, 영어라 하지 않는다';
      const 견적말 = 견적들.length ? ` 견적 ${견적들.length}건도 함께 싣는다.` : '';
      보임({ preview: true, ref: 처음.refId.slice(0, 16), rows: 처음.rows.length, check: 낼초안.check.length, found: 찾은 },
        [`미리보기: 문의 ${처음.rows.length}건에 이 초안을 승인함 카드로 올린다(--실행).${견적말} 말 검사: ${검사말}. 확인할 것 ${낼초안.check.length}줄`, ...찾은.map((x) => `- ${x}`)].join('\n'));
      return 0;
    }
    const 처음이름들 = 손님이름들([...처음.rows, ...처음.history]);
    // 말 검사는 카본 하나만 부른다(밖의 맞춤법 서비스는 쓰지 않는다, 12-14 Fable 설계 검토)
    const review = 옵션['--검사생략'] ? null : await 말검사(draft, { 이름들: 처음이름들 });
    // 말 검사가 필요한 말인데 --검사생략 없이 결과가 아예 없으면 받지 못한 것으로 본다(검사 생략과 섞지 않는다, 12회차 GPT)
    if (!옵션['--검사생략'] && 말검사필요(draft.language) && !review) throw 오류('CHECK_FAILED', '말 검사를 받지 못했다. 잠시 뒤 다시 하거나 뜻을 따로 확인했으면 --검사생략으로 올린다', { exitCode: 1 });
    // 말 검사를 받지 못했으면 올리지 않는다(뜻을 확인하지 못한 현지어 답장, 12-12 카본 B3). 직역에 손님 이름이 보이면 본문에 이름이 있는 것이다(GPT GB3)
    if (review && !['정상', '어색', '파손'].includes(review.verdict)) throw 오류('CHECK_FAILED', '말 검사를 받지 못했다. 잠시 뒤 다시 하거나 뜻을 따로 확인했으면 --검사생략으로 올린다', { exitCode: 1 });
    if (검사에이름(review, 처음이름들)) throw 오류('DRAFT_INVALID', '말 검사 직역에 손님 이름이 보인다. 본문에서 이름을 빼고 다시 올린다', { exitCode: 2 });
    // 견적 문의는 자동 초안과 같은 셈으로 견적을 함께 싣는다(없으면 카드올리기가 거절해 고친 초안으로 바꿀 수 없었다, 12-25). 그리는 데 시간이
    // 걸려 잠금 앞에서 준비하고, 그사이 문의가 바뀌었으면 잠금 뒤 견주기(ROW_CHANGED)가 올리지 않는다
    const 견적 = 견적들.length && (원장운영 || 견적설정?.folder) ? 견적준비(견적들, 묶음서명(처음), 지금(), { 제한ms: 120_000, ...견적설정 }) : null;
    const 잠금풀기 = await 잠금잡기(dir, { 기다림ms: 잠금기다림ms });
    if (!잠금풀기) throw 오류('BUSY', '다른 문의 답장 회차가 원장을 쥐고 있다. 잠시 뒤 다시', { exitCode: 1 });
    try {
      const 원장 = 원장읽기(dir);
      const 연결 = await ws();
      const group = 묶음찾기(await 문의목록(연결), 원장);
      const 새기록 = await 발송기록읽기(연결);
      // 처음 읽은 그 분의 문의 전부(답할 문의와 다른 기록)와 지금을 견준다. 새로 들어온 문의(닫힌 채 들어온 것도), 없어진 문의, 글이나 분류나 상태가
      // 바뀐 문의가 있으면 올리지 않는다(그 문의를 읽지 못한 초안을 그 문의까지 본 카드로 적지 않게, 12-14 GPT GC2, 카본 C)
      const 행꼴 = (r) => `${행지문(r)}:${String(r.status || '')}`;
      const 처음꼴 = new Map([...처음.rows, ...처음.history].map((r) => [r.id, 행꼴(r)]));
      const 지금그분 = [...group.rows, ...group.history];
      if (지금그분.length !== 처음꼴.size || 지금그분.some((r) => 처음꼴.get(r.id) !== 행꼴(r))) {
        throw 오류('ROW_CHANGED', '말 검사를 기다리는 사이 이 분의 문의가 새로 들어왔거나 글, 분류, 상태가 바뀌었다. 다시 보고 올린다', { exitCode: 2 });
      }
      // 처음 읽은 때와 지금, 그 분의 문의(답할 문의와 다른 기록) 가운데 발송 기록이 달라진 것이 있으면 올리지 않는다(12-13 카본 C2)
      // 발송 기록은 그 주소의 모든 문의(기능 점검 행처럼 모델에 싣지 않는 문의도)로 본다(12-14 Fable 설계 검토 4-2)
      const 그분행 = new Set([...감시id(처음), ...감시id(group)]);
      if ([...그분행].some((id) => (새기록.get(id)?.at ?? null) !== (본기록.get(id)?.at ?? null))) {
        throw 오류('SENT_MEANWHILE', '말 검사를 기다리는 사이 이 분의 문의에 메일이 나갔다. 그 답까지 읽고 다시 올린다', { exitCode: 2 });
      }
      const r = await 카드올리기({ group, draft: 낼초안, 견적, review, dir, 원장, 액션, 액션옵션, now: 지금(), 손초안: true, 본기록 });
      const 뒤 = r.ok ? await 동기('문의 답장 초안올리기 뒤') : null;
      // 운영 자리에서는 승인함 반영까지 되어야 성공이다(이 PC에만 올라가고 승인함에 안 보이면 실패로 알린다, 12-12 GPT GA15).
      // 운영 밖(따로 둔 원장과 버스)은 이 PC 안에서 끝나는 것이 성공이고, 승인함에는 올라가지 않았다고 pcOnly로 알린다(12-13 GPT GC7)
      const 승인함됨 = 운영 && r.ok && 반영됨(뒤, r.token);
      const 보임됨 = 운영 ? 승인함됨 : r.ok;
      const 글 = !r.ok ? `올리지 못했어요: ${r.error}`
        : !운영 ? `이 PC의 따로 둔 승인 대기에만 올렸어요. 운영 승인함에는 올라가지 않아요(문의 ${group.rows.length}건).`
          : !승인함됨 ? '이 PC의 승인 대기에는 올렸지만 운영 승인함 반영에 실패했어요. 다음 예약 동기화가 다시 반영해요. 동기화 경고를 확인하세요.'
            : `올렸어요. 운영 승인함에서 문의 ${group.rows.length}건의 답장 초안을 볼 수 있어요.${r.superseded.length ? ' 앞선 대기 카드는 이 카드로 바꿨어요.' : ''}`;
      // 기계가 읽는 결과도 승인함 반영까지를 성공으로 본다. 이 PC에만 올라간 카드는 pcOnly로 따로 알린다(12-13 GPT GB15)
      보임({ ...r, ok: 보임됨, pcOnly: r.ok && !승인함됨, workspaceSync: 뒤 }, 글);
      return 보임됨 ? 0 : 1;
    } finally { 잠금풀기(); }
  }

  출력('쓰는 법: node tools/문의답장/cli.mjs 목록 | 동기화 [--실행] | 결정처리 [--실행] | 시험 <문의 id> [--실행] | 초안올리기 --문의 <id,id> --말 <코드> --제목 <제목> --본문파일 <경로> [--실행] | 풀기 <앞자리> [--실행]');
  return 2;
}

/** 직접 실행인지: 실경로로 풀고 Windows는 대소문자를 맞춰 견준다 */
export function 직접실행인가(argv1 = process.argv[1], 이파일 = fileURLToPath(import.meta.url), platform = process.platform) {
  if (!argv1) return false;
  const 풀기 = (p) => { let q = path.resolve(p); try { q = fs.realpathSync.native(q); } catch { /* 없는 경로는 그대로 */ } return platform === 'win32' ? q.toLowerCase() : q; };
  return 풀기(argv1) === 풀기(이파일);
}

if (직접실행인가()) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => {
    // 오류 글의 메일 주소, 전화번호, 비밀값은 가린다(파일 경로나 서버 응답에 섞여 들어올 수 있다, 12-12 GPT GA10)
    let 글 = String(e?.message || e);
    try { 글 = 가림(글); } catch { 글 = 글.replace(/[^\s@]+@[^\s@]+/g, '[가림]'); }
    console.error(`문의 답장 실패: ${글.slice(0, 400)}`);
    process.exitCode = e?.exitCode || 1;
  });
}
