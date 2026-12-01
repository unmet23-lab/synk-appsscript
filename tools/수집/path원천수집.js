#!/usr/bin/env node
'use strict';
/**
 * PATH 공식 자료 원천 수집기(2026-12-01, 워크플로우 다이어트 3단계).
 *
 * Claude 앱 예약 synk-path-refresh(04:30 · 16:30)의 스크립트 수집 단계를
 * Windows 「SYNK 수집」(03:30 · 15:30)에서 미리 실행한다.
 *   1) tools/path자료/원문대조.mjs 받기 --json
 *   2) tools/path자료/카본조사.js 읽기 --밀린
 *   3) tools/path자료/GPT조사.js --갈래 전부 --회차 <05|17> (Codex 구독, 이미 있으면 건너뜀)
 *   4) (--카본보내기 선택 시만) tools/path자료/카본조사.js 보내기 --갈래 전부 --회차 <05|17> --사이 30
 *      (기본에서는 꺼 둠 — 90~120분 걸려 SYNK 수집 잠금과 04:30/16:30 회차 겹침을 막는다)
 *
 *   node tools/수집/path원천수집.js --회차 <05|17> [--카본보내기] [--날짜 YYYY-MM-DD] [--마른]
 */
const { 서울날짜, 날짜꼴, 단계실행, 글 } = require('./원천공통.js');

function 인자(argv) {
  const o = { 회차: '', 카본보내기: false, 날짜: '', 다시: false, 마른: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--회차') o.회차 = argv[++i] || '';
    else if (a === '--카본보내기') o.카본보내기 = true;
    else if (a === '--날짜') o.날짜 = argv[++i] || '';
    else if (a === '--다시') o.다시 = true;
    else if (a === '--마른') o.마른 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!['05', '17'].includes(o.회차)) throw new Error('--회차는 05 또는 17이어야 한다');
  if (o.날짜 && !날짜꼴.test(o.날짜)) throw new Error(`--날짜 꼴이 아니다: ${o.날짜}`);
  o.날짜 = o.날짜 || 서울날짜();
  return o;
}

function 단계만들기(o) {
  const 단계들 = [
    {
      이름: '원문대조',
      파일: 'tools/path자료/원문대조.mjs',
      인자: ['받기', '--json'],
      시간분: 20,
    },
    {
      이름: '카본읽기',
      파일: 'tools/path자료/카본조사.js',
      인자: ['읽기', '--밀린', '--날짜', o.날짜],
      허용코드: [4],
      시간분: 15,
    },
    {
      이름: 'GPT조사',
      파일: 'tools/path자료/GPT조사.js',
      인자: ['--갈래', '전부', '--회차', o.회차, '--날짜', o.날짜],
      시간분: 35,
    },
  ];
  if (o.카본보내기) {
    단계들.push({
      이름: '카본보내기',
      파일: 'tools/path자료/카본조사.js',
      인자: ['보내기', '--갈래', '전부', '--회차', o.회차, '--사이', '30', '--날짜', o.날짜],
      허용코드: [5],
      시간분: 130,
    });
  }
  return 단계들;
}

async function main(argv, 옵션 = {}) {
  const o = 인자(argv);
  const 단계들 = 단계만들기(o);
  const { 요약, 종료코드 } = await 단계실행(단계들, {
    마른: o.마른,
    다시: o.다시,
    실행기: 옵션.실행기,
    메타: { 종류: 'path원천', 날짜: o.날짜, 회차: o.회차 },
  });
  console.log(JSON.stringify(요약));
  return 종료코드;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (c) => { process.exitCode = c; },
    (e) => { console.error(e.stack || e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: 글(e.message, 200) })); process.exitCode = 2; },
  );
}

module.exports = { 인자, 단계만들기, main };
