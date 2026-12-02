'use strict';
/**
 * 원천 수집 공통 실행기(2026-12-01, 워크플로우 다이어트 3단계).
 *
 * Claude 앱 예약(synk-beginner-collect · synk-monday-trend-scan-2 · synk-path-refresh)에서
 * 스크립트 수집 단계만 Windows 「SYNK 수집」(tools/수집/돌리기.js)으로 분리해 먼저 실행한다.
 * 판단 · 장부 정리 · 공개는 기존 회차가 그대로 맡는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { 공용작업본 } = require('../lib/공용작업본.js');

const 뿌리 = path.resolve(__dirname, '..', '..');
const 서울날짜 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const 날짜꼴 = /^\d{4}-\d{2}-\d{2}$/;
const 글 = (v, n = 200) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

// 도구가 시작할 때 현장주입.js가 stderr에 찍는 지식 카드 안내(머리줄과 「- [COL-WEB-01] …」 줄).
// 12-02 릴스 막힘의 메모가 이 카드 글로 덮여 진짜 까닭(인스타 로그아웃)이 기록에 남지 않았다.
const 카드줄 = /^(?:[[〔]현장 지식 카드[\]〕]|- \[[A-Z]+(?:-[A-Z0-9]+)*-\d+\] )/;
// 까닭이 아닌 잡음: 스택 줄, node 판 표시, 캐럿 표시, node 경고.
const 잡음줄 = /^(?:at |Node\.js v\d|\^+$|\(node:\d+\)|\(Use `node --trace)/;
const 원인줄 = /막힘|오류|실패|못 |거절|한도|로그인|로그아웃|없다|없음|error|denied|refused|timed? ?out|시간 넘김|❌|✗/i;

/**
 * 하위 도구 출력에서 기록에 남길 한 줄을 고른다.
 * 실패(탈)면 카드와 잡음을 뺀 줄 가운데 까닭다운 줄을 stderr · stdout에서 하나씩(한쪽뿐이면 끝의 둘) 고르고,
 * 없으면 마지막 줄을 쓴다. 성공이나 허용 코드면 카드를 뺀 마지막 줄이다.
 */
function 메모줄(out = '', err = '', { 탈 = false, 길이 = 160 } = {}) {
  const 줄들 = (s) => String(s || '').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !카드줄.test(x));
  const 에러 = 줄들(err).filter((x) => !잡음줄.test(x));
  const 출력 = 줄들(out).filter((x) => !잡음줄.test(x));
  if (탈) {
    // 끝줄 JSON 요약은 까닭 글이 아니다(카본 보내기 전부의 갈래 표 등) — 마지막 대안으로만 쓴다.
    const 원인 = (줄) => [...new Set(줄.filter((x) => 원인줄.test(x) && !/^\{.*\}$/.test(x)))];
    const e = 원인(에러), o = 원인(출력);
    const 고른 = e.length && o.length ? [e.at(-1), o.at(-1)] : (e.length ? e : o).slice(-2);
    if (고른.length) return 글(고른.join(' · '), 길이);
  }
  return 글(에러.at(-1) || 출력.at(-1) || '', 길이);
}

function 하위실행(스크립트상대경로, 인자들, { 시간분 = 25, cwd = 뿌리, env = process.env, 허용코드 = [] } = {}) {
  const 파일 = path.join(뿌리, 스크립트상대경로);
  const 제한ms = Math.max(60_000, Number(시간분) * 60_000);
  const 시작 = Date.now();
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [파일, ...인자들], { cwd, env, windowsHide: true });
    let out = '', err = '', 넘김 = false, 끝남 = false;
    c.stdout.on('data', (d) => { out = (out + d).slice(-120_000); });
    c.stderr.on('data', (d) => { err = (err + d).slice(-24_000); });
    const 타이머 = setTimeout(() => {
      넘김 = true;
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else c.kill('SIGKILL');
    }, 제한ms);
    const 끝 = (code) => {
      if (끝남) return;
      끝남 = true;
      clearTimeout(타이머);
      const 끝코드 = 넘김 ? 124 : (code ?? 1);
      const 탈 = 끝코드 !== 0 && !허용코드.includes(끝코드);
      const 줄 = 메모줄(out, err, { 탈 });
      resolve({
        code: 끝코드,
        넘김,
        초: Math.round((Date.now() - 시작) / 1000),
        메모: 넘김 ? 글(['시간 넘김', 줄].filter(Boolean).join(' · '), 160) : 줄,
      });
    };
    c.on('error', (e) => { err += `\n${e.message}`; 끝(127); });
    c.on('close', (code) => 끝(code));
  });
}

