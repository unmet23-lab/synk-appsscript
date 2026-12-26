#!/usr/bin/env node
'use strict';
/**
 * 초보 수집 원천 실행기(2026-12-01, 워크플로우 다이어트 3단계).
 *
 * Claude 앱 예약 synk-beginner-collect(08:00 · 14:00)가 쓰던 스크립트 수집 단계를
 * Windows 「SYNK 수집」(07:30 · 13:30)에서 미리 실행한다.
 *   1) (--도구포함 시, 08시 회차) tools/수요스캔/도구인기.js
 *   2) tools/수요스캔/릴스.js 읽기 synkbrief yuhobuilds
 *   3) tools/수요스캔/카본조사.js 읽기 --밀린 (끝 코드 4=아직은 정상 대기)
 *   4) tools/수요스캔/카본조사.js 보내기 --회차 <08|14> (같은 회차 이미 보냈으면 건너뜀)
 *
 *   node tools/수집/초보원천수집.js --회차 <08|14> [--도구포함] [--카본안함] [--날짜 YYYY-MM-DD] [--다시] [--마른]
 *   --카본안함은 3)과 4)를 뺀다. 12-26부터 예약이 이렇게 돈다: 소재는 수집 서버의 그록(06:30 · 17:00)이 함께 찾는다.
 */
const path = require('node:path');
const { 서울날짜, 날짜꼴, 단계실행, 공용임시, 글 } = require('./원천공통.js');
const { 멈춤읽기 } = require('../수요스캔/릴스.js');

function 인자(argv) {
  const o = { 회차: '', 도구포함: false, 카본포함: true, 날짜: '', 다시: false, 마른: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--회차') o.회차 = argv[++i] || '';
    else if (a === '--도구포함') o.도구포함 = true;
    else if (a === '--카본안함') o.카본포함 = false;
    else if (a === '--날짜') o.날짜 = argv[++i] || '';
    else if (a === '--다시') o.다시 = true;
    else if (a === '--마른') o.마른 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!['08', '14'].includes(o.회차)) throw new Error('--회차는 08 또는 14여야 한다');
  if (o.날짜 && !날짜꼴.test(o.날짜)) throw new Error(`--날짜 꼴이 아니다: ${o.날짜}`);
  o.날짜 = o.날짜 || 서울날짜();
  return o;
}

function 단계만들기(o, { 저장폴더 } = {}) {
  const 날폴더 = 저장폴더 || path.join(공용임시('수요스캔'), o.날짜);
  const 단계들 = [];
  if (o.도구포함) {
    단계들.push({
      이름: '도구인기',
      파일: 'tools/수요스캔/도구인기.js',
      인자: ['--날짜', o.날짜],
      건너뜀파일: path.join(날폴더, '도구인기.json'),
      시간분: 15,
    });
  }
  단계들.push(
    {
      이름: '릴스',
      파일: 'tools/수요스캔/릴스.js',
      인자: ['읽기', 'synkbrief', 'yuhobuilds', '--날짜', o.날짜],
      시간분: 25,
      ...(멈춤읽기() && { 허용코드: [3] }), // 유호님이 릴스를 멈추신 동안 쉬는 것은 탈이 아니다(그때 릴스.js는 3으로 끝난다)
    },
  );
  if (!o.카본포함) return 단계들;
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
      인자: ['보내기', '--회차', o.회차, '--날짜', o.날짜],
      허용코드: [5],
      시간분: 15,
    },
  );
  return 단계들;
}

async function main(argv, 옵션 = {}) {
  const o = 인자(argv);
  const 단계들 = 단계만들기(o, 옵션);
  const { 요약, 종료코드 } = await 단계실행(단계들, {
    마른: o.마른,
    다시: o.다시,
    실행기: 옵션.실행기,
    메타: { 종류: '초보원천', 날짜: o.날짜, 회차: o.회차 },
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
