#!/usr/bin/env node
import childProcess from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const 저장소 = fileURLToPath(new URL('../', import.meta.url));
const 판위치 = rootDir => path.join(rootDir, 'docs', '오리진', '판');
const 동기화위치 = rootDir => path.join(rootDir, '.tmp', '오리진', '매일동기화_상태.json');
const 동결시작 = '2026-12-21';
const 동결끝 = '2027-01-20';
const 동결경로 = [
  'experiences/exp-', 'experiences/synk-park/', 'experiences/synk-filter/',
  'experiences/synk-proof/', 'experiences/synk-shield/', 'experiences/synk-think/',
  'tools/media-gate-rs/',
];
const 분류규칙 = [
  ['내부_자동누적', /^chore\(|자동 누적|서버 판정|서버자동화 받기|게시결과에 적음/],
  ['내부_시험검수', /시험|테스트|CI|검수|바로올리기|공개 시험|WAL|문법 검사|관련시험|건너뛰/],
  ['내부_계정예약', /계정|한도|구독|(?<!사전)예약|오리진.*교대|오리진.*동시|agy|크레딧|키 |클로드예약/],
  ['내부_인프라', /CORTEX|Rust|워커|수집서버|일꾼|사본|락|잠금|성능|최적화|러너|운영사본/],
  ['외부_영업매출', /수주|외주|영업|책|도서|크몽|PULSE|의뢰|사전예약|판매|견적|그록|출강/],
  ['외부_제품', /솔리오|solio|모티프|아틀라스|Atlas|HANGUL|LEVEL|WORLD|PATH|몽글|유학|드라마|한국어|학교|TOPIK/],
  ['외부_콘텐츠디자인', /LAB|영상|숏폼|게시|유튜브|틱톡|페이스북|인스타|Threads|브리핑|뮤직|Suno|편성|판본|트렌드|홈|시안|디자인|아이콘|여섯 친구|마스코트|비토|유주|모루|캐릭터|바닥선/],
];

const 한국날짜 = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

function 한국오늘() {
  return 한국날짜.format(new Date());
}

function 시작일(today, days) {
  const 날짜 = new Date(today);
  날짜.setUTCDate(날짜.getUTCDate() - days + 1);
  return 날짜.toISOString().slice(0, 10);
}

function 비율(수, 전체) {
  return 전체 ? Math.round((수 / 전체) * 1000) / 10 : 0;
}

export function 분류하기(messages) {
  const 분류 = Object.fromEntries(분류규칙.map(([이름]) => [이름, 0]));
  분류.기타 = 0;
  for (const 제목 of messages) {
    const 일치 = 분류규칙.find(([, 규칙]) => 규칙.test(제목));
    분류[일치?.[0] ?? '기타']++;
  }
  const 전체 = messages.length;
  const 내부합계 = 분류.내부_자동누적 + 분류.내부_시험검수 + 분류.내부_계정예약 + 분류.내부_인프라;
  const 외부합계 = 전체 - 내부합계 - 분류.기타;
  const 내부비율 = 비율(내부합계, 전체);
  const 내부상태 = !전체 ? '자료없음' : 내부비율 > 30 ? '경고' : 내부비율 >= 20 ? '주의' : '정상';
  return { 전체, ...분류, 내부합계, 내부비율, 내부상태, 외부합계, 외부비율: 비율(외부합계, 전체) };
}

export function 동결위반찾기(entries, {
  startDate = 동결시작, endDate = 동결끝, today = 한국오늘(),
} = {}) {
  const 동결활성 = startDate <= today && today <= endDate;
  let 위반건수 = 0;
  const 위반목록 = [];
  for (const { hash, date, files } of entries) {
    if (!(startDate <= date && date <= endDate)) continue;
    const 경로 = new Set();
    for (const file of files) {
      const 이름 = file.replaceAll('\\', '/').toLowerCase();
      const 대상 = 동결경로.find(접두어 => 이름.startsWith(접두어));
      if (대상) 경로.add(대상);
    }
    if (!경로.size) continue;
    위반건수++;
    // 제목과 개별 파일명에는 원문이나 개인정보가 들어갈 수 있다.
    if (위반목록.length < 20) 위반목록.push({ hash, date, 경로: [...경로] });
  }
  return { 동결활성, 위반건수, 위반목록 };
}

function 판상태읽기(글) {
  const 메타 = 글.match(/^[ \t]*(?:[-*][ \t]*)?(?:\*\*)?상태(?:\*\*)?[ \t]*[:：][ \t]*([가-힣]+)/m);
  if (메타) return 메타[1];

  const 줄들 = 글.split(/\r?\n/);
  for (const [i, 줄] of 줄들.entries()) {
    const 행 = 줄.match(/^\s*\|\s*(?:\*\*)?상태(?:\*\*)?\s*\|\s*([가-힣]+)\s*\|\s*$/);
    if (!행 || /^\s*\|?\s*:?-+:?\s*\|/.test(줄들[i + 1] ?? '')) continue;
    return 행[1];
  }
  return '미상';
}

export function 판집계(boardDir = 판위치(저장소)) {
  const 수 = { 전체: 0, 반영됨: 0, 보류: 0, 버림: 0, 기타: 0 };
  for (const 파일 of fs.readdirSync(boardDir, { withFileTypes: true })) {
    if (!파일.isFile() || !파일.name.endsWith('.md')) continue;
    const 글 = fs.readFileSync(path.join(boardDir, 파일.name), 'utf8');
    const 상태 = 판상태읽기(글);
    수.전체++;
    수[['반영됨', '보류', '버림'].includes(상태) ? 상태 : '기타']++;
  }
  const 보류비율 = 비율(수.보류, 수.전체);
  return { ...수, 보류비율, 경고: 보류비율 > 40 };
}

export function 외부지표읽기(syncPath = 동기화위치(저장소)) {
  let 성과;
  try {
    성과 = JSON.parse(fs.readFileSync(syncPath, 'utf8'))?.반응?.성과;
  } catch {
    return {
      상태: '미확인', 미응답문의24시간: null, 총방문: null, 총행동: null,
      승인사업성과건수: null, 고객재사용건수: null, 화면수: 0,
    };
  }
  const 화면 = Array.isArray(성과?.화면) ? 성과.화면 : [];
  const 합계 = 키 => 화면.reduce((합, 행) => 합 + (Number.isFinite(행?.[키]) ? 행[키] : 0), 0);
  const 문의 = 성과?.개선?.문의?.건수;
  return {
    상태: '확인', 미응답문의24시간: Number.isFinite(문의) ? 문의 : null,
    총방문: 합계('방문'), 총행동: 합계('행동'),
    승인사업성과건수: Array.isArray(성과?.사업?.집단) ? 성과.사업.집단.length : 0,
    고객재사용건수: Array.isArray(성과?.고객) ? 성과.고객.length : 0,
    화면수: 화면.length,
  };
}

function 이력읽기(rootDir, 시작, 끝, 형식) {
  // 부분 복제본에서 누락된 객체를 원격으로 요청하지 않는다.
  return childProcess.execFileSync('git', [
    '-c', 'core.quotePath=false', 'log', '--no-color', '--no-show-signature',
    `--since=${시작}T00:00:00+09:00`, `--until=${끝}T23:59:59+09:00`, ...형식,
  ], {
    cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', GIT_OPTIONAL_LOCKS: '0' },
  });
}

function 파일이력(로그) {
  const 목록 = [];
  let 현재;
  for (const 줄 of 로그.split(/\r?\n/)) {
    const 머리 = 줄.match(/^===([a-f0-9]+)\|(\d+|\d{4}-\d{2}-\d{2})\|(.*)$/);
    if (머리) {
      const [, hash, 시각, subject] = 머리;
      const date = 시각.includes('-') ? 시각 : 한국날짜.format(new Date(Number(시각) * 1000));
      현재 = { hash, date, subject, files: [] };
      목록.push(현재);
    } else if (줄 && 현재) {
      // Git은 탭이나 따옴표를 포함한 경로 전체를 큰따옴표로 감싼다.
      현재.files.push(줄.startsWith('"') ? 줄.slice(1, -1) : 줄);
    }
  }
  return 목록;
}

export function 현실진단({
  rootDir = 저장소, days = 14, freezeDays = 7, today = 한국오늘(), gitCommits, gitFreezeEntries,
  syncPath = 동기화위치(rootDir), boardDir = 판위치(rootDir),
} = {}) {
  const 감시시작 = 시작일(today, freezeDays);
  let 커밋경고 = false, 동결경고 = false;
  if (gitCommits == null) {
    try {
      const 로그 = 이력읽기(rootDir, 시작일(today, days), today, ['--format=%s']);
      gitCommits = 로그 ? 로그.replace(/\r?\n$/, '').split(/\r?\n/) : [];
    } catch {
      커밋경고 = true;
      gitCommits = [];
    }
  }
  if (gitFreezeEntries == null) {
    gitFreezeEntries = [];
    if (감시시작 <= 동결끝 && today >= 동결시작) {
      try {
        const 로그 = 이력읽기(rootDir, 감시시작 < 동결시작 ? 동결시작 : 감시시작,
          today > 동결끝 ? 동결끝 : today,
          ['--name-only', '--pretty=format:===%h|%ct|%s', '--no-renames']);
        gitFreezeEntries = 파일이력(로그);
      } catch {
        동결경고 = true;
      }
    }
  }
  let 판;
  try {
    판 = 판집계(boardDir);
  } catch {
    판 = null;
  }
  const 최근 = gitFreezeEntries.filter(({ date }) => 감시시작 <= date && date <= today);
  return {
    기준일: today, 일수: days, 동결일수: freezeDays,
    커밋: 분류하기(gitCommits), 동결: 동결위반찾기(최근, { today }),
    판, 외부지표: 외부지표읽기(syncPath),
    git경고: 커밋경고 || 동결경고, 커밋경고, 동결경고,
  };
}

export function 글로꾸미기(report) {
  const { 기준일, 일수, 동결일수, 커밋, 동결, 판, 외부지표: 시장, 커밋경고, 동결경고 } = report;
  const 줄 = [
    `SYNK 경영 현실 점검 (기준일 ${기준일}, 최근 ${일수}일)`,
    '', `1) 투입 에너지 비율 [${커밋.내부상태}]`,
  ];
  if (커밋경고) 줄.push('Git 이력을 읽지 못해 비율을 계산할 수 없습니다.');
  else if (!커밋.전체) 줄.push('이 기간에 집계할 커밋이 없습니다.');
  else 줄.push(
    `커밋 ${커밋.전체}건 중 내부 배관 ${커밋.내부합계}건(${커밋.내부비율}%), 외부 가치 ${커밋.외부합계}건(${커밋.외부비율}%), 기타 ${커밋.기타}건`,
    `내부 작업은 자동 누적 ${커밋.내부_자동누적}건, 시험과 검수 ${커밋.내부_시험검수}건, 계정과 예약 ${커밋.내부_계정예약}건, 인프라 ${커밋.내부_인프라}건입니다.`,
  );

  줄.push('', `2) 30일 동결 감시 [${동결.동결활성 ? '활성' : '비활성'}]`,
    `최근 ${동결일수}일 동결 경로 위반 ${동결경고 ? '미확인' : 동결.위반건수 + '건'}`);
  for (const { hash, date, 경로 } of 동결.위반목록) 줄.push(`  ${date}  ${hash}  ${경로.join(', ')}`);
  if (동결.위반건수 > 동결.위반목록.length) 줄.push('위반 목록은 20건까지 표시합니다.');

  줄.push('', '3) 오리진 판 상태');
  줄.push(판
    ? `전체 ${판.전체}건 중 반영됨 ${판.반영됨}건, 보류 ${판.보류}건, 버림 ${판.버림}건, 기타 ${판.기타}건 (보류 비율 ${판.보류비율}%${판.경고 ? ', 경고' : ''})`
    : '오리진 판을 읽지 못했습니다.');

  const 표시 = (값, 단위) => 값 == null ? '미확인' : 값 + 단위;
  줄.push('', '4) 외부 시장 지표',
    `24시간 초과 미응답 문의 ${표시(시장.미응답문의24시간, '건')}`,
    `공개 화면 총 방문 ${표시(시장.총방문, '회')}, 총 행동 ${표시(시장.총행동, '회')}`,
    `승인 사업 성과 ${표시(시장.승인사업성과건수, '건')}, 고객 재사용 ${표시(시장.고객재사용건수, '건')}`);

  const 행동 = [];
  if (시장.미응답문의24시간 > 0) 행동.push(`24시간 넘게 기다린 문의 ${시장.미응답문의24시간}건에 먼저 답하세요.`);
  if (동결.위반건수) 행동.push(동결.동결활성
    ? '동결 경로의 추가 작업을 멈추고 위반 커밋을 확인하세요.'
    : '동결 기간에 발생한 위반 커밋을 확인하세요.');
  if (커밋경고 || 동결경고) 행동.push('로컬 Git 이력을 읽을 수 있는지 확인하세요.');
  if (커밋.내부상태 === '경고') 행동.push('내부 작업이 30%를 넘었습니다. 오늘은 고객에게 보여 줄 결과물 한 건을 먼저 마치세요.');
  if (커밋.내부상태 === '주의') 행동.push('새 내부 작업을 시작하기 전에 고객에게 필요한 일인지 확인하세요.');
  if (!판) 행동.push('오리진 판 폴더와 파일을 확인하세요.');
  if (판?.경고) 행동.push('보류 비율이 40%를 넘었습니다. 보류한 일 중 오늘 다시 시작할 한 건을 고르세요.');
  if (시장.상태 === '미확인') 행동.push('매일동기화 상태 파일을 확인해 외부 시장 지표를 복구하세요.');
  else {
    if (!시장.총방문) 행동.push('방문 기록이 없습니다. 공개 화면의 유입 경로와 집계 상태를 확인하세요.');
    else if (!시장.총행동) 행동.push('방문 후 행동이 없습니다. 공개 화면에서 다음 단계로 넘어가는 과정을 확인하세요.');
    if (!시장.승인사업성과건수) 행동.push('승인된 사업 성과가 없습니다. 진행 중인 제안의 결과를 확인하세요.');
    if (!시장.고객재사용건수) 행동.push('고객 재사용 기록이 없습니다. 첫 사용 뒤 다시 찾는 고객이 있는지 확인하세요.');
  }
  줄.push('', '5) 오늘 우선 행동', ...행동.map(내용 => `- ${내용}`));
  if (!행동.length) 줄.push('현재 지표에서 먼저 조치할 경고는 없습니다.');
  return 줄.join('\n');
}

const 도움말 = `사용법  node tools/경영현실점검.mjs [옵션]
  --일수 N        커밋을 집계할 일수 (1~90, 기본 14)
  --동결일수 N    동결 경로를 확인할 일수 (1~90, 기본 7)
  --기준일 날짜   YYYY-MM-DD (기본 한국 날짜, 기준일 포함)
  --json          JSON으로 출력
  --도움말, -h    사용법 표시`;

function 일수확인(옵션, 값) {
  if (!/^\d+$/.test(값) || Number(값) < 1 || Number(값) > 90) {
    throw Error(`--${옵션} 값은 1~90 사이의 정수여야 합니다.`);
  }
  return Number(값);
}

function 옵션읽기() {
  let 값;
  try {
    값 = parseArgs({ options: {
      일수: { type: 'string', default: '14' }, 동결일수: { type: 'string', default: '7' },
      기준일: { type: 'string' }, json: { type: 'boolean' }, 도움말: { type: 'boolean', short: 'h' },
    } }).values;
  } catch {
    throw Error('옵션과 값을 확인하세요. --도움말로 사용법을 볼 수 있습니다.');
  }
  if (값.도움말) return { help: true };
  const today = 값.기준일 ?? 한국오늘();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !Number.isFinite(Date.parse(today)) ||
      new Date(today).toISOString().slice(0, 10) !== today) {
    throw Error('--기준일 값은 YYYY-MM-DD 형식의 유효한 날짜여야 합니다.');
  }
  return { today, days: 일수확인('일수', 값.일수), freezeDays: 일수확인('동결일수', 값.동결일수), json: 값.json };
}

function 실행() {
  let 옵션;
  try {
    옵션 = 옵션읽기();
  } catch (오류) {
    console.error(오류.message);
    process.exitCode = 2;
    return;
  }
  if (옵션.help) return console.log(도움말);
  const 보고 = 현실진단(옵션);
  console.log(옵션.json ? JSON.stringify(보고, null, 2) : 글로꾸미기(보고));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) 실행();
