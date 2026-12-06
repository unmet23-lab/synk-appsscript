// 일터 체험 현장 데이터(reality/*.json), 그 검사기, 수집 도구의 순수 함수, 실무 개편안의 JSON 샘플을 본다.
//   node --test tests/path-workday-reality.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN_RECORD_WORDS as JOB_WORDS, validateJob } from '../experiences/path-vr/workday/engine/job-schema.mjs';
import { BLOCKED_ENTITY_PATTERNS, FORBIDDEN_RECORD_WORDS, REALITY_SECTIONS, validateReality } from '../tools/path일터현장/schema.mjs';
import { aggregateJds, parseSaraminListHtml, TEXT_RICH_MIN } from '../tools/path일터현장/collect-jds.mjs';
import { JOB_PROFILES, PILOT_JOBS, sanitizeSnippet } from '../tools/path일터현장/profiles.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REALITY = path.join(ROOT, 'experiences', 'path-vr', 'workday', 'reality');
const JOBS = path.join(ROOT, 'experiences', 'path-vr', 'workday', 'jobs');
const VALIDATE = path.join(ROOT, 'tools', 'path일터현장', 'validate.mjs');
const PILOTS = ['hotel-front', 'trade-office'];
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const reality = (id) => read(path.join(REALITY, `${id}.json`));
const has = (errors, piece) => errors.some((error) => error.includes(piece));

test('검사기는 장면표와 같은 금지 낱말 목록을 그대로 쓴다', () => {
  assert.equal(FORBIDDEN_RECORD_WORDS, JOB_WORDS);
  assert.deepEqual([...FORBIDDEN_RECORD_WORDS], ['추천', '적합', '합격', '검증', '보장', '점수', '등급']);
});

for (const id of PILOTS) {
  test(`${id}: 실제 현장 데이터가 검사를 통과하고 최소 개수를 넘긴다`, () => {
    const data = reality(id);
    const result = validateReality(data);
    assert.deepEqual(result.errors, []);
    assert.equal(result.ok, true);
    assert.equal(data.jobId, id);
    for (const [section, rule] of Object.entries(REALITY_SECTIONS)) assert.ok(data[section].length >= rule.min, `${section} ${data[section].length} < ${rule.min}`);
    assert.ok(data.employerTrustBridge.checks.length >= 5);
    assert.ok(read(path.join(JOBS, id, 'job.json')).id === id, '같은 id의 장면표가 있어야 한다');
  });
}

test('hotel-front: 실측 비율이 수집 요약과 같다', () => {
  const signals = Object.fromEntries(reality('hotel-front').marketSignals.map((row) => [row.id, row]));
  assert.deepEqual([signals['claim-cs'].count, signals['claim-cs'].pct], [34, 81]);
  assert.deepEqual([signals['foreign-language'].count, signals['foreign-language'].pct], [30, 71]);
  assert.deepEqual([signals['shift-night'].count, signals['shift-night'].pct], [27, 64]);
  assert.deepEqual([signals['ota-channel'].count, signals['ota-channel'].pct], [17, 40]);
  assert.deepEqual([signals['visa-mentioned'].count, signals['visa-mentioned'].pct], [2, 5]);
  assert.ok(Object.values(signals).every((row) => row.total === 42));
  const terms = reality('hotel-front').toolkitTerms.map((row) => row.term).join(' ');
  for (const code of ['VC', 'VD', 'OC', 'OD', 'OOO', 'OOS', 'DND', 'MUR']) assert.match(terms, new RegExp(`\\b${code}\\b`));
});

test('trade-office: 실측 비율이 수집 요약과 같다', () => {
  const signals = Object.fromEntries(reality('trade-office').marketSignals.map((row) => [row.id, row]));
  assert.deepEqual([signals.english.count, signals.english.pct], [52, 90]);
  assert.deepEqual([signals['trade-docs'].count, signals['trade-docs'].pct], [27, 47]);
  assert.deepEqual([signals['newbie-open'].count, signals['newbie-open'].pct], [26, 45]);
  assert.ok(Object.values(signals).every((row) => row.total === 58));
});

test('금지 낱말이 들어가면 자리와 함께 거절한다', () => {
  const data = structuredClone(reality('trade-office'));
  data.stresses[0].cope = '이 방법을 강력히 추천해요.';
  const { ok, errors } = validateReality(data);
  assert.equal(ok, false);
  assert.ok(has(errors, 'stresses[0].cope') && has(errors, '「추천」'), errors.join('\n'));
});

