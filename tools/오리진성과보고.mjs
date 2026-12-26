#!/usr/bin/env node
// 운영 PC의 --작업은 조회한 추천의 코드와 시각만 별도 기록한다. PC의 반응 판정 한 번으로 기획과 총괄이 함께 볼 근거를 만든다.
import { 조회남기기, 실제사용, 매일집계 } from './lib/판단사용.mjs';
import { 월배정확인 } from './판단예산발급.mjs';
import { createHash } from 'node:crypto';
import { 다른담당,다른세션기록,추천대상 } from './lib/세션별추천.mjs';
import { 구현기록 } from './lib/오리진채택기회.mjs';
import { 미반영확인, 미반영안내 } from './lib/오리진미반영.mjs';
import { 비교하기 } from './lib/성과비교.mjs';
import { 비교읽기 } from './lib/업무효과.mjs';
import { 개선점검, 상세글 } from './lib/개선점검.mjs';
import { 사례모음, 사례추천 } from './lib/부서사례.mjs';
import { 관련점검, 판단중지 } from './lib/오리진엔진대조.mjs';
import { 미완료, 엔진현황, 엔진이력, 추천원본, 엔진글 } from './lib/오리진엔진기록.mjs';
import { 근거안내, 추천연결, 판단효과, 근거조회 } from './lib/오리진판단효과.mjs';
import { 기록조회, 작업판단, 작업판단묶음 } from './lib/오리진판단기록.mjs';
import { 작업제안, 사전점검, 협업추천 } from './lib/개선기획.mjs';
import 판 from './오리진판.js';
import 업무판단 from './lib/업무판단.js';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import 공용 from './lib/공용작업본.js';
import { 운영근거, 수신진단, 후기확인, 사업확인 } from './lib/성과후속.mjs';
import 반응 from './오리진반응판정.js';
import 부서 from './lib/부서정의.cjs';
import 방문셈 from './사이트방문/방문셈.js';
import { D14_MS, planD14Followup, reactionRows, readingIssues, safeCardId } from './lib/오리진후속.mjs';

