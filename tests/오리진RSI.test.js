'use strict';
// 오리진 RSI v2(tools/lib/오리진RSI.js · tools/오리진RSI.js · tools/오리진판.js의 훅) 시험. 임시 폴더에서만 쓰고 바깥 웹을 열지 않는다. 주소와 사례는 지어낸 값이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 기본임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-rsi-default-'));
process.env.SYNK_ORIGIN_BOARD_DIR = 기본임시;
process.env.SYNK_ORIGIN_BOARD_GIT = path.join(기본임시, '저장소');
process.on('exit', () => { try { fs.rmSync(기본임시, { recursive: true, force: true }); } catch { /* 이미 없음 */ } });

const RSI = require('../tools/lib/오리진RSI.js');
const 판 = require('../tools/오리진판.js');
const 연계 = require('../tools/오리진수집연계.js');
const { 요청초점 } = require('../tools/수집/오리진원천수집.js');
const { 스냅샷꼴, 내용해시, 오리진스냅샷검사 } = require('../tools/lib/오리진스냅샷.cjs');

const 판도구 = path.join(__dirname, '..', 'tools', '오리진판.js');
const RSI도구 = path.join(__dirname, '..', 'tools', '오리진RSI.js');
const 시각 = (날, 때 = '12:00') => Date.parse(`${날}T${때}:00+09:00`);
const 지금 = 시각('2026-12-05');

function 자리(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-rsi-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 폴더 = path.join(dir, '판'), 수집함 = path.join(dir, '저장소', 'docs', '오리진', '수집함');
  for (const d of [폴더, 수집함]) fs.mkdirSync(d, { recursive: true });
  return { dir, 폴더, 수집함, 저장소: path.join(dir, '저장소'), 요청: path.join(수집함, '요청.md'), 큐: path.join(수집함, '맞춤요청.json') };
}

const 두출처 = ['- https://www.duolingo.com/a 연속 기록 (2026-12-01 확인)', '- https://old.reddit.com/r/x/comments/1/ 후기 확인일: 2026-12-02'];
const 화면재는값 = ['- 들어올 길: 릴스 캡션', '- 핵심 행동: 완료', '- 측정 경로: /korean/idioms/', '- 14일 목표: 방문 30회 이상, 전환율 20% 이상'];
function 장글({
  제목 = '관용구 듣기 따라 말하기', 상태 = '기획됨', 부서 = 'ACADEMY', 크기 = '작음', 차례 = 1, 만든날 = '2026-12-04', 근거 = 두출처,
  격차 = ['- 격차: ACADEMY 약점 ① 사례는 소리 내어 따라 말하는데 우리는 읽기만 한다'], 재는값 = 화면재는값, 검수행 = '고객 화면', 기록 = null,
} = {}) {
  return [`# ${제목}`, '', `- 상태: ${상태}`, `- 부서: ${부서}`, `- 크기: ${크기}`, `- 차례: ${차례}`, `- 만든날: ${만든날}`, '- 결과:', '- 검수:', '- 유호님:', '',
    '## 한 문장', '', '학생이 관용구를 소리 내어 익힌다.', '', '## 근거', '', ...근거, '', '## 참고할 최고 사례', '', '- https://example.com/best', ...격차, '',
    '## 만들 것', '', '- 화면', '', '## 하지 않을 것', '', '- 없음', '', '## 완료 조건', '', '- [ ] 하나', '- [ ] 둘', '- [ ] 셋', '', `검수 행: ${검수행}.`, '',
    '## 재는 값', '', ...재는값, '', '## 기록', '', ...(기록 || [`- 2026-12-04 09:00 기획: ${상태} — 새로 만듦`]), ''].join('\n');
}
const 장 = (id, o = {}) => 판.장풀기(장글({ 부서: id.split('-')[1], ...o }), `${id}.md`);
const 쓰기 = (폴더, id, o = {}) => fs.writeFileSync(path.join(폴더, `${id}.md`), 장글({ 부서: id.split('-')[1], ...o }));
const 줄 = (폴더, 부서, 행들) => fs.writeFileSync(path.join(폴더, `${부서}.jsonl`), 행들.map((x) => JSON.stringify({ 부서, 날짜: '2026-12-02', 제목: 'x', ...x })).join('\n') + '\n');
const 판정 = (c, o = {}) => RSI.RSI관문판정(c, { 지금ms: 지금, ...o });
const 키 = (r) => r.map((x) => x.사유키);
const ID = '261204-ACADEMY-listen';
const 내부 = { 검수행: '내부 도구', 격차: [], 재는값: ['- 14일 목표: 실패 0건'] };
const 실행 = (도구, args, 환경 = {}) => spawnSync(process.execPath, [도구, ...args], { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금), SYNK_ORIGIN_REFORM_DATE: '2026-11-01', ...환경 } });

test('시행 경계: 12-03 장은 보지 않고 12-04 장부터 본다(RSI강제면 옛 장도 본다)', () => {
  const 빈 = { 근거: ['- https://example.com/a'], 격차: [], 재는값: ['- 감'] };
  const 옛 = { ...빈, 만든날: '2026-12-03', 기록: ['- 2026-12-03 09:00 기획: 기획됨 — 새로 만듦'] };
  assert.deepEqual(판정(장('261203-ACADEMY-old', 옛)), []);
  assert.ok(판정(장('261203-ACADEMY-old', 옛), { RSI강제: true }).length);
  assert.ok(판정(장('261203-ACADEMY-old', { ...옛, 기록: null })).length, '파일 이름과 만든날을 함께 앞당겨도 첫 기록 날짜로 본다');
  assert.deepEqual(키(판정(장(ID, 빈))), ['evidence-shortage', 'gap-missing', 'measure-path-missing', 'target-missing']);
  assert.deepEqual(판정(장(ID)), []);
  assert.ok(판정(장(ID, 빈)).every((x) => x.종류 === 'RSI' && x.글));
});

test('날짜 위조: 만든날을 앞당기면 거절하고, 초안은 보지 않는다', () => {
  assert.deepEqual(키(판정(장(ID, { 만든날: '2026-12-03' }))), ['date-mismatch']);
  assert.match(판정(장(ID, { 만든날: '2026-12-03' }))[0].글, /파일 이름 날짜와 만든날이 다르다/);
  for (const 상태 of ['설계중', '보류', '버림']) assert.deepEqual(판정(장(ID, { 상태, 근거: [], 만든날: '2026-12-01' })), []);
  for (const 상태 of ['닫음', '유호님께']) assert.deepEqual(판정(장(ID, { 상태, 근거: [] })), []);
  assert.ok(판정(장(ID, { 상태: '설계중', 근거: [] }), { 대상상태: '기획됨' }).length);
});

test('등록 도메인과 주소 뽑기', () => {
  for (const [u, d] of [['https://www.duolingo.com/a', 'duolingo.com'], ['https://m.blog.naver.com/x', 'naver.com'], ['https://old.reddit.com/r', 'reddit.com'], ['https://a.b.co.kr/x', 'b.co.kr'],
    ['https://x.ac.uk', 'x.ac.uk'], ['https://shop.foo.com.au', 'foo.com.au'], ['https://new.co.jp/', 'new.co.jp'], ['https://youtu.be/1', 'youtube.com'], ['http://127.0.0.1/', ''], ['http://localhost/', ''], ['ftp://a.com/', '']]) {
    assert.equal(RSI.등록도메인(u), d, u);
  }
  assert.deepEqual(RSI.글주소들('[글](https://a.com/x_(y)) https://b.com에서 본 https://c.com/z.'), ['https://a.com/x_(y)', 'https://b.com', 'https://c.com/z']);
});

test('독립 출처 둘과 30일: 같은 도메인 · 생짜 주소 · 미래 날짜 · 31일 전 · 부정 줄을 세지 않는다', () => {
  const 본 = (근거, o) => 키(판정(장(ID, { 근거 }), o));
  assert.deepEqual(본(두출처), []);
  assert.deepEqual(본(['- https://a.duolingo.com/1 (2026-12-01 확인)', '- https://b.duolingo.com/2 (2026-12-01 확인)']), ['evidence-shortage']);
  assert.deepEqual(본(['- https://a.com/1', '- https://b.com/2']), ['evidence-shortage']);
  assert.deepEqual(본(['- https://a.com/1 (2026-12-01 확인)', '- https://b.com/2 (2026-12-06 확인)']), ['evidence-shortage'], '미래 날짜');
  assert.deepEqual(본(['- https://a.com/1 (2026-12-01 확인)', '- https://b.com/2 (2026-11-31 확인)']), ['evidence-shortage'], '없는 날짜');
  assert.deepEqual(본(['- https://a.com/1 (2026-12-01 확인)', '- https://b.com/2 (2026-11-04 확인)']), ['evidence-stale'], '31일');
  assert.deepEqual(본(['- https://a.com/1 (2026-12-05 확인)', '- https://b.com/2 (2026-11-05 확인)']), [], '0일과 30일');
  for (const 말 of ['근거로 쓰지 않는다', '참고 안 함', '참고하지 않는다']) assert.deepEqual(본([두출처[0], `${두출처[1]} ${말}`]), ['evidence-shortage'], 말);
  for (const 앞 of ['- [제외]', '- 제외:', '- 기각:', '- **불채택:**']) assert.deepEqual(본([두출처[0], 두출처[1].replace('-', 앞)]), ['evidence-shortage'], 앞);
  for (const 말 of ['휴면 계정을 제외한 재방문율 30%', '광고 제외 유지율', '기각률이 낮다', '광고를 쓰지 않는다고 밝힘']) assert.deepEqual(본([두출처[0], `${두출처[1]} ${말}`]), [], 말);
  assert.deepEqual(본([두출처[0], '- https://synk.im/korean/ (2026-12-04 확인)']), ['evidence-shortage'], '우리 화면');
});

test('커밋된 수집함만 믿는다: 글만으로 채택을 증명하지 못하고, 거짓 근거와 「안 씀」을 막는다', (t) => {
  const { 수집함 } = 자리(t);
  const 본 = (근거, id = ID, 덧 = {}) => 키(판정(장(id, { 근거, ...덧 }), { 수집함폴더: 수집함 }));
  const 채택 = ['- 수집카드:benchmark:good 유호님 써 볼 것'];
  assert.deepEqual(본(채택), ['evidence-shortage'], '수집함에 없다');
  줄(수집함, 'SHIFT', [{ 수집카드: 'benchmark:good', 유호님결정: '써 볼 것', 근거상태: '확인됨', 출처: 'https://z.com/1' }]);
  assert.deepEqual(본(채택), ['evidence-shortage'], '다른 부서의 카드');
  줄(수집함, 'ACADEMY', [
    { 수집카드: 'benchmark:good', 유호님결정: '써 볼 것', 근거상태: '미확인', 출처: 'https://a.com/1' },
    { 수집카드: 'benchmark:fake', 유호님결정: '써 볼 것', 근거상태: '실패', 출처: 'https://b.com/1' },
    { 수집카드: 'benchmark:hold', 유호님결정: '보류', 근거상태: '확인됨', 출처: 'https://c.com/1' },
    { 유호님결정: '안 씀', 출처: 'https://www.duolingo.com/a?utm_source=q' },
    { 출처: 'https://d.com/1' }, { 출처: 'https://e.com/1', 날짜: '2026-10-01' },
  ]);
  fs.appendFileSync(path.join(수집함, 'ACADEMY.jsonl'), '깨진 줄\n');
  assert.deepEqual(본(채택), []);
  assert.deepEqual(본(['- collected:benchmark:good.']), []);
  assert.deepEqual(본(['- 수집카드:benchmark:fake']), ['evidence-rejected', 'evidence-shortage']);
  assert.deepEqual(본(['- 수집카드:benchmark:hold']), ['evidence-shortage']);
  assert.deepEqual(본([...채택, 두출처[0]]), ['evidence-rejected'], '추적 매개변수가 달라도 같은 주소다');
  assert.deepEqual(본(['- https://d.com/1', '- https://c.com/1']), [], '수집함 날짜로 확인된다');
  assert.deepEqual(본(['- https://d.com/1', '- https://e.com/1']), ['evidence-stale']);
  assert.deepEqual(본(['- tools/a.js 실패 3건 https://b.com/1'], '261204-ALL-xxx', 내부), ['evidence-rejected'], '전체 장도 막는다');
  assert.deepEqual(키(판정(장(ID, { 근거: 채택 }), { 수집함폴더: path.join(수집함, '없음'), 수집함글: { ACADEMY: fs.readFileSync(path.join(수집함, 'ACADEMY.jsonl'), 'utf8') } })), [], '원격 글');
});

