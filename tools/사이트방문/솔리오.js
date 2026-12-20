'use strict';

// 방문 시트에서 두 쪽의 합계만 다시 읽는다. 기존 요약은 측정 범위와 첫 수신일을 확인할 때만 쓴다.
const fs = require('node:fs');
const path = require('node:path');
const 구글 = require('./구글.js');
const 설정 = require('./설정.json');
const 목록 = require('./핵심행동목록.json');
const { 기록 } = require('./값.js');
const { 마감판독, 화면별행동, 한국날, 하루 } = require('./방문셈.js');
const { 요약읽기, 요약자리 } = require('./요약.js');
const { 범위읽기, 행동수집범위, 앞행동수집범위 } = require('./측정범위.js');
const { 심기 } = require('../lib/브랜드폰트.js');

const 페이지 = new Map([['/shift/solio/', '솔리오 한국어'], ['/en/shift/', 'SHIFT 영어']]);
// synk-policy 9dc3eca8에서 현재 두 페이지와 visit-count.js, 측정 허용 목록이 함께 공개됐다.
const 방문시작 = Date.parse('2026-12-08T19:57:05Z');
const 폴더 = () => path.join(path.dirname(요약자리()), 'solio');
class 안내 extends Error {}

function 게시반응(줄들, days, keys, firstDay) {
  const registered = new Set(keys.filter(k => /^m-[a-z0-9-]{3,34}$/.test(k)));
  const rows = new Map();
  for (const {date, first, limited, counts} of days.slice(1)) {
    if (first || limited || !counts || date <= '2026-12-16') continue;
    for (const key of registered) rows.set(key + '/' + date, {
      게시키: key, 날짜: date, 방문: 0, 체험: firstDay && date >= firstDay ? 0 : null
    });
  }
  for (const r of 줄들) {
    if (r.쪽 !== '/shift/solio/' || !registered.has(r.꼬리표)) continue;
    const row = rows.get(r.꼬리표 + '/' + 한국날(r.시각));
    if (!row) continue;
    if (r.기록 === 기록.들어옴) row.방문++;
    if (row.체험 !== null && r.기록 === 기록.누름 && r.누른것 === '체험 열기') row.체험++;
  }
  return [...rows.values()].map(r => ({...r, 방문:String(r.방문), 체험:r.체험 === null ? '' : String(r.체험)}));
}

function 일별자료(값들, 범위, 지금, 이전 = null, campaign) {
  const 시각 = 지금.toISOString();
  const 경로들 = [...페이지.keys()];
  if (!경로들.every(p => 범위.measured.includes(p))) throw new 안내('솔리오의 공개 측정 범위를 확인할 수 없습니다.');
  const 앞 = 앞행동수집범위(이전, () => [], 지금);
  // 구판이 두 경로의 방문은 세면서 새 행동 이름만 몰랐던 기간을 '측정 제외'로 잘못 해석하지 않는다.
  const 계속 = 경로들.filter(p => 이전?.범위?.measured?.includes(p) && !앞?.retired.includes(p));
  const 경계 = 행동수집범위(범위, 시각, 앞 && { ...앞, measured: [...new Set([...앞.measured, ...계속])] });
  const 하한 = new Map(Object.entries(경계.하한).map(([p, t]) => [p, Date.parse(t)]));
  const 판독 = 마감판독(값들, 설정.방문기록, 경로들, +지금, [], 하한);
  // 기존 방문 횟수는 승인된 visit-v1 시각을 그대로 쓴다. 행동 집계가 시작된 시각으로 자르지 않는다.
  const 방문 = new Map();
  for (const 줄 of 판독.줄들) {
    if (줄.기록 !== 기록.들어옴 || 줄.시각 < 방문시작) continue;
    const 키 = 줄.쪽 + 한국날(줄.시각);
    방문.set(키, (방문.get(키) || 0) + 1);
  }
  const 첫수신 = Object.fromEntries(경로들.filter(p => 경계.하한[p] === 앞?.하한[p]).map(p => [p, 앞?.첫수신?.[p]]));
  const 화면들 = 화면별행동(판독, { measured: 경로들, retiredMeasured: [] }, [], 지금, 하한, 첫수신);
  const pages = 경로들.map(쪽 => {
    const 화면 = 화면들.find(x => x.쪽 === 쪽);
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = 한국날(+지금 - 하루 * i);
      const 행 = 화면.날마다.find(x => x.날 === date);
      const counts = 행?.행동별 ? Object.fromEntries(목록[쪽].map(k => [k.slice('solio_'.length), 행.행동별[k]])) : null;
      // 공방 예제 공개 전날까지는 미측정 상태로 남겨 실제 0과 구분한다.
      if (counts && date < "2026-12-15") {
        for (const key of Object.keys(counts)) if (key.startsWith("cake_")) counts[key] = null;
      }
      // 가상 주문 마감은 16일부터 한국어 화면에만 있다. 공개 당일은 일부 시간만 측정했다.
      if (counts && Object.hasOwn(counts, 'cake_finish') && date < '2026-12-16') counts.cake_finish = null;
      return { date, first: date === 화면.첫집계날, limited: Boolean(행?.한도초과), counts,
        visits: date < 한국날(방문시작) ? null : (방문.get(쪽 + date) || 0) };
    });
    return { label: 페이지.get(쪽), days };
  });
  const result = { asOf: new Date(+지금 + 540 * 60000).toISOString().slice(0, 16).replace('T', ' '), pages };
  if (campaign) result.게시반응 = 게시반응(판독.줄들, pages[0].days, campaign.keys, campaign.firstDay);
  return result;
}

