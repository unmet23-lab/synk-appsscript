#!/usr/bin/env node
'use strict';
/**
 * 수요 스캔 원천 실행기(2026-12-01, 워크플로우 다이어트 3단계).
 *
 * Claude 앱 예약 synk-monday-trend-scan-2(매일 19:30)가 쓰던 스크립트 수집 몫을
 * Windows 「SYNK 수집」(18:30)에서 먼저 돌린다.
 *   1) tools/수요스캔/스캔.js 전부 --누적안씀 --기획인계
 *      운영 사본은 공용 날짜 폴더에 요약과 기획인계.json을 쓴다. 19:30 기획 회차가 인계 자료를 검증해
 *      자기 작업 사본의 네 브랜드 누적 파일에 반영하고 기획과 함께 올린다.
 *   2) tools/수요스캔/뜨는원본.js (오늘 뜨는원본.json이 이미 있으면 YouTube Data API 몫 보호를 위해 건너뜀)
 *   3) tools/수요스캔/릴스.js 읽기 전부
 *   4) tools/수요스캔/엑스.js 전부 --사이 72 (사흘 간격 이어쓰기 안전)
 *   5) (--카본안함 아니면) tools/수요스캔/카본조사.js 읽기 --밀린 · 보내기 --회차 20
 *
 *   node tools/수집/수요원천수집.js [--날짜 YYYY-MM-DD] [--카본안함] [--다시] [--마른]
 */
const path = require('node:path');
const { 서울날짜, 날짜꼴, 단계실행, 공용임시, 글 } = require('./원천공통.js');

function 인자(argv) {
  const o = { 날짜: '', 카본포함: true, 다시: false, 마른: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--날짜') o.날짜 = argv[++i] || '';
    else if (a === '--카본안함') o.카본포함 = false;
    else if (a === '--다시') o.다시 = true;
    else if (a === '--마른') o.마른 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (o.날짜 && !날짜꼴.test(o.날짜)) throw new Error(`--날짜 꼴이 아니다: ${o.날짜}`);
  o.날짜 = o.날짜 || 서울날짜();
  return o;
}

function 단계만들기(o, { 저장폴더 } = {}) {
  const 날폴더 = 저장폴더 || path.join(공용임시('수요스캔'), o.날짜);
  const 단계들 = [
    {
      이름: '유튜브·틱톡',
      파일: 'tools/수요스캔/스캔.js',
      인자: ['전부', '--누적안씀', '--기획인계', '--날짜', o.날짜],
      시간분: 25,
    },
    {
      이름: '뜨는원본',
      파일: 'tools/수요스캔/뜨는원본.js',
      인자: ['--날짜', o.날짜],
      건너뜀파일: path.join(날폴더, '뜨는원본.json'),
      시간분: 15,
    },
    {
      이름: '릴스',
      파일: 'tools/수요스캔/릴스.js',
      인자: ['읽기', '전부', '--날짜', o.날짜],
      시간분: 30,
    },
    {
      이름: '엑스',
      파일: 'tools/수요스캔/엑스.js',
      인자: ['전부', '--사이', '72', '--날짜', o.날짜],
      시간분: 15,
    },
  ];
  if (o.카본포함) {
    단계들.push(
      {
        이름: '카본읽기',
        파일: 'tools/수요스캔/카본조사.js',
        인자: ['읽기', '--밀린', '--날짜', o.날짜],
        허용코드: [4],
        시간분: 15,
      },
      {
        이름: '카본보내기',
        파일: 'tools/수요스캔/카본조사.js',
        인자: ['보내기', '--회차', '20', '--날짜', o.날짜],
        허용코드: [5],
        시간분: 15,
      },
    );
  }
  return 단계들;
}

async function main(argv, 옵션 = {}) {
  const o = 인자(argv);
  const 단계들 = 단계만들기(o, 옵션);
  const { 요약, 종료코드 } = await 단계실행(단계들, {
    마른: o.마른,
    다시: o.다시,
    실행기: 옵션.실행기,
    메타: { 종류: '수요원천', 날짜: o.날짜 },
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
