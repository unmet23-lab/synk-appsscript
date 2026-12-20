import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  분류하기, 동결위반찾기, 판집계, 외부지표읽기, 현실진단, 글로꾸미기,
} from '../tools/경영현실점검.mjs';

const 도구 = fileURLToPath(new URL('../tools/경영현실점검.mjs', import.meta.url));
const 시작 = '2026-12-21', 끝 = '2027-01-20';

function 임시폴더(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-reality-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 폴더;
}

function 이력(hash, date, ...files) {
  return { hash, date, subject: '출력금지 원문', files };
}

test('커밋마다 가장 먼저 맞는 분류 하나만 세고 기타를 외부 실적에서 뺀다', () => {
  const 결과 = 분류하기([
    'chore(시험) 솔리오', '게시결과에 적음', 'CI 계정', '클로드예약 워커',
    'Rust 영업', '책 한국어', 'Atlas 영상', '홈 시안', '설명 보충',
  ]);
  assert.deepEqual(결과, {
    전체: 9, 내부_자동누적: 2, 내부_시험검수: 1, 내부_계정예약: 1, 내부_인프라: 1,
    외부_영업매출: 1, 외부_제품: 1, 외부_콘텐츠디자인: 1, 기타: 1,
    내부합계: 5, 내부비율: 55.6, 내부상태: '경고', 외부합계: 3, 외부비율: 33.3,
  });
});

test('사전예약은 영업매출로, 일반 예약과 클로드예약은 계정예약으로 분류한다', () => {
  assert.equal(분류하기(['솔리오 사전예약 페이지 오픈']).외부_영업매출, 1);
  assert.equal(분류하기(['Windows 예약 작업 정리']).내부_계정예약, 1);
  assert.equal(분류하기(['클로드예약']).내부_계정예약, 1);
});

test('내부 비율 20%와 30%는 주의이며 30%를 넘으면 경고다', () => {
  for (const [수, 상태] of [[1, '정상'], [2, '주의'], [3, '주의'], [4, '경고']]) {
    const 결과 = 분류하기(Array(10).fill('영업').fill('시험', 0, 수));
    assert.equal(결과.내부비율, 수 * 10);
    assert.equal(결과.내부상태, 상태);
  }
  assert.equal(분류하기([]).내부상태, '자료없음');
  assert.equal(분류하기([]).내부비율, 0);
});

test('동결 기간 양끝을 포함하고 경로 구분자와 대소문자를 통일해 커밋 단위로 센다', () => {
  const 목록 = [
    이력('a', '2026-12-20', 'experiences/exp-demo/a'),
    이력('b', 시작, 'EXPERIENCES\\Synk-Park\\a', 'experiences/exp-demo/b', 'experiences/synk-park/c'),
    이력('c', 끝, 'Tools/Media-Gate-RS/src/lib.rs'),
    이력('d', '2027-01-21', 'experiences/synk-proof/a'),
    이력('e', 끝, 'experiences/synk-thinker/a', 'x/experiences/exp-demo/a', 'tools/media-gate-rs.md'),
  ];
  for (const today of [시작, 끝, '2026-12-20', '2027-01-21']) {
    const 결과 = 동결위반찾기(목록, { startDate: 시작, endDate: 끝, today });
    assert.equal(결과.동결활성, today === 시작 || today === 끝);
    assert.equal(결과.위반건수, 2);
    assert.deepEqual(결과.위반목록.map(건 => 건.hash), ['b', 'c']);
    assert.deepEqual(결과.위반목록[0].경로, ['experiences/synk-park/', 'experiences/exp-']);
  }
});

test('동결 위반 상세는 20건까지만 보여 주고 전체 건수는 보존한다', () => {
  const 종류 = ['synk-filter', 'synk-proof', 'synk-shield', 'synk-think'];
  const 목록 = Array.from({ length: 24 }, (_, i) =>
    이력(String(i), 시작, `experiences/${종류[i % 4]}/출력금지.txt`));
  const 결과 = 동결위반찾기(목록, { today: 시작 });
  assert.equal(결과.위반건수, 24);
  assert.equal(결과.위반목록.length, 20);
  assert.doesNotMatch(JSON.stringify(결과), /출력금지/);
});

test('판의 마크다운만 읽고 미상은 기타로 세며 보류 비율이 40%를 넘을 때만 경고한다', t => {
  const 폴더 = 임시폴더(t);
  assert.equal(판집계(폴더).보류비율, 0);
  const 글들 = ['- 상태: 반영됨', '| 상태 | 보류 |', '* **상태**：보류', '상태: 버림', '기록 없음'];
  글들.forEach((글, i) => fs.writeFileSync(path.join(폴더, i + '.md'), 글));
  fs.writeFileSync(path.join(폴더, '제외.txt'), '상태: 보류');
  fs.mkdirSync(path.join(폴더, '폴더.md'));
  assert.deepEqual(판집계(폴더), {
    전체: 5, 반영됨: 1, 보류: 2, 버림: 1, 기타: 1, 보류비율: 40, 경고: false,
  });
  fs.writeFileSync(path.join(폴더, '추가.md'), '상태: 보류');
  assert.equal(판집계(폴더).보류비율, 50);
  assert.equal(판집계(폴더).경고, true);
});