test('전체 장: 고객 화면 우회를 막고 저장소 경로와 사건 근거를 함께 요구한다', () => {
  const 본 = (근거, 덧 = 내부) => 키(판정(장('261204-ALL-xxx', { ...덧, 근거 })));
  assert.ok(본(['- tools/a.js 실패 3건'], { 검수행: '고객 화면 + 백엔드' }).includes('dept-customer-screen'));
  for (const 글 of ['- tools/오리진판.js 실패 3건', '- tools/a.js 실패 3건이 났다', '- `docs/a.md` 커밋 1ec2982a6a', '- tests/x.test.js 회고 c48be2cecaaa', '- experiences/a/ 261202-ACADEMY-idiom', '- desktop/src/a.cjs https://a.com/x']) assert.deepEqual(본([글]), [], 글);
  for (const 글 of ['- tools/오리진판.js가 느리다', '- 실패 3건', '- https://a.com/docs/x 3건', '- tools/a.js 2026-12-02에 12월 3일에 봄', '- 기각: tools/a.js 실패 3건',
    '- docs/오리진/판/261202-ACADEMY-idiom-daily.md', '- tools/a-1ec2982a6a.js를 본다', '- docs/실패_3건.md', '- tools/a.js 2주요 기능']) assert.deepEqual(본([글]), ['internal-evidence-missing'], 글);
});

test('격차: 기준과 설명이 함께 있어야 하고 채움말을 받지 않는다', () => {
  const 본 = (s) => 키(판정(장(ID, { 격차: [s] }))).length === 0;
  for (const s of ['- 격차: ACADEMY 약점 ② 내가 틀린 말만 모아 주지 않는다', '- 벤치마크 대비 격차: 자산/ACADEMY.md 기준으로 이어 듣기가 없다', '- 우리 격차: experiences/idiom-daily/ 는 소리가 없다',
    '- **격차:** /korean/idioms/ 화면은 오답을 한 번만 낸다', '- 격차: https://synk.im/korean/idioms/ 는 오답을 한 번만 낸다']) assert.ok(본(s), s);
  for (const s of ['- 격차:', '- 격차: 있음', '- 격차: 전반적으로 많이 부족하다고 느낀다', '- 격차: ACADEMY 약점 ②', '- 격차: experiences/idiom-daily/app.js', '- 격차: ACADEMY 약점 ① 추후 보강 예정입니다', '- 격차: SHIFT 약점 ① 결과를 먼저 보여 주지 않는다',
    '- 격차: https://a.com/docs/x 는 우리보다 훨씬 낫다']) assert.ok(!본(s), s);
});

test('14일 목표와 측정 경로: 열쇠와 기간의 숫자를 세지 않는다', () => {
  const 본 = (목표, 경로 = '/korean/idioms/') => 키(판정(장(ID, { 재는값: [...화면재는값.slice(0, 2), ...(경로 ? [`- 측정 경로: ${경로}`] : []), 목표] })));
  for (const s of ['- 14일 목표: 방문 30회', '- 14일 목표: 전환율 20%', '- 14일 목표: 14일 안에 방문 14회', '- 14일 목표: 완료 5건', '- 14일 목표: 평균 30초 이하']) assert.deepEqual(본(s), [], s);
  for (const s of ['- 14일 목표: 많이', '- 14일 목표: 14일 뒤에 본다', '- 목표: 2026-12-18까지 본다', '- 목표: 30', '- 14일 목표:', '- 14일 목표: 2주요 기능', '- 목표: 방문 30회']) assert.deepEqual(본(s), ['target-missing'], s);
  for (const p of [null, 'korean', '/korean', '/.../', '나중에']) assert.deepEqual(본('- 14일 목표: 방문 30회', p), ['measure-path-missing'], String(p));
  assert.deepEqual(본('- 14일 목표: 방문 30회', '`/korean/idioms/`'), []);
  assert.deepEqual(키(판정(장(ID, { 검수행: '콘텐츠', 재는값: ['- 목표: 조회 100회'] }))), []);
});

test('집은 뒤: 기록에 「근거 「통과 …」」을 남기고 31일 뒤에도 검수중 · 반영까지 막지 않는다', (t) => {
  const { 폴더, 저장소 } = 자리(t);
  쓰기(폴더, ID, { 검수행: '콘텐츠' });
  const 옵 = { 폴더, 저장소, id: ID, 누가: '구현' };
  const r = 판.상태옮기기({ ...옵, 새상태: '만드는중', 현재ms: 지금, 글: '검수 「첫 검수 통과」를 노린다' });
  assert.match(r.기록줄, /설계 「[0-9a-f]{12}」 근거 「통과 2026-12-05」 글: 검수/);
  const 읽은 = 판.장불러오기(path.join(폴더, `${ID}.md`));
  const e = 읽은.기록.at(-1);
  assert.equal(e.덧말.설계, 판.설계지문(읽은));
  assert.equal(e.덧말.근거, '통과 2026-12-05');
  assert.equal(e.글, '검수 「첫 검수 통과」를 노린다');
  assert.equal(e.덧말.검수, undefined);
  const 뒤 = 시각('2027-01-20');
  assert.equal(판.점검({ 폴더, 저장소, 현재ms: 뒤 }).걸린수, 0);
  판.상태옮기기({ ...옵, 새상태: '검수중', 현재ms: 뒤 });
  판.상태옮기기({ ...옵, 새상태: '반영됨', 현재ms: 뒤, 검수: '첫 검수 통과', 검수자: 'GPT' });
  assert.equal(판.점검({ 폴더, 저장소, 현재ms: 뒤 }).걸린수, 0);
  // 아직 집지 않은 장은 같은 날에 막힌다.
  쓰기(폴더, '261204-ACADEMY-late', { 검수행: '콘텐츠' });
  assert.throws(() => 판.상태옮기기({ ...옵, id: '261204-ACADEMY-late', 새상태: '만드는중', 현재ms: 뒤 }), /최근 30일/);
  // 시행 전 장의 기록 줄은 그대로다.
  쓰기(폴더, '261203-ACADEMY-old', { 만든날: '2026-12-03', 근거: ['- https://a.com/1'], 검수행: '콘텐츠', 기록: ['- 2026-12-03 09:00 기획: 기획됨 — 새로 만듦'] });
  assert.doesNotMatch(판.상태옮기기({ ...옵, id: '261203-ACADEMY-old', 새상태: '만드는중', 현재ms: 지금 }).기록줄, /근거 「/);
});

test('기획됨으로 올릴 때도 관문을 본다(설계중 · 보류)', (t) => {
  const { 폴더, 저장소 } = 자리(t);
  for (const [id, 상태] of [['261204-ACADEMY-aaa', '설계중'], ['261204-ACADEMY-bbb', '보류']]) {
    쓰기(폴더, id, { 상태, 근거: ['- https://a.com/1'] });
    assert.equal(판.점검({ 폴더, 저장소, ids: [id], 현재ms: 지금 }).걸린수, 0);
    assert.throws(() => 판.상태옮기기({ 폴더, 저장소, id, 새상태: '기획됨', 누가: '기획', 현재ms: 지금 }), (e) => e.코드 === 3 && /RSI 관문/.test(e.message));
    쓰기(폴더, id, { 상태 });
    판.상태옮기기({ 폴더, 저장소, id, 새상태: '기획됨', 누가: '기획', 현재ms: 지금 });
  }
});

test('요청발행: 미리 보기는 쓰지 않고, 같은 사유는 한 번만, answered 뒤에는 다시 낸다', (t) => {
  const { 요청, 큐 } = 자리(t);
  fs.writeFileSync(요청, '# 수집 요청\r\n\r\n## ACADEMY\r\n\r\n- [x] 끝난 것\r\n\r\n## SHIFT\r\n');
  const c = 장(ID, { 제목: '관용구 듣기 <!-- 카드:x --> ' + ['C:', 'Users', 'a'].join('/') + ' me' + '@example.com ' + ['010', '1234', '5678'].join('-') });
  const 걸림 = [{ 사유키: 'evidence-shortage' }, { 사유키: 'target-missing' }];
  const 부름 = (o = {}) => RSI.요청발행({ 장: c, 걸림들: 걸림, 요청파일: 요청, 큐파일: 큐, 지금ms: 지금, 실행: true, ...o });
  const 앞 = fs.readFileSync(요청, 'utf8');
  assert.equal(부름({ 실행: false }).발행.length, 1);
  assert.equal(fs.readFileSync(요청, 'utf8'), 앞);
  assert.ok(!fs.existsSync(큐) && !fs.existsSync(`${큐}.lock`));
  const r = 부름();
  assert.deepEqual(r.고칠것, ['target-missing']);
  assert.equal(r.발행[0].열쇠, `${ID}::evidence-shortage`);
  const q = JSON.parse(fs.readFileSync(큐, 'utf8'));
  assert.equal(q.version, 1);
  assert.deepEqual(Object.keys(q.requests[0]), ['cardId', 'reasonKey', '부서', '질문', '핵심어', 'status', 'createdAt']);
  assert.ok(q.requests[0].핵심어.length >= 2);
  const 글 = fs.readFileSync(요청, 'utf8');
  assert.ok(글.includes(`- [ ] ${q.requests[0].질문} <!-- 카드:${ID} -->\r\n`));
  assert.doesNotMatch(글, /Users|me@example|010-1234|카드:x/);
  assert.deepEqual(요청초점(글, 'ACADEMY').length, 1, '수집 쪽 파서가 읽는다');
  assert.equal(부름().이미열림.length, 1);
  assert.equal(fs.readFileSync(요청, 'utf8'), 글, '멱등');
  // 큐만 쓰고 멈춘 자리를 마저 잇는다.
  fs.writeFileSync(요청, 앞);
  부름();
  assert.equal(fs.readFileSync(요청, 'utf8'), 글);
  // 연계 도구가 같은 줄을 닫고, 그 뒤에는 다시 낼 수 있다.
  const 닫음 = 연계.요청줄닫기(글, q.requests[0]);
  assert.equal(닫음.닫음, true);
  fs.writeFileSync(요청, 닫음.글);
  q.requests[0].status = 'answered';
  fs.writeFileSync(큐, JSON.stringify(q));
  assert.equal(부름().발행.length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(큐, 'utf8')).requests.map((x) => x.status), ['answered', 'open']);
  fs.writeFileSync(큐, '깨짐');
  assert.throws(() => 부름(), /큐의 꼴/);
  assert.ok(!fs.existsSync(`${큐}.lock`));
});

