import { 관련지적 } from './추천지적대조.mjs';
// PC 일일 보고 전용이다. 원장·웹·서버에 쓰지 않고 입력의 자유 문구는 내보내지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import 정리 from '../tmp자동정리.js';
import { 같은과제비교 } from './성과비교.mjs';
import 셈 from '../사이트방문/방문셈.js';
import 범위도구 from '../사이트방문/측정범위.js';
import { 단서추가 } from './오리진판단.mjs';

const 하루 = 셈.하루;
function 확인(조건) {
  if (!조건) throw Error('관측 집계 확인 필요');
}
function 필드(x, 키) {
  확인(x && Object.getPrototypeOf(x) === Object.prototype && Object.keys(x).length === 키.length && 키.every(k => Object.hasOwn(x, k)));
}
function 날짜(s) {
  확인(typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s));
  const t = Date.parse(s);
  확인(Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s);
  return t;
}
const 수 = v => Number.isSafeInteger(v) && v >= 0;
const 누계 = ['7일확인', '7일사용', '30일확인', '30일반복'];
const 칸 = ['쪽', '시작', '마감', '참여', ...누계, '비교'];

function 추적(대상, 확인수, 사용, 경과, 만기, 이전사용) {
  if (확인수 === null && 사용 === null) return null;
  확인(경과 >= 만기 && 수(대상) && 수(확인수) && 수(사용) && 사용 <= 확인수 && 확인수 <= 대상);
  return { 대상, 확인: 확인수, 사용, 미응답: 대상 - 확인수, 전일차: 수(이전사용) ? 사용 - 이전사용 : null };
}

function 건당비교(x) {
  if (x === null) return null;
  const { 기존한건: 전, 새한건: 후 } = 같은과제비교(x);
  if (!전 || !후) return null;
  return { 시도: x.기존.시도, 기존실사용: x.기존.실사용, 새실사용: x.새방식.실사용,
    기존: 전, 새방식: 후, 절감초: 전.사람초 - 후.사람초, 절감원: 전.비용원 - 후.비용원 };
}

// 한 집단의 마지막 누계만 표시한다. 어제와 그제의 확인 수 차이는 그날 발생한 이용 건수가 아니다.
export function 고객집계(x, 표, 지금ms) {
  필드(x, ['판', '자료', '근거', '관측']);
  확인(x.판 === 1 && x.자료 === '실측' && ['승인집계', '참여동의'].includes(x.근거));
  확인(Array.isArray(x.관측) && x.관측.length > 0 && x.관측.length <= 3000);
  const 오늘 = 날짜(셈.한국날(지금ms)), 최신 = new Map();
  for (const r of x.관측) {
    필드(r, 칸);
    확인(표.has(r.쪽) && 수(r.참여) && r.참여 > 0);
    확인(날짜(r.시작) <= 날짜(r.마감) && 날짜(r.마감) < 오늘);
  }
  for (const r of x.관측.slice().sort((a, b) => a.마감.localeCompare(b.마감))) {
    const { 쪽, 시작, 마감, 참여 } = r, 키 = 쪽 + 시작, 전 = 최신.get(키)?.원;
    if (전) {
      확인(전.마감 !== 마감 && 전.참여 === 참여);
      확인(누계.every(k => 전[k] === null || (수(r[k]) && 전[k] <= r[k])));
    }
    const 경과 = (날짜(마감) - 날짜(시작)) / 하루;
    const 어제 = 오늘 - 날짜(마감) === 하루;
    const 비교일 = 전 && 날짜(마감) - 날짜(전.마감) === 하루 ? 전 : null;
    const 일주일 = 추적(참여, r['7일확인'], r['7일사용'], 경과, 7, 비교일?.['7일사용']);
    const 한달 = 추적(일주일?.사용, r['30일확인'], r['30일반복'], 경과, 30, 비교일?.['30일반복']);
    const 건당 = 건당비교(r.비교);
    const 실사용 = r.비교 && { 시도: r.비교.기존.시도, 기존: r.비교.기존.실사용, 새방식: r.비교.새방식.실사용 };
    const 다음일 = !일주일?.확인 || (!일주일.사용 && 일주일.미응답) ? 7
      : 일주일.사용 && !한달?.확인 ? 30 : null;
    const 예정 = 다음일 ? new Date(날짜(시작) + 다음일 * 하루).toISOString().slice(0, 10) : null;
    최신.set(키, { 원: r, 값: { 쪽, 담당: 표.get(쪽).담당, 시작, 마감, 참여, 경과, 어제, 지연일: (오늘 - 날짜(마감)) / 하루 - 1,
      일주일, 한달, 실사용, 건당, 비교불가: r.비교 !== null && !건당, 다음: 다음일 ? 다음일 + '일' : null,
      예정, 확인필요: 예정 !== null && 날짜(예정) < 오늘, 기한경과일: 예정 ? (오늘 - 날짜(예정)) / 하루 : null } });
  }
  return [...최신.values()].map(x => x.값).sort((a, b) => b.마감.localeCompare(a.마감) ||
    b.시작.localeCompare(a.시작) || a.쪽.localeCompare(b.쪽));
}