/**
 * 단계 목록을 차례대로 실행하고 돌리기.js 계약(끝줄 JSON · 종료 코드 0/1/3)으로 요약한다.
 *
 * 각 단계: { 이름, 파일, 인자, 허용코드?: number[], 건너뜀파일?: string, 시간분?: number }
 * - 허용코드에 포함된 code는 성공으로 본다(예: 카본조사 읽기의 4 = 아직 대기).
 * - code 3은 「막힘」(로그인/한도 등)으로 분류한다.
 */
async function 단계실행(단계들, { 마른 = false, 다시 = false, 실행기 = 하위실행, 메타 = {} } = {}) {
  const 결과들 = [];
  for (const s of 단계들) {
    if (!다시 && s.건너뜀파일 && fs.existsSync(s.건너뜀파일)) {
      결과들.push({ 이름: s.이름, 상태: '이미있음', code: 0, 초: 0, 메모: path.basename(s.건너뜀파일) });
      continue;
    }
    if (마른) {
      결과들.push({ 이름: s.이름, 상태: '미리보기', code: 0, 초: 0, 명령: `${s.파일} ${s.인자.join(' ')}`.trim() });
      continue;
    }
    const r = await 실행기(s.파일, s.인자, { 시간분: s.시간분, 허용코드: s.허용코드 || [] });
    const 허용 = new Set([0, ...(s.허용코드 || [])]);
    const 상태 = 허용.has(r.code)
      ? (r.code === 0 ? '됨' : `대기(${r.code})`)
      : r.code === 3 ? '막힘' : '실패';
    결과들.push({ 이름: s.이름, 상태, code: r.code, 초: r.초, ...(상태 !== '됨' && r.메모 ? { 메모: r.메모 } : {}) });
  }

  const 성공수 = 결과들.filter((x) => ['됨', '이미있음', '미리보기'].includes(x.상태) || x.상태.startsWith('대기(')).length;
  const 막힘들 = 결과들.filter((x) => x.상태 === '막힘');
  const 실패들 = 결과들.filter((x) => x.상태 === '실패');
  const 한줄 = 결과들.map((x) => `${x.이름} ${x.상태}`).join(' · ');

  let 결과 = '받음';
  let 종료코드 = 0;
  let 막힘;
  let 까닭;
  if (성공수 === 0 && 막힘들.length > 0 && 실패들.length === 0) {
    결과 = '못 부름';
    종료코드 = 3;
    막힘 = '한도';
    까닭 = 막힘들.map((x) => `${x.이름}: ${x.메모 || '막힘'}`).join('; ').slice(0, 200);
  } else if (성공수 === 0 && 실패들.length > 0) {
    결과 = '실패';
    종료코드 = 1;
    까닭 = 실패들.map((x) => `${x.이름}: ${x.메모 || `종료 ${x.code}`}`).join('; ').slice(0, 200);
  } else if (막힘들.length > 0 || 실패들.length > 0) {
    까닭 = [...막힘들, ...실패들].map((x) => `${x.이름} ${x.상태}`).join(', ').slice(0, 200);
  }

  const 요약 = {
    때: new Date().toISOString(),
    ...메타,
    결과,
    성공: 성공수,
    전체: 결과들.length,
    한줄,
    단계: 결과들,
    ...(막힘 ? { 막힘 } : {}),
    ...(까닭 ? { 까닭 } : {}),
  };
  return { 요약, 종료코드 };
}

function 공용임시(하위) {
  return path.join(공용작업본(뿌리), '.tmp', 하위);
}

module.exports = { 뿌리, 서울날짜, 날짜꼴, 글, 메모줄, 하위실행, 단계실행, 공용임시 };
