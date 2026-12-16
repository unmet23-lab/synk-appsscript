'use strict';
/* 관련시험 몰이 — tools/관련시험.js 돌리기가 띄우고, 고른 시험 파일마다 `node --test`를 따로 돌린다 (2026-11-26).
 *
 * 왜 파일마다인가: 한 실행기로 여러 파일을 나란히 돌리면 TAP은 파일 이름순으로만 나온다. 그래서 15분 한도에 끊기면 이미 깨진 뒤 파일의
 *   실패가 TAP에 없어 「시간만 넘김」으로 올라갔다. 파일마다 따로 돌리면 끝난 파일의 TAP과 종료 코드가 곧 Node의 판정이다.
 *   Node의 실패 셈을 흉내 내지 않는다(GPT 검수 두 회차 P1이 모두 그 흉내에서 나왔다 — Fable 5.2 설계 재검토).
 * 쓰는 법: node tools/lib/관련시험몰이.cjs <일 파일>. 일 파일(JSON)은 { 시험: [...], 동시, 한도ms, 폴더, 고정: [...] }다.
 *   cwd와 환경은 띄운 쪽 것을 그대로 물려준다. 시험 목록을 파일로 받으니 Windows 명령 길이 한도에 걸리지 않는다.
 * 장부: <폴더>/장부.jsonl. 줄마다 appendFileSync로 써서, 몰이가 강제로 끝나도 앞 줄은 남는다.
 *   첫 줄 {"몰이판":1,"수":N} · 띄우기 직전 {"번호":i,"시작":true} · 스스로 끝나면 {"번호":i,"종료":status,"신호":signal} ·
 *   띄우지 못하면 {"번호":i,"오류":code} · 한도에 닿으면 {"끊김":true} · 마지막 {"끝":true}.
 * 무늬(12-15): 일 파일의 무늬 { <번호>: [이름 무늬…] }가 있으면 그 파일은 그 이름의 시험만 돈다 — 일꾼 서버가 나머지를 이미 본 파일이다
 *   (관련시험.js 이PC몫). 이름으로 돌아 깨지거나(앞 시험이 남긴 상태에 기대는 시험) 그 이름이 안 나오면(시험 글이 서버가 본 커밋과 다르다)
 *   파일 전체를 다시 돌고 그 결과만 적는다. 이름만으로 끝난 줄에는 "이름만":true가 붙는다.
 * 한도: 끊김을 먼저 적고 도는 실행기를 SIGKILL한다. 그 뒤에 오는 끝은 적지 않는다(Windows 강제 종료의 종료 코드 1을 깨짐으로 읽지 않게).
 *   실행기가 죽으면 그 실행기가 띄운 시험 파일 프로세스도 Windows에서는 함께 끝난다(지금과 같은 범위).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Windows 로컬만 제한한다. 일꾼의 동시 수와 명시적으로 더 작은 묶음은 보존한다.
function 로컬상한(env = process.env, platform = process.platform) {
  if (platform !== 'win32') return Infinity;
  const n = Number(env.SYNK_LOCAL_TEST_CONCURRENCY);
  return Number.isSafeInteger(n) && n >= 1 && n <= 64 ? n : 4;
}
function 로컬인자(env = process.env, platform = process.platform) {
  const n = 로컬상한(env, platform);
  return Number.isFinite(n) ? ['--test-concurrency=' + n] : [];
}

const 탭자리 = (일, 번호) => path.join(일.폴더, `${번호}.tap`);
/** 번호째 시험 파일을 돌리는 실행기 인자 — TAP은 <폴더>/<번호>.tap에 쓴다. 무늬를 주면 그 이름의 시험만 돈다. */
function 자식명령(일, 번호, 무늬 = []) {
  return [...일.고정, ...무늬.map((x) => `--test-name-pattern=${x}`), `--test-reporter-destination=${탭자리(일, 번호)}`, 일.시험[번호]];
}
/** 이름으로 고른 시험이 모두 TAP에 나왔나 — 맞는 시험이 없어도 종료 0에 「통과 1건」이 나온다. */
function 이름다나옴(일, 번호, 무늬) {
  try { return !require('./서버못본시험.cjs').못나온무늬(무늬, fs.readFileSync(탭자리(일, 번호), 'utf8')).length; } catch { return false; }
}