// 시험용 행동은 집계기 메모리 안에만 존재한다. 송신 성공이나 고객 반응으로 해석하지 않는다.
export function 수신진단(요약, 행동목록, 지금ms) {
  const 결과 = new Map(), 범위 = 요약?.범위, 승인 = 요약?.행동수집범위, 행동 = 요약?.행동;
  const 기준 = Date.parse(행동?.받은때);
  const 점검 = 원인 => new Map(Object.keys(행동목록).map(p => [p, 원인]));
  if (!Number.isFinite(기준) || 기준 > 지금ms || 지금ms - 기준 > 2 * 하루 || 행동?.상태 !== '됨') return 점검('수신 확인');
  if (!Array.isArray(범위?.retiredMeasured) || 범위.retiredMeasured.some(r => !r?.path) || !Array.isArray(범위?.measured) || !Array.isArray(승인?.measured) || 승인.받은때 !== 행동.받은때 ||
      !범위도구.유효행동하한(승인.하한, 승인.받은때) || 범위.상태 !== '공개본 확인' ||
      !Number.isFinite(Date.parse(범위.확인때)) || Date.parse(범위.확인때) > 지금ms ||
      지금ms - Date.parse(범위.확인때) > 2 * 하루) return 점검('공개 범위 재확인');
  const 시각 = new Date(기준).toISOString(), 행동하한 = new Map(Object.entries(승인.하한).map(([p, s]) => [p, Date.parse(s)]));
  const 가상 = [];
  for (const [쪽, 이름] of Object.entries(행동목록)) {
    if (!범위.measured.includes(쪽) || !승인.measured.includes(쪽)) 결과.set(쪽, '집계 범위 누락');
    else if (!Array.isArray(행동.화면별) || 행동.화면별.filter(x => x?.쪽 === 쪽).length !== 1 ||
      !행동.화면별.find(x => x?.쪽 === 쪽)?.날마다?.some?.(r => r?.날 === 셈.한국날(기준))) 결과.set(쪽, '집계 행 확인');
    else if (!Array.isArray(이름) || !이름.length) 결과.set(쪽, '행동 이름 확인');
    else for (const 이름값 of 이름) 가상.push({ 타임스탬프: 시각, 기록: JSON.stringify({ 판: 'action-v1', 쪽, 행동: 이름값 }) });
  }
  const 판독 = 셈.방문줄들(가상, 540, { 세는쪽: 승인.measured, 행동하한 });
  const 집계 = 셈.화면별행동(판독, 범위, [], 기준, 행동하한, {});
  for (const [쪽, 이름] of Object.entries(행동목록)) {
    if (결과.has(쪽)) continue;
    const r = 집계.find(x => x.쪽 === 쪽)?.날마다.at(-1);
    // 솔리오의 단계별 행동은 각각 확인하되 대표 행동은 상담 경로 선택 한 번이다.
    const 솔리오 = ['/shift/solio/', '/en/shift/'].includes(쪽) && 이름.includes('solio_view');
    // 대표 행동이 정해진 화면은 그 하나만 핵심 행동으로 센다.
    const 기대 = Object.hasOwn(셈.대표행동, 쪽) ? Number(이름.includes(셈.대표행동[쪽])) : 솔리오 ? Number(이름.includes('solio_contact')) : 이름.length;
    결과.set(쪽, 기대 > 0 && r?.핵심행동 === 기대 && 이름.every(k => r.행동별?.[k] === 1) ? '집계 시험 통과' : '집계 시험 실패');
  }
  return 결과;
}

