import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  분류하기, 동결위반찾기, 판집계, 외부지표읽기, 바깥읽기, 현실진단, 글로꾸미기,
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

function 쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, typeof 글 === 'string' ? 글 : JSON.stringify(글));
}

test('제목이 아니라 고친 파일로 가르고, 여러 곳을 고친 커밋은 제품, 콘텐츠, 도구, 기록 순으로 하나만 센다', () => {
  const 결과 = 분류하기([
    { subject: '책 판매 쪽에 질문 답변을 넣는다 (검수: 지적 없음)', files: ['experiences/synk-ai-book/index.html', 'tests/a.test.js', 'docs/_ops/트랙.md'] },
    { subject: '회사 서버', files: ['docs/마케팅/온라인마케팅지도/engagement/company/server.mjs'] },
    { subject: '솔리오 화면', files: ['desktop\\renderer\\a.mjs'] },
    { subject: 'LAB 편', files: ['docs/마케팅/LAB_편/게시/본문.txt', 'tools/b.js'] },
    { subject: '솔리오 견적 시험', files: ['desktop/tests/a.test.cjs'] },
    { subject: '문지기', files: ['.github/workflows/a.yml', 'docs/_ops/트랙.md'] },
    { subject: '솔리오 PULSE 책 결과를 트랙에 적는다', files: ['docs/_ops/트랙.md', 'AGENTS.md'] },
    { subject: '댓글 이름 요청 자동 누적', files: ['docs/마케팅/이름.jsonl'] },
    { subject: '합침: claude/a', files: [] },
  ]);
  assert.deepEqual(결과, {
    전체: 7, 제품: 3, 콘텐츠: 1, 도구와시험: 2, 기록만: 1, 자동기록: 1, 합침: 1,
    제품비율: 42.9, 콘텐츠비율: 14.3, 도구비율: 28.6, 기록비율: 14.3, 내부비율: 42.9, 내부상태: '경고',
  });
});

test('도구와 시험, 기록만 고친 일을 합쳐 20%와 30%는 주의이며 30%를 넘으면 경고다', () => {
  const 제품 = { subject: '가', files: ['desktop/src/a.cjs'] }, 도구 = { subject: '나', files: ['tools/a.js'] };
  const 기록 = { subject: '다', files: ['docs/_ops/트랙.md'] };
  for (const [수, 상태] of [[1, '정상'], [2, '주의'], [3, '주의'], [4, '경고']]) {
    const 결과 = 분류하기(Array(10).fill(제품).fill(도구, 0, 수).fill(기록, 0, Math.floor(수 / 2)));
    assert.equal(결과.내부비율, 수 * 10);
    assert.equal(결과.내부상태, 상태);
  }
  assert.equal(분류하기([]).내부상태, '자료없음');
  assert.equal(분류하기([]).내부비율, 0);
});

test('바깥 숫자는 비공개 보관함에서 수만 세고 기관 이름과 연락처를 돌려주지 않는다', t => {
  const vaultDir = 임시폴더(t);
  쓰기(path.join(vaultDir, '영업', '원장.json'), { entries: {
    출력금지1: { org: '출력금지', lastSentAt: '2027-01-04T15:30:00.000Z' },
    출력금지2: { org: '출력금지', lastSentAt: '2026-12-20T01:00:00.000Z' },
    출력금지3: { org: '출력금지', lastSentAt: null },
  } });
  쓰기(path.join(vaultDir, '영업', '써보신분.json'), [
    { 업종: '출력금지', 시작: '2027-01-02', 이레째: true }, { 업종: '출력금지', 시작: '2027-01-05' },
    { 업종: '출력금지', 시작: '2027-01-09' }, { 업종: '출력금지' },
  ]);
  쓰기(path.join(vaultDir, '돈장부', '매출', '매출 현황.txt'), [
    'SYNK 매출과 입금    2027-01    점검 2027-01-05 09:11', '매출 등록 확인    2027-01 매출 2건', '이번 달에 남은 돈    2027-01',
    'USD  잠정', '  입금 기준  -1.00     매출 기준  -1.00', '  순입금 49.00  순매출 49.00  수수료 0.00',
    'KRW', '  입금 기준  -1,000     매출 기준  -1,000', '  순입금 59,000  순매출 59,000  수수료 0',
    '입금 기준은 순입금에서 순지출을 뺀 금액입니다.', 'KRW  지난달', '  순입금 999',
  ].join('\n'));
  const 결과 = 바깥읽기({ vaultDir, today: '2027-01-05' });
  assert.deepEqual(결과, {
    입금: { 점검때: '2027-01-05 09:11', 매출건수: 2, 값: [{ 통화: 'USD', 값: '49.00' }, { 통화: 'KRW', 값: '59,000' }] },
    연락: { 찾은곳: 3, 보낸곳: 2, 최근7일: 1 },
    써보신분: { 시작: 2, 이레채움: 1, 목표: 5, 시작마감: '2027-01-13', 남은날: 8 },
  });
  assert.equal(바깥읽기({ vaultDir, today: '2027-02-01' }).입금, null, '지난달 장부를 이번 달 숫자로 쓰지 않는다');
});