test('요청발행: 부서마다 열린 줄은 둘까지고, 자리가 나면 기다리던 것을 연다. 전체 장은 내지 않는다', (t) => {
  const { 요청, 큐 } = 자리(t);
  fs.writeFileSync(요청, '# 수집 요청\n\n## ACADEMY\n\n- [ ] 사람이 적은 요청\n\n## LIFE\n');
  const 부름 = (id, 키들 = ['evidence-shortage']) => RSI.요청발행({ 장: 장(id), 걸림들: 키들.map((사유키) => ({ 사유키 })), 요청파일: 요청, 큐파일: 큐, 지금ms: 지금, 실행: true });
  assert.equal(부름('261204-ACADEMY-aaa', ['evidence-shortage', 'gap-missing']).발행.length, 2);
  assert.equal(부름('261204-ACADEMY-bbb').대기.length, 1);
  assert.equal(부름('261204-ACADEMY-bbb').대기.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(큐, 'utf8')).requests.length, 3);
  assert.equal(fs.readFileSync(요청, 'utf8').match(/<!-- 카드:/g).length, 2);
  assert.equal(부름('261204-LIFE-ccc').발행.length, 1, '다른 부서는 따로 센다');
  fs.writeFileSync(요청, fs.readFileSync(요청, 'utf8').replace(/- \[ \] (.*카드:261204-ACADEMY-aaa)/, '- [x] $1'));
  assert.equal(부름('261204-ACADEMY-bbb').발행.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(큐, 'utf8')).requests.find((x) => x.cardId === '261204-ACADEMY-bbb').status, 'open');
  assert.deepEqual(부름('261204-ALL-xxx'), { 건너뜀: true, 까닭: '부서 ALL(전체) 카드는 외부 수집 요청 대상이 아니다' });
  assert.equal(부름('261204-ACADEMY-ddd', ['target-missing']).건너뜀, true);
});

test('요청발행과 연계가 이어진다: 낸 요청이 새 근거로 자동 마감된다', async (t) => {
  const { dir, 수집함, 요청, 큐 } = 자리(t);
  fs.writeFileSync(요청, '# 수집 요청\n\n## ACADEMY\n');
  RSI.요청발행({ 장: 장(ID), 걸림들: [{ 사유키: 'evidence-shortage' }], 요청파일: 요청, 큐파일: 큐, 지금ms: 지금, 실행: true });
  const 원천 = path.join(dir, '원천');
  스냅샷쓰기(원천, [항목('new', { title: '관용구 듣기 연습 서비스' }), 항목('new2', { title: '관용구 듣기 앱' })]);
  const r = await 연계.동기화({ 원천, 수집함, 지금, 실행: true });
  assert.equal(r.마감.length, 1);
  assert.match(fs.readFileSync(요청, 'utf8'), /- \[x\] .*<!-- 카드:261204-ACADEMY-listen -->/);
});

test('슬롯배분정렬: ALL 25% 강제 상한, 0건 부서 먼저, 차례 1 ALL은 제 자리, 개편일 앞 일은 세지 않는다', () => {
  const 것 = (부서, n, 차례 = 5) => ({ 장: { id: `${부서}-${n}`, 머리: { 부서, 상태: '기획됨', 차례: String(차례) }, 기록: [] } });
  const 최근 = (전체, 부서수, 부서 = 'ACADEMY') => [...Array(전체).keys()].map((i) => ({ id: `o${i}`, 머리: { 부서: 'ALL', 상태: '반영됨' }, 기록: [{ 상태: '반영됨', ms: 지금 - 86400000 }] }))
    .concat([...Array(부서수).keys()].map((i) => ({ id: `d${i}`, 머리: { 부서, 상태: '만드는중' }, 기록: [] })));
  const 새 = [것('ALL', 1), 것('ACADEMY', 1), 것('ALL', 2), 것('MARKETING', 1)];
  const 개편일 = '2026-11-01'; // 시험 판의 날짜(12월 초)가 모두 개편 뒤가 되게
  const 돌림 = (목록, 장들, 덧 = {}) => { const r = RSI.슬롯배분정렬(목록, 장들, { 지금ms: 지금, 개편일, ...덧 }); return { 줄: r.목록.map((x) => x.장.id), ...r.배분 }; };
  const 원래 = 새.map((x) => x.장.id);
  // ALL을 하나 더 집으면 25%를 넘는가: 4 × (최근ALL + 1) > 최근총수 + 1
  for (const [전체, 총, 걸림] of [[0, 0, true], [0, 2, true], [0, 3, false], [1, 5, true], [1, 7, false], [2, 10, true], [2, 11, false], [4, 5, true]]) {
    const r = 돌림(새, 최근(전체, 총 - 전체));
    assert.equal(r.적용됨, 걸림, `${전체}/${총}`);
    assert.equal(r.allQuotaExceeded, 걸림, `${전체}/${총}`);
    assert.deepEqual([r.최근전체수, r.최근ALL수, r.최근총수, r.상한비율], [전체, 전체, 총, 0.25]);
    if (!걸림) assert.deepEqual(r.줄, 원래);
  }
  assert.deepEqual(돌림(새, 최근(4, 1)).줄, ['MARKETING-1', 'ACADEMY-1', 'ALL-1', 'ALL-2']);
  assert.deepEqual(돌림([것('ALL', 0, 1), ...새], 최근(4, 1)).줄, ['ALL-0', 'MARKETING-1', 'ACADEMY-1', 'ALL-1', 'ALL-2']);
  assert.deepEqual(돌림([것('ALL', 7, 1), 것('ALL', 8, 1), ...새], 최근(4, 1)).줄, ['ALL-7', 'MARKETING-1', 'ACADEMY-1', 'ALL-8', 'ALL-1', 'ALL-2'], '차례 1 예외는 맨 앞 하나뿐이다');
  assert.deepEqual(돌림([것('ACADEMY', 9, 1), 것('ALL', 0, 1), 것('ALL', 1)], 최근(4, 1)).줄, ['ACADEMY-9', 'ALL-0', 'ALL-1'], '앞에 있던 부서 장을 넘지 않는다');
  for (const 한쪽 of [[것('ALL', 1), 것('ALL', 2)], [것('ACADEMY', 1), 것('MARKETING', 1)]]) assert.equal(돌림(한쪽, 최근(4, 1)).적용됨, false);
  // 강제상한: 부서 장이 있으면 차례 1 예외 하나만 남기고 초과 ALL 장을 뺀다
  const 강제 = 돌림([것('ALL', 0, 1), ...새], 최근(4, 1), { 강제상한: true });
  assert.deepEqual([강제.줄, 강제.뺀ALL], [['ALL-0', 'MARKETING-1', 'ACADEMY-1'], ['ALL-1', 'ALL-2']]);
  assert.deepEqual(돌림(새, 최근(0, 7), { 강제상한: true }).줄, 원래, '상한 안이면 빼지 않는다');
  // 살아 있는 공유 선점도 표본에 든다(아직 판에 적히지 않은 다른 워크트리의 장)
  const 선점 = 돌림(새, 최근(0, 3), { 선점들: [{ card_id: '261208-ALL-leased' }, { card_id: 'd0' }] });
  assert.deepEqual([선점.최근ALL수, 선점.최근총수, 선점.allQuotaExceeded], [1, 4, true], '같은 장은 두 번 세지 않는다');
  const 옛 = [{ id: 'o', 머리: { 부서: 'ALL', 상태: '반영됨' }, 기록: [{ 상태: '반영됨', ms: 지금 - 15 * 86400000 }] }];
  assert.equal(돌림(새, 옛).최근총수, 0, '14일보다 오래된 것은 세지 않는다');
  // 기본 개편일(2026-12-07) 앞에 반영된 일은 세지 않고, 지금 도는 장은 센다
  const 기본 = RSI.슬롯배분정렬(새, 최근(4, 1), { 지금ms: 지금 }).배분;
  assert.deepEqual([RSI.개편일, 기본.최근ALL수, 기본.최근총수], ['2026-12-07', 0, 1]);
});