// 지적 문장은 판정이나 지시가 아니다. 검수에서 반영된 유형에 대응하는 고정된 시험만 고른다.
const 기준들 = [
  ['파일 경로', /심볼릭|심링크|symlink|링크 경유|정션|대소문자.{0,24}(경로|사본|폴더|파일|디렉터리)|경로 구분자|역슬래시/i,
    '파일을 읽거나 쓸 때 대소문자와 연결 폴더를 바꿔 같은 파일을 두 번 처리하거나 다른 파일을 덮는지 확인한다.'],
  ['경합과 중단', /원자적|동시 실행|경쟁 조건|잠금 (?:전|밖|없이|후)|(?:^|\s)락을 |TOCTOU/i,
    '저장 중 두 번째 실행과 강제 중단을 시험해 먼저 쓴 결과가 보존되는지 확인한다.'],
  ['중복 처리', /재실행|두 번 (?:세|집계|기록|더|보)|중복(?:으로| (?:집계|실행|반영|등록|발행|전송|생성|처리|계상))/,
    '같은 입력을 두 번 주고 결과가 한 번만 생기는지 확인한다.'],
  ['날짜와 시각', /시간대|자정|시차|\bUTC\b|\bKST\b|미래 시각/i,
    '한국 자정 직전과 직후, 같은 순간의 다른 시간대 표기, 달력에 없는 날짜를 시험한다.'],
  ['수치 경계', /반올림|소수점(?! 초)|절삭|경계값|이상과 초과/,
    '기준값과 바로 앞뒤의 원래 수치로 판정하고, 표시할 때만 반올림하는지 확인한다.'],
  ['응답 지연', /타임아웃|시간 초과|timeout/i,
    '정상 완료 직전과 직후에 시간 제한을 걸어 완료된 일이 실패나 중복으로 남지 않는지 확인한다.'],
];

export function 작은파일(파일, 한도) {
  const st = fs.lstatSync(파일);
  확인(st.isFile() && st.size <= 한도);
  return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, ''));
}
const 빈검수 = 상태 => ({ 상태, 읽은묶음: 0, 보관묶음: 0, 중복: 0, 보관오류: 0, 작업수: 0, 제외: 0, 첫시험: [] });

// 자동 정리의 날짜는 이동일이다. 기간 판정에는 아래에서 묶음의 실제 생성 시각을 쓴다.
function 검수자리(폴더, 대기, 시작, 지금ms, 결과) {
  const 원본 = fs.lstatSync(폴더, { throwIfNoEntry: false });
  if (원본) 확인(원본.isDirectory());
  const 목록 = [];
  for (const 곳 of 대기) {
    try {
      const st = fs.lstatSync(곳, { throwIfNoEntry: false });
      if (!st) {
        // 한 번도 사용하지 않은 폴더는 비어 있을 수 있지만, 드라이브 자체가 없으면 누락을 알린다.
        확인(fs.existsSync(path.parse(곳).root));
        continue;
      }
      확인(st.isDirectory());
      // 최근 날짜부터 확인한다. 날짜, 검수, 묶음, 파일 중 어느 단계에서도 링크를 따르지 않는다.
      for (let ms = 지금ms, i = 0; i < 28 && 셈.한국날(ms) >= 시작; i++, ms -= 하루) {
        const 날 = path.join(곳, 셈.한국날(ms).replaceAll('-', ''));
        try {
          const 날짜 = fs.lstatSync(날, { throwIfNoEntry: false });
          if (!날짜) continue;
          확인(날짜.isDirectory());
          const 위치 = path.join(날, '검수');
          const 방 = fs.lstatSync(위치, { throwIfNoEntry: false });
          if (!방) continue;
          확인(방.isDirectory());
          목록.push({ 폴더: 위치, 보관: true, ms });
        } catch { 결과.보관오류++; }
      }
    } catch { 결과.보관오류++; }
  }
  목록.sort((a, b) => b.ms - a.ms);
  if (원본) 목록.unshift({ 폴더, 보관: false });
  // 새 검수(tools/검수.mjs)의 기록은 옛 폴더 옆 「깨보기」에 있다.
  const 새자리 = path.join(path.dirname(폴더), 새기록방);
  if (fs.lstatSync(새자리, { throwIfNoEntry: false })?.isDirectory()) 목록.unshift({ 폴더: 새자리, 보관: false, 새것: true });
  return 목록;
}

