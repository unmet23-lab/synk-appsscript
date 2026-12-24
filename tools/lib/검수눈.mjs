// 검수자(다른 모델)를 사본에서 일하게 한다. 눈마다 따로 띄워 기록이 섞이지 않게 하고, 공식 구독만 쓴다.
//   node 검수눈.mjs gpt <사본> <지시문 파일>      부모(눈띄우기)가 부른다
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { 비밀빼기 } from './검수돌리기.mjs';

const require = createRequire(import.meta.url);
const 나 = fileURLToPath(import.meta.url);
const 분 = 60_000;
export const 눈 = {
  gpt: { 이름: 'GPT 6.3 아스트라', 글자: 'G' },
  fable: { 이름: 'Fable 5.2', 글자: 'F', 모델: 'claude-fable-5-2' },
  opus: { 이름: 'Opus 5.6', 글자: 'O', 모델: 'claude-opus-5-6' },
};

/** Codex 안에서 6.3 아스트라를 돌린다. 계정 고르기, 마지막 확인, 샌드박스 준비는 GPT 워커의 것을 그대로 쓴다. */
async function GPT돌리기(자리, 지시문) {
  const 워커 = require('../GPT워커.js');
  const { 선택, 점검목록 } = await 워커.계정고르기();
  if (!선택) throw new Error(`쓸 수 있는 GPT 계정이 없다: ${점검목록.map((a) => `${a.이름} ${a.까닭 || ''}`).join(', ')}`);
  const 확인 = await 워커.계정실행직전확인({ 선택 });
  if (!확인.통과) throw new Error(확인.까닭);
  if (process.platform === 'win32') 워커.윈도우샌드박스준비(선택.home, {});
  const r = await 워커.codexExec호출({ 작업폴더: 자리, 모델: 'gpt-6.3-astra', 수준: 'high', home: 선택.home, 프롬프트: 지시문, 제한ms: 45 * 분, 무응답ms: 12 * 분 });
  const 막힘 = 워커.샌드박스차단사유(r, 지시문);
  if (막힘) throw new Error(막힘);
  if (r.시간초과) throw new Error(`${r.초과종류} 시간을 넘겼다`);
  if (r.code !== 0) throw new Error(`codex 종료 ${r.code}`);
}

/** 띄울 명령. Claude 눈은 언제나 구독만 쓴다(API 크레딧 금지). */
export const 띄울인자 = (누가, 자리, 지시문파일) => 누가 === 'gpt' ? [나, 'gpt', 자리, 지시문파일]
  : [path.join(path.dirname(path.dirname(나)), '오푸스워커.js'), '--로컬', '--로컬사유', 'env-local', '--구독만', '--기억안함', '--model', 눈[누가].모델, '--작업폴더', 자리, '--지시문', 지시문파일];

/** 눈 하나를 띄우고 끝까지 기다린다 → { 됨, 까닭, 분 }. 결과는 사본의 재현/에 남는다. */
export function 눈띄우기(누가, { 자리, 지시문파일, 기록파일 }) {
  const 인자 = 띄울인자(누가, 자리, 지시문파일);
  const 시작 = Date.now();
  return new Promise((끝) => {
    const 기록 = fs.openSync(기록파일, 'a');
    const 자식 = spawn(process.execPath, 인자, { cwd: 자리, env: 비밀빼기(), stdio: ['ignore', 기록, 기록], windowsHide: true, detached: process.platform !== 'win32' });
    const 시계 = setTimeout(() => {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(자식.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else { try { process.kill(-자식.pid, 'SIGKILL'); } catch { /* 이미 끝났다 */ } }
    }, 50 * 분);
    const 마침 = (코드) => {
      clearTimeout(시계); fs.closeSync(기록);
      const 꼬리 = fs.readFileSync(기록파일, 'utf8').trim().split('\n').slice(-3).join(' ').slice(-300);
      끝({ 됨: 코드 === 0, 까닭: 코드 === 0 ? '' : 꼬리 || `종료 ${코드}`, 분: Math.round((Date.now() - 시작) / 6000) / 10 });
    };
    자식.on('error', (e) => { fs.appendFileSync(기록파일, e.message); 마침(-1); });
    자식.on('close', 마침);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === 나) {
  const [, , 누가, 자리, 지시문파일] = process.argv;
  if (누가 !== 'gpt') { console.error('쓰는 법: node 검수눈.mjs gpt <사본> <지시문 파일>'); process.exit(2); }
  GPT돌리기(fs.realpathSync.native(자리), fs.readFileSync(지시문파일, 'utf8')).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(3); });
}
