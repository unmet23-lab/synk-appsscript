#!/usr/bin/env node
// 읽기 전용. PC의 반응 판정 한 번으로 기획과 총괄이 함께 볼 근거를 만든다.
import { createHash } from 'node:crypto';
import { 비교하기 } from './lib/성과비교.mjs';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import 반응 from './오리진반응판정.js';
import { DEPARTMENTS, readingIssues, reactionRows, safeCardId } from './오리진자율공급.mjs';
import { D14_MS, planD14Followup } from './오리진자율엔진.mjs';

export function 담당표(글 = fs.readFileSync(new URL('../docs/오리진/본질.md', import.meta.url), 'utf8')) {
  const 절 = 글.split(/^### 성과를 확인하는 기준\s*$/m)[1]?.split(/^#/m)[0] || '';
  const 표 = new Map(), 담당들 = new Set();
  for (const 줄 of 절.split(/\r?\n/).filter(v => /^\|\s*[A-Z]+\s*\|/.test(v))) {
    const [업무, 담당, 변화, 위험, 경로, 끝] = 줄.slice(1).split('|').map(v => v.trim());
    if (!DEPARTMENTS.includes(업무) || !담당 || !변화 || !위험 || !경로 || 끝 !== '' || 담당들.has(업무 + '/' + 담당)) throw Error('본질의 성과 표를 확인하세요');
    담당들.add(업무 + '/' + 담당);
    const 행 = { 업무, 담당, 변화, 위험 };
    for (const 쪽 of 경로.split(/\s+/)) {
      if (!/^\/(?:[a-z0-9-]+\/)+$/.test(쪽) || 표.has(쪽)) throw Error('성과 표의 경로가 잘못되거나 중복됩니다');
      표.set(쪽, 행);
    }
  }
  if (담당들.size !== 8 || new Set([...표.values()].map(x => x.업무)).size !== DEPARTMENTS.length) throw Error('성과 표에서 빠진 담당이 있습니다');
  return 표;
}

const 조치 = {
  D14_EXPAND: '다른 상황에서도 같은 결과가 나는지 한 건 재현',
  D14_FIX: '첫 성공을 막는 단계 하나를 고쳐 다시 비교',
  D14_DEPRECATE: '대안과 잃는 가치를 검토한 뒤 종료 여부 판단',
};

function 다음(x, 담당, 충돌, 후보, 점검, 지금ms) {
  if (!담당) return [1, '담당 확인', '본질의 담당과 측정 위치 대조'];
  if (충돌) return [1, '측정 겹침', '같은 화면의 대표 작업을 정하고 한 번만 측정'];
  if (!x.측정대상) return x.쪽 === '/solio/shortform/'
    ? [5, 'PC 전용', 'PC에서 내보내기 성공과 수정 시간을 별도 확인']
    : [1, '측정 미연결', '등록된 핵심 행동과 연결 확인'];
  if (점검.length) return [0, '집계 점검', 점검.join(', ')];
  if (후보) return [0, 후보.action === 'D14_DEPRECATE' ? '종료 검토' : x.판정, 조치[후보.action]];
  if (x.판정 === '유입연결필요') return [3, '유입 미연결', '들어올 링크와 도착 화면부터 확인'];
  if (x.판정 === '측정전') return [4, '행동 미측정', x.방문만?.방문 ? '방문 후 첫 행동이 기록되는지 시험' : '첫 유입과 행동 수신부터 확인'];
  if (x.판정 === '표본부족대기') return [6, '표본 부족', '유입을 살피고 7일 더 관찰'];
  const 시간대기 = ['수정', '폐기', '확장'].includes(x.판정) && Number.isSafeInteger(x.반영시각ms)
    && x.반영시각ms > 0 && x.반영시각ms <= 지금ms && 지금ms - x.반영시각ms < D14_MS;
  if (시간대기 || x.판정 === '관찰중') return [7, '관찰 중', '관찰 기간과 공개 후 14일을 모두 채운 뒤 재확인'];
  return [1, '근거 확인', '반영 시각과 경로, 확정된 측정일을 확인'];
}

export function 보고하기(r, 지금ms, 표 = 담당표()) {
  const 점검 = readingIssues(r, 지금ms);
  const reactions = reactionRows(r, 표, 지금ms);
  // 후보 계산만 한다. 원 작업 대조와 실행 권한 확인은 기존 판에서 따로 한다.
  const 후보들 = new Map(planD14Followup({ reactions, now: 지금ms }).map(x => [x.cardId, x]));
  const 묶음 = new Map();
  let 인계 = 0;
  for (const x of r.결과) {
    if (x.상태 !== '반영됨') continue;
    if (x.판정 === '인계됨') { 인계++; continue; }
    const k = x.쪽 || safeCardId(x.id);
    if (!묶음.has(k)) 묶음.set(k, []);
    묶음.get(k).push(x);
  }
  const 화면 = [];
  for (const 그룹 of 묶음.values()) {
    const x = 그룹[0], 책임 = 표.get(x.쪽), 충돌 = 그룹.length > 1;
    const 후보 = 후보들.get(safeCardId(x.id));
    const [순서, 상태, 할일] = 다음(x, 책임, 충돌, 후보, 점검, 지금ms);
    const 관측 = !충돌 && x.측정대상 && x.측정일수 > 0;
    const 방문만 = !충돌 && x.측정대상 ? x.방문만 : null;
    화면.push({ 순서, 담당: 책임?.담당 || '확인 필요', 쪽: 책임 ? x.쪽 : null,
      작업수: 그룹.length, 상태, 할일, 후속키: 후보?.key ?? null,
      기간: 관측 ? [x.시작일, x.창끝] : 방문만 ? [방문만.시작, 방문만.끝] : null,
      측정일: 관측 ? x.측정일수 : null, 방문일: 관측 ? x.측정일수 : 방문만?.일수 ?? null,
      방문: 관측 ? x.총방문 : 방문만?.방문 ?? null, 행동: 관측 ? x.총핵심행동 : null,
      유입활성일: 관측 ? x.켜진날수 ?? null : null });
  }
  화면.sort((a, b) => a.순서 - b.순서 || (b.방문 ?? -1) - (a.방문 ?? -1) || String(a.쪽).localeCompare(String(b.쪽)));
  const 실적 = [...new Set(표.values())].map(({ 담당, 변화, 위험 }) => ({ 담당, 변화, 위험, 장기성과: '미확인' }));
  const 기준판 = createHash('sha256').update(JSON.stringify([...표])).digest('hex').slice(0, 12);
  const 첫째 = 화면[0];
  return { 날: r.날, 기준판, 방문수신: r.방문수신, 행동수신: r.행동수신, 점검, 인계, 화면, 후속수: 화면.filter(x => x.후속키).length,
    검수: r.검수, 실적, 우선: 점검[0] || (첫째 ? [첫째.담당, 첫째.쪽, 첫째.할일].filter(Boolean).join(' ') : '반영한 화면의 측정 경로 확인') };
}

export function 글로(v) {
  const 검 = v.검수, a = 검.전체;
  const 줄 = [v.날 + ' SYNK 성과 보고', '먼저 할 일  ' + v.우선,
    '수신 점검  ' + (v.점검.join(', ') || '정상') + '   관찰 대상 ' + v.화면.length + '곳   인계 ' + v.인계 + '건   후속 제안 ' + v.후속수 + '건',
    검.시작 + '부터 ' + 검.끝 + '까지 검수 ' + a.검수 + '회 중 첫 통과 ' + a.첫통과 + '회, 수정 뒤 통과 ' + a.수정통과 + '회(수정 ' + a.수정횟수 + '회), 미통과 ' + a.미통과 + '회, 집계 제외 ' + a.제외 + '회'];
  for (const x of v.화면) {
    const 기간 = x.기간 ? '  ' + x.기간.join('~') + ' 중 ' + x.방문일 + '일' : '';
    const 수치 = x.방문 === null ? '' : '  방문 ' + x.방문 + '회, 행동 ' + (x.행동 === null ? '미측정' : x.행동 + '건');
    줄.push([x.담당, x.쪽 || '경로 확인', x.상태 + 기간 + 수치, x.할일].join('  '));
  }
  줄.push('방문과 행동은 횟수입니다. 실제 재사용, 시간 절감과 매출은 별도 확인이 필요합니다.');
  return 줄.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 2 && args[0] === '--비교' && !args[1].startsWith('--')) {
    // 시험은 운영 판과 장부에 접근하지 않는 별도 읽기 경로다.
    try {
      const 입력 = JSON.parse(fs.readFileSync(args[1], 'utf8').replace(/^\uFEFF/, ''));
      console.log(JSON.stringify({ 별도비교: 비교하기(입력) }, null, 2));
    } catch { console.error('비교용 집계 파일과 숫자를 확인하세요.'); process.exitCode = 2; }
  } else if (args.length && !(args.length === 1 && args[0] === '--json')) {
    console.error('사용법  node tools/오리진성과보고.mjs [--json | --비교 집계.json]'); process.exitCode = 2;
  } else {
    const 현재ms = Date.now();
    const 값 = 보고하기(반응.판정하기({ 장부미갱신: true, 성과: true, 현재ms }), 현재ms);
    console.log(process.argv.includes('--json') ? JSON.stringify(값, null, 2) : 글로(값));
  }
}