const 새기록방 = '깨보기';
const 새기록인가 = 폴더 => path.basename(폴더) === 새기록방;
/** 검수 하나의 지적. 새 검수에서는 고쳐서 시험이 초록이 된 흠이 반영한 지적이다. */
function 지적표읽기(위치) {
  if (!새기록인가(path.dirname(위치))) return 작은파일(path.join(위치, '지적표.json'), 512 * 1024);
  const g = 작은파일(path.join(위치, '기록.json'), 1024 * 1024);
  return { 이름: g.이름, 지적: g.지적.map(f => ({ 문제: f.제목, 등급: 'P1', 처리: f.상태 === '고침' ? '반영' : '' })) };
}

export function 반복확인(폴더, 장목록, 시작, 지금ms, 이력, 대기 = [], 조회ms = 지금ms) {
  const 결과 = 빈검수('정상'), 작업 = new Set(), 기록 = 기준들.map(() => new Map());
  const 정렬 = [...장목록].sort((a, b) => b.length - a.length);
  const 후보 = new Map();
  const 소문자 = s => s.toLowerCase(); // 새 검수의 이름은 소문자로만 적는다
  const 작업찾기 = 이름 => 정렬.find(k => 소문자(이름) === 소문자('origin-' + k) || 소문자(이름).startsWith(소문자('origin-' + k + '-')));
  for (const 자리 of 검수자리(폴더, 대기, 시작, 조회ms, 결과)) {
    let 목록;
    try {
      목록 = fs.readdirSync(자리.폴더, { withFileTypes: true });
    } catch (e) {
      if (!자리.보관) throw e;
      결과.보관오류++; continue;
    }
    for (const d of 목록) {
      if (d.isFile() || !d.name.startsWith('origin-') || d.name.endsWith('.옮기는중')) continue;
      if (!작업찾기(d.name) && !(자리.보관 && 작업찾기(d.name.replace(/(?:__\d+)+$/, '')))) continue;
      try {
        const 위치 = path.join(자리.폴더, d.name);
        확인(d.isDirectory() && fs.lstatSync(위치).isDirectory());
        const 새것 = 새기록인가(자리.폴더), 묶음 = 작은파일(path.join(위치, 새것 ? '기록.json' : '묶음.json'), 1024 * 1024);
        const ms = Date.parse(묶음.만든때), 이름 = 묶음.이름;
        확인((새것 || 묶음.도구 === 'tools/검수묶음.mjs') && typeof 이름 === 'string' && Number.isFinite(ms));
        확인(이름 === d.name || (자리.보관 && d.name.startsWith(이름) && /^(?:__\d+)+$/.test(d.name.slice(이름.length))));
        const id = 작업찾기(이름);
        확인(id);
        if (ms > 지금ms || 셈.한국날(ms) < 시작) continue;
        // 공용 원본부터 넣어 보관 사본이 최신 처리 결과를 덮거나 읽기 한도를 차지하지 않게 한다.
        if (후보.has(이름)) { 결과.중복++; continue; }
        후보.set(이름, { 이름, id, 위치, ms, 보관: 자리.보관 });
      } catch { 결과.제외++; }
    }
  }
  const 최신 = [...후보.values()].sort((a, b) => b.ms - a.ms || b.이름.localeCompare(a.이름));
  결과.제외 += Math.max(0, 최신.length - 160);
  for (const { 이름, id, 위치, ms, 보관 } of 최신.slice(0, 160)) {
    try {
      const 표 = 지적표읽기(위치);
      확인(표.이름 === 이름 && Array.isArray(표.지적) && 표.지적.every(i => i && typeof i.문제 === 'string'));
      결과.읽은묶음++;
      if (보관) 결과.보관묶음++;
      작업.add(id);
      // 유형과 시각, 미리 정한 단서만 같은 실행에 넘긴다. 지적 원문은 저장하지 않는다.
      if (이력 && !이력.has(id)) 이력.set(id, { 최초: ms, 유형: new Map() });
      if (이력) 이력.get(id).최초 = Math.min(ms, 이력.get(id).최초);
      if (이력) 관련지적(표.지적,ms,이력.get(id));
      const 묶음유형 = new Set();
      for (const i of 표.지적) {
        if (i.처리 !== '반영' || !/^P[0123]$/.test(i.등급)) continue;
        기준들.forEach(([유형, 패턴], n) => {
          if (!패턴.test(i.문제)) return;
          기록[n].set(id, Math.max(ms, 기록[n].get(id) || 0));
          if (이력) {
            const 기록일 = 이력.get(id).유형;
            단서추가(이력.get(id), 유형, i.문제);
            기록일.set(유형, Math.min(ms, 기록일.get(유형) ?? ms));
            // 최초 시각은 기존 분석용이다. 같은 검수에서 여러 번 나온 지적은 한 번만 센다.
            if (!묶음유형.has(유형)) {
              묶음유형.add(유형);
              const 시점 = 이력.get(id).유형시각 ??= new Map();
              if (!시점.has(유형)) 시점.set(유형, []);
              시점.get(유형).push(ms);
            }
          }
        });
      }
    } catch { 결과.제외++; }
  }
  결과.작업수 = 작업.size;
  if (결과.제외 || 결과.보관오류) 결과.상태 = '일부 제외';
  else if (!결과.읽은묶음) 결과.상태 = '자료 없음';
  기준들.forEach(([유형, , 시험], n) => {
    const 집합 = 기록[n];
    if (집합.size > 1) 결과.첫시험.push({ 유형, 작업수: 집합.size, 최근: 셈.한국날(Math.max(...집합.values())), 시험 });
  });
  결과.첫시험.sort((a, b) => b.작업수 - a.작업수 || b.최근.localeCompare(a.최근));
  return 결과;
}