test('allowedTerms에 적은 제도 이름 전체만 예외가 된다', () => {
  const data = structuredClone(reality('hotel-front'));
  assert.ok(JSON.stringify(data).includes('고용추천'));
  assert.equal(validateReality(data).ok, true);
  const without = structuredClone(data);
  delete without.allowedTerms;
  assert.ok(has(validateReality(without).errors, '「추천」'));
  const bare = structuredClone(data);
  bare.allowedTerms = ['추천'];
  assert.ok(has(validateReality(bare).errors, '금지 낱말을 품은 일터 용어 전체'));
  const other = structuredClone(data);
  other.stresses[1].body += ' 승진은 추천으로 정해져요.';
  assert.ok(has(validateReality(other).errors, '「추천」'), '고용추천을 허용해도 다른 자리의 추천은 막는다');
});

test('필수 묶음이 모자라거나 비면 거절한다', () => {
  const data = structuredClone(reality('hotel-front'));
  data.stresses = data.stresses.slice(0, 4);
  data.toolkitTerms = data.toolkitTerms.slice(0, 3);
  delete data.employerTrustBridge;
  data.rookieMistakes[0].prevent = '';
  data.schemaVersion = 2;
  const { ok, errors } = validateReality(data);
  assert.equal(ok, false);
  assert.ok(has(errors, '현장 스트레스은 5개 이상'), errors.join('\n'));
  assert.ok(has(errors, '현장 용어은 12개 이상'));
  assert.ok(has(errors, 'employerTrustBridge'));
  assert.ok(has(errors, 'rookieMistakes[0]: prevent 칸이 비었어요'));
  assert.ok(has(errors, 'schemaVersion'));
  assert.equal(validateReality(null).ok, false);
  assert.equal(validateReality([]).ok, false);
});

test('비율이 건수와 맞지 않거나 원자료 자리가 .tmp 밖이면 거절한다', () => {
  const data = structuredClone(reality('trade-office'));
  data.marketSignals[0].pct = 70;
  data.evidence.rawLocation = 'docs/raw/';
  const { errors } = validateReality(data);
  assert.ok(has(errors, 'marketSignals[0]: pct(70)'), errors.join('\n'));
  assert.ok(has(errors, 'evidence.rawLocation'));
});

test('이메일, 전화번호, 특정 회사 이름이 보이면 거절한다', () => {
  const cases = [
    ['문의는 hr@example.co.kr로 보내 주세요.', '이메일'],
    ['담당자 010-1234-5678로 연락 주세요.', '전화번호'],
    ['대표번호 02-123-4567', '전화번호'],
    ['롯데호텔 프런트에서 겪은 일이에요.', '특정 회사 이름'],
    ['힐튼 체인 공고였어요.', '특정 회사 이름'],
    ['(주)가나다무역의 공고였어요.', '특정 회사 이름'],
    ['삼성 협력사 물량이었어요.', '특정 회사 이름'],
  ];
  for (const [line, kind] of cases) {
    const data = structuredClone(reality('trade-office'));
    data.survivalScripts[2].why = line;
    const { ok, errors } = validateReality(data);
    assert.equal(ok, false, line);
    assert.ok(has(errors, kind), `${line} → ${errors.join(' / ')}`);
  }
});

test('일터 용어와 평범한 글은 회사 이름으로 잘못 막지 않는다', () => {
  const words = ['OPERA PMS', 'WINGS', '아고다', '부킹닷컴', 'SAP', '고객 서비스', '드라마다운 하루', 'according to the buyer', '21:30부터 06:30까지', '2026-12-06', '직종 3922', '연봉 3,112만 원'];
  for (const word of words) for (const { label, re } of BLOCKED_ENTITY_PATTERNS) assert.equal(re.test(word), false, `${word} ↔ ${label}`);
});