export function 담당표(글 = fs.readFileSync(new URL('../docs/오리진/본질.md', import.meta.url), 'utf8')) {
  const 절 = 글.split(/^### 성과를 확인하는 기준\s*$/m)[1]?.split(/^#/m)[0] || '';
  const 표 = new Map(), 담당들 = new Set();
  for (const 줄 of 절.split(/\r?\n/).filter(v => /^\|\s*[A-Z]+\s*\|/.test(v))) {
    const [업무, 담당, 변화, 위험, 경로, 끝] = 줄.slice(1).split('|').map(v => v.trim());
    if (!부서.부서들.includes(업무) || !담당 || !변화 || !위험 || !경로 || 끝 !== '' || 담당들.has(업무 + '/' + 담당)) throw Error('본질의 성과 표를 확인하세요');
    담당들.add(업무 + '/' + 담당);
    const 행 = { 업무, 담당, 변화, 위험 };
    for (const 쪽 of 경로.split(/\s+/)) {
      if (!/^\/(?:[a-z0-9-]+\/)+$/.test(쪽) || 표.has(쪽)) throw Error('성과 표의 경로가 잘못되거나 중복됩니다');
      표.set(쪽, 행);
    }
  }
  if (담당들.size !== 8 || new Set([...표.values()].map(x => x.업무)).size !== 부서.부서들.length) throw Error('성과 표에서 빠진 담당이 있습니다');
  return 표;
}

// 공개 화면에서 실제로 보내는 순간을 쓴다. 결과를 연 사람의 풀이량이나 의뢰 여부는 알 수 없다.
const 행동뜻 = new Map([
  ['/korean/topik-mock/', '실전 결과를 처음 연 횟수'],
  ['/studio/fit/', '광고 준비 메모 복사'],
  ['/study-abroad/check/', '유학 조건표 복사'],
  ['/shift/ai-one-task/', '요청문 복사'],
  ['/korean/idioms/', '오늘의 세 문제 완료'],
  ['/shift/solio/', '문의 경로 선택'],
  ['/en/shift/', '문의 경로 선택'],
]);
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

// 시험 환경으로 돌린 CLI와 따로 받은 동기화 자료에는 운영 집계를 붙이지 않는다.
export function 운영뿌리() {
  if (['SYNK_ORIGIN_SHARED_ROOT', 'SYNK_ORIGIN_BOARD_DIR', 'SYNK_SITE_VISITS_LEDGER',
    'SYNK_SITE_VISITS_SUMMARY', 'SYNK_REVIEW_DIR', 'SYNK_ORIGIN_INBOX_DIR'].some(k => process.env[k]?.trim())) return null;
  return 공용.공용작업본(fileURLToPath(new URL('../', import.meta.url)));
}

function 진단결과(x, 충돌, 점검, 시험, 지금ms) {
  if (!시험 || !x.측정대상) return null;
  const 경과일 = Number.isSafeInteger(x.반영시각ms) && x.반영시각ms > 0 && x.반영시각ms <= 지금ms
    ? Math.floor((지금ms - x.반영시각ms) / 86400000) : null;
  const 결과 = (구분, 조치, 우선도) => ({ 구분, 조치, 우선도, 경과일, 집계: 시험 });
  if (점검.length) return 결과('집계 점검', 점검.join(', '), 0);
  if (시험 !== '집계 시험 통과') return 결과(시험, '공개 목록과 마지막 수신의 행동 이름 및 집계 범위를 대조', 0);
  if (충돌) return 결과('측정 겹침', x.쪽 === '/korean/topik-mock/' ?
    '유입 경로를 따로 확인하고 실전 결과를 처음 연 횟수는 한 번만 집계' : '대표 작업을 정하고 같은 행동을 한 번만 집계', 2);
  if (x.판정 === '측정전') {
    if (x.시작일) return 결과('확정일 대기', '첫 수신 이후 확정된 하루가 있는지 확인', 5);
    const 방문 = x.방문만?.방문;
    if (방문 > 0) return 결과('첫 행동 수신 미확인', '방문 ' + 방문 + '회, ' + (행동뜻.get(x.쪽) || '첫 행동') + ' 기록이 없어 송신과 수신을 대조', 경과일 >= 2 || 방문 >= 20 ? 1 : 4);
    return 결과(방문 === 0 ? '확정 방문 없음' : '방문 자료 미확인', '유입 링크가 열리고 방문 기록이 들어오는지 확인', 경과일 >= 7 ? 3 : 5);
  }
  if (x.측정일수 > 0 && x.총핵심행동 === 0) return 결과('관찰 기간 행동 0건', '기록이 시작된 뒤의 0건이다. 관찰 기간과 방문 표본을 확인', 7);
  return 결과('수신 기록 있음', null, 7);
}

function 재사용글(x) {
  function 단계(일수, 수치) {
    if (일수 === 30 && x.일주일?.사용 === 0) return x.일주일.미응답 ? '30일 대상 미확인' : '30일 대상 없음';
    if (!수치) return 일수 + '일 ' + (x.경과 < 일수 ? '관찰 전' : '미확인');
    if (!수치.대상) return 일수 + '일 대상 없음';
    if (!수치.확인) return 일수 + '일 응답 없음(' + 수치.대상 + '명 대상)';
    const 차이 = 수치.전일차 === null ? '전일 비교 없음' : '마감 전날 대비 확인된 사용 ' + (수치.전일차 > 0 ? '+' : '') + 수치.전일차 + '명';
    return 일수 + '일 ' + (일수 === 7 ? '사용 ' : '반복 ') + 수치.사용 + '/' + 수치.확인 + '명(미응답 ' + 수치.미응답 + '명, ' + 차이 + ')';
  }
  return x.담당 + ' ' + x.쪽 + ' ' + x.시작 + ' 시작, ' + x.마감 + ' 기준  ' + 단계(7, x.일주일) + ', ' + 단계(30, x.한달) +
    (x.예정 ? '  ' + x.예정 + ' ' + x.다음 + (x.확인필요 ? ' 집계 확인 필요' : ' 확인 예정') : '');
}
const 수치표기 = n => Math.abs(n) < 0.01 && n !== 0 ? '0.01 미만' : String(Number(Math.abs(n).toFixed(2)));
function 비용글(x) {
  const 머리 = x.담당 + ' ' + x.쪽 + ' ' + x.시작 + ' 시작, ' + x.마감 + ' 기준  ';
  if (!x.실사용) return 머리 + '같은 과제의 전후 집계 없음';
  const 건수 = '각 ' + x.실사용.시도 + '회 중 실사용 ' + x.실사용.기존 + '건에서 ' + x.실사용.새방식 + '건';
  if (!x.건당) return 머리 + 건수 + ', 실사용이 없는 방식이 있어 건당 비교 보류';
  const v = x.건당;
  const 변화 = (n, 단위) => n === 0 ? '변화 없음' : 수치표기(n) + 단위 + (n > 0 ? ' 절감' : ' 증가');
  return 머리 + 건수 + ', 실사용 한 건당 시간 ' + 변화(v.절감초, '초') + ', 비용 ' + 변화(v.절감원, '원');
}

function 악화항목({ 건당: v, 실사용 }) {
  if (!실사용) return '';
  return [실사용.새방식 < 실사용.기존 && '실사용 감소', v?.절감초 < 0 && '작업 시간 증가',
    v?.절감원 < 0 && '비용 증가', v && v.새방식.수정초 > v.기존.수정초 && '수정 시간 증가'].filter(Boolean).join(', ');
}

// 새벽 집계 뒤에 들어온 전날 승인 자료도 한 번 더 점검한다. 더 오래된 자료는 관측일과 함께만 보인다.
const 최근악화 = 관측 => 관측.find(x => x.지연일 <= 1 && 악화항목(x));

function 요약문({ 관측, 집계상태 }, 우선) {
  const 선두 = 관측.find(x => x.마감 === 관측[0].마감 && (x.한달?.전일차 != null || x.일주일?.전일차 != null)) ?? 관측[0];
  const 대조 = 최근악화(관측) ?? 관측.find(x => x.실사용) ?? 선두;
  // 승인한 집계를 한 번도 넣지 않은 동안에는 「없다」는 줄을 되풀이하지 않는다. 넣은 자료를 읽지 못한 것은 그대로 알린다.
  return [...(선두 ? ['고객 변화  ' + 재사용글(선두)] : 집계상태 === '승인 집계 없음' ? [] : ['고객 변화  7일 사용과 30일 반복 미확인 (' + 집계상태 + ')']),
    ...(대조 ? ['시간과 비용  ' + 비용글(대조)] : []), '오늘 먼저 할 일  ' + 우선];
}

// 파는 화면의 걸음. 셋째 칸은 그 행동을 처음부터 끝까지 잰 첫날이라, 그 앞의 0은 말하지 않는다. 「부터」는 방문을 온전히 센 첫날이다.
// 「곁」은 차례로 밟는 걸음이 아니라서 어디서 멈췄는지 셀 때 뺀다. 솔리오의 누름은 브라우저마다 하루 한 번만 센다.
const 상품걸음 = [{ 이름: '이름 카드', 쪽: '/korean/name/', 걸음: [['name_hangul_card_save', '카드를 띄움', '2026-12-23'],
  ['name_hangul_gift_quote', '견적 칸을 엶', '2026-12-24'], ['name_hangul_gift_sent', '견적을 보냄', '2026-12-27']] },
  { 이름: '책 소개', 쪽: '/ai/book/', 부터: '2026-12-26', 걸음: [['다른 바깥 링크', '크몽으로 넘어감', '2026-12-26']] },
  { 이름: '솔리오 소개', 쪽: '/shift/solio/', 걸음: [['solio_download', '내려받기 단추를 누름', '2026-12-15'], ['solio_file', '설치 파일을 받음', '2026-12-15']],
    곁: [['solio_contact', '상담으로 가는 단추를 누름']] },
  { 이름: '광고 소개', 쪽: '/studio/', 걸음: [['광고 의뢰', '의뢰 앱을 엶', '2026-11-18']] }];
// 사이트 방문 집계에서 다 모인 마지막 하루만 말한다. 앞 걸음이 열 번이 안 되거나, 한꺼번에 몰려 다 세지 못한 날에는 어디서 멈췄는지 말하지 않는다.
function 상품줄(요약) {
  const 행동 = 요약?.행동, 받은때 = Date.parse(행동?.받은때);
  if (행동?.상태 !== '됨' || !Number.isFinite(받은때) || !Array.isArray(행동.화면별)) return [];
  const 받은날 = 방문셈.한국날(받은때);
  return 상품걸음.flatMap(({ 이름, 쪽, 부터 = '', 걸음, 곁 = [] }) => {
    const 하루 = [...행동.화면별, ...(Array.isArray(행동.파는쪽) ? 행동.파는쪽 : [])].find(x => x?.쪽 === 쪽)?.날마다
      ?.filter?.(x => x?.날 < 받은날 && x.날 >= 부터 && Number.isSafeInteger(x.방문) && x.행동별).at(-1);
    if (!하루) return [];
    const 칸 = [['방문', 하루.방문], ...걸음.filter(([, , 부터]) => 하루.날 >= 부터).map(([열쇠, 말]) => [말, 하루.행동별[열쇠] ?? 0])];
    const 멈춤 = 칸.slice(1).map(([말, 수], i) => ({ 앞: 칸[i], 말, 수 })).filter(x => x.앞[1] >= 10 && x.수 < x.앞[1]).sort((a, b) => a.수 / a.앞[1] - b.수 / b.앞[1])[0];
    칸.push(...곁.map(([열쇠, 말]) => [말, 하루.행동별[열쇠] ?? 0]));
    // 아무도 오지 않은 날에는 방문 0회만 말하고 뒤 걸음의 0을 늘어놓지 않는다.
    return [이름 + '  ' + 하루.날 + ' ' + (칸.some(([, 수]) => 수) ? 칸 : 칸.slice(0, 1)).map(([말, 수]) => 말 + ' ' + 수 + '회').join(', ') +
      (하루.한도초과 > 0 ? '. 한꺼번에 몰려 세지 못한 것이 ' + 하루.한도초과 + '건 있어 실제보다 적다' : 멈춤 ? '. 가장 많이 멈춘 자리는 「' + 멈춤.앞[0] + '」 다음이다(' + 멈춤.앞[1] + '회 가운데 ' + 멈춤.수 + '회만 ' + 멈춤.말 + ')' : '')];
  });
}

function 사업글(x) {
  const 앞 = x.종류 + ' ' + x.쪽 + ' (' + x.시작 + ' 시작, ' + x.마감 + ' 마감)  ';
  const 수 = v => v === null ? '미확인' : v + '명';
  if (x.종류 === 'PULSE') return 앞 + '문의 고객 ' + 수(x.문의) + ', 유효 ' + 수(x.유효) + ', 부적합 ' + 수(x.부적합) +
    ', 첫 유료 주문 ' + 수(x.첫주문) + ', 첫 주문 취소 ' + 수(x.취소) + ', 취소 제외 ' + 수(x.유지) + ', 재의뢰 ' + 수(x.재의뢰);
  if (x.종류 === 'ENTER') {
    if (!x.응답) return 앞 + '응답 없음, 반응 미확인 (대상 ' + 수(x.대상) + ')';
    const 행동 = { 다시찾음: '같은 인물을 다시 찾음', 다음편: '다음 편 시청', 직접사용: '새 상황에 직접 사용', 다음과제: '다음 과제 완료' };
    return 앞 + '응답 ' + 수(x.응답) + ', 미응답 ' + 수(x.미응답) + ', 좋았던 순간 있음 ' + 수(x.좋았음) +
      ', ' + 행동[x.행동] + ' ' + 수(x.실행) + ', 두 가지 모두 ' + 수(x.둘다);
  }
  const 후속 = v => !v ? '미확인' : !v.확인 ? '미확인 (미응답 ' + 수(v.미응답) + ')' : 수(v.사용) + ' (확인 ' + 수(v.확인) + ', 미응답 ' + 수(v.미응답) + ')';
  return 앞 + '참여 ' + 수(x.참여) + ', 미응답 ' + 수(x.미응답) + ', 자기 업무를 혼자 완료 ' + (x.확인 ? 수(x.직접완료) : '미확인') +
    ', 7일 재사용 ' + 후속(x.일주일) + ', 30일 반복 ' + 후속(x.한달) + (x.예정 ? ', ' + x.예정 + (x.확인필요 ? ' 집계 확인 필요' : ' 확인 예정') : '');
}

// 운영 PC의 기존 세 보고만 보강한다. 별도 자료, 시험과 과거 재생에는 현재 문의를 섞지 않는다.
export async function 운영보고(r, 지금ms, 표, 뿌리, 조회, 갱신 = false, 추천시각 = 지금ms, 대조판) {
  const 이력 = new Map();
  const 보고 = 보고하기(r, 지금ms, 표, 뿌리, 이력);
  if (!뿌리 || (process.env.NODE_TEST_CONTEXT && !조회) || !Number.isFinite(지금ms) || Math.abs(Date.now() - 지금ms) > 600000) return 보고;
  if (!process.env.NODE_TEST_CONTEXT && !process.env.CI && (!조회 || 갱신))
    미반영안내(보고,미반영확인(뿌리,지금ms));
  try { return await 개선점검(보고, 뿌리, 지금ms, r.진단자료?.장목록, 이력, 조회, r.결과, 갱신, 추천시각, 대조판); }
  catch { 보고.요점.push('업무 개선 자료를 대조하지 못했습니다.'); return 보고; }
}

export function 보고하기(r, 지금ms, 표 = 담당표(), 뿌리 = null, 이력) {
  const { 요약, 행동목록, 장목록 } = r.진단자료 ?? {};
  const 근거 = 운영근거(뿌리, 표, 장목록 ?? [], r.검수?.시작, 지금ms, 이력);
  let 시험 = new Map();
  if (행동목록) {
    try { 시험 = 수신진단(요약, 행동목록, 지금ms); }
    catch { 시험 = new Map([...표.keys()].map(p => [p, '집계 시험 확인'])); }
  }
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
    // 같은 날 열린 TOPIK의 안내 링크와 시험 본체는 하나의 결과 열기를 공유한다.
    // 보고에서만 본체를 대표로 두고, 유입 경로별 기여와 두 장의 자동 판정은 유보한다.
    const 본체 = 그룹.find(v => v.id === '261210-ACADEMY-topik-mock-open');
    const 안내 = 그룹.find(v => v.id === '261210-ACADEMY-topik-mock-doors');
    const 공동 = 그룹.length === 2 && 본체?.쪽 === '/korean/topik-mock/' && 안내?.쪽 === 본체.쪽 &&
      본체.측정대상 && 안내.측정대상 && ['시작일', '창끝', '측정일수', '총방문', '총핵심행동'].every(k => 본체[k] === 안내[k]) &&
      ['시작', '끝', '일수', '방문'].every(k => 본체.방문만?.[k] === 안내.방문만?.[k]);
    const x = 공동 ? 본체 : 그룹[0], 책임 = 표.get(x.쪽), 충돌 = 그룹.length > 1 && !공동;
    const 후보 = 공동 ? null : 후보들.get(safeCardId(x.id));
    const 진단 = 책임 ? 진단결과(x, 충돌, 점검, 시험.get(x.쪽) ?? (행동목록 ? '행동 이름 확인' : null), 지금ms) : null;
    const [기존순서, 상태, 기존할일] = 다음(x, 책임, 충돌, 후보, 점검, 지금ms);
    const 우선점검 = 진단?.조치 && (충돌 || x.판정 === '측정전' || 진단.우선도 === 0);
    const 순서 = 우선점검 ? 진단.우선도 : 기존순서, 할일 = 우선점검 ? 진단.조치 : 기존할일;
    const 관측 = !충돌 && x.측정대상 && x.측정일수 > 0;
    const 방문만 = !충돌 && x.측정대상 ? x.방문만 : null;
    화면.push({ 순서, 담당: 책임?.담당 || '확인 필요', 쪽: 책임 ? x.쪽 : null,
      작업수: 그룹.length, ...(공동 ? { 대표: 본체.id, 유입: 안내.id } : {}), 상태, 할일, 진단, 행동의미: 행동뜻.get(x.쪽) ?? null, 후속키: 후보?.key ?? null,
      기간: 관측 ? [x.시작일, x.창끝] : 방문만 ? [방문만.시작, 방문만.끝] : null,
      측정일: 관측 ? x.측정일수 : null, 방문일: 관측 ? x.측정일수 : 방문만?.일수 ?? null,
      방문: 관측 ? x.총방문 : 방문만?.방문 ?? null, 행동: 관측 ? x.총핵심행동 : null,
      유입활성일: 관측 ? x.켜진날수 ?? null : null });
  }
  화면.sort((a, b) => a.순서 - b.순서 || (b.방문 ?? -1) - (a.방문 ?? -1) || String(a.쪽).localeCompare(String(b.쪽)));
  const 실적 = [...new Set(표.values())].map(행 => {
    const 집단 = 근거.관측.filter(x => 표.get(x.쪽) === 행);
    return { 담당: 행.담당, 변화: 행.변화, 위험: 행.위험, 장기성과: 집단.length ? 집단 : '미확인' };
  });
  const 기준판 = createHash('sha256').update(JSON.stringify([...표])).digest('hex').slice(0, 12);
  const 첫째 = 화면[0];
  const 손실 = 최근악화(근거.관측);
  // 이전 미응답은 집단별 표시로 남긴다. 상단을 계속 차지해 수신 확인을 가리지 않게 한다.
  const 만기 = 근거.관측.find(x => x.확인필요 && x.기한경과일 <= 2);
  const 우선 = 점검[0] || (근거.집계상태 === '승인 집계 점검' ? '승인 집계의 날짜와 분모, 중복을 확인' :
    손실 ? 손실.담당 + ' ' + 손실.쪽 + ' ' + 손실.시작 + ' 시작, ' + 손실.마감 + ' 마감 집단의 ' + 악화항목(손실) + ' 원인을 확인' :
    만기 && 첫째?.순서 !== 0 ? 만기.담당 + ' ' + 만기.쪽 + ' ' + 만기.시작 + ' 시작 집단의 ' + 만기.다음 + ' 승인 집계 확인(' + 만기.예정 + ' 예정)' :
    첫째 ? [첫째.담당, 첫째.쪽, 첫째.할일].filter(Boolean).join(' ') : '반영한 화면의 측정 경로 확인');
  const 후기 = 후기확인(뿌리, 지금ms);
  const 요점 = 요약문(근거, 우선);
  요점.unshift(...상품줄(요약));
  if (!후기.집단.length && 뿌리 && 후기.상태 !== '승인 후기 없음') 요점.push('자발적 체험 후기  ' + 후기.상태);
  for (const h of 후기.집단) {
    const { 체험, 시작, 마감, 응답수, 미응답, 순간, 이후, 함께 } = h;
    요점.push([체험 + ' 자발적 후기 (' + 시작 + ' 시작, ' + 마감 + ' 마감)', '응답 ' + 응답수 + '명, 미응답 ' + 미응답 + '명',
      응답수 ? '좋았던 순간 있음 ' + (순간.A + 순간.B) + '명, 없음 ' + 순간.N + '명' : '반응 미확인',
      응답수 ? '이후 행동을 했다고 답함 ' + 이후.Y + '명, 안 함 ' + 이후.N + '명, 기회 없음 ' + 이후.X + '명, 아직 모름 ' + 이후.U + '명' : '',
      응답수 ? '좋았던 순간과 이후 행동 모두 있음 ' + 함께 + '명' : ''].filter(Boolean).join('  '));
  }
  const 사업 = 사업확인(뿌리, 표, 지금ms);
  if (뿌리) {
    const 최신 = new Map();
    // 신규 참여 집단이 같은 날에 마감된 7일과 30일 결과를 가리지 않게 한다.
    for (const x of 사업.집단) {
      if (!최신.has(x.쪽)) 최신.set(x.쪽, x);
      for (const k of ['일주일', '한달']) if (x[k]?.확인 && !최신.has(x.쪽 + k)) 최신.set(x.쪽 + k, x);
    }
    if (사업.상태 === '사업 집계 점검') 요점.push('사업 집계 점검이 필요합니다. 날짜와 인원, 중복을 확인하세요.');
    else {
      const 누락 = ['ENTER', 'SHIFT', 'PULSE'].filter(k => !사업.집단.some(x => x.종류 === k));
      if (누락.length && 사업.집단.length) 요점.push('사업 성과 미확인  ' + 누락.join(', ') + ' 승인 자료 없음');
      const 표시 = new Set(최신.values());
      for (const x of 표시) 요점.push(사업글(x));
      const 기한 = 사업.집단.filter(x => x.확인필요 && !표시.has(x));
      if (기한.length) 요점.push('이전 SHIFT 집단 중 후속 확인이 필요한 집단 ' + 기한.length + '개. 상세 내역은 --json에서 확인합니다.');
    }
  }
  return { 날: r.날, 기준판, 후기, 사업, 방문수신: r.방문수신, 행동수신: r.행동수신, 점검, 인계, 화면, 후속수: 화면.filter(x => x.후속키).length,
    검수: r.검수, 실적, 집계상태: 근거.집계상태, 반복: 근거.반복, 요점, 우선 };
}