const 값목록 = (출처, ...값) => 값.map((v) => ({ 값: v, 확인: '확인됨', 출처 }));
function 항목(n, 덧 = {}) {
  const url = `https://www.product-${n}.kr/app?utm_source=x`;
  return {
    id: `benchmark:${n}`, title: `제품 ${n}`, url, officialUrl: null, organizer: null, summary: '요약', whyUs: '화면에서 작게 시험한다', dept: 'ACADEMY', depts: ['ACADEMY'],
    screenStatus: 'pass', 유호님결정: null, decidedAt: null, 근거상태: '확인됨', 수치확인됨: true, preScore: 80, 점수항목: { 근거: 25, 수치: 20, 분해표: 20, 결정: 0, 우선: 10 }, firstSeenDate: '2026-12-03', lastSeenDate: '2026-12-04',
    teardown: { 대상부서: ['ACADEMY'], 핵심흐름: 값목록(url, '가→나'), 첫가치체감: 값목록(url, '3분'), 전환장치: 값목록(url, '알림'), 검증수치: 값목록(url, '평점 4.8'), 한계주의: 값목록(url, '로그인'), 형식: [], 잘된까닭: [] }, ...덧,
  };
}
function 스냅샷쓰기(원천, items, suppressed = [], seq = 1) {
  const failed = [];
  const contentHash = 내용해시({ items, suppressed, failed });
  const v = { schema: 스냅샷꼴, seq, exportedAt: new Date(지금).toISOString(), contentHash, items, suppressed, failed, counts: { totalCards: 9, items: items.length, adopted: 0, passed: 0, suppressed: suppressed.length, failedAdopted: 0, unclassified: 0, frozenDropped: 0 } };
  assert.equal(오리진스냅샷검사(v).까닭, null);
  fs.mkdirSync(path.join(원천, '2026-12-04'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-12-04', `오리진-${String(seq).padStart(6, '0')}-${contentHash.slice(0, 12)}.json`), JSON.stringify(v));
}

test('후보사전채점: 구현가능과 조사필요를 가르고, 기각 · 인용 · 중복을 빼고, 차례가 늘 같다', (t) => {
  const { dir, 폴더, 수집함 } = 자리(t);
  const 원천 = path.join(dir, '원천'), 자산 = path.join(dir, '자산');
  fs.mkdirSync(자산, { recursive: true });
  스냅샷쓰기(원천, [항목('a'), 항목('b', { 근거상태: '미확인' }), 항목('c', { 근거상태: '미확인', 유호님결정: '써 볼 것', screenStatus: 'pending' }), 항목('cited'),
    항목('p', { dept: 'MARKETING', depts: ['MARKETING'] })], [{ id: 'benchmark:no', url: 'https://no.com/1', officialUrl: null, decidedAt: '2026-12-01T00:00:00Z' }]);
  줄(수집함, 'ACADEMY', [
    { 수집카드: 'benchmark:b', 출처: 'https://product-b.kr/app', 근거상태: '확인됨' }, // 같은 주소의 확인된 줄이 있으면 구현가능
    { 출처: 'https://no.com/1', 근거상태: '확인됨' }, { 출처: 'https://fail.com/1', 근거상태: '실패', 유호님결정: '써 볼 것' },
    { 출처: 'https://old.com/1', 지표: '평점 4.8(2026-12-03 확인)' }, { 출처: 'https://raw.com/1', 지표: '평점 4.8' }, { 제목: '주소 없음' },
    { 출처: 'https://tie-b.com/1', 근거상태: '확인됨' }, { 출처: 'https://tie-a.com/1', 근거상태: '확인됨' },
  ]);
  쓰기(폴더, '261202-ACADEMY-x', { 근거: ['- https://product-cited.kr/app'] });
  const 돌림 = (o = {}) => RSI.후보사전채점({ 원천, 수집함, 판: 폴더, 자산, ...o });
  const r = 돌림();
  const 출처 = (목록) => 목록.map((x) => new URL(x.출처).hostname.replace('www.', ''));
  assert.deepEqual(new Set(출처(r.구현가능)), new Set(['product-a.kr', 'product-b.kr', 'product-c.kr', 'product-p.kr', 'old.com', 'tie-a.com', 'tie-b.com']));
  assert.deepEqual(출처(r.조사필요), ['raw.com']);
  assert.deepEqual([r.제외['안 씀'], r.제외['근거 실패'], r.제외['판에 인용됨'], r.제외['주소 없음'], r.제외['같은 주소']], [1, 1, 1, 1, 1]);
  assert.equal(출처(r.구현가능)[0], 'product-p.kr', '장이 하나도 없는 부서가 같은 근거에서 앞선다');
  const 끝 = 출처(r.구현가능);
  assert.ok(끝.indexOf('tie-a.com') + 1 === 끝.indexOf('tie-b.com'), '동점은 출처 순');
  assert.ok(r.구현가능.every((x) => x.점수 >= 0 && x.점수 <= 100 && !/utm_/.test(x.출처)));
  assert.deepEqual(돌림(), r);
  assert.deepEqual(출처(돌림({ 부서: 'MARKETING' }).구현가능), ['product-p.kr']);
  assert.equal(돌림({ 상위: 2 }).구현가능.length, 2);
  assert.ok(!fs.existsSync(path.join(원천, '결정장부.json')), '읽기만 한다');
  스냅샷쓰기(원천, [항목('home', { url: 'https://corp.kr/b', officialUrl: 'https://corp.kr/' }), 항목('mail', { url: 'https://x.kr/u/hong%2540example.com' })], [{ id: 'benchmark:a', url: 'https://product-a.kr/app', officialUrl: 'https://corp.kr/', decidedAt: '2026-12-04T00:00:00Z' }], 2);
  fs.appendFileSync(path.join(수집함, 'ACADEMY.jsonl'), JSON.stringify({ 부서: 'ACADEMY', 수집카드: 'benchmark:a', 출처: 'https://corp.kr/', 근거상태: '확인됨' }) + '\n');
  const 다음 = 돌림({ 상위: 50 });
  assert.ok(다음.구현가능.some((x) => x.수집카드 === 'benchmark:home'), '버린 카드의 홈페이지는 같은 회사의 다른 기능을 막지 않는다');
  assert.ok(!다음.구현가능.some((x) => x.수집카드 === 'benchmark:a'));
  assert.doesNotMatch(JSON.stringify(다음), /hong/);
  fs.writeFileSync(path.join(원천, '결정장부.json'), '깨짐');
  assert.throws(() => 돌림(), /장부가 깨져/);
});

test('실제 명령: 오리진판 점검 · 다음 · 상태와 오리진RSI 세 명령', (t) => {
  const { dir, 폴더, 저장소, 요청, 큐 } = 자리(t);
  const 환경 = { SYNK_ORIGIN_BOARD_DIR: 폴더, SYNK_ORIGIN_BOARD_GIT: 저장소 };
  const 판명령 = (...a) => 실행(판도구, a, 환경), RSI명령 = (...a) => 실행(RSI도구, a, 환경);
  쓰기(폴더, '261204-ALL-infra', { ...내부, 근거: ['- tools/a.js 실패 3건'], 차례: 2 });
  쓰기(폴더, '261204-MARKETING-show', { 검수행: '콘텐츠', 격차: ['- 격차: MARKETING 약점 ① 사례는 전후를 나란히 보인다'], 차례: 5 });
  쓰기(폴더, '261204-ACADEMY-bad', { 근거: ['- https://a.com/1'], 차례: 1 });
  쓰기(폴더, '261202-ALL-busy', { ...내부, 만든날: '2026-12-02', 상태: '만드는중', 근거: ['- tools/a.js'], 기록: ['- 2026-12-05 11:00 구현: 만드는중'] });
  쓰기(폴더, '261202-ALL-left', { ...내부, 만든날: '2026-12-02', 상태: '만드는중', 근거: ['- tools/a.js'], 기록: ['- 2026-12-02 09:00 기획: 기획됨', '- 2026-12-05 11:00 구현: 만드는중', '- 2026-12-05 11:30 구현: 놓음 — 못 끝냄'] });

  const 점검 = 판명령('점검');
  assert.equal(점검.status, 1, 점검.stderr);
  assert.match(점검.stdout, /261204-ACADEMY-bad/);
  assert.match(점검.stdout, /독립 출처/);
  const 다음 = JSON.parse(판명령('다음', '--수', '3', '--json').stdout);
  assert.deepEqual(다음.장.map((x) => x.id), ['261202-ALL-left', '261204-MARKETING-show', '261204-ALL-infra'], '이어받기가 먼저, 그다음 부서 장');
  assert.equal(다음.배분.적용됨, true);
  assert.deepEqual(다음.뺀것.map((x) => x.id), ['261204-ACADEMY-bad']);
  assert.match(판명령('다음').stdout, /^배분: /m);
  assert.equal(판명령('상태', '261204-ACADEMY-bad', '만드는중', '--누가', '구현').status, 3);
  assert.equal(판명령('상태', '261204-MARKETING-show', '만드는중', '--누가', '구현').status, 0);
  assert.match(fs.readFileSync(path.join(폴더, '261204-MARKETING-show.md'), 'utf8'), /근거 「통과 2026-12-05」/);

  const 막힘 = 판명령('점검', '--요청발행');
  assert.match(막힘.stderr, /경고: .*공용 요청을 쓰지 않는다/);
  assert.ok(!fs.existsSync(요청) && !fs.existsSync(큐));
  assert.equal(판명령('점검', '--큐', 큐).status, 2);
  assert.equal(판명령('점검', '--요청발행', '--큐', 큐).status, 2, '짝으로만 바꾼다');
  assert.equal(판명령('점검', '--요청발행', '--큐', 큐, '--요청', 큐).status, 2, '같은 파일');
  assert.equal(RSI명령('요청발행', '261204-ACADEMY-bad', '--큐', 큐).status, 2);
  assert.match(판명령('점검', '--요청발행', '--요청', 요청, '--큐', 큐).stdout, /요청 261204-ACADEMY-bad: 새로 1/);
  assert.match(fs.readFileSync(요청, 'utf8'), /## ACADEMY[\s\S]*- \[ \] .*<!-- 카드:261204-ACADEMY-bad -->/);

  assert.match(RSI명령('요청발행', '261204-ACADEMY-bad').stdout, /미리 보기/);
  assert.equal(RSI명령('요청발행', '261204-ACADEMY-bad', '--실행').status, 2, '공용 큐 보호');
  assert.equal(JSON.parse(RSI명령('요청발행', '261204-ACADEMY-bad', '--요청', 요청, '--큐', 큐, '--실행', '--json').stdout).이미열림.length, 1);
  assert.match(RSI명령('요청발행', '261204-ALL-infra').stdout, /외부 수집 요청 대상이 아니다/);
  const 쿼터 = JSON.parse(RSI명령('쿼터', '--판', 폴더, '--json').stdout);
  assert.deepEqual([쿼터.최근전체수, 쿼터.최근총수, 쿼터.부서먼저], [2, 3, true]);
  const 채점 = RSI명령('사전채점', '--수집함', path.dirname(요청), '--원천', path.join(dir, '없음'), '--자산', path.join(dir, '없음'), '--json');
  assert.equal(채점.status, 0, 채점.stderr);
  assert.equal(JSON.parse(채점.stdout).구현가능.length, 0);
  for (const a of [[], ['모름'], ['쿼터', '--일수', '0'], ['요청발행'], ['사전채점', '--부서', 'ALL']]) assert.equal(RSI명령(...a).status, 2, a.join(' '));
});

test('점검 --원격은 뒤처진 사본이 아니라 origin/master의 수집함을 본다', (t) => {
  const { dir } = 자리(t);
  const git = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=', ...a], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  const 원격 = path.join(dir, '원격'), 사본 = path.join(dir, '사본');
  const 놓기 = (p, 글) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 글); };
  fs.mkdirSync(원격);
  git(원격, 'init', '-q', '-b', 'master');
  놓기(path.join(원격, 'a.txt'), '1');
  git(원격, 'add', '-A'); git(원격, 'commit', '-qm', '1');
  git(dir, 'clone', '-q', 원격, 사본);
  놓기(path.join(원격, 'docs/오리진/판', `${ID}.md`), 장글({ 근거: ['- 수집카드:benchmark:good https://a.com/1'] }));
  놓기(path.join(원격, 'docs/오리진/수집함/ACADEMY.jsonl'), `${JSON.stringify({ 수집카드: 'benchmark:good', 유호님결정: '써 볼 것', 출처: 'https://a.com/1' })}\n`);
  git(원격, 'add', '-A'); git(원격, 'commit', '-qm', '2');
  const r = 판.다음({ 저장소: 사본, 원격: true, 현재ms: 지금 });
  assert.equal(r.출처, 'origin/master');
  assert.deepEqual(r.장.map((x) => x.id), [ID], JSON.stringify(r.뺀것));
  assert.equal(판.점검({ 저장소: 사본, 원격: true, 현재ms: 지금 }).걸린수, 0);
  const 읽은 = 판.원격판읽기({ 저장소: 사본 });
  assert.match(읽은.sha, /^[0-9a-f]{40}$/);
  assert.deepEqual([읽은.수집함글.SHIFT, 읽은.수집함글.기각색인, 읽은.수집함오류], ['', null, []], '없는 파일은 빈 값');
  // 읽는 사이에 origin/master가 움직여도 처음 정한 커밋에서만 읽는다
  const cp = require('node:child_process');
  const 깃부름 = [];
  const 원래 = cp.spawnSync;
  cp.spawnSync = (명령, a, o) => { if (명령 === 'git') 깃부름.push({ a, 읽을것: String(o?.input || '').split('\n').filter(Boolean) }); return 원래(명령, a, o); };
  try {
    const 경로 = require.resolve('../tools/오리진판.js'), 앞모듈 = require.cache[경로];
    delete require.cache[경로];
    require('../tools/오리진판.js').원격판읽기({ 저장소: 사본 });
    require.cache[경로] = 앞모듈;
  } finally { cp.spawnSync = 원래; }
  assert.equal(깃부름.filter(({ a }) => a.includes('rev-parse')).length, 1);
  assert.ok(깃부름.find(({ a }) => a.includes('ls-tree')).a.includes(읽은.sha));
  // 장과 수집함 파일이 몇이든 git은 네 번(받기, 커밋 정하기, 목록, 한꺼번에 읽기)만 부른다
  assert.equal(깃부름.length, 4, 깃부름.map(({ a }) => a.join(' ')).join('\n'));
  const { 읽을것 } = 깃부름.find(({ a }) => a.includes('cat-file'));
  assert.ok(읽을것.length > 2 && 읽을것.every((x) => x.startsWith(`${읽은.sha}:docs/오리진/`)), 읽을것.join(' '));
  // 원격의 기각색인도 같은 커밋에서 읽는다
  놓기(path.join(원격, 'docs/오리진/수집함/ACADEMY.jsonl'), '');
  놓기(path.join(원격, 'docs/오리진/수집함/기각색인.json'), JSON.stringify({ version: 1, ids: ['benchmark:good'], urlSha256: [] }));
  git(원격, 'add', '-A'); git(원격, 'commit', '-qm', '3');
  assert.match(판.점검({ 저장소: 사본, 원격: true, 현재ms: 지금 }).장[0].까닭.join(), /수집카드:benchmark:good은 수집함에서 유호님이/);
  // 파일이 없는 것이 아닌 읽기 실패는 호출부에 알린다
  놓기(path.join(원격, 'docs/오리진/수집함/ACADEMY.jsonl'), '{"깨질":1}\n');
  git(원격, 'add', '-A'); git(원격, 'commit', '-qm', '4');
  git(사본, 'fetch', '-q', 'origin', 'master');
  const 객체 = spawnSync('git', ['rev-parse', 'origin/master:docs/오리진/수집함/ACADEMY.jsonl'], { cwd: 사본, encoding: 'utf8' }).stdout.trim();
  const 낱개 = path.join(사본, '.git', 'objects', 객체.slice(0, 2), 객체.slice(2));
  fs.chmodSync(낱개, 0o666);
  fs.writeFileSync(낱개, '깨짐');
  const 깨짐 = 판.점검({ 저장소: 사본, 원격: true, 현재ms: 지금, 요청발행: true });
  assert.deepEqual(깨짐.수집함오류, ['ACADEMY.jsonl']);
  assert.match(깨짐.안내.join(), /원격 수집함을 읽지 못함\(ACADEMY\.jsonl\)/);
  assert.match(깨짐.장[0].까닭.join(), /원격 수집함을 읽지 못해/);
  assert.match(깨짐.요청.경고, /요청을 내지 않았다/);
  assert.deepEqual(판.다음({ 저장소: 사본, 원격: true, 현재ms: 지금 }).수집함오류, ['ACADEMY.jsonl']);
});

test('기각색인: 수집함에 없던 카드 id와 게시물 주소도 막고, 「써 볼 것」 카드는 주소 기각보다 앞서며, 깨진 색인은 통과시키지 않는다', (t) => {
  const { 수집함 } = 자리(t);
  const 해시 = (u) => require('node:crypto').createHash('sha256').update(RSI.주소열쇠(u)).digest('hex');
  const 색인 = (v) => fs.writeFileSync(path.join(수집함, '기각색인.json'), typeof v === 'string' ? v : JSON.stringify(v));
  const 본 = (근거, 옵 = { 수집함폴더: 수집함 }) => 키(판정(장(ID, { 근거 }), 옵));
  const v = { version: 1, ids: ['benchmark:gone'], urlSha256: [해시('https://duolingo.com/a')] };
  assert.deepEqual(본(두출처), []);
  색인(v);
  assert.deepEqual(본(두출처), ['evidence-rejected']);
  assert.deepEqual(본([두출처[0].replace('/a ', '/a?utm_source=z '), 두출처[1]]), ['evidence-rejected'], '추적 매개변수가 달라도 같다');
  assert.deepEqual(본([두출처[0].replace('/a ', '/other '), 두출처[1]]), []);
  assert.deepEqual(본(['- 수집카드:benchmark:gone', ...두출처]), ['evidence-rejected', 'evidence-rejected']);
  assert.ok(본(두출처, { 수집함글: { 기각색인: JSON.stringify(v) } }).includes('evidence-rejected'), '원격 글');
  줄(수집함, 'ACADEMY', [{ 수집카드: 'benchmark:good', 유호님결정: '써 볼 것', 출처: 'https://duolingo.com/a' }]);
  assert.deepEqual(본(['- 수집카드:benchmark:good https://duolingo.com/a']), []);
  줄(수집함, 'ACADEMY', [{ 수집카드: 'benchmark:no', 유호님결정: '안 씀', 출처: 'https://corp.kr/' }, { 수집카드: 'benchmark:yes', 유호님결정: '써 볼 것', 출처: 'https://corp.kr/' }, { 수집카드: 'benchmark:ok', 근거상태: '확인됨', 출처: 'https://corp.kr/' }]);
  assert.deepEqual(본(['- 수집카드:benchmark:yes https://corp.kr/']), []);
  assert.ok(!본(['- 수집카드:benchmark:ok https://corp.kr/']).includes('evidence-rejected'), '버린 카드의 홈페이지는 다른 카드를 막지 않는다');
  assert.ok(본(['- 수집카드:benchmark:no']).includes('evidence-rejected'));
  for (const 나쁜 of ['{깨짐', { version: 2, ids: [], urlSha256: [] }, { version: 1, ids: [], urlSha256: ['https://x.kr'] }]) { 색인(나쁜); assert.ok(본(두출처).includes('reject-index-broken')); }
});

test('확인일: 한 줄의 주소 둘이 날짜 하나를 함께 쓰면 거절한다', () => {
  const 본 = (근거) => 키(판정(장(ID, { 근거 })));
  assert.deepEqual(본(['- https://a.com/1 https://b.com/2 (2026-12-01 확인)']), ['evidence-date-shared']);
  assert.deepEqual(본([...두출처, '- https://c.com/1, https://d.com/2 확인일: 2026-12-01']), ['evidence-date-shared']);
  assert.deepEqual(본([...두출처, '- https://c.com/1 https://d.com/2 날짜 없이 함께 봄']), []);
  assert.deepEqual(본(['- [https://a.com/1](https://a.com/1?utm_source=x) (2026-12-01 확인)', 두출처[1]]), [], '같은 주소를 두 번 적은 것은 하나다');
});

test('손으로 적은 만드는중: 도구의 「근거 「통과 …」」이 없으면 점검에서 거절하고, 있으면 나이로 다시 막지 않는다', (t) => {
  const { 폴더, 저장소 } = 자리(t);
  const 기획 = '- 2026-12-04 09:00 기획: 기획됨 — 새로 만듦', 집음 = '- 2026-12-05 09:00 구현: 만드는중 — 설계 「0123456789ab」 근거 「통과 2026-12-05」', 손 = '- 2026-12-05 09:00 구현: 만드는중 — 손으로';
  for (const 상태 of ['만드는중', '검수중', '반영됨']) {
    const 뒤 = 상태 === '만드는중' ? [] : [`- 2026-12-05 10:00 구현: ${상태}`];
    assert.deepEqual(키(판정(장(ID, { 상태, 기록: [기획, 손, ...뒤] }))), ['evidence-pass-missing'], 상태);
    assert.deepEqual(키(판정(장(ID, { 상태, 근거: [], 기록: [기획, 집음, ...뒤] }), { 지금ms: 시각('2027-03-01') })), [], 상태);
  }
  assert.deepEqual(키(판정(장(ID, { 상태: '만드는중', 기록: [기획, 집음, '- 2026-12-06 09:00 구현: 설계중', '- 2026-12-06 10:00 기획: 기획됨', 손.replace('12-05', '12-07')] }))), ['evidence-pass-missing'], '되돌린 뒤 다시 집을 때도 도구를 지나야 한다');
  assert.deepEqual(키(판정(장(ID, { 상태: '만드는중', 기록: [기획, 집음, '- 2026-12-06 09:00 구현: 검수중', '- 2026-12-06 10:00 구현: 만드는중 — 글: 고침'] }))), [], '지적을 고치러 돌아간 것은 새로 집은 것이 아니다');
  쓰기(폴더, ID, { 상태: '만드는중', 기록: [기획, 손] });
  assert.match(판.점검({ 폴더, 저장소, 현재ms: 지금 }).장[0].까닭.join(), /기록에 「근거 「통과/);
  쓰기(폴더, '261203-ACADEMY-old', { 만든날: '2026-12-03', 검수행: '콘텐츠' });
  assert.match(판.상태옮기기({ 폴더, 저장소, id: '261203-ACADEMY-old', 새상태: '만드는중', 누가: '구현', 현재ms: 지금 }).기록줄, /근거 「통과 2026-12-05」/, '파일 이름을 앞당긴 장도 관문을 지나고 통과 기록을 남긴다');
});

test('요청발행: 같은 파일을 거절하고, 두 잠금을 정해진 차례로 잡으며, 사람이 닫은 줄은 다시 내지 않는다', (t) => {
  const { dir, 요청, 큐 } = 자리(t);
  fs.writeFileSync(요청, '# 수집 요청\n\n## ACADEMY\n');
  const 부름 = (o = {}) => RSI.요청발행({ 장: 장(ID), 걸림들: [{ 사유키: 'evidence-shortage' }], 요청파일: 요청, 큐파일: 큐, 지금ms: 지금, 실행: true, 기다림ms: 0, ...o });
  assert.throws(() => 부름({ 큐파일: 요청 }), (e) => e.코드 === 2 && /같은 파일/.test(e.message));
  fs.linkSync(요청, path.join(dir, '링크.md'));
  assert.throws(() => 부름({ 큐파일: path.join(dir, '링크.md') }), /같은 파일/);
  assert.throws(() => RSI.요청경로검사({ 요청 }), (e) => e.코드 === 2 && /짝으로/.test(e.message));
  assert.deepEqual(RSI.잠금차례([큐, 요청]), RSI.잠금차례([요청, 큐]), '준 차례와 상관없이 같다');
  for (const f of [요청, 큐]) {
    fs.writeFileSync(`${f}.lock`, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    assert.throws(() => 부름(), (e) => e.코드 === 1);
    fs.rmSync(`${f}.lock`);
  }
  assert.deepEqual(fs.readdirSync(path.dirname(요청)), ['요청.md'], '못 잡으면 잡은 것을 풀고 아무것도 쓰지 않는다');
  부름();
  fs.writeFileSync(요청, fs.readFileSync(요청, 'utf8').replace('[ ]', '[x]'));
  const r = 부름();
  assert.deepEqual([r.발행.length, r.수동마감.length, r.이미열림.length], [0, 1, 0]);
  assert.deepEqual(JSON.parse(fs.readFileSync(큐, 'utf8')).requests.map((q) => [q.status, q.answeredBy]), [['answered', 'manual']]);
  assert.equal(부름().발행.length, 0, '다음 부름에서도 다시 내지 않는다');
  assert.equal(fs.readFileSync(요청, 'utf8').match(/카드:261204-ACADEMY-listen/g).length, 1);
  const q = (덧) => ({ cardId: 'c', 부서: 'ACADEMY', 질문: '물음', status: 'open', ...덧 });
  const 찾음 = (requests, 글) => RSI.수동마감찾기({ requests }, `## ACADEMY\n${글}`).length;
  assert.equal(찾음([q()], '- [x] 고친 물음 <!-- 카드:c -->'), 1, '글을 고쳐 닫았어도 그 카드의 열린 요청이 하나면 잇는다');
  assert.equal(찾음([q(), q({ 질문: '둘' })], '- [x] 고친 물음 <!-- 카드:c -->'), 0);
  assert.equal(찾음([q({ status: 'answered' }), q()], '- [x] 물음 <!-- 카드:c -->'), 0, '앞 회차에 닫힌 줄은 새 요청을 닫지 않는다');
  assert.equal(찾음([q()], '- [x] 물음 <!-- 카드:c -->\n- [ ] 물음 <!-- 카드:c -->'), 0);
});

test('손으로 적은 만드는중은 이어받지도 옮기지도 반영하지도 못하고, 되돌리는 길만 열려 있다', (t) => {
  const { 폴더, 저장소 } = 자리(t);
  const 기획 = '- 2026-12-04 09:00 기획: 기획됨 — 새로 만듦', 손 = '- 2026-12-05 01:00 구현: 만드는중 — 손으로', 검수 = '- 2026-12-05 02:00 구현: 검수중';
  const 옵 = { 폴더, 저장소, id: ID, 누가: '구현', 현재ms: 지금 };
  const 거절 = (f) => assert.throws(f, (e) => e.코드 === 3 && /근거 「통과/.test(e.message));
  const 놓기 = (상태, ...뒤) => 쓰기(폴더, ID, { 상태, 검수행: '콘텐츠', 기록: [기획, 손, ...뒤] });
  for (const [상태, 뒤] of [['만드는중', []], ['검수중', [검수]]]) {
    놓기(상태, ...뒤);
    const r = 판.다음({ 폴더, 저장소, 현재ms: 지금 });
    assert.deepEqual([r.장.length, r.뺀것.map((x) => x.id)], [0, [ID]], 상태);
    assert.match(r.뺀것[0].까닭.join(), /근거 「통과/);
    거절(() => 판.적기({ ...옵, 종류: '이어받음', 글: '잇는다', 이어받음: true }));
  }
  놓기('만드는중');
  거절(() => 판.상태옮기기({ ...옵, 새상태: '검수중' }));
  놓기('검수중', 검수);
  거절(() => 판.상태옮기기({ ...옵, 새상태: '반영됨', 검수: '첫 검수 통과', 검수자: 'GPT' }));
  거절(() => 판.상태옮기기({ ...옵, 새상태: '만드는중', 다시: true, 글: '고침' }));
  const 검수중장 = 판.장불러오기(path.join(폴더, `${ID}.md`));
  assert.match(판.반영판정(검수중장, { 효력: 검수중장.머리 }).까닭, /근거 「통과/);
  놓기('반영됨', 검수, '- 2026-12-05 03:00 구현: 반영됨');
  거절(() => 판.상태옮기기({ ...옵, 새상태: '만드는중', 다시: true, 글: '고침' }));
  놓기('만드는중');
  assert.equal(판.상태옮기기({ ...옵, 새상태: '설계중', 글: '관문을 지나 다시 집는다' }).새상태, '설계중');
  // 도구로 집은 장은 30일이 지나도 이어받는다
  쓰기(폴더, ID, { 검수행: '콘텐츠' });
  판.상태옮기기({ ...옵, 새상태: '만드는중' });
  const 뒤 = 시각('2027-01-20');
  assert.deepEqual(판.다음({ 폴더, 저장소, 현재ms: 뒤 }).장.map((x) => [x.id, x.이어받기]), [[ID, true]]);
  // 설계중에서 손으로 만드는중이라 적은 줄은 앞서 집은 통과 기록을 빌리지 못한다
  const 집음 = '- 2026-12-05 09:00 구현: 만드는중 — 설계 「0123456789ab」 근거 「통과 2026-12-05」';
  assert.deepEqual(키(판정(장(ID, { 상태: '만드는중', 기록: [기획, 집음, '- 2026-12-06 09:00 구현: 설계중', 손.replace('12-05', '12-07')] }))), ['evidence-pass-missing']);
});

test('목표 수치: 흔한 단위 뒤의 조사와 비교어를 받고, 이어진 낱말은 받지 않는다', () => {
  const 본 = (s) => 키(판정(장(ID, { 재는값: [...화면재는값.slice(0, 3), `- 14일 목표: ${s}`] })));
  for (const s of ['방문 30회를 달성', '전환율 20%이상', '방문 30회는 넘긴다', '완료 5건 이상을 낸다', '전환율 20%로', '30명만 온다', '10분의 시간', '응답 3초미만', '2배로', '콘텐츠 2개를 발행', '편집 3시간을 절약', '콘텐츠 3개 이상을', '5시간이상']) assert.deepEqual(본(s), [], s);
  for (const s of ['2주요 기능', '3회차 개편', '5명이용', '2일정 잡기', '14일에 본다', '2개선 과제', '3시간표 개편']) assert.deepEqual(본(s), ['target-missing'], s);
});

test('요청발행: 잠금을 잡은 뒤 장과 수집함을 다시 읽어 남은 사유만 내고, 끝난 장의 요청을 닫아 자리를 낸다', (t) => {
  const { 폴더, 수집함, 요청, 큐 } = 자리(t);
  fs.writeFileSync(요청, '# 수집 요청\n\n## ACADEMY\n');
  const 빈 = { 근거: ['- https://a.com/1'], 격차: [] };
  const 걸림들 = 판정(장(ID, 빈), { 대상상태: '기획됨' });
  assert.deepEqual(키(걸림들), ['evidence-shortage', 'gap-missing']);
  const 부름 = (o = {}) => RSI.요청발행({ 장: 장(ID, 빈), 걸림들, 요청파일: 요청, 큐파일: 큐, 지금ms: 지금, 실행: true, 판폴더: 폴더, 수집함폴더: 수집함, ...o });
  // 기다리는 사이 근거가 채워졌다: 격차만 남는다
  쓰기(폴더, ID, { 격차: [] });
  const r = 부름();
  assert.deepEqual([r.발행.map((x) => x.열쇠), r.풀린것], [[`${ID}::gap-missing`], ['evidence-shortage']]);
  // 수집함이 채워져 풀린 것도 같다
  쓰기(폴더, '261204-ACADEMY-store', { 근거: ['- https://c.com/1', '- https://d.com/1'] });
  const 둘째 = { 장: 장('261204-ACADEMY-store', { 근거: ['- https://c.com/1', '- https://d.com/1'] }), 걸림들: [{ 사유키: 'evidence-shortage' }] };
  줄(수집함, 'ACADEMY', [{ 출처: 'https://c.com/1' }, { 출처: 'https://d.com/1' }]);
  assert.equal(부름(둘째).발행.length, 0);
  // 자리 둘이 찬 뒤 앞 장이 버려지면 그 자리를 다음 장이 쓴다
  쓰기(폴더, '261204-ACADEMY-two', 빈); 쓰기(폴더, '261204-ACADEMY-three', 빈);
  const 다른 = (id, 사유키 = 'evidence-shortage') => 부름({ 장: 장(id, 빈), 걸림들: [{ 사유키 }] });
  assert.equal(다른('261204-ACADEMY-two').발행.length, 1);
  assert.equal(다른('261204-ACADEMY-three').대기.length, 1);
  쓰기(폴더, ID, { 상태: '버림', 격차: [] });
  const 셋 = 다른('261204-ACADEMY-three');
  assert.deepEqual([셋.장끝남.length, 셋.발행.length], [1, 1]);
  assert.match(fs.readFileSync(요청, 'utf8'), /- \[x\] .*카드:261204-ACADEMY-listen/);
  assert.equal(JSON.parse(fs.readFileSync(큐, 'utf8')).requests[0].answeredBy, 'card-closed');
  assert.equal(부름().발행.length, 0, '끝난 장의 요청은 내지 않는다');
  fs.rmSync(path.join(폴더, `${ID}.md`));
  assert.equal(부름().발행.length, 0, '사라진 장의 요청도 내지 않는다');
});

test('기각색인은 부서 수집함에 남은 옛 「써 볼 것」보다 앞선다', (t) => {
  const { 수집함 } = 자리(t);
  줄(수집함, 'ACADEMY', [{ 수집카드: 'benchmark:A', 유호님결정: '써 볼 것', 근거상태: '확인됨', 출처: 'https://a.com/1' }]);
  const 본 = () => 키(판정(장(ID, { 근거: ['- 수집카드:benchmark:A https://a.com/1'] }), { 수집함폴더: 수집함 }));
  assert.deepEqual(본(), []);
  fs.writeFileSync(path.join(수집함, '기각색인.json'), JSON.stringify({ version: 1, seq: 2, ids: ['benchmark:A'], urlSha256: [], idSeq: { 'benchmark:A': 2 }, urlSeq: {} }));
  assert.deepEqual(본(), ['evidence-rejected']);
});

test('근거 통과는 지금 구현 회차의 것만 인정한다', () => {
  const 줄들 = (...상태) => 상태.map((s, i) => `- 2026-12-05 ${String(9 + i).padStart(2, '0')}:00 구현: ${s === '집음' ? '만드는중 — 근거 「통과 2026-12-05」' : s}`);
  const 본 = (상태, ...기록) => 키(판정(장(ID, { 상태, 기록: 줄들(...기록) })));
  // 되돌린 뒤 손으로 검수중 · 반영됨이라 적어도 앞 회차의 통과를 빌리지 못한다
  for (const 되돌림 of ['설계중', '기획됨', '보류']) {
    assert.deepEqual(본('검수중', '기획됨', '집음', 되돌림, '검수중'), ['evidence-pass-missing'], 되돌림);
    assert.deepEqual(본('반영됨', '기획됨', '집음', 되돌림, '검수중', '반영됨'), ['evidence-pass-missing'], 되돌림);
    assert.deepEqual(본('만드는중', '기획됨', '집음', 되돌림, '검수중', '만드는중'), ['evidence-pass-missing'], 되돌림);
  }
  assert.deepEqual(본('검수중', '기획됨', '집음', '설계중', '기획됨', '집음', '검수중'), []);
  assert.deepEqual(본('만드는중', '기획됨', '집음', '검수중', '반영됨', '만드는중'), [], '고치러 돌아온 만드는중은 같은 회차다');
});

test('점검 --원격 --요청발행: 다시 보기도 이 사본이 아니라 원격 커밋의 수집함을 본다', (t) => {
  const { dir } = 자리(t);
  const git = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=', ...a], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  const 원격 = path.join(dir, '원격'), 사본 = path.join(dir, '사본');
  const 놓기 = (p, 글) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 글); };
  fs.mkdirSync(원격);
  git(원격, 'init', '-q', '-b', 'master');
  놓기(path.join(원격, 'docs/오리진/판', `${ID}.md`), 장글({ 근거: ['- 수집카드:benchmark:good https://a.com/1'] }));
  놓기(path.join(원격, 'docs/오리진/수집함/ACADEMY.jsonl'), '');
  git(원격, 'add', '-A'); git(원격, 'commit', '-qm', '1');
  git(dir, 'clone', '-q', 원격, 사본);
  // 이 사본의 수집함에만 카드가 있다
  놓기(path.join(사본, 'docs/오리진/수집함/ACADEMY.jsonl'), `${JSON.stringify({ 수집카드: 'benchmark:good', 유호님결정: '써 볼 것', 출처: 'https://a.com/1' })}\n`);
  const 요청 = path.join(dir, '요청.md'), 큐 = path.join(dir, '큐.json');
  fs.writeFileSync(요청, '# 수집 요청\n\n## ACADEMY\n');
  const r = 판.점검({ 저장소: 사본, 원격: true, 현재ms: 지금, 요청발행: true, 요청, 큐 });
  assert.deepEqual(r.요청.결과.map((x) => [x.발행.length, x.풀린것]), [[1, []]]);
  // 원격을 새로 못 받으면(낡은 origin/master든 이 사본이든) 공용 큐에 쓰지 않는다
  const 앞 = [요청, 큐].map((f) => fs.readFileSync(f, 'utf8'));
  놓기(path.join(사본, 'docs/오리진/판/261204-ACADEMY-local.md'), 장글({ 근거: [] }));
  for (const 끊기 of [() => git(사본, 'remote', 'set-url', 'origin', path.join(dir, '없음')), () => git(사본, 'update-ref', '-d', 'refs/remotes/origin/master')]) {
    끊기();
    const 막힘 = 판.점검({ 저장소: 사본, 원격: true, 현재ms: 지금, 요청발행: true, 요청, 큐 });
    assert.equal(막힘.원격받음, false);
    assert.deepEqual(막힘.요청.결과, []);
    assert.match(막힘.안내.join(), /요청을 내지 않았다/);
    assert.deepEqual([요청, 큐].map((f) => fs.readFileSync(f, 'utf8')), 앞);
  }
});

