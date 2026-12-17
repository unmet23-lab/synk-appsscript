import fs from 'node:fs';
import 판 from '../오리진판.js';
import { 다른담당 } from './세션별추천.mjs';
import { 작업제안, 검수분석 } from './개선기획.mjs';
import { 업무효과 } from './업무효과.mjs';
import { 운영반복 } from './성과후속.mjs';
import { 변화글 } from './개선추적.mjs';
import { 사례모음 } from './부서사례.mjs';
import 성과 from './오리진성과.cjs';
import { 기획목표, 질문만들기 } from './오리진판단.mjs';
import { 일일판단 } from './오리진판단기록.mjs';

// 기존 아침 점검의 읽기 전용 집계를 재사용한다. 인증 설정 누락은 미응답 0건과 다르다.
async function 운영조회() {
  const token = process.env.SYNK_CS_OVERDUE_TOKEN?.trim();
  if (process.env.NODE_TEST_CONTEXT || !token || typeof globalThis.fetch !== 'function') return null;
  const { default: 점검 } = await import('../아침점검.js');
  // 환경에 지정된 임의 주소로 보내지 않는다. 기존 아침 점검의 5초 한도와 집계 형식을 쓴다.
  return 점검.cs미응답점검({ token, url: 'https://workspace.synk.im/api/cs-triage/overdue',
    fetchImpl: (url, opts) => fetch(url, { ...opts, redirect: 'error' }) });
}
export async function 문의대조(조회 = 운영조회, 장부읽기 = () =>
  fs.readFileSync(new URL('../../docs/오리진/작업장부.md', import.meta.url), 'utf8')) {
  let 이전 = null;
  try {
    const 문단 = 장부읽기().split(/^## 유호님께\s*$/m)[1]?.split(/^## /m)[0];
    const m = 문단?.match(/(?:24시간 넘게 답하지 못한 고객 문의가 |24시간 미응답 고객 문의 )(\d+|하나|둘|셋|넷|다섯)(?:건|[ .])/);
    if (m) 이전 = ({ 하나: 1, 둘: 2, 셋: 3, 넷: 4, 다섯: 5 })[m[1]] ?? Number(m[1]);
  } catch { /* 장부의 과거 숫자가 없어도 실시간 확인은 한다. */ }
  const 미확인 = { 상태: '조회 미확인', 건수: null, 이전 };
  try {
    const 결과 = await 조회();
    if (!결과 || 결과.failed || !Number.isSafeInteger(결과.count) || 결과.count < 0
      || 결과.unreadableCount || !Array.isArray(결과.items) || 결과.count !== 결과.items.length) return 미확인;
    const 건수 = 결과.count;
    return { 상태: 이전 !== null && 이전 !== 건수 ? '장부와 다름' : '확인', 건수, 이전,
      조치: 건수 ? '문의함 확인' : '현재 경고 해제', 조회시각: new Date().toISOString() };
  } catch { return 미확인; }
}

export function 판단글(판단) {
  const 남은 = 판단.문항수 - 판단.목록.length;
  if (판단.상태 === '일부 변경') return 'Gemini Decision 2의 현재 문항 ' + 판단.문항수 +
    '건 중 ' + 남은 + '건은 오늘 판단과 일치하는 자료가 없어 기존 기준으로 확인합니다. 일치한 문항의 제안만 상세 내역에 표시합니다.';
  if (!판단.목록.length) return 판단.문항수 ? 'Gemini Decision 2의 오늘 추천을 확인할 수 없어 기존 기준을 유지합니다.' :
    '오늘은 Gemini Decision 2에 보낼 후보가 없습니다.';
  const { 원인, 개선, 사례 } = 판단.요약;
  return 'Gemini Decision 2가 원인 후보 ' + 원인.제안 + '건, 먼저 해볼 시험 ' +
    개선.제안 + '건, 다른 부서 사례 ' + 사례.제안 + '건을 제안했습니다. 기존 판정은 유지합니다.';
}

export async function 개선점검(보고, 뿌리, 지금ms, 장목록, 이력, 조회, 결과들 = [], 갱신 = false, 추천시각 = 지금ms, 대조판) {
  const 문의 = await 문의대조(조회);
  const 관측 = 보고.실적.flatMap(x => Array.isArray(x.장기성과) ? x.장기성과 : []);
  const 효과 = 업무효과(뿌리, 관측, 지금ms);
  let 분석 = null;
  let 목표,별도장=[],사례;
  try {
    // 반응 판정 뒤 다시 읽은 판을 조회와 분석이 공유한다. 갱신은 언제나 새로 읽는다.
    const 장들 = !갱신 && 대조판 ? 대조판 : 판.판읽기();
    목표 = 기획목표(장들);
    const 이름 = new Set(장목록);
    const 직전끝 = Date.parse(보고.검수.시작 + 'T00:00:00+09:00') - 1;
    const 지난이력 = new Map();
    const 지난반복 = 운영반복(뿌리, 장목록, 성과.검수집계([], 직전끝).시작, 직전끝, 지난이력, 지금ms);
    const 모음 = 사례모음(장들, 지금ms, 보고.화면, 결과들);
    별도장=장들;
    사례=모음;
    const 결과 = 검수분석(장들, 지금ms, 보고.반복, 이력, { 지난반복, 지난이력, 모음 });
    if (장들.length === 이름.size && 장들.every(x => 이름.has(x.id))
        && JSON.stringify(보고.검수) === JSON.stringify(결과.이번)) 분석 = 결과;
  } catch { /* 판이 바뀌거나 손상됐을 때 수치를 섞지 않는다. */ }
  const 줄 = [];
  if (문의.건수 === null) 줄.push('24시간 넘긴 문의 수를 확인할 수 없습니다. 이전 경고의 해결 여부도 미확인입니다.');
  else 줄.push('24시간 넘긴 문의 ' + 문의.건수 + '건. ' +
    (문의.상태 === '장부와 다름' ? '장부의 ' + 문의.이전 + '건 대신 현재 집계를 적용합니다. ' : '') + 문의.조치 + '.');
  if (분석) {
    const { 집중, 집중수정, 작업수, 이번, 예정 } = 분석;
    줄.push('검수한 작업 ' + 작업수 + '건. ' + (집중.length
      ? '수정 ' + 이번.전체.수정횟수 + '회 중 ' + 집중수정 + '회가 ' + 집중.length + '건에 집중됐습니다. ' : '')
      + '설계와 기획 단계 ' + 예정.length + '건 중 ' + 예정.filter(x => x.보강).length + '건은 먼저 위험을 확인하세요.');
    const { 변화, 미통과현황: 상태, 사례공유: 공유 } = 분석;
    줄.push(변화글(변화));
    if (상태.횟수) {
      const 분류 = [...new Set(상태.목록.map(x => x.구분))].map(k => k + ' ' + 상태.목록.filter(x => x.구분 === k).length + '건');
      줄.push('미통과 ' + 상태.횟수 + '회가 있었던 작업 ' + 상태.작업수 + '건 중 ' + 분류.join(', ') + '.');
    }
    줄.push('다른 부서 사례를 추천한 기획 ' + 공유.추천작업 + '건, 최근 14일 적용 기록 ' + 공유.적용기록.length + '건.');
  } else 줄.push('판과 검수 기록의 기준이 달라 작업별 진단을 보류했습니다.');
  줄.push('자동화별 품질 비교 ' + (효과.비교.length ? 효과.비교.length + '건, 필수 조건 미달 ' +
    효과.비교.filter(x => x.품질.실패).length + '건' : 효과.상태) + '.');
  보고.개선 = { 분석, 효과, 문의 };
  if (분석) {
    try {
      const 질문 = 질문만들기(분석, 이력, 목표);
      // 별도 담당의 단서가 깨져도 원래 기획 문항과 순서는 유지한다.
      const 별도예정=[];
      for (const 장 of 별도장) {
        try {
          if (!(다른담당(장)?.ms<=지금ms)) continue;
          const p=작업제안(장,보고.반복.첫시험,사례);
          const 추가=질문만들기({변화:분석.변화,예정:[p]},new Map(),목표);
          질문.push(...추가.slice(0,Math.max(0,64-질문.length)));
          별도예정.push(p);
        } catch { 보고.개선.별도확인필요=(보고.개선.별도확인필요??0)+1; }
      }
      if (별도예정.length) 보고.개선.별도예정=별도예정;
      const 판단 = await 일일판단(질문, 갱신 ? 지금ms : 추천시각, 갱신);
      보고.개선.판단 = 판단;
      줄.push(판단글(판단));
    } catch { 줄.push('추가 판단을 확인하지 못해 기존 기준을 유지합니다.'); }
  }
  보고.요점.push(...줄);
  return 보고;
}

export function 상세글({ 분석, 효과, 판단 }) {
  const 줄 = [];
  for (const x of 판단?.목록 ?? []) if (x.결과 === '제안') {
    const 제목 = { 원인:'원인 후보', 개선:'먼저 해볼 시험', 사례:'먼저 볼 사례' }[x.구분];
    줄.push(x.대상 + '  ' + 제목 + '  ' + x.내용 + ' (모델 신뢰도 ' + Math.round(x.신뢰도*100) + '%)');
  }
  if (분석) {
    const 이전 = 분석.이전;
    줄.push('직전 기간 ' + 이전.시작 + '부터 ' + 이전.끝 + '까지 검수 ' + 이전.전체.검수 +
      '회. 업무 구성과 표본이 다르면 변화의 원인을 단정할 수 없습니다.');
    for (const x of 분석.미통과현황.목록)
      줄.push(x.id + '  미통과 ' + x.횟수 + '회, 현재 ' + x.상태 + ' (' + x.구분 + ')');
    const 셈 = x => x.대상.length ? x.같은유형.length + '/' + x.대상.length + '건' : '관측 없음';
    줄.push('반복 지적 뒤 관련 작업에서 같은 유형이 나온 수 (유형별 최대 5건). 직전 자료 ' +
      분석.변화.이전자료 + ', 현재 자료 ' + 분석.변화.현재자료 + '.');
    for (const x of 분석.변화.유형별) 줄.push(x.유형 + '  직전 ' + 셈(x.이전) + ', 현재 ' + 셈(x.현재));
    for (const x of 분석.예정) for (const s of x.사례)
      줄.push(x.id + '  ' + s.부서 + '의 ' + s.id + '  ' + s.방법 + (s.이용 ? ' 이용 집계 확인.' : ' 검수 통과, 이용 효과 미확인.'));
    for (const x of 분석.예정.filter(x => x.보강)) {
      줄.push(x.id + '  ' + x.권장 + ' (' + x.이유.join(', ') + ')');
      if (x.확인.length) 줄.push('  ' + x.확인[0].시험);
    }
  }
  for (const x of 효과.비교) {
    const { 부담, 품질 } = x;
    줄.push(x.업무 + '  ' + x.마감 + ' 마감, ' + 품질.승 + '승 ' + 품질.무 + '무 ' + 품질.패 +
      '패. ' + 품질.다음 + '. ' + 부담.판정 + (부담.절감초 === null ? '' :
        ' (건당 절감 ' + 부담.절감초.toFixed(1) + '초, ' + 부담.절감원.toFixed(1) + '원)'));
  }
  return 줄;
}