export function 글로(v) {
  const 검 = v.검수, a = 검.전체;
  const 줄 = [v.날 + ' SYNK 성과 보고', ...v.요점,
    '수신 점검  ' + (v.점검.join(', ') || '정상') + '   관찰 대상 ' + v.화면.length + '곳   인계 ' + v.인계 + '건   후속 제안 ' + v.후속수 + '건',
    검.시작 + '부터 ' + 검.끝 + '까지 검수 ' + a.검수 + '회 중 첫 통과 ' + a.첫통과 + '회, 수정 뒤 통과 ' + a.수정통과 + '회(수정 ' + a.수정횟수 + '회), 미통과 ' + a.미통과 + '회, 집계 제외 ' + a.제외 + '회'];
  for (const x of v.화면) {
    const 기간 = x.기간 ? '  ' + x.기간.join('~') + ' 중 ' + x.방문일 + '일' : '';
    const 수치 = x.방문 === null ? '' : '  방문 ' + x.방문 + '회, 행동 ' + (x.행동 === null ? '미측정' : x.행동 + '건');
    줄.push([x.담당, x.쪽 || '경로 확인', x.행동의미, x.대표 ? '시험 본체 한 번만 집계, 유입 기여 미확인' : '', x.상태 + 기간 + 수치, x.상태 !== x.진단?.구분 ? x.진단?.구분 : '', x.진단?.구분 !== x.진단?.집계 ? x.진단?.집계 : '',
      x.진단?.경과일 != null ? x.진단.경과일 ? '공개 후 ' + x.진단.경과일 + '일' : '공개 24시간 이내' : '', x.할일].filter(Boolean).join('  '));
  }
  for (const x of v.실적.flatMap(x => Array.isArray(x.장기성과) ? x.장기성과 : [])) {
    if (!줄.includes('고객 변화  ' + 재사용글(x))) 줄.push(재사용글(x));
    if ((x.건당 || x.비교불가) && !줄.includes('시간과 비용  ' + 비용글(x))) 줄.push(비용글(x));
  }
  const 반복 = v.반복;
  줄.push('첫 시안 점검  ' + 반복.상태 + '  검수 묶음 ' + 반복.읽은묶음 + '개, 작업 ' + 반복.작업수 + '건, 제외 ' + 반복.제외 + '개');
  if (반복.보관묶음 || 반복.중복 || 반복.보관오류) 줄.push('  전체 중 보관 자료 ' + 반복.보관묶음
    + '개 포함, 중복 ' + 반복.중복 + '개 제외, 확인하지 못한 보관 위치 ' + 반복.보관오류 + '곳');
  for (const x of 반복.첫시험) 줄.push('  ' + x.유형 + ' 관련 작업 ' + x.작업수 + '건  ' + x.시험);
  줄.push('방문과 행동은 횟수입니다. 집계 시험은 외부 송신을 확인하지 않습니다. 실제 재사용과 절감은 승인된 집계로만 표시합니다.');
  if (v.개선) 줄.push(...상세글(v.개선), ...엔진글(v.개선.엔진));
  return 줄.join('\n');
}