// 자발적으로 전달받은 후기의 승인 집계만 입력한다. 체험 횟수, 7일 사용과 30일 반복에는 더하지 않는다.
const 체험이름 = new Map([['solio', '솔리오 주문 응대'], ['artist', '아티스트 연작'],
  ['gift', '한글 이름 선물'], ['hotel', '호텔 응대 실습']]);

export function 후기집계(자료, 지금ms) {
  필드(자료, ['판', '집단']);
  확인(자료.판 === 1 && Array.isArray(자료.집단) && 자료.집단.length <= 5000);
  const 오늘 = 날짜(셈.한국날(지금ms)), 본것 = new Set(), 최신 = new Map();
  for (const 행 of 자료.집단) {
    필드(행, ['종류', '시작', '마감', '대상', '응답']);
    const { 종류, 시작, 마감, 대상, 응답 } = 행;
    const 키 = 종류 + '/' + 시작;
    확인(체험이름.has(종류) && 날짜(시작) <= 날짜(마감) && 날짜(마감) < 오늘 && !본것.has(키));
    본것.add(키);
    확인(수(대상) && 대상 > 0 && 대상 <= 1000000 && 응답 && Object.getPrototypeOf(응답) === Object.prototype);
    const 순간 = { A: 0, B: 0, N: 0 }, 이후 = { Y: 0, N: 0, X: 0, U: 0 };
    let 응답수 = 0, 함께 = 0;
    for (const [코드, 인원] of Object.entries(응답)) {
      확인(/^[ABN][YNXU]$/.test(코드) && 수(인원) && 인원 <= 대상);
      응답수 += 인원;
      순간[코드[0]] += 인원;
      이후[코드[1]] += 인원;
      if (코드[0] !== 'N' && 코드[1] === 'Y') 함께 += 인원;
    }
    확인(응답수 <= 대상);
    const 앞 = 최신.get(종류);
    if (!앞 || 마감 > 앞.마감 || (마감 === 앞.마감 && 시작 > 앞.시작)) {
      최신.set(종류, { 종류, 체험: 체험이름.get(종류), 시작, 마감, 대상, 응답수, 미응답: 대상 - 응답수, 순간, 이후, 함께 });
    }
  }
  return [...최신.values()].sort((a,b) => a.종류.localeCompare(b.종류));
}