test('요청발행: 큐만 닫고 멈춘 카드의 줄을 닫아 자리를 되찾는다', (t) => {
  const { 요청, 큐 } = 자리(t);
  const 앞 = (cardId) => ({ cardId, reasonKey: 'gap-missing', 부서: 'ACADEMY', 질문: `${cardId} 원래 물음`, status: 'answered', answeredBy: 'gate' });
  fs.writeFileSync(큐, JSON.stringify({ version: 1, requests: [앞('261204-ACADEMY-p'), 앞('261204-ACADEMY-q')] }));
  fs.writeFileSync(요청, '# 수집 요청\n\n## ACADEMY\n\n- [ ] 고친 물음 <!-- 카드:261204-ACADEMY-p -->\n- [ ] 고친 물음 <!-- 카드:261204-ACADEMY-q -->\n');
  const r = RSI.요청발행({ 장: 장(ID), 걸림들: [{ 사유키: 'evidence-shortage' }], 요청파일: 요청, 큐파일: 큐, 지금ms: 지금, 실행: true });
  assert.deepEqual([r.발행.length, r.대기.length], [1, 0]);
  assert.equal(fs.readFileSync(요청, 'utf8').match(/- \[x\] 고친 물음/g).length, 2);
});

test('[GPT r2 P1-6] 후보사전채점: 스냅샷 · 수집함에 남은 장기 하드웨어 항목은 동결판정으로 빼고 「동결」로 센다(연동 음성 앱은 남긴다)', (t) => {
  const { dir, 폴더, 수집함 } = 자리(t);
  const 원천 = path.join(dir, '원천'), 자산 = path.join(dir, '자산');
  fs.mkdirSync(자산, { recursive: true });
  const 보통 = 항목('ok');
  보통.teardown.핵심흐름[0].출처 = 'https://case.synk-qa.kr/aibutlerdevice';
  스냅샷쓰기(원천, [항목('hw', { title: 'AI 집사 기기' }), 항목('desk', { summary: 'AI 작업 책상과 의자' }),
    항목('voice', { title: 'AI 집사 기기와 연동하는 PC 음성 대화 앱' }), 보통, 항목('spec', { title: '<https://case.synk-qa.kr/spec>AI집사기기' })]);
  줄(수집함, 'ACADEMY', [{ 제목: 'AI 집사 기기 제작', 출처: 'https://old-hw.com/1', 근거상태: '확인됨' }, { 제목: '퀴즈 앱', 출처: 'https://quiz.com/1', 근거상태: '확인됨' }]);
  const r = RSI.후보사전채점({ 원천, 수집함, 판: 폴더, 자산 });
  const 호스트 = [...r.구현가능, ...r.조사필요].map((x) => new URL(x.출처).hostname.replace('www.', '')).sort();
  assert.deepEqual(호스트, ['product-ok.kr', 'product-voice.kr', 'quiz.com']);
  assert.equal(r.제외['동결'], 4, 'URL 경로는 빼고 URL 뒤의 하드웨어 제목은 판정한다');
});