export async function 작업추천(장,결과,개선,기준,현재ms,root,열기=근거조회) {
  let 추천장=장;
  if (다른담당(장)) {
    // 예약 사본의 갱신이 늦거나 담당이 바뀌었다면 오래된 작업에 문구를 주지 않는다.
    추천장=undefined;
    if (root) {
      const 원격=열기(root).별도(performance.now()+8000);
      try {
        const 원장=원격.판읽기(장.id);
        const a=다른담당(장),b=다른담당(원장);
        if (b && a.ms<=현재ms && a.ms===b.ms && a.글===b.글 && a.누가===b.누가) 추천장=장;
      } catch { /* 원격 담당 미확인 */ }
      finally { 원격.끝내기(); }
    }
  }
  if (장 && !추천장) return {판단:[],엔진점검:[],판단근거:[],추천기준:기준?.추천기준};
  let 판단 = 추천장 ? await 작업판단(추천장, 결과, 개선?.분석, 기준?.조회시각??현재ms) : 장?[]:undefined;
  const 당일 = 기준?.엔진;
  let 엔진점검 = 당일 ? 관련점검(추천장,당일) : undefined;
  const 판단근거 = !당일 ? undefined : 추천장 ? 근거안내(추천장,결과,판단,당일,개선?.판단) : [];
  if (당일 && (기준?.추천기준.전날사용 || 다른담당(장))) {
    판단=판단.filter(x=>판단근거.some(y=>x.구분===y.구분 && x.내용===y.내용));
    엔진점검=엔진점검.filter(x=>판단근거.some(y=>x.종류===y.구분 && x.우선점검===y.내용));
  }
  return { 판단, 엔진점검, 판단근거, 추천기준:기준?.추천기준,
    다른세션기록:다른세션기록(추천장,판단근거,기준?.추천기준,현재ms),
    구현기록:구현기록(장,판단근거,기준?.추천기준,현재ms) };
}