export function 후기확인(뿌리, 지금ms) {
  if (!뿌리) return { 상태: '별도 실행', 집단: [] };
  try {
    let dir = 뿌리;
    for (const name of ['.tmp', '오리진', '승인성과']) {
      dir = path.join(dir, name);
      확인(fs.lstatSync(dir).isDirectory());
    }
    const 집단 = 후기집계(작은파일(path.join(dir, '체험후기.json'), 1024 * 1024), 지금ms);
    return { 상태: 집단.length ? '확인' : '승인 후기 없음', 집단 };
  } catch (err) {
    return { 상태: err.code === 'ENOENT' ? '승인 후기 없음' : '후기 집계 점검', 집단: [] };
  }
}

// 해당 집단에서 직접 확인한 결과만 받는다. 웹 행동 횟수나 별도 후기의 합계로 교집합을 만들지 않는다.
export function 사업집계(x, 표, 지금ms) {
  필드(x, ['판', '자료', '근거', '관측']);
  확인(x.판 === 1 && x.자료 === '사업성과' && ['승인집계', '참여동의'].includes(x.근거));
  확인(Array.isArray(x.관측) && x.관측.length > 0 && x.관측.length <= 3000);
  const 오늘 = 날짜(셈.한국날(지금ms)), 본집단 = new Set();
  const 공통 = ['쪽', '시작', '마감'];
  return x.관측.map(r => {
    const { 쪽, 시작, 마감 } = r;
    const { 업무, 담당 } = 표.get(쪽) || {};
    확인(담당 && 날짜(시작) <= 날짜(마감) && 날짜(마감) < 오늘 && !본집단.has(쪽 + 시작));
    본집단.add(쪽 + 시작);
    const 집단 = { 쪽, 시작, 마감, 담당 };
    if (담당 === 'PULSE') {
      필드(r, [...공통, '문의', '유효', '첫주문', '취소', '재의뢰']);
      const { 문의, 유효, 첫주문, 취소, 재의뢰 } = r;
      확인(수(문의) && 수(유효) && 유효 <= 문의);
      확인(첫주문 === null || (수(첫주문) && 첫주문 <= 유효));
      확인(취소 === null || (수(첫주문) && 수(취소) && 취소 <= 첫주문));
      const 유지 = 취소 === null ? null : 첫주문 - 취소;
      확인(재의뢰 === null || (수(유지) && 수(재의뢰) && 재의뢰 <= 유지));
      return { ...집단, 종류: 'PULSE', 문의, 유효, 부적합: 문의 - 유효, 첫주문, 취소, 유지, 재의뢰 };
    }
    if (담당 === 'PRODUCTS' || 담당 === 'ACADEMY') {
      필드(r, [...공통, '참여', '확인', '직접완료', ...누계]);
      const { 참여, 확인: 확인수, 직접완료 } = r;
      확인(수(참여) && 참여 > 0 && 수(확인수) && 확인수 <= 참여 && 수(직접완료) && 직접완료 <= 확인수);
      const 경과 = (날짜(마감) - 날짜(시작)) / 하루;
      const 일주일 = 추적(직접완료, r['7일확인'], r['7일사용'], 경과, 7);
      const 한달 = 추적(일주일?.사용, r['30일확인'], r['30일반복'], 경과, 30);
      const 다음일 = 직접완료 && !일주일 ? 7 : 일주일?.사용 && !한달 ? 30 : null;
      const 예정 = 다음일 && new Date(날짜(시작) + 다음일 * 하루).toISOString().slice(0, 10);
      return { ...집단, 종류: 'SHIFT', 참여, 확인: 확인수, 직접완료, 미응답: 참여 - 확인수, 일주일, 한달,
        예정, 확인필요: 예정 !== null && 날짜(예정) < 오늘 };
    }
    필드(r, [...공통, '대상', '응답', '좋았음', '행동', '실행', '둘다']);
    const { 대상, 응답, 좋았음, 행동, 실행, 둘다 } = r;
    const 행동들 = { ARTIST: ['다시찾음'], CONTENTS: ['다음편', '직접사용'], LIFE: ['직접사용', '다음과제'] };
    확인(행동들[업무]?.includes(행동));
    확인([대상, 응답, 좋았음, 실행, 둘다].every(수) && 대상 > 0 && 응답 <= 대상);
    확인(둘다 <= 좋았음 && 둘다 <= 실행 && 실행 <= 응답 && 좋았음 - 둘다 <= 응답 - 실행);
    return { ...집단, 종류: 'ENTER', 대상, 응답, 미응답: 대상 - 응답, 좋았음, 행동, 실행, 둘다 };
  }).sort((a,b) => b.마감.localeCompare(a.마감) || b.시작.localeCompare(a.시작));
}