test('판 상태는 제목과 표 머리글을 무시하고 2열 표보다 메타데이터 줄을 우선한다', t => {
  const 폴더 = 임시폴더(t);
  const 파일 = path.join(폴더, '안건.md');
  for (const [글, 상태] of [
    ['# 동기화 상태 점검\n\n- 상태: 보류', '보류'],
    ['| 항목 | 상태 | 비고 |\n|---|---|---|\n| 안건 | 보류 | 메모 |\n\n- 상태: 반영됨', '반영됨'],
    ['| 상태 | 보류 |\n\n- **상태**: 버림', '버림'],
    ['| 상태 | 비고 |\r\n| :--- | ---: |\r\n| **상태** | 반영됨 |', '반영됨'],
    ['| 상태 | 보류 | 메모 |', '기타'],
    ['상태 보류', '기타'],
  ]) {
    fs.writeFileSync(파일, 글);
    assert.equal(판집계(폴더)[상태], 1, 글);
  }
});

test('정상 동기화 자료는 숫자만 합산하고 JSON과 일반 출력에 개인 정보나 원문을 싣지 않는다', t => {
  const rootDir = 임시폴더(t);
  const syncPath = path.join(rootDir, '.tmp', '오리진', '매일동기화_상태.json');
  fs.mkdirSync(path.dirname(syncPath), { recursive: true });
  const 원문 = '출력금지@example.invalid';
  const 성과 = {
    개선: { 문의: { 건수: 2, 원문 } },
    화면: [{ 방문: 11, 행동: 1 }, { 방문: 4, 행동: 3 }, { 방문: '5', 행동: 원문 }, null],
    사업: { 집단: [{ 원문 }] }, 고객: [원문, 원문],
  };
  fs.writeFileSync(syncPath, JSON.stringify({ 반응: { 성과 } }));
  const 보고 = 현실진단({
    rootDir, today: 시작, gitCommits: [원문], gitFreezeEntries: [이력('abc', 시작, 'experiences/exp-' + 원문)],
  });
  assert.deepEqual(보고.외부지표, {
    상태: '확인', 미응답문의24시간: 2, 총방문: 15, 총행동: 4, 승인사업성과건수: 1, 고객재사용건수: 2, 화면수: 4,
  });
  assert.doesNotMatch(JSON.stringify(보고) + 글로꾸미기(보고), /출력금지/);
  assert.match(글로꾸미기(보고), /문의 2건에 먼저 답하세요/);
  성과.개선.문의.건수 = 원문;
  fs.writeFileSync(syncPath, JSON.stringify({ 반응: { 성과 } }));
  assert.equal(외부지표읽기(syncPath).미응답문의24시간, null);
});

test('상태 파일이 없거나 JSON이 깨졌으면 측정값 0과 구분한다', t => {
  const 파일 = path.join(임시폴더(t), '동기화.json');
  const 미확인 = {
    상태: '미확인', 미응답문의24시간: null, 총방문: null, 총행동: null,
    승인사업성과건수: null, 고객재사용건수: null, 화면수: 0,
  };
  assert.deepEqual(외부지표읽기(파일), 미확인);
  fs.writeFileSync(파일, '{');
  assert.deepEqual(외부지표읽기(파일), 미확인);
  fs.writeFileSync(파일, '{}');
  assert.equal(외부지표읽기(파일).총방문, 0);
});

test('진단 기준일을 포함한 최근 감시 기간 안에서만 위반을 찾는다', t => {
  const rootDir = 임시폴더(t);
  fs.mkdirSync(path.join(rootDir, 'docs', '오리진', '판'), { recursive: true });
  const 날짜들 = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
  const 결과 = 현실진단({
    rootDir, today: '2027-01-01', freezeDays: 2, gitCommits: [],
    gitFreezeEntries: 날짜들.map((날짜, i) => 이력(String(i), 날짜, 'tools/media-gate-rs/a')),
  });
  assert.equal(결과.git경고, false);
  assert.equal(결과.판.전체, 0);
  assert.deepEqual(결과.동결.위반목록.map(건 => 건.date), 날짜들.slice(1, 3));
  assert.match(글로꾸미기(결과), /최근 2일 동결 경로 위반 2건/);
});

test('동결 종료 후에도 조회 기간 안의 위반은 보고하되 작업 중단을 안내하지 않는다', t => {
  const 보고 = 현실진단({
    rootDir: 임시폴더(t), today: '2027-01-21', gitCommits: ['영업'],
    gitFreezeEntries: [이력('ab', 끝, 'experiences/synk-shield/a')],
  });
  assert.equal(보고.동결.동결활성, false);
  assert.equal(보고.동결.위반건수, 1);
  assert.doesNotMatch(글로꾸미기(보고), /추가 작업을 멈추고/);
});

