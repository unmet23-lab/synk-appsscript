#!/usr/bin/env node
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const 저장소 = fileURLToPath(new URL('../', import.meta.url));
const 판위치 = rootDir => path.join(rootDir, 'docs', '오리진', '판');
const 동기화위치 = rootDir => path.join(rootDir, '.tmp', '오리진', '매일동기화_상태.json');
const 보관함 = path.join(os.homedir(), 'Documents', 'SYNK-보관함');
const 동결시작 = '2026-12-21';
const 동결끝 = '2027-01-20';
const 동결경로 = [
  'experiences/exp-', 'experiences/synk-park/', 'experiences/synk-filter/',
  'experiences/synk-proof/', 'experiences/synk-shield/', 'experiences/synk-think/',
  'tools/media-gate-rs/',
];
const 목표인원 = 5;
const 자동제목 = /^chore\(|자동 누적|서버 판정|서버자동화 받기|게시결과에 적음/;
// 제목의 낱말이 아니라 고친 파일로 가른다. 여러 곳을 함께 고친 커밋은 위에 있는 이름 하나로만 센다.
const 파일자리 = [
  ['제품', /^(?:desktop\/(?!tests\/|tools\/)|experiences\/|packages\/|atlas\/|strata\/|docs\/마케팅\/온라인마케팅지도\/engagement\/|Code\.js$|엔진_)/],
  ['콘텐츠', /^docs\/(?:마케팅|홍보물|발표물|SHIFT|캐릭터|디자인)\//],
  ['도구와시험', /^(?!docs\/)(?!.*\.md$)/],
  ['기록만', /^/],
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

function 날수차(앞, 뒤) {
  return Math.round((Date.parse(뒤) - Date.parse(앞)) / 86400000);
}

export function 분류하기(entries) {
  const 건수 = Object.fromEntries(파일자리.map(([이름]) => [이름, 0]));
  let 자동기록 = 0, 합침 = 0;
  for (const { subject, files } of entries) {
    if (!files.length) 합침++;
    else if (자동제목.test(subject)) 자동기록++;
    else 건수[파일자리.find(([, 자리]) => files.some(파일 => 자리.test(파일.replaceAll('\\', '/'))))[0]]++;
  }
  const 전체 = entries.length - 자동기록 - 합침;
  // 손님에게 닿지 않는 일은 도구와 시험, 그리고 기록만 고친 일이다. 상한 30%는 이 둘을 합쳐 잰다.
  const 내부비율 = 비율(건수.도구와시험 + 건수.기록만, 전체);
  return {
    전체, ...건수, 자동기록, 합침,
    제품비율: 비율(건수.제품, 전체), 콘텐츠비율: 비율(건수.콘텐츠, 전체),
    도구비율: 비율(건수.도구와시험, 전체), 기록비율: 비율(건수.기록만, 전체), 내부비율,
    내부상태: !전체 ? '자료없음' : 내부비율 > 30 ? '경고' : 내부비율 >= 20 ? '주의' : '정상',
  };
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
    고객재사용건수: Array.isArray(성과?.고객) ? 성과.고객.length : null,
    화면수: 화면.length,
  };
}

function 읽기(파일) {
  try {
    return fs.readFileSync(파일, 'utf8');
  } catch {
    return null;
  }
}

function 자료읽기(파일) {
  try {
    return JSON.parse(읽기(파일));
  } catch {
    return null;
  }
}

// 비공개 보관함에서 수만 센다. 기관 이름, 주소, 거래 내용은 돌려주지 않는다.
export function 바깥읽기({ vaultDir = 보관함, today = 한국오늘() } = {}) {
  const 곳들 = Object.values(자료읽기(path.join(vaultDir, '영업', '원장.json'))?.entries ?? {});
  const 보낸날 = 곳들.map(곳 => 곳?.lastSentAt).filter(Boolean).map(때 => 한국날짜.format(new Date(때)));
  const 분들 = 자료읽기(path.join(vaultDir, '영업', '써보신분.json'));
  const 장부 = 읽기(path.join(vaultDir, '돈장부', '매출', '매출 현황.txt')) ?? '';
  const [, 장부달, 점검때] = 장부.match(/^SYNK 매출과 입금\s+(\d{4}-\d{2})\s+점검 (\S+ \S+)/) ?? [];
  const 매출건수 = 장부.match(/^매출 등록 확인\s+\S+ 매출 (\d+)건/m)?.[1];
  const 이달 = 장부.split(/^이번 달에 남은 돈.*$/m)[1]?.split(/^입금 기준은/m)[0] ?? '';
  const 입금 = [...이달.matchAll(/^([A-Z]{3})\b[^]*?^\s+순입금 (\S+)/gm)].map(([, 통화, 값]) => ({ 통화, 값 }));
  const 시작마감 = 시작일(동결끝, 8);
  return {
    입금: 장부달 === today.slice(0, 7) && 점검때 ? { 점검때, 매출건수: 매출건수 == null ? null : Number(매출건수), 값: 입금 } : null,
    연락: 곳들.length ? {
      찾은곳: 곳들.length, 보낸곳: 보낸날.length,
      최근7일: 보낸날.filter(날 => 시작일(today, 7) <= 날 && 날 <= today).length,
    } : null,
    써보신분: {
      시작: Array.isArray(분들) ? 분들.filter(분 => 분?.시작 && 분.시작 <= today).length : 0,
      이레채움: Array.isArray(분들) ? 분들.filter(분 => 분?.이레째 === true).length : 0,
      목표: 목표인원, 시작마감, 남은날: 날수차(today, 시작마감),
    },
  };
}

function 이력읽기(rootDir, 시작, 끝) {
  // 부분 복제본에서 누락된 객체를 원격으로 요청하지 않는다.
  return childProcess.execFileSync('git', [
    '-c', 'core.quotePath=false', 'log', '--no-color', '--no-show-signature',
    `--since=${시작}T00:00:00+09:00`, `--until=${끝}T23:59:59+09:00`,
    '--name-only', '--no-renames', '--pretty=format:===%h|%ct|%s',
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
  rootDir = 저장소, days, freezeDays = 7, today = 한국오늘(), gitEntries,
  syncPath = 동기화위치(rootDir), boardDir = 판위치(rootDir), vaultDir = 보관함,
} = {}) {
  // 기간을 따로 주지 않으면 최근 14일을 보되, 동결을 선언하기 전의 일은 섞지 않는다.
  const 최근시작 = 시작일(today, days ?? 14);
  const 셈시작 = days == null && today >= 동결시작 && 최근시작 < 동결시작 ? 동결시작 : 최근시작;
  const 감시시작 = 시작일(today, freezeDays);
  let git경고 = false;
  if (gitEntries == null) {
    try {
      gitEntries = 파일이력(이력읽기(rootDir, 셈시작 < 감시시작 ? 셈시작 : 감시시작, today));
    } catch {
      git경고 = true;
      gitEntries = [];
    }
  }
  const 사이 = 시작 => gitEntries.filter(({ date }) => 시작 <= date && date <= today);
  let 판;
  try {
    판 = 판집계(boardDir);
  } catch {
    판 = null;
  }
  return {
    기준일: today, 셈시작, 동결일수: freezeDays,
    바깥: 바깥읽기({ vaultDir, today }), 커밋: 분류하기(사이(셈시작)),
    동결: 동결위반찾기(사이(감시시작), { today }), 판, 외부지표: 외부지표읽기(syncPath), git경고,
  };
}

function 말로날짜(날) {
  const [, 달, 일] = 날.split('-').map(Number);
  return `${달}월 ${일}일`;
}

export function 글로꾸미기(report) {
  const { 기준일, 셈시작, 동결일수, 바깥, 커밋, 동결, 판, 외부지표: 시장, git경고 } = report;
  const 표시 = (값, 단위) => 값 == null ? '모름' : 값 + 단위;
  const { 입금, 연락, 써보신분: 분 } = 바깥;
  const 줄 = [`SYNK 경영 현실 점검 (기준일 ${기준일})`, '', '1) 바깥에서 일어난 일'];
  줄.push(입금
    ? `이번 달 장부에 적힌 매출 ${표시(입금.매출건수, '건')}, 입금 ${입금.값.map(({ 통화, 값 }) => `${값} ${통화}`).join(', ') || '없음'} (${입금.점검때} 장부)`
    : '이번 달 매출과 입금 모름 (매출 장부를 읽지 못했습니다)');
  줄.push(연락
    ? `첫 연락 최근 7일 ${연락.최근7일}곳, 지금까지 ${연락.보낸곳}곳 (찾아 둔 곳 ${연락.찾은곳}곳)`
    : '첫 연락 모름 (영업 원장을 읽지 못했습니다)');
  줄.push(`이레 써 보신 바깥 분 ${분.이레채움}명, 시작하신 분 ${분.시작}명 (목표 ${분.목표}명)`,
    `24시간 넘게 기다린 문의 ${표시(시장.미응답문의24시간, '건')}`);

  줄.push('', `2) 힘이 들어간 곳 [안쪽 일 ${커밋.내부비율}%, ${커밋.내부상태}]`);
  if (git경고) 줄.push('Git 이력을 읽지 못해 비율을 계산할 수 없습니다.');
  else if (!커밋.전체) 줄.push('이 기간에 집계할 커밋이 없습니다.');
  else 줄.push(
    `${말로날짜(셈시작)}부터 ${커밋.전체}건: 손님이 쓰는 제품 ${커밋.제품}건(${커밋.제품비율}%), 콘텐츠 ${커밋.콘텐츠}건(${커밋.콘텐츠비율}%), 도구와 시험 ${커밋.도구와시험}건(${커밋.도구비율}%), 기록만 ${커밋.기록만}건(${커밋.기록비율}%)`,
    '안쪽 일은 도구와 시험, 기록만 고친 일을 합친 것이고 상한은 30%입니다.',
    `기계가 남긴 기록 ${커밋.자동기록}건과 합친 커밋 ${커밋.합침}건은 뺐습니다.`,
  );

  줄.push('', `3) 30일 동결 감시 [${동결.동결활성 ? '활성' : '비활성'}]`,
    `최근 ${동결일수}일 동결 경로 위반 ${git경고 ? '모름' : 동결.위반건수 + '건'}`);
  for (const { hash, date, 경로 } of 동결.위반목록) 줄.push(`  ${date}  ${hash}  ${경로.join(', ')}`);
  if (동결.위반건수 > 동결.위반목록.length) 줄.push('위반 목록은 20건까지 표시합니다.');

  줄.push('', '4) 오리진 판 상태');
  줄.push(판
    ? `전체 ${판.전체}건 중 반영됨 ${판.반영됨}건, 보류 ${판.보류}건, 버림 ${판.버림}건, 기타 ${판.기타}건 (보류 비율 ${판.보류비율}%${판.경고 ? ', 경고' : ''})`
    : '오리진 판을 읽지 못했습니다.');

  줄.push('', '5) 최근 고친 화면의 반응',
    `최근 고친 화면 ${시장.화면수}쪽의 방문 ${표시(시장.총방문, '회')}, 행동 ${표시(시장.총행동, '회')} (사이트 전체 숫자가 아닙니다)`,
    `승인 사업 성과 ${표시(시장.승인사업성과건수, '건')}, 고객 재사용 ${표시(시장.고객재사용건수, '건')}`);

  const 행동 = [];
  if (시장.미응답문의24시간 > 0) 행동.push(`24시간 넘게 기다린 문의 ${시장.미응답문의24시간}건에 먼저 답하세요.`);
  if (동결.동결활성 && 분.시작 < 분.목표) 행동.push(분.남은날 >= 0
    ? `바깥 분 ${분.목표 - 분.시작}명이 ${말로날짜(분.시작마감)}까지 써 보기 시작하셔야 ${말로날짜(동결끝)}에 이레를 채웁니다. ${분.남은날}일 남았습니다.`
    : `${말로날짜(분.시작마감)}이 지나 ${말로날짜(동결끝)}까지 다섯 분의 이레를 채울 수 없습니다. 판단 날을 다시 정하세요.`);
  if (동결.위반건수) 행동.push(동결.동결활성
    ? '동결 경로의 추가 작업을 멈추고 위반 커밋을 확인하세요.'
    : '동결 기간에 발생한 위반 커밋을 확인하세요.');
  if (git경고) 행동.push('로컬 Git 이력을 읽을 수 있는지 확인하세요.');
  if (커밋.내부상태 === '경고') 행동.push('손님에게 닿지 않는 안쪽 일이 30%를 넘었습니다. 오늘은 고객에게 보여 줄 결과물 한 건을 먼저 마치세요.');
  if (커밋.내부상태 === '주의') 행동.push('새 도구를 시작하기 전에 고객에게 필요한 일인지 확인하세요.');
  if (커밋.기록만 > 커밋.제품) 행동.push(`기록만 고친 일이 제품을 고친 일보다 ${커밋.기록만 - 커밋.제품}건 많습니다. 기록은 일을 올릴 때 한 번에 묶으세요.`);
  if (!판) 행동.push('오리진 판 폴더와 파일을 확인하세요.');
  if (판?.경고) 행동.push('보류 비율이 40%를 넘었습니다. 보류한 일 중 오늘 다시 시작할 한 건을 고르세요.');
  if (시장.상태 === '미확인') 행동.push('매일동기화 상태 파일을 확인해 화면 반응을 다시 읽게 하세요.');
  else {
    if (!시장.총방문) 행동.push('최근 고친 화면에 방문이 없습니다. 들어오는 길과 집계 상태를 확인하세요.');
    else if (!시장.총행동) 행동.push('방문 뒤 행동이 없습니다. 고친 화면에서 다음 단계로 넘어가는 자리를 확인하세요.');
    if (!시장.승인사업성과건수) 행동.push('승인된 사업 성과가 없습니다. 진행 중인 제안의 결과를 확인하세요.');
  }
  줄.push('', '6) 오늘 먼저 할 일', ...행동.map(내용 => `- ${내용}`));
  if (!행동.length) 줄.push('현재 지표에서 먼저 조치할 경고는 없습니다.');
  return 줄.join('\n');
}

const 도움말 = `사용법  node tools/경영현실점검.mjs [옵션]
  --일수 N        커밋을 집계할 일수 (1~90, 비우면 최근 14일 가운데 동결을 선언한 12월 21일부터)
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
      일수: { type: 'string' }, 동결일수: { type: 'string', default: '7' },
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
  return { today, days: 값.일수 == null ? undefined : 일수확인('일수', 값.일수), freezeDays: 일수확인('동결일수', 값.동결일수), json: 값.json };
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