export function 사업확인(뿌리, 표, 지금ms) {
  if (!뿌리) return { 상태: '별도 실행', 집단: [] };
  try {
    let dir = 뿌리;
    for (const name of ['.tmp', '오리진', '승인성과']) {
      dir = path.join(dir, name);
      확인(fs.lstatSync(dir).isDirectory());
    }
    const 값 = 작은파일(path.join(dir, '사업성과.json'), 1024 * 1024);
    return { 상태: '확인', 집단: 사업집계(값, 표, 지금ms) };
  } catch (err) {
    return { 상태: err.code === 'ENOENT' ? '승인 자료 없음' : '사업 집계 점검', 집단: [] };
  }
}

// 검수 시각으로 기간을 나누고, 지난 기간 뒤에 보관된 묶음도 현재 위치에서 읽는다.
export function 검수위치(뿌리,시작,끝ms) {
  if (!뿌리) return [];
  const tmp=path.join(뿌리,'.tmp');
  const dir=fs.lstatSync(tmp,{throwIfNoEntry:false});
  if (!dir) return [];
  확인(dir.isDirectory());
  const 결과=빈검수('정상');
  return 검수자리(path.join(tmp,'검수'),검수대기(tmp),시작,끝ms,결과);
}
function 검수대기(tmp) {
  return process.platform === 'win32' && !process.env.NODE_TEST_CONTEXT
    && fs.existsSync(정리.기본.임시) && fs.realpathSync.native(tmp) === fs.realpathSync.native(정리.기본.임시)
    ? [정리.기본.대기, 정리.기본.먼대기] : [];
}
export function 운영반복(뿌리, 장목록, 시작, 끝ms, 이력, 조회ms = 끝ms) {
  if (!뿌리) return 빈검수('별도 실행');
  const tmp = path.join(뿌리, '.tmp');
  try {
    확인(fs.lstatSync(tmp).isDirectory());
    const 대기 = 검수대기(tmp);
    return 반복확인(path.join(tmp, '검수'), 장목록, 시작, 끝ms, 이력, 대기, 조회ms);
  } catch (e) { return 빈검수(e.code === 'ENOENT' ? '자료 없음' : '읽기 확인'); }
}

export function 운영근거(뿌리, 표, 장목록, 시작, 지금ms, 이력) {
  const 반복 = 운영반복(뿌리, 장목록, 시작, 지금ms, 이력);
  if (!뿌리) return { 집계상태: '별도 실행', 관측: [], 반복 };
  const tmp = path.join(뿌리, '.tmp');
  let 관측 = [], 집계상태 = '승인 집계 없음';
  try {
    const 기본 = path.join(tmp, '오리진'), 위치 = path.join(기본, '승인성과');
    확인([tmp, 기본, 위치].every(p => fs.lstatSync(p).isDirectory()));
    관측 = 고객집계(작은파일(path.join(위치, '실측.json'), 2 * 1024 * 1024), 표, 지금ms);
    집계상태 = '확인';
  } catch (e) { if (e.code !== 'ENOENT') 집계상태 = '승인 집계 점검'; }
  return { 집계상태, 관측, 반복 };
}