/* ── Wave 2 r4 최종 무결성 마감 ─────────────────────────────── */

test('[r4 P1-6] 동결 하드웨어 수집함 줄은 「써 볼 것」이어도 근거 관문의 유효 근거가 아니다(카드 인용 · 주소 확인 모두)', (t) => {
  const { 수집함 } = 자리(t);
  const 본 = (근거) => 키(판정(장(ID, { 근거 }), { 수집함폴더: 수집함 }));
  줄(수집함, 'ACADEMY', [
    { 수집카드: 'benchmark:robot', 유호님결정: '써 볼 것', 근거상태: '확인됨', 제목: '거실용 AI 집사 로봇 사전 예약', 출처: 'https://robot.example.com/launch' },
    { 수집카드: 'benchmark:desk', 유호님결정: '써 볼 것', 근거상태: '확인됨', 제목: '앱', 분해표: { 핵심흐름: [{ 값: '높이가 바뀌는 AI 작업 책상을 판매한다' }] }, 출처: 'https://desk.example.com/a' },
    { 수집카드: 'benchmark:app', 유호님결정: '써 볼 것', 근거상태: '확인됨', 제목: '휴대폰 음성 대화 앱', 출처: 'https://app.example.com/a' },
  ]);
  const 동결 = 본(['- 수집카드:benchmark:robot 유호님 써 볼 것']);
  assert.ok(동결.length > 0 && 동결.includes('evidence-rejected'), `동결 카드 인용으로 관문을 지났다: ${동결}`);
  assert.match(판정(장(ID, { 근거: ['- 수집카드:benchmark:robot'] }), { 수집함폴더: 수집함 }).find((x) => x.사유키 === 'evidence-rejected').글, /동결/);
  assert.ok(본(['- 수집카드:benchmark:desk']).includes('evidence-rejected'), '분해표 안의 하드웨어 판매 글도 동결이다');
  // 동결 줄의 주소 · 날짜로 독립 출처 확인도 하지 않는다.
  assert.ok(본(['- https://robot.example.com/launch', '- https://desk.example.com/a']).length > 0);
  // 동결이 아닌 「써 볼 것」 카드는 예전처럼 통과한다.
  assert.deepEqual(본(['- 수집카드:benchmark:app']), []);
});