async function 새로읽기({ 지금 = new Date(), 이전 = 요약읽기(), 읽기 = 시트조회, fetch기 = fetch, campaign } = {}) {
  const 범위 = await 범위읽기({ 설정, 앞요약: 이전, fetch기, 지금 });
  if (범위.상태 !== '공개본 확인' || ![...페이지.keys()].every(p => 범위.measured.includes(p))) {
    throw new 안내('현재 사이트의 방문 통계 적용 목록을 확인할 수 없습니다.');
  }
  return 일별자료(await 읽기(), 범위, 지금, 이전, campaign);
}

async function 시트조회() {
  const 열쇠 = 구글.열쇠읽기();
  if (!열쇠) throw new 안내('방문 통계를 읽을 수 있는 운영 PC에서 열어 주세요.');
  const 토큰 = await 구글.접근토큰(열쇠, { 범위들: [구글.범위[0]] });
  const { 시트, 탭 } = 설정.방문기록;
  return 구글.시트읽기({ 시트, 탭, 토큰 });
}

function 보고서(자료) {
  const 원고 = fs.readFileSync(path.join(__dirname, '솔리오보고서.html.tmpl'), 'utf8');
  if (원고.split('__SOLIO_DATA__').length !== 2) throw new 안내('보고서의 숫자를 넣을 곳을 확인하세요.');
  const 숫자 = JSON.stringify(자료).replaceAll('<', '\\u003c');
  return 심기(원고.replace('__SOLIO_DATA__', () => 숫자)).html;
}

function 저장(자료, 위치 = 폴더()) {
  const 파일 = path.join(위치, '솔리오 방문 통계.html');
  const html = 보고서(자료);
  fs.mkdirSync(위치, { recursive: true });
  const 임시 = 파일 + '.' + process.pid + '.tmp';
  fs.writeFileSync(임시, html, { mode: 0o600 });
  fs.renameSync(임시, 파일);
  return 파일;
}

// 보고서는 마지막 조회 시각의 스냅숏이다. 새로 열 때는 같은 읽기 전용 경로로 다시 집계한다.
function 바로가기(위치 = 폴더()) {
  if (process.platform !== 'win32') return;
  const 경로 = path.join(위치, '최신 통계 열기.cmd');
  const cmd = [
    '@echo off', 'chcp 65001 >nul', 'setlocal DisableDelayedExpansion',
    '"' + process.execPath.replaceAll('%', '%%') + '" "' + __filename.replaceAll('%', '%%') + '"',
    'if errorlevel 1 (', '  pause', '  exit /b 1', ')',
    'start "" "%~dp0솔리오 방문 통계.html"', ''
  ].join('\r\n');
  fs.writeFileSync(경로, cmd, 'utf8');
  return 경로;
}

if (require.main === module) {
  새로읽기().then(자료 => {
    const 파일 = 저장(자료);
    if (process.argv.includes('--바로가기')) 바로가기();
    console.log(자료.asOf + ' (한국 시간)');
    for (const { label, days } of 자료.pages) {
      const { visits, counts, limited } = days[0];
      const 수 = counts ? '방문 ' + counts.view + ', 무료 다운로드 ' + counts.download + ', 업무 상담 ' + counts.consult + ' (브라우저 기준)' : '일별 집계 첫 수신 대기';
      console.log(label + ' ' + 수 + ', 방문 기록 ' + visits + '회' + (limited ? ' (일부 제외)' : ''));
    }
    console.log(파일);
  }).catch(오류 => {
    console.error(오류 instanceof 안내 ? 오류.message : '방문 기록 조회 또는 보고서 저장에 실패했습니다.');
    process.exitCode = 1;
  });
}

module.exports = { 일별자료, 새로읽기, 보고서, 저장, 폴더, 바로가기, 게시반응 };