test('parseSaraminListHtml: 목록 쪽에서 공고 줄을 뽑는다', () => {
  const html = `
    <div class="content">
    <div class="item_recruit" value="55733322" data-data_layer="x">
      <div class="area_job"><h2 class="job_tit"><a target="_blank" title="가나호텔에서 호텔프런트 주간 구합니다." href="/zf_user/jobs/relay/view?rec_idx=55733322"><span>가나호텔에서 <b>호텔프런트</b> 주간 구합니다.</span></a></h2>
      <div class="job_condition"> <span><a href="#">부산</a> <a href="#">부산진구</a></span> <span>경력무관</span> <span>정규직</span> </div>
      <div class="job_sector"> <a href="#">객실관리</a>, <a href="#">호텔</a> <span class="job_day">등록일 26/12/02</span> </div></div>
      <div class="area_corp"> <strong class="corp_name"> <a href="/zf_user/company-info/view?csn=x"> 가나호텔 </a> </strong></div>
    </div>
    <div class="item_recruit" value="55733322"><h2 class="job_tit"><a title="겹친 공고">겹친 공고</a></h2></div>
    <div class="item_recruit" value="55000001"><h2 class="job_tit"><a href="#"><span>프런트 &amp; 예약 담당</span></a></h2>
      <div class="job_condition"><span>서울</span><span>신입</span></div></div>
    <div class="item_recruit" value="55000002"><div>제목 없는 줄</div></div>`;
  const rows = parseSaraminListHtml(html);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { source: 'saramin', id: '55733322', title: '가나호텔에서 호텔프런트 주간 구합니다.', company: '가나호텔', condition: '부산 부산진구 경력무관 정규직', sector: '객실관리 , 호텔 등록일 26/12/02' });
  assert.equal(rows[1].title, '프런트 & 예약 담당');
  assert.equal(rows[1].condition, '서울 신입');
  assert.deepEqual(parseSaraminListHtml(''), []);
  assert.deepEqual(parseSaraminListHtml(undefined), []);
});

test('aggregateJds: 본문을 확보한 공고만 분모로 세고 신호마다 비율을 낸다', () => {
  const pad = (text) => `${text} ${'가'.repeat(TEXT_RICH_MIN)}`;
  const rows = [
    { title: '호텔 프런트', text: pad('고객 응대와 컴플레인 처리, 3교대 근무, 영어 가능자 우대, OPERA 사용') },
    { title: '프런트 신입', text: pad('체크인 체크아웃, 야간 근무, 일본어 우대, 아고다 예약 관리') },
    { title: '호텔 프런트', text: pad('고객 응대, 보증금 정산, 신입 가능') },
    { title: '짧은 공고', text: '고객 응대 영어' },
    { title: '본문 없음' },
  ];
  const signals = JOB_PROFILES['hotel-front'].signals;
  const result = aggregateJds(rows, signals);
  assert.equal(result.fetched, 5);
  assert.equal(result.textRich, 3);
  assert.deepEqual(result.stats.CLAIM_CS, { label: '고객 응대와 클레임 처리', count: 2, pct: 67 });
  assert.equal(result.stats.SHIFT_ROTATION.count, 2);
  assert.equal(result.stats.FOREIGN_LANG_ANY.count, 2);
  assert.equal(result.stats.ENGLISH.count, 1);
  assert.equal(result.stats.OTA_BOOKING.count, 1);
  assert.equal(result.stats.OPERA.count, 1);
  assert.equal(result.stats.DEPOSIT_BILLING.count, 1);
  assert.equal(result.stats.NEWBIE_OPEN.count, 2, '제목(「프런트 신입」)도 함께 본다');
  const global = aggregateJds(rows, [{ id: 'G', label: 'g', re: /고객/g }]);
  assert.equal(global.stats.G.count, 2, 'g 깃발이 있어도 lastIndex 때문에 건너뛰지 않는다');
  assert.deepEqual(aggregateJds([], signals).stats.CLAIM_CS, { label: '고객 응대와 클레임 처리', count: 0, pct: 0 });
});

test('sanitizeSnippet: 이메일, 전화번호, 주소, 사명 꼬리표와 법인 상호를 가린다', () => {
  assert.equal(sanitizeSnippet('[가나 레지던스] 호텔 프런트 신입 모집'), '[사명] 호텔 프런트 신입 모집');
  assert.equal(sanitizeSnippet('지원: hr@ganahotel.co.kr / 문의 010-1234-5678'), '지원: [이메일] / 문의 [전화번호]');
  assert.equal(sanitizeSnippet('대표 02-123-4567, 상담 1588-1234'), '대표 [전화번호], 상담 [전화번호]');
  assert.equal(sanitizeSnippet('자세한 내용은 https://example.com/job?id=1 참고'), '자세한 내용은 [주소] 참고');
  assert.equal(sanitizeSnippet('(주)가나무역 해외영업 신입'), '[사명] 해외영업 신입');
  assert.equal(sanitizeSnippet('가나무역㈜ 해외영업'), '[사명] 해외영업');
  assert.equal(sanitizeSnippet('가나호텔 프런트 근무', { names: ['가나호텔'] }), '[사명] 프런트 근무');
  assert.equal(sanitizeSnippet('근무 21:30~06:30, 연봉 3,000만 원, 2026-12-25 마감'), '근무 21:30~06:30, 연봉 3,000만 원, 2026-12-25 마감');
  assert.equal(sanitizeSnippet('가'.repeat(300)).length, 160);
  assert.equal(sanitizeSnippet(null), '');
});