test('[r4 P2-1 · P2-2] 긴 영어 2~4어절 원문 구절도 요약에서 지우고(14자 상한 해제), 절 안의 제작 부정 표현이 걸린 하드웨어 글은 동결하지 않는다', () => {
  const { 인용지우기 } = require('../tools/lib/오리진스냅샷.cjs');
  const 인용 = ['Designers keep redesigning complicated interfaces every single week for every client we have'];
  const 남은 = 인용지우기('요약: redesigning complicated interfaces 문제가 크다', 인용);
  assert.ok(!/redesigning complicated interfaces/i.test(남은), 남은);
  assert.match(남은, /문제가 크다/);
  // 단독 숫자 · 한 낱말 고유명사는 남긴다.
  assert.equal(인용지우기('Figma 30%', ['Figma made 30% faster for every designer on the team today']), 'Figma 30%');
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  for (const 글 of ['We do not build a robot, we ship a voice app', '하드웨어 양산은 하지 않는다', 'We never build a robot', '로봇 시제품 제작하지 않고 앱만 만든다', 'AI 집사 로봇 제작은 제외']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
  for (const 글 of ['We build a robot', 'AI 집사 로봇을 만든다', '전용 스피커 출시, 앱은 하지 않는다']) assert.equal(부서정의.동결판정(글).frozen, true, 글);
});

/* ── Wave 2 r5 ─────────────────────────────────────────────── */

test('[r5 P1-4] 하드웨어와 무관한 부정(「앱 없이」 「충전하지 않고」 「does not need」)은 제작 부정이 아니라 동결을 풀지 않고, 그 카드 하나만 근거로 든 장은 근거 관문이 거절한다', (t) => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  const 동결글 = ['앱 없이 작동하는 탁상형 AI 스피커 출시', '충전하지 않고 쓰는 AI 집사 기기 출시', 'A tabletop AI speaker that does not need a smartphone',
    'We build a robot', 'AI 집사 로봇을 만든다', '전용 스피커 출시, 앱은 하지 않는다'];
  for (const 글 of 동결글) assert.equal(부서정의.동결판정(글).frozen, true, 글);
  for (const 글 of ['We do not build a robot, we ship a voice app', '하드웨어 양산은 하지 않는다', 'We never build a robot', '로봇 시제품 제작하지 않고 앱만 만든다',
    'AI 집사 로봇 제작은 제외', '스피커 없이 쓰는 음성 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
  const { 수집함 } = 자리(t);
  줄(수집함, 'ACADEMY', [{ 수집카드: 'benchmark:r5-speaker', 유호님결정: '써 볼 것', 근거상태: '확인됨', 제목: '앱 없이 작동하는 탁상형 AI 스피커 출시', 출처: 'https://speaker.example.com/launch' }]);
  const 걸림 = 키(판정(장(ID, { 근거: ['- 수집카드:benchmark:r5-speaker 유호님 써 볼 것'] }), { 수집함폴더: 수집함 }));
  assert.ok(걸림.length > 0, '「앱 없이」가 든 동결 하드웨어 카드 하나로 근거 관문을 지났다');
  assert.ok(걸림.includes('evidence-rejected'), String(걸림));
});

test('[W2 Fable P1-1 · RSI] 동결판정: 「별도 기기 없이」 같은 하드웨어 말 뒤 맨 부정은 그 말에만 걸고, 제목 · 요약은 줄로 이어 한 절로 합치지 않는다', () => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  for (const 글 of ['별도 기기 없이 작동하는 탁상형 AI 스피커 출시', '스마트폰이나 별도 단말 없이 쓰는 AI 집사 로봇 양산', '추가 하드웨어 없이 설치하는 AI 작업 책상 출시',
    '스피커를 만들지 않는다. 대신 로봇을 출시한다', '앱 없이 작동하는 탁상형 AI 스피커 출시', '충전하지 않고 쓰는 AI 집사 기기 출시', 'A tabletop AI speaker that does not need a smartphone']) {
    const r = 부서정의.동결판정(글);
    assert.equal(r.frozen, true, 글);
    assert.equal(r.범주, 'long_term_hardware', 글);
  }
  assert.equal(부서정의.동결판정('탁상형 AI 스피커 출시', '경쟁사는 로봇을 만들지 않는다').frozen, true, '요약의 부정이 제목의 출시를 덮었다');
  assert.equal(부서정의.항목동결({ title: 'AI 집사 로봇 양산', summary: '스마트폰이나 별도 단말 없이 쓴다' }), true);
  for (const 글 of ['We do not build a robot, we ship a voice app', '하드웨어 양산은 하지 않는다', 'We never build a robot', '로봇 시제품 제작하지 않고 앱만 만든다',
    'AI 집사 로봇 제작은 제외', '하드웨어 제작 없이 음성 앱만 만든다', '스피커 없이 쓰는 음성 앱', '별도 기기 없이 쓰는 PC 음성 대화 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
});

test('[W2 Astra P1] 슬롯배분정렬 --강제상한: 다건 ALL은 누적 25%로 본다 — 최근 부서 3 · ALL 0에서 비긴급 ALL 2장이면 첫째만 남기고 둘째는 뺀다', () => {
  const 것 = (부서, n, 차례 = 5) => ({ 장: { id: `${부서}-${n}`, 머리: { 부서, 상태: '기획됨', 차례: String(차례) }, 기록: [] } });
  const 최근부서 = [0, 1, 2].map((i) => ({ id: `d${i}`, 머리: { 부서: 'ACADEMY', 상태: '반영됨' }, 기록: [{ 상태: '반영됨', ms: 지금 - 86400000 }] }));
  const 돌림 = (목록, 덧 = {}) => RSI.슬롯배분정렬(목록, 최근부서, { 지금ms: 지금, 개편일: '2026-11-01', ...덧 });
  const r = 돌림([것('ALL', 1), 것('ALL', 2)], { 강제상한: true });
  assert.equal(r.배분.allQuotaExceeded, false, '하나만 더 집으면 25% 안이다(1/4)');
  assert.deepEqual(r.목록.map((x) => x.장.id), ['ALL-1']);
  assert.deepEqual(r.배분.뺀ALL, ['ALL-2'], '둘째 ALL(2/5 = 40%)을 남겼다');
  assert.equal(r.배분.적용됨, true);
  // 부서 장이 사이에 끼면 누적 총수가 늘어 다시 들어갈 수 있다: 부서 3 + ALL 1 + 부서 3 → ALL 2/8 = 25%.
  const 섞음 = 돌림([것('ALL', 1), 것('ACADEMY', 1), 것('MARKETING', 1), 것('LIFE', 1), 것('ALL', 2), 것('ALL', 3)], { 강제상한: true });
  assert.deepEqual(섞음.목록.map((x) => x.장.id), ['ALL-1', 'ACADEMY-1', 'MARKETING-1', 'LIFE-1', 'ALL-2']);
  assert.deepEqual(섞음.배분.뺀ALL, ['ALL-3']);
  // 긴급 예외(차례 1 ALL 하나)는 누적과 상관없이 남는다.
  const 긴급 = 돌림([것('ALL', 0, 1), 것('ALL', 1), 것('ALL', 2)], { 강제상한: true });
  assert.deepEqual(긴급.목록.map((x) => x.장.id), ['ALL-0']);
  assert.deepEqual(긴급.배분.뺀ALL, ['ALL-1', 'ALL-2']);
  // 강제상한이 아니면 빼지 않는다.
  assert.deepEqual(돌림([것('ALL', 1), 것('ALL', 2)]).목록.map((x) => x.장.id), ['ALL-1', 'ALL-2']);
  // 앞선선택(이어받기 장)도 접두에 넣어 센다: 이어받기 ALL 1장이 앞에 붙으면 새 ALL은 2/5라 뺀다.
  const 이어 = { 장: { id: 'ALL-resume', 머리: { 부서: 'ALL', 상태: '기획됨' }, 기록: [] } };
  const 앞 = 돌림([것('ALL', 1)], { 강제상한: true, 앞선선택: [이어] });
  assert.deepEqual([앞.목록.length, 앞.배분.뺀ALL], [0, ['ALL-1']]);
});

test('[Astra r2 P1 #3 · Fable r2 P2-1] 동결판정: 「출시하지만」은 제작 부정이 아니고, 기기 앞에 붙은 연동 · 줄 너머 연결은 비교 · 연동 예외가 아니다', () => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  const 동결글 = [
    ['탁상형 AI 스피커를 출시하지만 앱은 개발하지 않는다'],
    ['휴대폰 앱과 연동하는 AI 집사 로봇'],
    ['탁상형 AI 로봇', '휴대폰 앱과 연결해 쓴다'],
    ['앱 연동 탁상형 AI 스피커', '1인 가구용 제품을 크라우드펀딩으로 내놓는다'],
  ];
  for (const 글 of 동결글) assert.equal(부서정의.동결판정(...글).frozen, true, 글.join(' / '));
  for (const 글 of ['스피커와 연동하는 음성 대화 앱', '탁상형 스피커처럼 쓰는 PC 음성 앱', '하드웨어 양산은 하지 않는다', '로봇 시제품 제작하지 않고 앱만 만든다']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
});

test('[Astra r3 P1-1] 동결판정: 명사 앞 「X 없는 · X 아닌」은 기기를 꾸밀 뿐 부정이 아니라 동결하고, 기기 뒤 부정(없이 · 필요 없 · 말고)과 영어 전치 부정만 통과시킨다', () => {
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  for (const 글 of ['앱이 필요 없는 탁상형 AI 스피커를 크라우드펀딩으로 출시한다', '화면 없는 AI 집사 기기', '장난감이 아닌 AI 집사 로봇 출시']) {
    assert.equal(부서정의.동결판정(글).frozen, true, 글);
  }
  for (const 글 of ['스피커 없이 쓰는 음성 앱', '별도 기기 필요 없는 PC 음성 앱', 'voice app without a desk robot', 'AI 집사 기기 말고 음성 앱']) {
    assert.equal(부서정의.동결판정(글).frozen, false, 글);
  }
});

test('[Astra r3 P1-5] 안전한공개주소: 하이픈 없는 주민번호 꼴(9001011234567)이 든 주소는 \'\'이고 후보사전채점 출처에도 남지 않는다 · 13자리 기사 번호는 통과한다', (t) => {
  const { 안전한공개주소 } = require('../tools/lib/오리진스냅샷.cjs');
  assert.equal(안전한공개주소('https://news.example.com/article/9001011234567'), '');
  assert.equal(안전한공개주소('https://news.example.com/a?id=9001011234567'), '');
  assert.equal(안전한공개주소('https://www.hankyung.com/article/2023092573931'), 'https://www.hankyung.com/article/2023092573931');
  const { dir, 폴더, 수집함 } = 자리(t);
  const 원천 = path.join(dir, '원천'), 자산 = path.join(dir, '자산');
  fs.mkdirSync(자산, { recursive: true });
  줄(수집함, 'ACADEMY', [
    { 제목: '퀴즈 앱 사례', 출처: 'https://quiz-rrn.example.com/u/9001011234567', 근거상태: '확인됨' },
    { 제목: '퀴즈 앱 기사', 출처: 'https://www.hankyung.com/article/2023092573931', 근거상태: '확인됨' },
  ]);
  const r = RSI.후보사전채점({ 원천, 수집함, 판: 폴더, 자산 });
  const 출처들 = [...r.구현가능, ...r.조사필요].map((x) => x.출처);
  assert.ok(!출처들.some((u) => /9001011234567/.test(String(u))), `주민번호 꼴 주소가 후보 출처에 남았다: ${출처들}`);
  assert.ok(출처들.includes('https://www.hankyung.com/article/2023092573931'), `기사 주소가 빠졌다: ${출처들}`);
});

test('[Astra r4 P1-1] 호스트명에 든 하이픈 없는 주민번호 꼴(https://9001011234567.example.com/post)은 안전URL null · 안전한공개주소 \'\'이고 후보사전채점 출처에서도 빠진다 · 13자리 기사 주소는 남는다', (t) => {
  const { 안전한공개주소, 안전URL } = require('../tools/lib/오리진스냅샷.cjs');
  const 나쁨 = 'https://9001011234567.example.com/post';
  assert.equal(안전URL(나쁨), null);
  assert.equal(안전한공개주소(나쁨), '');
  assert.equal(안전URL('https://www.hankyung.com/article/2023092573931'), 'https://www.hankyung.com/article/2023092573931');
  assert.equal(안전한공개주소('https://www.hankyung.com/article/2023092573931'), 'https://www.hankyung.com/article/2023092573931');
  const { dir, 폴더, 수집함 } = 자리(t);
  const 원천 = path.join(dir, '원천'), 자산 = path.join(dir, '자산');
  fs.mkdirSync(자산, { recursive: true });
  줄(수집함, 'ACADEMY', [
    { 제목: '퀴즈 앱 사례', 출처: 나쁨, 근거상태: '확인됨' },
    { 제목: '퀴즈 앱 기사', 출처: 'https://www.hankyung.com/article/2023092573931', 근거상태: '확인됨' },
  ]);
  const r = RSI.후보사전채점({ 원천, 수집함, 판: 폴더, 자산 });
  const 출처들 = [...r.구현가능, ...r.조사필요].map((x) => x.출처);
  assert.ok(!출처들.some((u) => /9001011234567/.test(String(u))), `호스트명 주민번호 꼴 주소가 후보 출처에 남았다: ${출처들}`);
  assert.ok(출처들.includes('https://www.hankyung.com/article/2023092573931'), `기사 주소가 빠졌다: ${출처들}`);
});

test('[Astra r4 P1-2 · Fable r3 P2] 동결판정: 기기 뒤 영어 without은 기기를 부정하지 않고, 한국어 명사 바로 뒤 「없는」은 앞 기기를 부정하며, 영어 연동 · 비교 앞말은 관사 · 긴 전치사구까지 본다', () => {
  const 판정 = (글) => require('../tools/lib/부서정의.cjs').동결판정(글);
  for (const 글 of [
    'We are launching a tabletop AI speaker without a screen',
    '앱이 필요 없는 탁상형 AI 스피커를 크라우드펀딩으로 출시한다',
    '화면 없는 탁상형 AI 스피커 출시',
    '탁상형 AI 스피커 없는 AI 집사 로봇 출시',
  ]) assert.equal(판정(글).frozen, true, 글);
  for (const 글 of [
    'AI 집사 기기 없는 음성 앱',
    'An app compatible with desktop speakers',
    'A mobile app like a companion robot',
    'voice app without a desk robot',
  ]) assert.equal(판정(글).frozen, false, 글);
});

test('[Astra r5 P1-4 · P1-5] 동결판정: 영어 「X instead of Y」는 Y만 부정하고, 연동 · 비교 앞말과 기기명 사이의 짧은 수식어(최대 3단어, 제작 동사 제외)를 허용한다', () => {
  const 판정 = (글) => require('../tools/lib/부서정의.cjs').동결판정(글);
  for (const 글 of [
    'We are launching a tabletop AI speaker instead of an app',
    'We build a desktop robot compatible with mobile apps',
  ]) assert.equal(판정(글).frozen, true, 글);
  for (const 글 of [
    'We are building a voice app instead of a tabletop AI speaker',
    'An app compatible with existing desktop speakers',
    'A mobile app compatible with third-party tabletop speakers',
    'A voice app like a smart companion robot',
  ]) assert.equal(판정(글).frozen, false, 글);
});

test('[Astra r6 P1-3 · P1-4] 동결판정: 「instead of a new …」 · 「do not design …」은 기기 부정, 「would like to design …」은 비교가 아니라 제작 의도다', () => {
  const 판정 = (글) => require('../tools/lib/부서정의.cjs').동결판정(글);
  for (const 글 of [
    'We are building a voice app instead of a new tabletop AI speaker',
    'We do not design a tabletop AI speaker, we build a mobile app',
  ]) assert.equal(판정(글).frozen, false, 글);
  assert.equal(판정('We would like to design a tabletop AI speaker and a companion app').frozen, true);
});

test('[Astra r7 P1-2 · P2] 동결판정: 수식어 없는 영문 speaker · desk는 소프트웨어 말이고, 「instead of building …」은 기기 제작 부정이다', () => {
  const 판정 = (글) => require('../tools/lib/부서정의.cjs').동결판정(글);
  for (const 글 of [
    'We build speaker diarization software',
    'We build desk booking apps',
    'We build help desk software',
    'We are building a voice app instead of building a tabletop AI speaker',
    'We build desk apps',
    'We do not design a tabletop AI speaker, we build a mobile app',
  ]) assert.equal(판정(글).frozen, false, 글);
  for (const 글 of [
    'We would like to design a tabletop AI speaker and a companion app',
    'We are launching a tabletop AI speaker instead of an app',
    'We build a smart desk',
    'We build a robot',
  ]) assert.equal(판정(글).frozen, true, 글);
});

test('[Astra r8 P1-1 · P1-2] 동결판정: 「desk with a built-in AI …」는 동결하고, 「smart desk booking software」처럼 뒤에 소프트웨어 말이 오면 동결하지 않는다', () => {
  const 판정 = (글) => require('../tools/lib/부서정의.cjs').동결판정(글);
  assert.equal(판정('We build a desk with a built-in AI assistant').frozen, true);
  assert.equal(판정('We build smart desk booking software for shared offices').frozen, false);
});