test('Git 이력의 한국 날짜 범위와 파일 목록을 해석하고 제목의 구분자에 영향받지 않는다', t => {
  const rootDir = 임시폴더(t);
  const 호출 = t.mock.method(childProcess, 'execFileSync', (_, args) => args.includes('--name-only')
    ? '===abc123|2026-12-28|변경 | 출력금지\r\nexperiences/exp-a/가\r\n\r\n===def456|2026-12-27|일반\ntools/a.js\n'
    : '시험\n제품 설명\n');
  const 결과 = 현실진단({ rootDir, today: '2026-12-28' });
  assert.equal(호출.mock.callCount(), 2);
  const [커밋, 동결] = 호출.mock.calls.map(호출건 => 호출건.arguments);
  assert.equal(커밋[0], 'git');
  assert.ok(커밋[1].includes('--since=2026-12-15T00:00:00+09:00'));
  assert.ok(동결[1].includes('--since=2026-12-22T00:00:00+09:00'));
  assert.ok(동결[1].includes('--until=2026-12-28T23:59:59+09:00'));
  assert.equal(동결[2].env.GIT_NO_LAZY_FETCH, '1');
  assert.equal(동결[2].env.GIT_ALLOW_PROTOCOL, '');
  assert.equal(결과.커밋.전체, 2);
  assert.equal(결과.동결.위반건수, 1);
  assert.equal(결과.동결.위반목록[0].hash, 'abc123');
  assert.doesNotMatch(JSON.stringify(결과), /출력금지/);
});

test('UTC 12월 20일 16시 30분 커밋은 한국 날짜 12월 21일 동결 위반으로 잡힌다', t => {
  const 초 = Date.parse('2026-12-20T16:30:00Z') / 1000;
  const 호출 = t.mock.method(childProcess, 'execFileSync', () =>
    `===abc123|${초}|변경 | 상세\nexperiences/exp-demo/a\n`);
  const 결과 = 현실진단({ rootDir: 임시폴더(t), today: 시작, freezeDays: 1, gitCommits: [] });
  assert.equal(결과.동결경고, false);
  assert.deepEqual(결과.동결.위반목록, [{ hash: 'abc123', date: 시작, 경로: ['experiences/exp-'] }]);
  assert.ok(호출.mock.calls[0].arguments[1].includes('--pretty=format:===%h|%ct|%s'));
});

test('Git을 읽을 수 없어도 나머지 진단을 계속하고 동결 위반을 미확인으로 표시한다', t => {
  const rootDir = path.join(임시폴더(t), '없는폴더');
  const 보고 = 현실진단({ rootDir, today: 시작 });
  assert.equal(보고.git경고, true);
  assert.equal(보고.커밋.내부상태, '자료없음');
  assert.equal(보고.외부지표.상태, '미확인');
  assert.match(글로꾸미기(보고), /동결 경로 위반 미확인/);
  assert.doesNotMatch(글로꾸미기(보고), /위반 0건/);
});

function 실행(t, ...옵션) {
  // 일부 격리 환경에서는 자식 Node 프로세스의 표준 입출력 파이프를 열 수 없다.
  const 폴더 = 임시폴더(t);
  const 출력 = path.join(폴더, 'stdout'), 오류 = path.join(폴더, 'stderr');
  const out = fs.openSync(출력, 'w'), err = fs.openSync(오류, 'w');
  try {
    const 결과 = childProcess.spawnSync(process.execPath, [도구, ...옵션], { stdio: ['ignore', out, err] });
    assert.ifError(결과.error);
    return { status: 결과.status, stdout: fs.readFileSync(출력, 'utf8'), stderr: fs.readFileSync(오류, 'utf8') };
  } finally {
    fs.closeSync(out);
    fs.closeSync(err);
  }
}

test('CLI는 JSON만 출력하고 도움말 두 가지를 지원한다', t => {
  const 실행값 = 실행(t, '--json', '--기준일', 시작, '--일수', '1', '--동결일수', '90');
  assert.equal(실행값.status, 0, 실행값.stderr);
  const 보고 = JSON.parse(실행값.stdout);
  assert.equal(보고.기준일, 시작);
  assert.equal(보고.일수, 1);
  assert.equal(보고.동결일수, 90);
  assert.match(글로꾸미기(보고), /^SYNK 경영 현실 점검 \(기준일 2026-12-21, 최근 1일\)/);
  for (const 인수 of ['-h', '--도움말']) {
    const 도움말 = 실행(t, 인수);
    assert.equal(도움말.status, 0);
    assert.match(도움말.stdout, /사용법/);
  }
});

test('CLI는 잘못된 일수와 날짜를 오류 메시지와 종료 코드 2로 거절한다', t => {
  for (const 인수 of [
    ['--일수', '0'], ['--일수', '91'], ['--일수', '문자'], ['--일수', '1.5'],
    ['--동결일수', '-1'], ['--동결일수', '91'], ['--기준일', '2026-02-29'], ['--일수'],
  ]) {
    const 결과 = 실행(t, ...인수);
    assert.equal(결과.status, 2, 인수.join(' '));
    assert.ok(결과.stderr.trim());
    assert.equal(결과.stdout, '');
  }
});