// --작업과 같은 후보를 읽는다. 자료가 없거나 대조하지 못한 장은 변경으로 간주하지 않는다.
export async function 현재표시(장들,오늘,v,ms,결과들,조회시각=ms) {
  const 표시=new Map(), 당일=v.개선?.판단;
  let 작업오류=0;
  const 결과표=상태=>({표시,유효성조회:{상태,확인작업:표시.size,작업오류}});
  if (!v.개선?.분석 || !Array.isArray(오늘?.연결) || 오늘.연결상태 || !당일) return 결과표('기준 자료 없음');
  const 문항없음=당일.상태==='조회 전' && 당일.문항수===0 &&
    !오늘.연결.some(r=>['원인','개선','사례'].includes(r.구분));
  if (!문항없음 && !['성공','일부 변경','일치 없음','기존 기준 유지'].includes(당일.상태)) return 결과표('당일 판단 확인 필요');
  const 대상=new Set(오늘.연결.map(r=>r.id));
  let 모음;
  try { 모음=사례모음(장들,ms,v.화면,결과들); }
  catch { return 결과표('사례 조회 실패'); }
  let 대조;
  try { 대조=작업판단묶음(조회시각); }
  catch { return 결과표('판단 기록 조회 실패'); }
  for (const 장 of 장들) {
    if (!대상.has(장.id) || !추천대상(장)) continue;
    try {
      const 결과=작업제안(장,v.반복.첫시험,모음);
      const 값=대조(장,결과,v.개선.분석);
      표시.set(장.id,new Set(근거안내(장,결과,값,오늘,당일).map(x=>x.코드)));
    } catch { 작업오류++; }
  }
  return 결과표(작업오류?'작업 대조 실패':'정상');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--판단기록') {
    const ms=Date.now();
    if (운영뿌리()) console.log(JSON.stringify({...기록조회(ms),엔진일별:await 엔진이력(ms)},null,2));
    else { console.log(JSON.stringify({상태:'기준 자료 확인 필요'})); process.exitCode=1; }
  } else if (args.length === 1 && args[0] === '--판단효과') {
    const ms=Date.now(), root=운영뿌리();
    if (!root || process.env.NODE_TEST_CONTEXT || process.env.CI) {
      console.log(JSON.stringify({상태:'기준 자료 확인 필요'})); process.exitCode=1;
    } else {
      const 원본=반응.판정하기({장부미갱신:true,성과:true,현재ms:ms,보고근거:true});
      const 일별=await 엔진이력(ms);
      const {엔진,조회시각,추천기준}=await 추천원본(ms,일별);
      const 장들=판.판읽기();
      const v=await 운영보고(원본,ms,담당표(),root,async()=>null,false,조회시각,장들);
      const {표시,유효성조회}=await 현재표시(장들,엔진,v,ms,원본.결과,조회시각);
      const 집계=판단효과(일별,장들,ms,root,v.개선?.분석?.사례공유?.적용기록??[],표시,추천기준.날);
      console.log(JSON.stringify({...집계,실제사용:await 실제사용(집계,root,ms),유효성조회,추천기준,미반영:미반영확인(root,ms)},null,2));
      if (유효성조회.상태.endsWith('실패')) process.exitCode=1;
    }
  } else if (args.length === 2 && args[0] === '--비교' && !args[1].startsWith('--')) {
    // 시험은 운영 판과 장부에 접근하지 않는 별도 읽기 경로다.
    try {
      const 입력 = JSON.parse(fs.readFileSync(args[1], 'utf8').replace(/^\uFEFF/, ''));
      console.log(JSON.stringify({ 별도비교: 비교하기(입력) }, null, 2));
    } catch { console.error('비교용 집계 파일과 숫자를 확인하세요.'); process.exitCode = 2; }
  } else if (args.length === 2 && args[0] === '--대조' && !args[1].startsWith('--')) {
    try { console.log(JSON.stringify(비교읽기(args[1], Date.now()), null, 2)); }
    catch { console.error('업무 비교 파일과 평가 기준을 확인하세요.'); process.exitCode = 2; }
  } else if (args.length === 2 && ['--작업', '--기획'].includes(args[0]) && args[1].trim() && !args[1].startsWith('--')) {
    const 현재ms = Date.now();
    const 원본 = 반응.판정하기({ 장부미갱신: true, 성과: true, 현재ms, 보고근거: true });
    const 기준 = args[0] === '--작업' && 운영뿌리() ? await 추천원본(현재ms) : null;
    const 장들 = 판.판읽기();
    const { 반복, 화면, 개선 } = args[0] === '--작업'
      ? await 운영보고(원본, 현재ms, 담당표(), 운영뿌리(), async () => null, false, 기준?.조회시각, 장들)
      : 보고하기(원본, 현재ms, 담당표(), 운영뿌리());
    const 모음 = 사례모음(장들, 현재ms, 화면, 원본.결과);
    const 장 = args[0] === '--작업' && 장들.find(x => x.id === args[1]);
    if (args[0] === '--작업' && !장) {
      console.error('판에 있는 작업 번호를 확인하세요.'); process.exitCode = 2;
    } else {
      const 결과 = 장 ? 작업제안(장, 반복.첫시험, 모음) :
        { ...사전점검(args[1], '미정', 반복.첫시험), 협업: 협업추천(args[1]), 사례: 사례추천(모음, args[1]) };
      const 추천=await 작업추천(장,결과,개선,기준,현재ms,운영뿌리());
      if (장 && 운영뿌리()) 조회남기기(추천.판단근거,현재ms);
      const 비교가능=업무판단.켜짐()&&!판단중지(process.env);
      const 유사작업=비교가능?업무판단.업무추천(장?장.제목:args[1],장들,장?.id):null;
      console.log(JSON.stringify({ 지적자료: 반복.상태, ...결과, ...추천, ...(유사작업&&{유사작업}) }, null, 2));
      if(비교가능&&운영뿌리())업무판단.기록('업무배정',1,Number(!!유사작업),new Date(현재ms+32400000).toISOString().slice(0,10)+'/'+(장?.id||createHash('sha256').update(args[1]).digest('hex')));
    }
  } else if (args.length && !(args.length === 1 && ['--json','--판단갱신'].includes(args[0]))) {
    console.error('사용법  node tools/오리진성과보고.mjs [--json | --판단갱신 | --판단기록 | --판단효과 | --비교 집계.json | --대조 비교.json | --작업 id | --기획 "고객 목표"]'); process.exitCode = 2;
  } else {
    const 현재ms = Date.now();
    const 갱신 = args[0] === '--판단갱신';
    if (갱신 && 판단중지(process.env)) {
      console.log(JSON.stringify({상태:'중지'}));
      process.exit(0);
    }
    if(갱신 && 운영뿌리()) { try { 월배정확인(); } catch { console.error('판단 월 배정 확인 실패'); } }
    const 값 = await 운영보고(반응.판정하기({ 장부미갱신: true, 성과: true, 현재ms, 보고근거: true }), 현재ms, 담당표(), 운영뿌리(), 갱신 ? async()=>null : undefined, 갱신);
    // 이 명령의 무료 판단만 활성화한다. 03:50 장부, 함수로 불러온 보고와 일반 조회는 호출하지 않는다.
    if (갱신 && 운영뿌리()) process.env.SYNK_ENABLE_GEMINI_DECISION ??= '1';
    const 엔진 = 운영뿌리() ? await 엔진현황(현재ms,갱신,undefined,v=>추천연결(판.판읽기(),값.개선,v)) : undefined;
    if (값.개선 && 엔진) 값.개선.엔진=엔진;
    if (갱신) {
      const 판단 = 값.개선?.판단;
      let 사용;
      if (운영뿌리()) { try { 사용=매일집계(process.argv[1]); } catch { 사용={상태:'확인 필요'}; } }
      console.log(JSON.stringify({실제사용:사용,...(판단 ?? { 상태:'기준 자료 확인 필요' }),엔진,미반영:값.미반영},null,2));
      if (!['성공','로컬 점검','중지'].includes(엔진?.상태)) process.exitCode=1;
      if (미완료(엔진)) process.exitCode=1;
      if (!판단 || (판단.문항수 && !['성공','일부 변경'].includes(판단.상태))) process.exitCode=1;
    } else console.log(args.includes('--json') ? JSON.stringify(값, null, 2) : 글로(값));
  }
}