/** 일을 끝까지(또는 한도까지) 몬다. 장부를 다 쓰면 풀린다. */
function 몰기(일, { 띄우기 = spawn, 끝기다림ms = 3000, platform = process.platform } = {}) {
  const 장부 = path.join(일.폴더, '장부.jsonl');
  const 적기 = (값) => fs.appendFileSync(장부, `${JSON.stringify(값)}\n`);
  const 수 = 일.시험.length, 동시 = Math.min(로컬상한(process.env, platform), Math.max(1, Math.floor(일.동시) || 1));
  // Windows의 저장·프로세스 기동·사본 전환 시간 측정은 같은 묶음의 다른 시험과 디스크를 다투지 않게 한다.
  // 순서만 바꾼다. TAP 경로와 장부, 한도와 종료 판정은 원래 번호를 그대로 쓴다.
  const 선행 = [], 일반 = [];
  const 단독 = platform === 'win32' && 동시 > 1 ? new Set([
    'tests/cortex-wave3c-wal-and-memory.test.mjs',
    'tests/cortex-wave8b-warmpool.test.mjs',
  ].map(file => path.win32.resolve(file).toLowerCase())) : null;
  for (let i = 0; i < 수; i++) {
    if (단독?.has(path.win32.resolve(일.시험[i]).toLowerCase())) 선행.push(i);
    else 일반.push(i);
  }
  // 크기순(일꾼 서버의 일.json): 큰 시험 파일부터 띄운다. 오래 걸리는 파일이 이름 차례로 맨 뒤에 몰리면 판 전체가 그만큼 늘어진다 —
  // 실제 push 83건을 서버 시간으로 채워 보면 열에 아홉째 판이 469초에서 358초가 된다(12-15). 이 PC는 이PC몫이 정한 차례(꼭 볼 것부터)를 지킨다.
  if (일.크기순) {
    const 크기 = new Map(일반.map((i) => { try { return [i, fs.statSync(일.시험[i]).size]; } catch { return [i, 0]; } }));
    일반.sort((a, b) => 크기.get(b) - 크기.get(a) || a - b);
  }
  const 순서 = 선행.concat(일반);
  const 도는 = new Map();
  let 다음 = 0, 끊김 = false, 마침 = false, 한도시계 = null, 끝시계 = null;
  적기({ 몰이판: 1, 수 });
  return new Promise((풀기) => {
    const 마치기 = () => {
      if (마침) return;
      마침 = true;
      clearTimeout(한도시계); clearTimeout(끝시계);
      적기({ 끝: true });
      풀기();
    };
    const 끝보기 = () => { if (!도는.size && (끊김 || 다음 >= 수)) 마치기(); };
    const 돌기 = (번호, 무늬) => {
      let 자식;
      try { 자식 = 띄우기(process.execPath, 자식명령(일, 번호, 무늬), { stdio: 'ignore', windowsHide: true }); }
      catch (e) { 적기({ 번호, 오류: e.code || e.message }); return; }
      도는.set(번호, 자식);
      let 닫힘 = false;
      const 닫기 = (줄) => {
        if (닫힘) return;
        닫힘 = true;
        도는.delete(번호);
        if (무늬 && !끊김) {
          if (줄.종료 === 0 && !줄.신호 && 이름다나옴(일, 번호, 무늬)) 적기({ 번호, ...줄, 이름만: true });
          else {
            // 판정은 파일 전체를 돈 결과다. 이름만 돈 TAP을 먼저 지운다 — 다시 돌기가 끊기거나 못 뜨면 그 TAP이 파일 전체의 결과로 읽힌다(카본 A4)
            try { fs.rmSync(탭자리(일, 번호), { force: true }); } catch { /* 다시 돌기가 같은 자리를 새로 쓴다 */ }
            돌기(번호);
          }
        } else if (!끊김) 적기({ 번호, ...줄 });
        채우기();
        끝보기();
      };
      자식.on('error', (e) => 닫기({ 오류: e.code || e.message }));
      자식.on('close', (status, signal) => 닫기({ 종료: status, 신호: signal }));
    };
    const 채우기 = () => {
      while (!끊김 && 도는.size < 동시 && 다음 < 수) {
        if (도는.size && 다음 <= 선행.length) return; // 마지막 선행 시험이 닫혀야 일반 시험을 채운다.
        const 번호 = 순서[다음++];
        적기({ 번호, 시작: true });
        돌기(번호, 일.무늬?.[번호]);
      }
    };
    if (일.한도ms > 0) 한도시계 = setTimeout(() => {
      끊김 = true;
      적기({ 끊김: true });
      for (const 자식 of 도는.values()) { try { 자식.kill('SIGKILL'); } catch { /* 이미 끝났다 */ } }
      끝시계 = setTimeout(마치기, 끝기다림ms); // 실행기가 다 닫히거나 기다림이 지나면 끝낸다
      끝보기();
    }, 일.한도ms);
    채우기();
    끝보기();
  });
}

if (require.main === module) {
  const 일 = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  몰기(일).then(() => process.exit(0), (e) => { console.error(e && e.stack || e); process.exit(2); });
}

module.exports = { 자식명령, 몰기, 로컬상한, 로컬인자 };
