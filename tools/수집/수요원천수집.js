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
 *      오늘 기획인계.json이 이미 있고 19:30 회차가 실제로 쓸 수 있으면(예: 예비 노드 demand-scan을 받아 둔 것) 건너뛴다.
 *   2) tools/수요스캔/뜨는원본.js (오늘 뜨는원본.json이 이미 있으면 YouTube Data API 몫 보호를 위해 건너뜀)
 *   3) tools/수요스캔/릴스.js 읽기 전부
 *   4) (12-03 뺌) tools/수요스캔/엑스.js — 그록 CLI를 쓰던 X 몫. 유호님 「그록이 하고있는거 전부 없애자」
 *   5) (--카본안함 아니면) tools/수요스캔/카본조사.js 읽기 --밀린 · 보내기 --회차 20
 *
 *   node tools/수집/수요원천수집.js [--날짜 YYYY-MM-DD] [--카본안함] [--다시] [--마른]
 */
const fs = require('node:fs');
const path = require('node:path');
const { 서울날짜, 날짜꼴, 단계실행, 공용임시, 글 } = require('./원천공통.js');
const { 멈춤읽기 } = require('../수요스캔/릴스.js');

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

const 스캔인자 = (날짜) => ['전부', '--누적안씀', '--기획인계', '--날짜', 날짜];

/**
 * 날폴더의 기획인계.json을 19:30 판단 회차(스캔.js --인계만)가 실제로 받아들이나.
 * 파일이 있다는 것만으로 건너뛰면, 원자료가 덜 왔거나 누적 · 코드 판이 달라 19:30이 못 쓰는 날에 원천이 통째로 빈다.
 * 그래서 19:30과 같은 검사(판 · 기준 · 원자료 지문)를 그대로 부른다. 못 읽거나 하나라도 다르면 false(지금 모은다).
 */
function 인계쓸수있나(날폴더, 날짜) {
  try {
    if (!fs.existsSync(path.join(날폴더, '기획인계.json'))) return false;
    const 스캔 = require('../수요스캔/스캔.js');
    const 인계 = require('../수요스캔/기획인계.js');
    const o = 스캔.인자(스캔인자(날짜));
    const 설정들 = {}, 기준 = {};
    for (const b of o.브랜드) {
      const { 설정, 오류 } = 스캔.설정읽기(b);
      if (오류.length) return false;
      설정들[b] = 설정;
      기준[b] = 인계.지문(스캔.누적읽기(path.join(__dirname, '..', '수요스캔', '누적'), b).누적);
    }
    return 인계.인계읽기(날폴더, 날짜, 인계.판지문(o, 설정들), 기준) !== null;
  } catch { return false; }
}

function 단계만들기(o, { 저장폴더, 인계확인 = 인계쓸수있나 } = {}) {
  const 날폴더 = 저장폴더 || path.join(공용임시('수요스캔'), o.날짜);
  const 인계됨 = !o.다시 && 인계확인(날폴더, o.날짜);
  const 단계들 = [
    {
      이름: '유튜브·틱톡',
      파일: 'tools/수요스캔/스캔.js',
      인자: 스캔인자(o.날짜),
      ...(인계됨 ? { 건너뜀파일: path.join(날폴더, '기획인계.json') } : {}),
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
      ...(멈춤읽기() && { 허용코드: [3] }), // 유호님이 릴스를 멈추신 동안 쉬는 것은 탈이 아니다(초보원천수집.js와 같다)
    },
    // 엑스(tools/수요스캔/엑스.js, 그록 CLI)는 12-03 유호님 「그록이 하고있는거 전부 없애자」로 뺐다.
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

module.exports = { 인자, 단계만들기, 인계쓸수있나, main };