test('직종 틀: 파일럿 둘은 완전하고 나머지 넷은 뼈대로 있다', () => {
  assert.deepEqual([...PILOT_JOBS].sort(), PILOTS);
  for (const id of ['care-home', 'duty-free', 'medical-coordinator', 'customer-care']) {
    assert.equal(JOB_PROFILES[id].status, 'skeleton');
    assert.ok(read(path.join(JOBS, id, 'job.json')).id === id);
  }
  for (const profile of Object.values(JOB_PROFILES)) {
    assert.ok(profile.queries.saramin.length && profile.ytQueries.length && profile.signals.length >= 4, profile.id);
    assert.equal(new Set(profile.signals.map((row) => row.id)).size, profile.signals.length, profile.id);
  }
});

test('validate.mjs: 저장소의 현장 데이터는 통과(0), 틀린 파일이 있는 폴더는 실패(1)', () => {
  const pass = spawnSync(process.execPath, [VALIDATE], { encoding: 'utf8' });
  assert.equal(pass.status, 0, pass.stdout + pass.stderr);
  assert.match(pass.stdout, /hotel-front\.json/);
  assert.match(pass.stdout, /trade-office\.json/);
  const folder = mkdtempSync(path.join(tmpdir(), 'path-reality-'));
  try {
    const bad = structuredClone(reality('hotel-front'));
    bad.title = '이 호텔이 가장 적합해요';
    writeFileSync(path.join(folder, 'hotel-front.json'), JSON.stringify(bad));
    const wrongId = structuredClone(reality('trade-office'));
    writeFileSync(path.join(folder, 'not-a-job.json'), JSON.stringify(wrongId));
    const fail = spawnSync(process.execPath, [VALIDATE, folder], { encoding: 'utf8' });
    assert.equal(fail.status, 1, fail.stdout + fail.stderr);
    assert.match(fail.stdout, /「적합」/);
    assert.match(fail.stdout, /jobId\(trade-office\)가 파일 이름\(not-a-job\)과 달라요/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

// 실무 개편안의 JSON 샘플은 지금 장면표에 끼워도 원래 없던 오류를 하나도 만들지 않아야 한다.
for (const id of PILOTS) {
  test(`${id}: 실무 개편안의 JSON 샘플 넷이 지금 장면표 규격을 지킨다`, () => {
    const doc = readFileSync(path.join(ROOT, 'docs', 'PATH_일터체험_현장강화', `${id}_실무개편안.md`), 'utf8');
    const samples = [...doc.matchAll(/```json\r?\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
    assert.equal(samples.length, 4);
    const base = read(path.join(JOBS, id, 'job.json'));
    const before = new Set(validateJob(base).errors);
    const ids = new Set(base.scenes.map((scene) => scene.id));
    for (const sample of samples) {
      assert.ok(sample.scene && Array.isArray(sample.scene.steps), '샘플은 { addCast, scene } 꼴이다');
      assert.equal(ids.has(sample.scene.id), false, `장면 id ${sample.scene.id}가 지금 장면과 겹친다`);
      for (const who of Object.keys(sample.addCast || {})) assert.equal(Object.hasOwn(base.cast, who), false, `인물 ${who}가 지금 인물과 겹친다`);
      const job = structuredClone(base);
      Object.assign(job.cast, sample.addCast || {});
      job.scenes.push(sample.scene);
      const added = validateJob(job).errors.filter((error) => !before.has(error));
      assert.deepEqual(added, [], `${sample.scene.id}\n${added.join('\n')}`);
      assert.ok(sample.scene.steps.some((step) => step.type === 'work'), `${sample.scene.id}에 도구 걸음이 있다`);
    }
  });
}