test('보관함이 없으면 0이 아니라 모름으로 말하고, 써 보실 분을 언제까지 모셔야 하는지 알린다', t => {
  const rootDir = 임시폴더(t), 보고때 = today => 글로꾸미기(현실진단({
    rootDir, vaultDir: path.join(rootDir, '없음'), today, gitEntries: [],
  }));
  const 글 = 보고때('2026-12-24');
  assert.match(글, /이번 달 매출과 입금 모름/);
  assert.match(글, /첫 연락 모름/);
  assert.match(글, /고객 재사용 모름/);
  assert.match(글, /바깥 분 5명이 1월 13일까지 써 보기 시작하셔야 1월 20일에 이레를 채웁니다\. 20일 남았습니다/);
  assert.match(보고때('2027-01-14'), /1월 13일이 지나 .* 판단 날을 다시 정하세요/);
  assert.doesNotMatch(보고때('2027-01-21'), /써 보기 시작하셔야|판단 날을 다시/);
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
    rootDir, vaultDir: rootDir, today: 시작, gitEntries: [이력('abc', 시작, 'experiences/exp-' + 원문)],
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
  assert.equal(외부지표읽기(파일).고객재사용건수, null);
});

test('진단 기준일을 포함한 최근 감시 기간 안에서만 위반을 찾는다', t => {
  const rootDir = 임시폴더(t);
  fs.mkdirSync(path.join(rootDir, 'docs', '오리진', '판'), { recursive: true });
  const 날짜들 = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
  const 결과 = 현실진단({
    rootDir, vaultDir: rootDir, today: '2027-01-01', freezeDays: 2,
    gitEntries: 날짜들.map((날짜, i) => 이력(String(i), 날짜, 'tools/media-gate-rs/a')),
  });
  assert.equal(결과.git경고, false);
  assert.equal(결과.판.전체, 0);
  assert.deepEqual(결과.동결.위반목록.map(건 => 건.date), 날짜들.slice(1, 3));
  assert.match(글로꾸미기(결과), /최근 2일 동결 경로 위반 2건/);
});

test('동결 종료 후에도 조회 기간 안의 위반은 보고하되 작업 중단을 안내하지 않는다', t => {
  const 보고 = 현실진단({
    rootDir: 임시폴더(t), vaultDir: 임시폴더(t), today: '2027-01-21',
    gitEntries: [이력('ab', 끝, 'experiences/synk-shield/a')],
  });
  assert.equal(보고.동결.동결활성, false);
  assert.equal(보고.동결.위반건수, 1);
  assert.doesNotMatch(글로꾸미기(보고), /추가 작업을 멈추고/);
});

test('Git 이력은 한 번만 읽고, 기간을 따로 주지 않으면 동결을 선언한 날부터 센다', t => {
  const rootDir = 임시폴더(t);
  const 호출 = t.mock.method(childProcess, 'execFileSync', () =>
    '===abc123|2026-12-28|변경 | 출력금지\r\nexperiences/exp-a/가\r\n\r\n===def456|2026-12-27|일반\ntools/a.js\n===aaa111|2026-12-20|선언 전\ntools/b.js\n');
  const 결과 = 현실진단({ rootDir, vaultDir: rootDir, today: '2026-12-28' });
  assert.equal(호출.mock.callCount(), 1);
  const [명령, 인수, 설정] = 호출.mock.calls[0].arguments;
  assert.equal(명령, 'git');
  assert.ok(인수.includes('--since=2026-12-21T00:00:00+09:00'));
  assert.ok(인수.includes('--until=2026-12-28T23:59:59+09:00'));
  assert.equal(설정.env.GIT_NO_LAZY_FETCH, '1');
  assert.equal(설정.env.GIT_ALLOW_PROTOCOL, '');
  assert.equal(결과.셈시작, 시작);
  assert.equal(결과.커밋.전체, 2);
  assert.equal(결과.동결.위반건수, 1);
  assert.equal(결과.동결.위반목록[0].hash, 'abc123');
  assert.doesNotMatch(JSON.stringify(결과), /출력금지/);
  assert.equal(현실진단({ rootDir, vaultDir: rootDir, today: '2026-12-28', days: 10 }).커밋.전체, 3, '기간을 주면 그대로 센다');
  assert.ok(호출.mock.calls[1].arguments[1].includes('--since=2026-12-19T00:00:00+09:00'));
  assert.equal(현실진단({ rootDir, vaultDir: rootDir, today: '2027-01-20' }).셈시작, '2027-01-07');
});

test('UTC 12월 20일 16시 30분 커밋은 한국 날짜 12월 21일 동결 위반으로 잡힌다', t => {
  const 초 = Date.parse('2026-12-20T16:30:00Z') / 1000;
  const 호출 = t.mock.method(childProcess, 'execFileSync', () =>
    `===abc123|${초}|변경 | 상세\nexperiences/exp-demo/a\n`);
  const 결과 = 현실진단({ rootDir: 임시폴더(t), vaultDir: 임시폴더(t), today: 시작, freezeDays: 1 });
  assert.equal(결과.git경고, false);
  assert.deepEqual(결과.동결.위반목록, [{ hash: 'abc123', date: 시작, 경로: ['experiences/exp-'] }]);
  assert.ok(호출.mock.calls[0].arguments[1].includes('--pretty=format:===%h|%ct|%s'));
});

test('Git을 읽을 수 없어도 나머지 진단을 계속하고 동결 위반을 모름으로 표시한다', t => {
  const rootDir = path.join(임시폴더(t), '없는폴더');
  const 보고 = 현실진단({ rootDir, vaultDir: rootDir, today: 시작 });
  assert.equal(보고.git경고, true);
  assert.equal(보고.커밋.내부상태, '자료없음');
  assert.equal(보고.외부지표.상태, '미확인');
  assert.match(글로꾸미기(보고), /동결 경로 위반 모름/);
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
  assert.equal(보고.셈시작, 시작);
  assert.equal(보고.동결일수, 90);
  assert.match(글로꾸미기(보고), /^SYNK 경영 현실 점검 \(기준일 2026-12-21\)/);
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
